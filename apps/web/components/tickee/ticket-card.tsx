import { formatEventDateTime } from '@tickee/contracts';

/** Trạng thái Vé trên `ticket-card`: Hợp lệ, Đã check-in, Đã hủy (Vé đã hủy không bao giờ có Mã QR vé). */
export const TicketCardStatus = { VALID: 'valid', CHECKED_IN: 'checked_in', CANCELLED: 'cancelled' } as const;
export type TicketCardStatus = (typeof TicketCardStatus)[keyof typeof TicketCardStatus];
import type * as React from 'react';

import { cn } from '@/lib/utils';

import { QrPlate } from './qr-plate';
import { SplitTitle } from './split-title';
import { StatusBadge } from './status-badge';

type TicketCardProps = {
  eventName: string;
  ticketTypeName: string;
  /** "Vé k/N": vị trí của Vé trong Đơn và số Vé của Đơn. */
  seq: number;
  count: number;
  /** Tên Người mua: chỉ trên thẻ của chủ Vé. Trang Vé được chia sẻ không có dòng này (không lộ tên). */
  holderName?: string;
  /** Giờ bắt đầu Sự kiện (ISO). */
  startsAt: string;
  /** Địa điểm Sự kiện; vắng hoặc `null` → không có dòng. */
  venue?: string | null;
  /**
   * Trạng thái Vé (trang Vé được chia sẻ, Chi tiết Vé): badge "Hợp lệ" / "Đã check-in" / "Đã hủy" ngay trên thẻ; đã
   * check-in thì cuống nhạt màu, QR mờ .18 kèm tem "Đã check-in". `SharedTicketStatus` là tập con của `TicketCardStatus`.
   */
  status?: TicketCardStatus;
  /**
   * Mã QR vé (`t<k>.<ticketId>.<sig>`). Vắng hoặc `null` (Vé đã hủy: máy chủ không ký) → thẻ không có phần QR, không có
   * đường xé.
   */
  qr?: string | null;
  /** Nút dưới QR (vd. "Chia sẻ Vé", "Tạo lại link" của chủ Vé). */
  actions?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
};

/** Tone badge của Vé (DESIGN.md › status-badge): Hợp lệ → success · Đã check-in → neutral · Đã hủy → danger. */
export const TICKET_STATUS_BADGE: Record<TicketCardStatus, { tone: 'success' | 'neutral' | 'danger'; label: string }> = {
  [TicketCardStatus.VALID]: { tone: 'success', label: 'Hợp lệ' },
  [TicketCardStatus.CHECKED_IN]: { tone: 'neutral', label: 'Đã check-in' },
  [TicketCardStatus.CANCELLED]: { tone: 'danger', label: 'Đã hủy' },
};

/** Một cặp của meta một cột trên cuống: nhãn `caption` viết hoa `ink-muted`, giá trị `label` `ink-foreground`. */
function Meta({ label, slot, children }: { label: string; slot: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-caption uppercase text-muted-foreground">{label}</dt>
      <dd data-slot={slot} className="text-label text-foreground wrap-break-word">
        {children}
      </dd>
    </div>
  );
}

/**
 * `ticket-card` (DESIGN.md › Thanh toán & Vé; mock `key-order-success.html` khung 1, 4): vỏ `card` bo `2xl` hairline.
 * - Cuống là `ink-block` (`data-surface="ink"`) đệm 18×20, nền mực với lớp fallback không ảnh của `duotone-image` ở .15
 *   (`aria-hidden`, không nhận chuột). Trên xuống: eyebrow chanh = ngày giờ (chỗ duy nhất có giờ trên thẻ, nên không
 *   `aria-hidden`), tên Sự kiện `display-xs` (phần sau " — " mảnh, xuống dòng), "{Hạng vé} · Vé k/N" `label`, meta một
 *   cột Người mua (chủ Vé) và Địa điểm (khi có).
 * - Có QR: đường xé nét đứt 2px thụt 22px, hai lỗ 28px màu nền trang tâm đặt đúng mép vỏ (vỏ không `overflow-hidden`
 *   để lỗ che được hairline), rồi vùng QR: nhãn trên `qr-plate` (QR đen trên tấm trắng 200×200 mọi chế độ).
 * - Không QR (Vé đã hủy) và không nút: chỉ cuống, bo đủ 4 góc.
 * - Đã check-in: cuống `saturate(.2)`, tấm QR mờ .18, tem "Đã check-in" (pill mực chữ chanh, xoay −8°) giữa tấm, là anh
 *   em của tấm để không mờ theo, `aria-hidden` vì badge đã nói trạng thái.
 * - Tối: hairline 1px rồi viền tách 3px màu nền trang quanh vỏ (tách Vé đầu khỏi `order-success-head` khi đè lên), cuống
 *   thêm viền đáy `ink-border`. Ngoài chỗ đè, viền tách trùng màu nền nên không thấy.
 * - Có `status`: badge ngay trên thẻ, ngoài vỏ.
 * Khác hẳn `payment-summary` (khối mực không QR) để không ai nhầm.
 */
export function TicketCard({
  eventName,
  ticketTypeName,
  seq,
  count,
  holderName,
  startsAt,
  venue,
  status,
  qr,
  actions,
  className,
  style,
}: TicketCardProps) {
  const position = `Vé ${seq}/${count}`;
  const badge = status ? TICKET_STATUS_BADGE[status] : null;
  const checkedIn = status === TicketCardStatus.CHECKED_IN;
  const plateLabel = `Mã QR vé ${seq} trên ${count}, ${ticketTypeName}${checkedIn ? ', đã check-in' : ''}`;
  /** Có phần dưới cuống (QR hoặc nút): cuống chỉ bo hai góc trên. */
  const hasLower = Boolean(qr) || Boolean(actions);
  const card = (
    <article
      data-slot="ticket-card"
      data-status={status}
      aria-label={`${position} · ${ticketTypeName}`}
      className={cn(
        'relative rounded-2xl bg-card text-card-foreground shadow-card',
        'dark:shadow-[0_0_0_1px_var(--border),0_0_0_4px_var(--background)]',
        className,
      )}
      style={style}
    >
      <div
        data-surface="ink"
        className={cn(
          'relative bg-stage px-5 pt-4.5 pb-5 text-foreground',
          hasLower ? 'rounded-t-2xl dark:border-b dark:border-stage-line' : 'rounded-2xl',
          checkedIn && 'saturate-20',
        )}
      >
        <div
          aria-hidden="true"
          className="duotone-image pointer-events-none absolute inset-0 rounded-[inherit] opacity-15"
        />
        <div className="relative">
          <p className="text-eyebrow uppercase tabular-nums text-brand-text">{formatEventDateTime(startsAt)}</p>
          <p className="mt-2 text-display-xs wrap-break-word">
            <SplitTitle text={eventName} />
          </p>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-label">
            <span data-slot="ticket-card-tier" className="min-w-0 wrap-break-word">
              {ticketTypeName}
            </span>
            <span data-slot="ticket-card-position" className="text-muted-foreground tabular-nums">
              · {position}
            </span>
          </p>
          {holderName !== undefined || venue ? (
            <dl className="mt-3 flex flex-col gap-2.5">
              {holderName !== undefined ? (
                <Meta label="Người mua" slot="ticket-card-holder">
                  {holderName}
                </Meta>
              ) : null}
              {venue ? (
                <Meta label="Địa điểm" slot="ticket-card-venue">
                  {venue}
                </Meta>
              ) : null}
            </dl>
          ) : null}
        </div>
      </div>
      {qr ? (
        <>
          {/* Đường xé + hai lỗ bấm: trang trí, không mang thông tin. Tâm lỗ nằm trên nét đứt và đúng mép vỏ. */}
          <div
            aria-hidden="true"
            data-slot="ticket-card-tear"
            className="relative mx-5.5 border-t-2 border-dashed border-border"
          >
            <span className="absolute -top-[15px] -left-[36px] size-ticket-notch rounded-full bg-background" />
            <span className="absolute -top-[15px] -right-[36px] size-ticket-notch rounded-full bg-background" />
          </div>
          <div className="flex flex-col items-center gap-stack px-5 pt-5.5 pb-5">
            <p data-slot="ticket-card-qr-label" className="text-label text-muted-foreground">
              Mã QR vé · đưa cho CTV ở cổng
            </p>
            {/* Cùng một khung cho mọi trạng thái: đổi trạng thái không gắn lại `QrPlate` (không vẽ lại QR, không nháy). */}
            <div className="relative">
              <QrPlate value={qr} label={plateLabel} size={200} className={checkedIn ? 'opacity-18' : undefined} />
              {checkedIn ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 left-1/2 -translate-1/2 -rotate-8 rounded-full bg-stage px-4.5 py-2.5 text-stamp whitespace-nowrap text-ink-accent"
                >
                  Đã check-in
                </span>
              ) : null}
            </div>
            {actions ? (
              <div data-slot="ticket-card-actions" className="flex w-full flex-col items-center gap-2">
                {actions}
              </div>
            ) : null}
          </div>
        </>
      ) : actions ? (
        <div data-slot="ticket-card-actions" className="flex flex-col items-center gap-2 p-5">
          {actions}
        </div>
      ) : null}
    </article>
  );

  if (!badge) return card;
  return (
    <>
      <p className="flex">
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </p>
      {card}
    </>
  );
}
