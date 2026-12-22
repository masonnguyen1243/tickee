import type { Metadata } from 'next';

import { LandingCtaBlock } from './landing-cta-block';
import { JOURNEY_ID, LandingHero } from './landing-hero';
import { LandingStats } from './landing-stats';
import { PastelTag, TAG_PASTELS } from './pastel-tag';
import { ProductDemo } from './product-demo';
import { Reveal } from './reveal';

const TITLE = 'Bán vé sự kiện cho Ban tổ chức · Tickee';
const DESCRIPTION =
  'Tạo Sự kiện trong vài phút, bán vé qua link và VietQR, tiền về thẳng tài khoản của Ban tổ chức, Đơn tự khớp giao dịch và soát vé bằng điện thoại.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: true, follow: true },
  openGraph: { title: TITLE, description: DESCRIPTION, type: 'website', locale: 'vi_VN' },
};

/** Loại sự kiện trên dải chạy ngang (marquee). */
const EVENT_KINDS = [
  '♟️ CLB cờ vua',
  '🏃 Giải chạy phong trào',
  '🎤 Phòng trà',
  '🛠️ Workshop',
  '⚽ Giải bóng đá',
  '🧘 Lớp yoga',
  '🎸 Đêm nhạc acoustic',
  '🎓 Hội thảo',
];

/**
 * Landing cho Ban tổ chức ("Mực & Chanh", Story 12.7; DESIGN.md › Components › Landing). Nhịp trang: sáng (header) →
 * mực (hero) → sáng (dải loại sự kiện, demo sản phẩm theo tab) → mực (số liệu) → chanh (lời mời cuối), các section cách
 * nhau `section-landing`. Render ở server; client chỉ có `LandingCta` (đích theo tài khoản), `ProductDemo` (tab tự
 * chuyển) và `Reveal` (hiện dần khi cuộn). Animation tắt hết khi máy bật giảm chuyển động. Các khối `landing-hero`,
 * `tag`, `landing-stat`, `landing-cta` là component riêng cạnh trang (Story 12.15-b), `/ui-kit` dùng lại.
 */
export default function LandingPage() {
  return (
    <div className="flex flex-col">
      <LandingHero />

      <div className="mt-section-landing flex items-center gap-4">
        <span aria-hidden="true" className="text-body-sm font-semibold whitespace-nowrap text-muted-foreground">
          Phù hợp với
        </span>
        <div
          data-slot="landing-marquee"
          className="landing-marquee min-w-0 flex-1 overflow-hidden motion-safe:mask-x-from-90% motion-safe:mask-x-to-100%"
        >
          <ul aria-label="Phù hợp với" className="landing-marquee-track flex w-max gap-3 py-2">
            {[...EVENT_KINDS, ...EVENT_KINDS].map((kind, index) => (
              <PastelTag
                key={`${kind}-${index}`}
                pastel={TAG_PASTELS[(index % EVENT_KINDS.length) % TAG_PASTELS.length]!}
                duplicate={index >= EVENT_KINDS.length}
              >
                {kind}
              </PastelTag>
            ))}
          </ul>
        </div>
      </div>

      <section
        id={JOURNEY_ID}
        aria-labelledby="journey-title"
        className="flex scroll-mt-4 flex-col gap-section pt-section-landing"
      >
        <Reveal className="flex flex-col gap-2">
          <p className="text-eyebrow text-brand-text">Cách hoạt động</p>
          <h2 id="journey-title" className="max-w-2xl text-h2 md:text-h1">
            Từ tạo Sự kiện tới soát vé, gọn trong một chỗ
          </h2>
        </Reveal>
        <Reveal delay={120}>
          <ProductDemo />
        </Reveal>
      </section>

      <section aria-labelledby="stats-title" className="flex flex-col gap-section pt-section-landing">
        <Reveal className="flex flex-col gap-2">
          <p className="text-eyebrow text-brand-text">Vì sao chọn Tickee</p>
          <h2 id="stats-title" className="text-h2 md:text-h1">
            Ít bước hơn, tiền về nhanh hơn
          </h2>
        </Reveal>
        <LandingStats />
      </section>

      <Reveal className="pt-section-landing">
        <LandingCtaBlock />
      </Reveal>
    </div>
  );
}
