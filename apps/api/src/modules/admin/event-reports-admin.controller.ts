import { Controller, Get, Headers, HttpCode, Inject, Param, Post, Query, Res } from '@nestjs/common';
import {
  EventReportGroupQuery,
  IDEMPOTENCY_KEY_HEADER,
  type EventReportGroup,
  type EventReportGroupDetail,
  type EventReportsCloseResult,
} from '@tickee/contracts';
import type { Response } from 'express';
import {
  PlatformAdminAccess,
  platformAdminScope,
  RequirePlatformAdmin,
  type PlatformAdminContext,
} from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { idempotencyKeyOf, parseRequest } from '../../platform/http/index.js';
import { closeEventReports, eventReportGroupDetail, listEventReportGroups } from './event-reports-admin.service.js';

/**
 * Mục Báo cáo của Quản trị Tingee (Story 7.4, FR-35): danh sách nhóm theo Sự kiện, chi tiết nhóm, "Đánh dấu đã xử lý".
 * Cả controller mang `@RequirePlatformAdmin()` (cờ `platform_admin`, 2FA đã bật, session đã qua lớp hai) và nằm dưới
 * `/v1/admin` (giới hạn IP của `AdminModule`). Mỗi request (kể cả "Đánh dấu đã xử lý", vì đọc Sự kiện của một BTC) ghi
 * đúng một dòng audit `platform_admin.read` qua `platformAdminScope`, cùng `tx` với truy vấn; `GET` trả
 * `cache-control: no-store`. Khóa/mở khóa ở
 * `flows/moderation.controller.ts` (ghi nhiều mô-đun).
 */
@Controller('admin/event-reports')
@RequirePlatformAdmin()
export class EventReportsAdminController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** `GET /v1/admin/event-reports?status=pending|all` (mặc định `pending`): nhóm có báo cáo mới nhất trước. */
  @Get()
  list(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Query() query: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventReportGroup[]> {
    const { status } = parseRequest(EventReportGroupQuery, query);
    // Báo cáo của nhiều BTC: không cho cache.
    res.setHeader('cache-control', 'no-store');
    return this.db.transaction(async (tx) => {
      const reader = await platformAdminScope(tx, ctx, { type: 'event_report_groups', id: status });
      return listEventReportGroups(reader, status);
    });
  }

  /** `GET /v1/admin/event-reports/:eventId`: Sự kiện nháp hoặc id sai → `404 EVENT_NOT_FOUND`. */
  @Get(':eventId')
  detail(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventReportGroupDetail> {
    // Nội dung báo cáo và nhật ký khóa: không cho cache.
    res.setHeader('cache-control', 'no-store');
    return this.db.transaction(async (tx) => {
      const reader = await platformAdminScope(tx, ctx, { type: 'event_report_group', id: eventId });
      return eventReportGroupDetail(reader, eventId);
    });
  }

  /**
   * `POST /v1/admin/event-reports/:eventId/close` (header `Idempotency-Key` bắt buộc, không lưu; không body) → `200
   * EventReportsCloseResult`. Thiếu/sai khóa → `400 VALIDATION_FAILED`; Sự kiện nháp hoặc id sai → `404 EVENT_NOT_FOUND`.
   */
  @Post(':eventId/close')
  @HttpCode(200)
  close(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventReportsCloseResult> {
    idempotencyKeyOf(key);
    res.setHeader('cache-control', 'no-store');
    return closeEventReports(this.db, ctx, eventId);
  }
}
