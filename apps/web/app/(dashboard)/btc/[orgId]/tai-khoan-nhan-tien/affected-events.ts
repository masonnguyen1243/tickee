import type { EventSummary } from '@tickee/contracts';

const MAX_NAMES = 5;

/**
 * Đoạn nêu các Sự kiện đang nhận tiền vào tài khoản `accountId` (không tính Sự kiện đã hủy), hoặc `null` khi không có.
 * Quá năm Sự kiện thì nêu năm tên đầu rồi "và {n} Sự kiện khác". Giữ thứ tự danh sách api trả.
 */
export function affectedEventsSentence(events: readonly EventSummary[], accountId: string): string | null {
  const names = events.filter((e) => e.payoutAccountId === accountId && e.status !== 'cancelled').map((e) => e.name);
  if (names.length === 0) return null;
  const listed = names.slice(0, MAX_NAMES).join(', ');
  const rest = names.length - MAX_NAMES;
  const subject = rest > 0 ? `${listed} và ${rest} Sự kiện khác` : listed;
  return `Tài khoản này đang nhận tiền cho: ${subject}. Sau khi hủy, các Sự kiện này nhận tiền vào tài khoản mặc định.`;
}
