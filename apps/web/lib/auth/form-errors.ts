import { ErrorCode, OtpInvalidDetails, SignInLockedDetails, SignInLockScope, USERNAME } from '@tickee/contracts';
import { z } from 'zod';

import { ApiError } from '@/lib/api/errors';
import { messageOf } from '@/lib/api/message-of';

/*
 * Ánh xạ lỗi api của các form tài khoản (đăng ký, đăng nhập, quên/đổi mật khẩu, xác nhận lại) thành câu tiếng Việt
 * và ô cần gắn lỗi. Không đưa thông tin nào ngoài những gì api đã trả (đăng nhập luôn một câu chung).
 */

const RetryAfter = z.object({ retryAfterSeconds: z.number().int().positive() });

/**
 * Thời gian chờ để đọc cho người dùng: dưới 1 phút tính giây; từ 1 phút tính phút (làm tròn lên), tới dưới 60 phút;
 * từ 60 phút tính giờ (làm tròn lên). Làm tròn lên theo phút TRƯỚC rồi mới quy đổi nên 3599 giây là "1 giờ", không "60 phút".
 */
export function waitText(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))} giây`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} phút`;
  return `${Math.ceil(minutes / 60)} giờ`;
}

/** `details.retryAfterSeconds` của các lỗi khóa/giới hạn; thiếu hoặc sai dạng → `null`. */
export function retryAfterSeconds(error: ApiError): number | null {
  const parsed = RetryAfter.safeParse(error.details);
  return parsed.success ? parsed.data.retryAfterSeconds : null;
}

/** Câu báo khóa/giới hạn kèm thời gian chờ (không có thì không nêu thời gian). */
export function waitMessage(error: ApiError, lead = 'Bạn đã thử quá nhiều lần.'): string {
  const seconds = retryAfterSeconds(error);
  return seconds === null ? `${lead} Vui lòng thử lại sau.` : `${lead} Thử lại sau ${waitText(seconds)}.`;
}

const isCode = (error: unknown, code: ErrorCode): error is ApiError => error instanceof ApiError && error.code === code;

export const INVALID_CREDENTIALS_MESSAGE = 'Số điện thoại, email hoặc mật khẩu chưa đúng.';
/** Cùng lỗi chung khi ô có dạng tên đăng nhập của Tài khoản Thành viên: nói đúng thứ người dùng vừa gõ. */
export const MEMBER_INVALID_CREDENTIALS_MESSAGE = 'Tên đăng nhập hoặc mật khẩu chưa đúng.';

/** Phiên của Tài khoản Thành viên kết thúc giữa phiên (BTC đặt lại mật khẩu hoặc xóa tài khoản, Story 11.2). */
export const SESSION_ENDED_MESSAGE = 'Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC.';

/** Tài khoản Thành viên bị BTC khóa giữa phiên (`ACCOUNT_DISABLED`, Story 11.1). */
export const ACCOUNT_DISABLED_MESSAGE = 'Tài khoản đã bị khóa. Liên hệ BTC.';

/** Quên mật khẩu với chuỗi dạng tên đăng nhập (Story 11.1). */
export const MEMBER_RESET_MESSAGE = 'Tài khoản do BTC cấp không tự đặt lại mật khẩu được. Liên hệ BTC.';

/** Câu thêm khi Tài khoản Thành viên bị tạm khóa đăng nhập theo tài khoản (Story 11.1): Owner gỡ được. */
export const MEMBER_UNLOCK_HINT = 'Tài khoản do BTC cấp: BTC có thể gỡ tạm khóa cho bạn.';

/** Chuỗi gõ vào ô định danh có dạng tên đăng nhập của Tài khoản Thành viên (`tiền tố.tên`). */
export const isUsernameShaped = (identifier: string): boolean => USERNAME.test(identifier.trim().toLowerCase());

/**
 * Đăng nhập: mọi thất bại danh tính là một câu chung (ô có dạng tên đăng nhập thì câu nhắc tên đăng nhập); tạm khóa kèm thời gian chờ, và — khi ô có dạng tên đăng nhập và
 * khóa theo tài khoản (`details.scope = 'account'`, không phải theo IP) — thêm câu BTC gỡ được tạm khóa.
 */
export function signInMessage(error: unknown, identifier = ''): string {
  if (isCode(error, ErrorCode.INVALID_CREDENTIALS)) {
    return isUsernameShaped(identifier) ? MEMBER_INVALID_CREDENTIALS_MESSAGE : INVALID_CREDENTIALS_MESSAGE;
  }
  if (isCode(error, ErrorCode.SIGN_IN_LOCKED)) {
    const message = waitMessage(error, 'Bạn đã đăng nhập sai quá nhiều lần.');
    const details = SignInLockedDetails.safeParse(error.details);
    const byAccount = details.success && details.data.scope === SignInLockScope.ACCOUNT;
    return byAccount && isUsernameShaped(identifier) ? `${message} ${MEMBER_UNLOCK_HINT}` : message;
  }
  return messageOf(error);
}

export type RegisterField = 'name' | 'phone' | 'email' | 'address' | 'password' | 'consent';

export type RegisterFailure = { field: RegisterField; message: string } | { field?: undefined; message: string };

export const PHONE_IN_USE_MESSAGE = 'Số điện thoại này đã có tài khoản. Hãy đăng nhập.';
export const EMAIL_IN_USE_MESSAGE = 'Email này đã có tài khoản. Hãy đăng nhập, hoặc dùng "Quên mật khẩu" nếu bạn chưa nhớ mật khẩu.';

/** Đăng ký: trùng số/email gắn đúng ô; giới hạn tần suất và lỗi khác ở mức form. */
export function registerFailure(error: unknown): RegisterFailure {
  if (isCode(error, ErrorCode.PHONE_IN_USE)) return { field: 'phone', message: PHONE_IN_USE_MESSAGE };
  if (isCode(error, ErrorCode.EMAIL_IN_USE)) return { field: 'email', message: EMAIL_IN_USE_MESSAGE };
  if (isCode(error, ErrorCode.REGISTER_RATE_LIMITED)) {
    return { message: waitMessage(error, 'Có quá nhiều lượt đăng ký từ thiết bị hoặc mạng của bạn.') };
  }
  return { message: messageOf(error) };
}

/** Đường dẫn trường của `details.issues` (lỗi `VALIDATION_FAILED` của api), lấy phần đầu của mỗi đường dẫn. */
export function serverIssueFields(error: unknown): string[] {
  if (!(error instanceof ApiError)) return [];
  const issues = (error.details as { issues?: { path?: unknown }[] } | null)?.issues;
  return Array.isArray(issues) ? issues.map((i) => String(i.path ?? '').split('.')[0] ?? '') : [];
}

/** Xin mã đặt lại: 503 = chưa gửi được thư. */
export function resetRequestMessage(error: unknown): string {
  if (isCode(error, ErrorCode.OTP_RATE_LIMITED)) return waitMessage(error, 'Bạn đã yêu cầu quá nhiều mã.');
  if (isCode(error, ErrorCode.OTP_LOCKED)) return waitMessage(error, 'Bạn đã nhập sai quá nhiều lần.');
  if (error instanceof ApiError && error.status === 503) {
    return 'Chưa gửi được email. Vui lòng thử lại sau ít phút.';
  }
  if (isCode(error, ErrorCode.VALIDATION_FAILED)) return 'Email chưa đúng định dạng.';
  return messageOf(error);
}

export type ResetConfirmFailure = {
  field: 'code' | 'password' | null;
  message: string;
  /** Mã không dùng được nữa (hết hạn, hết lượt): cần gửi mã mới. */
  newCode?: boolean;
};

/** Xác nhận đặt lại: sai mã còn bao lượt, hết hạn, hết lượt, khóa. */
export function resetConfirmFailure(error: unknown): ResetConfirmFailure {
  if (isCode(error, ErrorCode.OTP_INVALID)) {
    const parsed = OtpInvalidDetails.safeParse(error.details);
    return {
      field: 'code',
      message: parsed.success ? `Mã chưa đúng, còn ${parsed.data.remainingAttempts} lần.` : 'Mã chưa đúng.',
    };
  }
  if (isCode(error, ErrorCode.OTP_EXPIRED)) return { field: 'code', message: 'Mã đã hết hạn.', newCode: true };
  if (isCode(error, ErrorCode.OTP_ATTEMPTS_EXCEEDED)) {
    return { field: 'code', message: 'Mã đã hết hiệu lực.', newCode: true };
  }
  if (isCode(error, ErrorCode.OTP_LOCKED)) return { field: null, message: waitMessage(error, 'Bạn đã nhập sai quá nhiều lần.') };
  if (isCode(error, ErrorCode.OTP_RATE_LIMITED)) return { field: null, message: waitMessage(error, 'Bạn đã yêu cầu quá nhiều mã.') };
  if (isCode(error, ErrorCode.VALIDATION_FAILED)) return { field: 'password', message: 'Mật khẩu mới chưa đạt quy tắc.' };
  return { field: null, message: messageOf(error) };
}

/** Xác nhận lại bằng mật khẩu (hộp "Xác nhận để tiếp tục"). */
export function reauthMessage(error: unknown): string {
  if (isCode(error, ErrorCode.INVALID_CREDENTIALS)) return 'Mật khẩu chưa đúng.';
  if (isCode(error, ErrorCode.REAUTH_LOCKED)) return waitMessage(error, 'Bạn đã nhập sai mật khẩu quá nhiều lần.');
  return messageOf(error);
}

/** Đổi mật khẩu: sai mật khẩu hiện tại gắn tại ô đó, khóa ở mức form. */
export function changePasswordFailure(error: unknown): { field: 'current' | null; message: string } {
  if (isCode(error, ErrorCode.INVALID_CREDENTIALS)) return { field: 'current', message: 'Mật khẩu hiện tại chưa đúng.' };
  if (isCode(error, ErrorCode.REAUTH_LOCKED)) {
    return { field: null, message: waitMessage(error, 'Bạn đã nhập sai mật khẩu quá nhiều lần.') };
  }
  return { field: null, message: messageOf(error) };
}
