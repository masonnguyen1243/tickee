'use client';

import { CircleCheck, Info, OctagonX, type LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import type { ScanTone, ScanView } from '@/lib/checkin/scan-view';
import { cn } from '@/lib/utils';

/** Icon khác hình theo kết quả để không chỉ dựa vào màu: tích tròn · i tròn · X bát giác. */
const TONE_ICON: Record<ScanTone, LucideIcon> = { success: CircleCheck, neutral: Info, danger: OctagonX };

/**
 * Nền phủ toàn màn và màu chữ, icon, viền nút; giống nhau mọi theme (DESIGN.md › Soát vé). "Cho vào" sáng trơn,
 * "dừng lại" tối có sọc: kênh liếc chính là độ sáng + sọc + hình icon + tiêu đề, màu là kênh phụ.
 *   - `success` (`OK`, `scan-result-valid`): `scan-valid` trơn, chữ `scan-foreground` (mực).
 *   - `neutral` (`RECENT`): `ink-foreground`, chữ `ink` (= `scan-foreground`); không có token riêng (N2).
 *   - `danger` (`INVALID`, `ALREADY`; `scan-result-invalid` / `-used`): `scan-invalid` phủ sọc 45° `scan-stripe` bước
 *     24px, chữ `on-scan-invalid` (trắng). Ghi rõ `image:` để Tailwind không đoán giá trị là màu.
 */
const TONE_CLASS: Record<ScanTone, string> = {
  success: 'bg-scan-success text-scan-foreground',
  neutral: 'bg-stage-foreground text-scan-foreground',
  danger:
    'bg-scan-danger bg-[image:repeating-linear-gradient(45deg,transparent_0_12px,var(--scan-stripe)_12px_24px)] text-scan-danger-foreground',
};

/** `data-surface` của gốc lớp phủ: "dừng lại" mang `scan-stop` để vòng focus là `focus-on-ink` (globals.css). */
const TONE_SURFACE: Record<ScanTone, string | undefined> = { success: undefined, neutral: undefined, danger: 'scan-stop' };

type ScanResultOverlayProps = {
  view: ScanView;
  /** Đóng overlay: tự gọi sau `view.autoCloseMs` (xanh, trung tính), hoặc khi chạm (đỏ). */
  onClose: () => void;
};

/**
 * `scan-result-overlay` (UX-DR30, DESIGN.md › Soát vé › scan-result-overlay): phủ toàn màn hình, che camera, đọc bằng
 * `aria-live="assertive"`. Icon 128px, mỗi nhóm một hình. Tiêu đề `text-scan-result` (cỡ lỏng `clamp(32px, 10vw, 40px)`,
 * không gạch nối tự động, không bẻ giữa từ: "Bạn vừa check-in" một dòng ở 390px), dòng dưới `text-scan-detail`. Xanh và
 * trung tính tự đóng; đỏ giữ tới khi chạm bất kỳ đâu, có nút "Chạm để quét tiếp" chữ trắng viền trắng ở vùng ngón cái,
 * vòng focus `focus-on-ink` (`data-surface="scan-stop"`). Reduced motion: hiện ngay, không animation.
 *
 * Gốc mang `data-theme="dark"`: portal nằm ngoài phạm vi tối của layout `(checkin)` (DESIGN.md › Colors › Portal của Màn
 * quét). Màu nền và chữ của từng tone đặt thẳng (`TONE_CLASS`), không theo theme.
 *
 * Gắn thẳng vào `body` (portal, sau mọi phần tử khác): kết quả check-in tay (Story 5.5) hiện đúng lúc `manual-lookup`
 * đang đóng, mà `Sheet` (Radix) che và ẩn với trình đọc màn hình (`aria-hidden`) mọi thứ có sẵn trong trang tới khi
 * đóng xong. `pointer-events-auto`: trong lúc đó Radix đặt `pointer-events: none` cho `body`, mà chạm vào overlay đỏ vẫn
 * phải đóng được. Chỉ render ở client (khi đã có kết quả). `z-[70]`: lớp trên cùng, trên cả toast (60) và Sheet/Dialog
 * (50) (DESIGN.md › Elevation & Depth).
 */
export function ScanResultOverlay({ view, onClose }: ScanResultOverlayProps) {
  const Icon = TONE_ICON[view.tone];
  const dismissable = view.autoCloseMs === null;
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (view.autoCloseMs === null) return;
    const timer = setTimeout(() => onCloseRef.current(), view.autoCloseMs);
    return () => clearTimeout(timer);
  }, [view]);

  return createPortal(
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      data-slot="scan-result-overlay"
      data-tone={view.tone}
      data-theme="dark"
      data-surface={TONE_SURFACE[view.tone]}
      onClick={dismissable ? onClose : undefined}
      className={cn(
        'pointer-events-auto fixed inset-0 z-[70] flex flex-col pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]',
        'animate-in fade-in-0 duration-150 motion-reduce:animate-none',
        dismissable && 'cursor-pointer',
        TONE_CLASS[view.tone],
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3.5 px-7 text-center">
        <Icon aria-hidden="true" strokeWidth={1.75} className="size-32 shrink-0" />
        <p data-slot="scan-result-title" className="text-scan-result hyphens-none wrap-normal">
          {view.title}
        </p>
        {view.detail ? (
          <p data-slot="scan-result-detail" className="text-scan-detail tabular-nums wrap-break-word">
            {view.detail}
          </p>
        ) : null}
      </div>
      {dismissable ? (
        <div className="px-gutter-mobile pt-3.5 pb-4">
          {/* Chạm nút hay bất kỳ đâu đều đóng (click nổi lên overlay); focus sẵn để Enter / trình đọc màn hình đóng được.
              Chữ và viền lấy màu chữ của lớp phủ (`on-scan-invalid`). */}
          <button
            type="button"
            autoFocus
            className="flex h-14 w-full items-center justify-center rounded-full border-2 border-current text-button"
          >
            Chạm để quét tiếp
          </button>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
