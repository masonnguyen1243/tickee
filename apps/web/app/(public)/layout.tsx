import type { ReactNode } from 'react';

import { SiteHeader } from '@/components/tickee/site-header';

/**
 * Bề mặt công khai có header: các trang tài khoản (đăng nhập, đăng ký, quên mật khẩu, đồng ý, nhận quyền Owner), chính
 * sách, Báo cáo Sự kiện, UI kit. Một cột mobile-first. Luồng mua
 * vé (trang Sự kiện, Checkout, Trang Đơn, xem vé) nằm ở `(buyer)`, không header. Trang cần 2 cột ở ≥ `lg` (UI kit)
 * đánh dấu `data-layout="wide"` để khung nở tới `content-max-landing`.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="scrollbar-balance">
      <div className="mx-auto w-full max-w-content-max-buyer px-gutter-mobile lg:has-[[data-layout=wide]]:max-w-content-max-landing">
        <SiteHeader />
        <main className="pb-section">{children}</main>
      </div>
    </div>
  );
}
