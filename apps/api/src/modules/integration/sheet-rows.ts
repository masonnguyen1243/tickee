import { ORDER_COLUMN, orderAnswerColumn, type OrderColumn } from '@tickee/contracts';
import type { EventAnswerColumn, EventOrderListRow } from '../ordering/index.js';
import type { CheckinCounts } from '../ticketing/index.js';
import type { SheetCellValue } from './google-client.js';

/*
 * Dòng Sheet danh sách Đơn (Story 6.4, Quyết định 2; Story 6.5, Quyết định 1 và 3): hàm thuần dựng cột Tickee và giá trị
 * ô của một Đơn theo mã cột. Tiêu đề và giá trị của từng cột lấy từ đặc tả cột Đơn chung (`ORDER_COLUMN`,
 * `orderAnswerColumn` của contracts, E6-5), cùng với CSV 6.3 nhưng bỏ cột "Cần xử lý" (`integration` không được gọi
 * `payment`) và thêm "Check-in tay"; cột "Trạng thái" vẫn ghi "Cần xử lý" cho Đơn `review`. Mỗi cột có mã ổn định (giá trị
 * developer metadata `tickee.column` gắn vào cột trên Sheet), nên ô được ghi theo mã cột, không theo vị trí. Chỉ mã Đơn
 * `TK…`: không id nội bộ, Mã QR vé hay token. Ghi bằng `valueInputOption=RAW` nên chữ giữ nguyên là chữ (không thêm `'`
 * như mẹo Excel của CSV), số tiền là số; ô trống là `''` để ghi lại thì xóa giá trị cũ của ô.
 */

/** Một cột Tickee: mã (giá trị metadata `tickee.column`) và tiêu đề ghi lúc tạo cột. */
export interface SheetColumn {
  key: string;
  header: string;
}

/** Nguồn giá trị ô của một Đơn: Đơn và dữ liệu ghép. */
type SheetOrderSource = { order: EventOrderListRow } & SheetOrderExtras;

/** Cột cố định của đặc tả cột Đơn chung, theo thứ tự của Sheet mới ("Check-in tay" ngay sau "Đã check-in"). */
const SHEET_ORDER_COLUMNS: readonly OrderColumn<SheetOrderSource>[] = [
  ORDER_COLUMN.ORDER_CODE,
  ORDER_COLUMN.BUYER_NAME,
  ORDER_COLUMN.BUYER_EMAIL,
  ORDER_COLUMN.BUYER_PHONE,
  ORDER_COLUMN.ITEMS,
  ORDER_COLUMN.TOTAL_AMOUNT,
  ORDER_COLUMN.PAID_AMOUNT,
  ORDER_COLUMN.STATUS,
  ORDER_COLUMN.CREATED_AT,
  ORDER_COLUMN.PAID_AT,
  ORDER_COLUMN.CHECKED_IN,
  ORDER_COLUMN.MANUAL_CHECKED_IN,
  ORDER_COLUMN.TICKET_COUNT,
];

/** Cột Tickee từ một cột của đặc tả (`OrderColumn`): giữ mã và tiêu đề, bỏ hàm lấy giá trị `value`. */
const toSheetColumn = ({ key, header }: SheetColumn): SheetColumn => ({ key, header });

/** Cột cố định, theo thứ tự của Sheet mới; sau đó là mỗi câu hỏi form một cột (`answerColumnsOf`). */
export const GOOGLE_SHEET_ORDER_COLUMNS: readonly SheetColumn[] = SHEET_ORDER_COLUMNS.map(toSheetColumn);

/** Mọi cột Tickee của Sự kiện: cột cố định, rồi mỗi câu hỏi form (theo `columns`) một cột, tiêu đề là nhãn hiện tại. */
export const sheetColumnsOf = (columns: readonly EventAnswerColumn[]): SheetColumn[] => [
  ...GOOGLE_SHEET_ORDER_COLUMNS,
  ...columns.map((column) => toSheetColumn(orderAnswerColumn(column))),
];

/** Hàng tiêu đề của Sheet mới: tiêu đề các cột Tickee theo thứ tự. */
export const sheetHeaderRow = (columns: readonly EventAnswerColumn[]): SheetCellValue[] =>
  sheetColumnsOf(columns).map((column) => column.header);

/** Dữ liệu ghép cho một Đơn: số check-in và câu trả lời theo id câu hỏi. */
export interface SheetOrderExtras {
  checkin: CheckinCounts | undefined;
  answers: ReadonlyMap<string, string> | undefined;
}

/**
 * Giá trị ô của một Đơn theo mã cột (cột cố định và `question:<id>` của mọi câu Đơn đã trả lời):
 * - cột cố định theo đặc tả cột Đơn chung; ô trống (`null`) thành `''`;
 * - mỗi câu hỏi form Đơn đã trả lời một ô nguyên văn, kể cả câu chưa có cột (lặp cả Map `answers`, không chỉ
 *   `columns`). Câu Đơn không trả lời không có trong Map: `sheetCellOf` trả `''`.
 */
export function sheetOrderValues(order: EventOrderListRow, { checkin, answers }: SheetOrderExtras): Map<string, SheetCellValue> {
  const source: SheetOrderSource = { order, checkin, answers };
  const values = new Map<string, SheetCellValue>(
    SHEET_ORDER_COLUMNS.map((column) => [column.key, column.value(source) ?? '']),
  );
  for (const questionId of answers?.keys() ?? []) {
    // `label` không dùng ở đây (chỉ lấy mã và giá trị ô), nên để trống.
    const column = orderAnswerColumn({ questionId, label: '' });
    values.set(column.key, column.value(source) ?? '');
  }
  return values;
}

/** Ô của cột `key` trong giá trị của một Đơn; không có (câu không trả lời) → `''`. */
export const sheetCellOf = (values: ReadonlyMap<string, SheetCellValue>, key: string): SheetCellValue =>
  values.get(key) ?? '';

/** Dòng Sheet của một Đơn theo thứ tự cột của Sheet mới (`sheetColumnsOf(columns)`). */
export function sheetOrderRow(
  order: EventOrderListRow,
  extras: SheetOrderExtras,
  columns: readonly EventAnswerColumn[],
): SheetCellValue[] {
  const values = sheetOrderValues(order, extras);
  return sheetColumnsOf(columns).map((column) => sheetCellOf(values, column.key));
}
