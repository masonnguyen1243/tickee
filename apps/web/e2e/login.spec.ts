import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  apiError,
  EMAIL,
  me,
  MEMBER_ORG_ID,
  MEMBER_USERNAME,
  memberMe,
  mockIdentityApi,
  PASSWORD,
  PHONE,
  unauthenticated,
  WEB_ORIGIN,
  type Call,
} from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, ORG_ID } from './organizer-mock';

/* Màn đăng nhập bằng mật khẩu và đồng ý NĐ 13 với API giả bằng `page.route` (xem `identity-mock.ts`). */

const RETURN_TO = '/su-kien/a?x=1';
const signInCalls = (calls: Call[]) => calls.filter((c) => c.path === '/identity/sign-in');
const ok = () => ({ status: 200, body: { consentRequired: false } });

async function openLogin(page: Page, returnTo = RETURN_TO): Promise<void> {
  await page.goto(`/dang-nhap?returnTo=${encodeURIComponent(returnTo)}`);
}

async function fillAndSubmit(page: Page, identifier = PHONE, password = PASSWORD): Promise<void> {
  await page.getByLabel('Số điện thoại hoặc email').fill(identifier);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

test('trang đăng nhập: ô "Số điện thoại hoặc email" + mật khẩu, không nhắc tên đăng nhập, link Quên mật khẩu và Đăng ký, không còn ô mã 6 số', async ({
  page,
}) => {
  await mockIdentityApi(page);
  await openLogin(page);
  const identifier = page.getByLabel('Số điện thoại hoặc email');
  await expect(identifier).toHaveAttribute('autocomplete', 'username');
  await expect(identifier).toHaveAttribute('type', 'text');
  await expect(identifier).not.toHaveAttribute('inputmode', /.*/);
  await expect(identifier).toHaveAttribute('autocapitalize', 'none');
  await expect(identifier).toHaveAttribute('autocorrect', 'off');
  await expect(identifier).toHaveAttribute('spellcheck', 'false');
  const password = page.getByLabel('Mật khẩu', { exact: true });
  await expect(password).toHaveAttribute('autocomplete', 'current-password');
  await expect(password).toHaveAttribute('type', 'password');
  await expect(page.getByRole('link', { name: 'Quên mật khẩu' })).toHaveAttribute(
    'href',
    `/quen-mat-khau?returnTo=${encodeURIComponent(RETURN_TO)}`,
  );
  await expect(page.getByRole('link', { name: 'Đăng ký' })).toHaveAttribute('href', '/dang-ky');
  await expect(page.getByRole('group', { name: /Mã đăng nhập/ })).toHaveCount(0);
  await expect(page.locator('[data-slot="otp-input"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gửi mã' })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/google/i);
  // Chữ trên màn chỉ nhắc số điện thoại và email (29/12/2026); ô vẫn nhận tên đăng nhập của Tài khoản Thành viên.
  await expect(page.getByText('Nhập số điện thoại hoặc email và mật khẩu.')).toBeVisible();
  await expect(identifier).toHaveAttribute('placeholder', '0901234567 hoặc ban@vidu.vn');
  await expect(page.getByRole('main')).not.toContainText(/tên đăng nhập/i);
  await expect(page.locator('body')).not.toContainText(/tingee/i);
});

test('nút hiện/ẩn mật khẩu có tên truy cập và đổi kiểu ô', async ({ page }) => {
  await mockIdentityApi(page);
  await openLogin(page);
  const password = page.getByLabel('Mật khẩu', { exact: true });
  await password.fill(PASSWORD);
  await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  // Tên đổi theo trạng thái là đủ: không thêm `aria-pressed` (sẽ bị đọc hai lần).
  await expect(page.getByRole('button', { name: 'Ẩn mật khẩu' })).not.toHaveAttribute('aria-pressed', /.*/);
  await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('đăng nhập đúng bằng số điện thoại: gửi số đã chuẩn hóa, về đúng returnTo; Enter gửi form', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/sign-in': ok });
  await openLogin(page);
  await page.getByLabel('Số điện thoại hoặc email').fill('+84 901 234 567');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/su-kien/a?x=1');
  expect(signInCalls(calls).map((c) => c.body)).toEqual([{ identifier: PHONE, password: PASSWORD }]);
});

test('đăng nhập bằng email: gửi email chuẩn hóa (chữ thường); returnTo là trang chủ → trang đích /btc', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/sign-in': ok });
  await openLogin(page, '/');
  await fillAndSubmit(page, ' An.Nguyen@Vidu.vn ');
  await page.waitForURL(`${WEB_ORIGIN}/btc`);
  expect(signInCalls(calls).map((c) => c.body)).toEqual([{ identifier: EMAIL, password: PASSWORD }]);
});

test('thiếu ô hoặc sai dạng: báo tại ô, không gọi api', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/sign-in': ok });
  await openLogin(page);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Nhập số điện thoại hoặc email.')).toBeVisible();
  await expect(page.getByLabel('Số điện thoại hoặc email')).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('Số điện thoại hoặc email').fill('abc');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Số điện thoại hoặc email chưa đúng định dạng.')).toBeVisible();

  await page.getByLabel('Số điện thoại hoặc email').fill(PHONE);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Nhập mật khẩu.')).toBeVisible();
  expect(signInCalls(calls)).toHaveLength(0);
});

test('INVALID_CREDENTIALS: một thông báo chung, ô mật khẩu được xóa, dữ liệu đã nhập giữ nguyên', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/sign-in': () => apiError(401, 'INVALID_CREDENTIALS') });
  await openLogin(page);
  await fillAndSubmit(page);
  const message = page.getByText('Số điện thoại, email hoặc mật khẩu chưa đúng.');
  await expect(message).toBeVisible();
  await expect(message).toHaveCount(1);
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Số điện thoại hoặc email')).toHaveValue(PHONE);
  // Lỗi gắn vào cả hai ô bằng aria-describedby.
  const describedBy = await page.getByLabel('Mật khẩu', { exact: true }).getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  expect(
    await page.evaluate((ids) => ids.split(' ').map((id) => document.getElementById(id)?.textContent ?? ''), describedBy!),
  ).toContain('Số điện thoại, email hoặc mật khẩu chưa đúng.');
  expect(page.url()).toContain('/dang-nhap');
});

test('mật khẩu không đạt quy tắc đặt mới (abc12345) vẫn được gửi: quy tắc chỉ áp khi đặt mật khẩu mới', async ({ page }) => {
  const calls = await mockIdentityApi(page, { 'POST /identity/sign-in': () => apiError(401, 'INVALID_CREDENTIALS') });
  await openLogin(page);
  await fillAndSubmit(page, PHONE, 'abc12345');
  await expect(page.getByText('Số điện thoại, email hoặc mật khẩu chưa đúng.')).toBeVisible();
  expect(signInCalls(calls).map((c) => c.body)).toEqual([{ identifier: PHONE, password: 'abc12345' }]);
});

test('chỉ INVALID_CREDENTIALS mới xóa ô mật khẩu: bị khóa hay lỗi máy chủ thì giữ nguyên để thử lại', async ({ page }) => {
  let reply = apiError(429, 'SIGN_IN_LOCKED', { retryAfterSeconds: 900, scope: 'account' });
  await mockIdentityApi(page, { 'POST /identity/sign-in': () => reply });
  await openLogin(page);
  await fillAndSubmit(page);
  await expect(page.getByText('Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.')).toBeVisible();
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue(PASSWORD);
  reply = apiError(500, 'INTERNAL_ERROR');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Lỗi giả lập' })).toBeVisible();
  await expect(page.getByLabel('Mật khẩu', { exact: true })).toHaveValue(PASSWORD);
});

test('SIGN_IN_LOCKED: thông báo kèm thời gian chờ', async ({ page }) => {
  await mockIdentityApi(page, {
    'POST /identity/sign-in': () => apiError(429, 'SIGN_IN_LOCKED', { retryAfterSeconds: 900, scope: 'account' }),
  });
  await openLogin(page);
  await fillAndSubmit(page);
  await expect(page.getByText('Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.')).toBeVisible();
});

test('nút đăng nhập bận khi đang gửi: bấm lặp chỉ gửi một lần', async ({ page }) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const calls = await mockIdentityApi(page, {
    'POST /identity/sign-in': async () => {
      await gate;
      return ok();
    },
  });
  await openLogin(page);
  await fillAndSubmit(page);
  // Khi bận, tên nút thành "Đăng nhập Đang xử lý": chọn theo loại nút.
  const button = page.locator('form button[type="submit"]');
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await button.click({ force: true });
  await page.keyboard.press('Enter');
  release();
  await page.waitForURL('**/su-kien/a?x=1');
  expect(signInCalls(calls)).toHaveLength(1);
});

test('vừa đặt lại mật khẩu (?reset=1): hiện thông báo thành công', async ({ page }) => {
  await mockIdentityApi(page);
  await page.goto('/dang-nhap?reset=1');
  await expect(page.getByText('Đã đặt lại mật khẩu')).toBeVisible();
});

test('returnTo không an toàn bị bỏ: đăng nhập xong tới trang đích /btc', async ({ page }) => {
  await mockIdentityApi(page, { 'POST /identity/sign-in': ok });
  await page.goto(`/dang-nhap?returnTo=${encodeURIComponent('//evil.example/x')}`);
  await fillAndSubmit(page);
  await page.waitForURL(`${WEB_ORIGIN}/btc`);
});

test('không kèm returnTo mà phải đồng ý NĐ 13: "Đồng ý" xong tới /btc', async ({ page }) => {
  let consentedAt: string | null = null;
  await mockIdentityApi(page, {
    'POST /identity/sign-in': () => ({ status: 200, body: { consentRequired: true } }),
    'GET /identity/me': () => me(consentedAt),
    'POST /identity/consent': () => {
      consentedAt = '2026-10-29T01:02:03.000Z';
      return me(consentedAt);
    },
  });
  await mockOrganizerApi(page, { 'GET /me/memberships': () => memberships([], []) });
  await page.goto('/dang-nhap');
  await fillAndSubmit(page);
  await page.waitForURL(`${WEB_ORIGIN}/dong-y`);
  await page.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  await page.waitForURL(`${WEB_ORIGIN}/btc`);
  await expect(page.getByRole('main').getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

test('không kèm returnTo mà phải đồng ý NĐ 13: "Không đồng ý" về trang chủ kèm thông báo, không bật lại màn đăng nhập', async ({
  page,
}) => {
  let signedIn = true;
  await mockIdentityApi(page, {
    'POST /identity/sign-in': () => ({ status: 200, body: { consentRequired: true } }),
    'GET /identity/me': () => (signedIn ? me(null) : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return { status: 204 };
    },
  });
  await page.goto('/dang-nhap');
  await fillAndSubmit(page);
  await page.waitForURL(`${WEB_ORIGIN}/dong-y`);
  await page.getByRole('button', { name: 'Không đồng ý' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.getByRole('link', { name: 'Đăng nhập' }).first()).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
});

test('tài khoản mới: sang màn đồng ý, "Đồng ý" ghi nhận rồi về returnTo', async ({ page }) => {
  let consentedAt: string | null = null;
  const calls = await mockIdentityApi(page, {
    'POST /identity/sign-in': () => ({ status: 200, body: { consentRequired: true } }),
    'GET /identity/me': () => me(consentedAt),
    'POST /identity/consent': () => {
      consentedAt = '2026-10-29T01:02:03.000Z';
      return me(consentedAt);
    },
  });
  await openLogin(page);
  await fillAndSubmit(page);

  await page.waitForURL('**/dong-y?returnTo=*');
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/su-kien/a?x=1');
  await expect(page.getByRole('heading', { name: 'Đồng ý xử lý dữ liệu cá nhân' })).toBeVisible();
  await expect(page.getByRole('link', { name: /chính sách xử lý dữ liệu/i })).toHaveAttribute('href', '/chinh-sach-du-lieu');

  await page.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  await page.waitForURL('**/su-kien/a?x=1');
  expect(calls.filter((c) => c.path === '/identity/consent')).toHaveLength(1);
});

test('"Không đồng ý": đăng xuất, về trang trước kèm thông báo rồi xóa tham số', async ({ page }) => {
  let signedIn = true;
  const calls = await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me(null) : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return { status: 204 };
    },
  });
  await page.goto(`/dong-y?returnTo=${encodeURIComponent('/?tu=dong-y')}`);
  await page.getByRole('button', { name: 'Không đồng ý' }).click();

  await expect(page.getByText('Bạn cần đồng ý để dùng Tickee.')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?tu=dong-y');
  expect(calls.filter((c) => c.path === '/identity/sign-out')).toHaveLength(1);
  await expect(page.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
});

test('"Không đồng ý" khi session đã hết (sign-out 401) vẫn về returnTo kèm thông báo', async ({ page }) => {
  let signedIn = true;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me(null) : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return unauthenticated();
    },
  });
  await page.goto(`/dong-y?returnTo=${encodeURIComponent('/chinh-sach-du-lieu')}`);
  await page.getByRole('button', { name: 'Không đồng ý' }).click();
  await expect(page.getByText('Bạn cần đồng ý để dùng Tickee.')).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search).toBe('/chinh-sach-du-lieu');
});

test('"Không đồng ý": me tải lại bị 401 trước khi trang returnTo tải xong vẫn về returnTo, không sang đăng nhập', async ({
  page,
}) => {
  let signedIn = true;
  let meAfterSignOut: () => void = () => undefined;
  const meRefetched = new Promise<void>((resolve) => (meAfterSignOut = resolve));
  await mockIdentityApi(page, {
    'GET /identity/me': () => {
      if (signedIn) return me(null);
      meAfterSignOut();
      return unauthenticated();
    },
    'POST /identity/sign-out': () => {
      signedIn = false;
      return { status: 204 };
    },
  });
  await page.goto(`/dong-y?returnTo=${encodeURIComponent('/chinh-sach-du-lieu')}`);
  // Chặn dữ liệu RSC của trang returnTo tới khi `me` đã tải lại và nhận 401: dựng lại thứ tự của máy chậm.
  await page.route('**/chinh-sach-du-lieu?**', async (route) => {
    if (route.request().headers()['rsc']) await Promise.race([meRefetched, page.waitForTimeout(3000)]);
    await route.continue();
  });
  await page.getByRole('button', { name: 'Không đồng ý' }).click();
  await expect(page.getByText('Bạn cần đồng ý để dùng Tickee.')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/chinh-sach-du-lieu');
});

test('màn đồng ý: ẩn danh → sang đăng nhập kèm returnTo; đã đồng ý → đi thẳng returnTo', async ({ page }) => {
  let state: 'anonymous' | 'consented' = 'anonymous';
  await mockIdentityApi(page, {
    'GET /identity/me': () => (state === 'anonymous' ? unauthenticated() : me('2026-10-29T01:02:03.000Z')),
  });
  await page.goto('/dong-y?returnTo=/x');
  await page.waitForURL('**/dang-nhap?returnTo=%2Fx');

  state = 'consented';
  await page.goto('/dong-y?returnTo=/x');
  await page.waitForURL(`${WEB_ORIGIN}/x`);
});

test('CONSENT_REQUIRED từ một query → chuyển sang màn đồng ý kèm returnTo', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => apiError(403, 'CONSENT_REQUIRED') });
  await page.goto('/?xem=1');
  await page.waitForURL('**/dong-y?returnTo=*');
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/?xem=1');
});

test('menu tài khoản: chưa đăng nhập có "Đăng nhập"; đã đăng nhập có email và "Đăng xuất"', async ({ page }) => {
  let signedIn = false;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me('2026-10-29T01:02:03.000Z') : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return { status: 204 };
    },
  });
  await page.goto('/chinh-sach-du-lieu');
  const login = page.getByRole('link', { name: 'Đăng nhập' });
  await expect(login).toHaveAttribute('href', `/dang-nhap?returnTo=${encodeURIComponent('/chinh-sach-du-lieu')}`);

  signedIn = true;
  await page.reload();
  await page.getByRole('button', { name: `Tài khoản: ${EMAIL}` }).click();
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
  await page.waitForURL(`${WEB_ORIGIN}/`);
  await expect(page.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
});

test('menu tài khoản: "Đăng xuất" khi session đã hết (sign-out 401) vẫn về trang chủ', async ({ page }) => {
  let signedIn = true;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me('2026-10-29T01:02:03.000Z') : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return unauthenticated();
    },
  });
  await page.goto('/chinh-sach-du-lieu');
  await page.getByRole('button', { name: `Tài khoản: ${EMAIL}` }).click();
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
  await page.waitForURL(`${WEB_ORIGIN}/`);
  await expect(page.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
});

test('320px không cuộn ngang: đăng nhập, đăng ký, quên mật khẩu (cả bước mã) và đồng ý', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await mockIdentityApi(page, {
    'POST /identity/password-reset': () => ({ status: 200, body: { resendAfterSeconds: 60 } }),
    'GET /identity/me': () => me(null),
  });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  await page.goto('/dang-nhap');
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto('/dang-ky');
  await expect(page.getByLabel('Nhập lại mật khẩu')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.goto('/quen-mat-khau');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByRole('button', { name: 'Gửi mã' }).click();
  await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.goto('/dong-y');
  await expect(page.getByRole('button', { name: 'Không đồng ý' })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('đăng nhập bằng tài khoản khác trong cùng tab (không đăng xuất): bỏ cache của tài khoản trước, menu không còn "Dashboard BTC" của người đó', async ({
  page,
}) => {
  const OTHER_EMAIL = 'binh.tran@vidu.vn';
  let user: 'a' | 'b' = 'a';
  await mockIdentityApi(page, {
    'GET /identity/me': () =>
      user === 'a'
        ? me('2026-10-29T01:02:03.000Z')
        : {
            status: 200,
            body: {
              id: '019a3b2c-4321-7abc-8def-0123456789ab',
              kind: 'owner_account',
              email: OTHER_EMAIL,
              phone: '0912345678',
              name: 'Bình',
              consentedAt: '2026-10-29T01:02:03.000Z',
            },
          },
    'POST /identity/sign-in': () => {
      user = 'b';
      return { status: 200, body: { consentRequired: false } };
    },
  });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships(user === 'a' ? [{ organizationId: ORG_ID, name: 'CLB Cờ Vua Quận 3', role: 'owner' }] : []),
  });

  // Tài khoản A đang đăng nhập mở màn đăng nhập: cache có danh sách BTC của A.
  await page.goto(`/dang-nhap?returnTo=${encodeURIComponent('/chinh-sach-du-lieu')}`);
  await page.getByRole('button', { name: `Tài khoản: ${EMAIL}` }).click();
  await expect(page.getByRole('menuitem', { name: 'Dashboard BTC' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await fillAndSubmit(page, OTHER_EMAIL);
  await page.waitForURL('**/chinh-sach-du-lieu');

  await page.getByRole('button', { name: `Tài khoản: ${OTHER_EMAIL}` }).click();
  // Chưa thuộc BTC nào: không có "Dashboard BTC" của người trước, và không có mục tạo BTC.
  await expect(page.getByRole('menuitem', { name: 'Đổi mật khẩu' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Dashboard BTC' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: /Tạo BTC/ })).toHaveCount(0);
});

/* Story 11.1: Tài khoản Thành viên đăng nhập bằng tên đăng nhập. */

const MEMBER_UNLOCK_HINT = 'Tài khoản do BTC cấp: BTC có thể gỡ tạm khóa cho bạn.';

test('tên đăng nhập: gửi dạng đã chuẩn hóa (cắt khoảng trắng, chữ thường); chưa được giao Sự kiện nào → trạng thái rỗng + "Đăng xuất"', async ({
  page,
}) => {
  let signedIn = false;
  const calls = await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? memberMe() : unauthenticated()),
    'POST /identity/sign-in': () => {
      signedIn = true;
      return ok();
    },
  });
  await mockOrganizerApi(page, { 'GET /me/memberships': () => memberships([], []) });
  await page.goto('/dang-nhap');
  await fillAndSubmit(page, '  ClbCoVua.Lan ');
  await page.waitForURL('**/btc');
  expect(signInCalls(calls).map((c) => c.body)).toEqual([{ identifier: MEMBER_USERNAME, password: PASSWORD }]);
  await expect(page.getByText('Bạn chưa được giao Sự kiện nào', { exact: true })).toBeVisible();
  await expect(page.getByText('Liên hệ BTC đã cấp tài khoản cho bạn.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

test('Tài khoản Thành viên: menu tài khoản chỉ có tên hiển thị, tên đăng nhập, chuyển giao diện, "Đăng xuất"', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => memberMe() });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships([], [eventMembership('019a3b2c-0712-7abc-8def-0123456789ab', ['orders.view'], { organizationId: MEMBER_ORG_ID })]),
  });
  await page.goto('/chinh-sach-du-lieu');
  await page.getByRole('button', { name: 'Tài khoản: Lan Soát vé' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.locator('[data-slot="account-username"]')).toHaveText(MEMBER_USERNAME);
  await expect(menu.getByRole('menuitem')).toHaveText(['Chuyển giao diện', 'Đăng xuất']);
});

test('tạm khóa theo tài khoản với tên đăng nhập: thêm câu BTC gỡ được; khóa theo IP thì không', async ({ page }) => {
  let scope = 'account';
  await mockIdentityApi(page, {
    'POST /identity/sign-in': () => apiError(429, 'SIGN_IN_LOCKED', { retryAfterSeconds: 900, scope }),
  });
  await openLogin(page);
  await fillAndSubmit(page, MEMBER_USERNAME);
  await expect(page.getByText(`Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 15 phút. ${MEMBER_UNLOCK_HINT}`)).toBeVisible();
  scope = 'ip';
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.', { exact: true })).toBeVisible();
  // SĐT bị khóa theo tài khoản: không có câu của Tài khoản Thành viên.
  scope = 'account';
  await page.getByLabel('Số điện thoại hoặc email').fill(PHONE);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByText('Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau 15 phút.', { exact: true })).toBeVisible();
});

test('ACCOUNT_DISABLED giữa phiên: về /dang-nhap?ly-do=khoa với "Tài khoản đã bị khóa. Liên hệ BTC."', async ({ page }) => {
  let disabled = false;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (disabled ? apiError(403, 'ACCOUNT_DISABLED') : memberMe()),
  });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () => (disabled ? apiError(403, 'ACCOUNT_DISABLED') : memberships([], [])),
  });
  await page.goto('/btc');
  await expect(page.getByText('Bạn chưa được giao Sự kiện nào', { exact: true })).toBeVisible();
  disabled = true;
  await page.reload();
  await page.waitForURL('**/dang-nhap?ly-do=khoa');
  await expect(page.getByText('Tài khoản đã bị khóa. Liên hệ BTC.')).toBeVisible();
});
