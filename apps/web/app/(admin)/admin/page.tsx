import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AdminLoading } from './admin-gate';
import { AdminConsole } from './admin-console';

export const metadata: Metadata = { title: 'Quản trị · Tickee', robots: { index: false, follow: false } };

/**
 * Khu Quản trị Tingee: tab "Tạm ngừng bán", "Dead-letter" và "Báo cáo". Quyền do api
 * quyết (cờ `platform_admin`, giới hạn IP). Tab đang mở đọc từ `?tab=` bằng `useSearchParams` (trang dựng tĩnh) nên bọc
 * `Suspense`.
 */
export default function AdminPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <AdminConsole />
    </Suspense>
  );
}
