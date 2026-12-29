import { ErrorCode, eventPagePath, type PublicEvent } from '@tickee/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { hasErrorCode } from '@/lib/auth/api';
import { fetchPublicEvent } from '@/lib/event/public-api';

import { BuyerGate } from '../../../../(buyer)/buyer-gate';
import { EventReportForm } from './report-form';

export const metadata: Metadata = { title: 'Báo cáo Sự kiện · Tickee', robots: { index: false, follow: false } };

type ReportPageProps = { params: Promise<{ slug: string }> };

/** Phần tĩnh của Sự kiện (cùng cache 30 giây + tag với trang Sự kiện). Nháp/slug sai → về `/e/{slug}` (trang 404). */
async function loadEvent(slug: string): Promise<PublicEvent> {
  try {
    return await fetchPublicEvent(slug);
  } catch (error) {
    if (hasErrorCode(error, ErrorCode.EVENT_NOT_FOUND)) redirect(eventPagePath(slug));
    throw error;
  }
}

/**
 * Báo cáo Sự kiện `/e/{slug}/report` (Story 7.3, FR-35): bề mặt Người mua cần đăng nhập (`BuyerGate`: chưa đăng nhập →
 * đăng nhập rồi quay lại đúng trang này; chưa đồng ý NĐ 13 → màn đồng ý). Báo cáo được mọi Sự kiện trang công khai hiện,
 * kể cả đã hủy, bị khóa, đã kết thúc. BTC không bao giờ biết ai báo cáo (UX-DR25).
 */
export default async function EventReportPage({ params }: ReportPageProps) {
  const { slug } = await params;
  const event = await loadEvent(slug);

  return (
    <BuyerGate>
      <div className="flex flex-col gap-section pt-2">
        <div className="flex flex-col gap-1">
          <p data-slot="event-report-event" className="text-body-sm text-muted-foreground wrap-break-word">
            {event.name}
          </p>
          <h1 className="text-h2">Báo cáo Sự kiện</h1>
          <p className="text-body text-muted-foreground">
            Báo cáo chỉ gửi tới Tingee. BTC không biết ai đã báo cáo.
          </p>
        </div>
        <EventReportForm slug={slug} />
      </div>
    </BuyerGate>
  );
}
