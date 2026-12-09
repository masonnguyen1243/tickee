import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { FlowsModule } from './flows/index.js';
import { AdminModule } from './modules/admin/index.js';
import { CheckinLookupLimitModule, CheckinModule } from './modules/checkin/index.js';
import { EventAccessModule } from './modules/event-access/index.js';
import { EventModule } from './modules/event/index.js';
import { IdentityModule, IdentityRegistrationPortModule } from './modules/identity/index.js';
import { IntegrationModule } from './modules/integration/index.js';
import { OrderingModule } from './modules/ordering/index.js';
import { OrganizerModule, OrganizerRegistrationPortModule } from './modules/organizer/index.js';
import { PaymentModule } from './modules/payment/index.js';
import { ReportingModule } from './modules/reporting/index.js';
import { TicketingModule, TicketingRoutesModule } from './modules/ticketing/index.js';
import { TingeeModule } from './modules/tingee/index.js';
import { AlertsModule } from './platform/alerts/index.js';
import { APP_CONFIG, type ApiConfig } from './platform/config/index.js';
import { DbModule } from './platform/db/index.js';
import { EmailModule } from './platform/email/index.js';
import { ErrorFilter, HealthController } from './platform/http/index.js';
import { JobsModule } from './platform/jobs/index.js';
import { createLoggerModule, type LoggingOptions } from './platform/logging/index.js';
import { RealtimeModule } from './platform/realtime/index.js';
import { StorageModule } from './platform/storage/index.js';
import { TelemetryModule } from './platform/telemetry/index.js';

/**
 * Gốc DI của vai `api`. Story sau thêm mô-đun miền vào `imports`.
 * Guard toàn cục (session, đồng ý NĐ 13, Quản trị Tingee) do `IdentityModule` đăng ký: route nào không
 * `@Public()` / `@AllowAnonymous()` đều cần đăng nhập và đã đồng ý; route
 * `@RequirePlatformAdmin()` còn cần cờ `platform_admin`. Guard quyền (`@RequirePermission`) do `OrganizerModule` đăng ký,
 * đọc hai cổng: Owner (`OrganizerModule`) và Thành viên Sự kiện (`EventAccessModule`).
 */
@Module({})
export class ApiModule {
  static forRoot(config: ApiConfig, options: Pick<LoggingOptions, 'destination'> = {}): DynamicModule {
    // Một thể hiện mỗi mô-đun, dùng chung với cổng toàn cục của nó (`…RegistrationPortModule.of`).
    const identity = IdentityModule.forRoot(config);
    const organizer = OrganizerModule.forRoot(config);
    return {
      module: ApiModule,
      imports: [
        // Đầu tiên (Story 4.6-a): mẫu route Nest lên span server; tắt SDK sau cùng khi dừng (sau pg-boss).
        TelemetryModule.forRoot({ httpRoutes: true }),
        createLoggerModule({ level: config.LOG_LEVEL, ...options }),
        DbModule.forRoot({ connectionString: config.DATABASE_URL, applicationName: 'tickee-api' }),
        EmailModule.forRoot({ url: config.SMTP_URL, from: config.EMAIL_FROM }),
        // Object storage S3 (Story 4.8-a, toàn cục): ký presigned PUT ảnh Sự kiện và dựng `imageUrl` công khai; không
        // gọi mạng tới storage. Worker không cần.
        StorageModule.forRoot({
          endpoint: config.S3_ENDPOINT,
          region: config.S3_REGION,
          bucket: config.S3_BUCKET,
          accessKeyId: config.S3_ACCESS_KEY_ID,
          secretAccessKey: config.S3_SECRET_ACCESS_KEY,
          forcePathStyle: config.S3_FORCE_PATH_STYLE,
          publicBaseUrl: config.S3_PUBLIC_BASE_URL,
        }),
        // Chỉ enqueue job (cùng `tx` của thay đổi); không bảo trì, không lịch, không handler — việc của vai `worker`.
        JobsModule.forRoot({ connectionString: config.DATABASE_URL, applicationName: 'tickee-api', mode: 'producer' }),
        // Kênh cảnh báo vận hành (Story 4.6-b, toàn cục): `OpsAlerts.raise` ghi dấu chống lặp và enqueue email cho đội vận
        // hành (link chia sẻ thiếu khóa QR, tiền về không khớp Đơn); vai worker gửi email.
        AlertsModule.forRoot(config),
        // Realtime (AD-17, toàn cục): một kết nối `LISTEN` mỗi instance, SSE theo bộ lọc của mô-đun, `/readyz`.
        RealtimeModule.forRoot({ connectionString: config.DATABASE_URL }),
        // Adapter Tingee (`TINGEE_CLIENT`, toàn cục): mọi lời gọi ký bằng credential của từng BTC (`organizer` giải mã).
        // Thời lượng `create-link` nạp vào cửa sổ p95 của luật cảnh báo `payment_link_slow` (Story 4.6-e).
        TingeeModule.forRoot({
          baseUrl: config.TINGEE_BASE_URL,
          master: { clientId: config.TINGEE_MASTER_CLIENT_ID, secretToken: config.TINGEE_MASTER_SECRET_TOKEN },
          linkLatencyAlert: { p95Ms: config.OPS_ALERT_LINK_P95_MS, minSamples: config.OPS_ALERT_LINK_MIN_SAMPLES },
        }),
        identity,
        IdentityRegistrationPortModule.of(identity),
        // Sau IdentityModule: PermissionGuard chạy sau SessionGuard, ConsentGuard và PlatformAdminGuard.
        organizer,
        OrganizerRegistrationPortModule.of(organizer),
        ReportingModule.forRoot(config),
        // Sự kiện (Story 2.7): route BTC dùng `PermissionGuard` toàn cục của OrganizerModule.
        EventModule,
        // Vé và Mã QR vé (Story 3.3, toàn cục): `ordering.markPaid` phát Vé, trang Đơn trả Vé kèm QR.
        TicketingModule.forRoot(config),
        // Link chia sẻ Vé (Story 3.8): `GET /v1/shared-tickets/:token` (công khai), tạo lại link của chủ Vé.
        TicketingRoutesModule,
        // Thành viên Sự kiện (Story 10.1, toàn cục): cổng `EVENT_ACCESS_RESOLVER` mà `PermissionGuard` dùng ở mọi route có
        // quyền; link soát vé của Sự kiện (Story 5.1), thu hồi và khôi phục người Soát vé (Story 5.6).
        EventAccessModule,
        // Sự kiện của Màn quét và stream check-in (Story 5.2, 5.7).
        CheckinModule,
        // Bộ đếm tra tay (Story 5.5, toàn cục): khóa HMAC IP từ `BETTER_AUTH_SECRET`; route tra tay ở flows dùng.
        CheckinLookupLimitModule.forRoot(config),
        // Trạng thái bán công khai (Story 2.11-a): `GET /v1/events/:slug/availability`; phễu mua (Story 3.1); Checkout
        // và tạo Đơn, giữ chỗ (Story 3.2); Đơn 0đ nhận Vé ngay (Story 3.3).
        OrderingModule.forRoot(config),
        // IPN Tingee (Story 3.5): `POST /v1/payments/tingee/ipn/:ipnKey` → `ordering.markPaid` / `markExpired`; IPN lỗi
        // đếm cho luật cảnh báo `ipn_failures` (Story 4.6-e).
        PaymentModule.forRoot(config),
        // Google Sheets (Story 6.4): trạng thái, kết nối, ngắt kết nối (route BTC dùng `PermissionGuard` toàn cục của
        // OrganizerModule) và callback OAuth; chỉ enqueue lần đẩy đầu, worker gọi Google.
        IntegrationModule.forRoot(config),
        // Hạng vé và tồn kho (Story 2.8), sửa thông tin Sự kiện kèm email báo Người mua và số Người mua (Story 3.10):
        // ghi/đọc cả `event` lẫn `ordering` nên controller ở flows.
        FlowsModule,
        // Khu `/v1/admin/*`: guard Quản trị Tingee (cờ `platform_admin`) do IdentityModule đăng ký; giới hạn
        // IP theo `ADMIN_ALLOWED_CIDRS` chạy trước mọi guard (Story 4.7-a). Báo cáo Sự kiện của Người mua (Story 7.3):
        // `POST /v1/events/:slug/reports`, ngoài `/v1/admin`, khóa HMAC IP từ `BETTER_AUTH_SECRET`.
        AdminModule.forRoot(config),
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
    };
  }
}
