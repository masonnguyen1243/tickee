import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiConfig } from '../../platform/config/index.js';
import { parseCredentialKeys, SecretBox } from '../../platform/crypto/index.js';
import { OrderPaymentsModule } from '../ordering/index.js';
import { DefaultPayoutQueues } from '../organizer/index.js';
import {
  BANK_LINK_WEBHOOK_SETTINGS,
  BankLinkWebhookController,
  type BankLinkWebhookSettings,
} from './bank-link-webhook.controller.js';
import { IPN_SETTINGS, TingeeIpnController, type IpnSettings } from './ipn.controller.js';
import { IPN_FAILURE_ALERT_SETTINGS, IpnFailureMonitor, type IpnFailureAlertSettings } from './ipn-failure-alert.js';
import { IpnProcessor } from './ipn-processor.js';
import { BankLinkWebhookProcessor } from './bank-link-webhook.processor.js';
import { MasterIpnController } from './master-ipn.controller.js';
import { OrderReviewItemsModule } from './order-review-items.js';
import { PaymentServiceResumedWorker } from './payment-service-resumed-worker.js';
import { ReviewActionsController } from './review-actions.controller.js';
import { ReviewActionsService } from './review-actions.js';
import {
  RECONCILIATION_SETTINGS,
  reconciliationSettings,
  ReconciliationWorker,
  type ReconciliationConfig,
} from './reconciliation-worker.js';

/**
 * Cấu hình của `payment` ở vai api: khóa giải mã Secret Token Tingee của BTC để kiểm chữ ký IPN, và ngưỡng của luật
 * cảnh báo `ipn_failures` (Story 4.6-e).
 */
export type PaymentConfig = Pick<ApiConfig, 'TINGEE_CREDENTIAL_KEYS' | 'OPS_ALERT_IPN_FAILURES' | 'TINGEE_MASTER_CLIENT_ID'>;

/**
 * Lõi xử lý IPN (`IpnProcessor`, Story 3.5) không có controller, không cần cấu hình: vai worker import để Đối soát bù
 * (Story 4.1) đi cùng đường xử lý với IPN. Cần `DbModule` và `TicketingModule` (toàn cục: phát Vé trong `markPaid`) ở gốc
 * DI. Kèm cổng toàn cục `ORDER_REVIEW_ITEMS` (Story 7.1, `OrderReviewItemsModule`) cho `ordering` ở cả hai vai.
 */
@Module({ imports: [OrderPaymentsModule, OrderReviewItemsModule], providers: [IpnProcessor], exports: [IpnProcessor] })
export class PaymentProcessingModule {}

/** Cấu hình job nền của `payment` ở vai worker: khóa giải mã credential Tingee và cờ Đối soát bù. */
export type PaymentJobsConfig = ReconciliationConfig;

/**
 * Job nền của `payment` cho vai worker: Đối soát bù (Story 4.1, `ReconciliationWorker` trên lõi xử lý IPN) và job "đã mở
 * lại" dịch vụ thanh toán của BTC (Story 4.2, `PaymentServiceResumedWorker`: enqueue job tra cho mọi Đơn còn mở). Cần
 * `DbModule`, `JobsModule`, `TingeeModule` và `TicketingModule` (toàn cục) ở gốc DI.
 */
@Module({})
export class PaymentJobsModule {
  static forRoot(config: PaymentJobsConfig): DynamicModule {
    return {
      module: PaymentJobsModule,
      imports: [PaymentProcessingModule],
      providers: [
        {
          provide: RECONCILIATION_SETTINGS,
          useFactory: () =>
            reconciliationSettings({
              TINGEE_CREDENTIAL_KEYS: config.TINGEE_CREDENTIAL_KEYS,
              TINGEE_ORDER_STATUS_QUERY: config.TINGEE_ORDER_STATUS_QUERY,
            }),
        },
        ReconciliationWorker,
        PaymentServiceResumedWorker,
      ],
    };
  }
}

/**
 * `payment` ở vai api: endpoint IPN Tingee `POST /v1/payments/tingee/ipn/:ipnKey` (`@Public`, Story 3.5) trên lõi xử lý,
 * IPN chung ký bằng key Master `POST /v1/payments/tingee/ipn` (`MasterIpnController`, tìm BTC theo `merchantId`),
 * và thao tác của Owner/Thành viên Sự kiện có quyền trên mục Cần xử lý `POST /v1/orgs/:orgId/review-items/:itemId/{approve,reject,refund,
 * dismiss,match}` (Story 4.4-a, 4.4-b). Bộ đếm IPN lỗi của luật cảnh báo `ipn_failures` (Story 4.6-e) báo qua
 * `OpsAlerts` (toàn cục, `AlertsModule`). Cần thêm ở gốc DI những gì `PaymentProcessingModule` cần.
 */
@Module({})
export class PaymentModule {
  static forRoot(config: PaymentConfig): DynamicModule {
    return {
      module: PaymentModule,
      imports: [PaymentProcessingModule, OrderPaymentsModule],
      controllers: [TingeeIpnController, MasterIpnController, BankLinkWebhookController, ReviewActionsController],
      providers: [
        {
          provide: IPN_SETTINGS,
          useFactory: (): IpnSettings => ({ secretBox: new SecretBox(parseCredentialKeys(config.TINGEE_CREDENTIAL_KEYS)) }),
        },
        {
          provide: IPN_FAILURE_ALERT_SETTINGS,
          useValue: { threshold: config.OPS_ALERT_IPN_FAILURES } satisfies IpnFailureAlertSettings,
        },
        IpnFailureMonitor,
        // Webhook liên kết ngân hàng (một URL chung, ký bằng key Master); `DefaultPayoutQueues` để enqueue email đổi mặc định.
        { provide: BANK_LINK_WEBHOOK_SETTINGS, useValue: { masterClientId: config.TINGEE_MASTER_CLIENT_ID } satisfies BankLinkWebhookSettings },
        DefaultPayoutQueues,
        BankLinkWebhookProcessor,
        ReviewActionsService,
      ],
    };
  }
}
