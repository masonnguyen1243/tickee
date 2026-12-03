import { describe, expect, it } from 'vitest';
import * as identity from '../src/identity.js';
import {
  Me,
  PASSWORD_MAX,
  PASSWORD_MIN,
  Password,
  RegisterRequest,
  SendOtpRequest,
  VerifyOtpRequest,
  parseSignInIdentifier,
} from '../src/identity.js';
import { ErrorCode } from '../src/errors.js';
import { INTERNAL_EMAIL_DOMAIN } from '../src/organizer/organization.js';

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
    const base = { id: '019a3b2c-1234-7abc-8def-0123456789ab', email: 'a@b.vn', phone: null, name: '' };
    expect(Me.safeParse({ ...base, consentedAt: null }).success).toBe(true);
    expect(Me.safeParse({ ...base, consentedAt: '2026-10-29T01:02:03.456Z' }).success).toBe(true);
    expect(Me.safeParse({ ...base, consentedAt: 'hôm qua' }).success).toBe(false);
  });

  it('Me: tài khoản không email có email null', () => {
    const base = { id: '019a3b2c-1234-7abc-8def-0123456789ab', phone: '0912345678', name: 'An', consentedAt: null };
    expect(Me.safeParse({ ...base, email: null }).success).toBe(true);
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

describe('Password', () => {
  it.each(['Matkhau@123', 'Mật#khẩuĐ1', 'A!aaaaaa'])('"%s" hợp lệ', (value) => {
    expect(Password.safeParse(value).success).toBe(true);
  });

  it.each([
    ['thiếu chữ in hoa', 'matkhau@123'],
    ['thiếu ký tự đặc biệt', 'Matkhau1234'],
    ['khoảng trắng không là ký tự đặc biệt', 'Mat khau 123'],
    ['7 ký tự', 'Matk@12'],
    ['129 ký tự', `A@${'a'.repeat(127)}`],
  ])('%s bị từ chối', (_label, value) => {
    expect(Password.safeParse(value).success).toBe(false);
  });

  it('128 ký tự vẫn hợp lệ', () => {
    expect(Password.safeParse(`A@${'a'.repeat(126)}`).success).toBe(true);
    expect(PASSWORD_MAX).toBe(128);
    expect(PASSWORD_MIN).toBe(8);
  });
});

describe('parseSignInIdentifier', () => {
  it.each([
    ['+84 912 345 678', { kind: 'phone', value: '0912345678' }],
    ['0912.345.678', { kind: 'phone', value: '0912345678' }],
    ['0912-345-678', { kind: 'phone', value: '0912345678' }],
    [' A@B.vn ', { kind: 'email', value: 'a@b.vn' }],
    ['abc', null],
    ['a@', null],
    ['12345', null],
  ])('"%s"', (raw, expected) => {
    expect(parseSignInIdentifier(raw)).toEqual(expected);
  });
});

describe('RegisterRequest', () => {
  const valid = { name: ' CLB Cờ Vua ', phone: '+84 912 345 678', password: 'Matkhau@123', consent: true };

  it('chuẩn hóa: tên bỏ khoảng trắng, số về 0xxxxxxxxx, email/địa chỉ trống thành null', () => {
    expect(RegisterRequest.parse({ ...valid, email: '  ', address: '' })).toEqual({
      name: 'CLB Cờ Vua',
      phone: '0912345678',
      email: null,
      address: null,
      password: 'Matkhau@123',
      consent: true,
    });
    expect(RegisterRequest.parse({ ...valid, email: ' An@Vidu.VN ', address: ' 12 Lê Lợi ' })).toMatchObject({
      email: 'an@vidu.vn',
      address: '12 Lê Lợi',
    });
  });

  it('thiếu consent, consent khác true, mật khẩu yếu hoặc số sai đều bị từ chối', () => {
    for (const bad of [
      { ...valid, consent: undefined },
      { ...valid, consent: false },
      { ...valid, password: 'matkhauyeu' },
      { ...valid, phone: '12345' },
    ]) {
      expect(RegisterRequest.safeParse(bad).success).toBe(false);
    }
  });

  it('email thuộc miền nội bộ bị từ chối (đăng ký, đăng nhập bằng mã, email liên hệ)', () => {
    const internal = `u-1@${INTERNAL_EMAIL_DOMAIN}`;
    expect(RegisterRequest.safeParse({ ...valid, email: internal }).success).toBe(false);
    expect(RegisterRequest.safeParse({ ...valid, email: internal.toUpperCase() }).success).toBe(false);
    expect(SendOtpRequest.safeParse({ email: internal }).success).toBe(false);
    expect(parseSignInIdentifier(internal)).toBeNull();
    expect(RegisterRequest.safeParse({ ...valid, email: `u-1@${INTERNAL_EMAIL_DOMAIN}.vn` }).success).toBe(true);
  });
});
