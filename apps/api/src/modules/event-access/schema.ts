import { EventPermission } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../platform/db/index.js';
import { events } from '../event/schema.js';

/**
 * Link soát vé chung của một Sự kiện (Story 5.1, AD-30). Token 128 bit chỉ nằm trong response lúc tạo; DB lưu
 * `token_hash` (SHA-256 hex, unique). `expires_at` = min(lúc tạo + 7 ngày, `effective_end_at` lúc tạo); đọc ra thì lấy
 * min với `effective_end_at` hiện tại (Kết thúc sớm sau khi tạo). Mỗi Sự kiện tối đa một link chưa thu hồi (unique index
 * một phần): "Tạo link mới" đặt `revoked_at` cho link cũ rồi INSERT, cùng transaction và sau khi khóa dòng `events`.
 * Chỉ `revoked_at` được UPDATE (`UPDATE_PROTECTED_COLUMNS`).
 *
 * `organization_id` không có FK: `event-access` không phụ thuộc `organizer` (module-graph, AD-10). FK tới `events`
 * (`event-access → event`).
 */
export const checkerInvites = pgTable(
  'checker_invites',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    revokedAt: timestamptz('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('checker_invites_token_hash_key').on(t.tokenHash),
    uniqueIndex('checker_invites_one_active_per_event_key').on(t.eventId).where(sql`${t.revokedAt} IS NULL`),
    index('checker_invites_event_id_idx').on(t.eventId),
    check('checker_invites_token_hash_check', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/** Danh sách quyền cấp Sự kiện dạng `ARRAY['…', …]::text[]` cho CHECK (giá trị từ contracts, không có ký tự cần escape). */
const EVENT_PERMISSION_ARRAY = sql.raw(
  `ARRAY[${Object.values(EventPermission)
    .map((permission) => `'${permission}'`)
    .join(', ')}]::text[]`,
);

/**
 * Lời mời vào một Sự kiện qua email (Story 10.2, AD-30). Owner mời một email với một tập quyền; người nhận phải đăng nhập
 * bằng tài khoản có đúng email đó. `token_hash` (SHA-256 hex, unique) `NULL` cho tới khi worker sinh token lúc gửi email
 * (token thô chỉ nằm trong email); `email_sent_at` = lúc gửi xong. `expires_at` = lúc mời + 7 ngày (đồng hồ DB). Lời
 * mời "đang chờ" = chưa nhận (`accepted_at`) và chưa thu hồi (`revoked_at`); mỗi `(event_id, email)` tối đa một lời mời
 * đang chờ (unique index một phần): mời lại thì lời mời trước bị thu hồi trong cùng transaction. `accepted_by`: tài khoản
 * đã nhận. Chỉ `token_hash`, `email_sent_at`, `accepted_at`, `accepted_by`, `revoked_at` được UPDATE
 * (`UPDATE_PROTECTED_COLUMNS`).
 *
 * `organization_id`, `invited_by`, `accepted_by` không có FK (như `event_members`). FK tới `events`.
 */
export const eventInvitations = pgTable(
  'event_invitations',
  {
    id: id(),
    organizationId: uuid('organization_id').notNull(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    email: text('email').notNull(),
    permissions: text('permissions').array().notNull(),
    tokenHash: text('token_hash'),
    expiresAt: timestamptz('expires_at').notNull(),
    emailSentAt: timestamptz('email_sent_at'),
    acceptedAt: timestamptz('accepted_at'),
    acceptedBy: uuid('accepted_by'),
    revokedAt: timestamptz('revoked_at'),
    invitedBy: uuid('invited_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('event_invitations_token_hash_key').on(t.tokenHash),
    uniqueIndex('event_invitations_one_pending_per_email_key')
      .on(t.eventId, t.email)
      .where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    // Hạn mức 24 giờ và danh sách lời mời đang chờ đọc theo Sự kiện.
    index('event_invitations_event_id_created_at_idx').on(t.eventId, t.createdAt),
    check('event_invitations_token_hash_check', sql`${t.tokenHash} IS NULL OR ${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'event_invitations_permissions_check',
      sql`cardinality(${t.permissions}) > 0 AND ${t.permissions} <@ ${EVENT_PERMISSION_ARRAY}`,
    ),
    // Đã nhận thì có người nhận; một lời mời không vừa đã nhận vừa bị thu hồi.
    check(
      'event_invitations_accepted_check',
      sql`(${t.acceptedAt} IS NULL) = (${t.acceptedBy} IS NULL) AND NOT (${t.acceptedAt} IS NOT NULL AND ${t.revokedAt} IS NOT NULL)`,
    ),
  ],
);

/**
 * Thành viên Sự kiện (Story 10.1, AD-30): nguồn duy nhất về quyền của một người không phải Owner ở một Sự kiện. Một dòng
 * mỗi `(event_id, user_id)`; `permissions` khác rỗng và chỉ gồm quyền cấp Sự kiện (CHECK); `created_at` = lúc vào.
 * `status`: `active` có đúng tập quyền đó ở đúng Sự kiện này; `revoked` đã bị thu hồi (`revoked_by`, `revoked_at`), dòng
 * giữ lại và không tự kích hoạt bằng lời mời hay link nào. `invited_via`: vào bằng lời mời email (`email`),
 * link soát vé chung (`link`) hay được gán Tài khoản Thành viên (`assigned`, Story 11.3, kèm `assigned_by`); `invited_by`:
 * người mời (lời mời email), `null` với link và gán. Chỉ `permissions`, `status`, `revoked_by`, `revoked_at` được UPDATE
 * (`UPDATE_PROTECTED_COLUMNS`).
 *
 * `organization_id` (BTC sở hữu Sự kiện) không có FK: `event-access` không phụ thuộc `organizer` (module-graph, AD-10).
 * `user_id`, `invited_by`, `revoked_by` không có FK (dòng chép từ bảng CTV cũ không bảo đảm tài khoản còn). FK tới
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
    invitedVia: text('invited_via', { enum: ['email', 'link', 'assigned'] }).notNull(),
    invitedBy: uuid('invited_by'),
    revokedBy: uuid('revoked_by'),
    revokedAt: timestamptz('revoked_at'),
    createdAt: createdAt(),
    /** Người gán Tài khoản Thành viên vào Sự kiện (Story 11.3); `null` ở dòng vào bằng lời mời hay link. Không FK. */
    assignedBy: uuid('assigned_by'),
  },
  (t) => [
    uniqueIndex('event_members_event_id_user_id_key').on(t.eventId, t.userId),
    // Guard nhánh BTC và `GET /v1/me/memberships` đọc theo người.
    index('event_members_user_id_organization_id_idx').on(t.userId, t.organizationId),
    // Bảng "ai đang ở Sự kiện nào" của BTC (Story 10.5-c) đọc mọi dòng của một BTC theo Sự kiện.
    index('event_members_organization_id_event_id_idx').on(t.organizationId, t.eventId),
    check('event_members_status_check', sql`${t.status} IN ('active', 'revoked')`),
    check('event_members_invited_via_check', sql`${t.invitedVia} IN ('email', 'link', 'assigned')`),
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
