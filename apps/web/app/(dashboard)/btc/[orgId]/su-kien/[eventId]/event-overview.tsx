'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ErrorCode,
  EventOrderFilter,
  eventOverviewLiveApiPath,
  formatVnd,
  type EventOverview,
  type EventOverviewTicketType,
  type RecentOrder,
} from '@tickee/contracts';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { toast } from 'sonner';

import { ProgressBar } from '@/components/tickee/progress-bar';
import { StatCard, statCardClasses } from '@/components/tickee/stat-card';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import {
  CHECKIN_PROGRESS_LABEL,
  CHECKIN_PROGRESS_TOTAL,
  progressLabel,
  progressValueText,
} from '@/lib/checkin/progress-view';
import { useLiveResource } from '@/lib/realtime/use-live-resource';
import { eventOverviewQueryKey, fetchEventOverview } from '@/lib/reporting/api';
import { ALL_ORDERS_LINK, eventOrdersTabPath } from '@/lib/reporting/orders';
import {
  checkinCardCaption,
  eventOverviewPollInterval,
  isSoldOut,
  orderStatusBadge,
  orderTimeLabel,
  OVERVIEW_OFFLINE_TOAST,
  OVERVIEW_OFFLINE_TOAST_ID,
  remainingLabel,
  revenueCaption,
  reviewLine,
  SOLD_OUT_LABEL,
  ticketCountLabel,
  TICKET_TYPES_TITLE,
  ticketTypePriceLabel,
  ticketTypesSoldSummary,
  ticketTypeStockLine,
  updatedAtLabel,
} from '@/lib/reporting/overview';
import { eventRefundsQueryPrefix } from '@/lib/reporting/refunds';
import { NEEDS_ACTION_LINK, needsActionValue } from '@/lib/reporting/review-queue';
import { cn } from '@/lib/utils';

import { RefundSection } from './refund-section';

/** Badge trạng thái kèm dòng loại Cần xử lý (nếu có). */
function OrderStatusCell({ order }: { order: RecentOrder }) {
  const badge = orderStatusBadge(order.status);
  const line = reviewLine(order);
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      {line ? (
        <span data-slot="review-line" className="text-caption whitespace-normal text-warning-text">
          {line}
        </span>
      ) : null}
    </div>
  );
}

/** Từ `md` trở lên: bảng Mã Đơn · Người mua · Vé · Số tiền · Trạng thái · Thời gian. */
function OrdersTable({ orders, now }: { orders: RecentOrder[]; now: number }) {
  return (
    <div className="hidden md:block" data-slot="recent-orders-table">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Mã Đơn</TableHead>
            <TableHead>Người mua</TableHead>
            <TableHead>Vé</TableHead>
            <TableHead className="text-right">Số tiền</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>Thời gian</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.code} data-slot="recent-order-row" className="hover:bg-transparent">
              <TableCell className="align-top font-mono text-code-sm">{order.code}</TableCell>
              <TableCell className="align-top text-label whitespace-normal wrap-break-word">{order.buyerName}</TableCell>
              <TableCell className="align-top tabular-nums">{ticketCountLabel(order.ticketCount)}</TableCell>
              <TableCell className="text-right align-top tabular-nums">{formatVnd(order.totalAmount)}</TableCell>
              <TableCell className="align-top">
                <OrderStatusCell order={order} />
              </TableCell>
              <TableCell className="align-top text-muted-foreground tabular-nums">
                {orderTimeLabel(order.createdAt, now)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Dưới `md`: danh sách thẻ — tên, mã Đơn · số Vé · giờ, dòng loại; số tiền và badge bên phải. */
function OrdersList({ orders, now }: { orders: RecentOrder[]; now: number }) {
  return (
    <ul className="flex flex-col divide-y divide-border md:hidden" data-slot="recent-orders-list">
      {orders.map((order) => {
        const line = reviewLine(order);
        const badge = orderStatusBadge(order.status);
        return (
          <li key={order.code} data-slot="recent-order-card" className="flex items-start justify-between gap-stack py-stack">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-label wrap-break-word">{order.buyerName}</p>
              <p className="text-body-sm text-muted-foreground tabular-nums">
                <span className="font-mono">{order.code}</span> · {ticketCountLabel(order.ticketCount)} ·{' '}
                {orderTimeLabel(order.createdAt, now)}
              </p>
              {line ? (
                <p data-slot="review-line" className="text-caption text-warning-text">
                  {line}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <p className="text-label tabular-nums">{formatVnd(order.totalAmount)}</p>
              <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * `recent-orders-block` (card sáng phẳng, bo `rounded.xl`, hairline): 5 Đơn mới nhất; chưa có Đơn → "Chưa có Đơn nào.".
 * `text-link` "Xem tất cả Đơn" (không mũi tên) sang tab Đơn (Story 6.1; chuyển tab ngay trong trang). Dòng phụ Cần xử lý
 * (`review-line`) là `caption` màu `warning` (DESIGN.md › data-table).
 */
function RecentOrdersBlock({ orgId, eventId, orders }: { orgId: string; eventId: string; orders: RecentOrder[] }) {
  const headingId = useId();
  const now = Date.now();
  return (
    <section
      aria-labelledby={headingId}
      data-slot="recent-orders-block"
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-stack gap-y-1">
        <h2 id={headingId} className="text-title">
          Đơn gần đây
        </h2>
        <Link
          href={eventOrdersTabPath(orgId, eventId)}
          data-slot="all-orders-link"
          className="text-label text-brand-text underline underline-offset-4"
        >
          {ALL_ORDERS_LINK}
        </Link>
      </div>
      {orders.length === 0 ? (
        <p data-slot="recent-orders-empty" className="text-body text-muted-foreground">
          Chưa có Đơn nào.
        </p>
      ) : (
        <>
          <OrdersTable orders={orders} now={now} />
          <OrdersList orders={orders} now={now} />
        </>
      )}
    </section>
  );
}

/**
 * `needs-action-card` (khung `stat-card` sáng cạnh các thẻ số liệu, Story 4.3): số mục Cần xử lý `open` của Sự kiện. Giá
 * trị là một câu nên dùng chữ `h2` 28px đậm, không cỡ số `figure`, và xuống dòng ở dấu cách khi thẻ hẹp. Có mục → "{n} mục
 * Cần xử lý" kèm `text-link` ở chân thẻ sang tab Đơn đã lọc Cần xử lý (Story 6.1; `?tab=don&trangThai=can-xu-ly`, chuyển
 * tab ngay trong trang). 0 mục → "Không có gì cần xử lý.", không liên kết.
 */
function NeedsActionCard({
  orgId,
  eventId,
  count,
  className,
}: {
  orgId: string;
  eventId: string;
  count: number;
  className?: string;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-slot="needs-action-card"
      className={cn(statCardClasses.root, className)}
    >
      <h2 id={headingId} className={statCardClasses.label}>
        Cần xử lý
      </h2>
      <p data-slot="needs-action-value" className="text-h2 tabular-nums">
        {needsActionValue(count)}
      </p>
      {count > 0 ? (
        <Link
          href={eventOrdersTabPath(orgId, eventId, { status: EventOrderFilter.NEEDS_ACTION, search: null })}
          className="mt-auto self-start text-label text-brand-text underline underline-offset-4"
        >
          {NEEDS_ACTION_LINK}
        </Link>
      ) : null}
    </section>
  );
}

/**
 * `stat-card` check-in (Story 6.2, UX-DR35): thẻ sáng, cùng khuôn với thẻ tổng của tab Check-in (`checkin-progress`):
 * "k/N" Vé hợp lệ đã check-in, `progress-bar` rãnh `sunken` phần đầy mực (tối: chanh). Không phải khối mực: mỗi màn chỉ
 * ô Doanh thu là mực. Dòng phụ "Cập nhật liên tục" khi SSE đang nối; số liệu có thể đã cũ → không có dòng phụ (nhãn
 * "Cập nhật lúc…" ở đầu khối đã báo), khi đó thanh dồn xuống chân thẻ.
 */
function CheckinStatCard({ checkin, caption }: { checkin: EventOverview['checkin']; caption: string | null }) {
  const { checkedInCount, validTicketCount } = checkin;
  return (
    <StatCard
      label={CHECKIN_PROGRESS_LABEL}
      value={progressLabel(checkedInCount, validTicketCount)}
      meter={
        <ProgressBar
          tone="card"
          value={checkedInCount}
          max={validTicketCount}
          label={CHECKIN_PROGRESS_TOTAL}
          valueText={progressValueText(checkedInCount, validTicketCount)}
        />
      }
      caption={caption}
    />
  );
}

/** Hạng vé hết suất: " · Hết vé" (chữ, không chỉ dựa vào màu; không ngắt dòng giữa chữ). Còn suất → không có gì. */
function SoldOutSuffix({ type }: { type: EventOverviewTicketType }) {
  if (!isSoldOut(type)) return null;
  return (
    <>
      {' · '}
      <span data-slot="sold-out" className="whitespace-nowrap text-muted-foreground">
        {SOLD_OUT_LABEL}
      </span>
    </>
  );
}

/** Tiêu đề cột của bảng Hạng vé: `caption-strong` (600), như mặc định của `TableHead` (Story 12.10). */
const TABLE_HEAD = 'text-caption-strong font-semibold';

/**
 * Từ `md` trở lên: bảng phẳng Hạng vé (tên đậm, giá `caption` muted) · Đã bán (thanh mini 48×6 cạnh số) · Đang giữ chỗ ·
 * Còn lại; số tabular căn phải. Hình `data-table` (DESIGN.md): tiêu đề cột `caption-strong`, ô `body-sm`, hàng không hover.
 * Số Đã bán nằm trong ô rộng tối thiểu 5 chữ số (tới 99.999 Vé, số không có dấu chấm), để thanh mini các hàng thẳng cột.
 */
function TicketTypesTable({ types }: { types: EventOverviewTicketType[] }) {
  return (
    <div className="hidden md:block" data-slot="ticket-types-table">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={TABLE_HEAD}>Hạng vé</TableHead>
            <TableHead className={cn(TABLE_HEAD, 'text-right')}>Đã bán</TableHead>
            <TableHead className={cn(TABLE_HEAD, 'text-right')}>Đang giữ chỗ</TableHead>
            <TableHead className={cn(TABLE_HEAD, 'text-right')}>Còn lại</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {types.map((type, index) => (
            // api không trả id; thứ tự Hạng vé cố định (tạo trước đứng trước).
            <TableRow key={index} data-slot="ticket-type-row" className="hover:bg-transparent">
              <TableCell className="align-top text-body-sm whitespace-normal">
                <span className="block font-semibold wrap-break-word">{type.name}</span>{' '}
                <span className="block text-caption text-muted-foreground tabular-nums">{ticketTypePriceLabel(type)}</span>
              </TableCell>
              <TableCell className="text-right align-top text-body-sm tabular-nums">
                <span className="inline-flex items-center gap-2">
                  {/* Thanh mini Đã bán / sức chứa: số đứng ngay cạnh nên ẩn với trình đọc màn hình. */}
                  <ProgressBar
                    tone="card"
                    aria-hidden="true"
                    value={type.sold}
                    max={type.capacity}
                    label={type.name}
                    className="h-1.5 w-12 shrink-0"
                  />
                  <span className="min-w-[5ch]">{type.sold}</span>
                </span>
              </TableCell>
              <TableCell className="text-right align-top text-body-sm tabular-nums">{type.held}</TableCell>
              <TableCell className="text-right align-top text-body-sm tabular-nums">
                {remainingLabel(type)}
                <SoldOutSuffix type={type} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Dưới `md`: mỗi Hạng vé hai dòng — "tên · giá", rồi "Đã bán 30 · Đang giữ 0 · Còn 2 / 32" (hết thì "· Hết vé"). */
function TicketTypesList({ types }: { types: EventOverviewTicketType[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border md:hidden" data-slot="ticket-types-list">
      {types.map((type, index) => (
        <li key={index} data-slot="ticket-type-item" className="flex min-w-0 flex-col gap-0.5 py-stack">
          <p data-slot="ticket-type-name" className="text-label wrap-break-word">
            {type.name} <span className="text-muted-foreground tabular-nums">· {ticketTypePriceLabel(type)}</span>
          </p>
          <p data-slot="ticket-type-stock" className="text-body-sm text-muted-foreground tabular-nums">
            {ticketTypeStockLine(type)}
            <SoldOutSuffix type={type} />
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * Khối "Vé theo Hạng vé" (Story 6.2, FR-31; `card` sáng bo `rounded.xl`, không mực): tổng "đã bán/sức chứa Vé đã bán" bên phải tiêu
 * đề; bảng từ `md`, danh sách dưới `md`. Không có cột doanh thu theo Hạng vé (lệch có chủ đích so với mockup:
 * `paid_amount` là của cả Đơn). Nơi gọi không render khi Sự kiện chưa có Hạng vé nào.
 */
function TicketTypesBlock({ types }: { types: EventOverviewTicketType[] }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      data-slot="ticket-types-block"
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-stack gap-y-1">
        <h2 id={headingId} className="text-title">
          {TICKET_TYPES_TITLE}
        </h2>
        <p data-slot="ticket-types-summary" className="text-body-sm text-muted-foreground tabular-nums">
          {ticketTypesSoldSummary(types)}
        </p>
      </div>
      <TicketTypesTable types={types} />
      <TicketTypesList types={types} />
    </section>
  );
}

function OverviewSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="event-overview-skeleton" className="flex flex-col gap-section">
      <span className="sr-only">Đang tải số liệu Sự kiện</span>
      <div className="grid gap-grid-gap md:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="min-h-[150px] rounded-xl" />
        <Skeleton className="min-h-[150px] rounded-xl" />
        <Skeleton className="min-h-[150px] rounded-xl md:col-span-2 lg:col-span-1" />
      </div>
      <Skeleton className="h-40 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}

/**
 * Các khối đầu tab Tổng quan (Story 3.11, FR-31, UX-DR35): hàng số liệu `stat-card` doanh thu (chỉ Đơn Đã thanh toán,
 * tiền đã nhận) · `stat-card` check-in (Story 6.2) · `needs-action-card` (số mục Cần xử lý, Story 4.3) — một cột dưới
 * `md`, ba cột từ `lg`; khối "Vé theo Hạng vé" (Story 6.2) và `recent-orders-block` 5 Đơn mới nhất. Tự cập nhật qua
 * `useLiveResource` + `GET …/overview/live` (tín hiệu `event_orders_changed`, `event_checkins_changed` hoặc
 * `org_review_items_changed` → tải lại REST); không có SSE thì polling 10 giây. Mất mạng → một toast mỗi lần mất mạng,
 * số liệu giữ giá trị cuối kèm "Cập nhật lúc HH:MM"; có mạng lại thì tải lại và ẩn nhãn. Lần tải lại lỗi khác (vd. 5xx)
 * khi đã có dữ liệu → cùng nhãn, không toast; tải lại được thì ẩn. Tải lần đầu lỗi → banner trong khối kèm "Thử lại";
 * `401` → đăng nhập. Chỉ render cho Sự kiện không ở `draft` (nơi gọi quyết).
 *
 * Sự kiện đã hủy (`cancelled`, Story 7.2): banner "{n} Đơn cần hoàn tiền" và danh sách hoàn tiền (`RefundSection`) đứng
 * đầu, tự tải không chờ số liệu Tổng quan (hiện cả khi Tổng quan đang tải hay lỗi); chúng tải lại theo tín hiệu của chính
 * stream này (`onSignal`), không mở luồng SSE thứ hai. Trả các khối ngang hàng (fragment) trong cột của nơi gọi.
 */
export function EventOverviewLive({
  orgId,
  eventId,
  cancelled = false,
  cancelledByPlatform = false,
}: {
  orgId: string;
  eventId: string;
  cancelled?: boolean;
  /** Quản trị Tingee đã hủy Sự kiện (Story 7.5): banner hoàn tiền thêm câu "Tingee đã hủy Sự kiện này.". */
  cancelledByPlatform?: boolean;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const { query, offline, connected } = useLiveResource({
    queryKey: eventOverviewQueryKey(orgId, eventId),
    queryFn: (signal) => fetchEventOverview(orgId, eventId, signal),
    livePath: eventOverviewLiveApiPath(orgId, eventId),
    pollInterval: eventOverviewPollInterval,
    onSignal: cancelled
      ? () => void queryClient.invalidateQueries({ queryKey: eventRefundsQueryPrefix(orgId, eventId) })
      : undefined,
  });

  const unauthenticated = hasErrorCode(query.error, ErrorCode.UNAUTHENTICATED);
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const redirected = useRef(false);
  useEffect(() => {
    if (!unauthenticated || redirected.current) return;
    redirected.current = true;
    // Bỏ khỏi cache: quay lại sau đăng nhập không mang theo lỗi 401 cũ (sẽ đẩy về đăng nhập lần nữa).
    queryClient.removeQueries({ queryKey: eventOverviewQueryKey(orgId, eventId) });
    goToLoginRef.current();
  }, [unauthenticated, queryClient, orgId, eventId]);

  // Một toast mỗi lần mất mạng (`id` cố định: hiệu ứng chạy lại cũng chỉ một toast); có mạng lại thì gỡ toast.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (offline && !wasOffline.current) toast.warning(OVERVIEW_OFFLINE_TOAST, { id: OVERVIEW_OFFLINE_TOAST_ID });
    if (!offline && wasOffline.current) toast.dismiss(OVERVIEW_OFFLINE_TOAST_ID);
    wasOffline.current = offline;
  }, [offline]);
  useEffect(() => () => void toast.dismiss(OVERVIEW_OFFLINE_TOAST_ID), []);

  const data = query.data;
  // Số liệu đang hiện có thể đã cũ: mất mạng, hoặc lần tải lại gần nhất lỗi (vd. 5xx sau khi đã thử lại) mà vẫn còn dữ
  // liệu cũ. Lỗi do nơi khác xử lý (401…) không tính. Chỉ hiện nhãn, không thêm toast.
  const stale = offline || (query.isError && data !== undefined && !handledElsewhere(query.error));
  // Banner và danh sách hoàn tiền tự tải, không chờ số liệu Tổng quan (Tổng quan đang tải hay lỗi vẫn hiện).
  const refunds = cancelled ? (
    <RefundSection orgId={orgId} eventId={eventId} connected={connected} cancelledByPlatform={cancelledByPlatform} />
  ) : null;
  if (!data) {
    const pending = !query.isError || handledElsewhere(query.error);
    return (
      <>
        {refunds}
        {pending ? (
          <OverviewSkeleton />
        ) : (
          <div data-slot="event-overview-error">
            <StatusBanner
              tone="danger"
              title="Chưa tải được số liệu Sự kiện"
              description={messageOf(query.error)}
              action={
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  loading={query.isFetching}
                  onClick={() => void query.refetch()}
                >
                  Thử lại
                </Button>
              }
            />
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {refunds}
      <div data-slot="event-overview-live" className="flex min-w-0 flex-col gap-section">
        <div className="flex flex-col">
          {/* Vùng live luôn có trong DOM (rỗng thì không chiếm chỗ): nhãn hiện ra được đọc cho trình đọc màn hình. */}
          <div aria-live="polite" className="[&:not(:empty)]:mb-2">
            {stale ? (
              <p data-slot="overview-updated-at" className="text-body-sm text-muted-foreground tabular-nums">
                {updatedAtLabel(query.dataUpdatedAt)}
              </p>
            ) : null}
          </div>
          <div data-slot="overview-stats" className="grid gap-grid-gap md:grid-cols-2 lg:grid-cols-3">
            <StatCard
              variant="revenue"
              label="Doanh thu"
              value={formatVnd(data.revenue.amount)}
              caption={revenueCaption(data.revenue.paidOrders)}
            />
            <CheckinStatCard checkin={data.checkin} caption={checkinCardCaption({ connected, stale })} />
            <NeedsActionCard
              orgId={orgId}
              eventId={eventId}
              count={data.openReviewCount}
              className="md:col-span-2 lg:col-span-1"
            />
          </div>
        </div>
        {data.ticketTypes.length > 0 ? <TicketTypesBlock types={data.ticketTypes} /> : null}
        <RecentOrdersBlock orgId={orgId} eventId={eventId} orders={data.recentOrders} />
      </div>
    </>
  );
}
