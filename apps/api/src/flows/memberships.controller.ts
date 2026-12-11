import { Controller, Get, Header, Inject, Req } from '@nestjs/common';
import type { MembershipList } from '@tickee/contracts';
import { DATABASE, type Database } from '../platform/db/index.js';
import { listMemberships } from './memberships.flow.js';

/**
 * Route của chính tài khoản đang đăng nhập, ngoài nhánh BTC (`/v1/me/…`): cần đăng nhập (guard toàn cục), không thuộc một
 * BTC nào nên không mang `@RequirePermission`.
 * - `GET /v1/me/memberships` (AD-26): BTC mà tài khoản là Owner, và từng Sự kiện tài khoản là Thành viên Sự kiện `active`
 *   kèm tập quyền. `no-store`: quyền đổi (thu hồi, sửa quyền) phải thấy ngay ở lần tải kế tiếp.
 * Không có "Rời Sự kiện" (gỡ ở Story 11.5): chỉ Owner hay người quản lý CTV thu hồi.
 */
@Controller('me')
export class MembershipsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('memberships')
  @Header('cache-control', 'no-store')
  memberships(@Req() req: { user: { id: string } }): Promise<MembershipList> {
    return listMemberships(this.db, req.user.id);
  }
}
