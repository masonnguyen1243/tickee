import type { EventSummary } from '@tickee/contracts';
import { describe, expect, it } from 'vitest';

import { groupEvents } from '@/app/(dashboard)/btc/[orgId]/su-kien/event-groups';

const now = Date.parse('2026-12-14T08:00:00+07:00');
let seq = 0;
const ev = (status: EventSummary['status'], startsAt: string, effectiveEndAt: string): EventSummary => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
  slug: `e${seq}`,
  name: `Sự kiện ${seq}`,
  status,
  startsAt,
  endsAt: startsAt,
  effectiveEndAt,
  imageUrl: null,
  venue: null,
  payoutAccountId: null,
});

describe('groupEvents', () => {
  it('chia Sắp diễn ra · Nháp · Đã kết thúc, bỏ nhóm trống, xếp theo ngày diễn ra', () => {
    const later = ev('published', '2026-12-26T19:00:00+07:00', '2026-12-27T01:00:00+07:00');
    const soon = ev('hidden', '2026-12-15T08:00:00+07:00', '2026-12-15T23:59:59+07:00');
    const draft = ev('draft', '2027-01-10T09:00:00+07:00', '2027-01-10T23:59:59+07:00');
    const oldEnded = ev('published', '2026-11-01T08:00:00+07:00', '2026-11-01T23:59:59+07:00');
    const cancelled = ev('cancelled', '2026-12-20T08:00:00+07:00', '2026-12-20T23:59:59+07:00');
    const groups = groupEvents([later, draft, oldEnded, soon, cancelled], undefined, now);
    expect(groups.map((g) => [g.title, g.events.map((e) => e.id)])).toEqual([
      ['Sắp diễn ra', [soon.id, later.id]],
      ['Nháp', [draft.id]],
      ['Đã kết thúc', [cancelled.id, oldEnded.id]],
    ]);
    expect(groupEvents([draft], undefined, now).map((g) => g.key)).toEqual(['draft']);
  });

  it('api báo `ended` (đồng hồ máy chủ) thì vào Đã kết thúc dù máy khách chưa thấy hết giờ', () => {
    const event = ev('published', '2026-12-14T07:00:00+07:00', '2026-12-14T23:59:59+07:00');
    const sale = new Map([[event.id, { reason: 'ended' as const }]]);
    expect(groupEvents([event], sale, now)[0]?.key).toBe('ended');
    expect(groupEvents([event], undefined, now)[0]?.key).toBe('upcoming');
  });
});
