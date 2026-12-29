import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';

import {
  accentClipping,
  computed,
  css,
  cssColor,
  hex,
  near,
  PAINT_PROPS,
  pixel,
  ratio,
  rgbOf,
  systemColor,
} from './contrast';
import { expect, test } from './fixtures';
import { me, mockIdentityApi, WEB_ORIGIN } from './identity-mock';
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

async function openList(page: Page, { sales = [] as unknown[], events = EVENTS as unknown[] } = {}) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: events }),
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

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: `event-card` ở lưới Sự kiện của BTC theo "Mực & Chanh" (DESIGN.md › event-card: nền surface, bo
// `rounded.xl`, tên `h3`, ngày `brand-text`; ảnh bìa là ảnh gốc từ 29/12/2026). Quyết định B (20/12/2026): dòng đếm ngược là dòng ngày màu nhấn duy nhất
// của thẻ, dòng giờ giữ muted. Ảnh bìa (ảnh gốc): xem `event-image.spec.ts`. Giá trị đọc từ trình duyệt.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1212 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brandText: 'rgb(74, 102, 0)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brandText: 'rgb(210, 255, 63)',
  },
} as const;
const DESKTOP_1212 = { width: 1280, height: 900 };
const hairline1212 = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
/** Các phần tử có chữ riêng (nút văn bản con trực tiếp) trong thẻ mang màu `color`. */
const textColored = (scope: Locator, color: string) =>
  scope.evaluate(
    (el, wanted) =>
      [el, ...el.querySelectorAll('*')]
        .filter((node) => [...node.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent!.trim() !== ''))
        .filter((node) => getComputedStyle(node).color === wanted)
        .map((node) => node.getAttribute('data-slot') ?? node.textContent!.trim()),
    color,
  );

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1212[scheme];

  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('lưới 1280: thẻ surface bo 24 hairline, lưới 3 cột như code; tên h3 20/28 600; đếm ngược body-sm 600 brand-text là dòng màu nhấn duy nhất; giờ và địa điểm body-sm muted', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_1212);
      await openList(page, { sales: [{ eventId: SOON_ID, sold: 48, capacity: 80, revenue: 2_400_000 }] });
      const list = group(page, 'upcoming').getByRole('list');
      expect((await list.evaluate((el) => getComputedStyle(el).gridTemplateColumns)).split(' ')).toHaveLength(3);

      const soon = card(page, 'Giải cờ vua tháng 12');
      const link = soon.locator('[data-slot="event-card"]');
      await expect(link).toHaveCSS('background-color', look.surface);
      await expect(link).toHaveCSS('border-top-left-radius', '24px');
      await expect(link).toHaveCSS('box-shadow', hairline1212(look.border));
      await expect(link).toHaveCSS('overflow', 'hidden');

      const name = link.getByText('Giải cờ vua tháng 12', { exact: true });
      await expect(name).toHaveCSS('font-size', '20px');
      await expect(name).toHaveCSS('line-height', '28px');
      await expect(name).toHaveCSS('font-weight', '600');
      expect(await name.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Bricolage/);

      const countdown = link.locator('[data-slot="event-card-countdown"]');
      await expect(countdown).toHaveCSS('color', look.brandText);
      await expect(countdown).toHaveCSS('font-size', '14px');
      await expect(countdown).toHaveCSS('font-weight', '600');
      const time = link.locator('[data-slot="event-card-time"]');
      await expect(time).toHaveCSS('color', look.muted);
      await expect(time).toHaveCSS('font-size', '14px');
      await expect(link.locator('[data-slot="event-card-venue"]')).toHaveCSS('font-size', '14px');
      await expect(link.locator('[data-slot="event-card-venue"]')).toHaveCSS('color', look.muted);
      expect(await textColored(link, look.brandText)).toEqual(['event-card-countdown']);

      // Không có trường giá: doanh thu giữ `label` 600 tabular như code.
      const revenue = link.locator('[data-slot="event-card-sales"]').getByText('2.400.000', { exact: false });
      await expect(revenue).toHaveCSS('font-size', '14px');
      await expect(revenue).toHaveCSS('font-weight', '600');

      // Thẻ nháp: không đếm ngược, không dòng màu nhấn; "Chưa mở bán" body-sm muted.
      const draft = card(page, 'Workshop khai cuộc').locator('[data-slot="event-card"]');
      await expect(draft).toHaveCSS('border-top-left-radius', '24px');
      expect(await textColored(draft, look.brandText)).toEqual([]);
      await expect(draft.getByText('Chưa mở bán', { exact: true })).toHaveCSS('font-size', '14px');
      await expect(draft.getByText('Chưa mở bán', { exact: true })).toHaveCSS('color', look.muted);
    });

    test('đang tải: khối tải bo 24 nền sunken; danh sách trống: empty-state trong thẻ surface bo 24 hairline, "Tạo Sự kiện" button-primary sm', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_1212);
      await openList(page);
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      let empty = false;
      await page.route(
        (url) => url.pathname.endsWith(`/orgs/${ORG_ID}/events`),
        async (route) => {
          if (route.request().method() !== 'GET') return route.fallback();
          await held;
          if (!empty) return route.fallback();
          return route.fulfill({
            status: 200,
            headers: {
              'access-control-allow-origin': WEB_ORIGIN,
              'access-control-allow-credentials': 'true',
              'content-type': 'application/json',
            },
            body: '[]',
          });
        },
      );
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Sự kiện', level: 1 })).toBeVisible();
      const skeleton = page.getByRole('main').locator('[aria-busy="true"]').filter({ hasText: 'Đang tải' });
      const blocks = skeleton.locator('div[aria-hidden="true"]');
      await expect(blocks).toHaveCount(2);
      for (const block of await blocks.all()) {
        await expect(block).toHaveCSS('border-top-left-radius', '24px');
        await expect(block).toHaveCSS('background-color', look.sunken);
      }
      empty = true;
      release();

      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Chưa có Sự kiện nào.');
      await expect(state).toHaveCSS('background-color', look.surface);
      await expect(state).toHaveCSS('border-top-left-radius', '24px');
      await expect(state).toHaveCSS('box-shadow', hairline1212(look.border));
      const create = state.getByRole('link', { name: 'Tạo Sự kiện' });
      await expect(create).toHaveCSS('height', '40px');
    });
  });
}

// Story 12.14-a: hai lối tắt trên ảnh thẻ Sự kiện (sao chép link bán vé, xem trang công khai) là thứ bấm được, nên là pill
// (DESIGN.md › Shapes `rounded.full`; trước đây bo 16 `rounded-md`, vai trò của tooltip biểu đồ). Cỡ 40×40 giữ như code.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('hai lối tắt trên ảnh thẻ Sự kiện: tròn hết (bo ≥ nửa cạnh), 40×40, cách nhau 6px', async ({ page }) => {
      for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await openList(page);
        const soon = card(page, 'Giải cờ vua tháng 12');
        const copy = soon.getByRole('button', { name: 'Sao chép link bán vé: Giải cờ vua tháng 12' });
        const view = soon.getByRole('link', { name: 'Xem trang công khai: Giải cờ vua tháng 12 (mở tab mới)' });
        const boxes = [];
        for (const shortcut of [copy, view]) {
          await expect(shortcut).toBeVisible();
          const b = (await shortcut.boundingBox())!;
          const box = { x: Math.round(b.x), width: Math.round(b.width), height: Math.round(b.height) };
          expect([box.width, box.height]).toEqual([40, 40]);
          const pill = await shortcut.evaluate((el) => {
            const style = getComputedStyle(el);
            const half = Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height) / 2;
            return [style.borderTopLeftRadius, style.borderBottomRightRadius].every((r) => parseFloat(r) >= half);
          });
          expect(pill).toBe(true);
          boxes.push(box);
        }
        expect(boxes[1]!.x - (boxes[0]!.x + boxes[0]!.width)).toBe(6);
      }
    });
  });
}

// Story 12.14-b: lối tắt trên ảnh bìa. Ảnh bìa có thể có cả vùng rất tối lẫn rất sáng nên vòng focus chung có chỗ dưới 3:1;
// khi `:focus-visible` có dải lót `card` 3px lấp khe giữa nút và vòng (vòng hai màu, WCAG C40). Vòng giữ 3px `--ring`
// cách 3px. Tỉ lệ vòng so với dải tính bằng `e2e/contrast.ts`; màu thật đọc ở điểm ảnh ngay trên nút.
const COVER_URL = `${WEB_ORIGIN}/__e2e/anh-bia-12-14-b.png`;
/** Ảnh bìa nửa mực nửa chanh (trường hợp xấu nhất cho vòng). */
const twoToneCover = () =>
  sharp({ create: { width: 640, height: 360, channels: 3, background: { r: 17, g: 18, b: 9 } } })
    .composite([
      {
        input: { create: { width: 320, height: 360, channels: 3, background: { r: 198, g: 241, b: 53 } } },
        left: 320,
        top: 0,
      },
    ])
    .png()
    .toBuffer();

const C1214B = {
  light: { ring: hex('#4A6600'), card: hex('#FFFFFF'), ratio: 6.58 },
  dark: { ring: hex('#D2FF3F'), card: hex('#15170F'), ratio: 15.6 },
} as const;

/** Các lớp bóng thấy được (bỏ lớp trong suốt Tailwind ghép sẵn). */
const shadowLayers = (value: string) =>
  value
    .split(/,(?![^(]*\))/)
    .map((layer) => layer.trim())
    .filter((layer) => layer !== 'none' && !layer.startsWith('rgba(0, 0, 0, 0)'));

for (const scheme of ['light', 'dark'] as const) {
  const c = C1214B[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('lối tắt trên ảnh bìa, focus bàn phím: vòng 3px --ring cách 3px, khe lấp dải card 3px; vòng so với dải ≥ 3:1; hết focus thì shadow-card quay lại', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const cover = await twoToneCover();
      await page.route(COVER_URL, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: cover }));
      await openList(page, {
        events: EVENTS.map((event) => (event.id === SOON_ID ? { ...event, imageUrl: COVER_URL } : event)),
      });
      const soon = card(page, 'Giải cờ vua tháng 12');
      const image = soon.locator('[data-slot="event-card-image"]');
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(640);

      const alt = browserName === 'webkit' ? 'Alt+' : '';
      for (const shortcut of [
        soon.getByRole('button', { name: 'Sao chép link bán vé: Giải cờ vua tháng 12' }),
        soon.getByRole('link', { name: 'Xem trang công khai: Giải cờ vua tháng 12 (mở tab mới)' }),
      ]) {
        const rest = await computed(shortcut, ['box-shadow', 'outline-style']);
        expect(rest['outline-style']).toBe('none');
        // Lúc nghỉ: `shadow-card`, không có dải lót.
        expect(shadowLayers(rest['box-shadow']).length).toBeGreaterThan(0);
        expect(shadowLayers(rest['box-shadow'])).not.toContain(`${css(c.card)} 0px 0px 0px 3px`);

        await shortcut.focus();
        await page.keyboard.press(`${alt}Shift+Tab`);
        await page.keyboard.press(`${alt}Tab`);
        await expect(shortcut).toBeFocused();
        await expect(shortcut).toHaveCSS('outline-style', 'solid');
        await expect(shortcut).toHaveCSS('outline-width', '3px');
        await expect(shortcut).toHaveCSS('outline-offset', '3px');
        await expect(shortcut).toHaveCSS('outline-color', css(c.ring));
        // Dải lót: đúng một lớp bóng đặc 3px màu `card` (thay `shadow-card`), cùng màu nền thẻ Sự kiện.
        const focused = shadowLayers((await computed(shortcut, ['box-shadow']))['box-shadow']);
        expect(focused).toEqual([`${css(c.card)} 0px 0px 0px 3px`]);
        const bandColor = rgbOf(focused[0]!);
        expect(bandColor).toEqual(await cssColor(soon.locator('[data-slot="event-card"]'), 'background-color'));
        const ringColor = await cssColor(shortcut, 'outline-color');
        expect(ratio(ringColor, bandColor)).toBe(c.ratio);

        // Điểm ảnh thật ở giữa cạnh trên: 0–3px ngoài nút là dải `card`, 3–6px là vòng (không bị khung ảnh cắt).
        const b = (await shortcut.boundingBox())!;
        const x = b.x + b.width / 2 - 0.5;
        const band = await pixel(page, x, b.y - 2);
        const ring = await pixel(page, x, b.y - 5);
        expect(near(band, bandColor), `dải ${JSON.stringify(band)}`).toBe(true);
        expect(near(ring, ringColor), `vòng ${JSON.stringify(ring)}`).toBe(true);
        expect(ratio(ring, band)).toBeGreaterThanOrEqual(3);

        await shortcut.blur();
        expect(await computed(shortcut, ['box-shadow', 'outline-style'])).toEqual(rest);
      }
    });

    test('forced-colors: bóng (dải lót) bị ép bỏ nên vòng focus của lối tắt sát nút (lệch 0); chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize({ width: 1280, height: 900 });
      const cover = await twoToneCover();
      await page.route(COVER_URL, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: cover }));
      await openList(page, {
        events: EVENTS.map((event) => (event.id === SOON_ID ? { ...event, imageUrl: COVER_URL } : event)),
      });
      const soon = card(page, 'Giải cờ vua tháng 12');
      const shortcut = soon.getByRole('button', { name: 'Sao chép link bán vé: Giải cờ vua tháng 12' });
      await shortcut.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(shortcut).toBeFocused();
      const before = await computed(shortcut, PAINT_PROPS);
      expect(before['outline-offset']).toBe('3px');

      await page.emulateMedia({ forcedColors: 'active' });
      await expect(shortcut).toHaveCSS('box-shadow', 'none');
      await expect(shortcut).toHaveCSS('outline-style', 'solid');
      await expect(shortcut).toHaveCSS('outline-width', '3px');
      await expect(shortcut).toHaveCSS('outline-offset', '0px');
      // Nền nút bị ép về `Canvas` (giữ alpha 0.9 của `bg-card/90`): vòng sát nền đó.
      const canvas = rgbOf(await systemColor(page, 'Canvas'));
      expect(await cssColor(shortcut, 'background-color')).toMatchObject({ r: canvas.r, g: canvas.g, b: canvas.b });

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await computed(shortcut, PAINT_PROPS)).toEqual(before);
    });
  });
}

// Story 12.14-c:
// - Toast "Đã sao chép" của lối tắt thẻ Sự kiện hiện trong 200ms (DESIGN.md › Chuyển động); giảm chuyển động thì không
//   transition.
// - Tên thẻ `h3` (20/28) nằm trong khung `line-clamp-2` (cắt theo hộp đệm): dấu chồng trên chữ hoa ("Ẩ", "Ữ", "Ẫ") cao
//   hơn đỉnh dòng 28px. Đệm trên 4px kèm margin âm bằng nhau (`pt-1 -mt-1`) giữ trọn dấu mà chữ và thẻ không xê dịch. Đo
//   bằng điểm ảnh: vùng tên (nới lên 10px) chụp như đang hiện phải giống hệt khi bỏ cắt (`overflow: visible`); bỏ phần
//   đệm (như trước 12.14-c) thì khác, tức là dấu từng bị cắt. Vị trí chữ (hộp `Range` của chữ) và cao thẻ như khi không đệm.
const ACCENTED_1214C = 'ẨN ỮỚ Ẫm';
const UNPADDED_1214C = 'padding-top: 0 !important; margin-top: 0 !important';

/** Tên giữ trọn dấu (chụp như đang hiện = bỏ cắt), Chromium: bỏ đệm thì bị cắt; vị trí chữ và cao thẻ như khi không đệm. */
async function expectAccentsKept(name: Locator, browserName: string): Promise<void> {
  const m = await accentClipping(name, '[data-slot="event-card"]', UNPADDED_1214C);
  expect(m.kept, 'dấu không bị cắt').toBe(true);
  expect(m.detectsCut, 'phép đo thấy được dấu bị cắt').toBe(true);
  // Tùy cách vẽ font, WebKit bản Linux (CI) không cắt: xem `accentClipping`.
  if (browserName === 'chromium') expect(m.clippedUnpadded, 'không đệm thì dấu bị cắt').toBe(true);
  expect(m.padded).toEqual(m.unpaddedLayout);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('toast "Đã sao chép" từ lối tắt thẻ Sự kiện: transition 200ms; reduce: không transition', async ({
      page,
      context,
      browserName,
    }) => {
      if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await openList(page);
      const copy = card(page, 'Giải cờ vua tháng 12').getByRole('button', {
        name: 'Sao chép link bán vé: Giải cờ vua tháng 12',
      });
      for (const reduce of [false, true]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduce ? 'reduce' : 'no-preference' });
        await copy.click();
        const toast = page.locator('[data-sonner-toast]', { hasText: /^Đã sao chép$|Chưa sao chép được/ }).last();
        await expect(toast).toBeVisible();
        if (reduce) {
          await expect(toast).toHaveCSS('transition-property', 'none');
          await expect(toast).toHaveCSS('transition-duration', '0s');
        } else {
          await expect(toast).toHaveCSS('transition-duration', '0.2s');
        }
      }
    });

    test('tên thẻ h3 "ẨN ỮỚ Ẫm" trong khung cắt 2 dòng: đỉnh dấu không bị cắt; vị trí chữ và cao thẻ như không đệm (1280, 390)', async ({
      page,
      browserName,
    }) => {
      for (const size of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await openList(page, { events: [summary(DRAFT_ID, ACCENTED_1214C, { status: 'draft', startsIn: 30 })] });
        const name = page.locator('[data-slot="event-card-name"]');
        await expect(name).toHaveText(ACCENTED_1214C);
        await expect(name).toHaveCSS('overflow-y', 'hidden');
        await expect(name).toHaveCSS('padding-top', '4px');
        await expect(name).toHaveCSS('margin-top', '-4px');
        await expectAccentsKept(name, browserName);
      }
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('nhấn thẻ Sự kiện: transition filter 150ms ease-out chạy (active:brightness-95)', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await openList(page);
        const target = card(page, 'Giải cờ vua tháng 12').locator('[data-slot="event-card"]');
        await expect(target).toHaveCSS('transition-property', 'filter');
        await expect(target).toHaveCSS('transition-duration', '0.15s');
        await expect(target).toHaveCSS('transition-timing-function', 'cubic-bezier(0, 0, 0.2, 1)');
        await target.evaluate((el) => {
          const runs: string[] = [];
          el.addEventListener('transitionrun', (event) => runs.push((event as TransitionEvent).propertyName));
          Object.assign(window, { __runs: runs });
        });
        const box = (await target.boundingBox())!;
        // Nhấn giữ trên ảnh bìa (không thả: thả là mở Sự kiện).
        await page.mouse.move(box.x + box.width / 2, box.y + 40);
        await page.mouse.down();
        const runs = () => page.evaluate(() => (window as unknown as { __runs: string[] }).__runs);
        await expect.poll(runs).toContain('filter');
        await expect(target).toHaveCSS('filter', 'brightness(0.95)');
      });
    });
  });
}
