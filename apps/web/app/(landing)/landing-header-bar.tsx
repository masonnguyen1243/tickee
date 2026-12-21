import { SiteHeader } from '@/components/tickee/site-header';

/**
 * `landing-header` (DESIGN.md › Landing, Story 12.7): phẳng trên nền trang, cao 84px, không bo, không bóng, không làm mờ
 * nền phía sau; vẫn dính đỉnh khi cuộn. Thanh tràn hết lề của khung Landing (`-mx-gutter-mobile`, `md:-mx-8`) để hero tràn
 * lề (dưới `md`) không lộ ra hai bên khi cuộn qua. Nội dung đúng `SiteHeader compact` (nút tài khoản và nút sáng/tối,
 * không CTA), nút giữ hình của `site-header`. `globals.css` chừa `scroll-padding-top` 84 + 6px để phần tử được focus không
 * nằm dưới thanh. Dùng ở layout Landing và `/ui-kit` (Story 12.15-b).
 */
export function LandingHeaderBar() {
  return (
    <div
      data-slot="landing-header-bar"
      className="sticky top-0 z-40 -mx-gutter-mobile bg-background px-gutter-mobile text-foreground md:-mx-8 md:px-8 [&_header]:min-h-21"
    >
      <SiteHeader compact />
    </div>
  );
}
