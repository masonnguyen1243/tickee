import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, mockIdentityApi, PASSWORD, type Call } from './identity-mock';

/* Quên mật khẩu (`/quen-mat-khau`): hai bước, xong thì về `/dang-nhap` kèm thông báo thành công. */

const sent = () => ({ status: 200, body: { resendAfterSeconds: 60 } });
const done = () => ({ status: 204 });
const requests = (calls: Call[]) => calls.filter((c) => c.path === '/identity/password-reset');
const confirms = (calls: Call[]) => calls.filter((c) => c.path === '/identity/password-reset/confirm');

const codeField = (page: Page) => page.getByLabel('Mã 6 số', { exact: true });
const newPassword = (page: Page) => page.getByLabel('Mật khẩu mới', { exact: true });
const repeat = (page: Page) => page.getByLabel('Nhập lại mật khẩu mới', { exact: true });
const resetButton = (page: Page) => page.getByRole('button', { name: 'Đặt lại mật khẩu', exact: true });
const CONFIRMATION = 'Nếu email này có tài khoản, mã đã được gửi';

async function requestCode(page: Page, path = '/quen-mat-khau'): Promise<void> {
  await page.goto(path);
  await page.getByLabel('Email', { exact: true }).fill(EMAIL);
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText(CONFIRMATION)).toBeVisible();
}

async function fillReset(page: Page, code = '123456', password = PASSWORD): Promise<void> {
  await codeField(page).fill(code);
  await newPassword(page).fill(password);
  await repeat(page).fill(password);
}

test('hai bước: email → xác nhận chung → mã + mật khẩu mới → về đăng nhập với thông báo thành công', async ({ page }) => {
  const calls = await mockIdentityApi(page, {
    'POST /identity/password-reset': sent,
    'POST /identity/password-reset/confirm': done,
  });
  await page.goto('/quen-mat-khau');
  await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('autocomplete', 'email');
  await page.getByLabel('Email', { exact: true }).fill(` ${EMAIL.toUpperCase()} `);
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText(CONFIRMATION)).toBeVisible();
  expect(requests(calls).map((c) => c.body)).toEqual([{ email: EMAIL }]);

  await expect(codeField(page)).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(codeField(page)).toHaveAttribute('inputmode', 'numeric');
  // Story 12.3 (`otp-input`): một ô, số `h3` 20px.
  await expect(codeField(page)).toHaveCSS('font-size', '20px');
  await expect(newPassword(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(repeat(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(page.getByText('Từ 8 đến 128 ký tự')).toBeVisible();
  await expect(page.getByText(/Gửi lại mã sau \d+ giây/)).toBeVisible();

  await fillReset(page, '123 456');
  await resetButton(page).click();
  await page.waitForURL('**/dang-nhap?reset=1');
  await expect(page.getByText('Đã đặt lại mật khẩu')).toBeVisible();
  expect(confirms(calls).map((c) => c.body)).toEqual([{ email: EMAIL, code: '123456', newPassword: PASSWORD }]);
});

test('giữ returnTo qua bước quên mật khẩu: về đăng nhập kèm returnTo', async ({ page }) => {
  await mockIdentityApi(page, {
    'POST /identity/password-reset': sent,
    'POST /identity/password-reset/confirm': done,
  });
  await requestCode(page, `/quen-mat-khau?returnTo=${encodeURIComponent('/su-kien/a?x=1')}`);
  await fillReset(page);
  await resetButton(page).click();
  await page.waitForURL('**/dang-nhap?reset=1&returnTo=*');
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/su-kien/a?x=1');
});

test('dòng hướng dẫn liên hệ hỗ trợ cho người đăng ký không có email, ở cả hai bước, không bịa số hay địa chỉ', async ({
  page,
}) => {
  await mockIdentityApi(page, { 'POST /identity/password-reset': sent });
  await page.goto('/quen-mat-khau');
  const help = page.getByText(/Liên hệ bộ phận hỗ trợ của Tickee/);
  await expect(help).toBeVisible();
  await expect(help).not.toContainText(/\d{4}/);
  await expect(help).not.toContainText('@');
  await requestCode(page);
  await expect(page.getByText(/Liên hệ bộ phận hỗ trợ của Tickee/)).toBeVisible();
});

test('email sai dạng hoặc trống: báo tại ô, không gọi api', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/password-reset': sent });
  await page.goto('/quen-mat-khau');
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText('Nhập email.')).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('khong-phai-email');
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText('Email chưa đúng định dạng.')).toBeVisible();
  expect(requests(calls)).toHaveLength(0);
});

test('Story 11.1: gõ dạng tên đăng nhập → "Tài khoản do BTC cấp không tự đặt lại mật khẩu được. Liên hệ BTC.", không gọi api', async ({
  page,
}) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/password-reset': sent });
  await page.goto('/quen-mat-khau');
  await page.getByLabel('Email', { exact: true }).fill(' ClbCoVua.Lan ');
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText('Tài khoản do BTC cấp không tự đặt lại mật khẩu được. Liên hệ BTC.')).toBeVisible();
  expect(requests(calls)).toHaveLength(0);
});

test('gửi thư lỗi (503): "Chưa gửi được email", vẫn ở bước email', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/password-reset': () => apiError(503, 'SERVICE_UNAVAILABLE') });
  await page.goto('/quen-mat-khau');
  await page.getByLabel('Email', { exact: true }).fill(EMAIL);
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText('Chưa gửi được email. Vui lòng thử lại sau ít phút.')).toBeVisible();
  await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(CONFIRMATION)).toHaveCount(0);
});

test('xin mã quá giới hạn (OTP_RATE_LIMITED): thời gian chờ', async ({ page }) => {
  await mockIdentityApi(page, {
    'POST /identity/password-reset': () => apiError(429, 'OTP_RATE_LIMITED', { retryAfterSeconds: 125 }),
  });
  await page.goto('/quen-mat-khau');
  await page.getByLabel('Email', { exact: true }).fill(EMAIL);
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByText('Bạn đã yêu cầu quá nhiều mã. Thử lại sau 3 phút.')).toBeVisible();
});

test('mật khẩu mới không đạt quy tắc hoặc không khớp, mã sai dạng: báo tại ô, không gọi api', async ({ page }) => {
  const calls = await mockIdentityApi(page, {
    'POST /identity/password-reset': sent,
    'POST /identity/password-reset/confirm': done,
  });
  await requestCode(page);

  await fillReset(page, '12', 'matkhau@123');
  await resetButton(page).click();
  await expect(page.getByText('Mã gồm 6 số.')).toBeVisible();
  await expect(page.getByText('Mật khẩu chưa đạt: cần ít nhất một chữ in hoa.')).toBeVisible();

  await fillReset(page, '123456', 'Matkhau123');
  await resetButton(page).click();
  await expect(page.getByText('Mật khẩu chưa đạt: cần ít nhất một ký tự đặc biệt.')).toBeVisible();

  await fillReset(page);
  await repeat(page).fill(`${PASSWORD}x`);
  await resetButton(page).click();
  await expect(page.getByText('Hai mật khẩu chưa khớp.')).toBeVisible();
  await expect(repeat(page)).toHaveAttribute('aria-invalid', 'true');
  expect(confirms(calls)).toHaveLength(0);
});

test('mã sai (OTP_INVALID): "còn N lần" tại ô mã, ô mã được xóa, mật khẩu đã nhập giữ nguyên', async ({ page }) => {
  await mockIdentityApi(page, {
    'POST /identity/password-reset': sent,
    'POST /identity/password-reset/confirm': () => apiError(400, 'OTP_INVALID', { remainingAttempts: 4 }),
  });
  await requestCode(page);
  await fillReset(page, '000000');
  await resetButton(page).click();
  await expect(page.getByText('Mã chưa đúng, còn 4 lần.')).toBeVisible();
  await expect(codeField(page)).toHaveValue('');
  await expect(codeField(page)).toBeFocused();
  await expect(codeField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(newPassword(page)).toHaveValue(PASSWORD);
  expect(page.url()).toContain('/quen-mat-khau');
});

test('mã hết hạn hoặc hết lượt: báo và có nút "Gửi mã mới" gửi lại mã', async ({ page }) => {
  let reply = apiError(400, 'OTP_EXPIRED');
  const calls = await mockIdentityApi(page, {
    'POST /identity/password-reset': sent,
    'POST /identity/password-reset/confirm': () => reply,
  });
  await requestCode(page);
  await fillReset(page);
  await resetButton(page).click();
  await expect(page.getByText('Mã đã hết hạn.')).toBeVisible();
  await page.getByRole('button', { name: 'Gửi mã mới' }).click();
  await expect.poll(() => requests(calls).length).toBe(2);
  // Lỗi cũ và mã cũ được xóa ngay lúc bấm; mã gõ trong lúc api chưa trả lời không bị xóa.
  await expect(page.getByText('Mã đã hết hạn.')).toHaveCount(0);
  await expect(codeField(page)).toHaveValue('');

  reply = apiError(400, 'OTP_ATTEMPTS_EXCEEDED');
  await fillReset(page);
  await resetButton(page).click();
  await expect(page.getByText('Mã đã hết hiệu lực.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi mã mới' })).toBeVisible();
});

test('OTP_LOCKED / OTP_RATE_LIMITED ở bước mã: thời gian chờ, không có "Gửi mã mới"', async ({ page }) => {
  await mockIdentityApi(page, {
    'POST /identity/password-reset': sent,
    'POST /identity/password-reset/confirm': () => apiError(429, 'OTP_LOCKED', { retryAfterSeconds: 7200 }),
  });
  await requestCode(page);
  await fillReset(page);
  await resetButton(page).click();
  await expect(page.getByText('Bạn đã nhập sai quá nhiều lần. Thử lại sau 2 giờ.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gửi mã mới' })).toHaveCount(0);
});

test('"Đổi email" quay về bước email; "Quay lại đăng nhập" ở bước email', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/password-reset': sent });
  await requestCode(page);
  await page.getByRole('button', { name: 'Đổi email' }).click();
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Quay lại đăng nhập' })).toHaveAttribute('href', '/dang-nhap');
});
