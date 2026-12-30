import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { Ref } from 'react';

import type { Crumb } from '@/lib/organizer/breadcrumb';
import { cn } from '@/lib/utils';

import { SplitTitle } from './split-title';

type PageHeadingProps = {
  /** Dòng nhỏ phía trên (vd. tên BTC). Bỏ qua khi có `breadcrumb`. */
  eyebrow?: string;
  /**
   * Breadcrumb thay cho dòng `eyebrow` (Dashboard BTC, 29/12/2026): mục có `href` bấm được, mục cuối là trang hiện tại.
   */
  breadcrumb?: readonly Crumb[];
  title: string;
  /**
   * Trang cần đưa focus về tiêu đề (vd. hàng Cần xử lý hết mục sau một thao tác): `h1` nhận `tabIndex={-1}` để focus
   * bằng script được (không vào thứ tự Tab).
   */
  titleRef?: Ref<HTMLHeadingElement>;
};

/**
 * Breadcrumb ở chỗ dòng eyebrow: cùng kiểu chữ `eyebrow` muted; mục bấm được gạch chân khi hover, mục cuối
 * (`aria-current="page"`) màu chữ chính. Dài thì xuống dòng theo mục, mỗi mục cắt bằng dấu ba chấm. Dấu ngăn là icon
 * `aria-hidden`; link có vùng bấm cao 40px bằng `::after` phủ ra ngoài chữ (không đổi chiều cao dòng, vòng focus vẫn ôm
 * sát chữ).
 */
function Breadcrumb({ items }: { items: readonly Crumb[] }) {
  return (
    <nav aria-label="Đường dẫn" data-slot="breadcrumb" className="min-w-0 text-eyebrow text-muted-foreground">
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${index}-${item.label}`} className="flex min-w-0 items-center gap-1.5">
              {index > 0 ? <ChevronRight aria-hidden="true" className="size-3 shrink-0" /> : null}
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="relative block min-w-0 rounded-xs underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-3 hover:text-foreground hover:underline"
                >
                  {/* Cắt ba chấm ở span trong: `overflow: hidden` trên chính link sẽ cắt mất vùng bấm `::after`. */}
                  <span className="block truncate">{item.label}</span>
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className={cn('truncate', last && 'text-foreground')}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * `page-heading` (DESIGN.md › Dashboard BTC & Quản trị Tingee, Story 12.8): eyebrow `eyebrow` muted (một dòng) hoặc
 * breadcrumb ở cùng chỗ, `h1` `h1` 40px từ `md`, `h2` 28px dưới `md`, xuống dòng khi tên dài (`wrap-break-word`, không
 * `overflow: hidden` để dấu tiếng Việt không bị cắt). Tên có " — " thì phần sau là `<span>` nét mảnh cùng dòng trong `h1`
 * (`SplitTitle inline`); `textContent` giữ tên gốc. Dùng chung cho Dashboard BTC, `/btc` và Quản trị Tingee.
 */
export function PageHeading({ eyebrow, breadcrumb, title, titleRef }: PageHeadingProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {breadcrumb ? (
        <Breadcrumb items={breadcrumb} />
      ) : (
        <p className="truncate text-eyebrow text-muted-foreground">{eyebrow}</p>
      )}
      <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="text-h2 wrap-break-word md:text-h1">
        <SplitTitle text={title} inline />
      </h1>
    </div>
  );
}
