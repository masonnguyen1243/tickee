import { describe, expect, it } from 'vitest';

import { eventCardDate } from '@/lib/event/card-date';

describe('eventCardDate', () => {
  it('khác ngày cùng năm: mốc đầu bỏ năm, mốc cuối đủ năm', () => {
    expect(eventCardDate('2026-12-14T08:20:00+07:00', '2026-12-31T08:20:00+07:00')).toEqual({
      start: 'T2 14/12 08:20',
      end: 'T5 31/12/2026 08:20',
    });
  });

  it('cùng ngày: một cụm, chỉ thêm giờ kết thúc', () => {
    expect(eventCardDate('2026-12-13T07:00:00+07:00', '2026-12-13T17:00:00+07:00')).toEqual({
      start: 'CN 13/12/2026 07:00 – 17:00',
      end: null,
    });
  });

  it('khác năm: cả hai mốc có năm', () => {
    expect(eventCardDate('2026-12-31T20:00:00+07:00', '2027-01-01T02:00:00+07:00')).toEqual({
      start: 'T5 31/12/2026 20:00',
      end: 'T6 01/01/2027 02:00',
    });
  });

  it('theo giờ Việt Nam, không theo UTC', () => {
    // 17:30Z ngày 13 = 00:30 ngày 14 ở Việt Nam.
    expect(eventCardDate('2026-12-13T17:30:00Z', '2026-12-13T20:00:00Z').start).toBe('T2 14/12/2026 00:30 – 03:00');
  });
});
