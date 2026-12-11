import type { EventPermission } from '@tickee/contracts';

/** Token DI của cổng `AccessResolver`; mô-đun miền (`organizer`) cài đặt và đăng ký. */
export const ACCESS_RESOLVER = Symbol('ACCESS_RESOLVER');

/**
 * Cổng "ai là Owner" (AD-10, AD-26: `platform` khai báo, `organizer` cài đặt). `organizationId` luôn là UUID hợp lệ khi
 * được gọi. `false` khi `userId` không là Owner của BTC (kể cả BTC không tồn tại). Đọc lại ở mỗi request, không cache.
 */
export interface AccessResolver {
  isOwner(userId: string, organizationId: string): Promise<boolean>;
}

/**
 * Token DI của cổng `EventAccessResolver`; `event-access` cài đặt và xuất toàn cục (`@Global()`), `PermissionGuard`
 * inject. Cùng `ACCESS_RESOLVER` là hai nguồn duy nhất của quyền: không mô-đun nào tự truy vấn quyền.
 */
export const EVENT_ACCESS_RESOLVER = Symbol('EVENT_ACCESS_RESOLVER');

/** Trạng thái dòng Thành viên Sự kiện của một tài khoản ở một Sự kiện (bảng `event_members` của `event-access`). */
export type EventMemberStatus = 'active' | 'revoked';

/** Kết quả tra một Sự kiện của cổng `EventAccessResolver`. */
export interface EventAccessState {
  /** BTC sở hữu Sự kiện. */
  organizationId: string;
  /**
   * Trạng thái dòng thành viên của người gọi ở Sự kiện theo `effectivePermissions` (Story 11.1); `null` khi như không có
   * dòng nào (kể cả dòng của người không phải Tài khoản Thành viên, tài khoản đã khóa hay đã xóa).
   */
  status: EventMemberStatus | null;
  /**
   * Quyền còn hạn của dòng `active` (Story 11.4: `checkin.*` hết từ `accessEndsAt`, quyền khác sau ân hạn
   * `MEMBER_GRACE_DAYS`); dòng `revoked` hay không có dòng → rỗng.
   */
  permissions: readonly EventPermission[];
  /** Quyền của dòng `active` đã hết theo thời gian (guard trả mã hết hạn của quyền đó thay vì `FORBIDDEN_ROLE`). */
  expired: readonly EventPermission[];
  /** Sự kiện đã hủy (`events.status = 'cancelled'`, Story 7.1): quyền Soát vé của người không phải Owner hết. */
  cancelled: boolean;
  /**
   * Sự kiện đã kết thúc (Story 5.6, AD-14): đã bấm "Kết thúc", hoặc đồng hồ DB đã tới `effective_end_at` (cùng luật
   * `ended` của cổng check-in). Quyền Soát vé của người không phải Owner hết từ mốc này.
   */
  ended: boolean;
  /**
   * Mốc hết quyền của người không phải Owner (AD-14, Story 11.1): min(`effective_end_at`, `cancelled_at`). Soát vé hết ở
   * mốc này, quyền khác ở mốc này + `MEMBER_GRACE_DAYS` (Story 11.4); stream SSE đóng ở mốc của quyền bộ lọc cần.
   */
  accessEndsAt: Date;
}

/** Tập quyền của một người ở các Sự kiện của một BTC mà họ là thành viên `active`: id Sự kiện → quyền. */
export type OrganizationEventPermissions = ReadonlyMap<string, readonly EventPermission[]>;

/** Quyền của một người ở các Sự kiện của một BTC, tách theo thời gian (Story 11.4). */
export interface OrganizationEventAccess {
  /** Quyền còn hạn theo Sự kiện; Sự kiện không còn quyền nào không có. */
  permissions: OrganizationEventPermissions;
  /** Quyền đã hết theo thời gian theo Sự kiện (dòng `active`); Sự kiện không có quyền nào hết không có. */
  expired: OrganizationEventPermissions;
  /** `accessEndsAt` của từng Sự kiện trong `permissions`. */
  accessEndsAt: ReadonlyMap<string, Date>;
  /** Sự kiện đã hủy trong `expired` (mã hết quyền Soát vé: `CHECKIN_EVENT_CANCELLED` thay `EVENT_ENDED`). */
  cancelled: ReadonlySet<string>;
}

/**
 * Cổng quyền theo Sự kiện (AD-26), hai phép đọc, đọc lại ở mỗi request, không cache (thu hồi, sửa quyền và hết quyền có
 * hiệu lực ngay request kế tiếp):
 * - `resolveEvent`: BTC sở hữu Sự kiện, trạng thái và tập quyền của `userId` ở Sự kiện đó, Sự kiện đã hủy, đã kết thúc
 *   chưa. `eventId` luôn là UUID hợp lệ (chữ thường) khi được gọi. Sự kiện không tồn tại → `null`.
 * - `resolveOrganization`: mọi Sự kiện của BTC `organizationId` mà `userId` là thành viên `active`, kèm quyền còn hạn,
 *   quyền đã hết và mốc hết. Không có dòng nào (kể cả BTC không tồn tại) → các map rỗng.
 */
export interface EventAccessResolver {
  resolveEvent(userId: string, eventId: string): Promise<EventAccessState | null>;
  resolveOrganization(userId: string, organizationId: string): Promise<OrganizationEventAccess>;
}
