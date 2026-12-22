import type { Locator, Page } from '@playwright/test';

import { fakeCamera, recordScanSound, type CameraMode, type CameraSize } from './checkin-camera';
import { cssColor, hex, over, pixel, ratio } from './contrast';
import {
  eventAccessRevoked,
  EVENT_ACCESS_REVOKED_MESSAGE,
  CHECKIN_LIVE_URL,
  checkinEvent,
  checkinEventCancelled,
  EVENT_CANCELLED_NOTE,
  EVENT_ENDED_MESSAGE,
  EVENT_ENDED_NOTE,
  eventEnded,
  mockCheckinApi,
  NO_LONGER_CHECKER_TITLE,
  scanResult,
  type CheckinHandler,
} from './checkin-mock';
import { expect, test } from './fixtures';
import {
  apiError,
  corsHeaders,
  me,
  MEMBER_DISPLAY_NAME,
  memberMe,
  mockIdentityApi,
  unauthenticated,
  WEB_ORIGIN,
  type Call,
  type Reply,
} from './identity-mock';
import { fakeEventSource, setVisibility } from './live-mock';
import { eventMembership, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';
import { recordWakeLock } from './wake-lock-mock';

/*
 * Màn quét `/events/:eventId` (Story 5.3) với API giả và camera giả (`canvas.captureStream()` vẽ Mã QR do `qrcode` sinh,
 * giải mã thật bằng jsQR): "Bật camera" ở mọi lần vào, bị từ chối / không có camera, quét xanh (số đã check-in tải lại),
 * quét lặp, đỏ (đã check-in, Vé không hợp lệ) có âm thanh, mất quyền giữa chừng, 5xx, rời màn (tab ẩn, rời trang), hai
 * mã liên tiếp, 320px. Tải Sự kiện (401, 403, lỗi) ở `checkin-event-load.spec.ts`.
 *
 * Story 5.4 (mất mạng, UX-DR31): "Đang gửi…" sau 1 giây, hạn 3 giây rồi `offline-banner` + camera tạm dừng + gửi lại
 * cùng `scanId` mỗi 1 giây, lỗi mạng ngay, trình duyệt báo offline khi rảnh, 320px khi offline.
 *
 * Story 5.7 (số ở đỉnh tự cập nhật): tín hiệu SSE `…/live` (`EventSource` giả điều khiển được) → tải lại số; không có SSE
 * (503 mặc định của API giả) → polling 10 giây; 403 khi tải lại sau tín hiệu → màn hết quyền, stream đóng, thôi polling.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải Pickleball Mở rộng CLB Sóng Xanh 2026';
const SCAN_PATH = `/events/${EVENT_ID}`;
const SCAN_API = `/checkin/events/${EVENT_ID}/scans`;
const EVENT_API = `/checkin/events/${EVENT_ID}`;
const SEND_FAILED = 'Chưa gửi được kết quả quét. Quét lại mã.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const ticketId = (n: number) => `019a3b2c-0b00-7abc-8def-${String(n).padStart(12, '0')}`;
/** Mã QR vé dạng thật `t<k>.<ticketId>.<sig>` (chữ ký giả 43 ký tự base64url). */
const ticketCode = (n: number) => `t1.${ticketId(n)}.${String(n).padStart(43, 'Q')}`;

const OK = { outcome: 'ok', holderName: 'Nguyễn Văn Minh', seq: 2, count: 2, ticketTypeName: 'Đôi nam' };

type ScanBody = { code: string; scanId: string };

const scans = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path === SCAN_API).map((c) => c.body as ScanBody);
const eventLoads = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === EVENT_API).length;
const liveLoads = (calls: Call[]) => calls.filter((c) => c.method === 'GET' && c.path === `${EVENT_API}/live`).length;

const enableButton = (page: Page) => page.getByRole('button', { name: 'Bật camera' });
const overlay = (page: Page) => page.locator('[data-slot="scan-result-overlay"]');
const viewport = (page: Page) => page.locator('[data-slot="scanner-viewport"]');
const manualLookup = (page: Page) => page.getByRole('button', { name: 'Tra tay' });
const offlineBanner = (page: Page) => page.locator('[data-slot="offline-banner"]');
const sendFailedStrip = (page: Page) => viewport(page).locator('[data-slot="status-banner"]');
const sendingLine = (page: Page) => page.locator('[data-slot="scanner-sending"]');
const pausedCover = (page: Page) => page.locator('[data-slot="scanner-paused"]');
const statusLine = (page: Page) => page.locator('[data-slot="scanner-status"]');

const OFFLINE_TEXT = 'Mất kết nối — chưa quét được';
const PAUSED_TEXT = 'Camera tạm dừng · tự thử lại';
const SENDING_TEXT = 'Đang gửi…';
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Setup = {
  /** Sự kiện được giao trong `GET /me/memberships` (Story 11.1: hơn một thì tên Sự kiện là link về "Sự kiện được giao"). */
  assignedEvents?: readonly unknown[];
  /** `GET /identity/me`; mặc định Tài khoản Tickee đã đồng ý. */
  account?: Reply;
  camera?: CameraMode;
  cameraSize?: CameraSize;
  scan?: CheckinHandler;
  event?: CheckinHandler;
};

/** Đã đăng nhập; camera giả, âm thanh và Wake Lock ghi lại; API CTV giả. */
async function openScanScreen(
  page: Page,
  { camera: mode = 'grant', cameraSize, scan, event, assignedEvents = [], account }: Setup = {},
) {
  const camera = await fakeCamera(page, mode, cameraSize);
  const sound = await recordScanSound(page);
  const wakeLock = await recordWakeLock(page);
  await mockIdentityApi(page, { 'GET /identity/me': () => account ?? me(CONSENTED) });
  // Menu tài khoản và tên Sự kiện ở đỉnh Màn quét (Story 11.1) đọc memberships.
  await page.route('**/v1/me/memberships', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: corsHeaders(WEB_ORIGIN) })
      : route.fulfill({
          status: 200,
          headers: { ...corsHeaders(WEB_ORIGIN), 'content-type': 'application/json' },
          body: JSON.stringify({ organizations: [], events: assignedEvents }),
        }),
  );
  const calls = await mockCheckinApi(page, {
    [`GET ${EVENT_API}`]: event ?? (() => checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: 3, validTicketCount: 10 })),
    ...(scan ? { [`POST ${SCAN_API}`]: scan } : {}),
  });
  await page.goto(SCAN_PATH);
  return { camera, sound, wakeLock, calls };
}

/** Bấm "Bật camera" và chờ camera chạy (track sống, khung camera hiện). */
async function startCamera(page: Page, camera: Awaited<ReturnType<typeof fakeCamera>>) {
  await enableButton(page).click();
  await expect(viewport(page)).toBeVisible();
  await expect.poll(async () => (await camera.state()).live).toBe(1);
}

/** Phần tử (`data-slot`) được ghi giờ xuất hiện / rời DOM. */
const WATCHED_SLOTS = ['scan-result-overlay', 'offline-banner', 'scanner-sending'] as const;
type WatchedSlot = (typeof WATCHED_SLOTS)[number];

type RawTimeline = {
  /** Giờ gửi mỗi `POST …/scans` và body (chuỗi JSON) của lần gửi đó, cùng thứ tự. */
  sends: number[];
  bodies: string[];
  shown: Record<string, number[]>;
  hidden: Record<string, number[]>;
};

type ScanTimeline = RawTimeline & {
  /** Giờ overlay kết quả rời DOM. */
  closes: number[];
  shown: Record<WatchedSlot, number[]>;
  hidden: Record<WatchedSlot, number[]>;
};

/**
 * Ghi giờ (đồng hồ của trang) mỗi lần gửi `POST …/scans` (bọc `fetch`, kèm body) và mỗi lần overlay kết quả,
 * `offline-banner`, "Đang gửi…" xuất hiện / rời DOM (`MutationObserver`), để đo khoảng cách giữa các mốc.
 */
async function recordScanTimeline(page: Page): Promise<() => Promise<ScanTimeline>> {
  await page.addInitScript((slots: readonly string[]) => {
    const timeline: RawTimeline = { sends: [], bodies: [], shown: {}, hidden: {} };
    for (const slot of slots) {
      timeline.shown[slot] = [];
      timeline.hidden[slot] = [];
    }
    (window as unknown as { __scanTimeline: RawTimeline }).__scanTimeline = timeline;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (method === 'POST' && url.pathname.endsWith('/scans')) {
        timeline.sends.push(Date.now());
        timeline.bodies.push(typeof init?.body === 'string' ? init.body : '');
      }
      return nativeFetch(input, init);
    };
    const has = (node: Node, slot: string) =>
      node instanceof Element && (node.matches(`[data-slot="${slot}"]`) || node.querySelector(`[data-slot="${slot}"]`) !== null);
    new MutationObserver((records) => {
      const now = Date.now();
      for (const record of records) {
        for (const slot of slots) {
          for (const node of record.addedNodes) if (has(node, slot)) timeline.shown[slot]!.push(now);
          for (const node of record.removedNodes) if (has(node, slot)) timeline.hidden[slot]!.push(now);
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, WATCHED_SLOTS);
  return async () => {
    const raw = await page.evaluate(() => (window as unknown as { __scanTimeline: RawTimeline }).__scanTimeline);
    return {
      ...raw,
      shown: raw.shown as ScanTimeline['shown'],
      hidden: raw.hidden as ScanTimeline['hidden'],
      closes: raw.hidden['scan-result-overlay']!,
    };
  };
}

/**
 * Nút nằm trọn trong màn hình (sai số làm tròn < 1px) và không bị phần tử khác che: điểm giữa trúng chính nút. Nút bị
 * tắt có `pointer-events: none` (hit-test bỏ qua) nên bật tạm `pointer-events` trong lúc kiểm.
 */
async function expectReachable(page: Page, locator: Locator) {
  const box = (await locator.boundingBox())!;
  const size = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThan(size.height + 1);
  expect(box.x + box.width).toBeLessThan(size.width + 1);
  const hit = await locator.evaluate((el: HTMLElement) => {
    const previous = el.style.pointerEvents;
    el.style.pointerEvents = 'auto';
    try {
      const rect = el.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return top !== null && (top === el || el.contains(top));
    } finally {
      el.style.pointerEvents = previous;
    }
  });
  expect(hit).toBe(true);
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('vào màn: "Bật camera" có tên Sự kiện, chưa xin camera; không SiteHeader; viewport-fit=cover chỉ ở Màn quét', async ({
  page,
}) => {
  const { camera, wakeLock } = await openScanScreen(page);
  await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
  await expect(enableButton(page)).toBeVisible();
  // "Tra tay" luôn hiện và bật (Story 5.5: mở `manual-lookup`, kiểm ở `checkin-lookup.spec.ts`).
  await expect(manualLookup(page)).toBeEnabled();
  await expect(page.getByText('Tra tay sắp có')).toHaveCount(0);
  await expect(viewport(page)).toHaveCount(0);
  expect((await camera.state()).calls).toEqual([]);
  expect((await wakeLock()).requests).toBe(0);
  await expect(page.getByRole('link', { name: 'Tickee — Trang chủ' })).toHaveCount(0);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);

  // Trang khác giữ viewport gốc (không `cover`).
  await page.goto('/xem-ve');
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute('content', /viewport-fit/);
});

test('Story 11.1: đỉnh Màn quét có tên Sự kiện và menu tài khoản (cả lúc camera chạy); một Sự kiện được giao thì tên không là link', async ({
  page,
}) => {
  const { camera } = await openScanScreen(page, {
    account: memberMe(),
    assignedEvents: [eventMembership(EVENT_ID, ['checkin.scan', 'checkin.lookup'], { eventName: EVENT_NAME })],
  });
  const menuButton = page.getByRole('button', { name: `Tài khoản: ${MEMBER_DISPLAY_NAME}` });
  await expect(menuButton).toBeVisible();
  await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
  await expect(page.locator('[data-slot="checkin-event-title-link"]')).toHaveCount(0);
  await startCamera(page, camera);
  await expect(viewport(page).getByRole('button', { name: `Tài khoản: ${MEMBER_DISPLAY_NAME}` })).toBeVisible();
  await menuButton.click();
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Chuyển giao diện', 'Đăng xuất']);
});

test('Story 11.1: được giao nhiều Sự kiện → chạm tên Sự kiện về "Sự kiện được giao" (/btc)', async ({ page }) => {
  await openScanScreen(page, {
    account: memberMe(),
    assignedEvents: [
      eventMembership(EVENT_ID, ['checkin.scan', 'checkin.lookup'], { eventName: EVENT_NAME }),
      eventMembership('019a3b2c-0a02-7abc-8def-0123456789ab', ['orders.view'], { eventName: 'Sự kiện khác' }),
    ],
  });
  const link = page.locator('[data-slot="checkin-event-title-link"]');
  await expect(link).toHaveAttribute('href', '/btc');
  await expect(link).toContainText(EVENT_NAME);
});

test('quét xanh: body POST có đúng code + scanId uuid; overlay xanh, bíp nhẹ, tự đóng rồi tải lại số đã check-in; giữ màn hình sáng', async ({
  page,
}) => {
  let checkedIn = 3;
  const { camera, sound, wakeLock, calls } = await openScanScreen(page, {
    event: () => checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: checkedIn, validTicketCount: 10 }),
    scan: () => {
      checkedIn = 4;
      return scanResult(OK);
    },
  });
  await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
  await startCamera(page, camera);
  expect((await camera.state()).calls).toEqual([{ video: { facingMode: { ideal: 'environment' } }, audio: false }]);
  await expect(page.locator('[data-slot="scanner-count"]')).toHaveText('Đã check-in 3/10');
  await expect(manualLookup(page)).toBeEnabled();
  await expect.poll(async () => (await wakeLock()).requests).toBe(1);
  // Chạm "Bật camera" đã mở khóa âm thanh.
  expect((await sound()).unlocks).toBe(1);

  const loadsBefore = eventLoads(calls);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toBeVisible();
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
  await expect(overlay(page)).toHaveAttribute('aria-live', 'assertive');
  await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Thành công');
  await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveText('Nguyễn Văn Minh · Vé 2/2 · Đôi nam');
  await expect(overlay(page).getByRole('button', { name: 'Chạm để quét tiếp' })).toHaveCount(0);
  expect((await sound()).tones).toEqual(['sine']);

  const sent = scans(calls);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.code).toBe(ticketCode(1));
  expect(sent[0]!.scanId).toMatch(UUID);
  expect(Object.keys(sent[0]!).sort()).toEqual(['code', 'scanId']);

  await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });
  await expect.poll(() => eventLoads(calls)).toBeGreaterThan(loadsBefore);
  await expect(page.locator('[data-slot="scanner-count"]')).toHaveText('Đã check-in 4/10');
  // Mã QR vé không bao giờ vào URL nào.
  expect(page.url()).not.toContain(ticketCode(1));
});

const FRAME_SIZES: [string, CameraSize][] = [
  ['ngang 1280×720', { width: 1280, height: 720 }],
  ['dọc 720×1280', { width: 720, height: 1280 }],
];
for (const [label, size] of FRAME_SIZES) {
  test(`quét xanh với khung hình ${label}: cắt vùng vuông giữa, thu về 480px, gửi đúng code`, async ({ page }) => {
    const { camera, calls } = await openScanScreen(page, { cameraSize: size, scan: () => scanResult(OK) });
    await startCamera(page, camera);
    await expect
      .poll(() => page.locator('[data-slot="scanner-camera"] video').evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight]))
      .toEqual([size.width, size.height]);
    await camera.show(ticketCode(7));
    await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
    expect(scans(calls).map((b) => b.code)).toEqual([ticketCode(7)]);
  });
}

test('quét lặp: cùng mã ngay sau khi overlay đóng không gửi lại; quá 2 giây thì gửi với scanId mới → trung tính, im lặng', async ({
  page,
}) => {
  let n = 0;
  const timeline = await recordScanTimeline(page);
  const { camera, sound, calls } = await openScanScreen(page, {
    scan: () => (n++ === 0 ? scanResult(OK) : scanResult({ outcome: 'recent' })),
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');

  // Mã vẫn trong khung suốt: lần gửi kế tiếp đến sau khi overlay xanh đóng, không sớm hơn 2 giây.
  await expect(overlay(page)).toHaveAttribute('data-tone', 'neutral', { timeout: 8000 });
  const { sends, closes } = await timeline();
  expect(sends).toHaveLength(2);
  const closedAt = closes[0]!;
  expect(sends[0]!).toBeLessThan(closedAt);
  expect(sends.filter((t) => t >= closedAt && t - closedAt < 2000)).toEqual([]);
  expect(sends[1]! - closedAt).toBeGreaterThanOrEqual(2000);
  await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Bạn vừa check-in Vé này');
  await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveCount(0);
  const sent = scans(calls);
  expect(sent).toHaveLength(2);
  expect(sent[1]!.code).toBe(ticketCode(1));
  expect(sent[1]!.scanId).toMatch(UUID);
  expect(sent[1]!.scanId).not.toBe(sent[0]!.scanId);
  // Trung tính không kêu; chỉ có tiếng bíp của lần xanh.
  expect((await sound()).tones).toEqual(['sine']);
  await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });
});

test('đỏ: "Đã check-in lúc HH:MM · bởi {người}" và "Vé không hợp lệ" có âm thanh cảnh báo, giữ tới khi chạm', async ({
  page,
}) => {
  const { camera, sound, calls } = await openScanScreen(page, {
    scan: (request) => {
      const { code } = request.postDataJSON() as ScanBody;
      return code === ticketCode(1)
        ? scanResult({ outcome: 'already', checkedInAt: '2026-11-25T00:42:00.000Z', checkedBy: { kind: 'name', name: 'Trần Hùng' } })
        : scanResult({ outcome: 'invalid', reason: 'OTHER_EVENT' });
    },
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'danger');
  await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Đã check-in');
  // Giờ Việt Nam (00:42Z = 07:42).
  await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveText('lúc 07:42 · bởi Trần Hùng');
  await expect.poll(async () => (await sound()).tones).toEqual(['square', 'square']);
  // Không tự đóng.
  await page.waitForTimeout(2000);
  await expect(overlay(page)).toBeVisible();
  expect(scans(calls)).toHaveLength(1);
  // Chạm bất kỳ đâu để đóng; lần chạm đó mở khóa âm thanh lại.
  const unlocksBefore = (await sound()).unlocks;
  await overlay(page).click({ position: { x: 24, y: 120 } });
  await expect(overlay(page)).toHaveCount(0);
  expect((await sound()).unlocks).toBe(unlocksBefore + 1);

  await camera.show(ticketCode(2));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'danger');
  await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Vé không hợp lệ');
  await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveText('Vé của Sự kiện khác');
  await expect.poll(async () => (await sound()).tones).toEqual(['square', 'square', 'square', 'square']);
  const next = overlay(page).getByRole('button', { name: 'Chạm để quét tiếp' });
  await expect(next).toBeFocused();
  const unlocksBeforeNext = (await sound()).unlocks;
  await next.click();
  await expect(overlay(page)).toHaveCount(0);
  expect((await sound()).unlocks).toBe(unlocksBeforeNext + 1);
  expect(scans(calls).map((b) => b.code)).toEqual([ticketCode(1), ticketCode(2)]);
});

// Story 12.1, AC thứ tự lớp, nửa "lớp phủ quét nằm trên toast" (`z-[70]` trên toast `60`; nửa "toast trên Sheet/Dialog"
// ở `theme.spec.ts`). Toast lấy từ `?notice=` (`NoticeToast` ở layout gốc).
test('Story 12.1: lớp phủ kết quả quét nằm trên toast', async ({ page }) => {
  const { camera } = await openScanScreen(page, {
    scan: () => scanResult({ outcome: 'invalid', reason: 'OTHER_EVENT' }),
  });
  await page.goto(`${SCAN_PATH}?notice=consent-declined`);
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText('Bạn cần đồng ý để dùng Tickee.');
  // `NoticeToast` xóa tham số bằng `router.replace`; chờ xong để màn quét không dựng lại giữa chừng.
  await expect(page).not.toHaveURL(/notice=/);

  /** Phần tử trên cùng tại tâm toast. */
  const topAtToast = () =>
    page.evaluate(() => {
      const rect = document.querySelector('[data-sonner-toast]')!.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (top?.closest('[data-slot="scan-result-overlay"]')) return 'scan-result-overlay';
      return top?.closest('[data-sonner-toast]') ? 'toast' : (top?.tagName ?? null);
    });
  await expect.poll(topAtToast).toBe('toast');

  // Con trỏ nằm trên toast thì Sonner dừng hẹn giờ tự đóng (4 giây), nên bật camera bằng bàn phím.
  await toast.hover();
  await enableButton(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await camera.state()).live).toBe(1);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'danger');
  expect(await topAtToast()).toBe('scan-result-overlay');
});

test('hai mã khác nhau liên tiếp: không có request thứ hai khi request đầu chưa xong; mỗi request một scanId riêng', async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  let n = 0;
  const { camera, calls } = await openScanScreen(page, {
    scan: async () => {
      if (n++ === 0) await held;
      return scanResult(OK);
    },
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect.poll(() => scans(calls).length).toBe(1);

  // Request đầu còn treo: đổi sang mã khác, vẫn không gửi gì thêm.
  await camera.show(ticketCode(2));
  await page.waitForTimeout(1000);
  expect(scans(calls)).toHaveLength(1);
  await expect(overlay(page)).toHaveCount(0);

  release();
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
  // Overlay còn mở: vẫn khóa.
  expect(scans(calls)).toHaveLength(1);
  await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });
  await expect.poll(() => scans(calls).length).toBe(2);

  const [first, second] = scans(calls);
  expect(first!.code).toBe(ticketCode(1));
  expect(second!.code).toBe(ticketCode(2));
  expect(first!.scanId).toMatch(UUID);
  expect(second!.scanId).toMatch(UUID);
  expect(second!.scanId).not.toBe(first!.scanId);
});

test('5xx khi gửi: không đỏ, không offline-banner, dải "Chưa gửi được kết quả quét. Quét lại mã."; quét lại bằng scanId mới', async ({
  page,
}) => {
  let mode: 'error' | 'ok' = 'error';
  const { camera, sound, calls } = await openScanScreen(page, {
    scan: () => (mode === 'error' ? apiError(503, 'SERVICE_UNAVAILABLE') : scanResult(OK)),
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(sendFailedStrip(page)).toHaveText(SEND_FAILED);
  // Bỏ mã khỏi khung: lần quét lại chỉ xảy ra khi test đưa mã vào lại.
  await camera.show(null);
  await expect(sendFailedStrip(page)).toHaveAttribute('data-tone', 'warning');
  await expect(overlay(page)).toHaveCount(0);
  await expect(offlineBanner(page)).toHaveCount(0);
  await expect(pausedCover(page)).toHaveCount(0);
  expect((await sound()).tones).toEqual([]);
  // Có phản hồi (503): không gửi lại cùng scanId.
  await page.waitForTimeout(1500);
  expect(scans(calls)).toHaveLength(1);

  // Trình duyệt báo offline khi dải đang hiện: offline-banner thắng, hai dải không hiện cùng lúc.
  await page.context().setOffline(true);
  await expect(offlineBanner(page)).toBeVisible();
  await expect(sendFailedStrip(page)).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(offlineBanner(page)).toHaveCount(0);
  await expect(sendFailedStrip(page)).toHaveText(SEND_FAILED);

  // Quét lại cùng mã (sau 2 giây bỏ qua mã lặp) bằng scanId mới.
  mode = 'ok';
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success', { timeout: 5000 });
  await expect(sendFailedStrip(page)).toHaveCount(0);
  await expect(offlineBanner(page)).toHaveCount(0);
  const sent = scans(calls);
  expect(sent).toHaveLength(2);
  expect(sent.every((b) => b.code === ticketCode(1))).toBe(true);
  expect(sent[1]!.scanId).not.toBe(sent[0]!.scanId);
});

test('chậm 1–3 giây: "Đang gửi…" (aria-live polite) từ giây 1, ẩn khi overlay hiện; không offline-banner, không gửi lại', async ({
  page,
}) => {
  const timeline = await recordScanTimeline(page);
  const { camera, calls } = await openScanScreen(page, {
    scan: async () => {
      await sleep(1500);
      return scanResult(OK);
    },
  });
  await startCamera(page, camera);
  await expect(statusLine(page)).toHaveAttribute('aria-live', 'polite');
  await camera.show(ticketCode(1));
  await expect(sendingLine(page)).toHaveText(SENDING_TEXT);
  await expect(statusLine(page)).toHaveText(SENDING_TEXT);
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success', { timeout: 4000 });
  await expect(sendingLine(page)).toHaveCount(0);

  const { sends, shown, hidden } = await timeline();
  expect(sends).toHaveLength(1);
  expect(shown['scanner-sending']).toHaveLength(1);
  const sendingAfter = shown['scanner-sending'][0]! - sends[0]!;
  expect(sendingAfter).toBeGreaterThanOrEqual(950);
  expect(sendingAfter).toBeLessThan(1500);
  // Ẩn cùng lúc overlay hiện.
  expect(Math.abs(hidden['scanner-sending'][0]! - shown['scan-result-overlay'][0]!)).toBeLessThan(300);
  expect(shown['offline-banner']).toEqual([]);
  expect(scans(calls)).toHaveLength(1);
});

test('treo quá 3 giây: offline-banner + camera tạm dừng lúc 3 giây; gửi lại cùng code và scanId; phản hồi tới thì banner ẩn, overlay xanh', async ({
  page,
}) => {
  const timeline = await recordScanTimeline(page);
  let n = 0;
  const { camera, sound, calls } = await openScanScreen(page, {
    scan: async () => {
      // Lần đầu treo quá hạn 3 giây của client (client hủy trước khi có phản hồi); lần gửi lại trả xanh.
      if (n++ === 0) await sleep(3500);
      return scanResult(OK);
    },
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(sendingLine(page)).toHaveText(SENDING_TEXT);
  await expect(offlineBanner(page)).toBeVisible({ timeout: 4000 });
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success', { timeout: 4000 });
  await expect(offlineBanner(page)).toHaveCount(0);
  expect((await sound()).tones).toEqual(['sine']);

  const { sends, bodies, shown, hidden } = await timeline();
  expect(sends).toHaveLength(2);
  // Mọi body giống hệt nhau: cùng code, cùng scanId.
  expect(new Set(bodies).size).toBe(1);
  const sent = scans(calls);
  expect(sent).toHaveLength(2);
  expect(sent[0]!.code).toBe(ticketCode(1));
  expect(sent[0]!.scanId).toMatch(UUID);
  expect(sent[1]).toEqual(sent[0]);
  // Banner hiện ở ~3 giây, thay "Đang gửi…"; gửi lại 1 giây sau đó; banner ẩn khi overlay xanh hiện.
  expect(shown['offline-banner']).toHaveLength(1);
  const bannerAfter = shown['offline-banner'][0]! - sends[0]!;
  expect(bannerAfter).toBeGreaterThanOrEqual(2950);
  expect(bannerAfter).toBeLessThan(3800);
  expect(shown['scanner-sending'][0]! - sends[0]!).toBeLessThan(bannerAfter);
  expect(Math.abs(hidden['scanner-sending'][0]! - shown['offline-banner'][0]!)).toBeLessThan(300);
  expect(sends[1]! - sends[0]!).toBeGreaterThanOrEqual(3950);
  expect(sends[1]! - sends[0]!).toBeLessThan(5000);
  expect(Math.abs(hidden['offline-banner'][0]! - shown['scan-result-overlay'][0]!)).toBeLessThan(300);
});

test('lỗi mạng ngay: offline-banner trên tên Sự kiện, camera tạm dừng (track vẫn chạy), "Tra tay" vẫn bật; gửi lại mỗi 1 giây cùng scanId; mã mới không được gửi tới khi banner ẩn và overlay đóng', async ({
  page,
}) => {
  const timeline = await recordScanTimeline(page);
  let failing = true;
  const { camera, sound, calls } = await openScanScreen(page, {
    scan: () => (failing ? 'abort' : scanResult(OK)),
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));

  const banner = offlineBanner(page);
  await expect(banner).toHaveText(OFFLINE_TEXT);
  await expect(banner).toHaveAttribute('role', 'status');
  await expect(banner.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  // Trên cùng màn: trên tên Sự kiện.
  const bannerBox = (await banner.boundingBox())!;
  const headingBox = (await page.getByRole('heading', { name: EVENT_NAME }).boundingBox())!;
  expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(headingBox.y);
  await expect(page.locator('[data-slot="scanner-camera"]')).toHaveAttribute('data-paused', '');
  await expect(pausedCover(page)).toBeVisible();
  await expect(statusLine(page)).toHaveText(PAUSED_TEXT);
  await expect(sendFailedStrip(page)).toHaveCount(0);
  await expect(manualLookup(page)).toBeVisible();
  await expect(manualLookup(page)).toBeEnabled();
  expect((await camera.state()).live).toBe(1);
  await expect(overlay(page)).toHaveCount(0);

  // Banner đang hiện: đổi sang mã khác, không có request nào cho mã đó.
  await expect.poll(() => scans(calls).length, { timeout: 5000 }).toBeGreaterThanOrEqual(3);
  await camera.show(ticketCode(2));
  await page.waitForTimeout(1200);
  expect(scans(calls).every((b) => b.code === ticketCode(1))).toBe(true);
  await expect(banner).toBeVisible();
  expect((await sound()).tones).toEqual([]);

  failing = false;
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success', { timeout: 3000 });
  await expect(banner).toHaveCount(0);
  await expect(pausedCover(page)).toHaveCount(0);
  await expect(page.locator('[data-slot="scanner-camera"]')).not.toHaveAttribute('data-paused');
  // Overlay xanh tự đóng → mã mới được gửi với scanId mới.
  await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });
  await expect.poll(() => scans(calls).filter((b) => b.code === ticketCode(2)).length, { timeout: 5000 }).toBe(1);
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');

  const sent = scans(calls);
  const retried = sent.filter((b) => b.code === ticketCode(1));
  expect(retried.length).toBeGreaterThanOrEqual(4);
  expect(new Set(retried.map((b) => b.scanId)).size).toBe(1);
  expect(sent.find((b) => b.code === ticketCode(2))!.scanId).not.toBe(retried[0]!.scanId);

  const { sends, bodies, shown, closes } = await timeline();
  // Banner hiện ngay sau lần gửi lỗi đầu tiên; các lần gửi lại cách nhau ~1 giây.
  expect(shown['offline-banner'][0]! - sends[0]!).toBeLessThan(800);
  const firstOfCode2 = bodies.findIndex((b) => b.includes(ticketCode(2)));
  for (let i = 1; i < firstOfCode2; i++) {
    const gap = sends[i]! - sends[i - 1]!;
    expect(gap, `${i}`).toBeGreaterThanOrEqual(950);
    expect(gap, `${i}`).toBeLessThan(2000);
  }
  expect(sends[firstOfCode2]!).toBeGreaterThanOrEqual(closes[0]!);
});

test('trình duyệt báo offline khi rảnh: offline-banner + camera tạm dừng, mã trước camera không gửi; có mạng lại thì banner ẩn và quét tiếp', async ({
  page,
}) => {
  const { camera, calls } = await openScanScreen(page, { scan: () => scanResult(OK) });
  await startCamera(page, camera);
  await expect(offlineBanner(page)).toHaveCount(0);

  await page.context().setOffline(true);
  await expect(offlineBanner(page)).toHaveText(OFFLINE_TEXT);
  await expect(pausedCover(page)).toBeVisible();
  await expect(statusLine(page)).toHaveText(PAUSED_TEXT);
  await camera.show(ticketCode(1));
  await page.waitForTimeout(1500);
  expect(scans(calls)).toHaveLength(0);
  expect((await camera.state()).live).toBe(1);

  // Bỏ mã khỏi khung trước khi có mạng lại: nếu mã đã bị giải mã lúc offline, TanStack tạm dừng lần gửi đó rồi gửi khi
  // có mạng, nên vẫn có request. Không có request nào chứng tỏ lúc offline không giải mã. Chờ khung trắng tới `<video>`
  // (camera giả vẽ lại mỗi 100ms) để lúc có mạng không giải mã nhầm khung cũ còn mã; lần gửi đã tạm dừng thì vẫn bị bắt.
  await camera.show(null);
  await page.waitForTimeout(500);
  await page.context().setOffline(false);
  await expect(offlineBanner(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(scans(calls)).toHaveLength(0);

  // Có mạng: quét tiếp.
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success', { timeout: 3000 });
  const sent = scans(calls);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.code).toBe(ticketCode(1));
});

test('gửi lại nhiều lần rồi nhận 403 EVENT_ACCESS_REVOKED: màn hết quyền, offline-banner biến mất, camera tắt, thôi gửi lại', async ({
  page,
}) => {
  let n = 0;
  const { camera, calls } = await openScanScreen(page, { scan: () => (n++ < 2 ? 'abort' : eventAccessRevoked()) });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(offlineBanner(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible({ timeout: 5000 });
  await expect(offlineBanner(page)).toHaveCount(0);
  await expect(viewport(page)).toHaveCount(0);
  await expect(overlay(page)).toHaveCount(0);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await page.waitForTimeout(1500);
  const sent = scans(calls);
  expect(sent).toHaveLength(3);
  expect(new Set(sent.map((b) => b.scanId)).size).toBe(1);
});

test('mất quyền giữa chừng: POST scans → 403 EVENT_ACCESS_REVOKED → màn hết quyền với câu của api, camera tắt, nhả Wake Lock; stream số liệu đóng, không tải lại khi tab hiện lại (Story 5.7)', async ({
  page,
}) => {
  const sse = await fakeEventSource(page, { url: CHECKIN_LIVE_URL });
  const { camera, wakeLock, calls } = await openScanScreen(page, { scan: eventAccessRevoked });
  await startCamera(page, camera);
  await expect.poll(async () => (await wakeLock()).requests).toBe(1);
  await expect.poll(sse.count).toBe(1);
  const beforeOpen = eventLoads(calls);
  await sse.open();
  await expect.poll(() => eventLoads(calls)).toBe(beforeOpen + 1);
  await camera.show(ticketCode(1));
  await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible();
  // Thu hồi (Story 5.6): không có dòng "Sự kiện đã kết thúc.".
  await expect(page.getByText(EVENT_ENDED_NOTE, { exact: true })).toHaveCount(0);
  await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
  await expect(viewport(page)).toHaveCount(0);
  await expect(overlay(page)).toHaveCount(0);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await wakeLock()).released).toBe(1);
  // Không tự bật lại camera.
  await page.waitForTimeout(500);
  expect((await camera.state()).calls).toHaveLength(1);

  // Lần tải Sự kiện vẫn 200, nhưng màn hết quyền đã hiện: stream đóng, tab hiện lại không tải lại, không mở lại stream.
  await expect.poll(async () => (await sse.all()).map((s) => s.readyState)).toEqual([2]);
  const loads = eventLoads(calls);
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await page.waitForTimeout(1_500);
  expect(eventLoads(calls)).toBe(loads);
  expect(await sse.count()).toBe(1);
});

test('Sự kiện vừa kết thúc khi đang quét (Story 5.6): POST scans → 403 EVENT_ENDED → màn hết quyền kèm "Sự kiện đã kết thúc.", camera tắt, không gửi lại', async ({
  page,
}) => {
  const { camera, wakeLock, calls } = await openScanScreen(page, { scan: eventEnded });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(page.getByRole('heading', { name: EVENT_ENDED_MESSAGE })).toBeVisible();
  await expect(page.getByText(EVENT_ENDED_NOTE, { exact: true })).toBeVisible();
  await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
  await expect(viewport(page)).toHaveCount(0);
  await expect(overlay(page)).toHaveCount(0);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await wakeLock()).released).toBe(1);
  await page.waitForTimeout(500);
  expect(scans(calls)).toHaveLength(1);
});

test('Sự kiện vừa bị hủy khi đang quét (Story 7.1-b): POST scans → 403 CHECKIN_EVENT_CANCELLED → màn hết quyền kèm "Sự kiện đã hủy.", camera tắt, không gửi lại', async ({
  page,
}) => {
  const { camera, wakeLock, calls } = await openScanScreen(page, { scan: checkinEventCancelled });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(page.getByRole('heading', { name: NO_LONGER_CHECKER_TITLE, exact: true })).toBeVisible();
  await expect(page.getByText(EVENT_CANCELLED_NOTE, { exact: true })).toBeVisible();
  await expect(page.getByText(EVENT_ENDED_NOTE, { exact: true })).toHaveCount(0);
  await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
  await expect(viewport(page)).toHaveCount(0);
  await expect(overlay(page)).toHaveCount(0);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await wakeLock()).released).toBe(1);
  await page.waitForTimeout(500);
  expect(scans(calls)).toHaveLength(1);
});

test('Sự kiện bị hủy, tải lại Sự kiện sau lần xanh trả 403 CHECKIN_EVENT_CANCELLED: màn hết quyền kèm "Sự kiện đã hủy."', async ({
  page,
}) => {
  let cancelled = false;
  const { camera, calls } = await openScanScreen(page, {
    event: () =>
      cancelled ? checkinEventCancelled() : checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: 3, validTicketCount: 10 }),
    scan: () => {
      cancelled = true;
      return scanResult(OK);
    },
  });
  await startCamera(page, camera);
  const loadsBefore = eventLoads(calls);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
  await expect.poll(() => eventLoads(calls), { timeout: 5000 }).toBeGreaterThan(loadsBefore);
  await expect(page.getByRole('heading', { name: NO_LONGER_CHECKER_TITLE, exact: true })).toBeVisible();
  await expect(page.getByText(EVENT_CANCELLED_NOTE, { exact: true })).toBeVisible();
  await expect.poll(async () => (await camera.state()).live).toBe(0);
});

test('quét trả invalid CANCELLED (Story 7.1-b): đỏ "Vé không hợp lệ" + "Vé đã hủy", không màn hết quyền', async ({
  page,
}) => {
  const { camera, calls } = await openScanScreen(page, {
    scan: () => scanResult({ outcome: 'invalid', reason: 'CANCELLED' }),
  });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'danger');
  await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Vé không hợp lệ');
  await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveText('Vé đã hủy');
  await expect(page.getByText(EVENT_CANCELLED_NOTE, { exact: true })).toHaveCount(0);
  expect(scans(calls)).toHaveLength(1);
});

test('Sự kiện tải lại trả 403 khi đang quét (sau lần xanh): màn hết quyền, camera tắt, nhả Wake Lock', async ({ page }) => {
  let revoked = false;
  const { camera, wakeLock, calls } = await openScanScreen(page, {
    event: () => (revoked ? eventAccessRevoked() : checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: 3, validTicketCount: 10 })),
    scan: () => {
      revoked = true;
      return scanResult(OK);
    },
  });
  await startCamera(page, camera);
  await expect.poll(async () => (await wakeLock()).requests).toBe(1);
  const loadsBefore = eventLoads(calls);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
  // Overlay xanh đóng → tải lại `CheckinEvent` → 403.
  await expect.poll(() => eventLoads(calls), { timeout: 5000 }).toBeGreaterThan(loadsBefore);
  await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible();
  await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await wakeLock()).released).toBe(1);
  expect(scans(calls)).toHaveLength(1);
});

test('số ở đỉnh tự cập nhật (Story 5.7): CTV khác quét → tín hiệu SSE → số đổi mà không cần quét hay tải lại; không số theo Hạng vé, không aria-live trên số', async ({
  page,
}) => {
  const sse = await fakeEventSource(page, { url: CHECKIN_LIVE_URL });
  let checkedIn = 3;
  // API trả cả số theo Hạng vé; Màn quét chỉ hiện tổng.
  const tiers = [
    { ticketTypeId: '019a3b2c-0e00-7abc-8def-000000000001', name: 'Đôi nam', checkedInCount: 3, validTicketCount: 10 },
  ];
  const { camera, calls } = await openScanScreen(page, {
    event: () => checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: checkedIn, validTicketCount: 10 }, tiers),
  });
  await startCamera(page, camera);
  const count = page.locator('[data-slot="scanner-count"]');
  await expect(count).toHaveText('Đã check-in 3/10');
  await expect.poll(sse.count).toBe(1);
  const info = await sse.info();
  expect(info.withCredentials).toBe(true);
  expect(info.url).toMatch(new RegExp(`/v1/checkin/events/${EVENT_ID}/live$`));
  const beforeOpen = eventLoads(calls);
  await sse.open();
  await expect.poll(() => eventLoads(calls)).toBe(beforeOpen + 1);

  // CTV ở cổng khác quét xanh.
  checkedIn = 4;
  await sse.message('event_checkins_changed');
  await expect(count).toHaveText('Đã check-in 4/10', { timeout: 2_500 });
  expect(scans(calls)).toEqual([]);
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText('Đôi nam')).toHaveCount(0);
  await expect(count).not.toHaveAttribute('aria-live');
  await expect(count.locator('[aria-live]')).toHaveCount(0);
  // Camera vẫn chạy.
  expect((await camera.state()).live).toBe(1);
});

test('số ở đỉnh không có SSE (503) → polling 10 giây', async ({ page }) => {
  test.setTimeout(45_000);
  let checkedIn = 3;
  const { camera, calls } = await openScanScreen(page, {
    event: () => checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: checkedIn, validTicketCount: 10 }),
  });
  await startCamera(page, camera);
  const count = page.locator('[data-slot="scanner-count"]');
  await expect(count).toHaveText('Đã check-in 3/10');
  await expect.poll(() => liveLoads(calls)).toBeGreaterThanOrEqual(1);
  const start = eventLoads(calls);
  const startedAt = Date.now();
  checkedIn = 5;
  await page.waitForTimeout(6_000);
  expect(eventLoads(calls)).toBe(start);
  await expect(count).toHaveText('Đã check-in 5/10', { timeout: 8_000 });
  expect(Date.now() - startedAt).toBeLessThan(13_000);
});

test('403 EVENT_ACCESS_REVOKED khi tải lại sau tín hiệu (Story 5.7): màn hết quyền, camera tắt, stream đóng; thôi polling và không tải lại khi tab hiện lại', async ({
  page,
}) => {
  test.setTimeout(45_000);
  const sse = await fakeEventSource(page, { url: CHECKIN_LIVE_URL });
  let revoked = false;
  const { camera, calls } = await openScanScreen(page, {
    event: () => (revoked ? eventAccessRevoked() : checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: 3, validTicketCount: 10 })),
  });
  await startCamera(page, camera);
  await expect.poll(sse.count).toBe(1);
  await sse.open();
  await expect(page.locator('[data-slot="scanner-count"]')).toHaveText('Đã check-in 3/10');

  // Owner thu hồi CTV này; CTV khác quét → tín hiệu → tải lại nhận 403.
  revoked = true;
  await sse.message('event_checkins_changed');
  await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible({ timeout: 2_500 });
  await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await sse.all()).map((s) => s.readyState)).toEqual([2]);

  const loads = eventLoads(calls);
  const streams = await sse.count();
  // Tab ẩn rồi hiện lại: không tải lại, không mở lại stream.
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  // Không còn SSE: polling (nếu còn) đã chạy sau 10 giây.
  await page.waitForTimeout(11_000);
  expect(eventLoads(calls)).toBe(loads);
  expect(await sse.count()).toBe(streams);
  await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible();
});

test('401 khi gửi quét: sang đăng nhập với returnTo là Màn quét, camera tắt', async ({ page }) => {
  const { camera } = await openScanScreen(page, { scan: unauthenticated });
  await startCamera(page, camera);
  await camera.show(ticketCode(1));
  await page.waitForURL((url) => url.pathname === '/dang-nhap');
  expect(new URL(page.url()).search).toBe(`?returnTo=${encodeURIComponent(SCAN_PATH)}`);
  await expect.poll(async () => (await camera.state()).live).toBe(0);
});

test('tab ẩn: dừng mọi track camera, nhả Wake Lock; hiện lại: bật lại camera và quét tiếp', async ({ page }) => {
  const { camera, wakeLock, calls } = await openScanScreen(page, { scan: () => scanResult(OK) });
  await startCamera(page, camera);
  await expect.poll(async () => (await wakeLock()).requests).toBe(1);

  await setVisibility(page, 'hidden');
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await wakeLock()).released).toBe(1);

  await setVisibility(page, 'visible');
  await expect.poll(async () => (await camera.state()).calls.length).toBe(2);
  await expect.poll(async () => (await camera.state()).live).toBe(1);
  // Xin lại: đang giữ đúng một khóa (số lần xin có thể hơn 2 nếu khóa cũ kịp xin lại trước khi React gỡ nó).
  await expect
    .poll(async () => {
      const { requests, released } = await wakeLock();
      return requests >= 2 && requests - released === 1;
    })
    .toBe(true);
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
  expect(scans(calls)).toHaveLength(1);
});

test('pagehide: dừng track camera; pageshow từ bfcache: bật lại camera', async ({ page }) => {
  const { camera } = await openScanScreen(page);
  await startCamera(page, camera);

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect.poll(async () => (await camera.state()).live).toBe(0);

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect.poll(async () => (await camera.state()).calls.length).toBe(2);
  await expect.poll(async () => (await camera.state()).live).toBe(1);
  await expect(viewport(page)).toBeVisible();

  // `pagehide` rồi `pageshow` trong cùng một lượt JS (React chưa kịp áp `visible=false`): vẫn xin camera lại.
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect.poll(async () => (await camera.state()).calls.length).toBe(3);
  await expect.poll(async () => (await camera.state()).live).toBe(1);
});

test('track camera tự kết thúc (ứng dụng khác chiếm camera) khi tab vẫn hiện: xin camera lại', async ({ page }) => {
  const { camera, calls } = await openScanScreen(page, { scan: () => scanResult(OK) });
  await startCamera(page, camera);

  await page
    .locator('[data-slot="scanner-camera"] video')
    .evaluate((video: HTMLVideoElement) => (video.srcObject as MediaStream).getVideoTracks()[0]!.dispatchEvent(new Event('ended')));
  await expect.poll(async () => (await camera.state()).calls.length).toBe(2);
  await expect.poll(async () => (await camera.state()).live).toBe(1);
  // Stream mới vẫn quét được.
  await camera.show(ticketCode(1));
  await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
  expect(scans(calls)).toHaveLength(1);
});

/**
 * Vào Màn quét từ tab "Quét vé" của Owner (điều hướng phía client) và bật camera; `leave()` bấm Back về tab đó (cũng phía
 * client: Màn quét unmount trong cùng document).
 */
async function openViaScanTab(page: Page, scan?: CheckinHandler) {
  const camera = await fakeCamera(page);
  const wakeLock = await recordWakeLock(page);
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const future = '2099-11-16T23:59:59+07:00';
  const summary = (id: string, name: string, startsAt: string) => ({
    id,
    slug: `su-kien-${id.slice(-4)}`,
    name,
    status: 'published',
    startsAt,
    endsAt: startsAt,
    effectiveEndAt: future,
    imageUrl: null,
    payoutAccountId: null,
    payoutAccount: null,
  });
  await mockOrganizerApi(page, {
    [`GET /orgs/${ORG_ID}`]: () => organization({ role: 'owner' }),
    [`GET /orgs/${ORG_ID}/events`]: () => ({
      status: 200,
      body: [
        summary(EVENT_ID, EVENT_NAME, '2099-11-16T07:00:00+07:00'),
        summary('019a3b2c-0712-7abc-8def-0000000000ff', 'Giải phụ', '2099-11-20T07:00:00+07:00'),
      ],
    }),
  });
  const calls = await mockCheckinApi(page, {
    [`GET ${EVENT_API}`]: () => checkinEvent(EVENT_ID, EVENT_NAME),
    ...(scan ? { [`POST ${SCAN_API}`]: scan } : {}),
  });

  await page.goto(`/btc/${ORG_ID}/quet-ve`);
  await page.getByRole('link', { name: new RegExp(EVENT_NAME) }).click();
  await page.waitForURL((url) => url.pathname === SCAN_PATH);
  await startCamera(page, camera);
  const leave = async () => {
    await page.goBack();
    await page.waitForURL((url) => url.pathname === `/btc/${ORG_ID}/quet-ve`);
    await expect(page.getByRole('heading', { name: 'Chọn Sự kiện để quét' })).toBeVisible();
  };
  return { camera, wakeLock, calls, leave };
}

test('rời Màn quét khi đang gửi lại (lỗi mạng): thôi gửi lại', async ({ page }) => {
  const { camera, calls, leave } = await openViaScanTab(page, () => 'abort');
  await camera.show(ticketCode(1));
  await expect(offlineBanner(page)).toBeVisible();
  await expect.poll(() => scans(calls).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);

  await leave();
  const after = scans(calls).length;
  await page.waitForTimeout(2500);
  expect(scans(calls)).toHaveLength(after);
});

test('rời trang (Back về tab "Quét vé"): dừng track camera, nhả Wake Lock', async ({ page }) => {
  const { camera, wakeLock, leave } = await openViaScanTab(page);
  await expect.poll(async () => (await wakeLock()).requests).toBe(1);

  await leave();
  await expect.poll(async () => (await camera.state()).live).toBe(0);
  await expect.poll(async () => (await wakeLock()).released).toBe(1);
});

test.describe('camera không dùng được', () => {
  test('bị từ chối (NotAllowedError): hướng dẫn Safari iOS / Chrome Android, "Thử lại" xin lại, "Tra tay" bật', async ({
    page,
  }) => {
    const { camera, wakeLock } = await openScanScreen(page, { camera: 'deny' });
    await enableButton(page).click();
    await expect(page.getByRole('heading', { name: 'Chưa được dùng camera' })).toBeVisible();
    const help = page.locator('[data-slot="camera-help"]');
    await expect(help.getByRole('heading', { name: 'Safari trên iPhone' })).toBeVisible();
    await expect(help.getByRole('heading', { name: 'Chrome trên Android' })).toBeVisible();
    await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
    await expect(manualLookup(page)).toBeEnabled();
    expect((await camera.state()).calls).toHaveLength(1);

    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect.poll(async () => (await camera.state()).calls.length).toBe(2);
    await expect(page.getByRole('heading', { name: 'Chưa được dùng camera' })).toBeVisible();
    expect((await wakeLock()).requests).toBe(0);
  });

  test('không mở được camera (NotFoundError, hay camera bận): "Không mở được camera", "Thử lại" xin lại, "Tra tay" bật', async ({
    page,
  }) => {
    const { camera } = await openScanScreen(page, { camera: 'not-found' });
    await enableButton(page).click();
    await expect(page.getByRole('heading', { name: 'Không mở được camera' })).toBeVisible();
    await expect(page.getByText(/đang được ứng dụng khác dùng/)).toBeVisible();
    await expect(manualLookup(page)).toBeEnabled();
    expect((await camera.state()).calls).toHaveLength(1);

    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect.poll(async () => (await camera.state()).calls.length).toBe(2);
    await expect(page.getByRole('heading', { name: 'Không mở được camera' })).toBeVisible();
  });

  test('không có `navigator.mediaDevices`: "Không mở được camera" + "Thử lại" + "Tra tay" bật', async ({ page }) => {
    await openScanScreen(page, { camera: 'missing' });
    await enableButton(page).click();
    await expect(page.getByRole('heading', { name: 'Không mở được camera' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    await expect(manualLookup(page)).toBeEnabled();
  });
});

test.describe('320px: không cuộn ngang, nút đáy không bị che', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
  });

  test('Bật camera → đang quét → đỏ → hết quyền', async ({ page }) => {
    let revoked = false;
    const { camera } = await openScanScreen(page, {
      scan: () => (revoked ? eventAccessRevoked() : scanResult({ outcome: 'invalid', reason: 'BAD_SIGNATURE' })),
    });
    await expect(enableButton(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectReachable(page, enableButton(page));
    await expectReachable(page, manualLookup(page));

    await startCamera(page, camera);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectReachable(page, manualLookup(page));

    await camera.show(ticketCode(1));
    const next = overlay(page).getByRole('button', { name: 'Chạm để quét tiếp' });
    await expect(next).toBeVisible();
    await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveText('Mã QR vé không đúng');
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectReachable(page, next);
    await next.click();
    await expect(overlay(page)).toHaveCount(0);

    revoked = true;
    await camera.show(ticketCode(2));
    await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('mất kết nối: offline-banner + khung tạm dừng, không cuộn ngang, "Tra tay" không bị che', async ({ page }) => {
    const { camera, calls } = await openScanScreen(page, { scan: () => 'abort' });
    await startCamera(page, camera);
    await page.context().setOffline(true);
    await expect(offlineBanner(page)).toHaveText(OFFLINE_TEXT);
    await expect(statusLine(page)).toHaveText(PAUSED_TEXT);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectReachable(page, manualLookup(page));
    await expectReachable(page, offlineBanner(page));

    // Có mạng lại → banner ẩn; rồi quét gặp lỗi mạng → banner hiện lại (chờ gửi lại), bố cục vẫn vừa.
    await page.context().setOffline(false);
    await expect(offlineBanner(page)).toHaveCount(0);
    await camera.show(ticketCode(1));
    await expect.poll(() => scans(calls).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
    await expect(offlineBanner(page)).toBeVisible();
    await expect(statusLine(page)).toHaveText(PAUSED_TEXT);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectReachable(page, manualLookup(page));
  });

  test('bị từ chối và không có camera', async ({ page }) => {
    await openScanScreen(page, { camera: 'deny' });
    await enableButton(page).click();
    await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    // Màn hướng dẫn dài hơn 568px: cuộn xuống thì nút đáy hiện trọn, không bị che.
    await manualLookup(page).scrollIntoViewIfNeeded();
    await expectReachable(page, manualLookup(page));
    await page.getByRole('button', { name: 'Thử lại' }).scrollIntoViewIfNeeded();
    await expectReachable(page, page.getByRole('button', { name: 'Thử lại' }));
  });

  test('không có camera', async ({ page }) => {
    await openScanScreen(page, { camera: 'missing' });
    await enableButton(page).click();
    await expect(page.getByRole('heading', { name: 'Không mở được camera' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await manualLookup(page).scrollIntoViewIfNeeded();
    await expectReachable(page, manualLookup(page));
    await page.getByRole('button', { name: 'Thử lại' }).scrollIntoViewIfNeeded();
    await expectReachable(page, page.getByRole('button', { name: 'Thử lại' }));
  });
});

// Story 12.3: `offline-banner` dùng hằng warning bản tối (Màn quét luôn tối) ở cả hai theme của trang, bo `rounded.lg`,
// khung bọc dính đỉnh khi cuộn.
for (const scheme of ['light', 'dark'] as const) {
  test(`Story 12.3 (${scheme}): offline-banner nền warning-bg-dark, chữ warning-dark, bo 20px, dính đỉnh`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const { camera } = await openScanScreen(page, { scan: () => scanResult(OK) });
    await startCamera(page, camera);
    await page.context().setOffline(true);
    const banner = offlineBanner(page);
    await expect(banner).toHaveText(OFFLINE_TEXT);
    await expect(banner).toHaveCSS('background-color', 'rgb(70, 61, 30)');
    await expect(banner).toHaveCSS('color', 'rgb(245, 196, 81)');
    await expect(banner).toHaveCSS('border-top-left-radius', '20px');
    const wrapper = banner.locator('..');
    await expect(wrapper).toHaveCSS('position', 'sticky');
    // Safe-area bằng 0 trong test.
    await expect(wrapper).toHaveCSS('top', '0px');
    // Nền trang che nội dung cuộn qua phần đệm.
    await expect(wrapper).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.context().setOffline(false);
    await expect(banner).toHaveCount(0);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.6: Màn Soát vé theo "Mực & Chanh" (DESIGN.md › Soát vé), ở cả sáng và tối của app
// ---------------------------------------------------------------------------------------------------------------

/**
 * Màu Màn quét (globals.css). Màn quét luôn tối nên mọi màu của nó giống nhau ở hai theme của app: `ink` (nền
 * `scanner-screen`, chữ `scan-foreground`, `on-brand`), `inkForeground`, `inkMuted`, `brandDark` (`brand-dark` =
 * `ink-accent-dark` = `focus-on-ink-dark`, phạm vi tối), `scanValid`, `scanInvalid`, `onScanInvalid`, `inkBorder`; dải
 * `offline-banner` (`warningBgDark`, `warningDark`). Chỉ `popover` (menu thả của tài khoản, theo theme của app) đổi.
 */
const SCAN_SCREEN_COLORS = {
  ink: 'rgb(17, 18, 9)',
  inkForeground: 'rgb(243, 245, 234)',
  inkMuted: 'rgb(166, 170, 151)',
  inkBorder: 'rgb(43, 46, 34)',
  brandDark: 'rgb(210, 255, 63)',
  scanValid: 'rgb(91, 214, 138)',
  scanInvalid: 'rgb(168, 18, 44)',
  onScanInvalid: 'rgb(255, 255, 255)',
  warningBgDark: 'rgb(70, 61, 30)',
  warningDark: 'rgb(245, 196, 81)',
  transparent: 'rgba(0, 0, 0, 0)',
} as const;

const PALETTE_12_6 = {
  light: { ...SCAN_SCREEN_COLORS, popover: 'rgb(255, 255, 255)' },
  dark: { ...SCAN_SCREEN_COLORS, popover: 'rgb(21, 23, 15)' },
} as const;

/**
 * Màu của bề mặt sáng của app (`page`, `surface`, `sunken`/`hover` làm nền; `text`-trên-sáng không kiểm vì trùng `ink`;
 * `muted`, `brand-text` làm chữ; `border` làm viền hay hairline `box-shadow` của `shadow-card`): không phần tử nào của Màn
 * quét được mang (AC 12.6).
 */
const LIGHT_APP_BACKGROUNDS = ['rgb(245, 245, 240)', 'rgb(255, 255, 255)', 'rgb(234, 234, 226)'];
const LIGHT_APP_TEXT = ['rgb(92, 94, 82)', 'rgb(74, 102, 0)'];
const LIGHT_APP_BORDER = 'rgb(220, 221, 210)';

/** Phần tử trong `root` (kể cả `root`) mang màu nền, chữ hay viền của bề mặt sáng của app. */
const lightAppColorsIn = (root: Locator) =>
  root.evaluate(
    (el, [backgrounds, texts, border]) => {
      const found: string[] = [];
      for (const node of [el, ...el.querySelectorAll('*')]) {
        const style = getComputedStyle(node);
        const name = `${node.tagName.toLowerCase()}${node.getAttribute('data-slot') ? `[${node.getAttribute('data-slot')}]` : ''}`;
        if ((backgrounds as string[]).includes(style.backgroundColor)) found.push(`${name} background ${style.backgroundColor}`);
        if ((texts as string[]).includes(style.color)) found.push(`${name} color ${style.color}`);
        for (const side of ['top', 'right', 'bottom', 'left']) {
          const width = style.getPropertyValue(`border-${side}-width`);
          if (width !== '0px' && style.getPropertyValue(`border-${side}-color`) === border) found.push(`${name} border-${side}`);
        }
        // Hairline vẽ bằng `box-shadow` (`shadow-card` = `0 0 0 1px var(--border)`).
        if (style.boxShadow.includes(border as string)) found.push(`${name} box-shadow ${style.boxShadow}`);
      }
      return found;
    },
    [LIGHT_APP_BACKGROUNDS, LIGHT_APP_TEXT, LIGHT_APP_BORDER] as const,
  );

/**
 * Màu nền vẽ tại điểm (x, y): nền của phần tử đầu tiên không trong suốt, đi từ phần tử trên cùng tại điểm đó lên; `<html>`
 * không có nền thì nền `body` lan ra canvas. `inColumn`: điểm nằm trong cột `scanner-screen`.
 */
const backgroundAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => {
      const hit = document.elementFromPoint(px!, py!);
      const inColumn = hit?.closest('[data-slot="scanner-screen"]') != null;
      for (let el: Element | null = hit; el; el = el.parentElement) {
        const color = getComputedStyle(el).backgroundColor;
        if (color !== 'rgba(0, 0, 0, 0)') return { color, inColumn };
      }
      return { color: getComputedStyle(document.body).backgroundColor, inColumn };
    },
    [x, y],
  );

/**
 * Bật camera bằng bàn phím (focus + Enter): không có lần bấm chuột nào, nên focus đặt bằng script sau đó (`autoFocus`
 * của "Chạm để quét tiếp", `locator.focus()`) khớp `:focus-visible` và hiện vòng focus.
 */
async function startCameraByKeyboard(page: Page, camera: Awaited<ReturnType<typeof fakeCamera>>) {
  await enableButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(viewport(page)).toBeVisible();
  await expect.poll(async () => (await camera.state()).live).toBe(1);
}

/** Nạp Bricolage (font của tiêu đề, nét 800) đủ glyph của `text`, để đo dòng bằng font thật. */
async function loadDisplayFont(page: Page, text: string) {
  await page
    .getByRole('heading', { level: 1 })
    .first()
    .evaluate(async (heading, sample) => {
      await document.fonts.load(`800 40px ${getComputedStyle(heading).fontFamily}`, sample);
    }, text);
}

/** `top` (làm tròn) của từng hộp dòng mà đoạn đầu `prefix` của tiêu đề kết quả chiếm (`Range.getClientRects()`). */
const titlePrefixTops = (page: Page, prefix: string) =>
  overlay(page)
    .locator('[data-slot="scan-result-title"]')
    .evaluate((el, start) => {
      const text = el.firstChild!;
      if (!text.textContent!.startsWith(start)) throw new Error(`Tiêu đề không bắt đầu bằng "${start}"`);
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, start.length);
      return [...range.getClientRects()].map((rect) => rect.top);
    }, prefix);

/** Kích thước icon của lớp phủ (svg đầu tiên). */
const overlayIconSize = async (page: Page) => {
  const box = (await overlay(page).locator('svg').first().boundingBox())!;
  return [Math.round(box.width), Math.round(box.height)];
};

for (const scheme of ['light', 'dark'] as const) {
  const c = PALETTE_12_6[scheme];

  test.describe(`Story 12.6 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('Nền Màn quét 390px và 1280px: gốc data-theme="dark" nền ink phủ toàn màn (cả ngoài cột 480px), chữ ink-foreground; cột 480 căn giữa; theme của app giữ', async ({
      page,
    }) => {
      await openScanScreen(page);
      await expect(enableButton(page)).toBeVisible();
      // Nút đổi giao diện vẫn đổi theme của app (`<html>`); Màn quét không theo.
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      const screen = page.locator('[data-slot="scanner-screen"]');
      await expect(screen).toHaveAttribute('data-theme', 'dark');
      await expect(screen).toHaveJSProperty('tagName', 'MAIN');
      await expect(screen).toHaveCSS('background-color', c.ink);
      await expect(screen).toHaveCSS('color', c.inkForeground);
      await expect(page.locator('body')).toHaveCSS('background-color', c.ink);

      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const column = Math.min(width, 480);
        const box = (await screen.boundingBox())!;
        expect(Math.round(box.width)).toBe(column);
        expect(Math.round(box.x)).toBe((width - column) / 2);
        // Mép trái, mép phải, góc trên, đáy màn: trong cột (390) hay ngoài cột (1280) đều là mực.
        for (const [x, y] of [
          [3, 3],
          [3, 420],
          [width - 3, 420],
          [width - 3, 840],
        ] as const) {
          expect(await backgroundAt(page, x, y), `${width}px (${x}, ${y})`).toEqual({
            color: c.ink,
            inColumn: width === 390,
          });
        }
      }
    });

    test('Màn trước camera ("Bật camera"): không màu sáng của app; tên Sự kiện text-h3 20px; heading ink-foreground, chữ phụ ink-muted; "Bật camera" brand-dark chữ on-brand, vòng focus chanh; "Tra tay" button-outline trên mực', async ({
      page,
    }) => {
      await openScanScreen(page);
      const screen = page.locator('[data-slot="scanner-screen"]');
      await expect(enableButton(page)).toBeVisible();
      expect(await lightAppColorsIn(screen)).toEqual([]);

      const title = page.getByRole('heading', { level: 1, name: EVENT_NAME });
      await expect(title).toHaveCSS('font-size', '20px');
      await expect(title).toHaveCSS('font-weight', '600');
      await expect(title).toHaveCSS('color', c.inkForeground);
      const heading = page.getByRole('heading', { level: 2, name: 'Bật camera để quét Mã QR vé' });
      await expect(heading).toHaveCSS('color', c.inkForeground);
      await expect(screen.getByText(/Trình duyệt sẽ hỏi quyền dùng camera/)).toHaveCSS('color', c.inkMuted);

      await expect(enableButton(page)).toHaveCSS('background-color', c.brandDark);
      await expect(enableButton(page)).toHaveCSS('color', c.ink);
      await enableButton(page).focus();
      await expect(enableButton(page)).toHaveCSS('outline-color', c.brandDark);
      await expect(enableButton(page)).toHaveCSS('outline-width', '3px');

      await expect(manualLookup(page)).toHaveCSS('background-color', c.transparent);
      await expect(manualLookup(page)).toHaveCSS('border-top-color', c.inkForeground);
      // Viền khai 1.5px; Chromium làm tròn xuống px nguyên khi tính (1px), WebKit giữ 1.5px (như Story 12.3).
      await expect(manualLookup(page)).toHaveClass(/(^|\s)border-\[1\.5px\](\s|$)/);
      const lookupBorder = await manualLookup(page).evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
      expect(lookupBorder).toBeGreaterThanOrEqual(1);
      expect(lookupBorder).toBeLessThanOrEqual(1.5);
      await expect(manualLookup(page)).toHaveCSS('color', c.inkForeground);
    });

    for (const [mode, label] of [
      ['deny', 'Chưa được dùng camera'],
      ['not-found', 'Không mở được camera'],
    ] as const) {
      test(`Màn trước camera (${label}): nền mực, không màu sáng của app; heading ink-foreground; "Thử lại" brand-dark chữ on-brand, vòng focus chanh`, async ({
        page,
      }) => {
        await openScanScreen(page, { camera: mode });
        await enableButton(page).focus();
        await page.keyboard.press('Enter');
        const heading = page.getByRole('heading', { level: 2, name: label });
        await expect(heading).toBeVisible();
        const screen = page.locator('[data-slot="scanner-screen"]');
        await expect(screen).toHaveCSS('background-color', c.ink);
        expect(await lightAppColorsIn(screen)).toEqual([]);
        await expect(heading).toHaveCSS('color', c.inkForeground);

        const retry = page.getByRole('button', { name: 'Thử lại' });
        await expect(retry).toHaveCSS('background-color', c.brandDark);
        await expect(retry).toHaveCSS('color', c.ink);
        await retry.focus();
        await expect(retry).toHaveCSS('outline-color', c.brandDark);
        await expect(manualLookup(page)).toHaveCSS('border-top-color', c.inkForeground);

        if (mode === 'deny') {
          // Thẻ hướng dẫn: chữ body-sm ink-muted trên nền surface tối, hairline `shadow-card` màu ink-border.
          const cards = page.locator('[data-slot="camera-help"] section');
          await expect(cards).toHaveCount(2);
          for (const card of await cards.all()) {
            await expect(card).toHaveCSS('background-color', 'rgb(21, 23, 15)');
            await expect(card).toHaveCSS('box-shadow', new RegExp(c.inkBorder.replace(/[()]/g, '\\$&')));
          }
          const help = page.locator('[data-slot="camera-help"] p');
          await expect(help).toHaveCount(2);
          for (const p of await help.all()) {
            await expect(p).toHaveCSS('font-size', '14px');
            await expect(p).toHaveCSS('color', c.inkMuted);
          }
        }
      });
    }

    test('Màn trước camera (hết quyền): nền mực, không màu sáng của app; tiêu đề h2 28px ink-foreground, dòng phụ ink-muted', async ({
      page,
    }) => {
      await openScanScreen(page, { event: eventEnded });
      const heading = page.getByRole('heading', { level: 1, name: EVENT_ENDED_MESSAGE });
      await expect(heading).toBeVisible();
      const screen = page.locator('[data-slot="scanner-screen"]');
      await expect(screen).toHaveCSS('background-color', c.ink);
      expect(await lightAppColorsIn(screen)).toEqual([]);
      await expect(heading).toHaveCSS('font-size', '28px');
      await expect(heading).toHaveCSS('font-weight', '700');
      await expect(heading).toHaveCSS('color', c.inkForeground);
      await expect(page.getByText(EVENT_ENDED_NOTE, { exact: true })).toHaveCSS('color', c.inkMuted);
    });

    test('đang quét: header (tên text-h3 20px, "Đã check-in" caption ink-muted, số 28px tabular-nums); khung ngắm viền chanh 3px bo 24, ngoài khung đen 28%; camera nền ink; "Tra tay" button-outline ở nửa dưới; menu thả của tài khoản theo theme của app', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const { camera } = await openScanScreen(page);
      await startCamera(page, camera);
      const screen = page.locator('[data-slot="scanner-screen"]');
      expect(await lightAppColorsIn(screen)).toEqual([]);

      const title = viewport(page).getByRole('heading', { level: 1, name: EVENT_NAME });
      await expect(title).toHaveCSS('font-size', '20px');
      await expect(title).toHaveCSS('color', c.inkForeground);
      const count = page.locator('[data-slot="scanner-count"]');
      await expect(count).toHaveText('Đã check-in 3/10');
      const [countLabel, countValue] = [count.locator('span').nth(0), count.locator('span').nth(1)];
      await expect(countLabel).toHaveCSS('font-size', '12px');
      await expect(countLabel).toHaveCSS('color', c.inkMuted);
      await expect(countValue).toHaveCSS('font-size', '28px');
      await expect(countValue).toHaveCSS('font-variant-numeric', 'tabular-nums');
      await expect(countValue).toHaveCSS('color', c.inkForeground);

      const cameraBox = page.locator('[data-slot="scanner-camera"]');
      await expect(cameraBox).toHaveCSS('background-color', c.ink);
      const frame = page.locator('[data-slot="scanner-frame"]');
      for (const side of ['top', 'right', 'bottom', 'left']) {
        await expect(frame).toHaveCSS(`border-${side}-width`, '3px');
        await expect(frame).toHaveCSS(`border-${side}-color`, c.brandDark);
      }
      await expect(frame).toHaveCSS('border-top-left-radius', '24px');
      await expect(frame).toHaveCSS('box-shadow', /rgba\(0, 0, 0, 0\.28\) 0px 0px 0px 9999px/);
      const frameBox = (await frame.boundingBox())!;
      expect(Math.abs(frameBox.width - frameBox.height)).toBeLessThan(1);

      // "Tra tay": button-outline trên mực, ở nửa dưới màn (vùng ngón cái).
      await expect(manualLookup(page)).toHaveCSS('background-color', c.transparent);
      await expect(manualLookup(page)).toHaveCSS('border-top-color', c.inkForeground);
      await expect(manualLookup(page)).toHaveCSS('color', c.inkForeground);
      expect((await manualLookup(page).boundingBox())!.y).toBeGreaterThan(844 / 2);

      // Menu thả của tài khoản (portal) theo theme của app như code (Quyết định 1).
      await page.locator('[data-slot="checkin-account-menu"] button').click();
      await expect(page.getByRole('menu')).toHaveCSS('background-color', c.popover);
    });

    test('nhiều Sự kiện được giao: tên Sự kiện là link text-h3 ink-foreground, chevron 20px canh dòng đầu', async ({ page }) => {
      await openScanScreen(page, {
        account: memberMe(),
        assignedEvents: [
          eventMembership(EVENT_ID, ['checkin.scan', 'checkin.lookup'], { eventName: EVENT_NAME }),
          eventMembership('019a3b2c-0a02-7abc-8def-0123456789ab', ['orders.view'], { eventName: 'Sự kiện khác' }),
        ],
      });
      const link = page.locator('[data-slot="checkin-event-title-link"]');
      await expect(link).toHaveCSS('font-size', '20px');
      await expect(link).toHaveCSS('color', c.inkForeground);
      const chevron = (await link.locator('svg').boundingBox())!;
      expect([Math.round(chevron.width), Math.round(chevron.height)]).toEqual([20, 20]);
      // Chevron 20px giữa dòng đầu cao 28px: cách đỉnh link 4px.
      expect(Math.round(chevron.y - (await link.boundingBox())!.y)).toBe(4);
    });

    test('mất mạng: offline-banner warning tối dính trên cùng, dải chứa banner nền ink; khung hiện "Camera tạm dừng · tự thử lại" body-sm', async ({
      page,
    }) => {
      const { camera } = await openScanScreen(page, { scan: () => scanResult(OK) });
      await startCamera(page, camera);
      await page.context().setOffline(true);
      const banner = offlineBanner(page);
      await expect(banner).toHaveText(OFFLINE_TEXT);
      await expect(banner).toHaveCSS('background-color', c.warningBgDark);
      await expect(banner).toHaveCSS('color', c.warningDark);
      const strip = banner.locator('..');
      await expect(strip).toHaveCSS('position', 'sticky');
      await expect(strip).toHaveCSS('background-color', c.ink);
      await expect(statusLine(page)).toHaveText(PAUSED_TEXT);
      await expect(statusLine(page)).toHaveCSS('font-size', '14px');
      expect(await lightAppColorsIn(page.locator('[data-slot="scanner-screen"]'))).toEqual([]);
      await page.context().setOffline(false);
      await expect(banner).toHaveCount(0);
    });

    test('OK: gốc lớp phủ data-theme="dark", không scan-stop; nền scan-valid trơn, chữ và icon ink, CircleCheck 128px', async ({
      page,
    }) => {
      const { camera } = await openScanScreen(page, { scan: () => scanResult(OK) });
      await startCamera(page, camera);
      await camera.show(ticketCode(1));
      await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
      await expect(overlay(page)).toHaveAttribute('data-theme', 'dark');
      await expect(overlay(page)).not.toHaveAttribute('data-surface');
      await expect(overlay(page)).toHaveCSS('background-color', c.scanValid);
      await expect(overlay(page)).toHaveCSS('background-image', 'none');
      await expect(overlay(page)).toHaveCSS('color', c.ink);
      await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Thành công');
      await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveCSS('color', c.ink);
      await expect(overlay(page).locator('svg').first()).toHaveCSS('color', c.ink);
      expect(await overlayIconSize(page)).toEqual([128, 128]);
      await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });
    });

    test('RECENT: nền ink-foreground, chữ và icon ink, Info 128px; "Bạn vừa check-in Vé này"; tự đóng', async ({ page }) => {
      const { camera } = await openScanScreen(page, { scan: () => scanResult({ outcome: 'recent' }) });
      await startCamera(page, camera);
      await camera.show(ticketCode(1));
      await expect(overlay(page)).toHaveAttribute('data-tone', 'neutral');
      await expect(overlay(page)).toHaveAttribute('data-theme', 'dark');
      await expect(overlay(page)).not.toHaveAttribute('data-surface');
      await expect(overlay(page)).toHaveCSS('background-color', c.inkForeground);
      await expect(overlay(page)).toHaveCSS('background-image', 'none');
      await expect(overlay(page)).toHaveCSS('color', c.ink);
      await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText('Bạn vừa check-in Vé này');
      await expect(overlay(page).locator('svg').first()).toHaveCSS('color', c.ink);
      expect(await overlayIconSize(page)).toEqual([128, 128]);
      await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });
    });

    test('INVALID và ALREADY: gốc data-theme="dark" + data-surface="scan-stop"; nền scan-invalid phủ sọc 45° bước 24px; chữ, icon, viền nút trắng; OctagonX 128px; "Chạm để quét tiếp" có focus, vòng chanh', async ({
      page,
    }) => {
      const { camera } = await openScanScreen(page, {
        scan: (request) => {
          const { code } = request.postDataJSON() as ScanBody;
          return code === ticketCode(1)
            ? scanResult({ outcome: 'already', checkedInAt: '2026-11-25T00:42:00.000Z', checkedBy: { kind: 'name', name: 'Trần Hùng' } })
            : scanResult({ outcome: 'invalid', reason: 'OTHER_EVENT' });
        },
      });
      await startCameraByKeyboard(page, camera);
      for (const [n, title, detail] of [
        [1, 'Đã check-in', 'lúc 07:42 · bởi Trần Hùng'],
        [2, 'Vé không hợp lệ', 'Vé của Sự kiện khác'],
      ] as const) {
        await camera.show(ticketCode(n));
        await expect(overlay(page).locator('[data-slot="scan-result-title"]')).toHaveText(title);
        await expect(overlay(page).locator('[data-slot="scan-result-detail"]')).toHaveText(detail);
        await expect(overlay(page)).toHaveAttribute('data-tone', 'danger');
        await expect(overlay(page)).toHaveAttribute('data-theme', 'dark');
        await expect(overlay(page)).toHaveAttribute('data-surface', 'scan-stop');
        await expect(overlay(page)).toHaveAttribute('role', 'alert');
        await expect(overlay(page)).toHaveCSS('background-color', c.scanInvalid);
        await expect(overlay(page)).toHaveCSS('background-image', /^repeating-linear-gradient\(45deg, .*24px\)$/);
        await expect(overlay(page)).toHaveCSS('color', c.onScanInvalid);
        await expect(overlay(page).locator('svg').first()).toHaveCSS('color', c.onScanInvalid);
        expect(await overlayIconSize(page)).toEqual([128, 128]);

        const next = overlay(page).getByRole('button', { name: 'Chạm để quét tiếp' });
        await expect(next).toBeFocused();
        await expect(next).toHaveCSS('color', c.onScanInvalid);
        await expect(next).toHaveCSS('border-top-color', c.onScanInvalid);
        await expect(next).toHaveCSS('outline-color', c.brandDark);
        await expect(next).toHaveCSS('outline-width', '3px');
        // Đóng bằng bàn phím: giữ focus bằng bàn phím cho lớp phủ kế.
        await page.keyboard.press('Enter');
        await expect(overlay(page)).toHaveCount(0);
      }
    });

    test('Tiêu đề kết quả: clamp(32px, 10vw, 40px) (39 / 32 / 40px ở 390 / 320 / 1280), không gạch nối, không bẻ giữa từ; "Bạn vừa check-in" một dòng ở 390px', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      let n = 0;
      const { camera } = await openScanScreen(page, {
        scan: () => (n++ === 0 ? scanResult({ outcome: 'recent' }) : scanResult({ outcome: 'invalid', reason: 'OTHER_EVENT' })),
      });
      await loadDisplayFont(page, 'Bạn vừa check-in Vé này');
      await startCamera(page, camera);
      await camera.show(ticketCode(1));
      await expect(overlay(page)).toHaveAttribute('data-tone', 'neutral');
      const title = overlay(page).locator('[data-slot="scan-result-title"]');
      await expect(title).toHaveCSS('font-size', '39px');
      await expect(title).toHaveCSS('hyphens', 'none');
      await expect(title).toHaveCSS('overflow-wrap', 'normal');
      const tops = await titlePrefixTops(page, 'Bạn vừa check-in');
      expect(tops.length).toBeGreaterThan(0);
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
      await expect(overlay(page)).toHaveCount(0, { timeout: 4000 });

      // Lớp phủ đỏ giữ tới khi chạm: đo cỡ ở ba bề rộng.
      await camera.show(ticketCode(2));
      await expect(overlay(page)).toHaveAttribute('data-tone', 'danger', { timeout: 5000 });
      for (const [width, size] of [
        [390, '39px'],
        [320, '32px'],
        [1280, '40px'],
      ] as const) {
        await page.setViewportSize({ width, height: 844 });
        await expect(title, `${width}px`).toHaveCSS('font-size', size);
      }
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-a: bo góc theo DESIGN.md › Shapes. Thẻ hướng dẫn cấp camera và khối đang tải của Màn quét là thẻ
// (`rounded.xl` 24); nút "Chạm để quét tiếp" là nút nên là pill (`rounded.full`; 12.6 để lại cho 12.14). Thanh tiêu đề
// đang tải giữ bo 16 (spec 12.11 đã quyết).
// ---------------------------------------------------------------------------------------------------------------

/** Bo góc ≥ nửa cạnh ngắn: tròn hết. */
const isPill1214a = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return [style.borderTopLeftRadius, style.borderBottomRightRadius].every((v) => parseFloat(v) >= Math.min(r.width, r.height) / 2);
  });

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-a (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('camera bị chặn: hai thẻ hướng dẫn cấp camera bo 24', async ({ page }) => {
      await openScanScreen(page, { camera: 'deny' });
      await enableButton(page).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Chưa được dùng camera' })).toBeVisible();
      const cards = page.locator('[data-slot="camera-help"] section');
      await expect(cards).toHaveCount(2);
      for (const card of await cards.all()) {
        await expect(card).toHaveCSS('border-top-left-radius', '24px');
        await expect(card).toHaveCSS('border-bottom-right-radius', '24px');
      }
    });

    test('lớp kết quả "dừng lại": "Chạm để quét tiếp" tròn hết, cao 56, rộng hết cột', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const { camera } = await openScanScreen(page, { scan: () => scanResult({ outcome: 'invalid', reason: 'OTHER_EVENT' }) });
      await startCamera(page, camera);
      await camera.show(ticketCode(1));
      await expect(overlay(page)).toHaveAttribute('data-tone', 'danger');
      const next = overlay(page).getByRole('button', { name: 'Chạm để quét tiếp' });
      await expect(next).toBeVisible();
      const b = (await next.boundingBox())!;
      expect(Math.round(b.height)).toBe(56);
      expect(Math.round(b.width)).toBe(390 - 2 * 16);
      expect(await isPill1214a(next)).toBe(true);
    });

    test('đang tải Sự kiện: khối lớn bo 24, thanh tiêu đề giữ bo 16', async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await openScanScreen(page, {
        event: async () => {
          await held;
          return checkinEvent(EVENT_ID, EVENT_NAME, { checkedInCount: 3, validTicketCount: 10 });
        },
      });
      const loading = page.locator('[role="status"][aria-busy="true"]').filter({ hasText: 'Đang tải' });
      await expect(loading).toBeVisible();
      const [title, block] = await loading.locator('div[aria-hidden="true"]').all();
      await expect(title!).toHaveCSS('border-top-left-radius', '16px');
      await expect(block!).toHaveCSS('border-top-left-radius', '24px');
      await expect(block!).toHaveCSS('border-bottom-right-radius', '24px');
      expect(Math.round((await block!.boundingBox())!.height)).toBe(96);
      release();
      await expect(enableButton(page)).toBeVisible();
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.14-b: dòng trạng thái ở đáy khung camera dùng token, không màu thô: chữ `stage-foreground` (#F3F5EA) trên
// lớp `scrim` (#0B0C08 60%). Camera giả vẽ khung trắng (khung ngắm sáng nhất), nên đây là trường hợp xấu nhất: chữ so
// với `scrim` trên trắng 4.70:1 (đen 50% cũ 3.98:1). Đo ở 320×480 và màn ngang 667×375; pill "Đang gửi…" cũng nền
// `scrim`.
// ---------------------------------------------------------------------------------------------------------------

const STAGE_FOREGROUND_1214B = hex('#F3F5EA');
const SCRIM_1214B = hex('#0B0C0899');
const WHITE_1214B = { r: 255, g: 255, b: 255 };

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const size of [
      { width: 320, height: 480 },
      { width: 667, height: 375 },
    ]) {
      test(`${size.width}×${size.height}, offline, khung ngắm trắng: lớp tạm dừng nền scrim, chữ stage-foreground ≥ 4.5:1 trên trắng sau lớp phủ`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const { camera } = await openScanScreen(page, { scan: () => scanResult(OK) });
        await startCamera(page, camera);
        await page.context().setOffline(true);
        await expect(pausedCover(page)).toBeVisible();
        await expect(statusLine(page)).toHaveText(PAUSED_TEXT);

        expect(await cssColor(pausedCover(page), 'background-color')).toEqual(SCRIM_1214B);
        const text = page.locator('[data-slot="scanner-paused-text"]');
        const ink = await cssColor(text, 'color');
        expect(ink).toEqual(STAGE_FOREGROUND_1214B);
        // Trường hợp xấu nhất: `scrim` trên trắng (bỏ qua lớp tối ngoài khung ngắm, chỉ làm nền tối thêm).
        const worst = over(SCRIM_1214B, WHITE_1214B);
        expect(ratio(ink, worst)).toBe(4.7);

        // Điểm ảnh thật ngay cạnh trái dòng chữ: khung trắng + lớp phủ. Chữ so với nó vẫn ≥ 4.5:1.
        const t = (await text.boundingBox())!;
        const frame = (await viewport(page).boundingBox())!;
        expect(t.y + t.height).toBeLessThanOrEqual(frame.y + frame.height);
        const behind = await pixel(page, Math.max(frame.x + 2, t.x - 6), t.y + t.height / 2 - 0.5);
        expect(ratio(ink, behind)).toBeGreaterThanOrEqual(4.5);
        await page.context().setOffline(false);
      });
    }

    test('chậm hơn 1 giây: pill "Đang gửi…" nền scrim, chữ stage-foreground ≥ 4.5:1 trên trắng sau pill', async ({ page }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const { camera } = await openScanScreen(page, {
        scan: async () => {
          await held;
          return scanResult(OK);
        },
      });
      await startCamera(page, camera);
      await camera.show(ticketCode(1));
      await expect(sendingLine(page)).toHaveText(SENDING_TEXT);
      expect(await cssColor(sendingLine(page), 'background-color')).toEqual(SCRIM_1214B);
      const ink = await cssColor(sendingLine(page), 'color');
      expect(ink).toEqual(STAGE_FOREGROUND_1214B);
      expect(ratio(ink, over(SCRIM_1214B, WHITE_1214B))).toBe(4.7);
      release();
      await expect(overlay(page)).toHaveAttribute('data-tone', 'success', { timeout: 4000 });
    });
  });
}

// Story 12.14-c: lớp kết quả quét hiện ngay khi có kết quả (không trễ), mờ dần vào 150ms (`fade-in-0 duration-150`);
// giảm chuyển động thì không animation. `theme-color` của Màn quét là màu nền trang theo theme của app (`page` /
// `page-dark`), không có màu riêng (spec 12.6).
const PAGE_COLOR_1214C = { light: '#F5F5F0', dark: '#0B0C08' } as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.14-c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    for (const reduce of [false, true]) {
      test(`quét hợp lệ${reduce ? ', reduce' : ''}: lớp kết quả hiện ngay, ${reduce ? 'không animation, hiện đủ' : 'fade 150ms không trễ'}`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduce ? 'reduce' : 'no-preference' });
        const { camera } = await openScanScreen(page, { scan: () => scanResult(OK) });
        await startCamera(page, camera);
        await camera.show(ticketCode(1));
        await expect(overlay(page)).toHaveAttribute('data-tone', 'success');
        if (reduce) {
          await expect(overlay(page)).toHaveCSS('animation-name', 'none');
          await expect(overlay(page)).toHaveCSS('opacity', '1');
          expect(await overlay(page).evaluate((el) => el.getAnimations().length)).toBe(0);
        } else {
          await expect(overlay(page)).toHaveCSS('animation-name', 'enter');
          await expect(overlay(page)).toHaveCSS('animation-duration', '0.15s');
          await expect(overlay(page)).toHaveCSS('animation-delay', '0s');
        }
      });
    }

    test('theme-color ở Màn quét bằng màu nền trang theo theme của app', async ({ page }) => {
      await openScanScreen(page);
      await expect(enableButton(page)).toBeVisible();
      const meta = page.locator('meta[name="theme-color"]');
      await expect(meta).toHaveCount(1);
      expect((await meta.getAttribute('content'))?.toUpperCase()).toBe(PAGE_COLOR_1214C[scheme]);
    });
  });
}
