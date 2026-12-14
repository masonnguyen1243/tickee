'use client';

import { Check } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** Thời gian mỗi tab trước khi tự chuyển (khớp thanh tiến độ `landing-tab-progress` trong globals.css). */
export const DEMO_AUTOPLAY_MS = 6000;

type DemoTab = { label: string; title: string; body: string; points: string[]; frame: ReactNode };

function Frame({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      data-slot="product-demo-frame"
      className="landing-frame-in relative min-h-80 overflow-hidden rounded-lg bg-stage p-5 text-stage-foreground"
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

const FIELD = 'mt-1.5 flex h-9 items-center rounded-md border border-border bg-card px-3 text-meta text-foreground';
const MINI_CARD = 'rounded-md bg-background p-3 text-foreground';

function TierRow({ name, price }: { name: string; price: string }) {
  return (
    <div className="mt-2 flex items-center justify-between rounded-md bg-card px-3 py-2 text-meta shadow-card">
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
          <span className="text-meta text-muted-foreground">Tên Sự kiện</span>
          <div className={cn(FIELD, 'landing-caret')}>Giải cờ vua tháng 12</div>
        </div>
        <div className={MINI_CARD}>
          <span className="text-meta text-muted-foreground">Hạng vé</span>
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
          <div className="h-24 bg-linear-to-br from-[#d9c7b8] to-[#8b6f5c]" />
          <div className="p-3">
            <span className="text-label font-semibold">Giải cờ vua tháng 12</span>
            <TierRow name="Vé thường" price="50.000đ" />
            <TierRow name="Vé VIP" price="120.000đ" />
          </div>
        </div>
        <div className="flex justify-between rounded-md bg-stage-line px-3 py-2.5 text-meta font-semibold">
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
        <span className="text-meta text-stage-muted">Doanh thu 7 ngày</span>
        <div className="text-headline tabular-nums">4.850.000đ</div>
        <div className="mt-4 flex h-36 items-end gap-2">
          {BARS.map((height, n) => (
            <span
              key={n}
              className="landing-bar-grow flex-1 rounded-t-md bg-primary"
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
          <span className="landing-pop absolute bottom-0 rounded-full bg-[#2E9E6A] px-4 py-2 text-label font-semibold text-white">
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
      <div role="tablist" aria-label="Các bước dùng Tickee" className="flex flex-wrap gap-2">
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
                'relative flex items-center gap-2.5 overflow-hidden rounded-lg px-4 py-3 text-label font-semibold shadow-card transition-colors',
                selected ? 'bg-stage text-stage-foreground' : 'bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              <span className="text-meta tabular-nums opacity-70">{String(index + 1).padStart(2, '0')}</span>
              {item.label}
              {selected && running ? (
                <span key={active} aria-hidden="true" className="landing-tab-progress absolute bottom-0 left-0 h-0.75 bg-primary" />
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
          <h3 className="text-headline">{tab.title}</h3>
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
