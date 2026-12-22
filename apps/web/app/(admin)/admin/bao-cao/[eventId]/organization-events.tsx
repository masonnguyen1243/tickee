'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { adminEventReportPath } from '@tickee/contracts';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';

import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  adminOrganizationEventsQueryKey,
  DOWNLOAD_REFUNDS_CSV_ERROR,
  DOWNLOAD_REFUNDS_CSV_LABEL,
  downloadAdminEventRefundsCsv,
  EVENT_STATUS_LABEL,
  fetchAdminOrganizationEvents,
  LOCKED_LABEL,
  ORGANIZATION_EVENTS_EMPTY,
  ORGANIZATION_EVENTS_LOAD_ERROR,
  ORGANIZATION_EVENTS_TITLE,
} from '@/lib/admin/moderation';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { saveBlob } from '@/lib/download';

/*
 * Hai khối của trang chi tiết nhóm báo cáo thêm ở Story 7.5 (tách khỏi `event-report-detail.tsx` cho gọn): bảng Sự kiện
 * đang bán, ẩn hoặc đã hủy của BTC đang bị khóa (thẻ BTC; tên dẫn tới trang chi tiết của từng Sự kiện để hủy từng cái,
 * hoặc tải CSV hoàn tiền của Sự kiện đã hủy) và nút "Tải CSV hoàn tiền" của Sự kiện đã hủy (thẻ Sự kiện).
 */

/**
 * Bảng Sự kiện `published`/`hidden`/`cancelled` của BTC (không nháp; chỉ hiện khi BTC bị khóa, nơi gọi quyết): tên (link
 * tới `/admin/bao-cao/:id`), trạng thái (`EVENT_STATUS_LABEL`, Sự kiện đã hủy ghi "Đã hủy" dù do ai hủy), số Vé `valid`,
 * khóa. Rỗng → "BTC không có Sự kiện nào đang bán, ẩn hay đã hủy.". Tải lỗi → banner kèm "Thử lại". Làm mới cùng gốc
 * khóa `ADMIN_QUERY_KEY` với chi tiết sau mỗi thao tác.
 */
export function OrganizationEvents({ organizationId }: { organizationId: string }) {
  const query = useQuery({
    queryKey: adminOrganizationEventsQueryKey(organizationId),
    queryFn: ({ signal }) => fetchAdminOrganizationEvents(organizationId, signal),
  });

  let body;
  if (query.data) {
    body =
      query.data.length === 0 ? (
        <p className="text-body text-muted-foreground">{ORGANIZATION_EVENTS_EMPTY}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Tên</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="text-right">Vé hợp lệ</TableHead>
              <TableHead>Khóa</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.map((event) => (
              <TableRow key={event.id} data-slot="organization-event-row" className="align-top">
                <TableCell className="max-w-64 min-w-40 align-top wrap-break-word whitespace-normal">
                  <Link
                    href={adminEventReportPath(event.id)}
                    className="text-label text-brand-text underline underline-offset-3"
                  >
                    {event.name}
                  </Link>
                </TableCell>
                <TableCell className="align-top">{EVENT_STATUS_LABEL[event.status]}</TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {event.validTickets.toLocaleString('vi-VN')}
                </TableCell>
                <TableCell className="align-top">
                  {event.lock ? (
                    <StatusBadge tone="danger">{LOCKED_LABEL}</StatusBadge>
                  ) : (
                    <span className="text-muted-foreground">Không bị khóa</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      );
  } else if (query.isError) {
    body = (
      <StatusBanner
        tone="danger"
        title={ORGANIZATION_EVENTS_LOAD_ERROR}
        description={messageOf(query.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = (
      <p role="status" className="text-body text-muted-foreground">
        Đang tải Sự kiện của BTC…
      </p>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="organization-events">
      <h3 className="text-label">{ORGANIZATION_EVENTS_TITLE}</h3>
      {body}
    </div>
  );
}

/** "Tải CSV hoàn tiền" của Sự kiện đã hủy: cùng file với CSV hoàn tiền của BTC. Lỗi → toast. */
export function RefundsCsvButton({ eventId }: { eventId: string }) {
  const download = useMutation({
    mutationFn: () => downloadAdminEventRefundsCsv(eventId),
    onSuccess: ({ blob, filename }) => saveBlob(blob, filename),
    onError: (error) => {
      if (handledElsewhere(error)) return;
      toast.error(DOWNLOAD_REFUNDS_CSV_ERROR);
    },
  });
  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        data-slot="admin-refunds-csv"
        loading={download.isPending}
        onClick={() => {
          if (!download.isPending) download.mutate();
        }}
      >
        <Download aria-hidden="true" />
        {DOWNLOAD_REFUNDS_CSV_LABEL}
      </Button>
    </div>
  );
}
