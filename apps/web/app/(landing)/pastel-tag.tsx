import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * Năm nền pastel của `tag`, theo thứ tự xoay vòng lime → pink → sky → peach → lilac (DESIGN.md › tag, `[ASSUMPTION]`); ở
 * tối tự dùng `pastel-*-dark`. Pastel chỉ dùng cho `tag`.
 */
export const TAG_PASTELS = ['lime', 'pink', 'sky', 'peach', 'lilac'] as const;

export type TagPastel = (typeof TAG_PASTELS)[number];

const PASTEL_BG: Record<TagPastel, string> = {
  lime: 'bg-pastel-lime',
  pink: 'bg-pastel-pink',
  sky: 'bg-pastel-sky',
  peach: 'bg-pastel-peach',
  lilac: 'bg-pastel-lilac',
};

/**
 * `tag` (DESIGN.md › Dùng chung, Story 12.7): một mục của dải loại sự kiện (marquee), là chính `li` của danh sách: pill cao
 * tối thiểu 34px, chữ `caption-strong` màu `text`, nền pastel. `duplicate`: bản lặp để vòng chạy liền (`aria-hidden`,
 * lớp `landing-marquee-dup` mà `globals.css` ẩn khi giảm chuyển động). Dùng ở trang Landing và `/ui-kit` (Story 12.15-b).
 */
export function PastelTag({
  pastel,
  duplicate = false,
  children,
}: {
  pastel: TagPastel;
  duplicate?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      aria-hidden={duplicate ? true : undefined}
      className={cn(
        'inline-flex min-h-[34px] items-center rounded-full px-4 text-caption-strong whitespace-nowrap text-foreground',
        PASTEL_BG[pastel],
        duplicate && 'landing-marquee-dup',
      )}
    >
      {children}
    </li>
  );
}
