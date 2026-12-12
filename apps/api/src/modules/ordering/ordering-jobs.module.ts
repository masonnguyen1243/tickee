import { Module, type DynamicModule } from '@nestjs/common';
import { BuyerEmailWorker, ORDERING_JOBS_CONFIG, type OrderingJobsConfig } from './buyer-email-jobs.js';
import { EventCancelledWorker } from './event-cancelled-jobs.js';
import { EventChangeEmailWorker } from './event-change-email-jobs.js';
import {
  ISSUANCE_DROP_SETTINGS,
  IssuanceDropRuleRegistration,
  issuanceDropSettings,
  type IssuanceDropConfig,
} from './issuance-drop-rule.js';
import { OrderExpiryWorker } from './order-jobs.js';
import { OrderSafetyNetWorker } from './safety-net-jobs.js';

/**
 * Job nền của `ordering` cho vai `worker`: hết hạn Giữ chỗ ((a) và (c)), email Người mua (Story 3.8: email Vé, email
 * tiền về muộn hết chỗ; Story 7.1: email hủy), email báo Sự kiện đổi giờ hoặc địa điểm (Story 3.10), job gốc sau khi
 * hủy Sự kiện (Story 7.1: fan-out email hủy và Google Sheets), lưới an toàn định kỳ (Story 4.6-c: quét Đơn quá hạn mỗi
 * phút, đối chiếu tồn kho mỗi 10 phút) và luật cảnh báo `ticket_issuance_drop` đăng ký vào job quét của
 * `platform/alerts` (Story 4.6-e). Cần `DbModule`, `JobsModule`, `EmailModule`, `TicketingModule`, `AlertsModule` và
 * cổng `ORDER_REVIEW_ITEMS` (toàn cục: `payment` cài, vai worker nạp qua `PaymentJobsModule`) ở gốc DI; `config` cho
 * origin web của link trong email và ngưỡng của luật. Không cần cấu hình Tingee. Tách khỏi `order-jobs.ts` vì lưới an
 * toàn import hàm hết hạn của file đó.
 */
@Module({})
export class OrderingJobsModule {
  static forRoot(config: OrderingJobsConfig & IssuanceDropConfig): DynamicModule {
    return {
      module: OrderingJobsModule,
      providers: [
        {
          provide: ORDERING_JOBS_CONFIG,
          useValue: {
            WEB_ORIGIN: config.WEB_ORIGIN,
            TINGEE_SUPPORT_CONTACT: config.TINGEE_SUPPORT_CONTACT,
          } satisfies OrderingJobsConfig,
        },
        { provide: ISSUANCE_DROP_SETTINGS, useValue: issuanceDropSettings(config) },
        OrderExpiryWorker,
        BuyerEmailWorker,
        EventChangeEmailWorker,
        EventCancelledWorker,
        OrderSafetyNetWorker,
        IssuanceDropRuleRegistration,
      ],
    };
  }
}
