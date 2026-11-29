'use client';

import { useMutation } from '@tanstack/react-query';
import { ErrorCode, EVENT_ORDERS_SEARCH_MAX, parseOrderSearch, type EventOrderFilter } from '@tickee/contracts';
import { Check, Download, X } from 'lucide-react';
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
import { cn } from '@/lib/utils';

/* Thanh công cụ của tab Đơn (tách từ `orders-tab.tsx`, E6-5): chip trạng thái, ô tìm, "Xuất CSV". */

/** Chip trạng thái: nút bật/tắt (`aria-pressed`), chip đang bật có dấu tích (không chỉ dựa vào màu). */
export function FilterChips({
  status,
  onSelect,
}: {
  status: EventOrderFilter | null;
  onSelect: (status: EventOrderFilter | null) => void;
}) {
  return (
    <div role="group" aria-label="Lọc theo trạng thái" data-slot="order-filter-chips" className="flex flex-wrap gap-2">
      {ORDER_FILTER_CHIPS.map((chip) => {
        const active = chip.status === status;
        return (
          <button
            key={chip.label}
            type="button"
            aria-pressed={active}
            data-slot="order-filter-chip"
            onClick={() => onSelect(chip.status)}
            className={cn(
              'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-label transition-colors',
              active
                ? 'border-transparent bg-secondary font-bold text-secondary-foreground'
                : 'border-border bg-card text-foreground hover:bg-accent',
            )}
          >
            {active ? <Check aria-hidden="true" className="size-4" /> : null}
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Ô tìm: chỉ gửi khi bấm Enter hoặc "Tìm"; chữ không nhận ra (mã Đơn, email, SĐT chưa đầy đủ) → báo ngay dưới ô, không
 * gọi API. Có chữ thì có nút xóa. Chữ trống mà gửi → bỏ tìm.
 */
export function SearchForm({ search, onSearch }: { search: string | null; onSearch: (search: string | null) => void }) {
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
    <form role="search" onSubmit={submit} data-slot="order-search" className="flex min-w-0 flex-col gap-1.5" noValidate>
      <Label htmlFor={inputId}>{ORDERS_SEARCH_LABEL}</Label>
      <div className="flex min-w-0 gap-2">
        <div className="relative min-w-0 flex-1">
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
            className={text ? 'pr-11' : undefined}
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
        <Button type="submit" variant="secondary">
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
 * api. 401 → đăng nhập; 2FA, đồng ý NĐ 13, bị xóa khỏi BTC do khung xử lý (2FA xong thì tự xuất lại); lỗi khác hoặc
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
      loading={exportCsv.isPending}
      onClick={() => exportCsv.mutate(filter)}
    >
      <Download aria-hidden="true" />
      {EXPORT_CSV_LABEL}
    </Button>
  );
}
