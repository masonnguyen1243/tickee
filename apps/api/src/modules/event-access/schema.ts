import { EventPermission } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../platform/db/index.js';
import { events } from '../event/schema.js';

/** Danh sách quyền cấp Sự kiện dạng `ARRAY['…', …]::text[]` cho CHECK (giá trị từ contracts, không có ký tự cần escape). */
const EVENT_PERMISSION_ARRAY = sql.raw(
  `ARRAY[${Object.values(EventPermission)
    .map((permission) => `'${permission}'`)
    .join(', ')}]::text[]`,
);

/**
 * Thành viên Sự kiện (Story 10.1, AD-30): nguồn duy nhất về quyền của một người không phải Owner ở một Sự kiện. Một dòng
 * mỗi `(event_id, user_id)`; `permissions` khác rỗng và chỉ gồm quyền cấp Sự kiện (CHECK); `created_at` = lúc vào.
 * `status`: `active` có đúng tập quyền đó ở đúng Sự kiện này; `revoked` đã bị thu hồi (`revoked_by`, `revoked_at`), dòng
 * giữ lại; chỉ "Khôi phục" hay gán lại đưa về `active`. Dòng chỉ sinh ra bằng cách gán Tài khoản Thành viên (Story
 * 11.3, kèm `assigned_by`); migration 0063 (Story 11.5) xóa mọi dòng của người không phải Tài khoản Thành viên. Chỉ
 * `permissions`, `status`, `revoked_by`, `revoked_at` được UPDATE (`UPDATE_PROTECTED_COLUMNS`).
 *
 * `organization_id` (BTC sở hữu Sự kiện) không có FK: `event-access` không phụ thuộc `organizer` (module-graph, AD-10).
 * `user_id`, `revoked_by` không có FK (dòng chép từ bảng CTV cũ không bảo đảm tài khoản còn). FK tới
 * `events`.
 */
export const eventMembers = pgTable(
  'event_members',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    userId: uuid('user_id').notNull(),
    permissions: text('permissions').array().notNull(),
    status: text('status', { enum: ['active', 'revoked'] }).notNull(),
    revokedBy: uuid('revoked_by'),
    revokedAt: timestamptz('revoked_at'),
    createdAt: createdAt(),
    /** Người gán Tài khoản Thành viên vào Sự kiện (Story 11.3); `null` ở dòng có trước Story 11.3. Không FK. */
    assignedBy: uuid('assigned_by'),
  },
  (t) => [
    uniqueIndex('event_members_event_id_user_id_key').on(t.eventId, t.userId),
    // Guard nhánh BTC và `GET /v1/me/memberships` đọc theo người.
    index('event_members_user_id_organization_id_idx').on(t.userId, t.organizationId),
    // Danh sách thành viên của một Sự kiện đọc theo BTC và Sự kiện.
    index('event_members_organization_id_event_id_idx').on(t.organizationId, t.eventId),
    check('event_members_status_check', sql`${t.status} IN ('active', 'revoked')`),
    check(
      'event_members_permissions_check',
      sql`cardinality(${t.permissions}) > 0 AND ${t.permissions} <@ ${EVENT_PERMISSION_ARRAY}`,
    ),
    // Dòng `active` không mang dấu thu hồi (khôi phục xóa `revoked_*`, lịch sử ở audit); dòng `revoked`
    // luôn có người và lúc thu hồi.
    check(
      'event_members_revoked_check',
      sql`(${t.status} = 'active' AND ${t.revokedAt} IS NULL AND ${t.revokedBy} IS NULL) OR (${t.status} = 'revoked' AND ${t.revokedAt} IS NOT NULL AND ${t.revokedBy} IS NOT NULL)`,
    ),
  ],
);
