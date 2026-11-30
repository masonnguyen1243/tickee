'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorCode, organizationDashboardPath, type EventDetail } from '@tickee/contracts';
import { CalendarX } from 'lucide-react';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';
import { eventQueryKey, eventsQueryKey, fetchEvent } from '@/lib/event/api';
import { isFrozenError } from '@/lib/event/lock';
import { refreshEventSaleStatus } from '@/lib/event/sale-status';

function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-section pt-2">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-14 w-2/3 animate-pulse rounded-md bg-muted" />
      <div aria-hidden="true" className="h-48 animate-pulse rounded-lg bg-muted" />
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

/**
 * Tải một Sự kiện của BTC đang mở rồi render `children(event)`. Đang tải → skeleton; id lạ hoặc của BTC khác
 * (`EVENT_NOT_FOUND`) → `empty-state` kèm link về danh sách; lỗi khác → banner "Thử lại". Mutation trong trang nhận
 * `409 EVENT_CANCELLED`, `EVENT_LOCKED` hoặc `ORGANIZATION_LOCKED` → tải lại Sự kiện (`useReloadWhenFrozen`).
 */
export function EventGate({ eventId, children }: { eventId: string; children: (event: EventDetail) => ReactNode }) {
  const organization = useCurrentOrganization();
  const event = useQuery({
    queryKey: eventQueryKey(organization.id, eventId),
    queryFn: ({ signal }) => fetchEvent(organization.id, eventId, signal),
  });
  useReloadWhenFrozen(organization.id, eventId);

  if (event.data) return children(event.data);
  if (!event.isError || handledElsewhere(event.error)) return <PageSkeleton />;
  if (hasErrorCode(event.error, ErrorCode.EVENT_NOT_FOUND)) {
    return (
      <div className="flex flex-col gap-section pt-2">
        <PageHeading eyebrow={organization.name} title="Sự kiện" />
        <EmptyState
          icon={CalendarX}
          title="Không tìm thấy Sự kiện này."
          description="Sự kiện không tồn tại hoặc không thuộc BTC này."
          className="rounded-lg bg-card px-card-padding shadow-card"
          action={
            <Button asChild variant="primary-on-light">
              <Link href={organizationDashboardPath(organization.id)}>Về danh sách Sự kiện</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-section pt-2">
      <PageHeading eyebrow={organization.name} title="Sự kiện" />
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
