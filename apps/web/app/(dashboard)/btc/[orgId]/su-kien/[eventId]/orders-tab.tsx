'use client';

import type { EventDetail } from '@tickee/contracts';
import { usePathname, useSearchParams } from 'next/navigation';

import {
  NO_ORDERS_FILTER,
  ordersFilterFromParams,
  ordersFilterKey,
  ordersTabQuery,
  type OrdersFilter,
} from '@/lib/reporting/orders';

import { OrdersResults } from './orders-results';
import { ExportCsvButton, FilterChips, SearchForm } from './orders-toolbar';

/**
 * Tab Đơn của Sự kiện (Story 6.1, FR-31, UX-DR37): chip trạng thái, ô tìm (mã Đơn, email, SĐT đầy đủ), "Xuất CSV" theo
 * bộ lọc (Story 6.3; dưới `md` nằm sau ô tìm, từ `md` căn phải hàng chip), danh sách lọc ở server — từ `md` là `Table`
 * trên `card` sáng, dưới `md` là danh sách thẻ — phân trang "Trang trước"/"Trang sau" và `Sheet` chi tiết. Bộ lọc nằm
 * trên URL (`?tab=don&trangThai=…&tim=…`, F5 vẫn giữ; giá trị lạ bị bỏ qua), đổi bằng `history.replaceState` (không tải
 * lại trang); cursor không lên URL, đổi bộ lọc thì về trang đầu. Không có thao tác Cần xử lý ở đây: `Sheet` dẫn sang
 * trang Cần xử lý.
 */
export function OrdersTab({ orgId, event }: { orgId: string; event: EventDetail }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = ordersFilterFromParams(searchParams);
  const setFilter = (next: OrdersFilter) => window.history.replaceState(null, '', `${pathname}?${ordersTabQuery(next)}`);

  return (
    <div data-slot="orders-tab" className="flex min-w-0 flex-col gap-section">
      <div data-slot="orders-toolbar" className="grid min-w-0 grid-cols-1 gap-stack md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <FilterChips status={filter.status} onSelect={(status) => setFilter({ ...filter, status })} />
        </div>
        <div className="min-w-0 md:col-start-1">
          <SearchForm search={filter.search} onSearch={(search) => setFilter({ ...filter, search })} />
        </div>
        <div className="justify-self-start md:col-start-2 md:row-start-1 md:justify-self-end">
          <ExportCsvButton orgId={orgId} eventId={event.id} filter={filter} />
        </div>
      </div>
      <OrdersResults
        key={ordersFilterKey(filter)}
        orgId={orgId}
        event={event}
        filter={filter}
        onClearFilter={() => setFilter(NO_ORDERS_FILTER)}
      />
    </div>
  );
}
