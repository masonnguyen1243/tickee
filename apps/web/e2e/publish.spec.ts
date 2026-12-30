import type { Locator, Page } from '@playwright/test';
import type { EventSaleReason } from '@tickee/contracts';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler } from './identity-mock';
import { fakeEventSource } from './live-mock';
import {
  ALWAYS_CONDITIONS,
  memberships, mockOrganizerApi,
  organization,
  ORG_ID,
  ORG_LIVE_URL,
  ORGANIZATION_LOCKED_MESSAGE,
  readiness,
  saleStatus,
  statusNotice,
} from './organizer-mock';

/*
 * Wizard bước 4 "Xem trước & mở bán" (Story 2.10): danh sách điều kiện chưa đạt kèm link sửa nhanh, nút "Mở bán" tắt có
 * lý do, mở bán xong hiện link công khai + "Sao chép link". API giả có trạng thái: điều kiện tính từ Sự kiện hiện tại
 * (chính sách hoàn vé) cộng các mã ép thêm từ test. Story 7.4-b: BTC hoặc Sự kiện bị khóa → wizard `thiet-lap` chỉ đọc
 * (không "Lưu nháp", "Tiếp", "Mở bán"); tạo Sự kiện khi BTC bị khóa → banner câu của api.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0700-7abc-8def-0123456789ab';
const SLUG = 'giai-chay-ha-noi-2026-a2b3';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const SALE_STATUS_PATH = `/orgs/${ORG_ID}/event-sale-status`;
const PAID_CONDITIONS = [...ALWAYS_CONDITIONS, 'PAYOUT_ACCOUNT_LINKED', 'PAID_PRICE_MINIMUM'];

type State = {
  status: 'draft' | 'published' | 'cancelled';
  refundPolicy: string | null;
  name: string;
  /** Mã điều kiện trả về (thứ tự như server). */
  codes: string[];
  /** Mã chưa đạt ép thêm (ngoài REFUND_POLICY tính từ chính sách). */
  forcedUnmet: string[];
  /** Lần mở bán tới trả lỗi này (rồi tự xóa); `message` thay câu mặc định của API giả. */
  publishError?: { status: number; code: string; message?: string; details?: unknown; then?: (state: State) => void };
  /** Tải điều kiện trả 500 tới khi test tắt cờ (query tự thử lại khi 5xx, nên không dùng lỗi một lần). */
  readinessFails?: boolean;
  /** Chặn phản hồi tải điều kiện tới khi promise xong. */
  holdReadiness?: Promise<void>;
  /** Chặn phản hồi mở bán tới khi `release` được gọi. */
  holdPublish?: Promise<void>;
  /** Giá các Hạng vé của Sự kiện (`GET …/ticket-types`); mặc định không có Hạng vé nào. */
  ticketPrices?: number[];
  /** Tài khoản nhận tiền đang liên kết của BTC (`GET …/payout-account`). */
  payoutAccounts?: { id: string; bankName: string; bankBin: string; accountLast4: string; accountName: string; vaAccountNumber: string; isDefault: boolean }[];
  /** `GET /orgs/:id/notices`. */
  notices: unknown[];
  /** `reason` của `GET /orgs/:id/event-sale-status` khi Sự kiện đã mở bán (Story 4.2-c); nháp không có trong danh sách. */
  saleReason: EventSaleReason | null;
  /** Quản trị Tingee đang khóa Sự kiện / BTC (Story 7.4). */
  lock?: { lockedAt: string } | null;
  organizationLocked?: boolean;
};

const eventOf = (state: State) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: SLUG,
  name: state.name,
  status: state.status,
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  endedManuallyAt: null,
  venue: 'Hồ Gươm',
  description: null,
  refundPolicy: state.refundPolicy,
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
  lock: state.lock ?? null,
  organizationLocked: state.organizationLocked ?? false,
});

const unmetOf = (state: State) => [
  ...(state.refundPolicy?.trim() ? [] : ['REFUND_POLICY']),
  ...state.forcedUnmet,
];

async function openApi(page: Page, initial: Partial<State> = {}): Promise<{ calls: Call[]; state: State }> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const state: State = {
    status: 'draft',
    refundPolicy: 'Hoàn 100% trước 7 ngày.',
    name: 'Giải chạy Hà Nội 2026',
    codes: ALWAYS_CONDITIONS,
    forcedUnmet: [],
    notices: [],
    saleReason: null,
    ...initial,
  };
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/notices`]: () => ({ status: 200, body: state.notices }),
    [`GET /orgs/${ORG_ID}/events`]: () => {
      const { id, slug, name, status, startsAt, endsAt, effectiveEndAt, imageUrl, payoutAccountId } = eventOf(state);
      return { status: 200, body: [{ id, slug, name, status, startsAt, endsAt, effectiveEndAt, imageUrl, payoutAccountId }] };
    },
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state) }),
    [`GET ${SALE_STATUS_PATH}`]: () => ({
      status: 200,
      body: { events: state.status === 'draft' ? [] : [saleStatus(EVENT_ID, state.saleReason)] },
    }),
    [`PATCH ${eventPath}`]: (request) => {
      const body = request.postDataJSON() as { name: string; refundPolicy: string | null };
      state.name = body.name;
      state.refundPolicy = body.refundPolicy?.trim() ? body.refundPolicy.trim() : null;
      return { status: 200, body: eventOf(state) };
    },
    [`GET ${eventPath}/ticket-types`]: () => ({
      status: 200,
      body: (state.ticketPrices ?? []).map((price, n) => ({
        id: `019a3b2c-08${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`,
        eventId: EVENT_ID,
        name: `Hạng ${n + 1}`,
        description: null,
        price,
        capacity: 50,
        saleStartsAt: null,
        saleEndsAt: null,
        sold: 0,
        held: 0,
        createdAt: '2026-11-03T03:00:00+07:00',
        updatedAt: '2026-11-03T03:00:00+07:00',
      })),
    }),
    [`GET /orgs/${ORG_ID}/payout-account`]: () => ({
      status: 200,
      body: {
        merchant: 'ready',
        accounts: (state.payoutAccounts ?? []).map((a) => ({
          ...a,
          accountType: 'personal-account',
          blocked: false,
          linkedAt: '2026-11-01T03:00:00.000Z',
        })),
        platformPaused: false,
        paymentService: { status: 'active', reason: null, since: null, checkedAt: null },
      },
    }),
    [`GET ${eventPath}/publish-readiness`]: async () => {
      if (state.holdReadiness) await state.holdReadiness;
      if (state.readinessFails) return apiError(500, 'INTERNAL_ERROR');
      return { status: 200, body: readiness(state.codes, unmetOf(state)) };
    },
    // Story 7.4-b: BTC bị khóa → tạo Sự kiện trả 409 `ORGANIZATION_LOCKED` (câu của api).
    [`POST /orgs/${ORG_ID}/events`]: () => ({
      status: 409,
      body: { error: { code: 'ORGANIZATION_LOCKED', message: ORGANIZATION_LOCKED_MESSAGE, details: null } },
    }),
    [`POST ${eventPath}/publish`]: async () => {
      if (state.holdPublish) await state.holdPublish;
      const error = state.publishError;
      if (error) {
        state.publishError = undefined;
        error.then?.(state);
        if (error.message) {
          return { status: error.status, body: { error: { code: error.code, message: error.message, details: null } } };
        }
        return apiError(error.status, error.code, error.details ?? null);
      }
      if (state.status !== 'draft') return apiError(409, 'EVENT_NOT_DRAFT');
      const unmet = unmetOf(state);
      if (unmet.length > 0) return apiError(409, 'EVENT_NOT_READY', { unmet });
      state.status = 'published';
      return { status: 200, body: eventOf(state) };
    },
  };
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, state };
}

const panel = (page: Page) => page.locator('[data-slot="publish-panel"]');
const publishButton = (page: Page) => panel(page).getByRole('button', { name: 'Mở bán' });
const unmetRows = (page: Page) => panel(page).locator('[data-slot="publish-unmet"] > li');
const publishCalls = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path === `${eventPath}/publish`);
const saleGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === SALE_STATUS_PATH);
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Nút tắt và lý do nằm ngay cạnh, nối bằng `aria-describedby`. */
async function expectDisabledWithReason(page: Page, reason: string | RegExp) {
  await expect(publishButton(page)).toBeDisabled();
  const describedBy = await publishButton(page).getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(reason);
}

test('thiếu chính sách hoàn vé: câu rõ, "Mở bán" tắt có lý do; link sửa về bước 1 giữ dữ liệu; thêm chính sách rồi quay lại thì đủ điều kiện', async ({
  page,
}) => {
  const { calls } = await openApi(page, { refundPolicy: null });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(page.getByText('Bước 4/4 · Xem trước & mở bán')).toBeVisible();
  await expect(unmetRows(page)).toHaveCount(1);
  await expect(unmetRows(page).first()).toContainText('Thiếu chính sách hoàn vé — chưa mở bán được.');
  await expectDisabledWithReason(page, 'Chưa mở bán được: còn 1 điều kiện chưa đạt.');

  await panel(page).getByRole('button', { name: 'Thêm chính sách hoàn vé' }).click();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(page.getByLabel('Tên Sự kiện')).toHaveValue('Giải chạy Hà Nội 2026');
  await expect(page.getByLabel('Địa điểm (không bắt buộc)')).toHaveValue('Hồ Gươm');

  await page.getByLabel('Chính sách hoàn vé').fill('Hoàn 100% trước 7 ngày.');
  for (const next of ['Bước 2/4 · Hạng vé', 'Bước 3/4 · Form mua', 'Bước 4/4 · Xem trước & mở bán']) {
    await page.getByRole('button', { name: 'Tiếp' }).click();
    await expect(page.getByText(next)).toBeVisible();
  }
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await expect(publishButton(page)).toBeEnabled();
  expect(publishCalls(calls)).toEqual([]);
});

test('đủ điều kiện: "Mở bán" có spinner và không gửi lặp; xong hiện link + "Sao chép link" (toast "Đã sao chép"); badge "Đang mở bán"', async ({
  page,
  browserName,
}) => {
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  let release = () => {};
  const { calls } = await openApi(page, { holdPublish: new Promise<void>((resolve) => (release = resolve)) });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await expect(panel(page).locator('[data-slot="publish-reason"]')).toHaveCount(0);

  await publishButton(page).click();
  await expect(publishButton(page)).toHaveAttribute('aria-busy', 'true');
  await publishButton(page).click({ force: true });
  release();

  const origin = new URL(page.url()).origin;
  const link = panel(page).locator('[data-slot="public-event-link"]');
  await expect(link).toHaveText(`${origin}/e/${SLUG}`);
  await expect(link).toHaveAttribute('href', `${origin}/e/${SLUG}`);
  // Nút "Mở bán" bị gỡ: focus chuyển sang tiêu đề "Đang mở bán", không rơi về đầu trang.
  await expect(panel(page).getByRole('heading', { name: 'Đang mở bán' })).toBeFocused();
  expect(publishCalls(calls)).toHaveLength(1);

  await panel(page).getByRole('button', { name: 'Sao chép link' }).click();
  await expect(page.getByText('Đã sao chép')).toBeVisible();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/e/${SLUG}`);
  }

  await page.goto(base);
  await expect(page.getByText('Đang mở bán', { exact: true }).first()).toBeVisible();
  await page.goto(`/btc/${ORG_ID}`);
  await expect(page.getByText('Đang mở bán', { exact: true })).toBeVisible();
  await expect(page.getByText('Nháp', { exact: true })).toHaveCount(0);
});

test('mở bán làm mới trạng thái bán (Story 4.2-c): điều hướng trong app sang Tổng quan đọc lại api, badge theo api', async ({
  page,
}) => {
  // Mở bán xong, api báo "Tạm ngừng bán" (vd. BTC bị ngắt dịch vụ thanh toán): máy khách không tự tính được nhãn này.
  const { calls } = await openApi(page, { saleReason: 'paused' });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  // Nạp cache trạng thái bán khi Sự kiện còn nháp (không có trong danh sách), rồi quay lại — đều trong app.
  const eventsTab = page.locator('[data-slot="bottom-tab-bar"]').getByRole('link', { name: 'Sự kiện' });
  await eventsTab.click();
  await expect(page.locator('[data-slot="event-card"] [data-slot="status-badge"]')).toHaveText('Nháp');
  await expect.poll(() => saleGets(calls).length).toBeGreaterThanOrEqual(1);
  await page.goBack();
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  const before = saleGets(calls).length;

  await publishButton(page).click();
  await expect(panel(page).getByRole('heading', { name: 'Đang mở bán' })).toBeVisible();
  await eventsTab.click();
  await page.locator('[data-slot="event-card"]').click();
  await expect(page.locator('[data-slot="event-overview"] [data-slot="status-badge"]')).toHaveText('Tạm ngừng bán');
  expect(saleGets(calls).length).toBeGreaterThan(before);
});

test('web thấy đủ nhưng server đã đổi (tài khoản nhận tiền vừa bị hủy liên kết) → 409 EVENT_NOT_READY: báo lỗi, tải lại danh sách điều kiện', async ({
  page,
}) => {
  const { calls } = await openApi(page, {
    codes: PAID_CONDITIONS,
    publishError: {
      status: 409,
      code: 'EVENT_NOT_READY',
      details: { unmet: ['PAYOUT_ACCOUNT_LINKED'] },
      then: (state) => state.forcedUnmet.push('PAYOUT_ACCOUNT_LINKED'),
    },
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  const before = calls.filter((c) => c.path.endsWith('/publish-readiness')).length;

  await publishButton(page).click();
  await expect(page.getByText('Sự kiện chưa đủ điều kiện mở bán. Đang tải lại danh sách điều kiện.')).toBeVisible();
  await expect(unmetRows(page)).toHaveCount(1);
  // Người xem là Owner: có link tới trang Tài khoản nhận tiền, không có câu nhờ Owner.
  await expect(unmetRows(page).first()).toHaveAttribute('data-code', 'PAYOUT_ACCOUNT_LINKED');
  await expect(unmetRows(page).first()).toContainText('Chưa có tài khoản nhận tiền.');
  await expect(unmetRows(page).first()).not.toContainText('Nhờ BTC');
  await expect(unmetRows(page).first().getByRole('link', { name: 'Liên kết tài khoản nhận tiền' })).toBeVisible();
  await expectDisabledWithReason(page, 'Chưa mở bán được: còn 1 điều kiện chưa đạt.');
  // Nút bị tắt: focus ở tiêu đề "Mở bán", ngay trên danh sách điều kiện.
  await expect(panel(page).getByRole('heading', { name: 'Mở bán' })).toBeFocused();
  expect(calls.filter((c) => c.path.endsWith('/publish-readiness')).length).toBeGreaterThan(before);
  await expect(panel(page).locator('[data-slot="public-event-link"]')).toHaveCount(0);
});

test('Sự kiện có phí còn thiếu: mỗi mã một dòng theo thứ tự, link sửa đúng nơi; tài khoản nhận tiền có link tới trang của mục', async ({
  page,
}) => {
  await openApi(page, {
    refundPolicy: null,
    codes: PAID_CONDITIONS,
    forcedUnmet: ['HAS_TICKET_TYPE', 'EVENT_NOT_ENDED', 'PAYOUT_ACCOUNT_LINKED'],
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(unmetRows(page)).toHaveCount(4);
  expect(await unmetRows(page).evaluateAll((rows) => rows.map((r) => r.getAttribute('data-code')))).toEqual([
    'REFUND_POLICY',
    'HAS_TICKET_TYPE',
    'EVENT_NOT_ENDED',
    'PAYOUT_ACCOUNT_LINKED',
  ]);
  await expect(unmetRows(page).nth(1)).toContainText('Chưa có Hạng vé nào.');
  await expect(unmetRows(page).nth(2)).toContainText('Sự kiện đã kết thúc.');
  await expect(unmetRows(page).nth(3)).toContainText('Chưa có tài khoản nhận tiền.');
  await expect(unmetRows(page).nth(3).getByRole('link', { name: 'Liên kết tài khoản nhận tiền' })).toHaveAttribute(
    'href',
    `/btc/${ORG_ID}/tai-khoan-nhan-tien`,
  );
  await expectDisabledWithReason(page, 'Chưa mở bán được: còn 4 điều kiện chưa đạt.');

  await unmetRows(page).nth(2).getByRole('button', { name: 'Sửa thời gian' }).click();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();

  await page.goto(`${base}/thiet-lap?buoc=4`);
  await unmetRows(page).nth(1).getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
});

test('Owner: tài khoản nhận tiền có link sửa, không có câu nhờ Owner', async ({ page }) => {
  await openApi(page, {
    codes: PAID_CONDITIONS,
    forcedUnmet: ['PAYOUT_ACCOUNT_LINKED'],
    notices: [statusNotice('PAYOUT_ACCOUNT_NOT_LINKED')],
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(unmetRows(page)).toHaveCount(1);
  await expect(unmetRows(page).first()).toContainText('Chưa có tài khoản nhận tiền.');
  await expect(unmetRows(page).first()).not.toContainText('Nhờ BTC');
  await expect(unmetRows(page).first().getByRole('link', { name: 'Liên kết tài khoản nhận tiền' })).toHaveAttribute(
    'href',
    `/btc/${ORG_ID}/tai-khoan-nhan-tien`,
  );
});

test('quay lại bước 4: danh sách cũ trong cache không mở khóa "Mở bán" khi đang tải lại', async ({ page }) => {
  const { state } = await openApi(page);
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await expect(publishButton(page)).toBeEnabled();

  // Trong lúc ở bước 3, điều kiện đổi (vd. Hạng vé cuối bị xóa ở tab khác); lần tải lại bị giữ.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  let release = () => {};
  state.holdReadiness = new Promise<void>((resolve) => (release = resolve));
  state.forcedUnmet = ['HAS_TICKET_TYPE'];
  await page.getByRole('button', { name: 'Tiếp' }).click();
  await expect(page.getByText('Bước 4/4 · Xem trước & mở bán')).toBeVisible();
  await expectDisabledWithReason(page, 'Đang kiểm tra điều kiện…');

  release();
  state.holdReadiness = undefined;
  await expect(unmetRows(page)).toHaveCount(1);
  await expectDisabledWithReason(page, 'Chưa mở bán được: còn 1 điều kiện chưa đạt.');
});

test('409 EVENT_NOT_READY rồi tải lại điều kiện lỗi → banner lỗi, không giữ "Đã đủ điều kiện", nút tắt', async ({ page }) => {
  await openApi(page, {
    publishError: { status: 409, code: 'EVENT_NOT_READY', then: (state) => (state.readinessFails = true) },
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await publishButton(page).click();
  // Query tự thử lại khi 5xx (tối đa 2 lần) trước khi báo lỗi.
  await expect(panel(page).getByText('Chưa tải được điều kiện mở bán', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toHaveCount(0);
  await expectDisabledWithReason(page, 'Chưa tải được điều kiện mở bán.');
});

test('Sự kiện đã mở bán: vào bước 4 thấy ngay link, không tải điều kiện', async ({ page }) => {
  const { calls } = await openApi(page, { status: 'published' });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  const origin = new URL(page.url()).origin;
  await expect(panel(page).locator('[data-slot="public-event-link"]')).toHaveText(`${origin}/e/${SLUG}`);
  await expect(panel(page).getByRole('button', { name: 'Sao chép link' })).toBeVisible();
  await expect(publishButton(page)).toHaveCount(0);
  expect(calls.filter((c) => c.path.endsWith('/publish-readiness'))).toEqual([]);
});

test('Sự kiện đã mở bán: tab Tổng quan có link trang công khai và "Sao chép link"', async ({ page, browserName }) => {
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApi(page, { status: 'published' });
  await page.goto(base);
  const overview = page.locator('[data-slot="event-overview"]');
  await expect(overview.locator('[data-slot="status-badge"]')).toHaveText('Đang mở bán');
  const origin = new URL(page.url()).origin;
  const link = overview.locator('[data-slot="public-event-link"]');
  await expect(link).toHaveText(`${origin}/e/${SLUG}`);
  await expect(link).toHaveAttribute('href', `${origin}/e/${SLUG}`);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(page.getByRole('link', { name: 'Tiếp tục thiết lập' })).toHaveCount(0);
  await overview.getByRole('button', { name: 'Sao chép link' }).click();
  await expect(page.getByText('Đã sao chép')).toBeVisible();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/e/${SLUG}`);
  }
});

test('320px: danh sách điều kiện và phần link không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { state } = await openApi(page, {
    refundPolicy: null,
    codes: PAID_CONDITIONS,
    forcedUnmet: ['PAYOUT_ACCOUNT_LINKED', 'PAID_PRICE_MINIMUM'],
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(unmetRows(page)).toHaveCount(3);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  state.status = 'published';
  await page.reload();
  await expect(panel(page).locator('[data-slot="public-event-link"]')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('409 EVENT_NOT_DRAFT (người khác vừa mở bán): toast, tải lại Sự kiện rồi hiện link', async ({ page }) => {
  await openApi(page, {
    publishError: { status: 409, code: 'EVENT_NOT_DRAFT', then: (state) => (state.status = 'published') },
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await publishButton(page).click();
  await expect(page.getByText('Sự kiện không còn ở trạng thái nháp. Đã tải lại Sự kiện.')).toBeVisible();
  await expect(panel(page).locator('[data-slot="public-event-link"]')).toBeVisible();
  await expect(page.getByText('Chưa mở bán được', { exact: true })).toHaveCount(0);
});

test('tải điều kiện lỗi 500 → banner "Chưa tải được điều kiện mở bán"; "Thử lại" tải lại và đủ điều kiện', async ({
  page,
}) => {
  const { state } = await openApi(page, { readinessFails: true });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Chưa tải được điều kiện mở bán', { exact: true })).toBeVisible();
  await expectDisabledWithReason(page, 'Chưa tải được điều kiện mở bán.');
  state.readinessFails = false;
  await panel(page).getByRole('button', { name: 'Thử lại' }).click();
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await expect(publishButton(page)).toBeEnabled();
});

test('mở bán lỗi 500 → banner "Chưa mở bán được"; "Thử lại" mở bán xong và hiện link', async ({ page }) => {
  const { calls } = await openApi(page, { publishError: { status: 500, code: 'INTERNAL_ERROR' } });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await publishButton(page).click();
  await expect(panel(page).getByText('Chưa mở bán được', { exact: true })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Thử lại' }).click();
  await expect(panel(page).locator('[data-slot="public-event-link"]')).toBeVisible();
  expect(publishCalls(calls)).toHaveLength(2);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 7.4-b: BTC hoặc Sự kiện bị khóa → wizard chỉ đọc
// ---------------------------------------------------------------------------------------------------------------

const ORGANIZATION_LOCKED_REASON = 'BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.';
const EVENT_LOCKED_REASON = 'Sự kiện đang bị Tingee khóa nên không thay đổi được.';

test('BTC bị khóa: thiet-lap của Sự kiện nháp chỉ đọc — không "Lưu nháp"/"Tiếp"/"Mở bán", "Bước sau" không lưu, bước 4 nêu lý do', async ({
  page,
}) => {
  const { calls } = await openApi(page, { organizationLocked: true });
  await page.goto(`${base}/thiet-lap`);
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(page.locator('[data-slot="event-info-form"] [data-slot="status-banner"]')).toHaveText(
    ORGANIZATION_LOCKED_REASON,
  );
  await expect(page.getByLabel('Tên Sự kiện')).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tiếp' })).toHaveCount(0);
  // Enter trong ô chỉ đọc không lưu.
  await page.getByLabel('Tên Sự kiện').press('Enter');

  for (const next of ['Bước 2/4 · Hạng vé', 'Bước 3/4 · Form mua', 'Bước 4/4 · Xem trước & mở bán']) {
    await page.getByRole('button', { name: 'Bước sau' }).click();
    await expect(page.getByText(next)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Bước sau' })).toHaveCount(0);
  await expect(panel(page).locator('[data-slot="publish-frozen"]')).toHaveText(ORGANIZATION_LOCKED_REASON);
  await expect(publishButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();

  // Tổng quan và tab Cài đặt của Sự kiện nháp: không mời mở bán, nêu lý do khóa và "Xem thiết lập".
  for (const path of [base, `${base}?tab=cai-dat`]) {
    await page.goto(path);
    const locked = page.locator('[data-slot="event-setup-locked"]');
    await expect(locked).toContainText(ORGANIZATION_LOCKED_REASON);
    await expect(page.getByRole('link', { name: 'Tiếp tục thiết lập' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Xem thiết lập' })).toHaveAttribute('href', `${base}/thiet-lap`);
    await expect(page.getByText('để mở bán; sau đó mới Ẩn hoặc Kết thúc được.')).toHaveCount(0);
  }
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  expect(calls.filter((c) => c.path.endsWith('/publish-readiness'))).toEqual([]);
});

test('Sự kiện đã mở bán bị khóa: bước 4 nêu lý do khóa thay cho "Đang mở bán", vẫn có link công khai', async ({ page }) => {
  await openApi(page, { status: 'published', lock: { lockedAt: '2026-11-30T10:00:00+07:00' } });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).locator('[data-slot="publish-frozen"]')).toHaveText(EVENT_LOCKED_REASON);
  await expect(panel(page).getByRole('heading', { name: 'Đang mở bán' })).toHaveCount(0);
  await expect(panel(page).locator('[data-slot="public-event-link"]')).toBeVisible();
});

test('mở bán khi BTC vừa bị khóa → 409 ORGANIZATION_LOCKED: toast câu api, Sự kiện tải lại, panel chỉ còn lý do', async ({
  page,
}) => {
  const { calls } = await openApi(page, {
    publishError: {
      status: 409,
      code: 'ORGANIZATION_LOCKED',
      message: ORGANIZATION_LOCKED_MESSAGE,
      then: (state) => (state.organizationLocked = true),
    },
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await publishButton(page).click();
  await expect(page.getByText(ORGANIZATION_LOCKED_MESSAGE)).toBeVisible();
  await expect(panel(page).locator('[data-slot="publish-frozen"]')).toHaveText(ORGANIZATION_LOCKED_REASON);
  await expect(publishButton(page)).toHaveCount(0);
  await expect(page.getByText('Chưa mở bán được', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  expect(publishCalls(calls)).toHaveLength(1);
});

test('vào thẳng su-kien/tao khi BTC bị khóa rồi lưu → banner câu api, không "Thử lại"', async ({ page }) => {
  const { calls } = await openApi(page);
  await page.goto(`/btc/${ORG_ID}/su-kien/tao`);
  await page.getByLabel('Tên Sự kiện').fill('Giải mới');
  await page.getByLabel('Bắt đầu').fill('2099-12-01T08:00');
  await page.getByLabel('Kết thúc').fill('2099-12-01T17:00');
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  const banner = page.locator('[data-slot="event-wizard"] > [data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa lưu được Sự kiện');
  await expect(banner).toContainText(ORGANIZATION_LOCKED_MESSAGE);
  await expect(banner.getByRole('button', { name: 'Thử lại' })).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'POST' && c.path === `/orgs/${ORG_ID}/events`)).toHaveLength(1);
});

test('tới bước 4 bằng "Tiếp" rồi "Mở bán" nhận 409 ORGANIZATION_LOCKED: vẫn ở bước 4, panel nêu lý do, focus ở tiêu đề "Mở bán"', async ({
  page,
}) => {
  await openApi(page, {
    publishError: {
      status: 409,
      code: 'ORGANIZATION_LOCKED',
      message: ORGANIZATION_LOCKED_MESSAGE,
      then: (state) => (state.organizationLocked = true),
    },
  });
  await page.goto(`${base}/thiet-lap`);
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  for (const next of ['Bước 2/4 · Hạng vé', 'Bước 3/4 · Form mua', 'Bước 4/4 · Xem trước & mở bán']) {
    await page.getByRole('button', { name: 'Tiếp' }).click();
    await expect(page.getByText(next)).toBeVisible();
  }
  await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
  await publishButton(page).click();
  await expect(page.getByText(ORGANIZATION_LOCKED_MESSAGE)).toBeVisible();
  await expect(panel(page).locator('[data-slot="publish-frozen"]')).toHaveText(ORGANIZATION_LOCKED_REASON);
  await expect(page.getByText('Bước 4/4 · Xem trước & mở bán')).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: 'Mở bán' })).toBeFocused();
});

test('đang sửa ở bước 1, BTC bị khóa (tín hiệu org_status_changed): ô chỉ đọc hiện giá trị của server, vẫn ở bước 1', async ({
  page,
}) => {
  const sse = await fakeEventSource(page, { url: ORG_LIVE_URL });
  const { calls, state } = await openApi(page);
  // Mở ở bước 2 rồi quay lại bước 1: wizard mount lại không được nhảy về bước của `?buoc=`.
  await page.goto(`${base}/thiet-lap?buoc=2`);
  await expect.poll(sse.count).toBe(1);
  await sse.open();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await page.getByLabel('Tên Sự kiện').fill('Tên chưa lưu');

  state.organizationLocked = true;
  state.notices = [statusNotice('ORGANIZATION_LOCKED', { data: { reason: 'Nhiều báo cáo lừa đảo' } })];
  await sse.message('org_status_changed');
  await expect(page.getByLabel('Tên Sự kiện')).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Tên Sự kiện')).toHaveValue('Giải chạy Hà Nội 2026');
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(page.locator('[data-slot="event-info-form"] [data-slot="status-banner"]')).toHaveText(
    ORGANIZATION_LOCKED_REASON,
  );
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
});

test('Sự kiện đã hủy: wizard thiet-lap chỉ đọc kèm banner hủy, bước 4 nêu "không mở bán được", không gửi lệnh ghi nào', async ({
  page,
}) => {
  const { calls } = await openApi(page, { status: 'cancelled' });
  await page.goto(`${base}/thiet-lap`);
  await expect(page.locator('[data-slot="event-info-form"] [data-slot="status-banner"]')).toHaveText(
    'Sự kiện đã hủy, không sửa được nữa.',
  );
  await expect(page.getByLabel('Tên Sự kiện')).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tiếp' })).toHaveCount(0);

  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page).locator('[data-slot="publish-frozen"]')).toHaveText('Sự kiện đã hủy, không mở bán được.');
  await expect(publishButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  expect(calls.filter((c) => c.path.endsWith('/publish-readiness'))).toEqual([]);
});


const payoutId = (n: number) => `019a3b2c-03${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;
const TWO_ACCOUNTS = [
  { id: payoutId(0), bankName: 'MBB', bankBin: '970422', accountLast4: '3857', accountName: 'BUI NGOC CUONG', vaAccountNumber: 'VQR0001', isDefault: true },
  { id: payoutId(1), bankName: 'MBB', bankBin: '970422', accountLast4: '3857', accountName: 'BUI NGOC CUONG', vaAccountNumber: 'VQR0002', isDefault: false },
];
const payoutPicker = (page: Page) => page.locator('[data-slot="event-payout-account"]');

test('bước 4, Owner, Sự kiện có vé có phí, BTC có hai tài khoản: có mục chọn tài khoản nhận tiền, chọn sẵn mặc định, mỗi lựa chọn có tên ngân hàng đầy đủ và mã VA', async ({
  page,
}) => {
  await openApi(page, { codes: PAID_CONDITIONS, ticketPrices: [0, 150_000], payoutAccounts: TWO_ACCOUNTS });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  const picker = payoutPicker(page);
  await expect(picker.getByRole('heading', { name: 'Tài khoản nhận tiền' })).toBeVisible();
  await expect(picker.getByRole('radio')).toHaveCount(3);
  await expect(picker.getByRole('radio').first()).toBeChecked();
  await expect(picker.getByText('Mặc định của BTC (MB Bank •••• 3857)')).toBeVisible();
  await expect(picker.locator('[data-slot="event-payout-account-va"]')).toHaveText(['Mã VA VQR0001', 'Mã VA VQR0002']);
  // Chưa đổi gì thì "Lưu" tắt; chọn tài khoản khác thì bật.
  await expect(picker.getByRole('button', { name: 'Lưu' })).toBeDisabled();
  await picker.getByRole('radio').nth(2).check();
  await expect(picker.getByRole('button', { name: 'Lưu' })).toBeEnabled();
  // Liên kết thêm tài khoản ngay tại mục này.
  await expect(picker.getByRole('button', { name: 'Thêm tài khoản' })).toBeVisible();
  // Mục chọn nằm trước panel "Mở bán".
  const order = await page.evaluate(() => {
    const a = document.querySelector('[data-slot="event-payout-account"]')!;
    const b = document.querySelector('[data-slot="publish-panel"]')!;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order).toBeTruthy();
});

test('bước 4, Sự kiện chỉ có vé miễn phí: không có mục Tài khoản nhận tiền', async ({ page }) => {
  await openApi(page, { ticketPrices: [0], payoutAccounts: TWO_ACCOUNTS });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  await expect(panel(page)).toBeVisible();
  await expect(payoutPicker(page)).toHaveCount(0);
});

test('bước 4, vé có phí, BTC chỉ có một tài khoản: mục hiện một dòng nơi nhận tiền, không danh sách chọn, và nút "Thêm tài khoản" liên kết ngay tại đây', async ({
  page,
}) => {
  const { calls } = await openApi(page, {
    codes: PAID_CONDITIONS,
    ticketPrices: [150_000],
    payoutAccounts: TWO_ACCOUNTS.slice(0, 1),
  });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  const picker = payoutPicker(page);
  await expect(picker.getByRole('heading', { name: 'Tài khoản nhận tiền' })).toBeVisible();
  await expect(picker.locator('[data-slot="event-payout-account-single"]')).toHaveText(
    'Đơn của Sự kiện này nhận tiền vào MB Bank •••• 3857.',
  );
  await expect(picker.getByRole('radio')).toHaveCount(0);
  await expect(picker.getByRole('button', { name: 'Lưu' })).toHaveCount(0);
  const link = picker.getByRole('button', { name: 'Thêm tài khoản' });
  await expect(link).toBeVisible();
  // Bấm thì xin phiên liên kết của BTC (cùng nút với trang Tài khoản nhận tiền; luồng cửa sổ ngân hàng kiểm ở
  // `payout-account.spec.ts`). API giả ở đây không có phiên → báo lỗi tại chỗ kèm "Thử lại", vẫn ở trang này.
  await link.click();
  await expect(picker.getByText('Chưa liên kết được tài khoản.')).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST' && c.path === `/orgs/${ORG_ID}/payout-account/link-session`)).toHaveLength(1);
  expect(new URL(page.url()).pathname).toBe(`${base}/thiet-lap`);
});

test('bước 4, vé có phí, BTC chưa liên kết tài khoản nào: mục báo chưa có tài khoản và có nút "Liên kết tài khoản ngân hàng"', async ({
  page,
}) => {
  await openApi(page, { codes: PAID_CONDITIONS, ticketPrices: [150_000], payoutAccounts: [] });
  await page.goto(`${base}/thiet-lap?buoc=4`);
  const picker = payoutPicker(page);
  await expect(picker.locator('[data-slot="event-payout-account-single"]')).toHaveText(
    'BTC chưa liên kết tài khoản nhận tiền nào. Liên kết để bán Vé có phí.',
  );
  await expect(picker.getByRole('button', { name: 'Liên kết tài khoản ngân hàng' })).toBeVisible();
  await expect(picker.getByRole('radio')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.11: bước "Xem trước & mở bán" của wizard và Cài đặt Sự kiện (bề mặt dùng chung) theo "Mực & Chanh"
// (DESIGN.md › Wizard tạo, thiết lập Sự kiện, Nút, thang `rounded`). Danh sách điều kiện và lối sửa nhanh như code; ô
// điều kiện giữ bo 16 (không phải thẻ). Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const PUBLISH_LOOK = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brand: 'rgb(198, 241, 53)',
    onBrand: 'rgb(17, 18, 9)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brand: 'rgb(210, 255, 63)',
    onBrand: 'rgb(17, 18, 9)',
  },
} as const;
type PublishLook = (typeof PUBLISH_LOOK)[keyof typeof PUBLISH_LOOK];

const publishPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
const publishHairline = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);

/** Thẻ: nền `surface`, bo 24, hairline `border`, đệm 20; tiêu đề `title` 18/24 700. */
async function expectPublishCard(card: Locator, title: string, look: PublishLook) {
  await expect(card).toHaveCSS('background-color', look.surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('box-shadow', publishHairline(look.border));
  await expect(card).toHaveCSS('padding-top', '20px');
  await expect(card).toHaveCSS('padding-left', '20px');
  const heading = card.getByRole('heading', { name: title, exact: true });
  await expect(heading).toHaveCSS('font-size', '18px');
  await expect(heading).toHaveCSS('line-height', '24px');
  await expect(heading).toHaveCSS('font-weight', '700');
}

/** Chữ phụ `body-sm` 14/22 400 màu `muted`. */
async function expectPublishHint(text: Locator, look: PublishLook) {
  await expect(text).toHaveCSS('font-size', '14px');
  await expect(text).toHaveCSS('line-height', '22px');
  await expect(text).toHaveCSS('font-weight', '400');
  await expect(text).toHaveCSS('color', look.muted);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = PUBLISH_LOOK[scheme];

  test.describe(`Story 12.11 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('bước 4 (1280, 390), Sự kiện có phí chưa liên kết tài khoản nhận tiền: không có điều kiện Closed Beta; "Mở bán" button-primary pill cao 48, tắt opacity .4, lý do publish-reason body-sm muted; ô điều kiện viền 1px bo 16; thẻ Form mua và Mở bán bo 24; đủ điều kiện thì "Mở bán" bật', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const { state, calls } = await openApi(page, {
        codes: PAID_CONDITIONS,
        forcedUnmet: ['PAYOUT_ACCOUNT_LINKED'],
        ticketPrices: [150_000],
      });
      await page.goto(`${base}/thiet-lap?buoc=4`);
      await expect(unmetRows(page)).toHaveCount(1);
      await expect(unmetRows(page).first()).toHaveAttribute('data-code', 'PAYOUT_ACCOUNT_LINKED');
      await expect(unmetRows(page).first()).toContainText('Chưa có tài khoản nhận tiền.');
      await expect(unmetRows(page).first().getByRole('link', { name: 'Liên kết tài khoản nhận tiền' })).toBeVisible();
      // Không có điều kiện Closed Beta.
      await expect(panel(page)).not.toContainText(/beta/i);
      const row = unmetRows(page).first();
      await expect(row).toHaveCSS('border-top-width', '1px');
      await expect(row).toHaveCSS('border-top-color', look.border);
      await expect(row).toHaveCSS('border-top-left-radius', '16px');

      await expectDisabledWithReason(page, 'Chưa mở bán được: còn 1 điều kiện chưa đạt.');
      const button = publishButton(page);
      await expect(button).toHaveCSS('background-color', look.brand);
      await expect(button).toHaveCSS('color', look.onBrand);
      await expect(button).toHaveCSS('height', '48px');
      await expect(button).toHaveCSS('opacity', '0.4');
      expect(await publishPill(button)).toBe(true);
      await expectPublishHint(panel(page).locator('[data-slot="publish-reason"]'), look);

      await expectPublishCard(panel(page), 'Mở bán', look);
      const review = page.locator('[data-slot="purchase-form-review"]');
      await expectPublishCard(review, 'Form mua', look);
      await expectPublishHint(review.getByText('Người mua thấy form này khi đặt vé.'), look);

      await page.setViewportSize({ width: 390, height: 844 });
      await expectPublishCard(panel(page), 'Mở bán', look);
      await expectPublishCard(review, 'Form mua', look);
      await expect(publishButton(page)).toHaveCSS('opacity', '0.4');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

      // Đủ điều kiện (tài khoản vừa liên kết): "Mở bán" bật, không mờ, không còn lý do.
      state.forcedUnmet = [];
      await page.reload();
      await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();
      await expect(publishButton(page)).toBeEnabled();
      await expect(publishButton(page)).toHaveCSS('opacity', '1');
      await expect(publishButton(page)).toHaveCSS('background-color', look.brand);
      await expect(panel(page).locator('[data-slot="publish-reason"]')).toHaveCount(0);
      expect(publishCalls(calls)).toEqual([]);
    });

    test('mục tài khoản nhận tiền ở bước 4 và ở Cài đặt Sự kiện (bề mặt dùng chung, 1280): thẻ bo 24 hairline đệm 20, tiêu đề title, chữ phụ body-sm muted; thẻ thông tin của Cài đặt cũng bo 24', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openApi(page, { codes: PAID_CONDITIONS, ticketPrices: [0, 150_000], payoutAccounts: TWO_ACCOUNTS });
      await page.goto(`${base}/thiet-lap?buoc=4`);
      const picker = payoutPicker(page);
      await expect(picker.getByRole('radio')).toHaveCount(3);
      await expectPublishCard(picker, 'Tài khoản nhận tiền', look);
      await expectPublishHint(picker.getByText(/^Đơn mới của Sự kiện này nhận tiền/), look);
      await expectPublishHint(picker.locator('[data-slot="event-payout-account-va"]').first(), look);
      await expectPublishHint(picker.getByText('BUI NGOC CUONG').first(), look);
      await expectPublishCard(panel(page), 'Mở bán', look);

      await page.goto(`${base}?tab=cai-dat`);
      await expect(page.getByRole('tab', { name: 'Cài đặt' })).toHaveAttribute('aria-selected', 'true');
      await expect(payoutPicker(page).getByRole('radio')).toHaveCount(3);
      await expectPublishCard(payoutPicker(page), 'Tài khoản nhận tiền', look);
      await expectPublishHint(payoutPicker(page).getByText(/^Đơn mới của Sự kiện này nhận tiền/), look);
      await expectPublishCard(page.locator('[data-slot="event-info-form"]'), 'Thông tin Sự kiện', look);
    });

    test('các dạng khác của thẻ "Mở bán" ở bước 4 (1280): đang tải điều kiện thì khối tải bo 24 nền sunken; đã mở bán ("Đang mở bán") và bị khóa (chỉ đọc) đều là thẻ bo 24 hairline đệm 20', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      let release = () => {};
      const { state } = await openApi(page, { holdReadiness: new Promise<void>((resolve) => (release = resolve)) });
      await page.goto(`${base}/thiet-lap?buoc=4`);
      const loading = panel(page).locator('[role="status"][aria-busy="true"] > div[aria-hidden="true"]');
      await expect(loading).toBeVisible();
      await expect(loading).toHaveCSS('border-top-left-radius', '24px');
      await expect(loading).toHaveCSS('background-color', look.sunken);
      await expectPublishCard(panel(page), 'Mở bán', look);
      release();
      state.holdReadiness = undefined;
      await expect(panel(page).getByText('Đã đủ điều kiện mở bán.')).toBeVisible();

      // Đã mở bán: thẻ "Đang mở bán" với dòng gợi ý gửi link.
      state.status = 'published';
      await page.reload();
      await expect(panel(page).locator('[data-slot="public-event-link"]')).toBeVisible();
      await expectPublishCard(panel(page), 'Đang mở bán', look);
      await expectPublishHint(panel(page).getByText('Gửi link này cho Người mua để họ đặt vé.', { exact: true }), look);

      // Bị khóa: thẻ chỉ đọc nêu lý do.
      state.lock = { lockedAt: '2026-11-30T10:00:00+07:00' };
      await page.reload();
      await expect(panel(page).locator('[data-slot="publish-frozen"]')).toHaveText(EVENT_LOCKED_REASON);
      await expectPublishCard(panel(page), 'Mở bán', look);
    });
  });
}
