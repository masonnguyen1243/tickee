'use client';

import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** Thời gian mỗi tab trước khi tự chuyển (khớp thanh tiến độ `landing-tab-progress` trong globals.css). */
export const DEMO_AUTOPLAY_MS = 6000;

type DemoTab = { label: string; title: string; body: string; points: string[]; frame: ReactNode };

/** Khung minh họa là `ink-block` (bo `2xl`; tối thêm viền `ink-border` như `StageBlock`). */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      data-slot="product-demo-frame"
      data-surface="ink"
      className="landing-frame-in relative min-h-80 overflow-hidden rounded-2xl bg-stage p-5 text-stage-foreground dark:border dark:border-stage-line"
    >
      <div className="mb-4 flex gap-1.5">
        {[0, 1, 2].map((n) => (
          <span key={n} className="size-2.5 rounded-full bg-stage-line" />
        ))}
      </div>
      {children}
    </div>
  );
}

/*
 * Thẻ sáng trong khung mực (`data-surface="ink"`): nền `card` (surface) hairline, phẳng. Dùng token không bị phạm vi ghi
 * đè, cùng giá trị ở cả hai chế độ: `card-foreground` (= `foreground`), `neutral-text` (= `muted-foreground`), hairline
 * `chart-grid` (= `border`).
 */
const FIELD =
  'mt-1.5 flex h-9 items-center rounded-sm border border-chart-grid bg-card px-3 text-body-sm text-card-foreground';
const MINI_CARD = 'rounded-md bg-card p-3 text-card-foreground shadow-[0_0_0_1px_var(--chart-grid)]';

function TierRow({ name, price }: { name: string; price: string }) {
  return (
    <div className="mt-2 flex items-center justify-between rounded-md bg-card px-3 py-2 text-body-sm shadow-[0_0_0_1px_var(--chart-grid)]">
      <span>{name}</span>
      <span className="font-semibold tabular-nums">{price}</span>
    </div>
  );
}

const BARS = [30, 55, 40, 75, 60, 90, 70];

const TABS: DemoTab[] = [
  {
    label: 'Tạo Sự kiện',
    title: 'Mở bán chỉ trong vài phút',
    body: 'Tạo Sự kiện, thêm Hạng vé và câu hỏi cho người mua, xem trước rồi mở bán.',
    points: ['4 bước, lưu nháp bất cứ lúc nào', 'Hạng vé có phí hoặc miễn phí', 'Câu hỏi riêng cho người mua'],
    frame: (
      <Frame>
        <div className="mb-3 flex gap-1.5">
          {[true, true, false, false].map((on, n) => (
            <span key={n} className={cn('h-1 flex-1 rounded-full', on ? 'bg-primary' : 'bg-stage-line')} />
          ))}
        </div>
        <div className={cn(MINI_CARD, 'mb-2.5')}>
          <span className="text-body-sm text-neutral-text">Tên Sự kiện</span>
          <div className={cn(FIELD, 'landing-caret')}>Giải cờ vua tháng 12</div>
        </div>
        <div className={MINI_CARD}>
          <span className="text-body-sm text-neutral-text">Hạng vé</span>
          <div className={FIELD}>Vé thường · 50.000đ · 60 vé</div>
          <div className={FIELD}>Vé VIP · 120.000đ · 20 vé</div>
        </div>
      </Frame>
    ),
  },
  {
    label: 'Trang bán vé',
    title: 'Tiền về thẳng tài khoản của bạn',
    body: 'Chia sẻ một đường link, người mua quét VietQR để thanh toán. Tiền vào thẳng tài khoản của bạn.',
    points: ['Trang bán vé gọn trên điện thoại', 'Thanh toán bằng VietQR', 'Vé có ngay trong "Vé của tôi" và email'],
    frame: (
      <Frame>
        <div className={cn(MINI_CARD, 'mb-2.5 overflow-hidden p-0')}>
          <div className="duotone-image h-24 rounded-none" />
          <div className="p-3">
            <span className="text-label font-semibold">Giải cờ vua tháng 12</span>
            <TierRow name="Vé thường" price="50.000đ" />
            <TierRow name="Vé VIP" price="120.000đ" />
          </div>
        </div>
        <div className="flex justify-between rounded-md bg-stage-line px-3 py-2.5 text-body-sm font-semibold">
          <span className="tabular-nums">2 Vé · 100.000đ</span>
          <span className="text-primary">Thanh toán VietQR →</span>
        </div>
      </Frame>
    ),
  },
  {
    label: 'Doanh thu',
    title: 'Không phải đối soát tay',
    body: 'Đơn tự khớp với giao dịch ngân hàng. Theo dõi doanh thu theo ngày, xuất CSV hoặc Google Sheets khi cần.',
    points: ['Doanh thu cập nhật ngay khi có tiền', 'Giao dịch lệch tiền vào hàng Cần xử lý', 'Xuất danh sách Người mua'],
    frame: (
      <Frame>
        <span className="text-body-sm text-stage-muted">Doanh thu 7 ngày</span>
        <div className="text-h2 tabular-nums">4.850.000đ</div>
        <div className="mt-4 flex h-36 items-end gap-2">
          {BARS.map((height, n) => (
            <span
              key={n}
              className="landing-bar-grow flex-1 rounded-t-xs bg-primary"
              style={{ height: `${height}%`, animationDelay: `${n * 50}ms` }}
            />
          ))}
        </div>
      </Frame>
    ),
  },
  {
    label: 'Soát vé',
    title: 'Soát vé nhanh tại cửa',
    body: 'Bạn và cộng tác viên quét vé bằng điện thoại, không cần thiết bị riêng.',
    points: ['Mở camera là quét được', 'Báo ngay vé không hợp lệ hoặc đã dùng', 'Tiến độ check-in theo Hạng vé'],
    frame: (
      <Frame>
        <div className="relative grid h-60 place-items-center">
          <div className="landing-sweep relative grid size-44 place-items-center rounded-xl border-[3px] border-stage-line">
            <span className="landing-qr size-24 rounded-sm opacity-85" />
          </div>
          <span className="landing-pop absolute bottom-0 rounded-full bg-scan-success px-4 py-2 text-label font-semibold text-scan-foreground">
            ✓ Hợp lệ · Vé VIP
          </span>
        </div>
      </Frame>
    ),
  },
];

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Demo sản phẩm theo tab (landing, 14/12/2026; mock `mockups/key-landing.html`): 4 tab Tạo Sự kiện · Trang bán vé ·
 * Doanh thu · Soát vé, mỗi tab một khung minh họa (trang trí, `aria-hidden`). Tự chuyển tab mỗi `DEMO_AUTOPLAY_MS`
 * kèm thanh tiến độ; dừng khi rê chuột hoặc focus vào khối (WCAG 2.2.2), và tắt hẳn khi người dùng chọn tab hoặc máy
 * bật giảm chuyển động. Tab theo mẫu ARIA: mũi tên trái/phải, Home/End.
 * Hình (Story 12.7, DESIGN.md › `segmented-control`): track `sunken` cao 36 pill trên nền sáng, mỗi mục rộng tối thiểu 44px;
 * mục chọn nền mực chữ sáng (tối: nền chanh chữ mực), vạch tiến độ chanh (tối: mực) để không thành chanh trên chanh.
 * Dưới `sm` track là lưới 2×2 bo `2xl`, mỗi mục vẫn là pill. Track không `overflow-hidden` để vòng focus không bị cắt.
 */
export function ProductDemo() {
  const [active, setActive] = useState(0);
  const [autoplay, setAutoplay] = useState(true);
  const [hovered, setHovered] = useState(false);
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (prefersReducedMotion()) setAutoplay(false);
  }, []);

  const running = autoplay && !hovered;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setActive((index) => (index + 1) % TABS.length), DEMO_AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [running, active]);

  const choose = (index: number, focus = false) => {
    setAutoplay(false);
    setActive(index);
    if (focus) tabRefs.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = TABS.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? (active + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (active + last) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    choose(next, true);
  };

  const tab = TABS[active]!;
  return (
    <div
      data-slot="product-demo"
      data-autoplay={running ? 'on' : 'off'}
      className="flex flex-col gap-4"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovered(false);
      }}
    >
      <div
        role="tablist"
        aria-label="Các bước dùng Tickee"
        className="grid grid-cols-2 gap-0.75 rounded-2xl bg-muted p-0.75 sm:inline-flex sm:self-start sm:rounded-full"
      >
        {TABS.map((item, index) => {
          const selected = index === active;
          return (
            <button
              key={item.label}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${index}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => choose(index)}
              onKeyDown={onKeyDown}
              className={cn(
                'relative flex min-h-7.5 min-w-11 items-center justify-center gap-1.5 overflow-hidden rounded-full px-3 text-caption-strong transition-colors duration-150',
                selected
                  ? 'bg-stage text-stage-foreground dark:bg-primary dark:text-primary-foreground forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span className="tabular-nums">{String(index + 1).padStart(2, '0')}</span>
              {item.label}
              {/* Vạch tiến độ nằm trong rãnh thụt vào (ngang `px-3`, cách đáy 4px), để bo pill không cắt hai đầu vạch.
                  `forced-colors`: vạch nằm trên nền `Highlight` của tab đang chọn, nên đặt `HighlightText` (cặp màu hệ
                  thống duy nhất chắc chắn tương phản; Story 12.14-b). */}
              {selected && running ? (
                <span aria-hidden="true" className="absolute inset-x-3 bottom-1 h-0.75 overflow-hidden rounded-full">
                  <span
                    key={active}
                    className="landing-tab-progress block h-full bg-primary dark:bg-primary-foreground forced-colors:bg-[HighlightText]"
                  />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${active}`}
        className="grid items-center gap-6 rounded-xl bg-card p-5 text-card-foreground shadow-card md:grid-cols-[1fr_1.25fr] md:p-8"
      >
        <div className="flex flex-col gap-3">
          <h3 className="text-h2">{tab.title}</h3>
          <p className="text-body text-muted-foreground">{tab.body}</p>
          <ul className="flex flex-col gap-2 pt-1">
            {tab.points.map((point) => (
              <li key={point} className="flex items-start gap-2 text-body">
                <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-text" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <div key={active}>{tab.frame}</div>
      </div>
    </div>
  );
}
