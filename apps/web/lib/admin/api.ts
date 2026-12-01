import {
  ADMIN_DEAD_LETTERS_API_PATH,
  ADMIN_SUSPENDED_PAYMENT_SERVICES_API_PATH,
  adminDeadLetterRequeueApiPath,
  adminPaymentServiceResumeApiPath,
  DeadLetterJobList,
  SuspendedPaymentServiceOrganizationList,
} from '@tickee/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';

/** Gốc khóa TanStack Query của khu Quản trị Tingee (invalidate mọi tab một lần). */
export const ADMIN_QUERY_KEY = ['admin'] as const;
/** Tab "Tạm ngừng bán": BTC đang bị ngắt dịch vụ thanh toán (Story 4.2-b). */
export const SUSPENDED_PAYMENT_SERVICES_QUERY_KEY = [...ADMIN_QUERY_KEY, 'payment-service', 'suspended'] as const;
/** Tab "Dead-letter": job pg-boss hết retry (Story 4.6-d). */
export const DEAD_LETTER_JOBS_QUERY_KEY = [...ADMIN_QUERY_KEY, 'dead-letters'] as const;
/**
 * Gốc khóa của mục Báo cáo (Story 7.4-b): danh sách nhóm (tab "Báo cáo") và chi tiết một nhóm (`/admin/bao-cao/:eventId`)
 * nằm dưới khóa này (khóa con ở `lib/admin/moderation.ts`), và dưới `ADMIN_QUERY_KEY`: một lệnh invalidate sau thao tác
 * khóa, mở khóa hay đóng báo cáo tải lại cả chi tiết lẫn danh sách.
 */
export const EVENT_REPORTS_QUERY_KEY = [...ADMIN_QUERY_KEY, 'event-reports'] as const;

/**
 * `GET /v1/admin/organizations/payment-service/suspended`: BTC đang bị ngắt, ngắt lâu nhất trước (mỗi lần gọi api ghi một
 * dòng audit `platform_admin.read`).
 */
export const fetchSuspendedPaymentServices = (signal?: AbortSignal) =>
  apiRequest(ADMIN_SUSPENDED_PAYMENT_SERVICES_API_PATH, {
    schema: SuspendedPaymentServiceOrganizationList,
    init: { signal },
  });

/**
 * Mở lại dịch vụ thanh toán của một BTC: 204 No Content (Tickee Đối soát bù các Đơn đang mở). BTC không còn bị ngắt →
 * `PAYMENT_SERVICE_NOT_SUSPENDED`; id lạ → `NOT_FOUND`.
 */
export const resumePaymentService = (organizationId: string) =>
  apiRequest(adminPaymentServiceResumeApiPath(organizationId), { schema: z.undefined(), init: { method: 'POST' } });

/**
 * `GET /v1/admin/dead-letters`: tối đa 200 job mới vào dead-letter nhất trước, kèm tổng số job (mỗi lần gọi api ghi một
 * dòng audit `platform_admin.read`).
 */
export const fetchDeadLetterJobs = (signal?: AbortSignal) =>
  apiRequest(ADMIN_DEAD_LETTERS_API_PATH, { schema: DeadLetterJobList, init: { signal } });

/**
 * Requeue một job dead-letter về queue gốc: 204 No Content (job chạy lại từ đầu). Job không còn trong dead-letter →
 * `DEAD_LETTER_JOB_GONE`.
 */
export const requeueDeadLetterJob = (jobId: string) =>
  apiRequest(adminDeadLetterRequeueApiPath(jobId), { schema: z.undefined(), init: { method: 'POST' } });
