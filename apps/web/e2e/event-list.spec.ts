import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { me, mockIdentityApi } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID, saleStatus } from './organizer-mock';

/*
 * Danh sách Sự kiện ở trang chủ BTC (14/12/2026, mock `mockups/key-event-list.html` phương án B) với API giả: lưới thẻ
 * ảnh bìa chia nhóm Sắp diễn ra · Nháp · Đã kết thúc (thu gọn khi còn nhóm khác), đếm ngược, địa điểm, đã bán/sức chứa
 * và doanh thu từ `GET …/event-sales` (chỉ Sự kiện có trong response), lối tắt sao chép link / xem trang công khai.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const base = `/btc/${ORG_ID}`;

const SOON_ID = '019a3b2c-0901-7abc-8def-0123456789ab';
const LATER_ID = '019a3b2c-0902-7abc-8def-0123456789ab';
const DRAFT_ID = '019a3b2c-0903-7abc-8def-0123456789ab';
const ENDED_ID = '019a3b2c-0904-7abc-8def-0123456789ab';

const DAY = 24 * 60 * 60 * 1000;
const isoIn = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const summary = (
  id: string,
  name: string,
  {
    status = 'published',
    startsIn = 5,
    days = 0,
    venue = null,
  }: { status?: string; startsIn?: number; days?: number; venue?: string | null } = {},
) => ({
  id,
  slug: `su-kien-${id.slice(9, 13)}`,
  name,
  status,
  startsAt: isoIn(startsIn),
  endsAt: isoIn(startsIn + days),
  effectiveEndAt: isoIn(startsIn + days + 1),
  imageUrl: null,
  venue,
  payoutAccountId: null,
});

// API trả mới tạo trước: thứ tự này khác thứ tự hiện (theo ngày diễn ra).
const EVENTS = [
  summary(LATER_ID, 'Giao lưu cờ chớp cuối năm', { startsIn: 12.5 }),
  summary(DRAFT_ID, 'Workshop khai cuộc', { status: 'draft', startsIn: 30 }),
  summary(ENDED_ID, 'Giải cờ tháng trước', { startsIn: -30 }),
  summary(SOON_ID, 'Giải cờ vua tháng 12', { startsIn: 3.5, days: 17, venue: 'Nhà văn hóa Quận 3' }),
];

async function openList(page: Page, { sales = [] as unknown[] } = {}) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: EVENTS }),
    [`GET /orgs/${ORG_ID}/event-sale-status`]: () => ({
      status: 200,
      body: { events: [saleStatus(SOON_ID), saleStatus(LATER_ID, 'paused'), saleStatus(ENDED_ID, 'ended')] },
    }),
    [`GET /orgs/${ORG_ID}/event-sales`]: () => ({ status: 200, body: { events: sales } }),
  });
  await page.goto(base);
  await expect(page.getByRole('heading', { name: 'Sự kiện', level: 1 })).toBeVisible();
}

const group = (page: Page, key: string) => page.locator(`[data-slot="event-group"][data-group="${key}"]`);
const card = (page: Page, name: string) => page.locator('li', { has: page.locator('[data-slot="event-card"]', { hasText: name }) });

test('chia nhóm theo trạng thái, xếp theo ngày diễn ra; Đã kết thúc thu gọn rồi mở được', async ({ page }) => {
  await openList(page);
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true })).toBeVisible();
  await expect(group(page, 'upcoming').getByRole('heading', { level: 2 })).toHaveText('Sắp diễn ra');
  await expect(group(page, 'upcoming').locator('[data-slot="event-card"]')).toHaveText([
    /Giải cờ vua tháng 12/,
    /Giao lưu cờ chớp cuối năm/,
  ]);
  await expect(group(page, 'draft').locator('[data-slot="event-card"]')).toHaveText([/Workshop khai cuộc/]);

  const ended = group(page, 'ended');
  const toggle = ended.getByRole('button', { name: 'Hiện' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(ended.locator('[data-slot="event-card"]')).toHaveCount(0);
  await toggle.click();
  await expect(ended.getByRole('button', { name: 'Ẩn' })).toHaveAttribute('aria-expanded', 'true');
  await expect(ended.locator('[data-slot="event-card"]')).toHaveText([/Giải cờ tháng trước/]);
  await expect(ended.locator('[data-slot="status-badge"]')).toHaveText('Đã kết thúc');
});

test('thẻ: đếm ngược, địa điểm, nhãn trạng thái trên ảnh; Nháp ghi "Chưa mở bán", không có lối tắt', async ({ page }) => {
  await openList(page);
  const soon = card(page, 'Giải cờ vua tháng 12');
  await expect(soon.locator('[data-slot="event-card-countdown"]')).toHaveText(/^Còn [34] ngày$/);
  await expect(soon.locator('[data-slot="event-card-venue"]')).toHaveText('Nhà văn hóa Quận 3');
  // Dòng ngày: khác ngày → hai cụm ngắn nối bằng "→", tên truy cập ghi đủ bắt đầu/kết thúc; cùng ngày → một cụm.
  const time = soon.locator('[data-slot="event-card-time"]');
  await expect(time.locator('[aria-hidden="true"]').last()).toHaveText(
    /^(T[2-7]|CN) \d{2}\/\d{2}(\/\d{4})? \d{2}:\d{2}→ (T[2-7]|CN) \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/,
  );
  await expect(time.locator('.sr-only')).toHaveText(/^Bắt đầu .+, kết thúc .+$/);
  await expect(card(page, 'Giao lưu cờ chớp cuối năm').locator('[data-slot="event-card-time"]')).toHaveText(
    /^(T[2-7]|CN) \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} – \d{2}:\d{2}$/,
  );
  await expect(soon.locator('[data-slot="status-badge"]')).toHaveText('Đang mở bán');
  await expect(card(page, 'Giao lưu cờ chớp cuối năm').locator('[data-slot="status-badge"]')).toHaveText('Tạm ngừng bán');
  await expect(card(page, 'Giao lưu cờ chớp cuối năm').locator('[data-slot="event-card-venue"]')).toHaveCount(0);

  const draft = card(page, 'Workshop khai cuộc');
  await expect(draft).toContainText('Chưa mở bán');
  await expect(draft.locator('[data-slot="event-card-countdown"]')).toHaveCount(0);
  await expect(draft.locator('[data-slot="event-card-shortcuts"]')).toHaveCount(0);

  // Chạm thẻ → tab Tổng quan của Sự kiện.
  await soon.locator('[data-slot="event-card"]').click();
  await expect(page).toHaveURL(new RegExp(`/btc/${ORG_ID}/su-kien/${SOON_ID}`));
});

test('số liệu bán: chỉ Sự kiện có trong `event-sales` hiện đã bán/sức chứa và doanh thu', async ({ page }) => {
  await openList(page, { sales: [{ eventId: SOON_ID, sold: 48, capacity: 80, revenue: 2_400_000 }] });
  const sales = card(page, 'Giải cờ vua tháng 12').locator('[data-slot="event-card-sales"]');
  await expect(sales).toContainText('Đã bán 48/80 Vé');
  await expect(sales).toContainText('2.400.000');
  await expect(sales.getByRole('progressbar', { name: 'Vé đã bán' })).toHaveAttribute('aria-valuenow', '48');
  await expect(card(page, 'Giao lưu cờ chớp cuối năm').locator('[data-slot="event-card-sales"]')).toHaveCount(0);
});

test('lối tắt: sao chép link bán vé (toast) và xem trang công khai ở tab mới', async ({ page, context, browserName }) => {
  await openList(page);
  const soon = card(page, 'Giải cờ vua tháng 12');
  const view = soon.getByRole('link', { name: 'Xem trang công khai: Giải cờ vua tháng 12 (mở tab mới)' });
  await expect(view).toHaveAttribute('href', /\/e\/su-kien-0901$/);
  await expect(view).toHaveAttribute('target', '_blank');

  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await soon.getByRole('button', { name: 'Sao chép link bán vé: Giải cờ vua tháng 12' }).click();
  await expect(page.getByText(/^Đã sao chép$|Chưa sao chép được/)).toBeVisible();
  // Bấm lối tắt không mở Sự kiện.
  await expect(page).toHaveURL(new RegExp(`${base}$`));
});

test('chỉ còn Sự kiện đã kết thúc: nhóm mở sẵn, không có nút thu gọn', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: [summary(ENDED_ID, 'Giải cờ tháng trước', { startsIn: -30 })] }),
  });
  await page.goto(base);
  await expect(group(page, 'ended').locator('[data-slot="event-card"]')).toHaveCount(1);
  await expect(group(page, 'ended').getByRole('button', { name: /^(Hiện|Ẩn)$/ })).toHaveCount(0);
});

test('điện thoại 320px: một cột, không tràn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openList(page, { sales: [{ eventId: SOON_ID, sold: 48, capacity: 80, revenue: 2_400_000 }] });
  await expect(page.locator('[data-slot="event-card"]').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
