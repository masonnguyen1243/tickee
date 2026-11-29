import {
  CSV_BOM,
  csvRow,
  EVENT_REFUNDS_CSV_COLUMNS,
  refundLineLabel,
  type EventRefundCsvSource,
  type EventRefundLine,
} from '@tickee/contracts';
import type { EventRefundOrderRow } from '../ordering/index.js';

/*
 * Định dạng CSV danh sách hoàn tiền (Story 7.2, FR-33): hàm thuần dựng phần đầu file và các dòng của một Đơn, tách khỏi
 * stream để test. Cột và thứ tự lấy từ `EVENT_REFUNDS_CSV_COLUMNS` của contracts (năm cột từ đặc tả cột Đơn chung
 * `ORDER_COLUMN`, cộng "Số tiền" và "Khoản"); thoát ô theo chuẩn chung `csvRow` (BOM, CRLF, chống CSV injection). Chỉ mã
 * Đơn `TK…`, không id nội bộ hay id mục.
 */

/** Phần đầu file: BOM rồi hàng tiêu đề. */
export const eventRefundsCsvHead = (): string =>
  `${CSV_BOM}${csvRow(EVENT_REFUNDS_CSV_COLUMNS.map((column) => column.header))}`;

/**
 * Các dòng CSV của một Đơn: mỗi khoản tiền một dòng, theo thứ tự `lines` (phần 1 trước, rồi mục Cần xử lý cũ nhất
 * trước). "Thời gian thanh toán" là thời điểm của khoản (`paid_at` của Đơn, hay lúc tiền về của mục); "Số tiền" trống khi
 * không rõ; "Khoản": "Tiền Đơn" hoặc tên loại mục.
 */
export function eventRefundCsvLines(
  order: Pick<EventRefundOrderRow, 'code' | 'buyerName' | 'buyerEmail' | 'buyerPhone'>,
  lines: readonly EventRefundLine[],
): string {
  return lines
    .map((line) => {
      const source: EventRefundCsvSource = {
        order: {
          code: order.code,
          buyerName: order.buyerName,
          buyerEmail: order.buyerEmail,
          buyerPhone: order.buyerPhone,
          paidAt: line.at,
        },
        line: { amount: line.amount, label: refundLineLabel(line) },
      };
      return csvRow(EVENT_REFUNDS_CSV_COLUMNS.map((column) => column.value(source)));
    })
    .join('');
}
