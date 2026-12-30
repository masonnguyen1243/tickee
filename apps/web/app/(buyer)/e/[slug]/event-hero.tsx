'use client';

import { formatEventDateTime, formatEventTimeRange } from '@tickee/contracts';
import { Building2, CalendarDays, MapPin, Share2, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { SplitTitle } from '@/components/tickee/split-title';
import { StageBlock } from '@/components/tickee/stage-block';
import { Button } from '@/components/ui/button';
import { shareLink } from '@/lib/share';

type EventHeroProps = {
  name: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  /** Ảnh Sự kiện (Story 4.8-b), hiện màu gốc; `null` → fallback của `duotone-image` (gradient + halftone). */
  imageUrl: string | null;
  /** Tên BTC ở hàng BTC cuối hero: "Tổ chức bởi {organizationName}" (`event-organizer`). */
  organizationName: string;
};

const mapsUrl = (venue: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue)}`;

/** Chia sẻ link trang (không query, không `#`): Web Share API, không có thì sao chép kèm toast (`shareLink`). */
const shareEvent = (name: string): Promise<void> =>
  shareLink({ title: name, url: `${window.location.origin}${window.location.pathname}` });

/**
 * Cỡ khung ảnh: cao 210px dưới `lg`; từ `lg` là nửa trái hero, cao tối thiểu 440px và giãn theo cột chữ. Bo `rounded.lg`
 * (khối 28 → ảnh trong khối 20).
 */
const FRAME_SIZE = 'h-52.5 lg:h-auto lg:min-h-110';
/** Không có ảnh: lớp `duotone-image` (globals.css) tự vẽ gradient `duotone-mid` → mực + halftone. */
const FALLBACK_FRAME = `duotone-image ${FRAME_SIZE}`;
/** Có ảnh (29/12/2026): ảnh màu gốc, không duotone (không xám hóa, không phủ chanh, không halftone). */
const IMAGE_FRAME = `relative overflow-hidden rounded-lg ${FRAME_SIZE}`;

/**
 * Ảnh Sự kiện màu gốc, `<img>` phủ kín khung (`object-cover`). Không có ảnh hoặc tải lỗi: khung `duotone-image` không có
 * `<img>`, lớp tự vẽ gradient + halftone, cùng cỡ. Ảnh dựng sẵn ở server có thể lỗi trước
 * khi React gắn `onError`, nên lúc mount kiểm thêm ảnh đã tải xong mà không có kích thước.
 */
function HeroImage({ imageUrl }: { imageUrl: string | null }) {
  const ref = useRef<HTMLImageElement>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const shown = imageUrl && imageUrl !== brokenUrl ? imageUrl : null;

  useEffect(() => {
    const img = ref.current;
    if (shown && img && img.complete && img.naturalWidth === 0) setBrokenUrl(shown);
  }, [shown]);

  if (shown) {
    return (
      <div className={IMAGE_FRAME}>
        <img
          ref={ref}
          src={shown}
          // Tên Sự kiện đã ở `h1` ngay cạnh.
          alt=""
          // Ảnh lớn đầu trang (LCP).
          fetchPriority="high"
          data-slot="event-hero-image"
          // Nền mực khi ảnh còn đang tải (hòa vào khối mực của hero).
          className="absolute inset-0 size-full bg-stage object-cover"
          onError={() => setBrokenUrl(shown)}
        />
      </div>
    );
  }
  return <div aria-hidden="true" data-slot="event-hero-fallback" className={FALLBACK_FRAME} />;
}

/** Icon meta trong tròn chanh 22px, chữ mực. */
function MetaIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-5.5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
    >
      <Icon className="size-3.5" />
    </span>
  );
}

/**
 * `event-hero` (DESIGN.md › Người mua): một `ink-block` (`StageBlock`, `data-surface="ink"`) đệm 10px, bo 28. Dưới `lg`
 * cách mép màn 10px (lề trang 16px, kéo ra 6px), ảnh (màu gốc) cao 210px ở trên; từ `lg` chia đôi: ảnh nửa trái, chữ nửa
 * phải. Chữ: eyebrow chanh là ngày giờ bắt đầu (`aria-hidden`), tên (`h1`, 44px, 64px từ `xl`), khoảng ngày-giờ, địa
 * điểm mở Google Maps; cuối là hàng BTC
 * ngăn bằng `ink-border`: avatar chanh, "Tổ chức bởi …", nút "Chia sẻ" (`button-outline`). Thứ tự Tab: link địa điểm
 * rồi "Chia sẻ".
 */
export function EventHero({ name, startsAt, endsAt, venue, imageUrl, organizationName }: EventHeroProps) {
  return (
    <StageBlock
      data-slot="event-hero"
      className="flex flex-col px-block-inset-mobile py-block-inset-mobile max-lg:-mx-1.5 lg:grid lg:grid-cols-2 lg:gap-2"
    >
      <HeroImage imageUrl={imageUrl} />
      <div className="flex min-w-0 flex-col px-2.5 pt-4.5 pb-3 lg:px-6 lg:pt-7 lg:pb-4">
        {/* Dòng giờ bên dưới đọc lại đúng ngày giờ này (EXPERIENCE Q15), nên eyebrow ẩn với trình đọc màn hình. */}
        <p aria-hidden="true" className="text-eyebrow uppercase tabular-nums text-brand-text">
          {formatEventDateTime(startsAt)}
        </p>
        {/* `display-sm` 44px tới hết 1279px (từ `lg` cột chữ chỉ còn nửa hero), `display` 64px từ `xl` (spec 12.4, Quyết
            định sau review 3). */}
        <h1 className="mt-2.5 text-display-sm lg:mt-3.5 xl:text-display">
          <SplitTitle text={name} />
        </h1>
        <ul className="mt-3.5 flex flex-col gap-2 text-body-sm lg:mt-5.5 lg:mb-5">
          <li className="flex items-start gap-2.5">
            <MetaIcon icon={CalendarDays} />
            <span data-slot="event-hero-time" className="min-w-0 tabular-nums">
              {formatEventTimeRange(startsAt, endsAt)}
            </span>
          </li>
          {venue ? (
            <li className="flex items-start gap-2.5">
              <MetaIcon icon={MapPin} />
              <a
                href={mapsUrl(venue)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 underline decoration-brand-text decoration-2 underline-offset-3"
              >
                {venue}
                <span className="sr-only"> (mở bản đồ trong thẻ mới)</span>
              </a>
            </li>
          ) : null}
        </ul>
        {/* Chật (cột chữ hẹp ở đầu `lg`) thì "Chia sẻ" xuống dòng dưới tên BTC thay vì bóp tên thành từng chữ một dòng. */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5 lg:mt-auto lg:pt-4">
          <p data-slot="event-organizer" className="flex min-w-0 flex-[1_1_8rem] items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
            >
              <Building2 className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-caption text-muted-foreground">Tổ chức bởi </span>
              <span className="block text-label">{organizationName}</span>
            </span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => {
              void shareEvent(name);
            }}
          >
            <Share2 aria-hidden="true" />
            Chia sẻ
          </Button>
        </div>
      </div>
    </StageBlock>
  );
}
