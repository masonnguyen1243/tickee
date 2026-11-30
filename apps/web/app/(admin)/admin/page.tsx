import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AdminLoading } from './admin-gate';
import { ClosedBetaReview } from './closed-beta-review';

export const metadata: Metadata = { title: 'Duyệt Closed Beta · Tickee', robots: { index: false, follow: false } };

/**
 * Màn "Duyệt Closed Beta" của Quản trị Tingee (FR-37), kèm tab "Tạm ngừng bán", "Dead-letter" và "Báo cáo". Quyền do api
 * quyết (cờ `platform_admin`, 2FA, step-up). Tab đang mở đọc từ `?tab=` bằng `useSearchParams` (trang dựng tĩnh) nên bọc
 * `Suspense`.
 */
export default function AdminPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <ClosedBetaReview />
    </Suspense>
  );
}
