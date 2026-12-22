import type { Ref } from 'react';

import { SplitTitle } from './split-title';

type PageHeadingProps = {
  /** Dòng nhỏ phía trên (vd. tên BTC). */
  eyebrow: string;
  title: string;
  /**
   * Trang cần đưa focus về tiêu đề (vd. hàng Cần xử lý hết mục sau một thao tác): `h1` nhận `tabIndex={-1}` để focus
   * bằng script được (không vào thứ tự Tab).
   */
  titleRef?: Ref<HTMLHeadingElement>;
};

/**
 * `page-heading` (DESIGN.md › Dashboard BTC & Quản trị Tingee, Story 12.8): eyebrow `eyebrow` muted (một dòng), `h1`
 * `h1` 40px từ `md`, `h2` 28px dưới `md`, xuống dòng khi tên dài (`wrap-break-word`, không `overflow: hidden` để dấu
 * tiếng Việt không bị cắt). Tên có " — " thì phần sau là `<span>` nét mảnh cùng dòng trong `h1` (`SplitTitle inline`);
 * `textContent` giữ tên gốc. Dùng chung cho Dashboard BTC, `/btc` và Quản trị Tingee.
 */
export function PageHeading({ eyebrow, title, titleRef }: PageHeadingProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="truncate text-eyebrow text-muted-foreground">{eyebrow}</p>
      <h1 ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="text-h2 wrap-break-word md:text-h1">
        <SplitTitle text={title} inline />
      </h1>
    </div>
  );
}
