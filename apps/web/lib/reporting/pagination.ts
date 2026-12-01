import { EVENT_ORDERS_PAGE_LIMIT, EVENT_ORDERS_PAGE_MAX, EVENT_ORDERS_PAGE_SIZES } from '@tickee/contracts';

/*
 * Phân trang theo số trang của danh sách Đơn (tab Đơn của Sự kiện và mục "Đơn hàng" cấp BTC, 01/12/2026): trang và số
 * Đơn mỗi trang trên URL (`?trang=<n>&moiTrang=<n>`, mặc định không ghi), dãy nút số trang và nhãn "Hiển thị …". Hàm
 * thuần, kiểm bằng Vitest môi trường node.
 */

/** Tham số URL của trang đang xem (từ 1) và số Đơn mỗi trang. */
export const PAGE_PARAM = 'trang';
export const PAGE_SIZE_PARAM = 'moiTrang';

/** Các lựa chọn "Mỗi trang" (cùng `EVENT_ORDERS_PAGE_SIZES` của contracts). */
export type PageSize = (typeof EVENT_ORDERS_PAGE_SIZES)[number];
export const PAGE_SIZES: readonly PageSize[] = EVENT_ORDERS_PAGE_SIZES;
export const DEFAULT_PAGE_SIZE = EVENT_ORDERS_PAGE_LIMIT as PageSize;

export interface Paging {
  /** Tính từ 1. */
  page: number;
  pageSize: PageSize;
}

export const FIRST_PAGE: Paging = { page: 1, pageSize: DEFAULT_PAGE_SIZE };

/** Đọc trang và số Đơn mỗi trang từ URL; giá trị lạ (không phải số nguyên trong khoảng, cỡ trang không có) → mặc định. */
export function pagingFromParams(params: { get(name: string): string | null }): Paging {
  const rawPage = params.get(PAGE_PARAM);
  const page = rawPage !== null && /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const size = Number(params.get(PAGE_SIZE_PARAM));
  return {
    page: page >= 1 && page <= EVENT_ORDERS_PAGE_MAX ? page : 1,
    pageSize: PAGE_SIZES.find((s) => s === size) ?? DEFAULT_PAGE_SIZE,
  };
}

/** Ghi trang và số Đơn mỗi trang vào `params` khi khác mặc định. */
export function writePagingParams(params: URLSearchParams, paging: Paging): void {
  if (paging.page > 1) params.set(PAGE_PARAM, String(paging.page));
  if (paging.pageSize !== DEFAULT_PAGE_SIZE) params.set(PAGE_SIZE_PARAM, String(paging.pageSize));
}

/** Số trang của `total` Đơn (ít nhất 1, kể cả khi không có Đơn nào). */
export const pageCountOf = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize));

/** Một ô của dãy nút số trang: số trang, hoặc dấu "…" cho các trang bị lược. */
export type PageItem = number | 'gap';

/**
 * Dãy nút số trang: ≤ 7 trang thì đủ cả; nhiều hơn thì luôn 7 ô (độ rộng không nhảy khi đổi trang) gồm trang đầu, trang
 * cuối, trang đang xem và một trang mỗi bên, "…" thay chỗ bị lược: `1 2 3 4 5 … 20`, `1 … 9 10 11 … 20`, `1 … 16 17 18
 * 19 20`.
 */
export function pageItems(current: number, count: number): PageItem[] {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, 'gap', count];
  if (current >= count - 3) return [1, 'gap', count - 4, count - 3, count - 2, count - 1, count];
  return [1, 'gap', current - 1, current, current + 1, 'gap', count];
}

const NUMBER = new Intl.NumberFormat('vi-VN');

/** Số đếm kiểu Việt Nam: "1.234". */
export const formatCount = (value: number): string => NUMBER.format(value);

/** "Hiển thị 21–40 trong 128 Đơn"; một Đơn → "Hiển thị 1 trong 1 Đơn"; không có Đơn → "0 Đơn". */
export function pageRangeLabel(page: number, pageSize: number, total: number, noun = 'Đơn'): string {
  if (total === 0) return `0 ${noun}`;
  const from = Math.min((page - 1) * pageSize + 1, total);
  const to = Math.min(page * pageSize, total);
  const range = from === to ? formatCount(from) : `${formatCount(from)}–${formatCount(to)}`;
  return `Hiển thị ${range} trong ${formatCount(total)} ${noun}`;
}
