import type { MyTicketsView } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { myTicketQueryKey, myTicketsQueryKey } from '@/lib/tickets/api';
import { dateTileOf, defaultTabOf, formatEventSpan, groupByEvent, isEventLive, isMyTicketsTab } from '@/lib/tickets/group';
import { myTicketsLivePath, myTicketsPollInterval, orderCodesOf } from '@/lib/tickets/live';

/*
 * "Vé của tôi" tự cập nhật (Story 3.9): khóa của tập mã Đơn trong đường SSE (stream mở lại khi tập đổi) và chu kỳ
 * polling khi chưa có SSE. Gom Vé theo Sự kiện rồi Đơn, dòng giờ gọn, chip "Đang diễn ra", ô lịch (ngày mua) và tab mặc
 * định (spec Vé của tôi: thẻ theo Sự kiện, ô lịch là ngày mua). Màn hình được kiểm bằng Playwright
 * (`e2e/my-tickets.spec.ts`).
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

describe('groupByEvent', () => {
  const t = (id: string, eventId: string, orderCode: string, seq: number) => ({ id, eventId, orderCode, seq });
  const shape = (groups: ReturnType<typeof groupByEvent<ReturnType<typeof t>>>) =>
    groups.map((g) => [g.eventId, g.orders.map((o) => [o.orderCode, o.tickets.map((x) => x.id)])]);

  it('một thẻ mỗi Sự kiện, khối Đơn bên trong; thẻ và khối theo thứ tự xuất hiện trong danh sách API; Vé theo seq', () => {
    // 5 Vé ở 4 Đơn của Sự kiện E1; danh sách API xen một Vé của Sự kiện E2 giữa các Vé của E1: E2 là thẻ thứ hai, các
    // Vé sau của E1 vẫn vào thẻ E1.
    const groups = groupByEvent([
      t('a', 'E1', 'TK2TFD2YYJ', 1),
      t('b', 'E1', 'TKGWBSS6PX', 2),
      t('x', 'E2', 'TK9WX4CD7E', 1),
      t('c', 'E1', 'TKGWBSS6PX', 1),
      t('d', 'E1', 'TKJTMAEK6Y', 1),
      t('e', 'E1', 'TKNEZ82FBB', 1),
    ]);
    expect(shape(groups)).toEqual([
      [
        'E1',
        [
          ['TK2TFD2YYJ', ['a']],
          ['TKGWBSS6PX', ['c', 'b']],
          ['TKJTMAEK6Y', ['d']],
          ['TKNEZ82FBB', ['e']],
        ],
      ],
      ['E2', [['TK9WX4CD7E', ['x']]]],
    ]);
  });

  it('một Đơn: một thẻ, một khối; hai Sự kiện giữ thứ tự API (lịch sử giờ giảm dần cũng vậy)', () => {
    expect(shape(groupByEvent([t('a', 'E1', 'TK1', 1), t('b', 'E1', 'TK1', 2)]))).toEqual([['E1', [['TK1', ['a', 'b']]]]]);
    expect(shape(groupByEvent([t('a', 'E2', 'TK2', 1), t('b', 'E1', 'TK1', 1)]))).toEqual([
      ['E2', [['TK2', ['a']]]],
      ['E1', [['TK1', ['b']]]],
    ]);
  });

  it('danh sách rỗng → không thẻ nào; không đổi mảng đầu vào', () => {
    expect(groupByEvent([])).toEqual([]);
    const input = [t('a', 'E1', 'TK1', 2), t('b', 'E1', 'TK1', 1)];
    const snapshot = structuredClone(input);
    groupByEvent(input);
    expect(input).toEqual(snapshot);
  });
});

describe('formatEventSpan', () => {
  it('khác ngày cùng năm: "HH:mm dd/MM → HH:mm dd/MM/yyyy", không có thứ', () => {
    expect(formatEventSpan('2026-11-25T09:48:00+07:00', '2026-12-02T09:48:00+07:00')).toBe('09:48 25/11 → 09:48 02/12/2026');
  });

  it('cùng ngày: "HH:mm – HH:mm dd/MM/yyyy"', () => {
    expect(formatEventSpan('2099-11-15T07:00:00+07:00', '2099-11-15T11:30:00+07:00')).toBe('07:00 – 11:30 15/11/2099');
  });

  it('khác năm: ghi năm cả hai đầu', () => {
    expect(formatEventSpan('2026-12-31T20:00:00+07:00', '2027-01-01T02:00:00+07:00')).toBe(
      '20:00 31/12/2026 → 02:00 01/01/2027',
    );
  });

  it('ngày theo giờ Việt Nam, không theo UTC', () => {
    // Cùng ngày UTC (30/11) nhưng 23:00 → 01:00 giờ Việt Nam là hai ngày.
    expect(formatEventSpan('2026-11-30T16:00:00Z', '2026-11-30T18:00:00Z')).toBe('23:00 30/11 → 01:00 01/12/2026');
    // Khác ngày UTC (29/11 → 30/11) nhưng cùng ngày 30/11 giờ Việt Nam.
    expect(formatEventSpan('2026-11-29T17:30:00Z', '2026-11-30T10:00:00Z')).toBe('00:30 – 17:00 30/11/2026');
    // Giao thừa giờ Việt Nam: 31/12 17:00Z đã là năm sau.
    expect(formatEventSpan('2026-12-31T13:00:00Z', '2026-12-31T17:30:00Z')).toBe('20:00 31/12/2026 → 00:30 01/01/2027');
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
  it('ngày, "Th <tháng>", năm theo giờ Việt Nam (ô lịch ngày mua: 12:23 30/11/2026 → 30, Th 11, 2026)', () => {
    expect(dateTileOf('2026-11-30T05:23:00.000Z')).toEqual({ day: '30', month: 'Th 11', year: '2026' });
    expect(dateTileOf('2026-11-25T09:48:00+07:00')).toEqual({ day: '25', month: 'Th 11', year: '2026' });
    expect(dateTileOf('2027-01-05T08:00:00+07:00')).toEqual({ day: '05', month: 'Th 1', year: '2027' });
  });

  it('qua nửa đêm giờ Việt Nam: 17:30Z ngày 29/11 là 30/11, ngày 30/11 là 01/12; 31/12 17:00Z là năm sau', () => {
    expect(dateTileOf('2026-11-29T17:30:00.000Z')).toEqual({ day: '30', month: 'Th 11', year: '2026' });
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
