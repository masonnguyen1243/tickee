import { request } from '@playwright/test';

import { expect, test } from '../e2e/fixtures';
import { API_ORIGIN, WEB_ORIGIN } from './env';
import { registerThroughForm, registrationPhone, returnToOf, signInThroughForm, TEST_PASSWORD } from './sign-in';

/*
 * AI-6 (retro Epic 1): đăng ký và đăng nhập bằng mật khẩu với api thật. Cookie phiên do api (cổng 3001) đặt, web (cổng
 * 3000) gọi `/me` kèm cookie cross-origin. Không `page.route` nào. Đăng ký qua đúng form `/dang-ky` (tạo tài khoản, BTC
 * và merchant con trong một bước); người mua vé không đăng nhập nên không có luồng nào ở đây dành cho họ.
 */

/** Trang cần đăng nhập dùng làm đích `returnTo` (lối vào BTC của tài khoản). */
const PROTECTED = '/btc';

test('Trang cần đăng nhập → đăng ký qua form → vào BTC; tải lại vẫn đăng nhập; đăng xuất; đăng nhập lại bằng số điện thoại', async ({
  page,
}, testInfo) => {
  const phone = registrationPhone(testInfo);
  const organizationName = `BTC E2E ${testInfo.project.name} ${testInfo.repeatEachIndex}-${testInfo.retry}`;
  // Trang chủ BTC (14/12/2026): h1 "Sự kiện", tên BTC là eyebrow phía trên.
  const heading = page.getByRole('heading', { level: 1 });
  const organizationLabel = page.getByRole('main').getByText(organizationName, { exact: true });
  // Email bắt buộc khi đăng ký (29/12/2026): mỗi lượt một email riêng theo số điện thoại của lượt đó.
  const email = `e2e-${phone}@tickee.local`;
  const account = page.getByRole('button', { name: `Tài khoản: ${email}` });
  const login = page.getByRole('link', { name: 'Đăng nhập' });

  // Chưa đăng nhập: trang cần đăng nhập đưa sang màn đăng nhập, giữ returnTo.
  await page.goto(PROTECTED);
  await page.waitForURL('**/dang-nhap?returnTo=*');
  expect(returnToOf(page)).toBe(PROTECTED);

  // Đăng ký qua form thật: tài khoản + BTC + phiên, rồi vào dashboard của BTC vừa tạo.
  await page.goto('/dang-ky');
  await registerThroughForm(page, { organizationName, phone, email });
  await page.waitForURL(/\/btc\/[0-9a-f-]{36}$/);
  await expect(heading).toHaveText('Sự kiện');
  await expect(organizationLabel).toBeVisible();
  const dashboard = page.url();

  await page.reload();
  await expect(page).toHaveURL(dashboard);
  await expect(heading).toHaveText('Sự kiện');
  await expect(organizationLabel).toBeVisible();

  // Menu tài khoản ở trang công khai: tài khoản có email hiện bằng email.
  await page.goto('/');
  await expect(account).toBeVisible();

  // Cookie phiên của api, chụp trước khi đăng xuất (đăng xuất xóa nó khỏi trình duyệt), để hỏi lại api sau đó.
  const sessionCookies = await page.context().cookies(API_ORIGIN);
  expect(sessionCookies.length).toBeGreaterThan(0);
  const meWithCapturedCookie = async (): Promise<number> => {
    const client = await request.newContext({
      extraHTTPHeaders: { cookie: sessionCookies.map((c) => `${c.name}=${c.value}`).join('; ') },
    });
    try {
      return (await client.get(`${API_ORIGIN}/v1/identity/me`)).status();
    } finally {
      await client.dispose();
    }
  };
  expect(await meWithCapturedCookie()).toBe(200);

  await account.click();
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
  await page.waitForURL(`${WEB_ORIGIN}/`);
  await expect(login).toBeVisible();

  await page.reload();
  await expect(login).toBeVisible();
  await expect(account).toHaveCount(0);
  // Api đã hủy phiên ở server: chính cookie trước lúc đăng xuất giờ nhận 401.
  expect(await meWithCapturedCookie()).toBe(401);

  // Đăng nhập lại: sai mật khẩu báo một câu chung; đúng thì về trang đích.
  await page.goto(`/dang-nhap?returnTo=${encodeURIComponent(PROTECTED)}`);
  await signInThroughForm(page, phone, 'SaiMatkhau@1');
  await expect(page.getByText('Số điện thoại, email hoặc mật khẩu chưa đúng.')).toBeVisible();
  await signInThroughForm(page, phone, TEST_PASSWORD);
  await page.waitForURL(dashboard);
  await expect(heading).toHaveText('Sự kiện');
  await expect(organizationLabel).toBeVisible();
});
