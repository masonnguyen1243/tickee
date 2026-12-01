import { describe, expect, it } from 'vitest';

import {
  checkinRateLabel,
  compactVnd,
  dashboardChange,
  dashboardRangeFromParams,
  dayLabel,
  dayTickIndexes,
  dayTooltip,
  niceCeiling,
  NO_ORG_ORDERS_FILTER,
  orgOrdersFilterFromParams,
  orgOrdersQuery,
} from '@/lib/reporting/dashboard';

const params = (query: string) => new URLSearchParams(query);
const EVENT = '019a3b2c-5678-7abc-8def-0123456789ab';

describe('dashboard thống kê của BTC', () => {
  it('khoảng thời gian trên URL: 7, 30, 90; thiếu hoặc lạ → 30', () => {
    expect(dashboardRangeFromParams(params('ngay=7'))).toBe(7);
    expect(dashboardRangeFromParams(params('ngay=90'))).toBe(90);
    expect(dashboardRangeFromParams(params(''))).toBe(30);
    expect(dashboardRangeFromParams(params('ngay=14'))).toBe(30);
    expect(dashboardRangeFromParams(params('ngay=abc'))).toBe(30);
  });

  it('so với kỳ trước: phần trăm có dấu, "Mới" khi kỳ trước bằng 0, không có gì khi cả hai bằng 0', () => {
    expect(dashboardChange(150, 100)).toEqual({ label: '+50%', direction: 'up' });
    expect(dashboardChange(60, 100)).toEqual({ label: '−40%', direction: 'down' });
    expect(dashboardChange(100, 100)).toEqual({ label: '0%', direction: 'flat' });
    expect(dashboardChange(5, 0)).toEqual({ label: 'Mới', direction: 'up' });
    expect(dashboardChange(0, 0)).toBeNull();
    expect(dashboardChange(0, 100)).toEqual({ label: '−100%', direction: 'down' });
  });

  it('tỉ lệ check-in: làm tròn phần trăm, chưa có Vé → "—"', () => {
    expect(checkinRateLabel(1, 3)).toBe('33%');
    expect(checkinRateLabel(3, 3)).toBe('100%');
    expect(checkinRateLabel(0, 0)).toBe('—');
  });

  it('tiền rút gọn cho trục', () => {
    expect(compactVnd(900)).toBe('900đ');
    expect(compactVnd(250_000)).toBe('250k');
    expect(compactVnd(1_500_000)).toBe('1,5 tr');
    expect(compactVnd(20_000_000)).toBe('20 tr');
    expect(compactVnd(1_200_000_000)).toBe('1,2 tỷ');
  });

  it('đỉnh trục là số đẹp không nhỏ hơn giá trị lớn nhất', () => {
    expect(niceCeiling(0)).toBe(0);
    expect(niceCeiling(1)).toBe(1);
    expect(niceCeiling(1_200_000)).toBe(2_000_000);
    expect(niceCeiling(2_300_000)).toBe(2_500_000);
    expect(niceCeiling(4_100_000)).toBe(5_000_000);
    expect(niceCeiling(7_000_000)).toBe(10_000_000);
    expect(niceCeiling(10_000_000)).toBe(10_000_000);
  });

  it('nhãn ngày và dòng chi tiết của một ngày', () => {
    expect(dayLabel('2026-11-05')).toBe('05/11');
    expect(dayTooltip({ date: '2026-11-05', revenue: 1_200_000, paidOrders: 3, ticketsSold: 5 })).toBe(
      '05/11 · 1.200.000đ · 3 Đơn · 5 Vé',
    );
  });

  it('nhãn trục ngày: đủ khi ít ngày, khoảng 6 nhãn cách đều khi nhiều, luôn có ngày đầu và ngày cuối', () => {
    expect(dayTickIndexes(5)).toEqual([0, 1, 2, 3, 4]);
    const ticks = dayTickIndexes(30);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)).toBe(29);
    expect(ticks).toHaveLength(6);
    expect(dayTickIndexes(90).at(-1)).toBe(89);
  });
});

describe('bộ lọc của mục "Đơn hàng" trên URL', () => {
  it('đọc chip, Sự kiện và ô tìm; giá trị lạ bị bỏ qua', () => {
    expect(orgOrdersFilterFromParams(params(''))).toEqual(NO_ORG_ORDERS_FILTER);
    expect(
      orgOrdersFilterFromParams(params(`trangThai=da-thanh-toan&suKien=${EVENT.toUpperCase()}&tim=0912345678`)),
    ).toEqual({ status: 'paid', eventId: EVENT, search: '0912345678' });
    expect(orgOrdersFilterFromParams(params('trangThai=khong-co&suKien=abc&tim=nguyen'))).toEqual(NO_ORG_ORDERS_FILTER);
    // Cùng bộ chip với tab Đơn của Sự kiện (01/12/2026): có "Cần xử lý" và "Hết hạn".
    expect(orgOrdersFilterFromParams(params('trangThai=can-xu-ly')).status).toBe('needs_action');
    expect(orgOrdersFilterFromParams(params('trangThai=het-han')).status).toBe('expired');
  });

  it('ghi lại lên URL đúng thứ tự, bỏ phần không lọc', () => {
    expect(orgOrdersQuery()).toBe('');
    expect(orgOrdersQuery({ status: 'pending', eventId: null, search: null })).toBe('trangThai=cho-thanh-toan');
    expect(orgOrdersQuery({ status: 'refunded', eventId: EVENT, search: 'a@b.vn' })).toBe(
      `trangThai=da-hoan-tay&suKien=${EVENT}&tim=a%40b.vn`,
    );
    expect(orgOrdersQuery({ status: null, eventId: EVENT, search: null }, { page: 2, pageSize: 10 })).toBe(
      `suKien=${EVENT}&trang=2&moiTrang=10`,
    );
    expect(orgOrdersQuery(NO_ORG_ORDERS_FILTER, { page: 1, pageSize: 20 })).toBe('');
  });
});
