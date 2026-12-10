import {
  CheckerAction,
  ErrorCode,
  EventMemberAccountStatus,
  EVENT_PERMISSION_PRESETS,
  Permission,
  toEventIso,
  type AssignableAccountList,
  type CheckerList,
  type CheckerListItem,
} from '@tickee/contracts';
import {
  assignMember,
  checkerNotFound,
  eventMemberOf,
  eventMemberUserIdsOf,
  memberAccessWindowOf,
  memberStatusOf,
  revokePendingEventInvitationsOfUser,
  scannersOf,
  selfMemberChangeForbidden,
  setScannerStatus,
  type AccessWindowEvent,
  type ScannerRow,
} from '../modules/event-access/index.js';
import { checkinEventOf, lockEventForCheckerInvite } from '../modules/event/index.js';
import {
  lockMemberAccountByUsername,
  memberAccountProfilesOf,
  memberAccountsForAssignment,
  userContacts,
  type MemberAccountProfile,
  type UserContact,
} from '../modules/identity/index.js';
import { isOwnerOf } from '../modules/organizer/index.js';
import type { AccessContext } from '../platform/access/index.js';
import type { Database, DbExecutor, Tx } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';
import { realtime } from '../platform/realtime/index.js';
import { lockRowAccount } from './event-members.flow.js';

/*
 * Người Soát vé của Sự kiện ở tab Check-in (Story 5.6, 11.3, FR-26, AD-26, AD-30): danh sách, ô chọn tài khoản, gán bộ Soát
 * vé, thu hồi, khôi phục. Owner và Thành viên Sự kiện có `checkers.manage`. Chỉ dòng có tập quyền đúng bằng bộ Soát vé
 * (`event-access.scannersOf`); thành viên có quyền khác không hiện ở đây (Owner quản lý ở tab Thành viên). Ở flows vì ghép
 * `event-access` (dòng), `event` (khóa Sự kiện), `identity` (Tài khoản Thành viên: khóa, tên) và `organizer` (kiểm lại
 * Owner).
 *
 * Lệnh ghi (Story 11.3, AD-30), một transaction: kiểm lại Owner (`isOwnerOf … FOR SHARE`) → khóa tài khoản đích `users FOR
 * SHARE` → khóa Sự kiện `FOR UPDATE` → người gọi không còn là Owner thì kiểm lại dòng `event_members` của họ (`FOR SHARE`,
 * `effectivePermissions` qua `memberStatusOf`) phải còn `checkers.manage` (không → `403 FORBIDDEN_ROLE`) → dòng đích.
 * Dòng của người gọi khóa SAU Sự kiện, theo thứ tự toàn cục `users` → `events` → `event_members`: Owner thu hồi chính người
 * đó cùng lúc khóa theo cùng thứ tự, nên hai bên không đợi chéo. Có ghi thì phát `access_changed`.
 */

/** `CheckerListItem` của một dòng: tên đã trim (rỗng → `null`), hồ sơ Tài khoản Thành viên (Tài khoản Tickee cũ → `null`). */
function toChecker(
  row: ScannerRow,
  contact: UserContact | undefined,
  profile: MemberAccountProfile | undefined,
  event: AccessWindowEvent,
): CheckerListItem {
  // Story 11.4: dòng ở đây luôn đúng bộ Soát vé, hết ở `accessEndsAt` của Sự kiện.
  const window = memberAccessWindowOf(event, EVENT_PERMISSION_PRESETS.scanner);
  return {
    id: row.id,
    name: contact?.name.trim() || null,
    email: contact?.email ?? null,
    phone: contact?.phone ?? null,
    username: profile?.username ?? null,
    displayName: profile?.displayName ?? null,
    accountStatus: profile ? (profile.disabled ? EventMemberAccountStatus.DISABLED : EventMemberAccountStatus.ACTIVE) : null,
    acceptedAt: toEventIso(row.acceptedAt),
    status: row.status,
    revokedAt: row.revokedAt ? toEventIso(row.revokedAt) : null,
    // Tự "Rời Sự kiện" (Story 10.5-b), cùng nghĩa `EventMember.left`: dòng `revoked` mà người thu hồi là chính họ.
    left: row.status === 'revoked' && row.revokedBy === row.userId,
    accessEndsAt: toEventIso(window.accessEndsAt),
    expired: window.expired,
  };
}

async function toCheckers(
  db: DbExecutor,
  ctx: Pick<AccessContext, 'organizationId'>,
  event: AccessWindowEvent,
  rows: readonly ScannerRow[],
) {
  const ids = [...new Set(rows.map((row) => row.userId))];
  const [contacts, profiles] = await Promise.all([
    userContacts(db, ids),
    memberAccountProfilesOf(db, ctx.organizationId, ids),
  ]);
  // Dòng của Tài khoản Thành viên đã xóa: tài khoản không còn trong BTC (dòng đã bị thu hồi lúc xóa).
  return rows
    .filter((row) => !profiles.get(row.userId)?.deleted)
    .map((row) => toChecker(row, contacts.get(row.userId), profiles.get(row.userId), event));
}

/**
 * Mọi người Soát vé của Sự kiện `eventId` (kể cả đã bị thu hồi), theo lúc vào tăng dần. Sự kiện đọc qua `orgScope` (guard
 * đã kiểm; biến mất giữa chừng → `404 EVENT_NOT_FOUND`). Dòng của Tài khoản Thành viên đã xóa không có.
 */
export async function listCheckers(db: Database, ctx: AccessContext, eventId: string): Promise<CheckerList> {
  const event = await checkinEventOf(db.orm, ctx, eventId);
  return { checkers: await toCheckers(db.orm, ctx, event, await scannersOf(db.orm, ctx, event.id)) };
}

/**
 * `GET …/checkers/assignable` (Story 11.3): Tài khoản Thành viên chưa xóa của BTC (kể cả đang khóa) chưa có dòng nào ở Sự
 * kiện, chỉ tên đăng nhập và tên hiển thị (AD-26).
 */
export async function listAssignableCheckers(
  db: Database,
  ctx: AccessContext,
  eventId: string,
): Promise<AssignableAccountList> {
  const event = await checkinEventOf(db.orm, ctx, eventId);
  const [accounts, taken] = await Promise.all([
    memberAccountsForAssignment(db.orm, ctx.organizationId),
    eventMemberUserIdsOf(db.orm, ctx, event.id),
  ]);
  return {
    accounts: accounts
      .filter((account) => !taken.has(account.id))
      .map((account) => ({ username: account.username, displayName: account.displayName })),
    organizationHasAccounts: accounts.length > 0,
  };
}

const notCheckerManager = () =>
  new AppError(ErrorCode.FORBIDDEN_ROLE, 'Bạn không còn quyền quản lý người soát vé ở Sự kiện này.', {
    details: { permission: Permission.CHECKERS_MANAGE },
  });

/** Kiểm lại người gọi trong `tx` (bước 1): còn là Owner của BTC (khóa dòng Owner `FOR SHARE`)? */
const stillOwner = (tx: Tx, ctx: AccessContext) => isOwnerOf(tx, ctx.userId, ctx.organizationId, { lock: 'share' });

/**
 * Người gọi không phải Owner: dòng của họ ở Sự kiện (đã khóa Sự kiện) còn `checkers.manage` theo `effectivePermissions`,
 * khóa `FOR SHARE` tới hết `tx`. Không → `403 FORBIDDEN_ROLE`.
 */
async function assertStillCheckerManager(tx: Tx, ctx: AccessContext, eventId: string): Promise<void> {
  const mine = await memberStatusOf(tx, ctx, eventId, ctx.userId, { lock: 'share' });
  if (mine?.status !== 'active' || !mine.permissions.includes(Permission.CHECKERS_MANAGE)) throw notCheckerManager();
}

/**
 * `POST …/checkers` (Story 11.3): gán Tài khoản Thành viên `username` của BTC với đúng bộ Soát vé, không cần xác nhận lại.
 * Theo thứ tự khóa ở đầu file; tài khoản đã có dòng bất kỳ ở Sự kiện → `409 EVENT_MEMBER_ASSIGNED` (không lộ dòng đó); quyền
 * Soát vé đã hết (Sự kiện đã hủy, đã kết thúc) → `409 EVENT_ACCESS_WINDOW_CLOSED` (`event-access.assignMember`). Audit `event_member.assigned`, phát `access_changed`.
 */
export async function assignChecker(
  db: Database,
  ctx: AccessContext,
  eventId: string,
  username: string,
): Promise<CheckerListItem> {
  return db.transaction(async (tx) => {
    const found = await checkinEventOf(tx, ctx, eventId);
    const owner = await stillOwner(tx, ctx);
    const account = await lockMemberAccountByUsername(tx, username, ctx.organizationId, 'share');
    if (account.id === ctx.userId) throw selfMemberChangeForbidden();
    const event = await lockEventForCheckerInvite(tx, ctx, found.id);
    if (!owner) await assertStillCheckerManager(tx, ctx, event.id);
    const { member } = await assignMember(tx, ctx, event, account.id, EVENT_PERMISSION_PRESETS.scanner, {
      onlyIfAbsent: true,
    });
    await realtime.accessChanged(tx, { userId: account.id, organizationId: ctx.organizationId, eventId: event.id });
    const [checker] = await toCheckers(tx, ctx, event, [
      {
        id: member.id,
        userId: member.userId,
        status: member.status,
        acceptedAt: member.joinedAt,
        revokedAt: null,
        revokedBy: member.revokedBy,
      },
    ]);
    if (!checker) throw new Error('assignChecker: tài khoản vừa khóa không còn hồ sơ');
    return checker;
  });
}

/**
 * "Thu hồi" (`revoke`) hoặc "Khôi phục" (`restore`) người Soát vé `checkerId`, theo thứ tự khóa ở đầu file, rồi
 * `event-access.setScannerStatus` (luật trạng thái Sự kiện, dòng khác bộ Soát vé → `409 EVENT_MEMBER_NOT_SCANNER`, tự rời,
 * trạng thái đích). Đọc dòng trước khi khóa để biết tài khoản chủ dòng: sai dạng, lạ, của Sự kiện khác → `404 NOT_FOUND`;
 * của chính người gọi → `403 FORBIDDEN_ROLE`. Thu hồi vừa đổi dòng: mọi lời mời email đang chờ gửi tới email người đó ở
 * Sự kiện bị thu hồi trong cùng transaction (lời mời cũ không dùng được sau "Khôi phục"). Có ghi thì phát `access_changed`.
 */
export async function setCheckerStatus(
  db: Database,
  ctx: AccessContext,
  eventId: string,
  checkerId: string,
  action: CheckerAction,
): Promise<void> {
  await db.transaction(async (tx) => {
    const found = await checkinEventOf(tx, ctx, eventId);
    const owner = await stillOwner(tx, ctx);
    const row = await eventMemberOf(tx, ctx, found.id, checkerId);
    if (!row) {
      // Không có dòng: `setScannerStatus` vẫn xét trạng thái Sự kiện trước (khôi phục ở Sự kiện đã hủy/kết thúc → `409`), rồi
      // `404 NOT_FOUND`.
      await setScannerStatus(tx, ctx, await lockEventForCheckerInvite(tx, ctx, found.id), checkerId, action, owner);
      throw checkerNotFound();
    }
    if (row.userId === ctx.userId) throw selfMemberChangeForbidden();
    await lockRowAccount(tx, ctx, row.userId);
    const event = await lockEventForCheckerInvite(tx, ctx, found.id);
    if (!owner) await assertStillCheckerManager(tx, ctx, event.id);
    const change = await setScannerStatus(tx, ctx, event, row.id, action, owner);
    if (!change.changed) return;
    if (action === CheckerAction.REVOKE) await revokePendingEventInvitationsOfUser(tx, ctx, event.id, change.userId);
    // Stream SSE của người đó đóng khi `tx` commit (Story 11.1, AD-17): mở lại qua guard với quyền mới.
    await realtime.accessChanged(tx, { userId: change.userId, organizationId: ctx.organizationId, eventId: event.id });
  });
}
