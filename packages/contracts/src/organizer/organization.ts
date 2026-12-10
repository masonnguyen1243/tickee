import { z } from 'zod';

import { eventStatusSchema } from '../event-status.js';
import { eventPermissionsSchema, roleSchema } from './roles.js';

// ---------------------------------------------------------------------------------------------------------------
// BTC: tạo, xem, các BTC của mình, đường dẫn dashboard
// ---------------------------------------------------------------------------------------------------------------

/** Tên BTC: bỏ khoảng trắng hai đầu, 1–100 ký tự. */
export const ORGANIZATION_NAME_MAX = 100;
export const OrganizationName = z.string().trim().min(1).max(ORGANIZATION_NAME_MAX);

/**
 * SĐT liên hệ BTC: bỏ khoảng trắng, dấu chấm, gạch ngang; `+84` đầu số đổi thành `0` (một dạng lưu duy nhất),
 * rồi khớp `0xxxxxxxxx`. `+84 901 234 567`, `0901.234.567`, `0901-234-567` → `0901234567`.
 */
export const CONTACT_PHONE_PATTERN = /^0\d{9}$/;
export const ContactPhone = z
  .string()
  .transform((s) => s.replace(/[\s.-]+/g, '').replace(/^\+84/, '0'))
  .pipe(z.string().regex(CONTACT_PHONE_PATTERN));

/**
 * Miền của địa chỉ nội bộ mà tài khoản đăng ký không email mang (`users.email` bắt buộc). `.invalid` là miền dành riêng
 * (RFC 2606), không bao giờ gửi được thư. Không email nhập vào nào được thuộc miền này.
 */
export const INTERNAL_EMAIL_DOMAIN = 'no-email.tickee.invalid';
export const isInternalEmailAddress = (email: string): boolean =>
  email.trim().toLowerCase().endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);

/** Email liên hệ BTC: bỏ khoảng trắng hai đầu, chữ thường; không nhận địa chỉ thuộc miền nội bộ. */
export const ContactEmail = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254))
  .refine((email) => !isInternalEmailAddress(email), 'Email không hợp lệ.');

/** Ô liên hệ tùy chọn: thiếu, `null` hoặc chuỗi trống (chỉ khoảng trắng) đều là "không có" → `null`. */
const optionalContact = <S extends z.ZodType<string, string>>(schema: S) =>
  z
    .union([z.string().regex(/^\s*$/).transform(() => null), schema])
    .nullish()
    .transform((v) => v ?? null);

/** Địa chỉ BTC (tùy chọn): bỏ khoảng trắng hai đầu, tối đa 500 ký tự. */
export const CONTACT_ADDRESS_MAX = 500;
export const ContactAddress = z.string().trim().min(1).max(CONTACT_ADDRESS_MAX);

/** `POST /v1/orgs`: SĐT bắt buộc (dùng để mở tài khoản nhận tiền của BTC); email và địa chỉ tùy chọn. */
export const CreateOrganizationRequest = z.object({
  name: OrganizationName,
  contactPhone: ContactPhone,
  contactEmail: optionalContact(ContactEmail),
  contactAddress: optionalContact(ContactAddress),
});
export type CreateOrganizationRequest = z.input<typeof CreateOrganizationRequest>;

/** `PUT /v1/orgs/:orgId/contact-phone` */
export const SetContactPhoneRequest = z.object({ contactPhone: ContactPhone });
export type SetContactPhoneRequest = z.input<typeof SetContactPhoneRequest>;

/** Kết quả `POST /v1/orgs` (201): người tạo là Owner. */
export const CreatedOrganization = z.object({
  id: z.uuid(),
  name: z.string(),
  role: roleSchema,
});
export type CreatedOrganization = z.infer<typeof CreatedOrganization>;

/** `GET /v1/orgs/:orgId` (chỉ Owner) — `role` là vai của người gọi ở BTC này. */
export const Organization = z.object({
  id: z.uuid(),
  name: z.string(),
  role: roleSchema,
  contactPhone: z.string().nullable(),
  contactEmail: z.string().nullable(),
  contactAddress: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type Organization = z.infer<typeof Organization>;

/** Một BTC mà tài khoản là Owner (không có kênh liên hệ). */
export const Membership = z.object({
  organizationId: z.uuid(),
  name: z.string(),
  role: roleSchema,
});
export type Membership = z.infer<typeof Membership>;

/**
 * Một Sự kiện mà tài khoản là Thành viên Sự kiện `active`, kèm BTC sở hữu và tập quyền ở đúng Sự kiện đó. `status`,
 * `ended` (đồng hồ api đã quá mốc kết thúc thực tế, AD-14) và `startsAt` cho trang đích "Sự kiện được giao" hiện trạng
 * thái mà không gọi thêm route (Story 10.4).
 */
export const EventMembership = z.object({
  eventId: z.uuid(),
  eventName: z.string(),
  status: eventStatusSchema,
  ended: z.boolean(),
  startsAt: z.iso.datetime({ offset: true }),
  organizationId: z.uuid(),
  organizationName: z.string(),
  permissions: eventPermissionsSchema,
  /**
   * Story 11.4 (người không phải Owner): mốc hết Soát vé, min(giờ kết thúc thực tế, lúc hủy), và mốc hết mọi quyền khác
   * (`accessEndsAt + MEMBER_GRACE_DAYS`). `permissions` chỉ chứa quyền còn hạn. `null` với Owner (không bao giờ hết).
   */
  accessEndsAt: z.iso.datetime({ offset: true }).nullable().default(null),
  graceEndsAt: z.iso.datetime({ offset: true }).nullable().default(null),
});
export type EventMembership = z.infer<typeof EventMembership>;

/**
 * `GET /v1/me/memberships` (AD-26): `organizations` là các BTC tài khoản là Owner; `events` là từng Sự kiện tài khoản là
 * thành viên `active` và còn ít nhất một quyền còn hạn (dòng `revoked` và Sự kiện đã hết mọi quyền, Story 11.4, không có).
 * Cả hai theo thời điểm tham gia tăng dần.
 */
export const MembershipList = z.object({
  organizations: z.array(Membership),
  events: z.array(EventMembership),
});
export type MembershipList = z.infer<typeof MembershipList>;

/** Trang đích dashboard của một BTC. */
export const organizationDashboardPath = (organizationId: string): string => `/btc/${organizationId}`;

/** Các mục cấp BTC của dashboard (khóa ổn định; nhãn và icon do web khai báo). */
export const OrganizationSection = {
  EVENTS: 'events',
  CREATE_EVENT: 'create-event',
  DASHBOARD: 'dashboard',
  ORDERS: 'orders',
  REVIEW_QUEUE: 'review-queue',
  MEMBERS: 'members',
  PAYOUT_ACCOUNT: 'payout-account',
  SETTINGS: 'settings',
  SCAN: 'scan',
} as const;
export type OrganizationSection = (typeof OrganizationSection)[keyof typeof OrganizationSection];

/** Đoạn đường dẫn của từng mục, sau `/btc/{id}`. Danh sách Sự kiện là chính trang đích. */
export const ORGANIZATION_SECTION_SEGMENTS: Readonly<Record<OrganizationSection, string>> = {
  events: '',
  'create-event': 'su-kien/tao',
  dashboard: 'tong-quan',
  orders: 'don-hang',
  'review-queue': 'can-xu-ly',
  members: 'thanh-vien',
  'payout-account': 'tai-khoan-nhan-tien',
  settings: 'cai-dat',
  scan: 'quet-ve',
};

/** `/btc/{id}` (Sự kiện) hoặc `/btc/{id}/{đoạn của mục}`. */
export function organizationSectionPath(organizationId: string, section: OrganizationSection): string {
  const segment = ORGANIZATION_SECTION_SEGMENTS[section];
  const base = organizationDashboardPath(organizationId);
  return segment === '' ? base : `${base}/${segment}`;
}
