import {
  formatEventTimeRange,
  formatVnDate,
  formatVnTime,
  myTicketPath,
  MyTicketStatus,
  type MyTicketHistoryItem,
  type MyTicketItem,
} from '@tickee/contracts';
import { CalendarDays, ChevronRight, MapPin, Ticket } from 'lucide-react';
import Link from 'next/link';
import { useId, type ReactNode } from 'react';

import { dateTileOf, formatEventSpan, isEventLive, type EventGroup, type OrderGroup } from '@/lib/tickets/group';

import { StatusBadge } from './status-badge';
import { TICKET_STATUS_BADGE } from './ticket-card';

type TicketEventCardProps =
  | {
      /** Tab "Sắp diễn ra": Vé còn hiệu lực của một Sự kiện, gom theo Đơn; chip "Đang diễn ra" theo `serverNow`. */
      variant: 'upcoming';
      group: EventGroup<MyTicketItem>;
      /** `MyTicketsView.serverNow`: "Đang diễn ra" theo đồng hồ máy chủ, không theo đồng hồ máy. */
      serverNow: string;
    }
  | {
      /** Tab "Đã kết thúc": Vé lịch sử của một Sự kiện; không địa điểm, không chip, dòng Vé ghi đã tham dự hay chưa. */
      variant: 'history';
      group: EventGroup<MyTicketHistoryItem>;
    };

/** Phần đầu thẻ, lấy từ Vé đầu tiên (mọi Vé của thẻ cùng một Sự kiện). */
type CardHead = {
  eventId: string;
  eventName: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  live: boolean;
};

function headOf(props: TicketEventCardProps): CardHead {
  if (props.variant === 'upcoming') {
    const [first] = props.group.orders[0].tickets;
    const tickets = props.group.orders.flatMap((o) => o.tickets);
    return {
      eventId: props.group.eventId,
      eventName: first.event.name,
      startsAt: first.event.startsAt,
      endsAt: first.event.endsAt,
      venue: first.event.venue,
      // Thẻ chỉ còn Vé đã hủy (vd. Sự kiện đã hủy, Vé còn ở `active` tới `effective_end_at`): không chip.
      live:
        tickets.some((t) => t.status !== MyTicketStatus.CANCELLED) &&
        isEventLive(first.event.startsAt, first.event.endsAt, props.serverNow),
    };
  }
  const [first] = props.group.orders[0].tickets;
  return {
    eventId: props.group.eventId,
    eventName: first.eventName,
    startsAt: first.eventStartsAt,
    endsAt: first.eventEndsAt,
    venue: null,
    live: false,
  };
}

/**
 * Dòng giờ gọn chỉ xuống dòng trước " → " / " – ": mỗi đầu ("09:48 25/11", "09:48 02/12/2026") không tách giữa giờ và
 * ngày, dấu nối dính nửa sau (NBSP sau dấu nối) nên không đứng một mình cuối dòng.
 */
const keepEnds = (span: string): string =>
  span
    .split(/ (→|–) /)
    .map((part, i) => (i % 2 === 0 ? part.replaceAll(' ', '\u00a0') : ` ${part}\u00a0`))
    .join('');

/** Ô lịch của khối Đơn: ngày mua theo giờ Việt Nam. Chỉ để nhìn (dòng "Mua lúc" có ngày đầy đủ cho trình đọc màn hình). */
function DateTile({ iso }: { iso: string }) {
  const { day, month, year } = dateTileOf(iso);
  return (
    <div
      aria-hidden="true"
      data-slot="ticket-order-date"
      className="flex w-12 shrink-0 flex-col items-center self-start rounded-md bg-card px-1 py-1.5 text-center tabular-nums"
    >
      <span className="text-headline">{day}</span>
      <span className="text-meta">{month}</span>
      <span className="text-meta text-muted-foreground">{year}</span>
    </div>
  );
}

/**
 * Một dòng Vé trong khối Đơn: cả dòng mở Chi tiết Vé; mô tả link là tên Sự kiện (`describedBy` trỏ `h3` của thẻ) để
 * trình đọc màn hình biết Vé của Sự kiện nào. Không bao giờ có Mã QR vé.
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
 * Một khối Đơn trong thẻ Sự kiện (không tiêu đề riêng: tên Sự kiện là nhãn của thẻ): nền `background` khác nền thẻ, bo
 * góc. Trái: ô lịch ngày mua. Phải: "Mua lúc HH:mm · Mã Đơn" ("Đăng ký lúc" cho Đơn 0đ; ngày mua đầy đủ và nhãn "Mã Đơn"
 * chỉ cho trình đọc màn hình, vì ô lịch `aria-hidden`), rồi các dòng Vé.
 */
function OrderBlock({
  order,
  children,
}: {
  order: OrderGroup<MyTicketItem> | OrderGroup<MyTicketHistoryItem>;
  /** Các dòng Vé (`TicketLine`) của Đơn. */
  children: ReactNode;
}) {
  const [{ purchasedAt, free }] = order.tickets;
  return (
    <li data-slot="ticket-order" data-order-code={order.orderCode} className="flex gap-3 rounded-md bg-background p-2.5">
      <DateTile iso={purchasedAt} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p data-slot="ticket-order-purchased" className="pt-0.5 text-meta text-muted-foreground">
          <span className="whitespace-nowrap tabular-nums">
            {free ? 'Đăng ký lúc' : 'Mua lúc'} {formatVnTime(purchasedAt)}
          </span>
          <span className="sr-only"> {formatVnDate(purchasedAt)}</span>{' '}
          {/* "·" đi liền Mã Đơn: màn hẹp chỉ xuống dòng trước "·"; nhãn và giờ không tách giữa chừng. */}
          ·{'\u00a0'}
          <span className="sr-only">Mã Đơn </span>
          <span data-slot="ticket-order-code" className="font-mono text-code text-foreground tabular-nums">
            {order.orderCode}
          </span>
        </p>
        <ul aria-label="Vé của Đơn" className="flex flex-col">
          {children}
        </ul>
      </div>
    </li>
  );
}

/**
 * Thẻ Sự kiện của "Vé của tôi" (spec Vé của tôi: thẻ theo Sự kiện, ô lịch là ngày mua; thay thẻ theo Đơn): nền `card` +
 * bóng mềm, `rounded-lg`, padding `card-padding`. Đầu thẻ in một lần: tên Sự kiện (`h3`, `text-title`) + chip "Đang diễn
 * ra" (theo `serverNow`, khi còn ít nhất một Vé chưa hủy); dòng giờ gọn một dòng (icon lịch, `formatEventSpan`); địa điểm
 * nếu có; "N Vé · M Đơn". Bên trong, mỗi Đơn một khối (`OrderBlock`) theo thứ tự API (giờ mua tăng dần): ô lịch ngày mua,
 * "Mua lúc / Đăng ký lúc HH:mm · Mã Đơn", các dòng Vé "Hạng vé · Vé k/N" mở Chi tiết Vé, kèm badge Hợp lệ / Đã check-in /
 * Đã hủy, hoặc "Đã tham dự" / "Chưa check-in" ở lịch sử (FR-24). Biến thể lịch sử không có địa điểm và chip. Không bao
 * giờ có Mã QR vé hay link chia sẻ.
 */
export function TicketEventCard(props: TicketEventCardProps) {
  const titleId = useId();
  const head = headOf(props);
  const ticketCount = props.group.orders.reduce((n, o) => n + o.tickets.length, 0);
  const orderCount = props.group.orders.length;
  return (
    <article
      aria-labelledby={titleId}
      data-slot="ticket-event-card"
      data-event-id={head.eventId}
      data-variant={props.variant}
      className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-card-padding text-card-foreground shadow-card"
    >
      <div className="flex flex-col gap-2">
        {/* Tên ngắn: chip cùng dòng; tên dài hoặc màn hẹp (320px): chip xuống dòng dưới tên thay vì ép tên. */}
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h3 id={titleId} className="min-w-0 flex-auto text-title wrap-break-word">
            {head.eventName}
          </h3>
          {head.live ? (
            <span
              data-slot="ticket-event-live"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-label"
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-brand-text" />
              Đang diễn ra
            </span>
          ) : null}
        </div>
        <ul className="flex flex-col gap-1 text-meta text-muted-foreground">
          <li className="flex items-start gap-1.5">
            <CalendarDays aria-hidden="true" className="mt-px size-4 shrink-0" />
            {/* Dòng gọn chỉ để nhìn (đầu không có năm, "→" đọc thành tên ký hiệu); trình đọc màn hình đọc bản đầy đủ. */}
            <span aria-hidden="true" data-slot="ticket-event-time" className="min-w-0 wrap-break-word tabular-nums">
              {keepEnds(formatEventSpan(head.startsAt, head.endsAt))}
            </span>
            <span data-slot="ticket-event-time-full" className="sr-only">
              {formatEventTimeRange(head.startsAt, head.endsAt)}
            </span>
          </li>
          {head.venue ? (
            <li className="flex items-start gap-1.5">
              <MapPin aria-hidden="true" className="mt-px size-4 shrink-0" />
              <span data-slot="ticket-event-venue" className="min-w-0 wrap-break-word">
                {head.venue}
              </span>
            </li>
          ) : null}
          <li className="flex items-start gap-1.5">
            <Ticket aria-hidden="true" className="mt-px size-4 shrink-0" />
            <span data-slot="ticket-event-count" className="min-w-0 tabular-nums">
              {ticketCount} Vé · {orderCount} Đơn
            </span>
          </li>
        </ul>
      </div>
      <ul aria-label="Đơn của Sự kiện" className="flex flex-col gap-2">
        {props.variant === 'upcoming'
          ? props.group.orders.map((order) => (
              <OrderBlock key={order.orderCode} order={order}>
                {order.tickets.map((t) => (
                  <TicketLine
                    key={t.id}
                    describedBy={titleId}
                    id={t.id}
                    ticketTypeName={t.ticketTypeName}
                    seq={t.seq}
                    count={t.count}
                    status={t.status}
                  />
                ))}
              </OrderBlock>
            ))
          : props.group.orders.map((order) => (
              <OrderBlock key={order.orderCode} order={order}>
                {order.tickets.map((t) => (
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
              </OrderBlock>
            ))}
      </ul>
    </article>
  );
}
