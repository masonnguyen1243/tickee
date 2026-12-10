import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Patch, Post, Req, Res } from '@nestjs/common';
import {
  AssignEventMemberRequest,
  InviteEventMemberRequest,
  Permission,
  REAUTH_HEADER,
  UpdateEventMemberRequest,
  type EventInvitation,
  type EventMember,
  type EventMemberList,
} from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { EventInvitationQueues } from '../modules/event-access/index.js';
import { reauthProof, type SessionRequest } from '../modules/identity/index.js';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import {
  assignEventMember,
  changeEventMemberPermissions,
  inviteEventMember,
  listEventMembers,
  resendEventInvitation,
  restoreEventMember,
  revokeEventInvitation,
  revokeEventMemberById,
  type EventMembersDeps,
} from './event-members.flow.js';

/**
 * Tab Thành viên của một Sự kiện (Story 10.2, 11.3, FR-4, AD-26): Owner gán Tài khoản Thành viên, xem danh sách, sửa
 * quyền, thu hồi, khôi phục; route lời mời email còn tới Story 11.5 (web không còn dùng). Gán hoặc sửa thành tập có quyền
 * ngoài bộ Soát vé cần grant nhóm `member_accounts` ở header `REAUTH_HEADER` (kiểm sau quyền, thiếu → `403
 * REAUTH_REQUIRED`). Mọi route đòi `members.manage` (quyền cấp BTC: chỉ Owner; Thành viên Sự kiện bộ `manager`
 * nhận `403 FORBIDDEN_ROLE`, kể cả với chính mình). Guard nhánh BTC không tra Sự kiện, nên Sự kiện lạ, sai dạng hay của
 * BTC khác trả `404 EVENT_NOT_FOUND` từ flow (như `…/payout-account`). Response của handler mang `cache-control: no-store`; lỗi của guard toàn cục (`401`, `CONSENT_REQUIRED`, `403
 * FORBIDDEN_ROLE`, `NOT_A_MEMBER`) trả trước khi `@Header` áp nên không mang header này. Không nhận
 * `Idempotency-Key`: lặp lại ở trạng thái đích trả `204`, không ghi gì. Lệnh có thể enqueue email (lời mời, mất quyền
 * Google Sheets) chờ queue sẵn sàng trước transaction.
 */
@Controller('orgs/:orgId/events/:eventId')
export class EventMembersController {
  private readonly deps: EventMembersDeps;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) boss: PgBoss,
    @Inject(EventInvitationQueues) private readonly invitationQueues: EventInvitationQueues,
    @Inject(SheetRevocationQueues) private readonly sheetQueues: SheetRevocationQueues,
  ) {
    this.deps = { db, boss };
  }

  @Get('members')
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  list(@Access() ctx: AccessContext, @Param('eventId') eventId: string): Promise<EventMemberList> {
    return listEventMembers(this.db, ctx, eventId);
  }

  /**
   * "Gán" (Story 11.3): `201` với dòng mới; khôi phục dòng đã thu hồi với tập mới, hoặc đã gán cùng tập → `200` với dòng
   * hiện tại. Đã gán tập khác → `409 EVENT_MEMBER_ASSIGNED` (`details.memberId`).
   */
  @Post('members')
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async assign(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventMember> {
    const input = parseRequest(AssignEventMemberRequest, body);
    const { member, created } = await assignEventMember(this.db, ctx, eventId, input, reauthProof(req, reauthToken));
    res.status(created ? 201 : 200);
    return member;
  }

  /** Mời một email với một tập quyền; email gửi qua job enqueue trong cùng transaction. */
  @Post('invitations')
  @HttpCode(201)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async invite(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ): Promise<EventInvitation> {
    const input = parseRequest(InviteEventMemberRequest, body);
    await this.invitationQueues.ready();
    return inviteEventMember(this.deps, ctx, eventId, input);
  }

  /** "Thu hồi lời mời": link trong email hết dùng. Đã thu hồi → `204`; đã nhận hoặc không có → `404 NOT_FOUND`. */
  @Post('invitations/:invitationId/revoke')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async revokeInvitation(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    await revokeEventInvitation(this.db, ctx, eventId, invitationId);
  }

  /**
   * "Gửi lại" (Story 10.5-c): xếp lại job gửi email của một lời mời đang chờ khi email chưa gửi được; không tạo lời mời
   * mới. Email đã gửi → `409 INVITATION_EMAIL_ALREADY_SENT`; lời mời không còn chờ hoặc không có → `404 NOT_FOUND`.
   */
  @Post('invitations/:invitationId/resend')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async resendInvitation(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    await this.invitationQueues.ready();
    await resendEventInvitation(this.deps, ctx, eventId, invitationId);
  }

  /**
   * "Sửa quyền": thay cả tập quyền; có hiệu lực ở request kế tiếp của người đó. Tập mới có quyền ngoài bộ Soát vé cần grant
   * nhóm. Dòng của chính người gọi → `403 FORBIDDEN_ROLE`.
   */
  @Patch('members/:memberId')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async update(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('memberId') memberId: string,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<void> {
    const { permissions } = parseRequest(UpdateEventMemberRequest, body);
    await this.sheetQueues.ready();
    await changeEventMemberPermissions(this.deps, ctx, eventId, memberId, permissions, reauthProof(req, reauthToken));
  }

  /** "Thu hồi": request kế tiếp của người đó ở Sự kiện nhận `403 EVENT_ACCESS_REVOKED`. Luôn được. */
  @Post('members/:memberId/revoke')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async revoke(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    await this.sheetQueues.ready();
    await revokeEventMemberById(this.deps, ctx, eventId, memberId);
  }

  /** "Khôi phục": về `active` với tập quyền cũ. */
  @Post('members/:memberId/restore')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async restore(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    await restoreEventMember(this.db, ctx, eventId, memberId);
  }
}
