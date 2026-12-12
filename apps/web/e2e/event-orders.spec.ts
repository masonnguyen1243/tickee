import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, corsHeaders, me, mockIdentityApi, unauthenticated, WEB_ORIGIN, type Call, type Reply } from './identity-mock';
import { fakeEventSource } from './live-mock';
import { filterParamsOf, memberships, mockOrganizerApi, orderPageOf, organization, ORG_ID } from './organizer-mock';

/*
 * Story 6.1: tab Đơn của Sự kiện — chip trạng thái kèm số Đơn, ô tìm, bảng (từ md) / thẻ (dưới md), phân trang theo số
 * trang (`?trang=…&moiTrang=…`), `Sheet` chi tiết, empty-state và tự cập nhật qua stream Tổng quan (giả bằng `EventSource`
 * điều khiển được, hoặc 503 → polling). API giả lọc như api thật (chip, mã Đơn/email/SĐT khớp đầy đủ, trang). Giờ theo giờ
 * Việt Nam: trình duyệt
 * chạy múi giờ New York. Ca lọc/phân trang/cách ly trên Postgres thật ở `apps/api/test/reporting/event-orders.test.ts`.
 * Story 6.3: "Xuất CSV" — API giả của route xuất trả `text/csv` bằng `page.route` riêng (`mockOrganizerApi` ép mọi
 * response thành JSON); định dạng file và stream kiểm ở `apps/api/test/reporting/event-orders-export.test.ts`.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const SLUG = 'giai-cau-long-ba-dinh-2026-c4d5';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const ordersTab = `${base}?tab=don`;
const eventPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const ordersPath = `${eventPath}/orders`;
const DESKTOP = { width: 1024, height: 900 };
/** "Bây giờ" của các ca cần nhãn giờ cố định: 12/11/2026 10:04 giờ Việt Nam. */
const NOW = new Date('2026-11-12T10:04:00+07:00');
const OVERVIEW_LIVE_URL = /\/overview\/live$/;

type Status = 'draft' | 'published';

const eventOf = (status: Status) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: SLUG,
  name: 'Giải cầu lông Ba Đình 2026',
  status,
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  endedManuallyAt: null,
  venue: 'Nhà thi đấu Quần Ngựa',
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
  ...patch,
});

/** Đơn mọi trạng thái, mới nhất trước (như api trả). */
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
    status: 'review',
    createdAt: '2026-11-12T07:58:00+07:00',
    review: { type: 'amount_mismatch', receivedAmount: 250_000 },
  }),
  row({
    code: 'TK7M2P9XAB',
    buyerName: 'Đỗ Thị Lan',
    buyerEmail: 'lan.do@vidu.vn',
    buyerPhone: '+84912345678',
    items: [{ ticketTypeName: 'VIP', quantity: 2 }],
    totalAmount: 300_000,
    paidAmount: 250_000,
    status: 'paid',
    createdAt: '2026-11-12T07:40:00+07:00',
    paidAt: '2026-11-12T07:41:00+07:00',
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
  row({ code: 'TK1Q4Z8HAB', buyerName: 'Võ Minh Thư', status: 'expired', createdAt: '2026-11-11T22:10:00+07:00' }),
];

/** Chi tiết: Đơn duyệt tay khi lệch tiền (Đơn 300.000đ, nhận 250.000đ), 2 Vé (một đã check-in), câu trả lời form. */
const MANUAL_DETAIL = {
  ...ORDERS[2]!,
  buyerGender: 'female',
  buyerAge: 27,
  paidSource: 'manual',
  cancelReason: null,
  answers: [
    { label: 'Size áo', answer: 'L' },
    { label: 'Câu lạc bộ (câu đã xóa)', answer: 'CLB Hồ Tây' },
  ],
  tickets: [
    {
      seq: 1,
      orderTicketCount: 2,
      ticketTypeName: 'VIP',
      holderName: 'Đỗ Thị Lan',
      status: 'valid',
      cancelReason: null,
      checkedInAt: '2026-11-12T09:30:00+07:00',
    },
    {
      seq: 2,
      orderTicketCount: 2,
      ticketTypeName: 'VIP',
      holderName: 'Đỗ Thị Lan',
      status: 'valid',
      cancelReason: null,
      checkedInAt: null,
    },
  ],
  history: [
    { kind: 'created', at: '2026-11-12T07:40:00+07:00' },
    { kind: 'review_opened', at: '2026-11-12T07:41:30+07:00', reviewType: 'amount_mismatch' },
    { kind: 'paid', at: '2026-11-12T07:50:00+07:00', paidSource: 'manual' },
  ],
};

/** Chi tiết: Đơn đã thanh toán, còn mục "Thanh toán trùng" `open`. */
const DUPLICATE_DETAIL = {
  ...ORDERS[3]!,
  // Đơn tạo trước khi Checkout hỏi giới tính và tuổi.
  buyerGender: null,
  buyerAge: null,
  paidSource: 'ipn',
  cancelReason: null,
  answers: [],
  tickets: [
    {
      seq: 1,
      orderTicketCount: 1,
      ticketTypeName: 'VIP',
      holderName: 'Trần Quốc Bảo',
      status: 'cancelled',
      cancelReason: 'event_cancelled',
      checkedInAt: null,
    },
  ],
  history: [
    { kind: 'created', at: '2026-11-12T07:31:00+07:00' },
    { kind: 'paid', at: '2026-11-12T07:32:00+07:00', paidSource: 'ipn' },
    { kind: 'review_opened', at: '2026-11-12T07:35:00+07:00', reviewType: 'duplicate_payment' },
  ],
};

/** Như `parseOrderSearch` của api, đủ cho dữ liệu giả: mã Đơn viết hoa, email chữ thường, SĐT E.164. */
function matches(r: Row, q: string): boolean {
  const s = q.trim();
  const digits = s.replace(/[\s.()-]+/g, '');
  const phone = digits.startsWith('0') ? `+84${digits.slice(1)}` : digits;
  return r.code === s.toUpperCase() || r.buyerEmail === s.toLowerCase() || r.buyerPhone === phone;
}

type State = {
  status: Status;
  orders: Row[];
  /** Query của từng lần tải danh sách (`URLSearchParams` dạng chuỗi), theo thứ tự. */
  listQueries: URLSearchParams[];
  /** Số lần tải danh sách kế tiếp trả `failReply`. */
  fail: number;
  failReply: Reply;
  /** Phiên hết hạn ở lần tải danh sách kế tiếp: lần đó và mọi `GET /identity/me` sau đó trả 401. */
  expireOnList?: boolean;
  signedOut?: boolean;
  details: Record<string, unknown>;
  /** Số lần tải chi tiết kế tiếp trả 500 (lỗi 5xx được thử lại 2 lần trước khi báo lỗi). */
  failDetail: number;
};

async function openApi(page: Page, initial: Partial<State> = {}): Promise<{ state: State; calls: Call[] }> {
  const state: State = {
    status: 'published',
    orders: ORDERS,
    listQueries: [],
    fail: 0,
    failReply: apiError(500, 'INTERNAL_ERROR'),
    details: { [MANUAL_DETAIL.code]: MANUAL_DETAIL, [DUPLICATE_DETAIL.code]: DUPLICATE_DETAIL },
    failDetail: 0,
    ...initial,
  };
  await mockIdentityApi(page, { 'GET /identity/me': () => (state.signedOut ? unauthenticated() : me(CONSENTED)) });
  const calls = await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: 'CLB Cầu lông', role: 'owner' }]),
    [`GET ${eventPath}`]: () => ({ status: 200, body: eventOf(state.status) }),
    [`GET ${ordersPath}`]: (request) => {
      const params = new URL(request.url()).searchParams;
      state.listQueries.push(params);
      if (state.expireOnList || state.signedOut) {
        state.signedOut = true;
        return unauthenticated();
      }
      if (state.fail > 0) {
        state.fail -= 1;
        return state.failReply;
      }
      const q = params.get('q');
      return { status: 200, body: orderPageOf(params, q ? state.orders.filter((r) => matches(r, q)) : state.orders) };
    },
    ...Object.fromEntries(
      ORDERS.map((o) => [
        `GET ${ordersPath}/${o.code}`,
        () => {
          if (state.failDetail > 0) {
            state.failDetail -= 1;
            return apiError(500, 'INTERNAL_ERROR');
          }
          return state.details[o.code] ? { status: 200, body: state.details[o.code] } : apiError(404, 'ORDER_NOT_FOUND');
        },
      ]),
    ),
  });
  return { state, calls };
}

/** Bộ lọc của lần tải danh sách gần nhất (bỏ `page`/`limit`). */
const lastQuery = (state: State) => filterParamsOf(state.listQueries.at(-1)!);
const table = (page: Page) => page.locator('[data-slot="event-orders-table"]');
const rows = (page: Page) => page.locator('[data-slot="event-order-row"]');
const cards = (page: Page) => page.locator('[data-slot="event-order-card"]');
/** Chip theo nhãn; tên đọc được kèm số Đơn ("Đã thanh toán 3"). */
const chip = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Lọc theo trạng thái' }).getByRole('button', { name: new RegExp(`^${name}(?: [\\d.]+)?$`) });
const pager = (page: Page) => page.locator('[data-slot="event-orders-pager"]');
const pageButtons = (page: Page) => pager(page).getByRole('button', { name: /^Trang \d+$/ });
const searchBox = (page: Page) => page.getByLabel('Tìm Đơn');
const searchError = (page: Page) => page.locator('[data-slot="order-search"] [role="alert"]');
const sheet = (page: Page) => page.locator('[data-slot="event-order-sheet"]');
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('tab Đơn: bảng và thẻ', () => {
  test('từ md (1024px): bảng Mã Đơn · Người mua · Vé · Số tiền · Trạng thái · Thời gian; chip kèm số Đơn, "Tất cả" bật; không thẻ', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.clock.install({ time: NOW });
    const { state } = await openApi(page);
    await page.goto(ordersTab);

    await expect(page.getByRole('tab', { name: 'Đơn' })).toHaveAttribute('aria-selected', 'true');
    await expect(table(page)).toBeVisible();
    await expect(page.locator('[data-slot="event-orders-list"]')).toBeHidden();
    await expect(table(page).getByRole('columnheader')).toHaveText(['Mã Đơn', 'Người mua', 'Vé', 'Số tiền', 'Trạng thái', 'Thời gian']);
    await expect(rows(page)).toHaveCount(5);
    const first = rows(page).nth(0).getByRole('cell');
    await expect(first.nth(0)).toHaveText('TK8F3Q2AXM');
    await expect(first.nth(0).getByRole('button')).toHaveClass(/font-mono/);
    await expect(first.nth(1)).toHaveText('Nguyễn Văn Minhminh.nguyen@vidu.vn0912 345 678');
    await expect(first.nth(2)).toHaveText('2 × VIP, 1 × Thường');
    await expect(first.nth(3)).toHaveText('700.000đ');
    await expect(first.nth(3)).toHaveClass(/text-right/);
    await expect(first.nth(4).locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(first.nth(5)).toHaveText('Tạo 08:12Thanh toán 08:13');
    // Đơn review: dòng loại; Đơn đã thanh toán còn mục trả trùng: badge "Đã thanh toán" kèm dòng loại.
    await expect(rows(page).nth(1).locator('[data-slot="review-line"]')).toHaveText(
      'Lệch số tiền · nhận 250.000đ / Đơn 300.000đ',
    );
    await expect(rows(page).nth(3).locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(rows(page).nth(3).locator('[data-slot="review-line"]')).toHaveText('Thanh toán trùng');
    await expect(rows(page).nth(4).getByRole('cell').nth(5)).toHaveText('Tạo 11/11 · 22:10');

    await expect(page.locator('[data-slot="order-filter-chip-label"]')).toHaveText([
      'Tất cả',
      'Đã thanh toán',
      'Chờ thanh toán',
      'Cần xử lý',
      'Hết hạn',
      'Đã hủy',
      'Đã hoàn tay',
    ]);
    // Số của từng chip: Đơn `review` chỉ ở "Tất cả" (và "Cần xử lý" vì còn mục open); Đơn đã thanh toán còn mục trả trùng
    // ở cả "Đã thanh toán" lẫn "Cần xử lý".
    await expect(page.locator('[data-slot="order-filter-chip-count"]')).toHaveText(['5', '3', '0', '2', '1', '0', '0']);
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    expect(lastQuery(state).toString()).toBe('');
    expect(Object.fromEntries(state.listQueries.at(-1)!)).toEqual({ page: '1', limit: '20' });
    // Một trang: chân phân trang vẫn hiện tổng, nút trước/sau tắt.
    await expect(pager(page).locator('[data-slot="pagination-range"]')).toHaveText('Hiển thị 1–5 trong 5 Đơn');
    await expect(pageButtons(page)).toHaveText(['1']);
    await expect(pager(page).getByRole('button', { name: 'Trang sau' })).toBeDisabled();
  });

  test('dưới md (375px): danh sách thẻ, không bảng; 375px và 320px không cuộn ngang', async ({ page }) => {
    await page.clock.install({ time: NOW });
    await openApi(page);
    await page.goto(ordersTab);
    await expect(cards(page)).toHaveCount(5);
    await expect(table(page)).toBeHidden();
    const first = cards(page).nth(0);
    await expect(first).toContainText('Nguyễn Văn Minh');
    await expect(first).toContainText('TK8F3Q2AXM · 2 × VIP, 1 × Thường');
    await expect(first).toContainText('minh.nguyen@vidu.vn');
    await expect(first).toContainText('0912 345 678 · Tạo 08:12 · Thanh toán 08:13');
    await expect(first).toContainText('700.000đ');
    await expect(first.locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(cards(page).nth(1).locator('[data-slot="review-line"]')).toHaveText(
      'Lệch số tiền · nhận 250.000đ / Đơn 300.000đ',
    );
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(cards(page)).toHaveCount(5);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    // Chip đủ vùng chạm.
    const chipBox = (await chip(page, 'Cần xử lý').boundingBox())!;
    expect(chipBox.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('tab Đơn: lọc và tìm trên URL', () => {
  test('chip lọc ở server, giữ trên URL sau F5; "Tất cả" bỏ lọc; giá trị lạ trên URL bị bỏ qua', async ({ page }) => {
    const { state } = await openApi(page);
    await page.goto(ordersTab);
    await expect(cards(page)).toHaveCount(5);

    await chip(page, 'Cần xử lý').click();
    await page.waitForURL(`**${ordersTab}&trangThai=can-xu-ly`);
    await expect(chip(page, 'Cần xử lý')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page)).toHaveCount(2);
    expect(lastQuery(state).get('status')).toBe('needs_action');
    await expect(cards(page).nth(1)).toContainText('Trần Quốc Bảo');

    await page.reload();
    await expect(chip(page, 'Cần xử lý')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page)).toHaveCount(2);
    expect(lastQuery(state).get('status')).toBe('needs_action');

    await chip(page, 'Đã thanh toán').click();
    await page.waitForURL(`**${ordersTab}&trangThai=da-thanh-toan`);
    await expect(cards(page)).toHaveCount(3);
    expect(lastQuery(state).get('status')).toBe('paid');

    await chip(page, 'Tất cả').click();
    await page.waitForURL(`**${ordersTab}`);
    await expect(cards(page)).toHaveCount(5);
    expect(lastQuery(state).has('status')).toBe(false);

    await chip(page, 'Hết hạn').click();
    await page.waitForURL(`**${ordersTab}&trangThai=het-han`);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).nth(0)).toContainText('Võ Minh Thư');
    expect(lastQuery(state).get('status')).toBe('expired');

    await page.goto(`${ordersTab}&trangThai=khong-co&tim=0912`);
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(searchBox(page)).toHaveValue('');
    await expect(cards(page)).toHaveCount(5);
    expect(lastQuery(state).toString()).toBe('');
  });

  test('tìm: chỉ gửi khi Enter hoặc "Tìm"; sai dạng báo ngay dưới ô, không gọi API; F5 giữ ô tìm và kết quả; nút xóa', async ({
    page,
  }) => {
    const { state } = await openApi(page);
    await page.goto(ordersTab);
    await expect(cards(page)).toHaveCount(5);
    const loads = state.listQueries.length;

    await searchBox(page).fill('0912');
    await page.waitForTimeout(400);
    expect(state.listQueries).toHaveLength(loads);
    await searchBox(page).press('Enter');
    await expect(searchError(page)).toHaveText('Nhập mã Đơn, email hoặc SĐT đầy đủ');
    await expect(searchBox(page)).toHaveAttribute('aria-invalid', 'true');
    await searchBox(page).fill('minh@');
    await page.getByRole('button', { name: 'Tìm', exact: true }).click();
    await expect(searchError(page)).toHaveText('Nhập mã Đơn, email hoặc SĐT đầy đủ');
    await page.waitForTimeout(300);
    expect(state.listQueries.filter((q) => q.has('q'))).toEqual([]);
    expect(page.url()).toMatch(/\?tab=don$/);

    await searchBox(page).fill('0912 345 678');
    await expect(searchError(page)).toHaveText('');
    await expect(searchBox(page)).not.toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Tìm', exact: true }).click();
    await page.waitForURL(`**${ordersTab}&tim=0912+345+678`);
    await expect(cards(page)).toHaveCount(2);
    expect(lastQuery(state).get('q')).toBe('0912 345 678');
    await expect(searchBox(page)).toHaveValue('0912 345 678');
    // Số của chip theo ô tìm.
    await expect(page.locator('[data-slot="order-filter-chip-count"]')).toHaveText(['2', '2', '0', '0', '0', '0', '0']);

    // Chip cùng ô tìm: giao (AND), cả hai trên URL.
    await chip(page, 'Đã thanh toán').click();
    await page.waitForURL(`**${ordersTab}&trangThai=da-thanh-toan&tim=0912+345+678`);
    await expect.poll(() => lastQuery(state).get('status')).toBe('paid');
    expect(lastQuery(state).get('q')).toBe('0912 345 678');

    await page.getByRole('button', { name: 'Xóa ô tìm' }).click();
    await page.waitForURL(`**${ordersTab}&trangThai=da-thanh-toan`);
    await expect(searchBox(page)).toHaveValue('');
    await expect(searchBox(page)).toBeFocused();
    await expect(cards(page)).toHaveCount(3);

    // Mã Đơn chữ thường vẫn nhận ra.
    await searchBox(page).fill('tk1q4z8hab');
    await searchBox(page).press('Enter');
    await expect(page.locator('[data-slot="empty-state"]')).toContainText('Không có Đơn nào khớp bộ lọc.');
    await chip(page, 'Tất cả').click();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).nth(0)).toContainText('TK1Q4Z8HAB');
  });

  test('AC: URL ?tab=don&tim=0912345678 → tải lại trang, ô tìm giữ giá trị, bảng chỉ có Đơn khớp', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    const { state } = await openApi(page);
    await page.goto(`${ordersTab}&tim=0912345678`);
    await page.reload();
    await expect(searchBox(page)).toHaveValue('0912345678');
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).getByRole('button')).toHaveText(['TK8F3Q2AXM', 'TK7M2P9XAB']);
    expect(lastQuery(state).get('q')).toBe('0912345678');
  });

  test('có bộ lọc mà không Đơn nào khớp → "Không có Đơn nào khớp bộ lọc." + "Bỏ lọc" về Tất cả, xóa cả ô tìm', async ({
    page,
  }) => {
    await openApi(page);
    // Mã Đơn đúng dạng nhưng không có Đơn nào.
    await page.goto(`${ordersTab}&trangThai=da-hoan-tay&tim=TK2W6Y3ZAB`);
    await expect(searchBox(page)).toHaveValue('TK2W6Y3ZAB');
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Không có Đơn nào khớp bộ lọc.');
    await empty.getByRole('button', { name: 'Bỏ lọc' }).click();
    await page.waitForURL(`**${ordersTab}`);
    expect(new URL(page.url()).search).toBe('?tab=don');
    await expect(searchBox(page)).toHaveValue('');
    await expect(chip(page, 'Tất cả')).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page)).toHaveCount(5);
  });
});

/** 45 Đơn, mới nhất trước: Đơn thứ 1, 4, 7… đã thanh toán (15 Đơn), còn lại chờ thanh toán. */
const MANY: Row[] = Array.from({ length: 45 }, (_, i) =>
  row({
    code: `TK${String(i + 1).padStart(8, '0')}`,
    buyerName: `Người mua ${i + 1}`,
    status: i % 3 === 0 ? 'paid' : 'pending',
    createdAt: new Date(Date.parse('2026-11-12T08:00:00+07:00') - i * 60_000).toISOString(),
  }),
);

test.describe('tab Đơn: phân trang theo số trang', () => {
  test('từ md: nút số trang; trang và "Mỗi trang" lên URL (F5 giữ); đổi bộ lọc về trang đầu, giữ cỡ trang; focus về danh sách', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    const { state } = await openApi(page, { orders: MANY });
    await page.goto(ordersTab);
    await expect(rows(page)).toHaveCount(20);
    const range = pager(page).locator('[data-slot="pagination-range"]');
    await expect(range).toHaveText('Hiển thị 1–20 trong 45 Đơn');
    await expect(pageButtons(page)).toHaveText(['1', '2', '3']);
    await expect(pager(page).getByRole('button', { name: 'Trang trước' })).toBeDisabled();

    await pager(page).getByRole('button', { name: 'Trang 2' }).click();
    await page.waitForURL(`**${ordersTab}&trang=2`);
    await expect(rows(page).nth(0).getByRole('button')).toHaveText('TK00000021');
    await expect(range).toHaveText('Hiển thị 21–40 trong 45 Đơn');
    expect(state.listQueries.at(-1)!.get('page')).toBe('2');
    await expect(page.locator('[data-slot="event-orders"]')).toBeFocused();

    await pager(page).getByRole('button', { name: 'Trang sau' }).click();
    await page.waitForURL(`**${ordersTab}&trang=3`);
    await expect(rows(page)).toHaveCount(5);
    await expect(pager(page).getByRole('button', { name: 'Trang sau' })).toBeDisabled();

    await page.reload();
    await expect(rows(page)).toHaveCount(5);
    await expect(pager(page).getByRole('button', { name: 'Trang 3' })).toHaveAttribute('aria-current', 'page');

    await pager(page).getByLabel('Mỗi trang').selectOption('10');
    await page.waitForURL(`**${ordersTab}&moiTrang=10`);
    await expect(rows(page)).toHaveCount(10);
    await expect(pageButtons(page)).toHaveText(['1', '2', '3', '4', '5']);

    await pager(page).getByRole('button', { name: 'Trang 5' }).click();
    await page.waitForURL(`**${ordersTab}&trang=5&moiTrang=10`);
    await expect(rows(page)).toHaveCount(5);

    await chip(page, 'Đã thanh toán').click();
    await page.waitForURL(`**${ordersTab}&trangThai=da-thanh-toan&moiTrang=10`);
    await expect(range).toHaveText('Hiển thị 1–10 trong 15 Đơn');
    expect(Object.fromEntries(state.listQueries.at(-1)!)).toEqual({ status: 'paid', page: '1', limit: '10' });
  });

  test('dưới md: "Trang 1/3" thay dãy số; trang quá cuối trên URL → về trang cuối', async ({ page }) => {
    await openApi(page, { orders: MANY });
    await page.goto(ordersTab);
    await expect(cards(page)).toHaveCount(20);
    await expect(pager(page)).toContainText('Trang 1/3');
    // Nút số trang ẩn dưới `sm` (không có trong cây truy cập); chỉ còn trước/sau.
    await expect(pageButtons(page)).toHaveCount(0);
    await pager(page).getByRole('button', { name: 'Trang sau' }).click();
    await page.waitForURL(`**${ordersTab}&trang=2`);
    await expect(pager(page)).toContainText('Trang 2/3');

    await page.goto(`${ordersTab}&trang=7`);
    await page.waitForURL(`**${ordersTab}&trang=3`);
    await expect(cards(page)).toHaveCount(5);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test.describe('tab Đơn: Sheet chi tiết', () => {
  test('từ md: Enter trên mã Đơn mở Sheet — Người mua, câu trả lời form, Vé, "300.000đ" kèm "đã nhận 250.000đ", lịch sử; không Mã QR; Esc đóng, focus về nút', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await openApi(page);
    await page.goto(ordersTab);
    const open = rows(page).nth(2).getByRole('button', { name: 'TK7M2P9XAB' });
    await open.focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'Đơn TK7M2P9XAB' });
    await expect(dialog).toBeVisible();
    await expect(sheet(page)).toHaveAttribute('data-side', 'right');
    const buyer = dialog.locator('[data-slot="order-buyer"]');
    await expect(buyer).toContainText('TênĐỗ Thị Lan');
    await expect(buyer).toContainText('Emaillan.do@vidu.vn');
    await expect(buyer).toContainText('SĐT0912 345 678');
    // Giới tính và tuổi Người mua khai ở Checkout, ngay sau SĐT.
    await expect(buyer).toContainText('Giới tínhNữ');
    await expect(buyer).toContainText('Tuổi27');
    await expect(buyer.locator('dt')).toHaveText(['Tên', 'Email', 'SĐT', 'Giới tính', 'Tuổi', 'Trạng thái']);
    await expect(buyer.locator('[data-slot="status-badge"]')).toHaveText('Đã thanh toán');
    await expect(dialog.locator('[data-slot="order-answer"]')).toHaveText(['Size áoL', 'Câu lạc bộ (câu đã xóa)CLB Hồ Tây']);
    const tickets = dialog.locator('[data-slot="order-ticket"]');
    await expect(tickets.locator('[data-slot="order-ticket-line"]')).toHaveText(['Vé 1/2 · VIP · Đỗ Thị Lan', 'Vé 2/2 · VIP · Đỗ Thị Lan']);
    await expect(tickets.nth(0).locator('[data-slot="status-badge"]')).toHaveText('Đã check-in');
    await expect(tickets.nth(0).locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
    await expect(tickets.nth(0)).toContainText('lúc 09:30 12/11/2026');
    await expect(tickets.nth(1).locator('[data-slot="status-badge"]')).toHaveText('Hợp lệ');
    await expect(tickets.nth(1).locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'success');
    await expect(dialog.locator('[data-slot="order-amount-total"]')).toHaveText('300.000đ');
    await expect(dialog.locator('[data-slot="order-amount-received"]')).toHaveText('đã nhận 250.000đ');
    await expect(dialog.locator('[data-slot="order-history-entry"]')).toHaveText([
      '07:40 12/11/2026Tạo Đơn',
      '07:41 12/11/2026Cần xử lý · Lệch số tiền',
      '07:50 12/11/2026Đã thanh toán · Duyệt tay',
    ]);
    await expect(dialog.locator('[data-slot="order-review"]')).toHaveCount(0);
    await expect(dialog.locator('img, canvas, [data-slot="qr-plate"]')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });

  test('Đơn còn mục Cần xử lý open: dòng loại + "Xử lý ở trang Cần xử lý" (không có nút thao tác); Vé đã hủy; dưới md mở bằng thẻ, đóng thì focus về thẻ', async ({
    page,
  }) => {
    await openApi(page);
    await page.goto(ordersTab);
    await cards(page).nth(3).click();
    const dialog = page.getByRole('dialog', { name: 'Đơn TK9B2X7EAB' });
    const review = dialog.locator('[data-slot="order-review"]');
    await expect(review).toContainText('Thanh toán trùng');
    await expect(review.getByRole('link', { name: 'Xử lý ở trang Cần xử lý' })).toHaveAttribute(
      'href',
      `/btc/${ORG_ID}/can-xu-ly?suKien=${EVENT_ID}`,
    );
    await expect(dialog.getByRole('button', { name: /Duyệt tay|Từ chối|Đã hoàn tay|Ghép/ })).toHaveCount(0);
    await expect(dialog.locator('[data-slot="order-answers"]')).toContainText('Đơn không có câu trả lời form.');
    const ticket = dialog.locator('[data-slot="order-ticket"]');
    await expect(ticket.locator('[data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(ticket.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
    // Tổng bằng số đã nhận: không có dòng "đã nhận".
    await expect(dialog.locator('[data-slot="order-amount-received"]')).toHaveCount(0);
    await sheet(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(cards(page).nth(3)).toBeFocused();
  });

  test('stream Tổng quan báo org_review_items_changed khi Sheet đang mở → chi tiết tải lại, khối Cần xử lý biến mất', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state } = await openApi(page);
    await page.goto(ordersTab);
    await cards(page).nth(3).click();
    const dialog = page.getByRole('dialog', { name: 'Đơn TK9B2X7EAB' });
    await expect(dialog.locator('[data-slot="order-review"]')).toContainText('Thanh toán trùng');
    // Danh sách và `Sheet` mỗi bên một stream; stream mở sau cùng là của `Sheet`.
    await expect.poll(sse.count).toBe(2);
    await sse.open();

    state.details = { ...state.details, [DUPLICATE_DETAIL.code]: { ...DUPLICATE_DETAIL, review: null } };
    await sse.message('org_review_items_changed');
    await expect(dialog.locator('[data-slot="order-review"]')).toHaveCount(0, { timeout: 2_500 });
    await expect(dialog).toBeVisible();
  });

  test('lỗi tải chi tiết → "Chưa tải được chi tiết Đơn" + "Thử lại"; Thử lại được → chi tiết', async ({ page }) => {
    // Lỗi 5xx được thử lại 2 lần trước khi báo lỗi: ba lần lỗi rồi được.
    const { state } = await openApi(page, { failDetail: 3 });
    await page.goto(ordersTab);
    await cards(page).nth(2).click();
    const dialog = page.getByRole('dialog', { name: 'Đơn TK7M2P9XAB' });
    await expect(dialog).toContainText('Chưa tải được chi tiết Đơn', { timeout: 15_000 });
    expect(state.failDetail).toBe(0);
    await dialog.getByRole('button', { name: 'Thử lại' }).click();
    await expect(dialog.locator('[data-slot="order-amount-total"]')).toHaveText('300.000đ');
    await expect(dialog).not.toContainText('Chưa tải được chi tiết Đơn');
  });

  test('Đơn không còn → "Không tìm thấy Đơn này."', async ({ page }) => {
    await openApi(page, { details: {} });
    await page.goto(ordersTab);
    await cards(page).nth(0).click();
    await expect(page.getByRole('dialog', { name: 'Đơn TK8F3Q2AXM' })).toContainText('Không tìm thấy Đơn này.');
  });
});

test.describe('tab Đơn: khi trống', () => {
  test('Sự kiện chưa có Đơn: "Chưa có Đơn nào." / "Gửi link Sự kiện để bắt đầu bán." + "Sao chép link" (toast "Đã sao chép")', async ({
    page,
    browserName,
  }) => {
    if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await openApi(page, { orders: [] });
    await page.goto(ordersTab);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Chưa có Đơn nào.');
    await expect(empty).toContainText('Gửi link Sự kiện để bắt đầu bán.');
    await empty.getByRole('button', { name: 'Sao chép link' }).click();
    await expect(page.getByText('Đã sao chép')).toBeVisible();
    if (browserName === 'chromium') {
      const origin = new URL(page.url()).origin;
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/e/${SLUG}`);
    }
  });

  test('Sự kiện nháp: không có nút, mô tả "Mở bán Sự kiện để có link gửi Người mua."', async ({ page }) => {
    await openApi(page, { orders: [], status: 'draft' });
    await page.goto(ordersTab);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Chưa có Đơn nào.');
    await expect(empty).toContainText('Mở bán Sự kiện để có link gửi Người mua.');
    await expect(empty.getByRole('button')).toHaveCount(0);
  });
});

test.describe('tab Đơn: tự cập nhật và lỗi', () => {
  test('stream Tổng quan báo event_orders_changed → Đơn mới hiện đầu danh sách, không tải lại trang', async ({ page }) => {
    const sse = await fakeEventSource(page, { url: OVERVIEW_LIVE_URL });
    const { state } = await openApi(page);
    await page.goto(ordersTab);
    await expect(cards(page)).toHaveCount(5);
    await expect.poll(sse.count).toBe(1);
    expect((await sse.info()).url).toMatch(new RegExp(`/v1/orgs/${ORG_ID}/events/${EVENT_ID}/overview/live$`));
    await sse.open();
    await page.evaluate(() => ((window as unknown as { __mark: boolean }).__mark = true));

    state.orders = [
      row({ code: 'TK2W6Y3ZAB', buyerName: 'Hoàng Gia Huy', status: 'paid', paidAmount: 0, totalAmount: 0 }),
      ...ORDERS,
    ];
    await sse.message('event_orders_changed');
    await expect(cards(page).nth(0)).toContainText('Hoàng Gia Huy', { timeout: 2_500 });
    await expect(cards(page)).toHaveCount(6);
    expect(await page.evaluate(() => (window as unknown as { __mark?: boolean }).__mark)).toBe(true);
  });

  test('tải lần đầu lỗi → banner "Chưa tải được danh sách Đơn" + "Thử lại"; 401 → đăng nhập', async ({ page }) => {
    const { state } = await openApi(page, { fail: 3 });
    await page.goto(ordersTab);
    const error = page.locator('[data-slot="event-orders-error"]');
    await expect(error).toContainText('Chưa tải được danh sách Đơn', { timeout: 15_000 });
    expect(state.fail).toBe(0);
    await error.getByRole('button', { name: 'Thử lại' }).click();
    await expect(cards(page)).toHaveCount(5);

    state.expireOnList = true;
    await page.goto(`${ordersTab}&trangThai=cho-thanh-toan`);
    await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Xuất CSV (Story 6.3)
// ---------------------------------------------------------------------------------------------------------------

const EXPORT_URL = /\/v1\/orgs\/[^/]+\/events\/[^/]+\/orders\/export(\?|$)/;
const CSV_FILENAME = `don-${SLUG}-20261112-1004.csv`;
const CSV_BYTES = Buffer.from('\uFEFFMã Đơn,Tên người mua\r\nTK8F3Q2AXM,Nguyễn Văn Minh\r\n', 'utf8');

type ExportReply = { status: number; csv?: boolean } | 'abort';

/**
 * API giả của `GET …/orders/export`: mỗi lần gọi lấy câu trả lời kế tiếp trong `replies` (hết thì 200 + CSV). CSV kèm
 * `Content-Disposition` và `Access-Control-Expose-Headers` như api thật; lỗi là JSON. Trả query của từng lần gọi.
 */
async function mockExport(page: Page, replies: (() => ExportReply | Promise<ExportReply>)[] = []): Promise<URLSearchParams[]> {
  const queries: URLSearchParams[] = [];
  const cors = corsHeaders(WEB_ORIGIN);
  await page.route(EXPORT_URL, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    queries.push(new URL(request.url()).searchParams);
    const reply = (await replies.shift()?.()) ?? { status: 200, csv: true };
    if (reply === 'abort') return route.abort('connectionreset');
    if (reply.csv) {
      return route.fulfill({
        status: reply.status,
        headers: {
          ...cors,
          'access-control-expose-headers': 'Content-Disposition',
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="${CSV_FILENAME}"`,
          'cache-control': 'no-store',
        },
        body: CSV_BYTES,
      });
    }
    const error = reply.status === 401 ? unauthenticated() : apiError(reply.status, 'INTERNAL_ERROR');
    return route.fulfill({
      status: error.status,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify(error.body),
    });
  });
  return queries;
}

const exportButton = (page: Page) => page.locator('[data-slot="orders-export-csv"]');
const EXPORT_ERROR = 'Chưa xuất được CSV. Vui lòng thử lại.';

test.describe('tab Đơn: xuất CSV', () => {
  test('AC: lọc "Đã thanh toán" + tìm email trên URL → request mang status=paid và q là email (không theo chữ đang gõ dở); spinner chặn bấm lặp; file don-<slug>-….csv bắt đầu bằng BOM; từ md nút căn phải', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await openApi(page);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const queries = await mockExport(page, [
      async () => {
        await gate;
        return { status: 200, csv: true };
      },
    ]);
    await page.goto(`${ordersTab}&trangThai=da-thanh-toan&tim=minh.nguyen%40vidu.vn`);
    await expect(rows(page)).toHaveCount(1);
    // Chữ đang gõ dở trong ô tìm (chưa gửi) không vào lần xuất.
    await searchBox(page).fill('lan.do@vidu.vn');

    const button = exportButton(page);
    await expect(button).toHaveText('Xuất CSV');
    // Từ md: nút ở hàng công cụ, dưới hàng chip, cùng hàng với ô tìm, căn phải (mép phải trùng mép phải hàng chip).
    const box = (await button.boundingBox())!;
    const chips = (await page.locator('[data-slot="order-filter-chips"]').boundingBox())!;
    const searchForm = (await page.locator('[data-slot="order-search"]').boundingBox())!;
    expect(Math.abs(box.x + box.width - (chips.x + chips.width))).toBeLessThanOrEqual(1);
    expect(box.y).toBeGreaterThanOrEqual(chips.y + chips.height);
    expect(Math.abs(box.y - searchForm.y)).toBeLessThanOrEqual(1);
    // Đang lọc: "Bỏ lọc" nằm trước nút xuất.
    const clear = (await page.locator('[data-slot="orders-clear-filters"]').boundingBox())!;
    expect(clear.x + clear.width).toBeLessThanOrEqual(box.x);

    const download = page.waitForEvent('download');
    await button.click();
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button.locator('[data-slot="button-spinner"]')).toBeVisible();
    await button.click();
    release();
    const file = await download;
    expect(file.suggestedFilename()).toBe(CSV_FILENAME);
    const bytes = await readFile((await file.path())!);
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes.equals(CSV_BYTES)).toBe(true);
    await expect(button).not.toHaveAttribute('aria-busy');
    expect(queries).toHaveLength(1);
    expect(queries[0]!.get('status')).toBe('paid');
    expect(queries[0]!.get('q')).toBe('minh.nguyen@vidu.vn');
    expect([...queries[0]!.keys()].sort()).toEqual(['q', 'status']);
  });

  test('API trả 500 hoặc kết nối đứt → toast lỗi, nút bấm lại được; lần sau tải được file', async ({ page }) => {
    await openApi(page);
    const queries = await mockExport(page, [() => ({ status: 500 }), () => 'abort']);
    await page.goto(ordersTab);
    await expect(cards(page)).toHaveCount(5);
    const button = exportButton(page);

    await button.click();
    await expect(page.getByText(EXPORT_ERROR)).toBeVisible();
    await expect(button).not.toHaveAttribute('aria-busy');
    await expect.poll(() => queries.length).toBe(1);

    await button.click();
    await expect(page.getByText(EXPORT_ERROR)).toHaveCount(2);
    await expect(button).not.toHaveAttribute('aria-busy');

    const download = page.waitForEvent('download');
    await button.click();
    expect((await download).suggestedFilename()).toBe(CSV_FILENAME);
    expect(queries).toHaveLength(3);
    // Không lọc: không gửi status hay q.
    expect(queries.every((q) => q.toString() === '')).toBe(true);
  });

  test('401 → đăng nhập', async ({ page }) => {
    const { state } = await openApi(page);
    await mockExport(page, [
      () => {
        state.signedOut = true;
        return { status: 401 };
      },
    ]);
    await page.goto(`${ordersTab}&trangThai=cho-thanh-toan`);
    await expect(cards(page)).toHaveCount(0);
    await exportButton(page).click();
    await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(base)}`);
  });

  test('dưới md (375px): nút sau ô tìm, đủ vùng chạm; luôn hiện kể cả khi chưa có Đơn; 375px và 320px không cuộn ngang', async ({
    page,
  }) => {
    await openApi(page, { orders: [] });
    await mockExport(page);
    await page.goto(ordersTab);
    await expect(page.locator('[data-slot="empty-state"]')).toContainText('Chưa có Đơn nào.');
    const button = exportButton(page);
    await expect(button).toBeVisible();
    const search = (await page.locator('[data-slot="order-search"]').boundingBox())!;
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(search.y + search.height);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(button).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    const download = page.waitForEvent('download');
    await button.click();
    expect((await download).suggestedFilename()).toBe(CSV_FILENAME);
  });
});
