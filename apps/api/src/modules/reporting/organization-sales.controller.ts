import { Controller, Get, Header, Inject, Query } from '@nestjs/common';
import {
  OrganizationDashboardQuery,
  OrganizationOrderListQuery,
  Permission,
  type OrganizationDashboard,
  type OrganizationOrderPage,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { parseRequest } from '../../platform/http/index.js';
import { OrganizationSalesService } from './organization-sales.service.js';

/**
 * Dashboard thống kê và mục "Đơn hàng" cấp BTC. Chỉ Owner (`org_reports.view`, quyền cấp BTC): số liệu gộp mọi Sự
 * kiện; Thành viên Sự kiện → `403 FORBIDDEN_ROLE`, người ngoài → `403 NOT_A_MEMBER` (guard). Số liệu Đơn và dữ liệu Người mua nên `no-store`. Giá trị `q` chỉ nằm trên query: log và
 * span của api đã che query, lỗi `400` không lặp lại giá trị. Chi tiết một Đơn đọc ở route của Sự kiện
 * (`GET …/events/:eventId/orders/:code`).
 */
@Controller('orgs/:orgId')
export class OrganizationSalesController {
  constructor(@Inject(OrganizationSalesService) private readonly sales: OrganizationSalesService) {}

  /** `GET /v1/orgs/:orgId/dashboard[?days=7|30|90]`: `OrganizationDashboard`. `days` lạ → `400 VALIDATION_FAILED`. */
  @Get('dashboard')
  @RequirePermission(Permission.ORG_REPORTS_VIEW)
  @Header('cache-control', 'no-store')
  dashboard(@Access() ctx: AccessContext, @Query() query: unknown): Promise<OrganizationDashboard> {
    const { days } = parseRequest(OrganizationDashboardQuery, query);
    return this.sales.dashboard(ctx, days);
  }

  /**
   * `GET /v1/orgs/:orgId/orders[?status=&eventId=&q=&page=&limit=]`: `OrganizationOrderPage`. Query sai → `400
   * VALIDATION_FAILED`; `eventId` không phải Sự kiện của BTC → `404 EVENT_NOT_FOUND`.
   */
  @Get('orders')
  @RequirePermission(Permission.ORG_REPORTS_VIEW)
  @Header('cache-control', 'no-store')
  orders(@Access() ctx: AccessContext, @Query() query: unknown): Promise<OrganizationOrderPage> {
    return this.sales.orders(ctx, parseRequest(OrganizationOrderListQuery, query));
  }
}
