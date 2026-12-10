import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  AssignCheckerRequest,
  CheckerAction,
  Permission,
  type AssignableAccountList,
  type CheckerList,
  type CheckerListItem,
} from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { assignChecker, listAssignableCheckers, listCheckers, setCheckerStatus } from './checkers.flow.js';

/**
 * Người Soát vé của Sự kiện ở tab Check-in (Story 5.6, 11.3): Owner và Thành viên Sự kiện có `checkers.manage`. Mọi
 * response của handler mang `cache-control: no-store`. Không nhận `Idempotency-Key`: gửi lại thu hồi/khôi phục ra cùng
 * trạng thái đích (`204`, không ghi gì); gửi lại lệnh gán gặp `409 EVENT_MEMBER_ASSIGNED`.
 */
@Controller('orgs/:orgId/events/:eventId/checkers')
export class CheckersListController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext, @Param('eventId') eventId: string): Promise<CheckerList> {
    return listCheckers(this.db, ctx, eventId);
  }

  /** Ô chọn "Gán soát vé" (Story 11.3): Tài khoản Thành viên chưa có dòng ở Sự kiện, chỉ tên đăng nhập và tên hiển thị. */
  @Get('assignable')
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  assignable(@Access() ctx: AccessContext, @Param('eventId') eventId: string): Promise<AssignableAccountList> {
    return listAssignableCheckers(this.db, ctx, eventId);
  }

  /** "Gán soát vé" (Story 11.3): đúng bộ Soát vé, không cần xác nhận lại. `201` với dòng mới. */
  @Post()
  @HttpCode(201)
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  assign(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ): Promise<CheckerListItem> {
    const { username } = parseRequest(AssignCheckerRequest, body);
    return assignChecker(this.db, ctx, eventId, username);
  }

  /**
   * "Thu hồi": người đó không quét hay tra tay được nữa từ request kế tiếp. Lời mời email đang chờ gửi tới email của người
   * đó ở Sự kiện bị thu hồi trong cùng transaction (audit `event_invitation.revoked`).
   */
  @Post(':checkerId/revoke')
  @HttpCode(204)
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  async revoke(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('checkerId') checkerId: string,
  ): Promise<void> {
    await setCheckerStatus(this.db, ctx, eventId, checkerId, CheckerAction.REVOKE);
  }

  /**
   * "Khôi phục": người đó quét và tra tay lại được. Sự kiện đã kết thúc → `409 EVENT_ALREADY_ENDED`. Dòng do chính người
   * đó tự "Rời Sự kiện": chỉ Owner khôi phục được, người khác có `checkers.manage` → `403 FORBIDDEN_ROLE`.
   */
  @Post(':checkerId/restore')
  @HttpCode(204)
  @RequirePermission(Permission.CHECKERS_MANAGE)
  @Header('cache-control', 'no-store')
  async restore(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('checkerId') checkerId: string,
  ): Promise<void> {
    await setCheckerStatus(this.db, ctx, eventId, checkerId, CheckerAction.RESTORE);
  }
}
