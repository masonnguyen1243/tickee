import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import {
  IDEMPOTENCY_KEY_HEADER,
  LockedEventCancelRequest,
  type ModeratedOrganizationEventList,
  type EventCancelPreview,
  type LockedEventCancelResult,
} from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { PublicPageQueues } from '../modules/event/index.js';
import { EventCancelledQueues } from '../modules/ordering/index.js';
import { PlatformAdminAccess, RequirePlatformAdmin, type PlatformAdminContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { idempotencyKeyOf, parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import { cancelLockedEvent, platformAdminEventCancelPreview, platformAdminOrganizationEvents } from './locked-event-cancel.flow.js';

/**
 * Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5). Ở flows vì lệnh hủy ghi `event`, `ordering`, `ticketing` và
 * nhật ký khóa của `admin` trong một transaction, còn hai đường đọc đọc `event`, `ordering`, `ticketing`, `organizer`.
 * Route dưới `/v1/admin` nên chịu giới hạn IP của `AdminModule` (middleware khớp theo đường dẫn) và mang
 * `@RequirePlatformAdmin()`. Mọi phản hồi `no-store`. CSV hoàn tiền cho Quản trị Tingee ở `reporting`
 * (`PlatformAdminEventRefundsController`).
 */
@Controller('admin')
@RequirePlatformAdmin()
export class LockedEventCancelController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PublicPageQueues) private readonly publicPageQueues: PublicPageQueues,
    @Inject(EventCancelledQueues) private readonly cancelledQueues: EventCancelledQueues,
  ) {}

  /**
   * Hủy Sự kiện đang bị khóa (hoặc của BTC đang bị khóa). Thứ tự kiểm: header `Idempotency-Key` (uuid, không lưu) → body
   * `LockedEventCancelRequest` (sai → `400 VALIDATION_FAILED`) → Sự kiện (`404 EVENT_NOT_FOUND`, `409 EVENT_STATUS_CONFLICT`,
   * `409 EVENT_NOT_LOCKED`). `200 LockedEventCancelResult`.
   */
  @Post('events/:eventId/cancel')
  @HttpCode(200)
  async cancel(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LockedEventCancelResult> {
    // Đặt trước mọi bước kiểm, để cả lỗi 400 (khóa, body) cũng mang `no-store`.
    res.setHeader('cache-control', 'no-store');
    idempotencyKeyOf(key);
    const { reason } = parseRequest(LockedEventCancelRequest, body);
    await Promise.all([this.publicPageQueues.ready(), this.cancelledQueues.ready()]);
    return cancelLockedEvent(this.db, this.boss, ctx, eventId, reason);
  }

  /** Số Vé `valid` và số Người mua sẽ nhận email nếu hủy lúc này: `{ validTickets, emailBuyers }`. */
  @Get('events/:eventId/cancel-preview')
  cancelPreview(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventCancelPreview> {
    res.setHeader('cache-control', 'no-store');
    return platformAdminEventCancelPreview(this.db, ctx, eventId);
  }

  /**
   * Sự kiện `published`/`hidden`/`cancelled` (không nháp) của BTC, kèm khóa và số Vé `valid` (BTC lạ → `404 NOT_FOUND`).
   */
  @Get('organizations/:orgId/events')
  organizationEvents(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('orgId') organizationId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ModeratedOrganizationEventList> {
    res.setHeader('cache-control', 'no-store');
    return platformAdminOrganizationEvents(this.db, ctx, organizationId);
  }
}
