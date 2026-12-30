import type { Locator, Page } from '@playwright/test';
import type { EventSaleReason } from '@tickee/contracts';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, unauthenticated, type Call, type Handler, type Reply } from './identity-mock';
import { fakeEventSource, setVisibility } from './live-mock';
import {
  emptyOverview,
  memberships,
  mockOrganizerApi,
  organization,
  ORG_ID,
  saleStatus,
  statusNotice,
} from './organizer-mock';

/*
 * Story 3.11: tab Tổng quan của Sự kiện đã rời nháp có `stat-card` doanh thu và `recent-orders-block` (5 Đơn gần đây) nằm
 * trên thẻ "Thông tin", tự cập nhật qua `useLiveResource` (SSE `…/overview/live` giả bằng `EventSource` điều khiển được,
 * hoặc 503 → polling 10 giây). Giờ luôn theo giờ Việt Nam: trình duyệt chạy múi giờ New York. Ca full-stack (stream thật,
 * IPN → tín hiệu, lọc theo Sự kiện) ở test tích hợp api `test/reporting/event-overview.test.ts`. Story 4.2-c: badge của
 * thẻ "Thông tin" lấy từ `GET …/event-sale-status`, dự phòng bằng nhãn tính ở máy khách. Story 6.2: hàng số liệu ba thẻ
 * (Doanh thu · Check-in · Cần xử lý) và khối "Vé theo Hạng vé" (bảng từ `md`, danh sách dưới `md`).
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const overviewPath = `${eventPath}/overview`;
/** "Bây giờ" của các ca cần nhãn giờ cố định: 12/11/2026 10:04 giờ Việt Nam. */
const NOW = new Date('2026-11-12T10:04:00+07:00');
/** Stream của Tổng quan; khung dashboard còn mở stream cấp BTC (Story 4.2-b), `fakeEventSource` chỉ điều khiển stream này. */
const OVERVIEW_LIVE_URL = /\/overview\/live$/;

type Status = 'draft' | 'published' | 'hidden' | 'cancelled';

const eventOf = (status: Status) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: 'giai-cau-long-ba-dinh-2026-c4d5',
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
});

type RecentOrder = {
  code: string;
  buyerName: string;
  ticketCount: number;
  totalAmount: number;
  status: string;
  createdAt: string;
  review: { type: string; receivedAmount: number | null } | null;
};

const order = (patch: Partial<RecentOrder> & Pick<RecentOrder, 'code'>): RecentOrder => ({
  buyerName: 'Nguyễn Văn Minh',
  ticketCount: 1,
  totalAmount: 300_000,
  status: 'paid',
  createdAt: '2026-11-12T08:12:00+07:00',
  review: null,
  ...patch,
});

/** 5 Đơn mọi trạng thái, mới nhất trước (như api trả). */
const ORDERS: RecentOrder[] = [
  order({ code: 'TK8F3Q2AXM', buyerName: 'Nguyễn Văn Minh', ticketCount: 2, totalAmount: 450_000 }),
  order({
    code: 'TK5R8W1CAB',
    buyerName: 'Phạm Thu Hà',
    ticketCount: 2,
    status: 'review',
    createdAt: '2026-11-12T07:58:00+07:00',
    review: { type: 'amount_mismatch', receivedAmount: 250_000 },
  }),
  order({ code: 'TK3J6N4DAB', buyerName: 'Lê Hoàng Nam', totalAmount: 150_000, status: 'pending', createdAt: '2026-11-12T07:55:00+07:00' }),
  order({
    code: 'TK9B2X7EAB',
    buyerName: 'Trần Quốc Bảo',
    status: 'review',
    createdAt: '2026-11-12T07:31:00+07:00',
    review: { type: 'orphan', receivedAmount: 300_000 },
  }),
  order({ code: 'TK1Q4Z8HAB', buyerName: 'Võ Minh Thư', totalAmount: 150_000, status: 'expired', createdAt: '2026-11-11T22:10:00+07:00' }),
];
/** Ba Hạng vé như mock `key-dashboard-event.html` (66/72 Vé đã bán), Hạng cuối hết vé. */
const TICKET_TYPES = [
  { name: 'Đơn nam', price: 150_000, capacity: 32, sold: 30, held: 0, remaining: 2 },
  { name: 'Đôi nam', price: 300_000, capacity: 24, sold: 20, held: 2, remaining: 2 },
  { name: 'Đơn nữ', price: 0, capacity: 16, sold: 16, held: 0, remaining: 0 },
];
const OVERVIEW = {
  revenue: { amount: 450_000, paidOrders: 1 },
  recentOrders: ORDERS,
  openReviewCount: 2,
  checkin: { checkedInCount: 41, validTicketCount: 66 },
  ticketTypes: TICKET_TYPES,
};

const SALE_STATUS_PATH = `/orgs/${ORG_ID}/event-sale-status`;
/** `GET …/event-sale-status` trả đúng một dòng cho Sự kiện của spec này. */
const saleReply = (reason: EventSaleReason | null, partial = false): Reply => ({
  status: 200,
  body: { events: [saleStatus(EVENT_ID, reason, partial)] },
});

type State = {
  status: Status;
  overview: unknown;
  /** Phiên hết hạn ngay ở lần tải Tổng quan kế tiếp: lần đó và mọi `GET /identity/me` sau đó trả 401. */
  expireOnOverview?: boolean;
  signedOut?: boolean;
  /** Số lần tải Tổng quan kế tiếp trả `reply` (đếm lùi). */
  fail: number;
  failReply: Reply;
  /** Trả lời của `GET /orgs/:id/event-sale-status` (Story 4.2-c); mặc định danh sách rỗng (nhãn dự phòng). */
  sale?: Reply;
};

/**
 * Owner đã đăng nhập; Sự kiện `state.status`; `GET …/overview` trả `state.overview`; SSE `…/overview/live` mặc định 503.
 * `handlers` thêm (vd. trang Cần xử lý của Story 4.3).
 */
async function openApi(
  page: Page,
  initial: Partial<State> = {},
  handlers: Record<string, Handler> = {},
): Promise<{ state: State; calls: Call[] }> {
  const state: State = { status: 'published', overview: OVERVIEW, fail: 0, failReply: apiError(500, 'INTERNAL_ERROR'), ...initial };
  await mockIdentityApi(page, { 'GET /identity/me': () => (state.signedOut ? unauthenticated() : me(CONSENTED)) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: 'CLB Cầu lông', role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state.status) }),
    [`GET ${SALE_STATUS_PATH}`]: () => state.sale ?? { status: 200, body: { events: [] } },
    [`GET ${overviewPath}`]: () => {
      if (state.expireOnOverview || state.signedOut) {
        state.signedOut = true;
        return unauthenticated();
      }
      if (state.fail > 0) {
        state.fail -= 1;
        return state.failReply;
      }
      return { status: 200, body: state.overview };
    },
    ...handlers,
  });
  return { state, calls };
}

const overviewGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === overviewPath);
const liveGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === `${overviewPath}/live`);
const statCards = (page: Page) => page.locator('[data-slot="stat-card"]');
/** `stat-card` theo nhãn (hàng số liệu có hai thẻ: "Doanh thu" và "Check-in", Story 6.2). */
const statCardOf = (page: Page, label: string) =>
  statCards(page).filter({ has: page.locator('[data-slot="stat-card-label"]', { hasText: new RegExp(`^${label}$`) }) });
const revenueCard = (page: Page) => statCardOf(page, 'Doanh thu');
const statValue = (page: Page) => revenueCard(page).locator('[data-slot="stat-card-value"]');
const statCaption = (page: Page) => revenueCard(page).locator('[data-slot="stat-card-caption"]');
const checkinCard = (page: Page) => statCardOf(page, 'Check-in');
const checkinValue = (page: Page) => checkinCard(page).locator('[data-slot="stat-card-value"]');
const checkinCaption = (page: Page) => checkinCard(page).locator('[data-slot="stat-card-caption"]');
const needsActionCard = (page: Page) => page.locator('[data-slot="needs-action-card"]');
const ticketTypesBlock = (page: Page) => page.locator('[data-slot="ticket-types-block"]');
const cards = (page: Page) => page.locator('[data-slot="recent-order-card"]');
const rows = (page: Page) => page.locator('[data-slot="recent-order-row"]');
const offlineToasts = (page: Page) => page.locator('[data-sonner-toast]', { hasText: 'Mất kết nối. Đang thử lại…' });
const updatedAt = (page: Page) => page.locator('[data-slot="overview-updated-at"]');

/** Đếm số lần toast "Mất kết nối" *xuất hiện* (mỗi phần tử toast mới một lần; toast cập nhật tại chỗ không tính). */
async function countOfflineToasts(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as unknown as { __offlineToasts: number };
    w.__offlineToasts = 0;
    const seen = new WeakSet<Element>();
    const scan = () =>
      document.querySelectorAll('[data-sonner-toast]').forEach((el) => {
        if (seen.has(el) || !el.textContent?.includes('Mất kết nối')) return;
        seen.add(el);
        w.__offlineToasts += 1;
      });
    document.addEventListener('DOMContentLoaded', () =>
      new MutationObserver(scan).observe(document.body, { childList: true, subtree: true, characterData: true }),
    );
  });
  return () => page.evaluate(() => (window as unknown as { __offlineToasts: number }).__offlineToasts);
}

test.describe('Tổng quan Sự kiện: stat-card doanh thu và Đơn gần đây', () => {
  test('dưới md: stat-card stage, danh sách thẻ (không bảng), badge, dòng loại Cần xử lý, giờ Việt Nam; hai khối nằm trên "Thông tin"', async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await openApi(page);
    await page.goto(base);

    await expect(revenueCard(page)).toBeVisible();
    await expect(page.locator('[data-slot="stat-card-label"]')).toHaveText(['Doanh thu', 'Check-in']);
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(statCaption(page)).toHaveText('Chỉ tính Đơn Đã thanh toán · 1 Đơn');

    const block = page.locator('[data-slot="recent-orders-block"]');
    await expect(block.getByRole('heading', { name: 'Đơn gần đây', level: 2 })).toBeVisible();
    await expect(cards(page)).toHaveCount(5);
    await expect(page.locator('[data-slot="recent-orders-table"]')).toBeHidden();

    const first = cards(page).nth(0);
    await expect(first).toContainText('Nguyễn Văn Minh');
    await expect(first).toContainText('TK8F3Q2AXM · 2 Vé · 08:12');
    await expect(first).toContainText('450.000đ');
    await expect(first.locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(first.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'success');

    const mismatch = cards(page).nth(1);
    await expect(mismatch.locator('[data-slot="status-badge"]')).toHaveText('Cần xử lý');
    await expect(mismatch.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
    await expect(mismatch.locator('[data-slot="review-line"]')).toHaveText('Lệch số tiền · nhận 250.000đ / Đơn 300.000đ');
    await expect(cards(page).nth(2).locator('[data-slot="status-badge"]')).toHaveText('Chờ thanh toán');
    await expect(cards(page).nth(2).locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'warning');
    await expect(cards(page).nth(3).locator('[data-slot="review-line"]')).toHaveText('Thanh toán mồ côi');
    const expired = cards(page).nth(4);
    await expect(expired.locator('[data-slot="status-badge"]')).toHaveText('Hết hạn');
    await expect(expired.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
    await expect(expired).toContainText('TK1Q4Z8HAB · 1 Vé · 11/11 · 22:10');

    // Thứ tự: hàng số liệu → Vé theo Hạng vé → Đơn gần đây → thẻ "Thông tin".
    const tops = await Promise.all(
      [
        '[data-slot="overview-stats"]',
        '[data-slot="ticket-types-block"]',
        '[data-slot="recent-orders-block"]',
        '[data-slot="event-overview"]',
      ].map(
        async (sel) => (await page.locator(sel).boundingBox())!.y,
      ),
    );
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    // Không cuộn ngang ở 375px.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('từ md: bảng Mã Đơn · Người mua · Vé · Số tiền · Trạng thái · Thời gian, không danh sách thẻ', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.clock.install({ time: NOW });
    await openApi(page);
    await page.goto(base);

    const table = page.locator('[data-slot="recent-orders-table"]');
    await expect(table).toBeVisible();
    await expect(page.locator('[data-slot="recent-orders-list"]')).toBeHidden();
    await expect(table.getByRole('columnheader')).toHaveText(['Mã Đơn', 'Người mua', 'Vé', 'Số tiền', 'Trạng thái', 'Thời gian']);
    await expect(rows(page)).toHaveCount(5);
    await expect(rows(page).nth(0).getByRole('cell')).toHaveText([
      'TK8F3Q2AXM',
      'Nguyễn Văn Minh',
      '2 Vé',
      '450.000đ',
      'Đã thanh toán',
      '08:12',
    ]);
    const reviewCell = rows(page).nth(1).getByRole('cell').nth(4);
    await expect(reviewCell.locator('[data-slot="status-badge"]')).toHaveText('Cần xử lý');
    await expect(reviewCell.locator('[data-slot="review-line"]')).toHaveText('Lệch số tiền · nhận 250.000đ / Đơn 300.000đ');
    await expect(rows(page).nth(4).getByRole('cell').nth(5)).toHaveText('11/11 · 22:10');
    // Mã Đơn font code, số tiền căn phải.
    await expect(rows(page).nth(0).getByRole('cell').nth(0)).toHaveClass(/font-mono/);
    await expect(rows(page).nth(0).getByRole('cell').nth(3)).toHaveClass(/text-right/);
  });

  test('breadcrumb chi tiết Sự kiện (Owner): "{BTC} › Sự kiện › {tên Sự kiện}"; "Sự kiện" về danh sách; Thiết lập thêm mục và tên Sự kiện thành link', async ({
    page,
  }) => {
    await openApi(page);
    await page.goto(base);
    const crumbs = page.getByRole('navigation', { name: 'Đường dẫn' });
    await expect(crumbs.getByRole('listitem')).toHaveText(['CLB Cờ Vua Quận 3', 'Sự kiện', 'Giải cầu lông Ba Đình 2026']);
    await expect(crumbs.getByRole('link')).toHaveText(['CLB Cờ Vua Quận 3', 'Sự kiện']);
    await expect(crumbs.getByRole('link', { name: 'Sự kiện', exact: true })).toHaveAttribute('href', `/btc/${ORG_ID}`);
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText('Giải cầu lông Ba Đình 2026');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Giải cầu lông Ba Đình 2026');

    await page.goto(`${base}/thiet-lap`);
    await expect(crumbs.getByRole('listitem')).toHaveText([
      'CLB Cờ Vua Quận 3',
      'Sự kiện',
      'Giải cầu lông Ba Đình 2026',
      'Thiết lập',
    ]);
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText('Thiết lập');
    await crumbs.getByRole('link', { name: 'Giải cầu lông Ba Đình 2026', exact: true }).click();
    await page.waitForURL(`**${base}`);
    await crumbs.getByRole('link', { name: 'Sự kiện', exact: true }).click();
    await page.waitForURL(`**/btc/${ORG_ID}`);
    // Trang chủ BTC: tên BTC không tự trỏ về trang đang mở.
    await expect(crumbs.getByRole('listitem')).toHaveText(['CLB Cờ Vua Quận 3', 'Sự kiện']);
    await expect(crumbs.getByRole('link')).toHaveCount(0);
  });

  test('chưa có Đơn: "0đ", "· 0 Đơn", "Chưa có Đơn nào."', async ({ page }) => {
    await openApi(page, { overview: emptyOverview() });
    await page.goto(base);
    await expect(statValue(page)).toHaveText('0đ');
    await expect(statCaption(page)).toHaveText('Chỉ tính Đơn Đã thanh toán · 0 Đơn');
    await expect(page.locator('[data-slot="recent-orders-empty"]')).toHaveText('Chưa có Đơn nào.');
    await expect(cards(page)).toHaveCount(0);
  });

  test('Sự kiện nháp: không có hai khối, không gọi Tổng quan', async ({ page }) => {
    const { calls } = await openApi(page, { status: 'draft' });
    await page.goto(base);
    await expect(page.locator('[data-slot="event-overview"]')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tiếp tục thiết lập' })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(statCards(page)).toHaveCount(0);
    await expect(page.locator('[data-slot="recent-orders-block"]')).toHaveCount(0);
    await expect(ticketTypesBlock(page)).toHaveCount(0);
    expect(overviewGets(calls)).toHaveLength(0);
    expect(liveGets(calls)).toHaveLength(0);
  });

  test('Sự kiện Ẩn hay Đã hủy vẫn có hai khối', async ({ page }) => {
    const { state } = await openApi(page, { status: 'hidden' });
    await page.goto(base);
    await expect(statValue(page)).toHaveText('450.000đ');
    state.status = 'cancelled';
    await page.reload();
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(cards(page)).toHaveCount(5);
  });
});

test.describe('Story 6.2: thẻ check-in và Vé theo Hạng vé', () => {
  const summary = (page: Page) => ticketTypesBlock(page).locator('[data-slot="ticket-types-summary"]');
  const items = (page: Page) => ticketTypesBlock(page).locator('[data-slot="ticket-type-item"]');
  const noHorizontalScroll = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  /** Khung của ba thẻ hàng số liệu, theo thứ tự Doanh thu · Check-in · Cần xử lý. */
  const statBoxes = (page: Page) =>
    Promise.all(
      [revenueCard(page), checkinCard(page), needsActionCard(page)].map(async (card) => (await card.boundingBox())!),
    );

  test('dưới md (375px, 320px): ba thẻ một cột theo thứ tự Doanh thu · Check-in · Cần xử lý; check-in 41/66 kèm thanh tiến độ; Hạng vé là danh sách hai dòng, "Hết vé"; không cuộn ngang', async ({
    page,
  }) => {
    await openApi(page);
    await page.goto(base);

    await expect(checkinValue(page)).toHaveText('41/66');
    const bar = checkinCard(page).getByRole('progressbar', { name: 'Tổng đã check-in' });
    await expect(bar).toHaveAttribute('data-tone', 'card');
    await expect(bar).toHaveAttribute('aria-valuenow', '41');
    await expect(bar).toHaveAttribute('aria-valuemax', '66');
    await expect(bar).toHaveAttribute('aria-valuetext', '41 trên 66 Vé đã check-in');
    // SSE 503 (đang polling): không có "Cập nhật liên tục".
    await expect(checkinCaption(page)).toHaveCount(0);

    const block = ticketTypesBlock(page);
    await expect(block.getByRole('heading', { name: 'Vé theo Hạng vé', level: 2 })).toBeVisible();
    await expect(summary(page)).toHaveText('66/72 Vé đã bán');
    await expect(block.locator('[data-slot="ticket-types-table"]')).toBeHidden();
    await expect(items(page)).toHaveCount(3);
    await expect(items(page).locator('[data-slot="ticket-type-name"]')).toHaveText([
      'Đơn nam · 150.000đ',
      'Đôi nam · 300.000đ',
      'Đơn nữ · Miễn phí',
    ]);
    await expect(items(page).locator('[data-slot="ticket-type-stock"]')).toHaveText([
      'Đã bán 30 · Đang giữ 0 · Còn 2 / 32',
      'Đã bán 20 · Đang giữ 2 · Còn 2 / 24',
      'Đã bán 16 · Đang giữ 0 · Còn 0 / 16 · Hết vé',
    ]);

    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 667 });
      await expect(items(page), String(width)).toHaveCount(3);
      await expect(block.locator('[data-slot="ticket-types-list"]')).toBeVisible();
      const boxes = await statBoxes(page);
      // Một cột: cùng mép trái, xếp từ trên xuống theo thứ tự.
      expect(new Set(boxes.map((b) => Math.round(b.x))).size, String(width)).toBe(1);
      expect(boxes[0]!.y + boxes[0]!.height).toBeLessThanOrEqual(boxes[1]!.y);
      expect(boxes[1]!.y + boxes[1]!.height).toBeLessThanOrEqual(boxes[2]!.y);
      expect(await noHorizontalScroll(page), String(width)).toBe(true);
    }
  });

  test('1024px: ba thẻ cùng một hàng; bảng Hạng vé · Đã bán · Đang giữ chỗ · Còn lại (số căn phải, "Hết vé"), không danh sách; khối nằm giữa hàng số liệu và Đơn gần đây', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await openApi(page);
    await page.goto(base);

    const table = ticketTypesBlock(page).locator('[data-slot="ticket-types-table"]');
    await expect(table).toBeVisible();
    await expect(ticketTypesBlock(page).locator('[data-slot="ticket-types-list"]')).toBeHidden();
    await expect(summary(page)).toHaveText('66/72 Vé đã bán');
    await expect(table.getByRole('columnheader')).toHaveText(['Hạng vé', 'Đã bán', 'Đang giữ chỗ', 'Còn lại']);
    const rows = table.locator('[data-slot="ticket-type-row"]');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0).getByRole('cell')).toHaveText(['Đơn nam 150.000đ', '30', '0', '2 / 32']);
    await expect(rows.nth(1).getByRole('cell')).toHaveText(['Đôi nam 300.000đ', '20', '2', '2 / 24']);
    await expect(rows.nth(2).getByRole('cell')).toHaveText(['Đơn nữ Miễn phí', '16', '0', '0 / 16 · Hết vé']);
    for (const column of [1, 2, 3]) {
      await expect(rows.nth(0).getByRole('cell').nth(column)).toHaveClass(/text-right/);
      await expect(rows.nth(0).getByRole('cell').nth(column)).toHaveClass(/tabular-nums/);
    }

    // Ba thẻ một hàng, theo thứ tự trái sang phải.
    const boxes = await statBoxes(page);
    expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
    expect(boxes[0]!.x + boxes[0]!.width).toBeLessThanOrEqual(boxes[1]!.x);
    expect(boxes[1]!.x + boxes[1]!.width).toBeLessThanOrEqual(boxes[2]!.x);
    await expect(checkinValue(page)).toHaveText('41/66');

    const stats = (await page.locator('[data-slot="overview-stats"]').boundingBox())!;
    const block = (await ticketTypesBlock(page).boundingBox())!;
    const orders = (await page.locator('[data-slot="recent-orders-block"]').boundingBox())!;
    expect(stats.y + stats.height).toBeLessThanOrEqual(block.y);
    expect(block.y + block.height).toBeLessThanOrEqual(orders.y);
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test('Sự kiện chưa có Hạng vé, Vé nào: không có khối Hạng vé; thẻ check-in 0/0, thanh rỗng', async ({ page }) => {
    await openApi(page, { overview: emptyOverview() });
    await page.goto(base);
    await expect(statValue(page)).toHaveText('0đ');
    await expect(checkinValue(page)).toHaveText('0/0');
    await expect(checkinCard(page).getByRole('progressbar')).toHaveAttribute('aria-valuemax', '0');
    await expect(ticketTypesBlock(page)).toHaveCount(0);
  });

  test('stream Tổng quan: "Cập nhật liên tục" khi SSE nối; event_checkins_changed → thẻ check-in đổi số; event_orders_changed (Vé mới) → N và bảng Hạng vé đổi; không tải lại trang', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state } = await openApi(page);
    await page.goto(base);
    await expect(checkinValue(page)).toHaveText('41/66');
    await expect(checkinCaption(page)).toHaveCount(0);
    await expect.poll(sse.count).toBe(1);
    await sse.open();
    await expect(checkinCaption(page)).toHaveText('Cập nhật liên tục');
    await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));

    // Quét xanh một Vé ở máy khác.
    state.overview = { ...OVERVIEW, checkin: { checkedInCount: 42, validTicketCount: 66 } };
    await sse.message('event_checkins_changed');
    await expect(checkinValue(page)).toHaveText('42/66', { timeout: 2_500 });
    await expect(checkinCard(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');

    // Đơn mới chuyển Đã thanh toán: 2 Vé "Đơn nam" mới, hạng hết vé.
    state.overview = {
      ...OVERVIEW,
      checkin: { checkedInCount: 42, validTicketCount: 68 },
      ticketTypes: [{ ...TICKET_TYPES[0]!, sold: 32, remaining: 0 }, ...TICKET_TYPES.slice(1)],
    };
    await sse.message('event_orders_changed');
    await expect(checkinValue(page)).toHaveText('42/68', { timeout: 2_500 });
    await expect(summary(page)).toHaveText('68/72 Vé đã bán');
    await expect(items(page).nth(0).locator('[data-slot="ticket-type-stock"]')).toHaveText(
      'Đã bán 32 · Đang giữ 0 · Còn 0 / 32 · Hết vé',
    );
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
    expect(await sse.count()).toBe(1);
  });
});

test.describe('Tổng quan tự cập nhật', () => {
  test('tín hiệu SSE → tải lại: Đơn 0đ mới lên đầu, "· n Đơn" tăng; IPN trả Đơn → badge và doanh thu đổi, không tải lại trang', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state, calls } = await openApi(page);
    await page.goto(base);
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect.poll(sse.count).toBe(1);
    const info = await sse.info();
    expect(info.withCredentials).toBe(true);
    expect(info.url).toMatch(new RegExp(`/v1/orgs/${ORG_ID}/events/${EVENT_ID}/overview/live$`));

    const beforeOpen = overviewGets(calls).length;
    await sse.open();
    await expect.poll(() => overviewGets(calls).length).toBe(beforeOpen + 1);

    // Người mua đăng ký Sự kiện miễn phí: Đơn 0đ đã thanh toán hiện đầu khối.
    const fresh = order({ code: 'TK7M2P9XAB', buyerName: 'Đỗ Thị Lan', ticketCount: 2, totalAmount: 0 });
    state.overview = {
      ...OVERVIEW,
      revenue: { amount: 450_000, paidOrders: 2 },
      recentOrders: [fresh, ...ORDERS.slice(0, 4)],
    };
    await sse.message('event_orders_changed');
    await expect(cards(page).nth(0)).toContainText('Đỗ Thị Lan', { timeout: 2_500 });
    await expect(cards(page).nth(0).locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(statCaption(page)).toHaveText('Chỉ tính Đơn Đã thanh toán · 2 Đơn');
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(cards(page)).toHaveCount(5);

    // IPN trả Đơn đang chờ (Lê Hoàng Nam, 150.000đ).
    const paid = [fresh, ...ORDERS.slice(0, 4)].map((o) => (o.code === 'TK3J6N4DAB' ? { ...o, status: 'paid' } : o));
    state.overview = { ...OVERVIEW, revenue: { amount: 600_000, paidOrders: 3 }, recentOrders: paid };
    await sse.message('event_orders_changed');
    await expect(statValue(page)).toHaveText('600.000đ', { timeout: 2_500 });
    await expect(cards(page).nth(3).locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    expect(await sse.count()).toBe(1);
  });

  test('không có SSE (503) → polling 10 giây', async ({ page }) => {
    test.setTimeout(45_000);
    const { state, calls } = await openApi(page);
    await page.goto(base);
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect.poll(() => liveGets(calls).length).toBeGreaterThanOrEqual(1);
    const start = overviewGets(calls).length;
    const startedAt = Date.now();

    state.overview = { ...OVERVIEW, revenue: { amount: 750_000, paidOrders: 2 } };
    await page.waitForTimeout(7_000);
    // Không polling dày hơn 10 giây (vd. 2 giây của màn chờ thanh toán).
    expect(overviewGets(calls).length).toBe(start);
    await expect(statValue(page)).toHaveText('750.000đ', { timeout: 8_000 });
    expect(overviewGets(calls).length).toBe(start + 1);
    expect(Date.now() - startedAt).toBeLessThan(13_000);
  });

  test('mất mạng: một toast mỗi lần mất mạng, số liệu cũ + "Cập nhật lúc HH:MM"; có mạng lại → tải lại, ẩn nhãn', async ({
    page,
  }) => {
    const toastsShown = await countOfflineToasts(page);
    await page.clock.install({ time: NOW });
    const { state, calls } = await openApi(page);
    await page.goto(base);
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(updatedAt(page)).toHaveCount(0);

    await page.context().setOffline(true);
    await expect(offlineToasts(page)).toHaveCount(1);
    await expect(updatedAt(page)).toHaveText('Cập nhật lúc 10:04');
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(cards(page)).toHaveCount(5);

    // Lần tải lại khi vẫn mất mạng (tab hiện lại) lỗi mạng: không thêm toast, số liệu giữ nguyên.
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await page.waitForTimeout(800);
    expect(await toastsShown()).toBe(1);
    await expect(updatedAt(page)).toHaveText('Cập nhật lúc 10:04');
    await expect(statValue(page)).toHaveText('450.000đ');
    const beforeOnline = overviewGets(calls).length;

    state.overview = { ...OVERVIEW, revenue: { amount: 900_000, paidOrders: 2 } };
    // Toast vẫn đang hiện ngay trước khi có mạng lại (chưa tới hạn tự đóng 4 giây của sonner).
    await expect(offlineToasts(page)).toHaveCount(1);
    await page.context().setOffline(false);
    await expect(statValue(page)).toHaveText('900.000đ', { timeout: 5_000 });
    await expect(updatedAt(page)).toHaveCount(0);
    // Gỡ ngay khi có mạng lại, không chờ sonner tự đóng.
    await expect(offlineToasts(page)).toHaveCount(0, { timeout: 500 });
    expect(await toastsShown()).toBe(1);
    expect(overviewGets(calls).length).toBeGreaterThan(beforeOnline);

    // Lần mất mạng sau: lại đúng một toast.
    await page.context().setOffline(true);
    await expect(offlineToasts(page)).toHaveCount(1);
    expect(await toastsShown()).toBe(2);
    await page.context().setOffline(false);
  });

  test('đã có số liệu mà lần tải lại lỗi 5xx → giữ số liệu cũ + "Cập nhật lúc HH:MM", không toast; tải lại được → ẩn nhãn', async ({
    page,
  }) => {
    const toastsShown = await countOfflineToasts(page);
    await page.clock.install({ time: NOW });
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state } = await openApi(page);
    await page.goto(base);
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect.poll(sse.count).toBe(1);
    await sse.open();
    await expect(updatedAt(page)).toHaveCount(0);
    await expect(checkinCaption(page)).toHaveText('Cập nhật liên tục');

    // Mọi lần tải lại kế tiếp trả 500 (kể cả 2 lần thử lại).
    state.fail = 10;
    state.overview = { ...OVERVIEW, revenue: { amount: 900_000, paidOrders: 2 } };
    await sse.message('event_orders_changed');
    await expect(updatedAt(page)).toHaveText('Cập nhật lúc 10:04', { timeout: 10_000 });
    await expect(statValue(page)).toHaveText('450.000đ');
    // Số liệu có thể đã cũ: thẻ check-in không còn "Cập nhật liên tục" (nhãn ở đầu khối đã báo).
    await expect(checkinCaption(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(5);
    await expect(page.locator('[data-slot="event-overview-error"]')).toHaveCount(0);
    expect(await toastsShown()).toBe(0);

    state.fail = 0;
    await sse.message('event_orders_changed');
    await expect(statValue(page)).toHaveText('900.000đ', { timeout: 5_000 });
    await expect(updatedAt(page)).toHaveCount(0);
    await expect(checkinCaption(page)).toHaveText('Cập nhật liên tục');
    expect(await toastsShown()).toBe(0);
  });

  test('tải lần đầu lỗi → báo lỗi trong khối kèm "Thử lại"; Thử lại được → hai khối', async ({ page }) => {
    // Lỗi 5xx được thử lại 2 lần trước khi báo lỗi.
    const { state } = await openApi(page, { fail: 3 });
    await page.goto(base);
    const error = page.locator('[data-slot="event-overview-error"]');
    await expect(error).toContainText('Chưa tải được số liệu Sự kiện', { timeout: 15_000 });
    await expect(statCards(page)).toHaveCount(0);
    // Thẻ "Thông tin" vẫn hiện.
    await expect(page.locator('[data-slot="event-overview"]')).toBeVisible();

    expect(state.fail).toBe(0);
    await error.getByRole('button', { name: 'Thử lại' }).click();
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(error).toHaveCount(0);
  });

  test('401 khi tải Tổng quan → sang đăng nhập, quay lại đúng trang này', async ({ page }) => {
    await openApi(page, { expireOnOverview: true });
    await page.goto(base);
    await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);
  });
});

test.describe('needs-action-card (Story 4.3)', () => {
  const card = (page: Page) => page.locator('[data-slot="needs-action-card"]');

  test('có mục: "2 mục Cần xử lý" + "Mở tab Đơn, lọc Cần xử lý" → tab Đơn mở với chip "Cần xử lý" bật, URL trangThai=can-xu-ly, không tải lại trang (Story 6.1)', async ({
    page,
  }) => {
    const { calls } = await openApi(page);
    await page.goto(base);
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole('heading', { name: 'Cần xử lý' })).toBeVisible();
    await expect(card(page).locator('[data-slot="needs-action-value"]')).toHaveText('2 mục Cần xử lý');
    // Card nằm cạnh stat-card doanh thu, trên khối Đơn gần đây.
    const cardBox = (await card(page).boundingBox())!;
    const ordersBox = (await page.locator('[data-slot="recent-orders-block"]').boundingBox())!;
    expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(ordersBox.y);

    const link = card(page).getByRole('link', { name: 'Mở tab Đơn, lọc Cần xử lý' });
    await expect(link).toHaveAttribute('href', `${base}?tab=don&trangThai=can-xu-ly`);
    await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));
    await link.click();
    await page.waitForURL(`**${base}?tab=don&trangThai=can-xu-ly`);
    await expect(page.getByRole('tab', { name: 'Đơn' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Cần xử lý', pressed: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tất cả', pressed: false })).toBeVisible();
    await expect
      .poll(() => calls.filter((c) => c.method === 'GET' && c.path === `${eventPath}/orders`).length)
      .toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
  });

  test('"Xem tất cả Đơn" của Đơn gần đây → tab Đơn (chip "Tất cả"), không tải lại trang (Story 6.1)', async ({ page }) => {
    await openApi(page);
    await page.goto(base);
    const link = page.locator('[data-slot="recent-orders-block"]').getByRole('link', { name: 'Xem tất cả Đơn' });
    await expect(link).toHaveAttribute('href', `${base}?tab=don`);
    await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));
    await link.click();
    await page.waitForURL(`**${base}?tab=don`);
    await expect(page.getByRole('tab', { name: 'Đơn' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'Tất cả', pressed: true })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
    // Bấm lại tab Tổng quan: về URL gốc, vẫn không tải lại trang.
    await page.getByRole('tab', { name: 'Tổng quan' }).click();
    await page.waitForURL(`**${base}`);
    await expect(statValue(page)).toHaveText('450.000đ');
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
  });

  test('0 mục: "Không có gì cần xử lý.", không có liên kết', async ({ page }) => {
    await openApi(page, { overview: { ...OVERVIEW, openReviewCount: 0 } });
    await page.goto(base);
    await expect(card(page).locator('[data-slot="needs-action-value"]')).toHaveText('Không có gì cần xử lý.');
    await expect(card(page).getByRole('link')).toHaveCount(0);
  });

  test('stream Tổng quan báo org_review_items_changed → card tải lại số mục, không tải lại trang', async ({ page }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state } = await openApi(page, { overview: { ...OVERVIEW, openReviewCount: 0 } });
    await page.goto(base);
    await expect(card(page).locator('[data-slot="needs-action-value"]')).toHaveText('Không có gì cần xử lý.');
    await expect.poll(sse.count).toBe(1);
    await sse.open();
    await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));

    state.overview = { ...OVERVIEW, openReviewCount: 3 };
    await sse.message('org_review_items_changed');
    await expect(card(page).locator('[data-slot="needs-action-value"]')).toHaveText('3 mục Cần xử lý', {
      timeout: 2_500,
    });
    await expect(card(page).getByRole('link', { name: 'Mở tab Đơn, lọc Cần xử lý' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
  });
});

test.describe('Badge trạng thái bán của thẻ "Thông tin" (Story 4.2-c)', () => {
  const badge = (page: Page) => page.locator('[data-slot="event-overview"] [data-slot="status-badge"]');
  const saleGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === SALE_STATUS_PATH);

  test('lấy từ api: "Tạm ngừng bán" khi BTC bị ngắt, "Tạm ngừng bán một phần" khi còn Hạng vé 0đ, Bị khóa, Đã kết thúc theo máy chủ', async ({
    page,
  }) => {
    const { state } = await openApi(page, { sale: saleReply('paused') });
    await page.goto(base);
    await expect(badge(page)).toHaveText('Tạm ngừng bán');
    await expect(badge(page)).toHaveAttribute('data-tone', 'warning');

    const cases: [Reply, string, string][] = [
      [saleReply('paused', true), 'Tạm ngừng bán một phần', 'warning'],
      [saleReply('locked'), 'Bị khóa', 'danger'],
      // `effectiveEndAt` của Sự kiện còn ở 2099 theo máy khách; máy chủ báo đã kết thúc.
      [saleReply('ended'), 'Đã kết thúc', 'neutral'],
      [saleReply(null), 'Đang mở bán', 'success'],
    ];
    for (const [reply, label, tone] of cases) {
      state.sale = reply;
      await page.reload();
      await expect(badge(page), label).toHaveText(label);
      await expect(badge(page), label).toHaveAttribute('data-tone', tone);
    }
  });

  test('api trạng thái bán lỗi → nhãn tính như cũ, không báo lỗi; Sự kiện không có trong danh sách cũng vậy', async ({
    page,
  }) => {
    const { state, calls } = await openApi(page, { sale: apiError(500, 'INTERNAL_ERROR') });
    await page.goto(base);
    await expect.poll(() => saleGets(calls).length).toBeGreaterThanOrEqual(1);
    await expect(badge(page)).toHaveText('Đang mở bán');
    await expect(badge(page)).toHaveAttribute('data-tone', 'success');
    await expect(statValue(page)).toHaveText('450.000đ');
    await expect(page.locator('main [data-slot="status-banner"]')).toHaveCount(0);

    state.status = 'hidden';
    state.sale = { status: 200, body: { events: [] } };
    await page.reload();
    await expect.poll(() => saleGets(calls).length).toBeGreaterThanOrEqual(2);
    await expect(badge(page)).toHaveText('Ẩn');
  });

  test('Sự kiện nháp: "Nháp", không gọi api trạng thái bán', async ({ page }) => {
    const { calls } = await openApi(page, { status: 'draft', sale: saleReply('paused') });
    // Mọi lời gọi trạng thái bán làm test đỏ ngay khi nó xảy ra, không cần chờ một khoảng thời gian.
    let called = false;
    await page.route(
      (url) => url.pathname.endsWith('/event-sale-status'),
      (route) => {
        called = true;
        return route.abort('failed');
      },
    );
    await page.goto(base);
    await expect(badge(page)).toHaveText('Nháp');
    await expect(page.getByRole('link', { name: 'Tiếp tục thiết lập' })).toBeVisible();
    expect(called).toBe(false);
    expect(saleGets(calls)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.9: Tổng quan Sự kiện theo "Mực & Chanh". Hàng KPI hai cột từ `md`, ba từ `lg`, khoảng 14; ô Doanh thu là
// `stat-card-revenue` (khối mực duy nhất trong `<main>`), thẻ check-in là `stat-card` sáng với `progress-bar` tone `card`,
// `needs-action-card` khung `stat-card` với câu `h2` 28px đậm; số một dòng, cỡ co theo bề rộng thẻ
// (`clamp(28px, k·cqi, cỡ token)`, Quyết định 2–3); bảng Hạng vé theo `data-table` (tiêu đề `caption-strong`, ô `body-sm`,
// tên đậm, giá `caption` muted, thanh mini 48×6 cạnh số Đã bán, thẳng cột); `review-line` `caption` `warning`; tab
// Check-in; khung Sự kiện (tab gạch chân, thông báo khóa, banner hoàn tiền, hộp thoại Hủy). Giá trị đọc từ trình duyệt,
// đối chiếu frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const PALETTE = {
  light: {
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brandText: 'rgb(74, 102, 0)',
    warning: 'rgb(145, 90, 0)',
    danger: 'rgb(194, 31, 58)',
    /** Phần đầy của `progress-bar` tone `card`: sáng mực, tối `brand-dark`. */
    fill: 'rgb(17, 18, 9)',
    /** Vạch 4px của tab đang chọn (Story 12.3): sáng `ink`, tối `ink-accent-dark`. */
    indicator: 'rgb(17, 18, 9)',
    /** Ô Doanh thu (`ink-block`): sáng viền 1px trong suốt (chữ thẳng hàng thẻ sáng); tối viền 1px `ink-border`. */
    inkBorderWidth: '1px',
    inkBorderColor: 'rgba(0, 0, 0, 0)',
  },
  dark: {
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brandText: 'rgb(210, 255, 63)',
    warning: 'rgb(245, 196, 81)',
    danger: 'rgb(255, 107, 129)',
    fill: 'rgb(210, 255, 63)',
    indicator: 'rgb(210, 255, 63)',
    inkBorderWidth: '1px',
    inkBorderColor: 'rgb(43, 46, 34)',
  },
} as const;
type Palette = (typeof PALETTE)[keyof typeof PALETTE];
const INK_MUTED = 'rgb(166, 170, 151)';
/** `scrim` #0B0C0899. */
const SCRIM = 'rgba(11, 12, 8, 0.6)';
const KPI_GAP = 14;
const DESKTOP = { width: 1280, height: 900 };
const TABLET = { width: 900, height: 900 };
const PHONE = { width: 390, height: 844 };
/** Cỡ số co theo thẻ (`globals.css` › `figure-fit`, `figure-lg-fit`): `clamp(28px, k·cqi, cỡ token)`. */
const FIGURE_FIT = { k: 26, max: 36 };
const FIGURE_LG_FIT = { k: 13.5, max: 44 };

const box = async (locator: Locator) => (await locator.boundingBox())!;
const fillOf = (bar: Locator) => bar.locator('[data-slot="progress-bar-fill"]');
/**
 * Số của thẻ (`value`, con trực tiếp của khung thẻ): cỡ đúng `clamp(28px, k% bề rộng nội dung thẻ, max)`; một dòng (cao
 * dưới 1.5 lần cỡ chữ); chữ (đo bằng `Range`) nằm trong viền thẻ, và trong vùng nội dung khi chưa chạm sàn 28px. Trả cỡ
 * chữ.
 */
async function expectFitFigure(value: Locator, fit: { k: number; max: number }, note = '') {
  const m = await value.evaluate((el) => {
    const host = el.parentElement!;
    const cs = getComputedStyle(host);
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    return {
      size: parseFloat(getComputedStyle(el).fontSize),
      height: el.getBoundingClientRect().height,
      whiteSpace: getComputedStyle(el).whiteSpace,
      content: host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      text: { left: text.left, right: text.right },
      frame: { left: frame.left, right: frame.right },
      innerRight: frame.left + host.clientLeft + host.clientWidth - parseFloat(cs.paddingRight),
    };
  });
  const expected = Math.min(fit.max, Math.max(28, (fit.k * m.content) / 100));
  expect(m.size, `${note} cỡ (nội dung thẻ ${m.content}px)`).toBeCloseTo(expected, 0);
  expect(m.whiteSpace, note).toBe('nowrap');
  expect(m.height, `${note} một dòng`).toBeLessThan(m.size * 1.5);
  expect(m.text.left, `${note} mép trái`).toBeGreaterThanOrEqual(m.frame.left - 0.5);
  expect(m.text.right, `${note} mép phải trong viền`).toBeLessThanOrEqual(m.frame.right + 0.5);
  if (m.size > 28.5) expect(m.text.right, `${note} trong vùng nội dung`).toBeLessThanOrEqual(m.innerRight + 0.5);
  return m.size;
}
/** Khung `stat-card` sáng: nền `surface`, viền 1px `border`, bo 24, padding 20, cao ≥ 150; nhãn `body-sm` muted. */
async function expectLightFrame(card: Locator, palette: Palette) {
  await expect(card).not.toHaveAttribute('data-surface', 'ink');
  await expect(card).toHaveCSS('background-color', palette.surface);
  await expect(card).toHaveCSS('border-top-width', '1px');
  await expect(card).toHaveCSS('border-top-color', palette.border);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('padding-top', '20px');
  await expect(card).toHaveCSS('padding-left', '20px');
  expect((await box(card)).height).toBeGreaterThanOrEqual(150);
  const label = card.locator('> p, > h2').first();
  await expect(label).toHaveCSS('font-size', '14px');
  await expect(label).toHaveCSS('color', palette.muted);
}
/** `progress-bar` tone `card`: rãnh `sunken`, phần đầy mực (tối: `brand-dark`). */
async function expectCardBar(bar: Locator, palette: Palette) {
  await expect(bar).toHaveAttribute('data-tone', 'card');
  await expect(bar).toHaveCSS('background-color', palette.sunken);
  await expect(fillOf(bar)).toHaveCSS('background-color', palette.fill);
}
/** Mỗi từ của câu nằm trọn trên một dòng: câu chỉ xuống dòng ở dấu cách. Trả số dòng. */
const wordsUnbroken = (locator: Locator) =>
  locator.evaluate((el) => {
    const node = el.firstChild!;
    const text = node.textContent!;
    const tops = new Set<number>();
    let unbroken = true;
    let start = 0;
    for (const word of text.split(' ')) {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + word.length);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
      if (new Set(rects.map((rect) => Math.round(rect.top))).size !== 1) unbroken = false;
      tops.add(Math.round(rects[0]!.top));
      start += word.length + 1;
    }
    return { unbroken, lines: tops.size };
  });

/** Thêm một Hạng vé sức chứa 0 (Vé mời chưa phát) để kiểm thanh mini rỗng. */
const OVERVIEW_WITH_EMPTY_TIER = {
  ...OVERVIEW,
  ticketTypes: [...TICKET_TYPES, { name: 'Vé mời', price: 0, capacity: 0, sold: 0, held: 0, remaining: 0 }],
};
/** Số Đã bán khác số chữ số (1, 4, 5 chữ số) để kiểm thanh mini thẳng cột. */
const SOLD_DIGIT_TIERS = [
  { name: 'Vé thường', price: 100_000, capacity: 10, sold: 5, held: 0, remaining: 5 },
  { name: 'Vé VIP', price: 300_000, capacity: 2_000, sold: 1_234, held: 0, remaining: 766 },
  { name: 'Vé mời', price: 0, capacity: 20_000, sold: 12_345, held: 0, remaining: 7_655 },
];
const CHECKIN_TIERS = [
  { ticketTypeId: '019a3b2c-0d01-7abc-8def-000000000001', name: 'Vé thường', checkedInCount: 30, validTicketCount: 50 },
  { ticketTypeId: '019a3b2c-0d01-7abc-8def-000000000002', name: 'Vé VIP', checkedInCount: 11, validTicketCount: 16 },
];
const CHECKIN_EVENT = {
  eventId: EVENT_ID,
  eventName: 'Giải cầu lông Ba Đình 2026',
  checkedInCount: 41,
  validTicketCount: 66,
  ticketTypes: CHECKIN_TIERS,
};
/** `RefundList` của Sự kiện đã hủy (Story 7.2): `orders` Đơn còn cần hoàn, `refundedOrders` Đơn đã hoàn tay. */
const refundListOf = (orders: number, refundedOrders: number) => ({
  summary: { orders, amount: orders * 300_000, refundedOrders },
  orders: Array.from({ length: orders }, (_, i) => ({
    code: `TK8F3Q2AX${i}`,
    buyerName: 'Nguyễn Văn Minh',
    buyerPhone: '+84912345678',
    buyerEmail: `tk${i}@vidu.vn`,
    status: 'cancelled',
    cancelReason: 'event_cancelled',
    lines: [{ kind: 'order', amount: 300_000, at: '2026-11-12T08:12:00+07:00' }],
  })),
  nextCursor: null,
});

for (const scheme of ['light', 'dark'] as const) {
  const palette = PALETTE[scheme];

  test.describe(`Story 12.9 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('KPI: ô Doanh thu là khối mực duy nhất trong <main> (bo 24, số chanh co theo thẻ); thẻ check-in sáng với thanh card ngay dưới số; Cần xử lý khung stat-card, câu h2 28px kèm text-link ở chân', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page);
      await page.goto(base);
      await expect(statValue(page)).toHaveText('450.000đ');
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(1);

      const revenue = revenueCard(page);
      await expect(revenue).toHaveAttribute('data-surface', 'ink');
      await expect(revenue).toHaveCSS('background-color', palette.ink);
      await expect(revenue).toHaveCSS('border-top-width', palette.inkBorderWidth);
      await expect(revenue).toHaveCSS('border-top-color', palette.inkBorderColor);
      await expect(revenue).toHaveCSS('border-top-left-radius', '24px');
      await expect(revenue).toHaveCSS('padding-top', '20px');
      expect((await box(revenue)).height).toBeGreaterThanOrEqual(150);
      await expectFitFigure(statValue(page), FIGURE_LG_FIT, 'Doanh thu');
      await expect(statValue(page)).toHaveCSS('color', palette.inkAccent);
      await expect(statValue(page)).toHaveCSS('font-weight', '800');
      await expect(revenue.locator('[data-slot="stat-card-label"]')).toHaveCSS('color', INK_MUTED);
      await expect(revenue.locator('[data-slot="stat-card-label"]')).toHaveCSS('font-size', '14px');
      await expect(statCaption(page)).toHaveCSS('color', INK_MUTED);
      await expect(statCaption(page)).toHaveCSS('font-size', '12px');

      const checkin = checkinCard(page);
      await expectLightFrame(checkin, palette);
      await expect(checkinValue(page)).toHaveText('41/66');
      await expectFitFigure(checkinValue(page), FIGURE_FIT, 'Check-in');
      await expect(checkinValue(page)).toHaveCSS('color', palette.text);
      const numeric = await checkinValue(page).evaluate((el) => getComputedStyle(el).fontVariantNumeric);
      expect(numeric).toContain('tabular-nums');
      expect(numeric).toContain('lining-nums');
      const totalBar = checkin.getByRole('progressbar', { name: 'Tổng đã check-in' });
      await expectCardBar(totalBar, palette);
      // SSE 503 (polling): thẻ check-in chưa có dòng phụ; thanh vẫn ngay dưới số (cách `gap-1` 4), không dồn xuống đáy.
      await expect(checkinCaption(page)).toHaveCount(0);
      const valueBox = await box(checkinValue(page));
      const meterBox = await box(checkin.locator('[data-slot="stat-card-meter"]'));
      expect(meterBox.y - (valueBox.y + valueBox.height)).toBeCloseTo(4, 0);
      // Dòng phụ ô Doanh thu ở chân thẻ: viền 1px (sáng trong suốt) + padding 20.
      const revenueBox = await box(revenue);
      const captionBox = await box(statCaption(page));
      expect(revenueBox.y + revenueBox.height - (captionBox.y + captionBox.height)).toBeCloseTo(1 + 20, 0);

      const needs = needsActionCard(page);
      await expectLightFrame(needs, palette);
      const needsValue = needs.locator('[data-slot="needs-action-value"]');
      await expect(needsValue).toHaveText('2 mục Cần xử lý');
      await expect(needsValue).toHaveCSS('font-size', '28px');
      await expect(needsValue).toHaveCSS('font-weight', '700');
      await expect(needsValue).toHaveCSS('color', palette.text);
      expect(await needsValue.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('Bricolage Grotesque');
      const link = needs.getByRole('link', { name: 'Mở tab Đơn, lọc Cần xử lý' });
      await expect(link).toHaveCSS('color', palette.brandText);
      await expect(link).toHaveCSS('text-decoration-line', 'underline');
      await expect(link).toHaveCSS('font-size', '14px');
      // Link ở chân thẻ: cách mép dưới đúng viền 1px + padding 20.
      const card = await box(needs);
      const linkBox = await box(link);
      expect(card.y + card.height - (linkBox.y + linkBox.height)).toBeCloseTo(1 + 20, 0);
    });

    test('thẻ check-in khi stream nối: thanh không đổi chỗ; "Cập nhật liên tục" dồn chân thẻ, thẳng dòng phụ ô Doanh thu', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
      await openApi(page);
      await page.goto(base);
      await expect(checkinValue(page)).toHaveText('41/66');
      await expect(checkinCaption(page)).toHaveCount(0);
      const meter = checkinCard(page).locator('[data-slot="stat-card-meter"]');
      const before = await box(meter);

      await expect.poll(sse.count).toBe(1);
      await sse.open();
      await expect(checkinCaption(page)).toHaveText('Cập nhật liên tục');
      const after = await box(meter);
      expect(after.y).toBeCloseTo(before.y, 0);
      const card = await box(checkinCard(page));
      const caption = await box(checkinCaption(page));
      expect(card.y + card.height - (caption.y + caption.height)).toBeCloseTo(1 + 20, 0);
      const revenueCaption = await box(statCaption(page));
      expect(caption.y + caption.height).toBeCloseTo(revenueCaption.y + revenueCaption.height, 0);
    });

    test('câu của Cần xử lý (h2) chỉ xuống dòng ở dấu cách ở 1024–1280, có mục và 0 mục; số trên thẻ không gãy', async ({
      page,
    }) => {
      const { state } = await openApi(page);
      for (const count of [2, 0]) {
        state.overview = { ...OVERVIEW, openReviewCount: count };
        for (const width of [1024, 1100, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(base);
          const value = needsActionCard(page).locator('[data-slot="needs-action-value"]');
          await expect(value).toHaveText(count > 0 ? '2 mục Cần xử lý' : 'Không có gì cần xử lý.');
          await expect(value).toHaveCSS('font-size', '28px');
          const { unbroken, lines } = await wordsUnbroken(value);
          expect(unbroken, `${count} mục, ${width}`).toBe(true);
          expect(lines, `${count} mục, ${width}`).toBeLessThanOrEqual(2);
          await expectFitFigure(statValue(page), FIGURE_LG_FIT, `${width} Doanh thu`);
          await expectFitFigure(checkinValue(page), FIGURE_FIT, `${width} Check-in`);
        }
      }
    });

    test('số dài, thẻ hẹp: Doanh thu "1.250.000.000đ" và check-in "1234/5678" luôn một dòng, không ra khỏi viền thẻ ở 320, 390, 768, 1024, 1100, 1280; cỡ co theo thẻ, sàn 28px', async ({
      page,
    }) => {
      await openApi(page, {
        overview: { ...OVERVIEW, revenue: { amount: 1_250_000_000, paidOrders: 4_321 }, checkin: { checkedInCount: 1234, validTicketCount: 5678 } },
      });
      await page.setViewportSize({ width: 320, height: 900 });
      await page.goto(base);
      await expect(statValue(page)).toHaveText('1.250.000.000đ');
      await expect(checkinValue(page)).toHaveText('1234/5678');
      for (const width of [320, 390, 768, 1024, 1100, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
        await expectFitFigure(statValue(page), FIGURE_LG_FIT, `${width} Doanh thu`);
        await expectFitFigure(checkinValue(page), FIGURE_FIT, `${width} Check-in`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), String(width)).toBe(true);
      }
      await expect(statValue(page)).toHaveText('1.250.000.000đ');
    });

    test('lưới KPI: ba cột từ lg (khoảng 14), hai cột từ md (Cần xử lý cả hàng), một cột dưới md', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page);
      await page.goto(base);
      await expect(statValue(page)).toHaveText('450.000đ');
      const measure = () => Promise.all([box(revenueCard(page)), box(checkinCard(page)), box(needsActionCard(page))]);

      let [revenue, checkin, needs] = await measure();
      expect(checkin.y).toBeCloseTo(revenue.y, 0);
      expect(needs.y).toBeCloseTo(revenue.y, 0);
      expect(checkin.x - (revenue.x + revenue.width)).toBeCloseTo(KPI_GAP, 0);
      expect(needs.x - (checkin.x + checkin.width)).toBeCloseTo(KPI_GAP, 0);
      expect(checkin.width).toBeCloseTo(revenue.width, 0);
      expect(needs.width).toBeCloseTo(revenue.width, 0);

      await page.setViewportSize(TABLET);
      await expect.poll(async () => (await box(needsActionCard(page))).x).toBeCloseTo((await box(revenueCard(page))).x, 0);
      [revenue, checkin, needs] = await measure();
      expect(checkin.y).toBeCloseTo(revenue.y, 0);
      expect(checkin.x - (revenue.x + revenue.width)).toBeCloseTo(KPI_GAP, 0);
      expect(needs.y - (revenue.y + revenue.height)).toBeCloseTo(KPI_GAP, 0);
      expect(needs.width).toBeCloseTo(revenue.width * 2 + KPI_GAP, 0);

      await page.setViewportSize(PHONE);
      await expect.poll(async () => (await box(checkinCard(page))).x).toBeCloseTo((await box(revenueCard(page))).x, 0);
      [revenue, checkin, needs] = await measure();
      expect(checkin.y - (revenue.y + revenue.height)).toBeCloseTo(KPI_GAP, 0);
      expect(needs.y - (checkin.y + checkin.height)).toBeCloseTo(KPI_GAP, 0);
      expect(needs.width).toBeCloseTo(revenue.width, 0);
      await expectFitFigure(statValue(page), FIGURE_LG_FIT, '390 Doanh thu');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test('bảng Hạng vé (≥ md): tiêu đề caption-strong, ô body-sm, tên đậm, giá caption muted; thanh mini 48×6 aria-hidden cạnh số Đã bán, thẳng cột (sức chứa 0 → rỗng); không cột doanh thu', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page, { overview: OVERVIEW_WITH_EMPTY_TIER });
      await page.goto(base);
      const block = ticketTypesBlock(page);
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', palette.surface);
      const table = block.locator('[data-slot="ticket-types-table"]');
      await expect(table.getByRole('columnheader')).toHaveText(['Hạng vé', 'Đã bán', 'Đang giữ chỗ', 'Còn lại']);
      for (const head of await table.getByRole('columnheader').all()) {
        await expect(head).toHaveCSS('font-size', '12px');
        await expect(head).toHaveCSS('font-weight', '600');
        await expect(head).toHaveCSS('color', palette.muted);
      }
      const rows = table.locator('[data-slot="ticket-type-row"]');
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(0).getByRole('cell')).toHaveText(['Đơn nam 150.000đ', '30', '0', '2 / 32']);
      for (const cell of await rows.nth(0).getByRole('cell').all()) {
        await expect(cell).toHaveCSS('font-size', '14px');
        await expect(cell).toHaveCSS('font-weight', '400');
      }
      const nameCell = rows.nth(0).getByRole('cell').nth(0);
      await expect(nameCell.getByText('Đơn nam', { exact: true })).toHaveCSS('font-weight', '600');
      const price = nameCell.getByText('150.000đ', { exact: true });
      await expect(price).toHaveCSS('font-size', '12px');
      await expect(price).toHaveCSS('color', palette.muted);

      const sold = rows.nth(0).getByRole('cell').nth(1);
      await expect(sold).toHaveClass(/text-right/);
      await expect(sold).toHaveClass(/tabular-nums/);
      // Thanh mini ẩn với trình đọc màn hình (số đứng ngay cạnh).
      await expect(table.getByRole('progressbar')).toHaveCount(0);
      const mini = sold.locator('[data-slot="progress-bar"]');
      await expect(mini).toHaveAttribute('aria-hidden', 'true');
      const miniBox = await box(mini);
      expect(miniBox.width).toBeCloseTo(48, 0);
      expect(miniBox.height).toBeCloseTo(6, 0);
      await expectCardBar(mini, palette);
      expect((await box(fillOf(mini))).width / miniBox.width).toBeCloseTo(30 / 32, 1);
      // Thanh nằm trước số, cùng hàng; số sát mép phải ô.
      const soldBox = await box(sold);
      expect(miniBox.x + miniBox.width).toBeLessThan(soldBox.x + soldBox.width - 8);
      expect(miniBox.y).toBeGreaterThan(soldBox.y);
      expect(miniBox.y + miniBox.height).toBeLessThan(soldBox.y + soldBox.height);
      // Thanh các hàng thẳng cột dù số Đã bán khác số chữ số ("30" và "0").
      const minis = table.locator('[data-slot="ticket-type-row"] [data-slot="progress-bar"]');
      await expect(minis).toHaveCount(4);
      for (const other of await minis.all()) expect((await box(other)).x).toBeCloseTo(miniBox.x, 0);
      // Hạng vé hết vé: thanh đầy; sức chứa 0: thanh rỗng.
      expect((await box(fillOf(rows.nth(2).locator('[data-slot="progress-bar"]')))).width).toBeCloseTo(48, 0);
      const emptyFill = fillOf(rows.nth(3).locator('[data-slot="progress-bar"]'));
      expect((await emptyFill.boundingBox())?.width ?? 0).toBe(0);
      await expect(rows.nth(3).getByRole('cell').nth(1)).toHaveText('0');
    });

    test('bảng Hạng vé: thanh mini thẳng cột khi số Đã bán khác số chữ số (5, 1234, 12345)', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page, { overview: { ...OVERVIEW, ticketTypes: SOLD_DIGIT_TIERS } });
      await page.goto(base);
      const rows = ticketTypesBlock(page).locator('[data-slot="ticket-types-table"] [data-slot="ticket-type-row"]');
      await expect(rows).toHaveCount(3);
      const sold = ['5', '1234', '12345'];
      for (const [index, value] of sold.entries()) await expect(rows.nth(index).getByRole('cell').nth(1)).toHaveText(value);
      const lefts = await Promise.all((await rows.locator('[data-slot="progress-bar"]').all()).map(async (bar) => (await box(bar)).x));
      expect(lefts).toHaveLength(3);
      for (const x of lefts) expect(x).toBeCloseTo(lefts[0]!, 0);
    });

    test('review-line là caption warning: bảng (≥ md) và danh sách (< md); "Xem tất cả Đơn" text-link; card Đơn gần đây bo 24', async ({
      page,
    }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize(DESKTOP);
      await openApi(page);
      await page.goto(base);
      const block = page.locator('[data-slot="recent-orders-block"]');
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', palette.surface);
      const all = block.getByRole('link', { name: 'Xem tất cả Đơn' });
      await expect(all).toHaveCSS('color', palette.brandText);
      await expect(all).toHaveCSS('text-decoration-line', 'underline');
      await expect(all).toHaveCSS('font-size', '14px');
      await expect(all.locator('svg')).toHaveCount(0);

      const tableLines = page.locator('[data-slot="recent-orders-table"] [data-slot="review-line"]');
      await expect(tableLines).toHaveText(['Lệch số tiền · nhận 250.000đ / Đơn 300.000đ', 'Thanh toán mồ côi']);
      for (const line of await tableLines.all()) {
        await expect(line).toHaveCSS('font-size', '12px');
        await expect(line).toHaveCSS('color', palette.warning);
      }

      await page.setViewportSize(PHONE);
      const listLines = page.locator('[data-slot="recent-orders-list"] [data-slot="review-line"]');
      await expect(listLines).toHaveText(['Lệch số tiền · nhận 250.000đ / Đơn 300.000đ', 'Thanh toán mồ côi']);
      for (const line of await listLines.all()) {
        await expect(line).toHaveCSS('font-size', '12px');
        await expect(line).toHaveCSS('color', palette.warning);
      }
      // Dưới md: Hạng vé vẫn là danh sách.
      await expect(ticketTypesBlock(page).locator('[data-slot="ticket-types-list"]')).toBeVisible();
      await expect(ticketTypesBlock(page).locator('[data-slot="ticket-types-table"]')).toBeHidden();
    });

    test('tab Check-in: thẻ tổng là stat-card sáng với thanh card; mỗi Hạng vé một hàng tên, "30/50", progress-bar', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page, {}, { [`GET /checkin/events/${EVENT_ID}`]: () => ({ status: 200, body: CHECKIN_EVENT }) });
      await page.goto(`${base}?tab=check-in`);
      const progress = page.locator('[data-slot="checkin-progress"]');
      const total = progress.locator('[data-slot="stat-card"]');
      const value = total.locator('[data-slot="stat-card-value"]');
      await expect(value).toHaveText('41/66');
      await expectLightFrame(total, palette);
      await expectFitFigure(value, FIGURE_FIT, 'Check-in');
      await expect(value).toHaveCSS('font-size', '36px');
      await expectCardBar(total.getByRole('progressbar', { name: 'Tổng đã check-in' }), palette);
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(0);

      const types = progress.locator('[data-slot="checkin-progress-types"]');
      await expect(types).toHaveCSS('border-top-left-radius', '24px');
      const rows = progress.locator('[data-slot="checkin-progress-row"]');
      await expect(rows.locator('[data-slot="checkin-progress-name"]')).toHaveText(['Vé thường', 'Vé VIP']);
      await expect(rows.locator('[data-slot="checkin-progress-count"]')).toHaveText(['30/50', '11/16']);
      await expect(rows.locator('[data-slot="checkin-progress-count"]').first()).toHaveClass(/tabular-nums/);
      await expect(rows.nth(0).getByRole('progressbar', { name: 'Vé thường' })).toHaveAttribute('aria-valuenow', '30');
      await expectCardBar(rows.nth(0).getByRole('progressbar', { name: 'Vé thường' }), palette);
    });

    test('khung Sự kiện: 7 tab gạch chân; thông báo khóa danger (icon bát giác)', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(
        page,
        {},
        {
          [`GET /orgs/${ORG_ID}/notices`]: () => ({
            status: 200,
            body: [
              statusNotice('EVENT_LOCKED', {
                scope: 'event',
                data: { eventId: EVENT_ID, eventName: 'Giải cầu lông Ba Đình 2026', reason: 'Lừa đảo rõ ràng.' },
                version: '2026-11-29T03:00:00.000Z',
              }),
            ],
          }),
        },
      );
      await page.goto(base);
      const list = page.getByRole('tablist', { name: 'Mục của Sự kiện' });
      await expect(list.getByRole('tab')).toHaveText(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Thành viên', 'Cài đặt']);
      const active = list.getByRole('tab', { name: 'Tổng quan' });
      await expect(active).toHaveAttribute('aria-selected', 'true');
      await expect(active).toHaveCSS('font-weight', '700');
      await expect(active).toHaveCSS('color', palette.text);
      const other = list.getByRole('tab', { name: 'Đơn', exact: true });
      await expect(other).toHaveCSS('font-weight', '500');
      await expect(other).toHaveCSS('color', palette.muted);
      const indicator = (tab: Locator) =>
        tab.evaluate((el) => {
          const after = getComputedStyle(el, '::after');
          return { height: after.height, color: after.backgroundColor };
        });
      expect(await indicator(active)).toEqual({ height: '4px', color: palette.indicator });

      const notice = page.locator('main [data-slot="status-banner"]', { hasText: 'Sự kiện bị khóa — ngừng nhận Đơn.' });
      await expect(notice).toHaveAttribute('data-tone', 'danger');
      await expect(notice.locator('[data-slot="status-banner-icon"]')).toHaveClass(/lucide-octagon-alert/);
    });

    test('Sự kiện Đã hủy: banner hoàn tiền danger (icon bát giác) khi còn Đơn cần hoàn, neutral (icon i) khi đã hoàn tay mọi Đơn', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      let list = refundListOf(1, 0);
      await openApi(page, { status: 'cancelled' }, { [`GET ${eventPath}/refunds`]: () => ({ status: 200, body: list }) });
      await page.goto(base);
      const banner = page.locator('[data-slot="refunds-banner-region"] [data-slot="status-banner"]');
      await expect(banner).toContainText('Sự kiện đã hủy · 1 Đơn cần hoàn tiền');
      await expect(banner).toHaveAttribute('data-tone', 'danger');
      await expect(banner.locator('[data-slot="status-banner-icon"]')).toHaveClass(/lucide-octagon-alert/);
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(1);

      list = refundListOf(0, 3);
      await page.reload();
      await expect(banner).toContainText('Đã hoàn tay mọi Đơn.');
      await expect(banner).toHaveAttribute('data-tone', 'neutral');
      await expect(banner.locator('[data-slot="status-banner-icon"]')).toHaveClass(/lucide-info/);
    });

    test('Cài đặt › "Hủy Sự kiện": hộp thoại trên scrim, bo 28, nút destructive, focus ban đầu ở ô "Gõ tên Sự kiện để xác nhận"', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(
        page,
        {},
        { [`GET ${eventPath}/cancel-preview`]: () => ({ status: 200, body: { validTickets: 48, emailBuyers: 30 } }) },
      );
      await page.goto(`${base}?tab=cai-dat`);
      await page.locator('[data-slot="cancel-event"]').getByRole('button', { name: 'Hủy Sự kiện' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { name: 'Hủy Sự kiện?' })).toBeVisible();
      await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCSS('background-color', SCRIM);
      await expect(dialog).toHaveCSS('border-top-left-radius', '28px');
      await expect(dialog.getByRole('button', { name: 'Hủy Sự kiện' })).toHaveCSS('background-color', palette.danger);
      const input = dialog.getByLabel('Gõ tên Sự kiện để xác nhận');
      await expect(input).toBeFocused();
      expect(await input.evaluate((el) => document.activeElement === el)).toBe(true);
    });
  });
}

// Story 12.10: bảng "Đơn gần đây" nhận hình `data-table` qua `ui/table.tsx`; Mã Đơn `code-sm`, tên Người mua `label`.
for (const scheme of ['light', 'dark'] as const) {
  const palette = PALETTE[scheme];

  test(`Story 12.10 (${scheme}): bảng "Đơn gần đây" — tiêu đề caption-strong 12/16 600 muted không nền; Mã Đơn 13px 500 mono; tên Người mua 600; hàng viền 1px border`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: NOW });
    await openApi(page);
    await page.goto(base);

    const table = page.locator('[data-slot="recent-orders-table"]');
    await expect(rows(page)).toHaveCount(5);
    await expect(table.locator('thead tr')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    for (const head of await table.getByRole('columnheader').all()) {
      await expect(head).toHaveCSS('font-size', '12px');
      await expect(head).toHaveCSS('line-height', '16px');
      await expect(head).toHaveCSS('font-weight', '600');
      await expect(head).toHaveCSS('color', palette.muted);
      await expect(head).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
    const cells = rows(page).nth(0).getByRole('cell');
    await expect(cells.nth(0)).toHaveText('TK8F3Q2AXM');
    await expect(cells.nth(0)).toHaveCSS('font-size', '13px');
    await expect(cells.nth(0)).toHaveCSS('font-weight', '500');
    expect(await cells.nth(0).evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/monospace/);
    await expect(cells.nth(1)).toHaveText('Nguyễn Văn Minh');
    await expect(cells.nth(1)).toHaveCSS('font-weight', '600');
    for (const index of [0, 1, 2, 3]) {
      await expect(rows(page).nth(index)).toHaveCSS('border-bottom-width', '1px');
      await expect(rows(page).nth(index)).toHaveCSS('border-bottom-color', palette.border);
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: thẻ "Thông tin" (`event-overview`) của Sự kiện theo "Mực & Chanh" (mục hoãn của 12.11): thẻ nền surface, bo `rounded.xl`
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

    test('thẻ "Thông tin" (event-overview) surface bo 24 hairline; nhãn dt body-sm', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page);
      await page.goto(base);
      const card = page.locator('[data-slot="event-overview"]');
      await expectCard1212(card, scheme);
      await expect(card.locator('dt').first()).toHaveCSS('font-size', '14px');
      await expect(card.locator('dt').first()).toHaveCSS('line-height', '22px');
    });
  });
}

// Story 12.14-c: khung chờ Tổng quan Sự kiện. Ba ô đầu cao bằng thẻ số liệu thật (150), bo 24, cùng lưới và khoảng cách
// (`gap-grid-gap` 14) như hàng `overview-stats` khi đã tải, ở 1280 (3 cột) và 390 (1 cột).
const shape1214c = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      left: Math.round(r.left),
      right: Math.round(r.right),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      height: Math.round(r.height),
      radius: getComputedStyle(el).borderTopLeftRadius,
    };
  });

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const size of [DESKTOP, { width: 390, height: 844 }]) {
      test(`khung chờ Tổng quan ${size.width}: ô cao bằng thẻ thật (150), bo 24, khoảng cách như hàng số liệu`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        await openApi(page);
        await page.route(
          (url) => url.pathname.endsWith(overviewPath),
          async (route) => {
            await held;
            await route.fallback();
          },
        );
        await page.goto(base);
        const skeleton = page.locator('[data-slot="event-overview-skeleton"]');
        await expect(skeleton).toBeVisible();
        const cells = skeleton.locator('> div').first().locator('[data-slot="skeleton"]');
        await expect(cells).toHaveCount(3);
        const waiting = await Promise.all([0, 1, 2].map((i) => shape1214c(cells.nth(i))));
        release();

        const stats = page.locator('[data-slot="overview-stats"]');
        await expect(statValue(page)).toBeVisible();
        const real = await Promise.all([0, 1, 2].map(async (i) => shape1214c(stats.locator('> *').nth(i))));
        for (const [i, cell] of waiting.entries()) {
          expect(real[i]!.height, `thẻ thật ${i + 1}`).toBe(150);
          expect(cell, `ô ${i + 1}`).toMatchObject({ height: real[i]!.height, radius: '24px' });
          expect(real[i]!.radius).toBe('24px');
        }
        // Khoảng cách giữa các ô như giữa các thẻ (ngang ở 3 cột, dọc ở 1 cột).
        const gaps = (row: typeof waiting) =>
          size.width >= 1024
            ? [row[1]!.left - row[0]!.right, row[2]!.left - row[1]!.right]
            : [row[1]!.top - row[0]!.bottom, row[2]!.top - row[1]!.bottom];
        expect(gaps(waiting)).toEqual(gaps(real));
        expect(gaps(real)).toEqual([14, 14]);
        expect(waiting.map((c) => [c.left, c.right])).toEqual(real.map((c) => [c.left, c.right]));
      });
    }
  });
}
