import { Controller, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import type { MerchantConflictList } from '@tickee/contracts';
import type { Response } from 'express';
import {
  PlatformAdminAccess,
  platformAdminScope,
  RequirePlatformAdmin,
  type PlatformAdminContext,
} from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { acceptMerchantConflict, listMerchantConflicts } from '../organizer/index.js';

/**
 * Tài khoản nhận tiền cần duyệt của BTC (`conflict`): danh sách và duyệt tay. Cả controller mang
 * `@RequirePlatformAdmin()`; đọc qua `platformAdminScope` (audit `platform_admin.read`), duyệt có audit riêng.
 */
@Controller('admin/organizations')
@RequirePlatformAdmin()
export class MerchantAdminController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** `GET /v1/admin/organizations/merchant-conflicts`: BTC chờ duyệt, chờ lâu nhất trước. */
  @Get('merchant-conflicts')
  conflicts(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MerchantConflictList> {
    res.setHeader('cache-control', 'no-store');
    return this.db.transaction(async (tx) => {
      const reader = await platformAdminScope(tx, ctx, { type: 'merchant_conflicts', id: 'list' });
      return { items: await listMerchantConflicts(reader) };
    });
  }

  /** `POST /v1/admin/organizations/:id/merchant/accept` → 204. */
  @Post(':id/merchant/accept')
  @HttpCode(204)
  async accept(@PlatformAdminAccess() ctx: PlatformAdminContext, @Param('id') id: string): Promise<void> {
    await acceptMerchantConflict(this.db, ctx, id);
  }
}
