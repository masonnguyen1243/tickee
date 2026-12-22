import type { Page, Route } from '@playwright/test';

import { PORT_PUBLIC_EVENT } from '../playwright.config';
import { expect, test } from './fixtures';
import { apiError, corsHeaders, EMAIL, me, mockIdentityApi, signInThroughForm, unauthenticated, type Handler, type Reply } from './identity-mock';
import { SLUG_BUY, SLUG_CANCELLED, SLUG_DRAFT, TIER_FREE_ID, TIER_PAID_ID } from './public-event-api';

/*
 * Story 7.3: Người mua báo cáo Sự kiện. Link "Báo cáo Sự kiện" cuối trang Sự kiện (mọi trạng thái, bấm được trên
 * `purchase-bar` cố định), trang `/e/{slug}/report` sau `BuyerGate` (chưa đăng nhập → OTP → quay lại form), gửi thành
 * công, đã báo cáo, lỗi mạng giữ nội dung + "Thử lại" cùng khóa, 429 nêu thời gian chờ, khóa form khi đang gửi, 401 /
 * 404 / 400 của lệnh gửi, kiểm trước ở trường, 320px.
 * Phần tĩnh (trang Sự kiện, tên Sự kiện ở trang báo cáo) SSR từ API giả `e2e/public-event-api.ts`; `/availability`,
 * `/identity/*` và `POST /events/:slug/reports` gọi từ trình duyệt nên giả bằng `page.route`.
 */

const ORIGIN = `http://localhost:${PORT_PUBLIC_EVENT}`;
test.use({ baseURL: ORIGIN });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REPORT_PATH = `/e/${SLUG_BUY}/report`;
const SCAM = 'Lừa đảo, thu tiền mà không tổ chức';
const OTHER = 'Lý do khác';
const THANKS = 'Cảm ơn bạn. Tingee sẽ xem xét báo cáo này.';
const ALREADY = 'Bạn đã báo cáo Sự kiện này. Tingee đang xem xét.';

type Tier = { ticketTypeId: string; status: string; remaining: number; saleStartsAt: null };

const tier = (ticketTypeId: string, status = 'on_sale'): Tier => ({ ticketTypeId, status, remaining: 20, saleStartsAt: null });

/** Giả `/availability` (trạng thái bán tải ở trình duyệt). */
async function mockAvailability(page: Page, eventReason: string | null = null) {
  const status = eventReason ? 'unavailable' : 'on_sale';
  await page.route('**/v1/events/*/availability', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true' },
      body: JSON.stringify({ eventReason, tiers: [tier(TIER_FREE_ID, status), tier(TIER_PAID_ID, status)] }),
    }),
  );
}

/** `/identity/*` giả với `me` đổi theo trạng thái đăng nhập; OTP gửi/nhận luôn thành công. */
async function mockAccount(page: Page, { signedIn }: { signedIn: boolean }) {
  const state = { signedIn };
  const handlers: Record<string, Handler> = {
    'GET /identity/me': () => (state.signedIn ? me(CONSENTED) : unauthenticated()),
    'POST /identity/sign-in': (): Reply => {
      state.signedIn = true;
      return { status: 200, body: { consentRequired: false } };
    },
  };
  await mockIdentityApi(page, handlers, { origin: ORIGIN });
  return state;
}

type ReportCall = { slug: string; key: string | null; body: Record<string, unknown> };

/**
 * Giả `POST /events/:slug/reports`: phản hồi của lần gửi thứ `n` (từ 0, có thể chờ), `'abort'` = lỗi mạng. Trả về các lần
 * gửi.
 */
async function mockReports(
  page: Page,
  reply: (n: number) => Reply | 'abort' | Promise<Reply> = () => ({ status: 201, body: { result: 'created' } }),
): Promise<ReportCall[]> {
  const cors = corsHeaders(ORIGIN);
  const calls: ReportCall[] = [];
  await page.route('**/v1/events/*/reports', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const slug = decodeURIComponent(/\/events\/([^/]+)\/reports/.exec(request.url())![1]!);
    calls.push({
      slug,
      key: request.headers()['idempotency-key'] ?? null,
      body: request.postDataJSON() as Record<string, unknown>,
    });
    const result = await reply(calls.length - 1);
    if (result === 'abort') return route.abort('failed');
    return route.fulfill({
      status: result.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: result.body === undefined ? '' : JSON.stringify(result.body),
    });
  });
  return calls;
}

const reportLink = (page: Page) => page.getByRole('link', { name: 'Báo cáo Sự kiện' });
const reasonGroup = (page: Page) => page.getByRole('group', { name: /Lý do báo cáo/ });
const description = (page: Page) => page.getByRole('textbox', { name: /Mô tả/ });
const submitButton = (page: Page) => page.getByRole('button', { name: 'Gửi báo cáo' });
const result = (page: Page) => page.locator('[data-slot="event-report-result"]');
const submitError = (page: Page) => page.locator('[data-slot="event-report-submit-error"]');

/** Mở trang báo cáo khi đã đăng nhập, chờ form hiện. */
async function openForm(page: Page): Promise<void> {
  await page.goto(REPORT_PATH);
  await expect(reasonGroup(page)).toBeVisible();
}

async function fillForm(page: Page, reason: string, text: string): Promise<void> {
  await reasonGroup(page).getByRole('radio', { name: reason }).check();
  await description(page).fill(text);
}

async function signInWithPassword(page: Page): Promise<void> {
  await signInThroughForm(page);
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('link cuối trang Sự kiện', () => {
  test('Sự kiện đang bán: link ở cuối trang, nằm trên purchase-bar cố định, bấm được → trang báo cáo', async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    await mockAvailability(page);
    await page.goto(`/e/${SLUG_BUY}`);
    const bar = page.locator('[data-slot="purchase-bar"]');
    await expect(bar).toContainText('Chọn vé để tiếp tục');
    await expect(bar).toHaveCSS('position', 'fixed');
    await expect(reportLink(page)).toHaveAttribute('href', REPORT_PATH);

    // Cuộn hết trang: link là phần tử cuối, đáy trang chừa chỗ cho thanh nên link không bị che.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const linkBox = (await reportLink(page).boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(barBox.y);

    await reportLink(page).click();
    await page.waitForURL((url) => url.pathname === REPORT_PATH);
    await expect(page.getByRole('heading', { level: 1, name: 'Báo cáo Sự kiện' })).toBeVisible();
    await expect(page.locator('[data-slot="event-report-event"]')).toHaveText('Giải chạy Hồ Gươm mùa thu 2026');
    await expect(reasonGroup(page)).toBeVisible();
  });

  test('Sự kiện đã hủy: vẫn có link báo cáo, mở được form', async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    await mockAvailability(page, 'cancelled');
    await page.goto(`/e/${SLUG_CANCELLED}`);
    await expect(page.locator('[data-slot="status-banner"]').first()).toContainText('Sự kiện đã hủy');
    await expect(reportLink(page)).toHaveAttribute('href', `/e/${SLUG_CANCELLED}/report`);
    await reportLink(page).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_CANCELLED}/report`);
    await expect(page.locator('[data-slot="event-report-event"]')).toHaveText('Giải chạy đã hủy');
    await expect(reasonGroup(page)).toBeVisible();
  });
});

for (const [label, slug] of [
  ['nháp', SLUG_DRAFT],
  ['slug sai', 'khong-co-su-kien-nay'],
] as const) {
  test(`trang báo cáo của Sự kiện ${label}: về /e/{slug} (trang 404), không có form`, async ({ page }) => {
    await mockAccount(page, { signedIn: true });
    const calls = await mockReports(page);
    await page.goto(`/e/${slug}/report`);
    await page.waitForURL((url) => url.pathname === `/e/${slug}`);
    await expect(page.locator('[data-slot="empty-state"]')).toContainText('Không tìm thấy Sự kiện này.');
    await expect(page.locator('[data-slot="event-report-form"]')).toHaveCount(0);
    expect(calls).toEqual([]);
  });
}

test('chưa đăng nhập: bấm "Báo cáo Sự kiện" → đăng nhập OTP → quay lại /e/{slug}/report và thấy form', async ({ page }) => {
  await mockAccount(page, { signedIn: false });
  await mockAvailability(page);
  await page.goto(`/e/${SLUG_BUY}`);
  await reportLink(page).click();

  await page.waitForURL('**/dang-nhap?returnTo=*');
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(REPORT_PATH);
  await signInWithPassword(page);

  await page.waitForURL((url) => url.pathname === REPORT_PATH);
  await expect(reasonGroup(page)).toBeVisible();
  await expect(reasonGroup(page).getByRole('radio')).toHaveCount(5);
  await expect(description(page)).toBeVisible();
});

test.describe('gửi báo cáo', () => {
  test.beforeEach(async ({ page }) => {
    await mockAccount(page, { signedIn: true });
  });

  test('thành công: POST mang lý do, mô tả đã trim và Idempotency-Key; câu cảm ơn thay form và nhận focus', async ({
    page,
  }) => {
    const calls = await mockReports(page);
    await openForm(page);
    await fillForm(page, SCAM, '  Thu tiền rồi không liên lạc được.  ');
    await submitButton(page).click();

    await expect(result(page)).toContainText(THANKS);
    await expect(result(page)).toBeFocused();
    await expect(page.locator('[data-slot="event-report-form"]')).toHaveCount(0);
    expect(calls).toEqual([
      {
        slug: SLUG_BUY,
        key: expect.stringMatching(UUID),
        body: { reason: 'scam', description: 'Thu tiền rồi không liên lạc được.' },
      },
    ]);
    await expect(result(page).getByRole('link', { name: 'Về trang Sự kiện' })).toHaveAttribute('href', `/e/${SLUG_BUY}`);
  });

  test('đã báo cáo: 200 already_open → "Bạn đã báo cáo Sự kiện này. Tingee đang xem xét." thay form', async ({ page }) => {
    await mockReports(page, () => ({ status: 200, body: { result: 'already_open' } }));
    await openForm(page);
    await fillForm(page, SCAM, '');
    await submitButton(page).click();
    await expect(result(page)).toContainText(ALREADY);
    await expect(result(page)).toBeFocused();
    await expect(page.locator('[data-slot="event-report-form"]')).toHaveCount(0);
  });

  test('lỗi mạng: giữ nội dung + "Thử lại" gửi lại cùng Idempotency-Key → thành công', async ({ page }) => {
    const calls = await mockReports(page, (n) => (n === 0 ? 'abort' : { status: 201, body: { result: 'created' } }));
    await openForm(page);
    const text = 'Trang này mạo danh CLB Chạy Bộ Phố Cổ.';
    await fillForm(page, OTHER, text);
    await submitButton(page).click();

    await expect(submitError(page)).toHaveAttribute('role', 'alert');
    await expect(submitError(page)).toContainText('Chưa gửi được báo cáo. Kiểm tra kết nối rồi thử lại.');
    await expect(reasonGroup(page).getByRole('radio', { name: OTHER })).toBeChecked();
    await expect(description(page)).toHaveValue(text);

    await submitError(page).getByRole('button', { name: 'Thử lại' }).click();
    await expect(result(page)).toContainText(THANKS);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.key).toMatch(UUID);
    expect(calls[1]!.key).toBe(calls[0]!.key);
    expect(calls[1]!.body).toEqual({ reason: 'other', description: text });
  });

  test('429: nêu thời gian chờ, không "Thử lại", giữ nội dung', async ({ page }) => {
    await mockReports(page, () => apiError(429, 'EVENT_REPORT_RATE_LIMITED', { retryAfterSeconds: 1_500 }));
    await openForm(page);
    await fillForm(page, SCAM, 'Đã chuyển khoản mà không nhận được Vé.');
    await submitButton(page).click();

    await expect(submitError(page)).toContainText('Có quá nhiều báo cáo được gửi gần đây. Thử lại sau 25 phút.');
    await expect(submitError(page).getByRole('button', { name: 'Thử lại' })).toHaveCount(0);
    await expect(reasonGroup(page).getByRole('radio', { name: SCAM })).toBeChecked();
    await expect(description(page)).toHaveValue('Đã chuyển khoản mà không nhận được Vé.');
    await expect(result(page)).toHaveCount(0);
  });

  test('đang gửi: lý do và mô tả bị khóa, giữ nguyên nội dung; xong thì câu kết quả thay form', async ({ page }) => {
    let release: (reply: Reply) => void = () => undefined;
    const gate = new Promise<Reply>((resolve) => (release = resolve));
    const calls = await mockReports(page, () => gate);
    await openForm(page);
    await fillForm(page, SCAM, 'Thu tiền rồi không liên lạc được.');
    await submitButton(page).click();

    await expect.poll(() => calls.length).toBe(1);
    for (const radio of await reasonGroup(page).getByRole('radio').all()) await expect(radio).toBeDisabled();
    await expect(reasonGroup(page).getByRole('radio', { name: SCAM })).toBeChecked();
    await expect(description(page)).not.toBeEditable();
    await expect(description(page)).toHaveValue('Thu tiền rồi không liên lạc được.');
    await expect(submitButton(page)).toHaveAttribute('aria-busy', 'true');

    release({ status: 201, body: { result: 'created' } });
    await expect(result(page)).toContainText(THANKS);
    expect(calls).toHaveLength(1);
  });

  test('404 EVENT_NOT_FOUND khi gửi → về trang Sự kiện', async ({ page }) => {
    await mockAvailability(page);
    await mockReports(page, () => apiError(404, 'EVENT_NOT_FOUND'));
    await openForm(page);
    await fillForm(page, SCAM, '');
    await submitButton(page).click();
    await page.waitForURL((url) => url.pathname === `/e/${SLUG_BUY}`);
  });

  test('400 VALIDATION_FAILED ở description → lỗi dưới "Mô tả", focus vào ô, giữ nội dung đã gõ', async ({ page }) => {
    await mockReports(page, () =>
      apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'description', code: 'too_small' }] }),
    );
    await openForm(page);
    const text = 'Nội dung api không nhận.';
    await fillForm(page, SCAM, text);
    await submitButton(page).click();
    const descriptionField = page.locator('[data-slot="event-report-description"]');
    await expect(descriptionField.getByRole('alert')).toHaveText('Mô tả không hợp lệ.');
    await expect(description(page)).toBeFocused();
    await expect(description(page)).toHaveValue(text);
    await expect(reasonGroup(page).getByRole('radio', { name: SCAM })).toBeChecked();
    await expect(result(page)).toHaveCount(0);
  });

  test('kiểm trước ở trường: chưa chọn lý do; "Lý do khác" mô tả dưới 10 ký tự → lỗi tại trường, không gửi, giữ nội dung', async ({
    page,
  }) => {
    const calls = await mockReports(page);
    await openForm(page);
    await submitButton(page).click();
    await expect(reasonGroup(page).getByRole('alert')).toHaveText('Chọn một lý do.');
    await expect(reasonGroup(page).getByRole('radio').first()).toBeFocused();

    await fillForm(page, OTHER, '  ngắn  ');
    // Lỗi đã sửa thì vùng lỗi rỗng (ẩn).
    await expect(reasonGroup(page).getByText('Chọn một lý do.')).toHaveCount(0);
    await submitButton(page).click();
    const descriptionField = page.locator('[data-slot="event-report-description"]');
    await expect(descriptionField.getByRole('alert')).toHaveText('Mô tả ít nhất 10 ký tự khi chọn "Lý do khác".');
    await expect(description(page)).toBeFocused();
    await expect(description(page)).toHaveValue('  ngắn  ');
    expect(calls).toEqual([]);

    await description(page).fill('Sự kiện không có địa điểm thật.');
    await expect(descriptionField.getByText('Mô tả ít nhất 10 ký tự')).toHaveCount(0);
    await submitButton(page).click();
    await expect(result(page)).toContainText(THANKS);
    expect(calls).toHaveLength(1);
  });
});

test('401 khi gửi (phiên hết hạn) → màn đăng nhập, returnTo là trang báo cáo', async ({ page }) => {
  const account = await mockAccount(page, { signedIn: true });
  await mockReports(page, () => {
    account.signedIn = false;
    return unauthenticated();
  });
  await openForm(page);
  await fillForm(page, SCAM, '');
  await submitButton(page).click();
  await page.waitForURL('**/dang-nhap?returnTo=*');
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe(REPORT_PATH);
});

test('320px không cuộn ngang: trang Sự kiện có link báo cáo, form báo cáo, lỗi và kết quả', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockAccount(page, { signedIn: true });
  await mockAvailability(page);
  await mockReports(page, (n) =>
    n === 0 ? apiError(429, 'EVENT_REPORT_RATE_LIMITED', { retryAfterSeconds: 60 }) : { status: 201, body: { result: 'created' } },
  );
  await page.goto(`/e/${SLUG_BUY}`);
  await expect(reportLink(page)).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await openForm(page);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await fillForm(page, 'Mạo danh người, tổ chức hoặc thương hiệu khác', 'x'.repeat(200));
  await submitButton(page).click();
  await expect(submitError(page)).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await submitButton(page).click();
  await expect(result(page)).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

// Story 12.14-a: dải lỗi gửi báo cáo là banner (DESIGN.md › Shapes `rounded.lg` 20, như lỗi gửi Đơn ở Checkout), nền
// `danger-subtle` như code.
const DANGER_BG_1214A = { light: 'rgb(246, 224, 227)', dark: 'rgb(72, 41, 40)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await mockAccount(page, { signedIn: true });
    });

    test('lỗi gửi (5xx): banner lỗi bo 20, nền danger-subtle, có "Thử lại"', async ({ page }) => {
      await mockReports(page, () => apiError(500, 'INTERNAL_ERROR'));
      await openForm(page);
      await fillForm(page, SCAM, 'Trang này bán vé giả, không có Sự kiện thật.');
      await submitButton(page).click();
      await expect(submitError(page)).toBeVisible();
      await expect(submitError(page)).toHaveCSS('border-top-left-radius', '20px');
      await expect(submitError(page)).toHaveCSS('border-bottom-right-radius', '20px');
      await expect(submitError(page)).toHaveCSS('background-color', DANGER_BG_1214A[scheme]);
      await expect(submitError(page).getByRole('button', { name: 'Thử lại' })).toBeVisible();
    });
  });
}
