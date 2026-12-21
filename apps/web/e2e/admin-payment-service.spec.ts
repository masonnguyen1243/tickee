import type { Locator, Page } from '@playwright/test';

import {
  adminIpNotAllowed,
  DEAD_LETTERS_KEY,
  mockAdminApi,
  resumeKey,
  SUSPENDED_KEY,
  type Gate,
  type SuspendedOrganization,
} from './admin-mock';
import { expect, test, waitForHydration } from './fixtures';
import { computed, hex, near, pixel, systemColor } from './contrast';
import { apiError, me, mockIdentityApi, type Call, type Handler } from './identity-mock';

/*
 * Khu Quản trị Tingee `/admin` với API giả: cổng quyền dùng chung của mọi tab (chưa đăng nhập, mạng không được phép,
 * không có cờ), tab đang mở theo `?tab=`, và tab mặc định "Tạm ngừng bán" (Story 4.2-b: BTC bị ngắt dịch vụ thanh toán,
 * "Mở lại" qua `Dialog`). Bề mặt desktop: mọi test dùng viewport 1280×800 (project vẫn chạy cả WebKit lẫn Chromium).
 */

// Giờ luôn theo giờ Việt Nam, kể cả khi trình duyệt ở múi giờ khác.
test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const DESKTOP = { width: 1280, height: 800 };

const TOKEN_ID = '019a3b2c-0201-7abc-8def-0123456789ab';
const KEY_ID = '019a3b2c-0202-7abc-8def-0123456789ab';

function seed(): SuspendedOrganization[] {
  return [
    {
      id: TOKEN_ID,
      name: 'CLB Bơi Lội Phú Nhuận',
      reason: 'token',
      since: '2026-11-12T01:30:00.000Z',
      checkedAt: '2026-11-13T02:15:00.000Z',
    },
    {
      id: KEY_ID,
      name: 'Giải Cầu Lông Ba Đình',
      reason: 'gateway_permission_missing',
      since: '2026-11-13T03:04:00.000Z',
      checkedAt: null,
    },
  ];
}

async function openAdmin(
  page: Page,
  {
    path = '/admin',
    suspended = seed(),
    gate,
    handlers,
  }: { path?: string; suspended?: SuspendedOrganization[]; gate?: Gate; handlers?: Record<string, Handler> } = {},
) {
  await page.setViewportSize(DESKTOP);
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockAdminApi(page, { suspended, gate, handlers });
  await page.goto(path);
  return { calls, suspended };
}

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const rows = (page: Page) => page.locator('[data-slot="suspended-payment-service-row"]');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const resumeButton = (page: Page, name: string) => row(page, name).getByRole('button', { name: `Mở lại ${name}` });
const resumeDialog = (page: Page, name: string) =>
  page.getByRole('dialog', { name: `Mở lại dịch vụ thanh toán cho ${name}?` });
const posts = (calls: Call[]) => calls.filter((c) => c.method === 'POST').map((c) => c.path);
const keys = (calls: Call[]) => calls.map((c) => `${c.method} ${c.path}`);
const listGets = (calls: Call[]) => calls.filter((c) => `${c.method} ${c.path}` === SUSPENDED_KEY);

// ---------------------------------------------------------------------------------------------------------------
// Cổng quyền và tab
// ---------------------------------------------------------------------------------------------------------------

test('chưa đăng nhập → màn đăng nhập với returnTo=/admin', async ({ page }) => {
  await openAdmin(page, { gate: () => apiError(401, 'UNAUTHENTICATED') });
  await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent('/admin')}`);
});

test('chưa đăng nhập ở tab khác tab mặc định → đăng nhập xong quay về đúng tab', async ({ page }) => {
  await openAdmin(page, { path: '/admin?tab=dead-letter', gate: () => apiError(401, 'UNAUTHENTICATED') });
  await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent('/admin?tab=dead-letter')}`);
});

test('mạng không được phép (ADMIN_IP_NOT_ALLOWED) → empty-state mạng không được phép, không có bảng hay tab', async ({
  page,
}) => {
  const { calls } = await openAdmin(page, { gate: adminIpNotAllowed });
  await expect(page.getByText('Bạn đang truy cập từ mạng không được phép.')).toBeVisible();
  await expect(page.getByText('Kết nối mạng được cấp quyền của Tingee rồi tải lại trang.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quản trị', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  // Lỗi 4xx không thử lại; không chuyển sang đăng nhập.
  expect(keys(calls)).toEqual([SUSPENDED_KEY]);
  expect(new URL(page.url()).pathname).toBe('/admin');
});

test('không có cờ (FORBIDDEN_ROLE) → empty-state không quyền, không có bảng hay tab', async ({ page }) => {
  await openAdmin(page, { gate: () => apiError(403, 'FORBIDDEN_ROLE') });
  await expect(page.getByText('Bạn không có quyền vào trang này.')).toBeVisible();
  await expect(page.getByText('Trang này chỉ dành cho Quản trị Tingee.')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});

test('tab theo URL: mặc định "Tạm ngừng bán" không ghi ?tab=; bấm tab đổi URL, không tải lại trang; ?tab= lạ → tab mặc định', async ({
  page,
}) => {
  const { calls } = await openAdmin(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Quản trị', exact: true })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(['Tạm ngừng bán', 'Dead-letter', 'Báo cáo']);
  await expect(tab(page, 'Tạm ngừng bán')).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(2);
  // Tab khác chỉ tải khi được mở.
  expect(keys(calls)).toEqual([SUSPENDED_KEY]);
  await page.evaluate(() => {
    (window as unknown as { __mark?: boolean }).__mark = true;
  });

  await tab(page, 'Dead-letter').click();
  await expect(tab(page, 'Dead-letter')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/\/admin\?tab=dead-letter$/);
  await expect(rows(page)).toHaveCount(0);
  await expect.poll(() => keys(calls)).toEqual([SUSPENDED_KEY, DEAD_LETTERS_KEY]);

  await tab(page, 'Tạm ngừng bán').click();
  await expect(tab(page, 'Tạm ngừng bán')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(rows(page)).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);

  await page.goto('/admin?tab=khong-co');
  await expect(tab(page, 'Tạm ngừng bán')).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(2);
});

// ---------------------------------------------------------------------------------------------------------------
// Tab "Tạm ngừng bán" (Story 4.2-b)
// ---------------------------------------------------------------------------------------------------------------

test('bảng BTC đang ngắt theo thứ tự api (ngắt lâu nhất trước): tên, nhãn lý do, từ lúc, lần kiểm tra gần nhất', async ({
  page,
}) => {
  // Story 4.2-d: BTC bị ngắt vì Tingee từ chối VA của tài khoản nhận tiền mặc định.
  const vaRejected: SuspendedOrganization = {
    id: '019a3b2c-0203-7abc-8def-0123456789ab',
    name: 'Hội Chạy Bộ Thủ Đức',
    reason: 'payout_account_not_allowed',
    since: '2026-11-14T02:00:00.000Z',
    checkedAt: null,
  };
  await openAdmin(page, { suspended: [...seed(), vaRejected] });
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText('CLB Bơi Lội Phú Nhuận');
  await expect(rows(page).nth(0)).toContainText('Hết Token');
  await expect(rows(page).nth(0)).toContainText('08:30 12/11/2026');
  await expect(rows(page).nth(0)).toContainText('09:15 13/11/2026');
  await expect(rows(page).nth(1)).toContainText('Giải Cầu Lông Ba Đình');
  await expect(rows(page).nth(1)).toContainText('Key thiếu quyền Cổng thanh toán');
  await expect(rows(page).nth(1)).toContainText('10:04 13/11/2026');
  await expect(rows(page).nth(1)).toContainText('Chưa kiểm tra');
  await expect(rows(page).nth(2)).toContainText('Hội Chạy Bộ Thủ Đức');
  await expect(rows(page).nth(2)).toContainText('Tài khoản chưa dùng được Cổng thanh toán');
  await expect(rows(page).nth(2)).toContainText('09:00 14/11/2026');
  await expect(resumeButton(page, 'CLB Bơi Lội Phú Nhuận')).toBeVisible();
});

test('Mở lại: Dialog nêu hậu quả; Hủy không gọi api; xác nhận → POST resume, toast, hàng rời bảng; hết hàng → câu bảng trống', async ({
  page,
}) => {
  const { calls } = await openAdmin(page, { suspended: seed().slice(0, 1) });
  const name = 'CLB Bơi Lội Phú Nhuận';
  const dialog = resumeDialog(page, name);

  await resumeButton(page, name).click();
  await expect(dialog).toContainText(
    'Mọi Hạng vé có phí của BTC bán lại ngay và Tickee đối soát các Đơn đang mở. Nếu Tingee vẫn ngắt, lần tạo link kế tiếp sẽ tạm ngừng bán lại.',
  );
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog).toBeHidden();
  expect(posts(calls)).toEqual([]);

  await resumeButton(page, name).click();
  await dialog.getByRole('button', { name: 'Mở lại' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`Đã mở lại dịch vụ thanh toán cho ${name}.`)).toBeVisible();
  await expect(page.getByText('Không có BTC nào đang Tạm ngừng bán.')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect(posts(calls)).toEqual([`/admin/organizations/${TOKEN_ID}/payment-service/resume`]);
  expect(listGets(calls)).toHaveLength(2);
});

test('bảng trống: "Không có BTC nào đang Tạm ngừng bán."', async ({ page }) => {
  await openAdmin(page, { suspended: [] });
  await expect(page.getByText('Không có BTC nào đang Tạm ngừng bán.')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

test('409 PAYMENT_SERVICE_NOT_SUSPENDED (đã mở lại ở nơi khác): đóng Dialog, toast "đã đổi" và tải lại danh sách', async ({
  page,
}) => {
  const suspended = seed();
  const { calls } = await openAdmin(page, {
    suspended,
    handlers: {
      // Job dò vừa mở lại BTC này trước khi Quản trị bấm.
      [resumeKey(TOKEN_ID)]: () => {
        suspended.splice(0, 1);
        return apiError(409, 'PAYMENT_SERVICE_NOT_SUSPENDED');
      },
    },
  });
  const name = 'CLB Bơi Lội Phú Nhuận';
  await resumeButton(page, name).click();
  const dialog = resumeDialog(page, name);
  await dialog.getByRole('button', { name: 'Mở lại' }).click();
  await expect(page.getByText('Trạng thái của BTC đã đổi. Đã tải lại danh sách.')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect.poll(() => listGets(calls).length).toBe(2);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(`Đã mở lại dịch vụ thanh toán cho ${name}.`)).toHaveCount(0);
});

test('Mở lại lỗi máy chủ (500): Dialog vẫn mở, báo "Chưa mở lại được"', async ({ page }) => {
  await openAdmin(page, { handlers: { [resumeKey(KEY_ID)]: () => apiError(500, 'INTERNAL_ERROR') } });
  const name = 'Giải Cầu Lông Ba Đình';
  await resumeButton(page, name).click();
  const dialog = resumeDialog(page, name);
  await dialog.getByRole('button', { name: 'Mở lại' }).click();
  await expect(dialog.getByText('Chưa mở lại được')).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
});

test('mạng không được phép khi Mở lại (ADMIN_IP_NOT_ALLOWED) → đóng Dialog, trang chuyển sang empty-state mạng', async ({
  page,
}) => {
  let allowed = true;
  const { calls } = await openAdmin(page, { gate: () => (allowed ? undefined : adminIpNotAllowed()) });
  await expect(rows(page)).toHaveCount(2);
  allowed = false;
  const name = 'Giải Cầu Lông Ba Đình';
  await resumeButton(page, name).click();
  await resumeDialog(page, name).getByRole('button', { name: 'Mở lại' }).click();
  await expect(page.getByText('Bạn đang truy cập từ mạng không được phép.')).toBeVisible();
  await expect(resumeDialog(page, name)).toBeHidden();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(`Đã mở lại dịch vụ thanh toán cho ${name}.`)).toHaveCount(0);
  expect(posts(calls)).toEqual([`/admin/organizations/${KEY_ID}/payment-service/resume`]);
});

test('bị thu cờ giữa phiên: Mở lại nhận FORBIDDEN_ROLE → trang chuyển sang empty-state không quyền', async ({ page }) => {
  let flag = true;
  await openAdmin(page, { gate: () => (flag ? undefined : apiError(403, 'FORBIDDEN_ROLE')) });
  await expect(rows(page)).toHaveCount(2);
  flag = false;
  const name = 'Giải Cầu Lông Ba Đình';
  await resumeButton(page, name).click();
  await resumeDialog(page, name).getByRole('button', { name: 'Mở lại' }).click();
  await expect(page.getByText('Bạn không có quyền vào trang này.')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.13: Quản trị Tingee theo "Mực & Chanh". Topbar mực `platform-admin-header-bar` (`InkTopbar`, cùng thanh của Dashboard)
// tràn ngang, không dính, nội dung thanh thẳng cột 1152 (lề 32, dưới `md` 16); không sidebar, không `bottom-tab-bar`;
// eyebrow "Quản trị Tingee" ở page-heading, cách đáy thanh 32. Tab gạch chân; thẻ bảng, `empty-state` trong thẻ và khối tải
// bo `rounded.xl`; "Mở lại" và nút xác nhận của hộp "Mở lại" `button-primary`. Giá trị đọc từ trình duyệt, đối chiếu
// frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1213 = {
  light: {
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    /** Viền dưới thanh: sáng trong suốt (thanh vẫn cao 61), tối `ink-border`. */
    barEdge: 'rgba(0, 0, 0, 0)',
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brand: 'rgb(198, 241, 53)',
    /** Vạch tab đang chọn: mực ở sáng, chanh ở tối. */
    tabIndicator: 'rgb(17, 18, 9)',
  },
  dark: {
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    barEdge: 'rgb(43, 46, 34)',
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brand: 'rgb(210, 255, 63)',
    tabIndicator: 'rgb(210, 255, 63)',
  },
} as const;
const INK_FOREGROUND_1213 = 'rgb(243, 245, 234)';
const INK_BORDER_1213 = 'rgb(43, 46, 34)';
const ON_BRAND_1213 = 'rgb(17, 18, 9)';
const TRANSPARENT_1213 = 'rgba(0, 0, 0, 0)';
/** Ô-liu (`brand-text`, `focus` sáng): trên mực chỉ 2.86:1, cấm. */
const OLIVE_1213 = 'rgb(74, 102, 0)';
/** `scrim` #0B0C0899. */
const SCRIM_1213 = 'rgba(11, 12, 8, 0.6)';
const escapeColor = (color: string) => color.replace(/[()]/g, '\\$&');
/** `--elevation-card` = hairline 1px `border`. */
const hairline1213 = (color: string) => new RegExp(`${escapeColor(color)} 0px 0px 0px 1px`);
/** Hộp của phần tử, làm tròn tới px (WebKit trả lệch dưới pixel, vd. 33.99994). */
const box1213 = async (locator: Locator) => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
};
/** `focus-on-ink` (sáng #C6F135, tối #D2FF3F): vòng focus trên thanh mực. */
const FOCUS_ON_INK_1213 = { light: 'rgb(198, 241, 53)', dark: 'rgb(210, 255, 63)' } as const;
/** Email dài ~60 ký tự: nhãn menu tài khoản phải cắt `truncate`, thanh vẫn vừa 320. */
const LONG_EMAIL_1213 = 'nguyen.thi.thanh.huong.quan.tri.tingee@congty-vi-du-dai.com.vn';
const homeLink = (page: Page) => adminBar(page).getByRole('link', { name: 'Tickee — Trang chủ' });
const accountButton = (page: Page) => adminBar(page).getByRole('button', { name: /^Tài khoản:/ });
const themeButton = (page: Page) => adminBar(page).getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ });
const adminBar = (page: Page) => page.locator('[data-slot="platform-admin-header-bar"]');
/** Thẻ bọc bảng: cha của khung cuộn ngang của `Table`. */
const tableCard = (page: Page) => page.locator('[data-slot="table-container"]').locator('..');

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1213[scheme];

  test.describe(`Story 12.13 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      // Giảm chuyển động: hộp thoại mở không hiệu ứng thu phóng, đo kích thước ngay.
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.setViewportSize(DESKTOP);
    });

    test('topbar 1280: platform-admin-header-bar mực tràn ngang từ x=0, header cao 60 + viền dưới 1px, không dính; wordmark thẳng eyebrow, nút giao diện thẳng mép phải cột 1152 trừ lề 32; eyebrow cách đáy thanh 32; không sidebar, tab bar, link bỏ qua', async ({
      page,
    }) => {
      await openAdmin(page);
      await expect(rows(page)).toHaveCount(2);
      const bar = adminBar(page);
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      await expect(bar).toHaveCSS('background-color', look.ink);
      await expect(bar).toHaveCSS('position', 'static');
      await expect(bar).toHaveCSS('border-bottom-width', '1px');
      await expect(bar).toHaveCSS('border-bottom-color', look.barEdge);
      await expect(bar).toHaveCSS('box-shadow', 'none');
      expect((await box1213(bar.getByRole('banner'))).height).toBe(60);
      const b = await box1213(bar);
      expect([b.x, b.y, b.width, b.height]).toEqual([0, 0, 1280, 61]);
      // `scroll-padding-top` chỉ gắn với topbar dính của Dashboard.
      await expect(page.locator('html')).toHaveCSS('scroll-padding-top', 'auto');

      // Cột 1152 (`max-w-6xl`) giữa khung 1280, lề 32: nội dung từ 96 tới 1184.
      const main = await box1213(page.getByRole('main'));
      expect([main.x, main.x + main.width]).toEqual([96, 1184]);
      const eyebrow = page.getByRole('main').getByText('Quản trị Tingee', { exact: true });
      const e = await box1213(eyebrow);
      const home = await box1213(bar.getByRole('link', { name: 'Tickee — Trang chủ' }));
      expect(home.x).toBe(e.x);
      expect(home.x).toBe(96);
      const toggle = await box1213(bar.getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ }));
      expect(toggle.x + toggle.width).toBe(1184);
      expect(e.y - (b.y + b.height)).toBe(32);

      await expect(bar).not.toContainText('Quản trị');
      await expect(page.locator('[data-slot="dashboard-sidebar"], [data-slot="bottom-tab-bar"]')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Bỏ qua đến nội dung' })).toHaveCount(0);
    });

    test('topbar: logo chanh, wordmark ink-foreground; menu tài khoản button-ghost sm; nút giao diện tròn 40 viền 1px ink-border; không muted hay ô-liu trên thanh', async ({
      page,
    }) => {
      await openAdmin(page);
      const bar = adminBar(page);
      const home = bar.getByRole('link', { name: 'Tickee — Trang chủ' });
      await expect(home.locator('[data-slot="logo-mark"]')).toHaveCSS('color', look.inkAccent);
      await expect(home.getByText('tickee', { exact: true })).toHaveCSS('color', INK_FOREGROUND_1213);

      const account = bar.getByRole('button', { name: /^Tài khoản:/ });
      await expect(account).toBeVisible();
      await expect(account).toHaveCSS('background-color', TRANSPARENT_1213);
      await expect(account).toHaveCSS('color', INK_FOREGROUND_1213);
      await expect(account).toHaveCSS('font-size', '14px');
      expect((await box1213(account)).height).toBe(40);
      await expect(account.locator('svg')).toHaveClass(/lucide-circle-user-round/);
      await expect(account.locator('span.truncate')).toHaveCSS('text-overflow', 'ellipsis');

      const toggle = bar.getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ });
      await expect(toggle).toHaveCSS('background-color', TRANSPARENT_1213);
      await expect(toggle).toHaveCSS('border-top-width', '1px');
      await expect(toggle).toHaveCSS('border-top-color', INK_BORDER_1213);
      const t = await box1213(toggle);
      expect([t.width, t.height]).toEqual([40, 40]);
      expect(parseFloat(await toggle.evaluate((el) => getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(20);

      const leaked = await bar.evaluate(
        (el, forbidden) =>
          [el, ...el.querySelectorAll('*')]
            .filter((node) => node.getClientRects().length > 0)
            .flatMap((node) => {
              const style = getComputedStyle(node);
              return [style.color, style.backgroundColor, style.borderTopColor, style.borderBottomColor]
                .filter((color) => forbidden.includes(color))
                .map((color) => `${node.tagName} ${color}`);
            }),
        scheme === 'light' ? [LOOK_1213.light.muted, OLIVE_1213] : [OLIVE_1213],
      );
      expect(leaked).toEqual([]);
    });

    test('390: thanh tràn ngang; lề thanh và lề nội dung đều 16, wordmark và nút giao diện thẳng hai mép nội dung trang', async ({
      page,
    }) => {
      await openAdmin(page);
      await page.setViewportSize({ width: 390, height: 800 });
      await expect(rows(page)).toHaveCount(2);
      const b = await box1213(adminBar(page));
      expect([b.x, b.y, b.width, b.height]).toEqual([0, 0, 390, 61]);
      const main = await box1213(page.getByRole('main'));
      expect([main.x, main.x + main.width]).toEqual([16, 374]);
      const home = await box1213(adminBar(page).getByRole('link', { name: 'Tickee — Trang chủ' }));
      expect(home.x).toBe(16);
      expect((await box1213(page.getByRole('main').getByText('Quản trị Tingee', { exact: true }))).x).toBe(16);
      const toggle = await box1213(adminBar(page).getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ }));
      expect(toggle.x + toggle.width).toBe(374);
    });

    test('768: lề 32; cột trong thanh thẳng hai mép main (32 và 736), wordmark và nút giao diện thẳng mép', async ({ page }) => {
      await openAdmin(page);
      await page.setViewportSize({ width: 768, height: 800 });
      await expect(rows(page)).toHaveCount(2);
      const main = await box1213(page.getByRole('main'));
      expect([main.x, main.x + main.width]).toEqual([32, 736]);
      const header = await box1213(adminBar(page).getByRole('banner'));
      expect([header.x, header.x + header.width]).toEqual([main.x, main.x + main.width]);
      expect((await box1213(homeLink(page))).x).toBe(32);
      const toggle = await box1213(themeButton(page));
      expect(toggle.x + toggle.width).toBe(736);
    });

    test('320, email dài: không cuộn ngang; menu tài khoản nằm trong thanh', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 667 });
      await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { email: LONG_EMAIL_1213 }) });
      await mockAdminApi(page, { suspended: seed() });
      await page.goto('/admin');
      await expect(rows(page)).toHaveCount(2);
      const account = accountButton(page);
      await expect(account).toHaveAccessibleName(`Tài khoản: ${LONG_EMAIL_1213}`);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      ).toBe(true);
      const b = await box1213(adminBar(page));
      const a = await box1213(account);
      expect(a.x).toBeGreaterThanOrEqual(b.x);
      expect(a.y).toBeGreaterThanOrEqual(b.y);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width);
      expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height);
      expect((await box1213(themeButton(page))).x + 40).toBeLessThanOrEqual(320 - 16);
    });

    test('khung chặn (mạng không được phép): vẫn có thanh mực; empty-state cách đáy thanh 32, không thẻ (nền trong suốt, không bo)', async ({
      page,
    }) => {
      await openAdmin(page, { gate: adminIpNotAllowed });
      const state = page.getByRole('main').locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Bạn đang truy cập từ mạng không được phép.');
      const bar = adminBar(page);
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      await expect(bar).toHaveCSS('background-color', look.ink);
      await expect(accountButton(page)).toBeVisible();
      const b = await box1213(bar);
      expect((await box1213(state)).y - (b.y + b.height)).toBe(32);
      await expect(state).toHaveCSS('background-color', TRANSPARENT_1213);
      await expect(state).toHaveCSS('border-top-left-radius', '0px');
      await expect(state).toHaveCSS('box-shadow', 'none');
    });

    test('bàn phím: Tab lần lượt wordmark, menu tài khoản, nút giao diện trên thanh; vòng focus-on-ink 3px cách 3px', async ({
      page,
      browserName,
    }) => {
      await openAdmin(page);
      await expect(rows(page)).toHaveCount(2);
      // WebKit chỉ đưa link vào thứ tự Tab khi giữ Alt.
      const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
      for (const target of [homeLink(page), accountButton(page), themeButton(page)]) {
        await page.keyboard.press(tabKey);
        await expect(target).toBeFocused();
        await expect(target).toHaveCSS('outline-style', 'solid');
        await expect(target).toHaveCSS('outline-width', '3px');
        await expect(target).toHaveCSS('outline-offset', '3px');
        await expect(target).toHaveCSS('outline-color', FOCUS_ON_INK_1213[scheme]);
      }
    });

    test('tab "Mục quản trị" gạch chân: dải không nền có đường chia 1px border; tab chọn chữ 700 màu chữ, vạch 4px (mực ở sáng, chanh ở tối); tab khác 500 muted, không vạch', async ({
      page,
    }) => {
      await openAdmin(page);
      const list = page.getByRole('tablist', { name: 'Mục quản trị' });
      await expect(list).toHaveCSS('background-color', TRANSPARENT_1213);
      await expect(list).toHaveCSS('box-shadow', new RegExp(`${escapeColor(look.border)} 0px -1px 0px 0px inset`));
      const after = (locator: Locator) =>
        locator.evaluate((el) => {
          const style = getComputedStyle(el, '::after');
          return { bg: style.backgroundColor, height: style.height };
        });
      const current = tab(page, 'Tạm ngừng bán');
      await expect(current).toHaveAttribute('aria-selected', 'true');
      await expect(current).toHaveCSS('font-weight', '700');
      await expect(current).toHaveCSS('color', look.text);
      expect(await after(current)).toEqual({ bg: look.tabIndicator, height: '4px' });
      for (const name of ['Dead-letter', 'Báo cáo']) {
        const other = tab(page, name);
        await expect(other).toHaveCSS('font-weight', '500');
        await expect(other).toHaveCSS('color', look.muted);
        expect((await after(other)).bg).toBe(TRANSPARENT_1213);
      }
    });

    test('bảng BTC đang ngắt: thẻ nền surface bo 24 hairline; "Mở lại" button-primary sm chanh chữ mực', async ({ page }) => {
      await openAdmin(page);
      await expect(rows(page)).toHaveCount(2);
      const card = tableCard(page);
      await expect(card).toHaveCSS('background-color', look.surface);
      await expect(card).toHaveCSS('border-top-left-radius', '24px');
      await expect(card).toHaveCSS('box-shadow', hairline1213(look.border));
      const resume = resumeButton(page, 'CLB Bơi Lội Phú Nhuận');
      await expect(resume).toHaveCSS('background-color', look.brand);
      await expect(resume).toHaveCSS('color', ON_BRAND_1213);
      await expect(resume).toHaveCSS('font-size', '14px');
      expect((await box1213(resume)).height).toBe(40);
    });

    test('bảng trống: empty-state trong thẻ surface bo 24 hairline, ô sunken 84, icon CircleCheck, câu như code, không nút', async ({
      page,
    }) => {
      await openAdmin(page, { suspended: [] });
      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Không có BTC nào đang Tạm ngừng bán.');
      await expect(state).toContainText('BTC bị Tingee ngắt dịch vụ thanh toán sẽ hiện ở đây.');
      await expect(state).toHaveCSS('background-color', look.surface);
      await expect(state).toHaveCSS('border-top-left-radius', '24px');
      await expect(state).toHaveCSS('box-shadow', hairline1213(look.border));
      const tile = state.locator('[data-slot="empty-state-tile"]');
      const size = await box1213(tile);
      expect([size.width, size.height]).toEqual([84, 84]);
      await expect(tile).toHaveCSS('background-color', look.sunken);
      await expect(tile.locator('svg')).toHaveClass(/lucide-circle-check/);
      await expect(state.locator('a, button')).toHaveCount(0);
    });

    test('đang tải (giữ phản hồi): khối tải bo 24 nền sunken; có dữ liệu thì khối tải mất', async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await openAdmin(page, {
        handlers: {
          [SUSPENDED_KEY]: async () => {
            await held;
            return { status: 200, body: seed() };
          },
        },
      });
      const loading = page.getByRole('main').getByRole('status').filter({ hasText: 'Đang tải' });
      const block = loading.locator('div[aria-hidden="true"]');
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', look.sunken);
      release();
      await expect(rows(page)).toHaveCount(2);
      await expect(loading).toHaveCount(0);
    });

    test('hộp "Mở lại": Dialog surface bo 28 trên scrim; footer xếp dọc, "Mở lại" button-primary rộng hết ở trên, "Hủy" button-secondary rộng hết ở dưới', async ({
      page,
    }) => {
      await openAdmin(page);
      const name = 'CLB Bơi Lội Phú Nhuận';
      await resumeButton(page, name).click();
      const dialog = resumeDialog(page, name);
      await expect(dialog).toBeVisible();
      await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCSS('background-color', SCRIM_1213);
      await expect(dialog).toHaveCSS('background-color', look.surface);
      await expect(dialog).toHaveCSS('border-top-left-radius', '28px');
      const footer = dialog.locator('[data-slot="dialog-footer"]');
      await expect(footer).toHaveCSS('flex-direction', 'column');
      const confirm = dialog.getByRole('button', { name: 'Mở lại' });
      const cancel = dialog.getByRole('button', { name: 'Hủy' });
      await expect(confirm).toHaveCSS('background-color', look.brand);
      await expect(confirm).toHaveCSS('color', ON_BRAND_1213);
      await expect(cancel).toHaveCSS('background-color', look.surface);
      await expect(cancel).toHaveCSS('border-top-width', '1px');
      await expect(cancel).toHaveCSS('border-top-color', look.border);
      const f = await box1213(footer);
      const c = await box1213(confirm);
      const x = await box1213(cancel);
      expect([c.width, x.width]).toEqual([f.width, f.width]);
      expect(c.y + c.height).toBeLessThanOrEqual(x.y);
    });

    // Preset iPhone SE, Pixel 5 là máy cảm ứng: `(hover: hover)` không khớp nên biến thể `hover:` của Tailwind không bao giờ
    // áp. Đo hover trên ngữ cảnh có chuột.
    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('topbar: rê chuột lên menu tài khoản thì nền ink-border (hover của button-ghost trên mực)', async ({ page }) => {
        await openAdmin(page);
        expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true);
        const account = adminBar(page).getByRole('button', { name: /^Tài khoản:/ });
        await expect(account).toHaveCSS('background-color', TRANSPARENT_1213);
        await account.hover();
        await expect(account).toHaveCSS('background-color', INK_BORDER_1213);
        await expect(account).toHaveCSS('color', INK_FOREGROUND_1213);
      });
    });

    // Máy có thanh cuộn cổ điển (chiếm chỗ): thanh mực nằm ngoài `scrollbar-balance` của nội dung nên vẫn phủ từ x=0, và
    // tự mang `scrollbar-balance` nên cột của thanh lệch cùng cột nội dung. Chromium headless mặc định ẩn thanh cuộn
    // (`--hide-scrollbars`) và `launchOptions` không đặt được trong `describe` (buộc worker mới), nên test tự mở một
    // Chromium bỏ cờ đó, ngữ cảnh desktop có chuột (không `isMobile`, không cảm ứng). WebKit không bật lại được: chỉ Chromium.
    test.describe('thanh cuộn cổ điển', () => {
      test('1280: thanh mực từ x=0 rộng bằng clientWidth; wordmark thẳng eyebrow, nút giao diện thẳng mép phải main', async ({
        playwright,
        browserName,
      }, testInfo) => {
        test.skip(browserName !== 'chromium', 'Chỉ Chromium bật lại được thanh cuộn chiếm chỗ.');
        const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
        try {
          const context = await browser.newContext({
            baseURL: testInfo.project.use.baseURL,
            locale: 'vi-VN',
            timezoneId: 'America/New_York',
            viewport: DESKTOP,
            isMobile: false,
            hasTouch: false,
            colorScheme: scheme,
            reducedMotion: 'reduce',
          });
          const page = await context.newPage();
          await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
          await mockAdminApi(page, { suspended: seed() });
          await page.goto('/admin');
          await waitForHydration(page);
          await expect(rows(page)).toHaveCount(2);
          await page.addStyleTag({
            content: 'html{overflow-y:scroll} ::-webkit-scrollbar{width:15px} ::-webkit-scrollbar-thumb{background:#888}',
          });
          const { scrollbar, clientWidth } = await page.evaluate(() => ({
            scrollbar: window.innerWidth - document.documentElement.clientWidth,
            clientWidth: document.documentElement.clientWidth,
          }));
          expect(scrollbar).toBeGreaterThan(0);
          const b = await box1213(adminBar(page));
          expect([b.x, b.width]).toEqual([0, clientWidth]);
          const eyebrow = await box1213(page.getByRole('main').getByText('Quản trị Tingee', { exact: true }));
          expect((await box1213(homeLink(page))).x).toBe(eyebrow.x);
          const main = await box1213(page.getByRole('main'));
          const toggle = await box1213(themeButton(page));
          expect(toggle.x + toggle.width).toBe(main.x + main.width);
        } finally {
          await browser.close();
        }
      });
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-b:
//   - Quyết định 3: tab đang chọn được focus bằng bàn phím thì vòng 3px cách 3px đủ bốn cạnh, nằm trên vạch 4px (vạch
//     là `::after` `z-index` âm trong tab `isolate`); vạch vẫn hiện ở dải 1px giữa tab và vòng. Đo bằng điểm ảnh thật:
//     ở chế độ sáng vạch mực khác màu vòng `focus`, nên điểm ảnh phân biệt được; ở tối vạch và vòng cùng chanh.
//   - `forced-colors`: vạch tab đang chọn `CanvasText` (nền `::after` bị ép về `Canvas` nên mất vạch); chế độ thường
//     như cũ.
//   - "Đăng nhập" trên thanh mực khi `/me` lỗi: kiểu `outline` trên mực (nền trong, viền và chữ `ink-foreground`).
// ---------------------------------------------------------------------------------------------------------------

const RING_1214B = { light: hex('#4A6600'), dark: hex('#D2FF3F') } as const;
const INDICATOR_1214B = { light: hex('#111209'), dark: hex('#D2FF3F') } as const;
/** Độ dày viền 1.5px: Chromium làm tròn xuống px nguyên khi tính (1px), WebKit giữ 1.5px. */
const OUTLINE_BORDER_1214B: Record<string, string> = { chromium: '1px', webkit: '1.5px' };

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    });

    test('tab đang chọn, focus bàn phím: vòng 3px cách 3px đủ bốn cạnh, nằm trên vạch; vạch vẫn hiện ở dải 1px giữa tab và vòng', async ({
      page,
      browserName,
    }) => {
      await openAdmin(page);
      const current = tab(page, 'Tạm ngừng bán');
      await expect(current).toHaveAttribute('aria-selected', 'true');
      await expect(current).toHaveCSS('isolation', 'isolate');
      const indicator = await computed(current, ['z-index', 'position', 'height', 'background-color'], '::after');
      expect(indicator).toMatchObject({ 'z-index': '-10', position: 'absolute', height: '4px' });

      const alt = browserName === 'webkit' ? 'Alt+' : '';
      await current.focus();
      await page.keyboard.press(`${alt}Shift+Tab`);
      await page.keyboard.press(`${alt}Tab`);
      await expect(current).toBeFocused();
      await expect(current).toHaveCSS('outline-style', 'solid');
      await expect(current).toHaveCSS('outline-width', '3px');
      await expect(current).toHaveCSS('outline-offset', '3px');

      // Vòng chiếm 3–6px ngoài mép tab; vạch chiếm 2–6px dưới mép dưới. Điểm ảnh ở giữa mỗi cạnh, giữa bề dày vòng.
      const b = (await current.boundingBox())!;
      const midX = b.x + b.width / 2 - 0.5;
      const midY = b.y + b.height / 2 - 0.5;
      const ring = RING_1214B[scheme];
      const sides = {
        top: await pixel(page, midX, b.y - 5),
        right: await pixel(page, b.x + b.width + 4, midY),
        bottom: await pixel(page, midX, b.y + b.height + 4),
        left: await pixel(page, b.x - 5, midY),
      };
      for (const [side, color] of Object.entries(sides)) {
        expect(near(color, ring), `cạnh ${side} ${JSON.stringify(color)}`).toBe(true);
      }
      const band = await pixel(page, midX, b.y + b.height + 2);
      expect(near(band, INDICATOR_1214B[scheme]), `dải vạch ${JSON.stringify(band)}`).toBe(true);

      // Hết focus: vạch đủ 4px dưới tab.
      await current.blur();
      const below = await pixel(page, midX, b.y + b.height + 4);
      expect(near(below, INDICATOR_1214B[scheme]), `vạch ${JSON.stringify(below)}`).toBe(true);
    });

    test('forced-colors: vạch tab đang chọn CanvasText, tab khác không vạch; chế độ thường trước và sau như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await openAdmin(page);
      const current = tab(page, 'Tạm ngừng bán');
      const other = tab(page, 'Dead-letter');
      const indicators = async (props: string[]) => ({
        current: await computed(current, props, '::after'),
        other: await computed(other, props, '::after'),
      });
      const before = await indicators(['background-color', 'height', 'z-index']);

      await page.emulateMedia({ forcedColors: 'active' });
      const canvasText = await systemColor(page, 'CanvasText');
      await expect
        .poll(async () => (await indicators(['background-color'])).current['background-color'])
        .toBe(canvasText);
      expect((await indicators(['background-color'])).other['background-color']).toMatch(/^rgba\(\d+, \d+, \d+, 0\)$/);

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await indicators(['background-color', 'height', 'z-index'])).toEqual(before);
    });

    test('/me lỗi: "Đăng nhập" trên thanh mực kiểu outline (nền trong, viền và chữ ink-foreground), không phải mảng trắng secondary', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await mockIdentityApi(page, { 'GET /identity/me': () => apiError(500, 'INTERNAL_ERROR') });
      await mockAdminApi(page, { suspended: seed() });
      await page.goto('/admin');
      const bar = adminBar(page);
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      // `/me` 5xx được thử lại 2 lần (1 + 2 giây) trước khi coi là lỗi.
      const login = bar.getByRole('link', { name: 'Đăng nhập', exact: true });
      await expect(login).toBeVisible({ timeout: 10_000 });
      await expect(login).toHaveCSS('background-color', TRANSPARENT_1213);
      await expect(login).toHaveCSS('color', INK_FOREGROUND_1213);
      for (const side of ['top', 'right', 'bottom', 'left']) {
        await expect(login).toHaveCSS(`border-${side}-width`, OUTLINE_BORDER_1214B[browserName]!);
        await expect(login).toHaveCSS(`border-${side}-color`, INK_FOREGROUND_1213);
      }
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-c: khóa cuộn trên máy có thanh cuộn cổ điển (15px, Chromium tự launch bỏ `--hide-scrollbars` như test 12.13).
// Mở menu tài khoản thì Radix ẩn thanh cuộn và bù `margin-right` cho `body`; thanh mực Quản trị vẫn phủ hết bề rộng khung
// nhìn (mép phải là màu mực, không dải màu trang), nút trên thanh đứng yên.
// ---------------------------------------------------------------------------------------------------------------

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test('khóa cuộn, thanh cuộn cổ điển 15px (1280): mở menu tài khoản thì thanh mực phủ hết bề rộng, mép phải màu mực, nút trên thanh đứng yên', async ({
      playwright,
      browserName,
    }, testInfo) => {
      test.skip(browserName !== 'chromium', 'Chỉ Chromium bật lại được thanh cuộn chiếm chỗ.');
      const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
      try {
        const context = await browser.newContext({
          baseURL: testInfo.project.use.baseURL,
          locale: 'vi-VN',
          timezoneId: 'America/New_York',
          viewport: DESKTOP,
          isMobile: false,
          hasTouch: false,
          colorScheme: scheme,
          reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
        await mockAdminApi(page, { suspended: seed() });
        await page.goto('/admin');
        await waitForHydration(page);
        await expect(rows(page)).toHaveCount(2);
        await page.addStyleTag({
          content: 'body{min-height:200vh} ::-webkit-scrollbar{width:15px} ::-webkit-scrollbar-thumb{background:#888}',
        });
        // Menu modal ẩn phần còn lại khỏi cây a11y: tìm nút bằng CSS (nút đổi giao diện là nút cuối của thanh).
        const toggle = adminBar(page).locator('button').last();
        const account = adminBar(page).locator('button[aria-haspopup="menu"]');
        await expect(toggle).toHaveAccessibleName(/^Chuyển sang giao diện (sáng|tối)$/);
        await expect(account).toHaveAccessibleName(/^Tài khoản:/);
        const widths = () =>
          page.evaluate(() => ({ inner: window.innerWidth, client: document.documentElement.clientWidth }));
        const xw = async (locator: Locator) => {
          const b = await box1213(locator);
          return { x: b.x, width: b.width };
        };

        const before = await widths();
        expect(before.inner - before.client).toBe(15);
        expect(await xw(adminBar(page))).toEqual({ x: 0, width: before.client });
        const toggleBefore = await xw(toggle);
        const accountBefore = await xw(account);

        await account.click();
        await expect(page.getByRole('menu')).toBeVisible();
        await expect(page.locator('body')).toHaveAttribute('data-scroll-locked', /\d/);
        const after = await widths();
        expect(after.client).toBe(after.inner);
        expect(await xw(adminBar(page))).toEqual({ x: 0, width: after.inner });
        expect(await xw(toggle)).toEqual(toggleBefore);
        expect(await xw(account)).toEqual(accountBefore);
        for (const x of [after.inner - 2, after.inner - 14]) {
          const { r, g, b } = await pixel(page, x, 20);
          expect(`rgb(${r}, ${g}, ${b})`, `x=${x}`).toBe(LOOK_1213[scheme].ink);
        }

        await page.keyboard.press('Escape');
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked', /.*/);
        expect(await xw(adminBar(page))).toEqual({ x: 0, width: before.client });
      } finally {
        await browser.close();
      }
    });
  });
}
