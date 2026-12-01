import type { Metadata } from 'next';
import { Suspense } from 'react';

import { navSection } from '@/lib/organizer/nav';

import { OrganizationOrders } from './organization-orders';

const { label } = navSection('orders');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Đơn hàng của BTC: Đơn của mọi Sự kiện trong một danh sách, lọc theo trạng thái, Sự kiện và ô tìm. Owner và Admin
 * (`orders.view`); api tự chặn vai khác. Bộ lọc đọc từ URL bằng `useSearchParams` nên bọc `Suspense`.
 */
export default function OrganizationOrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrganizationOrders />
    </Suspense>
  );
}
