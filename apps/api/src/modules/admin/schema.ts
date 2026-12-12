import { EVENT_REPORT_REASONS } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../platform/db/index.js';
import { events } from '../event/schema.js';
import { organizations } from '../organizer/schema.js';

/**
 * Trạng thái xử lý của báo cáo: `open` khi tạo; "Đánh dấu đã xử lý" của Quản trị Tingee (Story 7.4) đóng mọi báo cáo `open`
 * của một Sự kiện (`closed`, kèm người đóng và lúc đóng).
 */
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
 * - `closed_at`, `closed_by` (Story 7.4): lúc đóng và Quản trị Tingee đóng (không FK, như `reporter_user_id`); có đúng khi
 *   `closed` (CHECK). Đóng xong thì người cũ báo cáo lại được (unique một phần chỉ xét báo cáo `open`).
 *
 * `tickee_app` chỉ UPDATE được `status`, `closed_at`, `closed_by` (`UPDATE_PROTECTED_COLUMNS`).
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
    closedAt: timestamptz('closed_at'),
    closedBy: uuid('closed_by'),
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
    // Người đóng và lúc đóng có đúng khi `closed` (Story 7.4).
    check(
      'event_reports_closed_check',
      sql`(${t.status} = 'open' AND ${t.closedAt} IS NULL AND ${t.closedBy} IS NULL) OR (${t.status} = 'closed' AND ${t.closedAt} IS NOT NULL AND ${t.closedBy} IS NOT NULL)`,
    ),
    // Mục Báo cáo của Quản trị Tingee (Story 7.4) nhóm và đọc theo Sự kiện.
    index('event_reports_event_id_created_at_idx').on(t.eventId, t.createdAt),
  ],
);

/**
 * Đối tượng và hành động của một dòng nhật ký khóa (`ModerationTarget`, `ModerationAction` của contracts). `cancelled`
 * (Story 7.5): Quản trị Tingee hủy Sự kiện đang bị khóa, chỉ với đối tượng `event`.
 */
export const MODERATION_TARGETS = ['event', 'organization'] as const;
export const MODERATION_ACTIONS = ['locked', 'unlocked', 'cancelled'] as const;

/**
 * Nhật ký khóa/mở khóa Sự kiện và BTC của Quản trị Tingee (Story 7.4, FR-35), và lần Quản trị Tingee hủy Sự kiện đang bị
 * khóa (Story 7.5, `cancelled`): ai, lúc nào, lý do. Audit chỉ giữ id và tên
 * trường (AD-18) nên lý do nằm ở đây. Bảng chỉ-thêm (`APPEND_ONLY_TABLES`: `tickee_app` không UPDATE, DELETE hay
 * TRUNCATE được). `admin` sở hữu (chủ của mục Báo cáo); `flows` ghi qua `appendModerationLog` trong cùng transaction với
 * lệnh khóa. Không route BTC nào đọc bảng này.
 *
 * - `event_id`: Sự kiện bị khóa/mở khóa; `NULL` khi đối tượng là BTC (CHECK khớp `target`).
 * - `organization_id`: BTC bị khóa, hoặc BTC của Sự kiện.
 * - `actor_user_id`: Quản trị Tingee làm; không FK (như `events.locked_by`).
 */
export const moderationLog = pgTable(
  'moderation_log',
  {
    id: id(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),
    eventId: uuid('event_id').references(() => events.id),
    target: text('target', { enum: MODERATION_TARGETS }).notNull(),
    action: text('action', { enum: MODERATION_ACTIONS }).notNull(),
    reason: text('reason').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('moderation_log_target_check', sql`${t.target} IN ('event', 'organization')`),
    check('moderation_log_action_check', sql`${t.action} IN ('locked', 'unlocked', 'cancelled')`),
    // Story 7.5: hủy chỉ áp cho Sự kiện.
    check('moderation_log_cancelled_target_check', sql`${t.action} <> 'cancelled' OR ${t.target} = 'event'`),
    check(
      'moderation_log_target_event_check',
      sql`(${t.target} = 'event' AND ${t.eventId} IS NOT NULL) OR (${t.target} = 'organization' AND ${t.eventId} IS NULL)`,
    ),
    index('moderation_log_event_id_created_at_idx').on(t.eventId, t.createdAt),
    index('moderation_log_organization_id_created_at_idx').on(t.organizationId, t.createdAt),
  ],
);
