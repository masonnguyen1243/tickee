import { describe, expect, it } from 'vitest';
import * as identity from '../src/identity.js';
import {
  Me,
  PASSWORD_MAX,
  PASSWORD_MIN,
  Password,
  RegisterRequest,
  EmailAddress,
  OtpCode,
  parseSignInIdentifier,
} from '../src/identity.js';
import { ErrorCode } from '../src/errors.js';
import { INTERNAL_EMAIL_DOMAIN } from '../src/organizer/organization.js';

describe('schema identity', () => {
  it('email được chuẩn hóa: bỏ khoảng trắng, chữ thường', () => {
    expect(EmailAddress.parse('  An.Nguyen@Example.VN ')).toBe('an.nguyen@example.vn');
  });

  it.each(['', 'khong-phai-email', 'a@', '@b.vn'])('email sai dạng "%s" bị từ chối', (email) => {
    expect(EmailAddress.safeParse(email).success).toBe(false);
  });

  it.each([
    ['123456', true],
    ['12345', false],
    ['1234567', false],
    ['12a456', false],
    [' 123456', false],
  ])('mã 6 số "%s" hợp lệ: %s', (otp, ok) => {
    expect(OtpCode.safeParse(otp).success).toBe(ok);
  });

  it('Me: consentedAt là ISO 8601 hoặc null', () => {
    const base = { id: '019a3b2c-1234-7abc-8def-0123456789ab', kind: 'owner_account', email: 'a@b.vn', phone: null, name: '' };
    expect(Me.safeParse({ ...base, consentedAt: null }).success).toBe(true);
    expect(Me.safeParse({ ...base, consentedAt: '2026-10-29T01:02:03.456Z' }).success).toBe(true);
    expect(Me.safeParse({ ...base, consentedAt: 'hôm qua' }).success).toBe(false);
  });

  it('Me: tài khoản không email có email null', () => {
    const base = { id: '019a3b2c-1234-7abc-8def-0123456789ab', kind: 'owner_account', phone: '0912345678', name: 'An', consentedAt: null };
    expect(Me.safeParse({ ...base, email: null }).success).toBe(true);
  });
});

describe('xác nhận lại (Story 2.13)', () => {
  it('thông số: header chữ thường, hiệu lực 5 phút; mã lỗi có trong ErrorCode', () => {
    expect(identity.REAUTH_HEADER).toBe('x-reauth-token');
    expect(identity.REAUTH_TTL_SECONDS).toBe(300);
    expect(ErrorCode.REAUTH_REQUIRED).toBe('REAUTH_REQUIRED');
  });

  it('ReauthRequest: mật khẩu không rỗng, không quá dài, không áp quy tắc mật khẩu mới', () => {
    expect(identity.ReauthRequest.parse({ password: 'matkhaucu' })).toEqual({ password: 'matkhaucu' });
    for (const password of ['', 'a'.repeat(identity.PASSWORD_MAX + 1), 123456, undefined]) {
      expect(identity.ReauthRequest.safeParse({ password }).success, String(password)).toBe(false);
    }
  });

  it('ReauthRequiredDetails: method là password (email_otp chỉ để web cũ còn đọc được)', () => {
    expect(identity.ReauthRequiredDetails.parse({ method: 'password' })).toEqual({ method: 'password' });
    expect(identity.ReauthRequiredDetails.safeParse({ method: 'khac' }).success).toBe(false);
  });

  it('đặt lại và đổi mật khẩu: mật khẩu mới phải đạt Password, mã 6 số', () => {
    const ok = { email: ' A@Vidu.vn ', code: '012345', newPassword: 'Matkhau@123' };
    expect(identity.PasswordResetConfirmRequest.parse(ok).email).toBe('a@vidu.vn');
    for (const bad of [{ code: '12345' }, { newPassword: 'yeu' }, { newPassword: 'matkhau@123' }]) {
      expect(identity.PasswordResetConfirmRequest.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
    expect(identity.PasswordResetRequest.safeParse({ email: 'khong-phai-email' }).success).toBe(false);
    expect(identity.ChangePasswordRequest.safeParse({ currentPassword: 'cu', newPassword: 'Matkhau@123' }).success).toBe(true);
    expect(identity.ChangePasswordRequest.safeParse({ currentPassword: '', newPassword: 'Matkhau@123' }).success).toBe(false);
    expect(identity.ChangePasswordRequest.safeParse({ currentPassword: 'cu', newPassword: 'yeu' }).success).toBe(false);
    expect(ErrorCode.REAUTH_LOCKED).toBe('REAUTH_LOCKED');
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

  it('email thuộc miền nội bộ bị từ chối (đăng ký, quên mật khẩu, email liên hệ)', () => {
    const internal = `u-1@${INTERNAL_EMAIL_DOMAIN}`;
    expect(RegisterRequest.safeParse({ ...valid, email: internal }).success).toBe(false);
    expect(RegisterRequest.safeParse({ ...valid, email: internal.toUpperCase() }).success).toBe(false);
    expect(EmailAddress.safeParse(internal).success).toBe(false);
    expect(parseSignInIdentifier(internal)).toBeNull();
    expect(RegisterRequest.safeParse({ ...valid, email: `u-1@${INTERNAL_EMAIL_DOMAIN}.vn` }).success).toBe(true);
  });
});

describe('RegisterInvitedRequest (Task 4)', () => {
  const base = { name: '  An  ', phone: '0912 345 678', password: 'Matkhau@123', consent: true as const };

  it('link soát vé: tên được trim, số được chuẩn hóa; dạng lời mời Admin (invitationToken) đã gỡ', () => {
    const parsed = identity.RegisterInvitedRequest.parse({ ...base, checkerInviteToken: 'tok' });
    expect(parsed).toEqual({
      checkerInviteToken: 'tok',
      name: 'An',
      phone: '0912345678',
      email: null,
      password: 'Matkhau@123',
      consent: true,
    });
    expect(identity.RegisterInvitedRequest.safeParse({ ...base, invitationToken: 'tok' }).success).toBe(false);
    expect(identity.RegisterInvitedResponse.safeParse({ organizationId: '019a3b2c-5678-7abc-8def-0123456789ab' }).success).toBe(false);
  });

  it('CTV: email tùy chọn, trống thành null, nội bộ bị từ chối', () => {
    const a = identity.RegisterInvitedRequest.parse({ ...base, checkerInviteToken: 'tok' });
    expect(a).toMatchObject({ checkerInviteToken: 'tok', email: null });
    expect(identity.RegisterInvitedRequest.parse({ ...base, checkerInviteToken: 'tok', email: ' A@Vidu.vn ' })).toMatchObject({
      email: 'a@vidu.vn',
    });
    expect(identity.RegisterInvitedRequest.safeParse({ ...base, checkerInviteToken: 'tok', email: `u@${INTERNAL_EMAIL_DOMAIN}` }).success).toBe(false);
  });

  it('thiếu token, cả hai token, thiếu consent, tên rỗng, mật khẩu yếu đều bị từ chối', () => {
    for (const body of [
      base,
      { ...base, invitationToken: 't', checkerInviteToken: 't' },
      { ...base, checkerInviteToken: 't', consent: undefined },
      { ...base, checkerInviteToken: 't', name: '   ' },
      { ...base, checkerInviteToken: 't', name: 'x'.repeat(101) },
      { ...base, checkerInviteToken: 't', password: 'yeu' },
      { ...base, checkerInviteToken: '' },
    ]) {
      expect(identity.RegisterInvitedRequest.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe('RegisterInvitedRequest: lời mời Sự kiện (Story 10.2)', () => {
  const base = { name: 'An', phone: '0912345678', password: 'Matkhau@123', consent: true as const };

  it('eventInvitationToken: không gửi email; kết quả kèm eventInvitation', () => {
    expect(identity.RegisterInvitedRequest.parse({ ...base, eventInvitationToken: 'tok' })).toEqual({
      eventInvitationToken: 'tok',
      name: 'An',
      phone: '0912345678',
      email: null,
      password: 'Matkhau@123',
      consent: true,
    });
    const eventId = '019a3b2c-5678-7abc-8def-0123456789ab';
    const eventInvitation = {
      eventId,
      eventName: 'Sự kiện',
      organizationId: eventId,
      organizationName: 'BTC',
      permissions: ['orders.view'],
    };
    expect(identity.RegisterInvitedResponse.parse({ eventId, eventInvitation })).toEqual({ eventId, eventInvitation });
    expect(identity.RegisterInvitedResponse.parse({ eventId })).toEqual({ eventId });
  });

  it('kèm email, kèm cả hai token, token rỗng đều bị từ chối, lỗi nằm đúng ô', () => {
    const pathsOf = (body: unknown) => {
      const parsed = identity.RegisterInvitedRequest.safeParse(body);
      return parsed.success ? null : parsed.error.issues.map((issue) => issue.path.join('.'));
    };
    expect(pathsOf({ ...base, eventInvitationToken: 't', email: 'a@vidu.vn' })).toEqual(['email']);
    expect(pathsOf({ ...base, eventInvitationToken: 't', checkerInviteToken: 't' })).toEqual(['eventInvitationToken']);
    expect(pathsOf(base)).toEqual(['checkerInviteToken']);
    expect(pathsOf({ ...base, eventInvitationToken: '' })).toEqual(['eventInvitationToken']);
    // Lỗi của từng ô vẫn theo ô (không gộp thành invalid_union).
    expect(pathsOf({ ...base, eventInvitationToken: 't', password: 'yeu' })).toEqual(expect.arrayContaining(['password']));
  });
});

describe('EmailInUseDetails', () => {
  it('chỉ nhận hai cách giải quyết', () => {
    expect(identity.EmailInUseDetails.parse({ resolution: 'sign_in' })).toEqual({ resolution: 'sign_in' });
    expect(identity.EmailInUseDetails.parse({ resolution: 'reset_password' })).toEqual({ resolution: 'reset_password' });
    for (const bad of [{}, { resolution: 'x' }, { resolution: 'sign_in', email: 'a@b.vn' }, null]) {
      expect(identity.EmailInUseDetails.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});
