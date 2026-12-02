import type { EventSummary } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import {
  affectedEventsSentence,
  orderEffectSentence,
} from '@/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/affected-events';

/*
 * Đoạn trong hộp xác nhận hủy liên kết: các Sự kiện đang nhận tiền vào tài khoản (không tính Sự kiện đã hủy), tối đa
 * năm tên rồi "và {n} Sự kiện khác".
 */

const ACCOUNT = '019a3b2c-0300-7abc-8def-0123456789ab';
const OTHER = '019a3b2c-0301-7abc-8def-0123456789ab';
const TAIL = 'Sau khi hủy, các Sự kiện này nhận tiền vào tài khoản mặc định.';

const event = (name: string, payoutAccountId: string | null = ACCOUNT, status = 'published'): EventSummary =>
  ({ id: `id-${name}`, name, status, payoutAccountId }) as EventSummary;
const named = (...names: string[]) => names.map((n) => event(n));

describe('affectedEventsSentence', () => {
  it('không Sự kiện nào chọn tài khoản: null', () => {
    expect(affectedEventsSentence([], ACCOUNT)).toBeNull();
    expect(affectedEventsSentence([event('A', OTHER), event('B', null)], ACCOUNT)).toBeNull();
  });

  it('một Sự kiện', () => {
    expect(affectedEventsSentence(named('A'), ACCOUNT)).toBe(`Tài khoản này đang nhận tiền cho: A. ${TAIL}`);
  });

  it('đúng năm Sự kiện: nêu đủ năm tên, không có "và"', () => {
    expect(affectedEventsSentence(named('A', 'B', 'C', 'D', 'E'), ACCOUNT)).toBe(
      `Tài khoản này đang nhận tiền cho: A, B, C, D, E. ${TAIL}`,
    );
  });

  it('sáu Sự kiện: năm tên đầu rồi "và 1 Sự kiện khác"', () => {
    expect(affectedEventsSentence(named('A', 'B', 'C', 'D', 'E', 'F'), ACCOUNT)).toBe(
      `Tài khoản này đang nhận tiền cho: A, B, C, D, E và 1 Sự kiện khác. ${TAIL}`,
    );
  });

  it('bảy Sự kiện: "và 2 Sự kiện khác"', () => {
    expect(affectedEventsSentence(named('A', 'B', 'C', 'D', 'E', 'F', 'G'), ACCOUNT)).toBe(
      `Tài khoản này đang nhận tiền cho: A, B, C, D, E và 2 Sự kiện khác. ${TAIL}`,
    );
  });

  it('Sự kiện đã hủy không tính vào phần dư', () => {
    const events = [...named('A', 'B', 'C', 'D', 'E'), event('F', ACCOUNT, 'cancelled')];
    expect(affectedEventsSentence(events, ACCOUNT)).toBe(`Tài khoản này đang nhận tiền cho: A, B, C, D, E. ${TAIL}`);
  });

  it('bỏ qua Sự kiện của tài khoản khác và Sự kiện dùng mặc định (payoutAccountId null)', () => {
    const events = [event('A'), event('X', OTHER), event('Y', null), event('B')];
    expect(affectedEventsSentence(events, ACCOUNT)).toBe(`Tài khoản này đang nhận tiền cho: A, B. ${TAIL}`);
  });
});

describe('orderEffectSentence', () => {
  const label = 'ACB ••••2222';
  it('tài khoản mặc định: Đơn mới thôi nhận tiền vào đó, bất kể danh sách Sự kiện', () => {
    for (const affected of ['unknown', 'none', 'some'] as const) {
      expect(orderEffectSentence({ label, isDefault: true, affected })).toBe(`Đơn mới sẽ không nhận tiền vào ${label} nữa.`);
    }
  });

  it('không mặc định, không Sự kiện nào chọn: Đơn mới không bị ảnh hưởng', () => {
    expect(orderEffectSentence({ label, isDefault: false, affected: 'none' })).toBe(
      `${label} không phải tài khoản mặc định nên Đơn mới không bị ảnh hưởng.`,
    );
  });

  it('không mặc định, có Sự kiện chọn: không có câu nào (đoạn các Sự kiện thay cho nó)', () => {
    expect(orderEffectSentence({ label, isDefault: false, affected: 'some' })).toBeNull();
  });

  it('không mặc định, chưa biết (đang tải hay lỗi): không khẳng định gì về Đơn', () => {
    const sentence = orderEffectSentence({ label, isDefault: false, affected: 'unknown' });
    expect(sentence).toBe(`${label} không phải tài khoản mặc định.`);
    expect(sentence).not.toContain('Đơn mới');
  });
});
