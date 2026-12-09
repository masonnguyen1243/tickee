import type { Metadata } from 'next';
import { Suspense } from 'react';

import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { OrganizationOrders } from './organization-orders';

const { label } = navSection('orders');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Đơn hàng của BTC: Đơn của mọi Sự kiện trong một danh sách, lọc theo trạng thái, Sự kiện và ô tìm. Chỉ Owner
 * (`org_reports.view`): người khác thấy `empty-state` của `OwnerOnly`, không gọi API. Bộ lọc đọc từ URL bằng
 * `useSearchParams` nên bọc `Suspense`.
 */
export default function OrganizationOrdersPage() {
  return (
    <OwnerOnly section="orders">
      <Suspense fallback={null}>
        <OrganizationOrders />
      </Suspense>
    </OwnerOnly>
  );
}
