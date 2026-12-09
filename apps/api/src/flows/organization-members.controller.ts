import { Controller, Get, Header, Inject } from '@nestjs/common';
import { Permission, type OrganizationEventMembers } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { listOrganizationEventMembers } from './organization-members.flow.js';

/**
 * Bảng chỉ đọc "ai đang ở Sự kiện nào" của trang Thành viên cấp BTC (Story 10.5-c, FR-4, AD-26). Đòi `members.manage`
 * (quyền cấp BTC: chỉ Owner; Thành viên Sự kiện nhận `403 FORBIDDEN_ROLE`). Ở flows vì ghép `event-access`, `event` và
 * `identity`. Response của handler mang `cache-control: no-store` (quyền và trạng thái đổi phải thấy ở lần tải kế tiếp);
 * lỗi của guard toàn cục trả trước khi `@Header` áp nên không mang header này.
 */
@Controller('orgs/:orgId')
export class OrganizationMembersController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('event-members')
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext): Promise<OrganizationEventMembers> {
    return listOrganizationEventMembers(this.db, ctx);
  }
}
