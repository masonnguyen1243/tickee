import type { Locator, Page } from '@playwright/test';

import { backdrop, computed, cssColor, css, hex, PAINT_PROPS, ratio, systemColor } from './contrast';
import { expect, test } from './fixtures';

// Bản build có thể viết thường mã hex; so sánh không phân biệt hoa thường.
const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toUpperCase(), name);

test.describe('theme sáng (prefers-color-scheme: light)', () => {
  test.use({ colorScheme: 'light' });

  test('biến màu đúng DESIGN.md', async ({ page }) => {
    await page.goto('/ui-kit');
    expect(await cssVar(page, '--background')).toBe('#F5F5F0');
    expect(await cssVar(page, '--foreground')).toBe('#111209');
    expect(await cssVar(page, '--primary')).toBe('#C6F135');
    expect(await cssVar(page, '--ring')).toBe('#4A6600');
    expect(await cssVar(page, '--brand-text')).toBe('#4A6600');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(245, 245, 240)');
    // button-primary-on-light mang button-ink: nền mực, chữ chanh.
    await expect(page.getByTestId('kit-button-primary-on-light')).toHaveCSS('background-color', 'rgb(17, 18, 9)');
    await expect(page.getByTestId('kit-button-primary-on-light')).toHaveCSS('color', 'rgb(198, 241, 53)');
  });

  test('chữ trong ô nhập (components/ui/input) dùng --foreground', async ({ page }) => {
    await page.goto('/dang-nhap');
    await expect(page.getByLabel('SĐT, email hoặc tên đăng nhập')).toHaveCSS('color', 'rgb(17, 18, 9)');
  });
});

test.describe('theme tối (prefers-color-scheme: dark)', () => {
  test.use({ colorScheme: 'dark' });

  test('biến màu đúng DESIGN.md', async ({ page }) => {
    await page.goto('/ui-kit');
    expect(await cssVar(page, '--background')).toBe('#0B0C08');
    expect(await cssVar(page, '--foreground')).toBe('#F3F5EA');
    expect(await cssVar(page, '--primary')).toBe('#D2FF3F');
    expect(await cssVar(page, '--ring')).toBe('#D2FF3F');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 12, 8)');
    // Dark mode: button-primary-on-light mang button-ink bản tối (nền sáng text-dark, chữ page-dark).
    await expect(page.getByTestId('kit-button-primary-on-light')).toHaveCSS('background-color', 'rgb(243, 245, 234)');
    await expect(page.getByTestId('kit-button-primary-on-light')).toHaveCSS('color', 'rgb(11, 12, 8)');
  });

  // `text-input` từng sinh thêm `color: var(--input)` (trùng nền `bg-muted`) và đè `text-foreground`: chữ vô hình.
  test('chữ trong ô nhập (components/ui/input) dùng --foreground', async ({ page }) => {
    await page.goto('/dang-nhap');
    await expect(page.getByLabel('SĐT, email hoặc tên đăng nhập')).toHaveCSS('color', 'rgb(243, 245, 234)');
  });
});

test('lang="vi" và font Be Vietnam Pro', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  const fontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(fontFamily).toMatch(/Be[ _]Vietnam[ _]Pro/);
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => /Be[ _]Vietnam[ _]Pro/.test(f.family) && f.status === 'loaded');
  });
  expect(loaded).toBe(true);
});

test('ô nhập 16px', async ({ page }) => {
  await page.goto('/ui-kit');
  await expect(page.getByLabel('Email')).toHaveCSS('font-size', '16px');
});

test('focus ring chỉ hiện khi focus bằng bàn phím', async ({ page }) => {
  await page.goto('/ui-kit');
  const button = page.getByTestId('kit-button-primary-on-light');

  // Bấm chuột: không có vòng focus (Safari vốn không focus nút khi bấm; Chromium focus nhưng không :focus-visible).
  await button.click();
  await expect(button).toHaveCSS('outline-style', 'none');

  // Bàn phím: vòng 3px màu --ring, cách 3px (Story 12.2). WebKit trên macOS chỉ Tab qua nút khi giữ Option (Alt).
  const previous = page.getByTestId('kit-button-primary');
  await previous.focus();
  await page.keyboard.press('Tab');
  if (!(await button.evaluate((el) => el === document.activeElement))) {
    await previous.focus();
    await page.keyboard.press('Alt+Tab');
  }
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS('outline-style', 'solid');
  await expect(button).toHaveCSS('outline-width', '3px');
  await expect(button).toHaveCSS('outline-offset', '3px');
  await expect(button).toHaveCSS('outline-color', 'rgb(74, 102, 0)');
});

for (const path of ['/', '/ui-kit']) {
  test(`320px không cuộn ngang: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 667 });
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.1 (nền "Mực & Chanh"): test ghim AC, thêm theo Quyết định sau review 16/12/2026. Giá trị đọc từ trình duyệt,
// đối chiếu frontmatter DESIGN.md (`typography.h2`, `display`, `display-sm`, `wordmark`; `colors.border`, `ink-accent`).
// ---------------------------------------------------------------------------------------------------------------

/** Font Bricolage Grotesque đã tải (next/font có thể đổi tên họ, nên so bằng regex). */
const bricolageLoaded = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => /Bricolage/.test(f.family) && f.status === 'loaded');
  });

/** Các lớp `box-shadow` có màu: bỏ các lớp trong suốt rỗng Tailwind luôn chèn (inset, ring, ring-offset). */
const paintedShadows = (locator: Locator) =>
  locator.evaluate((el) =>
    getComputedStyle(el)
      .boxShadow.split(/,(?![^(]*\))/)
      .map((layer) => layer.trim())
      .filter((layer) => !layer.startsWith('rgba(0, 0, 0, 0)')),
  );

/** Icon và chữ "tickee" của Wordmark. */
const wordmarkParts = (wordmark: Locator) => ({
  icon: wordmark.locator('[data-slot="logo-mark"]'),
  text: wordmark.getByText('tickee', { exact: true }),
});

/** Wordmark trong link header (trang còn header; luồng mua vé không có header từ 29/12/2026); tên truy cập "Tickee — Trang chủ" giữ nguyên. */
const headerWordmark = (page: Page) =>
  wordmarkParts(page.getByRole('link', { name: 'Tickee — Trang chủ' }).locator('[data-slot="wordmark"]'));

// AC chữ: `text-h2` là Bricolage 28/34 (Story 12.1 kiểm alias `text-headline`; alias xóa ở Story 12.14-a, h1 của /ui-kit
// đổi sang `text-h2` cùng giá trị); `text-display` 44px dưới 768px, 64px từ 768px.
test('Story 12.1: text-h2 Bricolage 28/34; text-display 44px dưới 768px, 64px từ 768px', async ({ page }) => {
  await page.goto('/ui-kit');
  const headline = page.getByRole('heading', { level: 1, name: 'Bộ giao diện' });
  await expect(headline).toHaveClass(/\btext-h2\b/);
  await expect(headline).toHaveCSS('font-family', /Bricolage/);
  await expect(headline).toHaveCSS('font-size', '28px');
  await expect(headline).toHaveCSS('line-height', '34px');

  const display = page.getByText('Tiêu đề lớn', { exact: true });
  await expect(display).toHaveClass(/\btext-display\b/);
  await expect(display).toHaveCSS('font-family', /Bricolage/);
  await expect(display).toHaveCSS('font-size', '44px');
  // Story 12.14-c, Quyết định 3: line-height `display-sm` 44/48 (trước 44/44), `display` 64/68 (trước 64/66).
  await expect(display).toHaveCSS('line-height', '48px');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(display).toHaveCSS('font-size', '64px');
  await expect(display).toHaveCSS('line-height', '68px');

  expect(await bricolageLoaded(page)).toBe(true);
});

// AC thứ tự lớp, nửa "toast nằm trên Sheet/Dialog" (Sheet và Dialog cùng `z-50`, toast `60`). Nửa "lớp phủ quét nằm
// trên toast" ở `checkin-scan.spec.ts`.
test('Story 12.1: toast nằm trên Sheet đang mở', async ({ page }) => {
  await page.goto('/ui-kit');
  await page.getByTestId('kit-sheet-trigger').click();
  await expect(page.locator('[data-slot="sheet-content"]')).toBeVisible();
  // Sheet modal ẩn phần còn lại khỏi cây a11y và chặn con trỏ, nên phát thẳng sự kiện click vào nút hiện toast.
  await page.locator('button', { hasText: 'Hiện thông báo' }).dispatchEvent('click');
  await expect(page.locator('[data-sonner-toast]')).toBeVisible();

  // Tại tâm toast: bỏ toast ra thì chạm Sheet; tính cả toast thì chạm toast. Sheet modal đặt `pointer-events: none` cho
  // body (toast thừa hưởng) nên hit-test bỏ qua toast; bật lại trên toaster chỉ để `elementFromPoint` thấy toast.
  const layersAtToast = () =>
    page.evaluate(() => {
      const toast = document.querySelector('[data-sonner-toast]')!;
      const toaster = toast.closest<HTMLElement>('[data-sonner-toaster]')!;
      const rect = toast.getBoundingClientRect();
      const [x, y] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
      const under = document.elementFromPoint(x, y);
      toaster.style.pointerEvents = 'auto';
      const top = document.elementFromPoint(x, y);
      toaster.style.pointerEvents = '';
      return {
        sheetUnderToast: under?.closest('[data-slot="sheet-content"], [data-slot="sheet-overlay"]') != null,
        toastOnTop: top?.closest('[data-sonner-toast]') != null,
      };
    });
  await expect.poll(layersAtToast).toEqual({ sheetUnderToast: true, toastOnTop: true });
});

test.describe('Story 12.1 sáng', () => {
  test.use({ colorScheme: 'light' });

  // AC Wordmark: header công khai ở sáng, icon chanh `ink-accent` `#C6F135` (Mason chốt 21/12/2026), chữ mực `#111209`,
  // chữ Bricolage 24/800, icon 30px.
  test('Wordmark ở header: icon chanh, chữ mực, icon 30px, chữ Bricolage 24/800', async ({ page }) => {
    await page.goto('/dang-nhap');
    const { icon, text } = headerWordmark(page);
    await expect(icon).toHaveCSS('color', 'rgb(198, 241, 53)');
    await expect(icon).toHaveCSS('width', '30px');
    await expect(icon).toHaveCSS('height', '30px');
    await expect(text).toHaveCSS('color', 'rgb(17, 18, 9)');
    await expect(text).toHaveCSS('font-family', /Bricolage/);
    await expect(text).toHaveCSS('font-size', '24px');
    await expect(text).toHaveCSS('font-weight', '800');
    expect(await bricolageLoaded(page)).toBe(true);
  });

  // AC Wordmark: `tone="stage"` có icon chanh `ink-accent` và chữ `ink-foreground`, cả ở sáng.
  test('Wordmark tone="stage": icon chanh, chữ ink-foreground', async ({ page }) => {
    await page.goto('/ui-kit');
    const { icon, text } = wordmarkParts(
      page.getByRole('region', { name: 'Khối mực' }).locator('[data-slot="stage-block"] [data-slot="wordmark"]'),
    );
    await expect(icon).toHaveCSS('color', 'rgb(198, 241, 53)');
    await expect(text).toHaveCSS('color', 'rgb(243, 245, 234)');
  });

  // AC `shadow-card`: hairline 1px `--border` (`#DCDDD2`), không bóng mờ.
  test('shadow-card là hairline 1px --border', async ({ page }) => {
    await page.goto('/ui-kit');
    const card = page.getByRole('region', { name: 'Trạng thái trống' }).locator('.shadow-card').first();
    expect(await paintedShadows(card)).toEqual(['rgb(220, 221, 210) 0px 0px 0px 1px']);
  });
});

test.describe('Story 12.1 tối', () => {
  test.use({ colorScheme: 'dark' });

  // AC Wordmark: ở tối, icon chanh `ink-accent-dark` và chữ `ink-foreground`.
  test('Wordmark ở header: icon chanh, chữ ink-foreground', async ({ page }) => {
    await page.goto('/dang-nhap');
    const { icon, text } = headerWordmark(page);
    await expect(icon).toHaveCSS('color', 'rgb(210, 255, 63)');
    await expect(text).toHaveCSS('color', 'rgb(243, 245, 234)');
  });

  // AC `shadow-card`: hairline 1px `--border` bản tối (`#2B2E22`), không bóng mờ.
  test('shadow-card là hairline 1px --border', async ({ page }) => {
    await page.goto('/ui-kit');
    const card = page.getByRole('region', { name: 'Trạng thái trống' }).locator('.shadow-card').first();
    expect(await paintedShadows(card)).toEqual(['rgb(43, 46, 34) 0px 0px 0px 1px']);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.2 (bề mặt mực, vòng focus, nút): giá trị đọc từ trình duyệt, đối chiếu AC 12.2 và DESIGN.md (`colors`
// `ink-*`, `focus-on-ink`, `border`, `text`; `spacing.control-height*`, `icon-button`; `typography.button*`).
// ---------------------------------------------------------------------------------------------------------------

/** Biến CSS tính tại một phần tử (khối `data-surface` đặt lại biến cho cây con), viết hoa để so hex. */
const varAt = (locator: Locator, name: string) =>
  locator.evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim().toUpperCase(), name);

/**
 * Focus `target` bằng bàn phím: lùi một bước rồi tiến lại, để trình duyệt coi là `:focus-visible`. WebKit chỉ Tab qua
 * nút và link khi giữ Option (Alt).
 */
async function focusByKeyboard(page: Page, target: Locator, browserName: string) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await target.focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  await expect(target).toBeFocused();
}

/** Bo góc đủ làm pill: bán kính ≥ nửa chiều cao. */
const isPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);

test.describe('Story 12.2 sáng', () => {
  test.use({ colorScheme: 'light' });

  // AC khối mực: `stage-block` luôn mang `data-surface="ink"`; biến trong khối là bản mực, không phải của `:root`.
  test('khối mực đặt lại biến: chữ, chữ phụ, viền, chữ thương hiệu, vòng focus, nền hover', async ({ page }) => {
    await page.goto('/ui-kit');
    const ink = page.getByRole('region', { name: 'Khối mực' }).locator('[data-slot="stage-block"]');
    await expect(ink).toHaveAttribute('data-surface', 'ink');
    expect(await varAt(ink, '--foreground')).toBe('#F3F5EA');
    expect(await varAt(ink, '--muted-foreground')).toBe('#A6AA97');
    expect(await varAt(ink, '--border')).toBe('#2B2E22');
    expect(await varAt(ink, '--brand-text')).toBe('#C6F135');
    expect(await varAt(ink, '--ring')).toBe('#C6F135');
    expect(await varAt(ink, '--accent')).toBe('#2B2E22');
    expect(await varAt(ink, '--accent-foreground')).toBe('#F3F5EA');
    // Story 12.3: bo `rounded.2xl`; sáng không viền.
    await expect(ink).toHaveCSS('border-top-left-radius', '28px');
    await expect(ink).toHaveCSS('border-top-width', '0px');
    // Ngoài khối giữ biến của nền sáng.
    expect(await cssVar(page, '--muted-foreground')).toBe('#5C5E52');
    expect(await cssVar(page, '--ring')).toBe('#4A6600');
  });

  test('vòng focus trong khối mực là focus-on-ink #C6F135, 3px cách 3px', async ({ page, browserName }) => {
    await page.goto('/ui-kit');
    const button = page.getByTestId('kit-button-primary');
    await focusByKeyboard(page, button, browserName);
    await expect(button).toHaveCSS('outline-style', 'solid');
    await expect(button).toHaveCSS('outline-width', '3px');
    await expect(button).toHaveCSS('outline-offset', '3px');
    await expect(button).toHaveCSS('outline-color', 'rgb(198, 241, 53)');
  });

  test('tooltip là khối mực: data-surface="ink", hairline ink-border', async ({ page }) => {
    await page.goto('/ui-kit');
    await page.getByTestId('kit-tooltip-trigger').hover();
    const tooltip = page.locator('[data-slot="tooltip-content"]');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveAttribute('data-surface', 'ink');
    expect(await paintedShadows(tooltip)).toEqual(['rgb(43, 46, 34) 0px 0px 0px 1px']);
    // Story 12.3: chữ `caption`.
    await expect(tooltip).toHaveCSS('font-size', '12px');
  });

  // AC nút: pill; cao 48 / 40 / 56 / 40 theo cỡ; chữ `button` 15/600, `sm` 14/600 và giữ màu chữ của variant.
  test('nút: cỡ default 48, sm 40, lg 56, icon 40×40; pill; chữ 15/600 (sm 14/600)', async ({ page }) => {
    await page.goto('/ui-kit');
    const byDefault = page.getByTestId('kit-button-primary-on-light');
    const sm = page.getByRole('button', { name: 'Đặt lại' });
    const lg = page.getByTestId('kit-button-outline-lg');
    const icon = page.getByTestId('kit-tooltip-trigger');
    for (const [button, height] of [
      [byDefault, '48px'],
      [sm, '40px'],
      [lg, '56px'],
      [icon, '40px'],
    ] as const) {
      await expect(button).toHaveCSS('height', height);
      expect(await isPill(button)).toBe(true);
    }
    await expect(icon).toHaveCSS('width', '40px');

    await expect(byDefault).toHaveCSS('font-size', '15px');
    await expect(byDefault).toHaveCSS('font-weight', '600');
    await expect(sm).toHaveCSS('font-size', '14px');
    await expect(sm).toHaveCSS('font-weight', '600');
    // `cn()` giữ cả cỡ chữ `text-button-sm` lẫn màu chữ của variant (ghost: `text-foreground`).
    await expect(sm).toHaveClass(/\btext-button-sm\b/);
    await expect(sm).toHaveClass(/(^|\s)text-foreground(\s|$)/);
    await expect(sm).toHaveCSS('color', 'rgb(17, 18, 9)');
  });

  // `link` cỡ `sm` cao theo dòng chữ (compound `h-auto px-0` thắng `h-10` của `sm`), không phải 40.
  test('link cỡ sm: cao bằng dòng chữ, không đệm ngang, gạch dưới', async ({ page }) => {
    await page.goto('/ui-kit');
    const link = page.getByRole('button', { name: 'Xem chi tiết' });
    await expect(link).toHaveClass(/(^|\s)h-auto(\s|$)/);
    const box = await link.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
    }));
    expect(box.height).toBeCloseTo(box.lineHeight, 0);
    expect(box.height).toBeLessThan(40);
    await expect(link).toHaveCSS('padding-left', '0px');
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
  });

  test('secondary: viền 1px border, không bóng; disabled opacity .4; outline trên nền sáng viền và chữ mực', async ({
    page,
  }) => {
    await page.goto('/ui-kit');
    const secondary = page.getByRole('button', { name: 'Tải ảnh QR' });
    await expect(secondary).toHaveCSS('border-top-style', 'solid');
    await expect(secondary).toHaveCSS('border-top-width', '1px');
    await expect(secondary).toHaveCSS('border-top-color', 'rgb(220, 221, 210)');
    await expect(secondary).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(secondary).toHaveCSS('box-shadow', 'none');
    await expect(secondary).not.toHaveClass(/\bshadow-card\b/);
    // Hover nền `--hover` (Tailwind bọc `hover:` trong `@media (hover: hover)`, máy test giả lập cảm ứng nên chỉ kiểm lớp).
    await expect(secondary).toHaveClass(/(^|\s)hover:bg-hover(\s|$)/);

    await expect(page.getByRole('button', { name: 'Chưa thể tiếp tục' })).toHaveCSS('opacity', '0.4');

    const outline = page.getByTestId('kit-button-outline-lg');
    await expect(outline).toHaveCSS('border-top-style', 'solid');
    // Viền khai 1.5px; Chromium làm tròn xuống số px nguyên khi tính (ra 1px), WebKit giữ 1.5px.
    await expect(outline).toHaveClass(/(^|\s)border-\[1\.5px\](\s|$)/);
    const outlineWidth = await outline.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
    expect(outlineWidth).toBeGreaterThanOrEqual(1);
    expect(outlineWidth).toBeLessThanOrEqual(1.5);
    await expect(outline).toHaveCSS('border-top-color', 'rgb(17, 18, 9)');
    await expect(outline).toHaveCSS('color', 'rgb(17, 18, 9)');
    await expect(outline).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });
});

test.describe('Story 12.2 tối', () => {
  test.use({ colorScheme: 'dark' });

  test('vòng focus trong khối mực là focus-on-ink-dark #D2FF3F', async ({ page, browserName }) => {
    await page.goto('/ui-kit');
    const ink = page.getByRole('region', { name: 'Khối mực' }).locator('[data-slot="stage-block"]');
    expect(await varAt(ink, '--ring')).toBe('#D2FF3F');
    expect(await varAt(ink, '--muted-foreground')).toBe('#A6AA97');
    // Story 12.3: tối thêm viền 1px `ink-border`, bo `rounded.2xl`.
    await expect(ink).toHaveCSS('border-top-left-radius', '28px');
    await expect(ink).toHaveCSS('border-top-width', '1px');
    await expect(ink).toHaveCSS('border-top-color', 'rgb(43, 46, 34)');
    const button = page.getByTestId('kit-button-primary');
    await focusByKeyboard(page, button, browserName);
    await expect(button).toHaveCSS('outline-color', 'rgb(210, 255, 63)');
  });
});

// AC chuyển động: hover/nhấn 150ms `ease-out`; giảm chuyển động thì không transition và không scale khi nhấn.
test.describe('Story 12.2 nút: chuyển động', () => {
  test('không reduce: transition 150ms ease-out, nhấn scale(.98)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/ui-kit');
    const button = page.getByTestId('kit-button-primary-on-light');
    await expect(button).toHaveCSS('transition-duration', '0.15s');
    // `ease-out` của Tailwind (`--ease-out`).
    await expect(button).toHaveCSS('transition-timing-function', 'cubic-bezier(0, 0, 0.2, 1)');
    await button.hover();
    await page.mouse.down();
    await expect.poll(() => button.evaluate((el) => getComputedStyle(el).scale)).toBe('0.98');
    await page.mouse.up();
  });

  // Quyết định 6: nút filled vẫn có phản hồi khi nhấn (sẫm 8%, tức thì) cho máy cảm ứng không có hover.
  test('reduce: không transition, nhấn không scale; nút filled sẫm 8% lúc nhấn', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/ui-kit');
    const button = page.getByTestId('kit-button-primary-on-light');
    await expect(button).toHaveCSS('transition-property', 'none');
    await button.hover();
    await page.mouse.down();
    await expect(button).toHaveCSS('filter', 'brightness(0.92)');
    expect(await button.evaluate((el) => getComputedStyle(el).scale)).toBe('none');
    await page.mouse.up();
  });
});

// Ba khối còn lại của biến phạm vi (`brand`, `ink-brand`, `scan-stop`): gắn phần tử mang thuộc tính vào /ui-kit rồi đọc
// biến tính tại đó. `ink-brand` ở sáng là bản mực; ở tối thành bản chanh (chữ và vòng `on-brand`), nền hover giữ của mực.
const SURFACE_VARS = ['--foreground', '--muted-foreground', '--border', '--brand-text', '--ring', '--accent'] as const;

async function scopedVars(page: Page, surface: string) {
  return page.evaluate(
    ({ surface, names }) => {
      const el = document.createElement('div');
      el.setAttribute('data-surface', surface);
      document.body.append(el);
      const style = getComputedStyle(el);
      const out = Object.fromEntries(names.map((n) => [n, style.getPropertyValue(n).trim().toUpperCase()]));
      el.remove();
      return out;
    },
    { surface, names: [...SURFACE_VARS] },
  );
}

const INK = { '--foreground': '#F3F5EA', '--muted-foreground': '#A6AA97', '--border': '#2B2E22', '--accent': '#2B2E22' };
const ON_BRAND = { '--foreground': '#111209', '--muted-foreground': '#111209', '--border': '#111209', '--brand-text': '#111209' };

for (const [scheme, inkAccent, accent] of [
  ['light', '#C6F135', '#EAEAE2'],
  ['dark', '#D2FF3F', '#2B2E22'],
] as const) {
  test(`Story 12.2 (${scheme}): khối brand, ink-brand, scan-stop đặt lại đúng biến`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/ui-kit');

    // `brand`: chữ, chữ phụ, viền, chữ thương hiệu là `on-brand`; vòng `focus-on-brand`; nền hover không đổi.
    expect(await scopedVars(page, 'brand')).toEqual({ ...ON_BRAND, '--ring': '#111209', '--accent': accent });

    const inkBrand = await scopedVars(page, 'ink-brand');
    if (scheme === 'light') {
      expect(inkBrand).toEqual({ ...INK, '--brand-text': inkAccent, '--ring': inkAccent });
    } else {
      expect(inkBrand).toEqual({ ...ON_BRAND, '--ring': '#111209', '--accent': INK['--accent'] });
    }

    // `scan-stop`: chỉ đổi vòng sang `focus-on-ink`.
    const scanStop = await scopedVars(page, 'scan-stop');
    expect(scanStop['--ring']).toBe(inkAccent);
    expect(scanStop['--foreground']).toBe(await cssVar(page, '--foreground'));
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.3 (ô nhập và thành phần dùng chung): mỗi dòng I/O Matrix của spec 12.3, đọc computed style trên /ui-kit ở
// sáng và tối. Giá trị đối chiếu frontmatter DESIGN.md (`colors.surface`, `input-border`, `sunken`, `danger`, `ink`,
// `ink-accent`; `rounded.sm`, `rounded.lg`, `rounded.2xl`; `typography.caption`, `caption-strong`, `h3`). Tab gạch chân ở
// `event-members.spec.ts`, `offline-banner` ở `checkin-scan.spec.ts`.
// ---------------------------------------------------------------------------------------------------------------

const C123 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    inputBorder: 'rgb(137, 140, 125)',
    sunken: 'rgb(234, 234, 226)',
    danger: 'rgb(194, 31, 58)',
    text: 'rgb(17, 18, 9)',
    border: 'rgb(220, 221, 210)',
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    checkedBg: 'rgb(17, 18, 9)',
    checkedMark: 'rgb(198, 241, 53)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    inputBorder: 'rgb(106, 110, 96)',
    sunken: 'rgb(7, 8, 5)',
    danger: 'rgb(255, 107, 129)',
    text: 'rgb(243, 245, 234)',
    border: 'rgb(43, 46, 34)',
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    checkedBg: 'rgb(210, 255, 63)',
    checkedMark: 'rgb(17, 18, 9)',
  },
} as const;

/** Độ dày viền khai 1.5px: Chromium làm tròn xuống px nguyên khi tính (1px), WebKit giữ 1.5px. */
const borderWidth = (locator: Locator) => locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));

for (const scheme of ['light', 'dark'] as const) {
  const c = C123[scheme];

  test.describe(`Story 12.3 ${scheme === 'light' ? 'sáng' : 'tối'}`, () => {
    test.use({ colorScheme: scheme });

    test('ô nhập thường: nền surface, viền 1px input-border, bo 12, cao 48, chữ 16 (Input, Textarea, Combobox)', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      const input = page.locator('#kit-email');
      const textarea = page.locator('#kit-reason');
      const combobox = page.locator('#kit-combobox');
      for (const field of [input, textarea, combobox]) {
        await expect(field).toHaveCSS('background-color', c.surface);
        await expect(field).toHaveCSS('border-top-style', 'solid');
        await expect(field).toHaveCSS('border-top-width', '1px');
        await expect(field).toHaveCSS('border-top-color', c.inputBorder);
        await expect(field).toHaveCSS('border-top-left-radius', '12px');
        await expect(field).toHaveCSS('font-size', '16px');
      }
      await expect(input).toHaveCSS('height', '48px');
      await expect(combobox).toHaveCSS('height', '48px');
      await expect(input).toHaveCSS('padding-left', '14px');
      await expect(textarea).toHaveCSS('padding-top', '11px');
      await expect(textarea).toHaveCSS('padding-left', '14px');
    });

    test('ô lỗi: viền danger; dòng lỗi 12px có OctagonAlert, role="alert", aria-describedby giữ', async ({ page }) => {
      await page.goto('/ui-kit');
      const field = page.locator('#kit-code');
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveCSS('border-top-color', c.danger);
      await expect(field).toHaveAttribute('aria-describedby', 'kit-code-error');
      const error = page.locator('#kit-code-error');
      await expect(error).toHaveAttribute('role', 'alert');
      await expect(error).toHaveCSS('font-size', '12px');
      await expect(error).toHaveCSS('color', c.danger);
      await expect(error.locator('svg.lucide-octagon-alert')).toBeVisible();
    });

    test('ô tắt: nền sunken, không opacity (Input, Textarea)', async ({ page }) => {
      await page.goto('/ui-kit');
      for (const field of [page.locator('#kit-username'), page.locator('#kit-reason-disabled')]) {
        await expect(field).toBeDisabled();
        await expect(field).toHaveCSS('background-color', c.sunken);
        await expect(field).toHaveCSS('opacity', '1');
      }
    });

    test('radio-filter: vòng 20px viền 1.5px input-border; chọn: viền 2px + chấm màu text', async ({ page }) => {
      await page.goto('/ui-kit');
      const group = page.locator('fieldset[data-slot="kit-radio-filter"]');
      const off = group.getByRole('radio', { name: 'Tất cả' });
      const on = group.getByRole('radio', { name: 'Chờ xử lý' });
      await expect(on).toBeChecked();
      for (const radio of [off, on]) {
        await expect(radio).toHaveCSS('width', '20px');
        await expect(radio).toHaveCSS('height', '20px');
        expect(await isPill(radio)).toBe(true);
      }
      await expect(off).toHaveCSS('appearance', 'none');
      await expect(off).toHaveCSS('border-top-color', c.inputBorder);
      await expect(off).toHaveCSS('background-color', c.surface);
      await expect(off).toHaveCSS('background-image', 'none');
      const offWidth = await borderWidth(off);
      expect(offWidth).toBeGreaterThanOrEqual(1);
      expect(offWidth).toBeLessThanOrEqual(1.5);

      await expect(on).toHaveCSS('border-top-width', '2px');
      await expect(on).toHaveCSS('border-top-color', c.text);
      await expect(on).toHaveCSS('background-image', /radial-gradient/);
      // Chấm màu `text` (không phải `primary` hay `surface`).
      expect(await on.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(c.text);

      // Đổi chọn bằng chuột: chấm theo lựa chọn mới.
      await off.check();
      await expect(off).toHaveCSS('border-top-width', '2px');
      await expect(on).toHaveCSS('background-image', 'none');
    });

    test('radio tắt: Khóa (viền border, nền sunken) và xem trước Form mua (viền input-border, nền sunken); nhãn text, không mờ', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      const lock = page.locator('fieldset[data-slot="lock-target"]');
      const locked = lock.getByRole('radio', { name: 'BTC đang bị khóa' });
      await expect(locked).toBeDisabled();
      await expect(locked).toHaveCSS('border-top-color', c.border);
      await expect(locked).toHaveCSS('background-color', c.sunken);
      await expect(lock.locator('label', { hasText: 'BTC đang bị khóa' })).toHaveCSS('color', c.text);

      const preview = page.locator('fieldset[data-slot="purchase-form-field"]');
      const option = preview.getByRole('radio', { name: 'Mới chơi' });
      await expect(option).toBeDisabled();
      await expect(option).toHaveCSS('border-top-color', c.inputBorder);
      await expect(option).toHaveCSS('background-color', c.sunken);
      await expect(option).toHaveCSS('opacity', '1');
      const label = preview.locator('label', { hasText: 'Mới chơi' });
      await expect(label).toHaveCSS('color', c.text);
      await expect(label).toHaveCSS('opacity', '1');
    });

    test('checkbox: 20px bo 8, viền input-border nền surface; chọn: nền ink dấu chanh (tối: nền chanh dấu mực)', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      const off = page.getByTestId('kit-checkbox');
      const on = page.getByTestId('kit-checkbox-checked');
      await expect(off).toHaveAttribute('data-state', 'unchecked');
      await expect(off).toHaveCSS('width', '20px');
      await expect(off).toHaveCSS('border-top-left-radius', '8px');
      await expect(off).toHaveCSS('border-top-color', c.inputBorder);
      await expect(off).toHaveCSS('background-color', c.surface);
      await expect(on).toHaveAttribute('data-state', 'checked');
      await expect(on).toHaveCSS('background-color', c.checkedBg);
      await expect(on).toHaveCSS('color', c.checkedMark);
    });

    test('toast: khối mực (nền ink, chữ sáng, viền ink-border, bo 20), icon lỗi #FF6B81, nút hành động chanh', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      await page.getByTestId('kit-toast-error').click();
      const toast = page.locator('[data-sonner-toast][data-type="error"]');
      await expect(toast).toContainText('Chưa lưu được thay đổi');
      // Con trỏ trên toast: Sonner dừng hẹn giờ tự đóng.
      await toast.hover();
      await expect(toast).toHaveCSS('background-color', c.ink);
      await expect(toast).toHaveCSS('color', 'rgb(243, 245, 234)');
      await expect(toast).toHaveCSS('border-top-color', 'rgb(43, 46, 34)');
      await expect(toast).toHaveCSS('border-top-left-radius', '20px');
      await expect(toast).toHaveCSS('box-shadow', 'none');
      await expect(toast.locator('[data-icon]')).toHaveCSS('color', 'rgb(255, 107, 129)');
      await expect(toast.locator('[data-description]')).toHaveCSS('color', 'rgb(166, 170, 151)');
      const action = toast.getByRole('button', { name: 'Thử lại' });
      await expect(action).toHaveCSS('color', c.inkAccent);
      await expect(action).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    });

    test('badge mọi tone: cao ≥ 24, pill, chữ 12/600, chấm 6px currentColor aria-hidden trước chữ', async ({ page }) => {
      await page.goto('/ui-kit');
      const badges = page.getByRole('region', { name: 'Huy hiệu trạng thái' }).locator('[data-slot="status-badge"]');
      await expect(badges).toHaveCount(4);
      for (const badge of await badges.all()) {
        expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(24);
        expect(await isPill(badge)).toBe(true);
        await expect(badge).toHaveCSS('font-size', '12px');
        await expect(badge).toHaveCSS('font-weight', '600');
        const dot = badge.locator('> [data-slot="status-badge-dot"]:first-child');
        await expect(dot).toHaveAttribute('aria-hidden', 'true');
        await expect(dot).toHaveCSS('width', '6px');
        await expect(dot).toHaveCSS('height', '6px');
        const color = await badge.evaluate((el) => getComputedStyle(el).color);
        await expect(dot).toHaveCSS('background-color', color);
      }
    });

    test('duotone-image: có ảnh thì xám hóa + multiply trên chanh, hai lớp phủ; không ảnh thì gradient + halftone, cùng khung', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      const withImage = page.getByTestId('kit-duotone');
      const fallback = page.getByTestId('kit-duotone-fallback');
      await expect(withImage).toHaveCSS('background-color', 'rgb(198, 241, 53)');
      const img = withImage.locator('img');
      await expect(img).toHaveCSS('filter', /grayscale\(1\)/);
      await expect(img).toHaveCSS('mix-blend-mode', 'multiply');
      const pseudo = (locator: Locator, which: '::before' | '::after') =>
        locator.evaluate((el, w) => {
          const s = getComputedStyle(el, w);
          return { content: s.content, blend: s.mixBlendMode, image: s.backgroundImage };
        }, which);
      expect((await pseudo(withImage, '::before')).blend).toBe('lighten');
      const halftone = await pseudo(withImage, '::after');
      expect(halftone.blend).toBe('multiply');
      expect(halftone.image).toMatch(/radial-gradient/);

      await expect(fallback).toHaveCSS('background-image', /linear-gradient/);
      expect((await pseudo(fallback, '::before')).content).toBe('none');
      expect((await pseudo(fallback, '::after')).image).toMatch(/radial-gradient/);
      // Bố cục không đổi: hai khung cùng cỡ.
      const [a, b] = [(await withImage.boundingBox())!, (await fallback.boundingBox())!];
      expect(Math.round(b.width)).toBe(Math.round(a.width));
      expect(Math.round(b.height)).toBe(Math.round(a.height));
    });

    // `Dialog` và `AlertDialog` cùng một khung. `AlertDialog` không có nút đóng góc (bấm ra ngoài không đóng).
    for (const [role, trigger, slot] of [
      ['dialog', 'kit-dialog-trigger', 'dialog'],
      ['alertdialog', 'kit-alert-dialog-trigger', 'alert-dialog'],
    ] as const) {
      test(`${role}: bo 28, không bóng, scrim, tiêu đề h3, giữa màn; tối có viền ink-border`, async ({ page }) => {
        await page.goto('/ui-kit');
        await page.getByTestId(trigger).click();
        const content = page.getByRole(role);
        await expect(content).toBeVisible();
        await expect(content).toHaveAttribute('data-slot', `${slot}-content`);
        await expect(content).toHaveCSS('border-top-left-radius', '28px');
        await expect(content).toHaveCSS('background-color', c.surface);
        await expect(content).toHaveCSS('box-shadow', 'none');
        if (scheme === 'dark') {
          await expect(content).toHaveCSS('border-top-width', '1px');
          await expect(content).toHaveCSS('border-top-color', 'rgb(43, 46, 34)');
        } else {
          await expect(content).toHaveCSS('border-top-width', '0px');
        }
        await expect(page.locator(`[data-slot="${slot}-overlay"]`)).toHaveCSS(
          'background-color',
          'rgba(11, 12, 8, 0.6)',
        );
        const title = page.locator(`[data-slot="${slot}-title"]`);
        await expect(title).toHaveCSS('font-size', '20px');
        await expect(title).toHaveCSS('font-weight', '600');
        if (role === 'dialog') expect(await isPill(page.locator('[data-slot="dialog-close-button"]'))).toBe(true);
        // Giữa màn ở mọi cỡ màn (Quyết định 2).
        const box = (await content.boundingBox())!;
        const viewport = page.viewportSize()!;
        expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(2);
      });
    }

    test('sheet đáy: bo trên 28, tay nắm 36×4 aria-hidden, không bóng; tối có viền ink-border', async ({ page }) => {
      await page.goto('/ui-kit');
      await page.getByTestId('kit-sheet-trigger').click();
      const content = page.locator('[data-slot="sheet-content"]');
      await expect(content).toBeVisible();
      await expect(content).toHaveAttribute('data-side', 'bottom');
      await expect(content).toHaveCSS('border-top-left-radius', '28px');
      await expect(content).toHaveCSS('border-bottom-left-radius', '0px');
      await expect(content).toHaveCSS('box-shadow', 'none');
      if (scheme === 'dark') {
        await expect(content).toHaveCSS('border-top-width', '1px');
        await expect(content).toHaveCSS('border-top-color', 'rgb(43, 46, 34)');
      } else {
        await expect(content).toHaveCSS('border-top-width', '0px');
      }
      await expect(page.locator('[data-slot="sheet-overlay"]')).toHaveCSS('background-color', 'rgba(11, 12, 8, 0.6)');
      const handle = content.locator('[data-slot="sheet-handle"]');
      await expect(handle).toHaveCount(1);
      await expect(handle).toHaveAttribute('aria-hidden', 'true');
      await expect(handle).toHaveCSS('width', '36px');
      await expect(handle).toHaveCSS('height', '4px');
    });

    test('empty-state: ô 84px bo 28 nền sunken, icon 40px; mô tả 14px rộng tối đa 340', async ({ page }) => {
      await page.goto('/ui-kit');
      const empty = page.getByRole('region', { name: 'Trạng thái trống' }).locator('[data-slot="empty-state"]');
      const tile = empty.locator('[data-slot="empty-state-tile"]');
      await expect(tile).toHaveCSS('width', '84px');
      await expect(tile).toHaveCSS('height', '84px');
      await expect(tile).toHaveCSS('border-top-left-radius', '28px');
      await expect(tile).toHaveCSS('background-color', c.sunken);
      await expect(tile.locator('svg')).toHaveCSS('width', '40px');
      const description = empty.getByText('Đơn của bạn sẽ hiện ở đây sau khi đặt vé.');
      await expect(description).toHaveCSS('font-size', '14px');
      await expect(description).toHaveCSS('max-width', '340px');
    });
  });
}

// Story 12.14-a: ba alias chữ `text-meta`, `text-headline`, `text-amount` đã xóa; chỗ dùng đổi tên sang token cùng giá trị
// (`text-body-sm` 14/22/400, `text-h2` Bricolage 28/34/700, `text-figure-lg` 44/48/800 số tabular). Bộ token không còn
// biến `--text-meta*`, `--text-headline*`, `--text-amount*` và không còn lớp `.text-meta`, `.text-headline`, `.text-amount`.
/** `letter-spacing` tính ra px. */
const letterSpacing1214a = (locator: Locator) => locator.evaluate((el) => parseFloat(getComputedStyle(el).letterSpacing));

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('/ui-kit: h1 và tiêu đề sân khấu h2 Bricolage 28/34/700 −0.02em; số tiền figure-lg Bricolage 44/48/800 −0.04em lining tabular; dòng phụ body-sm 14/22/400', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      const stage = page.getByRole('region', { name: 'Khối mực' });
      const kitType = page.getByRole('region', { name: 'Chữ và số tiền' });
      for (const heading of [
        page.getByRole('heading', { level: 1, name: 'Bộ giao diện' }),
        stage.getByText('Giải Pickleball phong trào mùa thu', { exact: true }),
        kitType.getByText('Tiêu đề trang', { exact: true }),
      ]) {
        await expect(heading).toHaveCSS('font-family', /Bricolage/);
        await expect(heading).toHaveCSS('font-size', '28px');
        await expect(heading).toHaveCSS('line-height', '34px');
        await expect(heading).toHaveCSS('font-weight', '700');
        // −0.02em ở 28px.
        expect(await letterSpacing1214a(heading)).toBeCloseTo(-0.56, 1);
      }

      const amount = stage.getByText(/^300\.000/);
      await expect(amount).toHaveCSS('font-family', /Bricolage/);
      await expect(amount).toHaveCSS('font-size', '44px');
      await expect(amount).toHaveCSS('line-height', '48px');
      await expect(amount).toHaveCSS('font-weight', '800');
      await expect(amount).toHaveCSS('font-variant-numeric', /\blining-nums\b/);
      await expect(amount).toHaveCSS('font-variant-numeric', /\btabular-nums\b/);
      // −0.04em ở 44px.
      expect(await letterSpacing1214a(amount)).toBeCloseTo(-1.76, 1);

      for (const line of [
        stage.getByText('Sân Rạch Miễu · 19:00 thứ Bảy', { exact: true }),
        kitType.getByText('Địa chỉ, ghi chú, dòng phụ', { exact: true }),
        page.getByText(/^Số lần bấm được xử lý:/),
      ]) {
        await expect(line).toHaveCSS('font-size', '14px');
        await expect(line).toHaveCSS('line-height', '22px');
        await expect(line).toHaveCSS('font-weight', '400');
      }
    });

    test('alias chữ đã xóa: không còn biến --text-meta/--text-headline/--text-amount, không còn lớp .text-meta/.text-headline/.text-amount', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      await expect(page.getByRole('heading', { level: 1, name: 'Bộ giao diện' })).toBeVisible();
      const found = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const vars = [
          '--text-meta',
          '--text-meta--line-height',
          '--text-headline',
          '--text-headline--line-height',
          '--text-amount',
          '--text-amount--line-height',
        ].filter((name) => root.getPropertyValue(name).trim() !== '');
        const selectors: string[] = [];
        let h2Rules = 0;
        const walk = (rules: CSSRuleList) => {
          for (const rule of Array.from(rules)) {
            if (rule instanceof CSSStyleRule && /\.text-(meta|headline|amount)\b/.test(rule.selectorText)) selectors.push(rule.selectorText);
            if (rule instanceof CSSStyleRule && /\.text-h2\b/.test(rule.selectorText)) h2Rules += 1;
            if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) walk((rule as CSSGroupingRule).cssRules);
          }
        };
        for (const sheet of Array.from(document.styleSheets)) {
          try {
            walk(sheet.cssRules);
          } catch {
            // Stylesheet khác nguồn: bỏ qua (app chỉ có stylesheet cùng nguồn).
          }
        }
        return { vars, selectors, h2: root.getPropertyValue('--text-h2').trim(), h2Rules };
      });
      expect(found.vars).toEqual([]);
      expect(found.selectors).toEqual([]);
      // Đối chứng: token và lớp thật vẫn đọc được bằng cách này.
      expect(found.h2).not.toBe('');
      expect(found.h2Rules).toBeGreaterThan(0);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-b: soát a11y. Ở /ui-kit:
//   - màu vòng đặt sẵn cho mọi phần tử (`outline-color: var(--ring)`), nên lúc focus vòng đúng màu ngay, không chuyển
//     từ `currentColor` (phần `transition-colors` đo ở `organization-dashboard.spec.ts`);
//   - `Combobox`: nút mở đổi viền sang `ring` khi focus như `Input`; ô tìm của `Command` có vòng 3px `--ring` lệch −3px
//     nằm trong mép (gốc `Command` cắt vòng ngoài);
//   - `forced-colors`: khối mực có mép `CanvasText` 1px nằm trong khối, trừ khi chính khối đang `:focus-visible`; chế
//     độ thường không đổi.
// Tỉ lệ tương phản tính bằng `e2e/contrast.ts`.
// ---------------------------------------------------------------------------------------------------------------

const C1214B = {
  light: {
    ring: hex('#4A6600'),
    focusOnInk: hex('#C6F135'),
    surface: hex('#FFFFFF'),
    inputBorder: hex('#898C7D'),
    ringRatio: 6.58,
  },
  dark: {
    ring: hex('#D2FF3F'),
    focusOnInk: hex('#D2FF3F'),
    surface: hex('#15170F'),
    inputBorder: hex('#6A6E60'),
    ringRatio: 15.6,
  },
} as const;

for (const scheme of ['light', 'dark'] as const) {
  const c = C1214B[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('màu vòng đặt sẵn: phần tử chưa focus đã mang --ring của bề mặt (trên mực focus-on-ink); Tab tới thì vòng đúng màu ngay, không có chuyển màu vòng', async ({
      page,
      browserName,
    }) => {
      await page.goto('/ui-kit');
      const onInk = page.getByTestId('kit-button-primary');
      const onLight = page.getByTestId('kit-button-primary-on-light');
      await expect(onInk).toHaveCSS('outline-style', 'none');
      await expect(onInk).toHaveCSS('outline-color', css(c.focusOnInk));
      await expect(onLight).toHaveCSS('outline-style', 'none');
      await expect(onLight).toHaveCSS('outline-color', css(c.ring));
      expect(await cssColor(page.locator('body'), 'outline-color')).toMatchObject(c.ring);

      await focusByKeyboard(page, onLight, browserName);
      const now = await onLight.evaluate((el) => ({
        color: getComputedStyle(el).outlineColor,
        transitions: el.getAnimations().map((a) => (a as CSSTransition).transitionProperty),
      }));
      expect(now.color).toBe(css(c.ring));
      expect(now.transitions).not.toContain('outline-color');
      await expect(onLight).toHaveCSS('outline-width', '3px');
      await expect(onLight).toHaveCSS('outline-offset', '3px');
    });

    test('Combobox (/ui-kit): focus nút mở thì viền ring như Input; mở danh sách: ô tìm focus, khung bọc có vòng 3px --ring lệch −3px nằm trong gốc Command và popover, ring so với nền popover ≥ 3:1; Esc đóng danh sách và trả focus về nút', async ({
      page,
      browserName,
    }) => {
      await page.goto('/ui-kit');
      const trigger = page.locator('#kit-combobox');
      const input = page.locator('#kit-email');
      await expect(trigger).toHaveCSS('border-top-color', css(c.inputBorder));

      // Viền khi focus giống `Input`.
      await focusByKeyboard(page, input, browserName);
      await expect(input).toHaveCSS('border-top-color', css(c.ring));
      await focusByKeyboard(page, trigger, browserName);
      for (const side of ['top', 'right', 'bottom', 'left']) {
        await expect(trigger).toHaveCSS(`border-${side}-color`, css(c.ring));
      }
      await expect(trigger).toHaveCSS('outline-style', 'solid');
      await expect(trigger).toHaveCSS('outline-width', '3px');
      await expect(trigger).toHaveCSS('outline-offset', '3px');
      await expect(trigger).toHaveCSS('outline-color', css(c.ring));

      await page.keyboard.press('Enter');
      const search = page.getByRole('combobox', { name: 'Tìm tài khoản' });
      await expect(search).toBeFocused();
      const wrapper = page.locator('[data-slot="command-input-wrapper"]');
      await expect(search).toHaveCSS('outline-style', 'none');
      await expect(wrapper).toHaveCSS('outline-style', 'solid');
      await expect(wrapper).toHaveCSS('outline-width', '3px');
      await expect(wrapper).toHaveCSS('outline-offset', '-3px');
      await expect(wrapper).toHaveCSS('outline-color', css(c.ring));
      // Vòng đi theo góc bo của gốc `Command` (16) nên không bị cắt ở hai góc trên.
      const command = page.locator('[data-slot="command"]');
      for (const corner of ['top-left', 'top-right']) {
        await expect(wrapper).toHaveCSS(`border-${corner}-radius`, '16px');
        await expect(command).toHaveCSS(`border-${corner}-radius`, '16px');
      }
      // Vòng nằm trong mép: hộp khung bọc nằm trọn trong gốc `Command` (cắt phần tràn) và trong popover.
      const inner = (await wrapper.boundingBox())!;
      const content = page.locator('[data-slot="combobox-content"]');
      for (const outer of [(await command.boundingBox())!, (await content.boundingBox())!]) {
        expect(Math.round(inner.x)).toBeGreaterThanOrEqual(Math.round(outer.x));
        expect(Math.round(inner.y)).toBeGreaterThanOrEqual(Math.round(outer.y));
        expect(Math.round(inner.x + inner.width)).toBeLessThanOrEqual(Math.round(outer.x + outer.width));
      }
      const surface = await backdrop(wrapper);
      expect(surface).toEqual({ r: c.surface.r, g: c.surface.g, b: c.surface.b });
      expect(ratio(await cssColor(wrapper, 'outline-color'), surface)).toBe(c.ringRatio);

      // Esc đóng danh sách (khung bọc rời DOM) và trả focus về nút, như code.
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await expect(page.locator('[data-slot="command-input-wrapper"]')).toHaveCount(0);
    });

    test('forced-colors: mục Combobox đang chọn bằng bàn phím (focus vẫn ở ô tìm) nền Highlight chữ HighlightText, mục khác không; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.goto('/ui-kit');
      const trigger = page.locator('#kit-combobox');
      await focusByKeyboard(page, trigger, browserName);
      await page.keyboard.press('Enter');
      const search = page.getByRole('combobox', { name: 'Tìm tài khoản' });
      await expect(search).toBeFocused();
      await page.keyboard.press('ArrowDown');
      const options = page.getByRole('option');
      const selected = page.locator('[data-slot="combobox-option"][data-selected="true"]');
      await expect(selected).toHaveCount(1);
      const other = page.locator('[data-slot="combobox-option"]:not([data-selected="true"])').first();
      expect(await options.count()).toBeGreaterThan(1);
      await expect(search).toBeFocused();
      const before = [await computed(selected, PAINT_PROPS), await computed(other, PAINT_PROPS)];

      await page.emulateMedia({ forcedColors: 'active' });
      const highlight = await systemColor(page, 'Highlight');
      await expect(selected).toHaveCSS('background-color', highlight);
      await expect(selected).toHaveCSS('color', await systemColor(page, 'HighlightText'));
      await expect(other).not.toHaveCSS('background-color', highlight);

      await page.emulateMedia({ forcedColors: 'none' });
      expect([await computed(selected, PAINT_PROPS), await computed(other, PAINT_PROPS)]).toEqual(before);
    });

    test('forced-colors: khối mực có mép CanvasText 1px lệch −1px (nằm trong khối); khối đang focus bằng bàn phím thì vòng chung; chế độ thường không đổi', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.goto('/ui-kit');
      const block = page.getByRole('region', { name: 'Khối mực' }).locator('[data-slot="stage-block"]');
      await expect(block).toHaveAttribute('data-surface', 'ink');
      const normal = await computed(block);
      expect(normal['outline-style']).toBe('none');
      expect(normal['background-color']).toBe(scheme === 'light' ? 'rgb(17, 18, 9)' : 'rgb(21, 23, 15)');

      await page.emulateMedia({ forcedColors: 'active' });
      const canvasText = await systemColor(page, 'CanvasText');
      await expect(block).toHaveCSS('outline-style', 'solid');
      await expect(block).toHaveCSS('outline-width', '1px');
      await expect(block).toHaveCSS('outline-offset', '-1px');
      await expect(block).toHaveCSS('outline-color', canvasText);
      // Nút trong khối không mang mép của khối.
      await expect(page.getByTestId('kit-button-primary')).toHaveCSS('outline-style', 'none');

      // Khối nhận focus bàn phím (thêm `tabindex` cho phép đo): vòng chung 3px cách 3px, không phải mép 1px.
      await block.evaluate((el) => el.setAttribute('tabindex', '0'));
      await focusByKeyboard(page, block, browserName);
      await expect(block).toHaveCSS('outline-width', '3px');
      await expect(block).toHaveCSS('outline-offset', '3px');
      await block.evaluate((el) => {
        el.removeAttribute('tabindex');
        (el as HTMLElement).blur();
      });

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await computed(block)).toEqual(normal);
    });
  });
}

// Story 12.14-c: chuyển động và nền tảng.
// - Easing mặc định của mọi lớp `transition-*` là `ease-out` (`--default-transition-timing-function`), 150ms; đo bằng phần
//   tử thử mang từng lớp transition mà code dùng (hover chip, nút trang, `segmented-control`, tab, nhấn thẻ đo ở trang của
//   chúng). `Sheet` giữ `ease-in-out` riêng, `Button` giữ `ease-out` riêng; giảm chuyển động thì không transition.
// - `@font-face` của Be Vietnam Pro và Bricolage Grotesque (`next/font`): `font-display: swap`, có mặt dải chữ Việt
//   (U+1EA0–1EF9, "Ạ…ỹ"). `theme-color` bằng `page` / `page-dark`. `icon.svg` đổi màu theo `prefers-color-scheme`.
const EASE_OUT = 'cubic-bezier(0, 0, 0.2, 1)';
const EASE_IN_OUT = 'cubic-bezier(0.4, 0, 0.2, 1)';
const PAGE_1214C = { light: '#F5F5F0', dark: '#0B0C08' } as const;
const TRANSITION_CLASSES = ['transition-colors', 'transition-[filter]', 'transition-opacity', 'transition-transform'];

/** `transition-timing-function` và `transition-duration` của phần tử thử mang `className`, gắn tạm vào `body`. */
const probeTransition = (page: Page, className: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.className = name;
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const result = {
      property: style.transitionProperty,
      easing: style.transitionTimingFunction,
      duration: style.transitionDuration,
    };
    probe.remove();
    return result;
  }, className);

/** Mọi `@font-face` của họ font `family` trong các stylesheet của trang: `font-display`, `unicode-range`. */
const fontFaces = (page: Page, family: string) =>
  page.evaluate((name) => {
    const faces: { display: string; range: string }[] = [];
    for (const sheet of [...document.styleSheets]) {
      for (const rule of [...sheet.cssRules]) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const declared = rule.style.getPropertyValue('font-family').replace(/['"]/g, '').trim();
        if (declared !== name) continue;
        faces.push({
          display: rule.style.getPropertyValue('font-display'),
          range: rule.style.getPropertyValue('unicode-range').toUpperCase(),
        });
      }
    }
    return faces;
  }, family);

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('easing: mọi lớp transition-* mặc định ease-out 150ms; Button ease-out; Sheet giữ ease-in-out riêng; reduce: không transition', async ({
      page,
    }) => {
      await page.goto('/ui-kit');
      for (const className of TRANSITION_CLASSES) {
        const probe = await probeTransition(page, className);
        expect(probe.easing, className).toBe(EASE_OUT);
        expect(probe.duration, className).toBe('0.15s');
      }
      const button = page.getByTestId('kit-button-primary');
      await expect(button).toHaveCSS('transition-timing-function', EASE_OUT);
      await expect(button).toHaveCSS('transition-duration', '0.15s');

      await page.getByTestId('kit-sheet-trigger').click();
      const sheet = page.locator('[data-slot="sheet-content"]');
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveCSS('transition-timing-function', EASE_IN_OUT);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);

      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      for (const className of TRANSITION_CLASSES) {
        expect((await probeTransition(page, className)).property, className).toBe('none');
      }
      await expect(button).toHaveCSS('transition-property', 'none');
    });

    test('nền tảng: @font-face Be Vietnam Pro và Bricolage Grotesque font-display swap, có dải chữ Việt; theme-color bằng page; favicon SVG đổi màu theo prefers-color-scheme', async ({
      page,
      request,
    }) => {
      for (const path of ['/', '/ui-kit', '/dang-nhap']) {
        await page.goto(path);
        const meta = page.locator('meta[name="theme-color"]');
        await expect(meta).toHaveCount(1);
        expect((await meta.getAttribute('content'))?.toUpperCase(), path).toBe(PAGE_1214C[scheme]);
      }

      for (const family of ['Be Vietnam Pro', 'Bricolage Grotesque']) {
        const faces = await fontFaces(page, family);
        expect(faces.length, family).toBeGreaterThan(0);
        for (const face of faces) expect(face.display, family).toBe('swap');
        // Subset `vietnamese` của next/font (Google Fonts): dải có U+1EA0-1EF9.
        expect(faces.some((face) => face.range.includes('U+1EA0-1EF9')), family).toBe(true);
      }

      const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
      await expect(icon).toHaveCount(1);
      const response = await request.get((await icon.getAttribute('href'))!);
      expect(response.ok()).toBe(true);
      const svg = (await response.text()).replace(/\s+/g, '');
      expect(svg).toContain('path{fill:#111209}');
      expect(svg).toContain('@media(prefers-color-scheme:dark){path{fill:#D2FF3F}}');
    });
  });
}
