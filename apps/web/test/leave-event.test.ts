import type { EventMembership } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { preselectedLeaveEvent } from '@/components/tickee/leave-event-dialog';
import { clearLeftEvents, markEventLeft, unmarkEventLeft, wasEventLeft } from '@/lib/organizer/left-events';

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const A = '019a3b2c-0a01-7abc-8def-0123456789ab';
const B = '019a3b2c-0a02-7abc-8def-0123456789ab';

const assigned = (eventId: string): EventMembership => ({
  eventId,
  eventName: 'Giải cờ nhanh',
  status: 'published',
  ended: false,
  startsAt: '2099-11-16T12:00:00.000Z',
  organizationId: ORG,
  organizationName: 'CLB Cờ Vua Quận 3',
  accessEndsAt: null,
  graceEndsAt: null,
  permissions: ['orders.view'],
});

describe('Rời Sự kiện (Story 10.5-b)', () => {
  it('Dialog chọn sẵn: Sự kiện duy nhất; nhiều Sự kiện thì Sự kiện đang mở trên trang (dashboard hoặc Màn quét), không thì chưa chọn', () => {
    expect(preselectedLeaveEvent([assigned(A)], '/btc')).toBe(A);
    expect(preselectedLeaveEvent([assigned(A), assigned(B)], '/btc')).toBeNull();
    expect(preselectedLeaveEvent([assigned(A), assigned(B)], `/btc/${ORG}/su-kien/${B}`)).toBe(B);
    expect(preselectedLeaveEvent([assigned(A), assigned(B)], `/btc/${ORG}/su-kien/${B.toUpperCase()}/thiet-lap`)).toBe(B);
    expect(preselectedLeaveEvent([assigned(A), assigned(B)], `/events/${A}`)).toBe(A);
    // Id của BTC nằm trong đường dẫn không bị nhầm thành Sự kiện.
    expect(preselectedLeaveEvent([assigned(A), assigned(B)], `/btc/${ORG}`)).toBeNull();
    expect(preselectedLeaveEvent([], '/btc')).toBeNull();
  });

  it('dấu tự rời: không phân biệt hoa thường, gỡ được (lệnh rời lỗi, hoặc Owner khôi phục)', () => {
    expect(wasEventLeft(A)).toBe(false);
    markEventLeft(A.toUpperCase());
    expect(wasEventLeft(A)).toBe(true);
    expect(wasEventLeft(B)).toBe(false);
    unmarkEventLeft(A);
    expect(wasEventLeft(A.toUpperCase())).toBe(false);
  });

  it('đăng xuất gỡ mọi dấu tự rời: tài khoản kế tiếp trong cùng tab bị thu hồi thật vẫn thấy Dialog', () => {
    markEventLeft(A);
    markEventLeft(B);
    clearLeftEvents();
    expect(wasEventLeft(A)).toBe(false);
    expect(wasEventLeft(B)).toBe(false);
  });
});
