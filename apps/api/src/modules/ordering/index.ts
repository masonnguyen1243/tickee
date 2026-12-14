// Mô-đun `ordering`: API công khai cho mô-đun khác chỉ xuất từ file này (AD-10).
export { type OrderingJobsConfig } from './buyer-email-jobs.js';
// Tra tay (Story 5.5): id Đơn của Sự kiện khớp SĐT/email Người mua (`flows`).
export { orderIdsByBuyerContact, type BuyerContactScope } from './buyer-contact-read.js';
export { enqueueEventChangeEmail, EventChangeEmailQueues, paidBuyerCount } from './event-change-email-jobs.js';
// Hủy Sự kiện (Story 7.1, `flows.cancelEvent`): hủy Đơn trong `tx`, tín hiệu cho mọi Đơn của Sự kiện, job gốc fan-out
// email và Google Sheets, số Người mua nhận email cho `cancel-preview`; cổng mục Cần xử lý mà `payment` cài đặt.
export { cancelEmailBuyerCountOf, cancelOrdersOfEvent, type EventOrdersCancelScope } from './event-cancel.js';
export { enqueueEventCancelled, EventCancelledQueues } from './event-cancelled-jobs.js';
// Danh sách hoàn tiền (Story 7.2): trang Đơn có dòng và tóm tắt (`reporting`), luật dòng phần 1, tín hiệu khi mục Cần xử
// lý của Đơn vừa đóng (`payment`).
export {
  eventNotCancelled,
  eventRefundOrdersPageOf,
  eventRefundSummaryOf,
  notifyReviewItemClosed,
  type EventRefundOrderRow,
  type EventRefundPageFilter,
  type EventRefundPageRows,
  type EventRefundSummaryRow,
} from './event-refunds.js';
export { refundablePaidAmount } from './refund-rule.js';
export { ORDER_REVIEW_ITEMS, type OrderReviewItemReader } from './review-items-port.js';
// Tab Đơn (Story 6.1): danh sách lọc ở server, phân trang keyset, chi tiết một Đơn; CSV (Story 6.3): cột câu hỏi form và
// câu trả lời theo lô (`reporting`).
export {
  answerColumnsOf,
  answersOfOrders,
  eventOrderDetailOf,
  eventOrdersPageOf,
  orderStatusCountsOf,
  organizationOrdersPageOf,
  type EventAnswerColumn,
  type EventOrderAnswerRow,
  type EventOrderDetailRow,
  type EventOrderItemRow,
  type EventOrderListRow,
  type EventOrdersCountFilter,
  type EventOrdersPageFilter,
  type EventOrdersPageRows,
  type OrganizationOrderListRow,
  type OrganizationOrdersPageRows,
} from './event-orders-read.js';
// Dashboard cấp BTC: số bán theo khoảng, theo ngày, theo Sự kiện; Đơn chờ thanh toán và Đơn gần đây (`reporting`).
export {
  organizationDailySalesOf,
  organizationPendingOrderCountOf,
  organizationRecentOrdersOf,
  organizationSalesOf,
  organizationTopEventsOf,
  type DailySalesRow,
  type EventSalesRow,
  type OrganizationRecentOrderRow,
  type SalesRange,
  type SalesTotals,
} from './organization-sales-read.js';
export {
  eventIdOfOrder,
  eventRevenueOf,
  eventRevenuesOf,
  pendingPaymentCountOf,
  recentOrdersOf,
  reviewOrdersOf,
  type EventOrdersScope,
  type EventRevenue,
  type RecentOrderRow,
  type ReviewOrderRow,
} from './event-overview-read.js';
export {
  changeCapacity,
  createInventory,
  deleteInventory,
  inventoryOf,
  lockInventoryForEvent,
  type InventoryRow,
} from './inventory.service.js';
export {
  OrderPayments,
  OrderPaymentsModule,
  orderForPayment,
  type GatewaySource,
  type ManualApproval,
  type ManualSourceStatus,
  type MarkPaidOptions,
  type MarkPaidOutcome,
  type MarkPaidResult,
  type OrderForPayment,
} from './mark-paid.js';
export {
  matchableOrderOf,
  matchCandidatesOf,
  type MatchableOrder,
  type MatchCandidateRow,
  type MatchScope,
} from './match-read.js';
export { notifyEventOrdersCancelled, notifyEventOrdersChanged } from './order-changed.js';
export { ORDER_CODE_GENERATOR, type OrderCodeGenerator } from './order-code.js';
export { markExpired, type MarkExpiredResult } from './order-jobs.js';
export { OrderingJobsModule } from './ordering-jobs.module.js';
export { type OrderingConfig } from './order-rate-limit.js';
export { OrderReviewDecisions, type OrderDecision, type OrderRefundDecision } from './order-review.js';
export { OrderingModule } from './ordering.module.js';
export { ORDER_HOLD } from './orders.service.js';
export {
  enqueueReconciliation,
  orderForReconciliation,
  RECONCILE_AFTER_EXPIRY_MS,
  RECONCILE_MAX_FAILURES,
  RECONCILE_ORDER_QUEUE,
  RECONCILE_RESUMED_EXPIRED_WINDOW_MS,
  reconcilableOrderIdsOf,
  ReconcileOrderPayload,
  scheduleNextReconciliation,
  scheduleReconciliationRetry,
  type OrderForReconciliation,
} from './reconciliation-jobs.js';
export { AVAILABILITY_CLOCK, type AvailabilityClock } from './public-availability.controller.js';
export { type PaidSource } from './schema.js';
export { saleStatusOf, sellability, sellabilityOf } from './sellability.js';
