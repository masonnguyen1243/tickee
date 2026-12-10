import { Password } from '@tickee/contracts';

/*
 * "Tạo mật khẩu" (Story 11.2, `member-account-form`): 16 ký tự ngẫu nhiên bằng `crypto.getRandomValues`, không có ký tự
 * dễ nhầm (`l`, `1`, `I`, `O`, `0`), luôn đạt schema `Password` (có chữ in hoa và ký tự đặc biệt).
 */

export const GENERATED_PASSWORD_LENGTH = 16;

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SPECIAL = '!@#$%&*?-_+=';
const ALL = LOWER + UPPER + DIGITS + SPECIAL;

/** Số nguyên ngẫu nhiên đều trong `[0, max)` (lấy mẫu loại bỏ để không lệch). */
function randomIndex(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % max;
  }
}

const pick = (alphabet: string): string => alphabet[randomIndex(alphabet.length)]!;

/** Mật khẩu mới 16 ký tự: mỗi nhóm (thường, hoa, số, đặc biệt) ít nhất một ký tự, rồi xáo trộn. */
export function generatePassword(): string {
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SPECIAL)];
  while (chars.length < GENERATED_PASSWORD_LENGTH) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  const password = chars.join('');
  // Bảo đảm cuối: mọi mật khẩu sinh ra đều qua `Password` (không bao giờ xảy ra với bảng chữ trên).
  return Password.safeParse(password).success ? password : generatePassword();
}

/** Ký tự dễ nhầm mà `generatePassword` không bao giờ dùng. */
export const AMBIGUOUS_CHARACTERS = ['l', '1', 'I', 'O', '0'] as const;
