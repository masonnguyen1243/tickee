import { ErrorCode } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api/errors';
import {
  EVENT_LOCKED_REASON,
  eventFreezeOf,
  freezeReason,
  isFrozenError,
  isLockError,
  lockReasonOf,
  ORGANIZATION_LOCKED_REASON,
  readOnlyReasonOf,
} from '@/lib/event/lock';

/*
 * Story 7.4-b: lý do "đóng băng" của một `EventDetail` ở dashboard BTC (đã hủy → Sự kiện bị khóa → BTC bị khóa, như thứ
 * tự kiểm của api) và câu chữ theo bề mặt; Sự kiện đã hủy giữ câu của Story 7.1.
 */

const LOCK = { lockedAt: '2026-11-30T10:00:00+07:00' };
const event = (status: 'draft' | 'published' | 'hidden' | 'cancelled', lock: typeof LOCK | null, organizationLocked: boolean) => ({
  status,
  lock,
  organizationLocked,
});

describe('lý do đóng băng', () => {
  it('không khóa, chưa hủy → sửa được', () => {
    for (const status of ['draft', 'published', 'hidden'] as const) {
      expect(eventFreezeOf(event(status, null, false))).toBeNull();
      expect(readOnlyReasonOf(event(status, null, false), 'ticket-types')).toBeNull();
    }
  });

  it('thứ tự: đã hủy → Sự kiện bị khóa → BTC bị khóa', () => {
    expect(eventFreezeOf(event('cancelled', LOCK, true))).toBe('cancelled');
    expect(eventFreezeOf(event('cancelled', null, false))).toBe('cancelled');
    expect(eventFreezeOf(event('published', LOCK, true))).toBe('event_locked');
    expect(eventFreezeOf(event('hidden', LOCK, false))).toBe('event_locked');
    expect(eventFreezeOf(event('published', null, true))).toBe('organization_locked');
    // BTC bị khóa chặn cả Sự kiện nháp.
    expect(eventFreezeOf(event('draft', null, true))).toBe('organization_locked');
  });
});

describe('câu chữ', () => {
  it('khóa: câu cố định (lý do của Quản trị Tingee chỉ ở banner)', () => {
    expect(EVENT_LOCKED_REASON).toBe('Sự kiện đang bị Tingee khóa nên không thay đổi được.');
    expect(ORGANIZATION_LOCKED_REASON).toBe('BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.');
    expect(lockReasonOf('event_locked')).toBe(EVENT_LOCKED_REASON);
    expect(lockReasonOf('organization_locked')).toBe(ORGANIZATION_LOCKED_REASON);
    expect(lockReasonOf('cancelled')).toBeNull();
    expect(lockReasonOf(null)).toBeNull();
    for (const surface of ['ticket-types', 'order-limit', 'purchase-form', 'setup', 'publish'] as const) {
      expect(freezeReason('event_locked', surface)).toBe(EVENT_LOCKED_REASON);
      expect(freezeReason('organization_locked', surface)).toBe(ORGANIZATION_LOCKED_REASON);
    }
  });

  it('đã hủy (kể cả khi cũng bị khóa): giữ câu của Story 7.1 theo bề mặt', () => {
    const cancelledAndLocked = event('cancelled', LOCK, true);
    expect(readOnlyReasonOf(cancelledAndLocked, 'ticket-types')).toBe('Sự kiện đã hủy, không sửa được Hạng vé.');
    expect(readOnlyReasonOf(cancelledAndLocked, 'order-limit')).toBe('Sự kiện đã hủy');
    expect(readOnlyReasonOf(cancelledAndLocked, 'purchase-form')).toBe('Sự kiện đã hủy, không sửa được Form mua.');
    expect(freezeReason('cancelled', 'setup')).toBe('Sự kiện đã hủy, không sửa được nữa.');
    expect(freezeReason('cancelled', 'publish')).toBe('Sự kiện đã hủy, không mở bán được.');
  });

  it('bị khóa: mọi bề mặt dùng câu khóa', () => {
    expect(readOnlyReasonOf(event('published', LOCK, false), 'order-limit')).toBe(EVENT_LOCKED_REASON);
    expect(readOnlyReasonOf(event('draft', null, true), 'setup')).toBe(ORGANIZATION_LOCKED_REASON);
  });
});

describe('lỗi của lệnh ghi', () => {
  const error = (code: ErrorCode) => new ApiError(code, 'x', null, 409);

  it('409 EVENT_LOCKED / ORGANIZATION_LOCKED là lỗi khóa; EVENT_CANCELLED cũng làm trang tải lại', () => {
    expect(isLockError(error(ErrorCode.EVENT_LOCKED))).toBe(true);
    expect(isLockError(error(ErrorCode.ORGANIZATION_LOCKED))).toBe(true);
    expect(isLockError(error(ErrorCode.EVENT_CANCELLED))).toBe(false);
    expect(isFrozenError(error(ErrorCode.EVENT_CANCELLED))).toBe(true);
    expect(isFrozenError(error(ErrorCode.EVENT_LOCKED))).toBe(true);
    expect(isFrozenError(error(ErrorCode.ORGANIZATION_LOCKED))).toBe(true);
    expect(isFrozenError(error(ErrorCode.EVENT_STATUS_CONFLICT))).toBe(false);
    expect(isFrozenError(new Error('x'))).toBe(false);
  });
});
