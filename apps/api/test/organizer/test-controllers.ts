import { Controller, Get, Post } from '@nestjs/common';
import { DASHBOARD_EVENT_PERMISSIONS, Permission } from '@tickee/contracts';
import { Access, RequirePermission, type AccessContext } from '../../src/platform/access/index.js';

/** `AccessContext` dạng JSON để so trong test: `eventPermissions` (Map) thành object `{ [eventId]: quyền[] }`. */
export const plainAccess = (ctx: AccessContext) => ({
  ...ctx,
  eventPermissions: Object.fromEntries(ctx.eventPermissions),
});

/** Route BTC chỉ Owner (quyền cấp BTC) để kiểm guard; trả lại `AccessContext`. */
@Controller('orgs/:orgId/test-owner-only')
export class OwnerOnlyTestController {
  @Get()
  @RequirePermission(Permission.MEMBERS_MANAGE)
  get(@Access() ctx: AccessContext) {
    return plainAccess(ctx);
  }

  @Post('items/:itemId')
  @RequirePermission(Permission.TOKEN_PURCHASE)
  post(@Access() ctx: AccessContext) {
    return plainAccess(ctx);
  }
}

/**
 * Route gộp cấp BTC (chỉ có `:orgId`, quyền cấp Sự kiện): Owner, hoặc Thành viên Sự kiện có một quyền dashboard ở ít nhất
 * một Sự kiện của BTC.
 */
@Controller('orgs/:orgId/test-events')
export class EventsTestController {
  @Get()
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  get(@Access() ctx: AccessContext) {
    return plainAccess(ctx);
  }
}
