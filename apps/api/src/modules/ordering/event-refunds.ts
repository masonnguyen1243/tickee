import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ErrorCode,
  EventStatus,
  ORDER_CODE_PATTERN,
  OrderStatus,
  type EventOrderCursorValue,
  type EventOrderRefundResult,
  type OrderCancelReason,
} from '@tickee/contracts';
import { and, desc, eq, gt, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { eventStateOfOrganization, ticketEventById } from '../event/index.js';
import { createdAtMicros } from './event-orders-read.js';
import type { EventOrdersScope } from './event-overview-read.js';
import { notifyEventOrdersChanged, notifyOrderChanged, orderSignalColumns } from './order-changed.js';
import { OrderReviewDecisions } from './order-review.js';
import { orders } from './schema.js';

/*
 * Phần Đơn của danh sách hoàn tiền (Story 7.2, FR-33, AD-28): `reporting` đọc qua các hàm này (xuất từ `index.ts`), không
 * join `orders`; "Đã hoàn tay" phần 1 (`EventOrderRefunds`, route của `ordering`); tín hiệu khi một mục Cần xử lý của Đơn
 * vừa đóng (`payment` gọi). Danh sách chỉ có cho Sự kiện `cancelled`. Hai phần, một khoản không bao giờ vào cả hai:
 * - phần 1: Đơn có `paid_amount` > 0, chưa `refunded` (`refund-rule.ts` › `refundablePaidAmount`): khoản tiền ghi trên Đơn;
 * - phần 2: mục Cần xử lý `open` gắn Đơn (khoản tiền riêng của mục). `ordering` không đọc `review_items` (AD-10): bên gọi
 *   truyền id các Đơn có mục `open` (`reviewOrderIds`, vài chục mỗi BTC), nên một trang Đơn là một câu keyset.
 */

/** Điều kiện SQL của `refundablePaidAmount` (khác `null`). */
const partOne = (): SQL => and(gt(orders.paidAmount, 0), ne(orders.status, OrderStatus.REFUNDED))!;

/** Đơn có dòng: phần 1, hoặc nằm trong tập Đơn có mục `open` (rỗng → chỉ phần 1). */
const hasRefundLine = (reviewOrderIds: readonly string[]): SQL =>
  reviewOrderIds.length === 0 ? partOne() : or(partOne(), inArray(orders.id, [...new Set(reviewOrderIds)]))!;

/** Một Đơn của danh sách hoàn tiền: `id` nội bộ chỉ để `reporting` ghép mục Cần xử lý, không ra response hay file. */
export interface EventRefundOrderRow {
  id: string;
  code: string;
  buyerName: string;
  buyerEmail: string;
  /** E.164. */
  buyerPhone: string;
  status: OrderStatus;
  cancelReason: OrderCancelReason | null;
  paidAmount: number | null;
  paidAt: Date | null;
  /** `created_at` ISO UTC đủ micro giây (cursor). */
  createdAt: string;
}

/** Một trang Đơn của danh sách hoàn tiền. */
export interface EventRefundPageFilter {
  /** Id các Đơn có mục Cần xử lý `open` gắn Đơn của Sự kiện (phần 2), do `payment` trả. */
  reviewOrderIds: readonly string[];
  /** Vị trí của Đơn cuối trang trước: chỉ Đơn đứng sau nó. */
  cursor?: EventOrderCursorValue;
  limit: number;
}

/** Một trang: Đơn có dòng, và vị trí của Đơn cuối khi còn trang sau (`null` khi hết). */
export interface EventRefundPageRows {
  orders: EventRefundOrderRow[];
  next: EventOrderCursorValue | null;
}

/**
 * Một trang Đơn còn ít nhất một dòng hoàn tiền của Sự kiện `eventId` (BTC `scope`), mới nhất trước: `created_at` rồi mã
 * Đơn, giảm dần (cùng keyset với tab Đơn, index `orders_event_id_created_at_idx`); lấy `limit + 1` Đơn để biết còn trang
 * sau. Một câu. Người gọi đã kiểm Sự kiện thuộc BTC và đã hủy.
 */
export async function eventRefundOrdersPageOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  eventId: string,
  filter: EventRefundPageFilter,
): Promise<EventRefundPageRows> {
  const conditions: SQL[] = [orgScope(scope)(orders), eq(orders.eventId, eventId), hasRefundLine(filter.reviewOrderIds)];
  if (filter.cursor !== undefined) {
    conditions.push(
      sql`(${orders.createdAt}, ${orders.code}) < (${filter.cursor.createdAt}::timestamptz, ${filter.cursor.code})`,
    );
  }
  const rows = await db
    .select({
      id: orders.id,
      code: orders.code,
      buyerName: orders.buyerName,
      buyerEmail: orders.buyerEmail,
      buyerPhone: orders.buyerPhone,
      status: orders.status,
      cancelReason: orders.cancelReason,
      paidAmount: orders.paidAmount,
      paidAt: orders.paidAt,
      createdAt: createdAtMicros,
    })
    .from(orders)
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt), desc(orders.code))
    .limit(filter.limit + 1);
  const page = rows.slice(0, filter.limit);
  const last = page.at(-1);
  const next = rows.length > filter.limit && last ? { createdAt: last.createdAt, code: last.code } : null;
  return { orders: page, next };
}

/** Phần Đơn của tóm tắt danh sách hoàn tiền (mọi Đơn của Sự kiện, không theo trang). */
export interface EventRefundSummaryRow {
  /** Số Đơn còn ít nhất một dòng (phần 1, hoặc có mục `open`). */
  orders: number;
  /** Tổng số tiền các dòng phần 1. */
  paidAmount: number;
  /** Số Đơn `refunded` của Sự kiện. */
  refundedOrders: number;
}

/**
 * Tóm tắt phần Đơn của danh sách hoàn tiền của Sự kiện `eventId`: một câu đếm có `FILTER`. Số tiền phần 2 do bên gọi cộng
 * từ mục Cần xử lý. Người gọi đã kiểm Sự kiện thuộc BTC.
 */
export async function eventRefundSummaryOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  eventId: string,
  reviewOrderIds: readonly string[],
): Promise<EventRefundSummaryRow> {
  const [row] = await db
    .select({
      orders: sql<number>`count(*) FILTER (WHERE ${hasRefundLine(reviewOrderIds)})::int`.mapWith(Number),
      // `bigint`: tổng tiền một Sự kiện có thể vượt 2^31 đồng.
      paidAmount: sql<number>`COALESCE(SUM(${orders.paidAmount}) FILTER (WHERE ${partOne()}), 0)::bigint`.mapWith(Number),
      refundedOrders: sql<number>`count(*) FILTER (WHERE ${orders.status} = ${OrderStatus.REFUNDED})::int`.mapWith(Number),
    })
    .from(orders)
    .where(and(orgScope(scope)(orders), eq(orders.eventId, eventId)));
  return { orders: row?.orders ?? 0, paidAmount: row?.paidAmount ?? 0, refundedOrders: row?.refundedOrders ?? 0 };
}

/**
 * Một mục Cần xử lý của Đơn `orderId` (BTC `scope`) vừa đóng mà Đơn không đổi ("Đã hoàn tay"/"Bỏ qua" chỉ đóng mục), trong
 * `tx` của thao tác (`payment`): `event_orders_changed` của Sự kiện của Đơn (Tổng quan đếm mục mở, danh sách hoàn tiền
 * bớt dòng); Sự kiện đã hủy thì phát cả `order_changed` (Story 7.2: `refundPending` của Trang Đơn và Chi tiết Vé có thể
 * đổi, trang đang mở đổi ngay). Đơn không thuộc BTC → không phát gì.
 */
export async function notifyReviewItemClosed(
  tx: Tx,
  scope: EventOrdersScope,
  orderId: string,
): Promise<void> {
  const [order] = await tx
    .select(orderSignalColumns)
    .from(orders)
    .where(and(orgScope(scope)(orders), eq(orders.id, orderId)));
  if (!order) return;
  const event = await ticketEventById(tx, order.eventId);
  if (event?.status === EventStatus.CANCELLED) await notifyOrderChanged(tx, order);
  else await notifyEventOrdersChanged(tx, order);
}

const orderNotFound = () => new AppError(ErrorCode.ORDER_NOT_FOUND, 'Không tìm thấy Đơn này.');

/** `409 EVENT_NOT_CANCELLED` (danh sách hoàn tiền, CSV, "Đã hoàn tay" phần 1 trên Sự kiện chưa hủy). */
export const eventNotCancelled = () =>
  new AppError(ErrorCode.EVENT_NOT_CANCELLED, 'Sự kiện chưa hủy: chưa có danh sách hoàn tiền.');

const refundNotAllowed = () =>
  new AppError(
    ErrorCode.ORDER_REFUND_NOT_ALLOWED,
    'Đơn này không còn khoản tiền của Đơn để hoàn. Khoản tiền khác của Đơn đánh dấu ở mục Cần xử lý.',
  );

/**
 * "Đã hoàn tay" phần 1 của danh sách hoàn tiền (Story 7.2, AD-28, AD-31): Đơn `cancelled` có `paid_amount` > 0 của Sự kiện
 * đã hủy → `refunded` qua `OrderReviewDecisions.refund` (CAS, job Sheet, audit `order.refunded`, tín hiệu, cùng `tx`).
 */
@Injectable()
export class EventOrderRefunds {
  private readonly logger = new Logger('EventOrderRefunds');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OrderReviewDecisions) private readonly decisions: OrderReviewDecisions,
  ) {}

  /**
   * Đánh dấu Đơn `rawCode` (trim rồi viết hoa) của Sự kiện `eventId` đã hoàn tay (người làm `ctx.userId`). Thứ tự kiểm:
   * Sự kiện lạ, sai dạng hoặc của BTC khác → `404 EVENT_NOT_FOUND`; chưa hủy → `409 EVENT_NOT_CANCELLED`; mã sai dạng,
   * không có, hoặc Đơn của Sự kiện/BTC khác → `404 ORDER_NOT_FOUND`; Đơn đã `refunded` → `200` trạng thái hiện tại, không
   * ghi gì (gửi lại, hay hai tab bấm cùng lúc: Đơn khóa `FOR NO KEY UPDATE` nên bên sau thấy Đơn đã `refunded`); CAS thua
   * (Đơn không `cancelled`, không có `paid_amount` > 0) → `409 ORDER_REFUND_NOT_ALLOWED`. Mục Cần xử lý `open` của Đơn giữ
   * nguyên (dòng phần 2 còn). Log chỉ id, không Người mua.
   */
  async refund(ctx: AccessContext, eventId: string, rawCode: string): Promise<EventOrderRefundResult> {
    const event = await eventStateOfOrganization(this.db.orm, ctx, eventId);
    if (event.status !== EventStatus.CANCELLED) throw eventNotCancelled();
    const code = rawCode.trim().toUpperCase();
    if (!ORDER_CODE_PATTERN.test(code)) throw orderNotFound();
    // `refund` enqueue `sheet_row_changed` trong `tx`: queue phải sẵn sàng trước transaction.
    await this.decisions.ready();

    const { orderId, changed } = await this.db.transaction(async (tx) => {
      // `NO KEY UPDATE` (đúng khóa mà CAS lấy), không phải `UPDATE`: IPN đang ghi `payment_events` của Đơn giữ `KEY SHARE`
      // (khóa ngoại) rồi khóa Đơn trong `markPaid`; `FOR UPDATE` ở đây sẽ deadlock với nó.
      const [order] = await tx
        .select({ id: orders.id, status: orders.status })
        .from(orders)
        .where(and(orgScope(ctx)(orders), eq(orders.eventId, event.id), eq(orders.code, code)))
        .for('no key update');
      if (!order) throw orderNotFound();
      if (order.status === OrderStatus.REFUNDED) return { orderId: order.id, changed: false };
      const refunded = await this.decisions.refund(tx, {
        orderId: order.id,
        organizationId: ctx.organizationId,
        actorUserId: ctx.userId,
        eventId: event.id,
      });
      if (!refunded) throw refundNotAllowed();
      return { orderId: order.id, changed: true };
    });

    this.logger.log(
      { organizationId: ctx.organizationId, eventId: event.id, orderId, outcome: changed ? 'changed' : 'unchanged' },
      'Đã hoàn tay phần 1 của danh sách hoàn tiền',
    );
    return { code, status: OrderStatus.REFUNDED };
  }
}
