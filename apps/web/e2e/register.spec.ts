import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, PASSWORD, PHONE, unauthenticated, type Call } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/* Đăng ký BTC (`/dang-ky`) với API giả bằng `page.route` (xem `identity-mock.ts`). */

const NAME = 'CLB Cờ Vua Quận 3';
const registerCalls = (calls: Call[]) => calls.filter((c) => c.path === '/identity/register');
const created = () => ({ status: 201, body: { organizationId: ORG_ID } });
const CONSENTED = '2026-10-29T01:02:03.000Z';

const nameField = (page: Page) => page.getByLabel('Tên ban tổ chức', { exact: true });
const phoneField = (page: Page) => page.getByLabel('Số điện thoại', { exact: true });
const emailField = (page: Page) => page.getByLabel('Email', { exact: true });
const addressField = (page: Page) => page.getByLabel('Địa chỉ (không bắt buộc)', { exact: true });
const passwordField = (page: Page) => page.getByLabel('Mật khẩu', { exact: true });
const repeatField = (page: Page) => page.getByLabel('Nhập lại mật khẩu', { exact: true });
const consentBox = (page: Page) => page.getByRole('checkbox', { name: /đồng ý cho Tickee xử lý dữ liệu cá nhân/ });
const submitButton = (page: Page) => page.getByRole('button', { name: 'Đăng ký', exact: true });

async function fillValid(page: Page, { consent = true } = {}): Promise<void> {
  await nameField(page).fill(NAME);
  await phoneField(page).fill('0901 234 567');
  await emailField(page).fill(EMAIL);
  await passwordField(page).fill(PASSWORD);
  await repeatField(page).fill(PASSWORD);
  if (consent) await consentBox(page).check();
}

/** Lỗi gắn vào ô bằng aria-describedby: văn bản của phần tử mà ô trỏ tới. */
async function describedText(page: Page, field: ReturnType<typeof nameField>): Promise<string> {
  const ids = (await field.getAttribute('aria-describedby')) ?? '';
  return page.evaluate((list) => list.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' '), ids);
}

test('đăng ký hợp lệ: gửi đủ trường đã chuẩn hóa, consent true, rồi vào dashboard của BTC vừa tạo', async ({ page }) => {
  // Trước khi đăng ký chưa có phiên (401); đăng ký xong có phiên đã đồng ý NĐ 13: dashboard phải dựng được (không chỉ đổi URL).
  let registered = false;
  const calls = await mockIdentityApi(page, {
    'POST /identity/register': () => {
      registered = true;
      return created();
    },
    'GET /identity/me': () => (registered ? me(CONSENTED) : unauthenticated()),
  });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: NAME, role: 'owner' }]),
  });
  await page.goto('/dang-ky');
  await fillValid(page);
  await emailField(page).fill(' An.Nguyen@Vidu.vn ');
  await addressField(page).fill('12 Lê Lợi, Quận 1');
  await submitButton(page).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Sự kiện', exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByText(NAME, { exact: true })).toBeVisible();
  expect(registerCalls(calls).map((c) => c.body)).toEqual([
    {
      name: NAME,
      phone: PHONE,
      email: EMAIL,
      address: '12 Lê Lợi, Quận 1',
      password: PASSWORD,
      consent: true,
    },
  ]);
});

test('địa chỉ để trống: gửi null; Enter trong ô gửi form', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await mockOrganizerApi(page);
  await page.goto('/dang-ky');
  await fillValid(page);
  await repeatField(page).press('Enter');
  await page.waitForURL(`**/btc/${ORG_ID}`);
  expect(registerCalls(calls).map((c) => c.body)).toEqual([
    { name: NAME, phone: PHONE, email: EMAIL, address: null, password: PASSWORD, consent: true },
  ]);
});

test('email bắt buộc: để trống thì báo "Nhập email." tại ô, không gọi api; nhập rồi thì gửi được', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await mockOrganizerApi(page);
  await page.goto('/dang-ky');
  await expect(emailField(page)).toHaveAttribute('aria-required', 'true');
  await expect(page.getByText('(không bắt buộc)')).toHaveCount(1); // chỉ còn Địa chỉ
  await fillValid(page);
  await emailField(page).fill('   ');
  await submitButton(page).click();
  expect(await describedText(page, emailField(page))).toContain('Nhập email.');
  await expect(emailField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(emailField(page)).toBeFocused();
  expect(registerCalls(calls)).toHaveLength(0);

  await emailField(page).fill(EMAIL);
  await submitButton(page).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  expect(registerCalls(calls)).toHaveLength(1);
});

test('form: gợi ý số điện thoại, email không gợi ý, quy tắc mật khẩu hiện sẵn, autocomplete và inputmode đúng, link chính sách', async ({ page }) => {
  await mockIdentityApi(page);
  await page.goto('/dang-ky');
  // Ô Email không có dòng gợi ý (29/12/2026).
  await expect(page.getByText(/tự lấy lại mật khẩu/)).toHaveCount(0);
  expect((await describedText(page, emailField(page))).trim()).toBe('');
  // Chữ theo quy định số điện thoại của nơi mở tài khoản nhận tiền (10 số, bắt đầu bằng 0), 29/12/2026.
  await expect(page.getByText('Sau đó đăng nhập bằng số điện thoại hoặc email.')).toBeVisible();
  expect(await describedText(page, phoneField(page))).toContain(
    'Gồm 10 số, bắt đầu bằng số 0. Dùng để đăng nhập và để mở tài khoản nhận tiền của BTC.',
  );
  await expect(phoneField(page)).toHaveAttribute('placeholder', '0901234567');
  await expect(emailField(page)).toHaveAttribute('placeholder', 'ban@vidu.vn');
  await expect(addressField(page)).toHaveAttribute('placeholder', 'Số nhà, đường, phường/xã, tỉnh/thành phố');
  await expect(page.getByText('Từ 8 đến 128 ký tự')).toBeVisible();
  await expect(page.getByText('Có ít nhất một chữ in hoa')).toBeVisible();
  await expect(page.getByText(/Có ít nhất một ký tự đặc biệt/)).toBeVisible();

  await expect(nameField(page)).toHaveAttribute('autocomplete', 'organization');
  await expect(phoneField(page)).toHaveAttribute('autocomplete', 'tel');
  await expect(phoneField(page)).toHaveAttribute('inputmode', 'tel');
  await expect(emailField(page)).toHaveAttribute('autocomplete', 'email');
  await expect(addressField(page)).toHaveAttribute('autocomplete', 'street-address');
  await expect(passwordField(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(repeatField(page)).toHaveAttribute('autocomplete', 'new-password');
  await expect(passwordField(page)).toHaveAttribute('type', 'password');
  await expect(page.getByRole('link', { name: /chính sách xử lý dữ liệu/i })).toHaveAttribute(
    'href',
    '/chinh-sach-du-lieu',
  );
  await expect(page.getByRole('link', { name: 'Đăng nhập' }).last()).toHaveAttribute('href', '/dang-nhap');
  await expect(page.locator('body')).not.toContainText(/tingee/i);
});

test('quy tắc mật khẩu đổi dấu theo mật khẩu đang gõ', async ({ page }) => {
  await mockIdentityApi(page);
  await page.goto('/dang-ky');
  const rule = (id: string) => page.locator(`[data-rule="${id}"]`);
  await expect(rule('upper')).toHaveAttribute('data-ok', 'false');
  await passwordField(page).fill('abcdefgh');
  await expect(rule('length')).toHaveAttribute('data-ok', 'true');
  await expect(rule('upper')).toHaveAttribute('data-ok', 'false');
  await expect(rule('special')).toHaveAttribute('data-ok', 'false');
  await passwordField(page).fill('Abcdefg!');
  for (const id of ['length', 'upper', 'special']) await expect(rule(id)).toHaveAttribute('data-ok', 'true');
});

test('mật khẩu thiếu chữ in hoa: báo đúng quy tắc tại ô mật khẩu, không gọi api', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await page.goto('/dang-ky');
  await fillValid(page);
  await passwordField(page).fill('matkhau@123');
  await repeatField(page).fill('matkhau@123');
  await submitButton(page).click();
  const message = 'Mật khẩu chưa đạt: cần ít nhất một chữ in hoa.';
  await expect(page.getByText(message)).toBeVisible();
  await expect(passwordField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(passwordField(page)).toBeFocused();
  expect(await describedText(page, passwordField(page))).toContain(message);
  expect(registerCalls(calls)).toHaveLength(0);
});

test('mật khẩu thiếu ký tự đặc biệt hoặc quá ngắn: báo đúng quy tắc, không gọi api', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await page.goto('/dang-ky');
  await fillValid(page);
  await passwordField(page).fill('Matkhau123');
  await repeatField(page).fill('Matkhau123');
  await submitButton(page).click();
  await expect(page.getByText('Mật khẩu chưa đạt: cần ít nhất một ký tự đặc biệt.')).toBeVisible();

  await passwordField(page).fill('Ab!');
  await repeatField(page).fill('Ab!');
  await submitButton(page).click();
  await expect(page.getByText('Mật khẩu chưa đạt: cần từ 8 đến 128 ký tự.')).toBeVisible();
  expect(registerCalls(calls)).toHaveLength(0);
});

test('hai ô mật khẩu không khớp: báo tại ô nhập lại', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await page.goto('/dang-ky');
  await fillValid(page);
  await repeatField(page).fill(`${PASSWORD}x`);
  await submitButton(page).click();
  await expect(page.getByText('Hai mật khẩu chưa khớp.')).toBeVisible();
  await expect(repeatField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(repeatField(page)).toBeFocused();
  expect(registerCalls(calls)).toHaveLength(0);
});

test('chưa tích đồng ý: báo tại ô đồng ý, không gọi api; tích rồi thì gửi consent true', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await mockOrganizerApi(page);
  await page.goto('/dang-ky');
  await fillValid(page, { consent: false });
  await submitButton(page).click();
  await expect(page.getByText('Bạn cần đồng ý để tạo tài khoản.')).toBeVisible();
  await expect(consentBox(page)).toHaveAttribute('aria-invalid', 'true');
  expect(registerCalls(calls)).toHaveLength(0);

  await consentBox(page).check();
  await expect(page.getByText('Bạn cần đồng ý để tạo tài khoản.')).toHaveCount(0);
  await submitButton(page).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  expect((registerCalls(calls)[0]!.body as { consent: unknown }).consent).toBe(true);
});

test('thiếu tên, số điện thoại sai, email sai: báo từng ô, ô lỗi đầu tiên nhận focus', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/register': created });
  await page.goto('/dang-ky');
  await submitButton(page).click();
  await expect(page.getByText('Nhập tên ban tổ chức.')).toBeVisible();
  await expect(page.getByText('Nhập số điện thoại.')).toBeVisible();
  await expect(page.getByText('Nhập email.')).toBeVisible();
  await expect(nameField(page)).toBeFocused();

  await fillValid(page);
  await phoneField(page).fill('12345');
  await emailField(page).fill('khong-phai-email');
  await submitButton(page).click();
  await expect(page.getByText('Số điện thoại gồm 10 số, bắt đầu bằng số 0 (vd. 0901234567).')).toBeVisible();
  await expect(page.getByText('Email chưa đúng định dạng (vd. ban@vidu.vn).')).toBeVisible();
  await expect(phoneField(page)).toBeFocused();
  expect(registerCalls(calls)).toHaveLength(0);
});

test('PHONE_IN_USE: báo tại ô số điện thoại, giữ nguyên dữ liệu đã nhập', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/register': () => apiError(409, 'PHONE_IN_USE') });
  await page.goto('/dang-ky');
  await fillValid(page);
  await submitButton(page).click();
  const message = 'Số điện thoại này đã có tài khoản. Hãy đăng nhập.';
  await expect(page.getByText(message)).toBeVisible();
  expect(await describedText(page, phoneField(page))).toContain(message);
  await expect(phoneField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(phoneField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue(NAME);
  await expect(passwordField(page)).toHaveValue(PASSWORD);
  await expect(page.getByText('Chưa đăng ký được')).toHaveCount(0);
  // Sửa số thì lỗi biến mất.
  await phoneField(page).fill('0912 345 678');
  await expect(page.getByText(message)).toHaveCount(0);
});

test('EMAIL_IN_USE: báo tại ô email', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/register': () => apiError(409, 'EMAIL_IN_USE') });
  await page.goto('/dang-ky');
  await fillValid(page);
  await emailField(page).fill(EMAIL);
  await submitButton(page).click();
  const message = /Email này đã có tài khoản\./;
  await expect(page.getByText(message)).toBeVisible();
  expect(await describedText(page, emailField(page))).toMatch(message);
  await expect(emailField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(phoneField(page)).not.toHaveAttribute('aria-invalid', 'true');
});

test('VALIDATION_FAILED không khớp ô nào (vd. invalid_union không path): banner chung, không im lặng, dữ liệu còn nguyên', async ({ page }) => {
  await mockIdentityApi(page, {
    'POST /identity/register': () => apiError(400, 'VALIDATION_FAILED', { issues: [{ path: '', code: 'invalid_union' }] }),
  });
  await page.goto('/dang-ky');
  await fillValid(page);
  await submitButton(page).click();
  const banner = page.locator('[data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa đăng ký được');
  await expect(banner).toContainText('Lỗi giả lập');
  await expect(nameField(page)).toHaveValue(NAME);
  await expect(nameField(page)).not.toHaveAttribute('aria-invalid', 'true');
  // Gửi lại: banner cũ biến mất khi bắt đầu lần gửi mới.
  await passwordField(page).fill('Matkhau@456');
  await repeatField(page).fill('Matkhau@456');
  await submitButton(page).click();
  await expect(banner).toContainText('Chưa đăng ký được');
});

test('REGISTER_RATE_LIMITED: banner kèm thời gian chờ, nút đăng ký dùng lại được', async ({ page }) => {
  let limited = true;
  const calls = await mockIdentityApi(page, {
    'POST /identity/register': () => (limited ? apiError(429, 'REGISTER_RATE_LIMITED', { retryAfterSeconds: 1800 }) : created()),
  });
  await mockOrganizerApi(page);
  await page.goto('/dang-ky');
  await fillValid(page);
  await submitButton(page).click();
  const banner = page.locator('[data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa đăng ký được');
  await expect(banner).toContainText('Thử lại sau 30 phút.');
  limited = false;
  await submitButton(page).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  expect(registerCalls(calls)).toHaveLength(2);
});

test('lỗi máy chủ: banner với lời của api, dữ liệu còn nguyên', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/register': () => apiError(500, 'INTERNAL_ERROR') });
  await page.goto('/dang-ky');
  await fillValid(page);
  await submitButton(page).click();
  await expect(page.locator('[data-slot="status-banner"]')).toContainText('Chưa đăng ký được');
  // Banner lỗi là vùng `alert` để trình đọc màn hình đọc ngay.
  await expect(page.getByRole('alert').filter({ hasText: 'Chưa đăng ký được' })).toBeVisible();
  await expect(nameField(page)).toHaveValue(NAME);
});

test('nút đăng ký bận khi đang gửi: bấm lặp chỉ gửi một lần', async ({ page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const calls = await mockIdentityApi(page, {
    'POST /identity/register': async () => {
      await gate;
      return created();
    },
  });
  await mockOrganizerApi(page);
  await page.goto('/dang-ky');
  await fillValid(page);
  await submitButton(page).click();
  // Khi bận, tên nút thành "Đăng ký Đang xử lý": chọn theo loại nút.
  const busy = page.locator('form button[type="submit"]');
  await expect(busy).toHaveAttribute('aria-busy', 'true');
  await busy.click({ force: true });
  release();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  expect(registerCalls(calls)).toHaveLength(1);
});

test('nút hiện/ẩn mật khẩu: tên truy cập đổi theo trạng thái', async ({ page }) => {
  await mockIdentityApi(page);
  await page.goto('/dang-ky');
  await passwordField(page).fill(PASSWORD);
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).first().click();
  await expect(passwordField(page)).toHaveAttribute('type', 'text');
  await expect(page.getByRole('button', { name: 'Ẩn mật khẩu' })).toHaveCount(1);
  await expect(repeatField(page)).toHaveAttribute('type', 'password');
});

// Story 12.14-a: alias `text-meta` đổi tên thành `text-body-sm` (cùng giá trị 14/22/400) ở gợi ý dưới nhãn `TextField` và
// quy tắc mật khẩu; màu muted như trước.
const MUTED_1214A = { light: 'rgb(92, 94, 82)', dark: 'rgb(166, 170, 151)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('gợi ý số điện thoại (TextField) và quy tắc mật khẩu: body-sm 14/22/400 muted', async ({ page }) => {
      await mockIdentityApi(page);
      await page.goto('/dang-ky');
      const lines = [
        page.getByText('Gồm 10 số, bắt đầu bằng số 0. Dùng để đăng nhập và để mở tài khoản nhận tiền của BTC.', { exact: true }),
        page.getByText('Mật khẩu mới cần:', { exact: true }),
        ...(await page.locator('[data-rule]').all()),
      ];
      expect(lines.length).toBeGreaterThanOrEqual(5);
      for (const line of lines) {
        await expect(line).toBeVisible();
        await expect(line).toHaveCSS('font-size', '14px');
        await expect(line).toHaveCSS('line-height', '22px');
        await expect(line).toHaveCSS('font-weight', '400');
        await expect(line).toHaveCSS('color', MUTED_1214A[scheme]);
      }
    });
  });
}
