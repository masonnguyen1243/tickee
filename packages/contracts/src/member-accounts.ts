import { z } from 'zod';

// ---------------------------------------------------------------------------------------------------------------
// Tài khoản Thành viên do BTC tạo (Epic 11, AD-19, AD-26, AD-30)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Loại tài khoản (`users.kind`, AD-19): `owner_account` (Tài khoản Tickee tự đăng ký bằng SĐT/email), `member_account`
 * (Tài khoản Thành viên do Owner tạo, thuộc đúng một BTC, đăng nhập bằng tên đăng nhập), `buyer_record` (dòng người mua
 * do checkout tạo để gắn Đơn và Vé, không đăng nhập được). Chỉ `identity` ghi; `member_account` không bao giờ đổi loại.
 */
export const AccountKind = {
  OWNER_ACCOUNT: 'owner_account',
  MEMBER_ACCOUNT: 'member_account',
  BUYER_RECORD: 'buyer_record',
} as const;
export type AccountKind = (typeof AccountKind)[keyof typeof AccountKind];
export const accountKindSchema = z.enum(AccountKind);

/** Tiền tố tên đăng nhập: 3–16 ký tự `[a-z0-9_-]`, bắt đầu bằng chữ cái. Chốt ở lần tạo đầu của BTC rồi không đổi. */
export const USERNAME_PREFIX_PATTERN = /^[a-z][a-z0-9_-]{2,15}$/;
/** Phần tên sau dấu chấm: 2–32 ký tự `[a-z0-9_-]`. */
export const USERNAME_NAME_PATTERN = /^[a-z0-9_-]{2,32}$/;
/** Tên đăng nhập `<tiền tố>.<tên>` (AD-19), đã chuẩn hóa (chữ thường, không khoảng trắng hai đầu). */
export const USERNAME = /^[a-z][a-z0-9_-]{2,15}\.[a-z0-9_-]{2,32}$/;

/** Tên đăng nhập: bỏ khoảng trắng hai đầu, chữ thường, rồi khớp `USERNAME`. */
export const Username = z.string().trim().toLowerCase().pipe(z.string().regex(USERNAME));

/** Tối đa chừng này Tài khoản Thành viên chưa xóa mỗi BTC (AD-30); vượt → `409 MEMBER_ACCOUNT_LIMIT`. */
export const MEMBER_ACCOUNTS_PER_ORG = 200;

/**
 * Ân hạn (ngày) của quyền cấp Sự kiện ngoài Soát vé sau `accessEndsAt` (AD-14, AD-26): người không phải Owner còn xem Đơn,
 * xử lý hoàn tiền tới `accessEndsAt + MEMBER_GRACE_DAYS`. Story 11.4 áp ở guard.
 */
export const MEMBER_GRACE_DAYS = 30;

/** Cơ sở của đồng ý NĐ 13 (`users.consent_basis`): người dùng tự đồng ý, hoặc Owner xác nhận đã báo người dùng. */
export const ConsentBasis = { SELF: 'self', OWNER_ATTESTED: 'owner_attested' } as const;
export type ConsentBasis = (typeof ConsentBasis)[keyof typeof ConsentBasis];

/** Một mẫu route gọi tường minh (`method` chữ hoa, `path` là mẫu Express sau tiền tố toàn cục, vd. `/v1/identity/me`). */
export interface MemberAccountRoute {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
}

/**
 * Danh sách route Tài khoản Thành viên được gọi (AD-26), `MemberAccountGuard` của api áp:
 * - `explicit`: các mẫu tường minh — `Me`, `GET /v1/me/memberships`, đăng xuất;
 * - `eventRoutes`: mọi mẫu có `:eventId` khai báo quyền cấp Sự kiện (`@RequirePermission`);
 * - `organizationEventRoutes`: mọi mẫu chỉ có `:orgId` khai báo quyền cấp Sự kiện (danh sách gộp).
 * Route công khai (`@Public`, `@AllowAnonymous`) không bị chặn. Mọi route khác → `403 FORBIDDEN_ROLE`; mẫu có `:orgId`
 * khác `organizationId` của tài khoản → `403 FORBIDDEN_ROLE`.
 */
export const MEMBER_ACCOUNT_ROUTES = {
  explicit: [
    { method: 'GET', path: '/v1/identity/me' },
    { method: 'GET', path: '/v1/me/memberships' },
    { method: 'POST', path: '/v1/identity/sign-out' },
  ] as const satisfies readonly MemberAccountRoute[],
  eventRoutes: true,
  organizationEventRoutes: true,
} as const;

/** Mô tả một route để xét danh sách cho phép (api đọc từ Express route và metadata `@RequirePermission`). */
export interface MemberAccountRouteProbe {
  method: string;
  /** Mẫu route Express (vd. `/v1/orgs/:orgId/events/:eventId/overview`). */
  path: string;
  hasEventId: boolean;
  hasOrganizationId: boolean;
  /** Route khai báo `@RequirePermission` toàn quyền cấp Sự kiện. */
  eventLevelPermission: boolean;
}

/** Route `probe` có trong danh sách cho phép của Tài khoản Thành viên (chưa xét `:orgId` khớp BTC). */
export function memberAccountRouteAllowed(probe: MemberAccountRouteProbe): boolean {
  const method = probe.method.toUpperCase();
  if (MEMBER_ACCOUNT_ROUTES.explicit.some((route) => route.method === method && route.path === probe.path)) return true;
  if (!probe.eventLevelPermission) return false;
  if (probe.hasEventId) return MEMBER_ACCOUNT_ROUTES.eventRoutes;
  return probe.hasOrganizationId && MEMBER_ACCOUNT_ROUTES.organizationEventRoutes;
}
