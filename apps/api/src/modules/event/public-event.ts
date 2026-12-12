import { EVENT_SLUG_PATTERN, EventStatus, toEventIso, type PublicEvent } from '@tickee/contracts';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { orgScope, type AccessContext, type EventScopeFilter } from '../../platform/access/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { organizationNameOf } from '../organizer/index.js';
import { eventImageUrlOf, notFound, UUID, type EventImageUrls } from './event.service.js';
import { events } from './schema.js';
import { ticketTypesOf } from './ticket-type.service.js';

/*
 * Sự kiện theo slug cho API công khai (không cần đăng nhập, FR-7). Một luật 404 cho mọi route công khai: slug sai dạng,
 * quá dài, không tồn tại hoặc Sự kiện còn nháp → `404 EVENT_NOT_FOUND`. Sự kiện `hidden`, `cancelled` hoặc bị khóa vẫn
 * trả về (Ẩn vẫn mở được bằng link); trạng thái bán do `ordering.sellability` quyết định.
 */

const SLUG_MAX = 100;
type EventRow = typeof events.$inferSelect;

/**
 * Đồng hồ DB đã quá `effective_end_at` (AD-14): so bằng `now()` của DB tại lúc đọc, không theo đồng hồ máy chủ ứng dụng
 * (kể cả "Kết thúc" sớm: lệnh đó đặt `effective_end_at` = lúc bấm). Mọi `ended` mô-đun này trả về đều tính bằng biểu
 * thức này; trong một transaction thì mọi dòng cùng một `now()`.
 */
const endedNow = sql<boolean>`now() > ${events.effectiveEndAt}`;

/**
 * Sự kiện còn dùng được cho Vé (FR-24, AD-14): có, chưa hủy, đồng hồ DB chưa quá `effective_end_at`. Nơi duy nhất quyết
 * định có ký Mã QR vé, tính token link chia sẻ hay gửi email về Vé: Trang Đơn, Chi tiết Vé, link chia sẻ, email Vé và
 * email đổi giờ/địa điểm. `ended` phải đọc từ mô-đun này (`ticketEventById`, `ticketEventsByIds`, `saleEventById`).
 */
export function eventOpenForTickets<T extends { status: EventRow['status']; ended: boolean }>(
  event: T | null,
): event is T {
  return event !== null && event.status !== EventStatus.CANCELLED && !event.ended;
}

/** Slug sai dạng hoặc quá dài → `404 EVENT_NOT_FOUND` (không chạm DB). */
export function assertPublicSlug(slug: string): void {
  if (slug.length > SLUG_MAX || !EVENT_SLUG_PATTERN.test(slug)) throw notFound();
}

/** `404 EVENT_NOT_FOUND` cho mô-đun khác (vd. `ordering.sellabilityOf` nhận Sự kiện nháp). */
export const eventNotFound = notFound;

async function publishedRowBySlug(db: DbExecutor, slug: string): Promise<EventRow> {
  assertPublicSlug(slug);
  const [row] = await db
    .select()
    .from(events)
    .where(and(eq(events.slug, slug), ne(events.status, 'draft')));
  if (!row) throw notFound();
  return row;
}

/**
 * Phần Sự kiện mà `ordering` cần: luật bán của `sellability`, cùng slug, tên, giờ bắt đầu, giới hạn Vé/Đơn và chính
 * sách hoàn vé cho tạo Đơn (bản chụp) và trang Đơn (thẻ Vé).
 */
export type PublicEventRef = Pick<
  EventRow,
  | 'id'
  | 'organizationId'
  | 'slug'
  | 'name'
  | 'status'
  | 'startsAt'
  | 'lockedAt'
  | 'effectiveEndAt'
  | 'refundPolicy'
  | 'maxTicketsPerOrder'
>;

const refColumns = {
  id: events.id,
  organizationId: events.organizationId,
  slug: events.slug,
  name: events.name,
  status: events.status,
  startsAt: events.startsAt,
  lockedAt: events.lockedAt,
  effectiveEndAt: events.effectiveEndAt,
  refundPolicy: events.refundPolicy,
  maxTicketsPerOrder: events.maxTicketsPerOrder,
};

/** Tra Sự kiện công khai theo slug (cùng luật 404 với `GET /v1/events/:slug`). */
export async function publicEventBySlug(db: DbExecutor, slug: string): Promise<PublicEventRef> {
  assertPublicSlug(slug);
  const [row] = await db
    .select(refColumns)
    .from(events)
    .where(and(eq(events.slug, slug), ne(events.status, 'draft')));
  if (!row) throw notFound();
  return row;
}

/**
 * Khóa dòng Sự kiện công khai theo slug `FOR SHARE` trong `tx` của tạo Đơn (TX1, Story 3.2) rồi trả về (cùng luật 404 với
 * `publicEventBySlug`). Các TX1 song song không chờ nhau trên dòng `events`; mọi lệnh ghi của BTC lên Sự kiện (Hạng vé,
 * Ẩn/Kết thúc, form, thông tin) khóa `FOR UPDATE` nên chờ các TX1 đang chạy xong, và TX1 luôn thấy trạng thái đã
 * commit. Thứ tự khóa: Sự kiện trước, rồi tồn kho. Không cần `AccessContext` (Người mua không thuộc BTC).
 */
export async function lockSaleEventBySlug(tx: Tx, slug: string): Promise<PublicEventRef> {
  assertPublicSlug(slug);
  const [row] = await tx
    .select(refColumns)
    .from(events)
    .where(and(eq(events.slug, slug), ne(events.status, 'draft')))
    .for('share');
  if (!row) throw notFound();
  return row;
}

/**
 * Khóa dòng Sự kiện theo id `FOR SHARE` trong `tx` của người gọi rồi trả về (`ordering.markPaid`, Story 3.3: phát Vé
 * không chạy song song với lệnh ghi của BTC lên Sự kiện, vốn khóa `FOR UPDATE`). Khóa lại dòng đã khóa trong cùng `tx`
 * (TX1 đã khóa theo slug) không chờ. Không lọc trạng thái: Đơn đã có thì Sự kiện đã từng mở bán. Không có → `404
 * EVENT_NOT_FOUND`.
 */
export async function lockEventByIdForShare(tx: Tx, eventId: string): Promise<PublicEventRef> {
  if (!UUID.test(eventId)) throw notFound();
  const [row] = await tx.select(refColumns).from(events).where(eq(events.id, eventId)).for('share');
  if (!row) throw notFound();
  return row;
}

/**
 * Mọi Sự kiện đã mở bán (không còn nháp) của một BTC, mới tạo trước: bản theo lô cho trạng thái bán trên dashboard BTC
 * (`ordering`, Story 4.2-c). Một truy vấn, qua `orgScope` và `visible` (`eventScope` của người gọi, AD-13: người không
 * phải Owner chỉ nhận Sự kiện trong phạm vi của họ).
 */
export function saleEventsOfOrganization(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
  visible: EventScopeFilter,
): Promise<PublicEventRef[]> {
  return db
    .select(refColumns)
    .from(events)
    .where(and(orgScope(scope)(events), visible({ eventId: events.id }), ne(events.status, 'draft')))
    .orderBy(desc(events.createdAt), desc(events.id));
}

/**
 * `PublicEventRef` kèm `ended`: đồng hồ DB đã quá `effective_end_at` lúc đọc (AD-14); và `cancelledByPlatform`: Quản trị
 * Tingee đã hủy Sự kiện (Story 7.5), không phải BTC, cho câu trạng thái của Trang Đơn. `false` khi chưa hủy hoặc BTC hủy.
 */
export type SaleEventRef = PublicEventRef & { ended: boolean; cancelledByPlatform: boolean };

/**
 * Tra Sự kiện đã mở bán (không còn nháp) theo id, cho `ordering.sellability` khi người gọi chỉ có id và cho Trang Đơn
 * (`ended` quyết định có trả Vé hay không, qua `eventOpenForTickets`; `cancelledByPlatform` cho câu trạng thái). Id sai
 * dạng, không tồn tại hoặc còn nháp → `404 EVENT_NOT_FOUND`.
 */
export async function saleEventById(db: DbExecutor, eventId: string): Promise<SaleEventRef> {
  if (!UUID.test(eventId)) throw notFound();
  const [row] = await db
    .select({ ...refColumns, ended: endedNow, cancelledByPlatform: events.cancelledByPlatform })
    .from(events)
    .where(and(eq(events.id, eventId), ne(events.status, 'draft')));
  if (!row) throw notFound();
  return row;
}

/**
 * Phần Sự kiện in trên Vé (Story 3.8): trang chia sẻ Vé (`ticketing`), email Vé và email đổi giờ/địa điểm (`ordering`,
 * Story 3.10). Tên, giờ bắt đầu, giờ kết thúc và địa điểm hiện tại, trạng thái, `effective_end_at`; `ended`: đồng hồ DB
 * đã quá `effective_end_at` (AD-14, so tại lúc đọc, không theo đồng hồ máy chủ ứng dụng). `lockedAt`: Sự kiện đang bị
 * khóa (Epic 7) — chi tiết mục Cần xử lý tắt "Duyệt tay phát Vé" (Story 4.4). Email hủy (Story 7.1, 7.5) đọc thêm ai đã
 * hủy (`cancelledByPlatform`).
 */
export interface TicketEventRef {
  id: string;
  organizationId: string;
  name: string;
  startsAt: Date;
  endsAt: Date;
  venue: string | null;
  status: EventRow['status'];
  effectiveEndAt: Date;
  /** Lúc hủy (Story 11.1); `null` khi chưa hủy. Cửa sổ quyền của người không phải Owner (Story 11.4). */
  cancelledAt: Date | null;
  /**
   * Quản trị Tingee hủy Sự kiện (Story 7.5), không phải BTC: email hủy (`ordering`, cả job gốc lẫn nhánh tiền về sau khi
   * hủy của `markPaid`) nói Tingee đã hủy và hướng dẫn đòi lại tiền. `false` khi chưa hủy hoặc BTC hủy.
   */
  cancelledByPlatform: boolean;
  lockedAt: Date | null;
  ended: boolean;
}

const ticketEventColumns = {
  id: events.id,
  organizationId: events.organizationId,
  name: events.name,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  venue: events.venue,
  status: events.status,
  effectiveEndAt: events.effectiveEndAt,
  cancelledAt: events.cancelledAt,
  cancelledByPlatform: events.cancelledByPlatform,
  lockedAt: events.lockedAt,
  ended: endedNow,
};

/** Sự kiện của Vé theo id (không lọc trạng thái: Vé đã phát thì Sự kiện đã từng mở bán). Id sai dạng, không có → `null`. */
export async function ticketEventById(db: DbExecutor, eventId: string): Promise<TicketEventRef | null> {
  if (!UUID.test(eventId)) return null;
  const [row] = await db.select(ticketEventColumns).from(events).where(eq(events.id, eventId));
  return row ?? null;
}

/**
 * Bản batch của `ticketEventById`: một truy vấn cho mọi Sự kiện theo danh sách id, `ended` theo
 * đồng hồ DB như bản lẻ (AD-14; trong một transaction thì mọi dòng cùng một `now()`). Id sai dạng, trùng hay không có
 * thì không có trong kết quả. Danh sách rỗng → không chạm DB.
 */
export async function ticketEventsByIds(
  db: DbExecutor,
  eventIds: readonly string[],
): Promise<Map<string, TicketEventRef>> {
  const ids = [...new Set(eventIds.filter((id) => UUID.test(id)).map((id) => id.toLowerCase()))];
  if (ids.length === 0) return new Map();
  const rows = await db.select(ticketEventColumns).from(events).where(inArray(events.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Phần tĩnh của trang Sự kiện: thông tin Sự kiện, URL công khai của ảnh (Story 4.8-a), tên BTC, giới hạn Vé/Đơn, Hạng
 * vé (tạo trước đứng trước, không có số vé).
 */
export async function publicEventDetail(db: DbExecutor, images: EventImageUrls, slug: string): Promise<PublicEvent> {
  const row = await publishedRowBySlug(db, slug);
  const scope = { organizationId: row.organizationId };
  const [organizationName, tiers] = await Promise.all([
    organizationNameOf(db, scope),
    ticketTypesOf(db, scope, row.id),
  ]);
  if (organizationName === null) throw notFound();
  return {
    slug: row.slug,
    name: row.name,
    status: row.status,
    startsAt: toEventIso(row.startsAt),
    endsAt: toEventIso(row.endsAt),
    venue: row.venue,
    description: row.description,
    refundPolicy: row.refundPolicy,
    imageUrl: eventImageUrlOf(images, row.imageKey),
    organizationName,
    maxTicketsPerOrder: row.maxTicketsPerOrder,
    ticketTypes: tiers.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      price: t.price,
      saleStartsAt: t.saleStartsAt ? toEventIso(t.saleStartsAt) : null,
      saleEndsAt: t.saleEndsAt ? toEventIso(t.saleEndsAt) : null,
    })),
  };
}
