import type { Locator, Page } from '@playwright/test';

import { checkinEvent, mockCheckinApi } from './checkin-mock';
import {
  accentClipping,
  backdrop,
  computed,
  css,
  cssColor,
  near,
  PAINT_PROPS,
  pixel,
  ratio,
  rgbOf,
  systemColor,
} from './contrast';
import { expect, test, waitForHydration } from './fixtures';
import {
  apiError,
  EMAIL,
  me,
  memberMe,
  mockIdentityApi,
  signInThroughForm,
  unauthenticated,
  USER_ID,
  type Handler,
} from './identity-mock';
import {
  eventMembership,
  memberships,
  mockOrganizerApi,
  organization,
  ORG_ID,
  OTHER_ORG_ID,
  statusNotice,
} from './organizer-mock';

/*
 * Khung dashboard `/btc/[orgId]` (Story 2.1 phần B, UX-DR34) với API giả. Project Playwright là điện thoại 375px;
 * desktop và tablet đổi kích thước bằng `page.setViewportSize`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const OTHER_NAME = 'Giải Chạy Bộ Sáng';
const DESKTOP = { width: 1280, height: 800 };
const TABLET = { width: 900, height: 800 };

const base = `/btc/${ORG_ID}`;
const OWNER_SIDEBAR: [string, string][] = [
  ['Tổng quan', `${base}/tong-quan`],
  ['Sự kiện', base],
  ['Đơn hàng', `${base}/don-hang`],
  ['Cần xử lý', `${base}/can-xu-ly`],
  ['Thành viên', `${base}/thanh-vien`],
  ['Tài khoản nhận tiền', `${base}/tai-khoan-nhan-tien`],
];

async function openDashboard(
  page: Page,
  {
    path = base,
    orgOverrides = {},
    notices = [] as unknown[],
    /** Ghi đè hay thêm handler của API giả (vd. danh sách Sự kiện, số mục Cần xử lý). */
    handlers = {} as Record<string, Handler>,
  } = {},
) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(orgOverrides),
    [`GET /orgs/${ORG_ID}/notices`]: () => ({ status: 200, body: notices }),
    [`GET /orgs/${OTHER_ORG_ID}`]: () => organization({ id: OTHER_ORG_ID, name: OTHER_NAME }),
    [`GET /orgs/${ORG_ID}/payout-account`]: () => ({
      status: 200,
      body: {
        merchant: 'ready',
        accounts: [],
        platformPaused: false,
        paymentService: { status: 'active', reason: null, since: null, checkedAt: null },
      },
    }),
    [`GET /orgs/${ORG_ID}/members`]: () => ({
      status: 200,
      body: {
        members: [
          {
            id: '019a3b2c-0001-7abc-8def-0123456789ab',
            userId: USER_ID,
            role: 'owner',
            email: EMAIL,
            phone: null,
            name: '',
            joinedAt: '2026-10-29T01:02:03.000Z',
          },
        ],
      },
    }),
    'GET /me/memberships': () =>
      memberships([
        { organizationId: ORG_ID, name: ORG_NAME, role: 'owner' },
        { organizationId: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' },
      ]),
    ...handlers,
  });
  await page.goto(path);
  return calls;
}

const sidebar = (page: Page) => page.locator('[data-slot="dashboard-sidebar"]');
const sidebarLinks = (page: Page) => sidebar(page).getByRole('navigation', { name: 'Điều hướng BTC' }).getByRole('link');
const tabBar = (page: Page) => page.locator('[data-slot="bottom-tab-bar"]');
const switcher = (scope: Page | Locator) => scope.getByRole('button', { name: /Đổi BTC/ });
const moreSheet = (page: Page) => page.getByRole('dialog', { name: 'Thêm' });

async function names(links: Locator): Promise<[string | null, string | null][]> {
  return links.evaluateAll((els) => els.map((el) => [el.getAttribute('aria-label'), el.getAttribute('href')]));
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('desktop ≥ lg', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP);
  });

  test('Owner: sidebar đủ 6 mục theo thứ tự (Cài đặt BTC đang ẩn) và đúng URL, mục đang chọn có aria-current, không có tab bar', async ({
    page,
  }) => {
    await openDashboard(page);
    await expect(sidebar(page)).toBeVisible();
    await expect(sidebarLinks(page)).toHaveCount(6);
    expect(await names(sidebarLinks(page))).toEqual(OWNER_SIDEBAR);
    // Từ lg nhãn hiện cạnh icon.
    await expect(sidebar(page).getByText('Tài khoản nhận tiền', { exact: true })).toBeVisible();

    // Trang đích `/btc/{id}` là danh sách Sự kiện (mục thứ hai), không phải "Tổng quan".
    const events = sidebar(page).getByRole('link', { name: 'Sự kiện', exact: true });
    await expect(events).toHaveAttribute('aria-current', 'page');
    await expect(sidebar(page).locator('[aria-current="page"]')).toHaveCount(1);
    await expect(tabBar(page)).toBeHidden();

    await expect(switcher(sidebar(page))).toContainText(ORG_NAME);
    await expect(switcher(sidebar(page))).toContainText('Owner');
    await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();
    // Header chung ở đầu vùng nội dung.
    await expect(page.getByRole('link', { name: 'Tickee — Trang chủ' })).toBeVisible();
    await expect(page.getByRole('button', { name: `Tài khoản: ${EMAIL}` })).toBeVisible();
  });

  test('đổi BTC: liệt kê memberships (tên, vai), đánh dấu BTC hiện tại; chọn BTC khác → /btc/{B}', async ({ page }) => {
    await openDashboard(page, { path: `${base}/don-hang` });
    await switcher(sidebar(page)).click();
    const items = page.getByRole('menu').getByRole('menuitem');
    // Không có mục "Tạo BTC": BTC chỉ được tạo cùng lúc đăng ký tài khoản.
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText(ORG_NAME);
    await expect(items.nth(0)).toContainText('Owner');
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'true');
    await expect(items.nth(1)).toContainText(OTHER_NAME);
    await expect(items.nth(1)).toContainText('Owner');
    await expect(items.nth(1)).not.toHaveAttribute('aria-current', /.*/);

    await items.nth(1).click();
    await page.waitForURL(`**/btc/${OTHER_ORG_ID}`);
    await expect(sidebar(page).locator('[data-slot="organization-switcher-name"]')).toHaveText(OTHER_NAME);
    await expect(switcher(sidebar(page))).toContainText('Owner');
    await expect(page.getByRole('main').getByText(OTHER_NAME, { exact: true }).first()).toBeVisible();
    await expect(sidebar(page).getByRole('link', { name: 'Sự kiện', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('switcher không còn mục "Tạo BTC"', async ({ page }) => {
    await openDashboard(page);
    await switcher(sidebar(page)).click();
    await expect(page.getByRole('menuitem', { name: /Tạo BTC/ })).toHaveCount(0);
  });

  const RECONCILE: [string, Handler][] = [
    [
      'memberships cũ (tên khác)',
      () =>
        memberships([
          { organizationId: ORG_ID, name: 'Tên cũ', role: 'owner' },
          { organizationId: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' },
        ]),
    ],
    [
      'memberships thiếu BTC hiện tại',
      () => memberships([{ organizationId: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' }]),
    ],
    ['memberships lỗi 500', () => apiError(500, 'INTERNAL_ERROR')],
  ];
  for (const [label, membershipsHandler] of RECONCILE) {
    test(`switcher (${label}): BTC hiện tại lấy tên và vai từ GET /orgs/:orgId`, async ({ page }) => {
      await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
      await mockOrganizerApi(page, {
        [`GET /orgs/${ORG_ID}`]: () => organization({ name: 'Tên mới từ api' }),
        'GET /me/memberships': membershipsHandler,
      });
      await page.goto(base);
      // Lỗi 500: switcher chỉ hiện sau khi hết 2 lần thử lại (1s + 2s) và memberships báo lỗi; trước đó chưa biết có gì
      // để đổi nên chưa hiện.
      await expect(switcher(sidebar(page))).toContainText('Tên mới từ api', { timeout: 15_000 });
      await expect(switcher(sidebar(page))).toContainText('Owner');

      await switcher(sidebar(page)).click();
      const menu = page.getByRole('menu');
      const first = menu.getByRole('menuitem').first();
      await expect(first).toContainText('Tên mới từ api');
      await expect(first).toContainText('Owner');
      await expect(first).toHaveAttribute('aria-current', 'true');
      await expect(menu.locator('[aria-current]')).toHaveCount(1);
      await expect(menu).not.toContainText('Tên cũ');
      if (label === 'memberships lỗi 500') {
        // Hết 2 lần thử lại (1s + 2s) mới báo lỗi. Lỗi tải thì switcher vẫn hiện (không biết có BTC nào khác).
        await expect(menu.getByText('Chưa tải được danh sách BTC.')).toBeVisible({ timeout: 10_000 });
      } else {
        await expect(menu).toContainText(OTHER_NAME);
      }
    });
  }

  test('Owner chỉ có một BTC, không có Sự kiện được giao: không hiện switcher; điều hướng và tên BTC ở trang vẫn đủ', async ({
    page,
  }) => {
    await openDashboard(page, {
      handlers: { 'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]) },
    });
    await expect(sidebar(page).getByRole('navigation').getByRole('link')).toHaveCount(6);
    await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();
    await expect(switcher(sidebar(page))).toHaveCount(0);
    await expect(page.locator('[data-slot="organization-switcher"]')).toHaveCount(0);
    // Mục đầu tiên của sidebar là điều hướng, sát đệm trên của sidebar (không còn khoảng trống của ô đã ẩn).
    const side = (await sidebar(page).boundingBox())!;
    const nav = (await sidebar(page).getByRole('navigation').boundingBox())!;
    // 18px = đệm trên `py-4.5` của sidebar; dung sai dưới 1px cho làm tròn của WebKit.
    expect(Math.abs(nav.y - side.y - 18)).toBeLessThan(1);
  });

  test('bàn phím: Tab qua switcher và các mục, Enter mở, Esc đóng menu', async ({ page, browserName }) => {
    // Safari/WebKit mặc định chỉ Tab qua ô nhập và nút; tới link cần Option+Tab (như người dùng Safari bật sẵn).
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await openDashboard(page);
    await expect(switcher(sidebar(page))).toBeVisible();

    await switcher(sidebar(page)).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(switcher(sidebar(page))).toBeFocused();

    for (const [name] of OWNER_SIDEBAR.slice(0, 3)) {
      await page.keyboard.press(tab);
      await expect(sidebar(page).getByRole('link', { name, exact: true })).toBeFocused();
    }
    await page.keyboard.press('Enter');
    await page.waitForURL(`**${base}/don-hang`);
    await expect(sidebar(page).getByRole('link', { name: 'Đơn hàng' })).toHaveAttribute('aria-current', 'page');
  });

  test('bàn phím: Tab đầu tiên tới "Bỏ qua đến nội dung", Enter đưa focus vào nội dung', async ({ page, browserName }) => {
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await openDashboard(page);
    await expect(sidebar(page)).toBeVisible();

    await page.keyboard.press(tab);
    const skip = page.getByRole('link', { name: 'Bỏ qua đến nội dung' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });
});

test('tablet 900px: sidebar chỉ icon, mỗi mục có tên truy cập và tooltip là tên mục', async ({ page }) => {
  await page.setViewportSize(TABLET);
  await openDashboard(page);
  await expect(sidebar(page)).toBeVisible();
  expect((await sidebar(page).boundingBox())!.width).toBeLessThanOrEqual(64);
  await expect(tabBar(page)).toBeHidden();

  await expect(sidebarLinks(page)).toHaveCount(6);
  for (const [name] of OWNER_SIDEBAR) {
    const link = sidebar(page).getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link.getByText(name, { exact: true })).toBeHidden();
  }

  // Switcher chỉ còn avatar nhưng vẫn có tên truy cập.
  await expect(sidebar(page).locator('[data-slot="organization-switcher-name"]')).toBeHidden();
  await expect(switcher(sidebar(page))).toHaveAccessibleName(new RegExp(ORG_NAME));

  await sidebar(page).getByRole('link', { name: 'Đơn hàng', exact: true }).hover();
  await expect(page.locator('[data-slot="tooltip-content"]')).toBeVisible();
  await expect(page.locator('[data-slot="tooltip-content"]')).toContainText('Đơn hàng');
});

test.describe('điện thoại < md', () => {
  test('tab bar 4 mục cố định ở đáy; "Thêm" mở Sheet có các mục còn lại và switcher; Esc đóng', async ({ page }) => {
    await openDashboard(page);
    await expect(tabBar(page)).toBeVisible();
    await expect(sidebar(page)).toBeHidden();

    const cells = tabBar(page).getByRole('listitem');
    await expect(cells).toHaveCount(4);
    expect((await cells.allInnerTexts()).map((t) => t.trim())).toEqual(['Sự kiện', 'Cần xử lý', 'Quét vé', 'Thêm']);
    expect(await names(tabBar(page).getByRole('link'))).toEqual([
      [null, base],
      [null, `${base}/can-xu-ly`],
      [null, `${base}/quet-ve`],
    ]);
    await expect(tabBar(page).getByRole('link', { name: 'Sự kiện' })).toHaveAttribute('aria-current', 'page');

    const box = (await tabBar(page).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(64);
    expect(Math.round(box.y + box.height)).toBe(page.viewportSize()!.height);

    await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
    const sheet = moreSheet(page);
    await expect(sheet).toBeVisible();
    expect(await names(sheet.getByRole('link'))).toEqual([
      [null, `${base}/tong-quan`],
      [null, `${base}/don-hang`],
      [null, `${base}/thanh-vien`],
      [null, `${base}/tai-khoan-nhan-tien`],
    ]);
    await expect(sheet.getByRole('link')).toHaveText([
      'Tổng quan',
      'Đơn hàng',
      'Thành viên',
      'Tài khoản nhận tiền',
    ]);
    await expect(switcher(sheet)).toContainText(ORG_NAME);

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    // Chạm nút "Đóng", rồi chạm nền mờ phía trên Sheet.
    await tabBar(page).getByRole('button', { name: 'Thêm' }).tap();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Đóng' }).tap();
    await expect(sheet).toBeHidden();
    await tabBar(page).getByRole('button', { name: 'Thêm' }).tap();
    await expect(sheet).toBeVisible();
    await page.locator('[data-slot="sheet-overlay"]').tap({ position: { x: 20, y: 20 } });
    await expect(sheet).toBeHidden();
  });

  test('Sheet đóng khi đổi trang không qua Sheet (Back); "Thêm" có aria-current khi trang nằm trong Sheet', async ({
    page,
  }) => {
    await openDashboard(page);
    const more = tabBar(page).getByRole('button', { name: 'Thêm' });
    await expect(more).not.toHaveAttribute('aria-current', /.*/);
    await more.click();
    await moreSheet(page).getByRole('link', { name: 'Đơn hàng' }).click();
    await page.waitForURL(`**${base}/don-hang`);
    await expect(more).toHaveAttribute('aria-current', 'page');

    await more.click();
    await expect(moreSheet(page)).toBeVisible();
    await page.goBack();
    await page.waitForURL(`**${base}`);
    await expect(moreSheet(page)).toBeHidden();
    await expect(more).not.toHaveAttribute('aria-current', /.*/);
  });

  test('mục trong Sheet dẫn tới trang của mục, Sheet đóng, mục có aria-current', async ({ page }) => {
    await openDashboard(page);
    await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
    await moreSheet(page).getByRole('link', { name: 'Thành viên' }).click();
    await page.waitForURL(`**${base}/thanh-vien`);
    await expect(moreSheet(page)).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Thành viên', exact: true, level: 1 })).toBeVisible();

    await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
    await expect(moreSheet(page).getByRole('link', { name: 'Thành viên' })).toHaveAttribute('aria-current', 'page');
  });

  test('đổi BTC từ Sheet: về /btc/{B}, Sheet đóng, switcher hiện tên B', async ({ page }) => {
    await openDashboard(page);
    await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
    await switcher(moreSheet(page)).click();
    await page.getByRole('menuitem', { name: new RegExp(OTHER_NAME) }).click();
    await page.waitForURL(`**/btc/${OTHER_ORG_ID}`);
    await expect(moreSheet(page)).toBeHidden();
    await expect(page.getByRole('main').getByText(OTHER_NAME, { exact: true }).first()).toBeVisible();

    await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
    await expect(moreSheet(page).locator('[data-slot="organization-switcher-name"]')).toHaveText(OTHER_NAME);
  });

  test('bàn phím: Enter mở Sheet "Thêm", Esc đóng menu rồi đóng Sheet', async ({ page }) => {
    await openDashboard(page);
    const more = tabBar(page).getByRole('button', { name: 'Thêm' });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(moreSheet(page)).toBeVisible();

    await switcher(moreSheet(page)).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(moreSheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(moreSheet(page)).toBeHidden();
    await expect(more).toBeFocused();
  });

  test('375px nội dung dài: cuộn tới cuối, phần cuối trang không bị tab bar che', async ({ page }) => {
    // Tên BTC giờ là eyebrow 1 dòng (14/12/2026): trang trống thấp hơn, nên màn thấp hơn để vẫn phải cuộn.
    await page.setViewportSize({ width: 375, height: 360 });
    await openDashboard(page, {
      orgOverrides: { name: 'Câu lạc bộ cờ vua và cờ tướng thiếu niên phường Võ Thị Sáu quận Ba thành phố HCM 2026' },
    });
    const last = page.getByRole('link', { name: 'Tạo Sự kiện' });
    await expect(last).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const button = (await last.boundingBox())!;
    const bar = (await tabBar(page).boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
    // Không phần tử nào (tab bar) nằm đè lên nút cuối trang.
    const hit = await last.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2));
    });
    expect(hit).toBe(true);
  });
});

test('danh sách Sự kiện trống: "Tạo Sự kiện" → wizard bước 1, "Sự kiện" vẫn đang chọn', async ({ page }) => {
  await openDashboard(page);
  await expect(page.getByText('Chưa có Sự kiện nào.')).toBeVisible();
  // Story 12.3: nút chính trong empty-state Dashboard cỡ `sm`.
  await expect(page.getByRole('link', { name: 'Tạo Sự kiện' })).toHaveCSS('height', '40px');
  await page.getByRole('link', { name: 'Tạo Sự kiện' }).click();
  await page.waitForURL(`**${base}/su-kien/tao`);
  await expect(page.getByRole('heading', { name: 'Tạo Sự kiện' })).toBeVisible();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(tabBar(page).getByRole('link', { name: 'Sự kiện' })).toHaveAttribute('aria-current', 'page');
});

test('Cài đặt BTC (ẩn khỏi điều hướng, vẫn mở được bằng URL): trang tạm "Sắp có" trong khung, không mục nào có aria-current; Tổng quan, Đơn hàng và Cần xử lý là trang thật', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await openDashboard(page, { path: `${base}/cai-dat` });
  await expect(page.getByRole('heading', { name: 'Cài đặt', exact: true })).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toBeVisible();
  await expect(sidebar(page).getByRole('link', { name: 'Cài đặt', exact: true })).toHaveCount(0);
  await expect(sidebar(page).locator('[aria-current="page"]')).toHaveCount(0);

  // "Tổng quan" là trang thật (API giả mặc định: chưa có số liệu), không phải "Sắp có".
  await sidebar(page).getByRole('link', { name: 'Tổng quan', exact: true }).click();
  await page.waitForURL(`**${base}/tong-quan`);
  await expect(page.getByRole('heading', { name: 'Tổng quan', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByText('Chưa có số liệu bán vé.')).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(sidebar(page).getByRole('link', { name: 'Tổng quan' })).toHaveAttribute('aria-current', 'page');
  await expect(sidebar(page).locator('[aria-current="page"]')).toHaveCount(1);

  // "Đơn hàng" là trang thật (API giả mặc định: chưa có Đơn), không phải "Sắp có".
  await sidebar(page).getByRole('link', { name: 'Đơn hàng', exact: true }).click();
  await page.waitForURL(`**${base}/don-hang`);
  await expect(page.getByRole('heading', { name: 'Đơn hàng', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByText('Chưa có Đơn nào.')).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(sidebar(page).getByRole('link', { name: 'Đơn hàng' })).toHaveAttribute('aria-current', 'page');

  // Story 4.3: "Cần xử lý" là trang thật (hàng trống), không còn "Sắp có".
  await sidebar(page).getByRole('link', { name: 'Cần xử lý', exact: true }).click();
  await page.waitForURL(`**${base}/can-xu-ly`);
  await expect(page.getByRole('heading', { name: 'Cần xử lý', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByText('Không có gì cần xử lý.')).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(sidebar(page).getByRole('link', { name: 'Cần xử lý', exact: true })).toHaveAttribute('aria-current', 'page');

  // Story 5.3: "Quét vé" là trang chọn Sự kiện thật (API giả mặc định: chưa có Sự kiện nào), không còn "Sắp có".
  await page.setViewportSize({ width: 375, height: 667 });
  await tabBar(page).getByRole('link', { name: 'Quét vé' }).click();
  await page.waitForURL(`**${base}/quet-ve`);
  await expect(page.getByRole('heading', { name: 'Quét vé', level: 1 })).toBeVisible();
  await expect(page.getByText('Chưa có Sự kiện nào để quét.')).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(tabBar(page).getByRole('link', { name: 'Quét vé' })).toHaveAttribute('aria-current', 'page');
});

test.describe('tab "Quét vé": chọn Sự kiện để mở Màn quét', () => {
  const FUTURE_END = '2099-11-16T23:59:59+07:00';
  const PAST_END = '2026-01-01T23:59:59+07:00';
  const scanEventId = (n: number) => `019a3b2c-0e00-7abc-8def-${String(n).padStart(12, '0')}`;
  /** `EventSummary` của `GET /orgs/:id/events`. */
  const summary = (
    n: number,
    name: string,
    { status = 'published', startsAt = '2099-11-16T07:00:00+07:00', effectiveEndAt = FUTURE_END } = {},
  ) => ({
    id: scanEventId(n),
    slug: `su-kien-${n}`,
    name,
    status,
    startsAt,
    endsAt: startsAt,
    effectiveEndAt,
    imageUrl: null,
    payoutAccountId: null,
    payoutAccount: null,
  });
  /** Sự kiện không quét được: nháp, đã hủy, đã kết thúc. */
  const NOT_SCANNABLE = [
    summary(90, 'Giải còn nháp', { status: 'draft' }),
    summary(91, 'Giải đã hủy', { status: 'cancelled' }),
    summary(92, 'Giải đã kết thúc', { effectiveEndAt: PAST_END }),
  ];

  async function openScanTab(page: Page, events: unknown[] | (() => { status: number; body?: unknown })) {
    await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
    await mockOrganizerApi(page, {
      [`GET /orgs/${ORG_ID}`]: () => organization(),
      [`GET /orgs/${ORG_ID}/events`]: typeof events === 'function' ? events : () => ({ status: 200, body: events }),
    });
    await page.goto(base);
    await tabBar(page).getByRole('link', { name: 'Quét vé' }).click();
  }

  test('0 Sự kiện còn quét được (chỉ nháp, đã hủy, đã kết thúc): empty-state có link về "Sự kiện"', async ({ page }) => {
    await openScanTab(page, NOT_SCANNABLE);
    await page.waitForURL(`**${base}/quet-ve`);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Chưa có Sự kiện nào để quét.');
    for (const event of NOT_SCANNABLE) await expect(page.getByText(event.name)).toHaveCount(0);
    await empty.getByRole('link', { name: 'Về danh sách Sự kiện' }).click();
    await page.waitForURL((url) => url.pathname === base);
    await expect(tabBar(page).getByRole('link', { name: 'Sự kiện' })).toHaveAttribute('aria-current', 'page');
  });

  test('đúng 1 Sự kiện (published hoặc hidden, chưa kết thúc): chuyển thẳng tới Màn quét, Back không quay lại trang chọn', async ({
    page,
  }) => {
    await mockCheckinApi(page, {
      [`GET /checkin/events/${scanEventId(1)}`]: () => checkinEvent(scanEventId(1), 'Giải đang ẩn'),
    });
    await openScanTab(page, [...NOT_SCANNABLE, summary(1, 'Giải đang ẩn', { status: 'hidden' })]);
    await page.waitForURL((url) => url.pathname === `/events/${scanEventId(1)}`);
    await expect(page.getByRole('heading', { name: 'Giải đang ẩn' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bật camera' })).toBeVisible();
    await page.goBack();
    await page.waitForURL((url) => url.pathname === base);
  });

  test('từ 2 Sự kiện: danh sách theo giờ bắt đầu gần nhất, chạm một Sự kiện mở Màn quét của nó', async ({ page }) => {
    const now = Date.now();
    const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();
    const HOUR = 3_600_000;
    await mockCheckinApi(page, {
      [`GET /checkin/events/${scanEventId(2)}`]: () => checkinEvent(scanEventId(2), 'Giải đang diễn ra'),
    });
    await openScanTab(page, [
      summary(3, 'Giải tuần sau', { startsAt: iso(7 * 24 * HOUR) }),
      ...NOT_SCANNABLE,
      summary(2, 'Giải đang diễn ra', { startsAt: iso(-1 * HOUR), status: 'hidden' }),
      summary(4, 'Giải chiều nay', { startsAt: iso(3 * HOUR) }),
    ]);
    await page.waitForURL(`**${base}/quet-ve`);
    await expect(page.getByRole('heading', { name: 'Chọn Sự kiện để quét' })).toBeVisible();
    const cards = page.locator('[data-slot="scan-event-card"]');
    await expect(cards).toHaveCount(3);
    await expect(cards.locator('[data-slot="scan-event-name"]')).toHaveText(['Giải đang diễn ra', 'Giải chiều nay', 'Giải tuần sau']);
    await expect(cards.first()).toHaveAttribute('href', `/events/${scanEventId(2)}`);

    await cards.first().click();
    await page.waitForURL((url) => url.pathname === `/events/${scanEventId(2)}`);
    await expect(page.getByRole('heading', { name: 'Giải đang diễn ra' })).toBeVisible();
  });

  test('lỗi tải danh sách: banner "Thử lại" → tải lại được', async ({ page }) => {
    let failing = true;
    await openScanTab(page, () =>
      failing ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: [summary(1, 'Giải A'), summary(2, 'Giải B')] },
    );
    await page.waitForURL(`**${base}/quet-ve`);
    const banner = page.locator('main [data-slot="status-banner"]').filter({ hasText: 'Chưa tải được danh sách Sự kiện' });
    // Lỗi 5xx được thử lại 2 lần trước khi báo.
    await expect(banner).toBeVisible({ timeout: 15_000 });
    failing = false;
    await banner.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.locator('[data-slot="scan-event-card"]')).toHaveCount(2);
  });
});

test('Owner mở URL chỉ Owner (Tài khoản nhận tiền): trang thật, không bị chặn', async ({ page }) => {
  await openDashboard(page, { path: `${base}/tai-khoan-nhan-tien` });
  await expect(page.getByRole('heading', { name: 'Tài khoản nhận tiền', level: 1 })).toBeVisible();
  await expect(page.getByText('BTC chưa liên kết tài khoản ngân hàng nào.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Liên kết tài khoản ngân hàng' })).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Chỉ Owner xem được mục này.')).toHaveCount(0);
});

test('Owner mở Thành viên từ sidebar: trang Thành viên thật, mục đang chọn có aria-current', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openDashboard(page);
  await sidebar(page).getByRole('link', { name: 'Thành viên', exact: true }).click();
  await page.waitForURL(`**${base}/thanh-vien`);
  await expect(page.getByRole('heading', { name: 'Thành viên', level: 1 })).toBeVisible();
  // Trang Tài khoản Thành viên (Story 11.2); API giả mặc định chưa có route `member-accounts` → banner lỗi tải.
  await expect(page.locator('[data-slot="member-accounts"]')).toBeVisible();
  await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Chỉ Owner xem được mục này.')).toHaveCount(0);
  await expect(sidebar(page).getByRole('link', { name: 'Thành viên', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('lỗi tải BTC (5xx): banner "Chưa tải được BTC", không có điều hướng; "Thử lại" thành công thì có khung', async ({
  page,
}) => {
  let orgOk = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => (orgOk ? organization() : apiError(500, 'INTERNAL_ERROR')),
  });
  await page.goto(base);
  // Hết 2 lần thử lại (1s + 2s) mới báo lỗi.
  await expect(page.getByText('Chưa tải được BTC')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('navigation', { name: 'Điều hướng BTC' })).toHaveCount(0);

  orgOk = true;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('navigation', { name: 'Điều hướng BTC' })).toBeVisible();
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Chưa tải được BTC')).toHaveCount(0);
});

test('tải lại BTC ở nền bị 5xx khi đã có dữ liệu: giữ khung và trang', async ({ page }) => {
  let orgOk = true;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => (orgOk ? organization() : apiError(500, 'INTERNAL_ERROR')),
  });
  await page.goto(base);
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();
  const orgCalls = () => calls.filter((c) => c.path === `/orgs/${ORG_ID}`).length;
  expect(orgCalls()).toBe(1);

  // Dữ liệu quá `staleTime` (30s) rồi quay lại tab → TanStack Query tải lại, lần này lỗi (cả 2 lần thử lại).
  orgOk = false;
  await page.clock.setFixedTime(Date.now() + 60_000);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(orgCalls, { timeout: 10_000 }).toBe(4);
  await page.waitForTimeout(300);

  await expect(page.getByRole('navigation', { name: 'Điều hướng BTC' })).toBeVisible();
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Chưa tải được BTC')).toHaveCount(0);
});

test('tải lại BTC ở nền bị 401 → đăng nhập; đăng nhập OTP xong quay lại trang BTC, không bị đẩy về lần nữa', async ({
  page,
}) => {
  let signedIn = true;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-in': () => {
      signedIn = true;
      return { status: 200, body: { consentRequired: false } };
    },
  });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => (signedIn ? organization() : unauthenticated()),
  });
  await page.goto(base);
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();

  // Session hết hạn; quá `staleTime` rồi quay lại tab → tải lại nền nhận 401.
  signedIn = false;
  await page.clock.setFixedTime(Date.now() + 60_000);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);

  await signInThroughForm(page);
  await page.waitForURL(`**${base}`);
  await expect(page.getByRole('navigation', { name: 'Điều hướng BTC' })).toBeVisible();
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(base);
});

test('không phải thành viên (NOT_A_MEMBER): empty-state hiện có, không có điều hướng', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, { [`GET /orgs/${OTHER_ORG_ID}`]: () => apiError(403, 'NOT_A_MEMBER') });
  for (const size of [DESKTOP, { width: 375, height: 667 }]) {
    await page.setViewportSize(size);
    await page.goto(`/btc/${OTHER_ORG_ID}/don-hang`);
    await expect(page.getByText('Bạn không có quyền xem BTC này.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Điều hướng BTC' })).toHaveCount(0);
    await expect(sidebar(page)).toHaveCount(0);
    await expect(tabBar(page)).toHaveCount(0);
    await expect(page.getByText('Sắp có', { exact: true })).toHaveCount(0);
  }
});

test('401 ở trang con → đăng nhập kèm returnTo là trang đang mở (giữ query và hash)', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
  await mockOrganizerApi(page, { [`GET /orgs/${ORG_ID}`]: unauthenticated });
  await page.goto(`${base}/cai-dat?muc=lien-he#sdt`);
  await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(`${base}/cai-dat?muc=lien-he#sdt`)}`);
});

test('320px không cuộn ngang: trang Sự kiện, Sheet "Thêm" + switcher, trang tạm, Tổng quan, Đơn hàng và Thành viên', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openDashboard(page, {
    orgOverrides: { name: 'Một tên BTC rất dài để thử xuống dòng trên màn hình hẹp của điện thoại' },
  });
  await expect(page.getByText('Chưa có Sự kiện nào.')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
  await switcher(moreSheet(page)).click();
  await expect(page.getByRole('menu')).toBeVisible();
  // Story 12.3 (`popover-menu`): bo 20, viền 1px, không bóng; mục cao tối thiểu 40.
  await expect(page.getByRole('menu')).toHaveCSS('border-top-left-radius', '20px');
  await expect(page.getByRole('menu')).toHaveCSS('border-top-width', '1px');
  await expect(page.getByRole('menu')).toHaveCSS('box-shadow', 'none');
  await expect(page.getByRole('menu').getByRole('menuitem').first()).toHaveCSS('min-height', '40px');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const menu = (await page.getByRole('menu').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  for (const path of [`${base}/cai-dat`, `${base}/tong-quan`, `${base}/don-hang`, `${base}/thanh-vien`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  }
});

test('BTC bị khóa (Story 7.4-b): "Tạo Sự kiện" ở empty state tắt kèm lý do, không sang wizard; 320px không cuộn ngang', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openDashboard(page, {
    notices: [statusNotice('ORGANIZATION_LOCKED', { data: { reason: 'Nhiều báo cáo lừa đảo' } })],
  });
  await expect(page.getByText('Chưa có Sự kiện nào.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tạo Sự kiện' })).toHaveCount(0);
  const create = page.getByRole('button', { name: 'Tạo Sự kiện' });
  await expect(create).toBeDisabled();
  await expect(create).toHaveCSS('height', '40px');
  const reason = page.getByText('BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.');
  await expect(reason).toBeVisible();
  await expect(create).toHaveAttribute('aria-describedby', (await reason.getAttribute('id'))!);
  await create.click({ force: true });
  expect(new URL(page.url()).pathname).toBe(base);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.2: nút chính Dashboard là `button-primary` (chanh, chữ mực), vòng focus của nền (`focus`, tối `focus-dark`),
// không `focus-on-brand`; `bottom-tab-bar` là khối mực và không che phần tử được focus bằng bàn phím (SC 2.4.11).
// ---------------------------------------------------------------------------------------------------------------

/** Lùi một bước rồi Tab lại tới `target`, để focus là `:focus-visible`. WebKit chỉ Tab qua nút và link khi giữ Option. */
async function focusByKeyboard(page: Page, target: Locator, browserName: string) {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await target.focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  await expect(target).toBeFocused();
}

for (const [scheme, brand, ring] of [
  ['light', 'rgb(198, 241, 53)', 'rgb(74, 102, 0)'],
  ['dark', 'rgb(210, 255, 63)', 'rgb(210, 255, 63)'],
] as const) {
  test(`Story 12.2 (${scheme}): "Tạo Sự kiện" và "Tiếp" là button-primary chanh chữ mực; vòng focus của nền`, async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openDashboard(page);
    const create = page.getByRole('link', { name: 'Tạo Sự kiện' });
    await expect(create).toHaveCSS('background-color', brand);
    await expect(create).toHaveCSS('color', 'rgb(17, 18, 9)');
    await focusByKeyboard(page, create, browserName);
    await expect(create).toHaveCSS('outline-color', ring);

    await create.click();
    await page.waitForURL(`**${base}/su-kien/tao`);
    const next = page.getByRole('button', { name: 'Tiếp' });
    await expect(next).toHaveCSS('background-color', brand);
    await expect(next).toHaveCSS('color', 'rgb(17, 18, 9)');
    await focusByKeyboard(page, next, browserName);
    await expect(next).toHaveCSS('outline-style', 'solid');
    await expect(next).toHaveCSS('outline-width', '3px');
    await expect(next).toHaveCSS('outline-offset', '3px');
    await expect(next).toHaveCSS('outline-color', ring);
  });
}

test('Story 12.2: 390px, tab bar là khối mực (vòng focus-on-ink); scroll-padding-bottom 70px nên phần tử focus bằng bàn phím và vòng focus không bị che', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 360 });
  await openDashboard(page, {
    orgOverrides: { name: 'Câu lạc bộ cờ vua và cờ tướng thiếu niên phường Võ Thị Sáu quận Ba thành phố HCM 2026' },
  });
  await expect(tabBar(page)).toBeVisible();
  await expect(tabBar(page)).toHaveAttribute('data-surface', 'ink');
  // `tab-bar-height` 64 + safe-area (0 trên máy test) + 6px cho vòng focus (dày 3px, cách 3px; Quyết định 7).
  await expect(page.locator('html')).toHaveCSS('scroll-padding-bottom', '70px');

  const tab = tabBar(page).getByRole('link', { name: 'Sự kiện' });
  await focusByKeyboard(page, tab, browserName);
  await expect(tab).toHaveCSS('outline-color', 'rgb(198, 241, 53)');

  // Đặt "Tạo Sự kiện" nằm sau tab bar (vẫn trong khung nhìn), focus phần tử đứng trước nó mà không cuộn, rồi Tab.
  const create = page.getByRole('link', { name: 'Tạo Sự kiện' });
  await expect(create).toBeVisible();
  const hidden = await create.evaluate((target) => {
    const tabbable = [
      ...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea'),
    ].filter((el) => el.getClientRects().length > 0 && !el.closest('[data-slot="bottom-tab-bar"]'));
    const before = tabbable[tabbable.indexOf(target as HTMLElement) - 1]!;
    const top = target.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top - (window.innerHeight - 30));
    before.focus({ preventScroll: true });
    const rect = target.getBoundingClientRect();
    const bar = document.querySelector('[data-slot="bottom-tab-bar"]')!.getBoundingClientRect();
    return rect.bottom > bar.top && rect.top < window.innerHeight;
  });
  expect(hidden).toBe(true);
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(create).toBeFocused();
  const covered = await page.evaluate(() => {
    const focused = document.activeElement!.getBoundingClientRect();
    const bar = document.querySelector('[data-slot="bottom-tab-bar"]')!.getBoundingClientRect();
    return { top: focused.top, bottom: focused.bottom, barTop: bar.top };
  });
  expect(covered.top).toBeGreaterThanOrEqual(0);
  // Cả vòng focus (tràn 6px dưới phần tử) nằm trên thanh.
  expect(covered.bottom + 6).toBeLessThanOrEqual(covered.barTop);

  // Từ `md` không có tab bar: không chừa scroll-padding.
  await page.setViewportSize(DESKTOP);
  await expect(page.locator('html')).toHaveCSS('scroll-padding-bottom', 'auto');
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.8: khung Dashboard "Mực & Chanh". Topbar mực (`data-surface="ink"`) tràn khung, nằm trên sidebar; sidebar nền
// surface, mục chọn pill chanh, vòng focus của nền (mục hoãn 12.2 Triage #16); badge sidebar mực chữ chanh; switcher có
// khung viền; tab bar mực có pill chanh sau icon; page-heading `h2`/`h1` có phần mảnh cùng dòng; `scroll-padding-top` dưới
// topbar (mục hoãn 12.2 Triage #3, #19). Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const SHELL_PALETTE = {
  light: {
    ink: 'rgb(17, 18, 9)',
    inkAccent: 'rgb(198, 241, 53)',
    brand: 'rgb(198, 241, 53)',
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    hover: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    /** Vòng focus của nền sáng (`focus`) và trên mực (`focus-on-ink`). */
    focus: 'rgb(74, 102, 0)',
    focusOnInk: 'rgb(198, 241, 53)',
    /** Viền dưới topbar: sáng trong suốt (thanh cao như ở tối), tối `ink-border`. */
    barEdge: 'rgba(0, 0, 0, 0)',
    /** Badge sidebar: sáng pill mực chữ chanh, không viền; tối nền `hover-dark`, viền 1px `input-border-dark`. */
    badge: { bg: 'rgb(17, 18, 9)', fg: 'rgb(198, 241, 53)', border: '0px', borderColor: null },
  },
  dark: {
    ink: 'rgb(21, 23, 15)',
    inkAccent: 'rgb(210, 255, 63)',
    brand: 'rgb(210, 255, 63)',
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    hover: 'rgb(43, 46, 34)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    focus: 'rgb(210, 255, 63)',
    focusOnInk: 'rgb(210, 255, 63)',
    barEdge: 'rgb(43, 46, 34)',
    badge: { bg: 'rgb(43, 46, 34)', fg: 'rgb(210, 255, 63)', border: '1px', borderColor: 'rgb(106, 110, 96)' },
  },
} as const;
/** Dùng chung hai chế độ: chữ, chữ phụ, viền trên khối mực; chữ trên chanh (`on-brand`). */
const INK_FOREGROUND = 'rgb(243, 245, 234)';
const INK_MUTED = 'rgb(166, 170, 151)';
const INK_BORDER = 'rgb(43, 46, 34)';
const ON_BRAND = 'rgb(17, 18, 9)';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
/** Ô-liu (`brand-text`, `focus` sáng): trên mực chỉ 2.86:1, cấm. */
const OLIVE = 'rgb(74, 102, 0)';

const headerBar = (page: Page) => page.locator('[data-slot="dashboard-header-bar"]');
const accountButton = (page: Page) => headerBar(page).getByRole('button', { name: `Tài khoản: ${EMAIL}` });
const themeToggle = (page: Page) => headerBar(page).getByRole('button', { name: /^Chuyển sang giao diện (sáng|tối)$/ });
const sidebarBadge = (page: Page) => sidebar(page).locator('[data-slot="nav-badge"]');
const tabBadge = (page: Page) => tabBar(page).locator('[data-slot="nav-badge"]');

/** Bo góc đủ làm pill: bán kính ≥ nửa chiều cao. */
const isPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
/** `content` của `::before` (vạch trái / vạch trên cũ): không vẽ thì `none` (hoặc `normal`). */
const beforeContent = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el, '::before').content);

/** `EventSummary` của `GET /orgs/:id/events`: Sự kiện sắp diễn ra, đang mở bán. */
const shellEvent = (n: number) => ({
  id: `019a3b2c-0e12-7abc-8def-${String(n).padStart(12, '0')}`,
  slug: `giai-so-${n}`,
  name: `Giải số ${n}`,
  status: 'published',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T07:00:00+07:00',
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
});
/** Chín thẻ Sự kiện: trang đủ dài để cuộn ở 1280px. */
const MANY_EVENTS: Record<string, Handler> = {
  [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: Array.from({ length: 9 }, (_, i) => shellEvent(i + 1)) }),
};
const REVIEW_THREE: Record<string, Handler> = {
  [`GET /orgs/${ORG_ID}/review-items/summary`]: () => ({ status: 200, body: { openCount: 3 } }),
};

/** Tài khoản Thành viên (Story 11.1) của BTC `ORG_ID`, được giao một Sự kiện với bộ Soát vé. */
const MEMBER_EVENT_ID = '019a3b2c-0a01-7abc-8def-0123456789ab';
async function openAsMemberAccount(page: Page, organizationName = ORG_NAME) {
  await mockIdentityApi(page, { 'GET /identity/me': () => memberMe() });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships(
        [],
        [eventMembership(MEMBER_EVENT_ID, ['checkin.scan', 'checkin.lookup'], { organizationName })],
      ),
  });
  await page.goto(base);
}

/**
 * Màu nền, chữ, xoay của mọi phần tử đang hiện trong khung (topbar, sidebar, tab bar), kèm phần tử đó có nằm trong khối
 * mực, trong mục đang chọn (`aria-current="page"`) hay trong `nav-badge` không.
 */
const frameStyles = (page: Page) =>
  page.evaluate(() => {
    const roots = [
      ...document.querySelectorAll(
        '[data-slot="dashboard-header-bar"], [data-slot="dashboard-sidebar"], [data-slot="bottom-tab-bar"]',
      ),
    ];
    return roots.flatMap((root) =>
      [root, ...root.querySelectorAll('*')]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => {
          const style = getComputedStyle(el);
          // Ma trận `transform` có thành phần b, c khác 0 là có xoay (hay nghiêng).
          const matrix = /^matrix\(([^)]+)\)$/.exec(style.transform)?.[1]?.split(',').map(Number);
          return {
            node: `${el.tagName.toLowerCase()}${el.getAttribute('data-slot') ? `[${el.getAttribute('data-slot')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 24)}"`,
            bg: style.backgroundColor,
            color: style.color,
            onInk: el.closest('[data-surface="ink"]') !== null,
            selected: el.closest('[aria-current="page"]') !== null,
            badge: el.closest('[data-slot="nav-badge"]') !== null,
            rotated: style.rotate !== 'none' || (matrix !== undefined && (matrix[1] !== 0 || matrix[2] !== 0)),
          };
        }),
    );
  });

for (const scheme of ['light', 'dark'] as const) {
  const c = SHELL_PALETTE[scheme];

  test.describe(`Story 12.8 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('topbar 1280: khối mực tràn khung từ x=0, nằm trên sidebar, header cao 60 + viền dưới 1px, padding ngang 24; vẫn dính đỉnh, sidebar dính ngay dưới', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 600 });
      await openDashboard(page, { handlers: MANY_EVENTS });
      await expect(page.locator('[data-slot="event-card"]')).toHaveCount(9);
      const bar = headerBar(page);
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      await expect(bar).toHaveCSS('background-color', c.ink);
      await expect(bar).toHaveCSS('position', 'sticky');
      await expect(bar).toHaveCSS('top', '0px');
      await expect(bar).toHaveCSS('padding-left', '24px');
      await expect(bar).toHaveCSS('padding-right', '24px');
      await expect(bar).toHaveCSS('border-bottom-width', '1px');
      await expect(bar).toHaveCSS('border-bottom-color', c.barEdge);
      await expect(bar).toHaveCSS('box-shadow', 'none');
      expect((await bar.getByRole('banner').boundingBox())!.height).toBe(60);
      const box = (await bar.boundingBox())!;
      expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 1280, 61]);

      // Thanh nằm trên sidebar: mép trên sidebar bằng mép dưới thanh, sidebar bắt đầu ở x=0 dưới thanh.
      const side = (await sidebar(page).boundingBox())!;
      expect([side.x, side.y]).toEqual([0, 61]);
      await expect(sidebar(page)).toHaveCSS('top', '61px');
      expect(side.height).toBe(600 - 61);

      // Cuộn hết trang: thanh vẫn ở đỉnh, tràn ngang; sidebar vẫn ngay dưới thanh.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
      await expect.poll(async () => (await bar.boundingBox())!.y).toBe(0);
      expect((await bar.boundingBox())!.width).toBe(1280);
      expect((await sidebar(page).boundingBox())!.y).toBe(61);
    });

    test('topbar: logo chanh, chữ wordmark ink-foreground; menu tài khoản button-ghost sm không nền ép; nút giao diện tròn 40 viền ink-border, cách mép phải 24; vòng focus-on-ink; không muted hay ô-liu trên thanh', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const bar = headerBar(page);
      const home = bar.getByRole('link', { name: 'Tickee — Trang chủ' });
      await expect(home.locator('[data-slot="logo-mark"]')).toHaveCSS('color', c.inkAccent);
      await expect(home.getByText('tickee', { exact: true })).toHaveCSS('color', INK_FOREGROUND);

      const account = accountButton(page);
      await expect(account).toBeVisible();
      await expect(account).toHaveCSS('background-color', TRANSPARENT);
      await expect(account).toHaveCSS('color', INK_FOREGROUND);
      await expect(account).toHaveCSS('font-size', '14px');
      expect((await account.boundingBox())!.height).toBe(40);
      expect(await isPill(account)).toBe(true);

      const toggle = themeToggle(page);
      await expect(toggle).toHaveCSS('background-color', TRANSPARENT);
      await expect(toggle).toHaveCSS('color', INK_FOREGROUND);
      await expect(toggle).toHaveCSS('border-top-width', '1px');
      await expect(toggle).toHaveCSS('border-top-color', INK_BORDER);
      expect(await isPill(toggle)).toBe(true);
      const t = (await toggle.boundingBox())!;
      expect([t.width, t.height]).toEqual([40, 40]);
      expect(t.x + t.width).toBe(1280 - 24);

      for (const target of [home, account, toggle]) {
        await focusByKeyboard(page, target, browserName);
        await expect(target).toHaveCSS('outline-color', c.focusOnInk);
        await expect(target).toHaveCSS('outline-width', '3px');
        await expect(target).toHaveCSS('outline-offset', '3px');
      }
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

      // Không biến `:root` nào lọt vào thanh: chữ `muted` (2.85:1) hay ô-liu (2.86:1) trên mực.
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
        scheme === 'light' ? [SHELL_PALETTE.light.muted, OLIVE] : [OLIVE],
      );
      expect(leaked).toEqual([]);
    });

    test('menu tài khoản trên topbar: portal theo theme app (nền surface, không data-surface ink); Esc đóng và trả focus về nút', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const account = accountButton(page);
      await account.focus();
      await page.keyboard.press('Enter');
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      await expect(menu).toHaveCSS('background-color', c.surface);
      await expect(menu).toHaveCSS('color', c.text);
      expect(await menu.evaluate((el) => el.closest('[data-surface]') === null)).toBe(true);
      await expect(menu.getByRole('menuitem', { name: 'Đổi mật khẩu' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(account).toBeFocused();
    });

    test('Shift+Tab lên phần tử đã cuộn qua: phần tử và vòng focus nằm dưới topbar (scroll-padding-top 60 + 1 + 6)', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: 1280, height: 600 });
      await openDashboard(page, { handlers: MANY_EVENTS });
      await expect(page.locator('[data-slot="event-card"]')).toHaveCount(9);
      await expect(page.locator('html')).toHaveCSS('scroll-padding-top', '67px');

      // Đặt "Tạo Sự kiện" (cạnh tiêu đề) nằm dưới thanh, focus phần tử đứng sau nó (thẻ Sự kiện đầu) mà không cuộn, rồi
      // Shift+Tab.
      const create = page.getByRole('main').getByRole('link', { name: 'Tạo Sự kiện' });
      const hidden = await create.evaluate((target) => {
        const tabbable = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter(
          (el) => el.tabIndex >= 0 && el.getClientRects().length > 0,
        );
        const next = tabbable[tabbable.indexOf(target as HTMLElement) + 1]!;
        window.scrollTo(0, target.getBoundingClientRect().top + window.scrollY - 30);
        next.focus({ preventScroll: true });
        const rect = target.getBoundingClientRect();
        const bar = document.querySelector('[data-slot="dashboard-header-bar"]')!.getBoundingClientRect();
        return rect.top < bar.bottom && rect.bottom > 0;
      });
      expect(hidden).toBe(true);
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');
      await expect(create).toBeFocused();
      const { top, barBottom } = await page.evaluate(() => ({
        top: document.activeElement!.getBoundingClientRect().top,
        barBottom: document.querySelector('[data-slot="dashboard-header-bar"]')!.getBoundingClientRect().bottom,
      }));
      expect(barBottom).toBe(61);
      // Cả vòng focus (tràn 6px trên phần tử) nằm dưới thanh.
      expect(top - 6).toBeGreaterThanOrEqual(barBottom);
    });

    test('sidebar 1280: nền surface rộng 248, viền phải, padding 18×14; mục pill 42 body-sm 500 icon muted; mục chọn pill chanh chữ và icon on-brand 700, không vạch trái; vòng focus của nền', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      const side = sidebar(page);
      await expect(side).toHaveCSS('background-color', c.surface);
      await expect(side).toHaveCSS('border-right-width', '1px');
      await expect(side).toHaveCSS('border-right-color', c.border);
      await expect(side).toHaveCSS('padding-top', '18px');
      await expect(side).toHaveCSS('padding-left', '14px');
      await expect(side).toHaveCSS('padding-right', '14px');
      expect((await side.boundingBox())!.width).toBe(248);

      const current = side.getByRole('link', { name: 'Sự kiện', exact: true });
      await expect(current).toHaveAttribute('aria-current', 'page');
      await expect(current).toHaveAttribute('data-active', 'true');
      await expect(current).toHaveCSS('background-color', c.brand);
      await expect(current).toHaveCSS('color', ON_BRAND);
      await expect(current).toHaveCSS('font-weight', '700');
      await expect(current.locator('svg')).toHaveCSS('color', ON_BRAND);
      expect(['none', 'normal']).toContain(await beforeContent(current));

      for (const [name] of OWNER_SIDEBAR) {
        const link = side.getByRole('link', { name, exact: true });
        expect((await link.boundingBox())!.height).toBe(42);
        await expect(link).toHaveCSS('font-size', '14px');
        expect(await isPill(link)).toBe(true);
        if (name === 'Sự kiện') continue;
        await expect(link).not.toHaveAttribute('aria-current', /.*/);
        await expect(link).toHaveCSS('background-color', TRANSPARENT);
        await expect(link).toHaveCSS('color', c.text);
        await expect(link).toHaveCSS('font-weight', '500');
        await expect(link.locator('svg')).toHaveCSS('color', c.muted);
      }

      // Mục hoãn 12.2 Triage #16: sidebar nền sáng nên vòng là `focus` (tối `focus-dark`), không ô-liu trên mực.
      for (const target of [current, side.getByRole('link', { name: 'Đơn hàng', exact: true }), switcher(side)]) {
        await focusByKeyboard(page, target, browserName);
        await expect(target).toHaveCSS('outline-color', c.focus);
        await expect(target).toHaveCSS('outline-width', '3px');
        await expect(target).toHaveCSS('outline-offset', '3px');
      }
    });

    // Preset iPhone SE, Pixel 5 là máy cảm ứng: `(hover: hover)` không khớp nên biến thể `hover:` của Tailwind không bao giờ
    // áp. Đo hover trên ngữ cảnh có chuột.
    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('sidebar: rê chuột lên mục chưa chọn thì nền hover; mục chọn giữ chanh', async ({ page }) => {
        await page.setViewportSize(DESKTOP);
        await openDashboard(page);
        expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true);
        const orders = sidebar(page).getByRole('link', { name: 'Đơn hàng', exact: true });
        await expect(orders).toHaveCSS('background-color', TRANSPARENT);
        await orders.hover();
        await expect(orders).toHaveCSS('background-color', c.hover);
        const current = sidebar(page).getByRole('link', { name: 'Sự kiện', exact: true });
        await current.hover();
        await expect(current).toHaveCSS('background-color', c.brand);
        await expect(orders).toHaveCSS('background-color', TRANSPARENT);
      });
    });

    test('sidebar 900: chỉ icon, rộng ≤ 64, nền surface; mục chọn pill chanh icon on-brand; switcher chỉ ô logo, không khung', async ({
      page,
    }) => {
      await page.setViewportSize(TABLET);
      await openDashboard(page);
      const side = sidebar(page);
      await expect(side).toBeVisible();
      await expect(side).toHaveCSS('background-color', c.surface);
      expect((await side.boundingBox())!.width).toBeLessThanOrEqual(64);
      const current = side.getByRole('link', { name: 'Sự kiện', exact: true });
      await expect(current).toHaveAttribute('aria-current', 'page');
      await expect(current).toHaveCSS('background-color', c.brand);
      await expect(current.locator('svg')).toHaveCSS('color', ON_BRAND);
      await expect(current.getByText('Sự kiện', { exact: true })).toBeHidden();
      expect(['none', 'normal']).toContain(await beforeContent(current));

      const button = switcher(side);
      await expect(button).toHaveCSS('border-top-width', '0px');
      await expect(button).toHaveCSS('background-color', TRANSPARENT);
      const avatar = button.locator('[data-slot="organization-avatar"]');
      const a = (await avatar.boundingBox())!;
      expect([a.width, a.height]).toEqual([34, 34]);
      await expect(avatar).toHaveCSS('background-color', c.sunken);
      await expect(button.locator('[data-slot="organization-switcher-name"]')).toBeHidden();
      // Vòng focus của nút (tràn 6px) nằm trong sidebar.
      const b = (await button.boundingBox())!;
      const s = (await side.boundingBox())!;
      expect(b.x - 6).toBeGreaterThanOrEqual(s.x);
      expect(b.x + b.width + 6).toBeLessThanOrEqual(s.x + s.width);
    });

    test('badge "Cần xử lý" (3 mục): sidebar pill mực chữ chanh (tối nền hover-dark viền input-border-dark); tab bar giữ chanh chữ mực, viền màu thanh', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page, { handlers: REVIEW_THREE });
      const badge = sidebarBadge(page);
      await expect(badge).toHaveText('3');
      await expect(badge).toHaveAttribute('aria-hidden', 'true');
      await expect(badge).toHaveCSS('background-color', c.badge.bg);
      await expect(badge).toHaveCSS('color', c.badge.fg);
      await expect(badge).toHaveCSS('border-top-width', c.badge.border);
      if (c.badge.borderColor) await expect(badge).toHaveCSS('border-top-color', c.badge.borderColor);
      expect((await badge.boundingBox())!.height).toBe(18);
      await expect(sidebar(page).getByRole('link', { name: 'Cần xử lý, 3 mục', exact: true })).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      const tab = tabBadge(page);
      await expect(tab).toHaveText('3');
      await expect(tab).toHaveCSS('background-color', c.brand);
      await expect(tab).toHaveCSS('color', ON_BRAND);
      await expect(tab).toHaveCSS('box-shadow', new RegExp(`${c.ink.replace(/[()]/g, '\\$&')} 0px 0px 0px 2px`));
      expect((await tab.boundingBox())!.height).toBe(18);
      await expect(tabBar(page).getByRole('link', { name: 'Cần xử lý, 3 mục', exact: true })).toBeVisible();
    });

    test('switcher 1280 và trong Sheet "Thêm": khung viền 1px bo 20 padding 10×12, ô logo 34 nền sunken bo 12, tên label, vai caption muted', async ({
      page,
    }) => {
      const expectFramed = async (button: Locator) => {
        await expect(button).toHaveCSS('border-top-width', '1px');
        await expect(button).toHaveCSS('border-top-color', c.border);
        await expect(button).toHaveCSS('border-top-left-radius', '20px');
        await expect(button).toHaveCSS('padding-top', '10px');
        await expect(button).toHaveCSS('padding-left', '12px');
        await expect(button).toHaveCSS('background-color', TRANSPARENT);
        const avatar = button.locator('[data-slot="organization-avatar"]');
        const a = (await avatar.boundingBox())!;
        expect([a.width, a.height]).toEqual([34, 34]);
        await expect(avatar).toHaveCSS('background-color', c.sunken);
        await expect(avatar).toHaveCSS('border-top-left-radius', '12px');
        await expect(avatar).toHaveCSS('color', c.text);
        const name = button.locator('[data-slot="organization-switcher-name"]');
        await expect(name).toHaveText(ORG_NAME);
        await expect(name).toHaveCSS('font-size', '14px');
        await expect(name).toHaveCSS('font-weight', '600');
        await expect(name).toHaveCSS('color', c.text);
        const role = button.getByText('Owner', { exact: true });
        await expect(role).toHaveCSS('font-size', '12px');
        await expect(role).toHaveCSS('color', c.muted);
      };

      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      await expectFramed(switcher(sidebar(page)));

      await page.setViewportSize({ width: 390, height: 844 });
      await tabBar(page).getByRole('button', { name: 'Thêm' }).click();
      await expect(moreSheet(page)).toBeVisible();
      await expectFramed(switcher(moreSheet(page)));
      // Mục trong Sheet giữ như code.
      await expect(moreSheet(page).getByRole('link', { name: 'Đơn hàng' })).toHaveCSS('font-size', '14px');
    });

    test('Tài khoản Thành viên: nút "Sự kiện được giao" cùng khung switcher, vòng focus của nền; tên BTC có " — " thì phần sau mảnh cùng dòng trong h1', async ({
      page,
      browserName,
    }) => {
      const name = 'CLB Cờ Vua — Quận 3';
      await page.setViewportSize(DESKTOP);
      await openAsMemberAccount(page, name);
      const header = sidebar(page).locator('[data-slot="member-account-header"]');
      await expect(header).toBeVisible();
      const picker = header.locator('[data-slot="assigned-event-picker"]');
      await expect(picker).toHaveAccessibleName('Sự kiện được giao');
      await expect(picker).toHaveCSS('border-top-width', '1px');
      await expect(picker).toHaveCSS('border-top-color', c.border);
      await expect(picker).toHaveCSS('border-top-left-radius', '20px');
      await expect(picker).toHaveCSS('padding-top', '10px');
      await expect(picker).toHaveCSS('padding-left', '12px');
      await expect(picker).toHaveCSS('background-color', TRANSPARENT);
      await expect(picker).toHaveCSS('color', c.text);
      const avatar = header.locator('[data-slot="organization-avatar"]');
      await expect(avatar).toHaveCSS('background-color', c.sunken);
      await expect(header.locator('[data-slot="organization-switcher-name"]')).toHaveText(name);
      await focusByKeyboard(page, picker, browserName);
      await expect(picker).toHaveCSS('outline-color', c.focus);

      // `page-heading` của Thành viên: eyebrow "Ban tổ chức", h1 là tên BTC; phần sau " — " là span 300 cùng dòng.
      const h1 = page.getByRole('heading', { level: 1, name });
      await expect(h1).toHaveCSS('font-size', '40px');
      await expect(h1).toHaveCSS('font-weight', '700');
      expect(await h1.evaluate((el) => el.textContent)).toBe(name);
      const light = h1.locator('span');
      await expect(light).toHaveCount(1);
      await expect(light).toHaveText('— Quận 3');
      await expect(light).toHaveCSS('font-weight', '300');
      await expect(light).toHaveCSS('font-size', '40px');
      await expect(light).toHaveCSS('display', 'inline');
      await expect(h1).toHaveCSS('overflow', 'visible');
      // Cùng dòng: h1 một dòng (44px) ở 1280.
      expect((await h1.boundingBox())!.height).toBe(44);
    });

    test('khung chờ (memberships đang tải): topbar mực vẫn hiện; chỗ giữ sidebar nền surface có viền phải, không nháy mực', async ({
      page,
    }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.setViewportSize(DESKTOP);
      await openDashboard(page, {
        handlers: {
          'GET /me/memberships': async () => {
            await held;
            return memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]);
          },
        },
      });
      await expect(page.locator('[role="status"][aria-busy="true"]')).toBeVisible();
      await expect(sidebar(page)).toHaveCount(0);
      const bar = headerBar(page);
      await expect(bar).toBeVisible();
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      await expect(bar).toHaveCSS('background-color', c.ink);
      expect((await bar.boundingBox())!.height).toBe(61);

      const placeholder = page.locator('[data-slot="dashboard-header-bar"] + div > div[aria-hidden="true"]').first();
      await expect(placeholder).toHaveCSS('background-color', c.surface);
      await expect(placeholder).toHaveCSS('border-right-width', '1px');
      await expect(placeholder).toHaveCSS('border-right-color', c.border);
      const p = (await placeholder.boundingBox())!;
      expect([p.x, p.y, p.width]).toEqual([0, 61, 248]);
      // Ngoài topbar không có nền mực (ở tối `ink-dark` trùng `surface-dark`, nên chỉ xét ở sáng).
      if (scheme === 'light') {
        const inkOutsideBar = await page.evaluate(
          (ink) =>
            [...document.body.querySelectorAll('*')].filter(
              (el) =>
                getComputedStyle(el).backgroundColor === ink && !el.closest('[data-slot="dashboard-header-bar"]'),
            ).length,
          c.ink,
        );
        expect(inkOutsideBar).toBe(0);
      }

      release();
      await expect(sidebar(page)).toBeVisible();
      // Chỉ một BTC: sidebar không có switcher (29/12/2026).
      await expect(switcher(sidebar(page))).toHaveCount(0);
    });

    test('tab bar 390: khối mực cao đúng 64 ở cả hai chế độ (viền trên tối nằm trên ul), tới mép dưới, chữ và icon ink-muted; mục chọn chữ ink-accent 600, pill chanh 52×30 sau icon on-brand, không vạch trên; scroll-padding-bottom 70', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openDashboard(page);
      const bar = tabBar(page);
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      await expect(bar).toHaveCSS('background-color', c.ink);
      // Viền trên 1px của chế độ tối nằm trên hàng `ul` (border-box, cao `tab-bar-height`), không cộng vào thanh: thanh
      // (safe-area 0 ở đây) cao đúng 64 ở cả hai chế độ, khớp `scroll-padding-bottom` 64 + 6.
      await expect(bar).toHaveCSS('border-top-width', '0px');
      const row = bar.locator('ul').first();
      await expect(row).toHaveCSS('border-top-width', scheme === 'dark' ? '1px' : '0px');
      if (scheme === 'dark') await expect(row).toHaveCSS('border-top-color', INK_BORDER);
      const box = (await bar.boundingBox())!;
      expect(box.height).toBe(64);
      expect((await row.boundingBox())!.height).toBe(64);
      expect(Math.round(box.y + box.height)).toBe(844);
      await expect(page.locator('html')).toHaveCSS('scroll-padding-bottom', '70px');

      const current = bar.getByRole('link', { name: 'Sự kiện' });
      await expect(current).toHaveAttribute('aria-current', 'page');
      await expect(current).toHaveCSS('color', c.inkAccent);
      await expect(current).toHaveCSS('font-weight', '600');
      expect(['none', 'normal']).toContain(await beforeContent(current));
      const pill = current.locator('[data-slot="tab-pill"]');
      const p = (await pill.boundingBox())!;
      expect([p.width, p.height]).toEqual([52, 30]);
      await expect(pill).toHaveCSS('background-color', c.brand);
      await expect(current.locator('svg')).toHaveCSS('color', ON_BRAND);
      // Icon nằm giữa pill.
      const icon = (await current.locator('svg').boundingBox())!;
      expect(icon.x - p.x).toBe(14);
      expect(icon.y - p.y).toBe(3);

      for (const name of ['Cần xử lý', 'Quét vé']) {
        const tab = bar.getByRole('link', { name });
        await expect(tab).toHaveCSS('color', INK_MUTED);
        await expect(tab).toHaveCSS('font-weight', '400');
        await expect(tab.locator('[data-slot="tab-pill"]')).toHaveCSS('background-color', TRANSPARENT);
        await expect(tab.locator('svg')).toHaveCSS('color', INK_MUTED);
      }
      const more = bar.getByRole('button', { name: 'Thêm' });
      await expect(more).toHaveCSS('color', INK_MUTED);

      // Trang nằm trong Sheet: "Thêm" là mục chọn, có pill chanh.
      await more.click();
      await moreSheet(page).getByRole('link', { name: 'Đơn hàng' }).click();
      await page.waitForURL(`**${base}/don-hang`);
      await expect(more).toHaveAttribute('aria-current', 'page');
      await expect(more).toHaveCSS('color', c.inkAccent);
      await expect(more.locator('[data-slot="tab-pill"]')).toHaveCSS('background-color', c.brand);
      await expect(current).toHaveCSS('color', INK_MUTED);
    });

    test('page-heading: breadcrumb kiểu eyebrow muted; h1 40px từ md, 28px dưới md, wrap-break-word, không overflow hidden; tên không " — " một nét', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page, { path: `${base}/tong-quan` });
      const h1 = page.getByRole('heading', { level: 1, name: 'Tổng quan' });
      await expect(h1).toHaveCSS('font-size', '40px');
      await expect(h1).toHaveCSS('line-height', '44px');
      await expect(h1).toHaveCSS('font-weight', '700');
      await expect(h1).toHaveCSS('font-family', /Bricolage/);
      await expect(h1).toHaveCSS('overflow-wrap', 'break-word');
      await expect(h1).toHaveCSS('overflow', 'visible');
      await expect(h1.locator('span')).toHaveCount(0);
      // Chỗ eyebrow là breadcrumb (29/12/2026): cùng kiểu chữ eyebrow muted; tên BTC là link về trang chủ BTC, mục cuối
      // là trang hiện tại (không link, màu chữ chính).
      const crumbs = h1.locator('xpath=preceding-sibling::nav');
      await expect(crumbs).toHaveAttribute('aria-label', 'Đường dẫn');
      await expect(crumbs).toHaveCSS('font-size', '12px');
      await expect(crumbs).toHaveCSS('font-weight', '700');
      await expect(crumbs).toHaveCSS('color', c.muted);
      await expect(crumbs.getByRole('listitem')).toHaveText([ORG_NAME, 'Tổng quan']);
      const orgLink = crumbs.getByRole('link', { name: ORG_NAME, exact: true });
      await expect(orgLink).toHaveAttribute('href', base);
      await expect(orgLink).toHaveCSS('color', c.muted);
      // Vùng bấm của link phủ ra ngoài chữ (`::after`, cao 40px): điểm cách mép trên chữ 10px vẫn là link.
      const linkBox = (await orgLink.boundingBox())!;
      expect(
        await page.evaluate(
          ([x, y]) => document.elementFromPoint(x!, y!)?.closest('a')?.getAttribute('href'),
          [linkBox.x + linkBox.width / 2, linkBox.y - 10],
        ),
      ).toBe(base);
      const current = crumbs.locator('[aria-current="page"]');
      await expect(current).toHaveText('Tổng quan');
      await expect(crumbs.getByRole('link')).toHaveCount(1);
      await expect(crumbs.locator('svg').first()).toHaveAttribute('aria-hidden', 'true');
      // Khối tiêu đề vẫn cao như khi là một dòng eyebrow: 16 + 4 + 44.
      expect(Math.abs((await h1.boundingBox())!.y - (await crumbs.boundingBox())!.y - 20)).toBeLessThan(1);

      await page.setViewportSize({ width: 767, height: 800 });
      await expect(h1).toHaveCSS('font-size', '28px');
      await expect(h1).toHaveCSS('line-height', '34px');
      await page.setViewportSize({ width: 768, height: 800 });
      await expect(h1).toHaveCSS('font-size', '40px');
    });

    test('quét khung 390 và 1280: không nền stage-line, không ô-liu trên mực, nền chanh chỉ ở mục chọn và badge, không phần tử xoay', async ({
      page,
    }) => {
      await openDashboard(page, { handlers: REVIEW_THREE });
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(width === 390 ? tabBadge(page) : sidebarBadge(page)).toHaveText('3');
        const styles = await frameStyles(page);
        expect(styles.length).toBeGreaterThan(10);
        // Ở tối `hover-dark` của badge sidebar trùng giá trị `ink-border`: đó là màu AC chọn cho badge, không phải `stage-line`.
        expect(styles.filter((s) => s.bg === INK_BORDER && !(scheme === 'dark' && s.badge)).map((s) => s.node)).toEqual([]);
        expect(styles.filter((s) => s.onInk && (s.color === OLIVE || s.bg === OLIVE)).map((s) => s.node)).toEqual([]);
        expect(styles.filter((s) => s.bg === c.brand && !s.selected && !s.badge).map((s) => s.node)).toEqual([]);
        expect(styles.filter((s) => s.rotated).map((s) => s.node)).toEqual([]);
      }
    });

    test('320px: không cuộn ngang; topbar vừa một hàng, email cắt truncate, nút giao diện trong khung nhìn', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 667 });
      await openDashboard(page);
      const account = accountButton(page);
      await expect(account).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      expect((await headerBar(page).getByRole('banner').boundingBox())!.height).toBe(60);
      expect(await account.locator('.truncate').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      const t = (await themeToggle(page).boundingBox())!;
      expect(t.x + t.width).toBeLessThanOrEqual(320 - 16);
      await expect(headerBar(page)).toHaveCSS('padding-left', '16px');
    });

    test('"Bỏ qua đến nội dung": Tab đầu tiên, nằm trong hộp topbar mực, vòng focus-on-ink (không ô-liu của nền sáng)', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openDashboard(page);
      await expect(sidebar(page)).toBeVisible();
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      const skip = page.getByRole('link', { name: 'Bỏ qua đến nội dung' });
      await expect(skip).toBeFocused();
      await expect(skip).toHaveCSS('outline-color', c.focusOnInk);
      await expect(skip).toHaveCSS('outline-width', '3px');
      const k = (await skip.boundingBox())!;
      const b = (await headerBar(page).boundingBox())!;
      expect(k.x).toBeGreaterThanOrEqual(b.x);
      expect(k.y).toBeGreaterThanOrEqual(b.y);
      expect(k.x + k.width).toBeLessThanOrEqual(b.x + b.width);
      expect(k.y + k.height).toBeLessThanOrEqual(b.y + b.height);
    });

    // Nhánh `!access` cũng nằm trong `ShellFrame`: empty-state bảo mở BTC "từ menu tài khoản", nên topbar (có menu đó)
    // phải hiện. Cùng API giả với các test NOT_A_MEMBER và "Chưa tải được BTC" ở trên.
    test('không phải thành viên (NOT_A_MEMBER): vẫn có topbar mực với menu tài khoản', async ({ page }) => {
      await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
      await mockOrganizerApi(page, { [`GET /orgs/${OTHER_ORG_ID}`]: () => apiError(403, 'NOT_A_MEMBER') });
      for (const size of [DESKTOP, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await page.goto(`/btc/${OTHER_ORG_ID}/don-hang`);
        await expect(page.getByText('Bạn không có quyền xem BTC này.')).toBeVisible();
        await expect(headerBar(page)).toBeVisible();
        await expect(headerBar(page)).toHaveAttribute('data-surface', 'ink');
        await expect(headerBar(page)).toHaveCSS('background-color', c.ink);
        await expect(accountButton(page)).toBeVisible();
      }
    });

    test('lỗi tải BTC (5xx, "Chưa tải được BTC"): vẫn có topbar mực với menu tài khoản', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
      await mockOrganizerApi(page, { [`GET /orgs/${ORG_ID}`]: () => apiError(500, 'INTERNAL_ERROR') });
      await page.goto(base);
      // Hết 2 lần thử lại (1s + 2s) mới báo lỗi.
      await expect(page.getByText('Chưa tải được BTC')).toBeVisible({ timeout: 10_000 });
      await expect(headerBar(page)).toBeVisible();
      await expect(headerBar(page)).toHaveAttribute('data-surface', 'ink');
      await expect(headerBar(page)).toHaveCSS('background-color', c.ink);
      await expect(accountButton(page)).toBeVisible();
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: Quét vé chọn Sự kiện, trang tạm `/cai-dat` (`ComingSoon`), khung không quyền (`OwnerOnly`) và `/btc`
// không có BTC theo "Mực & Chanh": thẻ và `empty-state` trong thẻ bo `rounded.xl`, nền surface, hairline; tên thẻ `h3`;
// dòng ngày `brand-text` (Quyết định B, 20/12/2026); `/btc` giữ `empty-state` không thẻ trong khung một cột như code.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1212 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brand: 'rgb(198, 241, 53)',
    brandText: 'rgb(74, 102, 0)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brand: 'rgb(210, 255, 63)',
    brandText: 'rgb(210, 255, 63)',
  },
} as const;
const hairline1212 = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const scanEvent1212 = (n: number, name: string, startsAt = '2099-11-16T07:00:00+07:00') => ({
  id: `019a3b2c-0e21-7abc-8def-${String(n).padStart(12, '0')}`,
  slug: `quet-${n}`,
  name,
  status: 'published',
  startsAt,
  endsAt: startsAt,
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
});
/** Thẻ `empty-state` của Dashboard: nền surface, bo 24, hairline. */
async function expectCardEmptyState(state: Locator, look: (typeof LOOK_1212)[keyof typeof LOOK_1212]) {
  await expect(state).toHaveCSS('background-color', look.surface);
  await expect(state).toHaveCSS('border-top-left-radius', '24px');
  await expect(state).toHaveCSS('box-shadow', hairline1212(look.border));
}
/** Thành viên Sự kiện của `ORG_ID` với bộ quyền `permissions`. */
async function openAsEventMember(page: Page, path: string, permissions: readonly string[]) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships([], [eventMembership(MEMBER_EVENT_ID, permissions, { organizationId: ORG_ID, organizationName: ORG_NAME })]),
  });
  await page.goto(path);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1212[scheme];

  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(DESKTOP);
    });

    test('Quét vé, từ 2 Sự kiện: scan-event-card surface bo 24 hairline; tên h3 20/28 600; ngày body-sm brand-text tabular là dòng màu nhấn duy nhất', async ({
      page,
    }) => {
      await openDashboard(page, {
        path: `${base}/quet-ve`,
        handlers: {
          [`GET /orgs/${ORG_ID}/events`]: () => ({
            status: 200,
            body: [scanEvent1212(1, 'Giải sáng thứ bảy'), scanEvent1212(2, 'Giải chiều chủ nhật', '2099-11-17T15:00:00+07:00')],
          }),
        },
      });
      const cards = page.locator('[data-slot="scan-event-card"]');
      await expect(cards).toHaveCount(2);
      for (const item of await cards.all()) {
        await expect(item).toHaveCSS('background-color', look.surface);
        await expect(item).toHaveCSS('border-top-left-radius', '24px');
        await expect(item).toHaveCSS('box-shadow', hairline1212(look.border));
        const name = item.locator('[data-slot="scan-event-name"]');
        await expect(name).toHaveCSS('font-size', '20px');
        await expect(name).toHaveCSS('line-height', '28px');
        await expect(name).toHaveCSS('font-weight', '600');
        const date = item.locator('[data-slot="scan-event-name"] + span');
        await expect(date).toHaveCSS('font-size', '14px');
        await expect(date).toHaveCSS('color', look.brandText);
        expect(await date.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
        const accented = await item.evaluate(
          (el, wanted) =>
            [...el.querySelectorAll('*')].filter(
              (node) =>
                [...node.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent!.trim() !== '') &&
                getComputedStyle(node).color === wanted,
            ).length,
          look.brandText,
        );
        expect(accented).toBe(1);
      }
    });

    test('Quét vé: khối tải bo 24 nền sunken; không còn Sự kiện quét được → empty-state trong thẻ bo 24, "Về danh sách Sự kiện" button-primary sm', async ({
      page,
    }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await openDashboard(page, {
        path: `${base}/quet-ve`,
        handlers: {
          [`GET /orgs/${ORG_ID}/events`]: async () => {
            await held;
            return { status: 200, body: [] };
          },
        },
      });
      await expect(page.getByRole('heading', { name: 'Quét vé', level: 1 })).toBeVisible();
      const skeleton = page.getByRole('main').locator('[aria-busy="true"]').filter({ hasText: 'Đang tải' });
      const blocks = skeleton.locator('div[aria-hidden="true"]');
      await expect(blocks).toHaveCount(2);
      for (const block of await blocks.all()) {
        await expect(block).toHaveCSS('border-top-left-radius', '24px');
        await expect(block).toHaveCSS('background-color', look.sunken);
      }
      release();

      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Chưa có Sự kiện nào để quét.');
      await expectCardEmptyState(state, look);
      const back = state.getByRole('link', { name: 'Về danh sách Sự kiện' });
      await expect(back).toHaveCSS('background-color', look.brand);
      await expect(back).toHaveCSS('height', '40px');
    });

    test('/cai-dat: trang tạm "Sắp có" là empty-state trong thẻ surface bo 24 hairline', async ({ page }) => {
      await openDashboard(page, { path: `${base}/cai-dat` });
      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Sắp có');
      await expectCardEmptyState(state, look);
    });

    test('OwnerOnly không quyền: "Chỉ Owner xem được mục này." và "Bạn chưa được cấp quyền cho mục này." trong thẻ surface bo 24 hairline; "Về danh sách Sự kiện" button-secondary', async ({
      page,
    }) => {
      await openAsEventMember(page, `${base}/tai-khoan-nhan-tien`, ['checkin.scan', 'checkin.lookup']);
      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Chỉ Owner xem được mục này.');
      await expectCardEmptyState(state, look);
      const back = state.getByRole('link', { name: 'Về danh sách Sự kiện' });
      await expect(back).toHaveCSS('background-color', look.surface);
      await expect(back).toHaveCSS('border-top-color', look.border);

      await openAsEventMember(page, `${base}/quet-ve`, ['orders.view']);
      await expect(state).toContainText('Bạn chưa được cấp quyền cho mục này.');
      await expectCardEmptyState(state, look);
    });

    test('/btc không có BTC: empty-state không thẻ (nền trong, không bo, không hairline), header thường không topbar mực, khung một cột như code', async ({
      page,
    }) => {
      await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
      await mockOrganizerApi(page);
      await page.goto('/btc');
      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toBeVisible();
      await expect(state).toHaveCSS('background-color', TRANSPARENT);
      await expect(state).toHaveCSS('border-top-left-radius', '0px');
      await expect(state).toHaveCSS('box-shadow', 'none');
      await expect(page.locator('[data-slot="dashboard-header-bar"]')).toHaveCount(0);
      await expect(sidebar(page)).toHaveCount(0);
      expect((await page.getByRole('main').boundingBox())!.width).toBeLessThanOrEqual(480);
      // `SiteHeader` thường (không `compact`): wordmark về trang chủ, menu tài khoản, cao tối thiểu 72.
      const header = page.getByRole('banner');
      await expect(header).toHaveCount(1);
      await expect(header).toBeVisible();
      await expect(header.getByRole('link', { name: 'Tickee — Trang chủ' })).toBeVisible();
      await expect(header.getByRole('button', { name: /^Tài khoản:/ })).toBeVisible();
      await expect(header).toHaveCSS('min-height', '72px');
    });

    test('khung dashboard đang tải quyền (giữ memberships): khối tải bo 24 nền sunken; tải xong → sidebar', async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await openDashboard(page, {
        handlers: {
          'GET /me/memberships': async () => {
            await held;
            return memberships([
              { organizationId: ORG_ID, name: ORG_NAME, role: 'owner' },
              { organizationId: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' },
            ]);
          },
        },
      });
      const loading = page.getByRole('main').locator('[aria-busy="true"]').filter({ hasText: 'Đang tải' });
      const block = loading.locator('div[aria-hidden="true"]').last();
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', look.sunken);
      await expect(block).toHaveCSS('height', '128px');
      release();
      await expect(sidebar(page)).toBeVisible();
      await expect(loading).toHaveCount(0);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.13: thanh mực của Dashboard tách ra `InkTopbar` (dùng chung với topbar Quản trị Tingee). Topbar Dashboard giữ
// đúng style tính toán như 12.8: `data-surface="ink"`, nền mực, dính đỉnh, cao 61 (header 60 + viền dưới 1px), padding
// ngang 16 dưới `md` rồi 24 từ `md`.
// ---------------------------------------------------------------------------------------------------------------

for (const scheme of ['light', 'dark'] as const) {
  const c = SHELL_PALETTE[scheme];

  test.describe(`Story 12.13 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('topbar Dashboard sau khi tách InkTopbar: data-surface ink, nền mực, dính đỉnh z 30, cao 61 (header 60 + viền 1px), padding ngang 16 dưới md, 24 từ md', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await openDashboard(page);
      const bar = headerBar(page);
      const home = bar.getByRole('link', { name: 'Tickee — Trang chủ' });
      await expect(bar).toHaveAttribute('data-surface', 'ink');
      await expect(bar).toHaveCSS('background-color', c.ink);
      await expect(bar).toHaveCSS('position', 'sticky');
      await expect(bar).toHaveCSS('top', '0px');
      await expect(bar).toHaveCSS('z-index', '30');
      await expect(bar).toHaveCSS('border-bottom-width', '1px');
      await expect(bar).toHaveCSS('border-bottom-color', c.barEdge);
      await expect(home).toBeVisible();
      for (const [viewport, padding] of [
        [{ width: 390, height: 800 }, '16px'],
        [{ width: 768, height: 800 }, '24px'],
        [DESKTOP, '24px'],
      ] as const) {
        await page.setViewportSize(viewport);
        await expect(bar).toHaveCSS('padding-left', padding);
        await expect(bar).toHaveCSS('padding-right', padding);
        // Làm tròn tới px: WebKit trả lệch dưới pixel.
        expect(Math.round((await bar.getByRole('banner').boundingBox())!.height)).toBe(60);
        const box = (await bar.boundingBox())!;
        expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([0, 0, viewport.width, 61]);
      }
      await expect(home.locator('[data-slot="logo-mark"]')).toHaveCSS('color', c.inkAccent);
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-b:
//   - Quyết định 1: sidebar `md`–`lg` (chỉ icon), chế độ sáng, mục đang chọn giữ nền chanh và thêm viền mực trong 2px
//     (`foreground`): mép so với `surface` ≥ 3:1. Từ `lg` (còn chữ đậm) và ở chế độ tối không đổi.
//   - `forced-colors`: mục chọn nền `Highlight`, chữ và icon `HighlightText`; chế độ thường không đổi.
//   - "Đăng nhập" trên thanh mực (khách: `/me` 401, trước khi bị đẩy về trang đăng nhập): kiểu `outline` trên mực (nền
//     trong, viền 1.5px và chữ `ink-foreground`, hover nền `ink-border`), không phải mảng trắng `secondary`.
// Tỉ lệ tương phản tính bằng `e2e/contrast.ts`.
// ---------------------------------------------------------------------------------------------------------------

/** Các lớp bóng thấy được (bỏ lớp trong suốt Tailwind ghép sẵn). */
const shadowLayers1214b = (value: string) =>
  value
    .split(/,(?![^(]*\))/)
    .map((layer) => layer.trim())
    .filter((layer) => layer !== 'none' && !layer.startsWith('rgba(0, 0, 0, 0)'));

/** Độ dày viền 1.5px: Chromium làm tròn xuống px nguyên khi tính (1px), WebKit giữ 1.5px. */
const OUTLINE_BORDER_1214B = { chromium: '1px', webkit: '1.5px' } as Record<string, string>;

for (const scheme of ['light', 'dark'] as const) {
  const c = SHELL_PALETTE[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('sidebar mục đang chọn: 900px sáng có viền mực trong 2px (mép so với surface ≥ 3:1); 1280px và chế độ tối không viền', async ({
      page,
    }) => {
      await page.setViewportSize(TABLET);
      await openDashboard(page);
      const current = sidebar(page).getByRole('link', { name: 'Sự kiện', exact: true });
      const other = sidebar(page).getByRole('link', { name: 'Đơn hàng', exact: true });
      await expect(current).toHaveAttribute('aria-current', 'page');
      await expect(current).toHaveCSS('background-color', c.brand);
      const at900 = shadowLayers1214b((await computed(current, ['box-shadow']))['box-shadow']);
      expect(shadowLayers1214b((await computed(other, ['box-shadow']))['box-shadow'])).toEqual([]);
      if (scheme === 'light') {
        expect(at900).toEqual([`${c.text} 0px 0px 0px 2px inset`]);
        // Màu đọc từ phần tử: nền sidebar, nền chanh của mục, màu viền trong `box-shadow` tính toán.
        const surface = await cssColor(sidebar(page), 'background-color');
        const fill = await cssColor(current, 'background-color');
        const ring = rgbOf(at900[0]!);
        // Chanh trên nền sidebar chỉ 1.31:1; viền mực 18.85:1.
        expect(ratio(fill, surface)).toBe(1.31);
        expect(ratio(ring, surface)).toBe(18.85);
        // Điểm ảnh thật ở giữa cạnh trái: trong mép là viền mực, ngoài mép là nền sidebar.
        const b = (await current.boundingBox())!;
        const y = b.y + b.height / 2 - 0.5;
        const edge = await pixel(page, b.x + 0.5, y);
        const outside = await pixel(page, b.x - 3, y);
        expect(near(edge, ring), `viền ${JSON.stringify(edge)}`).toBe(true);
        expect(near(outside, surface), `ngoài ${JSON.stringify(outside)}`).toBe(true);
        expect(ratio(edge, outside)).toBeGreaterThanOrEqual(3);
      } else {
        expect(at900).toEqual([]);
      }

      await page.setViewportSize(DESKTOP);
      await expect(current.getByText('Sự kiện', { exact: true })).toBeVisible();
      await expect(current).toHaveCSS('background-color', c.brand);
      await expect(current).toHaveCSS('font-weight', '700');
      expect(shadowLayers1214b((await computed(current, ['box-shadow']))['box-shadow'])).toEqual([]);
    });

    test('forced-colors: mục sidebar đang chọn nền Highlight, chữ và icon HighlightText (1280 và 900); chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      for (const size of [DESKTOP, TABLET]) {
        await page.setViewportSize(size);
        await openDashboard(page);
        const current = sidebar(page).getByRole('link', { name: 'Sự kiện', exact: true });
        const icon = current.locator('svg').first();
        await expect(current).toHaveCSS('background-color', c.brand);
        const before = { link: await computed(current, PAINT_PROPS), icon: await computed(icon, ['color']) };

        await page.emulateMedia({ forcedColors: 'active' });
        const highlightText = await systemColor(page, 'HighlightText');
        await expect(current).toHaveCSS('background-color', await systemColor(page, 'Highlight'));
        await expect(current).toHaveCSS('color', highlightText);
        await expect(icon).toHaveCSS('color', highlightText);

        await page.emulateMedia({ forcedColors: 'none' });
        expect({ link: await computed(current, PAINT_PROPS), icon: await computed(icon, ['color']) }).toEqual(before);
      }
    });

    test('forced-colors, 375: tab đang chọn của bottom-tab-bar có pill nền Highlight, icon HighlightText (tab khác không); mục đang chọn trong Sheet "Thêm" nền Highlight, chữ và icon HighlightText; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await openDashboard(page);
      const pillOf = (name: string) => tabBar(page).getByRole('link', { name, exact: true }).locator('[data-slot="tab-pill"]');
      const current = pillOf('Sự kiện');
      const other = pillOf('Quét vé');
      await expect(tabBar(page).getByRole('link', { name: 'Sự kiện', exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(current).toHaveCSS('background-color', c.brand);
      const tabTargets = [current, current.locator('svg').first(), other];
      const tabSnapshot = () => Promise.all(tabTargets.map((target) => computed(target, PAINT_PROPS)));
      const tabsBefore = await tabSnapshot();

      await page.emulateMedia({ forcedColors: 'active' });
      const highlight = await systemColor(page, 'Highlight');
      const highlightText = await systemColor(page, 'HighlightText');
      await expect(current).toHaveCSS('background-color', highlight);
      await expect(current).toHaveCSS('color', highlightText);
      await expect(current.locator('svg').first()).toHaveCSS('color', highlightText);
      await expect(other).not.toHaveCSS('background-color', highlight);
      await page.emulateMedia({ forcedColors: 'none' });
      expect(await tabSnapshot()).toEqual(tabsBefore);

      // Mục nằm trong Sheet "Thêm" (Tài khoản nhận tiền): "Thêm" là tab đang chọn; trong Sheet, mục đó đang chọn.
      await page.goto(`${base}/tai-khoan-nhan-tien`);
      const more = tabBar(page).getByRole('button', { name: 'Thêm' });
      await expect(more).toHaveAttribute('aria-current', 'page');
      await more.click();
      const sheet = page.locator('[data-slot="bottom-tab-bar-sheet"]');
      const row = sheet.getByRole('link', { name: 'Tài khoản nhận tiền', exact: true });
      const otherRow = sheet.getByRole('link', { name: 'Đơn hàng', exact: true });
      await expect(row).toHaveAttribute('aria-current', 'page');
      // Sheet mở thì Radix ẩn phần còn lại khỏi cây a11y: tìm pill của "Thêm" theo DOM (nút duy nhất của thanh).
      const morePill = tabBar(page).locator('button [data-slot="tab-pill"]');
      const sheetTargets = [row, row.locator('svg').first(), otherRow, morePill];
      const sheetSnapshot = () => Promise.all(sheetTargets.map((target) => computed(target, PAINT_PROPS)));
      const sheetBefore = await sheetSnapshot();

      await page.emulateMedia({ forcedColors: 'active' });
      await expect(row).toHaveCSS('background-color', highlight);
      await expect(row).toHaveCSS('color', highlightText);
      await expect(row.locator('svg').first()).toHaveCSS('color', highlightText);
      await expect(otherRow).not.toHaveCSS('background-color', highlight);
      await expect(morePill).toHaveCSS('background-color', highlight);
      await page.emulateMedia({ forcedColors: 'none' });
      expect(await sheetSnapshot()).toEqual(sheetBefore);
    });

    // Hover chỉ áp khi có chuột (`(hover: hover)`), như nhóm "chuột" của Story 12.8.
    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('khách trên topbar mực (/me 401, BTC đang tải): "Đăng nhập" kiểu outline trên mực, nền trong, viền và chữ ink-foreground, hover ink-border', async ({
        page,
        browserName,
      }) => {
        await page.setViewportSize(DESKTOP);
        let release!: () => void;
        const held = new Promise<void>((resolve) => (release = resolve));
        await mockIdentityApi(page, { 'GET /identity/me': unauthenticated });
        await mockOrganizerApi(page, {
          [`GET /orgs/${ORG_ID}`]: async () => {
            await held;
            return unauthenticated();
          },
        });
        await page.goto(base);
        const bar = headerBar(page);
        await expect(bar).toHaveAttribute('data-surface', 'ink');
        const login = bar.getByRole('link', { name: 'Đăng nhập', exact: true });
        await expect(login).toBeVisible();
        await expect(login).toHaveAttribute('href', `/dang-nhap?returnTo=${encodeURIComponent(base)}`);
        await expect(login).toHaveCSS('background-color', TRANSPARENT);
        await expect(login).toHaveCSS('color', INK_FOREGROUND);
        for (const side of ['top', 'right', 'bottom', 'left']) {
          await expect(login).toHaveCSS(`border-${side}-style`, 'solid');
          await expect(login).toHaveCSS(`border-${side}-width`, OUTLINE_BORDER_1214B[browserName]!);
          await expect(login).toHaveCSS(`border-${side}-color`, INK_FOREGROUND);
        }
        expect(Math.round((await login.boundingBox())!.height)).toBe(40);
        // Chữ và viền `ink-foreground` trên nền mực của thanh (sáng 17.10, tối 16.41).
        expect(ratio(await cssColor(login, 'color'), await backdrop(login))).toBe(scheme === 'light' ? 17.1 : 16.41);

        await login.hover();
        await expect(login).toHaveCSS('background-color', INK_BORDER);
        await expect(login).toHaveCSS('color', INK_FOREGROUND);
        release();
        await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);
      });
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-c:
//   - Quét vé: tên Sự kiện `h3` trong khung `truncate` (cắt theo hộp đệm) giữ trọn dấu chồng ("ẨN ỮỚ Ẫm") nhờ đệm trên
//     4px kèm margin âm bằng nhau; chữ và thẻ không xê dịch. Đo bằng điểm ảnh (`accentClipping`, `e2e/contrast.ts`).
//   - Khóa cuộn trên máy có thanh cuộn cổ điển (15px, Chromium tự launch bỏ `--hide-scrollbars` như test của 12.13): mở
//     menu tài khoản thì Radix ẩn thanh cuộn và bù `margin-right` cho `body`; thanh mực vẫn phủ hết bề rộng khung nhìn,
//     điểm ảnh ở mép phải là màu mực (không dải màu trang), nút trên thanh đứng yên. Đo ở 1280 và 700 (dưới `md`, đệm
//     phải riêng).
// ---------------------------------------------------------------------------------------------------------------

const ACCENTED_1214C = 'ẨN ỮỚ Ẫm';

for (const scheme of ['light', 'dark'] as const) {
  const c = SHELL_PALETTE[scheme];

  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Quét vé: tên "ẨN ỮỚ Ẫm" (h3, truncate) giữ trọn dấu; vị trí chữ và cao thẻ như không đệm (1280, 390)', async ({
      page,
      browserName,
    }) => {
      for (const size of [DESKTOP, { width: 390, height: 844 }]) {
        await page.setViewportSize(size);
        await openDashboard(page, {
          path: `${base}/quet-ve`,
          handlers: {
            [`GET /orgs/${ORG_ID}/events`]: () => ({
              status: 200,
              body: [
                scanEvent1212(1, ACCENTED_1214C),
                scanEvent1212(2, 'Giải chiều chủ nhật', '2099-11-17T15:00:00+07:00'),
              ],
            }),
          },
        });
        const name = page.locator('[data-slot="scan-event-name"]').first();
        await expect(name).toHaveText(ACCENTED_1214C);
        await expect(name).toHaveCSS('overflow-x', 'hidden');
        await expect(name).toHaveCSS('padding-top', '4px');
        await expect(name).toHaveCSS('margin-top', '-4px');
        const m = await accentClipping(
          name,
          '[data-slot="scan-event-card"]',
          'padding-top: 0 !important; margin-top: 0 !important',
        );
        expect(m.kept, 'dấu không bị cắt').toBe(true);
        expect(m.detectsCut, 'phép đo thấy được dấu bị cắt').toBe(true);
        // Tùy cách vẽ font, WebKit bản Linux (CI) không cắt: xem `accentClipping`.
        if (browserName === 'chromium') expect(m.clippedUnpadded, 'không đệm thì dấu bị cắt').toBe(true);
        expect(m.padded).toEqual(m.unpaddedLayout);
      }
    });

    test('khóa cuộn, thanh cuộn cổ điển 15px (1280 và 700, dưới md): mở menu tài khoản thì thanh mực phủ hết bề rộng, mép phải màu mực, nút trên thanh đứng yên', async ({
      playwright,
      browserName,
    }, testInfo) => {
      test.skip(browserName !== 'chromium', 'Chỉ Chromium bật lại được thanh cuộn chiếm chỗ.');
      const browser = await playwright.chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
      try {
        // 700 (dưới `md`): đệm phải của thanh là `gutter-mobile` cộng bề rộng thanh cuộn (rule riêng trong `globals.css`).
        for (const viewport of [DESKTOP, { width: 700, height: 800 }]) {
          const context = await browser.newContext({
            baseURL: testInfo.project.use.baseURL,
            locale: 'vi-VN',
            viewport,
            isMobile: false,
            hasTouch: false,
            colorScheme: scheme,
            reducedMotion: 'reduce',
          });
          const page = await context.newPage();
          await openDashboard(page);
          await waitForHydration(page);
          await expect(accountButton(page)).toBeVisible();
          await page.addStyleTag({
            content: 'body{min-height:200vh} ::-webkit-scrollbar{width:15px} ::-webkit-scrollbar-thumb{background:#888}',
          });
          const widths = () =>
            page.evaluate(() => ({ inner: window.innerWidth, client: document.documentElement.clientWidth }));
          const round = async (locator: Locator) => {
            const b = (await locator.boundingBox())!;
            return { x: Math.round(b.x), width: Math.round(b.width) };
          };
          const note = `${viewport.width}px`;

          // Menu modal ẩn phần còn lại khỏi cây a11y: tìm nút bằng CSS (nút đổi giao diện là nút cuối của thanh).
          const toggle = headerBar(page).locator('button').last();
          const account = headerBar(page).locator('button[aria-haspopup="menu"]');
          await expect(toggle).toHaveAccessibleName(/^Chuyển sang giao diện (sáng|tối)$/);
          await expect(account).toHaveAccessibleName(`Tài khoản: ${EMAIL}`);
          const before = await widths();
          expect(before.inner - before.client, note).toBe(15);
          expect(await round(headerBar(page)), note).toEqual({ x: 0, width: before.client });
          const toggleBefore = await round(toggle);
          const accountBefore = await round(account);

          await accountButton(page).click();
          await expect(page.getByRole('menu')).toBeVisible();
          await expect(page.locator('body')).toHaveAttribute('data-scroll-locked', /\d/);
          const after = await widths();
          expect(after.client, note).toBe(after.inner);
          expect(await round(headerBar(page)), note).toEqual({ x: 0, width: after.inner });
          expect(await round(toggle), note).toEqual(toggleBefore);
          expect(await round(account), note).toEqual(accountBefore);
          for (const x of [after.inner - 2, after.inner - 14]) {
            expect(css(await pixel(page, x, 20)), `${note}, x=${x}`).toBe(c.ink);
          }

          await page.keyboard.press('Escape');
          await expect(page.getByRole('menu')).toHaveCount(0);
          await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked', /.*/);
          expect(await round(headerBar(page)), note).toEqual({ x: 0, width: before.client });
          await context.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
}
