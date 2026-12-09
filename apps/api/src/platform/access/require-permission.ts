import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@tickee/contracts';

/** Khóa metadata của `@RequirePermission`; bộ test cách ly đọc khóa này để tự tìm route có quyền. */
export const REQUIRE_PERMISSION_KEY = 'access:permission';

/** Tên tham số đường dẫn chứa id BTC: route BTC luôn dưới `/v1/orgs/:orgId/…`. */
export const ORG_ID_PARAM = 'orgId';

/** Tên tham số đường dẫn chứa id Sự kiện (`/v1/orgs/:orgId/events/:eventId/…`, `/v1/checkin/events/:eventId/…`). */
export const EVENT_ID_PARAM = 'eventId';

/** Giá trị `@RequirePermission` nhận: một quyền, hoặc nhiều quyền cùng nhóm (đủ một trong số đó). */
export type RequiredPermission = Permission | readonly Permission[];

/**
 * Route cần quyền `permission` (hai nhóm quyền trong `@tickee/contracts`, AD-26); truyền mảng thì người gọi đủ một trong
 * các quyền đó (mảng phải cùng một nhóm). `PermissionGuard` chọn nhánh theo tham số đường dẫn và nhóm quyền:
 * - quyền cấp Sự kiện, có `:eventId`: kiểm ở đúng Sự kiện đó; dựng `EventAccessContext` (`@EventAccess()`) và
 *   `AccessContext` (`@Access()`);
 * - quyền cấp BTC, có `:orgId` (kể cả khi đường dẫn có thêm `:eventId`): chỉ Owner; dựng `AccessContext`;
 * - quyền cấp Sự kiện, chỉ có `:orgId` (danh sách gộp): Owner, hoặc người có quyền đó ở ít nhất một Sự kiện của BTC; dựng
 *   `AccessContext` mang tập quyền theo Sự kiện, service bắt buộc lọc bằng `eventScope`.
 * Mọi route dưới hai tiền tố `/v1/orgs/:orgId` và `/v1/checkin/events/:eventId` bắt buộc mang decorator này; không dùng
 * cùng `@Public()`.
 */
export const RequirePermission = (permission: RequiredPermission) => SetMetadata(REQUIRE_PERMISSION_KEY, permission);

/** Danh sách quyền của một giá trị `@RequirePermission`. */
export const requiredPermissionsOf = (permission: RequiredPermission): readonly Permission[] =>
  typeof permission === 'string' ? [permission] : permission;
