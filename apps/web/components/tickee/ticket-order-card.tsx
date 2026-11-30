import {
  formatEventDateTime,
  formatEventTimeRange,
  formatVnDateTime,
  myTicketPath,
  MyTicketStatus,
  type MyTicketHistoryItem,
  type MyTicketItem,
} from '@tickee/contracts';
import { ChevronRight, Clock, MapPin } from 'lucide-react';
import Link from 'next/link';
import { useId } from 'react';

import { dateTileOf, isEventLive } from '@/lib/tickets/group';

import { StatusBadge } from './status-badge';
import { TICKET_STATUS_BADGE } from './ticket-card';

type TicketOrderCardProps =
  | {
      /** Tab "Sắp diễn ra": Vé còn hiệu lực của một Đơn (cùng Sự kiện), chip "Đang diễn ra" theo `serverNow`. */
      variant: 'upcoming';
      tickets: readonly [MyTicketItem, ...MyTicketItem[]];
      /** `MyTicketsView.serverNow`: "Đang diễn ra" theo đồng hồ máy chủ, không theo đồng hồ máy. */
      serverNow: string;
    }
  | {
      /** Tab "Đã kết thúc": Vé lịch sử của một Đơn; không địa điểm, không chip, dòng Vé ghi đã tham dự hay chưa. */
      variant: 'history';
      tickets: readonly [MyTicketHistoryItem, ...MyTicketHistoryItem[]];
    };

/** Phần chung của hai biến thể, lấy từ Vé đầu tiên (mọi Vé cùng Đơn có cùng Sự kiện và thời điểm mua). */
type CardHead = {
  orderCode: string;
  eventName: string;
  startsAt: string;
  /** Dòng giờ: khoảng giờ Sự kiện (Vé còn hiệu lực) hoặc giờ bắt đầu (lịch sử). */
  when: string;
  venue: string | null;
  live: boolean;
  purchasedAt: string;
  free: boolean;
};

function headOf(props: TicketOrderCardProps): CardHead {
  if (props.variant === 'upcoming') {
    const [first] = props.tickets;
    return {
      orderCode: first.orderCode,
      eventName: first.event.name,
      startsAt: first.event.startsAt,
      when: formatEventTimeRange(first.event.startsAt, first.event.endsAt),
      venue: first.event.venue,
      // Thẻ chỉ còn Vé đã hủy (vd. Sự kiện đã hủy, Vé còn ở `active` tới `effective_end_at`): không chip.
      live:
        props.tickets.some((t) => t.status !== MyTicketStatus.CANCELLED) &&
        isEventLive(first.event.startsAt, first.event.endsAt, props.serverNow),
      purchasedAt: first.purchasedAt,
      free: first.free,
    };
  }
  const [first] = props.tickets;
  return {
    orderCode: first.orderCode,
    eventName: first.eventName,
    startsAt: first.eventStartsAt,
    when: formatEventDateTime(first.eventStartsAt),
    venue: null,
    live: false,
    purchasedAt: first.purchasedAt,
    free: first.free,
  };
}

/** "dd/MM/yyyy · HH:mm" không tách dòng giữa ngày và giờ (khoảng giờ khác ngày xuống dòng ở "–" hoặc sau thứ). */
const keepTogether = (text: string): string => text.replaceAll(' · ', '\u00a0·\u00a0');

/** Ô lịch bên trái: ngày bắt đầu theo giờ Việt Nam. Chỉ để nhìn (dòng giờ đã đọc đủ ngày), ẩn với trình đọc màn hình. */
function DateTile({ iso }: { iso: string }) {
  const { day, month, year } = dateTileOf(iso);
  return (
    <div
      aria-hidden="true"
      data-slot="ticket-order-date"
      className="flex w-12 shrink-0 flex-col items-center self-start rounded-md bg-muted px-1 py-1.5 text-center tabular-nums"
    >
      <span className="text-headline">{day}</span>
      <span className="text-meta">{month}</span>
      <span className="text-meta text-muted-foreground">{year}</span>
    </div>
  );
}

/**
 * Một dòng Vé trong thẻ: cả dòng mở Chi tiết Vé; mô tả link là tên Sự kiện (`describedBy` trỏ `h3` của thẻ) để trình đọc
 * màn hình biết Vé của Sự kiện nào. Không bao giờ có Mã QR vé.
 */
function TicketLine({
  describedBy,
  id,
  ticketTypeName,
  seq,
  count,
  status,
  attended,
}: {
  describedBy: string;
  id: string;
  ticketTypeName: string;
  seq: number;
  count: number;
  status?: MyTicketItem['status'];
  attended?: boolean;
}) {
  const badge = status ? TICKET_STATUS_BADGE[status] : null;
  return (
    <li>
      <Link
        href={myTicketPath(id)}
        aria-describedby={describedBy}
        data-slot="ticket-row"
        data-status={status}
        data-history={attended !== undefined ? 'true' : undefined}
        className="flex min-h-11 items-center gap-2 rounded-sm py-1.5"
      >
        <span data-slot="ticket-row-tier" className="min-w-0 flex-1 text-label wrap-break-word tabular-nums">
          {ticketTypeName} · <span className="whitespace-nowrap">Vé {seq}/{count}</span>
        </span>
        {badge ? (
          <StatusBadge tone={badge.tone} className="shrink-0">
            {badge.label}
          </StatusBadge>
        ) : (
          <span data-slot="ticket-row-attendance" className="shrink-0 text-meta text-muted-foreground">
            {attended ? 'Đã tham dự' : 'Chưa check-in'}
          </span>
        )}
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

/**
 * Thẻ Đơn của "Vé của tôi" (spec Vé của tôi: ngày mua và giao diện, thay `ticket-row` mỗi Vé một thẻ): nền `card` + bóng
 * mềm, `rounded-lg`, padding `card-padding`. Trái: ô lịch ngày bắt đầu. Phải: tên Sự kiện (`text-title`) + chip "Đang
 * diễn ra" (theo `serverNow`); dòng giờ (khoảng giờ Sự kiện, lịch sử chỉ giờ bắt đầu); địa điểm nếu có; "Mã Đơn … · Mua
 * lúc …" ("Đăng ký lúc …" cho Đơn 0đ) theo giờ Việt Nam; đường kẻ; các dòng Vé "Hạng vé · Vé k/N" mở Chi tiết Vé, kèm
 * badge Hợp lệ / Đã check-in / Đã hủy, hoặc "Đã tham dự" / "Chưa check-in" ở lịch sử (FR-24). Biến thể lịch sử không có
 * địa điểm và chip. Không bao giờ có Mã QR vé hay link chia sẻ.
 */
export function TicketOrderCard(props: TicketOrderCardProps) {
  const titleId = useId();
  const head = headOf(props);
  return (
    <article
      aria-labelledby={titleId}
      data-slot="ticket-order-card"
      data-order-code={head.orderCode}
      data-variant={props.variant}
      className="flex gap-3 rounded-lg bg-card p-card-padding text-card-foreground shadow-card"
    >
      <DateTile iso={head.startsAt} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {/* Tên ngắn: chip cùng dòng; tên dài hoặc màn hẹp (320px): chip xuống dòng dưới tên thay vì ép tên. */}
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h3 id={titleId} className="min-w-0 flex-auto text-title wrap-break-word">
            {head.eventName}
          </h3>
          {head.live ? (
            <span
              data-slot="ticket-order-live"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-label"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-brand-text" />
              Đang diễn ra
            </span>
          ) : null}
        </div>
        <ul className="flex flex-col gap-1 text-meta text-muted-foreground">
          <li className="flex items-start gap-1.5">
            <Clock aria-hidden="true" className="mt-px size-4 shrink-0" />
            <span data-slot="ticket-order-time" className="min-w-0 wrap-break-word tabular-nums">
              {keepTogether(head.when)}
            </span>
          </li>
          {head.venue ? (
            <li className="flex items-start gap-1.5">
              <MapPin aria-hidden="true" className="mt-px size-4 shrink-0" />
              <span data-slot="ticket-order-venue" className="min-w-0 wrap-break-word">
                {head.venue}
              </span>
            </li>
          ) : null}
        </ul>
        <p data-slot="ticket-order-purchased" className="text-meta text-muted-foreground">
          Mã Đơn{' '}
          <span data-slot="ticket-order-code" className="font-mono text-code text-foreground tabular-nums">
            {head.orderCode}
          </span>{' '}
          {/* Màn hẹp xuống dòng trước "·" hoặc trước ngày-giờ; nhãn và ngày-giờ không tách giữa chừng. */}
          {head.free ? '·\u00a0Đăng\u00a0ký\u00a0lúc' : '·\u00a0Mua\u00a0lúc'}{' '}
          <span className="whitespace-nowrap tabular-nums">{formatVnDateTime(head.purchasedAt)}</span>
        </p>
        <ul aria-label="Vé của Đơn" className="flex flex-col border-t pt-1">
          {props.variant === 'upcoming'
            ? props.tickets.map((t) => (
                <TicketLine
                  key={t.id}
                  describedBy={titleId}
                  id={t.id}
                  ticketTypeName={t.ticketTypeName}
                  seq={t.seq}
                  count={t.count}
                  status={t.status}
                />
              ))
            : props.tickets.map((t) => (
                <TicketLine
                  key={t.id}
                  describedBy={titleId}
                  id={t.id}
                  ticketTypeName={t.ticketTypeName}
                  seq={t.seq}
                  count={t.count}
                  attended={t.attended}
                />
              ))}
        </ul>
      </div>
    </article>
  );
}
