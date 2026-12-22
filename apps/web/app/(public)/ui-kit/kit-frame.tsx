import { useId, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/*
 * Khung của /ui-kit (Story 12.15-a): nhóm, mục, vùng mẫu, khung `inert`, khung cuộn ngang, thẻ. Chỉ là bố cục của kit;
 * mẫu bên trong là component thật của app.
 */

/** Một nhóm của DESIGN.md › Components (`h2`), các mục xếp lưới hai cột từ `lg`. */
export function KitGroup({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-stack">
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      {note ? <div className="text-body-sm text-muted-foreground">{note}</div> : null}
      <div className="grid min-w-0 gap-x-section gap-y-8 lg:grid-cols-2">{children}</div>
    </section>
  );
}

/**
 * Một khóa `components` của DESIGN.md: `data-kit-key` và nhãn tên khóa (`caption` mono). `wide`: chiếm cả hai cột từ
 * `lg` (bảng, sidebar, biểu đồ, thanh trên cùng).
 */
export function KitItem({
  k,
  wide = false,
  note,
  children,
}: {
  k: string;
  wide?: boolean;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure data-kit-key={k} className={cn('flex min-w-0 flex-col gap-3 border-t border-border pt-3', wide && 'lg:col-span-2')}>
      <figcaption className="font-mono text-caption text-muted-foreground">{k}</figcaption>
      {note ? <p className="text-body-sm text-muted-foreground">{note}</p> : null}
      {children}
    </figure>
  );
}

/**
 * Một biến thể hay trạng thái trong mục, có dòng tên nhỏ phía trên. Mặc định xếp hàng ngang (xuống dòng khi hẹp);
 * `stack`: xếp dọc, mỗi mẫu rộng bằng khung (không `flex-wrap`, để mẫu rộng không kéo dòng flex ra ngoài khung).
 */
export function KitSample({
  label,
  stack = false,
  className,
  children,
}: {
  label: string;
  stack?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-caption text-muted-foreground">{label}</p>
      <div
        className={cn(stack ? 'flex min-w-0 flex-col gap-3' : 'flex min-w-0 flex-wrap items-center gap-3', className)}
      >
        {children}
      </div>
    </div>
  );
}

/** Vùng có tên (`section` + tiêu đề) cho các mục cũ mà test tìm theo tên vùng ("Khối mực", "Trạng thái trống"…). */
export function KitRegion({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col gap-stack', className)}>
      <h3 id={id} className="text-label">
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Khung `inert` cho mẫu nhân bản landmark, điều hướng hay `h1` của trang, hoặc có nút gây điều hướng hay fetch: không
 * focus, không bấm, không trùng tên truy cập. Thêm `aria-hidden` vì `inert` chưa ẩn phần tử khỏi cây a11y ở mọi công cụ
 * (Playwright vẫn thấy phần tử `inert` khi tìm theo role).
 */
export function KitInert({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div inert aria-hidden="true" data-kit-inert="" className={cn('min-w-0', className)}>
      {children}
    </div>
  );
}

/** Khung cuộn ngang cho mẫu rộng: trang không cuộn ngang ở 320px. */
export function KitScroll({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('min-w-0 overflow-x-auto', className)}>{children}</div>;
}

/** Thẻ nền `card` của kit (bo `rounded.xl` 24 như DESIGN), đặt mẫu cần nền thẻ như ở màn thật. */
export function KitCard({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div data-kit-card="" className={cn('min-w-0 rounded-xl bg-card p-card-padding shadow-card', className)}>
      {children}
    </div>
  );
}
