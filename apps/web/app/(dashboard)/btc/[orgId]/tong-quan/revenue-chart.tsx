'use client';

import { formatVnd, type DashboardDay } from '@tickee/contracts';
import { useState } from 'react';

import { compactVnd, dayLabel, dayTickIndexes, dayTooltip, niceCeiling } from '@/lib/reporting/dashboard';
import { cn } from '@/lib/utils';

/** Chiều cao vùng vẽ (px). */
const PLOT_HEIGHT = 200;

/**
 * Biểu đồ cột doanh thu theo ngày (một chuỗi, một trục): cột mảnh bo đầu, lưới và trục mờ, trục tiền rút gọn ("1,5 tr").
 * Rê chuột hoặc chạm vào một cột → dòng phía trên biểu đồ hiện chi tiết của ngày đó (ngày, tiền, số Đơn, số Vé); không
 * chọn cột nào thì dòng đó là lời nhắc. Cột không nằm trong thứ tự Tab: bàn phím và trình đọc màn hình dùng bảng dữ
 * liệu ẩn (đủ mọi ngày) thay cho hình.
 */
export function RevenueChart({ days }: { days: readonly DashboardDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceCeiling(Math.max(...days.map((day) => day.revenue), 0));
  const ticks = dayTickIndexes(days.length);
  const shown = active !== null ? days[active] : undefined;
  const dense = days.length > 31;

  return (
    <figure data-slot="revenue-chart" className="flex min-w-0 flex-col gap-2">
      <p aria-hidden="true" data-slot="revenue-chart-readout" className="min-h-5 text-meta text-muted-foreground tabular-nums">
        {shown ? dayTooltip(shown) : 'Rê chuột hoặc chạm vào cột để xem từng ngày.'}
      </p>
      <div aria-hidden="true" className="flex min-w-0 gap-2">
        <div
          className="flex w-10 shrink-0 flex-col justify-between text-right text-meta text-muted-foreground tabular-nums"
          style={{ height: PLOT_HEIGHT }}
        >
          <span className="-translate-y-1/2">{top > 0 ? compactVnd(top) : ''}</span>
          <span>{top > 0 ? compactVnd(top / 2) : ''}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div
            className="relative flex min-w-0 items-end border-b border-border"
            style={{ height: PLOT_HEIGHT, gap: dense ? 1 : 2 }}
            onPointerLeave={() => setActive(null)}
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" />
            <span className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
            {days.map((day, index) => {
              const ratio = top > 0 ? day.revenue / top : 0;
              return (
                <button
                  key={day.date}
                  type="button"
                  tabIndex={-1}
                  data-slot="revenue-chart-bar"
                  data-date={day.date}
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(index)}
                  className="relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center"
                >
                  <span
                    className={cn(
                      'w-full max-w-7 rounded-t-[4px] transition-colors',
                      active === index ? 'bg-primary' : 'bg-foreground dark:bg-primary/80',
                      active !== null && active !== index && 'opacity-40',
                    )}
                    // Ngày có tiền luôn thấy được (tối thiểu 2px); ngày 0đ không có cột.
                    style={{ height: day.revenue > 0 ? `max(2px, ${ratio * 100}%)` : 0 }}
                  />
                </button>
              );
            })}
          </div>
          <div className="relative h-4 text-meta text-muted-foreground tabular-nums">
            {ticks.map((index, position) => {
              const day = days[index];
              if (!day) return null;
              const first = position === 0;
              const last = position === ticks.length - 1;
              return (
                <span
                  key={day.date}
                  className={cn('absolute top-0', first ? 'left-0' : last ? 'right-0' : '-translate-x-1/2')}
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
