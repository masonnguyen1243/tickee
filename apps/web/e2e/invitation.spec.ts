import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, PASSWORD, PHONE, signInThroughForm, unauthenticated, type Call, type Reply } from './identity-mock';
import { mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Màn nhận lời mời làm Admin `/loi-moi-btc#token` (Story 2.4) với API giả: xem trước công khai, đăng nhập rồi quay lại
 * nhận (hoặc tạo tài khoản ngay trên trang), sai email, link hết hạn/đã dùng/không hợp lệ.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const TOKEN = 'Qx7n2VbL9pTzR4mK8sWd1A';
const INVITE_URL = `/loi-moi-btc#${TOKEN}`;
const INVITED_TITLE = `Bạn được mời làm Admin của ${ORG_NAME}.`;
const CONTACT_OWNER = 'Liên hệ Owner để nhận link mới.';

const accepted = (): Reply => ({ status: 200, body: { organizationId: ORG_ID, organizationName: ORG_NAME, role: 'admin' } });
const MASKED_EMAIL = 'a***@vidu.vn';
const previewOk = (): Reply => ({ status: 200, body: { organizationName: ORG_NAME, maskedEmail: MASKED_EMAIL } });
/** Lựa chọn khi chưa đăng nhập: link "Đăng nhập" (về lại trang này) và nút "Tạo tài khoản". */
const loginLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true });
const createButton = (page: Page) => page.getByRole('button', { name: 'Tạo tài khoản', exact: true });

/** Ghi lại URL mọi request trình duyệt gửi đi (kiểm token không bao giờ nằm trong URL). */
function recordUrls(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

const callsTo = (calls: Call[], path: string) => calls.filter((c) => c.path === path);

test('chưa đăng nhập: tên BTC + "Đăng nhập" / "Tạo tài khoản" → đăng nhập (returnTo không chứa token) → quay lại nhận → dashboard', async ({
  page,
}) => {
  const urls = recordUrls(page);
  let signedIn = false;
  let isMember = false;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-in': () => {
      signedIn = true;
      return { status: 200, body: { consentRequired: false } };
    },
  });
  const calls = await mockOrganizerApi(page, {
    'POST /org-invitations/preview': previewOk,
    'POST /org-invitations/accept': () => {
      isMember = true;
      return accepted();
    },
    [`GET /orgs/${ORG_ID}`]: () => (isMember ? organization({ role: 'admin' }) : apiError(403, 'NOT_A_MEMBER')),
    'GET /me/memberships': () => ({
      status: 200,
      body: isMember ? [{ organizationId: ORG_ID, name: ORG_NAME, role: 'admin' }] : [],
    }),
  });

  await page.goto(INVITE_URL);
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  // Đã giữ token trong tab: `#token` bị bỏ khỏi URL (thanh địa chỉ, lịch sử, `returnTo` dựng từ URL hiện tại).
  expect(new URL(page.url()).hash).toBe('');
  expect(new URL(page.url()).pathname).toBe('/loi-moi-btc');
  await expect(createButton(page)).toBeVisible();
  await loginLink(page).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(`?returnTo=${encodeURIComponent('/loi-moi-btc')}`);

  await signInThroughForm(page);
  await page.waitForURL((url) => url.pathname === '/loi-moi-btc');
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${EMAIL}.`)).toBeVisible();

  await page.getByRole('button', { name: 'Nhận lời mời' }).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  await expect(page.getByRole('heading', { name: ORG_NAME })).toBeVisible();

  const accepts = callsTo(calls, '/org-invitations/accept');
  expect(accepts.map((c) => c.body)).toEqual([{ token: TOKEN }]);
  expect(callsTo(calls, '/org-invitations/preview').every((c) => (c.body as { token: string }).token === TOKEN)).toBe(
    true,
  );
  // Token chỉ đi trong body: không request nào (trang web, RSC, api) mang token trong đường dẫn hay query. Phần `#`
  // không bao giờ rời trình duyệt.
  expect(
    urls.filter((u) => {
      const url = new URL(u);
      return `${url.pathname}${url.search}`.includes(TOKEN);
    }),
  ).toEqual([]);
  // Đã nhận xong thì token không còn được giữ trong tab.
  expect(await page.evaluate(() => Object.values({ ...window.sessionStorage }))).not.toContain(TOKEN);
});

test('đã đăng nhập: "Nhận lời mời" → dashboard BTC với vai Admin, danh sách BTC được tải lại', async ({ page }) => {
  let isMember = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    'POST /org-invitations/preview': previewOk,
    'POST /org-invitations/accept': () => {
      isMember = true;
      return accepted();
    },
    [`GET /orgs/${ORG_ID}`]: () => organization({ role: 'admin' }),
    'GET /me/memberships': () => ({
      status: 200,
      body: isMember ? [{ organizationId: ORG_ID, name: ORG_NAME, role: 'admin' }] : [],
    }),
  });
  await page.goto(INVITE_URL);
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  const membershipsBefore = callsTo(calls, '/me/memberships').length;

  await page.getByRole('button', { name: 'Nhận lời mời' }).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  await expect(page.getByRole('heading', { name: ORG_NAME })).toBeVisible();
  // Admin không thấy mục chỉ Owner.
  await expect(page.getByRole('link', { name: 'Thành viên' })).toHaveCount(0);
  await expect.poll(() => callsTo(calls, '/me/memberships').length).toBeGreaterThan(membershipsBefore);
});

test('sai email: email lời mời đã che + "Đăng xuất" → màn đăng nhập (quay lại link), không vào BTC', async ({ page }) => {
  let signedIn = true;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => (signedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-out': () => {
      signedIn = false;
      return { status: 204 };
    },
  });
  await mockOrganizerApi(page, {
    'POST /org-invitations/preview': previewOk,
    'POST /org-invitations/accept': () => apiError(403, 'INVITATION_EMAIL_MISMATCH', { maskedEmail: 'b***@vidu.vn' }),
  });
  await page.goto(INVITE_URL);
  await page.getByRole('button', { name: 'Nhận lời mời' }).click();
  await expect(page.getByRole('heading', { name: 'Lời mời này gửi tới b***@vidu.vn.' })).toBeVisible();
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${EMAIL}.`, { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(`?returnTo=${encodeURIComponent('/loi-moi-btc')}`);
  expect(identityCalls.filter((c) => c.path === '/identity/sign-out')).toHaveLength(1);
  expect(await page.evaluate(() => Object.values({ ...window.sessionStorage }))).toContain(TOKEN);
});

const UNUSABLE: [string, Reply, string][] = [
  ['hết hạn', apiError(410, 'INVITATION_EXPIRED'), 'Link mời đã hết hạn.'],
  ['đã dùng', apiError(409, 'INVITATION_USED'), 'Link mời đã được dùng.'],
  ['sai hoặc đã thu hồi', apiError(404, 'INVITATION_INVALID'), 'Link mời không hợp lệ.'],
];
for (const [label, reply, title] of UNUSABLE) {
  test(`link ${label}: "${title}" + "${CONTACT_OWNER}", không có nút nhận`, async ({ page }) => {
    await mockIdentityApi(page);
    await mockOrganizerApi(page, { 'POST /org-invitations/preview': () => reply });
    await page.goto(INVITE_URL);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText(CONTACT_OWNER)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nhận lời mời' })).toHaveCount(0);
    await expect(loginLink(page)).toHaveCount(0);
    await expect(createButton(page)).toHaveCount(0);
  });
}

test('link thiếu token: "Link mời không hợp lệ." mà không gọi api xem trước', async ({ page }) => {
  await mockIdentityApi(page);
  const calls = await mockOrganizerApi(page);
  await page.goto('/loi-moi-btc');
  await expect(page.getByRole('heading', { name: 'Link mời không hợp lệ.' })).toBeVisible();
  await expect(page.getByText(CONTACT_OWNER)).toBeVisible();
  expect(callsTo(calls, '/org-invitations/preview')).toHaveLength(0);
});

test('đã đăng nhập nhưng chưa đồng ý NĐ 13 → màn đồng ý, quay lại link sau khi đồng ý', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(null) });
  await mockOrganizerApi(page, { 'POST /org-invitations/preview': previewOk });
  await page.goto(INVITE_URL);
  await page.waitForURL((url) => url.pathname === '/dong-y');
  expect(new URL(page.url()).search).toBe(`?returnTo=${encodeURIComponent('/loi-moi-btc')}`);
});


/* Tạo tài khoản ngay trên trang lời mời Admin (`POST /v1/identity/register-invited`). */

const nameField = (page: Page) => page.getByLabel('Họ và tên', { exact: true });
const phoneField = (page: Page) => page.getByLabel('Số điện thoại', { exact: true });
const passwordField = (page: Page) => page.getByLabel('Mật khẩu', { exact: true });
const repeatField = (page: Page) => page.getByLabel('Nhập lại mật khẩu', { exact: true });
const consentBox = (page: Page) => page.getByRole('checkbox', { name: /đồng ý cho Tickee xử lý dữ liệu cá nhân/ });
const submitButton = (page: Page) => page.getByRole('button', { name: 'Tạo tài khoản', exact: true });

async function fillRegistration(page: Page): Promise<void> {
  await nameField(page).fill('Trần Bình');
  await phoneField(page).fill('0901 234 567');
  await passwordField(page).fill(PASSWORD);
  await repeatField(page).fill(PASSWORD);
  await consentBox(page).check();
}

/** Trang lời mời Admin khi chưa đăng nhập; `register` trả lời `register-invited` (201 → đã đăng nhập và là Admin). */
async function openRegistration(
  page: Page,
  register: () => Reply = () => ({ status: 201, body: { organizationId: ORG_ID } }),
) {
  let member = false;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => (member ? me(CONSENTED, { email: null, name: 'Trần Bình' }) : unauthenticated()),
    'POST /identity/register-invited': () => {
      const reply = register();
      if (reply.status === 201) member = true;
      return reply;
    },
  });
  await mockOrganizerApi(page, {
    'POST /org-invitations/preview': () => (member ? apiError(409, 'INVITATION_USED') : previewOk()),
    [`GET /orgs/${ORG_ID}`]: () => (member ? organization({ role: 'admin' }) : apiError(403, 'NOT_A_MEMBER')),
    'GET /me/memberships': () => ({
      status: 200,
      body: member ? [{ organizationId: ORG_ID, name: ORG_NAME, role: 'admin' }] : [],
    }),
  });
  await page.goto(INVITE_URL);
  await expect(page.getByRole('heading', { name: INVITED_TITLE })).toBeVisible();
  await createButton(page).click();
  return identityCalls;
}

test('tạo tài khoản: email của lời mời hiện chỉ đọc, gửi token trong body, xong thì vào dashboard BTC; token không lọt vào URL', async ({
  page,
}) => {
  const urls = recordUrls(page);
  const calls = await openRegistration(page);
  const invitedEmail = page.getByLabel('Email của lời mời', { exact: true });
  await expect(invitedEmail).toHaveValue(MASKED_EMAIL);
  await expect(invitedEmail).toHaveAttribute('readonly', '');
  // Email đã che (không phải địa chỉ thật): không để trình duyệt gợi ý hay lưu.
  await expect(invitedEmail).toHaveAttribute('autocomplete', 'off');
  // Không có ô email để nhập.
  await expect(page.getByLabel('Email (không bắt buộc)')).toHaveCount(0);

  await fillRegistration(page);
  await submitButton(page).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  await expect(page.getByRole('heading', { name: ORG_NAME })).toBeVisible();
  expect(callsTo(calls, '/identity/register-invited').map((c) => c.body)).toEqual([
    { invitationToken: TOKEN, name: 'Trần Bình', phone: PHONE, password: PASSWORD, consent: true },
  ]);
  expect(
    urls.filter((u) => {
      const url = new URL(u);
      return `${url.pathname}${url.search}`.includes(TOKEN);
    }),
  ).toEqual([]);
  expect(await page.evaluate(() => Object.values({ ...window.sessionStorage }))).not.toContain(TOKEN);
});

test('tạo tài khoản: "Quay lại" về hai lựa chọn; thiếu họ tên và chưa đồng ý → lỗi tại ô, không gọi api', async ({ page }) => {
  const calls = await openRegistration(page);
  await phoneField(page).fill('0901234567');
  await passwordField(page).fill(PASSWORD);
  await repeatField(page).fill(PASSWORD);
  await submitButton(page).click();
  await expect(page.getByText('Nhập họ và tên.')).toBeVisible();
  await expect(page.getByText('Bạn cần đồng ý để tạo tài khoản.')).toBeVisible();
  expect(callsTo(calls, '/identity/register-invited')).toHaveLength(0);
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(loginLink(page)).toBeVisible();
  await expect(createButton(page)).toBeVisible();
});

test('tạo tài khoản: email của lời mời đã có tài khoản (sign_in) → nút Đăng nhập, quay lại link mời, không kèm token', async ({
  page,
}) => {
  await openRegistration(page, () => apiError(409, 'EMAIL_IN_USE', { resolution: 'sign_in' }));
  await fillRegistration(page);
  await submitButton(page).click();
  await expect(page.getByText('Email của lời mời đã có tài khoản.')).toBeVisible();
  const login = page.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true });
  const href = (await login.getAttribute('href'))!;
  expect(href).toBe(`/dang-nhap?returnTo=${encodeURIComponent('/loi-moi-btc')}`);
  expect(href).not.toContain(TOKEN);
});

test('tạo tài khoản: tài khoản cũ chưa có mật khẩu (reset_password) → dẫn tới "Quên mật khẩu", quay lại link mời', async ({
  page,
}) => {
  await openRegistration(page, () => apiError(409, 'EMAIL_IN_USE', { resolution: 'reset_password' }));
  await fillRegistration(page);
  await submitButton(page).click();
  await expect(page.getByText('Email của lời mời đã có tài khoản chưa đặt mật khẩu.')).toBeVisible();
  const forgot = page.getByRole('link', { name: 'Quên mật khẩu', exact: true });
  const href = (await forgot.getAttribute('href'))!;
  expect(href).toBe(`/quen-mat-khau?returnTo=${encodeURIComponent('/loi-moi-btc')}`);
  expect(href).not.toContain(TOKEN);
  await forgot.click();
  await page.waitForURL((url) => url.pathname === '/quen-mat-khau');
});

test('tạo tài khoản: số điện thoại đã có tài khoản → lỗi tại ô số điện thoại', async ({ page }) => {
  await openRegistration(page, () => apiError(409, 'PHONE_IN_USE'));
  await fillRegistration(page);
  await submitButton(page).click();
  await expect(page.getByText('Số điện thoại này đã có tài khoản. Hãy đăng nhập.')).toBeVisible();
  await expect(phoneField(page)).toHaveAttribute('aria-invalid', 'true');
});

test('tài khoản không email nhận lời mời mà email đã thuộc tài khoản khác (409 EMAIL_IN_USE) → thông báo rõ, không vào BTC', async ({
  page,
}) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED, { email: null }) });
  await mockOrganizerApi(page, {
    'POST /org-invitations/preview': previewOk,
    'POST /org-invitations/accept': () => apiError(409, 'EMAIL_IN_USE'),
  });
  await page.goto(INVITE_URL);
  // Tài khoản không email hiện bằng số điện thoại.
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${PHONE}.`)).toBeVisible();
  await page.getByRole('button', { name: 'Nhận lời mời' }).click();
  await expect(page.getByText('Email của lời mời đã thuộc tài khoản khác.')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/loi-moi-btc');
});
