import type { Locator, Page } from '@playwright/test';

import {
  adminIpNotAllowed,
  closeReportsKey,
  EVENT_REPORTS_KEY,
  eventLockKey,
  eventReportKey,
  mockAdminApi,
  organizationLockKey,
  type AdminCall,
  type Gate,
  type ModerationState,
} from './admin-mock';
import { expect, test } from './fixtures';
import { apiError, EMAIL, me, mockIdentityApi, type Handler } from './identity-mock';

/*
 * Mục Báo cáo của `/admin` (Story 7.4-b) với API giả có trạng thái: tab "Báo cáo" (bảng nhóm theo Sự kiện, lọc "Chờ xử
 * lý"/"Tất cả"), trang chi tiết `/admin/bao-cao/:eventId` (báo cáo, khóa, nhật ký) và ba `Dialog` (khóa, mở khóa, "Đánh
 * dấu đã xử lý") với `Idempotency-Key`, lỗi mạng/5xx "Thử lại", lỗi đã chốt, cổng quyền. Bề mặt
 * desktop (viewport 1280×800); giờ luôn theo giờ Việt Nam, kể cả khi trình duyệt ở múi giờ khác.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const DESKTOP = { width: 1280, height: 800 };

const ORG_A = '019a3b2c-0301-7abc-8def-0123456789ab';
const ORG_B = '019a3b2c-0302-7abc-8def-0123456789ab';
const EVENT_A = '019a3b2c-0401-7abc-8def-0123456789ab';
const EVENT_B = '019a3b2c-0402-7abc-8def-0123456789ab';
const EVENT_C = '019a3b2c-0403-7abc-8def-0123456789ab';
const UNKNOWN_EVENT = '019a3b2c-0499-7abc-8def-0123456789ab';
const reportId = (n: number) => `019a3b2c-05${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;

const ORG_A_NAME = 'CLB Cờ Vua Quận 3';
const ORG_B_NAME = 'Giải Chạy Bộ Sáng';
const EVENT_A_NAME = 'Giải cờ nhanh mở rộng';
const EVENT_B_NAME = 'Giải chạy đêm';
const EVENT_C_NAME = 'Hội chợ sách cũ';
const SLUG_A = 'giai-co-nhanh-mo-rong-a1b2';
const ORG_B_LOCK_REASON = 'Nhiều báo cáo lừa đảo';

const LOCK_EVENT_CONSEQUENCE =
  'Sự kiện ngừng nhận Đơn ngay. Đơn đang chờ thanh toán vẫn được trả tiền và phát Vé; Vé đã phát vẫn hợp lệ. BTC không sửa được Sự kiện này.';
const UNLOCK_CONSEQUENCE = 'Sự kiện bán lại nếu còn bán được. Khóa khác (Sự kiện hoặc BTC) vẫn giữ.';

/**
 * Ba nhóm: A (BTC A, 2/3 báo cáo mở, mới nhất 29/11), B (BTC B đang bị khóa, 1/1 mở, 27/11), C (BTC A, đã xử lý hết,
 * 25/11). Nhật ký có sẵn một lần khóa BTC B.
 */
function seed(): ModerationState {
  return {
    organizations: [
      { id: ORG_A, name: ORG_A_NAME, lock: null },
      { id: ORG_B, name: ORG_B_NAME, lock: { lockedAt: '2026-11-27T05:00:00.000Z', reason: ORG_B_LOCK_REASON } },
    ],
    events: [
      { id: EVENT_A, name: EVENT_A_NAME, slug: SLUG_A, status: 'published', organizationId: ORG_A, lock: null },
      { id: EVENT_B, name: EVENT_B_NAME, slug: 'giai-chay-dem-b2c3', status: 'hidden', organizationId: ORG_B, lock: null },
      { id: EVENT_C, name: EVENT_C_NAME, slug: 'hoi-cho-sach-cu-c3d4', status: 'cancelled', organizationId: ORG_A, lock: null },
    ],
    reports: [
      {
        id: reportId(1),
        eventId: EVENT_A,
        reason: 'scam',
        description: 'Chuyển khoản xong không nhận được Vé, BTC không trả lời.',
        createdAt: '2026-11-29T03:00:00.000Z',
        status: 'open',
        closedAt: null,
        reporterIpLabel: 'a1b2c3',
      },
      {
        id: reportId(2),
        eventId: EVENT_A,
        reason: 'misleading',
        description: null,
        createdAt: '2026-11-28T03:00:00.000Z',
        status: 'closed',
        closedAt: '2026-11-28T09:00:00.000Z',
        reporterIpLabel: 'd4e5f6',
      },
      {
        id: reportId(3),
        eventId: EVENT_A,
        reason: 'scam',
        description: null,
        createdAt: '2026-11-27T03:00:00.000Z',
        status: 'open',
        closedAt: null,
        reporterIpLabel: 'a1b2c3',
      },
      {
        id: reportId(4),
        eventId: EVENT_B,
        reason: 'other',
        description: 'Ảnh bìa lấy của Sự kiện khác.',
        createdAt: '2026-11-27T01:00:00.000Z',
        status: 'open',
        closedAt: null,
        reporterIpLabel: '0f0f0f',
      },
      {
        id: reportId(5),
        eventId: EVENT_C,
        reason: 'prohibited',
        description: null,
        createdAt: '2026-11-25T03:00:00.000Z',
        status: 'closed',
        closedAt: '2026-11-26T03:00:00.000Z',
        reporterIpLabel: '123abc',
      },
    ],
    log: [
      {
        id: '019a3b2c-0e01-7abc-8def-0123456789ab',
        target: 'organization',
        action: 'locked',
        reason: ORG_B_LOCK_REASON,
        actorEmail: 'mod@tingee.vn',
        createdAt: '2026-11-27T05:00:00.000Z',
        eventId: null,
        organizationId: ORG_B,
      },
    ],
  };
}

async function openAdmin(
  page: Page,
  {
    path = '/admin?tab=bao-cao',
    moderation = seed(),
    gate,
    handlers,
  }: {
    path?: string;
    moderation?: ModerationState;
    gate?: Gate;
    handlers?: Record<string, Handler>;
  } = {},
) {
  await page.setViewportSize(DESKTOP);
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const calls = await mockAdminApi(page, { moderation, gate, handlers });
  await page.goto(path);
  return { calls, moderation };
}

const detailPath = (eventId: string) => `/admin/bao-cao/${eventId}`;
const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const groupRows = (page: Page) => page.locator('[data-slot="event-report-group-row"]');
const groupRow = (page: Page, name: string) => groupRows(page).filter({ hasText: name });
const reportRows = (page: Page) => page.locator('[data-slot="admin-event-report-row"]');
const logRows = (page: Page) => page.locator('[data-slot="moderation-log-row"]');
const eventCard = (page: Page) => page.locator('[data-slot="moderated-event"]');
const organizationCard = (page: Page) => page.locator('[data-slot="moderated-organization"]');
const lockDialog = (page: Page) => page.getByRole('dialog', { name: 'Khóa Sự kiện hoặc BTC?' });
const pageLockButton = (page: Page) =>
  page.locator('[data-slot="event-report-actions"]').getByRole('button', { name: 'Khóa', exact: true });
const confirmLock = (page: Page) => lockDialog(page).getByRole('button', { name: 'Khóa', exact: true });
const reasonInput = (page: Page) => page.getByRole('dialog').getByLabel('Lý do', { exact: true });
const posts = (calls: AdminCall[]) => calls.filter((c) => c.method === 'POST');
const gets = (calls: AdminCall[], key: string) => calls.filter((c) => `${c.method} ${c.path}` === key);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// ---------------------------------------------------------------------------------------------------------------
// Tab "Báo cáo"
// ---------------------------------------------------------------------------------------------------------------

test('tab "Báo cáo" (cuối dãy, ?tab=bao-cao): bảng nhóm "Chờ xử lý" mới nhất trước; "Tất cả" thêm nhóm đã xử lý', async ({
  page,
}) => {
  const { calls } = await openAdmin(page, { path: '/admin' });
  await expect(page.getByRole('tab').last()).toHaveText('Báo cáo');
  await tab(page, 'Báo cáo').click();
  await expect(tab(page, 'Báo cáo')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => new URL(page.url()).search).toBe('?tab=bao-cao');

  await expect(page.getByRole('radio', { name: 'Chờ xử lý' })).toBeChecked();
  await expect(groupRows(page)).toHaveCount(2);
  const a = groupRows(page).nth(0);
  await expect(a).toContainText(EVENT_A_NAME);
  await expect(a).toContainText(ORG_A_NAME);
  await expect(a.locator('[data-slot="event-report-group-count"]')).toHaveText('2/3');
  await expect(a.locator('[data-slot="event-report-group-reasons"] li')).toHaveText([
    'Lừa đảo, thu tiền mà không tổ chức (2)',
    'Thông tin Sự kiện sai hoặc gây hiểu nhầm (1)',
  ]);
  await expect(a).toContainText('10:00 29/11/2026');
  await expect(a.locator('[data-slot="status-badge"]')).toHaveText(['Chờ xử lý']);
  await expect(a.getByRole('link', { name: `Xem chi tiết ${EVENT_A_NAME}` })).toHaveAttribute('href', detailPath(EVENT_A));

  // BTC đang bị khóa → badge danger "Bị khóa" ở cột Sự kiện.
  const b = groupRows(page).nth(1);
  await expect(b).toContainText(EVENT_B_NAME);
  await expect(b).toContainText(ORG_B_NAME);
  const locked = b.locator('[data-slot="status-badge"][data-tone="danger"]');
  await expect(locked).toHaveText('Bị khóa');
  await expect(b.locator('[data-slot="event-report-group-count"]')).toHaveText('1/1');
  await expect(b).toContainText('Lý do khác (1)');
  await expect(groupRow(page, EVENT_C_NAME)).toHaveCount(0);

  await page.getByRole('radio', { name: 'Tất cả' }).check();
  await expect(groupRows(page)).toHaveCount(3);
  const c = groupRow(page, EVENT_C_NAME);
  await expect(c.locator('[data-slot="event-report-group-count"]')).toHaveText('0/1');
  await expect(c.locator('[data-slot="status-badge"]')).toHaveText(['Đã xử lý']);
  expect(gets(calls, EVENT_REPORTS_KEY('pending'))).toHaveLength(1);
  expect(gets(calls, EVENT_REPORTS_KEY('all'))).toHaveLength(1);

  // Mở thẳng URL của tab: tab "Báo cáo" chọn sẵn.
  await page.reload();
  await expect(tab(page, 'Báo cáo')).toHaveAttribute('aria-selected', 'true');
  await expect(groupRows(page)).toHaveCount(2);
});

test('chưa có báo cáo: "Chưa có báo cáo nào." ở cả hai bộ lọc', async ({ page }) => {
  await openAdmin(page, { moderation: { events: [], organizations: [], reports: [], log: [] } });
  await expect(page.getByText('Chưa có báo cáo nào.')).toBeVisible();
  await page.getByRole('radio', { name: 'Tất cả' }).check();
  await expect(page.getByText('Chưa có báo cáo nào.')).toBeVisible();
  await expect(groupRows(page)).toHaveCount(0);
});

test('lỗi tải danh sách: banner "Chưa tải được danh sách báo cáo" + "Thử lại"', async ({ page }) => {
  let failing = true;
  const { calls } = await openAdmin(page, {
    gate: (request) =>
      failing && request.url().includes('/admin/event-reports') ? apiError(500, 'INTERNAL_ERROR') : undefined,
  });
  // Lỗi 5xx: query tự thử lại 2 lần trước khi báo.
  await expect(page.getByText('Chưa tải được danh sách báo cáo')).toBeVisible({ timeout: 15_000 });
  failing = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(groupRows(page)).toHaveCount(2);
  expect(gets(calls, EVENT_REPORTS_KEY('pending')).length).toBeGreaterThanOrEqual(2);
});

test('chưa đăng nhập ở tab "Báo cáo" → đăng nhập với returnTo=/admin?tab=bao-cao', async ({ page }) => {
  await openAdmin(page, { gate: () => apiError(401, 'UNAUTHENTICATED') });
  await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent('/admin?tab=bao-cao')}`);
});

// ---------------------------------------------------------------------------------------------------------------
// Trang chi tiết
// ---------------------------------------------------------------------------------------------------------------

test('chi tiết: Sự kiện (link trang công khai, trạng thái), BTC bị khóa (lúc khóa, lý do), báo cáo mới trước kèm nhãn nhóm IP, nhật ký; không có danh tính người báo cáo', async ({
  page,
}) => {
  await openAdmin(page, { path: detailPath(EVENT_A) });
  await expect(page.getByRole('heading', { level: 1, name: EVENT_A_NAME })).toBeVisible();
  await expect(eventCard(page).getByRole('link', { name: /^\/e\// })).toHaveAttribute('href', `/e/${SLUG_A}`);
  await expect(eventCard(page).getByRole('link', { name: /^\/e\// })).toHaveAttribute('target', '_blank');
  await expect(eventCard(page)).toContainText('Đã mở bán');
  await expect(eventCard(page)).toContainText('Không bị khóa');
  await expect(eventCard(page).getByRole('button')).toHaveCount(0);
  await expect(organizationCard(page)).toContainText(ORG_A_NAME);
  await expect(organizationCard(page)).toContainText('Không bị khóa');
  await expect(page.locator('[data-slot="event-report-actions"] [data-slot="status-badge"]')).toHaveText('Chờ xử lý');
  await expect(page.locator('[data-slot="event-report-open-count"]')).toHaveText('2 báo cáo chờ xử lý / 3 báo cáo');

  await expect(reportRows(page)).toHaveCount(3);
  const first = reportRows(page).nth(0);
  await expect(first).toContainText('Lừa đảo, thu tiền mà không tổ chức');
  await expect(first).toContainText('Chuyển khoản xong không nhận được Vé, BTC không trả lời.');
  await expect(first).toContainText('10:00 29/11/2026');
  await expect(first).toContainText('Chờ xử lý');
  await expect(first).toContainText('a1b2c3');
  const second = reportRows(page).nth(1);
  await expect(second).toContainText('Thông tin Sự kiện sai hoặc gây hiểu nhầm');
  await expect(second).toContainText('Không có mô tả');
  await expect(second).toContainText('Đã xử lý');
  await expect(second).toContainText('d4e5f6');
  await expect(page.getByText('Chưa có lần khóa hay mở khóa nào.')).toBeVisible();
  // Không email hay tên người báo cáo (API cũng không trả; nhật ký của Sự kiện này còn trống).
  await expect(page.locator('[data-slot="event-report-detail"]').getByText(/@/)).toHaveCount(0);

  await page.goto(detailPath(EVENT_B));
  await expect(page.getByRole('heading', { level: 1, name: EVENT_B_NAME })).toBeVisible();
  await expect(eventCard(page)).toContainText('Ẩn');
  const lockState = organizationCard(page).locator('[data-slot="lock-state"]');
  await expect(lockState.locator('[data-slot="status-badge"]')).toHaveText('Bị khóa');
  await expect(lockState.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'danger');
  await expect(lockState).toContainText('Khóa lúc 12:00 27/11/2026');
  await expect(lockState).toContainText(`Lý do: ${ORG_B_LOCK_REASON}`);
  await expect(organizationCard(page).getByRole('button', { name: 'Mở khóa BTC' })).toBeVisible();
  await expect(logRows(page)).toHaveCount(1);
  for (const text of ['Khóa', 'BTC', 'mod@tingee.vn', '12:00 27/11/2026', ORG_B_LOCK_REASON]) {
    await expect(logRows(page).first()).toContainText(text);
  }
});

test('AC: mở chi tiết từ tab, khóa Sự kiện → một lần gửi kèm khóa idempotency, badge "Bị khóa" và dòng nhật ký mới; "Quay lại" về tab Báo cáo', async ({
  page,
}) => {
  const { calls } = await openAdmin(page);
  await page.getByRole('link', { name: `Xem chi tiết ${EVENT_A_NAME}` }).click();
  await page.waitForURL(`**${detailPath(EVENT_A)}`);
  await expect(page.getByRole('heading', { level: 1, name: EVENT_A_NAME })).toBeVisible();

  await pageLockButton(page).click();
  const dialog = lockDialog(page);
  await expect(dialog.getByRole('radio', { name: new RegExp(`^Sự kiện “${EVENT_A_NAME}”`) })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: new RegExp(`^BTC “${ORG_A_NAME}”`) })).toBeEnabled();
  await expect(dialog).toContainText(LOCK_EVENT_CONSEQUENCE);
  await expect(confirmLock(page)).toHaveClass(/bg-destructive/);
  await reasonInput(page).fill('  Thu tiền nhưng không tổ chức  ');
  await confirmLock(page).click();

  await expect(page.getByText('Đã khóa Sự kiện.')).toBeVisible();
  await expect(dialog).toBeHidden();
  // Xong thì focus về tiêu đề trang.
  await expect(page.getByRole('heading', { level: 1, name: EVENT_A_NAME })).toBeFocused();

  const locks = posts(calls);
  expect(locks.map((c) => c.path)).toEqual([`/admin/events/${EVENT_A}/lock`]);
  expect(locks[0]!.headers['idempotency-key']).toMatch(UUID);
  expect(locks.map((c) => c.body)).toEqual([{ reason: 'Thu tiền nhưng không tổ chức' }]);

  const lockState = eventCard(page).locator('[data-slot="lock-state"]');
  await expect(lockState.locator('[data-slot="status-badge"]')).toHaveText('Bị khóa');
  await expect(lockState).toContainText('Lý do: Thu tiền nhưng không tổ chức');
  await expect(eventCard(page).getByRole('button', { name: 'Mở khóa Sự kiện' })).toBeVisible();
  await expect(logRows(page)).toHaveCount(1);
  for (const text of ['Khóa', 'Sự kiện', EMAIL, 'Thu tiền nhưng không tổ chức']) {
    await expect(logRows(page).first()).toContainText(text);
  }

  await page.getByRole('link', { name: 'Quay lại' }).click();
  await page.waitForURL((url) => url.pathname === '/admin' && url.search === '?tab=bao-cao');
  await expect(tab(page, 'Báo cáo')).toHaveAttribute('aria-selected', 'true');
  await expect(groupRow(page, EVENT_A_NAME).locator('[data-slot="status-badge"][data-tone="danger"]')).toHaveText(
    'Bị khóa',
  );
});

test('khóa BTC: Sự kiện đã khóa thì lựa chọn đó tắt kèm "Đang bị khóa", mặc định chọn BTC; khóa xong cả hai đều khóa → "Khóa" tắt kèm lý do', async ({
  page,
}) => {
  const moderation = seed();
  moderation.events[0]!.lock = { lockedAt: '2026-11-29T05:00:00.000Z', reason: 'Lừa đảo rõ ràng' };
  const { calls } = await openAdmin(page, { path: detailPath(EVENT_A), moderation });
  await pageLockButton(page).click();
  const dialog = lockDialog(page);
  const eventOption = dialog.getByRole('radio', { name: /^Sự kiện/ });
  await expect(eventOption).toBeDisabled();
  await expect(dialog.getByText('Đang bị khóa')).toBeVisible();
  // Story 12.3: `radio-filter` tắt kiểu Khóa: viền `border`, nền `sunken`; nhãn giữ màu `text`.
  await expect(eventOption).toHaveCSS('border-top-color', 'rgb(220, 221, 210)');
  await expect(eventOption).toHaveCSS('background-color', 'rgb(234, 234, 226)');
  const eventLabel = dialog.locator('label').filter({ has: page.getByRole('radio', { name: /^Sự kiện/ }) });
  await expect(eventLabel).toHaveCSS('color', 'rgb(17, 18, 9)');
  await expect(dialog.getByRole('radio', { name: /^BTC/ })).toBeChecked();
  await expect(dialog).toContainText(
    `Mọi Sự kiện của ${ORG_A_NAME} ngừng nhận Đơn; BTC không tạo hay sửa Sự kiện nào. BTC vẫn xem Đơn, check-in và xuất danh sách.`,
  );
  await reasonInput(page).fill('BTC mạo danh câu lạc bộ khác');
  await confirmLock(page).click();
  await expect(page.getByText('Đã khóa BTC.')).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(posts(calls).map((c) => c.path)).toEqual([`/admin/organizations/${ORG_A}/lock`]);
  expect(posts(calls)[0]!.body).toEqual({ reason: 'BTC mạo danh câu lạc bộ khác' });

  await expect(organizationCard(page).locator('[data-slot="lock-state"]')).toContainText('BTC mạo danh câu lạc bộ khác');
  await expect(pageLockButton(page)).toBeDisabled();
  const reason = page.getByText('Sự kiện và BTC đều đang bị khóa.');
  await expect(reason).toBeVisible();
  await expect(pageLockButton(page)).toHaveAttribute('aria-describedby', (await reason.getAttribute('id'))!);
});

test('mở khóa BTC: Dialog nêu hậu quả, lý do bắt buộc; POST …/unlock kèm khóa → badge mất, dòng nhật ký mới trên dòng cũ', async ({
  page,
}) => {
  const { calls } = await openAdmin(page, { path: detailPath(EVENT_B) });
  await organizationCard(page).getByRole('button', { name: 'Mở khóa BTC' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mở khóa BTC?' });
  await expect(dialog).toContainText(UNLOCK_CONSEQUENCE);
  const confirm = dialog.getByRole('button', { name: 'Mở khóa', exact: true });
  await expect(confirm).toBeDisabled();
  await reasonInput(page).fill('Đã xác minh BTC');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText('Đã mở khóa BTC.')).toBeVisible();
  await expect(dialog).toBeHidden();

  const [unlock] = posts(calls);
  expect(unlock!.path).toBe(`/admin/organizations/${ORG_B}/unlock`);
  expect(unlock!.body).toEqual({ reason: 'Đã xác minh BTC' });
  expect(unlock!.headers['idempotency-key']).toMatch(UUID);

  await expect(organizationCard(page)).toContainText('Không bị khóa');
  await expect(organizationCard(page).getByRole('button', { name: 'Mở khóa BTC' })).toHaveCount(0);
  await expect(logRows(page)).toHaveCount(2);
  await expect(logRows(page).nth(0)).toContainText('Mở khóa');
  await expect(logRows(page).nth(0)).toContainText('Đã xác minh BTC');
  await expect(logRows(page).nth(0)).toContainText(EMAIL);
  await expect(logRows(page).nth(1)).toContainText(ORG_B_LOCK_REASON);
  await expect(page.getByRole('heading', { level: 1, name: EVENT_B_NAME })).toBeFocused();
});

test('"Đánh dấu đã xử lý": Dialog nêu số báo cáo sẽ đóng → POST …/close kèm khóa, không body → "Đã xử lý", nút biến mất', async ({
  page,
}) => {
  const { calls } = await openAdmin(page, { path: detailPath(EVENT_A) });
  await page.getByRole('button', { name: 'Đánh dấu đã xử lý' }).click();
  const dialog = page.getByRole('dialog', { name: 'Đánh dấu đã xử lý?' });
  await expect(dialog).toContainText('Đóng 2 báo cáo đang chờ xử lý của Sự kiện này.');
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog).toBeHidden();
  expect(posts(calls)).toEqual([]);

  await page.getByRole('button', { name: 'Đánh dấu đã xử lý' }).click();
  await dialog.getByRole('button', { name: 'Đánh dấu đã xử lý' }).click();
  await expect(page.getByText('Đã đánh dấu đã xử lý 2 báo cáo.')).toBeVisible();
  await expect(dialog).toBeHidden();
  const [close] = posts(calls);
  expect(close!.path).toBe(`/admin/event-reports/${EVENT_A}/close`);
  expect(close!.body).toBeNull();
  expect(close!.headers['idempotency-key']).toMatch(UUID);

  await expect(page.locator('[data-slot="event-report-actions"] [data-slot="status-badge"]')).toHaveText('Đã xử lý');
  await expect(page.getByRole('button', { name: 'Đánh dấu đã xử lý' })).toHaveCount(0);
  await expect(reportRows(page).getByText('Chờ xử lý')).toHaveCount(0);

  // Danh sách "Chờ xử lý" không còn nhóm này.
  await page.getByRole('link', { name: 'Quay lại' }).click();
  await expect(groupRows(page)).toHaveCount(1);
  await expect(groupRow(page, EVENT_A_NAME)).toHaveCount(0);
});

test('lý do sai (rỗng, < 5, > 500 ký tự sau trim): nút xác nhận tắt, lỗi tại ô, không gọi api', async ({ page }) => {
  const { calls } = await openAdmin(page, { path: detailPath(EVENT_A) });
  await pageLockButton(page).click();
  const dialog = lockDialog(page);
  const hint = dialog.locator('[data-slot="moderation-reason-hint"]');
  await expect(confirmLock(page)).toBeDisabled();
  await expect(confirmLock(page)).toHaveAttribute('aria-describedby', (await hint.getAttribute('id'))!);
  await expect(hint).toHaveText('Bắt buộc, từ 5 đến 500 ký tự · 0/500');
  // Story 12.3: gợi ý chữ `caption`.
  await expect(hint).toHaveCSS('font-size', '12px');

  await reasonInput(page).fill('  abc  ');
  await expect(dialog.getByRole('alert')).toHaveText('Lý do cần ít nhất 5 ký tự.');
  await expect(reasonInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(hint).toHaveText('Bắt buộc, từ 5 đến 500 ký tự · 3/500');
  await expect(confirmLock(page)).toBeDisabled();

  await reasonInput(page).fill('a'.repeat(501));
  await expect(dialog.getByRole('alert')).toHaveText('Lý do tối đa 500 ký tự.');
  await expect(confirmLock(page)).toBeDisabled();

  await reasonInput(page).fill('    ');
  await expect(dialog.getByRole('alert')).toHaveText('Nhập lý do.');
  await expect(confirmLock(page)).toBeDisabled();

  await reasonInput(page).fill('Lừa đảo');
  // Vùng lỗi rỗng thì ẩn.
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(confirmLock(page)).toBeEnabled();
  expect(posts(calls)).toEqual([]);
});

test('lỗi máy chủ (500) rồi mất mạng: Dialog giữ lựa chọn và lý do, báo lỗi kèm "Thử lại"; thử lại gửi cùng khóa', async ({
  page,
}) => {
  let failing = true;
  const { calls } = await openAdmin(page, {
    path: detailPath(EVENT_A),
    gate: (request) => (failing && request.method() === 'POST' ? apiError(500, 'INTERNAL_ERROR') : undefined),
  });
  await pageLockButton(page).click();
  const dialog = lockDialog(page);
  await dialog.getByRole('radio', { name: /^BTC/ }).check();
  await reasonInput(page).fill('BTC không liên lạc được');
  await confirmLock(page).click();
  await expect(dialog.getByText('Chưa khóa được')).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { name: /^BTC/ })).toBeChecked();
  await expect(reasonInput(page)).toHaveValue('BTC không liên lạc được');

  // Mất mạng: request không tới api.
  failing = false;
  const lockUrl = (url: URL) => url.pathname.endsWith(`/admin/organizations/${ORG_A}/lock`);
  await page.route(lockUrl, (route) => route.abort('internetdisconnected'));
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(dialog.getByText('Không kết nối được máy chủ. Vui lòng thử lại.')).toBeVisible();
  await expect(reasonInput(page)).toHaveValue('BTC không liên lạc được');

  await page.unroute(lockUrl);
  await dialog.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByText('Đã khóa BTC.')).toBeVisible();
  await expect(dialog).toBeHidden();

  const locks = posts(calls);
  expect(locks.length).toBeGreaterThanOrEqual(2);
  expect(new Set(locks.map((c) => c.headers['idempotency-key'])).size).toBe(1);
  expect(locks.every((c) => c.path === `/admin/organizations/${ORG_A}/lock`)).toBe(true);
  await expect(organizationCard(page).locator('[data-slot="lock-state"]')).toContainText('BTC không liên lạc được');

  // Lần mở sau là một lần thao tác mới: khóa mới.
  await organizationCard(page).getByRole('button', { name: 'Mở khóa BTC' }).click();
  await reasonInput(page).fill('Đã liên lạc được');
  await page.getByRole('dialog', { name: 'Mở khóa BTC?' }).getByRole('button', { name: 'Mở khóa', exact: true }).click();
  await expect(page.getByText('Đã mở khóa BTC.')).toBeVisible();
  const unlock = posts(calls).at(-1)!;
  expect(unlock.path).toBe(`/admin/organizations/${ORG_A}/unlock`);
  expect(unlock.headers['idempotency-key']).not.toBe(locks[0]!.headers['idempotency-key']);
});

test('đang gửi: nút xác nhận quay spinner, bấm lặp, Esc hay Hủy không gửi thêm; xong thì Dialog đóng', async ({ page }) => {
  let release = () => {};
  const hold = new Promise<void>((resolve) => (release = resolve));
  const { calls } = await openAdmin(page, {
    path: detailPath(EVENT_A),
    handlers: {
      [eventLockKey(EVENT_A, 'lock')]: async () => {
        await hold;
        return {
          status: 200,
          body: { target: 'event', id: EVENT_A, lock: { lockedAt: '2026-11-30T03:00:00.000Z', reason: 'Lừa đảo rõ ràng' } },
        };
      },
    },
  });
  await pageLockButton(page).click();
  await reasonInput(page).fill('Lừa đảo rõ ràng');
  // Đang gửi: tên nút có thêm chữ của spinner.
  const confirm = lockDialog(page).getByRole('button', { name: /^Khóa/ });
  await confirm.click();
  await expect(confirm).toHaveAttribute('aria-busy', 'true');
  await confirm.click();
  await page.keyboard.press('Escape');
  await lockDialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(lockDialog(page)).toBeVisible();
  expect(posts(calls)).toHaveLength(1);
  release();
  await expect(page.getByText('Đã khóa Sự kiện.')).toBeVisible();
  await expect(lockDialog(page)).toBeHidden();
  expect(posts(calls)).toHaveLength(1);
});

test('lỗi đã chốt (404): đóng Dialog, toast, tải lại chi tiết và danh sách', async ({ page }) => {
  const { calls } = await openAdmin(page, {
    path: detailPath(EVENT_A),
    handlers: {
      [eventLockKey(EVENT_A, 'lock')]: () => ({
        status: 404,
        body: { error: { code: 'EVENT_NOT_FOUND', message: 'Không tìm thấy Sự kiện.', details: null } },
      }),
    },
  });
  await expect(reportRows(page)).toHaveCount(3);
  await pageLockButton(page).click();
  await reasonInput(page).fill('Lừa đảo rõ ràng');
  await confirmLock(page).click();
  await expect(page.getByText('Không tìm thấy Sự kiện.')).toBeVisible();
  await expect(lockDialog(page)).toBeHidden();
  await expect.poll(() => gets(calls, eventReportKey(EVENT_A)).length).toBe(2);
});

test('lỗi tải chi tiết (5xx): banner "Chưa tải được báo cáo" + "Thử lại"; thử lại được thì chi tiết hiện ra', async ({
  page,
}) => {
  let failing = true;
  const { calls } = await openAdmin(page, {
    path: detailPath(EVENT_A),
    gate: (request) =>
      failing && request.url().includes(`/admin/event-reports/${EVENT_A}`) ? apiError(500, 'INTERNAL_ERROR') : undefined,
  });
  // Lỗi 5xx: query tự thử lại 2 lần trước khi báo.
  await expect(page.getByText('Chưa tải được báo cáo')).toBeVisible({ timeout: 15_000 });
  await expect(reportRows(page)).toHaveCount(0);
  failing = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.getByRole('heading', { level: 1, name: EVENT_A_NAME })).toBeVisible();
  await expect(reportRows(page)).toHaveCount(3);
  await expect(page.getByText('Chưa tải được báo cáo')).toHaveCount(0);
  expect(gets(calls, eventReportKey(EVENT_A)).length).toBeGreaterThanOrEqual(2);
});

test('chi tiết của Sự kiện không có (id sai, nháp → 404): "Không tìm thấy Sự kiện này." + link về tab Báo cáo', async ({
  page,
}) => {
  await openAdmin(page, { path: detailPath(UNKNOWN_EVENT) });
  await expect(page.getByText('Không tìm thấy Sự kiện này.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Về danh sách báo cáo' })).toHaveAttribute('href', '/admin?tab=bao-cao');
  await page.getByRole('link', { name: 'Về danh sách báo cáo' }).click();
  await expect(tab(page, 'Báo cáo')).toHaveAttribute('aria-selected', 'true');
});

test.describe('trạng thái chặn ở trang chi tiết (như `/admin`)', () => {
  test('mạng không được phép → empty-state mạng, không có nội dung', async ({ page }) => {
    await openAdmin(page, { path: detailPath(EVENT_A), gate: adminIpNotAllowed });
    await expect(page.getByText('Bạn đang truy cập từ mạng không được phép.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(0);
    await expect(reportRows(page)).toHaveCount(0);
  });

  test('không có cờ → empty-state không quyền', async ({ page }) => {
    await openAdmin(page, { path: detailPath(EVENT_A), gate: () => apiError(403, 'FORBIDDEN_ROLE') });
    await expect(page.getByText('Bạn không có quyền vào trang này.')).toBeVisible();
    await expect(reportRows(page)).toHaveCount(0);
  });

  test('chưa đăng nhập → đăng nhập với returnTo là trang chi tiết', async ({ page }) => {
    await openAdmin(page, { path: detailPath(EVENT_A), gate: () => apiError(401, 'UNAUTHENTICATED') });
    await page.waitForURL(`**/dang-nhap?returnTo=${encodeURIComponent(detailPath(EVENT_A))}`);
  });

  test('bị thu cờ giữa phiên: khóa nhận FORBIDDEN_ROLE → đóng Dialog, trang chuyển sang empty-state không quyền', async ({
    page,
  }) => {
    let flag = true;
    await openAdmin(page, { path: detailPath(EVENT_A), gate: () => (flag ? undefined : apiError(403, 'FORBIDDEN_ROLE')) });
    await expect(reportRows(page)).toHaveCount(3);
    await pageLockButton(page).click();
    await reasonInput(page).fill('Lừa đảo rõ ràng');
    flag = false;
    await confirmLock(page).click();
    await expect(page.getByText('Bạn không có quyền vào trang này.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('mở khóa Sự kiện từ chi tiết: POST …/events/:id/unlock; khóa BTC vẫn giữ (badge BTC còn)', async ({ page }) => {
  const moderation = seed();
  moderation.events[1]!.lock = { lockedAt: '2026-11-28T05:00:00.000Z', reason: 'Sự kiện giả' };
  const { calls } = await openAdmin(page, { path: detailPath(EVENT_B), moderation });
  await expect(pageLockButton(page)).toBeDisabled();
  await eventCard(page).getByRole('button', { name: 'Mở khóa Sự kiện' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mở khóa Sự kiện?' });
  await reasonInput(page).fill('Đã xác minh Sự kiện');
  await dialog.getByRole('button', { name: 'Mở khóa', exact: true }).click();
  await expect(page.getByText('Đã mở khóa Sự kiện.')).toBeVisible();
  expect(posts(calls).map((c) => c.path)).toEqual([`/admin/events/${EVENT_B}/unlock`]);
  await expect(eventCard(page)).toContainText('Không bị khóa');
  await expect(organizationCard(page).locator('[data-slot="lock-state"]')).toContainText(ORG_B_LOCK_REASON);
  await expect(pageLockButton(page)).toBeEnabled();
  expect(gets(calls, closeReportsKey(EVENT_B))).toHaveLength(0);
  expect(gets(calls, organizationLockKey(ORG_B, 'unlock'))).toHaveLength(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.13: mục Báo cáo theo "Mực & Chanh". Tab Báo cáo: bộ lọc `radio-filter` đứng trên, ngoài thẻ bảng (như mock và
// code); thẻ bảng, `empty-state` trong thẻ bo `rounded.xl`; badge tone như code; "Xem chi tiết" `text-link`. Chi tiết:
// "Quay lại" `text-link` có mũi tên; thẻ "Xử lý báo cáo", hai `key-value-card` "Sự kiện", "BTC", thẻ "Báo cáo (n)",
// "Nhật ký khóa" bo 24; link "Trang công khai" `text-link`; không tìm thấy là `empty-state` trong thẻ. Hộp xác nhận trên
// scrim, footer xếp dọc; hộp Khóa: `radio-filter`, Textarea 11×14, dòng gợi ý `caption` muted không đổi màu, "Khóa" mờ .4
// tới khi lý do hợp lệ. Đo ở sáng và tối.
// ---------------------------------------------------------------------------------------------------------------

const LOOK_1213 = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brand: 'rgb(198, 241, 53)',
    brandText: 'rgb(74, 102, 0)',
    warning: { fg: 'rgb(145, 90, 0)', bg: 'rgb(240, 232, 219)' },
    danger: { fg: 'rgb(194, 31, 58)', bg: 'rgb(246, 224, 227)' },
    neutral: { fg: 'rgb(92, 94, 82)', bg: 'rgb(234, 234, 226)' },
    /** Nền và chữ của `button-destructive`. */
    destructive: { bg: 'rgb(194, 31, 58)', fg: 'rgb(255, 255, 255)' },
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brand: 'rgb(210, 255, 63)',
    brandText: 'rgb(210, 255, 63)',
    warning: { fg: 'rgb(245, 196, 81)', bg: 'rgb(70, 61, 30)' },
    danger: { fg: 'rgb(255, 107, 129)', bg: 'rgb(72, 41, 40)' },
    neutral: { fg: 'rgb(166, 170, 151)', bg: 'rgb(7, 8, 5)' },
    destructive: { bg: 'rgb(255, 107, 129)', fg: 'rgb(17, 18, 9)' },
  },
} as const;
type Look1213 = (typeof LOOK_1213)[keyof typeof LOOK_1213];
const ON_BRAND_1213 = 'rgb(17, 18, 9)';
const SCRIM_1213 = 'rgba(11, 12, 8, 0.6)';
const hairline1213 = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
/** Hộp của phần tử, làm tròn tới px (WebKit trả lệch dưới pixel, vd. 33.99994). */
const box1213 = async (locator: Locator) => {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
};

/** Thẻ: nền surface, bo 24, hairline `border`. */
async function expectCard1213(card: Locator, look: Look1213) {
  await expect(card).toHaveCSS('background-color', look.surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('box-shadow', hairline1213(look.border));
}
/** `text-link`: `brand-text` `label` 14/20 600, gạch dưới lệch 3px (không chờ hover). */
async function expectTextLink1213(link: Locator, look: Look1213) {
  await expect(link).toHaveCSS('color', look.brandText);
  await expect(link).toHaveCSS('font-size', '14px');
  await expect(link).toHaveCSS('line-height', '20px');
  await expect(link).toHaveCSS('font-weight', '600');
  await expect(link).toHaveCSS('text-decoration-line', 'underline');
  await expect(link).toHaveCSS('text-underline-offset', '3px');
}
async function expectBadge1213(badge: Locator, tone: { fg: string; bg: string }) {
  await expect(badge).toHaveCSS('color', tone.fg);
  await expect(badge).toHaveCSS('background-color', tone.bg);
}
/** `ConfirmDialog` trên scrim: surface bo 28; footer xếp dọc, nút xác nhận rộng hết ở trên, nút hủy secondary ở dưới. */
async function expectConfirmDialog1213(page: Page, dialog: Locator, confirm: Locator, look: Look1213) {
  await expect(dialog).toBeVisible();
  await expect(page.locator('[data-slot="dialog-overlay"]')).toHaveCSS('background-color', SCRIM_1213);
  await expect(dialog).toHaveCSS('background-color', look.surface);
  await expect(dialog).toHaveCSS('border-top-left-radius', '28px');
  const footer = dialog.locator('[data-slot="dialog-footer"]');
  await expect(footer).toHaveCSS('flex-direction', 'column');
  const cancel = dialog.getByRole('button', { name: 'Hủy', exact: true });
  await expect(cancel).toHaveCSS('background-color', look.surface);
  await expect(cancel).toHaveCSS('border-top-width', '1px');
  await expect(cancel).toHaveCSS('border-top-color', look.border);
  const f = await box1213(footer);
  const c = await box1213(confirm);
  const x = await box1213(cancel);
  expect([c.width, x.width]).toEqual([f.width, f.width]);
  expect(c.y + c.height).toBeLessThanOrEqual(x.y);
}
/** Ô "Lý do" (Textarea 11×14, chữ 16, bo 12, cao ≥ 112 tức `min-h-28`) và dòng gợi ý (`caption` 12/18 500 muted tabular). */
async function expectReasonField1213(dialog: Locator, look: Look1213) {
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
  expect(await hint.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
}

for (const scheme of ['light', 'dark'] as const) {
  const look = LOOK_1213[scheme];

  test.describe(`Story 12.13 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      // Giảm chuyển động: hộp thoại mở không hiệu ứng thu phóng, nút đổi độ mờ không chuyển dần.
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.setViewportSize(DESKTOP);
    });

    test('tab Báo cáo: bộ lọc radio-filter trên thẻ, ngoài thẻ; thẻ bảng surface bo 24 hairline; badge warning "Chờ xử lý", danger "Bị khóa", neutral "Đã xử lý"; "Xem chi tiết" text-link', async ({
      page,
    }) => {
      await openAdmin(page);
      await expect(groupRows(page)).toHaveCount(2);
      const panel = page.locator('[data-slot="event-reports"]');
      const filter = panel.locator('[data-slot="event-report-filter"]');
      const card = panel.locator('[data-slot="table-container"]').locator('..');
      await expectCard1213(card, look);
      await expect(card.locator('[data-slot="event-report-filter"]')).toHaveCount(0);
      const f = await box1213(filter);
      expect(f.y + f.height).toBeLessThanOrEqual((await box1213(card)).y);
      await expect(filter.locator('input.radio-filter')).toHaveCount(2);

      const a = groupRow(page, EVENT_A_NAME);
      await expectBadge1213(a.locator('[data-slot="status-badge"][data-tone="warning"]'), look.warning);
      await expect(a.locator('[data-slot="status-badge"][data-tone="warning"]')).toHaveText('Chờ xử lý');
      await expectBadge1213(groupRow(page, EVENT_B_NAME).locator('[data-slot="status-badge"][data-tone="danger"]'), look.danger);
      await expectTextLink1213(a.getByRole('link', { name: `Xem chi tiết ${EVENT_A_NAME}` }), look);

      await page.getByRole('radio', { name: 'Tất cả' }).check();
      await expect(groupRows(page)).toHaveCount(3);
      const resolved = groupRow(page, EVENT_C_NAME).locator('[data-slot="status-badge"][data-tone="neutral"]');
      await expect(resolved).toHaveText('Đã xử lý');
      await expectBadge1213(resolved, look.neutral);
    });

    test('rỗng ở "Chờ xử lý" và "Tất cả": empty-state trong thẻ bo 24, ô sunken 84, icon Flag, câu như code, không nút', async ({
      page,
    }) => {
      await openAdmin(page, { moderation: { events: [], organizations: [], reports: [], log: [] } });
      const state = page.locator('[data-slot="empty-state"]');
      const descriptions = {
        'Chờ xử lý': 'Báo cáo mới của Người mua sẽ hiện ở đây. Chọn “Tất cả” để xem cả nhóm đã xử lý.',
        'Tất cả': 'Báo cáo của Người mua sẽ hiện ở đây.',
      };
      for (const [filter, description] of Object.entries(descriptions)) {
        await page.getByRole('radio', { name: filter }).check();
        await expect(state).toContainText(description);
        await expect(state).toContainText('Chưa có báo cáo nào.');
        await expectCard1213(state, look);
        const tile = state.locator('[data-slot="empty-state-tile"]');
        const size = await box1213(tile);
        expect([size.width, size.height]).toEqual([84, 84]);
        await expect(tile).toHaveCSS('background-color', look.sunken);
        await expect(tile.locator('svg')).toHaveClass(/lucide-flag/);
        await expect(state.locator('a, button')).toHaveCount(0);
      }
    });

    test('chi tiết: "Quay lại" text-link có mũi tên; thẻ "Xử lý báo cáo" bo 24 (badge, dòng đếm body-sm muted tabular, "Đánh dấu đã xử lý" secondary, "Khóa" destructive); thẻ "Báo cáo (n)", "Nhật ký khóa" bo 24', async ({
      page,
    }) => {
      await openAdmin(page, { path: detailPath(EVENT_A) });
      await expect(reportRows(page)).toHaveCount(3);
      const back = page.getByRole('link', { name: 'Quay lại' });
      await expectTextLink1213(back, look);
      await expect(back.locator('svg')).toHaveClass(/lucide-arrow-left/);

      const actions = page.locator('[data-slot="event-report-actions"]');
      await expectCard1213(actions, look);
      await expect(actions).toHaveCSS('padding-top', '20px');
      await expectBadge1213(actions.locator('[data-slot="status-badge"]'), look.warning);
      const count = actions.locator('[data-slot="event-report-open-count"]');
      await expect(count).toHaveCSS('font-size', '14px');
      await expect(count).toHaveCSS('line-height', '22px');
      await expect(count).toHaveCSS('color', look.muted);
      expect(await count.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
      const close = actions.getByRole('button', { name: 'Đánh dấu đã xử lý' });
      await expect(close).toHaveCSS('background-color', look.surface);
      await expect(close).toHaveCSS('border-top-width', '1px');
      await expect(close).toHaveCSS('border-top-color', look.border);
      await expect(pageLockButton(page)).toHaveCSS('background-color', look.destructive.bg);
      await expect(pageLockButton(page)).toHaveCSS('color', look.destructive.fg);

      for (const slot of ['admin-event-reports', 'moderation-log']) {
        await expectCard1213(page.locator(`[data-slot="${slot}"]`), look);
      }
    });

    test('chi tiết: thẻ "Sự kiện", "BTC" là key-value-card (surface hairline bo 24, padding 20, tiêu đề 18; dt 14 muted cách dd 16 đúng 4, các cặp cách 10); "Trang công khai" text-link mở tab mới', async ({
      page,
    }) => {
      await openAdmin(page, { path: detailPath(EVENT_A) });
      await expect(reportRows(page)).toHaveCount(3);
      for (const card of [eventCard(page), organizationCard(page)]) {
        await expectCard1213(card, look);
        await expect(card).toHaveCSS('padding-top', '20px');
        await expect(card).toHaveCSS('padding-left', '20px');
        const title = card.getByRole('heading', { level: 2 });
        await expect(title).toHaveCSS('font-size', '18px');
        await expect(title).toHaveCSS('line-height', '24px');
        await expect(title).toHaveCSS('font-weight', '700');
      }
      const pairs = eventCard(page).locator('dl > div');
      await expect(pairs).toHaveCount(4);
      for (const pair of await pairs.all()) {
        const dt = pair.locator('dt');
        const dd = pair.locator('dd');
        await expect(dt).toHaveCSS('font-size', '14px');
        await expect(dt).toHaveCSS('color', look.muted);
        await expect(dd).toHaveCSS('font-size', '16px');
        await expect(dd).toHaveCSS('line-height', '26px');
        const t = await box1213(dt);
        expect(Math.round((await box1213(dd)).y - (t.y + t.height))).toBe(4);
      }
      for (let n = 1; n < 4; n += 1) {
        const before = await box1213(pairs.nth(n - 1));
        expect(Math.round((await box1213(pairs.nth(n))).y - (before.y + before.height))).toBe(10);
      }

      const link = eventCard(page).getByRole('link', { name: /^\/e\// });
      await expectTextLink1213(link, look);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link.locator('.sr-only')).toHaveText('(mở tab mới)');
      await expect(link).toHaveCSS('word-break', 'break-all');
    });

    test('BTC bị khóa: "Bị khóa" danger, "Khóa lúc …" body-sm tabular; "Mở khóa BTC" button-secondary', async ({ page }) => {
      await openAdmin(page, { path: detailPath(EVENT_B) });
      await expect(page.getByRole('heading', { level: 1, name: EVENT_B_NAME })).toBeVisible();
      const lockState = organizationCard(page).locator('[data-slot="lock-state"]');
      await expectBadge1213(lockState.locator('[data-slot="status-badge"][data-tone="danger"]'), look.danger);
      const lockedAt = lockState.getByText(/^Khóa lúc /);
      await expect(lockedAt).toHaveText('Khóa lúc 12:00 27/11/2026');
      await expect(lockedAt).toHaveCSS('font-size', '14px');
      await expect(lockedAt).toHaveCSS('line-height', '22px');
      expect(await lockedAt.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
      const unlock = organizationCard(page).getByRole('button', { name: 'Mở khóa BTC' });
      await expect(unlock).toHaveCSS('background-color', look.surface);
      await expect(unlock).toHaveCSS('border-top-width', '1px');
      await expect(unlock).toHaveCSS('border-top-color', look.border);
    });

    test('không tìm thấy: empty-state trong thẻ bo 24, icon CalendarX, "Về danh sách báo cáo" button-primary sm', async ({ page }) => {
      await openAdmin(page, { path: detailPath(UNKNOWN_EVENT) });
      const state = page.locator('[data-slot="empty-state"]');
      await expect(state).toContainText('Không tìm thấy Sự kiện này.');
      await expectCard1213(state, look);
      await expect(state.locator('[data-slot="empty-state-tile"] svg')).toHaveClass(/lucide-calendar-x/);
      const back = state.getByRole('link', { name: 'Về danh sách báo cáo' });
      await expect(back).toHaveCSS('background-color', look.brand);
      await expect(back).toHaveCSS('color', ON_BRAND_1213);
      expect((await box1213(back)).height).toBe(40);
    });

    test('hộp "Đánh dấu đã xử lý" và "Mở khóa": trên scrim, footer xếp dọc; xác nhận button-primary rộng hết ("Mở khóa" mờ .4 tới khi lý do hợp lệ), "Hủy" button-secondary', async ({
      page,
    }) => {
      await openAdmin(page, { path: detailPath(EVENT_A) });
      await page.getByRole('button', { name: 'Đánh dấu đã xử lý' }).click();
      const close = page.getByRole('dialog', { name: 'Đánh dấu đã xử lý?' });
      const confirmClose = close.getByRole('button', { name: 'Đánh dấu đã xử lý' });
      await expectConfirmDialog1213(page, close, confirmClose, look);
      await expect(confirmClose).toHaveCSS('background-color', look.brand);
      await expect(confirmClose).toHaveCSS('color', ON_BRAND_1213);
      await close.getByRole('button', { name: 'Hủy' }).click();
      await expect(close).toBeHidden();

      await page.goto(detailPath(EVENT_B));
      await organizationCard(page).getByRole('button', { name: 'Mở khóa BTC' }).click();
      const unlock = page.getByRole('dialog', { name: 'Mở khóa BTC?' });
      const confirmUnlock = unlock.getByRole('button', { name: 'Mở khóa', exact: true });
      await expectConfirmDialog1213(page, unlock, confirmUnlock, look);
      await expect(confirmUnlock).toHaveCSS('background-color', look.brand);
      await expect(confirmUnlock).toHaveCSS('color', ON_BRAND_1213);
      await expect(confirmUnlock).toHaveCSS('opacity', '0.4');
      await expectReasonField1213(unlock, look);
      await reasonInput(page).fill('Đã xác minh BTC');
      await expect(confirmUnlock).toHaveCSS('opacity', '1');
    });

    test('hộp "Khóa Sự kiện hoặc BTC?": lock-target radio-filter, đối tượng đang bị khóa tắt kèm "Đang bị khóa"; Textarea 11×14; gợi ý caption muted tabular không đổi màu khi thiếu hay vượt; "Khóa" destructive mờ .4 tới khi lý do hợp lệ', async ({
      page,
    }) => {
      const moderation = seed();
      moderation.events[0]!.lock = { lockedAt: '2026-11-29T05:00:00.000Z', reason: 'Lừa đảo rõ ràng' };
      await openAdmin(page, { path: detailPath(EVENT_A), moderation });
      // Sự kiện đang bị khóa: "Mở khóa Sự kiện" button-secondary trong thẻ "Sự kiện".
      const unlockEvent = eventCard(page).getByRole('button', { name: 'Mở khóa Sự kiện' });
      await expect(unlockEvent).toHaveCSS('background-color', look.surface);
      await expect(unlockEvent).toHaveCSS('border-top-width', '1px');
      await expect(unlockEvent).toHaveCSS('border-top-color', look.border);
      await pageLockButton(page).click();
      const dialog = lockDialog(page);
      await expectConfirmDialog1213(page, dialog, confirmLock(page), look);

      const eventOption = dialog.getByRole('radio', { name: /^Sự kiện/ });
      const organizationOption = dialog.getByRole('radio', { name: /^BTC/ });
      // Focus đầu như code: ô lock-target mặc định (đang chọn, không tắt); Sự kiện đang bị khóa nên là BTC.
      await expect(organizationOption).toBeFocused();
      for (const option of [eventOption, organizationOption]) {
        await expect(option).toHaveClass(/radio-filter/);
        const size = await box1213(option);
        expect([size.width, size.height]).toEqual([20, 20]);
      }
      await expect(eventOption).toBeDisabled();
      await expect(eventOption).toHaveCSS('border-top-color', look.border);
      await expect(eventOption).toHaveCSS('background-color', look.sunken);
      const locked = dialog.getByText('Đang bị khóa', { exact: true });
      await expect(locked).toHaveCSS('font-size', '14px');
      await expect(locked).toHaveCSS('color', look.muted);
      await expect(organizationOption).toBeChecked();
      await expect(organizationOption).toHaveCSS('border-top-width', '2px');
      await expect(organizationOption).toHaveCSS('border-top-color', look.text);
      for (const label of await dialog.locator('[data-slot="lock-target"] label').all()) {
        expect((await box1213(label)).height).toBeGreaterThanOrEqual(44);
      }

      await expectReasonField1213(dialog, look);
      await expect(confirmLock(page)).toHaveCSS('background-color', look.destructive.bg);
      await expect(confirmLock(page)).toHaveCSS('color', look.destructive.fg);
      await expect(confirmLock(page)).toHaveCSS('opacity', '0.4');
      const hint = dialog.locator('[data-slot="moderation-reason-hint"]');
      for (const reason of ['abc', 'a'.repeat(501)]) {
        await reasonInput(page).fill(reason);
        await expect(dialog.getByRole('alert')).toBeVisible();
        await expect(hint).toHaveCSS('color', look.muted);
        await expect(confirmLock(page)).toHaveCSS('opacity', '0.4');
      }
      await reasonInput(page).fill('BTC mạo danh câu lạc bộ khác');
      await expect(dialog.getByRole('alert')).toHaveCount(0);
      await expect(hint).toHaveCSS('color', look.muted);
      await expect(confirmLock(page)).toHaveCSS('opacity', '1');
    });
  });
}
