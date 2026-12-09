import { z } from 'zod';

import { EventDateTime, formatVnFileStamp } from './event.js';
import { EventOrderCursor, eventOrderApiPath } from './event-orders.js';
import { ORDER_COLUMN, type OrderColumn, type OrderColumnOrder } from './order-columns.js';
import { ORDER_CODE_PATTERN, orderCancelReasonSchema, orderStatusSchema } from './order.js';
import { REVIEW_TYPE_LABEL, reviewItemTypeSchema } from './payment.js';

// ---------------------------------------------------------------------------------------------------------------
// Danh sách hoàn tiền của Sự kiện đã hủy (Story 7.2, FR-33, AD-28, UX-DR40)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Truy vấn động, mỗi khoản tiền một dòng, nhóm theo Đơn. Chỉ có cho Sự kiện `cancelled` (khác → `409
 * EVENT_NOT_CANCELLED`). Hai phần, một khoản không bao giờ vào cả hai:
 * - phần 1 (`order`): Đơn của Sự kiện có `paid_amount` > 0, chưa `refunded`; số tiền là `paid_amount`, thời điểm là
 *   `paid_at`. "Đã hoàn tay": `POST …/orders/:code/refund` (Đơn `cancelled` → `refunded`, `Idempotency-Key` bắt buộc);
 * - phần 2 (`review_item`): mỗi mục Cần xử lý còn `open` gắn Đơn của Sự kiện (mọi loại; mục `unmatched` không gắn Đơn nên
 *   không vào); số tiền là khoản tiền của mục (có thể không rõ), thời điểm là lúc tiền về. "Đã hoàn tay": thao tác
 *   `refund` của mục Cần xử lý (`itemId`).
 * Không có id nội bộ của Đơn; dòng phần 2 có id mục (để gọi thao tác Cần xử lý). Quyền: xem và xuất `orders.view`; đánh
 * dấu `review_queue.handle` (Owner có cả hai; Thành viên Sự kiện theo tập quyền).
 */

/** Số Đơn mỗi trang của danh sách hoàn tiền. */
export const EVENT_REFUNDS_PAGE_LIMIT = 50;

/** Loại dòng: phần 1 (tiền của Đơn) hoặc phần 2 (mục Cần xử lý `open`). */
export const EventRefundLineKind = { ORDER: 'order', REVIEW_ITEM: 'review_item' } as const;
export type EventRefundLineKind = (typeof EventRefundLineKind)[keyof typeof EventRefundLineKind];

/** Dòng phần 1: `paid_amount` của Đơn (luôn > 0) và lúc thanh toán (`paid_at`). */
export const EventRefundOrderLine = z.object({
  kind: z.literal(EventRefundLineKind.ORDER),
  amount: z.number().int().positive(),
  at: EventDateTime,
});
export type EventRefundOrderLine = z.infer<typeof EventRefundOrderLine>;

/**
 * Dòng phần 2: id mục Cần xử lý, loại mục, số tiền của khoản tiền (`null` khi Tingee không báo số tiền) và lúc tiền về
 * (lúc Tingee báo, không có thì lúc Tickee nhận).
 */
export const EventRefundReviewLine = z.object({
  kind: z.literal(EventRefundLineKind.REVIEW_ITEM),
  itemId: z.uuid(),
  reviewType: reviewItemTypeSchema,
  amount: z.number().int().nonnegative().nullable(),
  at: EventDateTime,
});
export type EventRefundReviewLine = z.infer<typeof EventRefundReviewLine>;

/** Một khoản tiền cần hoàn. */
export const EventRefundLine = z.discriminatedUnion('kind', [EventRefundOrderLine, EventRefundReviewLine]);
export type EventRefundLine = z.infer<typeof EventRefundLine>;

/**
 * Một Đơn còn ít nhất một dòng: mã Đơn, Người mua (bản chụp lúc đặt: tên, SĐT E.164, email), trạng thái và lý do hủy của
 * Đơn (câu hậu quả của "Đã hoàn tay" phần 2), các dòng: dòng phần 1 trước (nếu có), rồi mục Cần xử lý cũ nhất trước.
 */
export const EventRefundOrder = z.object({
  code: z.string().regex(ORDER_CODE_PATTERN),
  buyerName: z.string(),
  buyerPhone: z.string(),
  buyerEmail: z.string(),
  status: orderStatusSchema,
  cancelReason: orderCancelReasonSchema.nullable(),
  lines: z.array(EventRefundLine).min(1),
});
export type EventRefundOrder = z.infer<typeof EventRefundOrder>;

/**
 * Tóm tắt trên mọi Đơn của Sự kiện (không theo trang):
 * - `orders` (= `n` của banner): số Đơn còn ít nhất một dòng;
 * - `amount`: tổng số tiền đã biết của mọi dòng (dòng không rõ số tiền không tính);
 * - `refundedOrders`: số Đơn `refunded` của Sự kiện (banner "Đã hoàn tay mọi Đơn." khi `orders = 0`).
 */
export const EventRefundSummary = z.object({
  orders: z.number().int().nonnegative(),
  amount: z.number().int().nonnegative(),
  refundedOrders: z.number().int().nonnegative(),
});
export type EventRefundSummary = z.infer<typeof EventRefundSummary>;

/**
 * `GET /v1/orgs/:orgId/events/:eventId/refunds[?cursor=]` (Owner, Thành viên Sự kiện có `orders.view`; `no-store`): tóm tắt và một trang
 * tối đa `EVENT_REFUNDS_PAGE_LIMIT` Đơn, mới nhất trước (lúc tạo rồi mã Đơn, giảm dần). `nextCursor`: còn trang sau thì
 * gửi lại ở `cursor` (cùng dạng cursor của tab Đơn), hết thì `null`. Sự kiện lạ → `404 EVENT_NOT_FOUND`; chưa hủy → `409
 * EVENT_NOT_CANCELLED`; cursor hỏng → `400 VALIDATION_FAILED`.
 */
export const EventRefundList = z.object({
  summary: EventRefundSummary,
  orders: z.array(EventRefundOrder).max(EVENT_REFUNDS_PAGE_LIMIT),
  nextCursor: z.string().min(1).nullable(),
});
export type EventRefundList = z.infer<typeof EventRefundList>;

/** Query của danh sách hoàn tiền: chỉ `cursor` (`nextCursor` của trang trước). */
export const EventRefundListQuery = z.object({ cursor: EventOrderCursor.optional() });
export type EventRefundListQuery = z.input<typeof EventRefundListQuery>;
export type EventRefundListValues = z.output<typeof EventRefundListQuery>;

/**
 * `200` của `POST /v1/orgs/:orgId/events/:eventId/orders/:code/refund` (Owner, Thành viên Sự kiện có `review_queue.handle`; `no-store`):
 * mã Đơn và trạng thái hiện tại (`refunded`). Gửi lại khi Đơn đã `refunded` (cùng hay khác khóa) cũng `200`, không ghi
 * gì. Thiếu hay sai header `Idempotency-Key` → `400 VALIDATION_FAILED` (trước mọi kiểm khác); Sự kiện lạ → `404
 * EVENT_NOT_FOUND`; chưa hủy → `409 EVENT_NOT_CANCELLED`; Đơn không thuộc Sự kiện/BTC → `404 ORDER_NOT_FOUND`; Đơn không
 * còn khoản tiền của Đơn để hoàn → `409 ORDER_REFUND_NOT_ALLOWED`.
 */
export const EventOrderRefundResult = z.object({
  code: z.string().regex(ORDER_CODE_PATTERN),
  status: orderStatusSchema,
});
export type EventOrderRefundResult = z.infer<typeof EventOrderRefundResult>;

// ---------------------------------------------------------------------------------------------------------------
// Đường API (sau `/v1`)
// ---------------------------------------------------------------------------------------------------------------

/** Đường API của danh sách hoàn tiền một Sự kiện, kèm `cursor` nếu có. */
export function eventRefundsApiPath(organizationId: string, eventId: string, query: { cursor?: string } = {}): string {
  const base = `/orgs/${encodeURIComponent(organizationId)}/events/${encodeURIComponent(eventId)}/refunds`;
  return query.cursor === undefined ? base : `${base}?${new URLSearchParams({ cursor: query.cursor }).toString()}`;
}

/**
 * `GET /v1/orgs/:orgId/events/:eventId/refunds/export` (Owner, Thành viên Sự kiện có `orders.view`): file CSV (`text/csv;
 * charset=utf-8`, tải về theo `Content-Disposition`) mọi khoản tiền cần hoàn, mỗi khoản một dòng, Đơn mới nhất trước. Sự
 * kiện lạ → `404 EVENT_NOT_FOUND`, chưa hủy → `409 EVENT_NOT_CANCELLED`, cả hai là JSON (trước byte CSV nào).
 */
export const eventRefundsExportApiPath = (organizationId: string, eventId: string): string =>
  `${eventRefundsApiPath(organizationId, eventId)}/export`;

/** Đường API "Đã hoàn tay" phần 1 của Đơn `code`: `POST`, header `Idempotency-Key`, không body. */
export const eventOrderRefundApiPath = (organizationId: string, eventId: string, code: string): string =>
  `${eventOrderApiPath(organizationId, eventId, code)}/refund`;

// ---------------------------------------------------------------------------------------------------------------
// CSV danh sách hoàn tiền (chuẩn CSV của Story 6.3: UTF-8 có BOM, chống CSV injection)
// ---------------------------------------------------------------------------------------------------------------

/** Tên file CSV khi không đọc được `Content-Disposition`. */
export const EVENT_REFUNDS_CSV_FALLBACK_FILENAME = 'hoan-tien.csv';

/** Tên file CSV hoàn tiền của Sự kiện `slug` xuất lúc `at`: `hoan-tien-<slug>-<yyyyMMdd-HHmm>.csv` (giờ Việt Nam). */
export const eventRefundsCsvFilename = (slug: string, at: Date): string =>
  `hoan-tien-${slug}-${formatVnFileStamp(at)}.csv`;

/** Nhãn "Khoản" của dòng phần 1. */
export const REFUND_ORDER_LINE_LABEL = 'Tiền Đơn';

/** Nhãn "Khoản" của một dòng: "Tiền Đơn" (phần 1) hoặc tên loại mục Cần xử lý (phần 2). */
export const refundLineLabel = (
  line: Pick<EventRefundOrderLine, 'kind'> | Pick<EventRefundReviewLine, 'kind' | 'reviewType'>,
): string =>
  line.kind === EventRefundLineKind.ORDER ? REFUND_ORDER_LINE_LABEL : REVIEW_TYPE_LABEL[line.reviewType];

/**
 * Nguồn một dòng CSV hoàn tiền: Đơn (các trường cột Đơn chung đọc, `paidAt` là thời điểm của khoản) và khoản tiền (số
 * tiền, nhãn "Khoản").
 */
export interface EventRefundCsvSource {
  readonly order: Pick<OrderColumnOrder, 'code' | 'buyerName' | 'buyerEmail' | 'buyerPhone' | 'paidAt'>;
  readonly line: { readonly amount: number | null; readonly label: string };
}

/** Hai cột riêng của CSV hoàn tiền (Story 7.2): số tiền của khoản (trống khi không rõ) và nhãn "Khoản". */
export const REFUND_COLUMN = {
  AMOUNT: {
    key: 'refund_amount',
    header: 'Số tiền',
    value: ({ line }: Pick<EventRefundCsvSource, 'line'>) => line.amount,
  },
  KIND: {
    key: 'refund_kind',
    header: 'Khoản',
    value: ({ line }: Pick<EventRefundCsvSource, 'line'>) => line.label,
  },
} as const satisfies Record<string, OrderColumn<Pick<EventRefundCsvSource, 'line'>>>;

/**
 * Cột của CSV hoàn tiền, theo thứ tự: Người mua, SĐT, Email, Số tiền, Khoản, Mã Đơn, Thời gian thanh toán. Năm cột lấy từ
 * đặc tả cột Đơn chung (`ORDER_COLUMN`: tiêu đề và định dạng như CSV tab Đơn); "Số tiền" và "Khoản" khai báo ở đây. Cột
 * "Khoản" phân biệt hai dòng cùng mã Đơn (Đơn có hai khoản), để BTC không tưởng là dòng lặp.
 */
export const EVENT_REFUNDS_CSV_COLUMNS: readonly OrderColumn<EventRefundCsvSource>[] = [
  ORDER_COLUMN.BUYER_NAME,
  ORDER_COLUMN.BUYER_PHONE,
  ORDER_COLUMN.BUYER_EMAIL,
  REFUND_COLUMN.AMOUNT,
  REFUND_COLUMN.KIND,
  ORDER_COLUMN.ORDER_CODE,
  ORDER_COLUMN.PAID_AT,
];
