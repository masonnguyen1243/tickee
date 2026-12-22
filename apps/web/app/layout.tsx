import type { Metadata, Viewport } from 'next';
import { Be_Vietnam_Pro, Bricolage_Grotesque } from 'next/font/google';
import { Suspense, type ReactNode } from 'react';

import { NoticeToast } from '@/components/tickee/notice-toast';
import { Toaster } from '@/components/ui/sonner';
import { THEME_SCRIPT } from '@/lib/theme';

import { Providers } from './providers';
import './globals.css';

// Hai họ font (DESIGN.md › Typography, "Mực & Chanh"): Be Vietnam Pro cho thân chữ, nhãn, nút, bảng, form
// (`--font-sans`, font của `body`); Bricolage Grotesque variable (trục `opsz`, `wdth`) cho display, heading, giá, số
// liệu, tem, wordmark (`--font-display`, gắn theo token chữ ở globals.css). Cả hai có subset `vietnamese`, không chặn
// hiển thị.
const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-sans',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ['vietnamese', 'latin'],
  axes: ['opsz', 'wdth'],
  variable: '--font-display',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
});

export const metadata: Metadata = {
  title: 'Tickee',
  description: 'Mua vé sự kiện',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Không khai `colorScheme` và `themeColor` (meta theo hệ thống): `color-scheme` do globals.css đặt theo `data-theme`,
  // `<meta name="theme-color">` do script theme đặt theo theme đang dùng (lib/theme.ts).
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // `suppressHydrationWarning`: script theme đặt `data-theme` lên <html> trước khi React hydrate.
    <html lang="vi" className={`${beVietnamPro.variable} ${bricolageGrotesque.variable}`} suppressHydrationWarning>
      <head>
        {/* Chặn vẽ cho tới khi áp theme (lựa chọn đã lưu hoặc theo hệ thống): không nhấp nháy sai màu. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
        <Toaster />
        <Suspense fallback={null}>
          <NoticeToast />
        </Suspense>
      </body>
    </html>
  );
}
