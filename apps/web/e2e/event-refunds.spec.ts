import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  apiError,
  corsHeaders,
  me,
  mockIdentityApi,
  unauthenticated,
  WEB_ORIGIN,
  type Call,
  type Handler,
  type Reply,
} from './identity-mock';
import { fakeEventSource } from './live-mock';
import { emptyOverview, emptyRefundList, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Story 7.2: banner và danh sách hoàn tiền trên Tổng quan Sự kiện đã hủy. API giả bằng `page.route` (`mockOrganizerApi`;
 * CSV bằng route riêng vì `mockOrganizerApi` ép mọi response thành JSON); stream Tổng quan giả bằng `EventSource` điều
 * khiển được. Danh sách, CSV, "Đã hoàn tay" trên Postgres thật ở `apps/api/test/reporting/event-refunds.test.ts`. Giờ theo
 * giờ Việt Nam: trình duyệt chạy múi giờ New York.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const SLUG = 'giai-cau-long-ba-dinh-2026-c4d5';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const refundsPath = `${eventPath}/refunds`;
const OVERVIEW_LIVE_URL = /\/overview\/live$/;
const ITEM_B = '019a3b2c-0a00-7abc-8def-0000000000b1';
const ITEM_C = '019a3b2c-0a00-7abc-8def-0000000000c1';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Status = 'published' | 'cancelled';

const eventOf = (status: Status, cancelledByPlatform = false) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: SLUG,
  name: 'Giải cầu lông Ba Đình 2026',
  status,
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  endedManuallyAt: null,
  venue: 'Nhà thi đấu Quần Ngựa',
  description: null,
  refundPolicy: 'Hoàn 100% trước 7 ngày.',
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
  cancelledByPlatform,
});

const refundOrder = (code: string, buyerName: string, lines: unknown[], patch: Record<string, unknown> = {}) => ({
  code,
  buyerName,
  buyerPhone: '+84912345678',
  buyerEmail: `${code.toLowerCase()}@vidu.vn`,
  status: 'cancelled',
  cancelReason: 'event_cancelled',
  lines,
  ...patch,
});
const orderLine = (amount: number) => ({ kind: 'order', amount, at: '2026-11-12T08:12:00+07:00' });
const itemLine = (itemId: string, reviewType: string, amount: number | null) => ({
  kind: 'review_item',
  itemId,
  reviewType,
  amount,
  at: '2026-11-12T09:30:00+07:00',
});

const A = refundOrder('TK8F3Q2AXM', 'Nguyễn Văn Minh', [orderLine(300_000)]);
const B = refundOrder('TK5R8W1CAB', 'Phạm Thu Hà', [orderLine(450_000), itemLine(ITEM_B, 'duplicate_payment', 450_000)]);
const C = refundOrder('TK3J6N4DAB', 'Lê Hoàng Nam', [itemLine(ITEM_C, 'event_cancelled', 150_000)]);
const D = refundOrder('TK9B2X7EAB', 'Trần Quốc Bảo', [orderLine(150_000)]);

const listOf = (orders: unknown[], refundedOrders = 0) => ({
  summary: {
    orders: orders.length,
    amount: (orders as { lines: { amount: number | null }[] }[])
      .flatMap((o) => o.lines)
      .reduce((sum, line) => sum + (line.amount ?? 0), 0),
    refundedOrders,
  },
  orders,
  nextCursor: null,
});

type State = {
  status: Status;
  /** Quản trị Tingee đã hủy Sự kiện (Story 7.5). */
  cancelledByPlatform?: boolean;
  list: unknown;
  refundReply?: () => Reply;
  reviewReply?: () => Reply;
  /** Phiên hết hạn: mọi `GET /identity/me` sau đó trả 401. */
  signedOut?: boolean;
};

/** Lần gọi "Đã hoàn tay": đường và header `Idempotency-Key`. */
type RefundPost = { path: string; key: string | undefined };

/** Owner đã đăng nhập; Sự kiện `state.status`; `GET …/refunds` trả `state.list`; hai route "Đã hoàn tay" ghi lại lần gọi. */
async function openApi(page: Page, initial: Partial<State> = {}, handlers: Record<string, Handler> = {}) {
  const state: State = { status: 'cancelled', list: listOf([A, B, C, D]), ...initial };
  const posts: RefundPost[] = [];
  const record = (request: Parameters<Handler>[0]) =>
    posts.push({ path: new URL(request.url()).pathname.replace(/^.*\/v1/, ''), key: request.headers()['idempotency-key'] });
  await mockIdentityApi(page, { 'GET /identity/me': () => (state.signedOut ? unauthenticated() : me(CONSENTED)) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: 'CLB Cầu lông', role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state.status, state.cancelledByPlatform) }),
    [`GET ${eventPath}/overview`]: () => ({ status: 200, body: emptyOverview() }),
    [`GET ${refundsPath}`]: () => ({ status: 200, body: state.list }),
    ...Object.fromEntries(
      [A, B, D].map((o) => [
        `POST ${eventPath}/orders/${o.code}/refund`,
        (request: Parameters<Handler>[0]) => {
          record(request);
          return state.refundReply?.() ?? { status: 200, body: { code: o.code, status: 'refunded' } };
        },
      ]),
    ),
    ...Object.fromEntries(
      [
        [ITEM_B, B],
        [ITEM_C, C],
      ].map(([itemId, o]) => [
        `POST /orgs/${ORG_ID}/review-items/${itemId as string}/refund`,
        (request: Parameters<Handler>[0]) => {
          record(request);
          return (
            state.reviewReply?.() ?? {
              status: 200,
              body: {
                itemId,
                action: 'refund',
                status: 'resolved',
                resolution: 'refunded',
                orderCode: (o as typeof A).code,
                orderStatus: 'cancelled',
                ticketCount: 0,
                amount: 150_000,
              },
            }
          );
        },
      ]),
    ),
    ...handlers,
  });
  return { state, calls, posts };
}

const refundGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === refundsPath);
const banner = (page: Page) => page.locator('[data-slot="refunds-banner-region"] [data-slot="status-banner"]');
const bannerTitle = (page: Page) => banner(page).locator('p').first();
const orderCards = (page: Page) => page.locator('[data-slot="refund-order"]');
const orderCard = (page: Page, code: string) => page.locator(`[data-slot="refund-order"][data-order-code="${code}"]`);
const dialog = (page: Page) => page.getByRole('dialog');
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Tổng quan Sự kiện đã hủy: banner và danh sách hoàn tiền', () => {
  test('AC: banner danger "4 Đơn cần hoàn tiền" (không đóng được) và đủ 4 Đơn; "Đã hoàn tay" phần 1 qua Dialog → một lần gọi có khóa; sau tín hiệu, không tải lại trang, banner "3 Đơn" và Đơn rời danh sách', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state, calls, posts } = await openApi(page);
    await page.goto(base);

    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');
    await expect(banner(page)).toHaveAttribute('data-tone', 'danger');
    await expect(banner(page).getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0);
    await expect(banner(page).getByRole('button', { name: 'Xuất danh sách hoàn tiền' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Danh sách hoàn tiền', level: 2 })).toBeVisible();
    await expect(orderCards(page)).toHaveCount(4);
    // Thẻ Đơn: Người mua, mã Đơn, SĐT 4-3-3, email; mỗi khoản một dòng con.
    const cardB = orderCard(page, B.code);
    await expect(cardB).toContainText('Phạm Thu Hà');
    await expect(cardB).toContainText(`${B.code} · 0912 345 678`);
    await expect(cardB).toContainText(B.buyerEmail);
    await expect(cardB.locator('[data-slot="refund-line"]')).toHaveText([
      /Tiền Đơn · 450\.000đ · 12\/11 · 08:12Đã hoàn tay$/,
      /Thanh toán trùng · 450\.000đ · 12\/11 · 09:30Mở Cần xử lýĐã hoàn tay$/,
    ]);
    // Banner và danh sách nằm trên các thẻ số liệu.
    const bannerBox = (await banner(page).boundingBox())!;
    const stats = (await page.locator('[data-slot="overview-stats"]').boundingBox())!;
    expect(bannerBox.y).toBeLessThan(stats.y);

    await expect.poll(sse.count).toBeGreaterThan(0);
    await sse.open();
    await page.evaluate(() => ((window as unknown as { __sameDocument: boolean }).__sameDocument = true));

    await orderCard(page, A.code).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toContainText('Ghi nhận đã hoàn tay?');
    await expect(dialog(page)).toContainText(
      `Bạn đã chuyển trả 300.000đ cho Nguyễn Văn Minh (Đơn ${A.code}) ngoài Tickee.`,
    );
    await expect(dialog(page)).toContainText('Không hoàn tác được.');
    const getsBefore = refundGets(calls).length;
    await dialog(page).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByText('Đã ghi nhận hoàn tay 300.000đ.')).toBeVisible();
    expect(posts).toEqual([{ path: `${eventPath}/orders/${A.code}/refund`, key: expect.stringMatching(UUID) }]);
    // Lần tải lại ngay sau khi ghi nhận: api giả chưa đổi → vẫn 4.
    await expect.poll(() => refundGets(calls).length).toBeGreaterThan(getsBefore);
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');

    // Tín hiệu của stream Tổng quan (không mở stream thứ hai) → danh sách tải lại.
    state.list = listOf([B, C, D], 1);
    await sse.message('event_orders_changed');
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 3 Đơn cần hoàn tiền');
    await expect(orderCard(page, A.code)).toHaveCount(0);
    await expect(orderCards(page)).toHaveCount(3);
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
    expect((await sse.all()).filter((s) => OVERVIEW_LIVE_URL.test(s.url))).toHaveLength(1);
    expect(posts).toHaveLength(1);
  });

  test('phần 2: dòng mục Cần xử lý → Dialog với câu của Cần xử lý → POST …/review-items/:itemId/refund có khóa; link "Mở Cần xử lý" lọc theo Sự kiện', async ({
    page,
  }) => {
    const { posts } = await openApi(page);
    await page.goto(base);
    const cardC = orderCard(page, C.code);
    await expect(cardC.getByRole('link', { name: 'Mở Cần xử lý' })).toHaveAttribute(
      'href',
      `/btc/${ORG_ID}/can-xu-ly?suKien=${EVENT_ID}`,
    );
    await cardC.getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toContainText(
      `Khoản tiền của Lê Hoàng Nam (Đơn ${C.code}, mục Sự kiện đã hủy). Bạn đã chuyển trả 150.000đ cho khách ngoài Tickee. Mục rời hàng Cần xử lý; Đơn ${C.code} giữ nguyên. Không hoàn tác được.`,
    );
    await dialog(page).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toBeHidden();
    expect(posts).toEqual([{ path: `/orgs/${ORG_ID}/review-items/${ITEM_C}/refund`, key: expect.stringMatching(UUID) }]);
  });

  test('409 (khoản vừa được xử lý ở nơi khác) → Dialog đóng, toast info, danh sách tải lại', async ({ page }) => {
    const { state, calls } = await openApi(page, {
      refundReply: () => apiError(409, 'ORDER_REFUND_NOT_ALLOWED'),
    });
    await page.goto(base);
    await expect(orderCards(page)).toHaveCount(4);
    const before = refundGets(calls).length;
    state.list = listOf([B, C, D], 1);
    await orderCard(page, A.code).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await dialog(page).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByText('Khoản này vừa được xử lý hoặc không còn cần hoàn. Đã tải lại danh sách.')).toBeVisible();
    await expect.poll(() => refundGets(calls).length).toBeGreaterThan(before);
    await expect(orderCards(page)).toHaveCount(3);
  });

  test('lỗi máy chủ → báo trong Dialog, thử lại gửi lại cùng khóa; mở lại Dialog là khóa mới', async ({ page }) => {
    let fail = true;
    const { posts } = await openApi(page, {
      refundReply: () => (fail ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: { code: A.code, status: 'refunded' } }),
    });
    await page.goto(base);
    const mark = orderCard(page, A.code).getByRole('button', { name: 'Đã hoàn tay' });
    await mark.click();
    const confirm = dialog(page).getByRole('button', { name: 'Đã hoàn tay' });
    await confirm.click();
    await expect(dialog(page)).toContainText('Chưa ghi nhận được');
    await confirm.click();
    await expect.poll(() => posts.length).toBe(2);
    expect(posts[1]!.key).toBe(posts[0]!.key);
    // Hủy rồi mở lại: lần thao tác mới, khóa mới.
    await dialog(page).getByRole('button', { name: 'Hủy' }).click();
    await expect(dialog(page)).toBeHidden();
    fail = false;
    await mark.click();
    await dialog(page).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toBeHidden();
    expect(posts).toHaveLength(3);
    expect(posts[2]!.key).not.toBe(posts[0]!.key);
  });

  test('n = 0: banner neutral "Đã hoàn tay mọi Đơn." đóng được, ẩn tới hết phiên (tải lại vẫn ẩn); chưa hoàn Đơn nào → "Không còn khoản tiền nào cần hoàn."', async ({
    page,
  }) => {
    const { state } = await openApi(page, { list: listOf([], 3) });
    await page.goto(base);
    await expect(bannerTitle(page)).toHaveText('Đã hoàn tay mọi Đơn.');
    await expect(banner(page)).toHaveAttribute('data-tone', 'neutral');
    await expect(orderCards(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Xuất danh sách hoàn tiền' })).toHaveCount(0);
    await banner(page).getByRole('button', { name: 'Đóng thông báo' }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.reload();
    // Vùng banner chỉ có sau khi danh sách đã tải (trước đó là khung chờ tải).
    await expect(page.locator('[data-slot="refunds-banner-region"]')).toBeAttached();
    await expect(banner(page)).toHaveCount(0);

    // Còn Đơn cần hoàn lại (vd. tiền về sau khi hoàn): banner danger luôn hiện, không đóng được.
    state.list = listOf([C]);
    await page.reload();
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 1 Đơn cần hoàn tiền');

    await page.evaluate(() => window.sessionStorage.clear());
    state.list = emptyRefundList();
    await page.reload();
    await expect(bannerTitle(page)).toHaveText('Không còn khoản tiền nào cần hoàn.');
  });

  test('Tingee hủy (Story 7.5): banner danger và neutral thêm "Tingee đã hủy Sự kiện này."; BTC hủy thì không', async ({
    page,
  }) => {
    const { state } = await openApi(page, { cancelledByPlatform: true, list: listOf([A]) });
    await page.goto(base);
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 1 Đơn cần hoàn tiền');
    await expect(banner(page)).toHaveAttribute('data-tone', 'danger');
    await expect(banner(page)).toContainText('Tingee đã hủy Sự kiện này. Tổng 300.000');

    state.list = listOf([], 1);
    await page.reload();
    await expect(bannerTitle(page)).toHaveText('Đã hoàn tay mọi Đơn.');
    await expect(banner(page)).toHaveAttribute('data-tone', 'neutral');
    await expect(banner(page)).toContainText('Tingee đã hủy Sự kiện này.');

    state.cancelledByPlatform = false;
    state.list = listOf([A]);
    await page.reload();
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 1 Đơn cần hoàn tiền');
    await expect(banner(page)).not.toContainText('Tingee');
  });

  test('Sự kiện chưa hủy: không gọi danh sách hoàn tiền, không banner', async ({ page }) => {
    const { calls } = await openApi(page, { status: 'published' });
    await page.goto(base);
    await expect(page.locator('[data-slot="overview-stats"]')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.locator('[data-slot="refund-section"]')).toHaveCount(0);
    expect(refundGets(calls)).toHaveLength(0);
  });

  test('409 REVIEW_ACTION_NOT_ALLOWED ở dòng phần 2 (mục vừa được xử lý ở Cần xử lý) → Dialog đóng, toast info, danh sách tải lại', async ({
    page,
  }) => {
    const { state, calls, posts } = await openApi(page, {
      reviewReply: () => apiError(409, 'REVIEW_ACTION_NOT_ALLOWED'),
    });
    await page.goto(base);
    await expect(orderCards(page)).toHaveCount(4);
    const before = refundGets(calls).length;
    state.list = listOf([A, B, D]);
    await orderCard(page, C.code).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await dialog(page).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByText('Khoản này vừa được xử lý hoặc không còn cần hoàn. Đã tải lại danh sách.')).toBeVisible();
    await expect.poll(() => refundGets(calls).length).toBeGreaterThan(before);
    await expect(orderCard(page, C.code)).toHaveCount(0);
    expect(posts).toEqual([{ path: `/orgs/${ORG_ID}/review-items/${ITEM_C}/refund`, key: expect.stringMatching(UUID) }]);
  });

  test('khoản cuối đã xử lý: khu danh sách mất, focus về vùng banner (không rơi về body); banner chuyển neutral', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state } = await openApi(page, { list: listOf([A]) });
    await page.goto(base);
    await expect(orderCards(page)).toHaveCount(1);
    await expect.poll(sse.count).toBeGreaterThan(0);
    await sse.open();
    await orderCard(page, A.code).getByRole('button', { name: 'Đã hoàn tay' }).click();
    state.list = listOf([], 1);
    await dialog(page).getByRole('button', { name: 'Đã hoàn tay' }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(bannerTitle(page)).toHaveText('Đã hoàn tay mọi Đơn.');
    await expect(page.locator('[data-slot="refunds-list"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="refunds-banner-region"]')).toBeFocused();
  });

  test('Tổng quan tải lỗi hay đang tải: banner và danh sách hoàn tiền vẫn hiện', async ({ page }) => {
    let releaseOverview!: () => void;
    const overviewGate = new Promise<void>((resolve) => (releaseOverview = resolve));
    await openApi(page, {}, {
      [`GET ${eventPath}/overview`]: async () => {
        await overviewGate;
        return apiError(500, 'INTERNAL_ERROR');
      },
    });
    await page.goto(base);
    // Tổng quan chưa trả lời: khung chờ tải của Tổng quan, banner hoàn tiền đã có.
    await expect(page.locator('[data-slot="event-overview-skeleton"]')).toBeVisible();
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');
    await expect(orderCards(page)).toHaveCount(4);
    releaseOverview();
    await expect(page.locator('[data-slot="event-overview-error"]')).toBeVisible({ timeout: 15_000 });
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');
    await expect(orderCards(page)).toHaveCount(4);
  });

  test('danh sách tải lỗi → banner "Chưa tải được danh sách hoàn tiền" kèm "Thử lại"; thử lại được → banner và danh sách', async ({
    page,
  }) => {
    let fail = true;
    const { calls } = await openApi(page, {}, {
      [`GET ${refundsPath}`]: () => (fail ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: listOf([A, B, C, D]) }),
    });
    await page.goto(base);
    const error = page.locator('[data-slot="refunds-error"]');
    await expect(error).toContainText('Chưa tải được danh sách hoàn tiền', { timeout: 15_000 });
    await expect(orderCards(page)).toHaveCount(0);
    fail = false;
    const before = refundGets(calls).length;
    await error.getByRole('button', { name: 'Thử lại' }).click();
    await expect.poll(() => refundGets(calls).length).toBeGreaterThan(before);
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');
    await expect(orderCards(page)).toHaveCount(4);
    await expect(error).toHaveCount(0);
  });

  test('stream Tổng quan không có (503) → danh sách polling 10 giây', async ({ page }) => {
    test.setTimeout(45_000);
    const { state, calls } = await openApi(page);
    await page.goto(base);
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');
    await expect.poll(() => calls.filter((c) => c.path === `${eventPath}/overview/live`).length).toBeGreaterThanOrEqual(1);
    const start = refundGets(calls).length;
    const startedAt = Date.now();

    state.list = listOf([B, C, D], 1);
    await page.waitForTimeout(7_000);
    // Không polling dày hơn 10 giây.
    expect(refundGets(calls).length).toBe(start);
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 3 Đơn cần hoàn tiền', { timeout: 8_000 });
    expect(refundGets(calls).length).toBe(start + 1);
    expect(Date.now() - startedAt).toBeLessThan(13_000);
  });

  test('phân trang: "Trang sau" gửi cursor và hiện trang 2 (banner giữ nguyên), "Trang trước" về trang 1; trang 2 bị hoàn hết → về trang 1 sau tín hiệu; trang 2 lỗi → "Trang đầu"', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const pages: Record<string, unknown> = {
      '': { ...listOf([A, B], 0), summary: listOf([A, B, C, D]).summary, nextCursor: 'c2' },
      c2: { ...listOf([C, D], 0), summary: listOf([A, B, C, D]).summary },
    };
    const cursors: (string | null)[] = [];
    let failPage2 = false;
    await openApi(page, {}, {
      [`GET ${refundsPath}`]: (request) => {
        const cursor = new URL(request.url()).searchParams.get('cursor');
        cursors.push(cursor);
        if (cursor === 'c3' && failPage2) return apiError(500, 'INTERNAL_ERROR');
        return { status: 200, body: pages[cursor ?? ''] };
      },
    });
    await page.goto(base);
    const pager = page.locator('[data-slot="refunds-pager"]');
    await expect(orderCards(page)).toHaveCount(2);
    await expect(pager).toContainText('Trang 1');
    await expect(pager.getByRole('button', { name: 'Trang trước' })).toHaveCount(0);

    await pager.getByRole('button', { name: 'Trang sau' }).click();
    await expect(orderCard(page, C.code)).toBeVisible();
    await expect(orderCard(page, A.code)).toHaveCount(0);
    await expect(pager).toContainText('Trang 2');
    expect(cursors.at(-1)).toBe('c2');
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 4 Đơn cần hoàn tiền');
    await expect(page.getByRole('heading', { name: 'Danh sách hoàn tiền' })).toBeFocused();

    await pager.getByRole('button', { name: 'Trang trước' }).click();
    await expect(orderCard(page, A.code)).toBeVisible();
    await expect(pager).toContainText('Trang 1');
    await expect(page.getByRole('heading', { name: 'Danh sách hoàn tiền' })).toBeFocused();

    // Trang 2 bị hoàn hết ở nơi khác: tín hiệu → trang 2 rỗng → về trang 1.
    await pager.getByRole('button', { name: 'Trang sau' }).click();
    await expect(orderCard(page, C.code)).toBeVisible();
    pages[''] = { ...listOf([A, B], 2), nextCursor: null };
    pages.c2 = { ...listOf([], 2), summary: listOf([A, B], 2).summary };
    await expect.poll(sse.count).toBeGreaterThan(0);
    await sse.open();
    await sse.message('event_orders_changed');
    await expect(orderCard(page, A.code)).toBeVisible();
    await expect(orderCards(page)).toHaveCount(2);
    await expect(page.locator('[data-slot="refunds-pager"]')).toHaveCount(0);
    await expect(bannerTitle(page)).toHaveText('Sự kiện đã hủy · 2 Đơn cần hoàn tiền');

    // Trang sau (chưa từng tải) lỗi: banner lỗi kèm "Trang đầu" (không kẹt).
    pages[''] = { ...listOf([A, B], 2), summary: listOf([A, B, C], 2).summary, nextCursor: 'c3' };
    await sse.message('event_orders_changed');
    await expect(page.locator('[data-slot="refunds-pager"]')).toBeVisible();
    failPage2 = true;
    await page.locator('[data-slot="refunds-pager"]').getByRole('button', { name: 'Trang sau' }).click();
    const error = page.locator('[data-slot="refunds-error"]');
    await expect(error).toContainText('Chưa tải được danh sách hoàn tiền', { timeout: 15_000 });
    await error.getByRole('button', { name: 'Trang đầu' }).click();
    await expect(orderCard(page, A.code)).toBeVisible();
    await expect(page.locator('[data-slot="refunds-pager"]')).toContainText('Trang 1');
  });

  test('320px và 375px: không cuộn ngang với tên, email dài; nút "Đã hoàn tay" đủ vùng chạm', async ({ page }) => {
    const long = refundOrder('TK7K2M9PAB', 'Nguyễn Thị Phương Thảo Bảo Ngọc Hoàng Yến Nhi', [orderLine(1_250_000)], {
      buyerEmail: 'nguyen.thi.phuong.thao.bao.ngoc.hoang.yen.nhi.2026@congty-rat-dai.example.vn',
    });
    await openApi(page, { list: listOf([long, B, C]) });
    await page.goto(base);
    await expect(orderCards(page)).toHaveCount(3);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(orderCards(page)).toHaveCount(3);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    for (const button of await page.locator('[data-slot="refund-mark"]').all()) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(24);
      expect(box.width).toBeGreaterThanOrEqual(24);
    }
    const exportBox = (await page.locator('[data-slot="refunds-export-csv"]').boundingBox())!;
    expect(exportBox.height).toBeGreaterThanOrEqual(24);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Xuất danh sách hoàn tiền
// ---------------------------------------------------------------------------------------------------------------

const EXPORT_URL = /\/v1\/orgs\/[^/]+\/events\/[^/]+\/refunds\/export$/;
const CSV_FILENAME = `hoan-tien-${SLUG}-20261129-1004.csv`;
const CSV_BYTES = Buffer.from(
  '﻿Tên người mua,SĐT,Email,Số tiền,Khoản,Mã Đơn,Thời gian thanh toán\r\nNguyễn Văn Minh,0912 345 678,a@vidu.vn,300000,Tiền Đơn,TK8F3Q2AXM,2026-11-12 08:12:00\r\n',
  'utf8',
);

type ExportReply = { status: number; csv?: boolean } | 'abort';

/** API giả của `GET …/refunds/export`: mỗi lần gọi lấy câu trả lời kế tiếp (hết thì 200 + CSV). Trả số lần gọi. */
async function mockExport(page: Page, replies: (() => ExportReply | Promise<ExportReply>)[] = []): Promise<{ count: number }> {
  const counter = { count: 0 };
  const cors = corsHeaders(WEB_ORIGIN);
  await page.route(EXPORT_URL, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    counter.count += 1;
    const reply = (await replies.shift()?.()) ?? { status: 200, csv: true };
    if (reply === 'abort') return route.abort('connectionreset');
    if (reply.csv) {
      return route.fulfill({
        status: reply.status,
        headers: {
          ...cors,
          'access-control-expose-headers': 'Content-Disposition',
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="${CSV_FILENAME}"`,
          'cache-control': 'no-store',
        },
        body: CSV_BYTES,
      });
    }
    const error = reply.status === 401 ? unauthenticated() : apiError(reply.status, 'INTERNAL_ERROR');
    return route.fulfill({
      status: error.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify(error.body),
    });
  });
  return counter;
}

const exportButton = (page: Page) => page.locator('[data-slot="refunds-export-csv"]');
const EXPORT_ERROR = 'Chưa xuất được danh sách hoàn tiền. Vui lòng thử lại.';

test.describe('Xuất danh sách hoàn tiền', () => {
  test('spinner chặn bấm lặp; file hoan-tien-<slug>-….csv bắt đầu bằng BOM', async ({ page }) => {
    await openApi(page);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const exports = await mockExport(page, [
      async () => {
        await gate;
        return { status: 200, csv: true };
      },
    ]);
    await page.goto(base);
    const button = exportButton(page);
    await expect(button).toHaveText('Xuất danh sách hoàn tiền');
    const download = page.waitForEvent('download');
    await button.click();
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button.locator('[data-slot="button-spinner"]')).toBeVisible();
    await button.click();
    release();
    const file = await download;
    expect(file.suggestedFilename()).toBe(CSV_FILENAME);
    const bytes = await readFile((await file.path())!);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.equals(CSV_BYTES)).toBe(true);
    await expect(button).not.toHaveAttribute('aria-busy');
    expect(exports.count).toBe(1);
  });

  test('401 → đăng nhập', async ({ page }) => {
    const { state } = await openApi(page);
    await mockExport(page, [
      () => {
        state.signedOut = true;
        return { status: 401 };
      },
    ]);
    await page.goto(base);
    await exportButton(page).click();
    await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);
  });

  test('API trả 500 hoặc kết nối đứt → toast lỗi, bấm lại được; lần sau tải được file', async ({ page }) => {
    await openApi(page);
    const exports = await mockExport(page, [() => ({ status: 500 }), () => 'abort']);
    await page.goto(base);
    const button = exportButton(page);
    await button.click();
    await expect(page.getByText(EXPORT_ERROR)).toBeVisible();
    await expect(button).not.toHaveAttribute('aria-busy');
    await button.click();
    await expect(page.getByText(EXPORT_ERROR)).toHaveCount(2);
    const download = page.waitForEvent('download');
    await button.click();
    expect((await download).suggestedFilename()).toBe(CSV_FILENAME);
    expect(exports.count).toBe(3);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: thẻ "Danh sách hoàn tiền" ở Tổng quan Sự kiện đã hủy theo "Mực & Chanh" (mục hoãn của 12.11): thẻ nền surface, bo `rounded.xl`
// (24px), hairline. Giá trị đọc từ trình duyệt.
// ---------------------------------------------------------------------------------------------------------------

const CARD_1212 = {
  light: { surface: 'rgb(255, 255, 255)', border: 'rgb(220, 221, 210)' },
  dark: { surface: 'rgb(21, 23, 15)', border: 'rgb(43, 46, 34)' },
} as const;
/** Thẻ của tab Sự kiện: nền surface, bo 24, hairline `border`. */
async function expectCard1212(card: ReturnType<Page['locator']>, scheme: keyof typeof CARD_1212) {
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS('background-color', CARD_1212[scheme].surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS(
    'box-shadow',
    new RegExp(`${CARD_1212[scheme].border.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`),
  );
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Tổng quan Sự kiện đã hủy: thẻ "Danh sách hoàn tiền" surface bo 24 hairline', async ({ page }) => {
      await openApi(page);
      await page.goto(base);
      await expect(orderCards(page)).toHaveCount(4);
      await expectCard1212(page.locator('[data-slot="refunds-list"]'), scheme);
    });
  });
}

// Story 12.14-a: dòng hoàn tiền (`refund-line`) là hàng con trong thẻ bo 24, nên bo `rounded.lg` 20 (DESIGN.md › Shapes
// "Khối lồng nhau bo nhỏ dần", quyết định sau review của spec 12.14-a), nền sunken như code.
const SUNKEN_1214A = { light: 'rgb(234, 234, 226)', dark: 'rgb(7, 8, 5)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Tổng quan Sự kiện đã hủy: mỗi dòng hoàn tiền bo 20, nền sunken', async ({ page }) => {
      await openApi(page);
      await page.goto(base);
      await expect(orderCards(page)).toHaveCount(4);
      const lines = page.locator('[data-slot="refund-line"]');
      expect(await lines.count()).toBeGreaterThan(0);
      for (const line of await lines.all()) {
        await expect(line).toHaveCSS('border-top-left-radius', '20px');
        await expect(line).toHaveCSS('border-bottom-right-radius', '20px');
        await expect(line).toHaveCSS('background-color', SUNKEN_1214A[scheme]);
      }
    });
  });
}
