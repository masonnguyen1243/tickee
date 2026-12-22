'use client';

import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';
import type * as React from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

import { useTheme } from '@/lib/use-theme';

// shadcn nguyên trạng, chỉ thay `next-themes` bằng `useTheme` (theme đang dùng: lựa chọn ở nút chuyển giao diện, chưa
// chọn thì theo hệ thống; đổi 02/11/2026) và Việt hóa nhãn a11y mặc định của Sonner. `zIndex: 60` thay 999999999 của
// Sonner, theo thứ tự lớp của DESIGN.md › Elevation & Depth: nội dung → purchase-bar (40) → Sheet/Dialog (50) → toast
// (60) → scan-result-overlay (70). Vị trí và thời gian hiện là mặc định của Sonner, giữ như code.
//
// `toast` (DESIGN.md › Components › Dùng chung): khối mực nhỏ ở cả hai chế độ. Nền `--stage` (sáng `ink`, tối
// `ink-dark` = `surface-dark`), chữ `ink-foreground`, viền 1px `ink-border`, bo `rounded.lg`. Nút hành động chữ chanh
// `ink-accent` trên nền mực (Sonner mặc định tô nút bằng màu chữ: nền sáng, chanh trên đó cấm). Chữ phụ, vòng focus,
// icon lỗi và chuyển động 200ms ở `globals.css` (toast nằm trong selector khối mực).
const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useTheme();
  return (
    <Sonner
      theme={theme}
      className="toaster group"
      containerAriaLabel="Thông báo"
      toastOptions={{
        closeButtonAriaLabel: 'Đóng thông báo',
        // CSS của Sonner không nằm trong cascade layer nên thắng lớp tiện ích; `!` để ghi đè nền và chữ của nút.
        classNames: {
          actionButton:
            'rounded-full! bg-transparent! px-1! text-ink-accent! font-semibold! underline underline-offset-3',
        },
      }}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--stage)',
          '--normal-text': 'var(--stage-foreground)',
          '--normal-border': 'var(--stage-line)',
          '--border-radius': 'var(--radius-lg)',
          zIndex: 60,
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
