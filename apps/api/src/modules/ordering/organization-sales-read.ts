import { EVENT_TIME_ZONE, OrderStatus } from '@tickee/contracts';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { orgScope } from '../../platform/access/index.js';
import type { DbExecutor } from '../../platform/db/index.js';
import type { EventOrdersScope } from './event-overview-read.js';
import { orderItems, orders } from './schema.js';

/*
 * Read model của dashboard cấp BTC: `reporting` đọc qua các hàm này (xuất từ `index.ts`), không join `orders` /
 * `order_items`. Mọi hàm lọc `organization_id` (`orgScope`). Số bán chỉ tính Đơn đang `paid`, theo lúc thanh toán
 * (`paid_at`), trong khoảng nửa mở `[from, to)`; tiền là tiền đã nhận (`paid_amount`, như `eventRevenueOf`). Không trả
 * email hay SĐT. Số câu truy vấn cố định, không theo số Đơn hay số Sự kiện.
 */

/** Khoảng thời gian nửa mở `[from, to)`. */
export interface SalesRange {
  from: Date;
  to: Date;
}

/** Số bán: tiền đã nhận, số Đơn `paid` (cả Đơn 0đ) và tổng số Vé của các Đơn đó. */
export interface SalesTotals {
  revenue: number;
  paidOrders: number;
  ticketsSold: number;
}

/** Đơn `paid` của BTC có `paid_at` trong khoảng. */
const paidIn = (scope: EventOrdersScope, range: SalesRange) =>
  and(
    orgScope(scope)(orders),
    eq(orders.status, OrderStatus.PAID),
    gte(orders.paidAt, range.from),
    lt(orders.paidAt, range.to),
  );

/** Số Vé của một Đơn (tổng `quantity` các dòng), để cộng cùng câu với tiền mà không nhân dòng. */
const ticketsOfOrder = sql<number>`(SELECT COALESCE(SUM(${orderItems.quantity}), 0) FROM ${orderItems} WHERE ${orderItems.orderId} = ${orders.id})`;

const salesColumns = {
  // `bigint`: doanh thu có thể vượt 2^31 đồng.
  revenue: sql<number>`COALESCE(SUM(${orders.paidAmount}), 0)::bigint`.mapWith(Number),
  paidOrders: sql<number>`count(*)::int`.mapWith(Number),
  ticketsSold: sql<number>`COALESCE(SUM(${ticketsOfOrder}), 0)::int`.mapWith(Number),
};

/** Số bán của BTC trong khoảng; không có Đơn nào → mọi số bằng 0. */
export async function organizationSalesOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  range: SalesRange,
): Promise<SalesTotals> {
  const [row] = await db.select(salesColumns).from(orders).where(paidIn(scope, range));
  return row ?? { revenue: 0, paidOrders: 0, ticketsSold: 0 };
}

/** Số bán của một ngày theo giờ Việt Nam (`YYYY-MM-DD`). */
export interface DailySalesRow extends SalesTotals {
  date: string;
}

/**
 * Ngày theo giờ Việt Nam của `paid_at`. Tên múi giờ chèn thẳng vào câu (hằng của contracts, không phải dữ liệu người
 * dùng): là tham số thì biểu thức ở SELECT và GROUP BY mang hai tham số khác nhau, Postgres coi là hai biểu thức.
 */
const paidDay = sql<string>`to_char(${orders.paidAt} AT TIME ZONE ${sql.raw(`'${EVENT_TIME_ZONE}'`)}, 'YYYY-MM-DD')`;

/** Số bán theo từng ngày (giờ Việt Nam) trong khoảng, ngày cũ trước; ngày không có Đơn `paid` không có dòng. */
export async function organizationDailySalesOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  range: SalesRange,
): Promise<DailySalesRow[]> {
  return db
    .select({ date: paidDay, ...salesColumns })
    .from(orders)
    .where(paidIn(scope, range))
    .groupBy(paidDay)
    .orderBy(paidDay);
}

/** Số bán của một Sự kiện trong khoảng. */
export interface EventSalesRow extends SalesTotals {
  eventId: string;
}

/** `limit` Sự kiện có tiền đã nhận cao nhất trong khoảng (rồi số Đơn, rồi id Sự kiện). */
export async function organizationTopEventsOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  range: SalesRange,
  limit: number,
): Promise<EventSalesRow[]> {
  return db
    .select({ eventId: orders.eventId, ...salesColumns })
    .from(orders)
    .where(paidIn(scope, range))
    .groupBy(orders.eventId)
    .orderBy(desc(salesColumns.revenue), desc(salesColumns.paidOrders), orders.eventId)
    .limit(limit);
}

/** Số Đơn `pending` của BTC lúc đọc. */
export async function organizationPendingOrderCountOf(db: DbExecutor, scope: EventOrdersScope): Promise<number> {
  const [row] = await db
    .select({ orders: sql<number>`count(*)::int`.mapWith(Number) })
    .from(orders)
    .where(and(orgScope(scope)(orders), eq(orders.status, OrderStatus.PENDING)));
  return row?.orders ?? 0;
}

/** Một Đơn gần đây của BTC. */
export interface OrganizationRecentOrderRow {
  code: string;
  eventId: string;
  buyerName: string;
  ticketCount: number;
  totalAmount: number;
  status: OrderStatus;
  createdAt: Date;
}

/** `limit` Đơn mới nhất của BTC ở mọi trạng thái (`created_at` rồi `id`, giảm dần), kèm tổng số Vé. Một câu. */
export async function organizationRecentOrdersOf(
  db: DbExecutor,
  scope: EventOrdersScope,
  limit: number,
): Promise<OrganizationRecentOrderRow[]> {
  return db
    .select({
      code: orders.code,
      eventId: orders.eventId,
      buyerName: orders.buyerName,
      ticketCount: sql<number>`${ticketsOfOrder}::int`.mapWith(Number),
      totalAmount: orders.totalAmount,
      status: orders.status,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(orgScope(scope)(orders))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit);
}
