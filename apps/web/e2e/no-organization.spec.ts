import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { me, mockIdentityApi, PHONE, unauthenticated } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, ORG_ID } from './organizer-mock';

/*
 * Tài khoản đăng nhập mà không là Owner của BTC nào và không được giao Sự kiện nào: `/btc` hiện trạng thái rỗng, không có
 * lối tạo BTC (BTC chỉ được tạo cùng lúc đăng ký). Story 11.5: `owner_account` (Owner cũ đã chuyển quyền BTC duy nhất) thấy
 * "Bạn không còn là Owner của BTC nào."; tài khoản khác giữ câu cũ, không còn câu về link mời. Người được giao Sự kiện (Story 10.4): `/btc` là trang đích theo quyền
 * (chi tiết ở `event-member-dashboard.spec.ts`). `/tao-btc` không còn. Menu tài khoản hiện tên, số điện thoại, email nếu có.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EMPTY_TITLE = 'Bạn không còn là Owner của BTC nào.';
const NEVER_OWNER_TITLE = 'Tài khoản này chưa thuộc ban tổ chức nào';

const accountButton = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Tài khoản:/ });

test('Owner cũ không còn BTC nào: "Bạn không còn là Owner của BTC nào." + "Đăng xuất", không có nút tạo BTC, không câu link mời', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { email: null, name: 'Phạm Dũng' }) });
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  await expect(page.getByText(NEVER_OWNER_TITLE)).toHaveCount(0);
  await expect(page.getByText(/link mời/)).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  await expect(page.getByText(/Tạo BTC/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Tạo BTC/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('tài khoản chưa từng là Owner (buyer_record): giữ câu cũ, không còn câu về link mời; có "Đăng xuất"', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { kind: 'buyer_record' }) });
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await expect(page.getByText(NEVER_OWNER_TITLE)).toBeVisible();
  await expect(page.getByText(EMPTY_TITLE)).toHaveCount(0);
  await expect(page.getByText(/link mời/)).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

test('"Đăng xuất" ở trạng thái rỗng hủy phiên rồi về trang chủ', async ({ page }) => {
  let signedIn = true;
  const calls = await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return { status: 204 };
    },
  });
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await page.getByRole('main').getByRole('button', { name: 'Đăng xuất' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  expect(calls.filter((c) => c.path === '/identity/sign-out')).toHaveLength(1);
});

test('đã thuộc BTC: /btc chuyển tới BTC đầu tiên', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: 'CLB Cờ Vua Quận 3', role: 'owner' }]),
  });
  await page.goto('/btc');
  await page.waitForURL(`**/btc/${ORG_ID}`);
});

test('chỉ là Thành viên Sự kiện (Story 10.4): /btc vào thẳng tab đầu tiên có quyền của Sự kiện duy nhất, không còn trạng thái rỗng', async ({
  page,
}) => {
  const eventId = '019a3b2c-0a01-7abc-8def-0123456789ab';
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () => memberships([], [eventMembership(eventId, ['event.edit', 'orders.view'])]),
  });
  await page.goto('/btc');
  await page.waitForURL(`**/btc/${ORG_ID}/su-kien/${eventId}?tab=tong-quan`);
  await expect(page.getByText(EMPTY_TITLE)).toHaveCount(0);
});

test('nhiều Sự kiện được giao (Story 10.4): /btc là danh sách "Sự kiện được giao"; menu có "Sự kiện được giao", không có "Dashboard BTC"', async ({
  page,
}) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships(
        [],
        [
          eventMembership('019a3b2c-0a01-7abc-8def-0123456789ab', ['event.edit', 'orders.view']),
          eventMembership('019a3b2c-0a02-7abc-8def-0123456789ab', ['checkin.scan', 'checkin.lookup'], {
            eventName: 'Giao lưu cờ chớp',
          }),
        ],
      ),
  });
  await page.goto('/btc');
  await expect(page.getByRole('heading', { name: 'Sự kiện được giao', level: 1 })).toBeVisible();
  await expect(page.getByText(EMPTY_TITLE)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/btc');
  await accountButton(page).click();
  await expect(page.getByRole('menuitem', { name: 'Dashboard BTC' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Sự kiện được giao' })).toHaveAttribute('href', '/btc');
  // Story 12.3 (`popover-menu`): mục một dòng cao 40.
  await expect(page.getByRole('menuitem', { name: 'Sự kiện được giao' })).toHaveCSS('height', '40px');
});

test('chưa đăng nhập: /btc → đăng nhập kèm returnTo=/btc', async ({ page }) => {
  await mockIdentityApi(page);
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await page.waitForURL('**/dang-nhap?returnTo=%2Fbtc');
});

test('/tao-btc không còn: 404', async ({ page }) => {
  await mockIdentityApi(page);
  const response = await page.goto('/tao-btc');
  expect(response?.status()).toBe(404);
});

test('menu tài khoản: tên, số điện thoại, email nếu có; không có mục "Tạo BTC"', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { name: 'Phạm Dũng' }) });
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await accountButton(page).click();
  const identity = page.locator('[data-slot="account-identity"]');
  await expect(identity.locator('[data-slot="account-name"]')).toHaveText('Phạm Dũng');
  await expect(identity.locator('[data-slot="account-phone"]')).toHaveText(PHONE);
  await expect(identity.locator('[data-slot="account-email"]')).toHaveText('an.nguyen@vidu.vn');
  await expect(page.getByRole('menuitem', { name: /Tạo BTC/ })).toHaveCount(0);
});

test('menu tài khoản không email: nút và menu hiện số điện thoại và tên, không hiện địa chỉ nội bộ', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { email: null, name: 'Phạm Dũng' }) });
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await expect(accountButton(page)).toHaveAccessibleName(`Tài khoản: ${PHONE}`);
  await accountButton(page).click();
  const identity = page.locator('[data-slot="account-identity"]');
  await expect(identity.locator('[data-slot="account-name"]')).toHaveText('Phạm Dũng');
  await expect(identity.locator('[data-slot="account-phone"]')).toHaveText(PHONE);
  await expect(identity.locator('[data-slot="account-email"]')).toHaveCount(0);
  await expect(identity).not.toContainText('@');
});

// Story 12.14-a: nhãn đầu menu tài khoản (`DropdownMenuLabel`) đổi tên lớp `text-meta` → `text-body-sm`, giữ 14/22/400
// muted; số điện thoại và email cũng 14/22/400 muted.
const MUTED_1214A = { light: 'rgb(92, 94, 82)', dark: 'rgb(166, 170, 151)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('menu tài khoản: nhãn tên, số điện thoại, email body-sm 14/22/400 muted', async ({ page }) => {
      await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { name: 'Phạm Dũng' }) });
      await mockOrganizerApi(page);
      await page.goto('/btc');
      await accountButton(page).click();
      const identity = page.locator('[data-slot="account-identity"]');
      await expect(identity).toBeVisible();
      await expect(identity).toHaveCSS('font-size', '14px');
      await expect(identity).toHaveCSS('line-height', '22px');
      await expect(identity).toHaveCSS('color', MUTED_1214A[scheme]);
      for (const slot of ['account-name', 'account-phone', 'account-email']) {
        const line = identity.locator(`[data-slot="${slot}"]`);
        await expect(line).toHaveCSS('font-size', '14px');
        await expect(line).toHaveCSS('line-height', '22px');
        await expect(line).toHaveCSS('font-weight', '400');
        await expect(line).toHaveCSS('color', MUTED_1214A[scheme]);
      }
    });
  });
}
