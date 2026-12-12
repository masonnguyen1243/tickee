import { z } from 'zod';

import { paymentServiceReasonSchema } from './organizer.js';

/** Khu Quản trị Tingee của web (chỉ tài khoản có cờ `platform_admin`). */
export const ADMIN_PATH = '/admin';

// ---------------------------------------------------------------------------------------------------------------
// Quản trị Tingee: BTC đang bị ngắt dịch vụ thanh toán (AD-32, Story 4.2)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Một BTC đang `suspended` (`GET /v1/admin/organizations/payment-service/suspended`): id, tên, lý do, lúc bắt đầu ngắt,
 * lần dò gần nhất (`null` khi chưa dò lần nào). Không có kênh liên hệ hay PII.
 */
export const SuspendedPaymentServiceOrganization = z.object({
  id: z.uuid(),
  name: z.string(),
  reason: paymentServiceReasonSchema,
  since: z.iso.datetime(),
  checkedAt: z.iso.datetime().nullable(),
});
export type SuspendedPaymentServiceOrganization = z.infer<typeof SuspendedPaymentServiceOrganization>;

/** `GET /v1/admin/organizations/payment-service/suspended`: BTC ngắt lâu nhất trước (`since` tăng dần, rồi id). */
export const SuspendedPaymentServiceOrganizationList = z.array(SuspendedPaymentServiceOrganization);
export type SuspendedPaymentServiceOrganizationList = z.infer<typeof SuspendedPaymentServiceOrganizationList>;

/** Đường API (sau `/v1`) của danh sách BTC đang bị ngắt dịch vụ thanh toán (GET). */
export const ADMIN_SUSPENDED_PAYMENT_SERVICES_API_PATH = '/admin/organizations/payment-service/suspended';

/**
 * Đường API (sau `/v1`) Quản trị Tingee mở lại dịch vụ thanh toán của một BTC (POST → 204; BTC không bị ngắt → 409
 * `PAYMENT_SERVICE_NOT_SUSPENDED`).
 */
export const adminPaymentServiceResumeApiPath = (organizationId: string): string =>
  `/admin/organizations/${encodeURIComponent(organizationId)}/payment-service/resume`;

// ---------------------------------------------------------------------------------------------------------------
// Quản trị: BTC có tài khoản nhận tiền cần duyệt (merchant có sẵn dính SĐT của BTC)
// ---------------------------------------------------------------------------------------------------------------

/** Một BTC ở trạng thái `conflict`: SĐT của BTC đã gắn với một tài khoản nhận tiền có sẵn, chờ Quản trị duyệt. */
export const MerchantConflictItem = z.object({
  organizationId: z.uuid(),
  name: z.string(),
  contactPhone: z.string(),
  since: z.iso.datetime(),
  /** Id merchant của nhà cung cấp đang chờ duyệt; `null` khi không lưu được. */
  merchantId: z.number().int().positive().nullable(),
});
export type MerchantConflictItem = z.infer<typeof MerchantConflictItem>;

/** `GET /v1/admin/organizations/merchant-conflicts`: BTC chờ lâu nhất trước. */
export const MerchantConflictList = z.object({ items: z.array(MerchantConflictItem) });
export type MerchantConflictList = z.infer<typeof MerchantConflictList>;

/** Đường API (sau `/v1`) của danh sách BTC chờ duyệt tài khoản nhận tiền (GET). */
export const ADMIN_MERCHANT_CONFLICTS_API_PATH = '/admin/organizations/merchant-conflicts';

/**
 * Đường API (sau `/v1`) Quản trị duyệt tài khoản nhận tiền của một BTC (POST → 204; BTC không chờ duyệt → 409
 * `MERCHANT_NOT_IN_CONFLICT`; tài khoản đã thuộc BTC khác → 409 `MERCHANT_ID_TAKEN`; chưa lưu tài khoản → 409 `MERCHANT_ID_UNKNOWN`; SĐT trùng BTC đã sẵn sàng → 409
 * `CONTACT_PHONE_IN_USE`).
 */
export const adminMerchantAcceptApiPath = (organizationId: string): string =>
  `/admin/organizations/${encodeURIComponent(organizationId)}/merchant/accept`;

// ---------------------------------------------------------------------------------------------------------------
// Quản trị Tingee: job trong dead-letter của pg-boss (AD-12, Story 4.6-d)
// ---------------------------------------------------------------------------------------------------------------

/** Danh sách dead-letter trả tối đa chừng này job, mới nhất trước; `total` là số job thật đang nằm trong dead-letter. */
export const DEAD_LETTER_JOBS_LIMIT = 200;

/** `reason` và `payload` của một job dead-letter dài tối đa chừng này ký tự (bị cắt bớt). */
export const DEAD_LETTER_TEXT_MAX_LENGTH = 300;

/**
 * Một job `created` trong một queue `*.dead-letter` (`GET /v1/admin/dead-letters`). Các trường `source*` là dấu vết
 * pg-boss ghi khi chép job hết retry sang dead-letter; `null` khi pg-boss không ghi (job chép tay vào dead-letter): job
 * như vậy không requeue được.
 */
export const DeadLetterJob = z.object({
  /** Id của job trong queue dead-letter (id mà email cảnh báo `dead_letter` nêu). */
  id: z.uuid(),
  /** Tên queue dead-letter (`<queue gốc>.dead-letter`). */
  queue: z.string(),
  /** Queue gốc: requeue tạo job mới ở đây. */
  sourceQueue: z.string().nullable(),
  /** Id job gốc đã hết retry (`z.guid`: id job gốc có thể do Tickee đặt, không bắt buộc đúng phiên bản UUID). */
  sourceJobId: z.guid().nullable(),
  /** Số lần thử lại của job gốc trước khi vào dead-letter (`source_retry_count`). */
  retryCount: z.number().int().nullable(),
  /** Lúc job vào dead-letter. */
  createdAt: z.iso.datetime(),
  /**
   * Lý do lỗi: `message` của output job gốc (không có thì JSON của cả output, bỏ mọi `stack`). Chuỗi dạng email và chuỗi
   * từ 9 chữ số trở lên thay bằng `[REDACTED]`; tối đa `DEAD_LETTER_TEXT_MAX_LENGTH` ký tự. `null` khi không có output.
   */
  reason: z.string().nullable(),
  /** JSON của payload (`data`), tối đa `DEAD_LETTER_TEXT_MAX_LENGTH` ký tự. */
  payload: z.string(),
});
export type DeadLetterJob = z.infer<typeof DeadLetterJob>;

/** `GET /v1/admin/dead-letters`: tối đa `DEAD_LETTER_JOBS_LIMIT` job mới vào dead-letter nhất trước, kèm tổng số job. */
export const DeadLetterJobList = z.object({
  items: z.array(DeadLetterJob),
  total: z.number().int().nonnegative(),
});
export type DeadLetterJobList = z.infer<typeof DeadLetterJobList>;

/** Tham số đường dẫn của requeue: id job dead-letter (sai dạng → 400 `VALIDATION_FAILED`). */
export const DeadLetterJobParams = z.object({ id: z.uuid() });
export type DeadLetterJobParams = z.infer<typeof DeadLetterJobParams>;

/** Đường API (sau `/v1`) của danh sách job dead-letter (GET). */
export const ADMIN_DEAD_LETTERS_API_PATH = '/admin/dead-letters';

/**
 * Đường API (sau `/v1`) Quản trị Tingee requeue một job dead-letter về queue gốc (POST → 204; job không còn trong
 * dead-letter → 409 `DEAD_LETTER_JOB_GONE`).
 */
export const adminDeadLetterRequeueApiPath = (jobId: string): string =>
  `${ADMIN_DEAD_LETTERS_API_PATH}/${encodeURIComponent(jobId)}/requeue`;

// ---------------------------------------------------------------------------------------------------------------
// Quản trị Tingee: mục Báo cáo, khóa và mở khóa (Story 7.4; schema ở `moderation.ts`)
// ---------------------------------------------------------------------------------------------------------------

/** Trang chi tiết một nhóm báo cáo (web, Story 7.4-b). */
export const adminEventReportPath = (eventId: string): string => `${ADMIN_PATH}/bao-cao/${encodeURIComponent(eventId)}`;

/** Đường API (sau `/v1`) của danh sách nhóm báo cáo (`GET`, query `status=pending|all`). */
export const ADMIN_EVENT_REPORTS_API_PATH = '/admin/event-reports';

/** Đường API (sau `/v1`) của chi tiết một nhóm báo cáo (`GET`). */
export const adminEventReportApiPath = (eventId: string): string =>
  `${ADMIN_EVENT_REPORTS_API_PATH}/${encodeURIComponent(eventId)}`;

/** Đường API (sau `/v1`) của "Đánh dấu đã xử lý" (`POST`, `Idempotency-Key`, không body). */
export const adminEventReportCloseApiPath = (eventId: string): string => `${adminEventReportApiPath(eventId)}/close`;

/** Đường API (sau `/v1`) khóa một Sự kiện (`POST`, `Idempotency-Key`, body `LockRequest`, trả `LockStatus`). */
export const adminEventLockApiPath = (eventId: string): string => `/admin/events/${encodeURIComponent(eventId)}/lock`;

/** Đường API (sau `/v1`) mở khóa một Sự kiện (`POST`, `Idempotency-Key`, body `LockRequest`, trả `LockStatus`). */
export const adminEventUnlockApiPath = (eventId: string): string => `/admin/events/${encodeURIComponent(eventId)}/unlock`;

/** Đường API (sau `/v1`) khóa một BTC (`POST`, `Idempotency-Key`, body `LockRequest`, trả `LockStatus`). */
export const adminOrganizationLockApiPath = (organizationId: string): string =>
  `/admin/organizations/${encodeURIComponent(organizationId)}/lock`;

/** Đường API (sau `/v1`) mở khóa một BTC (`POST`, `Idempotency-Key`, body `LockRequest`, trả `LockStatus`). */
export const adminOrganizationUnlockApiPath = (organizationId: string): string =>
  `/admin/organizations/${encodeURIComponent(organizationId)}/unlock`;

// ---------------------------------------------------------------------------------------------------------------
// Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5; schema ở `moderation.ts`)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Đường API (sau `/v1`) Quản trị Tingee hủy Sự kiện đang bị khóa (`POST`, `Idempotency-Key`, body
 * `LockedEventCancelRequest`, trả `LockedEventCancelResult`).
 */
export const adminEventCancelApiPath = (eventId: string): string => `/admin/events/${encodeURIComponent(eventId)}/cancel`;

/**
 * Đường API (sau `/v1`) của số liệu xem trước lệnh hủy (`GET`, trả `EventCancelPreview` như `cancel-preview` của BTC). Sự
 * kiện nháp, lạ hay id sai → `404 EVENT_NOT_FOUND`.
 */
export const adminEventCancelPreviewApiPath = (eventId: string): string =>
  `/admin/events/${encodeURIComponent(eventId)}/cancel-preview`;

/**
 * Đường API (sau `/v1`) của Sự kiện `published`/`hidden`/`cancelled` (không nháp) của một BTC (`GET`, trả
 * `ModeratedOrganizationEventList`).
 */
export const adminOrganizationEventsApiPath = (organizationId: string): string =>
  `/admin/organizations/${encodeURIComponent(organizationId)}/events`;

/**
 * Đường API (sau `/v1`) của CSV danh sách hoàn tiền của Sự kiện đã hủy (`GET`): cùng cột, thứ tự và tên file với CSV
 * hoàn tiền của BTC (`eventRefundsExportApiPath`). Sự kiện chưa hủy → `409 EVENT_NOT_CANCELLED`; nháp, lạ hay id sai →
 * `404 EVENT_NOT_FOUND`.
 */
export const adminEventRefundsExportApiPath = (eventId: string): string =>
  `/admin/events/${encodeURIComponent(eventId)}/refunds/export`;
