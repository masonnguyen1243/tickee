import { OrderStatus } from '@tickee/contracts';
import type { DbExecutor } from '../../platform/db/index.js';
import type { OrderReviewItemReader } from './review-items-port.js';

/*
 * Luật "Đơn còn dòng trong danh sách hoàn tiền" và "BTC đã ghi nhận hoàn" (Story 7.2, AD-28), tách khỏi
 * `event-refunds.ts` để Trang Đơn, "Vé của tôi" và handler email hủy dùng mà không kéo theo `OrderReviewDecisions`
 * (tránh vòng import với `buyer-email-jobs.ts`).
 */

/**
 * Số tiền dòng phần 1 của Đơn: `paid_amount` khi > 0 và Đơn chưa `refunded`; còn lại `null` (Đơn 0đ, Đơn chưa ghi nhận
 * tiền, Đơn đã hoàn). Một luật cho danh sách, CSV, `refundPending` của Người mua và email hủy.
 */
export function refundablePaidAmount(order: { status: OrderStatus; paidAmount: number | null }): number | null {
  return order.status !== OrderStatus.REFUNDED && order.paidAmount !== null && order.paidAmount > 0
    ? order.paidAmount
    : null;
}

/** Phần của Đơn mà luật hoàn tiền xét (không có PII). */
export interface RefundOrderFacts {
  id: string;
  status: OrderStatus;
  paidAmount: number | null;
}

/** Trạng thái hoàn tiền phía Người mua của một Đơn thuộc Sự kiện đã hủy (`BuyerOrderView`, `MyTicketDetail`, email hủy). */
export interface RefundState {
  /** Đơn còn ít nhất một dòng trong danh sách hoàn tiền của BTC. */
  refundPending: boolean;
  /** BTC đã ghi nhận hoàn thật: Đơn `refunded`, hoặc có mục Cần xử lý đóng với kết quả `refunded` ("Bỏ qua" không tính). */
  refundRecorded: boolean;
}

/** Sự kiện chưa hủy: không có danh sách hoàn tiền. */
export const NO_REFUND_STATE: RefundState = { refundPending: false, refundRecorded: false };

/**
 * `RefundState` của Đơn `order` thuộc một Sự kiện đã hủy (bên gọi đã kiểm; Sự kiện chưa hủy dùng `NO_REFUND_STATE`):
 * - `refundPending`: dòng phần 1 (`refundablePaidAmount`), hoặc mục `open` (cổng `ORDER_REVIEW_ITEMS`, chỉ hỏi khi phần 1
 *   chưa trả lời);
 * - `refundRecorded`: Đơn `refunded`, hoặc mục đã hoàn (chỉ hỏi cổng khi trạng thái Đơn chưa trả lời).
 * Tối đa hai câu theo id Đơn. Trang Đơn, Chi tiết Vé và câu hoàn tiền của email hủy dựng từ đây (Story 7.2).
 */
export async function refundStateOf(
  db: DbExecutor,
  reviewItems: OrderReviewItemReader,
  order: RefundOrderFacts,
): Promise<RefundState> {
  const [refundPending, refundRecorded] = await Promise.all([
    refundablePaidAmount(order) !== null ||
      reviewItems.ordersWithOpenReviewItems(db, [order.id]).then((ids) => ids.has(order.id)),
    order.status === OrderStatus.REFUNDED ||
      reviewItems.ordersWithRefundedReviewItems(db, [order.id]).then((ids) => ids.has(order.id)),
  ]);
  return { refundPending, refundRecorded };
}
