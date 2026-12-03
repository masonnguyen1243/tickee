import { randomUUID } from 'node:crypto';

/**
 * Miền của địa chỉ nội bộ: `.invalid` là miền dành riêng (RFC 2606), không bao giờ gửi được thư. Tài khoản đăng ký
 * không email mang địa chỉ `u-<uuid>@no-email.tickee.invalid` để cột `users.email` (bắt buộc, duy nhất) vẫn có giá trị.
 */
export const INTERNAL_EMAIL_DOMAIN = 'no-email.tickee.invalid';

/** Địa chỉ nội bộ mới, ngẫu nhiên, không đoán được. */
export const newInternalEmail = (): string => `u-${randomUUID()}@${INTERNAL_EMAIL_DOMAIN}`;

/** `true` khi `email` thuộc miền nội bộ (không phân biệt hoa thường). */
export const isInternalEmail = (email: string): boolean => email.trim().toLowerCase().endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);

/**
 * Email thật của tài khoản, hoặc `null` nếu `email` là địa chỉ nội bộ. Đây là hàm DUY NHẤT dịch địa chỉ nội bộ:
 * `Me`, `userContacts` và mọi nơi gửi thư đi qua đây, nên địa chỉ nội bộ không ra khỏi `identity`.
 */
export const realEmailOf = (email: string): string | null => (isInternalEmail(email) ? null : email);
