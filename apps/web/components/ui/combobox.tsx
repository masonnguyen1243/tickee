'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { comboboxFilter } from '@/lib/combobox-filter';
import { cn } from '@/lib/utils';

/*
 * `Combobox` theo shadcn (DESIGN.md: dùng nguyên trạng): nút `role="combobox"` mở `Popover` chứa `Command` (cmdk) gồm ô
 * tìm và `listbox`; `aria-controls` của nút do `PopoverTrigger` gắn vào nội dung đang mở. Tìm theo `label` và `keywords`
 * (vd. tên hiển thị hoặc tên đăng nhập), không phân biệt dấu và chữ hoa (`comboboxFilter`). Bàn phím: Enter/Space/↓ mở,
 * ↑/↓ di chuyển, Enter chọn, Esc đóng và trả focus về nút. Mỗi mục có chữ phụ (`detail`, `hint`) và badge tùy chọn.
 * Nút trông như `Input`: viền `input`, khi focus viền `ring` (Story 12.14-b), vòng focus chung.
 */

export type ComboboxOption = {
  /** Giá trị duy nhất (vd. tên đăng nhập). */
  value: string;
  /** Dòng chính. */
  label: string;
  /** Dòng phụ đơn cách (vd. tên đăng nhập). */
  detail?: string;
  /** Chữ phụ theo trạng thái (vd. "Đã gán · Soát vé"). */
  hint?: string;
  /** Badge (vd. "Đã khóa"). */
  badge?: ReactNode;
  /** Từ tìm thêm ngoài `label`. */
  keywords?: string[];
};

type ComboboxProps = {
  id?: string;
  options: readonly ComboboxOption[];
  value: string | null;
  onValueChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  /** Tên đọc được của nút khi chưa có `<label htmlFor>`. */
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  disabled?: boolean;
  className?: string;
};

export function Combobox({
  id,
  options,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled = false,
  className,
  ...aria
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={aria['aria-label']}
          aria-describedby={aria['aria-describedby']}
          aria-invalid={aria['aria-invalid']}
          disabled={disabled}
          data-slot="combobox-trigger"
          className={cn(
            'flex h-control-height w-full min-w-0 items-center justify-between gap-2 rounded-sm border border-input bg-card px-3.5 text-left text-body text-foreground focus:border-ring disabled:cursor-not-allowed disabled:bg-muted aria-invalid:border-danger-text',
            className,
          )}
        >
          <span className={cn('min-w-0 truncate', !selected && 'text-muted-foreground')}>
            {selected ? (selected.detail ? `${selected.label} · ${selected.detail}` : selected.label) : placeholder}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="p-0" data-slot="combobox-content">
        <Command filter={comboboxFilter}>
          <CommandInput placeholder={searchPlaceholder} aria-label={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            {options.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.label, ...(option.keywords ?? [])]}
                onSelect={() => {
                  onValueChange(option.value);
                  setOpen(false);
                }}
                data-slot="combobox-option"
              >
                <Check
                  aria-hidden="true"
                  className={cn('self-start mt-1', option.value === value ? 'opacity-100' : 'opacity-0')}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 wrap-break-word">{option.label}</span>
                    {option.badge}
                  </span>
                  {option.detail ? (
                    <span className="min-w-0 font-mono text-body-sm break-all text-muted-foreground">{option.detail}</span>
                  ) : null}
                  {option.hint ? (
                    <span data-slot="combobox-option-hint" className="text-body-sm wrap-break-word text-muted-foreground">
                      {option.hint}
                    </span>
                  ) : null}
                </span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
