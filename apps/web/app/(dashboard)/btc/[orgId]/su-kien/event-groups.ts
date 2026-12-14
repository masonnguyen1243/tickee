import type { EventSaleStatus, EventSummary } from '@tickee/contracts';

import { isEventEnded } from './event-status';

export type EventGroupKey = 'upcoming' | 'draft' | 'ended';

export type EventGroup = { key: EventGroupKey; title: string; events: EventSummary[] };

const TITLE: Readonly<Record<EventGroupKey, string>> = {
  upcoming: 'Sắp diễn ra',
  draft: 'Nháp',
  ended: 'Đã kết thúc',
};

const byStart = (a: EventSummary, b: EventSummary) => Date.parse(a.startsAt) - Date.parse(b.startsAt);

/**
 * Nhóm Sự kiện của danh sách BTC (14/12/2026): "Sắp diễn ra" (đã đăng, chưa kết thúc; gồm cả đang Ẩn hay tạm ngừng
 * bán), "Nháp", "Đã kết thúc" (đã kết thúc theo api hoặc máy khách, hoặc đã hủy). Hai nhóm đầu xếp theo ngày diễn ra
 * gần nhất trước, nhóm cuối mới nhất trước. Nhóm trống bị bỏ.
 */
export function groupEvents(
  events: readonly EventSummary[],
  sale: ReadonlyMap<string, Pick<EventSaleStatus, 'reason'>> | undefined,
  now: number = Date.now(),
): EventGroup[] {
  const buckets: Record<EventGroupKey, EventSummary[]> = { upcoming: [], draft: [], ended: [] };
  for (const event of events) {
    if (event.status === 'draft') buckets.draft.push(event);
    else if (event.status === 'cancelled' || sale?.get(event.id)?.reason === 'ended' || isEventEnded(event, now)) {
      buckets.ended.push(event);
    } else buckets.upcoming.push(event);
  }
  buckets.upcoming.sort(byStart);
  buckets.draft.sort(byStart);
  buckets.ended.sort((a, b) => byStart(b, a));
  return (['upcoming', 'draft', 'ended'] as const)
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, title: TITLE[key], events: buckets[key] }));
}
