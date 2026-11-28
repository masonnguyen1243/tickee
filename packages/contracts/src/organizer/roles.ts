import { z } from 'zod';

// ---------------------------------------------------------------------------------------------------------------
// Vai trò và quyền trên một BTC (FR-4), quyền của CTV (FR-29, AD-26)
// ---------------------------------------------------------------------------------------------------------------

/** Vai trò của thành viên trong một BTC (FR-4). CTV (`checkin`) không phải thành viên BTC. */
export const Role = {
  OWNER: 'owner',
  ADMIN: 'admin',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const roleSchema = z.enum(Role);

/**
 * Quyền trên một BTC (FR-4) — khai báo một lần ở đây; api gắn bằng `@RequirePermission(...)`.
 * Route BTC mới dùng một quyền trong danh sách này (thêm quyền mới thì cập nhật `ROLE_PERMISSIONS`).
 */
export const Permission = {
  ORG_READ: 'org.read',
  MEMBERS_MANAGE: 'members.manage',
  PAYOUT_ACCOUNT_MANAGE: 'payout_account.manage',
  TOKEN_VIEW: 'token.view',
  TOKEN_PURCHASE: 'token.purchase',
  /** Đặt hoặc tắt ngưỡng cảnh báo Token (Story 4.5-b): chỉ Owner. */
  TOKEN_ALERT_MANAGE: 'token_alert.manage',
  EVENTS_MANAGE: 'events.manage',
  ORDERS_VIEW: 'orders.view',
  REVIEW_QUEUE_HANDLE: 'review_queue.handle',
  CHECKERS_MANAGE: 'checkers.manage',
  CHECKIN_SCAN: 'checkin.scan',
  CHECKIN_LOOKUP: 'checkin.lookup',
} as const;
export type Permission = (typeof Permission)[keyof typeof Permission];
export const permissionSchema = z.enum(Permission);

/**
 * Ma trận quyền FR-4: vai → các quyền có. Owner có mọi quyền. Admin liệt kê tường minh (thiếu liên kết/đổi tài khoản
 * nhận tiền, mời/xóa thành viên, mua Token, đặt ngưỡng cảnh báo Token), để quyền mới thêm sau không tự thuộc về Admin.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  owner: Object.values(Permission),
  admin: [
    Permission.ORG_READ,
    Permission.TOKEN_VIEW,
    Permission.EVENTS_MANAGE,
    Permission.ORDERS_VIEW,
    Permission.REVIEW_QUEUE_HANDLE,
    Permission.CHECKERS_MANAGE,
    Permission.CHECKIN_SCAN,
    Permission.CHECKIN_LOOKUP,
  ],
};

export function roleHasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Quyền của CTV `active` trên đúng Sự kiện được giao (FR-29, AD-26): chỉ quét và tra tay, qua route
 * `/v1/checkin/events/:eventId/…`. CTV không có vai trong BTC: quyền ngoài danh sách này → `403 FORBIDDEN_ROLE`.
 */
export const CHECKER_PERMISSIONS: readonly Permission[] = [Permission.CHECKIN_SCAN, Permission.CHECKIN_LOOKUP];

export function checkerHasPermission(permission: Permission): boolean {
  return CHECKER_PERMISSIONS.includes(permission);
}
