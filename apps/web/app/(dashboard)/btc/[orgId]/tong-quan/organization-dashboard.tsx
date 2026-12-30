'use client';

import { useQuery } from '@tanstack/react-query';
import {
  DASHBOARD_RANGES,
  eventPath,
  formatVnd,
  OrganizationSection,
  organizationSectionPath,
  Permission,
  type DashboardRange,
  type DashboardRecentOrder,
  type DashboardTopEvent,
  type OrganizationDashboard,
} from '@tickee/contracts';
import { ArrowDownRight, ArrowUpRight, ChartColumn, Minus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useId, type ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { ProgressBar } from '@/components/tickee/progress-bar';
import { StatCard, statCardClasses } from '@/components/tickee/stat-card';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { canAccess } from '@/lib/organizer/nav';
import { fetchReviewQueueSummary, reviewQueueSummaryQueryKey } from '@/lib/reporting/api';
import {
  checkinRateLabel,
  DASHBOARD_RANGE_PARAM,
  DASHBOARD_REFRESH_MS,
  dashboardChange,
  dashboardRangeFromParams,
  dashboardRangeLabel,
  fetchOrganizationDashboard,
  ORG_ORDERS_EVENT_PARAM,
  ORG_ORDERS_STATUS_PARAM,
  organizationDashboardQueryKey,
  type DashboardChange,
} from '@/lib/reporting/dashboard';
import { ORDER_FILTER_SLUG } from '@/lib/reporting/orders';
import { orderStatusBadge, orderTimeLabel, ticketCountLabel } from '@/lib/reporting/overview';
import { cn } from '@/lib/utils';

import { RevenueChart } from './revenue-chart';

/**
 * Nút chọn khoảng thời gian (`segmented-control`, DESIGN.md): nhóm nút bật/tắt (`aria-pressed`) trên track `sunken` cao
 * 36, mục rộng ≥ 44 `caption-strong`. Khoảng đang chọn là khối nền mực chữ `ink-foreground` (tối: chanh `brand-dark`
 * chữ `on-brand`), không bóng. Cùng hình mục với tab của `product-demo` (Story 12.7). `forced-colors`: mục chọn nền
 * `Highlight` chữ `HighlightText` (Story 12.14-b).
 */
export function RangePicker({ value, onSelect }: { value: DashboardRange; onSelect: (days: DashboardRange) => void }) {
  return (
    <div
      role="group"
      aria-label="Khoảng thời gian"
      data-slot="dashboard-range"
      className="inline-flex h-9 items-center rounded-full bg-muted px-[3px]"
    >
      {DASHBOARD_RANGES.map((days) => {
        const active = days === value;
        return (
          <button
            key={days}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(days)}
            className={cn(
              'inline-flex min-h-7.5 min-w-11 cursor-pointer items-center justify-center rounded-full px-3 text-caption-strong transition-colors',
              active
                ? 'bg-stage text-stage-foreground dark:bg-primary dark:text-primary-foreground forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {dashboardRangeLabel(days)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * "+12% so với kỳ trước": mũi tên + chữ (chiều không chỉ thể hiện bằng màu). Trên thẻ sáng: tăng `success`, giảm
 * `danger`, "0%" muted. `onStage`: nằm trên ô Doanh thu (khối mực), luôn `ink-foreground`.
 */
function ChangeLine({ change, onStage = false }: { change: DashboardChange | null; onStage?: boolean }) {
  if (!change) return <span>Chưa có số liệu kỳ trước</span>;
  const Icon = change.direction === 'up' ? ArrowUpRight : change.direction === 'down' ? ArrowDownRight : Minus;
  const tone = onStage
    ? 'text-stage-foreground'
    : change.direction === 'up'
      ? 'text-success-text'
      : change.direction === 'down'
        ? 'text-danger-text'
        : 'text-muted-foreground';
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      <span data-slot="dashboard-change" data-direction={change.direction} className={cn('inline-flex items-center font-bold', tone)}>
        <Icon aria-hidden="true" className="size-4" />
        {change.label}
      </span>
      <span>so với kỳ trước</span>
    </span>
  );
}

/** Thẻ số liệu phụ, khung `stat-card` sáng (`statCardClasses`): nhãn, giá trị, thanh tiến độ nếu có, chân thẻ. */
function MetricCard({
  label,
  value,
  caption,
  meter,
  slot,
}: {
  label: string;
  value: string;
  caption: ReactNode;
  meter?: ReactNode;
  slot: string;
}) {
  return (
    <section data-slot={slot} className={statCardClasses.root}>
      <p className={statCardClasses.label}>{label}</p>
      <p data-slot="metric-value" className={statCardClasses.value}>
        {value}
      </p>
      {meter ? <div className="py-1.5">{meter}</div> : null}
      <p className={statCardClasses.caption}>{caption}</p>
    </section>
  );
}

function Panel({ title, action, slot, children }: { title: string; action?: ReactNode; slot: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-slot={slot}
      className="flex min-w-0 flex-col gap-stack rounded-xl bg-card p-card-padding shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-title">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** `text-link` (DESIGN.md): chữ `brand-text` `label`, gạch chân; không mũi tên. */
const linkClass = 'text-label text-brand-text underline underline-offset-4';

/** "Sự kiện bán chạy": tên (link sang Sự kiện), thanh tỉ lệ theo Sự kiện đứng đầu, tiền và số Vé. */
function TopEvents({ orgId, events }: { orgId: string; events: readonly DashboardTopEvent[] }) {
  if (events.length === 0) {
    return <p className="py-2 text-body text-muted-foreground">Chưa có Sự kiện nào bán được Vé trong khoảng này.</p>;
  }
  const max = Math.max(...events.map((event) => event.revenue), 0);
  return (
    <ol className="flex flex-col gap-stack">
      {events.map((event) => (
        <li key={event.eventId} data-slot="top-event" className="flex min-w-0 flex-col gap-1.5">
          <div className="flex min-w-0 items-baseline justify-between gap-3">
            <Link href={eventPath(orgId, event.eventId)} className="min-w-0 truncate text-label underline-offset-4 hover:underline">
              {event.name}
            </Link>
            <span className="shrink-0 text-label tabular-nums">{formatVnd(event.revenue)}</span>
          </div>
          <ProgressBar
            tone="card"
            value={event.revenue}
            max={max}
            label={event.name}
            valueText={`${formatVnd(event.revenue)}, ${event.paidOrders} Đơn, ${event.ticketsSold} Vé`}
          />
          <p className="text-caption text-muted-foreground tabular-nums">
            {event.paidOrders} Đơn · {ticketCountLabel(event.ticketsSold)}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** "Đơn gần đây": Người mua, mã Đơn · Sự kiện · giờ, tiền và trạng thái. */
function RecentOrders({ orders }: { orders: readonly DashboardRecentOrder[] }) {
  if (orders.length === 0) return <p className="py-2 text-body text-muted-foreground">Chưa có Đơn nào.</p>;
  const now = Date.now();
  return (
    <ul className="flex flex-col divide-y divide-border">
      {orders.map((order) => {
        const badge = orderStatusBadge(order.status);
        return (
          <li key={order.code} data-slot="dashboard-recent-order" className="flex items-start justify-between gap-stack py-2.5">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-label wrap-break-word">{order.buyerName}</span>
              <span className="text-caption wrap-break-word text-muted-foreground tabular-nums">
                <span className="font-mono">{order.code}</span> · {order.eventName} · {ticketCountLabel(order.ticketCount)} ·{' '}
                {orderTimeLabel(order.createdAt, now)}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-label tabular-nums">{formatVnd(order.totalAmount)}</span>
              <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="dashboard-skeleton" className="flex flex-col gap-section">
      <span className="sr-only">Đang tải số liệu</span>
      <div className="grid grid-cols-2 gap-grid-gap lg:grid-cols-4">
        <Skeleton className="col-span-2 min-h-[150px] rounded-xl" />
        <Skeleton className="min-h-[150px] rounded-xl" />
        <Skeleton className="min-h-[150px] rounded-xl" />
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

function DashboardBody({ orgId, data }: { orgId: string; data: OrganizationDashboard }) {
  const organization = useCurrentOrganization();
  const canReview = canAccess(organization, Permission.REVIEW_QUEUE_HANDLE);
  // Cùng khóa với badge "Cần xử lý" của khung dashboard (đã có sẵn trong cache).
  const review = useQuery({
    queryKey: reviewQueueSummaryQueryKey(orgId),
    queryFn: ({ signal }) => fetchReviewQueueSummary(orgId, signal),
    enabled: canReview,
  });
  const ordersPath = organizationSectionPath(orgId, OrganizationSection.ORDERS);
  const { totals, previous, checkin } = data;
  const empty = totals.paidOrders === 0 && previous.paidOrders === 0 && data.recentOrders.length === 0;
  const openReviews = review.data?.openCount ?? 0;

  return (
    <div className="flex min-w-0 flex-col gap-section">
      <div className="grid min-w-0 grid-cols-2 gap-grid-gap lg:grid-cols-4">
        <StatCard
          variant="revenue"
          className="col-span-2"
          label="Doanh thu"
          value={formatVnd(totals.revenue)}
          caption={<ChangeLine change={dashboardChange(totals.revenue, previous.revenue)} onStage />}
        />
        <MetricCard
          slot="metric-paid-orders"
          label="Đơn đã thanh toán"
          value={totals.paidOrders.toLocaleString('vi-VN')}
          caption={<ChangeLine change={dashboardChange(totals.paidOrders, previous.paidOrders)} />}
        />
        <MetricCard
          slot="metric-tickets"
          label="Vé đã bán"
          value={totals.ticketsSold.toLocaleString('vi-VN')}
          caption={<ChangeLine change={dashboardChange(totals.ticketsSold, previous.ticketsSold)} />}
        />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-grid-gap sm:grid-cols-3">
        <MetricCard
          slot="metric-checkin"
          label="Tỉ lệ check-in"
          value={checkinRateLabel(checkin.checkedInCount, checkin.validTicketCount)}
          meter={
            <ProgressBar
              tone="card"
              value={checkin.checkedInCount}
              max={checkin.validTicketCount}
              label="Tỉ lệ check-in"
              valueText={`${checkin.checkedInCount} trên ${checkin.validTicketCount} Vé đã check-in`}
            />
          }
          caption={`${checkin.checkedInCount.toLocaleString('vi-VN')}/${checkin.validTicketCount.toLocaleString('vi-VN')} Vé · mọi Sự kiện`}
        />
        <MetricCard
          slot="metric-pending"
          label="Đơn chờ thanh toán"
          value={data.pendingOrders.toLocaleString('vi-VN')}
          caption={
            <Link href={`${ordersPath}?${ORG_ORDERS_STATUS_PARAM}=${ORDER_FILTER_SLUG.pending}`} className={linkClass}>
              Xem các Đơn này
            </Link>
          }
        />
        {canReview ? (
          <MetricCard
            slot="metric-review"
            label="Cần xử lý"
            value={openReviews.toLocaleString('vi-VN')}
            caption={
              openReviews > 0 ? (
                <Link
                  href={organizationSectionPath(orgId, OrganizationSection.REVIEW_QUEUE)}
                  className="text-label font-bold text-danger-text underline underline-offset-4"
                >
                  Xử lý ngay
                </Link>
              ) : (
                'Không có gì cần xử lý'
              )
            }
          />
        ) : null}
      </div>

      {empty ? (
        <EmptyState
          icon={ChartColumn}
          title="Chưa có số liệu bán vé."
          description="Khi có Đơn đầu tiên, doanh thu và biểu đồ sẽ hiện ở đây."
          className="rounded-xl bg-card px-card-padding shadow-card"
          action={
            <Button asChild variant="secondary">
              <Link href={organizationSectionPath(orgId, OrganizationSection.EVENTS)}>Xem Sự kiện</Link>
            </Button>
          }
        />
      ) : (
        <>
          <Panel title="Doanh thu theo ngày" slot="dashboard-revenue">
            <RevenueChart days={data.daily} />
          </Panel>
          <div className="grid min-w-0 grid-cols-1 gap-grid-gap lg:grid-cols-2">
            <Panel title="Sự kiện bán chạy" slot="dashboard-top-events">
              <TopEvents orgId={orgId} events={data.topEvents} />
            </Panel>
            <Panel
              title="Đơn gần đây"
              slot="dashboard-recent-orders"
              action={
                <Link href={ordersPath} className={linkClass}>
                  Xem tất cả Đơn
                </Link>
              }
            >
              <RecentOrders orders={data.recentOrders} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Dashboard thống kê của BTC. Khoảng thời gian nằm trên URL (`?ngay=7|90`, 30 ngày là mặc định, không ghi), đổi bằng
 * `history.replaceState`. Số liệu tự tải lại mỗi phút và khi quay lại tab; đổi khoảng thì giữ số cũ tới khi số mới về.
 * Số tiền là tiền đã nhận của Đơn Đã thanh toán, tính theo lúc thanh toán.
 */
export function OrganizationDashboardView() {
  const organization = useCurrentOrganization();
  const pathname = usePathname();
  const days = dashboardRangeFromParams(useSearchParams());
  const dashboard = useQuery({
    queryKey: organizationDashboardQueryKey(organization.id, days),
    queryFn: ({ signal }) => fetchOrganizationDashboard(organization.id, days, signal),
    refetchInterval: DASHBOARD_REFRESH_MS,
    placeholderData: (previous) => previous,
  });
  const selectRange = (next: DashboardRange) => {
    if (next === days) return;
    window.history.replaceState(null, '', next === 30 ? pathname : `${pathname}?${DASHBOARD_RANGE_PARAM}=${next}`);
  };

  let body: ReactNode;
  if (dashboard.data) {
    body = <DashboardBody orgId={organization.id} data={dashboard.data} />;
  } else if (dashboard.isError && !handledElsewhere(dashboard.error)) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được số liệu"
        description={messageOf(dashboard.error)}
        action={
          <Button type="button" variant="link" size="sm" loading={dashboard.isFetching} onClick={() => void dashboard.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <DashboardSkeleton />;
  }

  return (
    <div data-slot="organization-dashboard" className="flex min-w-0 flex-col gap-section pt-2">
      <div className="flex flex-wrap items-end justify-between gap-stack">
        <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Tổng quan' }])} title="Tổng quan" />
        <RangePicker value={days} onSelect={selectRange} />
      </div>
      {body}
    </div>
  );
}
