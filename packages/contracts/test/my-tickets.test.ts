import { describe, expect, it } from 'vitest';
import {
  EXPIRED_ORDER_VISIBLE_MINUTES,
  MY_TICKETS_API_PATH,
  MY_TICKETS_LIVE_API_PATH,
  MY_TICKETS_PATH,
  MyPendingOrder,
  MyTicketDetail,
  MyTicketHistoryItem,
  MyTicketItem,
  MyTicketsView,
  myTicketApiPath,
  myTicketPath,
} from '../src/my-tickets.js';

const TICKET = '019a3b2c-0b00-7abc-8def-000000000001';
const EVENT_ID = '019a3b2c-0e00-7abc-8def-000000000001';
const QR = `t1.${TICKET}.${'q'.repeat(43)}`;
const TOKEN = 'Zx9_aB3-kLm0Qr7Tu1Vw2y';
const EVENT = {
  name: 'Giải Pickleball mùa thu',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  venue: 'Sân Phú Nhuận',
};
const ORGANIZER = { name: 'CLB ABC', contactPhone: '0901234567', contactEmail: null };

const item = {
  id: TICKET,
  eventId: EVENT_ID,
  event: EVENT,
  ticketTypeName: 'Đơn nam',
  seq: 1,
  count: 2,
  orderCode: 'TK8F3Q2AXM',
  status: 'valid',
  purchasedAt: '2099-11-10T08:05:00.000Z',
  free: false,
};

const pending = {
  code: 'TK8F3Q2AXN',
  buyerStatus: 'awaiting_payment',
  event: { ...EVENT, venue: null, ended: false },
  items: [{ name: 'Đôi nam', quantity: 2 }],
  totalAmount: 400_000,
  expiresAt: '2099-11-10T08:15:00.000Z',
  organizer: ORGANIZER,
};

const history = {
  id: TICKET,
  eventId: EVENT_ID,
  eventName: EVENT.name,
  eventStartsAt: EVENT.startsAt,
  eventEndsAt: EVENT.endsAt,
  ticketTypeName: 'Đơn nam',
  seq: 2,
  count: 2,
  attended: true,
  orderCode: 'TK8F3Q2AXM',
  purchasedAt: '2099-11-10T08:05:00.000Z',
  free: true,
};

const detail = {
  id: TICKET,
  event: EVENT,
  ticketTypeName: 'Đơn nam',
  seq: 1,
  count: 2,
  holderName: 'Nguyễn Văn An',
  status: 'valid',
  attended: false,
  eventCancelled: false,
  refundPending: false,
  refundRecorded: false,
  ended: false,
  qr: QR,
  shareToken: TOKEN,
  organizer: ORGANIZER,
  receipt: {
    orderCode: 'TK8F3Q2AXM',
    items: [{ name: 'Đơn nam', unitPrice: 200_000, quantity: 2, amount: 400_000 }],
    totalAmount: 400_000,
    paidAt: '2099-11-10T08:05:00.000Z',
  },
};

describe('đường dẫn Vé của tôi', () => {
  it('web: /tickets và /tickets/:ticketId; API tương đối với /v1', () => {
    expect(MY_TICKETS_PATH).toBe('/tickets');
    expect(myTicketPath(TICKET)).toBe(`/tickets/${TICKET}`);
    expect(myTicketPath('a/b')).toBe('/tickets/a%2Fb');
    expect(MY_TICKETS_API_PATH).toBe('/me/tickets');
    expect(MY_TICKETS_LIVE_API_PATH).toBe('/me/tickets/live');
    expect(myTicketApiPath(TICKET)).toBe(`/me/tickets/${TICKET}`);
  });

  it('Đơn hết hạn còn hiện 30 phút sau expires_at', () => {
    expect(EXPIRED_ORDER_VISIBLE_MINUTES).toBe(30);
  });
});

describe('MyTicketsView', () => {
  it('ba nhóm + serverNow; danh sách không có trường QR hay token chia sẻ', () => {
    const view = { serverNow: '2099-11-10T08:00:00.000Z', active: [item], pending: [pending], history: [history] };
    expect(MyTicketsView.parse(view)).toEqual(view);
    for (const shape of [MyTicketItem.shape, MyPendingOrder.shape, MyTicketHistoryItem.shape]) {
      expect(Object.keys(shape)).not.toContain('qr');
      expect(Object.keys(shape)).not.toContain('shareToken');
    }
  });

  it('thời điểm mua và Đơn 0đ: purchasedAt, free bắt buộc ở Vé còn hiệu lực và lịch sử; lịch sử có mã Đơn', () => {
    for (const [schema, value] of [
      [MyTicketItem, item],
      [MyTicketHistoryItem, history],
    ] as const) {
      const { purchasedAt: _purchasedAt, ...noPurchasedAt } = value;
      expect(schema.safeParse(noPurchasedAt).success).toBe(false);
      const { free: _free, ...noFree } = value;
      expect(schema.safeParse(noFree).success).toBe(false);
      expect(schema.safeParse({ ...value, purchasedAt: '30/11/2026' }).success).toBe(false);
    }
    const { orderCode: _orderCode, ...noOrderCode } = history;
    expect(MyTicketHistoryItem.safeParse(noOrderCode).success).toBe(false);
    expect(MyTicketHistoryItem.safeParse({ ...history, orderCode: 'TK123' }).success).toBe(false);
  });

  it('khóa gom thẻ theo Sự kiện: eventId (uuid) bắt buộc ở Vé còn hiệu lực và lịch sử; lịch sử có giờ kết thúc', () => {
    for (const [schema, value] of [
      [MyTicketItem, item],
      [MyTicketHistoryItem, history],
    ] as const) {
      const { eventId: _eventId, ...noEventId } = value;
      expect(schema.safeParse(noEventId).success).toBe(false);
      expect(schema.safeParse({ ...value, eventId: 'su-kien-1' }).success).toBe(false);
    }
    const { eventEndsAt: _eventEndsAt, ...noEventEndsAt } = history;
    expect(MyTicketHistoryItem.safeParse(noEventEndsAt).success).toBe(false);
    expect(MyTicketHistoryItem.safeParse({ ...history, eventEndsAt: '02/12/2026' }).success).toBe(false);
    expect(MyTicketHistoryItem.parse(history).eventEndsAt).toBe(EVENT.endsAt);
  });

  it('Sự kiện có giờ kết thúc (endsAt) ở Vé, Đơn chờ và Chi tiết Vé', () => {
    const { endsAt: _endsAt, ...noEndsAt } = EVENT;
    expect(MyTicketItem.safeParse({ ...item, event: noEndsAt }).success).toBe(false);
    expect(MyPendingOrder.safeParse({ ...pending, event: { ...noEndsAt, ended: false } }).success).toBe(false);
    expect(MyTicketDetail.safeParse({ ...detail, event: noEndsAt }).success).toBe(false);
  });

  it('trạng thái Vé: valid | checked_in | cancelled', () => {
    for (const status of ['valid', 'checked_in', 'cancelled']) {
      expect(MyTicketItem.parse({ ...item, status }).status).toBe(status);
    }
    expect(MyTicketItem.safeParse({ ...item, status: 'expired' }).success).toBe(false);
  });

  it('Đơn chờ: nhận buyerStatus lạ (máy chủ mới hơn web), cần ít nhất một dòng, mã Đơn đúng mẫu', () => {
    expect(MyPendingOrder.parse({ ...pending, buyerStatus: 'refund_pending' }).buyerStatus).toBe('refund_pending');
    expect(MyPendingOrder.safeParse({ ...pending, items: [] }).success).toBe(false);
    expect(MyPendingOrder.safeParse({ ...pending, code: 'TK123' }).success).toBe(false);
    expect(Object.keys(MyPendingOrder.shape)).not.toContain('reviewType');
    expect(Object.keys(MyPendingOrder.shape)).not.toContain('paidAmount');
    // Story 7.1: `event.ended` bắt buộc (cùng nghĩa `BuyerOrderView.event.ended`).
    expect(MyPendingOrder.parse({ ...pending, event: { ...pending.event, ended: true } }).event.ended).toBe(true);
    expect(MyPendingOrder.safeParse({ ...pending, event: { ...EVENT, venue: null } }).success).toBe(false);
  });
});

describe('MyTicketDetail', () => {
  it('Vé hợp lệ: có QR và token chia sẻ, kèm biên nhận', () => {
    expect(MyTicketDetail.parse(detail)).toEqual(detail);
  });

  it('Vé hủy / đã sang lịch sử: QR và token null; Đơn 0đ có tổng 0', () => {
    const cancelled = {
      ...detail,
      status: 'cancelled',
      eventCancelled: true,
      qr: null,
      shareToken: null,
      receipt: { ...detail.receipt, items: [{ name: 'Vé tham dự', unitPrice: 0, quantity: 1, amount: 0 }], totalAmount: 0 },
    };
    expect(MyTicketDetail.parse(cancelled)).toEqual(cancelled);
    // Story 7.2: `refundPending` bắt buộc, boolean.
    expect(MyTicketDetail.parse({ ...cancelled, refundPending: true }).refundPending).toBe(true);
    const { refundPending: _pending, ...noPending } = cancelled;
    expect(MyTicketDetail.safeParse(noPending).success).toBe(false);
    const { refundRecorded: _recorded, ...noRecorded } = cancelled;
    expect(MyTicketDetail.safeParse(noRecorded).success).toBe(false);
    expect(MyTicketDetail.parse({ ...detail, ended: true, qr: null, shareToken: null }).ended).toBe(true);
    expect(MyTicketDetail.safeParse({ ...detail, qr: 'abc' }).success).toBe(false);
    expect(MyTicketDetail.safeParse({ ...detail, shareToken: 'ngan' }).success).toBe(false);
    expect(MyTicketDetail.parse({ ...detail, receipt: { ...detail.receipt, paidAt: null } }).receipt.paidAt).toBeNull();
  });
});
