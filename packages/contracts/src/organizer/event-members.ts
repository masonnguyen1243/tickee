import { z } from 'zod';

import { Username } from '../member-accounts.js';
import {
  CHECKIN_EVENT_PERMISSIONS,
  EVENT_PERMISSION_PRESETS,
  EventPermission,
  eventPermissionsSchema,
} from './roles.js';

// ---------------------------------------------------------------------------------------------------------------
// Thành viên Sự kiện: gán Tài khoản Thành viên, danh sách, sửa quyền, thu hồi, khôi phục (Story 11.3, FR-4, AD-26, AD-30)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Owner gán Tài khoản Thành viên của BTC vào đúng một Sự kiện với tập quyền tự chọn. API nhận và trả danh sách quyền,
 * không lưu tên bộ. Mọi route quản lý đòi `members.manage` (chỉ Owner); response của handler mang
 * `cache-control: no-store` (lỗi của guard: `401`, `CONSENT_REQUIRED`, `403 FORBIDDEN_ROLE` trả trước đó nên không mang
 * header này).
 */

const eventPath = (organizationId: string, eventId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}`;

/** Đường API (sau `/v1`) danh sách thành viên của Sự kiện: `GET` (`EventMemberList`). */
export const eventMembersApiPath = (organizationId: string, eventId: string): string =>
  `${eventPath(organizationId, eventId)}/members`;

/** Đường API (sau `/v1`) sửa quyền một thành viên: `PATCH` (`UpdateEventMemberRequest`), `204`. */
export const eventMemberApiPath = (organizationId: string, eventId: string, memberId: string): string =>
  `${eventMembersApiPath(organizationId, eventId)}/${encodeURIComponent(memberId)}`;

/** Thao tác trên một thành viên: "Thu hồi" hoặc "Khôi phục". */
export const EventMemberAction = { REVOKE: 'revoke', RESTORE: 'restore' } as const;
export type EventMemberAction = (typeof EventMemberAction)[keyof typeof EventMemberAction];

/** Đường API (sau `/v1`) thu hồi / khôi phục một thành viên: `POST`, không body, `204`. */
export const eventMemberActionApiPath = (
  organizationId: string,
  eventId: string,
  memberId: string,
  action: EventMemberAction,
): string => `${eventMemberApiPath(organizationId, eventId, memberId)}/${action}`;

/** Mốc thời gian ISO 8601 có offset (api trả theo giờ Việt Nam, như `EventDateTime`). */
const DateTime = z.iso.datetime({ offset: true });

/** Trạng thái của một Thành viên Sự kiện. */
export const EventMemberStatus = { ACTIVE: 'active', REVOKED: 'revoked' } as const;
export type EventMemberStatus = (typeof EventMemberStatus)[keyof typeof EventMemberStatus];

/**
 * Trạng thái của Tài khoản Thành viên chủ một dòng (Story 11.3): `active` đang dùng, `disabled` Owner đã khóa ("Tài khoản
 * đã khóa": dòng giữ nguyên nhưng không cho quyền). Không có tài khoản → `null`.
 */
export const EventMemberAccountStatus = { ACTIVE: 'active', DISABLED: 'disabled' } as const;
export type EventMemberAccountStatus = (typeof EventMemberAccountStatus)[keyof typeof EventMemberAccountStatus];

/**
 * Một Thành viên Sự kiện. `id` là id dòng thành viên. `name`: tên tài khoản đã trim, rỗng hoặc tài khoản không còn →
 * `null`; `email`, `phone`: `null` với Tài khoản Thành viên (giữ trong schema để web cũ không vỡ). `username`,
 * `displayName`: của Tài khoản Thành viên (Story 11.3). `accountStatus`: xem `EventMemberAccountStatus`. `joinedAt`: lúc
 * được gán lần đầu.
 */
export const EventMember = z.object({
  id: z.uuid(),
  name: z.string().min(1).nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  accountStatus: z.enum(EventMemberAccountStatus).nullable(),
  permissions: eventPermissionsSchema,
  joinedAt: DateTime,
  status: z.enum(EventMemberStatus),
  /**
   * Story 11.4: lúc quyền cuối cùng của dòng hết theo cửa sổ của Sự kiện (bộ chỉ Soát vé: min(giờ kết thúc, lúc hủy); có
   * quyền khác: thêm `MEMBER_GRACE_DAYS`). Web hiện "Còn quyền tới {ngày}" khi Sự kiện đã kết thúc.
   * Mặc định `null`/`false` khi vắng (phản hồi của api cũ trong lúc deploy).
   */
  accessEndsAt: DateTime.nullable().default(null),
  /** Mọi quyền của dòng đã hết theo thời gian ("Hết quyền"). */
  expired: z.boolean().default(false),
});
export type EventMember = z.infer<typeof EventMember>;

/**
 * `POST /v1/orgs/:orgId/events/:eventId/members` (`members.manage`, Story 11.3): gán Tài khoản Thành viên `username` của
 * BTC với tập `permissions`. Tra trong `memberAccountScope`: tên lạ, của BTC khác, của Tài khoản Tickee hay đã xóa →
 * `404 MEMBER_ACCOUNT_NOT_FOUND`; tài khoản đang khóa vẫn gán được. Tập có quyền ngoài bộ Soát vé cần grant nhóm
 * `member_accounts` ở header `REAUTH_HEADER` (thiếu → `403 REAUTH_REQUIRED`); tập đúng bằng bộ Soát vé thì không. Kết quả:
 * chưa có dòng → `201` dòng `active` mới (audit `event_member.assigned`); dòng `revoked` → `200` khôi phục với tập mới
 * (audit `event_member.restored`); dòng `active` cùng tập → `200` trạng thái hiện tại, không ghi gì; dòng `active` tập
 * khác → `409 EVENT_MEMBER_ASSIGNED` (`details.memberId`). Tập quyền sai → `400 VALIDATION_FAILED`. Tập có quyền đã hết
 * theo cửa sổ của Sự kiện (Soát vé sau mốc kết thúc hay hủy; mọi quyền sau ân hạn) → `409 EVENT_ACCESS_WINDOW_CLOSED`
 * (`details.permission`, Story 11.4). Không nhận `Idempotency-Key`.
 */
export const AssignEventMemberRequest = z.object({ username: Username, permissions: eventPermissionsSchema });
export type AssignEventMemberRequest = z.infer<typeof AssignEventMemberRequest>;

/** `details` của lỗi `EVENT_MEMBER_ASSIGNED` ở route của Owner: dòng `active` đang có của tài khoản. */
export const EventMemberAssignedDetails = z.object({ memberId: z.uuid() });
export type EventMemberAssignedDetails = z.infer<typeof EventMemberAssignedDetails>;

/**
 * `GET /v1/orgs/:orgId/events/:eventId/members` (`members.manage`): mọi thành viên của Sự kiện kể cả đã bị thu hồi, theo
 * lúc vào tăng dần (hàng không đổi chỗ khi đổi trạng thái). Owner không có trong danh sách (Owner không có dòng thành
 * viên). Dòng của Tài khoản Thành viên đã xóa không có.
 */
export const EventMemberList = z.object({
  members: z.array(EventMember),
});
export type EventMemberList = z.infer<typeof EventMemberList>;

/**
 * `PATCH /v1/orgs/:orgId/events/:eventId/members/:memberId` (`members.manage`, `204`): thay cả tập quyền. Tập mới có quyền
 * ngoài bộ Soát vé cần grant nhóm `member_accounts` (Story 11.3; thiếu → `403 REAUTH_REQUIRED`). Trùng tập đang có →
 * `204`, không ghi gì. Thành viên đang `revoked` → `409 EVENT_MEMBER_REVOKED`; tập quyền sai → `400 VALIDATION_FAILED`;
 * `memberId` sai dạng, lạ, của Sự kiện khác → `404 NOT_FOUND`; dòng của chính người gọi → `403 FORBIDDEN_ROLE`; Tài khoản
 * Thành viên của dòng đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`. Tập mới thêm một quyền đã hết theo cửa sổ của Sự kiện →
 * `409 EVENT_ACCESS_WINDOW_CLOSED` (`details.permission`, Story 11.4; bỏ bớt quyền luôn được). Mất `event.edit` thì kết
 * nối Google Sheets người đó cấp ở Sự kiện chuyển `auth_revoked` trong cùng transaction.
 */
export const UpdateEventMemberRequest = z.object({ permissions: eventPermissionsSchema });
export type UpdateEventMemberRequest = z.infer<typeof UpdateEventMemberRequest>;

/*
 * `POST …/members/:memberId/{revoke,restore}` (`members.manage`, không body, `204`):
 * - đã ở trạng thái đích → `204`, không ghi gì;
 * - dòng của chính người gọi → `403 FORBIDDEN_ROLE`; Tài khoản Thành viên của dòng đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`;
 * - `memberId` sai dạng, lạ, của Sự kiện khác → `404 NOT_FOUND`;
 * - "Khôi phục" một dòng có quyền đã hết theo cửa sổ của Sự kiện → `409 EVENT_ACCESS_WINDOW_CLOSED` (`details.permission`,
 *   Story 11.4; như route CTV);
 * - "Thu hồi" luôn được, và chuyển kết nối Google Sheets người đó cấp ở Sự kiện sang `auth_revoked`.
 * Không nhận `Idempotency-Key`.
 */

// ---------------------------------------------------------------------------------------------------------------
// Nhãn quyền và bộ quyền (một nguồn cho api, email và web)
// ---------------------------------------------------------------------------------------------------------------

/** Một mục quyền hiện cho người dùng. "Soát vé" là một mục gồm hai quyền `checkin.*`. */
export interface EventPermissionOption {
  key: string;
  permissions: readonly EventPermission[];
  label: string;
  description: string;
}

/** Sáu mục quyền cấp Sự kiện theo thứ tự hiển thị, kèm nhãn tiếng Việt và một dòng mô tả. */
export const EVENT_PERMISSION_OPTIONS: readonly EventPermissionOption[] = [
  {
    key: 'event.edit',
    permissions: [EventPermission.EVENT_EDIT],
    label: 'Sửa Sự kiện',
    description: 'Sửa thông tin, Hạng vé và form mua vé.',
  },
  {
    key: 'event.lifecycle',
    permissions: [EventPermission.EVENT_LIFECYCLE],
    label: 'Vòng đời Sự kiện',
    description: 'Mở bán, Ẩn, Hiện lại, Kết thúc và Hủy Sự kiện.',
  },
  {
    key: 'orders.view',
    permissions: [EventPermission.ORDERS_VIEW],
    label: 'Xem Đơn',
    description: 'Xem Tổng quan, danh sách Đơn và xuất CSV.',
  },
  {
    key: 'review_queue.handle',
    permissions: [EventPermission.REVIEW_QUEUE_HANDLE],
    label: 'Xử lý "Cần xử lý"',
    description: 'Duyệt, từ chối, ghép Đơn và ghi nhận hoàn tiền.',
  },
  {
    key: 'checkers.manage',
    permissions: [EventPermission.CHECKERS_MANAGE],
    label: 'Quản lý CTV',
    description: 'Gán, thu hồi và khôi phục người soát vé.',
  },
  {
    key: 'checkin',
    permissions: CHECKIN_EVENT_PERMISSIONS,
    label: 'Soát vé',
    description: 'Quét Mã QR vé và tra tay trên Màn quét, tới khi Sự kiện kết thúc.',
  },
];

/** Các mục quyền mà tập `permissions` có đủ, theo thứ tự hiển thị (mục "Soát vé" cần cả hai quyền `checkin.*`). */
export function eventPermissionOptionsOf(permissions: readonly EventPermission[]): EventPermissionOption[] {
  return EVENT_PERMISSION_OPTIONS.filter((option) => option.permissions.every((p) => permissions.includes(p)));
}

/** Nhãn tiếng Việt của tập quyền, theo thứ tự hiển thị (vd. `['Xem Đơn', 'Soát vé']`). */
export function eventPermissionLabels(permissions: readonly EventPermission[]): string[] {
  return eventPermissionOptionsOf(permissions).map((option) => option.label);
}

/** Bộ quyền hiện cho người dùng: hai bộ dựng sẵn và "Tùy chọn". */
export const EventPermissionBundle = { MANAGER: 'manager', SCANNER: 'scanner', CUSTOM: 'custom' } as const;
export type EventPermissionBundle = (typeof EventPermissionBundle)[keyof typeof EventPermissionBundle];

/** Nhãn tiếng Việt của ba bộ. */
export const EVENT_PERMISSION_BUNDLE_LABELS: Record<EventPermissionBundle, string> = {
  manager: 'Quản lý Sự kiện',
  scanner: 'Soát vé',
  custom: 'Tùy chọn',
};

const sameSet = (a: readonly EventPermission[], b: readonly EventPermission[]): boolean =>
  new Set(a).size === new Set(b).size && a.every((permission) => b.includes(permission));

/** Bộ của một tập quyền: đúng mọi quyền → `manager`; đúng hai quyền `checkin.*` → `scanner`; còn lại `custom`. */
export function eventPermissionBundleOf(permissions: readonly EventPermission[]): EventPermissionBundle {
  if (sameSet(permissions, EVENT_PERMISSION_PRESETS.manager)) return EventPermissionBundle.MANAGER;
  if (sameSet(permissions, EVENT_PERMISSION_PRESETS.scanner)) return EventPermissionBundle.SCANNER;
  return EventPermissionBundle.CUSTOM;
}

/** Tập quyền theo thứ tự khai báo của `EventPermission`, không trùng (dạng lưu và so sánh). */
export function normalizeEventPermissions(permissions: readonly EventPermission[]): EventPermission[] {
  return Object.values(EventPermission).filter((permission) => permissions.includes(permission));
}
