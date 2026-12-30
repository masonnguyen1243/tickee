import { AccountKind, ErrorCode, type EventMembership, type Me } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import { accountLabel } from '@/lib/auth/api';
import {
  INVALID_CREDENTIALS_MESSAGE,
  isUsernameShaped,
  MEMBER_INVALID_CREDENTIALS_MESSAGE,
  MEMBER_UNLOCK_HINT,
  signInMessage,
} from '@/lib/auth/form-errors';
import { ACCOUNT_DISABLED_LOGIN_PATH } from '@/lib/auth/return-to';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { assignedEventPhase, sortAssignedEvents } from '@/lib/organizer/viewer';

/* Story 11.1: phần web của Tài khoản Thành viên không cần DOM (câu lỗi, nhãn tài khoản, thứ tự Sự kiện được giao). */

const locked = (scope: 'account' | 'ip') =>
  new ApiError(ErrorCode.SIGN_IN_LOCKED, 'x', { retryAfterSeconds: 600, scope }, 429);

describe('sai thông tin đăng nhập', () => {
  const invalid = new ApiError(ErrorCode.INVALID_CREDENTIALS, 'x', null, 401);

  it('ô có dạng tên đăng nhập thì câu chung nhắc tên đăng nhập; SĐT, email hoặc để trống thì câu SĐT/email', () => {
    expect(signInMessage(invalid, ' ClbABC.Lan ')).toBe(MEMBER_INVALID_CREDENTIALS_MESSAGE);
    expect(signInMessage(invalid, '0901234567')).toBe(INVALID_CREDENTIALS_MESSAGE);
    expect(signInMessage(invalid, 'ban@vidu.vn')).toBe(INVALID_CREDENTIALS_MESSAGE);
    expect(signInMessage(invalid)).toBe(INVALID_CREDENTIALS_MESSAGE);
    expect(INVALID_CREDENTIALS_MESSAGE).not.toMatch(/tên đăng nhập/i);
  });
});

describe('tạm khóa đăng nhập', () => {
  it('thêm câu "BTC có thể gỡ tạm khóa" chỉ khi ô có dạng tên đăng nhập và khóa theo tài khoản', () => {
    expect(signInMessage(locked('account'), ' ClbABC.Lan ')).toBe(
      `Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 10 phút. ${MEMBER_UNLOCK_HINT}`,
    );
    expect(signInMessage(locked('ip'), 'clbabc.lan')).not.toContain(MEMBER_UNLOCK_HINT);
    expect(signInMessage(locked('account'), '0901234567')).not.toContain(MEMBER_UNLOCK_HINT);
    expect(signInMessage(locked('account'), 'ban@vidu.vn')).not.toContain(MEMBER_UNLOCK_HINT);
  });

  it('dạng tên đăng nhập theo regex USERNAME của contracts', () => {
    expect(isUsernameShaped('clbabc.lan')).toBe(true);
    expect(isUsernameShaped(' CLBABC.Lan ')).toBe(true);
    expect(isUsernameShaped('abc')).toBe(false);
    expect(isUsernameShaped('ban@vidu.vn')).toBe(false);
  });
});

describe('ACCOUNT_DISABLED', () => {
  it('do Providers xử lý (về đăng nhập với ?ly-do=khoa)', () => {
    expect(handledElsewhere(new ApiError(ErrorCode.ACCOUNT_DISABLED, 'x', null, 403))).toBe(true);
    expect(ACCOUNT_DISABLED_LOGIN_PATH).toBe('/dang-nhap?ly-do=khoa');
  });
});

describe('accountLabel', () => {
  const base = { id: '019a3b2c-5678-7abc-8def-0123456789ab', email: null, phone: null, name: '', consentedAt: null };
  it('Tài khoản Thành viên: tên hiển thị, không có thì tên đăng nhập', () => {
    const member = {
      ...base,
      kind: AccountKind.MEMBER_ACCOUNT,
      username: 'clbabc.lan',
      displayName: 'Lan',
      organizationId: base.id,
    } as unknown as Me;
    expect(accountLabel(member)).toBe('Lan');
    expect(accountLabel({ ...member, displayName: ' ' } as Me)).toBe('clbabc.lan');
  });
});

describe('sortAssignedEvents', () => {
  const NOW = Date.parse('2026-12-09T12:00:00+07:00');
  const ev = (id: string, startsAt: string, extra: Partial<EventMembership> = {}) =>
    ({ eventId: id, status: 'published', ended: false, startsAt, ...extra }) as EventMembership;
  it('đang diễn ra → sắp diễn ra → đã kết thúc (kể cả đã hủy)', () => {
    const events = [
      ev('ended-old', '2026-11-01T19:00:00+07:00', { ended: true }),
      ev('upcoming-late', '2026-12-20T19:00:00+07:00'),
      ev('cancelled', '2026-12-15T19:00:00+07:00', { status: 'cancelled' }),
      ev('ongoing', '2026-12-09T08:00:00+07:00'),
      ev('upcoming-soon', '2026-12-10T19:00:00+07:00'),
      ev('ended-recent', '2026-12-01T19:00:00+07:00', { ended: true }),
    ];
    expect(sortAssignedEvents(events, NOW).map((e) => e.eventId)).toEqual([
      'ongoing',
      'upcoming-soon',
      'upcoming-late',
      'cancelled',
      'ended-recent',
      'ended-old',
    ]);
    expect(assignedEventPhase(events[3]!, NOW)).toBe('ongoing');
  });
});
