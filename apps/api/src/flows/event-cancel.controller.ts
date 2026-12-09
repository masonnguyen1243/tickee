import { Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { Permission, type EventCancelPreview, type EventDetail } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { PublicPageQueues } from '../modules/event/index.js';
import { EventCancelledQueues } from '../modules/ordering/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { BOSS } from '../platform/jobs/index.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../platform/storage/index.js';
import { cancelEvent, eventCancelPreview } from './event-cancel.flow.js';

/**
 * Hủy Sự kiện (Story 7.1), Owner và Thành viên Sự kiện có `event.lifecycle`. Đặt ở flows vì lệnh hủy ghi `event`, `ordering` và
 * `ticketing` trong một transaction, còn số liệu xem trước đọc Vé của `ticketing` và Đơn của `ordering`. Sự kiện lạ, sai
 * dạng hoặc của BTC khác → 403 `NOT_A_MEMBER` (guard). Lệnh hủy không có body, chờ hai queue nó enqueue (revalidate trang công
 * khai, job gốc `ordering.event-cancelled`) sẵn sàng ngoài transaction rồi mới chạy flow. Các route khác của Sự kiện ở
 * `modules/event/events.controller.ts` và `event-edit.controller.ts`.
 */
@Controller('orgs/:orgId/events/:eventId')
export class EventCancelController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PublicPageQueues) private readonly publicPageQueues: PublicPageQueues,
    @Inject(EventCancelledQueues) private readonly cancelledQueues: EventCancelledQueues,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /** Hủy (không body): `published`/`hidden` → `cancelled`, kèm Đơn và Vé; không hoàn tác. Trả `EventDetail`. */
  @Post('cancel')
  @HttpCode(200)
  @RequirePermission(Permission.EVENT_LIFECYCLE)
  async cancel(@Access() ctx: AccessContext, @Param('eventId') eventId: string): Promise<EventDetail> {
    await Promise.all([this.publicPageQueues.ready(), this.cancelledQueues.ready()]);
    return cancelEvent(this.db, this.boss, this.storage, ctx, eventId);
  }

  /** Số Vé `valid` và số Người mua sẽ nhận email nếu hủy lúc này: `{ validTickets, emailBuyers }`. */
  @Get('cancel-preview')
  @RequirePermission(Permission.EVENT_LIFECYCLE)
  preview(@Access() ctx: AccessContext, @Param('eventId') eventId: string): Promise<EventCancelPreview> {
    return eventCancelPreview(this.db, ctx, eventId);
  }
}
