import type { Page, Request } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, PASSWORD, type Call, type Reply } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID, OTHER_ORG_ID } from './organizer-mock';

/*
 * Khối "Chuyển quyền Owner" ở Cài đặt BTC (Story 10.5-a) với API giả: nhập email → `Dialog` "Chuyển quyền Owner?" (gõ tên
 * BTC) → xác nhận lại bằng mật khẩu → lời mời đang chờ kèm "Hủy"; lỗi email tại ô, lỗi khác ở banner. Và `Dialog` của
 * Owner cũ khi BTC đã có Owner mới, kể cả lúc đang ở trang một Sự kiện.
 *
 * 14/12/2026: khối "Chuyển quyền Owner" đang ẩn khỏi Cài đặt (`SHOW_OWNERSHIP_TRANSFER` trong `cai-dat/page.tsx`), nên các
 * test dùng khối này bị `test.skip`; bật lại khối thì bỏ `.skip`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const base = `/btc/${ORG_ID}`;
const SETTINGS = `${base}/cai-dat`;
const TRANSFER_PATH = `/orgs/${ORG_ID}/ownership-transfer`;
const INVITEE = 'binh.tran@vidu.vn';
const TRANSFER_ID = '019a3b2c-0a05-7abc-8def-0123456789ab';
const RESEND_PATH = `${TRANSFER_PATH}/${TRANSFER_ID}/resend`;
const EVENT_ID = '019a3b2c-0705-7abc-8def-0123456789ab';

type Transfer = { id: string; email: string; expiresAt: string; createdAt: string; emailSentAt: string | null };
/** Lời mời đang chờ; mặc định email mời đã gửi (thẻ ghi "Đang chờ nhận" như trước Story 10.5-c). */
const pendingTransfer = (email = INVITEE, overrides: Partial<Transfer> = {}): Transfer => ({
  id: TRANSFER_ID,
  email,
  expiresAt: '2026-12-14T10:00:00+07:00',
  createdAt: '2026-12-07T10:00:00+07:00',
  emailSentAt: '2026-12-07T10:00:04+07:00',
  ...overrides,
});

type Options = {
  initial?: Transfer | null;
  /** Thay kết quả của lệnh mời sau khi đã qua xác nhận lại. */
  invite?: (body: { email: string; organizationName: string }) => Reply | undefined;
  /** Tắt đòi xác nhận lại (api trả kết quả ngay). */
  reauth?: boolean;
  /** Phản hồi của `POST …/ownership-transfer/:transferId/resend` thay cho luật mặc định (Story 10.5-c). */
  resend?: () => Reply | undefined;
  /** Phản hồi của `POST …/ownership-transfer/cancel` thay cho `204`. */
  cancel?: () => Reply | undefined;
};

async function openSettings(page: Page, { initial = null, invite, reauth = true, resend, cancel }: Options = {}) {
  const state: { transfer: Transfer | null } = { transfer: initial };
  const issued = new Set<string>();
  const reauthHeaders: (string | null)[] = [];
  let grants = 0;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/reauth': (request) => {
      if ((request.postDataJSON() as { password: string }).password !== PASSWORD) return apiError(401, 'INVALID_CREDENTIALS');
      grants += 1;
      const reauthToken = `tok-${grants}`;
      issued.add(reauthToken);
      return { status: 200, body: { reauthToken, expiresAt: '2026-12-07T10:05:00.000Z' } };
    },
  });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${TRANSFER_PATH}`]: () => ({ status: 200, body: { transfer: state.transfer } }),
    // Như api: kiểm body và luật của lệnh trước, tiêu lần xác nhận sau cùng.
    [`POST ${TRANSFER_PATH}`]: (request: Request) => {
      const body = request.postDataJSON() as { email: string; organizationName: string };
      const token = request.headers()['x-reauth-token'] ?? null;
      reauthHeaders.push(token);
      const early = invite?.(body);
      if (early) return early;
      if (reauth) {
        if (!token || !issued.has(token)) return apiError(403, 'REAUTH_REQUIRED', { method: 'password' });
        issued.delete(token);
      }
      // Như api thật: lời mời vừa tạo, job gửi email chưa chạy.
      state.transfer = pendingTransfer(body.email, { createdAt: new Date().toISOString(), emailSentAt: null });
      return { status: 201, body: { transfer: state.transfer } };
    },
    // Gửi lại theo id của lời mời đang hiện: id không phải lời mời đang chờ → 404 (như api).
    [`POST ${TRANSFER_PATH}/${TRANSFER_ID}/resend`]: () => {
      const custom = resend?.();
      if (custom) return custom;
      if (!state.transfer || state.transfer.id !== TRANSFER_ID) return apiError(404, 'NOT_FOUND');
      if (state.transfer.emailSentAt !== null) return apiError(409, 'INVITATION_EMAIL_ALREADY_SENT');
      return { status: 204 };
    },
    [`POST ${TRANSFER_PATH}/cancel`]: () => {
      const custom = cancel?.();
      if (custom) return custom;
      state.transfer = null;
      return { status: 204 };
    },
  });
  await page.goto(SETTINGS);
  await expect(section(page)).toBeVisible();
  return { calls, identityCalls, reauthHeaders, state };
}

const section = (page: Page) => page.locator('[data-slot="ownership-transfer"]');
const emailInput = (page: Page) => section(page).getByLabel('Email người nhận quyền');
const submit = (page: Page) => section(page).getByRole('button', { name: 'Chuyển quyền Owner' });
const confirmDialog = (page: Page) => page.getByRole('dialog', { name: 'Chuyển quyền Owner?' });
const nameInput = (page: Page) => confirmDialog(page).getByLabel('Gõ tên BTC để xác nhận');
const confirmButton = (page: Page) => confirmDialog(page).getByRole('button', { name: 'Chuyển quyền', exact: true });
const reauthDialog = (page: Page) => page.getByRole('dialog', { name: 'Xác nhận để tiếp tục' });
const pendingBox = (page: Page) => page.locator('[data-slot="ownership-transfer-pending"]');
const pendingStatus = (page: Page) => pendingBox(page).locator('[data-slot="ownership-transfer-status"]');
const resendButton = (page: Page) => pendingBox(page).getByRole('button', { name: /^Gửi lại/ });
const posts = (calls: Call[], path = TRANSFER_PATH) => calls.filter((c) => c.method === 'POST' && c.path === path);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.skip('mời: lỗi email tại ô → Dialog nêu hậu quả, nút tắt tới khi gõ đúng tên BTC → nhập mật khẩu → lời mời đang chờ hiện email và hạn giờ Việt Nam', async ({
  page,
}) => {
  const { calls, identityCalls, reauthHeaders } = await openSettings(page);
  await expect(page.getByRole('heading', { name: 'Cài đặt', exact: true })).toBeVisible();
  await expect(pendingBox(page)).toHaveCount(0);

  // Email trống, rồi sai dạng: lỗi tại ô, không mở Dialog, không gọi api.
  await submit(page).click();
  await expect(section(page).getByText('Nhập email người nhận quyền Owner.')).toBeVisible();
  await expect(emailInput(page)).toHaveAttribute('aria-invalid', 'true');
  await emailInput(page).fill('khong-phai-email');
  await submit(page).click();
  await expect(section(page).getByText('Email chưa đúng định dạng.')).toBeVisible();
  await expect(confirmDialog(page)).toHaveCount(0);
  expect(posts(calls)).toHaveLength(0);

  await emailInput(page).fill(`  ${INVITEE.toUpperCase()} `);
  await submit(page).click();
  await expect(confirmDialog(page)).toBeVisible();
  await expect(confirmDialog(page).getByText(`Sau khi ${INVITEE} nhận, bạn không còn quyền gì ở ${ORG_NAME}.`)).toBeVisible();
  await expect(confirmButton(page)).toBeDisabled();
  await expect(confirmDialog(page).getByText(`Gõ đúng "${ORG_NAME}" để bật nút Chuyển quyền.`)).toBeVisible();
  await nameInput(page).fill('CLB Cờ Vua');
  await expect(confirmButton(page)).toBeDisabled();
  await nameInput(page).fill(`${ORG_NAME} `);
  await expect(confirmDialog(page).getByText('Tên BTC đã khớp.')).toBeVisible();
  await expect(confirmButton(page)).toBeEnabled();

  // Api đòi xác nhận lại: Dialog này đóng, hộp mật khẩu mở; đúng mật khẩu thì lệnh mời tự gửi lại.
  await confirmButton(page).click();
  await expect(reauthDialog(page)).toBeVisible();
  await expect(confirmDialog(page)).toBeHidden();
  await reauthDialog(page).getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(reauthDialog(page)).toBeHidden();

  await expect(page.getByText(`Đã tạo lời mời nhận quyền Owner cho ${INVITEE}. Email đang được gửi.`)).toBeVisible();
  await expect(page.getByText(/Đã gửi lời mời/)).toHaveCount(0);
  // Story 10.5-c: lời mời vừa tạo, email chưa gửi xong.
  await expect(pendingStatus(page)).toHaveText('Đang gửi email…');
  await expect(resendButton(page)).toHaveCount(0);
  await expect(pendingBox(page).locator('[data-slot="ownership-transfer-email"]')).toHaveText(INVITEE);
  await expect(pendingBox(page).locator('[data-slot="ownership-transfer-expires"]')).toHaveText(
    'Hết hạn lúc 10:00 14/12/2026 (giờ Việt Nam)',
  );
  await expect(pendingBox(page).getByRole('button', { name: 'Hủy', exact: true })).toBeVisible();
  await expect(emailInput(page)).toHaveValue('');

  expect(posts(calls).map((c) => c.body)).toEqual([
    { email: INVITEE, organizationName: `${ORG_NAME} ` },
    { email: INVITEE, organizationName: `${ORG_NAME} ` },
  ]);
  expect(reauthHeaders).toEqual([null, 'tok-1']);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth').map((c) => c.body)).toEqual([{ password: PASSWORD }]);
});

test.skip('đóng hộp mật khẩu: không mời gì, không báo lỗi', async ({ page }) => {
  const { calls } = await openSettings(page);
  await emailInput(page).fill(INVITEE);
  await submit(page).click();
  await nameInput(page).fill(ORG_NAME);
  await confirmButton(page).click();
  await expect(reauthDialog(page)).toBeVisible();
  await reauthDialog(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(reauthDialog(page)).toBeHidden();
  await expect(pendingBox(page)).toHaveCount(0);
  await expect(section(page).locator('[data-slot="status-banner"]')).toHaveCount(0);
  expect(posts(calls)).toHaveLength(1);
});

test.skip('lời mời đang chờ: hiện email và hạn; "Hủy" hỏi lại bằng ConfirmDialog rồi bỏ lời mời', async ({ page }) => {
  const { calls } = await openSettings(page, { initial: pendingTransfer() });
  await expect(pendingBox(page).getByText(INVITEE)).toBeVisible();
  // Email mời đã gửi: "Đang chờ nhận", không có "Gửi lại".
  await expect(pendingStatus(page)).toHaveText('Đang chờ nhận');
  await expect(resendButton(page)).toHaveCount(0);
  await expect(section(page).getByText('Mời người khác thì lời mời đang chờ bị hủy.')).toBeVisible();

  await pendingBox(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hủy lời mời chuyển quyền?' });
  await expect(dialog.getByText(`Link đã gửi tới ${INVITEE} sẽ hết dùng. Bạn vẫn là Owner.`)).toBeVisible();
  // "Giữ lời mời": không gọi api.
  await dialog.getByRole('button', { name: 'Giữ lời mời' }).click();
  await expect(dialog).toBeHidden();
  expect(posts(calls, `${TRANSFER_PATH}/cancel`)).toHaveLength(0);
  await expect(pendingBox(page)).toBeVisible();

  await pendingBox(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await dialog.getByRole('button', { name: 'Hủy lời mời' }).click();
  await expect(page.getByText('Đã hủy lời mời chuyển quyền.')).toBeVisible();
  await expect(pendingBox(page)).toHaveCount(0);
  expect(posts(calls, `${TRANSFER_PATH}/cancel`)).toHaveLength(1);
});

// Story 10.5-c: trạng thái gửi email của lời mời đang chờ và "Gửi lại".
test.skip('lời mời chưa gửi được email: "Chưa gửi được email." kèm "Gửi lại" → POST resend không cần mật khẩu, toast, thẻ thành "Đang gửi email…"; gửi xong thì về "Đang chờ nhận"', async ({
  page,
}) => {
  const { calls, identityCalls, state } = await openSettings(page, { initial: pendingTransfer(INVITEE, { emailSentAt: null }) });
  await expect(pendingStatus(page)).toHaveText('Chưa gửi được email.');
  await expect(pendingStatus(page)).toHaveAttribute('data-state', 'failed');
  await resendButton(page).click();
  await expect(page.getByText('Đang gửi lại email mời.')).toBeVisible();
  await expect(reauthDialog(page)).toHaveCount(0);
  await expect(pendingStatus(page)).toHaveText('Đang gửi email…');
  await expect(resendButton(page)).toHaveCount(0);
  await expect(pendingBox(page).getByRole('button', { name: 'Hủy', exact: true })).toBeVisible();
  expect(posts(calls, RESEND_PATH)).toHaveLength(1);
  expect(posts(calls)).toHaveLength(0);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth')).toHaveLength(0);

  // Worker gửi xong: lần tự tải lại kế tiếp thấy `emailSentAt`.
  state.transfer = { ...state.transfer!, emailSentAt: new Date().toISOString() };
  await expect(pendingStatus(page)).toHaveText('Đang chờ nhận', { timeout: 15_000 });
  await expect(resendButton(page)).toHaveCount(0);
});

test.skip('"Gửi lại": email vừa được gửi (409) → toast, tải lại, thẻ về "Đang chờ nhận"; lỗi 500 → báo lỗi, bấm lại được', async ({
  page,
}) => {
  let fail = true;
  const { calls, state } = await openSettings(page, {
    initial: pendingTransfer(INVITEE, { emailSentAt: null }),
    resend: () => (fail ? apiError(500, 'INTERNAL_ERROR') : undefined),
  });
  await resendButton(page).click();
  await expect(page.getByText('Chưa gửi lại được email mời')).toBeVisible();
  await expect(pendingStatus(page)).toHaveText('Chưa gửi được email.');

  // Job cũ vừa gửi xong ở server: api từ chối gửi lại, trang tải lại.
  fail = false;
  state.transfer = { ...state.transfer!, emailSentAt: '2026-12-07T11:00:00+07:00' };
  await resendButton(page).click();
  await expect(page.getByText('Email mời đã được gửi. Đã tải lại.')).toBeVisible();
  await expect(pendingStatus(page)).toHaveText('Đang chờ nhận');
  await expect(resendButton(page)).toHaveCount(0);
  expect(posts(calls, RESEND_PATH)).toHaveLength(2);
});

test.skip('lời mời vừa tạo mà email mãi chưa gửi được: sau 2 phút thẻ tự chuyển từ "Đang gửi email…" sang "Chưa gửi được email." kèm "Gửi lại" (không cần tải lại trang)', async ({
  page,
}) => {
  // Đồng hồ của trang do test điều khiển, bắt đầu ở giờ thật (API giả đặt `createdAt` theo giờ thật).
  await page.clock.install({ time: new Date() });
  await openSettings(page, { reauth: false });
  await emailInput(page).fill(INVITEE);
  await submit(page).click();
  await nameInput(page).fill(ORG_NAME);
  await confirmButton(page).click();
  await expect(pendingStatus(page)).toHaveText('Đang gửi email…');

  // Còn trong 2 phút: vẫn đang gửi.
  await page.clock.fastForward(90_000);
  await expect(pendingStatus(page)).toHaveText('Đang gửi email…');
  await expect(resendButton(page)).toHaveCount(0);

  // Quá 2 phút kể từ lúc tạo.
  await page.clock.fastForward(40_000);
  await expect(pendingStatus(page)).toHaveText('Chưa gửi được email.');
  await expect(pendingStatus(page)).toHaveAttribute('aria-live', 'polite');
  await expect(resendButton(page)).toBeVisible();
});

test.skip('lời mời đã bị thay ở nơi khác trong lúc thẻ còn mở: "Gửi lại" gọi đúng id đang hiện → 404 → toast và tải lại, không gửi cho người nhận mới', async ({
  page,
}) => {
  const { calls, state } = await openSettings(page, { initial: pendingTransfer(INVITEE, { emailSentAt: null }) });
  await expect(resendButton(page)).toBeVisible();
  // Tab khác vừa mời người khác: lời mời đang chờ của BTC giờ mang id khác.
  state.transfer = pendingTransfer('nguoi.khac@vidu.vn', { id: '019a3b2c-0a06-7abc-8def-0123456789ab', emailSentAt: null });
  await resendButton(page).click();
  await expect(page.getByText('Lời mời này đã được nhận hoặc không còn. Đã tải lại.')).toBeVisible();
  await expect(pendingBox(page).locator('[data-slot="ownership-transfer-email"]')).toHaveText('nguoi.khac@vidu.vn');
  expect(posts(calls, RESEND_PATH)).toHaveLength(1);
});

// Người kia vừa nhận quyền ở nơi khác: lệnh của Owner cũ nhận `403 FORBIDDEN_ROLE` → toast và làm mới quyền.
const NO_LONGER_OWNER = 'Bạn không còn là Owner của BTC này.';
const accessLoads = (calls: Call[]) =>
  calls.filter((c) => c.method === 'GET' && (c.path === `/orgs/${ORG_ID}` || c.path === '/me/memberships')).length;

test.skip('mời nhận 403 FORBIDDEN_ROLE: Dialog đóng, toast "Bạn không còn là Owner của BTC này.", tải lại quyền, không có lời mời', async ({
  page,
}) => {
  const { calls } = await openSettings(page, { invite: () => apiError(403, 'FORBIDDEN_ROLE', { permission: 'members.manage' }) });
  await emailInput(page).fill(INVITEE);
  await submit(page).click();
  await nameInput(page).fill(ORG_NAME);
  const before = accessLoads(calls);
  await confirmButton(page).click();
  await expect(page.getByText(NO_LONGER_OWNER)).toBeVisible();
  await expect(confirmDialog(page)).toBeHidden();
  await expect(reauthDialog(page)).toHaveCount(0);
  await expect(pendingBox(page)).toHaveCount(0);
  await expect.poll(() => accessLoads(calls)).toBeGreaterThan(before);
});

test.skip('hủy nhận 403 FORBIDDEN_ROLE: hộp hủy đóng, toast "Bạn không còn là Owner của BTC này.", tải lại quyền', async ({ page }) => {
  const { calls } = await openSettings(page, {
    initial: pendingTransfer(),
    cancel: () => apiError(403, 'FORBIDDEN_ROLE', { permission: 'members.manage' }),
  });
  await pendingBox(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Hủy lời mời chuyển quyền?' });
  const before = accessLoads(calls);
  await dialog.getByRole('button', { name: 'Hủy lời mời' }).click();
  await expect(page.getByText(NO_LONGER_OWNER)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Đã hủy lời mời chuyển quyền.')).toHaveCount(0);
  await expect.poll(() => accessLoads(calls)).toBeGreaterThan(before);
});

test.skip('gửi lại nhận 403 FORBIDDEN_ROLE: toast "Bạn không còn là Owner của BTC này.", tải lại quyền, không báo đã gửi lại', async ({
  page,
}) => {
  const { calls } = await openSettings(page, {
    initial: pendingTransfer(INVITEE, { emailSentAt: null }),
    resend: () => apiError(403, 'FORBIDDEN_ROLE', { permission: 'members.manage' }),
  });
  const before = accessLoads(calls);
  await resendButton(page).click();
  await expect(page.getByText(NO_LONGER_OWNER)).toBeVisible();
  await expect(page.getByText('Đang gửi lại email mời.')).toHaveCount(0);
  await expect.poll(() => accessLoads(calls)).toBeGreaterThan(before);
});

test.skip('email của chính Owner (409 OWNERSHIP_TRANSFER_SELF): Dialog đóng, lỗi hiện tại ô email', async ({ page }) => {
  await openSettings(page, { invite: () => apiError(409, 'OWNERSHIP_TRANSFER_SELF') });
  await emailInput(page).fill(EMAIL);
  await submit(page).click();
  await nameInput(page).fill(ORG_NAME);
  await confirmButton(page).click();
  await expect(confirmDialog(page)).toBeHidden();
  await expect(section(page).getByText('Đây là email của bạn. Bạn đang là Owner của BTC.')).toBeVisible();
  await expect(emailInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(reauthDialog(page)).toHaveCount(0);
});

test.skip('quá hạn mức (429) và tên BTC vừa đổi (422): báo trong Dialog, không mở hộp mật khẩu', async ({ page }) => {
  let reply: Reply = apiError(429, 'OWNERSHIP_TRANSFER_LIMIT_REACHED');
  await openSettings(page, { invite: () => reply });
  await emailInput(page).fill(INVITEE);
  await submit(page).click();
  await nameInput(page).fill(ORG_NAME);
  await confirmButton(page).click();
  await expect(confirmDialog(page).getByText('Đã đạt giới hạn lời mời')).toBeVisible();
  await expect(reauthDialog(page)).toHaveCount(0);

  reply = apiError(422, 'OWNERSHIP_TRANSFER_NAME_MISMATCH');
  await confirmButton(page).click();
  await expect(confirmDialog(page).getByText(/Tên BTC gõ lại chưa đúng\./)).toBeVisible();
  await expect(nameInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(pendingBox(page)).toHaveCount(0);
});

test.skip('lỗi sau khi đã xác nhận lại (Dialog đã đóng): banner ngay dưới form', async ({ page }) => {
  let attempts = 0;
  await openSettings(page, {
    // Lần đầu để api đòi xác nhận lại; lần gửi lại (có header) thì máy chủ lỗi.
    invite: () => ((attempts += 1) === 1 ? undefined : apiError(503, 'SERVICE_UNAVAILABLE')),
  });
  await emailInput(page).fill(INVITEE);
  await submit(page).click();
  await nameInput(page).fill(ORG_NAME);
  await confirmButton(page).click();
  await reauthDialog(page).getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(reauthDialog(page)).toBeHidden();
  await expect(section(page).getByText('Chưa gửi được lời mời')).toBeVisible();
  await expect(emailInput(page)).toHaveValue(INVITEE);
  await expect(pendingBox(page)).toHaveCount(0);
});

test.skip('320px: khối chuyển quyền, lời mời đang chờ và Dialog không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  // Email chưa gửi được: thẻ có thêm nút "Gửi lại" cạnh "Hủy" (Story 10.5-c).
  await openSettings(page, {
    initial: pendingTransfer('mot.dia.chi.email.rat.dai.cua.nguoi.nhan.quyen@ten-mien-rat-dai.vidu.vn', { emailSentAt: null }),
  });
  await expect(resendButton(page)).toBeVisible();
  await expect(pendingBox(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await emailInput(page).fill('mot.dia.chi.email.rat.dai.cua.nguoi.nhan.quyen@ten-mien-rat-dai.vidu.vn');
  await submit(page).click();
  await expect(confirmDialog(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('Thành viên Sự kiện mở Cài đặt BTC: empty-state "Chỉ Owner", không gọi api chuyển quyền', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships(
        [],
        [
          {
            eventId: EVENT_ID,
            eventName: 'Giải cờ nhanh',
            organizationId: ORG_ID,
            organizationName: ORG_NAME,
            permissions: ['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'],
            status: 'published',
            ended: false,
            startsAt: '2026-12-20T19:00:00+07:00',
          },
        ],
      ),
  });
  await page.goto(SETTINGS);
  await expect(page.getByText('Chỉ Owner xem được mục này.')).toBeVisible();
  await expect(section(page)).toHaveCount(0);
  expect(calls.filter((c) => c.path.includes('ownership-transfer'))).toEqual([]);
});

// ---------------------------------------------------------------------------------------------------------------
// Owner cũ sau khi chuyển quyền
// ---------------------------------------------------------------------------------------------------------------

const newOwnerDialog = (page: Page) => page.getByRole('dialog', { name: `${ORG_NAME} đã có Owner mới.` });

test.skip('Owner cũ đang ở Cài đặt: request kế tiếp nhận NOT_A_MEMBER → Dialog "{BTC} đã có Owner mới. Bạn không còn quyền ở BTC này.", không đóng được; "Đồng ý" → /btc: empty-state "Bạn không còn là Owner của BTC nào." + "Đăng xuất" (Story 11.5)', async ({
  page,
}) => {
  let transferred = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => (transferred ? apiError(403, 'NOT_A_MEMBER') : organization()),
    'GET /me/memberships': () => memberships(transferred ? [] : [{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${TRANSFER_PATH}`]: () => ({ status: 200, body: { transfer: pendingTransfer() } }),
    // Người kia vừa nhận: mọi lệnh của Owner cũ ở BTC bị guard chặn.
    [`POST ${TRANSFER_PATH}/cancel`]: () => apiError(403, 'NOT_A_MEMBER'),
  });
  await page.goto(SETTINGS);
  await expect(pendingBox(page)).toBeVisible();

  transferred = true;
  await pendingBox(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('dialog', { name: 'Hủy lời mời chuyển quyền?' }).getByRole('button', { name: 'Hủy lời mời' }).click();

  await expect(newOwnerDialog(page)).toBeVisible();
  await expect(newOwnerDialog(page).getByText('Bạn không còn quyền ở BTC này.')).toBeVisible();
  await expect(newOwnerDialog(page).getByRole('button', { name: 'Đóng' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(newOwnerDialog(page)).toBeVisible();
  await newOwnerDialog(page).getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(newOwnerDialog(page)).toHaveCount(0);
  // BTC duy nhất đã chuyển, `me.kind` vẫn `owner_account`: empty-state của Owner cũ.
  const empty = page.locator('[data-slot="empty-state"]');
  await expect(empty.getByText('Bạn không còn là Owner của BTC nào.')).toBeVisible();
  await expect(empty.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
});

test('Owner cũ đang ở trang một Sự kiện: request của Sự kiện nhận NOT_A_MEMBER → tải lại memberships, BTC không còn → cùng Dialog; "Đồng ý" → BTC còn lại', async ({
  page,
}) => {
  let transferred = false;
  const OTHER_NAME = 'Giải Chạy Bộ Sáng';
  const other = { organizationId: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' };
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    [`GET /orgs/${OTHER_ORG_ID}`]: () => organization({ id: OTHER_ORG_ID, name: OTHER_NAME }),
    'GET /me/memberships': () =>
      memberships(transferred ? [other] : [{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }, other]),
    // Quyền vừa chuyển ngay trước request này: guard trả `403 NOT_A_MEMBER` cho mọi route của Sự kiện.
    [`GET /orgs/${ORG_ID}/events/${EVENT_ID}`]: () => {
      transferred = true;
      return apiError(403, 'NOT_A_MEMBER');
    },
  });
  await page.goto(`${base}/su-kien/${EVENT_ID}`);

  await expect(newOwnerDialog(page)).toBeVisible();
  await expect(newOwnerDialog(page).getByText('Bạn không còn quyền ở BTC này.')).toBeVisible();
  expect(calls.filter((c) => c.path === '/me/memberships').length).toBeGreaterThanOrEqual(2);
  await newOwnerDialog(page).getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL(`**/btc/${OTHER_ORG_ID}`);
  await expect(page.getByRole('main').getByText(OTHER_NAME, { exact: true }).first()).toBeVisible();
});

test.skip('không tải lại được memberships (503): NOT_A_MEMBER của route cấp BTC vẫn mở Dialog "đã có Owner mới"', async ({ page }) => {
  let transferred = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () =>
      transferred ? apiError(503, 'SERVICE_UNAVAILABLE') : memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${TRANSFER_PATH}`]: () => ({ status: 200, body: { transfer: pendingTransfer() } }),
    [`POST ${TRANSFER_PATH}/cancel`]: () => apiError(403, 'NOT_A_MEMBER'),
  });
  await page.goto(SETTINGS);
  await expect(pendingBox(page)).toBeVisible();

  transferred = true;
  await pendingBox(page).getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('dialog', { name: 'Hủy lời mời chuyển quyền?' }).getByRole('button', { name: 'Hủy lời mời' }).click();
  await expect(newOwnerDialog(page)).toBeVisible();
});

test('không tải lại được memberships (503): EVENT_NOT_FOUND của route Sự kiện không mở Dialog, trang giữ "Không tìm thấy Sự kiện"', async ({
  page,
}) => {
  let failing = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () =>
      failing ? apiError(503, 'SERVICE_UNAVAILABLE') : memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events/${EVENT_ID}`]: () => {
      failing = true;
      return apiError(403, 'NOT_A_MEMBER');
    },
  });
  await page.goto(`${base}/su-kien/${EVENT_ID}`);
  await expect(page.getByText('Không tìm thấy Sự kiện này.')).toBeVisible();
  // Lần tải lại memberships đã chạy và lỗi (kể cả các lần thử lại của nó): không đoán là mất BTC.
  await expect.poll(() => calls.filter((c) => c.path === '/me/memberships').length).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
