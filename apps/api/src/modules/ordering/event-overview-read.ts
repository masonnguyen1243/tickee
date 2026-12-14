import { OrderStatus, type OrderCancelReason } from '@tickee/contracts';
import { and, desc, eq, gt, inArray, isNotNull, sql, type Column, type SQL } from 'drizzle-orm';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import type { DbExecutor } from '../../platform/db/index.js';
import { orderItems, orders } from './schema.js';

/*
 * Read model của Đơn cho màn BTC: Tổng quan Sự kiện (Story 3.11, AD-33; `reporting` đọc qua các hàm này, xuất từ
 * `index.ts`, không join bảng `orders`/`order_items`), hàng Cần xử lý (Story 4.3, `reviewOrdersOf`) và số Đơn đang chờ
 * thanh toán của `Dialog` "Kết thúc" (E3-2, `flows`). Như `paidBuyerCount`: hàm query thay cho view `ordering_read_*`,
 * nên đổi cột chỉ sửa ở đây. Mọi hàm lọc `organization_id` (`orgScope`); hàm theo Sự kiện lọc thêm `event_id` (người
 * gọi đã kiểm Sự kiện thuộc BTC). Chỉ đọc bản chụp trên Đơn (tên Người mua, tổng tiền, tiền đã nhận), không bao giờ trả
 * email hay SĐT.
 */

/** Phạm vi BTC của người xem. */
export type EventOrdersScope = Pick<AccessContext, 'organizationId'>;

/**
 * Doanh thu của Sự kiện: tổng `paid_amount` (tiền đã nhận) của các Đơn `paid` và số Đơn đó (tính cả Đơn 0đ,
 * `paid_amount` 0). Story 6.2: Đơn duyệt tay lệch tiền (Đơn 300.000đ, nhận 250.000đ) tính 250.000đ, khớp danh sách hoàn
 * tiền AD-28.
 */
export interface EventRevenue {
  amount: number;
  paidOrders: number;
}

/**
 * Doanh thu của Sự kiện (Đơn `paid`); chưa có Đơn nào → `{ amount: 0, paidOrders: 0 }`. CHECK `orders_paid_check` bảo
 * đảm Đơn `paid` luôn có `paid_amount`.
 */
export async function eventRevenueOf(db: DbExecutor, scope: EventOrdersScope, eventId: string): Promise<EventRevenue> {
  const [row] = await db
    .select({
      // `bigint`: doanh thu một Sự kiện có thể vượt 2^31 đồng.
      amount: sql<number>`COALESCE(SUM(${orders.paidAmount}), 0)::bigint`.mapWith(Number),
      paidOrders: sql<number>`count(*)::int`.mapWith(Number),
    })
    .from(orders)
    .where(and(orgScope(scope)(orders), eq(orders.eventId, eventId), eq(orders.status, OrderStatus.PAID)));
  return { amount: row?.amount ?? 0, paidOrders: row?.paidOrders ?? 0 };
}

/**
 * Bản theo lô của `eventRevenueOf` (số liệu bán trên thẻ danh sách Sự kiện, 14/12/2026): doanh thu của từng Sự kiện trong
 * `eventIds`, một truy vấn `GROUP BY event_id`. Sự kiện chưa có Đơn `paid` không có trong Map (người gọi điền 0). Danh
 * sách rỗng → không chạm DB.
 */
export async function eventRevenuesOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  eventIds: readonly string[],
): Promise<Map<string, EventRevenue>> {
  if (eventIds.length === 0) return new Map();
  const rows = await db
    .select({
      eventId: orders.eventId,
      amount: sql<number>`COALESCE(SUM(${orders.paidAmount}), 0)::bigint`.mapWith(Number),
      paidOrders: sql<number>`count(*)::int`.mapWith(Number),
    })
    .from(orders)
    .where(and(orgScope(scope)(orders), inArray(orders.eventId, [...eventIds]), eq(orders.status, OrderStatus.PAID)))
    .groupBy(orders.eventId);
  return new Map(rows.map(({ eventId, ...revenue }) => [eventId, revenue]));
}

/** Một Đơn gần đây: `id` nội bộ chỉ để `reporting` tra mục Cần xử lý, không bao giờ ra response. */
export interface RecentOrderRow {
  id: string;
  code: string;
  buyerName: string;
  /** Tổng `quantity` các dòng của Đơn. */
  ticketCount: number;
  totalAmount: number;
  status: OrderStatus;
  createdAt: Date;
}

/**
 * `limit` Đơn mới nhất của Sự kiện ở mọi trạng thái, xếp theo `created_at` rồi `id`, giảm dần (index
 * `orders_event_id_created_at_idx`), kèm tổng số Vé. Hai câu: Đơn trước, rồi số Vé của đúng các Đơn đó (không gom dòng
 * của mọi Đơn của Sự kiện).
 */
export async function recentOrdersOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  eventId: string,
  limit: number,
): Promise<RecentOrderRow[]> {
  const rows = await db
    .select({
      id: orders.id,
      code: orders.code,
      buyerName: orders.buyerName,
      totalAmount: orders.totalAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(and(orgScope(scope)(orders), eq(orders.eventId, eventId)))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const ticketsOf = await ticketCountsOf(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({ ...r, ticketCount: ticketsOf.get(r.id) ?? 0 }));
}

/**
 * Đơn của một mục Cần xử lý (Story 4.3): `id` nội bộ và `eventId` chỉ để `reporting` ghép, không ra response.
 * `cancelReason` (Story 4.4): lý do hủy khi Đơn `cancelled`/`refunded`, để tính thao tác được phép trên mục.
 */
export interface ReviewOrderRow extends RecentOrderRow {
  eventId: string;
  cancelReason: OrderCancelReason | null;
}

/**
 * Biểu thức SQL ra id Sự kiện của Đơn `orderId` (`NULL` khi `orderId` `NULL` hoặc không có Đơn): cho `eventScope` trên
 * bảng nối qua Đơn mà không có cột `event_id` (vd. `review_items` của `payment`, AD-13). Truy vấn con tương quan trên
 * khóa chính của `orders`.
 */
export const eventIdOfOrder = (orderId: Column | SQL): SQL =>
  sql`(SELECT ${orders.eventId} FROM ${orders} WHERE ${orders.id} = ${orderId})`;

/**
 * Bản theo lô cho hàng và `Sheet` Cần xử lý (Story 4.3): Đơn của BTC theo danh sách id, kèm Sự kiện và tổng số Vé, theo id
 * Đơn. Lọc `orgScope` (id của BTC khác, trùng hay không có thì không có trong kết quả). Hai câu như `recentOrdersOf`:
 * Đơn trước, rồi số Vé của đúng các Đơn đó. Danh sách rỗng → không chạm DB.
 */
export async function reviewOrdersOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  orderIds: readonly string[],
): Promise<Map<string, ReviewOrderRow>> {
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: orders.id,
      code: orders.code,
      buyerName: orders.buyerName,
      totalAmount: orders.totalAmount,
      status: orders.status,
      cancelReason: orders.cancelReason,
      eventId: orders.eventId,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(and(orgScope(scope)(orders), inArray(orders.id, ids)));
  if (rows.length === 0) return new Map();
  const ticketsOf = await ticketCountsOf(
    db,
    rows.map((r) => r.id),
  );
  return new Map(rows.map((r) => [r.id, { ...r, ticketCount: ticketsOf.get(r.id) ?? 0 }]));
}

/** Tổng `quantity` các dòng của từng Đơn trong `orderIds` (Đơn không có dòng nào không có trong kết quả). */
async function ticketCountsOf(db: DbExecutor, orderIds: string[]): Promise<Map<string, number>> {
  const counts = await db
    .select({ orderId: orderItems.orderId, tickets: sql<number>`SUM(${orderItems.quantity})::int`.mapWith(Number) })
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds))
    .groupBy(orderItems.orderId);
  return new Map(counts.map((c) => [c.orderId, c.tickets]));
}

/**
 * Số Đơn đang chờ thanh toán của Sự kiện (E3-2, `Dialog` "Kết thúc"): Đơn `pending` đã có link thanh toán và còn hạn
 * (`expires_at` > `now()` của DB). Người mua của các Đơn này có thể đang ở trang thanh toán Tingee. Đơn chưa có link,
 * link đã quá `expires_at` hay Đơn đã rời `pending` không tính.
 */
export async function pendingPaymentCountOf(db: DbExecutor, scope: EventOrdersScope, eventId: string): Promise<number> {
  const [row] = await db
    .select({ orders: sql<number>`count(*)::int`.mapWith(Number) })
    .from(orders)
    .where(
      and(
        orgScope(scope)(orders),
        eq(orders.eventId, eventId),
        eq(orders.status, OrderStatus.PENDING),
        isNotNull(orders.paymentLink),
        gt(orders.expiresAt, sql`now()`),
      ),
    );
  return row?.orders ?? 0;
}
