import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, PASSWORD, PHONE, signInThroughForm, unauthenticated, type Call, type Reply } from './identity-mock';
import { mockOrganizerApi } from './organizer-mock';

/*
 * Trang nhận lời mời Sự kiện `/loi-moi-su-kien#token` (Story 10.2) với API giả: xem trước công khai (tên Sự kiện, BTC,
 * quyền, email đã che), đăng nhập hoặc tạo tài khoản rồi nhận, sai email kèm "Đăng xuất", link hỏng, người đã bị thu
 * hồi, màn xác nhận sau khi nhận. Token chỉ đi trong body `POST`: không bao giờ trong URL request hay `returnTo`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const ORG_ID = '019a3b2c-5678-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải chạy Hà Nội 2026';
const ORG_NAME = 'CLB Chạy Bộ Hồ Gươm';
const TOKEN = 'Zx9_aB3-kLm0Qr7Tu1Vw2y';
const INVITE_PATH = '/loi-moi-su-kien';
const INVITE_URL = `${INVITE_PATH}#${TOKEN}`;
const LOGIN_RETURN = `?returnTo=${encodeURIComponent(INVITE_PATH)}`;
const INVITED_TITLE = `Bạn được mời vào ${EVENT_NAME}.`;
const ACCEPTED_TITLE = `Bạn đã vào ${EVENT_NAME}.`;
const INVALID_TITLE = 'Lời mời đã hết hạn.';
const INVALID_DESCRIPTION = 'Liên hệ người mời để nhận lời mời mới.';
const MASKED = 'a***@vidu.vn';
const PREVIEW_PATH = '/event-invitations/preview';
const ACCEPT_PATH = '/event-invitations/accept';

const ORDERS = ['orders.view', 'review_queue.handle'];
const WITH_SCAN = ['orders.view', 'checkin.scan', 'checkin.lookup'];

const preview = (emailMatches: boolean | null, permissions: string[] = ORDERS): Reply => ({
  status: 200,
  body: { eventName: EVENT_NAME, organizationName: ORG_NAME, permissions, maskedEmail: MASKED, emailMatches },
});
const acceptedBody = (permissions: string[] = ORDERS) => ({
  eventId: EVENT_ID,
  eventName: EVENT_NAME,
  organizationId: ORG_ID,
  organizationName: ORG_NAME,
  permissions,
});
const accepted = (permissions?: string[]): Reply => ({ status: 200, body: acceptedBody(permissions) });
const invalid = (): Reply => apiError(404, 'EVENT_INVITATION_INVALID');

function recordUrls(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}
const urlsWithToken = (urls: string[]) =>
  urls.filter((u) => {
    const url = new URL(u);
    return `${url.pathname}${url.search}`.includes(TOKEN);
  });
const callsTo = (calls: Call[], path: string) => calls.filter((c) => c.path === path);
const storedValues = (page: Page) => page.evaluate(() => Object.values({ ...window.sessionStorage }));
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const acceptButton = (page: Page) => page.getByRole('button', { name: 'Nhận lời mời' });
const loginLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true });
const createButton = (page: Page) => page.getByRole('button', { name: 'Tạo tài khoản', exact: true });
const permissionList = (page: Page) => page.locator('[data-slot="event-invitation-permissions"]');

async function signedIn(page: Page, handlers: Record<string, () => Reply>): Promise<Call[]> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  return mockOrganizerApi(page, handlers);
}

test('chưa đăng nhập: tên Sự kiện, BTC, quyền, email đã che + "Đăng nhập" / "Tạo tài khoản" → đăng nhập (returnTo không chứa token) → "Nhận lời mời" → màn xác nhận về trang chủ', async ({
  page,
}) => {
  const urls = recordUrls(page);
  let loggedIn = false;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (loggedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-in': () => {
      loggedIn = true;
      return { status: 200, body: { consentRequired: false } };
    },
  });
  const calls = await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(loggedIn ? true : null),
    [`POST ${ACCEPT_PATH}`]: () => accepted(),
  });

  await page.goto(INVITE_URL);
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  await expect(page.getByText(`BTC: ${ORG_NAME}`)).toBeVisible();
  await expect(page.getByText(`Lời mời gửi tới ${MASKED}.`)).toBeVisible();
  await expect(permissionList(page).getByRole('listitem')).toHaveText(['Xem Đơn', 'Xử lý "Cần xử lý"']);
  // Đã giữ token trong tab: `#token` bị bỏ khỏi URL.
  expect(new URL(page.url()).hash).toBe('');
  expect(await storedValues(page)).toContain(TOKEN);
  await expect(loginLink(page)).toHaveAttribute('href', `/dang-nhap${LOGIN_RETURN}`);
  await expect(createButton(page)).toBeVisible();

  await loginLink(page).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  await signInThroughForm(page);
  await page.waitForURL((url) => url.pathname === INVITE_PATH);
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${EMAIL}.`)).toBeVisible();
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(0);

  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: ACCEPTED_TITLE })).toBeVisible();
  await expect(permissionList(page).getByRole('listitem')).toHaveText(['Xem Đơn', 'Xử lý "Cần xử lý"']);
  await expect(page.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Mở Màn quét' })).toHaveCount(0);
  // Story 10.4: "Vào Sự kiện" mở tab đầu tiên có quyền (Xem Đơn → Tổng quan).
  await expect(page.getByRole('link', { name: 'Vào Sự kiện' })).toHaveAttribute(
    'href',
    `/btc/${ORG_ID}/su-kien/${EVENT_ID}?tab=tong-quan`,
  );

  expect(callsTo(calls, ACCEPT_PATH).map((c) => c.body)).toEqual([{ token: TOKEN }]);
  expect(callsTo(calls, PREVIEW_PATH).every((c) => (c.body as { token: string }).token === TOKEN)).toBe(true);
  expect(urlsWithToken(urls)).toEqual([]);
  expect(await storedValues(page)).not.toContain(TOKEN);
});

test('đã đăng nhập đúng email, lời mời chỉ có quyền Soát vé: nhận xong chỉ có "Mở Màn quét", không có "Vào Sự kiện"', async ({
  page,
}) => {
  const scannerOnly = ['checkin.scan', 'checkin.lookup'];
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true, scannerOnly),
    [`POST ${ACCEPT_PATH}`]: () => accepted(scannerOnly),
  });
  await page.goto(INVITE_URL);
  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: ACCEPTED_TITLE })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mở Màn quét' })).toHaveAttribute('href', `/events/${EVENT_ID}`);
  await expect(page.getByRole('link', { name: 'Vào Sự kiện' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Về trang chủ' })).toHaveCount(0);
});

test('đã đăng nhập đúng email, lời mời có quyền Soát vé: nhận xong hiện "Mở Màn quét" trỏ tới Màn quét của Sự kiện; không gửi lặp', async ({
  page,
}) => {
  let release = () => {};
  const hold = new Promise<void>((resolve) => (release = resolve));
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true, WITH_SCAN),
    [`POST ${ACCEPT_PATH}`]: async () => {
      await hold;
      return accepted(WITH_SCAN);
    },
  });
  await page.goto(INVITE_URL);
  await acceptButton(page).click();
  await expect(acceptButton(page)).toHaveAttribute('aria-busy', 'true');
  await acceptButton(page).click({ force: true });
  release();
  await expect(page.getByRole('heading', { name: ACCEPTED_TITLE })).toBeVisible();
  await expect(permissionList(page).getByRole('listitem')).toHaveText(['Xem Đơn', 'Soát vé']);
  await expect(page.getByRole('link', { name: 'Mở Màn quét' })).toHaveAttribute('href', `/events/${EVENT_ID}`);
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(1);
});

test('sai email: xem trước báo emailMatches false → nêu email đã che và tài khoản đang dùng, "Đăng xuất" → về đăng nhập, token vẫn giữ', async ({
  page,
}) => {
  let loggedIn = true;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => (loggedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-out': () => {
      loggedIn = false;
      return { status: 204 };
    },
  });
  const calls = await mockOrganizerApi(page, { [`POST ${PREVIEW_PATH}`]: () => preview(loggedIn ? false : null) });
  await page.goto(INVITE_URL);
  await expect(page.getByRole('heading', { name: `Lời mời này gửi tới ${MASKED}.` })).toBeVisible();
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${EMAIL}.`, { exact: false })).toBeVisible();
  await expect(acceptButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  expect(callsTo(identityCalls, '/identity/sign-out')).toHaveLength(1);
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(0);
  expect(await storedValues(page)).toContain(TOKEN);
});

test('sai email lúc nhận (409 EVENT_INVITATION_EMAIL_MISMATCH): dùng email đã che của api, có "Đăng xuất"', async ({ page }) => {
  await signedIn(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true),
    [`POST ${ACCEPT_PATH}`]: () => apiError(409, 'EVENT_INVITATION_EMAIL_MISMATCH', { maskedEmail: 'b***@khac.vn' }),
  });
  await page.goto(INVITE_URL);
  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: 'Lời mời này gửi tới b***@khac.vn.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

for (const [name, open] of [
  ['không có token', '/loi-moi-su-kien'],
  ['token sai, hết hạn, đã nhận hoặc đã thu hồi', INVITE_URL],
] as const) {
  test(`link không dùng được (${name}): một màn "Lời mời đã hết hạn.", không lộ tên Sự kiện, bỏ token khỏi tab`, async ({
    page,
  }) => {
    await mockIdentityApi(page);
    await mockOrganizerApi(page, { [`POST ${PREVIEW_PATH}`]: invalid });
    await page.goto(open);
    await expect(page.getByRole('heading', { name: INVALID_TITLE })).toBeVisible();
    await expect(page.getByText(INVALID_DESCRIPTION)).toBeVisible();
    await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
    await expect(loginLink(page)).toHaveCount(0);
    await expect.poll(() => storedValues(page)).not.toContain(TOKEN);
  });
}

test('lời mời hết hiệu lực lúc nhận (404) → màn hết hạn, token bị bỏ khỏi tab', async ({ page }) => {
  await signedIn(page, { [`POST ${PREVIEW_PATH}`]: () => preview(true), [`POST ${ACCEPT_PATH}`]: invalid });
  await page.goto(INVITE_URL);
  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: INVALID_TITLE })).toBeVisible();
  await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
  expect(await storedValues(page)).not.toContain(TOKEN);
});

test('người đã bị thu hồi ở Sự kiện (403 EVENT_ACCESS_REVOKED) → "Bạn không còn quyền ở Sự kiện này.", không còn nút nhận', async ({
  page,
}) => {
  await signedIn(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true),
    [`POST ${ACCEPT_PATH}`]: () => apiError(403, 'EVENT_ACCESS_REVOKED'),
  });
  await page.goto(INVITE_URL);
  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: 'Bạn không còn quyền ở Sự kiện này.' })).toBeVisible();
  await expect(acceptButton(page)).toHaveCount(0);
});

test('nhận lỗi 500 → banner tại chỗ, bấm lại được; xem trước lỗi 500 → banner kèm "Thử lại"', async ({ page }) => {
  let failPreview = true;
  let failAccept = true;
  await signedIn(page, {
    [`POST ${PREVIEW_PATH}`]: () => (failPreview ? apiError(500, 'INTERNAL_ERROR') : preview(true)),
    [`POST ${ACCEPT_PATH}`]: () => (failAccept ? apiError(500, 'INTERNAL_ERROR') : accepted()),
  });
  await page.goto(INVITE_URL);
  await expect(page.getByText('Chưa tải được lời mời')).toBeVisible();
  failPreview = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await acceptButton(page).click();
  await expect(page.getByText('Chưa nhận được lời mời')).toBeVisible();
  failAccept = false;
  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: ACCEPTED_TITLE })).toBeVisible();
});

/* Tạo tài khoản ngay trên trang lời mời (`POST /v1/identity/register-invited`, dạng `eventInvitationToken`). */

async function openRegistration(
  page: Page,
  register: () => Reply = () => ({ status: 201, body: { eventId: EVENT_ID, eventInvitation: acceptedBody(WITH_SCAN) } }),
) {
  let loggedIn = false;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => (loggedIn ? me(CONSENTED, { name: 'Phạm Dũng' }) : unauthenticated()),
    'POST /identity/register-invited': () => {
      const reply = register();
      if (reply.status === 201) loggedIn = true;
      return reply;
    },
  });
  await mockOrganizerApi(page, { [`POST ${PREVIEW_PATH}`]: () => preview(loggedIn ? true : null, WITH_SCAN) });
  await page.goto(INVITE_URL);
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  await createButton(page).click();
  return identityCalls;
}

async function fillRegistration(page: Page): Promise<void> {
  await page.getByLabel('Họ và tên', { exact: true }).fill('Phạm Dũng');
  await page.getByLabel('Số điện thoại', { exact: true }).fill('0901 234 567');
  await page.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Nhập lại mật khẩu', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox', { name: /đồng ý cho Tickee xử lý dữ liệu cá nhân/ }).check();
}

test('tạo tài khoản theo lời mời: không có ô email (hiện email đã che), body không có email, xong hiện màn xác nhận; token không lọt vào URL', async ({
  page,
}) => {
  const urls = recordUrls(page);
  const calls = await openRegistration(page);
  await expect(page.getByLabel(/^Email/)).toHaveCount(0);
  await expect(page.locator('[data-slot="invited-email"]')).toContainText(MASKED);
  await fillRegistration(page);
  await createButton(page).click();
  await expect(page.getByRole('heading', { name: ACCEPTED_TITLE })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mở Màn quét' })).toHaveAttribute('href', `/events/${EVENT_ID}`);
  expect(callsTo(calls, '/identity/register-invited').map((c) => c.body)).toEqual([
    { eventInvitationToken: TOKEN, name: 'Phạm Dũng', phone: PHONE, password: PASSWORD, consent: true },
  ]);
  expect(urlsWithToken(urls)).toEqual([]);
  expect(await storedValues(page)).not.toContain(TOKEN);
});

test('tạo tài khoản: email được mời đã có tài khoản (409 EMAIL_IN_USE) → banner và đường "Đăng nhập" về trang lời mời; số đã dùng → lỗi tại ô', async ({
  page,
}) => {
  let reply: Reply = apiError(409, 'EMAIL_IN_USE', { resolution: 'sign_in' });
  await openRegistration(page, () => reply);
  await fillRegistration(page);
  await createButton(page).click();
  await expect(page.getByText(/Email được mời đã có tài khoản/)).toBeVisible();
  const form = page.getByRole('form', { name: 'Tạo tài khoản' });
  await expect(form.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', `/dang-nhap${LOGIN_RETURN}`);

  reply = apiError(409, 'PHONE_IN_USE');
  await createButton(page).click();
  await expect(page.getByText('Số điện thoại này đã có tài khoản. Hãy đăng nhập.')).toBeVisible();
  await expect(page.getByText(/Email được mời đã có tài khoản/)).toHaveCount(0);
});

test('tạo tài khoản: lời mời hết hiệu lực giữa chừng (404) → màn hết hạn, token bị bỏ', async ({ page }) => {
  await openRegistration(page, invalid);
  await fillRegistration(page);
  await createButton(page).click();
  await expect(page.getByRole('heading', { name: INVALID_TITLE })).toBeVisible();
  expect(await storedValues(page)).not.toContain(TOKEN);
});

for (const matches of [false, true]) {
  test(`320px: ${matches ? 'xem trước và màn xác nhận' : 'màn sai email'} với tên dài không cuộn ngang`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 667 });
    const LONG_EVENT = 'Giải chạy bán marathon quốc tế Hà Nội mở rộng lần thứ mười hai năm 2026';
    await mockIdentityApi(page, {
      'GET /identity/me': () =>
        me(CONSENTED, { email: 'nguyen.thi.phuong.thao.hoang.le.minh.chau.2026@congty-to-chuc-su-kien-rat-dai.vn' }),
    });
    await mockOrganizerApi(page, {
      [`POST ${PREVIEW_PATH}`]: () => ({
        status: 200,
        body: {
          eventName: LONG_EVENT,
          organizationName: ORG_NAME,
          permissions: ['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'],
          maskedEmail: 'n***@congty-to-chuc-su-kien-rat-dai-oi-la-dai.vn',
          emailMatches: matches,
        },
      }),
      [`POST ${ACCEPT_PATH}`]: () => ({ status: 200, body: { ...acceptedBody(WITH_SCAN), eventName: LONG_EVENT } }),
    });
    await page.goto(INVITE_URL);
    if (!matches) {
      await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      return;
    }
    await expect(acceptButton(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await acceptButton(page).click();
    await expect(page.getByRole('link', { name: 'Mở Màn quét' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test('320px: form tạo tài khoản theo lời mời không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await openRegistration(page);
  await expect(page.locator('[data-slot="invited-email"]')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('đã đăng nhập nhưng chưa đồng ý NĐ 13 → màn đồng ý (returnTo=/loi-moi-su-kien, URL không có token) → "Đồng ý" → quay lại, token vẫn giữ → "Nhận lời mời" → màn xác nhận', async ({
  page,
}) => {
  const urls = recordUrls(page);
  let consentedAt: string | null = null;
  await mockIdentityApi(page, {
    'GET /identity/me': () => me(consentedAt),
    'POST /identity/consent': () => {
      consentedAt = CONSENTED;
      return me(consentedAt);
    },
  });
  const calls = await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true),
    [`POST ${ACCEPT_PATH}`]: () => accepted(),
  });
  await page.goto(INVITE_URL);
  await page.waitForURL((url) => url.pathname === '/dong-y');
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  expect(page.url()).not.toContain(TOKEN);
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(0);
  expect(await storedValues(page)).toContain(TOKEN);

  await page.getByRole('button', { name: 'Đồng ý', exact: true }).click();
  await page.waitForURL((url) => url.pathname === INVITE_PATH);
  expect(await storedValues(page)).toContain(TOKEN);
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${EMAIL}.`)).toBeVisible();

  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: ACCEPTED_TITLE })).toBeVisible();
  expect(callsTo(calls, ACCEPT_PATH).map((c) => c.body)).toEqual([{ token: TOKEN }]);
  expect(urlsWithToken(urls)).toEqual([]);
});

test('phiên hết giữa chừng (accept 401): sang đăng nhập với returnTo=/loi-moi-su-kien (URL không có token), token vẫn giữ trong tab', async ({
  page,
}) => {
  const urls = recordUrls(page);
  const calls = await signedIn(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true),
    [`POST ${ACCEPT_PATH}`]: unauthenticated,
  });
  await page.goto(INVITE_URL);
  await acceptButton(page).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  expect(page.url()).not.toContain(TOKEN);
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(1);
  expect(await storedValues(page)).toContain(TOKEN);
  expect(urlsWithToken(urls)).toEqual([]);
});
