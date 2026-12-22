'use client';

import { formatEventDateTime, type EventMembership } from '@tickee/contracts';
import { CalendarDays, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useId } from 'react';

import { StatusBadge } from '@/components/tickee/status-badge';
import { permissionSummary } from '@/lib/organizer/event-members-view';
import { assignedEventPath, sortAssignedEvents } from '@/lib/organizer/viewer';

import { assignedEventBadge } from './[orgId]/su-kien/event-status';

/**
 * Một Sự kiện được giao (Story 10.4): chạm cả hàng vào Sự kiện (tab đầu tiên có quyền, hoặc Màn quét khi chỉ Soát vé).
 * Tên, giờ bắt đầu, trạng thái và bộ quyền lấy từ memberships, không gọi thêm API.
 */
function AssignedEventCard({ event }: { event: EventMembership }) {
  const badge = assignedEventBadge(event);
  return (
    <li>
      <Link
        href={assignedEventPath(event)}
        data-slot="assigned-event-card"
        className="flex min-w-0 items-center gap-3 rounded-xl bg-card p-card-padding shadow-card transition-[filter] active:brightness-95"
      >
        <span
          aria-hidden="true"
          className="hidden size-14 shrink-0 items-center justify-center rounded-sm bg-muted sm:flex"
        >
          <CalendarDays strokeWidth={1.5} className="size-6 text-muted-foreground" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span data-slot="assigned-event-name" className="text-h3 wrap-break-word">
            {event.eventName}
          </span>
          <span
            className={
              (event.status === 'published' || event.status === 'hidden') && !event.ended
                ? 'text-body-sm text-brand-text tabular-nums'
                : 'text-body-sm text-muted-foreground tabular-nums'
            }
          >
            {formatEventDateTime(event.startsAt)}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
            <span data-slot="assigned-event-permissions" className="min-w-0 text-body-sm text-muted-foreground wrap-break-word">
              {permissionSummary(event.permissions).join(' · ')}
            </span>
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

/** Nhóm Sự kiện được giao theo BTC sở hữu, giữ thứ tự đã sắp (BTC theo Sự kiện đầu tiên của nó). */
function byOrganization(events: readonly EventMembership[]): { id: string; name: string; events: EventMembership[] }[] {
  const groups = new Map<string, { id: string; name: string; events: EventMembership[] }>();
  for (const event of events) {
    const group = groups.get(event.organizationId) ?? { id: event.organizationId, name: event.organizationName, events: [] };
    group.events.push(event);
    groups.set(event.organizationId, group);
  }
  return [...groups.values()];
}

/**
 * Danh sách "Sự kiện được giao" (UX-DR34), nhóm theo tên BTC: trang đích `/btc` của người không là Owner (nhiều BTC), và
 * trang `/btc/{orgId}` của Thành viên Sự kiện và trang đích của Tài khoản Thành viên (`grouped` `false`: một BTC, không lặp
 * tên BTC). Thứ tự: đang diễn ra → sắp diễn ra → đã kết thúc (`sortAssignedEvents`, Story 11.1).
 */
export function AssignedEventList({
  events: unsorted,
  grouped = true,
}: {
  events: readonly EventMembership[];
  grouped?: boolean;
}) {
  const ids = useId();
  const events = sortAssignedEvents(unsorted);
  if (!grouped) {
    return (
      <ul className="flex flex-col gap-stack" data-slot="assigned-events">
        {events.map((event) => (
          <AssignedEventCard key={event.eventId} event={event} />
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-section" data-slot="assigned-events">
      {byOrganization(events).map((group) => (
        <section key={group.id} aria-labelledby={`${ids}-${group.id}`} className="flex flex-col gap-stack">
          <h2 id={`${ids}-${group.id}`} data-slot="assigned-events-organization" className="text-title wrap-break-word">
            {group.name}
          </h2>
          <ul className="flex flex-col gap-stack">
            {group.events.map((event) => (
              <AssignedEventCard key={event.eventId} event={event} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
