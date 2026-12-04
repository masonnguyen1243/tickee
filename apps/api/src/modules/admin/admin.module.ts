import {
  Inject,
  Logger,
  Module,
  RequestMethod,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { ApiConfig } from '../../platform/config/index.js';
import { PaymentServiceQueues } from '../organizer/index.js';
import {
  ADMIN_IP_ALLOWLIST,
  adminIpAllowlist,
  AdminIpMiddleware,
  type AdminIpAllowlist,
} from './admin-ip.middleware.js';
import { DeadLetterAdminController } from './dead-letter.controller.js';
import { EventReportsAdminController } from './event-reports-admin.controller.js';
import { EventReportsController } from './event-reports.controller.js';
import { EVENT_REPORTS_CONFIG, EventReportsService, type EventReportsConfig } from './event-reports.service.js';
import { MerchantAdminController } from './merchant.controller.js';
import { PaymentServiceAdminController } from './payment-service.controller.js';

/** Cấu hình của mô-đun `admin`, chỉ vai api: giới hạn IP của `/v1/admin/*`, khóa gốc HMAC IP của báo cáo Sự kiện. */
export type AdminConfig = Pick<ApiConfig, 'ADMIN_ALLOWED_CIDRS' | 'BETTER_AUTH_SECRET'>;

/**
 * Khu Quản trị Tingee `/v1/admin/*` (AD-26). Mọi route dưới `/v1/admin` mang `@RequirePlatformAdmin()`; guard nằm ở
 * `identity` (đăng ký toàn cục). `admin` chỉ đọc email Quản trị Tingee qua read model của `identity` (nhật ký khóa của
 * mục Báo cáo, Story 7.4). Cần `DbModule` và `JobsModule` (toàn cục; mở lại dịch vụ thanh toán enqueue job "đã mở lại",
 * Story 4.2; requeue job dead-letter, Story 4.6-d) ở gốc DI.
 *
 * Ngoại lệ duy nhất là `EventReportsController` (Story 7.3): `admin` sở hữu bảng `event_reports` và lệnh tạo `POST
 * /v1/events/:slug/reports`, nhưng đó là route Người mua nằm ngoài khu `/v1/admin`, nên không mang
 * `@RequirePlatformAdmin()` và không chịu giới hạn IP bên dưới.
 *
 * Giới hạn IP (Story 4.7-a): có `ADMIN_ALLOWED_CIDRS` thì `AdminIpMiddleware` chặn mọi đường dẫn `/v1/admin` và
 * `/v1/admin/*` (global prefix `v1` tự áp cho middleware) trước mọi guard, theo đường dẫn chứ không theo mô-đun: route
 * khóa/mở khóa `/v1/admin/events|organizations/:id/lock|unlock` ở `FlowsModule` (Story 7.4) cũng bị chặn; không có (chỉ
 * `development`/`test`, schema bắt buộc ở production) thì không giới hạn và log `warn` một lần lúc khởi động. Có thì log
 * `info` một lần với số dải IPv4/IPv6 (không nêu địa chỉ), để kiểm sau deploy là giới hạn đã nạp.
 */
@Module({})
export class AdminModule implements NestModule, OnApplicationBootstrap {
  private readonly logger = new Logger('AdminModule');

  constructor(@Inject(ADMIN_IP_ALLOWLIST) private readonly allowlist: AdminIpAllowlist | null) {}

  static forRoot(config: AdminConfig): DynamicModule {
    const cidrs = config.ADMIN_ALLOWED_CIDRS;
    return {
      module: AdminModule,
      controllers: [
        PaymentServiceAdminController,
        MerchantAdminController,
        DeadLetterAdminController,
        EventReportsAdminController,
        EventReportsController,
      ],
      providers: [
        PaymentServiceQueues,
        { provide: ADMIN_IP_ALLOWLIST, useValue: cidrs ? adminIpAllowlist(cidrs) : null },
        {
          provide: EVENT_REPORTS_CONFIG,
          useValue: { BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET } satisfies EventReportsConfig,
        },
        EventReportsService,
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    if (!this.allowlist) return;
    consumer
      .apply(AdminIpMiddleware)
      .forRoutes({ path: 'admin', method: RequestMethod.ALL }, { path: 'admin/{*path}', method: RequestMethod.ALL });
  }

  onApplicationBootstrap(): void {
    if (!this.allowlist) {
      this.logger.warn('Chưa đặt ADMIN_ALLOWED_CIDRS: /v1/admin/* nhận request từ mọi IP (chỉ được ở development/test)');
      return;
    }
    const { ipv4Ranges, ipv6Ranges } = this.allowlist;
    this.logger.log({ ipv4Ranges, ipv6Ranges }, 'Giới hạn IP /v1/admin/* theo ADMIN_ALLOWED_CIDRS đã bật');
  }
}
