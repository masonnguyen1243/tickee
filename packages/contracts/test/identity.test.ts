import { describe, expect, it } from 'vitest';
import * as identity from '../src/identity.js';
import { Me, SendOtpRequest, VerifyOtpRequest } from '../src/identity.js';
import { ErrorCode } from '../src/errors.js';

describe('schema identity', () => {
  it('email được chuẩn hóa: bỏ khoảng trắng, chữ thường', () => {
    expect(SendOtpRequest.parse({ email: '  An.Nguyen@Example.VN ' })).toEqual({ email: 'an.nguyen@example.vn' });
  });

  it.each(['', 'khong-phai-email', 'a@', '@b.vn'])('email sai dạng "%s" bị từ chối', (email) => {
    expect(SendOtpRequest.safeParse({ email }).success).toBe(false);
  });

  it.each([
    ['123456', true],
    ['12345', false],
    ['1234567', false],
    ['12a456', false],
    [' 123456', false],
  ])('mã OTP "%s" hợp lệ: %s', (otp, ok) => {
    expect(VerifyOtpRequest.safeParse({ email: 'a@b.vn', otp }).success).toBe(ok);
  });

  it('Me: consentedAt là ISO 8601 hoặc null', () => {
    const base = { id: '019a3b2c-1234-7abc-8def-0123456789ab', email: 'a@b.vn' };
    expect(Me.safeParse({ ...base, consentedAt: null }).success).toBe(true);
    expect(Me.safeParse({ ...base, consentedAt: '2026-10-29T01:02:03.456Z' }).success).toBe(true);
    expect(Me.safeParse({ ...base, consentedAt: 'hôm qua' }).success).toBe(false);
  });
});

describe('xác nhận lại (Story 2.13)', () => {
  it('thông số: header chữ thường, hiệu lực 5 phút; mã lỗi có trong ErrorCode', () => {
    expect(identity.REAUTH_HEADER).toBe('x-reauth-token');
    expect(identity.REAUTH_TTL_SECONDS).toBe(300);
    expect(ErrorCode.REAUTH_REQUIRED).toBe('REAUTH_REQUIRED');
  });

  it('ReauthRequest: mã email đúng 6 chữ số', () => {
    expect(identity.ReauthRequest.parse({ code: '012345' })).toEqual({ code: '012345' });
    for (const code of ['12345', '1234567', 'ABCDE-FGH23', 'ABCDEFGH23', 123456]) {
      expect(identity.ReauthRequest.safeParse({ code }).success, String(code)).toBe(false);
    }
  });

  it('ReauthRequiredDetails: method chỉ là email_otp', () => {
    expect(identity.ReauthRequiredDetails.parse({ method: 'email_otp' })).toEqual({ method: 'email_otp' });
    expect(identity.ReauthRequiredDetails.safeParse({ method: 'khac' }).success).toBe(false);
  });

  it('ReauthGrant: token và hạn ISO 8601', () => {
    const grant = { reauthToken: 'abc', expiresAt: '2026-11-08T03:09:00.000Z' };
    expect(identity.ReauthGrant.parse(grant)).toEqual(grant);
    expect(identity.ReauthGrant.safeParse({ ...grant, reauthToken: '' }).success).toBe(false);
  });
});
