import {
  ErrorCode,
  MemberAccountStatus,
  Password,
  USERNAME_NAME_PATTERN,
  type MemberAccountSummary,
} from '@tickee/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, serviceUnavailableError } from '@/lib/api/errors';
import { AMBIGUOUS_CHARACTERS, GENERATED_PASSWORD_LENGTH, generatePassword } from '@/lib/auth/generate-password';
import { clearGroupGrants, forgetGroupGrant, groupReauthToken, rememberGroupGrant, withReauth } from '@/lib/auth/reauth';
import { LOGIN_PATH, SESSION_ENDED_LOGIN_PATH, sessionEndedLoginPath } from '@/lib/auth/return-to';
import { loginPathAfter401, markMemberSessionEnded, memberSessionEnded } from '@/lib/auth/session-ended';
import {
  createFailure,
  credentialsText,
  filterMemberAccounts,
  lastSignedInLine,
  MEMBER_ACCOUNT_LIMIT_MESSAGE,
  memberAccountBadge,
  memberAccountCounter,
  nameError,
  normalizeUsernamePart,
  PREFIX_TAKEN_MESSAGE,
  prefixError,
  suggestPrefix,
  USERNAME_TAKEN_MESSAGE,
} from '@/lib/organizer/member-accounts';

/* Story 11.2: phần web của Owner quản lý Tài khoản Thành viên không cần DOM. */

describe('generatePassword', () => {
  it('16 ký tự, luôn đạt `Password`, không có ký tự dễ nhầm', () => {
    for (let i = 0; i < 500; i += 1) {
      const password = generatePassword();
      expect(password).toHaveLength(GENERATED_PASSWORD_LENGTH);
      expect(Password.safeParse(password).success).toBe(true);
      for (const ch of AMBIGUOUS_CHARACTERS) expect(password).not.toContain(ch);
    }
  });

  it('mỗi lần một mật khẩu khác', () => {
    const seen = new Set(Array.from({ length: 50 }, generatePassword));
    expect(seen.size).toBe(50);
  });
});

describe('chuẩn hóa tên đăng nhập', () => {
  it('bỏ dấu, chữ thường, bỏ khoảng trắng hai đầu', () => {
    expect(normalizeUsernamePart(' Lân ')).toBe('lan');
    expect(normalizeUsernamePart('Đức_Anh')).toBe('duc_anh');
    expect(normalizeUsernamePart('NGUYỄN')).toBe('nguyen');
    expect(USERNAME_NAME_PATTERN.test(normalizeUsernamePart('Trần-Bình'))).toBe(true);
  });

  it('khoảng trắng giữa và ký tự khác giữ nguyên để báo lỗi tại ô', () => {
    expect(normalizeUsernamePart('lan anh')).toBe('lan anh');
    expect(nameError('lan anh')).toMatch(/^Phần tên chưa đúng/);
    expect(nameError('lan.anh')).toMatch(/^Phần tên chưa đúng/);
    expect(nameError('l')).toMatch(/^Phần tên chưa đúng/);
    expect(nameError('')).toBe('Nhập phần tên.');
    expect(nameError('lan')).toBeNull();
  });

  it('tiền tố: 3–16 ký tự, bắt đầu bằng chữ cái', () => {
    expect(prefixError('clbabc')).toBeNull();
    expect(prefixError('1abc')).toMatch(/^Tiền tố chưa đúng/);
    expect(prefixError('ab')).toMatch(/^Tiền tố chưa đúng/);
    expect(prefixError('a'.repeat(17))).toMatch(/^Tiền tố chưa đúng/);
  });

  it('gợi ý tiền tố từ tên BTC', () => {
    expect(suggestPrefix('CLB Cờ Vua Quận 3')).toBe('clbcovuaquan3');
    expect(suggestPrefix('123 Đêm nhạc Mùa Thu Hà Nội')).toBe('demnhacmuathuhan');
    expect(suggestPrefix('12')).toBe('');
  });
});

const account = (overrides: Partial<MemberAccountSummary> = {}): MemberAccountSummary => ({
  id: '019a3b2c-0c00-7abc-8def-000000000001',
  username: 'clbabc.lan',
  displayName: 'Nguyễn Lan',
  status: MemberAccountStatus.ACTIVE,
  events: [],
  lastSignedInAt: null,
  ...overrides,
});

describe('danh sách', () => {
  const accounts = [
    account(),
    account({ id: 'b', username: 'clbabc.binh', displayName: 'Trần Bình', status: MemberAccountStatus.DISABLED }),
    account({ id: 'c', username: 'clbabc.chi', displayName: 'Lê Chi', status: MemberAccountStatus.SIGN_IN_LOCKED }),
  ];

  it('tìm theo tên hiển thị (không dấu, không phân biệt hoa thường) hoặc tên đăng nhập', () => {
    expect(filterMemberAccounts(accounts, 'lan', 'all').map((a) => a.username)).toEqual(['clbabc.lan']);
    expect(filterMemberAccounts(accounts, 'TRAN', 'all').map((a) => a.username)).toEqual(['clbabc.binh']);
    expect(filterMemberAccounts(accounts, 'clbabc.c', 'all').map((a) => a.username)).toEqual(['clbabc.chi']);
    expect(filterMemberAccounts(accounts, '', 'all')).toHaveLength(3);
  });

  it('lọc theo trạng thái', () => {
    expect(filterMemberAccounts(accounts, '', MemberAccountStatus.DISABLED).map((a) => a.id)).toEqual(['b']);
    expect(filterMemberAccounts(accounts, '', MemberAccountStatus.SIGN_IN_LOCKED).map((a) => a.id)).toEqual(['c']);
  });

  it('badge: đang dùng không badge; Đã khóa neutral; Tạm khóa đăng nhập warning', () => {
    expect(memberAccountBadge(MemberAccountStatus.ACTIVE)).toBeNull();
    expect(memberAccountBadge(MemberAccountStatus.DISABLED)).toEqual({ label: 'Đã khóa', tone: 'neutral' });
    expect(memberAccountBadge(MemberAccountStatus.SIGN_IN_LOCKED)).toEqual({ label: 'Tạm khóa đăng nhập', tone: 'warning' });
  });

  it('bộ đếm: từ 180 warning, 200 là đủ', () => {
    expect(memberAccountCounter(12)).toEqual({ text: 'Đã dùng 12 trên 200 tài khoản', warning: false, full: false });
    expect(memberAccountCounter(180)).toMatchObject({ warning: true, full: false });
    expect(memberAccountCounter(200)).toMatchObject({ warning: true, full: true });
  });

  it('dòng đăng nhập gần nhất theo giờ Việt Nam', () => {
    expect(lastSignedInLine(null)).toBe('Chưa đăng nhập');
    expect(lastSignedInLine('2026-12-10T03:04:00.000Z')).toBe('Đăng nhập gần nhất 10:04 10/12/2026');
  });

  it('sao chép cả: tên, mật khẩu, URL đăng nhập, mỗi thứ một dòng', () => {
    expect(credentialsText('clbabc.lan', 'Abc!2345', 'https://tickee.vn')).toBe(
      'clbabc.lan\nAbc!2345\nhttps://tickee.vn/dang-nhap',
    );
  });
});

describe('lỗi của lệnh tạo', () => {
  const err = (code: ErrorCode, details: unknown = null, status = 409) => new ApiError(code, 'x', details, status);

  it('mỗi mã một trạng thái', () => {
    expect(createFailure(err(ErrorCode.USERNAME_TAKEN))).toEqual({ kind: 'name', message: USERNAME_TAKEN_MESSAGE });
    expect(createFailure(err(ErrorCode.USERNAME_PREFIX_TAKEN))).toEqual({ kind: 'prefix', message: PREFIX_TAKEN_MESSAGE });
    expect(createFailure(err(ErrorCode.USERNAME_PREFIX_LOCKED, { prefix: 'clbabc' }))).toEqual({
      kind: 'prefix_locked',
      prefix: 'clbabc',
      message: 'BTC đã chốt tiền tố clbabc. Kiểm tra lại tên đăng nhập.',
    });
    expect(createFailure(err(ErrorCode.MEMBER_ACCOUNT_LIMIT))).toEqual({ kind: 'limit', message: MEMBER_ACCOUNT_LIMIT_MESSAGE });
    expect(createFailure(err(ErrorCode.RATE_LIMITED, { retryAfterSeconds: 1500 }, 429))).toEqual({
      kind: 'form',
      message: 'Bạn vừa tạo nhiều tài khoản. Thử lại sau 25 phút.',
    });
    expect(createFailure(serviceUnavailableError(new Error('offline')))).toEqual({
      kind: 'network',
      message: 'Chưa tạo được tài khoản. Kiểm tra kết nối rồi thử lại.',
    });
  });
});

describe('grant nhóm trong bộ nhớ trang', () => {
  afterEach(() => forgetGroupGrant('member_accounts'));

  it('nhớ tới `expiresAt` (trừ hao vài giây) rồi bỏ', () => {
    const now = Date.parse('2026-12-10T10:00:00.000Z');
    rememberGroupGrant('member_accounts', { reauthToken: 'tok', expiresAt: '2026-12-10T10:05:00.000Z' });
    expect(groupReauthToken('member_accounts', now)).toBe('tok');
    expect(groupReauthToken('member_accounts', now + 296_000)).toBeUndefined();
    expect(groupReauthToken('member_accounts', now)).toBeUndefined();
  });

  it('`clearGroupGrants` (phiên kết thúc) bỏ mọi grant nhóm', () => {
    rememberGroupGrant('member_accounts', { reauthToken: 'tok', expiresAt: new Date(Date.now() + 300_000).toISOString() });
    clearGroupGrants();
    expect(groupReauthToken('member_accounts')).toBeUndefined();
  });

  it('`withReauth` với `scope` gọi luôn bằng grant còn hạn, không mở dialog', async () => {
    rememberGroupGrant('member_accounts', { reauthToken: 'tok', expiresAt: new Date(Date.now() + 300_000).toISOString() });
    const call = vi.fn(async (token?: string) => token);
    await expect(withReauth(call, { scope: 'member_accounts' })).resolves.toBe('tok');
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe('phiên Tài khoản Thành viên kết thúc', () => {
  it('vừa đánh dấu → màn đăng nhập với lý do; quá 10 giây → đăng nhập thường', () => {
    const now = 1_000_000;
    markMemberSessionEnded(now);
    expect(memberSessionEnded(now + 1_000)).toBe(true);
    expect(loginPathAfter401('/btc/x?tab=1', now + 1_000)).toBe(
      `${LOGIN_PATH}?returnTo=${encodeURIComponent('/btc/x?tab=1')}&ly-do=phien-ket-thuc`,
    );
    expect(sessionEndedLoginPath('/')).toBe(SESSION_ENDED_LOGIN_PATH);
    expect(SESSION_ENDED_LOGIN_PATH).toBe(`${LOGIN_PATH}?ly-do=phien-ket-thuc`);
    expect(loginPathAfter401('/btc/x', now + 11_000)).toBe(`${LOGIN_PATH}?returnTo=${encodeURIComponent('/btc/x')}`);
  });
});
