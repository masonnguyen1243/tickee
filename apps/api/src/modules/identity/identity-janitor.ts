import { Inject, Injectable, Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { JobQueue, OTP_FAILURE_WINDOW_SECONDS, REAUTH_LOCK_SECONDS } from '@tickee/contracts';
import { lt, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import {
  googleStartEvents,
  otpSendEvents,
  otpVerifyFailures,
  passwordResetCodes,
  reauthAttempts,
  reauthCodes,
  reauthGrants,
  registerAttempts,
  sessions,
  signInAttempts,
  signInLocks,
  verifications,
} from './schema.js';
import { purgeMemberAccountCreations } from './member-account-commands.js';

/** Lịch dọn rác: mỗi 10 phút (cron, UTC). */
export const PURGE_EXPIRED_CRON = '*/10 * * * *';

/**
 * Dọn rác do `identity` sở hữu. Idempotent: chạy lại (pg-boss retry, hai worker cùng chạy) chỉ xóa thêm 0 dòng.
 * - lần gửi OTP (và dòng `google_start_events` còn sót từ thời đăng nhập Google, bảng giữ nguyên) đã ra khỏi cửa sổ một giờ;
 * - lần nhập sai ra khỏi cửa sổ 24 giờ;
 * - lượt đăng nhập bằng mật khẩu ra khỏi cửa sổ 15 phút;
 * - lần đăng ký thành công ra khỏi cửa sổ một giờ;
 * - verification hết hạn hơn 24 giờ (dòng còn sót từ thời đăng nhập bằng mã email, `identifier` chứa email dạng rõ;
 *   không còn code nào ghi bảng này, vẫn dọn để dữ liệu cũ không nằm lại);
 * - session hết hạn hơn 24 giờ (chứa IP, user agent);
 * - mã đặt lại mật khẩu hết hạn hơn 24 giờ (mã vừa hết hạn được giữ để người dùng nhận `OTP_EXPIRED`);
 * - khóa đăng nhập đã hết hạn (`sign_in_locks`);
 * - lượt nhập mật khẩu ở bước xác nhận lại ra khỏi cửa sổ khóa 15 phút;
 * - lần xác nhận lại đã hết hạn (đã dùng hay chưa, không còn tiêu được);
 * - mã xác nhận lại qua email còn sót từ trước (bảng `reauth_codes` đã ngừng dùng).
 */
export async function purgeExpired(db: Database): Promise<void> {
  await db.orm.delete(otpSendEvents).where(lt(otpSendEvents.createdAt, sql`now() - interval '1 hour'`));
  await db.orm.delete(googleStartEvents).where(lt(googleStartEvents.createdAt, sql`now() - interval '1 hour'`));
  await db.orm
    .delete(otpVerifyFailures)
    .where(lt(otpVerifyFailures.createdAt, sql`now() - make_interval(secs => ${OTP_FAILURE_WINDOW_SECONDS})`));
  await db.orm.delete(signInAttempts).where(lt(signInAttempts.createdAt, sql`now() - interval '15 minutes'`));
  await db.orm.delete(signInLocks).where(lt(signInLocks.lockedUntil, sql`now()`));
  await db.orm.delete(registerAttempts).where(lt(registerAttempts.createdAt, sql`now() - interval '1 hour'`));
  await db.orm.delete(verifications).where(lt(verifications.expiresAt, sql`now() - interval '24 hours'`));
  await db.orm.delete(sessions).where(lt(sessions.expiresAt, sql`now() - interval '24 hours'`));
  await db.orm
    .delete(passwordResetCodes)
    .where(lt(passwordResetCodes.expiresAt, sql`now() - interval '24 hours'`));
  await db.orm
    .delete(reauthAttempts)
    .where(lt(reauthAttempts.createdAt, sql`now() - make_interval(secs => ${REAUTH_LOCK_SECONDS})`));
  await db.orm.delete(reauthCodes).where(lt(reauthCodes.expiresAt, sql`now() - interval '24 hours'`));
  await db.orm.delete(reauthGrants).where(lt(reauthGrants.expiresAt, sql`now()`));
  await purgeMemberAccountCreations(db.orm);
}

/**
 * Đăng ký queue `identity.purge-expired`, lịch mỗi 10 phút và handler. Chỉ chạy ở vai `worker` (vai `api` không có
 * pg-boss). pg-boss đã start ở `onModuleInit` của `JobsModule`, trước mọi `onApplicationBootstrap`.
 * `createQueue`/`schedule` đều là upsert nên khởi động lại hay nhiều worker vẫn chỉ có một lịch.
 */
@Injectable()
export class IdentityJanitor implements OnApplicationBootstrap {
  private readonly logger = new Logger('IdentityJanitor');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const queue = JobQueue.IDENTITY_PURGE_EXPIRED;
    await this.boss.createQueue(queue);
    await this.boss.schedule(queue, PURGE_EXPIRED_CRON);
    // Lỗi ném ra → pg-boss đánh dấu failed và retry theo cấu hình queue.
    await this.boss.work(queue, async () => {
      await purgeExpired(this.db);
    });
    this.logger.log(`Đã đăng ký job ${queue}`);
  }
}

/** Dọn rác định kỳ của `identity` cho vai `worker`. Cần `DbModule` và `JobsModule` (toàn cục) ở gốc DI. */
@Module({ providers: [IdentityJanitor] })
export class IdentityJanitorModule {}
