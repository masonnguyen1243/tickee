import type * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * Ô nhập `components.input` (DESIGN.md › Components › Dùng chung): nền `surface`, viền 1px `input-border` (≥ 3:1), bo
 * `rounded.sm`, cao `control-height` 48, chữ 16px (Safari iOS không tự zoom), viền `ring` khi focus. Tắt: nền `sunken`,
 * không mờ. Lỗi (`aria-invalid`): viền `danger`, dòng lỗi do `FieldError` vẽ. Vòng focus 3px, cách 3px, do quy tắc
 * `:focus-visible` toàn cục (`globals.css`), nên không dùng `outline-none`. Cỡ chữ 16px là token `text-body`, lấy từ quy
 * tắc `input` ở base layer (`globals.css`), nên không đặt class cỡ chữ ở đây. `--input` chỉ là màu viền ô nhập
 * (`input-border`), không phải cỡ chữ.
 */
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-control-height w-full min-w-0 rounded-sm border border-input bg-card px-3.5 text-foreground placeholder:text-muted-foreground focus:border-ring disabled:cursor-not-allowed disabled:bg-muted aria-invalid:border-danger-text',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
