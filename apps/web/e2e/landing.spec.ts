import { test as baseTest, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';

import { computed, cssColor, PAINT_PROPS, ratio, systemColor } from './contrast';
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

/** Màu điểm ảnh (x, y) của một ảnh PNG (như `public-event.spec.ts`). */
async function pixelAt(image: Buffer, x: number, y: number) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return { r: data[i]!, g: data[i + 1]!, b: data[i + 2]! };
}

type Rgb = { r: number; g: number; b: number };
const INK: Rgb = { r: 0x11, g: 0x12, b: 0x09 };
const LIME: Rgb = { r: 0xc6, g: 0xf1, b: 0x35 };
/** Lệch mỗi kênh không quá 3 (sai số mã hóa ảnh). */
const near = (actual: Rgb, expected: Rgb) =>
  Math.max(Math.abs(actual.r - expected.r), Math.abs(actual.g - expected.g), Math.abs(actual.b - expected.b)) <= 3;

// Story 12.1, AC logo (lib/logo-mark.ts): apple icon và ảnh OG Landing có nền mực `#111209`, biểu tượng vé chanh
// `#C6F135`. Đường dẫn ảnh (Next thêm hash) đọc từ <head> của Landing.
test('Story 12.1: apple icon và ảnh OG Landing nền mực, biểu tượng vé chanh', async ({ page, request }) => {
  await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
  await mockOrganizerApi(page);
  await page.goto('/');
  const pathOf = (url: string | null) => {
    const { pathname, search } = new URL(url!, WEB_ORIGIN);
    return `${pathname}${search}`;
  };

  const appleIcon = await request.get(pathOf(await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')));
  expect(appleIcon.status()).toBe(200);
  const icon = await appleIcon.body();
  expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([180, 180]);
  for (const [x, y] of [[2, 2], [177, 177]] as const) {
    const corner = await pixelAt(icon, x, y);
    expect(near(corner, INK), JSON.stringify(corner)).toBe(true);
  }
  // Tâm ảnh nằm trên phần đặc của biểu tượng vé (124px, căn giữa).
  const iconCenter = await pixelAt(icon, 90, 90);
  expect(near(iconCenter, LIME), JSON.stringify(iconCenter)).toBe(true);

  const og = await request.get(pathOf(await page.locator('meta[property="og:image"]').getAttribute('content')));
  expect(og.status()).toBe(200);
  const ogImage = await og.body();
  expect([ogImage.readUInt32BE(16), ogImage.readUInt32BE(20)]).toEqual([1200, 630]);
  // Góc ảnh nằm ngoài quầng chanh nên là mực nguyên.
  for (const [x, y] of [[5, 5], [1194, 624]] as const) {
    const corner = await pixelAt(ogImage, x, y);
    expect(near(corner, INK), JSON.stringify(corner)).toBe(true);
  }
  // Một điểm trên biểu tượng vé (120px, bên trái chữ "tickee").
  const logo = await pixelAt(ogImage, 440, 270);
  expect(near(logo, LIME), JSON.stringify(logo)).toBe(true);
});

// Story 12.2: hero, khung demo và khối số liệu (một khối mực chứa 4 cột) là khối mực (`data-surface="ink"`). Thẻ sáng
// nằm trong khối (minh họa hero, thẻ trong khung demo) giữ chữ như trước: `card-foreground`, chữ phụ `neutral-text`,
// hairline `chart-grid`; không bị biến của khối đảo thành chữ sáng. "Xem cách hoạt động" là `button-outline` trên mực.
for (const [scheme, text, muted, hairline] of [
  ['light', 'rgb(17, 18, 9)', 'rgb(92, 94, 82)', 'rgb(220, 221, 210)'],
  ['dark', 'rgb(243, 245, 234)', 'rgb(166, 170, 151)', 'rgb(43, 46, 34)'],
] as const) {
  test(`Story 12.2 (${scheme}): thẻ sáng trong khối mực giữ chữ mực; "Xem cách hoạt động" là button-outline`, async ({
    page,
  }) => {
    // Giảm chuyển động: demo không tự chuyển tab trong lúc đọc.
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
    await mockOrganizerApi(page);
    await page.goto('/');

    const hero = page.locator('[data-slot="stage-block"]').first();
    await expect(hero).toHaveAttribute('data-surface', 'ink');
    await expect(page.locator('[data-slot="landing-stat"]').first()).toHaveAttribute('data-surface', 'ink');
    // Trong khối, chữ phụ của `:root` đã thành `ink-muted`; thẻ sáng không đọc biến đó.
    expect(await hero.evaluate((el) => getComputedStyle(el).getPropertyValue('--muted-foreground').trim().toUpperCase())).toBe(
      '#A6AA97',
    );

    const visual = page.locator('[data-slot="landing-hero-visual"]');
    await expect(visual.getByText('Giải cờ vua tháng 12')).toHaveCSS('color', text);
    await expect(visual.getByText('T2 14/12 · Nhà văn hóa Q.3')).toHaveCSS('color', muted);
    // Lớp `box-shadow` có màu (Tailwind luôn chèn các lớp trong suốt cho inset, ring).
    const painted = await visual
      .getByText('Vé thường')
      .evaluate((el) => getComputedStyle(el).boxShadow.split(/,(?![^(]*\))/).map((layer) => layer.trim()));
    expect(painted.filter((layer) => !layer.startsWith('rgba(0, 0, 0, 0)'))).toEqual([`${hairline} 0px 0px 0px 1px`]);
    // Story 12.7 (Quyết định 3): "Vừa nhận tiền +100.000đ" thành chip chanh, chữ `on-brand` ở cả hai chế độ.
    await expect(visual.getByText('+100.000đ')).toHaveCSS('color', ON_BRAND);
    await expect(visual.getByText('Vừa nhận tiền')).toHaveCSS('color', ON_BRAND);

    const frame = page.locator('[data-slot="product-demo-frame"]');
    await expect(frame).toHaveAttribute('data-surface', 'ink');
    await expect(frame.getByText('Tên Sự kiện')).toHaveCSS('color', muted);
    const field = frame.getByText('Giải cờ vua tháng 12');
    await expect(field).toHaveCSS('color', text);
    await expect(field).toHaveCSS('border-top-color', hairline);

    const journey = page.getByRole('link', { name: 'Xem cách hoạt động' });
    await expect(journey).toHaveCSS('border-top-color', 'rgb(243, 245, 234)');
    await expect(journey).toHaveCSS('color', 'rgb(243, 245, 234)');
    await expect(journey).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });
}

// Story 12.7: Landing "Mực & Chanh" (DESIGN.md › Components › Landing), ở cả sáng và tối
// ---------------------------------------------------------------------------------------------------------------

/**
 * Màu theo chế độ (globals.css): `page`, `surface`, `sunken`, `text`, `muted`, `ink` (nền khối mực), `inkAccent`,
 * `brand`, `chartGrid` (hairline thẻ sáng trong khối mực), `buttonInk`, `pastel` (lime → pink → sky → peach → lilac),
 * `selected` (mục chọn của `segmented-control`), `progress` (vạch tiến độ trên mục chọn).
 */
const LANDING_PALETTE = {
  light: {
    page: 'rgb(245, 245, 240)',
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    brand: 'rgb(198, 241, 53)',
    chartGrid: 'rgb(220, 221, 210)',
    buttonInk: { bg: 'rgb(17, 18, 9)', fg: 'rgb(198, 241, 53)' },
    pastel: ['rgb(236, 251, 192)', 'rgb(255, 217, 236)', 'rgb(214, 232, 255)', 'rgb(255, 230, 194)', 'rgb(231, 222, 255)'],
    selected: { bg: 'rgb(17, 18, 9)', fg: 'rgb(243, 245, 234)' },
    progress: 'rgb(198, 241, 53)',
  },
  dark: {
    page: 'rgb(11, 12, 8)',
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    brand: 'rgb(210, 255, 63)',
    chartGrid: 'rgb(43, 46, 34)',
    buttonInk: { bg: 'rgb(243, 245, 234)', fg: 'rgb(11, 12, 8)' },
    pastel: ['rgb(42, 52, 16)', 'rgb(58, 26, 44)', 'rgb(20, 38, 64)', 'rgb(58, 42, 18)', 'rgb(36, 29, 64)'],
    selected: { bg: 'rgb(210, 255, 63)', fg: 'rgb(17, 18, 9)' },
    progress: 'rgb(17, 18, 9)',
  },
} as const;
/** Dùng chung hai chế độ: chữ, chữ phụ, viền trên khối mực; chữ trên chanh (`on-brand`, cũng là `focus-on-brand`). */
const INK_FOREGROUND = 'rgb(243, 245, 234)';
const INK_MUTED = 'rgb(166, 170, 151)';
const INK_BORDER = 'rgb(43, 46, 34)';
const ON_BRAND = 'rgb(17, 18, 9)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
/** Màu rời của bộ cũ trong minh họa (`#0B0809`, `#2E9E6A`, `#d9c7b8`, `#8b6f5c`) và bóng `rgba(0,0,0,.5)`. */
const RETIRED_COLORS = ['rgba(0, 0, 0, 0.5)', 'rgb(11, 8, 9)', 'rgb(46, 158, 106)', 'rgb(217, 199, 184)', 'rgb(139, 111, 92)'];

const headerBar = (page: Page) => page.locator('[data-slot="landing-header-bar"]');
const heroBlock = (page: Page) => page.locator('[data-slot="stage-block"]').first();
const statsBlock = (page: Page) =>
  page.locator('[data-slot="stage-block"]').filter({ has: page.locator('[data-slot="landing-stat"]') });
const finalBlock = (page: Page) => page.locator('section[aria-labelledby="final-cta-title"]');
const demoTablist = (page: Page) => page.getByRole('tablist', { name: 'Các bước dùng Tickee' });

/** Lớp `box-shadow` có màu (Tailwind luôn chèn các lớp trong suốt cho inset, ring). */
const paintedShadows = (locator: Locator) =>
  locator.evaluate((el) =>
    getComputedStyle(el)
      .boxShadow.split(/,(?![^(]*\))/)
      .map((layer) => layer.trim())
      .filter((layer) => layer !== 'none' && !layer.startsWith('rgba(0, 0, 0, 0)')),
  );

/** Bo góc đủ làm pill: bán kính ≥ nửa chiều cao. */
const isPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);

/** Focus bằng bàn phím để có `:focus-visible`. WebKit chỉ Tab qua nút và link khi giữ Option. */
async function focusByKeyboard(page: Page, target: Locator, browserName: string) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await target.focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  await expect(target).toBeFocused();
}

/** Mở Landing với khách. Mặc định giảm chuyển động: nội dung hiện ngay, demo không tự chuyển tab. */
async function openLanding(page: Page, { width = 390, height = 844, reduce = true } = {}) {
  await page.setViewportSize({ width, height });
  if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
  await mockOrganizerApi(page);
  await page.goto('/');
}

for (const scheme of ['light', 'dark'] as const) {
  const c = LANDING_PALETTE[scheme];

  test.describe(`Story 12.7 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('header phẳng nền trang, cao 84, tràn lề, vẫn dính đỉnh; nút giữ hình site-header, không bị ép nền muted', async ({
      page,
    }) => {
      await openLanding(page);
      const bar = headerBar(page);
      await expect(headerLogin(page)).toBeVisible();
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(bar).toHaveCSS('background-color', c.page);
        await expect(bar).toHaveCSS('border-top-left-radius', '0px');
        await expect(bar).toHaveCSS('box-shadow', 'none');
        expect(
          await bar.evaluate((el) => {
            const style = getComputedStyle(el);
            return style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter') || 'none';
          }),
        ).toBe('none');
        await expect(bar).toHaveCSS('position', 'sticky');
        await expect(bar).toHaveCSS('top', '0px');
        const box = (await bar.boundingBox())!;
        expect([box.x, box.width, box.height]).toEqual([0, width, 84]);
        expect((await page.getByRole('banner').boundingBox())!.height).toBe(84);
      }

      // Nút giữ hình của `site-header` (12.4): "Đăng nhập" `button-secondary` nền surface; nút giao diện nền trong.
      await expect(headerLogin(page)).toHaveCSS('background-color', c.surface);
      const toggle = page.getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ });
      await expect(toggle).toHaveCSS('background-color', TRANSPARENT);
      expect(await isPill(headerLogin(page))).toBe(true);

      // Cuộn qua hero: thanh vẫn ở đỉnh, phủ hết chiều ngang.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 400));
      await expect.poll(async () => (await bar.boundingBox())!.y).toBe(0);
      expect((await bar.boundingBox())!.width).toBe(390);
    });

    test('Shift+Tab lên phần tử đã cuộn qua: phần tử và vòng focus nằm dưới header (scroll-padding-top 84 + 6)', async ({
      page,
      browserName,
    }) => {
      await openLanding(page);
      await expect(page.locator('html')).toHaveCSS('scroll-padding-top', '90px');

      // Đặt "Xem cách hoạt động" nằm dưới thanh, focus phần tử đứng sau nó (tab đang chọn) mà không cuộn, rồi Shift+Tab.
      const journey = page.getByRole('link', { name: 'Xem cách hoạt động' });
      const hidden = await journey.evaluate((target) => {
        const tabbable = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter(
          (el) => el.tabIndex >= 0 && el.getClientRects().length > 0,
        );
        const next = tabbable[tabbable.indexOf(target as HTMLElement) + 1]!;
        window.scrollTo(0, target.getBoundingClientRect().top + window.scrollY - 40);
        next.focus({ preventScroll: true });
        const rect = target.getBoundingClientRect();
        const bar = document.querySelector('[data-slot="landing-header-bar"]')!.getBoundingClientRect();
        return rect.top < bar.bottom && rect.bottom > 0;
      });
      expect(hidden).toBe(true);
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
      await expect(journey).toBeFocused();
      const { top, barBottom } = await page.evaluate(() => ({
        top: document.activeElement!.getBoundingClientRect().top,
        barBottom: document.querySelector('[data-slot="landing-header-bar"]')!.getBoundingClientRect().bottom,
      }));
      // Cả vòng focus (tràn 6px trên phần tử) nằm dưới thanh.
      expect(top - 6).toBeGreaterThanOrEqual(barBottom);
    });

    test('hero: khối mực cao ≥ 600 ở 390, md, 1280; eyebrow chanh; h1 một cụm mảnh và một cụm chanh; đoạn dẫn 18/1.6 ink-muted ≤ 560', async ({
      page,
    }) => {
      await openLanding(page);
      const hero = heroBlock(page);
      const h1 = hero.getByRole('heading', { level: 1 });
      const lead = hero.getByText(/^Tickee giúp CLB/);

      for (const [width, title, radius, padding] of [
        [390, '44px', '0px', ['48px', '16px', '0px']],
        [768, '64px', '28px', ['64px', '40px', '0px']],
        [1280, '64px', '28px', ['56px', '56px', '56px']],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await expect(hero).toHaveAttribute('data-surface', 'ink');
        await expect(hero).toHaveCSS('background-color', c.ink);
        await expect(hero).toHaveCSS('border-top-left-radius', radius);
        await expect(hero).toHaveCSS('padding-top', padding[0]);
        await expect(hero).toHaveCSS('padding-left', padding[1]);
        await expect(hero).toHaveCSS('padding-right', padding[1]);
        await expect(hero).toHaveCSS('padding-bottom', padding[2]);
        expect((await hero.boundingBox())!.height).toBeGreaterThanOrEqual(600);

        await expect(hero.getByText('Dành cho Ban tổ chức sự kiện nhỏ')).toHaveCSS('color', c.inkAccent);
        await expect(h1).toHaveCSS('font-size', title);
        await expect(h1).toHaveCSS('font-weight', '800');
        await expect(h1).toHaveCSS('color', INK_FOREGROUND);
        await expect(lead).toHaveCSS('font-size', '18px');
        // 18 × 1.6 = 28.8px (WebKit trả 28.800001px).
        expect(parseFloat(await lead.evaluate((el) => getComputedStyle(el).lineHeight))).toBeCloseTo(28.8, 3);
        await expect(lead).toHaveCSS('color', INK_MUTED);
        expect((await lead.boundingBox())!.width).toBeLessThanOrEqual(560);
      }
      // Dưới `md` hero tràn lề như code.
      await page.setViewportSize({ width: 390, height: 900 });
      const mobile = (await hero.boundingBox())!;
      expect([mobile.x, mobile.width]).toEqual([0, 390]);

      // Trộn mảnh–đậm một lần: đúng một cụm 300 ("Bán vé sự kiện,"), đúng một cụm `ink-accent`; textContent giữ.
      const spans = await h1.locator('span').evaluateAll((elements) =>
        elements.map((el) => ({
          text: el.textContent,
          weight: getComputedStyle(el).fontWeight,
          color: getComputedStyle(el).color,
          parentColor: getComputedStyle(el.parentElement!).color,
        })),
      );
      expect(spans.filter((span) => span.weight === '300').map((span) => span.text)).toEqual(['Bán vé sự kiện,']);
      expect(
        spans.filter((span) => span.color === c.inkAccent && span.parentColor !== c.inkAccent).map((span) => span.text),
      ).toEqual(['tiền về thẳng tài khoản']);
      expect(await h1.evaluate((el) => el.textContent)).toBe('Bán vé sự kiện, tiền về thẳng tài khoản của bạn');
    });

    test('hero 1280: lưới 1.25fr 1fr, chữ trái, minh họa phải không chồng lên h1, đoạn dẫn hay nút; 390: minh họa dưới nút', async ({
      page,
    }) => {
      await openLanding(page, { width: 1280, height: 900 });
      const hero = heroBlock(page);
      await expect(hero).toHaveCSS('display', 'grid');
      await expect(hero).toHaveCSS('column-gap', '40px');
      await expect(hero).toHaveCSS('text-align', 'left');
      const [text, visual] = (await hero.evaluate((el) => getComputedStyle(el).gridTemplateColumns))
        .split(' ')
        .map(parseFloat);
      expect(text! / visual!).toBeCloseTo(1.25, 2);

      /** Mép phải xa nhất của h1, đoạn dẫn, hàng nút; mép trái gần nhất của minh họa và mọi thẻ con đang hiện. */
      const edges = () =>
        hero.evaluate((el) => {
          const h1 = el.querySelector('h1')!;
          const lead = h1.nextElementSibling!;
          const actions = lead.nextElementSibling!;
          const textRight = Math.max(...[h1, lead, actions].map((node) => node.getBoundingClientRect().right));
          const visual = el.querySelector('[data-slot="landing-hero-visual"]')!;
          const pieces = [visual, ...visual.children].filter((node) => node.getClientRects().length > 0);
          return { textRight, visualLeft: Math.min(...pieces.map((node) => node.getBoundingClientRect().left)) };
        });
      const desktop = await edges();
      expect(desktop.visualLeft).toBeGreaterThan(desktop.textRight);

      // Dưới `lg` một cột: minh họa dưới chữ, điện thoại (đã xoay) không đè hàng nút và vòng focus 6px của nút.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(hero).toHaveCSS('display', 'block');
      const below = await hero.evaluate((el) => {
        const actions = el.querySelector('h1')!.nextElementSibling!.nextElementSibling!;
        const phone = el.querySelector('.landing-phone')!;
        return { actionsBottom: actions.getBoundingClientRect().bottom, phoneTop: phone.getBoundingClientRect().top };
      });
      expect(below.phoneTop).toBeGreaterThanOrEqual(below.actionsBottom + 6);
    });

    test('h1 390 và 1280: mọi hộp chữ (kể cả dấu) nằm trong khung overflow-hidden bọc landing-rise', async ({ page }) => {
      await openLanding(page, { reduce: false });
      const h1 = page.locator('#landing-title');
      for (const reducedMotion of ['no-preference', 'reduce'] as const) {
        await page.emulateMedia({ reducedMotion });
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          const result = await h1.evaluate(async (el) => {
            // `landing-rise` trồi lên từ dưới khung: đo sau khi chạy xong.
            await Promise.all(
              [...el.querySelectorAll('.landing-rise')].flatMap((node) => node.getAnimations()).map((a) => a.finished),
            );
            const masks = [...el.children].filter((node) => node.querySelector('.landing-rise'));
            const outside = masks.flatMap((mask) => {
              const box = mask.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(mask);
              return [...range.getClientRects()]
                .filter((r) => r.width > 0)
                .filter(
                  (r) =>
                    r.top < box.top - 0.5 ||
                    r.bottom > box.bottom + 0.5 ||
                    r.left < box.left - 0.5 ||
                    r.right > box.right + 0.5,
                )
                .map((r) => `${mask.textContent}: [${r.top}, ${r.bottom}] ngoài [${box.top}, ${box.bottom}]`);
            });
            return { masks: masks.map((mask) => getComputedStyle(mask).overflowY), outside };
          });
          expect(result.masks).toEqual(['hidden', 'hidden']);
          expect(result.outside).toEqual([]);
        }
      }
    });

    test('nút hero: LandingCta button-primary lg 56, "Xem cách hoạt động" button-outline lg 56; dưới md xếp chồng, từ md cùng hàng', async ({
      page,
    }) => {
      await openLanding(page);
      const hero = heroBlock(page);
      const cta = hero.getByRole('link', { name: 'Bắt đầu bán vé' });
      const journey = hero.getByRole('link', { name: 'Xem cách hoạt động' });
      await expect(cta).toHaveCSS('background-color', c.brand);
      await expect(cta).toHaveCSS('color', ON_BRAND);
      await expect(journey).toHaveCSS('background-color', TRANSPARENT);
      await expect(journey).toHaveCSS('border-top-color', INK_FOREGROUND);
      expect(await isPill(cta)).toBe(true);
      expect(await isPill(journey)).toBe(true);
      for (const width of [390, 640, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const ctaBox = (await cta.boundingBox())!;
        const journeyBox = (await journey.boundingBox())!;
        expect([ctaBox.height, journeyBox.height]).toEqual([56, 56]);
        if (width < 768) expect(journeyBox.y).toBeGreaterThanOrEqual(ctaBox.y + ctaBox.height);
        else expect(journeyBox.y).toBe(ctaBox.y);
      }
    });

    test('minh họa: điện thoại nền mực xoay 3°, chip chanh "Vừa nhận tiền" xoay −4° chữ on-brand; hai thẻ sáng không xoay; xoay tĩnh', async ({
      page,
    }) => {
      await openLanding(page, { width: 1280, height: 900, reduce: false });
      const visual = page.locator('[data-slot="landing-hero-visual"]');
      const phone = visual.locator('.landing-phone');
      const chip = visual.locator('.landing-float').filter({ hasText: 'Vừa nhận tiền' });
      const ticket = visual.locator('.landing-float').filter({ hasText: 'Vé #TK-4821' });
      const sold = visual.locator('.landing-float').filter({ hasText: 'Đã bán' });

      // Xoay tĩnh: giữ nguyên trong lúc animation hiện ra, nhún chạy.
      for (let i = 0; i < 2; i += 1) {
        await expect(phone).toHaveCSS('rotate', '3deg');
        await expect(chip).toHaveCSS('rotate', '-4deg');
        await expect(ticket).toHaveCSS('rotate', 'none');
        await expect(sold).toHaveCSS('rotate', 'none');
        await page.waitForTimeout(1500);
      }

      await expect(phone).toHaveCSS('background-color', c.ink);
      expect(await paintedShadows(phone)).toEqual([`${INK_BORDER} 0px 0px 0px 1px`]);
      const image = phone.locator('.duotone-image');
      await expect(image).toHaveCSS('background-image', /linear-gradient/);
      await expect(image).toHaveCSS('border-top-left-radius', '0px');

      await expect(chip).toHaveCSS('background-color', c.brand);
      await expect(chip).toHaveCSS('color', ON_BRAND);
      expect(await paintedShadows(chip)).toEqual([]);
      await expect(chip.locator('span.rounded-full')).toHaveCSS('background-color', ON_BRAND);
      for (const card of [ticket, sold]) {
        await expect(card).toBeVisible();
        expect(await paintedShadows(card)).toEqual([`${c.chartGrid} 0px 0px 0px 1px`]);
      }
    });

    test('không màu rời của bộ cũ trên Landing; bóng chỉ còn hairline 1px', async ({ page }) => {
      await openLanding(page);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const found = await page.evaluate((retired) => {
          const bad: string[] = [];
          const elements = document.querySelectorAll('[data-slot="landing-header-bar"], [data-slot="landing-header-bar"] *, main, main *');
          for (const el of elements) {
            const style = getComputedStyle(el);
            const painted = style.boxShadow
              .split(/,(?![^(]*\))/)
              .map((layer) => layer.trim())
              .filter((layer) => layer !== 'none' && !layer.startsWith('rgba(0, 0, 0, 0)'));
            const paint = [style.boxShadow, style.backgroundColor, style.backgroundImage].join(' | ');
            if (retired.some((color) => paint.includes(color)) || painted.some((layer) => !layer.endsWith(' 0px 0px 0px 1px'))) {
              bad.push(`${el.tagName}.${el.getAttribute('class')}: ${paint}`);
            }
          }
          return bad;
        }, RETIRED_COLORS);
        expect(found).toEqual([]);
      }
    });

    test('marquee: nhãn "Phù hợp với" (aria-hidden) trước dải; tag ≥ 34px pill caption-strong chữ text, pastel xoay vòng, không viền, không bóng; bản lặp cùng màu', async ({
      page,
    }) => {
      // Không giảm chuyển động: bản lặp hiện để chạy vòng.
      await openLanding(page, { reduce: false });
      const list = page.getByRole('list', { name: 'Phù hợp với' });
      const marquee = page.locator('[data-slot="landing-marquee"]');
      const label = marquee.locator('xpath=preceding-sibling::span');
      await expect(label).toHaveText('Phù hợp với');
      await expect(label).toHaveAttribute('aria-hidden', 'true');
      await expect(label).toHaveCSS('color', c.muted);
      expect((await label.boundingBox())!.x + (await label.boundingBox())!.width).toBeLessThanOrEqual(
        (await marquee.boundingBox())!.x,
      );
      await expect(list).toHaveCSS('animation-name', 'landing-marquee');

      const tags = await list.locator('li').evaluateAll((items) =>
        items.map((li) => {
          const style = getComputedStyle(li);
          return {
            text: li.textContent,
            dup: li.getAttribute('aria-hidden') === 'true',
            background: style.backgroundColor,
            color: style.color,
            fontSize: style.fontSize,
            fontWeight: style.fontWeight,
            height: li.getBoundingClientRect().height,
            pill: parseFloat(style.borderTopLeftRadius) >= li.getBoundingClientRect().height / 2,
            border: style.borderTopWidth,
            shadow: style.boxShadow,
            display: style.display,
            alignItems: style.alignItems,
          };
        }),
      );
      expect(tags).toHaveLength(16);
      tags.forEach((tag, index) => {
        const original = tags[index % 8]!;
        expect(tag.dup).toBe(index >= 8);
        expect(tag.background).toBe(c.pastel[(index % 8) % 5]);
        expect([tag.text, tag.background, tag.display]).toEqual([original.text, original.background, original.display]);
        expect(tag.color).toBe(c.text);
        expect([tag.fontSize, tag.fontWeight]).toEqual(['12px', '600']);
        expect(tag.height).toBeGreaterThanOrEqual(34);
        expect(tag.pill).toBe(true);
        expect([tag.border, tag.shadow]).toEqual(['0px', 'none']);
        expect(tag.alignItems).toBe('center');
      });
    });

    test('tab demo: track sunken cao 36 pill; mục ≥ 44px, chọn nền mực (tối chanh); chưa chọn chữ muted không mờ; vạch tiến độ thấy được', async ({
      page,
    }) => {
      // Đồng hồ giả: demo không tự chuyển tab trong lúc đo; vạch tiến độ (CSS) vẫn chạy.
      await page.clock.install();
      await openLanding(page, { width: 1280, height: 900, reduce: false });
      await page.mouse.move(0, 0);
      const list = demoTablist(page);
      await list.scrollIntoViewIfNeeded();
      await expect(page.locator('[data-slot="product-demo"]')).toHaveAttribute('data-autoplay', 'on');

      await expect(list).toHaveCSS('background-color', c.sunken);
      expect((await list.boundingBox())!.height).toBe(36);
      expect(await isPill(list)).toBe(true);
      await expect(list).toHaveCSS('overflow', 'visible');

      const tabs = list.getByRole('tab');
      await expect(tabs).toHaveCount(4);
      for (const tab of await tabs.all()) {
        const box = (await tab.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBe(30);
        expect(await isPill(tab)).toBe(true);
        await expect(tab).toHaveCSS('font-size', '12px');
        await expect(tab).toHaveCSS('font-weight', '600');
        await expect(tab).toHaveCSS('box-shadow', 'none');
        expect(parseFloat(await tab.evaluate((el) => getComputedStyle(el).transitionDuration))).toBeLessThanOrEqual(0.15);
      }

      const selected = list.getByRole('tab', { selected: true });
      await expect(selected).toHaveText(/Tạo Sự kiện/);
      await expect(selected).toHaveCSS('background-color', c.selected.bg);
      await expect(selected).toHaveCSS('color', c.selected.fg);
      for (const tab of await list.getByRole('tab', { selected: false }).all()) {
        await expect(tab).toHaveCSS('background-color', TRANSPARENT);
        await expect(tab).toHaveCSS('color', c.muted);
        await expect(tab).toHaveCSS('opacity', '1');
        await expect(tab.locator('span').first()).toHaveCSS('opacity', '1');
      }

      const progress = selected.locator('.landing-tab-progress');
      await expect(progress).toHaveCSS('background-color', c.progress);
      expect(c.progress).not.toBe(c.selected.bg);
      expect((await progress.boundingBox())!.height).toBe(3);
      await expect.poll(async () => (await progress.boundingBox())?.width ?? 0).toBeGreaterThan(0);

      // Dưới `sm`: lưới 2×2 bo 28, mỗi mục vẫn là pill.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(list).toHaveCSS('display', 'grid');
      await expect(list).toHaveCSS('border-top-left-radius', '28px');
      expect((await list.evaluate((el) => getComputedStyle(el).gridTemplateColumns)).split(' ')).toHaveLength(2);
      for (const tab of await tabs.all()) expect(await isPill(tab)).toBe(true);
    });

    test('khung demo: ink-block bo 28 (tối viền ink-border); thẻ sáng trong khung nền surface hairline; ảnh duotone; "✓ Hợp lệ" bằng token', async ({
      page,
    }) => {
      await openLanding(page, { width: 1280, height: 900 });
      const frame = page.locator('[data-slot="product-demo-frame"]');
      await expect(frame).toHaveAttribute('data-surface', 'ink');
      await expect(frame).toHaveCSS('background-color', c.ink);
      await expect(frame).toHaveCSS('border-top-left-radius', '28px');
      await expect(frame).toHaveCSS('border-top-width', scheme === 'dark' ? '1px' : '0px');
      if (scheme === 'dark') await expect(frame).toHaveCSS('border-top-color', INK_BORDER);

      const card = frame.getByText('Tên Sự kiện').locator('..');
      await expect(card).toHaveCSS('background-color', c.surface);
      expect(await paintedShadows(card)).toEqual([`${c.chartGrid} 0px 0px 0px 1px`]);
      await expect(frame.getByText('Tên Sự kiện')).toHaveCSS('font-size', '14px');
      await expect(page.getByRole('tabpanel').getByRole('heading', { level: 3 })).toHaveCSS('font-size', '28px');

      await page.getByRole('tab', { name: /Trang bán vé/ }).click();
      const image = frame.locator('.duotone-image');
      await expect(image).toHaveCSS('background-image', /linear-gradient/);
      await expect(frame.getByText('Giải cờ vua tháng 12').locator('../..')).toHaveCSS('background-color', c.surface);

      await page.getByRole('tab', { name: /Soát vé/ }).click();
      const valid = frame.getByText('✓ Hợp lệ · Vé VIP');
      await expect(valid).toHaveCSS('background-color', 'rgb(91, 214, 138)');
      await expect(valid).toHaveCSS('color', 'rgb(17, 18, 9)');
    });

    test('số liệu: một khối mực chứa 4 landing-stat, 4 cột từ lg (2 ở md, 1 ở 390); số chanh display-stat; đơn vị mảnh 28; mô tả body-sm ink-muted; không nhấc khi hover', async ({
      page,
    }) => {
      await openLanding(page);
      const block = statsBlock(page);
      await expect(block).toHaveCount(1);
      await expect(block).toHaveAttribute('data-surface', 'ink');
      await expect(block).toHaveCSS('background-color', c.ink);
      await expect(block).toHaveCSS('border-top-left-radius', '28px');
      await expect(block.locator('[data-slot="landing-stat"]')).toHaveCount(4);
      await expect(page.locator('[data-slot="landing-stat"]')).toHaveCount(4);
      const list = block.getByRole('list');
      const stat = block.locator('[data-slot="landing-stat"]').first();
      const [value, unit, body] = await stat.locator('> span').all();

      for (const [width, columns, figure, padding] of [
        [390, 1, '44px', ['32px', '24px']],
        [768, 2, '112px', ['40px', '48px']],
        [1280, 4, '112px', ['40px', '48px']],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        expect((await list.evaluate((el) => getComputedStyle(el).gridTemplateColumns)).split(' ')).toHaveLength(columns);
        await expect(list).toHaveCSS('column-gap', '16px');
        await expect(block).toHaveCSS('padding-top', padding[0]);
        await expect(block).toHaveCSS('padding-bottom', padding[0]);
        await expect(block).toHaveCSS('padding-left', padding[1]);
        await expect(block).toHaveCSS('padding-right', padding[1]);
        await expect(value!).toHaveCSS('font-size', figure);
        await expect(value!).toHaveCSS('font-weight', '800');
        await expect(value!).toHaveCSS('color', c.inkAccent);
        await expect(value!).toHaveCSS('font-variant-numeric', /tabular-nums/);
        await expect(unit!).toHaveText('ngày giữ tiền');
        await expect(unit!).toHaveCSS('font-size', '28px');
        await expect(unit!).toHaveCSS('font-weight', '300');
        await expect(unit!).toHaveCSS('color', INK_FOREGROUND);
        await expect(body!).toHaveCSS('font-size', '14px');
        await expect(body!).toHaveCSS('color', INK_MUTED);
      }

      // Cột không phải thẻ: không nền, không bo. Hover đo ở `describe('chuột')` bên dưới.
      await expect(stat).toHaveCSS('background-color', TRANSPARENT);
      await expect(stat).toHaveCSS('border-top-left-radius', '0px');
    });

    // Preset iPhone SE, Pixel 5 là máy cảm ứng: `(hover: hover)` không khớp nên biến thể `hover:` của Tailwind không bao giờ
    // áp. Đo hover trên ngữ cảnh có chuột.
    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('số liệu: rê chuột lên cột không nhấc', async ({ page }) => {
        await openLanding(page, { width: 1280, height: 900 });
        expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true);
        const stat = statsBlock(page).locator('[data-slot="landing-stat"]').first();
        await stat.scrollIntoViewIfNeeded();
        const before = (await stat.boundingBox())!;
        await stat.hover();
        expect(await stat.evaluate((el) => el.matches(':hover'))).toBe(true);
        await expect(stat).toHaveCSS('transform', 'none');
        await expect(stat).toHaveCSS('translate', 'none');
        expect((await stat.boundingBox())!.y).toBe(before.y);
      });
    });

    test('khối cuối: khối chanh (data-surface brand) bo 28; tiêu đề display một cụm mảnh; nút button-ink cao 60, vòng focus-on-brand; từ md tiêu đề trái nút phải', async ({
      page,
      browserName,
    }) => {
      await openLanding(page, { width: 1280, height: 900 });
      const block = finalBlock(page);
      await expect(block).toHaveAttribute('data-surface', 'brand');
      await expect(block).toHaveCSS('background-color', c.brand);
      await expect(block).toHaveCSS('color', ON_BRAND);
      await expect(block).toHaveCSS('border-top-left-radius', '28px');
      await expect(block).toHaveCSS('padding-top', '48px');
      await expect(block).toHaveCSS('padding-left', '56px');
      // Rộng hết khung như hero.
      expect((await block.boundingBox())!.width).toBe((await heroBlock(page).boundingBox())!.width);

      const title = block.getByRole('heading', { level: 2, name: 'Sẵn sàng mở bán Sự kiện tiếp theo?' });
      await expect(title).toHaveCSS('font-size', '64px');
      await expect(title).toHaveCSS('font-weight', '800');
      await expect(title).toHaveCSS('color', ON_BRAND);
      await expect(title).toHaveCSS('overflow', 'visible');
      await expect(title.locator('span')).toHaveCount(1);
      await expect(title.locator('span')).toHaveText('Sẵn sàng mở bán');
      await expect(title.locator('span')).toHaveCSS('font-weight', '300');

      const cta = block.getByRole('link', { name: 'Bắt đầu bán vé' });
      await expect(cta).toHaveAttribute('href', REGISTER_HREF);
      expect((await cta.boundingBox())!.height).toBe(60);
      await expect(cta).toHaveCSS('background-color', c.buttonInk.bg);
      await expect(cta).toHaveCSS('color', c.buttonInk.fg);
      expect(await isPill(cta)).toBe(true);
      await focusByKeyboard(page, cta, browserName);
      await expect(cta).toHaveCSS('outline-color', ON_BRAND);
      await expect(cta).toHaveCSS('outline-width', '3px');
      await expect(cta).toHaveCSS('outline-offset', '3px');

      const desktop = { title: (await title.boundingBox())!, cta: (await cta.boundingBox())! };
      expect(desktop.cta.x).toBeGreaterThanOrEqual(desktop.title.x + desktop.title.width);
      expect(desktop.cta.y).toBeGreaterThan(desktop.title.y);
      expect(desktop.cta.y + desktop.cta.height).toBeLessThan(desktop.title.y + desktop.title.height);

      // Dưới `md` xếp chồng, căn trái; nút rộng hết khối.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(title).toHaveCSS('font-size', '44px');
      await expect(block).toHaveCSS('padding-top', '32px');
      await expect(block).toHaveCSS('padding-left', '24px');
      const mobile = { block: (await block.boundingBox())!, title: (await title.boundingBox())!, cta: (await cta.boundingBox())! };
      expect(mobile.cta.y).toBeGreaterThanOrEqual(mobile.title.y + mobile.title.height);
      expect(mobile.cta.x).toBe(mobile.title.x);
      expect(mobile.cta.width).toBe(mobile.block.width - 48);
    });

    test('vòng focus (3px cách 3px) của mọi phần tử focus được không bị khung overflow cắt', async ({ page }) => {
      await openLanding(page);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const clipped = await page.evaluate(() => {
          const ring = 6;
          const tabbable = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter(
            (el) => el.tabIndex >= 0 && el.getClientRects().length > 0,
          );
          const out: string[] = [];
          for (const el of tabbable) {
            const r = el.getBoundingClientRect();
            for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
              const style = getComputedStyle(box);
              if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
              const b = box.getBoundingClientRect();
              if (r.left - ring < b.left || r.right + ring > b.right || r.top - ring < b.top || r.bottom + ring > b.bottom) {
                out.push(`${el.textContent?.trim() || el.getAttribute('aria-label')} trong ${box.tagName}.${box.getAttribute('class')}`);
              }
            }
          }
          return out;
        });
        expect(clipped).toEqual([]);
      }
    });

    test('giảm chuyển động: không animation; marquee tĩnh xuống dòng, bản lặp ẩn; demo không tự chuyển', async ({ page }) => {
      await openLanding(page);
      const list = page.getByRole('list', { name: 'Phù hợp với' });
      await expect(list).toHaveCSS('flex-wrap', 'wrap');
      await expect(list).toHaveCSS('animation-name', 'none');
      const dups = list.locator('li[aria-hidden="true"]');
      await expect(dups).toHaveCount(8);
      for (const dup of await dups.all()) await expect(dup).toBeHidden();
      await expect(page.locator('[data-slot="product-demo"]')).toHaveAttribute('data-autoplay', 'off');
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    });

    test('320×667: không cuộn ngang; tab demo thấy đủ 4 mục trong khung', async ({ page }) => {
      await openLanding(page, { width: 320, height: 667, reduce: false });
      await expect(page.locator('[data-slot="landing-stat"]')).toHaveCount(4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const tabs = demoTablist(page).getByRole('tab');
      await expect(tabs).toHaveCount(4);
      for (const tab of await tabs.all()) {
        const box = (await tab.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        // Nhãn nằm trọn trong mục.
        expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    });
  });
}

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

// Story 12.14-a: bo góc trong khung `product-demo` theo DESIGN.md › Shapes: ô nhập mini là ô nhập (`rounded.sm` 12),
// cột biểu đồ mini bo hai góc trên `rounded.xs` 8 như cột `revenue-chart`. Các bản thu nhỏ khác (thẻ mini, hàng Hạng vé)
// giữ như 12.7.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('khung demo: ô nhập mini bo 12; cột biểu đồ mini bo 8 hai góc trên, đáy vuông', async ({ page }) => {
      for (const width of [390, 1280]) {
        await openLanding(page, { width, height: 900 });
        const frame = page.locator('[data-slot="product-demo-frame"]');
        for (const text of ['Giải cờ vua tháng 12', 'Vé thường · 50.000đ · 60 vé', 'Vé VIP · 120.000đ · 20 vé']) {
          const field = frame.getByText(text, { exact: true });
          await expect(field).toHaveCSS('border-top-left-radius', '12px');
          await expect(field).toHaveCSS('border-bottom-right-radius', '12px');
          expect(Math.round((await field.boundingBox())!.height)).toBe(36);
        }

        await page.getByRole('tab', { name: /Doanh thu/ }).click();
        const bars = frame.locator('.landing-bar-grow');
        await expect(bars).toHaveCount(7);
        for (const bar of await bars.all()) {
          await expect(bar).toHaveCSS('border-top-left-radius', '8px');
          await expect(bar).toHaveCSS('border-top-right-radius', '8px');
          await expect(bar).toHaveCSS('border-bottom-left-radius', '0px');
          await expect(bar).toHaveCSS('border-bottom-right-radius', '0px');
        }
      }
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-b:
//   - Quyết định 2: `button-ink` tối (nút cuối Landing) trên khối chanh tối giữ như spine. Mép nút so với khối chỉ
//     1.05:1, nhận diện bằng nhãn 17.81:1 (DESIGN.md › Tương phản › Component); sáng mép và nhãn cùng 14.39:1.
//   - `forced-colors` (Chromium): tab demo đang chọn nền `Highlight` chữ `HighlightText`, vạch tiến độ `HighlightText`;
//     khối mực (hero, số liệu, khung demo) và khối chanh `landing-cta` có mép `CanvasText` 1px nằm trong khối; các cột
//     `landing-stat` không có mép riêng; chế độ thường trước và sau như cũ.
// Tỉ lệ tương phản tính bằng `e2e/contrast.ts`.
// ---------------------------------------------------------------------------------------------------------------

const BUTTON_INK_1214B = { light: { edge: 14.39, label: 14.39 }, dark: { edge: 1.05, label: 17.81 } } as const;

for (const scheme of ['light', 'dark'] as const) {
  const c = LANDING_PALETTE[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('nút cuối Landing (button-ink) trên khối chanh: giữ như spine; tối mép 1.05:1, nhãn 17.81:1; sáng mép và nhãn 14.39:1', async ({
      page,
    }) => {
      await openLanding(page, { width: 1280, height: 900 });
      const block = finalBlock(page);
      const cta = block.getByRole('link', { name: 'Bắt đầu bán vé' });
      await expect(block).toHaveAttribute('data-surface', 'brand');
      await expect(block).toHaveCSS('background-color', c.brand);
      await expect(cta).toHaveCSS('background-color', c.buttonInk.bg);
      await expect(cta).toHaveCSS('color', c.buttonInk.fg);
      await expect(cta).toHaveCSS('border-top-width', '0px');
      const fill = await cssColor(cta, 'background-color');
      expect(ratio(fill, await cssColor(block, 'background-color'))).toBe(BUTTON_INK_1214B[scheme].edge);
      expect(ratio(await cssColor(cta, 'color'), fill)).toBe(BUTTON_INK_1214B[scheme].label);
    });

    test('header Landing (không phải thanh mực): "Đăng nhập" giữ button-secondary sm (nền surface, viền 1px border)', async ({
      page,
    }) => {
      await openLanding(page);
      const login = headerLogin(page);
      await expect(login).toBeVisible();
      expect(await login.evaluate((el) => el.closest('[data-surface="ink"]'))).toBeNull();
      await expect(login).toHaveCSS('background-color', c.surface);
      await expect(login).toHaveCSS('border-top-width', '1px');
      await expect(login).toHaveCSS('border-top-color', c.chartGrid);
      await expect(login).toHaveCSS('color', c.text);
    });

    test('forced-colors: tab demo chọn nền Highlight chữ HighlightText, vạch tiến độ HighlightText (nằm trên Highlight); khối mực và khối chanh có mép CanvasText 1px trong khối, cột landing-stat không; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      // Đồng hồ giả, dừng sau khi tải: demo không tự chuyển tab (6 giây) trong lúc đo dù máy chậm; vạch tiến độ (CSS)
      // vẫn có.
      await page.clock.install();
      await openLanding(page, { width: 1280, height: 900, reduce: false });
      // Nhảy 1 giây rồi dừng (đích phải còn ở tương lai khi lệnh tới; tự chuyển tab ở 6 giây nên không chạy).
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.mouse.move(0, 0);
      await expect(page.locator('[data-slot="product-demo"]')).toHaveAttribute('data-autoplay', 'on');
      const selected = demoTablist(page).getByRole('tab', { selected: true });
      const progress = selected.locator('.landing-tab-progress');
      await expect(progress).toHaveCount(1);
      const demoFrame = page.locator('[data-slot="product-demo-frame"]');
      const blocks = [heroBlock(page), statsBlock(page), demoFrame, finalBlock(page)];
      const stat = page.locator('[data-slot="landing-stat"]').first();
      const snapshot = async () => ({
        selected: await computed(selected, PAINT_PROPS),
        progress: await computed(progress, ['background-color']),
        blocks: await Promise.all(
          blocks.map((block) => computed(block, ['outline-style', 'outline-width', 'outline-offset'])),
        ),
        stat: await computed(stat, ['outline-style']),
      });
      const before = await snapshot();
      expect(before.selected['background-color']).toBe(c.selected.bg);
      expect(before.progress['background-color']).toBe(c.progress);
      for (const block of before.blocks) expect(block['outline-style']).toBe('none');

      await page.emulateMedia({ forcedColors: 'active' });
      const canvasText = await systemColor(page, 'CanvasText');
      await expect(selected).toHaveCSS('background-color', await systemColor(page, 'Highlight'));
      await expect(selected).toHaveCSS('color', await systemColor(page, 'HighlightText'));
      // Vạch nằm trên nền `Highlight` của tab: chỉ `HighlightText` chắc chắn tương phản với nền đó.
      await expect(progress).toHaveCSS('background-color', await systemColor(page, 'HighlightText'));
      for (const block of blocks) {
        await expect(block).toHaveAttribute('data-surface', /^(ink|brand)$/);
        await expect(block).toHaveCSS('outline-style', 'solid');
        await expect(block).toHaveCSS('outline-width', '1px');
        await expect(block).toHaveCSS('outline-offset', '-1px');
        await expect(block).toHaveCSS('outline-color', canvasText);
      }
      await expect(stat).toHaveAttribute('data-surface', 'ink');
      await expect(stat).toHaveCSS('outline-style', 'none');

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await snapshot()).toEqual(before);
    });
  });
}

// Story 12.14-c:
//   - Vạch quét của khung demo "Soát vé" phẳng, không glow (Quyết định 2: bỏ `box-shadow: 0 0 12px var(--primary)`);
//     chuyển động quét giữ nguyên (Q9 chưa chốt). Giảm chuyển động thì không chạy.
//   - Tiêu đề display hai dòng không để dấu chồng dòng dưới chạm chân chữ dòng trên (Quyết định 3): `#landing-title`
//     line-height 48 ở 44px (dưới `md`, `display` thu về `display-sm`), 68 ở 64px (từ `md`). Số liệu `display-stat` giữ
//     line-height 1.0, cả dưới `md` khi thu về cỡ 44 của `display-sm`.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('vạch quét "Soát vé": không box-shadow, animation landing-sweep vẫn chạy; reduce: không animation', async ({
      page,
    }) => {
      for (const reduce of [false, true]) {
        await openLanding(page, { width: 1280, height: 900, reduce });
        await page.getByRole('tab', { name: /Soát vé/ }).click();
        const sweep = page.locator('.landing-sweep');
        await expect(sweep).toBeVisible();
        const line = await sweep.evaluate((el) => {
          const after = getComputedStyle(el, '::after');
          return {
            shadow: after.boxShadow,
            name: after.animationName,
            duration: after.animationDuration,
            running: el
              .getAnimations({ subtree: true })
              .some((a) => (a as CSSAnimation).animationName === 'landing-sweep'),
          };
        });
        expect(line.shadow).toBe('none');
        expect(line, reduce ? 'reduce' : 'no-preference').toMatchObject(
          reduce ? { name: 'none', running: false } : { name: 'landing-sweep', duration: '1.6s', running: true },
        );
      }
    });

    test('số liệu display-stat: 44px line-height 44 ở 390, 112px line-height 112 ở 1280', async ({ page }) => {
      await openLanding(page);
      const value = statsBlock(page).locator('[data-slot="landing-stat"]').first().locator('> span').first();
      await expect(value).toHaveClass(/\btext-display-stat\b/);
      for (const [width, size] of [
        [390, '44px'],
        [1280, '112px'],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await expect(value, `${width}px`).toHaveCSS('font-size', size);
        await expect(value, `${width}px`).toHaveCSS('line-height', size);
      }
    });

    test('h1 #landing-title: line-height 48 ở 44px (390), 68 ở 64px (1280)', async ({ page }) => {
      await openLanding(page);
      const h1 = page.locator('#landing-title');
      for (const [width, size, leading] of [
        [390, '44px', '48px'],
        [1280, '64px', '68px'],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await expect(h1).toHaveCSS('font-size', size);
        await expect(h1).toHaveCSS('line-height', leading);
      }
    });
  });
}
