import { randomBytes, randomUUID } from 'node:crypto';
import {
  BuyerEmailKind,
  CheckoutForm,
  ErrorResponse,
  EventOrderDetail,
  IDEMPOTENCY_KEY_HEADER,
  ORDER_ACCESS_TOKEN_PATTERN,
  PendingOrderExistsDetails,
  TICKET_QR_PATTERN,
  guestOrderApiPath,
  guestOrderLiveApiPath,
  guestPaymentLinkApiPath,
  type BuyerOrderView,
} from '@tickee/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sendBuyerEmail, ticketQrPng, type BuyerEmailSender } from '../../src/modules/ordering/buyer-email-jobs.js';
import { ticketQrCid } from '../../src/modules/ordering/buyer-email.js';
import { ORDER_REVIEW_ITEMS } from '../../src/modules/ordering/index.js';
import { TicketsService } from '../../src/modules/ticketing/index.js';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import { Database } from '../../src/platform/db/index.js';
import { migrationDatabaseUrl, TEST_WEB_ORIGIN } from '../helpers.js';
import { createHarness, FakeEmailTransport, newEmail, signUp, type Harness } from '../identity/harness.js';
import { orderState, postIpn } from '../payment/ipn-fixtures.js';
import { listen, openSse, sleep, type SseClient } from '../platform/sse-client.js';
import {
  CREATE_LINK_PATH,
  fakeAccount,
  fakeIpnPayload,
  signIpn,
  startTingeeFake,
  type TingeeFake,
} from '../tingee-fake/server.js';
import {
  buyerInput,
  eventOnSale,
  eventsPath,
  inventory,
  ipnKeyOf,
  orderBody,
  ordersOfEvent,
  ordersPath,
  paidReadyOrg,
  parseOrder,
  postOrder,
  resetOrderRateLimit,
  resetPaymentService,
  type Org,
  type PayoutSpec,
  type SaleEvent,
} from './order-fixtures.js';

/*
 * Mua vé không đăng nhập: `GET /v1/events/:slug/checkout` và `POST /v1/events/:slug/orders` không cần session (Đơn
 * thuộc tài khoản của email nhập ở Checkout, tạo nếu chưa có, không cấp session), và các route theo mã truy cập của Đơn
 * `GET /v1/orders/:code?k=`, `GET …/live?k=` (SSE), `POST …/payment-link?k=`. Postgres thật, Tingee fake (server HTTP
 * thật), server HTTP thật nghe cổng cho SSE. Phần đăng nhập của các route này ở orders.test.ts / free-order.test.ts.
 */

const MAIN: TingeeCredential = { clientId: 'tg-guest-main-4b7e', secretToken: 'tg-guest-main-secret-Vb3Nm2Lk1' };
const account = fakeAccount({ accountName: 'DO THI HANH' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 150_000;
/** 8 byte đầu của mọi file PNG. */
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let fake: TingeeFake;
let h: Harness;
let org: Org;
let ipnKey: string;
let http: Awaited<ReturnType<typeof listen>>;
const streams: SseClient[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [{ ...MAIN, accounts: [account] }] });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  org = await paidReadyOrg(h, { name: 'CLB Bóng bàn Tây Hồ', credential: MAIN, payout: PAYOUT });
  ipnKey = await ipnKeyOf(h, org.orgId);
  http = await listen(h.app);
});
beforeEach(async () => {
  fake.reset();
  fake.merchant(MAIN.clientId).linkReplies = [];
  await resetOrderRateLimit(h);
  await resetPaymentService(h, org.orgId);
});
afterAll(async () => {
  for (const s of streams) s.close();
  await http.close();
  await h.close();
  await fake.close();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const issuePaths = (body: unknown) => (errorOf(body).details as { issues: { path: string }[] }).issues.map((i) => i.path);
const linkCalls = () => fake.calls(CREATE_LINK_PATH);
const randomToken = () => randomBytes(16).toString('base64url');

/** Gửi Đơn không cookie (không đăng nhập). `key` mặc định là uuid mới. */
const guestPost = (slug: string, body: unknown, key: string = randomUUID()) =>
  h.http.post(ordersPath(slug)).set(IDEMPOTENCY_KEY_HEADER, key).send(body as object);

/** Body Đơn của Người mua không đăng nhập: `buyerInput` kèm email (và ghi đè tùy chọn). */
const guestBody = (
  tierId: string,
  quantity: number,
  email: string | undefined,
  buyer: Record<string, unknown> = {},
) => orderBody([{ ticketTypeId: tierId, quantity }], { buyer: { ...buyerInput, ...(email ? { email } : {}), ...buyer } });

const freeEvent = (capacity = 20) => eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity }]);
const paidEvent = () => eventOnSale(org, [{ name: 'Vé thường', price: PRICE, capacity: 10 }]);

interface UserRow {
  id: string;
  name: string;
  email_verified: boolean;
  consented_at: Date | null;
  platform_admin: boolean;
}
async function usersFor(email: string): Promise<UserRow[]> {
  const { rows } = await h.db.pool.query<UserRow>(
    'SELECT id, name, email_verified, consented_at, platform_admin FROM users WHERE email = $1',
    [email],
  );
  return rows;
}

async function sessionCount(userId: string): Promise<number> {
  const { rows } = await h.db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [
    userId,
  ]);
  return rows[0]!.n;
}

interface BuyerRow {
  id: string;
  user_id: string;
  status: string;
  buyer_name: string;
  buyer_phone: string;
  buyer_email: string;
  buyer_gender: string | null;
  buyer_age: number | null;
  access_token: string | null;
}
async function buyerRow(code: string): Promise<BuyerRow> {
  const { rows } = await h.db.pool.query<BuyerRow>(
    `SELECT id, user_id, status, buyer_name, buyer_phone, buyer_email, buyer_gender, buyer_age, access_token
       FROM orders WHERE code = $1`,
    [code],
  );
  return rows[0]!;
}

/** `user_id` của các Vé của Đơn (theo `seq`). */
async function ticketOwnersOf(orderId: string): Promise<string[]> {
  const { rows } = await h.db.pool.query<{ user_id: string }>('SELECT user_id FROM tickets WHERE order_id = $1 ORDER BY seq', [
    orderId,
  ]);
  return rows.map((r) => r.user_id);
}

const byToken = (code: string, token: string) => h.http.get(`/v1${guestOrderApiPath(code, token)}`);
const retryByToken = (code: string, token: string) => h.http.post(`/v1${guestPaymentLinkApiPath(code, token)}`).send();

function expectOrderNotFound(res: { status: number; body: unknown }, label = ''): void {
  expect(res.status, label).toBe(404);
  expect(errorOf(res.body), label).toMatchObject({ code: 'ORDER_NOT_FOUND', details: null });
}

/** Đơn có phí của một email mới, không đăng nhập (mặc định có link thanh toán của Tingee fake). */
async function placePaidGuest(options: { link?: boolean; quantity?: number } = {}) {
  const email = newEmail();
  const sale = await paidEvent();
  if (options.link === false) fake.merchant(MAIN.clientId).linkReplies = [{ code: '1006' }];
  const res = await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, options.quantity ?? 2, email)).expect(201);
  const order = parseOrder(res.body);
  return { email, sale, order, token: order.accessToken!, total: order.totalAmount };
}

const sendIpn = (placed: { order: BuyerOrderView; total: number }) =>
  postIpn(h, ipnKey, signIpn(MAIN.secretToken, fakeIpnPayload(placed.order.code, placed.total)));

/** Chạy handler email Vé của Đơn với transport giả riêng; trả các email đã gửi. */
async function sendTicketsEmail(orderId: string): Promise<FakeEmailTransport> {
  const email = new FakeEmailTransport();
  const sender: BuyerEmailSender = {
    db: h.db,
    email,
    tickets: h.app.get(TicketsService),
    reviewItems: h.app.get(ORDER_REVIEW_ITEMS),
    webOrigin: TEST_WEB_ORIGIN,
  };
  expect(await sendBuyerEmail(sender, { kind: BuyerEmailKind.TICKETS, orderId })).toBe('sent');
  return email;
}

describe('Checkout không đăng nhập', () => {
  it('GET /v1/events/:slug/checkout không cookie → 200 no-store: câu hỏi của form, không tự điền gì kể cả khi email đã có Đơn', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 5 }], {
      questions: [{ label: 'Size áo', kind: 'text', required: false }],
    });
    // Một Người mua không đăng nhập đã đặt ở Sự kiện này: lần mở form sau (vẫn ẩn danh) không lộ gì của Đơn đó.
    await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, 1, newEmail())).expect(201);
    const res = await h.http.get(`/v1/events/${sale.event.slug}/checkout`).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
    const form = CheckoutForm.parse(res.body);
    expect(form.questions.map((q) => q.label)).toEqual(['Size áo']);
    expect(form.buyer).toEqual({ name: '', phone: null, email: '', gender: null, age: null });
  });
});

describe('đặt Đơn không đăng nhập', () => {
  it('Đơn 0đ → 201 paid kèm Vé (QR) và accessToken; tạo tài khoản cho email (chưa đồng ý, không session); lưu email, giới tính, tuổi', async () => {
    const sale = await freeEvent();
    const tier = sale.tiers[0]!;
    const email = newEmail();
    expect(await usersFor(email)).toEqual([]);

    // Email nhập có chữ hoa và khoảng trắng: chuẩn hóa như email tài khoản.
    const res = await guestPost(
      sale.event.slug,
      guestBody(tier.id, 2, `  ${email.toUpperCase()} `, { gender: 'female', age: 27 }),
    ).expect(201);
    expect(res.headers['cache-control']).toBe('no-store');
    // Không cấp session: đặt xong vẫn là người lạ.
    expect(res.headers['set-cookie']).toBeUndefined();

    const order = parseOrder(res.body);
    expect(order).toMatchObject({
      buyerStatus: 'paid',
      totalAmount: 0,
      payment: null,
      buyer: { name: 'Nguyễn Văn An', phone: '+84912345678', email, gender: 'female', age: 27 },
    });
    expect(order.accessToken).toMatch(ORDER_ACCESS_TOKEN_PATTERN);
    expect(order.tickets.map((t) => ({ seq: t.seq, count: t.count, ticketTypeName: t.ticketTypeName }))).toEqual([
      { seq: 1, count: 2, ticketTypeName: 'Vé mời' },
      { seq: 2, count: 2, ticketTypeName: 'Vé mời' },
    ]);
    for (const ticket of order.tickets) expect(ticket.qr).toMatch(TICKET_QR_PATTERN);

    const users = await usersFor(email);
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ name: '', email_verified: true, consented_at: null, platform_admin: false });
    expect(await sessionCount(users[0]!.id)).toBe(0);

    expect(await buyerRow(order.code)).toMatchObject({
      user_id: users[0]!.id,
      status: 'paid',
      buyer_name: 'Nguyễn Văn An',
      buyer_phone: '+84912345678',
      buyer_email: email,
      buyer_gender: 'female',
      buyer_age: 27,
      access_token: order.accessToken,
    });
    expect(await inventory(h, tier.id)).toMatchObject({ sold: 2, held: 0 });
    // Email và mã truy cập không vào log.
    expect(h.logs.text).not.toContain(email);
    expect(h.logs.text).not.toContain(order.accessToken!);
  });

  it('thiếu email hoặc email sai dạng → 400 VALIDATION_FAILED tại buyer.email; không tạo Đơn, tài khoản hay giữ chỗ', async () => {
    const sale = await freeEvent();
    const tier = sale.tiers[0]!;
    const users = async () => (await h.db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0]!.n;
    const before = await users();

    const missing = await guestPost(sale.event.slug, guestBody(tier.id, 1, undefined)).expect(400);
    expect(errorOf(missing.body).code).toBe('VALIDATION_FAILED');
    expect(issuePaths(missing.body)).toEqual(['buyer.email']);
    for (const bad of ['khong-phai-email', '', '   ', 'a@', 42, null]) {
      const res = await guestPost(sale.event.slug, guestBody(tier.id, 1, undefined, { email: bad }));
      expect(res.status, String(bad)).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
      expect(issuePaths(res.body), String(bad)).toContain('buyer.email');
    }
    expect(await ordersOfEvent(h, sale.event.id)).toEqual([]);
    expect(await users()).toBe(before);
    expect(await inventory(h, tier.id)).toMatchObject({ sold: 0, held: 0 });
  });

  it.each([
    ['thiếu giới tính', { gender: undefined }, 'buyer.gender'],
    ['giới tính lạ', { gender: 'nam' }, 'buyer.gender'],
    ['thiếu tuổi', { age: undefined }, 'buyer.age'],
    ['tuổi 0', { age: 0 }, 'buyer.age'],
    ['tuổi 121', { age: 121 }, 'buyer.age'],
    ['tuổi âm', { age: -5 }, 'buyer.age'],
    ['tuổi lẻ', { age: 18.5 }, 'buyer.age'],
    ['tuổi là chuỗi', { age: '30' }, 'buyer.age'],
  ])('%s → 400 VALIDATION_FAILED tại đúng trường, không tạo tài khoản cho email', async (_label, buyer, path) => {
    const sale = await freeEvent();
    const email = newEmail();
    const res = await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, 1, email, buyer)).expect(400);
    expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    expect(issuePaths(res.body)).toEqual([path]);
    expect(await usersFor(email)).toEqual([]);
    expect(await ordersOfEvent(h, sale.event.id)).toEqual([]);
  });

  it('biên tuổi 1 và 120, đủ ba giới tính → 201, lưu đúng', async () => {
    const sale = await freeEvent();
    for (const [gender, age] of [['male', 1], ['female', 120], ['other', 64]] as const) {
      const res = await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, 1, newEmail(), { gender, age })).expect(201);
      const order = parseOrder(res.body);
      expect(order.buyer).toMatchObject({ gender, age });
      expect(await buyerRow(order.code)).toMatchObject({ buyer_gender: gender, buyer_age: age });
    }
  });

  it('cùng email hai lần (hai Sự kiện) → cùng một tài khoản, hai Đơn mỗi Đơn một mã truy cập riêng', async () => {
    const email = newEmail();
    const a = await freeEvent();
    const b = await freeEvent();
    const first = parseOrder((await guestPost(a.event.slug, guestBody(a.tiers[0]!.id, 1, email)).expect(201)).body);
    const second = parseOrder((await guestPost(b.event.slug, guestBody(b.tiers[0]!.id, 1, email)).expect(201)).body);

    const users = await usersFor(email);
    expect(users).toHaveLength(1);
    expect((await buyerRow(first.code)).user_id).toBe(users[0]!.id);
    expect((await buyerRow(second.code)).user_id).toBe(users[0]!.id);
    expect(first.accessToken).not.toBe(second.accessToken);
    // Mã truy cập của Đơn này không mở được Đơn kia (cùng email, cùng tài khoản).
    expectOrderNotFound(await byToken(first.code, second.accessToken!));
    expectOrderNotFound(await byToken(second.code, first.accessToken!));
  });

  it('hai request song song cùng email mới → đúng một tài khoản, cả hai Đơn thuộc tài khoản đó', async () => {
    const email = newEmail();
    const a = await freeEvent();
    const b = await freeEvent();
    const [first, second] = await Promise.all([
      guestPost(a.event.slug, guestBody(a.tiers[0]!.id, 1, email)),
      guestPost(b.event.slug, guestBody(b.tiers[0]!.id, 1, email)),
    ]);
    expect([first.status, second.status]).toEqual([201, 201]);
    const users = await usersFor(email);
    expect(users).toHaveLength(1);
    for (const res of [first, second]) expect((await buyerRow(parseOrder(res.body).code)).user_id).toBe(users[0]!.id);
  });

  it('cùng Idempotency-Key gửi lại → 200 đúng Đơn cũ (cùng mã, cùng accessToken), không thêm Đơn hay Vé', async () => {
    const email = newEmail();
    const sale = await freeEvent();
    const tier = sale.tiers[0]!;
    const key = randomUUID();
    const first = parseOrder((await guestPost(sale.event.slug, guestBody(tier.id, 2, email), key).expect(201)).body);
    const again = await guestPost(sale.event.slug, guestBody(tier.id, 2, email), key).expect(200);
    const replay = parseOrder(again.body);
    expect(replay.code).toBe(first.code);
    expect(replay.accessToken).toBe(first.accessToken);
    // Vé đã trả một lần ở response đầu: gửi lại cùng khóa không trả Vé nữa.
    expect(first.tickets).toHaveLength(2);
    expect(replay).toMatchObject({ tickets: [], ticketsShown: true });
    expect(await ordersOfEvent(h, sale.event.id)).toHaveLength(1);
    expect(await inventory(h, tier.id)).toMatchObject({ sold: 2, held: 0 });

    // Cùng khóa nhưng email khác là Người mua khác: Đơn mới của tài khoản khác, không trả Đơn của người trước.
    const otherEmail = newEmail();
    const other = parseOrder((await guestPost(sale.event.slug, guestBody(tier.id, 1, otherEmail), key).expect(201)).body);
    expect(other.code).not.toBe(first.code);
    expect(other.buyer.email).toBe(otherEmail);
  });

  it('Đơn có phí đang chờ, cùng email đặt tiếp ở cùng Sự kiện (khóa khác) → 409 PENDING_ORDER_EXISTS kèm mã Đơn đang chờ; email khác vẫn đặt được', async () => {
    const placed = await placePaidGuest();
    const tier = placed.sale.tiers[0]!;
    expect(placed.order.buyerStatus).toBe('awaiting_payment');

    const res = await guestPost(placed.sale.event.slug, guestBody(tier.id, 1, placed.email)).expect(409);
    const error = errorOf(res.body);
    expect(error.code).toBe('PENDING_ORDER_EXISTS');
    expect(PendingOrderExistsDetails.parse(error.details)).toEqual({ code: placed.order.code });
    expect(await ordersOfEvent(h, placed.sale.event.id)).toHaveLength(1);
    expect(await inventory(h, tier.id)).toMatchObject({ held: 2 });

    await guestPost(placed.sale.event.slug, guestBody(tier.id, 1, newEmail())).expect(201);
  });

  it('trần Vé 0đ tính theo tài khoản của email: đã nhận đủ giới hạn → 409 FREE_TICKET_LIMIT_REACHED; email khác không bị ảnh hưởng', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 30 }], { maxTicketsPerOrder: 3 });
    const tier = sale.tiers[0]!;
    const email = newEmail();
    await guestPost(sale.event.slug, guestBody(tier.id, 3, email)).expect(201);
    const capped = await guestPost(sale.event.slug, guestBody(tier.id, 1, email)).expect(409);
    expect(errorOf(capped.body).code).toBe('FREE_TICKET_LIMIT_REACHED');
    await guestPost(sale.event.slug, guestBody(tier.id, 3, newEmail())).expect(201);
    expect(await inventory(h, tier.id)).toMatchObject({ sold: 6, held: 0 });
  });

  it('giới hạn tốc độ tính theo tài khoản của email: lần tạo Đơn thứ 11 trong cửa sổ → 429 ORDER_RATE_LIMITED; email khác vẫn đặt được', async () => {
    const sale = await eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 30 }], { maxTicketsPerOrder: 20 });
    const tier = sale.tiers[0]!;
    const email = newEmail();
    for (let i = 0; i < 10; i++) await guestPost(sale.event.slug, guestBody(tier.id, 1, email)).expect(201);
    const limited = await guestPost(sale.event.slug, guestBody(tier.id, 1, email)).expect(429);
    expect(errorOf(limited.body).code).toBe('ORDER_RATE_LIMITED');
    await guestPost(sale.event.slug, guestBody(tier.id, 1, newEmail())).expect(201);
  });

  it('email của tài khoản đã có (đã xác minh): Đơn gắn vào tài khoản đó, không tạo tài khoản mới, không đổi tài khoản; chủ tài khoản thấy Đơn ở /v1/me/orders', async () => {
    const existing = await signUp(h);
    const sale = await freeEvent();
    const [before] = await usersFor(existing.email);
    const sessionsBefore = await sessionCount(existing.userId);

    const res = await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, 1, existing.email)).expect(201);
    expect(res.headers['set-cookie']).toBeUndefined();
    const order = parseOrder(res.body);
    expect((await buyerRow(order.code)).user_id).toBe(existing.userId);
    expect(await usersFor(existing.email)).toEqual([before]);
    expect(await sessionCount(existing.userId)).toBe(sessionsBefore);

    const mine = parseOrder((await h.http.get(`/v1/me/orders/${order.code}`).set('cookie', existing.cookie).expect(200)).body);
    expect(mine.code).toBe(order.code);
    expect(mine.accessToken).toBe(order.accessToken);
  });
});

describe('đặt Đơn khi đang đăng nhập', () => {
  it('body gửi email khác email tài khoản: Đơn vẫn thuộc tài khoản của session, buyer_email là email đã nhập, không tạo tài khoản cho email đó; email Vé gửi tới email đã nhập', async () => {
    const buyer = await signUp(h);
    const other = newEmail();
    const sale = await freeEvent();
    const res = await postOrder(h, buyer, sale.event.slug, guestBody(sale.tiers[0]!.id, 2, other)).expect(201);
    const order = parseOrder(res.body);
    expect(order.buyer.email).toBe(other);

    const row = await buyerRow(order.code);
    expect(row).toMatchObject({ user_id: buyer.userId, buyer_email: other });
    expect(await usersFor(other)).toEqual([]);
    // Chủ Đơn là tài khoản đăng nhập: đọc được bằng session, và Vé thuộc tài khoản đó.
    await h.http.get(`/v1/me/orders/${order.code}`).set('cookie', buyer.cookie).expect(200);
    expect(await ticketOwnersOf(row.id)).toEqual([buyer.userId, buyer.userId]);

    const sent = (await sendTicketsEmail(row.id)).sent;
    expect(sent.map((m) => m.to)).toEqual([other]);
  });

  it('body không gửi email → buyer_email là email tài khoản', async () => {
    const buyer = await signUp(h);
    const sale = await freeEvent();
    const res = await postOrder(h, buyer, sale.event.slug, guestBody(sale.tiers[0]!.id, 1, undefined)).expect(201);
    const order = parseOrder(res.body);
    expect(order.buyer.email).toBe(buyer.email);
    expect(await buyerRow(order.code)).toMatchObject({ user_id: buyer.userId, buyer_email: buyer.email });
  });
});

describe('Đơn có phí không đăng nhập (Tingee fake)', () => {
  it('201 pending có link; returnUrl gửi Tingee kèm ?k=<mã truy cập>; IPN đúng tiền → paid; GET /v1/orders/:code?k= trả Vé kèm QR', async () => {
    const placed = await placePaidGuest();
    const { order, token } = placed;
    expect(order).toMatchObject({ buyerStatus: 'awaiting_payment', totalAmount: 2 * PRICE, tickets: [] });
    expect(order.payment?.checkoutUrl).toMatch(new RegExp(`^${fake.url}/checkout/${order.code}`));
    const [call] = linkCalls();
    expect(linkCalls()).toHaveLength(1);
    expect(call!.body.returnUrl).toBe(`${TEST_WEB_ORIGIN}/orders/${order.code}?k=${token}`);

    // Trước khi trả tiền: Trang Đơn theo mã truy cập là đúng Đơn vừa đặt.
    const pending = await byToken(order.code, token).expect(200);
    expect(pending.headers['cache-control']).toBe('no-store');
    expect(pending.headers['referrer-policy']).toBe('no-referrer');
    expect(pending.headers['set-cookie']).toBeUndefined();
    expect(parseOrder(pending.body)).toMatchObject({
      code: order.code,
      buyerStatus: 'awaiting_payment',
      accessToken: token,
      buyer: { email: placed.email, gender: 'male', age: 30 },
      payment: { checkoutUrl: order.payment!.checkoutUrl, linkError: null },
    });

    await sendIpn(placed).expect(200);
    expect(await orderState(h, order.code)).toMatchObject({ status: 'paid', tickets: 2 });
    const paid = parseOrder((await byToken(order.code, token).expect(200)).body);
    expect(paid.buyerStatus).toBe('paid');
    expect(paid.tickets.map((t) => t.seq)).toEqual([1, 2]);
    for (const ticket of paid.tickets) expect(ticket.qr).toMatch(TICKET_QR_PATTERN);
    expect(new Set(paid.tickets.map((t) => t.qr)).size).toBe(2);
    // Mã truy cập đi trong query: log request không được chứa nó.
    expect(h.logs.text).not.toContain(token);
  });

  it('mã truy cập sai, sai dạng, thiếu, của Đơn khác, mã Đơn lạ → cùng một 404 ORDER_NOT_FOUND ở cả ba route; không gọi Tingee', async () => {
    const placed = await placePaidGuest({ link: false });
    const other = await placePaidGuest({ link: false });
    const { code } = placed.order;
    const callsBefore = linkCalls().length;

    const cases: [string, string][] = [
      ['mã ngẫu nhiên đúng dạng', `/orders/${code}?k=${randomToken()}`],
      ['mã của Đơn khác', `/orders/${code}?k=${other.token}`],
      ['thiếu k', `/orders/${code}`],
      ['k rỗng', `/orders/${code}?k=`],
      ['thiếu một ký tự', `/orders/${code}?k=${placed.token.slice(1)}`],
      ['thừa một ký tự', `/orders/${code}?k=${placed.token}A`],
      ['ký tự ngoài base64url', `/orders/${code}?k=${placed.token.slice(1)}%2B`],
      ['k lặp (mảng)', `/orders/${code}?k=${placed.token}&k=${placed.token}`],
      ['mã Đơn không có', `/orders/TKZZZZZZZZ?k=${placed.token}`],
      ['mã Đơn sai dạng', `/orders/khong-phai-ma?k=${placed.token}`],
      ['mã Đơn chữ thường', `/orders/${code.toLowerCase()}?k=${placed.token}`],
    ];
    const bodies = new Set<string>();
    for (const [label, path] of cases) {
      const [base, query = ''] = path.split('?');
      const suffix = query ? `?${query}` : '';
      const get = await h.http.get(`/v1${path}`);
      expectOrderNotFound(get, `GET ${label}`);
      bodies.add(JSON.stringify(get.body));
      expectOrderNotFound(await h.http.post(`/v1${base}/payment-link${suffix}`).send(), `POST ${label}`);
      const stream = await openSse(http.baseUrl, `/v1${base}/live${suffix}`, { origin: TEST_WEB_ORIGIN });
      streams.push(stream);
      await stream.ended;
      expect(stream.status, `SSE ${label}`).toBe(404);
      expect(errorOf(JSON.parse(stream.text())).code, `SSE ${label}`).toBe('ORDER_NOT_FOUND');
    }
    // Không phân biệt "Đơn không có" với "sai mã": mọi phản hồi giống hệt nhau.
    expect(bodies.size).toBe(1);
    expect(linkCalls()).toHaveLength(callsBefore);
    // Mã đúng vẫn mở được sau loạt thử sai (không khóa Đơn).
    await byToken(code, placed.token).expect(200);
  });

  it('Đơn chưa có mã truy cập (Đơn cũ, access_token NULL) → 404 ORDER_NOT_FOUND với mọi k; chủ Đơn đăng nhập vẫn đọc được, accessToken null', async () => {
    const buyer = await signUp(h);
    const sale = await freeEvent();
    const order = parseOrder(
      (await postOrder(h, buyer, sale.event.slug, guestBody(sale.tiers[0]!.id, 1, undefined)).expect(201)).body,
    );
    const token = order.accessToken!;
    await byToken(order.code, token).expect(200);

    // Như Đơn tạo trước migration: cột để trống (ghi bằng role migrator).
    const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1, applicationName: 'tickee-test-guest' });
    try {
      await migrator.pool.query('UPDATE orders SET access_token = NULL WHERE code = $1', [order.code]);
    } finally {
      await migrator.close();
    }
    for (const k of [token, randomToken(), '', 'null']) {
      expectOrderNotFound(await h.http.get(`/v1/orders/${order.code}`).query({ k }), k);
    }
    expectOrderNotFound(await h.http.get(`/v1/orders/${order.code}`));
    const mine = parseOrder((await h.http.get(`/v1/me/orders/${order.code}`).set('cookie', buyer.cookie).expect(200)).body);
    expect(mine.accessToken).toBeNull();
    expect(mine.buyerStatus).toBe('paid');
  });

  it('SSE theo mã truy cập: IPN đúng tiền → stream nhận order_changed; stream của Đơn khác không nhận', async () => {
    const a = await placePaidGuest();
    const b = await placePaidGuest({ quantity: 1 });
    const open = async (placed: typeof a) => {
      const s = await openSse(http.baseUrl, `/v1${guestOrderLiveApiPath(placed.order.code, placed.token)}`, {
        origin: TEST_WEB_ORIGIN,
      });
      streams.push(s);
      return s;
    };
    const streamA = await open(a);
    const streamB = await open(b);
    expect(streamA.status).toBe(200);
    expect(streamA.headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(streamA.headers['access-control-allow-origin']).toBe(TEST_WEB_ORIGIN);
    expect(streamB.status).toBe(200);

    await sendIpn(a).expect(200);
    const [signal] = await streamA.waitForMessages(1, 2_000);
    // Chỉ là tín hiệu: không mang dữ liệu Đơn.
    expect(signal!.raw).toBe('{"type":"order_changed"}');
    await sleep(300);
    expect(streamB.messages).toEqual([]);
    expect(parseOrder((await byToken(a.order.code, a.token).expect(200)).body).buyerStatus).toBe('paid');
  });

  it('thử lại link theo mã truy cập: Tingee từ chối lần đầu → Đơn chờ chưa có link; POST …/payment-link?k= → 200 có checkoutUrl, returnUrl vẫn kèm mã truy cập', async () => {
    const placed = await placePaidGuest({ link: false });
    const { order, token } = placed;
    expect(order).toMatchObject({
      buyerStatus: 'awaiting_payment',
      payment: { checkoutUrl: null, linkError: 'provider_error' },
    });
    expect(linkCalls()).toHaveLength(1);

    const res = await retryByToken(order.code, token).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const retried = parseOrder(res.body);
    expect(retried.code).toBe(order.code);
    expect(retried.payment).toMatchObject({ linkError: null });
    expect(retried.payment!.checkoutUrl).toMatch(new RegExp(`^${fake.url}/checkout/${order.code}`));
    expect(linkCalls()).toHaveLength(2);
    expect(linkCalls()[1]!.body.returnUrl).toBe(`${TEST_WEB_ORIGIN}/orders/${order.code}?k=${token}`);

    // Đã có link: gọi lại không tạo link mới.
    const again = parseOrder((await retryByToken(order.code, token).expect(200)).body);
    expect(again.payment!.checkoutUrl).toBe(retried.payment!.checkoutUrl);
    expect(linkCalls()).toHaveLength(2);
    // Trả tiền qua link vừa tạo → paid.
    await sendIpn(placed).expect(200);
    expect(parseOrder((await byToken(order.code, token).expect(200)).body).buyerStatus).toBe('paid');
  });
});

describe('sau khi mua không đăng nhập', () => {
  it('email Vé của Đơn không đăng nhập: gửi tới email đã nhập, mỗi Vé một ảnh PNG nhúng (cid có trong HTML, đúng chuỗi QR của Vé), không có link nào', async () => {
    const email = newEmail();
    const sale = await freeEvent();
    const order = parseOrder((await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, 3, email)).expect(201)).body);
    const row = await buyerRow(order.code);

    const { sent } = await sendTicketsEmail(row.id);
    expect(sent).toHaveLength(1);
    const message = sent[0]!;
    expect(message.to).toBe(email);
    expect(message.inlineImages).toHaveLength(3);
    for (const [i, image] of message.inlineImages!.entries()) {
      const ticket = order.tickets[i]!;
      expect(image.cid).toBe(ticketQrCid(ticket.seq));
      expect(image.contentType).toBe('image/png');
      expect(image.content.subarray(0, 8)).toEqual(PNG_MAGIC);
      // Không có bộ giải mã QR trong api: so với ảnh sinh từ đúng chuỗi QR mà Trang Đơn trả (sinh ảnh là tất định).
      expect(image.content.equals(await ticketQrPng(ticket.qr))).toBe(true);
      expect(message.html).toContain(`src="cid:${image.cid}"`);
    }
    expect(new Set(message.inlineImages!.map((i) => i.cid)).size).toBe(3);
    expect(message.html.match(/<img /g)).toHaveLength(3);

    // Email không có link nào và không lộ mã truy cập của Đơn: Người mua chỉ xem Mã QR vé trong email.
    expect(`${message.text}${message.html}`).not.toMatch(/https?:\/\/|\/orders\//);
    expect(`${message.text}${message.html}`).not.toContain(order.accessToken!);
    expect(message.text).toContain('Người mua: ');
  });

  it('Người mua không đăng nhập sau đó đăng nhập OTP bằng đúng email → cùng tài khoản (đã xác minh), Đơn và Vé thuộc tài khoản đó, đọc được ở /v1/me/orders', async () => {
    const email = newEmail();
    const free = await freeEvent();
    const freeOrder = parseOrder((await guestPost(free.event.slug, guestBody(free.tiers[0]!.id, 2, email)).expect(201)).body);
    const [guestUser] = await usersFor(email);
    expect(guestUser).toMatchObject({ email_verified: true, consented_at: null });

    // Chưa đăng nhập thì route của tài khoản vẫn cần session.
    await h.http.get(`/v1/me/orders/${freeOrder.code}`).expect(401);

    const signedIn = await signUp(h, email);
    expect(signedIn.userId).toBe(guestUser!.id);
    const users = await usersFor(email);
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ id: guestUser!.id, email_verified: true });
    expect(users[0]!.consented_at).not.toBeNull();

    // Vé của Đơn thuộc đúng tài khoản đó.
    const owners = await h.db.pool.query<{ user_id: string }>(
      'SELECT t.user_id FROM tickets t JOIN orders o ON o.id = t.order_id WHERE o.code = $1',
      [freeOrder.code],
    );
    expect(owners.rows.map((r) => r.user_id)).toEqual([guestUser!.id, guestUser!.id]);
    // Vé đã được trả một lần ở response tạo Đơn: route của tài khoản đọc được Đơn nhưng không trả Vé nữa.
    const mine = parseOrder((await h.http.get(`/v1/me/orders/${freeOrder.code}`).set('cookie', signedIn.cookie).expect(200)).body);
    expect(mine).toMatchObject({ code: freeOrder.code, buyerStatus: 'paid', tickets: [], ticketsShown: true });
    // Tài khoản khác đăng nhập không thấy Đơn này qua route của tài khoản (mã truy cập là đường riêng).
    const stranger = await signUp(h);
    expectOrderNotFound(await h.http.get(`/v1/me/orders/${freeOrder.code}`).set('cookie', stranger.cookie));
  });

  it('BTC xem chi tiết Đơn: buyerGender, buyerAge và email Người mua không đăng nhập đã nhập; Đơn cũ (NULL) → null', async () => {
    const email = newEmail();
    const sale: SaleEvent = await freeEvent();
    const order = parseOrder(
      (await guestPost(sale.event.slug, guestBody(sale.tiers[0]!.id, 1, email, { gender: 'other', age: 52 })).expect(201)).body,
    );
    const detailOf = async () =>
      EventOrderDetail.parse(
        (await h.http.get(`${eventsPath(org, sale.event.id)}/orders/${order.code}`).set('cookie', org.owner.cookie).expect(200)).body,
      );
    const detail = await detailOf();
    expect(detail).toMatchObject({ code: order.code, buyerEmail: email, buyerGender: 'other', buyerAge: 52 });
    // Chi tiết của BTC không mang mã truy cập của Đơn.
    expect(JSON.stringify(detail)).not.toContain(order.accessToken!);

    const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1, applicationName: 'tickee-test-guest' });
    try {
      await migrator.pool.query('UPDATE orders SET buyer_gender = NULL, buyer_age = NULL WHERE code = $1', [order.code]);
    } finally {
      await migrator.close();
    }
    expect(await detailOf()).toMatchObject({ buyerGender: null, buyerAge: null });
    const legacy = parseOrder((await byToken(order.code, order.accessToken!).expect(200)).body);
    expect(legacy.buyer).toMatchObject({ gender: null, age: null });
  });
});
