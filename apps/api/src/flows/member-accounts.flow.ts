import {
  ErrorCode,
  MEMBER_ACCOUNTS_PER_ORG,
  MemberAccountStatus,
  ReauthScope,
  type CreateMemberAccountRequest,
  type MemberAccountList,
  type MemberAccountSummary,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import {
  effectivePermissions,
  eventMembersOfOrganization,
  memberAccessWindowOf,
} from '../modules/event-access/index.js';
import { eventAccessWindowsOf, lockEventForCheckerInvite, ticketEventsByIds } from '../modules/event/index.js';
import {
  assertReauthGroup,
  createMemberAccountRow,
  disableMemberAccount,
  enableMemberAccount,
  lockMemberAccount,
  markMemberAccountDeleted,
  memberAccountNotFound,
  memberAccountStatesOf,
  resetMemberAccountPassword,
  type LockedMemberAccount,
  type MemberAccountPort,
  type MemberAccountRow,
  type ReauthProof,
} from '../modules/identity/index.js';
import { enqueueMemberAccountNotice, isOwnerOf, lockOrganizationRow } from '../modules/organizer/index.js';
import type { AccessContext } from '../platform/access/index.js';
import { audit, type AuditAction } from '../platform/audit/index.js';
import type { Database, Tx } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';
import { realtime } from '../platform/realtime/index.js';
import { revokeEventMember } from './event-members.flow.js';

/*
 * Owner quản lý Tài khoản Thành viên của BTC (Story 11.2, AD-13, AD-17, AD-26, AD-30): danh sách, tạo, khóa, mở khóa,
 * đặt lại mật khẩu, gỡ tạm khóa đăng nhập, xóa. Ở flows vì ghép `identity` (dòng `users`, grant nhóm, cổng băm mật khẩu),
 * `organizer` (kiểm lại Owner, khóa dòng BTC, email tóm tắt), `event-access` + `event` (Sự kiện đang gán; xóa thu hồi mọi
 * dòng `event_members` qua `revokeEventMember`). Mọi route đòi `members.manage` (chỉ Owner); trong `tx`, trước khi ghi,
 * kiểm lại người gọi còn là Owner (`isOwnerOf … FOR SHARE`, sai → `403 FORBIDDEN_ROLE`).
 *
 * Khóa theo thứ tự toàn cục `organizations` → `member_username_prefixes` → `users` → `events` → `event_members`. Lệnh trên một tài
 * khoản khóa dòng `users` bằng `lockMemberAccount(…, 'update')` (id của BTC khác, của `owner_account` hay đã xóa → `404
 * MEMBER_ACCOUNT_NOT_FOUND`). Lệnh đã ở trạng thái đích (khóa tài khoản đã khóa, mở khóa tài khoản đang mở, gỡ khi không
 * tạm khóa) không ghi gì, không audit. Tạo, đặt lại mật khẩu và mở khóa cần grant nhóm `member_accounts` và enqueue email
 * tóm tắt cho Owner bằng chính `tx`.
 */

export interface MemberAccountsDeps {
  db: Database;
  boss: PgBoss;
  accounts: MemberAccountPort;
}

const notOwner = () => new AppError(ErrorCode.FORBIDDEN_ROLE, 'Chỉ Owner thực hiện được thao tác này.');

/** Kiểm lại trong `tx` người gọi còn là Owner của BTC (khóa dòng Owner `FOR SHARE` tới hết `tx`). */
async function assertStillOwner(tx: Tx, ctx: AccessContext): Promise<void> {
  if (!(await isOwnerOf(tx, ctx.userId, ctx.organizationId, { lock: 'share' }))) throw notOwner();
}

async function record(tx: Tx, ctx: AccessContext, action: AuditAction, accountId: string, changedFields: string[] = []) {
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action,
    target: { type: 'member_account', id: accountId },
    changedFields,
  });
}

/** Trạng thái hiện: "Đã khóa" thắng "Tạm khóa đăng nhập". */
const statusOf = (row: Pick<MemberAccountRow, 'disabled' | 'signInLocked'>): MemberAccountStatus =>
  row.disabled
    ? MemberAccountStatus.DISABLED
    : row.signInLocked
      ? MemberAccountStatus.SIGN_IN_LOCKED
      : MemberAccountStatus.ACTIVE;

/**
 * `GET /v1/orgs/:orgId/member-accounts`: mọi Tài khoản Thành viên chưa xóa của BTC (tạo trước đứng trước), tiền tố đã
 * chốt, số tài khoản và trần. `events`: Sự kiện của BTC mà tài khoản đang được gán theo `effectivePermissions` nếu không bị
 * khóa (Sự kiện tạo sau đứng trước): "Khóa" giữ các Sự kiện đang gán; dòng đã thu hồi → không có; dòng đã hết mọi quyền
 * theo cửa sổ của Sự kiện (Story 11.4) → có, `expired = true`.
 */
export async function listMemberAccounts(deps: MemberAccountsDeps, ctx: AccessContext): Promise<MemberAccountList> {
  const { db } = deps;
  const { prefix, accounts } = await deps.accounts.list(db.orm, ctx.organizationId);
  const ids = new Set(accounts.map((account) => account.id));
  const rows = (await eventMembersOfOrganization(db.orm, ctx)).filter((row) => ids.has(row.userId));
  const eventIds = rows.map((row) => row.eventId);
  const [states, events, { windows }] = await Promise.all([
    memberAccountStatesOf(db.orm, [...new Set(rows.map((row) => row.userId))]),
    ticketEventsByIds(db.orm, eventIds),
    eventAccessWindowsOf(db.orm, eventIds),
  ]);
  const eventsOf = new Map<string, { id: string; name: string; expired: boolean }[]>();
  for (const row of rows) {
    const event = events.get(row.eventId);
    const window = windows.get(row.eventId);
    if (!event || !window || event.organizationId !== ctx.organizationId) continue;
    // "Khóa" giữ các Sự kiện đang gán: tính như khi tài khoản chưa khóa (dòng thu hồi, khác BTC, tài khoản đã xóa vẫn loại).
    // Story 11.4: cửa sổ thật của Sự kiện (kể cả lúc hủy); dòng đã hết mọi quyền vẫn có, kèm `expired`.
    const state = states.get(row.userId);
    const access = effectivePermissions(
      { organizationId: ctx.organizationId, status: row.status, permissions: row.permissions },
      window,
      state && { ...state, disabledAt: null },
      window.now,
    );
    if (access.permissions.length === 0 && access.expired.length === 0) continue;
    const { expired } = memberAccessWindowOf(window, row.permissions);
    const list = eventsOf.get(row.userId) ?? [];
    if (!list.some((item) => item.id === event.id)) list.push({ id: event.id, name: event.name, expired });
    eventsOf.set(row.userId, list);
  }
  return {
    prefix,
    count: accounts.length,
    limit: MEMBER_ACCOUNTS_PER_ORG,
    accounts: accounts.map(
      (account): MemberAccountSummary => ({
        id: account.id,
        username: account.username,
        displayName: account.displayName,
        status: statusOf(account),
        events: eventsOf.get(account.id) ?? [],
        lastSignedInAt: account.lastSignedInAt?.toISOString() ?? null,
      }),
    ),
  };
}

/** Kết quả tạo: tài khoản (không mật khẩu) và `created = false` khi trả lại tài khoản của cùng `Idempotency-Key`. */
export interface CreateMemberAccountResult {
  account: MemberAccountSummary;
  created: boolean;
}

/**
 * `POST /v1/orgs/:orgId/member-accounts` (`Idempotency-Key`, grant nhóm). Băm mật khẩu ngoài transaction; trong `tx`:
 * khóa dòng BTC `FOR UPDATE` (các lệnh tạo của BTC chạy tuần tự) → kiểm lại Owner → grant nhóm → `identity.createMemberAccountRow`
 * (khóa chống trùng, giới hạn theo Owner, tiền tố, trần 200, tên) → audit `member_account.created` (không tên) → enqueue
 * email tóm tắt. Cùng khóa đã tạo → trả tài khoản đó, không ghi gì, không email. Người gọi đã `MemberAccountNoticeQueues.ready()`.
 */
export async function createMemberAccount(
  deps: MemberAccountsDeps,
  ctx: AccessContext,
  input: Omit<CreateMemberAccountRequest, 'ownerAttested'>,
  idempotencyKey: string,
  reauth: ReauthProof,
): Promise<CreateMemberAccountResult> {
  const passwordHash = await deps.accounts.hashPassword(input.password);
  const created = await deps.db.transaction(async (tx) => {
    await lockOrganizationRow(tx, ctx);
    await assertStillOwner(tx, ctx);
    await assertReauthGroup(tx, { userId: ctx.userId, scope: ReauthScope.MEMBER_ACCOUNTS, ...reauth });
    const row = await createMemberAccountRow(tx, {
      organizationId: ctx.organizationId,
      ownerUserId: ctx.userId,
      name: input.name,
      prefix: input.prefix,
      displayName: input.displayName,
      passwordHash,
      idempotencyKey,
    });
    if (row.created) {
      await record(tx, ctx, 'member_account.created', row.id);
      await enqueueMemberAccountNotice(deps.boss, tx, ctx.organizationId);
    }
    return row;
  });
  // Trạng thái hiện của tài khoản (lần gửi lại có thể gặp tài khoản đã khóa hay đã gán). Gửi lại sau khi tài khoản đã bị
  // xóa → `404 MEMBER_ACCOUNT_NOT_FOUND` (không trả một tài khoản không còn dùng được).
  const listed = (await listMemberAccounts(deps, ctx)).accounts.find((account) => account.id === created.id);
  if (!listed) throw memberAccountNotFound();
  return { created: created.created, account: listed };
}

/** Một lệnh trên một tài khoản: kiểm lại Owner, (grant nhóm), khóa dòng `users` `FOR UPDATE`, rồi `work`. */
async function onAccount<T>(
  deps: MemberAccountsDeps,
  ctx: AccessContext,
  accountId: string,
  reauth: ReauthProof | null,
  work: (tx: Tx, account: LockedMemberAccount) => Promise<T>,
): Promise<T> {
  return deps.db.transaction(async (tx) => {
    await assertStillOwner(tx, ctx);
    if (reauth) await assertReauthGroup(tx, { userId: ctx.userId, scope: ReauthScope.MEMBER_ACCOUNTS, ...reauth });
    const account = await lockMemberAccount(tx, accountId, ctx.organizationId, 'update');
    return work(tx, account);
  });
}

/**
 * `POST …/:accountId/disable` ("Khóa", không cần xác nhận lại): đặt `disabled_at`, giữ `event_members` và session (request
 * kế tiếp gặp `MemberAccountGuard`: `403 ACCOUNT_DISABLED`), phát `access_changed` (đóng stream SSE), audit. Đã khóa → không gì.
 */
export async function disableMemberAccountById(deps: MemberAccountsDeps, ctx: AccessContext, accountId: string): Promise<void> {
  await onAccount(deps, ctx, accountId, null, async (tx, account) => {
    if (!(await disableMemberAccount(tx, account))) return;
    await realtime.accessChanged(tx, { userId: account.id, organizationId: ctx.organizationId });
    await record(tx, ctx, 'member_account.disabled', account.id, ['disabled_at']);
  });
}

/**
 * `POST …/:accountId/enable` ("Mở khóa", grant nhóm): xóa `disabled_at` và mọi session còn sót, audit, email tóm tắt.
 * Đang mở → không gì (grant vẫn phải hợp lệ). Người gọi đã `MemberAccountNoticeQueues.ready()`.
 */
export async function enableMemberAccountById(
  deps: MemberAccountsDeps,
  ctx: AccessContext,
  accountId: string,
  reauth: ReauthProof,
): Promise<void> {
  await onAccount(deps, ctx, accountId, reauth, async (tx, account) => {
    if (!(await enableMemberAccount(tx, account))) return;
    await record(tx, ctx, 'member_account.enabled', account.id, ['disabled_at']);
    await enqueueMemberAccountNotice(deps.boss, tx, ctx.organizationId);
  });
}

/**
 * `POST …/:accountId/reset-password` (grant nhóm): băm ngoài transaction, rồi ghi mật khẩu mới, xóa mọi session, phát
 * `access_changed`, audit, email tóm tắt. Người gọi đã `MemberAccountNoticeQueues.ready()`.
 */
export async function resetMemberAccountPasswordById(
  deps: MemberAccountsDeps,
  ctx: AccessContext,
  accountId: string,
  password: string,
  reauth: ReauthProof,
): Promise<void> {
  const passwordHash = await deps.accounts.hashPassword(password);
  await onAccount(deps, ctx, accountId, reauth, async (tx, account) => {
    await resetMemberAccountPassword(tx, account, passwordHash);
    await realtime.accessChanged(tx, { userId: account.id, organizationId: ctx.organizationId });
    await record(tx, ctx, 'member_account.password_reset', account.id, ['password']);
    await enqueueMemberAccountNotice(deps.boss, tx, ctx.organizationId);
  });
}

/**
 * `POST …/:accountId/unlock-sign-in` ("Gỡ tạm khóa", không cần xác nhận lại): xóa khóa đăng nhập `username:` và `user:`
 * của tài khoản (giữ khóa theo IP), audit. Không tạm khóa → không gì.
 */
export async function unlockMemberAccountSignInById(
  deps: MemberAccountsDeps,
  ctx: AccessContext,
  accountId: string,
): Promise<void> {
  await onAccount(deps, ctx, accountId, null, async (tx, account) => {
    if (!(await deps.accounts.unlockSignIn(tx, account))) return;
    await record(tx, ctx, 'member_account.sign_in_unlocked', account.id);
  });
}

/**
 * `DELETE …/:accountId` ("Xóa", không cần xác nhận lại), một transaction: khóa tài khoản `FOR UPDATE` (chặn gán mới), rồi
 * mỗi Sự kiện có dòng của tài khoản (theo id tăng dần): khóa Sự kiện + `revokeEventMember` (dòng `active` → `revoked`,
 * `access_changed` theo Sự kiện, kết nối Google Sheets người đó cấp); rồi `deleted_at`, xóa mọi session, `access_changed`,
 * audit. Dòng `users` giữ lại cho tên trong lịch sử check-in. Người gọi đã `SheetRevocationQueues.ready()`.
 */
export async function deleteMemberAccountById(deps: MemberAccountsDeps, ctx: AccessContext, accountId: string): Promise<void> {
  await onAccount(deps, ctx, accountId, null, async (tx, account) => {
    const rows = await eventMembersOfOrganization(tx, ctx);
    // Chỉ Sự kiện có dòng `active` (dòng đã thu hồi không cần khóa Sự kiện hay ghi gì).
    const eventIds = [
      ...new Set(rows.filter((row) => row.userId === account.id && row.status === 'active').map((row) => row.eventId)),
    ].sort();
    for (const eventId of eventIds) {
      const event = await lockEventForCheckerInvite(tx, ctx, eventId);
      await revokeEventMember(tx, deps.boss, ctx, event.id, account.id, ctx.userId);
    }
    await markMemberAccountDeleted(tx, account);
    await realtime.accessChanged(tx, { userId: account.id, organizationId: ctx.organizationId });
    await record(tx, ctx, 'member_account.deleted', account.id, ['deleted_at']);
  });
}
