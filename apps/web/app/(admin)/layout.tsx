import type { ReactNode } from 'react';

import { InkTopbar } from '@/components/tickee/ink-topbar';
import { SiteHeader } from '@/components/tickee/site-header';

/**
 * Khu Quản trị Tingee (`/admin`), DESIGN.md › Layout & Spacing (Story 12.13, mock `key-admin.html`): topbar mực
 * (`InkTopbar`, cùng thanh của Dashboard) tràn ngang, không dính, nội dung thanh (`SiteHeader compact`: wordmark, menu
 * tài khoản không có mục "Quản trị", nút đổi giao diện) thẳng cột nội dung; dưới thanh một cột tối đa 1152px
 * (`max-w-6xl`), lề `gutter-mobile` rồi 32px từ `md`, không sidebar hay mục điều hướng. Ai có quyền thì tự mở `/admin`.
 *
 * Thanh nằm ngoài phần tử `scrollbar-balance` của nội dung (đặt trong đó thì ở máy có thanh cuộn cổ điển, thanh mực hở
 * một dải bên trái), và tự mang `scrollbar-balance` bên trong để cột của thanh lệch cùng cột nội dung. `pt-8` của
 * `main` là trọn khoảng 32px từ đáy thanh tới nội dung, như mock, nên khung chặn của `useAdminGate`, khối tải và trang
 * đã tải đứng cùng một chỗ, không nhảy khi tải xong.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <InkTopbar slot="platform-admin-header-bar">
        <div className="scrollbar-balance">
          <div className="mx-auto w-full max-w-6xl px-gutter-mobile md:px-8">
            <SiteHeader compact />
          </div>
        </div>
      </InkTopbar>
      <div className="scrollbar-balance">
        <div className="mx-auto w-full max-w-6xl px-gutter-mobile md:px-8">
          <main className="pt-8 pb-section">{children}</main>
        </div>
      </div>
    </>
  );
}
