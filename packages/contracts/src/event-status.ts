import { z } from 'zod';

/*
 * Tách khỏi `event.ts` để `organizer/organization.ts` (`EventMembership.status`) đọc được mà không tạo vòng import
 * (`event.ts` đã import `organizer.ts`). Người dùng vẫn import từ `event.ts` hoặc gói `@tickee/contracts`.
 */

/** Trạng thái Sự kiện (`draft` → `published` ↔ `hidden`; `published`/`hidden` → `cancelled`). Story 2.7 chỉ ghi `draft`. */
export const EventStatus = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  HIDDEN: 'hidden',
  CANCELLED: 'cancelled',
} as const;
export type EventStatus = (typeof EventStatus)[keyof typeof EventStatus];
export const eventStatusSchema = z.enum(EventStatus);
