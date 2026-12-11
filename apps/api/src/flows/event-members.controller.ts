import { Body, Controller, Get, Header, HttpCode, Inject, Param, Patch, Post, Res } from '@nestjs/common';
import {
  AssignEventMemberRequest,
  Permission,
  UpdateEventMemberRequest,
  type EventMember,
  type EventMemberList,
} from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { SheetRevocationQueues } from '../modules/integration/index.js';
import { MemberAccountNoticeQueues } from '../modules/organizer/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import {
  assignEventMember,
  changeEventMemberPermissions,
  listEventMembers,
  restoreEventMember,
  revokeEventMemberById,
  type EventMembersDeps,
} from './event-members.flow.js';

/**
 * Tab Thành viên của một Sự kiện (Story 10.2, 11.3, FR-4, AD-26): Owner gán Tài khoản Thành viên, xem danh sách, sửa
 * quyền, thu hồi, khôi phục (lời mời email đã gỡ ở Story 11.5). Không route nào cần xác nhận lại
 * (11/12/2026: Mason bỏ). Mọi route đòi `members.manage` (quyền cấp BTC: chỉ Owner; Thành viên Sự kiện bộ `manager`
 * nhận `403 FORBIDDEN_ROLE`, kể cả với chính mình). Guard nhánh BTC không tra Sự kiện, nên Sự kiện lạ, sai dạng hay của
 * BTC khác trả `404 EVENT_NOT_FOUND` từ flow (như `…/payout-account`). Response của handler mang `cache-control: no-store`; lỗi của guard toàn cục (`401`, `CONSENT_REQUIRED`, `403
 * FORBIDDEN_ROLE`, `NOT_A_MEMBER`) trả trước khi `@Header` áp nên không mang header này. Không nhận
 * `Idempotency-Key`: lặp lại ở trạng thái đích trả `204`, không ghi gì. Lệnh có thể enqueue email (mất quyền Google
 * Sheets; email tóm tắt cho Owner khi gán hay sửa thành tập có quyền ngoài Soát vé) chờ queue sẵn sàng trước transaction.
 */
@Controller('orgs/:orgId/events/:eventId')
export class EventMembersController {
  private readonly deps: EventMembersDeps;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) boss: PgBoss,
    @Inject(SheetRevocationQueues) private readonly sheetQueues: SheetRevocationQueues,
    @Inject(MemberAccountNoticeQueues) private readonly noticeQueues: MemberAccountNoticeQueues,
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
    @Res({ passthrough: true }) res: Response,
  ): Promise<EventMember> {
    const input = parseRequest(AssignEventMemberRequest, body);
    await this.noticeQueues.ready();
    const { member, created } = await assignEventMember(this.deps, ctx, eventId, input);
    res.status(created ? 201 : 200);
    return member;
  }

  /**
   * "Sửa quyền": thay cả tập quyền; có hiệu lực ở request kế tiếp của người đó. Dòng của chính người gọi → `403 FORBIDDEN_ROLE`.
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
  ): Promise<void> {
    const { permissions } = parseRequest(UpdateEventMemberRequest, body);
    await this.sheetQueues.ready();
    await this.noticeQueues.ready();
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
