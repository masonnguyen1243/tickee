'use client';

import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, type ComponentProps } from 'react';

import {
  formatCount,
  PAGE_SIZES,
  pageCountOf,
  pageItems,
  pageRangeLabel,
  type PageSize,
} from '@/lib/reporting/pagination';
import { cn } from '@/lib/utils';

/*
 * Chân danh sách phân trang theo số trang (danh sách Đơn, 01/12/2026): "Hiển thị 21–40 trong 128 Đơn", chọn số dòng mỗi
 * trang, và nút trang trước · số trang · trang sau. Dưới `sm` thay dãy số bằng "Trang 2/7" để vừa màn hẹp. Nút số trang
 * đang xem có `aria-current="page"`; nút trước/sau ở đầu/cuối bị tắt (giữ chỗ, bố cục không nhảy).
 *
 * Hình `pagination` và `page-size-select` (DESIGN.md, Story 12.10): nút trang là `button-secondary` tròn 40×40 (nền
 * `surface`, viền 1px `border`, hover `hover`), cách nhau 8px để vòng focus (ra ngoài 6px) không đè nút bên cạnh. Số trang
 * 1–3 chữ số vừa vòng tròn 40×40; từ 4 chữ số ("1.000") nút nở ngang thành pill cao 40 (`min-w-10`, đệm 4px), chữ không
 * tràn viền. Trang đang xem nền mực chữ `ink-foreground` 700 (tối chanh chữ `on-brand`), viền cùng màu nền để nút không
 * đổi cỡ. "Mỗi trang" là `<select>` native cao 40 rộng 76, `appearance: none` kèm chevron trang trí. `forced-colors`:
 * trang đang xem nền `Highlight` chữ `HighlightText` (Story 12.14-b).
 */

function PageButton({ className, current, ...props }: ComponentProps<'button'> & { current?: boolean }) {
  return (
    <button
      type="button"
      aria-current={current ? 'page' : undefined}
      className={cn(
        'inline-flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-full border px-1 text-label tabular-nums transition-colors disabled:cursor-default disabled:opacity-40',
        current
          ? 'border-stage bg-stage font-bold text-stage-foreground dark:border-primary dark:bg-primary dark:text-primary-foreground forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
          : 'border-border bg-card text-foreground hover:bg-hover disabled:hover:bg-card',
        className,
      )}
      {...props}
    />
  );
}

export interface PaginationProps {
  page: number;
  pageSize: PageSize;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
  /** Tên vùng điều hướng cho trình đọc màn hình, vd. "Phân trang Đơn". */
  label: string;
  /** Danh từ đếm trong nhãn "Hiển thị …" (mặc định "Đơn"). */
  noun?: string;
  className?: string;
  'data-slot'?: string;
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  label,
  noun = 'Đơn',
  className,
  'data-slot': slot,
}: PaginationProps) {
  const sizeId = useId();
  const count = pageCountOf(total, pageSize);
  const current = Math.min(page, count);
  return (
    <div
      data-slot={slot}
      className={cn('flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between', className)}
    >
      <p data-slot="pagination-range" className="text-body-sm text-muted-foreground tabular-nums">
        {pageRangeLabel(current, pageSize, total, noun)}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:justify-end sm:gap-x-5">
        <div className="flex items-center gap-2">
          <label htmlFor={sizeId} className="text-caption text-muted-foreground">
            Mỗi trang
          </label>
          <span className="relative inline-flex">
            <select
              id={sizeId}
              data-slot="pagination-size"
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value) as PageSize)}
              className="h-10 w-[76px] cursor-pointer appearance-none rounded-sm border border-input bg-card pr-8 pl-3 text-body text-foreground tabular-nums"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
          </span>
        </div>
        <nav aria-label={label}>
          <ul className="flex items-center gap-2">
            <li>
              <PageButton aria-label="Trang trước" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>
                <ChevronLeft aria-hidden="true" className="size-5" />
              </PageButton>
            </li>
            {pageItems(current, count).map((item, index) =>
              item === 'gap' ? (
                <li
                  // Hai dấu "…" phân biệt bằng vị trí.
                  key={`gap-${index}`}
                  aria-hidden="true"
                  className="hidden w-6 text-center text-label text-muted-foreground sm:block"
                >
                  …
                </li>
              ) : (
                <li key={item} className="hidden sm:block">
                  <PageButton
                    current={item === current}
                    aria-label={`Trang ${item}`}
                    onClick={() => {
                      if (item !== current) onPageChange(item);
                    }}
                  >
                    {formatCount(item)}
                  </PageButton>
                </li>
              ),
            )}
            <li className="px-2 text-label tabular-nums sm:hidden">
              Trang {formatCount(current)}/{formatCount(count)}
            </li>
            <li>
              <PageButton aria-label="Trang sau" disabled={current >= count} onClick={() => onPageChange(current + 1)}>
                <ChevronRight aria-hidden="true" className="size-5" />
              </PageButton>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  );
}
