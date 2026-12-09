import { Permission } from '@tickee/contracts';
import type { Metadata } from 'next';

import { OwnerOnly } from '@/components/tickee/owner-only';

import { CreateEvent } from './create-event';

export const metadata: Metadata = { title: 'Tạo Sự kiện · Tickee', robots: { index: false, follow: false } };

/**
 * Wizard tạo Sự kiện nháp (Story 2.7): bước 1 "Thông tin"; bước 2–4 làm ở story sau. Chỉ Owner tạo Sự kiện
 * (`events.create`): người khác thấy `empty-state` của `OwnerOnly`.
 */
export default function CreateEventPage() {
  return (
    <OwnerOnly section="events" page={{ title: 'Tạo Sự kiện', permission: Permission.EVENTS_CREATE }}>
      <CreateEvent />
    </OwnerOnly>
  );
}
