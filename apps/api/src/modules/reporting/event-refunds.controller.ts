import { Controller, Get, Header, Inject, Logger, Param, Query, Res } from '@nestjs/common';
import { EventRefundListQuery, Permission, type EventRefundList } from '@tickee/contracts';
import type { Response } from 'express';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { parseRequest } from '../../platform/http/index.js';
import { sendCsv } from './csv-response.js';
import { EventRefundsService } from './event-refunds.service.js';

/**
 * Danh sách hoàn tiền của Sự kiện đã hủy (Story 7.2, FR-33, AD-28): danh sách theo Đơn (phân trang `cursor`) và CSV mỗi
 * khoản một dòng. Chỉ Owner và Thành viên Sự kiện có `orders.view` (như CSV tab Đơn); thành viên thiếu quyền (kể cả người chỉ Soát vé) →
 * `403 FORBIDDEN_ROLE`; người ngoài hoặc Sự kiện lạ → `403 NOT_A_MEMBER` (guard); chưa hủy → `409 EVENT_NOT_CANCELLED`. Dữ liệu Người mua nên
 * `no-store`. Tự cập nhật theo tín hiệu của stream Tổng quan (`…/overview/live`), không có stream riêng. "Đã hoàn tay"
 * phần 1 là route của `ordering` (`POST …/orders/:code/refund`), phần 2 là thao tác của mục Cần xử lý.
 */
@Controller('orgs/:orgId/events/:eventId/refunds')
export class EventRefundsController {
  private readonly logger = new Logger('EventRefundsController');

  constructor(@Inject(EventRefundsService) private readonly refunds: EventRefundsService) {}

  /**
   * `GET /v1/orgs/:orgId/events/:eventId/refunds[?cursor=]`: `EventRefundList`. Cursor hỏng → `400 VALIDATION_FAILED`.
   */
  @Get()
  @RequirePermission(Permission.ORDERS_VIEW)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext, @Param('eventId') eventId: string, @Query() query: unknown): Promise<EventRefundList> {
    return this.refunds.list(ctx, eventId, parseRequest(EventRefundListQuery, query));
  }

  /**
   * `GET /v1/orgs/:orgId/events/:eventId/refunds/export`: file CSV `hoan-tien-<slug>-<mốc>.csv` (UTF-8 có BOM), stream
   * theo lô. Lỗi `404`/`409` là JSON, trước khi gửi header CSV; audit `event_refunds.exported` ghi trước byte đầu tiên.
   */
  @Get('export')
  @RequirePermission(Permission.ORDERS_VIEW)
  async export(@Access() ctx: AccessContext, @Param('eventId') eventId: string, @Res() res: Response): Promise<void> {
    const csv = await this.refunds.exportCsv(ctx, eventId);
    await sendCsv(res, csv, {
      logger: this.logger,
      ids: { organizationId: ctx.organizationId, eventId },
      failureMessage: 'Xuất CSV danh sách hoàn tiền dừng giữa chừng',
    });
  }
}
