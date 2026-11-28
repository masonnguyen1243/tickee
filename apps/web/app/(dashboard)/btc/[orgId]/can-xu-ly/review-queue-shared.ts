import type { ReviewQueueItem } from '@tickee/contracts';

import { navSection } from '@/lib/organizer/nav';

export const { label: PAGE_TITLE } = navSection('review-queue');

/** Mở `Sheet` của một mục; `opener` nhận lại focus khi `Sheet` đóng. */
export type OpenItem = (item: ReviewQueueItem, opener: HTMLElement | null) => void;
