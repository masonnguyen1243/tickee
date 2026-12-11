import { ShieldX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { noAccessView } from '@/lib/checkin/checker-view';

/** Khung một cột cho các màn không phải camera (tải, lỗi, hết quyền): tiêu đề, dòng mô tả nếu có. */
function Screen({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string | null;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 px-gutter-mobile pt-4">
      <Icon aria-hidden="true" strokeWidth={1.5} className="size-icon-button text-muted-foreground" />
      <h1 className="text-headline wrap-break-word">{title}</h1>
      {description ? <p className="text-body text-muted-foreground">{description}</p> : null}
      {children}
    </div>
  );
}

/** Màn hết quyền (UX-DR33): câu theo mã lỗi, thêm "Sự kiện đã kết thúc." khi `EVENT_ENDED`. */
export function NoAccessScreen({ error }: { error: unknown }) {
  const view = noAccessView(error);
  return <Screen icon={ShieldX} title={view.title} description={view.description} />;
}
