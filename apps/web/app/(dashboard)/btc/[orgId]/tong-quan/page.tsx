import type { Metadata } from 'next';
import { Suspense } from 'react';

import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { OrganizationDashboardView } from './organization-dashboard';

const { label } = navSection('dashboard');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Dashboard thống kê của BTC: số bán theo khoảng thời gian, biểu đồ doanh thu theo ngày, Sự kiện bán chạy và Đơn gần
 * đây. Chỉ Owner (`org_reports.view`): người khác thấy `empty-state` của `OwnerOnly`, không gọi API. Khoảng thời gian đọc
 * từ `?ngay=` bằng `useSearchParams` nên bọc `Suspense`.
 */
export default function OrganizationDashboardPage() {
  return (
    <OwnerOnly section="dashboard">
      <Suspense fallback={null}>
        <OrganizationDashboardView />
      </Suspense>
    </OwnerOnly>
  );
}
