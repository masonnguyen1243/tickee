import type { Locator, Page, Route } from '@playwright/test';

import { PORT_PUBLIC_EVENT } from '../playwright.config';
import { expect, test } from './fixtures';
import { apiError, corsHeaders, EMAIL, me, mockIdentityApi, signInThroughForm, unauthenticated, type Handler, type Reply } from './identity-mock';
import {
  PRICEY_TIER_NAME,
  SLUG_BUY,
  SLUG_DRAFT,
  SLUG_FREE,
  SLUG_HIDDEN,
  SLUG_PRICEY,
  TIER_FREE_ID,
  TIER_FREE_ONLY_ID,
  TIER_PAID_ID,
  TIER_PRICEY_ID,
} from './public-event-api';
import { expectQrImageEncodes } from './qr-image';

/*
 * Story 3.1: chọn Vé trên trang Sự kiện (`quantity-stepper`, `purchase-bar`), bấm "Mua" → thẳng Checkout đúng lựa chọn
 * (mua vé không cần đăng nhập), phễu `buy_clicked`/`login_completed`. Story 3.2: form mua ở Checkout (Họ tên, SĐT,
 * Email, Giới tính, Tuổi, câu hỏi của BTC), "Gửi Đơn" (lỗi tại trường, hết chỗ, Đơn chờ, lỗi mạng rồi "Thử lại" cùng
 * khóa) và trang Đơn `/orders/:code` (chỉ mở bằng mã truy cập `?k=…` qua `/v1/orders/:code…`; người mua không đăng
 * nhập). Phần tĩnh (trang Sự kiện và Checkout) SSR
 * từ API giả `e2e/public-event-api.ts`; `/availability`, `/funnel-events`, `/identity/*`, `/checkout` và
 * `/orders` gọi từ trình duyệt nên giả bằng `page.route`. Sự kiện `SLUG_BUY`: "Vé phổ thông" 0đ rồi "Vé VIP"
 * 300.000đ, giới hạn 4 Vé/Đơn. Story 3.4: màn thanh toán của Trang Đơn (`payment-summary`, `recipient-trust-block`,
 * `countdown-chip`), redirect toàn trang sang trang Tingee giả (`CHECKOUT_URL`), "Thử lại" tạo link, đồng hồ về 0
 * (`page.clock`), tạm ngừng bán.
 */

const ORIGIN = `http://localhost:${PORT_PUBLIC_EVENT}`;
test.use({ baseURL: ORIGIN });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VIP = 'Vé VIP';
const BASIC = 'Vé phổ thông';
const CHECKOUT = `/e/${SLUG_BUY}/checkout`;

type Tier = { ticketTypeId: string; status: string; remaining: number; saleStartsAt: null };
type Availability = { eventReason: string | null; tiers: Tier[] };

const tier = (ticketTypeId: string, patch: Partial<Tier> = {}): Tier => ({
  ticketTypeId,
  status: 'on_sale',
  remaining: 50,
  saleStartsAt: null,
  ...patch,
});
const ok = (tiers: Tier[], eventReason: string | null = null): Availability => ({ eventReason, tiers });
const ON_SALE = ok([tier(TIER_FREE_ID, { remaining: 20 }), tier(TIER_PAID_ID, { remaining: 3 })]);

/** Giả `/availability`; trả về hàm đổi phản hồi. */
async function mockAvailability(page: Page, initial: Availability) {
  let body = initial;
  await page.route('**/v1/events/*/availability', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true' },
      body: JSON.stringify(body),
    }),
  );
  return {
    set: (next: Availability) => {
      body = next;
    },
  };
}

type FunnelCall = { slug: string; body: { type: string; funnelId: string; loginRequired?: boolean } };

/** Giả `POST /v1/events/:slug/funnel-events` (204, hoặc lỗi mạng khi `fail`); trả về danh sách lời gọi. */
async function mockFunnel(page: Page, { fail = false } = {}): Promise<FunnelCall[]> {
  const calls: FunnelCall[] = [];
  const cors = {
    'access-control-allow-origin': ORIGIN,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  };
  await page.route('**/v1/events/*/funnel-events', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const slug = decodeURIComponent(/\/events\/([^/]+)\/funnel-events/.exec(request.url())![1]!);
    calls.push({ slug, body: request.postDataJSON() as FunnelCall['body'] });
    if (fail) return route.abort('failed');
    return route.fulfill({ status: 204, headers: cors });
  });
  return calls;
}

const ORDER_CODE = 'TK8F3Q2AXM';
const Q_SIZE = '019a3b2c-0900-7abc-8def-000000000001';
const Q_LEVEL = '019a3b2c-0900-7abc-8def-000000000002';
const OPT_BEGINNER = '019a3b2c-0a00-7abc-8def-000000000001';
const OPT_GOOD = '019a3b2c-0a00-7abc-8def-000000000002';
const Q_SHIRT = '019a3b2c-0900-7abc-8def-000000000003';
const QUESTIONS = [
  { id: Q_SIZE, position: 0, label: 'Size áo', kind: 'text', required: true, options: [] },
  {
    id: Q_LEVEL,
    position: 1,
    label: 'Trình độ',
    kind: 'choice',
    required: true,
    options: [
      { id: OPT_BEGINNER, label: 'Mới chơi' },
      { id: OPT_GOOD, label: 'Khá' },
    ],
  },
  {
    id: Q_SHIRT,
    position: 2,
    label: 'Nhận áo',
    kind: 'choice',
    required: false,
    options: [
      { id: '019a3b2c-0a00-7abc-8def-000000000003', label: 'Có' },
      { id: '019a3b2c-0a00-7abc-8def-000000000004', label: 'Không' },
    ],
  },
];
type Prefill = { name: string; phone: string | null; email: string; gender: string | null; age: number | null };
/** Tự điền của tài khoản đang đăng nhập đã từng đặt Đơn. */
const PREFILL: Prefill = { name: 'Nguyễn Văn An', phone: '+84912345678', email: EMAIL, gender: 'male', age: 30 };
/** Không đăng nhập: api không tự điền gì. */
const NO_PREFILL: Prefill = { name: '', phone: null, email: '', gender: null, age: null };
/** Mã truy cập Đơn giả: 22 ký tự base64url. */
const ACCESS_TOKEN = 'Zx9_aB3-kLm0Qr7Tu1Vw2y';
const WRONG_TOKEN = 'aB3-kLm0Qr7Tu1Vw2yZx9_';
/** Khóa `localStorage` của mã truy cập Đơn đã nhớ (`lib/order/access.ts`). */
const ACCESS_STORAGE_KEY = 'tickee:order-access';

/** Trang thanh toán của Tingee (giả): "Thanh toán" redirect toàn trang tới đây. */
const CHECKOUT_URL = `https://pay.tingee.test/checkout/${ORDER_CODE}?r=1`;
const ORGANIZER = 'CLB Chạy Bộ Phố Cổ';
const SERVER_NOW = '2026-11-10T01:00:00.000Z';
/** Phần thanh toán giả (Story 3.4): đã có link, người nhận là tài khoản mặc định của BTC. */
const payment = (patch: Record<string, unknown> = {}) => ({
  checkoutUrl: CHECKOUT_URL,
  linkError: null,
  recipient: { organizationName: ORGANIZER, accountName: 'NGUYEN VAN TUAN', bankName: 'Vietcombank' },
  ...patch,
});

/** `BuyerOrderView` giả (Đơn 2 Vé VIP, đang chờ thanh toán, đã có link thanh toán 15 phút). */
const buyerOrder = (patch: Record<string, unknown> = {}) => ({
  code: ORDER_CODE,
  buyerStatus: 'awaiting_payment',
  event: { slug: SLUG_BUY, name: 'Giải chạy Hồ Gươm mùa thu 2026', startsAt: '2099-11-15T07:00:00+07:00', ended: false },
  items: [{ ticketTypeId: TIER_PAID_ID, name: VIP, unitPrice: 300_000, quantity: 2, amount: 600_000 }],
  totalAmount: 600_000,
  buyer: { name: 'Nguyễn Văn An', phone: '+84912345678', email: EMAIL, gender: 'male', age: 30 },
  // Người mua không đăng nhập: Đơn chỉ mở bằng mã truy cập trên link.
  accessToken: ACCESS_TOKEN,
  ticketsShown: false,
  answers: [{ questionId: Q_SIZE, label: 'Size áo', answer: 'M' }],
  refundPolicy: 'Hoàn 100% nếu hủy trước 7 ngày.',
  createdAt: '2026-11-10T01:00:00.000Z',
  expiresAt: '2026-11-10T01:15:00.000Z',
  serverNow: SERVER_NOW,
  payment: payment(),
  tickets: [],
  organizer: { name: ORGANIZER, contactPhone: '0901234567', contactEmail: 'lienhe@clbchaybo.vn' },
  moneyReceived: false,
  refundPending: false,
  refundRecorded: false,
  ...patch,
});

const FREE_CODE = 'TKFREE2345';
const FREE_EVENT_NAME = 'Workshop pha cà phê miễn phí';
const FREE_TIER = 'Vé tham dự';
/** Id Vé giả thứ `n` (uuid, nhóm cuối 12 chữ số). */
const ticketId = (n: number) => `019a3b2c-0b00-7abc-8def-${String(n).padStart(12, '0')}`;
/** Mã QR vé giả đúng mẫu `t<k>.<ticketId>.<sig>` (Story 3.3): chữ ký đúng 43 ký tự base64url. */
const ticketQr = (n: number) => `t1.${ticketId(n)}.${String(n).padStart(43, 'q')}`;
/** Token link chia sẻ giả (Story 3.8): 22 ký tự base64url. */
const shareToken = (n: number) => `share${String(n).padStart(17, 'S')}`;
/** Đơn 0đ đã `paid` với `count` Vé (Story 3.3). */
const freeOrder = (count = 2) =>
  buyerOrder({
    code: FREE_CODE,
    buyerStatus: 'paid',
    event: { slug: SLUG_FREE, name: FREE_EVENT_NAME, startsAt: '2099-11-15T07:00:00+07:00', ended: false },
    items: [{ ticketTypeId: TIER_FREE_ONLY_ID, name: FREE_TIER, unitPrice: 0, quantity: count, amount: 0 }],
    totalAmount: 0,
    payment: null,
    tickets: Array.from({ length: count }, (_, i) => ({
      id: ticketId(i + 1),
      seq: i + 1,
      count,
      ticketTypeName: FREE_TIER,
      holderName: 'Nguyễn Văn An',
      qr: ticketQr(i + 1),
      shareToken: shareToken(i + 1),
    })),
  });

type OrderCall = { key: string | null; body: Record<string, unknown> };
/** Đơn mở được bằng mã truy cập: `token` đúng mới trả `reply`, sai → 404 `ORDER_NOT_FOUND` như api. */
type GuestOrder = { token: string; reply: Reply | (() => Reply) };
type OrdersMockOptions = {
  /** Phần tự điền của `GET …/checkout`. */
  buyer?: Prefill;
  /** Thay phản hồi của `GET …/checkout` (vd. `CONSENT_REQUIRED`); trả `null` để dùng phản hồi mặc định. */
  checkout?: () => Reply | null;
  /** Phản hồi của lần gửi Đơn thứ `n` (từ 0); `'abort'` = lỗi mạng. Mặc định 201 `buyerOrder()`. */
  submit?: (call: OrderCall, n: number) => Reply | 'abort';
  /** `GET /orders/:code?k=<ACCESS_TOKEN>` theo mã Đơn; mã khác → 404 `ORDER_NOT_FOUND`. */
  orders?: Record<string, Reply>;
  /** Như `orders` nhưng chọn được mã truy cập đúng và trả lời theo lần gọi; mặc định không có thêm Đơn nào. */
  guest?: Record<string, GuestOrder>;
  /** Phản hồi của lần thử lại link thứ `n` (`POST /orders/:code/payment-link?k=`); mặc định 404. */
  retryLink?: (code: string, n: number) => Reply | Promise<Reply>;
};

/** SSE `GET …/orders/:code/live` giả của spec này: luôn 503 (không có realtime), Trang Đơn rơi về polling. */
const NO_LIVE: Reply = apiError(503, 'SERVICE_UNAVAILABLE');

/** Đường duy nhất của Đơn (người mua không đăng nhập): `/v1/orders/:code`, `…/live`, `…/payment-link`, luôn kèm `?k=`. */
const GUEST_ORDER_URL = /\/v1\/orders\/([^/?]+)(\/live|\/payment-link)?(\?.*)?$/;

/**
 * Giả `GET /events/:slug/checkout`, `POST /events/:slug/orders` và đường mã truy cập của Đơn (`GET /orders/:code?k=`,
 * `POST …/payment-link?k=`, SSE `…/live?k=`) — SSE luôn 503 (realtime ở `order-live.spec.ts`). Trả về các lần gửi Đơn,
 * số lần tải form mua, mã Đơn của các lần thử lại link, và mọi lời gọi tới đường của Đơn (`"GET /orders/TK…?k=…"`).
 */
async function mockOrders(
  page: Page,
  options: OrdersMockOptions = {},
): Promise<{ calls: OrderCall[]; checkoutLoads: () => number; retries: string[]; guestCalls: string[] }> {
  const cors = corsHeaders(ORIGIN);
  const calls: OrderCall[] = [];
  const guestCalls: string[] = [];
  let checkoutLoads = 0;
  const submit = options.submit ?? ((): Reply => ({ status: 201, body: buyerOrder() }));
  const orders = options.orders ?? { [ORDER_CODE]: { status: 200, body: buyerOrder() } };
  const guest: Record<string, GuestOrder> = { ...options.guest };
  // Tra theo mã mỗi lần gọi: test đổi `orders[code]` giữa chừng (Đơn chuyển trạng thái).
  for (const code of Object.keys(orders)) guest[code] ??= { token: ACCESS_TOKEN, reply: () => orders[code]! };
  const reply = (route: Route, r: Reply) =>
    route.fulfill({
      status: r.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: r.body === undefined ? '' : JSON.stringify(r.body),
    });
  const record = (list: string[], route: Route) => {
    const url = new URL(route.request().url());
    list.push(`${route.request().method()} ${url.pathname.replace(/^.*\/v1/, '')}${url.search}`);
  };
  const retries: string[] = [];
  const retry = async (code: string): Promise<Reply> => {
    retries.push(code);
    return options.retryLink ? await options.retryLink(code, retries.length - 1) : apiError(404, 'ORDER_NOT_FOUND');
  };
  await page.route('**/v1/events/*/checkout', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    checkoutLoads += 1;
    return reply(route, options.checkout?.() ?? { status: 200, body: { questions: QUESTIONS, buyer: options.buyer ?? PREFILL } });
  });
  await page.route('**/v1/events/*/orders', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const call = { key: request.headers()['idempotency-key'] ?? null, body: request.postDataJSON() as Record<string, unknown> };
    calls.push(call);
    const result = submit(call, calls.length - 1);
    return result === 'abort' ? route.abort('failed') : reply(route, result);
  });
  await page.route(GUEST_ORDER_URL, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    record(guestCalls, route);
    const url = new URL(request.url());
    const [, rawCode, sub] = GUEST_ORDER_URL.exec(url.pathname)!;
    const code = decodeURIComponent(rawCode!);
    const order = guest[code];
    // Như api: không có Đơn hay sai mã truy cập đều là "không tìm thấy" (không lộ Đơn có tồn tại hay không).
    if (!order || url.searchParams.get('k') !== order.token) return reply(route, apiError(404, 'ORDER_NOT_FOUND'));
    if (sub === '/live') return reply(route, NO_LIVE);
    if (sub === '/payment-link') return reply(route, await retry(code));
    return reply(route, typeof order.reply === 'function' ? order.reply() : order.reply);
  });
  return { calls, checkoutLoads: () => checkoutLoads, retries, guestCalls };
}

/** `/identity/*` giả với `me` đổi theo trạng thái đăng nhập. Kèm Checkout/Đơn giả mặc định. */
async function mockAccount(page: Page, initial: { signedIn: boolean; consentRequired?: boolean }) {
  await mockOrders(page);
  /** `meFails`: `me` trả 500 (api lỗi), bất kể trạng thái đăng nhập. */
  const state = { signedIn: initial.signedIn, consentedAt: initial.consentRequired ? null : CONSENTED, meFails: false };
  const handlers: Record<string, Handler> = {
    'GET /identity/me': () => {
      if (state.meFails) return apiError(500, 'INTERNAL_ERROR');
      return state.signedIn ? me(state.consentedAt) : unauthenticated();
    },
    'POST /identity/sign-in': (): Reply => {
      state.signedIn = true;
      return { status: 200, body: { consentRequired: state.consentedAt === null } };
    },
    'POST /identity/consent': () => {
      state.consentedAt = CONSENTED;
      return me(CONSENTED);
    },
  };
  const calls = await mockIdentityApi(page, handlers, { origin: ORIGIN });
  return { state, calls };
}

const genderRadio = (page: Page, label: string) =>
  page.getByRole('group', { name: /^Giới tính/ }).getByRole('radio', { name: label, exact: true });
const sendButton = (page: Page) => bar(page).getByRole('button', { name: 'Gửi Đơn' });
const stepperValue = (page: Page, name: string) =>
  page.getByRole('group', { name: `Số vé ${name}` }).locator('[data-slot="quantity-stepper-value"]');
const plus = (page: Page, name: string) => page.getByRole('button', { name: `Tăng số vé ${name}` });
const minus = (page: Page, name: string) => page.getByRole('button', { name: `Giảm số vé ${name}` });
const bar = (page: Page) => page.locator('[data-slot="purchase-bar"]');

async function pick(page: Page, name: string, times: number): Promise<void> {
  for (let i = 0; i < times; i++) await plus(page, name).click();
  await expect(stepperValue(page, name)).toHaveText(String(times));
}

/** Ở trần: bấm "+" bằng Enter và Space không tăng số Vé, không đổi tổng. */
async function expectPlusBlockedByKeyboard(page: Page, name: string, value: string, total: string): Promise<void> {
  await plus(page, name).focus();
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(stepperValue(page, name)).toHaveText(value);
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText(total);
  }
  await expect(plus(page, name)).toBeFocused();
}

/** `returnTo` của màn đăng nhập hiện tại, tách thành đường dẫn và query. */
function returnToOf(page: Page): URL {
  const returnTo = new URL(page.url()).searchParams.get('returnTo');
  expect(returnTo).toBeTruthy();
  return new URL(returnTo!, ORIGIN);
}

async function expectSummary(page: Page, lines: string[], count: number, total: string): Promise<void> {
  const summary = page.locator('[data-slot="order-summary"]');
  await expect(page.getByRole('heading', { level: 1, name: 'Tóm tắt Đơn' })).toBeVisible();
  await expect(summary.locator('[data-slot="order-summary-line"]')).toHaveText(lines);
  await expect(summary.locator('[data-slot="order-summary-count"]')).toHaveText(`Tổng · ${count} vé`);
  await expect(summary.locator('[data-slot="order-summary-total"]')).toHaveText(total);
}

async function signInWithPassword(page: Page): Promise<void> {
  await signInThroughForm(page);
}

const switchTabAway = (page: Page) =>
  page.evaluate(() => {
    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    };
    setVisibility('hidden');
    setVisibility('visible');
  });

test.describe('chọn Vé', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: false });
    await mockFunnel(page);
  });

  test('stepper: trần "+" = min(số còn lại, giới hạn còn lại), aria-label, tổng tức thì', async ({ page }) => {
    await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}`);

    await expect(page.locator('[data-slot="order-limit-note"]')).toContainText('Tối đa 4 vé mỗi Đơn');
    await expect(stepperValue(page, VIP)).toHaveText('0');
    await expect(minus(page, VIP)).toBeDisabled();

    // VIP còn 3: chọn 3 thì "+" của VIP tắt (hết chỗ).
    await pick(page, VIP, 3);
    await expect(plus(page, VIP)).toBeDisabled();
    await expect(bar(page)).toContainText('Tổng · 3 vé');
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('900.000đ');
    await expectPlusBlockedByKeyboard(page, VIP, '3', '900.000đ');
    // Lý do "+" tắt được đọc kèm nút: dòng "Tối đa N vé mỗi Đơn".
    const noteId = await plus(page, VIP).getAttribute('aria-describedby');
    expect(noteId).toBeTruthy();
    await expect(page.locator(`[id="${noteId}"]`)).toHaveAttribute('data-slot', 'order-limit-note');
    await expect(plus(page, BASIC)).toHaveAttribute('aria-describedby', noteId!);

    // Phổ thông còn 20 nhưng giới hạn 4: "+" tắt ở 1.
    await expect(plus(page, BASIC)).toBeEnabled();
    await plus(page, BASIC).click();
    await expect(stepperValue(page, BASIC)).toHaveText('1');
    await expect(plus(page, BASIC)).toBeDisabled();
    await expect(bar(page)).toContainText('Tổng · 4 vé');
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('900.000đ');
    await expectPlusBlockedByKeyboard(page, BASIC, '1', '900.000đ');
    await expect(bar(page)).toContainText('Tổng · 4 vé');
    await expect(bar(page).getByRole('button', { name: 'Mua' })).toBeEnabled();

    // Bớt một Vé VIP → phổ thông lại tăng được; nút vừa chạm đáy vẫn giữ focus.
    await minus(page, VIP).click();
    await expect(plus(page, BASIC)).toBeEnabled();
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('600.000đ');
    await minus(page, BASIC).focus();
    await page.keyboard.press('Enter');
    await expect(stepperValue(page, BASIC)).toHaveText('0');
    await expect(minus(page, BASIC)).toBeFocused();
  });

  test('thanh: chưa chọn → nút tắt + lời nhắc; hết sạch → "Hết vé"; không hạng nào bán được → không có thanh', async ({
    page,
  }) => {
    const availability = await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}`);
    await expect(bar(page)).toContainText('Chọn vé để tiếp tục');
    await expect(bar(page).getByRole('button', { name: 'Mua' })).toBeDisabled();

    const soldOut = { status: 'sold_out', remaining: 0 };
    availability.set(ok([tier(TIER_FREE_ID, soldOut), tier(TIER_PAID_ID, soldOut)]));
    await page.reload();
    await expect(bar(page)).toHaveText('Hết vé');
    await expect(bar(page).getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('group', { name: /^Số vé/ })).toHaveCount(0);

    availability.set(
      ok([tier(TIER_FREE_ID, { status: 'sold_out', remaining: 0 }), tier(TIER_PAID_ID, { status: 'paused' })], 'paused'),
    );
    await page.reload();
    await expect(page.locator('[data-slot="status-banner"]')).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    await expect(page.locator('[data-slot="order-limit-note"]')).toHaveCount(0);
  });

  test('Sự kiện miễn phí: giá "Miễn phí", chọn 2 → tổng "Miễn phí", nút "Đăng ký"', async ({ page }) => {
    await mockAvailability(page, ok([tier(TIER_FREE_ONLY_ID)]));
    await page.goto(`/e/${SLUG_FREE}`);

    await expect(page.locator('[data-slot="ticket-tier-price"]')).toHaveText('Miễn phí');
    await pick(page, 'Vé tham dự', 2);
    await expect(bar(page)).toContainText('Tổng · 2 vé');
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('Miễn phí');
    await expect(bar(page).getByRole('button', { name: 'Đăng ký' })).toBeEnabled();
    await expect(bar(page).getByRole('button', { name: 'Mua' })).toHaveCount(0);
  });

  test('số vé giảm khi quay lại tab → lựa chọn bị kẹp xuống, không bao giờ vượt', async ({ page }) => {
    const availability = await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}`);
    await pick(page, VIP, 3);

    availability.set(ok([tier(TIER_FREE_ID, { remaining: 20 }), tier(TIER_PAID_ID, { remaining: 1 })]));
    await switchTabAway(page);
    await expect(stepperValue(page, VIP)).toHaveText('1');
    await expect(plus(page, VIP)).toBeDisabled();
    await expect(bar(page)).toContainText('Tổng · 1 vé');

    // Còn lại tăng trở lại: lựa chọn không tự tăng.
    availability.set(ON_SALE);
    await switchTabAway(page);
    await expect(plus(page, VIP)).toBeEnabled();
    await expect(stepperValue(page, VIP)).toHaveText('1');
  });

  test('?items= điền sẵn stepper (kẹp theo số vé còn); items sai → bỏ qua', async ({ page }) => {
    await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:3`);
    await expect(stepperValue(page, VIP)).toHaveText('3');
    await expect(stepperValue(page, BASIC)).toHaveText('1');
    await expect(bar(page)).toContainText('Tổng · 4 vé');

    await page.goto(`/e/${SLUG_BUY}?items=${TIER_PAID_ID}:0`);
    await expect(stepperValue(page, VIP)).toHaveText('0');
    await expect(bar(page)).toContainText('Chọn vé để tiếp tục');
  });
});

test.describe('bấm Mua', () => {
  test('chưa đăng nhập → thẳng Checkout đúng lựa chọn, không qua màn đăng nhập; buy_clicked loginRequired false, bỏ f', async ({
    page,
  }) => {
    await mockAccount(page, { signedIn: false });
    await mockOrders(page, { buyer: NO_PREFILL });
    const funnel = await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
    const visited: string[] = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname);
    });
    await page.goto(`/e/${SLUG_BUY}`);
    await pick(page, VIP, 2);
    await bar(page).getByRole('button', { name: 'Mua' }).click();

    await page.waitForURL((url) => url.pathname === CHECKOUT && !url.searchParams.has('f'));
    expect(new URL(page.url()).search).toBe(`?items=${TIER_PAID_ID}:2`);
    await expectSummary(page, [`${VIP}2 × 300.000đ600.000đ`], 2, '600.000đ');
    // Form mua hiện ngay, mọi ô trống (không có tài khoản để tự điền).
    await expect(page.locator('[data-slot="checkout-form"]')).toBeVisible();
    await expect(page.getByLabel('Họ tên')).toHaveValue('');
    await expect(page.getByLabel('Email')).toHaveValue('');
    expect(visited).not.toContain('/dang-nhap');
    expect(visited).not.toContain('/dong-y');

    await expect.poll(() => funnel.length).toBeGreaterThanOrEqual(1);
    const funnelId = funnel[0]!.body.funnelId;
    expect(funnelId).toMatch(UUID);
    expect(funnel[0]!.slug).toBe(SLUG_BUY);
    // Checkout luôn báo `login_completed` khi có `f`; api không ghi gì vì lần "Mua" đó không phải đăng nhập.
    await expect
      .poll(() => funnel.map((c) => c.body))
      .toEqual([
        { type: 'buy_clicked', funnelId, loginRequired: false },
        { type: 'login_completed', funnelId },
      ]);
  });

  test('đã đăng nhập → thẳng Checkout kèm f (rồi bỏ khỏi URL), buy_clicked loginRequired false', async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    const funnel = await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}`);
    await pick(page, VIP, 1);
    await pick(page, BASIC, 2);
    await bar(page).getByRole('button', { name: 'Mua' }).click();

    await page.waitForURL((url) => url.pathname === CHECKOUT && !url.searchParams.has('f'));
    expect(new URL(page.url()).search).toBe(`?items=${TIER_FREE_ID}:2,${TIER_PAID_ID}:1`);
    await expectSummary(page, [`${BASIC}2 × Miễn phíMiễn phí`, `${VIP}1 × 300.000đ300.000đ`], 3, '300.000đ');
    await expect.poll(() => funnel.length).toBeGreaterThanOrEqual(1);
    const funnelId = funnel[0]!.body.funnelId;
    expect(funnel[0]!.body).toEqual({ type: 'buy_clicked', funnelId: expect.stringMatching(UUID), loginRequired: false });
    // Checkout luôn báo `login_completed` khi có `f`; API chỉ ghi khi lần "Mua" đó phải đăng nhập.
    await expect.poll(() => funnel.map((c) => c.body)).toEqual([
      { type: 'buy_clicked', funnelId, loginRequired: false },
      { type: 'login_completed', funnelId },
    ]);
  });

  test('`me` lỗi 500 lúc bấm Mua → vẫn vào Checkout với đủ tóm tắt và form mua (không phụ thuộc `me`), loginRequired false', async ({
    page,
  }) => {
    const account = await mockAccount(page, { signedIn: true });
    account.state.meFails = true;
    const funnel = await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}`);
    await pick(page, VIP, 1);
    await bar(page).getByRole('button', { name: 'Mua' }).click();

    await page.waitForURL((url) => url.pathname === CHECKOUT);
    expect(new URL(page.url()).searchParams.get('items')).toBe(`${TIER_PAID_ID}:1`);
    await expect.poll(() => funnel.map((c) => c.body.loginRequired)).toContain(false);
    await expectSummary(page, [`${VIP}1 × 300.000đ300.000đ`], 1, '300.000đ');
    await expect(page.locator('[data-slot="checkout-form"]')).toBeVisible();
    await expect(page.getByText('Chưa tải được tài khoản')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(CHECKOUT);
  });

  test('gửi phễu lỗi → vẫn điều hướng tới Checkout; Back → lựa chọn còn nguyên', async ({ page }) => {
    await mockAccount(page, { signedIn: false });
    const funnel = await mockFunnel(page, { fail: true });
    await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_BUY}`);
    await pick(page, VIP, 2);
    await bar(page).getByRole('button', { name: 'Mua' }).click();

    await page.waitForURL((url) => url.pathname === CHECKOUT);
    await expectSummary(page, [`${VIP}2 × 300.000đ600.000đ`], 2, '600.000đ');
    await expect.poll(() => funnel.length).toBeGreaterThanOrEqual(1);

    await page.goBack();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_BUY}`);
    await expect(stepperValue(page, VIP)).toHaveText('2');
    await expect(bar(page)).toContainText('Tổng · 2 vé');
  });
});

test.describe('Checkout', () => {
  test('chưa đăng nhập mở thẳng Checkout → ở lại Checkout: tóm tắt, form trống, "Không cần đăng nhập để mua vé." và link Chính sách dữ liệu', async ({
    page,
  }) => {
    await mockAccount(page, { signedIn: false });
    await mockOrders(page, { buyer: NO_PREFILL });
    await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
    const target = `${CHECKOUT}?items=${TIER_PAID_ID}:1`;
    await page.goto(target);
    await expectSummary(page, [`${VIP}1 × 300.000đ300.000đ`], 1, '300.000đ');
    expect(`${new URL(page.url()).pathname}${new URL(page.url()).search}`).toBe(target);

    const form = page.locator('[data-slot="checkout-form"]');
    await expect(form.getByRole('heading', { level: 2, name: 'Thông tin người mua' })).toBeVisible();
    await expect(form).toContainText('Không cần đăng nhập để mua vé.');
    await expect(page.getByLabel('Họ tên')).toHaveValue('');
    await expect(page.getByLabel('Số điện thoại')).toHaveValue('');
    await expect(page.getByLabel('Email')).toHaveValue('');
    await expect(page.getByLabel('Tuổi')).toHaveValue('');
    for (const gender of ['Nam', 'Nữ']) {
      await expect(genderRadio(page, gender)).not.toBeChecked();
    }
    // Ô Giới tính chỉ có hai lựa chọn (29/12/2026): không còn "Khác".
    await expect(page.getByRole('group', { name: /^Giới tính/ }).getByRole('radio')).toHaveCount(2);
    await expect(genderRadio(page, 'Khác')).toHaveCount(0);
    const note = page.locator('[data-slot="checkout-data-note"]');
    await expect(note).toHaveText(
      'Khi gửi Đơn, bạn đồng ý để Tickee và CLB Chạy Bộ Phố Cổ xử lý thông tin trên theo Chính sách dữ liệu.',
    );
    await expect(note.getByRole('link', { name: 'Chính sách dữ liệu' })).toHaveAttribute('href', '/chinh-sach-du-lieu');
    // Luồng mua vé không có header (29/12/2026): không lời mời đăng nhập nào trên Checkout.
    await expect(page.getByRole('banner')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Đăng nhập', exact: true })).toHaveCount(0);
    await expect(sendButton(page)).toBeEnabled();
  });

  test('tài khoản chưa đồng ý NĐ 13: api trả CONSENT_REQUIRED cho form mua → /dong-y với returnTo là Checkout, đồng ý xong về đúng Checkout', async ({
    page,
  }) => {
    const account = await mockAccount(page, { signedIn: true, consentRequired: true });
    await mockOrders(page, {
      checkout: () => (account.state.consentedAt === null ? apiError(403, 'CONSENT_REQUIRED') : null),
    });
    await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
    const target = `${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`;
    await page.goto(target);
    await page.waitForURL('**/dong-y?returnTo=*');
    const returnTo = returnToOf(page);
    expect(`${returnTo.pathname}${returnTo.search}`).toBe(target);

    await page.getByRole('button', { name: 'Đồng ý', exact: true }).click();
    await page.waitForURL((url) => url.pathname === CHECKOUT);
    expect(new URL(page.url()).search).toBe(`?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`);
    await expectSummary(page, [`${BASIC}1 × Miễn phíMiễn phí`, `${VIP}2 × 300.000đ600.000đ`], 3, '600.000đ');
    await expect(page.getByLabel('Họ tên')).toHaveValue('Nguyễn Văn An');
  });

  for (const [label, url, expected] of [
    ['id lạ', `${CHECKOUT}?items=019a3b2c-0800-7abc-8def-0000000000ff:1`, `/e/${SLUG_BUY}`],
    ['số lượng 0', `${CHECKOUT}?items=${TIER_PAID_ID}:0`, `/e/${SLUG_BUY}`],
    ['số lượng không nguyên', `${CHECKOUT}?items=${TIER_PAID_ID}:1.5`, `/e/${SLUG_BUY}`],
    ['tổng > giới hạn', `${CHECKOUT}?items=${TIER_FREE_ID}:3,${TIER_PAID_ID}:2`, `/e/${SLUG_BUY}`],
    ['chuỗi rác', `${CHECKOUT}?items=rac`, `/e/${SLUG_BUY}`],
    ['thiếu items', CHECKOUT, `/e/${SLUG_BUY}`],
    ['Sự kiện không bán (Ẩn)', `/e/${SLUG_HIDDEN}/checkout?items=${TIER_PAID_ID}:1`, `/e/${SLUG_HIDDEN}`],
    ['Sự kiện nháp', `/e/${SLUG_DRAFT}/checkout?items=${TIER_PAID_ID}:1`, `/e/${SLUG_DRAFT}`],
  ] as const) {
    test(`items sai (${label}) → về trang Sự kiện`, async ({ page }) => {
      await mockAccount(page, { signedIn: true });
      await mockAvailability(page, ON_SALE);
      await page.goto(url);
      await page.waitForURL((u) => u.pathname === expected && u.search === '');
    });
  }

  test('"Sửa lựa chọn" → trang Sự kiện điền sẵn lựa chọn, kẹp theo số vé còn', async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    await mockAvailability(page, ok([tier(TIER_FREE_ID, { remaining: 20 }), tier(TIER_PAID_ID, { remaining: 2 })]));
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:3`);
    await expectSummary(page, [`${BASIC}1 × Miễn phíMiễn phí`, `${VIP}3 × 300.000đ900.000đ`], 4, '900.000đ');

    await page.getByRole('link', { name: 'Sửa lựa chọn' }).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_BUY}`);
    expect(new URL(page.url()).searchParams.get('items')).toBe(`${TIER_FREE_ID}:1,${TIER_PAID_ID}:3`);
    await expect(stepperValue(page, BASIC)).toHaveText('1');
    await expect(stepperValue(page, VIP)).toHaveText('2');
    await expect(bar(page)).toContainText('Tổng · 3 vé');
  });
});

/** Phương án "Khá" của câu "Trình độ" (khớp đúng tên). */
const levelGood = (page: Page) => page.getByRole('radio', { name: 'Khá', exact: true });

/** Trả lời hai câu hỏi bắt buộc của form giả. */
async function answerQuestions(page: Page): Promise<void> {
  await page.getByLabel('Size áo').fill('M');
  await levelGood(page).check();
}

/** Người mua không đăng nhập điền đủ năm ô thông tin (form không tự điền gì). */
const GUEST = { name: 'Trần Thị Bình', phone: '0987 654 321', email: 'binh.tran@vidu.vn', gender: 'Nữ', age: '27' };
async function fillBuyer(page: Page, buyer: typeof GUEST = GUEST): Promise<void> {
  await page.getByLabel('Họ tên').fill(buyer.name);
  await page.getByLabel('Số điện thoại').fill(buyer.phone);
  await page.getByLabel('Email').fill(buyer.email);
  await genderRadio(page, buyer.gender).check();
  await page.getByLabel('Tuổi').fill(buyer.age);
}

/** Lỗi tại trường của một ô: phần tử cuối trong `aria-describedby`. */
async function fieldErrorOf(page: Page, field: Locator): Promise<Locator> {
  const describedBy = (await field.getAttribute('aria-describedby'))!.split(' ');
  return page.locator(`[id="${describedBy.at(-1)}"]`);
}

test.describe('Gửi Đơn', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
  });

  test('đang đăng nhập: form tự điền cả Giới tính và Tuổi, Email sửa được, dòng chia sẻ BTC; Gửi Đơn → body đúng, Idempotency-Key, funnelId, sang Trang Đơn', async ({
    page,
  }) => {
    const orders = await mockOrders(page);
    const funnelId = '5f0c6b8e-2a4d-4c1e-9b7a-3d2f1e0a9c8b';
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2&f=${funnelId}`);
    await page.waitForURL((url) => url.pathname === CHECKOUT && !url.searchParams.has('f'));

    await expect(page.getByLabel('Họ tên')).toHaveValue('Nguyễn Văn An');
    await expect(page.getByLabel('Số điện thoại')).toHaveValue('0912345678');
    const email = page.getByLabel('Email');
    await expect(email).toHaveValue(EMAIL);
    // Email là nơi nhận Vé: sửa được (không còn chỉ đọc), có ghi chú.
    await expect(email).toBeEditable();
    await expect(email).toHaveAttribute('aria-required', 'true');
    await expect(page.getByText('Vé và Mã QR vé sẽ gửi về email này.')).toBeVisible();
    await expect(genderRadio(page, 'Nam')).toBeChecked();
    await expect(genderRadio(page, 'Nữ')).not.toBeChecked();
    await expect(page.getByLabel('Tuổi')).toHaveValue('30');
    await expect(page.getByLabel('Tuổi')).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('[data-slot="checkout-share-note"]')).toHaveText(
      'Thông tin trong form sẽ được chia sẻ cho CLB Chạy Bộ Phố Cổ.',
    );
    await expect(bar(page)).toContainText('Tổng · 2 vé');
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('600.000đ');

    await answerQuestions(page);
    // Câu chọn không bắt buộc: chọn nhầm thì "Bỏ chọn" xóa câu trả lời (không gửi lên).
    const yes = page.getByRole('radio', { name: 'Có', exact: true });
    await expect(page.getByRole('button', { name: 'Bỏ chọn Nhận áo' })).toHaveCount(0);
    await yes.check();
    await page.getByRole('button', { name: 'Bỏ chọn Nhận áo' }).click();
    await expect(yes).not.toBeChecked();
    await expect(page.getByRole('radio', { name: 'Không', exact: true })).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Bỏ chọn Nhận áo' })).toHaveCount(0);
    // Câu bắt buộc không có "Bỏ chọn".
    await expect(page.getByRole('button', { name: 'Bỏ chọn Trình độ' })).toHaveCount(0);
    await sendButton(page).click();
    await page.waitForURL(`**/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls).toHaveLength(1);
    expect(orders.calls[0]!.key).toMatch(UUID);
    expect(orders.calls[0]!.body).toEqual({
      items: [{ ticketTypeId: TIER_PAID_ID, quantity: 2 }],
      buyer: { name: 'Nguyễn Văn An', phone: '0912345678', email: EMAIL, gender: 'male', age: 30 },
      answers: { [Q_SIZE]: 'M', [Q_LEVEL]: OPT_GOOD },
      funnelId,
    });
    // Đơn mở bằng mã truy cập trên link (đường duy nhất).
    expect(new URL(page.url()).search).toBe(`?k=${ACCESS_TOKEN}`);
    expect(orders.guestCalls.filter((call) => !call.includes(`?k=${ACCESS_TOKEN}`))).toEqual([]);
    // Đơn có phí (Story 3.4): sang màn thanh toán của chính Đơn đó.
    await expect(page.locator('[data-slot="payment-amount"]')).toHaveText('600.000đ');
    await expect(page.locator('[data-slot="order-code"]')).toHaveText(ORDER_CODE);
    await expect(page.locator('[data-slot="order-summary-total"]')).toHaveText('600.000đ');
  });

  test('đang đăng nhập sửa Email, Giới tính, Tuổi trước khi gửi → body mang giá trị đã sửa', async ({ page }) => {
    const orders = await mockOrders(page);
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    // Chữ hoa giữ nguyên như Người mua gõ (api chuẩn hóa về chữ thường).
    await page.getByLabel('Email').fill('Nhan.Ve@Vidu.VN');
    await genderRadio(page, 'Nữ').check();
    await expect(genderRadio(page, 'Nam')).not.toBeChecked();
    await page.getByLabel('Tuổi').fill('45');
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL(`**/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls[0]!.body.buyer).toEqual({
      name: 'Nguyễn Văn An',
      phone: '0912345678',
      email: 'Nhan.Ve@Vidu.VN',
      gender: 'female',
      age: 45,
    });
  });

  test('lỗi tại trường khi rời trường và khi gửi (Họ tên, SĐT, Email, Giới tính, Tuổi, câu hỏi); 375×667: focus trường lỗi đầu tiên, không bị thanh che; không gửi', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const orders = await mockOrders(page, { buyer: NO_PREFILL });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);

    const name = page.getByLabel('Họ tên');
    await expect(name).toHaveValue('');
    await name.focus();
    await name.blur();
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    const nameError = await fieldErrorOf(page, name);
    await expect(nameError).toHaveText('Nhập họ tên của bạn.');
    await name.fill('An');
    await expect(nameError).toHaveText('');

    const phone = page.getByLabel('Số điện thoại');
    await phone.fill('12345');
    await phone.blur();
    await expect(page.getByText('Số điện thoại chưa đúng (vd. 0912 345 678).')).toBeVisible();
    await phone.fill('0912 345 678');
    await expect(page.getByText('Số điện thoại chưa đúng (vd. 0912 345 678).')).toHaveCount(0);

    // Email: bỏ trống và sai dạng có câu riêng; sửa đúng thì lỗi mất ngay.
    const email = page.getByLabel('Email');
    const emailError = await fieldErrorOf(page, email);
    await email.focus();
    await email.blur();
    await expect(emailError).toHaveText('Nhập email để nhận Vé.');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await email.fill('an@vidu');
    await email.blur();
    await expect(emailError).toHaveText('Email chưa đúng (vd. ten@example.com).');
    await email.fill('an@vidu.vn');
    await expect(emailError).toHaveText('');
    await expect(email).not.toHaveAttribute('aria-invalid', 'true');

    // Tuổi: chỉ nhận chữ số, tối đa 3 ký tự; ngoài 1–120 báo lỗi khi rời ô.
    const age = page.getByLabel('Tuổi');
    const ageError = await fieldErrorOf(page, age);
    await age.pressSequentially('a2b.5-');
    await expect(age).toHaveValue('25');
    await age.fill('');
    await age.blur();
    await expect(ageError).toHaveText('Nhập tuổi của bạn.');
    await age.fill('0');
    await age.blur();
    await expect(ageError).toHaveText('Tuổi là số từ 1 đến 120.');
    await age.fill('121');
    await expect(ageError).toHaveText('Tuổi là số từ 1 đến 120.');
    await age.fill('120');
    await expect(ageError).toHaveText('');

    // Gửi khi chưa chọn Giới tính: đó là trường lỗi đầu tiên (trên Tuổi và câu hỏi) → focus phương án đầu, cuộn vào giữa.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await sendButton(page).click();
    await expect(page.getByText('Chọn giới tính.')).toBeVisible();
    const male = genderRadio(page, 'Nam');
    await expect(male).toBeFocused();
    await expect(male).toHaveAttribute('aria-invalid', 'true');
    const maleBox = (await male.boundingBox())!;
    expect(maleBox.y).toBeGreaterThanOrEqual(0);
    expect(maleBox.y + maleBox.height).toBeLessThanOrEqual((await bar(page).boundingBox())!.y);
    await expect(page.getByText('Câu này bắt buộc.')).toBeVisible();
    await expect(page.getByText('Chọn một phương án.')).toBeVisible();
    expect(orders.calls).toHaveLength(0);

    // Chọn Giới tính: lỗi của ô đó mất ngay; gửi lại → trường lỗi đầu tiên là câu hỏi của BTC.
    await genderRadio(page, 'Nữ').check();
    await expect(page.getByText('Chọn giới tính.')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sendButton(page).click();
    const size = page.getByLabel('Size áo');
    await expect(size).toBeFocused();
    await expect(size).toHaveAttribute('aria-invalid', 'true');
    const box = (await size.boundingBox())!;
    const barBox = (await bar(page).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(barBox.y);
    expect(orders.calls).toHaveLength(0);
  });

  test('gửi form trống hoàn toàn: năm ô Người mua và câu hỏi bắt buộc đều báo lỗi, focus ô Họ tên', async ({ page }) => {
    const orders = await mockOrders(page, { buyer: NO_PREFILL });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await sendButton(page).click();
    await expect(page.getByLabel('Họ tên')).toBeFocused();
    for (const message of [
      'Nhập họ tên của bạn.',
      'Nhập số điện thoại.',
      'Nhập email để nhận Vé.',
      'Chọn giới tính.',
      'Nhập tuổi của bạn.',
      'Câu này bắt buộc.',
      'Chọn một phương án.',
    ]) {
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    expect(orders.calls).toHaveLength(0);
  });

  test('hết chỗ → toast "Hạng vé {tên} vừa hết. Bạn chọn lại nhé." + về trang Sự kiện, hạng đó = 0, hạng khác giữ', async ({
    page,
  }) => {
    await mockOrders(page, {
      submit: () => apiError(409, 'TICKET_TYPE_SOLD_OUT', { ticketTypeId: TIER_PAID_ID, ticketTypeName: VIP }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`);
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_BUY}`);
    expect(new URL(page.url()).searchParams.get('items')).toBe(`${TIER_FREE_ID}:1`);
    await expect(page.getByText(`Hạng vé ${VIP} vừa hết. Bạn chọn lại nhé.`)).toBeVisible();
    await expect(stepperValue(page, VIP)).toHaveText('0');
    await expect(stepperValue(page, BASIC)).toHaveText('1');
  });

  test('Hạng vé không bán → toast + về trang Sự kiện, hạng đó = 0', async ({ page }) => {
    await mockOrders(page, { submit: () => apiError(409, 'NOT_ON_SALE', { ticketTypeId: TIER_PAID_ID, reason: 'closed' }) });
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:1`);
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_BUY}`);
    expect(new URL(page.url()).searchParams.get('items')).toBe(`${TIER_FREE_ID}:1`);
    await expect(page.getByText(`Hạng vé ${VIP} đã đóng bán. Bạn chọn lại nhé.`)).toBeVisible();
  });

  test('lỗi mạng → "Chưa gửi được Đơn…" + "Thử lại" cùng khóa, form giữ nguyên dữ liệu', async ({ page }) => {
    const orders = await mockOrders(page, {
      submit: (_call, n) => (n === 0 ? 'abort' : { status: 201, body: buyerOrder() }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);
    await answerQuestions(page);
    await sendButton(page).click();
    await expect(page.locator('[data-slot="checkout-submit-error"]')).toContainText(
      'Chưa gửi được Đơn. Kiểm tra kết nối rồi thử lại.',
    );
    expect(new URL(page.url()).pathname).toBe(CHECKOUT);
    await expect(page.getByLabel('Size áo')).toHaveValue('M');
    await expect(levelGood(page)).toBeChecked();
    await expect(page.getByLabel('Họ tên')).toHaveValue('Nguyễn Văn An');

    await page.getByRole('button', { name: 'Thử lại' }).click();
    await page.waitForURL(`**/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls).toHaveLength(2);
    expect(orders.calls[1]!.key).toMatch(UUID);
    expect(orders.calls[1]!.key).toBe(orders.calls[0]!.key);
    expect(orders.calls[1]!.body).toEqual(orders.calls[0]!.body);
  });

  test('lỗi máy chủ (5xx) → cũng "Thử lại" được', async ({ page }) => {
    await mockOrders(page, {
      submit: (_call, n) => (n === 0 ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: buyerOrder() }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);
    await answerQuestions(page);
    await sendButton(page).click();
    await expect(page.locator('[data-slot="checkout-submit-error"]')).toContainText('Chưa gửi được Đơn.');
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await page.waitForURL(`**/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
  });

  test('400 tại items (giới hạn Vé/Đơn vừa đổi) → toast + về trang Sự kiện giữ lựa chọn', async ({ page }) => {
    await mockOrders(page, {
      submit: () => apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'items', code: 'too_big' }] }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`);
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_BUY}`);
    expect(new URL(page.url()).searchParams.get('items')).toBe(`${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`);
    await expect(page.getByText('Lựa chọn vé không còn hợp lệ. Bạn chọn lại nhé.')).toBeVisible();
  });

  test('400 tại câu hỏi lạ (BTC vừa đổi form) → "Form mua vừa thay đổi…" và tải lại form mua', async ({ page }) => {
    const orders = await mockOrders(page, {
      submit: () =>
        apiError(400, 'VALIDATION_FAILED', {
          issues: [{ path: 'answers.019a3b2c-0900-7abc-8def-0000000000ff', code: 'custom' }],
        }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await answerQuestions(page);
    expect(orders.checkoutLoads()).toBe(1);
    await sendButton(page).click();
    await expect(page.locator('[data-slot="checkout-submit-error"]')).toHaveText(
      'Form mua vừa thay đổi. Kiểm tra lại rồi gửi.',
    );
    await expect(page.locator('[data-slot="checkout-submit-error"]').getByRole('button')).toHaveCount(0);
    await expect.poll(() => orders.checkoutLoads()).toBe(2);
    expect(new URL(page.url()).pathname).toBe(CHECKOUT);
  });

  test('400 tại buyer.email và buyer.age (web thấy hợp lệ) → lỗi chung tại hai ô, focus ô Email (trường đầu tiên)', async ({
    page,
  }) => {
    await mockOrders(page, {
      submit: () =>
        apiError(400, 'VALIDATION_FAILED', {
          issues: [
            { path: 'buyer.age', code: 'too_big' },
            { path: 'buyer.email', code: 'invalid_format' },
          ],
        }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await answerQuestions(page);
    await sendButton(page).click();
    const email = page.getByLabel('Email');
    await expect(email).toBeFocused();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(await fieldErrorOf(page, email)).toHaveText('Kiểm tra lại ô này.');
    const age = page.getByLabel('Tuổi');
    await expect(age).toHaveAttribute('aria-invalid', 'true');
    await expect(await fieldErrorOf(page, age)).toHaveText('Kiểm tra lại ô này.');
    await expect(page.locator('[data-slot="checkout-submit-error"]')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(CHECKOUT);
  });

  test('400 tại buyer.phone → lỗi tại ô SĐT, ô đó được focus', async ({ page }) => {
    await mockOrders(page, {
      submit: () => apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'buyer.phone', code: 'invalid_format' }] }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await answerQuestions(page);
    await sendButton(page).click();
    const phone = page.getByLabel('Số điện thoại');
    await expect(phone).toBeFocused();
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await expect(await fieldErrorOf(page, phone)).toHaveText('Kiểm tra lại ô này.');
  });

  test('429 → "Thử lại sau 2 phút." (retryAfterSeconds 61), không có nút "Thử lại"', async ({ page }) => {
    const orders = await mockOrders(page, {
      submit: () => apiError(429, 'ORDER_RATE_LIMITED', { retryAfterSeconds: 61 }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await answerQuestions(page);
    await sendButton(page).click();
    const error = page.locator('[data-slot="checkout-submit-error"]');
    await expect(error).toHaveText('Bạn gửi Đơn quá nhanh. Thử lại sau 2 phút.');
    await expect(error.getByRole('button')).toHaveCount(0);
    expect(orders.calls).toHaveLength(1);
  });

  test('"Mua" không kẹt khi Checkout redirect về lại trang Sự kiện', async ({ page }) => {
    const funnel = await mockFunnel(page);
    // Sự kiện Ẩn: số vé (giả) vẫn cho chọn, nhưng server Checkout từ chối lựa chọn và redirect về `/e/{slug}`.
    await page.goto(`/e/${SLUG_HIDDEN}`);
    await pick(page, VIP, 1);
    const buyButton = bar(page).getByRole('button', { name: 'Mua' });
    await buyButton.click();
    await expect.poll(() => funnel.length).toBe(1);
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_HIDDEN}` && !url.searchParams.has('items'));
    await expect(buyButton).not.toHaveAttribute('aria-busy', 'true');
    if ((await stepperValue(page, VIP).textContent()) === '0') await pick(page, VIP, 1);
    await expect(buyButton).toBeEnabled();
    await buyButton.click();
    await expect.poll(() => funnel.length).toBe(2);
  });
});

const FREE_CHECKOUT = `/e/${SLUG_FREE}/checkout`;
const registerButton = (page: Page) => bar(page).getByRole('button', { name: 'Đăng ký' });
const ticketCards = (page: Page) => page.locator('[data-slot="ticket-card"]');

/** Ghi lại các lần `navigator.vibrate` (WebKit không có API này: thêm vào để đếm). */
async function recordVibrations(page: Page): Promise<() => Promise<unknown[]>> {
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { __vibrations: unknown[] }).__vibrations = calls;
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: unknown) => {
        calls.push(pattern);
        return true;
      },
    });
  });
  return () => page.evaluate(() => (window as unknown as { __vibrations: unknown[] }).__vibrations);
}

/** Chờ mọi animation trượt lên của thẻ Vé chạy xong (vị trí cuối). */
async function settleTickets(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-slot="ticket-card"]')].every((card) =>
          card.getAnimations().every((a) => a.playState === 'finished'),
        ),
      ),
    )
    .toBe(true);
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/**
 * Ảnh Mã QR vé thứ `i` mã hóa đúng `qrs[i]`, ≥ 200×200 (cỡ bố cục, không tính transform của chuyển cảnh), đen trên tấm
 * trắng. Gọi sau `settleTickets`.
 */
async function expectQrPlates(page: Page, qrs: readonly string[]): Promise<void> {
  const plates = page.locator('[data-slot="ticket-card"] [data-slot="qr-plate"]');
  await expect(plates).toHaveCount(qrs.length);
  for (let i = 0; i < qrs.length; i++) {
    const plate = plates.nth(i);
    await expect(plate).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const image = plate.getByRole('img');
    await expect(image).toBeVisible();
    const size = await image.evaluate((img: HTMLImageElement) => ({
      width: img.offsetWidth,
      height: img.offsetHeight,
      loaded: img.complete && img.naturalWidth >= 200,
    }));
    expect(size.width).toBeGreaterThanOrEqual(200);
    expect(size.height).toBeGreaterThanOrEqual(200);
    expect(size.loaded).toBe(true);
    await expectQrImageEncodes(image, qrs[i]!);
  }
}

test.describe('Đăng ký Sự kiện miễn phí (Story 3.3)', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    await mockFunnel(page);
    await mockAvailability(page, ok([tier(TIER_FREE_ONLY_ID)]));
  });

  test('tổng 0đ: nút "Đăng ký" → Thành công: stage, 2 thẻ "Vé k/N", nhãn QR, QR ≥ 200px trên tấm trắng, thẻ đầu chồng stage, rung nhẹ', async ({
    page,
  }) => {
    const vibrations = await recordVibrations(page);
    const orders = await mockOrders(page, {
      submit: () => ({ status: 201, body: freeOrder(2) }),
      orders: { [FREE_CODE]: { status: 200, body: freeOrder(2) } },
    });
    await page.goto(`${FREE_CHECKOUT}?items=${TIER_FREE_ONLY_ID}:2`);
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('Miễn phí');
    await expect(bar(page).getByRole('button', { name: 'Gửi Đơn' })).toHaveCount(0);
    await answerQuestions(page);
    await registerButton(page).click();
    await page.waitForURL(`**/orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls).toHaveLength(1);
    expect(orders.calls[0]!.body).toMatchObject({ items: [{ ticketTypeId: TIER_FREE_ONLY_ID, quantity: 2 }] });

    const success = page.locator('[data-slot="order-success"]');
    const stage = success.locator('[data-slot="stage-block"]');
    await expect(stage).toHaveAttribute('aria-live', 'polite');
    await expect(stage.locator('[data-slot="wordmark"]')).toHaveText('tickee');
    await expect(stage).toContainText(FREE_EVENT_NAME);
    // Focus chuyển vào tiêu đề để trình đọc màn hình đọc "Vé của bạn đã sẵn sàng!" ngay sau "Đăng ký".
    await expect(page.getByRole('heading', { level: 1, name: 'Vé của bạn đã sẵn sàng!' })).toBeFocused();
    // Mã QR vé chỉ hiện ở đây một lần; không còn "Chia sẻ Vé", "Tạo lại link" hay "Xem Vé của tôi".
    await expect(stage.locator('[data-slot="order-success-email"]')).toHaveText(`Đã gửi Vé tới ${EMAIL}`);
    await expect(success).toHaveAttribute('data-tickets', 'shown');
    await expect(success.locator('[data-slot="order-success-once"]')).toContainText('chỉ hiện trên trang này một lần');
    await expect(success.locator('[data-slot="order-success-once"]')).toContainText(EMAIL);
    await expect(page.getByRole('button', { name: /Chia sẻ Vé|Tạo lại link/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Vé của tôi/ })).toHaveCount(0);

    await expect(ticketCards(page)).toHaveCount(2);
    await expect(page.locator('[data-slot="ticket-card-position"]')).toHaveText(['· Vé 1/2', '· Vé 2/2']);
    await expect(page.locator('[data-slot="ticket-card-qr-label"]')).toHaveText([
      'Mã QR vé · đưa cho CTV ở cổng',
      'Mã QR vé · đưa cho CTV ở cổng',
    ]);
    const first = ticketCards(page).first();
    await expect(first).toContainText(FREE_TIER);
    await expect(first.locator('[data-slot="ticket-card-holder"]')).toHaveText('Nguyễn Văn An');
    await expect(first).toContainText('Chủ nhật, 15/11/2099 · 07:00');
    await expect(page.getByRole('img', { name: `Mã QR vé 2 trên 2, ${FREE_TIER}` })).toBeVisible();
    await settleTickets(page);
    await expectQrPlates(page, [ticketQr(1), ticketQr(2)]);

    const stageBox = (await stage.boundingBox())!;
    const cardBox = (await first.boundingBox())!;
    const overlap = stageBox.y + stageBox.height - cardBox.y;
    expect(overlap).toBeGreaterThanOrEqual(24);
    expect(overlap).toBeLessThanOrEqual(36);
    await expect(first).toHaveCSS('animation-name', 'ticket-rise');
    await expectNoHorizontalScroll(page);
    expect(await vibrations()).toHaveLength(1);
  });

  test('reduced motion: đang là khoảnh khắc nhưng thẻ hiện ngay (animation-name none), không rung', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const vibrations = await recordVibrations(page);
    await mockOrders(page, { orders: { [FREE_CODE]: { status: 200, body: freeOrder(3) } } });
    // Cờ một lần như Checkout vừa đặt (Story 3.7): không có reduced motion thì đây là lần chạy trượt lên + rung.
    await page.addInitScript((code) => window.sessionStorage.setItem(`tickee:order-moment:${code}`, '1'), FREE_CODE);
    await page.goto(`/orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
    await expect(ticketCards(page)).toHaveCount(3);
    await expect(page.locator('[data-slot="order-success"]')).toHaveAttribute('data-celebrate', 'true');
    for (const card of await ticketCards(page).all()) {
      await expect(card).toHaveCSS('animation-name', 'none');
      await expect(card).toHaveCSS('opacity', '1');
    }
    expect(await vibrations()).toHaveLength(0);
  });

  test('320px, theme tối: không cuộn ngang; QR vẫn đen trên tấm trắng ≥ 200×200; thẻ nền card tối', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 320, height: 640 });
    await mockOrders(page, { orders: { [FREE_CODE]: { status: 200, body: freeOrder(2) } } });
    await page.goto(`/orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(ticketCards(page)).toHaveCount(2);
    await expect(ticketCards(page).first()).toHaveCSS('background-color', 'rgb(21, 23, 15)');
    await settleTickets(page);
    await expectQrPlates(page, [ticketQr(1), ticketQr(2)]);
    await expectNoHorizontalScroll(page);
  });

  test('vượt trần Vé miễn phí → toast "Bạn đã nhận đủ số Vé tối đa cho Sự kiện này." + về trang Sự kiện giữ lựa chọn', async ({
    page,
  }) => {
    await mockOrders(page, { submit: () => apiError(409, 'FREE_TICKET_LIMIT_REACHED') });
    await page.goto(`${FREE_CHECKOUT}?items=${TIER_FREE_ONLY_ID}:2`);
    await answerQuestions(page);
    await registerButton(page).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_FREE}`);
    expect(new URL(page.url()).searchParams.get('items')).toBe(`${TIER_FREE_ONLY_ID}:2`);
    await expect(page.getByText('Bạn đã nhận đủ số Vé tối đa cho Sự kiện này.')).toBeVisible();
    await expect(stepperValue(page, FREE_TIER)).toHaveText('2');
  });

  test('Sự kiện có cả Hạng vé có phí: chỉ chọn Hạng vé 0đ → "Đăng ký"; có Hạng vé có phí → "Gửi Đơn"', async ({ page }) => {
    await mockAvailability(page, ON_SALE);
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1`);
    await expect(registerButton(page)).toBeVisible();
    await expect(sendButton(page)).toHaveCount(0);
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:1`);
    await expect(sendButton(page)).toBeVisible();
    await expect(registerButton(page)).toHaveCount(0);
  });
});

const paymentScreen = (page: Page) => page.locator('[data-slot="order-payment"]');
// Khi đang chờ, tên nút thêm "Đang xử lý" (spinner trong nút): khớp theo đầu tên.
const payButton = (page: Page) => page.getByRole('button', { name: /^Thanh toán/ });
const retryButton = (page: Page) => page.getByRole('button', { name: /^Thử lại/ });
const chip = (page: Page) => page.locator('[data-slot="countdown-chip"]');
const waitingLine = (page: Page) => page.locator('[data-slot="payment-waiting"]');
const WAITING = 'Đang chờ thanh toán — vé sẽ tự hiện khi BTC nhận được tiền.';
const HOLD_EXPIRED = 'Hết thời gian giữ chỗ. Chỗ đã được trả lại.';
const SALES_PAUSED = 'Sự kiện tạm ngừng bán. Bạn thử lại sau nhé.';
/** Banner trạng thái của Trang Đơn (chữ cũng có trong vùng `aria-live` ẩn nên không tìm bằng `getByText`). */
const orderBanner = (page: Page) => page.locator('[data-slot="order-view"] [data-slot="status-banner"]');
const announcement = (page: Page) => page.locator('[data-slot="order-status-announcement"]');
const REASSURANCE = 'Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại.';

/** Hộp của phần tử `name`; phải nằm trọn trong viewport hiện tại (không cần cuộn). */
async function boxInViewport(page: Page, name: string, locator: Locator) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box, name).not.toBeNull();
  expect(box!.y, name).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height, name).toBeLessThanOrEqual(viewport.height);
  return box!;
}

/** Trang thanh toán của Tingee giả (giữ lại 300ms như mạng thật); trả về các URL đã mở. */
async function mockTingeeCheckout(page: Page): Promise<string[]> {
  const visits: string[] = [];
  await page.route('https://pay.tingee.test/**', async (route) => {
    visits.push(route.request().url());
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><meta charset="utf-8"><title>Tingee</title><h1>Trang Tingee giả</h1>',
    });
  });
  return visits;
}

/**
 * Ghi tên các nút chuyển sang `aria-busy="true"` (spinner trong nút) qua console: khi trang đang rời đi, Playwright không
 * đọc DOM được nữa nhưng vẫn nhận console.
 */
async function recordBusyButtons(page: Page): Promise<string[]> {
  const busy: string[] = [];
  page.on('console', (message) => {
    const text = message.text();
    if (text.startsWith('[busy] ')) busy.push(text.slice('[busy] '.length));
  });
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const record of records) {
        const el = record.target as HTMLElement;
        if (el.getAttribute('aria-busy') === 'true') console.log(`[busy] ${el.textContent?.trim() ?? ''}`);
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
  });
  return busy;
}

test.describe('Màn thanh toán (Story 3.4)', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: true });
  });

  test('375×667: tên Sự kiện, stage, trust block, chính sách, dòng chờ, nút và chân đều thấy không cần cuộn; tóm tắt ở cuối', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await mockOrders(page);
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    const screen = paymentScreen(page);
    await expect(screen).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Giải chạy Hồ Gươm mùa thu 2026' })).toBeVisible();

    const stage = page.locator('[data-slot="payment-summary"]');
    await expect(stage).toContainText('Số tiền cần trả');
    await expect(page.locator('[data-slot="payment-amount"]')).toHaveText('600.000đ');
    await expect(chip(page)).toHaveText(/^Giữ chỗ còn (15:00|14:5\d)$/);
    // Chip chanh viền chanh trên khối mực; không đổi đỏ.
    await expect(chip(page)).toHaveCSS('color', 'rgb(198, 241, 53)');
    await expect(chip(page)).toHaveCSS('border-top-color', 'rgb(198, 241, 53)');
    // Story 12.3: viền khai 1.5px; Chromium làm tròn xuống px nguyên khi tính (1px), WebKit giữ 1.5px.
    await expect(chip(page)).toHaveClass(/(^|\s)border-\[1\.5px\](\s|$)/);
    const chipBorder = await chip(page).evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
    expect(chipBorder).toBeGreaterThanOrEqual(1);
    expect(chipBorder).toBeLessThanOrEqual(1.5);
    await expect(chip(page)).toHaveAttribute('role', 'timer');
    await expect(stage.locator('[data-slot="order-code"]')).toHaveText(ORDER_CODE);

    const trust = page.locator('[data-slot="recipient-trust-block"]');
    await expect(trust.locator('[data-slot="recipient-headline"]')).toHaveText(`Tiền chuyển thẳng cho ${ORGANIZER}`);
    await expect(trust.locator('[data-slot="recipient-account-name"]')).toHaveText('NGUYEN VAN TUAN');
    await expect(trust.locator('[data-slot="recipient-bank-name"]')).toHaveText('Vietcombank');
    await expect(trust).toContainText('Chủ tài khoản');
    await expect(trust).toContainText('Ngân hàng');
    await expect(waitingLine(page)).toHaveText(WAITING);
    await expect(payButton(page)).toBeVisible();
    await expect(page.locator('[data-slot="payment-footer"]')).toHaveText('Tickee không giữ tiền của bạn');

    // Thứ tự trên xuống và mục 1–7 nằm trọn trong 375×667 khi chưa cuộn.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const order: [string, Locator][] = [
      ['tên Sự kiện', page.locator('[data-slot="order-event-name"]')],
      ['stage', stage],
      ['trust block', trust],
      ['link chính sách', page.locator('[data-slot="refund-policy-link"]')],
      ['dòng chờ', waitingLine(page)],
      ['nút Thanh toán', payButton(page)],
      ['chân', page.locator('[data-slot="payment-footer"]')],
    ];
    let previousBottom = 0;
    for (const [name, locator] of order) {
      const box = await boxInViewport(page, name, locator);
      expect(box.y, name).toBeGreaterThanOrEqual(previousBottom - 1);
      previousBottom = box.y + box.height;
    }
    const summary = (await page.locator('[data-slot="order-summary"]').boundingBox())!;
    expect(summary.y).toBeGreaterThanOrEqual(previousBottom);

    // Chính sách hoàn vé mở trong Sheet, không rời Trang Đơn.
    await page.locator('[data-slot="refund-policy-link"]').click();
    const sheet = page.getByRole('dialog', { name: 'Chính sách hoàn vé' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-slot="refund-policy-text"]')).toHaveText('Hoàn 100% nếu hủy trước 7 ngày.');
    await sheet.getByRole('button', { name: 'Đã hiểu' }).click();
    await expect(sheet).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(`/orders/${ORDER_CODE}`);
    await expectNoHorizontalScroll(page);
  });

  test('"Thanh toán" → spinner trong nút rồi điều hướng toàn trang tới checkoutUrl, không popup', async ({ page }) => {
    await mockOrders(page);
    const visits = await mockTingeeCheckout(page);
    const busy = await recordBusyButtons(page);
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    const pages = page.context().pages().length;
    await payButton(page).click();
    await page.waitForURL(CHECKOUT_URL);
    await expect(page.getByRole('heading', { name: 'Trang Tingee giả' })).toBeVisible();
    // Spinner hiện trong nút trước khi rời trang; cùng tab, không popup.
    expect(busy).toEqual(['Thanh toánĐang xử lý']);
    expect(visits).toEqual([CHECKOUT_URL]);
    expect(page.context().pages()).toHaveLength(pages);
  });

  test('chưa có link → "Chưa tạo được link thanh toán" + "Thử lại" (spinner, chặn bấm lặp) → hiện "Thanh toán"', async ({ page }) => {
    const missing = buyerOrder({
      expiresAt: '2026-11-10T01:01:00.000Z',
      payment: payment({ checkoutUrl: null, linkError: 'provider_error' }),
    });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const orders = await mockOrders(page, {
      orders: { [ORDER_CODE]: { status: 200, body: missing } },
      retryLink: async () => {
        await held;
        return { status: 200, body: buyerOrder({ serverNow: new Date().toISOString(), expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }) };
      },
    });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(page.locator('[data-slot="payment-link-error"]')).toHaveText('Chưa tạo được link thanh toán');
    await expect(payButton(page)).toHaveCount(0);
    await expect(waitingLine(page)).toHaveCount(0);
    // Trust block và đếm ngược vẫn hiện.
    await expect(page.locator('[data-slot="recipient-trust-block"]')).toBeVisible();
    await expect(chip(page)).toHaveText(/^Giữ chỗ còn 0[01]:\d\d$/);

    await retryButton(page).click();
    await expect(retryButton(page)).toHaveAttribute('aria-busy', 'true');
    await retryButton(page).click();
    release();
    await expect(payButton(page)).toBeVisible();
    await expect(retryButton(page)).toHaveCount(0);
    await expect(page.locator('[data-slot="payment-link-error"]')).toHaveCount(0);
    await expect(waitingLine(page)).toHaveText(WAITING);
    await expect(chip(page)).toHaveText(/^Giữ chỗ còn 1[45]:\d\d$/);
    expect(orders.retries).toEqual([ORDER_CODE]);
  });

  test('đồng hồ về 0 (page.clock) khi đã có link: chip "Đang xác nhận thanh toán", ẩn nút; báo mốc 5 và 1 phút', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(SERVER_NOW) });
    await mockOrders(page);
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(chip(page)).toHaveText(/^Giữ chỗ còn 1[45]:\d\d$/);
    const announcement = page.locator('[data-slot="countdown-announcement"]');
    await expect(announcement).toHaveAttribute('aria-live', 'polite');
    await expect(announcement).toHaveText('');

    await page.clock.fastForward('10:00');
    await expect(chip(page)).toHaveText(/^Giữ chỗ còn 0[45]:\d\d$/);
    await expect(announcement).toHaveText('Giữ chỗ còn 5 phút.');
    await page.clock.fastForward('04:05');
    await expect(announcement).toHaveText('Giữ chỗ còn 1 phút.');
    // Không đổi sang đỏ khi sắp hết.
    await expect(chip(page)).toHaveCSS('color', 'rgb(198, 241, 53)');

    await page.clock.fastForward('01:30');
    await expect(chip(page)).toHaveText('Đang xác nhận thanh toán');
    // Đã chờ quá 2 phút trong lần mở trang (Story 3.7): dòng trấn an thay dòng chờ "Đang xác nhận…" (dòng đó kiểm ở
    // `order-live.spec.ts`, khi đồng hồ về 0 trước mốc chờ lâu).
    const status = page.locator('[data-slot="payment-status"]');
    await expect(status.locator('[data-slot="reassurance-line"]')).toHaveText(REASSURANCE);
    await expect(waitingLine(page)).toHaveCount(0);
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(payButton(page)).toHaveCount(0);
    // Máy chủ chưa báo hết hạn: không hiện màn Hết hạn.
    await expect(page.getByText(HOLD_EXPIRED)).toHaveCount(0);
  });

  test('đồng hồ về 0 khi chưa có link: ẩn "Thử lại", chờ máy chủ báo hết hạn', async ({ page }) => {
    await page.clock.install({ time: new Date(SERVER_NOW) });
    const missing = buyerOrder({
      expiresAt: '2026-11-10T01:01:00.000Z',
      payment: payment({ checkoutUrl: null, linkError: 'provider_error' }),
    });
    await mockOrders(page, { orders: { [ORDER_CODE]: { status: 200, body: missing } } });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(retryButton(page)).toBeVisible();
    await page.clock.fastForward('01:05');
    await expect(retryButton(page)).toHaveCount(0);
    await expect(chip(page)).toHaveText('Giữ chỗ còn 00:00');
    await expect(page.locator('[data-slot="payment-link-error"]')).toHaveText('Chưa tạo được link thanh toán');
  });

  test('tạm ngừng bán (sales_paused) → "Sự kiện tạm ngừng bán. Bạn thử lại sau nhé." + nút về trang Sự kiện', async ({ page }) => {
    const paused = buyerOrder({ buyerStatus: 'expired', payment: payment({ checkoutUrl: null, linkError: 'sales_paused' }) });
    await mockOrders(page, { orders: { [ORDER_CODE]: { status: 200, body: paused } } });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(orderBanner(page)).toHaveText(SALES_PAUSED);
    await expect(page.getByRole('link', { name: 'Về trang Sự kiện' })).toHaveAttribute('href', `/e/${SLUG_BUY}`);
    await expect(page.getByText(HOLD_EXPIRED)).toHaveCount(0);
    await expect(paymentScreen(page)).toHaveCount(0);
  });

  test('hết hạn vì kết quả tạo link mơ hồ (timeout) → màn Hết hạn thường, không phải câu tạm ngừng', async ({ page }) => {
    const timedOut = buyerOrder({ buyerStatus: 'expired', payment: payment({ checkoutUrl: null, linkError: 'timeout' }) });
    await mockOrders(page, { orders: { [ORDER_CODE]: { status: 200, body: timedOut } } });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(orderBanner(page)).toHaveText(HOLD_EXPIRED);
    await expect(page.getByRole('link', { name: 'Mua lại' })).toHaveAttribute('href', `/e/${SLUG_BUY}`);
    // Dòng phụ nhắc kiểm tra email; không còn link "Vé của tôi".
    await expect(page.getByText('Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra email của bạn.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Vé của tôi' })).toHaveCount(0);
    await expect(page.getByText(SALES_PAUSED)).toHaveCount(0);
    await expect(paymentScreen(page)).toHaveCount(0);
  });

  test('Checkout nhận 201 Đơn expired (timeout) → sang Trang Đơn với màn Hết hạn', async ({ page }) => {
    await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
    const timedOut = buyerOrder({ buyerStatus: 'expired', payment: payment({ checkoutUrl: null, linkError: 'timeout' }) });
    const orders = await mockOrders(page, {
      submit: () => ({ status: 201, body: timedOut }),
      orders: { [ORDER_CODE]: { status: 200, body: timedOut } },
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL(`**/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls).toHaveLength(1);
    await expect(orderBanner(page)).toHaveText(HOLD_EXPIRED);
    await expect(page.getByText(SALES_PAUSED)).toHaveCount(0);
    await expect(paymentScreen(page)).toHaveCount(0);
  });

  test('Đơn chuyển pending → expired khi hỏi lại: vùng aria-live vẫn gắn (cùng phần tử), chữ đổi sang câu Hết hạn', async ({
    page,
  }) => {
    const responses: Record<string, Reply> = { [ORDER_CODE]: { status: 200, body: buyerOrder() } };
    await mockOrders(page, { orders: responses });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(paymentScreen(page)).toBeVisible();
    const live = announcement(page);
    await expect(live).toHaveAttribute('aria-live', 'polite');
    await expect(live).toHaveText('');
    // Đánh dấu chính phần tử này: nếu vùng bị gắn lại khi đổi màn, dấu sẽ mất.
    await live.evaluate((el) => {
      el.dataset.marker = 'giu-nguyen';
    });

    responses[ORDER_CODE] = {
      status: 200,
      body: buyerOrder({ buyerStatus: 'expired', payment: payment({ checkoutUrl: null }) }),
    };
    // Không có SSE: hỏi lại định kỳ mỗi 2 giây khi Đơn còn chờ.
    await expect(orderBanner(page)).toHaveText(HOLD_EXPIRED, { timeout: 10_000 });
    await expect(paymentScreen(page)).toHaveCount(0);
    await expect(live).toHaveText(HOLD_EXPIRED);
    await expect(live).toHaveAttribute('data-marker', 'giu-nguyen');
    await expect(page.locator('[data-slot="order-status-announcement"]')).toHaveCount(1);
  });

  test('320px, theme tối: không cuộn ngang; nút chính button-ink bản tối; BTC không còn tài khoản → chỉ còn tên BTC', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 320, height: 640 });
    const noAccount = buyerOrder({
      event: { slug: SLUG_BUY, name: 'Giải chạy Hồ Gươm mùa thu 2026 — cự ly 42km dành cho vận động viên phong trào', startsAt: '2099-11-15T07:00:00+07:00', ended: false },
      payment: payment({ recipient: { organizationName: 'Câu lạc bộ Chạy Bộ Phố Cổ Hà Nội Mở Rộng', accountName: null, bankName: null } }),
    });
    await mockOrders(page, { orders: { [ORDER_CODE]: { status: 200, body: noAccount } } });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(payButton(page)).toHaveCSS('background-color', 'rgb(243, 245, 234)');
    const trust = page.locator('[data-slot="recipient-trust-block"]');
    await expect(trust).toContainText('Câu lạc bộ Chạy Bộ Phố Cổ Hà Nội Mở Rộng');
    await expect(trust).not.toContainText('Chủ tài khoản');
    await expect(trust).not.toContainText('Ngân hàng');
    await expectNoHorizontalScroll(page);
  });
});

/** Người mua của Đơn đặt không đăng nhập (đúng dữ liệu `GUEST` đã chuẩn hóa như api). */
const GUEST_BUYER = { name: GUEST.name, phone: '+84987654321', email: GUEST.email, gender: 'female', age: 27 };
/** Đơn có phí đặt không đăng nhập: có mã truy cập. */
const guestOrder = (patch: Record<string, unknown> = {}) =>
  buyerOrder({ buyer: GUEST_BUYER, accessToken: ACCESS_TOKEN, ...patch });
/** Đơn 0đ đặt không đăng nhập: đã `paid`, 2 Vé, có mã truy cập. */
const guestFreeOrder = () => ({
  ...freeOrder(2),
  buyer: GUEST_BUYER,
  accessToken: ACCESS_TOKEN,
  tickets: (freeOrder(2).tickets as Record<string, unknown>[]).map((t) => ({ ...t, holderName: GUEST.name })),
});
const rememberedAccess = (page: Page) =>
  page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? 'null') as unknown, ACCESS_STORAGE_KEY);

test.describe('mua vé không đăng nhập', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: false });
    await mockFunnel(page);
  });

  test('Sự kiện miễn phí từ đầu tới cuối: chọn Vé → Checkout → điền form → "Đăng ký" → /orders/CODE?k=… hiện Vé và Mã QR vé; tải lại vẫn đọc bằng mã truy cập, không qua đăng nhập', async ({
    page,
  }) => {
    await mockAvailability(page, ok([tier(TIER_FREE_ONLY_ID)]));
    const orders = await mockOrders(page, {
      buyer: NO_PREFILL,
      submit: () => ({ status: 201, body: guestFreeOrder() }),
      guest: { [FREE_CODE]: { token: ACCESS_TOKEN, reply: { status: 200, body: guestFreeOrder() } } },
    });
    const visited: string[] = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) visited.push(new URL(frame.url()).pathname);
    });

    await page.goto(`/e/${SLUG_FREE}`);
    await pick(page, FREE_TIER, 2);
    await registerButton(page).click();
    await page.waitForURL((url) => url.pathname === FREE_CHECKOUT && !url.searchParams.has('f'));
    await expect(bar(page).locator('[data-slot="purchase-bar-total"]')).toHaveText('Miễn phí');

    await fillBuyer(page);
    await answerQuestions(page);
    await registerButton(page).click();
    await page.waitForURL(`**/orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls).toHaveLength(1);
    expect(orders.calls[0]!.body).toMatchObject({
      items: [{ ticketTypeId: TIER_FREE_ONLY_ID, quantity: 2 }],
      buyer: { name: GUEST.name, phone: GUEST.phone, email: GUEST.email, gender: 'female', age: 27 },
      answers: { [Q_SIZE]: 'M', [Q_LEVEL]: OPT_GOOD },
    });

    await expect(page.getByRole('heading', { level: 1, name: 'Vé của bạn đã sẵn sàng!' })).toBeVisible();
    await expect(page.locator('[data-slot="order-success-email"]')).toHaveText(`Đã gửi Vé tới ${GUEST.email}`);
    await expect(ticketCards(page)).toHaveCount(2);
    await expect(page.locator('[data-slot="ticket-card-position"]')).toHaveText(['· Vé 1/2', '· Vé 2/2']);
    await expect(ticketCards(page).first().locator('[data-slot="ticket-card-holder"]')).toHaveText(GUEST.name);
    await settleTickets(page);
    await expectQrPlates(page, [ticketQr(1), ticketQr(2)]);
    // Mã truy cập được nhớ trên máy này.
    expect(await rememberedAccess(page)).toEqual([[FREE_CODE, ACCESS_TOKEN]]);

    // Tải lại (không còn dữ liệu trong bộ nhớ): Đơn đọc qua `GET /orders/CODE?k=…`, không gọi đường của tài khoản.
    const before = orders.guestCalls.length;
    await page.reload();
    await expect(ticketCards(page)).toHaveCount(2);
    await settleTickets(page);
    await expectQrPlates(page, [ticketQr(1), ticketQr(2)]);
    expect(orders.guestCalls.slice(before)).toContain(`GET /orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
    expect(visited).not.toContain('/dang-nhap');
    expect(visited).not.toContain('/dong-y');
  });

  test('Đơn có phí: "Gửi Đơn" → /orders/CODE?k=… hiện màn thanh toán; "Thử lại" link và SSE đều đi đường ?k=; mở lại /orders/CODE không có k vẫn được nhờ mã đã nhớ', async ({
    page,
  }) => {
    await mockAvailability(page, ON_SALE);
    const missing = guestOrder({
      expiresAt: '2026-11-10T01:01:00.000Z',
      payment: payment({ checkoutUrl: null, linkError: 'provider_error' }),
    });
    const fresh = () =>
      guestOrder({ serverNow: new Date().toISOString(), expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() });
    let linked = false;
    const orders = await mockOrders(page, {
      buyer: NO_PREFILL,
      submit: () => ({ status: 201, body: missing }),
      guest: { [ORDER_CODE]: { token: ACCESS_TOKEN, reply: () => ({ status: 200, body: linked ? fresh() : missing }) } },
      retryLink: () => {
        linked = true;
        return { status: 200, body: fresh() };
      },
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);
    await fillBuyer(page);
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL(`**/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    expect(orders.calls[0]!.body.buyer).toEqual({
      name: GUEST.name,
      phone: GUEST.phone,
      email: GUEST.email,
      gender: 'female',
      age: 27,
    });

    await expect(paymentScreen(page)).toBeVisible();
    await expect(page.locator('[data-slot="payment-amount"]')).toHaveText('600.000đ');
    await expect(page.locator('[data-slot="order-code"]')).toHaveText(ORDER_CODE);
    await expect(page.locator('[data-slot="payment-link-error"]')).toHaveText('Chưa tạo được link thanh toán');
    // SSE của Đơn mở trên đường có mã truy cập.
    await expect.poll(() => orders.guestCalls).toContain(`GET /orders/${ORDER_CODE}/live?k=${ACCESS_TOKEN}`);

    await retryButton(page).click();
    await expect(payButton(page)).toBeVisible();
    await expect(page.locator('[data-slot="payment-link-error"]')).toHaveCount(0);
    expect(orders.retries).toEqual([ORDER_CODE]);
    expect(orders.guestCalls).toContain(`POST /orders/${ORDER_CODE}/payment-link?k=${ACCESS_TOKEN}`);

    // Quay lại bằng link không có `k` (vd. gõ lại mã Đơn) trên cùng trình duyệt: mã đã nhớ mở được Đơn.
    const before = orders.guestCalls.length;
    await page.goto(`/orders/${ORDER_CODE}`);
    await expect(paymentScreen(page)).toBeVisible();
    await expect(payButton(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(`/orders/${ORDER_CODE}`);
    expect(orders.guestCalls.slice(before)).toContain(`GET /orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
  });

  test('mở link Đơn có ?k= trên máy khác (chưa nhớ gì, không đăng nhập): hiện Đơn, không sang đăng nhập, nhớ mã cho lần sau', async ({
    page,
  }) => {
    const orders = await mockOrders(page, {
      guest: { [ORDER_CODE]: { token: ACCESS_TOKEN, reply: { status: 200, body: guestOrder() } } },
    });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(paymentScreen(page)).toBeVisible();
    await expect(payButton(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(`/orders/${ORDER_CODE}`);
    expect(orders.guestCalls[0]).toBe(`GET /orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    expect(await rememberedAccess(page)).toEqual([[ORDER_CODE, ACCESS_TOKEN]]);
  });

  test('mã truy cập sai → "Không tìm thấy Đơn này." (không sang đăng nhập); mở lại bằng link đúng thì xem được', async ({
    page,
  }) => {
    const orders = await mockOrders(page, {
      guest: { [ORDER_CODE]: { token: ACCESS_TOKEN, reply: { status: 200, body: guestOrder() } } },
    });
    await page.goto(`/orders/${ORDER_CODE}?k=${WRONG_TOKEN}`);
    await expect(page.getByText('Không tìm thấy Đơn này.')).toBeVisible();
    await expect(paymentScreen(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(`/orders/${ORDER_CODE}`);
    expect(orders.guestCalls).toContain(`GET /orders/${ORDER_CODE}?k=${WRONG_TOKEN}`);

    // Link đúng thay mã sai đã nhớ.
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(paymentScreen(page)).toBeVisible();
    expect(await rememberedAccess(page)).toEqual([[ORDER_CODE, ACCESS_TOKEN]]);
  });

  test('không có mã truy cập (hoặc ?k= sai dạng): "Mở đơn bằng link trong email xác nhận", không sang đăng nhập, không gọi api của Đơn', async ({
    page,
  }) => {
    const orders = await mockOrders(page, {
      guest: { [ORDER_CODE]: { token: ACCESS_TOKEN, reply: { status: 200, body: guestOrder() } } },
    });
    await page.goto(`/orders/${ORDER_CODE}`);
    await expect(page.getByText('Mở đơn bằng link trong email xác nhận')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(`/orders/${ORDER_CODE}`);
    await expect(page.locator('[data-slot="order-code"]')).toHaveCount(0);

    // `k` không đúng dạng mã truy cập: không được nhớ, coi như không có.
    await page.goto(`/orders/${ORDER_CODE}?k=khong-phai-ma`);
    await expect(page.getByText('Mở đơn bằng link trong email xác nhận')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(`/orders/${ORDER_CODE}`);
    expect(orders.guestCalls).toEqual([]);
  });

  test('email đang có Đơn chờ mà máy này không nhớ mã của Đơn đó → báo tại chỗ, ở lại Checkout, không có "Thử lại"', async ({
    page,
  }) => {
    await mockAvailability(page, ON_SALE);
    const pendingCode = 'TKPENDNG23';
    const orders = await mockOrders(page, {
      buyer: NO_PREFILL,
      submit: () => apiError(409, 'PENDING_ORDER_EXISTS', { code: pendingCode }),
      guest: { [pendingCode]: { token: ACCESS_TOKEN, reply: { status: 200, body: guestOrder({ code: pendingCode }) } } },
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await fillBuyer(page);
    await answerQuestions(page);
    await sendButton(page).click();
    const error = page.locator('[data-slot="checkout-submit-error"]');
    await expect(error).toHaveText(
      'Email này đang có một Đơn chờ thanh toán cho Sự kiện này. Mở lại trang Đơn đó để thanh toán, hoặc chờ Đơn hết hạn rồi đặt lại.',
    );
    await expect(error.getByRole('button')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(CHECKOUT);
    // Không lộ Đơn của email đó: không điều hướng, không gọi api của Đơn; form giữ nguyên để sửa email.
    expect(orders.guestCalls).toEqual([]);
    await expect(page.getByLabel('Email')).toHaveValue(GUEST.email);
    await expect(sendButton(page)).toBeEnabled();
    expect(orders.calls).toHaveLength(1);
  });

  test('email đang có Đơn chờ và máy này còn nhớ mã của Đơn đó → sang /orders/CODE?k=… + toast', async ({ page }) => {
    await mockAvailability(page, ON_SALE);
    const pendingCode = 'TKPENDNG23';
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key!, value!),
      [ACCESS_STORAGE_KEY, JSON.stringify([[pendingCode, ACCESS_TOKEN]])],
    );
    const orders = await mockOrders(page, {
      buyer: NO_PREFILL,
      submit: () => apiError(409, 'PENDING_ORDER_EXISTS', { code: pendingCode }),
      guest: { [pendingCode]: { token: ACCESS_TOKEN, reply: { status: 200, body: guestOrder({ code: pendingCode }) } } },
    });
    await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
    await fillBuyer(page);
    await answerQuestions(page);
    await sendButton(page).click();
    await page.waitForURL(`**/orders/${pendingCode}?k=${ACCESS_TOKEN}`);
    await expect(page.getByText('Bạn đang có một Đơn chờ thanh toán cho Sự kiện này.')).toBeVisible();
    await expect(page.locator('[data-slot="order-code"]')).toHaveText(pendingCode);
    await expect(paymentScreen(page)).toBeVisible();
    expect(orders.guestCalls).toContain(`GET /orders/${pendingCode}?k=${ACCESS_TOKEN}`);
  });

  test('320px: form mua mới (năm ô Người mua, câu hỏi, ghi chú dữ liệu) không cuộn ngang, kể cả khi mọi ô báo lỗi và khi có lỗi gửi', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await mockAvailability(page, ON_SALE);
    await mockOrders(page, {
      buyer: NO_PREFILL,
      submit: () => apiError(409, 'PENDING_ORDER_EXISTS', { code: 'TKPENDNG23' }),
    });
    await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`);
    await expect(page.locator('[data-slot="checkout-form"]')).toBeVisible();
    await expect(genderRadio(page, 'Nữ')).toBeVisible();
    await expectNoHorizontalScroll(page);

    await sendButton(page).click();
    await expect(page.getByText('Chọn giới tính.')).toBeVisible();
    await expect(page.getByText('Nhập email để nhận Vé.')).toBeVisible();
    await expectNoHorizontalScroll(page);

    await fillBuyer(page, {
      ...GUEST,
      name: 'Một họ tên rất dài để thử xuống dòng trên màn hình hẹp của điện thoại',
      email: 'mot.dia.chi.email.rat.dai.de.thu.xuong.dong@ten-mien-rat-dai-cua-toi.vn',
    });
    await answerQuestions(page);
    await sendButton(page).click();
    await expect(page.locator('[data-slot="checkout-submit-error"]')).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

test.describe('Trang Đơn', () => {
  test('Hết hạn → câu báo + "Mua lại" về trang Sự kiện; mã lạ → "Không tìm thấy Đơn này."', async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    await mockOrders(page, { orders: { [ORDER_CODE]: { status: 200, body: buyerOrder({ buyerStatus: 'expired' }) } } });
    await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
    await expect(orderBanner(page)).toHaveText(HOLD_EXPIRED);
    await expect(page.getByRole('link', { name: 'Mua lại' })).toHaveAttribute('href', `/e/${SLUG_BUY}`);
    // Dòng phụ nhắc kiểm tra email; không còn link "Vé của tôi".
    await expect(page.getByText('Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra email của bạn.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Vé của tôi' })).toHaveCount(0);
    await expect(page.locator('[data-slot="order-code"]')).toHaveText(ORDER_CODE);
    await expect(page.locator('[data-slot="order-summary-line"]')).toHaveText([`${VIP}2 × 300.000đ600.000đ`]);

    await page.goto(`/orders/TKKHNGC0XX?k=${ACCESS_TOKEN}`);
    await expect(page.getByText('Không tìm thấy Đơn này.')).toBeVisible();
  });
});

test.describe('bố cục thanh mua', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: false });
    await mockFunnel(page);
    await mockAvailability(page, ON_SALE);
  });

  test('375×667: focus bàn phím vào stepper cuối không bị thanh che; thanh không che nội dung cuối trang', async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`/e/${SLUG_BUY}`);
    const target = plus(page, VIP);
    await expect(target).toBeVisible();
    await expect(bar(page)).toHaveCSS('position', 'fixed');

    // Đặt stepper cuối danh sách nằm sau thanh (vẫn trong khung nhìn), focus nút "−" của nó mà không cuộn, rồi Tab sang
    // nút "+". Không có `scroll-padding-bottom` thì trình duyệt coi nút đã thấy được và để nguyên sau thanh. WebKit
    // chỉ Tab qua nút và link khi giữ Option (như Safari mặc định).
    await page.evaluate(() => {
      const last = document.querySelector('[aria-label="Tăng số vé Vé VIP"]')!;
      const top = last.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top - (window.innerHeight - 45));
      document.querySelector<HTMLElement>('[aria-label="Giảm số vé Vé VIP"]')!.focus({ preventScroll: true });
    });
    const hidden = await page.evaluate(() => {
      const last = document.querySelector('[aria-label="Tăng số vé Vé VIP"]')!.getBoundingClientRect();
      const barRect = document.querySelector('[data-slot="purchase-bar"]')!.getBoundingClientRect();
      return last.bottom > barRect.top && last.bottom <= window.innerHeight;
    });
    expect(hidden).toBe(true);
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(target).toBeFocused();
    const covered = await page.evaluate(() => {
      const focused = document.activeElement!.getBoundingClientRect();
      const barRect = document.querySelector('[data-slot="purchase-bar"]')!.getBoundingClientRect();
      return { focusedTop: focused.top, focusedBottom: focused.bottom, barTop: barRect.top };
    });
    expect(covered.focusedTop).toBeGreaterThanOrEqual(0);
    expect(covered.focusedBottom).toBeLessThanOrEqual(covered.barTop);

    // Cuộn hết trang: dòng cuối (chính sách hoàn vé) nằm trên thanh.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const lastLine = await page.getByText('Hoàn 100% nếu hủy trước 7 ngày.').boundingBox();
    const barBox = await bar(page).boundingBox();
    expect(lastLine!.y + lastLine!.height).toBeLessThanOrEqual(barBox!.y);
  });

  test('320px: thanh vừa màn hình, không cuộn ngang', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/e/${SLUG_BUY}`);
    await pick(page, VIP, 3);
    const box = await bar(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(10);
    expect(box!.x + box!.width).toBeLessThanOrEqual(310);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  // Story 12.4 (deferred-work, mục 12.4): tổng 8 chữ số `total` 28/800 phải vừa thanh 300px cạnh nút, ở Trang Sự kiện
  // ("Mua") và Checkout ("Gửi Đơn", nút đặt sẵn `w-35`): tổng một dòng, không đè nút, nhãn nút nằm trọn trong nút.
  for (const scheme of ['light', 'dark'] as const) {
    for (const where of ['Trang Sự kiện', 'Checkout'] as const) {
      test(`Story 12.4 (${scheme}, ${where}): 320px, tổng "12.500.000đ" một dòng, không đè nút, không cuộn ngang`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width: 320, height: 640 });
        await mockAvailability(page, ok([tier(TIER_PRICEY_ID, { remaining: 10 })]));
        if (where === 'Trang Sự kiện') {
          await page.goto(`/e/${SLUG_PRICEY}`);
          await pick(page, PRICEY_TIER_NAME, 1);
        } else {
          await page.goto(`/e/${SLUG_PRICEY}/checkout?items=${TIER_PRICEY_ID}:1`);
        }
        const total = bar(page).locator('[data-slot="purchase-bar-total"]');
        await expect(total).toHaveText('12.500.000đ');
        const button = bar(page).getByRole('button', { name: where === 'Checkout' ? 'Gửi Đơn' : 'Mua' });
        await expect(button).toBeVisible();

        const layout = await bar(page).evaluate((el) => {
          const rect = (node: Element) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const rects = [...range.getClientRects()];
            return { lines: new Set(rects.map((r) => Math.round(r.top))).size, box: range.getBoundingClientRect() };
          };
          const button = el.querySelector('[data-slot="button"]')!;
          const total = rect(el.querySelector('[data-slot="purchase-bar-total"]')!);
          const label = rect(button.firstElementChild!);
          return { total, label, button: button.getBoundingClientRect(), bar: el.getBoundingClientRect() };
        });
        expect(layout.total.lines).toBe(1);
        expect(layout.label.lines).toBe(1);
        expect(layout.total.box.right).toBeLessThanOrEqual(layout.button.left);
        expect(layout.label.box.left).toBeGreaterThanOrEqual(layout.button.left);
        expect(layout.label.box.right).toBeLessThanOrEqual(layout.button.right);
        expect(layout.button.right).toBeLessThanOrEqual(layout.bar.right);
        expect(layout.bar.left).toBeGreaterThanOrEqual(10);
        expect(layout.bar.right).toBeLessThanOrEqual(310);
        expect(layout.bar.height).toBe(80);
        expect(layout.button.height).toBe(52);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }

  test('≥ lg: thanh nằm dưới danh sách Hạng vé trong cột phải đang sticky', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/e/${SLUG_BUY}`);
    const aside = page.getByRole('complementary', { name: 'Hạng vé' });
    await expect(aside.locator('[data-slot="purchase-bar"]')).toBeVisible();
    await expect(bar(page)).toHaveCSS('position', 'static');
    const list = await aside.locator('section').first().boundingBox();
    const barBox = await bar(page).boundingBox();
    expect(barBox!.y).toBeGreaterThanOrEqual(list!.y + list!.height);
    expect(Math.abs(barBox!.x - list!.x)).toBeLessThan(2);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.5: Checkout và Trang Đơn theo "Mực & Chanh" (DESIGN.md › Người mua, Thanh toán & Vé), ở cả sáng và tối
// ---------------------------------------------------------------------------------------------------------------

/**
 * Màu theo chế độ (globals.css), như `PALETTE` của Story 12.4: `page` (nền trang), `surface`, `border`, `muted`, `ink`
 * (khối mực; tối là `ink-dark`), `inkAccent` (chanh trên mực), `inkMuted`, `inkForeground`, `inkBorder`, `danger` và
 * `dangerBg` (tone danger).
 */
const PALETTE_12_5 = {
  light: {
    page: 'rgb(245, 245, 240)',
    surface: 'rgb(255, 255, 255)',
    border: 'rgb(220, 221, 210)',
    muted: 'rgb(92, 94, 82)',
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    inkMuted: 'rgb(166, 170, 151)',
    inkForeground: 'rgb(243, 245, 234)',
    inkBorder: 'rgb(43, 46, 34)',
    danger: 'rgb(194, 31, 58)',
    dangerBg: 'rgb(246, 224, 227)',
  },
  dark: {
    page: 'rgb(11, 12, 8)',
    surface: 'rgb(21, 23, 15)',
    border: 'rgb(43, 46, 34)',
    muted: 'rgb(166, 170, 151)',
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    inkMuted: 'rgb(166, 170, 151)',
    inkForeground: 'rgb(243, 245, 234)',
    inkBorder: 'rgb(43, 46, 34)',
    danger: 'rgb(255, 107, 129)',
    dangerBg: 'rgb(72, 41, 40)',
  },
} as const;

/** Tên Sự kiện có " — " để kiểm phần mảnh của tiêu đề trên cuống Vé. */
const SPLIT_HEAD = 'Workshop pha cà phê';
const SPLIT_TAIL = 'Sài Gòn mùa đông';
const SPLIT_NAME = `${SPLIT_HEAD} — ${SPLIT_TAIL}`;
const splitNameOrder = () => {
  const order = freeOrder(2);
  return { ...order, event: { ...(order.event as Record<string, unknown>), name: SPLIT_NAME } };
};

for (const scheme of ['light', 'dark'] as const) {
  const c = PALETTE_12_5[scheme];

  test.describe(`Story 12.5 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Checkout 390px: tên Sự kiện body-sm muted trên h1 h2; checkout-summary bo 24 đệm 20 hairline, dòng ngăn hairline, "Tổng · N vé" caption muted, tổng total; không khối mực ngoài purchase-bar', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAccount(page, { signedIn: true });
      await mockFunnel(page);
      await mockAvailability(page, ON_SALE);
      await page.goto(`${CHECKOUT}?items=${TIER_FREE_ID}:1,${TIER_PAID_ID}:2`);

      const h1 = page.getByRole('heading', { level: 1, name: 'Tóm tắt Đơn' });
      await expect(h1).toHaveCSS('font-size', '28px');
      await expect(h1).toHaveCSS('font-weight', '700');
      const eventName = page.locator('main').getByText('Giải chạy Hồ Gươm mùa thu 2026', { exact: true });
      await expect(eventName).toHaveCSS('font-size', '14px');
      await expect(eventName).toHaveCSS('color', c.muted);
      expect((await eventName.boundingBox())!.y).toBeLessThan((await h1.boundingBox())!.y);

      const summary = page.locator('[data-slot="order-summary"]');
      await expect(summary).toHaveCSS('border-top-left-radius', '24px');
      for (const side of ['top', 'right', 'bottom', 'left']) await expect(summary).toHaveCSS(`padding-${side}`, '20px');
      await expect(summary).toHaveCSS('background-color', c.surface);
      await expect(summary).toHaveCSS('box-shadow', new RegExp(`${c.border.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`));
      // Dòng ngăn hairline (`divide-y`): viền đáy của mọi dòng trừ dòng cuối.
      const lines = summary.locator('[data-slot="order-summary-line"]');
      await expect(lines).toHaveCount(2);
      await expect(lines.first()).toHaveCSS('border-bottom-width', '1px');
      await expect(lines.first()).toHaveCSS('border-bottom-color', c.border);
      await expect(summary.locator('[data-slot="order-summary-line"] p').nth(1)).toHaveCSS('font-size', '14px');
      const count = summary.locator('[data-slot="order-summary-count"]');
      await expect(count).toHaveText('Tổng · 3 vé');
      await expect(count).toHaveCSS('font-size', '12px');
      await expect(count).toHaveCSS('color', c.muted);
      await expect(summary.locator('[data-slot="order-summary-total"]')).toHaveCSS('font-size', '28px');
      await expect(summary.getByRole('link', { name: 'Sửa lựa chọn' })).toBeVisible();

      // Form Người mua: thẻ bo 24 như checkout-summary; ghi chú body-sm.
      const formCard = page.locator('[data-slot="checkout-form"] > section');
      await expect(formCard).toHaveCSS('border-top-left-radius', '24px');
      await expect(page.locator('[data-slot="checkout-data-note"]')).toHaveCSS('font-size', '14px');

      // Khối mực duy nhất là purchase-bar; không có khối của Trang Đơn chờ thanh toán.
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(0);
      await expect(page.locator('main [data-surface="ink-brand"]')).toHaveCount(1);
      await expect(page.locator('main [data-surface="ink-brand"]')).toHaveAttribute('data-slot', 'purchase-bar');
      for (const slot of ['stage-block', 'payment-summary', 'recipient-trust-block', 'reassurance-line']) {
        await expect(page.locator(`[data-slot="${slot}"]`)).toHaveCount(0);
      }
      await expectNoHorizontalScroll(page);
    });

    test('Checkout form chưa tải: skeleton một khối bo 24, aria-hidden, trong role=status có "Đang tải form mua"', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAccount(page, { signedIn: true });
      await mockFunnel(page);
      await mockAvailability(page, ON_SALE);
      await mockOrders(page);
      // Giữ phản hồi câu hỏi form tới khi kiểm xong skeleton (đăng ký sau `mockOrders` nên chạy trước nó).
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/v1/events/*/checkout', async (route) => {
        if (route.request().method() !== 'OPTIONS') await gate;
        await route.fallback();
      });
      await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);

      const loading = page.locator('[role="status"][aria-busy="true"]').filter({ hasText: 'Đang tải form mua' });
      await expect(loading).toHaveCount(1);
      await expect(loading.locator('.sr-only')).toHaveText('Đang tải form mua');
      const skeleton = loading.locator('[data-slot="skeleton"]');
      await expect(skeleton).toHaveAttribute('aria-hidden', 'true');
      await expect(skeleton).toHaveCSS('border-top-left-radius', '24px');
      await expect(page.locator('[data-slot="checkout-form"]')).toHaveCount(0);

      release();
      await expect(page.locator('[data-slot="checkout-form"]')).toBeVisible();
      await expect(loading).toHaveCount(0);
    });

    test('Checkout: lỗi gửi (5xx) là khối role=alert hình status-banner danger (icon bát giác aria-hidden, bo 20) ngay trên thanh; "Thử lại" button-secondary', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAccount(page, { signedIn: true });
      await mockFunnel(page);
      await mockAvailability(page, ON_SALE);
      await mockOrders(page, { submit: () => apiError(500, 'INTERNAL_ERROR') });
      await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);
      await answerQuestions(page);
      await sendButton(page).click();

      const error = page.locator('[data-slot="checkout-submit-error"]');
      await expect(error).toHaveAttribute('role', 'alert');
      await expect(error.locator('p')).toContainText('Chưa gửi được Đơn.');
      await expect(error.locator('p')).toHaveCSS('font-weight', '600');
      await expect(error).toHaveCSS('border-top-left-radius', '20px');
      await expect(error).toHaveCSS('background-color', c.dangerBg);
      await expect(error).toHaveCSS('color', c.danger);
      const icon = error.locator('> svg');
      await expect(icon).toHaveAttribute('aria-hidden', 'true');
      const iconBox = (await icon.boundingBox())!;
      expect([iconBox.width, iconBox.height]).toEqual([20, 20]);
      const retry = error.getByRole('button', { name: 'Thử lại' });
      // Câu là dòng đầu, ngang icon; "Thử lại" nằm dưới câu (không phụ thuộc câu vừa một dòng hay không).
      const messageBox = (await error.locator('p').boundingBox())!;
      expect(Math.abs(messageBox.y - iconBox.y)).toBeLessThanOrEqual(2);
      expect((await retry.boundingBox())!.y).toBeGreaterThanOrEqual(messageBox.y + messageBox.height);
      await expect(retry).toHaveCSS('background-color', c.surface);
      await expect(retry).toHaveCSS('border-top-color', c.border);
      // Ngay trên purchase-bar trong DOM.
      await expect(error.locator('xpath=following-sibling::*[1]')).toHaveAttribute('data-slot', 'purchase-bar');
      await expectNoHorizontalScroll(page);
    });

    test('Checkout 1280px: một cột 480 căn giữa; purchase-bar tĩnh, ngay dưới checkout-data-note, cách 10px', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await mockAccount(page, { signedIn: true });
      await mockFunnel(page);
      await mockAvailability(page, ON_SALE);
      await mockOrders(page);
      await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:2`);
      await expect(page.locator('[data-slot="checkout-form"]')).toBeVisible();

      const summaryBox = (await page.locator('[data-slot="order-summary"]').boundingBox())!;
      expect(summaryBox.width).toBeLessThanOrEqual(480);
      expect(Math.abs(summaryBox.x + summaryBox.width / 2 - 640)).toBeLessThanOrEqual(2);
      await expect(bar(page)).toHaveCSS('position', 'static');
      const note = (await page.locator('[data-slot="checkout-data-note"]').boundingBox())!;
      const barBox = (await bar(page).boundingBox())!;
      expect(Math.abs(barBox.y - (note.y + note.height) - 10)).toBeLessThanOrEqual(1);
      expect(Math.abs(barBox.x - summaryBox.x)).toBeLessThanOrEqual(1);
    });

    test('Trang Đơn chờ thanh toán 375×667: số tiền figure-lg ink-accent; "Mã Đơn" body-sm + mã code mono; trust block bo 24 hairline, ô icon mực 40px bo 12 khiên chanh, dt body-sm muted; "Thanh toán" ngoài khối mực', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await mockAccount(page, { signedIn: true });
      await mockOrders(page);
      await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);

      const summary = page.locator('[data-slot="payment-summary"]');
      await expect(summary).toHaveCSS('background-color', c.ink);
      await expect(summary).toHaveCSS('border-top-left-radius', '28px');
      const amount = page.locator('[data-slot="payment-amount"]');
      await expect(amount).toHaveText('600.000đ');
      await expect(amount).toHaveCSS('font-size', '44px');
      await expect(amount).toHaveCSS('font-weight', '800');
      await expect(amount).toHaveCSS('color', c.inkAccent);
      const code = summary.locator('[data-slot="order-code"]');
      await expect(code).toHaveCSS('font-size', '15px');
      await expect(code).toHaveCSS('font-family', /monospace/);
      await expect(code.locator('..')).toHaveCSS('font-size', '14px');
      await expect(code.locator('..')).toHaveCSS('color', c.inkMuted);

      const trust = page.locator('[data-slot="recipient-trust-block"]');
      await expect(trust).toHaveCSS('border-top-left-radius', '24px');
      await expect(trust).toHaveCSS('background-color', c.surface);
      await expect(trust).toHaveCSS('box-shadow', new RegExp(`${c.border.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`));
      const tile = trust.locator('span[aria-hidden="true"]').first();
      const tileBox = (await tile.boundingBox())!;
      expect([tileBox.width, tileBox.height]).toEqual([40, 40]);
      await expect(tile).toHaveCSS('background-color', c.ink);
      await expect(tile).toHaveCSS('border-top-left-radius', '12px');
      await expect(tile).toHaveCSS('color', c.inkAccent);
      // Tối: ô mực `ink-dark` trùng nền thẻ nên có viền 1px `ink-border` (DESIGN.md); sáng không viền.
      await expect(tile).toHaveCSS('border-top-width', scheme === 'dark' ? '1px' : '0px');
      if (scheme === 'dark') await expect(tile).toHaveCSS('border-top-color', c.inkBorder);
      const dt = trust.locator('dt').first();
      await expect(dt).toHaveText('Chủ tài khoản');
      await expect(dt).toHaveCSS('font-size', '14px');
      await expect(dt).toHaveCSS('color', c.muted);

      await expect(summary.getByRole('button')).toHaveCount(0);
      await expect(payButton(page)).toBeVisible();
      await expect(page.locator('[data-slot="payment-footer"]')).toHaveCSS('font-size', '14px');
      // Tóm tắt Đơn ở cuối: cùng hình `checkout-summary` (bo 24, chân "Tổng · N vé" caption muted).
      const orderSummary = page.locator('[data-slot="order-summary"]');
      await expect(orderSummary).toHaveCSS('border-top-left-radius', '24px');
      const orderCount = orderSummary.getByText('Tổng · 2 vé', { exact: true });
      await expect(orderCount).toHaveCSS('font-size', '12px');
      await expect(orderCount).toHaveCSS('color', c.muted);
      await expectNoHorizontalScroll(page);
    });

    test('Trang Đơn chờ lâu: reassurance-line là khối mực bo 24 đệm 14, khiên chanh, body-sm 500, trong vùng aria-live', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.clock.install({ time: new Date(SERVER_NOW) });
      await mockAccount(page, { signedIn: true });
      await mockOrders(page);
      await page.goto(`/orders/${ORDER_CODE}?k=${ACCESS_TOKEN}`);
      await expect(waitingLine(page)).toHaveText(WAITING);
      await page.clock.fastForward('02:05');

      const line = page.locator('[data-slot="payment-status"] [data-slot="reassurance-line"]');
      await expect(line).toHaveText(REASSURANCE);
      await expect(page.locator('[data-slot="payment-status"]')).toHaveAttribute('aria-live', 'polite');
      await expect(line).toHaveAttribute('data-surface', 'ink');
      await expect(line).toHaveCSS('background-color', c.ink);
      await expect(line).toHaveCSS('border-top-left-radius', '24px');
      await expect(line).toHaveCSS('padding-top', '14px');
      await expect(line).toHaveCSS('font-size', '14px');
      await expect(line).toHaveCSS('font-weight', '500');
      await expect(line).toHaveCSS('color', c.inkForeground);
      await expect(line.locator('svg')).toHaveCSS('color', c.inkAccent);
      // Tối: viền 1px `ink-border` như khối mực; sáng không viền.
      await expect(line).toHaveCSS('border-top-width', scheme === 'dark' ? '1px' : '0px');
      if (scheme === 'dark') await expect(line).toHaveCSS('border-top-color', c.inkBorder);
    });

    test('Thành công shown: khối đầu đệm 20, icon chanh; cuống mực, eyebrow chanh; tên " — " tách dòng; răng cưa thụt 22px, 2 lỗ 28px trên mép vỏ; viền tách 3px chỉ ở tối', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAccount(page, { signedIn: true });
      await mockOrders(page, { orders: { [FREE_CODE]: { status: 200, body: splitNameOrder() } } });
      await page.goto(`/orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
      await expect(ticketCards(page)).toHaveCount(2);
      await settleTickets(page);

      const success = page.locator('[data-slot="order-success"]');
      const head = success.locator('[data-slot="stage-block"]');
      for (const side of ['top', 'right', 'left']) await expect(head).toHaveCSS(`padding-${side}`, '20px');
      await expect(head).toHaveCSS('background-color', c.ink);
      const icon = head.locator('> span[aria-hidden="true"]');
      await expect(icon).toHaveCSS('color', c.inkAccent);
      await expect(icon).toHaveCSS('background-color', c.inkBorder);
      await expect(head.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '28px');
      await expect(head.locator('[data-slot="order-success-email"]')).toHaveCSS('font-size', '14px');
      await expect(head.locator('[data-slot="order-success-email"]')).toHaveCSS('color', c.inkMuted);

      const first = ticketCards(page).first();
      await expect(first).toHaveCSS('border-top-left-radius', '28px');
      await expect(first).toHaveCSS('background-color', c.surface);
      const shadow = await first.evaluate((el) => getComputedStyle(el).boxShadow);
      expect(shadow).toContain(`${c.border} 0px 0px 0px 1px`);
      // Tối: viền tách 3px màu nền trang (1px hairline + 3px = bóng 4px) quanh vỏ; sáng chỉ hairline.
      if (scheme === 'dark') expect(shadow).toContain(`${c.page} 0px 0px 0px 4px`);
      else expect(shadow).not.toContain('0px 0px 0px 4px');

      const stub = first.locator('> [data-surface="ink"]');
      await expect(stub).toHaveCSS('background-color', c.ink);
      await expect(stub).toHaveCSS('padding-top', '18px');
      await expect(stub).toHaveCSS('padding-left', '20px');
      await expect(stub).toHaveCSS('border-top-left-radius', '28px');
      await expect(stub).toHaveCSS('border-bottom-left-radius', '0px');
      await expect(stub).toHaveCSS('border-bottom-width', scheme === 'dark' ? '1px' : '0px');
      const duotone = stub.locator('> .duotone-image');
      await expect(duotone).toHaveAttribute('aria-hidden', 'true');
      await expect(duotone).toHaveCSS('opacity', '0.15');
      await expect(duotone).toHaveCSS('pointer-events', 'none');
      await expect(duotone).toHaveCSS('background-image', /linear-gradient/);
      await expect(duotone).toHaveCSS('position', 'absolute');
      const stubBox = (await stub.boundingBox())!;
      const duotoneBox = (await duotone.boundingBox())!;
      // Phủ cả cuống (tối: trừ viền đáy 1px của cuống).
      expect(Math.abs(duotoneBox.width - stubBox.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(duotoneBox.height - stubBox.height)).toBeLessThanOrEqual(1);

      const eyebrow = stub.getByText('Chủ nhật, 15/11/2099 · 07:00', { exact: true });
      await expect(eyebrow).toHaveCSS('color', c.inkAccent);
      await expect(eyebrow).toHaveCSS('text-transform', 'uppercase');
      await expect(eyebrow).not.toHaveAttribute('aria-hidden', 'true');

      const title = stub.locator('p').filter({ hasText: SPLIT_HEAD });
      expect(await title.evaluate((el) => el.textContent)).toBe(SPLIT_NAME);
      await expect(title).toHaveCSS('font-size', '34px');
      await expect(title).toHaveCSS('font-weight', '800');
      await expect(title).toHaveCSS('color', c.inkForeground);
      const light = title.locator('span');
      await expect(light).toHaveText(`— ${SPLIT_TAIL}`);
      await expect(light).toHaveCSS('display', 'block');
      await expect(light).toHaveCSS('font-weight', '300');
      await expect(light).toHaveCSS('font-size', '34px');
      await expect(light).toHaveCSS('color', c.inkForeground);

      await expect(first.locator('[data-slot="ticket-card-tier"]')).toHaveCSS('font-size', '14px');
      await expect(first.locator('[data-slot="ticket-card-tier"]')).toHaveCSS('color', c.inkForeground);
      await expect(first.locator('[data-slot="ticket-card-position"]')).toHaveCSS('color', c.inkMuted);
      const holder = first.locator('[data-slot="ticket-card-holder"]');
      await expect(holder).toHaveText('Nguyễn Văn An');
      await expect(holder).toHaveCSS('color', c.inkForeground);
      await expect(holder).toHaveCSS('font-weight', '600');
      const holderLabel = stub.locator('dt').first();
      await expect(holderLabel).toHaveText('Người mua');
      await expect(holderLabel).toHaveCSS('text-transform', 'uppercase');
      await expect(holderLabel).toHaveCSS('color', c.inkMuted);

      // Răng cưa: nét đứt 2px `border`, thụt 22px mỗi bên; hai lỗ 28px màu nền trang, tâm trên nét đứt và đúng mép vỏ.
      const cardBox = (await first.boundingBox())!;
      const tear = first.locator('[data-slot="ticket-card-tear"]');
      await expect(tear).toHaveAttribute('aria-hidden', 'true');
      await expect(tear).toHaveCSS('border-top-style', 'dashed');
      await expect(tear).toHaveCSS('border-top-width', '2px');
      await expect(tear).toHaveCSS('border-top-color', c.border);
      const tearBox = (await tear.boundingBox())!;
      expect(tearBox.x - cardBox.x).toBeCloseTo(22, 0);
      expect(cardBox.x + cardBox.width - (tearBox.x + tearBox.width)).toBeCloseTo(22, 0);
      const notches = tear.locator('> span');
      await expect(notches).toHaveCount(2);
      const edges = [cardBox.x, cardBox.x + cardBox.width];
      for (let i = 0; i < 2; i++) {
        const notch = notches.nth(i);
        await expect(notch).toHaveCSS('background-color', c.page);
        const box = (await notch.boundingBox())!;
        expect([box.width, box.height]).toEqual([28, 28]);
        expect(box.x + box.width / 2).toBeCloseTo(edges[i]!, 0);
        expect(box.y + box.height / 2).toBeCloseTo(tearBox.y + 1, 0);
      }

      // Vé đầu đè 24–36px lên khối đầu (như code).
      const headBox = (await head.boundingBox())!;
      const overlap = headBox.y + headBox.height - cardBox.y;
      expect(overlap).toBeGreaterThanOrEqual(24);
      expect(overlap).toBeLessThanOrEqual(36);
      await expectQrPlates(page, [ticketQr(1), ticketQr(2)]);
      await expectNoHorizontalScroll(page);
    });

    test('320px: Trang Đơn Thành công không cuộn ngang; lỗ bấm nằm trong lề trang', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await mockAccount(page, { signedIn: true });
      await mockOrders(page, { orders: { [FREE_CODE]: { status: 200, body: splitNameOrder() } } });
      await page.goto(`/orders/${FREE_CODE}?k=${ACCESS_TOKEN}`);
      await expect(ticketCards(page)).toHaveCount(2);
      await settleTickets(page);
      for (const notch of await page.locator('[data-slot="ticket-card-tear"] > span').all()) {
        const box = (await notch.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
      }
      await expectNoHorizontalScroll(page);
    });
  });
}

// Story 12.14-c: Checkout ở 390 với cỡ chữ gốc 200% (người dùng phóng chữ trong trình duyệt). Thanh mua vẫn cao 80 như
// khoảng chừa đáy (`--purchase-bar-clearance`, px) vì đệm dọc là px. Đặt link "Chính sách dữ liệu" (control cuối form,
// ngay trước "Gửi Đơn") sau thanh, focus "Gửi Đơn" không cuộn rồi Shift+Tab về link (WebKit giữ Option như Safari):
// trình duyệt cuộn theo `scroll-padding-bottom`, link nằm trên thanh, không bị che.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test('Checkout 390, cỡ chữ gốc 200%: thanh mua cao 80; Shift+Tab từ "Gửi Đơn" tới link "Chính sách dữ liệu" → không bị thanh che', async ({
      page,
      browserName,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAccount(page, { signedIn: false });
      await mockOrders(page, { buyer: NO_PREFILL });
      await mockFunnel(page);
      await mockAvailability(page, ON_SALE);
      await page.goto(`${CHECKOUT}?items=${TIER_PAID_ID}:1`);
      await expect(sendButton(page)).toBeEnabled();
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await expect(page.locator('html')).toHaveCSS('font-size', '32px');
      await expect(bar(page)).toHaveCSS('position', 'fixed');
      expect(Math.round((await bar(page).boundingBox())!.height)).toBe(80);

      const link = page.locator('[data-slot="checkout-data-note"]').getByRole('link', { name: 'Chính sách dữ liệu' });
      const hidden = await link.evaluate((el) => {
        const barRect = document.querySelector('[data-slot="purchase-bar"]')!.getBoundingClientRect();
        // Đáy link đặt ngay trên đáy thanh: nằm sau thanh, vẫn trong khung nhìn.
        window.scrollTo(0, el.getBoundingClientRect().bottom + window.scrollY - (barRect.bottom - 4));
        const send = document.querySelector<HTMLElement>('[data-slot="purchase-bar"] button[type="submit"]')!;
        send.focus({ preventScroll: true });
        const now = el.getBoundingClientRect();
        return now.bottom > barRect.top && now.bottom <= window.innerHeight;
      });
      expect(hidden, 'link nằm sau thanh trước khi Shift+Tab').toBe(true);
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
      await expect(link).toBeFocused();
      const placed = await page.evaluate(() => {
        const focused = document.activeElement!.getBoundingClientRect();
        const barRect = document.querySelector('[data-slot="purchase-bar"]')!.getBoundingClientRect();
        return { top: Math.round(focused.top), bottom: Math.round(focused.bottom), barTop: Math.round(barRect.top) };
      });
      expect(placed.top).toBeGreaterThanOrEqual(0);
      expect(placed.bottom).toBeLessThanOrEqual(placed.barTop);
    });
  });
}
