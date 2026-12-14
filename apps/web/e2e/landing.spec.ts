import { test as baseTest, type Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, memberMe, mockIdentityApi, unauthenticated, WEB_ORIGIN, type Call } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, ORG_ID, OTHER_ORG_ID } from './organizer-mock';

/* Landing BTC `/`: nội dung tĩnh và luật CTA (hero + cuối trang) theo `me` và memberships, với API giả. */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const REGISTER_HREF = '/dang-ky';
/** Đã đăng nhập mà chưa có BTC: trạng thái "chưa thuộc ban tổ chức nào". */
const NO_ORG_HREF = '/btc';

const joinCtas = (page: Page) => page.getByRole('link', { name: 'Bắt đầu bán vé' });
const dashboardCtas = (page: Page) => page.getByRole('link', { name: 'Vào dashboard' });
/** Link "Đăng nhập" ở header: `AccountMenu` chỉ hiện khi `me` đã xong (401 hoặc lỗi), không hiện lúc đang tải. */
const headerLogin = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Đăng nhập', exact: true });
const membershipCalls = (calls: Call[]) => calls.filter((c) => c.path === '/me/memberships');
const meCalls = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === '/identity/me');

/** 5xx được thử lại 2 lần (`shouldRetryQuery`, chờ ~1 s rồi ~2 s): 3 lời gọi, cần timeout dài hơn cửa sổ đó. */
const RETRY_ATTEMPTS = 3;
const RETRY_TIMEOUT = 10_000;

async function expectHrefs(page: Page, cta: (page: Page) => ReturnType<Page['getByRole']>, href: string) {
  await expect(cta(page)).toHaveCount(2);
  for (const link of await cta(page).all()) await expect(link).toHaveAttribute('href', href);
}

/**
 * Giữ `check` đúng trong ~1,5 s. Lúc memberships đang tải CTA đã trỏ `/btc` nên một assertion đơn lẻ qua ngay
 * ở trạng thái pending; giữ một khoảng thì bắt được thay đổi hay lời gọi đến trễ. `check` dùng assertion không tự chờ.
 */
async function holdSteady(page: Page, check: () => Promise<void> | void) {
  for (let i = 0; i < 6; i += 1) {
    await check();
    await page.waitForTimeout(250);
  }
}

/** Không có "Vào dashboard", hai CTA "Bắt đầu bán vé" đều trỏ `href` (đọc một lần, không tự chờ). */
async function expectJoinOnly(page: Page, href: string) {
  expect(await dashboardCtas(page).count()).toBe(0);
  const links = await joinCtas(page).all();
  expect(links).toHaveLength(2);
  for (const link of links) expect(await link.getAttribute('href')).toBe(href);
}

/** Đếm response đã về của một đường dẫn api (route giả cũng phát sự kiện `response`). */
function countResponses(page: Page, path: string): () => number {
  let count = 0;
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith(path)) count += 1;
  });
  return () => count;
}

test('khách: hero căn giữa, đúng một h1, demo 4 tab, 4 số liệu, 2 CTA "Bắt đầu bán vé" → /dang-ky', async ({
  page,
}) => {
  await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
  const calls = await mockOrganizerApi(page);
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('tiền về thẳng tài khoản');
  const tabs = page.getByRole('tablist', { name: 'Các bước dùng Tickee' }).getByRole('tab');
  await expect(tabs).toHaveText([/Tạo Sự kiện/, /Trang bán vé/, /Doanh thu/, /Soát vé/]);
  await expect(page.getByRole('list', { name: 'Phù hợp với' })).toBeAttached();
  const stats = page.locator('[data-slot="landing-stat"]');
  await expect(stats).toHaveCount(4);
  await expect(stats.nth(0)).toContainText('ngày giữ tiền');
  await expect(stats.nth(1)).toContainText('lần đối soát tay');
  await expect(stats.nth(2)).toContainText('đường link để bán');
  await expect(stats.nth(3)).toContainText('bước để mở bán');
  await expect(page.getByRole('heading', { level: 2, name: 'Sẵn sàng mở bán Sự kiện tiếp theo?' })).toBeVisible();
  await expect(page.getByText(/Closed Beta/)).toHaveCount(0);
  await expect(headerLogin(page)).toBeVisible();
  await expectHrefs(page, joinCtas, REGISTER_HREF);
  await expect(page).toHaveTitle(/Bán vé sự kiện/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index, follow/);
  expect(membershipCalls(calls)).toHaveLength(0);
});

test('khách bấm CTA: vào trang đăng ký, không có /tao-btc', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
  await mockOrganizerApi(page);
  await page.goto('/');
  await joinCtas(page).first().click();
  await page.waitForURL(`${WEB_ORIGIN}/dang-ky`);
  await expect(page.getByRole('heading', { name: 'Đăng ký', level: 1 })).toBeVisible();
  const gone = await page.request.get('/tao-btc');
  expect(gone.status()).toBe(404);
});

test('đã đăng nhập, chưa có BTC (memberships rỗng): CTA → /btc', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page);
  const memberships = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/me/memberships'));
  await page.goto('/');
  await memberships;
  await expectHrefs(page, joinCtas, NO_ORG_HREF);
  await holdSteady(page, () => expectJoinOnly(page, NO_ORG_HREF));
});

test('chưa đồng ý NĐ 13: không hỏi memberships, CTA → /btc rồi sang /dong-y', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(null) });
  const calls = await mockOrganizerApi(page);
  await page.goto('/');
  await expectHrefs(page, joinCtas, NO_ORG_HREF);
  // Giữ ở 0 trong một khoảng ngắn: bắt cả lời gọi đến trễ sau khi `me` đã về.
  await holdSteady(page, () => expect(membershipCalls(calls)).toHaveLength(0));
  await joinCtas(page).last().click();
  await page.waitForURL('**/dong-y?returnTo=%2Fbtc');
});

test('đã thuộc BTC: 2 CTA "Vào dashboard" → BTC đầu tiên; dùng chung cache với menu tài khoản', async ({ page }) => {
  const identityCalls = await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships([
        { organizationId: ORG_ID, name: 'CLB Cờ Vua Quận 3', role: 'owner' },
        { organizationId: OTHER_ORG_ID, name: 'BTC khác', role: 'owner' },
      ]),
  });
  await page.goto('/');
  await expectHrefs(page, dashboardCtas, `/btc/${ORG_ID}`);
  await expect(joinCtas(page)).toHaveCount(0);
  // Hai CTA và `AccountMenu` cùng khóa query: mỗi API chỉ gọi một lần, kể cả lời gọi trùng đến trễ.
  await holdSteady(page, () => {
    expect(membershipCalls(calls)).toHaveLength(1);
    expect(meCalls(identityCalls)).toHaveLength(1);
  });
});

test('không là Owner mà có Sự kiện được giao (Story 10.4): 2 CTA "Vào Sự kiện được giao" → trang đích /btc', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () => memberships([], [eventMembership('019a3b2c-0a01-7abc-8def-0123456789ab', ['orders.view'])]),
  });
  await page.goto('/');
  await expectHrefs(page, (p) => p.getByRole('link', { name: 'Vào Sự kiện được giao' }), NO_ORG_HREF);
  await expect(joinCtas(page)).toHaveCount(0);
  await expect(dashboardCtas(page)).toHaveCount(0);
});

test('Tài khoản Thành viên (Story 11.1): 2 CTA "Vào trang làm việc" → /btc, không CTA đăng ký', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => memberMe() });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () => memberships([], [eventMembership('019a3b2c-0a01-7abc-8def-0123456789ab', ['orders.view'])]),
  });
  await page.goto('/');
  await expectHrefs(page, (p) => p.getByRole('link', { name: 'Vào trang làm việc' }), NO_ORG_HREF);
  await expect(joinCtas(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Đăng ký' })).toHaveCount(0);
});

test('me lỗi 5xx: giữ CTA mặc định (đăng nhập), không hiện lỗi trên landing', async ({ page }) => {
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => apiError(503, 'SERVICE_UNAVAILABLE'),
  });
  await mockOrganizerApi(page);
  await page.goto('/');
  await expect.poll(() => meCalls(identityCalls).length, { timeout: RETRY_TIMEOUT }).toBe(RETRY_ATTEMPTS);
  await expect(headerLogin(page)).toBeVisible({ timeout: RETRY_TIMEOUT });
  await expectHrefs(page, joinCtas, REGISTER_HREF);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('memberships lỗi 5xx: CTA → /btc, không hiện lỗi trên landing', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, { 'GET /me/memberships': () => apiError(503, 'SERVICE_UNAVAILABLE') });
  const membershipResponses = countResponses(page, '/me/memberships');
  await page.goto('/');
  await expect.poll(() => membershipCalls(calls).length, { timeout: RETRY_TIMEOUT }).toBe(RETRY_ATTEMPTS);
  await expect.poll(membershipResponses, { timeout: RETRY_TIMEOUT }).toBe(RETRY_ATTEMPTS);
  await expectHrefs(page, joinCtas, NO_ORG_HREF);
  await holdSteady(page, () => expectJoinOnly(page, NO_ORG_HREF));
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('demo theo tab: bấm hoặc dùng phím mũi tên đổi tab và dừng tự chuyển', async ({ page }) => {
  await mockIdentityApi(page);
  await mockOrganizerApi(page);
  await page.goto('/');
  const demo = page.locator('[data-slot="product-demo"]');
  const tab = (name: RegExp) => page.getByRole('tab', { name });
  const panel = page.getByRole('tabpanel');
  await expect(tab(/Tạo Sự kiện/)).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText('Mở bán chỉ trong vài phút');

  await tab(/Doanh thu/).click();
  await expect(tab(/Doanh thu/)).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText('Không phải đối soát tay');
  await expect(demo).toHaveAttribute('data-autoplay', 'off');

  await page.keyboard.press('ArrowRight');
  await expect(tab(/Soát vé/)).toBeFocused();
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText('Soát vé nhanh tại cửa');
  await page.keyboard.press('ArrowRight');
  await expect(tab(/Tạo Sự kiện/)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(tab(/Soát vé/)).toHaveAttribute('aria-selected', 'true');
  await expect(tab(/Tạo Sự kiện/)).toHaveAttribute('tabindex', '-1');
});

test('demo theo tab tự chuyển sau 6 giây', async ({ page }) => {
  await page.clock.install();
  await mockIdentityApi(page);
  await mockOrganizerApi(page);
  await page.goto('/');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tab', { name: /Tạo Sự kiện/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-slot="product-demo"]')).toHaveAttribute('data-autoplay', 'on');
  await page.clock.runFor(6100);
  await expect(page.getByRole('tab', { name: /Trang bán vé/ })).toHaveAttribute('aria-selected', 'true');
});

test('giảm chuyển động: demo không tự chuyển, nội dung hiện ngay', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await mockIdentityApi(page);
  await mockOrganizerApi(page);
  await page.goto('/');
  await expect(page.locator('[data-slot="product-demo"]')).toHaveAttribute('data-autoplay', 'off');
  await page.clock.runFor(7000);
  await expect(page.getByRole('tab', { name: /Tạo Sự kiện/ })).toHaveAttribute('aria-selected', 'true');
  const opacity = await page
    .getByRole('heading', { level: 2, name: /Ít bước hơn/ })
    .evaluate((el) => getComputedStyle(el.closest('[data-reveal]') ?? el).opacity);
  expect(opacity).toBe('1');
});

test('"Xem cách hoạt động" cuộn tới section hành trình', async ({ page }) => {
  await mockIdentityApi(page);
  await mockOrganizerApi(page);
  await page.goto('/');
  const journey = page.getByRole('heading', { level: 2, name: /Từ tạo Sự kiện tới soát vé/ });
  await expect(journey).not.toBeInViewport();
  await page.getByRole('link', { name: 'Xem cách hoạt động' }).click();
  await expect(journey).toBeInViewport();
  expect(new URL(page.url()).hash).toBe('#hanh-trinh');
});

test('320px không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await mockIdentityApi(page);
  await mockOrganizerApi(page);
  await page.goto('/');
  await expect(page.locator('[data-slot="landing-stat"]')).toHaveCount(4);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

baseTest.describe('JS tắt', () => {
  baseTest.use({ javaScriptEnabled: false });

  // `test` của fixtures chờ hydrate (không bao giờ xảy ra khi tắt JS) nên dùng `test` gốc.
  baseTest('HTML từ server có đủ hero, demo tab đầu, 4 số liệu, các section và CTA dẫn tới đăng nhập', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[data-slot="landing-stat"]')).toHaveCount(4);
    await expect(page.locator('[data-slot="landing-stat"]').first()).toBeVisible();
    await expect(page.getByRole('tabpanel').getByRole('heading', { level: 3 })).toHaveText('Mở bán chỉ trong vài phút');
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(3);
    await expect(page.getByRole('link', { name: 'Xem cách hoạt động' })).toBeVisible();
    await expectHrefs(page, joinCtas, REGISTER_HREF);
  });
});
