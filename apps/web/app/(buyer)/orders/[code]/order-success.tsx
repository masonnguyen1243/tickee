'use client';

import type { BuyerOrderView, BuyerTicket } from '@tickee/contracts';
import { Check, Mail } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { StageBlock } from '@/components/tickee/stage-block';
import { StatusBanner } from '@/components/tickee/status-banner';
import { TicketCard } from '@/components/tickee/ticket-card';
import { Wordmark } from '@/components/tickee/wordmark';

/** Mỗi thẻ sau trượt lên trễ hơn thẻ trước chừng này ms. */
const STAGGER_MS = 90;
/** "Rung nhẹ" khi Vé hiện (EXPERIENCE.md › Interaction Primitives). */
const VIBRATE_MS = 40;

/** Rung nhẹ một lần nếu thiết bị hỗ trợ và đang là "khoảnh khắc"; reduced motion thì không rung. */
function useSuccessVibration(celebrate: boolean): void {
  useEffect(() => {
    if (!celebrate) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (typeof navigator.vibrate === 'function') navigator.vibrate(VIBRATE_MS);
  }, [celebrate]);
}

/**
 * Focus vào `h1` lúc gắn: vùng `aria-live` của stage gắn cùng lúc với nội dung nên không được đọc, và trình báo đổi trang
 * của Next chỉ đọc tiêu đề trang; focus để trình đọc màn hình đọc tiêu đề của màn ngay.
 */
function useHeadingFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return heading;
}

/** Cuối màn Thành công và màn đã kết thúc: Mã Đơn. */
function OrderFooter({ code }: { code: string }) {
  return (
    <p className="mt-section text-body-sm text-muted-foreground">
      Mã Đơn{' '}
      <span data-slot="order-code" className="font-bold text-foreground tabular-nums">
        {code}
      </span>
    </p>
  );
}

type OrderSuccessProps = {
  order: BuyerOrderView;
  /**
   * Vé đang hiện trên trang: máy chủ chỉ trả Vé (kèm Mã QR vé) một lần cho mỗi Đơn, nên Trang Đơn giữ Vé của lần nhận
   * đó tới khi rời trang (`OrderView`); các lần tải lại sau đó của Đơn không còn Vé.
   */
  tickets: readonly BuyerTicket[];
  /**
   * "Khoảnh khắc" (Story 3.7): thẻ trượt lên từ sân khấu và máy rung nhẹ, chỉ khi trang đang mở thấy Đơn chuyển `paid`
   * hoặc vừa từ Checkout / nút "Thanh toán" sang. Mở lại hay tải lại sau đó: hiện ngay, không trượt, không rung. Không có
   * tác dụng khi Sự kiện đã kết thúc.
   */
  celebrate: boolean;
  /** Dòng báo lần tải lại lỗi (không phải lỗi mạng) của Trang Đơn, đầu màn (Story 7.1-b). */
  notice?: ReactNode;
};

/**
 * Trang Đơn khi `buyerStatus = paid`: Sự kiện đã kết thúc (`event.ended`, theo đồng hồ DB lúc tải) → màn đã kết thúc;
 * còn lại → màn Thành công. Hai màn là hai component riêng nên đổi màn (Đơn tải lại sau mốc kết thúc) không trộn hook.
 */
export function OrderSuccess({ order, tickets, celebrate, notice }: OrderSuccessProps) {
  return order.event.ended ? (
    <OrderEnded order={order} notice={notice} />
  ) : (
    <OrderReady order={order} tickets={tickets} celebrate={celebrate} notice={notice} />
  );
}

/** Chỗ cho dòng báo tải lại lỗi ở đầu màn Thành công / đã kết thúc. */
function Notice({ children }: { children: ReactNode }) {
  return children ? <div className="mb-stack">{children}</div> : null;
}

/**
 * Đơn `paid` mà Sự kiện đã kết thúc (E3-7, Mason chốt 12/11/2026; như Chi tiết Vé sau kết thúc và FR-24): stage có
 * wordmark, tên Sự kiện và "Sự kiện đã kết thúc" (`h1`, focus lúc gắn); không thẻ Vé, không Mã QR vé, không "Đã gửi Vé tới…", không banner "đang được chuẩn bị"; không rung, không
 * trượt. Máy chủ đã không trả Vé nào (`tickets = []`). Cuối màn vẫn có Mã Đơn.
 */
function OrderEnded({ order, notice }: { order: BuyerOrderView; notice?: ReactNode }) {
  const heading = useHeadingFocus();
  return (
    <div className="flex flex-col pt-2" data-slot="order-ended">
      <Notice>{notice}</Notice>
      <StageBlock aria-live="polite" className="flex flex-col items-center gap-1 px-5 py-5 text-center">
        <Wordmark tone="stage" />
        <p className="mt-3 text-body-sm text-stage-muted wrap-break-word">{order.event.name}</p>
        <h1 ref={heading} tabIndex={-1} className="text-h2">
          Sự kiện đã kết thúc
        </h1>
      </StageBlock>
      <OrderFooter code={order.code} />
    </div>
  );
}

/**
 * Màn "Thành công" của Trang Đơn khi `buyerStatus = paid` và Sự kiện chưa kết thúc. Mã QR vé chỉ hiện ở đây một lần,
 * ngay sau khi thanh toán xong; sau đó Người mua lấy mã trong email Vé. Ba trạng thái:
 * - đang có Vé (`tickets`): "Vé của bạn đã sẵn sàng!", mỗi Vé một `ticket-card` (thẻ đầu chồng mép dưới stage ~30px,
 *   `celebrate` thì trượt lên và máy rung nhẹ), kèm lời nhắc mã chỉ hiện lần này;
 * - Vé đã hiện ở lần trước (`order.ticketsShown`): "Mã QR vé đã gửi tới email của bạn", không thẻ Vé nào;
 * - chưa đọc được Vé: banner "đang được chuẩn bị".
 * Stage có `aria-live="polite"` và focus `h1` lúc gắn. Reduced motion: hiện ngay, không trượt, không rung.
 * Hình (DESIGN.md › `order-success-head`): `ink-block` căn giữa đệm 20, icon chanh 24px trong tròn 48px `ink-border`,
 * tên Sự kiện và dòng email `body-sm` `ink-muted`, `<h1>` `h2`. Vé đầu đè 30px lên mép dưới khối (đáy chừa 46px).
 */
function OrderReady({ order, tickets, celebrate, notice }: OrderSuccessProps) {
  const showing = tickets.length > 0;
  useSuccessVibration(celebrate && showing);
  const heading = useHeadingFocus();
  const inEmailOnly = !showing && order.ticketsShown;
  return (
    <div
      className="flex flex-col pt-2"
      data-slot="order-success"
      data-celebrate={celebrate && showing ? 'true' : 'false'}
      data-tickets={showing ? 'shown' : inEmailOnly ? 'email' : 'pending'}
    >
      <Notice>{notice}</Notice>
      <StageBlock
        aria-live="polite"
        className={`flex flex-col items-center gap-1 px-5 pt-5 text-center ${showing ? 'pb-[46px]' : 'pb-5'}`}
      >
        <Wordmark tone="stage" />
        <span
          aria-hidden="true"
          className="mt-3 mb-1 inline-flex size-12 items-center justify-center rounded-full bg-stage-line text-ink-accent"
        >
          {inEmailOnly ? <Mail className="size-6" strokeWidth={2} /> : <Check className="size-6" strokeWidth={2.4} />}
        </span>
        <p className="text-body-sm text-stage-muted wrap-break-word">{order.event.name}</p>
        <h1 ref={heading} tabIndex={-1} className="text-h2">
          {inEmailOnly ? 'Mã QR vé đã gửi tới email của bạn' : 'Vé của bạn đã sẵn sàng!'}
        </h1>
        <p data-slot="order-success-email" className="mt-1 max-w-full text-body-sm text-stage-muted wrap-break-word">
          {inEmailOnly
            ? `Mở email gửi tới ${order.buyer.email} để lấy Mã QR vé khi vào cổng.`
            : `Đã gửi Vé tới ${order.buyer.email}`}
        </p>
      </StageBlock>
      {showing ? (
        <ol aria-label="Vé của bạn" className="relative z-10 -mt-[30px] flex flex-col gap-stack">
          {tickets.map((ticket, index) => (
            <li key={ticket.id}>
              <TicketCard
                eventName={order.event.name}
                ticketTypeName={ticket.ticketTypeName}
                seq={ticket.seq}
                count={ticket.count}
                holderName={ticket.holderName}
                startsAt={order.event.startsAt}
                qr={ticket.qr}
                className={celebrate ? 'animate-ticket-rise' : undefined}
                style={celebrate ? { animationDelay: `${index * STAGGER_MS}ms` } : undefined}
              />
            </li>
          ))}
        </ol>
      ) : inEmailOnly ? (
        <p data-slot="order-success-email-only" className="mt-section text-body text-muted-foreground">
          Mã QR vé chỉ hiện trên trang này một lần, ngay sau khi thanh toán. Không thấy email? Kiểm tra hộp thư rác hoặc
          liên hệ {order.organizer.name}.
        </p>
      ) : (
        // Không bao giờ để trống: Đơn đã trả mà chưa đọc được Vé thì báo an toàn.
        <div className="mt-section">
          <StatusBanner tone="neutral" title="Vé của bạn đang được chuẩn bị. Tải lại trang sau ít phút." />
        </div>
      )}
      {showing ? (
        <p data-slot="order-success-once" className="mt-section text-body text-muted-foreground">
          Mã QR vé chỉ hiện trên trang này một lần. Sau khi rời trang, hãy mở email gửi tới {order.buyer.email} để lấy
          mã.
        </p>
      ) : null}
      <OrderFooter code={order.code} />
    </div>
  );
}
