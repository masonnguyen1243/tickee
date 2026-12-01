import {
  dashboardChangePercent,
  DASHBOARD_RANGE_DEFAULT,
  DASHBOARD_RANGES,
  formatVnd,
  OrganizationDashboard,
  organizationDashboardApiPath,
  OrganizationOrderFilter,
  OrganizationOrderPage,
  organizationOrdersApiPath,
  parseOrderSearch,
  type DashboardDay,
  type DashboardRange,
} from '@tickee/contracts';

import { apiRequest } from '@/lib/api/client';

/*
 * Dashboard thống kê ("Tổng quan") và mục "Đơn hàng" cấp BTC: khoảng thời gian và bộ lọc trên URL, nhãn, phép tính của
 * biểu đồ, hàm tải và khóa TanStack Query. Hàm thuần (trừ hàm tải), kiểm bằng Vitest môi trường node.
 */

// ---------------------------------------------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------------------------------------------

/** Tham số URL của khoảng thời gian (`?ngay=7|30|90`; mặc định 30 không ghi lên URL). */
export const DASHBOARD_RANGE_PARAM = 'ngay';

/** Đọc khoảng thời gian từ URL; giá trị lạ → mặc định. */
export function dashboardRangeFromParams(params: { get(name: string): string | null }): DashboardRange {
  const value = Number(params.get(DASHBOARD_RANGE_PARAM));
  return DASHBOARD_RANGES.find((range) => range === value) ?? DASHBOARD_RANGE_DEFAULT;
}

/** Nhãn nút chọn khoảng: "7 ngày". */
export const dashboardRangeLabel = (days: DashboardRange): string => `${days} ngày`;

export const organizationDashboardQueryKey = (orgId: string, days: DashboardRange) =>
  ['reporting', 'organization-dashboard', orgId, days] as const;

/** `GET /v1/orgs/:orgId/dashboard?days=`. */
export const fetchOrganizationDashboard = (orgId: string, days: DashboardRange, signal?: AbortSignal) =>
  apiRequest(organizationDashboardApiPath(orgId, days), { schema: OrganizationDashboard, init: { signal } });

/** Dashboard tự tải lại sau chừng này (không có stream riêng; số liệu không cần tức thời). */
export const DASHBOARD_REFRESH_MS = 60_000;

/** So với kỳ trước: chữ và chiều (`up`/`down`/`flat`), hoặc `null` khi không có gì để so (cả hai kỳ bằng 0). */
export interface DashboardChange {
  label: string;
  direction: 'up' | 'down' | 'flat';
}

export function dashboardChange(current: number, previous: number): DashboardChange | null {
  const percent = dashboardChangePercent(current, previous);
  if (percent === null) return current > 0 ? { label: 'Mới', direction: 'up' } : null;
  if (percent === 0) return { label: '0%', direction: 'flat' };
  return { label: `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`, direction: percent > 0 ? 'up' : 'down' };
}

/** Tỉ lệ check-in "42%"; chưa có Vé → "—". */
export const checkinRateLabel = (checkedIn: number, valid: number): string =>
  valid === 0 ? '—' : `${Math.round((checkedIn / valid) * 100)}%`;

/** Tiền rút gọn cho trục và nhãn hẹp: "1,2 tỷ", "3,5 tr", "250k", "900đ". */
export function compactVnd(amount: number): string {
  const trim = (value: number): string => value.toFixed(1).replace(/\.0$/, '').replace('.', ',');
  if (amount >= 1_000_000_000) return `${trim(amount / 1_000_000_000)} tỷ`;
  if (amount >= 1_000_000) return `${trim(amount / 1_000_000)} tr`;
  if (amount >= 1_000) return `${trim(amount / 1_000)}k`;
  return `${amount}đ`;
}

/** Đỉnh trục "đẹp" (1, 2, 2,5, 5 × 10^n) không nhỏ hơn `max`; `max` 0 → 0. */
export function niceCeiling(max: number): number {
  if (max <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= max) ?? 10;
  return step * power;
}

/** "dd/MM" của một ngày `YYYY-MM-DD`. */
export const dayLabel = (date: string): string => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Dòng tooltip và bảng dữ liệu của một ngày: "12/11 · 1.200.000đ · 3 Đơn · 5 Vé". */
export const dayTooltip = (day: DashboardDay): string =>
  `${dayLabel(day.date)} · ${formatVnd(day.revenue)} · ${day.paidOrders} Đơn · ${day.ticketsSold} Vé`;

/** Các vị trí có nhãn trên trục ngày: khoảng 6 nhãn cách đều, luôn có ngày đầu và ngày cuối. */
export function dayTickIndexes(count: number, maxTicks = 6): number[] {
  if (count <= maxTicks) return Array.from({ length: count }, (_, index) => index);
  const step = (count - 1) / (maxTicks - 1);
  return [...new Set(Array.from({ length: maxTicks }, (_, index) => Math.round(index * step)))];
}

// ---------------------------------------------------------------------------------------------------------------
// Mục "Đơn hàng": bộ lọc trên URL `?trangThai=<slug>&suKien=<id>&tim=<chuỗi>`
// ---------------------------------------------------------------------------------------------------------------

export const ORG_ORDERS_STATUS_PARAM = 'trangThai';
export const ORG_ORDERS_EVENT_PARAM = 'suKien';
export const ORG_ORDERS_SEARCH_PARAM = 'tim';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Giá trị `trangThai` trên URL của từng chip (cùng slug với tab Đơn của Sự kiện). */
export const ORG_ORDER_FILTER_SLUG: Readonly<Record<OrganizationOrderFilter, string>> = {
  [OrganizationOrderFilter.PAID]: 'da-thanh-toan',
  [OrganizationOrderFilter.PENDING]: 'cho-thanh-toan',
  [OrganizationOrderFilter.CANCELLED]: 'da-huy',
  [OrganizationOrderFilter.REFUNDED]: 'da-hoan-tay',
};

/** Chip lọc theo thứ tự hiện. */
export const ORG_ORDER_FILTER_CHIPS: readonly { status: OrganizationOrderFilter | null; label: string }[] = [
  { status: null, label: 'Tất cả' },
  { status: OrganizationOrderFilter.PAID, label: 'Đã thanh toán' },
  { status: OrganizationOrderFilter.PENDING, label: 'Chờ thanh toán' },
  { status: OrganizationOrderFilter.CANCELLED, label: 'Đã hủy' },
  { status: OrganizationOrderFilter.REFUNDED, label: 'Đã hoàn tay' },
];

/** Bộ lọc của mục "Đơn hàng": chip, Sự kiện và chữ tìm (`null` = không lọc). */
export interface OrganizationOrdersFilter {
  status: OrganizationOrderFilter | null;
  eventId: string | null;
  search: string | null;
}

export const NO_ORG_ORDERS_FILTER: OrganizationOrdersFilter = { status: null, eventId: null, search: null };

export const isOrgOrdersFiltered = (filter: OrganizationOrdersFilter): boolean =>
  filter.status !== null || filter.eventId !== null || filter.search !== null;

/** Đọc bộ lọc từ URL; giá trị lạ bị bỏ qua. */
export function orgOrdersFilterFromParams(params: { get(name: string): string | null }): OrganizationOrdersFilter {
  const slug = params.get(ORG_ORDERS_STATUS_PARAM);
  const status =
    (Object.keys(ORG_ORDER_FILTER_SLUG) as OrganizationOrderFilter[]).find((s) => ORG_ORDER_FILTER_SLUG[s] === slug) ??
    null;
  const event = params.get(ORG_ORDERS_EVENT_PARAM);
  const raw = params.get(ORG_ORDERS_SEARCH_PARAM)?.trim() ?? '';
  return {
    status,
    eventId: event !== null && UUID.test(event) ? event.toLowerCase() : null,
    search: raw !== '' && parseOrderSearch(raw) !== null ? raw : null,
  };
}

/** Query của URL mục "Đơn hàng" (rỗng khi không lọc). */
export function orgOrdersQuery(filter: OrganizationOrdersFilter = NO_ORG_ORDERS_FILTER): string {
  const params = new URLSearchParams();
  if (filter.status !== null) params.set(ORG_ORDERS_STATUS_PARAM, ORG_ORDER_FILTER_SLUG[filter.status]);
  if (filter.eventId !== null) params.set(ORG_ORDERS_EVENT_PARAM, filter.eventId);
  if (filter.search !== null) params.set(ORG_ORDERS_SEARCH_PARAM, filter.search);
  return params.toString();
}

export const organizationOrdersQueryPrefix = (orgId: string) => ['reporting', 'organization-orders', orgId] as const;

export const organizationOrdersQueryKey = (orgId: string, filter: OrganizationOrdersFilter, cursor: string | null) =>
  [...organizationOrdersQueryPrefix(orgId), filter.status, filter.eventId, filter.search, cursor] as const;

/** `GET /v1/orgs/:orgId/orders`: một trang Đơn khớp bộ lọc, mới nhất trước. */
export const fetchOrganizationOrders = (
  orgId: string,
  filter: OrganizationOrdersFilter,
  cursor: string | null,
  signal?: AbortSignal,
) =>
  apiRequest(
    organizationOrdersApiPath(orgId, {
      ...(filter.status !== null ? { status: filter.status } : {}),
      ...(filter.eventId !== null ? { eventId: filter.eventId } : {}),
      ...(filter.search !== null ? { q: filter.search } : {}),
      ...(cursor !== null ? { cursor } : {}),
    }),
    { schema: OrganizationOrderPage, init: { signal } },
  );

/** Danh sách Đơn tự tải lại sau chừng này khi đang mở (không có stream cấp BTC cho Đơn). */
export const ORG_ORDERS_REFRESH_MS = 30_000;
