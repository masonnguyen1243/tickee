import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, PASSWORD, PHONE, type Call } from './identity-mock';
import { mockOrganizerApi } from './organizer-mock';

/* Đổi mật khẩu từ menu tài khoản (`ChangePasswordDialog`). */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const NEW_PASSWORD = 'Matkhau@456';
const changes = (calls: Call[]) => calls.filter((c) => c.path === '/identity/password');

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Đổi mật khẩu' });
const current = (page: Page) => dialog(page).getByLabel('Mật khẩu hiện tại', { exact: true });
const next = (page: Page) => dialog(page).getByLabel('Mật khẩu mới', { exact: true });
const again = (page: Page) => dialog(page).getByLabel('Nhập lại mật khẩu mới', { exact: true });
const submit = (page: Page) => dialog(page).getByRole('button', { name: 'Đổi mật khẩu', exact: true });

async function openDialog(page: Page, label = EMAIL): Promise<void> {
  await page.goto('/chinh-sach-du-lieu');
  await page.getByRole('button', { name: `Tài khoản: ${label}` }).click();
  await page.getByRole('menuitem', { name: 'Đổi mật khẩu' }).click();
  await expect(dialog(page)).toBeVisible();
}

async function fill(page: Page, { cur = PASSWORD, pw = NEW_PASSWORD, rep }: { cur?: string; pw?: string; rep?: string } = {}): Promise<void> {
  await current(page).fill(cur);
  await next(page).fill(pw);
  await again(page).fill(rep ?? pw);
}

test('menu tài khoản có "Đổi mật khẩu" mở hộp thoại: ba ô, quy tắc hiện sẵn, autocomplete đúng', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page);
  await openDialog(page);
  await expect(current(page)).toHaveAttribute('autocomplete', 'current-password');
  await expect(next(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(again(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(current(page)).toBeFocused();
  await expect(dialog(page).getByText('Có ít nhất một chữ in hoa')).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Hủy', exact: true })).toBeVisible();
  // Hủy đóng hộp thoại và dọn form: mở lại thì ô trống.
  await current(page).fill('x');
  await dialog(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole('button', { name: `Tài khoản: ${EMAIL}` }).click();
  await page.getByRole('menuitem', { name: 'Đổi mật khẩu' }).click();
  await expect(current(page)).toHaveValue('');
});

test('đổi thành công: gửi mật khẩu hiện tại và mới, đóng hộp thoại, báo "Đã đổi mật khẩu."', async ({ page }) => {
  const calls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/password': () => ({ status: 204 }),
  });
  await mockOrganizerApi(page);
  await openDialog(page);
  await fill(page);
  await again(page).press('Enter');
  await expect(page.getByText('Đã đổi mật khẩu.')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(changes(calls).map((c) => c.body)).toEqual([{ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }]);
  // Sau khi đóng hộp thoại trang vẫn thao tác được (menu mở lại được).
  await page.getByRole('button', { name: `Tài khoản: ${EMAIL}` }).click();
  await expect(page.getByRole('menuitem', { name: 'Đăng xuất' })).toBeVisible();
});

test('mật khẩu hiện tại sai (INVALID_CREDENTIALS): báo tại ô, ô được xóa, các ô khác giữ nguyên', async ({ page }) => {
  await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/password': () => apiError(401, 'INVALID_CREDENTIALS'),
  });
  await mockOrganizerApi(page);
  await openDialog(page);
  await fill(page, { cur: 'Saimatkhau!1' });
  await submit(page).click();
  await expect(dialog(page).getByText('Mật khẩu hiện tại chưa đúng.')).toBeVisible();
  await expect(current(page)).toHaveValue('');
  await expect(current(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(current(page)).toBeFocused();
  await expect(next(page)).toHaveValue(NEW_PASSWORD);
  await expect(dialog(page)).toBeVisible();
});

test('REAUTH_LOCKED: báo thời gian chờ trong hộp thoại', async ({ page }) => {
  await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/password': () => apiError(429, 'REAUTH_LOCKED', { retryAfterSeconds: 900 }),
  });
  await mockOrganizerApi(page);
  await openDialog(page);
  await fill(page);
  await submit(page).click();
  await expect(dialog(page).getByText('Bạn đã nhập sai mật khẩu quá nhiều lần. Thử lại sau 15 phút.')).toBeVisible();
});

test('mật khẩu mới thiếu in hoa, thiếu ký tự đặc biệt hoặc không khớp: báo tại ô, không gọi api', async ({ page }) => {
  const calls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/password': () => ({ status: 204 }),
  });
  await mockOrganizerApi(page);
  await openDialog(page);

  await fill(page, { pw: 'matkhau@456' });
  await submit(page).click();
  await expect(dialog(page).getByText('Mật khẩu chưa đạt: cần ít nhất một chữ in hoa.')).toBeVisible();

  await fill(page, { pw: 'Matkhau456' });
  await submit(page).click();
  await expect(dialog(page).getByText('Mật khẩu chưa đạt: cần ít nhất một ký tự đặc biệt.')).toBeVisible();

  await fill(page, { rep: `${NEW_PASSWORD}x` });
  await submit(page).click();
  await expect(dialog(page).getByText('Hai mật khẩu chưa khớp.')).toBeVisible();

  await current(page).fill('');
  await submit(page).click();
  await expect(dialog(page).getByText('Nhập mật khẩu hiện tại.')).toBeVisible();
  expect(changes(calls)).toHaveLength(0);
});

test('tài khoản chỉ có số điện thoại: nhãn menu là số điện thoại, vẫn đổi được mật khẩu', async ({ page }) => {
  const calls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED, { email: null }),
    'POST /identity/password': () => ({ status: 204 }),
  });
  await mockOrganizerApi(page);
  await openDialog(page, PHONE);
  await fill(page);
  await submit(page).click();
  await expect(page.getByText('Đã đổi mật khẩu.')).toBeVisible();
  expect(changes(calls)).toHaveLength(1);
});
