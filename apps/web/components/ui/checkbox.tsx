'use client';

import { CheckIcon } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import type * as React from 'react';

import { cn } from '@/lib/utils';

// shadcn (new-york) trên `Checkbox` của radix-ui. Ô 20px nhưng vùng chạm do `Label` bao quanh mở rộng. DESIGN.md ›
// Components › input: bo `rounded.xs`; chưa chọn viền 1.5px `input-border` nền `surface`; chọn nền mực dấu tích chanh,
// tối đảo lại (nền chanh dấu tích `on-brand`), vì mực tối trùng nền thẻ tối.

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer size-5 shrink-0 cursor-pointer rounded-xs border-[1.5px] border-input bg-card disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:border-stage data-[state=checked]:bg-stage data-[state=checked]:text-ink-accent dark:data-[state=checked]:border-ink-accent dark:data-[state=checked]:bg-ink-accent dark:data-[state=checked]:text-primary-foreground',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="flex items-center justify-center">
        <CheckIcon aria-hidden="true" className="size-4" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
