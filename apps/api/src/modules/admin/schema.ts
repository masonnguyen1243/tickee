import { EVENT_REPORT_REASONS } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../../platform/db/index.js';
import { events } from '../event/schema.js';
import { organizations } from '../organizer/schema.js';

/** Trạng thái xử lý của báo cáo: `open` khi tạo; Story 7.4 đóng (`closed`) và chốt thêm trạng thái nếu cần. */
export const EVENT_REPORT_STATUSES = ['open', 'closed'] as const;
export type EventReportStatus = (typeof EVENT_REPORT_STATUSES)[number];

/**
 * Báo cáo Sự kiện của Người mua (Story 7.3, FR-35). Mỗi lần gửi tạo được báo cáo đúng một dòng, nên bảng cũng là nhật
 * ký lần thử của bộ giới hạn tốc độ (`EVENT_REPORT_RATE_LIMITS`, theo `reporter_user_id` và `reporter_ip_hmac`): không có
 * bảng đếm hay job dọn riêng. Chỉ Quản trị Tingee đọc (Story 7.4): không route BTC nào đọc bảng này, BTC không bao giờ
 * thấy người báo cáo hay nội dung.
 *
 * - `organization_id`: BTC của Sự kiện lúc báo cáo (Story 7.4 nhóm, khóa BTC).
 * - `reporter_user_id`: tài khoản gửi; không FK (`admin` không phụ thuộc `identity`, AD-10).
 * - `reporter_ip_hmac`: HMAC của IP (khóa HKDF nhãn `admin.event-reports` từ `BETTER_AUTH_SECRET`); không lưu IP thô.
 * - `description`: mô tả tự do, có thể `null`; PII (`PII_COLUMNS.admin`), không bao giờ vào log hay audit.
 * - Unique một phần `(event_id, reporter_user_id) WHERE status = 'open'`: mỗi người tối đa một báo cáo mở mỗi Sự kiện.
 *
 * `tickee_app` chỉ UPDATE được `status` (`UPDATE_PROTECTED_COLUMNS`).
 */
export const eventReports = pgTable(
  'event_reports',
  {
    id: id(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    reporterUserId: uuid('reporter_user_id').notNull(),
    reporterIpHmac: text('reporter_ip_hmac').notNull(),
    reason: text('reason', { enum: EVENT_REPORT_REASONS }).notNull(),
    description: text('description'),
    status: text('status', { enum: EVENT_REPORT_STATUSES }).notNull().default('open'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('event_reports_one_open_per_reporter_event_key')
      .on(t.eventId, t.reporterUserId)
      .where(sql`${t.status} = 'open'`),
    index('event_reports_reporter_user_id_created_at_idx').on(t.reporterUserId, t.createdAt),
    index('event_reports_reporter_ip_hmac_created_at_idx').on(t.reporterIpHmac, t.createdAt),
    check(
      'event_reports_reason_check',
      sql`${t.reason} IN ('scam', 'misleading', 'impersonation', 'prohibited', 'other')`,
    ),
    check('event_reports_status_check', sql`${t.status} IN ('open', 'closed')`),
  ],
);
