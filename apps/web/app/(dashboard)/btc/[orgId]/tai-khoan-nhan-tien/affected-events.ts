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

/** Danh sách Sự kiện đã tải chưa, và có Sự kiện nào đang dùng tài khoản không. */
export type AffectedState = 'unknown' | 'none' | 'some';

/**
 * Câu đầu của hộp xác nhận hủy liên kết về ảnh hưởng tới Đơn mới, hoặc `null` khi đoạn các Sự kiện đang dùng tài khoản
 * (đã nói các Sự kiện đó chuyển sang tài khoản mặc định) thay cho nó. Tài khoản mặc định: Đơn mới thôi nhận tiền vào đó.
 * Tài khoản không mặc định: chỉ nói "không bị ảnh hưởng" khi đã biết chắc không Sự kiện nào chọn nó; chưa tải được
 * danh sách Sự kiện thì không khẳng định gì về Đơn.
 */
export function orderEffectSentence(input: { label: string; isDefault: boolean; affected: AffectedState }): string | null {
  const { label, isDefault, affected } = input;
  if (isDefault) return `Đơn mới sẽ không nhận tiền vào ${label} nữa.`;
  if (affected === 'some') return null;
  if (affected === 'none') return `${label} không phải tài khoản mặc định nên Đơn mới không bị ảnh hưởng.`;
  return `${label} không phải tài khoản mặc định.`;
}
