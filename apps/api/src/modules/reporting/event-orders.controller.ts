import { Controller, Get, Header, Inject, Logger, Param, Query, Res } from '@nestjs/common';
import {
  EventOrderExportQuery,
  EventOrderListQuery,
  Permission,
  type EventOrderDetail,
  type EventOrderPage,
} from '@tickee/contracts';
import type { Response } from 'express';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { parseRequest } from '../../platform/http/index.js';
import { sendCsv } from './csv-response.js';
import { EventOrdersService } from './event-orders.service.js';

/**
 * Tab Đơn của Sự kiện (Story 6.1, FR-31): danh sách Đơn lọc ở server (`status`, `q`), phân trang `page` + `limit`, chi
 * tiết một Đơn, và xuất CSV cùng bộ lọc (Story 6.3). Chỉ Owner và Thành viên Sự kiện có `orders.view`; thành viên thiếu quyền (kể cả
 * người chỉ Soát vé của Sự kiện) → `403 FORBIDDEN_ROLE`; người ngoài, Sự kiện lạ → `403 NOT_A_MEMBER` (guard). Dữ liệu Người mua nên `no-store`. Giá trị `q` chỉ nằm trên query: log
 * và span của api đã che query (`redactUrlQuery`), lỗi `400` không lặp lại giá trị. Tự cập nhật theo stream Tổng quan
 * (`…/overview/live`).
 */
@Controller('orgs/:orgId/events/:eventId/orders')
export class EventOrdersController {
  private readonly logger = new Logger('EventOrdersController');

  constructor(@Inject(EventOrdersService) private readonly orders: EventOrdersService) {}

  /**
   * `GET /v1/orgs/:orgId/events/:eventId/orders[?status=&q=&page=&limit=]`: `EventOrderPage`. Query sai (status lạ,
   * `q` không nhận ra, `page` ngoài 1–10.000, `limit` ngoài 1–100) → `400 VALIDATION_FAILED`.
   */
  @Get()
  @RequirePermission(Permission.ORDERS_VIEW)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext, @Param('eventId') eventId: string, @Query() query: unknown): Promise<EventOrderPage> {
    return this.orders.list(ctx, eventId, parseRequest(EventOrderListQuery, query));
  }

  /**
   * `GET /v1/orgs/:orgId/events/:eventId/orders/export[?status=&q=]` (Story 6.3): file CSV mọi Đơn khớp bộ lọc, stream
   * theo lô. Khai báo trước `:code`. Query sai → `400 VALIDATION_FAILED`, Sự kiện lạ → `403 NOT_A_MEMBER` (guard): cả hai là
   * JSON, trước khi gửi header CSV. Không chặn theo khóa BTC hay Sự kiện (Story 7.4).
   */
  @Get('export')
  @RequirePermission(Permission.ORDERS_VIEW)
  async export(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Query() query: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.orders.exportCsv(ctx, eventId, parseRequest(EventOrderExportQuery, query));
    await sendCsv(res, csv, {
      logger: this.logger,
      ids: { organizationId: ctx.organizationId, eventId },
      failureMessage: 'Xuất CSV danh sách Đơn dừng giữa chừng',
    });
  }

  /** `GET /v1/orgs/:orgId/events/:eventId/orders/:code`: `EventOrderDetail`. */
  @Get(':code')
  @RequirePermission(Permission.ORDERS_VIEW)
  @Header('cache-control', 'no-store')
  detail(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('code') code: string,
  ): Promise<EventOrderDetail> {
    return this.orders.detail(ctx, eventId, code);
  }
}
