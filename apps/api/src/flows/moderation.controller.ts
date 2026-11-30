import { Body, Controller, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { IDEMPOTENCY_KEY_HEADER, LockRequest, type LockStatus } from '@tickee/contracts';
import type { Response } from 'express';
import type { PgBoss } from 'pg-boss';
import { PublicPageQueues } from '../modules/event/index.js';
import {
  PlatformAdminAccess,
  RequirePlatformAdmin,
  type PlatformAdminContext,
} from '../platform/access/index.js';
import { DATABASE, type Database } from '../platform/db/index.js';
import { idempotencyKeyOf, parseRequest } from '../platform/http/index.js';
import { BOSS } from '../platform/jobs/index.js';
import { lockEvent, lockOrganization, unlockEvent, unlockOrganization } from './moderation.flow.js';

type Moderate = (db: Database, boss: PgBoss, ctx: PlatformAdminContext, id: string, reason: string) => Promise<LockStatus>;

/**
 * Khóa và mở khóa Sự kiện hoặc BTC của Quản trị Tingee (Story 7.4). Ở flows vì mỗi lệnh ghi `event`/`organizer`, `admin`
 * (nhật ký) và job revalidate trong một transaction (mô-đun không gọi được flows). Route nằm dưới `/v1/admin` nên vẫn
 * chịu giới hạn IP của `AdminModule` (middleware khớp theo đường dẫn) và mang `@RequirePlatformAdmin()` (cờ
 * `platform_admin`, 2FA đã bật, session đã qua lớp hai). Thứ tự kiểm: header `Idempotency-Key` (uuid, không lưu) → body
 * `LockRequest` (lý do 5–500 ký tự sau `trim`; sai → `400 VALIDATION_FAILED`) → đối tượng (`404`). `200 LockStatus`,
 * `no-store`.
 */
@Controller('admin')
@RequirePlatformAdmin()
export class ModerationController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PublicPageQueues) private readonly publicPageQueues: PublicPageQueues,
  ) {}

  /** Khóa Sự kiện không còn nháp (nháp hay id sai → `404 EVENT_NOT_FOUND`). Đã khóa → `200` khóa hiện tại. */
  @Post('events/:eventId/lock')
  @HttpCode(200)
  lockEvent(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LockStatus> {
    return this.run(lockEvent, ctx, eventId, key, body, res);
  }

  /** Mở khóa Sự kiện. Chưa khóa → `200` trạng thái hiện tại. */
  @Post('events/:eventId/unlock')
  @HttpCode(200)
  unlockEvent(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('eventId') eventId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LockStatus> {
    return this.run(unlockEvent, ctx, eventId, key, body, res);
  }

  /** Khóa BTC (id lạ → `404 NOT_FOUND`). Đã khóa → `200` khóa hiện tại. */
  @Post('organizations/:orgId/lock')
  @HttpCode(200)
  lockOrganization(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('orgId') organizationId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LockStatus> {
    return this.run(lockOrganization, ctx, organizationId, key, body, res);
  }

  /** Mở khóa BTC (không xóa khóa Sự kiện nào). Chưa khóa → `200` trạng thái hiện tại. */
  @Post('organizations/:orgId/unlock')
  @HttpCode(200)
  unlockOrganization(
    @PlatformAdminAccess() ctx: PlatformAdminContext,
    @Param('orgId') organizationId: string,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LockStatus> {
    return this.run(unlockOrganization, ctx, organizationId, key, body, res);
  }

  private async run(
    moderate: Moderate,
    ctx: PlatformAdminContext,
    id: string,
    key: string | undefined,
    body: unknown,
    res: Response,
  ): Promise<LockStatus> {
    idempotencyKeyOf(key);
    const { reason } = parseRequest(LockRequest, body);
    res.setHeader('cache-control', 'no-store');
    // pg-boss đã start và queue revalidate đã có (ngoài transaction): `boss.send` cần cả hai.
    await this.publicPageQueues.ready();
    return moderate(this.db, this.boss, ctx, id, reason);
  }
}
