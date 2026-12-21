import type { Locator, Page } from '@playwright/test';

import {
  eventCancelKey,
  eventCancelPreviewKey,
  eventReportKey,
  eventRefundsExportKey,
  mockAdminApi,
  organizationEventsKey,
  refundsCsvFilename,
  type AdminCall,
  type Gate,
  type ModerationState,
} from './admin-mock';
import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, type Handler } from './identity-mock';

/*
 * Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5) trên trang chi tiết `/admin/bao-cao/:eventId`, API giả có trạng
 * thái: nút "Hủy Sự kiện" chỉ khi Sự kiện đang bán/ẩn và (Sự kiện hoặc BTC) bị khóa; `Dialog` tải số liệu xem trước, nêu
 * hậu quả, lý do bắt buộc, `Idempotency-Key` giữ nguyên khi "Thử lại"; `409` đã chốt; bảng Sự kiện của BTC bị khóa
 * (đang bán, ẩn hoặc đã hủy; Quyết định 7) và lỗi tải của nó; "Tải CSV hoàn tiền" của Sự kiện đã hủy và lỗi tải. Bề mặt
 * desktop (viewport 1280×800).
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const DESKTOP = { width: 1280, height: 800 };

const ORG_OPEN = '019a3b2c-0311-7abc-8def-0123456789ab';
const ORG_LOCKED = '019a3b2c-0312-7abc-8def-0123456789ab';
const EVENT_LOCKED = '019a3b2c-0411-7abc-8def-0123456789ab';
const EVENT_OPEN = '019a3b2c-0412-7abc-8def-0123456789ab';
const EVENT_ORG_LOCKED = '019a3b2c-0413-7abc-8def-0123456789ab';
const EVENT_ORG_LOCKED_2 = '019a3b2c-0414-7abc-8def-0123456789ab';
const EVENT_CANCELLED = '019a3b2c-0415-7abc-8def-0123456789ab';
const reportId = (n: number) => `019a3b2c-05${String(10 + n)}-7abc-8def-0123456789ab`;

const EVENT_LOCKED_NAME = 'Đêm nhạc gây quỹ';
const EVENT_OPEN_NAME = 'Hội thảo khởi nghiệp';
const EVENT_ORG_LOCKED_NAME = 'Giải chạy đêm';
const EVENT_ORG_LOCKED_2_NAME = 'Giải bơi mùa hè';
const EVENT_CANCELLED_NAME = 'Hội chợ sách cũ';
const SLUG_CANCELLED = 'hoi-cho-sach-cu-c5d6';
const LOCK = { lockedAt: '2026-12-10T03:00:00.000Z', reason: 'Lừa đảo đã xác minh' };

const CONSEQUENCES = (tickets: string, buyers: string) => [
  `Mọi Vé (${tickets}) sẽ bị hủy, kể cả Vé đã check-in.`,
  `Email gửi tới ${buyers} Người mua, báo Tingee đã hủy và cách đòi lại tiền.`,
  'Không hoàn tác được. Sự kiện vẫn giữ khóa.',
];

/**
 * BTC mở (một Sự kiện bị khóa, một không bị khóa, một đã hủy) và BTC bị khóa (hai Sự kiện, đang bán và ẩn). Mỗi Sự kiện
 * có một báo cáo đang mở để trang chi tiết mở được.
 */
function seed(): ModerationState {
  const events: ModerationState['events'] = [
    {
      id: EVENT_LOCKED,
      name: EVENT_LOCKED_NAME,
      slug: 'dem-nhac-gay-quy-a1b2',
      status: 'published',
      organizationId: ORG_OPEN,
      lock: LOCK,
      validTickets: 1234,
      emailBuyers: 56,
    },
    {
      id: EVENT_OPEN,
      name: EVENT_OPEN_NAME,
      slug: 'hoi-thao-khoi-nghiep-b2c3',
      status: 'published',
      organizationId: ORG_OPEN,
      lock: null,
      validTickets: 3,
      emailBuyers: 2,
    },
    {
      id: EVENT_ORG_LOCKED,
      name: EVENT_ORG_LOCKED_NAME,
      slug: 'giai-chay-dem-c3d4',
      status: 'hidden',
      organizationId: ORG_LOCKED,
      lock: null,
      validTickets: 8,
      emailBuyers: 5,
    },
    {
      id: EVENT_ORG_LOCKED_2,
      name: EVENT_ORG_LOCKED_2_NAME,
      slug: 'giai-boi-mua-he-d4e5',
      status: 'published',
      organizationId: ORG_LOCKED,
      lock: LOCK,
      validTickets: 0,
      emailBuyers: 0,
    },
    {
      id: EVENT_CANCELLED,
      name: EVENT_CANCELLED_NAME,
      slug: SLUG_CANCELLED,
      status: 'cancelled',
      organizationId: ORG_OPEN,
      lock: LOCK,
    },
  ];
  return {
    organizations: [
      { id: ORG_OPEN, name: 'CLB Âm Nhạc Quận 1', lock: null },
      { id: ORG_LOCKED, name: 'Giải Chạy Bộ Sáng', lock: { lockedAt: '2026-12-09T05:00:00.000Z', reason: 'Nhiều báo cáo' } },
    ],
    events,
    reports: events.map((e, n) => ({
      id: reportId(n),
      eventId: e.id,
      reason: 'scam' as const,
      description: null,
      createdAt: `2026-12-1${n % 2}T03:00:00.000Z`,
      status: 'open' as const,
      closedAt: null,
      reporterIpLabel: 'a1b2c3',
    })),
    log: [],
  };
}

async function openDetail(
  page: Page,
  eventId: string,
  { moderation = seed(), gate, handlers }: { moderation?: ModerationState; gate?: Gate; handlers?: Record<string, Handler> } = {},
) {
  await page.setViewportSize(DESKTOP);
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockAdminApi(page, { moderation, gate, handlers });
  await page.goto(`/admin/bao-cao/${eventId}`);
  return { calls, moderation };
}

const cancelButton = (page: Page) => page.locator('[data-slot="cancel-locked-event"]');
const cancelDialog = (page: Page) => page.getByRole('dialog', { name: 'Hủy Sự kiện?' });
const confirmCancel = (page: Page) => cancelDialog(page).getByRole('button', { name: 'Hủy Sự kiện', exact: true });
const consequences = (page: Page) => page.locator('[data-slot="cancel-locked-event-consequences"] li');
const reasonInput = (page: Page) => cancelDialog(page).getByLabel('Lý do', { exact: true });
const eventCard = (page: Page) => page.locator('[data-slot="moderated-event"]');
const organizationCard = (page: Page) => page.locator('[data-slot="moderated-organization"]');
const organizationEventRows = (page: Page) => page.locator('[data-slot="organization-event-row"]');
const logRows = (page: Page) => page.locator('[data-slot="moderation-log-row"]');
const csvButton = (page: Page) => page.locator('[data-slot="admin-refunds-csv"]');
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const postsTo = (calls: AdminCall[], key: string) => calls.filter((c) => `${c.method} ${c.path}` === key);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('AC: Sự kiện bị khóa → "Hủy Sự kiện" (destructive), Dialog nêu hậu quả theo số liệu, lý do bắt buộc; hủy → một lần gửi kèm khóa, toast, trạng thái "Đã hủy", nhật ký "Hủy Sự kiện", "Tải CSV hoàn tiền"', async ({
  page,
}) => {
  const { calls } = await openDetail(page, EVENT_LOCKED);
  await expect(heading(page, EVENT_LOCKED_NAME)).toBeVisible();
  await expect(cancelButton(page)).toHaveText('Hủy Sự kiện');
  await expect(cancelButton(page)).toHaveClass(/bg-destructive/);
  await expect(csvButton(page)).toHaveCount(0);

  await cancelButton(page).click();
  await expect(cancelDialog(page)).toBeVisible();
  await expect(consequences(page)).toHaveText(CONSEQUENCES('1.234', '56'));
  expect(postsTo(calls, eventCancelPreviewKey(EVENT_LOCKED))).toHaveLength(1);
  await expect(confirmCancel(page)).toHaveClass(/bg-destructive/);
  await expect(confirmCancel(page)).toBeDisabled();
  await reasonInput(page).fill('abc');
  await expect(confirmCancel(page)).toBeDisabled();
  await reasonInput(page).fill('  Lừa đảo, BTC không liên lạc được  ');
  await expect(confirmCancel(page)).toBeEnabled();
  await confirmCancel(page).click();

  await expect(page.getByText('Đã hủy Sự kiện. Email đang được gửi tới Người mua.')).toBeVisible();
  await expect(cancelDialog(page)).toBeHidden();
  await expect(heading(page, EVENT_LOCKED_NAME)).toBeFocused();

  const cancels = calls.filter((c) => c.method === 'POST');
  expect(cancels.map((c) => c.path)).toEqual([`/admin/events/${EVENT_LOCKED}/cancel`]);
  expect(cancels[0]!.headers['idempotency-key']).toMatch(UUID);
  expect(cancels[0]!.body).toEqual({ reason: 'Lừa đảo, BTC không liên lạc được' });

  // Tải lại chi tiết: trạng thái "Đã hủy", vẫn giữ khóa, không còn nút hủy; nhật ký có dòng "Hủy Sự kiện".
  await expect(eventCard(page)).toContainText('Đã hủy');
  await expect(eventCard(page).locator('[data-slot="lock-state"] [data-slot="status-badge"]')).toHaveText('Bị khóa');
  await expect(cancelButton(page)).toHaveCount(0);
  await expect(logRows(page)).toHaveCount(1);
  for (const text of ['Hủy Sự kiện', 'Sự kiện', EMAIL, 'Lừa đảo, BTC không liên lạc được']) {
    await expect(logRows(page).first()).toContainText(text);
  }
  expect(postsTo(calls, eventReportKey(EVENT_LOCKED)).length).toBeGreaterThanOrEqual(2);
  // Làm mới sau khi hủy không gọi lại xem trước (khóa của xem trước nằm ngoài gốc khu admin): một `platform_admin.read`.
  expect(postsTo(calls, eventCancelPreviewKey(EVENT_LOCKED))).toHaveLength(1);

  // "Tải CSV hoàn tiền": file của api.
  await expect(csvButton(page)).toHaveText('Tải CSV hoàn tiền');
  const download = page.waitForEvent('download');
  await csvButton(page).click();
  expect((await download).suggestedFilename()).toBe(refundsCsvFilename('dem-nhac-gay-quy-a1b2'));
  expect(postsTo(calls, eventRefundsExportKey(EVENT_LOCKED))).toHaveLength(1);
});

test('mở lại Dialog trên cùng Sự kiện tải lại số liệu xem trước (không dùng số cũ)', async ({ page }) => {
  const moderation = seed();
  const { calls } = await openDetail(page, EVENT_LOCKED, { moderation });
  await cancelButton(page).click();
  await expect(consequences(page)).toHaveText(CONSEQUENCES('1.234', '56'));
  await cancelDialog(page).getByRole('button', { name: 'Quay lại' }).click();
  await expect(cancelDialog(page)).toBeHidden();

  // Số liệu đổi ở api giữa hai lần mở (vd. có thêm Đơn).
  Object.assign(moderation.events.find((e) => e.id === EVENT_LOCKED)!, { validTickets: 1240, emailBuyers: 57 });
  await cancelButton(page).click();
  await expect(consequences(page)).toHaveText(CONSEQUENCES('1.240', '57'));
  expect(postsTo(calls, eventCancelPreviewKey(EVENT_LOCKED))).toHaveLength(2);
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
});

test('nút "Hủy Sự kiện" chỉ khi đang bán/ẩn và (Sự kiện hoặc BTC) bị khóa', async ({ page }) => {
  // Không khóa gì → không có nút.
  await openDetail(page, EVENT_OPEN);
  await expect(heading(page, EVENT_OPEN_NAME)).toBeVisible();
  await expect(cancelButton(page)).toHaveCount(0);

  // Chỉ BTC bị khóa (Sự kiện ẩn) → có nút.
  await page.goto(`/admin/bao-cao/${EVENT_ORG_LOCKED}`);
  await expect(heading(page, EVENT_ORG_LOCKED_NAME)).toBeVisible();
  await expect(cancelButton(page)).toBeVisible();

  // Đã hủy (dù còn khóa) → không có nút, có "Tải CSV hoàn tiền".
  await page.goto(`/admin/bao-cao/${EVENT_CANCELLED}`);
  await expect(heading(page, EVENT_CANCELLED_NAME)).toBeVisible();
  await expect(cancelButton(page)).toHaveCount(0);
  await expect(csvButton(page)).toBeVisible();
});

test('BTC bị khóa: thẻ BTC có bảng "Sự kiện của BTC" (tên dẫn tới trang chi tiết, trạng thái, Vé hợp lệ, khóa); hủy hết → hai dòng "Đã hủy", tên vẫn dẫn tới trang có "Tải CSV hoàn tiền"', async ({
  page,
}) => {
  const { calls } = await openDetail(page, EVENT_ORG_LOCKED);
  await expect(heading(page, EVENT_ORG_LOCKED_NAME)).toBeVisible();
  await expect(organizationCard(page).getByRole('heading', { name: 'Sự kiện của BTC' })).toBeVisible();
  await expect(organizationEventRows(page)).toHaveCount(2);
  const first = organizationEventRows(page).nth(0);
  await expect(first.getByRole('link', { name: EVENT_ORG_LOCKED_NAME })).toHaveAttribute(
    'href',
    `/admin/bao-cao/${EVENT_ORG_LOCKED}`,
  );
  await expect(first).toContainText('Ẩn');
  await expect(first).toContainText('8');
  await expect(first).toContainText('Không bị khóa');
  const second = organizationEventRows(page).nth(1);
  await expect(second).toContainText(EVENT_ORG_LOCKED_2_NAME);
  await expect(second).toContainText('Đã mở bán');
  await expect(second.locator('[data-slot="status-badge"]')).toHaveText('Bị khóa');
  expect(postsTo(calls, organizationEventsKey(ORG_LOCKED))).toHaveLength(1);

  // BTC không bị khóa → không có bảng.
  await page.goto(`/admin/bao-cao/${EVENT_LOCKED}`);
  await expect(heading(page, EVENT_LOCKED_NAME)).toBeVisible();
  await expect(organizationCard(page).locator('[data-slot="organization-events"]')).toHaveCount(0);
  expect(postsTo(calls, organizationEventsKey(ORG_OPEN))).toHaveLength(0);

  // Hủy Sự kiện ẩn → dòng của nó còn trong bảng, ghi "Đã hủy"; sang Sự kiện kia hủy nốt → cả hai dòng "Đã hủy".
  await page.goto(`/admin/bao-cao/${EVENT_ORG_LOCKED}`);
  await cancelButton(page).click();
  await expect(consequences(page)).toHaveText(CONSEQUENCES('8', '5'));
  await reasonInput(page).fill('BTC lừa đảo nhiều Sự kiện');
  await confirmCancel(page).click();
  await expect(cancelDialog(page)).toBeHidden();
  await expect(organizationEventRows(page)).toHaveCount(2);
  await expect(organizationEventRows(page).nth(0)).toContainText('Đã hủy');
  await expect(organizationEventRows(page).nth(1)).toContainText('Đã mở bán');
  await organizationEventRows(page).getByRole('link', { name: EVENT_ORG_LOCKED_2_NAME }).click();
  await expect(heading(page, EVENT_ORG_LOCKED_2_NAME)).toBeVisible();
  await cancelButton(page).click();
  await expect(consequences(page)).toHaveText(CONSEQUENCES('0', '0'));
  await reasonInput(page).fill('BTC lừa đảo nhiều Sự kiện');
  await confirmCancel(page).click();
  await expect(cancelDialog(page)).toBeHidden();
  await expect(organizationEventRows(page)).toHaveCount(2);
  for (const row of [organizationEventRows(page).nth(0), organizationEventRows(page).nth(1)]) {
    await expect(row).toContainText('Đã hủy');
  }
  await expect(organizationCard(page).getByText('BTC không có Sự kiện nào đang bán, ẩn hay đã hủy.')).toHaveCount(0);

  // Sự kiện đã hủy vẫn mở lại được từ bảng: trang của nó có "Tải CSV hoàn tiền", không còn nút hủy.
  await organizationEventRows(page).getByRole('link', { name: EVENT_ORG_LOCKED_NAME }).click();
  await expect(heading(page, EVENT_ORG_LOCKED_NAME)).toBeVisible();
  await expect(csvButton(page)).toBeVisible();
  await expect(cancelButton(page)).toHaveCount(0);
});

test('BTC bị khóa, api trả danh sách rỗng → "BTC không có Sự kiện nào đang bán, ẩn hay đã hủy."', async ({ page }) => {
  await openDetail(page, EVENT_ORG_LOCKED, {
    handlers: { [organizationEventsKey(ORG_LOCKED)]: () => ({ status: 200, body: [] }) },
  });
  await expect(heading(page, EVENT_ORG_LOCKED_NAME)).toBeVisible();
  await expect(organizationCard(page).getByText('BTC không có Sự kiện nào đang bán, ẩn hay đã hủy.')).toBeVisible();
  await expect(organizationEventRows(page)).toHaveCount(0);
});

test('bảng Sự kiện của BTC tải lỗi → banner "Chưa tải được Sự kiện của BTC" + "Thử lại"; hết lỗi thì "Thử lại" hiện bảng', async ({
  page,
}) => {
  let failing = true;
  const { calls } = await openDetail(page, EVENT_ORG_LOCKED, {
    gate: (request) =>
      failing && request.method() === 'GET' && request.url().endsWith(`/admin/organizations/${ORG_LOCKED}/events`)
        ? apiError(500, 'INTERNAL_ERROR')
        : undefined,
  });
  await expect(heading(page, EVENT_ORG_LOCKED_NAME)).toBeVisible();
  // Lỗi 5xx: query tự thử lại 2 lần trước khi báo.
  await expect(organizationCard(page).getByText('Chưa tải được Sự kiện của BTC')).toBeVisible({ timeout: 15_000 });
  await expect(organizationEventRows(page)).toHaveCount(0);
  failing = false;
  await organizationCard(page).getByRole('button', { name: 'Thử lại' }).click();
  await expect(organizationEventRows(page)).toHaveCount(2);
  await expect(organizationCard(page).getByText('Chưa tải được Sự kiện của BTC')).toHaveCount(0);
  expect(postsTo(calls, organizationEventsKey(ORG_LOCKED)).length).toBeGreaterThanOrEqual(2);
});

test('"Tải CSV hoàn tiền" lỗi → toast "Chưa tải được CSV hoàn tiền. Vui lòng thử lại.", không có file', async ({ page }) => {
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  const { calls } = await openDetail(page, EVENT_CANCELLED, {
    gate: (request) =>
      request.method() === 'GET' && request.url().endsWith(`/admin/events/${EVENT_CANCELLED}/refunds/export`)
        ? apiError(500, 'INTERNAL_ERROR')
        : undefined,
  });
  await expect(heading(page, EVENT_CANCELLED_NAME)).toBeVisible();
  await csvButton(page).click();
  await expect(page.getByText('Chưa tải được CSV hoàn tiền. Vui lòng thử lại.')).toBeVisible();
  await expect(csvButton(page)).toBeEnabled();
  expect(postsTo(calls, eventRefundsExportKey(EVENT_CANCELLED))).toHaveLength(1);
  expect(downloaded).toBe(false);
});

test('xem trước lỗi → banner "Chưa tải được số liệu hủy" + "Thử lại", nút hủy tắt tới khi có số liệu', async ({ page }) => {
  let failing = true;
  const { calls } = await openDetail(page, EVENT_LOCKED, {
    gate: (request) =>
      failing && request.url().endsWith('/cancel-preview') ? apiError(500, 'INTERNAL_ERROR') : undefined,
  });
  await cancelButton(page).click();
  await reasonInput(page).fill('Lừa đảo đã xác minh');
  // Lỗi 5xx: query tự thử lại 2 lần trước khi báo.
  await expect(cancelDialog(page).getByText('Chưa tải được số liệu hủy')).toBeVisible({ timeout: 15_000 });
  await expect(confirmCancel(page)).toBeDisabled();
  failing = false;
  await cancelDialog(page).getByRole('button', { name: 'Thử lại' }).click();
  await expect(consequences(page)).toHaveText(CONSEQUENCES('1.234', '56'));
  await expect(confirmCancel(page)).toBeEnabled();
  expect(postsTo(calls, eventCancelPreviewKey(EVENT_LOCKED)).length).toBeGreaterThanOrEqual(2);
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
});

test('lỗi 5xx khi hủy: giữ Dialog và lý do, "Thử lại" gửi lại cùng khóa idempotency', async ({ page }) => {
  let fail = 1;
  const { calls } = await openDetail(page, EVENT_LOCKED, {
    gate: (request) => {
      if (request.method() === 'POST' && fail > 0) {
        fail -= 1;
        return apiError(500, 'INTERNAL_ERROR');
      }
      return undefined;
    },
  });
  await cancelButton(page).click();
  await expect(consequences(page)).toHaveCount(3);
  await reasonInput(page).fill('Lừa đảo đã xác minh');
  await confirmCancel(page).click();
  await expect(cancelDialog(page).getByText('Chưa hủy được Sự kiện')).toBeVisible();
  await expect(reasonInput(page)).toHaveValue('Lừa đảo đã xác minh');
  await cancelDialog(page).getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã hủy Sự kiện. Email đang được gửi tới Người mua.')).toBeVisible();
  const cancels = postsTo(calls, eventCancelKey(EVENT_LOCKED));
  expect(cancels).toHaveLength(2);
  expect(cancels[1]!.headers['idempotency-key']).toBe(cancels[0]!.headers['idempotency-key']);
});

for (const code of ['EVENT_NOT_LOCKED', 'EVENT_STATUS_CONFLICT'] as const) {
  test(`409 ${code} đã chốt: đóng Dialog, toast, tải lại chi tiết`, async ({ page }) => {
    const moderation = seed();
    const { calls } = await openDetail(page, EVENT_LOCKED, {
      moderation,
      handlers: {
        [eventCancelKey(EVENT_LOCKED)]: () => {
          // Admin khác vừa mở khóa (hoặc vừa hủy) trước khi lần này tới api.
          const event = moderation.events[0]!;
          if (code === 'EVENT_NOT_LOCKED') event.lock = null;
          else event.status = 'cancelled';
          return apiError(409, code);
        },
      },
    });
    await cancelButton(page).click();
    await expect(consequences(page)).toHaveCount(3);
    await reasonInput(page).fill('Lừa đảo đã xác minh');
    const before = postsTo(calls, eventReportKey(EVENT_LOCKED)).length;
    await confirmCancel(page).click();
    await expect(cancelDialog(page)).toBeHidden();
    await expect(page.getByText('Lỗi giả lập')).toBeVisible();
    await expect(cancelButton(page)).toHaveCount(0);
    expect(postsTo(calls, eventReportKey(EVENT_LOCKED)).length).toBeGreaterThan(before);
    // Tải lại không gọi lại xem trước.
    expect(postsTo(calls, eventCancelPreviewKey(EVENT_LOCKED))).toHaveLength(1);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.13: hộp "Hủy Sự kiện?" và bảng Sự kiện của BTC bị khóa theo "Mực & Chanh". Hộp: focus đầu ở ô "Lý do";
// Textarea 11×14 và dòng gợi ý `caption` muted như hộp Khóa; "Hủy Sự kiện" `button-destructive` mờ .4 tới khi lý do hợp
// lệ và số liệu xem trước đã tải. Bảng: `data-table`, tên Sự kiện `text-link`, "Bị khóa" danger; "Khóa lúc …" `body-sm`
// tabular. Đo ở sáng và tối.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1213 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brandText: 'rgb(74, 102, 0)',
    danger: { fg: 'rgb(194, 31, 58)', bg: 'rgb(246, 224, 227)' },
    destructive: { bg: 'rgb(194, 31, 58)', fg: 'rgb(255, 255, 255)' },
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brandText: 'rgb(210, 255, 63)',
    danger: { fg: 'rgb(255, 107, 129)', bg: 'rgb(72, 41, 40)' },
    destructive: { bg: 'rgb(255, 107, 129)', fg: 'rgb(17, 18, 9)' },
  },
} as const;
const SCRIM_1213 = 'rgba(11, 12, 8, 0.6)';
/** Hộp của phần tử, làm tròn tới px (WebKit trả lệch dưới pixel, vd. 33.99994). */
const box1213 = async (locator: Locator) => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
};
const tabular1213 = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).fontVariantNumeric);

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1213[scheme];

  test.describe(`Story 12.13 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      // Giảm chuyển động: hộp thoại mở không hiệu ứng thu phóng, nút đổi độ mờ không chuyển dần.
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.setViewportSize(DESKTOP);
    });

    test('hộp "Hủy Sự kiện?": focus đầu ở ô "Lý do"; Textarea 11×14, gợi ý caption muted tabular như hộp Khóa; "Hủy Sự kiện" destructive mờ .4 tới khi lý do hợp lệ và số liệu xem trước đã tải; "Quay lại" button-secondary', async ({
      page,
    }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await openDetail(page, EVENT_LOCKED, {
        handlers: {
          [eventCancelPreviewKey(EVENT_LOCKED)]: async () => {
            await held;
            return { status: 200, body: { validTickets: 1234, emailBuyers: 56 } };
          },
        },
      });
      await expect(cancelButton(page)).toHaveCSS('background-color', look.destructive.bg);
      await expect(cancelButton(page)).toHaveCSS('color', look.destructive.fg);
      await cancelButton(page).click();
      const dialog = cancelDialog(page);
      await expect(dialog).toBeVisible();
      await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCSS('background-color', SCRIM_1213);
      await expect(dialog).toHaveCSS('background-color', look.surface);
      await expect(dialog).toHaveCSS('border-top-left-radius', '28px');
      await expect(reasonInput(page)).toBeFocused();

      // Ô "Lý do" và dòng gợi ý như hộp Khóa (`expectReasonField1213` của admin-moderation.spec.ts).
      const textarea = dialog.locator('[data-slot="moderation-reason"]');
      await expect(textarea).toHaveCSS('padding-top', '11px');
      await expect(textarea).toHaveCSS('padding-bottom', '11px');
      await expect(textarea).toHaveCSS('padding-left', '14px');
      await expect(textarea).toHaveCSS('padding-right', '14px');
      await expect(textarea).toHaveCSS('font-size', '16px');
      await expect(textarea).toHaveCSS('border-top-left-radius', '12px');
      expect((await box1213(textarea)).height).toBeGreaterThanOrEqual(112);
      const hint = dialog.locator('[data-slot="moderation-reason-hint"]');
      await expect(hint).toHaveCSS('font-size', '12px');
      await expect(hint).toHaveCSS('line-height', '18px');
      await expect(hint).toHaveCSS('font-weight', '500');
      await expect(hint).toHaveCSS('color', look.muted);
      expect(await tabular1213(hint)).toContain('tabular-nums');

      const confirm = confirmCancel(page);
      await expect(confirm).toHaveCSS('background-color', look.destructive.bg);
      await expect(confirm).toHaveCSS('color', look.destructive.fg);
      await expect(confirm).toHaveCSS('opacity', '0.4');
      // Lý do hợp lệ nhưng số liệu xem trước chưa về: vẫn mờ.
      await reasonInput(page).fill('Lừa đảo đã xác minh');
      await expect(dialog.locator('[data-slot="cancel-locked-event-preview"]')).toContainText('Đang tải');
      await expect(confirm).toHaveCSS('opacity', '0.4');
      release();
      await expect(consequences(page)).toHaveCount(3);
      await expect(confirm).toHaveCSS('opacity', '1');
      // Số liệu đã về, lý do trống: nút mờ, nối dòng gợi ý bằng `aria-describedby` như code.
      await reasonInput(page).fill('');
      await expect(confirm).toHaveCSS('opacity', '0.4');
      await expect(confirm).toHaveAttribute('aria-describedby', (await hint.getAttribute('id'))!);
      // Lý do thiếu: mờ lại; gợi ý không đổi màu.
      await reasonInput(page).fill('abc');
      await expect(confirm).toHaveCSS('opacity', '0.4');
      await expect(hint).toHaveCSS('color', look.muted);

      const footer = dialog.locator('[data-slot="dialog-footer"]');
      await expect(footer).toHaveCSS('flex-direction', 'column');
      const back = dialog.getByRole('button', { name: 'Quay lại' });
      await expect(back).toHaveCSS('background-color', look.surface);
      await expect(back).toHaveCSS('border-top-width', '1px');
      await expect(back).toHaveCSS('border-top-color', look.border);
      const f = await box1213(footer);
      const c = await box1213(confirm);
      const b = await box1213(back);
      expect([c.width, b.width]).toEqual([f.width, f.width]);
      expect(c.y + c.height).toBeLessThanOrEqual(b.y);
    });

    test('BTC bị khóa: "Bị khóa" danger, "Khóa lúc …" body-sm tabular; bảng "Sự kiện của BTC" theo data-table, tên Sự kiện text-link, "Bị khóa" danger', async ({
      page,
    }) => {
      await openDetail(page, EVENT_ORG_LOCKED);
      await expect(organizationEventRows(page)).toHaveCount(2);
      const lockState = organizationCard(page).locator('[data-slot="lock-state"]');
      const lockBadge = lockState.locator('[data-slot="status-badge"][data-tone="danger"]');
      await expect(lockBadge).toHaveCSS('color', look.danger.fg);
      await expect(lockBadge).toHaveCSS('background-color', look.danger.bg);
      const lockedAt = lockState.getByText(/^Khóa lúc /);
      await expect(lockedAt).toHaveCSS('font-size', '14px');
      await expect(lockedAt).toHaveCSS('line-height', '22px');
      expect(await tabular1213(lockedAt)).toContain('tabular-nums');

      const block = organizationCard(page).locator('[data-slot="organization-events"]');
      const title = block.getByRole('heading', { name: 'Sự kiện của BTC' });
      await expect(title).toHaveCSS('font-size', '14px');
      await expect(title).toHaveCSS('font-weight', '600');
      for (const head of await block.getByRole('columnheader').all()) {
        await expect(head).toHaveCSS('font-size', '12px');
        await expect(head).toHaveCSS('font-weight', '600');
        await expect(head).toHaveCSS('color', look.muted);
      }
      const first = organizationEventRows(page).nth(0);
      await expect(first).toHaveCSS('border-bottom-width', '1px');
      await expect(first).toHaveCSS('border-bottom-color', look.border);
      await expect(first.getByRole('cell').nth(1)).toHaveCSS('font-size', '14px');
      const link = first.getByRole('link', { name: EVENT_ORG_LOCKED_NAME });
      await expect(link).toHaveCSS('color', look.brandText);
      await expect(link).toHaveCSS('font-size', '14px');
      await expect(link).toHaveCSS('line-height', '20px');
      await expect(link).toHaveCSS('font-weight', '600');
      await expect(link).toHaveCSS('text-decoration-line', 'underline');
      await expect(link).toHaveCSS('text-underline-offset', '3px');
      const rowBadge = organizationEventRows(page).nth(1).locator('[data-slot="status-badge"]');
      await expect(rowBadge).toHaveAttribute('data-tone', 'danger');
      await expect(rowBadge).toHaveCSS('color', look.danger.fg);
      await expect(rowBadge).toHaveCSS('background-color', look.danger.bg);
    });
  });
}
