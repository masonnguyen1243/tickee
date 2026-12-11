import {
  AccountKind,
  permissionEndsAt,
  type EventAccessWindowInput,
  type EventPermission,
} from '@tickee/contracts';
import type { EventMemberStatus } from '../../platform/access/index.js';
import type { MemberAccountState } from '../identity/index.js';

/*
 * Một hàm quyền duy nhất (Story 11.1, AD-30): mọi chỗ cần biết một người còn quyền gì ở một Sự kiện — cổng quyền
 * (`EventAccessResolver`), `GET /v1/me/memberships`, người nhận thông báo, người cấp Google Sheets — đọc dòng
 * `event_members` THÔ (không lọc `status` ở SQL) rồi gọi `effectivePermissions`. Không chỗ nào tự lọc theo `status`.
 * Tên hiển thị trong lịch sử (`eventMemberNamesOf`) không đi qua đây: tên là lịch sử, không phải quyền.
 */

/** Dòng `event_members` thô (mọi trạng thái). */
export interface EventMemberRowState {
  organizationId: string;
  status: EventMemberStatus;
  permissions: readonly EventPermission[];
}

/**
 * Mốc thời gian của Sự kiện mà quyền phụ thuộc (AD-14): `accessEndsAt` = min(`effectiveEndAt`, `cancelledAt`). Mọi bên
 * gọi truyền cửa sổ thật của Sự kiện (Story 11.4), đọc cùng lúc với dòng `event_members`.
 */
export type EffectiveEventWindow = EventAccessWindowInput;

/** Quyền còn hiệu lực của một người ở một Sự kiện. */
export interface EffectiveAccess {
  /**
   * `active`: dòng còn hiệu lực (`permissions` là tập quyền còn hạn, có thể rỗng khi mọi quyền đã hết theo thời gian);
   * `revoked`: dòng của Tài khoản Thành viên đã bị thu hồi (guard trả `EVENT_ACCESS_REVOKED`); `null`: như không có dòng
   * nào (không có dòng, dòng của người không phải `member_account`, tài khoản khác BTC, đã khóa hay đã xóa).
   */
  status: EventMemberStatus | null;
  /** Quyền còn hạn (Story 11.4): chỉ những quyền này vào context của guard và mọi danh sách. */
  permissions: readonly EventPermission[];
  /** Quyền của dòng `active` đã hết theo cửa sổ của Sự kiện (`checkin.*` từ `accessEndsAt`, quyền khác sau ân hạn). */
  expired: readonly EventPermission[];
  /** Mốc hết của từng quyền của dòng `active` (còn hạn lẫn đã hết). Rỗng khi không phải dòng `active`. */
  endsAt: ReadonlyMap<EventPermission, Date>;
}

const NONE: EffectiveAccess = { status: null, permissions: [], expired: [], endsAt: new Map() };
const REVOKED: EffectiveAccess = { status: 'revoked', permissions: [], expired: [], endsAt: new Map() };

/**
 * Quyền còn hiệu lực của dòng `row` (Story 11.1, 11.4, AD-14, AD-30). Gộp:
 * - dòng không có → không quyền;
 * - tài khoản không phải `member_account` (Tài khoản Tickee nhận lời mời email hay link soát vé, Quyết định 1 của Story
 *   11.1), không tìm thấy, khác BTC của dòng, đã khóa (`disabled_at`) hay đã xóa (`deleted_at`) → như không có dòng;
 * - dòng `revoked` → `revoked`, không quyền;
 * - còn lại → tập quyền của dòng, tách theo cửa sổ `event` so với `now` (Story 11.4): `checkin.*` hết từ `accessEndsAt`,
 *   quyền khác từ `accessEndsAt + MEMBER_GRACE_DAYS`. Hàm thuần: bên gọi truyền `now` (đồng hồ DB khi có thể).
 * Owner không có dòng ở đây và không bao giờ hết quyền (guard xét Owner trước).
 */
export function effectivePermissions(
  row: EventMemberRowState | null | undefined,
  event: EffectiveEventWindow,
  account: MemberAccountState | null | undefined,
  now: Date,
): EffectiveAccess {
  if (!row || !account) return NONE;
  if (account.kind !== AccountKind.MEMBER_ACCOUNT || account.organizationId !== row.organizationId) return NONE;
  if (account.disabledAt !== null || account.deletedAt !== null) return NONE;
  if (row.status === 'revoked') return REVOKED;
  const permissions: EventPermission[] = [];
  const expired: EventPermission[] = [];
  const endsAt = new Map<EventPermission, Date>();
  for (const permission of row.permissions) {
    const end = permissionEndsAt(permission, event);
    endsAt.set(permission, end);
    (now.getTime() < end.getTime() ? permissions : expired).push(permission);
  }
  return { status: 'active', permissions, expired, endsAt };
}
