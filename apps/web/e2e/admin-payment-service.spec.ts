import type { Page } from '@playwright/test';

import {
  adminIpNotAllowed,
  DEAD_LETTERS_KEY,
  mockAdminApi,
  resumeKey,
  SUSPENDED_KEY,
  type Gate,
  type SuspendedOrganization,
} from './admin-mock';
import { expect, test } from './fixtures';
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
