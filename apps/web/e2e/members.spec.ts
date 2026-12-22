import type { Page, Route } from '@playwright/test';

import { computed, PAINT_PROPS, systemColor } from './contrast';
import { expect, test } from './fixtures';
import { apiError, me, memberMe, mockIdentityApi, WEB_ORIGIN, type Reply } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Trang Thành viên cấp BTC (`member-accounts`, Story 11.2) với API giả: danh sách Tài khoản Thành viên, tạo
 * (`member-account-form`: form rồi kết quả trong cùng `Dialog`, không ô tích, không xác nhận lại (11/12/2026),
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
  /** Thay kết quả của `POST …/member-accounts`. */
  create?: (body: Record<string, unknown>, key: string | null) => Reply | 'abort' | undefined;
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
  const calls: Call[] = [];
  const identityCalls = await mockIdentityApi(page, {
    'GET /identity/me': () => me(CONSENTED),
  });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
  });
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
      if (call.method === 'GET' && path === API) {
        return reply(route, {
          status: 200,
          body: { prefix: server.prefix, count: server.count ?? server.accounts.length, limit: 200, accounts: server.accounts },
        });
      }
      if (call.method === 'POST' && path === API) {
        const key = call.idempotencyKey;
        if (key && created.has(key)) return reply(route, { status: 200, body: created.get(key) });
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
        update({ status: 'active' });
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

/** Điền form tạo (phần tên, tên hiển thị, mật khẩu) rồi bấm "Tạo". */
async function fillCreateForm(page: Page, { name = 'lan', displayName = 'Nguyễn Lan', password = NEW_PASSWORD } = {}) {
  const form = dialog(page);
  await form.getByLabel('Phần tên').fill(name);
  await form.getByLabel('Tên hiển thị').fill(displayName);
  await form.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();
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
  // Story 12.3: nút chính trong empty-state Dashboard cỡ `sm`.
  await expect(empty.getByRole('button', { name: 'Tạo tài khoản' })).toHaveCSS('height', '40px');
  await expect(page.locator('[data-slot="member-accounts-counter"]')).toHaveText('Đã dùng 0 trên 200 tài khoản');
  await expect(page.locator('[data-slot="member-accounts-prefix"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="member-accounts-notice"]')).toHaveText(
    'Tickee gửi email báo cho bạn mỗi khi có tài khoản được tạo, đặt lại mật khẩu, mở khóa, hoặc được gán hay sửa quyền ngoài Soát vé.',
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

test('tạo lần đầu: tiền tố gợi ý, chuẩn hóa khi rời ô, xem trước, không ô tích, không hỏi mật khẩu, kết quả lấy mật khẩu từ form; lần sau tiền tố cố định', async ({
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

  // Không còn ô tích NĐ 13 (11/12/2026); "Tạo" đi thẳng tới bước kết quả, không bước "Nhập mật khẩu để tiếp tục".
  await expect(form.getByRole('checkbox')).toHaveCount(0);
  await form.getByRole('button', { name: 'Tạo', exact: true }).click();

  const title = form.getByRole('heading', { name: 'Đã tạo clbabc.lan' });
  await expect(title).toBeFocused();
  await expect(form.locator('[data-slot="result-username"]')).toHaveText('clbabc.lan');
  await expect(form.locator('[data-slot="result-password"]')).toHaveText(generated);
  await expect(form).toContainText('Mật khẩu chỉ hiện một lần. Gửi riêng cho từng người, không gửi vào nhóm chung.');
  await expect(page.getByRole('heading', { name: 'Nhập mật khẩu để tiếp tục' })).toHaveCount(0);
  const posts = calls.filter((c) => c.method === 'POST' && c.path === API);
  expect(posts).toHaveLength(1);
  expect(posts[0]!.reauth).toBeNull();
  expect(posts[0]!.idempotencyKey).toBeTruthy();
  expect(posts[0]!.body).toEqual({ name: 'lan', displayName: 'Nguyễn Lan', password: generated, prefix: 'clbabc' });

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

  // Lần thứ hai: tiền tố là phần cố định.
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(dialog(page).getByLabel('Tiền tố tên đăng nhập')).toHaveCount(0);
  await expect(dialog(page).locator('[data-slot="fixed-prefix"]')).toHaveText('clbabc.');
  await fillCreateForm(page, { name: 'binh', displayName: 'Trần Bình' });
  await expect(dialog(page).getByRole('heading', { name: 'Đã tạo clbabc.binh' })).toBeVisible();
  const second = calls.filter((c) => c.method === 'POST' && c.path === API).at(-1)!;
  expect(second.reauth).toBeNull();
  expect(second.body).toEqual({ name: 'binh', displayName: 'Trần Bình', password: NEW_PASSWORD });
  expect(second.idempotencyKey).not.toBe(posts[0]!.idempotencyKey);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth')).toHaveLength(0);
});

test('mỗi mã lỗi của lệnh tạo có trạng thái riêng, form giữ dữ liệu', async ({ page }) => {
  let next: Reply | undefined;
  await openMembers(page, { prefix: null, accounts: [], create: () => next });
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
  await openMembers(page, { prefix: 'clbabc', accounts: [] });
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

test('Khóa qua AlertDialog (focus ở nút an toàn) rồi Mở khóa ngay, không hỏi mật khẩu', async ({ page }) => {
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
  await expect(
    page.getByText('Đã mở khóa Nguyễn Lan. Người này đăng nhập lại được bằng mật khẩu hiện tại; quyền còn hạn dùng lại ngay.'),
  ).toBeVisible();
  await expect(card(page, 'clbabc.lan').locator('[data-slot="status-badge"]')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Xác nhận để tiếp tục' })).toHaveCount(0);
  expect(identityCalls.filter((c) => c.path === '/identity/reauth')).toHaveLength(0);
  expect(calls.filter((c) => c.path.endsWith('/enable')).map((c) => c.reauth)).toEqual([null]);
});

test('Đặt lại mật khẩu: Dialog, không hỏi mật khẩu của Owner, kết quả kèm "Người này đã bị đăng xuất ở mọi thiết bị."', async ({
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
  await expect(form.getByRole('heading', { name: 'Đã đặt lại mật khẩu cho clbabc.lan' })).toBeFocused();
  await expect(form.locator('[data-slot="result-password"]')).toHaveText(NEW_PASSWORD);
  await expect(form).toContainText('Người này đã bị đăng xuất ở mọi thiết bị.');
  expect(calls.filter((c) => c.path.endsWith('/reset-password')).map((c) => [c.reauth, c.body])).toEqual([
    [null, { password: NEW_PASSWORD }],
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

// Story 12.10: bảng Tài khoản Thành viên nhận hình `data-table` qua `ui/table.tsx` (không sửa file của trang).
test.describe('Story 12.10: bảng Tài khoản Thành viên theo data-table', () => {
  test('tiêu đề caption-strong 12/16 600 muted không nền; hàng ngăn viền 1px border; ô body-sm 14/22 400', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 1024, height: 768 });
    await openMembers(page, { prefix: 'clbabc', accounts: [account(1), account(2)] });
    const table = page.locator('[data-slot="member-accounts-table"]');
    await expect(table).toBeVisible();
    for (const head of await table.getByRole('columnheader').all()) {
      await expect(head).toHaveCSS('font-size', '12px');
      await expect(head).toHaveCSS('line-height', '16px');
      await expect(head).toHaveCSS('font-weight', '600');
      await expect(head).toHaveCSS('color', 'rgb(92, 94, 82)');
      await expect(head).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
    const rows = page.locator('[data-slot="member-account-row"]');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveCSS('border-bottom-width', '1px');
    await expect(rows.nth(0)).toHaveCSS('border-bottom-color', 'rgb(220, 221, 210)');
    const cell = rows.nth(0).getByRole('cell').nth(2);
    await expect(cell).toHaveCSS('font-size', '14px');
    await expect(cell).toHaveCSS('line-height', '22px');
    await expect(cell).toHaveCSS('font-weight', '400');
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: trang Thành viên theo "Mực & Chanh": khung bảng là thẻ surface bo `rounded.xl` hairline (bảng như 12.10),
// khối tải bo 24 nền sunken, nút lọc đang chọn `button-primary` và nút khác `button-secondary`, menu của hàng
// `popover-menu` bo 20; `AlertDialog` và focus ban đầu như code. Giá trị đọc từ trình duyệt.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1212 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brand: 'rgb(198, 241, 53)',
    onBrand: 'rgb(17, 18, 9)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brand: 'rgb(210, 255, 63)',
    onBrand: 'rgb(17, 18, 9)',
  },
} as const;
const hairline1212 = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const membersFrame = (page: Page) => page.getByRole('region', { name: 'Tài khoản Thành viên' });

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1212[scheme];

  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const size of [
      { width: 1280, height: 900 },
      { width: 390, height: 844 },
    ]) {
      test(`${size.width}: khung bảng surface bo 24 hairline; dòng email và bộ đếm body-sm muted; nút lọc đang chọn button-primary, nút khác button-secondary (aria-pressed như code); menu của hàng bo 20`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await openMembers(page, { prefix: 'clbabc', accounts: [account(1), account(2, { status: 'disabled' })] });
        const frame = membersFrame(page);
        await expect(frame).toBeVisible();
        await expect(frame).toHaveCSS('background-color', look.surface);
        await expect(frame).toHaveCSS('border-top-left-radius', '24px');
        await expect(frame).toHaveCSS('box-shadow', hairline1212(look.border));
        const notice = page.locator('[data-slot="member-accounts-notice"]');
        await expect(notice).toHaveCSS('font-size', '14px');
        await expect(notice).toHaveCSS('color', look.muted);
        await expect(page.locator('[data-slot="member-accounts-counter"]')).toHaveCSS('font-size', '14px');
        await expect(page.locator('[data-slot="member-accounts-prefix"]')).toHaveCSS('font-size', '14px');

        const filter = page.locator('[data-slot="member-accounts-filter"]').getByRole('button');
        const count = await filter.count();
        expect(count).toBeGreaterThan(1);
        for (let i = 0; i < count; i += 1) {
          const button = filter.nth(i);
          if ((await button.getAttribute('aria-pressed')) === 'true') {
            await expect(button).toHaveCSS('background-color', look.brand);
            await expect(button).toHaveCSS('color', look.onBrand);
          } else {
            await expect(button).toHaveAttribute('aria-pressed', 'false');
            await expect(button).toHaveCSS('background-color', look.surface);
            await expect(button).toHaveCSS('border-top-color', look.border);
          }
          await expect(button).toHaveCSS('height', '40px');
        }

        const scope = size.width >= 768 ? page.locator('[data-slot="member-accounts-table"]') : card(page, 'clbabc.tv1');
        await scope.getByRole('button', { name: 'Thao tác cho clbabc.tv1' }).click();
        const menu = page.getByRole('menu');
        await expect(menu).toBeVisible();
        await expect(menu).toHaveCSS('border-top-left-radius', '20px');
        await expect(menu).toHaveCSS('background-color', look.surface);

        // "Khóa" mở `AlertDialog` như code, focus ban đầu ở nút an toàn.
        await menu.getByRole('menuitem', { name: 'Khóa' }).click();
        await expect(alertDialog(page)).toBeVisible();
        await expect(alertDialog(page).getByRole('button', { name: 'Không khóa' })).toBeFocused();
        await alertDialog(page).getByRole('button', { name: 'Không khóa' }).click();
        await expect(alertDialog(page)).toHaveCount(0);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      });
    }

    test('đang tải: khối tải bo 24 nền sunken', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openMembers(page, { prefix: 'clbabc', accounts: [account(1)] });
      await expect(membersFrame(page)).toBeVisible();
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(
        (url) => url.pathname.endsWith(`/v1${API}`),
        async (route) => {
          if (route.request().method() === 'GET') await held;
          return route.fallback();
        },
      );
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Thành viên', level: 1 })).toBeVisible();
      const skeleton = membersFrame(page).locator('[aria-busy="true"]').filter({ hasText: 'Đang tải' });
      const block = skeleton.locator('div[aria-hidden="true"]');
      await expect(block).toHaveCSS('border-top-left-radius', '24px');
      await expect(block).toHaveCSS('background-color', look.sunken);
      release();
      await expect(page.locator('[data-slot="member-accounts-table"]')).toBeVisible();
    });
  });
}

// Story 12.14-b: nút lọc "Tài khoản Thành viên" cách nhau 8px (vòng focus tràn 6px không chạm nút bên cạnh), thứ tự Tab
// như code. `forced-colors` (Chromium): nút đang chọn nền `Highlight` chữ `HighlightText`; chế độ thường như cũ.
for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1212[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('nút lọc cách nhau 8px, vòng focus 3px cách 3px không chạm nút bên cạnh; Tab theo thứ tự Tất cả → Đã khóa → Tạm khóa đăng nhập', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openMembers(page, { prefix: 'clbabc', accounts: [account(1), account(2, { status: 'disabled' })] });
      const group = page.getByRole('group', { name: 'Lọc theo trạng thái' });
      const buttons = group.getByRole('button');
      await expect(buttons).toHaveText(['Tất cả', 'Đã khóa', 'Tạm khóa đăng nhập']);
      const boxes = await Promise.all((await buttons.all()).map(async (button) => (await button.boundingBox())!));
      for (let i = 1; i < boxes.length; i += 1) {
        expect(Math.round(boxes[i]!.y)).toBe(Math.round(boxes[0]!.y));
        expect(Math.round(boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.width))).toBe(8);
      }

      const alt = browserName === 'webkit' ? 'Alt+' : '';
      await buttons.nth(0).focus();
      await page.keyboard.press(`${alt}Shift+Tab`);
      await page.keyboard.press(`${alt}Tab`);
      for (let i = 0; i < boxes.length; i += 1) {
        if (i > 0) await page.keyboard.press(`${alt}Tab`);
        const button = buttons.nth(i);
        await expect(button).toBeFocused();
        await expect(button).toHaveCSS('outline-width', '3px');
        await expect(button).toHaveCSS('outline-offset', '3px');
      }
    });

    test('forced-colors: nút lọc đang chọn nền Highlight chữ HighlightText; nút khác không; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize({ width: 1280, height: 900 });
      await openMembers(page, { prefix: 'clbabc', accounts: [account(1), account(2, { status: 'disabled' })] });
      const group = page.getByRole('group', { name: 'Lọc theo trạng thái' });
      const on = group.getByRole('button', { name: 'Tất cả' });
      const off = group.getByRole('button', { name: 'Đã khóa' });
      await expect(on).toHaveAttribute('aria-pressed', 'true');
      await expect(on).toHaveCSS('background-color', look.brand);
      const before = [await computed(on, PAINT_PROPS), await computed(off, PAINT_PROPS)];

      await page.emulateMedia({ forcedColors: 'active' });
      const highlight = await systemColor(page, 'Highlight');
      await expect(on).toHaveCSS('background-color', highlight);
      await expect(on).toHaveCSS('color', await systemColor(page, 'HighlightText'));
      await expect(off).not.toHaveCSS('background-color', highlight);

      await page.emulateMedia({ forcedColors: 'none' });
      expect([await computed(on, PAINT_PROPS), await computed(off, PAINT_PROPS)]).toEqual(before);
    });
  });
}
