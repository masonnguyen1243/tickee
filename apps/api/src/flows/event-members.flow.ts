import {
  AccountKind,
  ErrorCode,
  EVENT_PERMISSION_PRESETS,
  EventMemberAccountStatus,
  Permission,
  toEventIso,
  type AssignEventMemberRequest,
  type EventMember,
  type EventMemberList,
  type EventPermission,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import {
  assignMember,
  eventMemberNotFound,
  eventMemberOf,
  eventMembersOf,
  eventMemberUserOf,
  memberAccessWindowOf,
  restoreEventMember as restoreMemberRow,
  revokeMemberOfEvent,
  selfMemberChangeForbidden,
  setEventMemberPermissions,
  type AccessWindowEvent,
  type EventMemberRow,
} from '../modules/event-access/index.js';
import { checkinEventOf, lockEventForMemberChange } from '../modules/event/index.js';
import {
  lockMemberAccount,
  lockMemberAccountByUsername,
  memberAccountProfilesOf,
  memberAccountStatesOf,
  userContacts,
  type MemberAccountProfile,
  type UserContact,
} from '../modules/identity/index.js';
import { revokeSheetConnectionOfGrantorForEvent } from '../modules/integration/index.js';
import { enqueueMemberAccountNotice, isOwnerOf } from '../modules/organizer/index.js';
import type { AccessContext } from '../platform/access/index.js';
import { audit, type AuditAction } from '../platform/audit/index.js';
import type { Database, DbExecutor, Tx } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';
import { realtime } from '../platform/realtime/index.js';

/*
 * Owner gán và quản lý Thành viên Sự kiện (Story 10.2, 11.3, FR-4, AD-25, AD-26, AD-30). Ở flows vì mỗi lệnh ghép
 * `event-access` (`event_members`), `event` (khóa dòng Sự kiện), `identity` (Tài khoản Thành viên, tên thành viên), `organizer` (Owner) và `integration` (kết nối Google Sheets của người mất
 * quyền), mà `event-access` không được gọi `organizer` hay `integration`. Mọi route đòi `members.manage` (chỉ Owner; guard
 * nhánh BTC không tra Sự kiện), nên Sự kiện lạ, sai dạng hay của BTC khác trả `404 EVENT_NOT_FOUND` từ đây, trước mọi kiểm
 * khác.
 *
 * Khóa (Story 11.3, AD-30), mọi lệnh gán, sửa quyền, thu hồi, khôi phục theo thứ tự toàn cục `organizations` →
 * `member_username_prefixes` → `users` → `events` → `event_members`: kiểm lại người gọi còn là Owner (`isOwnerOf … FOR
 * SHARE`) → khóa Tài khoản Thành viên chủ dòng `FOR SHARE` (`lockMemberAccount`) → khóa Sự kiện
 * `FOR UPDATE` → dòng `event_members`. Lệnh xóa tài khoản (Story 11.2)
 * khóa `users FOR UPDATE` rồi `events`, nên hai bên không đợi chéo; gán chờ lệnh xóa đang chạy rồi thấy tài khoản đã xóa
 * (`404 MEMBER_ACCOUNT_NOT_FOUND`). Các lệnh của cùng Sự kiện chạy tuần tự. Lệnh có thể enqueue email: người gọi đã
 * `ready()` các queue trước transaction.
 */

export interface EventMembersDeps {
  db: Database;
  boss: PgBoss;
}

type Scope = Pick<AccessContext, 'organizationId'>;

/**
 * Một dòng thành viên ghép với tên, email, số điện thoại (`identity.userContacts`) và hồ sơ Tài khoản Thành viên
 * (`identity.memberAccountProfilesOf`, Story 11.3) của tài khoản, cho tab Thành viên của Sự kiện. `name`: tên đã trim,
 * rỗng → `null`; tài khoản không còn → `name`, `email`, `phone` đều `null`. Không có hồ sơ → `username`, `displayName`,
 * `accountStatus` đều `null`.
 */
export function toEventMember(
  row: EventMemberRow,
  contact: UserContact | undefined,
  profile: MemberAccountProfile | undefined,
  event: AccessWindowEvent,
): EventMember {
  // Story 11.4: mốc quyền cuối cùng của dòng và "Hết quyền", theo cửa sổ của Sự kiện.
  const window = memberAccessWindowOf(event, row.permissions);
  return {
    id: row.id,
    name: contact?.name.trim() || null,
    email: contact?.email ?? null,
    phone: contact?.phone ?? null,
    username: profile?.username ?? null,
    displayName: profile?.displayName ?? null,
    accountStatus: profile ? (profile.disabled ? EventMemberAccountStatus.DISABLED : EventMemberAccountStatus.ACTIVE) : null,
    permissions: row.permissions,
    joinedAt: toEventIso(row.joinedAt),
    status: row.status,
    accessEndsAt: toEventIso(window.accessEndsAt),
    expired: window.expired,
  };
}

/**
 * Tên, liên hệ và hồ sơ Tài khoản Thành viên của các dòng `rows` (BTC `scope`), rồi ghép thành `EventMember`. Dòng của Tài
 * khoản Thành viên đã xóa bị bỏ (tài khoản không còn trong BTC; dòng của nó đã bị thu hồi lúc xóa). `windowOf`: cửa sổ
 * quyền của Sự kiện của dòng (Story 11.4); không có (Sự kiện không còn) → bỏ dòng.
 */
export async function toEventMembers<R extends EventMemberRow>(
  db: DbExecutor,
  scope: Scope,
  rows: readonly R[],
  windowOf: (row: R) => AccessWindowEvent | undefined,
): Promise<EventMember[]> {
  const ids = [...new Set(rows.map((row) => row.userId))];
  const [contacts, profiles] = await Promise.all([
    userContacts(db, ids),
    memberAccountProfilesOf(db, scope.organizationId, ids),
  ]);
  return rows.flatMap((row) => {
    const event = windowOf(row);
    if (!event || profiles.get(row.userId)?.deleted) return [];
    return [toEventMember(row, contacts.get(row.userId), profiles.get(row.userId), event)];
  });
}

/**
 * `GET …/members`: mọi thành viên của Sự kiện (kể cả chỉ có quyền Soát vé và đã bị thu hồi) theo lúc vào tăng dần. Dòng
 * của Tài khoản Thành viên đã xóa không có.
 */
export async function listEventMembers(db: Database, ctx: AccessContext, eventId: string): Promise<EventMemberList> {
  const event = await checkinEventOf(db.orm, ctx, eventId);
  const rows = await eventMembersOf(db.orm, ctx, event.id);
  return { members: await toEventMembers(db.orm, ctx, rows, () => event) };
}

const notOwner = () => new AppError(ErrorCode.FORBIDDEN_ROLE, 'Chỉ Owner thực hiện được thao tác này.');

/** Kiểm lại trong `tx` người gọi còn là Owner của BTC (khóa dòng Owner `FOR SHARE` tới hết `tx`). */
export async function assertStillOwner(tx: Tx, ctx: Pick<AccessContext, 'organizationId' | 'userId'>): Promise<void> {
  if (!(await isOwnerOf(tx, ctx.userId, ctx.organizationId, { lock: 'share' }))) throw notOwner();
}

/**
 * Khóa `FOR SHARE` dòng `users` của tài khoản chủ một dòng `event_members` khi đó là Tài khoản Thành viên của BTC `scope`
 * (Story 11.3, AD-30), trước khi khóa Sự kiện: lệnh xóa tài khoản đang chạy thì chờ nó rồi gặp `404
 * MEMBER_ACCOUNT_NOT_FOUND`. Tài khoản không phải Tài khoản Thành viên của BTC (không còn dòng như vậy sau migration
 * 0063) thì không khóa gì.
 */
export async function lockRowAccount(tx: Tx, scope: Scope, userId: string): Promise<void> {
  const state = (await memberAccountStatesOf(tx, [userId])).get(userId);
  if (state?.kind === AccountKind.MEMBER_ACCOUNT && state.organizationId === scope.organizationId) {
    await lockMemberAccount(tx, userId, scope.organizationId, 'share');
  }
}

/**
 * Phần chung của sửa quyền, thu hồi, khôi phục theo `memberId` ở tab Thành viên: một transaction; Sự kiện của BTC (`404
 * EVENT_NOT_FOUND`) → kiểm lại Owner → đọc dòng (`404 NOT_FOUND`; của chính người gọi → `403
 * FORBIDDEN_ROLE`) → khóa tài khoản chủ dòng → khóa Sự kiện → `work`.
 */
async function onMember<T>(
  db: Database,
  ctx: AccessContext,
  eventId: string,
  memberId: string,
  work: (tx: Tx, event: Awaited<ReturnType<typeof lockEventForMemberChange>>, row: EventMemberRow) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const found = await checkinEventOf(tx, ctx, eventId);
    await assertStillOwner(tx, ctx);
    const row = await eventMemberOf(tx, ctx, found.id, memberId);
    if (!row) throw eventMemberNotFound();
    if (row.userId === ctx.userId) throw selfMemberChangeForbidden();
    await lockRowAccount(tx, ctx, row.userId);
    const event = await lockEventForMemberChange(tx, ctx, found.id);
    return work(tx, event, row);
  });
}

/**
 * Gán hay sửa thành tập có quyền ngoài bộ Soát vé (11/12/2026, Mason): ghi audit `member_account.*` của tài khoản và hẹn
 * email tóm tắt cho Owner (`organizer.enqueueMemberAccountNotice`) trong `tx`. Tập chỉ trong bộ Soát vé: không làm gì.
 * Người gọi đã `MemberAccountNoticeQueues.ready()` trước transaction.
 */
async function noticeOwnerOfAccess(
  tx: Tx,
  boss: PgBoss,
  ctx: AccessContext,
  accountId: string,
  permissions: readonly EventPermission[],
  action: Extract<AuditAction, 'member_account.event_assigned' | 'member_account.event_permissions_changed'>,
): Promise<void> {
  if (permissions.every((permission) => EVENT_PERMISSION_PRESETS.scanner.includes(permission))) return;
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action,
    target: { type: 'member_account', id: accountId },
    changedFields: ['permissions'],
  });
  await enqueueMemberAccountNotice(boss, tx, ctx.organizationId);
}

/** Kết quả gán: dòng sau lệnh và `created` (vừa chèn dòng mới → `201`). */
export interface AssignEventMemberResult {
  member: EventMember;
  created: boolean;
}

/**
 * `POST …/members` (Story 11.3): gán Tài khoản Thành viên `username` của BTC với tập `permissions`, một transaction theo
 * thứ tự khóa ở đầu file: Sự kiện của BTC (`404 EVENT_NOT_FOUND`) → kiểm lại Owner → khóa tài khoản theo tên trong `memberAccountScope` (`404 MEMBER_ACCOUNT_NOT_FOUND`; đang khóa vẫn gán được)
 * → khóa Sự kiện → `event-access.assignMember` (chèn / khôi phục với tập mới / giữ nguyên / `409 EVENT_MEMBER_ASSIGNED`).
 * Có ghi thì phát `access_changed` (stream SSE của người đó đóng, mở lại với quyền mới) và, khi tập có quyền ngoài bộ Soát
 * vé, hẹn email tóm tắt cho Owner (`noticeOwnerOfAccess`).
 */
export async function assignEventMember(
  deps: EventMembersDeps,
  ctx: AccessContext,
  eventId: string,
  input: AssignEventMemberRequest,
): Promise<AssignEventMemberResult> {
  return deps.db.transaction(async (tx) => {
    const found = await checkinEventOf(tx, ctx, eventId);
    await assertStillOwner(tx, ctx);
    const account = await lockMemberAccountByUsername(tx, input.username, ctx.organizationId, 'share');
    if (account.id === ctx.userId) throw selfMemberChangeForbidden();
    const event = await lockEventForMemberChange(tx, ctx, found.id);
    const result = await assignMember(tx, ctx, event, account.id, input.permissions);
    if (result.outcome !== 'unchanged') {
      await realtime.accessChanged(tx, { userId: account.id, organizationId: ctx.organizationId, eventId: event.id });
      await noticeOwnerOfAccess(tx, deps.boss, ctx, account.id, input.permissions, 'member_account.event_assigned');
    }
    const [member] = await toEventMembers(tx, ctx, [result.member], () => event);
    if (!member) throw new Error('assignEventMember: tài khoản vừa khóa không còn hồ sơ');
    return { member, created: result.outcome === 'assigned' };
  });
}

/**
 * Flow chung khi một người mất quyền ở một Sự kiện (AD-23, AD-30), trong `tx` của bên gọi đã khóa dòng Sự kiện
 * `FOR UPDATE`: dòng `active` của `userId` chuyển `revoked` (người thu hồi `actorUserId`; audit `event_member.revoked`),
 * và kết nối Google Sheets của Sự kiện do chính người đó cấp chuyển `auth_revoked` (`grantor_removed`), trong cùng
 * transaction. Không có dòng `active` → `false`, không ghi gì (kết nối giữ nguyên). Request kế tiếp của người đó ở Sự kiện nhận
 * `403 EVENT_ACCESS_REVOKED`. Người gọi đã `SheetRevocationQueues.ready()` trước transaction.
 */
export async function revokeEventMember(
  tx: Tx,
  boss: PgBoss,
  scope: Scope,
  eventId: string,
  userId: string,
  actorUserId: string,
): Promise<boolean> {
  const revokedId = await revokeMemberOfEvent(tx, scope, eventId, userId, actorUserId);
  if (revokedId === null) return false;
  // Stream SSE của người đó ở Sự kiện (và cấp BTC) đóng khi `tx` commit (Story 11.1, AD-17).
  await realtime.accessChanged(tx, { userId, organizationId: scope.organizationId, eventId });
  await revokeSheetConnectionOfGrantorForEvent(tx, boss, scope, eventId, userId);
  return true;
}

/**
 * `POST …/members/:memberId/revoke`: theo thứ tự khóa ở đầu file (`onMember`), rồi `revokeEventMember`. Không cần xác nhận
 * lại (thu hồi không mở thêm quyền).
 */
export async function revokeEventMemberById(
  deps: EventMembersDeps,
  ctx: AccessContext,
  eventId: string,
  memberId: string,
): Promise<void> {
  await onMember(deps.db, ctx, eventId, memberId, async (tx, event) => {
    const userId = await eventMemberUserOf(tx, ctx, event.id, memberId);
    await revokeEventMember(tx, deps.boss, ctx, event.id, userId, ctx.userId);
  });
}

/**
 * `POST …/members/:memberId/restore`: theo thứ tự khóa ở đầu file (`onMember`), rồi `event-access.restoreEventMember` (về
 * `active`, tập quyền cũ). Không cần xác nhận lại.
 */
export async function restoreEventMember(
  db: Database,
  ctx: AccessContext,
  eventId: string,
  memberId: string,
): Promise<void> {
  await onMember(db, ctx, eventId, memberId, async (tx, event) => {
    const restoredUserId = await restoreMemberRow(tx, ctx, event, memberId);
    if (restoredUserId) {
      await realtime.accessChanged(tx, { userId: restoredUserId, organizationId: ctx.organizationId, eventId: event.id });
    }
  });
}

/**
 * `PATCH …/members/:memberId`: theo thứ tự khóa ở đầu file (`onMember`), thay tập quyền; dòng `revoked` → `409`, cùng tập →
 * `204` không ghi; không cần xác nhận lại (11/12/2026: Mason bỏ); tập mới có quyền ngoài bộ Soát vé thì hẹn email tóm
 * tắt cho Owner (`noticeOwnerOfAccess`). Thay tập quyền (`event-access.setEventMemberPermissions`). Người đó vừa mất `event.edit` thì kết nối Google Sheets họ cấp ở Sự
 * kiện chuyển `auth_revoked` trong cùng transaction, như khi thu hồi. Sửa được ở mọi trạng thái Sự kiện.
 */
export async function changeEventMemberPermissions(
  deps: EventMembersDeps,
  ctx: AccessContext,
  eventId: string,
  memberId: string,
  permissions: readonly EventPermission[],
): Promise<void> {
  await onMember(
    deps.db,
    ctx,
    eventId,
    memberId,
    async (tx, event) => {
      const change = await setEventMemberPermissions(tx, ctx, event, memberId, permissions);
      if (!change.changed) return;
      await noticeOwnerOfAccess(tx, deps.boss, ctx, change.userId, change.after, 'member_account.event_permissions_changed');
      // Bộ lọc stream chụp quyền lúc mở: đóng để web mở lại với tập quyền mới (Story 11.1, AD-17).
      await realtime.accessChanged(tx, { userId: change.userId, organizationId: ctx.organizationId, eventId: event.id });
      const edit: EventPermission = Permission.EVENT_EDIT;
      if (change.before.includes(edit) && !change.after.includes(edit)) {
        await revokeSheetConnectionOfGrantorForEvent(tx, deps.boss, ctx, event.id, change.userId);
      }
    },
  );
}
