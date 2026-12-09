import type { Metadata } from 'next';

import { OwnerOnly } from '@/components/tickee/owner-only';
import { navSection } from '@/lib/organizer/nav';

import { ScanEventPicker } from './scan-event-picker';

const { label } = navSection('scan');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Tab "Quét vé" (Story 5.3): chọn Sự kiện còn quét được rồi mở Màn quét `/events/{eventId}`. Owner, và Thành viên Sự
 * kiện có quyền Soát vé ở ít nhất một Sự kiện của BTC; người khác thấy `empty-state`.
 */
export default function ScanPage() {
  return (
    <OwnerOnly section="scan">
      <ScanEventPicker title={label} />
    </OwnerOnly>
  );
}
