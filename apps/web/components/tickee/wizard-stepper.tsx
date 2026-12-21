import { Check } from 'lucide-react';

import { cn } from '@/lib/utils';

type WizardStepperProps = {
  /** Tên các bước theo thứ tự. */
  steps: readonly string[];
  /** Bước hiện tại, tính từ 0. */
  current: number;
  /** Nhãn của cả danh sách bước (vd. "Các bước tạo Sự kiện"). */
  label: string;
  className?: string;
};

/**
 * `wizard-stepper` (DESIGN.md › Dashboard BTC, Story 12.11): từ `md` là hàng các bước, số `label` `tabular-nums` trong vòng
 * tròn 28px, tên bước `caption-strong` (bước hiện tại màu chữ, các bước khác `muted`), nối bằng vạch 1px `border` rộng 24
 * (40 từ `lg`). Bước hiện tại nền mực (`stage`) số chanh (`ink-accent`); tối nền chanh (`primary`) số mực (`on-brand`),
 * không để số chanh trên vòng chanh. Bước xong nền `success-subtle` tích 16px `success-text`; bước sau nền `muted` số
 * `muted-foreground`. Dưới `md` thu thành một dòng "Bước 1/4 · Thông tin" `label`. `forced-colors`: vòng bước hiện tại
 * nền `Highlight` số `HighlightText` (Story 12.14-b).
 */
export function WizardStepper({ steps, current, label, className }: WizardStepperProps) {
  return (
    <nav aria-label={label} data-slot="wizard-stepper" className={cn('min-w-0', className)}>
      <p className="text-label md:hidden" aria-current="step">
        Bước {current + 1}/{steps.length} · {steps[current]}
      </p>
      <ol className="hidden items-center gap-3 md:flex">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li
              key={step}
              aria-current={active ? 'step' : undefined}
              data-state={done ? 'done' : active ? 'current' : 'upcoming'}
              className="flex min-w-0 items-center gap-2"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-label tabular-nums',
                  active && 'bg-stage text-ink-accent dark:bg-primary dark:text-primary-foreground forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]',
                  done && 'bg-success-subtle text-success-text',
                  !active && !done && 'bg-muted text-muted-foreground',
                )}
              >
                {done ? <Check className="size-4" /> : index + 1}
              </span>
              <span className={cn('truncate text-caption-strong', !active && 'text-muted-foreground')}>
                {step}
                {done ? <span className="sr-only"> (đã xong)</span> : null}
              </span>
              {index < steps.length - 1 ? (
                <span aria-hidden="true" className="h-px w-6 shrink-0 bg-border lg:w-10" />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
