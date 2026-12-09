import { Global, Module, type DynamicModule } from '@nestjs/common';
import { CheckinEventController } from './checkin-event.controller.js';
import { CHECKIN_CONFIG, CheckinLookupRateLimiter, type CheckinConfig } from './lookup-rate-limit.js';

/**
 * Check-in (Epic 5): Sự kiện của Màn quét (Story 5.2), số check-in theo Hạng vé và stream của nó (Story 5.7). Quyền của
 * route `/v1/checkin/events/:eventId/…` do `PermissionGuard` kiểm qua cổng `EVENT_ACCESS_RESOLVER` của `event-access`
 * (Story 10.1): link soát vé, danh sách và thu hồi người Soát vé nằm ở mô-đun đó. Cần `DbModule` và `RealtimeModule` ở
 * gốc DI.
 */
@Module({
  controllers: [CheckinEventController],
})
export class CheckinModule {}

/**
 * Bộ đếm giới hạn tốc độ tra tay (Story 5.5, AD-31) cho vai api: `CheckinLookupRateLimiter`, toàn cục để route tra tay ở
 * `flows` dùng. Tách khỏi `CheckinModule` (tĩnh) vì cần `config` (khóa HMAC IP). Cần `DbModule` ở gốc DI.
 */
@Global()
@Module({})
export class CheckinLookupLimitModule {
  static forRoot(config: CheckinConfig): DynamicModule {
    return {
      module: CheckinLookupLimitModule,
      providers: [
        { provide: CHECKIN_CONFIG, useValue: { BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET } satisfies CheckinConfig },
        CheckinLookupRateLimiter,
      ],
      exports: [CheckinLookupRateLimiter],
    };
  }
}
