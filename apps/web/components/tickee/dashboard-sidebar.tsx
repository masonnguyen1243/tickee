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
 * `dashboard-sidebar` (DESIGN.md › Dashboard): nền stage, BTC switcher ở đầu, các mục cấp BTC. Từ `lg` rộng
 * `sidebar-width` có nhãn; `md`–`lg` chỉ còn icon (mỗi mục có `aria-label` + tooltip là tên mục). Ẩn dưới `md`
 * (thay bằng `bottom-tab-bar`). Khung là `div` (không `aside`): đây là điều hướng chính, landmark là `nav` bên trong.
 * "Cần xử lý" có badge số (Story 4.3): cạnh nhãn từ `lg`, góc trên icon ở `md`–`lg`; tên truy cập kèm số mục.
 */
export function DashboardSidebar({ organization, memberships, active, reviewCount }: DashboardSidebarProps) {
  const sections = visibleSections(organization, 'sidebar');
  const countOf = (key: NavSectionKey) => (key === 'review-queue' ? reviewCount : undefined);

  return (
    <div
      data-slot="dashboard-sidebar"
      className="sticky top-0 hidden h-dvh w-16 shrink-0 flex-col gap-3.5 overflow-y-auto bg-stage px-3 py-3.5 text-stage-foreground md:flex lg:w-sidebar-width"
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
                        'relative flex h-10 items-center justify-center gap-2.5 rounded-sm text-label lg:justify-start lg:px-2.5',
                        current
                          ? 'font-bold text-stage-foreground before:absolute before:top-2 before:bottom-2 before:-left-3 before:w-0.75 before:rounded-r-[3px] before:bg-primary'
                          : 'text-stage-muted hover:bg-stage-line',
                      )}
                    >
                      <Icon aria-hidden="true" className={cn('size-5 shrink-0', current && 'text-primary')} />
                      <span className="hidden truncate lg:inline">{label}</span>
                      <NavBadge count={countOf(key)} className="absolute -top-1 -right-2.5 lg:static lg:ml-auto" />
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
