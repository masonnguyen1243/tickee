'use client';

import { Minus, Plus } from 'lucide-react';

import { cn } from '@/lib/utils';

type QuantityStepperProps = {
  /** Tên Hạng vé: aria-label "Giảm/Tăng số vé {Hạng vé}". */
  label: string;
  value: number;
  /** Trần của "+" (đã tính số còn lại và giới hạn Vé/Đơn còn lại). */
  max: number;
  onChange: (next: number) => void;
  /** Id của dòng giải thích trần "+" (vd. "Tối đa 4 vé mỗi Đơn"), gắn vào nút "+" bằng `aria-describedby`. */
  incrementDescribedBy?: string;
};

/**
 * Nút trong stepper: tròn `stepper-button` 34px, nền `surface`. "+" còn tăng được là `button-ink` qua `--btn-on-light-*`:
 * sáng nền mực glyph chanh, tối nền `text-dark` glyph `page-dark` (không để glyph chanh trên nền sáng). Chạm trần/đáy:
 * mất nền đậm, glyph muted, và `aria-disabled` (không `disabled`): nút vẫn giữ focus khi vừa bấm tới giới hạn, bàn phím
 * không bị đẩy ra khỏi stepper. Không transition màu: đổi giao diện là đổi màu ngay.
 */
const stepButton = (enabled: boolean, increment: boolean) =>
  cn(
    'inline-flex size-stepper-button shrink-0 cursor-pointer items-center justify-center rounded-full bg-card text-foreground',
    increment && enabled && 'bg-btn-on-light text-btn-on-light-foreground active:brightness-92',
    // Chế độ tương phản cao bỏ màu tác giả: nút tắt lấy màu hệ thống `GrayText` để vẫn khác nút bật.
    !enabled && 'cursor-default text-muted-foreground forced-colors:text-[color:GrayText]',
  );

/**
 * `quantity-stepper` (DESIGN.md › Người mua): track pill `sunken` đệm 4px; "−" · số (`body` 600, tabular) · "+". Số mới
 * được đọc cho trình đọc màn hình (`aria-live`).
 */
export function QuantityStepper({ label, value, max, onChange, incrementDescribedBy }: QuantityStepperProps) {
  const canDecrease = value > 0;
  const canIncrease = value < max;
  return (
    <div
      role="group"
      aria-label={`Số vé ${label}`}
      data-slot="quantity-stepper"
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted p-1"
    >
      <button
        type="button"
        aria-label={`Giảm số vé ${label}`}
        aria-disabled={!canDecrease || undefined}
        className={stepButton(canDecrease, false)}
        onClick={() => canDecrease && onChange(value - 1)}
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <span
        data-slot="quantity-stepper-value"
        aria-live="polite"
        aria-atomic="true"
        className="min-w-6 text-center text-body font-semibold tabular-nums"
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={`Tăng số vé ${label}`}
        aria-describedby={incrementDescribedBy}
        aria-disabled={!canIncrease || undefined}
        className={stepButton(canIncrease, true)}
        onClick={() => canIncrease && onChange(value + 1)}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
