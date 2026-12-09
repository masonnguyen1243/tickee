import { Controller, Header, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { CheckerAction, Permission } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { revokePendingEventInvitationsOfUser } from './event-invitations.js';
import { setScannerStatus } from './event-members.js';

/**
 * "Thu hồi" và "Khôi phục" người Soát vé của Sự kiện ở tab Check-in (Story 5.6, FR-26): Owner và Thành viên Sự kiện có
 * `checkers.manage`. Chỉ tác động dòng có tập quyền nằm trong bộ Soát vé; thành viên có quyền khác do Owner quản lý
 * (Story 10.2). Không body, `204`. `checkerId` sai dạng, lạ, của Sự kiện khác hoặc của thành viên có quyền khác → `404
 * NOT_FOUND`. Đã ở trạng thái đích → `204`, không ghi gì. Không nhận `Idempotency-Key`: gửi lại luôn ra cùng trạng thái
 * đích. Danh sách (`GET …/checkers`) ở `flows` (cần tên, email của `identity`).
 */
@Controller('orgs/:orgId/events/:eventId/checkers/:checkerId')
export class CheckersController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Người đó không quét hay tra tay được nữa từ request kế tiếp; nhận lại link vẫn `403 EVENT_ACCESS_REVOKED`. Luôn
   * được. Lời mời email đang chờ gửi tới email của người đó ở Sự kiện bị thu hồi trong cùng transaction (audit
   * `event_invitation.revoked`), như "Thu hồi" ở tab Thành viên: lời mời cũ không dùng được sau "Khôi phục".
   */
  @Post('revoke')
  @HttpCode(204)
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  async revoke(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('checkerId') checkerId: string,
  ): Promise<void> {
    await setScannerStatus(this.db, ctx, eventId, checkerId, CheckerAction.REVOKE, revokePendingEventInvitationsOfUser);
  }

  /**
   * Người đó quét và tra tay lại được. Sự kiện đã kết thúc → `409 EVENT_ALREADY_ENDED`. Dòng do chính người đó tự "Rời
   * Sự kiện" (`CheckerListItem.left`): chỉ Owner khôi phục được, người khác có `checkers.manage` → `403 FORBIDDEN_ROLE`.
   */
  @Post('restore')
  @HttpCode(204)
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  async restore(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('checkerId') checkerId: string,
  ): Promise<void> {
    await setScannerStatus(this.db, ctx, eventId, checkerId, CheckerAction.RESTORE, revokePendingEventInvitationsOfUser);
  }
}
