'use client';

import { checkinProgressSourceOf, checkinScanPath, eventPermissionsSignature, type EventDetail } from '@tickee/contracts';
import { ScanLine } from 'lucide-react';
import Link from 'next/link';
import { useId } from 'react';

import { Button } from '@/components/ui/button';

import type { EventAccess } from '../event-gate';
import { isEventEnded } from '../event-status';
import { CheckerList } from './checker-list';
import { CheckinOverviewProgress, CheckinProgress } from './checkin-progress';

/*
 * Tab Check-in của Sự kiện (Story 5.1, FR-26, UX-DR39): khối `checkin-progress` (Story 5.7, FR-30: số đã check-in tổng và
 * theo Hạng vé, realtime, `checkin-progress.tsx`), thẻ "Màn quét" (Story 5.2: lối vào Màn quét của Owner, FR-29) và khối
 * "CTV soát vé" (Story 5.6, `checker-list.tsx`) với ô gán Tài khoản Thành viên làm người soát vé (Story 11.3,
 * `checker-assign.tsx`). Khối "Link mời CTV" đã bỏ ở Story 11.3.
 */

/**
 * Thẻ "Màn quét" (Story 5.2): Owner mở Màn quét của Sự kiện đang xem mà không cần lời mời; Thành viên Sự kiện có quyền
 * Soát vé cũng thấy thẻ này (Story 10.4). Link luôn có ở mọi trạng thái Sự kiện; Màn quét tự báo khi Sự kiện không còn
 * quét được (Story 5.3/5.6). Nút phụ: hành động chính của tab là gán người soát vé.
 */
function ScanScreenCard({ eventId, owner }: { eventId: string; owner: boolean }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      data-slot="scan-screen-card"
      className="flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card"
    >
      <h2 id={titleId} className="text-title">
        Màn quét
      </h2>
      <p className="text-meta text-muted-foreground">
        {owner
          ? 'Quét Mã QR vé của khách tại cổng. Owner mở được Màn quét mà không cần được gán.'
          : 'Quét Mã QR vé của khách tại cổng.'}
      </p>
      <Button asChild variant="secondary" className="self-start">
        <Link href={checkinScanPath(eventId)}>
          <ScanLine aria-hidden="true" />
          Mở Màn quét
        </Link>
      </Button>
    </section>
  );
}

/**
 * Tab "Check-in": số đã check-in (Story 5.7), thẻ "Màn quét" (Story 5.2), rồi khối CTV soát vé (Story 5.6, 11.3). Khối theo quyền (Story 10.4, `eventViewOf`): tiến độ cho người có Xem Đơn hoặc Soát vé (nguồn số liệu
 * theo `checkinProgressSourceOf`: route check-in khi dùng được quyền Soát vé, không thì `GET …/overview`); thẻ "Màn quét"
 * cho người có Soát vé; gán và danh sách CTV cho người có Quản lý CTV.
 */
export function CheckinTab({ orgId, event, access }: { orgId: string; event: EventDetail; access: EventAccess }) {
  const { view, viewer } = access;
  // Quyền Soát vé của người không phải Owner hết khi Sự kiện kết thúc hoặc bị hủy (AD-14): route check-in trả 403.
  const scanClosed = event.status === 'cancelled' || isEventEnded(event);
  const progress = view.blocks['checkin-progress'] ? checkinProgressSourceOf(viewer, scanClosed) : null;
  return (
    <div className="flex min-w-0 flex-col gap-section" data-slot="checkin-tab">
      {progress === 'checkin' ? (
        <CheckinProgress eventId={event.id} />
      ) : progress === 'overview' ? (
        // `key` theo tập quyền: khối này mở stream Tổng quan (quyền chụp lúc mở), quyền đổi thì mở lại.
        <CheckinOverviewProgress key={eventPermissionsSignature(viewer)} orgId={orgId} eventId={event.id} />
      ) : null}
      {view.blocks.scan ? <ScanScreenCard eventId={event.id} owner={viewer === 'owner'} /> : null}
      {view.blocks['checker-manage'] ? (
        <CheckerList orgId={orgId} event={event} owner={viewer === 'owner'} />
      ) : null}
    </div>
  );
}
