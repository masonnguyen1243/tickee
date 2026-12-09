'use client';

import type { EventView, EventViewer } from '@tickee/contracts';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { eventViewerOf, eventViewFor, type OrganizationAccess } from '@/lib/organizer/viewer';

/*
 * BTC đang mở trong dashboard và quyền của người xem ở đó (`OrganizationAccess`): Owner (`GET /v1/orgs/:orgId`), hoặc
 * Thành viên Sự kiện với các Sự kiện được giao (`GET /v1/me/memberships`, Story 10.4). `DashboardShell` chỉ render trang
 * con sau khi tải xong, nên mọi trang dưới `/btc/[orgId]` đọc được BTC mà không phải tự xử lý trạng thái tải/lỗi.
 */
const CurrentOrganizationContext = createContext<OrganizationAccess | null>(null);

export function CurrentOrganizationProvider({ value, children }: { value: OrganizationAccess; children: ReactNode }) {
  return <CurrentOrganizationContext.Provider value={value}>{children}</CurrentOrganizationContext.Provider>;
}

export function useCurrentOrganization(): OrganizationAccess {
  const organization = useContext(CurrentOrganizationContext);
  if (!organization) throw new Error('useCurrentOrganization phải nằm trong DashboardShell');
  return organization;
}

/**
 * Người xem của Sự kiện `eventId` ở BTC đang mở và thứ họ thấy (`eventViewOf` của contracts): tab, tab đầu tiên, khối.
 * `null`: thành viên không được giao Sự kiện này (với họ Sự kiện như không tồn tại).
 */
export function useEventView(eventId: string): { viewer: EventViewer; view: EventView } | null {
  const organization = useCurrentOrganization();
  return useMemo(() => {
    const viewer = eventViewerOf(organization, eventId);
    const view = eventViewFor(organization, eventId);
    return viewer === null || view === null ? null : { viewer, view };
  }, [organization, eventId]);
}
