'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

type RevealState = 'pending' | 'in';

/**
 * Hiện dần khi cuộn tới (landing, 14/12/2026). Render ở server luôn hiện (không JS, hay khối đã nằm trong màn hình lúc tải
 * thì không ẩn đi rồi hiện lại). Sau khi hydrate, khối còn nằm dưới màn hình mới chuyển `data-reveal="pending"` (mờ, lệch
 * xuống) rồi `"in"` khi cuộn tới. CSS ẩn chỉ áp khi `prefers-reduced-motion: no-preference` (globals.css).
 */
export function Reveal({
  delay = 0,
  className,
  children,
}: {
  /** Độ trễ (ms) để các khối cùng hàng hiện lần lượt. */
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<RevealState | undefined>(undefined);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    if (element.getBoundingClientRect().top < window.innerHeight) return;
    setState('pending');
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState('in');
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-reveal={state}
      className={cn(className)}
      style={delay ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}
