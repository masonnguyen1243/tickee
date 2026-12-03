import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { me, mockIdentityApi, PHONE, unauthenticated } from './identity-mock';
import { mockOrganizerApi, ORG_ID } from './organizer-mock';

/*
 * Tài khoản đăng nhập mà không thuộc BTC nào (CTV soát vé, Admin đã bị gỡ): `/btc` hiện trạng thái rỗng, không có lối
 * tạo BTC (BTC chỉ được tạo cùng lúc đăng ký). `/tao-btc` không còn. Menu tài khoản hiện tên, số điện thoại, email nếu có.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EMPTY_TITLE = 'Tài khoản này chưa thuộc ban tổ chức nào';

const accountButton = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Tài khoản:/ });

test('chưa thuộc BTC nào: trạng thái rỗng, có "Đăng xuất", không có nút tạo BTC', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { email: null, name: 'Phạm Dũng' }) });
  await mockOrganizerApi(page);
  await page.goto('/btc');
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  // Hướng dẫn cho CTV: mở lại link mời đã nhận (đường vào Màn quét vẫn là link mời).
  await expect(page.getByText(/link mời đã nhận/)).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  await expect(page.getByText(/Tạo BTC/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Tạo BTC/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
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
    'GET /me/memberships': () => ({ status: 200, body: [{ organizationId: ORG_ID, name: 'CLB Cờ Vua Quận 3', role: 'owner' }] }),
  });
  await page.goto('/btc');
  await page.waitForURL(`**/btc/${ORG_ID}`);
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
