/**
 * Đang tải trang Sự kiện: skeleton nền `sunken` theo bố cục thật (`page.tsx`). Hero bo `2xl`, dưới `lg` cách mép màn
 * 10px như `event-hero`; thẻ "Giới thiệu" và hai thẻ Hạng vé bo `xl`. ≥ `lg` cùng lưới 2 cột với trang. Giảm chuyển
 * động thì skeleton đứng yên (rule `prefers-reduced-motion` cuối `globals.css`).
 */
export default function PublicEventLoading() {
  return (
    <div
      data-layout="wide"
      role="status"
      aria-busy="true"
      className="flex flex-col gap-section lg:grid lg:grid-cols-[minmax(0,1fr)_var(--spacing-buy-panel-width)] lg:gap-x-6"
    >
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="flex min-w-0 flex-col gap-section">
        <div data-slot="skeleton" className="h-128 animate-pulse rounded-2xl bg-muted max-lg:-mx-1.5 lg:h-115" />
        <div data-slot="skeleton" className="h-32 animate-pulse rounded-xl bg-muted" />
      </div>
      <div aria-hidden="true" className="flex min-w-0 flex-col gap-stack">
        <div data-slot="skeleton" className="h-24 animate-pulse rounded-xl bg-muted" />
        <div data-slot="skeleton" className="h-24 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}
