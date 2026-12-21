'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';

/** Nhãn nút giữ "Đã sao chép" chừng này ms rồi trở lại. */
export const COPIED_LABEL_MS = 2_000;
export const COPIED_LABEL = 'Đã sao chép';
export const COPY_FAILED_MESSAGE = 'Chưa sao chép được — chọn và sao chép tay.';

type CopyButtonProps = {
  /** Chữ được chép. */
  text: string;
  /** Nhãn nút (vd. "Sao chép mật khẩu"). */
  label: string;
  /** Tên truy cập khi nhãn chưa đủ nghĩa (vd. "Sao chép clbabc.lan"). */
  ariaLabel?: string;
  /**
   * Id phần tử chứa chữ: clipboard bị chặn thì chọn sẵn chữ trong đó để người dùng tự chép. Không có: hiện `text`
   * nguyên văn (giữ xuống dòng) ngay dưới nút và chọn sẵn chữ đó.
   */
  selectTargetId?: string;
  /** Chép xong (để nơi gọi biết đã sao chép, vd. bỏ cảnh báo khi đóng). */
  onCopied?: () => void;
  variant?: 'secondary' | 'ghost' | 'link';
  size?: 'default' | 'sm';
  className?: string;
};

/**
 * Nút sao chép (Story 11.2): chép xong thì nhãn đổi "Đã sao chép" trong 2 giây (đọc bằng `aria-live`); trình duyệt chặn
 * clipboard thì chọn chữ trong `selectTargetId` và báo tại chỗ "Chưa sao chép được — chọn và sao chép tay."
 */
export function CopyButton({
  text,
  label,
  ariaLabel,
  selectTargetId,
  onCopied,
  variant = 'secondary',
  size = 'sm',
  className,
}: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackRef = useRef<HTMLPreElement>(null);
  const failed = state === 'failed';
  // Không có `selectTargetId`: chọn chữ trong khối hiện ra khi chép lỗi.
  useEffect(() => {
    const target = fallbackRef.current;
    const selection = window.getSelection();
    if (!failed || !target || !selection) return;
    selection.removeAllRanges();
    selection.selectAllChildren(target);
  }, [failed]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      onCopied?.();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setState('idle'), COPIED_LABEL_MS);
    } catch {
      setState('failed');
      const target = selectTargetId ? document.getElementById(selectTargetId) : null;
      const selection = window.getSelection();
      if (target && selection) {
        selection.removeAllRanges();
        selection.selectAllChildren(target);
      }
    }
  };

  const copied = state === 'copied';
  return (
    <span className="inline-flex flex-col gap-1" data-slot="copy-button">
      <Button
        type="button"
        variant={variant}
        size={size}
        className={className}
        aria-label={copied ? COPIED_LABEL : ariaLabel}
        onClick={() => void copy()}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        <span aria-live="polite">{copied ? COPIED_LABEL : label}</span>
      </Button>
      {failed ? (
        <span role="status" data-slot="copy-failed" className="text-body-sm text-muted-foreground">
          {COPY_FAILED_MESSAGE}
        </span>
      ) : null}
      {failed && !selectTargetId ? (
        <pre ref={fallbackRef} data-slot="copy-fallback" className="font-mono text-code break-all whitespace-pre-wrap">
          {text}
        </pre>
      ) : null}
    </span>
  );
}
