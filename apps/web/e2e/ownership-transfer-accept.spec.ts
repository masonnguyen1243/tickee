import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, signInThroughForm, unauthenticated, type Call, type Reply } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Trang nhận quyền Owner `/nhan-quyen-owner#token` (Story 10.5-a) với API giả: xem trước công khai (tên BTC, việc Owner
 * quản lý, nhắc số điện thoại liên hệ, email đã che), đăng nhập rồi nhận và vào dashboard BTC, sai email kèm "Đăng xuất",
 * bốn trạng thái link mỗi trạng thái một câu. Không có form đăng ký ở trang này. Token chỉ đi trong body `POST`: không
 * bao giờ trong URL request hay `returnTo`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const TOKEN = 'Qw8_zX2-nBv5Lk1Jh4Gf7d';
const ACCEPT_PAGE = '/nhan-quyen-owner';
const ACCEPT_URL = `${ACCEPT_PAGE}#${TOKEN}`;
const LOGIN_RETURN = `?returnTo=${encodeURIComponent(ACCEPT_PAGE)}`;
const TITLE = `Bạn được mời nhận quyền Owner của ${ORG_NAME}.`;
const MASKED = 'a***@vidu.vn';
const PREVIEW_PATH = '/ownership-transfers/preview';
const ACCEPT_PATH = '/ownership-transfers/accept';

const preview = (emailMatches: boolean | null): Reply => ({
  status: 200,
  body: { organizationName: ORG_NAME, maskedEmail: MASKED, emailMatches },
});
const accepted = (): Reply => ({ status: 200, body: { organizationId: ORG_ID } });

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

const acceptButton = (page: Page) => page.getByRole('button', { name: 'Nhận quyền Owner' });
const loginLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Đăng nhập', exact: true });
const problem = (page: Page) => page.locator('[data-slot="ownership-transfer-problem"]');

/** Sau khi nhận: tài khoản là Owner của BTC, dashboard BTC tải được. */
const dashboard = (owned: () => boolean) => ({
  [`GET /orgs/${ORG_ID}`]: () => (owned() ? organization() : apiError(403, 'NOT_A_MEMBER')),
  'GET /me/memberships': () => memberships(owned() ? [{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }] : []),
});

test('chưa đăng nhập: tên BTC, việc Owner quản lý, nhắc số điện thoại, email đã che + "Đăng nhập", không có form đăng ký → đăng nhập (returnTo không chứa token) → "Nhận quyền Owner" → dashboard BTC', async ({
  page,
}) => {
  const urls = recordUrls(page);
  let loggedIn = false;
  let owned = false;
  await mockIdentityApi(page, {
    'GET /identity/me': () => (loggedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-in': () => {
      loggedIn = true;
      return { status: 200, body: { consentRequired: false } };
    },
  });
  const calls = await mockOrganizerApi(page, {
    ...dashboard(() => owned),
    [`POST ${PREVIEW_PATH}`]: () => preview(loggedIn ? true : null),
    [`POST ${ACCEPT_PATH}`]: () => {
      owned = true;
      return accepted();
    },
  });

  await page.goto(ACCEPT_URL);
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(page.getByText(`Lời mời gửi tới ${MASKED}.`)).toBeVisible();
  await expect(page.locator('[data-slot="ownership-transfer-scope"]')).toHaveText(
    `Bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của ${ORG_NAME}.`,
  );
  await expect(page.locator('[data-slot="ownership-transfer-phone-reminder"]')).toContainText(
    'Số điện thoại liên hệ của BTC vẫn là số của Owner cũ.',
  );
  // Đã giữ token trong tab: `#token` bị bỏ khỏi URL.
  expect(new URL(page.url()).hash).toBe('');
  expect(await storedValues(page)).toContain(TOKEN);
  await expect(loginLink(page)).toHaveAttribute('href', `/dang-nhap${LOGIN_RETURN}`);
  // Không đăng ký ngay trên trang này: chỉ một dòng hướng dẫn, không có nút hay ô nhập.
  await expect(page.locator('[data-slot="ownership-transfer-sign-up-hint"]')).toContainText(
    'Chưa có tài khoản? Đăng ký rồi mở lại link trong email.',
  );
  await expect(page.getByRole('button', { name: 'Tạo tài khoản' })).toHaveCount(0);
  await expect(page.getByRole('main').locator('input')).toHaveCount(0);
  await expect(acceptButton(page)).toHaveCount(0);

  await loginLink(page).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  await signInThroughForm(page);
  await page.waitForURL((url) => url.pathname === ACCEPT_PAGE);
  await expect(page.getByText(`Bạn đang đăng nhập bằng ${EMAIL}.`)).toBeVisible();
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(0);

  await acceptButton(page).click();
  await page.waitForURL(`**/btc/${ORG_ID}`);
  await expect(page.getByRole('main').getByText(ORG_NAME, { exact: true }).first()).toBeVisible();

  expect(callsTo(calls, ACCEPT_PATH).map((c) => c.body)).toEqual([{ token: TOKEN }]);
  expect(callsTo(calls, PREVIEW_PATH).every((c) => (c.body as { token: string }).token === TOKEN)).toBe(true);
  expect(urlsWithToken(urls)).toEqual([]);
  expect(await storedValues(page)).not.toContain(TOKEN);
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
  await page.goto(ACCEPT_URL);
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

test('sai email lúc nhận (409 OWNERSHIP_TRANSFER_EMAIL_MISMATCH): dùng email đã che của api, có "Đăng xuất"', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true),
    [`POST ${ACCEPT_PATH}`]: () => apiError(409, 'OWNERSHIP_TRANSFER_EMAIL_MISMATCH', { maskedEmail: 'b***@khac.vn' }),
  });
  await page.goto(ACCEPT_URL);
  await acceptButton(page).click();
  await expect(page.getByRole('heading', { name: 'Lời mời này gửi tới b***@khac.vn.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

const LINK_STATES = [
  [404, 'OWNERSHIP_TRANSFER_INVALID', 'invalid', 'Link nhận quyền Owner không đúng.'],
  [410, 'OWNERSHIP_TRANSFER_EXPIRED', 'expired', 'Lời mời nhận quyền Owner đã hết hạn.'],
  [409, 'OWNERSHIP_TRANSFER_USED', 'used', 'Lời mời nhận quyền Owner này đã được dùng.'],
  [409, 'OWNERSHIP_TRANSFER_CANCELLED', 'cancelled', 'Lời mời nhận quyền Owner này đã bị hủy.'],
] as const;

for (const [status, code, kind, title] of LINK_STATES) {
  test(`link ${kind} (${status} ${code}) lúc xem trước: câu riêng, không lộ tên BTC, bỏ token đã giữ`, async ({ page }) => {
    await mockIdentityApi(page);
    await mockOrganizerApi(page, { [`POST ${PREVIEW_PATH}`]: () => apiError(status, code) });
    await page.goto(ACCEPT_URL);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(problem(page)).toHaveAttribute('data-kind', kind);
    await expect(page.getByText(ORG_NAME)).toHaveCount(0);
    await expect(acceptButton(page)).toHaveCount(0);
    await expect(loginLink(page)).toHaveCount(0);
    expect(await storedValues(page)).not.toContain(TOKEN);
  });
}

test('không có token trong link: màn "Link nhận quyền Owner không đúng.", không gọi api xem trước', async ({ page }) => {
  await mockIdentityApi(page);
  const calls = await mockOrganizerApi(page);
  await page.goto(ACCEPT_PAGE);
  await expect(page.getByRole('heading', { name: 'Link nhận quyền Owner không đúng.' })).toBeVisible();
  expect(callsTo(calls, PREVIEW_PATH)).toHaveLength(0);
});

for (const [code, title] of [
  ['OWNERSHIP_TRANSFER_USED', 'Lời mời nhận quyền Owner này đã được dùng.'],
  ['OWNERSHIP_TRANSFER_CANCELLED', 'Lời mời nhận quyền Owner này đã bị hủy.'],
] as const) {
  test(`link đổi trạng thái lúc bấm nhận (409 ${code}): chuyển sang màn của trạng thái đó, bỏ token đã giữ`, async ({ page }) => {
    await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
    await mockOrganizerApi(page, {
      [`POST ${PREVIEW_PATH}`]: () => preview(true),
      [`POST ${ACCEPT_PATH}`]: () => apiError(409, code),
    });
    await page.goto(ACCEPT_URL);
    await acceptButton(page).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(acceptButton(page)).toHaveCount(0);
    expect(await storedValues(page)).not.toContain(TOKEN);
  });
}

test('BTC đang bị Tingee khóa lúc nhận (409 ORGANIZATION_LOCKED): hiện đúng câu của api, vẫn ở màn nhận, token còn giữ', async ({ page }) => {
  const LOCKED = 'BTC đang bị Tingee khóa, không chuyển quyền Owner được. Liên hệ Tingee.';
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => preview(true),
    [`POST ${ACCEPT_PATH}`]: () => ({
      status: 409,
      body: { error: { code: 'ORGANIZATION_LOCKED', message: LOCKED, details: null } },
    }),
  });
  await page.goto(ACCEPT_URL);
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await acceptButton(page).click();
  await expect(page.getByText('Chưa nhận được quyền Owner')).toBeVisible();
  await expect(page.getByText(LOCKED)).toBeVisible();
  // Mở khóa xong bấm lại được: nút còn đó, token chưa bị quên.
  await expect(acceptButton(page)).toBeEnabled();
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(1);
  expect(await storedValues(page)).toContain(TOKEN);
});

test('phiên hết lúc nhận (401): sang đăng nhập, returnTo không chứa token, token vẫn giữ trong tab', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, { [`POST ${PREVIEW_PATH}`]: () => preview(true), [`POST ${ACCEPT_PATH}`]: () => unauthenticated() });
  await page.goto(ACCEPT_URL);
  await acceptButton(page).click();
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  expect(await storedValues(page)).toContain(TOKEN);
});

test('tài khoản chưa đồng ý NĐ 13: sang màn đồng ý với returnTo là trang nhận quyền, không gọi nhận', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(null) });
  const calls = await mockOrganizerApi(page, { [`POST ${PREVIEW_PATH}`]: () => preview(true) });
  await page.goto(ACCEPT_URL);
  await page.waitForURL((url) => url.pathname !== ACCEPT_PAGE);
  expect(new URL(page.url()).search).toBe(LOGIN_RETURN);
  expect(callsTo(calls, ACCEPT_PATH)).toHaveLength(0);
});

test('lỗi máy chủ khi xem trước: banner "Chưa tải được lời mời" + "Thử lại"', async ({ page }) => {
  let failing = true;
  await mockIdentityApi(page);
  await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => (failing ? apiError(503, 'SERVICE_UNAVAILABLE') : preview(null)),
  });
  await page.goto(ACCEPT_URL);
  await expect(page.getByText('Chưa tải được lời mời')).toBeVisible();
  failing = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
});

test('320px: màn xem trước (chưa đăng nhập, đã đăng nhập) và màn sai email không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let signedIn = false;
  let matches: boolean | null = null;
  await mockIdentityApi(page, { 'GET /identity/me': () => (signedIn ? me(CONSENTED) : unauthenticated()) });
  await mockOrganizerApi(page, {
    [`POST ${PREVIEW_PATH}`]: () => ({
      status: 200,
      body: {
        organizationName: 'Ban Tổ Chức Giải Chạy Marathon Quốc Tế Thành Phố Hồ Chí Minh Mở Rộng',
        maskedEmail: 'm***@ten-mien-rat-dai-cua-mot-to-chuc-nao-do.vidu.vn',
        emailMatches: matches,
      },
    }),
  });
  await page.goto(ACCEPT_URL);
  await expect(loginLink(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // Token đã giữ trong tab: tải lại trang là đủ (đi tới cùng đường dẫn chỉ khác `#` không tải lại).
  signedIn = true;
  matches = true;
  await page.reload();
  await expect(acceptButton(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  matches = false;
  await page.reload();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

// Story 12.14-a: khối đang tải của `/nhan-quyen-owner` (chờ xem trước) là thẻ, bo `rounded.xl` 24 (DESIGN.md › Shapes);
// thanh tiêu đề đang tải giữ bo 16 như khối tải các trang khác (spec 12.11).
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('đang chờ xem trước: khối lớn bo 24, thanh tiêu đề bo 16; xem trước về thì hiện tên BTC', async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await mockIdentityApi(page, { 'GET /identity/me': () => unauthenticated() });
      await mockOrganizerApi(page, {
        [`POST ${PREVIEW_PATH}`]: async () => {
          await held;
          return preview(null);
        },
      });
      await page.goto(ACCEPT_URL);
      const loading = page.locator('[role="status"][aria-busy="true"]').filter({ hasText: 'Đang tải' });
      await expect(loading).toBeVisible();
      const [title, block] = await loading.locator('div[aria-hidden="true"]').all();
      await expect(title!).toHaveCSS('border-top-left-radius', '16px');
      await expect(block!).toHaveCSS('border-top-left-radius', '24px');
      await expect(block!).toHaveCSS('border-bottom-right-radius', '24px');
      expect(Math.round((await block!.boundingBox())!.height)).toBe(96);
      release();
      await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
    });
  });
}
