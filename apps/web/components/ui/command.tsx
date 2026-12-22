'use client';

import { Command as CommandPrimitive } from 'cmdk';
import { Search } from 'lucide-react';
import type * as React from 'react';

import { cn } from '@/lib/utils';

// shadcn (new-york) rút gọn: chỉ các phần `Combobox` dùng. `popover-menu` (DESIGN.md): danh sách đệm 6px, mục cao 40px
// bo `rounded.sm`, hover `hover`.

function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn('flex h-full w-full flex-col overflow-hidden rounded-md text-popover-foreground', className)}
      {...props}
    />
  );
}

/**
 * Ô tìm: `input` không tự vẽ vòng (`outline-none`), vì gốc `Command` bo góc và `overflow-hidden` cắt mất vòng chung nằm
 * ngoài ô. Thay vào đó khung bọc vẽ vòng 3px `--ring` lệch −3px, nằm trong mép (như toast), khi `input` là
 * `:focus-visible` (Story 12.14-b). Khung bo hai góc trên như gốc để vòng đi theo góc bo, không bị cắt.
 */
function CommandInput({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="flex items-center gap-2 rounded-t-md border-b border-border px-3 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:-outline-offset-3 has-[input:focus-visible]:outline-ring"
    >
      <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          'h-control-height w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-muted-foreground',
          className,
        )}
        {...props}
      />
    </div>
  );
}

function CommandList({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn('max-h-72 scroll-py-1.5 overflow-x-hidden overflow-y-auto p-1.5', className)}
      {...props}
    />
  );
}

function CommandEmpty({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn('px-3 py-4 text-center text-body-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

/**
 * Mục đang được chọn bằng bàn phím (`data-selected`, focus vẫn ở ô tìm) chỉ khác bằng nền `accent`. `forced-colors`
 * (Story 12.14-b): nền bị ép về `Canvas`, nên mục đó nền `Highlight` chữ `HighlightText`, để thấy Enter sẽ chọn
 * mục nào.
 */
function CommandItem({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        'relative flex min-h-10 cursor-default items-center gap-2 rounded-sm px-3 py-2 text-body select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-45 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground forced-colors:data-[selected=true]:bg-[Highlight] forced-colors:data-[selected=true]:text-[HighlightText] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        className,
      )}
      {...props}
    />
  );
}

export { Command, CommandEmpty, CommandInput, CommandItem, CommandList };
