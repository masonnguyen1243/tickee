import { randomBytes } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';

import { expect, test } from './fixtures';
import { apiError, me, mockIdentityApi, type Call, type Handler, type Reply } from './identity-mock';
import {
  eventImageKey,
  eventImageUploadUrl,
  eventImageUrl,
  mockImageStorage,
  memberships, mockOrganizerApi,
  organization,
  ORG_ID,
  presignReply,
  STORAGE_ORIGIN,
  type ImageStorageOptions,
} from './organizer-mock';

/*
 * Ảnh Sự kiện trên web (Story 4.8-b): ô "Ảnh bìa" ở wizard bước 1 và tab "Cài đặt" upload thẳng lên storage ngay khi chọn
 * (presign theo BTC rồi PUT), key vào Sự kiện khi bấm lưu; thumbnail ở `event-card`. API giả có trạng thái; storage giả
 * bằng `page.route` theo host (`mockImageStorage`). Hero và ảnh OG: xem `public-event.spec.ts`.
 */

const CONSENTED = '2026-10-29T01:02:03.000Z';
const ORG_NAME = 'CLB Cờ Vua Quận 3';
const EVENT_ID = '019a3b2c-0750-7abc-8def-0123456789ab';
const base = `/btc/${ORG_ID}`;
const settingsUrl = `${base}/su-kien/${EVENT_ID}?tab=cai-dat`;
const eventApiPath = `/orgs/${ORG_ID}/events/${EVENT_ID}`;
const presignPath = `/orgs/${ORG_ID}/event-images`;
/** Ảnh đang có của Sự kiện (đã nằm trên storage giả). */
const OLD_KEY = eventImageKey(900, 'jpg');

type Status = 'draft' | 'published' | 'cancelled';
type EventState = {
  name: string;
  status: Status;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  description: string | null;
  refundPolicy: string | null;
  imageKey: string | null;
};

type ApiOptions = {
  event?: Partial<EventState> | null;
  /** Thay phản hồi presign lần thứ `n` (bắt đầu từ 1); `undefined` → presign hợp lệ cho key thứ `n`. */
  presign?: (n: number) => Reply | undefined;
  /** Thời hạn của presign hợp lệ (mặc định 5 phút như api). */
  presignTtlMs?: number;
  /** Chặn phản hồi `PATCH` tới khi promise xong. */
  holdPatch?: Promise<void>;
  storage?: ImageStorageOptions;
};

type Api = { calls: Call[]; state: { event: EventState | null; rejectImage: boolean } };

const detailOf = (e: EventState) => ({
  id: EVENT_ID,
  organizationId: ORG_ID,
  slug: 'giai-chay-ha-noi-2026-c4d5',
  name: e.name,
  status: e.status,
  startsAt: e.startsAt,
  endsAt: e.endsAt,
  effectiveEndAt: '2099-11-16T23:59:59+07:00',
  endedManuallyAt: null,
  venue: e.venue,
  description: e.description,
  refundPolicy: e.refundPolicy,
  imageKey: e.imageKey,
  imageUrl: e.imageKey ? eventImageUrl(e.imageKey) : null,
  payoutAccountId: null,
  payoutAccount: null,
  maxTicketsPerOrder: 10,
  createdAt: '2026-11-03T03:00:00+07:00',
  updatedAt: '2026-11-03T03:00:00+07:00',
});

const summaryOf = (e: EventState) => {
  const { id, slug, name, status, startsAt, endsAt, effectiveEndAt, imageUrl, payoutAccountId } = detailOf(e);
  return { id, slug, name, status, startsAt, endsAt, effectiveEndAt, imageUrl, payoutAccountId };
};

const EXT: Record<string, 'jpg' | 'png' | 'webp'> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function openApi(page: Page, options: ApiOptions = {}): Promise<Api> {
  const state: Api['state'] = {
    event:
      options.event === null || options.event === undefined
        ? null
        : {
            name: 'Giải chạy Hà Nội 2026',
            status: 'published',
            startsAt: '2099-11-16T07:00:00+07:00',
            endsAt: '2099-11-16T17:00:00+07:00',
            venue: 'Hồ Gươm',
            description: null,
            refundPolicy: 'Hoàn 100% trước 7 ngày.',
            imageKey: null,
            ...options.event,
          },
    rejectImage: false,
  };
  let presigns = 0;
  await mockIdentityApi(page, { 'GET /identity/me': () => me(CONSENTED) });
  const write = (raw: unknown, status: Status): EventState => {
    const b = raw as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
    return {
      name: String(b.name),
      status,
      startsAt: String(b.startsAt),
      endsAt: String(b.endsAt),
      venue: text(b.venue),
      description: text(b.description),
      refundPolicy: text(b.refundPolicy),
      imageKey: (b.imageKey as string | null) ?? null,
    };
  };
  const rejected = () => apiError(400, 'VALIDATION_FAILED', { issues: [{ path: 'imageKey', code: 'custom' }] });
  const handlers: Record<string, Handler> = {
    [`GET /orgs/${ORG_ID}`]: () => organization({ role: 'owner' }),
    'GET /me/memberships': () => memberships([{ organizationId: ORG_ID, name: ORG_NAME, role: 'owner' }]),
    [`GET /orgs/${ORG_ID}/events`]: () => ({ status: 200, body: state.event ? [summaryOf(state.event)] : [] }),
    [`POST /orgs/${ORG_ID}/events`]: (request) => {
      if (state.rejectImage) return rejected();
      state.event = write(request.postDataJSON(), 'draft');
      return { status: 201, body: detailOf(state.event) };
    },
    [`GET ${eventApiPath}`]: () =>
      state.event ? { status: 200, body: detailOf(state.event) } : apiError(403, 'NOT_A_MEMBER'),
    [`PATCH ${eventApiPath}`]: async (request) => {
      if (options.holdPatch) await options.holdPatch;
      if (!state.event) return apiError(403, 'NOT_A_MEMBER');
      if (state.rejectImage) return rejected();
      if (state.event.status === 'cancelled') return apiError(409, 'EVENT_CANCELLED');
      state.event = write(request.postDataJSON(), state.event.status);
      return { status: 200, body: detailOf(state.event) };
    },
    [`POST ${presignPath}`]: (request) => {
      presigns += 1;
      const override = options.presign?.(presigns);
      if (override) return override;
      const { contentType } = request.postDataJSON() as { contentType: string };
      return presignReply(eventImageKey(presigns, EXT[contentType] ?? 'png'), options.presignTtlMs);
    },
  };
  const calls = await mockOrganizerApi(page, handlers);
  return { calls, state };
}

/** PNG thật ~200 KB (nhiễu ngẫu nhiên nên không nén được): trình duyệt vẽ được preview. */
const noisyPng = () =>
  sharp(randomBytes(256 * 256 * 3), { raw: { width: 256, height: 256, channels: 3 } })
    .png()
    .toBuffer();
const solidImage = (format: 'webp' | 'png') =>
  sharp({ create: { width: 320, height: 180, channels: 3, background: { r: 40, g: 90, b: 200 } } })
    .toFormat(format)
    .toBuffer();

const picker = (page: Page) => page.getByRole('group', { name: 'Ảnh bìa' });
const fileInput = (page: Page) => page.locator('[data-slot="event-image-input"]');
const preview = (page: Page) => picker(page).locator('[data-slot="event-image-preview-image"]');
const chooseButton = (page: Page) => picker(page).getByRole('button', { name: /^(Chọn ảnh|Đổi ảnh)/ });
const removeButton = (page: Page) => picker(page).getByRole('button', { name: 'Gỡ ảnh' });
const retryButton = (page: Page) => picker(page).getByRole('button', { name: 'Thử lại' });
/** Vùng lỗi tại ô ảnh: luôn có mặt (ẩn khi rỗng), nên tìm theo thuộc tính chứ không theo cây a11y. */
const imageError = (page: Page) => picker(page).locator('[role="alert"]');
const nameInput = (page: Page) => page.getByLabel('Tên Sự kiện', { exact: true });
const presignCalls = (calls: Call[]) => calls.filter((c) => c.method === 'POST' && c.path === presignPath);
const writes = (calls: Call[]) =>
  calls.filter((c) => (c.method === 'POST' && c.path === `/orgs/${ORG_ID}/events`) || c.method === 'PATCH');

const choose = (page: Page, name: string, mimeType: string, buffer: Buffer) =>
  fileInput(page).setInputFiles({ name, mimeType, buffer });

/**
 * Byte PUT lên storage đúng file đã chọn. Playwright với WebKit không đưa body Blob/File vào `postDataBuffer()` (luôn
 * `null`), nên chỉ so được ở Chromium; unit test `event-image-upload.test.ts` kiểm body của PUT chính là `File` đã chọn.
 */
function expectPutBody(browserName: string, body: Buffer | null, file: Buffer) {
  if (browserName === 'webkit') return;
  expect(body?.equals(file)).toBe(true);
}

/** Ảnh đã tải xong và vẽ được (không phải ảnh hỏng). */
const expectLoaded = (image: Locator) =>
  expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);

async function fillRequired(page: Page) {
  await nameInput(page).fill('Giải chạy Hà Nội 2026');
  await page.getByLabel('Bắt đầu', { exact: true }).fill('2099-11-16T07:00');
  await page.getByLabel('Kết thúc', { exact: true }).fill('2099-11-16T17:00');
}

test('wizard (Sự kiện chưa có id): chọn PNG 200 KB → presign theo BTC, PUT đúng content-type và byte, preview hiện; "Lưu nháp" gửi imageKey mới; card có thumbnail', async ({
  page,
  browserName,
}) => {
  const { calls } = await openApi(page, { event: null });
  const puts = await mockImageStorage(page);
  const png = await noisyPng();
  expect(png.length).toBeGreaterThan(190 * 1024);

  await page.goto(`${base}/su-kien/tao`);
  await expect(picker(page)).toContainText('JPEG, PNG hoặc WebP, tối đa 5 MB. Nên dùng ảnh ngang 16:9.');
  await expect(picker(page)).toContainText('Chưa có ảnh bìa');
  await expect(chooseButton(page)).toHaveText('Chọn ảnh');
  await expect(removeButton(page)).toHaveCount(0);
  await fillRequired(page);

  await choose(page, 'anh-bia.png', 'image/png', png);
  await expect(preview(page)).toHaveAttribute('src', /^blob:/);
  await expectLoaded(preview(page));
  await expect(chooseButton(page)).toHaveText('Đổi ảnh');
  await expect(removeButton(page)).toBeVisible();
  expect(presignCalls(calls)).toEqual([
    { method: 'POST', path: presignPath, body: { contentType: 'image/png', contentLength: png.length } },
  ]);
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]!.key).toBe(eventImageKey(1, 'png'));
  expect(puts[0]!.contentType).toBe('image/png');
  expectPutBody(browserName, puts[0]!.body, png);

  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await page.waitForURL(`**${base}/su-kien/${EVENT_ID}/thiet-lap`);
  expect(writes(calls)).toHaveLength(1);
  expect(writes(calls)[0]!.body).toMatchObject({ name: 'Giải chạy Hà Nội 2026', imageKey: eventImageKey(1, 'png') });
  // Trang của Sự kiện đã có: preview là ảnh công khai trên storage.
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(eventImageKey(1, 'png')));
  await expectLoaded(preview(page));

  await page.goto(base);
  const thumbnail = page.locator('[data-slot="event-card"] [data-slot="event-card-image"]');
  await expect(thumbnail).toHaveAttribute('src', eventImageUrl(eventImageKey(1, 'png')));
  await expect(thumbnail).toHaveClass(/object-cover/);
  await expectLoaded(thumbnail);
  const box = (await thumbnail.boundingBox())!;
  // Ảnh bìa 16:9 của thẻ lưới (14/12/2026).
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
  await expect(page.locator('[data-slot="event-card-placeholder"]')).toHaveCount(0);
});

test('file sai (.gif, 6 MB): lỗi tại chỗ, không gọi API; ảnh cũ giữ nguyên và lưu gửi key cũ', async ({ page }) => {
  const { calls } = await openApi(page, { event: { imageKey: OLD_KEY } });
  const puts = await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(settingsUrl);
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));
  await expectLoaded(preview(page));

  await choose(page, 'dong.gif', 'image/gif', Buffer.from('GIF89a'));
  await expect(imageError(page)).toHaveText('Chỉ nhận ảnh JPEG, PNG hoặc WebP.');
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));

  await choose(page, 'lon.png', 'image/png', Buffer.alloc(6 * 1024 * 1024));
  await expect(imageError(page)).toHaveText('Ảnh tối đa 5 MB.');
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));
  await expect(retryButton(page)).toHaveCount(0);
  expect(presignCalls(calls)).toEqual([]);
  expect(puts).toEqual([]);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: OLD_KEY });
});

test('Cài đặt, PUT lỗi 5xx: "Chưa tải được ảnh." + "Thử lại", ô khác giữ nguyên, lưu gửi ảnh cũ; "Thử lại" PUT lại cùng URL rồi lưu gửi key mới', async ({
  page,
  browserName,
}) => {
  const { calls } = await openApi(page, { event: { imageKey: OLD_KEY } });
  let putAttempts = 0;
  const puts = await mockImageStorage(page, {
    objects: [OLD_KEY],
    put: () => (++putAttempts === 1 ? 503 : 200),
  });
  const webp = await solidImage('webp');
  await page.goto(settingsUrl);
  await nameInput(page).fill('Giải chạy Hà Nội 2026 — mùa thu');

  await choose(page, 'anh-moi.webp', 'image/webp', webp);
  await expect(imageError(page)).toHaveText('Chưa tải được ảnh.');
  await expect(retryButton(page)).toBeVisible();
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội 2026 — mùa thu');
  // Ảnh của form vẫn là ảnh cũ (thứ sẽ được lưu).
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)[0]!.body).toMatchObject({ name: 'Giải chạy Hà Nội 2026 — mùa thu', imageKey: OLD_KEY });

  await retryButton(page).click();
  await expect(imageError(page)).toBeEmpty();
  await expect(retryButton(page)).toHaveCount(0);
  await expect(preview(page)).toHaveAttribute('src', /^blob:/);
  // Presign còn hạn: PUT lại đúng URL cũ, không xin presign mới.
  expect(presignCalls(calls)).toHaveLength(1);
  expect(putAttempts).toBe(2);
  expect(puts.map((p) => p.key)).toEqual([eventImageKey(1, 'webp'), eventImageKey(1, 'webp')]);
  expect(puts[1]!.contentType).toBe('image/webp');
  expectPutBody(browserName, puts[1]!.body, webp);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect.poll(() => writes(calls).length).toBe(2);
  expect(writes(calls)[1]!.body).toMatchObject({ imageKey: eventImageKey(1, 'webp') });
});

test('wizard, presign lỗi rồi mất mạng khi PUT: lỗi tại chỗ, các ô giữ nguyên; "Thử lại" presign lại, rồi PUT lại cùng URL', async ({
  page,
}) => {
  const { calls } = await openApi(page, {
    event: null,
    presign: (n) => (n === 1 ? apiError(500, 'INTERNAL_ERROR') : undefined),
  });
  let putAttempts = 0;
  const puts = await mockImageStorage(page, { put: () => (++putAttempts === 1 ? 'abort' : 200) });
  await page.goto(`${base}/su-kien/tao`);
  await fillRequired(page);

  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  await expect(imageError(page)).toHaveText('Chưa tải được ảnh.');
  await expect(picker(page)).toContainText('Chưa có ảnh bìa');
  expect(putAttempts).toBe(0);

  await retryButton(page).click();
  await expect(retryButton(page)).toBeVisible();
  await expect(imageError(page)).toHaveText('Chưa tải được ảnh.');
  expect(presignCalls(calls)).toHaveLength(2);
  expect(putAttempts).toBe(1);
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội 2026');

  await retryButton(page).click();
  await expect(chooseButton(page)).toHaveText('Đổi ảnh');
  await expect(imageError(page)).toBeEmpty();
  expect(presignCalls(calls)).toHaveLength(2);
  expect(puts.map((p) => p.key)).toEqual([eventImageKey(2, 'png')]);

  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await page.waitForURL(`**${base}/su-kien/${EVENT_ID}/thiet-lap`);
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: eventImageKey(2, 'png') });
});

test('presign bị giới hạn (429 EVENT_IMAGE_RATE_LIMITED): "Bạn đã tải quá nhiều ảnh. Thử lại sau …" (giờ, rồi phút) + "Thử lại", không PUT, ảnh cũ và ô khác giữ nguyên; hết chờ thì "Thử lại" tải được', async ({
  page,
}) => {
  const limited = (retryAfterSeconds: number) => apiError(429, 'EVENT_IMAGE_RATE_LIMITED', { retryAfterSeconds });
  const { calls } = await openApi(page, {
    event: { imageKey: OLD_KEY },
    presign: (n) => (n === 1 ? limited(5_400) : n === 2 ? limited(90) : undefined),
  });
  const puts = await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(settingsUrl);
  await nameInput(page).fill('Giải chạy Hà Nội 2026 — mùa thu');

  await choose(page, 'anh-moi.webp', 'image/webp', await solidImage('webp'));
  // 5.400 giây = 90 phút: từ 60 phút trở lên thì đổi ra giờ, làm tròn lên.
  await expect(imageError(page)).toHaveText('Bạn đã tải quá nhiều ảnh. Thử lại sau 2 giờ.');
  await expect(retryButton(page)).toBeVisible();
  await expect(nameInput(page)).toHaveValue('Giải chạy Hà Nội 2026 — mùa thu');
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));
  expect(puts).toEqual([]);

  await retryButton(page).click();
  await expect(imageError(page)).toHaveText('Bạn đã tải quá nhiều ảnh. Thử lại sau 2 phút.');
  await expect(retryButton(page)).toBeVisible();
  expect(puts).toEqual([]);

  await retryButton(page).click();
  await expect(imageError(page)).toBeEmpty();
  await expect(retryButton(page)).toHaveCount(0);
  await expect(preview(page)).toHaveAttribute('src', /^blob:/);
  expect(presignCalls(calls)).toHaveLength(3);
  // Ảnh xem trước (blob) hiện ngay khi chọn file; lệnh PUT lên storage tới sau đó một nhịp.
  await expect.poll(() => puts.map((p) => p.key)).toEqual([eventImageKey(3, 'webp')]);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect.poll(() => writes(calls).length).toBe(1);
  expect(writes(calls)[0]!.body).toMatchObject({
    name: 'Giải chạy Hà Nội 2026 — mùa thu',
    imageKey: eventImageKey(3, 'webp'),
  });
});

test('presign đã (gần) hết hạn: "Thử lại" xin presign mới và PUT URL mới', async ({ page }) => {
  // Hạn 10 giây (< 30 giây dự phòng): coi như hết hạn khi thử lại.
  const { calls } = await openApi(page, { event: {}, presignTtlMs: 10_000 });
  let putAttempts = 0;
  const putUrls: string[] = [];
  const puts = await mockImageStorage(page, {
    put: (request) => {
      putUrls.push(request.url());
      return ++putAttempts === 1 ? 503 : 200;
    },
  });
  await page.goto(settingsUrl);
  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  await expect(retryButton(page)).toBeVisible();

  await retryButton(page).click();
  await expect(chooseButton(page)).toHaveText('Đổi ảnh');
  expect(presignCalls(calls)).toHaveLength(2);
  expect(putUrls).toEqual([eventImageUploadUrl(eventImageKey(1, 'png')), eventImageUploadUrl(eventImageKey(2, 'png'))]);
  expect(puts).toHaveLength(2);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect.poll(() => writes(calls).length).toBe(1);
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: eventImageKey(2, 'png') });
});

test('đang upload: "Lưu nháp" và "Tiếp" bận, bấm hay Enter không lưu; upload xong thì lưu được', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const { calls } = await openApi(page, { event: null });
  await mockImageStorage(page, { put: () => held.then(() => 200) });
  await page.goto(`${base}/su-kien/tao`);
  await fillRequired(page);

  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  const draft = page.getByRole('button', { name: /^Lưu nháp/ });
  const next = page.getByRole('button', { name: /^Tiếp/ });
  await expect(chooseButton(page)).toHaveAttribute('aria-busy', 'true');
  await expect(draft).toHaveAttribute('aria-busy', 'true');
  await expect(next).toHaveAttribute('aria-busy', 'true');
  // Preview hiện ngay bằng file đã chọn, trước khi upload xong.
  await expect(preview(page)).toHaveAttribute('src', /^blob:/);
  await draft.click({ force: true });
  await nameInput(page).press('Enter');
  expect(writes(calls)).toEqual([]);

  release();
  await expect(draft).not.toHaveAttribute('aria-busy', 'true');
  await expect(chooseButton(page)).toHaveText('Đổi ảnh');
  await draft.click();
  await page.waitForURL(`**${base}/su-kien/${EVENT_ID}/thiet-lap`);
  expect(writes(calls)).toHaveLength(1);
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: eventImageKey(1, 'png') });
});

test('Cài đặt, đang upload: "Lưu thay đổi" bận, bấm hay Enter không PATCH; upload xong thì PATCH mang key mới', async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const { calls } = await openApi(page, { event: { imageKey: OLD_KEY } });
  await mockImageStorage(page, { objects: [OLD_KEY], put: () => held.then(() => 200) });
  await page.goto(settingsUrl);

  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  const save = page.getByRole('button', { name: /^Lưu thay đổi/ });
  await expect(save).toHaveAttribute('aria-busy', 'true');
  await save.click({ force: true });
  await nameInput(page).press('Enter');
  expect(writes(calls)).toEqual([]);

  release();
  await expect(save).not.toHaveAttribute('aria-busy', 'true');
  await expect(chooseButton(page)).not.toHaveAttribute('aria-busy', 'true');
  await save.click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)).toHaveLength(1);
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: eventImageKey(1, 'png') });
});

test('"Gỡ ảnh" khi đang upload: bỏ upload dở, preview trống, không báo lỗi; lưu gửi imageKey null', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let putStarted = 0;
  const { calls } = await openApi(page, { event: { imageKey: OLD_KEY } });
  const puts = await mockImageStorage(page, {
    objects: [OLD_KEY],
    put: () => {
      putStarted += 1;
      return held.then(() => 200);
    },
  });
  await page.goto(settingsUrl);
  await expectLoaded(preview(page));

  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  await expect(chooseButton(page)).toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => putStarted).toBe(1);
  await removeButton(page).click();
  release();
  // PUT bị giữ đã trả lời (muộn, sau khi gỡ): kết quả đó không được đổi ô ảnh.
  await expect.poll(() => puts.length).toBe(1);

  await expect(preview(page)).toHaveCount(0);
  await expect(picker(page)).toContainText('Chưa có ảnh bìa');
  await expect(chooseButton(page)).toHaveText('Chọn ảnh');
  await expect(chooseButton(page)).not.toHaveAttribute('aria-busy', 'true');
  await expect(imageError(page)).toBeEmpty();
  await expect(retryButton(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)).toHaveLength(1);
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: null });
});

test('đang lưu: ô ảnh tạm khóa (không chọn, không gỡ); lưu xong mở lại', async ({ page }) => {
  let release = () => {};
  const { calls } = await openApi(page, {
    event: { imageKey: OLD_KEY },
    holdPatch: new Promise<void>((resolve) => (release = resolve)),
  });
  await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(settingsUrl);
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(chooseButton(page)).toBeDisabled();
  await expect(removeButton(page)).toBeDisabled();

  release();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  await expect(chooseButton(page)).toBeEnabled();
  await expect(removeButton(page)).toBeEnabled();
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: OLD_KEY });
});

test('máy offline: "Chưa tải được ảnh." + "Thử lại" (không treo); có mạng lại thì "Thử lại" tải được', async ({
  page,
  context,
}) => {
  const { calls } = await openApi(page, { event: {} });
  const puts = await mockImageStorage(page);
  // `page.route` vẫn trả lời khi context offline: route đăng ký sau (được ưu tiên) cho presign và storage thất bại như
  // trình duyệt mất mạng thật, có mạng lại thì nhường cho API và storage giả.
  let offline = false;
  await page.route(
    (url) => url.origin === STORAGE_ORIGIN || url.pathname.endsWith(presignPath),
    (route) => (offline ? route.abort('internetdisconnected') : route.fallback()),
  );
  await page.goto(settingsUrl);
  // Chờ form tải xong (dữ liệu Sự kiện và mã của trang) trước khi ngắt mạng: ngắt sớm thì ô chọn ảnh không bao giờ hiện
  // và `setInputFiles` chờ tới hết giờ.
  await expect(chooseButton(page)).toBeVisible();
  await expect(fileInput(page)).toBeAttached();
  offline = true;
  await context.setOffline(true);

  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  await expect(imageError(page)).toHaveText('Chưa tải được ảnh.');
  await expect(retryButton(page)).toBeVisible();
  await expect(chooseButton(page)).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('button', { name: 'Lưu thay đổi' })).not.toHaveAttribute('aria-busy', 'true');
  expect(puts).toEqual([]);

  offline = false;
  await context.setOffline(false);
  await retryButton(page).click();
  await expect(chooseButton(page)).toHaveText('Đổi ảnh');
  await expect(imageError(page)).toBeEmpty();
  expect(puts).toHaveLength(1);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: puts[0]!.key });
});

test('wizard của Sự kiện đã có ảnh: "Tiếp" gửi lại key đang có', async ({ page }) => {
  const { calls } = await openApi(page, { event: { status: 'draft', imageKey: OLD_KEY } });
  await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(`${base}/su-kien/${EVENT_ID}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp' }).click();

  await expect(page.getByText('Bước 3/4 · Form mua')).toBeVisible();
  expect(writes(calls)).toHaveLength(1);
  expect(writes(calls)[0]).toMatchObject({ method: 'PATCH', path: eventApiPath, body: { imageKey: OLD_KEY } });
});

test('"Gỡ ảnh": preview về trống, lưu gửi imageKey null; card dashboard về ô không ảnh', async ({ page }) => {
  const { calls, state } = await openApi(page, { event: { imageKey: OLD_KEY } });
  await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(base);
  await expectLoaded(page.locator('[data-slot="event-card-image"]'));

  await page.goto(settingsUrl);
  await expectLoaded(preview(page));
  await removeButton(page).click();
  await expect(preview(page)).toHaveCount(0);
  await expect(picker(page)).toContainText('Chưa có ảnh bìa');
  await expect(chooseButton(page)).toHaveText('Chọn ảnh');
  await expect(removeButton(page)).toHaveCount(0);
  // Gỡ chỉ đổi giá trị trong form: chưa gọi api.
  expect(writes(calls)).toEqual([]);

  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)).toHaveLength(1);
  expect(writes(calls)[0]!.body).toMatchObject({ imageKey: null });
  expect(state.event?.imageKey).toBeNull();

  await page.goto(base);
  await expect(page.locator('[data-slot="event-card-placeholder"]')).toBeVisible();
  await expect(page.locator('[data-slot="event-card-image"]')).toHaveCount(0);
});

test('server từ chối key (400 tại imageKey): lỗi tại ô ảnh, không báo chung ở ô tên; chọn ảnh khác thì lỗi mất', async ({
  page,
}) => {
  const { calls, state } = await openApi(page, { event: {} });
  await mockImageStorage(page);
  await page.goto(settingsUrl);
  await choose(page, 'anh.png', 'image/png', await solidImage('png'));
  await expect(chooseButton(page)).toHaveText('Đổi ảnh');

  state.rejectImage = true;
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(imageError(page)).toHaveText('Ảnh không hợp lệ. Chọn lại ảnh.');
  await expect(nameInput(page)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Thông tin chưa hợp lệ. Kiểm tra lại các ô rồi lưu lại.')).toHaveCount(0);
  await expect(page.getByText('Chưa lưu được thông tin')).toHaveCount(0);
  expect(writes(calls)).toHaveLength(1);

  state.rejectImage = false;
  await choose(page, 'anh-khac.png', 'image/png', await solidImage('png'));
  await expect(imageError(page)).toBeEmpty();
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã lưu thông tin Sự kiện.')).toBeVisible();
  expect(writes(calls)[1]!.body).toMatchObject({ imageKey: eventImageKey(2, 'png') });
});

test('wizard: server từ chối key → về bước 1, lỗi tại ô ảnh', async ({ page }) => {
  const { state } = await openApi(page, { event: { status: 'draft', imageKey: OLD_KEY } });
  await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(`${base}/su-kien/${EVENT_ID}/thiet-lap?buoc=2`);
  await expect(page.getByText('Bước 2/4 · Hạng vé')).toBeVisible();
  state.rejectImage = true;
  await page.getByRole('button', { name: 'Tiếp' }).click();

  await expect(page.getByText('Bước 1/4 · Thông tin')).toBeVisible();
  await expect(imageError(page)).toHaveText('Ảnh không hợp lệ. Chọn lại ảnh.');
  await expect(nameInput(page)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Chưa lưu được Sự kiện')).toHaveCount(0);
});

test('Sự kiện đã hủy: ô ảnh chỉ đọc (preview, không chọn, không gỡ)', async ({ page }) => {
  await openApi(page, { event: { status: 'cancelled', imageKey: OLD_KEY } });
  await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(settingsUrl);
  await expect(page.getByText('Thông tin chỉ để xem, không sửa được nữa.')).toBeVisible();
  await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));
  await expectLoaded(preview(page));
  await expect(picker(page).getByRole('button')).toHaveCount(0);
  await expect(fileInput(page)).toHaveCount(0);
});

test('card dashboard: ảnh tải lỗi → ô không ảnh như trước', async ({ page }) => {
  // Key không có trên storage giả: GET trả 404.
  await openApi(page, { event: { imageKey: eventImageKey(404) } });
  await mockImageStorage(page);
  await page.goto(base);
  await expect(page.locator('[data-slot="event-card-placeholder"]')).toBeVisible();
  await expect(page.locator('[data-slot="event-card-image"]')).toHaveCount(0);
});

test('320px: ô ảnh có ảnh không cuộn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApi(page, { event: { imageKey: OLD_KEY } });
  await mockImageStorage(page, { objects: [OLD_KEY] });
  await page.goto(settingsUrl);
  await expectLoaded(preview(page));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------------------------
// Story 12.11: ô "Ảnh bìa" ở wizard bước 1 theo "Mực & Chanh" (DESIGN.md › Wizard tạo, thiết lập Sự kiện; thang
// `rounded`): ảnh gốc, không `duotone-image`, không `filter`; khung bo `rounded.lg`; "Đổi ảnh" `button-secondary` sm,
// "Gỡ ảnh" `button-ghost` sm; chưa có ảnh thì khung nền `sunken`. Giá trị đọc từ trình duyệt, đối chiếu DESIGN.md.
// ---------------------------------------------------------------------------------------------------------------

for (const [scheme, look] of [
  [
    'light',
    { surface: 'rgb(255, 255, 255)', sunken: 'rgb(234, 234, 226)', text: 'rgb(17, 18, 9)', border: 'rgb(220, 221, 210)' },
  ],
  ['dark', { surface: 'rgb(21, 23, 15)', sunken: 'rgb(7, 8, 5)', text: 'rgb(243, 245, 234)', border: 'rgb(43, 46, 34)' }],
] as const) {
  test(`Story 12.11 (${scheme}): wizard bước 1, ô ảnh bìa đã có ảnh: ảnh gốc không duotone, không filter; khung 16:9 bo 20; "Đổi ảnh" button-secondary sm, "Gỡ ảnh" button-ghost sm; gỡ ảnh thì khung nền sunken`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await openApi(page, { event: { status: 'draft', imageKey: OLD_KEY } });
    await mockImageStorage(page, { objects: [OLD_KEY] });
    await page.goto(`${base}/su-kien/${EVENT_ID}/thiet-lap`);
    await expect(preview(page)).toHaveAttribute('src', eventImageUrl(OLD_KEY));
    await expectLoaded(preview(page));

    const frame = picker(page).locator('[data-slot="event-image-preview"]');
    await expect(frame).not.toHaveClass(/duotone-image/);
    await expect(frame).toHaveCSS('border-top-left-radius', '20px');
    await expect(frame).toHaveCSS('overflow', 'hidden');
    const box = (await frame.boundingBox())!;
    expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
    // Không lớp phủ duotone (`::before`, `::after`) trên khung.
    for (const pseudo of ['::before', '::after']) {
      expect(await frame.evaluate((el, p) => getComputedStyle(el, p).content, pseudo)).toMatch(/^(none|normal)$/);
    }
    await expect(preview(page)).toHaveCSS('filter', 'none');
    await expect(preview(page)).toHaveCSS('mix-blend-mode', 'normal');
    await expect(preview(page)).toHaveCSS('opacity', '1');
    await expect(preview(page)).toHaveCSS('object-fit', 'cover');

    const isPill = (el: HTMLElement) =>
      parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.getBoundingClientRect().height / 2;
    await expect(chooseButton(page)).toHaveText('Đổi ảnh');
    await expect(chooseButton(page)).toHaveCSS('background-color', look.surface);
    await expect(chooseButton(page)).toHaveCSS('border-top-width', '1px');
    await expect(chooseButton(page)).toHaveCSS('border-top-color', look.border);
    await expect(chooseButton(page)).toHaveCSS('height', '40px');
    expect(await chooseButton(page).evaluate(isPill)).toBe(true);
    await expect(removeButton(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(removeButton(page)).toHaveCSS('color', look.text);
    await expect(removeButton(page)).toHaveCSS('height', '40px');
    expect(await removeButton(page).evaluate(isPill)).toBe(true);

    await removeButton(page).click();
    await expect(preview(page)).toHaveCount(0);
    await expect(picker(page)).toContainText('Chưa có ảnh bìa');
    await expect(frame).toHaveCSS('background-color', look.sunken);
    await expect(chooseButton(page)).toHaveText('Chọn ảnh');
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Story 12.12: ảnh bìa `event-card` ở lưới Sự kiện của BTC qua `duotone-image` (DESIGN.md › duotone-image; tạm, chờ N7):
// `<img>` nằm trong khung duotone (nền `duotone-highlight`, hai lớp phủ), `img` xám hóa; badge và nút tắt vẽ trên lớp duotone. Không
// ảnh hoặc ảnh lỗi: `event-card-placeholder` như code, không duotone. Giá trị đọc từ trình duyệt.
// ---------------------------------------------------------------------------------------------------------------

/** `duotone-highlight` #C6F135, dùng chung hai chế độ. */
const DUOTONE_HIGHLIGHT = 'rgb(198, 241, 53)';
const gridCard = (page: Page) => page.locator('[data-slot="event-card"]');
const gridImage = (page: Page) => gridCard(page).locator('[data-slot="event-card-image"]');
const gridPlaceholder = (page: Page) => gridCard(page).locator('[data-slot="event-card-placeholder"]');

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`Story 12.12 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1280, height: 900 });
    });

    test('lưới: thẻ bo 24 cắt góc; ảnh trong khung duotone-image (nền highlight, hai lớp phủ, không bo riêng), img có filter, giữ object-cover 16:9; badge và nút tắt vẽ trên lớp duotone (thứ tự vẽ theo cấu trúc)', async ({
      page,
    }) => {
      await openApi(page, { event: { imageKey: OLD_KEY } });
      await mockImageStorage(page, { objects: [OLD_KEY] });
      await page.goto(base);
      await expectLoaded(gridImage(page));
      await expect(gridPlaceholder(page)).toHaveCount(0);

      await expect(gridCard(page)).toHaveCSS('border-top-left-radius', '24px');
      await expect(gridCard(page)).toHaveCSS('overflow', 'hidden');

      const frame = gridImage(page).locator('xpath=..');
      await expect(frame).toHaveClass(/duotone-image/);
      await expect(frame).toHaveCSS('display', 'block');
      await expect(frame).toHaveCSS('position', 'relative');
      await expect(frame).toHaveCSS('isolation', 'isolate');
      await expect(frame).toHaveCSS('border-top-left-radius', '0px');
      await expect(frame).toHaveCSS('background-color', DUOTONE_HIGHLIGHT);
      for (const pseudo of ['::before', '::after']) {
        expect(await frame.evaluate((el, p) => getComputedStyle(el, p).content, pseudo)).not.toMatch(/^(none|normal)$/);
      }

      const image = gridImage(page);
      expect(await image.evaluate((el) => getComputedStyle(el).filter)).not.toBe('none');
      expect(await image.evaluate((el) => getComputedStyle(el).filter)).toContain('grayscale');
      await expect(image).toHaveCSS('mix-blend-mode', 'multiply');
      await expect(image).toHaveCSS('object-fit', 'cover');
      const imageBox = (await image.boundingBox())!;
      expect(Math.abs(imageBox.width / imageBox.height - 16 / 9)).toBeLessThan(0.02);
      // Khung bọc sát ảnh: không thêm khoảng trống dưới ảnh.
      expect(Math.abs((await frame.boundingBox())!.height - imageBox.height)).toBeLessThan(1);

      // Thứ tự vẽ (cấu trúc, không dựa `elementFromPoint` vì `::before`/`::after` của khung là `pointer-events: none`): khung
      // là stacking context `isolate` + `relative`, `z-index: auto`; badge và khối nút tắt `absolute`, `z-index: auto`, đứng
      // sau khung trong DOM; giữa chúng và tổ tiên chung không có phần tử nào tạo stacking context đảo thứ tự đó.
      await expect(frame).toHaveCSS('z-index', 'auto');
      const badge = gridCard(page).locator('[data-slot="status-badge"]');
      await expect(badge).toBeVisible();
      const shortcuts = page.locator('[data-slot="event-card-shortcuts"]');
      await expect(shortcuts.locator('button, a')).toHaveCount(2);
      for (const top of [badge, shortcuts]) {
        await expect(top).toHaveCSS('position', 'absolute');
        await expect(top).toHaveCSS('z-index', 'auto');
        const order = await top.evaluate((el) => {
          const frameEl = document.querySelector('[data-slot="event-card"] .duotone-image')!;
          const createsContext = (node: Element) => {
            const cs = getComputedStyle(node);
            const parent = node.parentElement ? getComputedStyle(node.parentElement).display : '';
            const flexOrGridItem = /flex|grid/.test(parent);
            return (
              ((cs.position !== 'static' || flexOrGridItem) && cs.zIndex !== 'auto') ||
              cs.position === 'fixed' ||
              cs.position === 'sticky' ||
              Number(cs.opacity) < 1 ||
              cs.transform !== 'none' ||
              cs.filter !== 'none' ||
              cs.isolation === 'isolate' ||
              cs.mixBlendMode !== 'normal' ||
              /paint|layout|strict|content/.test(cs.contain) ||
              cs.willChange !== 'auto'
            );
          };
          let common = frameEl.parentElement!;
          while (!common.contains(el)) common = common.parentElement!;
          const between = (from: Element) => {
            const chain: Element[] = [];
            for (let node = from.parentElement; node && node !== common; node = node.parentElement) chain.push(node);
            return chain;
          };
          return {
            after: Boolean(frameEl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
            inverting: [...between(frameEl), ...between(el)].filter(createsContext).map((node) => node.outerHTML.slice(0, 80)),
          };
        });
        expect(order.after).toBe(true);
        expect(order.inverting).toEqual([]);
      }
    });

    test('lưới: không ảnh và ảnh lỗi → event-card-placeholder như code, không nằm trong duotone-image', async ({ page }) => {
      await openApi(page, { event: {} });
      await mockImageStorage(page);
      await page.goto(base);
      await expect(gridPlaceholder(page)).toBeVisible();
      expect(await gridPlaceholder(page).evaluate((el) => el.closest('.duotone-image') === null)).toBe(true);
      await expect(gridCard(page).locator('.duotone-image')).toHaveCount(0);
      await expect(gridCard(page)).toHaveCSS('border-top-left-radius', '24px');

      // Key không có trên storage giả: GET trả 404.
      await openApi(page, { event: { imageKey: eventImageKey(404) } });
      await page.goto(base);
      await expect(gridPlaceholder(page)).toBeVisible();
      await expect(gridImage(page)).toHaveCount(0);
      expect(await gridPlaceholder(page).evaluate((el) => el.closest('.duotone-image') === null)).toBe(true);
      await expect(gridCard(page).locator('.duotone-image')).toHaveCount(0);
    });
  });
}
