import type * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Ô nhập nhiều dòng, cùng kiểu với `Input` (`components.input`): nền `surface`, viền 1px `input-border`, bo `rounded.sm`,
 * đệm 11×14, chữ 16px (quy tắc `textarea` ở base layer; Safari iOS không tự zoom). Cao theo `rows` của nơi gọi (4 dòng
 * ≈ 128px). Viền `ring` khi focus, viền `danger-text` khi `aria-invalid`; tắt: nền `sunken`, không mờ. Vòng focus 3px
 * cách 3px do quy tắc `:focus-visible` toàn cục.
 */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'min-h-28 w-full min-w-0 rounded-sm border border-input bg-card px-3.5 py-2.75 text-foreground placeholder:text-muted-foreground focus:border-ring disabled:cursor-not-allowed disabled:bg-muted aria-invalid:border-danger-text',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
