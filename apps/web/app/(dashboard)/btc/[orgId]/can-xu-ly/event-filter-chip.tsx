'use client';

import { reviewQueuePath } from '@tickee/contracts';
import Link from 'next/link';

import { eventFilterLabel } from '@/lib/reporting/review-queue';

/** Chip "Sự kiện: {tên} · Bỏ lọc" khi trang đang lọc theo một Sự kiện. */
export function EventFilterChip({ orgId, name }: { orgId: string; name: string }) {
  return (
    <p
      data-slot="review-filter-chip"
      className="flex max-w-full flex-wrap items-center gap-x-2 self-start rounded-full bg-secondary px-3 py-1.5 text-label text-secondary-foreground"
    >
      <span className="min-w-0 wrap-break-word">{eventFilterLabel(name)}</span>
      <span aria-hidden="true">·</span>
      <Link href={reviewQueuePath(orgId)} className="font-bold text-brand-text underline-offset-4 hover:underline">
        Bỏ lọc
      </Link>
    </p>
  );
}
