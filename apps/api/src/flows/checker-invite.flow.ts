import {
  Permission,
  type AcceptedCheckerInvite,
  type CheckerInvitePreview,
  type EventPermission,
} from '@tickee/contracts';
import {
  checkerInviteActive,
  checkerInviteByToken,
  checkerInviteInvalid,
  eventAccessRevoked,
  joinAsScanner,
  memberRowOf,
  memberStatusOf,
} from '../modules/event-access/index.js';
import { checkinEventById, lockCheckinEventByIdForShare, type CheckinEventDetail } from '../modules/event/index.js';
import { isOwnerOf, organizationNameOf } from '../modules/organizer/index.js';
import { audit } from '../platform/audit/index.js';
import type { Database, DbExecutor, Tx } from '../platform/db/index.js';

/*
 * Nhận link soát vé (Story 5.2, FR-26, FR-29, AD-30). Ở flows vì cần cả `event-access` (link, `event_members`), `event`
 * (Sự kiện của link) và `organizer` (tên BTC; Owner quét không cần lời mời), mà `event-access` không được gọi
 * `organizer`. Luật "link còn hiệu lực" là `checkerInviteActive` của `event-access` (cùng luật với badge ở tab
 * Check-in). Mọi lỗi về link là `404 CHECKER_INVITE_INVALID`, không lộ tên Sự kiện, tên BTC hay id. Token chỉ được
 * `event-access` băm để tìm link; không vào log hay audit.
 */

const SCAN: EventPermission = Permission.CHECKIN_SCAN;

/** Dòng thành viên của người xem cho phép quét: `active` và có `checkin.scan`. */
const scans = (member: { status: string; permissions: readonly EventPermission[] } | null): boolean =>
  member?.status === 'active' && member.permissions.includes(SCAN);

/** Người xem đã có quyền quét Sự kiện: Owner của BTC sở hữu, hoặc Thành viên Sự kiện `active` có `checkin.scan`. */
async function canScan(db: DbExecutor, userId: string, event: CheckinEventDetail): Promise<boolean> {
  if (await isOwnerOf(db, userId, event.organizationId)) return true;
  return scans(await memberStatusOf(db, event, event.id, userId));
}

/**
 * Xem trước link mời (`userId` `null` khi ẩn danh), theo thứ tự: không link nào khớp hash → 404; người xem đã có quyền
 * quét → kèm `scanEventId` (kể cả khi link đã hết hiệu lực: mở lại link để quay lại Màn quét); link không còn hiệu lực
 * → 404; còn lại `scanEventId: null`.
 */
export async function previewCheckerInvite(
  db: Database,
  userId: string | null,
  token: string,
): Promise<CheckerInvitePreview> {
  const invite = await checkerInviteByToken(db.orm, token);
  if (!invite) throw checkerInviteInvalid();
  const event = await checkinEventById(db.orm, invite.eventId);
  if (!event) throw checkerInviteInvalid();

  const scanner = userId !== null && (await canScan(db.orm, userId, event));
  if (!scanner && !(await checkerInviteActive(db.orm, invite, event))) throw checkerInviteInvalid();
  const organizationName = await organizationNameOf(db.orm, event);
  if (organizationName === null) throw checkerInviteInvalid();
  return { eventName: event.name, organizationName, scanEventId: scanner ? event.id : null };
}

/**
 * Nhận lời mời bằng tài khoản đang đăng nhập, một transaction (`acceptCheckerInviteWithin`).
 */
export async function acceptCheckerInvite(db: Database, userId: string, token: string): Promise<AcceptedCheckerInvite> {
  return db.transaction((tx) => acceptCheckerInviteWithin(tx, userId, token));
}

/**
 * Link `token` còn dùng được cho một người CHƯA có quyền gì (đăng ký người được mời, spec 6.4), trong `tx` của người gọi:
 * không link nào khớp hash, Sự kiện không còn, hoặc link hết hiệu lực → `404 CHECKER_INVITE_INVALID`. Chạy trước khi tạo
 * tài khoản để token sai không tốn một lần băm mật khẩu. Khóa Sự kiện `FOR SHARE` cho tới hết `tx`.
 */
export async function assertCheckerInviteUsable(tx: Tx, token: string): Promise<void> {
  // Cố ý khóa Sự kiện (`FOR SHARE`) TRƯỚC mọi khóa advisory của đăng ký (`createAccount`): không đảo thứ tự khi sửa.
  const invite = await checkerInviteByToken(tx, token);
  if (!invite) throw checkerInviteInvalid();
  const event = await lockCheckinEventByIdForShare(tx, invite.eventId);
  if (!event) throw checkerInviteInvalid();
  if (!(await checkerInviteActive(tx, invite, event))) throw checkerInviteInvalid();
}

/**
 * Nhận lời mời trong `tx` của người gọi (Story 10.3), theo thứ tự: không link nào khớp hash → 404; khóa Sự kiện
 * `FOR SHARE` (mọi lệnh ghi của BTC lên Sự kiện chờ lần nhận này); Owner → `canScan: true`, không ghi gì; đã có dòng
 * `active` → không ghi gì, tập quyền không đổi (AD-30), `canScan` = dòng có `checkin.scan`; đang có dòng `revoked` →
 * `403 EVENT_ACCESS_REVOKED`, không kích hoạt lại; link không còn hiệu lực → 404; còn lại ghi dòng `event_members`
 * `active` bộ Soát vé (`invited_via = link`) kèm audit `event_member.joined`, `canScan: true`. Hai lần nhận song song
 * của cùng người chỉ ra một dòng (lần sau đọc lại dòng của lần đầu). `canScan` chỉ nói về quyền (Owner, hoặc dòng
 * `active` có `checkin.scan`), không xét Sự kiện đã kết thúc hay đã hủy: Owner và thành viên `active` vẫn nhận `true`
 * ở Sự kiện đã đóng, và guard của Màn quét mới là nơi chặn.
 */
export async function acceptCheckerInviteWithin(tx: Tx, userId: string, token: string): Promise<AcceptedCheckerInvite> {
  const invite = await checkerInviteByToken(tx, token);
  if (!invite) throw checkerInviteInvalid();
  const event = await lockCheckinEventByIdForShare(tx, invite.eventId);
  if (!event) throw checkerInviteInvalid();

  if (await isOwnerOf(tx, userId, event.organizationId)) return { eventId: event.id, canScan: true };
  // Trạng thái dòng (đường ghi) đọc thô; `canScan` theo quyền còn hiệu lực (`memberStatusOf`, Story 11.1: dòng của Tài
  // khoản Tickee không cho quyền gì).
  const member = await memberRowOf(tx, event, event.id, userId);
  if (member?.status === 'active') return { eventId: event.id, canScan: await scansNow(tx, event, userId) };
  if (member?.status === 'revoked') throw eventAccessRevoked();
  if (!(await checkerInviteActive(tx, invite, event))) throw checkerInviteInvalid();

  const joined = await joinAsScanner(tx, event, event.id, userId);
  if (!joined.joined) {
    // Dòng đã có do một lần nhận song song (link này, hoặc lời mời email với tập quyền khác): không đổi gì; bị thu hồi
    // xen giữa thì không kích hoạt lại.
    if (joined.status === 'revoked') throw eventAccessRevoked();
    return { eventId: event.id, canScan: await scansNow(tx, event, userId) };
  }
  await audit.record(tx, {
    actorUserId: userId,
    organizationId: event.organizationId,
    action: 'event_member.joined',
    target: { type: 'event_member', id: joined.id },
  });
  return { eventId: event.id, canScan: await scansNow(tx, event, userId) };
}

/** Quyền quét còn hiệu lực của `userId` ở Sự kiện (`effectivePermissions` qua `memberStatusOf`). */
async function scansNow(db: DbExecutor, event: CheckinEventDetail, userId: string): Promise<boolean> {
  return scans(await memberStatusOf(db, event, event.id, userId));
}
