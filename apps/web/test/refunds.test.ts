import { ErrorCode, EVENT_REFUNDS_CSV_COLUMNS, type EventRefundLine } from '@tickee/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CANCELLED_BY_TINGEE,
  downloadEventRefundsCsv,
  eventRefundsQueryKey,
  eventRefundsQueryPrefix,
  EXPORT_REFUNDS_ERROR,
  EXPORT_REFUNDS_LABEL,
  fetchEventRefunds,
  isRefundBannerDismissed,
  orderRefundDescription,
  postOrderRefund,
  REFUND_MARK_LABEL,
  REFUND_OPEN_QUEUE_LINK,
  REFUND_RACE_CODES,
  refundAmountLabel,
  refundBannerDescription,
  refundBannerDismissKey,
  refundBannerOf,
  refundDoneToast,
  refundLineKey,
  refundLineText,
  REFUNDS_ALL_DONE,
  REFUNDS_FIRST_PAGE,
  REFUNDS_NEXT_PAGE,
  REFUNDS_NOTHING_LEFT,
  refundsPageLabel,
  REFUNDS_PREV_PAGE,
  refundsPendingDescription,
  refundsPendingTitle,
  reviewLineRefundDescription,
  saveRefundBannerDismissed,
} from '@/lib/reporting/refunds';

/*
 * Story 7.2: danh sách hoàn tiền trên Tổng quan Sự kiện đã hủy — khóa query, banner theo `summary`, khóa đóng banner
 * neutral, câu của dòng và `Dialog` "Đã hoàn tay", tải CSV, gọi "Đã hoàn tay" phần 1 (header `Idempotency-Key`).
 */

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const OTHER_ORG = '019a3b2c-5678-7abc-8def-0123456789ac';
const EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';
const OTHER_EVENT = '019a3b2c-0712-7abc-8def-0123456789ac';
const ITEM = '019a3b2c-0a00-7abc-8def-0123456789ab';
const NOW = new Date('2026-11-29T05:00:00.000Z');

const orderLine: EventRefundLine = { kind: 'order', amount: 300_000, at: '2026-11-29T03:04:00.000Z' };
const reviewLine: EventRefundLine = {
  kind: 'review_item',
  itemId: ITEM,
  reviewType: 'duplicate_payment',
  amount: null,
  at: '2026-11-27T03:04:00.000Z',
};

describe('khóa query', () => {
  it('mọi trang nằm dưới gốc của Sự kiện; trang khác cursor khác khóa; không dưới khóa Tổng quan', () => {
    const prefix = eventRefundsQueryPrefix(ORG, EVENT);
    const first = eventRefundsQueryKey(ORG, EVENT, null);
    const next = eventRefundsQueryKey(ORG, EVENT, 'abc');
    expect(first.slice(0, prefix.length)).toEqual([...prefix]);
    expect(next.slice(0, prefix.length)).toEqual([...prefix]);
    expect(first).not.toEqual(next);
    expect(eventRefundsQueryPrefix(ORG, OTHER_EVENT)).not.toEqual(prefix);
    expect(prefix.slice(0, 2)).toEqual(['reporting', 'event-refunds']);
  });
});

describe('banner theo summary', () => {
  it('n > 0 → danger không đóng được "Sự kiện đã hủy · {n} Đơn cần hoàn tiền"', () => {
    expect(refundBannerOf({ orders: 4, amount: 1_200_000, refundedOrders: 0 })).toEqual({
      tone: 'danger',
      title: 'Sự kiện đã hủy · 4 Đơn cần hoàn tiền',
      dismissible: false,
    });
    expect(refundsPendingTitle(3)).toBe('Sự kiện đã hủy · 3 Đơn cần hoàn tiền');
  });

  it('Story 7.5: Tingee hủy → câu "Tingee đã hủy Sự kiện này." đứng đầu dòng phụ ở cả banner danger lẫn neutral; BTC hủy → như cũ', () => {
    const pending = { orders: 2, amount: 300_000, refundedOrders: 0 };
    const done = { orders: 0, amount: 0, refundedOrders: 2 };
    expect(CANCELLED_BY_TINGEE).toBe('Tingee đã hủy Sự kiện này.');
    expect(refundBannerDescription(pending, true)).toBe(`Tingee đã hủy Sự kiện này. ${refundsPendingDescription(300_000)}`);
    expect(refundBannerDescription(pending, false)).toBe(refundsPendingDescription(300_000));
    expect(refundBannerDescription(done, true)).toBe('Tingee đã hủy Sự kiện này.');
    expect(refundBannerDescription(done, false)).toBeUndefined();
  });

  it('n = 0 → neutral đóng được: đã hoàn ít nhất một Đơn → "Đã hoàn tay mọi Đơn.", còn lại "Không còn khoản tiền nào cần hoàn."', () => {
    expect(refundBannerOf({ orders: 0, amount: 0, refundedOrders: 2 })).toEqual({
      tone: 'neutral',
      title: 'Đã hoàn tay mọi Đơn.',
      dismissible: true,
    });
    expect(refundBannerOf({ orders: 0, amount: 0, refundedOrders: 0 })).toEqual({
      tone: 'neutral',
      title: 'Không còn khoản tiền nào cần hoàn.',
      dismissible: true,
    });
    expect(REFUNDS_ALL_DONE).toBe('Đã hoàn tay mọi Đơn.');
    expect(REFUNDS_NOTHING_LEFT).toBe('Không còn khoản tiền nào cần hoàn.');
  });

  it('khóa đóng theo BTC + Sự kiện; lưu ở sessionStorage; storage bị chặn thì coi như chưa đóng, không ném lỗi', () => {
    expect(refundBannerDismissKey(ORG, EVENT)).toBe(`tickee:hoan-tien-da-dong:${ORG}:${EVENT}`);
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    });
    try {
      expect(isRefundBannerDismissed(ORG, EVENT)).toBe(false);
      saveRefundBannerDismissed(ORG, EVENT);
      expect(isRefundBannerDismissed(ORG, EVENT)).toBe(true);
      // Sự kiện khác, BTC khác không bị ẩn theo.
      expect(isRefundBannerDismissed(ORG, OTHER_EVENT)).toBe(false);
      expect(isRefundBannerDismissed(OTHER_ORG, EVENT)).toBe(false);

      vi.stubGlobal('window', {
        sessionStorage: {
          getItem: () => {
            throw new Error('SecurityError');
          },
          setItem: () => {
            throw new Error('SecurityError');
          },
        },
      });
      expect(isRefundBannerDismissed(ORG, EVENT)).toBe(false);
      expect(() => saveRefundBannerDismissed(ORG, EVENT)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('dòng và Dialog "Đã hoàn tay"', () => {
  it('câu dòng: "{Khoản} · {số tiền} · {lúc}"; không rõ số tiền → "Không rõ số tiền"', () => {
    expect(refundLineText(orderLine, NOW)).toBe('Tiền Đơn · 300.000đ · 10:04');
    expect(refundLineText(reviewLine, NOW)).toBe('Thanh toán trùng · Không rõ số tiền · 27/11 · 10:04');
    expect(refundAmountLabel(0)).toBe('0đ');
    expect(refundLineKey(orderLine)).toBe('order');
    expect(refundLineKey(reviewLine)).toBe(ITEM);
    expect(REFUND_MARK_LABEL).toBe('Đã hoàn tay');
    expect([REFUNDS_PREV_PAGE, REFUNDS_NEXT_PAGE, REFUNDS_FIRST_PAGE, refundsPageLabel(2)]).toEqual([
      'Trang trước',
      'Trang sau',
      'Trang đầu',
      'Trang 2',
    ]);
    expect(REFUND_OPEN_QUEUE_LINK).toBe('Mở Cần xử lý');
  });

  it('phần 1: số tiền, Người mua, mã Đơn, "Không hoàn tác được."', () => {
    const text = orderRefundDescription({ code: 'TK8F3Q2AXM', buyerName: 'Nguyễn Văn An' }, { amount: 300_000 });
    expect(text).toContain('300.000đ');
    expect(text).toContain('Nguyễn Văn An');
    expect(text).toContain('TK8F3Q2AXM');
    expect(text.endsWith('Không hoàn tác được.')).toBe(true);
  });

  it('phần 2: Người mua, mã Đơn, loại mục, rồi câu của hàng Cần xử lý (Đơn đã đóng sau khi hủy → mục rời hàng, Đơn giữ nguyên)', () => {
    const text = reviewLineRefundDescription(
      { code: 'TK8F3Q2AXM', buyerName: 'Lê Hoàng Nam', status: 'cancelled', cancelReason: 'event_cancelled' },
      { kind: 'review_item', reviewType: 'event_cancelled', amount: 200_000 },
    );
    expect(text).toBe(
      'Khoản tiền của Lê Hoàng Nam (Đơn TK8F3Q2AXM, mục Sự kiện đã hủy). Bạn đã chuyển trả 200.000đ cho khách ngoài Tickee. Mục rời hàng Cần xử lý; Đơn TK8F3Q2AXM giữ nguyên. Không hoàn tác được.',
    );
  });

  it('toast và mã lỗi đua (409 → toast info + tải lại)', () => {
    expect(refundDoneToast(300_000)).toBe('Đã ghi nhận hoàn tay 300.000đ.');
    expect(refundDoneToast(null)).toBe('Đã ghi nhận hoàn tay.');
    expect(REFUND_RACE_CODES).toEqual([
      ErrorCode.ORDER_REFUND_NOT_ALLOWED,
      ErrorCode.REVIEW_ACTION_NOT_ALLOWED,
      ErrorCode.EVENT_NOT_CANCELLED,
    ]);
  });
});

describe('gọi api', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://api.test');
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

  it('danh sách: trang đầu không cursor, trang sau gửi lại cursor nguyên văn; kèm cookie', async () => {
    const page = { summary: { orders: 0, amount: 0, refundedOrders: 0 }, orders: [], nextCursor: null };
    fetchMock.mockResolvedValue(json(page));
    expect(await fetchEventRefunds(ORG, EVENT, null)).toEqual(page);
    expect(fetchMock.mock.calls[0]![0]).toBe(`http://api.test/v1/orgs/${ORG}/events/${EVENT}/refunds`);
    expect(fetchMock.mock.calls[0]![1]?.credentials).toBe('include');
    fetchMock.mockResolvedValue(json(page));
    await fetchEventRefunds(ORG, EVENT, 'MjAyNi0x');
    expect(fetchMock.mock.calls[1]![0]).toBe(`http://api.test/v1/orgs/${ORG}/events/${EVENT}/refunds?cursor=MjAyNi0x`);
  });

  it('"Đã hoàn tay" phần 1: POST kèm Idempotency-Key, không body', async () => {
    fetchMock.mockResolvedValue(json({ code: 'TK8F3Q2AXM', status: 'refunded' }));
    const key = '019a3b2c-0000-4abc-8def-0123456789ab';
    expect(await postOrderRefund(ORG, EVENT, 'TK8F3Q2AXM', key)).toEqual({ code: 'TK8F3Q2AXM', status: 'refunded' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`http://api.test/v1/orgs/${ORG}/events/${EVENT}/orders/TK8F3Q2AXM/refund`);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('idempotency-key')).toBe(key);
    expect(init?.body ?? null).toBeNull();
  });

  it('CSV: tải Blob và tên file của api; thiếu Content-Disposition → hoan-tien.csv', async () => {
    fetchMock.mockResolvedValue(
      new Response('﻿Tên người mua\r\n', {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="hoan-tien-giai-chay-a1b2-20261129-1200.csv"',
        },
      }),
    );
    const { blob, filename } = await downloadEventRefundsCsv(ORG, EVENT);
    expect(fetchMock.mock.calls[0]![0]).toBe(`http://api.test/v1/orgs/${ORG}/events/${EVENT}/refunds/export`);
    expect(filename).toBe('hoan-tien-giai-chay-a1b2-20261129-1200.csv');
    expect([...new Uint8Array(await blob.arrayBuffer())].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);

    fetchMock.mockResolvedValue(new Response('x', { status: 200, headers: { 'content-type': 'text/csv' } }));
    expect((await downloadEventRefundsCsv(ORG, EVENT)).filename).toBe('hoan-tien.csv');
  });

  it('nhãn nút, toast lỗi và cột CSV', () => {
    expect(EXPORT_REFUNDS_LABEL).toBe('Xuất danh sách hoàn tiền');
    expect(EXPORT_REFUNDS_ERROR).toBe('Chưa xuất được danh sách hoàn tiền. Vui lòng thử lại.');
    expect(EVENT_REFUNDS_CSV_COLUMNS.map((c) => c.header)).toEqual([
      'Tên người mua',
      'SĐT',
      'Email',
      'Số tiền',
      'Khoản',
      'Mã Đơn',
      'Thời gian thanh toán',
    ]);
  });
});
