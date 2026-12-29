import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Reply } from './identity-mock';
import { filterParamsOf, memberships, mockOrganizerApi, orderPageOf, organization, ORG_ID } from './organizer-mock';

/*
 * Mục "Đơn hàng" cấp BTC `/btc/:id/don-hang` với API giả (`GET /orgs/:id/orders?status=&eventId=&q=&page=&limit=`): bảng
 * (từ md) / thẻ (dưới md), chip trạng thái kèm số Đơn, ô chọn Sự kiện và ô tìm ghi bộ lọc lên URL
 * (`?trangThai=…&suKien=…&tim=…`) và vào query của api, "Bỏ lọc", phân trang theo số trang (`?trang=…&moiTrang=…`),
 * `Sheet` chi tiết đọc route chi tiết của đúng Sự kiện của Đơn, empty-state, lỗi tải. API giả lọc như api thật (chip,
 * Sự kiện, mã Đơn/email/SĐT khớp đầy đủ, trang). Giờ theo giờ Việt Nam: trình duyệt chạy múi giờ New York.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cầu lông Ba Đình';
const base = `/btc/${ORG_ID}`;
const ordersPage = `${base}/don-hang`;
const ordersApi = `/orgs/${ORG_ID}/orders`;
const DESKTOP = { width: 1280, height: 900 };
/** "Bây giờ" của các ca cần nhãn giờ cố định: 12/11/2026 10:04 giờ Việt Nam. */
const NOW = new Date('2026-11-12T10:04:00+07:00');

const EVENT_A = '019a3b2c-0901-7abc-8def-0123456789ab';
const EVENT_B = '019a3b2c-0902-7abc-8def-0123456789ab';
const EVENT_A_NAME = 'Giải cầu lông Ba Đình 2026';
const EVENT_B_NAME = 'Giao lưu cầu lông mùa đông';

const eventSummary = (id: string, name: string) => ({
  id,
  slug: `su-kien-${id.slice(4, 8)}`,
  name,
  status: 'published',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
});

type Row = {
  code: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  items: { ticketTypeName: string; quantity: number }[];
  totalAmount: number;
  paidAmount: number | null;
  status: string;
  createdAt: string;
  paidAt: string | null;
  review: { type: string; receivedAmount: number | null } | null;
  eventId: string;
  eventName: string;
};

const row = (patch: Partial<Row> & Pick<Row, 'code' | 'buyerName'>): Row => ({
  buyerEmail: 'nguoi-mua@vidu.vn',
  buyerPhone: '+84900000001',
  items: [{ ticketTypeName: 'VIP', quantity: 1 }],
  totalAmount: 300_000,
  paidAmount: null,
  status: 'pending',
  createdAt: '2026-11-12T07:00:00+07:00',
  paidAt: null,
  review: null,
  eventId: EVENT_A,
  eventName: EVENT_A_NAME,
  ...patch,
});

/** Đơn của hai Sự kiện, mọi trạng thái, mới nhất trước (như api trả). */
const ORDERS: Row[] = [
  row({
    code: 'TK8F3Q2AXM',
    buyerName: 'Nguyễn Văn Minh',
    buyerEmail: 'minh.nguyen@vidu.vn',
    buyerPhone: '+84912345678',
    items: [
      { ticketTypeName: 'VIP', quantity: 2 },
      { ticketTypeName: 'Thường', quantity: 1 },
    ],
    totalAmount: 700_000,
    paidAmount: 700_000,
    status: 'paid',
    createdAt: '2026-11-12T08:12:00+07:00',
    paidAt: '2026-11-12T08:13:00+07:00',
  }),
  row({
    code: 'TK5R8W1CAB',
    buyerName: 'Phạm Thu Hà',
    buyerEmail: 'ha.pham@vidu.vn',
    createdAt: '2026-11-12T07:58:00+07:00',
    eventId: EVENT_B,
    eventName: EVENT_B_NAME,
  }),
  row({
    code: 'TK7M2P9XAB',
    buyerName: 'Đỗ Thị Lan',
    buyerEmail: 'lan.do@vidu.vn',
    buyerPhone: '+84987654321',
    items: [{ ticketTypeName: 'Thường', quantity: 2 }],
    totalAmount: 200_000,
    paidAmount: 200_000,
    status: 'paid',
    createdAt: '2026-11-12T07:40:00+07:00',
    paidAt: '2026-11-12T07:41:00+07:00',
    eventId: EVENT_B,
    eventName: EVENT_B_NAME,
  }),
  row({
    code: 'TK9B2X7EAB',
    buyerName: 'Trần Quốc Bảo',
    paidAmount: 300_000,
    status: 'paid',
    createdAt: '2026-11-12T07:31:00+07:00',
    paidAt: '2026-11-12T07:32:00+07:00',
    review: { type: 'duplicate_payment', receivedAmount: 300_000 },
  }),
  row({ code: 'TK1Q4Z8HAB', buyerName: 'Võ Minh Thư', status: 'cancelled', createdAt: '2026-11-11T22:10:00+07:00' }),
];

/** Chi tiết của một Đơn (route chi tiết của Sự kiện): bỏ hai trường chỉ có ở danh sách cấp BTC. */
const detailOf = ({ eventId: _eventId, eventName: _eventName, ...order }: Row) => ({
  ...order,
  // Đơn tạo trước khi Checkout hỏi giới tính và tuổi.
  buyerGender: null,
  buyerAge: null,
  paidSource: order.status === 'paid' ? 'ipn' : null,
  cancelReason: null,
  answers: [],
  tickets:
    order.status === 'paid'
      ? [
          {
            seq: 1,
            orderTicketCount: 1,
            ticketTypeName: order.items[0]!.ticketTypeName,
            holderName: order.buyerName,
            status: 'valid',
            cancelReason: null,
            checkedInAt: null,
          },
        ]
      : [],
  history: [{ kind: 'created', at: order.createdAt }],
});

/** Như `parseOrderSearch` của api, đủ cho dữ liệu giả: mã Đơn viết hoa, email chữ thường, SĐT E.164. */
function matches(r: Row, q: string): boolean {
  const s = q.trim();
  const digits = s.replace(/[\s.()-]+/g, '');
  const phone = digits.startsWith('0') ? `+84${digits.slice(1)}` : digits;
  return r.code === s.toUpperCase() || r.buyerEmail === s.toLowerCase() || r.buyerPhone === phone;
}

type State = {
  orders: Row[];
  /** Query của từng lần tải danh sách, theo thứ tự. */
  listQueries: URLSearchParams[];
  /** Số lần tải danh sách kế tiếp trả `failReply`. */
  fail: number;
  failReply: Reply;
};

async function openApi(
  page: Page,
  initial: Partial<State> = {},
): Promise<{ state: State; calls: Call[] }> {
  const state: State = {
    orders: ORDERS,
    listQueries: [],
    fail: 0,
    failReply: apiError(500, 'INTERNAL_ERROR'),
    ...initial,
  };
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization({ name: ORG_NAME }),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events`]: () => ({
      status: 200,
      body: [eventSummary(EVENT_A, EVENT_A_NAME), eventSummary(EVENT_B, EVENT_B_NAME)],
    }),
    [`GET ${ordersApi}`]: (request) => {
      const params = new URL(request.url()).searchParams;
      state.listQueries.push(params);
      if (state.fail > 0) {
        state.fail -= 1;
        return state.failReply;
      }
      const eventId = params.get('eventId');
      const q = params.get('q');
      const scoped = state.orders.filter((r) => (!eventId || r.eventId === eventId) && (!q || matches(r, q)));
      return { status: 200, body: orderPageOf(params, scoped) };
    },
    // Chi tiết chỉ có ở route của đúng Sự kiện của Đơn; Sự kiện khác → mặc định 404 `ORDER_NOT_FOUND`.
    ...Object.fromEntries(
      ORDERS.map((o) => [
        `GET /orgs/${ORG_ID}/events/${o.eventId}/orders/${o.code}`,
        () => ({ status: 200, body: detailOf(o) }),
      ]),
    ),
  });
  return { state, calls };
}

/** Bộ lọc của lần tải danh sách gần nhất (bỏ `page`/`limit`); `lastPaging` là `page`/`limit` của lần đó. */
const lastQuery = (state: State) => filterParamsOf(state.listQueries.at(-1)!);
const lastPaging = (state: State) => {
  const params = state.listQueries.at(-1)!;
  return { page: params.get('page'), limit: params.get('limit') };
};
const search = (page: Page) => new URL(page.url()).searchParams;
const table = (page: Page) => page.locator('[data-slot="organization-orders-table"]');
const rows = (page: Page) => page.locator('[data-slot="organization-order-row"]');
const list = (page: Page) => page.locator('[data-slot="organization-orders-list"]');
const cards = (page: Page) => page.locator('[data-slot="organization-order-card"]');
const chips = (page: Page) => page.getByRole('group', { name: 'Lọc theo trạng thái' });
/** Chip theo nhãn; tên đọc được kèm số Đơn ("Đã thanh toán 3"). */
const chip = (page: Page, name: string) => chips(page).getByRole('button', { name: new RegExp(`^${name}(?: [\\d.]+)?$`) });
const chipCounts = (page: Page) => page.locator('[data-slot="order-filter-chip-count"]');
const eventSelect = (page: Page) => page.locator('[data-slot="order-event-filter"] select');
const searchBox = (page: Page) => page.getByLabel('Tìm Đơn');
const searchError = (page: Page) => page.locator('[data-slot="order-search"] [role="alert"]');
const pager = (page: Page) => page.locator('[data-slot="organization-orders-pager"]');
const pageButtons = (page: Page) => pager(page).getByRole('button', { name: /^Trang \d+$/ });
const codes = (page: Page) =>
  page.locator('[data-slot="organization-order-open"]').evaluateAll((els) => els.map((el) => el.getAttribute('data-order-code')));
const detailCalls = (calls: Call[]) => calls.filter((c) => /\/events\/[^/]+\/orders\/[^/]+$/.test(c.path)).map((c) => c.path);
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('bảng và thẻ', () => {
  test('từ md: bảng Mã Đơn · Người mua · Sự kiện · Vé · Số tiền · Trạng thái · Thời gian; chip kèm số Đơn, "Tất cả" bật; không thẻ; một trang', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: NOW });
    const { state } = await openApi(page);
    await page.goto(ordersPage);

    await expect(page.getByRole('heading', { level: 1, name: 'Đơn hàng', exact: true })).toBeVisible();
    await expect(page.locator('[data-slot="dashboard-sidebar"]').getByRole('link', { name: 'Đơn hàng' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(table(page)).toBeVisible();
    await expect(list(page)).toBeHidden();
    await expect(table(page).getByRole('columnheader')).toHaveText([
      'Mã Đơn',
      'Người mua',
      'Sự kiện · Vé',
      'Số tiền',
      'Trạng thái',
      'Thời gian',
    ]);
    await expect(rows(page)).toHaveCount(5);
    expect(await codes(page)).toEqual(ORDERS.map((o) => o.code));

    const first = rows(page).nth(0).getByRole('cell');
    await expect(first.nth(0)).toHaveText('TK8F3Q2AXM');
    await expect(first.nth(0).getByRole('button')).toHaveClass(/font-mono/);
    await expect(first.nth(1)).toHaveText('Nguyễn Văn Minhminh.nguyen@vidu.vn0912 345 678');
    await expect(first.nth(2)).toHaveText(`${EVENT_A_NAME}2 × VIP, 1 × Thường`);
    await expect(first.nth(3)).toHaveText('700.000đ');
    await expect(first.nth(3)).toHaveClass(/text-right/);
    await expect(first.nth(4).locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(first.nth(5)).toHaveText('Tạo 08:12Thanh toán 08:13');
    // Đơn của Sự kiện khác nằm chung danh sách, nêu tên Sự kiện của nó.
    await expect(rows(page).nth(1).getByRole('cell').nth(2)).toHaveText(`${EVENT_B_NAME}1 × VIP`);
    await expect(rows(page).nth(1).locator('[data-slot="status-badge"]')).toHaveText('Chờ thanh toán');
    // Đơn đã thanh toán còn mục trả trùng: badge "Đã thanh toán" kèm dòng loại.
    await expect(rows(page).nth(3).getByRole('cell').nth(4)).toHaveText('Đã thanh toánThanh toán trùng');
    await expect(rows(page).nth(4).locator('[data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(rows(page).nth(4).getByRole('cell').nth(5)).toHaveText('Tạo 11/11 · 22:10');

    // Cùng bộ chip với tab Đơn của Sự kiện; số Đơn của từng chip (Đơn còn mục trả trùng tính vào "Cần xử lý").
    await expect(page.locator('[data-slot="order-filter-chip-label"]')).toHaveText([
      'Tất cả',
      'Đã thanh toán',
      'Chờ thanh toán',
      'Cần xử lý',
      'Hết hạn',
      'Đã hủy',
      'Đã hoàn tay',
    ]);
    await expect(chipCounts(page)).toHaveText(['5', '3', '1', '1', '0', '1', '0']);
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(chips(page).getByRole('button', { name: 'Đã thanh toán 3', exact: true })).toBeVisible();
    await expect(eventSelect(page).locator('option')).toHaveText(['Tất cả Sự kiện', EVENT_A_NAME, EVENT_B_NAME]);
    await expect(eventSelect(page)).toHaveValue('');
    expect(lastQuery(state).toString()).toBe('');
    expect(lastPaging(state)).toEqual({ page: '1', limit: '20' });
    // Không lọc: không có "Bỏ lọc".
    await expect(page.getByRole('button', { name: 'Bỏ lọc' })).toHaveCount(0);
    // Một trang: chân phân trang vẫn hiện tổng, nút trước/sau tắt.
    await expect(pager(page).locator('[data-slot="pagination-range"]')).toHaveText('Hiển thị 1–5 trong 5 Đơn');
    await expect(pageButtons(page)).toHaveText(['1']);
    await expect(pager(page).getByRole('button', { name: 'Trang 1' })).toHaveAttribute('aria-current', 'page');
    await expect(pager(page).getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    await expect(pager(page).getByRole('button', { name: 'Trang sau' })).toBeDisabled();
  });

  test('dưới md: thẻ (Người mua, Sự kiện, mã Đơn · Vé, email, SĐT · giờ, tiền, trạng thái), không bảng', async ({ page }) => {
    await page.clock.install({ time: NOW });
    await openApi(page);
    await page.goto(ordersPage);

    await expect(list(page)).toBeVisible();
    await expect(table(page)).toBeHidden();
    await expect(cards(page)).toHaveCount(5);
    const card = cards(page).nth(0);
    await expect(card).toHaveAttribute('data-order-code', 'TK8F3Q2AXM');
    await expect(card).toContainText('Nguyễn Văn Minh');
    await expect(card).toContainText(EVENT_A_NAME);
    await expect(card).toContainText('TK8F3Q2AXM · 2 × VIP, 1 × Thường');
    await expect(card).toContainText('minh.nguyen@vidu.vn');
    await expect(card).toContainText('0912 345 678 · Tạo 08:12 · Thanh toán 08:13');
    await expect(card).toContainText('700.000đ');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(cards(page).nth(1)).toContainText(EVENT_B_NAME);
    await expect(cards(page).nth(3)).toContainText('Thanh toán trùng');
  });
});

test.describe('bộ lọc trên URL và trong query của api', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP);
  });

  test('chip trạng thái: ?trangThai=<slug> và status=<mã>; "Tất cả" bỏ tham số; không tải lại trang', async ({ page }) => {
    const { state } = await openApi(page);
    await page.goto(ordersPage);
    await expect(rows(page)).toHaveCount(5);
    await page.evaluate(() => {
      (window as unknown as { __mark?: boolean }).__mark = true;
    });

    await chip(page, 'Đã thanh toán').click();
    await expect(chip(page, 'Đã thanh toán')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'false');
    await expect(rows(page)).toHaveCount(3);
    expect(await codes(page)).toEqual(['TK8F3Q2AXM', 'TK7M2P9XAB', 'TK9B2X7EAB']);
    expect(search(page).toString()).toBe('trangThai=da-thanh-toan');
    expect(lastQuery(state).toString()).toBe('status=paid');

    for (const [name, slug, status, expected] of [
      ['Chờ thanh toán', 'cho-thanh-toan', 'pending', ['TK5R8W1CAB']],
      ['Cần xử lý', 'can-xu-ly', 'needs_action', ['TK9B2X7EAB']],
      ['Hết hạn', 'het-han', 'expired', []],
      ['Đã hủy', 'da-huy', 'cancelled', ['TK1Q4Z8HAB']],
    ] as const) {
      await chip(page, name).click();
      await expect(chip(page, name)).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => codes(page)).toEqual(expected);
      expect(search(page).toString()).toBe(`trangThai=${slug}`);
      expect(lastQuery(state).toString()).toBe(`status=${status}`);
    }

    await chip(page, 'Tất cả').click();
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(5);
    expect(page.url().endsWith(ordersPage)).toBe(true);
    // Danh sách không lọc vừa tải còn trong cache: không có lời gọi nào mang bộ lọc cũ sang.
    expect(state.listQueries.filter((q) => filterParamsOf(q).toString() === '').length).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
  });

  test('ô chọn Sự kiện: ?suKien=<id> và eventId=<id>; kết hợp với chip lấy giao; F5 vẫn giữ bộ lọc', async ({ page }) => {
    const { state } = await openApi(page);
    await page.goto(ordersPage);
    await expect(rows(page)).toHaveCount(5);

    await eventSelect(page).selectOption({ label: EVENT_B_NAME });
    await expect(rows(page)).toHaveCount(2);
    expect(await codes(page)).toEqual(['TK5R8W1CAB', 'TK7M2P9XAB']);
    expect(search(page).toString()).toBe(`suKien=${EVENT_B}`);
    expect(lastQuery(state).toString()).toBe(`eventId=${EVENT_B}`);

    // Số của chip theo Sự kiện đang chọn.
    await expect(chipCounts(page)).toHaveText(['2', '1', '1', '0', '0', '0', '0']);

    await chip(page, 'Đã thanh toán').click();
    await expect(rows(page)).toHaveCount(1);
    expect(await codes(page)).toEqual(['TK7M2P9XAB']);
    expect(search(page).toString()).toBe(`trangThai=da-thanh-toan&suKien=${EVENT_B}`);
    expect(Object.fromEntries(lastQuery(state))).toEqual({ status: 'paid', eventId: EVENT_B });

    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await expect(chip(page, 'Đã thanh toán')).toHaveAttribute('aria-pressed', 'true');
    await expect(eventSelect(page)).toHaveValue(EVENT_B);
    expect(Object.fromEntries(lastQuery(state))).toEqual({ status: 'paid', eventId: EVENT_B });

    await eventSelect(page).selectOption({ label: 'Tất cả Sự kiện' });
    await expect(rows(page)).toHaveCount(3);
    expect(search(page).toString()).toBe('trangThai=da-thanh-toan');
    expect(lastQuery(state).toString()).toBe('status=paid');
  });

  test('ô tìm: email, SĐT, mã Đơn → ?tim=<chữ> và q=<chữ>; chữ không nhận ra báo dưới ô, không gọi api; xóa ô bỏ tìm', async ({
    page,
  }) => {
    const { state } = await openApi(page);
    await page.goto(ordersPage);
    await expect(rows(page)).toHaveCount(5);

    await searchBox(page).fill('minh.nguyen@vidu.vn');
    await searchBox(page).press('Enter');
    await expect(rows(page)).toHaveCount(1);
    expect(await codes(page)).toEqual(['TK8F3Q2AXM']);
    expect(search(page).get('tim')).toBe('minh.nguyen@vidu.vn');
    expect(lastQuery(state).get('q')).toBe('minh.nguyen@vidu.vn');

    await searchBox(page).fill('0987 654 321');
    await page.getByRole('search').getByRole('button', { name: 'Tìm', exact: true }).click();
    await expect.poll(() => codes(page)).toEqual(['TK7M2P9XAB']);
    expect(search(page).get('tim')).toBe('0987 654 321');
    expect(lastQuery(state).get('q')).toBe('0987 654 321');

    await searchBox(page).fill('tk9b2x7eab');
    await searchBox(page).press('Enter');
    await expect.poll(() => codes(page)).toEqual(['TK9B2X7EAB']);
    expect(lastQuery(state).get('q')).toBe('tk9b2x7eab');

    // Chữ không nhận ra: báo dưới ô, URL và danh sách giữ nguyên, không gọi api.
    const before = state.listQueries.length;
    await searchBox(page).fill('minh');
    await searchBox(page).press('Enter');
    await expect(searchError(page)).toHaveText('Nhập mã Đơn, email hoặc SĐT đầy đủ');
    expect(search(page).get('tim')).toBe('tk9b2x7eab');
    expect(await codes(page)).toEqual(['TK9B2X7EAB']);
    expect(state.listQueries.length).toBe(before);

    await page.getByRole('button', { name: 'Xóa ô tìm' }).click();
    await expect(rows(page)).toHaveCount(5);
    await expect(searchBox(page)).toHaveValue('');
    await expect(searchBox(page)).toBeFocused();
    expect(page.url().endsWith(ordersPage)).toBe(true);
    expect(await codes(page)).toEqual(ORDERS.map((o) => o.code));
  });

  test('mở thẳng URL có đủ ba bộ lọc: chip, Sự kiện và ô tìm theo URL; giá trị lạ trên URL bị bỏ qua', async ({ page }) => {
    const { state } = await openApi(page);
    await page.goto(`${ordersPage}?trangThai=da-thanh-toan&suKien=${EVENT_B}&tim=${encodeURIComponent('lan.do@vidu.vn')}`);
    await expect(rows(page)).toHaveCount(1);
    await expect(chip(page, 'Đã thanh toán')).toHaveAttribute('aria-pressed', 'true');
    await expect(eventSelect(page)).toHaveValue(EVENT_B);
    await expect(searchBox(page)).toHaveValue('lan.do@vidu.vn');
    expect(Object.fromEntries(lastQuery(state))).toEqual({ status: 'paid', eventId: EVENT_B, q: 'lan.do@vidu.vn' });

    await page.goto(`${ordersPage}?trangThai=khong-co&suKien=khong-phai-uuid&tim=abc`);
    await expect(rows(page)).toHaveCount(5);
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(eventSelect(page)).toHaveValue('');
    await expect(searchBox(page)).toHaveValue('');
    expect(lastQuery(state).toString()).toBe('');
  });

  test('"Bỏ lọc" ở hàng công cụ (chỉ khi đang lọc) xóa cả chip, Sự kiện và ô tìm, về trang đầu', async ({ page }) => {
    const { state } = await openApi(page);
    await page.setViewportSize(DESKTOP);
    await page.goto(`${ordersPage}?trangThai=da-thanh-toan&suKien=${EVENT_B}&tim=${encodeURIComponent('lan.do@vidu.vn')}`);
    await expect(rows(page)).toHaveCount(1);
    const clear = page.locator('[data-slot="orders-clear-filters"]');
    await expect(clear).toHaveText('Bỏ lọc');
    await clear.click();
    await expect(rows(page)).toHaveCount(5);
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(eventSelect(page)).toHaveValue('');
    await expect(searchBox(page)).toHaveValue('');
    expect(page.url().endsWith(ordersPage)).toBe(true);
    expect(lastQuery(state).toString()).toBe('');
    await expect(clear).toHaveCount(0);
  });

  test('không Đơn nào khớp: "Không có Đơn nào khớp bộ lọc." + "Bỏ lọc" xóa cả chip, Sự kiện và ô tìm', async ({ page }) => {
    const { state } = await openApi(page);
    await page.goto(`${ordersPage}?trangThai=cho-thanh-toan&suKien=${EVENT_A}&tim=${encodeURIComponent('ha.pham@vidu.vn')}`);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Không có Đơn nào khớp bộ lọc.');
    await expect(empty).not.toContainText('Chưa có Đơn nào.');
    await expect(rows(page)).toHaveCount(0);
    await expect(pager(page)).toHaveCount(0);
    expect(Object.fromEntries(lastQuery(state))).toEqual({ status: 'pending', eventId: EVENT_A, q: 'ha.pham@vidu.vn' });

    await empty.getByRole('button', { name: 'Bỏ lọc' }).click();
    await expect(rows(page)).toHaveCount(5);
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(eventSelect(page)).toHaveValue('');
    await expect(searchBox(page)).toHaveValue('');
    expect(page.url().endsWith(ordersPage)).toBe(true);
    expect(lastQuery(state).toString()).toBe('');
  });
});

/** 45 Đơn của Sự kiện A, mới nhất trước: Đơn thứ 1, 4, 7… đã thanh toán (15 Đơn), còn lại chờ thanh toán. */
const MANY: Row[] = Array.from({ length: 45 }, (_, i) =>
  row({
    code: `TK${String(i + 1).padStart(8, '0')}`,
    buyerName: `Người mua ${i + 1}`,
    status: i % 3 === 0 ? 'paid' : 'pending',
    createdAt: new Date(Date.parse('2026-11-12T08:00:00+07:00') - i * 60_000).toISOString(),
  }),
);
const manyCode = (n: number) => `TK${String(n).padStart(8, '0')}`;

test.describe('phân trang theo số trang', () => {
  test('"Hiển thị 1–20 trong 45 Đơn", nút số trang; trang và "Mỗi trang" lên URL (F5 giữ); đổi bộ lọc về trang đầu, giữ cỡ trang', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    const { state } = await openApi(page, { orders: MANY });
    await page.goto(ordersPage);
    await expect(rows(page)).toHaveCount(20);
    const range = pager(page).locator('[data-slot="pagination-range"]');
    await expect(range).toHaveText('Hiển thị 1–20 trong 45 Đơn');
    await expect(pageButtons(page)).toHaveText(['1', '2', '3']);
    await expect(pager(page).getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    expect(lastPaging(state)).toEqual({ page: '1', limit: '20' });

    await pager(page).getByRole('button', { name: 'Trang 2' }).click();
    await expect.poll(() => codes(page).then((c) => c[0])).toBe(manyCode(21));
    await expect(range).toHaveText('Hiển thị 21–40 trong 45 Đơn');
    await expect(pager(page).getByRole('button', { name: 'Trang 2' })).toHaveAttribute('aria-current', 'page');
    expect(search(page).toString()).toBe('trang=2');
    expect(lastPaging(state)).toEqual({ page: '2', limit: '20' });
    // Sang trang: focus về vùng danh sách.
    await expect(page.locator('[data-slot="organization-orders"]')).toBeFocused();

    await pager(page).getByRole('button', { name: 'Trang sau' }).click();
    await expect(rows(page)).toHaveCount(5);
    await expect(range).toHaveText('Hiển thị 41–45 trong 45 Đơn');
    await expect(pager(page).getByRole('button', { name: 'Trang sau' })).toBeDisabled();
    expect(search(page).toString()).toBe('trang=3');

    await page.reload();
    await expect(rows(page)).toHaveCount(5);
    await expect(pager(page).getByRole('button', { name: 'Trang 3' })).toHaveAttribute('aria-current', 'page');

    await pager(page).getByRole('button', { name: 'Trang trước' }).click();
    await expect(rows(page)).toHaveCount(20);
    expect(search(page).toString()).toBe('trang=2');

    // "Mỗi trang": về trang đầu với cỡ mới.
    await pager(page).getByLabel('Mỗi trang').selectOption('10');
    await expect(rows(page)).toHaveCount(10);
    await expect(range).toHaveText('Hiển thị 1–10 trong 45 Đơn');
    await expect(pageButtons(page)).toHaveText(['1', '2', '3', '4', '5']);
    expect(search(page).toString()).toBe('moiTrang=10');
    expect(lastPaging(state)).toEqual({ page: '1', limit: '10' });

    await pager(page).getByRole('button', { name: 'Trang 5' }).click();
    await expect(rows(page)).toHaveCount(5);
    expect(search(page).toString()).toBe('trang=5&moiTrang=10');

    // Đổi bộ lọc: về trang đầu, giữ cỡ trang; tổng theo chip.
    await chip(page, 'Đã thanh toán').click();
    await expect(range).toHaveText('Hiển thị 1–10 trong 15 Đơn');
    expect(search(page).toString()).toBe('trangThai=da-thanh-toan&moiTrang=10');
    expect(Object.fromEntries(state.listQueries.at(-1)!)).toEqual({ status: 'paid', page: '1', limit: '10' });
  });

  test('nhiều trang: dãy nút có "…"; trang trên URL quá trang cuối → về trang cuối', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    const more = Array.from({ length: 95 }, (_, i) => ({ ...MANY[i % MANY.length]!, code: manyCode(i + 1) }));
    await openApi(page, { orders: more });
    await page.goto(`${ordersPage}?moiTrang=10&trang=5`);
    await expect(rows(page)).toHaveCount(10);
    await expect(pager(page).locator('li')).toHaveText(['', '1', '…', '4', '5', '6', '…', '10', 'Trang 5/10', '']);
    await pager(page).getByRole('button', { name: 'Trang 10' }).click();
    await expect(rows(page)).toHaveCount(5);
    await expect(pager(page).locator('li')).toHaveText(['', '1', '…', '6', '7', '8', '9', '10', 'Trang 10/10', '']);
  });

  test('trang trên URL quá trang cuối → về trang cuối', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openApi(page, { orders: MANY });
    await page.goto(`${ordersPage}?trang=9`);
    await expect.poll(() => search(page).toString()).toBe('trang=3');
    await expect(rows(page)).toHaveCount(5);
    await expect(pager(page).locator('[data-slot="pagination-range"]')).toHaveText('Hiển thị 41–45 trong 45 Đơn');
  });

  test('dưới md: "Trang 2/3" thay dãy số, nút trước/sau đủ dùng; không cuộn ngang ở 320px', async ({ page }) => {
    await openApi(page, { orders: MANY });
    await page.goto(`${ordersPage}?trang=2`);
    await expect(cards(page)).toHaveCount(20);
    // Nút số trang ẩn dưới `sm` (không có trong cây truy cập); chỉ còn trước/sau.
    await expect(pageButtons(page)).toHaveCount(0);
    await expect(pager(page)).toContainText('Trang 2/3');
    await pager(page).getByRole('button', { name: 'Trang sau' }).click();
    await expect(cards(page)).toHaveCount(5);
    await expect(pager(page)).toContainText('Trang 3/3');
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('Sheet chi tiết', () => {
  test('từ md: bấm mã Đơn → gọi route chi tiết của đúng Sự kiện của Đơn đó; Esc đóng, focus về nút', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    const { calls } = await openApi(page);
    await page.goto(ordersPage);

    // Đơn của Sự kiện B.
    const openB = rows(page).nth(2).getByRole('button', { name: 'TK7M2P9XAB' });
    await openB.click();
    const dialogB = page.getByRole('dialog', { name: 'Đơn TK7M2P9XAB' });
    await expect(dialogB).toBeVisible();
    const buyer = dialogB.locator('[data-slot="order-buyer"]');
    await expect(buyer).toContainText('TênĐỗ Thị Lan');
    await expect(buyer).toContainText('Emaillan.do@vidu.vn');
    await expect(buyer).toContainText('SĐT0987 654 321');
    await expect(dialogB.locator('[data-slot="order-ticket-line"]')).toHaveText(['Vé 1/1 · Thường · Đỗ Thị Lan']);
    await expect(dialogB.locator('[data-slot="order-amount-total"]')).toHaveText('200.000đ');
    expect(detailCalls(calls)).toEqual([`/orgs/${ORG_ID}/events/${EVENT_B}/orders/TK7M2P9XAB`]);
    await page.keyboard.press('Escape');
    await expect(dialogB).toBeHidden();
    await expect(openB).toBeFocused();

    // Đơn của Sự kiện A.
    await rows(page).nth(0).getByRole('button', { name: 'TK8F3Q2AXM' }).click();
    const dialogA = page.getByRole('dialog', { name: 'Đơn TK8F3Q2AXM' });
    await expect(dialogA.locator('[data-slot="order-buyer"]')).toContainText('TênNguyễn Văn Minh');
    expect(detailCalls(calls)).toEqual([
      `/orgs/${ORG_ID}/events/${EVENT_B}/orders/TK7M2P9XAB`,
      `/orgs/${ORG_ID}/events/${EVENT_A}/orders/TK8F3Q2AXM`,
    ]);
  });

  test('dưới md: chạm thẻ mở Sheet của Đơn đó (route của Sự kiện của Đơn)', async ({ page }) => {
    const { calls } = await openApi(page);
    await page.goto(ordersPage);
    await cards(page).nth(1).tap();
    const dialog = page.getByRole('dialog', { name: 'Đơn TK5R8W1CAB' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-slot="order-buyer"]')).toContainText('TênPhạm Thu Hà');
    await expect(dialog.locator('[data-slot="order-buyer"] [data-slot="status-badge"]')).toHaveText('Chờ thanh toán');
    expect(detailCalls(calls)).toEqual([`/orgs/${ORG_ID}/events/${EVENT_B}/orders/TK5R8W1CAB`]);
  });
});

test.describe('empty-state và lỗi', () => {
  test('BTC chưa có Đơn nào: "Chưa có Đơn nào." + "Xem Sự kiện", không có "Bỏ lọc"; bộ lọc vẫn hiện', async ({ page }) => {
    await openApi(page, { orders: [] });
    await page.goto(ordersPage);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Chưa có Đơn nào.');
    await expect(empty).toContainText('Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây.');
    await expect(empty.getByRole('link', { name: 'Xem Sự kiện' })).toHaveAttribute('href', base);
    await expect(page.getByRole('button', { name: 'Bỏ lọc' })).toHaveCount(0);
    await expect(chips(page)).toBeVisible();
    await expect(pager(page)).toHaveCount(0);
  });

  test('lỗi tải (500): banner "Chưa tải được danh sách Đơn" + "Thử lại" → tải lại được', async ({ page }) => {
    // 5xx được thử lại 2 lần trước khi báo lỗi.
    const { state } = await openApi(page, { fail: 3 });
    await page.goto(ordersPage);
    await expect(page.locator('[data-slot="organization-orders-skeleton"]')).toBeVisible();
    const banner = page.locator('[data-slot="organization-orders-page"] [data-slot="status-banner"]');
    await expect(banner).toContainText('Chưa tải được danh sách Đơn', { timeout: 10_000 });
    await expect(chips(page)).toBeVisible();
    expect(state.listQueries).toHaveLength(3);

    await banner.getByRole('button', { name: 'Thử lại' }).click();
    await expect(cards(page)).toHaveCount(5);
    await expect(banner).toHaveCount(0);
    expect(state.listQueries).toHaveLength(4);
  });

  test('320px không cuộn ngang: danh sách thẻ, bộ lọc, Sheet chi tiết và empty-state', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openApi(page, {
      orders: [
        row({
          code: 'TK8F3Q2AXM',
          buyerName: 'Một tên Người mua rất dài để thử xuống dòng trên màn hình hẹp',
          buyerEmail: 'mot.dia.chi.email.rat.dai.de.thu.xuong.dong@ten-mien-rat-dai-cua-toi.vn',
          eventName: 'Một tên Sự kiện rất dài để thử xuống dòng trên màn hình hẹp của điện thoại',
          totalAmount: 123_456_000,
        }),
        ...ORDERS.slice(1),
      ],
    });
    await page.goto(ordersPage);
    await expect(cards(page)).toHaveCount(5);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    await cards(page).nth(0).tap();
    await expect(page.getByRole('dialog', { name: 'Đơn TK8F3Q2AXM' })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');

    await chip(page, 'Đã hoàn tay').click();
    await expect(page.getByText('Không có Đơn nào khớp bộ lọc.')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

// Story 12.2: bỏ vòng 2px tự đặt ở ô chọn Sự kiện; quy tắc `:focus-visible` chung vẽ vòng 3px cách 3px màu `focus`.
test('Story 12.2: focus bằng bàn phím vào ô chọn Sự kiện → vòng focus chung 3px, cách 3px, #4A6600', async ({
  page,
  browserName,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openApi(page);
  await page.goto(ordersPage);
  const select = eventSelect(page);
  await expect(select).toBeVisible();
  // Lùi một bước rồi Tab lại để focus là `:focus-visible`. WebKit chỉ Tab qua nút và link khi giữ Option.
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  await select.focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  await expect(select).toBeFocused();
  await expect(select).toHaveCSS('outline-style', 'solid');
  await expect(select).toHaveCSS('outline-width', '3px');
  await expect(select).toHaveCSS('outline-offset', '3px');
  await expect(select).toHaveCSS('outline-color', 'rgb(74, 102, 0)');
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.10: mục "Đơn hàng" theo "Mực & Chanh" (DESIGN.md › data-table, filter-chip, pagination, page-size-select,
// button-secondary, button-ghost, input, page-heading). Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors`.
// ---------------------------------------------------------------------------------------------------------------

const LOOK = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    hover: 'rgb(234, 234, 226)',
    inputBorder: 'rgb(137, 140, 125)',
    warning: 'rgb(145, 90, 0)',
    ring: 'rgb(74, 102, 0)',
    selected: 'rgb(17, 18, 9)',
    selectedText: 'rgb(243, 245, 234)',
    countSelected: 'rgb(43, 46, 34)',
    chipHover: 'rgb(220, 221, 210)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    hover: 'rgb(43, 46, 34)',
    inputBorder: 'rgb(106, 110, 96)',
    warning: 'rgb(245, 196, 81)',
    ring: 'rgb(210, 255, 63)',
    selected: 'rgb(210, 255, 63)',
    selectedText: 'rgb(17, 18, 9)',
    countSelected: 'rgb(17, 18, 9)',
    chipHover: 'rgb(43, 46, 34)',
  },
} as const;
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 640 };

const box = async (locator: Locator) => (await locator.boundingBox())!;
const isPill = (locator: Locator) =>
  locator.evaluate(
    (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2,
  );
const hairline = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const numeric = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).fontVariantNumeric);
const ordersCard = (page: Page) => page.getByRole('region', { name: 'Đơn của BTC' });
const allChips = (page: Page) => page.locator('[data-slot="order-filter-chip"]');
const chipRow = (page: Page) => page.locator('[data-slot="order-filter-chips"]');

async function expectRing(target: Locator, ring: string) {
  await expect(target).toHaveCSS('outline-style', 'solid');
  await expect(target).toHaveCSS('outline-width', '3px');
  await expect(target).toHaveCSS('outline-offset', '3px');
  await expect(target).toHaveCSS('outline-color', ring);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK[scheme];

  test.describe(`Story 12.10 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('1280: page-heading breadcrumb tên BTC › Đơn hàng, không nút; card surface bo 24 hairline; bảng: tiêu đề caption-strong muted không nền, hàng viền border, ô body-sm, Mã code-sm mono, số tiền phải tabular; dòng phụ Cần xử lý caption warning dưới badge', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await page.clock.install({ time: NOW });
      await openApi(page);
      await page.goto(ordersPage);
      await expect(rows(page)).toHaveCount(5);

      const heading = page.locator('[data-slot="organization-orders-page"] > div').first();
      // Breadcrumb thay dòng eyebrow (29/12/2026): "{Tên BTC} › Đơn hàng", chỉ tên BTC là link.
      const crumbs = heading.getByRole('navigation', { name: 'Đường dẫn' });
      await expect(crumbs.getByRole('listitem')).toHaveText([ORG_NAME, 'Đơn hàng']);
      await expect(crumbs).toHaveCSS('color', look.muted);
      await expect(heading.getByRole('heading', { level: 1 })).toHaveText('Đơn hàng');
      await expect(heading.getByRole('button')).toHaveCount(0);
      await expect(heading.getByRole('link')).toHaveCount(1);

      const card = ordersCard(page);
      await expect(card).toHaveCSS('background-color', look.surface);
      await expect(card).toHaveCSS('border-top-left-radius', '24px');
      await expect(card).toHaveCSS('box-shadow', hairline(look.border));

      for (const head of await table(page).getByRole('columnheader').all()) {
        await expect(head).toHaveCSS('font-size', '12px');
        await expect(head).toHaveCSS('line-height', '16px');
        await expect(head).toHaveCSS('font-weight', '600');
        await expect(head).toHaveCSS('color', look.muted);
        await expect(head).toHaveCSS('background-color', TRANSPARENT);
      }
      await expect(table(page).locator('thead tr')).toHaveCSS('background-color', TRANSPARENT);
      for (const index of [0, 1, 2, 3]) {
        await expect(rows(page).nth(index)).toHaveCSS('border-bottom-width', '1px');
        await expect(rows(page).nth(index)).toHaveCSS('border-bottom-color', look.border);
      }
      const cells = rows(page).nth(0).getByRole('cell');
      await expect(cells.nth(5)).toHaveCSS('font-size', '14px');
      await expect(cells.nth(5)).toHaveCSS('line-height', '22px');
      await expect(cells.nth(5)).toHaveCSS('font-weight', '400');
      // Tên Sự kiện trong ô "Sự kiện · Vé" và dòng Vé: `body-sm`.
      await expect(cells.nth(2).getByText('2 × VIP, 1 × Thường', { exact: true })).toHaveCSS('font-size', '14px');

      const code = cells.nth(0).getByRole('button', { name: 'TK8F3Q2AXM' });
      await expect(code).toHaveClass(/font-mono/);
      await expect(code).toHaveCSS('font-size', '13px');
      expect(await code.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/monospace/);
      await expect(cells.nth(3)).toHaveCSS('text-align', 'right');
      expect(await numeric(cells.nth(3))).toContain('tabular-nums');

      const statusCell = rows(page).nth(3).getByRole('cell').nth(4);
      const badge = statusCell.locator('[data-slot="status-badge"]');
      await expect(badge).toHaveAttribute('data-tone', 'success');
      const line = statusCell.getByText('Thanh toán trùng', { exact: true });
      await expect(line).toHaveCSS('font-size', '12px');
      await expect(line).toHaveCSS('line-height', '18px');
      await expect(line).toHaveCSS('color', look.warning);
      expect((await box(line)).y).toBeGreaterThanOrEqual((await box(badge)).y + (await box(badge)).height);
    });

    test('hàng công cụ (1280): chip 40 cách 8, bật nền chọn có tích; ô tìm 44; "Tìm" button-secondary 44; ô "Tất cả Sự kiện" native 44 × 256 như input, vòng focus chung; "Bỏ lọc" button-ghost 44 chỉ khi đang lọc', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page);
      await page.goto(ordersPage);
      await expect(rows(page)).toHaveCount(5);

      for (const item of await allChips(page).all()) expect((await box(item)).height).toBeCloseTo(40, 0);
      const first = await box(allChips(page).nth(0));
      const second = await box(allChips(page).nth(1));
      expect(second.x - (first.x + first.width)).toBeCloseTo(8, 0);
      const on = chip(page, 'Tất cả');
      await expect(on).toHaveCSS('background-color', look.selected);
      await expect(on).toHaveCSS('color', look.selectedText);
      await expect(on).toHaveCSS('font-weight', '700');
      await expect(on.locator('svg')).toHaveCount(1);
      const onCount = on.locator('[data-slot="order-filter-chip-count"]');
      await expect(onCount).toHaveCSS('background-color', look.countSelected);
      const off = chip(page, 'Hết hạn');
      await expect(off).toHaveCSS('background-color', look.sunken);
      await expect(off).toHaveCSS('color', look.text);
      await expect(off.locator('[data-slot="order-filter-chip-count"]')).toHaveText('0');
      await expect(off.locator('[data-slot="order-filter-chip-count"]')).toHaveCSS('font-weight', '400');

      expect((await box(searchBox(page))).height).toBeCloseTo(44, 0);
      await expect(page.locator('[data-slot="order-search"] svg').first()).toHaveAttribute('aria-hidden', 'true');
      const find = page.getByRole('button', { name: 'Tìm', exact: true });
      expect((await box(find)).height).toBeCloseTo(44, 0);
      await expect(find).toHaveCSS('background-color', look.surface);
      await expect(find).toHaveCSS('border-top-width', '1px');
      await expect(find).toHaveCSS('border-top-color', look.border);
      await expect(find).toHaveCSS('box-shadow', 'none');
      expect(await isPill(find)).toBe(true);

      const select = eventSelect(page);
      const selectBox = await box(select);
      expect(selectBox.height).toBeCloseTo(44, 0);
      expect(selectBox.width).toBeCloseTo(256, 0);
      await expect(select).toHaveCSS('background-color', look.surface);
      await expect(select).toHaveCSS('border-top-color', look.inputBorder);
      // Ô chọn giữ như code (`appearance` mặc định): Safari iOS vẽ menulist native với bo 5px riêng, nên chỉ đo bo ở Chromium.
      if (browserName === 'chromium') await expect(select).toHaveCSS('border-top-left-radius', '12px');
      await expect(select).toHaveCSS('font-size', '16px');
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      await select.focus();
      await page.keyboard.press(`${alt}Shift+Tab`);
      await page.keyboard.press(`${alt}Tab`);
      await expect(select).toBeFocused();
      await expectRing(select, look.ring);

      await expect(page.getByRole('button', { name: 'Bỏ lọc' })).toHaveCount(0);
      await select.selectOption(EVENT_B);
      const reset = page.getByRole('button', { name: 'Bỏ lọc' });
      expect((await box(reset)).height).toBeCloseTo(44, 0);
      await expect(reset).toHaveCSS('background-color', TRANSPARENT);
      // Vị trí như code: sau ô chọn Sự kiện, cùng hàng.
      expect((await box(reset)).x).toBeGreaterThan(selectBox.x + selectBox.width);
      expect((await box(reset)).y).toBeCloseTo(selectBox.y, 0);
    });

    test('chip dưới md (390, 320): hàng cuộn ngang tới mép card, chip 44; Tab tới mọi chip, vòng focus không bị cắt, không chạm chip bên cạnh; trang không cuộn ngang', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(PHONE);
      await openApi(page);
      await page.goto(ordersPage);
      await expect(cards(page)).toHaveCount(5);
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      for (const size of [PHONE, NARROW]) {
        await page.setViewportSize(size);
        await chipRow(page).evaluate((el) => el.scrollTo({ left: 0 }));
        const frame = await box(chipRow(page));
        const card = await box(ordersCard(page));
        expect(frame.x).toBeCloseTo(card.x, 0);
        expect(frame.x + frame.width).toBeCloseTo(card.x + card.width, 0);
        const count = await allChips(page).count();
        await allChips(page).first().focus();
        await page.keyboard.press(`${alt}Shift+Tab`);
        await page.keyboard.press(`${alt}Tab`);
        for (let i = 0; i < count; i += 1) {
          if (i > 0) await page.keyboard.press(`${alt}Tab`);
          const item = allChips(page).nth(i);
          await expect(item).toBeFocused();
          await expectRing(item, look.ring);
          expect((await box(item)).height).toBeCloseTo(44, 0);
          const m = await item.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const f = el.parentElement!.getBoundingClientRect();
            return {
              inside:
                r.left - 6 >= f.left - 0.5 &&
                r.right + 6 <= f.right + 0.5 &&
                r.top - 6 >= f.top - 0.5 &&
                r.bottom + 6 <= f.bottom + 0.5,
              clearOfPrev: (el.previousElementSibling?.getBoundingClientRect().right ?? -Infinity) < r.left - 6,
              clearOfNext: (el.nextElementSibling?.getBoundingClientRect().left ?? Infinity) > r.right + 6,
            };
          });
          expect(m, `${size.width}: chip ${i + 1}`).toEqual({ inside: true, clearOfPrev: true, clearOfNext: true });
        }
        expect(await chipRow(page).evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      }
    });

    test('dưới md (390): thẻ là nút mở Sheet; dòng phụ Cần xử lý caption warning; chân bảng "Trang k/N"', async ({ page }) => {
      await page.setViewportSize(PHONE);
      await openApi(page, { orders: [...ORDERS, ...MANY] });
      await page.goto(ordersPage);
      await expect(cards(page)).toHaveCount(20);
      const card = cards(page).nth(3);
      await expect(card).toHaveRole('button');
      const line = card.getByText('Thanh toán trùng', { exact: true });
      await expect(line).toHaveCSS('font-size', '12px');
      await expect(line).toHaveCSS('color', look.warning);
      const counter = pager(page).locator('li').filter({ hasText: /^Trang \d+\/\d+$/ });
      await expect(counter).toHaveText('Trang 1/3');
      await expect(counter).toHaveCSS('font-weight', '600');
      expect(await numeric(counter)).toContain('tabular-nums');
      await card.click();
      await expect(page.getByRole('dialog', { name: 'Đơn TK9B2X7EAB' })).toBeVisible();
    });

    test('chân bảng (1280): hairline, padding 12×20; "Mỗi trang" 76×40 viền input; trang đang xem nền chọn 700; nút khác surface viền border', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page, { orders: MANY });
      await page.goto(`${ordersPage}?trang=2`);
      await expect(rows(page)).toHaveCount(20);
      const foot = pager(page);
      await expect(foot).toHaveCSS('border-top-color', look.border);
      await expect(foot).toHaveCSS('padding-top', '12px');
      await expect(foot).toHaveCSS('padding-left', '20px');
      const size = foot.getByLabel('Mỗi trang');
      expect((await box(size)).width).toBeCloseTo(76, 0);
      expect((await box(size)).height).toBeCloseTo(40, 0);
      await expect(size).toHaveCSS('border-top-color', look.inputBorder);
      const current = foot.getByRole('button', { name: 'Trang 2' });
      await expect(current).toHaveCSS('background-color', look.selected);
      await expect(current).toHaveCSS('color', look.selectedText);
      await expect(current).toHaveCSS('font-weight', '700');
      const other = foot.getByRole('button', { name: 'Trang 3' });
      await expect(other).toHaveCSS('background-color', look.surface);
      await expect(other).toHaveCSS('border-top-color', look.border);
      expect(await isPill(other)).toBe(true);
      expect((await box(other)).x - ((await box(current)).x + (await box(current)).width)).toBeCloseTo(8, 0);
    });

    test('trạng thái: chưa có Đơn ("Xem Sự kiện" button-secondary); không khớp ("Bỏ lọc" button-secondary); lỗi (banner danger + "Thử lại")', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      const { state } = await openApi(page, { orders: [] });
      await page.goto(ordersPage);
      const empty = page.locator('[data-slot="empty-state"]');
      await expect(empty).toContainText('Chưa có Đơn nào.');
      await expect(empty).toContainText('Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây.');
      const events = empty.getByRole('link', { name: 'Xem Sự kiện' });
      await expect(events).toHaveCSS('background-color', look.surface);
      await expect(events).toHaveCSS('border-top-color', look.border);

      state.orders = ORDERS;
      await page.goto(`${ordersPage}?trangThai=da-hoan-tay`);
      await expect(empty).toContainText('Không có Đơn nào khớp bộ lọc.');
      const reset = empty.getByRole('button', { name: 'Bỏ lọc' });
      await expect(reset).toHaveCSS('background-color', look.surface);
      await expect(reset).toHaveCSS('border-top-color', look.border);

      state.fail = 3;
      await page.goto(`${ordersPage}?trangThai=het-han`);
      const banner = page.locator('[data-slot="organization-orders-page"] [data-slot="status-banner"]');
      await expect(banner).toContainText('Chưa tải được danh sách Đơn', { timeout: 10_000 });
      await expect(banner).toHaveAttribute('data-tone', 'danger');
      await expect(banner.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });
      test.beforeEach(async ({ page }) => {
        // Không chuyển màu: đo nền ngay khi hover, không đọc nhầm màu trước hover.
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      });

      test('hover: hàng bảng không nền; chip tắt nền border; "Tìm" và nút trang nền hover', async ({ page }) => {
        await page.setViewportSize(DESKTOP);
        await openApi(page, { orders: MANY });
        await page.goto(ordersPage);
        await expect(rows(page)).toHaveCount(20);
        const row = rows(page).nth(2);
        await row.getByRole('cell').nth(5).hover();
        await expect(row).toHaveCSS('background-color', TRANSPARENT);
        const off = chip(page, 'Chờ thanh toán');
        await off.hover();
        await expect(off).toHaveCSS('background-color', look.chipHover);
        const find = page.getByRole('button', { name: 'Tìm', exact: true });
        await find.hover();
        await expect(find).toHaveCSS('background-color', look.hover);
        const two = pager(page).getByRole('button', { name: 'Trang 2' });
        await two.hover();
        await expect(two).toHaveCSS('background-color', look.hover);
      });
    });
  });
}
