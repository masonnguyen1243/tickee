'use client';

import { formatVnd, type DashboardDay } from '@tickee/contracts';
import { useRef, useState, type PointerEvent } from 'react';

import { compactVnd, dayLabel, dayTickIndexes, niceCeiling } from '@/lib/reporting/dashboard';
import { cn } from '@/lib/utils';

/** Chiều cao vùng vẽ (px), DESIGN.md › revenue-chart. */
const PLOT_HEIGHT = 230;
/** Khoảng cách tooltip với con trỏ (px). */
const TOOLTIP_GAP = 14;
/**
 * Bề rộng tooltip ước chừng (px): con trỏ cách mép phải ít hơn chừng này thì tooltip lật sang trái. Dòng rộng nhất là số
 * tiền `h3` 20px `tabular-nums`: "1.000.000.000đ" rộng 144.9px (đo bằng `Range`, Chromium và WebKit như nhau), cộng đệm
 * `px-[14px]` 2 × 14 = 172.9, làm tròn lên 173 (lớn hơn `min-w-[144px]`). Kích thước tooltip viết bằng px như chữ của nó
 * (Story 12.14-c): theo rem thì ở cỡ chữ gốc 200% tooltip rộng hơn vùng vẽ, kẹp không giữ được trong vùng vẽ.
 */
const TOOLTIP_ROOM = 173;
/**
 * Nửa chiều cao tooltip (px): giữ tooltip nằm trong vùng vẽ theo chiều dọc. Tooltip đệm `py-[10px]` trên dưới, ba dòng
 * `caption` 18 + `h3` 28 + `caption` 18, cách nhau `gap-[2px]`: (20 + 64 + 4) / 2 = 44.
 */
const TOOLTIP_HALF_HEIGHT = 44;

/** Ngày đang trỏ và vị trí con trỏ trong vùng vẽ. Giữ lại sau khi rời để tooltip mờ dần tại chỗ cũ. */
type Pointer = { index: number; x: number; y: number; width: number; visible: boolean };

/**
 * Biểu đồ cột doanh thu theo ngày (một chuỗi, một trục; DESIGN.md › revenue-chart): cột chanh `chart-bar` bo hai góc
 * trên, mép trên 2px mực ở chế độ sáng (tối không mép), đường đáy 1.5px `chart-axis`, lưới liền `chart-grid`, trục tiền
 * rút gọn ("1,5 tr"). Rê chuột (hoặc chạm, kéo) trên vùng vẽ → cột của ngày dưới con trỏ có viền mực 2px bao quanh kèm
 * dải `chart-band` phía sau, nhãn ngày của cột (nếu có trên trục) đậm, và một tooltip `chart-tooltip` nổi cạnh con trỏ, đi
 * theo con trỏ, hiện ngày, tiền (chanh), số Đơn, số Vé; gần mép phải thì tooltip lật sang trái, và luôn bị kẹp trong
 * bề ngang vùng vẽ (Story 12.14-c: ở màn 320, cột đầu, cột giữa, cột cuối không đẩy tooltip ra ngoài vùng vẽ; vùng vẽ
 * hẹp thì tooltip có thể đè lên cột đang trỏ). Ngày được chọn theo vị trí ngang nên lướt qua khe giữa các cột không bị
 * chớp. Dải nền và vị trí tooltip chuyển mượt (~150ms; tắt khi người dùng chọn giảm chuyển động). Hình và tooltip ẩn
 * với trình đọc màn hình: bàn phím và trình đọc màn hình dùng bảng dữ liệu ẩn (đủ mọi ngày) thay cho hình.
 */
export function RevenueChart({ days }: { days: readonly DashboardDay[] }) {
  const [pointer, setPointer] = useState<Pointer | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const top = niceCeiling(Math.max(...days.map((day) => day.revenue), 0));
  const ticks = dayTickIndexes(days.length);
  const active = pointer?.visible ? pointer.index : null;
  const shown = pointer ? days[pointer.index] : undefined;
  const dense = days.length > 31;

  const track = (event: PointerEvent<HTMLDivElement>) => {
    const rect = plotRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || days.length === 0) return;
    const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
    const y = Math.min(Math.max(event.clientY - rect.top, 0), rect.height);
    const index = Math.min(days.length - 1, Math.floor((x / rect.width) * days.length));
    setPointer({ index, x, y, width: rect.width, visible: true });
  };
  // Chuột rời thì ẩn; chạm thì giữ tooltip tới lần chạm sau (sau khi nhấc tay, trình duyệt cũng phát `pointerleave`).
  const leave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') setPointer((current) => (current ? { ...current, visible: false } : current));
  };

  // Lật sang trái khi bên phải không đủ chỗ và bên trái rộng hơn (màn hẹp: chọn bên còn nhiều chỗ hơn).
  const flip = pointer
    ? pointer.width - pointer.x < TOOLTIP_GAP + TOOLTIP_ROOM && pointer.x > pointer.width - pointer.x
    : false;
  const tipY = pointer
    ? Math.min(Math.max(pointer.y, TOOLTIP_HALF_HEIGHT), Math.max(PLOT_HEIGHT - TOOLTIP_HALF_HEIGHT, TOOLTIP_HALF_HEIGHT))
    : 0;
  // Mép trái tooltip cạnh con trỏ (lật: mép phải), rồi kẹp trong [0, bề ngang vùng vẽ − bề ngang tooltip]: `100%` trong
  // `translate` là bề ngang của chính tooltip. Vùng vẽ hẹp hơn tooltip thì `clamp` lấy cận dưới 0 (mép trái vùng vẽ).
  const tipX = pointer
    ? flip
      ? `calc(${pointer.x}px - ${TOOLTIP_GAP}px - 100%)`
      : `calc(${pointer.x}px + ${TOOLTIP_GAP}px)`
    : '0px';

  return (
    <figure data-slot="revenue-chart" className="flex min-w-0 flex-col gap-2">
      <p aria-hidden="true" data-slot="revenue-chart-hint" className="text-caption text-muted-foreground">
        Rê chuột hoặc chạm vào cột để xem từng ngày.
      </p>
      <div aria-hidden="true" className="flex min-w-0 gap-2">
        <div
          className="flex w-10 shrink-0 flex-col justify-between text-right text-caption text-muted-foreground tabular-nums"
          style={{ height: PLOT_HEIGHT }}
        >
          <span className="-translate-y-1/2">{top > 0 ? compactVnd(top) : ''}</span>
          <span>{top > 0 ? compactVnd(top / 2) : ''}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div
            ref={plotRef}
            data-slot="revenue-chart-plot"
            className="relative flex min-w-0 cursor-default items-end border-b-[1.5px] border-chart-axis"
            style={{ height: PLOT_HEIGHT, gap: dense ? 1 : 2 }}
            onPointerMove={track}
            onPointerDown={track}
            onPointerLeave={leave}
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 border-t border-chart-grid" />
            <span className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-chart-grid" />
            {days.map((day, index) => {
              const ratio = top > 0 ? day.revenue / top : 0;
              const on = active === index;
              return (
                <div
                  key={day.date}
                  data-slot="revenue-chart-bar"
                  data-date={day.date}
                  data-active={on || undefined}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center"
                >
                  {/* Dải `chart-band` sau cột đang trỏ. */}
                  <span
                    className={cn(
                      'pointer-events-none absolute inset-0 rounded-xs bg-chart-band transition-opacity duration-150 motion-reduce:transition-none',
                      on ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <span
                    className={cn(
                      'relative w-full max-w-5 rounded-t-xs bg-chart-bar',
                      // Sáng: mép trên 2px mực (cột chanh trên trắng chỉ 1.31:1); tối không mép. Đang trỏ: viền mực 2px.
                      on
                        ? 'shadow-[inset_0_0_0_2px_var(--chart-bar-edge)]'
                        : 'shadow-[inset_0_2px_0_var(--chart-bar-edge)] dark:shadow-none',
                    )}
                    // Ngày có tiền luôn thấy được (tối thiểu 2px); ngày 0đ không có cột.
                    style={{ height: day.revenue > 0 ? `max(2px, ${ratio * 100}%)` : 0 }}
                  />
                </div>
              );
            })}
            {shown && pointer ? (
              <div
                data-slot="revenue-chart-tooltip"
                data-state={pointer.visible ? 'open' : 'closed'}
                className={cn(
                  'pointer-events-none absolute top-0 left-0 z-10 flex min-w-[144px] flex-col gap-[2px] rounded-md bg-chart-tooltip px-[14px] py-[10px] whitespace-nowrap text-stage-foreground',
                  'transition-[transform,opacity] duration-150 ease-out will-change-transform motion-reduce:transition-none',
                  pointer.visible ? 'opacity-100' : 'opacity-0',
                )}
                style={{
                  transform: `translate3d(clamp(0px, ${tipX}, calc(${pointer.width}px - 100%)), ${tipY}px, 0) translate(0, -50%)`,
                }}
              >
                <span className="text-caption text-stage-muted tabular-nums">{dayLabel(shown.date)}</span>
                <span className="text-h3 text-ink-accent tabular-nums">{formatVnd(shown.revenue)}</span>
                <span className="text-caption text-stage-muted tabular-nums">
                  {shown.paidOrders} Đơn · {shown.ticketsSold} Vé
                </span>
              </div>
            ) : null}
          </div>
          <div className="relative h-4.5 text-caption text-muted-foreground tabular-nums">
            {ticks.map((index, position) => {
              const day = days[index];
              if (!day) return null;
              const first = position === 0;
              const last = position === ticks.length - 1;
              return (
                <span
                  key={day.date}
                  className={cn(
                    'absolute top-0',
                    first ? 'left-0' : last ? 'right-0' : '-translate-x-1/2',
                    active === index && 'font-bold text-foreground',
                  )}
                  style={first || last ? undefined : { left: `${((index + 0.5) / days.length) * 100}%` }}
                >
                  {dayLabel(day.date)}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      {/* `sr-only` đặt trên khối bọc: `<table>` không co về 1px theo `width` nên tự nó sẽ làm trang cuộn ngang. */}
      <div className="sr-only">
        <table>
          <caption>Doanh thu theo ngày</caption>
          <thead>
            <tr>
              <th scope="col">Ngày</th>
              <th scope="col">Doanh thu</th>
              <th scope="col">Đơn đã thanh toán</th>
              <th scope="col">Vé đã bán</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <th scope="row">{dayLabel(day.date)}</th>
                <td>{formatVnd(day.revenue)}</td>
                <td>{day.paidOrders}</td>
                <td>{day.ticketsSold}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
