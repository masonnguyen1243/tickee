import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import { DASHBOARD_EVENT_PERMISSIONS, Permission, RealtimeTopic } from '@tickee/contracts';
import type { Request, Response } from 'express';
import {
  Access,
  inEventScope,
  RequirePermission,
  streamValidUntil,
  type AccessContext,
} from '../../platform/access/index.js';
import { RealtimeHub, streamSubscriberOf } from '../../platform/realtime/index.js';

/**
 * Stream SSE cấp BTC (Story 4.2-b, AD-17): báo dải `status-banner` của dashboard (và tổng quan Tài khoản nhận tiền) tải
 * lại khi cờ dịch vụ thanh toán của BTC bật, đổi lý do hoặc tắt. Hiện chỉ cờ này phát `org_status_changed`: liên kết/hủy
 * liên kết tài khoản nhận tiền chưa phát (xem `deferred-work.md`), nên các banner đó chỉ
 * cập nhật khi mở trang hay quay lại tab. Story 4.3: cùng stream đẩy `org_review_items_changed` (mục Cần xử lý mới) để
 * badge, hàng Cần xử lý tải lại — web giữ đúng một EventSource cấp BTC. Owner, hoặc Thành viên có một quyền dashboard ở ít
 * nhất một Sự kiện (như `GET …/notices`); người ngoài → `403 NOT_A_MEMBER` (guard, JSON, không mở stream).
 * `org_review_items_changed` lọc theo Sự kiện của mục (`inEventScope` với `review_queue.handle`): mục của Sự kiện người
 * gọi không có quyền đó, và mục không gắn Đơn, chỉ tới Owner. Quyền chụp lúc mở stream; quyền đổi (`access_changed`) hay
 * hết trần 15 phút thì hub đóng stream và web mở lại qua guard (Story 11.1).
 */
@Controller('orgs/:orgId')
export class OrganizationLiveController {
  constructor(@Inject(RealtimeHub) private readonly realtime: RealtimeHub) {}

  /**
   * `GET /v1/orgs/:orgId/live`: chỉ đẩy tín hiệu cấp BTC có `organizationId` khớp — `org_status_changed`, và
   * `org_review_items_changed` khi người gọi là Owner hoặc có `review_queue.handle` ở đúng Sự kiện của tín hiệu (tín hiệu
   * không có `eventId` chỉ tới Owner) — cùng `resync` khi hub vừa nối lại `LISTEN`. Dữ liệu chỉ `{ type }`: web tự tải lại REST. `LISTEN` chưa sẵn sàng hoặc api đang tắt → `503`.
   */
  @Get('live')
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  live(@Access() ctx: AccessContext, @Req() req: Request, @Res() res: Response): void {
    const organization = ctx.organizationId;
    // Story 11.4: người không phải Owner, stream đóng ở mốc hết sớm nhất của quyền dashboard họ đang có.
    const subscriber = streamSubscriberOf(
      req,
      { userId: ctx.userId, organizationId: organization },
      streamValidUntil(ctx, DASHBOARD_EVENT_PERMISSIONS),
    );
    this.realtime.open(
      req,
      res,
      (signal) => {
        if (signal.organizationId !== organization) return false;
        if (signal.type === RealtimeTopic.ORG_STATUS_CHANGED) return true;
        return (
          signal.type === RealtimeTopic.ORG_REVIEW_ITEMS_CHANGED &&
          inEventScope(ctx, Permission.REVIEW_QUEUE_HANDLE, signal.eventId)
        );
      },
      subscriber,
    );
  }
}
