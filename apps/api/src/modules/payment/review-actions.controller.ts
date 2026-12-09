import { Body, Controller, Header, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  DismissReviewItemRequest,
  IDEMPOTENCY_KEY_HEADER,
  MatchReviewItemRequest,
  Permission,
  ReviewAction,
  type ReviewActionResult,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { idempotencyKeyOf, parseRequest } from '../../platform/http/index.js';
import { ReviewActionsService } from './review-actions.js';

/**
 * Thao tác trên mục Cần xử lý (Story 4.4-a, 4.4-b, FR-21): `POST /v1/orgs/:orgId/review-items/:itemId/{approve,reject,
 * refund,dismiss,match}`. Owner, hoặc Thành viên có `review_queue.handle` ở Sự kiện của mục; thành viên không có quyền này
 * ở Sự kiện nào (kể cả người chỉ Soát vé) → `403 FORBIDDEN_ROLE`; người ngoài → `403 NOT_A_MEMBER` (guard); mục của Sự
 * kiện ngoài phạm vi → `404 REVIEW_ITEM_NOT_FOUND`. Thứ tự kiểm: header `Idempotency-Key` (uuid) → body (`dismiss`) → mục (`404
 * REVIEW_ITEM_NOT_FOUND`) → body (`match`) → bảng thao tác (`409 REVIEW_ACTION_NOT_ALLOWED`; gửi lại thao tác đã thắng →
 * `200`). `200` `ReviewActionResult`, `no-store`. "Duyệt tay" và "Ghép" còn trả `409 EVENT_CANCELLED` /
 * `EVENT_ALREADY_ENDED` / `EVENT_LOCKED` (không đổi gì) và `409 TICKET_TYPE_SOLD_OUT` (Đơn giữ nguyên, nhật ký có dòng
 * "không thành"); "Ghép" còn trả `409 MATCH_ORDER_NOT_ELIGIBLE` (không đổi gì). Khóa không lưu: thao tác là chuyển
 * trạng thái có CAS nên gửi lại tự trả `200`; khóa vẫn bắt buộc để giữ hợp đồng AD-31 nếu sau này cần lưu.
 */
@Controller('orgs/:orgId/review-items/:itemId')
export class ReviewActionsController {
  constructor(@Inject(ReviewActionsService) private readonly reviewActions: ReviewActionsService) {}

  /** "Duyệt tay phát Vé": Đơn `review` → `paid` (nguồn `manual`), Vé, email Vé; mục `approved`. */
  @Post('approve')
  @HttpCode(200)
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  @Header('cache-control', 'no-store')
  approve(
    @Access() ctx: AccessContext,
    @Param('itemId') itemId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
  ): Promise<ReviewActionResult> {
    idempotencyKeyOf(key);
    return this.reviewActions.perform(ctx, itemId, { action: ReviewAction.APPROVE });
  }

  /** "Từ chối": Đơn `review` → `cancelled` (`rejected`), email báo Người mua; mục vẫn `open`. */
  @Post('reject')
  @HttpCode(200)
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  @Header('cache-control', 'no-store')
  reject(
    @Access() ctx: AccessContext,
    @Param('itemId') itemId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
  ): Promise<ReviewActionResult> {
    idempotencyKeyOf(key);
    return this.reviewActions.perform(ctx, itemId, { action: ReviewAction.REJECT });
  }

  /** "Đã hoàn tay": mục `refunded`; Đơn đã từ chối → `refunded`, mục chỉ hoàn → Đơn giữ nguyên. */
  @Post('refund')
  @HttpCode(200)
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  @Header('cache-control', 'no-store')
  refund(
    @Access() ctx: AccessContext,
    @Param('itemId') itemId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
  ): Promise<ReviewActionResult> {
    idempotencyKeyOf(key);
    return this.reviewActions.perform(ctx, itemId, { action: ReviewAction.REFUND });
  }

  /** "Bỏ qua" (chỉ mục chỉ hoàn): body `{ reason }` 1–300 ký tự sau trim; mục `dismissed`. */
  @Post('dismiss')
  @HttpCode(200)
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  @Header('cache-control', 'no-store')
  dismiss(
    @Access() ctx: AccessContext,
    @Param('itemId') itemId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
  ): Promise<ReviewActionResult> {
    idempotencyKeyOf(key);
    const { reason } = parseRequest(DismissReviewItemRequest, body);
    return this.reviewActions.perform(ctx, itemId, { action: ReviewAction.DISMISS, reason });
  }

  /**
   * "Ghép với Đơn" (Story 4.4-b, chỉ mục `unmatched`): body `{ orderCode }`; Đơn `expired`/`review` cùng BTC, cùng số tiền
   * → `paid` (nguồn `manual`), Vé, email Vé; giao dịch gắn vào Đơn; mục `approved`. Mục kiểm trước body: mục lạ luôn
   * `404`, dù body sai.
   */
  @Post('match')
  @HttpCode(200)
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  @Header('cache-control', 'no-store')
  async match(
    @Access() ctx: AccessContext,
    @Param('itemId') itemId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
  ): Promise<ReviewActionResult> {
    idempotencyKeyOf(key);
    await this.reviewActions.assertItemOf(ctx, itemId);
    const { orderCode } = parseRequest(MatchReviewItemRequest, body);
    return this.reviewActions.perform(ctx, itemId, { action: ReviewAction.MATCH, orderCode });
  }
}
