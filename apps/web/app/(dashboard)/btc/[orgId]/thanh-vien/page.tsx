import type { Metadata } from 'next';

import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { MemberAccounts } from './member-accounts';

const { label } = navSection('members');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Thành viên của BTC: Tài khoản Thành viên do Owner tạo và quản lý (Story 11.2). Chỉ Owner; người khác thấy `empty-state`
 * của `OwnerOnly`.
 */
export default function MembersPage() {
  return (
    <OwnerOnly section="members">
      <MemberAccounts />
    </OwnerOnly>
  );
}
