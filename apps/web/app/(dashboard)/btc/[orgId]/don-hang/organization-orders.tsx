'use client';

import { useQuery } from '@tanstack/react-query';
import {
  displayBuyerPhone,
  formatVnd,
  OrganizationSection,
  organizationSectionPath,
  type OrganizationOrderFilter,
  type OrganizationOrderRow,
} from '@tickee/contracts';
import { Check, ReceiptText, SearchX } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { eventsQueryKey, fetchEvents } from '@/lib/event/api';
import {
  fetchOrganizationOrders,
  isOrgOrdersFiltered,
  NO_ORG_ORDERS_FILTER,
  ORG_ORDER_FILTER_CHIPS,
  ORG_ORDERS_REFRESH_MS,
  organizationOrdersQueryKey,
  orgOrdersFilterFromParams,
  orgOrdersQuery,
  type OrganizationOrdersFilter,
} from '@/lib/reporting/dashboard';
import { orderItemsLabel, orderTimeLines } from '@/lib/reporting/orders';
import { orderStatusBadge, reviewItemLine } from '@/lib/reporting/overview';
import { cn } from '@/lib/utils';

import { OrderSheet } from '../su-kien/[eventId]/order-sheet';
import { SearchForm } from '../su-kien/[eventId]/orders-toolbar';

type OpenOrder = (order: OrganizationOrderRow, opener: HTMLElement | null) => void;

/** Chip trạng thái: nút bật/tắt (`aria-pressed`), chip đang bật có dấu tích. */
function StatusChips({
  status,
  onSelect,
}: {
  status: OrganizationOrderFilter | null;
  onSelect: (status: OrganizationOrderFilter | null) => void;
}) {
  return (
    <div role="group" aria-label="Lọc theo trạng thái" data-slot="order-filter-chips" className="flex flex-wrap gap-2">
      {ORG_ORDER_FILTER_CHIPS.map((chip) => {
        const active = chip.status === status;
        return (
          <button
            key={chip.label}
            type="button"
            aria-pressed={active}
            data-slot="order-filter-chip"
            onClick={() => onSelect(chip.status)}
            className={cn(
              'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-label transition-colors',
              active
                ? 'border-transparent bg-secondary font-bold text-secondary-foreground'
                : 'border-border bg-card text-foreground hover:bg-accent',
            )}
          >
            {active ? <Check aria-hidden="true" className="size-4" /> : null}
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}

/** Ô chọn Sự kiện: "Tất cả Sự kiện" hoặc một Sự kiện của BTC (danh sách dùng chung cache với trang Sự kiện). */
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
    <div data-slot="order-event-filter" className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>Sự kiện</Label>
      <select
        id={id}
        value={eventId ?? ''}
        onChange={(event) => onSelect(event.target.value === '' ? null : event.target.value)}
        className="h-11 w-full min-w-0 cursor-pointer rounded-md border border-input bg-card px-3 text-body text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
      {line ? <span className="text-meta whitespace-normal text-muted-foreground">{line}</span> : null}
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
                  className="cursor-pointer text-left font-mono text-code underline-offset-4 hover:underline"
                >
                  {order.code}
                </button>
              </TableCell>
              <TableCell className="max-w-56 align-top whitespace-normal">
                <span className="flex min-w-0 flex-col">
                  <span className="text-label wrap-break-word">{order.buyerName}</span>
                  <span className="text-meta break-all text-muted-foreground">{order.buyerEmail}</span>
                  <span className="text-meta text-muted-foreground tabular-nums">{displayBuyerPhone(order.buyerPhone)}</span>
                </span>
              </TableCell>
              <TableCell className="max-w-56 align-top whitespace-normal">
                <span className="flex min-w-0 flex-col">
                  <span className="text-label wrap-break-word">{order.eventName}</span>
                  <span className="text-meta text-muted-foreground">{orderItemsLabel(order.items)}</span>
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
                <span className="text-meta wrap-break-word text-muted-foreground">{order.eventName}</span>
                <span className="text-meta wrap-break-word text-muted-foreground tabular-nums">
                  <span className="font-mono">{order.code}</span> · {orderItemsLabel(order.items)}
                </span>
                <span className="text-meta break-all text-muted-foreground">{order.buyerEmail}</span>
                <span className="text-meta text-muted-foreground tabular-nums">
                  {displayBuyerPhone(order.buyerPhone)} · {orderTimeLines(order, now).join(' · ')}
                </span>
                {line ? <span className="text-meta text-muted-foreground">{line}</span> : null}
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
 * Kết quả của một bộ lọc: phân trang bằng ngăn xếp cursor ("Trang trước"/"Trang sau", không đếm tổng). Nơi gọi đặt
 * `key` theo bộ lọc nên đổi bộ lọc là về trang đầu. Tự tải lại mỗi 30 giây và khi quay lại tab. `Sheet` chi tiết là
 * `Sheet` của tab Đơn (đọc route chi tiết của Sự kiện của Đơn).
 */
function Results({
  orgId,
  filter,
  onClearFilter,
}: {
  orgId: string;
  filter: OrganizationOrdersFilter;
  onClearFilter: () => void;
}) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1) ?? null;
  const query = useQuery({
    queryKey: organizationOrdersQueryKey(orgId, filter, cursor),
    queryFn: ({ signal }) => fetchOrganizationOrders(orgId, filter, cursor, signal),
    refetchInterval: ORG_ORDERS_REFRESH_MS,
  });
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
  useEffect(() => {
    if (!data || !pageChanged.current) return;
    pageChanged.current = false;
    regionRef.current?.focus();
    regionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [data]);
  const goTo = (next: string[]) => {
    pageChanged.current = true;
    setCursors(next);
  };

  if (!data) {
    if (!query.isError || handledElsewhere(query.error)) {
      return (
        <div role="status" aria-busy="true" data-slot="organization-orders-skeleton" className="flex flex-col gap-stack">
          <span className="sr-only">Đang tải danh sách Đơn</span>
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      );
    }
    return (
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
        data-slot="organization-orders"
        className="flex min-w-0 flex-col rounded-lg bg-card px-card-padding py-2 shadow-card"
      >
        <OrdersTable orders={data.orders} now={now} onOpen={openOrder} />
        <OrdersCards orders={data.orders} now={now} onOpen={openOrder} />
      </section>
    );
  } else if (cursors.length === 0 && !isOrgOrdersFiltered(filter)) {
    content = (
      <EmptyState
        icon={ReceiptText}
        title="Chưa có Đơn nào."
        description="Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây."
        className="rounded-lg bg-card px-card-padding shadow-card"
        action={
          <Button asChild variant="secondary">
            <Link href={organizationSectionPath(orgId, OrganizationSection.EVENTS)}>Xem Sự kiện</Link>
          </Button>
        }
      />
    );
  } else {
    content = (
      <EmptyState
        icon={SearchX}
        title="Không có Đơn nào khớp bộ lọc."
        className="rounded-lg bg-card px-card-padding shadow-card"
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
    <div className="flex min-w-0 flex-col gap-stack">
      {content}
      {cursors.length > 0 || data.nextCursor !== null ? (
        <nav aria-label="Phân trang Đơn" data-slot="organization-orders-pager" className="flex flex-wrap items-center gap-2">
          {cursors.length > 0 ? (
            <Button type="button" variant="secondary" onClick={() => goTo(cursors.slice(0, -1))}>
              Trang trước
            </Button>
          ) : null}
          <span className="text-meta text-muted-foreground tabular-nums">Trang {cursors.length + 1}</span>
          {data.nextCursor !== null ? (
            <Button type="button" variant="secondary" onClick={() => goTo([...cursors, data.nextCursor!])}>
              Trang sau
            </Button>
          ) : null}
        </nav>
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
    </div>
  );
}

/**
 * Mục "Đơn hàng" của BTC: Đơn mua vé của khách ở mọi Sự kiện. Chip trạng thái, ô chọn Sự kiện, ô tìm (mã Đơn, email,
 * SĐT đầy đủ); bộ lọc nằm trên URL (`?trangThai=…&suKien=…&tim=…`, F5 vẫn giữ), đổi bằng `history.replaceState`. Xuất
 * CSV và thao tác Cần xử lý vẫn ở trang của từng Sự kiện và trang Cần xử lý.
 */
export function OrganizationOrders() {
  const organization = useCurrentOrganization();
  const pathname = usePathname();
  const filter = orgOrdersFilterFromParams(useSearchParams());
  const setFilter = (next: OrganizationOrdersFilter) => {
    const query = orgOrdersQuery(next);
    window.history.replaceState(null, '', query === '' ? pathname : `${pathname}?${query}`);
  };

  return (
    <div data-slot="organization-orders-page" className="flex min-w-0 flex-col gap-section pt-2">
      <PageHeading eyebrow={organization.name} title="Đơn hàng" />
      <div className="flex min-w-0 flex-col gap-stack">
        <StatusChips status={filter.status} onSelect={(status) => setFilter({ ...filter, status })} />
        <div className="grid min-w-0 grid-cols-1 gap-stack md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
          <EventSelect
            orgId={organization.id}
            eventId={filter.eventId}
            onSelect={(eventId) => setFilter({ ...filter, eventId })}
          />
          <SearchForm search={filter.search} onSearch={(search) => setFilter({ ...filter, search })} />
        </div>
      </div>
      <Results
        key={orgOrdersQuery(filter)}
        orgId={organization.id}
        filter={filter}
        onClearFilter={() => setFilter(NO_ORG_ORDERS_FILTER)}
      />
    </div>
  );
}
