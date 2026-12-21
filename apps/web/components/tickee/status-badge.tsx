import { cn } from '@/lib/utils';

import { toneClasses, type StatusTone } from './tone';

type StatusBadgeProps = {
  tone: StatusTone;
  /** Luôn có chữ — không bao giờ chỉ chấm màu. */
  children: string;
  className?: string;
};

/**
 * `status-badge` (DESIGN.md › Components › Dùng chung): pill cao ≥ 24px, chữ `caption-strong`, chấm 6px `currentColor`
 * trước chữ. Màu theo tone (`tone.ts`), ở tối tự dùng bản `-dark`. Luôn có chữ: chấm chỉ trang trí (`aria-hidden`).
 */
export function StatusBadge({ tone, children, className }: StatusBadgeProps) {
  return (
    <span
      data-slot="status-badge"
      data-tone={tone}
      className={cn(
        'inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption-strong',
        toneClasses[tone],
        className,
      )}
    >
      <span aria-hidden="true" data-slot="status-badge-dot" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}
