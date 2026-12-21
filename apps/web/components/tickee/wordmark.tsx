import { LOGO_MARK_PATH, LOGO_MARK_VIEWBOX } from '@/lib/logo-mark';
import { cn } from '@/lib/utils';

type WordmarkProps = {
  /**
   * `default` — trên nền trang/thẻ: icon chanh `ink-accent` (cả ở sáng, Mason chốt 21/12/2026); chữ mực `text` ở sáng,
   * `text-dark` (= `ink-foreground`) ở tối.
   * `stage` — trên khối mực (stage/bar): chữ `ink-foreground`, icon chanh `ink-accent`.
   */
  tone?: 'default' | 'stage';
  className?: string;
};

/** Biểu tượng vé có cuống xé (DESIGN.md › Brand & Style), 30px, màu theo `currentColor`. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" data-slot="logo-mark" viewBox={LOGO_MARK_VIEWBOX} className={cn('size-7.5 shrink-0', className)}>
      <path fill="currentColor" fillRule="evenodd" d={LOGO_MARK_PATH} />
    </svg>
  );
}

/**
 * Logo Tickee "Mực & Chanh" (DESIGN.md › Brand & Style, `components.wordmark`): biểu tượng vé có cuống xé + "tickee"
 * chữ thường `text-wordmark` (Bricolage 24/800). Icon luôn chanh `ink-accent` (trên nền sáng cũng vậy, Mason chốt
 * 21/12/2026, tương phản thấp chấp nhận vì là logo); chữ mực trên nền sáng, sáng trên khối mực hoặc ở chế độ tối. Chữ
 * không bao giờ chanh. `text-wordmark` nằm ở thẻ chữ riêng, tách khỏi màu chữ `text-*` của khung
 * (`cn` đã biết token này là cỡ chữ từ Story 12.2, nhưng cấu trúc giữ nguyên).
 */
export function Wordmark({ tone = 'default', className }: WordmarkProps) {
  return (
    <span
      data-slot="wordmark"
      className={cn(
        'inline-flex items-center gap-1.5',
        tone === 'stage' ? 'text-stage-foreground' : 'text-foreground',
        className,
      )}
    >
      <LogoMark className="text-ink-accent" />
      <span className="text-wordmark lowercase">tickee</span>
    </span>
  );
}
