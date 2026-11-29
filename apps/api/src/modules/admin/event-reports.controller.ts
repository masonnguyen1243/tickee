import { Body, Controller, Header, Headers, Inject, Param, Post, Req, Res } from '@nestjs/common';
import { EventReportOutcome, IDEMPOTENCY_KEY_HEADER, type EventReportResult } from '@tickee/contracts';
import type { Request, Response } from 'express';
import { clientIp } from '../../platform/http/index.js';
import { EventReportsService } from './event-reports.service.js';

/**
 * Request đã qua guard session (route không `@Public`): `req.user` là user của session. Đọc trực tiếp, không import
 * `identity` (AD-10).
 */
type ReporterRequest = Request & { user: { id: string } };

/**
 * Báo cáo Sự kiện của Người mua (Story 7.3, FR-35). Route thuộc `admin` nhưng không nằm dưới `/v1/admin` (guard Quản trị
 * Tingee và giới hạn IP của khu đó chỉ dành cho Quản trị Tingee). Cần đăng nhập, đã qua lớp hai (nếu bật 2FA) và đã đồng
 * ý NĐ 13 (guard toàn cục của `identity`); không `@Public()`, không `@RequirePermission`: mọi tài khoản báo cáo được, kể
 * cả Owner/Admin/CTV của chính BTC tổ chức Sự kiện.
 */
@Controller()
export class EventReportsController {
  constructor(@Inject(EventReportsService) private readonly reports: EventReportsService) {}

  /**
   * `POST /v1/events/:slug/reports` (header `Idempotency-Key`, body `EventReportRequest`): `201 { result: 'created' }`
   * báo cáo mới; `200 { result: 'already_open' }` khi người gửi đã có báo cáo mở cho Sự kiện (không ghi gì). Lỗi: `400
   * VALIDATION_FAILED` (khóa hoặc body), `404 EVENT_NOT_FOUND`, `429 EVENT_REPORT_RATE_LIMITED`. Phản hồi chỉ có kết quả
   * của chính người gửi, `no-store`.
   */
  @Post('events/:slug/reports')
  @Header('cache-control', 'no-store')
  async create(
    @Param('slug') slug: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Req() req: ReporterRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventReportResult> {
    const result = await this.reports.create({ userId: req.user.id, ip: clientIp(req) }, slug, key, body);
    res.status(result.result === EventReportOutcome.CREATED ? 201 : 200);
    return result;
  }
}
