import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import {
  apiError,
  me,
  memberMe,
  mockIdentityApi,
  signInThroughForm,
  type Call,
  type Handler,
  type Reply,
} from './identity-mock';
import {
  emptyOverview,
  eventMembership,
  memberships,
  mockOrganizerApi,
  organization,
  ORG_ID,
  OTHER_ORG_ID,
  statusNotice,
} from './organizer-mock';

/*
 * Story 10.4: dashboard cho người được mời vào Sự kiện (Thành viên Sự kiện), với API giả chặn quyền như api thật: mỗi
 * route đòi đúng quyền của nó, thiếu thì `403 FORBIDDEN_ROLE`, Sự kiện không được giao thì `403 NOT_A_MEMBER`, bị thu hồi
 * thì `403 EVENT_ACCESS_REVOKED`. Ba hồ sơ: chỉ `scanner`; `orders.view` + `review_queue.handle`; `manager`. Web phải ẩn
 * mục thiếu quyền và không gọi API của mục đó: ca "đi hết các tab" đòi không có response lỗi nào.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const OTHER_ORG_NAME = 'Giải Chạy Bộ Sáng';
const EVENT_ID = '019a3b2c-0a01-7abc-8def-0123456789ab';
const SECOND_EVENT_ID = '019a3b2c-0a02-7abc-8def-0123456789ab';
/** Sự kiện có thật của cùng BTC mà tài khoản không được giao. */
const UNASSIGNED_EVENT_ID = '019a3b2c-0a03-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải cờ nhanh';
const DESKTOP = { width: 1280, height: 800 };

const SCANNER = ['checkin.scan', 'checkin.lookup'];
const VIEWER = ['orders.view', 'review_queue.handle'];
const MANAGER = [
  'event.edit',
  'event.lifecycle',
  'orders.view',
  'review_queue.handle',
  'checkers.manage',
  'checkin.scan',
  'checkin.lookup',
];
/** Quyền mở được dashboard của một Sự kiện (mọi quyền trừ Soát vé), như `DASHBOARD_EVENT_PERMISSIONS`. */
const DASHBOARD = ['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage'];

const NO_PERMISSION = 'Bạn chưa được cấp quyền cho mục này.';
const OWNER_ONLY = 'Chỉ Owner xem được mục này.';
const EVENT_NOT_FOUND = 'Không tìm thấy Sự kiện này.';

type Status = 'draft' | 'published' | 'hidden' | 'cancelled';
type Assigned = ReturnType<typeof eventMembership>;

const eventDetail = (membership: Assigned) => ({
  id: membership.eventId,
  organizationId: membership.organizationId,
  slug: 'giai-co-nhanh-c4d5',
  name: membership.eventName,
  status: membership.status as Status,
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  // Story 11.4: Sự kiện đã kết thúc → giờ kết thúc thực tế là `accessEndsAt` của membership (như bấm "Kết thúc").
  effectiveEndAt: membership.ended ? membership.accessEndsAt : '2099-11-16T23:59:59+07:00',
  endedManuallyAt: membership.ended ? membership.accessEndsAt : null,
  venue: 'Nhà văn hóa Quận 3',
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

/** Trạng thái của API giả: BTC là Owner, Sự kiện được giao, Sự kiện đã bị thu hồi. Đổi giữa chừng để giả lập mất quyền. */
type World = {
  owned: { organizationId: string; name: string }[];
  events: Assigned[];
  revoked: Set<string>;
  /** Story 11.4: Sự kiện mà quyền đã hết theo thời gian: route cần quyền không còn → `403 EVENT_ACCESS_EXPIRED`. */
  expired: Set<string>;
  openReviews: number;
  /** Handler riêng của ca cho route đã qua kiểm quyền (dữ liệu khác mặc định, hoặc lệnh ghi). */
  extra: Record<string, Handler>;
  /** Số lần `GET /me/memberships` kế tiếp trả danh sách rỗng (memberships cũ hơn api). */
  staleMemberships: number;
  /** `GET /orgs/:id/notices` (api đã lọc theo quyền của người gọi, Story 10.5-b); mặc định không có thông báo. */
  notices: unknown[];
};

const world = (events: Assigned[], owned: World['owned'] = []): World => ({
  owned,
  events,
  revoked: new Set(),
  expired: new Set(),
  openReviews: 0,
  extra: {},
  staleMemberships: 0,
  notices: [],
});

const forbidden = (): Reply => apiError(403, 'FORBIDDEN_ROLE');
const notAMember = (): Reply => apiError(403, 'NOT_A_MEMBER');
const accessRevoked = (): Reply => apiError(403, 'EVENT_ACCESS_REVOKED');
const accessExpired = (): Reply => apiError(403, 'EVENT_ACCESS_EXPIRED', { permission: 'orders.view' });

/** Quyền một route của Sự kiện đòi (`rest` là phần sau `/events/:eventId`), như `@RequirePermission` của api. */
function eventRouteNeeds(method: string, rest: string): readonly string[] | 'owner' {
  if (rest === '') return method === 'GET' ? DASHBOARD : ['event.edit'];
  if (rest === '/ticket-types') return method === 'GET' ? DASHBOARD : ['event.edit'];
  if (/^\/(overview|orders|refunds)(\/|$)/.test(rest) && method === 'GET') return ['orders.view'];
  // Google Sheets chỉ Owner (`sheets.manage`, Story 11.1).
  if (/^\/google-sheets(\/|$)/.test(rest)) return 'owner';
  if (/^\/(form|ticket-types|order-limit|buyer-count)(\/|$)/.test(rest)) return ['event.edit'];
  if (/^\/(publish-readiness|pending-payment-count)$/.test(rest)) return ['event.edit', 'event.lifecycle'];
  if (/^\/(publish|hide|unhide|end|cancel|cancel-preview)$/.test(rest)) return ['event.lifecycle'];
  if (/^\/checkers(\/|$)/.test(rest)) return ['checkers.manage'];
  return 'owner';
}

/** Quyền một route cấp BTC đòi (`rest` là phần sau `/orgs/:orgId/`): thành viên qua khi có quyền ở ít nhất một Sự kiện. */
function organizationRouteNeeds(rest: string): readonly string[] | 'owner' {
  if (/^(notices|live|events|event-sale-status)$/.test(rest)) return DASHBOARD;
  if (/^review-items(\/|$)/.test(rest)) return ['review_queue.handle'];
  return 'owner';
}

const holds = (held: readonly string[], needs: readonly string[] | 'owner'): boolean =>
  needs !== 'owner' && needs.some((permission) => held.includes(permission));

/**
 * Handler của API giả cho `key` (`"GET /orgs/…"`): trả lỗi quyền như guard của api; route được phép thì trả `undefined`
 * để `mockOrganizerApi` dùng handler mặc định (dữ liệu rỗng), trừ memberships, chi tiết Sự kiện và số mục Cần xử lý.
 */
function handlerOf(state: World, key: string): Handler | undefined {
  if (key === 'GET /me/memberships') {
    return () => {
      if (state.staleMemberships > 0) {
        state.staleMemberships -= 1;
        return memberships();
      }
      return memberships(state.owned.map((o) => ({ ...o, role: 'owner' })), state.events);
    };
  }
  const [method, path] = key.split(' ') as [string, string];
  const owns = (orgId: string) => state.owned.some((o) => o.organizationId === orgId);
  const assigned = (eventId: string) => state.events.find((event) => event.eventId === eventId);

  const eventRoute = /^\/orgs\/([^/]+)\/events\/([^/]+)(\/.*)?$/.exec(path);
  if (eventRoute) {
    const [, orgId, eventId, rest = ''] = eventRoute as unknown as [string, string, string, string | undefined];
    if (owns(orgId)) return undefined;
    if (state.revoked.has(eventId)) return accessRevoked;
    const membership = assigned(eventId);
    if (!membership && state.expired.has(eventId)) return accessExpired;
    if (!membership || membership.organizationId !== orgId) return notAMember;
    if (!holds(membership.permissions, eventRouteNeeds(method, rest))) {
      return state.expired.has(eventId) ? accessExpired : forbidden;
    }
    if (state.extra[key]) return state.extra[key];
    if (method === 'GET' && rest === '') return () => ({ status: 200, body: eventDetail(membership) });
    return undefined;
  }

  const checkinRoute = /^\/checkin\/events\/([^/]+)(\/live)?$/.exec(path);
  if (checkinRoute) {
    const eventId = checkinRoute[1]!;
    if (state.revoked.has(eventId)) return accessRevoked;
    const membership = assigned(eventId);
    if (!membership) return notAMember;
    if (!holds(membership.permissions, ['checkin.scan'])) return forbidden;
    // Quyền Soát vé của người không phải Owner hết khi Sự kiện bị hủy (AD-14).
    return membership.status === 'cancelled' ? () => apiError(403, 'CHECKIN_EVENT_CANCELLED') : undefined;
  }

  const organizationRoot = /^\/orgs\/([^/]+)$/.exec(path);
  const organizationRoute = /^\/orgs\/([^/]+)\/(.+)$/.exec(path);
  const orgId = organizationRoot?.[1] ?? organizationRoute?.[1];
  if (!orgId) return undefined;
  if (owns(orgId)) {
    const owned = state.owned.find((o) => o.organizationId === orgId)!;
    return organizationRoot ? () => organization({ id: orgId, name: owned.name }) : undefined;
  }
  const held = state.events.filter((event) => event.organizationId === orgId).flatMap((event) => event.permissions);
  if (held.length === 0) return notAMember;
  const needs = organizationRoot ? 'owner' : organizationRouteNeeds(organizationRoute![2]!);
  if (!holds(held, needs)) return forbidden;
  if (state.extra[key]) return state.extra[key];
  if (organizationRoute![2] === 'notices') return () => ({ status: 200, body: state.notices });
  if (organizationRoute![2] === 'review-items/summary') {
    return () => ({ status: 200, body: { openCount: state.openReviews } });
  }
  return undefined;
}

/** Response lỗi của API (`/v1/…`) mà trang nhận; SSE giả trả 503 (không realtime) không tính. */
function trackFailures(page: Page): string[] {
  const failures: string[] = [];
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (!pathname.includes('/v1/') || response.status() < 400) return;
    if (response.status() === 503 && pathname.endsWith('/live')) return;
    failures.push(`${response.status()} ${response.request().method()} ${pathname.replace(/^.*\/v1/, '')}`);
  });
  return failures;
}

/**
 * Tài khoản đang xem (Story 11.1): không là Owner BTC nào và mọi Sự kiện được giao thuộc một BTC → Tài khoản Thành viên của
 * BTC đó (chỉ Tài khoản Thành viên có quyền qua `event_members`); còn lại (Owner, hoặc Sự kiện ở nhiều BTC — chỉ còn tới
 * Story 11.5) → Tài khoản Tickee.
 */
function meOf(state: World): Reply {
  const organizations = new Set(state.events.map((event) => event.organizationId));
  if (state.owned.length > 0 || organizations.size > 1) return me(CONSENTED);
  return memberMe({ organizationId: [...organizations][0] ?? ORG_ID });
}

/** Đã đăng nhập, API giả theo `state`. Trả lời gọi API BTC và danh sách response lỗi. */
async function openApi(page: Page, state: World): Promise<{ calls: Call[]; failures: string[] }> {
  await mockIdentityApi(page, {
    'GET /identity/me': () => meOf(state),
    'POST /identity/sign-in': () => ({ status: 200, body: { consentRequired: false } }),
  });
  const handlers = new Proxy({} as Record<string, Handler>, {
    get: (_target, key) => (typeof key === 'string' ? handlerOf(state, key) : undefined),
  });
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, failures: trackFailures(page) };
}

const eventUrl = (tab?: string, eventId = EVENT_ID, orgId = ORG_ID) =>
  `/btc/${orgId}/su-kien/${eventId}${tab ? `?tab=${tab}` : ''}`;
const tabNames = (page: Page) => page.getByRole('tablist', { name: 'Mục của Sự kiện' }).getByRole('tab').allTextContents();
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const tabBarLinks = (page: Page) => page.locator('[data-slot="bottom-tab-bar"]').getByRole('link');
const main = (page: Page) => page.getByRole('main');
const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
const callsTo = (calls: Call[], pattern: RegExp) => calls.filter((call) => pattern.test(`${call.method} ${call.path}`));

// ---------------------------------------------------------------------------------------------------------------
// Hồ sơ 1: chỉ `scanner`
// ---------------------------------------------------------------------------------------------------------------

test.describe('chỉ Soát vé (bộ scanner)', () => {
  const state = () => world([eventMembership(EVENT_ID, SCANNER, { eventName: EVENT_NAME })]);

  test('trang đích /btc vào thẳng Màn quét của Sự kiện duy nhất', async ({ page }) => {
    await openApi(page, state());
    await page.goto('/btc');
    await page.waitForURL(`**/events/${EVENT_ID}`);
  });

  test('/btc/{orgId}: chỉ "Sự kiện" và "Quét vé", danh sách Sự kiện được giao dẫn tới Màn quét; không gọi API dashboard nào', async ({
    page,
  }) => {
    const { calls, failures } = await openApi(page, state());
    await page.goto(`/btc/${ORG_ID}`);
    await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
    await expect(tabBarLinks(page)).toHaveText(['Sự kiện', 'Quét vé']);
    const card = page.locator('[data-slot="assigned-event-card"]');
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute('href', `/events/${EVENT_ID}`);
    await expect(card).toContainText(EVENT_NAME);
    await expect(card).toContainText('Đang mở bán');
    await expect(card).toContainText('Soát vé');
    await expect(page.getByRole('link', { name: /Tạo Sự kiện/ })).toHaveCount(0);
    // Người chỉ Soát vé không gọi được route đọc chung của dashboard: khung không gọi gì ngoài memberships.
    expect(callsTo(calls, /\/orgs\//)).toEqual([]);
    expect(failures).toEqual([]);
    await noOverflow(page);
  });

  test('tab "Quét vé" (/btc/{orgId}/quet-ve): Sự kiện duy nhất quét được đọc từ memberships, vào thẳng Màn quét', async ({
    page,
  }) => {
    const { calls, failures } = await openApi(page, state());
    await page.goto(`/btc/${ORG_ID}/quet-ve`);
    await page.waitForURL(`**/events/${EVENT_ID}`);
    expect(callsTo(calls, /\/orgs\//)).toEqual([]);
    expect(failures).toEqual([]);
  });

  test('URL Sự kiện và URL tab bất kỳ: "chưa được cấp quyền" kèm "Mở Màn quét", không tải Sự kiện', async ({ page }) => {
    const { calls, failures } = await openApi(page, state());
    for (const url of [eventUrl(), eventUrl('don'), eventUrl('cai-dat')]) {
      await page.goto(url);
      await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
      await expect(main(page).getByText('Liên hệ BTC của Sự kiện.')).toBeVisible();
      await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
      await expect(page.locator('[data-slot="event-forbidden-back"]')).toHaveAttribute('href', `/events/${EVENT_ID}`);
      await expect(page.getByRole('tablist')).toHaveCount(0);
    }
    expect(callsTo(calls, /\/orgs\//)).toEqual([]);
    expect(failures).toEqual([]);
  });

  test('URL mục cấp BTC: mục chỉ Owner → "Chỉ Owner xem được mục này."; "Cần xử lý" → chưa được cấp quyền; không gọi API của mục', async ({
    page,
  }) => {
    const { calls, failures } = await openApi(page, state());
    for (const section of ['thanh-vien', 'tong-quan', 'don-hang', 'tai-khoan-nhan-tien', 'cai-dat', 'su-kien/tao']) {
      await page.goto(`/btc/${ORG_ID}/${section}`);
      await expect(main(page).getByText(OWNER_ONLY), section).toBeVisible();
    }
    await page.goto(`/btc/${ORG_ID}/can-xu-ly`);
    await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
    expect(callsTo(calls, /\/orgs\//)).toEqual([]);
    expect(failures).toEqual([]);
  });

  test('Sự kiện không được giao (cùng BTC) và BTC lạ: cùng trang "Không tìm thấy Sự kiện"', async ({ page }) => {
    const { calls } = await openApi(page, state());
    await page.goto(eventUrl(undefined, UNASSIGNED_EVENT_ID));
    await expect(main(page).getByText(EVENT_NOT_FOUND)).toBeVisible();
    // Cùng BTC: không gọi API nào của Sự kiện đó (với thành viên, Sự kiện như không tồn tại).
    expect(callsTo(calls, /\/events\//)).toEqual([]);
    await page.goto(eventUrl('don', EVENT_ID, OTHER_ORG_ID));
    await expect(main(page).getByText(EVENT_NOT_FOUND)).toBeVisible();
    await expect(page.getByText(OTHER_ORG_NAME)).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Hồ sơ 2: `orders.view` + `review_queue.handle`
// ---------------------------------------------------------------------------------------------------------------

test.describe('Xem Đơn + Xử lý "Cần xử lý"', () => {
  const state = () => {
    const s = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
    s.openReviews = 3;
    return s;
  };

  test('trang đích /btc vào thẳng tab Tổng quan; chỉ có tab Tổng quan, Đơn, Check-in; đi hết các tab và "Cần xử lý" không request nào lỗi', async ({
    page,
  }) => {
    const { calls, failures } = await openApi(page, state());
    await page.goto('/btc');
    await page.waitForURL(`**${eventUrl('tong-quan')}`);
    await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
    await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Check-in']);
    await expect(page.locator('[data-slot="needs-action-card"]')).toBeVisible();

    await tab(page, 'Đơn').click();
    await expect(tab(page, 'Đơn')).toHaveAttribute('aria-selected', 'true');
    await tab(page, 'Check-in').click();
    // Khối tiến độ đọc số từ Tổng quan (không có quyền Soát vé); không có Màn quét, ô gán hay danh sách CTV.
    await expect(page.locator('[data-slot="checkin-progress"][data-source="overview"]')).toBeVisible();
    await expect(page.locator('[data-slot="scan-screen-card"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="checker-assign"], [data-slot="checker-assign-empty"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="checker-list"]')).toHaveCount(0);

    // Điều hướng cấp BTC: "Sự kiện" và "Cần xử lý" kèm badge; không có "Quét vé".
    await expect(tabBarLinks(page)).toHaveText([/Sự kiện/, /Cần xử lý/]);
    await expect(page.getByRole('link', { name: 'Cần xử lý, 3 mục' })).toBeVisible();
    await page.getByRole('link', { name: 'Cần xử lý, 3 mục' }).click();
    await page.waitForURL(`**/btc/${ORG_ID}/can-xu-ly`);
    await expect(page.getByRole('heading', { name: 'Cần xử lý', level: 1 })).toBeVisible();

    expect(failures).toEqual([]);
    expect(callsTo(calls, new RegExp(`^GET /orgs/${ORG_ID}$`))).toEqual([]);
    expect(callsTo(calls, /\/checkin\//)).toEqual([]);
    expect(callsTo(calls, /\/(form|google-sheets|checkers|checkers\/assignable|members|ticket-types)$/)).toEqual([]);
  });

  test('URL trực tiếp của tab thiếu quyền: empty-state kèm nút về tab đầu tiên có quyền; không gọi API của tab đó', async ({
    page,
  }) => {
    const { calls, failures } = await openApi(page, state());
    for (const [slug, api] of [
      ['cai-dat', /google-sheets/],
      ['hang-ve', /ticket-types/],
      ['form-mua', /\/form$/],
      ['thanh-vien', /\/members$/],
    ] as const) {
      await page.goto(eventUrl(slug));
      await expect(main(page).getByText(NO_PERMISSION), slug).toBeVisible();
      await expect(page.locator('[data-slot="event-forbidden-back"]')).toHaveText('Về Tổng quan');
      // Thanh tab vẫn có, không tab nào được chọn.
      await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Check-in']);
      expect(callsTo(calls, api), slug).toEqual([]);
    }
    await page.locator('[data-slot="event-forbidden-back"]').click();
    await expect(tab(page, 'Tổng quan')).toHaveAttribute('aria-selected', 'true');
    await expect(main(page).getByText(NO_PERMISSION)).toHaveCount(0);
    expect(failures).toEqual([]);
  });

  test('breadcrumb của người được giao Sự kiện: tên BTC và "Sự kiện" dẫn về trang BTC (tên BTC + Sự kiện được giao)', async ({
    page,
  }) => {
    await openApi(page, state());
    await page.goto(`/btc/${ORG_ID}/su-kien/${EVENT_ID}`);
    const crumbs = page.getByRole('navigation', { name: 'Đường dẫn' });
    await expect(crumbs.getByRole('listitem')).toHaveText([ORG_NAME, 'Sự kiện', EVENT_NAME]);
    await expect(crumbs.getByRole('link')).toHaveText([ORG_NAME, 'Sự kiện']);
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText(EVENT_NAME);
    await crumbs.getByRole('link', { name: 'Sự kiện', exact: true }).click();
    await page.waitForURL((url) => url.pathname === `/btc/${ORG_ID}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(ORG_NAME);
  });

  test('trình thiết lập cần quyền Sửa Sự kiện: URL trực tiếp → chưa được cấp quyền', async ({ page }) => {
    const { failures } = await openApi(page, state());
    await page.goto(`/btc/${ORG_ID}/su-kien/${EVENT_ID}/thiet-lap`);
    await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
    await expect(page.locator('[data-slot="event-wizard"]')).toHaveCount(0);
    expect(failures).toEqual([]);
  });

  test('URL mục cấp BTC và Sự kiện không được giao', async ({ page }) => {
    const { failures } = await openApi(page, state());
    await page.goto(`/btc/${ORG_ID}/don-hang`);
    await expect(main(page).getByText(OWNER_ONLY)).toBeVisible();
    await page.goto(`/btc/${ORG_ID}/quet-ve`);
    await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
    await page.goto(eventUrl('don', UNASSIGNED_EVENT_ID));
    await expect(main(page).getByText(EVENT_NOT_FOUND)).toBeVisible();
    expect(failures).toEqual([]);
  });

  test('Màn quét khi thiếu quyền Soát vé: nêu rõ "Bạn chưa có quyền Soát vé ở Sự kiện này."', async ({ page }) => {
    await openApi(page, state());
    await page.goto(`/events/${EVENT_ID}`);
    await expect(page.getByRole('heading', { name: 'Bạn chưa có quyền Soát vé ở Sự kiện này.' })).toBeVisible();
    await expect(page.getByText('Nhờ BTC cấp thêm quyền.')).toBeVisible();
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Hồ sơ 3: `manager`
// ---------------------------------------------------------------------------------------------------------------

test.describe('Quản lý Sự kiện (bộ manager)', () => {
  const state = () => world([eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME })]);

  test('đủ tab trừ "Thành viên"; đi hết các tab không request nào lỗi; Cài đặt không có khối chọn tài khoản nhận tiền', async ({
    page,
  }) => {
    const { calls, failures } = await openApi(page, state());
    await page.goto('/btc');
    await page.waitForURL(`**${eventUrl('tong-quan')}`);
    await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);
    for (const name of ['Đơn', 'Hạng vé', 'Form mua']) {
      await tab(page, name).click();
      await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    }
    await tab(page, 'Check-in').click();
    await expect(page.locator('[data-slot="checkin-progress"]')).toBeVisible();
    await expect(page.locator('[data-slot="scan-screen-card"]')).toBeVisible();
    await expect(page.locator('[data-slot="checker-list"]')).toBeVisible();
    await expect(page.locator('[data-slot="checker-invite"]')).toHaveCount(0);
    await tab(page, 'Cài đặt').click();
    await expect(page.locator('[data-slot="event-settings-info"]')).toBeVisible();
    await expect(page.locator('[data-slot="event-status-actions"]')).toBeVisible();
    // Google Sheets chỉ Owner (Story 11.1).
    await expect(page.locator('[data-slot="google-sheets"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="cancel-event"]')).toBeVisible();
    await expect(page.locator('[data-slot="event-payout-account"]')).toHaveCount(0);

    await expect(tabBarLinks(page)).toHaveText(['Sự kiện', 'Cần xử lý', 'Quét vé']);
    expect(failures).toEqual([]);
    expect(callsTo(calls, new RegExp(`^GET /orgs/${ORG_ID}$`))).toEqual([]);
    expect(callsTo(calls, /\/(members|payout-account)(\/|$)/)).toEqual([]);
  });

  test('URL tab "Thành viên", mục cấp BTC, "Tạo Sự kiện" và Sự kiện không được giao', async ({ page }) => {
    const { calls, failures } = await openApi(page, state());
    await page.goto(eventUrl('thanh-vien'));
    await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
    await expect(page.locator('[data-slot="event-forbidden-back"]')).toHaveText('Về Tổng quan');
    for (const section of ['thanh-vien', 'tai-khoan-nhan-tien', 'tong-quan', 'su-kien/tao']) {
      await page.goto(`/btc/${ORG_ID}/${section}`);
      await expect(main(page).getByText(OWNER_ONLY), section).toBeVisible();
    }
    await page.goto(eventUrl(undefined, UNASSIGNED_EVENT_ID));
    await expect(main(page).getByText(EVENT_NOT_FOUND)).toBeVisible();
    expect(callsTo(calls, /\/members$/)).toEqual([]);
    expect(failures).toEqual([]);
  });

  test('/btc/{orgId}: danh sách Sự kiện được giao, không có "Tạo Sự kiện"; 320px không cuộn ngang', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const { failures } = await openApi(page, state());
    await page.goto(`/btc/${ORG_ID}`);
    const card = page.locator('[data-slot="assigned-event-card"]');
    await expect(card).toHaveAttribute('href', eventUrl('tong-quan'));
    await expect(card.locator('[data-slot="assigned-event-permissions"]')).toHaveText('Quản lý Sự kiện');
    await expect(page.getByRole('link', { name: /Tạo Sự kiện/ })).toHaveCount(0);
    await noOverflow(page);
    await card.click();
    await page.waitForURL(`**${eventUrl('tong-quan')}`);
    await noOverflow(page);
    await page.goto(eventUrl('thanh-vien'));
    await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
    await noOverflow(page);
    expect(failures).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Khối theo quyền
// ---------------------------------------------------------------------------------------------------------------

test('Cài đặt: chỉ Sửa Sự kiện → thông tin (không Google Sheets: chỉ Owner), không có Ẩn/Kết thúc/Hủy; chỉ Vòng đời → chỉ nhóm vòng đời', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, ['event.edit'], { eventName: EVENT_NAME })]);
  const { failures } = await openApi(page, state);
  await page.goto('/btc');
  // Không có Xem Đơn: tab đầu tiên có quyền là Hạng vé.
  await page.waitForURL(`**${eventUrl('hang-ve')}`);
  await expect.poll(() => tabNames(page)).toEqual(['Hạng vé', 'Form mua', 'Cài đặt']);
  await tab(page, 'Cài đặt').click();
  await expect(page.locator('[data-slot="event-settings-info"]')).toBeVisible();
  await expect(page.locator('[data-slot="google-sheets"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="event-status-actions"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="cancel-event"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="event-payout-account"]')).toHaveCount(0);

  state.events = [eventMembership(EVENT_ID, ['event.lifecycle'], { eventName: EVENT_NAME })];
  await page.goto('/btc');
  await page.waitForURL(`**${eventUrl('cai-dat')}`);
  await expect.poll(() => tabNames(page)).toEqual(['Cài đặt']);
  await expect(page.locator('[data-slot="event-status-actions"]')).toBeVisible();
  await expect(page.locator('[data-slot="cancel-event"]')).toBeVisible();
  await expect(page.locator('[data-slot="event-settings-info"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="google-sheets"]')).toHaveCount(0);
  expect(failures).toEqual([]);
});

test('"Mở bán": có Sửa Sự kiện mà không có Vòng đời → không có nút, hiện "Nhờ BTC hoặc người có quyền mở bán."', async ({
  page,
}) => {
  const draft = { eventName: EVENT_NAME, status: 'draft' };
  const state = world([eventMembership(EVENT_ID, ['event.edit'], draft)]);
  const { failures } = await openApi(page, state);
  await page.goto(`/btc/${ORG_ID}/su-kien/${EVENT_ID}/thiet-lap?buoc=4`);
  const panel = page.locator('[data-slot="publish-panel"]');
  await expect(panel.locator('[data-slot="publish-forbidden"]')).toHaveText('Nhờ BTC hoặc người có quyền mở bán.');
  await expect(panel.getByRole('button', { name: 'Mở bán' })).toHaveCount(0);
  expect(failures).toEqual([]);

  state.events = [eventMembership(EVENT_ID, ['event.edit', 'event.lifecycle'], draft)];
  await page.reload();
  await expect(panel.getByRole('button', { name: 'Mở bán' })).toBeVisible();
  await expect(panel.locator('[data-slot="publish-forbidden"]')).toHaveCount(0);
});

test('Check-in: chỉ Quản lý CTV → ô gán người soát vé và danh sách CTV, không có khối tiến độ, không gọi route check-in; BTC chưa có tài khoản → "Nhờ BTC tạo tài khoản."', async ({
  page,
}) => {
  const { calls, failures } = await openApi(page, world([eventMembership(EVENT_ID, ['checkers.manage'], { eventName: EVENT_NAME })]));
  await page.goto('/btc');
  await page.waitForURL(`**${eventUrl('check-in')}`);
  await expect.poll(() => tabNames(page)).toEqual(['Check-in']);
  await expect(page.locator('[data-slot="checker-list"]')).toBeVisible();
  // Người có Quản lý CTV không thấy link sang trang Thành viên (chỉ Owner).
  await expect(page.locator('[data-slot="checker-assign-empty"]')).toHaveText('Nhờ BTC tạo tài khoản.');
  await expect(page.getByRole('link', { name: 'Tạo Tài khoản Thành viên' })).toHaveCount(0);
  await expect(page.locator('[data-slot="checker-invite"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="checkin-progress"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="scan-screen-card"]')).toHaveCount(0);
  expect(callsTo(calls, /\/checkin\/|\/overview/)).toEqual([]);
  // Không đọc danh sách Tài khoản Thành viên của BTC (route chỉ Owner).
  expect(callsTo(calls, /\/member-accounts/)).toEqual([]);
  expect(failures).toEqual([]);
});

test('Check-in, Quản lý CTV: ô chọn chỉ có tên hiển thị và tên đăng nhập; "Gán soát vé" → POST {username}, hàng mới', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, ['checkers.manage'], { eventName: EVENT_NAME })]);
  const checkers = `/orgs/${ORG_ID}/events/${EVENT_ID}/checkers`;
  const rows: Record<string, unknown>[] = [];
  let accounts = [{ username: 'clbcovua.an', displayName: 'An Nguyễn' }];
  state.extra[`GET ${checkers}`] = () => ({ status: 200, body: { checkers: rows } });
  state.extra[`GET ${checkers}/assignable`] = () => ({ status: 200, body: { accounts, organizationHasAccounts: true } });
  state.extra[`POST ${checkers}`] = () => {
    const row = {
      id: '019a3b2c-0c00-7abc-8def-000000000009',
      name: null,
      email: null,
      phone: null,
      username: 'clbcovua.an',
      displayName: 'An Nguyễn',
      accountStatus: 'active',
      acceptedAt: '2026-11-24T09:00:00+07:00',
      status: 'active',
      revokedAt: null,
    };
    rows.push(row);
    accounts = [];
    return { status: 201, body: row };
  };
  const { calls, failures } = await openApi(page, state);
  await page.goto(eventUrl('check-in'));
  const form = page.locator('[data-slot="checker-assign"]');
  await form.getByRole('combobox', { name: 'Tài khoản soát vé', exact: true }).click();
  const option = page.getByRole('option');
  await expect(option).toHaveText('An Nguyễnclbcovua.an');
  await expect(option.locator('[data-slot="combobox-option-hint"]')).toHaveCount(0);
  await option.click();
  await form.getByRole('button', { name: 'Gán soát vé' }).click();
  await expect(page.getByText('Đã gán An Nguyễn soát vé cho Sự kiện.')).toBeVisible();
  const row = page.locator('[data-slot="checker-row"]');
  await expect(row.locator('[data-slot="checker-name"]')).toHaveText('An Nguyễn');
  await expect(row.locator('[data-slot="checker-username"]')).toHaveText('clbcovua.an');
  await expect(page.locator('[data-slot="checker-assign-empty"]')).toHaveText('Mọi tài khoản của BTC đã có trong Sự kiện này.');
  expect(callsTo(calls, new RegExp(`^POST ${checkers}$`))).toHaveLength(1);
  expect(failures).toEqual([]);
});

test('Check-in, Quản lý CTV (không phải Owner): dòng đã thu hồi nào cũng "Khôi phục" được (Story 11.5: không còn "Đã rời"); api từ chối 403 FORBIDDEN_ROLE → đóng Dialog, toast câu của api, tải lại danh sách', async ({
  page,
}) => {
  const checker = (n: number, name: string) => ({
    id: `019a3b2c-0c00-7abc-8def-${String(n).padStart(12, '0')}`,
    name,
    email: null,
    phone: null,
    username: null,
    displayName: null,
    accountStatus: null,
    acceptedAt: '2026-11-22T10:04:00+07:00',
    status: 'revoked',
    revokedAt: '2026-11-23T08:00:00+07:00',
  });
  const cuong = checker(2, 'Lê Văn Cường');
  const hoa = checker(3, 'Đỗ Thị Hoa');
  const amy = { ...checker(4, 'Vũ Thị An'), status: 'active', revokedAt: null };
  const DENIED = 'Bạn không có quyền này ở Sự kiện.';
  const state = world([eventMembership(EVENT_ID, ['checkers.manage'], { eventName: EVENT_NAME })]);
  const checkers = `/orgs/${ORG_ID}/events/${EVENT_ID}/checkers`;
  state.extra[`GET ${checkers}`] = () => ({ status: 200, body: { checkers: [cuong, hoa, amy] } });
  state.extra[`POST ${checkers}/${hoa.id}/restore`] = () => ({
    status: 403,
    body: { error: { code: 'FORBIDDEN_ROLE', message: DENIED, details: null } },
  });
  const { calls } = await openApi(page, state);
  await page.goto(eventUrl('check-in'));
  const rowOf = (name: string) => page.locator('[data-slot="checker-row"]').filter({ hasText: name });
  const membershipCalls = () => callsTo(calls, /^GET \/me\/memberships$/).length;
  const listCalls = () => callsTo(calls, new RegExp(`^GET ${checkers}$`)).length;

  await expect(page.getByText('Đã rời', { exact: true })).toHaveCount(0);
  for (const name of [cuong.name, hoa.name]) {
    await expect(rowOf(name).locator('[data-slot="status-badge"]')).toHaveText('Đã thu hồi');
    await expect(rowOf(name).getByRole('button', { name: 'Khôi phục' })).toBeEnabled();
  }

  await rowOf(hoa.name).getByRole('button', { name: 'Khôi phục' }).click();
  const membershipsBefore = membershipCalls();
  const listBefore = listCalls();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText(DENIED, { exact: true })).toBeVisible();
  // 403 FORBIDDEN_ROLE làm khung tải lại memberships: chờ lần tải đó xong rồi mới kết luận không có `Dialog` mất quyền.
  await expect.poll(membershipCalls).toBeGreaterThan(membershipsBefore);
  await expect.poll(listCalls).toBeGreaterThan(listBefore);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Mở hộp "Thu hồi" sau đó: không có banner lỗi 403 cũ.
  await expect(page.locator('[data-slot="checker-list"]')).toBeVisible();
  await rowOf(amy.name).getByRole('button', { name: 'Thu hồi' }).click();
  const revokeDialog = page.getByRole('dialog');
  await expect(revokeDialog.getByRole('heading', { name: `Thu hồi quyền soát vé của ${amy.name}?` })).toBeVisible();
  await expect(revokeDialog.locator('[data-slot="status-banner"]')).toHaveCount(0);
});

test('chỉ Xem Đơn, Sự kiện nháp: Tổng quan không có "Tiếp tục thiết lập" (cần Sửa Sự kiện)', async ({ page }) => {
  const { failures } = await openApi(
    page,
    world([eventMembership(EVENT_ID, ['orders.view'], { eventName: EVENT_NAME, status: 'draft' })]),
  );
  await page.goto(eventUrl('tong-quan'));
  await expect(page.locator('[data-slot="event-overview"]')).toBeVisible();
  await expect(page.getByRole('link', { name: /thiết lập/ })).toHaveCount(0);
  expect(failures).toEqual([]);
});

test('chỉ Vòng đời, Sự kiện nháp: "Mở bán" nằm ở tab Cài đặt (không vào được trình thiết lập); mở bán thành công', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, ['event.lifecycle'], { eventName: EVENT_NAME, status: 'draft' })]);
  const publishKey = `POST /orgs/${ORG_ID}/events/${EVENT_ID}/publish`;
  state.extra[publishKey] = () => {
    state.events = [eventMembership(EVENT_ID, ['event.lifecycle'], { eventName: EVENT_NAME, status: 'published' })];
    return { status: 200, body: eventDetail(state.events[0]!) };
  };
  const { calls, failures } = await openApi(page, state);
  await page.goto('/btc');
  await page.waitForURL(`**${eventUrl('cai-dat')}`);
  const panel = page.locator('[data-slot="publish-panel"]');
  await expect(panel.locator('[data-slot="publish-ready"]')).toBeVisible();
  await panel.getByRole('button', { name: 'Mở bán' }).click();
  await expect(page.getByText('Đã mở bán Sự kiện.')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('[data-slot="event-status-actions"]')).toBeVisible();
  expect(callsTo(calls, /\/publish$/)).toHaveLength(1);
  expect(failures).toEqual([]);

  // Có Sửa Sự kiện (bộ manager): "Mở bán" vẫn chỉ ở trình thiết lập, Cài đặt không có panel.
  state.events = [eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME, status: 'draft' })];
  await page.goto(eventUrl('cai-dat'));
  await expect(page.locator('[data-slot="event-settings-info"]')).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test('Check-in ở Sự kiện đã hủy (bộ manager): quyền Soát vé đã hết nên khối tiến độ đọc từ Tổng quan, không gọi route check-in', async ({
  page,
}) => {
  const { calls, failures } = await openApi(
    page,
    world([eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME, status: 'cancelled' })]),
  );
  await page.goto(eventUrl('check-in'));
  await expect(page.locator('[data-slot="checkin-progress"][data-source="overview"]')).toBeVisible();
  expect(callsTo(calls, /\/checkin\/events\//)).toEqual([]);
  expect(failures).toEqual([]);
});

test('Xem Đơn không có quyền xử lý, Sự kiện đã hủy: thấy danh sách hoàn tiền và dòng Cần xử lý của Đơn, không có "Đã hoàn tay", "Mở Cần xử lý" hay link sang trang Cần xử lý', async ({
  page,
}) => {
  const CODE = 'TK9B2X7EAB';
  const eventApi = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
  const order = {
    code: CODE,
    buyerName: 'Trần Quốc Bảo',
    buyerEmail: 'bao.tran@vidu.vn',
    buyerPhone: '+84912345678',
    items: [{ ticketTypeName: 'VIP', quantity: 1 }],
    totalAmount: 300_000,
    paidAmount: 300_000,
    status: 'cancelled',
    createdAt: '2026-11-12T07:31:00+07:00',
    paidAt: '2026-11-12T07:32:00+07:00',
    review: { type: 'duplicate_payment', receivedAmount: 300_000 },
  };
  const state = world([eventMembership(EVENT_ID, ['orders.view'], { eventName: EVENT_NAME, status: 'cancelled' })]);
  state.extra[`GET ${eventApi}/refunds`] = () => ({
    status: 200,
    body: {
      summary: { orders: 1, amount: 600_000, refundedOrders: 0 },
      orders: [
        {
          code: CODE,
          buyerName: order.buyerName,
          buyerPhone: order.buyerPhone,
          buyerEmail: order.buyerEmail,
          status: 'cancelled',
          cancelReason: 'event_cancelled',
          lines: [
            { kind: 'order', amount: 300_000, at: '2026-11-12T08:12:00+07:00' },
            {
              kind: 'review_item',
              itemId: '019a3b2c-0a00-7abc-8def-0000000000b1',
              reviewType: 'duplicate_payment',
              amount: 300_000,
              at: '2026-11-12T09:30:00+07:00',
            },
          ],
        },
      ],
      nextCursor: null,
    },
  });
  state.extra[`GET ${eventApi}/orders`] = () => ({
    status: 200,
    body: { orders: [order], total: 1, counts: { all: 1, paid: 0, pending: 0, needs_action: 1, expired: 0, cancelled: 1, refunded: 0 } },
  });
  state.extra[`GET ${eventApi}/orders/${CODE}`] = () => ({
    status: 200,
    body: {
      ...order,
      buyerGender: null,
      buyerAge: null,
      paidSource: 'ipn',
      cancelReason: 'event_cancelled',
      answers: [],
      tickets: [],
      history: [
        { kind: 'created', at: '2026-11-12T07:31:00+07:00' },
        { kind: 'paid', at: '2026-11-12T07:32:00+07:00', paidSource: 'ipn' },
        { kind: 'review_opened', at: '2026-11-12T07:35:00+07:00', reviewType: 'duplicate_payment' },
      ],
    },
  });
  const { failures } = await openApi(page, state);

  await page.goto(eventUrl('tong-quan'));
  await expect(page.locator('[data-slot="refund-line"]')).toHaveCount(2);
  await expect(page.locator('[data-slot="refund-mark"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Mở Cần xử lý' })).toHaveCount(0);

  await tab(page, 'Đơn').click();
  await page.locator('[data-slot="event-order-card"]').first().click();
  const dialog = page.getByRole('dialog', { name: `Đơn ${CODE}` });
  const review = dialog.locator('[data-slot="order-review"]');
  await expect(review).toContainText('Thanh toán trùng');
  await expect(review.getByRole('link')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /Duyệt tay|Từ chối|Đã hoàn tay|Ghép/ })).toHaveCount(0);
  expect(failures).toEqual([]);
});

test('chỉ có quyền Xử lý "Cần xử lý": URL Sự kiện → chưa được cấp quyền kèm "Mở Cần xử lý" (lối vào duy nhất dùng được)', async ({
  page,
}) => {
  const { failures } = await openApi(
    page,
    world([eventMembership(EVENT_ID, ['review_queue.handle'], { eventName: EVENT_NAME })]),
  );
  await page.goto(eventUrl());
  await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
  const back = page.locator('[data-slot="event-forbidden-back"]');
  await expect(back).toHaveText('Mở Cần xử lý');
  await expect(back).toHaveAttribute('href', `/btc/${ORG_ID}/can-xu-ly?suKien=${EVENT_ID}`);
  expect(failures).toEqual([]);
});

test('memberships trong cache đã cũ (chưa có Sự kiện vừa được mời), GET /orgs/{id} trả 403 FORBIDDEN_ROLE: tải lại memberships rồi vào chế độ thành viên', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  state.staleMemberships = 1;
  const { failures } = await openApi(page, state);
  await page.goto(`/btc/${ORG_ID}`);
  await expect(page.locator('[data-slot="assigned-event-card"]')).toContainText(EVENT_NAME);
  await expect(page.getByText('Chưa tải được BTC')).toHaveCount(0);
  // Đúng một request lỗi: lần hỏi `GET /orgs/{id}` trước khi biết mình là thành viên.
  expect(failures).toEqual([`403 GET /orgs/${ORG_ID}`]);
});

// ---------------------------------------------------------------------------------------------------------------
// Trang đích, đăng nhập, BTC switcher
// ---------------------------------------------------------------------------------------------------------------

test('trang đích, nhiều Sự kiện: danh sách "Sự kiện được giao" nhóm theo BTC, mỗi dòng có tên, trạng thái, bộ quyền; 320px không cuộn ngang', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const longName = 'Giải chạy bộ từ thiện vòng quanh hồ Tây mùa thu năm 2026 dành cho mọi lứa tuổi';
  const { failures } = await openApi(
    page,
    world([
      eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME }),
      eventMembership(SECOND_EVENT_ID, SCANNER, { eventName: 'Giao lưu cờ chớp', status: 'cancelled' }),
      eventMembership(UNASSIGNED_EVENT_ID, ['orders.view'], {
        eventName: longName,
        organizationId: OTHER_ORG_ID,
        organizationName: OTHER_ORG_NAME,
        ended: true,
      }),
    ]),
  );
  await page.goto('/btc');
  await expect(page.getByRole('heading', { name: 'Sự kiện được giao', level: 1 })).toBeVisible();
  await expect(page.locator('[data-slot="assigned-events-organization"]')).toHaveText([ORG_NAME, OTHER_ORG_NAME]);
  const cards = page.locator('[data-slot="assigned-event-card"]');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText(EVENT_NAME);
  await expect(cards.nth(0)).toContainText('Đang mở bán');
  await expect(cards.nth(0)).toContainText('Quản lý Sự kiện');
  await expect(cards.nth(0)).toHaveAttribute('href', eventUrl('tong-quan'));
  await expect(cards.nth(1)).toContainText('Đã hủy');
  await expect(cards.nth(1)).toContainText('Soát vé');
  await expect(cards.nth(1)).toHaveAttribute('href', `/events/${SECOND_EVENT_ID}`);
  await expect(cards.nth(2)).toContainText(longName);
  await expect(cards.nth(2)).toContainText('Đã kết thúc');
  await expect(cards.nth(2)).toContainText('Xem Đơn');
  await expect(cards.nth(2)).toHaveAttribute('href', eventUrl('tong-quan', UNASSIGNED_EVENT_ID, OTHER_ORG_ID));
  expect(new URL(page.url()).pathname).toBe('/btc');
  expect(failures).toEqual([]);
  await noOverflow(page);
});

test('trang đích tải lỗi: banner "Thử lại" rồi vào được', async ({ page }) => {
  let fail = true;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      fail
        ? apiError(400, 'VALIDATION_FAILED')
        : memberships(
            [],
            [eventMembership(EVENT_ID, VIEWER), eventMembership(SECOND_EVENT_ID, SCANNER, { eventName: 'Giao lưu cờ chớp' })],
          ),
  });
  await page.goto('/btc');
  await expect(page.getByText('Chưa tải được danh sách BTC')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.locator('[data-slot="assigned-event-card"]')).toHaveCount(2);
});

test('đăng nhập không kèm returnTo: người không là Owner mà có Sự kiện được giao tới trang đích /btc', async ({
  page,
}) => {
  await openApi(
    page,
    world([eventMembership(EVENT_ID, VIEWER), eventMembership(SECOND_EVENT_ID, SCANNER, { eventName: 'Giao lưu cờ chớp' })]),
  );
  await page.goto('/dang-nhap');
  await signInThroughForm(page);
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(page.locator('[data-slot="assigned-event-card"]')).toHaveCount(2);
});

test('đăng nhập kèm returnTo: giữ đích đã yêu cầu; Owner không kèm returnTo tới /btc rồi vào BTC đầu tiên', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, VIEWER)]);
  await openApi(page, state);
  await page.goto(`/dang-nhap?returnTo=${encodeURIComponent('/btc/abc?x=1')}`);
  await signInThroughForm(page);
  await page.waitForURL('**/btc/abc?x=1');

  state.owned = [{ organizationId: ORG_ID, name: ORG_NAME }];
  state.events = [];
  await page.goto('/dang-nhap');
  await signInThroughForm(page);
  await page.waitForURL((url) => url.pathname === `/btc/${ORG_ID}`);
});

test('BTC switcher của người vừa là Owner BTC X vừa là thành viên Sự kiện của BTC Y: nhóm "Sự kiện được giao"; chọn thì vào Sự kiện, không vào dashboard BTC Y', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  const state = world(
    [
      eventMembership(SECOND_EVENT_ID, VIEWER, {
        eventName: 'Giải chạy đêm',
        organizationId: OTHER_ORG_ID,
        organizationName: OTHER_ORG_NAME,
      }),
    ],
    [{ organizationId: ORG_ID, name: ORG_NAME }],
  );
  const { calls, failures } = await openApi(page, state);
  // Owner: trang đích vẫn là BTC đầu tiên, đủ mục điều hướng như trước.
  await page.goto('/btc');
  await page.waitForURL(`**/btc/${ORG_ID}`);
  const sidebar = page.locator('[data-slot="dashboard-sidebar"]');
  await expect(sidebar.getByRole('navigation').getByRole('link')).toHaveCount(6);

  await sidebar.getByRole('button', { name: `${ORG_NAME}, Owner. Đổi BTC` }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByText('BTC của bạn')).toBeVisible();
  await expect(menu.getByText('Sự kiện được giao')).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveCount(2);
  const assigned = menu.locator('[data-slot="assigned-event-item"]');
  await expect(assigned).toContainText('Giải chạy đêm');
  await expect(assigned).toContainText(OTHER_ORG_NAME);
  await assigned.click();
  await page.waitForURL(`**${eventUrl('tong-quan', SECOND_EVENT_ID, OTHER_ORG_ID)}`);

  // Ở BTC Y là thành viên: chỉ "Sự kiện" và "Cần xử lý"; không gọi `GET /orgs/{Y}` (không có dashboard BTC Y).
  await expect(page.getByRole('heading', { name: 'Giải chạy đêm', level: 1 })).toBeVisible();
  await expect(sidebar.getByRole('button', { name: `${OTHER_ORG_NAME}, Thành viên Sự kiện. Đổi BTC` })).toBeVisible();
  await expect(sidebar.getByRole('navigation').getByRole('link')).toHaveText(['Sự kiện', 'Cần xử lý']);
  expect(callsTo(calls, new RegExp(`^GET /orgs/${OTHER_ORG_ID}$`))).toEqual([]);
  expect(failures).toEqual([]);
});

// ---------------------------------------------------------------------------------------------------------------
// Mất quyền giữa phiên
// ---------------------------------------------------------------------------------------------------------------

test('mất một quyền giữa phiên (403 FORBIDDEN_ROLE): tải lại memberships, tab cập nhật, toast "Quyền của bạn ở Sự kiện này vừa thay đổi."', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, ['orders.view', 'event.edit'], { eventName: EVENT_NAME })]);
  const { calls } = await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);
  const before = callsTo(calls, /me\/memberships/).length;

  // Owner vừa bỏ quyền Sửa Sự kiện: thao tác kế tiếp (mở tab Form mua) nhận 403.
  state.events = [eventMembership(EVENT_ID, ['orders.view'], { eventName: EVENT_NAME })];
  await tab(page, 'Form mua').click();
  await expect(page.getByText('Quyền của bạn ở Sự kiện này vừa thay đổi.')).toBeVisible();
  await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Check-in']);
  // Tab đang mở không còn quyền: màn chưa được cấp quyền, không `Dialog`.
  await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(callsTo(calls, /me\/memberships/).length).toBeGreaterThan(before);
  await page.locator('[data-slot="event-forbidden-back"]').click();
  await expect(tab(page, 'Tổng quan')).toHaveAttribute('aria-selected', 'true');
});

test('bị thu hồi giữa phiên (403 EVENT_ACCESS_REVOKED): Dialog "Bạn không còn quyền ở Sự kiện {tên}." không đóng được ngoài nút; "Đồng ý" → trang đích', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME })]);
  const { calls } = await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  state.revoked.add(EVENT_ID);
  state.events = [];
  await tab(page, 'Đơn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Bạn không còn quyền ở Sự kiện ${EVENT_NAME}.` })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Đóng|Close/ })).toHaveCount(0);
  // Không gọi `GET /orgs/{id}` dù memberships đã không còn BTC này (api chỉ còn trả 403).
  expect(callsTo(calls, new RegExp(`^GET /orgs/${ORG_ID}$`))).toEqual([]);

  await dialog.getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL((url) => url.pathname === '/btc');
  // Tài khoản Thành viên không còn Sự kiện nào: trạng thái rỗng của Tài khoản Thành viên (Story 11.1).
  await expect(page.getByText('Bạn chưa được giao Sự kiện nào', { exact: true })).toBeVisible();
});

test('bị thu hồi một trong hai Sự kiện: "Đồng ý" về trang đích là Sự kiện còn lại', async ({ page }) => {
  const remaining = eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: 'Giao lưu cờ chớp' });
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME }), remaining]);
  await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  state.revoked.add(EVENT_ID);
  state.events = [remaining];
  await tab(page, 'Đơn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Bạn không còn quyền ở Sự kiện ${EVENT_NAME}.` })).toBeVisible();
  await dialog.getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL(`**${eventUrl('tong-quan', SECOND_EVENT_ID)}`);
  await expect(page.getByRole('heading', { name: 'Giao lưu cờ chớp', level: 1 })).toBeVisible();
});

test('bị thu hồi ở Sự kiện khác cùng BTC trong lúc đang ở Sự kiện vẫn được giao (request nhận 403 EVENT_ACCESS_REVOKED): không Dialog, trang vẫn dùng được', async ({
  page,
}) => {
  const current = eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME });
  const state = world([current, eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: 'Giao lưu cờ chớp' })]);
  await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  // Owner thu hồi ở Sự kiện kia; một request của khung nhận mã thu hồi (ở đây: lần tải tab Đơn đầu tiên).
  state.events = [current];
  let once = true;
  state.extra[`GET /orgs/${ORG_ID}/events/${EVENT_ID}/orders`] = () => {
    if (!once) return { status: 200, body: { orders: [], total: 0, counts: { all: 0, paid: 0, pending: 0, needs_action: 0, expired: 0, cancelled: 0, refunded: 0 } } };
    once = false;
    return accessRevoked();
  };
  await tab(page, 'Đơn').click();
  // Memberships tải lại: Sự kiện đang mở vẫn được giao → chỉ toast đổi quyền, không `Dialog`.
  await expect(page.getByText('Quyền của bạn ở Sự kiện này vừa thay đổi.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Check-in']);
  await tab(page, 'Check-in').click();
  await expect(page.locator('[data-slot="checkin-progress"][data-source="overview"]')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Banner trạng thái theo quyền (Story 10.5-b)
// ---------------------------------------------------------------------------------------------------------------

const banners = (page: Page) => page.locator('[data-slot="status-banner-stack"] [data-slot="status-banner"]');
const PORTAL = 'https://baas.tingee.vn';

test('banner cấp BTC đang chặn việc: thành viên thấy câu "Nhờ BTC …", không nút, không link xử lý; 320px không cuộn ngang', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, ['orders.view'], { eventName: EVENT_NAME })]);
  const cases = [
    {
      // Api không trả link portal cho thành viên; lỡ có thì web cũng không dựng nút.
      notice: statusNotice('PAYMENT_SERVICE_SUSPENDED_TOKEN', { data: { tingeePortalUrl: PORTAL } }),
      title: 'Mọi Sự kiện có phí đang Tạm ngừng bán',
      text: 'Tingee báo đã hết Token. Nhờ BTC mua thêm Token.',
    },
    {
      notice: statusNotice('PAYOUT_ACCOUNT_NOT_LINKED'),
      title: 'Chưa liên kết tài khoản nhận tiền',
      text: 'Nhờ BTC liên kết tài khoản nhận tiền.',
    },
    {
      notice: statusNotice('ORGANIZATION_LOCKED', { data: { reason: 'Nhiều báo cáo chưa được làm rõ' } }),
      title: 'BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn.',
      text: 'Lý do: Nhiều báo cáo chưa được làm rõ. Nhờ BTC liên hệ Tingee.',
    },
  ];
  await page.setViewportSize({ width: 320, height: 640 });
  await openApi(page, state);
  for (const { notice, title, text } of cases) {
    state.notices = [notice];
    await page.goto(eventUrl('tong-quan'));
    await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
    await expect(banners(page)).toHaveCount(1);
    const banner = banners(page).first();
    await expect(banner, title).toHaveAttribute('data-tone', 'danger');
    await expect(banner, title).toContainText(title);
    await expect(banner, title).toContainText(text);
    await expect(banner.getByRole('link'), title).toHaveCount(0);
    await expect(banner.getByRole('button'), title).toHaveCount(0);
    await noOverflow(page);
  }
});

/**
 * Mục "Google Sheets" đang tạm ẩn (Mason, 29/12/2026; `GOOGLE_SHEETS_SECTION_VISIBLE` ở `lib/integration/google-sheets.ts`):
 * banner "Mất quyền ghi Google Sheets" ẩn theo. Hiện lại thì đổi hằng này thành `false` cùng cờ ở code.
 */
const SHEETS_BANNER_HIDDEN = true;

test('banner mất quyền Google Sheets (Story 11.1: chỉ Owner): thành viên có Sửa Sự kiện không có "Kết nối lại"', async ({
  page,
}) => {
  const sheets = statusNotice('SHEETS_AUTH_REVOKED', {
    dismissible: true,
    scope: 'event',
    permissions: ['sheets.manage'],
    data: { eventId: EVENT_ID, eventName: EVENT_NAME },
  });
  const state = world([eventMembership(EVENT_ID, ['event.edit', 'orders.view'], { eventName: EVENT_NAME })]);
  // Api thật không trả banner này cho người không phải Owner; nếu vẫn tới thì web không dựng nút dẫn vào màn thiếu quyền.
  state.notices = [sheets];
  const { calls } = await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  if (SHEETS_BANNER_HIDDEN) {
    // Mục Google Sheets đang tạm ẩn nên banner này không hiện với ai: chờ notices tải xong rồi kiểm vắng mặt.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(EVENT_NAME);
    await expect.poll(() => calls.some((c) => c.path.endsWith('/notices'))).toBe(true);
    await expect(banners(page)).toHaveCount(0);
    await expect(page.getByText('Mất quyền ghi Google Sheets')).toHaveCount(0);
    return;
  }
  await expect(banners(page)).toHaveCount(1);
  await expect(banners(page).first()).toContainText('Mất quyền ghi Google Sheets');
  await expect(banners(page).first().getByRole('link')).toHaveCount(0);
});

test('banner Sự kiện bị khóa: thành viên thấy banner của Sự kiện mình với câu chung, không nút', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, ['checkers.manage'], { eventName: EVENT_NAME })]);
  state.notices = [
    statusNotice('EVENT_LOCKED', {
      scope: 'event',
      permissions: DASHBOARD,
      data: { eventId: EVENT_ID, eventName: EVENT_NAME, reason: 'Thông tin vé sai' },
    }),
  ];
  await openApi(page, state);
  await page.goto(eventUrl('check-in'));
  await expect(banners(page)).toHaveCount(1);
  await expect(banners(page).first()).toContainText('Sự kiện bị khóa — ngừng nhận Đơn.');
  await expect(banners(page).first()).toContainText(`Sự kiện “${EVENT_NAME}”. Lý do: Thông tin vé sai. Liên hệ Tingee.`);
  await expect(banners(page).first().getByRole('link')).toHaveCount(0);
});

test('chỉ Soát vé: không có dải banner, không gọi GET …/notices (api trả 403 FORBIDDEN_ROLE cho họ)', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, SCANNER, { eventName: EVENT_NAME })]);
  state.notices = [statusNotice('PAYOUT_ACCOUNT_NOT_LINKED')];
  const { calls, failures } = await openApi(page, state);
  await page.goto(`/btc/${ORG_ID}`);
  await expect(page.locator('[data-slot="assigned-event-card"]')).toHaveCount(1);
  await expect(page.locator('[data-slot="status-banner-stack"]')).toHaveCount(0);
  expect(callsTo(calls, /\/notices$/)).toEqual([]);
  expect(failures).toEqual([]);
});

// ---------------------------------------------------------------------------------------------------------------
// Tài khoản Thành viên (Story 11.1)
// ---------------------------------------------------------------------------------------------------------------

test('Tài khoản Thành viên: đầu sidebar là tên BTC (không switcher) + bộ chọn "Sự kiện được giao" (đang diễn ra → sắp → đã kết thúc)', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  const state = world([
    eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: 'Đã xong', ended: true }),
    eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME }),
  ]);
  const { failures } = await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  const sidebar = page.locator('[data-slot="dashboard-sidebar"]');
  await expect(sidebar.locator('[data-slot="organization-switcher"]')).toHaveCount(0);
  await expect(sidebar.getByRole('button', { name: /Đổi BTC/ })).toHaveCount(0);
  await expect(sidebar.locator('[data-slot="organization-switcher-name"]')).toHaveText(ORG_NAME);
  await sidebar.getByRole('button', { name: 'Sự kiện được giao' }).click();
  const items = page.getByRole('menu').locator('[data-slot="assigned-event-item"]');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText(EVENT_NAME);
  await expect(items.nth(1)).toContainText('Đã xong');
  expect(failures).toEqual([]);
});

test('Tài khoản Thành viên, thanh tab dưới: chỉ mục có quyền, không "Thêm"; một mục thì ẩn cả thanh', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  await openApi(page, state);
  await page.goto(`/btc/${ORG_ID}`);
  await expect(tabBarLinks(page)).toHaveText([/Sự kiện/, /Cần xử lý/]);
  await expect(page.locator('[data-slot="bottom-tab-bar"]').getByRole('button', { name: 'Thêm' })).toHaveCount(0);

  state.events = [eventMembership(EVENT_ID, ['orders.view'], { eventName: EVENT_NAME })];
  await page.goto(`/btc/${ORG_ID}`);
  await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
  await expect(page.locator('[data-slot="bottom-tab-bar"]')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Hết quyền theo Sự kiện (Story 11.4)
// ---------------------------------------------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/** Sự kiện đã kết thúc hôm qua, còn ân hạn: memberships đã bỏ quyền Soát vé (api chỉ trả quyền còn hạn). */
const inGrace = (permissions: readonly string[]) => {
  const accessEndsAt = new Date(Date.now() - DAY_MS).toISOString();
  const graceEndsAt = new Date(Date.parse(accessEndsAt) + 30 * DAY_MS).toISOString();
  return eventMembership(EVENT_ID, permissions, { eventName: EVENT_NAME, ended: true, accessEndsAt, graceEndsAt });
};
/** Ngày `dd/MM/yyyy` theo giờ Việt Nam của một mốc ISO. */
const vnDate = (iso: string) =>
  new Date(Date.parse(iso) + 7 * 60 * 60 * 1000).toISOString().slice(0, 10).split('-').reverse().join('/');

test('Story 11.4, trong ân hạn (bộ manager): không "Quét vé", banner ân hạn neutral có ngày giờ hết; đóng được và nhớ theo Sự kiện', async ({
  page,
}) => {
  const membership = inGrace(DASHBOARD);
  await openApi(page, world([membership]));
  await page.goto(eventUrl('tong-quan'));
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  const banner = main(page).locator('[data-slot="status-banner"][data-tone="neutral"]').filter({
    hasText: 'Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới',
  });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(vnDate(membership.graceEndsAt));
  await expect(tabBarLinks(page)).not.toContainText(['Quét vé']);
  await expect(page.getByRole('link', { name: 'Quét vé' })).toHaveCount(0);

  await banner.getByRole('button', { name: 'Đóng thông báo' }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  await expect(main(page).getByText('Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới', { exact: false })).toHaveCount(0);
});

test('Story 11.4, trong ân hạn: Cài đặt có ô giờ bắt đầu, kết thúc chỉ đọc kèm "Sự kiện đã kết thúc. Chỉ BTC đổi được giờ."', async ({
  page,
}) => {
  await openApi(page, world([inGrace(DASHBOARD)]));
  await page.goto(eventUrl('cai-dat'));
  const form = page.locator('[data-slot="event-settings-info"]');
  await expect(form).toBeVisible();
  const hint = 'Sự kiện đã kết thúc. Chỉ BTC đổi được giờ.';
  await expect(form.getByText(hint)).toBeVisible();
  for (const label of ['Bắt đầu', 'Kết thúc']) {
    const input = form.getByLabel(label, { exact: true });
    await expect(input).not.toBeEditable();
    await expect(input).toHaveAccessibleDescription(new RegExp(hint.replace(/\./g, '\\.')));
  }
  await expect(form.getByLabel('Tên Sự kiện')).toBeEditable();
});

test('Story 11.4, quyền hết giữa phiên (403 EVENT_ACCESS_EXPIRED, Sự kiện rời memberships): Dialog "Quyền của bạn ở Sự kiện {tên} đã hết hạn." → "Đồng ý" về trang đích', async ({
  page,
}) => {
  const state = world([inGrace(VIEWER)]);
  await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  state.expired.add(EVENT_ID);
  state.events = [];
  await tab(page, 'Đơn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Quyền của bạn ở Sự kiện ${EVENT_NAME} đã hết hạn.` })).toBeVisible();
  await dialog.getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL((url) => url.pathname === '/btc');
});

test('Story 11.4, một phần quyền hết giữa phiên (403 EVENT_ACCESS_EXPIRED, còn quyền khác): chỉ tải lại điều hướng, không Dialog', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, ['orders.view', 'event.edit'], { eventName: EVENT_NAME })]);
  const { calls } = await openApi(page, state);
  await page.goto(eventUrl('tong-quan'));
  await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']);
  const before = callsTo(calls, /me\/memberships/).length;

  state.expired.add(EVENT_ID);
  state.events = [inGrace(['orders.view'])];
  await tab(page, 'Form mua').click();
  await expect.poll(() => tabNames(page)).toEqual(['Tổng quan', 'Đơn', 'Check-in']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(callsTo(calls, /me\/memberships/).length).toBeGreaterThan(before);
});

test('Story 11.4, quyền chỉ Soát vé hết ở mốc kết thúc (ân hạn còn) khi đang mở Sự kiện đó: Dialog "đã hết hạn", không phải câu thu hồi', async ({
  page,
}) => {
  // Memberships đọc lần cuối: Sự kiện đang mở chỉ có Soát vé, mốc kết thúc vừa qua; ân hạn (quyền khác) còn 30 ngày.
  const accessEndsAt = new Date(Date.now() - 60 * 1000).toISOString();
  const graceEndsAt = new Date(Date.parse(accessEndsAt) + 30 * DAY_MS).toISOString();
  const second = eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: 'Giao lưu cờ chớp' });
  const state = world([eventMembership(EVENT_ID, SCANNER, { eventName: EVENT_NAME, accessEndsAt, graceEndsAt }), second]);
  await openApi(page, state);
  await page.goto(eventUrl());
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  await expect(main(page).getByText(NO_PERMISSION)).toBeVisible();

  // Api đã bỏ Sự kiện khỏi memberships; request kế tiếp của trang nhận 403.
  state.events = [second];
  state.extra[`GET /orgs/${ORG_ID}/notices`] = forbidden;
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const dialog = page.locator('[data-slot="event-access-revoked-dialog"]');
  await expect(dialog.getByRole('heading', { name: `Quyền của bạn ở Sự kiện ${EVENT_NAME} đã hết hạn.` })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Bạn không còn quyền ở Sự kiện/ })).toHaveCount(0);
});

test('Story 12.9, Check-in đọc từ Tổng quan (Sự kiện đã hủy, bộ manager): thẻ tổng là stat-card sáng, thanh tổng tone card (rãnh sunken, phần đầy mực), không khối mực', async ({
  page,
}) => {
  const { failures } = await openApi(
    page,
    world([eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME, status: 'cancelled' })]),
  );
  await page.goto(eventUrl('check-in'));
  const block = page.locator('[data-slot="checkin-progress"][data-source="overview"]');
  await expect(block).toBeVisible();
  const card = block.locator('[data-slot="stat-card"]');
  await expect(card).toHaveCount(1);
  await expect(card).not.toHaveAttribute('data-surface', 'ink');
  await expect(card).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card).toHaveCSS('border-top-width', '1px');
  const bar = card.getByRole('progressbar', { name: 'Tổng đã check-in' });
  await expect(bar).toHaveAttribute('data-tone', 'card');
  await expect(bar).toHaveCSS('background-color', 'rgb(234, 234, 226)');
  await expect(bar.locator('[data-slot="progress-bar-fill"]')).toHaveCSS('background-color', 'rgb(17, 18, 9)');
  await expect(page.locator('main [data-surface="ink"]')).toHaveCount(0);
  expect(failures).toEqual([]);
});

// Story 12.15-b: `CheckinOverviewProgress` dựng `CheckinProgressState` từ Tổng quan; hai ca dưới đọc số và lỗi của khối.
test('Story 12.15-b, Check-in đọc từ Tổng quan: thẻ tổng hiện đúng số của Tổng quan ("12/40"), chú thích "Cập nhật liên tục"', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME, status: 'cancelled' })]);
  state.extra[`GET /orgs/${ORG_ID}/events/${EVENT_ID}/overview`] = () => ({
    status: 200,
    body: { ...emptyOverview(), checkin: { checkedInCount: 12, validTicketCount: 40 } },
  });
  const { failures } = await openApi(page, state);
  await page.goto(eventUrl('check-in'));
  const block = page.locator('[data-slot="checkin-progress"][data-source="overview"]');
  await expect(block.locator('[data-slot="stat-card-value"]')).toHaveText('12/40');
  await expect(block.locator('[data-slot="checkin-progress-caption"]')).toHaveText('Cập nhật liên tục');
  await expect(block.locator('[data-slot="checkin-progress-error"]')).toHaveCount(0);
  expect(failures).toEqual([]);
});

test('Story 12.15-b, Check-in đọc từ Tổng quan: Tổng quan lỗi 5xx ngay lần tải đầu → banner lỗi có "Thử lại", không thẻ tổng', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME, status: 'cancelled' })]);
  state.extra[`GET /orgs/${ORG_ID}/events/${EVENT_ID}/overview`] = () => apiError(500, 'INTERNAL_ERROR');
  await openApi(page, state);
  await page.goto(eventUrl('check-in'));
  const block = page.locator('[data-slot="checkin-progress"][data-source="overview"]');
  // Lỗi 5xx được thử lại 2 lần trước khi báo.
  const error = block.locator('[data-slot="checkin-progress-error"]');
  await expect(error).toContainText('Chưa tải được số liệu check-in', { timeout: 15_000 });
  await expect(error.getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(block.locator('[data-slot="stat-card"]')).toHaveCount(0);
  await expect(block.locator('[data-slot="checkin-progress-skeleton"]')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: `assigned-event-card` theo "Mực & Chanh" (thẻ surface bo `rounded.xl`, tên `h3`). Quyết định B
// (20/12/2026): dòng ngày đổi sang `brand-text`, là dòng màu nhấn duy nhất của thẻ; bộ quyền giữ `body-sm` muted.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1212 = {
  light: { surface: 'rgb(255, 255, 255)', muted: 'rgb(92, 94, 82)', border: 'rgb(220, 221, 210)', brandText: 'rgb(74, 102, 0)' },
  dark: { surface: 'rgb(21, 23, 15)', muted: 'rgb(166, 170, 151)', border: 'rgb(43, 46, 34)', brandText: 'rgb(210, 255, 63)' },
} as const;

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1212[scheme];

  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const size of [DESKTOP, { width: 390, height: 844 }]) {
      test(`/btc của Thành viên (${size.width}): thẻ surface bo 24 hairline; tên h3 20/28 600; ngày body-sm brand-text tabular là dòng màu nhấn duy nhất; bộ quyền body-sm muted`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await openApi(
          page,
          world([
            eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME }),
            eventMembership(SECOND_EVENT_ID, SCANNER, {
              eventName: 'Giao lưu cờ chớp',
              organizationId: OTHER_ORG_ID,
              organizationName: OTHER_ORG_NAME,
            }),
          ]),
        );
        await page.goto('/btc');
        const cards = page.locator('[data-slot="assigned-event-card"]');
        await expect(cards).toHaveCount(2);
        for (const item of await cards.all()) {
          await expect(item).toHaveCSS('background-color', look.surface);
          await expect(item).toHaveCSS('border-top-left-radius', '24px');
          await expect(item).toHaveCSS('box-shadow', new RegExp(`${look.border.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`));
          const name = item.locator('[data-slot="assigned-event-name"]');
          await expect(name).toHaveCSS('font-size', '20px');
          await expect(name).toHaveCSS('line-height', '28px');
          await expect(name).toHaveCSS('font-weight', '600');
          const date = item.locator('[data-slot="assigned-event-name"] + span');
          await expect(date).toHaveCSS('font-size', '14px');
          await expect(date).toHaveCSS('color', look.brandText);
          expect(await date.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
          const permissions = item.locator('[data-slot="assigned-event-permissions"]');
          await expect(permissions).toHaveCSS('font-size', '14px');
          await expect(permissions).toHaveCSS('color', look.muted);
          const accented = await item.evaluate(
            (el, wanted) =>
              [...el.querySelectorAll('*')].filter(
                (node) =>
                  [...node.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent!.trim() !== '') &&
                  getComputedStyle(node).color === wanted,
              ).length,
            look.brandText,
          );
          expect(accented).toBe(1);
        }
        await noOverflow(page);
      });
    }

    test('/btc của Thành viên: dòng ngày brand-text chỉ khi Sự kiện còn chạy (published, hidden, chưa kết thúc); đã kết thúc, đã hủy, nháp → muted', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      const live = { published: 'Giải đang mở bán', hidden: 'Giải đang ẩn' } as const;
      const quiet = { ended: 'Giải đã kết thúc', cancelled: 'Giải đã hủy', draft: 'Giải còn nháp' } as const;
      const id = (n: number) => `019a3b2c-0b0${n}-7abc-8def-0123456789ab`;
      await openApi(
        page,
        world([
          eventMembership(id(1), MANAGER, { eventName: live.published }),
          eventMembership(id(2), MANAGER, { eventName: live.hidden, status: 'hidden' }),
          eventMembership(id(3), MANAGER, { eventName: quiet.ended, ended: true }),
          eventMembership(id(4), MANAGER, { eventName: quiet.cancelled, status: 'cancelled' }),
          eventMembership(id(5), MANAGER, { eventName: quiet.draft, status: 'draft' }),
        ]),
      );
      await page.goto('/btc');
      const date = (name: string) =>
        page
          .locator('[data-slot="assigned-event-card"]')
          .filter({ has: page.getByText(name, { exact: true }) })
          .locator('[data-slot="assigned-event-name"] + span');
      for (const name of Object.values(live)) await expect(date(name), name).toHaveCSS('color', look.brandText);
      for (const name of Object.values(quiet)) {
        await expect(date(name), name).toHaveCSS('color', look.muted);
        await expect(date(name), name).toHaveCSS('font-size', '14px');
      }
    });

    test('"Không tìm thấy Sự kiện này." (Sự kiện không được giao, BTC lạ): empty-state trong thẻ surface bo 24 hairline như thẻ không quyền', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page, world([eventMembership(EVENT_ID, SCANNER, { eventName: EVENT_NAME })]));
      const state = page.locator('[data-slot="empty-state"]');
      for (const url of [eventUrl(undefined, UNASSIGNED_EVENT_ID), eventUrl('don', EVENT_ID, OTHER_ORG_ID)]) {
        await page.goto(url);
        await expect(state).toContainText(EVENT_NOT_FOUND);
        await expect(state).toHaveCSS('background-color', look.surface);
        await expect(state).toHaveCSS('border-top-left-radius', '24px');
        await expect(state).toHaveCSS('box-shadow', new RegExp(`${look.border.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`));
      }
    });
  });
}

// Story 12.14-a: ô icon lịch của `assigned-event-card` (chỉ hiện từ `sm`, 640px) là ô nhỏ, bo `rounded.sm` 12 như ô logo
// BTC (DESIGN.md › Shapes), nền sunken như code; dưới `sm` ô vẫn ẩn.
const SUNKEN_1214A = { light: 'rgb(234, 234, 226)', dark: 'rgb(7, 8, 5)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('/btc của Thành viên: ô icon thẻ được giao 56×56 bo 12 nền sunken từ 640px; dưới 640px ẩn', async ({ page }) => {
      await page.setViewportSize({ width: 640, height: 844 });
      await openApi(
        page,
        world([
          eventMembership(EVENT_ID, MANAGER, { eventName: EVENT_NAME }),
          eventMembership(SECOND_EVENT_ID, SCANNER, {
            eventName: 'Giao lưu cờ chớp',
            organizationId: OTHER_ORG_ID,
            organizationName: OTHER_ORG_NAME,
          }),
        ]),
      );
      await page.goto('/btc');
      const cards = page.locator('[data-slot="assigned-event-card"]');
      await expect(cards).toHaveCount(2);
      const tile = cards.first().locator('> span[aria-hidden="true"]');
      await expect(tile).toBeVisible();
      await expect(tile).toHaveCSS('border-top-left-radius', '12px');
      await expect(tile).toHaveCSS('border-bottom-right-radius', '12px');
      await expect(tile).toHaveCSS('background-color', SUNKEN_1214A[scheme]);
      const b = (await tile.boundingBox())!;
      expect([Math.round(b.width), Math.round(b.height)]).toEqual([56, 56]);

      await page.setViewportSize({ width: 639, height: 844 });
      await expect(tile).toBeHidden();
    });
  });
}
