import { Controller, Get, Header, Inject, Param, Req, Res } from '@nestjs/common';
import { Permission, RealtimeTopic, type EventOverview } from '@tickee/contracts';
import type { Request, Response } from 'express';
import {
  Access,
  inEventScope,
  RequirePermission,
  streamValidUntil,
  type AccessContext,
} from '../../platform/access/index.js';
import { RealtimeHub, streamSubscriberOf } from '../../platform/realtime/index.js';
import { EventOverviewService } from './event-overview.service.js';

/** Topic theo Sự kiện mà Tổng quan tải lại: Đơn (Story 3.11) và check-in (Story 6.2). */
const EVENT_TOPICS: ReadonlySet<RealtimeTopic> = new Set([
  RealtimeTopic.EVENT_ORDERS_CHANGED,
  RealtimeTopic.EVENT_CHECKINS_CHANGED,
]);

/**
 * Tổng quan Sự kiện (Story 3.11, FR-31): doanh thu, 5 Đơn gần đây, số mục Cần xử lý (Story 4.3), số check-in và Vé theo
 * Hạng vé (Story 6.2), kèm stream SSE báo tải lại. Chỉ Owner và Thành viên Sự kiện có `orders.view` (người chỉ Soát vé không có quyền này
 * nên không đăng ký được `event_orders_changed`: `403 FORBIDDEN_ROLE`).
 * Sự kiện lạ, sai dạng, của BTC khác, hoặc người không có gì ở Sự kiện → `403 NOT_A_MEMBER` (guard). `live` khai
 * báo trước nên không đụng route nào khác.
 */
@Controller('orgs/:orgId/events/:eventId/overview')
export class EventOverviewController {
  constructor(
    @Inject(EventOverviewService) private readonly overviews: EventOverviewService,
    @Inject(RealtimeHub) private readonly realtime: RealtimeHub,
  ) {}

  /**
   * `GET /v1/orgs/:orgId/events/:eventId/overview/live` (AD-17): stream SSE, đẩy `event_orders_changed` và
   * `event_checkins_changed` (Story 6.2: thẻ check-in) có `eventId` và `organizationId` khớp,
   * `org_review_items_changed` có `organizationId` khớp (tín hiệu cấp BTC, Story 4.3: số mục Cần xử lý của
   * `needs-action-card`) lọc bằng `inEventScope` với `review_queue.handle`: Owner nhận mọi mục của BTC (mục của Sự kiện
   * khác cũng tới, tải lại thừa nhưng rẻ); Thành viên chỉ nhận mục của Sự kiện này và chỉ khi có quyền đó (người chỉ có
   * `orders.view` không nhận: nhãn Cần xử lý của họ cập nhật ở `event_orders_changed` kế tiếp), cùng `resync` khi hub vừa nối lại
   * `LISTEN`. Dữ liệu chỉ `{ type }`: web tự tải lại `GET …/overview` (tab Đơn và `Sheet` chi tiết Đơn dùng chung
   * stream, Story 6.1). Kiểm Sự kiện trước khi mở stream (404 là JSON, không treo); `LISTEN` chưa sẵn sàng → `503`.
   */
  @Get('live')
  @RequirePermission(Permission.ORDERS_VIEW)
  async live(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.overviews.assertEvent(ctx, eventId);
    const event = eventId.toLowerCase();
    const organization = ctx.organizationId;
    this.realtime.open(
      req,
      res,
      (signal) =>
        signal.organizationId === organization &&
        ((EVENT_TOPICS.has(signal.type) && signal.eventId === event) ||
          (signal.type === RealtimeTopic.ORG_REVIEW_ITEMS_CHANGED &&
            inEventScope(ctx, Permission.REVIEW_QUEUE_HANDLE, signal.eventId))),
      // Story 11.4: người không phải Owner, stream đóng ở mốc hết sớm nhất của quyền bộ lọc dùng (sau ân hạn).
      streamSubscriberOf(
        req,
        { userId: ctx.userId, organizationId: organization, eventId: event },
        streamValidUntil(ctx, [Permission.ORDERS_VIEW, Permission.REVIEW_QUEUE_HANDLE]),
      ),
    );
  }

  /** `GET /v1/orgs/:orgId/events/:eventId/overview`: `EventOverview` (số liệu Đơn nên `no-store`). */
  @Get()
  @RequirePermission(Permission.ORDERS_VIEW)
  @Header('cache-control', 'no-store')
  overview(@Access() ctx: AccessContext, @Param('eventId') eventId: string): Promise<EventOverview> {
    return this.overviews.overview(ctx, eventId);
  }
}
