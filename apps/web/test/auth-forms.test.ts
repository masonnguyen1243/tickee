import { ErrorCode, Password } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import {
  changePasswordFailure,
  INVALID_CREDENTIALS_MESSAGE,
  reauthMessage,
  registerFailure,
  resetConfirmFailure,
  resetRequestMessage,
  serverIssueFields,
  signInMessage,
  waitText,
} from '@/lib/auth/form-errors';
import {
  failedPasswordRules,
  newPasswordError,
  newPasswordPairErrors,
  PASSWORD_MISMATCH_MESSAGE,
} from '@/lib/auth/password-rules';

const err = (code: ErrorCode, details: unknown = null, status = 400) => new ApiError(code, 'Lỗi từ api', details, status);

describe('quy tắc mật khẩu mới (khớp schema Password dùng chung)', () => {
  const samples = [
    'Abcdef1!',
    'abcdef1!',
    'Abcdefg1',
    'Ab1!',
    'ABCDEFG!',
    'Mật khẩu 1!', // chữ có dấu, khoảng trắng và ký tự đặc biệt
    'Ấbcdefg_',
    'Abc def g',
    '        !A',
    `A!${'x'.repeat(126)}`, // 128 ký tự
    `A!${'x'.repeat(127)}`, // 129 ký tự
    '',
  ];
  it.each(samples)('%j: danh sách quy tắc và schema Password cùng kết luận', (password) => {
    expect(failedPasswordRules(password).length === 0).toBe(Password.safeParse(password).success);
    expect(newPasswordError(password) === null).toBe(Password.safeParse(password).success);
  });

  it('nêu đúng quy tắc chưa đạt', () => {
    expect(newPasswordError('abcdefg!')).toBe('Mật khẩu chưa đạt: cần ít nhất một chữ in hoa.');
    expect(newPasswordError('Abcdefg1')).toBe('Mật khẩu chưa đạt: cần ít nhất một ký tự đặc biệt.');
    expect(newPasswordError('abc')).toBe(
      'Mật khẩu chưa đạt: cần từ 8 đến 128 ký tự; cần ít nhất một chữ in hoa; cần ít nhất một ký tự đặc biệt.',
    );
    expect(newPasswordError('')).toBe('Nhập mật khẩu.');
    expect(newPasswordError('Abcdef1!')).toBeNull();
  });

  it('cặp mật khẩu: lỗi quy tắc ở ô mật khẩu, không khớp ở ô nhập lại', () => {
    expect(newPasswordPairErrors('abc', 'abc')).toEqual({ password: expect.stringContaining('chưa đạt') });
    expect(newPasswordPairErrors('Abcdef1!', 'Abcdef1?')).toEqual({ repeat: PASSWORD_MISMATCH_MESSAGE });
    expect(newPasswordPairErrors('Abcdef1!', '')).toEqual({ repeat: 'Nhập lại mật khẩu.' });
    expect(newPasswordPairErrors('Abcdef1!', 'Abcdef1!')).toEqual({});
  });
});

describe('thời gian chờ', () => {
  it.each([
    [1, '1 giây'],
    [59, '59 giây'],
    [60, '1 phút'],
    [125, '3 phút'],
    [900, '15 phút'],
    [3540, '59 phút'],
    [3541, '1 giờ'],
    [3599, '1 giờ'],
    [3600, '1 giờ'],
    [3601, '2 giờ'],
  ])('%i giây → %s', (seconds, text) => {
    expect(waitText(seconds)).toBe(text);
  });
});

describe('đăng nhập', () => {
  it('INVALID_CREDENTIALS: một câu chung, không phụ thuộc thông báo api', () => {
    expect(signInMessage(err(ErrorCode.INVALID_CREDENTIALS, null, 401))).toBe(INVALID_CREDENTIALS_MESSAGE);
  });
  it('SIGN_IN_LOCKED: kèm thời gian chờ', () => {
    expect(signInMessage(err(ErrorCode.SIGN_IN_LOCKED, { retryAfterSeconds: 900 }, 429))).toBe(
      'Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.',
    );
    expect(signInMessage(err(ErrorCode.SIGN_IN_LOCKED, null, 429))).toBe(
      'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.',
    );
  });
  it('lỗi khác: lời của api; lỗi lạ: câu chung', () => {
    expect(signInMessage(err(ErrorCode.INTERNAL_ERROR, null, 500))).toBe('Lỗi từ api');
    expect(signInMessage(new Error('x'))).toBe('Đã có lỗi xảy ra. Vui lòng thử lại.');
  });
});

describe('đăng ký', () => {
  it('PHONE_IN_USE → ô số điện thoại; EMAIL_IN_USE → ô email', () => {
    expect(registerFailure(err(ErrorCode.PHONE_IN_USE, null, 409)).field).toBe('phone');
    expect(registerFailure(err(ErrorCode.EMAIL_IN_USE, null, 409)).field).toBe('email');
  });
  it('REGISTER_RATE_LIMITED: mức form, kèm thời gian chờ', () => {
    const failure = registerFailure(err(ErrorCode.REGISTER_RATE_LIMITED, { retryAfterSeconds: 1800 }, 429));
    expect(failure.field).toBeUndefined();
    expect(failure.message).toContain('Thử lại sau 30 phút.');
  });
  it('đường dẫn trường của VALIDATION_FAILED', () => {
    const error = err(ErrorCode.VALIDATION_FAILED, { issues: [{ path: 'phone' }, { path: 'address.x' }, {}] });
    expect(serverIssueFields(error)).toEqual(['phone', 'address', '']);
    expect(serverIssueFields(new Error('x'))).toEqual([]);
  });
});

describe('quên mật khẩu', () => {
  it('xin mã: 503 → chưa gửi được email; giới hạn có thời gian chờ; mạng giữ câu của client', () => {
    expect(resetRequestMessage(err(ErrorCode.SERVICE_UNAVAILABLE, null, 503))).toMatch(/^Chưa gửi được email/);
    expect(resetRequestMessage(err(ErrorCode.OTP_RATE_LIMITED, { retryAfterSeconds: 125 }, 429))).toBe(
      'Bạn đã yêu cầu quá nhiều mã. Thử lại sau 3 phút.',
    );
    expect(resetRequestMessage(new ApiError(ErrorCode.SERVICE_UNAVAILABLE, 'Không kết nối được máy chủ.', null, null))).toBe(
      'Không kết nối được máy chủ.',
    );
  });
  it('xác nhận: sai mã còn bao lượt, hết hạn/hết lượt cần mã mới, khóa có thời gian chờ', () => {
    expect(resetConfirmFailure(err(ErrorCode.OTP_INVALID, { remainingAttempts: 4 }))).toEqual({
      field: 'code',
      message: 'Mã chưa đúng, còn 4 lần.',
    });
    expect(resetConfirmFailure(err(ErrorCode.OTP_EXPIRED))).toMatchObject({ field: 'code', newCode: true });
    expect(resetConfirmFailure(err(ErrorCode.OTP_ATTEMPTS_EXCEEDED))).toMatchObject({ field: 'code', newCode: true });
    expect(resetConfirmFailure(err(ErrorCode.OTP_LOCKED, { retryAfterSeconds: 7200 }, 429))).toEqual({
      field: null,
      message: 'Bạn đã nhập sai quá nhiều lần. Thử lại sau 2 giờ.',
    });
    expect(resetConfirmFailure(err(ErrorCode.OTP_RATE_LIMITED, { retryAfterSeconds: 60 }, 429)).message).toContain('1 phút');
  });
});

describe('xác nhận lại và đổi mật khẩu', () => {
  it('xác nhận lại: sai mật khẩu tại ô, khóa có thời gian chờ', () => {
    expect(reauthMessage(err(ErrorCode.INVALID_CREDENTIALS, null, 401))).toBe('Mật khẩu chưa đúng.');
    expect(reauthMessage(err(ErrorCode.REAUTH_LOCKED, { retryAfterSeconds: 900 }, 429))).toBe(
      'Bạn đã nhập sai mật khẩu quá nhiều lần. Thử lại sau 15 phút.',
    );
  });
  it('đổi mật khẩu: sai mật khẩu hiện tại gắn ô "current"; khóa ở mức form', () => {
    expect(changePasswordFailure(err(ErrorCode.INVALID_CREDENTIALS, null, 401))).toEqual({
      field: 'current',
      message: 'Mật khẩu hiện tại chưa đúng.',
    });
    expect(changePasswordFailure(err(ErrorCode.REAUTH_LOCKED, { retryAfterSeconds: 900 }, 429)).field).toBeNull();
  });
});
