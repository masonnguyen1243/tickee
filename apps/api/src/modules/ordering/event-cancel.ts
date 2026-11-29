import { OrderCancelReason, OrderStatus } from '@tickee/contracts';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { ordersWithTickets } from '../ticketing/index.js';
import { releaseOrdersHeld } from './inventory.service.js';
import type { OrderReviewItemReader } from './review-items-port.js';
import { orders } from './schema.js';

/*
 * Phần Đơn của "Hủy Sự kiện" (Story 7.1, FR-33, AD-3): hủy Đơn của Sự kiện trong `tx` của `flows.cancelEvent`; luật
 * "Đơn nhận email hủy" (Quyết định 4 của spec 7.1, `cancelEmailEligibilityOf`) dùng chung cho job gốc
 * `ordering.event-cancelled` và handler email `event_cancelled`. Số Người mua của `GET …/cancel-preview`
 * (`cancelEmailBuyerCountOf`) không gọi luật đó: đếm `user_id` khác nhau của Đơn `paid`/`review`, tập này trùng tập nhận
 * email lúc hủy.
 */

/** Sự kiện và BTC sở hữu nó (thao tác của thành viên BTC: mọi CAS có cả `organization_id` lẫn `event_id`). */
export interface EventOrdersCancelScope {
  organizationId: string;
  eventId: string;
}

/** Trạng thái Đơn mà lệnh hủy Sự kiện chuyển sang `cancelled` (`event_cancelled`) mà không nhả chỗ. */
const SETTLED_STATUSES = [OrderStatus.PAID, OrderStatus.REVIEW];

/**
 * Hủy Đơn của Sự kiện `eventId` (BTC `organizationId`) trong `tx` của `flows.cancelEvent`, sau khi đã khóa dòng Sự kiện
 * `FOR UPDATE` (thứ tự khóa Sự kiện → Đơn → tồn kho theo id, như `markPaid`):
 * - `pending` → `cancelled`, `cancel_reason = 'event_cancelled'` (CHECK `orders_cancel_reason_check` buộc có lý do), rồi
 *   nhả `held` của các Đơn đó (`releaseOrdersHeld`);
 * - `paid`, `review` → `cancelled` (`event_cancelled`), giữ nguyên `paid_*` và tồn kho (Vé đã bán giữ suất);
 * - `expired`, `cancelled`, `refunded` giữ nguyên.
 * Mỗi nhóm một câu CAS có `organization_id`, `event_id` và trạng thái nguồn. Không phát tín hiệu, không enqueue, không
 * audit: bên gọi làm (một job gốc cho cả Sự kiện thay vì enqueue từng Đơn trong `tx`). Trả id các Đơn vừa đổi.
 */
export async function cancelOrdersOfEvent(tx: Tx, scope: EventOrdersCancelScope): Promise<string[]> {
  const ofEvent = and(eq(orders.organizationId, scope.organizationId), eq(orders.eventId, scope.eventId));
  const cancelled = { status: OrderStatus.CANCELLED, cancelReason: OrderCancelReason.EVENT_CANCELLED };
  const pending = await tx
    .update(orders)
    .set(cancelled)
    .where(and(ofEvent, eq(orders.status, OrderStatus.PENDING)))
    .returning({ id: orders.id });
  await releaseOrdersHeld(
    tx,
    pending.map((row) => row.id),
  );
  const settled = await tx
    .update(orders)
    .set(cancelled)
    .where(and(ofEvent, inArray(orders.status, SETTLED_STATUSES)))
    .returning({ id: orders.id });
  return [...pending, ...settled].map((row) => row.id);
}

/** Phần của Đơn mà luật nhận email hủy xét (không có PII). */
export interface CancelEmailOrderFacts {
  id: string;
  paidAt: Date | null;
  paidAmount: number | null;
}

/** Đơn thuộc diện nhận email hủy và loại nội dung (Quyết định 4 của spec 7.1). */
export interface CancelEmailEligibility {
  /** Đơn từng có Vé: có `paid_at` (gồm Đơn 0đ) hoặc có dòng `tickets` (Vé đã hủy vẫn tính). */
  hadTickets: boolean;
  /** Đơn có tiền về: `paid_amount` > 0, hoặc có `review_item` (Đơn `review` không ghi `paid_amount`, AD-28). */
  moneyReceived: boolean;
}

/**
 * Luật nhận email hủy cho các Đơn `cancel_reason = 'event_cancelled'` (bên gọi đã lọc): Đơn từng có Vé hoặc có tiền về.
 * Hai câu theo lô (Vé của `ticketing`, mục Cần xử lý qua cổng `ORDER_REVIEW_ITEMS` của `payment`), không theo từng Đơn.
 * Trả Map id Đơn → điều kiện; Đơn không thuộc diện nhận không có trong Map. Danh sách rỗng → không truy vấn.
 */
export async function cancelEmailEligibilityOf(
  db: DbExecutor,
  reviewItems: OrderReviewItemReader,
  facts: readonly CancelEmailOrderFacts[],
): Promise<Map<string, CancelEmailEligibility>> {
  if (facts.length === 0) return new Map();
  const ids = facts.map((order) => order.id);
  const [withTickets, withReviewItems] = await Promise.all([
    ordersWithTickets(db, ids),
    reviewItems.ordersWithReviewItems(db, ids),
  ]);
  const eligible = new Map<string, CancelEmailEligibility>();
  for (const order of facts) {
    const hadTickets = order.paidAt !== null || withTickets.has(order.id);
    const moneyReceived = (order.paidAmount ?? 0) > 0 || withReviewItems.has(order.id);
    if (hadTickets || moneyReceived) eligible.set(order.id, { hadTickets, moneyReceived });
  }
  return eligible;
}

/**
 * Số Người mua sẽ nhận email hủy nếu hủy Sự kiện `eventId` lúc này (`GET …/cancel-preview`, Story 7.1): số `user_id`
 * khác nhau của Đơn `paid` (từng có Vé, kể cả Đơn 0đ) và Đơn `review` (có tiền về: Đơn chỉ vào `review` cùng `tx` với
 * một `review_item`, `markPaid`). Đơn `pending` chưa có Vé hay tiền về; Đơn `expired`/`cancelled`/`refunded` không bị lệnh
 * hủy đổi. Chỉ đọc, không khóa. Người gọi đã kiểm Sự kiện thuộc BTC.
 */
export async function cancelEmailBuyerCountOf(db: DbExecutor, scope: EventOrdersCancelScope): Promise<number> {
  const [row] = await db
    .select({ buyers: sql<number>`count(DISTINCT ${orders.userId})::int`.mapWith(Number) })
    .from(orders)
    .where(
      and(
        eq(orders.organizationId, scope.organizationId),
        eq(orders.eventId, scope.eventId),
        inArray(orders.status, SETTLED_STATUSES),
      ),
    );
  return row?.buyers ?? 0;
}
