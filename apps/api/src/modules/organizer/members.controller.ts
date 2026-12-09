import { Controller, Get, Inject } from '@nestjs/common';
import { Permission, type MemberList } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../platform/access/index.js';
import { MembersService } from './members.service.js';

/**
 * Thành viên cấp BTC (Story 2.4; từ Story 10.1 cấp BTC chỉ có Owner). Chỉ Owner
 * (`members.manage`): Thành viên Sự kiện nhận `FORBIDDEN_ROLE`. Mang `@RequirePermission` nên tự rơi vào bộ test cách ly.
 */
@Controller('orgs/:orgId')
export class MembersController {
  constructor(@Inject(MembersService) private readonly members: MembersService) {}

  @Get('members')
  @RequirePermission(Permission.MEMBERS_MANAGE)
  list(@Access() ctx: AccessContext): Promise<MemberList> {
    return this.members.list(ctx);
  }
}
