import { randomInt, randomUUID } from 'node:crypto';
import {
  BuyerEmailKind,
  decodeEventOrderCursor,
  ErrorResponse,
  EventOrderRefundResult,
  EventRefundList,
  eventOrderRefundApiPath,
  eventRefundsApiPath,
  eventRefundsExportApiPath,
  formatVnFileStamp,
  formatVnTimestamp,
  IDEMPOTENCY_KEY_HEADER,
  JobQueue,
  ORDER_CODE_ALPHABET,
  Permission,
  type BuyerOrderView,
  type ReviewAction,
} from '@tickee/contracts';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sendBuyerEmail, type BuyerEmailSender } from '../../src/modules/ordering/buyer-email-jobs.js';
import {
  EVENT_CANCELLED_REFUND,
  EVENT_CANCELLED_REFUND_QUESTION,
  EVENT_CANCELLED_REFUNDED,
} from '../../src/modules/ordering/buyer-email.js';
import { ORDER_REVIEW_ITEMS, OrderReviewDecisions, type OrderReviewItemReader } from '../../src/modules/ordering/index.js';
import { EventRefundsService } from '../../src/modules/reporting/event-refunds.service.js';
import { TicketsService } from '../../src/modules/ticketing/index.js';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import type { AccessContext } from '../../src/platform/access/index.js';
import { DATABASE, type Database } from '../../src/platform/db/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { REALTIME_CHANNEL } from '../../src/platform/realtime/index.js';
import { databaseUrl, TEST_WEB_ORIGIN } from '../helpers.js';
import { createHarness, FakeEmailTransport, signUp, type Harness } from '../identity/harness.js';
import { MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';
import {
  eventOnSale,
  ipnKeyOf,
  orderBody,
  type Org,
  paidReadyOrg,
  parseOrder,
  type PayoutSpec,
  postOrder,
  resetOrderRateLimit,
  type SaleEvent,
  type User,
  viewOrder,
} from '../ordering/order-fixtures.js';
import { orderState, postIpn } from '../payment/ipn-fixtures.js';
import { sleep } from '../platform/sse-client.js';
import {
  fakeAccount,
  fakeIpnPayload,
  signIpn,
  startTingeeFake,
  type FakeIpnPayload,
  type TingeeFake,
} from '../tingee-fake/server.js';

/*
 * Story 7.2, FR-33, AD-28: danh sách hoàn tiền của Sự kiện đã hủy (`GET …/refunds`, `GET …/refunds/export`) và "Đã hoàn
 * tay" phần 1 (`POST …/orders/:code/refund`), trên Postgres thật và Tingee fake (Đơn thật đi qua đặt Đơn, IPN, thao tác
 * Cần xử lý, hủy Sự kiện). Mọi dòng của I/O Matrix; cách ly BTC; CSV (BOM, chống injection, cột, audit, lô); job Sheet,
 * audit, tín hiệu cùng `tx` và rollback; nhánh `rejected` của 4.4 không đổi; `refundPending` của Trang Đơn và Chi tiết
 * Vé; email hủy dựng sau khi hoàn; `order_changed` khi đóng mục của Đơn thuộc Sự kiện đã hủy.
 */

const MAIN: TingeeCredential = { clientId: 'tg-refunds-main-72a1', secretToken: 'tg-refunds-main-secret-Hk4Lm6Np8' };
const account = fakeAccount({ accountName: 'VO THANH TAM' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 300_000;
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const CSV_HEADER = ['Tên người mua', 'SĐT', 'Email', 'Số tiền', 'Khoản', 'Mã Đơn', 'Thời gian thanh toán'];

let fake: TingeeFake;
let h: Harness;
let org: Org;
let ipnKey: string;
let boss: PgBoss;
let db: Database;
let reviewItems: OrderReviewItemReader;
let listener: pg.Client;
/** Mọi tín hiệu realtime đã commit (kết nối `LISTEN` riêng của test). */
const signals: Record<string, unknown>[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [{ ...MAIN, accounts: [account] }] });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  org = await paidReadyOrg(h, { name: 'CLB Đạp xe Thủ Đức', credential: MAIN, payout: PAYOUT });
  ipnKey = await ipnKeyOf(h, org.orgId);
  boss = h.app.get<PgBoss>(BOSS);
  db = h.app.get<Database>(DATABASE);
  reviewItems = h.app.get<OrderReviewItemReader>(ORDER_REVIEW_ITEMS);
  listener = new pg.Client({ connectionString: databaseUrl() });
  await listener.connect();
  listener.on('notification', (message) => signals.push(JSON.parse(message.payload ?? '{}') as Record<string, unknown>));
  await listener.query(`LISTEN ${REALTIME_CHANNEL}`);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  await listener.end();
  await h.close();
  await fake.close();
});

// ---------------------------------------------------------------------------------------------------------------
// Dựng dữ liệu
// ---------------------------------------------------------------------------------------------------------------

/** Sự kiện mới đã mở bán: Hạng vé có phí (thứ nhất) và Hạng vé 0đ (thứ hai). */
const saleEvent = (target: Org = org) =>
  eventOnSale(target, [
    { name: 'Vé thường', price: PRICE, capacity: 50 },
    { name: 'Vé mời', price: 0, capacity: 50 },
  ]);

interface Placed {
  code: string;
  orderId: string;
  total: number;
  buyer: User;
}

/** Người mua mới đặt 1 Vé của Hạng vé `tier` (0: có phí, Đơn `pending` có link; 1: 0đ, `paid`). */
async function place(sale: SaleEvent, tier: 0 | 1 = 0, name?: string): Promise<Placed> {
  const buyer = await signUp(h);
  const res = await postOrder(
    h,
    buyer,
    sale.event.slug,
    orderBody([{ ticketTypeId: sale.tiers[tier]!.id, quantity: 1 }], name ? { buyer: { name, phone: '0912 345 678', gender: 'male', age: 30 } } : {}),
  );
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  return { code: order.code, orderId: (await orderState(h, order.code)).id, total: order.totalAmount, buyer };
}

/** IPN `success` đã ký cho mã `code`: 200. */
async function ipn(code: string, amount: number, overrides: FakeIpnPayload = {}): Promise<FakeIpnPayload> {
  const payload = fakeIpnPayload(code, amount, overrides);
  await postIpn(h, ipnKey, signIpn(MAIN.secretToken, payload)).expect(200);
  return payload;
}

const pay = (placed: Pick<Placed, 'code' | 'total'>, amount = placed.total) => ipn(placed.code, amount);

const strayCode = () =>
  `TK${Array.from({ length: 8 }, () => ORDER_CODE_ALPHABET[randomInt(ORDER_CODE_ALPHABET.length)]).join('')}`;

/** Id mục Cần xử lý của khoản tiền `payload`. */
async function itemIdOf(payload: FakeIpnPayload): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    `SELECT r.id FROM review_items r JOIN payment_events e ON e.id = r.payment_event_id
      WHERE e.provider_transaction_code = $1`,
    [payload.providerTransactionCode],
  );
  expect(rows).toHaveLength(1);
  return rows[0]!.id;
}

/** Thao tác trên mục Cần xử lý qua HTTP (Owner): 200. */
async function act(itemId: string, action: ReviewAction, body: object = {}): Promise<void> {
  const res = await h.http
    .post(`/v1/orgs/${org.orgId}/review-items/${itemId}/${action}`)
    .set('cookie', org.owner.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
    .send(action === 'dismiss' ? { reason: 'Đã gọi khách', ...body } : body);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

async function cancelOk(eventId: string, target: Org = org): Promise<void> {
  const res = await h.http.post(`/v1/orgs/${target.orgId}/events/${eventId}/cancel`).set('cookie', target.owner.cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

// ---------------------------------------------------------------------------------------------------------------
// Gọi API và đọc trạng thái
// ---------------------------------------------------------------------------------------------------------------

const listPath = (eventId: string, cursor?: string, orgId = org.orgId) =>
  `/v1${eventRefundsApiPath(orgId, eventId, cursor === undefined ? {} : { cursor })}`;
const exportPath = (eventId: string, orgId = org.orgId) => `/v1${eventRefundsExportApiPath(orgId, eventId)}`;
const refundPath = (eventId: string, code: string, orgId = org.orgId) =>
  `/v1${eventOrderRefundApiPath(orgId, eventId, code)}`;

async function listOf(eventId: string, cookie = org.owner.cookie, cursor?: string): Promise<EventRefundList> {
  const res = await h.http.get(listPath(eventId, cursor)).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return EventRefundList.parse(res.body);
}

const refund = (eventId: string, code: string, key: string | null = randomUUID(), cookie = org.owner.cookie) => {
  const req = h.http.post(refundPath(eventId, code)).set('cookie', cookie);
  return key === null ? req : req.set(IDEMPOTENCY_KEY_HEADER, key);
};

async function refundOk(eventId: string, code: string, key?: string): Promise<EventOrderRefundResult> {
  const res = await refund(eventId, code, key);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return EventOrderRefundResult.parse(res.body);
}

async function errorOf(res: { status: number; body: unknown }, status: number): Promise<string> {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return ErrorResponse.parse(res.body).error.code;
}

interface OrderDbRow {
  status: string;
  cancel_reason: string | null;
  paid_amount: string | null;
}

async function orderDbRow(orderId: string): Promise<OrderDbRow> {
  const { rows } = await h.db.pool.query<OrderDbRow>(
    'SELECT status, cancel_reason, paid_amount FROM orders WHERE id = $1',
    [orderId],
  );
  return rows[0]!;
}

async function refundAuditsOf(orderId: string) {
  const { rows } = await h.db.pool.query<{ actor_user_id: string | null; organization_id: string }>(
    `SELECT actor_user_id, organization_id FROM audit_events
      WHERE action = 'order.refunded' AND target_type = 'order' AND target_id = $1`,
    [orderId],
  );
  return rows;
}

async function exportAuditsOf(eventId: string) {
  const { rows } = await h.db.pool.query<{ actor_user_id: string | null; organization_id: string; changed_fields: string[] }>(
    `SELECT actor_user_id, organization_id, changed_fields FROM audit_events
      WHERE action = 'event_refunds.exported' AND target_type = 'event' AND target_id = $1`,
    [eventId],
  );
  return rows;
}

/** Số kết nối của api đang chờ khóa (như `ipn-concurrency.test.ts`). */
async function waitingOnLocks(): Promise<number> {
  const { rows } = await h.db.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'tickee-api' AND wait_event_type = 'Lock'`,
  );
  return rows[0]!.n;
}

const sheetJobsOf = async (orderId: string) =>
  (await boss.findJobs(JobQueue.INTEGRATION_SHEET_ROW_CHANGED, { data: { orderId } })).length;

const signalsOf = (orgId = org.orgId) => signals.filter((s) => s.organizationId === orgId);

const ownerCtx = (target: Org = org): AccessContext => ({
  userId: target.owner.userId,
  organizationId: target.orgId,
  isOwner: true,
  eventPermissions: new Map(),
});

const view = async (placed: Pick<Placed, 'code' | 'buyer'>): Promise<BuyerOrderView> =>
  (await viewOrder(h, placed.code));

/** Dòng của Đơn `code` trong danh sách (dạng gọn để so). */
const linesOf = (list: EventRefundList, code: string) =>
  list.orders
    .find((order) => order.code === code)
    ?.lines.map((line) =>
      line.kind === 'order'
        ? { kind: line.kind, amount: line.amount }
        : { kind: line.kind, reviewType: line.reviewType, amount: line.amount, itemId: line.itemId },
    );

/**
 * Sự kiện đã hủy của I/O Matrix dòng 1: Đơn A `paid` 300.000đ có thêm mục `duplicate_payment` 300.000đ; Đơn B `pending`
 * (lệnh hủy chuyển `cancelled`, không `paid_amount`) có mục `event_cancelled` 200.000đ (tiền về sau khi hủy); Đơn C
 * `refunded` (lệch tiền → Từ chối → Đã hoàn tay, trước khi hủy); Đơn D 0đ; một mục `unmatched` của BTC.
 */
async function mixedEvent() {
  const sale = await saleEvent();
  const a = await place(sale);
  const aPaid = await pay(a);
  const aDuplicate = await itemIdOf(await pay(a));
  const c = await place(sale);
  const cItem = await itemIdOf(await pay(c, c.total + 5_000));
  await act(cItem, 'reject');
  await act(cItem, 'refund');
  const d = await place(sale, 1);
  const b = await place(sale);
  const unmatched = await itemIdOf(await ipn(strayCode(), 120_000));
  await cancelOk(sale.event.id);
  const bItem = await itemIdOf(await pay(b, 200_000));
  return { sale, a, aPaid, aDuplicate, b, bItem, c, d, unmatched };
}

// ---------------------------------------------------------------------------------------------------------------
// Danh sách
// ---------------------------------------------------------------------------------------------------------------

describe('GET …/events/:eventId/refunds', () => {
  it('danh sách đủ loại: A hai dòng (Tiền Đơn + Thanh toán trùng), B một dòng (Sự kiện đã hủy); C refunded, D 0đ, unmatched không có; n = 2', async () => {
    const { sale, a, aPaid, aDuplicate, b, bItem, c, d } = await mixedEvent();
    expect(await orderDbRow(a.orderId)).toMatchObject({ status: 'cancelled', cancel_reason: 'event_cancelled' });
    expect(await orderDbRow(b.orderId)).toMatchObject({ status: 'cancelled', paid_amount: null });
    const list = await listOf(sale.event.id);
    expect(list.summary).toEqual({ orders: 2, amount: PRICE + PRICE + 200_000, refundedOrders: 1 });
    // Mới nhất trước: B đặt sau A.
    expect(list.orders.map((o) => o.code)).toEqual([b.code, a.code]);
    expect(linesOf(list, a.code)).toEqual([
      { kind: 'order', amount: PRICE },
      { kind: 'review_item', reviewType: 'duplicate_payment', amount: PRICE, itemId: aDuplicate },
    ]);
    expect(linesOf(list, b.code)).toEqual([
      { kind: 'review_item', reviewType: 'event_cancelled', amount: 200_000, itemId: bItem },
    ]);
    const orderA = list.orders.find((o) => o.code === a.code)!;
    expect(orderA).toMatchObject({
      buyerName: 'Nguyễn Văn An',
      buyerPhone: '+84912345678',
      buyerEmail: a.buyer.email,
      status: 'cancelled',
      cancelReason: 'event_cancelled',
    });
    // Thời điểm dòng phần 1 là `paid_at` của Đơn (lúc Tingee báo).
    const orderLine = orderA.lines[0]!;
    expect(Date.parse(orderLine.at)).toBe(Date.parse(aPaid.paidAt as string));
    for (const placed of [c, d]) expect(linesOf(list, placed.code)).toBeUndefined();
    // Không id nội bộ của Đơn.
    const text = JSON.stringify(list);
    for (const placed of [a, b, c, d]) expect(text).not.toContain(placed.orderId);
    expect(list.nextCursor).toBeNull();
  });

  it('kịch bản AC 7.1: review lệch tiền → Ghép đủ → paid → hủy → hai dòng (Tiền Đơn + mục lệch tiền); "Đã hoàn tay" mục lệch tiền → còn một dòng phần 1', async () => {
    const sale = await saleEvent();
    const placed = await place(sale);
    const mismatch = await itemIdOf(await pay(placed, 100_000));
    const unmatched = await itemIdOf(await ipn(strayCode(), placed.total));
    await act(unmatched, 'match', { orderCode: placed.code });
    expect(await orderDbRow(placed.orderId)).toMatchObject({ status: 'paid', paid_amount: String(placed.total) });
    await cancelOk(sale.event.id);
    expect(linesOf(await listOf(sale.event.id), placed.code)).toEqual([
      { kind: 'order', amount: placed.total },
      { kind: 'review_item', reviewType: 'amount_mismatch', amount: 100_000, itemId: mismatch },
    ]);
    await act(mismatch, 'refund');
    const list = await listOf(sale.event.id);
    expect(linesOf(list, placed.code)).toEqual([{ kind: 'order', amount: placed.total }]);
    expect(list.summary).toEqual({ orders: 1, amount: placed.total, refundedOrders: 0 });
  });

  it('Sự kiện chưa hủy → 409 EVENT_NOT_CANCELLED; lạ hoặc sai dạng → 403 NOT_A_MEMBER (guard, kể cả với Owner); cursor hỏng → 400', async () => {
    const sale = await saleEvent();
    expect(await errorOf(await h.http.get(listPath(sale.event.id)).set('cookie', org.owner.cookie), 409)).toBe(
      'EVENT_NOT_CANCELLED',
    );
    for (const eventId of [randomUUID(), 'khong-phai-uuid']) {
      expect(await errorOf(await h.http.get(listPath(eventId)).set('cookie', org.owner.cookie), 403)).toBe(
        'NOT_A_MEMBER',
      );
    }
    await cancelOk(sale.event.id);
    expect(await errorOf(await h.http.get(listPath(sale.event.id, 'hong')).set('cookie', org.owner.cookie), 400)).toBe(
      'VALIDATION_FAILED',
    );
    // Chưa có khoản nào: n = 0, chưa hoàn Đơn nào.
    expect(await listOf(sale.event.id)).toEqual({
      summary: { orders: 0, amount: 0, refundedOrders: 0 },
      orders: [],
      nextCursor: null,
    });
  });

  it('phân trang 50 Đơn (cursor như tab Đơn): mọi trang ghép lại đủ Đơn, mới nhất trước, không lặp; summary trên mọi Đơn', async () => {
    const sale = await saleEvent();
    const placed: Placed[] = [];
    for (let i = 0; i < 5; i += 1) placed.push(await place(sale));
    for (const p of placed.slice(0, 3)) await pay(p);
    await cancelOk(sale.event.id);
    for (const p of placed.slice(3)) await pay(p, 50_000);
    const service = h.app.get(EventRefundsService);
    const codes: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: EventRefundList = await service.list(
        ownerCtx(),
        sale.event.id,
        cursor === null ? {} : { cursor: decodeEventOrderCursor(cursor)! },
        2,
      );
      expect(page.summary).toEqual({ orders: 5, amount: 3 * PRICE + 2 * 50_000, refundedOrders: 0 });
      expect(page.orders.length).toBeLessThanOrEqual(2);
      codes.push(...page.orders.map((o) => o.code));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null);
    expect(pages).toBe(3);
    expect(codes).toEqual(placed.map((p) => p.code).reverse());
    // Qua HTTP: trang mặc định 50 chứa cả 5; cursor của tab Đơn dùng được.
    const all = await listOf(sale.event.id);
    expect(all.orders.map((o) => o.code)).toEqual(codes);
    const first = await service.list(ownerCtx(), sale.event.id, {}, 2);
    const second = await listOf(sale.event.id, org.owner.cookie, first.nextCursor!);
    expect(second.orders.map((o) => o.code)).toEqual(codes.slice(2));
  });

  it('Thành viên có orders.view xem và xuất được; đánh dấu đã hoàn cần review_queue.handle; CTV của Sự kiện (bộ scanner) → 403 FORBIDDEN_ROLE; Thành viên Sự kiện khác cùng BTC → 403 NOT_A_MEMBER; chưa đăng nhập → 401', async () => {
    const sale = await saleEvent();
    const placed = await place(sale);
    await pay(placed);
    await cancelOk(sale.event.id);
    const manager = await signUpEventMember(h, sale.event.id, MANAGER);
    const viewer = await signUpEventMember(h, sale.event.id, [Permission.ORDERS_VIEW]);
    const handler = await signUpEventMember(h, sale.event.id, [Permission.REVIEW_QUEUE_HANDLE]);
    const checker = await signUpEventMember(h, sale.event.id, SCANNER);
    const elsewhere = await signUpEventMember(h, (await saleEvent()).event.id, MANAGER);

    // Đọc và xuất: `orders.view`.
    for (const user of [manager, viewer]) {
      expect((await listOf(sale.event.id, user.cookie)).orders.map((o) => o.code)).toEqual([placed.code]);
      const exported = await h.http.get(exportPath(sale.event.id)).set('cookie', user.cookie);
      expect(exported.status).toBe(200);
      expect(exported.text).toContain(placed.code);
    }
    for (const path of [listPath(sale.event.id), exportPath(sale.event.id)]) {
      for (const [user, code] of [
        [checker, 'FORBIDDEN_ROLE'],
        [handler, 'FORBIDDEN_ROLE'],
        [elsewhere, 'NOT_A_MEMBER'],
      ] as const) {
        const res = await h.http.get(path).set('cookie', user.cookie);
        expect(await errorOf(res, 403), path).toBe(code);
        expect(res.text).not.toContain(placed.code);
      }
      await h.http.get(path).expect(401);
    }

    // Đánh dấu đã hoàn: `review_queue.handle`. Người chỉ xem Đơn, CTV → FORBIDDEN_ROLE; Đơn không đổi.
    const before = await orderDbRow(placed.orderId);
    for (const [user, code] of [
      [viewer, 'FORBIDDEN_ROLE'],
      [checker, 'FORBIDDEN_ROLE'],
      [elsewhere, 'NOT_A_MEMBER'],
    ] as const) {
      const denied = await refund(sale.event.id, placed.code, randomUUID(), user.cookie);
      expect(await errorOf(denied, 403)).toBe(code);
    }
    expect(await orderDbRow(placed.orderId)).toEqual(before);
    expect(await refundAuditsOf(placed.orderId)).toEqual([]);
    // Thành viên chỉ có `review_queue.handle` đánh dấu được; audit ghi đúng người.
    expect((await refund(sale.event.id, placed.code, randomUUID(), handler.cookie)).status).toBe(200);
    expect(await refundAuditsOf(placed.orderId)).toEqual([
      { actor_user_id: handler.userId, organization_id: org.orgId },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// "Đã hoàn tay" phần 1
// ---------------------------------------------------------------------------------------------------------------

describe('POST …/orders/:code/refund', () => {
  it('hoàn phần 1: A → refunded (giữ cancel_reason), còn dòng duplicate_payment, n vẫn 2; cùng tx một job Sheet, một audit order.refunded, order_changed + event_orders_changed', async () => {
    const { sale, a, aDuplicate } = await mixedEvent();
    const sheetBefore = await sheetJobsOf(a.orderId);
    const signalsBefore = signalsOf().length;
    expect(await refundOk(sale.event.id, a.code.toLowerCase())).toEqual({ code: a.code, status: 'refunded' });
    expect(await orderDbRow(a.orderId)).toMatchObject({
      status: 'refunded',
      cancel_reason: 'event_cancelled',
      paid_amount: String(PRICE),
    });
    expect(await sheetJobsOf(a.orderId)).toBe(sheetBefore + 1);
    expect(await refundAuditsOf(a.orderId)).toEqual([{ actor_user_id: org.owner.userId, organization_id: org.orgId }]);
    const ids = { id: a.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf().slice(signalsBefore), { timeout: 2_000 })
      .toEqual(
        expect.arrayContaining([
          { type: 'order_changed', ...ids },
          { type: 'event_orders_changed', ...ids },
        ]),
      );
    const list = await listOf(sale.event.id);
    expect(linesOf(list, a.code)).toEqual([
      { kind: 'review_item', reviewType: 'duplicate_payment', amount: PRICE, itemId: aDuplicate },
    ]);
    expect(list.orders.find((o) => o.code === a.code)?.status).toBe('refunded');
    expect(list.summary).toEqual({ orders: 2, amount: PRICE + 200_000, refundedOrders: 2 });
    // Mục của Đơn vẫn mở.
    const { rows } = await h.db.pool.query('SELECT status FROM review_items WHERE id = $1', [aDuplicate]);
    expect(rows).toEqual([{ status: 'open' }]);
  });

  it('hoàn lặp (cùng hay khác khóa) khi đã refunded → 200 trạng thái hiện tại, không audit, không job, không tín hiệu', async () => {
    const { sale, a } = await mixedEvent();
    const key = randomUUID();
    await refundOk(sale.event.id, a.code, key);
    const sheetBefore = await sheetJobsOf(a.orderId);
    await sleep(200);
    const signalsBefore = signalsOf().length;
    for (const again of [key, randomUUID()]) {
      expect(await refundOk(sale.event.id, a.code, again)).toEqual({ code: a.code, status: 'refunded' });
    }
    expect(await refundAuditsOf(a.orderId)).toHaveLength(1);
    expect(await sheetJobsOf(a.orderId)).toBe(sheetBefore);
    await sleep(300);
    expect(signalsOf().slice(signalsBefore)).toEqual([]);
  });

  it('hai lệnh cùng lúc trên cùng Đơn (chờ cùng một khóa dòng) → cả hai 200; một CAS thắng: một audit, một job Sheet', async () => {
    const { sale, a } = await mixedEvent();
    const sheetBefore = await sheetJobsOf(a.orderId);
    // Giữ khóa dòng Đơn ở kết nối riêng tới khi cả hai lệnh đang chờ khóa, để hai transaction chắc chắn chồng nhau.
    const client = await h.db.pool.connect();
    let results: Awaited<ReturnType<typeof refund>>[];
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM orders WHERE id = $1 FOR UPDATE', [a.orderId]);
      const pending = Promise.all([refund(sale.event.id, a.code), refund(sale.event.id, a.code)]);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(2);
      await client.query('COMMIT');
      results = await pending;
    } finally {
      client.release();
    }
    for (const res of results) {
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(EventOrderRefundResult.parse(res.body)).toEqual({ code: a.code, status: 'refunded' });
    }
    expect(await refundAuditsOf(a.orderId)).toHaveLength(1);
    expect(await sheetJobsOf(a.orderId)).toBe(sheetBefore + 1);
  });

  it('không đủ điều kiện: B (paid_amount null), D (0đ) → 409 ORDER_REFUND_NOT_ALLOWED; Đơn paid của Sự kiện chưa hủy → 409 EVENT_NOT_CANCELLED; không đổi gì', async () => {
    const { sale, b, d } = await mixedEvent();
    for (const placed of [b, d]) {
      const before = await orderDbRow(placed.orderId);
      const sheetBefore = await sheetJobsOf(placed.orderId);
      expect(await errorOf(await refund(sale.event.id, placed.code), 409), placed.code).toBe('ORDER_REFUND_NOT_ALLOWED');
      expect(await orderDbRow(placed.orderId)).toEqual(before);
      expect(await sheetJobsOf(placed.orderId)).toBe(sheetBefore);
      expect(await refundAuditsOf(placed.orderId)).toEqual([]);
    }

    const open = await saleEvent();
    const paid = await place(open);
    await pay(paid);
    expect(await errorOf(await refund(open.event.id, paid.code), 409)).toBe('EVENT_NOT_CANCELLED');
    expect(await orderDbRow(paid.orderId)).toMatchObject({ status: 'paid', cancel_reason: null });
    expect(await refundAuditsOf(paid.orderId)).toEqual([]);
  });

  it('mã lạ, sai dạng, hoặc Đơn của Sự kiện khác cùng BTC → 404 ORDER_NOT_FOUND', async () => {
    const { sale } = await mixedEvent();
    const other = await saleEvent();
    const otherPaid = await place(other);
    await pay(otherPaid);
    await cancelOk(other.event.id);
    for (const code of [strayCode(), 'khong-phai-ma', otherPaid.code]) {
      expect(await errorOf(await refund(sale.event.id, code), 404), code).toBe('ORDER_NOT_FOUND');
    }
    expect(await orderDbRow(otherPaid.orderId)).toMatchObject({ status: 'cancelled' });
  });

  it('thiếu hay sai Idempotency-Key → 400 VALIDATION_FAILED trước mọi kiểm của service (guard quyền theo Sự kiện vẫn chạy trước); không đổi gì', async () => {
    const { sale, a } = await mixedEvent();
    for (const key of [null, 'khong-phai-uuid']) {
      expect(await errorOf(await refund(sale.event.id, a.code, key), 400), String(key)).toBe('VALIDATION_FAILED');
      // Sự kiện lạ: guard chặn trước khi đọc header (Story 10.1), kể cả với Owner.
      expect(await errorOf(await refund(randomUUID(), a.code, key), 403), String(key)).toBe('NOT_A_MEMBER');
    }
    expect(await orderDbRow(a.orderId)).toMatchObject({ status: 'cancelled' });
    expect(await refundAuditsOf(a.orderId)).toEqual([]);
  });

  it('BTC khác: Owner BTC A gọi Sự kiện/Đơn thật của BTC B qua /v1/orgs/A/… → 403 NOT_A_MEMBER (guard: Sự kiện không thuộc :orgId); Sự kiện, Đơn của B không đổi, không audit', async () => {
    const orgB = await paidReadyOrg(h, { name: 'BTC B hoàn tiền' });
    const saleB = await eventOnSale(orgB, [{ name: 'Vé mời', price: 0, capacity: 10 }]);
    const buyerB = await signUp(h);
    const res = await postOrder(h, buyerB, saleB.event.slug, orderBody([{ ticketTypeId: saleB.tiers[0]!.id, quantity: 1 }]));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const codeB = parseOrder(res.body).code;
    const orderB = (await orderState(h, codeB)).id;
    await cancelOk(saleB.event.id, orgB);
    const before = await orderDbRow(orderB);

    expect(await errorOf(await refund(saleB.event.id, codeB), 403)).toBe('NOT_A_MEMBER');
    for (const path of [listPath(saleB.event.id), exportPath(saleB.event.id)]) {
      expect(await errorOf(await h.http.get(path).set('cookie', org.owner.cookie), 403), path).toBe('NOT_A_MEMBER');
    }
    // Đơn của B qua Sự kiện đã hủy của chính A → 404 ORDER_NOT_FOUND.
    const { sale } = await mixedEvent();
    expect(await errorOf(await refund(sale.event.id, codeB), 404)).toBe('ORDER_NOT_FOUND');
    expect(await orderDbRow(orderB)).toEqual(before);
    expect(await refundAuditsOf(orderB)).toEqual([]);
    expect(await exportAuditsOf(saleB.event.id)).toEqual([]);
  });

  it('hết dòng: hoàn phần 1 và đóng mọi mục ("Đã hoàn tay", "Bỏ qua") → n = 0, refundedOrders đếm Đơn đã hoàn', async () => {
    const { sale, a, aDuplicate, b, bItem } = await mixedEvent();
    await refundOk(sale.event.id, a.code);
    await act(aDuplicate, 'refund');
    expect((await listOf(sale.event.id)).summary.orders).toBe(1);
    await act(bItem, 'dismiss');
    const list = await listOf(sale.event.id);
    expect(list).toEqual({ summary: { orders: 0, amount: 0, refundedOrders: 2 }, orders: [], nextCursor: null });
    // B chỉ có mục (không phần 1): đóng mục không đổi Đơn.
    expect(await orderDbRow(b.orderId)).toMatchObject({ status: 'cancelled', cancel_reason: 'event_cancelled' });
  });

  it('lỗi giữa transaction sau CAS → rollback: Đơn giữ cancelled, không job Sheet, không audit, không tín hiệu', async () => {
    const { sale, a } = await mixedEvent();
    const decisions = h.app.get(OrderReviewDecisions);
    await decisions.ready();
    const sheetBefore = await sheetJobsOf(a.orderId);
    await sleep(200);
    const signalsBefore = signalsOf().length;
    await expect(
      db.transaction(async (tx) => {
        const refunded = await decisions.refund(tx, {
          orderId: a.orderId,
          organizationId: org.orgId,
          actorUserId: org.owner.userId,
          eventId: sale.event.id,
        });
        expect(refunded).toBe(true);
        throw new Error('rollback thử');
      }),
    ).rejects.toThrow('rollback thử');
    expect(await orderDbRow(a.orderId)).toMatchObject({ status: 'cancelled', cancel_reason: 'event_cancelled' });
    expect(await sheetJobsOf(a.orderId)).toBe(sheetBefore);
    expect(await refundAuditsOf(a.orderId)).toEqual([]);
    await sleep(300);
    expect(signalsOf().slice(signalsBefore)).toEqual([]);
    // Lần sau thành công bình thường.
    await refundOk(sale.event.id, a.code);
  });

  it('nhánh rejected của 4.4 không đổi: refund không eventId không chạm Đơn event_cancelled; có eventId chỉ nhận Đơn của đúng Sự kiện', async () => {
    const { sale, a } = await mixedEvent();
    const other = await saleEvent();
    const decisions = h.app.get(OrderReviewDecisions);
    await decisions.ready();
    const decision = { orderId: a.orderId, organizationId: org.orgId, actorUserId: org.owner.userId };
    expect(await db.transaction((tx) => decisions.refund(tx, decision))).toBe(false);
    expect(await db.transaction((tx) => decisions.refund(tx, { ...decision, eventId: other.event.id }))).toBe(false);
    expect(await orderDbRow(a.orderId)).toMatchObject({ status: 'cancelled' });
    expect(await refundAuditsOf(a.orderId)).toEqual([]);
    expect(await db.transaction((tx) => decisions.refund(tx, { ...decision, eventId: sale.event.id }))).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------------------------------------------

/** Bộ đọc CSV RFC 4180 tối thiểu cho test (như test CSV tab Đơn). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else cell += c;
  }
  expect(cell === '' && row.length === 0, 'file kết thúc bằng CRLF').toBe(true);
  return rows;
}

async function exportOf(eventId: string, cookie = org.owner.cookie) {
  const res = await h.http.get(exportPath(eventId)).set('cookie', cookie).responseType('blob');
  const bytes = res.body as Buffer;
  expect(res.status, bytes.toString('utf8')).toBe(200);
  expect(bytes.subarray(0, 3).equals(BOM), 'file bắt đầu bằng BOM').toBe(true);
  const text = bytes.subarray(3).toString('utf8');
  const [header, ...rows] = parseCsv(text);
  return { text, header: header!, rows, headers: res.headers as Record<string, string> };
}

describe('GET …/refunds/export', () => {
  it('AC: tên "=HYPERLINK(...)" bị vô hiệu công thức; BOM, mỗi khoản một dòng (cột Người mua, SĐT, Email, Số tiền, Khoản, Mã Đơn, Thời gian thanh toán); tên file hoan-tien-<slug>-<giờ VN>.csv; một audit event_refunds.exported', async () => {
    const sale = await saleEvent();
    const evil = '=HYPERLINK("http://x.vn","Bấm")';
    const a = await place(sale, 0, evil);
    await pay(a);
    await pay(a);
    const b = await place(sale, 0, '+1 Trần, "Bình"');
    await cancelOk(sale.event.id);
    await pay(b, 200_000);
    const before = Date.now();
    const exported = await exportOf(sale.event.id);
    expect(exported.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(exported.headers['cache-control']).toBe('no-store');
    const filename = /attachment; filename="([^"]+)"/.exec(exported.headers['content-disposition']!)?.[1];
    expect(filename).toMatch(new RegExp(`^hoan-tien-${sale.event.slug}-\\d{8}-\\d{4}\\.csv$`));
    expect([formatVnFileStamp(new Date(before)), formatVnFileStamp(new Date())]).toContain(
      filename!.slice(`hoan-tien-${sale.event.slug}-`.length, -'.csv'.length),
    );
    expect(exported.header).toEqual(CSV_HEADER);
    // B mới hơn A: B (một dòng), rồi A (Tiền Đơn, Thanh toán trùng).
    expect(exported.rows).toEqual([
      ["'+1 Trần, \"Bình\"", '0912 345 678', b.buyer.email, '200000', 'Sự kiện đã hủy', b.code, expect.any(String)],
      [`'${evil}`, '0912 345 678', a.buyer.email, String(PRICE), 'Tiền Đơn', a.code, expect.any(String)],
      [`'${evil}`, '0912 345 678', a.buyer.email, String(PRICE), 'Thanh toán trùng', a.code, expect.any(String)],
    ]);
    // Ô nguy hiểm được bọc ngoặc kép (có dấu phẩy, ngoặc kép) và thêm `'` ở đầu.
    expect(exported.text).toContain(`"'=HYPERLINK(""http://x.vn"",""Bấm"")"`);
    for (const row of exported.rows) expect(row[6]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(await exportAuditsOf(sale.event.id)).toEqual([
      { actor_user_id: org.owner.userId, organization_id: org.orgId, changed_fields: [] },
    ]);
    // Không id nội bộ hay id mục trong file.
    for (const id of [a.orderId, b.orderId]) expect(exported.text).not.toContain(id);
  });

  it('thời điểm dòng phần 2 = paid_at của khoản tiền, không có thì received_at (danh sách và ô CSV); khoản không rõ số tiền: summary.amount không tính, ô Số tiền trống', async () => {
    const sale = await saleEvent();
    const older = await place(sale);
    const noPaidAt = await place(sale);
    const unknown = await place(sale);
    await cancelOk(sale.event.id);
    const olderPaidAt = '2026-11-20T01:02:03.000Z';
    const olderItem = await itemIdOf(await ipn(older.code, 60_000, { paidAt: olderPaidAt }));
    const noPaidAtPayload = await ipn(noPaidAt.code, 70_000, { paidAt: null });
    const noPaidAtItem = await itemIdOf(noPaidAtPayload);
    const { rows: received } = await h.db.pool.query<{ paid_at: Date | null; received_at: Date }>(
      'SELECT paid_at, received_at FROM payment_events WHERE provider_transaction_code = $1',
      [noPaidAtPayload.providerTransactionCode],
    );
    expect(received[0]!.paid_at).toBeNull();
    const receivedAt = received[0]!.received_at;
    // Tingee không báo số tiền: IPN không tạo được khoản này (schema bắt buộc `paidAmount`), chèn thẳng bằng SQL.
    const { rows: inserted } = await h.db.pool.query<{ id: string }>(
      `WITH e AS (
         INSERT INTO payment_events (organization_id, order_id, kind, status, provider_order_id, provider_transaction_code,
                                     paid_amount, paid_at)
         VALUES ($1, $2, 'payment', 'success', $3, 'tg-unknown-' || gen_random_uuid(), NULL, $4)
         RETURNING id
       )
       INSERT INTO review_items (organization_id, order_id, payment_event_id, type)
       SELECT $1, $2, id, 'event_cancelled' FROM e RETURNING id`,
      [org.orgId, unknown.orderId, unknown.code, olderPaidAt],
    );
    const unknownItem = inserted[0]!.id;

    const list = await listOf(sale.event.id);
    expect(list.summary).toEqual({ orders: 3, amount: 60_000 + 70_000, refundedOrders: 0 });
    const lineOf = (code: string) => list.orders.find((o) => o.code === code)!.lines;
    expect(lineOf(older.code)).toEqual([
      { kind: 'review_item', itemId: olderItem, reviewType: 'event_cancelled', amount: 60_000, at: olderPaidAt },
    ]);
    expect(lineOf(noPaidAt.code)).toEqual([
      {
        kind: 'review_item',
        itemId: noPaidAtItem,
        reviewType: 'event_cancelled',
        amount: 70_000,
        at: receivedAt.toISOString(),
      },
    ]);
    expect(lineOf(unknown.code)).toEqual([
      { kind: 'review_item', itemId: unknownItem, reviewType: 'event_cancelled', amount: null, at: olderPaidAt },
    ]);

    const exported = await exportOf(sale.event.id);
    // Mới nhất trước: unknown, noPaidAt, older; cột Số tiền (3), Mã Đơn (5), Thời gian thanh toán (6).
    expect(exported.rows.map((r) => [r[5], r[3], r[6]])).toEqual([
      [unknown.code, '', formatVnTimestamp(olderPaidAt)],
      [noPaidAt.code, '70000', formatVnTimestamp(receivedAt)],
      [older.code, '60000', formatVnTimestamp(olderPaidAt)],
    ]);
    expect(formatVnTimestamp(olderPaidAt)).toBe('2026-11-20 08:02:03');
  });

  it('Sự kiện chưa hủy → 409 EVENT_NOT_CANCELLED dạng JSON, không audit; Sự kiện lạ → 403 NOT_A_MEMBER (guard)', async () => {
    const sale = await saleEvent();
    const res = await h.http.get(exportPath(sale.event.id)).set('cookie', org.owner.cookie);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(await errorOf(res, 409)).toBe('EVENT_NOT_CANCELLED');
    expect(await exportAuditsOf(sale.event.id)).toEqual([]);
    expect(await errorOf(await h.http.get(exportPath(randomUUID())).set('cookie', org.owner.cookie), 403)).toBe(
      'NOT_A_MEMBER',
    );
  });

  it('Sự kiện đã hủy không còn khoản nào → BOM + hàng tiêu đề; mỗi lần xuất một audit', async () => {
    const sale = await saleEvent();
    await cancelOk(sale.event.id);
    for (let i = 1; i <= 2; i += 1) {
      const exported = await exportOf(sale.event.id);
      expect(exported.header).toEqual(CSV_HEADER);
      expect(exported.rows).toEqual([]);
      expect(await exportAuditsOf(sale.event.id)).toHaveLength(i);
    }
  });

  it('theo lô (cỡ lô 2, 5 Đơn): mọi khoản đúng một dòng, cùng thứ tự với danh sách', async () => {
    const sale = await saleEvent();
    const placed: Placed[] = [];
    for (let i = 0; i < 5; i += 1) placed.push(await place(sale));
    for (const p of placed) await pay(p);
    await pay(placed[2]!);
    await cancelOk(sale.event.id);
    const csv = await h.app.get(EventRefundsService).exportCsv(ownerCtx(), sale.event.id, new Date(), 2);
    let text = '';
    for await (const chunk of csv.chunks) text += chunk;
    const [, ...rows] = parseCsv(text.slice(1));
    const expected = [...placed].reverse().flatMap((p) => (p === placed[2] ? [p.code, p.code] : [p.code]));
    expect(rows.map((r) => r[5])).toEqual(expected);
    expect(rows.filter((r) => r[4] === 'Thanh toán trùng').map((r) => r[5])).toEqual([placed[2]!.code]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Người mua sau khi hoàn
// ---------------------------------------------------------------------------------------------------------------

describe('Người mua: refundPending, email hủy, order_changed', () => {
  const sender = (email: FakeEmailTransport): BuyerEmailSender => ({
    db: h.db,
    email,
    tickets: h.app.get(TicketsService),
    reviewItems,
    webOrigin: TEST_WEB_ORIGIN,
  });

  it('Trang Đơn: refundPending true tới khi Đơn hết dòng; đóng mục phát order_changed; email hủy dựng sau khi hoàn ghi đã ghi nhận hoàn tiền', async () => {
    const { sale, a, aDuplicate, b, bItem } = await mixedEvent();
    const email = new FakeEmailTransport();
    const send = (orderId: string) => sendBuyerEmail(sender(email), { kind: BuyerEmailKind.EVENT_CANCELLED, orderId });

    expect(await view(a)).toMatchObject({ buyerStatus: 'event_cancelled', moneyReceived: true, refundPending: true });
    expect(await view(b)).toMatchObject({ moneyReceived: true, refundPending: true });
    expect(await send(a.orderId)).toBe('sent');
    expect(email.sent.at(-1)!.text).toContain(EVENT_CANCELLED_REFUND);

    // Phần 1 hoàn, mục trùng tiền còn mở: vẫn còn dòng.
    await refundOk(sale.event.id, a.code);
    expect(await view(a)).toMatchObject({ refundPending: true });

    // Đóng mục của Đơn thuộc Sự kiện đã hủy: order_changed + event_orders_changed trong cùng tx.
    await sleep(200);
    let signalsBefore = signalsOf().length;
    await act(aDuplicate, 'refund');
    const idsA = { id: a.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf().slice(signalsBefore), { timeout: 2_000 })
      .toEqual(
        expect.arrayContaining([
          { type: 'order_changed', ...idsA },
          { type: 'event_orders_changed', ...idsA },
        ]),
      );
    expect(await view(a)).toMatchObject({ buyerStatus: 'event_cancelled', moneyReceived: true, refundPending: false });
    // Email hủy dựng lúc gửi (gửi muộn, retry SMTP): câu đã ghi nhận hoàn tiền.
    expect(await send(a.orderId)).toBe('sent');
    const refunded = email.sent.at(-1)!;
    expect(refunded.text).toContain(EVENT_CANCELLED_REFUNDED);
    expect(refunded.text).not.toContain(EVENT_CANCELLED_REFUND);
    expect(refunded.html).toContain('BTC đã ghi nhận hoàn tiền cho Đơn này.');

    expect(await view(a)).toMatchObject({ refundRecorded: true });

    // B chỉ có mục: "Bỏ qua" đóng dòng cuối mà không hoàn gì → không câu "đã ghi nhận hoàn tiền" (quyết định sau review).
    signalsBefore = signalsOf().length;
    await act(bItem, 'dismiss');
    const idsB = { id: b.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf().slice(signalsBefore), { timeout: 2_000 })
      .toEqual(expect.arrayContaining([{ type: 'order_changed', ...idsB }]));
    expect(await view(b)).toMatchObject({ moneyReceived: true, refundPending: false, refundRecorded: false });
    expect(await send(b.orderId)).toBe('sent');
    const dismissed = email.sent.at(-1)!;
    expect(dismissed.text).toContain(EVENT_CANCELLED_REFUND_QUESTION);
    expect(dismissed.text).not.toContain(EVENT_CANCELLED_REFUNDED);
    expect(dismissed.text).not.toContain(EVENT_CANCELLED_REFUND);
  });

  it('chỉ "Bỏ qua" và "Đã hoàn tay" + "Bỏ qua": refundRecorded chỉ khi có mục đóng với kết quả refunded', async () => {
    const sale = await saleEvent();
    const both = await place(sale);
    const dismissOnly = await place(sale);
    await cancelOk(sale.event.id);
    const bothRefund = await itemIdOf(await pay(both, 100_000));
    const bothDismiss = await itemIdOf(await pay(both, 50_000));
    const onlyDismiss = await itemIdOf(await pay(dismissOnly, 80_000));
    expect(await view(both)).toMatchObject({ refundPending: true, refundRecorded: false });

    // Còn mục open dù đã hoàn một mục: vẫn đang chờ hoàn.
    await act(bothRefund, 'refund');
    expect(await view(both)).toMatchObject({ refundPending: true, refundRecorded: true });
    await act(bothDismiss, 'dismiss');
    expect(await view(both)).toMatchObject({ moneyReceived: true, refundPending: false, refundRecorded: true });

    await act(onlyDismiss, 'dismiss');
    expect(await view(dismissOnly)).toMatchObject({ moneyReceived: true, refundPending: false, refundRecorded: false });
    expect(await orderDbRow(dismissOnly.orderId)).toMatchObject({ status: 'cancelled' });
    // Hết dòng: danh sách trống, chưa Đơn nào `refunded`.
    expect((await listOf(sale.event.id)).summary).toEqual({ orders: 0, amount: 0, refundedOrders: 0 });
  });

  it('Đơn 0đ có tiền về sau khi hủy: Trang Đơn refundPending true khi mục còn mở; "Đã hoàn tay" mục → refundPending false, refundRecorded true', async () => {
    const sale = await saleEvent();
    const free = await place(sale, 1);
    await cancelOk(sale.event.id);
    const item = await itemIdOf(await pay(free, 40_000));
    expect(await view(free)).toMatchObject({
      buyerStatus: 'event_cancelled',
      moneyReceived: true,
      refundPending: true,
      refundRecorded: false,
    });
    expect(linesOf(await listOf(sale.event.id), free.code)).toEqual([
      { kind: 'review_item', reviewType: 'event_cancelled', amount: 40_000, itemId: item },
    ]);
    await act(item, 'refund');
    expect(await view(free)).toMatchObject({ moneyReceived: true, refundPending: false, refundRecorded: true });
  });

  it('Sự kiện chưa hủy: refundPending luôn false; đóng mục trùng tiền của Đơn paid không phát order_changed', async () => {
    const sale = await saleEvent();
    const placed = await place(sale);
    await pay(placed);
    const duplicate = await itemIdOf(await pay(placed));
    expect(await view(placed)).toMatchObject({ buyerStatus: 'paid', refundPending: false, refundRecorded: false });
    await sleep(200);
    const signalsBefore = signalsOf().length;
    await act(duplicate, 'refund');
    const ids = { id: placed.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf().slice(signalsBefore), { timeout: 2_000 })
      .toEqual(expect.arrayContaining([{ type: 'event_orders_changed', ...ids }]));
    await sleep(200);
    expect(signalsOf().slice(signalsBefore)).not.toContainEqual({ type: 'order_changed', ...ids });
  });

  it('tiền về sau khi hủy cho Đơn cancelled (rejected): Đơn giữ nguyên, mục event_cancelled, có order_changed (refundPending đổi), không email hủy', async () => {
    const sale = await saleEvent();
    const rejected = await place(sale);
    const mismatch = await itemIdOf(await pay(rejected, 100_000));
    await act(mismatch, 'reject');
    await cancelOk(sale.event.id);
    expect(await orderDbRow(rejected.orderId)).toMatchObject({ status: 'cancelled', cancel_reason: 'rejected' });
    expect(await view(rejected)).toMatchObject({ buyerStatus: 'event_cancelled', refundPending: true });

    await sleep(200);
    const signalsBefore = signalsOf().length;
    const late = await itemIdOf(await pay(rejected, 90_000));
    const ids = { id: rejected.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf().slice(signalsBefore), { timeout: 2_000 })
      .toEqual(expect.arrayContaining([{ type: 'order_changed', ...ids }, { type: 'event_orders_changed', ...ids }]));
    expect(await orderDbRow(rejected.orderId)).toMatchObject({ status: 'cancelled', cancel_reason: 'rejected' });
    expect(linesOf(await listOf(sale.event.id), rejected.code)).toEqual([
      { kind: 'review_item', reviewType: 'amount_mismatch', amount: 100_000, itemId: mismatch },
      { kind: 'review_item', reviewType: 'event_cancelled', amount: 90_000, itemId: late },
    ]);
    expect(
      await boss.findJobs(JobQueue.ORDERING_SEND_BUYER_EMAIL, {
        data: { kind: BuyerEmailKind.EVENT_CANCELLED, orderId: rejected.orderId },
      }),
    ).toEqual([]);
  });

  it('tiền về sau khi hoàn (Đơn refunded của Sự kiện đã hủy): mục event_cancelled mới, refundPending lại true, có order_changed', async () => {
    const { sale, a, aDuplicate } = await mixedEvent();
    await refundOk(sale.event.id, a.code);
    await act(aDuplicate, 'refund');
    expect(await view(a)).toMatchObject({ refundPending: false });
    await sleep(200);
    const signalsBefore = signalsOf().length;
    const late = await itemIdOf(await pay(a, 70_000));
    const ids = { id: a.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf().slice(signalsBefore), { timeout: 2_000 })
      .toEqual(expect.arrayContaining([{ type: 'order_changed', ...ids }]));
    expect(await orderDbRow(a.orderId)).toMatchObject({ status: 'refunded' });
    expect(await view(a)).toMatchObject({ refundPending: true });
    expect(linesOf(await listOf(sale.event.id), a.code)).toEqual([
      { kind: 'review_item', reviewType: 'event_cancelled', amount: 70_000, itemId: late },
    ]);
  });
});
