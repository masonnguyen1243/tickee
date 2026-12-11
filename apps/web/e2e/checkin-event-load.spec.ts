import type { Page } from '@playwright/test';

import {
  checkinEvent,
  checkinEventCancelled,
  EVENT_ACCESS_REVOKED_MESSAGE,
  EVENT_CANCELLED_NOTE,
  EVENT_ENDED_MESSAGE,
  EVENT_ENDED_NOTE,
  eventAccessRevoked,
  eventEnded,
  mockCheckinApi,
  NO_LONGER_CHECKER_TITLE,
  NOT_A_MEMBER_MESSAGE,
  notAMember,
} from './checkin-mock';
import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, unauthenticated, type Call, type Reply } from './identity-mock';
import { setVisibility } from './live-mock';
import { mockOrganizerApi } from './organizer-mock';

/*
 * Phần tải Sự kiện của Màn quét `/events/:eventId` (Story 5.2, 5.6, 5.7, 7.1-b) với API giả: tên Sự kiện, chưa đăng nhập,
 * các màn hết quyền (403), tải lại khi quay lại tab, lỗi tải. Dời từ `checker-invite-accept.spec.ts` khi gỡ lời mời CTV
 * (Story 11.5). Camera và kết quả quét ở `checkin-scan.spec.ts`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const EVENT_ID = '019a3b2c-0712-7abc-8def-0123456789ab';
const EVENT_NAME = 'Giải chạy Hà Nội 2026';
const SCAN_PATH = `/events/${EVENT_ID}`;

const enableCamera = (page: Page) => page.getByRole('button', { name: 'Bật camera' });
const callsTo = (calls: Call[], path: string) => calls.filter((c) => c.path === path);

/** Đã đăng nhập, đã đồng ý; header tải danh sách BTC (trống). */
async function signedIn(page: Page): Promise<void> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  await mockOrganizerApi(page);
}

test.describe('Màn quét /events/:eventId: tải Sự kiện', () => {
  test('200: tên Sự kiện + "Bật camera"', async ({ page }) => {
    await signedIn(page);
    await mockCheckinApi(page, { [`GET /checkin/events/${EVENT_ID}`]: () => checkinEvent(EVENT_ID, EVENT_NAME) });
    await page.goto(SCAN_PATH);
    await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
    await expect(enableCamera(page)).toBeVisible();
  });

  test('401: sang đăng nhập với returnTo là chính trang này', async ({ page }) => {
    await mockIdentityApi(page);
    await mockCheckinApi(page, { [`GET /checkin/events/${EVENT_ID}`]: unauthenticated });
    await page.goto(SCAN_PATH);
    await page.waitForURL((url) => url.pathname === '/dang-nhap');
    expect(new URL(page.url()).search).toBe(`?returnTo=${encodeURIComponent(SCAN_PATH)}`);
  });

  // Story 5.6: CTV khi Sự kiện đã kết thúc (`EVENT_ENDED`) cũng vào màn hết quyền, thêm dòng "Sự kiện đã kết thúc.".
  // Story 7.1-b: CTV khi Sự kiện đã hủy (`CHECKIN_EVENT_CANCELLED`): tiêu đề cố định, thêm dòng "Sự kiện đã hủy.".
  const FORBIDDEN: [string, () => Reply, string, string | null][] = [
    ['NOT_A_MEMBER', notAMember, NOT_A_MEMBER_MESSAGE, null],
    ['EVENT_ACCESS_REVOKED', eventAccessRevoked, EVENT_ACCESS_REVOKED_MESSAGE, null],
    ['EVENT_ENDED', eventEnded, EVENT_ENDED_MESSAGE, EVENT_ENDED_NOTE],
    ['CHECKIN_EVENT_CANCELLED', checkinEventCancelled, NO_LONGER_CHECKER_TITLE, EVENT_CANCELLED_NOTE],
  ];
  for (const [code, reply, message, note] of FORBIDDEN) {
    test(`403 ${code}: màn hết quyền${note ? ` kèm "${note}"` : ''}, không tên Sự kiện`, async ({ page }) => {
      await signedIn(page);
      await mockCheckinApi(page, { [`GET /checkin/events/${EVENT_ID}`]: reply });
      await page.goto(SCAN_PATH);
      await expect(page.getByRole('heading', { name: message, exact: true })).toBeVisible();
      for (const known of [EVENT_ENDED_NOTE, EVENT_CANCELLED_NOTE]) {
        await expect(page.getByText(known, { exact: true })).toHaveCount(known === note ? 1 : 0);
      }
      await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
      await expect(enableCamera(page)).toHaveCount(0);
    });
  }

  test('tải lại sau khi đã hiện (quay lại tab) trả 403 EVENT_ACCESS_REVOKED: câu của api thay tên Sự kiện', async ({
    page,
  }) => {
    let revoked = false;
    await signedIn(page);
    const calls = await mockCheckinApi(page, {
      [`GET /checkin/events/${EVENT_ID}`]: () => (revoked ? eventAccessRevoked() : checkinEvent(EVENT_ID, EVENT_NAME)),
    });
    await page.goto(SCAN_PATH);
    await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();

    revoked = true;
    const gets = () => callsTo(calls, `/checkin/events/${EVENT_ID}`).length;
    const before = gets();
    // Quay lại tab → `useLiveResource` tải lại ngay (Story 5.7; không chờ `staleTime`).
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await expect.poll(gets).toBeGreaterThan(before);

    await expect(page.getByRole('heading', { name: EVENT_ACCESS_REVOKED_MESSAGE })).toBeVisible();
    await expect(page.getByText(EVENT_NAME)).toHaveCount(0);
    await expect(enableCamera(page)).toHaveCount(0);
  });

  test('lỗi tải (5xx): banner "Chưa tải được Màn quét", không tên Sự kiện; "Thử lại" → tên Sự kiện', async ({ page }) => {
    let failing = true;
    await signedIn(page);
    await mockCheckinApi(page, {
      [`GET /checkin/events/${EVENT_ID}`]: () =>
        failing ? apiError(500, 'INTERNAL_ERROR') : checkinEvent(EVENT_ID, EVENT_NAME),
    });
    await page.goto(SCAN_PATH);
    const banner = page.locator('[data-slot="status-banner"]');
    // Lỗi 5xx được thử lại 2 lần trước khi báo.
    await expect(banner).toContainText('Chưa tải được Màn quét', { timeout: 15_000 });
    await expect(page.getByText(EVENT_NAME)).toHaveCount(0);

    failing = false;
    await banner.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByRole('heading', { name: EVENT_NAME })).toBeVisible();
    await expect(enableCamera(page)).toBeVisible();
  });
});
