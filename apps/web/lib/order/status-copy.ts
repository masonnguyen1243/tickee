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
 * (không biết tiền đã về hay chưa); Trang Đơn và Chi tiết Vé thêm câu hoàn tiền khi đã có tiền về
 * (`eventCancelledText`).
 */
export const EVENT_CANCELLED = 'Sự kiện đã hủy.';
/**
 * Thêm sau `EVENT_CANCELLED` khi Người mua đã có tiền về và BTC còn khoản phải hoàn (`refundPending`): hứa hoàn tiền cho
 * Đơn chưa trả là sai.
 */
export const REFUND_CONTACT = 'BTC sẽ liên hệ hoàn tiền.';
/**
 * Thêm sau `EVENT_CANCELLED` khi đã có tiền về, Đơn hết dòng trong danh sách hoàn tiền và BTC đã ghi nhận hoàn thật
 * (`refundRecorded`: Đơn `refunded` hoặc có mục "Đã hoàn tay", Story 7.2). Cùng câu với email hủy dựng sau khi hoàn.
 */
export const REFUND_RECORDED = 'BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.';
/**
 * Thêm sau `EVENT_CANCELLED` khi đã có tiền về, Đơn hết dòng mà chỉ vì BTC "Bỏ qua" (không ghi nhận hoàn khoản nào;
 * Story 7.2, quyết định sau review). Cùng câu với email hủy.
 */
export const REFUND_QUESTION = 'Có thắc mắc về khoản đã trả, liên hệ BTC.';
/**
 * Câu `event_cancelled` theo tiền đã về và trạng thái hoàn tiền: chưa có tiền về → `EVENT_CANCELLED`; còn khoản phải hoàn
 * (`refundPending`) → thêm `REFUND_CONTACT`; hết dòng mà đã hoàn thật (`refundRecorded`) → thêm `REFUND_RECORDED`; hết
 * dòng chỉ vì "Bỏ qua" → thêm `REFUND_QUESTION`. Trang Đơn dùng các trường của `BuyerOrderView`; Chi tiết Vé coi tổng Đơn
 * > 0, `refundPending` hay `refundRecorded` là đã có tiền về (Đơn 0đ có khoản tiền lạc vẫn có câu hoàn tiền).
 */
export const eventCancelledText = ({
  moneyReceived,
  refundPending,
  refundRecorded,
}: {
  moneyReceived: boolean;
  refundPending: boolean;
  refundRecorded: boolean;
}): string => {
  if (!moneyReceived) return EVENT_CANCELLED;
  if (refundPending) return `${EVENT_CANCELLED} ${REFUND_CONTACT}`;
  return `${EVENT_CANCELLED} ${refundRecorded ? REFUND_RECORDED : REFUND_QUESTION}`;
};
/** `buyerStatus` lạ (máy chủ mới hơn bản web): trạng thái an toàn, không bao giờ trống hay kẹt. */
export const UNKNOWN_STATUS = 'Chúng tôi đang cập nhật trạng thái Đơn.';
/**
 * Đơn chưa trả (`awaiting_payment`/`confirming`/`expired`) mà Sự kiện đã kết thúc (E3-2): không màn thanh toán, không
 * "Thử lại", không "Mua lại"; kèm liên hệ BTC.
 */
export const EVENT_ENDED_UNPAID = 'Sự kiện đã kết thúc. Đơn này không thanh toán được nữa.';
/** Đồng hồ Giữ chỗ về 0 (hoặc máy chủ báo `confirming`) mà Đơn có link vẫn chờ: không tự hiện Hết hạn. */
export const CONFIRMING_PAYMENT = 'Đang xác nhận thanh toán';
