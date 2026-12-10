import {
  AccountKind,
  ErrorCode,
  EVENT_PERMISSION_PRESETS,
  EventMemberAccountStatus,
  Permission,
  ReauthScope,
  toEventIso,
  type AssignEventMemberRequest,
  type EventInvitation,
  type EventMember,
  type EventMemberList,
  type EventPermission,
  type InviteEventMemberRequest,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import {
  assignMember,
  createEventInvitation,
  eventMemberNotFound,
  eventMemberOf,
  eventMembersOf,
  eventMemberUserOf,
  memberAccessWindowOf,
  memberRowOf,
  pendingEventInvitationsOf,
  resendEventInvitationEmail,
  restoreEventMember as restoreMemberRow,
  revokeEventInvitation as revokeInvitationRow,
  revokeMemberOfEvent,
  revokePendingEventInvitationsOfUser,
  selfMemberChangeForbidden,
  setEventMemberPermissions,
  type AccessWindowEvent,
  type EventMemberRevocationReason,
  type EventMemberRow,
} from '../modules/event-access/index.js';
import { checkinEventById, checkinEventOf, lockEventForCheckerInvite } from '../modules/event/index.js';
import {
  assertReauthGroup,
  findUserIdByEmail,
  lockMemberAccount,
  lockMemberAccountByUsername,
  memberAccountProfilesOf,
  memberAccountStatesOf,
  userContacts,
  type MemberAccountProfile,
  type ReauthProof,
  type UserContact,
} from '../modules/identity/index.js';
import { revokeSheetConnectionOfGrantorForEvent } from '../modules/integration/index.js';
import { isOwnerOf, organizationNameOf } from '../modules/organizer/index.js';
import type { AccessContext } from '../platform/access/index.js';
import type { Database, DbExecutor, Tx } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';
import { realtime } from '../platform/realtime/index.js';

/*
 * Owner gán và quản lý Thành viên Sự kiện (Story 10.2, 11.3, FR-4, AD-25, AD-26, AD-30). Ở flows vì mỗi lệnh ghép
 * `event-access` (`event_members`, `event_invitations`), `event` (khóa dòng Sự kiện), `identity` (Tài khoản Thành viên,
 * grant nhóm, tên và email thành viên), `organizer` (Owner, tên BTC) và `integration` (kết nối Google Sheets của người mất
 * quyền), mà `event-access` không được gọi `organizer` hay `integration`. Mọi route đòi `members.manage` (chỉ Owner; guard
 * nhánh BTC không tra Sự kiện), nên Sự kiện lạ, sai dạng hay của BTC khác trả `404 EVENT_NOT_FOUND` từ đây, trước mọi kiểm
 * khác.
 *
 * Khóa (Story 11.3, AD-30), mọi lệnh gán, sửa quyền, thu hồi, khôi phục theo thứ tự toàn cục `organizations` →
 * `member_username_prefixes` → `users` → `events` → `event_members`: kiểm lại người gọi còn là Owner (`isOwnerOf … FOR
 * SHARE`) → (grant nhóm khi cần) → khóa Tài khoản Thành viên chủ dòng `FOR SHARE` (`lockMemberAccount`; dòng của Tài
 * khoản Tickee cũ không khóa `users`) → khóa Sự kiện `FOR UPDATE` → dòng `event_members`. Lệnh xóa tài khoản (Story 11.2)
 * khóa `users FOR UPDATE` rồi `events`, nên hai bên không đợi chéo; gán chờ lệnh xóa đang chạy rồi thấy tài khoản đã xóa
 * (`404 MEMBER_ACCOUNT_NOT_FOUND`). Các lệnh của cùng Sự kiện chạy tuần tự và chờ lần nhận lời mời đang chạy (`FOR SHARE`).
 * Lệnh có thể enqueue email: người gọi đã `ready()` các queue trước transaction.
 */

export interface EventMembersDeps {
  db: Database;
  boss: PgBoss;
}

type Scope = Pick<AccessContext, 'organizationId'>;

/**
 * Một dòng thành viên ghép với tên, email, số điện thoại (`identity.userContacts`) và hồ sơ Tài khoản Thành viên
 * (`identity.memberAccountProfilesOf`, Story 11.3) của tài khoản, cho tab Thành viên của Sự kiện và bảng "ai đang ở Sự
 * kiện nào" của BTC. `name`: tên đã trim, rỗng → `null`; tài khoản không còn → `name`, `email`, `phone` đều `null`.
 * Không có hồ sơ (Tài khoản Tickee cũ) → `username`, `displayName`, `accountStatus` đều `null`.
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
    invitedVia: row.invitedVia,
    joinedAt: toEventIso(row.joinedAt),
    status: row.status,
    // Tự "Rời Sự kiện" (Story 10.5-b): dòng `revoked` mà người thu hồi là chính thành viên.
    left: row.status === 'revoked' && row.revokedBy === row.userId,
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
 * `GET …/members`: mọi thành viên của Sự kiện (kể cả chỉ có quyền Soát vé và đã bị thu hồi) theo lúc vào tăng dần, và lời
 * mời còn hiệu lực (web không còn hiện, Story 11.3). Dòng của Tài khoản Thành viên đã xóa không có.
 */
export async function listEventMembers(db: Database, ctx: AccessContext, eventId: string): Promise<EventMemberList> {
  const event = await checkinEventOf(db.orm, ctx, eventId);
  const rows = await eventMembersOf(db.orm, ctx, event.id);
  return {
    members: await toEventMembers(db.orm, ctx, rows, () => event),
    invitations: await pendingEventInvitationsOf(db.orm, ctx, event.id),
  };
}

const notOwner = () => new AppError(ErrorCode.FORBIDDEN_ROLE, 'Chỉ Owner thực hiện được thao tác này.');

/** Kiểm lại trong `tx` người gọi còn là Owner của BTC (khóa dòng Owner `FOR SHARE` tới hết `tx`). */
export async function assertStillOwner(tx: Tx, ctx: Pick<AccessContext, 'organizationId' | 'userId'>): Promise<void> {
  if (!(await isOwnerOf(tx, ctx.userId, ctx.organizationId, { lock: 'share' }))) throw notOwner();
}

/** Tập có quyền ngoài bộ Soát vé: gán hoặc sửa thành tập này mở thêm quyền truy cập, cần grant nhóm (AD-26). */
const needsGroupReauth = (permissions: readonly EventPermission[]): boolean =>
  permissions.some((permission) => !EVENT_PERMISSION_PRESETS.scanner.includes(permission));

/** Grant nhóm `member_accounts` khi tập `permissions` có quyền ngoài bộ Soát vé (Story 11.3). */
async function assertGroupReauthFor(
  tx: Tx,
  ctx: Pick<AccessContext, 'userId'>,
  permissions: readonly EventPermission[],
  reauth: ReauthProof,
): Promise<void> {
  if (needsGroupReauth(permissions)) {
    await assertReauthGroup(tx, { userId: ctx.userId, scope: ReauthScope.MEMBER_ACCOUNTS, ...reauth });
  }
}

/**
 * Khóa `FOR SHARE` dòng `users` của tài khoản chủ một dòng `event_members` khi đó là Tài khoản Thành viên của BTC `scope`
 * (Story 11.3, AD-30), trước khi khóa Sự kiện: lệnh xóa tài khoản đang chạy thì chờ nó rồi gặp `404
 * MEMBER_ACCOUNT_NOT_FOUND`. Dòng của Tài khoản Tickee cũ (lời mời email, link) không khóa gì: Owner vẫn thu hồi được.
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
  work: (tx: Tx, event: Awaited<ReturnType<typeof lockEventForCheckerInvite>>, row: EventMemberRow) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const found = await checkinEventOf(tx, ctx, eventId);
    await assertStillOwner(tx, ctx);
    const row = await eventMemberOf(tx, ctx, found.id, memberId);
    if (!row) throw eventMemberNotFound();
    if (row.userId === ctx.userId) throw selfMemberChangeForbidden();
    await lockRowAccount(tx, ctx, row.userId);
    const event = await lockEventForCheckerInvite(tx, ctx, found.id);
    return work(tx, event, row);
  });
}

/** Kết quả gán: dòng sau lệnh và `created` (vừa chèn dòng mới → `201`). */
export interface AssignEventMemberResult {
  member: EventMember;
  created: boolean;
}

/**
 * `POST …/members` (Story 11.3): gán Tài khoản Thành viên `username` của BTC với tập `permissions`, một transaction theo
 * thứ tự khóa ở đầu file: Sự kiện của BTC (`404 EVENT_NOT_FOUND`) → kiểm lại Owner → grant nhóm khi tập có quyền ngoài
 * bộ Soát vé → khóa tài khoản theo tên trong `memberAccountScope` (`404 MEMBER_ACCOUNT_NOT_FOUND`; đang khóa vẫn gán được)
 * → khóa Sự kiện → `event-access.assignMember` (chèn / khôi phục với tập mới / giữ nguyên / `409 EVENT_MEMBER_ASSIGNED`).
 * Có ghi thì phát `access_changed` (stream SSE của người đó đóng, mở lại với quyền mới).
 */
export async function assignEventMember(
  db: Database,
  ctx: AccessContext,
  eventId: string,
  input: AssignEventMemberRequest,
  reauth: ReauthProof,
): Promise<AssignEventMemberResult> {
  return db.transaction(async (tx) => {
    const found = await checkinEventOf(tx, ctx, eventId);
    await assertStillOwner(tx, ctx);
    await assertGroupReauthFor(tx, ctx, input.permissions, reauth);
    const account = await lockMemberAccountByUsername(tx, input.username, ctx.organizationId, 'share');
    if (account.id === ctx.userId) throw selfMemberChangeForbidden();
    const event = await lockEventForCheckerInvite(tx, ctx, found.id);
    const result = await assignMember(tx, ctx, event, account.id, input.permissions);
    if (result.outcome !== 'unchanged') {
      await realtime.accessChanged(tx, { userId: account.id, organizationId: ctx.organizationId, eventId: event.id });
    }
    const [member] = await toEventMembers(tx, ctx, [result.member], () => event);
    if (!member) throw new Error('assignEventMember: tài khoản vừa khóa không còn hồ sơ');
    return { member, created: result.outcome === 'assigned' };
  });
}

/**
 * `POST …/invitations`: một transaction. Khóa Sự kiện → email của Owner BTC → `409 EVENT_INVITATION_OWNER` → phần còn
 * lại ở `event-access.createEventInvitation` (người đang `revoked`, hạn mức 24 giờ, thu hồi lời mời đang chờ của cùng
 * email, chèn, audit, enqueue email bằng chính `tx`). Mời được ở mọi trạng thái Sự kiện. Người đã là thành viên `active`
 * vẫn mời được (nhận thì tập quyền thành hợp hai tập).
 */
export async function inviteEventMember(
  deps: EventMembersDeps,
  ctx: AccessContext,
  eventId: string,
  input: InviteEventMemberRequest,
): Promise<EventInvitation> {
  return deps.db.transaction(async (tx) => {
    const event = await lockEventForCheckerInvite(tx, ctx, eventId);
    const organizationName = await organizationNameOf(tx, ctx);
    if (organizationName === null) throw new Error('inviteEventMember: BTC của người gọi không còn');
    const inviteeUserId = await findUserIdByEmail(tx, input.email);
    if (inviteeUserId && (await isOwnerOf(tx, inviteeUserId, ctx.organizationId))) {
      throw new AppError(
        ErrorCode.EVENT_INVITATION_OWNER,
        'Email này là của Owner BTC. Owner đã có mọi quyền ở Sự kiện.',
      );
    }
    return createEventInvitation(tx, deps.boss, ctx, {
      eventId: event.id,
      email: input.email,
      permissions: input.permissions,
      organizationName,
      inviteeUserId,
    });
  });
}

/** `POST …/invitations/:invitationId/revoke`: Sự kiện phải của BTC, rồi `event-access.revokeEventInvitation`. */
export async function revokeEventInvitation(
  db: Database,
  ctx: AccessContext,
  eventId: string,
  invitationId: string,
): Promise<void> {
  const event = await checkinEventOf(db.orm, ctx, eventId);
  await db.transaction((tx) => revokeInvitationRow(tx, ctx, event.id, invitationId));
}

/**
 * `POST …/invitations/:invitationId/resend` (Story 10.5-c): Sự kiện phải của BTC (`404 EVENT_NOT_FOUND`), rồi
 * `event-access.resendEventInvitationEmail` xếp lại job gửi email của lời mời đang chờ (payload mang tên BTC lúc gửi
 * lại). Không khóa dòng Sự kiện: lệnh chỉ khóa dòng lời mời, không đổi thành viên hay hạn mức. Gửi lại được ở mọi trạng
 * thái Sự kiện, như mời. Người gọi đã `EventInvitationQueues.ready()` trước transaction.
 */
export async function resendEventInvitation(
  deps: EventMembersDeps,
  ctx: AccessContext,
  eventId: string,
  invitationId: string,
): Promise<void> {
  const event = await checkinEventOf(deps.db.orm, ctx, eventId);
  await deps.db.transaction(async (tx) => {
    const organizationName = await organizationNameOf(tx, ctx);
    if (organizationName === null) throw new Error('resendEventInvitation: BTC của người gọi không còn');
    await resendEventInvitationEmail(tx, deps.boss, ctx, event.id, invitationId, organizationName);
  });
}

/**
 * Flow chung khi một người mất quyền ở một Sự kiện (AD-23, AD-30), trong `tx` của bên gọi đã khóa dòng Sự kiện
 * `FOR UPDATE`: dòng `active` của `userId` chuyển `revoked` (người thu hồi `actorUserId`; audit `event_member.revoked`,
 * hoặc `event_member.left` khi `reason` là `left`: chính thành viên tự rời, Story 10.5), và kết nối Google Sheets
 * của Sự kiện do chính người đó cấp chuyển `auth_revoked` (`grantor_removed`), và mọi lời mời đang chờ gửi tới email của
 * người đó ở Sự kiện bị thu hồi, trong cùng transaction. Không có dòng
 * `active` → `false`, không ghi gì (kết nối giữ nguyên). Request kế tiếp của người đó ở Sự kiện nhận
 * `403 EVENT_ACCESS_REVOKED`. Người gọi đã `SheetRevocationQueues.ready()` trước transaction.
 */
export async function revokeEventMember(
  tx: Tx,
  boss: PgBoss,
  scope: Scope,
  eventId: string,
  userId: string,
  actorUserId: string,
  reason: EventMemberRevocationReason = 'revoked',
): Promise<boolean> {
  const revokedId = await revokeMemberOfEvent(tx, scope, eventId, userId, actorUserId, reason);
  if (revokedId === null) return false;
  // Stream SSE của người đó ở Sự kiện (và cấp BTC) đóng khi `tx` commit (Story 11.1, AD-17).
  await realtime.accessChanged(tx, { userId, organizationId: scope.organizationId, eventId });
  await revokeSheetConnectionOfGrantorForEvent(tx, boss, scope, eventId, userId);
  await revokePendingEventInvitationsOfUser(
    tx,
    { organizationId: scope.organizationId, userId: actorUserId },
    eventId,
    userId,
  );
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

/** Không có dòng ở Sự kiện, Sự kiện lạ, id sai dạng, hoặc là Owner của BTC: một mã, một câu (không lộ Sự kiện có thật). */
const notAMemberOfEvent = () => new AppError(ErrorCode.NOT_FOUND, 'Bạn không phải thành viên của Sự kiện này.');

/**
 * `POST /v1/me/events/:eventId/leave` (Story 10.5, FR-4): thành viên tự rời một Sự kiện. Route không qua guard quyền (rời
 * được ở mọi trạng thái Sự kiện và với mọi tập quyền, kể cả chỉ Soát vé ở Sự kiện đã kết thúc), nên flow tự tra: Sự kiện
 * theo id (không cần BTC), rồi trong một transaction khóa dòng Sự kiện `FOR UPDATE` (như "Thu hồi" của Owner) và đọc dòng
 * của chính người gọi:
 * - Sự kiện lạ, id sai dạng, không có dòng, hoặc người gọi là Owner của BTC (Owner chuyển quyền, không "rời") → `404
 *   NOT_FOUND`, cùng một câu, không ghi gì;
 * - dòng đã `revoked` (đã rời, hoặc đã bị thu hồi) → xong, không ghi gì;
 * - dòng `active` (đọc `FOR SHARE`: quyết định và lệnh ghi thấy cùng một dòng) → `revokeEventMember` với người thực hiện
 *   là chính họ (lệnh ghi không đổi dòng nào, vd. họ vừa nhận quyền Owner ở request khác → `404` như trên), lý do `left`: `revoked`, `revoked_by` = họ, audit
 *   `event_member.left`, kết nối Google Sheets họ cấp ở Sự kiện chuyển `auth_revoked`, lời mời đang chờ của email họ bị
 *   thu hồi. Họ không tự vào lại được (lời mời và link soát vé đều gặp dòng `revoked`); Owner "Khôi phục" được.
 * Người gọi đã `SheetRevocationQueues.ready()` trước.
 */
export async function leaveEvent(deps: EventMembersDeps, userId: string, eventId: string): Promise<void> {
  const found = await checkinEventById(deps.db.orm, eventId);
  if (!found) throw notAMemberOfEvent();
  const scope: Scope = { organizationId: found.organizationId };
  await deps.db.transaction(async (tx) => {
    let event;
    try {
      event = await lockEventForCheckerInvite(tx, scope, found.id);
    } catch (err) {
      // Sự kiện biến mất giữa hai lần đọc: cùng câu với mọi trường hợp "không phải thành viên".
      if (err instanceof AppError && err.code === ErrorCode.EVENT_NOT_FOUND) throw notAMemberOfEvent();
      throw err;
    }
    if (await isOwnerOf(tx, userId, scope.organizationId)) throw notAMemberOfEvent();
    const member = await memberRowOf(tx, scope, event.id, userId, { lock: 'share' });
    if (!member) throw notAMemberOfEvent();
    if (member.status === 'revoked') return;
    const revoked = await revokeEventMember(tx, deps.boss, scope, event.id, userId, userId, 'left');
    // Dòng biến mất giữa lúc đọc và lúc ghi: không báo `204` cho một lần rời không ghi gì.
    if (!revoked) throw notAMemberOfEvent();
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
 * `204` không ghi, chỉ khi thực sự đổi mới cần grant nhóm (tập mới có quyền ngoài bộ Soát vé, Story 11.3). Thay tập quyền (`event-access.setEventMemberPermissions`). Người đó vừa mất `event.edit` thì kết nối
 * Google Sheets họ cấp ở Sự kiện chuyển `auth_revoked` trong cùng transaction, như khi thu hồi. Tập quyền thực sự đổi thì
 * mọi lời mời đang chờ gửi tới email của người đó ở Sự kiện bị thu hồi (không hợp lại quyền vừa bỏ). Sửa được ở mọi
 * trạng thái Sự kiện.
 */
export async function changeEventMemberPermissions(
  deps: EventMembersDeps,
  ctx: AccessContext,
  eventId: string,
  memberId: string,
  permissions: readonly EventPermission[],
  reauth: ReauthProof,
): Promise<void> {
  await onMember(
    deps.db,
    ctx,
    eventId,
    memberId,
    async (tx, event) => {
      // Thứ tự (Story 11.3): dòng `revoked` → `409`, cùng tập → `204` không cần grant; chỉ khi ghi mới đòi grant nhóm.
      const change = await setEventMemberPermissions(tx, ctx, event, memberId, permissions, () =>
        assertGroupReauthFor(tx, ctx, permissions, reauth),
      );
      if (!change.changed) return;
      // Bộ lọc stream chụp quyền lúc mở: đóng để web mở lại với tập quyền mới (Story 11.1, AD-17).
      await realtime.accessChanged(tx, { userId: change.userId, organizationId: ctx.organizationId, eventId: event.id });
      // Tập quyền thực sự đổi: lời mời đang chờ của email người đó không còn đúng ý Owner.
      await revokePendingEventInvitationsOfUser(tx, ctx, event.id, change.userId);
      const edit: EventPermission = Permission.EVENT_EDIT;
      if (change.before.includes(edit) && !change.after.includes(edit)) {
        await revokeSheetConnectionOfGrantorForEvent(tx, deps.boss, ctx, event.id, change.userId);
      }
    },
  );
}
