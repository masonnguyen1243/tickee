import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * `dashboard-topbar` (DESIGN.md › Dashboard BTC & Quản trị Tingee; Story 12.8, dùng lại ở 12.13): khối mực
 * `data-surface="ink"` tràn ngang chứa `SiteHeader compact` (wordmark, menu tài khoản, nút đổi giao diện). Chữ, nút và
 * vòng focus (`focus-on-ink`) lấy từ biến của bề mặt, không ép nền nút. Icon logo tô chanh tại đây (`LogoMark` mặc định
 * mực ở chế độ sáng; không sửa `Wordmark` dùng chung). Phần `header` cao `min-h-15` (60px ở cỡ chữ gốc 16px, nút sm
 * `h-10` + `py-2.5`), cộng viền dưới 1px có ở cả hai chế độ (sáng trong suốt, tối `ink-border`) nên thanh cao
 * `calc(var(--spacing) * 15 + 1px)` ở mọi theme.
 *
 * Chỉ là hình của thanh: nơi gọi đặt `slot` (`data-slot`, móc kiểm và móc CSS riêng của từng khung), vị trí (dính hay
 * không) và lề ngang qua `className`. Topbar Dashboard (`dashboard-header-bar`) dính đỉnh, `scroll-padding-top` của
 * `globals.css` gắn với slot đó; topbar Quản trị (`platform-admin-header-bar`) không dính.
 */
export function InkTopbar({ slot, className, children }: { slot: string; className?: string; children: ReactNode }) {
  return (
    <div
      data-slot={slot}
      data-surface="ink"
      className={cn(
        'border-b border-transparent bg-stage text-foreground dark:border-stage-line [&_[data-slot=logo-mark]]:text-ink-accent [&_header]:min-h-15 [&_header]:py-2.5',
        className,
      )}
    >
      {children}
    </div>
  );
}
