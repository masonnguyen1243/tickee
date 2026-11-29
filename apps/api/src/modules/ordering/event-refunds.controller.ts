import { Controller, Header, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  ErrorCode,
  IDEMPOTENCY_KEY_HEADER,
  IdempotencyKey,
  Permission,
  type EventOrderRefundResult,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { AppError } from '../../platform/http/index.js';
import { EventOrderRefunds } from './event-refunds.js';

/**
 * `Idempotency-Key` thiếu hoặc không phải uuid → `400 VALIDATION_FAILED` (cùng dạng với `parseRequest`), như thao tác
 * Cần xử lý (`payment/review-actions.controller.ts`). Lệnh là chuyển trạng thái có CAS nên gửi lại tự trả `200`; khóa vẫn
 * bắt buộc để giữ hợp đồng AD-31.
 */
function assertIdempotencyKey(raw: unknown): void {
  if (IdempotencyKey.safeParse(raw).success) return;
  const issue = { path: `headers.${IDEMPOTENCY_KEY_HEADER}`, code: raw === undefined ? 'invalid_type' : 'invalid_format' };
  throw new AppError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', { details: { issues: [issue] } });
}

/**
 * "Đã hoàn tay" phần 1 của danh sách hoàn tiền (Story 7.2, FR-33): `POST /v1/orgs/:orgId/events/:eventId/orders/:code/
 * refund`. Chỉ Owner và Admin (`review_queue.handle`, cùng quyền với thao tác của mục Cần xử lý ở phần 2); không phải
 * thành viên (kể cả CTV) → `403 NOT_A_MEMBER` (guard). Header `Idempotency-Key` (uuid) kiểm trước mọi thứ khác. `200`
 * `EventOrderRefundResult`, `no-store`. Lỗi: `404 EVENT_NOT_FOUND`, `409 EVENT_NOT_CANCELLED`, `404 ORDER_NOT_FOUND`,
 * `409 ORDER_REFUND_NOT_ALLOWED` (xem `EventOrderRefunds.refund`).
 */
@Controller('orgs/:orgId/events/:eventId/orders/:code')
export class EventOrderRefundController {
  constructor(@Inject(EventOrderRefunds) private readonly refunds: EventOrderRefunds) {}

  @Post('refund')
  @HttpCode(200)
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  @Header('cache-control', 'no-store')
  refund(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('code') code: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
  ): Promise<EventOrderRefundResult> {
    assertIdempotencyKey(key);
    return this.refunds.refund(ctx, eventId, code);
  }
}
