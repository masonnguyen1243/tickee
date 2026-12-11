import { z } from 'zod';

import { CHECKIN_EVENT_PERMISSIONS, eventPermissionSchema, type EventPermission } from './organizer/roles.js';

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
 * xử lý hoàn tiền tới `accessEndsAt + MEMBER_GRACE_DAYS` (Story 11.4).
 */
export const MEMBER_GRACE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Mốc của Sự kiện mà quyền người không phải Owner phụ thuộc (AD-14): giờ kết thúc thực tế và lúc hủy (nếu có). */
export interface EventAccessWindowInput {
  effectiveEndAt: Date;
  cancelledAt: Date | null;
}

/** Hai mốc hết quyền của người không phải Owner ở một Sự kiện (Story 11.4). */
export interface EventAccessWindow {
  /** min(`effectiveEndAt`, `cancelledAt`): Soát vé (`checkin.*`) hết từ mốc này. */
  accessEndsAt: Date;
  /** `accessEndsAt + MEMBER_GRACE_DAYS`: mọi quyền cấp Sự kiện khác hết từ mốc này. */
  graceEndsAt: Date;
}

/**
 * Cửa sổ quyền của người không phải Owner ở một Sự kiện (AD-14, AD-26, Story 11.4), tính lại mỗi lần đọc: sửa giờ kết
 * thúc dời mốc, "Kết thúc" sớm lấy lúc bấm (`effective_end_at`), hủy lấy `cancelled_at`. Owner không bao giờ hết quyền.
 */
export function eventAccessWindow(window: EventAccessWindowInput): EventAccessWindow {
  const { effectiveEndAt, cancelledAt } = window;
  const accessEndsAt = cancelledAt && cancelledAt.getTime() < effectiveEndAt.getTime() ? cancelledAt : effectiveEndAt;
  return { accessEndsAt, graceEndsAt: new Date(accessEndsAt.getTime() + MEMBER_GRACE_DAYS * DAY_MS) };
}

/**
 * `details` của `403 EVENT_ACCESS_EXPIRED` (route cần quyền mà người gọi từng có nhưng đã hết) và `409
 * EVENT_ACCESS_WINDOW_CLOSED` (gán, khôi phục, sửa quyền thêm một quyền đã hết: quyền đầu tiên đã hết trong tập).
 */
export const EventAccessPermissionDetails = z.object({ permission: eventPermissionSchema });
export type EventAccessPermissionDetails = z.infer<typeof EventAccessPermissionDetails>;

/** Mốc hết của quyền `permission` (người không phải Owner): `checkin.*` ở `accessEndsAt`, quyền khác ở `graceEndsAt`. */
export function permissionEndsAt(permission: EventPermission, window: EventAccessWindowInput): Date {
  const { accessEndsAt, graceEndsAt } = eventAccessWindow(window);
  return CHECKIN_EVENT_PERMISSIONS.includes(permission) ? accessEndsAt : graceEndsAt;
}

/**
 * Cơ sở của đồng ý NĐ 13 (`users.consent_basis`): người dùng tự đồng ý, hoặc `owner_attested` = tài khoản do Owner tạo
 * (Tài khoản Thành viên; server ghi lúc tạo, không có ô xác nhận — 11/12/2026; giữ tên giá trị cũ).
 */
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

// ---------------------------------------------------------------------------------------------------------------
// Owner quản lý Tài khoản Thành viên (Story 11.2)
// ---------------------------------------------------------------------------------------------------------------

/** Tiền tố tên đăng nhập gửi lên (bỏ khoảng trắng hai đầu, chữ thường, rồi khớp `USERNAME_PREFIX_PATTERN`). */
export const UsernamePrefix = z.string().trim().toLowerCase().pipe(z.string().regex(USERNAME_PREFIX_PATTERN));
/** Phần tên sau dấu chấm gửi lên (bỏ khoảng trắng hai đầu, chữ thường, rồi khớp `USERNAME_NAME_PATTERN`). */
export const UsernameName = z.string().trim().toLowerCase().pipe(z.string().regex(USERNAME_NAME_PATTERN));

/** Tên hiển thị của Tài khoản Thành viên dài tối đa chừng này ký tự. */
export const MEMBER_DISPLAY_NAME_MAX = 100;
/** Tên hiển thị (Owner đặt): bỏ khoảng trắng hai đầu, 1–`MEMBER_DISPLAY_NAME_MAX` ký tự. */
export const MemberDisplayName = z.string().trim().min(1).max(MEMBER_DISPLAY_NAME_MAX);

/**
 * Giới hạn tạo Tài khoản Thành viên theo Owner (Quyết định 1 của Story 11.2, AD-31): tối đa `perOwner` tài khoản trong
 * cửa sổ trượt `windowSeconds`, đếm mọi BTC của Owner đó, trong Postgres. Vượt → `429 RATE_LIMITED` kèm `Retry-After`.
 */
export const MEMBER_ACCOUNT_CREATE_LIMITS = { perOwner: 50, windowSeconds: 60 * 60 } as const;

/**
 * Cửa sổ gom email tóm tắt cho Owner (AD-12): thao tác nhóm (tạo, đặt lại mật khẩu, mở khóa) đầu tiên xếp một job chạy
 * sau chừng này giây; thao tác sau trong cửa sổ đi chung email.
 */
export const MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS = 5 * 60;

/** Trạng thái hiện của một Tài khoản Thành viên: đang dùng, "Đã khóa" (Owner khóa), "Tạm khóa đăng nhập" (sai nhiều lần). */
export const MemberAccountStatus = {
  ACTIVE: 'active',
  DISABLED: 'disabled',
  SIGN_IN_LOCKED: 'sign_in_locked',
} as const;
export type MemberAccountStatus = (typeof MemberAccountStatus)[keyof typeof MemberAccountStatus];

/**
 * Một Sự kiện mà Tài khoản Thành viên đang được gán (dòng `active`, theo `effectivePermissions` bỏ qua thời gian).
 * `expired`: mọi quyền của dòng đã hết theo cửa sổ của Sự kiện (Story 11.4); web không hiện Sự kiện này là "đang gán".
 */
export const MemberAccountEvent = z.object({ id: z.uuid(), name: z.string(), expired: z.boolean().default(false) });
export type MemberAccountEvent = z.infer<typeof MemberAccountEvent>;

/**
 * Một Tài khoản Thành viên chưa xóa của BTC. Không bao giờ có mật khẩu. `status`: `disabled` thắng `sign_in_locked`.
 * `events`: Sự kiện đang gán (kèm `expired`). `lastSignedInAt`: ISO 8601, `null` = chưa đăng nhập.
 */
export const MemberAccountSummary = z.object({
  id: z.uuid(),
  username: z.string(),
  displayName: z.string(),
  status: z.enum(MemberAccountStatus),
  events: z.array(MemberAccountEvent),
  lastSignedInAt: z.iso.datetime().nullable(),
});
export type MemberAccountSummary = z.infer<typeof MemberAccountSummary>;

/**
 * `GET /v1/orgs/:orgId/member-accounts`: tiền tố đã chốt (`null` = chưa tạo tài khoản nào), số tài khoản chưa xóa,
 * trần `MEMBER_ACCOUNTS_PER_ORG`, và các tài khoản (tạo trước đứng trước).
 */
export const MemberAccountList = z.object({
  prefix: z.string().nullable(),
  count: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  accounts: z.array(MemberAccountSummary),
});
export type MemberAccountList = z.infer<typeof MemberAccountList>;

/** `details` của lỗi `USERNAME_PREFIX_LOCKED`: tiền tố BTC đã chốt. */
export const UsernamePrefixLockedDetails = z.object({ prefix: z.string() });
export type UsernamePrefixLockedDetails = z.infer<typeof UsernamePrefixLockedDetails>;
