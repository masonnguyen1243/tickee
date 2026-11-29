import { z } from 'zod';

import { eventPagePath } from './checkout.js';

// ---------------------------------------------------------------------------------------------------------------
// Người mua báo cáo Sự kiện (Story 7.3, FR-35, R-1, UX-DR25)
// ---------------------------------------------------------------------------------------------------------------

/*
 * `POST /v1/events/:slug/reports` (header `Idempotency-Key` bắt buộc, không lưu): cần đăng nhập, mọi tài khoản (kể cả
 * thành viên của BTC tổ chức Sự kiện). Báo cáo được mọi Sự kiện trang công khai hiện (`published`, `hidden`,
 * `cancelled`, bị khóa, đã kết thúc); nháp hoặc slug sai → `404 EVENT_NOT_FOUND`. Mỗi người tối đa một báo cáo mở cho
 * mỗi Sự kiện: gửi lại khi đã có thì `200 { result: 'already_open' }`, không ghi gì. BTC không bao giờ thấy danh tính
 * người báo cáo hay nội dung báo cáo; chỉ Quản trị Tingee xem (Story 7.4).
 */

/** Lý do báo cáo: mã ổn định (lưu DB, Story 7.4 lọc theo mã), nhãn ở `EVENT_REPORT_REASON_LABEL`. */
export const EventReportReason = {
  SCAM: 'scam',
  MISLEADING: 'misleading',
  IMPERSONATION: 'impersonation',
  PROHIBITED: 'prohibited',
  OTHER: 'other',
} as const;
export type EventReportReason = (typeof EventReportReason)[keyof typeof EventReportReason];
/** Danh mục theo thứ tự hiển thị của form báo cáo (CHECK của cột `event_reports.reason`). */
export const EVENT_REPORT_REASONS = Object.values(EventReportReason) as [EventReportReason, ...EventReportReason[]];
export const eventReportReasonSchema = z.enum(EventReportReason);

/** Nhãn của từng lý do trên form báo cáo (và màn Quản trị Tingee, Story 7.4). */
export const EVENT_REPORT_REASON_LABEL: Readonly<Record<EventReportReason, string>> = {
  scam: 'Lừa đảo, thu tiền mà không tổ chức',
  misleading: 'Thông tin Sự kiện sai hoặc gây hiểu nhầm',
  impersonation: 'Mạo danh người, tổ chức hoặc thương hiệu khác',
  prohibited: 'Nội dung vi phạm pháp luật hoặc không phù hợp',
  other: 'Lý do khác',
};

/** Mô tả tối đa chừng này ký tự (sau `trim`). */
export const EVENT_REPORT_DESCRIPTION_MAX = 1_000;
/** Lý do "Lý do khác" bắt buộc mô tả ít nhất chừng này ký tự (sau `trim`). */
export const EVENT_REPORT_OTHER_DESCRIPTION_MIN = 10;

/**
 * Body của `POST /v1/events/:slug/reports`: lý do trong danh mục và mô tả tùy chọn. Mô tả bỏ khoảng trắng hai đầu, tối
 * đa `EVENT_REPORT_DESCRIPTION_MAX` ký tự; rỗng, thiếu hoặc `null` → `null`. Lý do `other` bắt buộc mô tả ít nhất
 * `EVENT_REPORT_OTHER_DESCRIPTION_MIN` ký tự (lỗi ở `description`).
 */
export const EventReportRequest = z
  .object({
    reason: eventReportReasonSchema,
    description: z
      .string()
      .trim()
      .max(EVENT_REPORT_DESCRIPTION_MAX)
      .nullish()
      .transform((value) => (value ? value : null)),
  })
  .superRefine((value, ctx) => {
    if (value.reason !== EventReportReason.OTHER) return;
    if ((value.description?.length ?? 0) >= EVENT_REPORT_OTHER_DESCRIPTION_MIN) return;
    ctx.addIssue({
      code: 'too_small',
      origin: 'string',
      minimum: EVENT_REPORT_OTHER_DESCRIPTION_MIN,
      inclusive: true,
      path: ['description'],
      input: value.description,
      message: `Mô tả ít nhất ${EVENT_REPORT_OTHER_DESCRIPTION_MIN} ký tự khi chọn "Lý do khác".`,
    });
  });
export type EventReportRequest = z.input<typeof EventReportRequest>;

/** Kết quả gửi báo cáo: `created` (`201`, báo cáo mới) hay `already_open` (`200`, đã có báo cáo mở, không ghi gì). */
export const EventReportOutcome = {
  CREATED: 'created',
  ALREADY_OPEN: 'already_open',
} as const;
export type EventReportOutcome = (typeof EventReportOutcome)[keyof typeof EventReportOutcome];

/** Phản hồi của `POST /v1/events/:slug/reports`: chỉ kết quả của chính người gửi (không id, không nội dung). */
export const EventReportResult = z.object({ result: z.enum(EventReportOutcome) });
export type EventReportResult = z.infer<typeof EventReportResult>;

/**
 * Giới hạn tốc độ gửi báo cáo (AD-31), đếm trong Postgres trên chính bảng báo cáo, cửa sổ trượt: mỗi lần gửi tạo được
 * báo cáo là một lượt. Lần bị chặn trước (body sai, Sự kiện không có, đã có báo cáo mở) không đếm. Theo tài khoản là giới
 * hạn chính; theo IP chặn một máy tạo nhiều tài khoản.
 */
export const EVENT_REPORT_RATE_LIMITS = {
  windowSeconds: 3_600,
  perUser: 5,
  perIp: 20,
} as const;

/** `details` của `429 EVENT_REPORT_RATE_LIMITED`: số giây tới khi giới hạn chặn lâu nhất cho gửi lại. */
export const EventReportRateLimitedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type EventReportRateLimitedDetails = z.infer<typeof EventReportRateLimitedDetails>;

/** Trang báo cáo Sự kiện của web (bề mặt Người mua, cần đăng nhập). */
export const eventReportPath = (slug: string): string => `${eventPagePath(slug)}/report`;

/** API gửi báo cáo (`POST`), tương đối với gốc `/v1` như mọi đường dẫn web gọi qua `apiRequest`. */
export const eventReportApiPath = (slug: string): string => `/events/${encodeURIComponent(slug)}/reports`;
