import type { Locator, Page } from '@playwright/test';

import { computed, PAINT_PROPS, systemColor } from './contrast';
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

// ---------------------------------------------------------------------------------------------------------------
// Story 12.9: Tổng quan BTC theo "Mực & Chanh". Bộ chọn khoảng là `segmented-control` (track `sunken` cao 36, mục chọn
// mực/chanh, không bóng); hàng KPI: ô Doanh thu là `stat-card-revenue` (khối mực duy nhất trong `<main>`), các thẻ khác
// là `stat-card` sáng (viền 1px, bo 24, padding 20, cao ≥ 150); số một dòng, cỡ co theo bề rộng thẻ
// (`clamp(28px, k·cqi, cỡ token)`, Quyết định 2), ở 1280 đúng cỡ token (44 / 36); lưới đo ở 1280, 900, 390, 320; dòng so
// kỳ trước theo chiều; biểu đồ (vùng vẽ 230, đáy 1.5px `chart-axis`, lưới liền `chart-grid`, cột `chart-bar` có mép mực
// ở sáng, cột đang trỏ viền 2px + dải `chart-band`, tooltip `chart-tooltip` trong vùng vẽ); card danh sách bo 24
// hairline với `text-link`; khung chờ, empty-state. Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của
// DESIGN.md.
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
    success: 'rgb(18, 107, 51)',
    danger: 'rgb(194, 31, 58)',
    /** Mục chọn của bộ chọn khoảng: sáng nền mực chữ `ink-foreground`; tối nền `brand-dark` chữ `on-brand`. */
    selected: { bg: 'rgb(17, 18, 9)', fg: 'rgb(243, 245, 234)' },
    /** Ô Doanh thu (`ink-block`): sáng viền 1px trong suốt (chữ thẳng hàng thẻ sáng); tối nền `ink-dark` viền 1px `ink-border`. */
    inkBorderWidth: '1px',
    inkBorderColor: 'rgba(0, 0, 0, 0)',
    chart: {
      bar: 'rgb(198, 241, 53)',
      axis: 'rgb(17, 18, 9)',
      grid: 'rgb(220, 221, 210)',
      band: 'rgba(17, 18, 9, 0.05)',
      tooltip: 'rgb(17, 18, 9)',
      /** Mép trên 2px mực của cột ở chế độ sáng; tối không mép. */
      edge: true,
    },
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
    success: 'rgb(91, 214, 138)',
    danger: 'rgb(255, 107, 129)',
    selected: { bg: 'rgb(210, 255, 63)', fg: 'rgb(17, 18, 9)' },
    inkBorderWidth: '1px',
    inkBorderColor: 'rgb(43, 46, 34)',
    chart: {
      bar: 'rgb(210, 255, 63)',
      axis: 'rgb(243, 245, 234)',
      grid: 'rgb(43, 46, 34)',
      band: 'rgba(243, 245, 234, 0.05)',
      tooltip: 'rgb(43, 46, 34)',
      edge: false,
    },
  },
} as const;
type Palette = (typeof PALETTE)[keyof typeof PALETTE];
/** Dùng chung hai chế độ: chữ, chữ phụ, viền trên khối mực. */
const INK_FOREGROUND = 'rgb(243, 245, 234)';
const INK_MUTED = 'rgb(166, 170, 151)';
/** `chart-bar-edge`: mực, dùng chung hai chế độ. */
const BAR_EDGE = 'rgb(17, 18, 9)';
const TABLET = { width: 900, height: 900 };
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 640 };
const KPI_GAP = 14;
/** Cỡ số co theo thẻ (`globals.css` › `figure-fit`, `figure-lg-fit`): `clamp(28px, k·cqi, cỡ token)`. */
const FIGURE_FIT = { k: 26, max: 36 };
const FIGURE_LG_FIT = { k: 13.5, max: 44 };

const revenueCard = (page: Page) => view(page).locator('[data-slot="stat-card"]');
const revenueValue = (page: Page) => revenueCard(page).locator('[data-slot="stat-card-value"]');
const lightCards = ['metric-paid-orders', 'metric-tickets', 'metric-checkin', 'metric-pending', 'metric-review'] as const;
const box = async (locator: Locator) => (await locator.boundingBox())!;
/** Các lớp bóng thấy được (bỏ lớp trong suốt mà Tailwind ghép sẵn vào `box-shadow`). */
const visibleShadows = (locator: Locator) =>
  locator.evaluate((el) =>
    getComputedStyle(el)
      .boxShadow.split(/,(?![^(]*\))/)
      .map((layer) => layer.trim())
      .filter((layer) => layer !== 'none' && !layer.startsWith('rgba(0, 0, 0, 0)')),
  );
/** Bo góc đủ làm pill: bán kính ≥ nửa chiều cao. */
const isPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
/** Khung của phần tử sau khi đứng yên (tooltip trượt tới chỗ mới trong 150ms). */
async function settledBox(locator: Locator) {
  let previous = await box(locator);
  await expect
    .poll(
      async () => {
        const next = await box(locator);
        const still = Math.abs(next.x - previous.x) < 0.5 && Math.abs(next.y - previous.y) < 0.5;
        previous = next;
        return still;
      },
      { intervals: [60, 60, 100] },
    )
    .toBe(true);
  return previous;
}
async function focusByKeyboard(page: Page, target: Locator, browserName: string) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await target.focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  await expect(target).toBeFocused();
}

/**
 * Số của thẻ (`value`, con trực tiếp của khung thẻ): cỡ đúng `clamp(28px, k% bề rộng nội dung thẻ, max)`; một dòng (cao
 * dưới 1.5 lần cỡ chữ); chữ (đo bằng `Range`) nằm trong viền thẻ, và trong vùng nội dung khi chưa chạm sàn 28px. Trả cỡ
 * chữ.
 */
async function expectFitFigure(value: Locator, fit: { k: number; max: number }, note = '') {
  const m = await value.evaluate((el) => {
    const host = el.parentElement!;
    const cs = getComputedStyle(host);
    const content = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    const inner = {
      left: frame.left + host.clientLeft + parseFloat(cs.paddingLeft),
      right: frame.left + host.clientLeft + host.clientWidth - parseFloat(cs.paddingRight),
    };
    return {
      size: parseFloat(getComputedStyle(el).fontSize),
      height: el.getBoundingClientRect().height,
      whiteSpace: getComputedStyle(el).whiteSpace,
      content,
      text: { left: text.left, right: text.right },
      frame: { left: frame.left, right: frame.right },
      inner,
    };
  });
  const expected = Math.min(fit.max, Math.max(28, (fit.k * m.content) / 100));
  expect(m.size, `${note} cỡ (nội dung thẻ ${m.content}px)`).toBeCloseTo(expected, 0);
  expect(m.whiteSpace, note).toBe('nowrap');
  expect(m.height, `${note} một dòng`).toBeLessThan(m.size * 1.5);
  expect(m.text.left, `${note} mép trái`).toBeGreaterThanOrEqual(m.frame.left - 0.5);
  expect(m.text.right, `${note} mép phải trong viền`).toBeLessThanOrEqual(m.frame.right + 0.5);
  if (m.size > 28.5) expect(m.text.right, `${note} trong vùng nội dung`).toBeLessThanOrEqual(m.inner.right + 0.5);
  return m.size;
}

/** Khung `stat-card` sáng: nền `surface`, viền 1px `border`, bo 24, padding 20, cao ≥ 150; nhãn `body-sm` muted; số co theo thẻ. */
async function expectLightStatCard(card: Locator, palette: Palette, value: Locator) {
  await expect(card).not.toHaveAttribute('data-surface', 'ink');
  await expect(card).toHaveCSS('background-color', palette.surface);
  await expect(card).toHaveCSS('border-top-width', '1px');
  await expect(card).toHaveCSS('border-top-color', palette.border);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('padding-top', '20px');
  await expect(card).toHaveCSS('padding-left', '20px');
  expect((await box(card)).height).toBeGreaterThanOrEqual(150);
  const label = card.locator('> p').first();
  await expect(label).toHaveCSS('font-size', '14px');
  await expect(label).toHaveCSS('color', palette.muted);
  await expect(value).toHaveCSS('color', palette.text);
  await expect(value).toHaveCSS('font-weight', '800');
  const numeric = await value.evaluate((el) => getComputedStyle(el).fontVariantNumeric);
  expect(numeric).toContain('tabular-nums');
  expect(numeric).toContain('lining-nums');
  await expectFitFigure(value, FIGURE_FIT);
}

for (const scheme of ['light', 'dark'] as const) {
  const palette = PALETTE[scheme];

  test.describe(`Story 12.9 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('bộ chọn khoảng: track sunken cao 36 pill; mục ≥ 44 caption-strong; mục chọn mực (tối: chanh), không bóng; aria-pressed; vòng focus 3px', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const track = page.locator('[data-slot="dashboard-range"]');
      await expect(track).toHaveAttribute('role', 'group');
      await expect(track).toHaveCSS('background-color', palette.sunken);
      await expect(track).toHaveCSS('height', '36px');
      expect(await isPill(track)).toBe(true);
      await expect(track.getByRole('button')).toHaveText(['7 ngày', '30 ngày', '90 ngày']);

      for (const label of ['7 ngày', '30 ngày', '90 ngày']) {
        const item = range(page, label);
        expect((await box(item)).width).toBeGreaterThanOrEqual(44);
        await expect(item).toHaveCSS('font-size', '12px');
        await expect(item).toHaveCSS('font-weight', '600');
        expect(await visibleShadows(item)).toEqual([]);
      }
      const selected = range(page, '30 ngày');
      await expect(selected).toHaveAttribute('aria-pressed', 'true');
      await expect(selected).toHaveCSS('background-color', palette.selected.bg);
      await expect(selected).toHaveCSS('color', palette.selected.fg);
      expect(await isPill(selected)).toBe(true);
      await expect(range(page, '7 ngày')).toHaveAttribute('aria-pressed', 'false');
      await expect(range(page, '7 ngày')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(range(page, '7 ngày')).toHaveCSS('color', palette.muted);

      await focusByKeyboard(page, range(page, '7 ngày'), browserName);
      await expect(range(page, '7 ngày')).toHaveCSS('outline-width', '3px');
      await expect(range(page, '7 ngày')).toHaveCSS('outline-offset', '3px');

      // Đổi khoảng: mục chọn chuyển theo, `?ngay=` như code.
      await range(page, '90 ngày').click();
      await expect(page).toHaveURL(new RegExp(`${dashboardPath}\\?ngay=90$`));
      await expect(range(page, '90 ngày')).toHaveCSS('background-color', palette.selected.bg);
      await expect(range(page, '30 ngày')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    });

    test('KPI 1280: hàng 1 bốn cột đều cách 14, Doanh thu là khối mực chiếm 2 cột (số 44px chanh, dòng so kỳ trước ink-foreground); thẻ khác stat-card sáng số 36px; hàng 2 ba cột; một khối mực trong <main>', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const revenue = revenueCard(page);
      await expect(revenueValue(page)).toHaveText('12.500.000đ');
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(1);
      await expect(revenue).toHaveAttribute('data-surface', 'ink');
      await expect(revenue).toHaveCSS('background-color', palette.ink);
      await expect(revenue).toHaveCSS('border-top-width', palette.inkBorderWidth);
      await expect(revenue).toHaveCSS('border-top-color', palette.inkBorderColor);
      await expect(revenue).toHaveCSS('border-top-left-radius', '24px');
      await expect(revenue).toHaveCSS('padding-top', '20px');
      await expect(revenue).toHaveCSS('padding-left', '20px');
      expect((await box(revenue)).height).toBeGreaterThanOrEqual(150);
      await expect(revenue.locator('[data-slot="stat-card-label"]')).toHaveCSS('color', INK_MUTED);
      await expect(revenue.locator('[data-slot="stat-card-label"]')).toHaveCSS('font-size', '14px');
      // Thẻ đủ rộng: đúng cỡ token.
      await expect(revenueValue(page)).toHaveCSS('font-size', '44px');
      await expect(revenueValue(page)).toHaveCSS('color', palette.inkAccent);
      const numeric = await revenueValue(page).evaluate((el) => getComputedStyle(el).fontVariantNumeric);
      expect(numeric).toContain('tabular-nums');
      expect(numeric).toContain('lining-nums');
      // Dòng so kỳ trước trên mực: luôn ink-foreground (cả phần "+25%" lẫn "so với kỳ trước").
      await expect(revenue.locator('[data-slot="dashboard-change"]')).toHaveAttribute('data-direction', 'up');
      await expect(revenue.locator('[data-slot="dashboard-change"]')).toHaveCSS('color', INK_FOREGROUND);
      await expect(revenue.locator('[data-slot="stat-card-caption"]')).toHaveCSS('color', INK_MUTED);
      await expect(revenue.locator('[data-slot="stat-card-caption"]')).toHaveCSS('font-size', '12px');

      for (const slot of lightCards) {
        await expectLightStatCard(metric(page, slot), palette, metricValue(page, slot));
        await expect(metricValue(page, slot), slot).toHaveCSS('font-size', '36px');
      }
      // Chân thẻ: dòng phụ (cả ô Doanh thu) dồn xuống đáy, cách mép dưới đúng viền 1px + padding 20.
      for (const [slot, card] of [
        ['Doanh thu', revenue] as const,
        ...lightCards.map((slot) => [slot, metric(page, slot)] as const),
      ]) {
        const frame = await box(card);
        const caption = await box(card.locator('> p').last());
        expect(frame.y + frame.height - (caption.y + caption.height), slot).toBeCloseTo(1 + 20, 0);
      }

      // Hàng 1: [Doanh thu ×2][Đơn đã thanh toán][Vé đã bán], cột đều, khoảng 14.
      const r = await box(revenue);
      const paid = await box(metric(page, 'metric-paid-orders'));
      const tickets = await box(metric(page, 'metric-tickets'));
      expect(paid.y).toBeCloseTo(r.y, 0);
      expect(tickets.y).toBeCloseTo(r.y, 0);
      expect(paid.x - (r.x + r.width)).toBeCloseTo(KPI_GAP, 0);
      expect(tickets.x - (paid.x + paid.width)).toBeCloseTo(KPI_GAP, 0);
      expect(tickets.width).toBeCloseTo(paid.width, 0);
      expect(r.width).toBeCloseTo(paid.width * 2 + KPI_GAP, 0);
      // Hàng 2 (cách hàng 1 một `section` 24): ba cột đều, khoảng 14.
      const row2 = await Promise.all(['metric-checkin', 'metric-pending', 'metric-review'].map((slot) => box(metric(page, slot))));
      expect(row2[0]!.y - (r.y + r.height)).toBeCloseTo(24, 0);
      for (const cell of row2) expect(cell.y).toBeCloseTo(row2[0]!.y, 0);
      expect(row2[1]!.x - (row2[0]!.x + row2[0]!.width)).toBeCloseTo(KPI_GAP, 0);
      expect(row2[2]!.x - (row2[1]!.x + row2[1]!.width)).toBeCloseTo(KPI_GAP, 0);
      expect(row2[2]!.width).toBeCloseTo(row2[0]!.width, 0);
      expect(row2[2]!.x + row2[2]!.width).toBeCloseTo(tickets.x + tickets.width, 0);

      // Chân thẻ như code: thanh check-in rãnh sunken; "Xem các Đơn này" là text-link; "Xử lý ngay" danger.
      const checkinBar = metric(page, 'metric-checkin').getByRole('progressbar');
      await expect(checkinBar).toHaveCSS('background-color', palette.sunken);
      const pendingLink = metric(page, 'metric-pending').getByRole('link', { name: 'Xem các Đơn này' });
      await expect(pendingLink).toHaveCSS('color', palette.brandText);
      await expect(pendingLink).toHaveCSS('text-decoration-line', 'underline');
      await expect(pendingLink).toHaveCSS('font-size', '14px');
      await expect(metric(page, 'metric-review').getByRole('link', { name: 'Xử lý ngay' })).toHaveCSS(
        'color',
        palette.danger,
      );

      // 90 ngày (Matrix "KPI tối"): ô Doanh thu vẫn là khối mực (tối: viền `ink-border`), số chanh; thẻ khác vẫn sáng.
      await range(page, '90 ngày').click();
      await expect(page).toHaveURL(new RegExp(`${dashboardPath}\\?ngay=90$`));
      await expect(range(page, '90 ngày')).toHaveAttribute('aria-pressed', 'true');
      await expect(revenue).toHaveCSS('background-color', palette.ink);
      await expect(revenue).toHaveCSS('border-top-width', palette.inkBorderWidth);
      await expect(revenueValue(page)).toHaveCSS('color', palette.inkAccent);
      await expect(revenueValue(page)).toHaveCSS('font-size', '44px');
      await expectLightStatCard(metric(page, 'metric-tickets'), palette, metricValue(page, 'metric-tickets'));
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(1);
    });

    test('KPI dưới lg: 900 hai cột, Doanh thu cả hàng, hàng 2 ba cột; 390 hàng 2 một cột; 320 như 390 và không cuộn ngang', async ({
      page,
    }) => {
      await page.setViewportSize(TABLET);
      await openDashboard(page, {
        data: (days) => ({ ...dashboardOf(days), totals: { revenue: 1_234_567_890, paidOrders: 123_456, ticketsSold: 234_567 } }),
      });
      await expect(revenueValue(page)).toHaveText('1.234.567.890đ');

      const measure = async () => ({
        revenue: await box(revenueCard(page)),
        paid: await box(metric(page, 'metric-paid-orders')),
        tickets: await box(metric(page, 'metric-tickets')),
        row2: await Promise.all(['metric-checkin', 'metric-pending', 'metric-review'].map((slot) => box(metric(page, slot)))),
      });

      // 900: hàng 1 hai cột, Doanh thu cả hàng; hàng 2 ba cột.
      let m = await measure();
      expect(m.revenue.width).toBeCloseTo(m.paid.width * 2 + KPI_GAP, 0);
      expect(m.paid.x).toBeCloseTo(m.revenue.x, 0);
      expect(m.paid.y - (m.revenue.y + m.revenue.height)).toBeCloseTo(KPI_GAP, 0);
      expect(m.tickets.y).toBeCloseTo(m.paid.y, 0);
      expect(m.tickets.x - (m.paid.x + m.paid.width)).toBeCloseTo(KPI_GAP, 0);
      for (const cell of m.row2) expect(cell.y).toBeCloseTo(m.row2[0]!.y, 0);
      expect(m.row2[1]!.x - (m.row2[0]!.x + m.row2[0]!.width)).toBeCloseTo(KPI_GAP, 0);

      // 390 và 320: hàng 1 như trên; hàng 2 một cột (dưới `sm`), khoảng 14; không cuộn ngang.
      for (const size of [PHONE, NARROW]) {
        await page.setViewportSize(size);
        await expect
          .poll(async () => (await box(metric(page, 'metric-pending'))).x)
          .toBeCloseTo((await box(metric(page, 'metric-checkin'))).x, 0);
        m = await measure();
        expect(m.revenue.width).toBeCloseTo(m.paid.width * 2 + KPI_GAP, 0);
        expect(m.tickets.y).toBeCloseTo(m.paid.y, 0);
        expect(m.tickets.x - (m.paid.x + m.paid.width)).toBeCloseTo(KPI_GAP, 0);
        for (const cell of m.row2) expect(cell.width).toBeCloseTo(m.revenue.width, 0);
        expect(m.row2[1]!.y - (m.row2[0]!.y + m.row2[0]!.height)).toBeCloseTo(KPI_GAP, 0);
        expect(m.row2[2]!.y - (m.row2[1]!.y + m.row2[1]!.height)).toBeCloseTo(KPI_GAP, 0);
        await expectFitFigure(revenueValue(page), FIGURE_LG_FIT, String(size.width));
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      }
    });

    test('số dài, thẻ hẹp: Doanh thu "1.250.000.000đ" và số đếm "123.456" luôn một dòng, không ra khỏi viền thẻ ở 320, 390, 768, 1024, 1100, 1280; cỡ co theo thẻ, sàn 28px; 1280 đúng cỡ token', async ({
      page,
    }) => {
      await page.setViewportSize(NARROW);
      await openDashboard(page, {
        openReviews: 123_456,
        data: (days) => ({
          ...dashboardOf(days),
          totals: { revenue: 1_250_000_000, paidOrders: 123_456, ticketsSold: 123_456 },
          pendingOrders: 123_456,
        }),
      });
      await expect(revenueValue(page)).toHaveText('1.250.000.000đ');
      for (const slot of ['metric-paid-orders', 'metric-tickets', 'metric-pending', 'metric-review']) {
        await expect(metricValue(page, slot), slot).toHaveText('123.456');
      }

      for (const width of [320, 390, 768, 1024, 1100, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
        const revenueSize = await expectFitFigure(revenueValue(page), FIGURE_LG_FIT, `${width} Doanh thu`);
        const sizes = [];
        for (const slot of lightCards) {
          sizes.push(await expectFitFigure(metricValue(page, slot), FIGURE_FIT, `${width} ${slot}`));
        }
        if (width === 1280) {
          expect(revenueSize).toBe(44);
          for (const size of sizes) expect(size).toBe(36);
        }
        expect(await horizontalOverflow(page), String(width)).toBeLessThanOrEqual(0);
      }
      // Chuỗi không đổi.
      await expect(revenueValue(page)).toHaveText('1.250.000.000đ');
      await expect(metricValue(page, 'metric-tickets')).toHaveText('123.456');
    });

    test('dòng so kỳ trước trên thẻ sáng: giảm ↘ danger, "Mới" ↗ success, tăng ↗ success, "0%" gạch ngang muted, "Chưa có số liệu kỳ trước" không mũi tên', async ({
      page,
    }) => {
      let flat = false;
      await openDashboard(page, {
        data: (days) =>
          flat
            ? {
                ...dashboardOf(days),
                totals: { revenue: 12_500_000, paidOrders: 60, ticketsSold: 0 },
                previous: { revenue: 10_000_000, paidOrders: 60, ticketsSold: 0 },
              }
            : dashboardOf(days),
      });
      const arrow = (slot: string) => change(page, slot).locator('svg');
      await expect(change(page, 'metric-paid-orders')).toHaveText('−20%');
      await expect(change(page, 'metric-paid-orders')).toHaveCSS('color', palette.danger);
      await expect(arrow('metric-paid-orders')).toHaveClass(/lucide-arrow-down-right/);
      await expect(change(page, 'metric-tickets')).toHaveText('Mới');
      await expect(change(page, 'metric-tickets')).toHaveCSS('color', palette.success);
      await expect(arrow('metric-tickets')).toHaveClass(/lucide-arrow-up-right/);
      // "so với kỳ trước" là caption muted.
      const caption = metric(page, 'metric-paid-orders').locator('p').last();
      await expect(caption).toContainText('so với kỳ trước');
      await expect(caption).toHaveCSS('font-size', '12px');
      await expect(caption).toHaveCSS('color', palette.muted);

      flat = true;
      await range(page, '7 ngày').click();
      await expect(change(page, 'metric-paid-orders')).toHaveText('0%');
      await expect(change(page, 'metric-paid-orders')).toHaveAttribute('data-direction', 'flat');
      await expect(change(page, 'metric-paid-orders')).toHaveCSS('color', palette.muted);
      await expect(arrow('metric-paid-orders')).toHaveClass(/lucide-minus/);
      await expect(change(page, 'metric-tickets')).toHaveCount(0);
      await expect(metric(page, 'metric-tickets')).toContainText('Chưa có số liệu kỳ trước');
      await expect(metric(page, 'metric-tickets').locator('svg')).toHaveCount(0);
      // Doanh thu tăng (+25%) trên mực: vẫn ink-foreground.
      await expect(revenueCard(page).locator('[data-slot="dashboard-change"]')).toHaveCSS('color', INK_FOREGROUND);

      // Tăng trên thẻ sáng: ↗ success.
      flat = false;
      await openDashboard(page, {
        data: (days) => ({ ...dashboardOf(days), totals: { ...dashboardOf(days).totals, paidOrders: 72 } }),
      });
      await expect(change(page, 'metric-paid-orders')).toHaveText('+20%');
      await expect(change(page, 'metric-paid-orders')).toHaveCSS('color', palette.success);
      await expect(arrow('metric-paid-orders')).toHaveClass(/lucide-arrow-up-right/);
    });

    test('biểu đồ: vùng vẽ 230, đáy 1.5px chart-axis, lưới liền chart-grid, cột chart-bar bo trên 8 (sáng có mép mực 2px); câu nhắc và trục y caption muted', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      await expect(bars(page)).toHaveCount(30);
      const plot = chart(page).locator('[data-slot="revenue-chart-plot"]');
      await expect(plot).toHaveCSS('height', '230px');
      await expect(plot).toHaveCSS('border-bottom-style', 'solid');
      await expect(plot).toHaveCSS('border-bottom-color', palette.chart.axis);
      // `border-b-[1.5px]`: WebKit giữ 1.5px; Chromium làm tròn độ dày viền xuống điểm ảnh CSS nguyên (1px).
      const axis = parseFloat(await plot.evaluate((el) => getComputedStyle(el).borderBottomWidth));
      expect(axis).toBeGreaterThanOrEqual(1);
      expect(axis).toBeLessThanOrEqual(1.5);
      const grid = plot.locator('> span');
      await expect(grid).toHaveCount(2);
      for (const line of await grid.all()) {
        await expect(line).toHaveCSS('border-top-style', 'solid');
        await expect(line).toHaveCSS('border-top-width', '1px');
        await expect(line).toHaveCSS('border-top-color', palette.chart.grid);
      }

      const fill = bar(page, '2026-11-12').locator('> span').nth(1);
      await expect(fill).toHaveCSS('background-color', palette.chart.bar);
      await expect(fill).toHaveCSS('border-top-left-radius', '8px');
      await expect(fill).toHaveCSS('border-top-right-radius', '8px');
      await expect(fill).toHaveCSS('border-bottom-left-radius', '0px');
      expect(await visibleShadows(fill)).toEqual(palette.chart.edge ? [`${BAR_EDGE} 0px 2px 0px 0px inset`] : []);

      await expect(hint(page)).toHaveAttribute('aria-hidden', 'true');
      await expect(hint(page)).toHaveCSS('font-size', '12px');
      await expect(hint(page)).toHaveCSS('color', palette.muted);
      const yAxis = chart(page).locator('[aria-hidden="true"] > div').first();
      await expect(yAxis).toContainText('2,5 tr');
      await expect(yAxis).toHaveCSS('font-size', '12px');
      await expect(yAxis).toHaveCSS('color', palette.muted);
      await expect(yAxis).toHaveCSS('text-align', 'right');
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('cột đang trỏ: viền mực 2px, dải chart-band, nhãn ngày đậm màu chữ; tooltip chart-tooltip 10×14 bo 16 không bóng, số 20px chanh, chữ phụ ink-muted; lật ở mép phải', async ({
        page,
      }) => {
        await page.setViewportSize(DESKTOP);
        await openDashboard(page);
        await expect(bars(page)).toHaveCount(30);
        const ticks = chart(page).locator('[data-slot="revenue-chart-plot"] + div > span');
        const tick = (label: string) => ticks.filter({ hasText: new RegExp(`^${label}$`) });
        await expect(tick('30/11')).toHaveCSS('font-weight', '500');
        await expect(tick('30/11')).toHaveCSS('color', palette.muted);
        await expect(tick('30/11')).toHaveCSS('font-size', '12px');

        await bar(page, '2026-11-30').hover();
        await expectTooltip(page, '30/11', '2.500.000đ', '4 Đơn · 9 Vé');
        const active = bar(page, '2026-11-30');
        await expect(active).toHaveAttribute('data-active', 'true');
        expect(await visibleShadows(active.locator('> span').nth(1))).toEqual([`${BAR_EDGE} 0px 0px 0px 2px inset`]);
        const band = active.locator('> span').first();
        await expect(band).toHaveCSS('background-color', palette.chart.band);
        await expect(band).toHaveCSS('opacity', '1');
        await expect(bar(page, '2026-11-12').locator('> span').first()).toHaveCSS('opacity', '0');
        await expect(tick('30/11')).toHaveCSS('font-weight', '700');
        await expect(tick('30/11')).toHaveCSS('color', palette.text);
        await expect(tick('01/11')).toHaveCSS('font-weight', '500');

        const tip = tooltip(page);
        await expect(tip).toHaveCSS('background-color', palette.chart.tooltip);
        await expect(tip).toHaveCSS('padding-top', '10px');
        await expect(tip).toHaveCSS('padding-bottom', '10px');
        await expect(tip).toHaveCSS('padding-left', '14px');
        await expect(tip).toHaveCSS('padding-right', '14px');
        await expect(tip).toHaveCSS('border-top-left-radius', '16px');
        expect(await visibleShadows(tip)).toEqual([]);
        const [date, amount, counts] = await tip.locator('> span').all();
        await expect(amount!).toHaveCSS('font-size', '20px');
        await expect(amount!).toHaveCSS('color', palette.inkAccent);
        for (const sub of [date!, counts!]) {
          await expect(sub).toHaveCSS('font-size', '12px');
          await expect(sub).toHaveCSS('color', INK_MUTED);
        }
        // Lật ở mép phải: tooltip nằm bên trái cột cuối, trong biểu đồ.
        const last = await box(active);
        const flipped = await box(tip);
        expect(flipped.x + flipped.width).toBeLessThanOrEqual(last.x + last.width);
        const plot = await box(chart(page).locator('[data-slot="revenue-chart-plot"]'));
        expect(flipped.y).toBeGreaterThanOrEqual(plot.y);
        expect(flipped.y + flipped.height).toBeLessThanOrEqual(plot.y + plot.height);

        // Cột không có nhãn trên trục (12/11): cột vẫn viền 2px, không nhãn nào đậm.
        await bar(page, '2026-11-12').hover();
        await expectTooltip(page, '12/11', '1.200.000đ', '3 Đơn · 5 Vé');
        expect(await visibleShadows(bar(page, '2026-11-12').locator('> span').nth(1))).toEqual([
          `${BAR_EDGE} 0px 0px 0px 2px inset`,
        ]);
        expect(await visibleShadows(active.locator('> span').nth(1))).toEqual(
          palette.chart.edge ? [`${BAR_EDGE} 0px 2px 0px 0px inset`] : [],
        );
        await expect(tick('30/11')).toHaveCSS('font-weight', '500');

        // Mục chưa chọn của bộ chọn khoảng: rê chuột → chữ màu chữ.
        await range(page, '7 ngày').hover();
        await expect(range(page, '7 ngày')).toHaveCSS('color', palette.text);
      });

      test('rê sát đỉnh và sát đáy vùng vẽ: tooltip (cao 88) vẫn nằm trọn trong vùng vẽ; tooltip rộng nhất (số tiền tỷ) không tràn mép phải', async ({
        page,
      }) => {
        await page.setViewportSize(DESKTOP);
        /** Các ngày 20/11–29/11 bán 1 tỷ: tooltip rộng nhất, quanh chỗ tooltip bắt đầu lật. */
        const BILLION_DAYS = Array.from({ length: 10 }, (_, i) => `2026-11-${20 + i}`);
        await openDashboard(page, {
          data: (days) => {
            const data = dashboardOf(days);
            for (const day of data.daily) {
              if (BILLION_DAYS.includes(day.date)) Object.assign(day, { revenue: 1_000_000_000, paidOrders: 400, ticketsSold: 900 });
            }
            return data;
          },
        });
        await expect(bars(page)).toHaveCount(30);
        const plot = chart(page).locator('[data-slot="revenue-chart-plot"]');
        const plotBox = await box(plot);
        const target = bar(page, '2026-11-12');
        const targetBox = await box(target);
        for (const y of [1, targetBox.height / 2, targetBox.height - 1]) {
          await target.hover({ position: { x: targetBox.width / 2, y } });
          await expectTooltip(page, '12/11', '1.200.000đ', '3 Đơn · 5 Vé');
          await expect(tooltip(page)).toHaveCSS('opacity', '1');
          const tip = await settledBox(tooltip(page));
          expect(tip.height).toBeCloseTo(88, 0);
          expect(tip.y, `y=${y}`).toBeGreaterThanOrEqual(plotBox.y - 0.5);
          expect(tip.y + tip.height, `y=${y}`).toBeLessThanOrEqual(plotBox.y + plotBox.height + 0.5);
        }

        // Số tiền tỷ: tooltip rộng nhất (≤ `TOOLTIP_ROOM` 173); lật hay không, tooltip không vượt mép vùng vẽ.
        for (const date of BILLION_DAYS) {
          await bar(page, date).hover();
          await expectTooltip(page, `${date.slice(8)}/11`, '1.000.000.000đ', '400 Đơn · 900 Vé');
          await expect(tooltip(page)).toHaveCSS('opacity', '1');
          const tip = await settledBox(tooltip(page));
          expect(tip.width, date).toBeLessThanOrEqual(173);
          expect(tip.x, date).toBeGreaterThanOrEqual(plotBox.x - 0.5);
          expect(tip.x + tip.width, date).toBeLessThanOrEqual(plotBox.x + plotBox.width + 0.5);
        }

        // Sát ngưỡng lật, trên một ngày 1 tỷ: bên phải con trỏ thiếu đúng 1px cho `TOOLTIP_GAP` 14 + bề rộng tooltip thật.
        // Tooltip phải lật sang trái; nếu `TOOLTIP_ROOM` nhỏ hơn bề rộng thật, tooltip không lật và tràn mép phải.
        const widest = (await settledBox(tooltip(page))).width;
        const x = plotBox.width - (14 + widest) + 1;
        const date = `2026-11-${String(Math.floor((x / plotBox.width) * 30) + 1).padStart(2, '0')}`;
        expect(BILLION_DAYS).toContain(date);
        await plot.hover({ position: { x, y: plotBox.height / 2 } });
        await expectTooltip(page, `${date.slice(8)}/11`, '1.000.000.000đ', '400 Đơn · 900 Vé');
        const edge = await settledBox(tooltip(page));
        expect(edge.width).toBeCloseTo(widest, 0);
        expect(edge.x + edge.width).toBeLessThanOrEqual(plotBox.x + plotBox.width);
      });
    });

    test('card danh sách bo 24 hairline; "Xem tất cả Đơn" là text-link brand-text gạch chân, không mũi tên; dòng phụ Đơn caption muted', async ({
      page,
    }) => {
      await page.clock.install({ time: NOW });
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      for (const slot of ['dashboard-top-events', 'dashboard-recent-orders', 'dashboard-revenue']) {
        const card = page.locator(`[data-slot="${slot}"]`);
        await expect(card).toHaveCSS('background-color', palette.surface);
        await expect(card).toHaveCSS('border-top-left-radius', '24px');
        expect(await visibleShadows(card)).toEqual([`${palette.border} 0px 0px 0px 1px`]);
      }
      // Hai card danh sách cách nhau 14 như hàng KPI.
      const top = await box(page.locator('[data-slot="dashboard-top-events"]'));
      const recentBox = await box(page.locator('[data-slot="dashboard-recent-orders"]'));
      expect(recentBox.x - (top.x + top.width)).toBeCloseTo(KPI_GAP, 0);
      const recent = page.locator('[data-slot="dashboard-recent-orders"]');
      const all = recent.getByRole('link', { name: 'Xem tất cả Đơn' });
      await expect(all).toHaveText('Xem tất cả Đơn');
      await expect(all.locator('svg')).toHaveCount(0);
      await expect(all).toHaveCSS('color', palette.brandText);
      await expect(all).toHaveCSS('text-decoration-line', 'underline');
      await expect(all).toHaveCSS('font-size', '14px');
      await expect(all).toHaveCSS('font-weight', '600');
      const subline = recent
        .locator('[data-slot="dashboard-recent-order"]')
        .first()
        .getByText('TK8F3Q2AXM · Giải cờ nhanh mùa đông · 2 Vé · 08:12');
      await expect(subline).toHaveCSS('font-size', '12px');
      await expect(subline).toHaveCSS('color', palette.muted);
      // "Sự kiện bán chạy": dòng phụ caption muted.
      const topSub = page.locator('[data-slot="top-event"]').first().getByText('20 Đơn · 45 Vé');
      await expect(topSub).toHaveCSS('font-size', '12px');
      await expect(topSub).toHaveCSS('color', palette.muted);
    });

    test('đang tải: khung chờ gồm hàng KPI (ô đầu rộng gấp đôi) và khối biểu đồ, bo 24', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await openDashboard(page, {
        handlers: {
          [DASHBOARD_KEY]: async () => {
            await held;
            return { status: 200, body: dashboardOf(30) };
          },
        },
      });
      const skeleton = page.locator('[data-slot="dashboard-skeleton"]');
      await expect(skeleton).toBeVisible();
      const row = skeleton.locator('> div').first();
      const cells = row.locator('> *');
      await expect(cells).toHaveCount(3);
      const [first, second, third] = await Promise.all([box(cells.nth(0)), box(cells.nth(1)), box(cells.nth(2))]);
      expect(first.width).toBeCloseTo(second.width * 2 + KPI_GAP, 0);
      expect(third.width).toBeCloseTo(second.width, 0);
      expect(second.x - (first.x + first.width)).toBeCloseTo(KPI_GAP, 0);
      expect(first.height).toBeGreaterThanOrEqual(150);
      for (const cell of await cells.all()) await expect(cell).toHaveCSS('border-top-left-radius', '24px');
      const chartBlock = skeleton.locator('> div').nth(1);
      await expect(chartBlock).toHaveCSS('border-top-left-radius', '24px');

      release();
      await expect(revenueValue(page)).toHaveText('12.500.000đ');
      await expect(skeleton).toHaveCount(0);
    });

    test('chưa có Đơn: KPI vẫn hiện ("0đ", "0", "Chưa có số liệu kỳ trước", "—") + empty-state bo 24 với "Xem Sự kiện" button-secondary', async ({
      page,
    }) => {
      await openDashboard(page, { data: (days) => emptyOrganizationDashboard(days), openReviews: 0 });
      await expect(revenueValue(page)).toHaveText('0đ');
      await expect(revenueCard(page)).toHaveCSS('background-color', palette.ink);
      await expect(revenueCard(page).locator('[data-slot="stat-card-caption"]')).toHaveText('Chưa có số liệu kỳ trước');
      await expect(metricValue(page, 'metric-paid-orders')).toHaveText('0');
      await expect(metricValue(page, 'metric-checkin')).toHaveText('—');
      await expectLightStatCard(metric(page, 'metric-tickets'), palette, metricValue(page, 'metric-tickets'));

      const empty = view(page).locator('[data-slot="empty-state"]');
      await expect(empty).toContainText('Chưa có số liệu bán vé.');
      await expect(empty).toHaveCSS('background-color', palette.surface);
      await expect(empty).toHaveCSS('border-top-left-radius', '24px');
      const cta = empty.getByRole('link', { name: 'Xem Sự kiện' });
      await expect(cta).toHaveCSS('background-color', palette.surface);
      await expect(cta).toHaveCSS('border-top-width', '1px');
      await expect(cta).toHaveCSS('color', palette.text);
      await expect(page.locator('main [data-surface="ink"]')).toHaveCount(1);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-b: bộ chọn khoảng (`segmented-control`, có `transition-colors`). Màu vòng đặt sẵn `--ring` cho mọi phần
// tử nên Tab tới mục thì vòng đúng màu ngay (đo ở 0ms: không có chuyển màu `outline-color` nào đang chạy).
// `forced-colors`: mục chọn nền `Highlight` chữ `HighlightText`, mục khác theo màu hệ thống; chế độ thường không đổi.
// ---------------------------------------------------------------------------------------------------------------

const RING_1214B = { light: 'rgb(74, 102, 0)', dark: 'rgb(210, 255, 63)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  const palette = PALETTE[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Tab tới mục của bộ chọn khoảng: outline-color là --ring ngay lúc focus (0ms), không chuyển từ màu chữ', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      for (const label of ['7 ngày', '30 ngày', '90 ngày']) {
        const item = range(page, label);
        // Chưa focus: màu vòng đã là `--ring` (vòng chưa vẽ vì `outline-style: none`).
        await expect(item).toHaveCSS('outline-style', 'none');
        await expect(item).toHaveCSS('outline-color', RING_1214B[scheme]);
        await item.focus();
        await page.keyboard.press(`${alt}Shift+Tab`);
        await page.keyboard.press(`${alt}Tab`);
        const now = await item.evaluate((el) => ({
          focused: el === document.activeElement && el.matches(':focus-visible'),
          style: getComputedStyle(el).outlineStyle,
          color: getComputedStyle(el).outlineColor,
          transitions: el.getAnimations().map((a) => (a as CSSTransition).transitionProperty),
        }));
        expect(now, label).toEqual({ focused: true, style: 'solid', color: RING_1214B[scheme], transitions: [] });
        await expect(item).toHaveCSS('outline-width', '3px');
        await expect(item).toHaveCSS('outline-offset', '3px');
      }
    });

    test('forced-colors: mục chọn nền Highlight chữ HighlightText; mục khác nền trong suốt; chế độ thường trước và sau như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const selected = range(page, '30 ngày');
      const other = range(page, '7 ngày');
      await expect(selected).toHaveAttribute('aria-pressed', 'true');
      const before = { selected: await computed(selected, PAINT_PROPS), other: await computed(other, PAINT_PROPS) };
      expect(before.selected['background-color']).toBe(palette.selected.bg);
      expect(before.selected.color).toBe(palette.selected.fg);
      expect(before.other['background-color']).toBe('rgba(0, 0, 0, 0)');
      expect(before.other.color).toBe(palette.muted);

      await page.emulateMedia({ forcedColors: 'active' });
      await expect(selected).toHaveCSS('background-color', await systemColor(page, 'Highlight'));
      await expect(selected).toHaveCSS('color', await systemColor(page, 'HighlightText'));
      // Nền trong suốt vẫn trong suốt (trình duyệt chỉ đổi kênh màu sang `Canvas`, giữ alpha 0).
      await expect(other).toHaveCSS('background-color', /^rgba\(\d+, \d+, \d+, 0\)$/);
      await expect(other).not.toHaveCSS('color', await systemColor(page, 'HighlightText'));

      await page.emulateMedia({ forcedColors: 'none' });
      const after = { selected: await computed(selected, PAINT_PROPS), other: await computed(other, PAINT_PROPS) };
      expect(after).toEqual(before);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-c:
//   - Tooltip biểu đồ doanh thu kẹp trong vùng vẽ (`clamp` trên chuỗi `transform`, giữ luật lật): ở 320 và 390, mọi ngày
//     ≥ 1 tỷ đ (tooltip rộng nhất, ~173px), chạm cột đầu, cột giữa, cột cuối thì tooltip nằm trọn trong vùng vẽ và trang
//     không cuộn ngang (`scrollWidth` bằng bề rộng màn). Vùng vẽ hẹp thì tooltip có thể đè cột đang chạm (Design Notes).
//     Cỡ chữ gốc 200% (390): tooltip đo bằng px như chữ của nó nên vẫn vừa vùng vẽ, kẹp giữ được.
//   - Luật lật vẫn chạy dưới phép kẹp (desktop, chuột): ở cột cuối và ở cột sát ngưỡng lật (như test rê sát đỉnh), tooltip
//     nằm bên trái con trỏ (mép phải ≤ con trỏ − 14). Kẹp không che được lỗi lật: tooltip không lật thì bị kẹp vào mép
//     phải vùng vẽ, nằm đè lên con trỏ.
//   - Hover mục `segmented-control`: transition màu 150ms `ease-out` (`--default-transition-timing-function`).
// ---------------------------------------------------------------------------------------------------------------

/** Mọi ngày ≥ 1 tỷ đ. */
function billionDays1214c(days: number): Dashboard {
  const data = dashboardOf(days);
  data.daily.forEach((day, i) =>
    Object.assign(day, { revenue: 1_000_000_000 + i * 10_000_000, paidOrders: 12, ticketsSold: 30 }),
  );
  return data;
}

const roundBox1214c = async (locator: Locator) => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { left: Math.round(x), top: Math.round(y), right: Math.round(x + width), bottom: Math.round(y + height) };
};

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('tooltip 320 và 390, ngày ≥ 1 tỷ đ: chạm cột đầu, giữa, cuối → tooltip nằm trọn trong vùng vẽ; trang không cuộn ngang', async ({
      page,
    }) => {
      for (const size of [NARROW, PHONE]) {
        await page.setViewportSize(size);
        await openDashboard(page, { data: billionDays1214c });
        await expect(bars(page)).toHaveCount(30);
        for (const index of [0, 15, 29]) {
          await bars(page).nth(index).tap();
          await expect(tooltip(page)).toHaveAttribute('data-state', 'open');
          await expect(tooltip(page)).toContainText(`${1_000 + index * 10}.000.000đ`.replace(/^(\d)(\d{3})/, '$1.$2'));
          await tooltip(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
          // Chạm cuộn trang tới cột: đo vùng vẽ và tooltip cùng lúc.
          const plot = await roundBox1214c(chart(page).locator('[data-slot="revenue-chart-plot"]'));
          const tip = await roundBox1214c(tooltip(page));
          const note = `${size.width}px, cột ${index + 1}`;
          expect(tip.left, note).toBeGreaterThanOrEqual(plot.left);
          expect(tip.right, note).toBeLessThanOrEqual(plot.right);
          expect(tip.top, note).toBeGreaterThanOrEqual(plot.top);
          expect(tip.bottom, note).toBeLessThanOrEqual(plot.bottom);
          expect(await horizontalOverflow(page), note).toBe(0);
        }
      }
    });

    test('tooltip ở cỡ chữ gốc 200% (390), ngày ≥ 1 tỷ đ: chạm cột đầu, giữa, cuối → tooltip nằm trọn trong vùng vẽ; trang không cuộn ngang', async ({
      page,
    }) => {
      await page.setViewportSize(PHONE);
      await openDashboard(page, { data: billionDays1214c });
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await expect(page.locator('html')).toHaveCSS('font-size', '32px');
      await expect(bars(page)).toHaveCount(30);
      for (const index of [0, 15, 29]) {
        await bars(page).nth(index).tap();
        await expect(tooltip(page)).toHaveAttribute('data-state', 'open');
        await tooltip(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
        const plot = await roundBox1214c(chart(page).locator('[data-slot="revenue-chart-plot"]'));
        const tip = await roundBox1214c(tooltip(page));
        const note = `200%, cột ${index + 1}`;
        expect(tip.left, note).toBeGreaterThanOrEqual(plot.left);
        expect(tip.right, note).toBeLessThanOrEqual(plot.right);
        expect(tip.top, note).toBeGreaterThanOrEqual(plot.top);
        expect(tip.bottom, note).toBeLessThanOrEqual(plot.bottom);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), note).toBe(PHONE.width);
      }
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('luật lật dưới phép kẹp (1280): cột cuối và cột sát ngưỡng lật → tooltip bên trái con trỏ (mép phải ≤ con trỏ − 14)', async ({
        page,
      }) => {
        await page.setViewportSize(DESKTOP);
        // Như test "rê sát đỉnh và sát đáy vùng vẽ": các ngày 20/11–29/11 bán 1 tỷ (tooltip rộng nhất).
        const BILLION_DAYS = Array.from({ length: 10 }, (_, i) => `2026-11-${20 + i}`);
        await openDashboard(page, {
          data: (days) => {
            const data = dashboardOf(days);
            for (const day of data.daily) {
              if (BILLION_DAYS.includes(day.date)) {
                Object.assign(day, { revenue: 1_000_000_000, paidOrders: 400, ticketsSold: 900 });
              }
            }
            return data;
          },
        });
        await expect(bars(page)).toHaveCount(30);
        const plot = chart(page).locator('[data-slot="revenue-chart-plot"]');
        const plotBox = await box(plot);
        // Chờ transition vị trí (150ms) chạy xong rồi mới đo: `getAnimations()` tính style nên thấy cả transition vừa khởi.
        const restingBox = async () => {
          await tooltip(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
          return box(tooltip(page));
        };

        // Cột cuối: con trỏ ở giữa cột.
        const last = await box(bar(page, '2026-11-30'));
        await bar(page, '2026-11-30').hover();
        await expectTooltip(page, '30/11', '2.500.000đ', '4 Đơn · 9 Vé');
        const atLast = await restingBox();
        expect(atLast.x + atLast.width, 'cột cuối').toBeLessThanOrEqual(last.x + last.width / 2 - 14 + 0.5);

        // Sát ngưỡng lật: bên phải con trỏ thiếu đúng 1px cho 14 + bề rộng tooltip tỷ.
        await bar(page, '2026-11-25').hover();
        await expectTooltip(page, '25/11', '1.000.000.000đ', '400 Đơn · 900 Vé');
        const widest = (await restingBox()).width;
        const x = plotBox.width - (14 + widest) + 1;
        const date = `2026-11-${String(Math.floor((x / plotBox.width) * 30) + 1).padStart(2, '0')}`;
        expect(BILLION_DAYS).toContain(date);
        await plot.hover({ position: { x, y: plotBox.height / 2 } });
        await expectTooltip(page, `${date.slice(8)}/11`, '1.000.000.000đ', '400 Đơn · 900 Vé');
        const edge = await restingBox();
        expect(edge.x + edge.width, 'sát ngưỡng').toBeLessThanOrEqual(plotBox.x + x - 14 + 0.5);
      });

      test('hover mục bộ chọn khoảng: transition màu 150ms ease-out chạy', async ({ page }) => {
        await page.setViewportSize(DESKTOP);
        await openDashboard(page);
        const item = range(page, '7 ngày');
        await expect(item).toHaveAttribute('aria-pressed', 'false');
        await expect(item).toHaveCSS('transition-timing-function', 'cubic-bezier(0, 0, 0.2, 1)');
        await expect(item).toHaveCSS('transition-duration', '0.15s');
        await item.evaluate((el) => {
          const runs: string[] = [];
          el.addEventListener('transitionrun', (event) => runs.push((event as TransitionEvent).propertyName));
          Object.assign(window, { __runs: runs });
        });
        await item.hover();
        const runs = () => page.evaluate(() => (window as unknown as { __runs: string[] }).__runs);
        await expect.poll(runs).toContain('color');
      });
    });
  });
}
