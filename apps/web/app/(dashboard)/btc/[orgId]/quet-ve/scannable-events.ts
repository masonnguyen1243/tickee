import { EventPermission, type EventMembership, type EventSummary } from '@tickee/contracts';

import { isEventEnded } from '../su-kien/event-status';

/**
 * Sự kiện còn quét được: đã đăng (`published`/`hidden`) và chưa kết thúc, giờ bắt đầu gần bây giờ nhất trước (Sự kiện
 * đang diễn ra hay sắp diễn ra lên đầu). Hòa thì theo tên.
 */
export function scannableEvents(events: readonly EventSummary[], now: number = Date.now()): EventSummary[] {
  const distance = (event: EventSummary) => Math.abs(new Date(event.startsAt).getTime() - now);
  return events
    .filter((event) => (event.status === 'published' || event.status === 'hidden') && !isEventEnded(event, now))
    .sort((a, b) => distance(a) - distance(b) || a.name.localeCompare(b.name, 'vi'));
}

/** Một Sự kiện trong danh sách chọn của tab "Quét vé". */
export type ScannableEvent = Pick<EventSummary, 'id' | 'name' | 'startsAt'>;

/**
 * Sự kiện được giao còn quét được của Thành viên Sự kiện (Story 10.4), từ memberships (không gọi API danh sách Sự kiện:
 * người chỉ Soát vé không có quyền gọi): có quyền Soát vé, đã đăng (`published`/`hidden`) và chưa kết thúc (`ended` do
 * api tính theo đồng hồ của nó). Cùng thứ tự với `scannableEvents`.
 */
export function scannableAssignedEvents(events: readonly EventMembership[], now: number = Date.now()): ScannableEvent[] {
  const distance = (event: ScannableEvent) => Math.abs(new Date(event.startsAt).getTime() - now);
  return events
    .filter(
      (event) =>
        event.permissions.includes(EventPermission.CHECKIN_SCAN) &&
        (event.status === 'published' || event.status === 'hidden') &&
        !event.ended,
    )
    .map((event) => ({ id: event.eventId, name: event.eventName, startsAt: event.startsAt }))
    .sort((a, b) => distance(a) - distance(b) || a.name.localeCompare(b.name, 'vi'));
}
