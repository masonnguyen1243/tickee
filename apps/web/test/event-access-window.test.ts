import { describe, expect, it } from 'vitest';

import {
  accessUntilLabel,
  eventAccessPhase,
  graceBannerEndsAt,
  graceBannerTitle,
  isTimeLocked,
  lockedPermissionsOf,
  membershipExpired,
} from '@/lib/organizer/event-access-window';

/* Cửa sổ quyền của người không phải Owner ở web (Story 11.4): pha, banner ân hạn, khóa giờ. */

const DAY = 24 * 60 * 60 * 1000;
const END = '2026-11-20T22:00:00+07:00';
const end = Date.parse(END);
const event = (overrides: Record<string, unknown> = {}) => ({
  status: 'published' as const,
  effectiveEndAt: END,
  endedManuallyAt: null as string | null,
  cancelledAt: null as string | null,
  ...overrides,
});

describe('eventAccessPhase', () => {
  it('open trước mốc kết thúc; ended từ mốc tới hết 30 ngày; closed từ đó', () => {
    expect(eventAccessPhase(event(), end - 1)).toBe('open');
    expect(eventAccessPhase(event(), end)).toBe('ended');
    expect(eventAccessPhase(event(), end + 30 * DAY - 1)).toBe('ended');
    expect(eventAccessPhase(event(), end + 30 * DAY)).toBe('closed');
  });

  it('đã hủy: mốc là lúc hủy nếu sớm hơn; thiếu `cancelledAt` vẫn ít nhất ended; đã bấm "Kết thúc" → ended', () => {
    const cancelledAt = '2026-11-01T10:00:00+07:00';
    expect(eventAccessPhase(event({ status: 'cancelled', cancelledAt }), Date.parse(cancelledAt) + 30 * DAY)).toBe('closed');
    expect(eventAccessPhase(event({ status: 'cancelled' }), end - DAY)).toBe('ended');
    expect(eventAccessPhase(event({ endedManuallyAt: END }), end - 1000)).toBe('ended');
  });

  it('quyền khóa theo pha', () => {
    expect(lockedPermissionsOf('open')).toEqual([]);
    expect([...lockedPermissionsOf('ended')].sort()).toEqual(['checkers.manage', 'checkin.lookup', 'checkin.scan']);
    expect(lockedPermissionsOf('closed')).toHaveLength(7);
  });
});

describe('banner ân hạn', () => {
  const grace = new Date(end + 30 * DAY).toISOString();
  const membership = { accessEndsAt: new Date(end).toISOString(), graceEndsAt: grace, ended: true };

  it('chỉ hiện khi đã qua mốc kết thúc và còn ân hạn; Owner (không membership) hay api cũ (null) không hiện', () => {
    expect(graceBannerEndsAt(membership, end + DAY)).toBe(grace);
    expect(graceBannerEndsAt({ ...membership, ended: false }, end - DAY)).toBeNull();
    expect(graceBannerEndsAt({ ...membership, ended: false }, end + DAY)).toBe(grace);
    expect(graceBannerEndsAt(membership, end + 31 * DAY)).toBeNull();
    expect(graceBannerEndsAt(null, end + DAY)).toBeNull();
    expect(graceBannerEndsAt({ accessEndsAt: null, graceEndsAt: null, ended: true }, end + DAY)).toBeNull();
  });

  it('câu theo giờ Việt Nam', () => {
    expect(graceBannerTitle('2026-12-20T22:00:00+07:00')).toBe(
      'Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới Chủ nhật, 20/12/2026 · 22:00.',
    );
    expect(accessUntilLabel('2026-12-20T22:00:00+07:00')).toBe('Còn quyền tới 20/12/2026');
    expect(accessUntilLabel(null)).toBeNull();
  });
});

describe('isTimeLocked', () => {
  it('chỉ người không phải Owner, sau giờ kết thúc thực tế hoặc đã bấm "Kết thúc"', () => {
    expect(isTimeLocked(event(), false, end - 1)).toBe(false);
    expect(isTimeLocked(event(), false, end)).toBe(true);
    expect(isTimeLocked(event({ endedManuallyAt: END }), false, end - DAY)).toBe(true);
    expect(isTimeLocked(event(), true, end + DAY)).toBe(false);
  });
});

describe('membershipExpired', () => {
  const accessEndsAt = new Date(end).toISOString();
  it('mọi quyền đã tới mốc hết của nó: chỉ Soát vé hết ở mốc kết thúc, quyền khác sau 30 ngày', () => {
    const scanner = { permissions: ['checkin.scan', 'checkin.lookup'] as const, accessEndsAt };
    expect(membershipExpired({ ...scanner, permissions: [...scanner.permissions] }, end - 1)).toBe(false);
    expect(membershipExpired({ ...scanner, permissions: [...scanner.permissions] }, end)).toBe(true);
    const mixed = { permissions: ['orders.view' as const, 'checkin.scan' as const], accessEndsAt };
    expect(membershipExpired(mixed, end + DAY)).toBe(false);
    expect(membershipExpired(mixed, end + 30 * DAY)).toBe(true);
    expect(membershipExpired({ permissions: ['orders.view'], accessEndsAt: null }, end + 40 * DAY)).toBe(false);
    expect(membershipExpired(undefined)).toBe(false);
  });
});
