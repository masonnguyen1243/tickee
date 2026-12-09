import { Body, Controller, Headers, Inject, Param, Put, Req } from '@nestjs/common';
import {
  Permission,
  REAUTH_HEADER,
  SetEventPayoutAccountRequest,
  type EventDetail,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { reauthProof, type SessionRequest } from '../modules/identity/index.js';
import { EventPayoutQueues } from '../modules/organizer/index.js';
import { Access, RequirePermission, type AccessContext } from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../platform/storage/index.js';
import { changeEventPayoutAccount } from './event-payout.flow.js';

/**
 * Đổi tài khoản nhận tiền của một Sự kiện (`PUT /v1/orgs/:orgId/events/:eventId/payout-account`). Chỉ Owner
 * (`payout_account.manage`: Thành viên Sự kiện nhận `FORBIDDEN_ROLE`) và cần lần xác nhận lại trong header `REAUTH_HEADER` (kiểm sau
 * quyền, thiếu → `REAUTH_REQUIRED`), vì lệnh này đổi nơi nhận tiền của Đơn mới. Body kiểm trước, rồi chờ queue email sẵn
 * sàng (ngoài transaction) và chạy flow; trả `EventDetail` mới.
 */
@Controller('orgs/:orgId/events/:eventId/payout-account')
export class EventPayoutController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EventPayoutQueues) private readonly queues: EventPayoutQueues,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  @Put()
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  async set(
    @Access() ctx: AccessContext,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
    @Headers(REAUTH_HEADER) reauthToken: string | undefined,
    @Req() req: SessionRequest,
  ): Promise<EventDetail> {
    const input = parseRequest(SetEventPayoutAccountRequest, body);
    await this.queues.ready();
    return changeEventPayoutAccount(
      { db: this.db, boss: this.boss },
      ctx,
      eventId,
      input,
      reauthProof(req, reauthToken),
      this.storage,
    );
  }
}
