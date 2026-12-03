import { PASSWORD_MAX, PASSWORD_MIN, Password } from '@tickee/contracts';

/**
 * Quy tắc mật khẩu MỚI hiển thị cho người dùng ngay từ đầu và kiểm phía web. Nguồn đúng vẫn là schema `Password` của
 * `@tickee/contracts` (api kiểm lại); danh sách này chỉ chia nhỏ để báo đúng quy tắc nào chưa đạt.
 */
export type PasswordRule = {
  id: 'length' | 'upper' | 'special';
  /** Dòng hiện trong danh sách quy tắc. */
  label: string;
  /** Cụm dùng trong câu báo lỗi: "Mật khẩu chưa đạt: …". */
  failure: string;
  test: (password: string) => boolean;
};

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: 'length',
    label: `Từ ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự`,
    failure: `cần từ ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự`,
    test: (p) => p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX,
  },
  {
    id: 'upper',
    label: 'Có ít nhất một chữ in hoa',
    failure: 'cần ít nhất một chữ in hoa',
    test: (p) => /\p{Lu}/u.test(p),
  },
  {
    id: 'special',
    label: 'Có ít nhất một ký tự đặc biệt (không phải chữ, số hay khoảng trắng)',
    failure: 'cần ít nhất một ký tự đặc biệt',
    test: (p) => /[^\p{L}\p{N}\s]/u.test(p),
  },
];

/** Các quy tắc mật khẩu chưa đạt (rỗng = đạt). */
export const failedPasswordRules = (password: string): PasswordRule[] => PASSWORD_RULES.filter((r) => !r.test(password));

/**
 * Câu báo lỗi cho ô mật khẩu mới, `null` khi đạt. Quyết định cuối do schema `Password` dùng chung: nếu danh sách
 * quy tắc lệch schema thì vẫn từ chối bằng câu quy tắc chung của schema.
 */
export function newPasswordError(password: string): string | null {
  if (password === '') return 'Nhập mật khẩu.';
  const failed = failedPasswordRules(password);
  if (failed.length > 0) return `Mật khẩu chưa đạt: ${failed.map((r) => r.failure).join('; ')}.`;
  const parsed = Password.safeParse(password);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Mật khẩu chưa đạt quy tắc.');
}

export const PASSWORD_MISMATCH_MESSAGE = 'Hai mật khẩu chưa khớp.';

/** Lỗi của cặp "mật khẩu mới" + "nhập lại": chia theo ô để gắn đúng chỗ. */
export function newPasswordPairErrors(
  password: string,
  repeat: string,
): { password?: string; repeat?: string } {
  const errors: { password?: string; repeat?: string } = {};
  const passwordError = newPasswordError(password);
  if (passwordError) errors.password = passwordError;
  else if (repeat !== password) errors.repeat = repeat === '' ? 'Nhập lại mật khẩu.' : PASSWORD_MISMATCH_MESSAGE;
  return errors;
}
