/*
 * Câu trạng thái Đơn phía Người mua (Story 3.7), dùng chung cho Trang Đơn (`order-view.tsx`), `order-card` của "Vé của
 * tôi" (Story 3.9) và Chi tiết Vé: một trạng thái chỉ có một câu ở mọi nơi. Hàm thuần, kiểm bằng Vitest môi trường
 * node.
 */

/**
 * Đơn hết hạn `sales_paused`: dịch vụ thanh toán của BTC tạm ngừng (Tingee từ chối tạo link), hoặc chốt link của E3-2
 * chặn (Sự kiện Kết thúc, Ẩn, bị khóa, đã hủy, hoặc BTC mất điều kiện bán Vé có phí). Sự kiện đã kết thúc thì Trang Đơn
 * hiện câu đã kết thúc thay câu này.
 */
export const SALES_PAUSED = 'Sự kiện tạm ngừng bán. Bạn thử lại sau nhé.';
/** Đơn `expired` (máy chủ báo): chỗ đã trả lại. */
export const HOLD_EXPIRED = 'Hết thời gian giữ chỗ. Chỗ đã được trả lại.';
/** `under_review`: mọi loại Cần xử lý cùng một câu (không lộ loại hay số tiền lệch). */
export const UNDER_REVIEW = 'BTC đang kiểm tra thanh toán';
/** `cancelled_by_organizer`. */
export const CANCELLED_BY_ORGANIZER = 'BTC đã hủy Đơn này. Liên hệ BTC để được hoàn tiền nếu bạn đã chuyển.';
/**
 * `event_cancelled` (Story 7.1): câu chung cho Đơn và Vé của Sự kiện đã hủy. Thẻ Đơn ở "Vé của tôi" chỉ ghi câu này
 * (không biết tiền đã về hay chưa); Trang Đơn và Chi tiết Vé thêm `REFUND_CONTACT` khi đã có tiền về
 * (`eventCancelledText`).
 */
export const EVENT_CANCELLED = 'Sự kiện đã hủy.';
/** Thêm sau `EVENT_CANCELLED` chỉ khi Người mua đã có tiền về: hứa hoàn tiền cho Đơn chưa trả là sai. */
export const REFUND_CONTACT = 'BTC sẽ liên hệ hoàn tiền.';
/**
 * Câu `event_cancelled` theo tiền đã về: Trang Đơn dùng `BuyerOrderView.moneyReceived`, Chi tiết Vé dùng tổng Đơn > 0
 * (Đơn 0đ không có câu hoàn tiền).
 */
export const eventCancelledText = (moneyReceived: boolean): string =>
  moneyReceived ? `${EVENT_CANCELLED} ${REFUND_CONTACT}` : EVENT_CANCELLED;
/** `buyerStatus` lạ (máy chủ mới hơn bản web): trạng thái an toàn, không bao giờ trống hay kẹt. */
export const UNKNOWN_STATUS = 'Chúng tôi đang cập nhật trạng thái Đơn.';
/**
 * Đơn chưa trả (`awaiting_payment`/`confirming`/`expired`) mà Sự kiện đã kết thúc (E3-2): không màn thanh toán, không
 * "Thử lại", không "Mua lại"; kèm liên hệ BTC.
 */
export const EVENT_ENDED_UNPAID = 'Sự kiện đã kết thúc. Đơn này không thanh toán được nữa.';
/** Đồng hồ Giữ chỗ về 0 (hoặc máy chủ báo `confirming`) mà Đơn có link vẫn chờ: không tự hiện Hết hạn. */
export const CONFIRMING_PAYMENT = 'Đang xác nhận thanh toán';
