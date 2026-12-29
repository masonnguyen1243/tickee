'use client';

import { organizationDashboardPath, type OrgPermission } from '@tickee/contracts';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { canAccess, isOwnerOnly, navSection, type NavSectionKey } from '@/lib/organizer/nav';

import { useCurrentOrganization } from './current-organization';
import { EmptyState } from './empty-state';
import { PageHeading } from './page-heading';

type OwnerOnlyProps = {
  /** Mục cấp BTC của trang: quyền và tiêu đề lấy từ `NAV_SECTIONS`. */
  section: NavSectionKey;
  /** Trang con của mục cần quyền cấp BTC riêng (vd. "Tạo Sự kiện" cần `events.create`): thay quyền và tiêu đề của mục. */
  page?: { title: string; permission: OrgPermission };
  children: ReactNode;
};

/**
 * Chặn trang của mục mà người xem không có quyền (theo `permission` của mục trong `NAV_SECTIONS`, hoặc của `page`). Người
 * không phải Owner mở thẳng URL của mục chỉ dành cho Owner thấy `empty-state` "Chỉ Owner xem được mục này."; mục theo
 * quyền cấp Sự kiện (Cần xử lý, Quét vé) mà thành viên không có quyền đó ở Sự kiện nào thấy "Bạn chưa được cấp quyền cho
 * mục này.". Cả hai kèm nút về danh sách Sự kiện, và không render `children` (không gọi API của mục). Api vẫn tự chặn
 * bằng `FORBIDDEN_ROLE`; đây chỉ là giao diện.
 */
export function OwnerOnly({ section, page, children }: OwnerOnlyProps) {
  const organization = useCurrentOrganization();
  const { label, permission } = navSection(section);
  const required = page?.permission ?? permission;
  if (canAccess(organization, required)) return children;

  const ownerOnly = isOwnerOnly({ permission: required });
  return (
    <div className="flex flex-col gap-section pt-2">
      <PageHeading
        breadcrumb={organizationCrumbs(organization, [{ label: page?.title ?? label }])}
        title={page?.title ?? label}
      />
      <EmptyState
        icon={Lock}
        title={ownerOnly ? 'Chỉ Owner xem được mục này.' : 'Bạn chưa được cấp quyền cho mục này.'}
        description={
          ownerOnly ? 'Liên hệ BTC nếu bạn cần thay đổi mục này.' : 'Liên hệ BTC của Sự kiện.'
        }
        className="rounded-xl bg-card px-card-padding shadow-card"
        action={
          <Button asChild variant="secondary">
            <Link href={organizationDashboardPath(organization.id)}>Về danh sách Sự kiện</Link>
          </Button>
        }
      />
    </div>
  );
}
