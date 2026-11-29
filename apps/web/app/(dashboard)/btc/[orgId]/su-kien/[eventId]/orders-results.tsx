'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ErrorCode, eventOverviewLiveApiPath, type EventDetail, type EventOrderRow } from '@tickee/contracts';
import { Copy, Inbox, SearchX } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { copyWithToast } from '@/lib/clipboard';
import { useLiveResource } from '@/lib/realtime/use-live-resource';
import {
  eventOrdersQueryKey,
  eventOrdersQueryPrefix,
  fetchEventOrders,
  isFiltered,
  ORDERS_EMPTY_DESCRIPTION,
  ORDERS_EMPTY_DRAFT_DESCRIPTION,
  ORDERS_EMPTY_TITLE,
  ORDERS_NO_MATCH_TITLE,
  type OrdersFilter,
} from '@/lib/reporting/orders';
import { eventOverviewPollInterval } from '@/lib/reporting/overview';

import { useOrigin } from '../public-event-link';

import { OrderSheet } from './order-sheet';
import { OrdersList, OrdersSkeleton, OrdersTable, type OpenOrder } from './orders-table';

/* Kết quả của tab Đơn (tách từ `orders-tab.tsx`, E6-5): danh sách live theo bộ lọc, phân trang, trống, `Sheet`. */

/**
 * Danh sách Đơn của một bộ lọc: phân trang bằng ngăn xếp cursor giữ trong state ("Trang trước"/"Trang sau", không đếm
 * tổng, không cuộn vô hạn). Nơi gọi đặt `key` theo bộ lọc nên đổi bộ lọc là về trang đầu. Tự cập nhật bằng
 * `useLiveResource` qua stream Tổng quan (`event_orders_changed`, `event_checkins_changed` từ Story 6.2,
 * `org_review_items_changed`): mỗi check-in cũng làm danh sách tải lại; polling 10 giây khi chưa kết nối.
 */
export function OrdersResults({
  orgId,
  event,
  filter,
  onClearFilter,
}: {
  orgId: string;
  event: EventDetail;
  filter: OrdersFilter;
  onClearFilter: () => void;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const origin = useOrigin();
  /** Cursor của các trang sau trang đầu đã mở, theo thứ tự; trang đang xem dùng phần tử cuối. */
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1) ?? null;
  const { query } = useLiveResource({
    queryKey: eventOrdersQueryKey(orgId, event.id, filter, cursor),
    queryFn: (signal) => fetchEventOrders(orgId, event.id, filter, cursor, signal),
    livePath: eventOverviewLiveApiPath(orgId, event.id),
    pollInterval: eventOverviewPollInterval,
  });

  const [selected, setSelected] = useState<EventOrderRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const regionRef = useRef<HTMLElement>(null);
  /** Vừa đổi trang: khi trang mới hiện thì đưa focus về đầu danh sách. */
  const pageChanged = useRef(false);

  const openOrder: OpenOrder = (order, element) => {
    opener.current = element;
    setSelected(order);
    setSheetOpen(true);
  };
  const returnFocus = () => {
    if (opener.current?.isConnected) {
      opener.current.focus();
      return;
    }
    // Hàng đã mở `Sheet` không còn trên trang (danh sách vừa tải lại): về đầu danh sách.
    regionRef.current?.focus();
  };

  const unauthenticated = hasErrorCode(query.error, ErrorCode.UNAUTHENTICATED);
  const goToLoginRef = useRef(goToLogin);
  goToLoginRef.current = goToLogin;
  const redirected = useRef(false);
  useEffect(() => {
    if (!unauthenticated || redirected.current) return;
    redirected.current = true;
    // Bỏ khỏi cache: quay lại sau đăng nhập không mang theo lỗi 401 cũ.
    queryClient.removeQueries({ queryKey: eventOrdersQueryPrefix(orgId, event.id) });
    goToLoginRef.current();
  }, [unauthenticated, queryClient, orgId, event.id]);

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
    if (!query.isError || handledElsewhere(query.error)) return <OrdersSkeleton />;
    return (
      <div data-slot="event-orders-error">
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

  const pager =
    cursors.length > 0 || data.nextCursor !== null ? (
      <nav aria-label="Phân trang Đơn" data-slot="event-orders-pager" className="flex flex-wrap items-center gap-2">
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
    ) : null;

  const sheet = (
    <OrderSheet
      orgId={orgId}
      eventId={event.id}
      order={selected}
      open={sheetOpen}
      onOpenChange={setSheetOpen}
      returnFocus={returnFocus}
    />
  );

  let content: ReactNode;
  if (data.orders.length === 0) {
    if (cursors.length === 0 && !isFiltered(filter)) {
      const draft = event.status === 'draft';
      content = (
        <EmptyState
          icon={Inbox}
          title={ORDERS_EMPTY_TITLE}
          description={draft ? ORDERS_EMPTY_DRAFT_DESCRIPTION : ORDERS_EMPTY_DESCRIPTION}
          className="rounded-lg bg-card px-card-padding shadow-card"
          action={
            draft ? undefined : (
              <Button type="button" variant="secondary" onClick={() => void copyWithToast(`${origin}/e/${event.slug}`)}>
                <Copy aria-hidden="true" />
                Sao chép link
              </Button>
            )
          }
        />
      );
    } else {
      content = (
        <EmptyState
          icon={SearchX}
          title={ORDERS_NO_MATCH_TITLE}
          className="rounded-lg bg-card px-card-padding shadow-card"
          action={
            isFiltered(filter) ? (
              <Button type="button" variant="secondary" onClick={onClearFilter}>
                Bỏ lọc
              </Button>
            ) : undefined
          }
        />
      );
    }
  } else {
    const now = Date.now();
    content = (
      <section
        ref={regionRef}
        tabIndex={-1}
        aria-label="Danh sách Đơn"
        data-slot="event-orders"
        className="flex min-w-0 flex-col rounded-lg bg-card px-card-padding py-2 shadow-card"
      >
        <OrdersTable orders={data.orders} now={now} onOpen={openOrder} />
        <OrdersList orders={data.orders} now={now} onOpen={openOrder} />
      </section>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-stack">
      {content}
      {pager}
      {sheet}
    </div>
  );
}
