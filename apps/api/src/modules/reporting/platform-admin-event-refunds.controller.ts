import { Controller, Get, Inject, Logger, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PlatformAdminAccess, RequirePlatformAdmin, type PlatformAdminContext } from '../../platform/access/index.js';
import { sendCsv } from './csv-response.js';
import { EventRefundsService } from './event-refunds.service.js';

/**
 * CSV danh sách hoàn tiền của Sự kiện đã hủy cho Quản trị Tingee (Story 7.5): sau khi Tingee hủy Sự kiện đang bị khóa,
 * Quản trị Tingee tải danh sách người cần hoàn để theo dõi BTC. Chỉ CSV, không có danh sách dạng trang ở `/admin`. Route
 * dưới `/v1/admin` nên chịu giới hạn IP của `AdminModule` (middleware khớp theo đường dẫn) và mang
 * `@RequirePlatformAdmin()`. Ở `reporting` vì chỉ `reporting` có `EventRefundsService`.
 */
@Controller('admin')
@RequirePlatformAdmin()
export class PlatformAdminEventRefundsController {
  private readonly logger = new Logger('PlatformAdminEventRefundsController');

  constructor(@Inject(EventRefundsService) private readonly refunds: EventRefundsService) {}

  /**
   * `GET /v1/admin/events/:eventId/refunds/export`: cùng file với CSV hoàn tiền của BTC (`hoan-tien-<slug>-<mốc>.csv`,
   * UTF-8 có BOM, stream theo lô, `no-store`). Lỗi `404`/`409` là JSON, trước khi gửi header CSV; audit
   * `platform_admin.read` ghi trước byte đầu tiên.
   */
  @Get('events/:eventId/refunds/export')
  async export(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Res() res: Response,
  ): Promise<void> {
    // Lỗi JSON (`404`/`409`) cũng không lưu cache; `sendCsv` đặt lại header khi gửi file.
    res.setHeader('cache-control', 'no-store');
    const csv = await this.refunds.exportCsvForPlatformAdmin(ctx, eventId);
    await sendCsv(res, csv, {
      logger: this.logger,
      ids: { eventId },
      failureMessage: 'Xuất CSV danh sách hoàn tiền (Quản trị Tingee) dừng giữa chừng',
    });
  }
}
