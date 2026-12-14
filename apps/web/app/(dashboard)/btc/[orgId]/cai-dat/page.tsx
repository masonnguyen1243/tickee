import type { Metadata } from 'next';

import { ComingSoon } from '@/components/tickee/coming-soon';
import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { OwnershipTransferSection } from './ownership-transfer-section';

const { label } = navSection('settings');

/**
 * Khối "Chuyển quyền Owner" (Story 10.5-a) đang ẩn khỏi giao diện (Mason, 14/12/2026). API, trang nhận quyền
 * `/nhan-quyen-owner` và dữ liệu giữ nguyên để link mời đã gửi vẫn dùng được; bật lại bằng cách đổi thành `true`.
 */
const SHOW_OWNERSHIP_TRANSFER = false;

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Cài đặt BTC. Chỉ Owner; người khác thấy `empty-state` của `OwnerOnly`. Sửa tên và kênh liên hệ còn là trang tạm "Sắp
 * có"; khối "Chuyển quyền Owner" (Story 10.5-a) nằm bên dưới khi `SHOW_OWNERSHIP_TRANSFER` bật.
 */
export default function SettingsPage() {
  return (
    <OwnerOnly section="settings">
      <div className="flex min-w-0 flex-col gap-section">
        <ComingSoon title={label} description="Sửa tên và kênh liên hệ của BTC." />
        {SHOW_OWNERSHIP_TRANSFER ? <OwnershipTransferSection /> : null}
      </div>
    </OwnerOnly>
  );
}
