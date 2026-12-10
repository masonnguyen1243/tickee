import { Body, Controller, Delete, Get, Header, Headers, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import {
  CreateMemberAccountRequest,
  ErrorCode,
  IDEMPOTENCY_KEY_HEADER,
  Permission,
  REAUTH_HEADER,
  ResetMemberAccountPasswordRequest,
  type MemberAccountList,
  type MemberAccountSummary,
  type RateLimitedDetails,
} from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { MemberAccountPort, reauthProof, type SessionRequest } from '../modules/identity/index.js';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import { MemberAccountNoticeQueues } from '../modules/organizer/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { AppError, idempotencyKeyOf, parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import {
  createMemberAccount,
  deleteMemberAccountById,
  disableMemberAccountById,
  enableMemberAccountById,
  listMemberAccounts,
  resetMemberAccountPasswordById,
  unlockMemberAccountSignInById,
  type MemberAccountsDeps,
} from './member-accounts.flow.js';

/**
 * Trang Thành viên cấp BTC (Story 11.2, AD-26): Owner quản lý Tài khoản Thành viên dưới `/v1/orgs/:orgId/member-accounts`.
 * Mọi route đòi `members.manage` (chỉ Owner: Thành viên Sự kiện nhận `403 FORBIDDEN_ROLE`; Tài khoản Thành viên bị
 * `MemberAccountGuard` chặn `403`). Tạo, đặt lại mật khẩu, mở khóa cần grant nhóm `member_accounts` ở header
 * `REAUTH_HEADER` (kiểm sau quyền, thiếu → `403 REAUTH_REQUIRED`); khóa, xóa, gỡ tạm khóa không cần. Response của handler
 * mang `cache-control: no-store`. Lệnh có thể enqueue (email tóm tắt, mất quyền Google Sheets) chờ queue sẵn sàng trước
 * transaction. Mật khẩu không bao giờ có trong response.
 */
@Controller('orgs/:orgId/member-accounts')
export class MemberAccountsController {
  private readonly deps: MemberAccountsDeps;

  constructor(
    @Inject(DATABASE) db: Database,
    @Inject(BOSS) boss: PgBoss,
    @Inject(MemberAccountPort) accounts: MemberAccountPort,
    @Inject(MemberAccountNoticeQueues) private readonly noticeQueues: MemberAccountNoticeQueues,
    @Inject(SheetRevocationQueues) private readonly sheetQueues: SheetRevocationQueues,
  ) {
    this.deps = { db, boss, accounts };
  }

  @Get()
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext): Promise<MemberAccountList> {
    return listMemberAccounts(this.deps, ctx);
  }

  /**
   * "Tạo tài khoản": `201` với tài khoản mới; cùng `Idempotency-Key` đã tạo → `200` với tài khoản đó (không mật khẩu, không
   * tạo thêm). Tạo quá nhanh → `429 RATE_LIMITED` kèm header `Retry-After`.
   */
  @Post()
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async create(
    @Access() ctx: AccessContext,
    @Body() body: unknown,
    @Headers(IDEMPOTENCY_KEY_HEADER) rawKey: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MemberAccountSummary> {
    const key = idempotencyKeyOf(rawKey).toLowerCase();
    const input = parseRequest(CreateMemberAccountRequest, body);
    await this.noticeQueues.ready();
    try {
      const { account, created } = await createMemberAccount(
        this.deps,
        ctx,
        input,
        key,
        reauthProof(req, reauthToken),
      );
      res.status(created ? 201 : 200);
      return account;
    } catch (err) {
      if (err instanceof AppError && err.code === ErrorCode.RATE_LIMITED) {
        res.setHeader('retry-after', String((err.details as RateLimitedDetails).retryAfterSeconds));
      }
      throw err;
    }
  }

  /** "Khóa": request kế tiếp của người đó nhận `403 ACCOUNT_DISABLED`. Đã khóa → `204`, không ghi gì. */
  @Post(':accountId/disable')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async disable(@Access() ctx: AccessContext, @Param('accountId') accountId: string): Promise<void> {
    await disableMemberAccountById(this.deps, ctx, accountId);
  }

  /** "Mở khóa" (grant nhóm). Đang mở → `204`, không ghi gì. */
  @Post(':accountId/enable')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async enable(
    @Access() ctx: AccessContext,
    @Param('accountId') accountId: string,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<void> {
    await this.noticeQueues.ready();
    await enableMemberAccountById(this.deps, ctx, accountId, reauthProof(req, reauthToken));
  }

  /** "Đặt lại mật khẩu" (grant nhóm): người đó bị đăng xuất ở mọi thiết bị. */
  @Post(':accountId/reset-password')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async resetPassword(
    @Access() ctx: AccessContext,
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<void> {
    const { password } = parseRequest(ResetMemberAccountPasswordRequest, body);
    await this.noticeQueues.ready();
    await resetMemberAccountPasswordById(this.deps, ctx, accountId, password, reauthProof(req, reauthToken));
  }

  /** "Gỡ tạm khóa" đăng nhập. Không tạm khóa → `204`, không ghi gì. */
  @Post(':accountId/unlock-sign-in')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async unlockSignIn(@Access() ctx: AccessContext, @Param('accountId') accountId: string): Promise<void> {
    await unlockMemberAccountSignInById(this.deps, ctx, accountId);
  }

  /** "Xóa": thu hồi mọi Sự kiện, xóa mọi session; tên đăng nhập không dùng lại được. */
  @Delete(':accountId')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async remove(@Access() ctx: AccessContext, @Param('accountId') accountId: string): Promise<void> {
    await this.sheetQueues.ready();
    await deleteMemberAccountById(this.deps, ctx, accountId);
  }
}
