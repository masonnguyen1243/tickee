'use client';

import { useQueryClient } from '@tanstack/react-query';
import { MY_TICKETS_PATH, type BuyerOrderView, type MyTicketDetail } from '@tickee/contracts';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';

import { StageBlock } from '@/components/tickee/stage-block';
import { StatusBanner } from '@/components/tickee/status-banner';
import { TicketCard } from '@/components/tickee/ticket-card';
import { TicketShareActions } from '@/components/tickee/ticket-share-actions';
import { Wordmark } from '@/components/tickee/wordmark';
import { Button } from '@/components/ui/button';
import { buyerOrderQueryKey } from '@/lib/order/api';
import { myTicketQueryKey } from '@/lib/tickets/api';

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

/** Cuối màn Thành công và màn đã kết thúc: Mã Đơn và nút chính "Xem Vé của tôi" → `/tickets` (Story 3.9, UX-DR18). */
function OrderFooter({ code }: { code: string }) {
  return (
    <>
      <p className="mt-section text-meta text-muted-foreground">
        Mã Đơn{' '}
        <span data-slot="order-code" className="font-bold text-foreground tabular-nums">
          {code}
        </span>
      </p>
      <Button asChild variant="primary-on-light" className="mt-stack w-full">
        <Link href={MY_TICKETS_PATH} data-slot="order-success-my-tickets">
          Xem Vé của tôi
        </Link>
      </Button>
    </>
  );
}

type OrderSuccessProps = {
  order: BuyerOrderView;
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
export function OrderSuccess({ order, celebrate, notice }: OrderSuccessProps) {
  return order.event.ended ? (
    <OrderEnded order={order} notice={notice} />
  ) : (
    <OrderReady order={order} celebrate={celebrate} notice={notice} />
  );
}

/** Chỗ cho dòng báo tải lại lỗi ở đầu màn Thành công / đã kết thúc. */
function Notice({ children }: { children: ReactNode }) {
  return children ? <div className="mb-stack">{children}</div> : null;
}

/**
 * Đơn `paid` mà Sự kiện đã kết thúc (E3-7, Mason chốt 12/11/2026; như Chi tiết Vé sau kết thúc và FR-24): stage có
 * wordmark, tên Sự kiện, "Sự kiện đã kết thúc" (`h1`, focus lúc gắn) và "Vé của Đơn này đã chuyển vào lịch sử ở Vé của
 * tôi."; không thẻ Vé, không Mã QR vé, không "Đã gửi Vé tới…", không banner "đang được chuẩn bị"; không rung, không
 * trượt. Máy chủ đã không trả Vé nào (`tickets = []`). Cuối màn vẫn có Mã Đơn và "Xem Vé của tôi".
 */
function OrderEnded({ order, notice }: { order: BuyerOrderView; notice?: ReactNode }) {
  const heading = useHeadingFocus();
  return (
    <div className="flex flex-col pt-2" data-slot="order-ended">
      <Notice>{notice}</Notice>
      <StageBlock aria-live="polite" className="flex flex-col items-center gap-1 py-5 text-center">
        <Wordmark tone="stage" />
        <p className="mt-3 text-meta text-stage-muted wrap-break-word">{order.event.name}</p>
        <h1 ref={heading} tabIndex={-1} className="text-headline">
          Sự kiện đã kết thúc
        </h1>
        <p data-slot="order-ended-note" className="mt-1 max-w-full text-meta text-stage-muted wrap-break-word">
          Vé của Đơn này đã chuyển vào lịch sử ở Vé của tôi.
        </p>
      </StageBlock>
      <OrderFooter code={order.code} />
    </div>
  );
}

/**
 * Màn "Thành công" của Trang Đơn khi `buyerStatus = paid` và Sự kiện chưa kết thúc (Story 3.3; 3.7 dùng lại khi Đơn có
 * phí tự chuyển): stage có wordmark, tên Sự kiện, "Vé của bạn đã sẵn sàng!" (`aria-live="polite"`, focus `h1` lúc gắn)
 * và "Đã gửi Vé tới {email}" (Story 3.8: email Vé đi qua hàng đợi, lỗi email không bao giờ hiện ở đây); mỗi Vé một
 * `ticket-card` kèm "Chia sẻ Vé" / "Tạo lại link" (Story 3.8), thẻ đầu chồng mép dưới stage ~30px; `celebrate` thì các
 * thẻ trượt lên từ sân khấu và máy rung nhẹ. Reduced motion: hiện ngay, không trượt (quy tắc toàn cục trong globals.css
 * tắt animation), không rung. Cuối màn: Mã Đơn và nút chính "Xem Vé của tôi"; biên nhận nằm ở Chi tiết Vé (3.9), không
 * ở đây.
 */
function OrderReady({ order, celebrate, notice }: OrderSuccessProps) {
  useSuccessVibration(celebrate);
  const queryClient = useQueryClient();
  // Tạo lại link xong: ghi token mới vào Đơn và vào Chi tiết Vé đó (nếu đã có trong cache) rồi tải lại cả hai, để không
  // trang nào còn chia sẻ link đã chết.
  const shareLinkChanged = (ticketId: string) => (next: string) => {
    const queryKey = buyerOrderQueryKey(order.code);
    queryClient.setQueryData<BuyerOrderView>(queryKey, (current) =>
      current
        ? { ...current, tickets: current.tickets.map((t) => (t.id === ticketId ? { ...t, shareToken: next } : t)) }
        : current,
    );
    const ticketKey = myTicketQueryKey(ticketId);
    queryClient.setQueryData<MyTicketDetail>(ticketKey, (current) => (current ? { ...current, shareToken: next } : current));
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ticketKey });
  };
  const heading = useHeadingFocus();
  return (
    <div className="flex flex-col pt-2" data-slot="order-success" data-celebrate={celebrate ? 'true' : 'false'}>
      <Notice>{notice}</Notice>
      <StageBlock
        aria-live="polite"
        className="flex flex-col items-center gap-1 pt-5 pb-[46px] text-center"
      >
        <Wordmark tone="stage" />
        <span
          aria-hidden="true"
          className="mt-3 mb-1 inline-flex size-12 items-center justify-center rounded-full bg-stage-line text-primary"
        >
          <Check className="size-6" strokeWidth={2.4} />
        </span>
        <p className="text-meta text-stage-muted wrap-break-word">{order.event.name}</p>
        <h1 ref={heading} tabIndex={-1} className="text-headline">
          Vé của bạn đã sẵn sàng!
        </h1>
        <p data-slot="order-success-email" className="mt-1 max-w-full text-meta text-stage-muted wrap-break-word">
          Đã gửi Vé tới {order.buyer.email}
        </p>
      </StageBlock>
      {order.tickets.length > 0 ? (
        <ol aria-label="Vé của bạn" className="relative z-10 -mt-[30px] flex flex-col gap-stack">
          {order.tickets.map((ticket, index) => (
            <li key={ticket.id}>
              <TicketCard
                eventName={order.event.name}
                ticketTypeName={ticket.ticketTypeName}
                seq={ticket.seq}
                count={ticket.count}
                holderName={ticket.holderName}
                startsAt={order.event.startsAt}
                qr={ticket.qr}
                actions={
                  <TicketShareActions
                    ticketId={ticket.id}
                    shareToken={ticket.shareToken}
                    eventName={order.event.name}
                    seq={ticket.seq}
                    count={ticket.count}
                    onRegenerated={shareLinkChanged(ticket.id)}
                  />
                }
                className={celebrate ? 'animate-ticket-rise' : undefined}
                style={celebrate ? { animationDelay: `${index * STAGGER_MS}ms` } : undefined}
              />
            </li>
          ))}
        </ol>
      ) : (
        // Không bao giờ để trống: Đơn đã trả mà chưa đọc được Vé thì báo an toàn.
        <div className="mt-section">
          <StatusBanner tone="neutral" title="Vé của bạn đang được chuẩn bị. Tải lại trang sau ít phút." />
        </div>
      )}
      <OrderFooter code={order.code} />
    </div>
  );
}
