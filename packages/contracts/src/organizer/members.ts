import { z } from 'zod';

import { eventStatusSchema } from '../event-status.js';
import { EventMember } from './event-members.js';
import { roleSchema } from './roles.js';

// ---------------------------------------------------------------------------------------------------------------
// Thành viên BTC (FR-4). Cấp BTC chỉ có Owner (Story 10.1): người khác vào từng Sự kiện qua Thành viên Sự kiện.
// ---------------------------------------------------------------------------------------------------------------

/** Một thành viên BTC. `id` là id dòng thành viên, không phải id tài khoản. */
export const OrganizationMember = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  role: roleSchema,
  /** Email thật; rỗng với tài khoản đăng ký chỉ bằng số điện thoại. */
  email: z.string(),
  /** Số điện thoại đăng nhập; `null` với tài khoản cũ chưa có số. Hiện thay email khi không có email. */
  phone: z.string().nullable(),
  /** Tên hiển thị; có thể rỗng với tài khoản cũ. */
  name: z.string(),
  joinedAt: z.iso.datetime(),
});
export type OrganizationMember = z.infer<typeof OrganizationMember>;

/** `GET /v1/orgs/:orgId/members` (chỉ Owner): thành viên cấp BTC, tức Owner. */
export const MemberList = z.object({
  members: z.array(OrganizationMember),
});
export type MemberList = z.infer<typeof MemberList>;

/** Đường API (sau `/v1`) bảng "ai đang ở Sự kiện nào" của BTC: `GET` (`OrganizationEventMembers`). */
export const organizationEventMembersApiPath = (organizationId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/event-members`;

/**
 * Một Sự kiện của BTC cùng mọi thành viên của nó (kể cả đã bị thu hồi và đã tự rời), theo lúc vào tăng dần. `ended`:
 * đồng hồ api đã quá mốc kết thúc thực tế của Sự kiện (như `EventMembership`).
 */
export const EventMembersOfEvent = z.object({
  eventId: z.uuid(),
  eventName: z.string(),
  status: eventStatusSchema,
  ended: z.boolean(),
  members: z.array(EventMember),
});
export type EventMembersOfEvent = z.infer<typeof EventMembersOfEvent>;

/**
 * `GET /v1/orgs/:orgId/event-members` (`members.manage`, chỉ Owner; Story 10.5-c): bảng chỉ đọc "ai đang ở Sự kiện nào".
 * Mọi Sự kiện của BTC có ít nhất một thành viên, Sự kiện tạo sau đứng trước; Sự kiện chưa có ai không có trong danh
 * sách. Owner không có dòng nào. Mời, sửa quyền, thu hồi, khôi phục vẫn ở tab Thành viên của từng Sự kiện.
 */
export const OrganizationEventMembers = z.object({ events: z.array(EventMembersOfEvent) });
export type OrganizationEventMembers = z.infer<typeof OrganizationEventMembers>;

/** Che email để hiện cho người mở link: giữ ký tự đầu của phần trước `@` và nguyên tên miền (`an@vidu.vn` → `a***@vidu.vn`). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${Array.from(email)[0]}***${email.slice(at)}`;
}
