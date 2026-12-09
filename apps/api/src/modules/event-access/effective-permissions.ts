import { AccountKind, type EventPermission } from '@tickee/contracts';
import type { EventMemberStatus } from '../../platform/access/index.js';
import type { MemberAccountState } from '../identity/index.js';

/*
 * Một hàm quyền duy nhất (Story 11.1, AD-30): mọi chỗ cần biết một người còn quyền gì ở một Sự kiện — cổng quyền
 * (`EventAccessResolver`), `GET /v1/me/memberships`, người nhận thông báo, tên hiển thị của thành viên, người cấp Google
 * Sheets — đọc dòng `event_members` THÔ (không lọc `status` ở SQL) rồi gọi `effectivePermissions`. Không chỗ nào tự lọc
 * theo `status`.
 */

/** Dòng `event_members` thô (mọi trạng thái). */
export interface EventMemberRowState {
  organizationId: string;
  status: EventMemberStatus;
  permissions: readonly EventPermission[];
}

/**
 * Mốc thời gian của Sự kiện mà quyền phụ thuộc (AD-14): `accessEndsAt` = min(`effectiveEndAt`, `cancelledAt`). Resolver
 * truyền cửa sổ thật; bên gọi không có Sự kiện trong tay truyền `null`. Story 11.1 chưa áp cửa sổ vào quyền; Story 11.4 áp
 * hết hạn Soát vé ở `accessEndsAt` và ân hạn `MEMBER_GRACE_DAYS` cho quyền khác.
 */
export interface EffectiveEventWindow {
  effectiveEndAt: Date;
  cancelledAt: Date | null;
}

/** Quyền còn hiệu lực của một người ở một Sự kiện. */
export interface EffectiveAccess {
  /**
   * `active`: dòng còn hiệu lực (`permissions` là tập quyền dùng được); `revoked`: dòng của Tài khoản Thành viên đã bị thu
   * hồi (guard trả `EVENT_ACCESS_REVOKED`); `null`: như không có dòng nào (không có dòng, dòng của người không phải
   * `member_account`, tài khoản khác BTC, đã khóa hay đã xóa).
   */
  status: EventMemberStatus | null;
  permissions: readonly EventPermission[];
}

const NONE: EffectiveAccess = { status: null, permissions: [] };

/**
 * Quyền còn hiệu lực của dòng `row` (Story 11.1, AD-30). Gộp:
 * - dòng không có → không quyền;
 * - tài khoản không phải `member_account` (Tài khoản Tickee nhận lời mời email hay link soát vé, Quyết định 1 của Story
 *   11.1), không tìm thấy, khác BTC của dòng, đã khóa (`disabled_at`) hay đã xóa (`deleted_at`) → như không có dòng;
 * - dòng `revoked` → `revoked`, không quyền;
 * - còn lại → tập quyền của dòng.
 * `event` và `now` dành cho Story 11.4 (`accessEndsAt`, ân hạn); story này chưa xét thời gian (Soát vé hết theo
 * `EVENT_ENDED`/`CHECKIN_EVENT_CANCELLED` ở guard như cũ).
 */
export function effectivePermissions(
  row: EventMemberRowState | null | undefined,
  event: EffectiveEventWindow | null,
  account: MemberAccountState | null | undefined,
  now: Date,
): EffectiveAccess {
  void event;
  void now;
  if (!row || !account) return NONE;
  if (account.kind !== AccountKind.MEMBER_ACCOUNT || account.organizationId !== row.organizationId) return NONE;
  if (account.disabledAt !== null || account.deletedAt !== null) return NONE;
  if (row.status === 'revoked') return { status: 'revoked', permissions: [] };
  return { status: 'active', permissions: row.permissions };
}
