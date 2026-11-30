import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, WEB_ORIGIN, type Call, type Handler } from './identity-mock';
import { fakeEventSource } from './live-mock';
import {
  mockOrganizerApi,
  organization,
  ORG_ID,
  ORG_LIVE_URL,
  OTHER_ORG_ID,
  saleStatus,
  statusNotice,
} from './organizer-mock';

/*
 * Dải `status-banner` đầu vùng nội dung dashboard (Story 2.5, UX-DR8, AD-34) với API giả: web chỉ ánh xạ `code` sang
 * nội dung, hiện tối đa 2 banner, còn lại "+N thông báo" mở `Sheet`; banner `dismissible` ẩn theo `code` + `version`.
 * Story 4.2-b: bốn banner dịch vụ thanh toán theo vai (liên kết ngoài mở tab mới), tự cập nhật qua stream cấp BTC
 * `…/live` (giả bằng `EventSource` điều khiển được) hoặc polling 10 giây khi không có SSE. Story 4.2-c: nhãn trạng thái
 * bán của thẻ Sự kiện (`GET …/event-sale-status`) đổi theo cùng tín hiệu, dự phòng bằng nhãn tính ở máy khách.
 * Story 4.5-b: banner warning "Token khả dụng dưới ngưỡng cảnh báo." đóng được (khóa đóng theo BTC + `code` + `version`),
 * hiện lại ở lần vượt ngưỡng mới. Story 6.6: mỗi kết nối Google Sheets mất quyền một banner warning "Mất quyền ghi Google
 * Sheets" nêu tên Sự kiện, "Kết nối lại" tới tab Cài đặt của Sự kiện đó, đóng riêng từng banner (khóa có id Sự kiện).
 * E6-4: link mang cờ `ket-noi-lai=1`, tab Cài đặt tự bắt đầu OAuth (một lần bấm là sang Google), Back không mở lại.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const base = `/btc/${ORG_ID}`;
const PENDING_TITLE = 'Chờ duyệt Closed Beta';
const PENDING_TEXT = 'Tingee sẽ liên hệ qua SĐT hoặc email liên hệ của BTC để xác minh.';
const REVOKED_TITLE = 'Closed Beta đã bị thu hồi';

type Notice = ReturnType<typeof statusNotice>;

/**
 * Mở dashboard; `notices` đọc lại ở mỗi lần gọi để test đổi được giữa hai lần tải trang. `handlers` thêm (vd. danh sách
 * Sự kiện và trạng thái bán của Story 4.2-c).
 */
async function openDashboard(
  page: Page,
  notices: () => Notice[],
  { role = 'owner', handlers = {} }: { role?: string; handlers?: Record<string, Handler> } = {},
) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization({ role }),
    'GET /me/memberships': () => ({ status: 200, body: [{ organizationId: ORG_ID, name: ORG_NAME, role }] }),
    [`GET /orgs/${ORG_ID}/notices`]: () => ({ status: 200, body: notices() }),
    ...handlers,
  });
  await page.goto(base);
  await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
  return calls;
}

const stack = (page: Page) => page.locator('[data-slot="status-banner-stack"]');
const banners = (page: Page) => stack(page).locator('[data-slot="status-banner"]');
const closeButtons = (page: Page) => page.getByRole('button', { name: 'Đóng thông báo' });
const moreButton = (page: Page) => page.getByRole('button', { name: /^\+\d+ thông báo$/ });

test('BTC chờ duyệt: banner warning đầu <main>, có câu hướng dẫn, không nút đóng, không nút hành động', async ({ page }) => {
  const calls = await openDashboard(page, () => [statusNotice('CLOSED_BETA_PENDING')]);
  await expect(banners(page)).toHaveCount(1);
  const banner = banners(page).first();
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  await expect(banner).toContainText(PENDING_TITLE);
  await expect(banner).toContainText(PENDING_TEXT);
  await expect(banner.getByRole('button')).toHaveCount(0);
  await expect(banner.getByRole('link')).toHaveCount(0);

  // Vùng aria-live là phần tử đầu của <main>, trên tiêu đề trang.
  await expect(stack(page)).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('main > :first-child')).toHaveAttribute('data-slot', 'status-banner-stack');
  expect(calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/notices`).length).toBeGreaterThan(0);
});

test('Admin cũng thấy banner (api đã lọc theo vai); đã duyệt → không có banner, vùng aria-live vẫn có', async ({
  page,
}) => {
  let notices: Notice[] = [statusNotice('CLOSED_BETA_PENDING')];
  await openDashboard(page, () => notices, { role: 'admin' });
  await expect(banners(page)).toHaveCount(1);

  notices = [];
  await page.reload();
  await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
  await expect(banners(page)).toHaveCount(0);
  await expect(stack(page)).toHaveCount(1);
  await expect(moreButton(page)).toHaveCount(0);
});

test('bị thu hồi: banner danger, không đóng được', async ({ page }) => {
  await openDashboard(page, () => [statusNotice('CLOSED_BETA_REVOKED')]);
  await expect(banners(page)).toHaveCount(1);
  await expect(banners(page).first()).toHaveAttribute('data-tone', 'danger');
  await expect(banners(page).first()).toContainText(REVOKED_TITLE);
  await expect(closeButtons(page)).toHaveCount(0);
});

test('3 thông báo: hiện 2 theo thứ tự api, "+1 thông báo" mở Sheet chứa thông báo còn lại', async ({ page }) => {
  await openDashboard(page, () => [
    statusNotice('CLOSED_BETA_REVOKED'),
    statusNotice('CLOSED_BETA_PENDING'),
    statusNotice('CLOSED_BETA_PENDING', { scope: 'event', version: 'su-kien-1' }),
  ]);
  await expect(banners(page)).toHaveCount(2);
  await expect(banners(page).nth(0)).toContainText(REVOKED_TITLE);
  await expect(banners(page).nth(1)).toContainText(PENDING_TITLE);
  await expect(moreButton(page)).toHaveText('+1 thông báo');

  await moreButton(page).click();
  const sheet = page.getByRole('dialog', { name: 'Thông báo khác' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-slot="status-banner"]')).toHaveCount(1);
  await expect(sheet.locator('[data-slot="status-banner"]')).toContainText(PENDING_TITLE);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('banner đóng được: ẩn theo code + version tới hết phiên; version mới → hiện lại; đóng thì thông báo dưới "+N" lên thay', async ({
  page,
}) => {
  let version = 'v1';
  await openDashboard(page, () => [
    statusNotice('CLOSED_BETA_REVOKED'),
    statusNotice('CLOSED_BETA_PENDING', { dismissible: true, version }),
    statusNotice('CLOSED_BETA_PENDING', { scope: 'event', version: 'su-kien-1' }),
  ]);
  await expect(banners(page)).toHaveCount(2);
  // Chỉ banner `dismissible` có nút đóng (banner danger thì không).
  await expect(closeButtons(page)).toHaveCount(1);
  await expect(banners(page).nth(0).getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0);

  await closeButtons(page).click();
  // Thông báo thứ ba lên thay, hết "+N".
  await expect(banners(page)).toHaveCount(2);
  await expect(moreButton(page)).toHaveCount(0);
  await expect(closeButtons(page)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
  await expect(banners(page)).toHaveCount(2);
  await expect(closeButtons(page)).toHaveCount(0);
  await expect(moreButton(page)).toHaveCount(0);

  version = 'v2';
  await page.reload();
  await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
  await expect(closeButtons(page)).toHaveCount(1);
  await expect(moreButton(page)).toHaveText('+1 thông báo');
});

test('desktop: dải banner nằm trên tiêu đề trong vùng nội dung, cạnh sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDashboard(page, () => [statusNotice('CLOSED_BETA_PENDING')]);
  const banner = banners(page).first();
  await expect(banner).toBeVisible();
  const bannerBox = await banner.boundingBox();
  const headingBox = await page.getByRole('heading', { name: ORG_NAME, level: 1 }).boundingBox();
  const sidebarBox = await page.locator('[data-slot="dashboard-sidebar"]').boundingBox();
  expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(headingBox!.y);
  expect(bannerBox!.x).toBeGreaterThanOrEqual(sidebarBox!.x + sidebarBox!.width);
});

const NOT_LINKED_TITLE = 'Chưa liên kết tài khoản nhận tiền';

test('chưa liên kết tài khoản nhận tiền: Owner thấy câu kêu gọi + "Liên kết ngay" mở trang Tài khoản nhận tiền', async ({
  page,
}) => {
  await openDashboard(page, () => [statusNotice('PAYOUT_ACCOUNT_NOT_LINKED'), statusNotice('CLOSED_BETA_PENDING')]);
  await expect(banners(page)).toHaveCount(2);
  const banner = banners(page).first();
  await expect(banner).toHaveAttribute('data-tone', 'danger');
  await expect(banner).toContainText(NOT_LINKED_TITLE);
  await expect(banner).toContainText('Liên kết tài khoản nhận tiền để bán Vé có phí.');
  await expect(closeButtons(page)).toHaveCount(0);
  const action = banner.getByRole('link', { name: 'Liên kết ngay' });
  await expect(action).toHaveAttribute('href', `${base}/tai-khoan-nhan-tien`);
});

test('chưa liên kết tài khoản nhận tiền: Admin chỉ thấy lời nhắc nhờ Owner, không có nút', async ({ page }) => {
  await openDashboard(page, () => [statusNotice('PAYOUT_ACCOUNT_NOT_LINKED')], { role: 'admin' });
  const banner = banners(page).first();
  await expect(banner).toContainText(NOT_LINKED_TITLE);
  await expect(banner).toContainText('Nhờ Owner liên kết tài khoản nhận tiền.');
  await expect(banner.getByRole('link')).toHaveCount(0);
  await expect(banner.getByRole('button')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Dịch vụ thanh toán bị ngắt (Story 4.2-b)
// ---------------------------------------------------------------------------------------------------------------

const PORTAL = 'https://baas.tingee.vn';
const PAUSED = 'Mọi Sự kiện có phí đang Tạm ngừng bán.';
const TOKEN = 'PAYMENT_SERVICE_SUSPENDED_TOKEN';
const TOKEN_TITLE = 'Mọi Sự kiện có phí đang Tạm ngừng bán';
const tokenNotice = () => statusNotice(TOKEN, { data: { tingeePortalUrl: PORTAL } });

/** Câu Mason chốt 13/11: tiêu đề, mô tả + hành động của Owner, câu của Admin. */
const SERVICE_BANNERS = [
  {
    code: TOKEN,
    title: TOKEN_TITLE,
    owner: 'Tingee báo đã hết Token (gói dịch vụ hết hạn).',
    action: 'Mua thêm Token',
    admin: 'Tingee báo đã hết Token. Nhờ Owner mua thêm Token.',
  },
  {
    code: 'PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED',
    title: 'Tingee đang tạm ngừng dịch vụ thanh toán của BTC',
    owner: PAUSED,
    action: 'Xem chi tiết',
    admin: `${PAUSED} Nhờ Owner liên hệ Tingee.`,
  },
  {
    code: 'PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID',
    title: 'Key Tingee không còn dùng được',
    owner: PAUSED,
    action: 'Nhập lại key',
    admin: `${PAUSED} Nhờ Owner cập nhật key Tingee.`,
  },
  {
    code: 'PAYMENT_SERVICE_SUSPENDED_GATEWAY_PERMISSION_MISSING',
    title: 'Key Tingee chưa được cấp quyền Cổng thanh toán',
    owner: PAUSED,
    action: 'Xem cách xử lý',
    admin: `${PAUSED} Nhờ Owner cấp quyền Cổng thanh toán cho key Tingee.`,
  },
  // Story 4.2-d (Mason chốt 14/11): Tingee từ chối VA của tài khoản nhận tiền mặc định.
  {
    code: 'PAYMENT_SERVICE_SUSPENDED_PAYOUT_ACCOUNT_NOT_ALLOWED',
    title: 'Tài khoản nhận tiền chưa dùng được với Cổng thanh toán',
    owner: PAUSED,
    action: 'Xem cách xử lý',
    admin: `${PAUSED} Nhờ Owner cho phép tài khoản trên Cổng thanh toán Tingee hoặc chọn tài khoản nhận tiền khác.`,
  },
];

const noticeOf = (code: string) => (code === TOKEN ? tokenNotice() : statusNotice(code));
const noticeGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/notices`);
const heading = (page: Page) => page.getByRole('heading', { name: ORG_NAME, level: 1 });

test('dịch vụ thanh toán bị ngắt, Owner: mỗi mã một banner danger không đóng được, mô tả + một hành động đúng câu', async ({
  page,
}) => {
  let notices: Notice[] = [];
  await openDashboard(page, () => notices);
  for (const copy of SERVICE_BANNERS) {
    notices = [noticeOf(copy.code)];
    await page.reload();
    await expect(heading(page)).toBeVisible();
    await expect(banners(page)).toHaveCount(1);
    const banner = banners(page).first();
    await expect(banner, copy.code).toHaveAttribute('data-tone', 'danger');
    await expect(banner, copy.code).toContainText(copy.title);
    await expect(banner, copy.code).toContainText(copy.owner);
    await expect(closeButtons(page)).toHaveCount(0);
    await expect(banner.getByRole('link'), copy.code).toHaveCount(1);
    const action = banner.getByRole('link', { name: copy.action });
    if (copy.code === TOKEN) {
      // Liên kết ngoài: portal Tingee từ `data.tingeePortalUrl`, tab mới, không lộ `window.opener`.
      await expect(action).toHaveAttribute('href', PORTAL);
      await expect(action).toHaveAttribute('target', '_blank');
      await expect(action).toHaveAttribute('rel', 'noopener noreferrer');
    } else {
      await expect(action, copy.code).toHaveAttribute('href', `${base}/tai-khoan-nhan-tien`);
      await expect(action, copy.code).not.toHaveAttribute('target', '_blank');
    }
  }
});

test('dịch vụ thanh toán bị ngắt, Admin: tiêu đề + câu nhờ Owner, không có hành động', async ({ page }) => {
  let notices: Notice[] = [];
  await openDashboard(page, () => notices, { role: 'admin' });
  for (const copy of SERVICE_BANNERS) {
    notices = [noticeOf(copy.code)];
    await page.reload();
    await expect(heading(page)).toBeVisible();
    const banner = banners(page).first();
    await expect(banner, copy.code).toContainText(copy.title);
    await expect(banner, copy.code).toContainText(copy.admin);
    await expect(banner.getByRole('link'), copy.code).toHaveCount(0);
    await expect(banner.getByRole('button'), copy.code).toHaveCount(0);
  }
});

test('"Mua thêm Token" mở portal Tingee ở tab mới, dashboard giữ nguyên; thiếu URL portal → banner không có hành động', async ({
  page,
}) => {
  await page.context().route(
    (url) => url.hostname === 'baas.tingee.vn',
    (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Tingee</title>' }),
  );
  let notices: Notice[] = [tokenNotice()];
  await openDashboard(page, () => notices);
  const popupPromise = page.waitForEvent('popup');
  await banners(page).first().getByRole('link', { name: 'Mua thêm Token' }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();
  expect(new URL(popup.url()).origin).toBe(PORTAL);
  expect(await popup.evaluate(() => window.opener)).toBeNull();
  await popup.close();
  expect(new URL(page.url()).pathname).toBe(base);

  // Api không gửi URL portal (hoặc URL không phải http/https): không có nút hỏng.
  notices = [statusNotice(TOKEN, { data: { tingeePortalUrl: 'javascript:alert(1)' } })];
  await page.reload();
  await expect(banners(page).first()).toContainText(TOKEN_TITLE);
  await expect(banners(page).first().getByRole('link')).toHaveCount(0);
});

test('stream cấp BTC: org_status_changed → banner hiện rồi biến mất, không tải lại trang; mã lạ vẫn bị bỏ', async ({ page }) => {
  const sse = await fakeEventSource(page, { url: ORG_LIVE_URL });
  let notices: Notice[] = [];
  const calls = await openDashboard(page, () => notices);
  await expect.poll(sse.count).toBe(1);
  const info = await sse.info();
  expect(info.withCredentials).toBe(true);
  expect(info.url).toMatch(new RegExp(`/v1/orgs/${ORG_ID}/live$`));
  await sse.open();
  await expect(banners(page)).toHaveCount(0);

  // Đánh dấu trang: tải lại trang thì dấu mất.
  await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));
  notices = [statusNotice('MA_MOI_CHUA_BIET', { severity: 'danger' }), noticeOf('PAYMENT_SERVICE_SUSPENDED_CREDENTIAL_INVALID')];
  const before = noticeGets(calls).length;
  await sse.message('org_status_changed');
  await expect(banners(page)).toHaveCount(1, { timeout: 3_000 });
  await expect(banners(page).first()).toContainText('Key Tingee không còn dùng được');
  expect(noticeGets(calls).length).toBeGreaterThan(before);

  notices = [];
  await sse.message('org_status_changed');
  await expect(banners(page)).toHaveCount(0, { timeout: 3_000 });
  expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
  expect(await sse.count()).toBe(1);
});

test('không có SSE (503) → dải banner polling 10 giây', async ({ page }) => {
  test.setTimeout(45_000);
  let notices: Notice[] = [];
  const calls = await openDashboard(page, () => notices);
  await expect
    .poll(() => calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/live`).length)
    .toBeGreaterThanOrEqual(1);
  await expect(banners(page)).toHaveCount(0);
  const startedAt = Date.now();
  notices = [tokenNotice()];
  await expect(banners(page).first()).toContainText(TOKEN_TITLE, { timeout: 12_000 });
  expect(Date.now() - startedAt).toBeLessThan(12_000);
});

// ---------------------------------------------------------------------------------------------------------------
// Nhãn trạng thái bán của thẻ Sự kiện (Story 4.2-c, retro Epic 2 C5)
// ---------------------------------------------------------------------------------------------------------------

const PAID_ID = '019a3b2c-0801-7abc-8def-0123456789ab';
const MIXED_ID = '019a3b2c-0802-7abc-8def-0123456789ab';
const FREE_ID = '019a3b2c-0803-7abc-8def-0123456789ab';
const SALE_STATUS_PATH = `/orgs/${ORG_ID}/event-sale-status`;
const FUTURE_END = '2099-11-16T23:59:59+07:00';
const PAST_END = '2026-01-01T23:59:59+07:00';

/** `EventSummary` của `GET /orgs/:id/events`. */
const eventSummary = (
  id: string,
  name: string,
  { status = 'published', effectiveEndAt = FUTURE_END }: { status?: string; effectiveEndAt?: string } = {},
) => ({
  id,
  slug: `su-kien-${id.slice(9, 13)}`,
  name,
  status,
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt,
  imageUrl: null,
});

const THREE_EVENTS = [
  eventSummary(PAID_ID, 'Giải cờ nhanh có phí'),
  eventSummary(MIXED_ID, 'Giải cờ chớp có vé 0đ'),
  eventSummary(FREE_ID, 'Giao lưu cờ miễn phí'),
];
const ON_SALE = () => [saleStatus(PAID_ID), saleStatus(MIXED_ID), saleStatus(FREE_ID)];
/** BTC bị ngắt dịch vụ thanh toán: Sự kiện chỉ có phí ngừng hẳn, Sự kiện có cả Hạng vé 0đ ngừng một phần. */
const SUSPENDED = () => [saleStatus(PAID_ID, 'paused'), saleStatus(MIXED_ID, 'paused', true), saleStatus(FREE_ID)];

const cardBadge = (page: Page, name: string) =>
  page.locator('[data-slot="event-card"]', { hasText: name }).locator('[data-slot="status-badge"]');
const saleGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === SALE_STATUS_PATH);

/** Handler danh sách Sự kiện và trạng thái bán; cả hai đọc lại ở mỗi lần gọi. */
const saleHandlers = (
  events: () => unknown[],
  sale: () => ReturnType<typeof saleStatus>[] | 'error',
): Record<string, Handler> => ({
  [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: events() }),
  [`GET ${SALE_STATUS_PATH}`]: () => {
    const value = sale();
    return value === 'error' ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: { events: value } };
  },
});

test('thẻ Sự kiện: nhãn lấy từ trạng thái bán của api, kể cả khi máy khách tự tính khác', async ({ page }) => {
  const LOCKED_ID = '019a3b2c-0804-7abc-8def-0123456789ab';
  const ENDED_ID = '019a3b2c-0805-7abc-8def-0123456789ab';
  const HIDDEN_ID = '019a3b2c-0806-7abc-8def-0123456789ab';
  const CANCELLED_ID = '019a3b2c-0807-7abc-8def-0123456789ab';
  const DRAFT_ID = '019a3b2c-0808-7abc-8def-0123456789ab';
  const events = [
    ...THREE_EVENTS,
    eventSummary(LOCKED_ID, 'Giải bị khóa'),
    // Máy khách thấy còn tương lai (đồng hồ chậm), máy chủ đã quá mốc.
    eventSummary(ENDED_ID, 'Giải đã hết giờ'),
    eventSummary(HIDDEN_ID, 'Giải đang ẩn', { status: 'hidden' }),
    eventSummary(CANCELLED_ID, 'Giải đã hủy', { status: 'cancelled' }),
    eventSummary(DRAFT_ID, 'Giải còn nháp', { status: 'draft' }),
  ];
  const sale = [
    ...SUSPENDED(),
    saleStatus(LOCKED_ID, 'locked'),
    saleStatus(ENDED_ID, 'ended'),
    saleStatus(HIDDEN_ID, 'hidden'),
    saleStatus(CANCELLED_ID, 'cancelled'),
  ];
  await openDashboard(page, () => [], { handlers: saleHandlers(() => events, () => sale) });

  const expected: [string, string, string][] = [
    ['Giải cờ nhanh có phí', 'Tạm ngừng bán', 'warning'],
    ['Giải cờ chớp có vé 0đ', 'Tạm ngừng bán một phần', 'warning'],
    ['Giao lưu cờ miễn phí', 'Đang mở bán', 'success'],
    ['Giải bị khóa', 'Bị khóa', 'danger'],
    ['Giải đã hết giờ', 'Đã kết thúc', 'neutral'],
    ['Giải đang ẩn', 'Ẩn', 'warning'],
    ['Giải đã hủy', 'Đã hủy', 'danger'],
    // Nháp không có trong danh sách của api: "Nháp" không cần api.
    ['Giải còn nháp', 'Nháp', 'neutral'],
  ];
  for (const [name, label, tone] of expected) {
    await expect(cardBadge(page, name), name).toHaveText(label);
    await expect(cardBadge(page, name), name).toHaveAttribute('data-tone', tone);
  }
});

test('thẻ Sự kiện: api trạng thái bán lỗi (500 hay mất mạng) → nhãn tính như cũ, không báo lỗi', async ({ page }) => {
  const ENDED_ID = '019a3b2c-0805-7abc-8def-0123456789ab';
  const HIDDEN_ID = '019a3b2c-0806-7abc-8def-0123456789ab';
  const events = [
    ...THREE_EVENTS,
    eventSummary(ENDED_ID, 'Giải đã hết giờ', { effectiveEndAt: PAST_END }),
    eventSummary(HIDDEN_ID, 'Giải đang ẩn', { status: 'hidden' }),
  ];
  const calls = await openDashboard(page, () => [], { handlers: saleHandlers(() => events, () => 'error') });
  const fallback = async () => {
    await expect(cardBadge(page, 'Giải cờ nhanh có phí')).toHaveText('Đang mở bán');
    await expect(cardBadge(page, 'Giải cờ chớp có vé 0đ')).toHaveText('Đang mở bán');
    await expect(cardBadge(page, 'Giải đã hết giờ')).toHaveText('Đã kết thúc');
    await expect(cardBadge(page, 'Giải đang ẩn')).toHaveText('Ẩn');
    await expect(page.locator('[data-slot="event-card"]')).toHaveCount(5);
    await expect(page.locator('main [data-slot="status-banner"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="event-card"] [role="status"]')).toHaveCount(0);
  };
  await expect.poll(() => saleGets(calls).length).toBeGreaterThanOrEqual(1);
  await fallback();

  // Mất mạng: lời gọi trạng thái bán bị hủy ở tầng mạng.
  await page.route(
    (url) => url.pathname.endsWith('/event-sale-status'),
    (route) => route.abort('internetdisconnected'),
  );
  await page.reload();
  await expect(heading(page)).toBeVisible();
  await fallback();
});

test('stream cấp BTC: org_status_changed → thẻ Sự kiện có phí đổi sang "Tạm ngừng bán" rồi về "Đang mở bán", không tải lại trang', async ({
  page,
}) => {
  const sse = await fakeEventSource(page, { url: ORG_LIVE_URL });
  let notices: Notice[] = [];
  let sale = ON_SALE();
  const calls = await openDashboard(page, () => notices, { handlers: saleHandlers(() => THREE_EVENTS, () => sale) });
  await expect.poll(sse.count).toBe(1);
  await sse.open();
  for (const name of ['Giải cờ nhanh có phí', 'Giải cờ chớp có vé 0đ', 'Giao lưu cờ miễn phí']) {
    await expect(cardBadge(page, name)).toHaveText('Đang mở bán');
  }

  // Đánh dấu trang: tải lại trang thì dấu mất.
  await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));
  const before = saleGets(calls).length;
  notices = [tokenNotice()];
  sale = SUSPENDED();
  await sse.message('org_status_changed');
  await expect(cardBadge(page, 'Giải cờ nhanh có phí')).toHaveText('Tạm ngừng bán', { timeout: 3_000 });
  await expect(cardBadge(page, 'Giải cờ nhanh có phí')).toHaveAttribute('data-tone', 'warning');
  await expect(cardBadge(page, 'Giải cờ chớp có vé 0đ')).toHaveText('Tạm ngừng bán một phần');
  await expect(cardBadge(page, 'Giao lưu cờ miễn phí')).toHaveText('Đang mở bán');
  await expect(banners(page).first()).toContainText(TOKEN_TITLE);
  expect(saleGets(calls).length).toBeGreaterThan(before);

  // Dịch vụ mở lại.
  notices = [];
  sale = ON_SALE();
  await sse.message('org_status_changed');
  await expect(cardBadge(page, 'Giải cờ nhanh có phí')).toHaveText('Đang mở bán', { timeout: 3_000 });
  await expect(cardBadge(page, 'Giải cờ chớp có vé 0đ')).toHaveText('Đang mở bán');
  await expect(banners(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
});

for (const [label, notice, title] of [
  ['hết Token', tokenNotice, TOKEN_TITLE],
  ['Closed Beta bị thu hồi', () => statusNotice('CLOSED_BETA_REVOKED'), REVOKED_TITLE],
  ['chưa liên kết tài khoản nhận tiền', () => statusNotice('PAYOUT_ACCOUNT_NOT_LINKED'), NOT_LINKED_TITLE],
] as const) {
  test(`không có SSE (503): banner "${label}" xuất hiện ở lần polling → thẻ Sự kiện tải lại nhãn "Tạm ngừng bán"`, async ({
    page,
  }) => {
    test.setTimeout(45_000);
    let notices: Notice[] = [];
    let sale = ON_SALE();
    const calls = await openDashboard(page, () => notices, { handlers: saleHandlers(() => THREE_EVENTS, () => sale) });
    await expect(cardBadge(page, 'Giải cờ nhanh có phí')).toHaveText('Đang mở bán');
    await expect
      .poll(() => calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/live`).length)
      .toBeGreaterThanOrEqual(1);
    const before = saleGets(calls).length;
    notices = [notice()];
    sale = SUSPENDED();
    await expect(banners(page).first()).toContainText(title, { timeout: 12_000 });
    await expect(cardBadge(page, 'Giải cờ nhanh có phí')).toHaveText('Tạm ngừng bán', { timeout: 3_000 });
    await expect(cardBadge(page, 'Giải cờ chớp có vé 0đ')).toHaveText('Tạm ngừng bán một phần');
    expect(saleGets(calls).length).toBeGreaterThan(before);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Token dưới ngưỡng cảnh báo (Story 4.5-b)
// ---------------------------------------------------------------------------------------------------------------

const BELOW_TITLE = 'Token khả dụng dưới ngưỡng cảnh báo.';
const BELOW_TEXT = 'Mua thêm Token trước khi Sự kiện có phí bị Tạm ngừng bán.';
const belowNotice = (version: string) =>
  statusNotice('token_below_threshold', {
    dismissible: true,
    audience: ['owner'],
    data: { tingeePortalUrl: PORTAL },
    version,
  });

test('Token dưới ngưỡng (Owner): warning đóng được, "Mua thêm Token" mở portal ở tab mới; đóng thì ẩn tới hết phiên, lần vượt mới hiện lại', async ({
  page,
}) => {
  let version = '2026-11-16T03:04:05.123Z';
  await openDashboard(page, () => [belowNotice(version)]);
  await expect(banners(page)).toHaveCount(1);
  const banner = banners(page).first();
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  await expect(banner).toContainText(BELOW_TITLE);
  await expect(banner).toContainText(BELOW_TEXT);
  const action = banner.getByRole('link', { name: 'Mua thêm Token' });
  await expect(action).toHaveAttribute('href', PORTAL);
  await expect(action).toHaveAttribute('target', '_blank');
  await expect(action).toHaveAttribute('rel', 'noopener noreferrer');

  await closeButtons(page).click();
  await expect(banners(page)).toHaveCount(0);
  // Khóa đóng có id BTC.
  expect(await page.evaluate(() => Object.keys(window.sessionStorage))).toContain(
    `tickee:thong-bao-da-dong:${ORG_ID}:token_below_threshold:${version}`,
  );

  await page.reload();
  await expect(heading(page)).toBeVisible();
  await expect(banners(page)).toHaveCount(0);

  // Về trên ngưỡng rồi xuống lại: mốc mới → hiện lại dù đã đóng.
  version = '2026-11-16T05:06:07.890Z';
  await page.reload();
  await expect(heading(page)).toBeVisible();
  await expect(banners(page)).toHaveCount(1);
  await expect(banners(page).first()).toContainText(BELOW_TITLE);
});

test('Token dưới ngưỡng: đóng ở BTC khác (cùng mã, cùng version) không ẩn banner của BTC này; xếp sau banner chặn bán', async ({
  page,
}) => {
  const version = '2026-11-16T03:04:05.123Z';
  // Khóa đã đóng của BTC khác, và khóa dạng cũ không có id BTC (cùng mã, cùng version): không khóa nào ẩn banner này.
  await page.addInitScript(
    (keys) => {
      for (const key of keys) window.sessionStorage.setItem(key, '1');
    },
    [
      `tickee:thong-bao-da-dong:${OTHER_ORG_ID}:token_below_threshold:${version}`,
      `tickee:thong-bao-da-dong:token_below_threshold:${version}`,
    ],
  );
  await openDashboard(page, () => [statusNotice('PAYMENT_SERVICE_SUSPENDED_TINGEE_DISABLED'), belowNotice(version)]);
  await expect(banners(page)).toHaveCount(2);
  await expect(banners(page).nth(0)).toHaveAttribute('data-tone', 'danger');
  await expect(banners(page).nth(1)).toContainText(BELOW_TITLE);
  await expect(closeButtons(page)).toHaveCount(1);
});

// ---------------------------------------------------------------------------------------------------------------
// Mất quyền ghi Google Sheets (Story 6.6)
// ---------------------------------------------------------------------------------------------------------------

const SHEETS_TITLE = 'Mất quyền ghi Google Sheets';
const SHEETS_KEPT = 'Thay đổi trong lúc mất quyền được giữ lại và ghi lên Sheet khi kết nối lại.';
const SHEETS_EVENT = '019a3b2c-0712-7abc-8def-0123456789ab';
const SHEETS_OTHER_EVENT = '019a3b2c-0713-7abc-8def-0123456789ab';
/** Hai kết nối mất quyền trong cùng transaction (xóa người cấp): cùng `auth_revoked_at`, nên cùng `version`. */
const SHEETS_VERSION = '2026-11-28T03:04:05.123Z';
const sheetsNotice = (data: Record<string, unknown>, version = SHEETS_VERSION) =>
  statusNotice('SHEETS_AUTH_REVOKED', { dismissible: true, scope: 'event', data, version });

test('mất quyền Google Sheets: warning đóng được, mô tả nêu tên Sự kiện, "Kết nối lại" tới tab Cài đặt của Sự kiện đó (kèm cờ)', async ({
  page,
}) => {
  await openDashboard(page, () => [sheetsNotice({ eventId: SHEETS_EVENT, eventName: 'Giải bơi mùa đông' })], {
    role: 'admin',
  });
  await expect(banners(page)).toHaveCount(1);
  const banner = banners(page).first();
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  await expect(banner).toContainText(SHEETS_TITLE);
  await expect(banner).toContainText(`Google Sheet của Sự kiện “Giải bơi mùa đông” đang dừng đồng bộ. ${SHEETS_KEPT}`);
  const action = banner.getByRole('link', { name: 'Kết nối lại' });
  await expect(action).toHaveAttribute('href', `/btc/${ORG_ID}/su-kien/${SHEETS_EVENT}?tab=cai-dat&ket-noi-lai=1`);
  // Link trong app: không mở tab mới.
  await expect(action).not.toHaveAttribute('target', '_blank');
  await expect(closeButtons(page)).toHaveCount(1);
});

test('mất quyền Google Sheets ở hai Sự kiện cùng lúc (cùng version): mỗi banner đóng riêng, khóa đóng có id Sự kiện', async ({
  page,
}) => {
  await openDashboard(page, () => [
    sheetsNotice({ eventId: SHEETS_EVENT, eventName: 'Giải bơi mùa đông' }),
    sheetsNotice({ eventId: SHEETS_OTHER_EVENT, eventName: 'Giải chạy đêm' }),
  ]);
  await expect(banners(page)).toHaveCount(2);
  await expect(banners(page).nth(0)).toContainText('Giải bơi mùa đông');
  await expect(banners(page).nth(1)).toContainText('Giải chạy đêm');

  await banners(page).nth(0).getByRole('button', { name: 'Đóng thông báo' }).click();
  await expect(banners(page)).toHaveCount(1);
  await expect(banners(page).first()).toContainText('Giải chạy đêm');
  await expect(banners(page).first().getByRole('link', { name: 'Kết nối lại' })).toHaveAttribute(
    'href',
    `/btc/${ORG_ID}/su-kien/${SHEETS_OTHER_EVENT}?tab=cai-dat&ket-noi-lai=1`,
  );
  expect(await page.evaluate(() => Object.keys(window.sessionStorage))).toContain(
    `tickee:thong-bao-da-dong:${ORG_ID}:SHEETS_AUTH_REVOKED:${SHEETS_EVENT}:${SHEETS_VERSION}`,
  );

  // Tải lại: banner đã đóng vẫn ẩn, banner kia vẫn hiện.
  await page.reload();
  await expect(heading(page)).toBeVisible();
  await expect(banners(page)).toHaveCount(1);
  await expect(banners(page).first()).toContainText('Giải chạy đêm');
});

test('mất quyền Google Sheets: thiếu id Sự kiện (hay sai dạng) → banner không có hành động; xếp sau banner chặn bán', async ({
  page,
}) => {
  await openDashboard(page, () => [
    statusNotice('CLOSED_BETA_REVOKED'),
    sheetsNotice({ eventId: 'khong-phai-uuid', eventName: 'Giải bơi mùa đông' }),
  ]);
  await expect(banners(page)).toHaveCount(2);
  await expect(banners(page).nth(0)).toHaveAttribute('data-tone', 'danger');
  const banner = banners(page).nth(1);
  await expect(banner).toContainText(SHEETS_TITLE);
  await expect(banner.getByRole('link')).toHaveCount(0);
  await expect(banner.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(1);
});

/** Sự kiện của kết nối mất quyền (tab Cài đặt). */
const sheetsEventDetail = {
  id: SHEETS_EVENT,
  organizationId: ORG_ID,
  slug: 'giai-boi-mua-dong-a1b2',
  name: 'Giải bơi mùa đông',
  status: 'published',
  startsAt: '2099-12-01T07:00:00+07:00',
  endsAt: '2099-12-01T17:00:00+07:00',
  effectiveEndAt: '2099-12-01T17:00:00+07:00',
  endedManuallyAt: null,
  venue: 'Hồ Tây',
  description: null,
  refundPolicy: 'Không hoàn vé.',
  imageKey: null,
  imageUrl: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
};
const SHEETS_AUTH_URL =
  'https://accounts.google.com/o/oauth2/v2/auth?client_id=sheets.apps.googleusercontent.com&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file&state=e2e-banner';

test('mất quyền Google Sheets: bấm "Kết nối lại" trên banner → POST connect, chuyển thẳng tới Google; Back về Cài đặt không gọi lại', async ({
  page,
}) => {
  const eventApi = `/orgs/${ORG_ID}/events/${SHEETS_EVENT}`;
  const visited: string[] = [];
  await page.route('https://accounts.google.com/**', (route) => {
    visited.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<p>Màn đồng ý Google giả</p>' });
  });
  const calls = await openDashboard(page, () => [sheetsNotice({ eventId: SHEETS_EVENT, eventName: 'Giải bơi mùa đông' })], {
    handlers: {
      [`GET ${eventApi}`]: () => ({ status: 200, body: sheetsEventDetail }),
      [`GET ${eventApi}/google-sheets`]: () => ({
        status: 200,
        body: {
          connection: {
            status: 'auth_revoked',
            spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit',
            lastSyncedAt: '2026-11-27T03:04:05.000Z',
            lastErrorCode: 'invalid_grant',
            connectedByName: 'Trần Thu Hà',
            createdAt: '2026-11-27T03:00:00.000Z',
          },
        },
      }),
      [`POST ${eventApi}/google-sheets/connect`]: () => ({ status: 200, body: { authorizationUrl: SHEETS_AUTH_URL } }),
    },
  });
  const connects = () => calls.filter((c) => c.method === 'POST' && c.path === `${eventApi}/google-sheets/connect`);
  const settingsUrl = `${WEB_ORIGIN}/btc/${ORG_ID}/su-kien/${SHEETS_EVENT}?tab=cai-dat`;
  const reconnectButton = page.locator('[data-slot="google-sheets"]').getByRole('button', { name: 'Kết nối lại' });

  // Một lần bấm trên banner (từ trang đích BTC) là sang thẳng trang ủy quyền Google.
  await banners(page).first().getByRole('link', { name: 'Kết nối lại' }).click();
  await page.waitForURL(SHEETS_AUTH_URL);
  expect(visited).toEqual([SHEETS_AUTH_URL]);
  expect(connects()).toHaveLength(1);

  // Back: tab Cài đặt không còn cờ, không gọi connect lần nữa, nút "Kết nối lại" bấm được.
  await page.goBack();
  await expect(page).toHaveURL(settingsUrl);
  await expect(reconnectButton).toBeVisible();
  await expect(reconnectButton).not.toHaveAttribute('aria-busy');
  expect(connects()).toHaveLength(1);
  expect(visited).toEqual([SHEETS_AUTH_URL]);

  // Banner cũng hiện trên chính tab Cài đặt: bấm lần nữa (cờ xuất hiện khi trang đang mở) vẫn sang thẳng Google.
  await banners(page).first().getByRole('link', { name: 'Kết nối lại' }).click();
  await page.waitForURL(SHEETS_AUTH_URL);
  expect(connects()).toHaveLength(2);
  expect(visited).toEqual([SHEETS_AUTH_URL, SHEETS_AUTH_URL]);
});

test('mất quyền Google Sheets khi đang mở tab Cài đặt (trạng thái trên trang còn "Đã kết nối"): bấm "Kết nối lại" trên banner → tải lại trạng thái, một POST connect, sang Google', async ({
  page,
}) => {
  const eventApi = `/orgs/${ORG_ID}/events/${SHEETS_EVENT}`;
  const visited: string[] = [];
  await page.route('https://accounts.google.com/**', (route) => {
    visited.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<p>Màn đồng ý Google giả</p>' });
  });
  const sse = await fakeEventSource(page, { url: ORG_LIVE_URL });
  let notices: Notice[] = [];
  let status: 'active' | 'auth_revoked' = 'active';
  const calls = await openDashboard(page, () => notices, {
    handlers: {
      [`GET ${eventApi}`]: () => ({ status: 200, body: sheetsEventDetail }),
      [`GET ${eventApi}/google-sheets`]: () => ({
        status: 200,
        body: {
          connection: {
            status,
            spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit',
            lastSyncedAt: '2026-11-27T03:04:05.000Z',
            lastErrorCode: status === 'auth_revoked' ? 'invalid_grant' : null,
            connectedByName: 'Trần Thu Hà',
            createdAt: '2026-11-27T03:00:00.000Z',
          },
        },
      }),
      [`POST ${eventApi}/google-sheets/connect`]: () => ({ status: 200, body: { authorizationUrl: SHEETS_AUTH_URL } }),
    },
  });
  const sheetsGets = () => calls.filter((c) => c.method === 'GET' && c.path === `${eventApi}/google-sheets`);
  const connects = () => calls.filter((c) => c.method === 'POST' && c.path === `${eventApi}/google-sheets/connect`);
  const badge = page.locator('[data-slot="google-sheets"] [data-slot="status-badge"]');

  await page.goto(`/btc/${ORG_ID}/su-kien/${SHEETS_EVENT}?tab=cai-dat`);
  await expect(badge).toHaveText('Đã kết nối');
  await expect.poll(sse.count).toBe(1);
  await sse.open();

  // Banner hiện qua tín hiệu cấp BTC; mục Google Sheets tải lại theo tín hiệu, lúc đó server vẫn trả "Đã kết nối".
  notices = [sheetsNotice({ eventId: SHEETS_EVENT, eventName: 'Giải bơi mùa đông' })];
  const beforeSignal = sheetsGets().length;
  await sse.message('org_status_changed');
  await expect(banners(page)).toHaveCount(1);
  await expect.poll(() => sheetsGets().length).toBeGreaterThan(beforeSignal);
  await expect(badge).toHaveText('Đã kết nối');

  // Server chuyển sang mất quyền, trang chưa biết (không tín hiệu mới): bấm banner phải tải lại rồi mới quyết định.
  status = 'auth_revoked';
  const beforeClick = sheetsGets().length;
  await banners(page).first().getByRole('link', { name: 'Kết nối lại' }).click();
  await page.waitForURL(SHEETS_AUTH_URL);
  expect(sheetsGets().length).toBeGreaterThan(beforeClick);
  expect(connects()).toHaveLength(1);
  expect(visited).toEqual([SHEETS_AUTH_URL]);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 7.4-b: BTC hoặc Sự kiện bị Quản trị Tingee khóa
// ---------------------------------------------------------------------------------------------------------------

const ORGANIZATION_LOCKED_TITLE = 'BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn.';
const EVENT_LOCKED_TITLE = 'Sự kiện bị khóa — ngừng nhận Đơn.';
const ORGANIZATION_LOCKED_REASON = 'BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.';
const organizationLocked = () =>
  statusNotice('ORGANIZATION_LOCKED', {
    data: { reason: 'Nhiều báo cáo lừa đảo' },
    version: '2026-11-30T03:00:00.000Z',
  });
const eventLocked = () =>
  statusNotice('EVENT_LOCKED', {
    scope: 'event',
    data: { eventId: PAID_ID, eventName: 'Giải cờ nhanh có phí', reason: 'Lừa đảo rõ ràng.' },
    version: '2026-11-29T03:00:00.000Z',
  });
const eventGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/events`);
const createButton = (page: Page) => page.getByRole('button', { name: 'Tạo Sự kiện' });

/** "Tạo Sự kiện" là nút tắt (không còn link), lý do BTC bị khóa nối bằng `aria-describedby`. */
async function expectCreateLocked(page: Page) {
  await expect(page.getByRole('link', { name: 'Tạo Sự kiện' })).toHaveCount(0);
  await expect(createButton(page)).toBeDisabled();
  const describedBy = await createButton(page).getAttribute('aria-describedby');
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(ORGANIZATION_LOCKED_REASON);
}

test('Bị khóa: banner danger không đóng được cho BTC và cho Sự kiện, nêu lý do và "Liên hệ Tingee." (không link)', async ({
  page,
}) => {
  await openDashboard(page, () => [organizationLocked(), eventLocked()]);
  await expect(banners(page)).toHaveCount(2);
  const [org, event] = [banners(page).nth(0), banners(page).nth(1)];
  await expect(org).toHaveAttribute('data-tone', 'danger');
  await expect(org).toContainText(ORGANIZATION_LOCKED_TITLE);
  await expect(org).toContainText('Lý do: Nhiều báo cáo lừa đảo. Liên hệ Tingee.');
  await expect(event).toHaveAttribute('data-tone', 'danger');
  await expect(event).toContainText(EVENT_LOCKED_TITLE);
  await expect(event).toContainText('Sự kiện “Giải cờ nhanh có phí”. Lý do: Lừa đảo rõ ràng. Liên hệ Tingee.');
  for (const banner of [org, event]) {
    await expect(banner.getByRole('button')).toHaveCount(0);
    await expect(banner.getByRole('link')).toHaveCount(0);
  }
  await expect(closeButtons(page)).toHaveCount(0);
});

test('BTC bị khóa: "Tạo Sự kiện" ở empty state và đầu danh sách tắt kèm lý do', async ({ page }) => {
  let events: unknown[] = [];
  await openDashboard(page, () => [organizationLocked()], {
    handlers: saleHandlers(() => events, () => []),
  });
  await expect(page.getByText('Chưa có Sự kiện nào.')).toBeVisible();
  await expectCreateLocked(page);

  events = THREE_EVENTS;
  await page.reload();
  await expect(page.locator('[data-slot="event-card"]')).toHaveCount(3);
  await expectCreateLocked(page);
});

test('stream cấp BTC: org_status_changed khi BTC bị khóa → danh sách Sự kiện tải lại, "Tạo Sự kiện" tắt; mở khóa thì bật lại, không tải lại trang', async ({
  page,
}) => {
  const sse = await fakeEventSource(page, { url: ORG_LIVE_URL });
  let notices: Notice[] = [];
  const calls = await openDashboard(page, () => notices, { handlers: saleHandlers(() => THREE_EVENTS, ON_SALE) });
  await expect.poll(sse.count).toBe(1);
  await sse.open();
  await expect(page.getByRole('link', { name: 'Tạo Sự kiện' })).toBeVisible();
  await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));

  const before = eventGets(calls).length;
  notices = [organizationLocked()];
  await sse.message('org_status_changed');
  await expect(banners(page).first()).toContainText(ORGANIZATION_LOCKED_TITLE, { timeout: 3_000 });
  await expectCreateLocked(page);
  await expect.poll(() => eventGets(calls).length).toBeGreaterThan(before);

  notices = [];
  await sse.message('org_status_changed');
  await expect(page.getByRole('link', { name: 'Tạo Sự kiện' })).toBeVisible({ timeout: 3_000 });
  await expect(banners(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
});

test('không có SSE (503): notice khóa xuất hiện ở lần polling → danh sách Sự kiện và trạng thái bán tải lại, "Tạo Sự kiện" tắt', async ({
  page,
}) => {
  test.setTimeout(45_000);
  let notices: Notice[] = [];
  const calls = await openDashboard(page, () => notices, { handlers: saleHandlers(() => THREE_EVENTS, ON_SALE) });
  await expect(page.getByRole('link', { name: 'Tạo Sự kiện' })).toBeVisible();
  await expect.poll(() => eventGets(calls).length).toBeGreaterThanOrEqual(1);
  const beforeEvents = eventGets(calls).length;
  const beforeSale = saleGets(calls).length;
  notices = [organizationLocked()];
  await expect(banners(page).first()).toContainText(ORGANIZATION_LOCKED_TITLE, { timeout: 15_000 });
  await expectCreateLocked(page);
  await expect.poll(() => eventGets(calls).length).toBeGreaterThan(beforeEvents);
  await expect.poll(() => saleGets(calls).length).toBeGreaterThan(beforeSale);
});
