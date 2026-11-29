import { Global, Module } from '@nestjs/common';
import { ReviewItemResolution, ReviewItemStatus } from '@tickee/contracts';
import { and, eq, inArray } from 'drizzle-orm';
import type { DbExecutor } from '../../platform/db/index.js';
import { ORDER_REVIEW_ITEMS, type OrderReviewItemReader } from '../ordering/index.js';
import { reviewItems } from './schema.js';

/*
 * Cài đặt cổng `ORDER_REVIEW_ITEMS` mà `ordering` khai báo (Story 7.1): `payment` sở hữu `review_items`, `ordering` không
 * được đọc bảng này (AD-10). Đọc theo lô id Đơn, mọi loại và mọi trạng thái mục (mục đã đóng vẫn là bằng chứng tiền đã về);
 * riêng `ordersWithOpenReviewItems` / `ordersWithRefundedReviewItems` (Story 7.2) chỉ xét mục `open` / mục đã hoàn.
 */

/** Id các Đơn trong `orderIds` có ít nhất một `review_item`; rỗng → không truy vấn. Quét theo `review_items_order_id_idx`. */
export async function ordersWithReviewItems(db: DbExecutor, orderIds: readonly string[]): Promise<ReadonlySet<string>> {
  if (orderIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ orderId: reviewItems.orderId })
    .from(reviewItems)
    .where(inArray(reviewItems.orderId, [...orderIds]));
  return new Set(rows.flatMap((row) => (row.orderId ? [row.orderId] : [])));
}

/**
 * Id các Đơn trong `orderIds` còn ít nhất một mục `open` (mọi loại; Story 7.2, `refundPending`); rỗng → không truy vấn.
 * Quét theo `review_items_order_id_idx`.
 */
export async function ordersWithOpenReviewItems(
  db: DbExecutor,
  orderIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (orderIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ orderId: reviewItems.orderId })
    .from(reviewItems)
    .where(and(inArray(reviewItems.orderId, [...orderIds]), eq(reviewItems.status, ReviewItemStatus.OPEN)));
  return new Set(rows.flatMap((row) => (row.orderId ? [row.orderId] : [])));
}

/**
 * Id các Đơn trong `orderIds` có ít nhất một mục đã đóng với kết quả `refunded` (Story 7.2, `refundRecorded`); rỗng →
 * không truy vấn. Quét theo `review_items_order_id_idx`.
 */
export async function ordersWithRefundedReviewItems(
  db: DbExecutor,
  orderIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (orderIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ orderId: reviewItems.orderId })
    .from(reviewItems)
    .where(
      and(
        inArray(reviewItems.orderId, [...orderIds]),
        eq(reviewItems.status, ReviewItemStatus.RESOLVED),
        eq(reviewItems.resolution, ReviewItemResolution.REFUNDED),
      ),
    );
  return new Set(rows.flatMap((row) => (row.orderId ? [row.orderId] : [])));
}

export const orderReviewItemReader: OrderReviewItemReader = {
  ordersWithReviewItems,
  ordersWithOpenReviewItems,
  ordersWithRefundedReviewItems,
};

/**
 * Xuất cổng toàn cục (`@Global()`), như cổng CTV của `checkin`: `OrderingModule` (api, `BuyerOrderView.moneyReceived`) và
 * `OrderingJobsModule` (worker, email hủy và job gốc sau khi hủy Sự kiện) inject được mà không import `payment`. Nạp qua
 * `PaymentProcessingModule`, nên có ở cả vai api (`PaymentModule`) lẫn worker (`PaymentJobsModule`).
 */
@Global()
@Module({
  providers: [{ provide: ORDER_REVIEW_ITEMS, useValue: orderReviewItemReader }],
  exports: [ORDER_REVIEW_ITEMS],
})
export class OrderReviewItemsModule {}
