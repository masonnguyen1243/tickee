import { z } from 'zod';

import { roleSchema } from './roles.js';

// ---------------------------------------------------------------------------------------------------------------
// Thành viên BTC (FR-4). Cấp BTC chỉ có Owner (Story 10.1): người khác vào từng Sự kiện qua Tài khoản Thành viên được gán.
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

/** Che email để hiện cho người mở link: giữ ký tự đầu của phần trước `@` và nguyên tên miền (`an@vidu.vn` → `a***@vidu.vn`). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${Array.from(email)[0]}***${email.slice(at)}`;
}
