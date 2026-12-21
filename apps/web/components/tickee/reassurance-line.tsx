import { ShieldCheck } from 'lucide-react';

import { cn } from '@/lib/utils';

/** Copy chuẩn của "Chờ lâu" (EXPERIENCE › State Patterns). */
export const REASSURANCE_TEXT = 'Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại.';

/**
 * `reassurance-line` (DESIGN.md › Thanh toán & Vé): khi Người mua đã chờ lâu ở màn chờ thanh toán, `ink-block` nhỏ bo
 * `xl` đệm 14px, khiên chanh `ink-accent`, chữ `body-sm` 500 `ink-foreground` thay dòng chờ, để không ai chuyển tiền hai
 * lần. Tối: nền `ink-dark` gần trùng nền trang nên thêm viền 1px `ink-border` như `StageBlock`. Người gọi đặt nó trong
 * vùng `aria-live="polite"` để trình đọc màn hình đọc khi nó xuất hiện.
 */
export function ReassuranceLine({ className }: { className?: string }) {
  return (
    <p
      data-slot="reassurance-line"
      data-surface="ink"
      className={cn(
        'flex items-start gap-2.5 rounded-xl bg-stage p-[14px] text-body-sm font-medium text-stage-foreground dark:border dark:border-stage-line',
        className,
      )}
    >
      <ShieldCheck aria-hidden="true" className="mt-px size-5 shrink-0 text-ink-accent" />
      <span>{REASSURANCE_TEXT}</span>
    </p>
  );
}
