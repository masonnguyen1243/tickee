import { describe, expect, it } from 'vitest';

import { calendarDaysBetween, eventCountdown } from '@/lib/event/countdown';

const at = (iso: string) => new Date(iso).getTime();
const event = (startsAt: string, effectiveEndAt: string) => ({ startsAt, effectiveEndAt });

describe('eventCountdown', () => {
  const now = at('2026-12-14T08:00:00+07:00');

  it('cùng ngày lịch giờ Việt Nam, chưa bắt đầu → "Hôm nay"', () => {
    expect(eventCountdown(event('2026-12-14T23:30:00+07:00', '2026-12-15T05:30:00+07:00'), now)).toBe('Hôm nay');
  });

  it('hôm sau theo giờ Việt Nam (dù chưa đủ 24 giờ) → "Ngày mai"', () => {
    const late = at('2026-12-14T23:00:00+07:00');
    expect(eventCountdown(event('2026-12-15T07:00:00+07:00', '2026-12-15T23:59:59+07:00'), late)).toBe('Ngày mai');
  });

  it('xa hơn → "Còn N ngày"', () => {
    expect(eventCountdown(event('2026-12-26T19:00:00+07:00', '2026-12-27T01:00:00+07:00'), now)).toBe('Còn 12 ngày');
  });

  it('đã bắt đầu, chưa qua mốc kết thúc → "Đang diễn ra"', () => {
    expect(eventCountdown(event('2026-12-14T07:00:00+07:00', '2026-12-14T23:59:59+07:00'), now)).toBe('Đang diễn ra');
  });

  it('đã qua mốc kết thúc → null', () => {
    expect(eventCountdown(event('2026-12-10T07:00:00+07:00', '2026-12-10T23:59:59+07:00'), now)).toBeNull();
  });

  it('đếm theo ngày lịch giờ Việt Nam, không theo UTC', () => {
    // 23:30 ngày 14 (VN) = 16:30Z ngày 14; 00:30 ngày 15 (VN) = 17:30Z ngày 14 → khác ngày ở VN.
    expect(calendarDaysBetween(new Date('2026-12-14T16:30:00Z'), new Date('2026-12-14T17:30:00Z'))).toBe(1);
  });
});
