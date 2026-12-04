import { Global, Module, type DynamicModule, type Provider } from '@nestjs/common';
import { OpsAlerts } from '../../platform/alerts/index.js';
import { PaymentLinkLatencyMonitor, type PaymentLinkLatencyAlertSettings } from './link-latency-alert.js';
import { HttpTingeeMasterClient, TINGEE_MASTER } from './master.client.js';
import { HttpTingeeClient, TINGEE_CLIENT, type TingeeClientOptions } from './tingee.client.js';

/**
 * Cấu hình của `tingee` (từ `TINGEE_BASE_URL` của vai api và worker). Credential là của từng BTC, truyền theo từng lời
 * gọi. `linkLatencyAlert` (chỉ vai api, nơi gọi `create-link`): ngưỡng của luật cảnh báo `payment_link_slow` (Story
 * 4.6-e); không đặt thì không có cửa sổ p95 (vai worker).
 */
export type TingeeConfig = Pick<TingeeClientOptions, 'baseUrl'> & {
  /** Key Master của nền tảng (`TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`): ký mọi lời gọi của `TINGEE_MASTER`. */
  master: { clientId: string; secretToken: string };
  linkLatencyAlert?: Pick<PaymentLinkLatencyAlertSettings, 'p95Ms' | 'minSamples'>;
};

/**
 * Cung cấp `TINGEE_CLIENT` và `TINGEE_MASTER` cho mọi mô-đun (adapter duy nhất gọi Tingee, AD-9). Không sở hữu bảng nào. Có
 * `linkLatencyAlert`: thêm `PaymentLinkLatencyMonitor` (báo qua `OpsAlerts` toàn cục của `AlertsModule`) và nối thời
 * lượng `create-link` của adapter vào đó.
 */
@Global()
@Module({})
export class TingeeModule {
  static forRoot(config: TingeeConfig): DynamicModule {
    const alert = config.linkLatencyAlert;
    // Thời lượng `create-link` của cả hai client (key BTC, key Master) vào cùng cửa sổ p95.
    const clientOptions = (monitor?: PaymentLinkLatencyMonitor) => ({
      baseUrl: config.baseUrl,
      ...(monitor ? { onPaymentLinkDuration: (seconds: number, outcome: string) => void monitor.record(seconds, outcome) } : {}),
    });
    const providers: Provider[] = alert
      ? [
          {
            provide: PaymentLinkLatencyMonitor,
            useFactory: (alerts: OpsAlerts) => new PaymentLinkLatencyMonitor(alerts, alert),
            inject: [OpsAlerts],
          },
          {
            provide: TINGEE_CLIENT,
            useFactory: (monitor: PaymentLinkLatencyMonitor) => new HttpTingeeClient(clientOptions(monitor)),
            inject: [PaymentLinkLatencyMonitor],
          },
          {
            provide: TINGEE_MASTER,
            useFactory: (monitor: PaymentLinkLatencyMonitor) =>
              new HttpTingeeMasterClient({ ...clientOptions(monitor), master: config.master }),
            inject: [PaymentLinkLatencyMonitor],
          },
        ]
      : [
          { provide: TINGEE_CLIENT, useFactory: () => new HttpTingeeClient(clientOptions()) },
          { provide: TINGEE_MASTER, useFactory: () => new HttpTingeeMasterClient({ ...clientOptions(), master: config.master }) },
        ];
    return {
      module: TingeeModule,
      providers,
      exports: [TINGEE_CLIENT, TINGEE_MASTER, ...(alert ? [PaymentLinkLatencyMonitor] : [])],
    };
  }
}
