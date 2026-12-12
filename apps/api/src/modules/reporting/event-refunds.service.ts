import { Inject, Injectable } from '@nestjs/common';
import {
  encodeEventOrderCursor,
  EVENT_REFUNDS_PAGE_LIMIT,
  EventRefundLineKind,
  eventRefundsCsvFilename,
  EventStatus,
  type EventOrderCursorValue,
  type EventRefundLine,
  type EventRefundList,
  type EventRefundListValues,
  type EventRefundOrder,
} from '@tickee/contracts';
import { platformAdminScope, type AccessContext, type PlatformAdminContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, type Database, type DbExecutor } from '../../platform/db/index.js';
import {
  eventNotFound,
  eventStateOfOrganization,
  moderatedEventsOf,
  type OrganizationEventState,
} from '../event/index.js';
import {
  eventNotCancelled,
  eventRefundOrdersPageOf,
  eventRefundSummaryOf,
  refundablePaidAmount,
  type EventRefundOrderRow,
} from '../ordering/index.js';
import type { OpenReviewItemRow } from '../payment/index.js';
import type { CsvExport } from './csv-response.js';
import { eventOpenReviewItemsOf } from './event-open-reviews.js';
import { eventRefundCsvLines, eventRefundsCsvHead } from './event-refunds-csv.js';

/** Số Đơn mỗi lô khi xuất CSV hoàn tiền (như CSV tab Đơn, Story 6.3). */
export const EVENT_REFUNDS_EXPORT_BATCH = 500;

/** Một lần đọc danh sách: một snapshot (REPEATABLE READ) cho mục `open`, trang Đơn và tóm tắt; chỉ đọc. */
const LIST_TRANSACTION = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

const iso = (value: Date): string => value.toISOString();

/** BTC sở hữu Sự kiện: mọi read model của CSV lọc theo đây (`orgScope`). */
type RefundScope = Pick<AccessContext, 'organizationId'>;

/** Mục `open` của Sự kiện theo id Đơn, giữ thứ tự cũ nhất trước. */
function itemsByOrder(items: readonly OpenReviewItemRow[]): Map<string, OpenReviewItemRow[]> {
  const result = new Map<string, OpenReviewItemRow[]>();
  for (const item of items) {
    if (item.orderId === null) continue;
    const list = result.get(item.orderId);
    if (list) list.push(item);
    else result.set(item.orderId, [item]);
  }
  return result;
}

/**
 * Các dòng của một Đơn: dòng phần 1 trước (Đơn có `paid_amount` > 0 chưa `refunded`; thời điểm `paid_at`, CHECK
 * `orders_paid_check` bảo đảm có khi có `paid_amount`), rồi mỗi mục `open` một dòng (cũ nhất trước; số tiền và lúc tiền về
 * của khoản tiền của mục).
 */
function linesOf(order: EventRefundOrderRow, items: readonly OpenReviewItemRow[]): EventRefundLine[] {
  const amount = refundablePaidAmount(order);
  return [
    ...(amount !== null && order.paidAt ? [{ kind: EventRefundLineKind.ORDER, amount, at: iso(order.paidAt) }] : []),
    ...items.map((item) => ({
      kind: EventRefundLineKind.REVIEW_ITEM,
      itemId: item.id,
      reviewType: item.type,
      amount: item.receivedAmount,
      at: iso(item.receivedAt),
    })),
  ];
}

/** Đơn của response (không id nội bộ). */
const orderOf = (order: EventRefundOrderRow, lines: EventRefundLine[]): EventRefundOrder => ({
  code: order.code,
  buyerName: order.buyerName,
  buyerPhone: order.buyerPhone,
  buyerEmail: order.buyerEmail,
  status: order.status,
  cancelReason: order.cancelReason,
  lines,
});

/**
 * Danh sách hoàn tiền của Sự kiện đã hủy (Story 7.2, FR-33, AD-28, AD-33): chỉ đọc qua read model của mô-đun sở hữu —
 * `event` (Sự kiện thuộc BTC và đã hủy), `payment` (mục Cần xử lý `open` của BTC, qua `eventOpenReviewItemsOf`), `ordering`
 * (trang Đơn có dòng, tóm tắt). Mục `open` của một BTC chỉ vài chục: đọc trước, rồi `ordering` đọc một trang Đơn "phần 1
 * hoặc có mục `open`" bằng một câu keyset; ghép ở đây. Số câu cố định mỗi trang/lô. Không log Người mua.
 */
@Injectable()
export class EventRefundsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Sự kiện lạ, sai dạng hoặc của BTC khác → `404 EVENT_NOT_FOUND`; chưa hủy → `409 EVENT_NOT_CANCELLED`. */
  private async cancelledEvent(ctx: AccessContext, eventId: string): Promise<OrganizationEventState> {
    const event = await eventStateOfOrganization(this.db.orm, ctx, eventId);
    if (event.status !== EventStatus.CANCELLED) throw eventNotCancelled();
    return event;
  }

  /**
   * Tóm tắt và một trang Đơn (tối đa `limit`, mặc định `EVENT_REFUNDS_PAGE_LIMIT`) sau `query.cursor`, trong một snapshot
   * chỉ đọc: `summary.orders` khớp số Đơn có dòng qua mọi trang. `summary.amount` = tổng `paid_amount` phần 1 + tổng số
   * tiền đã biết của mục `open` (mục không rõ số tiền không tính).
   */
  async list(
    ctx: AccessContext,
    eventId: string,
    query: EventRefundListValues,
    limit: number = EVENT_REFUNDS_PAGE_LIMIT,
  ): Promise<EventRefundList> {
    const event = await this.cancelledEvent(ctx, eventId);
    return this.db.orm.transaction(async (tx) => {
      const items = await eventOpenReviewItemsOf(tx, ctx, event.id);
      const byOrder = itemsByOrder(items);
      const reviewOrderIds = [...byOrder.keys()];
      const [summary, page] = await Promise.all([
        eventRefundSummaryOf(tx, ctx, event.id, reviewOrderIds),
        eventRefundOrdersPageOf(tx, ctx, event.id, { reviewOrderIds, cursor: query.cursor, limit }),
      ]);
      const reviewAmount = items.reduce((sum, item) => sum + (item.receivedAmount ?? 0), 0);
      return {
        summary: {
          orders: summary.orders,
          amount: summary.paidAmount + reviewAmount,
          refundedOrders: summary.refundedOrders,
        },
        orders: page.orders.map((order) => orderOf(order, linesOf(order, byOrder.get(order.id) ?? []))),
        nextCursor: page.next ? encodeEventOrderCursor(page.next) : null,
      };
    }, LIST_TRANSACTION);
  }

  /**
   * Mở một lần xuất CSV mọi khoản tiền cần hoàn, cùng thứ tự với `list`. Sự kiện lạ → `404 EVENT_NOT_FOUND`, chưa hủy →
   * `409 EVENT_NOT_CANCELLED` (trước byte nào). Ghi audit `event_refunds.exported` (đối tượng: Sự kiện) trong transaction
   * riêng trước khi trả về, tức trước byte đầu tiên. Không nạp mọi Đơn: các dòng đọc theo lô `batch` Đơn (mặc định
   * `EVENT_REFUNDS_EXPORT_BATCH`) khi người gọi kéo `chunks`.
   */
  async exportCsv(
    ctx: AccessContext,
    eventId: string,
    now: Date = new Date(),
    batch: number = EVENT_REFUNDS_EXPORT_BATCH,
  ): Promise<CsvExport> {
    const event = await this.cancelledEvent(ctx, eventId);
    await this.db.transaction((tx) =>
      audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: 'event_refunds.exported',
        target: { type: 'event', id: event.id },
      }),
    );
    return {
      filename: eventRefundsCsvFilename(event.slug, now),
      chunks: this.csvChunks(this.db.orm, ctx, event.id, batch),
    };
  }

  /**
   * CSV hoàn tiền cho Quản trị Tingee (Story 7.5, `GET /v1/admin/events/:eventId/refunds/export`): cùng cột, thứ tự, tên
   * file và cách đọc theo lô với `exportCsv` của BTC, BTC lấy từ chính Sự kiện. Đọc Sự kiện qua `platformAdminScope` (audit
   * `platform_admin.read`, đối tượng `event_refunds`) trong một transaction xong trước khi trả về, tức trước byte đầu
   * tiên. Sự kiện nháp, lạ hay id sai → `404 EVENT_NOT_FOUND`; chưa hủy → `409 EVENT_NOT_CANCELLED` (rollback cả audit,
   * như mọi đường đọc của Quản trị Tingee). Không ghi `event_refunds.exported` (người xuất không phải thành viên BTC).
   */
  async exportCsvForPlatformAdmin(
    ctx: PlatformAdminContext,
    eventId: string,
    now: Date = new Date(),
    batch: number = EVENT_REFUNDS_EXPORT_BATCH,
  ): Promise<CsvExport> {
    const event = await this.db.transaction(async (tx) => {
      const reader = await platformAdminScope(tx, ctx, { type: 'event_refunds', id: eventId });
      const row = (await moderatedEventsOf(reader, [eventId])).get(eventId.toLowerCase());
      if (!row) throw eventNotFound();
      if (row.status !== EventStatus.CANCELLED) throw eventNotCancelled();
      return row;
    });
    return {
      filename: eventRefundsCsvFilename(event.slug, now),
      chunks: this.csvChunks(this.db.orm, { organizationId: event.organizationId }, event.id, batch),
    };
  }

  /**
   * Phần đầu file, rồi mỗi lô `batch` Đơn một phần (mỗi khoản một dòng), theo keyset `(created_at, mã Đơn)` giảm dần như
   * `list`: không mất, không lặp Đơn ở ranh giới lô. Mục `open` đọc một lần lúc bắt đầu (vài chục mỗi BTC); mỗi lô một
   * câu Đơn. Không bọc trong một transaction (như CSV tab Đơn: khoản đổi lúc đang xuất có thể ra trạng thái cũ).
   */
  private async *csvChunks(
    db: DbExecutor,
    scope: RefundScope,
    eventId: string,
    batch: number,
  ): AsyncGenerator<string, void, undefined> {
    yield eventRefundsCsvHead();
    const byOrder = itemsByOrder(await eventOpenReviewItemsOf(db, scope, eventId));
    const reviewOrderIds = [...byOrder.keys()];
    let cursor: EventOrderCursorValue | undefined;
    do {
      const page = await eventRefundOrdersPageOf(db, scope, eventId, { reviewOrderIds, cursor, limit: batch });
      if (page.orders.length === 0) return;
      yield page.orders.map((order) => eventRefundCsvLines(order, linesOf(order, byOrder.get(order.id) ?? []))).join('');
      cursor = page.next ?? undefined;
    } while (cursor !== undefined);
  }
}
