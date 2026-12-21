import Link from 'next/link';
import type { CSSProperties } from 'react';

import { StageBlock } from '@/components/tickee/stage-block';
import { Button } from '@/components/ui/button';

import { LandingCta } from './landing-cta';

/** Id của section "Cách hoạt động": đích của link "Xem cách hoạt động" trong hero. */
export const JOURNEY_ID = 'hanh-trinh';

const delay = (ms: number) => ({ '--delay': `${ms}ms` }) as CSSProperties;

/**
 * Minh họa hero (trang trí, `aria-hidden`): điện thoại hiện trang bán vé ("thẻ mini" của mock, xoay tĩnh 3°) và ba thẻ
 * nổi; chip chanh "Vừa nhận tiền" xoay tĩnh −4°, hai thẻ sáng còn lại không xoay. Xoay là thuộc tính `rotate` nên cộng
 * với `transform` / `translate` của animation Landing. Phẳng: không bóng, chỉ hairline. Các thẻ sáng nằm trong khối mực
 * (`data-surface="ink"` của `StageBlock`) nên dùng token không bị phạm vi ghi đè, cùng giá trị ở cả hai chế độ:
 * `card-foreground` (= `foreground`), `neutral-text` (= `muted-foreground`), hairline `chart-grid` (= `border`). Ảnh là
 * lớp fallback của `duotone-image` (không có `<img>`). Dưới `md` khung thấp hơn điện thoại nên điện thoại ló lên 64px
 * (cộng góc nghiêng): `mt-20` giữ nó dưới hàng nút, kể cả vòng focus 6px của nút.
 */
function HeroVisual() {
  return (
    <div
      aria-hidden="true"
      data-slot="landing-hero-visual"
      className="relative mx-auto mt-20 h-72 w-full max-w-5xl md:mt-12 md:h-96 lg:mx-0 lg:-mb-block-padding-desktop lg:mt-0 lg:h-auto"
    >
      <div className="landing-phone absolute bottom-0 left-1/2 h-[26rem] w-64 -translate-x-1/2 translate-y-16 rotate-3 rounded-[2.25rem] bg-stage p-3 ring-1 ring-stage-line md:w-72">
        <div className="h-full overflow-hidden rounded-[1.6rem] bg-background text-left text-card-foreground">
          <div className="duotone-image h-28 rounded-none" />
          <div className="flex flex-col gap-2 p-3.5">
            <span className="text-label font-semibold">Giải cờ vua tháng 12</span>
            <span className="text-body-sm text-neutral-text">T2 14/12 · Nhà văn hóa Q.3</span>
            {[
              ['Vé thường', '50.000đ'],
              ['Vé VIP', '120.000đ'],
            ].map(([name, price]) => (
              <span
                key={name}
                className="flex justify-between rounded-md bg-card px-3 py-2 text-body-sm shadow-[0_0_0_1px_var(--chart-grid)]"
              >
                {name}
                <span className="font-semibold tabular-nums">{price}</span>
              </span>
            ))}
            <span className="flex justify-between rounded-md bg-stage px-3 py-2 text-body-sm font-semibold text-stage-foreground">
              <span className="tabular-nums">2 Vé · 100.000đ</span>
              <span className="text-primary">Mua vé →</span>
            </span>
          </div>
        </div>
      </div>
      <div
        className="landing-float absolute top-4 right-0 -rotate-4 rounded-lg bg-primary px-3.5 py-3 text-left text-primary-foreground sm:right-[8%] md:top-10 md:right-[12%]"
        style={delay(1300)}
      >
        <span className="flex items-center gap-1.5 text-body-sm">
          <span className="size-2 rounded-full bg-primary-foreground" />
          Vừa nhận tiền
        </span>
        <span className="text-title tabular-nums">+100.000đ</span>
      </div>
      <div
        className="landing-float absolute top-36 left-[4%] hidden items-center gap-2.5 rounded-lg bg-card px-3.5 py-3 text-left text-card-foreground shadow-[0_0_0_1px_var(--chart-grid)] sm:flex md:left-[8%]"
        style={delay(1600)}
      >
        <span className="landing-qr size-9 rounded-sm" />
        <span className="flex flex-col">
          <span className="text-body-sm text-neutral-text">Vé #TK-4821</span>
          <span className="text-label font-semibold">Đã gửi cho người mua</span>
        </span>
      </div>
      <div
        className="landing-float absolute top-56 right-[6%] hidden rounded-lg bg-card px-3.5 py-3 text-left text-card-foreground shadow-[0_0_0_1px_var(--chart-grid)] md:block"
        style={delay(1900)}
      >
        <span className="block text-body-sm text-neutral-text">Đã bán</span>
        <span className="text-title tabular-nums">48/80 Vé</span>
      </div>
    </div>
  );
}

/**
 * `landing-hero` (DESIGN.md › Landing, Story 12.7): khối mực đầu trang, tràn lề dưới `md`, bo `2xl` từ `md`; từ `lg` hai
 * cột (chữ trái, minh họa phải). `h1#landing-title` hai dòng trồi lên (`landing-rise`), lời dẫn và hàng nút hiện dần
 * (`landing-fade`): CTA chính (`LandingCta`, chanh trên mực) và "Xem cách hoạt động" (`button-outline`, tới
 * `#hanh-trinh`). Dùng ở trang Landing và `/ui-kit` (Story 12.15-b).
 */
export function LandingHero() {
  return (
    <StageBlock
      aria-labelledby="landing-title"
      className="landing-glow relative isolate -mx-gutter-mobile min-h-150 overflow-hidden rounded-none px-gutter-mobile pt-12 pb-0 text-center md:mx-0 md:rounded-2xl md:px-10 md:pt-16 lg:grid lg:grid-cols-[1.25fr_1fr] lg:gap-10 lg:px-block-padding-desktop lg:py-block-padding-desktop lg:text-left"
    >
      <div className="lg:self-center">
        <p className="landing-fade text-eyebrow text-ink-accent">Dành cho Ban tổ chức sự kiện nhỏ</p>
        {/*
         * Mỗi dòng là một khung `overflow-hidden` (mặt nạ cho `landing-rise` trồi lên), đệm 0.25em trên dưới để dấu tiếng
         * Việt không bị cắt, bù bằng margin âm. `h1` là cột flex nên margin âm của hai khung không gộp lại: khoảng dòng
         * vẫn là line-height.
         */}
        <h1 id="landing-title" className="mx-auto mt-3 flex max-w-4xl flex-col text-display lg:mx-0">
          <span className="-my-[0.25em] block overflow-hidden py-[0.25em]">
            <span className="landing-rise text-display-light">Bán vé sự kiện,</span>
          </span>{' '}
          <span className="-my-[0.25em] block overflow-hidden py-[0.25em]">
            <span className="landing-rise" style={delay(120)}>
              <span className="text-ink-accent">tiền về thẳng tài khoản</span> của bạn
            </span>
          </span>
        </h1>
        <p className="landing-fade mx-auto mt-4 max-w-140 text-[18px]/[1.6] text-stage-muted lg:mx-0" style={delay(350)}>
          Tickee giúp CLB, giải đấu, workshop và phòng trà bán vé qua một đường link với VietQR. Đơn tự khớp giao dịch,
          soát vé bằng điện thoại.
        </p>
        <div
          className="landing-fade mt-7 flex flex-col justify-center gap-3 md:flex-row lg:justify-start"
          style={delay(500)}
        >
          <LandingCta />
          <Button asChild variant="outline" size="lg">
            <Link href={`#${JOURNEY_ID}`}>Xem cách hoạt động</Link>
          </Button>
        </div>
      </div>
      <HeroVisual />
    </StageBlock>
  );
}
