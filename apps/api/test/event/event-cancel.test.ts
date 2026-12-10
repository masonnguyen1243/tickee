import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BuyerEmailKind,
  CreatedCheckerInvite,
  ErrorResponse,
  EventCancelPreview,
  EventDetail,
  IDEMPOTENCY_KEY_HEADER,
  JobQueue,
  Permission,
  RealtimeTopic,
  type BuyerOrderView,
  type BuyerTicket,
  type ReviewAction,
} from '@tickee/contracts';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelEvent } from '../../src/flows/index.js';
import { sendBuyerEmail, type BuyerEmailSender } from '../../src/modules/ordering/buyer-email-jobs.js';
import {
  EVENT_CANCELLED_MESSAGE,
  EVENT_CANCELLED_REFUND,
  EVENT_CANCELLED_TICKETS_VOID,
} from '../../src/modules/ordering/buyer-email.js';
import {
  EVENT_CANCELLED_QUEUE,
  eventCancelledJobId,
  EventCancelledWorker,
  fanOutEventCancelled,
} from '../../src/modules/ordering/event-cancelled-jobs.js';
import { ORDER_REVIEW_ITEMS, type OrderReviewItemReader } from '../../src/modules/ordering/index.js';
import { TicketsService } from '../../src/modules/ticketing/index.js';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import type { AccessContext } from '../../src/platform/access/index.js';
import { DATABASE, type Database } from '../../src/platform/db/index.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS, childJobId } from '../../src/platform/jobs/index.js';
import { REALTIME_CHANNEL } from '../../src/platform/realtime/index.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../../src/platform/storage/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { TICKET_QR_KEYS, type TicketQrKeys } from '../../src/modules/ticketing/qr.js';
import { shareTokenOf } from '../../src/modules/ticketing/share-token.js';
import { databaseUrl, TEST_WEB_ORIGIN, uniquePhone, workerConfig, TEST_MASTER } from '../helpers.js';

// BTC của fixture đã `ready`: SĐT liên hệ phải duy nhất giữa các BTC `ready`.
const ORG_PHONE = uniquePhone();
import { createHarness, FakeEmailTransport, signUp, type Harness } from '../identity/harness.js';
import {
  eventOnSale,
  eventsPath,
  getOrder,
  inventory,
  ipnKeyOf,
  liveOrderPath,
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
import { listen, openSse, sleep, type SseClient } from '../platform/sse-client.js';
import { addEventMember, SCANNER, signUpEventMember, signUpMember } from '../support/event-members.js';
import {
  fakeAccount,
  fakeIpnPayload,
  fakeStatusIpnPayload,
  signIpn,
  startTingeeFake,
  type FakeIpnPayload,
  type TingeeFake,
} from '../tingee-fake/server.js';

/*
 * Story 7.1-a, FR-33, AD-27, AD-28: `POST /v1/orgs/:orgId/events/:eventId/cancel` (`flows.cancelEvent`) trên Postgres
 * thật và Tingee fake. Mọi dòng của I/O Matrix: hủy Sự kiện đang bán (Đơn mọi trạng thái, Vé đã check-in), Sự kiện ẩn
 * hoặc đã quá giờ kết thúc, trạng thái không hợp lệ, hai lệnh hủy cùng lúc, IPN chen lúc đang hủy, tiền về sau khi hủy
 * (Đơn `expired`, `refunded`), chặn sửa, route CTV, Owner quét Vé, job gốc chạy lại, rollback. Thêm: `held` sau khi hủy,
 * cách ly BTC (Sự kiện thật của BTC khác), Vé của Người mua đã trả tiền, tín hiệu realtime (LISTEN và stream SSE
 * thật, kể cả nhánh Sự kiện đã hủy của `markPaid`), job gốc `ordering.event-cancelled` (người nhận email, id cố định, mỗi
 * Đơn một job Sheet, nhiều lô), nội dung email hủy, worker thật (cấu hình queue, hủy qua HTTP tới email), `GET
 * …/cancel-preview`, `moneyReceived`. Đối soát bù sau khi hủy ở
 * `test/payment/reconciliation.test.ts`.
 */

const MAIN: TingeeCredential = { clientId: 'tg-cancel-main-7a1c', secretToken: 'tg-cancel-main-secret-Zx9Cv8Bn7' };
const account = fakeAccount({ accountName: 'LE THI MAI' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 150_000;
const ORG_NAME = 'CLB Bơi lội <Quận 7> & "Bạn"';

let fake: TingeeFake;
let h: Harness;
let org: Org;
let ipnKey: string;
let boss: PgBoss;
let db: Database;
let reviewItems: OrderReviewItemReader;
let http: Awaited<ReturnType<typeof listen>>;
let listener: pg.Client;
/** Mọi tín hiệu realtime đã commit (kết nối `LISTEN` riêng của test). */
const signals: Record<string, unknown>[] = [];
const streams: SseClient[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ master: TEST_MASTER, merchants: [{ ...MAIN, accounts: [account] }] });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  org = await paidReadyOrg(h, { name: ORG_NAME, credential: MAIN, payout: PAYOUT, fake });
  await h.db.pool.query(
    "UPDATE organizations SET contact_phone = $2, contact_email = 'btc@vidu.vn' WHERE id = $1",
    [org.orgId, ORG_PHONE],
  );
  ipnKey = await ipnKeyOf(h, org.orgId);
  boss = h.app.get<PgBoss>(BOSS);
  db = h.app.get<Database>(DATABASE);
  reviewItems = h.app.get<OrderReviewItemReader>(ORDER_REVIEW_ITEMS);
  http = await listen(h.app);
  listener = new pg.Client({ connectionString: databaseUrl() });
  await listener.connect();
  listener.on('notification', (message) => signals.push(JSON.parse(message.payload ?? '{}') as Record<string, unknown>));
  await listener.query(`LISTEN ${REALTIME_CHANNEL}`);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterEach(() => {
  for (const s of streams.splice(0)) s.close();
});
afterAll(async () => {
  await listener.end();
  await http.close();
  await h.close();
  await fake.close();
});

// ---------------------------------------------------------------------------------------------------------------
// Dựng dữ liệu
// ---------------------------------------------------------------------------------------------------------------

/** Sự kiện mới đã mở bán: Hạng vé có phí (thứ nhất) và Hạng vé 0đ (thứ hai). */
const saleEvent = () =>
  eventOnSale(org, [
    { name: 'Vé thường', price: PRICE, capacity: 20 },
    { name: 'Vé mời', price: 0, capacity: 20 },
  ]);

interface Placed {
  code: string;
  orderId: string;
  total: number;
  buyer: User;
  order: BuyerOrderView;
}

/** `buyer` (mặc định mới) đặt `quantity` Vé của Hạng vé thứ `tier` (0: có phí, Đơn `pending` có link; 1: 0đ, `paid`). */
async function place(sale: SaleEvent, tier: 0 | 1, quantity = 1, buyer?: User): Promise<Placed> {
  buyer ??= await signUp(h);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[tier]!.id, quantity }]));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  return { code: order.code, orderId: (await orderState(h, order.code)).id, total: order.totalAmount, buyer, order };
}

/** IPN đã ký tới URL IPN của BTC: 200. */
async function ipn(payload: FakeIpnPayload): Promise<FakeIpnPayload> {
  await postIpn(h, ipnKey, signIpn(MAIN.secretToken, payload)).expect(200);
  return payload;
}

const pay = (placed: Pick<Placed, 'code' | 'total'>, amount = placed.total) => ipn(fakeIpnPayload(placed.code, amount));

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

async function act(itemId: string, action: ReviewAction): Promise<void> {
  const res = await h.http
    .post(`/v1/orgs/${org.orgId}/review-items/${itemId}/${action}`)
    .set('cookie', org.owner.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
    .send({});
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

/** Vé của Đơn đã `paid` qua Trang Đơn (kèm Mã QR vé). */
async function ticketsOf(placed: Placed): Promise<BuyerTicket[]> {
  const res = await getOrder(h, placed.code);
    expect(res.status, res.text).toBe(200);
  return parseOrder(res.body).tickets;
}

const scan = (eventId: string, code: string, cookie = org.owner.cookie) =>
  h.http.post(`/v1/checkin/events/${eventId}/scans`).set('cookie', cookie).send({ code, scanId: randomUUID() });

interface RichEvent {
  sale: SaleEvent;
  /** `paid` có phí, 2 Vé, Vé 1 đã check-in. */
  paid: Placed;
  paidTickets: BuyerTicket[];
  /** `paid` 0đ, 1 Vé. */
  free: Placed;
  /** `paid` có phí, 1 Vé, cùng Người mua với `paid`. */
  paidAgain: Placed;
  /** `pending` 2 Vé (giữ chỗ). */
  pending: Placed;
  /** `review` (lệch tiền), mục `amount_mismatch` `open`. */
  review: Placed;
  reviewItemId: string;
  /** `expired` (IPN trạng thái `expired`). */
  expired: Placed;
  /** `refunded` (`rejected`: lệch tiền → Từ chối → Đã hoàn tay). */
  refunded: Placed;
  /** `held` của Hạng vé có phí trước khi đặt Đơn `pending`. */
  heldBefore: number;
}

/** Sự kiện đang bán có Đơn ở mọi trạng thái (AC 7.1 và dòng đầu I/O Matrix). */
async function richEvent(): Promise<RichEvent> {
  const sale = await saleEvent();
  const paid = await place(sale, 0, 2);
  await pay(paid);
  const paidTickets = await ticketsOf(paid);
  expect(paidTickets).toHaveLength(2);
  expect((await scan(sale.event.id, paidTickets[0]!.qr)).body).toMatchObject({ outcome: 'ok' });
  const free = await place(sale, 1, 1);
  expect(free.order.buyerStatus).toBe('paid');
  const paidAgain = await place(sale, 0, 1, paid.buyer);
  await pay(paidAgain);
  const review = await place(sale, 0, 1);
  const reviewItemId = await itemIdOf(await pay(review, review.total - 1_000));
  const expired = await place(sale, 0, 1);
  await ipn(fakeStatusIpnPayload(expired.code, expired.total, 'expired'));
  const refunded = await place(sale, 0, 1);
  const refundedItem = await itemIdOf(await pay(refunded, refunded.total + 5_000));
  await act(refundedItem, 'reject');
  await act(refundedItem, 'refund');
  const heldBefore = (await inventory(h, sale.tiers[0]!.id))!.held;
  const pending = await place(sale, 0, 2);
  expect((await inventory(h, sale.tiers[0]!.id))!.held).toBe(heldBefore + 2);
  const statuses = await orderRowsOf(sale.event.id);
  expect(Object.fromEntries([...statuses].map(([code, row]) => [code, row.status]))).toEqual({
    [paid.code]: 'paid',
    [free.code]: 'paid',
    [paidAgain.code]: 'paid',
    [pending.code]: 'pending',
    [review.code]: 'review',
    [expired.code]: 'expired',
    [refunded.code]: 'refunded',
  });
  return { sale, paid, paidTickets, free, paidAgain, pending, review, reviewItemId, expired, refunded, heldBefore };
}

// ---------------------------------------------------------------------------------------------------------------
// Đọc trạng thái
// ---------------------------------------------------------------------------------------------------------------

interface OrderDbRow {
  id: string;
  status: string;
  cancel_reason: string | null;
  paid_amount: string | null;
}

async function orderRowsOf(eventId: string): Promise<Map<string, OrderDbRow>> {
  const { rows } = await h.db.pool.query<OrderDbRow & { code: string }>(
    'SELECT code, id, status, cancel_reason, paid_amount FROM orders WHERE event_id = $1',
    [eventId],
  );
  return new Map(rows.map(({ code, ...row }) => [code, row]));
}

async function ticketRowsOf(eventId: string) {
  const { rows } = await h.db.pool.query<{ status: string; cancel_reason: string | null; checked_in: boolean }>(
    `SELECT status, cancel_reason, checked_in_at IS NOT NULL AS checked_in FROM tickets WHERE event_id = $1
      ORDER BY order_code, seq`,
    [eventId],
  );
  return rows;
}

async function eventStatusOf(eventId: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ status: string }>('SELECT status FROM events WHERE id = $1', [eventId]);
  return rows[0]!.status;
}

/** `held` mỗi Hạng vé bằng tổng Vé của Đơn `pending`; `sold` bằng số Vé đã phát (mọi trạng thái). */
async function expectInventoryInvariants(eventId: string): Promise<void> {
  const { rows } = await h.db.pool.query<{ capacity: number; sold: number; held: number; pending: number; issued: number }>(
    `SELECT i.capacity, i.sold, i.held,
            COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
                       WHERE oi.ticket_type_id = i.ticket_type_id AND o.status = 'pending'), 0)::int AS pending,
            (SELECT count(*)::int FROM tickets t WHERE t.ticket_type_id = i.ticket_type_id) AS issued
       FROM ticket_type_inventory i WHERE i.event_id = $1`,
    [eventId],
  );
  for (const row of rows) {
    expect(row.held).toBe(row.pending);
    expect(row.sold).toBe(row.issued);
    expect(row.sold + row.held).toBeLessThanOrEqual(row.capacity);
  }
}

const rootJobsOf = (eventId: string) => boss.findJobs(JobQueue.ORDERING_EVENT_CANCELLED, { data: { eventId } });

const cancelEmailJobsOf = (orderId: string) =>
  boss.findJobs(JobQueue.ORDERING_SEND_BUYER_EMAIL, { data: { kind: BuyerEmailKind.EVENT_CANCELLED, orderId } });

/** Job `sheet_row_changed` mà job gốc của Sự kiện tạo cho Đơn (id suy từ id job gốc). */
async function rootSheetJobsOf(eventId: string, orderId: string) {
  const jobs = await boss.findJobs(JobQueue.INTEGRATION_SHEET_ROW_CHANGED, { data: { orderId } });
  return jobs.filter((job) => job.id === childJobId(eventCancelledJobId(eventId), orderId));
}

const revalidateJobsOf = (slug: string) => boss.findJobs(JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE, { data: { slug } });

async function auditsOf(eventId: string) {
  const { rows } = await h.db.pool.query<{
    action: string;
    actor_user_id: string | null;
    organization_id: string;
    changed_fields: string[];
  }>(
    `SELECT action, actor_user_id, organization_id, changed_fields FROM audit_events
      WHERE target_type = 'event' AND target_id = $1 AND action = 'event.cancelled'`,
    [eventId],
  );
  return rows;
}

const signalsOf = (orgId: string) => signals.filter((s) => s.organizationId === orgId);

const cancelPath = (eventId: string, orgId = org.orgId) => `/v1/orgs/${orgId}/events/${eventId}/cancel`;
const cancel = (eventId: string, cookie = org.owner.cookie) => h.http.post(cancelPath(eventId)).set('cookie', cookie);

async function cancelOk(eventId: string, cookie?: string): Promise<EventDetail> {
  const res = await cancel(eventId, cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return EventDetail.parse(res.body);
}

async function cancelError(eventId: string, status: number) {
  const res = await cancel(eventId);
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return ErrorResponse.parse(res.body).error;
}

const view = async (placed: Pick<Placed, 'code' | 'buyer'>) =>
  (await viewOrder(h, placed.code));

async function previewOf(eventId: string, cookie = org.owner.cookie): Promise<EventCancelPreview> {
  const res = await h.http.get(`/v1/orgs/${org.orgId}/events/${eventId}/cancel-preview`).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return EventCancelPreview.parse(res.body);
}

async function waitingOnLocks(): Promise<number> {
  const { rows } = await h.db.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'tickee-api' AND wait_event_type = 'Lock'`,
  );
  return rows[0]!.n;
}

/** Stream SSE như `EventSource(url, { withCredentials: true })` từ web. */
async function live(path: string, cookie: string): Promise<SseClient> {
  const s = await openSse(http.baseUrl, path, { origin: TEST_WEB_ORIGIN, cookie });
  expect(s.status, s.text()).toBe(200);
  streams.push(s);
  return s;
}

const ownerCtx = (): AccessContext => ({
  userId: org.owner.userId,
  organizationId: org.orgId,
  isOwner: true,
  eventPermissions: new Map(),
});

// ---------------------------------------------------------------------------------------------------------------
// Lệnh hủy
// ---------------------------------------------------------------------------------------------------------------

describe('POST …/events/:eventId/cancel', () => {
  it('AC: Sự kiện đang bán (Đơn mọi trạng thái, Vé đã check-in) → 200 cancelled; Đơn, Vé, held, job gốc, audit, revalidate, tín hiệu, quét CANCELLED', async () => {
    const rich = await richEvent();
    const { sale } = rich;
    const ac = [rich.paid, rich.free, rich.paidAgain, rich.pending, rich.review];
    const orderStream = await live(await liveOrderPath(h, rich.paid.code), rich.paid.buyer.cookie);
    const checkinStream = await live(`/v1/checkin/events/${sale.event.id}/live`, org.owner.cookie);
    const overviewStream = await live(`/v1/orgs/${org.orgId}/events/${sale.event.id}/overview/live`, org.owner.cookie);
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    const before = signalsOf(org.orgId).length;

    const detail = await cancelOk(sale.event.id);
    expect(detail).toMatchObject({ id: sale.event.id, status: 'cancelled', slug: sale.event.slug });
    expect(await eventStatusOf(sale.event.id)).toBe('cancelled');

    // Đơn: pending/paid/review → cancelled (event_cancelled), paid_* giữ; expired, refunded (rejected) giữ nguyên.
    const rows = await orderRowsOf(sale.event.id);
    for (const placed of ac) {
      expect(rows.get(placed.code), placed.code).toMatchObject({ status: 'cancelled', cancel_reason: 'event_cancelled' });
    }
    expect(rows.get(rich.paid.code)!.paid_amount).toBe(String(rich.paid.total));
    expect(rows.get(rich.free.code)!.paid_amount).toBe('0');
    expect(rows.get(rich.pending.code)!.paid_amount).toBeNull();
    expect(rows.get(rich.expired.code)).toMatchObject({ status: 'expired', cancel_reason: null });
    expect(rows.get(rich.refunded.code)).toMatchObject({ status: 'refunded', cancel_reason: 'rejected' });

    // Vé: mọi Vé → cancelled (event_cancelled), kể cả Vé đã check-in (giữ checked_in_at).
    const tickets = await ticketRowsOf(sale.event.id);
    expect(tickets).toHaveLength(4);
    expect(tickets.every((t) => t.status === 'cancelled' && t.cancel_reason === 'event_cancelled')).toBe(true);
    expect(tickets.filter((t) => t.checked_in)).toHaveLength(1);

    // held về như trước khi đặt Đơn pending; sold giữ nguyên (Vé đã bán giữ suất).
    expect(await inventory(h, sale.tiers[0]!.id)).toMatchObject({ held: rich.heldBefore, sold: 3 });
    await expectInventoryInvariants(sale.event.id);

    // Mục Cần xử lý không đổi: mục lệch tiền vẫn open.
    const { rows: items } = await h.db.pool.query<{ status: string }>('SELECT status FROM review_items WHERE id = $1', [
      rich.reviewItemId,
    ]);
    expect(items[0]!.status).toBe('open');

    // Một job gốc (id cố định, payload chỉ id), một job revalidate, một audit (chỉ id và tên trường).
    const roots = await rootJobsOf(sale.event.id);
    expect(roots).toHaveLength(1);
    expect(roots[0]!.id).toBe(eventCancelledJobId(sale.event.id));
    expect(roots[0]!.data).toEqual({ eventId: sale.event.id });
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore + 1);
    expect(await auditsOf(sale.event.id)).toEqual([
      { action: 'event.cancelled', actor_user_id: org.owner.userId, organization_id: org.orgId, changed_fields: ['status'] },
    ]);
    // Không email từng Đơn trong `tx` hủy: job gốc lo.
    for (const placed of ac) expect(await cancelEmailJobsOf(placed.orderId)).toEqual([]);

    // Tín hiệu đã commit: order_changed cho mọi Đơn của Sự kiện (cả Đơn không đổi status), một event_orders_changed, một
    // event_checkins_changed, org_review_items_changed.
    await expect.poll(() => signalsOf(org.orgId).length - before).toBeGreaterThanOrEqual(10);
    await sleep(300);
    const after = signalsOf(org.orgId).slice(before);
    const allOrders = [...rows.values()].map((row) => row.id).sort();
    expect(
      after
        .filter((s) => s.type === RealtimeTopic.ORDER_CHANGED)
        .map((s) => s.id)
        .sort(),
    ).toEqual(allOrders);
    for (const s of after.filter((x) => x.type === RealtimeTopic.ORDER_CHANGED)) {
      expect(s).toEqual({ type: 'order_changed', id: s.id, organizationId: org.orgId, eventId: sale.event.id });
    }
    expect(after.filter((s) => s.type === RealtimeTopic.EVENT_ORDERS_CHANGED)).toEqual([
      { type: 'event_orders_changed', id: sale.event.id, organizationId: org.orgId, eventId: sale.event.id },
    ]);
    expect(after.filter((s) => s.type === RealtimeTopic.EVENT_CHECKINS_CHANGED)).toEqual([
      { type: 'event_checkins_changed', id: sale.event.id, organizationId: org.orgId, eventId: sale.event.id },
    ]);
    expect(after.filter((s) => s.type === RealtimeTopic.ORG_REVIEW_ITEMS_CHANGED)).toEqual([
      { type: 'org_review_items_changed', id: org.orgId, organizationId: org.orgId, eventId: sale.event.id },
    ]);
    expect(after).toHaveLength(allOrders.length + 3);

    // Stream Trang Đơn, Check-in và Tổng quan đang mở nhận tín hiệu.
    expect((await orderStream.waitForMessages(1, 2_000))[0]!.data).toEqual({ type: 'order_changed' });
    // Stream check-in của Owner nhận cả `event_orders_changed` (Story 6.2).
    await expect
      .poll(() => checkinStream.messages.map((m) => m.data), { timeout: 2_000 })
      .toContainEqual({ type: 'event_checkins_changed' });
    await overviewStream.waitForMessages(1, 2_000);

    // GET /v1/orders/:code?k= (mã truy cập) của cả 5 Đơn (và Đơn hết hạn, đã hoàn) → event_cancelled, không Vé.
    for (const placed of [...ac, rich.expired, rich.refunded]) {
      expect(await view(placed), placed.code).toMatchObject({ buyerStatus: 'event_cancelled', tickets: [] });
    }
    // moneyReceived: paid_amount > 0 hoặc có mục Cần xử lý; Đơn 0đ và Đơn chờ thì không.
    expect((await view(rich.paid)).moneyReceived).toBe(true);
    expect((await view(rich.review)).moneyReceived).toBe(true);
    expect((await view(rich.refunded)).moneyReceived).toBe(true);
    expect((await view(rich.free)).moneyReceived).toBe(false);
    expect((await view(rich.pending)).moneyReceived).toBe(false);
    expect((await view(rich.expired)).moneyReceived).toBe(false);

    // AC thứ nhất, Vé của hai Đơn đã trả tiền (`paid` và `paidAgain`): mọi Vé (kể cả Vé đã check-in) không còn mở được
    // bằng link chia sẻ (không Mã QR vé nào của Sự kiện đã hủy còn tới tay ai).
    const voided = (
      await h.db.pool.query<{ id: string; qr_key_version: number; share_version: number }>(
        'SELECT id, qr_key_version, share_version FROM tickets WHERE order_id = ANY($1::uuid[])',
        [[rich.paid.orderId, rich.paidAgain.orderId]],
      )
    ).rows;
    expect(voided).toHaveLength(3);
    for (const ticket of voided) {
      const token = shareTokenOf(h.app.get<TicketQrKeys>(TICKET_QR_KEYS, { strict: false }), ticket.id, ticket.qr_key_version, ticket.share_version);
      const shared = await h.http.get(`/v1/shared-tickets/${token}`).expect(404);
      expect(ErrorResponse.parse(shared.body).error.code, ticket.id).toBe('SHARED_TICKET_NOT_FOUND');
    }

    // Owner quét Vé (kể cả Vé đã check-in) → đỏ CANCELLED.
    for (const ticket of rich.paidTickets) {
      expect((await scan(sale.event.id, ticket.qr)).body).toEqual({ outcome: 'invalid', reason: 'CANCELLED' });
    }
  });

  it('Sự kiện ẩn, hoặc đang bán mà đã quá giờ kết thúc → hủy được (Quyết định 7)', async () => {
    const hidden = await saleEvent();
    await h.http.post(`${eventsPath(org, hidden.event.id)}/hide`).set('cookie', org.owner.cookie).expect(200);
    expect(await cancelOk(hidden.event.id)).toMatchObject({ status: 'cancelled' });

    const ended = await saleEvent();
    const free = await place(ended, 1, 1);
    await h.db.pool.query("UPDATE events SET effective_end_at = now() - interval '1 minute' WHERE id = $1", [ended.event.id]);
    expect(await cancelOk(ended.event.id)).toMatchObject({ status: 'cancelled' });
    expect((await orderRowsOf(ended.event.id)).get(free.code)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'event_cancelled',
    });
    expect((await ticketRowsOf(ended.event.id)).map((t) => t.status)).toEqual(['cancelled']);
  });

  it('nháp hoặc đã hủy → 409 EVENT_STATUS_CONFLICT kèm details.status; không đổi gì (không job, không audit)', async () => {
    const draft = EventDetail.parse(
      (
        await h.http
          .post(eventsPath(org))
          .set('cookie', org.owner.cookie)
          .send({ name: 'Nháp', startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' })
          .expect(201)
      ).body,
    );
    const error = await cancelError(draft.id, 409);
    expect(error).toMatchObject({ code: 'EVENT_STATUS_CONFLICT', details: { status: 'draft' } });
    expect(await eventStatusOf(draft.id)).toBe('draft');
    expect(await rootJobsOf(draft.id)).toEqual([]);
    expect(await auditsOf(draft.id)).toEqual([]);

    const sale = await saleEvent();
    await cancelOk(sale.event.id);
    const again = await cancelError(sale.event.id, 409);
    expect(again).toMatchObject({ code: 'EVENT_STATUS_CONFLICT', details: { status: 'cancelled' } });
    expect(await rootJobsOf(sale.event.id)).toHaveLength(1);
    expect(await auditsOf(sale.event.id)).toHaveLength(1);
  });

  it('Thành viên manager của Sự kiện hủy được; id lạ → 403 NOT_A_MEMBER (kể cả Owner); người ngoài không gọi được route BTC', async () => {
    const sale = await saleEvent();
    const manager = await signUpEventMember(h, sale.event.id);
    expect(await cancelOk(sale.event.id, manager.cookie)).toMatchObject({ status: 'cancelled' });
    expect((await auditsOf(sale.event.id))[0]!.actor_user_id).toBe(manager.userId);
    expect((await cancelError(randomUUID(), 403)).code).toBe('NOT_A_MEMBER');
    expect((await cancelError('khong-phai-uuid', 403)).code).toBe('NOT_A_MEMBER');
    const stranger = await signUp(h);
    const res = await cancel((await saleEvent()).event.id, stranger.cookie);
    expect(res.status).toBe(403);
    expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_A_MEMBER');
  });

  it('tách quyền: thiếu event.lifecycle (chỉ event.edit, hoặc mọi quyền khác) → 403 FORBIDDEN_ROLE ở cancel và cancel-preview, không đổi gì; chỉ event.lifecycle xem trước và hủy được; Sự kiện khác cùng BTC → 403 NOT_A_MEMBER', async () => {
    const sale = await saleEvent();
    const other = await saleEvent();
    const previewPath = (eventId: string) => `/v1/orgs/${org.orgId}/events/${eventId}/cancel-preview`;
    for (const permissions of [
      [Permission.EVENT_EDIT],
      [Permission.EVENT_EDIT, Permission.ORDERS_VIEW, Permission.REVIEW_QUEUE_HANDLE, Permission.CHECKERS_MANAGE],
    ]) {
      const user = await signUpEventMember(h, sale.event.id, permissions);
      for (const res of [await cancel(sale.event.id, user.cookie), await h.http.get(previewPath(sale.event.id)).set('cookie', user.cookie)]) {
        expect(res.status, JSON.stringify(res.body)).toBe(403);
        expect(ErrorResponse.parse(res.body).error).toMatchObject({
          code: 'FORBIDDEN_ROLE',
          details: { permission: 'event.lifecycle' },
        });
      }
    }
    expect(await eventStatusOf(sale.event.id)).toBe('published');
    expect(await rootJobsOf(sale.event.id)).toEqual([]);
    expect(await auditsOf(sale.event.id)).toEqual([]);

    const lifecycle = await signUpEventMember(h, sale.event.id, [Permission.EVENT_LIFECYCLE]);
    for (const res of [await cancel(other.event.id, lifecycle.cookie), await h.http.get(previewPath(other.event.id)).set('cookie', lifecycle.cookie)]) {
      expect(res.status, JSON.stringify(res.body)).toBe(403);
      expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_A_MEMBER');
    }
    expect(await eventStatusOf(other.event.id)).toBe('published');
    expect(await previewOf(sale.event.id, lifecycle.cookie)).toEqual({ validTickets: 0, emailBuyers: 0 });
    expect(await cancelOk(sale.event.id, lifecycle.cookie)).toMatchObject({ status: 'cancelled' });
    expect((await auditsOf(sale.event.id))[0]!.actor_user_id).toBe(lifecycle.userId);
  });

  it('hai lệnh hủy cùng lúc → một 200, một 409 EVENT_STATUS_CONFLICT; một job gốc, một audit', async () => {
    const sale = await saleEvent();
    await place(sale, 1, 1);
    const client = await h.db.pool.connect();
    let responses: Awaited<ReturnType<typeof cancel>>[];
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [sale.event.id]);
      const pending = Promise.all([cancel(sale.event.id), cancel(sale.event.id)]);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(2);
      await client.query('COMMIT');
      responses = await pending;
    } finally {
      client.release();
    }
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const loser = responses.find((r) => r.status === 409)!;
    expect(ErrorResponse.parse(loser.body).error).toMatchObject({
      code: 'EVENT_STATUS_CONFLICT',
      details: { status: 'cancelled' },
    });
    expect(await rootJobsOf(sale.event.id)).toHaveLength(1);
    expect(await auditsOf(sale.event.id)).toHaveLength(1);
  });

  it('hủy khi có nhiều Đơn pending ở hai Hạng vé: held mỗi Hạng vé về đúng, Đơn chờ hết hạn sau đó không nhả lần hai', async () => {
    const sale = await eventOnSale(org, [
      { name: 'Hạng A', price: PRICE, capacity: 10 },
      { name: 'Hạng B', price: 2 * PRICE, capacity: 10 },
    ]);
    const a1 = await place(sale, 0, 2);
    await place(sale, 0, 3);
    const b = await signUp(h);
    const res = await postOrder(h, b, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[1]!.id, quantity: 4 }]));
    expect(res.status).toBe(201);
    expect(await inventory(h, sale.tiers[0]!.id)).toMatchObject({ held: 5, sold: 0 });
    expect(await inventory(h, sale.tiers[1]!.id)).toMatchObject({ held: 4, sold: 0 });

    await cancelOk(sale.event.id);
    expect(await inventory(h, sale.tiers[0]!.id)).toMatchObject({ held: 0, sold: 0 });
    expect(await inventory(h, sale.tiers[1]!.id)).toMatchObject({ held: 0, sold: 0 });
    // IPN trạng thái `expired` tới sau: Đơn không còn `pending` → không nhả lần hai.
    await ipn(fakeStatusIpnPayload(a1.code, a1.total, 'expired'));
    expect((await orderRowsOf(sale.event.id)).get(a1.code)).toMatchObject({ status: 'cancelled' });
    expect(await inventory(h, sale.tiers[0]!.id)).toMatchObject({ held: 0 });
    await expectInventoryInvariants(sale.event.id);
  });

  it('IPN chen lúc đang hủy: markPaid chờ khóa của lệnh hủy rồi chạy sau → Đơn đã cancelled giữ nguyên, mục event_cancelled, email hủy', async () => {
    const sale = await saleEvent();
    const free = await place(sale, 1, 1);
    const pending = await place(sale, 0, 1);
    const client = await h.db.pool.connect();
    let cancelled: Awaited<ReturnType<typeof cancel>>;
    let ipnRes: Awaited<ReturnType<typeof postIpn>>;
    const payload = fakeIpnPayload(pending.code, pending.total);
    try {
      // Giữ khóa Vé: lệnh hủy khóa Sự kiện, hủy Đơn rồi chờ ở bước hủy Vé (vẫn giữ khóa Sự kiện).
      await client.query('BEGIN');
      await client.query('SELECT id FROM tickets WHERE order_id = $1 FOR UPDATE', [free.orderId]);
      const cancelling = cancel(sale.event.id).then((r) => r);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(1);
      // IPN cho Đơn pending: chờ khóa FOR SHARE của Sự kiện (lệnh hủy giữ FOR UPDATE).
      const paying = postIpn(h, ipnKey, signIpn(MAIN.secretToken, payload)).then((r) => r);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(2);
      await client.query('ROLLBACK');
      [cancelled, ipnRes] = await Promise.all([cancelling, paying]);
    } finally {
      client.release();
    }
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect(ipnRes.status).toBe(200);
    expect((await orderRowsOf(sale.event.id)).get(pending.code)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'event_cancelled',
      paid_amount: null,
    });
    expect(await orderState(h, pending.code)).toMatchObject({ tickets: 0 });
    const itemId = await itemIdOf(payload);
    const { rows } = await h.db.pool.query<{ type: string; order_id: string }>(
      'SELECT type, order_id FROM review_items WHERE id = $1',
      [itemId],
    );
    expect(rows[0]).toEqual({ type: 'event_cancelled', order_id: pending.orderId });
    expect(await cancelEmailJobsOf(pending.orderId)).toHaveLength(1);
    // held chỉ nhả một lần (bởi lệnh hủy).
    expect(await inventory(h, sale.tiers[0]!.id)).toMatchObject({ held: 0, sold: 0 });
    expect((await view(pending)).moneyReceived).toBe(true);
    await expectInventoryInvariants(sale.event.id);
  });

  it('cách ly: Owner BTC A gọi cancel và cancel-preview cho Sự kiện thật của BTC B qua /v1/orgs/A/… → 403 NOT_A_MEMBER; Sự kiện, Đơn, Vé của B không đổi', async () => {
    const orgB = await paidReadyOrg(h, { name: 'BTC B', fake });
    const saleB = await eventOnSale(orgB, [{ name: 'Vé mời', price: 0, capacity: 10 }]);
    const buyerB = await signUp(h);
    const res = await postOrder(h, buyerB, saleB.event.slug, orderBody([{ ticketTypeId: saleB.tiers[0]!.id, quantity: 2 }]));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const codeB = parseOrder(res.body).code;
    const ordersBefore = await orderRowsOf(saleB.event.id);
    const ticketsBefore = await ticketRowsOf(saleB.event.id);
    expect(ordersBefore.get(codeB)).toMatchObject({ status: 'paid', cancel_reason: null });
    expect(ticketsBefore.map((t) => t.status)).toEqual(['valid', 'valid']);

    const attempts = [
      () => h.http.post(cancelPath(saleB.event.id)).set('cookie', org.owner.cookie),
      () => h.http.get(`/v1/orgs/${org.orgId}/events/${saleB.event.id}/cancel-preview`).set('cookie', org.owner.cookie),
    ];
    for (const attempt of attempts) {
      const denied = await attempt();
      expect(denied.status, JSON.stringify(denied.body)).toBe(403);
      expect(ErrorResponse.parse(denied.body).error.code).toBe('NOT_A_MEMBER');
    }
    expect(await eventStatusOf(saleB.event.id)).toBe('published');
    expect(await orderRowsOf(saleB.event.id)).toEqual(ordersBefore);
    expect(await ticketRowsOf(saleB.event.id)).toEqual(ticketsBefore);
    expect(await rootJobsOf(saleB.event.id)).toEqual([]);
    expect(await auditsOf(saleB.event.id)).toEqual([]);
  });

  it('lỗi giữa transaction → rollback hết: Sự kiện, Đơn, Vé, held giữ nguyên; không job, không tín hiệu, không audit', async () => {
    const sale = await saleEvent();
    const free = await place(sale, 1, 1);
    const pending = await place(sale, 0, 2);
    const heldBefore = (await inventory(h, sale.tiers[0]!.id))!.held;
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    const before = signalsOf(org.orgId).length;
    // pg-boss ném lỗi ở lần enqueue cuối (revalidate trang công khai), sau mọi bước khác.
    const failing = new Proxy(boss, {
      get(target, property, receiver) {
        if (property === 'send') {
          return async (name: string, ...rest: unknown[]) => {
            if (name === JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE) throw new Error('enqueue lỗi thử');
            return (target.send as (...args: unknown[]) => Promise<unknown>).call(target, name, ...rest);
          };
        }
        const value: unknown = Reflect.get(target, property, receiver);
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const storage = h.app.get<ObjectStorage>(OBJECT_STORAGE);
    await expect(cancelEvent(db, failing, storage, ownerCtx(), sale.event.id)).rejects.toThrow('enqueue lỗi thử');

    expect(await eventStatusOf(sale.event.id)).toBe('published');
    const rows = await orderRowsOf(sale.event.id);
    expect(rows.get(free.code)).toMatchObject({ status: 'paid', cancel_reason: null });
    expect(rows.get(pending.code)).toMatchObject({ status: 'pending', cancel_reason: null });
    expect((await ticketRowsOf(sale.event.id)).map((t) => t.status)).toEqual(['valid']);
    expect((await inventory(h, sale.tiers[0]!.id))!.held).toBe(heldBefore);
    expect(await rootJobsOf(sale.event.id)).toEqual([]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore);
    expect(await auditsOf(sale.event.id)).toEqual([]);
    await sleep(300);
    expect(signalsOf(org.orgId).slice(before)).toEqual([]);

    // Lần sau thành công bình thường.
    await cancelOk(sale.event.id);
    expect(await rootJobsOf(sale.event.id)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Tiền về sau khi hủy
// ---------------------------------------------------------------------------------------------------------------

describe('tiền về sau khi hủy (markPaid, nhánh Sự kiện đã hủy)', () => {
  it('Đơn expired → cancelled (event_cancelled), mục event_cancelled, không Vé; job Sheet + email hủy cùng tx', async () => {
    const sale = await saleEvent();
    const expired = await place(sale, 0, 1);
    await ipn(fakeStatusIpnPayload(expired.code, expired.total, 'expired'));
    await cancelOk(sale.event.id);
    expect((await orderRowsOf(sale.event.id)).get(expired.code)).toMatchObject({ status: 'expired' });
    const sheetBefore = (
      await boss.findJobs(JobQueue.INTEGRATION_SHEET_ROW_CHANGED, { data: { orderId: expired.orderId } })
    ).length;
    const signalsBefore = signalsOf(org.orgId).length;

    const payload = await pay(expired);
    expect((await orderRowsOf(sale.event.id)).get(expired.code)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'event_cancelled',
      paid_amount: null,
    });
    expect(await orderState(h, expired.code)).toMatchObject({ tickets: 0 });
    await itemIdOf(payload);
    expect(await cancelEmailJobsOf(expired.orderId)).toHaveLength(1);
    expect(
      (await boss.findJobs(JobQueue.INTEGRATION_SHEET_ROW_CHANGED, { data: { orderId: expired.orderId } })).length,
    ).toBe(sheetBefore + 1);
    expect(await view(expired)).toMatchObject({ buyerStatus: 'event_cancelled', moneyReceived: true });
    // Tín hiệu cùng tx: order_changed + event_orders_changed của chính Đơn đó, org_review_items_changed của mục mới.
    const ids = { id: expired.orderId, organizationId: org.orgId, eventId: sale.event.id };
    await expect
      .poll(() => signalsOf(org.orgId).slice(signalsBefore), { timeout: 2_000 })
      .toEqual(
        expect.arrayContaining([
          { type: 'order_changed', ...ids },
          { type: 'event_orders_changed', ...ids },
          { type: 'org_review_items_changed', id: org.orgId, organizationId: org.orgId, eventId: sale.event.id },
        ]),
      );
  });

  it('Đơn cancelled (event_cancelled, từ pending) có tiền về: giữ nguyên, có order_changed (moneyReceived đổi), email hủy một lần dù nhiều khoản và job gốc chạy lại', async () => {
    const sale = await saleEvent();
    const pending = await place(sale, 0, 1);
    await cancelOk(sale.event.id);
    // Job gốc chạy trước: Đơn chưa có tiền về, chưa thuộc diện nhận.
    expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId: sale.event.id })).toEqual({ orders: 1, emails: 0 });
    expect(await cancelEmailJobsOf(pending.orderId)).toEqual([]);
    expect(await view(pending)).toMatchObject({ buyerStatus: 'event_cancelled', moneyReceived: false });
    const ids = { id: pending.orderId, organizationId: org.orgId, eventId: sale.event.id };

    for (let payment = 1; payment <= 2; payment++) {
      const signalsBefore = signalsOf(org.orgId).length;
      const payload = await pay(pending);
      expect((await orderRowsOf(sale.event.id)).get(pending.code), `khoản ${payment}`).toMatchObject({
        status: 'cancelled',
        cancel_reason: 'event_cancelled',
        paid_amount: null,
      });
      await itemIdOf(payload);
      expect(await cancelEmailJobsOf(pending.orderId), `khoản ${payment}`).toHaveLength(1);
      await expect
        .poll(() => signalsOf(org.orgId).slice(signalsBefore), { timeout: 2_000 })
        .toEqual(
          expect.arrayContaining([
            { type: 'order_changed', ...ids },
            { type: 'event_orders_changed', ...ids },
            { type: 'org_review_items_changed', id: org.orgId, organizationId: org.orgId, eventId: sale.event.id },
          ]),
        );
    }
    expect(await orderState(h, pending.code)).toMatchObject({ tickets: 0 });
    expect(await view(pending)).toMatchObject({ buyerStatus: 'event_cancelled', moneyReceived: true });
    // Job gốc chạy lại: Đơn giờ thuộc diện nhận, cùng id email nên không thêm job.
    expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId: sale.event.id })).toEqual({ orders: 1, emails: 1 });
    expect(await cancelEmailJobsOf(pending.orderId)).toHaveLength(1);
    await expectInventoryInvariants(sale.event.id);
  });

  it('Đơn refunded giữ nguyên, mục event_cancelled, không email hủy', async () => {
    const sale = await saleEvent();
    const refunded = await place(sale, 0, 1);
    const item = await itemIdOf(await pay(refunded, refunded.total - 2_000));
    await act(item, 'reject');
    await act(item, 'refund');
    await cancelOk(sale.event.id);
    const payload = await pay(refunded);
    expect((await orderRowsOf(sale.event.id)).get(refunded.code)).toMatchObject({
      status: 'refunded',
      cancel_reason: 'rejected',
    });
    const { rows } = await h.db.pool.query<{ type: string }>('SELECT type FROM review_items WHERE id = $1', [
      await itemIdOf(payload),
    ]);
    expect(rows[0]!.type).toBe('event_cancelled');
    expect(await cancelEmailJobsOf(refunded.orderId)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Job gốc và email hủy
// ---------------------------------------------------------------------------------------------------------------

describe('job gốc ordering.event-cancelled', () => {
  const sender = (email: FakeEmailTransport): BuyerEmailSender => ({
    db: h.db,
    email,
    tickets: h.app.get(TicketsService),
    reviewItems,
    webOrigin: TEST_WEB_ORIGIN,
  });

  it('AC: email đúng người nhận (Đơn có Vé, kể cả 0đ; Đơn review có tiền về), id cố định; mỗi Đơn event_cancelled một job Sheet; chạy lại không thêm', async () => {
    const rich = await richEvent();
    const { sale } = rich;
    await cancelOk(sale.event.id);

    const first = await fanOutEventCancelled(db, boss, reviewItems, { eventId: sale.event.id });
    // Đơn event_cancelled: paid, free, paidAgain, pending, review (expired, refunded không đổi nên không có).
    expect(first).toEqual({ orders: 5, emails: 4 });
    const recipients = [rich.paid, rich.free, rich.paidAgain, rich.review];
    for (const placed of recipients) {
      const jobs = await cancelEmailJobsOf(placed.orderId);
      expect(jobs, placed.code).toHaveLength(1);
      expect(jobs[0]!.data).toEqual({ kind: 'event_cancelled', orderId: placed.orderId });
    }
    for (const placed of [rich.pending, rich.expired, rich.refunded]) {
      expect(await cancelEmailJobsOf(placed.orderId), placed.code).toEqual([]);
    }
    for (const placed of [...recipients, rich.pending]) {
      const sheet = await rootSheetJobsOf(sale.event.id, placed.orderId);
      expect(sheet, placed.code).toHaveLength(1);
      expect(sheet[0]!.data).toEqual({ eventId: sale.event.id, orderId: placed.orderId });
    }
    for (const placed of [rich.expired, rich.refunded]) {
      expect(await rootSheetJobsOf(sale.event.id, placed.orderId)).toEqual([]);
    }

    // Chạy lại (retry): không thêm email, không thêm job Sheet.
    expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId: sale.event.id })).toEqual(first);
    for (const placed of recipients) expect(await cancelEmailJobsOf(placed.orderId)).toHaveLength(1);
    for (const placed of [...recipients, rich.pending]) {
      expect(await rootSheetJobsOf(sale.event.id, placed.orderId)).toHaveLength(1);
    }

    // Tiền về sau đó cho Đơn đã bị hủy từ pending: markPaid enqueue email cùng id; job gốc chạy lại không thêm.
    await pay(rich.pending);
    expect(await cancelEmailJobsOf(rich.pending.orderId)).toHaveLength(1);
    expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId: sale.event.id })).toEqual({
      orders: 5,
      emails: 5,
    });
    expect(await cancelEmailJobsOf(rich.pending.orderId)).toHaveLength(1);
  });

  it('AC: nội dung email hủy theo Đơn; Đơn không thuộc diện nhận hay không còn event_cancelled → skipped', async () => {
    const rich = await richEvent();
    await cancelOk(rich.sale.event.id);
    const email = new FakeEmailTransport();
    const send = (orderId: string) =>
      sendBuyerEmail(sender(email), { kind: BuyerEmailKind.EVENT_CANCELLED, orderId });
    const subject = `Sự kiện đã hủy · ${rich.sale.event.name}`;

    expect(await send(rich.paid.orderId)).toBe('sent');
    const paid = email.sent.at(-1)!;
    expect(paid.to).toBe(rich.paid.buyer.email);
    expect(paid.subject).toBe(subject);
    for (const line of [
      EVENT_CANCELLED_MESSAGE,
      `Sự kiện: ${rich.sale.event.name}`,
      `Mã Đơn: ${rich.paid.code}`,
      'Số tiền đã trả: 300.000đ',
      EVENT_CANCELLED_TICKETS_VOID,
      EVENT_CANCELLED_REFUND,
      `Liên hệ BTC: ${ORG_NAME}`,
      `SĐT: ${ORG_PHONE}`,
      'Email: btc@vidu.vn',
    ]) {
      expect(paid.text, line).toContain(line);
    }
    expect(paid.html).toContain('CLB Bơi lội &lt;Quận 7&gt; &amp; &quot;Bạn&quot;');
    expect(paid.text).not.toMatch(/xem-ve|http/);

    // Đơn có tiền về mà không có paid_amount (review): chỉ "BTC sẽ liên hệ hoàn tiền".
    expect(await send(rich.review.orderId)).toBe('sent');
    const review = email.sent.at(-1)!;
    expect(review.text).toContain(EVENT_CANCELLED_REFUND);
    expect(review.text).not.toContain('Số tiền đã trả');
    expect(review.text).not.toContain(EVENT_CANCELLED_TICKETS_VOID);

    // Đơn 0đ: chỉ báo Vé không còn hiệu lực.
    expect(await send(rich.free.orderId)).toBe('sent');
    const free = email.sent.at(-1)!;
    expect(free.text).toContain(EVENT_CANCELLED_TICKETS_VOID);
    expect(free.text).not.toContain(EVENT_CANCELLED_REFUND);
    expect(free.text).not.toContain('Số tiền đã trả');

    // Không thuộc diện nhận (pending chưa tiền về), không phải event_cancelled (expired, refunded rejected) → skipped.
    const sentBefore = email.sent.length;
    for (const placed of [rich.pending, rich.expired, rich.refunded]) {
      expect(await send(placed.orderId), placed.code).toBe('skipped');
    }
    expect(email.sent).toHaveLength(sentBefore);
  });

  it('nhiều lô (cỡ lô 2: 2 + 2 + 1 Đơn): mỗi Đơn event_cancelled đúng một job Sheet, mỗi Đơn thuộc diện nhận đúng một email; chạy lại với cỡ lô khác không sót, không trùng', async () => {
    const rich = await richEvent();
    const eventId = rich.sale.event.id;
    await cancelOk(eventId);
    const cancelled = [rich.paid, rich.free, rich.paidAgain, rich.pending, rich.review];
    const recipients = [rich.paid, rich.free, rich.paidAgain, rich.review];
    // Mọi id job Sheet có thể suy từ job gốc cho Đơn của Sự kiện (kể cả Đơn expired, refunded không được tạo job).
    const childIds = new Set([...(await orderRowsOf(eventId)).values()].map((row) => childJobId(eventCancelledJobId(eventId), row.id)));
    const rootSheetJobs = async () =>
      (await boss.findJobs(JobQueue.INTEGRATION_SHEET_ROW_CHANGED, { data: { eventId } })).filter((job) => childIds.has(job.id));

    const expectFannedOut = async () => {
      const jobs = await rootSheetJobs();
      expect(jobs.map((job) => (job.data as { orderId: string }).orderId).sort()).toEqual(
        cancelled.map((p) => p.orderId).sort(),
      );
      for (const placed of recipients) expect(await cancelEmailJobsOf(placed.orderId), placed.code).toHaveLength(1);
      for (const placed of [rich.pending, rich.expired, rich.refunded]) {
        expect(await cancelEmailJobsOf(placed.orderId), placed.code).toEqual([]);
      }
    };

    expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId }, 2)).toEqual({ orders: 5, emails: 4 });
    await expectFannedOut();
    // Cỡ lô 1, đúng bằng số Đơn (lô đầy rồi một câu đọc rỗng), mặc định: cùng kết quả, không thêm job nào.
    for (const size of [1, 5, undefined]) {
      expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId }, size), String(size)).toEqual({
        orders: 5,
        emails: 4,
      });
    }
    await expectFannedOut();
    await expect(fanOutEventCancelled(db, boss, reviewItems, { eventId }, 0)).rejects.toThrow(/Cỡ lô/);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Sau khi hủy: chặn sửa, route CTV, xem trước
// ---------------------------------------------------------------------------------------------------------------

describe('chặn sửa sau khi hủy (409 EVENT_CANCELLED)', () => {
  it('Hạng vé, câu hỏi form, giới hạn Vé/Đơn, thông tin Sự kiện, khôi phục CTV → 409, không đổi gì; thu hồi CTV vẫn được', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 20 }], {
      questions: [{ label: 'Cỡ áo', kind: 'text', required: false }],
    });
    const base = eventsPath(org, sale.event.id);
    const checkerA = await checkerOf(sale);
    const checkerB = await checkerOf(sale);
    const idA = await checkerIdOf(sale, checkerA);
    const idB = await checkerIdOf(sale, checkerB);
    await h.http.post(`${base}/checkers/${idB}/revoke`).set('cookie', org.owner.cookie).expect(204);
    await cancelOk(sale.event.id);

    const tier = sale.tiers[0]!;
    const question = sale.questions[0]!;
    const owner = org.owner.cookie;
    const attempts: [string, () => Promise<{ status: number; body: unknown }>][] = [
      [
        'thêm Hạng vé',
        () => h.http.post(`${base}/ticket-types`).set('cookie', owner).send({ name: 'Mới', price: 0, capacity: 5 }),
      ],
      [
        'sửa Hạng vé',
        () => h.http.patch(`${base}/ticket-types/${tier.id}`).set('cookie', owner).send({ name: 'Đổi', price: 0, capacity: 20 }),
      ],
      ['xóa Hạng vé', () => h.http.delete(`${base}/ticket-types/${tier.id}`).set('cookie', owner)],
      ['xóa Hạng vé lạ', () => h.http.delete(`${base}/ticket-types/${randomUUID()}`).set('cookie', owner)],
      [
        'thêm câu hỏi',
        () => h.http.post(`${base}/form/questions`).set('cookie', owner).send({ label: 'Mới', kind: 'text', required: false }),
      ],
      [
        'sửa câu hỏi',
        () =>
          h.http
            .patch(`${base}/form/questions/${question.id}`)
            .set('cookie', owner)
            .send({ label: 'Đổi', kind: 'text', required: true }),
      ],
      ['xóa câu hỏi', () => h.http.delete(`${base}/form/questions/${question.id}`).set('cookie', owner)],
      ['sắp xếp câu hỏi', () => h.http.put(`${base}/form/order`).set('cookie', owner).send({ questionIds: [question.id] })],
      ['giới hạn Vé/Đơn', () => h.http.patch(`${base}/order-limit`).set('cookie', owner).send({ maxTicketsPerOrder: 5 })],
      [
        'giới hạn Vé/Đơn không đổi',
        () =>
          h.http
            .patch(`${base}/order-limit`)
            .set('cookie', owner)
            .send({ maxTicketsPerOrder: sale.event.maxTicketsPerOrder }),
      ],
      [
        'sửa thông tin',
        () =>
          h.http
            .patch(base)
            .set('cookie', owner)
            .send({ name: 'Đổi tên', startsAt: sale.event.startsAt, endsAt: sale.event.endsAt, refundPolicy: 'Không hoàn.' }),
      ],
      ['khôi phục CTV', () => h.http.post(`${base}/checkers/${idB}/restore`).set('cookie', owner)],
      ['khôi phục CTV lạ', () => h.http.post(`${base}/checkers/${randomUUID()}/restore`).set('cookie', owner)],
      ['tạo link mời CTV', () => h.http.post(`${base}/checker-invite`).set('cookie', owner)],
    ];
    for (const [label, attempt] of attempts) {
      const res = await attempt();
      expect(res.status, `${label}: ${JSON.stringify(res.body)}`).toBe(409);
      // Story 11.4: khôi phục CTV theo luật cửa sổ quyền (quyền Soát vé đã hết khi Sự kiện đã hủy).
      const code = label.startsWith('khôi phục CTV') ? 'EVENT_ACCESS_WINDOW_CLOSED' : 'EVENT_CANCELLED';
      expect(ErrorResponse.parse(res.body).error.code, label).toBe(code);
    }

    // Không đổi gì.
    const tiers = await h.http.get(`${base}/ticket-types`).set('cookie', owner).expect(200);
    expect(tiers.body).toEqual([expect.objectContaining({ id: tier.id, name: tier.name, capacity: tier.capacity })]);
    const form = await h.http.get(`${base}/form`).set('cookie', owner).expect(200);
    expect(form.body.questions).toEqual([expect.objectContaining({ id: question.id, label: question.label })]);
    expect((await h.http.get(base).set('cookie', owner).expect(200)).body).toMatchObject({
      name: sale.event.name,
      maxTicketsPerOrder: sale.event.maxTicketsPerOrder,
    });
    const { rows } = await h.db.pool.query<{ id: string; status: string }>(
      'SELECT id, status FROM event_members WHERE event_id = $1',
      [sale.event.id],
    );
    expect(new Map(rows.map((r) => [r.id, r.status]))).toEqual(
      new Map([
        [idA, 'active'],
        [idB, 'revoked'],
      ]),
    );

    // Thu hồi CTV vẫn được.
    await h.http.post(`${base}/checkers/${idA}/revoke`).set('cookie', owner).expect(204);
  });

  it('khôi phục CTV khi Sự kiện vừa hủy vừa đã quá giờ kết thúc → 409 EVENT_ACCESS_WINDOW_CLOSED (Story 11.4); dòng CTV và audit không đổi', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 20 }]);
    const base = eventsPath(org, sale.event.id);
    const checkerId = await checkerIdOf(sale, await checkerOf(sale));
    await h.http.post(`${base}/checkers/${checkerId}/revoke`).set('cookie', org.owner.cookie).expect(204);
    await cancelOk(sale.event.id);
    await h.db.pool.query("UPDATE events SET effective_end_at = now() - interval '1 minute' WHERE id = $1", [sale.event.id]);
    const checkerRow = async () =>
      (
        await h.db.pool.query<{ status: string; revoked_by: string | null; revoked_at: Date | null }>(
          'SELECT status, revoked_by, revoked_at FROM event_members WHERE id = $1',
          [checkerId],
        )
      ).rows[0];
    const checkerAudits = async () =>
      (
        await h.db.pool.query<{ action: string }>(
          "SELECT action FROM audit_events WHERE target_type = 'event_member' AND target_id = $1 ORDER BY created_at, id",
          [checkerId],
        )
      ).rows.map((row) => row.action);
    const rowBefore = await checkerRow();
    expect(rowBefore).toMatchObject({ status: 'revoked', revoked_by: org.owner.userId });
    const auditsBefore = await checkerAudits();
    expect(auditsBefore.at(-1)).toBe('event_member.revoked');

    const res = await h.http.post(`${base}/checkers/${checkerId}/restore`).set('cookie', org.owner.cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(ErrorResponse.parse(res.body).error.code).toBe('EVENT_ACCESS_WINDOW_CLOSED');
    expect(await checkerRow()).toEqual(rowBefore);
    expect(await checkerAudits()).toEqual(auditsBefore);
  });
});

/** Token link mời mới của Sự kiện (Owner tạo link mới). */
async function inviteToken(sale: SaleEvent): Promise<string> {
  const res = await h.http
    .post(`/v1/orgs/${org.orgId}/events/${sale.event.id}/checker-invite`)
    .set('cookie', org.owner.cookie)
    .expect(201);
  return CreatedCheckerInvite.parse(res.body).token;
}

/** Tài khoản mới nhận lời mời CTV của Sự kiện. */
async function checkerOf(sale: SaleEvent): Promise<User> {
  const created = await signUp(h);
  const token = await inviteToken(sale);
  await h.http.post('/v1/checkin/invites/accept').set('cookie', created.cookie).send({ token }).expect(200);
  return created;
}

/**
 * Story 11.1: CTV có quyền thật phải là Tài khoản Thành viên của BTC (dòng của tài khoản Tickee nhận qua link không cho
 * quyền gì). Chèn thẳng dòng `event_members` bộ Soát vé (`invited_via = 'link'`) cho một Tài khoản Thành viên mới.
 */
async function memberCheckerOf(sale: SaleEvent): Promise<User> {
  const created = await signUpMember(h, org.orgId);
  await addEventMember(h, { eventId: sale.event.id, userId: created.userId, permissions: SCANNER, invitedVia: 'link' });
  return created;
}

async function checkerIdOf(sale: SaleEvent, user: User): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>('SELECT id FROM event_members WHERE event_id = $1 AND user_id = $2', [
    sale.event.id,
    user.userId,
  ]);
  return rows[0]!.id;
}

describe('route CTV khi Sự kiện đã hủy (Quyết định 3)', () => {
  it('CTV active → 403 CHECKIN_EVENT_CANCELLED (trước EVENT_ENDED) ở mọi route CTV; CTV revoked → EVENT_ACCESS_REVOKED; Owner vẫn vào, quét ra CANCELLED', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 20 }]);
    const free = await place(sale, 0, 1);
    const ticket = free.order.tickets[0]!;
    const active = await memberCheckerOf(sale);
    const revoked = await memberCheckerOf(sale);
    const base = eventsPath(org, sale.event.id);
    await h.http.post(`${base}/checkers/${await checkerIdOf(sale, revoked)}/revoke`).set('cookie', org.owner.cookie).expect(204);
    await cancelOk(sale.event.id);
    // Đã hủy và đã quá giờ kết thúc: mã hủy thắng.
    await h.db.pool.query("UPDATE events SET effective_end_at = now() - interval '1 minute' WHERE id = $1", [sale.event.id]);

    const eventId = sale.event.id;
    const routes: [string, (cookie: string) => Promise<{ status: number; body: unknown }>][] = [
      ['GET Sự kiện', (cookie) => h.http.get(`/v1/checkin/events/${eventId}`).set('cookie', cookie)],
      ['quét', (cookie) => scan(eventId, ticket.qr, cookie)],
      [
        'tra tay',
        (cookie) => h.http.post(`/v1/checkin/events/${eventId}/lookups`).set('cookie', cookie).send({ query: '0912345678' }),
      ],
      [
        'check-in tay',
        (cookie) =>
          h.http
            .post(`/v1/checkin/events/${eventId}/tickets/${ticket.id}/check-in`)
            .set('cookie', cookie)
            .set(IDEMPOTENCY_KEY_HEADER, randomUUID()),
      ],
    ];
    for (const [label, call] of routes) {
      const res = await call(active.cookie);
      expect(res.status, label).toBe(403);
      expect(ErrorResponse.parse(res.body).error, label).toMatchObject({
        code: 'CHECKIN_EVENT_CANCELLED',
        message: 'Sự kiện đã hủy. Bạn không còn quyền soát vé cho Sự kiện này.',
      });
      const denied = await call(revoked.cookie);
      expect(denied.status, label).toBe(403);
      expect(ErrorResponse.parse(denied.body).error.code, label).toBe('EVENT_ACCESS_REVOKED');
    }
    await h.http.get(`/v1/checkin/events/${eventId}`).set('cookie', org.owner.cookie).expect(200);
    expect((await scan(eventId, ticket.qr)).body).toEqual({ outcome: 'invalid', reason: 'CANCELLED' });
  });
});

describe('GET …/cancel-preview', () => {
  it('số Vé valid (kể cả đã check-in) và số Người mua nhận email (Đơn paid kể cả 0đ, Đơn review; đếm theo user); sau khi hủy về 0', async () => {
    const rich = await richEvent();
    // Vé valid: paid 2 (1 đã check-in) + free 1 + paidAgain 1. Người mua: paid/paidAgain (cùng người), free, review.
    expect(await previewOf(rich.sale.event.id)).toEqual({ validTickets: 4, emailBuyers: 3 });
    // Chỉ đọc: không đổi gì.
    expect(await eventStatusOf(rich.sale.event.id)).toBe('published');
    await cancelOk(rich.sale.event.id);
    expect(await previewOf(rich.sale.event.id)).toEqual({ validTickets: 0, emailBuyers: 0 });
  });

  it('Sự kiện chưa có Đơn → 0/0; Thành viên manager xem được; id lạ → 403 NOT_A_MEMBER', async () => {
    const sale = await saleEvent();
    expect(await previewOf(sale.event.id)).toEqual({ validTickets: 0, emailBuyers: 0 });
    const manager = await signUpEventMember(h, sale.event.id);
    expect(await previewOf(sale.event.id, manager.cookie)).toEqual({ validTickets: 0, emailBuyers: 0 });
    const res = await h.http.get(`/v1/orgs/${org.orgId}/events/${randomUUID()}/cancel-preview`).set('cookie', org.owner.cookie);
    expect(res.status).toBe(403);
    expect(ErrorResponse.parse(res.body).error.code).toBe('NOT_A_MEMBER');
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Worker thật (đặt cuối file: worker nhận mọi job còn chờ của các ca trên)
// ---------------------------------------------------------------------------------------------------------------

describe('worker thật: job gốc ordering.event-cancelled', () => {
  let worker: INestApplicationContext;
  let workerEmail: FakeEmailTransport;
  let workerBoss: PgBoss;

  beforeAll(async () => {
    workerEmail = new FakeEmailTransport();
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.forRoot(workerConfig({ TINGEE_BASE_URL: fake.url }))],
    })
      .overrideProvider(EMAIL_TRANSPORT)
      .useValue(workerEmail)
      .compile();
    worker = await moduleRef.init();
    workerBoss = worker.get<PgBoss>(BOSS);
  });
  afterAll(async () => {
    await worker.close();
  });

  it('cấu hình queue: retry có backoff, dead-letter; handler đăng ký ở vai worker (cổng ORDER_REVIEW_ITEMS của payment)', async () => {
    expect(worker.get(EventCancelledWorker)).toBeInstanceOf(EventCancelledWorker);
    expect(worker.get(ORDER_REVIEW_ITEMS)).toBeDefined();
    expect(await workerBoss.getQueue(JobQueue.ORDERING_EVENT_CANCELLED)).toMatchObject({
      name: JobQueue.ORDERING_EVENT_CANCELLED,
      deadLetter: JobQueue.ORDERING_EVENT_CANCELLED_DEAD_LETTER,
      retryLimit: EVENT_CANCELLED_QUEUE.queueOptions.retryLimit,
      retryDelay: EVENT_CANCELLED_QUEUE.queueOptions.retryDelay,
      retryBackoff: true,
    });
    expect((await workerBoss.getQueue(JobQueue.ORDERING_EVENT_CANCELLED_DEAD_LETTER))?.name).toBe(
      JobQueue.ORDERING_EVENT_CANCELLED_DEAD_LETTER,
    );
  });

  it('hủy qua HTTP → job gốc completed → email hủy tới đúng Người mua (Đơn paid, Đơn 0đ; không Đơn chờ), mỗi Đơn event_cancelled một job Sheet', async () => {
    const sale = await saleEvent();
    const paid = await place(sale, 0, 1);
    await pay(paid);
    const free = await place(sale, 1, 1);
    const pending = await place(sale, 0, 1);
    await cancelOk(sale.event.id);

    const rootId = eventCancelledJobId(sale.event.id);
    await expect
      .poll(async () => (await workerBoss.getJobById(JobQueue.ORDERING_EVENT_CANCELLED, rootId))?.state, {
        timeout: 15_000,
        interval: 100,
      })
      .toBe('completed');
    const subject = `Sự kiện đã hủy · ${sale.event.name}`;
    const cancelEmailsTo = (to: string) => workerEmail.sent.filter((m) => m.to === to && m.subject === subject);
    for (const placed of [paid, free]) {
      await expect.poll(() => cancelEmailsTo(placed.buyer.email).length, { timeout: 15_000, interval: 100 }).toBe(1);
    }
    expect(cancelEmailsTo(paid.buyer.email)[0]!.text).toContain(EVENT_CANCELLED_REFUND);
    expect(cancelEmailsTo(free.buyer.email)[0]!.text).not.toContain(EVENT_CANCELLED_REFUND);
    expect(cancelEmailsTo(pending.buyer.email)).toEqual([]);
    for (const placed of [paid, free]) {
      const [job] = await cancelEmailJobsOf(placed.orderId);
      expect(job?.state, placed.code).toBe('completed');
    }
    expect(await cancelEmailJobsOf(pending.orderId)).toEqual([]);
    for (const placed of [paid, free, pending]) {
      expect(await rootSheetJobsOf(sale.event.id, placed.orderId), placed.code).toHaveLength(1);
    }
  });
});
