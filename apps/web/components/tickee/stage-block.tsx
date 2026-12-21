import type * as React from 'react';

import { cn } from '@/lib/utils';

type StageBlockProps = React.ComponentProps<'section'>;

/**
 * Khối mực `ink-block` (tên "stage" của bộ cũ giữ nguyên), có ở cả sáng và tối. Bên trong được dùng chanh (`text-primary`,
 * `button-primary`), chữ phụ `text-stage-muted`. Mỗi màn Người mua tối đa một khối lớn. Bo `rounded.2xl`; ở tối nền
 * `ink-dark` trùng `surface-dark` nên thêm viền 1px `ink-border`. Khung không tương tác. Luôn mang `data-surface="ink"`
 * (đặt sau `{...props}` để nơi gọi không ghi đè): control bên trong tự lấy chữ, chữ phụ, viền và vòng focus trên mực
 * (`globals.css` › Biến có phạm vi theo bề mặt).
 */
export function StageBlock({ className, ...props }: StageBlockProps) {
  return (
    <section
      data-slot="stage-block"
      className={cn('rounded-2xl bg-stage p-gutter-mobile text-stage-foreground dark:border dark:border-stage-line', className)}
      {...props}
      data-surface="ink"
    />
  );
}
