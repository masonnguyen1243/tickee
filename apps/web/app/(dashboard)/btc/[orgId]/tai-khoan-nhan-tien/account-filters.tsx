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

/** Chip bật/tắt (`aria-pressed`): chip đang bật nền đậm và có dấu tích (không chỉ dựa vào màu), kèm số tài khoản. */
function Chip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-slot="payout-filter-chip"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-label whitespace-nowrap transition-colors md:min-h-10',
        active ? 'bg-foreground font-bold text-background' : 'bg-secondary text-secondary-foreground hover:brightness-95',
      )}
    >
      {active ? <Check aria-hidden="true" className="size-4" /> : null}
      <span>{label}</span>{' '}
      <span
        className={cn(
          'min-w-5 rounded-full px-1.5 text-center text-meta font-bold tabular-nums',
          active ? 'bg-background/20 text-background' : 'bg-card text-muted-foreground',
          count === 0 && !active && 'font-normal',
        )}
      >
        {count}
      </span>
    </button>
  );
}

const chipRowClass =
  '-mx-card-padding flex min-w-0 gap-1.5 overflow-x-auto px-card-padding [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden';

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
              className="absolute top-1/2 right-1 size-9 -translate-y-1/2"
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
            className="h-11 px-3"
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
