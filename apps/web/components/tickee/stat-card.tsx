import type * as React from 'react';

import { cn } from '@/lib/utils';

import { StageBlock } from './stage-block';

/**
 * Lớp của `stat-card` sáng (DESIGN.md › stat-card), dùng chung cho `StatCard` mặc định và các thẻ số liệu tự dựng khung
 * (`MetricCard` của Tổng quan BTC, `needs-action-card` của Tổng quan Sự kiện):
 * - `root`: nền `surface`, viền 1px `border`, bo `rounded.xl`, padding `card-padding`, cao tối thiểu 150; là container
 *   (`@container`) để số co theo bề rộng thẻ.
 * - `label`: `body-sm` muted.
 * - `value`: `figure` 36px co theo thẻ tới sàn 28px, một dòng, `tabular-nums lining-nums` (`figure-fit`, `globals.css`).
 * - `caption`: chân thẻ (`caption`, `progress-bar` hoặc `text-link`) dồn xuống đáy.
 */
export const statCardClasses = {
  root: '@container flex min-h-[150px] min-w-0 flex-col gap-1 rounded-xl border border-border bg-card px-card-padding py-card-padding',
  label: 'text-body-sm text-muted-foreground',
  value: 'figure-fit',
  caption: 'mt-auto text-caption text-muted-foreground',
} as const;

type StatCardProps = {
  /** Nhãn (vd. "Doanh thu"). */
  label: string;
  /** Giá trị đã định dạng (vd. "300.000đ"). */
  value: string;
  /** Phần tử giữa giá trị và dòng phụ, vd. thanh tiến độ check-in (`ProgressBar` tone `card`). */
  meter?: React.ReactNode;
  /** Dòng phụ dưới giá trị (vd. "Chỉ tính Đơn Đã thanh toán · 3 Đơn"). */
  caption?: React.ReactNode;
  /**
   * `default`: `stat-card` sáng. `revenue`: `stat-card-revenue`, khối mực (`StageBlock`, `data-surface="ink"`), chỉ cho ô
   * "Doanh thu", tối đa một ô mỗi màn.
   */
  variant?: 'default' | 'revenue';
  className?: string;
} & Omit<React.ComponentProps<'section'>, 'children'>;

/**
 * Thẻ số liệu của Tổng quan BTC, Tổng quan Sự kiện và tab Check-in (DESIGN.md › stat-card, stat-card-revenue).
 * - Mặc định: thẻ sáng `stat-card` (`statCardClasses`), số `figure` 36px.
 * - `revenue`: `ink-block` bo `rounded.xl` (thay `2xl` của khối), padding `card-padding`, cao tối thiểu 150; nhãn và
 *   dòng phụ `ink-muted`, số `figure-lg` 44px chanh `ink-accent`. Ở tối là surface tối có viền `ink-border`
 *   (`StageBlock`), số vẫn chanh. Ở sáng có viền 1px trong suốt để chữ thẳng hàng với thẻ sáng (viền 1px) bên cạnh.
 *
 * Số luôn một dòng, cỡ co theo bề rộng thẻ tới sàn 28px (`figure-fit`, `figure-lg-fit`). Thanh (`meter`) luôn nằm ngay
 * dưới số, dù có dòng phụ hay chưa: dòng phụ của thẻ check-in ("Cập nhật liên tục") chỉ hiện khi stream đã nối, nên thanh
 * không được đổi chỗ theo nó. Dòng phụ dồn xuống đáy. Giá trị đổi tại chỗ: không chuyển động, không đếm chạy.
 */
export function StatCard({ label, value, meter, caption, variant = 'default', className, ...props }: StatCardProps) {
  const revenue = variant === 'revenue';
  const content = (
    <>
      <p data-slot="stat-card-label" className={revenue ? 'text-body-sm text-stage-muted' : statCardClasses.label}>
        {label}
      </p>
      <p data-slot="stat-card-value" className={revenue ? 'figure-lg-fit text-ink-accent' : statCardClasses.value}>
        {value}
      </p>
      {meter ? (
        <div data-slot="stat-card-meter" className="py-1.5">
          {meter}
        </div>
      ) : null}
      {caption ? (
        <p data-slot="stat-card-caption" className={revenue ? 'mt-auto text-caption text-stage-muted' : statCardClasses.caption}>
          {caption}
        </p>
      ) : null}
    </>
  );

  if (revenue) {
    return (
      <StageBlock
        data-slot="stat-card"
        // `px-… py-…` (tách trục) có từ khi `cn()` chưa gộp `p-gutter-mobile` của khối với token spacing riêng; từ Story
        // 12.14-a `cn()` gộp được, cách viết giữ nguyên, cùng kết quả.
        // `border border-transparent`: viền 1px như thẻ sáng; ở tối `dark:border-stage-line` của khối vẫn thắng.
        className={cn(
          '@container flex min-h-[150px] min-w-0 flex-col gap-1 rounded-xl border border-transparent px-card-padding py-card-padding',
          className,
        )}
        {...props}
      >
        {content}
      </StageBlock>
    );
  }
  return (
    <section data-slot="stat-card" className={cn(statCardClasses.root, className)} {...props}>
      {content}
    </section>
  );
}
