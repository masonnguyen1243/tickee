import type { LucideIcon } from 'lucide-react';
import type * as React from 'react';

import { cn } from '@/lib/utils';

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  /** Câu mô tả; bỏ khi tiêu đề đã đủ nghĩa (vd. "Không có gì cần xử lý."). */
  description?: string;
  /** Tối đa một nút. */
  action?: React.ReactElement;
  className?: string;
};

/**
 * `empty-state` (DESIGN.md › Components › Dùng chung): ô minh họa 84px nền `sunken` bo `rounded.2xl` chứa icon lucide
 * 40px muted nét 1.5, một câu tiêu đề `title`, tối đa một câu mô tả `body-sm` muted (rộng tối đa 340px), tối đa một nút.
 * Biến thể nút theo nơi gọi: nút phụ `secondary`, nút chính `primary` cỡ `sm`.
 */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div data-slot="empty-state" className={cn('flex flex-col items-center gap-2 py-section text-center', className)}>
      <div
        aria-hidden="true"
        data-slot="empty-state-tile"
        className="flex size-21 items-center justify-center rounded-2xl bg-muted"
      >
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-10 text-muted-foreground" />
      </div>
      <p className="text-title">{title}</p>
      {description ? <p className="max-w-[340px] text-body-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
