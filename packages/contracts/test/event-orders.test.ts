import { describe, expect, it } from 'vitest';
import {
  csvBuyerPhone,
  decodeEventOrderCursor,
  displayBuyerPhone,
  encodeEventOrderCursor,
  EVENT_ORDERS_CSV_FALLBACK_FILENAME,
  EVENT_ORDERS_PAGE_LIMIT,
  EVENT_ORDERS_PAGE_LIMIT_MAX,
  EVENT_ORDERS_PAGE_MAX,
  EVENT_ORDERS_SEARCH_MAX,
  EventOrderDetail,
  EventOrderExportQuery,
  EventOrderHistoryEntry,
  eventOrderItemsText,
  EventOrderListQuery,
  EventOrderPage,
  EventOrderRow,
  eventOrderApiPath,
  eventOrdersApiPath,
  eventOrdersCsvFilename,
  eventOrdersExportApiPath,
  parseOrderSearch,
} from '../src/event-orders.js';

/*
 * Story 6.1: tab Đơn — phân loại ô tìm, cursor keyset (CSV, hoàn tiền), query theo số trang, schema response và đường API. Story 6.3: query và đường
 * xuất CSV, tên file, SĐT và chuỗi Vé của CSV.
 */

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';

describe('parseOrderSearch', () => {
  it('mã Đơn: trim rồi viết hoa, khớp ORDER_CODE_PATTERN', () => {
    expect(parseOrderSearch('tk1234abcd')).toEqual({ kind: 'code', code: 'TK1234ABCD' });
    expect(parseOrderSearch('  TK8F3Q2AXM ')).toEqual({ kind: 'code', code: 'TK8F3Q2AXM' });
  });

  it('email: chữ thường; SĐT: E.164 (cùng luật tra tay)', () => {
    expect(parseOrderSearch('Minh@X.vn')).toEqual({ kind: 'email', email: 'minh@x.vn' });
    expect(parseOrderSearch(' minh@gmail.com ')).toEqual({ kind: 'email', email: 'minh@gmail.com' });
    for (const phone of ['0912 345 678', '0912345678', '0912.345.678', '+84 912 345 678']) {
      expect(parseOrderSearch(phone), phone).toEqual({ kind: 'phone', phone: '+84912345678' });
    }
  });

  it('không nhận ra → null: không khớp một phần, không theo tên', () => {
    for (const raw of [
      '',
      '   ',
      '0912',
      '091234567',
      'minh@',
      '@x.vn',
      'TK1234',
      'TK1234ABCDE',
      // Chữ ngoài bảng Crockford (I, L, O, U).
      'TK1234ABCI',
      'Nguyễn Văn Minh',
      `${'a'.repeat(EVENT_ORDERS_SEARCH_MAX)}@x.vn`,
    ]) {
      expect(parseOrderSearch(raw), raw).toBeNull();
    }
  });
});

describe('cursor', () => {
  const value = { createdAt: '2026-11-26T03:04:05.123456Z', code: 'TK8F3Q2AXM' };

  it('mã hóa base64url mờ (không đệm, không id nội bộ), giải mã lại đúng', () => {
    const cursor = encodeEventOrderCursor(value);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(cursor).not.toContain('TK8F3Q2AXM');
    expect(decodeEventOrderCursor(cursor)).toEqual(value);
  });

  it('hỏng → null: không phải base64url, thiếu micro giây, ngày không có thật, mã lạ, thừa phần', () => {
    const encode = (text: string) => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (const cursor of [
      'abc',
      '',
      '!!!',
      'a'.repeat(300),
      encode('2026-11-26T03:04:05.123Z|TK8F3Q2AXM'),
      encode('2026-02-30T03:04:05.123456Z|TK8F3Q2AXM'),
      // Năm 0: `Date` của JS nhận, Postgres từ chối (500 thay vì 400).
      encode('0000-01-01T00:00:00.000000Z|TK8F3Q2AXM'),
      encode('2026-11-26T25:04:05.123456Z|TK8F3Q2AXM'),
      encode('2026-11-26T03:04:05.123456Z|TK123'),
      encode('2026-11-26T03:04:05.123456Z|TK8F3Q2AXM|x'),
      encode('2026-11-26T03:04:05.123456+07:00|TK8F3Q2AXM'),
    ]) {
      expect(decodeEventOrderCursor(cursor), cursor).toBeNull();
    }
  });
});

describe('EventOrderListQuery', () => {
  it('mặc định trang 1, limit 20; nhận status (kể cả expired), q (đã chuẩn hóa), page và limit dạng chuỗi', () => {
    expect(EVENT_ORDERS_PAGE_LIMIT).toBe(20);
    expect(EventOrderListQuery.parse({})).toEqual({ page: 1, limit: EVENT_ORDERS_PAGE_LIMIT });
    expect(EventOrderListQuery.parse({ status: 'needs_action', q: '0912 345 678', page: '3', limit: '50' })).toEqual({
      status: 'needs_action',
      q: { kind: 'phone', phone: '+84912345678' },
      page: 3,
      limit: 50,
    });
    expect(EventOrderListQuery.parse({ status: 'expired' }).status).toBe('expired');
    // `cursor` không còn thuộc query danh sách: bị bỏ qua như khóa lạ.
    expect(EventOrderListQuery.parse({ cursor: 'abc' })).toEqual({ page: 1, limit: EVENT_ORDERS_PAGE_LIMIT });
  });

  it('từ chối: status lạ, q không nhận ra, page ngoài 1–10.000, limit ngoài 1–100, tham số lặp', () => {
    for (const query of [
      { status: 'review' },
      { status: 'abc' },
      { q: '0912' },
      { q: 'minh@' },
      { q: '' },
      { page: '0' },
      { page: '-1' },
      { page: '1.5' },
      { page: 'abc' },
      { page: String(EVENT_ORDERS_PAGE_MAX + 1) },
      { limit: '0' },
      { limit: String(EVENT_ORDERS_PAGE_LIMIT_MAX + 1) },
      { limit: '1.5' },
      { limit: 'abc' },
      { q: ['0912345678', 'minh@x.vn'] },
    ]) {
      expect(EventOrderListQuery.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
    expect(EventOrderListQuery.parse({ limit: String(EVENT_ORDERS_PAGE_LIMIT_MAX) }).limit).toBe(EVENT_ORDERS_PAGE_LIMIT_MAX);
    expect(EventOrderListQuery.parse({ page: String(EVENT_ORDERS_PAGE_MAX) }).page).toBe(EVENT_ORDERS_PAGE_MAX);
  });
});

const row = (patch: Record<string, unknown> = {}) => ({
  code: 'TK8F3Q2AXM',
  buyerName: 'Nguyễn Văn Minh',
  buyerEmail: 'minh@x.vn',
  buyerPhone: '+84912345678',
  items: [
    { ticketTypeName: 'VIP', quantity: 2 },
    { ticketTypeName: 'Thường', quantity: 1 },
  ],
  totalAmount: 300_000,
  paidAmount: 250_000,
  status: 'paid',
  createdAt: '2026-11-26T03:04:05.123Z',
  paidAt: '2026-11-26T03:10:00.000Z',
  review: null,
  ...patch,
});

describe('schema response', () => {
  it('dòng: đủ trường, không id nội bộ', () => {
    expect(Object.keys(EventOrderRow.shape).sort()).toEqual(
      [
        'buyerEmail',
        'buyerName',
        'buyerPhone',
        'code',
        'createdAt',
        'items',
        'paidAmount',
        'paidAt',
        'review',
        'status',
        'totalAmount',
      ].sort(),
    );
    const counts = { all: 1, paid: 1, pending: 0, needs_action: 0, expired: 0, cancelled: 0, refunded: 0 };
    expect(EventOrderPage.parse({ orders: [row()], total: 1, counts }).orders).toHaveLength(1);
    // Thiếu tổng hay số của một chip → không nhận.
    expect(EventOrderPage.safeParse({ orders: [row()], counts }).success).toBe(false);
    const { expired: _expired, ...countsWithoutExpired } = counts;
    expect(EventOrderPage.safeParse({ orders: [row()], total: 1, counts: countsWithoutExpired }).success).toBe(false);
    expect(EventOrderRow.safeParse(row({ code: 'TK123' })).success).toBe(false);
    expect(EventOrderRow.safeParse(row({ review: { type: 'duplicate_payment', receivedAmount: 300_000 } })).success).toBe(true);
  });

  it('chi tiết: Vé không có QR, token hay id; lịch sử theo loại', () => {
    const detail = EventOrderDetail.parse({
      ...row(),
      buyerGender: 'female',
      buyerAge: 27,
      paidSource: 'manual',
      cancelReason: null,
      answers: [{ label: 'Size áo', answer: 'L' }],
      tickets: [
        {
          seq: 1,
          orderTicketCount: 3,
          ticketTypeName: 'VIP',
          holderName: 'Nguyễn Văn Minh',
          status: 'valid',
          cancelReason: null,
          checkedInAt: null,
        },
      ],
      history: [
        { kind: 'created', at: '2026-11-26T03:04:05.123Z' },
        { kind: 'review_opened', at: '2026-11-26T03:05:00.000Z', reviewType: 'amount_mismatch' },
        { kind: 'paid', at: '2026-11-26T03:10:00.000Z', paidSource: 'manual' },
      ],
    });
    expect(Object.keys(detail.tickets[0]!).sort()).toEqual(
      ['cancelReason', 'checkedInAt', 'holderName', 'orderTicketCount', 'seq', 'status', 'ticketTypeName'].sort(),
    );
    expect(detail).toMatchObject({ buyerGender: 'female', buyerAge: 27 });
    // Đơn cũ chưa có giới tính, tuổi: `null`; thiếu hẳn → không nhận. Dòng danh sách không mang hai trường này.
    const { buyerGender: _gender, buyerAge: _age, ...rest } = detail;
    expect(EventOrderDetail.parse({ ...rest, buyerGender: null, buyerAge: null })).toMatchObject({ buyerGender: null, buyerAge: null });
    expect(EventOrderDetail.safeParse(rest).success).toBe(false);
    expect(Object.keys(EventOrderRow.shape)).not.toContain('buyerGender');
    expect(EventOrderHistoryEntry.safeParse({ kind: 'paid', at: '2026-11-26T03:10:00.000Z' }).success).toBe(false);
    expect(EventOrderHistoryEntry.safeParse({ kind: 'review_opened', at: '2026-11-26T03:10:00.000Z' }).success).toBe(false);
  });
});

describe('đường API', () => {
  it('danh sách kèm query (bỏ tham số không có), chi tiết theo mã Đơn', () => {
    const base = `/orgs/${ORG}/events/${EVENT}/orders`;
    expect(eventOrdersApiPath(ORG, EVENT)).toBe(base);
    expect(eventOrdersApiPath(ORG, EVENT, { status: 'paid', q: 'Minh@X.vn', page: 2, limit: 20 })).toBe(
      `${base}?status=paid&q=Minh%40X.vn&page=2&limit=20`,
    );
    expect(eventOrdersApiPath(ORG, EVENT, { q: '0912 345 678' })).toBe(`${base}?q=0912+345+678`);
    expect(eventOrderApiPath(ORG, EVENT, 'TK8F3Q2AXM')).toBe(`${base}/TK8F3Q2AXM`);
  });
});

describe('xuất CSV (Story 6.3)', () => {
  it('EventOrderExportQuery: cùng status và q của danh sách (q chuẩn hóa), không có page/limit', () => {
    expect(EventOrderExportQuery.parse({})).toEqual({});
    expect(EventOrderExportQuery.parse({ status: 'needs_action', q: '0912 345 678' })).toEqual({
      status: 'needs_action',
      q: { kind: 'phone', phone: '+84912345678' },
    });
    expect(EventOrderExportQuery.parse({ q: ' tk1234abcd ' })).toEqual({ q: { kind: 'code', code: 'TK1234ABCD' } });
    expect(EventOrderExportQuery.parse({ q: 'Minh@X.vn' })).toEqual({ q: { kind: 'email', email: 'minh@x.vn' } });
    // `page`, `limit` không thuộc query xuất: bị bỏ qua (như khóa lạ của danh sách).
    expect(EventOrderExportQuery.parse({ status: 'paid', page: '0', limit: '0' })).toEqual({ status: 'paid' });
    expect(EventOrderExportQuery.parse({ status: 'expired' })).toEqual({ status: 'expired' });
    for (const query of [{ status: 'abc' }, { status: 'review' }, { q: '0912' }, { q: '' }, { q: ['0912345678', '0987654321'] }]) {
      expect(EventOrderExportQuery.safeParse(query).success, JSON.stringify(query)).toBe(false);
    }
  });

  it('đường xuất: …/orders/export kèm bộ lọc (bỏ tham số không có)', () => {
    const base = `/orgs/${ORG}/events/${EVENT}/orders/export`;
    expect(eventOrdersExportApiPath(ORG, EVENT)).toBe(base);
    expect(eventOrdersExportApiPath(ORG, EVENT, { status: 'paid', q: 'Minh@X.vn' })).toBe(`${base}?status=paid&q=Minh%40X.vn`);
    expect(eventOrdersExportApiPath(ORG, EVENT, { q: '0912 345 678' })).toBe(`${base}?q=0912+345+678`);
  });

  it('tên file: don-<slug>-<yyyyMMdd-HHmm>.csv theo giờ Việt Nam; dự phòng don.csv', () => {
    expect(eventOrdersCsvFilename('giai-chay-ho-tay-2026-a1b2', new Date('2026-11-26T17:05:59Z'))).toBe(
      'don-giai-chay-ho-tay-2026-a1b2-20261127-0005.csv',
    );
    expect(EVENT_ORDERS_CSV_FALLBACK_FILENAME).toBe('don.csv');
  });

  it('SĐT: số Việt Nam 10 chữ số → nhóm 4-3-3 giữ số 0 đầu; số khác giữ như localBuyerPhone', () => {
    expect(csvBuyerPhone('+84912345678')).toBe('0912 345 678');
    expect(csvBuyerPhone('+84387654321')).toBe('0387 654 321');
    expect(csvBuyerPhone('0912345678')).toBe('0912 345 678');
    expect(csvBuyerPhone('+8491234567')).toBe('+8491234567');
    expect(csvBuyerPhone('+12025550123')).toBe('+12025550123');
    expect(csvBuyerPhone('lạ')).toBe('lạ');
  });

  it('E6-4: SĐT hiển thị (danh sách, chi tiết) cùng định dạng 4-3-3 với CSV và Google Sheet', () => {
    expect(displayBuyerPhone).toBe(csvBuyerPhone);
    expect(displayBuyerPhone('+84912345678')).toBe('0912 345 678');
    expect(displayBuyerPhone('+12025550123')).toBe('+12025550123');
  });

  it('chuỗi Vé: "2 × VIP, 1 × Thường"; không có dòng → chuỗi rỗng', () => {
    expect(
      eventOrderItemsText([
        { ticketTypeName: 'VIP', quantity: 2 },
        { ticketTypeName: 'Thường', quantity: 1 },
      ]),
    ).toBe('2 × VIP, 1 × Thường');
    expect(eventOrderItemsText([])).toBe('');
  });
});
