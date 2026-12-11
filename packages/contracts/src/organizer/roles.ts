import { z } from 'zod';

// ---------------------------------------------------------------------------------------------------------------
// Vai trò và quyền (FR-4, AD-26): cấp BTC chỉ Owner; cấp Sự kiện theo tập quyền của từng người ở từng Sự kiện
// ---------------------------------------------------------------------------------------------------------------

/**
 * Vai trong một BTC (FR-4): chỉ còn Owner. Người không phải Owner không có vai nào ở BTC: quyền của họ là tập quyền cấp
 * Sự kiện ở từng Sự kiện họ được mời (bảng `event_members` của api).
 */
export const Role = {
  OWNER: 'owner',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const roleSchema = z.enum(Role);

/** Quyền cấp BTC: chỉ Owner có. Route dùng một quyền trong nhóm này không bao giờ mở cho Thành viên Sự kiện. */
export const OrgPermission = {
  ORG_READ: 'org.read',
  EVENTS_CREATE: 'events.create',
  MEMBERS_MANAGE: 'members.manage',
  /** Kết nối, kết nối lại, ngắt Google Sheets của một Sự kiện (Story 11.1, thay `event.edit`; FR-32, AD-23). */
  SHEETS_MANAGE: 'sheets.manage',
  PAYOUT_ACCOUNT_MANAGE: 'payout_account.manage',
  TOKEN_VIEW: 'token.view',
  TOKEN_PURCHASE: 'token.purchase',
  /** Đặt hoặc tắt ngưỡng cảnh báo Token (Story 4.5-b). */
  TOKEN_ALERT_MANAGE: 'token_alert.manage',
  /** Báo cáo gộp cả BTC (tổng quan doanh thu, danh sách Đơn mọi Sự kiện). */
  ORG_REPORTS_VIEW: 'org_reports.view',
} as const;
export type OrgPermission = (typeof OrgPermission)[keyof typeof OrgPermission];

/**
 * Quyền cấp Sự kiện: Owner có sẵn ở mọi Sự kiện của BTC; Thành viên Sự kiện có theo tập quyền của họ ở đúng Sự kiện đó.
 * `checkin.scan` và `checkin.lookup` luôn được cấp cùng nhau.
 */
export const EventPermission = {
  /** Sửa thông tin, Hạng vé, form mua, giới hạn Vé/Đơn (Google Sheets là `sheets.manage`, chỉ Owner). */
  EVENT_EDIT: 'event.edit',
  /** Mở bán, Ẩn, Hiện lại, Kết thúc, Hủy. */
  EVENT_LIFECYCLE: 'event.lifecycle',
  ORDERS_VIEW: 'orders.view',
  REVIEW_QUEUE_HANDLE: 'review_queue.handle',
  CHECKERS_MANAGE: 'checkers.manage',
  CHECKIN_SCAN: 'checkin.scan',
  CHECKIN_LOOKUP: 'checkin.lookup',
} as const;
export type EventPermission = (typeof EventPermission)[keyof typeof EventPermission];

/**
 * Mọi quyền, khai báo một lần ở đây; api gắn bằng `@RequirePermission(...)`. Hai nhóm rời nhau: `OrgPermission` và
 * `EventPermission`.
 */
export const Permission = { ...OrgPermission, ...EventPermission } as const;
export type Permission = OrgPermission | EventPermission;
export const permissionSchema = z.enum(Permission);
export const eventPermissionSchema = z.enum(EventPermission);

const EVENT_PERMISSION_VALUES: readonly EventPermission[] = Object.values(EventPermission);

/** `permission` thuộc nhóm cấp Sự kiện (không thì thuộc nhóm cấp BTC). */
export function isEventPermission(permission: Permission): permission is EventPermission {
  return (EVENT_PERMISSION_VALUES as readonly Permission[]).includes(permission);
}

/** Hai quyền Soát vé: hết hiệu lực với người không phải Owner khi Sự kiện kết thúc hoặc bị hủy (AD-14). */
export const CHECKIN_EVENT_PERMISSIONS: readonly EventPermission[] = [
  EventPermission.CHECKIN_SCAN,
  EventPermission.CHECKIN_LOOKUP,
];

/**
 * Bộ quyền dựng sẵn: `scanner` (Soát vé) và `manager` (mọi quyền cấp Sự kiện). API nhận và trả danh sách quyền, không
 * lưu tên bộ.
 */
export const EVENT_PERMISSION_PRESETS = {
  scanner: CHECKIN_EVENT_PERMISSIONS,
  manager: EVENT_PERMISSION_VALUES,
} as const satisfies Record<string, readonly EventPermission[]>;
export type EventPermissionPreset = keyof typeof EVENT_PERMISSION_PRESETS;

/**
 * Quyền mở được dashboard của một Sự kiện: mọi quyền cấp Sự kiện trừ hai quyền Soát vé (người chỉ Soát vé dùng Màn quét,
 * không vào dashboard). Route đọc chung của dashboard (danh sách Sự kiện, một Sự kiện, Hạng vé, trạng thái bán, thông
 * báo, stream cấp BTC) cần một trong các quyền này.
 */
export const DASHBOARD_EVENT_PERMISSIONS: readonly EventPermission[] = EVENT_PERMISSION_VALUES.filter(
  (permission) => !CHECKIN_EVENT_PERMISSIONS.includes(permission),
);

/**
 * Tập quyền của một Thành viên Sự kiện: khác rỗng, không trùng, chỉ quyền cấp Sự kiện, và hai quyền `checkin.*` luôn đi
 * cùng nhau.
 */
export const eventPermissionsSchema = z
  .array(eventPermissionSchema)
  .min(1)
  .refine((permissions) => new Set(permissions).size === permissions.length, 'Quyền không được trùng.')
  .refine(
    (permissions) =>
      permissions.includes(EventPermission.CHECKIN_SCAN) === permissions.includes(EventPermission.CHECKIN_LOOKUP),
    'Hai quyền Soát vé phải được cấp cùng nhau.',
  );

/**
 * Owner có mọi quyền, cấp BTC lẫn cấp Sự kiện (FR-4). Người không phải Owner không có vai nên không đi qua hàm này: quyền
 * của họ đọc từ `EventMembership.permissions`, và web hiện hay ẩn tab, khối theo `eventViewOf` (`event-access-view.ts`).
 */
export function roleHasPermission(role: Role, permission: Permission): boolean {
  return role === Role.OWNER && (Object.values(Permission) as readonly Permission[]).includes(permission);
}
