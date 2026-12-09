import { Controller, Get, Header, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { MembershipList } from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { BOSS } from '../platform/jobs/index.js';
import { leaveEvent } from './event-members.flow.js';
import { listMemberships } from './memberships.flow.js';

/**
 * Route của chính tài khoản đang đăng nhập, ngoài nhánh BTC (`/v1/me/…`): cần đăng nhập (guard toàn cục), không thuộc một
 * BTC nào nên không mang `@RequirePermission`.
 * - `GET /v1/me/memberships` (AD-26): BTC mà tài khoản là Owner, và từng Sự kiện tài khoản là Thành viên Sự kiện `active`
 *   kèm tập quyền. `no-store`: quyền đổi (thu hồi, sửa quyền) phải thấy ngay ở lần tải kế tiếp.
 * - `POST /v1/me/events/:eventId/leave` (Story 10.5): tự rời một Sự kiện. Không dưới `/v1/orgs/:orgId/events/:eventId` vì
 *   guard nhánh Sự kiện chặn người chỉ có quyền Soát vé khi Sự kiện đã kết thúc hoặc hủy (AD-14), mà rời phải làm được ở
 *   mọi trạng thái; handler tự tra dòng của người gọi.
 */
@Controller('me')
export class MembershipsController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(SheetRevocationQueues) private readonly sheetQueues: SheetRevocationQueues,
  ) {}

  @Get('memberships')
  @Header('cache-control', 'no-store')
  memberships(@Req() req: { user: { id: string } }): Promise<MembershipList> {
    return listMemberships(this.db, req.user.id);
  }

  /**
   * "Rời Sự kiện": dòng của người gọi thành `revoked` (audit `event_member.left`); đã rời → `204`, không ghi gì. Không có
   * dòng ở Sự kiện, Sự kiện lạ, id sai dạng, hoặc là Owner của BTC → `404 NOT_FOUND`, cùng một câu. Không nhận
   * `Idempotency-Key`. `no-store` đặt ở đầu handler nên có ở cả response lỗi của flow. Lệnh có thể enqueue email mất
   * quyền Google Sheets (người rời là người cấp) nên chờ queue sẵn sàng trước transaction.
   */
  @Post('events/:eventId/leave')
  @HttpCode(204)
  async leave(
    @Req() req: { user: { id: string } },
    @Param('eventId') eventId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    res.setHeader('cache-control', 'no-store');
    await this.sheetQueues.ready();
    await leaveEvent({ db: this.db, boss: this.boss }, req.user.id, eventId);
  }
}
