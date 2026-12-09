import {
  ErrorCode,
  EVENT_PERMISSION_PRESETS,
  maskEmail,
  type AcceptedEventInvitation,
  type EventInvitationEmailMismatchDetails,
  type EventInvitationPreview,
} from '@tickee/contracts';
import {
  eventInvitationByToken,
  eventInvitationInvalid,
  joinByInvitation,
  markEventInvitationAccepted,
} from '../modules/event-access/index.js';
import { checkinEventById, lockCheckinEventByIdForShare } from '../modules/event/index.js';
import { userContacts } from '../modules/identity/index.js';
import { isOwnerOf, organizationNameOf } from '../modules/organizer/index.js';
import { audit } from '../platform/audit/index.js';
import type { Database, DbExecutor, Tx } from '../platform/db/index.js';
import { AppError } from '../platform/http/index.js';

/*
 * Xem trước và nhận lời mời vào Sự kiện qua email (Story 10.2, FR-2, AD-30). Ở flows vì cần `event-access` (lời mời,
 * `event_members`), `event` (Sự kiện của lời mời), `identity` (email của tài khoản đang đăng nhập) và `organizer` (tên
 * BTC; Owner không cần dòng thành viên). Mọi lỗi về link là `404 EVENT_INVITATION_INVALID`, một câu, không lộ tên Sự
 * kiện, tên BTC hay email. Token chỉ được `event-access` băm để tìm lời mời; không vào log hay audit. Lời mời dùng được ở
 * mọi trạng thái Sự kiện (sau khi kết thúc hoặc hủy vẫn cần người xem Đơn, xử lý hoàn tiền).
 */

/** Email thật (chữ thường) của tài khoản `userId`; tài khoản chỉ có số điện thoại, hoặc không còn → `null`. */
async function accountEmailOf(db: DbExecutor, userId: string): Promise<string | null> {
  const contact = (await userContacts(db, [userId])).get(userId);
  return contact?.email?.toLowerCase() ?? null;
}

/**
 * Xem trước (`userId` `null` khi ẩn danh): lời mời còn hiệu lực → tên Sự kiện, tên BTC, tập quyền, email được mời đã che
 * và `emailMatches` (tài khoản đang đăng nhập có đúng email đó; `null` khi ẩn danh). Còn lại → 404.
 */
export async function previewEventInvitation(
  db: Database,
  userId: string | null,
  token: string,
): Promise<EventInvitationPreview> {
  const invitation = await eventInvitationByToken(db.orm, token);
  if (!invitation?.usable) throw eventInvitationInvalid();
  const event = await checkinEventById(db.orm, invitation.eventId);
  if (!event) throw eventInvitationInvalid();
  const organizationName = await organizationNameOf(db.orm, event);
  if (organizationName === null) throw eventInvitationInvalid();
  return {
    eventName: event.name,
    organizationName,
    permissions: invitation.permissions,
    maskedEmail: maskEmail(invitation.email),
    emailMatches: userId === null ? null : (await accountEmailOf(db.orm, userId)) === invitation.email,
  };
}

/** Nhận lời mời bằng tài khoản đang đăng nhập, một transaction (`acceptEventInvitationWithin`). */
export async function acceptEventInvitation(
  db: Database,
  userId: string,
  token: string,
): Promise<AcceptedEventInvitation> {
  return db.transaction((tx) => acceptEventInvitationWithin(tx, userId, token));
}

/**
 * Email của lời mời `token` còn dùng được, cho đăng ký người được mời (tài khoản tạo với đúng email này), trong `tx` của
 * người gọi: không lời mời nào khớp hash, lời mời hết hiệu lực hoặc Sự kiện không còn → `404 EVENT_INVITATION_INVALID`.
 * Chạy trước khi tạo tài khoản để token sai không tốn một lần băm mật khẩu. Khóa Sự kiện `FOR SHARE` cho tới hết `tx`;
 * KHÔNG khóa dòng lời mời (khóa advisory của `createAccount` lấy sau đó; dòng lời mời khóa ở bước nhận).
 */
export async function invitedEmailOf(tx: Tx, token: string): Promise<string> {
  // Cố ý khóa Sự kiện (`FOR SHARE`) TRƯỚC mọi khóa advisory của đăng ký (`createAccount`): không đảo thứ tự khi sửa.
  const found = await eventInvitationByToken(tx, token);
  if (!found) throw eventInvitationInvalid();
  if (!(await lockCheckinEventByIdForShare(tx, found.eventId))) throw eventInvitationInvalid();
  const invitation = await eventInvitationByToken(tx, token);
  if (!invitation?.usable) throw eventInvitationInvalid();
  return invitation.email;
}

/**
 * Nhận lời mời trong `tx` của người gọi, theo thứ tự:
 * 1. không lời mời nào khớp hash → 404; khóa Sự kiện `FOR SHARE` (thu hồi, sửa quyền, khôi phục của Owner khóa
 *    `FOR UPDATE` nên chờ lần nhận này); khóa dòng lời mời `FOR UPDATE` (hai lần nhận song song xếp hàng); lời mời hết
 *    hiệu lực (hết hạn, đã nhận, đã thu hồi) → 404;
 * 2. tài khoản không có đúng email của lời mời (email khác, hoặc không có email) → `409
 *    EVENT_INVITATION_EMAIL_MISMATCH` kèm email đã che;
 * 3. là Owner của BTC → đánh dấu lời mời đã nhận, không ghi dòng thành viên;
 * 4. `event-access.joinByInvitation`: dòng `revoked` → `403 EVENT_ACCESS_REVOKED` (cả transaction rollback, lời mời giữ
 *    nguyên); chưa có dòng → dòng `active`, `invited_via = email`, audit `event_member.joined`; đã `active` → tập quyền
 *    thành hợp hai tập, audit `event_member.permissions_changed` (không đổi thì không audit);
 * 5. đánh dấu lời mời đã nhận (`accepted_at`, `accepted_by`).
 */
export async function acceptEventInvitationWithin(
  tx: Tx,
  userId: string,
  token: string,
): Promise<AcceptedEventInvitation> {
  const found = await eventInvitationByToken(tx, token);
  if (!found) throw eventInvitationInvalid();
  const event = await lockCheckinEventByIdForShare(tx, found.eventId);
  if (!event) throw eventInvitationInvalid();
  const invitation = await eventInvitationByToken(tx, token, { lock: 'update' });
  if (!invitation?.usable) throw eventInvitationInvalid();
  const organizationName = await organizationNameOf(tx, event);
  if (organizationName === null) throw eventInvitationInvalid();

  if ((await accountEmailOf(tx, userId)) !== invitation.email) {
    const details: EventInvitationEmailMismatchDetails = { maskedEmail: maskEmail(invitation.email) };
    throw new AppError(ErrorCode.EVENT_INVITATION_EMAIL_MISMATCH, 'Lời mời này gửi tới một email khác.', { details });
  }

  const accepted = (permissions: AcceptedEventInvitation['permissions']): AcceptedEventInvitation => ({
    eventId: event.id,
    eventName: event.name,
    organizationId: event.organizationId,
    organizationName,
    permissions,
  });

  if (await isOwnerOf(tx, userId, event.organizationId)) {
    await markEventInvitationAccepted(tx, invitation.id, userId);
    return accepted([...EVENT_PERMISSION_PRESETS.manager]);
  }

  const joined = await joinByInvitation(tx, event, event.id, userId, invitation);
  if (joined.outcome === 'revoked') {
    throw new AppError(ErrorCode.EVENT_ACCESS_REVOKED, 'Bạn không còn quyền ở Sự kiện này.');
  }
  if (joined.outcome !== 'unchanged') {
    await audit.record(tx, {
      actorUserId: userId,
      organizationId: event.organizationId,
      action: joined.outcome === 'joined' ? 'event_member.joined' : 'event_member.permissions_changed',
      target: { type: 'event_member', id: joined.id },
      ...(joined.outcome === 'merged' ? { changedFields: ['permissions'] } : {}),
    });
  }
  await markEventInvitationAccepted(tx, invitation.id, userId);
  return accepted(joined.permissions);
}
