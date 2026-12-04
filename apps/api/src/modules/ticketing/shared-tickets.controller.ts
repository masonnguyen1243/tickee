import { Controller, Get, Header, Inject, Param } from '@nestjs/common';
import type { SharedTicketView } from '@tickee/contracts';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { Public } from '../../platform/http/index.js';
import { TicketsService } from './tickets.service.js';

/**
 * Link chia sẻ Vé (Story 3.8, AD-29): `GET /v1/shared-tickets/:token` (`@Public`, `shareScope`): ai cầm link thấy đúng
 * một Vé, không PII. Chỉ đọc; người mua không còn phiên nên không còn đường "tạo lại link" (spec 6.8). Mọi response `cache-control: no-store` (Mã QR vé, token). Log request che token trong đường dẫn (`pino-options.ts`).
 */
@Controller()
export class SharedTicketsController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TicketsService) private readonly tickets: TicketsService,
  ) {}

  /**
   * `GET /v1/shared-tickets/:token`: `SharedTicketView` (Mã QR vé, Sự kiện, Hạng vé, "Vé k/N", trạng thái). Token sai,
   * Vé hủy, Sự kiện hủy, quá `effective_end_at`, khóa QR của Vé không có trong `TICKET_QR_KEYS` → cùng một `404
   * SHARED_TICKET_NOT_FOUND`.
   */
  @Public()
  @Get('shared-tickets/:token')
  @Header('cache-control', 'no-store')
  @Header('referrer-policy', 'no-referrer')
  shared(@Param('token') token: string): Promise<SharedTicketView> {
    return this.tickets.sharedTicket(this.db.orm, token);
  }
}
