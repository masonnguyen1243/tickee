import {
  ErrorCode,
  EVENT_REPORT_DESCRIPTION_MAX,
  EVENT_REPORT_OTHER_DESCRIPTION_MIN,
  EVENT_REPORT_RATE_LIMITS,
  eventReportApiPath,
  EventReportOutcome,
  EventReportRateLimitedDetails,
  EventReportReason,
  EventReportResult,
  IDEMPOTENCY_KEY_HEADER,
  type EventReportRequest,
} from '@tickee/contracts';

import { apiRequest } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { messageOf } from '@/lib/api/message-of';
import { hasErrorCode } from '@/lib/auth/api';

/*
 * Báo cáo Sự kiện của Người mua (Story 7.3, FR-35): gửi báo cáo, kiểm form trước khi gửi (Quyết định 2 của spec), câu
 * chữ của kết quả và lỗi. Gọi từ trình duyệt (phiên ở origin API), không bao giờ render ở server.
 */

/**
 * `POST /v1/events/:slug/reports` với header `Idempotency-Key`: cùng khóa cho mọi lần gửi trong một lần mở form (kể cả
 * "Thử lại" sau lỗi mạng). Gửi lại sau khi báo cáo đã tạo (mất phản hồi) ra `already_open`, không tạo báo cáo thứ hai.
 */
export function postEventReport(slug: string, idempotencyKey: string, body: EventReportRequest): Promise<EventReportResult> {
  return apiRequest(eventReportApiPath(slug), {
    schema: EventReportResult,
    init: { method: 'POST', body: JSON.stringify(body), headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } },
  });
}

/** Giá trị của form: lý do chưa chọn là `''`; mô tả nguyên văn như người dùng gõ (trim lúc kiểm và lúc gửi). */
export interface ReportValues {
  reason: EventReportReason | '';
  description: string;
}

export type ReportField = 'reason' | 'description';
export type ReportErrors = Partial<Record<ReportField, string>>;

export const INITIAL_REPORT_VALUES: ReportValues = { reason: '', description: '' };

export const REPORT_REASON_REQUIRED = 'Chọn một lý do.';
export const REPORT_DESCRIPTION_TOO_LONG = `Mô tả tối đa ${EVENT_REPORT_DESCRIPTION_MAX.toLocaleString('vi-VN')} ký tự.`;
export const REPORT_OTHER_DESCRIPTION_REQUIRED = `Mô tả ít nhất ${EVENT_REPORT_OTHER_DESCRIPTION_MIN} ký tự khi chọn "Lý do khác".`;

/** Số ký tự của mô tả như api đếm (sau `trim`). */
export const descriptionLength = (description: string): number => description.trim().length;

/**
 * Lỗi tại trường theo luật của `EventReportRequest`: lý do bắt buộc; mô tả tùy chọn, tối đa 1.000 ký tự sau `trim`; "Lý
 * do khác" bắt buộc mô tả ít nhất 10 ký tự sau `trim`.
 */
export function reportErrors(values: ReportValues): ReportErrors {
  const errors: ReportErrors = {};
  if (values.reason === '') errors.reason = REPORT_REASON_REQUIRED;
  const length = descriptionLength(values.description);
  if (length > EVENT_REPORT_DESCRIPTION_MAX) errors.description = REPORT_DESCRIPTION_TOO_LONG;
  else if (values.reason === EventReportReason.OTHER && length < EVENT_REPORT_OTHER_DESCRIPTION_MIN) {
    errors.description = REPORT_OTHER_DESCRIPTION_REQUIRED;
  }
  return errors;
}

/** Trường lỗi đầu tiên theo thứ tự trên form (để focus), hoặc `null`. */
export function firstReportError(errors: ReportErrors): ReportField | null {
  if (errors.reason) return 'reason';
  if (errors.description) return 'description';
  return null;
}

/** Body gửi api từ form đã hợp lệ: mô tả đã `trim`, rỗng thì bỏ. */
export function reportRequest(values: ReportValues & { reason: EventReportReason }): EventReportRequest {
  const description = values.description.trim();
  return description ? { reason: values.reason, description } : { reason: values.reason };
}

/** Câu thay cho form sau khi gửi: báo cáo mới, hoặc đã có báo cáo đang chờ xem xét. */
export const REPORT_RESULT_MESSAGE: Readonly<Record<EventReportOutcome, string>> = {
  created: 'Cảm ơn bạn. Tingee sẽ xem xét báo cáo này.',
  already_open: 'Bạn đã báo cáo Sự kiện này. Tingee đang xem xét.',
};

export const REPORT_SUBMIT_NETWORK_ERROR = 'Chưa gửi được báo cáo. Kiểm tra kết nối rồi thử lại.';

/**
 * Câu báo khi vượt giới hạn gửi báo cáo, trung tính vì giới hạn theo IP có thể chặn cả người chưa gửi báo cáo nào: số
 * phút chờ, làm tròn lên, tối thiểu 1. Không có "Thử lại".
 */
export function reportRateLimitedMessage(error: unknown): string {
  const parsed = EventReportRateLimitedDetails.safeParse(error instanceof ApiError ? error.details : null);
  const seconds = parsed.success ? parsed.data.retryAfterSeconds : EVENT_REPORT_RATE_LIMITS.windowSeconds;
  return `Có quá nhiều báo cáo được gửi gần đây. Thử lại sau ${Math.max(1, Math.ceil(seconds / 60))} phút.`;
}

/** Lỗi mạng (không có phản hồi) hoặc lỗi máy chủ (5xx): gửi lại cùng khóa được. */
export const isRetryableReportError = (error: unknown): boolean =>
  error instanceof ApiError &&
  (error.status === null || error.status >= 500 || error.code === ErrorCode.SERVICE_UNAVAILABLE);

/** Lỗi gửi báo cáo hiện dưới form (`role="alert"`): `retry` → có nút "Thử lại" gửi lại cùng khóa. */
export interface ReportSubmitError {
  message: string;
  retry: boolean;
}

/** Lỗi gửi còn lại sau khi trang đã xử lý 401, 2FA, đồng ý, Sự kiện không có và lỗi tại trường. */
export function reportSubmitError(error: unknown): ReportSubmitError {
  if (hasErrorCode(error, ErrorCode.EVENT_REPORT_RATE_LIMITED)) {
    return { message: reportRateLimitedMessage(error), retry: false };
  }
  if (isRetryableReportError(error)) return { message: REPORT_SUBMIT_NETWORK_ERROR, retry: true };
  return { message: messageOf(error), retry: false };
}
