import { Module, type DynamicModule } from '@nestjs/common';
import { tingeePortalUrl } from '../tingee/index.js';
import { EventPayoutWorker } from './event-payout-jobs.js';
import { MemberAccountNoticeWorker } from './member-account-notice-jobs.js';
import {
  PAYMENT_SERVICE_SETTINGS,
  PaymentServiceProbeWorker,
  PaymentServiceProber,
  PaymentServiceQueues,
  paymentServiceSettings,
} from './payment-service.js';
import {
  OWNERSHIP_TRANSFER_EMAIL_SETTINGS,
  OwnershipTransferInvitationWorker,
  OwnershipTransferredWorker,
  OwnershipTransferStartedWorker,
} from './ownership-transfer-jobs.js';
import { DefaultPayoutWorker } from './payout-default-jobs.js';
import { TokenAlertQueues } from './token-alert.js';
import { TOKEN_ALERT_EMAIL_SETTINGS, TokenAlertEmailWorker, TokenAlertScanWorker } from './token-alert-jobs.js';
import { TOKEN_SETTINGS, TokenReader, tokenSettings } from './token.service.js';

export interface OrganizerJobsConfig {
  WEB_ORIGIN: string;
  /** Giải mã key Tingee của BTC cho job dò dịch vụ thanh toán (Story 4.2) và job dò Token (Story 4.5-b). */
  TINGEE_CREDENTIAL_KEYS: string;
  /** Môi trường Tingee: link portal Tingee (mua Token) trong email cảnh báo Token (Story 4.5-b). */
  TINGEE_BASE_URL: string;
}

/**
 * Job nền của `organizer` cho vai `worker` (email cảnh báo đổi tài khoản nhận tiền mặc định và của Sự kiện, job cron dò
 * dịch vụ thanh toán của BTC bị ngắt — Story 4.2; job cron dò Token mỗi giờ và email cảnh báo Token dưới ngưỡng — Story
 * 4.5-b; email mời nhận quyền Owner và email báo quyền Owner đã chuyển — Story 10.5-a; email tóm tắt Tài khoản Thành viên —
 * Story 11.2).
 * Cần `DbModule`, `JobsModule`, `EmailModule` và `TingeeModule` (toàn cục) ở gốc DI.
 */
@Module({})
export class OrganizerJobsModule {
  static forRoot(config: OrganizerJobsConfig): DynamicModule {
    return {
      module: OrganizerJobsModule,
      providers: [
        DefaultPayoutWorker,
        EventPayoutWorker,
        { provide: PAYMENT_SERVICE_SETTINGS, useFactory: () => paymentServiceSettings(config) },
        PaymentServiceQueues,
        PaymentServiceProber,
        PaymentServiceProbeWorker,
        // Cảnh báo Token (Story 4.5-b): job dò đọc như `GET …/token` (`TokenReader`) rồi đánh giá ngưỡng.
        { provide: TOKEN_SETTINGS, useFactory: () => tokenSettings(config) },
        {
          provide: TOKEN_ALERT_EMAIL_SETTINGS,
          useFactory: () => ({
            webOrigin: config.WEB_ORIGIN,
            tingeePortalUrl: tingeePortalUrl(config.TINGEE_BASE_URL),
          }),
        },
        TokenAlertQueues,
        TokenReader,
        TokenAlertScanWorker,
        TokenAlertEmailWorker,
        // Chuyển quyền Owner (Story 10.5-a): email mời (token sinh lúc gửi) và email báo Owner cũ, Owner mới.
        { provide: OWNERSHIP_TRANSFER_EMAIL_SETTINGS, useFactory: () => ({ webOrigin: config.WEB_ORIGIN }) },
        OwnershipTransferInvitationWorker,
        OwnershipTransferredWorker,
        OwnershipTransferStartedWorker,
        // Email tóm tắt thao tác Tài khoản Thành viên cho Owner (Story 11.2, AD-12).
        MemberAccountNoticeWorker,
      ],
    };
  }
}
