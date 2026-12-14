import { z } from 'zod';

import { EventStatus, eventStatusSchema } from './event-status.js';
import { organizationDashboardPath } from './organizer.js';

// ---------------------------------------------------------------------------------------------------------------
// Sự kiện (FR-6, Story 2.7): tạo, sửa, đọc Sự kiện nháp
// ---------------------------------------------------------------------------------------------------------------

/**
 * Múi giờ của mọi giờ Sự kiện. Việt Nam không đổi giờ mùa hè từ 1975 nên offset cố định `+07:00`: các hàm dưới đây tính
 * bằng offset này, không phụ thuộc múi giờ của máy chạy (trình duyệt hay server).
 */
export const EVENT_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const OFFSET = '+07:00';
const OFFSET_MS = 7 * 60 * 60 * 1000;

export { EventStatus, eventStatusSchema };

export const EVENT_NAME_MAX = 200;
export const EVENT_VENUE_MAX = 300;
export const EVENT_DESCRIPTION_MAX = 10_000;
export const EVENT_REFUND_POLICY_MAX = 5_000;
/** Phần slug sinh từ tên dài tối đa chừng này ký tự (trước `-` và hậu tố ngẫu nhiên). */
export const EVENT_SLUG_BASE_MAX = 60;
/** Phần slug khi tên không còn ký tự chữ/số nào. */
export const EVENT_SLUG_FALLBACK = 'su-kien';
/** Hậu tố ngẫu nhiên của slug: chừng này ký tự `[a-z0-9]`. */
export const EVENT_SLUG_SUFFIX_LENGTH = 4;
export const EVENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Mốc thời gian ISO 8601 có offset (vd. `2026-11-16T07:00:00+07:00`). */
export const EventDateTime = z.iso.datetime({ offset: true });

/** Năm (theo giờ Việt Nam) của giờ Sự kiện nhận từ người dùng phải trong khoảng này. */
export const EVENT_YEAR_MIN = 2000;
export const EVENT_YEAR_MAX = 2100;

/** `iso` có năm (theo giờ Việt Nam) trong `EVENT_YEAR_MIN`–`EVENT_YEAR_MAX`. Sai dạng → `false`. */
export function isEventYearInRange(iso: string): boolean {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return false;
  const year = vnParts(new Date(time)).year;
  return year >= EVENT_YEAR_MIN && year <= EVENT_YEAR_MAX;
}

/**
 * Giờ Sự kiện nhận từ người dùng: ISO có offset, đủ giây và không có phần lẻ của giây (`toEventIso` trả về theo giây,
 * nên client gửi lại giá trị vừa nhận không bị tính là đổi giờ), năm trong 2000–2100 (chặn năm 0–99, mà `Date.UTC` hiểu
 * thành 19xx, và năm 9999, mà `effectiveEndAt` đẩy sang năm 5 chữ số).
 */
export const EventInputDateTime = z.iso.datetime({ offset: true, precision: 0 }).refine(isEventYearInRange, {
  message: `năm phải trong khoảng ${EVENT_YEAR_MIN}–${EVENT_YEAR_MAX}`,
});

/** Ô văn bản tùy chọn: thiếu, `null` hoặc chỉ khoảng trắng → `null`; còn lại bỏ khoảng trắng hai đầu. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

// ---------------------------------------------------------------------------------------------------------------
// Ảnh Sự kiện (FR-7, Story 4.8): web upload thẳng lên object storage bằng presigned PUT của api
// ---------------------------------------------------------------------------------------------------------------

/** Loại ảnh Sự kiện nhận được: JPEG, PNG hoặc WebP (`content-type` của lệnh PUT). */
export const EVENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type EventImageType = (typeof EVENT_IMAGE_TYPES)[number];
/** Đuôi file của key trên object storage theo loại ảnh. */
export const EVENT_IMAGE_EXTENSIONS: Readonly<Record<EventImageType, 'jpg' | 'png' | 'webp'>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
/** Dung lượng tối đa của ảnh Sự kiện: 5 MB. */
export const EVENT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const UUID_LOWER = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * Key ảnh Sự kiện trên object storage: `orgs/{orgId}/events/{uuid}.{jpg|png|webp}` (uuid chữ thường). Api chỉ cấp key
 * dạng này; lưu Sự kiện còn kiểm tiền tố đúng BTC (`eventImageKeyPrefix`).
 */
export const EVENT_IMAGE_KEY_PATTERN = new RegExp(`^orgs/${UUID_LOWER}/events/${UUID_LOWER}\\.(?:jpg|png|webp)$`);

/** Tiền tố key ảnh Sự kiện của một BTC (`orgs/{orgId}/events/`). */
export const eventImageKeyPrefix = (organizationId: string): string => `orgs/${organizationId}/events/`;

/** Key ảnh Sự kiện đúng dạng `EVENT_IMAGE_KEY_PATTERN`. */
export const EventImageKey = z.string().regex(EVENT_IMAGE_KEY_PATTERN);

/** URL công khai của ảnh Sự kiện (`S3_PUBLIC_BASE_URL/{key}`); `null` khi Sự kiện không có ảnh. */
export const EventImageUrl = z.url({ protocol: /^https?$/ }).nullable();

/**
 * `POST /v1/orgs/:orgId/event-images` (Owner, hoặc Thành viên có `event.edit` ở ít nhất một Sự kiện): xin URL upload một ảnh Sự kiện. Loại và dung
 * lượng kiểm ở đây; URL ký đúng `content-type` và `content-length` này, nên storage từ chối file khác số byte đã khai.
 */
export const EventImageUploadInput = z.object({
  contentType: z.enum(EVENT_IMAGE_TYPES),
  contentLength: z.number().int().min(1).max(EVENT_IMAGE_MAX_BYTES),
});
export type EventImageUploadInput = z.infer<typeof EventImageUploadInput>;

/**
 * Kết quả presign: web `PUT` file lên `uploadUrl` (không credentials) kèm đúng `content-type` đã khai, trước
 * `expiresAt` (5 phút), rồi gửi `key` làm `imageKey` khi tạo hoặc sửa Sự kiện.
 */
export const EventImageUpload = z.object({
  key: EventImageKey,
  uploadUrl: z.url({ protocol: /^https?$/ }),
  expiresAt: z.iso.datetime(),
});
export type EventImageUpload = z.infer<typeof EventImageUpload>;

/** Đường API (sau `/v1`) của presign ảnh Sự kiện (POST): trả `EventImageUpload`. */
export const eventImagesApiPath = (organizationId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/event-images`;

/**
 * Giới hạn presign ảnh Sự kiện (Story 4.7-d), đếm trong Postgres mọi lần cấp URL thành công trong cửa sổ trượt
 * `windowSeconds`: tối đa `perOrganization` lần mỗi BTC (mọi thành viên cộng chung) và `perUser` lần mỗi tài khoản (gộp
 * mọi BTC của tài khoản, chặn đường tạo nhiều BTC). Body sai và lần bị chặn không tính. Mỗi URL là một lần upload tiềm
 * năng `EVENT_IMAGE_MAX_BYTES`, vì api không biết PUT có xảy ra hay không.
 */
export const EVENT_IMAGE_PRESIGN_LIMITS = {
  windowSeconds: 24 * 60 * 60,
  perOrganization: 50,
  perUser: 100,
} as const;

/** `details` của `429 EVENT_IMAGE_RATE_LIMITED`: số giây tới khi giới hạn chặn lâu nhất cho cấp lại. */
export const EventImageRateLimitedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type EventImageRateLimitedDetails = z.infer<typeof EventImageRateLimitedDetails>;

/**
 * `POST /v1/orgs/:orgId/events` và `PATCH /v1/orgs/:orgId/events/:eventId` (thay toàn bộ các trường dưới đây).
 * Lưu nháp cần tên, giờ bắt đầu và giờ kết thúc (`endsAt` > `startsAt`, lỗi ở `endsAt`); các trường khác để trống được,
 * kể cả chính sách hoàn vé (bắt buộc khi mở bán, Story 2.10). `imageKey` (Story 4.8): key do presign cấp cho chính BTC
 * này; thiếu hoặc `null` → Sự kiện không có ảnh (gỡ ảnh đang có).
 */
export const EventDraftInput = z
  .object({
    name: z.string().trim().min(1).max(EVENT_NAME_MAX),
    startsAt: EventInputDateTime,
    endsAt: EventInputDateTime,
    venue: optionalText(EVENT_VENUE_MAX),
    description: optionalText(EVENT_DESCRIPTION_MAX),
    refundPolicy: optionalText(EVENT_REFUND_POLICY_MAX),
    imageKey: EventImageKey.nullish().transform((v) => v ?? null),
  })
  .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), {
    path: ['endsAt'],
    message: 'endsAt phải sau startsAt',
  });
export type EventDraftInput = z.input<typeof EventDraftInput>;

/** Các trường của `EventDraftInput`, theo thứ tự (cũng là tên trường trong `changedFields` của audit `event.updated`). */
export const EVENT_DRAFT_FIELDS = [
  'name',
  'startsAt',
  'endsAt',
  'venue',
  'description',
  'refundPolicy',
  'imageKey',
] as const;
export type EventDraftField = (typeof EVENT_DRAFT_FIELDS)[number];

/** Nhãn tài khoản nhận tiền hiện hành mà Sự kiện đang dùng (`EventDetail.payoutAccount`). */
export const EventPayoutAccount = z.object({
  id: z.uuid(),
  bankName: z.string(),
  accountLast4: z.string(),
  accountName: z.string(),
});
export type EventPayoutAccount = z.infer<typeof EventPayoutAccount>;

/** Đặt tài khoản nhận tiền riêng cho Sự kiện; `null` = quay về tài khoản mặc định của BTC. */
export const SetEventPayoutAccountRequest = z.object({ payoutAccountId: z.uuid().nullable() });
export type SetEventPayoutAccountRequest = z.infer<typeof SetEventPayoutAccountRequest>;

/** Một hàng của danh sách Sự kiện (`event-card`). */
export const EventSummary = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  status: eventStatusSchema,
  startsAt: EventDateTime,
  endsAt: EventDateTime,
  /**
   * Mốc kết thúc thực tế: `effectiveEndAt(endsAt)`, hoặc lúc BTC bấm "Kết thúc" (Story 2.12). "Đã kết thúc" không lưu
   * thành status: Sự kiện `published`/`hidden` có mốc này ≤ bây giờ là đã kết thúc.
   */
  effectiveEndAt: EventDateTime,
  /** Ảnh Sự kiện (Story 4.8): URL công khai, `null` khi không có ảnh. */
  imageUrl: EventImageUrl,
  /**
   * Địa điểm (thẻ danh sách Sự kiện, 14/12/2026); `null` khi chưa nhập. Thiếu trường (api cũ hơn web) đọc thành `null`.
   */
  venue: z.string().nullable().default(null),
  /** Tài khoản nhận tiền đã chọn cho Sự kiện (giá trị lưu, kể cả khi đã hủy liên kết); `null` = dùng mặc định của BTC. */
  payoutAccountId: z.uuid().nullable(),
});
export type EventSummary = z.infer<typeof EventSummary>;

/** `GET /v1/orgs/:orgId/events`: Sự kiện mới tạo trước. */
export const EventList = z.array(EventSummary);
export type EventList = z.infer<typeof EventList>;

/** Giới hạn Vé/Đơn của Sự kiện (Story 2.8): mặc định 10, trong khoảng 1–50. */
export const MAX_TICKETS_PER_ORDER_DEFAULT = 10;
export const MAX_TICKETS_PER_ORDER_MIN = 1;
export const MAX_TICKETS_PER_ORDER_MAX = 50;

/** Khóa của Sự kiện ở bề mặt BTC (`EventDetail.lock`, Story 7.4): chỉ lúc khóa. */
export const EventLockSummary = z.object({ lockedAt: EventDateTime });
export type EventLockSummary = z.infer<typeof EventLockSummary>;

/** `GET`/`POST`/`PATCH /v1/orgs/:orgId/events[/:eventId]`. */
export const EventDetail = EventSummary.extend({
  organizationId: z.uuid(),
  /** Lúc BTC bấm "Kết thúc" (Story 2.12); có thì `effectiveEndAt` bằng mốc này và sửa giờ không đổi nó. */
  endedManuallyAt: EventDateTime.nullable(),
  /**
   * Lúc hủy (Story 11.1); `null` khi chưa hủy. Cùng `effectiveEndAt` là cửa sổ quyền của người không phải Owner (Story
   * 11.4: web tắt gán Soát vé sau mốc kết thúc, ẩn form gán sau ân hạn). Mặc định `null` khi vắng (api cũ).
   */
  cancelledAt: EventDateTime.nullable().default(null),
  /**
   * Quản trị Tingee đã hủy Sự kiện này (Story 7.5: Sự kiện hoặc BTC đang bị khóa), không phải BTC. Chỉ có thể `true` khi
   * `status` là `cancelled`. Banner hoàn tiền của BTC thêm câu "Tingee đã hủy Sự kiện này.". Mặc định `false` khi vắng
   * (phản hồi của api cũ trong lúc deploy).
   */
  cancelledByPlatform: z.boolean().default(false),
  venue: z.string().nullable(),
  description: z.string().nullable(),
  refundPolicy: z.string().nullable(),
  /** Key ảnh Sự kiện (Story 4.8): web gửi lại nguyên giá trị này khi lưu để giữ ảnh; `null` khi không có ảnh. */
  imageKey: z.string().nullable(),
  /** Số Vé tối đa trong một Đơn (Story 2.8). */
  maxTicketsPerOrder: z.number().int(),
  createdAt: EventDateTime,
  updatedAt: EventDateTime,
  /**
   * Quản trị Tingee đang khóa Sự kiện (Story 7.4): lúc khóa; `null` khi không bị khóa. Không có lý do (lý do chỉ ở
   * `notices`) hay người khóa. Bị khóa thì mọi lệnh ghi của BTC lên Sự kiện trả `409 EVENT_LOCKED`. Mặc định `null` khi
   * vắng (phản hồi của api cũ trong lúc deploy).
   */
  lock: EventLockSummary.nullable().default(null),
  /**
   * BTC của Sự kiện đang bị khóa (Story 7.4): mọi lệnh ghi của BTC lên Sự kiện trả `409 ORGANIZATION_LOCKED`. Mặc định
   * `false` khi vắng (phản hồi của api cũ trong lúc deploy).
   */
  organizationLocked: z.boolean().default(false),
  /** Nhãn của `payoutAccountId`; `null` khi dùng mặc định của BTC hoặc khi tài khoản đã chọn không còn liên kết. */
  payoutAccount: EventPayoutAccount.nullable(),
});
export type EventDetail = z.infer<typeof EventDetail>;

/** `details` của `409 EVENT_STATUS_CONFLICT` (Ẩn, Hiện lại, Kết thúc): trạng thái hiện tại của Sự kiện. */
export const EventStatusConflictDetails = z.object({ status: eventStatusSchema });
export type EventStatusConflictDetails = z.infer<typeof EventStatusConflictDetails>;

/**
 * `GET /v1/orgs/:orgId/events/:eventId/buyer-count` (Story 3.10): số Người mua của Sự kiện, tức số `user_id` khác nhau
 * có Đơn `paid` (tính cả Đơn 0đ). Web hỏi trước khi lưu lệnh sửa đổi giờ hoặc địa điểm.
 */
export const EventBuyerCount = z.object({ buyers: z.number().int().nonnegative() });
export type EventBuyerCount = z.infer<typeof EventBuyerCount>;

/** Đường API (sau `/v1`) của `EventBuyerCount`. */
export const eventBuyerCountApiPath = (organizationId: string, eventId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}/buyer-count`;

/**
 * `GET /v1/orgs/:orgId/events/:eventId/pending-payment-count` (E3-2): số Đơn đang chờ thanh toán của Sự kiện, tức Đơn
 * `pending` đã có link thanh toán và còn hạn (`expires_at` > đồng hồ DB). Web hỏi trước khi mở `Dialog` "Kết thúc".
 */
export const EventPendingPaymentCount = z.object({ orders: z.number().int().nonnegative() });
export type EventPendingPaymentCount = z.infer<typeof EventPendingPaymentCount>;

/** Đường API (sau `/v1`) của `EventPendingPaymentCount`. */
export const eventPendingPaymentCountApiPath = (organizationId: string, eventId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}/pending-payment-count`;

/**
 * `GET /v1/orgs/:orgId/events/:eventId/cancel-preview` (Story 7.1): số liệu cho `Dialog` "Hủy Sự kiện" nếu hủy lúc này.
 * Chỉ đọc, không khóa, nên có thể lệch vài Đơn so với lúc bấm xác nhận.
 * - `validTickets`: số Vé `valid` của Sự kiện (kể cả Vé đã check-in), tức số Vé sẽ bị vô hiệu.
 * - `emailBuyers`: số `user_id` khác nhau của các Đơn sẽ nhận email hủy: Đơn `paid` (từng có Vé, kể cả Đơn 0đ) và Đơn
 *   `review` (có tiền về).
 */
export const EventCancelPreview = z.object({
  validTickets: z.number().int().nonnegative(),
  emailBuyers: z.number().int().nonnegative(),
});
export type EventCancelPreview = z.infer<typeof EventCancelPreview>;

/** Đường API (sau `/v1`) của `EventCancelPreview`. */
export const eventCancelPreviewApiPath = (organizationId: string, eventId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}/cancel-preview`;

/** Đường API (sau `/v1`) của lệnh hủy Sự kiện (Story 7.1): `POST`, không body, trả `EventDetail`. */
export const eventCancelApiPath = (organizationId: string, eventId: string): string =>
  `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}/cancel`;

// `PublicEvent` (`GET /v1/events/:slug`) nằm ở `sellability.ts`: nó dùng schema Hạng vé, mà `ticket-type.ts` lại import
// file này.

// ---------------------------------------------------------------------------------------------------------------
// Hàm dùng chung api và web
// ---------------------------------------------------------------------------------------------------------------

/** Lịch (năm, tháng 1–12, ngày, giờ, phút, giây, thứ 0 = Chủ nhật) của `date` theo giờ Việt Nam. */
function vnParts(date: Date) {
  const local = new Date(date.getTime() + OFFSET_MS);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
    weekday: local.getUTCDay(),
  };
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/**
 * Mốc tự kết thúc của Sự kiện: muộn hơn trong hai mốc 23:59:59 ngày kết thúc và `endsAt` + 6 giờ, theo giờ
 * `Asia/Ho_Chi_Minh`. Kết thúc 16/11 17:00 → 16/11 23:59:59; kết thúc 16/11 20:00 → 17/11 02:00.
 */
export function effectiveEndAt(endsAt: Date): Date {
  const { year, month, day } = vnParts(endsAt);
  const endOfDay = Date.UTC(year, month - 1, day, 23, 59, 59) - OFFSET_MS;
  return new Date(Math.max(endOfDay, endsAt.getTime() + 6 * 60 * 60 * 1000));
}

/** Mốc thời gian: `Date` (dòng DB ở api) hoặc chuỗi ISO (web). */
type Instant = Date | string;

const msOf = (value: Instant): number => (value instanceof Date ? value.getTime() : Date.parse(value));

/** Giờ và địa điểm của Sự kiện, trước hoặc sau một lệnh sửa (Story 3.10). */
export interface EventTimeVenue {
  startsAt: Instant;
  endsAt: Instant;
  venue: string | null;
}

/** Sự kiện trước lệnh sửa: giờ, địa điểm, trạng thái và mốc bấm "Kết thúc" (Story 2.12). */
export interface EventBeforeEdit extends EventTimeVenue {
  status: EventStatus;
  endedManuallyAt: Instant | null;
}

/**
 * Lệnh sửa có đổi giờ hoặc địa điểm (Story 3.10): `startsAt` hoặc `endsAt` khác mốc thời gian (không so chuỗi), hoặc
 * `venue` khác. Tên, mô tả, chính sách hoàn vé hay giới hạn Vé/Đơn không tính. Api tăng `events.time_venue_version`
 * theo đúng luật này.
 */
export function timeOrVenueChanged(before: EventTimeVenue, after: EventTimeVenue): boolean {
  return (
    msOf(before.startsAt) !== msOf(after.startsAt) ||
    msOf(before.endsAt) !== msOf(after.endsAt) ||
    (before.venue ?? null) !== (after.venue ?? null)
  );
}

/**
 * Lệnh sửa có báo Người mua không (Story 3.10), trừ điều kiện "có ít nhất một Người mua" (server đếm): Sự kiện không ở
 * `draft` hay `cancelled`, chưa bấm "Kết thúc" (đã bấm là đã kết thúc, như `isEventEnded` của web; không so đồng hồ), có
 * đổi giờ hoặc địa điểm, và sau khi sửa chưa kết thúc: `effectiveEndAt(endsAt mới)` sau `now`. Api truyền đồng hồ DB,
 * web truyền đồng hồ máy.
 */
export function notifiesBuyers(before: EventBeforeEdit, after: EventTimeVenue, now: Date | number): boolean {
  if (before.status === EventStatus.DRAFT || before.status === EventStatus.CANCELLED) return false;
  if (before.endedManuallyAt !== null) return false;
  if (!timeOrVenueChanged(before, after)) return false;
  return effectiveEndAt(new Date(msOf(after.endsAt))).getTime() > (now instanceof Date ? now.getTime() : now);
}

/**
 * Phần slug sinh từ tên: bỏ dấu, `đ` → `d`, chữ thường, mỗi cụm ký tự khác chữ/số thành một `-`, tối đa
 * `EVENT_SLUG_BASE_MAX` ký tự; không còn gì thì `su-kien`. "Giải chạy Hà Nội 2026" → `giai-chay-ha-noi-2026`.
 */
export function slugBase(name: string): string {
  const base = name
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, EVENT_SLUG_BASE_MAX)
    .replace(/-+$/, '');
  return base === '' ? EVENT_SLUG_FALLBACK : base;
}

/** `date` dạng ISO 8601 theo giờ Việt Nam, có offset: `2026-11-16T07:00:00+07:00`. */
export function toEventIso(date: Date): string {
  const p = vnParts(date);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${OFFSET}`;
}

/**
 * Giá trị `<input type="datetime-local">` (`2026-11-16T07:00`, luôn hiểu theo giờ Việt Nam, không theo múi giờ của
 * máy) → ISO có offset `2026-11-16T07:00:00+07:00`. Chuỗi rỗng hoặc sai dạng → `''`.
 */
export function eventLocalToIso(local: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(local.trim());
  if (!match) return '';
  return `${match[1]}T${match[2]}:${match[3] ?? '00'}${OFFSET}`;
}

/** Ngược lại của `eventLocalToIso`: ISO (offset bất kỳ) → `2026-11-16T07:00` theo giờ Việt Nam. Sai dạng → `''`. */
export function eventIsoToLocal(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  const p = vnParts(new Date(time));
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'] as const;

/** Ngày-giờ hiển thị theo giờ Việt Nam: "Chủ nhật, 16/11/2026 · 07:00". */
export function formatEventDateTime(iso: string): string {
  const p = vnParts(new Date(iso));
  return `${WEEKDAYS[p.weekday]}, ${pad(p.day)}/${pad(p.month)}/${p.year} · ${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * Khoảng giờ Sự kiện theo giờ Việt Nam. Cùng ngày: "Chủ nhật, 15/11/2026 · 07:00 – 17:00"; khác ngày thì ghi đủ hai
 * đầu: "Chủ nhật, 15/11/2026 · 07:00 – Thứ hai, 16/11/2026 · 17:00".
 */
export function formatEventTimeRange(startsAt: string, endsAt: string): string {
  const start = vnParts(new Date(startsAt));
  const end = vnParts(new Date(endsAt));
  const sameDay = start.year === end.year && start.month === end.month && start.day === end.day;
  const endText = sameDay ? `${pad(end.hour)}:${pad(end.minute)}` : formatEventDateTime(endsAt);
  return `${formatEventDateTime(startsAt)} – ${endText}`;
}

/**
 * Ngày-giờ theo giờ Việt Nam, dạng `HH:mm dd/MM/yyyy` (vd. "10:04 08/11/2026"). Tính bằng offset +07:00 cố định, không
 * dùng `Intl`: kết quả không phụ thuộc dữ liệu ICU của Node hay trình duyệt. Hậu tố " (giờ Việt Nam)" do nơi gọi thêm.
 */
export function formatVnDateTime(value: Date | string): string {
  const p = vnParts(new Date(value));
  return `${pad(p.hour)}:${pad(p.minute)} ${pad(p.day)}/${pad(p.month)}/${pad(p.year, 4)}`;
}

/**
 * Ngày-giờ theo giờ Việt Nam, dạng `yyyy-MM-dd HH:mm:ss` (vd. "2026-11-08 10:04:05"): cột thời gian của file CSV (Story
 * 6.3), Excel và Google Sheets nhận là ngày-giờ và sắp đúng thứ tự. Như `formatVnDateTime`, không dùng `Intl`.
 */
export function formatVnTimestamp(value: Date | string): string {
  const p = vnParts(new Date(value));
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
}

/** Mốc giờ Việt Nam trong tên file, dạng `yyyyMMdd-HHmm` (vd. "20261108-1004"); không dùng `Intl`. */
export function formatVnFileStamp(value: Date | string): string {
  const p = vnParts(new Date(value));
  return `${pad(p.year, 4)}${pad(p.month)}${pad(p.day)}-${pad(p.hour)}${pad(p.minute)}`;
}

/** Ngày theo giờ Việt Nam, dạng `dd/MM/yyyy` (vd. "08/11/2026"); như `formatVnDateTime`, không dùng `Intl`. */
export function formatVnDate(value: Date | string): string {
  const p = vnParts(new Date(value));
  return `${pad(p.day)}/${pad(p.month)}/${pad(p.year, 4)}`;
}

/** Giờ theo giờ Việt Nam, dạng `HH:mm` (vd. "10:04"); như `formatVnDateTime`, không dùng `Intl`. */
export function formatVnTime(value: Date | string | number): string {
  const p = vnParts(new Date(value));
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Ngày-giờ ngắn theo giờ Việt Nam, dạng `dd/MM · HH:mm` (vd. "08/11 · 10:04"); không dùng `Intl`. */
export function formatVnDayTime(value: Date | string | number): string {
  const p = vnParts(new Date(value));
  return `${pad(p.day)}/${pad(p.month)} · ${pad(p.hour)}:${pad(p.minute)}`;
}

/** Hai mốc rơi vào cùng một ngày lịch theo giờ Việt Nam (vd. 23:59 và 00:00 hôm sau là hai ngày khác nhau). */
export function isSameVnDay(a: Date | string | number, b: Date | string | number): boolean {
  const x = vnParts(new Date(a));
  const y = vnParts(new Date(b));
  return x.year === y.year && x.month === y.month && x.day === y.day;
}

/** Tag cache Next.js của trang Sự kiện công khai `/e/{slug}` (SSR gắn tag; 2.11-c revalidate theo tag này). */
export function publicEventTag(slug: string): string {
  return `event:${slug}`;
}

/** Trang con của một Sự kiện trong dashboard (sau `/btc/{id}/su-kien/{eventId}`). */
export type EventSubPath = 'thiet-lap';

/** `/btc/{orgId}/su-kien/{eventId}` (khung tab) hoặc `/btc/{orgId}/su-kien/{eventId}/{sub}`. */
export function eventPath(organizationId: string, eventId: string, sub?: EventSubPath): string {
  const base = `${organizationDashboardPath(organizationId)}/su-kien/${eventId}`;
  return sub ? `${base}/${sub}` : base;
}
