import type * as React from 'react';

import { cn } from '@/lib/utils';

type PurchaseBarProps = {
  /** Dòng trên, chữ phụ: "Tổng · 2 vé", "Chọn vé để tiếp tục", hoặc thông báo thay cả thanh ("Hết vé"). */
  caption: string;
  /** Dòng dưới, cỡ `total`: "300.000đ" / "Miễn phí". Không có → chỉ một dòng `caption`. */
  total?: string;
  /** Nút chính bên phải (`button-primary`): "Mua", "Đăng ký"; Checkout (3.2) đặt "Gửi Đơn". */
  action?: React.ReactNode;
  className?: string;
};

/**
 * `purchase-bar` (DESIGN.md › Người mua): bo `2xl`, cao `purchase-bar` 80 (nút `control-height-bar` 52 + đệm 14px trên
 * dưới), mang `data-surface="ink-brand"`. Sáng: khối mực (`bg-bar`), chú thích `ink-muted`, tổng chanh, nút
 * `button-primary`, vòng focus `focus-on-ink`. Tối: khối chanh (nền `--primary` do `globals.css` đặt theo
 * `[data-theme='dark'] [data-surface='ink-brand']`), chữ và tổng `on-brand`, nút `button-ink` bản tối, vòng
 * `focus-on-brand`. Màu chữ, tổng và vòng đi qua biến của bề mặt nên không cần `dark:` riêng.
 * Nút do nơi gọi truyền vào (`action`); cao, độ co và màu tối của nút đặt bằng selector con ở đây, để Trang Sự kiện và
 * Checkout giống nhau. Tổng giữ một dòng, cột trái không co: khi chật (320px, tổng 8 chữ số) nút co lại, nhãn tràn vào
 * đệm ngang của nút mà vẫn nằm trong nút.
 * < `lg`: nổi dính đáy, cách mép 10px + safe-area; trang tự chừa đáy bằng chiều cao thanh và `scroll-padding-bottom`
 * (globals.css, theo `data-slot`) nên focus và nội dung cuối trang không bị che. ≥ `lg`: nằm trong luồng (vd. dưới danh
 * sách Hạng vé trong panel đang sticky).
 * Đệm và khoảng cách viết bằng px (`py-[14px] pl-[18px] pr-[10px] gap-[12px]`, Story 12.14-c) như chiều cao nút và
 * khoảng chừa đáy (`--purchase-bar-clearance` ở `globals.css`, dựng từ `--spacing-purchase-bar`, đều px): theo rem thì khi
 * người dùng phóng cỡ chữ gốc (200%), thanh cao hơn khoảng chừa (đệm dọc) hoặc chật đi 40px khiến tổng, chú thích xuống
 * dòng (đệm ngang), và che phần tử đang focus.
 */
export function PurchaseBar({ caption, total, action, className }: PurchaseBarProps) {
  return (
    <div
      data-slot="purchase-bar"
      data-surface="ink-brand"
      className={cn(
        'fixed right-[10px] left-[calc(10px_+_100vw_-_100%)] bottom-[calc(10px+env(safe-area-inset-bottom))] z-40 mx-auto flex min-h-purchase-bar max-w-content-max-buyer items-center justify-between gap-[12px] rounded-2xl bg-bar py-[14px] pr-[10px] pl-[18px] text-foreground',
        'lg:static lg:inset-auto lg:mx-0 lg:max-w-none',
        '[&_[data-slot=button]]:h-control-height-bar [&_[data-slot=button]]:min-w-0 [&_[data-slot=button]]:shrink',
        'dark:[&_[data-slot=button]]:bg-btn-on-light dark:[&_[data-slot=button]]:text-btn-on-light-foreground',
        className,
      )}
    >
      <div className="shrink-0">
        <p
          data-slot="purchase-bar-caption"
          className={cn('tabular-nums', total ? 'text-caption text-muted-foreground' : 'text-label')}
        >
          {caption}
        </p>
        {total ? (
          <p data-slot="purchase-bar-total" className="text-total whitespace-nowrap text-brand-text tabular-nums">
            {total}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
