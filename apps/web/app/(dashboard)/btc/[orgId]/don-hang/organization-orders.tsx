'use client';

import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  displayBuyerPhone,
  formatVnd,
  OrganizationSection,
  organizationSectionPath,
  type OrganizationOrderPage,
  type OrganizationOrderRow,
} from '@tickee/contracts';
import { ReceiptText, SearchX } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { Pagination } from '@/components/tickee/pagination';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { eventsQueryKey, fetchEvents } from '@/lib/event/api';
import {
  fetchOrganizationOrders,
  isOrgOrdersFiltered,
  NO_ORG_ORDERS_FILTER,
  ORG_ORDERS_REFRESH_MS,
  organizationOrdersQueryKey,
  orgOrdersFilterFromParams,
  orgOrdersQuery,
  type OrganizationOrdersFilter,
} from '@/lib/reporting/dashboard';
import { orderItemsLabel, orderTimeLines } from '@/lib/reporting/orders';
import { orderStatusBadge, reviewItemLine } from '@/lib/reporting/overview';
import { pageCountOf, pagingFromParams, type Paging } from '@/lib/reporting/pagination';
import { cn } from '@/lib/utils';

import { OrderSheet } from '../su-kien/[eventId]/order-sheet';
import { ClearFiltersButton, FilterChips, SearchForm } from '../su-kien/[eventId]/orders-toolbar';

type OpenOrder = (order: OrganizationOrderRow, opener: HTMLElement | null) => void;

/**
 * Ô chọn Sự kiện: "Tất cả Sự kiện" hoặc một Sự kiện của BTC (danh sách dùng chung cache với trang Sự kiện). Nhãn "Sự
 * kiện" chỉ cho trình đọc màn hình: lựa chọn đầu "Tất cả Sự kiện" đã nói đủ, để ô nằm cùng hàng với ô tìm.
 */
function EventSelect({
  orgId,
  eventId,
  onSelect,
}: {
  orgId: string;
  eventId: string | null;
  onSelect: (eventId: string | null) => void;
}) {
  const id = useId();
  const events = useQuery({ queryKey: eventsQueryKey(orgId), queryFn: ({ signal }) => fetchEvents(orgId, signal) });
  return (
    <div data-slot="order-event-filter" className="flex min-w-0 flex-col md:w-64">
      <Label htmlFor={id} className="sr-only">
        Sự kiện
      </Label>
      <select
        id={id}
        value={eventId ?? ''}
        onChange={(event) => onSelect(event.target.value === '' ? null : event.target.value)}
        className="h-11 w-full min-w-0 cursor-pointer truncate rounded-sm border border-input bg-card px-3.5 text-body text-foreground"
      >
        <option value="">Tất cả Sự kiện</option>
        {(events.data ?? []).map((event) => (
          <option key={event.id} value={event.id}>
            {event.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function StatusLines({ order }: { order: OrganizationOrderRow }) {
  const badge = orderStatusBadge(order.status);
  const line = reviewItemLine(order);
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      {line ? <span className="text-caption whitespace-normal text-warning-text">{line}</span> : null}
    </span>
  );
}

/** Từ `md`: bảng. Chỉ nút Mã Đơn mở `Sheet` (bôi đen email hay SĐT để chép không mở `Sheet`). */
function OrdersTable({ orders, now, onOpen }: { orders: OrganizationOrderRow[]; now: number; onOpen: OpenOrder }) {
  return (
    <div className="hidden md:block" data-slot="organization-orders-table">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Mã Đơn</TableHead>
            <TableHead>Người mua</TableHead>
            <TableHead>Sự kiện · Vé</TableHead>
            <TableHead className="text-right">Số tiền</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>Thời gian</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.code} data-slot="organization-order-row" className="hover:bg-transparent">
              <TableCell className="align-top">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  data-slot="organization-order-open"
                  data-order-code={order.code}
                  onClick={(event) => onOpen(order, event.currentTarget)}
                  className="cursor-pointer text-left font-mono text-code-sm underline-offset-4 hover:underline"
                >
                  {order.code}
                </button>
              </TableCell>
              <TableCell className="max-w-56 align-top whitespace-normal">
                <span className="flex min-w-0 flex-col">
                  <span className="text-label wrap-break-word">{order.buyerName}</span>
                  <span className="text-body-sm break-all text-muted-foreground">{order.buyerEmail}</span>
                  <span className="text-body-sm text-muted-foreground tabular-nums">{displayBuyerPhone(order.buyerPhone)}</span>
                </span>
              </TableCell>
              <TableCell className="max-w-56 align-top whitespace-normal">
                <span className="flex min-w-0 flex-col">
                  <span className="text-label wrap-break-word">{order.eventName}</span>
                  <span className="text-body-sm text-muted-foreground">{orderItemsLabel(order.items)}</span>
                </span>
              </TableCell>
              <TableCell className="text-right align-top tabular-nums">{formatVnd(order.totalAmount)}</TableCell>
              <TableCell className="align-top">
                <StatusLines order={order} />
              </TableCell>
              <TableCell className="align-top text-muted-foreground tabular-nums">
                {orderTimeLines(order, now).map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Dưới `md`: danh sách thẻ; mỗi thẻ là một nút mở `Sheet`. */
function OrdersCards({ orders, now, onOpen }: { orders: OrganizationOrderRow[]; now: number; onOpen: OpenOrder }) {
  return (
    <ul className="flex flex-col divide-y divide-border md:hidden" data-slot="organization-orders-list">
      {orders.map((order) => {
        const badge = orderStatusBadge(order.status);
        const line = reviewItemLine(order);
        return (
          <li key={order.code}>
            <button
              type="button"
              aria-haspopup="dialog"
              data-slot="organization-order-card"
              data-order-code={order.code}
              onClick={(event) => onOpen(order, event.currentTarget)}
              className="flex w-full cursor-pointer items-start justify-between gap-stack py-stack text-left"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-label wrap-break-word">{order.buyerName}</span>
                <span className="text-body-sm wrap-break-word text-muted-foreground">{order.eventName}</span>
                <span className="text-body-sm wrap-break-word text-muted-foreground tabular-nums">
                  <span className="font-mono">{order.code}</span> · {orderItemsLabel(order.items)}
                </span>
                <span className="text-body-sm break-all text-muted-foreground">{order.buyerEmail}</span>
                <span className="text-body-sm text-muted-foreground tabular-nums">
                  {displayBuyerPhone(order.buyerPhone)} · {orderTimeLines(order, now).join(' · ')}
                </span>
                {line ? <span className="text-caption text-warning-text">{line}</span> : null}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-label tabular-nums">{formatVnd(order.totalAmount)}</span>
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Thân của khung "Đơn hàng": một trang Đơn (`query` do trang giữ, để chip có số Đơn), chân phân trang theo số trang và
 * `Sheet` chi tiết (`Sheet` của tab Đơn, đọc route chi tiết của Sự kiện của Đơn). Đổi trang: trang cũ mờ đi tới khi trang
 * mới về, rồi focus về đầu danh sách. Trang trên URL quá trang cuối → về trang cuối.
 */
function Results({
  orgId,
  filter,
  paging,
  query,
  onPagingChange,
  onClearFilter,
}: {
  orgId: string;
  filter: OrganizationOrdersFilter;
  paging: Paging;
  query: UseQueryResult<OrganizationOrderPage>;
  onPagingChange: (paging: Paging) => void;
  onClearFilter: () => void;
}) {
  const [selected, setSelected] = useState<OrganizationOrderRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const regionRef = useRef<HTMLElement>(null);
  const pageChanged = useRef(false);

  const openOrder: OpenOrder = (order, element) => {
    opener.current = element;
    setSelected(order);
    setSheetOpen(true);
  };
  const returnFocus = () => {
    if (opener.current?.isConnected) opener.current.focus();
    else regionRef.current?.focus();
  };

  const data = query.data;
  const stale = query.isPlaceholderData;
  useEffect(() => {
    if (!data || stale || !pageChanged.current) return;
    pageChanged.current = false;
    regionRef.current?.focus();
    regionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [data, stale]);

  const lastPage = data ? pageCountOf(data.total, paging.pageSize) : 1;
  const beyondEnd = !!data && !stale && data.orders.length === 0 && data.total > 0 && paging.page > lastPage;
  const pagingRef = useRef(onPagingChange);
  pagingRef.current = onPagingChange;
  useEffect(() => {
    if (beyondEnd) pagingRef.current({ page: lastPage, pageSize: paging.pageSize });
  }, [beyondEnd, lastPage, paging.pageSize]);

  const goTo = (next: Paging) => {
    pageChanged.current = true;
    onPagingChange(next);
  };

  const skeleton = (
    <div
      role="status"
      aria-busy="true"
      data-slot="organization-orders-skeleton"
      className="flex flex-col gap-stack p-card-padding md:p-5"
    >
      <span className="sr-only">Đang tải danh sách Đơn</span>
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
    </div>
  );

  if (!data) {
    if (!query.isError || handledElsewhere(query.error)) return skeleton;
    return (
      <div className="p-card-padding md:p-5">
        <StatusBanner
          tone="danger"
          title="Chưa tải được danh sách Đơn"
          description={messageOf(query.error)}
          action={
            <Button type="button" variant="link" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      </div>
    );
  }

  let content: ReactNode;
  if (data.orders.length > 0) {
    const now = Date.now();
    content = (
      <section
        ref={regionRef}
        tabIndex={-1}
        aria-label="Danh sách Đơn"
        aria-busy={stale || undefined}
        data-slot="organization-orders"
        className={cn('flex min-w-0 flex-col px-card-padding py-2 transition-opacity md:px-5', stale && 'opacity-60')}
      >
        <OrdersTable orders={data.orders} now={now} onOpen={openOrder} />
        <OrdersCards orders={data.orders} now={now} onOpen={openOrder} />
      </section>
    );
  } else if (data.total === 0 && !isOrgOrdersFiltered(filter)) {
    content = (
      <EmptyState
        icon={ReceiptText}
        title="Chưa có Đơn nào."
        description="Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây."
        className="px-card-padding"
        action={
          <Button asChild variant="secondary">
            <Link href={organizationSectionPath(orgId, OrganizationSection.EVENTS)}>Xem Sự kiện</Link>
          </Button>
        }
      />
    );
  } else if (beyondEnd) {
    content = skeleton;
  } else {
    content = (
      <EmptyState
        icon={SearchX}
        title="Không có Đơn nào khớp bộ lọc."
        className="px-card-padding"
        action={
          isOrgOrdersFiltered(filter) ? (
            <Button type="button" variant="secondary" onClick={onClearFilter}>
              Bỏ lọc
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {content}
      {data.total > 0 ? (
        <Pagination
          data-slot="organization-orders-pager"
          label="Phân trang Đơn"
          page={paging.page}
          pageSize={paging.pageSize}
          total={data.total}
          onPageChange={(page) => goTo({ page, pageSize: paging.pageSize })}
          onPageSizeChange={(pageSize) => goTo({ page: 1, pageSize })}
          className="border-t border-border px-card-padding py-3 md:px-5"
        />
      ) : null}
      {selected ? (
        <OrderSheet
          orgId={orgId}
          eventId={selected.eventId}
          order={selected}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          returnFocus={returnFocus}
        />
      ) : null}
    </>
  );
}

/**
 * Mục "Đơn hàng" của BTC: Đơn mua vé của khách ở mọi Sự kiện, trong một khung `card` như tab Đơn của Sự kiện (01/12/2026):
 * hàng công cụ (chip trạng thái kèm số Đơn, ô tìm theo mã Đơn/email/SĐT đầy đủ, ô chọn Sự kiện, "Bỏ lọc"), danh sách và
 * chân phân trang theo số trang. Bộ lọc và trang nằm trên URL (`?trangThai=…&suKien=…&tim=…&trang=…&moiTrang=…`, F5 vẫn
 * giữ), đổi bằng `history.replaceState`; đổi bộ lọc hay số Đơn mỗi trang thì về trang đầu. Tự tải lại mỗi 30 giây và khi
 * quay lại tab. Xuất CSV và thao tác Cần xử lý vẫn ở trang của từng Sự kiện và trang Cần xử lý.
 */
export function OrganizationOrders() {
  const organization = useCurrentOrganization();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = orgOrdersFilterFromParams(searchParams);
  const paging = pagingFromParams(searchParams);
  const show = (nextFilter: OrganizationOrdersFilter, nextPaging: Paging) => {
    const query = orgOrdersQuery(nextFilter, nextPaging);
    window.history.replaceState(null, '', query === '' ? pathname : `${pathname}?${query}`);
  };
  /** Đổi bộ lọc: về trang đầu, giữ số Đơn mỗi trang. */
  const setFilter = (next: OrganizationOrdersFilter) => show(next, { page: 1, pageSize: paging.pageSize });

  const query = useQuery({
    queryKey: organizationOrdersQueryKey(organization.id, filter, paging),
    queryFn: ({ signal }) => fetchOrganizationOrders(organization.id, filter, paging, signal),
    refetchInterval: ORG_ORDERS_REFRESH_MS,
    placeholderData: keepPreviousData,
  });

  return (
    <div data-slot="organization-orders-page" className="flex min-w-0 flex-col gap-section pt-2">
      <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Đơn hàng' }])} title="Đơn hàng" />
      <section aria-label="Đơn của BTC" className="flex min-w-0 flex-col rounded-xl bg-card shadow-card">
        <div
          data-slot="organization-orders-toolbar"
          className="flex min-w-0 flex-col gap-3 border-b border-border p-card-padding md:p-5"
        >
          <FilterChips
            status={filter.status}
            counts={query.data?.counts}
            onSelect={(status) => setFilter({ ...filter, status })}
          />
          <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-start">
            <SearchForm
              className="md:max-w-md md:flex-1"
              search={filter.search}
              onSearch={(search) => setFilter({ ...filter, search })}
            />
            <EventSelect
              orgId={organization.id}
              eventId={filter.eventId}
              onSelect={(eventId) => setFilter({ ...filter, eventId })}
            />
            {isOrgOrdersFiltered(filter) ? (
              <div className="md:ml-auto">
                <ClearFiltersButton onClear={() => setFilter(NO_ORG_ORDERS_FILTER)} />
              </div>
            ) : null}
          </div>
        </div>
        <Results
          orgId={organization.id}
          filter={filter}
          paging={paging}
          query={query}
          onPagingChange={(next) => show(filter, next)}
          onClearFilter={() => setFilter(NO_ORG_ORDERS_FILTER)}
        />
      </section>
    </div>
  );
}
