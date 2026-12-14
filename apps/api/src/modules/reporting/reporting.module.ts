import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiConfig } from '../../platform/config/index.js';
import { tingeePortalUrl } from '../organizer/index.js';
import { PlatformAdminEventRefundsController } from './platform-admin-event-refunds.controller.js';
import { EventOrdersController } from './event-orders.controller.js';
import { EventOrdersService } from './event-orders.service.js';
import { EventOverviewController } from './event-overview.controller.js';
import { EventSalesController } from './event-sales.controller.js';
import { EventSalesService } from './event-sales.service.js';
import { EventRefundsController } from './event-refunds.controller.js';
import { EventRefundsService } from './event-refunds.service.js';
import { EventOverviewService } from './event-overview.service.js';
import { NoticesController } from './notices.controller.js';
import { NOTICES_SETTINGS, NoticesService, type NoticesSettings } from './notices.service.js';
import { OrganizationLiveController } from './organization-live.controller.js';
import { OrganizationSalesController } from './organization-sales.controller.js';
import { OrganizationSalesService } from './organization-sales.service.js';
import { ReviewQueueController } from './review-queue.controller.js';
import { ReviewQueueService } from './review-queue.service.js';

/** Cấu hình của `reporting` (env vai api): môi trường Tingee, cho link portal trong banner hết Token (Story 4.2). */
export type ReportingConfig = Pick<ApiConfig, 'TINGEE_BASE_URL'>;

/**
 * Báo cáo, thông báo trạng thái (AD-34) kèm stream cấp BTC, Tổng quan Sự kiện, số liệu bán trên thẻ danh sách Sự kiện, tab Đơn (Story 6.1), hàng Cần xử lý
 * (Story 4.3) và danh sách hoàn tiền của Sự kiện đã hủy (Story 7.2; CSV cho Quản trị Tingee dưới `/v1/admin`, Story 7.5)
 * — chỉ đọc qua read model của mô-đun khác (AD-33).
 * Cần `DbModule` và `RealtimeModule` (toàn cục) ở gốc DI.
 */
@Module({})
export class ReportingModule {
  static forRoot(config: ReportingConfig): DynamicModule {
    return {
      module: ReportingModule,
      controllers: [
        NoticesController,
        OrganizationLiveController,
        OrganizationSalesController,
        EventOverviewController,
        EventSalesController,
        EventOrdersController,
        EventRefundsController,
        PlatformAdminEventRefundsController,
        ReviewQueueController,
      ],
      providers: [
        NoticesService,
        EventOverviewService,
        EventSalesService,
        EventOrdersService,
        OrganizationSalesService,
        EventRefundsService,
        ReviewQueueService,
        {
          provide: NOTICES_SETTINGS,
          useValue: { tingeePortalUrl: tingeePortalUrl(config.TINGEE_BASE_URL) } satisfies NoticesSettings,
        },
      ],
    };
  }
}
