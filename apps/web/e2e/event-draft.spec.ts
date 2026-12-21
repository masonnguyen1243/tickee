import type { Locator, Page } from '@playwright/test';

import { computed, PAINT_PROPS, systemColor } from './contrast';
import { expect, test } from './fixtures';
import { apiError, me, memberMe, mockIdentityApi, type Call, type Handler, type Reply } from './identity-mock';
import { eventMembership, memberships, mockOrganizerApi, organization, ORG_ID } from './organizer-mock';

/*
 * Sự kiện nháp (Story 2.7): wizard tạo/thiết lập (bước 1 "Thông tin"; bước 2 Hạng vé — xem `ticket-types.spec.ts`;
 * bước 3 Form mua và bước 4 — xem `purchase-form.spec.ts`), danh sách `event-card` ở
 * `/btc/{id}`, khung tab của Sự kiện. API giả có trạng thái như api thật: POST tạo nháp, PATCH sửa, GET đọc. Máy chạy
 * test đặt múi giờ khác +07 (New York): giờ nhập vẫn hiểu theo giờ Việt Nam.
 */

test.use({ timezoneId: 'America/New_York' });

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const base = `/btc/${ORG_ID}`;
const eventId = (n: number) => `019a3b2c-07${String(n).padStart(2, '0')}-7abc-8def-0123456789ab`;
const EVENT_IDS = Array.from({ length: 6 }, (_, n) => eventId(n));

type EventBody = {
  name: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  description: string | null;
  refundPolicy: string | null;
};
type EventDetail = EventBody & {
  id: string;
  organizationId: string;
  slug: string;
  status: 'draft';
  effectiveEndAt: string;
  endedManuallyAt: null;
  imageKey: null;
  imageUrl: null;
  payoutAccountId: null;
  payoutAccount: null;
  maxTicketsPerOrder: number;
  createdAt: string;
  updatedAt: string;
};

const detail = (n: number, body: EventBody): EventDetail => ({
  id: eventId(n),
  organizationId: ORG_ID,
  slug: `su-kien-${n}a2b`,
  status: 'draft',
  ...body,
  // Không kiểm ở web: api tính.
  effectiveEndAt: body.endsAt,
  endedManuallyAt: null,
  imageKey: null,
  imageUrl: null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
});

const summary = ({ id, slug, name, status, startsAt, endsAt, effectiveEndAt, imageUrl, payoutAccountId }: EventDetail) => ({
  id,
  slug,
  name,
  status,
  startsAt,
  endsAt,
  effectiveEndAt,
  imageUrl,
  payoutAccountId,
});

const trim = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

/**
 * API Sự kiện giả có trạng thái; `events` theo thứ tự tạo. `intercept(key)` trả reply thì dùng reply đó thay handler
 * (vd. 500 lần đầu), `undefined` thì handler chạy như thường.
 */
async function openApi(
  page: Page,
  events: EventDetail[] = [],
  intercept: (key: string) => Reply | undefined = () => undefined,
): Promise<Call[]> {
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const bodyOf = (raw: unknown): EventBody | null => {
    const b = raw as Record<string, unknown>;
    if (typeof b.name !== 'string' || typeof b.startsAt !== 'string' || typeof b.endsAt !== 'string') return null;
    if (Date.parse(b.endsAt) <= Date.parse(b.startsAt)) return null;
    return {
      name: b.name.trim(),
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      venue: trim(b.venue),
      description: trim(b.description),
      refundPolicy: trim(b.refundPolicy),
    };
  };
  const invalid = () => apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'endsAt', code: 'custom' }] });
  const perEvent = Object.fromEntries(
    EVENT_IDS.flatMap((id) => [
      [
        `GET /orgs/${ORG_ID}/events/${id}`,
        () => {
          const found = events.find((e) => e.id === id);
          // Sự kiện lạ: guard của api trả `403 NOT_A_MEMBER` cho mọi route có `:eventId`, kể cả với Owner (Story 10.1).
          return found ? { status: 200, body: found } : apiError(403, 'NOT_A_MEMBER');
        },
      ],
      [
        `PATCH /orgs/${ORG_ID}/events/${id}`,
        (request: { postDataJSON(): unknown }) => {
          const index = events.findIndex((e) => e.id === id);
          if (index < 0) return apiError(403, 'NOT_A_MEMBER');
          const body = bodyOf(request.postDataJSON());
          if (!body) return invalid();
          events[index] = { ...events[index]!, ...body };
          return { status: 200, body: events[index] };
        },
      ],
    ]),
  );
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization(),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: [...events].reverse().map(summary) }),
    [`POST /orgs/${ORG_ID}/events`]: (request) => {
      const body = bodyOf(request.postDataJSON());
      if (!body) return invalid();
      const created = detail(events.length, body);
      events.push(created);
      return { status: 201, body: created };
    },
    ...perEvent,
  };
  const intercepted = Object.fromEntries(
    Object.entries(handlers).map(([key, handler]): [string, Handler] => [
      key,
      (request) => intercept(key) ?? handler(request),
    ]),
  );
  return mockOrganizerApi(page, intercepted);
}

/** `intercept` trả 500 cho `key` đúng `times` lần đầu. */
function failFirst(key: string, times = 1) {
  let left = times;
  return (k: string): Reply | undefined => {
    if (k !== key || left === 0) return undefined;
    left--;
    return apiError(500, 'INTERNAL_ERROR');
  };
}

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const nameInput = (page: Page) => field(page, 'Tên Sự kiện');
const startsInput = (page: Page) => field(page, 'Bắt đầu');
const endsInput = (page: Page) => field(page, 'Kết thúc');
const venueInput = (page: Page) => field(page, 'Địa điểm (không bắt buộc)');
const descriptionInput = (page: Page) => field(page, 'Mô tả (không bắt buộc)');
const refundInput = (page: Page) => field(page, 'Chính sách hoàn vé');
const saveDraft = (page: Page) => page.getByRole('button', { name: 'Lưu nháp' });
const next = (page: Page) => page.getByRole('button', { name: 'Tiếp' });
const writes = (calls: Call[]) => calls.filter((c) => c.method === 'POST' || c.method === 'PATCH');

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const seeded = (): EventDetail =>
  detail(0, {
    name: 'Giải chạy Hà Nội 2026',
    startsAt: '2026-11-16T07:00:00+07:00',
    endsAt: '2026-11-16T17:00:00+07:00',
    venue: 'Hồ Gươm',
    description: null,
    refundPolicy: null,
  });

test('tạo nháp: giờ gửi theo +07:00 dù máy ở múi giờ khác; URL sang thiet-lap nên lưu lần nữa là PATCH; danh sách hiện thẻ', async ({
  page,
}) => {
  const calls = await openApi(page);
  await page.goto(`${base}/su-kien/tao`);
  await expect(page.getByRole('heading', { name: 'Tạo Sự kiện' })).toBeVisible();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  // Máy đúng là đang ở múi giờ khác +07.
  expect(await page.evaluate(() => new Date('2026-11-16T07:00:00+07:00').getHours())).not.toBe(7);

  await nameInput(page).fill('Giải chạy Hà Nội 2026');
  await startsInput(page).fill('2026-11-16T07:00');
  await endsInput(page).fill('2026-11-16T17:00');
  await saveDraft(page).click();

  await page.waitForURL(`**${base}/su-kien/${eventId(0)}/thiet-lap`);
  await expect(page.getByText('Đã lưu nháp.')).toBeVisible();
  expect(writes(calls)).toEqual([
    {
      method: 'POST',
      path: `/orgs/${ORG_ID}/events`,
      body: {
        name: 'Giải chạy Hà Nội 2026',
        startsAt: '2026-11-16T07:00:00+07:00',
        endsAt: '2026-11-16T17:00:00+07:00',
        venue: null,
        description: null,
        refundPolicy: null,
        // Web luôn gửi `imageKey` (Story 4.8-b): chưa chọn ảnh bìa → `null`. Ô ảnh: xem `event-image.spec.ts`.
        imageKey: null,
      },
    },
  ]);
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội 2026');
  await expect(startsInput(page)).toHaveValue('2026-11-16T07:00');

  await venueInput(page).fill('Hồ Gươm');
  await saveDraft(page).click();
  await expect.poll(() => writes(calls).length).toBe(2);
  expect(writes(calls)[1]).toMatchObject({
    method: 'PATCH',
    path: `/orgs/${ORG_ID}/events/${eventId(0)}`,
    body: { venue: 'Hồ Gươm', startsAt: '2026-11-16T07:00:00+07:00' },
  });
  expect(writes(calls).filter((c) => c.method === 'POST')).toHaveLength(1);

  await page.goto(base);
  const card = page.locator('[data-slot="event-card"]');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Giải chạy Hà Nội 2026');
  // Dòng ngày gọn của thẻ (cùng ngày): giờ vẫn theo +07:00 dù máy ở múi giờ khác.
  await expect(card).toContainText('T2 16/11/2026 07:00 – 17:00');
  await expect(card.locator('[data-slot="status-badge"]')).toHaveText('Nháp');
  await expect(card.locator('[data-slot="status-badge"]')).toHaveAttribute('data-tone', 'neutral');
});

test('lỗi tại trường: thiếu tên/giờ, kết thúc ≤ bắt đầu; không gọi api, sửa xong thì lưu được', async ({ page }) => {
  const calls = await openApi(page);
  await page.goto(`${base}/su-kien/tao`);
  await next(page).click();
  await expect(page.getByText('Nhập tên Sự kiện.')).toBeVisible();
  await expect(page.getByText('Chọn ngày và giờ bắt đầu.')).toBeVisible();
  await expect(page.getByText('Chọn ngày và giờ kết thúc.')).toBeVisible();
  await expect(nameInput(page)).toHaveAttribute('aria-invalid', 'true');

  await nameInput(page).fill('Đêm nhạc');
  await expect(page.getByText('Nhập tên Sự kiện.')).toHaveCount(0);
  await startsInput(page).fill('2026-11-16T20:00');
  await endsInput(page).fill('2026-11-16T19:00');
  await saveDraft(page).click();
  await expect(page.getByText('Giờ kết thúc phải sau giờ bắt đầu.')).toBeVisible();
  await expect(endsInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(startsInput(page)).not.toHaveAttribute('aria-invalid', 'true');
  expect(writes(calls)).toEqual([]);

  await endsInput(page).fill('2026-11-16T22:00');
  await next(page).click();
  await page.waitForURL(`**${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
});

test('"Tiếp" lưu rồi sang bước 2; "Quay lại" giữ nguyên mọi ô; bước 2–4 có "Lưu nháp", không tạo Sự kiện thứ hai', async ({
  page,
}) => {
  const calls = await openApi(page);
  await page.goto(`${base}/su-kien/tao`);
  await nameInput(page).fill('Giải chạy Hà Nội 2026');
  await startsInput(page).fill('2026-11-16T07:00');
  await endsInput(page).fill('2026-11-16T17:00');
  await venueInput(page).fill('Hồ Gươm, Hoàn Kiếm');
  await descriptionInput(page).fill('Chạy 5 km quanh hồ.\nNhận áo tại chỗ.');
  await refundInput(page).fill('Hoàn 100% trước 7 ngày.');
  await next(page).click();

  await page.waitForURL(`**${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  await expect(page.getByText('Chưa có Hạng vé nào.')).toBeVisible();
  await expect(saveDraft(page)).toBeVisible();

  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội 2026');
  await expect(startsInput(page)).toHaveValue('2026-11-16T07:00');
  await expect(endsInput(page)).toHaveValue('2026-11-16T17:00');
  await expect(venueInput(page)).toHaveValue('Hồ Gươm, Hoàn Kiếm');
  await expect(descriptionInput(page)).toHaveValue('Chạy 5 km quanh hồ.\nNhận áo tại chỗ.');
  await expect(refundInput(page)).toHaveValue('Hoàn 100% trước 7 ngày.');

  // Sửa ở bước 1 rồi đi tiếp tới bước 4: mỗi "Tiếp" là PATCH; bước 4 không còn "Tiếp".
  await nameInput(page).fill('Giải chạy Hà Nội mùa đông');
  await next(page).click();
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  await next(page).click();
  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  await next(page).click();
  await expect(page.getByText('Bước 4/4 · Xem trước & mở bán')).toBeVisible();
  await expect(next(page)).toHaveCount(0);
  await saveDraft(page).click();
  await expect(page.getByText('Đã lưu nháp.')).toBeVisible();

  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội mùa đông');

  expect(writes(calls).map((c) => c.method)).toEqual(['POST', 'PATCH', 'PATCH', 'PATCH', 'PATCH']);
  expect(writes(calls)[1]?.body).toMatchObject({ name: 'Giải chạy Hà Nội mùa đông', refundPolicy: 'Hoàn 100% trước 7 ngày.' });
});

test('bấm cả hàng event-card → tab Tổng quan; tab Hạng vé (?tab=); "Tiếp tục thiết lập" mở lại wizard', async ({
  page,
}) => {
  await openApi(page, [seeded()]);
  await page.goto(base);
  const card = page.locator('[data-slot="event-card"]');
  await expect(page.getByText('Chưa có Sự kiện nào.')).toHaveCount(0);
  // Bấm vào ô ảnh (không phải chữ): cả hàng là link.
  const box = (await card.boundingBox())!;
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await page.waitForURL(`**${base}/su-kien/${eventId(0)}`);

  await expect(page.getByRole('heading', { name: 'Giải chạy Hà Nội 2026', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Tổng quan' })).toHaveAttribute('aria-selected', 'true');
  for (const name of ['Đơn', 'Hạng vé', 'Form mua', 'Check-in', 'Cài đặt']) {
    await expect(page.getByRole('tab', { name, exact: true })).toBeAttached();
  }
  const overview = page.locator('[data-slot="event-overview"]');
  await expect(overview).toContainText('Thứ hai, 16/11/2026 · 07:00 – Thứ hai, 16/11/2026 · 17:00');
  await expect(overview).toContainText('Hồ Gươm');
  await expect(overview).toContainText('Chưa có — cần có để mở bán.');
  await expect(overview.locator('[data-slot="status-badge"]')).toHaveText('Nháp');
  // Nháp chưa có trang công khai (`/e/{slug}` trả 404) nên không hiện link.
  await expect(overview.locator('[data-slot="public-event-link"]')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Hạng vé' }).click();
  await page.waitForURL(`**${base}/su-kien/${eventId(0)}?tab=hang-ve`);
  await expect(page.getByText('Chưa có Hạng vé nào.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Hạng vé' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Tổng quan' }).click();
  await expect(overview).toBeVisible();

  await page.getByRole('link', { name: 'Tiếp tục thiết lập' }).click();
  await page.waitForURL(`**${base}/su-kien/${eventId(0)}/thiet-lap`);
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội 2026');
  await expect(venueInput(page)).toHaveValue('Hồ Gươm');
  await expect(refundInput(page)).toHaveValue('');
});

test('Sự kiện không tồn tại hoặc của BTC khác (api trả 403 NOT_A_MEMBER cho Sự kiện, Story 10.1) → "Không tìm thấy Sự kiện này." + về danh sách, không có Dialog "không còn là thành viên"', async ({
  page,
}) => {
  const calls = await openApi(page);
  await page.goto(`${base}/su-kien/${eventId(5)}`);
  await expect(page.getByText('Không tìm thấy Sự kiện này.')).toBeVisible();
  await expect(page.getByText('Sự kiện không tồn tại hoặc không thuộc BTC này.')).toBeVisible();
  expect(calls.some((c) => c.method === 'GET' && c.path === `/orgs/${ORG_ID}/events/${eventId(5)}`)).toBe(true);
  // `NOT_A_MEMBER` của một Sự kiện không phải "bị xóa khỏi BTC": khung dashboard giữ nguyên, không mở Dialog.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-slot="bottom-tab-bar"]')).toBeVisible();
  await page.getByRole('link', { name: 'Về danh sách Sự kiện' }).click();
  await page.waitForURL(`**${base}`);
  await expect(page.getByText('Chưa có Sự kiện nào.')).toBeVisible();
});

test('năm ngoài 2000–2100: lỗi "Năm phải trong khoảng 2000–2100." tại ô, không gọi api', async ({ page }) => {
  const calls = await openApi(page);
  await page.goto(`${base}/su-kien/tao`);
  await nameInput(page).fill('Giải chạy');
  await startsInput(page).fill('2026-11-16T07:00');
  await endsInput(page).fill('2101-11-16T17:00');
  await saveDraft(page).click();
  await expect(page.getByText('Năm phải trong khoảng 2000–2100.')).toBeVisible();
  await expect(endsInput(page)).toHaveAttribute('aria-invalid', 'true');
  expect(writes(calls)).toEqual([]);
});

test('api trả 400 VALIDATION_FAILED cho lần lưu hợp lệ phía web → lỗi tại ô endsAt, quay về bước 1', async ({ page }) => {
  let rejectPatch = false;
  const patchKey = `PATCH /orgs/${ORG_ID}/events/${eventId(0)}`;
  const calls = await openApi(page, [seeded()], (key) =>
    rejectPatch && key === patchKey
      ? apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'endsAt', code: 'custom' }] })
      : undefined,
  );
  await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  rejectPatch = true;
  await next(page).click();

  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(page.getByText('Giờ kết thúc phải sau giờ bắt đầu.')).toBeVisible();
  await expect(endsInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Chưa lưu được Sự kiện')).toHaveCount(0);
  expect(writes(calls).map((c) => c.method)).toEqual(['PATCH']);
});

test('api trả 400 VALIDATION_FAILED với path wizard không biết → báo chung tại ô tên, quay về bước 1', async ({ page }) => {
  let rejectPatch = false;
  const patchKey = `PATCH /orgs/${ORG_ID}/events/${eventId(0)}`;
  await openApi(page, [seeded()], (key) =>
    rejectPatch && key === patchKey
      ? apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'unknown', code: 'custom' }] })
      : undefined,
  );
  await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  rejectPatch = true;
  await next(page).click();

  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(page.getByText('Thông tin chưa hợp lệ. Kiểm tra lại các ô rồi lưu lại.')).toBeVisible();
  await expect(nameInput(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(/Tên Sự kiện tối đa/)).toHaveCount(0);
});

test('lưu lỗi 5xx: banner "Chưa lưu được Sự kiện"; "Thử lại" gửi đúng một POST nữa rồi sang bước 2', async ({ page }) => {
  const calls = await openApi(page, [], failFirst(`POST /orgs/${ORG_ID}/events`));
  await page.goto(`${base}/su-kien/tao`);
  await nameInput(page).fill('Giải chạy');
  await startsInput(page).fill('2026-11-16T07:00');
  await endsInput(page).fill('2026-11-16T17:00');
  await next(page).click();

  await expect(page.getByText('Chưa lưu được Sự kiện')).toBeVisible();
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(nameInput(page)).toHaveValue('Giải chạy');
  expect(writes(calls)).toHaveLength(1);

  await page.getByRole('button', { name: 'Thử lại' }).click();
  await page.waitForURL(`**${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  expect(writes(calls).map((c) => c.method)).toEqual(['POST', 'POST']);
});

test('tải lỗi 5xx: danh sách và Sự kiện báo "Chưa tải được…" (không phải "Không tìm thấy"); "Thử lại" tải được', async ({
  page,
}) => {
  // Query tự thử lại 2 lần với lỗi 5xx: 3 lần 500 thì mới hiện banner.
  const listFails = failFirst(`GET /orgs/${ORG_ID}/events`, 3);
  const eventFails = failFirst(`GET /orgs/${ORG_ID}/events/${eventId(0)}`, 3);
  await openApi(page, [seeded()], (key) => listFails(key) ?? eventFails(key));

  await page.goto(base);
  await expect(page.getByText('Chưa tải được danh sách Sự kiện')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.locator('[data-slot="event-card"]')).toHaveCount(1);
  await expect(page.getByText('Chưa tải được danh sách Sự kiện')).toHaveCount(0);

  await page.goto(`${base}/su-kien/${eventId(0)}`);
  await expect(page.getByText('Chưa tải được Sự kiện', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Không tìm thấy Sự kiện này.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.locator('[data-slot="event-overview"]')).toBeVisible();
});

test('320px không cuộn ngang: wizard, danh sách, khung tab', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const long = detail(0, {
    ...seeded(),
    name: 'Giải chạy bán marathon quốc tế vì cộng đồng phường Võ Thị Sáu quận Ba thành phố Hồ Chí Minh 2026',
  });
  await openApi(page, [long]);
  await page.goto(`${base}/su-kien/tao`);
  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await page.goto(base);
  await expect(page.locator('[data-slot="event-card"]')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

  await page.goto(`${base}/su-kien/${eventId(0)}`);
  await expect(page.locator('[data-slot="event-overview"]')).toBeVisible();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.11: wizard tạo, thiết lập Sự kiện theo "Mực & Chanh" (DESIGN.md › wizard-stepper, page-heading, Nút, input,
// thang `rounded`): stepper, hàng hành động, lỗi tại ô, tiêu đề, thẻ bước "Thông tin" và các nhánh phụ của `/thiet-lap`.
// Giá trị đọc từ trình duyệt, đối chiếu frontmatter `colors` của DESIGN.md. Ô ảnh bìa: xem `event-image.spec.ts`.
// ---------------------------------------------------------------------------------------------------------------

const WIZARD_LOOK = {
  light: {
    surface: 'rgb(255, 255, 255)',
    sunken: 'rgb(234, 234, 226)',
    text: 'rgb(17, 18, 9)',
    muted: 'rgb(92, 94, 82)',
    border: 'rgb(220, 221, 210)',
    inputBorder: 'rgb(137, 140, 125)',
    brand: 'rgb(198, 241, 53)',
    onBrand: 'rgb(17, 18, 9)',
    danger: 'rgb(194, 31, 58)',
    /** Vòng bước hiện tại: sáng nền `ink` số `ink-accent`; tối nền `brand-dark` số `on-brand`. */
    current: 'rgb(17, 18, 9)',
    currentText: 'rgb(198, 241, 53)',
    successBg: 'rgb(222, 234, 226)',
    success: 'rgb(18, 107, 51)',
  },
  dark: {
    surface: 'rgb(21, 23, 15)',
    sunken: 'rgb(7, 8, 5)',
    text: 'rgb(243, 245, 234)',
    muted: 'rgb(166, 170, 151)',
    border: 'rgb(43, 46, 34)',
    inputBorder: 'rgb(106, 110, 96)',
    brand: 'rgb(210, 255, 63)',
    onBrand: 'rgb(17, 18, 9)',
    danger: 'rgb(255, 107, 129)',
    current: 'rgb(210, 255, 63)',
    currentText: 'rgb(17, 18, 9)',
    successBg: 'rgb(36, 65, 42)',
    success: 'rgb(91, 214, 138)',
  },
} as const;
type WizardLook = (typeof WIZARD_LOOK)[keyof typeof WIZARD_LOOK];
const WIZARD_TRANSPARENT = 'rgba(0, 0, 0, 0)';
const WIZARD_WIDE = { width: 1280, height: 900 };
const WIZARD_PHONE = { width: 390, height: 844 };

const rectOf = async (locator: Locator) => (await locator.boundingBox())!;
/** Bo góc đủ làm pill: bán kính ≥ nửa chiều cao. */
const isPillShape = (locator: Locator) =>
  locator.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2);
/** Hairline `shadow-card` (`0 0 0 1px var(--border)`). */
const hairlineOf = (color: string) => new RegExp(`${color.replace(/[()]/g, '\\$&')} 0px 0px 0px 1px`);
const stepperOf = (page: Page) => page.locator('[data-slot="wizard-stepper"]');
const stepItems = (page: Page) => stepperOf(page).locator('ol > li');

/** Thẻ: nền `surface`, bo 24, hairline `border`, đệm 20. */
async function expectWizardCard(card: Locator, look: WizardLook) {
  await expect(card).toHaveCSS('background-color', look.surface);
  await expect(card).toHaveCSS('border-top-left-radius', '24px');
  await expect(card).toHaveCSS('border-bottom-right-radius', '24px');
  await expect(card).toHaveCSS('box-shadow', hairlineOf(look.border));
  await expect(card).toHaveCSS('padding-top', '20px');
  await expect(card).toHaveCSS('padding-left', '20px');
}

/** Chữ phụ `body-sm` 14/22 400 màu `muted`. */
async function expectBodySmMuted(text: Locator, look: WizardLook) {
  await expect(text).toHaveCSS('font-size', '14px');
  await expect(text).toHaveCSS('line-height', '22px');
  await expect(text).toHaveCSS('font-weight', '400');
  await expect(text).toHaveCSS('color', look.muted);
}

for (const scheme of ['light', 'dark'] as const) {
  const look = WIZARD_LOOK[scheme];

  test.describe(`Story 12.11 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('stepper ≥ md (1280, 800): bốn bước; vòng 28 tròn, số label tabular; tên caption-strong; hiện tại nền mực số chanh (tối: chanh số mực), xong success-bg tích 16 success, sắp tới sunken số muted; vạch 1px border rộng 40 từ lg, 24 dưới lg; bước 1 không có bước xong', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      await openApi(page, [seeded()]);
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
      await expect(stepperOf(page)).toHaveAttribute('aria-label', 'Các bước thiết lập Sự kiện');
      const items = stepItems(page);
      await expect(items).toHaveCount(4);
      // Tên bước (số trong vòng tròn là `aria-hidden`): thứ tự như code; bước xong có chữ ẩn " (đã xong)".
      await expect(items.locator(':scope > span:nth-child(2)')).toHaveText([
        'Thông tin (đã xong)',
        'Hạng vé',
        'Form mua',
        'Xem trước & mở bán',
      ]);
      expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')))).toEqual([
        'done',
        'current',
        'upcoming',
        'upcoming',
      ]);
      expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('aria-current')))).toEqual([
        null,
        'step',
        null,
        null,
      ]);
      // Dòng gọn dưới `md` ẩn từ `md`.
      await expect(stepperOf(page).locator('p[aria-current="step"]')).toBeHidden();

      const ring = (index: number) => items.nth(index).locator(':scope > span').nth(0);
      const name = (index: number) => items.nth(index).locator(':scope > span').nth(1);
      const connector = (index: number) => items.nth(index).locator(':scope > span').nth(2);
      for (const index of [0, 1, 2, 3]) {
        const r = ring(index);
        await expect(r).toHaveAttribute('aria-hidden', 'true');
        const rect = await rectOf(r);
        expect(rect.width, `vòng ${index + 1} rộng 28`).toBeCloseTo(28, 0);
        expect(rect.height, `vòng ${index + 1} cao 28`).toBeCloseTo(28, 0);
        expect(await isPillShape(r)).toBe(true);
        await expect(r).toHaveCSS('font-size', '14px');
        await expect(r).toHaveCSS('font-weight', '600');
        expect(await r.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain('tabular-nums');
        // Tên bước `caption-strong` 12/16 600.
        await expect(name(index)).toHaveCSS('font-size', '12px');
        await expect(name(index)).toHaveCSS('line-height', '16px');
        await expect(name(index)).toHaveCSS('font-weight', '600');
        await expect(name(index)).toHaveCSS('color', index === 1 ? look.text : look.muted);
      }

      // Xong: nền `success-bg`, tích 16px `success`, chữ ẩn " (đã xong)".
      await expect(ring(0)).toHaveCSS('background-color', look.successBg);
      await expect(ring(0)).toHaveCSS('color', look.success);
      const check = ring(0).locator('svg');
      await expect(check).toHaveCount(1);
      expect((await rectOf(check)).width).toBeCloseTo(16, 0);
      expect((await rectOf(check)).height).toBeCloseTo(16, 0);
      await expect(name(0).locator('.sr-only')).toHaveText(' (đã xong)');
      // Hiện tại: nền mực số chanh (tối: chanh số mực).
      await expect(ring(1)).toHaveText('2');
      await expect(ring(1)).toHaveCSS('background-color', look.current);
      await expect(ring(1)).toHaveCSS('color', look.currentText);
      // Sắp tới: nền `sunken`, số `muted`.
      for (const index of [2, 3]) {
        await expect(ring(index)).toHaveText(String(index + 1));
        await expect(ring(index)).toHaveCSS('background-color', look.sunken);
        await expect(ring(index)).toHaveCSS('color', look.muted);
      }

      // Vạch nối 1px `border`: rộng 40 từ `lg`, bước cuối không có vạch.
      for (const index of [0, 1, 2]) {
        const line = connector(index);
        await expect(line).toHaveAttribute('aria-hidden', 'true');
        await expect(line).toHaveCSS('background-color', look.border);
        const rect = await rectOf(line);
        expect(rect.height).toBeCloseTo(1, 0);
        expect(rect.width).toBeCloseTo(40, 0);
      }
      await expect(items.nth(3).locator(':scope > span')).toHaveCount(2);

      // `md` – dưới `lg`: vạch rộng 24.
      await page.setViewportSize({ width: 800, height: 900 });
      for (const index of [0, 1, 2]) expect((await rectOf(connector(index))).width).toBeCloseTo(24, 0);

      // Bước 1: không có bước xong.
      await page.getByRole('button', { name: 'Quay lại' }).click();
      await expect(items.nth(0)).toHaveAttribute('data-state', 'current');
      expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')))).toEqual([
        'current',
        'upcoming',
        'upcoming',
        'upcoming',
      ]);
      await expect(stepperOf(page).locator('svg')).toHaveCount(0);
      await expect(ring(0)).toHaveCSS('background-color', look.current);
      await expect(ring(0)).toHaveCSS('color', look.currentText);
    });

    test('dưới md (390): stepper là một dòng "Bước k/4 · Tên bước" label màu text, aria-current, không vòng tròn; h1 của page-heading cỡ h2 (28), từ md cỡ h1 (40)', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_PHONE);
      await openApi(page, [seeded()]);
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
      const line = stepperOf(page).locator('p[aria-current="step"]');
      await expect(line).toBeVisible();
      await expect(line).toHaveText('Bước 2/4 · Hạng vé');
      await expect(line).toHaveCSS('font-size', '14px');
      await expect(line).toHaveCSS('line-height', '20px');
      await expect(line).toHaveCSS('font-weight', '600');
      await expect(line).toHaveCSS('color', look.text);
      await expect(stepperOf(page).locator('ol')).toBeHidden();

      const h1 = page.getByRole('heading', { level: 1, name: 'Giải chạy Hà Nội 2026' });
      await expect(h1).toHaveCSS('font-size', '28px');
      await expect(h1).toHaveCSS('line-height', '34px');
      await expect(h1).toHaveCSS('font-weight', '700');
      await page.setViewportSize(WIZARD_WIDE);
      await expect(h1).toHaveCSS('font-size', '40px');
      await expect(h1).toHaveCSS('line-height', '44px');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test('hàng hành động (1280, 390): "Quay lại" button-ghost bên trái từ bước 2; bên phải "Lưu nháp" button-secondary, "Tiếp" button-primary chanh chữ mực; nút pill cao 48; bước 1 không có "Quay lại"', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      await openApi(page, [seeded()]);
      await page.goto(`${base}/su-kien/tao`);
      await expect(next(page)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Quay lại' })).toHaveCount(0);

      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
      const back = page.getByRole('button', { name: 'Quay lại' });
      const draft = saveDraft(page);
      const forward = next(page);
      await expect(back).toBeVisible();
      await expect(back).toHaveCSS('background-color', WIZARD_TRANSPARENT);
      await expect(back).toHaveCSS('color', look.text);
      await expect(draft).toHaveCSS('background-color', look.surface);
      await expect(draft).toHaveCSS('border-top-width', '1px');
      await expect(draft).toHaveCSS('border-top-color', look.border);
      await expect(draft).toHaveCSS('color', look.text);
      await expect(forward).toHaveAttribute('type', 'submit');
      await expect(forward).toHaveCSS('background-color', look.brand);
      await expect(forward).toHaveCSS('color', look.onBrand);
      for (const button of [back, draft, forward]) {
        expect((await rectOf(button)).height).toBeCloseTo(48, 0);
        expect(await isPillShape(button)).toBe(true);
        await expect(button).toHaveCSS('font-size', '15px');
        await expect(button).toHaveCSS('font-weight', '600');
      }

      // "Quay lại" sát mép trái của form; "Lưu nháp" rồi "Tiếp" dồn về mép phải.
      const form = await rectOf(page.locator('[data-slot="event-wizard"]'));
      const backBox = await rectOf(back);
      const draftBox = await rectOf(draft);
      const forwardBox = await rectOf(forward);
      expect(backBox.x).toBeCloseTo(form.x, 0);
      expect(draftBox.x + draftBox.width).toBeLessThanOrEqual(forwardBox.x);
      expect(forwardBox.x + forwardBox.width).toBeCloseTo(form.x + form.width, 0);
      expect(backBox.x + backBox.width).toBeLessThan(draftBox.x);

      await page.setViewportSize(WIZARD_PHONE);
      for (const button of [back, draft, forward]) {
        await expect(button).toBeVisible();
        expect((await rectOf(button)).height).toBeCloseTo(48, 0);
        expect(await isPillShape(button)).toBe(true);
      }
      expect((await rectOf(back)).x).toBeLessThan((await rectOf(draft)).x);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test('wizard chỉ đọc (BTC bị khóa): "Bước sau" button-secondary (nền surface, viền 1px border, pill, cao 48) thay "Lưu nháp"/"Tiếp"', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      // `organizationLocked` của api (Story 7.4-b): wizard chỉ đọc, chỉ chuyển bước.
      await openApi(page, [Object.assign(seeded(), { organizationLocked: true })]);
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap`);
      const after = page.getByRole('button', { name: 'Bước sau' });
      await expect(after).toBeVisible();
      await expect(saveDraft(page)).toHaveCount(0);
      await expect(next(page)).toHaveCount(0);
      await expect(after).toHaveCSS('background-color', look.surface);
      await expect(after).toHaveCSS('border-top-width', '1px');
      await expect(after).toHaveCSS('border-top-color', look.border);
      await expect(after).toHaveCSS('color', look.text);
      await expect(after).toHaveCSS('height', '48px');
      expect(await isPillShape(after)).toBe(true);
    });

    test('lỗi tại ô (390): giờ kết thúc trước giờ bắt đầu, bấm "Tiếp" → ở lại bước 1; ô có viền danger; dòng caption danger có icon "Giờ kết thúc phải sau giờ bắt đầu."', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_PHONE);
      const calls = await openApi(page);
      await page.goto(`${base}/su-kien/tao`);
      await nameInput(page).fill('Đêm nhạc');
      await startsInput(page).fill('2026-11-16T20:00');
      await endsInput(page).fill('2026-11-16T19:00');
      await next(page).click();

      await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(`${base}/su-kien/tao`);
      await expect(endsInput(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(endsInput(page)).toHaveCSS('border-top-width', '1px');
      await expect(endsInput(page)).toHaveCSS('border-top-color', look.danger);
      await expect(startsInput(page)).toHaveCSS('border-top-color', look.inputBorder);

      // `aria-describedby` có thể gộp nhiều id (vd. chữ hướng dẫn giờ chỉ đọc): lấy id của vùng `role="alert"`.
      const describedBy = (await endsInput(page).getAttribute('aria-describedby'))!.split(/\s+/).filter(Boolean);
      const error = page.locator(describedBy.map((id) => `[id="${id}"][role="alert"]`).join(', '));
      await expect(error).toHaveCount(1);
      await expect(error).toHaveText('Giờ kết thúc phải sau giờ bắt đầu.');
      await expect(error).toHaveCSS('font-size', '12px');
      await expect(error).toHaveCSS('line-height', '18px');
      await expect(error).toHaveCSS('font-weight', '500');
      await expect(error).toHaveCSS('color', look.danger);
      const icon = error.locator('svg');
      await expect(icon).toHaveAttribute('aria-hidden', 'true');
      expect((await rectOf(icon)).width).toBeCloseTo(16, 0);
      await expect(icon).toHaveCSS('color', look.danger);
      await expect(icon).toHaveCSS('stroke', look.danger);
      expect(writes(calls)).toEqual([]);
    });

    test('tiêu đề: bước 1 /tao là h1 "Tạo Sự kiện"; từ bước 2 h1 là tên Sự kiện, phần sau " — " là span mảnh cùng dòng; tên không có " — " thì không có phần mảnh', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      const split = 'Giải chạy Hà Nội — Mùa đông 2026';
      // Thân Sự kiện ghi rõ, không trải `seeded()` (trải cả `id` của Sự kiện 0).
      const info = (name: string): EventBody => ({
        name,
        startsAt: '2026-11-16T07:00:00+07:00',
        endsAt: '2026-11-16T17:00:00+07:00',
        venue: 'Hồ Gươm',
        description: null,
        refundPolicy: null,
      });
      await openApi(page, [detail(0, info(split)), detail(1, info('Giải chạy Hà Nội 2026'))]);

      await page.goto(`${base}/su-kien/tao`);
      const create = page.getByRole('heading', { level: 1 });
      await expect(create).toHaveText('Tạo Sự kiện');
      await expect(create).toHaveCSS('font-size', '40px');
      await expect(create).toHaveCSS('font-weight', '700');
      await expect(create.locator('span')).toHaveCount(0);

      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
      const h1 = page.getByRole('heading', { level: 1, name: split });
      await expect(h1).toBeVisible();
      expect(await h1.evaluate((el) => el.textContent)).toBe(split);
      const light = h1.locator('span');
      await expect(light).toHaveCount(1);
      await expect(light).toHaveText('— Mùa đông 2026');
      await expect(light).toHaveCSS('font-weight', '300');
      await expect(light).toHaveCSS('font-size', '40px');
      await expect(light).toHaveCSS('display', 'inline');
      await expect(h1).toHaveCSS('overflow', 'visible');

      await page.goto(`${base}/su-kien/${eventId(1)}/thiet-lap?buoc=2`);
      const plain = page.getByRole('heading', { level: 1, name: 'Giải chạy Hà Nội 2026' });
      await expect(plain).toBeVisible();
      await expect(plain.locator('span')).toHaveCount(0);
    });

    test('thẻ "Thông tin Sự kiện" (1280, 390): nền surface bo 24 hairline đệm 20; tiêu đề title 18/24 700; chữ phụ body-sm 14/22 muted; ô ảnh chưa có ảnh: khung bo 20 nền sunken', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      await openApi(page, [seeded()]);
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap`);
      const card = page.locator('[data-slot="event-info-form"]');
      await expectWizardCard(card, look);
      const title = card.getByRole('heading', { level: 2, name: 'Thông tin Sự kiện' });
      await expect(title).toHaveCSS('font-size', '18px');
      await expect(title).toHaveCSS('line-height', '24px');
      await expect(title).toHaveCSS('font-weight', '700');
      await expect(title).toHaveCSS('color', look.text);
      for (const hint of [
        'Giờ Việt Nam (GMT+7).',
        'Cần có để mở bán. Lưu nháp thì để trống được.',
        'JPEG, PNG hoặc WebP, tối đa 5 MB. Nên dùng ảnh ngang 16:9.',
      ]) {
        await expectBodySmMuted(card.getByText(hint, { exact: true }), look);
      }
      const frame = card.locator('[data-slot="event-image-preview"]');
      await expect(frame).toHaveCSS('border-top-left-radius', '20px');
      await expect(frame).toHaveCSS('background-color', look.sunken);
      await expectBodySmMuted(card.locator('[data-slot="event-image-empty"]'), look);
      await expect(card.getByRole('button', { name: 'Chọn ảnh' })).toHaveCSS('background-color', look.surface);
      expect((await rectOf(card.getByRole('button', { name: 'Chọn ảnh' }))).height).toBeCloseTo(40, 0);

      await page.setViewportSize(WIZARD_PHONE);
      await expectWizardCard(card, look);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test('nhánh đang tải của /thiet-lap: aria-busy, khối tải bo 24 nền sunken (khối tiêu đề giữ bo 16), chưa có wizard', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await openApi(page, [seeded()]);
      // Giữ phản hồi Sự kiện: route đăng ký sau chạy trước, xong thì nhường cho API giả.
      await page.route(`**/v1/orgs/${ORG_ID}/events/${eventId(0)}`, async (route) => {
        await held;
        await route.fallback();
      });
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap`);
      const busy = page.getByRole('main').locator('[role="status"][aria-busy="true"]');
      await expect(busy).toBeVisible();
      await expect(busy).toContainText('Đang tải');
      const blocks = busy.locator(':scope > div[aria-hidden="true"]');
      await expect(blocks).toHaveCount(2);
      await expect(blocks.nth(0)).toHaveCSS('border-top-left-radius', '16px');
      await expect(blocks.nth(1)).toHaveCSS('border-top-left-radius', '24px');
      await expect(blocks.nth(1)).toHaveCSS('background-color', look.sunken);
      await expect(page.locator('[data-slot="event-wizard"]')).toHaveCount(0);
      release();
      await expect(page.locator('[data-slot="event-wizard"]')).toBeVisible();
      await page.unroute(`**/v1/orgs/${ORG_ID}/events/${eventId(0)}`);
    });

    test('nhánh lỗi tải của /thiet-lap: banner danger "Chưa tải được Sự kiện" + "Thử lại"; thử lại thì mở wizard', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      // Query tự thử lại 2 lần với lỗi 5xx: 3 lần 500 thì mới hiện banner.
      await openApi(page, [seeded()], failFirst(`GET /orgs/${ORG_ID}/events/${eventId(0)}`, 3));
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap`);
      const banner = page.getByRole('main').locator('[data-slot="status-banner"]');
      await expect(banner).toContainText('Chưa tải được Sự kiện', { timeout: 15_000 });
      await expect(banner).toHaveAttribute('data-tone', 'danger');
      await expect(page.getByRole('heading', { level: 1, name: 'Sự kiện' })).toBeVisible();
      await banner.getByRole('button', { name: 'Thử lại' }).click();
      await expect(page.locator('[data-slot="event-wizard"]')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: 'Giải chạy Hà Nội 2026' })).toBeVisible();
    });

    test('nhánh không quyền của /thiet-lap (Thành viên Sự kiện không có quyền Sửa Sự kiện): empty-state "Bạn chưa được cấp quyền cho mục này." nền surface bo 24 hairline, nút button-secondary pill; không có wizard', async ({
      page,
    }) => {
      await page.setViewportSize(WIZARD_WIDE);
      await mockIdentityApi(page, { 'GET /identity/me': () => memberMe() });
      await mockOrganizerApi(page, {
        'GET /me/memberships': () =>
          memberships(
            [],
            [eventMembership(eventId(0), ['orders.view', 'review_queue.handle'], { eventName: 'Giải chạy Hà Nội 2026' })],
          ),
        [`GET /orgs/${ORG_ID}/events/${eventId(0)}`]: () => ({ status: 200, body: seeded() }),
      });
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap`);
      const empty = page.getByRole('main').locator('[data-slot="empty-state"]');
      await expect(empty).toContainText('Bạn chưa được cấp quyền cho mục này.');
      await expect(empty).toHaveCSS('background-color', look.surface);
      await expect(empty).toHaveCSS('border-top-left-radius', '24px');
      await expect(empty).toHaveCSS('box-shadow', hairlineOf(look.border));
      await expect(empty).toHaveCSS('padding-left', '20px');
      await expect(empty.locator('[data-slot="empty-state-tile"]')).toHaveCSS('background-color', look.sunken);
      const back = empty.locator('[data-slot="event-forbidden-back"]');
      await expect(back).toBeVisible();
      await expect(back).toHaveCSS('background-color', look.surface);
      await expect(back).toHaveCSS('border-top-width', '1px');
      await expect(back).toHaveCSS('border-top-color', look.border);
      expect(await isPillShape(back)).toBe(true);
      await expect(page.locator('[data-slot="event-wizard"]')).toHaveCount(0);
    });
  });
}

// Story 12.14-b: `forced-colors` (Chromium): vòng bước hiện tại của `wizard-stepper` (từ `md`) nền `Highlight` số
// `HighlightText`, để bước hiện tại không chỉ khác bằng màu bị ép mất; bước khác theo màu hệ thống; chế độ thường như
// cũ.
for (const scheme of ['light', 'dark'] as const) {
  const look = WIZARD_LOOK[scheme];

  test.describe(`Story 12.14-b (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('forced-colors: bước hiện tại của wizard-stepper (≥ md) nền Highlight số HighlightText; chế độ thường trước và sau như cũ', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'forced-colors chỉ giả lập được trên Chromium');
      await page.setViewportSize(WIZARD_WIDE);
      await openApi(page, [seeded()]);
      await page.goto(`${base}/su-kien/${eventId(0)}/thiet-lap?buoc=2`);
      const items = stepItems(page);
      await expect(items).toHaveCount(4);
      const ring = (index: number) => items.nth(index).locator(':scope > span').nth(0);
      await expect(items.nth(1)).toHaveAttribute('aria-current', 'step');
      await expect(ring(1)).toHaveCSS('background-color', look.current);
      const before = await Promise.all([0, 1, 2].map((index) => computed(ring(index), PAINT_PROPS)));

      await page.emulateMedia({ forcedColors: 'active' });
      const highlight = await systemColor(page, 'Highlight');
      await expect(ring(1)).toHaveCSS('background-color', highlight);
      await expect(ring(1)).toHaveCSS('color', await systemColor(page, 'HighlightText'));
      for (const index of [0, 2]) await expect(ring(index)).not.toHaveCSS('background-color', highlight);

      await page.emulateMedia({ forcedColors: 'none' });
      expect(await Promise.all([0, 1, 2].map((index) => computed(ring(index), PAINT_PROPS)))).toEqual(before);
    });
  });
}
