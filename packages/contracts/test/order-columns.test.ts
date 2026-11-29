import { describe, expect, it } from 'vitest';
import { GoogleSheetColumn } from '../src/google-sheets.js';
import { ORDER_COLUMN, orderAnswerColumn, type OrderCheckinCounts } from '../src/order-columns.js';

/*
 * E6-5 (retro Epic 6 F4): đặc tả cột Đơn dùng chung cho CSV danh sách Đơn (6.3), Google Sheet (6.5) và CSV danh sách
 * hoàn tiền (7.2). Khóa mã, tiêu đề và luật giá trị của từng cột trước khi Story 7.2 dùng lại.
 */

const order = {
  code: 'TK8F3Q2AXM',
  buyerName: 'Nguyễn Văn Minh',
  buyerEmail: 'minh@vidu.vn',
  buyerPhone: '+84912345678',
  items: [
    { ticketTypeName: 'VIP', quantity: 2 },
    { ticketTypeName: 'Thường', quantity: 1 },
  ],
  totalAmount: 300_000,
  paidAmount: 250_000,
  status: 'paid' as const,
  createdAt: '2026-11-26T16:59:59.123456Z',
  paidAt: new Date('2026-11-26T17:05:06.000Z'),
};

const counts = (overrides: Partial<OrderCheckinCounts> = {}): OrderCheckinCounts => ({
  checkedInCount: 2,
  validTicketCount: 3,
  manualCheckedInCount: 1,
  ...overrides,
});

const CHECKIN_COLUMNS = [ORDER_COLUMN.CHECKED_IN, ORDER_COLUMN.MANUAL_CHECKED_IN, ORDER_COLUMN.TICKET_COUNT];

describe('mã cột', () => {
  const keys = Object.values(ORDER_COLUMN).map((column) => column.key);

  it('14 cột cố định, mã không trùng nhau', () => {
    expect(keys).toHaveLength(14);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('đủ 13 mã cột Sheet, đúng giá trị metadata `tickee.column` theo tên', () => {
    for (const [name, key] of Object.entries(GoogleSheetColumn)) {
      expect(ORDER_COLUMN[name as keyof typeof GoogleSheetColumn].key).toBe(key);
    }
    expect(keys.filter((key) => (Object.values(GoogleSheetColumn) as string[]).includes(key))).toHaveLength(13);
  });

  it('"Cần xử lý" mang mã `open_review`, không thuộc mã cột Sheet', () => {
    expect(ORDER_COLUMN.OPEN_REVIEW.key).toBe('open_review');
    expect(Object.values(GoogleSheetColumn) as string[]).not.toContain('open_review');
  });

  it('cột câu hỏi form mang mã question:<questionId>, tiêu đề là nhãn', () => {
    const column = orderAnswerColumn({ questionId: 'q-cccd', label: 'CCCD' });
    expect(column.key).toBe('question:q-cccd');
    expect(column.header).toBe('CCCD');
  });
});

describe('tiêu đề', () => {
  it('mỗi cột một tiêu đề cố định', () => {
    expect(Object.fromEntries(Object.entries(ORDER_COLUMN).map(([name, column]) => [name, column.header]))).toEqual({
      ORDER_CODE: 'Mã Đơn',
      BUYER_NAME: 'Tên người mua',
      BUYER_EMAIL: 'Email',
      BUYER_PHONE: 'SĐT',
      ITEMS: 'Vé',
      TOTAL_AMOUNT: 'Số tiền',
      PAID_AMOUNT: 'Đã nhận',
      STATUS: 'Trạng thái',
      OPEN_REVIEW: 'Cần xử lý',
      CREATED_AT: 'Thời gian tạo',
      PAID_AT: 'Thời gian thanh toán',
      CHECKED_IN: 'Đã check-in',
      MANUAL_CHECKED_IN: 'Check-in tay',
      TICKET_COUNT: 'Số Vé',
    });
  });
});

describe('giá trị', () => {
  it('Mã Đơn, tên, email nguyên văn; Số tiền là số', () => {
    expect(ORDER_COLUMN.ORDER_CODE.value({ order })).toBe('TK8F3Q2AXM');
    expect(ORDER_COLUMN.BUYER_NAME.value({ order })).toBe('Nguyễn Văn Minh');
    expect(ORDER_COLUMN.BUYER_EMAIL.value({ order })).toBe('minh@vidu.vn');
    expect(ORDER_COLUMN.TOTAL_AMOUNT.value({ order })).toBe(300_000);
  });

  it('SĐT số Việt Nam nhóm 4-3-3; số khác giữ như `localBuyerPhone`', () => {
    expect(ORDER_COLUMN.BUYER_PHONE.value({ order })).toBe('0912 345 678');
    expect(ORDER_COLUMN.BUYER_PHONE.value({ order: { buyerPhone: '+6591234567' } })).toBe('+6591234567');
  });

  it('Vé "2 × VIP, 1 × Thường"; không có dòng → chữ rỗng', () => {
    expect(ORDER_COLUMN.ITEMS.value({ order })).toBe('2 × VIP, 1 × Thường');
    expect(ORDER_COLUMN.ITEMS.value({ order: { items: [] } })).toBe('');
  });

  it('Đã nhận là số, kể cả 0; trống khi `null`', () => {
    expect(ORDER_COLUMN.PAID_AMOUNT.value({ order })).toBe(250_000);
    expect(ORDER_COLUMN.PAID_AMOUNT.value({ order: { paidAmount: 0 } })).toBe(0);
    expect(ORDER_COLUMN.PAID_AMOUNT.value({ order: { paidAmount: null } })).toBeNull();
  });

  it('Trạng thái theo nhãn badge', () => {
    expect(ORDER_COLUMN.STATUS.value({ order })).toBe('Đã thanh toán');
    expect(ORDER_COLUMN.STATUS.value({ order: { status: 'review' } })).toBe('Cần xử lý');
    expect(ORDER_COLUMN.STATUS.value({ order: { status: 'refunded' } })).toBe('Đã hoàn tay');
  });

  it('thời gian `yyyy-MM-dd HH:mm:ss` giờ Việt Nam, từ chuỗi ISO hay `Date`', () => {
    expect(ORDER_COLUMN.CREATED_AT.value({ order })).toBe('2026-11-26 23:59:59');
    expect(ORDER_COLUMN.PAID_AT.value({ order })).toBe('2026-11-27 00:05:06');
    expect(ORDER_COLUMN.PAID_AT.value({ order: { paidAt: '2026-11-26T17:05:06.000Z' } })).toBe('2026-11-27 00:05:06');
  });

  it('Thời gian thanh toán trống khi chưa thanh toán (`paidAt` `null`)', () => {
    expect(ORDER_COLUMN.PAID_AT.value({ order: { paidAt: null } })).toBeNull();
  });

  it('ba cột số check-in khi có Vé `valid`: đã check-in, check-in tay, số Vé', () => {
    expect(CHECKIN_COLUMNS.map((column) => column.value({ checkin: counts() }))).toEqual([2, 1, 3]);
    // Có Vé `valid` mà chưa check-in: vẫn là số 0, không trống.
    const notYet = counts({ checkedInCount: 0, manualCheckedInCount: 0, validTicketCount: 1 });
    expect(CHECKIN_COLUMNS.map((column) => column.value({ checkin: notYet }))).toEqual([0, 0, 1]);
  });

  it('ba cột số check-in trống khi 0 Vé `valid` (Vé đã hủy hết)', () => {
    const checkin = counts({ checkedInCount: 0, validTicketCount: 0, manualCheckedInCount: 0 });
    expect(CHECKIN_COLUMNS.map((column) => column.value({ checkin }))).toEqual([null, null, null]);
  });

  it('ba cột số check-in trống khi không có số check-in (Đơn chưa có Vé)', () => {
    expect(CHECKIN_COLUMNS.map((column) => column.value({ checkin: undefined }))).toEqual([null, null, null]);
  });

  it('Cần xử lý: tên loại của mục `open`; không có mục → trống', () => {
    expect(ORDER_COLUMN.OPEN_REVIEW.value({ review: { type: 'duplicate_payment' } })).toBe('Thanh toán trùng');
    expect(ORDER_COLUMN.OPEN_REVIEW.value({ review: { type: 'amount_mismatch' } })).toBe('Lệch số tiền');
    expect(ORDER_COLUMN.OPEN_REVIEW.value({ review: undefined })).toBeNull();
  });

  it("câu hỏi form: câu trả lời nguyên văn (không thêm `'`); không trả lời hoặc không có Map → trống", () => {
    const column = orderAnswerColumn({ questionId: 'q-cccd', label: 'CCCD' });
    expect(column.value({ answers: new Map([['q-cccd', '001203004567']]) })).toBe('001203004567');
    expect(column.value({ answers: new Map([['q-size', 'L']]) })).toBeNull();
    expect(column.value({ answers: undefined })).toBeNull();
  });
});
