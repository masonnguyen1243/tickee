import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';

import { PORT_PUBLIC_EVENT } from '../playwright.config';
import { computed, cssColor, ratio, systemColor } from './contrast';
import { expect, test } from './fixtures';
import { mockIdentityApi } from './identity-mock';
import {
  PRICEY_EVENT_NAME,
  PRICEY_TIER_NAME,
  SLUG_BROKEN_IMAGE,
  SLUG_DRAFT,
  SLUG_HIDDEN,
  SLUG_ON_SALE,
  SLUG_PRICEY,
  SLUG_SLOW_IMAGE,
  SLUG_WITH_IMAGE,
  SOLID_IMAGE_URL,
  TIER_FREE_ID,
  TIER_PAID_ID,
  TIER_PRICEY_ID,
} from './public-event-api';

/*
 * Trang Sự kiện công khai `/e/{slug}` (Story 2.11-b). Phần tĩnh SSR lấy từ API giả `e2e/public-event-api.ts` (server
 * Next riêng có `API_INTERNAL_URL`); `/availability` gọi từ trình duyệt nên giả bằng `page.route`. Ảnh Sự kiện (Story
 * 4.8-b): API giả cũng phục vụ ảnh một màu (xanh lá), ảnh 404 và ảnh trả chậm cho hero và ảnh OG.
 */

const ORIGIN = `http://localhost:${PORT_PUBLIC_EVENT}`;
test.use({ baseURL: ORIGIN, timezoneId: 'America/New_York' });

type Tier = { ticketTypeId: string; status: string; remaining: number; saleStartsAt: string | null };
type Availability = { eventReason: string | null; tiers: Tier[] };
type Reply = { status: number; body: unknown };

const tier = (ticketTypeId: string, patch: Partial<Tier> = {}): Tier => ({
  ticketTypeId,
  status: 'on_sale',
  remaining: 50,
  saleStartsAt: null,
  ...patch,
});
const ok = (eventReason: string | null, tiers: Tier[]): Reply => ({ status: 200, body: { eventReason, tiers } });
const ON_SALE = ok(null, [tier(TIER_FREE_ID), tier(TIER_PAID_ID, { remaining: 120 })]);

/** Giả `/availability`; trả về hàm đổi phản hồi và số lần đã gọi. */
async function mockAvailability(page: Page, initial: Reply) {
  let reply = initial;
  let calls = 0;
  await page.route('**/v1/events/*/availability', async (route) => {
    calls += 1;
    await route.fulfill({
      status: reply.status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true' },
      body: JSON.stringify(reply.body),
    });
  });
  return {
    set: (next: Reply) => {
      reply = next;
    },
    calls: () => calls,
  };
}

const tierRow = (page: Page, name: string) =>
  page.locator('[data-slot^="ticket-tier-row"]').filter({ has: page.getByRole('heading', { name }) });

/** Ảnh đã tải xong và vẽ được (không phải ảnh hỏng). */
const expectLoaded = (image: Locator) =>
  expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

/** Màu điểm ảnh (x, y) của một ảnh PNG/JPEG. */
async function pixelAt(image: Buffer, x: number, y: number) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return { r: data[i]!, g: data[i + 1]!, b: data[i + 2]! };
}

/** Điểm ảnh thuộc ảnh Sự kiện một màu xanh lá (có thể đã phủ lớp tối mỏng). */
const isGreen = ({ r, g, b }: { r: number; g: number; b: number }) => g > 120 && g > r + 60 && g > b + 60;
/** Lề phải của ảnh OG (không bao giờ có chữ), gần trên, nơi lớp tối mỏng nhất; và gần đáy, nơi lớp tối đậm nhất. */
const OG_TOP = { x: 1160, y: 140 } as const;
const OG_BOTTOM = { x: 1160, y: 620 } as const;
/** Trong lề trên-trái, gần tâm quầng chanh của nền gradient (ảnh OG không ảnh). */
const OG_GLOW = { x: 40, y: 20 } as const;
/** Điểm ảnh của quầng chanh: đỏ và xanh lá đều trội hẳn xanh lam. */
const isLime = ({ r, g, b }: { r: number; g: number; b: number }) => r > b + 60 && g > b + 60;

test.beforeEach(async ({ page }) => {
  await mockIdentityApi(page, {}, { origin: ORIGIN });
});

test('đang bán: hero, hàng BTC, Hạng vé "Còn N vé", không banner', async ({ page }) => {
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);

  const hero = page.locator('[data-slot="event-hero"]');
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Giải chạy Hồ Gươm mùa thu 2026');
  // Giờ theo Việt Nam dù máy ở New York.
  await expect(hero).toContainText('Chủ nhật, 15/11/2026 · 07:00 – 17:00');
  const venue = hero.getByRole('link', { name: /Hồ Hoàn Kiếm, Hà Nội/ });
  await expect(venue).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  await expect(page.locator('[data-slot="event-organizer"]')).toHaveText('Tổ chức bởi CLB Chạy Bộ Phố Cổ');
  await expect(page.getByRole('heading', { name: 'Chính sách hoàn vé' })).toBeVisible();
  // Không có ảnh Sự kiện: gradient như trước.
  await expect(hero.locator('[data-slot="event-hero-fallback"]')).toBeVisible();
  await expect(hero.locator('[data-slot="event-hero-image"]')).toHaveCount(0);

  const free = tierRow(page, 'Vé phổ thông');
  await expect(free).toContainText('Miễn phí');
  await expect(free).toContainText('Còn 50 vé');
  await expect(free).toHaveAttribute('data-slot', 'ticket-tier-row');
  await expect(tierRow(page, 'Vé VIP')).toContainText('300.000đ');
  await expect(tierRow(page, 'Vé VIP')).toContainText('Còn 120 vé');
  await expect(page.locator('[data-slot="status-banner"]')).toHaveCount(0);
  // Story 3.1: Hạng vé đang bán có stepper; chưa chọn thì nút "Mua" tắt kèm lời nhắc.
  await expect(page.getByRole('group', { name: 'Số vé Vé VIP' })).toBeVisible();
  const bar = page.locator('[data-slot="purchase-bar"]');
  await expect(bar).toContainText('Chọn vé để tiếp tục');
  await expect(bar.getByRole('button', { name: 'Mua' })).toBeDisabled();
});

test('sắp hết: "Còn 7 vé" đậm màu thương hiệu', async ({ page }) => {
  await mockAvailability(page, ok(null, [tier(TIER_FREE_ID, { remaining: 7 }), tier(TIER_PAID_ID)]));
  await page.goto(`/e/${SLUG_ON_SALE}`);

  const status = tierRow(page, 'Vé phổ thông').locator('[data-slot="ticket-tier-status"]');
  await expect(status).toHaveText('Còn 7 vé');
  await expect(status).toHaveClass(/font-bold/);
  await expect(status).toHaveClass(/text-brand-text/);
  await expect(tierRow(page, 'Vé VIP').locator('[data-slot="ticket-tier-status"]')).not.toHaveClass(/text-brand-text/);
});

test('chưa mở bán: giờ mở theo giờ Việt Nam, viền nét đứt', async ({ page }) => {
  await mockAvailability(
    page,
    ok(null, [tier(TIER_FREE_ID), tier(TIER_PAID_ID, { status: 'not_started', saleStartsAt: '2026-11-14T08:00:00+07:00' })]),
  );
  await page.goto(`/e/${SLUG_ON_SALE}`);

  const paid = tierRow(page, 'Vé VIP');
  await expect(paid).toContainText('Chưa mở bán · mở Thứ bảy, 14/11/2026 · 08:00');
  await expect(paid).toHaveAttribute('data-slot', 'ticket-tier-row-unavailable');
  await expect(paid).toHaveCSS('border-top-style', 'dashed');
});

test('tạm ngừng một phần: banner "Một số Hạng vé đang tạm ngừng bán."', async ({ page }) => {
  await mockAvailability(page, ok('paused', [tier(TIER_FREE_ID), tier(TIER_PAID_ID, { status: 'paused' })]));
  await page.goto(`/e/${SLUG_ON_SALE}`);

  const banner = page.locator('[data-slot="status-banner"]');
  await expect(banner).toHaveText('Một số Hạng vé đang tạm ngừng bán.');
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  await expect(banner.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0);
  await expect(tierRow(page, 'Vé VIP')).toContainText('Tạm ngừng bán');
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');
});

test('Ẩn: 200, banner warning, Hạng vé "Không nhận Đơn", noindex', async ({ page }) => {
  await mockAvailability(
    page,
    ok('hidden', [tier(TIER_FREE_ID, { status: 'unavailable' }), tier(TIER_PAID_ID, { status: 'unavailable' })]),
  );
  const response = await page.goto(`/e/${SLUG_HIDDEN}`);

  expect(response?.status()).toBe(200);
  const banner = page.locator('[data-slot="status-banner"]');
  await expect(banner).toHaveText('Sự kiện tạm dừng nhận Đơn');
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  await expect(page.locator('[data-slot="ticket-tier-row-unavailable"]')).toHaveCount(2);
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Không nhận Đơn');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('đang bán: không noindex', async ({ page }) => {
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
});

for (const [label, slug] of [
  ['nháp', SLUG_DRAFT],
  ['slug sai', 'khong-co-su-kien-nay'],
] as const) {
  test(`${label}: empty-state, HTTP 404, không nút`, async ({ page }) => {
    const response = await page.goto(`/e/${slug}`);

    expect(response?.status()).toBe(404);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Không tìm thấy Sự kiện này.');
    await expect(empty).toContainText('Kiểm tra lại link BTC gửi bạn.');
    await expect(empty.getByRole('button')).toHaveCount(0);
    await expect(empty.getByRole('link')).toHaveCount(0);
  });
}

test('availability lỗi: giá vẫn hiện, "Chưa tải được số vé." + "Thử lại"', async ({ page }) => {
  const availability = await mockAvailability(page, {
    status: 503,
    body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Lỗi giả lập', details: null } },
  });
  await page.goto(`/e/${SLUG_ON_SALE}`);

  // Query tự thử lại 5xx 2 lần trước khi báo lỗi.
  await expect(page.getByText('Chưa tải được số vé.')).toBeVisible({ timeout: 15_000 });
  await expect(tierRow(page, 'Vé VIP')).toContainText('300.000đ');
  await expect(page.locator('[data-slot="ticket-tier-status"]')).toHaveCount(0);

  availability.set(ON_SALE);
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');
  await expect(page.getByText('Chưa tải được số vé.')).toHaveCount(0);
});

test('quay lại tab: "Còn N vé" cập nhật không cần tải lại', async ({ page }) => {
  const availability = await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');

  availability.set(ok(null, [tier(TIER_FREE_ID, { remaining: 42 }), tier(TIER_PAID_ID, { remaining: 120 })]));
  await page.evaluate(() => {
    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      // Như trình duyệt thật: sự kiện nổi bọt lên `window`, nơi TanStack Query lắng nghe.
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    };
    setVisibility('hidden');
    setVisibility('visible');
  });
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 42 vé');
});

const switchTabAway = (page: Page) =>
  page.evaluate(() => {
    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    };
    setVisibility('hidden');
    setVisibility('visible');
  });

test('quay lại tab mà tải lại lỗi: báo lỗi, không giữ "Còn N vé" cũ', async ({ page }) => {
  const availability = await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');

  availability.set({
    status: 503,
    body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Lỗi giả lập', details: null } },
  });
  await switchTabAway(page);

  // Query tự thử lại 5xx 2 lần trước khi báo lỗi.
  await expect(page.getByText('Chưa tải được số vé.')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(page.getByText(/Còn \d+ vé/)).toHaveCount(0);
  await expect(tierRow(page, 'Vé VIP')).toContainText('300.000đ');
});

// Story 12.15-b: `TicketTierRow` nhận `tier` và `showStatus` từ `TicketPicker`; hai ca dưới giữ hợp đồng đó trên trang thật.
test('Story 12.15-b: /availability đang tải → mỗi ô Hạng vé có skeleton ở chỗ tình trạng, chưa có dòng tình trạng', async ({
  page,
}) => {
  await mockAvailability(page, ON_SALE);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/v1/events/*/availability', async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(`/e/${SLUG_ON_SALE}`);

  for (const name of ['Vé phổ thông', 'Vé VIP']) {
    const row = tierRow(page, name);
    await expect(row.locator('[data-slot="skeleton"]'), name).toHaveCount(1);
    await expect(row.locator('[data-slot="ticket-tier-status"]'), name).toHaveCount(0);
  }
  release();
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');
  await expect(page.locator('[data-slot^="ticket-tier-row"] [data-slot="skeleton"]')).toHaveCount(0);
});

test('Story 12.15-b: /availability thiếu một Hạng vé → ô đó chỉ hiện giá: không dòng tình trạng, không skeleton, không stepper', async ({
  page,
}) => {
  await mockAvailability(page, ok(null, [tier(TIER_FREE_ID)]));
  await page.goto(`/e/${SLUG_ON_SALE}`);
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');

  const vip = tierRow(page, 'Vé VIP');
  await expect(vip.locator('[data-slot="ticket-tier-price"]')).toHaveText('300.000đ');
  await expect(vip.locator('[data-slot="ticket-tier-status"]')).toHaveCount(0);
  await expect(vip.locator('[data-slot="skeleton"]')).toHaveCount(0);
  await expect(vip.locator('[data-slot="quantity-stepper"]')).toHaveCount(0);
});

test('chia sẻ dùng Web Share API với link trang', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        (window as unknown as { __shared: ShareData }).__shared = data;
        return Promise.resolve();
      },
    });
  });
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);

  await page.getByRole('button', { name: 'Chia sẻ' }).click();
  const shared = await page.evaluate(() => (window as unknown as { __shared?: ShareData }).__shared);
  expect(shared).toEqual({ title: 'Giải chạy Hồ Gươm mùa thu 2026', url: `${ORIGIN}/e/${SLUG_ON_SALE}` });
});

test('không có Web Share API: sao chép link, toast "Đã sao chép"', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    // `share` nằm trên prototype ở trình duyệt có hỗ trợ.
    delete (Navigator.prototype as { share?: unknown }).share;
    delete (navigator as { share?: unknown }).share;
  });
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);
  expect(await page.evaluate(() => 'share' in navigator)).toBe(false);

  await page.getByRole('button', { name: 'Chia sẻ' }).click();
  await expect(page.getByText('Đã sao chép')).toBeVisible();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${ORIGIN}/e/${SLUG_ON_SALE}`);
  }
});

// Story 12.2: "Chia sẻ" là `button-outline` trên khối mực (`event-hero` mang `data-surface="ink"`): viền và chữ
// `ink-foreground`, không nền; focus bằng bàn phím có vòng `focus-on-ink` (sáng #C6F135, tối #D2FF3F), 3px cách 3px.
for (const [scheme, ring] of [
  ['light', 'rgb(198, 241, 53)'],
  ['dark', 'rgb(210, 255, 63)'],
] as const) {
  test(`Story 12.2 (${scheme}): "Chia sẻ" là button-outline trên mực, vòng focus-on-ink`, async ({ page, browserName }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mockAvailability(page, ON_SALE);
    await page.goto(`/e/${SLUG_ON_SALE}`);
    const hero = page.locator('[data-slot="event-hero"]');
    await expect(hero).toHaveAttribute('data-surface', 'ink');

    const share = hero.getByRole('button', { name: 'Chia sẻ' });
    await expect(share).toHaveClass(/(^|\s)border-\[1\.5px\](\s|$)/);
    await expect(share).toHaveCSS('border-top-style', 'solid');
    await expect(share).toHaveCSS('border-top-color', 'rgb(243, 245, 234)');
    await expect(share).toHaveCSS('color', 'rgb(243, 245, 234)');
    await expect(share).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    // Cỡ `sm`: cao 40, chữ `button-sm` 14/600.
    await expect(share).toHaveCSS('height', '40px');
    await expect(share).toHaveCSS('font-size', '14px');
    await expect(share).toHaveCSS('font-weight', '600');

    // Lùi về link địa điểm rồi Tab tới "Chia sẻ". WebKit chỉ Tab qua nút và link khi giữ Option.
    const alt = browserName === 'webkit' ? 'Alt+' : '';
    await share.focus();
    await page.keyboard.press(`${alt}Shift+Tab`);
    await expect(hero.getByRole('link', { name: /Hồ Hoàn Kiếm, Hà Nội/ })).toBeFocused();
    await page.keyboard.press(`${alt}Tab`);
    await expect(share).toBeFocused();
    await expect(share).toHaveCSS('outline-style', 'solid');
    await expect(share).toHaveCSS('outline-width', '3px');
    await expect(share).toHaveCSS('outline-offset', '3px');
    await expect(share).toHaveCSS('outline-color', ring);
  });
}

test('320px không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);
  await expect(tierRow(page, 'Vé phổ thông')).toContainText('Còn 50 vé');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('≥ lg: 2 cột, Hạng vé bên phải và dính khi cuộn', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);

  const hero = await page.locator('[data-slot="event-hero"]').boundingBox();
  const tiers = page.getByRole('complementary', { name: 'Hạng vé' });
  const aside = await tiers.boundingBox();
  expect(hero && aside).toBeTruthy();
  // Khung công khai phải nở ra (không bị giữ ở 480px).
  expect(hero!.width).toBeGreaterThan(500);
  expect(aside!.x).toBeGreaterThanOrEqual(hero!.x + hero!.width);
  expect(Math.abs(aside!.y - hero!.y)).toBeLessThan(4);
  await expect(tiers.locator('> div')).toHaveCSS('position', 'sticky');
});

test('thẻ meta OG và ảnh OG 1200×630', async ({ page, request }) => {
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);

  await expect(page).toHaveTitle('Giải chạy Hồ Gươm mùa thu 2026 · Tickee');
  const meta = (property: string) => page.locator(`meta[property="${property}"]`);
  await expect(meta('og:title')).toHaveAttribute('content', 'Giải chạy Hồ Gươm mùa thu 2026 · Tickee');
  await expect(meta('og:description')).toHaveAttribute(
    'content',
    'Chủ nhật, 15/11/2026 · 07:00 – 17:00 · Hồ Hoàn Kiếm, Hà Nội',
  );
  await expect(meta('og:image:width')).toHaveAttribute('content', '1200');
  await expect(meta('og:image:height')).toHaveAttribute('content', '630');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', /opengraph-image/);

  const imageUrl = await meta('og:image').getAttribute('content');
  expect(imageUrl).toMatch(new RegExp(`^${ORIGIN}/e/${SLUG_ON_SALE}/opengraph-image`));
  const image = await request.get(imageUrl!);
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/png');
  // Kích thước thật đọc từ khối IHDR của PNG.
  const png = await image.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);

  // Không có ảnh Sự kiện (Story 4.8-b): nền gradient chanh như trước, không phải ảnh.
  expect(isGreen(await pixelAt(png, OG_TOP.x, OG_TOP.y))).toBe(false);
  const glow = await pixelAt(png, OG_GLOW.x, OG_GLOW.y);
  expect(isLime(glow), JSON.stringify(glow)).toBe(true);

  // Cùng route ảnh (đường dẫn có hậu tố hash do Next sinh) với Sự kiện nháp → 404.
  const draftImage = await request.get(new URL(imageUrl!).pathname.replace(SLUG_ON_SALE, SLUG_DRAFT));
  expect(draftImage.status()).toBe(404);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 4.8-b: ảnh Sự kiện ở hero và ảnh OG
// ---------------------------------------------------------------------------------------------------------------

// Story 12.4 (Quyết định 1): khung ảnh theo AC 12.4 thay tỉ lệ 16:9 / 2:1 cũ. Dưới `lg` cao 210px; từ `lg` ảnh nằm nửa
// trái của hero, cao ≥ 440px.
test('có ảnh: hero hiện ảnh object-cover cao 210px (≥ lg nửa trái, cao ≥ 440px), alt rỗng, không gradient', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_WITH_IMAGE}`);
  const hero = page.locator('[data-slot="event-hero"]');
  const image = hero.locator('[data-slot="event-hero-image"]');
  await expect(image).toHaveAttribute('src', SOLID_IMAGE_URL);
  await expect(image).toHaveAttribute('alt', '');
  await expect(image).toHaveClass(/object-cover/);
  await expectLoaded(image);
  await expect(hero.locator('[data-slot="event-hero-fallback"]')).toHaveCount(0);
  const mobile = (await image.boundingBox())!;
  expect(mobile.height).toBe(210);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(async () => (await image.boundingBox())!.height).toBeGreaterThanOrEqual(440);
  const box = (await image.boundingBox())!;
  const heroBox = (await hero.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(heroBox.x);
  expect(box.x + box.width).toBeLessThanOrEqual(heroBox.x + heroBox.width / 2);
});

test('ảnh tải lỗi: hero về gradient như khi không có ảnh', async ({ page }) => {
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_BROKEN_IMAGE}`);
  const hero = page.locator('[data-slot="event-hero"]');
  await expect(hero.locator('[data-slot="event-hero-fallback"]')).toBeVisible();
  await expect(hero.locator('[data-slot="event-hero-image"]')).toHaveCount(0);
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Giải chạy Hồ Gươm mùa thu 2026');
});

/** Đường dẫn ảnh OG của `slug` (cùng hậu tố hash do Next sinh với mọi slug), lấy từ thẻ meta của trang đang bán. */
async function ogImagePath(page: Page, slug: string): Promise<string> {
  await mockAvailability(page, ON_SALE);
  await page.goto(`/e/${SLUG_ON_SALE}`);
  const url = await page.locator('meta[property="og:image"]').getAttribute('content');
  return new URL(url!).pathname.replace(SLUG_ON_SALE, slug);
}

test('ảnh OG có ảnh Sự kiện: ảnh phủ kín 1200×630 (WebP đã đổi), lớp tối phía dưới', async ({ page, request }) => {
  const image = await request.get(await ogImagePath(page, SLUG_WITH_IMAGE));
  expect(image.status()).toBe(200);
  expect(image.headers()['content-type']).toBe('image/png');
  const png = await image.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);

  const top = await pixelAt(png, OG_TOP.x, OG_TOP.y);
  expect(isGreen(top), JSON.stringify(top)).toBe(true);
  // Phủ kín cả khung: sát mép trái và mép phải cũng là ảnh, không còn nền gradient chanh.
  for (const [x, y] of [
    [4, 140],
    [1195, 140],
  ] as const) {
    const p = await pixelAt(png, x, y);
    expect(isGreen(p), `(${x}, ${y}) ${JSON.stringify(p)}`).toBe(true);
  }
  const bottom = await pixelAt(png, OG_BOTTOM.x, OG_BOTTOM.y);
  expect(bottom.g, JSON.stringify(bottom)).toBeLessThan(top.g - 80);
});

for (const [label, slug] of [
  ['ảnh 404', SLUG_BROKEN_IMAGE],
  ['ảnh quá 3 giây', SLUG_SLOW_IMAGE],
] as const) {
  test(`ảnh OG khi ${label}: vẫn 200, bản gradient`, async ({ page, request }) => {
    const path = await ogImagePath(page, slug);
    const started = Date.now();
    const image = await request.get(path, { timeout: 20_000 });
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(isGreen(await pixelAt(png, OG_TOP.x, OG_TOP.y))).toBe(false);
    const glow = await pixelAt(png, OG_GLOW.x, OG_GLOW.y);
    expect(isLime(glow), JSON.stringify(glow)).toBe(true);
    // Không chờ hết ảnh chậm (6 giây): bỏ sau 3 giây.
    expect(Date.now() - started).toBeLessThan(5_500);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.4: Trang Sự kiện và header công khai theo "Mực & Chanh" (DESIGN.md › Người mua), ở cả sáng và tối
// ---------------------------------------------------------------------------------------------------------------

/**
 * Màu theo chế độ (globals.css): `surface`, `sunken`, `border`, `text`, `muted`, `brand`, `brandText` (chữ thương hiệu
 * trên nền sáng), `inkBorder`, `buttonInk` (nền và chữ của `button-ink`), `barText` (chữ của `purchase-bar`).
 */
const PALETTE = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    border: 'rgb(220, 221, 210)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    brand: 'rgb(198, 241, 53)',
    brandText: 'rgb(74, 102, 0)',
    inkBorder: 'rgb(43, 46, 34)',
    buttonInk: { bg: 'rgb(17, 18, 9)', fg: 'rgb(198, 241, 53)' },
    barText: 'rgb(243, 245, 234)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    border: 'rgb(43, 46, 34)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    brand: 'rgb(210, 255, 63)',
    brandText: 'rgb(210, 255, 63)',
    inkBorder: 'rgb(43, 46, 34)',
    buttonInk: { bg: 'rgb(243, 245, 234)', fg: 'rgb(11, 12, 8)' },
    barText: 'rgb(17, 18, 9)',
  },
} as const;
const ON_BRAND = 'rgb(17, 18, 9)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

const heroOf = (page: Page) => page.locator('[data-slot="event-hero"]');
const purchaseBar = (page: Page) => page.locator('[data-slot="purchase-bar"]');
const plusOf = (page: Page, name: string) => page.getByRole('button', { name: `Tăng số vé ${name}` });
const minusOf = (page: Page, name: string) => page.getByRole('button', { name: `Giảm số vé ${name}` });
const valueOf = (page: Page, name: string) =>
  page.getByRole('group', { name: `Số vé ${name}` }).locator('[data-slot="quantity-stepper-value"]');

/** Số dòng chữ một phần tử chiếm (mỗi dòng là một hình chữ nhật của Range trên nội dung). */
const lineCount = (locator: Locator) =>
  locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });

for (const scheme of ['light', 'dark'] as const) {
  const c = PALETTE[scheme];

  test.describe(`Story 12.4 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('hero 390px: đệm 10, bo 28, cách mép 10px; fallback duotone cao 210; eyebrow chanh; h1 44px; icon tròn 22px; hàng BTC trong hero', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const hero = heroOf(page);

      const box = (await hero.boundingBox())!;
      expect(box.x).toBe(10);
      expect(box.width).toBe(370);
      for (const side of ['top', 'right', 'bottom', 'left']) await expect(hero).toHaveCSS(`padding-${side}`, '10px');
      await expect(hero).toHaveCSS('border-top-left-radius', '28px');

      // Không ảnh: khung `duotone-image` không có `<img>`, nền gradient `duotone-mid` → mực, không coral.
      const fallback = hero.locator('[data-slot="event-hero-fallback"]');
      await expect(fallback).toHaveClass(/(^|\s)duotone-image(\s|$)/);
      await expect(fallback).toHaveCSS('background-image', /linear-gradient/);
      await expect(fallback.locator('img')).toHaveCount(0);
      expect((await fallback.boundingBox())!.height).toBe(210);

      // Eyebrow: ngày giờ bắt đầu, viết hoa, chanh trên mực.
      const eyebrow = hero.getByText('Chủ nhật, 15/11/2026 · 07:00', { exact: true });
      await expect(eyebrow).toHaveCSS('text-transform', 'uppercase');
      await expect(eyebrow).toHaveCSS('color', c.brand);
      await expect(eyebrow).toHaveCSS('font-size', '12px');

      const h1 = hero.getByRole('heading', { level: 1 });
      await expect(h1).toHaveCSS('font-size', '44px');
      await expect(h1).toHaveCSS('font-weight', '800');
      // Tên không có " — ": một khối, không có phần mảnh.
      await expect(h1.locator('span')).toHaveCount(0);

      // Meta: icon trong tròn 22px nền chanh, glyph `on-brand`; link địa điểm gạch dưới 2px chanh.
      const icons = hero.locator('ul > li > span[aria-hidden="true"]');
      await expect(icons).toHaveCount(2);
      for (const icon of await icons.all()) {
        const iconBox = (await icon.boundingBox())!;
        expect([iconBox.width, iconBox.height]).toEqual([22, 22]);
        await expect(icon).toHaveCSS('background-color', c.brand);
        await expect(icon).toHaveCSS('color', ON_BRAND);
      }
      const venue = hero.getByRole('link', { name: /Hồ Hoàn Kiếm, Hà Nội/ });
      await expect(venue).toHaveCSS('text-decoration-thickness', '2px');
      await expect(venue).toHaveCSS('text-decoration-color', c.brand);

      // Hàng BTC ở cuối hero: viền trên `ink-border`, avatar tròn chanh 32px, "Tổ chức bởi …" và "Chia sẻ" cùng hàng.
      const organizer = hero.locator('[data-slot="event-organizer"]');
      await expect(organizer).toHaveText('Tổ chức bởi CLB Chạy Bộ Phố Cổ');
      const row = organizer.locator('..');
      await expect(row).toHaveCSS('border-top-width', '1px');
      await expect(row).toHaveCSS('border-top-style', 'solid');
      await expect(row).toHaveCSS('border-top-color', c.inkBorder);
      await expect(row.getByRole('button', { name: 'Chia sẻ' })).toBeVisible();
      const avatar = organizer.locator('> span[aria-hidden="true"]');
      expect((await avatar.boundingBox())!.width).toBe(32);
      await expect(avatar).toHaveCSS('background-color', c.brand);
      // Không còn dòng BTC riêng dưới hero.
      await expect(page.locator('[data-slot="event-organizer"]')).toHaveCount(1);
    });

    test('hero ảnh: ảnh màu gốc, không duotone-image (không filter, không trộn màu, không lớp phủ); khung bo 20 cắt góc', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_WITH_IMAGE}`);
      const image = heroOf(page).locator('[data-slot="event-hero-image"]');
      await expectLoaded(image);
      const frame = image.locator('..');
      await expect(frame).not.toHaveClass(/duotone-image/);
      await expect(heroOf(page).locator('.duotone-image')).toHaveCount(0);
      await expect(image).toHaveCSS('filter', 'none');
      await expect(image).toHaveCSS('mix-blend-mode', 'normal');
      await expect(image).toHaveCSS('object-fit', 'cover');
      for (const pseudo of ['::before', '::after']) {
        expect(await frame.evaluate((el, p) => getComputedStyle(el, p).content, pseudo)).toMatch(/^(none|normal)$/);
      }
      await expect(frame).toHaveCSS('border-top-left-radius', '20px');
      await expect(frame).toHaveCSS('overflow', 'hidden');
      // Ảnh phủ kín khung.
      const [f, i] = [(await frame.boundingBox())!, (await image.boundingBox())!];
      expect([Math.round(i.width), Math.round(i.height)]).toEqual([Math.round(f.width), Math.round(f.height)]);
    });

    test('tên có " — ": phần sau xuống dòng, chữ display mảnh; textContent giữ; 1280px h1 64px', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ok(null, [tier(TIER_PRICEY_ID)]));
      await page.goto(`/e/${SLUG_PRICEY}`);
      const h1 = heroOf(page).getByRole('heading', { level: 1 });
      await expect(h1).toHaveText(PRICEY_EVENT_NAME);
      expect(await h1.evaluate((el) => el.textContent)).toBe(PRICEY_EVENT_NAME);
      await expect(page.getByRole('heading', { level: 1, name: PRICEY_EVENT_NAME })).toBeVisible();

      const light = h1.locator('span');
      await expect(light).toHaveText('— Sài Gòn mùa đông');
      await expect(light).toHaveCSS('display', 'block');
      await expect(light).toHaveCSS('font-weight', '300');
      await expect(light).toHaveCSS('font-size', '44px');

      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(h1).toHaveCSS('font-size', '64px');
      await expect(light).toHaveCSS('font-size', '64px');
    });

    // Quyết định sau review 3: từ `lg` tới 1279px cột chữ chỉ còn nửa hero, nên `<h1>` giữ `display-sm`.
    test('1024px: h1 và phần mảnh 44px; tên BTC một dòng, "Chia sẻ" xuống dưới hàng BTC', async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 800 });
      await mockAvailability(page, ok(null, [tier(TIER_PRICEY_ID)]));
      await page.goto(`/e/${SLUG_PRICEY}`);
      const hero = heroOf(page);
      const h1 = hero.getByRole('heading', { level: 1 });
      await expect(h1).toHaveText(PRICEY_EVENT_NAME);
      await expect(h1).toHaveCSS('font-size', '44px');
      await expect(h1.locator('span')).toHaveCSS('font-size', '44px');

      const organizer = hero.locator('[data-slot="event-organizer"]');
      expect(await lineCount(organizer.locator('span.text-label'))).toBe(1);
      const organizerBox = (await organizer.boundingBox())!;
      const shareBox = (await hero.getByRole('button', { name: 'Chia sẻ' }).boundingBox())!;
      expect(shareBox.y).toBeGreaterThanOrEqual(organizerBox.y + organizerBox.height);
    });

    test('Hạng vé: viền 1px khi chưa chọn, 2px chữ khi đã chọn mà không đổi cỡ; sắp hết chanh/ô-liu đậm', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ok(null, [tier(TIER_FREE_ID, { remaining: 7 }), tier(TIER_PAID_ID)]));
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const row = tierRow(page, 'Vé phổ thông');
      await expect(row.locator('[data-slot="ticket-tier-status"]')).toHaveText('Còn 7 vé');

      await expect(row).toHaveCSS('border-top-width', '1px');
      await expect(row).toHaveCSS('border-top-style', 'solid');
      await expect(row).toHaveCSS('border-top-color', c.border);
      await expect(row).toHaveCSS('background-color', c.surface);
      await expect(row).toHaveCSS('border-top-left-radius', '24px');
      await expect(row.locator('h3')).toHaveCSS('font-size', '14px');
      const price = row.locator('[data-slot="ticket-tier-price"]');
      await expect(price).toHaveText('Miễn phí');
      await expect(price).toHaveCSS('text-decoration-line', 'none');
      await expect(row.locator('[data-slot="ticket-tier-status"]')).toHaveCSS('font-size', '12px');
      await expect(row.locator('[data-slot="ticket-tier-status"]')).toHaveCSS('font-weight', '700');
      await expect(row.locator('[data-slot="ticket-tier-status"]')).toHaveCSS('color', c.brandText);
      await expect(tierRow(page, 'Vé VIP').locator('[data-slot="ticket-tier-status"]')).toHaveCSS('color', c.muted);

      // Hộp của thẻ theo tọa độ trang (bấm có thể làm trang cuộn): không đổi khi chọn.
      const pageBox = () =>
        row.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [r.left + window.scrollX, r.top + window.scrollY, r.width, r.height];
        });
      const before = await pageBox();
      await plusOf(page, 'Vé phổ thông').click();
      await expect(valueOf(page, 'Vé phổ thông')).toHaveText('1');
      await expect(row).toHaveCSS('border-top-color', c.text);
      await expect(row).toHaveCSS('border-top-width', '1px');
      await expect(row).toHaveCSS('box-shadow', /inset/);
      expect(await pageBox()).toEqual(before);
    });

    test('Hết vé: nền trong, viền đứt, giá muted gạch 2px, pill "Hết vé" nền sunken thay stepper', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ok(null, [tier(TIER_FREE_ID), tier(TIER_PAID_ID, { status: 'sold_out', remaining: 0 })]));
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const row = tierRow(page, 'Vé VIP');
      await expect(row).toHaveAttribute('data-slot', 'ticket-tier-row-unavailable');
      await expect(row).toHaveCSS('border-top-style', 'dashed');
      await expect(row).toHaveCSS('border-top-color', c.border);
      await expect(row).toHaveCSS('background-color', TRANSPARENT);
      await expect(row.locator('h3')).toHaveCSS('color', c.muted);
      const price = row.locator('[data-slot="ticket-tier-price"]');
      await expect(price).toHaveCSS('color', c.muted);
      await expect(price).toHaveCSS('text-decoration-line', 'line-through');
      await expect(price).toHaveCSS('text-decoration-thickness', '2px');
      const pill = row.locator('[data-slot="ticket-tier-status"]');
      await expect(pill).toHaveText('Hết vé');
      await expect(pill).toHaveCSS('background-color', c.sunken);
      await expect(pill).toHaveCSS('color', c.muted);
      expect(await lineCount(pill)).toBe(1);
      await expect(row.getByRole('group')).toHaveCount(0);
      // Pill nằm bên phải thẻ.
      const pillBox = (await pill.boundingBox())!;
      const rowBox = (await row.boundingBox())!;
      expect(pillBox.x + pillBox.width).toBeGreaterThan(rowBox.x + rowBox.width - 40);
    });

    test('Chưa mở bán: giá không gạch, nhãn hai dòng (textContent giữ); Đã đóng bán / Tạm ngừng / Không nhận Đơn một dòng', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const availability = await mockAvailability(
        page,
        ok(null, [tier(TIER_FREE_ID), tier(TIER_PAID_ID, { status: 'not_started', saleStartsAt: '2026-11-14T08:00:00+07:00' })]),
      );
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const row = tierRow(page, 'Vé VIP');
      const pill = row.locator('[data-slot="ticket-tier-status"]');
      await expect(pill).toHaveText('Chưa mở bán · mở Thứ bảy, 14/11/2026 · 08:00');
      expect(await pill.evaluate((el) => el.textContent)).toBe('Chưa mở bán · mở Thứ bảy, 14/11/2026 · 08:00');
      expect(await lineCount(pill.locator('> span').first())).toBe(1);
      const [first, second] = await pill.locator('> span:not(.sr-only)').all();
      expect((await second!.boundingBox())!.y).toBeGreaterThan((await first!.boundingBox())!.y);
      await expect(pill).toHaveCSS('background-color', c.sunken);
      await expect(row).toHaveCSS('border-top-style', 'dashed');
      await expect(row).toHaveCSS('background-color', TRANSPARENT);
      await expect(row.locator('[data-slot="ticket-tier-price"]')).toHaveCSS('text-decoration-line', 'none');
      await expect(row.locator('[data-slot="ticket-tier-price"]')).toHaveCSS('color', c.muted);

      for (const [status, text] of [
        ['closed', 'Đã đóng bán'],
        ['paused', 'Tạm ngừng bán'],
        ['unavailable', 'Không nhận Đơn'],
      ] as const) {
        availability.set(ok(null, [tier(TIER_FREE_ID), tier(TIER_PAID_ID, { status })]));
        await page.reload();
        await expect(pill).toHaveText(text);
        expect(await lineCount(pill)).toBe(1);
        await expect(pill).toHaveCSS('background-color', c.sunken);
        await expect(row).toHaveCSS('border-top-style', 'dashed');
        await expect(row.locator('[data-slot="ticket-tier-price"]')).toHaveCSS('text-decoration-line', 'none');
      }
    });

    test('stepper: track pill sunken; "+" button-ink; nút tắt không nền đậm, glyph muted, aria-disabled', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ok(null, [tier(TIER_FREE_ID, { remaining: 1 }), tier(TIER_PAID_ID)]));
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const group = page.getByRole('group', { name: 'Số vé Vé phổ thông' });
      await expect(group).toHaveCSS('background-color', c.sunken);
      await expect(group).toHaveCSS('padding-top', '4px');
      expect((await group.boundingBox())!.height).toBe(42);
      const plus = plusOf(page, 'Vé phổ thông');
      const minus = minusOf(page, 'Vé phổ thông');

      await expect(minus).toHaveAttribute('aria-disabled', 'true');
      await expect(minus).toHaveCSS('background-color', c.surface);
      await expect(minus).toHaveCSS('color', c.muted);
      await expect(minus).toHaveCSS('opacity', '1');
      await expect(plus).not.toHaveAttribute('aria-disabled', 'true');
      await expect(plus).toHaveCSS('background-color', c.buttonInk.bg);
      await expect(plus).toHaveCSS('color', c.buttonInk.fg);
      const box = (await plus.boundingBox())!;
      expect([box.width, box.height]).toEqual([34, 34]);
      const value = valueOf(page, 'Vé phổ thông');
      await expect(value).toHaveCSS('font-size', '16px');
      await expect(value).toHaveCSS('font-weight', '600');

      // Còn 1 vé: bấm một lần là chạm trần.
      await plus.click();
      await expect(value).toHaveText('1');
      await expect(plus).toHaveAttribute('aria-disabled', 'true');
      await expect(plus).toHaveCSS('background-color', c.surface);
      await expect(plus).toHaveCSS('color', c.muted);
      await expect(minus).not.toHaveAttribute('aria-disabled', 'true');
      await expect(minus).toHaveCSS('color', c.text);
    });

    test('thanh mua: cao 80, bo 28, nút cao 52; màu theo chế độ; vòng focus của bề mặt', async ({ page, browserName }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const bar = purchaseBar(page);
      // Chưa chọn: chú thích không kèm tổng, chữ của bề mặt (`ink-foreground` / `on-brand`).
      await expect(bar.locator('[data-slot="purchase-bar-caption"]')).toHaveText('Chọn vé để tiếp tục');
      await expect(bar.locator('[data-slot="purchase-bar-caption"]')).toHaveCSS('color', c.barText);
      await plusOf(page, 'Vé VIP').click();
      await expect(bar).toContainText('Tổng · 1 vé');
      await expect(bar).toHaveAttribute('data-surface', 'ink-brand');
      expect((await bar.boundingBox())!.height).toBe(80);
      await expect(bar).toHaveCSS('border-top-left-radius', '28px');
      const caption = bar.locator('[data-slot="purchase-bar-caption"]');
      const total = bar.locator('[data-slot="purchase-bar-total"]');
      const buy = bar.getByRole('button', { name: 'Mua' });
      await expect(total).toHaveText('300.000đ');
      await expect(caption).toHaveCSS('font-size', '12px');
      await expect(total).toHaveCSS('font-size', '28px');
      expect((await buy.boundingBox())!.height).toBe(52);

      if (scheme === 'light') {
        // Khối mực, chú thích `ink-muted`, tổng chanh, nút `button-primary`.
        await expect(bar).toHaveCSS('background-color', 'rgb(17, 18, 9)');
        await expect(caption).toHaveCSS('color', 'rgb(166, 170, 151)');
        await expect(total).toHaveCSS('color', c.brand);
        await expect(buy).toHaveCSS('background-color', c.brand);
        await expect(buy).toHaveCSS('color', ON_BRAND);
      } else {
        // Khối chanh, chữ và tổng `on-brand`, nút `button-ink` bản tối.
        await expect(bar).toHaveCSS('background-color', c.brand);
        await expect(caption).toHaveCSS('color', ON_BRAND);
        await expect(total).toHaveCSS('color', ON_BRAND);
        await expect(buy).toHaveCSS('background-color', c.buttonInk.bg);
        await expect(buy).toHaveCSS('color', c.buttonInk.fg);
      }

      // Tab từ link "Chính sách hoàn vé" (ngay trên thanh) tới "Mua": vòng `focus-on-ink` (sáng) / `focus-on-brand` (tối).
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      await page.getByRole('link', { name: 'Chính sách hoàn vé' }).focus();
      await page.keyboard.press(`${alt}Tab`);
      await expect(buy).toBeFocused();
      await expect(buy).toHaveCSS('outline-style', 'solid');
      await expect(buy).toHaveCSS('outline-width', '3px');
      await expect(buy).toHaveCSS('outline-color', scheme === 'light' ? c.brand : ON_BRAND);
    });

    test('mọi Hạng vé hết: thanh chỉ "Hết vé", giữ cao 80 và vị trí', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(
        page,
        ok(null, [tier(TIER_FREE_ID, { status: 'sold_out', remaining: 0 }), tier(TIER_PAID_ID, { status: 'sold_out', remaining: 0 })]),
      );
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const bar = purchaseBar(page);
      await expect(bar).toHaveText('Hết vé');
      await expect(bar.locator('[data-slot="purchase-bar-caption"]')).toHaveCSS('color', c.barText);
      await expect(bar.getByRole('button')).toHaveCount(0);
      await expect(bar).toHaveCSS('position', 'fixed');
      const box = (await bar.boundingBox())!;
      expect(box.height).toBe(80);
      expect(box.x).toBe(10);
      expect(844 - (box.y + box.height)).toBe(10);
      await expect(bar).toHaveCSS('background-color', scheme === 'light' ? 'rgb(17, 18, 9)' : c.brand);
    });

    test('header ở trang còn header (/chinh-sach-du-lieu): "Đăng nhập" là button-secondary sm, vẫn là link; nút giao diện tròn 40×40 viền 1px', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/chinh-sach-du-lieu');
      const header = page.getByRole('banner');
      const login = header.getByRole('link', { name: 'Đăng nhập', exact: true });
      await expect(login).toHaveAttribute('href', /^\/dang-nhap\?returnTo=/);
      await expect(login).toHaveCSS('background-color', c.surface);
      await expect(login).toHaveCSS('border-top-width', '1px');
      await expect(login).toHaveCSS('border-top-color', c.border);
      await expect(login).toHaveCSS('color', c.text);
      expect((await login.boundingBox())!.height).toBe(40);

      const toggle = header.getByRole('button', { name: /Chuyển sang giao diện/ });
      const box = (await toggle.boundingBox())!;
      expect([box.width, box.height]).toEqual([40, 40]);
      await expect(toggle).toHaveCSS('border-top-width', '1px');
      await expect(toggle).toHaveCSS('border-top-style', 'solid');
      await expect(toggle).toHaveCSS('border-top-color', c.border);
    });

    test('không có header (29/12/2026): không wordmark, không "Đăng nhập", không nút giao diện; hero sát đầu trang; không gọi `me`', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      let meCalls = 0;
      page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('/v1/identity/me')) meCalls += 1;
      });
      await page.goto(`/e/${SLUG_ON_SALE}`);
      await expect(heroOf(page)).toBeVisible();
      await expect(page.getByRole('banner')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Đăng nhập', exact: true })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Tickee — Trang chủ' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Tài khoản:/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Chuyển sang giao diện/ })).toHaveCount(0);
      // Hero là khối đầu tiên, cách đỉnh trang 16px (đệm trên của khung, thay chỗ header 72px).
      expect((await heroOf(page).boundingBox())!.y).toBe(16);
      expect(meCalls).toBe(0);
    });

    test('1280px: hero hai cột, ảnh nửa trái; panel Hạng vé là thẻ, thẻ Hạng vé nền page; thanh trong panel', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const hero = heroOf(page);
      const heroBox = (await hero.boundingBox())!;
      const fallbackBox = (await hero.locator('[data-slot="event-hero-fallback"]').boundingBox())!;
      expect(fallbackBox.height).toBeGreaterThanOrEqual(440);
      expect(fallbackBox.x + fallbackBox.width).toBeLessThanOrEqual(heroBox.x + heroBox.width / 2);
      const h1Box = (await hero.getByRole('heading', { level: 1 }).boundingBox())!;
      expect(h1Box.x).toBeGreaterThanOrEqual(heroBox.x + heroBox.width / 2);

      const aside = page.getByRole('complementary', { name: 'Hạng vé' });
      const panel = aside.locator('section').first().locator('..');
      await expect(panel).toHaveCSS('background-color', c.surface);
      await expect(panel).toHaveCSS('border-top-left-radius', '24px');
      await expect(panel.locator('[data-slot="purchase-bar"]')).toHaveCount(1);
      await expect(tierRow(page, 'Vé phổ thông')).toHaveCSS(
        'background-color',
        scheme === 'light' ? 'rgb(245, 245, 240)' : 'rgb(11, 12, 8)',
      );
      await expect(aside.getByRole('heading', { name: 'Hạng vé', level: 2 })).toHaveCSS('font-size', '28px');
      // Thẻ "Giới thiệu": nền surface, bo 24, tiêu đề h3.
      const about = page.getByRole('heading', { name: 'Giới thiệu' });
      await expect(about.locator('..')).toHaveCSS('background-color', c.surface);
      await expect(about.locator('..')).toHaveCSS('border-top-left-radius', '24px');
    });
  });
}

// Story 12.14-b (Quyết định 2): nút "Mua" của `purchase-bar` tối là `button-ink` bản tối trên khối chanh tối, giữ như
// spine. Mép nút so với khối 1.05:1, nhận diện bằng nhãn 17.81:1 (DESIGN.md › Tương phản › Component). Sáng:
// `button-primary` chanh trên khối mực, mép và nhãn cùng 14.39:1. Tỉ lệ tính bằng `e2e/contrast.ts`.
// `forced-colors` (Chromium): thanh là khối `ink-brand` duy nhất, có mép `CanvasText` 1px nằm trong thanh.
const BUY_1214B = { light: { edge: 14.39, label: 14.39 }, dark: { edge: 1.05, label: 17.81 } } as const;

for (const scheme of ['light', 'dark'] as const) {
  const c = PALETTE[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('thanh mua: nút "Mua" giữ như spine; tối mép 1.05:1 so với khối chanh, nhãn 17.81:1; sáng mép và nhãn 14.39:1', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      await plusOf(page, 'Vé VIP').click();
      const bar = purchaseBar(page);
      const buy = bar.getByRole('button', { name: 'Mua' });
      await expect(bar).toContainText('Tổng · 1 vé');
      await expect(bar).toHaveCSS('background-color', scheme === 'light' ? 'rgb(17, 18, 9)' : c.brand);
      await expect(buy).toHaveCSS('background-color', scheme === 'light' ? c.brand : c.buttonInk.bg);
      await expect(buy).toHaveCSS('border-top-width', '0px');
      const fill = await cssColor(buy, 'background-color');
      expect(ratio(fill, await cssColor(bar, 'background-color'))).toBe(BUY_1214B[scheme].edge);
      expect(ratio(await cssColor(buy, 'color'), fill)).toBe(BUY_1214B[scheme].label);
    });

    test('forced-colors: thanh mua (data-surface="ink-brand") có mép CanvasText 1px lệch −1px nằm trong thanh; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      await plusOf(page, 'Vé VIP').click();
      const bar = purchaseBar(page);
      await expect(bar).toContainText('Tổng · 1 vé');
      await expect(bar).toHaveAttribute('data-surface', 'ink-brand');
      const props = ['outline-style', 'outline-width', 'outline-offset', 'background-color'];
      const before = await computed(bar, props);
      expect(before['outline-style']).toBe('none');

      await page.emulateMedia({ forcedColors: 'active' });
      await expect(bar).toHaveCSS('outline-style', 'solid');
      await expect(bar).toHaveCSS('outline-width', '1px');
      await expect(bar).toHaveCSS('outline-offset', '-1px');
      await expect(bar).toHaveCSS('outline-color', await systemColor(page, 'CanvasText'));

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await computed(bar, props)).toEqual(before);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-c:
//   - Hero `h1`: line-height 48 ở 44px (390, 1024: `display-sm`), 68 ở 64px (1280: `display` từ `xl`) — Quyết định 3,
//     dấu chồng dòng dưới không chạm chân chữ dòng trên.
//   - Cỡ chữ gốc 200% (người dùng phóng chữ trong trình duyệt): thanh mua vẫn cao 80 như khoảng chừa đáy
//     (`--purchase-bar-clearance`, px) vì đệm dọc là px. Đặt stepper cuối ("Vé VIP") sau thanh, focus nút "−" không cuộn
//     rồi Tab sang "+" (WebKit giữ Option như Safari): trình duyệt cuộn theo `scroll-padding-bottom`, nút "+" nằm trên
//     thanh, không bị che.
// ---------------------------------------------------------------------------------------------------------------

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('hero h1: line-height 48 ở 44px (390, 1024), 68 ở 64px (1280)', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      const h1 = heroOf(page).getByRole('heading', { level: 1 });
      for (const [width, size, leading] of [
        [390, '44px', '48px'],
        [1024, '44px', '48px'],
        [1280, '64px', '68px'],
      ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await expect(h1, `${width}px`).toHaveCSS('font-size', size);
        await expect(h1, `${width}px`).toHaveCSS('line-height', leading);
      }
    });

    test('cỡ chữ gốc 200%, 390: thêm Vé VIP → thanh mua cao 80; Tab tới "Tăng số vé Vé VIP" cuối danh sách → không bị thanh che', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const availability = await mockAvailability(page, ON_SALE);
      await page.goto(`/e/${SLUG_ON_SALE}`);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await expect(page.locator('html')).toHaveCSS('font-size', '32px');
      await plusOf(page, 'Vé VIP').click();
      await expect(valueOf(page, 'Vé VIP')).toHaveText('1');
      await expect(purchaseBar(page)).toHaveCSS('position', 'fixed');
      expect(Math.round((await purchaseBar(page).boundingBox())!.height)).toBe(80);

      const target = plusOf(page, 'Vé VIP');
      const hidden = await page.evaluate(() => {
        const plus = document.querySelector('[aria-label="Tăng số vé Vé VIP"]')!;
        const bar = document.querySelector('[data-slot="purchase-bar"]')!.getBoundingClientRect();
        // Đáy nút "+" đặt ngay trên đáy thanh: nằm sau thanh, vẫn trong khung nhìn.
        window.scrollTo(0, plus.getBoundingClientRect().bottom + window.scrollY - (bar.bottom - 4));
        document.querySelector<HTMLElement>('[aria-label="Giảm số vé Vé VIP"]')!.focus({ preventScroll: true });
        const now = plus.getBoundingClientRect();
        return now.bottom > bar.top && now.bottom <= window.innerHeight;
      });
      expect(hidden, 'nút "+" nằm sau thanh trước khi Tab').toBe(true);
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      await expect(target).toBeFocused();
      const placed = await page.evaluate(() => {
        const focused = document.activeElement!.getBoundingClientRect();
        const bar = document.querySelector('[data-slot="purchase-bar"]')!.getBoundingClientRect();
        return { top: Math.round(focused.top), bottom: Math.round(focused.bottom), barTop: Math.round(bar.top) };
      });
      expect(placed.top).toBeGreaterThanOrEqual(0);
      expect(placed.bottom).toBeLessThanOrEqual(placed.barTop);

      // Tổng lớn nhất của fixture: Vé hạng nhất 12.500.000đ, thêm tới khi nút "+" tắt (giới hạn Đơn). Đệm ngang px giữ
      // đủ chỗ ở 200%: tổng và chú thích một dòng, thanh vẫn cao 80.
      availability.set(ok(null, [tier(TIER_PRICEY_ID, { remaining: 100 })]));
      await page.goto(`/e/${SLUG_PRICEY}`);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      const plus = plusOf(page, PRICEY_TIER_NAME);
      await plus.click();
      while (await plus.isEnabled()) await plus.click();
      const total = purchaseBar(page).locator('[data-slot="purchase-bar-total"]');
      await expect(total).toHaveText(/^\d{2,3}(\.\d{3}){2}đ$/);
      expect(await lineCount(total)).toBe(1);
      expect(await lineCount(purchaseBar(page).locator('[data-slot="purchase-bar-caption"]'))).toBe(1);
      expect(Math.round((await purchaseBar(page).boundingBox())!.height)).toBe(80);
    });
  });
}
