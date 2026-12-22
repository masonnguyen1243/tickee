'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2Icon } from 'lucide-react';
import { Slot } from 'radix-ui';
import type * as React from 'react';

import { cn } from '@/lib/utils';

/*
 * Nút theo DESIGN.md § Components › Nút ("Mực & Chanh"): mọi nút là pill, chữ `button` 15/600 (`sm`: `button-sm` 14/600).
 * Hover sẫm khoảng 8% (`brightness-92`, `[ASSUMPTION]`), nhấn `scale(.98)`, chuyển 150ms `ease-out`; tắt `opacity .4`.
 * `prefers-reduced-motion: reduce`: không scale (`motion-safe:`), không transition (quy tắc cuối `globals.css`); nút filled
 * (`primary`, `primary-on-light`, `destructive`) sẫm 8% ngay lúc nhấn (`motion-reduce:active:brightness-92`) để máy cảm
 * ứng, vốn không có hover, vẫn thấy phản hồi.
 * Vòng focus do quy tắc `:focus-visible` toàn cục (`globals.css`, màu theo `--ring` của bề mặt), nên không dùng
 * `outline-none` ở đây. Màu chữ, viền, nền hover của `ghost`, `outline`, `link` đi qua `--foreground`, `--accent`,
 * `--brand-text`, nên trong khối `data-surface="ink"` tự thành màu trên mực.
 */
const buttonVariants = cva(
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full text-button transition-[background-color,border-color,color,filter,opacity,scale,transform] duration-150 ease-out motion-safe:active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        /**
         * `button-primary`: chanh, chữ mực. Nút chính trên khối mực, ở Dashboard BTC, Quản trị Tingee, trang auth, Soát vé
         * và các hộp thoại dùng chung. Vòng focus là của nền (`focus` / `focus-dark`), không `focus-on-brand`.
         */
        primary: 'bg-primary text-primary-foreground hover:brightness-92 motion-reduce:active:brightness-92',
        /**
         * `button-ink` qua `--btn-on-light-*`: nền mực chữ chanh ở sáng, nền sáng chữ mực ở tối. Hành động mạnh thứ hai trên
         * nền sáng ở bề mặt Người mua; không làm nút chính ở Dashboard BTC hay Quản trị Tingee.
         */
        'primary-on-light':
          'bg-btn-on-light text-btn-on-light-foreground hover:brightness-92 motion-reduce:active:brightness-92',
        /** `button-secondary`: surface, viền 1px `border`, hover `hover`. Không đặt trên mực (dùng `outline`). */
        secondary: 'border border-border bg-card text-card-foreground hover:bg-hover',
        /** `button-destructive`: nền `danger`, chữ `on-danger`. */
        destructive: 'bg-destructive text-destructive-foreground hover:brightness-92 motion-reduce:active:brightness-92',
        /** `button-ghost`: nền trong, hover `--accent` (trên mực: `ink-border`). */
        ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
        /**
         * `button-outline`: viền 1.5px màu chữ (trên mực: `ink-foreground`). Chỉ cho hành động phụ, không bao giờ là hành
         * động chính.
         */
        outline: 'border-[1.5px] border-foreground text-foreground hover:bg-accent hover:text-accent-foreground',
        /** `text-link`: `brand-text` (trên mực: chanh) `label` 14/600, gạch dưới lệch 3px. */
        link: 'text-brand-text text-label underline underline-offset-3',
      },
      size: {
        default: 'h-control-height px-6',
        /** Cao 40 (`control-height-sm`), viết `h-10` cùng giá trị (có từ trước Story 12.14-a, giữ). */
        sm: 'h-10 px-4 text-button-sm',
        /** `control-height-lg` 56 (Landing). */
        lg: 'h-control-height-lg px-7.5',
        icon: 'size-icon-button',
      },
    },
    /*
     * `link` cỡ `sm` và `icon` cao theo chữ (`h-auto`; `icon` giữ rộng 40); cỡ mặc định giữ cao 48, `lg` giữ 56. Đúng hình
     * trước Story 12.14-a: khi đó `cn()` không gộp `h-auto` với lớp token spacing, cả hai cùng ở lại và trong CSS
     * `h-control-height`, `h-control-height-lg` đứng sau (thắng) `h-auto`, còn `h-auto` đứng sau (thắng) `size-icon-button`
     * (Quyết định 1 của spec 12.14-a).
     */
    compoundVariants: [
      { variant: 'link', size: ['sm', 'icon'], className: 'h-auto px-0' },
      { variant: 'link', size: ['default', 'lg'], className: 'px-0' },
    ],
    defaultVariants: {
      variant: 'primary-on-light',
      size: 'default',
    },
  },
);

type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /**
     * Nút đang gọi mạng: spinner trong nút, giữ độ rộng, bỏ qua bấm lặp, `aria-busy`.
     * Không `disabled` để giữ focus và tránh đổi màu. Không dùng cùng `asChild`.
     */
    loading?: boolean;
  };

function Button({ className, variant, size, asChild = false, loading = false, onClick, children, ...props }: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, className }));

  if (asChild) {
    return (
      <Slot.Root data-slot="button" className={classes} onClick={onClick} {...props}>
        {children}
      </Slot.Root>
    );
  }

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = (event) => {
    if (loading) {
      // Chặn cả submit form khi đang gửi.
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      data-slot="button"
      data-loading={loading || undefined}
      aria-busy={loading || undefined}
      className={classes}
      onClick={handleClick}
      {...props}
    >
      {/* Nhãn luôn render để độ rộng không đổi; khi loading ẩn bằng `opacity-0` để vẫn nằm trong cây a11y
          (tên nút thành "<nhãn> Đang xử lý"). */}
      <span className={cn('inline-flex items-center justify-center gap-2', loading && 'opacity-0')}>{children}</span>
      {loading ? (
        <span data-slot="button-spinner" className="absolute inset-0 flex items-center justify-center">
          <Loader2Icon aria-hidden="true" className="size-5 animate-spin" />
          <span className="sr-only">Đang xử lý</span>
        </span>
      ) : null}
    </button>
  );
}

export { Button, buttonVariants };
export type { ButtonProps };
