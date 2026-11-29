import { describe, expect, it } from 'vitest';

import {
  CSV_BOM,
  csvRow,
  EVENT_REFUNDS_CSV_COLUMNS,
  EVENT_REFUNDS_PAGE_LIMIT,
  EventOrderRefundResult,
  eventOrderRefundApiPath,
  EventRefundList,
  EventRefundListQuery,
  eventRefundsApiPath,
  eventRefundsCsvFilename,
  eventRefundsExportApiPath,
  encodeEventOrderCursor,
  REFUND_ORDER_LINE_LABEL,
  refundLineLabel,
} from '../src/index.js';

/*
 * Story 7.2: hợp đồng danh sách hoàn tiền — dòng hai phần, tóm tắt, phân trang cursor như tab Đơn, đường API, tên file
 * và cột CSV (năm cột từ đặc tả cột Đơn chung, cộng "Số tiền" và "Khoản").
 */

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';
const ITEM = '019a3b2c-0a00-7abc-8def-0123456789ab';

const list = {
  summary: { orders: 2, amount: 800_000, refundedOrders: 1 },
  orders: [
    {
      code: 'TK8F3Q2AXM',
      buyerName: 'Nguyễn Văn An',
      buyerPhone: '+84912345678',
      buyerEmail: 'an@vidu.vn',
      status: 'cancelled',
      cancelReason: 'event_cancelled',
      lines: [
        { kind: 'order', amount: 300_000, at: '2026-11-29T03:04:00.000Z' },
        { kind: 'review_item', itemId: ITEM, reviewType: 'duplicate_payment', amount: null, at: '2026-11-29T03:05:00.000Z' },
      ],
    },
  ],
  nextCursor: null,
};

describe('EventRefundList', () => {
  it('nhận dòng hai phần; dòng phần 2 có id mục, số tiền có thể null', () => {
    expect(EventRefundList.parse(list)).toEqual(list);
  });

  it('Đơn không có dòng nào, dòng phần 1 0đ, loại dòng lạ → không hợp lệ', () => {
    const order = list.orders[0]!;
    expect(EventRefundList.safeParse({ ...list, orders: [{ ...order, lines: [] }] }).success).toBe(false);
    expect(
      EventRefundList.safeParse({ ...list, orders: [{ ...order, lines: [{ kind: 'order', amount: 0, at: order.lines[0]!.at }] }] })
        .success,
    ).toBe(false);
    expect(
      EventRefundList.safeParse({ ...list, orders: [{ ...order, lines: [{ kind: 'khac', amount: 1, at: order.lines[0]!.at }] }] })
        .success,
    ).toBe(false);
    expect(EVENT_REFUNDS_PAGE_LIMIT).toBe(50);
  });

  it('query: cursor như tab Đơn; cursor hỏng → lỗi', () => {
    const cursor = encodeEventOrderCursor({ createdAt: '2026-11-29T03:04:05.123456Z', code: 'TK8F3Q2AXM' });
    expect(EventRefundListQuery.parse({ cursor })).toEqual({
      cursor: { createdAt: '2026-11-29T03:04:05.123456Z', code: 'TK8F3Q2AXM' },
    });
    expect(EventRefundListQuery.parse({})).toEqual({});
    expect(EventRefundListQuery.safeParse({ cursor: 'hong' }).success).toBe(false);
  });

  it('kết quả "Đã hoàn tay" phần 1: mã Đơn và trạng thái', () => {
    expect(EventOrderRefundResult.parse({ code: 'TK8F3Q2AXM', status: 'refunded' })).toEqual({
      code: 'TK8F3Q2AXM',
      status: 'refunded',
    });
  });
});

describe('đường API và CSV', () => {
  it('danh sách, CSV, "Đã hoàn tay" phần 1', () => {
    expect(eventRefundsApiPath(ORG, EVENT)).toBe(`/orgs/${ORG}/events/${EVENT}/refunds`);
    expect(eventRefundsApiPath(ORG, EVENT, { cursor: 'a+b/c' })).toBe(`/orgs/${ORG}/events/${EVENT}/refunds?cursor=a%2Bb%2Fc`);
    expect(eventRefundsExportApiPath(ORG, EVENT)).toBe(`/orgs/${ORG}/events/${EVENT}/refunds/export`);
    expect(eventOrderRefundApiPath(ORG, EVENT, 'TK8F3Q2AXM')).toBe(`/orgs/${ORG}/events/${EVENT}/orders/TK8F3Q2AXM/refund`);
  });

  it('tên file hoan-tien-<slug>-<yyyyMMdd-HHmm>.csv (giờ Việt Nam)', () => {
    expect(eventRefundsCsvFilename('giai-chay-a1b2', new Date('2026-11-29T17:05:00.000Z'))).toBe(
      'hoan-tien-giai-chay-a1b2-20261130-0005.csv',
    );
  });

  it('cột và giá trị: SĐT 4-3-3, số tiền nguyên VND (trống khi không rõ), "Khoản", thời gian giờ Việt Nam; ô công thức bị vô hiệu', () => {
    expect(EVENT_REFUNDS_CSV_COLUMNS.map((c) => c.header)).toEqual([
      'Tên người mua',
      'SĐT',
      'Email',
      'Số tiền',
      'Khoản',
      'Mã Đơn',
      'Thời gian thanh toán',
    ]);
    const source = (amount: number | null, label: string) => ({
      order: {
        code: 'TK8F3Q2AXM',
        buyerName: '=1+1',
        buyerEmail: 'an@vidu.vn',
        buyerPhone: '+84912345678',
        paidAt: '2026-11-29T03:04:05.000Z',
      },
      line: { amount, label },
    });
    const row = (amount: number | null, label: string) =>
      csvRow(EVENT_REFUNDS_CSV_COLUMNS.map((c) => c.value(source(amount, label))));
    expect(row(300_000, REFUND_ORDER_LINE_LABEL)).toBe(
      "'=1+1,0912 345 678,an@vidu.vn,300000,Tiền Đơn,TK8F3Q2AXM,2026-11-29 10:04:05\r\n",
    );
    expect(row(null, 'Thanh toán trùng')).toBe(
      "'=1+1,0912 345 678,an@vidu.vn,,Thanh toán trùng,TK8F3Q2AXM,2026-11-29 10:04:05\r\n",
    );
    expect(CSV_BOM).toBe('﻿');
  });

  it('nhãn "Khoản": "Tiền Đơn" (phần 1) hoặc tên loại mục (phần 2)', () => {
    expect(refundLineLabel({ kind: 'order' })).toBe('Tiền Đơn');
    expect(refundLineLabel({ kind: 'review_item', reviewType: 'event_cancelled' })).toBe('Sự kiện đã hủy');
    expect(refundLineLabel({ kind: 'review_item', reviewType: 'amount_mismatch' })).toBe('Lệch số tiền');
  });
});
