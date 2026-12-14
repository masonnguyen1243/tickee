import { Controller, Get, Header, Inject } from '@nestjs/common';
import { DASHBOARD_EVENT_PERMISSIONS, type EventSalesSummaryList } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { EventSalesService } from './event-sales.service.js';

/**
 * Số liệu bán trên thẻ danh sách Sự kiện của BTC (14/12/2026). Guard như danh sách Sự kiện (Owner, hoặc Thành viên có
 * một quyền dashboard) để mọi người xem được trang chủ BTC gọi được route; service lọc tiếp theo `orders.view`, nên
 * Thành viên không có quyền đó ở Sự kiện nào nhận `{ events: [] }` thay vì `403`. Người ngoài → `403 NOT_A_MEMBER`
 * (guard). Số liệu Đơn nên `no-store`. Không đặt dưới `orgs/:orgId/events/…` để không đụng `GET …/events/:eventId`.
 */
@Controller('orgs/:orgId')
export class EventSalesController {
  constructor(@Inject(EventSalesService) private readonly sales: EventSalesService) {}

  /** `GET /v1/orgs/:orgId/event-sales`: `EventSalesSummaryList`. */
  @Get('event-sales')
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext): Promise<EventSalesSummaryList> {
    return this.sales.list(ctx);
  }
}
