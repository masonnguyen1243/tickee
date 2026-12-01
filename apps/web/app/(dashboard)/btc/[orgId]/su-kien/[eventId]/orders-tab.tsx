'use client';

import { eventOverviewLiveApiPath, type EventDetail } from '@tickee/contracts';
import { usePathname, useSearchParams } from 'next/navigation';

import { useLiveResource } from '@/lib/realtime/use-live-resource';
import { eventOverviewPollInterval } from '@/lib/reporting/overview';
import {
  eventOrdersQueryKey,
  fetchEventOrders,
  isFiltered,
  NO_ORDERS_FILTER,
  ordersFilterFromParams,
  ordersTabQuery,
  type OrdersFilter,
} from '@/lib/reporting/orders';
import { pagingFromParams, type Paging } from '@/lib/reporting/pagination';

import { OrdersResults } from './orders-results';
import { ClearFiltersButton, ExportCsvButton, FilterChips, SearchForm } from './orders-toolbar';

/**
 * Tab Đơn của Sự kiện (Story 6.1, FR-31, UX-DR37; giao diện mới 01/12/2026): một khung `card` gồm hàng công cụ (chip
 * trạng thái kèm số Đơn, ô tìm theo mã Đơn/email/SĐT đầy đủ, "Bỏ lọc", "Xuất CSV" theo bộ lọc của Story 6.3), danh sách
 * lọc ở server — từ `md` là `Table`, dưới `md` là danh sách thẻ — và chân phân trang theo số trang ("Hiển thị 21–40
 * trong 128 Đơn", "Mỗi trang", nút số trang), `Sheet` chi tiết. Bộ lọc và trang nằm trên URL
 * (`?tab=don&trangThai=…&tim=…&trang=…&moiTrang=…`, F5 vẫn giữ; giá trị lạ bị bỏ qua), đổi bằng `history.replaceState`
 * (không tải lại trang); đổi bộ lọc hay số Đơn mỗi trang thì về trang đầu. Danh sách tự cập nhật bằng `useLiveResource`
 * qua stream Tổng quan (`event_orders_changed`, `event_checkins_changed`, `org_review_items_changed`), polling 10 giây khi
 * chưa kết nối; đổi trang thì giữ trang cũ (mờ) tới khi trang mới về. Không có thao tác Cần xử lý ở đây: `Sheet` dẫn sang
 * trang Cần xử lý.
 */
export function OrdersTab({ orgId, event }: { orgId: string; event: EventDetail }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = ordersFilterFromParams(searchParams);
  const paging = pagingFromParams(searchParams);
  const show = (nextFilter: OrdersFilter, nextPaging: Paging) =>
    window.history.replaceState(null, '', `${pathname}?${ordersTabQuery(nextFilter, nextPaging)}`);
  /** Đổi bộ lọc: về trang đầu, giữ số Đơn mỗi trang. */
  const setFilter = (next: OrdersFilter) => show(next, { page: 1, pageSize: paging.pageSize });

  const { query } = useLiveResource({
    queryKey: eventOrdersQueryKey(orgId, event.id, filter, paging),
    queryFn: (signal) => fetchEventOrders(orgId, event.id, filter, paging, signal),
    livePath: eventOverviewLiveApiPath(orgId, event.id),
    pollInterval: eventOverviewPollInterval,
    keepPreviousData: true,
  });

  return (
    <section
      aria-label="Đơn của Sự kiện"
      data-slot="orders-tab"
      className="flex min-w-0 flex-col rounded-lg bg-card shadow-card"
    >
      <div data-slot="orders-toolbar" className="flex min-w-0 flex-col gap-3 border-b border-border p-card-padding md:p-5">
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
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            {isFiltered(filter) ? <ClearFiltersButton onClear={() => setFilter(NO_ORDERS_FILTER)} /> : null}
            <ExportCsvButton orgId={orgId} eventId={event.id} filter={filter} />
          </div>
        </div>
      </div>
      <OrdersResults
        orgId={orgId}
        event={event}
        filter={filter}
        paging={paging}
        query={query}
        onPagingChange={(next) => show(filter, next)}
        onClearFilter={() => setFilter(NO_ORDERS_FILTER)}
      />
    </section>
  );
}
