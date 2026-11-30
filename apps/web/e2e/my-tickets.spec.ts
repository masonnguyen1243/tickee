import type { Locator, Page, Route } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, corsHeaders, EMAIL, me, mockIdentityApi, WEB_ORIGIN, type Reply } from './identity-mock';
import { fakeEventSource, setVisibility } from './live-mock';
import { expectQrImageEncodes } from './qr-image';
import { recordWakeLock } from './wake-lock-mock';

/*
 * Story 3.9: "Vé của tôi" (`/tickets`) và Chi tiết Vé (`/tickets/:ticketId`); hai tab "Sắp diễn ra" / "Đã kết thúc" (spec
 * Vé của tôi: ngày mua và giao diện); thẻ theo Sự kiện, mỗi Đơn một khối có ô lịch là ngày mua (spec Vé của tôi: thẻ theo
 * Sự kiện, ô lịch là ngày mua). API (`/v1/me/tickets`, `/:ticketId`, `/live`, tạo lại link) giả bằng `page.route`; luồng
 * SSE giả bằng `EventSource` điều khiển được (`live-mock.ts`). Ca full-stack (stream thật, cách ly hai Người mua, IPN →
 * tín hiệu) ở test tích hợp api `test/ordering/my-tickets.test.ts`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORGANIZER = { name: 'CLB Chạy Bộ Phố Cổ', contactPhone: '0901234567', contactEmail: 'lienhe@clbchaybo.vn' };
const EVENT = {
  name: 'Giải chạy Hồ Gươm mùa thu 2026',
  startsAt: '2099-11-15T07:00:00+07:00',
  endsAt: '2099-11-15T11:30:00+07:00',
  venue: 'Hồ Hoàn Kiếm, Hà Nội',
};
const CODE = 'TK8F3Q2AXM';
const PENDING_CODE = 'TK7M2P9XAB';
const OTHER_CODE = 'TK5NQ8RZ2C';
const HISTORY_CODE = 'TK2HQ7MZ9W';
const HISTORY_OTHER_CODE = 'TK6RV3NB8D';
const HISTORY_THIRD_CODE = 'TK3RST9VWX';
/** 12:30 30/11/2026 giờ Việt Nam. */
const PURCHASED_AT = '2026-11-30T05:30:00.000Z';
const HOLDER = 'Nguyễn Văn An';

const ticketId = (n: number) => `019a3b2c-0b00-7abc-8def-${String(n).padStart(12, '0')}`;
/** Id Sự kiện giả (uuid v7): `EVENT` là Sự kiện 1, Sự kiện lịch sử mặc định là Sự kiện 50. */
const eventId = (n: number) => `019a3b2c-0e00-7abc-8def-${String(n).padStart(12, '0')}`;
const EVENT_ID = eventId(1);
const HISTORY_EVENT_ID = eventId(50);
const ticketQr = (n: number) => `t1.${ticketId(n)}.${String(n).padStart(43, 'q')}`;
/** Token giả 22 ký tự base64url, phiên bản `v` của link Vé `n`. */
const shareToken = (n: number, v = 1) => `share${v}${String(n).padStart(16, 'S')}`;

function activeTicket(n: number, patch: Record<string, unknown> = {}) {
  return {
    id: ticketId(n),
    eventId: EVENT_ID,
    event: EVENT,
    ticketTypeName: 'Vé VIP',
    seq: n,
    count: 2,
    orderCode: CODE,
    status: 'valid',
    purchasedAt: PURCHASED_AT,
    free: false,
    ...patch,
  };
}

function pendingOrder(code: string, patch: Record<string, unknown> = {}) {
  return {
    code,
    buyerStatus: 'awaiting_payment',
    event: {
      name: 'Workshop Pha chế Cà phê Mộc',
      startsAt: '2099-11-30T09:00:00+07:00',
      endsAt: '2099-11-30T11:00:00+07:00',
      venue: null,
      ended: false,
    },
    items: [{ name: 'Vé thường', quantity: 2 }],
    totalAmount: 400_000,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    organizer: ORGANIZER,
    ...patch,
  };
}

function historyTicket(n: number, patch: Record<string, unknown> = {}) {
  return {
    id: ticketId(n),
    eventId: HISTORY_EVENT_ID,
    eventName: 'Giải Pickleball Mùa hè',
    eventStartsAt: '2026-06-15T07:00:00+07:00',
    eventEndsAt: '2026-06-16T17:00:00+07:00',
    ticketTypeName: 'Đơn nam',
    seq: 1,
    count: 1,
    attended: true,
    orderCode: HISTORY_CODE,
    purchasedAt: '2026-06-01T01:00:00.000Z',
    free: false,
    ...patch,
  };
}

type View = { active: unknown[]; pending: unknown[]; history: unknown[] };
const emptyView = (): View => ({ active: [], pending: [], history: [] });

function ticketDetail(patch: Record<string, unknown> = {}) {
  return {
    id: ticketId(1),
    event: EVENT,
    ticketTypeName: 'Vé VIP',
    seq: 1,
    count: 2,
    holderName: HOLDER,
    status: 'valid',
    attended: false,
    eventCancelled: false,
    refundPending: false,
    refundRecorded: false,
    ended: false,
    qr: ticketQr(1),
    shareToken: shareToken(1),
    organizer: ORGANIZER,
    receipt: {
      orderCode: CODE,
      items: [{ name: 'Vé VIP', unitPrice: 300_000, quantity: 2, amount: 600_000 }],
      totalAmount: 600_000,
      paidAt: '2026-11-10T03:04:00.000Z',
    },
    ...patch,
  };
}

const cors = corsHeaders(WEB_ORIGIN);
const reply = (route: Route, r: Reply) =>
  route.fulfill({
    status: r.status,
    headers: { ...cors, 'content-type': 'application/json' },
    body: r.body === undefined ? '' : JSON.stringify(r.body),
  });

type Held = { until: Promise<void> };

/**
 * Đã đăng nhập; `GET /me/tickets` trả `state.view` kèm `serverNow` = giờ thật + `state.serverOffsetMs` (ghi giờ từng lần
 * gọi; `state.hold` giữ lần gọi lại); `GET /me/tickets/:id` trả `state.detail`; SSE `/me/tickets/live` 503 (không
 * realtime) trừ khi dùng `fakeEventSource`; `POST /me/tickets/:id/share-link` tăng phiên bản link.
 */
async function mockMyTickets(page: Page) {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const state = {
    view: emptyView(),
    serverOffsetMs: 0,
    hold: null as Held | null,
    detail: ticketDetail() as Record<string, unknown> | Reply,
    version: 1,
    lists: [] as number[],
    details: 0,
    lives: [] as string[],
    /** Số lần tải danh sách / Chi tiết Vé kế tiếp trả `500` (đếm lùi); `failedDetails`: số lần Chi tiết Vé đã trả `500`. */
    failLists: 0,
    failDetails: 0,
    failedDetails: 0,
  };
  await page.route(
    (url) => /\/v1\/me\/tickets(\/|$)/.test(url.pathname),
    async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const url = new URL(request.url());
      const rest = url.pathname.replace(/^.*\/v1\/me\/tickets/, '');
      if (rest === '' || rest === '/') {
        state.lists.push(Date.now());
        if (state.failLists > 0) {
          state.failLists -= 1;
          return reply(route, apiError(500, 'INTERNAL_ERROR'));
        }
        const held = state.hold;
        if (held) await held.until;
        const serverNow = new Date(Date.now() + state.serverOffsetMs).toISOString();
        return reply(route, { status: 200, body: { serverNow, ...state.view } }).catch(() => undefined);
      }
      if (rest === '/live') {
        state.lives.push(url.search);
        return reply(route, apiError(503, 'SERVICE_UNAVAILABLE'));
      }
      if (rest.endsWith('/share-link')) {
        state.version += 1;
        return reply(route, { status: 200, body: { shareToken: shareToken(1, state.version) } });
      }
      state.details += 1;
      if (state.failDetails > 0) {
        state.failDetails -= 1;
        state.failedDetails += 1;
        return reply(route, apiError(500, 'INTERNAL_ERROR'));
      }
      const detail = state.detail;
      if (typeof detail.status === 'number') return reply(route, detail as Reply);
      const body = detail as Record<string, unknown>;
      return reply(route, { status: 200, body: { ...body, shareToken: body.shareToken === null ? null : shareToken(1, state.version) } });
    },
  );
  return state;
}

/** Thay `navigator.share` để ghi lại nội dung chia sẻ. */
async function recordWebShare(page: Page): Promise<() => Promise<ShareData[]>> {
  await page.addInitScript(() => {
    const calls: ShareData[] = [];
    (window as unknown as { __shared: ShareData[] }).__shared = calls;
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        calls.push(data);
        return Promise.resolve();
      },
    });
  });
  return () => page.evaluate(() => (window as unknown as { __shared: ShareData[] }).__shared);
}

const main = (page: Page) => page.locator('main');
const rows = (page: Page) => page.locator('[data-slot="ticket-row"]');
const cards = (page: Page) => page.locator('[data-slot="order-card"]');
const eventCards = (page: Page) => page.locator('[data-slot="ticket-event-card"]');
/** Khối Đơn bên trong thẻ Sự kiện. */
const orderBlocks = (scope: Page | Locator) => scope.locator('[data-slot="ticket-order"]');
const sectionHeadings = (page: Page) => main(page).getByRole('heading', { level: 2 });
const tab = (page: Page, name: 'Sắp diễn ra' | 'Đã kết thúc') => page.getByRole('tab', { name });
const qrImages = (page: Page) => page.getByRole('img', { name: /^Mã QR vé/ });
/** `data-slot` của các khu trong tab đang mở, theo thứ tự trên trang. */
const sectionSlots = (page: Page) =>
  main(page)
    .locator('section[data-slot^="my-tickets-"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-slot')));

test.describe('Vé của tôi /tickets', () => {
  test('tải lần đầu: Skeleton 2 thẻ; rồi tab "Sắp diễn ra": "Đơn đang chờ" trên khu Vé; 3 Vé ở 2 Đơn cùng Sự kiện → một thẻ Sự kiện (tên, khoảng giờ, địa điểm, "N Vé · M Đơn" một lần), mỗi Đơn một khối (ô lịch ngày mua, "Mua lúc HH:mm · Mã Đơn"), dòng Vé mở đúng Chi tiết, badge theo trạng thái, không QR', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    let release: () => void = () => undefined;
    api.hold = { until: new Promise<void>((resolve) => (release = resolve)) };
    // 3 Vé ở 2 Đơn của cùng Sự kiện, thứ tự như API (giờ mua tăng dần): Đơn 0đ mua lúc 00:30 30/11/2026 (17:30Z hôm
    // trước) đứng trước Đơn có phí mua lúc 12:30.
    api.view = {
      active: [
        activeTicket(3, {
          orderCode: OTHER_CODE,
          seq: 1,
          count: 1,
          status: 'cancelled',
          free: true,
          purchasedAt: '2026-11-29T17:30:00.000Z',
        }),
        activeTicket(1),
        activeTicket(2, { status: 'checked_in' }),
      ],
      pending: [pendingOrder(PENDING_CODE)],
      history: [
        historyTicket(4),
        historyTicket(5, { eventId: eventId(51), attended: false, eventName: 'Workshop Làm nến thơm' }),
      ],
    };
    await page.goto('/tickets');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vé của tôi');
    const skeleton = page.locator('[data-slot="my-tickets-skeleton"]');
    await expect(skeleton.locator('[data-slot="skeleton"]')).toHaveCount(2);
    await expect(skeleton).toHaveAttribute('aria-busy', 'true');
    api.hold = null;
    release();

    await expect(page.getByRole('tab')).toHaveText(['Sắp diễn ra', 'Đã kết thúc']);
    await expect(skeleton).toHaveCount(0);
    await expect(tab(page, 'Sắp diễn ra')).toHaveAttribute('aria-selected', 'true');
    expect(new URL(page.url()).search).toBe('');
    // "Đơn đang chờ" (đếm ngược Giữ chỗ, "Tiếp tục thanh toán" như cũ) đứng trên khu Vé; lịch sử ở tab kia.
    expect(await sectionSlots(page)).toEqual(['my-tickets-pending', 'my-tickets-active']);
    await expect(sectionHeadings(page)).toHaveText(['Đơn đang chờ', 'Vé còn hiệu lực']);
    // Có khu "Đơn đang chờ" phía trên → tiêu đề khu Vé hiện ra (không chỉ cho trình đọc màn hình).
    await expect(sectionHeadings(page).nth(1)).not.toHaveClass(/sr-only/);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).locator('[data-slot="countdown-chip"]')).toHaveText(/^Giữ chỗ còn \d\d:\d\d$/);
    await expect(cards(page).getByRole('link', { name: 'Tiếp tục thanh toán' })).toHaveAttribute(
      'href',
      `/orders/${PENDING_CODE}`,
    );
    await expect(page.locator('[data-slot="my-tickets-history"]')).toHaveCount(0);

    // Một thẻ Sự kiện: tên, dòng giờ, địa điểm, đếm in đúng một lần.
    const active = page.locator('[data-slot="my-tickets-active"]');
    await expect(active.locator('[data-slot="ticket-event-card"]')).toHaveCount(1);
    const card = eventCards(page).first();
    await expect(card).toHaveAttribute('data-event-id', EVENT_ID);
    await expect(active.getByRole('heading', { level: 3 })).toHaveText([EVENT.name]);
    await expect(card.locator('[data-slot="ticket-event-time"]')).toHaveText('07:00 – 11:30 15/11/2099');
    await expect(card.locator('[data-slot="ticket-event-venue"]')).toHaveText(EVENT.venue);
    await expect(card.locator('[data-slot="ticket-event-count"]')).toHaveText('3 Vé · 2 Đơn');
    // Sự kiện năm 2099 chưa bắt đầu theo serverNow → không chip.
    await expect(page.locator('[data-slot="ticket-event-live"]')).toHaveCount(0);

    // Hai khối Đơn theo thứ tự API; ô lịch là ngày mua (không phải ngày Sự kiện 15/11/2099).
    await expect(orderBlocks(card)).toHaveCount(2);
    expect(await orderBlocks(card).evaluateAll((els) => els.map((e) => e.getAttribute('data-order-code')))).toEqual([
      OTHER_CODE,
      CODE,
    ]);
    const [free, paid] = [orderBlocks(card).nth(0), orderBlocks(card).nth(1)];
    // Mua qua nửa đêm giờ Việt Nam: 17:30Z ngày 29/11 là 00:30 ngày 30/11.
    await expect(free.locator('[data-slot="ticket-order-date"] > span')).toHaveText(['30', 'Th 11', '2026']);
    await expect(free.locator('[data-slot="ticket-order-date"]')).toHaveAttribute('aria-hidden', 'true');
    // Ô lịch chỉ để nhìn: dòng mua kèm ngày đầy đủ và nhãn "Mã Đơn" cho trình đọc màn hình (`sr-only`).
    await expect(free.locator('[data-slot="ticket-order-purchased"]')).toHaveText(
      `Đăng ký lúc 00:30 30/11/2026 · Mã Đơn ${OTHER_CODE}`,
    );
    await expect(free.locator('[data-slot="ticket-order-purchased"] .sr-only')).toHaveText(['30/11/2026', 'Mã Đơn']);
    await expect(free.locator('[data-slot="ticket-order-code"]')).toHaveText(OTHER_CODE);
    await expect(free.locator('[data-slot="ticket-row"]')).toHaveCount(1);
    await expect(paid.locator('[data-slot="ticket-order-date"] > span')).toHaveText(['30', 'Th 11', '2026']);
    await expect(paid.locator('[data-slot="ticket-order-purchased"]')).toHaveText(`Mua lúc 12:30 30/11/2026 · Mã Đơn ${CODE}`);
    await expect(paid.locator('[data-slot="ticket-row"]')).toHaveCount(2);
    await expect(paid.locator('[data-slot="ticket-row-tier"]')).toHaveText(['Vé VIP · Vé 1/2', 'Vé VIP · Vé 2/2']);
    // Trình đọc màn hình: dòng Vé mang tên Sự kiện làm mô tả (tên Hạng vé lặp giữa các Đơn).
    await expect(paid.locator('[data-slot="ticket-row"]').first()).toHaveAccessibleName(/^Vé VIP · Vé 1\/2\s*Hợp lệ$/);
    await expect(paid.locator('[data-slot="ticket-row"]').first()).toHaveAccessibleDescription(EVENT.name);

    // Mỗi dòng Vé mở đúng Chi tiết Vé, badge riêng.
    const activeRows = active.locator('[data-slot="ticket-row"]');
    expect(await activeRows.evaluateAll((els) => els.map((e) => e.getAttribute('href')))).toEqual(
      [3, 1, 2].map((n) => `/tickets/${ticketId(n)}`),
    );
    await expect(active.locator('[data-slot="status-badge"]')).toHaveText(['Đã hủy', 'Hợp lệ', 'Đã check-in']);
    const tones = await active.locator('[data-slot="status-badge"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tone')));
    expect(tones).toEqual(['danger', 'success', 'neutral']);
    // Danh sách không bao giờ có Mã QR vé.
    await expect(qrImages(page)).toHaveCount(0);
    await expect(page.locator('[data-slot="qr-plate"]')).toHaveCount(0);

    // Chạm dòng Vé → Chi tiết Vé.
    await paid.locator('[data-slot="ticket-row"]').first().click();
    await page.waitForURL(`**/tickets/${ticketId(1)}`);
    await expect(page.locator('[data-slot="ticket-card"]')).toBeVisible();
  });

  test('hai Sự kiện trở lên → mỗi Sự kiện một thẻ, thứ tự như API; chip "Đang diễn ra" theo serverNow (không theo đồng hồ máy); dòng giờ gọn: khác ngày, cùng ngày, khác năm; Sự kiện đã hủy không chip; không địa điểm → không dòng địa điểm', async ({
    page,
  }) => {
    // Đồng hồ máy đã qua mọi Sự kiện; máy chủ đang ở 12:30 30/11/2099.
    await page.clock.install({ time: new Date('2101-06-01T00:00:00.000Z') });
    const api = await mockMyTickets(page);
    api.serverOffsetMs = Date.parse('2099-11-30T05:30:00.000Z') - Date.now();
    api.view = {
      ...emptyView(),
      // Thứ tự như API: giờ Sự kiện tăng dần, cùng Sự kiện thì giờ mua tăng dần.
      active: [
        // Sự kiện đang diễn ra, hai Đơn: Đơn đầu chỉ có Vé đã hủy, Đơn sau còn Vé hợp lệ → thẻ vẫn có chip.
        activeTicket(5, {
          orderCode: 'TK8QRS2TVW',
          seq: 1,
          count: 1,
          status: 'cancelled',
          purchasedAt: '2026-11-29T05:30:00.000Z',
          event: { ...EVENT, startsAt: '2099-11-25T09:48:00+07:00', endsAt: '2099-12-02T09:48:00+07:00' },
        }),
        activeTicket(1, {
          seq: 1,
          count: 1,
          event: { ...EVENT, startsAt: '2099-11-25T09:48:00+07:00', endsAt: '2099-12-02T09:48:00+07:00' },
        }),
        // Sự kiện đã hủy, đang trong khoảng giờ: Vé hủy còn ở `active` tới `effective_end_at` → không chip.
        activeTicket(3, {
          eventId: eventId(3),
          orderCode: 'TK9WX4CD7E',
          seq: 1,
          count: 1,
          status: 'cancelled',
          event: { ...EVENT, name: 'Giải đã hủy', startsAt: '2099-11-28T08:00:00+07:00', endsAt: '2099-12-01T17:00:00+07:00' },
        }),
        activeTicket(2, {
          eventId: eventId(2),
          orderCode: OTHER_CODE,
          seq: 1,
          count: 1,
          event: { ...EVENT, name: 'Đêm nhạc Trịnh', startsAt: '2099-12-10T19:00:00+07:00', endsAt: '2099-12-10T22:00:00+07:00', venue: null },
        }),
        activeTicket(4, {
          eventId: eventId(4),
          orderCode: 'TK4HJK6MNP',
          seq: 1,
          count: 1,
          event: { ...EVENT, name: 'Đêm giao thừa', startsAt: '2099-12-31T20:00:00+07:00', endsAt: '2100-01-01T02:00:00+07:00' },
        }),
      ],
    };
    await page.goto('/tickets');
    await expect(eventCards(page)).toHaveCount(4);
    expect(await eventCards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-event-id')))).toEqual(
      [1, 3, 2, 4].map(eventId),
    );
    await expect(eventCards(page).getByRole('heading', { level: 3 })).toHaveText([
      EVENT.name,
      'Giải đã hủy',
      'Đêm nhạc Trịnh',
      'Đêm giao thừa',
    ]);
    const [live, cancelled, later, newYear] = [0, 1, 2, 3].map((i) => eventCards(page).nth(i)) as [
      Locator,
      Locator,
      Locator,
      Locator,
    ];
    // Đơn đầu chỉ có Vé đã hủy nhưng Đơn sau còn Vé hợp lệ → chip (xét mọi Vé của thẻ, không chỉ Đơn đầu).
    await expect(live.locator('[data-slot="ticket-event-live"]')).toHaveText('Đang diễn ra');
    await expect(orderBlocks(live).first().locator('[data-slot="status-badge"]')).toHaveText('Đã hủy');
    // Khác ngày, cùng năm: năm ghi một lần, không có thứ. Dòng gọn chỉ để nhìn; trình đọc màn hình đọc bản đầy đủ.
    await expect(live.locator('[data-slot="ticket-event-time"]')).toHaveText('09:48 25/11 → 09:48 02/12/2099');
    await expect(live.locator('[data-slot="ticket-event-time"]')).toHaveAttribute('aria-hidden', 'true');
    await expect(live.locator('[data-slot="ticket-event-time-full"]')).toHaveText(
      'Thứ tư, 25/11/2099 · 09:48 – Thứ tư, 02/12/2099 · 09:48',
    );
    await expect(live.locator('[data-slot="ticket-event-time-full"]')).toHaveClass(/sr-only/);
    await expect(live.locator('[data-slot="ticket-event-count"]')).toHaveText('2 Vé · 2 Đơn');
    // Ô lịch của khối Đơn là ngày mua, không phải ngày bắt đầu Sự kiện (25/11/2099).
    const paidBlock = live.locator(`[data-slot="ticket-order"][data-order-code="${CODE}"]`);
    await expect(paidBlock.locator('[data-slot="ticket-order-date"] > span')).toHaveText(['30', 'Th 11', '2026']);
    await expect(paidBlock.locator('[data-slot="ticket-order-purchased"]')).toHaveText(
      `Mua lúc 12:30 30/11/2026 · Mã Đơn ${CODE}`,
    );
    await expect(cancelled.locator('[data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(cancelled.locator('[data-slot="ticket-event-live"]')).toHaveCount(0);
    await expect(later.locator('[data-slot="ticket-event-live"]')).toHaveCount(0);
    // Cùng ngày.
    await expect(later.locator('[data-slot="ticket-event-time"]')).toHaveText('19:00 – 22:00 10/12/2099');
    await expect(later.locator('[data-slot="ticket-event-venue"]')).toHaveCount(0);
    // Khác năm: năm ghi cả hai đầu.
    await expect(newYear.locator('[data-slot="ticket-event-time"]')).toHaveText('20:00 31/12/2099 → 02:00 01/01/2100');
    // Chỉ thẻ đang diễn ra có chip (Sự kiện đã hủy, chưa bắt đầu: không).
    await expect(page.locator('[data-slot="ticket-event-live"]')).toHaveCount(1);
  });

  test('tab "Đã kết thúc" theo ?tab=ended: thẻ Sự kiện lịch sử cùng cấu trúc (khoảng giờ gọn, khối Đơn, "Đã tham dự"/"Chưa check-in"; không badge, không địa điểm, không chip); bấm tab đổi URL bằng replaceState; mở Chi tiết Vé rồi Back → về đúng tab', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.view = {
      ...emptyView(),
      active: [activeTicket(1)],
      // Thứ tự như API: giờ Sự kiện giảm dần, rồi giờ mua tăng dần.
      history: [
        historyTicket(6, {
          eventId: eventId(51),
          orderCode: HISTORY_OTHER_CODE,
          eventName: 'Workshop Làm nến thơm',
          eventStartsAt: '2026-09-20T18:00:00+07:00',
          eventEndsAt: '2026-09-20T21:00:00+07:00',
          free: true,
        }),
        historyTicket(4, { seq: 1, count: 2 }),
        historyTicket(5, { seq: 2, count: 2, attended: false }),
        historyTicket(7, { orderCode: HISTORY_THIRD_CODE, purchasedAt: '2026-06-02T13:45:00.000Z' }),
      ],
    };
    await page.goto('/tickets?tab=ended');
    await expect(tab(page, 'Đã kết thúc')).toHaveAttribute('aria-selected', 'true');
    const history = page.locator('[data-slot="my-tickets-history"]');
    await expect(history.locator('[data-slot="ticket-event-card"]')).toHaveCount(2);
    await expect(page.locator('[data-slot="my-tickets-active"]')).toHaveCount(0);
    // Khu duy nhất của tab: tiêu đề "Lịch sử" chỉ cho trình đọc màn hình.
    await expect(sectionHeadings(page)).toHaveText(['Lịch sử']);
    await expect(sectionHeadings(page)).toHaveClass(/sr-only/);
    const [candles, summer] = [eventCards(page).nth(0), eventCards(page).nth(1)];
    await expect(candles).toHaveAttribute('data-event-id', eventId(51));
    await expect(candles.getByRole('heading', { level: 3 })).toHaveText('Workshop Làm nến thơm');
    await expect(candles.locator('[data-slot="ticket-event-time"]')).toHaveText('18:00 – 21:00 20/09/2026');
    await expect(candles.locator('[data-slot="ticket-event-count"]')).toHaveText('1 Vé · 1 Đơn');
    await expect(candles.locator('[data-slot="ticket-order-purchased"]')).toHaveText(
      `Đăng ký lúc 08:00 01/06/2026 · Mã Đơn ${HISTORY_OTHER_CODE}`,
    );

    await expect(summer).toHaveAttribute('data-event-id', HISTORY_EVENT_ID);
    await expect(summer.locator('[data-slot="ticket-event-time"]')).toHaveText('07:00 15/06 → 17:00 16/06/2026');
    await expect(summer.locator('[data-slot="ticket-event-count"]')).toHaveText('3 Vé · 2 Đơn');
    await expect(orderBlocks(summer)).toHaveCount(2);
    const [first, second] = [orderBlocks(summer).nth(0), orderBlocks(summer).nth(1)];
    await expect(first).toHaveAttribute('data-order-code', HISTORY_CODE);
    await expect(first.locator('[data-slot="ticket-order-date"] > span')).toHaveText(['01', 'Th 6', '2026']);
    await expect(first.locator('[data-slot="ticket-order-purchased"]')).toHaveText(
      `Mua lúc 08:00 01/06/2026 · Mã Đơn ${HISTORY_CODE}`,
    );
    await expect(first.locator('[data-slot="ticket-row-tier"]')).toHaveText(['Đơn nam · Vé 1/2', 'Đơn nam · Vé 2/2']);
    await expect(first.locator('[data-slot="ticket-row-attendance"]')).toHaveText(['Đã tham dự', 'Chưa check-in']);
    // 13:45Z ngày 02/06 là 20:45 cùng ngày giờ Việt Nam.
    await expect(second).toHaveAttribute('data-order-code', HISTORY_THIRD_CODE);
    await expect(second.locator('[data-slot="ticket-order-date"] > span')).toHaveText(['02', 'Th 6', '2026']);
    await expect(second.locator('[data-slot="ticket-order-purchased"]')).toHaveText(
      `Mua lúc 20:45 02/06/2026 · Mã Đơn ${HISTORY_THIRD_CODE}`,
    );
    await expect(history.locator('[data-slot="status-badge"]')).toHaveCount(0);
    await expect(history.locator('[data-slot="ticket-event-venue"]')).toHaveCount(0);
    await expect(history.locator('[data-slot="ticket-event-live"]')).toHaveCount(0);
    await expect(first.locator('[data-slot="ticket-row"]').first()).toHaveAttribute('href', `/tickets/${ticketId(4)}`);
    await expect(first.locator('[data-slot="ticket-row"]').first()).toHaveAccessibleDescription('Giải Pickleball Mùa hè');

    // Bấm tab: thay URL tại chỗ (không thêm mục lịch sử, không tải lại); tab mặc định không ghi ?tab.
    const entries = await page.evaluate(() => window.history.length);
    await tab(page, 'Sắp diễn ra').click();
    await expect(page).toHaveURL(/\/tickets$/);
    await expect(eventCards(page)).toHaveCount(1);
    await tab(page, 'Đã kết thúc').click();
    await expect(page).toHaveURL(/\/tickets\?tab=ended$/);
    expect(await page.evaluate(() => window.history.length)).toBe(entries);
    expect(api.lists.length).toBe(1);

    // Mở Chi tiết Vé rồi Back → vẫn tab "Đã kết thúc".
    await first.locator('[data-slot="ticket-row"]').first().click();
    await page.waitForURL(`**/tickets/${ticketId(4)}`);
    await page.goBack();
    await expect(page).toHaveURL(/\/tickets\?tab=ended$/);
    await expect(tab(page, 'Đã kết thúc')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-slot="my-tickets-history"] [data-slot="ticket-event-card"]')).toHaveCount(2);
  });

  test('chỉ có lịch sử → mặc định tab "Đã kết thúc" (URL không có ?tab); tab "Sắp diễn ra" rỗng → "Không có vé sắp diễn ra.", ghi ?tab=upcoming', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), history: [historyTicket(4)] };
    await page.goto('/tickets');
    await expect(tab(page, 'Đã kết thúc')).toHaveAttribute('aria-selected', 'true');
    await expect(eventCards(page)).toHaveCount(1);
    expect(new URL(page.url()).search).toBe('');

    await tab(page, 'Sắp diễn ra').click();
    await expect(page).toHaveURL(/\/tickets\?tab=upcoming$/);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty.getByText('Không có vé sắp diễn ra.', { exact: true })).toBeVisible();
    await expect(empty.getByRole('button')).toHaveCount(0);
    await expect(eventCards(page)).toHaveCount(0);
  });

  test('tab mặc định chốt lúc mở: chỉ có lịch sử, tải lại có thêm Đơn chờ → vẫn ở "Đã kết thúc"; bấm "Sắp diễn ra" thấy Đơn chờ', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), history: [historyTicket(4)] };
    await page.goto('/tickets');
    await expect(tab(page, 'Đã kết thúc')).toHaveAttribute('aria-selected', 'true');
    const loads = api.lists.length;

    api.view = { ...api.view, pending: [pendingOrder(PENDING_CODE)] };
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await expect.poll(() => api.lists.length).toBeGreaterThan(loads);
    await page.waitForTimeout(300);
    await expect(tab(page, 'Đã kết thúc')).toHaveAttribute('aria-selected', 'true');
    await expect(eventCards(page)).toHaveCount(1);
    expect(new URL(page.url()).search).toBe('');

    await tab(page, 'Sắp diễn ra').click();
    await expect(page).toHaveURL(/\/tickets\?tab=upcoming$/);
    await expect(cards(page)).toHaveCount(1);
  });

  test('chỉ có Vé còn hiệu lực: ?tab lạ → tab mặc định, một khu (tiêu đề chỉ cho trình đọc màn hình); tab "Đã kết thúc" rỗng → "Chưa có Sự kiện nào kết thúc."', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), active: [activeTicket(1)] };
    await page.goto('/tickets?tab=lich-su');
    await expect(tab(page, 'Sắp diễn ra')).toHaveAttribute('aria-selected', 'true');
    expect(await sectionSlots(page)).toEqual(['my-tickets-active']);
    await expect(sectionHeadings(page)).toHaveText(['Vé còn hiệu lực']);
    await expect(sectionHeadings(page)).toHaveClass(/sr-only/);
    await expect(page.locator('[data-slot="my-tickets-pending"]')).toHaveCount(0);

    await tab(page, 'Đã kết thúc').click();
    await expect(page).toHaveURL(/\/tickets\?tab=ended$/);
    await expect(page.locator('[data-slot="empty-state"]').getByText('Chưa có Sự kiện nào kết thúc.', { exact: true })).toBeVisible();
    await expect(page.locator('[data-slot="my-tickets-history"]')).toHaveCount(0);
  });

  test('không có gì → empty-state "Bạn chưa có vé nào. Vé bạn mua sẽ hiện ở đây.", không tab, không nút', async ({ page }) => {
    await mockMyTickets(page);
    await page.goto('/tickets');
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toBeVisible();
    await expect(empty.getByText('Bạn chưa có vé nào.', { exact: true })).toBeVisible();
    await expect(empty.getByText('Vé bạn mua sẽ hiện ở đây.', { exact: true })).toBeVisible();
    await expect(main(page).getByRole('button')).toHaveCount(0);
    await expect(main(page).getByRole('link')).toHaveCount(0);
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(sectionHeadings(page)).toHaveCount(0);
  });

  test('màn 320px: thẻ Sự kiện không cuộn ngang, không phần tử nào tràn khỏi thẻ (cả khối Đơn 0đ); tên Sự kiện dài xuống dòng, dòng giờ gọn vẫn một dòng', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const api = await mockMyTickets(page);
    const longEvent = {
      ...EVENT,
      name: 'Giải chạy bộ cộng đồng Hồ Gươm mùa thu 2026 vì trẻ em vùng cao',
      startsAt: '2099-11-25T09:48:00+07:00',
      endsAt: '2099-12-02T09:48:00+07:00',
    };
    api.view = {
      ...emptyView(),
      active: [
        // Đơn 0đ: "Đăng ký lúc HH:mm · Mã Đơn" là dòng mua dài nhất.
        activeTicket(3, {
          event: longEvent,
          orderCode: OTHER_CODE,
          seq: 1,
          count: 1,
          free: true,
          purchasedAt: '2026-11-29T17:30:00.000Z',
        }),
        activeTicket(1, { event: longEvent, status: 'checked_in', ticketTypeName: 'Vé đôi nam nữ hạng VIP khu A' }),
        activeTicket(2, { event: longEvent }),
      ],
      pending: [pendingOrder(PENDING_CODE, { buyerStatus: 'under_review' })],
    };
    await page.goto('/tickets');
    await expect(eventCards(page)).toHaveCount(1);
    const card = eventCards(page).first();
    await expect(orderBlocks(card)).toHaveCount(2);
    await expect(card.locator('[data-slot="ticket-row"]')).toHaveCount(3);
    await expect(card.locator('[data-slot="ticket-event-count"]')).toHaveText('3 Vé · 2 Đơn');
    await expect(orderBlocks(card).first().locator('[data-slot="ticket-order-purchased"]')).toHaveText(
      `Đăng ký lúc 00:30 30/11/2026 · Mã Đơn ${OTHER_CODE}`,
    );
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    const lines = (locator: Locator) =>
      locator.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    expect(await lines(card.getByRole('heading', { level: 3 }))).toBeGreaterThanOrEqual(2);
    await expect(card.locator('[data-slot="ticket-event-time"]')).toHaveText('09:48 25/11 → 09:48 02/12/2099');
    expect(await lines(card.locator('[data-slot="ticket-event-time"]'))).toBe(1);
    // Không phần tử nào tràn ra ngoài thẻ, cũng không tràn khỏi khối Đơn chứa nó.
    const outside = await card.evaluate((el) => {
      const escapes = (box: Element) => {
        const right = box.getBoundingClientRect().right;
        return [...box.querySelectorAll('*')].filter((child) => child.getBoundingClientRect().right > right + 0.5);
      };
      return [el, ...el.querySelectorAll('[data-slot="ticket-order"]')].flatMap(escapes).length;
    });
    expect(outside).toBe(0);
  });

  test('theme tối: khối Đơn có nền khác nền thẻ; chữ trên khối Đơn đủ tương phản (≥ 4.5:1)', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), active: [activeTicket(1), activeTicket(2)] };
    await page.goto('/tickets');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const card = eventCards(page).first();
    const block = orderBlocks(card).first();
    await expect(block).toBeVisible();
    const colors = await block.evaluate((el) => {
      const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const luminance = (value: string) => {
        const [r = 0, g = 0, b = 0] = rgb(value).map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a: string, b: string) => {
        const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
        return (x + 0.05) / (y + 0.05);
      };
      const background = getComputedStyle(el).backgroundColor;
      const cardBackground = getComputedStyle(el.closest('[data-slot="ticket-event-card"]')!).backgroundColor;
      const textOf = (selector: string) => getComputedStyle(el.querySelector(selector)!).color;
      return {
        background,
        cardBackground,
        purchased: contrast(textOf('[data-slot="ticket-order-purchased"]'), background),
        code: contrast(textOf('[data-slot="ticket-order-code"]'), background),
        tier: contrast(textOf('[data-slot="ticket-row-tier"]'), background),
      };
    });
    expect(colors.background).not.toBe(colors.cardBackground);
    expect(colors.background).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    for (const ratio of [colors.purchased, colors.code, colors.tier]) expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  test('order-card chờ thanh toán: đếm theo serverNow (không theo đồng hồ máy), "Tiếp tục thanh toán" → Trang Đơn; về 0 → "Đang xác nhận thanh toán", vẫn ở nhóm', async ({
    page,
  }) => {
    await page.clock.install();
    const api = await mockMyTickets(page);
    // Đồng hồ máy chậm 1 giờ so với máy chủ: còn 5 phút theo máy chủ (đếm theo máy sẽ ra 65 phút).
    api.serverOffsetMs = 60 * 60_000;
    api.view = {
      ...emptyView(),
      pending: [pendingOrder(PENDING_CODE, { expiresAt: new Date(Date.now() + 60 * 60_000 + 5 * 60_000).toISOString() })],
    };
    await page.goto('/tickets');
    const card = cards(page).first();
    await expect(card).toHaveAttribute('data-status', 'awaiting_payment');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Chờ thanh toán');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'warning');
    await expect(card.locator('[data-slot="countdown-chip"]')).toHaveText(/^Giữ chỗ còn 0[45]:\d\d$/);
    await expect(card.locator('[data-slot="countdown-chip"]')).toHaveAttribute('data-surface', 'light');
    // Nhiều thẻ trong danh sách: chip trên nền sáng không có vùng đọc mốc.
    await expect(card.locator('[data-slot="countdown-announcement"]')).toHaveCount(0);
    await expect(card.locator('[data-slot="order-card-items"]')).toHaveText('Vé thường × 2');
    await expect(card.locator('[data-slot="order-card-total"]')).toHaveText('400.000đ');
    await expect(card.locator('[data-slot="order-code"]')).toHaveText(PENDING_CODE);
    await expect(card.locator('[data-slot="organizer-contact"]')).toHaveCount(0);
    const resume = card.getByRole('link', { name: 'Tiếp tục thanh toán' });
    await expect(resume).toHaveAttribute('href', `/orders/${PENDING_CODE}`);

    await page.clock.fastForward('05:05');
    await expect(card.locator('[data-slot="countdown-chip"]')).toHaveText('Đang xác nhận thanh toán');
    await expect(resume).toHaveCount(0);
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByText('Hết hạn')).toHaveCount(0);
  });

  test('"Tiếp tục thanh toán" mở lại đúng Trang Đơn', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), pending: [pendingOrder(PENDING_CODE)] };
    await page.goto('/tickets');
    await cards(page).first().getByRole('link', { name: 'Tiếp tục thanh toán' }).click();
    await page.waitForURL(`**/orders/${PENDING_CODE}`);
  });

  test('order-card theo buyerStatus: under_review, Đã hủy (mờ, liên hệ BTC), Hết hạn (máy chủ báo, chỉ badge), lạ; không QR, không nút chính', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.view = {
      ...emptyView(),
      pending: [
        pendingOrder('TK4HJK6MNP', { buyerStatus: 'under_review' }),
        pendingOrder('TK3RST9VWX', { buyerStatus: 'cancelled_by_organizer' }),
        pendingOrder('TK2YZ7ABCD', { buyerStatus: 'event_cancelled' }),
        pendingOrder('TK9ABCDEFG', { buyerStatus: 'expired', expiresAt: new Date(Date.now() - 10 * 60_000).toISOString() }),
        pendingOrder('TK6HJKMNPQ', { buyerStatus: 'refund_pending' }),
      ],
    };
    await page.goto('/tickets');
    await expect(cards(page)).toHaveCount(5);
    const [review, rejected, cancelled, expired, unknown] = [0, 1, 2, 3, 4].map((i) => cards(page).nth(i)) as [
      Locator,
      Locator,
      Locator,
      Locator,
      Locator,
    ];

    await expect(review.locator('[data-slot="status-badge"]')).toHaveText('BTC đang kiểm tra thanh toán');
    await expect(review.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'warning');
    await expect(review.locator('[data-slot="organizer-contact-name"]')).toHaveText(ORGANIZER.name);
    await expect(review.locator('[data-slot="organizer-contact-phone"]')).toHaveAttribute('href', `tel:${ORGANIZER.contactPhone}`);
    await expect(review.locator('[data-slot="organizer-contact"] h4')).toHaveText('Liên hệ BTC');
    await expect(review.locator('[data-slot="countdown-chip"]')).toHaveCount(0);
    await expect(review).not.toHaveAttribute('data-dimmed', /.*/);

    for (const [card, note] of [
      [rejected, 'BTC đã hủy Đơn này. Liên hệ BTC để được hoàn tiền nếu bạn đã chuyển.'],
      // Story 7.1-b: thẻ không biết tiền đã về hay chưa → không hứa hoàn tiền (Trang Đơn ghi đủ).
      [cancelled, 'Sự kiện đã hủy.'],
    ] as const) {
      await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Đã hủy');
      await expect(card.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
      await expect(card).toHaveAttribute('data-dimmed', 'true');
      await expect(card.locator('[data-slot="order-card-note"]')).toHaveText(note);
      await expect(card.locator('[data-slot="organizer-contact-email"]')).toHaveAttribute('href', `mailto:${ORGANIZER.contactEmail}`);
    }

    await expect(expired.locator('[data-slot="status-badge"]')).toHaveText('Hết hạn');
    await expect(expired.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
    // Chỉ badge: danh sách không biết Đơn hết hạn vì hết giờ hay vì BTC tạm ngừng bán (Trang Đơn ghi đúng câu).
    await expect(expired.locator('[data-slot="order-card-note"]')).toHaveCount(0);
    await expect(expired.locator('[data-slot="organizer-contact"]')).toHaveCount(0);
    await expect(expired.locator('[data-slot="countdown-chip"]')).toHaveCount(0);

    await expect(unknown.locator('[data-slot="order-card-note"]')).toHaveText('Chúng tôi đang cập nhật trạng thái Đơn.');
    await expect(unknown.locator('[data-slot="organizer-contact"]')).toHaveCount(1);

    // Không nút chính (link duy nhất là kênh liên hệ BTC: gọi điện, email).
    await expect(cards(page).getByRole('link', { name: 'Tiếp tục thanh toán' })).toHaveCount(0);
    await expect(cards(page).locator('a:not([href^="tel:"]):not([href^="mailto:"])')).toHaveCount(0);
    await expect(cards(page).getByRole('button')).toHaveCount(0);
    await expect(qrImages(page)).toHaveCount(0);
  });

  test('order-card chờ thanh toán mà Sự kiện đã kết thúc (event.ended, Story 7.1-b) → câu đã kết thúc + liên hệ BTC; không đếm ngược, không "Tiếp tục thanh toán"', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    const ended = { ...pendingOrder(PENDING_CODE).event, ended: true };
    api.view = {
      ...emptyView(),
      pending: [
        pendingOrder(PENDING_CODE, { event: ended }),
        pendingOrder(OTHER_CODE, { buyerStatus: 'confirming', event: ended }),
      ],
    };
    await page.goto('/tickets');
    await expect(cards(page)).toHaveCount(2);
    for (const card of [cards(page).nth(0), cards(page).nth(1)]) {
      await expect(card.locator('[data-slot="order-card-note"]')).toHaveText(
        'Sự kiện đã kết thúc. Đơn này không thanh toán được nữa.',
      );
      await expect(card.locator('[data-slot="organizer-contact-name"]')).toHaveText(ORGANIZER.name);
      await expect(card.locator('[data-slot="countdown-chip"]')).toHaveCount(0);
      await expect(card.getByRole('link', { name: 'Tiếp tục thanh toán' })).toHaveCount(0);
    }
    await expect(page.getByText('Đang xác nhận thanh toán')).toHaveCount(0);
  });

  test('máy chủ báo confirming (hạn đã qua) → badge "Chờ thanh toán", chip "Đang xác nhận thanh toán", không "Tiếp tục thanh toán"', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.view = {
      ...emptyView(),
      pending: [pendingOrder(PENDING_CODE, { buyerStatus: 'confirming', expiresAt: new Date(Date.now() - 60_000).toISOString() })],
    };
    await page.goto('/tickets');
    const card = cards(page).first();
    await expect(card).toHaveAttribute('data-status', 'confirming');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Chờ thanh toán');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'warning');
    await expect(card.locator('[data-slot="countdown-chip"]')).toHaveText('Đang xác nhận thanh toán');
    await expect(card.getByRole('link', { name: 'Tiếp tục thanh toán' })).toHaveCount(0);
    await expect(card.locator('[data-slot="order-card-note"]')).toHaveCount(0);
    await expect(page.getByText('Chúng tôi đang cập nhật trạng thái Đơn.')).toHaveCount(0);
  });

  test('tải lỗi 5xx → "Chưa tải được Vé của bạn" (không phải danh sách rỗng); "Thử lại" tải được', async ({ page }) => {
    const api = await mockMyTickets(page);
    // Query tự thử lại 2 lần với lỗi 5xx: 3 lần 500 thì mới hiện banner.
    api.failLists = 3;
    api.view = { ...emptyView(), active: [activeTicket(1)] };
    await page.goto('/tickets');
    await expect(page.getByText('Chưa tải được Vé của bạn')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-slot="empty-state"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('Chưa tải được Vé của bạn')).toHaveCount(0);
  });

  test('tín hiệu SSE → tải lại: thẻ Đơn chờ rời đi, thẻ Vé hiện ở tab "Sắp diễn ra" mà không tải lại trang; tập mã Đơn đổi → mở lại stream', async ({
    page,
  }) => {
    const sse = await fakeEventSource(page);
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), active: [activeTicket(1, { orderCode: OTHER_CODE, seq: 1, count: 1 })], pending: [pendingOrder(PENDING_CODE)] };
    await page.goto('/tickets');
    await expect(cards(page)).toHaveCount(1);
    await expect.poll(sse.count).toBe(1);
    const info = await sse.info();
    expect(info.withCredentials).toBe(true);
    expect(info.url).toMatch(/\/v1\/me\/tickets\/live\?orders=[0-9a-f]{8}$/);

    const beforeOpen = api.lists.length;
    await sse.open();
    await expect.poll(() => api.lists.length).toBe(beforeOpen + 1);
    // Qua cửa sổ gom 1 giây; đã kết nối nên không polling dù có Đơn chờ tiền.
    await page.waitForTimeout(1_200);
    expect(api.lists.length).toBe(beforeOpen + 1);

    // IPN: Đơn chờ thành Vé.
    api.view = {
      ...emptyView(),
      active: [
        activeTicket(1, { orderCode: OTHER_CODE, seq: 1, count: 1 }),
        activeTicket(7, { orderCode: PENDING_CODE, seq: 1, count: 2 }),
        activeTicket(8, { orderCode: PENDING_CODE, seq: 2, count: 2 }),
      ],
    };
    const sent = Date.now();
    await sse.message('order_changed');
    await expect(cards(page)).toHaveCount(0, { timeout: 1_500 });
    expect(Date.now() - sent).toBeLessThan(1_500);
    await expect(page.locator('[data-slot="my-tickets-pending"]')).toHaveCount(0);
    // Vé của Đơn vừa trả hiện ở tab "Sắp diễn ra" (vẫn đang mở): cùng Sự kiện nên vào thẻ có sẵn, thêm một khối Đơn hai
    // dòng Vé.
    await expect(tab(page, 'Sắp diễn ra')).toHaveAttribute('aria-selected', 'true');
    await expect(eventCards(page)).toHaveCount(1);
    await expect(orderBlocks(page)).toHaveCount(2);
    await expect(eventCards(page).locator('[data-slot="ticket-event-count"]')).toHaveText('3 Vé · 2 Đơn');
    await expect(page.locator(`[data-slot="ticket-order"][data-order-code="${PENDING_CODE}"] [data-slot="ticket-row"]`)).toHaveCount(2);
    await expect(rows(page)).toHaveCount(3);
    // Mã Đơn chờ chuyển sang nhóm Vé: tập mã Đơn không đổi, không mở lại stream.
    await page.waitForTimeout(300);
    expect(await sse.count()).toBe(1);

    // Đơn mới (vd. từ tab khác) hiện ra lần tải sau → tập đổi → đóng stream cũ, mở stream mới.
    api.view = { ...api.view, pending: [pendingOrder('TK4HJK6MNP')] };
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await expect(cards(page)).toHaveCount(1);
    await expect.poll(sse.count).toBe(2);
    const all = await sse.all();
    expect(all[0]!.readyState).toBe(2);
    expect(all[1]!.url).not.toBe(all[0]!.url);
  });

  test('không có SSE (503) → polling 2 giây khi có Đơn chờ tiền; không có Đơn chờ → không polling', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), pending: [pendingOrder(PENDING_CODE)] };
    await page.goto('/tickets');
    await expect(cards(page)).toHaveCount(1);
    const start = api.lists.length;
    await expect.poll(() => api.lists.length, { timeout: 6_000 }).toBeGreaterThanOrEqual(start + 2);
    expect(api.lives.length).toBeGreaterThanOrEqual(1);

    api.view = { ...emptyView(), active: [activeTicket(1)] };
    await expect(rows(page)).toHaveCount(1, { timeout: 4_000 });
    const settled = api.lists.length;
    await page.waitForTimeout(3_000);
    expect(api.lists.length).toBe(settled);
  });
});

test.describe('Chi tiết Vé /tickets/:ticketId', () => {
  test('Vé hợp lệ: ticket-card + QR đầy đủ, Chia sẻ Vé / Tạo lại link, biên nhận; giữ màn hình sáng khi hiện QR, nhả khi rời trang', async ({
    page,
  }) => {
    const wakeLock = await recordWakeLock(page);
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), active: [activeTicket(1)] };
    await page.goto(`/tickets/${ticketId(1)}`);
    const card = page.locator('[data-slot="ticket-card"]');
    await expect(card).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Vé 1/2 · ${EVENT.name}`);
    await expect(card.locator('[data-slot="ticket-card-tier"]')).toHaveText('Vé VIP');
    await expect(card.locator('[data-slot="ticket-card-position"]')).toHaveText('· Vé 1/2');
    await expect(card.locator('[data-slot="ticket-card-holder"]')).toHaveText(HOLDER);
    await expect(card.locator('[data-slot="ticket-card-venue"]')).toHaveText(EVENT.venue);
    await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Hợp lệ');
    await expect(card.locator('[data-slot="ticket-card-qr-label"]')).toHaveText('Mã QR vé · đưa cho CTV ở cổng');
    const plate = card.locator('[data-slot="qr-plate"]');
    await expect(plate).toHaveCSS('opacity', '1');
    await expectQrImageEncodes(plate.getByRole('img'), ticketQr(1));
    await expect(card.getByRole('button', { name: 'Chia sẻ Vé 1/2' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Tạo lại link Vé 1/2' })).toBeVisible();

    const receipt = page.locator('[data-slot="ticket-receipt"]');
    await expect(receipt.getByRole('heading', { level: 2 })).toHaveText('Biên nhận');
    await expect(receipt.locator('[data-slot="receipt-order-code"]')).toHaveText(CODE);
    await expect(receipt.locator('[data-slot="receipt-line"]')).toHaveText(['Vé VIP × 2600.000đ']);
    await expect(receipt.locator('[data-slot="receipt-total"]')).toHaveText('600.000đ');
    await expect(receipt.locator('[data-slot="receipt-paid-at"]')).toHaveText('Thanh toán lúc 10:04 10/11/2026 (giờ Việt Nam)');
    await expect(receipt.locator('[data-slot="receipt-recipient"]')).toHaveText(`Tiền đã chuyển thẳng cho ${ORGANIZER.name}`);
    await expect(page.locator('[data-slot="organizer-contact"]')).toHaveCount(0);

    await expect.poll(async () => (await wakeLock()).requests).toBe(1);
    // Tab ẩn → nhả; hiện lại → xin lại.
    await setVisibility(page, 'hidden');
    await expect.poll(async () => (await wakeLock()).released).toBe(1);
    await setVisibility(page, 'visible');
    await expect.poll(async () => (await wakeLock()).requests).toBe(2);
    // Rời trang (về Vé của tôi) → nhả.
    await page.getByRole('link', { name: 'Vé của tôi', exact: true }).first().click();
    await page.waitForURL('**/tickets');
    await expect.poll(async () => (await wakeLock()).released).toBe(2);
  });

  test('Wake Lock bị từ chối → bỏ qua, trang vẫn hiện QR, không báo lỗi', async ({ page }) => {
    const wakeLock = await recordWakeLock(page, 'deny');
    await mockMyTickets(page);
    await page.goto(`/tickets/${ticketId(1)}`);
    await expect(qrImages(page)).toHaveCount(1);
    await expect.poll(async () => (await wakeLock()).requests).toBe(1);
    await expect(page.locator('[data-slot="status-banner"]')).toHaveCount(0);
  });

  test('"Tạo lại link" ở Chi tiết Vé → token mới vào Vé, "Chia sẻ Vé" ra link mới', async ({ page }) => {
    const shared = await recordWebShare(page);
    const api = await mockMyTickets(page);
    await page.goto(`/tickets/${ticketId(1)}`);
    await page.getByRole('button', { name: 'Tạo lại link Vé 1/2' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Tạo lại link' }).click();
    await expect(page.getByText('Đã tạo link mới cho Vé 1/2')).toBeVisible();
    await expect.poll(() => api.details).toBeGreaterThan(1);
    await page.getByRole('button', { name: 'Chia sẻ Vé 1/2' }).click();
    await expect.poll(async () => (await shared()).map((d) => d.url)).toEqual([`${WEB_ORIGIN}/xem-ve#${shareToken(1, 2)}`]);
  });

  test('tạo lại link xong mà tải lại Vé lỗi (5xx) → thẻ vẫn hiện, "Chia sẻ Vé" ra link mới (không bao giờ link đã chết)', async ({
    page,
  }) => {
    const shared = await recordWebShare(page);
    const api = await mockMyTickets(page);
    await page.goto(`/tickets/${ticketId(1)}`);
    await expect(qrImages(page)).toHaveCount(1);
    api.failDetails = 100;

    await page.getByRole('button', { name: 'Tạo lại link Vé 1/2' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Tạo lại link' }).click();
    await expect(page.getByText('Đã tạo link mới cho Vé 1/2')).toBeVisible();
    await expect.poll(() => api.failedDetails).toBeGreaterThan(0);
    await expect(page.locator('[data-slot="ticket-card"]')).toBeVisible();

    await page.getByRole('button', { name: 'Chia sẻ Vé 1/2' }).click();
    await expect.poll(async () => (await shared()).map((d) => d.url)).toEqual([`${WEB_ORIGIN}/xem-ve#${shareToken(1, 2)}`]);
  });

  test('tải lỗi 5xx → "Chưa tải được Vé" (không phải "Không tìm thấy Vé"); "Thử lại" tải được', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.failDetails = 3;
    await page.goto(`/tickets/${ticketId(1)}`);
    await expect(page.getByText('Chưa tải được Vé', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Không tìm thấy Vé')).toHaveCount(0);
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.locator('[data-slot="ticket-card"]')).toBeVisible();
    await expect(page.getByText('Chưa tải được Vé', { exact: true })).toHaveCount(0);
  });

  test('đã check-in → QR mờ .25 + badge "Đã check-in"', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.detail = ticketDetail({ status: 'checked_in', attended: true });
    await page.goto(`/tickets/${ticketId(1)}`);
    const card = page.locator('[data-slot="ticket-card"]');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Đã check-in');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
    await expect(card.locator('[data-slot="qr-plate"]')).toHaveCSS('opacity', '0.25');
    await expect(card.getByRole('img', { name: 'Mã QR vé 1 trên 2, Vé VIP, đã check-in' })).toBeVisible();
  });

  test('đã hủy: Sự kiện hủy → "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền."; Vé hủy → liên hệ BTC; không QR, không chia sẻ, không giữ màn hình', async ({
    page,
  }) => {
    const wakeLock = await recordWakeLock(page);
    const api = await mockMyTickets(page);
    api.detail = ticketDetail({ status: 'cancelled', eventCancelled: true, refundPending: true, qr: null, shareToken: null });
    await page.goto(`/tickets/${ticketId(1)}`);
    const card = page.locator('[data-slot="ticket-card"]');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(card.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
    await expect(page.locator('[data-slot="status-banner"]')).toHaveText('Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.');
    await expect(page.locator('[data-slot="organizer-contact"]')).toHaveCount(0);
    await expect(card.locator('[data-slot="qr-plate"]')).toHaveCount(0);
    await expect(card.locator('[data-slot="ticket-card-tear"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Chia sẻ Vé|Tạo lại link/ })).toHaveCount(0);
    await expect(page.locator('[data-slot="ticket-receipt"]')).toBeVisible();

    api.detail = ticketDetail({ status: 'cancelled', eventCancelled: false, qr: null, shareToken: null });
    await page.reload();
    await expect(page.locator('[data-slot="ticket-card"] [data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(page.locator('[data-slot="organizer-contact-name"]')).toHaveText(ORGANIZER.name);
    await expect(page.locator('[data-slot="status-banner"]')).toHaveCount(0);
    expect((await wakeLock()).requests).toBe(0);
  });

  test('Vé của Sự kiện đã hủy, BTC đã hoàn hết (Story 7.2, refundPending false, refundRecorded true) → "BTC đã ghi nhận hoàn tiền cho Đơn này…", không hứa hoàn tiền', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.detail = ticketDetail({
      status: 'cancelled',
      eventCancelled: true,
      refundPending: false,
      refundRecorded: true,
      qr: null,
      shareToken: null,
    });
    await page.goto(`/tickets/${ticketId(1)}`);
    await expect(page.locator('[data-slot="ticket-card"] [data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(page.locator('[data-slot="status-banner"]')).toHaveText(
      'Sự kiện đã hủy. BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.',
    );
    await expect(page.getByText('BTC sẽ liên hệ hoàn tiền.')).toHaveCount(0);
  });

  test('Vé của Sự kiện đã hủy, BTC chỉ "Bỏ qua" (refundRecorded false) → "Có thắc mắc về khoản đã trả, liên hệ BTC."; Đơn 0đ có khoản tiền lạc còn chờ hoàn → "BTC sẽ liên hệ hoàn tiền."', async ({
    page,
  }) => {
    const api = await mockMyTickets(page);
    api.detail = ticketDetail({ status: 'cancelled', eventCancelled: true, qr: null, shareToken: null });
    await page.goto(`/tickets/${ticketId(1)}`);
    await expect(page.locator('[data-slot="status-banner"]')).toHaveText(
      'Sự kiện đã hủy. Có thắc mắc về khoản đã trả, liên hệ BTC.',
    );
    await expect(page.getByText(/ghi nhận hoàn tiền|sẽ liên hệ hoàn tiền/)).toHaveCount(0);

    // Đơn 0đ: tổng 0 nhưng có khoản cần hoàn (Story 7.2) → coi là đã có tiền về.
    api.detail = ticketDetail({
      status: 'cancelled',
      eventCancelled: true,
      refundPending: true,
      qr: null,
      shareToken: null,
      receipt: {
        orderCode: CODE,
        items: [{ name: 'Vé giao lưu', unitPrice: 0, quantity: 2, amount: 0 }],
        totalAmount: 0,
        paidAt: '2026-11-10T03:04:00.000Z',
      },
    });
    await page.reload();
    await expect(page.locator('[data-slot="status-banner"]')).toHaveText('Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.');
  });

  test('Vé của Sự kiện đã hủy, Đơn 0đ (Story 7.1-b) → chỉ "Sự kiện đã hủy.", không hứa hoàn tiền', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.detail = ticketDetail({
      status: 'cancelled',
      eventCancelled: true,
      qr: null,
      shareToken: null,
      receipt: {
        orderCode: CODE,
        items: [{ name: 'Vé giao lưu', unitPrice: 0, quantity: 2, amount: 0 }],
        totalAmount: 0,
        paidAt: '2026-11-10T03:04:00.000Z',
      },
    });
    await page.goto(`/tickets/${ticketId(1)}`);
    await expect(page.locator('[data-slot="ticket-card"] [data-slot="status-badge"]')).toHaveText('Đã hủy');
    await expect(page.locator('[data-slot="status-banner"]')).toHaveText('Sự kiện đã hủy.');
    await expect(page.getByText('BTC sẽ liên hệ hoàn tiền.')).toHaveCount(0);
  });

  test('sau mốc kết thúc: hàng lịch sử ("Đã tham dự"), không QR, không chia sẻ; biên nhận Đơn 0đ "Miễn phí", không "Tiền đã chuyển thẳng"', async ({
    page,
  }) => {
    const wakeLock = await recordWakeLock(page);
    const api = await mockMyTickets(page);
    api.detail = ticketDetail({
      status: 'checked_in',
      attended: true,
      ended: true,
      qr: null,
      shareToken: null,
      event: { ...EVENT, startsAt: '2026-06-15T07:00:00+07:00' },
      receipt: {
        orderCode: CODE,
        items: [{ name: 'Vé tham dự', unitPrice: 0, quantity: 1, amount: 0 }],
        totalAmount: 0,
        paidAt: '2026-06-01T01:00:00.000Z',
      },
    });
    await page.goto(`/tickets/${ticketId(1)}`);
    const row = page.locator('[data-slot="ticket-history"]');
    await expect(row).toContainText(EVENT.name);
    await expect(row.locator('[data-slot="ticket-history-when"]')).toHaveText('15/06/2026 · Đã tham dự');
    await expect(row).toContainText('Vé VIP · Vé 1/2');
    await expect(page.locator('[data-slot="ticket-card"]')).toHaveCount(0);
    await expect(qrImages(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Chia sẻ Vé|Tạo lại link/ })).toHaveCount(0);
    const receipt = page.locator('[data-slot="ticket-receipt"]');
    await expect(receipt.locator('[data-slot="receipt-line"]')).toHaveText(['Vé tham dự × 1Miễn phí']);
    await expect(receipt.locator('[data-slot="receipt-total"]')).toHaveText('Miễn phí');
    await expect(receipt.locator('[data-slot="receipt-paid-at"]')).toHaveText('Đăng ký lúc 08:00 01/06/2026 (giờ Việt Nam)');
    await expect(receipt.locator('[data-slot="receipt-recipient"]')).toHaveCount(0);
    expect((await wakeLock()).requests).toBe(0);

    api.detail = ticketDetail({ ended: true, attended: false, qr: null, shareToken: null });
    await page.reload();
    await expect(page.locator('[data-slot="ticket-history-when"]')).toHaveText('15/11/2099 · Chưa check-in');
  });

  test('404 TICKET_NOT_FOUND → empty-state "Không tìm thấy Vé"', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.detail = apiError(404, 'TICKET_NOT_FOUND');
    await page.goto(`/tickets/${ticketId(9)}`);
    const empty = page.locator('[data-slot="empty-state"]');
    await expect(empty).toContainText('Không tìm thấy Vé');
    await expect(page.locator('[data-slot="ticket-card"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="ticket-receipt"]')).toHaveCount(0);
  });
});

test.describe('lối vào Vé của tôi', () => {
  test('menu tài khoản có "Vé của tôi" → /tickets', async ({ page }) => {
    await mockMyTickets(page);
    await page.goto(`/tickets/${ticketId(1)}`);
    await page.getByRole('button', { name: `Tài khoản: ${EMAIL}` }).click();
    const item = page.getByRole('menuitem', { name: 'Vé của tôi' });
    await expect(item).toHaveAttribute('href', '/tickets');
    await item.click();
    await page.waitForURL('**/tickets');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vé của tôi');
  });

  test('màn Thành công: nút chính "Xem Vé của tôi" cuối màn → /tickets', async ({ page }) => {
    const api = await mockMyTickets(page);
    api.view = { ...emptyView(), active: [activeTicket(1), activeTicket(2)] };
    await page.route('**/v1/me/orders/*', (route) =>
      reply(route, {
        status: 200,
        body: {
          code: CODE,
          buyerStatus: 'paid',
          event: { slug: 'giai-chay-ho-guom', name: EVENT.name, startsAt: EVENT.startsAt, ended: false },
          items: [{ ticketTypeId: '019a3b2c-0800-7abc-8def-000000000001', name: 'Vé VIP', unitPrice: 0, quantity: 2, amount: 0 }],
          totalAmount: 0,
          buyer: { name: HOLDER, phone: '+84912345678', email: EMAIL },
          answers: [],
          refundPolicy: null,
          createdAt: '2026-11-10T01:00:00.000Z',
          expiresAt: '2026-11-10T01:00:00.000Z',
          serverNow: '2026-11-10T01:00:05.000Z',
          payment: null,
          tickets: [1, 2].map((n) => ({
            id: ticketId(n),
            seq: n,
            count: 2,
            ticketTypeName: 'Vé VIP',
            holderName: HOLDER,
            qr: ticketQr(n),
            shareToken: shareToken(n),
          })),
          organizer: ORGANIZER,
          moneyReceived: false,
          refundPending: false,
          refundRecorded: false,
        },
      }),
    );
    await page.route('**/v1/me/orders/*/live', (route) => reply(route, apiError(503, 'SERVICE_UNAVAILABLE')));
    await page.goto(`/orders/${CODE}`);
    const button = page.locator('[data-slot="order-success"]').getByRole('link', { name: 'Xem Vé của tôi' });
    await expect(button).toBeVisible();
    // Nút chính trên nền sáng (`button-primary-on-light`), sau mã Đơn, cuối màn.
    await expect(button).toHaveClass(/bg-btn-on-light/);
    await button.click();
    await page.waitForURL('**/tickets');
    await expect(rows(page)).toHaveCount(2);
  });
});
