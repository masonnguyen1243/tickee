'use client';

import { useMutation } from '@tanstack/react-query';
import {
  ErrorCode,
  EVENT_ORDERS_SEARCH_MAX,
  parseOrderSearch,
  type EventOrderCounts,
  type EventOrderFilter,
} from '@tickee/contracts';
import { Check, Download, FilterX, Search, X } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { FieldError } from '@/components/tickee/field-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { hasErrorCode } from '@/lib/auth/api';
import { useGoToLogin } from '@/lib/auth/use-go-to-login';
import { saveBlob } from '@/lib/download';
import {
  downloadEventOrdersCsv,
  EXPORT_CSV_ERROR,
  EXPORT_CSV_LABEL,
  ORDER_FILTER_CHIPS,
  ORDERS_SEARCH_INVALID,
  ORDERS_SEARCH_LABEL,
  ORDERS_SEARCH_PLACEHOLDER,
  type OrdersFilter,
} from '@/lib/reporting/orders';
import { formatCount } from '@/lib/reporting/pagination';
import { cn } from '@/lib/utils';

/*
 * Thanh công cụ của danh sách Đơn (tách từ `orders-tab.tsx`, E6-5), dùng chung tab Đơn của Sự kiện và mục "Đơn hàng"
 * cấp BTC: chip trạng thái kèm số Đơn, ô tìm, "Bỏ lọc", "Xuất CSV".
 */

/**
 * Chip trạng thái: nút bật/tắt (`aria-pressed`), chip đang bật nền đậm và có dấu tích (không chỉ dựa vào màu). Mỗi chip
 * kèm số Đơn (`counts`, theo ô tìm, không theo chip đang chọn) khi đã tải; tên đọc được là "Đã thanh toán 8". Dưới `md`
 * một hàng cuộn ngang (không xuống dòng lệch); từ `md` xuống dòng khi hẹp.
 */
export function FilterChips({
  status,
  counts,
  onSelect,
}: {
  status: EventOrderFilter | null;
  counts?: EventOrderCounts;
  onSelect: (status: EventOrderFilter | null) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Lọc theo trạng thái"
      data-slot="order-filter-chips"
      className="-mx-card-padding flex min-w-0 gap-1 overflow-x-auto px-card-padding [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {ORDER_FILTER_CHIPS.map((chip) => {
        const active = chip.status === status;
        const count = counts?.[chip.status ?? 'all'];
        return (
          <button
            key={chip.label}
            type="button"
            aria-pressed={active}
            data-slot="order-filter-chip"
            onClick={() => onSelect(chip.status)}
            className={cn(
              'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-label md:min-h-10 whitespace-nowrap transition-colors',
              active ? 'bg-foreground font-bold text-background' : 'bg-secondary text-secondary-foreground hover:brightness-95',
            )}
          >
            {active ? <Check aria-hidden="true" className="size-4" /> : null}
            <span data-slot="order-filter-chip-label">{chip.label}</span>{' '}
            {count !== undefined ? (
              <span
                data-slot="order-filter-chip-count"
                className={cn(
                  'min-w-5 rounded-full px-1.5 text-center text-meta font-bold tabular-nums',
                  active ? 'bg-background/20 text-background' : 'bg-card text-muted-foreground',
                  count === 0 && !active && 'font-normal',
                )}
              >
                {formatCount(count)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** "Bỏ lọc" ở hàng công cụ: chỉ hiện khi đang lọc; bỏ mọi bộ lọc (chip, ô tìm, Sự kiện) về trang đầu. */
export function ClearFiltersButton({ onClear }: { onClear: () => void }) {
  return (
    <Button type="button" variant="ghost" data-slot="orders-clear-filters" className="h-11 px-3" onClick={onClear}>
      <FilterX aria-hidden="true" />
      Bỏ lọc
    </Button>
  );
}

/**
 * Ô tìm: chỉ gửi khi bấm Enter hoặc "Tìm"; chữ không nhận ra (mã Đơn, email, SĐT chưa đầy đủ) → báo ngay dưới ô, không
 * gọi API. Có chữ thì có nút xóa. Chữ trống mà gửi → bỏ tìm. Nhãn "Tìm Đơn" chỉ cho trình đọc màn hình (kính lúp và chỗ
 * gợi ý đã nói đủ), để ô nằm cùng hàng với các nút.
 */
export function SearchForm({
  search,
  onSearch,
  className,
}: {
  search: string | null;
  onSearch: (search: string | null) => void;
  className?: string;
}) {
  const ids = useId();
  const inputId = `${ids}-q`;
  const errorId = `${ids}-error`;
  const [text, setText] = useState(search ?? '');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // URL đổi từ nơi khác ("Bỏ lọc", quay lại trang trước): ô theo giá trị mới, giữ focus (không remount).
  const [shown, setShown] = useState(search);
  if (search !== shown) {
    setShown(search);
    setText(search ?? '');
    setError(null);
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const raw = text.trim();
    if (raw === '') {
      setError(null);
      if (search !== null) onSearch(null);
      return;
    }
    if (parseOrderSearch(raw) === null) {
      setError(ORDERS_SEARCH_INVALID);
      return;
    }
    setError(null);
    onSearch(raw);
  };

  const clear = () => {
    setText('');
    setError(null);
    inputRef.current?.focus();
    if (search !== null) onSearch(null);
  };

  return (
    <form
      role="search"
      onSubmit={submit}
      data-slot="order-search"
      className={cn('flex min-w-0 flex-col gap-1.5', className)}
      noValidate
    >
      <Label htmlFor={inputId} className="sr-only">
        {ORDERS_SEARCH_LABEL}
      </Label>
      <div className="flex min-w-0 gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            id={inputId}
            type="text"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={EVENT_ORDERS_SEARCH_MAX}
            placeholder={ORDERS_SEARCH_PLACEHOLDER}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            className={cn('h-11 pl-10', text && 'pr-11')}
          />
          {text ? (
            <button
              type="button"
              aria-label="Xóa ô tìm"
              data-slot="order-search-clear"
              onClick={clear}
              className="absolute inset-y-0 right-0 inline-flex w-11 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>
        <Button type="submit" variant="secondary" className="h-11 border border-border px-4 shadow-none">
          Tìm
        </Button>
      </div>
      <FieldError id={errorId} message={error} />
    </form>
  );
}

/**
 * "Xuất CSV" (Story 6.3): tải mọi Đơn khớp bộ lọc đang áp dụng (`filter` đọc từ URL: chip và chữ tìm đã gửi, không phải
 * chữ đang gõ dở). Đang tải → spinner, chặn bấm lặp, tới khi nhận trọn file; rồi lưu bằng `<a download>` với tên file của
 * api. 401 → đăng nhập; đồng ý NĐ 13, bị xóa khỏi BTC do khung xử lý; lỗi khác hoặc
 * đứt giữa chừng → toast, bấm lại được. Luôn hiện, kể cả khi danh sách trống (file chỉ có hàng tiêu đề).
 */
export function ExportCsvButton({ orgId, eventId, filter }: { orgId: string; eventId: string; filter: OrdersFilter }) {
  const goToLogin = useGoToLogin();
  const exportCsv = useMutation({
    mutationFn: (current: OrdersFilter) => downloadEventOrdersCsv(orgId, eventId, current),
    onSuccess: ({ blob, filename }) => saveBlob(blob, filename),
    onError: (error) => {
      if (handledElsewhere(error)) {
        if (hasErrorCode(error, ErrorCode.UNAUTHENTICATED)) goToLogin();
        return;
      }
      toast.error(EXPORT_CSV_ERROR);
    },
  });
  return (
    <Button
      type="button"
      variant="secondary"
      data-slot="orders-export-csv"
      className="h-11 border border-border px-4 shadow-none"
      loading={exportCsv.isPending}
      onClick={() => exportCsv.mutate(filter)}
    >
      <Download aria-hidden="true" />
      {EXPORT_CSV_LABEL}
    </Button>
  );
}
