import { EventOrderFilter, OrderStatus, type EventOrderCounts, type OrderSearch } from '@tickee/contracts';
import type { AccessContext } from '../../platform/access/index.js';
import type { DbExecutor } from '../../platform/db/index.js';
import {
  orderStatusCountsOf,
  organizationOrdersPageOf,
  type EventOrdersCountFilter,
  type OrganizationOrderListRow,
} from '../ordering/index.js';

/*
 * Phần chung của danh sách Đơn theo số trang: tab Đơn của Sự kiện và mục "Đơn hàng" cấp BTC (01/12/2026). Cùng bộ chip,
 * cùng cách đếm và cùng thứ tự; khác nhau ở chỗ lấy id Đơn có mục Cần xử lý `open` (của một Sự kiện hay cả BTC) và ở
 * dòng response.
 */

/** Chip trạng thái → trạng thái Đơn (chip "Cần xử lý" lọc theo mục `open`, không theo trạng thái). */
const FILTER_STATUSES: Readonly<Record<Exclude<EventOrderFilter, 'needs_action'>, readonly OrderStatus[]>> = {
  [EventOrderFilter.PAID]: [OrderStatus.PAID],
  [EventOrderFilter.PENDING]: [OrderStatus.PENDING],
  [EventOrderFilter.EXPIRED]: [OrderStatus.EXPIRED],
  [EventOrderFilter.CANCELLED]: [OrderStatus.CANCELLED],
  [EventOrderFilter.REFUNDED]: [OrderStatus.REFUNDED],
};

/**
 * Điều kiện của một chip: trạng thái Đơn, hoặc (chip "Cần xử lý") id các Đơn có mục `open` ở mọi trạng thái (cùng cách
 * `needs-action-card` và trang Cần xử lý đếm). Không chọn chip ("Tất cả") → không điều kiện.
 */
export function chipFilterOf(
  status: EventOrderFilter | undefined,
  reviewOrderIds: readonly string[],
): Pick<EventOrdersCountFilter, 'statuses' | 'orderIds'> {
  if (status === undefined) return {};
  if (status === EventOrderFilter.NEEDS_ACTION) return { orderIds: reviewOrderIds };
  return { statuses: FILTER_STATUSES[status] };
}

const sum = (counts: ReadonlyMap<OrderStatus, number>): number => [...counts.values()].reduce((a, b) => a + b, 0);

/** Số Đơn của từng chip từ số Đơn theo trạng thái (mọi Đơn khớp ô tìm) và số Đơn có mục `open` theo trạng thái. */
function chipCountsOf(
  byStatus: ReadonlyMap<OrderStatus, number>,
  reviewByStatus: ReadonlyMap<OrderStatus, number>,
): EventOrderCounts {
  const of = (filter: Exclude<EventOrderFilter, 'needs_action'>): number =>
    FILTER_STATUSES[filter].reduce((total, status) => total + (byStatus.get(status) ?? 0), 0);
  return {
    all: sum(byStatus),
    [EventOrderFilter.PAID]: of(EventOrderFilter.PAID),
    [EventOrderFilter.PENDING]: of(EventOrderFilter.PENDING),
    [EventOrderFilter.NEEDS_ACTION]: sum(reviewByStatus),
    [EventOrderFilter.EXPIRED]: of(EventOrderFilter.EXPIRED),
    [EventOrderFilter.CANCELLED]: of(EventOrderFilter.CANCELLED),
    [EventOrderFilter.REFUNDED]: of(EventOrderFilter.REFUNDED),
  };
}

/** Một trang của danh sách: Đơn trên trang, số Đơn khớp bộ lọc và số Đơn của từng chip. */
export interface OrderListPage {
  orders: OrganizationOrderListRow[];
  total: number;
  counts: EventOrderCounts;
}

/** Bộ lọc và vị trí của một trang. */
export interface OrderListQuery {
  /** Chỉ Đơn của Sự kiện này (người gọi đã kiểm Sự kiện thuộc BTC). */
  eventId?: string;
  status?: EventOrderFilter;
  search?: OrderSearch;
  /** Tính từ 1. */
  page: number;
  limit: number;
}

/**
 * Trang `page` của các Đơn khớp bộ lọc, mới nhất trước, kèm tổng và số của từng chip (theo Sự kiện và ô tìm, không theo
 * chip). `reviewOrderIds`: id các Đơn có mục Cần xử lý `open` trong phạm vi đang xem (đếm và lọc chip "Cần xử lý"). Hai
 * câu đếm (theo trạng thái; Đơn có mục `open` theo trạng thái) rồi trang Đơn, không bọc transaction: Đơn đổi trạng thái
 * giữa các câu có thể làm số lệch một nhịp, như xem danh sách ở hai thời điểm. Trang quá cuối → không đọc Đơn.
 */
export async function orderListPageOf(
  db: DbExecutor,
  ctx: Pick<AccessContext, 'organizationId'>,
  query: OrderListQuery,
  reviewOrderIds: readonly string[],
): Promise<OrderListPage> {
  const base: EventOrdersCountFilter = { eventId: query.eventId, search: query.search };
  const [byStatus, reviewByStatus] = await Promise.all([
    orderStatusCountsOf(db, ctx, base),
    orderStatusCountsOf(db, ctx, { ...base, orderIds: reviewOrderIds }),
  ]);
  const counts = chipCountsOf(byStatus, reviewByStatus);
  const total = counts[query.status ?? 'all'];
  const offset = (query.page - 1) * query.limit;
  if (offset >= total) return { orders: [], total, counts };
  const page = await organizationOrdersPageOf(db, ctx, {
    ...base,
    ...chipFilterOf(query.status, reviewOrderIds),
    offset,
    limit: query.limit,
  });
  return { orders: page.orders, total, counts };
}
