'use client';

import { organizationSectionPath } from '@tickee/contracts';
import Link from 'next/link';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { navAccessibleName, visibleSections, type NavSectionKey } from '@/lib/organizer/nav';
import type { OrganizationAccess } from '@/lib/organizer/viewer';
import { cn } from '@/lib/utils';

import { NavBadge } from './nav-badge';
import { OrganizationSwitcher, type MembershipsState } from './organization-switcher';

type DashboardSidebarProps = {
  organization: OrganizationAccess;
  memberships: MembershipsState;
  active: NavSectionKey | null;
  /** Số mục Cần xử lý `open` (badge của mục "Cần xử lý"); chưa tải → không badge. */
  reviewCount?: number;
};

/**
 * `dashboard-sidebar` (DESIGN.md › Dashboard BTC, Story 12.8): nền surface, viền phải 1px `border`, padding 18×14; BTC
 * switcher ở đầu, các mục cấp BTC. Dính ngay dưới topbar mực (cao `calc(var(--spacing) * 15 + 1px)`, cùng con số với
 * `dashboard-header-bar` và `scroll-padding-top` của `globals.css`), cao phần còn lại của khung nhìn, tự cuộn; padding
 * ≥ 12px chừa đủ vòng focus 6px của mục. Từ `lg` rộng `sidebar-width` có nhãn; `md`–`lg` chỉ còn icon (mỗi mục có
 * `aria-label` + tooltip là tên mục). Ẩn dưới `md` (thay bằng `bottom-tab-bar`). Khung là `div` (không `aside`): đây là
 * điều hướng chính, landmark là `nav` bên trong.
 * Mục là pill cao `nav-item-height`, `body-sm` 500, icon `muted`, hover `hover`. Mục đang chọn: pill chanh, chữ và icon
 * `on-brand` 700 (chanh không là chỉ báo duy nhất: còn chữ đậm và `aria-current`). Nền sáng nên vòng focus là của nền
 * (`focus`, tối `focus-dark`), không còn ô-liu trên mực.
 * Ở `md`–`lg` (chỉ còn icon, không có chữ đậm để nhận ra) chế độ sáng, mục đang chọn thêm viền mực trong 2px
 * (`foreground`, 18.85 so với nền `surface`), vì nền chanh trên trắng chỉ 1.31:1 và icon mực đậm hơn icon muted chỉ 2.8:1
 * (Story 12.14-b, Quyết định 1). Từ `lg` và ở chế độ tối (chanh `brand-dark` trên `surface-dark` 15.60) không đổi.
 * `forced-colors`: mục đang chọn nền `Highlight`, chữ và icon `HighlightText`.
 * "Cần xử lý" có badge số (Story 4.3): cạnh nhãn từ `lg`, góc trên icon ở `md`–`lg`; tên truy cập kèm số mục. Ở sidebar
 * badge là pill mực chữ chanh; tối: nền `hover-dark`, viền 1px `input-border-dark` (nền `ink-dark` trùng nền sidebar).
 */
export function DashboardSidebar({ organization, memberships, active, reviewCount }: DashboardSidebarProps) {
  const sections = visibleSections(organization, 'sidebar');
  const countOf = (key: NavSectionKey) => (key === 'review-queue' ? reviewCount : undefined);

  return (
    <div
      data-slot="dashboard-sidebar"
      className="sticky top-[calc(var(--spacing)*15+1px)] hidden h-[calc(100dvh-var(--spacing)*15-1px)] w-16 shrink-0 flex-col gap-3.5 overflow-y-auto border-r border-border bg-card px-3 py-4.5 md:flex lg:w-sidebar-width lg:px-3.5"
    >
      <OrganizationSwitcher organization={organization} memberships={memberships} variant="sidebar" />
      <nav aria-label="Điều hướng BTC">
        <ul className="flex flex-col gap-0.5">
          {sections.map(({ key, label, icon: Icon }) => {
            const current = key === active;
            return (
              <li key={key}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link
                      href={organizationSectionPath(organization.id, key)}
                      aria-label={navAccessibleName(label, countOf(key))}
                      aria-current={current ? 'page' : undefined}
                      data-active={current || undefined}
                      className={cn(
                        'relative flex h-nav-item-height items-center justify-center gap-2.5 rounded-full text-body-sm font-medium lg:justify-start lg:px-3.5',
                        current
                          ? 'bg-primary font-bold text-primary-foreground md:max-lg:not-dark:ring-2 md:max-lg:not-dark:ring-foreground md:max-lg:not-dark:ring-inset forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]'
                          : 'text-foreground hover:bg-hover',
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          'size-5 shrink-0',
                          current ? 'text-primary-foreground forced-colors:text-[HighlightText]' : 'text-muted-foreground',
                        )}
                      />
                      <span className="hidden truncate lg:inline">{label}</span>
                      <NavBadge
                        count={countOf(key)}
                        className="absolute -top-1 -right-2.5 bg-stage text-ink-accent lg:static lg:ml-auto dark:border dark:border-input dark:bg-hover"
                      />
                    </Link>
                  </TooltipTrigger>
                  {/* Từ `lg` nhãn đã hiện cạnh icon nên không cần tooltip. */}
                  <TooltipContent side="right" className="lg:hidden">
                    {label}
                  </TooltipContent>
                </Tooltip>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
