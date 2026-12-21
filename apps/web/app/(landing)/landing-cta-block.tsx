import { LandingCta } from './landing-cta';

/**
 * `landing-cta` (DESIGN.md › Landing, Story 12.7): khối chanh duy nhất của trang (`data-surface="brand"`: chữ mực, vòng
 * focus `focus-on-brand`), rộng hết khung; từ `md` tiêu đề trái, nút phải. Nút là `LandingCta` bản `primary-on-light`
 * (`button-ink`) cao 60. Không dùng `StageBlock` vì khối đó luôn đặt `data-surface="ink"`. Hiện dần khi cuộn tới do trang
 * bọc `Reveal` bên ngoài. Dùng ở trang Landing và `/ui-kit` (Story 12.15-b).
 */
export function LandingCtaBlock() {
  return (
    <section
      aria-labelledby="final-cta-title"
      data-surface="brand"
      className="relative isolate flex flex-col items-start gap-5 overflow-hidden rounded-2xl bg-primary px-6 py-8 text-primary-foreground md:flex-row md:items-center md:justify-between md:px-14 md:py-12"
    >
      <h2 id="final-cta-title" className="text-display">
        <span className="text-display-light">Sẵn sàng mở bán</span> Sự kiện tiếp theo?
      </h2>
      <LandingCta variant="primary-on-light" size={null} className="h-15 w-full px-8.5 sm:w-auto" />
    </section>
  );
}
