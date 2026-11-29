import { describe, expect, it } from 'vitest';

import { EVENT_CANCELLED, eventCancelledText, REFUND_CONTACT } from '@/lib/order/status-copy';

/*
 * Câu `event_cancelled` phía Người mua (Story 7.1): chỉ Đơn đã có tiền về mới có câu hoàn tiền. Trang Đơn xét
 * `BuyerOrderView.moneyReceived`, Chi tiết Vé xét tổng Đơn > 0, thẻ Đơn ở "Vé của tôi" chỉ ghi `EVENT_CANCELLED`.
 */

describe('eventCancelledText', () => {
  it('đã có tiền về: "Sự kiện đã hủy." + "BTC sẽ liên hệ hoàn tiền."', () => {
    expect(eventCancelledText(true)).toBe('Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.');
  });

  it('chưa có tiền về (Đơn chờ bị hủy, Đơn 0đ): chỉ "Sự kiện đã hủy."', () => {
    expect(eventCancelledText(false)).toBe('Sự kiện đã hủy.');
  });

  it('hai câu dùng chung cho thẻ Đơn và Trang Đơn', () => {
    expect(EVENT_CANCELLED).toBe('Sự kiện đã hủy.');
    expect(REFUND_CONTACT).toBe('BTC sẽ liên hệ hoàn tiền.');
  });
});
