'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ErrorCode,
  eventEntryOf,
  organizationDashboardPath,
  type EventDetail,
  type EventTabKey,
  type EventView,
  type EventViewer,
} from '@tickee/contracts';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';

import { useCurrentOrganization, useEventView } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { EventNotFound } from '@/components/tickee/event-not-found';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { eventsCrumb, organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { eventQueryKey, eventsQueryKey, fetchEvent } from '@/lib/event/api';
import { isFrozenError } from '@/lib/event/lock';
import { refreshEventSaleStatus } from '@/lib/event/sale-status';
import { assignedEventOf, eventEntryPath, eventTabPath } from '@/lib/organizer/viewer';

import { EVENT_TAB_LABELS } from './[eventId]/event-tab-list';

function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-section pt-2">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-14 w-2/3 animate-pulse rounded-md bg-muted" />
      <div aria-hidden="true" className="h-48 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

/**
 * Mutation bất kỳ trong trang Sự kiện (Hạng vé, câu hỏi form, giới hạn Đơn, khôi phục CTV…) nhận `409 EVENT_CANCELLED`
 * (Story 7.1), `409 EVENT_LOCKED` hoặc `409 ORGANIZATION_LOCKED` (Story 7.4-b): Sự kiện đã bị hủy hay khóa (hoặc BTC bị
 * khóa) ở nơi khác mà trang còn dữ liệu cũ. Tải lại Sự kiện (cùng danh sách và trạng thái bán) để tab đang mở chuyển
 * sang chỉ đọc. Theo dõi ở một chỗ thay vì `onError` của từng trình sửa; banner lỗi của trình sửa vẫn giữ câu của api.
 * Mẫu `subscribe` của `DashboardShell`.
 */
function useReloadWhenFrozen(orgId: string, eventId: string) {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'error') return;
        if (!isFrozenError(event.action.error)) return;
        void queryClient.invalidateQueries({ queryKey: eventQueryKey(orgId, eventId) });
        void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
        void refreshEventSaleStatus(queryClient, orgId);
      }),
    [queryClient, orgId, eventId],
  );
}

/** Người xem của Sự kiện đang mở và thứ họ thấy (`eventViewOf` của contracts). */
export type EventAccess = { viewer: EventViewer; view: EventView };

/**
 * `empty-state` khi người xem mở thẳng một mục của Sự kiện mà họ chưa được cấp quyền (Story 10.4): một câu, một nút về
 * tab đầu tiên có quyền; không có tab nào thì "Mở Màn quét" (có quyền Soát vé) hoặc "Mở Cần xử lý" (chỉ có quyền xử lý). Không gọi API
 * của mục bị chặn.
 */
export function EventSectionForbidden({ eventId, view }: { eventId: string; view: EventView }) {
  const organization = useCurrentOrganization();
  // Thành viên: lối vào của chính họ (`eventEntryOf`): tab đầu tiên có quyền, Màn quét khi chỉ Soát vé, trang "Cần xử lý"
  // khi chỉ có quyền xử lý. Owner luôn có tab.
  const membership = assignedEventOf(organization, eventId);
  const entry = membership ? eventEntryOf(membership) : null;
  let action: { href: string; label: string };
  if (entry?.kind === 'scan') {
    action = { href: eventEntryPath(entry), label: 'Mở Màn quét' };
  } else if (entry?.kind === 'review-queue') {
    action = { href: eventEntryPath(entry), label: 'Mở Cần xử lý' };
  } else if (view.firstTab) {
    action = { href: eventTabPath(organization.id, eventId, view.firstTab), label: `Về ${EVENT_TAB_LABELS[view.firstTab]}` };
  } else {
    action = { href: organizationDashboardPath(organization.id), label: 'Về danh sách Sự kiện' };
  }
  return (
    <EmptyState
      icon={Lock}
      title="Bạn chưa được cấp quyền cho mục này."
      description="Liên hệ BTC của Sự kiện."
      className="rounded-xl bg-card px-card-padding shadow-card"
      action={
        <Button asChild variant="secondary">
          <Link href={action.href} data-slot="event-forbidden-back">
            {action.label}
          </Link>
        </Button>
      }
    />
  );
}

/**
 * Tải một Sự kiện của BTC đang mở rồi render `children(event, access)`. Đang tải → skeleton; id lạ hoặc của BTC khác
 * (`EVENT_NOT_FOUND`) → `empty-state` kèm link về danh sách; lỗi khác → banner "Thử lại". Mutation trong trang nhận
 * `409 EVENT_CANCELLED`, `EVENT_LOCKED` hoặc `ORGANIZATION_LOCKED` → tải lại Sự kiện (`useReloadWhenFrozen`).
 *
 * Thành viên Sự kiện (Story 10.4): Sự kiện không được giao → cùng trang "Không tìm thấy Sự kiện" mà không gọi API (với
 * họ Sự kiện đó như không tồn tại). `section`: mục của trang (tab đang mở, hoặc khối như trình thiết lập) mà người xem
 * cần có quyền; thiếu quyền → `empty-state` chưa được cấp quyền, không render `children`. Người không gọi được route đọc
 * chung của dashboard (chỉ Soát vé) thì không tải Sự kiện: tên lấy từ memberships.
 */
export function EventGate({
  eventId,
  allowed = () => true,
  tabs,
  children,
}: {
  eventId: string;
  /** Người xem có quyền với mục đang mở không (mặc định: có). */
  allowed?: (view: EventView) => boolean;
  /** Thanh tab hiện cùng `empty-state` chưa được cấp quyền (khung tab của Sự kiện). */
  tabs?: (view: EventView) => ReactNode;
  children: (event: EventDetail, access: EventAccess) => ReactNode;
}) {
  const organization = useCurrentOrganization();
  const access = useEventView(eventId);
  // Mục nào của dashboard cũng cần đọc được Sự kiện (`view.dashboard`); người chỉ Soát vé không có mục nào.
  const permitted = access !== null && access.view.dashboard && allowed(access.view);
  const event = useQuery({
    queryKey: eventQueryKey(organization.id, eventId),
    queryFn: ({ signal }) => fetchEvent(organization.id, eventId, signal),
    // Không được giao: không gọi gì. Thiếu quyền với mục đang mở: vẫn tải Sự kiện (tên ở tiêu đề) khi route đọc chung
    // cho phép.
    enabled: access !== null && access.view.dashboard,
  });
  useReloadWhenFrozen(organization.id, eventId);

  const notFound = (
    <div className="flex flex-col gap-section pt-2">
      <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Sự kiện' }])} title="Sự kiện" />
      <EventNotFound backHref={organizationDashboardPath(organization.id)} />
    </div>
  );
  if (access === null) return notFound;

  if (!permitted) {
    // Tên Sự kiện: bản đã tải, không thì từ memberships (người chỉ Soát vé không tải được Sự kiện).
    const name = event.data?.name ?? assignedEventOf(organization, eventId)?.eventName ?? 'Sự kiện';
    if (hasErrorCode(event.error, ErrorCode.EVENT_NOT_FOUND)) return notFound;
    return (
      <div className="flex min-w-0 flex-col gap-section pt-2">
        <PageHeading
          breadcrumb={organizationCrumbs(organization, [eventsCrumb(organization), { label: name }])}
          title={name}
        />
        {tabs?.(access.view)}
        <EventSectionForbidden eventId={eventId} view={access.view} />
      </div>
    );
  }

  if (event.data) return children(event.data, access);
  if (!event.isError || handledElsewhere(event.error)) return <PageSkeleton />;
  if (hasErrorCode(event.error, ErrorCode.EVENT_NOT_FOUND)) return notFound;
  return (
    <div className="flex flex-col gap-section pt-2">
      <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Sự kiện' }])} title="Sự kiện" />
      <StatusBanner
        tone="danger"
        title="Chưa tải được Sự kiện"
        description={messageOf(event.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void event.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  );
}
