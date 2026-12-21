import type { Locator, Page } from '@playwright/test';

import { expect, test, waitForHydration } from './fixtures';
import { me, mockIdentityApi } from './identity-mock';
import { memberships, mockOrganizerApi, orderPageOf, organization, ORG_ID } from './organizer-mock';

/*
 * Nút chuyển giao diện sáng/tối ở header (spec-theme-toggle, quyết định 02/11/2026). Hệ thống giả lập bằng
 * `page.emulateMedia({ colorScheme })`. Chưa chọn gì thì theo hệ thống; bấm nút thì lưu `localStorage['tickee:theme']`
 * và từ đó không theo hệ thống nữa. Theme đang dùng là `data-theme` trên <html>.
 */

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'tickee:theme';
const BACKGROUND: Record<Theme, string> = { light: '#F5F5F0', dark: '#0B0C08' };
const LABEL: Record<Theme, string> = {
  // Nhãn nói hành động: đang sáng thì "chuyển sang tối" và ngược lại.
  light: 'Chuyển sang giao diện tối',
  dark: 'Chuyển sang giao diện sáng',
};

const toggle = (page: Page) => page.getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ });

// Bản build có thể viết thường mã hex; so sánh không phân biệt hoa thường.
const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toUpperCase(), name);

const stored = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);

/**
 * Theme đang dùng: `data-theme`, `color-scheme`, biến `--background`, `<meta name="theme-color">`, tên truy cập và icon
 * của nút.
 */
async function expectTheme(page: Page, theme: Theme): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
  expect(await cssVar(page, '--background')).toBe(BACKGROUND[theme]);
  const meta = page.locator('meta[name="theme-color"]');
  await expect(meta).toHaveCount(1);
  expect((await meta.getAttribute('content'))?.toUpperCase()).toBe(BACKGROUND[theme]);
  await expect(toggle(page)).toHaveAccessibleName(LABEL[theme]);
  // Icon chỉ đích đến: đang sáng hiện mặt trăng, đang tối hiện mặt trời.
  await expect(toggle(page).locator('svg.lucide-moon')).toBeVisible({ visible: theme === 'light' });
  await expect(toggle(page).locator('svg.lucide-sun')).toBeVisible({ visible: theme === 'dark' });
}

/**
 * Đổi theme hệ thống và chờ sự kiện `change` của `matchMedia` tới trang. Listener của app (đăng ký lúc hydrate) chạy
 * trong cùng task đó, nên kiểm tra sau hàm này không thể chạy trước listener, kể cả khi kỳ vọng là "giữ nguyên".
 */
async function changeSystemTheme(page: Page, colorScheme: Theme): Promise<void> {
  await page.evaluate(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const changed = new Promise<void>((resolve) => query.addEventListener('change', () => resolve(), { once: true }));
    Object.assign(window, { __systemQuery: query, __systemChanged: changed });
  });
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => (window as unknown as { __systemChanged: Promise<void> }).__systemChanged);
}

/** Lỗi JS và lỗi console (bỏ qua lỗi tải tài nguyên, vd. 401 của `GET /identity/me` khi chưa đăng nhập). */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      errors.push(message.text());
    }
  });
  return errors;
}

test.beforeEach(async ({ page }) => {
  await mockIdentityApi(page);
});

test('lần đầu, hệ thống tối: trang tối, nút nói "Chuyển sang giao diện sáng"', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectTheme(page, 'dark');
  expect(await stored(page)).toBeNull();
});

test('bấm nút khi đang sáng: tối ngay tại chỗ, lưu lựa chọn, từ đó không theo hệ thống', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expectTheme(page, 'light');
  // Đánh dấu trang: còn sau khi bấm nghĩa là không tải lại.
  await page.evaluate(() => Object.assign(window, { __sameDocument: true }));

  await toggle(page).click();
  await expectTheme(page, 'dark');
  expect(await stored(page)).toBe('dark');
  expect(await page.evaluate(() => '__sameDocument' in window)).toBe(true);

  await toggle(page).click();
  await expectTheme(page, 'light');
  expect(await stored(page)).toBe('light');

  // Đã chọn "sáng": hệ thống đổi sang tối cũng giữ nguyên.
  await changeSystemTheme(page, 'dark');
  await expectTheme(page, 'light');
});

test('tải lại khi đã lưu "tối", hệ thống sáng: tối ngay từ HTML đầu, không chớp sáng', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  // Ghi lại mọi lần `data-theme` trên <html> đổi, kèm việc <body> đã có chưa và React đã hydrate chưa.
  await page.addInitScript(() => {
    const log: { value: string | null; oldValue: string | null; body: boolean; hydrated: boolean }[] = [];
    Object.assign(window, { __themeLog: log });
    new MutationObserver((records) => {
      for (const record of records) {
        const html = record.target as HTMLElement;
        log.push({
          value: html.getAttribute('data-theme'),
          oldValue: record.oldValue,
          body: document.body !== null,
          hydrated: html.hasAttribute('data-hydrated'),
        });
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-theme'], attributeOldValue: true });
  });
  await page.goto('/');
  await toggle(page).click();
  await expectTheme(page, 'dark');

  await page.reload();
  await expectTheme(page, 'dark');
  const log = await page.evaluate(
    () => (window as unknown as { __themeLog: { value: string | null; oldValue: string | null }[] }).__themeLog,
  );
  // Lần đặt đầu tiên: từ chưa có thành "dark", trước khi có <body> và trước khi React hydrate.
  expect(log[0]).toEqual({ value: 'dark', oldValue: null, body: false, hydrated: false });
  // Mọi lần đổi sau đó vẫn là "dark" (không lúc nào "light" hay bị xóa).
  expect(log.filter((entry) => entry.value !== 'dark')).toEqual([]);
});

test('chưa chọn gì: hệ thống đổi sáng → tối → sáng thì trang đổi theo, không tải lại', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expectTheme(page, 'light');

  await changeSystemTheme(page, 'dark');
  await expectTheme(page, 'dark');

  await changeSystemTheme(page, 'light');
  await expectTheme(page, 'light');
  expect(await stored(page)).toBeNull();
});

test('localStorage ném lỗi: theo hệ thống, nút vẫn đổi được trong phiên, không lỗi console', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Storage bị chặn', 'SecurityError');
      },
    });
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectTheme(page, 'dark');

  await toggle(page).click();
  await expectTheme(page, 'light');
  await toggle(page).click();
  await expectTheme(page, 'dark');
  // Lựa chọn "tối" giữ trong phiên: hệ thống đổi sang sáng cũng không kéo về.
  await changeSystemTheme(page, 'light');
  await expectTheme(page, 'dark');
  expect(errors).toEqual([]);
});

test('giá trị lưu lạ: theo hệ thống, bấm nút ghi lại lựa chọn hợp lệ, không lỗi console', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript((key) => window.localStorage.setItem(key, 'tim'), STORAGE_KEY);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectTheme(page, 'dark');

  await toggle(page).click();
  await expectTheme(page, 'light');
  expect(await stored(page)).toBe('light');
  expect(errors).toEqual([]);
});

test('toast theo theme đang dùng, không theo hệ thống', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/ui-kit');
  await toggle(page).click();
  await expectTheme(page, 'light');

  await page.getByRole('button', { name: 'Hiện thông báo' }).click();
  await expect(page.getByText('Đã lưu thay đổi')).toBeVisible();
  await expect(page.locator('[data-sonner-toaster]')).toHaveAttribute('data-sonner-theme', 'light');

  await toggle(page).click();
  await expect(page.locator('[data-sonner-toaster]')).toHaveAttribute('data-sonner-theme', 'dark');
});

test('tab khác đổi lựa chọn thì tab này đổi theo; xóa lựa chọn thì về theo hệ thống', async ({ page, context }) => {
  const other = await context.newPage();
  await mockIdentityApi(other);
  await page.emulateMedia({ colorScheme: 'light' });
  await other.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await other.goto('/');
  await waitForHydration(other);
  await expectTheme(other, 'light');

  await toggle(page).click();
  await expectTheme(page, 'dark');
  await expectTheme(other, 'dark');

  await page.evaluate((key) => window.localStorage.removeItem(key), STORAGE_KEY);
  await expectTheme(other, 'light');
});

test('trước khi hydrate: icon và tên truy cập của nút đã đúng theme', async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: 'dark' });
  const page = await context.newPage();
  // Chặn bundle JS (giữ CSS, cũng nằm trong `chunks/`): React không bao giờ hydrate, chỉ còn script theme inline.
  await page.route('**/_next/static/chunks/*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveAttribute('data-hydrated');
  await expect(toggle(page)).toHaveAccessibleName(LABEL.dark);
  await expect(toggle(page).locator('svg.lucide-sun')).toBeVisible();
  await expect(toggle(page).locator('svg.lucide-moon')).toBeHidden();
  await context.close();
});

test('không có JS: giao diện sáng kể cả khi hệ thống tối, ẩn nút', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(245, 245, 240)');
  // Bấm không có tác dụng khi không có JS: nút có trong HTML nhưng ẩn.
  const button = page.getByRole('button', { name: /Chuyển sang giao diện/, includeHidden: true });
  await expect(button).toHaveCount(1);
  await expect(button).toBeHidden();
  await context.close();
});

test('320px, đã đăng nhập với email dài: header không cuộn ngang, nút vẫn 40×40', async ({ page }) => {
  const email = 'nguyen.thi.thanh.huong.ban.to.chuc@vidu-rat-dai.vn';
  await page.setViewportSize({ width: 320, height: 640 });
  await mockIdentityApi(page, {
    'GET /identity/me': () => me('2026-10-29T01:02:03.000Z', { email }),
  });
  await mockOrganizerApi(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: `Tài khoản: ${email}` })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const box = (await toggle(page).boundingBox())!;
  expect({ width: box.width, height: box.height }).toEqual({ width: 40, height: 40 });
  expect(box.x + box.width).toBeLessThanOrEqual(320);
});

const wordmark = (page: Page) => page.getByRole('link', { name: 'Tickee — Trang chủ' });
const accountButton = (page: Page) => page.getByRole('button', { name: /^Tài khoản: / });

/** `before`: phần tử ngay trước nút trong thứ tự Tab (nút nằm cuối header, sau menu tài khoản). */
const PAGES_WITH_HEADER: { name: string; path: string; signedIn: boolean; before: (page: Page) => Locator }[] = [
  {
    name: 'trang chủ (khách)',
    path: '/',
    signedIn: false,
    before: (page) => page.getByRole('link', { name: 'Đăng nhập' }),
  },
  { name: 'đăng nhập', path: '/dang-nhap', signedIn: false, before: wordmark },
  { name: 'chính sách dữ liệu', path: '/chinh-sach-du-lieu', signedIn: true, before: accountButton },
  { name: 'dashboard BTC', path: `/btc/${ORG_ID}`, signedIn: true, before: accountButton },
  { name: 'trang 404', path: '/khong-co-trang-nay', signedIn: false, before: wordmark },
];

for (const { name, path, signedIn, before } of PAGES_WITH_HEADER) {
  test(`bàn phím (${name}): Tab tới nút, Enter đổi theme và nhãn`, async ({ page, browserName }) => {
    // Safari/WebKit chỉ Tab qua link và nút khi giữ Option (như người dùng Safari bật sẵn).
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    if (signedIn) {
      await mockIdentityApi(page, { 'GET /identity/me': () => me('2026-10-29T01:02:03.000Z') });
      await mockOrganizerApi(page, {
        [`GET /orgs/${ORG_ID}`]: () => organization(),
        'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: 'CLB Cờ Vua Quận 3', role: 'owner' }]),
      });
    }
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(path);
    await expectTheme(page, 'light');

    await expect(before(page)).toBeVisible();
    await before(page).focus();
    await page.keyboard.press(tab);
    await expect(toggle(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expectTheme(page, 'dark');
    await expect(toggle(page)).toBeFocused();

    await page.keyboard.press('Enter');
    await expectTheme(page, 'light');
  });
}

// Story 12.14-c (Quyết định 1): đổi theme là đổi màu ngay, kể cả ở nút, chip, tab có `transition-colors` (EXPERIENCE.md ›
// State Patterns: "Đổi chế độ màu: đổi ngay, không hiệu ứng"). `lib/theme.ts` tắt mọi transition trong lúc đổi rồi bật lại
// ở khung sau, nên hover sau đó vẫn chuyển màu 150ms. Đo ở tab Đơn của Sự kiện (1280): nút đổi giao diện và "Xuất CSV"
// (`Button`), chip lọc đang tắt, tab đang không chọn. Đọc màu ngay trong cùng task với lần đổi, và lại sau hai khung
// (lúc `<style>` tạm đã gỡ); cả hai lần phải bằng màu sau cùng và không có `CSSTransition` nào.
const EVENT_1214C = '019a3b2c-0712-7abc-8def-0123456789ab';
const EVENT_PATH_1214C = `/orgs/${ORG_ID}/events/${EVENT_1214C}`;
const ORDERS_TAB_1214C = `/btc/${ORG_ID}/su-kien/${EVENT_1214C}?tab=don`;
const ORDERS_1214C = [
  { status: 'paid', review: null },
  { status: 'pending', review: null },
].map((patch, i) => ({
  code: `TK${String(i + 1).padStart(8, '0')}`,
  buyerName: 'Nguyễn Văn Minh',
  buyerEmail: 'minh.nguyen@vidu.vn',
  buyerPhone: '+84912345678',
  items: [{ ticketTypeName: 'VIP', quantity: 1 }],
  totalAmount: 300_000,
  paidAmount: patch.status === 'paid' ? 300_000 : null,
  createdAt: '2026-11-12T07:00:00+07:00',
  paidAt: patch.status === 'paid' ? '2026-11-12T07:01:00+07:00' : null,
  ...patch,
}));

async function openOrdersTab1214c(page: Page): Promise<void> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me('2026-10-29T01:02:03.000Z') });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: 'CLB Cờ Vua Quận 3', role: 'owner' }]),
    [`GET ${EVENT_PATH_1214C}`]: () => ({
      status: 200,
      body: {
        id: EVENT_1214C,
        organizationId: ORG_ID,
        slug: 'giai-cau-long-ba-dinh-2026-c4d5',
        name: 'Giải cầu lông Ba Đình 2026',
        status: 'published',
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
      },
    }),
    [`GET ${EVENT_PATH_1214C}/orders`]: (request) => ({
      status: 200,
      body: orderPageOf(new URL(request.url()).searchParams, ORDERS_1214C),
    }),
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(ORDERS_TAB_1214C);
  await expect(page.locator('[data-slot="order-filter-chip"]').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Đơn' })).toHaveAttribute('aria-selected', 'true');
}

type Reading = { colors: Record<string, string>; transitions: string[] };
type Kit = {
  targets: Record<string, HTMLElement>;
  read: () => Reading;
  frame: () => Promise<void>;
  settled: () => Promise<Reading>;
};

/**
 * Cài vào trang các hàm đọc: màu (`color`, nền, viền trên) của nút đổi giao diện, "Xuất CSV", chip tắt đầu tiên, tab không
 * chọn đầu tiên, và danh sách `CSSTransition` đang có trên trang.
 */
async function installReader(page: Page): Promise<void> {
  await page.evaluate(() => {
    const pick = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`thiếu ${selector}`);
      return el;
    };
    const targets = {
      toggle: [...document.querySelectorAll('[data-slot="dashboard-header-bar"] button')].find((b) =>
        /Chuyển sang giao diện/.test(b.textContent ?? ''),
      )!,
      button: pick('[data-slot="orders-export-csv"]'),
      chip: pick('[data-slot="order-filter-chip"][aria-pressed="false"]'),
      tab: pick('[role="tab"][aria-selected="false"]'),
    };
    const read = () => ({
      colors: Object.fromEntries(
        Object.entries(targets).map(([name, el]) => {
          const style = getComputedStyle(el);
          return [name, `${style.color} | ${style.backgroundColor} | ${style.borderTopColor}`];
        }),
      ),
      transitions: document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => (a as CSSTransition).transitionProperty),
    });
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    // Bỏ animation lặp vô hạn (skeleton `animate-pulse`, `animate-spin`): `finished` của chúng không bao giờ xong.
    const settled = async () => {
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      );
      return read();
    };
    Object.assign(window, { __1214c: { targets, read, frame, settled } });
  });
}

for (const scheme of ['light', 'dark'] as const) {
  const other: Theme = scheme === 'light' ? 'dark' : 'light';

  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.use({ isMobile: false, hasTouch: false });

    test('bấm nút đổi giao diện: ngay trong cùng task nút, chip, tab đã mang màu theme mới, không transition nào chạy (cả sau hai khung); sau đó hover chip vẫn chuyển màu 150ms ease-out', async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openOrdersTab1214c(page);
      await expectTheme(page, scheme);
      await installReader(page);

      const result = await page.evaluate(async () => {
        const kit = (window as unknown as { __1214c: Kit }).__1214c;
        const before = kit.read();
        kit.targets.toggle!.click();
        const now = kit.read();
        await kit.frame();
        await kit.frame();
        const later = kit.read();
        return { before, now, later, settled: await kit.settled() };
      });
      await expectTheme(page, other);
      expect(result.now).toEqual({ colors: result.settled.colors, transitions: [] });
      expect(result.later).toEqual({ colors: result.settled.colors, transitions: [] });
      // Nút đổi giao diện nằm trên thanh mực, cùng màu ở hai theme; ba phần tử còn lại đổi màu.
      for (const name of ['button', 'chip', 'tab']) {
        expect(result.before.colors[name], `${name}: màu đổi theo theme`).not.toBe(result.settled.colors[name]);
      }
      // `<style>` tạm của `lib/theme.ts` đã gỡ.
      expect(
        await page
          .locator('head style')
          .evaluateAll(
            (styles, css) => styles.filter((s) => s.textContent === css).length,
            '*,*::before,*::after{transition:none!important}',
          ),
      ).toBe(0);

      await expectHoverTransition(page);
    });

    test('chưa chọn, hệ thống đổi theme: ngay khi sự kiện change tới, nút, chip, tab đã mang màu theme mới, không transition nào chạy (cả sau hai khung); sau đó hover chip vẫn chuyển màu 150ms ease-out', async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openOrdersTab1214c(page);
      await expectTheme(page, scheme);
      expect(await stored(page)).toBeNull();
      await installReader(page);

      // Listener này đăng ký sau listener của app (lúc hydrate), nên chạy ngay sau nó, trong cùng task.
      await page.evaluate(() => {
        const kit = (window as unknown as { __1214c: Kit }).__1214c;
        const before = kit.read();
        const done = new Promise((resolve) => {
          matchMedia('(prefers-color-scheme: dark)').addEventListener(
            'change',
            async () => {
              const now = kit.read();
              await kit.frame();
              await kit.frame();
              const later = kit.read();
              resolve({ before, now, later, settled: await kit.settled() });
            },
            { once: true },
          );
        });
        Object.assign(window, { __1214cDone: done });
      });
      await page.emulateMedia({ colorScheme: other });
      type Done = { before: Reading; now: Reading; later: Reading; settled: Reading };
      const result = await page.evaluate(() => (window as unknown as { __1214cDone: Promise<Done> }).__1214cDone);
      await expectTheme(page, other);
      expect(result.now).toEqual({ colors: result.settled.colors, transitions: [] });
      expect(result.later).toEqual({ colors: result.settled.colors, transitions: [] });
      // Nút đổi giao diện nằm trên thanh mực, cùng màu ở hai theme; ba phần tử còn lại đổi màu.
      for (const name of ['button', 'chip', 'tab']) {
        expect(result.before.colors[name], `${name}: màu đổi theo theme`).not.toBe(result.settled.colors[name]);
      }

      await expectHoverTransition(page);
    });

    // Hai test trên đọc style ngay sau lần đổi, nên chính phép đọc đó buộc trình duyệt tính style lúc transition còn tắt.
    // Ở đây không đọc style nào: chỉ nghe `transitionrun` trên nút, chip, tab, đổi theme, chờ 3 khung, rồi xem
    // `CSSTransition` của cả trang. Sonner (`Toaster` render lại theo theme) tự đọc `getComputedStyle(<html>).direction`
    // khi `<html>` không có thuộc tính `dir`, tức là cũng ép tính style; test đặt `dir="ltr"` (như mặc định) để bỏ phép
    // đọc tình cờ đó, chỉ còn phép đọc ép trong `sync()` (`lib/theme.ts`). Đối chứng bỏ phép đọc đó: đổi bằng hệ thống
    // đỏ ở cả hai trình duyệt, đổi bằng nút đỏ ở Chromium.
    for (const via of ['nút đổi giao diện', 'hệ thống'] as const) {
      test(`đổi theme bằng ${via}, không đọc style nào: không transitionrun ở nút, chip, tab, không CSSTransition sau 3 khung`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await openOrdersTab1214c(page);
        await expectTheme(page, scheme);
        if (via === 'hệ thống') expect(await stored(page)).toBeNull();
        await installReader(page);
        await page.evaluate(() => {
          document.documentElement.setAttribute('dir', 'ltr');
          const kit = (window as unknown as { __1214c: Kit }).__1214c;
          const runs: string[] = [];
          for (const [name, el] of Object.entries(kit.targets)) {
            el.addEventListener('transitionrun', (event) => runs.push(`${name}: ${(event as TransitionEvent).propertyName}`));
          }
          Object.assign(window, { __1214cRunsAll: runs });
        });

        if (via === 'nút đổi giao diện') {
          await page.evaluate(() => (window as unknown as { __1214c: Kit }).__1214c.targets.toggle!.click());
        } else {
          await page.emulateMedia({ colorScheme: other });
        }
        const result = await page.evaluate(async (theme) => {
          const kit = (window as unknown as { __1214c: Kit }).__1214c;
          // `data-theme` là thuộc tính DOM, đọc không tính style.
          while (document.documentElement.dataset.theme !== theme) await kit.frame();
          for (let i = 0; i < 3; i += 1) await kit.frame();
          return {
            runs: (window as unknown as { __1214cRunsAll: string[] }).__1214cRunsAll,
            transitions: document
              .getAnimations()
              .filter((a) => a instanceof CSSTransition)
              .map((a) => (a as CSSTransition).transitionProperty),
          };
        }, other);
        expect(result).toEqual({ runs: [], transitions: [] });
        await expectTheme(page, other);
      });
    }
  });
}

/** Hover chip tắt: một `transition` nền bắt đầu (sự kiện `transitionrun`), 150ms `ease-out`. */
async function expectHoverTransition(page: Page): Promise<void> {
  const chip = page.locator('[data-slot="order-filter-chip"][aria-pressed="false"]').first();
  await expect(chip).toHaveCSS('transition-duration', '0.15s');
  await expect(chip).toHaveCSS('transition-timing-function', 'cubic-bezier(0, 0, 0.2, 1)');
  await chip.evaluate((el) => {
    const runs: string[] = [];
    el.addEventListener('transitionrun', (event) => runs.push((event as TransitionEvent).propertyName));
    Object.assign(window, { __1214cRuns: runs });
  });
  await chip.hover();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __1214cRuns: string[] }).__1214cRuns))
    .toContain('background-color');
}
