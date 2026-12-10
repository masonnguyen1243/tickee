import { z } from 'zod';

import { EmailAddress } from '../identity.js';
import { Username } from '../member-accounts.js';
import {
  CHECKIN_EVENT_PERMISSIONS,
  EVENT_PERMISSION_PRESETS,
  EventPermission,
  eventPermissionsSchema,
} from './roles.js';

// ---------------------------------------------------------------------------------------------------------------
// Thành viên Sự kiện: lời mời email, danh sách, sửa quyền, thu hồi, khôi phục (Story 10.2, FR-4, AD-26, AD-30)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Owner mời một email vào đúng một Sự kiện với tập quyền tự chọn. Link trong email là
 * `{WEB_ORIGIN}/loi-moi-su-kien#<token>`: token 128 bit (base64url 22 ký tự) sinh trong worker lúc gửi email, DB chỉ lưu
 * SHA-256 hex; token không có trong response, payload job, audit hay log. Người nhận phải đăng nhập bằng tài khoản có
 * đúng email được mời. Mỗi `(Sự kiện, email)` tối đa một lời mời đang chờ: mời lại thì lời mời trước bị thu hồi. API
 * nhận và trả danh sách quyền, không lưu tên bộ. Mọi route quản lý đòi `members.manage` (chỉ Owner); response
 * của handler mang `cache-control: no-store` (lỗi của guard: `401`, `CONSENT_REQUIRED`, `403 FORBIDDEN_ROLE` trả trước
 * đó nên không mang header này).
 */

/** Trang nhận lời mời của web; token sau `#` nên không tới server web. */
export const EVENT_INVITATION_PATH = '/loi-moi-su-kien';

/** Lời mời hết hạn sau chừng này ngày kể từ lúc mời (đồng hồ DB). */
export const EVENT_INVITATION_TTL_DAYS = 7;

/** Mỗi Sự kiện gửi tối đa chừng này lời mời trong 24 giờ; lời mời tiếp theo → `429 EVENT_INVITATION_LIMIT_REACHED`. */
export const EVENT_INVITATION_DAILY_LIMIT = 20;

/** Link lời mời: `{webOrigin}/loi-moi-su-kien#<token>` (bỏ `/` thừa ở cuối origin). */
export const eventInvitationUrl = (webOrigin: string, token: string): string =>
  `${webOrigin.replace(/\/+$/, '')}${EVENT_INVITATION_PATH}#${token}`;

const eventPath = (organizationId: string, eventId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}`;

/** Đường API (sau `/v1`) danh sách thành viên và lời mời đang chờ của Sự kiện: `GET` (`EventMemberList`). */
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

/** Đường API (sau `/v1`) mời một email: `POST` (`InviteEventMemberRequest`), `201` (`EventInvitation`). */
export const eventInvitationsApiPath = (organizationId: string, eventId: string): string =>
  `${eventPath(organizationId, eventId)}/invitations`;

/** Đường API (sau `/v1`) thu hồi một lời mời đang chờ: `POST`, không body, `204`. */
export const eventInvitationRevokeApiPath = (organizationId: string, eventId: string, invitationId: string): string =>
  `${eventInvitationsApiPath(organizationId, eventId)}/${encodeURIComponent(invitationId)}/revoke`;

/**
 * Đường API (sau `/v1`) "Gửi lại" email của một lời mời đang chờ mà email chưa gửi được (Story 10.5-c): `POST`, không
 * body, `204`. Gửi lại job email của chính lời mời đó (mỗi lời mời chỉ có một job gửi còn sống: job cũ còn chờ thử lại thì
 * được chạy ngay, không tạo job thứ hai): không tạo lời mời mới, không tính vào hạn mức. Email đã gửi →
 * `409 INVITATION_EMAIL_ALREADY_SENT`; lời mời đã nhận, đã thu hồi, hết hạn, lạ hoặc của Sự kiện khác → `404 NOT_FOUND`.
 */
export const eventInvitationResendApiPath = (organizationId: string, eventId: string, invitationId: string): string =>
  `${eventInvitationsApiPath(organizationId, eventId)}/${encodeURIComponent(invitationId)}/resend`;

/** Đường API (sau `/v1`) xem trước lời mời: `POST`, token trong body, không bắt buộc đăng nhập. */
export const EVENT_INVITATION_PREVIEW_API_PATH = '/event-invitations/preview';

/** Đường API (sau `/v1`) nhận lời mời: `POST`, token trong body, cần đăng nhập. */
export const EVENT_INVITATION_ACCEPT_API_PATH = '/event-invitations/accept';

/**
 * Đường API (sau `/v1`) "Rời Sự kiện" (Story 10.5): `POST`, không body, `204`. Thành viên tự chuyển dòng của mình ở Sự
 * kiện sang `revoked`; dưới `/me` vì rời được ở mọi trạng thái Sự kiện và với mọi tập quyền. Không có dòng ở Sự kiện, Sự
 * kiện lạ, id sai dạng hoặc là Owner của BTC → `404 NOT_FOUND`; đã rời → `204`.
 */
export const leaveEventApiPath = (eventId: string): string => `/me/events/${encodeURIComponent(eventId)}/leave`;

/** Mốc thời gian ISO 8601 có offset (api trả theo giờ Việt Nam, như `EventDateTime`). */
const DateTime = z.iso.datetime({ offset: true });

/**
 * `POST /v1/orgs/:orgId/events/:eventId/invitations` (`members.manage`, `201`). `email` chuẩn hóa chữ thường. Tập quyền
 * sai (rỗng, quyền cấp BTC, một trong hai `checkin.*`, trùng) → `400 VALIDATION_FAILED` (`details.issues` có path `permissions`); email của Owner →
 * `409 EVENT_INVITATION_OWNER`; email của người đang bị thu hồi ở Sự kiện → `409 EVENT_MEMBER_REVOKED`; quá
 * `EVENT_INVITATION_DAILY_LIMIT` lời mời trong 24 giờ → `429 EVENT_INVITATION_LIMIT_REACHED`. Mời được ở mọi trạng thái
 * Sự kiện.
 */
export const InviteEventMemberRequest = z.object({
  email: EmailAddress,
  permissions: eventPermissionsSchema,
});
export type InviteEventMemberRequest = z.infer<typeof InviteEventMemberRequest>;

/**
 * Sau chừng này giây kể từ lúc tạo mà email của một lời mời (vào Sự kiện, chuyển quyền Owner) vẫn chưa gửi được thì web
 * coi là "Chưa gửi được email." và hiện "Gửi lại" (Story 10.5-c). Job thường gửi trong vài giây.
 */
export const INVITATION_EMAIL_GRACE_SECONDS = 120;

/** Trạng thái gửi email của một lời mời đang chờ: đã gửi, đang gửi (mới tạo), hoặc chưa gửi được. */
export const InvitationEmailState = { SENT: 'sent', SENDING: 'sending', FAILED: 'failed' } as const;
export type InvitationEmailState = (typeof InvitationEmailState)[keyof typeof InvitationEmailState];

/**
 * Trạng thái gửi email của một lời mời đang chờ tại `now`: có `emailSentAt` → `sent`; chưa có và lời mời tạo chưa quá
 * `INVITATION_EMAIL_GRACE_SECONDS` → `sending`; còn lại → `failed` (chỉ lúc này mới "Gửi lại" được trên web; api chỉ xét
 * `emailSentAt`).
 */
export function invitationEmailStateOf(
  invitation: { createdAt: string; emailSentAt: string | null },
  now: Date,
): InvitationEmailState {
  if (invitation.emailSentAt !== null) return InvitationEmailState.SENT;
  const ageMs = now.getTime() - new Date(invitation.createdAt).getTime();
  return ageMs > INVITATION_EMAIL_GRACE_SECONDS * 1000 ? InvitationEmailState.FAILED : InvitationEmailState.SENDING;
}

/**
 * Một lời mời đang chờ (chưa nhận, chưa thu hồi). Hết hạn thì không còn trong danh sách. `createdAt`: lúc mời.
 * `emailSentAt`: lúc worker gửi xong email mời; `null` khi chưa gửi được (đang gửi hoặc gửi lỗi, xem
 * `invitationEmailStateOf`).
 */
export const EventInvitation = z.object({
  id: z.uuid(),
  email: z.string(),
  permissions: eventPermissionsSchema,
  expiresAt: DateTime,
  createdAt: DateTime,
  emailSentAt: DateTime.nullable(),
});
export type EventInvitation = z.infer<typeof EventInvitation>;

/** Trạng thái của một Thành viên Sự kiện. */
export const EventMemberStatus = { ACTIVE: 'active', REVOKED: 'revoked' } as const;
export type EventMemberStatus = (typeof EventMemberStatus)[keyof typeof EventMemberStatus];

/**
 * Cách vào Sự kiện: lời mời email, link soát vé chung, hay Owner (hoặc người có `checkers.manage`) gán một Tài khoản
 * Thành viên (`assigned`, Story 11.3).
 */
export const EventMemberInvitedVia = { EMAIL: 'email', LINK: 'link', ASSIGNED: 'assigned' } as const;
export type EventMemberInvitedVia = (typeof EventMemberInvitedVia)[keyof typeof EventMemberInvitedVia];

/**
 * Trạng thái của Tài khoản Thành viên chủ một dòng (Story 11.3): `active` đang dùng, `disabled` Owner đã khóa ("Tài khoản
 * đã khóa": dòng giữ nguyên nhưng không cho quyền). Dòng của Tài khoản Tickee cũ (lời mời email, link) → `null`.
 */
export const EventMemberAccountStatus = { ACTIVE: 'active', DISABLED: 'disabled' } as const;
export type EventMemberAccountStatus = (typeof EventMemberAccountStatus)[keyof typeof EventMemberAccountStatus];

/**
 * Một Thành viên Sự kiện. `id` là id dòng thành viên. `name`: tên tài khoản đã trim, rỗng hoặc tài khoản không còn →
 * `null`; `email`: email thật, `null` với tài khoản chỉ có số điện thoại (vào bằng link soát vé) và với Tài khoản Thành
 * viên; `phone` hiện thay khi không có email. `username`, `displayName`: của Tài khoản Thành viên (Story 11.3), `null` với
 * Tài khoản Tickee cũ. `accountStatus`: xem `EventMemberAccountStatus`. `joinedAt`: lúc vào Sự kiện lần đầu. `left`: dòng
 * `revoked` do chính người đó tự "Rời Sự kiện" (Story 10.5-b; người thu hồi là chính họ), để Owner phân biệt với dòng mình
 * thu hồi; `false` với dòng `active` và dòng bị thu hồi.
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
  invitedVia: z.enum(EventMemberInvitedVia),
  joinedAt: DateTime,
  status: z.enum(EventMemberStatus),
  left: z.boolean(),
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
 * lúc vào tăng dần (hàng không đổi chỗ khi đổi trạng thái), và lời mời đang chờ còn hạn, mới nhất trước (web không còn
 * hiện từ Story 11.3; gỡ ở Story 11.5). Owner không có trong danh sách (Owner không có dòng thành viên). Dòng của Tài khoản
 * Thành viên đã xóa không có.
 */
export const EventMemberList = z.object({
  members: z.array(EventMember),
  invitations: z.array(EventInvitation),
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
 * `POST …/members/:memberId/{revoke,restore}` và `POST …/invitations/:invitationId/revoke` (`members.manage`, không body,
 * `204`):
 * - đã ở trạng thái đích → `204`, không ghi gì;
 * - dòng của chính người gọi → `403 FORBIDDEN_ROLE`; Tài khoản Thành viên của dòng đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`;
 * - `memberId` sai dạng, lạ, của Sự kiện khác → `404 NOT_FOUND`; lời mời đã nhận hoặc không có → `404 NOT_FOUND`;
 * - "Khôi phục" một dòng có quyền đã hết theo cửa sổ của Sự kiện → `409 EVENT_ACCESS_WINDOW_CLOSED` (`details.permission`,
 *   Story 11.4; như route CTV);
 * - "Thu hồi" luôn được, và chuyển kết nối Google Sheets người đó cấp ở Sự kiện sang `auth_revoked`.
 * Không nhận `Idempotency-Key`.
 */

/**
 * Body `POST /v1/event-invitations/preview` và `POST /v1/event-invitations/accept`. Token chỉ đi trong body. Chuỗi 1–256
 * ký tự; token sai dạng xử lý như token sai (`404 EVENT_INVITATION_INVALID`).
 */
export const EventInvitationTokenRequest = z.object({ token: z.string().min(1).max(256) });
export type EventInvitationTokenRequest = z.input<typeof EventInvitationTokenRequest>;

/**
 * `POST /v1/event-invitations/preview`: lời mời còn hiệu lực. `maskedEmail`: email được mời đã che (`maskEmail`).
 * `emailMatches`: tài khoản đang đăng nhập có đúng email đó; `null` khi chưa đăng nhập. Link sai, hết hạn, đã nhận, đã
 * thu hồi hay Sự kiện không còn → `404 EVENT_INVITATION_INVALID`, không lộ tên Sự kiện.
 */
export const EventInvitationPreview = z.object({
  eventName: z.string(),
  organizationName: z.string(),
  permissions: eventPermissionsSchema,
  maskedEmail: z.string(),
  emailMatches: z.boolean().nullable(),
});
export type EventInvitationPreview = z.infer<typeof EventInvitationPreview>;

/**
 * `POST /v1/event-invitations/accept` (cần đăng nhập) và phần `eventInvitation` của `register-invited`: tài khoản đã vào
 * Sự kiện. `permissions`: tập quyền của người đó ở Sự kiện sau khi nhận (đã có dòng `active` thì là hợp của hai tập;
 * Owner của BTC thì là mọi quyền cấp Sự kiện, không ghi dòng nào). Email tài khoản khác email được mời →
 * `409 EVENT_INVITATION_EMAIL_MISMATCH` (`EventInvitationEmailMismatchDetails`); đang bị thu hồi ở Sự kiện →
 * `403 EVENT_ACCESS_REVOKED`, lời mời giữ nguyên.
 */
export const AcceptedEventInvitation = z.object({
  eventId: z.uuid(),
  eventName: z.string(),
  organizationId: z.uuid(),
  organizationName: z.string(),
  permissions: eventPermissionsSchema,
});
export type AcceptedEventInvitation = z.infer<typeof AcceptedEventInvitation>;

/** `details` của lỗi `EVENT_INVITATION_EMAIL_MISMATCH`: email được mời, đã che. */
export const EventInvitationEmailMismatchDetails = z.object({ maskedEmail: z.string() });
export type EventInvitationEmailMismatchDetails = z.infer<typeof EventInvitationEmailMismatchDetails>;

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
