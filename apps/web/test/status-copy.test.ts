import { describe, expect, it } from 'vitest';

import {
  EVENT_CANCELLED,
  EVENT_CANCELLED_BY_TINGEE,
  eventCancelledText,
  REFUND_CONTACT,
  REFUND_CONTACT_TINGEE,
  REFUND_QUESTION,
  REFUND_RECORDED,
} from '@/lib/order/status-copy';

/*
 * Câu `event_cancelled` phía Người mua (Story 7.1, 7.2): chỉ Đơn đã có tiền về mới có câu hoàn tiền; hết khoản phải hoàn
 * mà BTC đã hoàn thật (`refundRecorded`) → câu đã ghi nhận hoàn tiền, chỉ "Bỏ qua" → "Có thắc mắc…". Thẻ Đơn ở "Vé của
 * tôi" chỉ ghi `EVENT_CANCELLED`. Story 7.5: Quản trị Tingee hủy (`cancelledByPlatform`) → câu mở "Tingee đã hủy Sự kiện
 * này.", còn khoản phải hoàn thì hướng dẫn liên hệ BTC rồi Tingee; BTC hủy (cờ `false` hay vắng) giữ nguyên từng chữ.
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

  it('BTC hủy: cờ cancelledByPlatform false cho cùng câu với khi vắng cờ (mọi tổ hợp)', () => {
    for (const moneyReceived of [false, true]) {
      for (const refundPending of [false, true]) {
        for (const refundRecorded of [false, true]) {
          const input = { moneyReceived, refundPending, refundRecorded };
          const text = eventCancelledText({ ...input, cancelledByPlatform: false });
          expect(text).toBe(eventCancelledText(input));
          expect(text.startsWith(EVENT_CANCELLED)).toBe(true);
          expect(text).not.toContain('Tingee');
        }
      }
    }
  });

  it('Tingee hủy (Story 7.5), đã có tiền về, còn khoản phải hoàn: câu mở Tingee + hướng dẫn liên hệ BTC rồi Tingee', () => {
    for (const refundRecorded of [false, true]) {
      expect(
        eventCancelledText({ moneyReceived: true, refundPending: true, refundRecorded, cancelledByPlatform: true }),
      ).toBe(
        'Tingee đã hủy Sự kiện này. Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới. BTC không phản hồi thì liên hệ Tingee.',
      );
    }
  });

  it('Tingee hủy (Story 7.5): các câu khác giữ như BTC hủy, chỉ đổi câu mở', () => {
    expect(
      eventCancelledText({ moneyReceived: true, refundPending: false, refundRecorded: true, cancelledByPlatform: true }),
    ).toBe('Tingee đã hủy Sự kiện này. BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.');
    expect(
      eventCancelledText({ moneyReceived: true, refundPending: false, refundRecorded: false, cancelledByPlatform: true }),
    ).toBe('Tingee đã hủy Sự kiện này. Có thắc mắc về khoản đã trả, liên hệ BTC.');
    expect(
      eventCancelledText({ moneyReceived: false, refundPending: false, refundRecorded: false, cancelledByPlatform: true }),
    ).toBe('Tingee đã hủy Sự kiện này.');
  });

  it('các câu dùng chung cho thẻ Đơn, Trang Đơn và Chi tiết Vé', () => {
    expect(EVENT_CANCELLED).toBe('Sự kiện đã hủy.');
    expect(REFUND_CONTACT).toBe('BTC sẽ liên hệ hoàn tiền.');
    expect(REFUND_RECORDED).toBe('BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.');
    expect(REFUND_QUESTION).toBe('Có thắc mắc về khoản đã trả, liên hệ BTC.');
    expect(EVENT_CANCELLED_BY_TINGEE).toBe('Tingee đã hủy Sự kiện này.');
    expect(REFUND_CONTACT_TINGEE).toBe(
      'Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới. BTC không phản hồi thì liên hệ Tingee.',
    );
  });
});
