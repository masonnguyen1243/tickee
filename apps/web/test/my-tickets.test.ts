import type { MyTicketsView } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { myTicketQueryKey, myTicketsQueryKey } from '@/lib/tickets/api';
import { dateTileOf, defaultTabOf, groupByOrder, isEventLive, isMyTicketsTab } from '@/lib/tickets/group';
import { myTicketsLivePath, myTicketsPollInterval, orderCodesOf } from '@/lib/tickets/live';

/*
 * "Vé của tôi" tự cập nhật (Story 3.9): khóa của tập mã Đơn trong đường SSE (stream mở lại khi tập đổi) và chu kỳ
 * polling khi chưa có SSE. Gom Vé theo Đơn, chip "Đang diễn ra", ô lịch và tab mặc định (spec Vé của tôi: ngày mua và
 * giao diện). Màn hình được kiểm bằng Playwright (`e2e/my-tickets.spec.ts`).
 */

const ticket = (orderCode: string) => ({ orderCode });
const pending = (code: string, buyerStatus = 'awaiting_payment') => ({ code, buyerStatus });

type View = Pick<MyTicketsView, 'active' | 'pending'>;
const view = (active: string[], waiting: [string, string?][] = []) =>
  ({ active: active.map(ticket), pending: waiting.map(([code, status]) => pending(code, status)) }) as unknown as View;

describe('query key', () => {
  it('[domain, kind, …ids]', () => {
    expect(myTicketsQueryKey).toEqual(['tickets', 'mine']);
    expect(myTicketQueryKey('abc')).toEqual(['tickets', 'detail', 'abc']);
  });
});

describe('myTicketsLivePath', () => {
  it('chưa có dữ liệu → đường gốc /me/tickets/live', () => {
    expect(myTicketsLivePath(undefined)).toBe('/me/tickets/live');
  });

  it('khóa chỉ phụ thuộc tập mã Đơn (không trùng, không thứ tự)', () => {
    const a = myTicketsLivePath(view(['TK11111111', 'TK11111111', 'TK22222222'], [['TK33333333']]));
    const b = myTicketsLivePath(view(['TK22222222'], [['TK33333333'], ['TK11111111', 'under_review']]));
    expect(a).toMatch(/^\/me\/tickets\/live\?orders=[0-9a-f]{8}$/);
    expect(b).toBe(a);
    expect(orderCodesOf(view(['TK22222222', 'TK11111111'], [['TK11111111']]))).toEqual(['TK11111111', 'TK22222222']);
  });

  it('Đơn chờ được trả (mã chuyển từ pending sang active) → khóa không đổi; Đơn mới hiện ra → khóa đổi', () => {
    const before = myTicketsLivePath(view(['TK11111111'], [['TK22222222']]));
    expect(myTicketsLivePath(view(['TK11111111', 'TK22222222']))).toBe(before);
    expect(myTicketsLivePath(view(['TK11111111'], [['TK22222222'], ['TK44444444']]))).not.toBe(before);
    expect(myTicketsLivePath(view([], []))).not.toBe(before);
  });
});

describe('myTicketsPollInterval', () => {
  it('2 giây khi có Đơn chờ tiền (awaiting_payment/confirming); không thì không polling', () => {
    expect(myTicketsPollInterval(undefined)).toBe(false);
    expect(myTicketsPollInterval(view([], []))).toBe(false);
    expect(myTicketsPollInterval(view([], [['TK1', 'under_review'], ['TK2', 'expired']]))).toBe(false);
    expect(myTicketsPollInterval(view([], [['TK1', 'under_review'], ['TK2', 'awaiting_payment']]))).toBe(2_000);
    expect(myTicketsPollInterval(view([], [['TK1', 'confirming']]))).toBe(2_000);
  });
});

describe('groupByOrder', () => {
  const t = (id: string, orderCode: string, seq: number) => ({ id, orderCode, seq });

  it('một thẻ mỗi Đơn, theo thứ tự Vé đầu tiên của Đơn trong danh sách API; Vé trong thẻ theo seq', () => {
    const groups = groupByOrder([
      t('a', 'TK22222222', 2),
      t('b', 'TK11111111', 1),
      t('c', 'TK22222222', 1),
      t('d', 'TK33333333', 1),
      t('e', 'TK11111111', 2),
    ]);
    expect(groups.map((g) => [g.orderCode, g.tickets.map((x) => x.id)])).toEqual([
      ['TK22222222', ['c', 'a']],
      ['TK11111111', ['b', 'e']],
      ['TK33333333', ['d']],
    ]);
  });

  it('danh sách rỗng → không thẻ nào; không đổi mảng đầu vào', () => {
    expect(groupByOrder([])).toEqual([]);
    const input = [t('a', 'TK1', 2), t('b', 'TK1', 1)];
    groupByOrder(input);
    expect(input.map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('isEventLive', () => {
  const START = '2026-11-25T09:48:00+07:00';
  const END = '2026-12-02T09:48:00+07:00';

  it('Sự kiện nhiều ngày, serverNow ở giữa → đang diễn ra; trước giờ bắt đầu, sau giờ kết thúc → không', () => {
    expect(isEventLive(START, END, '2026-11-30T05:30:00.000Z')).toBe(true);
    expect(isEventLive(START, END, '2026-11-25T02:47:59.999Z')).toBe(false);
    expect(isEventLive(START, END, '2026-12-03T00:00:00.000Z')).toBe(false);
  });

  it('ranh giới: đúng giờ bắt đầu là đang diễn ra, đúng giờ kết thúc là đã hết (so mốc, không so chuỗi)', () => {
    expect(isEventLive(START, END, '2026-11-25T02:48:00.000Z')).toBe(true);
    expect(isEventLive(START, END, '2026-12-02T02:48:00.000Z')).toBe(false);
    expect(isEventLive(START, END, '2026-12-02T02:47:59.999Z')).toBe(true);
  });
});

describe('dateTileOf', () => {
  it('ngày, "Th <tháng>", năm theo giờ Việt Nam', () => {
    expect(dateTileOf('2026-11-25T09:48:00+07:00')).toEqual({ day: '25', month: 'Th 11', year: '2026' });
    expect(dateTileOf('2027-01-05T08:00:00+07:00')).toEqual({ day: '05', month: 'Th 1', year: '2027' });
  });

  it('qua nửa đêm giờ Việt Nam: 17:30Z ngày 30/11 là 01/12; 31/12 17:00Z là năm sau', () => {
    expect(dateTileOf('2026-11-30T17:30:00Z')).toEqual({ day: '01', month: 'Th 12', year: '2026' });
    expect(dateTileOf('2026-11-30T16:59:59Z')).toEqual({ day: '30', month: 'Th 11', year: '2026' });
    expect(dateTileOf('2026-12-31T17:00:00Z')).toEqual({ day: '01', month: 'Th 1', year: '2027' });
  });
});

describe('tab của Vé của tôi', () => {
  const tabView = (active: number, pending: number, history: number) =>
    ({
      active: Array.from({ length: active }),
      pending: Array.from({ length: pending }),
      history: Array.from({ length: history }),
    }) as unknown as MyTicketsView;

  it('chỉ có lịch sử → "Đã kết thúc"; có Vé còn hiệu lực hoặc Đơn đang chờ → "Sắp diễn ra"', () => {
    expect(defaultTabOf(tabView(0, 0, 2))).toBe('ended');
    expect(defaultTabOf(tabView(1, 0, 2))).toBe('upcoming');
    expect(defaultTabOf(tabView(0, 1, 2))).toBe('upcoming');
    expect(defaultTabOf(tabView(0, 0, 0))).toBe('upcoming');
  });

  it('?tab chỉ nhận upcoming | ended', () => {
    expect(isMyTicketsTab('upcoming')).toBe(true);
    expect(isMyTicketsTab('ended')).toBe(true);
    for (const value of ['history', 'Ended', '', null, undefined]) expect(isMyTicketsTab(value)).toBe(false);
  });
});
