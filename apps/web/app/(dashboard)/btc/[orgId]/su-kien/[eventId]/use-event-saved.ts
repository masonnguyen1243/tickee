'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { EventDetail } from '@tickee/contracts';

import { eventQueryKey, eventsQueryKey } from '@/lib/event/api';
import { refreshEventSaleStatus } from '@/lib/event/sale-status';

/** Trạng thái hoặc mốc kết thúc của Sự kiện đổi: nhãn dự phòng theo Sự kiện mới đúng hơn dòng trạng thái bán cũ. */
const saleFieldsChanged = (before: EventDetail | undefined, after: EventDetail) =>
  !before ||
  before.status !== after.status ||
  before.endedManuallyAt !== after.endedManuallyAt ||
  before.effectiveEndAt !== after.effectiveEndAt;

/**
 * Cập nhật cache sau khi Sự kiện đổi ở tab Cài đặt (chi tiết + danh sách + trạng thái bán của badge dashboard, Story
 * 4.2-c). Chỉ bỏ dòng trạng thái bán cũ của Sự kiện khi trạng thái hoặc mốc kết thúc đổi (sửa tên, địa điểm của Sự kiện
 * đang "Tạm ngừng bán" không làm badge nháy "Đang mở bán"). `reload`: trạng thái ở server đã đổi (409), tải lại tất cả.
 */
export function useEventSaved(orgId: string) {
  const queryClient = useQueryClient();
  return {
    saved: (event: EventDetail) => {
      const before = queryClient.getQueryData<EventDetail>(eventQueryKey(orgId, event.id));
      queryClient.setQueryData(eventQueryKey(orgId, event.id), event);
      void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
      void refreshEventSaleStatus(queryClient, orgId, saleFieldsChanged(before, event) ? event.id : undefined);
    },
    reload: (eventId: string) => {
      void queryClient.invalidateQueries({ queryKey: eventQueryKey(orgId, eventId) });
      void queryClient.invalidateQueries({ queryKey: eventsQueryKey(orgId) });
      void refreshEventSaleStatus(queryClient, orgId);
    },
  };
}
