'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import {
  adminEventReportPath,
  EventReportGroupFilter,
  formatVnDateTime,
  type EventReportGroup,
  type EventReportGroupList,
} from '@tickee/contracts';
import { Flag } from 'lucide-react';
import Link from 'next/link';
import { useId } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  EVENT_REPORT_FILTER_LABEL,
  EVENT_REPORT_FILTERS,
  EVENT_REPORT_GROUP_STATUS_BADGE,
  LOCKED_LABEL,
  reasonCountLabel,
  reportCountLabel,
} from '@/lib/admin/moderation';
import { messageOf } from '@/lib/api/message-of';

import { AdminLoading } from './admin-gate';

/*
 * Tab "Báo cáo" của `/admin` (Story 7.4-b, FR-35): bảng nhóm báo cáo theo Sự kiện (Sự kiện kèm badge "Bị khóa" khi Sự
 * kiện hoặc BTC đang bị khóa, BTC, số báo cáo mở/tổng, lý do kèm số, báo cáo mới nhất, trạng thái xử lý, link chi tiết)
 * và bộ lọc "Chờ xử lý" (mặc định) / "Tất cả". Truy vấn, cổng quyền và trạng thái chặn ở `ClosedBetaReview` (dùng chung
 * với các tab khác). Không phân trang (Closed Beta nhỏ). Giờ theo giờ Việt Nam.
 */

export const EVENT_REPORTS_EMPTY = 'Chưa có báo cáo nào.';

function GroupTable({ groups }: { groups: EventReportGroup[] }) {
  return (
    <div className="rounded-lg bg-card px-card-padding shadow-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Sự kiện</TableHead>
            <TableHead>BTC</TableHead>
            <TableHead>Báo cáo mở/tổng</TableHead>
            <TableHead>Lý do</TableHead>
            <TableHead>Báo cáo mới nhất</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>
              <span className="sr-only">Thao tác</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => {
            const status = EVENT_REPORT_GROUP_STATUS_BADGE[group.status];
            const locked = group.event.lock !== null || group.organization.lock !== null;
            return (
              <TableRow key={group.event.id} data-slot="event-report-group-row" className="align-top">
                <TableCell className="max-w-72 min-w-44 align-top whitespace-normal">
                  <div className="flex flex-col items-start gap-1">
                    <span className="font-medium wrap-break-word">{group.event.name}</span>
                    {locked ? (
                      <StatusBadge tone="danger" className="shrink-0">
                        {LOCKED_LABEL}
                      </StatusBadge>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="max-w-56 min-w-32 align-top wrap-break-word whitespace-normal">
                  {group.organization.name}
                </TableCell>
                <TableCell data-slot="event-report-group-count" className="align-top tabular-nums">
                  {reportCountLabel(group.openCount, group.reportCount)}
                </TableCell>
                <TableCell className="max-w-80 min-w-48 align-top whitespace-normal">
                  <ul className="flex flex-col gap-0.5" data-slot="event-report-group-reasons">
                    {group.reasons.map((reason) => (
                      <li key={reason.reason} className="wrap-break-word">
                        {reasonCountLabel(reason)}
                      </li>
                    ))}
                  </ul>
                </TableCell>
                <TableCell className="align-top tabular-nums">{formatVnDateTime(group.latestReportAt)}</TableCell>
                <TableCell className="align-top">
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </TableCell>
                <TableCell className="text-right align-top">
                  <Button asChild variant="link" size="sm">
                    <Link href={adminEventReportPath(group.event.id)} aria-label={`Xem chi tiết ${group.event.name}`}>
                      Xem chi tiết
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Bộ lọc "Chờ xử lý" / "Tất cả": radio trong `fieldset`. */
function FilterPicker({
  filter,
  onChange,
}: {
  filter: EventReportGroupFilter;
  onChange: (filter: EventReportGroupFilter) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2" data-slot="event-report-filter">
      <legend className="sr-only">Lọc nhóm báo cáo</legend>
      {EVENT_REPORT_FILTERS.map((value) => (
        <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-body">
          <input
            type="radio"
            name={name}
            value={value}
            checked={filter === value}
            onChange={() => onChange(value)}
            className="size-5 shrink-0"
          />
          {EVENT_REPORT_FILTER_LABEL[value]}
        </label>
      ))}
    </fieldset>
  );
}

/** Nội dung tab "Báo cáo": bộ lọc + bảng nhóm (hoặc trống, lỗi tải kèm "Thử lại", đang tải). */
export function EventReportsPanel({
  filter,
  onFilterChange,
  groups,
}: {
  filter: EventReportGroupFilter;
  onFilterChange: (filter: EventReportGroupFilter) => void;
  groups: UseQueryResult<EventReportGroupList>;
}) {
  let body;
  if (groups.data) {
    body =
      groups.data.length === 0 ? (
        <EmptyState
          icon={Flag}
          title={EVENT_REPORTS_EMPTY}
          description={
            filter === EventReportGroupFilter.PENDING
              ? 'Báo cáo mới của Người mua sẽ hiện ở đây. Chọn “Tất cả” để xem cả nhóm đã xử lý.'
              : 'Báo cáo của Người mua sẽ hiện ở đây.'
          }
          className="rounded-lg bg-card px-card-padding shadow-card"
        />
      ) : (
        <GroupTable groups={groups.data} />
      );
  } else if (groups.isError) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được danh sách báo cáo"
        description={messageOf(groups.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void groups.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <AdminLoading />;
  }

  return (
    <div className="flex flex-col gap-stack" data-slot="event-reports">
      <FilterPicker filter={filter} onChange={onFilterChange} />
      {body}
    </div>
  );
}
