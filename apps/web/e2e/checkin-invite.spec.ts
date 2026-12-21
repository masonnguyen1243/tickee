import type { Page } from '@playwright/test';

import { CHECKIN_LIVE_URL, checkinEvent, mockCheckinApi, type TicketTypeProgress } from './checkin-mock';
import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, unauthenticated, type Call, type Handler, type Reply } from './identity-mock';
import { fakeEventSource, setVisibility } from './live-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Tab Check-in của Sự kiện (Story 5.1): thẻ "Màn quét" với "Mở Màn quét" (Story 5.2). Khối "Link mời CTV" đã gỡ ở Story
 * 11.3, thay bằng ô gán Tài khoản Thành viên làm người soát vé: `GET …/checkers/assignable` trả tài khoản chưa có dòng
 * nào ở Sự kiện (chỉ tên hiển thị, tên đăng nhập) và `organizationHasAccounts`; `POST …/checkers` `{username}` → 201
 * `CheckerListItem` (đã có dòng → 409 EVENT_MEMBER_ASSIGNED, không còn → 404 MEMBER_ACCOUNT_NOT_FOUND).
 *
 * Story 5.6: khối "CTV soát vé". `GET …/checkers` trả CTV theo lúc nhận; `POST …/checkers/:id/{revoke,restore}` đổi
 * trạng thái (đã ở trạng thái đích → 204 như thường; CTV lạ → 404 NOT_FOUND; khôi phục khi đã hủy hoặc đã kết thúc → 409
 * EVENT_ACCESS_WINDOW_CLOSED, Story 11.4).
 *
 * Story 5.7: khối `checkin-progress` đầu tab: `GET /checkin/events/:eventId` trả `state.checkin`, tự cập nhật qua SSE
 * `…/live` (giả bằng `EventSource` điều khiển được, hoặc 503 mặc định → polling 10 giây). Ca full-stack (stream thật,
 * quét → tín hiệu, lọc theo Sự kiện) ở test tích hợp api `test/checkin/checkin-live.test.ts`.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải chạy Hà Nội 2026';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const SCAN_PATH = `/events/${EVENT_ID}`;
const checkinTab = `${base}?tab=check-in`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const FAR_END = '2099-11-16T23:59:59+07:00';

type Status = 'draft' | 'published' | 'hidden' | 'cancelled';
type Assignable = { username: string; displayName: string };
type Checker = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  username: string | null;
  displayName: string | null;
  accountStatus: 'active' | 'disabled' | null;
  acceptedAt: string;
  status: 'active' | 'revoked';
  revokedAt: string | null;
};
type State = {
  status: Status;
  /** Đã bấm "Kết thúc": cũng là `effectiveEndAt`. */
  endedManuallyAt: string | null;
  /** Tài khoản Thành viên của BTC chưa có dòng nào ở Sự kiện (Story 11.3). */
  assignable: Assignable[];
  /** BTC có ít nhất một Tài khoản Thành viên chưa xóa. */
  organizationHasAccounts: boolean;
  /** Tài khoản đã có dòng ở Sự kiện (gán ở nơi khác) mà trang chưa biết: `POST …/checkers` → 409. */
  takenElsewhere?: string[];
  /** `POST …/checkers` trả 500. */
  failAssign?: boolean;
  /** CTV của Sự kiện, theo lúc nhận (Story 5.6). */
  checkers: Checker[];
  /** `GET …/checkers` trả 500. */
  failList?: boolean;
  /** Thu hồi / khôi phục trả 500. */
  failAction?: boolean;
  /** `CheckinEvent` của khối `checkin-progress` (Story 5.7). */
  checkin: ReturnType<typeof progressBody>;
  /** Số lần `GET /checkin/events/:id` kế tiếp trả 500 (đếm lùi). */
  failCheckin: number;
  /** Phiên hết hạn ở lần tải số liệu check-in kế tiếp: lần đó và mọi `GET /identity/me` sau đó trả 401. */
  expireOnCheckin?: boolean;
  signedOut?: boolean;
};

const ticketTypeId = (n: number) => `019a3b2c-0e00-7abc-8def-${String(n).padStart(12, '0')}`;
/** Số check-in của Hạng vé thứ `n`. */
const tier = (n: number, name: string, checkedInCount: number, validTicketCount: number): TicketTypeProgress => ({
  ticketTypeId: ticketTypeId(n),
  name,
  checkedInCount,
  validTicketCount,
});
/** `CheckinEvent` như api: tổng là tổng các Hạng vé. */
function progressBody(ticketTypes: TicketTypeProgress[]) {
  const sum = (key: 'checkedInCount' | 'validTicketCount') => ticketTypes.reduce((total, t) => total + t[key], 0);
  return {
    eventId: EVENT_ID,
    eventName: EVENT_NAME,
    checkedInCount: sum('checkedInCount'),
    validTicketCount: sum('validTicketCount'),
    ticketTypes,
  };
}

const eventOf = (state: State) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: 'giai-chay-ha-noi-2026-c4d5',
  name: EVENT_NAME,
  status: state.status,
  startsAt: '2020-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt: state.endedManuallyAt ?? FAR_END,
  endedManuallyAt: state.endedManuallyAt,
  venue: 'Hồ Gươm',
  description: null,
  refundPolicy: 'Hoàn 100% trước 7 ngày.',
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
});

const checkerId = (n: number) => `019a3b2c-0c00-7abc-8def-${String(n).padStart(12, '0')}`;
const checkersPath = `${eventPath}/checkers`;
/** Số liệu check-in của tab (Story 5.7): đường REST dùng chung với Màn quét. */
const checkinApi = `/checkin/events/${EVENT_ID}`;
const actionPath = (id: string, action: 'revoke' | 'restore') => `${checkersPath}/${id}/${action}`;

/** CTV có tên, đang hoạt động. */
const BINH: Checker = {
  id: checkerId(1),
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0901234567',
  username: null,
  displayName: null,
  accountStatus: null,
  acceptedAt: '2026-11-22T10:04:00+07:00',
  status: 'active',
  revokedAt: null,
};
/** CTV đăng nhập OTP (không tên), đã bị thu hồi. */
const CUONG: Checker = {
  id: checkerId(2),
  name: null,
  email: 'cuong.le@vidu.vn',
  phone: null,
  username: null,
  displayName: null,
  accountStatus: null,
  acceptedAt: '2026-11-22T11:30:00+07:00',
  status: 'revoked',
  revokedAt: '2026-11-23T08:00:00+07:00',
};
/** Tài khoản không còn. */
const GHOST: Checker = {
  id: checkerId(3),
  name: null,
  email: null,
  phone: null,
  username: null,
  displayName: null,
  accountStatus: null,
  acceptedAt: '2026-11-23T09:15:00+07:00',
  status: 'active',
  revokedAt: null,
};

/** Luật thu hồi / khôi phục trên `state.checkers`, như server với người gọi là Owner (người xem của spec này). */
function checkerAction(state: State, id: string, action: 'revoke' | 'restore'): Reply {
  if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
  const checker = state.checkers.find((c) => c.id === id);
  if (!checker) return apiError(404, 'NOT_FOUND');
  if (action === 'restore' && (state.status === 'cancelled' || state.endedManuallyAt)) {
    return apiError(409, 'EVENT_ACCESS_WINDOW_CLOSED');
  }
  if (action === 'revoke' && checker.status === 'active') {
    checker.status = 'revoked';
    checker.revokedAt = '2026-11-24T09:00:00+07:00';
  }
  if (action === 'restore' && checker.status === 'revoked') {
    checker.status = 'active';
    checker.revokedAt = null;
  }
  return { status: 204 };
}

async function openApi(page: Page, initial: Partial<State> = {}): Promise<{ calls: Call[]; state: State }> {
  const state: State = {
    status: 'published',
    endedManuallyAt: null,
    assignable: [],
    organizationHasAccounts: false,
    checkin: progressBody([]),
    failCheckin: 0,
    ...initial,
    // Bản sao: API giả đổi trạng thái CTV tại chỗ, không được chạm hằng dùng chung giữa các test.
    checkers: (initial.checkers ?? []).map((checker) => ({ ...checker })),
  };
  // Mỗi CTV có lúc mở trang (kể cả CTV đã bị xóa khỏi danh sách giữa chừng) có route thu hồi / khôi phục.
  const actionHandlers: Record<string, Handler> = {};
  for (const { id } of state.checkers) {
    for (const action of ['revoke', 'restore'] as const) {
      actionHandlers[`POST ${actionPath(id, action)}`] = () => checkerAction(state, id, action);
    }
  }
  await mockIdentityApi(page, { 'GET /identity/me': () => (state.signedOut ? unauthenticated() : me(CONSENTED)) });
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state) }),
    [`GET ${checkersPath}/assignable`]: () => ({
      status: 200,
      body: { accounts: state.assignable, organizationHasAccounts: state.organizationHasAccounts },
    }),
    [`POST ${checkersPath}`]: (request) => {
      if (state.failAssign) return apiError(500, 'INTERNAL_ERROR');
      // Như api (Story 11.4): bộ Soát vé chỉ gán được khi Sự kiện chưa kết thúc, chưa hủy.
      if (state.status === 'cancelled' || state.endedManuallyAt) return apiError(409, 'EVENT_ACCESS_WINDOW_CLOSED');
      const { username } = request.postDataJSON() as { username: string };
      if (state.takenElsewhere?.includes(username)) {
        state.assignable = state.assignable.filter((a) => a.username !== username);
        return apiError(409, 'EVENT_MEMBER_ASSIGNED');
      }
      const target = state.assignable.find((a) => a.username === username);
      if (!target) return apiError(404, 'MEMBER_ACCOUNT_NOT_FOUND');
      state.assignable = state.assignable.filter((a) => a.username !== username);
      const checker: Checker = {
        id: checkerId(100 + state.checkers.length),
        name: null,
        email: null,
        phone: null,
        username: target.username,
        displayName: target.displayName,
        accountStatus: 'active',
        acceptedAt: '2026-11-24T09:00:00+07:00',
        status: 'active',
        revokedAt: null,
      };
      state.checkers.push(checker);
      return { status: 201, body: checker };
    },
    [`GET ${checkersPath}`]: () =>
      state.failList
        ? apiError(500, 'INTERNAL_ERROR')
        : {
            status: 200,
            body: {
              // Như api (Story 11.4): quyền Soát vé hết ở mốc kết thúc (hoặc lúc hủy).
              checkers: state.checkers.map((c) => ({
                ...c,
                accessEndsAt: state.endedManuallyAt ?? FAR_END,
                expired: state.status === 'cancelled' || state.endedManuallyAt !== null,
              })),
            },
          },
    [`GET ${checkinApi}`]: () => {
      if (state.expireOnCheckin || state.signedOut) {
        state.signedOut = true;
        return unauthenticated();
      }
      if (state.failCheckin > 0) {
        state.failCheckin -= 1;
        return apiError(500, 'INTERNAL_ERROR');
      }
      return { status: 200, body: state.checkin };
    },
    ...actionHandlers,
  };
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, state };
}

const scanCard = (page: Page) => page.locator('[data-slot="scan-screen-card"]');
const scanLink = (page: Page) => scanCard(page).getByRole('link', { name: 'Mở Màn quét' });

// ---------------------------------------------------------------------------------------------------------------
// Gán người soát vé (Story 11.3)
// ---------------------------------------------------------------------------------------------------------------

const assignForm = (page: Page) => page.locator('[data-slot="checker-assign"]');
const assignEmpty = (page: Page) => page.locator('[data-slot="checker-assign-empty"]');
const checkerPicker = (page: Page) => assignForm(page).getByRole('combobox', { name: 'Tài khoản soát vé', exact: true });
const assignCheckerButton = (page: Page) => assignForm(page).getByRole('button', { name: /^Gán soát vé( Đang xử lý)?$/ });
const assignPosts = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path === checkersPath);
const AN: Assignable = { username: 'clbcovua.an', displayName: 'An Nguyễn' };
const DUNG: Assignable = { username: 'clbcovua.dung', displayName: 'Dũng Phạm' };

test('BTC chưa có Tài khoản Thành viên, người xem là Owner: link "Tạo Tài khoản Thành viên" tới trang Thành viên; không có ô chọn', async ({
  page,
}) => {
  await openApi(page, { organizationHasAccounts: false });
  await page.goto(checkinTab);
  const link = assignEmpty(page).getByRole('link', { name: 'Tạo Tài khoản Thành viên' });
  await expect(link).toHaveAttribute('href', `/btc/${ORG_ID}/thanh-vien`);
  await expect(assignForm(page)).toHaveCount(0);
  await expect(page.getByText('Nhờ BTC tạo tài khoản.')).toHaveCount(0);
});

test('mọi tài khoản đã có trong Sự kiện: "Mọi tài khoản của BTC đã có trong Sự kiện này."', async ({ page }) => {
  await openApi(page, { organizationHasAccounts: true, assignable: [] });
  await page.goto(checkinTab);
  await expect(assignEmpty(page)).toHaveText('Mọi tài khoản của BTC đã có trong Sự kiện này.');
  await expect(assignForm(page)).toHaveCount(0);
});

test('"Gán soát vé": ô chọn chỉ hiện tên hiển thị và tên đăng nhập; POST {username}, toast, hàng mới "Gán lúc …" với tên đăng nhập; gán hết → câu "Mọi tài khoản…"', async ({
  page,
}) => {
  const { calls } = await openApi(page, { organizationHasAccounts: true, assignable: [AN, DUNG] });
  await page.goto(checkinTab);
  // Chưa chọn: báo tại ô, không gọi api.
  await assignCheckerButton(page).click();
  await expect(assignForm(page).getByText('Chọn một tài khoản.')).toBeVisible();
  await expect(checkerPicker(page)).toBeFocused();
  expect(assignPosts(calls)).toHaveLength(0);

  await checkerPicker(page).click();
  const options = page.getByRole('option');
  await expect(options).toHaveText(['An Nguyễnclbcovua.an', 'Dũng Phạmclbcovua.dung']);
  await options.filter({ hasText: 'An Nguyễn' }).click();
  await expect(assignForm(page).getByText('Chọn một tài khoản.')).toHaveCount(0);
  await assignCheckerButton(page).click();
  await expect(page.getByText('Đã gán An Nguyễn soát vé cho Sự kiện.')).toBeVisible();
  expect(assignPosts(calls).map((c) => c.body)).toEqual([{ username: 'clbcovua.an' }]);
  const row = rowOf(page, 'An Nguyễn');
  await expect(row.locator('[data-slot="checker-username"]')).toHaveText('clbcovua.an');
  await expect(row.locator('[data-slot="checker-accepted"]')).toHaveText('Gán lúc 09:00 24/11/2026');
  await expect(row.locator('[data-slot="status-badge"]')).toHaveText('Đang hoạt động');

  // Bằng bàn phím: Enter mở, gõ tìm, Enter chọn. Chờ popover lần chọn trước đóng hẳn: từ 12.2, click "Gán soát vé" ở
  // 375px cuộn trang (scroll-padding của tab bar), và WebKit có lúc chưa gỡ popover cũ khi Enter mở lại ô chọn.
  await expect(page.locator('[data-slot="combobox-content"]')).toHaveCount(0);
  await checkerPicker(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('dung');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(checkerPicker(page)).toHaveText(/Dũng Phạm · clbcovua\.dung/);
  await assignCheckerButton(page).click();
  await expect(page.getByText('Đã gán Dũng Phạm soát vé cho Sự kiện.')).toBeVisible();
  await expect(assignEmpty(page)).toHaveText('Mọi tài khoản của BTC đã có trong Sự kiện này.');
  await expect(checkerRows(page)).toHaveCount(2);
});

test('tài khoản vừa được gán ở nơi khác (409 EVENT_MEMBER_ASSIGNED) → toast, tải lại ô chọn; lỗi 500 → banner lỗi, bấm lại được', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { organizationHasAccounts: true, assignable: [AN, DUNG], takenElsewhere: [AN.username] });
  await page.goto(checkinTab);
  await checkerPicker(page).click();
  await page.getByRole('option', { name: /An Nguyễn/ }).click();
  await assignCheckerButton(page).click();
  await expect(page.getByText('Tài khoản này không còn gán được. Đã tải lại danh sách.')).toBeVisible();
  await checkerPicker(page).click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.getByRole('option', { name: /Dũng Phạm/ }).click();

  state.failAssign = true;
  await assignCheckerButton(page).click();
  const banner = assignForm(page).locator('[data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa gán được');
  state.failAssign = false;
  await assignCheckerButton(page).click();
  await expect(page.getByText('Đã gán Dũng Phạm soát vé cho Sự kiện.')).toBeVisible();
  expect(assignPosts(calls)).toHaveLength(3);
});

for (const [label, change] of [
  ['vừa bị hủy', { status: 'cancelled' }],
  ['vừa kết thúc', { endedManuallyAt: '2026-11-20T08:30:00+07:00' }],
] as const) {
  test(`gán khi Sự kiện ${label} ở server (409 EVENT_ACCESS_WINDOW_CLOSED): toast, tải lại Sự kiện, ô gán ẩn`, async ({
    page,
  }) => {
    const { calls, state } = await openApi(page, { organizationHasAccounts: true, assignable: [AN] });
    await page.goto(checkinTab);
    await checkerPicker(page).click();
    await page.getByRole('option', { name: /An Nguyễn/ }).click();
    const eventLoads = calls.filter((c) => c.method === 'GET' && c.path === eventPath).length;
    Object.assign(state, change);
    await assignCheckerButton(page).click();
    await expect(page.getByText('Sự kiện đã quá thời hạn cấp quyền này. Đã tải lại.')).toBeVisible();
    await expect
      .poll(() => calls.filter((c) => c.method === 'GET' && c.path === eventPath).length)
      .toBeGreaterThan(eventLoads);
    // Story 11.4: Sự kiện đã kết thúc (hoặc đã hủy) → ô chọn và "Gán soát vé" ẩn.
    await expect(page.getByText('Sự kiện đã kết thúc — không gán thêm người soát vé.')).toBeVisible();
    await expect(assignCheckerButton(page)).toHaveCount(0);
    expect(assignPosts(calls)).toHaveLength(1);
  });
}

test('Story 11.4: Sự kiện đã kết thúc → ô chọn và "Gán soát vé" ẩn, thay bằng câu giải thích (không gọi api gán được)', async ({
  page,
}) => {
  const { calls } = await openApi(page, {
    endedManuallyAt: '2026-11-20T08:30:00+07:00',
    organizationHasAccounts: true,
    assignable: [AN],
  });
  await page.goto(checkinTab);
  await expect(page.getByText('Sự kiện đã kết thúc — không gán thêm người soát vé.')).toBeVisible();
  await expect(checkerPicker(page)).toHaveCount(0);
  await expect(assignCheckerButton(page)).toHaveCount(0);
  expect(calls.filter((c) => c.path === `${checkersPath}/assignable`)).toEqual([]);
});

test('ô chọn tìm không phân biệt dấu: gõ "lan" thấy "Lân Trần", gõ "dung" thấy theo tên đăng nhập', async ({ page }) => {
  const LAN_ACCOUNT: Assignable = { username: 'clbcovua.tran', displayName: 'Lân Trần' };
  await openApi(page, { organizationHasAccounts: true, assignable: [AN, DUNG, LAN_ACCOUNT] });
  await page.goto(checkinTab);
  await checkerPicker(page).click();
  const search = page.locator('[data-slot="command-input"]');
  await search.fill('lan');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option')).toContainText('Lân Trần');
  await search.fill('DUNG');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option')).toContainText('Dũng Phạm');
});

test('320px: ô chọn đang mở với tên dài không làm cuộn ngang; "Gán soát vé" nằm trọn trong màn', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const long: Assignable = {
    username: 'clbcovua.nguyenthiphuongthaohoangleminhchau2026',
    displayName: 'Nguyễn Thị Phương Thảo Hoàng Lê Minh Châu Ban Tổ Chức',
  };
  await openApi(page, { organizationHasAccounts: true, assignable: [long] });
  await page.goto(checkinTab);
  const box = (await assignCheckerButton(page).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.height).toBeGreaterThanOrEqual(24);
  await checkerPicker(page).click();
  await expect(page.getByRole('option')).toBeVisible();
  const option = (await page.getByRole('option').boundingBox())!;
  expect(option.x + option.width).toBeLessThanOrEqual(320);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
});

test('khối checkin-progress đầu tab, rồi thẻ "Màn quét", khối "CTV soát vé" sau cùng (không còn khối link mời); "Mở Màn quét" mở Màn quét của Sự kiện (Owner không cần lời mời)', async ({
  page,
}) => {
  await openApi(page);
  const calls = await mockCheckinApi(page, { [`GET /checkin/events/${EVENT_ID}`]: () => checkinEvent(EVENT_ID, EVENT_NAME) });
  await page.goto(checkinTab);
  await expect(scanCard(page).getByRole('heading', { name: 'Màn quét' })).toBeVisible();
  const order = await page
    .locator('[data-slot="checkin-tab"] > section')
    .evaluateAll((sections) => sections.map((s) => s.getAttribute('data-slot')));
  expect(order).toEqual(['checkin-progress', 'scan-screen-card', 'checker-list']);
  await expect(page.getByText('Link mời CTV')).toHaveCount(0);
  await expect(scanLink(page)).toHaveAttribute('href', SCAN_PATH);

  await scanLink(page).click();
  await page.waitForURL((url) => url.pathname === SCAN_PATH);
  await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
  // Màn quét (Story 5.3) mở bằng màn "Bật camera".
  await expect(page.getByRole('button', { name: 'Bật camera' })).toBeVisible();
  expect(calls.filter((c) => c.path === `/checkin/events/${EVENT_ID}`).length).toBeGreaterThan(0);
});

const ANY_STATE: [string, Partial<State>][] = [
  ['nháp', { status: 'draft' }],
  ['đang ẩn', { status: 'hidden' }],
  ['đã kết thúc', { endedManuallyAt: '2026-11-20T08:30:00+07:00' }],
  ['đã hủy', { status: 'cancelled' }],
];
for (const [label, initial] of ANY_STATE) {
  test(`Sự kiện ${label}: vẫn có "Mở Màn quét" tới Màn quét của Sự kiện`, async ({ page }) => {
    await openApi(page, initial);
    await page.goto(checkinTab);
    await expect(scanLink(page)).toHaveAttribute('href', SCAN_PATH);
  });
}

test('320px: thẻ "Màn quét" không làm cuộn ngang, "Mở Màn quét" có vùng chạm ≥ 24px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await openApi(page);
  await page.goto(checkinTab);
  await expect(scanLink(page)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  const box = await scanLink(page).boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(24);
  expect(box?.height).toBeGreaterThanOrEqual(24);
});

// ---------------------------------------------------------------------------------------------------------------
// Khối "CTV soát vé" (Story 5.6)
// ---------------------------------------------------------------------------------------------------------------

const checkerList = (page: Page) => page.locator('[data-slot="checker-list"]');
const checkerRows = (page: Page) => checkerList(page).locator('[data-slot="checker-row"]');
const rowOf = (page: Page, name: string) => checkerRows(page).filter({ hasText: name });
const actionsTo = (calls: Call[], id: string, action: 'revoke' | 'restore') =>
  calls.filter((c) => c.method === 'POST' && c.path === actionPath(id, action));

const REVOKE_TITLE = 'Thu hồi quyền soát vé của Trần Thị Bình?';
const REVOKE_CONSEQUENCES =
  'Trần Thị Bình không quét hay tra tay được nữa, có hiệu lực từ lượt quét kế tiếp. Bạn có thể khôi phục sau.';
const RESTORE_TITLE = 'Khôi phục quyền soát vé cho cuong.le@vidu.vn?';
const RESTORE_CONSEQUENCES = 'cuong.le@vidu.vn quét và tra tay lại được cho Sự kiện này tới khi Sự kiện kết thúc.';

test('danh sách CTV: theo lúc gán; tên hiển thị + tên đăng nhập, "Gán lúc" giờ Việt Nam, trạng thái, "Thu hồi"/"Khôi phục"; tài khoản không còn → "Tài khoản đã xóa"', async ({
  page,
}) => {
  const member = (n: number, username: string, displayName: string, at: string, status: Checker['status']): Checker => ({
    id: checkerId(n),
    name: null,
    email: null,
    phone: null,
    username,
    displayName,
    accountStatus: 'active',
    acceptedAt: at,
    status,
    revokedAt: status === 'revoked' ? '2026-11-23T08:00:00+07:00' : null,
  });
  const an = member(7, 'clbcovua.an', 'An Nguyễn', '2026-11-22T10:04:00+07:00', 'active');
  const dung = member(8, 'clbcovua.dung', 'Dũng Phạm', '2026-11-22T11:30:00+07:00', 'revoked');
  await openApi(page, { checkers: [an, dung, GHOST] });
  await page.goto(checkinTab);
  await expect(checkerList(page).getByRole('heading', { name: 'CTV soát vé' })).toBeVisible();
  await expect(checkerRows(page)).toHaveCount(3);
  await expect(checkerRows(page).locator('[data-slot="checker-name"]')).toHaveText([
    'An Nguyễn',
    'Dũng Phạm',
    'Tài khoản đã xóa',
  ]);

  const first = checkerRows(page).nth(0);
  await expect(first.locator('[data-slot="checker-username"]')).toHaveText('clbcovua.an');
  await expect(first.locator('[data-slot="checker-contact"]')).toHaveCount(0);
  await expect(first.locator('[data-slot="checker-accepted"]')).toHaveText('Gán lúc 10:04 22/11/2026');
  await expect(first.locator('[data-slot="status-badge"]')).toHaveText('Đang hoạt động');
  await expect(first.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'success');
  await expect(first.getByRole('button', { name: 'Thu hồi' })).toHaveClass(/bg-destructive/);

  const second = checkerRows(page).nth(1);
  await expect(second.locator('[data-slot="checker-username"]')).toHaveText('clbcovua.dung');
  await expect(second.locator('[data-slot="checker-accepted"]')).toHaveText('Gán lúc 11:30 22/11/2026');
  await expect(second.locator('[data-slot="status-badge"]')).toHaveText('Đã thu hồi');
  await expect(second.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
  await expect(second.getByRole('button', { name: 'Khôi phục' })).toBeEnabled();
  await expect(second.getByRole('button', { name: 'Khôi phục' })).toHaveClass(/bg-card/);

  const ghost = checkerRows(page).nth(2);
  await expect(ghost.locator('[data-slot="checker-contact"]')).toHaveCount(0);
  await expect(ghost.locator('[data-slot="checker-accepted"]')).toHaveText('Gán lúc 09:15 23/11/2026');
  await expect(ghost.getByRole('button', { name: 'Thu hồi' })).toBeEnabled();
});

test('Tài khoản Thành viên đang khóa: hàng active hiện "Tài khoản đã khóa" (neutral), tên đăng nhập; "Thu hồi" vẫn bấm được', async ({
  page,
}) => {
  const locked: Checker = {
    ...BINH,
    id: checkerId(6),
    name: null,
    email: null,
    phone: null,
    username: 'clbcovua.an',
    displayName: 'An Nguyễn',
    accountStatus: 'disabled',
  };
  await openApi(page, { checkers: [locked] });
  await page.goto(checkinTab);
  const row = rowOf(page, 'An Nguyễn');
  await expect(row.locator('[data-slot="checker-username"]')).toHaveText('clbcovua.an');
  await expect(row.locator('[data-slot="status-badge"]')).toHaveText('Tài khoản đã khóa');
  await expect(row.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
  await expect(row.getByRole('button', { name: 'Thu hồi An Nguyễn' })).toBeEnabled();
});

test('CTV không có email: tên ở dòng chính, số điện thoại ở dòng phụ; không tên thì số điện thoại là dòng chính', async ({
  page,
}) => {
  const dung: Checker = { ...BINH, id: checkerId(4), name: 'Phạm Dũng', email: null, phone: '0912345678' };
  const bare: Checker = { ...BINH, id: checkerId(5), name: null, email: null, phone: '0987654321' };
  await openApi(page, { checkers: [dung, bare] });
  await page.goto(checkinTab);
  await expect(checkerRows(page).locator('[data-slot="checker-name"]')).toHaveText(['Phạm Dũng', '0987654321']);
  await expect(checkerRows(page).nth(0).locator('[data-slot="checker-contact"]')).toHaveText('0912345678');
  await expect(checkerRows(page).nth(1).locator('[data-slot="checker-contact"]')).toHaveCount(0);
  await expect(checkerRows(page).nth(0).getByRole('button', { name: 'Thu hồi Phạm Dũng' })).toBeVisible();
});

test('chưa có CTV: "Chưa có người soát vé nào."', async ({ page }) => {
  await openApi(page);
  await page.goto(checkinTab);
  await expect(checkerList(page).locator('[data-slot="checker-list-empty"]')).toHaveText('Chưa có người soát vé nào.');
  await expect(checkerRows(page)).toHaveCount(0);
});

test('lỗi tải danh sách: dải lỗi kèm "Thử lại" → danh sách', async ({ page }) => {
  const { state } = await openApi(page, { checkers: [BINH], failList: true });
  await page.goto(checkinTab);
  const banner = checkerList(page).locator('[data-slot="status-banner"]');
  // Lỗi 5xx được thử lại 2 lần trước khi báo.
  await expect(banner).toContainText('Chưa tải được danh sách CTV', { timeout: 15_000 });
  state.failList = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(checkerRows(page)).toHaveCount(1);
  await expect(banner).toHaveCount(0);
});

test('"Thu hồi": Dialog nêu hậu quả, nút destructive; "Hủy" không gọi api; xác nhận → toast, hàng giữ chỗ thành "Đã thu hồi" + "Khôi phục"', async ({
  page,
}) => {
  const { calls } = await openApi(page, { checkers: [BINH, CUONG] });
  await page.goto(checkinTab);
  await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: REVOKE_TITLE })).toBeVisible();
  await expect(dialog.getByText(REVOKE_CONSEQUENCES, { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Thu hồi', exact: true })).toHaveClass(/bg-destructive/);
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog).toHaveCount(0);
  expect(actionsTo(calls, BINH.id, 'revoke')).toEqual([]);

  await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Đã thu hồi quyền soát vé của Trần Thị Bình.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(actionsTo(calls, BINH.id, 'revoke')).toHaveLength(1);
  await expect(checkerRows(page).nth(0).locator('[data-slot="status-badge"]')).toHaveText('Đã thu hồi');
  await expect(checkerRows(page).nth(0).getByRole('button', { name: 'Khôi phục' })).toBeVisible();
  await expect(checkerRows(page).locator('[data-slot="checker-name"]')).toHaveText(['Trần Thị Bình', 'cuong.le@vidu.vn']);
});

test('"Khôi phục": Dialog xác nhận thường (primary); xác nhận → toast, hàng "Đang hoạt động" + "Thu hồi"', async ({
  page,
}) => {
  const { calls } = await openApi(page, { checkers: [BINH, CUONG] });
  await page.goto(checkinTab);
  await rowOf(page, 'cuong.le@vidu.vn').getByRole('button', { name: 'Khôi phục' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: RESTORE_TITLE })).toBeVisible();
  await expect(dialog.getByText(RESTORE_CONSEQUENCES, { exact: true })).toBeVisible();
  const confirm = dialog.getByRole('button', { name: 'Khôi phục', exact: true });
  await expect(confirm).toHaveClass(/bg-primary/);
  await confirm.click();
  await expect(page.getByText('Đã khôi phục quyền soát vé cho cuong.le@vidu.vn.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(actionsTo(calls, CUONG.id, 'restore')).toHaveLength(1);
  const row = checkerRows(page).nth(1);
  await expect(row.locator('[data-slot="status-badge"]')).toHaveText('Đang hoạt động');
  await expect(row.getByRole('button', { name: 'Thu hồi' })).toBeVisible();
});

test('Story 11.5: không còn nhãn "Đã rời"; mọi dòng đã thu hồi hiện "Đã thu hồi"', async ({ page }) => {
  await openApi(page, { checkers: [BINH, CUONG] });
  await page.goto(checkinTab);
  await expect(rowOf(page, 'cuong.le@vidu.vn').locator('[data-slot="status-badge"]')).toHaveText('Đã thu hồi');
  await expect(page.getByText('Đã rời', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/tự rời/)).toHaveCount(0);
});

test('Sự kiện đã kết thúc: "Khôi phục" tắt kèm lý do "Sự kiện đã kết thúc" (không gọi api); "Thu hồi" vẫn bấm được', async ({
  page,
}) => {
  const { calls } = await openApi(page, { endedManuallyAt: '2026-11-20T08:30:00+07:00', checkers: [BINH, CUONG] });
  await page.goto(checkinTab);
  const restore = rowOf(page, 'cuong.le@vidu.vn').getByRole('button', { name: 'Khôi phục' });
  await expect(restore).toBeDisabled();
  await expect(rowOf(page, 'cuong.le@vidu.vn').getByText('Sự kiện đã kết thúc', { exact: true })).toBeVisible();
  await expect(restore).toHaveAccessibleDescription('Sự kiện đã kết thúc');
  expect(actionsTo(calls, CUONG.id, 'restore')).toEqual([]);
  // Story 11.4: dòng còn hoạt động nhưng quyền Soát vé đã hết → badge neutral "Hết quyền".
  await expect(rowOf(page, 'Trần Thị Bình').locator('[data-slot="status-badge"]')).toHaveText('Hết quyền');

  await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Đã thu hồi quyền soát vé của Trần Thị Bình.')).toBeVisible();
  // Vừa thu hồi khi đã kết thúc: "Khôi phục" của hàng này cũng tắt.
  await expect(rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Khôi phục' })).toBeDisabled();
});

test('Sự kiện vừa kết thúc ở server (409 EVENT_ACCESS_WINDOW_CLOSED khi khôi phục): đóng Dialog, toast, tải lại Sự kiện → "Khôi phục" tắt kèm lý do', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { checkers: [CUONG] });
  await page.goto(checkinTab);
  const restore = rowOf(page, 'cuong.le@vidu.vn').getByRole('button', { name: 'Khôi phục' });
  await expect(restore).toBeEnabled();
  state.endedManuallyAt = '2026-11-20T08:30:00+07:00';
  await restore.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText('Sự kiện đã quá thời hạn cấp quyền này. Đã tải lại.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(restore).toBeDisabled();
  await expect(restore).toHaveAccessibleDescription('Sự kiện đã kết thúc');
  expect(actionsTo(calls, CUONG.id, 'restore')).toHaveLength(1);
});

test('Sự kiện đã hủy (Story 7.1): "Khôi phục" tắt kèm lý do "Sự kiện đã hủy" (cả khi đã quá giờ kết thúc, không gọi api); "Thu hồi" vẫn bấm được', async ({
  page,
}) => {
  const { calls } = await openApi(page, {
    status: 'cancelled',
    endedManuallyAt: '2026-11-20T08:30:00+07:00',
    checkers: [BINH, CUONG],
  });
  await page.goto(checkinTab);
  const restore = rowOf(page, 'cuong.le@vidu.vn').getByRole('button', { name: 'Khôi phục' });
  await expect(restore).toBeDisabled();
  await expect(rowOf(page, 'cuong.le@vidu.vn').getByText('Sự kiện đã hủy', { exact: true })).toBeVisible();
  await expect(restore).toHaveAccessibleDescription('Sự kiện đã hủy');
  expect(actionsTo(calls, CUONG.id, 'restore')).toEqual([]);

  await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Đã thu hồi quyền soát vé của Trần Thị Bình.')).toBeVisible();
  await expect(rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Khôi phục' })).toBeDisabled();
  await expect(rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Khôi phục' })).toHaveAccessibleDescription(
    'Sự kiện đã hủy',
  );
});

test('Sự kiện vừa bị hủy ở server (409 EVENT_ACCESS_WINDOW_CLOSED khi khôi phục): đóng Dialog, toast, tải lại Sự kiện → "Khôi phục" tắt kèm lý do', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { checkers: [CUONG] });
  await page.goto(checkinTab);
  const restore = rowOf(page, 'cuong.le@vidu.vn').getByRole('button', { name: 'Khôi phục' });
  await expect(restore).toBeEnabled();
  state.status = 'cancelled';
  await restore.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText('Sự kiện đã quá thời hạn cấp quyền này. Đã tải lại.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(restore).toBeDisabled();
  await expect(restore).toHaveAccessibleDescription('Sự kiện đã hủy');
  expect(actionsTo(calls, CUONG.id, 'restore')).toHaveLength(1);
});

test('CTV không còn ở server (404 khi thu hồi): đóng Dialog, toast, tải lại danh sách', async ({ page }) => {
  const { state } = await openApi(page, { checkers: [BINH, CUONG] });
  await page.goto(checkinTab);
  await expect(checkerRows(page)).toHaveCount(2);
  state.checkers = [CUONG];
  await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('CTV này không còn trong Sự kiện. Đã tải lại danh sách.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(checkerRows(page)).toHaveCount(1);
  await expect(checkerRows(page).locator('[data-slot="checker-name"]')).toHaveText(['cuong.le@vidu.vn']);
});

test('thu hồi lỗi 500: Dialog giữ mở kèm banner lỗi; xác nhận lại thì xong', async ({ page }) => {
  const { calls, state } = await openApi(page, { checkers: [BINH], failAction: true });
  await page.goto(checkinTab);
  await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  const banner = dialog.locator('[data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa thu hồi được');
  await expect(banner).toContainText('Lỗi giả lập');
  await expect(dialog.getByRole('heading', { name: REVOKE_TITLE })).toBeVisible();

  state.failAction = false;
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Đã thu hồi quyền soát vé của Trần Thị Bình.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(actionsTo(calls, BINH.id, 'revoke')).toHaveLength(2);
});

test('320px: hàng CTV email dài không làm cuộn ngang, nút "Thu hồi" nằm trọn trong màn và có vùng chạm ≥ 24px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const long: Checker = {
    ...BINH,
    name: 'Nguyễn Thị Phương Thảo Hoàng Lê Minh Châu',
    email: 'nguyen.thi.phuong.thao.hoang.le.minh.chau.2026@congty-to-chuc-su-kien-rat-dai.vn',
  };
  await openApi(page, { checkers: [long, CUONG] });
  await page.goto(checkinTab);
  const row = checkerRows(page).first();
  await expect(row.locator('[data-slot="checker-contact"]')).toHaveText(long.email!);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  const button = row.getByRole('button', { name: 'Thu hồi' });
  const box = (await button.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.width).toBeGreaterThanOrEqual(24);
  expect(box.height).toBeGreaterThanOrEqual(24);
});

// ---------------------------------------------------------------------------------------------------------------
// Khối `checkin-progress` (Story 5.7)
// ---------------------------------------------------------------------------------------------------------------

const progress = (page: Page) => page.locator('[data-slot="checkin-progress"]');
const progressValue = (page: Page) => progress(page).locator('[data-slot="stat-card-value"]');
const progressCaption = (page: Page) => progress(page).locator('[data-slot="checkin-progress-caption"]');
const totalBar = (page: Page) => progress(page).locator('[data-slot="stat-card"]').getByRole('progressbar');
const progressRows = (page: Page) => progress(page).locator('[data-slot="checkin-progress-row"]');
const checkinGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === checkinApi);
const checkinLiveGets = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === `${checkinApi}/live`);
/** Bề rộng phần đầy so với cả thanh (0–1). */
const fillRatio = (bar: ReturnType<Page['locator']>) =>
  bar.evaluate((el) => {
    const fill = el.querySelector('[data-slot="progress-bar-fill"]')!;
    return fill.getBoundingClientRect().width / el.getBoundingClientRect().width;
  });
const colorsOf = (bar: ReturnType<Page['locator']>) =>
  bar.evaluate((el) => ({
    track: getComputedStyle(el).backgroundColor,
    fill: getComputedStyle(el.querySelector('[data-slot="progress-bar-fill"]')!).backgroundColor,
  }));

/** Ba Hạng vé theo thứ tự api; "Vé mời" chưa có Vé hợp lệ nào. */
const TIERS = [tier(1, 'Vé thường', 30, 50), tier(2, 'Vé VIP', 11, 16), tier(3, 'Vé mời', 0, 0)];
/** "Bây giờ" của các ca cần nhãn giờ cố định: 25/11/2026 10:04 giờ Việt Nam. */
const NOW = new Date('2026-11-25T10:04:00+07:00');
const STALE_LABEL = /^Cập nhật lúc 10:04:\d{2}$/;

test('checkin-progress: stat-card "Check-in" k/N + thanh (rãnh sunken, phần đầy mực) + "Cập nhật liên tục"; mỗi Hạng vé một hàng theo thứ tự api trên card sáng (thanh text, dark: brand); Hạng vé chưa có Vé → 0/0, thanh rỗng; ARIA đọc được tên và k trên N', async ({
  page,
}) => {
  await openApi(page, { checkin: progressBody(TIERS) });
  await page.goto(checkinTab);
  await expect(progress(page).locator('[data-slot="stat-card-label"]')).toHaveText('Check-in');
  await expect(progressValue(page)).toHaveText('41/66');
  await expect(progressCaption(page)).toHaveText('Cập nhật liên tục');
  await expect(totalBar(page)).toHaveAttribute('aria-valuemin', '0');
  await expect(totalBar(page)).toHaveAttribute('aria-valuemax', '66');
  await expect(totalBar(page)).toHaveAttribute('aria-valuenow', '41');
  await expect(totalBar(page)).toHaveAccessibleName('Tổng đã check-in');
  await expect(totalBar(page)).toHaveAttribute('aria-valuetext', '41 trên 66 Vé đã check-in');
  expect(await fillRatio(totalBar(page))).toBeCloseTo(41 / 66, 1);
  expect(await colorsOf(totalBar(page))).toEqual({ track: 'rgb(234, 234, 226)', fill: 'rgb(17, 18, 9)' });

  await expect(progressRows(page).locator('[data-slot="checkin-progress-name"]')).toHaveText(['Vé thường', 'Vé VIP', 'Vé mời']);
  await expect(progressRows(page).locator('[data-slot="checkin-progress-count"]')).toHaveText(['30/50', '11/16', '0/0']);
  const vip = progress(page).getByRole('progressbar', { name: 'Vé VIP' });
  await expect(vip).toHaveAttribute('aria-valuemin', '0');
  await expect(vip).toHaveAttribute('aria-valuemax', '16');
  await expect(vip).toHaveAttribute('aria-valuenow', '11');
  await expect(vip).toHaveAttribute('aria-valuetext', '11 trên 16 Vé đã check-in');
  expect(await fillRatio(vip)).toBeCloseTo(11 / 16, 1);
  // Light: nền surface-sunken, phần đầy text.
  expect(await colorsOf(vip)).toEqual({ track: 'rgb(234, 234, 226)', fill: 'rgb(17, 18, 9)' });
  // Hạng vé chưa có Vé hợp lệ: "0/0", thanh rỗng (không chia cho 0).
  const empty = progress(page).getByRole('progressbar', { name: 'Vé mời' });
  await expect(empty).toHaveAttribute('aria-valuemax', '0');
  await expect(empty).toHaveAttribute('aria-valuenow', '0');
  expect(await fillRatio(empty)).toBe(0);
  // Số ở tab không đọc liên tục: không aria-live trên số.
  await expect(progressValue(page)).not.toHaveAttribute('aria-live');

  // Dark: phần đầy của thanh Hạng vé là brand.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(progressValue(page)).toHaveText('41/66');
  expect((await colorsOf(progress(page).getByRole('progressbar', { name: 'Vé VIP' }))).fill).toBe('rgb(210, 255, 63)');
});

test('checkin-progress: Sự kiện chưa có Vé nào → "0/0", thanh rỗng', async ({ page }) => {
  await openApi(page, { checkin: progressBody([tier(1, 'Vé thường', 0, 0)]) });
  await page.goto(checkinTab);
  await expect(progressValue(page)).toHaveText('0/0');
  await expect(totalBar(page)).toHaveAttribute('aria-valuemax', '0');
  expect(await fillRatio(totalBar(page))).toBe(0);
  await expect(progressRows(page).locator('[data-slot="checkin-progress-count"]')).toHaveText(['0/0']);
});

test('checkin-progress tự cập nhật: tín hiệu SSE → tải lại, tổng và hàng của đúng Hạng vé tăng, không tải lại trang', async ({
  page,
}) => {
  const sse = await fakeEventSource(page, { url: CHECKIN_LIVE_URL });
  const { state, calls } = await openApi(page, { checkin: progressBody(TIERS) });
  await page.goto(checkinTab);
  await expect(progressValue(page)).toHaveText('41/66');
  await expect.poll(sse.count).toBe(1);
  const info = await sse.info();
  expect(info.withCredentials).toBe(true);
  expect(info.url).toMatch(new RegExp(`/v1/checkin/events/${EVENT_ID}/live$`));

  const beforeOpen = checkinGets(calls).length;
  await sse.open();
  await expect.poll(() => checkinGets(calls).length).toBe(beforeOpen + 1);

  // CTV quét một Vé VIP ở cổng.
  state.checkin = progressBody([TIERS[0]!, tier(2, 'Vé VIP', 12, 16), TIERS[2]!]);
  await sse.message('event_checkins_changed');
  await expect(progressValue(page)).toHaveText('42/66', { timeout: 2_500 });
  await expect(progressRows(page).locator('[data-slot="checkin-progress-count"]')).toHaveText(['30/50', '12/16', '0/0']);
  await expect(progress(page).getByRole('progressbar', { name: 'Vé VIP' })).toHaveAttribute('aria-valuenow', '12');
  await expect(totalBar(page)).toHaveAttribute('aria-valuenow', '42');
  await expect(progressCaption(page)).toHaveText('Cập nhật liên tục');
  expect(await sse.count()).toBe(1);
});

test('checkin-progress không có SSE (503) → polling 10 giây; tab hiện lại → tải ngay', async ({ page }) => {
  test.setTimeout(45_000);
  const { state, calls } = await openApi(page, { checkin: progressBody(TIERS) });
  await page.goto(checkinTab);
  await expect(progressValue(page)).toHaveText('41/66');
  await expect.poll(() => checkinLiveGets(calls).length).toBeGreaterThanOrEqual(1);
  const start = checkinGets(calls).length;
  const startedAt = Date.now();

  state.checkin = progressBody([tier(1, 'Vé thường', 31, 50), TIERS[1]!, TIERS[2]!]);
  await page.waitForTimeout(7_000);
  expect(checkinGets(calls).length).toBe(start);
  await expect(progressValue(page)).toHaveText('42/66', { timeout: 8_000 });
  expect(checkinGets(calls).length).toBe(start + 1);
  expect(Date.now() - startedAt).toBeLessThan(13_000);

  // Tab hiện lại: tải ngay, không chờ nhịp polling kế tiếp.
  state.checkin = progressBody([tier(1, 'Vé thường', 32, 50), TIERS[1]!, TIERS[2]!]);
  const beforeVisible = checkinGets(calls).length;
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await expect(progressValue(page)).toHaveText('43/66', { timeout: 2_000 });
  expect(checkinGets(calls).length).toBe(beforeVisible + 1);
});

test('checkin-progress: lần tải lại lỗi mà vẫn còn số cũ → giữ số + "Cập nhật lúc HH:MM:SS" (giờ Việt Nam); tải lại được → "Cập nhật liên tục"', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  const sse = await fakeEventSource(page, { url: CHECKIN_LIVE_URL });
  const { state } = await openApi(page, { checkin: progressBody(TIERS) });
  await page.goto(checkinTab);
  await expect(progressValue(page)).toHaveText('41/66');
  await expect.poll(sse.count).toBe(1);
  await sse.open();

  // Mọi lần tải lại kế tiếp trả 500 (kể cả 2 lần thử lại).
  state.failCheckin = 10;
  state.checkin = progressBody([TIERS[0]!, tier(2, 'Vé VIP', 12, 16), TIERS[2]!]);
  await sse.message('event_checkins_changed');
  await expect(progressCaption(page)).toHaveText(STALE_LABEL, { timeout: 10_000 });
  await expect(progressValue(page)).toHaveText('41/66');
  await expect(progressRows(page)).toHaveCount(3);
  await expect(progress(page).locator('[data-slot="checkin-progress-error"]')).toHaveCount(0);

  state.failCheckin = 0;
  await sse.message('event_checkins_changed');
  await expect(progressValue(page)).toHaveText('42/66', { timeout: 5_000 });
  await expect(progressCaption(page)).toHaveText('Cập nhật liên tục');
});

test('checkin-progress mất mạng: giữ số + "Cập nhật lúc HH:MM:SS"; có mạng lại → tải lại, "Cập nhật liên tục"', async ({
  page,
}) => {
  await page.clock.install({ time: NOW });
  const { state, calls } = await openApi(page, { checkin: progressBody(TIERS) });
  await page.goto(checkinTab);
  await expect(progressValue(page)).toHaveText('41/66');
  await expect(progressCaption(page)).toHaveText('Cập nhật liên tục');

  await page.context().setOffline(true);
  await expect(progressCaption(page)).toHaveText(STALE_LABEL);
  await expect(progressValue(page)).toHaveText('41/66');
  const beforeOnline = checkinGets(calls).length;

  state.checkin = progressBody([tier(1, 'Vé thường', 31, 50), TIERS[1]!, TIERS[2]!]);
  await page.context().setOffline(false);
  await expect(progressValue(page)).toHaveText('42/66', { timeout: 5_000 });
  await expect(progressCaption(page)).toHaveText('Cập nhật liên tục');
  expect(checkinGets(calls).length).toBeGreaterThan(beforeOnline);
});

test('checkin-progress tải lần đầu: skeleton; lỗi → StatusBanner "Chưa tải được số liệu check-in" kèm "Thử lại" → số liệu', async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // Lỗi 5xx được thử lại 2 lần trước khi báo; lần đầu giữ lại để thấy skeleton.
  const { state } = await openApi(page, { checkin: progressBody(TIERS), failCheckin: 3 });
  await page.route(
    (url) => url.pathname.endsWith(checkinApi),
    async (route) => {
      await held;
      await route.fallback();
    },
  );
  await page.goto(checkinTab);
  await expect(progress(page).locator('[data-slot="checkin-progress-skeleton"]')).toBeVisible();
  release();
  const error = progress(page).locator('[data-slot="checkin-progress-error"]');
  await expect(error).toContainText('Chưa tải được số liệu check-in', { timeout: 15_000 });
  await expect(progress(page).locator('[data-slot="stat-card"]')).toHaveCount(0);
  expect(state.failCheckin).toBe(0);

  await error.getByRole('button', { name: 'Thử lại' }).click();
  await expect(progressValue(page)).toHaveText('41/66');
  await expect(error).toHaveCount(0);
});

test('checkin-progress 401 → sang đăng nhập, quay lại đúng trang này', async ({ page }) => {
  await openApi(page, { expireOnCheckin: true });
  await page.goto(checkinTab);
  await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);
});

test('320px: tên Hạng vé dài xuống dòng, không cuộn ngang, "k/N" nằm trọn trong màn', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const long = 'Vé VIP hạng kim cương có chỗ ngồi hàng đầu, quà lưu niệm và gặp gỡ vận động viên sau giải';
  await openApi(page, { checkin: progressBody([tier(1, long, 1234, 5678), TIERS[2]!]) });
  await page.goto(checkinTab);
  const row = progressRows(page).first();
  await expect(row.locator('[data-slot="checkin-progress-name"]')).toHaveText(long);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  const count = (await row.locator('[data-slot="checkin-progress-count"]').boundingBox())!;
  const name = (await row.locator('[data-slot="checkin-progress-name"]').boundingBox())!;
  expect(count.x + count.width).toBeLessThanOrEqual(320);
  // Tên xuống nhiều dòng, "k/N" một dòng bên phải tên.
  expect(name.height).toBeGreaterThan(count.height * 1.5);
  expect(count.x).toBeGreaterThanOrEqual(name.x + name.width);
  await expect(row.locator('[data-slot="checkin-progress-count"]')).toHaveText('1234/5678');
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: các thẻ tab Check-in ("Màn quét", "CTV soát vé") theo "Mực & Chanh" (mục hoãn của 12.11): thẻ nền surface, bo `rounded.xl`
// (24px), hairline. Giá trị đọc từ trình duyệt.
// ---------------------------------------------------------------------------------------------------------------

const CARD_1212 = {
  light: { surface: 'rgb(255, 255, 255)', border: 'rgb(220, 221, 210)' },
  dark: { surface: 'rgb(21, 23, 15)', border: 'rgb(43, 46, 34)' },
} as const;
/** Thẻ của tab Sự kiện: nền surface, bo 24, hairline `border`. */
async function expectCard1212(card: ReturnType<Page['locator']>, scheme: keyof typeof CARD_1212) {
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS('background-color', CARD_1212[scheme].surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS(
    'box-shadow',
    new RegExp(`${CARD_1212[scheme].border.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`),
  );
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('tab Check-in: thẻ "Màn quét" và "CTV soát vé" surface bo 24 hairline; câu dẫn body-sm', async ({ page }) => {
      await openApi(page);
      await page.goto(checkinTab);
      await expectCard1212(scanCard(page), scheme);
      await expect(scanCard(page).locator('p').first()).toHaveCSS('font-size', '14px');
      await expectCard1212(checkerList(page), scheme);
      await expect(checkerList(page).locator('p').first()).toHaveCSS('font-size', '14px');
    });
  });
}

// Story 12.14-c: `Dialog` thu hồi lời mời mở và đóng 200ms (nội dung và lớp phủ), giảm chuyển động thì không animation.
// Khung chờ của `checkin-progress` cùng hình với khối đã tải: ô đầu cao bằng `stat-card` thật (154: luôn có dòng chú
// thích), bo 24, cách khối Hạng vé `stack` 10 như bố cục thật.
type Motion1214c = { name: string; duration: string };

/**
 * Ghi tên và thời lượng animation của nội dung và lớp phủ `Dialog` lúc nội dung chuyển `data-state` sang `closed`, hoặc
 * "gỡ" nếu phần tử đã rời DOM ngay lúc đó.
 */
async function watchDialogClose(page: Page): Promise<void> {
  await page.locator('[data-slot="dialog-content"]').evaluate((content) => {
    const overlay = document.querySelector('[data-slot="dialog-overlay"]')!;
    const record: (Motion1214c | 'gỡ')[] = [];
    new MutationObserver(() => {
      if (content.getAttribute('data-state') !== 'closed' || record.length > 0) return;
      for (const el of [content, overlay]) {
        // Không animation ra thì Radix gỡ phần tử ngay trong lần commit đóng.
        if (!el.isConnected) {
          record.push('gỡ');
          continue;
        }
        const style = getComputedStyle(el);
        record.push({ name: style.animationName, duration: style.animationDuration });
      }
    }).observe(content, { attributes: true, attributeFilter: ['data-state'] });
    Object.assign(window, { __dialogClose: record });
  });
}

const dialogClose = (page: Page) =>
  page.evaluate(() => (window as unknown as { __dialogClose: (Motion1214c | 'gỡ')[] }).__dialogClose);

/** Hộp (làm tròn) và bo góc trên trái của phần tử. */
const shape1214c = (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      height: Math.round(r.height),
      radius: getComputedStyle(el).borderTopLeftRadius,
    };
  });

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Dialog "Thu hồi": mở và đóng 200ms (nội dung, lớp phủ); reduce: không animation, đóng là gỡ ngay', async ({ page }) => {
      await openApi(page, { checkers: [BINH, CUONG] });
      await page.goto(checkinTab);
      const content = page.locator('[data-slot="dialog-content"]');
      const overlay = page.locator('[data-slot="dialog-overlay"]');

      for (const reduce of [false, true]) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduce ? 'reduce' : 'no-preference' });
        await rowOf(page, 'Trần Thị Bình').getByRole('button', { name: 'Thu hồi' }).click();
        await expect(page.getByRole('dialog').getByRole('heading', { name: REVOKE_TITLE })).toBeVisible();
        const open = reduce ? { name: 'none', duration: '0s' } : { name: 'enter', duration: '0.2s' };
        for (const el of [content, overlay]) {
          await expect(el).toHaveCSS('animation-name', open.name);
          await expect(el).toHaveCSS('animation-duration', open.duration);
        }
        await watchDialogClose(page);
        await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        const close = reduce ? 'gỡ' : { name: 'exit', duration: '0.2s' };
        expect(await dialogClose(page), reduce ? 'reduce' : 'thường').toEqual([close, close]);
      }
    });

    test('khung chờ checkin-progress: ô đầu cao bằng stat-card thật (154), bo 24, cách khối Hạng vé 10 như khi đã tải', async ({
      page,
    }) => {
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await openApi(page, { checkin: progressBody(TIERS) });
      await page.route(
        (url) => url.pathname.endsWith(checkinApi),
        async (route) => {
          await held;
          await route.fallback();
        },
      );
      await page.goto(checkinTab);
      const skeleton = progress(page).locator('[data-slot="checkin-progress-skeleton"]');
      await expect(skeleton).toBeVisible();
      const cells = skeleton.locator('[data-slot="skeleton"]');
      await expect(cells).toHaveCount(2);
      const [first, second] = [await shape1214c(cells.nth(0)), await shape1214c(cells.nth(1))];
      release();

      const card = progress(page).locator('[data-slot="stat-card"]');
      await expect(progressValue(page)).toHaveText('41/66');
      const real = await shape1214c(card);
      const types = await shape1214c(progress(page).locator('[data-slot="checkin-progress-types"]'));
      expect(real.height).toBe(154);
      expect(first).toMatchObject({ height: real.height, radius: '24px' });
      expect(real.radius).toBe('24px');
      expect(second.radius).toBe(types.radius);
      expect(second.top - first.bottom).toBe(10);
      expect(types.top - real.bottom).toBe(10);
      // Cùng chỗ: ô đầu đứng đúng chỗ thẻ thật.
      expect(first.top).toBe(real.top);
    });
  });
}
