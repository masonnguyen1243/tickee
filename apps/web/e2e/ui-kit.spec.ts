import type { Page } from '@playwright/test';

import { checkinEvent, mockCheckinApi } from './checkin-mock';
import { expect, test } from './fixtures';
import { corsHeaders, me, mockIdentityApi, WEB_ORIGIN } from './identity-mock';

// Story 12.15-a: `/ui-kit` hiện mỗi khóa `components` của DESIGN.md có component sẵn đúng một lần (`data-kit-key`, nhãn
// là tên khóa), component thật với dữ liệu tĩnh, không gọi mạng ngoài request của header.

/** Đủ 69 khóa `components` của DESIGN.md (phần a và b), theo thứ tự frontmatter. */
const PART_A_KEYS = [
  'focus-ring',
  'wordmark',
  'ink-block',
  'duotone-image',
  'button-primary',
  'button-ink',
  'button-outline',
  'button-secondary',
  'button-ghost',
  'button-destructive',
  'text-link',
  'input',
  'otp-input',
  'radio-filter',
  'tag',
  'status-badge',
  'status-banner',
  'offline-banner',
  'toast',
  'dialog',
  'sheet',
  'popover-menu',
  'tooltip',
  'tabs',
  'segmented-control',
  'data-table',
  'filter-chip',
  'page-size-select',
  'pagination',
  'key-value-card',
  'progress-bar',
  'countdown-chip',
  'empty-state',
  'site-header',
  'event-hero',
  'event-card',
  'ticket-tier-row',
  'ticket-tier-row-unavailable',
  'quantity-stepper',
  'purchase-bar',
  'checkout-summary',
  'payment-summary',
  'recipient-trust-block',
  'reassurance-line',
  'order-success-head',
  'ticket-card',
  'qr-plate',
  'ticket-stamp',
  'scanner-screen',
  'scanner-viewport',
  'scan-result-overlay',
  'scan-result-valid',
  'scan-result-invalid',
  'scan-result-used',
  'manual-lookup',
  'dashboard-topbar',
  'dashboard-sidebar',
  'organization-switcher',
  'page-heading',
  'bottom-tab-bar',
  'stat-card',
  'stat-card-revenue',
  'revenue-chart',
  'wizard-stepper',
  'needs-action-row',
  'landing-header',
  'landing-hero',
  'landing-stat',
  'landing-cta',
] as const;
/**
 * Không có khóa riêng trong frontmatter nhưng kit hiện: `checkbox` (sau `otp-input`), `skeleton` (sau `empty-state`),
 * `checkin-progress` (sau `stat-card-revenue`).
 */
const EXTRA_KEYS = ['checkbox', 'skeleton', 'checkin-progress'] as const;
/** Thứ tự dùng để so trong từng nhóm: khóa phụ đứng ngay sau khóa đi trước nó. */
const ORDER = [...PART_A_KEYS] as string[];
ORDER.splice(ORDER.indexOf('otp-input') + 1, 0, 'checkbox');
ORDER.splice(ORDER.indexOf('empty-state') + 1, 0, 'skeleton');
ORDER.splice(ORDER.indexOf('stat-card-revenue') + 1, 0, 'checkin-progress');

const BUTTON_KEYS = [
  'button-primary',
  'button-ink',
  'button-outline',
  'button-secondary',
  'button-ghost',
  'button-destructive',
  'text-link',
] as const;
const TONES = ['success', 'warning', 'danger', 'neutral'];
/** Mục có mẫu nhân bản landmark, điều hướng hay `h1` của trang: mỗi mục đúng một khung `inert`. */
const INERT_KEYS = [
  'site-header',
  'event-hero',
  'payment-summary',
  'dashboard-topbar',
  'dashboard-sidebar',
  'organization-switcher',
  'page-heading',
  'bottom-tab-bar',
  'landing-header',
  'landing-hero',
  'scanner-screen',
];
const WIDTHS = [390, 1280] as const;

const item = (page: Page, key: string) => page.locator(`[data-kit-key="${key}"]`);

async function openKit(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/ui-kit');
}

/** Đóng lớp đang mở sau một lần bấm: lớp phủ quét (đỏ chạm để đóng, xanh/trung tính tự đóng), Dialog, Sheet, menu. */
async function closeLayers(page: Page) {
  const overlay = page.locator('[data-slot="scan-result-overlay"]');
  if ((await overlay.count()) > 0) {
    const tap = overlay.getByRole('button', { name: 'Chạm để quét tiếp' });
    if ((await tap.count()) > 0) await tap.click();
    await expect(overlay).toHaveCount(0);
  }
  const layers = page.locator(
    '[role="dialog"], [role="alertdialog"], [role="menu"], [data-slot="combobox-content"], [data-slot="tooltip-content"]',
  );
  for (let i = 0; i < 3 && (await layers.count()) > 0; i++) await page.keyboard.press('Escape');
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.15-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const width of WIDTHS) {
      test(`Đủ khóa (${width}px): mỗi khóa đúng một mục hiện, nhãn là tên khóa, đúng thứ tự trong nhóm`, async ({
        page,
      }) => {
        await openKit(page, width);
        const items = await page.locator('[data-kit-key]').evaluateAll((els) =>
          els.map((el) => {
            const box = el.getBoundingClientRect();
            return {
              key: el.getAttribute('data-kit-key') ?? '',
              caption: el.querySelector(':scope > figcaption')?.textContent?.trim() ?? '',
              visible: box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden',
              group: el.closest('section')?.querySelector(':scope > h2')?.textContent?.trim() ?? '',
            };
          }),
        );
        const keys = items.map((i) => i.key);
        expect(new Set(keys).size).toBe(keys.length);
        expect([...keys].sort()).toEqual([...PART_A_KEYS, ...EXTRA_KEYS].sort());
        for (const entry of items) {
          expect(entry.caption, entry.key).toBe(entry.key);
          expect(entry.visible, entry.key).toBe(true);
        }
        for (const key of [...PART_A_KEYS, ...EXTRA_KEYS]) await expect(item(page, key)).toBeVisible();
        // Bảng và danh sách (ở trang thật chỉ một trong hai hiện theo bề rộng) đều hiện ở mọi bề rộng.
        for (const [key, slots] of [
          ['data-table', ['event-orders-table', 'event-orders-list']],
          ['needs-action-row', ['review-queue-table', 'review-queue-list']],
        ] as const) {
          for (const slot of slots) await expect(item(page, key).locator(`[data-slot="${slot}"]`), slot).toBeVisible();
        }

        // Trong một nhóm, khóa theo thứ tự frontmatter.
        const groups = new Map<string, number[]>();
        for (const { key, group } of items) groups.set(group, [...(groups.get(group) ?? []), ORDER.indexOf(key)]);
        expect(groups.size).toBe(6);
        for (const [group, indexes] of groups) expect(indexes, group).toEqual([...indexes].sort((a, b) => a - b));
      });
    }

    test('Nút: đủ biến thể; tắt mờ .4; bật "đang chạy" thì mỗi biến thể có nút spinner và aria-busy', async ({ page }) => {
      await openKit(page, 1280);
      // Mặc định không nút nào đang chạy.
      await expect(page.locator('[data-slot="button-spinner"]')).toHaveCount(0);

      const looks = new Set<string>();
      for (const key of BUTTON_KEYS) {
        const figure = item(page, key);
        const first = figure.locator('[data-slot="button"]:enabled').first();
        await expect(first).toBeVisible();
        looks.add(
          await first.evaluate((el) => {
            const s = getComputedStyle(el);
            return [s.backgroundColor, s.color, s.borderTopColor, s.borderTopWidth, s.textDecorationLine].join('|');
          }),
        );
        const disabled = figure.locator('[data-slot="button"]:disabled');
        expect(await disabled.count(), key).toBeGreaterThan(0);
        for (const button of await disabled.all()) await expect(button).toHaveCSS('opacity', '0.4');
      }
      // Bảy biến thể khác hình nhau (nền, chữ, viền, gạch chân).
      expect(looks.size).toBe(BUTTON_KEYS.length);

      await page.getByRole('checkbox', { name: 'Hiện trạng thái đang chạy' }).click();
      for (const key of BUTTON_KEYS) {
        const busy = item(page, key).locator('[data-slot="button"][aria-busy="true"]');
        await expect(busy, key).toHaveCount(1);
        await expect(busy.locator('[data-slot="button-spinner"] svg')).toBeVisible();
      }
    });

    test('Tone: status-badge và status-banner đủ 4 tone', async ({ page }) => {
      await openKit(page, 390);
      const badges = page.getByRole('region', { name: 'Huy hiệu trạng thái' }).locator('[data-slot="status-badge"]');
      const banners = page.getByRole('region', { name: 'Banner trạng thái' }).locator('[data-slot="status-banner"]');
      for (const list of [badges, banners]) {
        expect(await list.evaluateAll((els) => els.map((el) => el.getAttribute('data-tone')))).toEqual(TONES);
        for (const el of await list.all()) await expect(el).toBeVisible();
      }
      await expect(item(page, 'status-badge')).toContainText('accent');
    });

    test('radio-filter: chưa chọn, chọn, tắt, xem trước', async ({ page }) => {
      await openKit(page, 390);
      const figure = item(page, 'radio-filter');
      const filter = figure.locator('fieldset[data-slot="kit-radio-filter"]');
      await expect(filter.getByRole('radio', { name: 'Chờ xử lý' })).toBeChecked();
      const all = filter.getByRole('radio', { name: 'Tất cả' });
      await expect(all).not.toBeChecked();
      await all.check();
      await expect(filter.getByRole('radio', { name: 'Chờ xử lý' })).not.toBeChecked();

      const lock = figure.locator('fieldset[data-slot="lock-target"]');
      await expect(lock.getByRole('radio', { name: 'BTC đang bị khóa' })).toBeDisabled();
      await expect(lock.getByRole('radio', { name: 'Sự kiện' })).toBeEnabled();

      const preview = figure.locator('fieldset[data-slot="purchase-form-field"]');
      await expect(preview.getByRole('radio')).toHaveCount(2);
      for (const radio of await preview.getByRole('radio').all()) await expect(radio).toBeDisabled();
    });

    test('filter-chip: chip tắt, chip bật aria-pressed, chip đếm 0', async ({ page }) => {
      await openKit(page, 390);
      const chips = item(page, 'filter-chip').locator('[data-slot="order-filter-chip"]');
      expect(await chips.count()).toBeGreaterThan(2);
      const pressed = chips.and(page.locator('[aria-pressed="true"]'));
      await expect(pressed).toHaveCount(1);
      await expect(pressed).toContainText('Đã thanh toán');
      const off = chips.filter({ hasText: 'Chờ thanh toán' });
      await expect(off).toHaveAttribute('aria-pressed', 'false');
      const zero = chips.filter({ hasText: 'Đã hoàn tay' });
      await expect(zero.locator('[data-slot="order-filter-chip-count"]')).toHaveText('0');
      await off.click();
      await expect(off).toHaveAttribute('aria-pressed', 'true');
      await expect(pressed).toHaveCount(1);
    });

    for (const width of WIDTHS) {
      test(`pagination (${width}px): trang 1/13 và 13/13, trang đang xem, nút trước/sau tắt ở hai đầu`, async ({ page }) => {
        await openKit(page, width);
        const figure = item(page, 'pagination');
        const first = figure.getByRole('navigation', { name: 'Phân trang mẫu ở trang đầu' });
        const last = figure.getByRole('navigation', { name: 'Phân trang mẫu ở trang cuối' });
        await expect(first.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
        await expect(first.getByRole('button', { name: 'Trang sau' })).toBeEnabled();
        await expect(last.getByRole('button', { name: 'Trang trước' })).toBeEnabled();
        await expect(last.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
        if (width < 640) {
          // Dưới `sm` chỉ còn dòng "Trang x/y".
          await expect(first.getByText('Trang 1/13', { exact: true })).toBeVisible();
          await expect(last.getByText('Trang 13/13', { exact: true })).toBeVisible();
        } else {
          await expect(first.getByRole('button', { name: 'Trang 1', exact: true })).toHaveAttribute('aria-current', 'page');
          await expect(last.getByRole('button', { name: 'Trang 13', exact: true })).toHaveAttribute('aria-current', 'page');
          await expect(first.locator('[aria-current="page"]')).toHaveCount(1);
          await expect(last.locator('[aria-current="page"]')).toHaveCount(1);
        }
      });

      test(`wizard-stepper (${width}px): xong, hiện tại, sắp tới; dòng mobile ở mọi bề rộng`, async ({ page }) => {
        await openKit(page, width);
        const figure = item(page, 'wizard-stepper');
        const full = figure.getByRole('navigation', { name: 'Các bước mẫu, bản đủ' });
        const steps = full.locator('li');
        await expect(steps).toHaveCount(4);
        for (const step of await steps.all()) await expect(step).toBeVisible();
        expect(await steps.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')))).toEqual([
          'done',
          'current',
          'upcoming',
          'upcoming',
        ]);
        await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
        const line = figure.getByRole('navigation', { name: 'Các bước mẫu, bản dòng mobile' }).locator('p');
        await expect(line).toBeVisible();
        await expect(line).toHaveText('Bước 2/4 · Hạng vé');
        await expect(figure.getByRole('navigation', { name: 'Các bước mẫu, bản dòng mobile' }).locator('ol')).toBeHidden();
      });
    }

    for (const width of [320, ...WIDTHS]) {
      test(`scanner-viewport (${width}px): ba mẫu; khung ngắm và nút Tra tay nằm trọn trong nền Màn quét`, async ({
        page,
      }) => {
        await openKit(page, width);
        const backdrops = item(page, 'scanner-viewport').locator('[data-kit-scanner]');
        await expect(backdrops).toHaveCount(3);
        const boxes = await backdrops.evaluateAll((els) =>
          els.map((el) => {
            const rect = (node: Element | null) => {
              const r = node!.getBoundingClientRect();
              return { top: r.top, right: r.right, bottom: r.bottom, left: r.left };
            };
            return {
              backdrop: rect(el),
              camera: rect(el.querySelector('[data-slot="scanner-camera"]')),
              frame: rect(el.querySelector('[data-slot="scanner-frame"]')),
              lookup: rect([...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Tra tay')) ?? null),
            };
          }),
        );
        const inside = (inner: Record<string, number>, outer: Record<string, number>) =>
          Math.round(inner.top!) >= Math.round(outer.top!) &&
          Math.round(inner.left!) >= Math.round(outer.left!) &&
          Math.round(inner.bottom!) <= Math.round(outer.bottom!) &&
          Math.round(inner.right!) <= Math.round(outer.right!);
        for (const [index, box] of boxes.entries()) {
          expect(inside(box.frame, box.camera), `khung ngắm trong camera, mẫu ${index + 1}`).toBe(true);
          expect(inside(box.frame, box.backdrop), `khung ngắm trong nền, mẫu ${index + 1}`).toBe(true);
          expect(inside(box.lookup, box.backdrop), `Tra tay trong nền, mẫu ${index + 1}`).toBe(true);
        }
      });
    }

    test('Mở bằng nút: Tra tay (Sheet tối, Esc đóng, trả focus; "Tra tay" của scanner-viewport mở cùng Sheet) và màn Thành công', async ({
      page,
    }) => {
      await openKit(page, 390);
      const sheet = page.getByRole('dialog', { name: 'Tra tay' });
      await expect(sheet).toHaveCount(0);
      const open = item(page, 'manual-lookup').getByRole('button', { name: 'Mở Tra tay' });
      await open.click();
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveAttribute('data-theme', 'dark');
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(open).toBeFocused();

      await item(page, 'scanner-viewport').getByRole('button', { name: 'Tra tay', exact: true }).first().click();
      await expect(sheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      const success = item(page, 'order-success-head').locator('[data-slot="order-success"]');
      await expect(success).toHaveCount(0);
      await item(page, 'order-success-head').getByRole('button', { name: 'Mở mẫu màn Thành công' }).click();
      await expect(success).toBeVisible();
      await expect(success.getByRole('heading', { level: 1 })).toBeFocused();
      await item(page, 'order-success-head').getByRole('button', { name: 'Ẩn mẫu màn Thành công' }).click();
      await expect(success).toHaveCount(0);
    });

    test('Kết quả quét: nút mở ScanResultOverlay thật đúng outcome, đóng như ở Màn quét', async ({ page }) => {
      await openKit(page, 390);
      const overlay = page.locator('[data-slot="scan-result-overlay"]');
      await expect(overlay).toHaveCount(0);

      // Hợp lệ: xanh, tự đóng, focus về nút đã mở.
      const valid = item(page, 'scan-result-valid').getByRole('button', { name: 'Mở kết quả: Hợp lệ' });
      await valid.click();
      await expect(overlay).toHaveAttribute('data-tone', 'success');
      await expect(overlay).toHaveAttribute('role', 'alert');
      await expect(overlay.locator('[data-slot="scan-result-title"]')).toHaveText('Thành công');
      await expect(overlay).toHaveCount(0);
      await expect(valid).toBeFocused();

      // Không hợp lệ, Đã dùng: đỏ "dừng lại", không tự đóng; chạm để quét tiếp thì đóng.
      for (const [key, label, title] of [
        ['scan-result-invalid', 'Không hợp lệ', 'Vé không hợp lệ'],
        ['scan-result-used', 'Đã dùng', 'Đã check-in'],
      ] as const) {
        const open = item(page, key).getByRole('button', { name: `Mở kết quả: ${label}` });
        await open.click();
        await expect(overlay).toHaveAttribute('data-tone', 'danger');
        await expect(overlay).toHaveAttribute('data-surface', 'scan-stop');
        await expect(overlay.locator('[data-slot="scan-result-title"]')).toHaveText(title);
        const tap = overlay.getByRole('button', { name: 'Chạm để quét tiếp' });
        await expect(tap).toBeFocused();
        await page.waitForTimeout(1_800);
        await expect(overlay).toHaveCount(1);
        await tap.click();
        await expect(overlay).toHaveCount(0);
        await expect(open).toBeFocused();
      }

      // Khóa chung: vừa check-in (trung tính), tự đóng.
      await item(page, 'scan-result-overlay').getByRole('button', { name: 'Mở kết quả: Vừa check-in' }).click();
      await expect(overlay).toHaveAttribute('data-tone', 'neutral');
      await expect(overlay).toHaveCount(0);
    });

    test('Không fetch: tải kit, bấm mọi nút mẫu; chỉ có request /v1/identity/me của header', async ({ page }) => {
      test.setTimeout(120_000);
      await mockIdentityApi(page);
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      await openKit(page, 1280);
      // Toast vẫn hiện ra khi bấm nhưng không được che nút kế tiếp.
      await page.addStyleTag({ content: '[data-sonner-toaster] { display: none !important; }' });

      // Mọi nút hiện, bấm được, trong các mục kit (ngoài khung inert); nút trong lớp mở ra không tính.
      const count = await page.locator('[data-kit-key] button').evaluateAll((buttons) => {
        let n = 0;
        for (const button of buttons) {
          if (button.closest('[inert]')) continue;
          button.setAttribute('data-kit-probe', String(n++));
        }
        return n;
      });
      expect(count).toBeGreaterThan(50);
      for (let i = 0; i < count; i++) {
        const button = page.locator(`[data-kit-probe="${i}"]`);
        if ((await button.count()) === 0 || !(await button.isVisible()) || !(await button.isEnabled())) continue;
        await button.click();
        await closeLayers(page);
      }
      await item(page, 'page-size-select').getByLabel('Mỗi trang').selectOption('50');
      // Request do lần đổi cỡ trang cuối (nếu có) kịp ghi lại.
      await page.waitForTimeout(500);

      const paths = requests.map((url) => new URL(url).pathname);
      expect(paths.filter((path) => path.startsWith('/api/'))).toEqual([]);
      const apiCalls = paths.filter((path) => path.includes('/v1/'));
      expect(apiCalls.length).toBeGreaterThan(0);
      for (const path of apiCalls) expect(path).toMatch(/\/v1\/identity\/me$/);
    });

    test('Bộ cũ: không "Khối sân khấu", không màu #FF4D6A/#1C1416, thẻ kit bo 24', async ({ page }) => {
      await openKit(page, 1280);
      await expect(page.getByText('Khối sân khấu')).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Khối mực' })).toBeVisible();
      const html = (await page.content()).toUpperCase();
      expect(html).not.toContain('FF4D6A');
      expect(html).not.toContain('1C1416');
      const oldColors = await page.locator('body *').evaluateAll((els) =>
        els.flatMap((el) => {
          const s = getComputedStyle(el);
          return [s.backgroundColor, s.color, s.borderTopColor].filter((c) =>
            /^rgba?\((255, 77, 106|28, 20, 22)\b/.test(c),
          );
        }),
      );
      expect(oldColors).toEqual([]);
      const cards = page.locator('[data-kit-card]');
      expect(await cards.count()).toBeGreaterThan(3);
      const radii = await cards.evaluateAll((els) =>
        els.map((el) => Math.round(parseFloat(getComputedStyle(el).borderTopLeftRadius))),
      );
      expect(new Set(radii)).toEqual(new Set([24]));
    });

    test('Hẹp: 320px không cuộn ngang', async ({ page }) => {
      await openKit(page, 320);
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(Math.round(scroll)).toBe(Math.round(client));
    });

    test('Khung inert: mẫu nhân bản header, sidebar, tab bar, h1 không focus được và không vào cây a11y', async ({
      page,
    }) => {
      await openKit(page, 1280);
      const frames = page.locator('[data-kit-inert]');
      expect(await frames.count()).toBe(INERT_KEYS.length);
      // Đúng một khung ở mỗi mục cần, không mục nào khác có.
      const perKey = await page.locator('[data-kit-key]').evaluateAll((els) =>
        Object.fromEntries(
          els.map((el) => [el.getAttribute('data-kit-key') ?? '', el.querySelectorAll('[data-kit-inert]').length]),
        ),
      );
      for (const [key, count] of Object.entries(perKey)) {
        expect(count, key).toBe(INERT_KEYS.includes(key) ? 1 : 0);
      }
      for (const frame of await frames.all()) {
        await expect(frame).toHaveAttribute('aria-hidden', 'true');
        expect(await frame.evaluate((el) => (el as HTMLElement).inert)).toBe(true);
      }
      // Một h1 của trang, một nút đổi theme, một link về trang chủ.
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('button', { name: /^Chuyển sang giao diện/ })).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'Tickee — Trang chủ' })).toHaveCount(1);
      const inertLink = item(page, 'dashboard-sidebar').locator('a').first();
      await inertLink.evaluate((el) => (el as HTMLElement).focus());
      await expect(inertLink).not.toBeFocused();
    });
  });
}

// Story 12.15-b: chín mục còn lại (8 khóa phần b và `checkin-progress`) là component tách từ màn thật, màn thật gọi lại
// (test của màn thật giữ nguyên). Ở đây: đúng nhóm và vị trí, trạng thái mẫu, nền Màn quét (kit không sơn `body`, Màn quét
// thật vẫn sơn), nhóm Landing. Không gọi mạng: test "Không fetch" của 12.15-a đã bấm mọi nút của mọi mục.

/** Màu theo chế độ (globals.css), như palette của `landing.spec.ts`, `public-event.spec.ts`. */
const PALETTE_12_15_B = {
  light: {
    page: 'rgb(245, 245, 240)',
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    border: 'rgb(220, 221, 210)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    brandText: 'rgb(74, 102, 0)',
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    brand: 'rgb(198, 241, 53)',
    buttonInk: { bg: 'rgb(17, 18, 9)', fg: 'rgb(198, 241, 53)' },
    pastel: ['rgb(236, 251, 192)', 'rgb(255, 217, 236)', 'rgb(214, 232, 255)', 'rgb(255, 230, 194)', 'rgb(231, 222, 255)'],
  },
  dark: {
    page: 'rgb(11, 12, 8)',
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    border: 'rgb(43, 46, 34)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    brandText: 'rgb(210, 255, 63)',
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    brand: 'rgb(210, 255, 63)',
    buttonInk: { bg: 'rgb(243, 245, 234)', fg: 'rgb(11, 12, 8)' },
    pastel: ['rgb(42, 52, 16)', 'rgb(58, 26, 44)', 'rgb(20, 38, 64)', 'rgb(58, 42, 18)', 'rgb(36, 29, 64)'],
  },
} as const;
/** Nền `scanner-screen` (= `ink`, không có bản tối) và chữ trên nó (`ink-foreground`): cùng giá trị ở hai chế độ. */
const SCANNER_SCREEN = 'rgb(17, 18, 9)';
const INK_FOREGROUND = 'rgb(243, 245, 234)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/** Chín mục của phần (b), theo thứ tự xuất hiện trong kit. */
const PART_B_ITEMS = [
  'tag',
  'ticket-tier-row',
  'ticket-tier-row-unavailable',
  'scanner-screen',
  'checkin-progress',
  'landing-header',
  'landing-hero',
  'landing-stat',
  'landing-cta',
] as const;
const GROUP_TITLES = [
  'Dùng chung',
  'Người mua',
  'Thanh toán & Vé',
  'Soát vé',
  'Dashboard BTC & Quản trị Tingee',
  'Landing',
  'Mẫu khác',
];

type Box = { top: number; right: number; bottom: number; left: number };
const boxOf = (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((el): Box => {
    const r = el.getBoundingClientRect();
    return { top: r.top, right: r.right, bottom: r.bottom, left: r.left };
  });
const within = (inner: Box, outer: Box) =>
  Math.round(inner.top) >= Math.round(outer.top) &&
  Math.round(inner.left) >= Math.round(outer.left) &&
  Math.round(inner.bottom) <= Math.round(outer.bottom) &&
  Math.round(inner.right) <= Math.round(outer.right);

/** Số dòng chữ của phần tử (đếm theo đỉnh các hộp dòng). */
const lineCount = (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });

/** Đường dẫn request `/api/` hay API (`/v1/`) không phải `GET /v1/identity/me` của header. */
const unexpectedCalls = (urls: string[]) =>
  urls
    .map((url) => new URL(url).pathname)
    .filter((path) => path.startsWith('/api/') || (path.includes('/v1/') && !/\/v1\/identity\/me$/.test(path)));

for (const scheme of ['light', 'dark'] as const) {
  const c = PALETTE_12_15_B[scheme];

  test.describe(`Story 12.15-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const width of WIDTHS) {
      test(`Đủ khóa (${width}px): 6 nhóm có khóa, nhóm Landing trước "Mẫu khác"; chín mục mới đúng nhóm và vị trí; không còn "Chưa có trong kit"`, async ({
        page,
      }) => {
        await openKit(page, width);
        await expect(page.locator('[data-layout="wide"] > section > h2')).toHaveText(GROUP_TITLES);
        await expect(page.getByText('Chưa có trong kit')).toHaveCount(0);
        await expect(page.locator('[data-kit-key]')).toHaveCount(PART_A_KEYS.length + EXTRA_KEYS.length);

        const layout = await page.locator('[data-kit-key]').evaluateAll((els) =>
          els.map((el) => ({
            key: el.getAttribute('data-kit-key') ?? '',
            group: el.closest('section')?.querySelector(':scope > h2')?.textContent?.trim() ?? '',
          })),
        );
        const keys = layout.map((entry) => entry.key);
        const groupOf = (key: string) => layout.find((entry) => entry.key === key)?.group;
        for (const key of PART_B_ITEMS) {
          await expect(item(page, key), key).toHaveCount(1);
          await expect(item(page, key), key).toBeVisible();
          await expect(item(page, key).locator(':scope > figcaption'), key).toHaveText(key);
        }
        expect(groupOf('tag')).toBe('Dùng chung');
        expect(keys.indexOf('tag')).toBe(keys.indexOf('checkbox') + 1);
        expect(keys.indexOf('status-badge')).toBe(keys.indexOf('tag') + 1);
        expect(groupOf('ticket-tier-row')).toBe('Người mua');
        expect(keys.slice(keys.indexOf('event-card'), keys.indexOf('event-card') + 4)).toEqual([
          'event-card',
          'ticket-tier-row',
          'ticket-tier-row-unavailable',
          'quantity-stepper',
        ]);
        // `scanner-screen` mở đầu nhóm Soát vé.
        expect(layout.find((entry) => entry.group === 'Soát vé')?.key).toBe('scanner-screen');
        expect(keys.indexOf('scanner-viewport')).toBe(keys.indexOf('scanner-screen') + 1);
        expect(groupOf('checkin-progress')).toBe('Dashboard BTC & Quản trị Tingee');
        expect(keys.indexOf('checkin-progress')).toBe(keys.indexOf('stat-card-revenue') + 1);
        expect(layout.filter((entry) => entry.group === 'Landing').map((entry) => entry.key)).toEqual([
          'landing-header',
          'landing-hero',
          'landing-stat',
          'landing-cta',
        ]);
      });
    }

    test('Ô Hạng vé: chưa chọn "Còn N vé", đang chọn viền 2px, sắp hết đậm; stepper đổi số tại chỗ', async ({ page }) => {
      await openKit(page, 390);
      const figure = item(page, 'ticket-tier-row');
      const rows = figure.locator('[data-kit-card] > ul > li');
      await expect(rows).toHaveCount(3);
      expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-slot')))).toEqual([
        'ticket-tier-row',
        'ticket-tier-row',
        'ticket-tier-row',
      ]);
      const [idle, selected, lowStock] = await rows.all();

      // Chưa chọn: viền 1px `border`, nền `surface`, "Còn N vé" chữ muted, stepper 0.
      await expect(idle!.locator('[data-slot="ticket-tier-status"]')).toHaveText('Còn 48 vé');
      await expect(idle!.locator('[data-slot="ticket-tier-status"]')).toHaveCSS('color', c.muted);
      await expect(idle!).toHaveCSS('border-top-width', '1px');
      await expect(idle!).toHaveCSS('border-top-style', 'solid');
      await expect(idle!).toHaveCSS('border-top-color', c.border);
      await expect(idle!).toHaveCSS('background-color', c.surface);
      await expect(idle!).toHaveCSS('border-top-left-radius', '24px');
      await expect(idle!).not.toHaveCSS('box-shadow', /inset/);
      await expect(idle!.locator('[data-slot="quantity-stepper-value"]')).toHaveText('0');

      // Đang chọn: viền 1px màu chữ + vòng trong 1px (= 2px), stepper 2.
      await expect(selected!.locator('[data-slot="quantity-stepper-value"]')).toHaveText('2');
      await expect(selected!).toHaveCSS('border-top-color', c.text);
      await expect(selected!).toHaveCSS('box-shadow', /inset/);

      // Sắp hết: "Còn 5 vé" đậm `brand-text`.
      const low = lowStock!.locator('[data-slot="ticket-tier-status"]');
      await expect(low).toHaveText('Còn 5 vé');
      await expect(low).toHaveCSS('font-weight', '700');
      await expect(low).toHaveCSS('color', c.brandText);

      // Stepper đổi số tại chỗ, thẻ chuyển sang đang chọn mà không đổi cỡ (bấm có thể làm trang cuộn: so cỡ, không so vị trí).
      const size = async () => {
        const box = await boxOf(idle!);
        return [Math.round(box.right - box.left), Math.round(box.bottom - box.top)];
      };
      const before = await size();
      await idle!.getByRole('button', { name: 'Tăng số vé Vé đơn' }).click();
      await expect(idle!.locator('[data-slot="quantity-stepper-value"]')).toHaveText('1');
      await expect(idle!).toHaveCSS('border-top-color', c.text);
      await expect(idle!).toHaveCSS('box-shadow', /inset/);
      expect(await size()).toEqual(before);
      await idle!.getByRole('button', { name: 'Giảm số vé Vé đơn' }).click();
      await expect(idle!.locator('[data-slot="quantity-stepper-value"]')).toHaveText('0');
      await expect(idle!).toHaveCSS('border-top-color', c.border);
    });

    test('Ô Hạng vé không bán được: Hết vé (giá gạch), Chưa mở bán hai dòng (giá không gạch), Đã đóng bán; viền đứt, không stepper', async ({
      page,
    }) => {
      await openKit(page, 390);
      const figure = item(page, 'ticket-tier-row-unavailable');
      const rows = figure.locator('[data-kit-card] > ul > li');
      await expect(rows).toHaveCount(3);
      for (const row of await rows.all()) {
        await expect(row).toHaveAttribute('data-slot', 'ticket-tier-row-unavailable');
        await expect(row).toHaveCSS('border-top-style', 'dashed');
        await expect(row).toHaveCSS('background-color', TRANSPARENT);
        await expect(row.getByRole('group')).toHaveCount(0);
        const pill = row.locator('[data-slot="ticket-tier-status"]');
        await expect(pill).toHaveCSS('background-color', c.sunken);
        await expect(pill).toHaveCSS('color', c.muted);
      }
      const [soldOut, notStarted, closed] = await rows.all();
      const price = (row: typeof soldOut) => row!.locator('[data-slot="ticket-tier-price"]');

      await expect(soldOut!.locator('[data-slot="ticket-tier-status"]')).toHaveText('Hết vé');
      await expect(price(soldOut)).toHaveCSS('text-decoration-line', 'line-through');

      const pill = notStarted!.locator('[data-slot="ticket-tier-status"]');
      await expect(pill).toHaveText(/^Chưa mở bán · mở .+2030 · 08:00$/);
      const [first, second] = await pill.locator('> span:not(.sr-only)').all();
      await expect(first!).toHaveText('Chưa mở bán');
      expect(await lineCount(first!)).toBe(1);
      expect((await boxOf(second!)).top).toBeGreaterThan((await boxOf(first!)).top);
      await expect(price(notStarted)).toHaveCSS('text-decoration-line', 'none');

      await expect(closed!.locator('[data-slot="ticket-tier-status"]')).toHaveText('Đã đóng bán');
      await expect(price(closed)).toHaveCSS('text-decoration-line', 'none');
    });

    test('Tiến độ check-in: đang tải (2 ô skeleton), lỗi (banner + "Thử lại" không gọi mạng), có số (k/N, thanh, hàng theo Hạng vé)', async ({
      page,
    }) => {
      await mockIdentityApi(page);
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      await openKit(page, 1280);
      const sections = item(page, 'checkin-progress').locator('section[data-slot="checkin-progress"]');
      await expect(sections).toHaveCount(3);
      expect(await sections.evaluateAll((els) => els.map((el) => el.getAttribute('data-source')))).toEqual([
        null,
        null,
        null,
      ]);
      const [loading, failed, ready] = await sections.all();

      const skeleton = loading!.locator('[data-slot="checkin-progress-skeleton"]');
      await expect(skeleton).toHaveAttribute('role', 'status');
      await expect(skeleton.locator('[data-slot="skeleton"]')).toHaveCount(2);
      for (const block of await skeleton.locator('[data-slot="skeleton"]').all()) await expect(block).toBeVisible();

      const banner = failed!.locator('[data-slot="checkin-progress-error"] [data-slot="status-banner"]');
      await expect(banner).toHaveAttribute('data-tone', 'danger');
      await expect(banner).toContainText('Chưa tải được số liệu check-in');
      const retry = banner.getByRole('button', { name: 'Thử lại' });
      const before = requests.length;
      await retry.click();
      await expect(retry).toHaveAttribute('aria-busy', 'true');
      await expect(retry).not.toHaveAttribute('aria-busy', 'true');
      await page.waitForTimeout(300);
      expect(unexpectedCalls(requests.slice(before))).toEqual([]);

      await expect(ready!.locator('[data-slot="stat-card-value"]')).toHaveText('87/170');
      await expect(ready!.locator('[data-slot="checkin-progress-caption"]')).toHaveText('Cập nhật liên tục');
      await expect(ready!.getByRole('progressbar', { name: 'Tổng đã check-in' })).toBeVisible();
      const counts = ready!.locator('[data-slot="checkin-progress-row"] [data-slot="checkin-progress-count"]');
      await expect(counts).toHaveText(['60/110', '27/56', '0/4']);
      await expect(ready!.locator('[data-slot="checkin-progress-row"] [role="progressbar"]')).toHaveCount(3);
    });

    test('Nền Màn quét: mẫu là main thật nền mực ở mọi theme, không cao hết màn; body của kit giữ nền trang; body Màn quét thật vẫn mực', async ({
      page,
    }) => {
      await openKit(page, 390);
      const figure = item(page, 'scanner-screen');
      const screen = figure.locator('[data-kit-inert] [data-slot="scanner-screen"]');
      await expect(screen).toHaveCount(1);
      await expect(screen).toHaveJSProperty('tagName', 'MAIN');
      await expect(screen).toHaveAttribute('data-theme', 'dark');
      await expect(screen).toHaveCSS('background-color', SCANNER_SCREEN);
      await expect(screen).toHaveCSS('color', INK_FOREGROUND);
      await expect(screen).toHaveCSS('min-height', '0px');
      expect(Math.round((await boxOf(screen)).bottom - (await boxOf(screen)).top)).toBeLessThan(900);
      // Một khung quét tĩnh, không phải ba mẫu `scanner-viewport` (`data-kit-scanner`); khung ngắm nằm trọn trong nền.
      await expect(screen.locator('[data-slot="scanner-viewport"]')).toHaveCount(1);
      await expect(figure.locator('[data-kit-scanner]')).toHaveCount(0);
      expect(within(await boxOf(screen.locator('[data-slot="scanner-frame"]')), await boxOf(screen))).toBe(true);
      // Trang kit giữ nền theo theme.
      await expect(page.locator('body')).toHaveCSS('background-color', c.page);

      // Màn quét thật (`(checkin)`): `body` vẫn sơn mực.
      const eventId = '019a3b2c-0712-7abc-8def-0123456789ab';
      await mockIdentityApi(page, { 'GET /identity/me': () => me('2026-10-29T01:02:03.000Z') });
      await page.route('**/v1/me/memberships', (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: 204, headers: corsHeaders(WEB_ORIGIN) })
          : route.fulfill({
              status: 200,
              headers: { ...corsHeaders(WEB_ORIGIN), 'content-type': 'application/json' },
              body: JSON.stringify({ organizations: [], events: [] }),
            }),
      );
      await mockCheckinApi(page, {
        [`GET /checkin/events/${eventId}`]: () => checkinEvent(eventId, 'Giải Pickleball phong trào'),
      });
      await page.goto(`/events/${eventId}`);
      await expect(page.getByRole('button', { name: 'Bật camera' })).toBeVisible();
      await expect(page.locator('[data-slot="scanner-screen"]')).toHaveJSProperty('tagName', 'MAIN');
      await expect(page.locator('body')).toHaveCSS('background-color', SCANNER_SCREEN);
    });

    test('Landing: header và hero trong khung inert; tag đủ 5 màu pastel cao 34; landing-stat khối mực 4 số; landing-cta khối chanh', async ({
      page,
    }) => {
      await openKit(page, 1280);
      // Header: thanh thật, không dính đỉnh, cao 84, nằm trọn trong khung inert.
      const headerFrame = item(page, 'landing-header').locator('[data-kit-inert]');
      await expect(headerFrame).toHaveAttribute('aria-hidden', 'true');
      const bar = headerFrame.locator('[data-slot="landing-header-bar"]');
      await expect(bar).toHaveCSS('position', 'static');
      await expect(bar).toHaveCSS('background-color', c.page);
      expect(Math.round((await bar.locator('header').boundingBox())!.height)).toBe(84);
      expect(within(await boxOf(bar), await boxOf(headerFrame))).toBe(true);

      // Hero: khối mực có `h1#landing-title`, trong khung inert.
      const heroFrame = item(page, 'landing-hero').locator('[data-kit-inert]');
      await expect(heroFrame).toHaveAttribute('aria-hidden', 'true');
      const hero = heroFrame.locator('[data-slot="stage-block"][aria-labelledby="landing-title"]');
      await expect(hero).toHaveAttribute('data-surface', 'ink');
      await expect(hero).toHaveCSS('background-color', c.ink);
      await expect(hero.locator('h1#landing-title')).toHaveText('Bán vé sự kiện, tiền về thẳng tài khoản của bạn');
      expect(within(await boxOf(hero), await boxOf(heroFrame))).toBe(true);

      // `tag`: năm `li` pill, nền pastel lime → pink → sky → peach → lilac, chữ `text`, cao 34.
      const tags = item(page, 'tag').locator('ul > li');
      await expect(tags).toHaveCount(5);
      const looks = await tags.evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            background: s.backgroundColor,
            color: s.color,
            height: Math.round(r.height),
            pill: parseFloat(s.borderTopLeftRadius) >= r.height / 2,
            hidden: el.getAttribute('aria-hidden'),
          };
        }),
      );
      expect(looks.map((look) => look.background)).toEqual(c.pastel);
      for (const look of looks) expect(look).toEqual({ ...look, color: c.text, height: 34, pill: true, hidden: null });

      // `landing-stat`: một khối mực, 4 cột, số chanh.
      const stats = item(page, 'landing-stat').locator('[data-slot="stage-block"]');
      await expect(stats).toHaveCount(1);
      await expect(stats).toHaveCSS('background-color', c.ink);
      const values = stats.locator('[data-slot="landing-stat"] > span:first-child');
      await expect(values).toHaveText(['0', '0', '1', '4']);
      for (const value of await values.all()) await expect(value).toHaveCSS('color', c.inkAccent);

      // `landing-cta`: khối chanh, tiêu đề, nút `button-ink` cao 60; không trong khung inert.
      const cta = item(page, 'landing-cta').locator('section[aria-labelledby="final-cta-title"]');
      await expect(cta).toHaveAttribute('data-surface', 'brand');
      await expect(cta).toHaveCSS('background-color', c.brand);
      await expect(cta.getByRole('heading', { level: 2 })).toHaveText('Sẵn sàng mở bán Sự kiện tiếp theo?');
      const link = cta.getByRole('link', { name: 'Bắt đầu bán vé' });
      expect(Math.round((await link.boundingBox())!.height)).toBe(60);
      await expect(link).toHaveCSS('background-color', c.buttonInk.bg);
      await expect(link).toHaveCSS('color', c.buttonInk.fg);
      for (const key of ['tag', 'landing-stat', 'landing-cta']) {
        await expect(item(page, key).locator('[data-kit-inert]'), key).toHaveCount(0);
      }

      // Dưới `md` lề âm của thanh và hero có tác dụng: vẫn nằm trọn trong khung (lệch thì `overflow-hidden` che mất).
      await page.setViewportSize({ width: 390, height: 900 });
      expect(within(await boxOf(bar), await boxOf(headerFrame))).toBe(true);
      expect(within(await boxOf(hero), await boxOf(heroFrame))).toBe(true);
    });

    test('Hẹp (320px): chín mục mới nằm trong bề rộng màn, trang không cuộn ngang', async ({ page }) => {
      await openKit(page, 320);
      for (const key of PART_B_ITEMS) {
        const box = await boxOf(item(page, key));
        expect(Math.round(box.left), key).toBeGreaterThanOrEqual(0);
        expect(Math.round(box.right), key).toBeLessThanOrEqual(320);
      }
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(Math.round(scroll)).toBe(Math.round(client));
    });
  });
}
