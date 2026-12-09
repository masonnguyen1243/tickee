import type { Metadata } from 'next';

import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { MembersManager } from './members-manager';

const { label } = navSection('members');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Thành viên của BTC: dòng Owner và bảng chỉ đọc "ai đang ở Sự kiện nào" (Story 10.5-c). Chỉ Owner; người khác thấy
 * `empty-state` của `OwnerOnly`.
 */
export default function MembersPage() {
  return (
    <OwnerOnly section="members">
      <MembersManager />
    </OwnerOnly>
  );
}
