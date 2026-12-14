import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';

import { StageBlock } from '@/components/tickee/stage-block';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { LandingCta } from './landing-cta';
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

const JOURNEY_ID = 'hanh-trinh';

const delay = (ms: number) => ({ '--delay': `${ms}ms` }) as CSSProperties;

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

/** Số liệu nổi bật: chỉ điều sản phẩm làm thật (PRD), không số khách hàng hay số vé. */
const STATS = [
  { value: '0', title: 'ngày giữ tiền', body: 'Tiền vào thẳng tài khoản của bạn, không qua ví trung gian.' },
  { value: '0', title: 'lần đối soát tay', body: 'Đơn tự khớp với giao dịch ngân hàng.' },
  { value: '1', title: 'đường link để bán', body: 'Gửi vào nhóm Zalo, Facebook là xong.' },
  { value: '4', title: 'bước để mở bán', body: 'Thông tin · Hạng vé · Form mua · Mở bán.' },
];

/** Minh họa hero (trang trí): điện thoại hiện trang bán vé và ba thẻ nổi. */
function HeroVisual() {
  return (
    <div aria-hidden="true" data-slot="landing-hero-visual" className="relative mx-auto mt-12 h-72 w-full max-w-5xl md:h-96">
      <div className="landing-phone absolute bottom-0 left-1/2 h-[26rem] w-64 -translate-x-1/2 translate-y-16 rounded-[2.25rem] bg-[#0B0809] p-3 shadow-[0_30px_80px_rgba(0,0,0,.5)] ring-1 ring-stage-line md:w-72">
        <div className="h-full overflow-hidden rounded-[1.6rem] bg-background text-left text-foreground">
          <div className="h-28 bg-linear-to-br from-[#d9c7b8] to-[#8b6f5c]" />
          <div className="flex flex-col gap-2 p-3.5">
            <span className="text-label font-semibold">Giải cờ vua tháng 12</span>
            <span className="text-meta text-muted-foreground">T2 14/12 · Nhà văn hóa Q.3</span>
            {[
              ['Vé thường', '50.000đ'],
              ['Vé VIP', '120.000đ'],
            ].map(([name, price]) => (
              <span
                key={name}
                className="flex justify-between rounded-md bg-card px-3 py-2 text-meta shadow-card"
              >
                {name}
                <span className="font-semibold tabular-nums">{price}</span>
              </span>
            ))}
            <span className="flex justify-between rounded-md bg-stage px-3 py-2 text-meta font-semibold text-stage-foreground">
              <span className="tabular-nums">2 Vé · 100.000đ</span>
              <span className="text-primary">Mua vé →</span>
            </span>
          </div>
        </div>
      </div>
      <div
        className="landing-float absolute top-4 right-0 rounded-lg bg-card px-3.5 py-3 text-left text-foreground shadow-card ring-1 ring-black/5 sm:right-[8%] md:top-10 md:right-[12%] dark:ring-white/10"
        style={delay(1300)}
      >
        <span className="flex items-center gap-1.5 text-meta text-muted-foreground">
          <span className="size-2 rounded-full bg-[#2E9E6A]" />
          Vừa nhận tiền
        </span>
        <span className="text-title tabular-nums">+100.000đ</span>
      </div>
      <div
        className="landing-float absolute top-36 left-[4%] hidden items-center gap-2.5 rounded-lg bg-card px-3.5 py-3 text-left text-foreground shadow-card ring-1 ring-black/5 sm:flex md:left-[8%] dark:ring-white/10"
        style={delay(1600)}
      >
        <span className="landing-qr size-9 rounded-sm" />
        <span className="flex flex-col">
          <span className="text-meta text-muted-foreground">Vé #TK-4821</span>
          <span className="text-label font-semibold">Đã gửi cho người mua</span>
        </span>
      </div>
      <div
        className="landing-float absolute top-56 right-[6%] hidden rounded-lg bg-card px-3.5 py-3 text-left text-foreground shadow-card ring-1 ring-black/5 md:block dark:ring-white/10"
        style={delay(1900)}
      >
        <span className="block text-meta text-muted-foreground">Đã bán</span>
        <span className="text-title tabular-nums">48/80 Vé</span>
      </div>
    </div>
  );
}

/**
 * Landing cho Ban tổ chức (14/12/2026, mock `mockups/key-landing.html`, tham khảo bố cục weeztix.com): hero căn giữa có
 * minh họa động, dải loại sự kiện chạy ngang, demo sản phẩm theo tab, số liệu nổi bật, CTA cuối. Render ở server; client
 * chỉ có `LandingCta` (đích theo tài khoản), `ProductDemo` (tab tự chuyển) và `Reveal` (hiện dần khi cuộn). Animation
 * tắt hết khi máy bật giảm chuyển động.
 */
export default function LandingPage() {
  return (
    <div className="flex flex-col">
      <StageBlock
        aria-labelledby="landing-title"
        className="landing-glow relative isolate -mx-gutter-mobile overflow-hidden rounded-none px-gutter-mobile pt-12 pb-0 text-center md:mx-0 md:rounded-xl md:px-10 md:pt-16"
      >
        <p className="landing-fade text-eyebrow text-stage-muted">Dành cho Ban tổ chức sự kiện nhỏ</p>
        <h1
          id="landing-title"
          className="mx-auto mt-3 max-w-4xl text-display font-extrabold md:text-[64px] md:leading-[1.05] lg:text-[72px]"
        >
          <span className="block overflow-hidden pb-1">
            <span className="landing-rise">Bán vé sự kiện,</span>
          </span>
          <span className="block overflow-hidden pb-1">
            <span className="landing-rise" style={delay(120)}>
              <span className="text-primary">tiền về thẳng tài khoản</span> của bạn
            </span>
          </span>
        </h1>
        <p
          className="landing-fade mx-auto mt-4 max-w-2xl text-body text-stage-muted md:text-title md:font-normal"
          style={delay(350)}
        >
          Tickee giúp CLB, giải đấu, workshop và phòng trà bán vé qua một đường link với VietQR. Đơn tự khớp giao dịch,
          soát vé bằng điện thoại.
        </p>
        <div className="landing-fade mt-7 flex flex-col justify-center gap-3 sm:flex-row" style={delay(500)}>
          <LandingCta />
          <Button
            asChild
            variant="ghost"
            className="border border-stage-foreground text-stage-foreground hover:bg-stage-foreground/10 hover:text-stage-foreground"
          >
            <Link href={`#${JOURNEY_ID}`}>Xem cách hoạt động</Link>
          </Button>
        </div>
        <HeroVisual />
      </StageBlock>

      <div
        data-slot="landing-marquee"
        className="landing-marquee mt-6 overflow-hidden mask-x-from-90% mask-x-to-100%"
      >
        <ul aria-label="Phù hợp với" className="landing-marquee-track flex w-max gap-3 py-2">
          {[...EVENT_KINDS, ...EVENT_KINDS].map((kind, index) => (
            <li
              key={`${kind}-${index}`}
              aria-hidden={index >= EVENT_KINDS.length ? true : undefined}
              className={cn(
                'rounded-full bg-card px-4.5 py-2.5 text-label font-semibold whitespace-nowrap text-card-foreground shadow-card',
                index >= EVENT_KINDS.length && 'landing-marquee-dup',
              )}
            >
              {kind}
            </li>
          ))}
        </ul>
      </div>

      <section id={JOURNEY_ID} aria-labelledby="journey-title" className="flex scroll-mt-4 flex-col gap-section pt-20 md:pt-24">
        <Reveal className="flex flex-col gap-2">
          <p className="text-eyebrow text-brand-text">Cách hoạt động</p>
          <h2 id="journey-title" className="max-w-2xl text-headline md:text-[40px] md:leading-tight">
            Từ tạo Sự kiện tới soát vé, gọn trong một chỗ
          </h2>
        </Reveal>
        <Reveal delay={120}>
          <ProductDemo />
        </Reveal>
      </section>

      <section aria-labelledby="stats-title" className="flex flex-col gap-section pt-20 md:pt-24">
        <Reveal className="flex flex-col gap-2">
          <p className="text-eyebrow text-brand-text">Vì sao chọn Tickee</p>
          <h2 id="stats-title" className="text-headline md:text-[40px] md:leading-tight">
            Ít bước hơn, tiền về nhanh hơn
          </h2>
        </Reveal>
        <ul role="list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map(({ value, title, body }, index) => (
            <li key={title}>
              <Reveal delay={index * 80} className="h-full">
                <div
                  data-slot="landing-stat"
                  className="flex h-full flex-col gap-1 rounded-xl bg-stage p-6 text-stage-foreground transition-transform duration-200 hover:-translate-y-1"
                >
                  <span className="text-[48px] leading-none font-extrabold text-primary tabular-nums">{value}</span>
                  <span className="pt-2 text-label font-semibold">{title}</span>
                  <span className="text-meta text-stage-muted">{body}</span>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </section>

      <Reveal className="pt-20 md:pt-24">
        <StageBlock
          aria-labelledby="final-cta-title"
          className="landing-glow relative isolate mx-auto flex w-full max-w-3xl flex-col items-start gap-5 overflow-hidden md:items-center md:rounded-xl md:p-12 md:text-center"
        >
          <h2 id="final-cta-title" className="text-headline">
            Sẵn sàng mở bán Sự kiện tiếp theo?
          </h2>
          <LandingCta className="w-full sm:w-auto" />
        </StageBlock>
      </Reveal>
    </div>
  );
}
