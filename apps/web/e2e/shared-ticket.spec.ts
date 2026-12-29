import type { Page, Route } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, corsHeaders, mockIdentityApi, WEB_ORIGIN, type Reply } from './identity-mock';
import { setVisibility } from './live-mock';
import { expectQrImageEncodes } from './qr-image';
import { recordWakeLock } from './wake-lock-mock';

/*
 * Story 3.8 (AD-29): link chia sẻ Vé. Trang công khai `/xem-ve#<token>` gọi `GET /v1/shared-tickets/:token` không kèm
 * cookie và hiện `ticket-card` không có dòng Người mua; 404/thiếu token/lỗi → `empty-state` không nút. Người mua không đăng nhập
 * nên không còn nút "Tạo lại link" (đã bỏ cùng đường `/me/tickets/:id/share-link`). API giả bằng `page.route`.
 */

const EVENT_NAME = 'Giải chạy Hồ Gươm mùa thu 2026';
const HOLDER = 'Nguyễn Văn An';
const TIER = 'Vé VIP';

const ticketId = (n: number) => `019a3b2c-0b00-7abc-8def-${String(n).padStart(12, '0')}`;
const ticketQr = (n: number) => `t1.${ticketId(n)}.${String(n).padStart(43, 'q')}`;
/** Token giả 22 ký tự base64url, phiên bản `v` của link Vé `n`. */
const shareToken = (n: number, v = 1) => `share${v}${String(n).padStart(16, 'S')}`;
const sharedUrl = (token: string) => `${WEB_ORIGIN}/xem-ve#${token}`;

const VIEW = {
  eventName: EVENT_NAME,
  eventStartsAt: '2099-11-15T07:00:00+07:00',
  venue: 'Hồ Hoàn Kiếm, Hà Nội',
  ticketTypeName: TIER,
  seq: 1,
  count: 2,
  status: 'valid',
  qr: ticketQr(1),
};

const cors = corsHeaders(WEB_ORIGIN);
const reply = (route: Route, r: Reply) =>
  route.fulfill({
    status: r.status,
    headers: { ...cors, 'content-type': 'application/json' },
    body: r.body === undefined ? '' : JSON.stringify(r.body),
  });

type SharedCall = { token: string; cookie: string | undefined; referer: string | undefined; url: string };

/** Giả `GET /v1/shared-tickets/:token`; trả về các lần gọi (token, header cookie/referer). */
async function mockShared(page: Page, answer: (token: string) => Reply | 'abort'): Promise<SharedCall[]> {
  const calls: SharedCall[] = [];
  await page.route('**/v1/shared-tickets/*', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const headers = await request.allHeaders();
    const token = decodeURIComponent(new URL(request.url()).pathname.split('/').pop()!);
    calls.push({ token, cookie: headers.cookie, referer: headers.referer, url: request.url() });
    const result = answer(token);
    return result === 'abort' ? route.abort('failed') : reply(route, result);
  });
  return calls;
}

const card = (page: Page) => page.locator('[data-slot="ticket-card"]');
/** Badge trạng thái Vé: ngay trên thẻ, ngoài vỏ (spec 12.5, Quyết định 2). */
const statusBadge = (page: Page) => page.locator('[data-slot="shared-ticket"] [data-slot="status-badge"]');
const emptyState = (page: Page) => page.locator('[data-slot="empty-state"]');

async function expectNotFound(page: Page): Promise<void> {
  await expect(emptyState(page)).toBeVisible({ timeout: 10_000 });
  await expect(emptyState(page)).toContainText('Không tìm thấy Vé');
  await expect(emptyState(page)).toContainText('Link không đúng hoặc không còn hiệu lực.');
  await expect(page.locator('main').getByRole('button')).toHaveCount(0);
  await expect(page.locator('main').getByRole('link')).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);
}

test.describe('trang Vé được chia sẻ /xem-ve', () => {
  test.beforeEach(async ({ page }) => {
    await mockIdentityApi(page);
  });

  test('link hợp lệ: thẻ Vé có Sự kiện, Hạng vé, "Vé k/N", giờ, địa điểm, "Hợp lệ", QR; không dòng Người mua; gọi API không cookie, không Referer', async ({
    page,
    context,
    browserName,
  }) => {
    // Có cookie phiên ở host của API: lời gọi công khai vẫn không được gửi kèm.
    await context.addCookies([{ name: 'tickee.session_token', value: 'phien-that', domain: 'localhost', path: '/' }]);
    // Trang không có header (29/12/2026) nên không còn lời gọi `me` kèm cookie nào: đếm để giữ điều đó.
    let meCalls = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/v1/identity/me')) meCalls += 1;
    });
    const calls = await mockShared(page, () => ({ status: 200, body: VIEW }));
    await page.goto(`/xem-ve#${shareToken(1)}`);

    await expect(card(page)).toHaveCount(1);
    const ticket = card(page);
    await expect(ticket).toContainText(EVENT_NAME);
    await expect(ticket.locator('[data-slot="ticket-card-tier"]')).toHaveText(TIER);
    await expect(ticket.locator('[data-slot="ticket-card-position"]')).toHaveText('· Vé 1/2');
    await expect(ticket).toContainText('Chủ nhật, 15/11/2099 · 07:00');
    await expect(ticket.locator('[data-slot="ticket-card-venue"]')).toHaveText('Hồ Hoàn Kiếm, Hà Nội');
    await expect(statusBadge(page)).toHaveText('Hợp lệ');
    await expect(statusBadge(page)).toHaveAttribute('data-tone', 'success');
    await expect(ticket.locator('[data-slot="ticket-card-holder"]')).toHaveCount(0);
    await expect(ticket).not.toContainText('Người mua');
    await expect(page.locator('main')).not.toContainText(HOLDER);
    await expect(ticket.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Vé 1/2 · ${EVENT_NAME}`);

    const plate = ticket.locator('[data-slot="qr-plate"]');
    await expect(plate).toHaveCSS('opacity', '1');
    await expectQrImageEncodes(plate.getByRole('img'), VIEW.qr);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ token: shareToken(1), cookie: undefined, referer: undefined });
    expect(meCalls).toBe(0);
    await expect(page.getByRole('banner')).toHaveCount(0);
    // Đối chứng: một lời gọi cố ý kèm cookie tới cùng host API thì có gửi cookie phiên, nên `cookie: undefined` ở trên
    // không phải do header bị giấu. Chỉ Chromium cho đọc header cookie của request cross-origin.
    if (browserName === 'chromium') {
      const control = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/v1/identity/me'));
      await page.evaluate(
        (url) => void fetch(url, { credentials: 'include' }).catch(() => undefined),
        `${new URL(calls[0]!.url).origin}/v1/identity/me`,
      );
      expect((await (await control).allHeaders()).cookie).toContain('tickee.session_token=phien-that');
    }
    expect(new URL(calls[0]!.url).search).toBe('');
    // Token chỉ nằm sau `#`: không có trong đường dẫn hay query của trang.
    expect(new URL(page.url()).search).toBe('');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  });

  test('Vé hợp lệ đang hiện: giữ màn hình sáng (Wake Lock), nhả khi tab ẩn, xin lại khi hiện lại', async ({ page }) => {
    const wakeLock = await recordWakeLock(page);
    await mockShared(page, () => ({ status: 200, body: VIEW }));
    await page.goto(`/xem-ve#${shareToken(1)}`);
    await expect(card(page)).toHaveCount(1);
    await expect.poll(async () => (await wakeLock()).requests).toBe(1);
    await setVisibility(page, 'hidden');
    await expect.poll(async () => (await wakeLock()).released).toBe(1);
    await setVisibility(page, 'visible');
    await expect.poll(async () => (await wakeLock()).requests).toBe(2);
  });

  test('không hiện Vé (404): không xin Wake Lock', async ({ page }) => {
    const wakeLock = await recordWakeLock(page);
    await mockShared(page, () => apiError(404, 'SHARED_TICKET_NOT_FOUND'));
    await page.goto(`/xem-ve#${shareToken(9)}`);
    await expectNotFound(page);
    expect((await wakeLock()).requests).toBe(0);
  });

  test('Vé đã check-in → QR mờ .18 + badge "Đã check-in"', async ({ page }) => {
    await mockShared(page, () => ({ status: 200, body: { ...VIEW, status: 'checked_in', venue: null } }));
    await page.goto(`/xem-ve#${shareToken(1)}`);
    const ticket = card(page);
    await expect(statusBadge(page)).toHaveText('Đã check-in');
    await expect(statusBadge(page)).toHaveAttribute('data-tone', 'neutral');
    await expect(ticket.locator('[data-slot="qr-plate"]')).toHaveCSS('opacity', '0.18');
    await expect(ticket.getByRole('img', { name: `Mã QR vé 1 trên 2, ${TIER}, đã check-in` })).toBeVisible();
    await expect(ticket.locator('[data-slot="ticket-card-venue"]')).toHaveCount(0);
  });

  test('404 SHARED_TICKET_NOT_FOUND → empty-state "Không tìm thấy Vé", không nút', async ({ page }) => {
    await mockShared(page, () => apiError(404, 'SHARED_TICKET_NOT_FOUND'));
    await page.goto(`/xem-ve#${shareToken(9)}`);
    await expectNotFound(page);
  });

  test('lỗi máy chủ hay mất mạng → cùng empty-state', async ({ page }) => {
    let n = 0;
    await mockShared(page, () => (n++ % 2 === 0 ? 'abort' : apiError(500, 'INTERNAL_ERROR')));
    await page.goto(`/xem-ve#${shareToken(1)}`);
    await expectNotFound(page);
  });

  for (const [label, hash] of [
    ['thiếu token', ''],
    ['# rỗng', '#'],
    ['token sai dạng', '#abc'],
  ] as const) {
    test(`${label} → empty-state, không gọi API`, async ({ page }) => {
      const calls = await mockShared(page, () => ({ status: 200, body: VIEW }));
      await page.goto(`/xem-ve${hash}`);
      await expectNotFound(page);
      expect(calls).toEqual([]);
    });
  }

  test('đổi `#token` trong cùng trang (hashchange, không tải lại) → đọc lại token và hiện đúng Vé mới', async ({ page }) => {
    const calls = await mockShared(page, (token) => ({
      status: 200,
      body: { ...VIEW, seq: token === shareToken(2) ? 2 : 1 },
    }));
    await page.goto(`/xem-ve#${shareToken(1)}`);
    await expect(card(page).locator('[data-slot="ticket-card-position"]')).toHaveText('· Vé 1/2');
    // Cùng tài liệu: Playwright chỉ đổi `#`, trang không tải lại.
    await page.evaluate(() => {
      (window as unknown as { __sameDocument: boolean }).__sameDocument = true;
    });
    await page.goto(`/xem-ve#${shareToken(2)}`);
    await expect(card(page).locator('[data-slot="ticket-card-position"]')).toHaveText('· Vé 2/2');
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
    expect(calls.map((c) => c.token)).toEqual([shareToken(1), shareToken(2)]);
  });

  test('320px, theme tối: không cuộn ngang; QR đen trên tấm trắng', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 320, height: 640 });
    await mockShared(page, () => ({ status: 200, body: VIEW }));
    await page.goto(`/xem-ve#${shareToken(1)}`);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page).locator('[data-slot="qr-plate"]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.5: `ticket-card` theo "Mực & Chanh" ở `/xem-ve` (DESIGN.md › Thanh toán & Vé), ở cả sáng và tối
// ---------------------------------------------------------------------------------------------------------------

/** Màu theo chế độ (globals.css): `ink` (khối mực; tối là `ink-dark`), `inkAccent` (chanh trên mực), `inkForeground`. */
const PALETTE = {
  light: { ink: 'rgb(17, 18, 9)', inkAccent: 'rgb(198, 241, 53)', inkForeground: 'rgb(243, 245, 234)' },
  dark: { ink: 'rgb(21, 23, 15)', inkAccent: 'rgb(210, 255, 63)', inkForeground: 'rgb(243, 245, 234)' },
} as const;

/** Cuống mực của thẻ: con trực tiếp của vỏ mang `data-surface="ink"`. */
const stubOf = (page: Page) => card(page).locator('> [data-surface="ink"]');

for (const scheme of ['light', 'dark'] as const) {
  const c = PALETTE[scheme];

  test.describe(`Story 12.5 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await mockIdentityApi(page);
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Vé hợp lệ: vỏ bo 28; cuống mực có eyebrow chanh; tên không " — " một khối; badge ngay trên thẻ, ngoài vỏ; không tem', async ({
      page,
    }) => {
      await mockShared(page, () => ({ status: 200, body: VIEW }));
      await page.goto(`/xem-ve#${shareToken(1)}`);
      const ticket = card(page);
      await expect(ticket).toHaveCount(1);
      await expect(ticket).toHaveCSS('border-top-left-radius', '28px');

      const stub = stubOf(page);
      await expect(stub).toHaveCSS('background-color', c.ink);
      await expect(stub).toHaveCSS('filter', 'none');
      await expect(stub).toHaveCSS('border-top-left-radius', '28px');
      await expect(stub).toHaveCSS('border-bottom-left-radius', '0px');
      const eyebrow = stub.getByText('Chủ nhật, 15/11/2099 · 07:00', { exact: true });
      await expect(eyebrow).toHaveCSS('color', c.inkAccent);
      await expect(eyebrow).toHaveCSS('text-transform', 'uppercase');
      // Tên không có " — ": một khối, không có phần mảnh.
      const title = stub.locator('p').filter({ hasText: EVENT_NAME });
      await expect(title).toHaveCSS('font-size', '34px');
      await expect(title).toHaveCSS('color', c.inkForeground);
      await expect(title.locator('span')).toHaveCount(0);
      await expect(stub.locator('[data-slot="ticket-card-venue"]')).toHaveText('Hồ Hoàn Kiếm, Hà Nội');

      // Badge nằm ngoài vỏ, ngay trên thẻ.
      await expect(ticket.locator('[data-slot="status-badge"]')).toHaveCount(0);
      const badgeBox = (await statusBadge(page).boundingBox())!;
      const cardBox = (await ticket.boundingBox())!;
      expect(badgeBox.y + badgeBox.height).toBeLessThanOrEqual(cardBox.y);
      expect(cardBox.y - (badgeBox.y + badgeBox.height)).toBeLessThanOrEqual(16);
      await expect(ticket.getByText('Đã check-in')).toHaveCount(0);
      await expect(ticket.locator('[data-slot="ticket-card-tear"]')).toHaveCount(1);
    });

    test('Vé đã check-in: cuống saturate(.2); tấm QR mờ .18; tem "Đã check-in" aria-hidden, pill mực chữ chanh, xoay −8° giữa tấm', async ({
      page,
    }) => {
      await mockShared(page, () => ({ status: 200, body: { ...VIEW, status: 'checked_in' } }));
      await page.goto(`/xem-ve#${shareToken(1)}`);
      const ticket = card(page);
      await expect(ticket).toHaveAttribute('data-status', 'checked_in');
      await expect(stubOf(page)).toHaveCSS('background-color', c.ink);
      await expect(stubOf(page)).toHaveCSS('filter', /saturate\((0\.2|20%)\)/);

      const plate = ticket.locator('[data-slot="qr-plate"]');
      await expect(plate).toHaveCSS('opacity', '0.18');
      await expect(plate).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await expect(ticket.getByRole('img', { name: `Mã QR vé 1 trên 2, ${TIER}, đã check-in` })).toBeVisible();

      // Tem là anh em của tấm (không mờ theo tấm), chỉ trang trí: badge đã nói trạng thái.
      const stamp = ticket.getByText('Đã check-in', { exact: true });
      await expect(stamp).toHaveCount(1);
      await expect(stamp).toHaveAttribute('aria-hidden', 'true');
      await expect(plate.getByText('Đã check-in')).toHaveCount(0);
      await expect(stamp).toHaveCSS('opacity', '1');
      await expect(stamp).toHaveCSS('background-color', c.ink);
      await expect(stamp).toHaveCSS('color', c.inkAccent);
      await expect(stamp).toHaveCSS('font-size', '22px');
      await expect(stamp).toHaveCSS('rotate', '-8deg');
      await expect(stamp).toHaveCSS('animation-name', 'none');
      const stampBox = (await stamp.boundingBox())!;
      const plateBox = (await plate.boundingBox())!;
      expect(Math.abs(stampBox.x + stampBox.width / 2 - (plateBox.x + plateBox.width / 2))).toBeLessThanOrEqual(1);
      expect(Math.abs(stampBox.y + stampBox.height / 2 - (plateBox.y + plateBox.height / 2))).toBeLessThanOrEqual(1);
      await expect(statusBadge(page)).toHaveText('Đã check-in');
    });

    test('Vé đã hủy: không bao giờ có thẻ Vé trên /xem-ve (api 404; dữ liệu cancelled/qr null bị schema từ chối) → empty-state, không ticket-card-tear', async ({
      page,
    }) => {
      // `SharedTicketView` chỉ nhận `valid`/`checked_in` và luôn có `qr`: Vé đã hủy không tới được nhánh thẻ ở trang này.
      await mockShared(page, () => ({ status: 200, body: { ...VIEW, status: 'cancelled', qr: null } }));
      await page.goto(`/xem-ve#${shareToken(1)}`);
      await expect(emptyState(page)).toContainText('Không tìm thấy Vé');
      await expect(card(page)).toHaveCount(0);
      await expect(page.locator('[data-slot="ticket-card-tear"]')).toHaveCount(0);
      await expect(page.locator('[data-slot="qr-plate"]')).toHaveCount(0);
    });

    test('đang tải: skeleton theo hình thẻ (pill chỗ badge, vỏ bo 28 hairline, khối cuống, dòng nhãn + tấm QR 228px) trước khi có dữ liệu', async ({
      page,
    }) => {
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/v1/shared-tickets/*', async (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        await gate;
        return reply(route, { status: 200, body: VIEW });
      });
      await page.goto(`/xem-ve#${shareToken(1)}`);
      const loading = page.locator('[role="status"][aria-busy="true"]');
      await expect(loading).toContainText('Đang tải Vé');
      const skeleton = loading.locator('[data-slot="skeleton"]');
      await expect(skeleton).toHaveAttribute('aria-hidden', 'true');
      await expect(skeleton).toHaveCSS('border-top-left-radius', '28px');
      await expect(skeleton).toHaveCSS('box-shadow', /0px 0px 0px 1px/);
      // Chỗ badge trạng thái: pill 24px `aria-hidden` ngay trên vỏ.
      const badge = loading.locator('> div').first();
      await expect(badge).toHaveAttribute('aria-hidden', 'true');
      await expect(badge).not.toHaveAttribute('data-slot', 'skeleton');
      await expect(badge).toHaveCSS('animation-name', /pulse/);
      const badgeBox = (await badge.boundingBox())!;
      expect(badgeBox.height).toBe(24);
      expect(badgeBox.y + badgeBox.height).toBeLessThanOrEqual((await skeleton.boundingBox())!.y);

      const [stub, zone] = await skeleton.locator('> div').all();
      await expect(stub!).toHaveCSS('border-top-left-radius', '28px');
      await expect(stub!).toHaveCSS('border-bottom-left-radius', '0px');
      // Vùng QR: dòng nhãn (cao 20 như `label`) rồi tấm QR 228px.
      const [label, plateBlock] = await zone!.locator('> div').all();
      const labelBox = (await label!.boundingBox())!;
      expect(labelBox.height).toBe(20);
      const plate = (await plateBlock!.boundingBox())!;
      expect([plate.width, plate.height]).toEqual([228, 228]);
      expect(plate.y).toBeGreaterThan(labelBox.y + labelBox.height);
      await expect(card(page)).toHaveCount(0);

      release();
      await expect(card(page)).toHaveCount(1);
      await expect(loading).toHaveCount(0);
    });

    test('320px: không cuộn ngang (lỗ bấm nằm trong lề trang); QR đen trên tấm trắng', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await mockShared(page, () => ({ status: 200, body: { ...VIEW, status: 'checked_in' } }));
      await page.goto(`/xem-ve#${shareToken(1)}`);
      await expect(card(page)).toHaveCount(1);
      await expect(card(page).locator('[data-slot="qr-plate"]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      const notches = card(page).locator('[data-slot="ticket-card-tear"] > span');
      await expect(notches).toHaveCount(2);
      for (const notch of await notches.all()) {
        const box = (await notch.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

// Story 12.14-c (Quyết định 3): tên Sự kiện trên thẻ vé `display-xs` 34px, line-height 38 (trước 34): tên hai dòng không
// để dấu chồng dòng dưới chạm chân chữ dòng trên.
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await mockIdentityApi(page);
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('thẻ vé: tên Sự kiện display-xs 34px, line-height 38px', async ({ page }) => {
      await mockShared(page, () => ({ status: 200, body: VIEW }));
      await page.goto(`/xem-ve#${shareToken(1)}`);
      const title = stubOf(page).locator('p').filter({ hasText: EVENT_NAME });
      await expect(title).toHaveCSS('font-size', '34px');
      await expect(title).toHaveCSS('line-height', '38px');
    });
  });
}
