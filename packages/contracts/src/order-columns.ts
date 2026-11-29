import { formatVnTimestamp } from './event.js';
import { csvBuyerPhone, eventOrderItemsText, type EventOrderItem } from './event-orders.js';
import { GoogleSheetColumn, googleSheetQuestionColumn } from './google-sheets.js';
import { ORDER_STATUS_LABEL, type OrderStatus } from './order.js';
import { REVIEW_TYPE_LABEL, type ReviewItemType } from './payment.js';

// ---------------------------------------------------------------------------------------------------------------
// Đặc tả cột Đơn dùng chung (CSV Story 6.3, Google Sheet Story 6.4/6.5, retro Epic 6 F4; Story 7.2 dùng lại)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Một nguồn cho tiêu đề và luật giá trị của mỗi cột Đơn. CSV danh sách Đơn (6.3) và Google Sheet (6.5) chọn cột từ
 * `ORDER_COLUMN` theo thứ tự riêng của mình; CSV danh sách hoàn tiền (Story 7.2) chọn các cột Người mua, SĐT, email, mã
 * Đơn, thời điểm thanh toán từ đây và tự quyết cột số tiền, không khai báo lại tiêu đề hay cách định dạng.
 *
 * Mỗi cột có mã ổn định (`key`): 13 mã `GoogleSheetColumn` (giá trị developer metadata `tickee.column` đã ghi trên
 * Sheet thật, không được đổi); `open_review` cho "Cần xử lý" (chỉ CSV: Sheet không chọn cột này vì `integration` không
 * được gọi `payment`, loại mục Cần xử lý đến qua nguồn của dòng); `question:<questionId>` cho câu hỏi form
 * (`orderAnswerColumn`).
 *
 * Hàm lấy giá trị (`value`) nhận nguồn dữ liệu của một dòng và chỉ đòi trường nó đọc (vd. cột Mã Đơn chỉ cần
 * `{ order: { code } }`). `value` là thuộc tính hàm nên tham số nghịch biến: một cột gán được vào mảng `OrderColumn<S>`
 * của mọi nguồn `S` có đủ trường đó. Ô trống là `null`: CSV để `csvRow` ghi ô trống, Sheet đổi thành `''` để ghi lại
 * thì xóa giá trị cũ của ô. Số tiền và số check-in là số, chữ nguyên văn: thoát ô (`csvRow`) và `csvDigitsAsText` (mẹo
 * riêng cho Excel, chỉ ô câu trả lời) là việc của CSV.
 */

/** Giá trị một ô: chữ, số (tiền nguyên VND, số Vé), hoặc trống (`null`). */
export type OrderCellValue = string | number | null;

/**
 * Một cột Đơn: mã ổn định, tiêu đề, và hàm lấy giá trị ô từ nguồn `S` của một dòng. `V` hẹp hơn khi cần (vd. cột câu
 * hỏi form chỉ trả chữ hoặc `null`, nên CSV áp được `csvDigitsAsText`).
 */
export interface OrderColumn<S, V extends OrderCellValue = OrderCellValue> {
  readonly key: string;
  readonly header: string;
  readonly value: (source: S) => V;
}

/** Trường Đơn mà các cột đọc; khớp theo cấu trúc dòng Đơn của api và `EventOrderRow`. */
export interface OrderColumnOrder {
  code: string;
  buyerName: string;
  buyerEmail: string;
  /** E.164. */
  buyerPhone: string;
  items: readonly EventOrderItem[];
  totalAmount: number;
  paidAmount: number | null;
  status: OrderStatus;
  createdAt: Date | string;
  paidAt: Date | string | null;
}

/** Nguồn của cột chỉ đọc các trường `K` của Đơn. */
export interface OrderFieldsSource<K extends keyof OrderColumnOrder> {
  readonly order: Pick<OrderColumnOrder, K>;
}

/** Số Vé check-in của một Đơn trên Vé `valid`; khớp theo cấu trúc `CheckinCounts` của api. */
export interface OrderCheckinCounts {
  checkedInCount: number;
  validTicketCount: number;
  manualCheckedInCount: number;
}

/** Nguồn của cột số check-in: số check-in của Đơn, không có khi Đơn không có Vé. */
export interface OrderCheckinSource<K extends keyof OrderCheckinCounts> {
  readonly checkin: Pick<OrderCheckinCounts, K | 'validTicketCount'> | undefined;
}

/** Nguồn của cột "Cần xử lý": mục Cần xử lý `open` cũ nhất của Đơn (chỉ cần loại), không có thì `undefined`. */
export interface OrderReviewSource {
  readonly review: { readonly type: ReviewItemType } | undefined;
}

/** Nguồn của cột câu hỏi form: câu trả lời của Đơn theo id câu hỏi, không có khi Đơn không trả lời câu nào. */
export interface OrderAnswersSource {
  readonly answers: ReadonlyMap<string, string> | undefined;
}

const orderColumn = <S, V extends OrderCellValue>(
  key: string,
  header: string,
  value: (source: S) => V,
): OrderColumn<S, V> => ({ key, header, value });

/**
 * Luật chung của ba cột số check-in (Đã check-in, Check-in tay, Số Vé): chỉ có giá trị khi Đơn có Vé `valid`; không có
 * số check-in hoặc 0 Vé `valid` (vd. Vé đã hủy hết) → trống. Mỗi số một cột, không gộp thành "k/N" vì Excel và Google
 * Sheets đổi "2/3" thành ngày.
 */
const checkinCountOf =
  <K extends keyof OrderCheckinCounts>(field: K) =>
  ({ checkin }: OrderCheckinSource<K>): number | null =>
    checkin !== undefined && checkin.validTicketCount > 0 ? checkin[field] : null;

/**
 * Các cột Đơn cố định:
 * - Mã Đơn `TK…` (không có id nội bộ, Mã QR vé hay token); tên, email Người mua nguyên văn;
 * - SĐT: số Việt Nam nhóm 4-3-3 ("0912 345 678", `csvBuyerPhone`) để bảng tính giữ là chữ; Vé: "2 × VIP, 1 × Thường";
 * - Số tiền (`total_amount`), Đã nhận (`paid_amount`, trống khi `null`): số nguyên VND, không dấu chấm, không "đ";
 * - Trạng thái: nhãn như badge; Cần xử lý: tên loại của mục `open` cũ nhất ở mọi trạng thái Đơn, trống nếu không có;
 * - thời gian: `yyyy-MM-dd HH:mm:ss` giờ Việt Nam; Thời gian thanh toán trống khi chưa thanh toán;
 * - Đã check-in, Check-in tay, Số Vé: theo luật số check-in ở trên.
 */
export const ORDER_COLUMN = {
  ORDER_CODE: orderColumn(GoogleSheetColumn.ORDER_CODE, 'Mã Đơn', ({ order }: OrderFieldsSource<'code'>) => order.code),
  BUYER_NAME: orderColumn(
    GoogleSheetColumn.BUYER_NAME,
    'Tên người mua',
    ({ order }: OrderFieldsSource<'buyerName'>) => order.buyerName,
  ),
  BUYER_EMAIL: orderColumn(
    GoogleSheetColumn.BUYER_EMAIL,
    'Email',
    ({ order }: OrderFieldsSource<'buyerEmail'>) => order.buyerEmail,
  ),
  BUYER_PHONE: orderColumn(GoogleSheetColumn.BUYER_PHONE, 'SĐT', ({ order }: OrderFieldsSource<'buyerPhone'>) =>
    csvBuyerPhone(order.buyerPhone),
  ),
  ITEMS: orderColumn(GoogleSheetColumn.ITEMS, 'Vé', ({ order }: OrderFieldsSource<'items'>) =>
    eventOrderItemsText(order.items),
  ),
  TOTAL_AMOUNT: orderColumn(
    GoogleSheetColumn.TOTAL_AMOUNT,
    'Số tiền',
    ({ order }: OrderFieldsSource<'totalAmount'>) => order.totalAmount,
  ),
  PAID_AMOUNT: orderColumn(
    GoogleSheetColumn.PAID_AMOUNT,
    'Đã nhận',
    ({ order }: OrderFieldsSource<'paidAmount'>) => order.paidAmount,
  ),
  STATUS: orderColumn(GoogleSheetColumn.STATUS, 'Trạng thái', ({ order }: OrderFieldsSource<'status'>) =>
    ORDER_STATUS_LABEL[order.status],
  ),
  OPEN_REVIEW: orderColumn('open_review', 'Cần xử lý', ({ review }: OrderReviewSource) =>
    review ? REVIEW_TYPE_LABEL[review.type] : null,
  ),
  CREATED_AT: orderColumn(GoogleSheetColumn.CREATED_AT, 'Thời gian tạo', ({ order }: OrderFieldsSource<'createdAt'>) =>
    formatVnTimestamp(order.createdAt),
  ),
  PAID_AT: orderColumn(GoogleSheetColumn.PAID_AT, 'Thời gian thanh toán', ({ order }: OrderFieldsSource<'paidAt'>) =>
    order.paidAt ? formatVnTimestamp(order.paidAt) : null,
  ),
  CHECKED_IN: orderColumn(GoogleSheetColumn.CHECKED_IN, 'Đã check-in', checkinCountOf('checkedInCount')),
  MANUAL_CHECKED_IN: orderColumn(
    GoogleSheetColumn.MANUAL_CHECKED_IN,
    'Check-in tay',
    checkinCountOf('manualCheckedInCount'),
  ),
  TICKET_COUNT: orderColumn(GoogleSheetColumn.TICKET_COUNT, 'Số Vé', checkinCountOf('validTicketCount')),
} as const;

/**
 * Cột của một câu hỏi form: mã `question:<questionId>`, tiêu đề là nhãn câu hỏi, giá trị là câu trả lời nguyên văn hoặc
 * `null` khi Đơn không trả lời câu đó.
 */
export const orderAnswerColumn = ({
  questionId,
  label,
}: {
  questionId: string;
  label: string;
}): OrderColumn<OrderAnswersSource, string | null> =>
  orderColumn(googleSheetQuestionColumn(questionId), label, ({ answers }: OrderAnswersSource) =>
    answers?.get(questionId) ?? null,
  );
