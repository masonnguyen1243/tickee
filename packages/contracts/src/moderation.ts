import { z } from 'zod';

import { EventStatus, eventStatusSchema } from './event.js';
import { eventReportReasonSchema } from './event-reports.js';

// ---------------------------------------------------------------------------------------------------------------
// Quản trị Tingee: mục Báo cáo, khóa và mở khóa Sự kiện hoặc BTC (Story 7.4, FR-35, R-1, AD-27)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Khóa là trục riêng (`locked_at`, `locked_by`, `lock_reason` trên `events` và `organizations`), không bao giờ đổi
 * `status`. Khóa chỉ chặn bán (`ordering.sellability` trả `locked`, tạo Đơn → `409 NOT_ON_SALE {reason: 'locked'}`) và
 * "đóng băng" mọi lệnh ghi của BTC lên Sự kiện (`409 EVENT_LOCKED` / `409 ORGANIZATION_LOCKED`). Đơn `pending` vẫn được
 * trả tiền và phát Vé; Vé đã phát vẫn hợp lệ. Khóa BTC và khóa Sự kiện độc lập: mở khóa BTC không xóa khóa Sự kiện nào.
 * Mọi route dưới đây chỉ cho Quản trị Tingee (`/v1/admin/*`: cờ `platform_admin`, giới hạn IP).
 */

/** Lý do khóa và mở khóa (sau `trim`) dài ít nhất chừng này ký tự. */
export const LOCK_REASON_MIN = 5;
/** Lý do khóa và mở khóa (sau `trim`) dài tối đa chừng này ký tự. */
export const LOCK_REASON_MAX = 500;

/**
 * Body của khóa và mở khóa (`POST /v1/admin/events/:eventId/lock|unlock`, `POST /v1/admin/organizations/:orgId/lock|unlock`,
 * header `Idempotency-Key` bắt buộc, không lưu): lý do bắt buộc ở cả hai chiều, bỏ khoảng trắng hai đầu,
 * `LOCK_REASON_MIN`–`LOCK_REASON_MAX` ký tự. Sai → `400 VALIDATION_FAILED`.
 */
export const LockRequest = z.object({ reason: z.string().trim().min(LOCK_REASON_MIN).max(LOCK_REASON_MAX) });
export type LockRequest = z.input<typeof LockRequest>;

/** Khóa đang có của một Sự kiện hay một BTC: lúc khóa và lý do khóa (chỉ Quản trị Tingee và Owner/Thành viên Sự kiện có quyền qua `notices`). */
export const LockState = z.object({
  lockedAt: z.iso.datetime(),
  reason: z.string(),
});
export type LockState = z.infer<typeof LockState>;

/** Đối tượng bị khóa. */
export const ModerationTarget = {
  EVENT: 'event',
  ORGANIZATION: 'organization',
} as const;
export type ModerationTarget = (typeof ModerationTarget)[keyof typeof ModerationTarget];
export const moderationTargetSchema = z.enum(ModerationTarget);

/**
 * Hành động của một dòng nhật ký khóa: khóa, mở khóa (Story 7.4), hoặc Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5,
 * chỉ đối tượng `event`).
 */
export const ModerationAction = {
  LOCKED: 'locked',
  UNLOCKED: 'unlocked',
  CANCELLED: 'cancelled',
} as const;
export type ModerationAction = (typeof ModerationAction)[keyof typeof ModerationAction];
export const moderationActionSchema = z.enum(ModerationAction);

/**
 * Phản hồi `200` của khóa và mở khóa: trạng thái khóa hiện tại của đối tượng (`lock` `null` = không bị khóa). Gửi lại
 * đúng thao tác khi đối tượng đã ở kết quả đó cũng trả trạng thái hiện tại: không ghi thêm nhật ký hay audit, khóa lặp
 * giữ nguyên lý do cũ.
 */
export const LockStatus = z.object({
  target: moderationTargetSchema,
  id: z.uuid(),
  lock: LockState.nullable(),
});
export type LockStatus = z.infer<typeof LockStatus>;

/**
 * Một dòng nhật ký khóa/mở khóa và hủy Sự kiện (bảng append-only `moderation_log` của `admin`; audit chỉ giữ id và tên
 * trường, AD-18): ai làm (email Quản trị Tingee; `null` khi tài khoản không còn email), lúc nào, lý do.
 */
export const ModerationLogEntry = z.object({
  id: z.uuid(),
  target: moderationTargetSchema,
  action: moderationActionSchema,
  reason: z.string(),
  actorEmail: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type ModerationLogEntry = z.infer<typeof ModerationLogEntry>;

/**
 * Trạng thái xử lý của một nhóm báo cáo (mọi báo cáo của một Sự kiện): `pending` ("Chờ xử lý") khi còn báo cáo `open`,
 * không thì `resolved` ("Đã xử lý"). Khóa/mở khóa không tự đóng báo cáo; báo cáo mới mở lại nhóm.
 */
export const EventReportGroupStatus = {
  PENDING: 'pending',
  RESOLVED: 'resolved',
} as const;
export type EventReportGroupStatus = (typeof EventReportGroupStatus)[keyof typeof EventReportGroupStatus];
export const eventReportGroupStatusSchema = z.enum(EventReportGroupStatus);

/** Bộ lọc danh sách nhóm: `pending` (mặc định, nhóm còn báo cáo `open`) hoặc `all`. */
export const EventReportGroupFilter = {
  PENDING: 'pending',
  ALL: 'all',
} as const;
export type EventReportGroupFilter = (typeof EventReportGroupFilter)[keyof typeof EventReportGroupFilter];

/** Query `GET /v1/admin/event-reports?status=pending|all` (thiếu → `pending`; giá trị khác → `400 VALIDATION_FAILED`). */
export const EventReportGroupQuery = z.object({
  status: z.enum(EventReportGroupFilter).default(EventReportGroupFilter.PENDING),
});
export type EventReportGroupQuery = z.input<typeof EventReportGroupQuery>;

/** Số báo cáo của một lý do trong nhóm. */
export const EventReportReasonCount = z.object({
  reason: eventReportReasonSchema,
  count: z.number().int().positive(),
});
export type EventReportReasonCount = z.infer<typeof EventReportReasonCount>;

/** Sự kiện của một nhóm báo cáo (không bao giờ nháp: báo cáo chỉ gửi được cho Sự kiện trang công khai hiện). */
export const ModeratedEvent = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  status: eventStatusSchema,
  /** Khóa Sự kiện; `null` khi không bị khóa. */
  lock: LockState.nullable(),
});
export type ModeratedEvent = z.infer<typeof ModeratedEvent>;

/** BTC của một nhóm báo cáo. */
export const ModeratedOrganization = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Khóa BTC; `null` khi không bị khóa. */
  lock: LockState.nullable(),
});
export type ModeratedOrganization = z.infer<typeof ModeratedOrganization>;

/**
 * Một hàng của mục Báo cáo (nhóm theo Sự kiện): Sự kiện, BTC, tổng số báo cáo, số báo cáo `open`, lý do kèm số lượng
 * (nhiều trước, cùng số thì theo thứ tự danh mục `EVENT_REPORT_REASONS`), báo cáo mới nhất, khóa Sự kiện/BTC, trạng thái
 * xử lý. Không có người báo cáo hay nội dung báo cáo.
 */
export const EventReportGroup = z.object({
  event: ModeratedEvent,
  organization: ModeratedOrganization,
  reportCount: z.number().int().positive(),
  openCount: z.number().int().nonnegative(),
  reasons: z.array(EventReportReasonCount),
  latestReportAt: z.iso.datetime(),
  status: eventReportGroupStatusSchema,
});
export type EventReportGroup = z.infer<typeof EventReportGroup>;

/**
 * `GET /v1/admin/event-reports?status=pending|all`: nhóm có báo cáo mới nhất trước (rồi id Sự kiện); `[]` khi chưa có.
 * Không phân trang. `cache-control: no-store`.
 */
export const EventReportGroupList = z.array(EventReportGroup);
export type EventReportGroupList = z.infer<typeof EventReportGroupList>;

/** Nhãn nhóm IP của người báo cáo dài chừng này ký tự (đầu `reporter_ip_hmac`): chỉ để nhận ra trùng máy. */
export const REPORTER_IP_LABEL_LENGTH = 6;

/**
 * Một báo cáo ở chi tiết nhóm: lý do, mô tả, lúc gửi, trạng thái (`open`/`closed`), lúc đóng, nhãn nhóm IP ngắn. Không có
 * email, tên hay id của người báo cáo; không có IP.
 */
export const AdminEventReport = z.object({
  id: z.uuid(),
  reason: eventReportReasonSchema,
  description: z.string().nullable(),
  createdAt: z.iso.datetime(),
  status: z.enum(['open', 'closed']),
  closedAt: z.iso.datetime().nullable(),
  reporterIpLabel: z.string().length(REPORTER_IP_LABEL_LENGTH),
});
export type AdminEventReport = z.infer<typeof AdminEventReport>;

/**
 * `GET /v1/admin/event-reports/:eventId`: Sự kiện (kèm khóa), BTC (kèm khóa), trạng thái xử lý, số báo cáo `open`, mọi
 * báo cáo của Sự kiện (mới trước) và nhật ký khóa/mở khóa của cả Sự kiện lẫn BTC (mới trước). Sự kiện nháp hoặc id sai →
 * `404 EVENT_NOT_FOUND`. `cache-control: no-store`.
 */
export const EventReportGroupDetail = z.object({
  event: ModeratedEvent,
  organization: ModeratedOrganization,
  status: eventReportGroupStatusSchema,
  openCount: z.number().int().nonnegative(),
  reports: z.array(AdminEventReport),
  log: z.array(ModerationLogEntry),
});
export type EventReportGroupDetail = z.infer<typeof EventReportGroupDetail>;

/**
 * Phản hồi `200` của "Đánh dấu đã xử lý" (`POST /v1/admin/event-reports/:eventId/close`, `Idempotency-Key` bắt buộc):
 * mọi báo cáo `open` của Sự kiện → `closed` (lưu người đóng, lúc đóng). `closedCount`: số báo cáo lần gọi này đóng (`0`
 * khi không còn báo cáo `open`: trạng thái hiện tại, không ghi gì).
 */
export const EventReportsCloseResult = z.object({
  eventId: z.uuid(),
  status: z.literal(EventReportGroupStatus.RESOLVED),
  closedCount: z.number().int().nonnegative(),
});
export type EventReportsCloseResult = z.infer<typeof EventReportsCloseResult>;

// ---------------------------------------------------------------------------------------------------------------
// Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5, FR-35, R-1, AD-27)
// ---------------------------------------------------------------------------------------------------------------

/*
 * Quản trị Tingee hủy Sự kiện lừa đảo khi Sự kiện hoặc BTC của nó đang bị khóa (Story 7.4), bằng đúng luồng hủy của BTC
 * (Story 7.1): Sự kiện → `cancelled`, Đơn và Vé như 7.1 (Vé quét ra `invalid CANCELLED`), Người mua nhận email hủy nói
 * Tingee đã hủy kèm cách đòi lại tiền, Đơn vào danh sách hoàn tiền. Khóa giữ nguyên; không hoàn tác. Không có trạng thái
 * "vô hiệu Vé" riêng. Mọi route dưới đây chỉ cho Quản trị Tingee (`/v1/admin/*`: cờ `platform_admin`, giới hạn IP).
 */

/**
 * Body của lệnh hủy (`POST /v1/admin/events/:eventId/cancel`, header `Idempotency-Key` bắt buộc, không lưu, kiểm trước
 * body): lý do bắt buộc, cùng luật với khóa (`LockRequest`: bỏ khoảng trắng hai đầu, `LOCK_REASON_MIN`–`LOCK_REASON_MAX`
 * ký tự). Sai → `400 VALIDATION_FAILED`. Lý do ghi ở nhật ký khóa (`moderation_log`, hành động `cancelled`).
 */
export const LockedEventCancelRequest = LockRequest;
export type LockedEventCancelRequest = LockRequest;

/**
 * Phản hồi `200` của lệnh hủy: Sự kiện sau khi hủy (`status` `cancelled`, khóa giữ nguyên). Lỗi theo thứ tự kiểm: Sự kiện
 * nháp, lạ hay id sai → `404 EVENT_NOT_FOUND`; đã hủy (kể cả gọi lặp) → `409 EVENT_STATUS_CONFLICT`; cả Sự kiện lẫn BTC
 * đều không bị khóa → `409 EVENT_NOT_LOCKED`. Không có lỗi nào ghi gì.
 */
export const LockedEventCancelResult = ModeratedEvent.extend({ status: z.literal(EventStatus.CANCELLED) });
export type LockedEventCancelResult = z.infer<typeof LockedEventCancelResult>;

/**
 * Trạng thái của Sự kiện trong danh sách Sự kiện của một BTC ở `/admin`: còn bán, ẩn hoặc đã hủy (do ai hủy cũng vậy, để
 * Quản trị Tingee luôn mở lại được trang có "Tải CSV hoàn tiền"); không có nháp (nháp chưa bán gì).
 */
export const ModeratedOrganizationEventStatus = {
  PUBLISHED: EventStatus.PUBLISHED,
  HIDDEN: EventStatus.HIDDEN,
  CANCELLED: EventStatus.CANCELLED,
} as const;
export type ModeratedOrganizationEventStatus = (typeof ModeratedOrganizationEventStatus)[keyof typeof ModeratedOrganizationEventStatus];

/**
 * Một Sự kiện `published`/`hidden`/`cancelled` (kể cả đã quá giờ kết thúc; không nháp) của BTC ở `/admin`: id, tên, slug,
 * trạng thái, khóa Sự kiện (`null` khi không bị khóa) và số Vé `valid` (kể cả Vé đã check-in, cùng cách đếm với xem trước
 * hủy; Sự kiện đã hủy có 0).
 */
export const ModeratedOrganizationEvent = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  status: z.enum(ModeratedOrganizationEventStatus),
  lock: LockState.nullable(),
  validTickets: z.number().int().nonnegative(),
});
export type ModeratedOrganizationEvent = z.infer<typeof ModeratedOrganizationEvent>;

/**
 * `GET /v1/admin/organizations/:orgId/events`: Sự kiện `published`/`hidden`/`cancelled` của BTC (không nháp), mới tạo
 * trước; `[]` khi BTC không có Sự kiện nào như vậy. BTC lạ hoặc id sai dạng → `404 NOT_FOUND`. Mỗi lần gọi ghi một dòng
 * audit `platform_admin.read`; `cache-control: no-store`.
 */
export const ModeratedOrganizationEventList = z.array(ModeratedOrganizationEvent);
export type ModeratedOrganizationEventList = z.infer<typeof ModeratedOrganizationEventList>;
