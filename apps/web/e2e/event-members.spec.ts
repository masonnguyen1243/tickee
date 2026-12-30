import type { Page, Request } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler, type Reply } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, 11.3, chỉ Owner). API giả có trạng thái, luật như server: `GET …/members` trả
 * thành viên theo lúc vào; `GET /orgs/:id/member-accounts` trả Tài khoản Thành viên của BTC; `POST …/members` gán
 * `{username, permissions}` (không cần xác nhận lại, 11/12/2026: header `X-Reauth-Token` chỉ được ghi lại để kiểm web không
 * gửi; tài khoản lạ → 404 MEMBER_ACCOUNT_NOT_FOUND; dòng `active` khác tập → 409 EVENT_MEMBER_ASSIGNED kèm
 * `details.memberId`; dòng `revoked` → khôi phục với tập mới, 200; mới → 201); `PATCH …/members/:id` đổi tập quyền (dòng
 * `revoked` → 409 EVENT_MEMBER_REVOKED); `POST …/members/:id/{revoke,restore}` trả 204 (lạ →
 * 404 NOT_FOUND). Story 11.4: Sự kiện đã kết thúc (hoặc đã hủy) → quyền Soát vé đã hết; quá 30 ngày ân hạn → mọi quyền
 * đã hết; gán / khôi phục cấp quyền đã hết → 409 EVENT_ACCESS_WINDOW_CLOSED; danh sách kèm `accessEndsAt`, `expired`. Ca
 * nhìn từ api thật ở test tích hợp api.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải chạy Hà Nội 2026';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const membersTab = `${base}?tab=thanh-vien`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const membersPath = `${eventPath}/members`;
const FAR_END = '2099-11-16T23:59:59+07:00';

const MANAGER = ['event.edit', 'event.lifecycle', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'];
const SCANNER = ['checkin.scan', 'checkin.lookup'];
const DAY_MS = 24 * 60 * 60 * 1000;
/** Story 11.4: "Kết thúc" hôm qua (còn ân hạn) và 40 ngày trước (quá ân hạn), theo đồng hồ thật của trình duyệt. */
const ENDED_YESTERDAY = new Date(Date.now() - DAY_MS).toISOString();
const ENDED_LONG_AGO = new Date(Date.now() - 40 * DAY_MS).toISOString();

type Member = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  username: string | null;
  displayName: string | null;
  accountStatus: 'active' | 'disabled' | null;
  permissions: string[];
  joinedAt: string;
  status: 'active' | 'revoked';
};
type Account = {
  id: string;
  username: string;
  displayName: string;
  status: 'active' | 'disabled' | 'sign_in_locked';
  events: { id: string; name: string }[];
  lastSignedInAt: string | null;
};
type State = {
  status: 'published' | 'cancelled';
  endedManuallyAt: string | null;
  members: Member[];
  accounts: Account[];
  created: number;
  failAssign?: boolean;
  failAction?: boolean;
  failList?: boolean;
  holdAssign?: Promise<void>;
  /** `GET /orgs/:id/member-accounts` chờ tới khi promise xong. */
  holdAccounts?: Promise<void>;
  /** `X-Reauth-Token` của từng lệnh ghi lên `…/members`, theo thứ tự (luôn `null`: web không còn gửi). */
  reauthHeaders: (string | null)[];
};

const memberId = (n: number) => `019a3b2c-0c00-7abc-8def-${String(n).padStart(12, '0')}`;
const accountId = (n: number) => `019a3b2c-0a00-7abc-8def-${String(n).padStart(12, '0')}`;
const account = (n: number, overrides: Partial<Account> = {}): Account => ({
  id: accountId(n),
  username: `clbcovua.tv${n}`,
  displayName: `Thành viên ${n}`,
  status: 'active',
  events: [],
  lastSignedInAt: null,
  ...overrides,
});

const AN = account(1, { username: 'clbcovua.an', displayName: 'An Nguyễn' });
const BINH_ACCOUNT = account(2, { username: 'clbcovua.binh', displayName: 'Bình Trần' });
const CHI = account(3, { username: 'clbcovua.chi', displayName: 'Chi Lê', status: 'disabled' });

const BINH: Member = {
  id: memberId(1),
  name: null,
  email: null,
  phone: null,
  username: BINH_ACCOUNT.username,
  displayName: BINH_ACCOUNT.displayName,
  accountStatus: 'active',
  permissions: MANAGER,
  joinedAt: '2026-12-01T10:04:00+07:00',
  status: 'active',
};
/** Dòng của Tài khoản Tickee (dữ liệu lệch; migration 0063 đã xóa những dòng như vậy, giữ để kiểm cách hiện). */
const CUONG: Member = {
  id: memberId(2),
  name: null,
  email: null,
  phone: '0912345678',
  username: null,
  displayName: null,
  accountStatus: null,
  permissions: SCANNER,
  joinedAt: '2026-12-02T11:30:00+07:00',
  status: 'revoked',
};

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

/** Cửa sổ quyền như api (Story 11.4): mốc kết thúc, hết ân hạn, quyền đã hết của một tập. */
const accessEndOf = (state: State) => state.endedManuallyAt ?? FAR_END;
const graceEndOf = (state: State) => new Date(Date.parse(accessEndOf(state)) + 30 * DAY_MS).toISOString();
const ended = (state: State) => state.status === 'cancelled' || state.endedManuallyAt !== null;
const expiredIn = (state: State, permissions: string[]): string[] =>
  Date.parse(graceEndOf(state)) <= Date.now() ? permissions : ended(state) ? permissions.filter((p) => SCANNER.includes(p)) : [];
const withWindow = (state: State, member: Member) => {
  const onlyScanner = member.permissions.every((p) => SCANNER.includes(p));
  return {
    ...member,
    accessEndsAt: onlyScanner ? accessEndOf(state) : graceEndOf(state),
    expired: expiredIn(state, member.permissions).length === member.permissions.length,
  };
};
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((p) => b.includes(p));

async function openApi(page: Page, initial: Partial<Omit<State, 'reauthHeaders'>> = {}) {
  const state: State = {
    status: 'published',
    endedManuallyAt: null,
    created: 0,
    accounts: [AN, BINH_ACCOUNT, CHI],
    ...initial,
    members: (initial.members ?? []).map((m) => ({ ...m })),
    reauthHeaders: [],
  };
  const recordReauth = (request: Request) => {
    state.reauthHeaders.push(request.headers()['x-reauth-token'] ?? null);
  };
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state) }),
    // Tạo Tài khoản Thành viên ngay tại tab (29/12/2026): thêm vào danh sách của BTC và trả tài khoản mới.
    [`POST /orgs/${ORG_ID}/member-accounts`]: (request): Reply => {
      const body = request.postDataJSON() as { name: string; displayName: string };
      const next = account(state.accounts.length + 100, { username: `clbcovua.${body.name}`, displayName: body.displayName });
      state.accounts.push(next);
      return { status: 201, body: next };
    },
    [`GET /orgs/${ORG_ID}/member-accounts`]: async () => {
      if (state.holdAccounts) await state.holdAccounts;
      return {
        status: 200,
        body: { prefix: 'clbcovua', count: state.accounts.length, limit: 200, accounts: state.accounts },
      };
    },
    [`GET ${membersPath}`]: () =>
      state.failList
        ? apiError(500, 'INTERNAL_ERROR')
        : { status: 200, body: { members: state.members.map((m) => withWindow(state, m)) } },
    [`POST ${membersPath}`]: async (request) => {
      if (state.holdAssign) await state.holdAssign;
      if (state.failAssign) return apiError(500, 'INTERNAL_ERROR');
      const body = request.postDataJSON() as { username: string; permissions: string[] };
      recordReauth(request);
      const target = state.accounts.find((a) => a.username === body.username);
      if (!target) return apiError(404, 'MEMBER_ACCOUNT_NOT_FOUND');
      const closed = expiredIn(state, body.permissions)[0];
      if (closed) return apiError(409, 'EVENT_ACCESS_WINDOW_CLOSED', { permission: closed });
      const existing = state.members.find((m) => m.username === body.username);
      if (existing?.status === 'active') {
        if (!sameSet(existing.permissions, body.permissions)) {
          return apiError(409, 'EVENT_MEMBER_ASSIGNED', { memberId: existing.id });
        }
        return { status: 200, body: existing };
      }
      if (existing) {
        existing.status = 'active';
        existing.permissions = body.permissions;
        return { status: 200, body: existing };
      }
      state.created += 1;
      const member: Member = {
        id: memberId(100 + state.created),
        name: null,
        email: null,
        phone: null,
        username: target.username,
        displayName: target.displayName,
        accountStatus: target.status === 'disabled' ? 'disabled' : 'active',
        permissions: body.permissions,
        joinedAt: '2026-12-08T09:00:00+07:00',
        status: 'active',
      };
      state.members.push(member);
      return { status: 201, body: member };
    },
  };
  const memberRoutes = (id: string) => {
    handlers[`PATCH ${membersPath}/${id}`] = (request): Reply => {
      if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
      const permissions = (request.postDataJSON() as { permissions: string[] }).permissions;
      recordReauth(request);
      const member = state.members.find((m) => m.id === id);
      if (!member) return apiError(404, 'NOT_FOUND');
      if (member.status === 'revoked') return apiError(409, 'EVENT_MEMBER_REVOKED');
      member.permissions = permissions;
      return { status: 204 };
    };
    for (const action of ['revoke', 'restore'] as const) {
      handlers[`POST ${membersPath}/${id}/${action}`] = (): Reply => {
        if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
        const member = state.members.find((m) => m.id === id);
        if (!member) return apiError(404, 'NOT_FOUND');
        const closed = action === 'restore' ? expiredIn(state, member.permissions)[0] : undefined;
        if (closed) return apiError(409, 'EVENT_ACCESS_WINDOW_CLOSED', { permission: closed });
        member.status = action === 'revoke' ? 'revoked' : 'active';
        return { status: 204 };
      };
    }
  };
  // Route theo từng thành viên có lúc mở trang và mọi id api giả có thể cấp sau (kể cả sau đó bị gỡ: → 404).
  for (const { id } of state.members) memberRoutes(id);
  for (let n = 101; n <= 105; n += 1) memberRoutes(memberId(n));
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
  });
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, state, identityCalls };
}

const assignCard = (page: Page) => page.locator('[data-slot="event-member-assign"]');
const accountPicker = (page: Page) => assignCard(page).getByRole('combobox', { name: 'Tài khoản', exact: true });
const assignButton = (page: Page) => assignCard(page).getByRole('button', { name: /^Gán( Đang xử lý)?$/ });
const bundle = (scope: ReturnType<Page['locator']>, name: string) => scope.getByRole('radio', { name: new RegExp(`^${name}`) });
const memberRows = (page: Page) => page.locator('[data-slot="event-member-row"]');
const assignPosts = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path === membersPath);
const reauthCalls = (calls: Call[]) => calls.filter((c) => c.path === '/identity/reauth');
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Mở ô chọn và chọn mục có tên hiển thị `name`. */
async function pickAccount(page: Page, name: string) {
  await accountPicker(page).click();
  await page.getByRole('option', { name: new RegExp(name) }).click();
}

test('tab "Thành viên" đứng ngay sau "Check-in"; chưa gán ai → empty-state; form gán mặc định bộ "Quản lý Sự kiện"; không còn form mời email', async ({
  page,
}) => {
  await openApi(page);
  await page.goto(membersTab);
  const tabs = page.getByRole('tablist', { name: 'Mục của Sự kiện' }).getByRole('tab');
  await expect(tabs).toHaveText(['Tổng quan', 'Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Thành viên', 'Cài đặt']);
  await expect(page.getByRole('tab', { name: 'Thành viên' })).toHaveAttribute('aria-selected', 'true');
  const empty = page.locator('[data-slot="event-members-empty"]');
  await expect(empty).toContainText('Chưa gán ai vào Sự kiện này.');
  // BTC đã có tài khoản: không có link tạo.
  await expect(empty.getByRole('link', { name: 'Tạo Tài khoản Thành viên' })).toHaveCount(0);
  await expect(bundle(assignCard(page), 'Quản lý Sự kiện')).toBeChecked();
  await expect(assignCard(page).getByRole('group', { name: 'Quyền tùy chọn' })).toHaveCount(0);
  await expect(page.getByLabel('Email', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gửi lời mời' })).toHaveCount(0);
  await expect(page.locator('[data-slot="event-invitation-row"]')).toHaveCount(0);
});

test('BTC chưa có Tài khoản Thành viên: empty-state có nút "Tạo Tài khoản Thành viên" mở hộp tạo ngay tại tab; tạo xong thì form gán hiện ra với tài khoản mới chọn sẵn', async ({
  page,
}) => {
  await openApi(page, { accounts: [] });
  await page.goto(membersTab);
  const empty = page.locator('[data-slot="event-members-empty"]');
  await expect(empty.getByRole('link')).toHaveCount(0);
  await empty.getByRole('button', { name: 'Tạo Tài khoản Thành viên' }).click();
  const dialog = page.locator('[data-slot="member-account-form"]');
  await expect(dialog.getByRole('heading', { name: 'Tạo tài khoản' })).toBeVisible();
  await dialog.getByLabel('Phần tên').fill('lan');
  await dialog.getByLabel('Tên hiển thị').fill('Nguyễn Lan');
  await dialog.getByLabel('Mật khẩu', { exact: true }).fill('Matkhau@123');
  await dialog.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Đã tạo clbcovua.lan' })).toBeVisible();
  // Vẫn ở tab Thành viên của Sự kiện, không sang trang Thành viên của BTC.
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(membersTab);
  await dialog.getByRole('button', { name: 'Sao chép tên đăng nhập' }).click();
  await dialog.getByRole('button', { name: 'Xong' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(assignCard(page)).toBeVisible();
  await expect(assignCard(page).getByRole('combobox')).toContainText('Nguyễn Lan');
});

test('form gán có nút "Tạo Tài khoản Thành viên" cạnh ô Tài khoản: tạo xong chọn sẵn tài khoản mới, bấm "Gán" là gán được', async ({
  page,
}) => {
  const { state } = await openApi(page);
  await page.goto(membersTab);
  const create = assignCard(page).locator('[data-slot="event-member-create-account"]');
  await expect(create).toHaveText('Tạo Tài khoản Thành viên');
  await create.click();
  const dialog = page.locator('[data-slot="member-account-form"]');
  // BTC đã có tiền tố: không hỏi lại.
  await expect(dialog.getByLabel('Tiền tố tên đăng nhập')).toHaveCount(0);
  await dialog.getByLabel('Phần tên').fill('dung');
  await dialog.getByLabel('Tên hiển thị').fill('Dung Phạm');
  await dialog.getByLabel('Mật khẩu', { exact: true }).fill('Matkhau@123');
  await dialog.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Đã tạo clbcovua.dung' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Sao chép tên đăng nhập' }).click();
  await dialog.getByRole('button', { name: 'Xong' }).click();
  await expect(assignCard(page).getByRole('combobox')).toContainText('Dung Phạm');
  // Đóng hộp thì focus về ô "Tài khoản" của form gán.
  await expect(assignCard(page).getByRole('combobox')).toBeFocused();
  await assignCard(page).getByRole('button', { name: 'Gán', exact: true }).click();
  await expect(page.locator('[data-slot="event-member-row"]')).toHaveCount(1);
  expect(state.members.map((m) => m.username)).toEqual(['clbcovua.dung']);
});

test('BTC chưa có Tài khoản Thành viên nhưng còn dòng cũ: nút "Tạo Tài khoản Thành viên" ở chỗ form gán mở hộp tạo, không có ô chọn', async ({
  page,
}) => {
  await openApi(page, { accounts: [], members: [CUONG] });
  await page.goto(membersTab);
  await expect(page.locator('[data-slot="event-member-row"]')).toHaveCount(1);
  const noAccounts = page.locator('[data-slot="member-assign-no-accounts"]');
  await expect(noAccounts.getByRole('link')).toHaveCount(0);
  await noAccounts.getByRole('button', { name: 'Tạo Tài khoản Thành viên' }).click();
  await expect(page.locator('[data-slot="member-account-form"]').getByRole('heading', { name: 'Tạo tài khoản' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(assignCard(page)).toHaveCount(0);
  await expect(page.locator('[data-slot="event-members-empty"]')).toHaveCount(0);
});

test('danh sách tài khoản đang tải: skeleton ở chỗ form gán; tải xong → form gán', async ({ page }) => {
  let release = () => {};
  await openApi(page, { members: [CUONG], holdAccounts: new Promise<void>((resolve) => (release = resolve)) });
  await page.goto(membersTab);
  await expect(page.locator('[data-slot="event-member-row"]')).toHaveCount(1);
  const skeleton = page.locator('[data-slot="member-assign-skeleton"]');
  await expect(skeleton).toBeVisible();
  await expect(skeleton).toHaveAttribute('aria-busy', 'true');
  await expect(assignCard(page)).toHaveCount(0);
  release();
  await expect(assignCard(page)).toBeVisible();
  await expect(skeleton).toHaveCount(0);
});

test('gán bộ "Soát vé": không hỏi mật khẩu, POST {username, permissions}, toast, hàng mới hiện tên hiển thị và tên đăng nhập; không gửi lặp', async ({
  page,
}) => {
  let release = () => {};
  const { calls, state } = await openApi(page, { holdAssign: new Promise<void>((resolve) => (release = resolve)) });
  await page.goto(membersTab);
  await pickAccount(page, 'An Nguyễn');
  await expect(accountPicker(page)).toHaveText(/An Nguyễn · clbcovua\.an/);
  await bundle(assignCard(page), 'Soát vé').check();
  await assignButton(page).click();
  await expect(assignButton(page)).toHaveAttribute('aria-busy', 'true');
  await assignButton(page).click({ force: true });
  release();
  await expect(page.getByText('Đã gán An Nguyễn vào Sự kiện.')).toBeVisible();
  expect(assignPosts(calls).map((c) => c.body)).toEqual([{ username: 'clbcovua.an', permissions: SCANNER }]);
  expect(state.reauthHeaders).toEqual([null]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const row = memberRows(page).first();
  await expect(row.locator('[data-slot="event-member-name"]')).toHaveText('An Nguyễn');
  await expect(row.locator('[data-slot="event-member-username"]')).toHaveText('clbcovua.an');
  await expect(row.locator('[data-slot="member-permissions-list"]')).toHaveText('Soát vé');
  await expect(row.locator('[data-slot="event-member-joined"]')).toHaveText('Gán lúc 09:00 08/12/2026');
  await expect(row.locator('[data-slot="event-member-status"]')).toHaveCount(0);
  // Ô chọn trở về trống, mục vừa gán có chữ phụ.
  await expect(accountPicker(page)).toHaveText(/Chọn tài khoản/);
});

test('gán bộ "Quản lý Sự kiện" và "Tùy chọn" ngoài Soát vé: gán ngay, không bước "Nhập mật khẩu để tiếp tục"', async ({
  page,
}) => {
  const { calls, state, identityCalls } = await openApi(page);
  await page.goto(membersTab);
  await pickAccount(page, 'An Nguyễn');
  await assignButton(page).click();
  await expect(page.getByText('Đã gán An Nguyễn vào Sự kiện.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Nhập mật khẩu để tiếp tục' })).toHaveCount(0);
  expect(assignPosts(calls).map((c) => c.body)).toEqual([{ username: 'clbcovua.an', permissions: MANAGER }]);
  expect(state.reauthHeaders).toEqual([null]);

  // "Tùy chọn" có quyền ngoài Soát vé: cũng gán ngay.
  await pickAccount(page, 'Chi Lê');
  await bundle(assignCard(page), 'Tùy chọn').check();
  const options = assignCard(page).getByRole('group', { name: 'Quyền tùy chọn' });
  await expect(options.getByRole('checkbox')).toHaveCount(6);
  await options.getByRole('checkbox', { name: 'Xem Đơn' }).check();
  await assignButton(page).click();
  await expect(page.getByText('Đã gán Chi Lê vào Sự kiện.')).toBeVisible();
  expect(state.reauthHeaders).toEqual([null, null]);
  expect(reauthCalls(identityCalls)).toHaveLength(0);
  await expect(memberRows(page)).toHaveCount(2);
});

test('form gán: chưa chọn tài khoản → báo tại ô chọn; "Tùy chọn" chưa tích gì → báo tại nhóm quyền; không gọi api', async ({ page }) => {
  const { calls } = await openApi(page);
  await page.goto(membersTab);
  await assignButton(page).click();
  await expect(assignCard(page).getByText('Chọn một tài khoản.')).toBeVisible();
  await expect(accountPicker(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(accountPicker(page)).toBeFocused();
  await pickAccount(page, 'An Nguyễn');
  await expect(assignCard(page).getByText('Chọn một tài khoản.')).toHaveCount(0);
  await bundle(assignCard(page), 'Tùy chọn').check();
  await assignButton(page).click();
  await expect(assignCard(page).getByText('Chọn ít nhất một quyền.')).toBeVisible();
  expect(assignPosts(calls)).toHaveLength(0);
});

test('mục đã gán hiện "Đã gán · {bộ quyền}" và mở "Sửa quyền" của dòng đó; mục đã thu hồi: "Đã thu hồi", nút "Khôi phục với quyền này" khôi phục với tập mới', async ({
  page,
}) => {
  const revokedAn: Member = {
    ...BINH,
    id: memberId(3),
    username: AN.username,
    displayName: AN.displayName,
    status: 'revoked',
    permissions: MANAGER,
  };
  const { calls } = await openApi(page, { members: [{ ...BINH, permissions: SCANNER }, revokedAn] });
  await page.goto(membersTab);
  await accountPicker(page).click();
  const binh = page.getByRole('option', { name: /Bình Trần/ });
  await expect(binh).toContainText('Đã gán · Soát vé');
  await expect(page.getByRole('option', { name: /An Nguyễn/ })).toContainText('Đã thu hồi');
  await binh.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sửa quyền của Bình Trần' })).toBeVisible();
  await expect(bundle(dialog, 'Soát vé')).toBeChecked();
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(assignPosts(calls)).toHaveLength(0);

  await pickAccount(page, 'An Nguyễn');
  await bundle(assignCard(page), 'Soát vé').check();
  await assignCard(page).getByRole('button', { name: 'Khôi phục với quyền này' }).click();
  await expect(page.getByText('Đã khôi phục An Nguyễn với quyền mới.')).toBeVisible();
  expect(assignPosts(calls).map((c) => c.body)).toEqual([{ username: 'clbcovua.an', permissions: SCANNER }]);
  const anRow = memberRows(page).filter({ hasText: 'clbcovua.an' });
  await expect(anRow.locator('[data-slot="event-member-status"]')).toHaveCount(0);
  await expect(anRow.locator('[data-slot="member-permissions-list"]')).toHaveText('Soát vé');
});

test('tài khoản đã khóa: badge "Đã khóa" trong ô chọn kèm câu nhắc mở khóa, vẫn gán được; dòng hiện "Tài khoản đã khóa"', async ({
  page,
}) => {
  await openApi(page);
  await page.goto(membersTab);
  await accountPicker(page).click();
  const chi = page.getByRole('option', { name: /Chi Lê/ });
  await expect(chi).toContainText('Đã khóa');
  await expect(page.getByRole('option', { name: /An Nguyễn/ })).not.toContainText('Đã khóa');
  await chi.click();
  const note = assignCard(page).locator('[data-slot="event-member-assign-locked"]');
  await expect(note).toHaveText('Mở khóa ở trang Thành viên để người này đăng nhập được.');
  await expect(accountPicker(page)).toHaveAttribute('aria-describedby', new RegExp(`${await note.getAttribute('id')}`));
  await bundle(assignCard(page), 'Soát vé').check();
  await assignButton(page).click();
  await expect(page.getByText('Đã gán Chi Lê vào Sự kiện.')).toBeVisible();
  await expect(memberRows(page).first().locator('[data-slot="event-member-status"]')).toHaveText('Tài khoản đã khóa');
});

test('Combobox dùng được bằng bàn phím: Enter mở, gõ tìm theo tên đăng nhập, ↓ và Enter chọn, Esc đóng và trả focus', async ({
  page,
}) => {
  await openApi(page, { accounts: [AN, BINH_ACCOUNT, CHI, account(4)] });
  await page.goto(membersTab);
  await accountPicker(page).focus();
  await page.keyboard.press('Enter');
  await expect(accountPicker(page)).toHaveAttribute('aria-expanded', 'true');
  const controlled = await accountPicker(page).getAttribute('aria-controls');
  await expect(page.locator(`[id="${controlled}"]`).getByRole('listbox')).toHaveCount(1);
  const search = page.getByRole('combobox', { name: 'Tìm theo tên hoặc tên đăng nhập' });
  await expect(search).toBeFocused();
  await expect(page.getByRole('option')).toHaveCount(4);
  // Tìm theo tên đăng nhập.
  await page.keyboard.type('tv4');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option')).toContainText('Thành viên 4');
  // Tìm theo tên hiển thị.
  await search.fill('');
  await page.keyboard.type('Bình');
  await expect(page.getByRole('option')).toHaveCount(1);
  await search.fill('');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(accountPicker(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(accountPicker(page)).toHaveText(/Bình Trần · clbcovua\.binh/);
  await expect(accountPicker(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(search).toBeFocused();
  await page.keyboard.type('khong-co-ai');
  await expect(page.getByText('Không có tài khoản khớp.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(accountPicker(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(accountPicker(page)).toBeFocused();
});

test('409 EVENT_MEMBER_ASSIGNED (vừa được gán ở nơi khác với tập khác) → tải lại, mở "Sửa quyền" của dòng đó; tài khoản vừa bị xóa (404) → báo tại ô chọn', async ({
  page,
}) => {
  const { state } = await openApi(page);
  await page.goto(membersTab);
  // Trang đã tải danh sách trước khi dòng của An được gán ở nơi khác.
  await expect(accountPicker(page)).toBeVisible();
  state.members.push({ ...BINH, id: memberId(101), username: AN.username, displayName: AN.displayName, permissions: MANAGER });
  await pickAccount(page, 'An Nguyễn');
  await bundle(assignCard(page), 'Soát vé').check();
  await assignButton(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sửa quyền của An Nguyễn' })).toBeVisible();
  await expect(bundle(dialog, 'Quản lý Sự kiện')).toBeChecked();
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(memberRows(page)).toHaveCount(1);

  state.accounts = state.accounts.filter((a) => a.username !== CHI.username);
  await pickAccount(page, 'Chi Lê');
  await assignButton(page).click();
  await expect(assignCard(page).getByText('Tài khoản này không còn trong BTC. Chọn tài khoản khác.')).toBeVisible();
});

test('lỗi 500 khi gán → banner lỗi kèm "Thử lại" gửi lại được', async ({ page }) => {
  const { calls, state } = await openApi(page, { failAssign: true });
  await page.goto(membersTab);
  await pickAccount(page, 'An Nguyễn');
  await bundle(assignCard(page), 'Soát vé').check();
  await assignButton(page).click();
  const banner = assignCard(page).locator('[data-slot="status-banner"]');
  await expect(banner).toHaveAttribute('data-tone', 'danger');
  await expect(banner).toContainText('Chưa gán được');
  state.failAssign = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã gán An Nguyễn vào Sự kiện.')).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(assignPosts(calls)).toHaveLength(2);
});

test('danh sách: tên hiển thị, tên đăng nhập, quyền, lúc gán, trạng thái; dòng cũ của Tài khoản Tickee; dòng thu hồi không có "Sửa quyền"', async ({
  page,
}) => {
  await openApi(page, { members: [BINH, CUONG] });
  await page.goto(membersTab);
  await expect(memberRows(page)).toHaveCount(2);
  const first = memberRows(page).nth(0);
  await expect(first.locator('[data-slot="event-member-name"]')).toHaveText('Bình Trần');
  await expect(first.locator('[data-slot="event-member-username"]')).toHaveText('clbcovua.binh');
  await expect(first.locator('[data-slot="member-permissions-list"]')).toHaveText('Quản lý Sự kiện');
  await expect(first.locator('[data-slot="event-member-joined"]')).toHaveText('Gán lúc 10:04 01/12/2026');
  await expect(first.locator('[data-slot="event-member-status"]')).toHaveCount(0);
  await expect(first.getByRole('button', { name: 'Sửa quyền Bình Trần' })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Thu hồi Bình Trần' })).toBeVisible();

  const second = memberRows(page).nth(1);
  await expect(second.locator('[data-slot="event-member-name"]')).toHaveText('0912345678');
  await expect(second.locator('[data-slot="event-member-username"]')).toHaveCount(0);
  await expect(second.locator('[data-slot="event-member-joined"]')).toContainText('Gán lúc');
  await expect(second.locator('[data-slot="event-member-status"]')).toHaveText('Đã thu hồi');
  await expect(second.getByRole('button', { name: /Sửa quyền/ })).toHaveCount(0);
  await expect(second.getByRole('button', { name: 'Khôi phục 0912345678' })).toBeEnabled();
  // Story 11.5: không còn nhãn "Đã rời" hay nguồn vào (lời mời email, link soát vé).
  await expect(page.getByText('Đã rời', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Lời mời email|Link soát vé/)).toHaveCount(0);
  await expect(page.locator('[data-slot="event-members-empty"]')).toHaveCount(0);
});

test('"Sửa quyền" sang tập ngoài Soát vé: lưu ngay, không hỏi mật khẩu, toast, hàng cập nhật; bỏ "Sửa Sự kiện" cảnh báo Google Sheets', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { members: [BINH] });
  await page.goto(membersTab);
  await memberRows(page).first().getByRole('button', { name: 'Sửa quyền Bình Trần' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sửa quyền của Bình Trần' })).toBeVisible();
  await expect(bundle(dialog, 'Quản lý Sự kiện')).toBeChecked();
  await bundle(dialog, 'Tùy chọn').check();
  const options = dialog.getByRole('group', { name: 'Quyền tùy chọn' });
  for (const box of await options.getByRole('checkbox').all()) await expect(box).toBeChecked();
  await expect(dialog.locator('[data-slot="member-loses-edit"]')).toHaveCount(0);
  await options.getByRole('checkbox', { name: 'Sửa Sự kiện' }).uncheck();
  await options.getByRole('checkbox', { name: 'Vòng đời Sự kiện' }).uncheck();
  await expect(dialog.locator('[data-slot="member-loses-edit"]')).toContainText('Google Sheets');
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByText('Đã cập nhật quyền của Bình Trần.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const expected = ['orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'];
  expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ permissions: expected }]);
  expect(state.reauthHeaders).toEqual([null]);
  const badges = memberRows(page).first().locator('[data-slot="member-permissions-list"]');
  await expect(badges).toContainText('Xem Đơn');
  await expect(badges).not.toContainText('Sửa Sự kiện');
});

test('"Sửa quyền" sang đúng bộ "Soát vé"; bỏ hết quyền → báo trong hộp; không đổi gì → chỉ đóng; thành viên vừa bị thu hồi (409) → toast và tải lại', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { members: [BINH] });
  await page.goto(membersTab);
  const edit = memberRows(page).first().getByRole('button', { name: 'Sửa quyền Bình Trần' });
  await edit.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);

  await edit.click();
  await bundle(dialog, 'Tùy chọn').check();
  for (const box of await dialog.getByRole('checkbox').all()) await box.uncheck();
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(dialog.getByText('Chọn ít nhất một quyền.')).toBeVisible();
  expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0);

  await bundle(dialog, 'Soát vé').check();
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByText('Đã cập nhật quyền của Bình Trần.')).toBeVisible();
  expect(state.reauthHeaders).toEqual([null]);
  await expect(memberRows(page).first().locator('[data-slot="member-permissions-list"]')).toHaveText('Soát vé');

  // Người khác vừa thu hồi thành viên này.
  state.members[0]!.status = 'revoked';
  await edit.click();
  await bundle(dialog, 'Tùy chọn').check();
  await dialog.getByRole('group', { name: 'Quyền tùy chọn' }).getByRole('checkbox', { name: 'Soát vé' }).uncheck();
  await dialog.getByRole('group', { name: 'Quyền tùy chọn' }).getByRole('checkbox', { name: 'Xem Đơn' }).check();
  await dialog.getByRole('button', { name: 'Lưu quyền' }).click();
  await expect(page.getByText(/Thành viên này đã bị thu hồi\. Khôi phục trước khi sửa quyền/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(memberRows(page).first().locator('[data-slot="event-member-status"]')).toHaveText('Đã thu hồi');
});

test('"Thu hồi" hỏi "Thu hồi {tên} khỏi {Sự kiện}?" với "Giữ lại" và "Thu hồi" → hàng "Đã thu hồi" có "Khôi phục"; "Khôi phục" đưa về như cũ (không badge)', async ({
  page,
}) => {
  const { calls } = await openApi(page, { members: [BINH] });
  await page.goto(membersTab);
  const row = memberRows(page).first();
  await row.getByRole('button', { name: 'Thu hồi Bình Trần' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Thu hồi Bình Trần khỏi ${EVENT_NAME}?` })).toBeVisible();
  await expect(dialog).toContainText(
    'Người này mất quyền ngay ở thao tác kế tiếp. Khôi phục được sau, khi Sự kiện chưa quá thời hạn.',
  );
  // "Giữ lại" chỉ đóng.
  await dialog.getByRole('button', { name: 'Giữ lại' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);

  await row.getByRole('button', { name: 'Thu hồi Bình Trần' }).click();
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Đã thu hồi Bình Trần khỏi Sự kiện.')).toBeVisible();
  await expect(row.locator('[data-slot="event-member-status"]')).toHaveText('Đã thu hồi');
  await expect(row.getByRole('button', { name: /Sửa quyền/ })).toHaveCount(0);

  await row.getByRole('button', { name: 'Khôi phục Bình Trần' }).click();
  await expect(dialog.getByRole('heading', { name: 'Khôi phục quyền cho Bình Trần?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText('Đã khôi phục quyền cho Bình Trần.')).toBeVisible();
  await expect(row.locator('[data-slot="event-member-status"]')).toHaveCount(0);
  await expect(row.locator('[data-slot="member-permissions-list"]')).toHaveText('Quản lý Sự kiện');
  expect(calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual([
    `${membersPath}/${BINH.id}/revoke`,
    `${membersPath}/${BINH.id}/restore`,
  ]);
});

test('thu hồi lỗi 500 → báo trong hộp, bấm lại được; thành viên không còn (404) → đóng hộp, toast, tải lại danh sách', async ({
  page,
}) => {
  const { state } = await openApi(page, { members: [BINH], failAction: true });
  await page.goto(membersTab);
  await memberRows(page).first().getByRole('button', { name: 'Thu hồi Bình Trần' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(dialog.getByText('Chưa thu hồi được')).toBeVisible();

  state.failAction = false;
  state.members = [];
  await dialog.getByRole('button', { name: 'Thu hồi', exact: true }).click();
  await expect(page.getByText('Thành viên này không còn trong Sự kiện. Đã tải lại danh sách.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-slot="event-members-empty"]')).toBeVisible();
});

test('Sự kiện đã hủy: "Khôi phục" dòng có quyền Soát vé tắt kèm lý do; dòng chỉ có quyền khác vẫn khôi phục được', async ({
  page,
}) => {
  const revokedViewer: Member = { ...BINH, permissions: ['orders.view'], status: 'revoked' };
  await openApi(page, { status: 'cancelled', members: [revokedViewer, CUONG] });
  await page.goto(membersTab);
  await expect(memberRows(page).nth(1).getByRole('button', { name: 'Khôi phục 0912345678' })).toBeDisabled();
  await expect(memberRows(page).nth(1)).toContainText('Sự kiện đã quá thời hạn cấp quyền này.');
  await memberRows(page).nth(0).getByRole('button', { name: 'Khôi phục Bình Trần' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(page.getByText('Đã khôi phục quyền cho Bình Trần.')).toBeVisible();
});

test('danh sách tải lỗi → banner kèm "Thử lại" → danh sách và form gán', async ({ page }) => {
  const { state } = await openApi(page, { members: [BINH], failList: true });
  await page.goto(membersTab);
  const banner = page.locator('[data-slot="status-banner"]').filter({ hasText: 'Chưa tải được danh sách thành viên' });
  await expect(banner).toBeVisible();
  state.failList = false;
  await banner.getByRole('button', { name: 'Thử lại' }).click();
  await expect(memberRows(page)).toHaveCount(1);
  await expect(assignButton(page)).toBeEnabled();
});

test('320px: form gán với "Tùy chọn", ô chọn đang mở, hàng thành viên tên dài không làm cuộn ngang; nút nằm trọn trong màn', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const longName = 'Nguyễn Thị Phương Thảo Hoàng Lê Minh Châu Ban Tổ Chức';
  const longUser = 'clbcovua.nguyenthiphuongthaohoangleminhchau2026';
  const long: Member = {
    ...BINH,
    username: longUser,
    displayName: longName,
    accountStatus: 'disabled',
    permissions: ['event.edit', 'orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'],
  };
  await openApi(page, {
    members: [long, CUONG],
    accounts: [AN, account(9, { username: longUser, displayName: longName, status: 'disabled' })],
  });
  await page.goto(membersTab);
  await bundle(assignCard(page), 'Tùy chọn').check();
  await expect(memberRows(page)).toHaveCount(2);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  for (const button of [
    memberRows(page).first().getByRole('button', { name: /^Thu hồi/ }),
    memberRows(page).first().getByRole('button', { name: /^Sửa quyền/ }),
    assignButton(page),
  ]) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(24);
  }
  await accountPicker(page).click();
  const option = page.getByRole('option', { name: new RegExp(longName) });
  await expect(option).toBeVisible();
  const box = (await option.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.keyboard.press('Escape');
  // Hộp "Sửa quyền" cũng không tràn.
  await memberRows(page).first().getByRole('button', { name: /^Sửa quyền/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Hết quyền theo Sự kiện (Story 11.4)
// ---------------------------------------------------------------------------------------------------------------

test('Story 11.4, trong ân hạn: dòng còn quyền có "Còn quyền tới {ngày}", dòng chỉ Soát vé có badge "Hết quyền"; form gán tắt "Soát vé", "Quản lý CTV" kèm lý do', async ({
  page,
}) => {
  const scanner: Member = { ...BINH, id: memberId(3), username: AN.username, displayName: AN.displayName, permissions: SCANNER };
  const { calls } = await openApi(page, { endedManuallyAt: ENDED_YESTERDAY, members: [BINH, scanner] });
  await page.goto(membersTab);
  const grace = new Date(Date.parse(ENDED_YESTERDAY) + 30 * DAY_MS);
  const day = new Date(grace.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10).split('-').reverse().join('/');
  await expect(memberRows(page).nth(0).locator('[data-slot="event-member-access-until"]')).toHaveText(`Còn quyền tới ${day}`);
  await expect(memberRows(page).nth(0).locator('[data-slot="event-member-status"]')).toHaveCount(0);
  await expect(memberRows(page).nth(1).locator('[data-slot="event-member-status"]')).toHaveText('Hết quyền');
  await expect(memberRows(page).nth(1).locator('[data-slot="event-member-access-until"]')).toHaveCount(0);

  // Form gán mở ở "Tùy chọn"; bộ có quyền Soát vé và hai ô Soát vé, Quản lý CTV tắt kèm lý do.
  const reason = 'Sự kiện đã kết thúc — không cấp thêm quyền soát vé.';
  await expect(assignCard(page).getByText(reason)).toBeVisible();
  await expect(bundle(assignCard(page), 'Tùy chọn')).toBeChecked();
  await expect(bundle(assignCard(page), 'Soát vé')).toBeDisabled();
  await expect(bundle(assignCard(page), 'Soát vé')).toHaveAccessibleDescription(reason);
  await expect(bundle(assignCard(page), 'Quản lý Sự kiện')).toBeDisabled();
  const options = assignCard(page).getByRole('group', { name: 'Quyền tùy chọn' });
  await expect(options.getByRole('checkbox', { name: 'Soát vé' })).toBeDisabled();
  await expect(options.getByRole('checkbox', { name: 'Quản lý CTV' })).toBeDisabled();
  await expect(options.getByRole('checkbox', { name: 'Xem Đơn' })).toBeEnabled();

  // Quyền còn hạn vẫn gán được.
  await pickAccount(page, 'Chi Lê');
  await options.getByRole('checkbox', { name: 'Xem Đơn' }).check();
  await assignButton(page).click();
  await expect(page.getByText('Đã gán Chi Lê vào Sự kiện.')).toBeVisible();
  expect(assignPosts(calls).at(-1)?.body).toEqual({ username: 'clbcovua.chi', permissions: ['orders.view'] });
});

test('Story 11.4, quá ân hạn: form gán ẩn, thay bằng "Đã quá thời hạn cấp quyền cho Sự kiện này."; "Khôi phục" tắt kèm lý do', async ({
  page,
}) => {
  const revokedViewer: Member = { ...BINH, permissions: ['orders.view'], status: 'revoked' };
  await openApi(page, { endedManuallyAt: ENDED_LONG_AGO, members: [revokedViewer] });
  await page.goto(membersTab);
  await expect(page.locator('[data-slot="member-assign-closed"]')).toHaveText('Đã quá thời hạn cấp quyền cho Sự kiện này.');
  await expect(assignCard(page)).toHaveCount(0);
  const restore = memberRows(page).first().getByRole('button', { name: 'Khôi phục Bình Trần' });
  await expect(restore).toBeDisabled();
  await expect(restore).toHaveAccessibleDescription('Sự kiện đã quá thời hạn cấp quyền này.');
});

test('Story 11.4: gán khi Sự kiện vừa kết thúc ở server → 409 EVENT_ACCESS_WINDOW_CLOSED → banner cảnh báo "Sự kiện đã quá thời hạn cấp quyền này."', async ({
  page,
}) => {
  const { calls, state } = await openApi(page);
  await page.goto(membersTab);
  await pickAccount(page, 'An Nguyễn');
  await bundle(assignCard(page), 'Soát vé').check();
  state.endedManuallyAt = ENDED_YESTERDAY;
  await assignButton(page).click();
  const banner = assignCard(page).locator('[data-slot="status-banner"]');
  await expect(banner).toContainText('Chưa gán được');
  await expect(banner).toContainText('Sự kiện đã quá thời hạn cấp quyền này.');
  await expect(banner).toHaveAttribute('data-tone', 'warning');
  expect(assignPosts(calls)).toHaveLength(1);
  expect(state.members).toEqual([]);
});

// Story 12.2, Quyết định 5: dải tab có cuộn ngang nên cắt phần tràn; đệm 6px (`p-1.5`) đủ cho vòng focus 3px cách 3px.
test('Story 12.2: focus bằng bàn phím vào tab, vòng 3px không bị dải tab cắt (tab cách mép dải ≥ 6px trên và dưới)', async ({
  page,
  browserName,
}) => {
  await openApi(page);
  await page.goto(membersTab);
  const list = page.getByRole('tablist', { name: 'Mục của Sự kiện' });
  const active = list.getByRole('tab', { name: 'Thành viên' });
  // Lùi một bước rồi Tab lại để focus là `:focus-visible`. WebKit chỉ Tab qua nút khi giữ Option.
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await active.focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  await expect(active).toBeFocused();
  await expect(active).toHaveCSS('outline-style', 'solid');
  await expect(active).toHaveCSS('outline-width', '3px');
  await expect(active).toHaveCSS('outline-offset', '3px');

  const tab = (await active.boundingBox())!;
  const strip = (await list.boundingBox())!;
  expect(tab.y - strip.y).toBeGreaterThanOrEqual(6);
  expect(strip.y + strip.height - (tab.y + tab.height)).toBeGreaterThanOrEqual(6);
});

// Story 12.3 (tab gạch chân): dải trong suốt, đường chia 1px `border` ở đáy dải; tab đang chọn chữ 700 `foreground` và
// vạch 4px bo trên đè lên đường chia (sáng `ink`, tối `ink-accent-dark`); tab khác chữ `body-sm` 500 muted, cao ≥ 40px.
for (const [scheme, text, muted, divider, indicator] of [
  ['light', 'rgb(17, 18, 9)', 'rgb(92, 94, 82)', 'rgb(220, 221, 210)', 'rgb(17, 18, 9)'],
  ['dark', 'rgb(243, 245, 234)', 'rgb(166, 170, 151)', 'rgb(43, 46, 34)', 'rgb(210, 255, 63)'],
] as const) {
  test(`Story 12.3 (${scheme}): tab gạch chân, vạch 4px của tab đang chọn đè đường chia 1px ở đáy dải`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openApi(page);
    await page.goto(membersTab);
    const list = page.getByRole('tablist', { name: 'Mục của Sự kiện' });
    const active = list.getByRole('tab', { name: 'Thành viên' });
    const other = list.getByRole('tab', { name: 'Tổng quan' });
    await expect(active).toHaveAttribute('aria-selected', 'true');

    await expect(list).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    // Tailwind chèn thêm các lớp bóng trong suốt rỗng trước bóng của lớp tiện ích.
    expect(await list.evaluate((el) => getComputedStyle(el).boxShadow)).toContain(`${divider} 0px -1px 0px 0px inset`);

    await expect(active).toHaveCSS('font-weight', '700');
    await expect(active).toHaveCSS('color', text);
    await expect(active).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(other).toHaveCSS('font-weight', '500');
    await expect(other).toHaveCSS('font-size', '14px');
    await expect(other).toHaveCSS('color', muted);
    expect((await other.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await expect(active).toHaveCSS('transition-duration', '0.15s');

    const bar = (tab: typeof active) =>
      tab.evaluate((el) => {
        const after = getComputedStyle(el, '::after');
        return {
          height: after.height,
          bottom: after.bottom,
          color: after.backgroundColor,
          radius: after.borderTopLeftRadius,
        };
      });
    expect(await bar(active)).toEqual({ height: '4px', bottom: '-6px', color: indicator, radius: '4px' });
    expect((await bar(other)).color).toBe('rgba(0, 0, 0, 0)');

    // Mép dưới vạch trùng đáy dải (đường chia nằm ở 1px cuối của dải).
    // Vạch thò xuống 6px dưới tab.
    const indicatorBottom = await active.evaluate((el) => el.getBoundingClientRect().bottom + 6);
    const strip = (await list.boundingBox())!;
    expect(Math.abs(indicatorBottom - (strip.y + strip.height))).toBeLessThanOrEqual(1);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: các thẻ tab Thành viên của Sự kiện (danh sách, trống, form gán, BTC chưa có tài khoản) theo "Mực & Chanh" (mục hoãn của 12.11): thẻ nền surface, bo `rounded.xl`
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

    test('tab Thành viên: thẻ trống, danh sách, form gán và "chưa có Tài khoản Thành viên" surface bo 24 hairline; tên người giữ body như code', async ({
      page,
    }) => {
      await openApi(page);
      await page.goto(membersTab);
      await expectCard1212(page.locator('[data-slot="event-members-empty"]'), scheme);
      await expectCard1212(assignCard(page), scheme);

      await openApi(page, { members: [BINH] });
      await page.goto(membersTab);
      await expectCard1212(page.locator('[data-slot="event-member-list"]'), scheme);
      await expect(memberRows(page)).toHaveCount(1);
      await expect(memberRows(page).first().getByText(BINH.displayName!, { exact: true })).toHaveCSS('font-size', '16px');

      await openApi(page, { accounts: [], members: [CUONG] });
      await page.goto(membersTab);
      await expectCard1212(page.locator('[data-slot="member-assign-no-accounts"]'), scheme);
    });
  });
}

// Story 12.14-a, Quyết định 1: `cn()` gộp token spacing, `Button` `link` chỉ bỏ cao ở cỡ `sm`; link "Tạo Tài khoản
// Thành viên" (cỡ mặc định) vẫn cao 48 (`control-height`), không đệm ngang, như trước khi sửa `cn()`.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('nút kiểu link "Tạo Tài khoản Thành viên" cỡ mặc định trong empty-state cao 48, không đệm ngang', async ({ page }) => {
      await openApi(page, { accounts: [] });
      await page.goto(membersTab);
      const inEmpty = page.locator('[data-slot="event-members-empty"]').getByRole('button', { name: 'Tạo Tài khoản Thành viên' });
      await expect(inEmpty).toBeVisible();
      expect(Math.round((await inEmpty.boundingBox())!.height)).toBe(48);
      await expect(inEmpty).toHaveCSS('padding-left', '0px');
      await expect(inEmpty).toHaveCSS('padding-right', '0px');
    });

    test('nút kiểu link "Tạo Tài khoản Thành viên" ở chỗ form gán (còn dòng cũ) cũng cao 48, không đệm ngang', async ({ page }) => {
      await openApi(page, { accounts: [], members: [CUONG] });
      await page.goto(membersTab);
      const inForm = page.locator('[data-slot="member-assign-no-accounts"]').getByRole('button', { name: 'Tạo Tài khoản Thành viên' });
      await expect(inForm).toBeVisible();
      expect(Math.round((await inForm.boundingBox())!.height)).toBe(48);
      await expect(inForm).toHaveCSS('padding-left', '0px');
    });
  });
}

// Story 12.14-b: `Combobox` thật của form gán (`member-assign-form.tsx`). Nút mở đổi viền sang `ring` khi focus như
// `Input`; mở danh sách thì ô tìm focus, khung bọc ô tìm có vòng 3px `--ring` lệch −3px (nằm trong gốc `Command`, vốn cắt
// vòng ngoài). Màu đọc từ trình duyệt.
const LOOK_1214B = {
  light: { ring: 'rgb(74, 102, 0)', inputBorder: 'rgb(137, 140, 125)' },
  dark: { ring: 'rgb(210, 255, 63)', inputBorder: 'rgb(106, 110, 96)' },
} as const;

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1214B[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Combobox chọn Tài khoản Thành viên: focus nút mở thì viền ring; mở danh sách: khung bọc ô tìm có vòng 3px --ring lệch −3px', async ({
      page,
      browserName,
    }) => {
      await openApi(page, { accounts: [AN, BINH_ACCOUNT, CHI, account(4)] });
      await page.goto(membersTab);
      const trigger = accountPicker(page);
      await expect(trigger).toHaveCSS('border-top-color', look.inputBorder);
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      await trigger.focus();
      await page.keyboard.press(`${alt}Shift+Tab`);
      await page.keyboard.press(`${alt}Tab`);
      await expect(trigger).toBeFocused();
      for (const side of ['top', 'right', 'bottom', 'left']) {
        await expect(trigger).toHaveCSS(`border-${side}-color`, look.ring);
      }
      await expect(trigger).toHaveCSS('outline-width', '3px');
      await expect(trigger).toHaveCSS('outline-offset', '3px');

      await page.keyboard.press('Enter');
      const search = page.getByRole('combobox', { name: 'Tìm theo tên hoặc tên đăng nhập' });
      await expect(search).toBeFocused();
      const wrapper = page.locator('[data-slot="command-input-wrapper"]');
      await expect(search).toHaveCSS('outline-style', 'none');
      await expect(wrapper).toHaveCSS('outline-style', 'solid');
      await expect(wrapper).toHaveCSS('outline-width', '3px');
      await expect(wrapper).toHaveCSS('outline-offset', '-3px');
      await expect(wrapper).toHaveCSS('outline-color', look.ring);
      // Vòng nằm trong gốc `Command` (cắt phần tràn).
      const inner = (await wrapper.boundingBox())!;
      const outer = (await page.locator('[data-slot="command"]').boundingBox())!;
      expect(Math.round(inner.x)).toBeGreaterThanOrEqual(Math.round(outer.x));
      expect(Math.round(inner.y)).toBeGreaterThanOrEqual(Math.round(outer.y));
      expect(Math.round(inner.x + inner.width)).toBeLessThanOrEqual(Math.round(outer.x + outer.width));
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    });
  });
}
