import type { Metadata } from 'next';

import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { PayoutAccountManager } from './payout-account-manager';

const { label } = navSection('payout-account');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Tài khoản nhận tiền (Story 2.6): BTC liên kết tài khoản ngân hàng nhận tiền trong một cửa sổ của nhà cung cấp thanh
 * toán, đặt mặc định và hủy liên kết. Chỉ Owner; Thành viên Sự kiện thấy `empty-state` của `OwnerOnly`.
 */
export default function PayoutAccountPage() {
  return (
    <OwnerOnly section="payout-account">
      <PayoutAccountManager />
    </OwnerOnly>
  );
}
