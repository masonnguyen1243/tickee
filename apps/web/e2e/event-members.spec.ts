import type { Page, Request } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, PASSWORD, type Call, type Handler, type Reply } from './identity-mock';
import { memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Tab "Thành viên" của Sự kiện (Story 10.2, 11.3, chỉ Owner). API giả có trạng thái, luật như server: `GET …/members` trả
 * thành viên theo lúc vào; `GET /orgs/:id/member-accounts` trả Tài khoản Thành viên của BTC; `POST …/members` gán
 * `{username, permissions}` (tập có quyền ngoài Soát vé cần grant nhóm `member_accounts` ở `X-Reauth-Token`, thiếu → 403
 * REAUTH_REQUIRED; tài khoản lạ → 404 MEMBER_ACCOUNT_NOT_FOUND; dòng `active` khác tập → 409 EVENT_MEMBER_ASSIGNED kèm
 * `details.memberId`; dòng `revoked` → khôi phục với tập mới, 200; mới → 201); `PATCH …/members/:id` đổi tập quyền (cùng
 * luật xác nhận lại; dòng `revoked` → 409 EVENT_MEMBER_REVOKED); `POST …/members/:id/{revoke,restore}` trả 204 (lạ →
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
  invitedVia: 'email' | 'link' | 'assigned';
  joinedAt: string;
  status: 'active' | 'revoked';
  left: boolean;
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
  /** Grant nhóm đã cấp qua `POST /identity/reauth` (scope `member_accounts`). */
  grants: Set<string>;
  /** `X-Reauth-Token` của từng lệnh ghi lên `…/members`, theo thứ tự. */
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
  invitedVia: 'assigned',
  joinedAt: '2026-12-01T10:04:00+07:00',
  status: 'active',
  left: false,
};
/** Dòng cũ của Tài khoản Tickee (vào bằng link soát vé trước Story 11.3). */
const CUONG: Member = {
  id: memberId(2),
  name: null,
  email: null,
  phone: '0912345678',
  username: null,
  displayName: null,
  accountStatus: null,
  permissions: SCANNER,
  invitedVia: 'link',
  joinedAt: '2026-12-02T11:30:00+07:00',
  status: 'revoked',
  left: false,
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
/** Tập đúng bằng bộ Soát vé không cần xác nhận lại (AD-26). */
const needsReauth = (permissions: string[]) => !sameSet(permissions, SCANNER);

async function openApi(page: Page, initial: Partial<Omit<State, 'grants' | 'reauthHeaders'>> = {}) {
  const state: State = {
    status: 'published',
    endedManuallyAt: null,
    created: 0,
    accounts: [AN, BINH_ACCOUNT, CHI],
    ...initial,
    members: (initial.members ?? []).map((m) => ({ ...m })),
    grants: new Set(),
    reauthHeaders: [],
  };
  const reauthOf = (request: Request) => {
    const token = request.headers()['x-reauth-token'] ?? null;
    state.reauthHeaders.push(token);
    return token;
  };
  const granted = (request: Request) => {
    const token = reauthOf(request);
    return token !== null && state.grants.has(token);
  };
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state) }),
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
        : { status: 200, body: { members: state.members.map((m) => withWindow(state, m)), invitations: [] } },
    [`POST ${membersPath}`]: async (request) => {
      if (state.holdAssign) await state.holdAssign;
      if (state.failAssign) return apiError(500, 'INTERNAL_ERROR');
      const body = request.postDataJSON() as { username: string; permissions: string[] };
      const ok = granted(request);
      if (needsReauth(body.permissions) && !ok) return apiError(403, 'REAUTH_REQUIRED', { method: 'password' });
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
        existing.left = false;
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
        invitedVia: 'assigned',
        joinedAt: '2026-12-08T09:00:00+07:00',
        status: 'active',
        left: false,
      };
      state.members.push(member);
      return { status: 201, body: member };
    },
  };
  const memberRoutes = (id: string) => {
    handlers[`PATCH ${membersPath}/${id}`] = (request): Reply => {
      if (state.failAction) return apiError(500, 'INTERNAL_ERROR');
      const permissions = (request.postDataJSON() as { permissions: string[] }).permissions;
      const ok = granted(request);
      if (needsReauth(permissions) && !ok) return apiError(403, 'REAUTH_REQUIRED', { method: 'password' });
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
        member.left = false;
        return { status: 204 };
      };
    }
  };
  // Route theo từng thành viên có lúc mở trang và mọi id api giả có thể cấp sau (kể cả sau đó bị gỡ: → 404).
  for (const { id } of state.members) memberRoutes(id);
  for (let n = 101; n <= 105; n += 1) memberRoutes(memberId(n));
  let issued = 0;
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/reauth': (request) => {
      const body = request.postDataJSON() as { password: string; scope?: string };
      if (body.password !== PASSWORD) return apiError(401, 'INVALID_CREDENTIALS');
      issued += 1;
      const reauthToken = `grant-${issued}`;
      if (body.scope === 'member_accounts') state.grants.add(reauthToken);
      return { status: 200, body: { reauthToken, expiresAt: new Date(Date.now() + 300_000).toISOString() } };
    },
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

/** Bước "Nhập mật khẩu để tiếp tục" của `Dialog` đang mở. */
async function confirmReauth(page: Page) {
  const step = page.getByRole('dialog');
  await expect(step.getByRole('heading', { name: 'Nhập mật khẩu để tiếp tục' })).toBeVisible();
  await step.getByLabel('Mật khẩu của bạn').fill(PASSWORD);
  await step.getByRole('button', { name: 'Xác nhận' }).click();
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

test('BTC chưa có Tài khoản Thành viên: empty-state kèm link "Tạo Tài khoản Thành viên" tới trang Thành viên', async ({ page }) => {
  await openApi(page, { accounts: [] });
  await page.goto(membersTab);
  const link = page.locator('[data-slot="event-members-empty"]').getByRole('link', { name: 'Tạo Tài khoản Thành viên' });
  await expect(link).toHaveAttribute('href', `/btc/${ORG_ID}/thanh-vien`);
});

test('BTC chưa có Tài khoản Thành viên nhưng còn dòng cũ: link "Tạo Tài khoản Thành viên" ở chỗ form gán, không có ô chọn', async ({
  page,
}) => {
  await openApi(page, { accounts: [], members: [CUONG] });
  await page.goto(membersTab);
  await expect(page.locator('[data-slot="event-member-row"]')).toHaveCount(1);
  const noAccounts = page.locator('[data-slot="member-assign-no-accounts"]');
  await expect(noAccounts.getByRole('link', { name: 'Tạo Tài khoản Thành viên' })).toHaveAttribute(
    'href',
    `/btc/${ORG_ID}/thanh-vien`,
  );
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

test('gán bộ "Quản lý Sự kiện": bước "Nhập mật khẩu để tiếp tục" trong Dialog, xác nhận xong gán luôn với grant nhóm; lần gán kế tiếp không hỏi lại', async ({
  page,
}) => {
  const { calls, state, identityCalls } = await openApi(page);
  await page.goto(membersTab);
  await pickAccount(page, 'An Nguyễn');
  await assignButton(page).click();
  await confirmReauth(page);
  await expect(page.getByText('Đã gán An Nguyễn vào Sự kiện.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(assignPosts(calls).map((c) => c.body)).toEqual([
    { username: 'clbcovua.an', permissions: MANAGER },
    { username: 'clbcovua.an', permissions: MANAGER },
  ]);
  expect(state.reauthHeaders).toEqual([null, 'grant-1']);
  expect(reauthCalls(identityCalls).map((c) => (c.body as { scope?: string }).scope)).toEqual(['member_accounts']);

  // "Tùy chọn" có quyền ngoài Soát vé: dùng lại grant còn hạn, không hỏi.
  await pickAccount(page, 'Chi Lê');
  await bundle(assignCard(page), 'Tùy chọn').check();
  const options = assignCard(page).getByRole('group', { name: 'Quyền tùy chọn' });
  await expect(options.getByRole('checkbox')).toHaveCount(6);
  await options.getByRole('checkbox', { name: 'Xem Đơn' }).check();
  await assignButton(page).click();
  await expect(page.getByText('Đã gán Chi Lê vào Sự kiện.')).toBeVisible();
  expect(state.reauthHeaders).toEqual([null, 'grant-1', 'grant-1']);
  expect(reauthCalls(identityCalls)).toHaveLength(1);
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
  await expect(second.locator('[data-slot="event-member-joined"]')).toContainText('Link soát vé');
  await expect(second.locator('[data-slot="event-member-status"]')).toHaveText('Đã thu hồi');
  await expect(second.getByRole('button', { name: /Sửa quyền/ })).toHaveCount(0);
  await expect(second.getByRole('button', { name: 'Khôi phục 0912345678' })).toBeEnabled();

  // Story 10.5-b: dòng do chính thành viên tự rời hiện "Đã rời", vẫn "Khôi phục" được.
  await openApi(page, { members: [BINH, { ...CUONG, left: true }] });
  await page.reload();
  const leftRow = memberRows(page).nth(1);
  await expect(leftRow.getByText('Đã rời', { exact: true })).toBeVisible();
  await expect(leftRow.getByText('Đã thu hồi')).toHaveCount(0);
  await expect(page.locator('[data-slot="event-members-empty"]')).toHaveCount(0);
});

test('"Sửa quyền" sang tập ngoài Soát vé: bước "Nhập mật khẩu để tiếp tục" trong cùng Dialog, xác nhận → PATCH kèm grant, toast, hàng cập nhật; bỏ "Sửa Sự kiện" cảnh báo Google Sheets', async ({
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
  // Cùng một Dialog chuyển sang bước xác nhận lại.
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await confirmReauth(page);
  await expect(page.getByText('Đã cập nhật quyền của Bình Trần.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const expected = ['orders.view', 'review_queue.handle', 'checkers.manage', 'checkin.scan', 'checkin.lookup'];
  expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ permissions: expected }, { permissions: expected }]);
  expect(state.reauthHeaders).toEqual([null, 'grant-1']);
  const badges = memberRows(page).first().locator('[data-slot="member-permissions-list"]');
  await expect(badges).toContainText('Xem Đơn');
  await expect(badges).not.toContainText('Sửa Sự kiện');
});

test('"Sửa quyền" sang đúng bộ "Soát vé": không hỏi mật khẩu; bỏ hết quyền → báo trong hộp; không đổi gì → chỉ đóng; thành viên vừa bị thu hồi (409) → toast và tải lại', async ({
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
  // Tập ngoài Soát vé mà chưa có grant: xác nhận lại trước, rồi api báo dòng đã bị thu hồi.
  await confirmReauth(page);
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
  await confirmReauth(page);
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
