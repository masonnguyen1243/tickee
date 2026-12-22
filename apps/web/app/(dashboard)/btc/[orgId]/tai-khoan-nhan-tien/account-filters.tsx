'use client';

import { Check, FilterX, Search, X } from 'lucide-react';
import { useId } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  bankOptions,
  isFiltering,
  NO_FILTER,
  statusCounts,
  type PayoutAccountFilter,
  type PayoutAccountStatusFilter,
} from '@/lib/organizer/payout-account-filter';
import { cn } from '@/lib/utils';

type FilterableAccount = Parameters<typeof bankOptions>[0][number];

/**
 * Chip bật/tắt (`aria-pressed`), kèm số tài khoản: chip đang bật nền mực (`ink`) ở sáng, nền chanh (`brand-dark`) ở tối,
 * và có dấu tích (không chỉ dựa vào màu). `forced-colors` (Story 12.14-b): chip có viền `CanvasText`; chip bật và pill số
 * của nó nền `Highlight` chữ `HighlightText`.
 */
function Chip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-slot="payout-filter-chip"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-label md:min-h-10 whitespace-nowrap transition-colors forced-colors:border forced-colors:border-[CanvasText]',
        active
          ? 'bg-stage font-bold text-stage-foreground dark:bg-primary dark:text-primary-foreground forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
          : 'bg-muted text-foreground hover:bg-border',
      )}
    >
      {active ? <Check aria-hidden="true" className="size-4" /> : null}
      <span>{label}</span>{' '}
      <span
        className={cn(
          'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-caption-strong tabular-nums',
          active
            ? 'bg-stage-line text-stage-foreground dark:bg-primary-foreground dark:text-primary forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
            : 'bg-card text-muted-foreground',
          count === 0 && !active && 'font-normal',
        )}
      >
        {count}
      </span>
    </button>
  );
}

const chipRowClass =
  '-mx-card-padding -my-1.5 flex min-w-0 scroll-px-card-padding gap-2 overflow-x-auto px-card-padding py-1.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden';

const STATUS_CHIPS: { status: PayoutAccountStatusFilter; label: string }[] = [
  { status: 'default', label: 'Mặc định' },
  { status: 'other', label: 'Không mặc định' },
  { status: 'blocked', label: 'Không nhận được tiền' },
];

/**
 * Bộ lọc của danh sách tài khoản nhận tiền: ô tìm (lọc ngay khi gõ), chip trạng thái, chip ngân hàng. Chip "Không nhận
 * được tiền" chỉ hiện khi BTC có tài khoản như vậy; hàng ngân hàng chỉ hiện khi có từ hai ngân hàng. Dưới `md` mỗi hàng
 * chip cuộn ngang.
 */
export function AccountFilters({
  accounts,
  filter,
  onChange,
}: {
  accounts: readonly FilterableAccount[];
  filter: PayoutAccountFilter;
  onChange: (filter: PayoutAccountFilter) => void;
}) {
  const searchId = useId();
  const counts = statusCounts(accounts, filter.query);
  const banks = bankOptions(accounts, filter.query);
  const hasBlocked = accounts.some((a) => a.blocked);
  return (
    <div className="flex flex-col gap-3" data-slot="payout-account-filters">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <label htmlFor={searchId} className="sr-only">
            Tìm tài khoản
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={searchId}
            type="search"
            inputMode="search"
            autoComplete="off"
            placeholder="Tìm ngân hàng, chủ tài khoản, mã VA"
            value={filter.query}
            onChange={(event) => onChange({ ...filter, query: event.target.value })}
            className="pr-11 pl-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {filter.query ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Xóa chữ đang tìm"
              className="absolute top-1/2 right-1 -translate-y-1/2"
              onClick={() => onChange({ ...filter, query: '' })}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          ) : null}
        </div>
        {isFiltering(filter) ? (
          <Button
            type="button"
            variant="ghost"
            data-slot="payout-clear-filters"
            className="h-control-height-toolbar! px-3"
            onClick={() => onChange(NO_FILTER)}
          >
            <FilterX aria-hidden="true" />
            Bỏ lọc
          </Button>
        ) : null}
      </div>
      <div role="group" aria-label="Lọc theo trạng thái" className={chipRowClass}>
        <Chip label="Tất cả" count={counts.all} active={filter.status === null} onClick={() => onChange({ ...filter, status: null })} />
        {STATUS_CHIPS.filter((chip) => chip.status !== 'blocked' || hasBlocked).map((chip) => (
          <Chip
            key={chip.status}
            label={chip.label}
            count={counts[chip.status]}
            active={filter.status === chip.status}
            onClick={() => onChange({ ...filter, status: filter.status === chip.status ? null : chip.status })}
          />
        ))}
      </div>
      {banks.length > 1 ? (
        <div role="group" aria-label="Lọc theo ngân hàng" className={chipRowClass}>
          {banks.map(({ bank, count }) => (
            <Chip
              key={bank}
              label={bank}
              count={count}
              active={filter.bank === bank}
              onClick={() => onChange({ ...filter, bank: filter.bank === bank ? null : bank })}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
