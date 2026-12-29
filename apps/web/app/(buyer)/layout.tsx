import type { ReactNode } from 'react';

/**
 * Luồng mua vé của Người mua, không cần đăng nhập: trang Sự kiện `/e/{slug}`, Checkout, Trang Đơn `/orders/{code}`, xem
 * vé `/xem-ve`. Không có header (29/12/2026): không wordmark, không menu tài khoản, không nút chuyển giao diện; giao diện
 * sáng/tối theo thiết lập máy hoặc lựa chọn đã lưu. Một cột mobile-first tối đa `content-max-buyer`; trang cần 2 cột ở
 * ≥ `lg` (trang Sự kiện) đánh dấu `data-layout="wide"` để khung nở tới `content-max-landing`. Đệm trên 16px thay chỗ
 * header, bằng `lg:top-4` của panel Hạng vé dính. Báo cáo Sự kiện (đang chặn bằng `BuyerGate`) nằm ở `(public)` để có
 * header.
 */
export default function BuyerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="scrollbar-balance">
      <div className="mx-auto w-full max-w-content-max-buyer px-gutter-mobile lg:has-[[data-layout=wide]]:max-w-content-max-landing">
        <main className="pt-4 pb-section">{children}</main>
      </div>
    </div>
  );
}
