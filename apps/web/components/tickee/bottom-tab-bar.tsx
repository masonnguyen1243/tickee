'use client';

import { organizationSectionPath } from '@tickee/contracts';
import { Ellipsis, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useIsMemberAccount } from '@/lib/auth/use-me';
import { navAccessibleName, visibleSections, type NavSectionKey } from '@/lib/organizer/nav';
import type { OrganizationAccess } from '@/lib/organizer/viewer';
import { cn } from '@/lib/utils';

import { NavBadge } from './nav-badge';
import { OrganizationSwitcher, type MembershipsState } from './organization-switcher';

type BottomTabBarProps = {
  organization: OrganizationAccess;
  memberships: MembershipsState;
  active: NavSectionKey | null;
  /** Số mục Cần xử lý `open` (badge của tab "Cần xử lý"); chưa tải → không badge. */
  reviewCount?: number;
};

/**
 * Ô của tab bar: icon 24px trong pill 52×30 + nhãn `body-sm`. Chưa chọn: chữ và icon `ink-muted`. Đang chọn: chữ
 * `ink-accent` 600, pill chanh sau icon, icon `on-brand` (không vạch trên).
 */
const tabClass = (current: boolean) =>
  cn(
    'relative flex h-full w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-1 px-1 text-body-sm',
    current ? 'font-semibold text-ink-accent' : 'text-stage-muted',
  );

/**
 * Icon trong pill (chanh khi đang chọn) + nhãn. Badge neo góc trên phải icon như trước; viền 2px màu thanh (`ring-stage`)
 * tách badge chanh khỏi pill chanh khi "Cần xử lý" đang chọn. Pill đo bằng px (52×30) như hàng `tab-bar-height` (64px
 * cố định): đo bằng rem thì cỡ chữ gốc lớn (24px) làm pill 45 + khoảng 6 + nhãn 22 = 73 tràn khỏi thanh.
 * `forced-colors` (Story 12.14-b): nền chanh bị ép về `Canvas`, nên pill đang chọn nền `Highlight`, icon
 * `HighlightText` (như mục chọn của sidebar).
 */
function TabLabel({
  icon: Icon,
  label,
  count,
  current,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  current: boolean;
}) {
  return (
    <>
      <span
        data-slot="tab-pill"
        className={cn(
          'flex h-[30px] w-[52px] shrink-0 items-center justify-center rounded-full',
          current &&
            'bg-primary text-primary-foreground forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]',
        )}
      >
        <span className="relative">
          <Icon aria-hidden="true" className="size-6 shrink-0" />
          <NavBadge count={count} className="absolute -top-1.5 left-3.5 ring-2 ring-stage" />
        </span>
      </span>
      <span className="max-w-full truncate">{label}</span>
    </>
  );
}

/**
 * `bottom-tab-bar` (< `md`, DESIGN.md › Dashboard BTC, Story 12.8): khối mực `data-surface="ink"` (vòng focus
 * `focus-on-ink`) cố định ở đáy, cao `tab-bar-height` + safe-area; tối nền `ink-dark` có viền trên 1px `ink-border`, đặt
 * trên hàng `ul` (border-box) để thanh vẫn cao đúng 64 ở cả hai chế độ, khớp `scroll-padding-bottom`.
 * Sheet "Thêm" portal ra ngoài thanh nên theo theme của app. Sự kiện · Cần xử lý ·
 * Quét vé · Thêm; "Thêm" mở Sheet gồm các mục còn lại (đã lọc theo quyền) và BTC switcher. "Cần xử lý" có badge số ở góc
 * trên icon (Story 4.3); khi có badge, tên truy cập của tab kèm số mục. Tài khoản Thành viên (Story 11.1): chỉ các mục có
 * quyền, không "Thêm" khi không còn mục nào cho Sheet; một mục thì ẩn cả thanh.
 */
export function BottomTabBar({ organization, memberships, active, reviewCount }: BottomTabBarProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  // Đổi trang mà không bấm trong Sheet (Back của trình duyệt/Android) cũng đóng Sheet. Chỉnh state ngay lúc render
  // (không dùng effect) để Sheet không kịp hiện trên trang mới.
  const [openPathname, setOpenPathname] = useState(pathname);
  if (openPathname !== pathname) {
    setOpenPathname(pathname);
    setMoreOpen(false);
  }
  const memberAccount = useIsMemberAccount();
  const tabs = visibleSections(organization, 'tab');
  const more = visibleSections(organization, 'sheet');
  // Tài khoản Thành viên (Story 11.1): không BTC switcher, nên "Thêm" chỉ có khi còn mục; chỉ một mục thì ẩn cả thanh.
  const showMore = !memberAccount || more.length > 0;
  if (memberAccount && tabs.length + more.length <= 1) return null;
  const activeInMore = more.some((s) => s.key === active);
  const close = () => setMoreOpen(false);

  return (
    <nav
      aria-label="Điều hướng BTC"
      data-slot="bottom-tab-bar"
      data-surface="ink"
      className="fixed inset-x-0 bottom-0 z-40 bg-stage pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid h-tab-bar-height auto-cols-fr grid-flow-col dark:border-t dark:border-stage-line">
        {tabs.map(({ key, label, icon }) => {
          const current = key === active;
          const count = key === 'review-queue' ? reviewCount : undefined;
          const name = navAccessibleName(label, count);
          return (
            <li key={key} className="min-w-0">
              <Link
                href={organizationSectionPath(organization.id, key)}
                aria-label={name === label ? undefined : name}
                aria-current={current ? 'page' : undefined}
                className={tabClass(current)}
              >
                <TabLabel icon={icon} label={label} count={count} current={current} />
              </Link>
            </li>
          );
        })}
        {showMore ? (
          <li className="min-w-0">
            <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
              <SheetTrigger aria-current={activeInMore ? 'page' : undefined} className={tabClass(activeInMore)}>
                <TabLabel icon={Ellipsis} label="Thêm" current={activeInMore} />
              </SheetTrigger>
              <SheetContent side="bottom" data-slot="bottom-tab-bar-sheet">
                <SheetHeader>
                  <SheetTitle>Thêm</SheetTitle>
                  <SheetDescription className="sr-only">Các mục khác của BTC và đổi BTC.</SheetDescription>
                </SheetHeader>
                <ul className="flex flex-col gap-0.5">
                  {more.map(({ key, label, icon: Icon }) => {
                    const current = key === active;
                    return (
                      <li key={key}>
                        <Link
                          href={organizationSectionPath(organization.id, key)}
                          aria-current={current ? 'page' : undefined}
                          onClick={close}
                          className={cn(
                            'flex min-h-12 items-center gap-3 rounded-md px-3 text-label hover:bg-accent',
                            // `forced-colors` (Story 12.14-b): nền `accent` bị ép về `Canvas`, nên mục đang chọn nền
                            // `Highlight`, chữ và icon `HighlightText`.
                            current &&
                              'bg-accent font-bold forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]',
                          )}
                        >
                          <Icon
                            aria-hidden="true"
                            className={cn(
                              'size-5 shrink-0',
                              current ? 'text-brand-text forced-colors:text-[HighlightText]' : 'text-muted-foreground',
                            )}
                          />
                          <span className="min-w-0 truncate">{label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <OrganizationSwitcher
                  organization={organization}
                  memberships={memberships}
                  variant="sheet"
                  onNavigate={close}
                />
              </SheetContent>
            </Sheet>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
