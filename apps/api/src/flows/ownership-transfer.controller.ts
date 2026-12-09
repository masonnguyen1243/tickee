import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import {
  InviteOwnershipTransferRequest,
  OwnershipTransferTokenRequest,
  Permission,
  REAUTH_HEADER,
  type AcceptedOwnershipTransfer,
  type OwnershipTransferPreview,
  type OwnershipTransferResponse,
} from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { OptionalAuth, reauthProof, type SessionRequest } from '../modules/identity/index.js';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import {
  OwnershipTransferInvitationQueues,
  OwnershipTransferredQueues,
  OwnershipTransferStartedQueues,
} from '../modules/organizer/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import {
  acceptOwnershipTransfer,
  cancelOwnershipTransfer,
  getOwnershipTransfer,
  inviteOwnershipTransfer,
  previewOwnershipTransfer,
  resendOwnershipTransfer,
  type OwnershipTransferDeps,
} from './ownership-transfer.flow.js';

/**
 * Chuyển quyền Owner, phía Owner (Story 10.5-a, FR-4, AD-26): xem lời mời đang chờ, mời một email, hủy, gửi lại email. Mọi route đòi
 * `members.manage` (quyền cấp BTC: chỉ Owner; Thành viên Sự kiện nhận `403 FORBIDDEN_ROLE`). Response của handler mang
 * `cache-control: no-store`; lỗi của guard toàn cục trả trước khi `@Header` áp nên không mang header này. Không nhận
 * `Idempotency-Key`: mời lại thay lời mời cũ, hủy lặp trả `204`.
 */
@Controller('orgs/:orgId')
export class OwnershipTransferController {
  private readonly deps: OwnershipTransferDeps;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) boss: PgBoss,
    @Inject(OwnershipTransferInvitationQueues) private readonly invitationQueues: OwnershipTransferInvitationQueues,
    @Inject(OwnershipTransferStartedQueues) private readonly startedQueues: OwnershipTransferStartedQueues,
  ) {
    this.deps = { db, boss };
  }

  @Get('ownership-transfer')
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  get(@Access() ctx: AccessContext): Promise<OwnershipTransferResponse> {
    return getOwnershipTransfer(this.db, ctx);
  }

  /**
   * Mời một email nhận quyền Owner. Cần lần xác nhận lại trong header `REAUTH_HEADER` (thiếu → `REAUTH_REQUIRED`) và tên
   * BTC gõ lại khớp tên hiện tại. Email gửi qua job enqueue trong cùng transaction.
   */
  @Post('ownership-transfer')
  @HttpCode(201)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async invite(
    @Access() ctx: AccessContext,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<OwnershipTransferResponse> {
    const input = parseRequest(InviteOwnershipTransferRequest, body);
    await Promise.all([this.invitationQueues.ready(), this.startedQueues.ready()]);
    return inviteOwnershipTransfer(this.deps, ctx, input, reauthProof(req, reauthToken));
  }

  /** "Hủy": link trong email hết dùng. Không có lời mời đang chờ → `204`, không ghi gì. */
  @Post('ownership-transfer/cancel')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async cancel(@Access() ctx: AccessContext): Promise<void> {
    await cancelOwnershipTransfer(this.db, ctx);
  }

  /**
   * "Gửi lại" (Story 10.5-c): gửi lại job email của lời mời `transferId` khi email chưa gửi được. Không cần xác nhận lại.
   * Email đã gửi → `409 INVITATION_EMAIL_ALREADY_SENT`; `transferId` không phải lời mời đang chờ còn hạn của BTC →
   * `404 NOT_FOUND`.
   */
  @Post('ownership-transfer/:transferId/resend')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async resend(@Access() ctx: AccessContext, @Param('transferId') transferId: string): Promise<void> {
    await this.invitationQueues.ready();
    await resendOwnershipTransfer(this.deps, ctx, transferId);
  }
}

/** Request sau `SessionGuard`: `user` có khi đã đăng nhập (`null`/không có khi ẩn danh ở route `@OptionalAuth()`). */
type MaybeSignedIn = { user?: { id: string } | null };

/**
 * Chuyển quyền Owner, phía người nhận (`/nhan-quyen-owner#token` của web, Story 10.5-a), ngoài `/v1/orgs` vì người mở
 * link chưa có quyền gì ở BTC. Token chỉ đi trong body. `cache-control: no-store` đặt ở đầu handler nên có ở mọi response
 * mà handler hoặc flow tạo ra, kể cả lỗi chúng ném; lỗi của guard toàn cục (`UNAUTHENTICATED`, `CONSENT_REQUIRED`) trả
 * trước khi tới handler nên không mang header này.
 */
@Controller('ownership-transfers')
export class OwnershipTransferAcceptanceController {
  private readonly deps: OwnershipTransferDeps;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) boss: PgBoss,
    @Inject(SheetRevocationQueues) private readonly sheetQueues: SheetRevocationQueues,
    @Inject(OwnershipTransferredQueues) private readonly transferredQueues: OwnershipTransferredQueues,
  ) {
    this.deps = { db, boss };
  }

  /** Không bắt buộc đăng nhập: có session thì `emailMatches` cho biết tài khoản có đúng email được mời. */
  @Post('preview')
  @OptionalAuth()
  @HttpCode(200)
  preview(
    @Body() body: unknown,
    @Req() req: MaybeSignedIn,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OwnershipTransferPreview> {
    res.setHeader('cache-control', 'no-store');
    const { token } = parseRequest(OwnershipTransferTokenRequest, body);
    return previewOwnershipTransfer(this.db, req.user?.id ?? null, token);
  }

  /** Cần đăng nhập và đã đồng ý NĐ 13 (guard toàn cục), bằng tài khoản có đúng email được mời. */
  @Post('accept')
  @HttpCode(200)
  async accept(
    @Body() body: unknown,
    @Req() req: { user: { id: string } },
    @Res({ passthrough: true }) res: Response,
  ): Promise<AcceptedOwnershipTransfer> {
    res.setHeader('cache-control', 'no-store');
    const { token } = parseRequest(OwnershipTransferTokenRequest, body);
    await Promise.all([this.sheetQueues.ready(), this.transferredQueues.ready()]);
    return acceptOwnershipTransfer(this.deps, req.user.id, token);
  }
}
