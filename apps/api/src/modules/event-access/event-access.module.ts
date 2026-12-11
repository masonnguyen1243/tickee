import { Global, Module } from '@nestjs/common';
import { EVENT_ACCESS_RESOLVER } from '../../platform/access/index.js';
import { EventMemberAccessResolver } from './event-access-resolver.impl.js';

/**
 * Thành viên Sự kiện (Epic 10, AD-10, AD-26, AD-30): sở hữu `event_members`, cài cổng `EVENT_ACCESS_RESOLVER` mà
 * `PermissionGuard` (guard toàn cục của `OrganizerModule`) dùng ở mọi route có quyền. Thu hồi, khôi phục và gán người
 * Soát vé ở `flows/checkers.controller.ts` (Story 11.3:
 * cần kiểm lại Owner của `organizer` và khóa tài khoản của `identity`). Toàn cục vì guard lấy DI trong scope
 * của `OrganizerModule`. Cần `DbModule` ở gốc DI.
 */
@Global()
@Module({
  providers: [{ provide: EVENT_ACCESS_RESOLVER, useClass: EventMemberAccessResolver }],
  exports: [EVENT_ACCESS_RESOLVER],
})
export class EventAccessModule {}
