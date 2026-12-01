import { z } from 'zod';

import { EventDateTime } from './event.js';
import {
  EVENT_ORDERS_PAGE_LIMIT_MAX,
  EventOrderListQuery,
  EventOrderRow,
  type EventOrdersPathQuery,
} from './event-orders.js';
import { RecentOrder } from './reporting.js';

// ---------------------------------------------------------------------------------------------------------------
// Mục "Đơn hàng" cấp BTC: Đơn của mọi Sự kiện trong một danh sách, lọc ở server, phân trang `cursor` + `limit`
// ---------------------------------------------------------------------------------------------------------------

/**
 * Bộ lọc trạng thái của mục "Đơn hàng": các trạng thái Đơn. Không có "Cần xử lý" (mục riêng của sidebar) và không có
 * "Hết hạn" (như tab Đơn của Sự kiện: Đơn hết hạn chỉ hiện khi không lọc).
 */
export const OrganizationOrderFilter = {
  PAID: 'paid',
  PENDING: 'pending',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
} as const;
export type OrganizationOrderFilter = (typeof OrganizationOrderFilter)[keyof typeof OrganizationOrderFilter];
export const ORGANIZATION_ORDER_FILTERS = Object.values(OrganizationOrderFilter) as [
  OrganizationOrderFilter,
  ...OrganizationOrderFilter[],
];

/**
 * Query của `GET /v1/orgs/:orgId/orders`: như tab Đơn của Sự kiện (`q` khớp đầy đủ mã Đơn, email hoặc SĐT; `cursor`,
 * `limit`), `status` theo `OrganizationOrderFilter`, thêm `eventId` để chỉ lấy Đơn của một Sự kiện. Các điều kiện có mặt
 * lấy giao. Sai → `400 VALIDATION_FAILED`.
 */
export const OrganizationOrderListQuery = EventOrderListQuery.omit({ status: true }).extend({
  status: z.enum(OrganizationOrderFilter).optional(),
  eventId: z.uuid().optional(),
});
export type OrganizationOrderListQuery = z.input<typeof OrganizationOrderListQuery>;
export type OrganizationOrderListValues = z.output<typeof OrganizationOrderListQuery>;

/** Một Đơn của mục "Đơn hàng": dòng của tab Đơn, thêm Sự kiện của Đơn (để mở chi tiết và hiện tên). */
export const OrganizationOrderRow = EventOrderRow.extend({
  eventId: z.uuid(),
  eventName: z.string(),
});
export type OrganizationOrderRow = z.infer<typeof OrganizationOrderRow>;

/**
 * `GET /v1/orgs/:orgId/orders` (Owner, Admin: `orders.view`; `no-store`): Đơn của mọi Sự kiện của BTC khớp bộ lọc, mới
 * nhất trước. `nextCursor`: còn trang sau thì gửi lại ở `cursor`, hết thì `null`.
 */
export const OrganizationOrderPage = z.object({
  orders: z.array(OrganizationOrderRow).max(EVENT_ORDERS_PAGE_LIMIT_MAX),
  nextCursor: z.string().min(1).nullable(),
});
export type OrganizationOrderPage = z.infer<typeof OrganizationOrderPage>;

/** Tham số của `organizationOrdersApiPath`. */
export interface OrganizationOrdersPathQuery extends Omit<EventOrdersPathQuery, 'status'> {
  status?: OrganizationOrderFilter;
  eventId?: string;
}

/** Đường API (sau `/v1`) của danh sách Đơn cấp BTC, kèm query (bỏ tham số không có). */
export function organizationOrdersApiPath(organizationId: string, query: OrganizationOrdersPathQuery = {}): string {
  const base = `/orgs/${encodeURIComponent(organizationId)}/orders`;
  const params = new URLSearchParams();
  if (query.status !== undefined) params.set('status', query.status);
  if (query.eventId !== undefined) params.set('eventId', query.eventId);
  if (query.q !== undefined) params.set('q', query.q);
  if (query.cursor !== undefined) params.set('cursor', query.cursor);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  const search = params.toString();
  return search ? `${base}?${search}` : base;
}

// ---------------------------------------------------------------------------------------------------------------
// Dashboard thống kê cấp BTC
// ---------------------------------------------------------------------------------------------------------------

/** Các khoảng thời gian của dashboard (số ngày gần nhất, tính cả hôm nay, theo giờ Việt Nam). */
export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];
export const DASHBOARD_RANGE_DEFAULT: DashboardRange = 30;

/** Số Sự kiện của bảng "Sự kiện bán chạy" và số Đơn của khối "Đơn gần đây". */
export const DASHBOARD_TOP_EVENTS_LIMIT = 5;
export const DASHBOARD_RECENT_ORDERS_LIMIT = 6;

/** Query của `GET /v1/orgs/:orgId/dashboard`: `days` là một trong `DASHBOARD_RANGES` (mặc định 30). */
export const OrganizationDashboardQuery = z.object({
  days: z.coerce
    .number()
    .refine((value): value is DashboardRange => (DASHBOARD_RANGES as readonly number[]).includes(value), {
      message: 'Khoảng thời gian không hợp lệ.',
    })
    .default(DASHBOARD_RANGE_DEFAULT),
});
export type OrganizationDashboardQuery = z.input<typeof OrganizationDashboardQuery>;

/** Số bán trong một khoảng: tiền đã nhận, số Đơn đã thanh toán (cả Đơn 0đ) và số Vé của các Đơn đó. */
export const DashboardSales = z.object({
  revenue: z.number().int().nonnegative(),
  paidOrders: z.number().int().nonnegative(),
  ticketsSold: z.number().int().nonnegative(),
});
export type DashboardSales = z.infer<typeof DashboardSales>;

/** Số bán của một ngày (giờ Việt Nam, `YYYY-MM-DD`). */
export const DashboardDay = DashboardSales.extend({ date: z.iso.date() });
export type DashboardDay = z.infer<typeof DashboardDay>;

/** Một Sự kiện của bảng "Sự kiện bán chạy": số bán của Sự kiện trong khoảng. */
export const DashboardTopEvent = DashboardSales.extend({ eventId: z.uuid(), name: z.string() });
export type DashboardTopEvent = z.infer<typeof DashboardTopEvent>;

/** Một Đơn của khối "Đơn gần đây" trên dashboard: như `RecentOrder`, thêm Sự kiện của Đơn. */
export const DashboardRecentOrder = RecentOrder.omit({ review: true }).extend({
  eventId: z.uuid(),
  eventName: z.string(),
});
export type DashboardRecentOrder = z.infer<typeof DashboardRecentOrder>;

/**
 * `GET /v1/orgs/:orgId/dashboard[?days=7|30|90]` (Owner, Admin: `orders.view`; `no-store`). Đơn tính theo lúc thanh toán
 * (`paid_at`) và chỉ Đơn đang `paid` (Đơn đã hoàn không tính); tiền là tiền đã nhận (`paid_amount`).
 * - `from`, `to`: đầu ngày đầu tiên và thời điểm đọc của khoảng (khoảng gồm `days` ngày, tính cả hôm nay, giờ Việt Nam);
 * - `totals`: số bán trong khoảng; `previous`: số bán của `days` ngày liền trước đó (để so sánh);
 * - `daily`: đúng `days` phần tử, ngày cũ trước, ngày không có Đơn vẫn có với số 0;
 * - `topEvents`: tối đa `DASHBOARD_TOP_EVENTS_LIMIT` Sự kiện có tiền đã nhận cao nhất trong khoảng;
 * - `checkin`: số Vé `valid` đã check-in trên tổng số Vé `valid` của mọi Sự kiện (không theo khoảng);
 * - `pendingOrders`: số Đơn đang chờ thanh toán lúc đọc;
 * - `recentOrders`: tối đa `DASHBOARD_RECENT_ORDERS_LIMIT` Đơn mới nhất ở mọi trạng thái.
 */
export const OrganizationDashboard = z.object({
  days: z.number().int().positive(),
  from: EventDateTime,
  to: EventDateTime,
  totals: DashboardSales,
  previous: DashboardSales,
  daily: z.array(DashboardDay),
  topEvents: z.array(DashboardTopEvent).max(DASHBOARD_TOP_EVENTS_LIMIT),
  checkin: z.object({
    checkedInCount: z.number().int().nonnegative(),
    validTicketCount: z.number().int().nonnegative(),
  }),
  pendingOrders: z.number().int().nonnegative(),
  recentOrders: z.array(DashboardRecentOrder).max(DASHBOARD_RECENT_ORDERS_LIMIT),
});
export type OrganizationDashboard = z.infer<typeof OrganizationDashboard>;

/** Đường API (sau `/v1`) của dashboard cấp BTC. */
export const organizationDashboardApiPath = (organizationId: string, days?: DashboardRange): string => {
  const base = `/orgs/${encodeURIComponent(organizationId)}/dashboard`;
  return days === undefined ? base : `${base}?days=${days}`;
};

/**
 * Thay đổi so với kỳ trước, theo phần trăm làm tròn (`+12`, `-40`); kỳ trước bằng 0 thì không so được → `null` (web hiện
 * "Mới" khi kỳ này có số, không hiện gì khi cả hai bằng 0).
 */
export function dashboardChangePercent(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}
