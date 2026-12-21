import type { ReactNode } from 'react';

import { LandingHeaderBar } from './landing-header-bar';

/**
 * Landing BTC (`/`): khung rộng hơn cột 480px của các trang công khai khác (đăng nhập, đồng ý, bảo mật), tối đa
 * `content-max-landing` 1280, lề `gutter-mobile` rồi 32px từ `md`. Header dính đỉnh là `LandingHeaderBar`
 * (`landing-header`, Story 12.7; tách component ở Story 12.15-b).
 */
export default function LandingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="scrollbar-balance">
      <div className="mx-auto w-full max-w-content-max-landing px-gutter-mobile md:px-8">
        <LandingHeaderBar />
        <main className="pb-section">{children}</main>
      </div>
    </div>
  );
}
