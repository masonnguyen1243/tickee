import type { Metadata } from 'next';

import { ComingSoon } from '@/components/tickee/coming-soon';
import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { OwnershipTransferSection } from './ownership-transfer-section';

const { label } = navSection('settings');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Cài đặt BTC. Chỉ Owner; người khác thấy `empty-state` của `OwnerOnly`. Sửa tên và kênh liên hệ còn là trang tạm "Sắp
 * có"; khối "Chuyển quyền Owner" (Story 10.5-a) nằm bên dưới.
 */
export default function SettingsPage() {
  return (
    <OwnerOnly section="settings">
      <div className="flex min-w-0 flex-col gap-section">
        <ComingSoon title={label} description="Sửa tên và kênh liên hệ của BTC." />
        <OwnershipTransferSection />
      </div>
    </OwnerOnly>
  );
}
