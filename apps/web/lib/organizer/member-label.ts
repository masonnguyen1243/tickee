import type { OrganizationMember } from '@tickee/contracts';

/*
 * Cách gọi một thành viên BTC ở danh sách, hộp xác nhận và toast. Tài khoản đăng ký chỉ bằng số điện thoại không có email
 * (`email` rỗng): hiện tên và số điện thoại thay cho email.
 */

type Contactable = Pick<OrganizationMember, 'email' | 'phone' | 'name'>;

/** Liên hệ để nhận ra người đó: email, không có thì số điện thoại. */
export const memberContact = (member: Contactable): string => member.email || member.phone || '';

/** Tên gọi: tên, chưa có thì email hay số điện thoại. */
export const memberLabel = (member: Contactable): string => member.name.trim() || memberContact(member);

/** Hai dòng của hàng thành viên: dòng chính và dòng phụ (`null` khi không có gì để thêm, không lặp lại dòng chính). */
export function memberRowLines(member: Contactable): { primary: string; secondary: string | null } {
  const name = member.name.trim();
  if (member.email) return { primary: member.email, secondary: name || null };
  if (name) return { primary: name, secondary: member.phone };
  return { primary: member.phone ?? '', secondary: null };
}

/** Dòng trong danh sách chọn Admin nhận quyền: "Tên (liên hệ)" hoặc chỉ liên hệ khi chưa có tên. */
export function memberOption(member: Contactable): string {
  const name = member.name.trim();
  return name ? `${name} (${memberContact(member)})` : memberContact(member);
}
