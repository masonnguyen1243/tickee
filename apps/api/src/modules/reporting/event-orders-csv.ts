import { CSV_BOM, csvDigitsAsText, csvRow, ORDER_COLUMN, orderAnswerColumn, type OrderColumn } from '@tickee/contracts';
import type { EventAnswerColumn, EventOrderListRow } from '../ordering/index.js';
import type { OpenReview } from '../payment/index.js';
import type { CheckinCounts } from '../ticketing/index.js';

/*
 * Định dạng CSV danh sách Đơn (Story 6.3, FR-31): hàm thuần dựng phần đầu file và dòng của một Đơn từ dữ liệu một lô, tách
 * khỏi stream để test. Tiêu đề và giá trị của từng cột lấy từ đặc tả cột Đơn chung (`ORDER_COLUMN`,
 * `orderAnswerColumn` của contracts, E6-5); file này chỉ chọn cột theo thứ tự CSV. Thoát ô theo chuẩn chung `csvRow`
 * của contracts (BOM, CRLF, chống CSV injection). Chỉ dùng mã Đơn `TK…`: không có id nội bộ, Mã QR vé hay token
 * chia sẻ.
 */

/** Nguồn của một dòng CSV: Đơn và dữ liệu ghép của lô. */
type EventOrderCsvSource = { order: EventOrderListRow } & EventOrderCsvExtras;

/**
 * Cột cố định, theo thứ tự; sau đó là mỗi câu hỏi form một cột. Khác Sheet có chủ đích: có "Cần xử lý" (sau "Trạng
 * thái"), không có "Check-in tay"; Đã check-in · Số Vé là hai số, không gộp thành "k/N".
 */
export const EVENT_ORDERS_CSV_COLUMNS: readonly OrderColumn<EventOrderCsvSource>[] = [
  ORDER_COLUMN.ORDER_CODE,
  ORDER_COLUMN.BUYER_NAME,
  ORDER_COLUMN.BUYER_EMAIL,
  ORDER_COLUMN.BUYER_PHONE,
  ORDER_COLUMN.ITEMS,
  ORDER_COLUMN.TOTAL_AMOUNT,
  ORDER_COLUMN.PAID_AMOUNT,
  ORDER_COLUMN.STATUS,
  ORDER_COLUMN.OPEN_REVIEW,
  ORDER_COLUMN.CREATED_AT,
  ORDER_COLUMN.PAID_AT,
  ORDER_COLUMN.CHECKED_IN,
  ORDER_COLUMN.TICKET_COUNT,
];

/** Phần đầu file: BOM rồi hàng tiêu đề (cột cố định, rồi nhãn câu hỏi form theo thứ tự cột). */
export const eventOrdersCsvHead = (columns: readonly EventAnswerColumn[]): string =>
  `${CSV_BOM}${csvRow([
    ...EVENT_ORDERS_CSV_COLUMNS.map((column) => column.header),
    ...columns.map((column) => orderAnswerColumn(column).header),
  ])}`;

/** Dữ liệu ghép cho một Đơn của lô: mục Cần xử lý `open` cũ nhất, số check-in, câu trả lời theo id câu hỏi. */
export interface EventOrderCsvExtras {
  review: OpenReview | undefined;
  checkin: CheckinCounts | undefined;
  answers: ReadonlyMap<string, string> | undefined;
}

/**
 * Dòng CSV của một Đơn: giá trị từng cột cố định theo đặc tả cột Đơn chung (ô trống là `null`, `csvRow` ghi thành
 * ô trống), rồi mỗi câu hỏi form (theo `columns`) một ô, trống khi Đơn không trả lời câu đó; câu trả lời toàn chữ số
 * dễ bị Excel làm hỏng (CCCD, SĐT) giữ là chữ (`csvDigitsAsText`, chỉ ô câu trả lời).
 */
export function eventOrderCsvLine(
  order: EventOrderListRow,
  { review, checkin, answers }: EventOrderCsvExtras,
  columns: readonly EventAnswerColumn[],
): string {
  const source: EventOrderCsvSource = { order, review, checkin, answers };
  return csvRow([
    ...EVENT_ORDERS_CSV_COLUMNS.map((column) => column.value(source)),
    ...columns.map((column) => csvDigitsAsText(orderAnswerColumn(column).value(source))),
  ]);
}
