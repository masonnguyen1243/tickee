import type { DbExecutor } from '../../platform/db/index.js';

/*
 * Cổng đọc mục Cần xử lý của Đơn (Story 7.1). "Đơn có tiền về" gồm cả Đơn `review` (không ghi `paid_amount`, AD-28) và
 * Đơn có tiền về sau khi Sự kiện bị hủy: chỉ `review_items` biết. `payment` sở hữu bảng đó và phụ thuộc `ordering` (AD-10:
 * `payment → ordering`, không có chiều ngược), nên `ordering` khai báo cổng ở đây và `payment` cài đặt, xuất toàn cục
 * (`payment/order-review-items.ts`), như `CHECKER_ACCESS_RESOLVER` của `platform/access`. Người dùng:
 * `BuyerOrderView.moneyReceived`, người nhận và nội dung email hủy (`event_cancelled`); Story 7.2: `refundPending` của
 * Trang Đơn, Chi tiết Vé và email hủy (Đơn còn mục `open`).
 */

/** Token DI của cổng `OrderReviewItemReader`. */
export const ORDER_REVIEW_ITEMS = Symbol('ORDER_REVIEW_ITEMS');

export interface OrderReviewItemReader {
  /**
   * Id các Đơn trong `orderIds` có ít nhất một `review_item` (mọi loại, mọi trạng thái mục). Danh sách rỗng → không truy
   * vấn. Đọc bằng `db` của bên gọi (trong hay ngoài transaction).
   */
  ordersWithReviewItems(db: DbExecutor, orderIds: readonly string[]): Promise<ReadonlySet<string>>;
  /**
   * Id các Đơn trong `orderIds` còn ít nhất một mục Cần xử lý `open` (mọi loại): Đơn còn dòng phần 2 trong danh sách hoàn
   * tiền (Story 7.2, `refundPending`). Danh sách rỗng → không truy vấn. Đọc bằng `db` của bên gọi.
   */
  ordersWithOpenReviewItems(db: DbExecutor, orderIds: readonly string[]): Promise<ReadonlySet<string>>;
  /**
   * Id các Đơn trong `orderIds` có ít nhất một mục Cần xử lý đã đóng với kết quả `refunded` ("Đã hoàn tay"; "Bỏ qua" không
   * tính): BTC đã ghi nhận hoàn thật một khoản (Story 7.2, `refundRecorded`). Danh sách rỗng → không truy vấn.
   */
  ordersWithRefundedReviewItems(db: DbExecutor, orderIds: readonly string[]): Promise<ReadonlySet<string>>;
}
