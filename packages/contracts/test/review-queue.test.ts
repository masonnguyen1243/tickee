import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../src/errors.js';
import {
  MATCH_CANDIDATES_LIMIT,
  MatchCandidates,
  MatchCandidatesQuery,
  REVIEW_BADGE_MAX,
  REVIEW_QUEUE_EVENT_PARAM,
  ReviewItemDetail,
  ReviewQueue,
  ReviewQueueItem,
  ReviewQueueQuery,
  ReviewQueueSummary,
  reviewItemActionApiPath,
  reviewItemApiPath,
  reviewItemMatchCandidatesApiPath,
  reviewItemsApiPath,
  reviewItemsSummaryApiPath,
  reviewQueuePath,
} from '../src/reporting.js';

/* Story 4.3: hàng Cần xử lý của BTC — schema hàng, đếm, chi tiết, đường API và trang web. */

const ORG = '019a3b2c-5678-7abc-8def-0123456789ab';
const EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';
const ITEM = '019a3b2c-0a01-7abc-8def-0123456789ab';

const item = (patch: Record<string, unknown> = {}) => ({
  id: ITEM,
  type: 'amount_mismatch',
  receivedAmount: 250_000,
  createdAt: '2026-11-16T01:12:00.000Z',
  order: { code: 'TK5R8W1CAB', buyerName: 'Phạm Thu Hà', totalAmount: 300_000 },
  event: { id: EVENT, name: 'Giải cầu lông Ba Đình 2026' },
  ...patch,
});

const detail = (patch: Record<string, unknown> = {}) => ({
  id: ITEM,
  type: 'orphan',
  reason: 'sold_out',
  status: 'open',
  resolution: null,
  createdAt: '2026-11-16T01:12:05.000Z',
  transaction: {
    receivedAmount: 300_000,
    transactionCode: 'FT26320ABCDE',
    paidAt: '2026-11-16T01:12:00.000Z',
    receivedAt: '2026-11-16T01:12:04.000Z',
    paymentMethod: 'qr',
    providerOrderId: null,
  },
  order: {
    code: 'TK5R8W1CAB',
    status: 'review',
    cancelReason: null,
    buyerName: 'Phạm Thu Hà',
    ticketCount: 2,
    totalAmount: 300_000,
    createdAt: '2026-11-16T00:58:00.000Z',
  },
  event: { id: EVENT, name: 'Giải cầu lông Ba Đình 2026' },
  log: [
    { kind: 'payment_received', at: '2026-11-16T01:12:00.000Z' },
    { kind: 'item_opened', at: '2026-11-16T01:12:05.000Z' },
  ],
  actions: ['approve', 'reject'],
  approveBlockedReason: null,
  ...patch,
});

describe('ReviewQueue', () => {
  it('hàng gộp: mục có Đơn và mục unmatched (không Đơn, không Sự kiện); không lọc → event null', () => {
    const parsed = ReviewQueue.parse({
      event: null,
      items: [item(), item({ type: 'unmatched', receivedAmount: 75_000, order: null, event: null })],
    });
    expect(parsed.items[1]).toMatchObject({ type: 'unmatched', order: null, event: null });
  });

  it('lọc theo Sự kiện: kèm Sự kiện đang lọc; hàng trống hợp lệ', () => {
    expect(ReviewQueue.parse({ event: { id: EVENT, name: 'Giải A' }, items: [] })).toEqual({
      event: { id: EVENT, name: 'Giải A' },
      items: [],
    });
  });

  it('từ chối: loại lạ, mã Đơn sai dạng, số tiền âm, id sai dạng', () => {
    expect(ReviewQueueItem.safeParse(item({ type: 'lost' })).success).toBe(false);
    expect(ReviewQueueItem.safeParse(item({ order: { code: 'TK1', buyerName: 'A', totalAmount: 1 } })).success).toBe(false);
    expect(ReviewQueueItem.safeParse(item({ receivedAmount: -1 })).success).toBe(false);
    expect(ReviewQueueItem.safeParse(item({ id: 'khong-phai-uuid' })).success).toBe(false);
  });

  it('không có email, SĐT hay id Đơn trong schema hàng', () => {
    expect(Object.keys(ReviewQueueItem.shape).sort()).toEqual(
      ['createdAt', 'event', 'id', 'order', 'receivedAmount', 'type'].sort(),
    );
    const order = ReviewQueueItem.shape.order.unwrap();
    expect(Object.keys(order.shape).sort()).toEqual(['buyerName', 'code', 'totalAmount']);
  });

  it('query: eventId tùy chọn; mảng → không nhận', () => {
    expect(ReviewQueueQuery.parse({})).toEqual({});
    expect(ReviewQueueQuery.parse({ eventId: EVENT })).toEqual({ eventId: EVENT });
    expect(ReviewQueueQuery.safeParse({ eventId: [EVENT, EVENT] }).success).toBe(false);
  });

  it('summary: openCount nguyên không âm; badge tối đa 99', () => {
    expect(ReviewQueueSummary.parse({ openCount: 120 })).toEqual({ openCount: 120 });
    expect(ReviewQueueSummary.safeParse({ openCount: -1 }).success).toBe(false);
    expect(REVIEW_BADGE_MAX).toBe(99);
  });
});

describe('ReviewItemDetail', () => {
  it('giao dịch, Đơn liên quan, Sự kiện, nhật ký; mọi trạng thái của mục', () => {
    expect(ReviewItemDetail.parse(detail())).toEqual(detail());
    expect(ReviewItemDetail.parse(detail({ status: 'resolved', resolution: 'rejected' }))).toMatchObject({
      status: 'resolved',
      resolution: 'rejected',
    });
  });

  it('unmatched: không Đơn, không Sự kiện, có mã Đơn trong giao dịch', () => {
    const parsed = ReviewItemDetail.parse(
      detail({
        type: 'unmatched',
        reason: null,
        order: null,
        event: null,
        transaction: { ...detail().transaction, paidAt: null, providerOrderId: 'TK0000ZZZZ' },
      }),
    );
    expect(parsed.transaction.providerOrderId).toBe('TK0000ZZZZ');
  });

  it('không có trường thô của payment_events hay PII trong schema', () => {
    expect(Object.keys(ReviewItemDetail.shape.transaction.shape).sort()).toEqual(
      ['paidAt', 'paymentMethod', 'providerOrderId', 'receivedAmount', 'receivedAt', 'transactionCode'].sort(),
    );
    expect(Object.keys(ReviewItemDetail.shape.order.unwrap().shape).sort()).toEqual(
      ['buyerName', 'cancelReason', 'code', 'createdAt', 'status', 'ticketCount', 'totalAmount'].sort(),
    );
  });

  it('Story 7.1: lý do hủy của Đơn liên quan (rejected | event_cancelled | null)', () => {
    const order = detail().order!;
    for (const cancelReason of ['rejected', 'event_cancelled', null] as const) {
      const parsed = ReviewItemDetail.parse(detail({ order: { ...order, status: 'cancelled', cancelReason } }));
      expect(parsed.order?.cancelReason).toBe(cancelReason);
    }
    expect(ReviewItemDetail.safeParse(detail({ order: { ...order, cancelReason: 'voided' } })).success).toBe(false);
    const { cancelReason: _reason, ...noReason } = order;
    expect(ReviewItemDetail.safeParse(detail({ order: noReason })).success).toBe(false);
  });

  it('từ chối: lý do lạ, trạng thái lạ, dòng nhật ký lạ', () => {
    expect(ReviewItemDetail.safeParse(detail({ reason: 'expired' })).success).toBe(false);
    expect(ReviewItemDetail.safeParse(detail({ status: 'closed' })).success).toBe(false);
    const log = [{ kind: 'approved_by_magic', at: '2026-11-16T01:12:05Z' }];
    expect(ReviewItemDetail.safeParse(detail({ log })).success).toBe(false);
  });

  it('mã lỗi REVIEW_ITEM_NOT_FOUND', () => {
    expect(ErrorCode.REVIEW_ITEM_NOT_FOUND).toBe('REVIEW_ITEM_NOT_FOUND');
  });

  it('Story 4.4: thao tác được phép và lý do tắt "Duyệt tay"; mục đã xử lý → không thao tác', () => {
    const blocked = ReviewItemDetail.parse(detail({ approveBlockedReason: 'event_ended' }));
    expect(blocked).toMatchObject({ actions: ['approve', 'reject'], approveBlockedReason: 'event_ended' });
    expect(ReviewItemDetail.parse(detail({ status: 'resolved', resolution: 'approved', actions: [] })).actions).toEqual([]);
    expect(ReviewItemDetail.safeParse(detail({ actions: ['merge'] })).success).toBe(false);
    // Story 4.4-b: mục `unmatched` có "Ghép với Đơn" đứng đầu.
    expect(ReviewItemDetail.parse(detail({ actions: ['match', 'refund', 'dismiss'] })).actions).toEqual([
      'match',
      'refund',
      'dismiss',
    ]);
    expect(ReviewItemDetail.safeParse(detail({ approveBlockedReason: 'sold_out' })).success).toBe(false);
    expect(ReviewItemDetail.safeParse(detail({ actions: undefined })).success).toBe(false);
  });

  it('Story 4.4: dòng thao tác của nhật ký kèm tên người làm, dòng "Bỏ qua" kèm lý do', () => {
    const log = [
      { kind: 'payment_received', at: '2026-11-16T01:12:00.000Z' },
      { kind: 'item_opened', at: '2026-11-16T01:12:05.000Z' },
      { kind: 'approve_sold_out', at: '2026-11-16T02:00:00.000Z', actorName: 'Lê Minh' },
      { kind: 'rejected', at: '2026-11-16T02:01:00.000Z', actorName: '' },
      { kind: 'refunded', at: '2026-11-16T02:02:00.000Z', actorName: 'Lê Minh' },
    ];
    expect(ReviewItemDetail.parse(detail({ log })).log).toEqual(log);
    const dismissed = [{ kind: 'dismissed', at: '2026-11-16T02:02:00.000Z', actorName: 'An', note: 'Khách chuyển nhầm' }];
    expect(ReviewItemDetail.parse(detail({ log: dismissed })).log).toEqual(dismissed);
    expect(ReviewItemDetail.parse(detail({ log: [{ kind: 'approved', at: '2026-11-16T02:00:00Z' }] })).log).toHaveLength(1);
  });

  it('Story 4.4-b: dòng "Đã ghép với Đơn" kèm mã Đơn, dòng ghép không thành vì hết chỗ', () => {
    const log = [
      { kind: 'match_sold_out', at: '2026-11-16T02:00:00.000Z', actorName: 'Lê Minh' },
      { kind: 'matched', at: '2026-11-16T02:01:00.000Z', actorName: '', note: 'TK5R8W1CAB' },
    ];
    expect(ReviewItemDetail.parse(detail({ log })).log).toEqual(log);
  });
});

describe('Đơn ứng viên của "Ghép với Đơn" (Story 4.4-b)', () => {
  const candidate = (patch: Record<string, unknown> = {}) => ({
    code: 'TK5R8W1CAB',
    buyerName: 'Phạm Thu Hà',
    event: { id: EVENT, name: 'Giải cầu lông Ba Đình 2026' },
    status: 'expired',
    ticketCount: 2,
    createdAt: '2026-11-16T00:58:00.000Z',
    blockedReason: null,
    ...patch,
  });

  it('nhận Đơn expired/review, lý do tắt; truncated', () => {
    const parsed = MatchCandidates.parse({
      candidates: [candidate(), candidate({ status: 'review', blockedReason: 'event_ended' })],
      truncated: true,
    });
    expect(parsed.candidates.map((c) => [c.status, c.blockedReason])).toEqual([
      ['expired', null],
      ['review', 'event_ended'],
    ]);
    expect(MatchCandidates.parse({ candidates: [], truncated: false })).toEqual({ candidates: [], truncated: false });
  });

  it('từ chối Đơn pending/paid/cancelled/refunded, lý do lạ, quá giới hạn', () => {
    for (const status of ['pending', 'paid', 'cancelled', 'refunded']) {
      expect(MatchCandidates.safeParse({ candidates: [candidate({ status })], truncated: false }).success, status).toBe(false);
    }
    expect(MatchCandidates.safeParse({ candidates: [candidate({ blockedReason: 'sold_out' })], truncated: false }).success).toBe(
      false,
    );
    expect(MATCH_CANDIDATES_LIMIT).toBe(100);
    const many = Array.from({ length: MATCH_CANDIDATES_LIMIT + 1 }, () => candidate());
    expect(MatchCandidates.safeParse({ candidates: many, truncated: true }).success).toBe(false);
  });

  it('không có email, SĐT hay id nội bộ', () => {
    expect(Object.keys(MatchCandidates.shape.candidates.element.shape).sort()).toEqual(
      ['blockedReason', 'buyerName', 'code', 'createdAt', 'event', 'status', 'ticketCount'].sort(),
    );
  });

  it('query eventId tùy chọn', () => {
    expect(MatchCandidatesQuery.parse({})).toEqual({});
    expect(MatchCandidatesQuery.parse({ eventId: EVENT })).toEqual({ eventId: EVENT });
    expect(MatchCandidatesQuery.safeParse({ eventId: 'a'.repeat(201) }).success).toBe(false);
  });
});

describe('đường API và trang web', () => {
  it('REST dưới /orgs/:orgId/review-items; lọc bằng ?eventId=', () => {
    expect(reviewItemsApiPath(ORG)).toBe(`/orgs/${ORG}/review-items`);
    expect(reviewItemsApiPath(ORG, EVENT)).toBe(`/orgs/${ORG}/review-items?eventId=${EVENT}`);
    expect(reviewItemsSummaryApiPath(ORG)).toBe(`/orgs/${ORG}/review-items/summary`);
    expect(reviewItemApiPath(ORG, ITEM)).toBe(`/orgs/${ORG}/review-items/${ITEM}`);
    expect(reviewItemApiPath('a/b', 'c?d')).toBe('/orgs/a%2Fb/review-items/c%3Fd');
    expect(reviewItemsApiPath(ORG, 'a&b')).toBe(`/orgs/${ORG}/review-items?eventId=a%26b`);
  });

  it('Story 4.4: POST thao tác dưới đường của mục', () => {
    for (const action of ['approve', 'reject', 'refund', 'dismiss'] as const) {
      expect(reviewItemActionApiPath(ORG, ITEM, action)).toBe(`/orgs/${ORG}/review-items/${ITEM}/${action}`);
    }
    expect(reviewItemActionApiPath('a/b', 'c?d', 'approve')).toBe('/orgs/a%2Fb/review-items/c%3Fd/approve');
    expect(reviewItemActionApiPath(ORG, ITEM, 'match')).toBe(`/orgs/${ORG}/review-items/${ITEM}/match`);
  });

  it('Story 4.4-b: GET Đơn ứng viên dưới đường của mục, lọc bằng ?eventId=', () => {
    expect(reviewItemMatchCandidatesApiPath(ORG, ITEM)).toBe(`/orgs/${ORG}/review-items/${ITEM}/match-candidates`);
    expect(reviewItemMatchCandidatesApiPath(ORG, ITEM, EVENT)).toBe(
      `/orgs/${ORG}/review-items/${ITEM}/match-candidates?eventId=${EVENT}`,
    );
    expect(reviewItemMatchCandidatesApiPath(ORG, ITEM, 'a&b')).toBe(
      `/orgs/${ORG}/review-items/${ITEM}/match-candidates?eventId=a%26b`,
    );
  });

  it('trang web: /btc/{id}/can-xu-ly, lọc bằng ?suKien=', () => {
    expect(REVIEW_QUEUE_EVENT_PARAM).toBe('suKien');
    expect(reviewQueuePath(ORG)).toBe(`/btc/${ORG}/can-xu-ly`);
    expect(reviewQueuePath(ORG, EVENT)).toBe(`/btc/${ORG}/can-xu-ly?suKien=${EVENT}`);
  });
});
