import type { ReactNode } from 'react';

import { SiteHeader } from '@/components/tickee/site-header';

/**
 * Landing BTC (`/`): khung rộng hơn cột 480px của các trang công khai khác (đăng nhập, đồng ý, bảo mật).
 * Header là thanh nổi bo tròn (14/12/2026): viên `card` có bóng mềm, dính đỉnh khi cuộn, nền phía sau mờ đi; nút tài
 * khoản và nút sáng/tối bo tròn, nền `muted` để tách khỏi thanh.
 */
export default function LandingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="scrollbar-balance">
      <div className="mx-auto w-full max-w-content-max-landing px-gutter-mobile md:px-8">
        <div
          data-slot="landing-header-bar"
          className="sticky top-3 z-40 mt-3 mb-4 rounded-full bg-card/85 pr-2 pl-5 text-card-foreground shadow-card ring-1 ring-black/5 backdrop-blur-md supports-[backdrop-filter]:bg-card/75 dark:ring-white/10 [&_header]:min-h-14 [&_header]:py-2 [&_header_button]:rounded-full [&_header_button]:bg-muted [&_header_button:hover]:bg-accent"
        >
          <SiteHeader compact />
        </div>
        <main className="pb-section">{children}</main>
      </div>
    </div>
  );
}
