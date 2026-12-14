import { LOGO_MARK_PATH, LOGO_MARK_VIEWBOX } from '@/lib/logo-mark';
import { cn } from '@/lib/utils';

type WordmarkProps = {
  /**
   * `default` — trên nền trang/thẻ: biểu tượng `brand-text` (coral-700 ở light, coral ở dark).
   * `stage` — trên stage/bar: chữ `stage-foreground`, biểu tượng coral `brand`.
   */
  tone?: 'default' | 'stage';
  className?: string;
};

/** Biểu tượng vé có cuống xé (DESIGN.md › Brand & Style), màu theo `currentColor`. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" data-slot="logo-mark" viewBox={LOGO_MARK_VIEWBOX} className={cn('size-7 shrink-0', className)}>
      <path fill="currentColor" fillRule="evenodd" d={LOGO_MARK_PATH} />
    </svg>
  );
}

/** Logo Tickee (14/12/2026): biểu tượng vé có cuống xé + "tickee" chữ thường 700. Coral chỉ trên nền tối. */
export function Wordmark({ tone = 'default', className }: WordmarkProps) {
  return (
    <span
      data-slot="wordmark"
      className={cn(
        'inline-flex items-center gap-1.5 text-title font-bold lowercase',
        tone === 'stage' ? 'text-stage-foreground' : 'text-foreground',
        className,
      )}
    >
      <LogoMark className={tone === 'stage' ? 'text-primary' : 'text-brand-text'} />
      tickee
    </span>
  );
}
