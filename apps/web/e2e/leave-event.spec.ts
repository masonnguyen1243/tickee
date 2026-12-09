import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, organization, ORG_ID, OTHER_ORG_ID } from './organizer-mock';

/*
 * Story 10.5-b: "Rời Sự kiện" ở menu tài khoản, với API giả chặn như api thật (Sự kiện đã rời → `403
 * EVENT_ACCESS_REVOKED`). Một Sự kiện được giao thì `Dialog` hỏi thẳng tên Sự kiện; nhiều Sự kiện thì chọn trong `Dialog`.
 * Xong: toast "Đã rời Sự kiện {tên}.", memberships tải lại, về trang đích `/btc`, và không bật `Dialog` "Owner đã thu hồi
 * quyền" cho lần tự rời. Owner không có mục này.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0a01-7abc-8def-0123456789ab';
const SECOND_EVENT_ID = '019a3b2c-0a02-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải cờ nhanh';
const SECOND_NAME = 'Giao lưu cờ chớp';
const VIEWER = ['orders.view'];
const CONSEQUENCE = 'Bạn sẽ không vào lại được trừ khi Owner khôi phục.';
const EMPTY_TITLE = 'Tài khoản này chưa thuộc ban tổ chức nào';
const REVOKED_TITLE = /Bạn không còn quyền ở Sự kiện/;

type Assigned = ReturnType<typeof eventMembership>;
type World = {
  owned: { organizationId: string; name: string }[];
  events: Assigned[];
  /** Sự kiện đã rời: mọi route của nó trả `403 EVENT_ACCESS_REVOKED`. */
  left: Set<string>;
  /** Lệnh rời kế tiếp trả lỗi này thay vì `204`. */
  leaveFails?: () => ReturnType<typeof apiError>;
  /** Chờ trước khi trả lời lệnh rời (để request khác của trang kịp nhận `403`). */
  leaveDelayMs: number;
  /** Số request (không tính SSE `…/live`, lỗi của nó không qua cache query) của Sự kiện đã rời bị trả `403 EVENT_ACCESS_REVOKED`. */
  revokedHits: number;
};

const world = (events: Assigned[], owned: World['owned'] = []): World => ({
  owned,
  events,
  left: new Set(),
  leaveDelayMs: 0,
  revokedHits: 0,
});

const eventDetail = (membership: Assigned) => ({
  id: membership.eventId,
  organizationId: membership.organizationId,
  slug: 'giai-co-nhanh-c4d5',
  name: membership.eventName,
  status: 'published',
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  endedManuallyAt: null,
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

function handlerOf(state: World, key: string): Handler | undefined {
  if (key === 'GET /me/memberships') {
    return () => memberships(state.owned.map((o) => ({ ...o, role: 'owner' })), state.events);
  }
  const [method, path] = key.split(' ') as [string, string];
  const leave = /^\/me\/events\/([^/]+)\/leave$/.exec(path);
  if (leave && method === 'POST') {
    return async () => {
      const eventId = leave[1]!;
      if (state.leaveFails) return state.leaveFails();
      if (!state.events.some((event) => event.eventId === eventId) && !state.left.has(eventId)) {
        return apiError(404, 'NOT_FOUND');
      }
      // Api đổi dòng thành `revoked` trước khi trả lời: request khác tới trong lúc này đã nhận 403.
      state.left.add(eventId);
      state.events = state.events.filter((event) => event.eventId !== eventId);
      if (state.leaveDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.leaveDelayMs));
      return { status: 204 };
    };
  }
  const eventRoute = /^\/orgs\/([^/]+)\/events\/([^/]+)(\/.*)?$/.exec(path);
  if (eventRoute) {
    const [, orgId, eventId, rest = ''] = eventRoute as unknown as [string, string, string, string | undefined];
    if (state.owned.some((o) => o.organizationId === orgId)) return undefined;
    if (state.left.has(eventId)) {
      return () => {
        if (!rest.endsWith('/live')) state.revokedHits += 1;
        return apiError(403, 'EVENT_ACCESS_REVOKED');
      };
    }
    const membership = state.events.find((event) => event.eventId === eventId);
    if (!membership) return () => apiError(403, 'NOT_A_MEMBER');
    if (method === 'GET' && rest === '') return () => ({ status: 200, body: eventDetail(membership) });
    return undefined;
  }
  const organizationRoot = /^\/orgs\/([^/]+)$/.exec(path);
  if (organizationRoot) {
    const owned = state.owned.find((o) => o.organizationId === organizationRoot[1]);
    return owned
      ? () => organization({ id: owned.organizationId, name: owned.name })
      : () => apiError(403, state.events.some((e) => e.organizationId === organizationRoot[1]) ? 'FORBIDDEN_ROLE' : 'NOT_A_MEMBER');
  }
  return undefined;
}

async function openApi(page: Page, state: World): Promise<Call[]> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const handlers = new Proxy({} as Record<string, Handler>, {
    get: (_target, key) => (typeof key === 'string' ? handlerOf(state, key) : undefined),
  });
  return mockOrganizerApi(page, handlers);
}

const eventUrl = (eventId = EVENT_ID, tab = 'tong-quan') => `/btc/${ORG_ID}/su-kien/${eventId}?tab=${tab}`;
const accountButton = (page: Page) => page.getByRole('button', { name: /^Tài khoản:/ });
const leaveItem = (page: Page) => page.getByRole('menuitem', { name: 'Rời Sự kiện' });
const dialog = (page: Page) => page.locator('[data-slot="leave-event-dialog"]');
const confirmButton = (page: Page) => dialog(page).getByRole('button', { name: 'Rời Sự kiện' });
const leaveCalls = (calls: Call[]) => calls.filter((call) => call.method === 'POST' && /\/leave$/.test(call.path));
const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);

/** Ghi lại mọi lần `Dialog` "Owner đã thu hồi quyền" xuất hiện trong DOM (kể cả thoáng qua). Gọi sau khi trang đã tải. */
async function watchRevokedDialog(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.exposeFunction('__sawRevokedDialog', (text: string) => void seen.push(text));
  await page.evaluate(() => {
    new MutationObserver(() => {
      const found = document.querySelector('[data-slot="event-access-revoked-dialog"]');
      if (found) (window as unknown as { __sawRevokedDialog: (t: string) => void }).__sawRevokedDialog(found.textContent ?? '');
    }).observe(document.body, { childList: true, subtree: true });
  });
  return seen;
}

async function openLeaveDialog(page: Page) {
  await accountButton(page).click();
  await leaveItem(page).click();
  await expect(dialog(page)).toBeVisible();
}

test('một Sự kiện được giao, đang mở Sự kiện đó: Dialog nêu tên Sự kiện và hệ quả; xác nhận → toast, về trang đích, không Dialog "Owner đã thu hồi quyền"; 320px không cuộn ngang', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  await page.setViewportSize({ width: 320, height: 640 });
  const calls = await openApi(page, state);
  await page.goto(eventUrl());
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  await openLeaveDialog(page);
  await expect(dialog(page).getByRole('heading', { name: `Rời Sự kiện ${EVENT_NAME}?` })).toBeVisible();
  await expect(dialog(page)).toContainText(CONSEQUENCE);
  // Một Sự kiện: không có danh sách chọn, có tên BTC; không có quyền Sửa Sự kiện thì không có câu về Google Sheets.
  await expect(dialog(page).getByRole('radio')).toHaveCount(0);
  await expect(dialog(page).locator('[data-slot="leave-event-organization"]')).toHaveText(`BTC: ${ORG_NAME}`);
  await expect(dialog(page).locator('[data-slot="leave-event-sheets-note"]')).toHaveCount(0);
  await noOverflow(page);

  // Esc đóng được khi chưa gửi lệnh.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await openLeaveDialog(page);
  // "Hủy" đóng, không gọi api.
  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(leaveCalls(calls)).toEqual([]);

  await openLeaveDialog(page);
  await confirmButton(page).click();
  await expect(page.getByText(`Đã rời Sự kiện ${EVENT_NAME}.`)).toBeVisible();
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  await expect(page.getByRole('heading', { name: REVOKED_TITLE })).toHaveCount(0);
  expect(leaveCalls(calls).map((call) => call.path)).toEqual([`/me/events/${EVENT_ID}/leave`]);
  // Không còn Sự kiện nào: menu tài khoản hết mục "Rời Sự kiện".
  await accountButton(page).click();
  await expect(leaveItem(page)).toHaveCount(0);
});

test('lệnh rời trả chậm, lần polling của trang Sự kiện nhận 403 EVENT_ACCESS_REVOKED trước: không bật Dialog thu hồi, không gọi GET /orgs/{id}; rời xong vẫn về trang đích', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  // Api đã đổi dòng thành `revoked` nhưng chưa trả lời: Tổng quan polling 10 giây (không có SSE) nhận 403 trong lúc chờ.
  state.leaveDelayMs = 12_000;
  const calls = await openApi(page, state);
  await page.goto(eventUrl());
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  const revokedDialogs = await watchRevokedDialog(page);

  await openLeaveDialog(page);
  await confirmButton(page).click();
  await expect.poll(() => state.revokedHits, { timeout: 15_000 }).toBeGreaterThan(0);
  // Toast của lần rời đã kiểm ở ca trên; ở đây chỉ chờ đích (toast tự tắt sau vài giây, máy chậm dễ lỡ).
  await page.waitForURL((url) => url.pathname === '/btc', { timeout: 30_000 });
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  expect(revokedDialogs).toEqual([]);
  // Khung không hỏi `GET /orgs/{id}` (route chỉ Owner) trong lúc chuyển trang.
  expect(calls.filter((call) => call.method === 'GET' && call.path === `/orgs/${ORG_ID}`)).toEqual([]);
});

test('nhiều Sự kiện được giao, ở trang đích: chọn trong Dialog rồi mới xác nhận được; rời xong danh sách còn Sự kiện kia → vào thẳng Sự kiện đó', async ({
  page,
}) => {
  const state = world([
    eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME }),
    eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: SECOND_NAME, organizationId: OTHER_ORG_ID, organizationName: 'Giải Chạy Bộ Sáng' }),
  ]);
  const calls = await openApi(page, state);
  await page.goto('/btc');
  await expect(page.locator('[data-slot="assigned-event-card"]')).toHaveCount(2);

  await openLeaveDialog(page);
  await expect(dialog(page).getByRole('heading', { name: 'Rời Sự kiện', exact: true })).toBeVisible();
  await expect(dialog(page)).toContainText('Chọn Sự kiện bạn muốn rời.');
  await expect(dialog(page).getByRole('radio')).toHaveCount(2);
  await expect(confirmButton(page)).toBeDisabled();
  // Mỗi dòng nêu tên Sự kiện và tên BTC.
  await expect(dialog(page).locator('[data-slot="leave-event-options"]')).toContainText('Giải Chạy Bộ Sáng');

  await dialog(page).getByRole('radio', { name: new RegExp(EVENT_NAME) }).check();
  await expect(dialog(page).getByRole('heading', { name: `Rời Sự kiện ${EVENT_NAME}?` })).toBeVisible();
  await expect(dialog(page)).toContainText(CONSEQUENCE);
  await confirmButton(page).click();
  await expect(page.getByText(`Đã rời Sự kiện ${EVENT_NAME}.`)).toBeVisible();
  expect(leaveCalls(calls).map((call) => call.path)).toEqual([`/me/events/${EVENT_ID}/leave`]);
  // Còn đúng một Sự kiện: trang đích vào thẳng tab đầu tiên có quyền của nó.
  await page.waitForURL(`**/btc/${OTHER_ORG_ID}/su-kien/${SECOND_EVENT_ID}?tab=tong-quan`);
  await expect(page.getByRole('heading', { name: SECOND_NAME, level: 1 })).toBeVisible();
});

test('nhiều Sự kiện, đang mở một Sự kiện: Dialog chọn sẵn Sự kiện đang mở; rời Sự kiện đang mở khi còn Sự kiện khác cùng BTC → về Sự kiện còn lại, không Dialog thu hồi', async ({
  page,
}) => {
  const state = world([
    eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME }),
    eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: SECOND_NAME }),
  ]);
  await openApi(page, state);
  await page.goto(eventUrl(SECOND_EVENT_ID));
  await expect(page.getByRole('heading', { name: SECOND_NAME, level: 1 })).toBeVisible();

  await openLeaveDialog(page);
  await expect(dialog(page).getByRole('radio', { name: new RegExp(SECOND_NAME) })).toBeChecked();
  await expect(dialog(page).getByRole('heading', { name: `Rời Sự kiện ${SECOND_NAME}?` })).toBeVisible();
  await confirmButton(page).click();
  await expect(page.getByText(`Đã rời Sự kiện ${SECOND_NAME}.`)).toBeVisible();
  await page.waitForURL(`**${eventUrl(EVENT_ID)}`);
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: REVOKED_TITLE })).toHaveCount(0);
});

test('lệnh rời lỗi: câu của api hiện trong Dialog, Dialog giữ mở, không toast, không chuyển trang; thử lại thì rời được', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  state.leaveFails = () => apiError(404, 'NOT_FOUND');
  await openApi(page, state);
  await page.goto(eventUrl());
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  await openLeaveDialog(page);
  await confirmButton(page).click();
  // Câu của api (API giả luôn trả "Lỗi giả lập").
  await expect(dialog(page).getByRole('alert')).toContainText('Lỗi giả lập');
  await expect(page.getByText(`Đã rời Sự kiện ${EVENT_NAME}.`)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(`/btc/${ORG_ID}/su-kien/${EVENT_ID}`);

  state.leaveFails = undefined;
  await confirmButton(page).click();
  await expect(page.getByText(`Đã rời Sự kiện ${EVENT_NAME}.`)).toBeVisible();
  await page.waitForURL((url) => url.pathname === '/btc');
});

test('Owner (không là thành viên Sự kiện nào): menu tài khoản không có "Rời Sự kiện"', async ({ page }) => {
  const state = world([], [{ organizationId: ORG_ID, name: ORG_NAME }]);
  await openApi(page, state);
  await page.goto(`/btc/${ORG_ID}`);
  await expect(page.getByRole('heading', { name: ORG_NAME, level: 1 })).toBeVisible();
  await accountButton(page).click();
  await expect(page.getByRole('menuitem', { name: 'Đổi mật khẩu' })).toBeVisible();
  await expect(leaveItem(page)).toHaveCount(0);
});

test('chỉ Soát vé (không có quyền dashboard): menu tài khoản vẫn có "Rời Sự kiện"; rời xong về trang đích', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, ['checkin.scan', 'checkin.lookup'], { eventName: EVENT_NAME })]);
  const calls = await openApi(page, state);
  await page.goto(`/btc/${ORG_ID}`);
  await expect(page.locator('[data-slot="assigned-event-card"]')).toHaveCount(1);
  await openLeaveDialog(page);
  await expect(dialog(page).getByRole('heading', { name: `Rời Sự kiện ${EVENT_NAME}?` })).toBeVisible();
  await confirmButton(page).click();
  await expect(page.getByText(`Đã rời Sự kiện ${EVENT_NAME}.`)).toBeVisible();
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  expect(leaveCalls(calls)).toHaveLength(1);
});

test('người có quyền Sửa Sự kiện: Dialog thêm câu về Google Sheets; chọn Sự kiện không có quyền đó thì câu mất', async ({ page }) => {
  const state = world([
    eventMembership(EVENT_ID, ['event.edit', 'orders.view'], { eventName: EVENT_NAME }),
    eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: SECOND_NAME }),
  ]);
  await openApi(page, state);
  await page.goto(eventUrl(EVENT_ID));
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  await openLeaveDialog(page);
  const note = dialog(page).locator('[data-slot="leave-event-sheets-note"]');
  await expect(note).toHaveText(
    'Nếu bạn là người kết nối Google Sheets của Sự kiện, việc ghi Sheet sẽ dừng cho tới khi có người kết nối lại.',
  );
  // Danh sách chọn là một radiogroup hợp lệ (không phải <ul>/<li>).
  await expect(dialog(page).getByRole('radiogroup', { name: 'Sự kiện muốn rời' }).getByRole('radio')).toHaveCount(2);
  await dialog(page).getByRole('radio', { name: new RegExp(SECOND_NAME) }).check();
  await expect(note).toHaveCount(0);
});

test('lệnh rời đang chạy: Esc không đóng Dialog, không gửi lệnh lần hai; xong mới về trang đích', async ({ page }) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  state.leaveDelayMs = 1_500;
  const calls = await openApi(page, state);
  await page.goto('/btc/' + ORG_ID);
  await expect(page.locator('[data-slot="assigned-event-card"]')).toHaveCount(1);
  await openLeaveDialog(page);
  await confirmButton(page).click();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Hủy' })).toBeDisabled();
  // Bấm lần hai vào nút đang gửi: bấm cưỡng bức (Playwright không chờ nút "sẵn sàng"), nút có thể đã biến mất khi rời xong.
  await confirmButton(page)
    .click({ force: true, timeout: 1_000 })
    .catch(() => undefined);
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  expect(leaveCalls(calls)).toHaveLength(1);
});

test('lệnh rời đã ghi ở server nhưng response không về (request bị ngắt): web hỏi lại memberships, coi như đã rời → toast, về trang đích, không Dialog thu hồi', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  await openApi(page, state);
  // Đăng ký sau nên chạy trước API giả chung: ghi nhận lần rời rồi ngắt kết nối.
  await page.route(`**/v1/me/events/${EVENT_ID}/leave`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    state.left.add(EVENT_ID);
    state.events = [];
    await route.abort('failed');
  });
  await page.goto(eventUrl());
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  const revokedDialogs = await watchRevokedDialog(page);

  await openLeaveDialog(page);
  await confirmButton(page).click();
  await expect(page.getByText(`Đã rời Sự kiện ${EVENT_NAME}.`)).toBeVisible();
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(page.getByText(EMPTY_TITLE)).toBeVisible();
  expect(revokedDialogs).toEqual([]);
});

test('lệnh rời lỗi rồi đóng Dialog: dấu tự rời đã gỡ, sau đó Owner thu hồi thật thì Dialog "Bạn không còn quyền" vẫn hiện', async ({
  page,
}) => {
  const state = world([eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME })]);
  state.leaveFails = () => apiError(500, 'INTERNAL_ERROR');
  await openApi(page, state);
  await page.goto(eventUrl());
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();

  await openLeaveDialog(page);
  await confirmButton(page).click();
  await expect(dialog(page).getByRole('alert')).toContainText('Lỗi giả lập');
  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog(page)).toHaveCount(0);

  // Owner thu hồi thật: request kế tiếp của trang (mở tab Đơn) nhận 403 EVENT_ACCESS_REVOKED.
  state.leaveFails = undefined;
  state.left.add(EVENT_ID);
  state.events = [];
  await page.getByRole('tab', { name: 'Đơn', exact: true }).click();
  const revoked = page.locator('[data-slot="event-access-revoked-dialog"]');
  await expect(revoked).toBeVisible();
  await expect(revoked.getByRole('heading', { name: `Bạn không còn quyền ở Sự kiện ${EVENT_NAME}.` })).toBeVisible();
});

test('hai Sự kiện cùng BTC, lệnh rời trả chậm, lần polling của Sự kiện đang mở nhận 403 EVENT_ACCESS_REVOKED trước: không Dialog thu hồi; rời xong về Sự kiện còn lại', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const state = world([
    eventMembership(EVENT_ID, VIEWER, { eventName: EVENT_NAME }),
    eventMembership(SECOND_EVENT_ID, VIEWER, { eventName: SECOND_NAME }),
  ]);
  state.leaveDelayMs = 12_000;
  await openApi(page, state);
  await page.goto(eventUrl(SECOND_EVENT_ID));
  await expect(page.getByRole('heading', { name: SECOND_NAME, level: 1 })).toBeVisible();
  const revokedDialogs = await watchRevokedDialog(page);

  await openLeaveDialog(page);
  await confirmButton(page).click();
  // Tổng quan polling 10 giây (không có SSE): request của Sự kiện vừa rời nhận 403 trong lúc lệnh rời chưa trả về.
  await expect.poll(() => state.revokedHits, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForURL(`**${eventUrl(EVENT_ID)}`, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: EVENT_NAME, level: 1 })).toBeVisible();
  expect(revokedDialogs).toEqual([]);
});
