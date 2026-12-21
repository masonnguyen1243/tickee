'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import type * as React from 'react';

import { cn } from '@/lib/utils';

// shadcn (new-york) `Tabs` trên radix-ui: phím mũi tên chuyển tab, `aria-selected`/`aria-controls` tự gắn. `tabs` của
// DESIGN.md là gạch chân (thay dải pill của code, chỉ bằng className): dải trong suốt có đường chia 1px `border` ở đáy;
// tab cao 40, chữ `body-sm` 500 muted; tab đang chọn chữ 700 `text` với vạch 4px bo trên (mực ở sáng, chanh ở tối) đè
// lên đường chia. Đổi màu trong 150ms.
// Vạch vẽ ở lớp dưới của tab (Story 12.14-b, Quyết định 3): tab tạo ngữ cảnh xếp lớp riêng (`isolate`) và vạch `::after`
// có `z-index` âm, nên vạch nằm dưới vòng focus của tab mà vẫn hiện (tab không có nền). Không vậy thì vạch, phần tử định
// vị vẽ sau, che cạnh dưới của vòng. `forced-colors`: nền `::after` bị ép về `Canvas` nên vạch đang chọn đặt `CanvasText`.

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn('flex flex-col gap-stack', className)} {...props} />;
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        // `justify-start`: khi tràn (cuộn ngang) tab đầu không bị cắt mất bên trái.
        // Đệm 6px (`p-1.5`): dải có cuộn nên cắt phần tràn; vòng focus 3px cách 3px của tab cần đủ 6px. Đường chia vẽ
        // bằng bóng trong ở đáy dải (không tốn chỗ), nằm trong khung nên không bị cắt.
        'inline-flex w-full max-w-full items-center justify-start gap-1 overflow-x-auto p-1.5 text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]',
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'relative isolate inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-3.5 text-body-sm font-medium whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:font-bold data-[state=active]:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0',
        // Vạch 4px bo trên 4px (mock khu Quản trị Tingee, Story 12.13): kéo xuống đúng phần đệm 6px của dải nên mép dưới trùng đáy dải,
        // đè lên đường chia; `-z-10` cho vạch nằm dưới vòng focus.
        'after:absolute after:inset-x-2.5 after:-bottom-1.5 after:-z-10 after:h-1 after:rounded-t-[4px] after:bg-transparent after:transition-colors after:duration-150 data-[state=active]:after:bg-stage dark:data-[state=active]:after:bg-ink-accent forced-colors:data-[state=active]:after:bg-[CanvasText]',
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn('flex-1', className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
