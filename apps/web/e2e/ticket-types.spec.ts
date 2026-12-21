import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler, type Reply } from './identity-mock';
import { EVENT_LOCKED_MESSAGE, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Hạng vé (Story 2.8): trình sửa dùng chung ở wizard bước 2 và tab "Hạng vé". Thêm/Sửa qua `Dialog` chứa form, Xóa qua
 * `Dialog` xác nhận, ô "Giới hạn Vé/Đơn" cạnh danh sách. API giả có trạng thái như api thật (sàn giá 2.000đ, trần 200
 * suất miễn phí mỗi Sự kiện, số suất không dưới đã bán + đang giữ chỗ). Story 7.1-b: Sự kiện đã hủy → tab chỉ đọc; mọi
 * lệnh ghi của API giả trả 409 `EVENT_CANCELLED` khi Sự kiện đã hủy (kể cả trang mở từ trước khi hủy). Story 7.4-b: Sự
 * kiện hoặc BTC bị khóa → tab và wizard bước 2 chỉ đọc kèm lý do; lưu giới hạn trên trang cũ → 409 `EVENT_LOCKED`.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0700-7abc-8def-0123456789ab';
const base = `/btc/${ORG_ID}/su-kien/${EVENT_ID}`;
const ticketTypeId = (n: number) => `019a3b2c-08${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;
const TICKET_TYPE_IDS = Array.from({ length: 6 }, (_, n) => ticketTypeId(n));
const ticketTypesPath = `/orgs/${ORG_ID}/events/${EVENT_ID}/ticket-types`;

type TicketType = {
  id: string;
  eventId: string;
  name: string;
  description: string | null;
  price: number;
  capacity: number;
  saleStartsAt: string | null;
  saleEndsAt: string | null;
  sold: number;
  held: number;
  createdAt: string;
  updatedAt: string;
};

type EventStatus = 'draft' | 'published' | 'cancelled';

/** Khóa của Sự kiện/BTC (Story 7.4-b) trên `EventDetail`. */
type Lock = { lock: { lockedAt: string } | null; organizationLocked: boolean };

const event = (maxTicketsPerOrder = 10, status: EventStatus = 'draft', lock: Lock = { lock: null, organizationLocked: false }) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: 'giai-chay-ha-noi-2026-a2b3',
  name: 'Giải chạy Hà Nội 2026',
  status,
  startsAt: '2026-11-16T07:00:00+07:00',
  endsAt: '2026-11-16T17:00:00+07:00',
  effectiveEndAt: '2026-11-16T23:59:59+07:00',
  endedManuallyAt: null,
  venue: null,
  description: null,
  refundPolicy: null,
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
  ...lock,
});

const ticketType = (n: number, overrides: Partial<TicketType> = {}): TicketType => ({
  id: ticketTypeId(n),
  eventId: EVENT_ID,
  name: 'Đơn nam',
  description: null,
  price: 300_000,
  capacity: 32,
  saleStartsAt: null,
  saleEndsAt: null,
  sold: 0,
  held: 0,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
  ...overrides,
});

type Body = Pick<TicketType, 'name' | 'description' | 'price' | 'capacity' | 'saleStartsAt' | 'saleEndsAt'>;

const freeCapExceeded = (list: { price: number; capacity: number }[]) =>
  list.filter((t) => t.price === 0).reduce((sum, t) => sum + t.capacity, 0) > 200;

/** Câu của api cho lệnh ghi khi Sự kiện đã hủy (Story 7.1): banner của trình sửa giữ đúng câu này. */
const EVENT_CANCELLED_MESSAGE = 'Sự kiện đã hủy, không sửa được nữa.';
const eventCancelled = (): Reply => ({
  status: 409,
  body: { error: { code: 'EVENT_CANCELLED', message: EVENT_CANCELLED_MESSAGE, details: null } },
});
const eventLocked = (): Reply => ({
  status: 409,
  body: { error: { code: 'EVENT_LOCKED', message: EVENT_LOCKED_MESSAGE, details: null } },
});

/**
 * API giả có trạng thái: Sự kiện (mặc định nháp) + Hạng vé của nó; `overrides` thay handler theo `"METHOD path"`.
 * `state.status` đổi được giữa chừng (vd. Sự kiện bị hủy ở phiên khác).
 */
async function openApi(
  page: Page,
  seeded: TicketType[] = [],
  overrides: Record<string, Handler> = {},
  initialStatus: EventStatus = 'draft',
): Promise<{ calls: Call[]; ticketTypes: TicketType[]; state: { status: EventStatus } & Lock }> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const ticketTypes = [...seeded];
  const state: { status: EventStatus } & Lock = { status: initialStatus, lock: null, organizationLocked: false };
  let limit = 10;
  let next = seeded.length;
  const perTicketType = Object.fromEntries(
    TICKET_TYPE_IDS.flatMap((id): [string, Handler][] => [
      [
        `PATCH ${ticketTypesPath}/${id}`,
        (request) => {
          if (state.status === 'cancelled') return eventCancelled();
          const index = ticketTypes.findIndex((t) => t.id === id);
          if (index < 0) return apiError(404, 'TICKET_TYPE_NOT_FOUND');
          const current = ticketTypes[index]!;
          const body = request.postDataJSON() as Body;
          const minimum = current.sold + current.held;
          if (body.capacity < minimum) return apiError(409, 'CAPACITY_BELOW_COMMITTED', { minimum });
          const after = ticketTypes.map((t) => (t.id === id ? body : t));
          if (freeCapExceeded(after)) return apiError(409, 'FREE_EVENT_CAPACITY_EXCEEDED', { limit: 200 });
          ticketTypes[index] = { ...current, ...body };
          return { status: 200, body: ticketTypes[index] };
        },
      ],
      [
        `DELETE ${ticketTypesPath}/${id}`,
        () => {
          if (state.status === 'cancelled') return eventCancelled();
          const index = ticketTypes.findIndex((t) => t.id === id);
          if (index < 0) return apiError(404, 'TICKET_TYPE_NOT_FOUND');
          if (ticketTypes[index]!.sold + ticketTypes[index]!.held > 0) return apiError(409, 'TICKET_TYPE_IN_USE');
          ticketTypes.splice(index, 1);
          return { status: 204 };
        },
      ],
    ]),
  );
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events/${EVENT_ID}`]: () => ({ status: 200, body: event(limit, state.status, state) }),
    [`PATCH /orgs/${ORG_ID}/events/${EVENT_ID}`]: () => ({ status: 200, body: event(limit, state.status) }),
    [`PATCH /orgs/${ORG_ID}/events/${EVENT_ID}/order-limit`]: (request) => {
      if (state.status === 'cancelled') return eventCancelled();
      if (state.lock) return eventLocked();
      const value = (request.postDataJSON() as { maxTicketsPerOrder: number }).maxTicketsPerOrder;
      if (!Number.isInteger(value) || value < 1 || value > 50) {
        return apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'maxTicketsPerOrder', code: 'too_small' }] });
      }
      limit = value;
      return { status: 200, body: event(limit, state.status) };
    },
    [`GET ${ticketTypesPath}`]: () => ({ status: 200, body: ticketTypes }),
    [`POST ${ticketTypesPath}`]: (request): Reply => {
      if (state.status === 'cancelled') return eventCancelled();
      const body = request.postDataJSON() as Body;
      if (body.price > 0 && body.price < 2_000) {
        return apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'price', code: 'custom' }] });
      }
      if (freeCapExceeded([...ticketTypes, body])) return apiError(409, 'FREE_EVENT_CAPACITY_EXCEEDED', { limit: 200 });
      const created = ticketType(next++, body);
      ticketTypes.push(created);
      return { status: 201, body: created };
    },
    ...perTicketType,
    ...overrides,
  };
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, ticketTypes, state };
}

const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET');
const dialog = (page: Page) => page.getByRole('dialog');
const inDialog = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true });
const rows = (page: Page) => page.locator('[data-slot="ticket-type-row"]');
const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function fillTicketType(page: Page, values: { name?: string; price?: string; capacity?: string }) {
  if (values.name !== undefined) await inDialog(page, 'Tên Hạng vé').fill(values.name);
  if (values.price !== undefined) await inDialog(page, 'Giá (đồng)').fill(values.price);
  if (values.capacity !== undefined) await inDialog(page, 'Số suất').fill(values.capacity);
}

test('wizard bước 2: thêm "Đơn nam" 300.000đ 32 suất → hàng mới hiện ngay; tab "Hạng vé" thấy đúng hàng đó', async ({
  page,
}) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  await expect(page.getByText('Chưa có Hạng vé nào.')).toBeVisible();
  await expect(page.getByLabel('Số Vé tối đa mỗi Đơn')).toHaveValue('10');

  await page.getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Thêm Hạng vé' })).toBeVisible();
  await fillTicketType(page, { name: 'Đơn nam', price: '300.000', capacity: '32' });
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Đơn nam');
  await expect(rows(page).first().locator('[data-slot="ticket-type-price"]')).toHaveText('300.000đ');
  await expect(rows(page).first().locator('[data-slot="ticket-type-capacity"]')).toHaveText('32 suất');
  // Vẫn ở bước 2 của wizard: submit trong `Dialog` không gửi form wizard.
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  expect(writes(calls)).toEqual([
    {
      method: 'POST',
      path: ticketTypesPath,
      body: { name: 'Đơn nam', description: null, price: 300_000, capacity: 32, saleStartsAt: null, saleEndsAt: null },
    },
  ]);

  await page.goto(`${base}?tab=hang-ve`);
  await expect(page.getByRole('tab', { name: 'Hạng vé' })).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('300.000đ');
  await expect(rows(page).first()).toContainText('32 suất');
});

test('giờ bán theo giờ Việt Nam; giờ đóng ≤ giờ mở → lỗi tại ô, không gọi api', async ({ page }) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await fillTicketType(page, { name: 'Sớm', price: '200000', capacity: '10' });
  await inDialog(page, 'Mở bán').fill('2026-11-01T08:00');
  await inDialog(page, 'Đóng bán').fill('2026-11-01T08:00');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Giờ đóng bán phải sau giờ mở bán.')).toBeVisible();
  await expect(inDialog(page, 'Đóng bán')).toHaveAttribute('aria-invalid', 'true');
  expect(writes(calls)).toEqual([]);

  await inDialog(page, 'Đóng bán').fill('2026-11-15T22:00');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  expect(writes(calls)[0]?.body).toMatchObject({
    saleStartsAt: '2026-11-01T08:00:00+07:00',
    saleEndsAt: '2026-11-15T22:00:00+07:00',
  });
  await expect(rows(page).first()).toContainText('Bán từ Chủ nhật, 01/11/2026 · 08:00 đến Chủ nhật, 15/11/2026 · 22:00');
});

test('giá 1.500 → lỗi tại ô giá, không gọi api; giá 0 lưu được và hiện "Miễn phí"', async ({ page }) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await fillTicketType(page, { name: 'Vé lẻ', price: '1500', capacity: '10' });
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Hạng vé có phí tối thiểu 2.000đ (hoặc 0đ nếu miễn phí).')).toBeVisible();
  await expect(inDialog(page, 'Giá (đồng)')).toHaveAttribute('aria-invalid', 'true');
  expect(writes(calls)).toEqual([]);

  await fillTicketType(page, { price: '0' });
  await expect(inDialog(page, 'Giá (đồng)')).not.toHaveAttribute('aria-invalid', 'true');
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(rows(page).first().locator('[data-slot="ticket-type-price"]')).toHaveText('Miễn phí');
});

test('409 trần suất miễn phí khi thêm → lỗi tại ô số suất, Dialog giữ dữ liệu', async ({ page }) => {
  await openApi(page, [ticketType(0, { name: 'Miễn phí', price: 0, capacity: 120 })]);
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await fillTicketType(page, { name: 'Miễn phí 2', price: '0', capacity: '90' });
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(
    dialog(page).getByText('Tối đa 200 suất miễn phí mỗi Sự kiện — giảm số suất hoặc đặt giá có phí.'),
  ).toBeVisible();
  await expect(inDialog(page, 'Số suất')).toHaveAttribute('aria-invalid', 'true');
  await expect(inDialog(page, 'Tên Hạng vé')).toHaveValue('Miễn phí 2');
  await expect(rows(page)).toHaveCount(1);
});

test('409 PAID_TICKET_TYPE_NOT_ALLOWED khi thêm → banner câu của server, Dialog giữ dữ liệu, ô số suất không lỗi', async ({
  page,
}) => {
  await openApi(page, [ticketType(0, { name: 'Miễn phí', price: 0, capacity: 50 })], {
    [`POST ${ticketTypesPath}`]: () =>
      apiError(409, 'PAID_TICKET_TYPE_NOT_ALLOWED', { unmet: ['PAYOUT_ACCOUNT_LINKED'] }),
  });
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await fillTicketType(page, { name: 'Đơn nam', price: '300000', capacity: '32' });
  await dialog(page).getByRole('button', { name: 'Thêm', exact: true }).click();
  await expect(dialog(page).getByText('Chưa lưu được Hạng vé')).toBeVisible();
  await expect(dialog(page).getByText('Lỗi giả lập')).toBeVisible();
  await expect(inDialog(page, 'Số suất')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(inDialog(page, 'Tên Hạng vé')).toHaveValue('Đơn nam');
  await expect(inDialog(page, 'Giá (đồng)')).toHaveValue('300000');
  await expect(inDialog(page, 'Số suất')).toHaveValue('32');
  await expect(rows(page)).toHaveCount(1);
});

test('sửa: Dialog điền sẵn mô tả và giờ bán (giờ Việt Nam); số suất dưới đã bán + đang giữ chỗ → "Tối thiểu 8 — …" tại ô số suất; 8 thì lưu, giữ nguyên các trường khác', async ({
  page,
}) => {
  const { calls } = await openApi(page, [
    ticketType(0, {
      sold: 5,
      held: 3,
      description: 'Áo size M',
      saleStartsAt: '2026-11-01T08:00:00+07:00',
      saleEndsAt: '2026-11-15T22:00:00+07:00',
    }),
  ]);
  await page.goto(`${base}?tab=hang-ve`);
  await expect(rows(page).first()).toContainText('Đã bán 5 · Đang giữ chỗ 3');
  await page.getByRole('button', { name: 'Sửa Đơn nam' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Sửa Hạng vé' })).toBeVisible();
  await expect(inDialog(page, 'Giá (đồng)')).toHaveValue('300000');
  await expect(inDialog(page, 'Mô tả Hạng vé (không bắt buộc)')).toHaveValue('Áo size M');
  await expect(inDialog(page, 'Mở bán')).toHaveValue('2026-11-01T08:00');
  await expect(inDialog(page, 'Đóng bán')).toHaveValue('2026-11-15T22:00');
  await fillTicketType(page, { capacity: '7' });
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(dialog(page).getByText('Tối thiểu 8 — đã bán và đang giữ chỗ.')).toBeVisible();
  await expect(inDialog(page, 'Số suất')).toHaveAttribute('aria-invalid', 'true');

  await fillTicketType(page, { capacity: '8' });
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page).first().locator('[data-slot="ticket-type-capacity"]')).toHaveText('8 suất');
  expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual([
    `PATCH ${ticketTypesPath}/${ticketTypeId(0)}`,
    `PATCH ${ticketTypesPath}/${ticketTypeId(0)}`,
  ]);
  expect(writes(calls)[1]?.body).toEqual({
    name: 'Đơn nam',
    description: 'Áo size M',
    price: 300_000,
    capacity: 8,
    saleStartsAt: '2026-11-01T08:00:00+07:00',
    saleEndsAt: '2026-11-15T22:00:00+07:00',
  });
});

test('sửa Hạng vé đã bị xóa ở nơi khác (404) → toast "Hạng vé này không còn nữa.", Dialog đóng, hàng biến mất', async ({
  page,
}) => {
  const { ticketTypes } = await openApi(page, [ticketType(0)]);
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Sửa Đơn nam' }).click();
  await expect(dialog(page)).toBeVisible();
  ticketTypes.splice(0);
  await fillTicketType(page, { capacity: '40' });
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByText('Hạng vé này không còn nữa.')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText('Chưa có Hạng vé nào.')).toBeVisible();
});

test('xóa Hạng vé đã bị xóa ở nơi khác (404) → toast "Hạng vé này không còn nữa.", Dialog đóng, hàng biến mất', async ({
  page,
}) => {
  const { ticketTypes } = await openApi(page, [ticketType(0)]);
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Xóa Đơn nam' }).click();
  await expect(dialog(page)).toBeVisible();
  ticketTypes.splice(0);
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(page.getByText('Hạng vé này không còn nữa.')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});

test('xóa qua Dialog xác nhận nêu hậu quả; Hạng vé đã có người mua → báo không xóa được', async ({ page }) => {
  const { calls } = await openApi(page, [
    ticketType(0),
    ticketType(1, { name: 'Đôi nam nữ', price: 500_000, capacity: 10, sold: 1 }),
  ]);
  await page.goto(`${base}?tab=hang-ve`);
  await expect(rows(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Xóa Đơn nam' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Xóa Hạng vé Đơn nam?' })).toBeVisible();
  await expect(dialog(page)).toContainText('không khôi phục được');
  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(writes(calls)).toEqual([]);

  await page.getByRole('button', { name: 'Xóa Đơn nam' }).click();
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText('Đã xóa Đơn nam.')).toBeVisible();
  // Nút "Xóa" của hàng đã mất: focus sang "Thêm Hạng vé", không rơi về body.
  await expect(page.getByRole('button', { name: 'Thêm Hạng vé' })).toBeFocused();

  await page.getByRole('button', { name: 'Xóa Đôi nam nữ' }).click();
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(
    dialog(page).getByText('Hạng vé đã có Đơn, không xóa được. Muốn ngừng bán thì đặt giờ kết thúc bán của Hạng vé.'),
  ).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual([
    `DELETE ${ticketTypesPath}/${ticketTypeId(0)}`,
    `DELETE ${ticketTypesPath}/${ticketTypeId(1)}`,
  ]);
});

test('409 LAST_TICKET_TYPE khi xóa → banner câu của server, "Xóa" tắt, hàng còn nguyên', async ({ page }) => {
  const { calls } = await openApi(page, [ticketType(0)], {
    [`DELETE ${ticketTypesPath}/${ticketTypeId(0)}`]: () => apiError(409, 'LAST_TICKET_TYPE'),
  });
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Xóa Đơn nam' }).click();
  await dialog(page).getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(dialog(page).getByText('Chưa xóa được')).toBeVisible();
  await expect(dialog(page).getByText('Lỗi giả lập')).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Xóa', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual([`DELETE ${ticketTypesPath}/${ticketTypeId(0)}`]);
});

test('giới hạn Vé/Đơn: 0 → lỗi tại ô, không gọi api; 4 → PATCH order-limit; Enter trong wizard không gửi form wizard', async ({
  page,
}) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}/thiet-lap?buoc=2`);
  const limit = page.getByLabel('Số Vé tối đa mỗi Đơn');
  await expect(limit).toHaveValue('10');
  await limit.fill('0');
  await page.locator('[data-slot="order-limit"]').getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByText('Nhập số nguyên từ 1 đến 50.')).toBeVisible();
  await expect(limit).toHaveAttribute('aria-invalid', 'true');
  expect(writes(calls)).toEqual([]);

  // Số lẻ không bị đọc thành 45.
  await limit.fill('4,5');
  await expect(limit).not.toHaveAttribute('aria-invalid', 'true');
  await page.locator('[data-slot="order-limit"]').getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByText('Nhập số nguyên từ 1 đến 50.')).toBeVisible();
  await expect(limit).toHaveAttribute('aria-invalid', 'true');
  expect(writes(calls)).toEqual([]);

  await limit.fill('4');
  await limit.press('Enter');
  await expect(page.getByText('Đã lưu giới hạn Vé/Đơn.')).toBeVisible();
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  expect(writes(calls)).toEqual([
    { method: 'PATCH', path: `/orgs/${ORG_ID}/events/${EVENT_ID}/order-limit`, body: { maxTicketsPerOrder: 4 } },
  ]);
});

test('wizard bước 2: gõ giới hạn 4 rồi bấm "Tiếp" (không bấm "Lưu") → vẫn gửi PATCH order-limit', async ({ page }) => {
  const { calls } = await openApi(page);
  await page.goto(`${base}/thiet-lap?buoc=2`);
  const limit = page.getByLabel('Số Vé tối đa mỗi Đơn');
  await expect(limit).toHaveValue('10');
  await limit.fill('4');
  await page.getByRole('button', { name: 'Tiếp' }).click();
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  await expect
    .poll(() => writes(calls).filter((c) => c.path.endsWith('/order-limit')))
    .toEqual([
      { method: 'PATCH', path: `/orgs/${ORG_ID}/events/${EVENT_ID}/order-limit`, body: { maxTicketsPerOrder: 4 } },
    ]);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 7.1-b: Sự kiện đã hủy → tab "Hạng vé" chỉ đọc
// ---------------------------------------------------------------------------------------------------------------

const READ_ONLY_BANNER = 'Sự kiện đã hủy, không sửa được Hạng vé.';
const limitSection = (page: Page) => page.locator('[data-slot="order-limit"]');

async function expectReadOnly(page: Page) {
  await expect(page.getByText(READ_ONLY_BANNER)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thêm Hạng vé' })).toHaveCount(0);
  await expect(rows(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByLabel('Số Vé tối đa mỗi Đơn')).toBeDisabled();
  const save = limitSection(page).getByRole('button', { name: 'Lưu' });
  await expect(save).toBeDisabled();
  // Lý do tắt hiện dưới nút và nối bằng aria-describedby.
  const reason = limitSection(page).locator('[data-slot="order-limit-read-only"]');
  await expect(reason).toHaveText('Sự kiện đã hủy');
  await expect(save).toHaveAttribute('aria-describedby', (await reason.getAttribute('id'))!);
}

test('Sự kiện đã hủy: banner, không "Thêm Hạng vé"/"Sửa"/"Xóa", ô giới hạn và "Lưu" tắt kèm lý do; không gọi lệnh ghi nào', async ({
  page,
}) => {
  const { calls } = await openApi(page, [ticketType(0, { sold: 3 }), ticketType(1, { name: 'Đôi' })], {}, 'cancelled');
  await page.goto(`${base}?tab=hang-ve`);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('Đã bán 3');
  await expectReadOnly(page);
  await expect(page.getByLabel('Số Vé tối đa mỗi Đơn')).toHaveValue('10');
  expect(writes(calls)).toEqual([]);
});

test('Sự kiện đã hủy, chưa có Hạng vé: không mời thêm Hạng vé', async ({ page }) => {
  await openApi(page, [], {}, 'cancelled');
  await page.goto(`${base}?tab=hang-ve`);
  await expect(page.getByText('Chưa có Hạng vé nào.')).toBeVisible();
  await expect(page.getByText('Thêm Hạng vé với giá và số suất để bán vé.')).toHaveCount(0);
  await expectReadOnly(page);
});

test('Lưu giới hạn trên trang cũ (Sự kiện vừa bị hủy) → 409 EVENT_CANCELLED: banner câu api, Sự kiện tải lại, tab thành chỉ đọc', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [ticketType(0)], {}, 'published');
  await page.goto(`${base}?tab=hang-ve`);
  await expect(page.getByRole('button', { name: 'Thêm Hạng vé' })).toBeVisible();
  const eventGets = () => calls.filter((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/events/${EVENT_ID}`);
  const before = eventGets().length;

  state.status = 'cancelled';
  await page.getByLabel('Số Vé tối đa mỗi Đơn').fill('4');
  await limitSection(page).getByRole('button', { name: 'Lưu' }).click();
  await expect(limitSection(page).getByText(EVENT_CANCELLED_MESSAGE)).toBeVisible();
  await expect.poll(() => eventGets().length).toBeGreaterThan(before);
  await expectReadOnly(page);
  // Ô tắt hiện giá trị của server, không giữ số chưa lưu được.
  await expect(page.getByLabel('Số Vé tối đa mỗi Đơn')).toHaveValue('10');
  expect(writes(calls)).toHaveLength(1);
});

test('Sửa Hạng vé trên trang cũ → 409 EVENT_CANCELLED: banner câu api trong Dialog; đóng Dialog thì tab đã chỉ đọc', async ({
  page,
}) => {
  const { state } = await openApi(page, [ticketType(0)], {}, 'published');
  await page.goto(`${base}?tab=hang-ve`);
  await page.getByRole('button', { name: 'Sửa Đơn nam' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Sửa Hạng vé' })).toBeVisible();
  state.status = 'cancelled';
  await inDialog(page, 'Số suất').fill('40');
  await dialog(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(dialog(page).getByText('Chưa lưu được Hạng vé')).toBeVisible();
  await expect(dialog(page).getByText(EVENT_CANCELLED_MESSAGE)).toBeVisible();

  await dialog(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expectReadOnly(page);
});

test('320px: danh sách, ô giới hạn và Dialog không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApi(page, [
    ticketType(0, { name: 'Hạng vé có tên rất dài để kiểm tra xuống dòng ở màn hình hẹp', sold: 2, held: 1 }),
    ticketType(1, { name: 'Đôi', price: 100_000_000, capacity: 100_000, saleStartsAt: '2026-11-01T08:00:00+07:00' }),
  ]);
  await page.goto(`${base}?tab=hang-ve`);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.locator('[data-slot="order-limit"]')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await page.getByRole('button', { name: 'Thêm Hạng vé' }).click();
  await expect(dialog(page)).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 7.4-b: Sự kiện hoặc BTC bị khóa → Hạng vé chỉ đọc
// ---------------------------------------------------------------------------------------------------------------

const EVENT_LOCKED_REASON = 'Sự kiện đang bị Tingee khóa nên không thay đổi được.';
const ORGANIZATION_LOCKED_REASON = 'BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.';
const LOCKED_AT = '2026-11-30T10:00:00+07:00';

async function expectLockedReadOnly(page: Page, reason: string) {
  await expect(page.locator('[data-slot="ticket-types-editor"] > [data-slot="status-banner"]')).toHaveText(reason);
  await expect(page.getByRole('button', { name: 'Thêm Hạng vé' })).toHaveCount(0);
  await expect(rows(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByLabel('Số Vé tối đa mỗi Đơn')).toBeDisabled();
  const save = limitSection(page).getByRole('button', { name: 'Lưu' });
  await expect(save).toBeDisabled();
  const line = limitSection(page).locator('[data-slot="order-limit-read-only"]');
  await expect(line).toHaveText(reason);
  await expect(save).toHaveAttribute('aria-describedby', (await line.getAttribute('id'))!);
}

test('Sự kiện bị khóa: tab "Hạng vé" chỉ đọc kèm lý do (banner, giới hạn tắt nối lý do); không gọi lệnh ghi nào', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [ticketType(0, { sold: 2 })], {}, 'published');
  state.lock = { lockedAt: LOCKED_AT };
  await page.goto(`${base}?tab=hang-ve`);
  await expect(rows(page)).toHaveCount(1);
  await expectLockedReadOnly(page, EVENT_LOCKED_REASON);
  expect(writes(calls)).toEqual([]);
});

test('BTC bị khóa: Sự kiện nháp ở wizard bước 2 cũng chỉ đọc kèm lý do BTC bị khóa', async ({ page }) => {
  const { calls, state } = await openApi(page, [ticketType(0)]);
  state.organizationLocked = true;
  await page.goto(`${base}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  await expectLockedReadOnly(page, ORGANIZATION_LOCKED_REASON);
  await expect(page.getByRole('button', { name: 'Tiếp' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lưu nháp' })).toHaveCount(0);
  expect(writes(calls)).toEqual([]);
});

test('Lưu giới hạn trên trang cũ (Sự kiện vừa bị khóa) → 409 EVENT_LOCKED: banner câu api, Sự kiện tải lại, tab chỉ đọc kèm lý do khóa', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, [ticketType(0)], {}, 'published');
  await page.goto(`${base}?tab=hang-ve`);
  await expect(page.getByRole('button', { name: 'Thêm Hạng vé' })).toBeVisible();
  state.lock = { lockedAt: LOCKED_AT };
  await page.getByLabel('Số Vé tối đa mỗi Đơn').fill('4');
  await limitSection(page).getByRole('button', { name: 'Lưu' }).click();
  await expect(limitSection(page).getByText(EVENT_LOCKED_MESSAGE)).toBeVisible();
  await expectLockedReadOnly(page, EVENT_LOCKED_REASON);
  await expect(page.getByLabel('Số Vé tối đa mỗi Đơn')).toHaveValue('10');
  expect(writes(calls)).toHaveLength(1);
});

test('Sự kiện đã hủy và bị khóa: giữ câu chỉ đọc của Sự kiện đã hủy', async ({ page }) => {
  const { state } = await openApi(page, [ticketType(0)], {}, 'cancelled');
  state.lock = { lockedAt: LOCKED_AT };
  state.organizationLocked = true;
  await page.goto(`${base}?tab=hang-ve`);
  await expectReadOnly(page);
  await expect(page.getByText(EVENT_LOCKED_REASON)).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.11: bước "Hạng vé" của wizard và tab "Hạng vé" (bề mặt dùng chung) theo "Mực & Chanh" (DESIGN.md › Wizard
// tạo, thiết lập Sự kiện, Nút, thang `rounded`). Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

const TIER_LOOK = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    brand: 'rgb(198, 241, 53)',
    onBrand: 'rgb(17, 18, 9)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    brand: 'rgb(210, 255, 63)',
    onBrand: 'rgb(17, 18, 9)',
  },
} as const;
type TierLook = (typeof TIER_LOOK)[keyof typeof TIER_LOOK];

const tierPill = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
const tierHairline = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const tierNumeric = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).fontVariantNumeric);
const tierCard = (page: Page) => page.locator('[data-slot="ticket-types-editor"] > section').first();

/** Thẻ: nền `surface`, bo 24, hairline `border`, đệm 20; tiêu đề `title` 18/24 700. */
async function expectTierCard(card: Locator, title: string, look: TierLook) {
  await expect(card).toHaveCSS('background-color', look.surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('box-shadow', tierHairline(look.border));
  await expect(card).toHaveCSS('padding-top', '20px');
  await expect(card).toHaveCSS('padding-left', '20px');
  const heading = card.getByRole('heading', { name: title, exact: true });
  await expect(heading).toHaveCSS('font-size', '18px');
  await expect(heading).toHaveCSS('line-height', '24px');
  await expect(heading).toHaveCSS('font-weight', '700');
}

/** Chữ phụ `body-sm` 14/22 400 màu `muted`. */
async function expectTierHint(text: Locator, look: TierLook) {
  await expect(text).toHaveCSS('font-size', '14px');
  await expect(text).toHaveCSS('line-height', '22px');
  await expect(text).toHaveCSS('font-weight', '400');
  await expect(text).toHaveCSS('color', look.muted);
}

/** `button-secondary` sm: nền `surface`, viền 1px `border`, cao 40, `button-sm` 14px, pill. */
async function expectSecondarySm(button: Locator, look: TierLook) {
  await expect(button).toHaveCSS('background-color', look.surface);
  await expect(button).toHaveCSS('border-top-width', '1px');
  await expect(button).toHaveCSS('border-top-color', look.border);
  await expect(button).toHaveCSS('color', look.text);
  await expect(button).toHaveCSS('font-size', '14px');
  await expect(button).toHaveCSS('height', '40px');
  expect(await tierPill(button)).toBe(true);
}

/**
 * `button-primary`: chanh, chữ mực, pill. Cao đọc từ `height` tính toán, không từ hộp vẽ: hộp của nút trong `Dialog` đang
 * chạy hiệu ứng mở (thu phóng) nhỏ hơn cỡ thật.
 */
async function expectPrimary(button: Locator, look: TierLook, height: number) {
  await expect(button).toHaveCSS('background-color', look.brand);
  await expect(button).toHaveCSS('color', look.onBrand);
  await expect(button).toHaveCSS('height', `${height}px`);
  expect(await tierPill(button)).toBe(true);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = TIER_LOOK[scheme];

  test.describe(`Story 12.11 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('bước "Hạng vé" (1280): thẻ Hạng vé và giới hạn nền surface bo 24 hairline đệm 20, tiêu đề title; hàng: tên body 600, "giá · số suất" body tabular, "Bán … đến …" body-sm muted tabular; Hạng vé chưa tới giờ bán không có badge "Chưa mở bán"; "Sửa", "Xóa" button-secondary sm; "Thêm Hạng vé" button-primary sm; hộp "Thêm"/"Lưu" button-primary', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openApi(page, [
        ticketType(0),
        ticketType(1, {
          name: 'Đơn nữ',
          price: 250_000,
          capacity: 1_200,
          saleStartsAt: '2099-11-01T08:00:00+07:00',
          saleEndsAt: '2099-11-15T22:00:00+07:00',
        }),
      ]);
      await page.goto(`${base}/thiet-lap?buoc=2`);
      await expect(rows(page)).toHaveCount(2);

      await expectTierCard(tierCard(page), 'Hạng vé', look);
      await expectTierCard(limitSection(page), 'Giới hạn Vé/Đơn', look);
      await expectTierHint(limitSection(page).getByText('Từ 1 đến 50 Vé, mặc định 10.'), look);

      const later = rows(page).nth(1);
      const name = later.getByText('Đơn nữ', { exact: true });
      await expect(name).toHaveCSS('font-size', '16px');
      await expect(name).toHaveCSS('line-height', '26px');
      await expect(name).toHaveCSS('font-weight', '600');
      await expect(name).toHaveCSS('color', look.text);
      const priceLine = later.locator('[data-slot="ticket-type-price"]').locator('..');
      await expect(priceLine).toHaveText('250.000đ · 1.200 suất');
      await expect(priceLine).toHaveCSS('font-size', '16px');
      await expect(priceLine).toHaveCSS('font-weight', '400');
      expect(await tierNumeric(priceLine)).toContain('tabular-nums');
      const saleWindow = later.getByText(/^Bán từ /);
      await expect(saleWindow).toHaveText('Bán từ Chủ nhật, 01/11/2099 · 08:00 đến Chủ nhật, 15/11/2099 · 22:00');
      await expectTierHint(saleWindow, look);
      expect(await tierNumeric(saleWindow)).toContain('tabular-nums');
      // Chưa tới giờ mở bán: chỉ dòng giờ bán nói điều đó, không badge.
      await expect(later).not.toContainText('Chưa mở bán');
      await expect(tierCard(page).locator('[data-slot="status-badge"]')).toHaveCount(0);

      for (const label of ['Sửa Đơn nam', 'Xóa Đơn nam', 'Sửa Đơn nữ', 'Xóa Đơn nữ']) {
        await expectSecondarySm(page.getByRole('button', { name: label }), look);
      }
      const add = page.getByRole('button', { name: 'Thêm Hạng vé' });
      await expectPrimary(add, look, 40);
      await expect(add).toHaveCSS('font-size', '14px');

      await add.click();
      await expectPrimary(dialog(page).getByRole('button', { name: 'Thêm', exact: true }), look, 48);
      await expectTierHint(dialog(page).getByText(/^0 nếu miễn phí/), look);
      await expectTierHint(dialog(page).getByText(/^Để trống giờ mở/), look);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);

      await page.getByRole('button', { name: 'Sửa Đơn nam' }).click();
      await expectPrimary(dialog(page).getByRole('button', { name: 'Lưu', exact: true }), look, 48);
    });

    test('tab "Hạng vé" (bề mặt dùng chung; 390, 1280): đang tải thì khối tải bo 24 nền sunken; thẻ Hạng vé và giới hạn bo 24, đệm 20; không cuộn ngang', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await openApi(page, [], {
        [`GET ${ticketTypesPath}`]: async () => {
          await held;
          return { status: 200, body: [ticketType(0)] };
        },
      });
      await page.goto(`${base}?tab=hang-ve`);
      const skeleton = tierCard(page).locator('[role="status"][aria-busy="true"] > div[aria-hidden="true"]');
      await expect(skeleton).toBeVisible();
      await expect(skeleton).toHaveCSS('border-top-left-radius', '24px');
      await expect(skeleton).toHaveCSS('background-color', look.sunken);
      release();
      await expect(rows(page)).toHaveCount(1);

      await expectTierCard(tierCard(page), 'Hạng vé', look);
      await expectTierCard(limitSection(page), 'Giới hạn Vé/Đơn', look);
      await expectSecondarySm(page.getByRole('button', { name: 'Sửa Đơn nam' }), look);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

      await page.setViewportSize({ width: 1280, height: 900 });
      await expectTierCard(tierCard(page), 'Hạng vé', look);
      await expectTierCard(limitSection(page), 'Giới hạn Vé/Đơn', look);
    });
  });
}
