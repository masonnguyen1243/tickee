import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  adminEventCancelApiPath,
  adminEventCancelPreviewApiPath,
  adminEventLockApiPath,
  adminEventRefundsExportApiPath,
  adminEventReportApiPath,
  adminOrganizationEventsApiPath,
  adminOrganizationLockApiPath,
  ModeratedOrganizationEventList,
  BuyerEmailKind,
  ErrorResponse,
  EventCancelPreview,
  EventDetail,
  EventRefundList,
  EventReportGroupDetail,
  eventOrderRefundApiPath,
  eventRefundsApiPath,
  eventRefundsCsvFilename,
  eventRefundsExportApiPath,
  EventStatusConflictDetails,
  IDEMPOTENCY_KEY_HEADER,
  JobQueue,
  LOCK_REASON_MAX,
  LockedEventCancelResult,
  RealtimeTopic,
  type BuyerTicket,
} from '@tickee/contracts';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cancelLockedEvent } from '../../src/flows/index.js';
import { sendBuyerEmail, type BuyerEmailSender } from '../../src/modules/ordering/buyer-email-jobs.js';
import {
  EVENT_CANCELLED_BY_TINGEE_MESSAGE,
  EVENT_CANCELLED_MESSAGE,
  EVENT_CANCELLED_REFUND,
  EVENT_CANCELLED_TICKETS_VOID,
} from '../../src/modules/ordering/buyer-email.js';
import { eventCancelledJobId, fanOutEventCancelled } from '../../src/modules/ordering/event-cancelled-jobs.js';
import { ORDER_REVIEW_ITEMS, type OrderReviewItemReader } from '../../src/modules/ordering/index.js';
import { TicketsService } from '../../src/modules/ticketing/index.js';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import type { PlatformAdminContext } from '../../src/platform/access/index.js';
import { DATABASE, type Database } from '../../src/platform/db/index.js';
import { EMAIL_TRANSPORT } from '../../src/platform/email/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { REALTIME_CHANNEL } from '../../src/platform/realtime/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { databaseUrl, TEST_MASTER, TEST_WEB_ORIGIN, uniquePhone, workerConfig } from '../helpers.js';
import { createHarness, FakeEmailTransport, signUp, type Harness } from '../identity/harness.js';
import {
  eventOnSale,
  eventsPath,
  getOrder,
  ipnKeyOf,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  resetOrderRateLimit,
  viewOrder,
  type Org,
  type PayoutSpec,
  type SaleEvent,
  type User,
} from '../ordering/order-fixtures.js';
import { orderState, postIpn, reviewItemsOf } from '../payment/ipn-fixtures.js';
import { sleep } from '../platform/sse-client.js';
import {
  fakeAccount,
  fakeIpnPayload,
  fakeStatusIpnPayload,
  signIpn,
  startTingeeFake,
  type FakeIpnPayload,
  type TingeeFake,
} from '../tingee-fake/server.js';
import { signUpPlatformAdmin } from './platform-admin.js';

/*
 * Story 7.5: Quản trị Tingee hủy Sự kiện đang bị khóa (`POST /v1/admin/events/:eventId/cancel`,
 * `flows.cancelLockedEvent`), xem trước (`GET …/cancel-preview`), Sự kiện của BTC (`GET /v1/admin/organizations/:orgId/events`)
 * và CSV hoàn tiền của admin (`GET /v1/admin/events/:eventId/refunds/export`) trên Postgres thật và Tingee fake. Mọi dòng
 * của I/O Matrix: hủy Sự kiện bị khóa, chỉ BTC bị khóa, không bị khóa, gọi lặp, nháp/id lạ, body/khóa sai, không đủ
 * quyền, lệnh hủy của BTC khi đang khóa, xem trước, Sự kiện của BTC, CSV, email biến thể Tingee (kể cả email gửi muộn
 * từ `markPaid` và `TINGEE_SUPPORT_CONTACT` có/không), tiền về sau khi hủy, "Đã hoàn tay" khi đang khóa,
 * `EventDetail.cancelledByPlatform`, `BuyerOrderView.cancelledByPlatform` (Trang Đơn), quét `CANCELLED`; rollback; AC 1–4.
 * Giới hạn IP ở `admin-ip.test.ts`.
 */

const MAIN: TingeeCredential = { clientId: 'tg-locked-cancel-7a5c', secretToken: 'tg-locked-cancel-secret-Qw8Er7Ty6' };
const account = fakeAccount({ accountName: 'PHAM VAN DUC' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 180_000;
const LOCK_REASON = 'Nhiều báo cáo lừa đảo chưa được làm rõ';
const CANCEL_REASON = 'Đã xác minh lừa đảo, hủy để Người mua đòi lại tiền';
const SUPPORT = 'ho-tro@tingee.vn';
const ORG_NAME = 'CLB Chạy bộ <Thủ Đức> & "Bạn"';

let fake: TingeeFake;
let h: Harness;
let org: Org;
let admin: User;
let boss: PgBoss;
let db: Database;
let reviewItems: OrderReviewItemReader;
let listener: pg.Client;
/** Mọi tín hiệu realtime đã commit (kết nối `LISTEN` riêng của test). */
const signals: Record<string, unknown>[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ master: TEST_MASTER, merchants: [{ ...MAIN, accounts: [account] }] });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  org = await newOrg(ORG_NAME);
  admin = await signUpPlatformAdmin(h);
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

/** BTC mới có tài khoản nhận tiền khớp merchant của Tingee fake, kèm SĐT và email liên hệ (khối liên hệ BTC của email). */
async function newOrg(name: string): Promise<Org> {
  const created = await paidReadyOrg(h, { name, credential: MAIN, payout: PAYOUT, fake });
  await h.db.pool.query("UPDATE organizations SET contact_phone = $2, contact_email = 'btc@vidu.vn' WHERE id = $1", [
    created.orgId,
    uniquePhone(),
  ]);
  return created;
}

/** Sự kiện mới đã mở bán: Hạng vé có phí (thứ nhất) và Hạng vé 0đ (thứ hai). */
const saleEvent = (owner: Org = org) =>
  eventOnSale(owner, [
    { name: 'Vé thường', price: PRICE, capacity: 20 },
    { name: 'Vé mời', price: 0, capacity: 20 },
  ]);

interface Placed {
  code: string;
  orderId: string;
  total: number;
  buyer: User;
  tickets: BuyerTicket[];
}

/** Người mua mới đặt `quantity` Vé Hạng vé thứ `tier` (0: có phí, Đơn `pending` có link; 1: 0đ, `paid`). */
async function place(sale: SaleEvent, tier: 0 | 1, quantity = 1): Promise<Placed> {
  const buyer = await signUp(h);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[tier]!.id, quantity }]));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  return { code: order.code, orderId: (await orderState(h, order.code)).id, total: order.totalAmount, buyer, tickets: order.tickets };
}

/** IPN đã ký tới URL IPN của BTC `owner`: 200. */
async function ipn(payload: FakeIpnPayload, owner: Org = org): Promise<FakeIpnPayload> {
  await postIpn(h, await ipnKeyOf(h, owner.orgId), signIpn(MAIN.secretToken, payload)).expect(200);
  return payload;
}

/** Trả đủ tiền cho Đơn, trả về Vé của Đơn (qua Trang Đơn, kèm Mã QR vé). */
async function payAndTickets(placed: Placed, owner: Org = org): Promise<BuyerTicket[]> {
  await ipn(fakeIpnPayload(placed.code, placed.total), owner);
  const res = await getOrder(h, placed.code);
  expect(res.status, res.text).toBe(200);
  return parseOrder(res.body).tickets;
}

/** Sự kiện nháp mới của `owner` (chưa mở bán). */
async function draftEvent(owner: Org = org): Promise<EventDetail> {
  const res = await h.http
    .post(eventsPath(owner))
    .set('cookie', owner.owner.cookie)
    .send({ name: 'Nháp', startsAt: '2099-11-16T07:00:00+07:00', endsAt: '2099-11-16T17:00:00+07:00' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return EventDetail.parse(res.body);
}

// ---------------------------------------------------------------------------------------------------------------
// Gọi route
// ---------------------------------------------------------------------------------------------------------------

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;

function expectError(res: Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

/** Khóa Sự kiện hoặc BTC qua route của Story 7.4: 200. */
async function lock(kind: 'event' | 'organization', id: string): Promise<void> {
  const path = kind === 'event' ? adminEventLockApiPath(id) : adminOrganizationLockApiPath(id);
  await h.http
    .post(`/v1${path}`)
    .set('cookie', admin.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
    .send({ reason: LOCK_REASON })
    .expect(200);
}

/** Lệnh hủy của admin. `key` mặc định uuid mới; `null` = không gửi header. */
function adminCancel(
  eventId: string,
  body: unknown = { reason: CANCEL_REASON },
  options: { cookie?: string; key?: string | null } = {},
) {
  let req = h.http.post(`/v1${adminEventCancelApiPath(eventId)}`).set('cookie', options.cookie ?? admin.cookie);
  if (options.key !== null) req = req.set(IDEMPOTENCY_KEY_HEADER, options.key ?? randomUUID());
  return req.send(body as object);
}

async function adminCancelOk(eventId: string, reason = CANCEL_REASON): Promise<LockedEventCancelResult> {
  const res = await adminCancel(eventId, { reason });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return LockedEventCancelResult.parse(res.body);
}

async function previewOf(eventId: string): Promise<EventCancelPreview> {
  const res = await h.http.get(`/v1${adminEventCancelPreviewApiPath(eventId)}`).set('cookie', admin.cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return EventCancelPreview.parse(res.body);
}

async function organizationEventsOf(orgId: string): Promise<ModeratedOrganizationEventList> {
  const res = await h.http.get(`/v1${adminOrganizationEventsApiPath(orgId)}`).set('cookie', admin.cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return ModeratedOrganizationEventList.parse(res.body);
}

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** Tải CSV (admin hoặc BTC): 200, BOM, nội dung không BOM và header. */
async function csvOf(path: string, cookie: string) {
  const res = await h.http.get(path).set('cookie', cookie).responseType('blob');
  const bytes = res.body as Buffer;
  expect(res.status, bytes.toString('utf8')).toBe(200);
  expect(bytes.subarray(0, 3).equals(BOM)).toBe(true);
  return { text: bytes.subarray(3).toString('utf8'), headers: res.headers as Record<string, string> };
}

const adminCsvOf = (eventId: string) => csvOf(`/v1${adminEventRefundsExportApiPath(eventId)}`, admin.cookie);
const btcCsvOf = (eventId: string, owner: Org = org) =>
  csvOf(`/v1${eventRefundsExportApiPath(owner.orgId, eventId)}`, owner.owner.cookie);

async function btcRefundsOf(eventId: string, owner: Org = org): Promise<EventRefundList> {
  const res = await h.http.get(`/v1${eventRefundsApiPath(owner.orgId, eventId)}`).set('cookie', owner.owner.cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return EventRefundList.parse(res.body);
}

const scan = (eventId: string, code: string, cookie = org.owner.cookie) =>
  h.http.post(`/v1/checkin/events/${eventId}/scans`).set('cookie', cookie).send({ code, scanId: randomUUID() });

const manualCheckIn = (eventId: string, ticketId: string, cookie = org.owner.cookie) =>
  h.http
    .post(`/v1/checkin/events/${eventId}/tickets/${ticketId}/check-in`)
    .set('cookie', cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID());

async function btcEventDetailOf(eventId: string, owner: Org = org): Promise<EventDetail> {
  return EventDetail.parse((await h.http.get(eventsPath(owner, eventId)).set('cookie', owner.owner.cookie).expect(200)).body);
}

// ---------------------------------------------------------------------------------------------------------------
// Đọc trạng thái
// ---------------------------------------------------------------------------------------------------------------

interface EventDbRow {
  status: string;
  cancelled_at: Date | null;
  cancelled_by_platform: boolean;
  locked_at: Date | null;
  locked_by: string | null;
  lock_reason: string | null;
}

async function eventRowOf(eventId: string): Promise<EventDbRow> {
  const { rows } = await h.db.pool.query<EventDbRow>(
    'SELECT status, cancelled_at, cancelled_by_platform, locked_at, locked_by, lock_reason FROM events WHERE id = $1',
    [eventId],
  );
  return rows[0]!;
}

async function orgLockOf(orgId: string) {
  const { rows } = await h.db.pool.query<{ locked_at: Date | null; lock_reason: string | null }>(
    'SELECT locked_at, lock_reason FROM organizations WHERE id = $1',
    [orgId],
  );
  return rows[0]!;
}

async function orderRowsOf(eventId: string) {
  const { rows } = await h.db.pool.query<{ code: string; status: string; cancel_reason: string | null }>(
    'SELECT code, status, cancel_reason FROM orders WHERE event_id = $1 ORDER BY code',
    [eventId],
  );
  return rows;
}

async function ticketRowsOf(eventId: string) {
  const { rows } = await h.db.pool.query<{ status: string; cancel_reason: string | null; checked_in: boolean }>(
    `SELECT status, cancel_reason, checked_in_at IS NOT NULL AS checked_in FROM tickets WHERE event_id = $1
      ORDER BY order_code, seq`,
    [eventId],
  );
  return rows;
}

async function cancelLogOf(eventId: string) {
  const { rows } = await h.db.pool.query<{
    organization_id: string;
    event_id: string;
    target: string;
    action: string;
    reason: string;
    actor_user_id: string;
  }>(
    `SELECT organization_id, event_id, target, action, reason, actor_user_id FROM moderation_log
      WHERE event_id = $1 AND action = 'cancelled' ORDER BY created_at, id`,
    [eventId],
  );
  return rows;
}

async function auditsOf(targetType: string, targetId: string, action: string) {
  const { rows } = await h.db.pool.query<{
    actor_user_id: string | null;
    organization_id: string | null;
    changed_fields: string[];
  }>(
    `SELECT actor_user_id, organization_id, changed_fields FROM audit_events
      WHERE target_type = $1 AND target_id = $2 AND action = $3 ORDER BY created_at, id`,
    [targetType, targetId, action],
  );
  return rows;
}

const cancelAuditsOf = (eventId: string) => auditsOf('event', eventId, 'event.cancelled');
const adminReadsOf = (type: string, id: string) => auditsOf(type, id, 'platform_admin.read');

const rootJobsOf = (eventId: string) => boss.findJobs(JobQueue.ORDERING_EVENT_CANCELLED, { data: { eventId } });
const revalidateJobsOf = (slug: string) => boss.findJobs(JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE, { data: { slug } });
const cancelEmailJobsOf = (orderId: string) =>
  boss.findJobs(JobQueue.ORDERING_SEND_BUYER_EMAIL, { data: { kind: BuyerEmailKind.EVENT_CANCELLED, orderId } });

const signalsOf = (orgId: string) => signals.filter((s) => s.organizationId === orgId);

/** Bộ gửi email như `BuyerEmailWorker` dựng, kênh hỗ trợ Tingee tùy chọn. */
const sender = (email: FakeEmailTransport, tingeeSupportContact?: string): BuyerEmailSender => ({
  db: h.db,
  email,
  tickets: h.app.get(TicketsService),
  reviewItems,
  webOrigin: TEST_WEB_ORIGIN,
  ...(tingeeSupportContact ? { tingeeSupportContact } : {}),
});

/** Gửi email hủy của Đơn (`sendBuyerEmail`), trả email vừa gửi. */
async function cancelEmailOf(orderId: string, tingeeSupportContact?: string) {
  const email = new FakeEmailTransport();
  expect(await sendBuyerEmail(sender(email, tingeeSupportContact), { kind: BuyerEmailKind.EVENT_CANCELLED, orderId })).toBe(
    'sent',
  );
  return email.sent.at(-1)!;
}

const GUIDANCE_BTC = 'Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới.';
const GUIDANCE_TINGEE = 'BTC không phản hồi thì liên hệ Tingee.';
const GUIDANCE_TINGEE_CONTACT = `BTC không phản hồi thì liên hệ Tingee: ${SUPPORT}.`;

// ---------------------------------------------------------------------------------------------------------------
// Hủy
// ---------------------------------------------------------------------------------------------------------------

describe('POST /v1/admin/events/:eventId/cancel', () => {
  it('AC 1: Sự kiện published bị khóa, Đơn paid 2 Vé (1 đã check-in) → 200 cancelled, khóa giữ; Đơn, Vé, job gốc, audit, nhật ký, revalidate, tín hiệu; quét và check-in tay CANCELLED; hoàn tiền của BTC và admin; email Tingee; AC 4: Trang Đơn mang cờ Tingee hủy', async () => {
    const sale = await saleEvent();
    const paid = await place(sale, 0, 2);
    const paidTickets = await payAndTickets(paid);
    expect(paidTickets).toHaveLength(2);
    expect((await scan(sale.event.id, paidTickets[0]!.qr)).body).toMatchObject({ outcome: 'ok' });
    const free = await place(sale, 1, 1);
    const pending = await place(sale, 0, 1);
    await lock('event', sale.event.id);
    const lockedBefore = await eventRowOf(sale.event.id);
    expect(await previewOf(sale.event.id)).toEqual({ validTickets: 3, emailBuyers: 2 });
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    const before = signalsOf(org.orgId).length;

    const result = await adminCancelOk(sale.event.id, `  ${CANCEL_REASON}  `);
    expect(result).toEqual({
      id: sale.event.id,
      name: sale.event.name,
      slug: sale.event.slug,
      status: 'cancelled',
      lock: { lockedAt: lockedBefore.locked_at!.toISOString(), reason: LOCK_REASON },
    });

    // Sự kiện: cancelled + cancelled_at + cờ Tingee hủy; ba cột khóa giữ nguyên.
    const row = await eventRowOf(sale.event.id);
    expect(row).toMatchObject({
      status: 'cancelled',
      cancelled_by_platform: true,
      locked_at: lockedBefore.locked_at,
      locked_by: lockedBefore.locked_by,
      lock_reason: LOCK_REASON,
    });
    expect(row.cancelled_at).toBeInstanceOf(Date);

    // Đơn và Vé như Story 7.1 (kể cả Vé đã check-in).
    expect((await orderRowsOf(sale.event.id)).map((o) => [o.status, o.cancel_reason])).toEqual(
      [paid, free, pending].map(() => ['cancelled', 'event_cancelled']),
    );
    const tickets = await ticketRowsOf(sale.event.id);
    expect(tickets).toHaveLength(3);
    expect(tickets.every((t) => t.status === 'cancelled' && t.cancel_reason === 'event_cancelled')).toBe(true);
    expect(tickets.filter((t) => t.checked_in)).toHaveLength(1);

    // Job gốc, revalidate, audit (actor là admin, BTC của Sự kiện), một dòng nhật ký (lý do đã trim).
    const roots = await rootJobsOf(sale.event.id);
    expect(roots.map((job) => job.id)).toEqual([eventCancelledJobId(sale.event.id)]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore + 1);
    expect(await cancelAuditsOf(sale.event.id)).toEqual([
      { actor_user_id: admin.userId, organization_id: org.orgId, changed_fields: ['status'] },
    ]);
    expect(await cancelLogOf(sale.event.id)).toEqual([
      {
        organization_id: org.orgId,
        event_id: sale.event.id,
        target: 'event',
        action: 'cancelled',
        reason: CANCEL_REASON,
        actor_user_id: admin.userId,
      },
    ]);

    // Tín hiệu: như 7.1 (order_changed mỗi Đơn, event_orders_changed, event_checkins_changed, org_review_items_changed)
    // và org_status_changed của BTC.
    await expect.poll(() => signalsOf(org.orgId).length - before).toBeGreaterThanOrEqual(7);
    await sleep(300);
    const after = signalsOf(org.orgId).slice(before);
    expect(after.filter((s) => s.type === RealtimeTopic.ORDER_CHANGED)).toHaveLength(3);
    for (const type of [
      RealtimeTopic.EVENT_ORDERS_CHANGED,
      RealtimeTopic.EVENT_CHECKINS_CHANGED,
      RealtimeTopic.ORG_REVIEW_ITEMS_CHANGED,
      RealtimeTopic.ORG_STATUS_CHANGED,
    ]) {
      expect(after.filter((s) => s.type === type), type).toHaveLength(1);
    }
    expect(after.find((s) => s.type === RealtimeTopic.ORG_STATUS_CHANGED)).toEqual({
      type: 'org_status_changed',
      id: org.orgId,
      organizationId: org.orgId,
    });
    expect(after).toHaveLength(7);

    // Quét và check-in tay cả hai Vé (kể cả Vé đã check-in) → đỏ CANCELLED.
    for (const ticket of paidTickets) {
      expect((await scan(sale.event.id, ticket.qr)).body).toEqual({ outcome: 'invalid', reason: 'CANCELLED' });
      const manual = await manualCheckIn(sale.event.id, ticket.id);
      expect(manual.status, JSON.stringify(manual.body)).toBe(200);
      expect(manual.body).toEqual({ outcome: 'invalid', reason: 'CANCELLED' });
    }

    // BTC: chi tiết có cờ Tingee hủy (khóa giữ); danh sách và CSV hoàn tiền có Đơn đã trả tiền.
    const detail = await btcEventDetailOf(sale.event.id);
    expect(detail).toMatchObject({ status: 'cancelled', cancelledByPlatform: true });
    expect(new Date(detail.lock!.lockedAt).getTime()).toBe(Math.floor(lockedBefore.locked_at!.getTime() / 1000) * 1000);
    const list = await btcRefundsOf(sale.event.id);
    expect(list.orders.map((o) => o.code)).toEqual([paid.code]);
    expect(list.summary).toMatchObject({ orders: 1, amount: paid.total });
    const btcCsv = await btcCsvOf(sale.event.id);
    expect(btcCsv.text).toContain(paid.code);

    // AC 4: Trang Đơn của Người mua có cờ Tingee hủy (Đơn có tiền về, còn khoản phải hoàn; Đơn 0đ cũng mang cờ).
    expect(await viewOrder(h, paid.code)).toMatchObject({
      buyerStatus: 'event_cancelled',
      moneyReceived: true,
      refundPending: true,
      cancelledByPlatform: true,
    });
    expect(await viewOrder(h, free.code)).toMatchObject({
      buyerStatus: 'event_cancelled',
      moneyReceived: false,
      cancelledByPlatform: true,
    });

    // Admin: CSV cùng nội dung, cùng mẫu tên file; ghi platform_admin.read, không ghi event_refunds.exported.
    const readsBefore = (await adminReadsOf('event_refunds', sale.event.id)).length;
    const exportsBefore = await auditsOf('event', sale.event.id, 'event_refunds.exported');
    const adminCsv = await adminCsvOf(sale.event.id);
    expect(adminCsv.text).toBe(btcCsv.text);
    expect(adminCsv.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(adminCsv.headers['cache-control']).toBe('no-store');
    // Cùng mẫu tên file với BTC: `hoan-tien-<slug>-<yyyymmdd-hhmm>.csv` (mốc giờ Việt Nam lúc xuất).
    const stampless = (headers: Record<string, string>) =>
      /filename="([^"]+)"/.exec(headers['content-disposition']!)![1]!.replace(/\d{8}-\d{4}\.csv$/, '');
    expect(stampless(adminCsv.headers)).toBe(stampless(btcCsv.headers));
    expect(stampless(adminCsv.headers)).toBe(eventRefundsCsvFilename(sale.event.slug, new Date()).replace(/\d{8}-\d{4}\.csv$/, ''));
    const reads = await adminReadsOf('event_refunds', sale.event.id);
    expect(reads).toHaveLength(readsBefore + 1);
    expect(reads.at(-1)).toEqual({ actor_user_id: admin.userId, organization_id: null, changed_fields: [] });
    expect(await auditsOf('event', sale.event.id, 'event_refunds.exported')).toEqual(exportsBefore);

    // Nhật ký ở chi tiết nhóm của /admin có dòng hủy.
    const group = EventReportGroupDetail.parse(
      (await h.http.get(`/v1${adminEventReportApiPath(sale.event.id)}`).set('cookie', admin.cookie).expect(200)).body,
    );
    expect(group.log.map((entry) => [entry.target, entry.action, entry.reason])).toEqual(
      expect.arrayContaining([
        ['event', 'locked', LOCK_REASON],
        ['event', 'cancelled', CANCEL_REASON],
      ]),
    );
    expect(group.event).toMatchObject({ status: 'cancelled', lock: { reason: LOCK_REASON } });

    // Email: job gốc → email Tingee cho Đơn đã trả tiền (hướng dẫn BTC rồi Tingee) và Đơn 0đ (chỉ Vé hết hiệu lực).
    expect(await fanOutEventCancelled(db, boss, reviewItems, { eventId: sale.event.id })).toEqual({ orders: 3, emails: 2 });
    const paidEmail = await cancelEmailOf(paid.orderId);
    expect(paidEmail.to).toBe(paid.buyer.email);
    expect(paidEmail.subject).toBe(`Tingee đã hủy Sự kiện · ${sale.event.name}`);
    for (const line of [
      EVENT_CANCELLED_BY_TINGEE_MESSAGE,
      `Sự kiện: ${sale.event.name}`,
      `Mã Đơn: ${paid.code}`,
      'Số tiền đã trả: 360.000đ',
      EVENT_CANCELLED_TICKETS_VOID,
      `${GUIDANCE_BTC} ${GUIDANCE_TINGEE}`,
      `Liên hệ BTC: ${ORG_NAME}`,
      'Email: btc@vidu.vn',
    ]) {
      expect(paidEmail.text, line).toContain(line);
    }
    expect(paidEmail.text).not.toContain(EVENT_CANCELLED_REFUND);
    expect(paidEmail.text.startsWith(`${EVENT_CANCELLED_BY_TINGEE_MESSAGE}\n`)).toBe(true);
    expect(paidEmail.html).toContain(EVENT_CANCELLED_BY_TINGEE_MESSAGE);
    expect(paidEmail.html).toContain('CLB Chạy bộ &lt;Thủ Đức&gt; &amp; &quot;Bạn&quot;');
    const freeEmail = await cancelEmailOf(free.orderId);
    expect(freeEmail.subject).toBe(`Tingee đã hủy Sự kiện · ${sale.event.name}`);
    expect(freeEmail.text).toContain(EVENT_CANCELLED_TICKETS_VOID);
    expect(freeEmail.text).not.toContain(GUIDANCE_BTC);
  });

  it('chỉ BTC bị khóa (Sự kiện hidden, đã quá giờ kết thúc) → 200, lock null; khóa BTC giữ nguyên; lệnh hủy của BTC trên Sự kiện khác → 409 ORGANIZATION_LOCKED', async () => {
    const owner = await newOrg('CLB chỉ BTC bị khóa');
    const hidden = await saleEvent(owner);
    const free = await place(hidden, 1, 1);
    await h.http.post(`${eventsPath(owner, hidden.event.id)}/hide`).set('cookie', owner.owner.cookie).expect(200);
    await h.db.pool.query("UPDATE events SET effective_end_at = now() - interval '1 hour' WHERE id = $1", [hidden.event.id]);
    const other = await saleEvent(owner);
    await lock('organization', owner.orgId);
    const orgLock = await orgLockOf(owner.orgId);

    expect(await organizationEventsOf(owner.orgId)).toEqual(
      expect.arrayContaining([
        { id: hidden.event.id, name: hidden.event.name, slug: hidden.event.slug, status: 'hidden', lock: null, validTickets: 1 },
        { id: other.event.id, name: other.event.name, slug: other.event.slug, status: 'published', lock: null, validTickets: 0 },
      ]),
    );
    expect(await adminCancelOk(hidden.event.id)).toMatchObject({ id: hidden.event.id, status: 'cancelled', lock: null });
    expect(await eventRowOf(hidden.event.id)).toMatchObject({ status: 'cancelled', cancelled_by_platform: true, locked_at: null });
    expect(await orgLockOf(owner.orgId)).toEqual(orgLock);
    expect((await ticketRowsOf(hidden.event.id)).map((t) => t.status)).toEqual(['cancelled']);
    expect((await scan(hidden.event.id, free.tickets[0]!.qr, owner.owner.cookie)).body).toEqual({
      outcome: 'invalid',
      reason: 'CANCELLED',
    });
    expect(await cancelLogOf(hidden.event.id)).toHaveLength(1);
    // Sự kiện đã hủy vẫn trong danh sách của BTC (Quyết định 7), trạng thái `cancelled`, 0 Vé `valid`.
    expect((await organizationEventsOf(owner.orgId)).map((e) => [e.id, e.status, e.validTickets])).toEqual([
      [other.event.id, 'published', 0],
      [hidden.event.id, 'cancelled', 0],
    ]);

    // Lệnh hủy của BTC vẫn bị khóa chặn.
    expectError(
      await h.http.post(`${eventsPath(owner, other.event.id)}/cancel`).set('cookie', owner.owner.cookie),
      409,
      'ORGANIZATION_LOCKED',
    );
    expect((await eventRowOf(other.event.id)).status).toBe('published');
  });

  it('lệnh hủy của BTC trên Sự kiện bị khóa → 409 EVENT_LOCKED, không đổi gì; Quản trị Tingee hủy được', async () => {
    const sale = await saleEvent();
    await lock('event', sale.event.id);
    expectError(await h.http.post(`${eventsPath(org, sale.event.id)}/cancel`).set('cookie', org.owner.cookie), 409, 'EVENT_LOCKED');
    expect(await eventRowOf(sale.event.id)).toMatchObject({ status: 'published', cancelled_by_platform: false });
    await adminCancelOk(sale.event.id);
  });

  it('AC 3: Sự kiện và BTC đều không bị khóa → 409 EVENT_NOT_LOCKED, không đổi gì (Đơn, Vé, nhật ký, audit, job)', async () => {
    const sale = await saleEvent();
    const free = await place(sale, 1, 1);
    const revalidatesBefore = (await revalidateJobsOf(sale.event.slug)).length;
    expectError(await adminCancel(sale.event.id), 409, 'EVENT_NOT_LOCKED');
    expect(await eventRowOf(sale.event.id)).toMatchObject({ status: 'published', cancelled_at: null, cancelled_by_platform: false });
    expect(await orderRowsOf(sale.event.id)).toEqual([{ code: free.code, status: 'paid', cancel_reason: null }]);
    expect((await ticketRowsOf(sale.event.id)).map((t) => t.status)).toEqual(['valid']);
    expect(await cancelLogOf(sale.event.id)).toEqual([]);
    expect(await cancelAuditsOf(sale.event.id)).toEqual([]);
    expect(await rootJobsOf(sale.event.id)).toEqual([]);
    expect(await revalidateJobsOf(sale.event.slug)).toHaveLength(revalidatesBefore);
    expect(await viewOrder(h, free.code)).toMatchObject({ buyerStatus: 'paid', cancelledByPlatform: false });
  });

  it('gọi lặp → 409 EVENT_STATUS_CONFLICT (details.status cancelled, no-store), không thêm nhật ký, audit hay job; Sự kiện BTC đã hủy rồi bị khóa, hay BTC đã hủy mà không khóa gì → 409 EVENT_STATUS_CONFLICT (kiểm "đã hủy" trước "không khóa")', async () => {
    const sale = await saleEvent();
    await lock('event', sale.event.id);
    await adminCancelOk(sale.event.id);
    const res = await adminCancel(sale.event.id);
    expectError(res, 409, 'EVENT_STATUS_CONFLICT');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(EventStatusConflictDetails.parse(errorOf(res).details)).toEqual({ status: 'cancelled' });
    expect(await cancelLogOf(sale.event.id)).toHaveLength(1);
    expect(await cancelAuditsOf(sale.event.id)).toHaveLength(1);
    expect(await rootJobsOf(sale.event.id)).toHaveLength(1);

    // BTC hủy trước, rồi bị khóa: kiểm "đã hủy" trước kiểm khóa; cờ Tingee hủy không bật.
    const byBtc = await saleEvent();
    await h.http.post(`${eventsPath(org, byBtc.event.id)}/cancel`).set('cookie', org.owner.cookie).expect(200);
    await lock('event', byBtc.event.id);
    expectError(await adminCancel(byBtc.event.id), 409, 'EVENT_STATUS_CONFLICT');
    expect(await eventRowOf(byBtc.event.id)).toMatchObject({ status: 'cancelled', cancelled_by_platform: false });
    expect(await cancelLogOf(byBtc.event.id)).toEqual([]);
    expect(await btcEventDetailOf(byBtc.event.id)).toMatchObject({ cancelledByPlatform: false });

    // BTC tự hủy, cả Sự kiện lẫn BTC không bị khóa: "đã hủy" thắng "không khóa" → 409 EVENT_STATUS_CONFLICT, không phải
    // EVENT_NOT_LOCKED; không ghi gì.
    const unlocked = await saleEvent();
    await h.http.post(`${eventsPath(org, unlocked.event.id)}/cancel`).set('cookie', org.owner.cookie).expect(200);
    expect(await eventRowOf(unlocked.event.id)).toMatchObject({ status: 'cancelled', locked_at: null });
    expect((await orgLockOf(org.orgId)).locked_at).toBeNull();
    const unlockedRes = await adminCancel(unlocked.event.id);
    expectError(unlockedRes, 409, 'EVENT_STATUS_CONFLICT');
    expect(EventStatusConflictDetails.parse(errorOf(unlockedRes).details)).toEqual({ status: 'cancelled' });
    expect(await eventRowOf(unlocked.event.id)).toMatchObject({ status: 'cancelled', cancelled_by_platform: false });
    expect(await cancelLogOf(unlocked.event.id)).toEqual([]);
  });

  it('Sự kiện nháp (kể cả của BTC bị khóa), id lạ hay sai dạng → 404 EVENT_NOT_FOUND', async () => {
    const owner = await newOrg('CLB có nháp');
    const draft = await draftEvent(owner);
    expectError(await adminCancel(draft.id), 404, 'EVENT_NOT_FOUND');
    await lock('organization', owner.orgId);
    expectError(await adminCancel(draft.id), 404, 'EVENT_NOT_FOUND');
    expect((await eventRowOf(draft.id)).status).toBe('draft');
    for (const id of [randomUUID(), 'khong-phai-uuid']) expectError(await adminCancel(id), 404, 'EVENT_NOT_FOUND');
  });

  it('thiếu/sai Idempotency-Key (kiểm trước body), lý do thiếu, rỗng, ngoài 5–500 ký tự → 400 VALIDATION_FAILED (no-store), không đổi gì', async () => {
    const sale = await saleEvent();
    await lock('event', sale.event.id);
    const noKey = await adminCancel(sale.event.id, { reason: CANCEL_REASON }, { key: null });
    expectError(noKey, 400, 'VALIDATION_FAILED');
    expect(noKey.headers['cache-control']).toBe('no-store');
    expectError(await adminCancel(sale.event.id, { reason: CANCEL_REASON }, { key: 'khong-phai-uuid' }), 400, 'VALIDATION_FAILED');
    const keyFirst = await adminCancel(sale.event.id, {}, { key: null });
    expectError(keyFirst, 400, 'VALIDATION_FAILED');
    expect(JSON.stringify(errorOf(keyFirst))).toContain(IDEMPOTENCY_KEY_HEADER);
    for (const body of [{}, { reason: '' }, { reason: '    ' }, { reason: ' abcd ' }, { reason: 'x'.repeat(LOCK_REASON_MAX + 1) }, { reason: 1 }]) {
      expectError(await adminCancel(sale.event.id, body), 400, 'VALIDATION_FAILED');
    }
    expect(await eventRowOf(sale.event.id)).toMatchObject({ status: 'published', cancelled_by_platform: false });
    expect(await cancelLogOf(sale.event.id)).toEqual([]);
  });

  it('chưa đăng nhập → 401; tài khoản không có cờ platform_admin (kể cả Owner) → 403 FORBIDDEN_ROLE ở mọi route mới; không đổi gì', async () => {
    const sale = await saleEvent();
    await lock('event', sale.event.id);
    const routes = [
      () => h.http.post(`/v1${adminEventCancelApiPath(sale.event.id)}`).set(IDEMPOTENCY_KEY_HEADER, randomUUID()).send({ reason: CANCEL_REASON }),
      () => h.http.get(`/v1${adminEventCancelPreviewApiPath(sale.event.id)}`),
      () => h.http.get(`/v1${adminOrganizationEventsApiPath(org.orgId)}`),
      () => h.http.get(`/v1${adminEventRefundsExportApiPath(sale.event.id)}`),
    ];
    for (const route of routes) {
      expectError(await route(), 401, 'UNAUTHENTICATED');
      expectError(await route().set('cookie', org.owner.cookie), 403, 'FORBIDDEN_ROLE');
    }
    expect(await eventRowOf(sale.event.id)).toMatchObject({ status: 'published' });
  });

  it('rollback: lỗi enqueue (revalidate, bước cuối, sau nhật ký khóa và org_status_changed) → không còn cờ, Đơn, Vé, nhật ký, audit, job gốc hay tín hiệu', async () => {
    const sale = await saleEvent();
    const free = await place(sale, 1, 1);
    await lock('event', sale.event.id);
    const before = signalsOf(org.orgId).length;
    const ctx: PlatformAdminContext = { userId: admin.userId };
    await expect(cancelLockedEvent(db, failingBoss(), ctx, sale.event.id, CANCEL_REASON)).rejects.toThrow('enqueue lỗi thử');
    expect(await eventRowOf(sale.event.id)).toMatchObject({ status: 'published', cancelled_at: null, cancelled_by_platform: false });
    expect(await orderRowsOf(sale.event.id)).toEqual([{ code: free.code, status: 'paid', cancel_reason: null }]);
    expect((await ticketRowsOf(sale.event.id)).map((t) => t.status)).toEqual(['valid']);
    expect(await cancelLogOf(sale.event.id)).toEqual([]);
    expect(await cancelAuditsOf(sale.event.id)).toEqual([]);
    expect(await rootJobsOf(sale.event.id)).toEqual([]);
    await sleep(300);
    expect(signalsOf(org.orgId)).toHaveLength(before);
    // Lần sau thành công bình thường.
    await adminCancelOk(sale.event.id);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Đọc
// ---------------------------------------------------------------------------------------------------------------

describe('GET …/cancel-preview, GET /v1/admin/organizations/:orgId/events, CSV của admin', () => {
  it('xem trước: cùng số với cancel-preview của BTC, ghi platform_admin.read; nháp, lạ, sai dạng → 404 EVENT_NOT_FOUND', async () => {
    const sale = await saleEvent();
    const paid = await place(sale, 0, 2);
    await payAndTickets(paid);
    await place(sale, 1, 1);
    await place(sale, 0, 1);
    const btc = EventCancelPreview.parse(
      (await h.http.get(`${eventsPath(org, sale.event.id)}/cancel-preview`).set('cookie', org.owner.cookie).expect(200)).body,
    );
    // Không cần khóa để xem trước.
    expect(await previewOf(sale.event.id)).toEqual(btc);
    expect(btc).toEqual({ validTickets: 3, emailBuyers: 2 });
    expect(await adminReadsOf('event_cancel_preview', sale.event.id)).toEqual([
      { actor_user_id: admin.userId, organization_id: null, changed_fields: [] },
    ]);
    const draft = await draftEvent();
    for (const id of [draft.id, randomUUID(), 'khong-phai-uuid']) {
      const res = await h.http.get(`/v1${adminEventCancelPreviewApiPath(id)}`).set('cookie', admin.cookie);
      expectError(res, 404, 'EVENT_NOT_FOUND');
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('Sự kiện của BTC: published/hidden/cancelled (không nháp; Sự kiện BTC hủy hay Tingee hủy vẫn có, 0 Vé valid), mới tạo trước, kèm khóa và số Vé valid; rỗng → []; BTC lạ → 404 NOT_FOUND', async () => {
    const owner = await newOrg('CLB nhiều Sự kiện');
    expect(await organizationEventsOf(owner.orgId)).toEqual([]);
    const first = await saleEvent(owner);
    await place(first, 1, 2);
    const second = await saleEvent(owner);
    await place(second, 1, 1);
    await h.http.post(`${eventsPath(owner, second.event.id)}/hide`).set('cookie', owner.owner.cookie).expect(200);
    const cancelled = await saleEvent(owner);
    await place(cancelled, 1, 3);
    await h.http.post(`${eventsPath(owner, cancelled.event.id)}/cancel`).set('cookie', owner.owner.cookie).expect(200);
    await draftEvent(owner);
    await lock('event', second.event.id);
    const secondLock = { lockedAt: (await eventRowOf(second.event.id)).locked_at!.toISOString(), reason: LOCK_REASON };
    const cancelledRow = {
      id: cancelled.event.id,
      name: cancelled.event.name,
      slug: cancelled.event.slug,
      status: 'cancelled',
      lock: null,
      validTickets: 0,
    };
    const firstRow = {
      id: first.event.id,
      name: first.event.name,
      slug: first.event.slug,
      status: 'published',
      lock: null,
      validTickets: 2,
    };
    const secondRow = {
      id: second.event.id,
      name: second.event.name,
      slug: second.event.slug,
      status: 'hidden',
      lock: secondLock,
      validTickets: 1,
    };

    // Sự kiện BTC đã hủy có trong danh sách (`cancelled`, Vé của nó đã hủy nên 0 Vé valid); nháp không có.
    expect(await organizationEventsOf(owner.orgId)).toEqual([cancelledRow, secondRow, firstRow]);

    // Quản trị Tingee hủy Sự kiện bị khóa: vẫn trong danh sách, `cancelled`, khóa giữ, 0 Vé valid.
    await adminCancelOk(second.event.id);
    expect(await organizationEventsOf(owner.orgId)).toEqual([
      cancelledRow,
      { ...secondRow, status: 'cancelled', validTickets: 0 },
      firstRow,
    ]);
    // Ba lần đọc hợp lệ ở trên (rỗng, đủ, sau khi hủy); hai lần 404 dưới đây là id khác.
    expect(await adminReadsOf('organization_events', owner.orgId)).toHaveLength(3);
    for (const id of [randomUUID(), 'khong-phai-uuid']) {
      const res = await h.http.get(`/v1${adminOrganizationEventsApiPath(id)}`).set('cookie', admin.cookie);
      expectError(res, 404, 'NOT_FOUND');
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('CSV của admin: Sự kiện chưa hủy → 409 EVENT_NOT_CANCELLED; nháp, lạ, sai dạng → 404 EVENT_NOT_FOUND; Sự kiện BTC hủy cũng tải được', async () => {
    const sale = await saleEvent();
    const notCancelled = await h.http.get(`/v1${adminEventRefundsExportApiPath(sale.event.id)}`).set('cookie', admin.cookie);
    expectError(notCancelled, 409, 'EVENT_NOT_CANCELLED');
    expect(notCancelled.headers['content-type']).toMatch(/application\/json/);
    expect(notCancelled.headers['cache-control']).toBe('no-store');
    const draft = await draftEvent();
    for (const id of [draft.id, randomUUID(), 'khong-phai-uuid']) {
      const res = await h.http.get(`/v1${adminEventRefundsExportApiPath(id)}`).set('cookie', admin.cookie);
      expectError(res, 404, 'EVENT_NOT_FOUND');
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    const paid = await place(sale, 0, 1);
    await payAndTickets(paid);
    await h.http.post(`${eventsPath(org, sale.event.id)}/cancel`).set('cookie', org.owner.cookie).expect(200);
    const adminCsv = await adminCsvOf(sale.event.id);
    expect(adminCsv.text).toBe((await btcCsvOf(sale.event.id)).text);
    expect(adminCsv.text).toContain(paid.code);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Email, tiền về sau khi hủy, "Đã hoàn tay" (Quyết định 1, 3)
// ---------------------------------------------------------------------------------------------------------------

describe('email hủy, tiền về sau khi hủy và "Đã hoàn tay" khi đang khóa', () => {
  it('TINGEE_SUPPORT_CONTACT có giá trị → "…liên hệ Tingee: {giá trị}."; không có → "…liên hệ Tingee."', async () => {
    const sale = await saleEvent();
    const paid = await place(sale, 0, 1);
    await payAndTickets(paid);
    await lock('event', sale.event.id);
    await adminCancelOk(sale.event.id);
    const withContact = await cancelEmailOf(paid.orderId, SUPPORT);
    expect(withContact.text).toContain(`${GUIDANCE_BTC} ${GUIDANCE_TINGEE_CONTACT}`);
    expect(withContact.html).toContain(GUIDANCE_TINGEE_CONTACT);
    const withoutContact = await cancelEmailOf(paid.orderId);
    expect(withoutContact.text).toContain(`${GUIDANCE_BTC} ${GUIDANCE_TINGEE}`);
    expect(withoutContact.text).not.toContain('liên hệ Tingee:');
  });

  it('AC 2: Sự kiện do BTC hủy trước khi bị khóa → email giữ nguyên từng chữ của Story 7.1-a (kể cả khi có TINGEE_SUPPORT_CONTACT); Trang Đơn không mang cờ Tingee hủy', async () => {
    const sale = await saleEvent();
    const paid = await place(sale, 0, 1);
    await payAndTickets(paid);
    await h.http.post(`${eventsPath(org, sale.event.id)}/cancel`).set('cookie', org.owner.cookie).expect(200);
    await lock('event', sale.event.id);
    const { rows } = await h.db.pool.query<{ contact_phone: string }>('SELECT contact_phone FROM organizations WHERE id = $1', [
      org.orgId,
    ]);
    const expected = [
      EVENT_CANCELLED_MESSAGE,
      '',
      `Sự kiện: ${sale.event.name}`,
      `Mã Đơn: ${paid.code}`,
      'Số tiền đã trả: 180.000đ',
      '',
      EVENT_CANCELLED_TICKETS_VOID,
      EVENT_CANCELLED_REFUND,
      '',
      `Liên hệ BTC: ${ORG_NAME}`,
      `SĐT: ${rows[0]!.contact_phone}`,
      'Email: btc@vidu.vn',
    ].join('\n');
    for (const contact of [undefined, SUPPORT]) {
      const email = await cancelEmailOf(paid.orderId, contact);
      expect(email.subject).toBe(`Sự kiện đã hủy · ${sale.event.name}`);
      expect(email.text).toBe(expected);
      expect(email.text).not.toContain('Tingee');
      expect(email.html).not.toContain('Tingee');
    }
    // AC 4: Trang Đơn của Sự kiện do BTC hủy không mang cờ Tingee hủy (câu trạng thái như cũ).
    expect(await viewOrder(h, paid.code)).toMatchObject({
      buyerStatus: 'event_cancelled',
      moneyReceived: true,
      refundPending: true,
      cancelledByPlatform: false,
    });
  });

  it('tiền về cho Sự kiện vừa Tingee hủy vừa khóa (Đơn từng pending và Đơn expired) → nhánh event_cancelled của markPaid, không Vé; email gửi muộn mang biến thể Tingee', async () => {
    const sale = await saleEvent();
    const pending = await place(sale, 0, 1);
    const expired = await place(sale, 0, 1);
    await ipn(fakeStatusIpnPayload(expired.code, expired.total, 'expired'));
    expect((await orderState(h, expired.code)).status).toBe('expired');
    await lock('event', sale.event.id);
    await adminCancelOk(sale.event.id);
    expect(await orderState(h, pending.code)).toMatchObject({ status: 'cancelled', tickets: 0 });

    for (const placed of [pending, expired]) {
      await ipn(fakeIpnPayload(placed.code, placed.total));
      expect(await orderState(h, placed.code), placed.code).toMatchObject({ status: 'cancelled', tickets: 0 });
      expect(await reviewItemsOf(h, { orderId: placed.orderId }), placed.code).toEqual([
        expect.objectContaining({ type: 'event_cancelled', status: 'open' }),
      ]);
      // Email hủy do markPaid enqueue (cùng id với job gốc): một job.
      expect(await cancelEmailJobsOf(placed.orderId), placed.code).toHaveLength(1);
      const email = await cancelEmailOf(placed.orderId, SUPPORT);
      expect(email.subject, placed.code).toBe(`Tingee đã hủy Sự kiện · ${sale.event.name}`);
      expect(email.text, placed.code).toContain(EVENT_CANCELLED_BY_TINGEE_MESSAGE);
      expect(email.text, placed.code).toContain(`${GUIDANCE_BTC} ${GUIDANCE_TINGEE_CONTACT}`);
    }
    expect((await orderRowsOf(sale.event.id)).map((o) => [o.status, o.cancel_reason])).toEqual([
      ['cancelled', 'event_cancelled'],
      ['cancelled', 'event_cancelled'],
    ]);
    expect(await ticketRowsOf(sale.event.id)).toEqual([]);
  });

  it('"Đã hoàn tay" của BTC khi Sự kiện Tingee hủy còn khóa → 200 refunded; danh sách hoàn tiền còn chạy', async () => {
    const owner = await newOrg('CLB hoàn tay khi khóa');
    const sale = await saleEvent(owner);
    const paid = await place(sale, 0, 1);
    await payAndTickets(paid, owner);
    await lock('event', sale.event.id);
    await lock('organization', owner.orgId);
    const eventLock = await eventRowOf(sale.event.id);
    // Khóa cả Sự kiện lẫn BTC: kết quả lệnh hủy trả khóa của Sự kiện (khác `null`).
    expect((await adminCancelOk(sale.event.id)).lock).toEqual({
      lockedAt: eventLock.locked_at!.toISOString(),
      reason: LOCK_REASON,
    });
    expect((await btcRefundsOf(sale.event.id, owner)).orders.map((o) => o.code)).toEqual([paid.code]);
    const res = await h.http
      .post(`/v1${eventOrderRefundApiPath(owner.orgId, sale.event.id, paid.code)}`)
      .set('cookie', owner.owner.cookie)
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID());
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({ code: paid.code, status: 'refunded' });
    expect((await btcRefundsOf(sale.event.id, owner)).summary).toMatchObject({ orders: 0, refundedOrders: 1 });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Worker thật: cấu hình TINGEE_SUPPORT_CONTACT tới email
// ---------------------------------------------------------------------------------------------------------------

describe('worker thật với TINGEE_SUPPORT_CONTACT', () => {
  let worker: INestApplicationContext;
  let workerEmail: FakeEmailTransport;

  beforeAll(async () => {
    workerEmail = new FakeEmailTransport();
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.forRoot(workerConfig({ TINGEE_BASE_URL: fake.url, TINGEE_SUPPORT_CONTACT: SUPPORT }))],
    })
      .overrideProvider(EMAIL_TRANSPORT)
      .useValue(workerEmail)
      .compile();
    worker = await moduleRef.init();
  });
  afterAll(async () => {
    await worker.close();
  });

  it('Tingee hủy qua HTTP → job gốc → email hủy biến thể Tingee kèm kênh hỗ trợ tới Người mua đã trả tiền', async () => {
    const sale = await saleEvent();
    const paid = await place(sale, 0, 1);
    await payAndTickets(paid);
    await lock('event', sale.event.id);
    await adminCancelOk(sale.event.id);
    const subject = `Tingee đã hủy Sự kiện · ${sale.event.name}`;
    const emailsTo = () => workerEmail.sent.filter((m) => m.to === paid.buyer.email && m.subject === subject);
    await expect.poll(() => emailsTo().length, { timeout: 15_000, interval: 100 }).toBe(1);
    expect(emailsTo()[0]!.text).toContain(`${GUIDANCE_BTC} ${GUIDANCE_TINGEE_CONTACT}`);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Ràng buộc DB
// ---------------------------------------------------------------------------------------------------------------

describe('ràng buộc DB', () => {
  it('cancelled_by_platform chỉ true khi status = cancelled (CHECK); moderation_log cancelled chỉ với đối tượng event (CHECK)', async () => {
    const sale = await saleEvent();
    await expect(
      h.db.pool.query('UPDATE events SET cancelled_by_platform = true WHERE id = $1', [sale.event.id]),
    ).rejects.toMatchObject({ constraint: 'events_cancelled_by_platform_check' });
    await expect(
      h.db.pool.query(
        `INSERT INTO moderation_log (organization_id, event_id, target, action, reason, actor_user_id)
         VALUES ($1, NULL, 'organization', 'cancelled', 'Thử ràng buộc', $2)`,
        [org.orgId, admin.userId],
      ),
    ).rejects.toMatchObject({ constraint: 'moderation_log_cancelled_target_check' });
  });
});

/**
 * pg-boss ném lỗi ở lần enqueue revalidate trang công khai: bước cuối của lệnh hủy, sau mọi lệnh ghi khác (cờ, nhật ký
 * khóa, `org_status_changed`, Đơn, Vé, job gốc, audit, tín hiệu), nên rollback phải gỡ hết.
 */
function failingBoss(): PgBoss {
  return new Proxy(boss, {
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
}
