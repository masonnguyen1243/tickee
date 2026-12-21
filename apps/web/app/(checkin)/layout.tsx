import type { Viewport } from 'next';
import type { ReactNode } from 'react';

import { ScannerScreen } from './scanner-screen';

/**
 * `viewport-fit=cover` chỉ cho Màn quét (Story 5.3): nội dung vẽ tới mép màn (tai thỏ, thanh home), layout tự chừa
 * `env(safe-area-inset-*)`. Các trang khác giữ viewport gốc (`app/layout.tsx`), nên safe-area ở đó vẫn bằng 0.
 */
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

/**
 * Màn quét của Thành viên Sự kiện có quyền Soát vé và Owner (Epic 5), `/events/{eventId}`: toàn màn hình, dọc,
 * mobile-first, không `SiteHeader` (đỉnh màn có tên Sự kiện và menu tài khoản riêng, Story 11.1); padding safe-area ở cả
 * bốn phía. Phiên nằm ở origin API nên server web không biết ai đang xem: trang tự chặn chưa đăng nhập ở trình duyệt.
 *
 * Luôn nền mực, không theo theme của app (`ScannerScreen`, DESIGN.md › Soát vé › scanner-screen, Story 12.6). Portal (Tra
 * tay, lớp phủ kết quả) nằm ngoài khối này nên tự mang `data-theme="dark"`; menu thả của tài khoản theo theme của app.
 */
export default function CheckinLayout({ children }: { children: ReactNode }) {
  return <ScannerScreen>{children}</ScannerScreen>;
}
