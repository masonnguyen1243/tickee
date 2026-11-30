import type { Metadata } from 'next';

import { EventReportDetail } from './event-report-detail';

export const metadata: Metadata = { title: 'Báo cáo Sự kiện · Tickee', robots: { index: false, follow: false } };

/**
 * Chi tiết nhóm báo cáo của một Sự kiện (Story 7.4-b): báo cáo, trạng thái khóa, nhật ký, khóa/mở khóa và "Đánh dấu đã
 * xử lý". Quyền do api quyết (cờ `platform_admin`, 2FA, step-up, giới hạn IP).
 */
export default async function EventReportPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  return <EventReportDetail eventId={eventId} />;
}
