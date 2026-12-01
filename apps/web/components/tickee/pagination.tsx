'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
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
 */

function PageButton({ className, current, ...props }: ComponentProps<'button'> & { current?: boolean }) {
  return (
    <button
      type="button"
      aria-current={current ? 'page' : undefined}
      className={cn(
        'inline-flex size-10 cursor-pointer items-center justify-center rounded-md text-label tabular-nums transition-colors disabled:cursor-default disabled:opacity-40',
        current
          ? 'bg-foreground font-bold text-background'
          : 'text-foreground hover:bg-accent disabled:hover:bg-transparent',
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
      <p data-slot="pagination-range" className="text-meta text-muted-foreground tabular-nums">
        {pageRangeLabel(current, pageSize, total, noun)}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:justify-end sm:gap-x-5">
        <div className="flex items-center gap-2">
          <label htmlFor={sizeId} className="text-meta text-muted-foreground">
            Mỗi trang
          </label>
          <select
            id={sizeId}
            data-slot="pagination-size"
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value) as PageSize)}
            className="h-10 cursor-pointer rounded-md border border-input bg-card px-2 text-label text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
        <nav aria-label={label}>
          <ul className="flex items-center gap-1">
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
