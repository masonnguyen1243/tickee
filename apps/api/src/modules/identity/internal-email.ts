import { randomUUID } from 'node:crypto';
import { INTERNAL_EMAIL_DOMAIN } from '@tickee/contracts';

export { INTERNAL_EMAIL_DOMAIN };

/** Địa chỉ nội bộ mới, ngẫu nhiên, không đoán được. */
export const newInternalEmail = (): string => `u-${randomUUID()}@${INTERNAL_EMAIL_DOMAIN}`;

/** `true` khi `email` thuộc miền nội bộ (không phân biệt hoa thường). */
export const isInternalEmail = (email: string): boolean => email.trim().toLowerCase().endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);

/**
 * Email thật của tài khoản, hoặc `null` nếu `email` là địa chỉ nội bộ. Đây là hàm DUY NHẤT dịch địa chỉ nội bộ:
 * `Me`, `userContacts` và mọi nơi gửi thư đi qua đây, nên địa chỉ nội bộ không ra khỏi `identity`.
 */
export const realEmailOf = (email: string): string | null => (isInternalEmail(email) ? null : email);
