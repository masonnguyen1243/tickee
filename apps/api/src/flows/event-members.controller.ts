import { Body, Controller, Get, Header, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import {
  InviteEventMemberRequest,
  Permission,
  UpdateEventMemberRequest,
  type EventInvitation,
  type EventMemberList,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { EventInvitationQueues } from '../modules/event-access/index.js';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import {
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
 * Tab Thành viên của một Sự kiện (Story 10.2, FR-4, AD-26): Owner mời theo email, xem danh sách, sửa quyền, thu hồi, khôi
 * phục và thu hồi lời mời. Mọi route đòi `members.manage` (quyền cấp BTC: chỉ Owner; Thành viên Sự kiện bộ `manager`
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

  /** "Sửa quyền": thay cả tập quyền; có hiệu lực ở request kế tiếp của người đó. */
  @Patch('members/:memberId')
  @HttpCode(204)
  @RequirePermission(Permission.MEMBERS_MANAGE)
  @Header('cache-control', 'no-store')
  async update(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Param('memberId') memberId: string,
    @Body() body: unknown,
  ): Promise<void> {
    const { permissions } = parseRequest(UpdateEventMemberRequest, body);
    await this.sheetQueues.ready();
    await changeEventMemberPermissions(this.deps, ctx, eventId, memberId, permissions);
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
