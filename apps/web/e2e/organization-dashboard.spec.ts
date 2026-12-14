import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler } from './identity-mock';
import { emptyOrganizationDashboard, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Trang "Tổng quan" cấp BTC `/btc/:id/tong-quan` với API giả (`GET /orgs/:id/dashboard?days=`): các thẻ số liệu, nút
 * chọn khoảng thời gian (`?ngay=7|90`, 30 là mặc định không ghi lên URL), biểu đồ cột doanh thu theo ngày kèm dòng chi
 * tiết của cột đang rê/bấm, "Sự kiện bán chạy", "Đơn gần đây", empty-state, lỗi tải + "Thử lại", 320px không cuộn ngang.
 * Giờ theo giờ Việt Nam: trình duyệt chạy múi giờ New York.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const base = `/btc/${ORG_ID}`;
const dashboardPath = `${base}/tong-quan`;
const DASHBOARD_KEY = `GET /orgs/${ORG_ID}/dashboard`;
const DESKTOP = { width: 1280, height: 900 };
/** "Bây giờ": 30/11/2026 10:04 giờ Việt Nam (ngày cuối của dữ liệu giả). */
const NOW = new Date('2026-11-30T10:04:00+07:00');

const EVENT_A = '019a3b2c-0801-7abc-8def-0123456789ab';
const EVENT_B = '019a3b2c-0802-7abc-8def-0123456789ab';

type Dashboard = ReturnType<typeof emptyOrganizationDashboard>;

/** Dashboard có số liệu: hai ngày có tiền (ngày cuối và ngày 12/11 nếu nằm trong khoảng), còn lại 0đ. */
function dashboardOf(days: number): Dashboard {
  const data = emptyOrganizationDashboard(days);
  const set = (date: string, revenue: number, paidOrders: number, ticketsSold: number) => {
    const day = data.daily.find((d) => d.date === date);
    if (day) Object.assign(day, { revenue, paidOrders, ticketsSold });
  };
  set('2026-11-12', 1_200_000, 3, 5);
  set('2026-11-30', 2_500_000, 4, 9);
  return {
    ...data,
    totals: { revenue: 12_500_000, paidOrders: 48, ticketsSold: 1_234 },
    previous: { revenue: 10_000_000, paidOrders: 60, ticketsSold: 0 },
    topEvents: [
      { eventId: EVENT_A, name: 'Giải cờ nhanh mùa đông', revenue: 9_000_000, paidOrders: 20, ticketsSold: 45 },
      { eventId: EVENT_B, name: 'Giao lưu cờ chớp', revenue: 3_500_000, paidOrders: 28, ticketsSold: 30 },
    ],
    checkin: { checkedInCount: 150, validTicketCount: 600 },
    pendingOrders: 7,
    recentOrders: [
      {
        code: 'TK8F3Q2AXM',
        buyerName: 'Nguyễn Văn Minh',
        ticketCount: 2,
        totalAmount: 700_000,
        status: 'paid',
        createdAt: '2026-11-30T08:12:00+07:00',
        eventId: EVENT_A,
        eventName: 'Giải cờ nhanh mùa đông',
      },
      {
        code: 'TK5R8W1CAB',
        buyerName: 'Phạm Thu Hà',
        ticketCount: 1,
        totalAmount: 300_000,
        status: 'pending',
        createdAt: '2026-11-29T21:30:00+07:00',
        eventId: EVENT_B,
        eventName: 'Giao lưu cờ chớp',
      },
    ],
  };
}

type Options = {
  path?: string;
  /** Dữ liệu trả theo `days` được hỏi; mặc định `dashboardOf`. */
  data?: (days: number) => Dashboard;
  openReviews?: number;
  handlers?: Record<string, Handler>;
};

/** Mở trang; trả các giá trị `days` api nhận được theo thứ tự và mọi lời gọi. */
async function openDashboard(
  page: Page,
  { path = dashboardPath, data = dashboardOf, openReviews = 3, handlers = {} }: Options = {},
): Promise<{ days: (string | null)[]; calls: Call[] }> {
  const days: (string | null)[] = [];
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/review-items/summary`]: () => ({ status: 200, body: { openCount: openReviews } }),
    [DASHBOARD_KEY]: (request) => {
      const asked = new URL(request.url()).searchParams.get('days');
      days.push(asked);
      return { status: 200, body: data(Number(asked)) };
    },
    ...handlers,
  });
  await page.goto(path);
  return { days, calls };
}

const view = (page: Page) => page.locator('[data-slot="organization-dashboard"]');
const range = (page: Page, daysLabel: string) =>
  page.getByRole('group', { name: 'Khoảng thời gian' }).getByRole('button', { name: daysLabel, exact: true });
const metric = (page: Page, slot: string) => page.locator(`[data-slot="${slot}"]`);
const metricValue = (page: Page, slot: string) => metric(page, slot).locator('[data-slot="metric-value"]');
const change = (page: Page, slot: string) => metric(page, slot).locator('[data-slot="dashboard-change"]');
const chart = (page: Page) => page.locator('[data-slot="revenue-chart"]');
const bars = (page: Page) => chart(page).locator('[data-slot="revenue-chart-bar"]');
const bar = (page: Page, date: string) => chart(page).locator(`[data-slot="revenue-chart-bar"][data-date="${date}"]`);
const tooltip = (page: Page) => chart(page).locator('[data-slot="revenue-chart-tooltip"]');
const hint = (page: Page) => chart(page).locator('[data-slot="revenue-chart-hint"]');
/** Tooltip đang mở hiện đúng ngày, tiền, số Đơn · số Vé. */
async function expectTooltip(page: Page, date: string, amount: string, counts: string) {
  await expect(tooltip(page)).toHaveAttribute('data-state', 'open');
  await expect(tooltip(page)).toContainText(date);
  await expect(tooltip(page)).toContainText(amount);
  await expect(tooltip(page)).toContainText(counts);
}
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('Owner: thẻ Doanh thu, Đơn đã thanh toán, Vé đã bán (so với kỳ trước), Tỉ lệ check-in, Đơn chờ thanh toán và Cần xử lý', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  const { days } = await openDashboard(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Tổng quan', exact: true })).toBeVisible();
  await expect(view(page)).toContainText(ORG_NAME);
  await expect(page.locator('[data-slot="dashboard-sidebar"]').getByRole('link', { name: 'Tổng quan' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  // Doanh thu: 12,5 tr so với 10 tr kỳ trước → +25%.
  const revenue = view(page).locator('[data-slot="stat-card"]');
  await expect(revenue.locator('[data-slot="stat-card-label"]')).toHaveText('Doanh thu');
  await expect(revenue.locator('[data-slot="stat-card-value"]')).toHaveText('12.500.000đ');
  await expect(revenue.locator('[data-slot="dashboard-change"]')).toHaveText('+25%');
  await expect(revenue.locator('[data-slot="dashboard-change"]')).toHaveAttribute('data-direction', 'up');
  await expect(revenue.locator('[data-slot="stat-card-caption"]')).toContainText('so với kỳ trước');

  // Đơn đã thanh toán: 48 so với 60 → −20%.
  await expect(metric(page, 'metric-paid-orders')).toContainText('Đơn đã thanh toán');
  await expect(metricValue(page, 'metric-paid-orders')).toHaveText('48');
  await expect(change(page, 'metric-paid-orders')).toHaveText('−20%');
  await expect(change(page, 'metric-paid-orders')).toHaveAttribute('data-direction', 'down');

  // Vé đã bán: kỳ trước 0 → "Mới".
  await expect(metric(page, 'metric-tickets')).toContainText('Vé đã bán');
  await expect(metricValue(page, 'metric-tickets')).toHaveText('1.234');
  await expect(change(page, 'metric-tickets')).toHaveText('Mới');

  await expect(metric(page, 'metric-checkin')).toContainText('Tỉ lệ check-in');
  await expect(metricValue(page, 'metric-checkin')).toHaveText('25%');
  await expect(metric(page, 'metric-checkin')).toContainText('150/600 Vé · mọi Sự kiện');
  await expect(metric(page, 'metric-checkin').getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext',
    '150 trên 600 Vé đã check-in',
  );

  await expect(metric(page, 'metric-pending')).toContainText('Đơn chờ thanh toán');
  await expect(metricValue(page, 'metric-pending')).toHaveText('7');
  await expect(metric(page, 'metric-pending').getByRole('link', { name: 'Xem các Đơn này' })).toHaveAttribute(
    'href',
    `${base}/don-hang?trangThai=cho-thanh-toan`,
  );

  await expect(metric(page, 'metric-review')).toContainText('Cần xử lý');
  await expect(metricValue(page, 'metric-review')).toHaveText('3');
  await expect(metric(page, 'metric-review').getByRole('link', { name: 'Xử lý ngay' })).toHaveAttribute(
    'href',
    `${base}/can-xu-ly`,
  );

  // Mặc định 30 ngày: api nhận `days=30`, URL không có `?ngay=`.
  expect(days).toEqual(['30']);
  expect(new URL(page.url()).search).toBe('');
});

test('Cần xử lý bằng 0: "Không có gì cần xử lý", không có link; các thẻ khác vẫn đủ', async ({ page }) => {
  await openDashboard(page, { openReviews: 0 });
  await expect(metricValue(page, 'metric-review')).toHaveText('0');
  await expect(metric(page, 'metric-review')).toContainText('Không có gì cần xử lý');
  await expect(metric(page, 'metric-review').getByRole('link')).toHaveCount(0);
  await expect(view(page).locator('[data-slot="stat-card-value"]')).toHaveText('12.500.000đ');
  await expect(metricValue(page, 'metric-pending')).toHaveText('7');
});

test('chọn khoảng: "7 ngày" ghi ?ngay=7 và tải lại với days=7 (không tải lại trang); "30 ngày" bỏ tham số; ?ngay=90 và giá trị lạ', async ({
  page,
}) => {
  const { days } = await openDashboard(page);
  await expect(bars(page)).toHaveCount(30);
  await expect(range(page, '30 ngày')).toHaveAttribute('aria-pressed', 'true');
  await expect(range(page, '7 ngày')).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => {
    (window as unknown as { __mark?: boolean }).__mark = true;
  });

  await range(page, '7 ngày').click();
  await expect(page).toHaveURL(new RegExp(`${dashboardPath}\\?ngay=7$`));
  await expect(range(page, '7 ngày')).toHaveAttribute('aria-pressed', 'true');
  await expect(range(page, '30 ngày')).toHaveAttribute('aria-pressed', 'false');
  await expect(bars(page)).toHaveCount(7);
  expect(days).toEqual(['30', '7']);

  await range(page, '30 ngày').click();
  await expect(page).toHaveURL(new RegExp(`${dashboardPath}$`));
  await expect(bars(page)).toHaveCount(30);
  expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);

  // Mở thẳng URL có khoảng: đúng nút bật, đúng `days`.
  await page.goto(`${dashboardPath}?ngay=90`);
  await expect(range(page, '90 ngày')).toHaveAttribute('aria-pressed', 'true');
  await expect(bars(page)).toHaveCount(90);
  expect(days.at(-1)).toBe('90');

  // Giá trị lạ → mặc định 30 ngày.
  await page.goto(`${dashboardPath}?ngay=5`);
  await expect(range(page, '30 ngày')).toHaveAttribute('aria-pressed', 'true');
  await expect(bars(page)).toHaveCount(30);
  expect(days.at(-1)).toBe('30');
});

test('biểu đồ: số cột bằng số ngày; rê vào cột hiện tooltip cạnh con trỏ (cột đậm lên), đi theo chuột; rời biểu đồ thì tooltip ẩn; bấm cột cũng hiện', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await openDashboard(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Doanh thu theo ngày' })).toBeVisible();
  await expect(bars(page)).toHaveCount(30);
  await expect(bars(page).first()).toHaveAttribute('data-date', '2026-11-01');
  await expect(bars(page).last()).toHaveAttribute('data-date', '2026-11-30');
  await expect(hint(page)).toHaveText('Rê chuột hoặc chạm vào cột để xem từng ngày.');
  await expect(tooltip(page)).toHaveCount(0);

  await bar(page, '2026-11-12').hover();
  await expectTooltip(page, '12/11', '1.200.000đ', '3 Đơn · 5 Vé');
  await expect(bar(page, '2026-11-12')).toHaveAttribute('data-active', 'true');
  // Tooltip nằm cạnh con trỏ (bên phải cột khi còn chỗ).
  const barBox = (await bar(page, '2026-11-12').boundingBox())!;
  const tipBox = (await tooltip(page).boundingBox())!;
  expect(tipBox.x).toBeGreaterThan(barBox.x);
  expect(tipBox.x - (barBox.x + barBox.width)).toBeLessThan(40);

  // Ngày không có Đơn vẫn có chỗ để rê vào; cột trước thôi đậm.
  await bar(page, '2026-11-13').hover();
  await expectTooltip(page, '13/11', '0đ', '0 Đơn · 0 Vé');
  await expect(bar(page, '2026-11-12')).not.toHaveAttribute('data-active', 'true');

  // Gần mép phải: tooltip lật sang trái con trỏ, không tràn khỏi biểu đồ.
  await bar(page, '2026-11-30').hover();
  await expectTooltip(page, '30/11', '2.500.000đ', '4 Đơn · 9 Vé');
  const lastBox = (await bar(page, '2026-11-30').boundingBox())!;
  const flipped = (await tooltip(page).boundingBox())!;
  expect(flipped.x + flipped.width).toBeLessThanOrEqual(lastBox.x + lastBox.width);

  await page.getByRole('heading', { level: 1, name: 'Tổng quan', exact: true }).hover();
  await expect(tooltip(page)).toHaveAttribute('data-state', 'closed');
  await expect(bars(page).locator('xpath=self::*[@data-active]')).toHaveCount(0);

  await bar(page, '2026-11-12').click();
  await expectTooltip(page, '12/11', '1.200.000đ', '3 Đơn · 5 Vé');

  // Trình đọc màn hình đọc bảng dữ liệu: mỗi ngày một hàng.
  const table = chart(page).getByRole('table', { name: 'Doanh thu theo ngày' });
  await expect(table.locator('tbody tr')).toHaveCount(30);
  await expect(table.locator('tbody tr').nth(11)).toHaveText('12/111.200.000đ35');
});

test('điện thoại: chạm vào cột hiện tooltip của ngày đó và giữ sau khi nhấc tay', async ({ page }) => {
  await openDashboard(page, { path: `${dashboardPath}?ngay=7` });
  await expect(bars(page)).toHaveCount(7);
  await expect(tooltip(page)).toHaveCount(0);
  await bar(page, '2026-11-30').tap();
  await expectTooltip(page, '30/11', '2.500.000đ', '4 Đơn · 9 Vé');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('"Sự kiện bán chạy" theo thứ tự api kèm link sang Sự kiện; "Đơn gần đây" kèm "Xem tất cả Đơn"', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await openDashboard(page);

  const top = page.locator('[data-slot="dashboard-top-events"]');
  await expect(top.getByRole('heading', { level: 2, name: 'Sự kiện bán chạy' })).toBeVisible();
  const events = top.locator('[data-slot="top-event"]');
  await expect(events).toHaveCount(2);
  await expect(events.nth(0)).toContainText('Giải cờ nhanh mùa đông');
  await expect(events.nth(0)).toContainText('9.000.000đ');
  await expect(events.nth(0)).toContainText('20 Đơn · 45 Vé');
  await expect(events.nth(0).getByRole('link', { name: 'Giải cờ nhanh mùa đông' })).toHaveAttribute(
    'href',
    `${base}/su-kien/${EVENT_A}`,
  );
  await expect(events.nth(1)).toContainText('Giao lưu cờ chớp');
  await expect(events.nth(1)).toContainText('3.500.000đ');
  await expect(events.nth(1)).toContainText('28 Đơn · 30 Vé');
  await expect(events.nth(1).getByRole('link', { name: 'Giao lưu cờ chớp' })).toHaveAttribute(
    'href',
    `${base}/su-kien/${EVENT_B}`,
  );

  const recent = page.locator('[data-slot="dashboard-recent-orders"]');
  await expect(recent.getByRole('heading', { level: 2, name: 'Đơn gần đây' })).toBeVisible();
  const orders = recent.locator('[data-slot="dashboard-recent-order"]');
  await expect(orders).toHaveCount(2);
  await expect(orders.nth(0)).toContainText('Nguyễn Văn Minh');
  await expect(orders.nth(0)).toContainText('TK8F3Q2AXM · Giải cờ nhanh mùa đông · 2 Vé · 08:12');
  await expect(orders.nth(0)).toContainText('700.000đ');
  await expect(orders.nth(0).locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
  await expect(orders.nth(1)).toContainText('Phạm Thu Hà');
  // Đơn hôm trước: có cả ngày.
  await expect(orders.nth(1)).toContainText('TK5R8W1CAB · Giao lưu cờ chớp · 1 Vé · 29/11 · 21:30');
  await expect(orders.nth(1).locator('[data-slot="status-badge"]')).toHaveText('Chờ thanh toán');
  await expect(recent.getByRole('link', { name: 'Xem tất cả Đơn' })).toHaveAttribute('href', `${base}/don-hang`);
});

test('chưa có số liệu: các thẻ bằng 0, check-in "—", empty-state "Chưa có số liệu bán vé." + "Xem Sự kiện", không có biểu đồ', async ({
  page,
}) => {
  await openDashboard(page, { data: (days) => emptyOrganizationDashboard(days), openReviews: 0 });
  await expect(view(page).locator('[data-slot="stat-card-value"]')).toHaveText('0đ');
  await expect(view(page).locator('[data-slot="stat-card-caption"]')).toHaveText('Chưa có số liệu kỳ trước');
  await expect(view(page).locator('[data-slot="dashboard-change"]')).toHaveCount(0);
  await expect(metricValue(page, 'metric-paid-orders')).toHaveText('0');
  await expect(metricValue(page, 'metric-tickets')).toHaveText('0');
  await expect(metricValue(page, 'metric-checkin')).toHaveText('—');
  await expect(metricValue(page, 'metric-pending')).toHaveText('0');

  const empty = view(page).locator('[data-slot="empty-state"]');
  await expect(empty).toContainText('Chưa có số liệu bán vé.');
  await expect(empty).toContainText('Khi có Đơn đầu tiên, doanh thu và biểu đồ sẽ hiện ở đây.');
  await expect(empty.getByRole('link', { name: 'Xem Sự kiện' })).toHaveAttribute('href', base);
  await expect(chart(page)).toHaveCount(0);
  await expect(page.locator('[data-slot="dashboard-top-events"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="dashboard-recent-orders"]')).toHaveCount(0);
});

test('có Đơn gần đây nhưng khoảng này chưa bán được gì: vẫn có biểu đồ, "Sự kiện bán chạy" nêu chưa có', async ({ page }) => {
  await openDashboard(page, {
    data: (days) => ({ ...emptyOrganizationDashboard(days), recentOrders: dashboardOf(days).recentOrders.slice(1) }),
  });
  await expect(bars(page)).toHaveCount(30);
  await expect(view(page).locator('[data-slot="empty-state"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="dashboard-top-events"]')).toContainText(
    'Chưa có Sự kiện nào bán được Vé trong khoảng này.',
  );
  await expect(page.locator('[data-slot="dashboard-recent-order"]')).toHaveCount(1);
});

test('lỗi tải (500): banner "Chưa tải được số liệu" + "Thử lại" → tải lại được; nút chọn khoảng vẫn có', async ({ page }) => {
  let failing = true;
  let requests = 0;
  await openDashboard(page, {
    handlers: {
      [DASHBOARD_KEY]: () => {
        requests += 1;
        return failing ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: dashboardOf(30) };
      },
    },
  });
  // Trong lúc tải (và thử lại 5xx): khung chờ.
  await expect(page.locator('[data-slot="dashboard-skeleton"]')).toBeVisible();
  const banner = view(page).locator('[data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa tải được số liệu', { timeout: 10_000 });
  await expect(banner).toHaveAttribute('data-tone', 'danger');
  await expect(range(page, '30 ngày')).toBeVisible();
  await expect(view(page).locator('[data-slot="stat-card"]')).toHaveCount(0);
  const before = requests;

  failing = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(view(page).locator('[data-slot="stat-card-value"]')).toHaveText('12.500.000đ');
  await expect(banner).toHaveCount(0);
  expect(requests).toBe(before + 1);
});

test('320px không cuộn ngang: có số liệu (30 và 90 ngày) và chưa có số liệu', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let empty = false;
  await openDashboard(page, {
    data: (days) =>
      empty
        ? emptyOrganizationDashboard(days)
        : {
            ...dashboardOf(days),
            totals: { revenue: 1_234_567_890, paidOrders: 123_456, ticketsSold: 234_567 },
            topEvents: [
              {
                eventId: EVENT_A,
                name: 'Một tên Sự kiện rất dài để thử cắt chữ trên màn hình hẹp của điện thoại',
                revenue: 1_000_000_000,
                paidOrders: 100_000,
                ticketsSold: 200_000,
              },
            ],
          },
  });
  await expect(bars(page)).toHaveCount(30);
  await expect(view(page).locator('[data-slot="stat-card-value"]')).toHaveText('1.234.567.890đ');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await range(page, '90 ngày').click();
  await expect(bars(page)).toHaveCount(90);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  empty = true;
  await page.goto(dashboardPath);
  await expect(page.getByText('Chưa có số liệu bán vé.')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});
