import type { Page, Route } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, memberMe, mockIdentityApi, PASSWORD, WEB_ORIGIN, type Reply } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Trang Thành viên cấp BTC (`member-accounts`, Story 11.2) với API giả: danh sách Tài khoản Thành viên, tạo
 * (`member-account-form`: xác nhận lại và kết quả là bước trong cùng `Dialog`, grant nhóm không hỏi lại trong 5 phút,
 * `Idempotency-Key` giữ nguyên khi thử lại), Khóa / Mở khóa / Đặt lại mật khẩu / Gỡ tạm khóa / Xóa; Thành viên Sự kiện
 * thấy "Chỉ Owner"; Tài khoản Thành viên bị đặt lại mật khẩu về đăng nhập với câu phiên kết thúc.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const base = `/btc/${ORG_ID}`;
const MEMBERS_PATH = `${base}/thanh-vien`;
const API = `/orgs/${ORG_ID}/member-accounts`;
const EVENT_A = '019a3b2c-0e0a-7abc-8def-0123456789ab';
const EVENT_B = '019a3b2c-0e0b-7abc-8def-0123456789ab';
const NEW_PASSWORD = 'Moi!Matkhau2026';

type Account = {
  id: string;
  username: string;
  displayName: string;
  status: 'active' | 'disabled' | 'sign_in_locked';
  events: { id: string; name: string }[];
  lastSignedInAt: string | null;
};

const accountId = (n: number) => `019a3b2c-0c00-7abc-8def-${String(n).padStart(12, '0')}`;
const account = (n: number, overrides: Partial<Account> = {}): Account => ({
  id: accountId(n),
  username: `clbabc.tv${n}`,
  displayName: `Thành viên ${n}`,
  status: 'active',
  events: [],
  lastSignedInAt: null,
  ...overrides,
});

type Call = { method: string; path: string; body: unknown; reauth: string | null; idempotencyKey: string | null };

type Server = {
  prefix: string | null;
  accounts: Account[];
  /** Tổng số tài khoản chưa xóa (mặc định = số dòng). */
  count?: number;
  /** Thay kết quả của `POST …/member-accounts` (sau khi đã qua xác nhận lại). */
  create?: (body: Record<string, unknown>, key: string | null) => Reply | 'abort' | undefined;
  /** Đòi xác nhận lại cho thao tác nhóm (mặc định có). */
  reauth?: boolean;
};

const cors = {
  'access-control-allow-origin': WEB_ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers': 'accept, content-type, x-reauth-token, idempotency-key',
};

/** Clipboard giả (cả hai trình duyệt): ghi vào `window.__copied`; `blocked` → `writeText` bị từ chối. */
async function fakeClipboard(page: Page, blocked = false) {
  await page.addInitScript((isBlocked) => {
    (window as unknown as { __copied: string[] }).__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) =>
          isBlocked
            ? Promise.reject(new Error('blocked'))
            : ((window as unknown as { __copied: string[] }).__copied.push(text), Promise.resolve()),
      },
    });
  }, blocked);
}
const copied = (page: Page) => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);

async function openMembers(page: Page, server: Server, { path = MEMBERS_PATH }: { path?: string } = {}) {
  const grants = new Set<string>();
  let issued = 0;
  const calls: Call[] = [];
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
    'POST /identity/reauth': (request) => {
      const body = request.postDataJSON() as { password: string; scope?: string };
      if (body.password !== PASSWORD) return apiError(401, 'INVALID_CREDENTIALS');
      issued += 1;
      const reauthToken = `grant-${issued}`;
      if (body.scope === 'member_accounts') grants.add(reauthToken);
      return { status: 200, body: { reauthToken, expiresAt: new Date(Date.now() + 300_000).toISOString() } };
    },
  });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
  });
  const reauthOk = (token: string | null) => server.reauth === false || (token !== null && grants.has(token));
  const reply = (route: Route, r: Reply) =>
    route.fulfill({
      status: r.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: r.body === undefined ? '' : JSON.stringify(r.body),
    });
  const created = new Map<string, Account>();
  await page.route(
    (url) => url.pathname.includes(`/v1${API}`),
    async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const path = new URL(request.url()).pathname.replace(/^.*\/v1/, '');
      const headers = request.headers();
      const call: Call = {
        method: request.method(),
        path,
        body: request.postDataJSON() as unknown,
        reauth: headers['x-reauth-token'] ?? null,
        idempotencyKey: headers['idempotency-key'] ?? null,
      };
      calls.push(call);
      const required = () => reply(route, apiError(403, 'REAUTH_REQUIRED', { method: 'password' }));
      if (call.method === 'GET' && path === API) {
        return reply(route, {
          status: 200,
          body: { prefix: server.prefix, count: server.count ?? server.accounts.length, limit: 200, accounts: server.accounts },
        });
      }
      if (call.method === 'POST' && path === API) {
        const key = call.idempotencyKey;
        if (key && created.has(key)) return reply(route, { status: 200, body: created.get(key) });
        if (!reauthOk(call.reauth)) return required();
        const body = call.body as Record<string, unknown>;
        const custom = server.create?.(body, key);
        const prefix = server.prefix ?? (body.prefix as string);
        const next = account(server.accounts.length + 100, {
          username: `${prefix}.${body.name as string}`,
          displayName: body.displayName as string,
        });
        if (custom === 'abort') {
          // Như mất mạng sau khi server đã tạo xong: lần gửi lại cùng khóa nhận tài khoản đã tạo.
          if (key) created.set(key, next);
          server.prefix = prefix;
          server.accounts = [...server.accounts, next];
          return route.abort('connectionreset');
        }
        if (custom) return reply(route, custom);
        if (key) created.set(key, next);
        server.prefix = prefix;
        server.accounts = [...server.accounts, next];
        return reply(route, { status: 201, body: next });
      }
      const match = path.match(/\/member-accounts\/([^/]+)(?:\/([a-z-]+))?$/);
      const target = match ? server.accounts.find((a) => a.id === match[1]) : undefined;
      if (!target) return reply(route, apiError(404, 'MEMBER_ACCOUNT_NOT_FOUND'));
      const action = match?.[2];
      const update = (patch: Partial<Account>) => {
        server.accounts = server.accounts.map((a) => (a.id === target.id ? { ...a, ...patch } : a));
      };
      if (call.method === 'DELETE') {
        server.accounts = server.accounts.filter((a) => a.id !== target.id);
      } else if (action === 'disable') {
        update({ status: 'disabled' });
      } else if (action === 'enable') {
        if (!reauthOk(call.reauth)) return required();
        update({ status: 'active' });
      } else if (action === 'reset-password') {
        if (!reauthOk(call.reauth)) return required();
      } else if (action === 'unlock-sign-in') {
        update({ status: 'active' });
      }
      return reply(route, { status: 204 });
    },
  );
  await page.goto(path);
  return { calls, identityCalls };
}

const cards = (page: Page) => page.locator('[data-slot="member-account-card"]');
const card = (page: Page, username: string) => cards(page).filter({ hasText: username });
const dialog = (page: Page) => page.getByRole('dialog');
const alertDialog = (page: Page) => page.getByRole('alertdialog');
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const openMenu = async (page: Page, username: string) => {
  await card(page, username).getByRole('button', { name: `Thao tác cho ${username}` }).click();
};

/** Điền form tạo (phần tên, tên hiển thị, mật khẩu, tick xác nhận) rồi bấm "Tạo". */
async function fillCreateForm(page: Page, { name = 'lan', displayName = 'Nguyễn Lan', password = NEW_PASSWORD } = {}) {
  const form = dialog(page);
  await form.getByLabel('Phần tên').fill(name);
  await form.getByLabel('Tên hiển thị').fill(displayName);
  await form.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await form.getByRole('checkbox', { name: 'Tôi đã báo người dùng tài khoản rằng BTC lưu tên của họ.' }).check();
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
}

async function confirmReauthInDialog(page: Page, password = PASSWORD, { first = true } = {}) {
  const step = dialog(page);
  const heading = step.getByRole('heading', { name: 'Nhập mật khẩu để tiếp tục' });
  if (first) await expect(heading).toBeFocused();
  else await expect(heading).toBeVisible();
  await step.getByLabel('Mật khẩu của bạn').fill(password);
  await step.getByRole('button', { name: 'Xác nhận' }).click();
}

test('chưa có tài khoản: empty-state "Chưa có tài khoản nào." + "Tạo tài khoản", bộ đếm, dòng email; 320px không cuộn ngang', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 667 });
  const { calls } = await openMembers(page, { prefix: null, accounts: [] });
  await expect(page.getByRole('heading', { name: 'Thành viên', level: 1 })).toBeVisible();
  const empty = page.locator('[data-slot="empty-state"]');
  await expect(empty).toContainText('Chưa có tài khoản nào.');
  await expect(empty.getByRole('button', { name: 'Tạo tài khoản' })).toBeVisible();
  await expect(page.locator('[data-slot="member-accounts-counter"]')).toHaveText('Đã dùng 0 trên 200 tài khoản');
  await expect(page.locator('[data-slot="member-accounts-prefix"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="member-accounts-notice"]')).toHaveText(
    'Tickee gửi email báo cho bạn mỗi khi có tài khoản được tạo, đặt lại mật khẩu hoặc mở khóa.',
  );
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  expect(calls.some((c) => c.path === `/orgs/${ORG_ID}/event-members`)).toBe(false);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('danh sách: trạng thái, Sự kiện đang gán (link tab Thành viên), đăng nhập gần nhất, tiền tố; tìm và lọc phía client', async ({
  page,
}) => {
  await openMembers(page, {
    prefix: 'clbabc',
    accounts: [
      account(1, {
        displayName: 'Nguyễn Lan',
        username: 'clbabc.lan',
        events: [{ id: EVENT_A, name: 'Giải chạy Hà Nội 2026' }],
        lastSignedInAt: '2026-12-10T03:04:00.000Z',
      }),
      account(2, { displayName: 'Trần Bình', username: 'clbabc.binh', status: 'disabled' }),
      account(3, { displayName: 'Lê Chi', username: 'clbabc.chi', status: 'sign_in_locked' }),
    ],
  });
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('[data-slot="member-accounts-prefix"]')).toHaveText(
    'Tiền tố tên đăng nhập: clbabc (không đổi được)',
  );
  await expect(page.locator('[data-slot="member-accounts-counter"]')).toHaveText('Đã dùng 3 trên 200 tài khoản');
  const lan = card(page, 'clbabc.lan');
  await expect(lan.locator('[data-slot="member-account-last-sign-in"]')).toHaveText('Đăng nhập gần nhất 10:04 10/12/2026');
  await expect(lan.locator('[data-slot="status-badge"]')).toHaveCount(0);
  await expect(lan.getByRole('link', { name: 'Giải chạy Hà Nội 2026' })).toHaveAttribute(
    'href',
    `${base}/su-kien/${EVENT_A}?tab=thanh-vien`,
  );
  await expect(card(page, 'clbabc.binh').locator('[data-slot="member-account-last-sign-in"]')).toHaveText('Chưa đăng nhập');
  await expect(card(page, 'clbabc.binh').locator('[data-slot="status-badge"]')).toHaveText('Đã khóa');
  await expect(card(page, 'clbabc.chi').locator('[data-slot="status-badge"]')).toHaveText('Tạm khóa đăng nhập');

  await page.getByRole('searchbox', { name: 'Tìm theo tên hiển thị hoặc tên đăng nhập' }).fill('tran');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('Trần Bình');
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button', { name: 'Tạm khóa đăng nhập' }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText('clbabc.chi');
  await page.getByRole('button', { name: 'Tất cả' }).click();
  await expect(cards(page)).toHaveCount(3);
});

test('≥ md: bảng có cột tên đăng nhập và Sự kiện đang gán; bấm Sự kiện mở tab Thành viên của Sự kiện đó', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openMembers(page, {
    prefix: 'clbabc',
    accounts: [account(1, { username: 'clbabc.lan', events: [{ id: EVENT_B, name: 'Đêm nhạc Mùa Thu' }] })],
  });
  const table = page.locator('[data-slot="member-accounts-table"]');
  await expect(table).toBeVisible();
  await expect(page.locator('[data-slot="member-accounts-list"]')).toBeHidden();
  await expect(table.getByRole('columnheader', { name: 'Sự kiện đang gán' })).toBeVisible();
  await table.getByRole('link', { name: 'Đêm nhạc Mùa Thu' }).click();
  await page.waitForURL(`**${base}/su-kien/${EVENT_B}?tab=thanh-vien`);
});

test('từ 180 tài khoản: bộ đếm warning kèm chữ; đủ 200: "Tạo tài khoản" tắt kèm lý do', async ({ page }) => {
  await openMembers(page, { prefix: 'clbabc', accounts: [account(1)], count: 185 });
  const counter = page.locator('[data-slot="member-accounts-counter"]');
  await expect(counter).toHaveText('Đã dùng 185 trên 200 tài khoản · Sắp đạt giới hạn');
  await expect(counter).toHaveAttribute('data-warning', 'true');
  await expect(page.getByRole('button', { name: 'Tạo tài khoản' })).toBeEnabled();
});

test('đủ 200 tài khoản: "Tạo tài khoản" tắt kèm "BTC đã có 200 tài khoản…"', async ({ page }) => {
  await openMembers(page, { prefix: 'clbabc', accounts: [account(1)], count: 200 });
  await expect(page.getByRole('button', { name: 'Tạo tài khoản' })).toBeDisabled();
  await expect(page.locator('[data-slot="member-accounts-full"]')).toHaveText(
    'BTC đã có 200 tài khoản. Xóa tài khoản không dùng để tạo thêm.',
  );
});

test('tạo lần đầu: tiền tố gợi ý, chuẩn hóa khi rời ô, xem trước, checkbox bắt buộc, xác nhận lại trong cùng Dialog, kết quả lấy mật khẩu từ form; lần sau không hỏi lại và tiền tố cố định', async ({
  page,
}) => {
  await fakeClipboard(page);
  const { calls, identityCalls } = await openMembers(page, { prefix: null, accounts: [] });
  await page.locator('[data-slot="empty-state"]').getByRole('button', { name: 'Tạo tài khoản' }).click();
  const form = dialog(page);
  await expect(form.getByRole('heading', { name: 'Tạo tài khoản' })).toBeVisible();
  const prefix = form.getByLabel('Tiền tố tên đăng nhập');
  await expect(prefix).toHaveValue('clbcovuaquan3');
  await expect(form).toContainText('3–16 ký tự, bắt đầu bằng chữ cái. Không đổi được sau này.');
  await expect(form).toContainText('2–32 ký tự: chữ thường không dấu, số, - hoặc _');
  await prefix.fill('CLBabc');
  await form.getByLabel('Phần tên').fill('Lân');
  await form.getByLabel('Tên hiển thị').click();
  await expect(prefix).toHaveValue('clbabc');
  await expect(form.getByLabel('Phần tên')).toHaveValue('lan');
  await expect(form.locator('[data-slot="username-preview"]')).toHaveText('Tên đăng nhập: clbabc.lan');
  await form.getByLabel('Tên hiển thị').fill('Nguyễn Lan');

  // Mật khẩu: hiện chữ mặc định, nút có `aria-pressed`; "Tạo mật khẩu" điền ô và báo aria-live.
  const password = form.getByLabel('Mật khẩu', { exact: true });
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveAttribute('autocomplete', 'new-password');
  await expect(form.getByRole('button', { name: 'Hiện mật khẩu' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('button', { name: 'Tạo mật khẩu' }).click();
  const generated = await password.inputValue();
  expect(generated).toHaveLength(16);
  expect(generated).not.toMatch(/[l1IO0]/);
  await expect(form.locator('[data-slot="password-generated"]')).toHaveText('Đã tạo mật khẩu mới.');

  // Chưa tick → lỗi gắn checkbox, không gửi.
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(form.getByText('Cần xác nhận trước khi tạo tài khoản.')).toBeVisible();
  expect(calls.filter((c) => c.method === 'POST')).toEqual([]);

  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  // REAUTH_REQUIRED → bước trong cùng Dialog (không Dialog thứ hai).
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await confirmReauthInDialog(page, 'sai-mat-khau');
  await expect(form.getByText('Mật khẩu chưa đúng.')).toBeVisible();
  await confirmReauthInDialog(page, PASSWORD, { first: false });

  const title = form.getByRole('heading', { name: 'Đã tạo clbabc.lan' });
  await expect(title).toBeFocused();
  await expect(form.locator('[data-slot="result-username"]')).toHaveText('clbabc.lan');
  await expect(form.locator('[data-slot="result-password"]')).toHaveText(generated);
  await expect(form).toContainText('Mật khẩu chỉ hiện một lần. Gửi riêng cho từng người, không gửi vào nhóm chung.');
  const posts = calls.filter((c) => c.method === 'POST' && c.path === API);
  expect(posts).toHaveLength(2);
  expect(posts[0]!.reauth).toBeNull();
  expect(posts[1]!.reauth).toBe('grant-1');
  expect(posts[0]!.idempotencyKey).toBeTruthy();
  expect(posts[1]!.idempotencyKey).toBe(posts[0]!.idempotencyKey);
  expect(posts[1]!.body).toEqual({ name: 'lan', displayName: 'Nguyễn Lan', password: generated, ownerAttested: true, prefix: 'clbabc' });
  expect(identityCalls.filter((c) => c.path === '/identity/reauth').map((c) => (c.body as { scope?: string }).scope)).toEqual([
    'member_accounts',
    'member_accounts',
  ]);

  await form.getByRole('button', { name: 'Sao chép mật khẩu' }).click();
  await expect(form.getByRole('button', { name: 'Đã sao chép' })).toBeVisible();
  await form.getByRole('button', { name: 'Sao chép cả tên đăng nhập và mật khẩu' }).click();
  expect(await copied(page)).toEqual([generated, `clbabc.lan\n${generated}\n${WEB_ORIGIN}/dang-nhap`]);
  await form.getByRole('button', { name: 'Xong' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.locator('[data-slot="member-accounts-prefix"]')).toHaveText(
    'Tiền tố tên đăng nhập: clbabc (không đổi được)',
  );

  // Lần thứ hai trong 5 phút: tiền tố là phần cố định, không hỏi mật khẩu lại.
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(dialog(page).getByLabel('Tiền tố tên đăng nhập')).toHaveCount(0);
  await expect(dialog(page).locator('[data-slot="fixed-prefix"]')).toHaveText('clbabc.');
  await fillCreateForm(page, { name: 'binh', displayName: 'Trần Bình' });
  await expect(dialog(page).getByRole('heading', { name: 'Đã tạo clbabc.binh' })).toBeVisible();
  const second = calls.filter((c) => c.method === 'POST' && c.path === API).at(-1)!;
  expect(second.reauth).toBe('grant-1');
  expect(second.body).toEqual({ name: 'binh', displayName: 'Trần Bình', password: NEW_PASSWORD, ownerAttested: true });
  expect(second.idempotencyKey).not.toBe(posts[0]!.idempotencyKey);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth')).toHaveLength(2);
});

test('mỗi mã lỗi của lệnh tạo có trạng thái riêng, form giữ dữ liệu', async ({ page }) => {
  let next: Reply | undefined;
  await openMembers(page, { prefix: null, accounts: [], reauth: false, create: () => next });
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  const form = dialog(page);
  await form.getByLabel('Tiền tố tên đăng nhập').fill('clbabc');

  next = apiError(409, 'USERNAME_TAKEN');
  await fillCreateForm(page);
  await expect(form.getByText('Tên đăng nhập này đã được dùng, kể cả bởi tài khoản đã xóa. Chọn tên khác.')).toBeVisible();
  await expect(form.getByLabel('Phần tên')).toHaveValue('lan');
  await expect(form.getByLabel('Tên hiển thị')).toHaveValue('Nguyễn Lan');

  next = apiError(409, 'USERNAME_PREFIX_TAKEN');
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(form.getByText('Tiền tố này đã được BTC khác dùng. Chọn tiền tố khác.')).toBeVisible();

  next = apiError(429, 'RATE_LIMITED', { retryAfterSeconds: 1500 });
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(form.getByText('Bạn vừa tạo nhiều tài khoản. Thử lại sau 25 phút.')).toBeVisible();

  next = apiError(409, 'USERNAME_PREFIX_LOCKED', { prefix: 'clbxyz' });
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(form.getByText('BTC đã chốt tiền tố clbxyz. Kiểm tra lại tên đăng nhập.')).toBeVisible();
  await expect(form.getByLabel('Tiền tố tên đăng nhập')).toHaveCount(0);
  await expect(form.locator('[data-slot="fixed-prefix"]')).toHaveText('clbxyz.');
  await expect(form.getByLabel('Phần tên')).toHaveValue('lan');

  next = apiError(409, 'MEMBER_ACCOUNT_LIMIT');
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(form.getByText('BTC đã có 200 tài khoản. Xóa tài khoản không dùng để tạo thêm.').first()).toBeVisible();
  await expect(form.getByRole('button', { name: 'Tạo', exact: true })).toBeDisabled();
});

test('lỗi mạng sau khi server đã tạo: "Thử lại" gửi cùng Idempotency-Key, bước kết quả hiện đúng mật khẩu đã nhập', async ({
  page,
}) => {
  let abort = true;
  const { calls } = await openMembers(page, {
    prefix: 'clbabc',
    accounts: [account(1)],
    reauth: false,
    create: () => (abort ? ((abort = false), 'abort') : undefined),
  });
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await fillCreateForm(page, { name: 'lan', password: NEW_PASSWORD });
  const form = dialog(page);
  await expect(form.getByText('Chưa tạo được tài khoản. Kiểm tra kết nối rồi thử lại.')).toBeVisible();
  await expect(form.getByLabel('Phần tên')).toHaveValue('lan');
  await form.getByRole('button', { name: 'Thử lại' }).click();
  await expect(form.getByRole('heading', { name: 'Đã tạo clbabc.lan' })).toBeVisible();
  await expect(form.locator('[data-slot="result-password"]')).toHaveText(NEW_PASSWORD);
  const posts = calls.filter((c) => c.method === 'POST' && c.path === API);
  expect(posts).toHaveLength(2);
  expect(posts[1]!.idempotencyKey).toBe(posts[0]!.idempotencyKey);
  expect(posts[1]!.body).toEqual(posts[0]!.body);
});

test('đóng bước kết quả khi chưa sao chép: lần đầu cảnh báo tại chỗ, lần sau mới đóng; clipboard bị chặn → chọn chữ kèm câu hướng dẫn', async ({
  page,
}) => {
  await fakeClipboard(page, true);
  await openMembers(page, { prefix: 'clbabc', accounts: [], reauth: false });
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await fillCreateForm(page);
  const form = dialog(page);
  await expect(form.getByRole('heading', { name: 'Đã tạo clbabc.lan' })).toBeVisible();
  await form.getByRole('button', { name: 'Sao chép mật khẩu' }).click();
  await expect(form.getByText('Chưa sao chép được — chọn và sao chép tay.')).toBeVisible();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(NEW_PASSWORD);
  // "Sao chép cả…": hiện và chọn sẵn tên đăng nhập, mật khẩu, URL đăng nhập, mỗi thứ một dòng.
  await form.getByRole('button', { name: 'Sao chép cả tên đăng nhập và mật khẩu' }).click();
  await expect(form.locator('[data-slot="copy-fallback"]')).toBeVisible();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
    ['clbabc.lan', NEW_PASSWORD, `${WEB_ORIGIN}/dang-nhap`].join('\n'),
  );
  await page.keyboard.press('Escape');
  await expect(form.getByText('Bạn chưa sao chép mật khẩu. Đóng rồi sẽ không xem lại được.')).toBeVisible();
  await expect(dialog(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('Khóa qua AlertDialog (focus ở nút an toàn) rồi Mở khóa qua xác nhận lại toàn cục với grant nhóm', async ({ page }) => {
  const { calls, identityCalls } = await openMembers(page, {
    prefix: 'clbabc',
    accounts: [account(1, { username: 'clbabc.lan', displayName: 'Nguyễn Lan', events: [{ id: EVENT_A, name: 'Giải A' }] })],
  });
  await openMenu(page, 'clbabc.lan');
  await page.getByRole('menuitem', { name: 'Khóa' }).click();
  const confirm = alertDialog(page);
  await expect(confirm.getByRole('heading', { name: 'Khóa Nguyễn Lan?' })).toBeVisible();
  await expect(confirm).toContainText('Người này bị đăng xuất ngay và không đăng nhập được. Các Sự kiện đang gán được giữ lại.');
  await expect(confirm.getByRole('button', { name: 'Không khóa' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Khóa tài khoản' }).click();
  await expect(alertDialog(page)).toHaveCount(0);
  await expect(card(page, 'clbabc.lan').locator('[data-slot="status-badge"]')).toHaveText('Đã khóa');
  await expect(card(page, 'clbabc.lan').getByRole('button', { name: 'Thao tác cho clbabc.lan' })).toBeFocused();
  expect(calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.reauth])).toEqual([
    [`${API}/${accountId(1)}/disable`, null],
  ]);

  await openMenu(page, 'clbabc.lan');
  await page.getByRole('menuitem', { name: 'Mở khóa' }).click();
  const reauth = page.getByRole('dialog', { name: 'Xác nhận để tiếp tục' });
  await reauth.getByLabel('Mật khẩu', { exact: true }).fill(PASSWORD);
  await reauth.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(
    page.getByText('Đã mở khóa Nguyễn Lan. Người này đăng nhập lại được bằng mật khẩu hiện tại; quyền còn hạn dùng lại ngay.'),
  ).toBeVisible();
  await expect(card(page, 'clbabc.lan').locator('[data-slot="status-badge"]')).toHaveCount(0);
  expect((identityCalls.find((c) => c.path === '/identity/reauth')!.body as { scope?: string }).scope).toBe('member_accounts');
  expect(calls.filter((c) => c.path.endsWith('/enable')).map((c) => c.reauth)).toEqual([null, 'grant-1']);
});

test('Đặt lại mật khẩu: Dialog, xác nhận lại trong cùng Dialog, kết quả kèm "Người này đã bị đăng xuất ở mọi thiết bị."', async ({
  page,
}) => {
  const { calls } = await openMembers(page, {
    prefix: 'clbabc',
    accounts: [account(1, { username: 'clbabc.lan', displayName: 'Nguyễn Lan' })],
  });
  await openMenu(page, 'clbabc.lan');
  await page.getByRole('menuitem', { name: 'Đặt lại mật khẩu' }).click();
  const form = dialog(page);
  await form.getByLabel('Mật khẩu mới').fill('ngan');
  await form.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
  await expect(form.getByText(/^Mật khẩu chưa đạt/)).toBeVisible();
  await form.getByLabel('Mật khẩu mới').fill(NEW_PASSWORD);
  await form.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
  await confirmReauthInDialog(page);
  await expect(form.getByRole('heading', { name: 'Đã đặt lại mật khẩu cho clbabc.lan' })).toBeFocused();
  await expect(form.locator('[data-slot="result-password"]')).toHaveText(NEW_PASSWORD);
  await expect(form).toContainText('Người này đã bị đăng xuất ở mọi thiết bị.');
  expect(calls.filter((c) => c.path.endsWith('/reset-password')).map((c) => [c.reauth, c.body])).toEqual([
    [null, { password: NEW_PASSWORD }],
    ['grant-1', { password: NEW_PASSWORD }],
  ]);
});

test('Gỡ tạm khóa chỉ có khi đang tạm khóa đăng nhập; toast "Đã gỡ tạm khóa…"', async ({ page }) => {
  const { calls } = await openMembers(page, {
    prefix: 'clbabc',
    accounts: [
      account(1, { username: 'clbabc.lan', displayName: 'Nguyễn Lan', status: 'sign_in_locked' }),
      account(2, { username: 'clbabc.binh' }),
    ],
  });
  await openMenu(page, 'clbabc.binh');
  await expect(page.getByRole('menuitem', { name: 'Gỡ tạm khóa' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openMenu(page, 'clbabc.lan');
  await page.getByRole('menuitem', { name: 'Gỡ tạm khóa' }).click();
  await expect(page.getByText('Đã gỡ tạm khóa. Nguyễn Lan đăng nhập lại được ngay.')).toBeVisible();
  await expect(card(page, 'clbabc.lan').locator('[data-slot="status-badge"]')).toHaveCount(0);
  expect(calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.reauth])).toEqual([
    [`${API}/${accountId(1)}/unlock-sign-in`, null],
  ]);
});

test('Xóa qua AlertDialog: nêu số Sự kiện, "Không hoàn tác được.", focus ở "Giữ tài khoản"; xóa xong focus dòng kế tiếp', async ({
  page,
}) => {
  const { calls } = await openMembers(page, {
    prefix: 'clbabc',
    accounts: [
      account(1, {
        username: 'clbabc.lan',
        displayName: 'Nguyễn Lan',
        events: [
          { id: EVENT_A, name: 'Giải A' },
          { id: EVENT_B, name: 'Giải B' },
        ],
      }),
      account(2, { username: 'clbabc.binh' }),
    ],
  });
  await openMenu(page, 'clbabc.lan');
  const items = page.getByRole('menuitem');
  await expect(items.last()).toHaveText('Xóa');
  await page.getByRole('menuitem', { name: 'Xóa' }).click();
  const confirm = alertDialog(page);
  await expect(confirm.getByRole('heading', { name: 'Xóa Nguyễn Lan?' })).toBeVisible();
  await expect(confirm).toContainText(
    'Đang gán ở 2 Sự kiện. Người này mất quyền ở mọi Sự kiện; tên vẫn hiện trong lịch sử check-in. Tên đăng nhập không dùng lại được.',
  );
  await expect(confirm).toContainText('Không hoàn tác được.');
  await expect(confirm.getByRole('button', { name: 'Giữ tài khoản' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Xóa tài khoản' }).click();
  await expect(alertDialog(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await expect(card(page, 'clbabc.binh').getByRole('button', { name: 'Thao tác cho clbabc.binh' })).toBeFocused();
  expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([`${API}/${accountId(1)}`]);
});

test('tài khoản đã bị xóa ở nơi khác: thao tác dòng nhận 404 → đóng hộp thoại, báo, tải lại danh sách', async ({ page }) => {
  const server: Server = {
    prefix: 'clbabc',
    accounts: [account(1, { username: 'clbabc.lan', displayName: 'Nguyễn Lan' }), account(2, { username: 'clbabc.binh' })],
    reauth: false,
  };
  await openMembers(page, server);
  await expect(cards(page)).toHaveCount(2);
  const gone = 'Tài khoản này không còn. Danh sách đã được tải lại.';

  // Khóa (AlertDialog): tab khác vừa xóa clbabc.lan.
  await openMenu(page, 'clbabc.lan');
  server.accounts = server.accounts.filter((a) => a.id !== accountId(1));
  await page.getByRole('menuitem', { name: 'Khóa' }).click();
  await alertDialog(page).getByRole('button', { name: 'Khóa tài khoản' }).click();
  await expect(alertDialog(page)).toHaveCount(0);
  await expect(page.getByText(gone)).toBeVisible();
  await expect(cards(page)).toHaveCount(1);

  // Đặt lại mật khẩu (Dialog): tab khác vừa xóa clbabc.binh.
  await openMenu(page, 'clbabc.binh');
  server.accounts = [];
  await page.getByRole('menuitem', { name: 'Đặt lại mật khẩu' }).click();
  await dialog(page).getByLabel('Mật khẩu mới').fill(NEW_PASSWORD);
  await dialog(page).getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(0);
});

test('320px: tên và tên đăng nhập dài, nhiều Sự kiện không làm cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await openMembers(page, {
    prefix: 'clbabcdefghijklm',
    accounts: [
      account(1, {
        username: 'clbabcdefghijklm.nguyen_thi_phuong_thao_hoang_le_mi',
        displayName: 'Nguyễn Thị Phương Thảo Hoàng Lê Minh Châu',
        status: 'sign_in_locked',
        events: [{ id: EVENT_A, name: 'Hội nghị Thường niên Cộng đồng Người làm Sự kiện Việt Nam lần thứ Mười Hai' }],
      }),
    ],
  });
  await expect(cards(page)).toHaveCount(1);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

test('Thành viên Sự kiện mở trang Thành viên của BTC: "Chỉ Owner xem được mục này.", không gọi api của trang', async ({
  page,
}) => {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    'GET /me/memberships': () =>
      memberships([], [eventMembership(EVENT_A, ['checkin.scan', 'checkin.lookup'], { organizationId: ORG_ID, organizationName: ORG_NAME })]),
  });
  await page.goto(MEMBERS_PATH);
  await expect(page.getByText('Chỉ Owner xem được mục này.')).toBeVisible();
  expect(calls.filter((c) => c.path.startsWith(API))).toEqual([]);
});

test('Tài khoản Thành viên bị đặt lại mật khẩu giữa phiên: request kế tiếp 401 → về đăng nhập với "Phiên đăng nhập đã kết thúc…"', async ({
  page,
}) => {
  await page.clock.install();
  let ended = false;
  await mockIdentityApi(page, { 'GET /identity/me': () => (ended ? apiError(401, 'UNAUTHENTICATED') : memberMe()) });
  await mockOrganizerApi(page, {
    'GET /me/memberships': () => (ended ? apiError(401, 'UNAUTHENTICATED') : memberships([], [])),
  });
  await page.goto('/btc');
  await expect(page.getByText('Bạn chưa được giao Sự kiện nào', { exact: true })).toBeVisible();
  ended = true;
  // Dữ liệu đã cũ (quá `staleTime`) và tab được xem lại → tải lại nền → 401.
  await page.clock.fastForward(60_000);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('visibilitychange'));
  });
  // Kèm `returnTo`: đăng nhập lại thì về đúng trang đang xem.
  await page.waitForURL(
    (url) => url.pathname === '/dang-nhap' && url.searchParams.get('ly-do') === 'phien-ket-thuc' && url.searchParams.get('returnTo') === '/btc',
  );
  await expect(page.getByText('Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC.')).toBeVisible();
});
