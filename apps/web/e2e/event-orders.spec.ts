import { readFile } from 'node:fs/promises';

import type { Locator, Page } from '@playwright/test';

import { computed, PAINT_PROPS, systemColor } from './contrast';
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
    // Story 12.3: tay nắm chỉ ở Sheet đáy; Sheet phải giữ góc vuông.
    await expect(sheet(page).locator('[data-slot="sheet-handle"]')).toHaveCount(0);
    await expect(sheet(page)).toHaveCSS('border-top-left-radius', '0px');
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

// ---------------------------------------------------------------------------------------------------------------
// Story 12.10: tab Đơn theo "Mực & Chanh" (DESIGN.md › data-table, filter-chip, pagination, page-size-select,
// button-secondary, button-ghost, input). Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md.
// Preset iPhone SE, Pixel 5 là máy cảm ứng: `(hover: hover)` không khớp nên biến thể `hover:` của Tailwind không áp; đo
// hover trong ngữ cảnh có chuột.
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
    /** Chip bật, nút trang đang xem: sáng `ink` chữ `ink-foreground`; tối `brand-dark` chữ `on-brand`. */
    selected: 'rgb(17, 18, 9)',
    selectedText: 'rgb(243, 245, 234)',
    /** Pill số trên chip bật: sáng `ink-border` chữ `ink-foreground`; tối `on-brand` chữ `brand-dark`. */
    countSelected: 'rgb(43, 46, 34)',
    countSelectedText: 'rgb(243, 245, 234)',
    /** Hover chip tắt: `border` (tối `hover-dark`). */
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
    countSelectedText: 'rgb(210, 255, 63)',
    chipHover: 'rgb(43, 46, 34)',
  },
} as const;
type Look = (typeof LOOK)[keyof typeof LOOK];
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const WIDE = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 640 };
/** 95 Đơn: 10 Đơn mỗi trang → 10 trang, dãy nút có "…". */
const NINETY_FIVE: Row[] = Array.from({ length: 95 }, (_, i) => ({
  ...MANY[i % MANY.length]!,
  code: `TK${String(i + 1).padStart(8, '0')}`,
}));

const box = async (locator: Locator) => (await locator.boundingBox())!;
/** Bo góc đủ làm pill: bán kính ≥ nửa chiều cao. */
const isPill = (locator: Locator) =>
  locator.evaluate(
    (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2,
  );
/** Hairline `shadow-card` (`0 0 0 1px var(--border)`). */
const hairline = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const numeric = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).fontVariantNumeric);
const allChips = (page: Page) => page.locator('[data-slot="order-filter-chip"]');
const chipRow = (page: Page) => page.locator('[data-slot="order-filter-chips"]');

/** Vòng focus chung: 3px, cách 3px, màu `ring` của nền. */
async function expectRing(target: Locator, ring: string) {
  await expect(target).toHaveCSS('outline-style', 'solid');
  await expect(target).toHaveCSS('outline-width', '3px');
  await expect(target).toHaveCSS('outline-offset', '3px');
  await expect(target).toHaveCSS('outline-color', ring);
}

/**
 * Tab qua mọi chip từ chip đầu tới chip cuối, rồi Shift+Tab ngược về chip đầu (WebKit chỉ Tab qua nút khi giữ Option):
 * chip đang focus mang vòng chung; hộp vòng (chip nới 6px mỗi phía) nằm trọn trong khung cuộn của hàng chip (không bị cắt
 * trên, dưới, trái, phải) và không chạm chip bên cạnh. Trả `scrollLeft` của hàng sau lượt xuôi (> 0: có chip phải cuộn mới
 * thấy) và sau lượt ngược (nhỏ hơn: hàng đã cuộn ngược, mép trái được thử).
 */
async function tabThroughChips(
  page: Page,
  browserName: string,
  ring: string,
): Promise<{ forward: number; backward: number }> {
  const alt = browserName === 'webkit' ? 'Alt+' : '';
  const chips = allChips(page);
  const count = await chips.count();
  const expectClear = async (i: number, pass: string) => {
    const chip = chips.nth(i);
    await expect(chip).toBeFocused();
    await expectRing(chip, ring);
    const m = await chip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const f = el.parentElement!.getBoundingClientRect();
      return {
        chip: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
        frame: { left: f.left, right: f.right, top: f.top, bottom: f.bottom },
        prev: el.previousElementSibling?.getBoundingClientRect().right ?? null,
        next: el.nextElementSibling?.getBoundingClientRect().left ?? null,
      };
    });
    const note = `${pass}, chip ${i + 1}`;
    expect(m.chip.left - 6, `${note}: vòng không bị cắt bên trái`).toBeGreaterThanOrEqual(m.frame.left - 0.5);
    expect(m.chip.right + 6, `${note}: vòng không bị cắt bên phải`).toBeLessThanOrEqual(m.frame.right + 0.5);
    expect(m.chip.top - 6, `${note}: vòng không bị cắt ở trên`).toBeGreaterThanOrEqual(m.frame.top - 0.5);
    expect(m.chip.bottom + 6, `${note}: vòng không bị cắt ở dưới`).toBeLessThanOrEqual(m.frame.bottom + 0.5);
    if (m.prev !== null) expect(m.chip.left - 6, `${note}: vòng không chạm chip trước`).toBeGreaterThan(m.prev);
    if (m.next !== null) expect(m.chip.right + 6, `${note}: vòng không chạm chip sau`).toBeLessThan(m.next);
  };
  const scrollLeft = () => chipRow(page).evaluate((el) => el.scrollLeft);

  await chips.first().focus();
  await page.keyboard.press(`${alt}Shift+Tab`);
  await page.keyboard.press(`${alt}Tab`);
  for (let i = 0; i < count; i += 1) {
    if (i > 0) await page.keyboard.press(`${alt}Tab`);
    await expectClear(i, 'Tab');
  }
  const forward = await scrollLeft();
  for (let i = count - 2; i >= 0; i -= 1) {
    await page.keyboard.press(`${alt}Shift+Tab`);
    await expectClear(i, 'Shift+Tab');
  }
  return { forward, backward: await scrollLeft() };
}

/** `button-secondary` cao 44 của hàng công cụ: nền `surface`, viền 1px `border`, pill, không bóng. */
async function expectToolbarSecondary(button: Locator, look: Look) {
  expect((await box(button)).height).toBeCloseTo(44, 0);
  await expect(button).toHaveCSS('background-color', look.surface);
  await expect(button).toHaveCSS('border-top-width', '1px');
  await expect(button).toHaveCSS('border-top-color', look.border);
  await expect(button).toHaveCSS('box-shadow', 'none');
  expect(await isPill(button)).toBe(true);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK[scheme];

  test.describe(`Story 12.10 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('bảng (1280): card surface bo 24 hairline; tiêu đề caption-strong muted không nền; hàng ngăn viền 1px border; ô body-sm 400; Mã code-sm 13px mono; số tiền phải tabular; badge tone theo trạng thái; review-line caption warning', async ({
      page,
    }) => {
      await page.setViewportSize(WIDE);
      await page.clock.install({ time: NOW });
      await openApi(page);
      await page.goto(ordersTab);
      await expect(rows(page)).toHaveCount(5);

      const card = page.locator('[data-slot="orders-tab"]');
      await expect(card).toHaveCSS('background-color', look.surface);
      await expect(card).toHaveCSS('border-top-left-radius', '24px');
      await expect(card).toHaveCSS('box-shadow', hairline(look.border));

      await expect(table(page).getByRole('columnheader')).toHaveText([
        'Mã Đơn',
        'Người mua',
        'Vé',
        'Số tiền',
        'Trạng thái',
        'Thời gian',
      ]);
      for (const head of await table(page).getByRole('columnheader').all()) {
        await expect(head).toHaveCSS('font-size', '12px');
        await expect(head).toHaveCSS('line-height', '16px');
        await expect(head).toHaveCSS('font-weight', '600');
        await expect(head).toHaveCSS('color', look.muted);
        await expect(head).toHaveCSS('background-color', TRANSPARENT);
      }
      const headRow = table(page).locator('thead tr');
      await expect(headRow).toHaveCSS('background-color', TRANSPARENT);
      await expect(headRow).toHaveCSS('border-bottom-width', '1px');
      await expect(headRow).toHaveCSS('border-bottom-color', look.border);
      for (const index of [0, 1, 2, 3]) {
        await expect(rows(page).nth(index)).toHaveCSS('border-bottom-width', '1px');
        await expect(rows(page).nth(index)).toHaveCSS('border-bottom-color', look.border);
        await expect(rows(page).nth(index)).toHaveCSS('background-color', TRANSPARENT);
      }

      const cells = rows(page).nth(0).getByRole('cell');
      for (const index of [2, 5]) {
        await expect(cells.nth(index)).toHaveCSS('font-size', '14px');
        await expect(cells.nth(index)).toHaveCSS('line-height', '22px');
        await expect(cells.nth(index)).toHaveCSS('font-weight', '400');
      }
      // Tên Người mua giữ nhãn đậm của chỗ gọi; email, SĐT `body-sm` muted.
      await expect(cells.nth(1).getByText('Nguyễn Văn Minh', { exact: true })).toHaveCSS('font-weight', '600');
      for (const line of ['minh.nguyen@vidu.vn', '0912 345 678']) {
        await expect(cells.nth(1).getByText(line, { exact: true })).toHaveCSS('font-size', '14px');
        await expect(cells.nth(1).getByText(line, { exact: true })).toHaveCSS('color', look.muted);
      }

      const code = cells.nth(0).getByRole('button', { name: 'TK8F3Q2AXM' });
      await expect(code).toHaveAttribute('aria-haspopup', 'dialog');
      await expect(code).toHaveClass(/font-mono/);
      await expect(code).toHaveCSS('font-size', '13px');
      await expect(code).toHaveCSS('font-weight', '500');
      expect(await code.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/monospace/);
      expect(await numeric(code)).toContain('tabular-nums');

      await expect(cells.nth(3)).toHaveText('700.000đ');
      await expect(cells.nth(3)).toHaveCSS('text-align', 'right');
      expect(await numeric(cells.nth(3))).toContain('tabular-nums');
      await expect(table(page).getByRole('columnheader', { name: 'Số tiền' })).toHaveCSS('text-align', 'right');

      // Tone badge theo `ORDER_STATUS_BADGE`: Đã thanh toán success, Cần xử lý danger, Hết hạn neutral.
      const badgeOf = (index: number) => rows(page).nth(index).locator('[data-slot="status-badge"]');
      await expect(badgeOf(0)).toHaveAttribute('data-tone', 'success');
      await expect(badgeOf(1)).toHaveAttribute('data-tone', 'danger');
      await expect(badgeOf(4)).toHaveAttribute('data-tone', 'neutral');

      const lines = table(page).locator('[data-slot="review-line"]');
      await expect(lines).toHaveText(['Lệch số tiền · nhận 250.000đ / Đơn 300.000đ', 'Thanh toán trùng']);
      for (const line of await lines.all()) {
        await expect(line).toHaveCSS('font-size', '12px');
        await expect(line).toHaveCSS('line-height', '18px');
        await expect(line).toHaveCSS('font-weight', '500');
        await expect(line).toHaveCSS('color', look.warning);
      }
      // Dòng phụ nằm dưới badge.
      const badgeBox = await box(badgeOf(1));
      expect((await box(lines.nth(0))).y).toBeGreaterThanOrEqual(badgeBox.y + badgeBox.height);
    });

    test('chip (1280): pill 40, padding 0 10, label, cách nhau 8; tắt sunken chữ text; bật nền chọn 700 có tích 16 trước nhãn; pill số 20, caption-strong tabular (0 trên chip tắt nét 400, trên chip bật giữ đậm)', async ({
      page,
    }) => {
      await page.setViewportSize(WIDE);
      await openApi(page);
      await page.goto(`${ordersTab}&trangThai=cho-thanh-toan`);
      await expect(chip(page, 'Chờ thanh toán')).toHaveAttribute('aria-pressed', 'true');
      const counts = page.locator('[data-slot="order-filter-chip-count"]');
      await expect(counts).toHaveText(['5', '3', '0', '2', '1', '0', '0']);

      const chips = allChips(page);
      await expect(chips).toHaveCount(7);
      for (const [index, item] of (await chips.all()).entries()) {
        const itemBox = await box(item);
        expect(itemBox.height, `chip ${index + 1} cao 40`).toBeCloseTo(40, 0);
        expect(await isPill(item)).toBe(true);
        await expect(item).toHaveCSS('padding-left', '10px');
        await expect(item).toHaveCSS('padding-right', '10px');
        await expect(item).toHaveCSS('font-size', '14px');
        if (index > 0) {
          const before = await box(chips.nth(index - 1));
          if (Math.abs(before.y - itemBox.y) < 1) expect(itemBox.x - (before.x + before.width)).toBeCloseTo(8, 0);
        }
      }

      const off = chip(page, 'Đã thanh toán');
      await expect(off).toHaveAttribute('aria-pressed', 'false');
      await expect(off).toHaveCSS('background-color', look.sunken);
      await expect(off).toHaveCSS('color', look.text);
      await expect(off).toHaveCSS('font-weight', '600');
      await expect(off.locator('svg')).toHaveCount(0);

      const on = chip(page, 'Chờ thanh toán');
      await expect(on).toHaveCSS('background-color', look.selected);
      await expect(on).toHaveCSS('color', look.selectedText);
      await expect(on).toHaveCSS('font-weight', '700');
      const check = on.locator('svg');
      await expect(check).toHaveAttribute('aria-hidden', 'true');
      const checkBox = await box(check);
      expect(checkBox.width).toBeCloseTo(16, 0);
      expect(checkBox.height).toBeCloseTo(16, 0);
      const labelBox = await box(on.locator('[data-slot="order-filter-chip-label"]'));
      expect(checkBox.x + checkBox.width).toBeLessThanOrEqual(labelBox.x);

      const countOf = (item: Locator) => item.locator('[data-slot="order-filter-chip-count"]');
      const offCount = countOf(off);
      const offCountBox = await box(offCount);
      expect(offCountBox.height).toBeCloseTo(20, 0);
      expect(offCountBox.width).toBeGreaterThanOrEqual(20 - 0.5);
      expect(await isPill(offCount)).toBe(true);
      await expect(offCount).toHaveCSS('padding-left', '6px');
      await expect(offCount).toHaveCSS('padding-right', '6px');
      await expect(offCount).toHaveCSS('font-size', '12px');
      await expect(offCount).toHaveCSS('font-weight', '600');
      await expect(offCount).toHaveCSS('background-color', look.surface);
      await expect(offCount).toHaveCSS('color', look.muted);
      expect(await numeric(offCount)).toContain('tabular-nums');
      // Số 0 trên chip tắt: nét 400.
      await expect(countOf(chip(page, 'Đã hủy'))).toHaveText('0');
      await expect(countOf(chip(page, 'Đã hủy'))).toHaveCSS('font-weight', '400');
      // Trên chip bật (kể cả số 0): nền và chữ của chip chọn, giữ đậm.
      const onCount = countOf(on);
      await expect(onCount).toHaveText('0');
      await expect(onCount).toHaveCSS('background-color', look.countSelected);
      await expect(onCount).toHaveCSS('color', look.countSelectedText);
      await expect(onCount).toHaveCSS('font-weight', '600');
      expect((await box(onCount)).height).toBeCloseTo(20, 0);
    });

    test('chip dưới md (390, 320): một hàng cuộn ngang tới mép card, cao 44; Tab tới mọi chip rồi Shift+Tab ngược về đầu, vòng focus không bị cắt và không chạm chip bên cạnh; trang không cuộn ngang', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(PHONE);
      await openApi(page);
      await page.goto(ordersTab);
      await expect(cards(page)).toHaveCount(5);
      for (const size of [PHONE, NARROW]) {
        await page.setViewportSize(size);
        await chipRow(page).evaluate((el) => el.scrollTo({ left: 0 }));
        const row = chipRow(page);
        await expect(row).toHaveCSS('flex-wrap', 'nowrap');
        await expect(row).toHaveCSS('overflow-x', 'auto');
        const frame = await box(row);
        const card = await box(page.locator('[data-slot="orders-tab"]'));
        expect(frame.x, `${size.width}: hàng chip chạy tới mép trái card`).toBeCloseTo(card.x, 0);
        expect(frame.x + frame.width, `${size.width}: tới mép phải card`).toBeCloseTo(card.x + card.width, 0);
        expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
        for (const item of await allChips(page).all()) expect((await box(item)).height).toBeCloseTo(44, 0);
        const scrolled = await tabThroughChips(page, browserName, look.ring);
        expect(scrolled.forward, `${size.width}: chip cuối phải cuộn mới thấy`).toBeGreaterThan(0);
        expect(scrolled.backward, `${size.width}: Shift+Tab cuộn hàng ngược về đầu`).toBeLessThan(scrolled.forward);
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      }
    });

    test('hàng công cụ (1280): ô tìm 44 có kính lúp, "Xóa ô tìm" khi có chữ; "Tìm", "Xuất CSV" button-secondary 44; "Bỏ lọc" button-ghost 44 chỉ khi đang lọc; Tab qua chip, ô tìm, nút theo thứ tự như code', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(WIDE);
      await openApi(page);
      await page.goto(ordersTab);
      await expect(rows(page)).toHaveCount(5);

      const input = searchBox(page);
      expect((await box(input)).height).toBeCloseTo(44, 0);
      await expect(input).toHaveCSS('background-color', look.surface);
      await expect(input).toHaveCSS('border-top-color', look.inputBorder);
      await expect(input).toHaveCSS('font-size', '16px');
      const lens = page.locator('[data-slot="order-search"] svg').first();
      await expect(lens).toHaveAttribute('aria-hidden', 'true');
      const lensBox = await box(lens);
      const inputBox = await box(input);
      expect(lensBox.x).toBeGreaterThan(inputBox.x);
      expect(lensBox.x + lensBox.width).toBeLessThan(inputBox.x + 44);
      await expect(page.getByRole('button', { name: 'Xóa ô tìm' })).toHaveCount(0);
      await input.fill('TK8F3Q2AXM');
      const clear = page.getByRole('button', { name: 'Xóa ô tìm' });
      await expect(clear).toBeVisible();
      expect((await box(clear)).width).toBeCloseTo(44, 0);

      await expectToolbarSecondary(page.getByRole('button', { name: 'Tìm', exact: true }), look);
      await expectToolbarSecondary(page.locator('[data-slot="orders-export-csv"]'), look);
      await expect(page.locator('[data-slot="orders-clear-filters"]')).toHaveCount(0);

      await chip(page, 'Đã thanh toán').click();
      const reset = page.locator('[data-slot="orders-clear-filters"]');
      await expect(reset).toHaveText('Bỏ lọc');
      expect((await box(reset)).height).toBeCloseTo(44, 0);
      await expect(reset).toHaveCSS('background-color', TRANSPARENT);
      await expect(reset).toHaveCSS('color', look.text);
      expect(await isPill(reset)).toBe(true);

      // Thứ tự Tab như code: chip cuối → ô tìm → "Xóa ô tìm" → "Tìm" → "Bỏ lọc" → "Xuất CSV".
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      const order = [
        chip(page, 'Đã hoàn tay'),
        input,
        clear,
        page.getByRole('button', { name: 'Tìm', exact: true }),
        reset,
        page.locator('[data-slot="orders-export-csv"]'),
      ];
      await order[0]!.focus();
      for (const target of order.slice(1)) {
        await page.keyboard.press(`${alt}Tab`);
        await expect(target).toBeFocused();
      }
    });

    test('chân bảng (1280, trang giữa): hairline, padding 12×20; range body-sm muted; "Mỗi trang" caption muted + select 76×40 bo 12 viền input, 16px, chevron 16 muted; nút trang tròn 40 cách 8, trang đang xem nền chọn 700; "…" rộng 24 muted aria-hidden; vòng focus không chạm nút bên cạnh', async ({
      page,
      browserName,
    }) => {
      await page.setViewportSize(WIDE);
      await openApi(page, { orders: NINETY_FIVE });
      await page.goto(`${ordersTab}&moiTrang=10&trang=5`);
      await expect(rows(page)).toHaveCount(10);
      const foot = pager(page);
      await expect(foot.locator('li')).toHaveText(['', '1', '…', '4', '5', '6', '…', '10', 'Trang 5/10', '']);

      await expect(foot).toHaveCSS('border-top-width', '1px');
      await expect(foot).toHaveCSS('border-top-color', look.border);
      for (const side of ['top', 'bottom']) await expect(foot).toHaveCSS(`padding-${side}`, '12px');
      for (const side of ['left', 'right']) await expect(foot).toHaveCSS(`padding-${side}`, '20px');

      const range = foot.locator('[data-slot="pagination-range"]');
      await expect(range).toHaveText('Hiển thị 41–50 trong 95 Đơn');
      await expect(range).toHaveCSS('font-size', '14px');
      await expect(range).toHaveCSS('font-weight', '400');
      await expect(range).toHaveCSS('color', look.muted);
      expect(await numeric(range)).toContain('tabular-nums');

      const label = foot.getByText('Mỗi trang', { exact: true });
      await expect(label).toHaveCSS('font-size', '12px');
      await expect(label).toHaveCSS('line-height', '18px');
      await expect(label).toHaveCSS('font-weight', '500');
      await expect(label).toHaveCSS('color', look.muted);
      const size = foot.getByLabel('Mỗi trang');
      await expect(size).toHaveAttribute('data-slot', 'pagination-size');
      await expect(size.locator('option')).toHaveText(['10', '20', '50']);
      await expect(size).toHaveValue('10');
      const sizeBox = await box(size);
      expect(sizeBox.width).toBeCloseTo(76, 0);
      expect(sizeBox.height).toBeCloseTo(40, 0);
      await expect(size).toHaveCSS('appearance', 'none');
      await expect(size).toHaveCSS('background-color', look.surface);
      await expect(size).toHaveCSS('border-top-width', '1px');
      await expect(size).toHaveCSS('border-top-color', look.inputBorder);
      await expect(size).toHaveCSS('border-top-left-radius', '12px');
      await expect(size).toHaveCSS('font-size', '16px');
      expect(await numeric(size)).toContain('tabular-nums');
      expect((await box(label)).x + (await box(label)).width).toBeLessThanOrEqual(sizeBox.x);
      const chevron = size.locator('xpath=following-sibling::*[local-name()="svg"]');
      await expect(chevron).toHaveAttribute('aria-hidden', 'true');
      await expect(chevron).toHaveCSS('pointer-events', 'none');
      await expect(chevron).toHaveCSS('color', look.muted);
      // `elementFromPoint` đo theo khung nhìn: cuộn chân bảng vào tầm nhìn rồi đo lại.
      await size.scrollIntoViewIfNeeded();
      const chevronBox = await box(chevron);
      const shown = await box(size);
      expect(chevronBox.width).toBeCloseTo(16, 0);
      expect(chevronBox.x).toBeGreaterThan(shown.x + shown.width / 2);
      expect(chevronBox.x + chevronBox.width).toBeLessThanOrEqual(shown.x + shown.width - 8);
      expect(chevronBox.y + chevronBox.height / 2).toBeCloseTo(shown.y + shown.height / 2, 0);
      // Chevron không nhận chuột: bấm lên nó là bấm ô chọn.
      expect(
        await page.evaluate(
          ([x, y]) => (document.elementFromPoint(x!, y!) as HTMLElement | null)?.dataset.slot ?? null,
          [chevronBox.x + chevronBox.width / 2, chevronBox.y + chevronBox.height / 2],
        ),
      ).toBe('pagination-size');

      const buttons = foot.getByRole('button');
      await expect(buttons).toHaveCount(7);
      for (const button of await buttons.all()) {
        const b = await box(button);
        expect(b.width).toBeCloseTo(40, 0);
        expect(b.height).toBeCloseTo(40, 0);
        expect(await isPill(button)).toBe(true);
        await expect(button).toHaveCSS('border-top-width', '1px');
        await expect(button).toHaveCSS('font-size', '14px');
        expect(await numeric(button)).toContain('tabular-nums');
      }
      const other = foot.getByRole('button', { name: 'Trang 4' });
      await expect(other).toHaveCSS('background-color', look.surface);
      await expect(other).toHaveCSS('border-top-color', look.border);
      await expect(other).toHaveCSS('color', look.text);
      await expect(other).toHaveCSS('font-weight', '600');
      const current = foot.getByRole('button', { name: 'Trang 5' });
      await expect(current).toHaveAttribute('aria-current', 'page');
      await expect(current).toHaveCSS('background-color', look.selected);
      await expect(current).toHaveCSS('border-top-color', look.selected);
      await expect(current).toHaveCSS('color', look.selectedText);
      await expect(current).toHaveCSS('font-weight', '700');
      for (const name of ['Trang trước', 'Trang sau']) {
        await expect(foot.getByRole('button', { name })).toBeEnabled();
        await expect(foot.getByRole('button', { name })).toHaveCSS('opacity', '1');
      }
      // Nút cạnh nhau (không có "…" xen giữa) cách 8.
      const items = foot.locator('li');
      for (const [a, b] of [
        [3, 4],
        [4, 5],
      ] as const) {
        const left = await box(items.nth(a));
        const right = await box(items.nth(b));
        expect(right.x - (left.x + left.width)).toBeCloseTo(8, 0);
      }
      const gap = foot.locator('li[aria-hidden="true"]');
      await expect(gap).toHaveCount(2);
      expect((await box(gap.first())).width).toBeCloseTo(24, 0);
      await expect(gap.first()).toHaveCSS('color', look.muted);

      // Focus bằng bàn phím: vòng chung, hộp vòng không chạm nút bên cạnh.
      const alt = browserName === 'webkit' ? 'Alt+' : '';
      await other.focus();
      await page.keyboard.press(`${alt}Shift+Tab`);
      await page.keyboard.press(`${alt}Tab`);
      await expect(other).toBeFocused();
      await expectRing(other, look.ring);
      await page.keyboard.press(`${alt}Tab`);
      await expect(current).toBeFocused();
      await expectRing(current, look.ring);
      const four = await box(other);
      const five = await box(current);
      const six = await box(foot.getByRole('button', { name: 'Trang 6' }));
      expect(five.x - 6).toBeGreaterThan(four.x + four.width);
      expect(five.x + five.width + 6).toBeLessThan(six.x);

      // Trang đầu: nút trước mờ .4, vẫn giữ chỗ 40.
      await foot.getByRole('button', { name: 'Trang 1', exact: true }).click();
      await expect(foot.getByRole('button', { name: 'Trang 1', exact: true })).toHaveAttribute('aria-current', 'page');
      const previous = foot.getByRole('button', { name: 'Trang trước' });
      await expect(previous).toBeDisabled();
      await expect(previous).toHaveCSS('opacity', '0.4');
      expect((await box(previous)).width).toBeCloseTo(40, 0);
      // Trang cuối: nút sau như vậy.
      await foot.getByRole('button', { name: 'Trang 10' }).click();
      const next = foot.getByRole('button', { name: 'Trang sau' });
      await expect(next).toBeDisabled();
      await expect(next).toHaveCSS('opacity', '0.4');
      expect((await box(next)).width).toBeCloseTo(40, 0);
    });

    test('số trang 4 chữ số (10.000 Đơn, 10 mỗi trang): nút "1.000" nở thành pill cao 40, chữ nằm trong viền; nút 1–3 chữ số (kể cả trang đang xem đậm) vẫn tròn 40×40', async ({
      page,
    }) => {
      await page.setViewportSize(WIDE);
      const many: Row[] = Array.from({ length: 10_000 }, (_, i) => ({
        ...MANY[i % MANY.length]!,
        code: `TK${String(i + 1).padStart(8, '0')}`,
      }));
      await openApi(page, { orders: many });
      for (const current of [999, 1000]) {
        await page.goto(`${ordersTab}&moiTrang=10&trang=${current}`);
        await expect(rows(page)).toHaveCount(10);
        const foot = pager(page);
        await expect(foot.getByRole('button', { name: `Trang ${current}`, exact: true })).toHaveAttribute(
          'aria-current',
          'page',
        );
        const long = foot.getByRole('button', { name: 'Trang 1000', exact: true });
        await expect(long).toHaveText('1.000');
        const fit = await long.evaluate((el) => {
          const b = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const t = range.getBoundingClientRect();
          return { height: b.height, inside: t.left >= b.left + 1 && t.right <= b.right - 1, width: b.width };
        });
        expect(fit.height, `trang ${current}: "1.000" cao 40`).toBeCloseTo(40, 0);
        expect(fit.inside, `trang ${current}: chữ "1.000" nằm trong viền`).toBe(true);
        expect(fit.width).toBeGreaterThanOrEqual(40);
        expect(await isPill(long)).toBe(true);
        for (const name of ['Trang trước', 'Trang 1', 'Trang 996', 'Trang 997', 'Trang 998', 'Trang 999']) {
          const button = foot.getByRole('button', { name, exact: true });
          if ((await button.count()) === 0) continue;
          const b = await box(button);
          expect(b.width, `trang ${current}: ${name} rộng 40`).toBeCloseTo(40, 0);
          expect(b.height, `trang ${current}: ${name} cao 40`).toBeCloseTo(40, 0);
        }
      }
    });

    test('dưới md (390): thẻ là nút mở Sheet; dòng phụ Cần xử lý caption warning; chân "Trang k/N" label tabular thay dãy số', async ({
      page,
    }) => {
      await page.setViewportSize(PHONE);
      await openApi(page, { orders: [...ORDERS, ...MANY] });
      await page.goto(ordersTab);
      await expect(cards(page)).toHaveCount(20);
      const card = cards(page).nth(1);
      await expect(card).toHaveRole('button');
      await expect(card).toHaveAttribute('aria-haspopup', 'dialog');
      const line = card.locator('[data-slot="review-line"]');
      await expect(line).toHaveText('Lệch số tiền · nhận 250.000đ / Đơn 300.000đ');
      await expect(line).toHaveCSS('font-size', '12px');
      await expect(line).toHaveCSS('line-height', '18px');
      await expect(line).toHaveCSS('color', look.warning);
      await expect(card.getByText('TK5R8W1CAB', { exact: true })).toHaveClass(/font-mono/);

      const counter = pager(page).locator('li').filter({ hasText: /^Trang \d+\/\d+$/ });
      await expect(counter).toHaveText('Trang 1/3');
      await expect(counter).toBeVisible();
      await expect(counter).toHaveCSS('font-size', '14px');
      await expect(counter).toHaveCSS('font-weight', '600');
      expect(await numeric(counter)).toContain('tabular-nums');
      await expect(pageButtons(page)).toHaveCount(0);

      await card.click();
      await expect(page.getByRole('dialog', { name: 'Đơn TK5R8W1CAB' })).toBeVisible();
    });

    test('trạng thái: chưa có Đơn ("Sao chép link" button-secondary), lọc không khớp ("Bỏ lọc" button-secondary), lỗi (banner danger + "Thử lại"): câu như code', async ({
      page,
    }) => {
      await page.setViewportSize(WIDE);
      const { state } = await openApi(page, { orders: [] });
      await page.goto(ordersTab);
      const empty = page.locator('[data-slot="empty-state"]');
      await expect(empty).toContainText('Chưa có Đơn nào.');
      await expect(empty).toContainText('Gửi link Sự kiện để bắt đầu bán.');
      const copy = empty.getByRole('button', { name: 'Sao chép link' });
      await expect(copy).toHaveCSS('background-color', look.surface);
      await expect(copy).toHaveCSS('border-top-color', look.border);
      await expect(empty.locator('[data-slot="empty-state-tile"]')).toHaveCSS('background-color', look.sunken);

      state.orders = ORDERS;
      await page.goto(`${ordersTab}&trangThai=da-hoan-tay`);
      await expect(empty).toContainText('Không có Đơn nào khớp bộ lọc.');
      const reset = empty.getByRole('button', { name: 'Bỏ lọc' });
      await expect(reset).toHaveCSS('background-color', look.surface);
      await expect(reset).toHaveCSS('border-top-color', look.border);

      state.fail = 3;
      await page.goto(`${ordersTab}&trangThai=het-han`);
      const banner = page.locator('[data-slot="event-orders-error"] [data-slot="status-banner"]');
      await expect(banner).toContainText('Chưa tải được danh sách Đơn', { timeout: 15_000 });
      await expect(banner).toHaveAttribute('data-tone', 'danger');
      await expect(banner.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });
      test.beforeEach(async ({ page }) => {
        // Không chuyển màu: đo nền ngay khi hover, không đọc nhầm màu trước hover.
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      });

      test('hover: hàng bảng không nền; chip tắt nền border (tối hover-dark), chip bật giữ màu; "Tìm", "Xuất CSV", nút trang nền hover; nút trước tắt giữ nền surface', async ({
        page,
      }) => {
        await page.setViewportSize(WIDE);
        await openApi(page, { orders: MANY });
        await page.goto(ordersTab);
        await expect(rows(page)).toHaveCount(20);
        expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(true);

        const row = rows(page).nth(1);
        await row.getByRole('cell').nth(2).hover();
        await expect(row).toHaveCSS('background-color', TRANSPARENT);
        await expect(page.getByRole('dialog')).toHaveCount(0);

        const off = chip(page, 'Đã thanh toán');
        await off.hover();
        await expect(off).toHaveCSS('background-color', look.chipHover);
        const on = chip(page, 'Tất cả');
        await on.hover();
        await expect(on).toHaveCSS('background-color', look.selected);

        const secondaries = [
          page.getByRole('button', { name: 'Tìm', exact: true }),
          page.locator('[data-slot="orders-export-csv"]'),
        ];
        for (const button of secondaries) {
          await button.hover();
          await expect(button).toHaveCSS('background-color', look.hover);
        }

        const two = pager(page).getByRole('button', { name: 'Trang 2' });
        await two.hover();
        await expect(two).toHaveCSS('background-color', look.hover);
        const previous = pager(page).getByRole('button', { name: 'Trang trước' });
        await expect(previous).toBeDisabled();
        await previous.hover({ force: true });
        await expect(previous).toHaveCSS('background-color', look.surface);
      });
    });
  });
}

// Story 12.14-a: mô tả của Sheet Đơn (`SheetDescription`, tên Người mua) đổi tên lớp `text-meta` → `text-body-sm`, giữ
// 14/22/400 muted.
const MUTED_1214A = { light: 'rgb(92, 94, 82)', dark: 'rgb(166, 170, 151)' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Sheet Đơn: dòng mô tả (tên Người mua) body-sm 14/22/400 muted', async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await openApi(page);
      await page.goto(ordersTab);
      await rows(page).nth(2).getByRole('button', { name: 'TK7M2P9XAB' }).click();
      const dialog = page.getByRole('dialog', { name: 'Đơn TK7M2P9XAB' });
      await expect(dialog).toBeVisible();
      const description = sheet(page).locator('[data-slot="sheet-description"]');
      await expect(description).toHaveText('Đỗ Thị Lan');
      await expect(description).toHaveCSS('font-size', '14px');
      await expect(description).toHaveCSS('line-height', '22px');
      await expect(description).toHaveCSS('font-weight', '400');
      await expect(description).toHaveCSS('color', MUTED_1214A[scheme]);
    });
  });
}

// Story 12.14-b: `forced-colors` (Chromium) ở tab Đơn. Nền chip bị ép về `Canvas` (trùng nền trang) nên mọi chip có
// viền `CanvasText` 1px; chip bật và pill số của nó nền `Highlight` chữ `HighlightText`; trang đang xem của
// `pagination` nền `Highlight` chữ `HighlightText`. Chế độ thường trước và sau như cũ.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('forced-colors: chip có viền CanvasText, chip bật và pill số nền Highlight chữ HighlightText; trang đang xem Highlight; chế độ thường như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize(WIDE);
      await openApi(page, { orders: NINETY_FIVE });
      await page.goto(`${ordersTab}&moiTrang=10&trang=5`);
      await expect(rows(page)).toHaveCount(10);
      const on = chip(page, 'Tất cả');
      const off = chip(page, 'Đã thanh toán');
      await expect(on).toHaveAttribute('aria-pressed', 'true');
      await expect(off).toHaveAttribute('aria-pressed', 'false');
      const onCount = on.locator('[data-slot="order-filter-chip-count"]');
      const current = pager(page).getByRole('button', { name: 'Trang 5' });
      const other = pager(page).getByRole('button', { name: 'Trang 4' });
      await expect(current).toHaveAttribute('aria-current', 'page');
      const targets = [on, off, onCount, current, other];
      const snapshot = () => Promise.all(targets.map((target) => computed(target, PAINT_PROPS)));
      const before = await snapshot();
      // Chế độ thường: chip không viền.
      expect(before[0]!['border-top-width']).toBe('0px');
      expect(before[1]!['border-top-width']).toBe('0px');

      await page.emulateMedia({ forcedColors: 'active' });
      const highlight = await systemColor(page, 'Highlight');
      const highlightText = await systemColor(page, 'HighlightText');
      const canvasText = await systemColor(page, 'CanvasText');
      for (const item of [on, off]) {
        await expect(item).toHaveCSS('border-top-style', 'solid');
        await expect(item).toHaveCSS('border-top-width', '1px');
        await expect(item).toHaveCSS('border-top-color', canvasText);
      }
      for (const item of [on, onCount, current]) {
        await expect(item).toHaveCSS('background-color', highlight);
        await expect(item).toHaveCSS('color', highlightText);
      }
      for (const item of [off, other]) await expect(item).not.toHaveCSS('background-color', highlight);

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await snapshot()).toEqual(before);
    });
  });
}

// Story 12.14-c: chuyển động ở tab Đơn. `Sheet` Đơn (< md, mở bằng thẻ): mở 250ms, đóng 200ms, lớp phủ 200ms, nội dung giữ
// easing `ease-in-out` riêng; giảm chuyển động thì không animation. Hover chip lọc và nút trang, tab: transition 150ms
// `ease-out` (`--default-transition-timing-function`), hover thì transition thật sự chạy (sự kiện `transitionrun`).
const EASE_OUT_1214C = 'cubic-bezier(0, 0, 0.2, 1)';

/**
 * Theo dõi lúc Sheet đóng: khi nội dung đổi `data-state` sang `closed` (còn trong DOM cho animation ra), ghi tên và thời
 * lượng animation của nội dung và lớp phủ, hoặc "gỡ" nếu phần tử đã rời DOM ngay lúc đó.
 */
async function watchSheetClose(page: Page): Promise<void> {
  await sheet(page).evaluate((content) => {
    const overlay = document.querySelector('[data-slot="sheet-overlay"]')!;
    const record: (Record<string, string> | 'gỡ')[] = [];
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
    Object.assign(window, { __sheetClose: record });
  });
}

/** Hover `target`: transition 150ms `ease-out` bắt đầu chạy cho `property`. */
async function expectHoverTransition1214c(page: Page, target: Locator, property: string) {
  await expect(target).toHaveCSS('transition-timing-function', EASE_OUT_1214C);
  await expect(target).toHaveCSS('transition-duration', '0.15s');
  await target.evaluate((el) => {
    const runs: string[] = [];
    el.addEventListener('transitionrun', (event) => runs.push((event as TransitionEvent).propertyName));
    Object.assign(window, { __runs: runs });
  });
  await target.hover();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __runs: string[] }).__runs)).toContain(property);
  await page.mouse.move(0, 0);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Sheet Đơn (390): mở 250ms, đóng 200ms, lớp phủ 200ms, nội dung ease-in-out; reduce: không animation, đóng là gỡ ngay', async ({
      page,
    }) => {
      await page.setViewportSize(PHONE);
      await openApi(page);
      await page.goto(ordersTab);
      await cards(page).nth(2).click();
      await expect(page.getByRole('dialog', { name: 'Đơn TK7M2P9XAB' })).toBeVisible();
      const overlay = page.locator('[data-slot="sheet-overlay"]');
      await expect(sheet(page)).toHaveCSS('animation-name', 'enter');
      await expect(sheet(page)).toHaveCSS('animation-duration', '0.25s');
      await expect(sheet(page)).toHaveCSS('transition-timing-function', 'cubic-bezier(0.4, 0, 0.2, 1)');
      await expect(overlay).toHaveCSS('animation-name', 'enter');
      await expect(overlay).toHaveCSS('animation-duration', '0.2s');

      await watchSheetClose(page);
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __sheetClose: unknown }).__sheetClose)).toEqual([
        { name: 'exit', duration: '0.2s' },
        { name: 'exit', duration: '0.2s' },
      ]);

      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await cards(page).nth(2).click();
      await expect(page.getByRole('dialog', { name: 'Đơn TK7M2P9XAB' })).toBeVisible();
      await expect(sheet(page)).toHaveCSS('animation-name', 'none');
      await expect(overlay).toHaveCSS('animation-name', 'none');
      expect(await sheet(page).evaluate((el) => el.getAnimations().length)).toBe(0);
      await watchSheetClose(page);
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
      const closed = await page.evaluate(() => (window as unknown as { __sheetClose: unknown }).__sheetClose);
      expect(closed).toEqual(['gỡ', 'gỡ']);
    });

    test.describe('chuột', () => {
      test.use({ isMobile: false, hasTouch: false });

      test('hover chip lọc tắt, nút trang: transition nền 150ms ease-out chạy; tab Sự kiện: transition màu 150ms ease-out', async ({
        page,
      }) => {
        await page.setViewportSize(WIDE);
        await openApi(page, { orders: NINETY_FIVE });
        await page.goto(`${ordersTab}&moiTrang=10`);
        await expect(rows(page)).toHaveCount(10);

        await expectHoverTransition1214c(page, chip(page, 'Đã thanh toán'), 'background-color');
        const nextPage = pager(page).getByRole('button', { name: 'Trang 2' });
        await expectHoverTransition1214c(page, nextPage, 'background-color');
        const tab = page.getByRole('tab', { name: 'Tổng quan' });
        await expect(tab).toHaveAttribute('aria-selected', 'false');
        await expect(tab).toHaveCSS('transition-timing-function', EASE_OUT_1214C);
        await expect(tab).toHaveCSS('transition-duration', '0.15s');
      });
    });
  });
}
