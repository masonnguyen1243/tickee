import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, PHONE, USER_ID } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, organization, ORG_ID, OTHER_ORG_ID } from './organizer-mock';

/*
 * Trang Thành viên với API giả: dòng Owner (Story 10.1) và bảng chỉ đọc "ai đang ở Sự kiện nào" (Story 10.5-c): mỗi Sự
 * kiện có thành viên một thẻ với từng người, bộ quyền, trạng thái và link sang tab Thành viên của Sự kiện; không có thao
 * tác nào trên trang. Và `Dialog` khi BTC trả `NOT_A_MEMBER` giữa phiên.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const OTHER_NAME = 'Giải Chạy Bộ Sáng';
const base = `/btc/${ORG_ID}`;
const MEMBERS_PATH = `${base}/thanh-vien`;
const EVENT_MEMBERS_HINT = 'Mời người vào từng Sự kiện ở tab Thành viên của Sự kiện.';
const NO_EVENT_MEMBERS = 'Chưa có thành viên ở Sự kiện nào.';
const BOARD_PATH = `/orgs/${ORG_ID}/event-members`;
const EVENT_A = '019a3b2c-0e0a-7abc-8def-0123456789ab';
const EVENT_B = '019a3b2c-0e0b-7abc-8def-0123456789ab';
const MANAGER = ['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'];
const SCANNER = ['checkin.scan', 'checkin.lookup'];

type BoardMember = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  permissions: string[];
  invitedVia: 'email' | 'link';
  joinedAt: string;
  status: 'active' | 'revoked';
  left: boolean;
};
type BoardEvent = { eventId: string; eventName: string; status: string; ended: boolean; members: BoardMember[] };

const boardMember = (n: number, overrides: Partial<BoardMember> = {}): BoardMember => ({
  id: `019a3b2c-0c00-7abc-8def-${String(n).padStart(12, '0')}`,
  name: 'Trần Thị Bình',
  email: 'binh@vidu.vn',
  phone: '0901234567',
  permissions: MANAGER,
  invitedVia: 'email',
  joinedAt: '2026-12-01T10:04:00+07:00',
  status: 'active',
  left: false,
  ...overrides,
});

/** Bảng mẫu: Sự kiện mới nhất trước (như api), đủ ba trạng thái và một người chỉ có số điện thoại. */
const BOARD: BoardEvent[] = [
  {
    eventId: EVENT_B,
    eventName: 'Đêm nhạc Mùa Thu',
    status: 'published',
    ended: false,
    members: [
      boardMember(1),
      boardMember(2, { name: null, email: null, phone: '0912345678', permissions: SCANNER, invitedVia: 'link' }),
    ],
  },
  {
    eventId: EVENT_A,
    eventName: 'Giải chạy Hà Nội 2026',
    status: 'published',
    ended: true,
    members: [
      boardMember(3, { name: 'Lê Văn An', email: 'an@vidu.vn', permissions: ['orders.view', 'review_queue.handle'], status: 'revoked' }),
      boardMember(4, { name: 'Phạm Chi', email: 'chi@vidu.vn', permissions: SCANNER, status: 'revoked', left: true }),
    ],
  },
];

type Member = { id: string; userId: string; role: 'owner'; email: string; phone: string | null; name: string; joinedAt: string };

const owner = (overrides: Partial<Member> = {}): Member => ({
  id: '019a3b2c-0001-7abc-8def-0123456789ab',
  userId: USER_ID,
  role: 'owner',
  email: EMAIL,
  phone: PHONE,
  name: '',
  joinedAt: CONSENTED,
  ...overrides,
});

/**
 * Mở trang Thành viên với API giả: `GET …/members` trả `members` (chỉ Owner), `GET …/event-members` trả bảng `board`
 * (mặc định chưa có ai ở Sự kiện nào).
 */
async function openMembers(page: Page, members: Member[] = [owner()], board: BoardEvent[] = []) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/members`]: () => ({ status: 200, body: { members } }),
    [`GET ${BOARD_PATH}`]: () => ({ status: 200, body: { events: board } }),
  });
  await page.goto(MEMBERS_PATH);
  await expect(page.getByRole('heading', { name: 'Thành viên', level: 1 })).toBeVisible();
  return calls;
}

const memberRows = (page: Page) => page.locator('[data-slot="member-row"]');
const board = (page: Page) => page.locator('[data-slot="event-members-board"]');
const boardEvents = (page: Page) => page.locator('[data-slot="board-event"]');
const boardRows = (scope: ReturnType<Page['locator']>) => scope.locator('[data-slot="board-member-row"]');
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('chưa có ai ở Sự kiện nào: dòng Owner không nút nào; empty-state "Chưa có thành viên ở Sự kiện nào."; không còn mời Admin, lời mời chờ, chuyển quyền; không cuộn ngang', async ({
  page,
}) => {
  const calls = await openMembers(page);
  await expect(memberRows(page)).toHaveCount(1);
  await expect(memberRows(page).first()).toContainText(EMAIL);
  await expect(memberRows(page).first()).toContainText('Owner');
  await expect(memberRows(page).first().getByRole('button')).toHaveCount(0);

  const hint = board(page).locator('[data-slot="empty-state"]');
  await expect(hint).toContainText(NO_EVENT_MEMBERS);
  await expect(hint).toContainText(EVENT_MEMBERS_HINT);
  await expect(boardEvents(page)).toHaveCount(0);
  await expect(hint.getByRole('button')).toHaveCount(0);
  await expect(hint.getByRole('link')).toHaveCount(0);

  // Ba thao tác đã gỡ: không form mời, không danh sách lời mời chờ, không mục chuyển quyền.
  const main = page.getByRole('main');
  await expect(main.getByRole('textbox')).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'Mời', exact: true })).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Mời Admin' })).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Lời mời đang chờ' })).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Chuyển quyền Owner' })).toHaveCount(0);
  await expect(page.locator('[data-slot="invitation-row"]')).toHaveCount(0);
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('bảng "ai đang ở Sự kiện nào": mỗi Sự kiện một thẻ theo thứ tự api trả, kèm trạng thái Sự kiện, từng người (tên, email hoặc số điện thoại, bộ quyền, trạng thái) và link sang tab Thành viên; chỉ đọc', async ({
  page,
}) => {
  const calls = await openMembers(page, [owner()], BOARD);
  await expect(board(page).getByRole('heading', { name: 'Thành viên theo Sự kiện' })).toBeVisible();
  await expect(boardEvents(page)).toHaveCount(2);
  await expect(board(page).locator('[data-slot="empty-state"]')).toHaveCount(0);

  const first = boardEvents(page).nth(0);
  await expect(first.getByRole('heading', { name: 'Đêm nhạc Mùa Thu' })).toBeVisible();
  await expect(first).toContainText('Đang mở bán');
  await expect(first.locator('[data-slot="board-event-summary"]')).toHaveText('2 đang hoạt động · 2 người');
  await expect(first.getByRole('link', { name: 'Quản lý thành viên của Đêm nhạc Mùa Thu' })).toHaveAttribute(
    'href',
    `${base}/su-kien/${EVENT_B}?tab=thanh-vien`,
  );
  const binh = boardRows(first).nth(0);
  await expect(binh.locator('[data-slot="board-member-name"]')).toHaveText('Trần Thị Bình');
  await expect(binh.locator('[data-slot="board-member-contact"]')).toHaveText('binh@vidu.vn');
  await expect(binh.locator('[data-slot="board-member-permissions"]')).toHaveText('Quản lý Sự kiện');
  await expect(binh).toContainText('Đang hoạt động');
  // Tài khoản chỉ có số điện thoại (vào bằng link soát vé): dòng chính là số điện thoại.
  const phoneOnly = boardRows(first).nth(1);
  await expect(phoneOnly.locator('[data-slot="board-member-name"]')).toHaveText('0912345678');
  await expect(phoneOnly.locator('[data-slot="board-member-contact"]')).toHaveCount(0);
  await expect(phoneOnly.locator('[data-slot="board-member-permissions"]')).toHaveText('Soát vé');

  const second = boardEvents(page).nth(1);
  await expect(second.getByRole('heading', { name: 'Giải chạy Hà Nội 2026' })).toBeVisible();
  await expect(second).toContainText('Đã kết thúc');
  await expect(second.locator('[data-slot="board-event-summary"]')).toHaveText('0 đang hoạt động · 2 người');
  await expect(boardRows(second).nth(0)).toContainText('Lê Văn An');
  await expect(boardRows(second).nth(0)).toContainText('Xem Đơn');
  await expect(boardRows(second).nth(0)).toContainText('Xử lý "Cần xử lý"');
  await expect(boardRows(second).nth(0)).toContainText('Đã thu hồi');
  await expect(boardRows(second).nth(1)).toContainText('Phạm Chi');
  await expect(boardRows(second).nth(1)).toContainText('Đã rời');

  // Chỉ đọc: không nút, không ô nhập; thao tác duy nhất là link sang tab Thành viên của từng Sự kiện.
  await expect(board(page).getByRole('button')).toHaveCount(0);
  await expect(board(page).getByRole('textbox')).toHaveCount(0);
  await expect(board(page).getByRole('link')).toHaveCount(2);
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
});

test('link của một Sự kiện trong bảng mở tab Thành viên của Sự kiện đó', async ({ page }) => {
  await openMembers(page, [owner()], BOARD);
  await boardEvents(page).nth(1).getByRole('link', { name: /^Quản lý thành viên/ }).click();
  await page.waitForURL(`**/btc/${ORG_ID}/su-kien/${EVENT_A}?tab=thanh-vien`);
});

test('320px: bảng với tên Sự kiện, tên và email dài, nhiều quyền không làm cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const long: BoardEvent = {
    eventId: EVENT_A,
    eventName: 'Hội nghị Thường niên Cộng đồng Người làm Sự kiện Việt Nam lần thứ Mười Hai tại Thành phố Hồ Chí Minh',
    status: 'hidden',
    ended: false,
    members: [
      boardMember(1, {
        name: 'Nguyễn Thị Phương Thảo Hoàng Lê Minh Châu',
        email: 'nguyen.thi.phuong.thao.hoang.le.minh.chau.2026@congty-to-chuc-su-kien-rat-dai.vn',
        permissions: ['event.edit', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'],
      }),
      boardMember(2, { name: null, email: null, phone: null, status: 'revoked' }),
    ],
  };
  await openMembers(page, [owner()], [long]);
  await expect(boardRows(boardEvents(page).first())).toHaveCount(2);
  await expect(boardRows(boardEvents(page).first()).nth(1)).toContainText('Tài khoản đã xóa');
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const link = boardEvents(page).first().getByRole('link');
  const box = (await link.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
});

test('bảng tải lỗi: banner riêng kèm "Thử lại", dòng Owner vẫn hiện', async ({ page }) => {
  let failing = true;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/members`]: () => ({ status: 200, body: { members: [owner()] } }),
    [`GET ${BOARD_PATH}`]: () => (failing ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: { events: BOARD } }),
  });
  await page.goto(MEMBERS_PATH);
  const banner = page.locator('[data-slot="status-banner"]').filter({ hasText: 'Chưa tải được thành viên theo Sự kiện' });
  await expect(banner).toBeVisible();
  await expect(memberRows(page)).toHaveCount(1);
  failing = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(boardEvents(page)).toHaveCount(2);
  await expect(banner).toHaveCount(0);
});

test('Thành viên Sự kiện mở trang Thành viên của BTC: empty-state "Chỉ Owner", không gọi api của trang', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships([], [eventMembership(EVENT_A, MANAGER, { organizationId: ORG_ID, organizationName: ORG_NAME })]),
  });
  await page.goto(MEMBERS_PATH);
  await expect(page.getByText('Chỉ Owner xem được mục này.')).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  expect(calls.filter((c) => c.path === BOARD_PATH || c.path === `/orgs/${ORG_ID}/members`)).toEqual([]);
});

test('Owner không có email: hiện tên và số điện thoại', async ({ page }) => {
  await openMembers(page, [owner({ email: '', name: 'Lê Dũng' })]);
  const row = memberRows(page).filter({ hasText: 'Lê Dũng' });
  await expect(row.locator('[data-slot="member-primary"]')).toHaveText('Lê Dũng');
  await expect(row.locator('[data-slot="member-secondary"]')).toHaveText(PHONE);
  await expect(row).not.toContainText('@');
  await expect(row).toContainText('Owner');
});

test('chưa tải được danh sách Owner: banner "Thử lại" tải lại; bảng theo Sự kiện vẫn hiện', async ({ page }) => {
  let failing = true;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/members`]: () =>
      failing ? apiError(500, 'INTERNAL_ERROR') : { status: 200, body: { members: [owner()] } },
  });
  await page.goto(MEMBERS_PATH);
  await expect(page.getByText('Chưa tải được danh sách thành viên')).toBeVisible();
  await expect(page.getByText(NO_EVENT_MEMBERS)).toBeVisible();
  failing = false;
  await page.getByRole('main').getByRole('button', { name: 'Thử lại' }).click();
  await expect(memberRows(page)).toHaveCount(1);
  await expect(page.getByText('Chưa tải được danh sách thành viên')).toHaveCount(0);
});

/** Owner đang ở dashboard; `removeAndRefetch()` bật thì API trả NOT_A_MEMBER cho BTC này (không còn là thành viên). */
async function openThenLoseAccess(page: Page, remaining: { organizationId: string; name: string; role: string }[]) {
  let removed = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => (removed ? apiError(403, 'NOT_A_MEMBER') : organization()),
    [`GET /orgs/${OTHER_ORG_ID}`]: () => organization({ id: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' }),
    'GET /me/memberships': () =>
      memberships(removed ? remaining : [{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }, ...remaining]),
  });
  await page.goto(base);
  await expect(page.getByRole('heading', { name: ORG_NAME })).toBeVisible();
  return {
    calls,
    /** Mất quyền rồi request kế tiếp (tải lại BTC khi quay lại tab sau `staleTime`) nhận NOT_A_MEMBER. */
    async removeAndRefetch() {
      removed = true;
      await page.clock.setFixedTime(Date.now() + 60_000);
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    },
  };
}

// Story 10.5-a: Owner chỉ mất BTC khi người được mời nhận quyền Owner; `Dialog` nêu đúng việc đó.
const removedDialog = (page: Page) => page.getByRole('dialog', { name: `${ORG_NAME} đã có Owner mới.` });

test('BTC trả NOT_A_MEMBER giữa phiên: Dialog không đóng được; "Đồng ý" → BTC đầu tiên còn lại', async ({ page }) => {
  const session = await openThenLoseAccess(page, [{ organizationId: OTHER_ORG_ID, name: OTHER_NAME, role: 'owner' }]);
  await session.removeAndRefetch();

  await expect(removedDialog(page)).toBeVisible();
  await expect(removedDialog(page).getByRole('button', { name: 'Đóng' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await expect(removedDialog(page)).toBeVisible();

  await removedDialog(page).getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL(`**/btc/${OTHER_ORG_ID}`);
  await expect(page.getByRole('heading', { name: OTHER_NAME })).toBeVisible();
  await expect(removedDialog(page)).toHaveCount(0);
});

test('BTC trả NOT_A_MEMBER giữa phiên, không còn BTC nào: "Đồng ý" → trạng thái "chưa thuộc ban tổ chức nào"', async ({
  page,
}) => {
  const session = await openThenLoseAccess(page, []);
  await session.removeAndRefetch();
  await removedDialog(page).getByRole('button', { name: 'Đồng ý' }).click();
  await page.waitForURL((url) => url.pathname === '/btc');
  await expect(page.getByText('Tài khoản này chưa thuộc ban tổ chức nào')).toBeVisible();
  await expect(page.getByText(/Tạo BTC/)).toHaveCount(0);
  await expect(removedDialog(page)).toHaveCount(0);
});

test('mở BTC lần đầu đã không có quyền: giữ empty-state, không có Dialog', async ({ page }) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page, { [`GET /orgs/${OTHER_ORG_ID}`]: () => apiError(403, 'NOT_A_MEMBER') });
  await page.goto(`/btc/${OTHER_ORG_ID}`);
  await expect(page.getByText('Bạn không có quyền xem BTC này.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
