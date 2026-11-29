import { describe, expect, it } from 'vitest';

import {
  EVENT_CANCELLED,
  eventCancelledText,
  REFUND_CONTACT,
  REFUND_QUESTION,
  REFUND_RECORDED,
} from '@/lib/order/status-copy';

/*
 * Câu `event_cancelled` phía Người mua (Story 7.1, 7.2): chỉ Đơn đã có tiền về mới có câu hoàn tiền; hết khoản phải hoàn
 * mà BTC đã hoàn thật (`refundRecorded`) → câu đã ghi nhận hoàn tiền, chỉ "Bỏ qua" → "Có thắc mắc…". Thẻ Đơn ở "Vé của
 * tôi" chỉ ghi `EVENT_CANCELLED`.
 */

describe('eventCancelledText', () => {
  it('đã có tiền về, còn khoản phải hoàn (kể cả đã hoàn một khoản khác): "Sự kiện đã hủy." + "BTC sẽ liên hệ hoàn tiền."', () => {
    for (const refundRecorded of [false, true]) {
      expect(eventCancelledText({ moneyReceived: true, refundPending: true, refundRecorded })).toBe(
        'Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.',
      );
    }
  });

  it('đã có tiền về, hết khoản phải hoàn và BTC đã hoàn thật (Story 7.2): câu đã ghi nhận hoàn tiền', () => {
    expect(eventCancelledText({ moneyReceived: true, refundPending: false, refundRecorded: true })).toBe(
      'Sự kiện đã hủy. BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.',
    );
  });

  it('đã có tiền về, hết khoản phải hoàn chỉ vì "Bỏ qua": không nói đã hoàn, mời liên hệ BTC', () => {
    expect(eventCancelledText({ moneyReceived: true, refundPending: false, refundRecorded: false })).toBe(
      'Sự kiện đã hủy. Có thắc mắc về khoản đã trả, liên hệ BTC.',
    );
  });

  it('chưa có tiền về (Đơn chờ bị hủy, Đơn 0đ): chỉ "Sự kiện đã hủy."', () => {
    expect(eventCancelledText({ moneyReceived: false, refundPending: false, refundRecorded: false })).toBe(
      'Sự kiện đã hủy.',
    );
  });

  it('các câu dùng chung cho thẻ Đơn, Trang Đơn và Chi tiết Vé', () => {
    expect(EVENT_CANCELLED).toBe('Sự kiện đã hủy.');
    expect(REFUND_CONTACT).toBe('BTC sẽ liên hệ hoàn tiền.');
    expect(REFUND_RECORDED).toBe('BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.');
    expect(REFUND_QUESTION).toBe('Có thắc mắc về khoản đã trả, liên hệ BTC.');
  });
});
