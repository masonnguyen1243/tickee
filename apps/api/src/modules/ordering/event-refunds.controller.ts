import { Controller, Header, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { IDEMPOTENCY_KEY_HEADER, Permission, type EventOrderRefundResult } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { idempotencyKeyOf } from '../../platform/http/index.js';
import { EventOrderRefunds } from './event-refunds.js';

/**
 * "Đã hoàn tay" phần 1 của danh sách hoàn tiền (Story 7.2, FR-33): `POST /v1/orgs/:orgId/events/:eventId/orders/:code/
 * refund`. Chỉ Owner và Thành viên Sự kiện có `review_queue.handle` (cùng quyền với thao tác của mục Cần xử lý ở phần 2); thành
 * viên thiếu quyền (kể cả người chỉ Soát vé) → `403 FORBIDDEN_ROLE`; người ngoài, Sự kiện lạ → `403 NOT_A_MEMBER` (guard,
 * trước cả header). Header `Idempotency-Key` (uuid, không lưu: lệnh là chuyển trạng thái có CAS nên gửi lại tự trả `200`;
 * vẫn bắt buộc để giữ hợp đồng AD-31) kiểm trước mọi thứ còn lại. `200`
 * `EventOrderRefundResult`, `no-store`. Lỗi: `409 EVENT_NOT_CANCELLED`, `404 ORDER_NOT_FOUND`,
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
    idempotencyKeyOf(key);
    return this.refunds.refund(ctx, eventId, code);
  }
}
