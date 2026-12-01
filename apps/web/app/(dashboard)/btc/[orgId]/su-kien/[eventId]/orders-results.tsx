'use client';

import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { ErrorCode, type EventDetail, type EventOrderPage, type EventOrderRow } from '@tickee/contracts';
import { Copy, Inbox, SearchX } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { Pagination } from '@/components/tickee/pagination';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { copyWithToast } from '@/lib/clipboard';
import {
  eventOrdersQueryPrefix,
  isFiltered,
  ORDERS_EMPTY_DESCRIPTION,
  ORDERS_EMPTY_DRAFT_DESCRIPTION,
  ORDERS_EMPTY_TITLE,
  ORDERS_NO_MATCH_TITLE,
  type OrdersFilter,
} from '@/lib/reporting/orders';
import { pageCountOf, type Paging } from '@/lib/reporting/pagination';
import { cn } from '@/lib/utils';

import { useOrigin } from '../public-event-link';

import { OrderSheet } from './order-sheet';
import { OrdersList, OrdersSkeleton, OrdersTable, type OpenOrder } from './orders-table';

/* Kết quả của tab Đơn (tách từ `orders-tab.tsx`, E6-5): danh sách theo bộ lọc, chân phân trang, trống, `Sheet`. */

/**
 * Phần thân của khung tab Đơn: một trang Đơn (`query` do tab giữ, để chip có số Đơn), chân phân trang theo số trang, và
 * `Sheet` chi tiết. Đổi trang: trang cũ mờ đi (`aria-busy`) tới khi trang mới về, rồi focus về đầu danh sách. Trang trên
 * URL quá trang cuối (vd. Đơn vừa đổi trạng thái khi đang lọc) → về trang cuối.
 */
export function OrdersResults({
  orgId,
  event,
  filter,
  paging,
  query,
  onPagingChange,
  onClearFilter,
}: {
  orgId: string;
  event: EventDetail;
  filter: OrdersFilter;
  paging: Paging;
  query: UseQueryResult<EventOrderPage>;
  onPagingChange: (paging: Paging) => void;
  onClearFilter: () => void;
}) {
  const queryClient = useQueryClient();
  const goToLogin = useGoToLogin();
  const origin = useOrigin();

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
  const stale = query.isPlaceholderData;
  useEffect(() => {
    if (!data || stale || !pageChanged.current) return;
    pageChanged.current = false;
    regionRef.current?.focus();
    regionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [data, stale]);

  // Trang quá cuối (tổng vừa giảm): về trang cuối còn Đơn.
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

  if (!data) {
    if (!query.isError || handledElsewhere(query.error)) {
      return (
        <div className="p-card-padding md:p-5">
          <OrdersSkeleton />
        </div>
      );
    }
    return (
      <div data-slot="event-orders-error" className="p-card-padding md:p-5">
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
    if (data.total === 0 && !isFiltered(filter)) {
      const draft = event.status === 'draft';
      content = (
        <EmptyState
          icon={Inbox}
          title={ORDERS_EMPTY_TITLE}
          description={draft ? ORDERS_EMPTY_DRAFT_DESCRIPTION : ORDERS_EMPTY_DESCRIPTION}
          className="px-card-padding"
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
    } else if (beyondEnd) {
      content = (
        <div className="p-card-padding md:p-5">
          <OrdersSkeleton />
        </div>
      );
    } else {
      content = (
        <EmptyState
          icon={SearchX}
          title={ORDERS_NO_MATCH_TITLE}
          className="px-card-padding"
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
        aria-busy={stale || undefined}
        data-slot="event-orders"
        className={cn(
          'flex min-w-0 flex-col px-card-padding py-2 transition-opacity md:px-5',
          stale && 'opacity-60',
        )}
      >
        <OrdersTable orders={data.orders} now={now} onOpen={openOrder} />
        <OrdersList orders={data.orders} now={now} onOpen={openOrder} />
      </section>
    );
  }

  return (
    <>
      {content}
      {data.total > 0 ? (
        <Pagination
          data-slot="event-orders-pager"
          label="Phân trang Đơn"
          page={paging.page}
          pageSize={paging.pageSize}
          total={data.total}
          onPageChange={(page) => goTo({ page, pageSize: paging.pageSize })}
          onPageSizeChange={(pageSize) => goTo({ page: 1, pageSize })}
          className="border-t border-border px-card-padding py-3 md:px-5"
        />
      ) : null}
      {sheet}
    </>
  );
}
