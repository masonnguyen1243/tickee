import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { JobQueue } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import type { SecretBox } from '../../platform/crypto/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { BOSS, defineQueue, JOB_COMPLETED, registerQueueWorker } from '../../platform/jobs/index.js';
import { SHEETS_SECRET_BOX } from './integration.config.js';
import { revokeNonOwnerSheetGrants, SHEETS_AUTH_REVOKED_EMAIL_QUEUE } from './sheet-revocation.js';

/** `singletonKey` cố định của job một lần: mỗi lần khởi động worker chỉ có tối đa một job còn sống. */
export const REVOKE_NON_OWNER_SHEET_GRANTS_KEY = 'story-11.1';

/**
 * Queue job một lần `integration.revoke-non-owner-sheet-grants` (Story 11.1). Payload rỗng; retry 5 lần có backoff (lỗi
 * DB); policy `singleton` + `singletonKey` cố định: không bao giờ hai lượt chạy song song.
 */
export const REVOKE_NON_OWNER_SHEET_GRANTS_QUEUE = defineQueue({
  name: JobQueue.INTEGRATION_REVOKE_NON_OWNER_SHEET_GRANTS,
  options: { policy: 'singleton', retryLimit: 5, retryDelay: 30, retryBackoff: true },
  work: { batchSize: 1, perJobResults: true },
  payload: z.object({}),
});

/**
 * Vai `worker` (Story 11.1, AD-23, AD-30): lúc khởi động tạo queue, đăng ký handler rồi enqueue job một lần với
 * `singletonKey` cố định. Handler chuyển `auth_revoked` (`grantor_removed`) mọi kết nối Google Sheets chưa `auth_revoked`
 * do người không phải Owner hiện tại cấp, xóa trắng refresh token trong cùng UPDATE (`revokeNonOwnerSheetGrants`). Chạy
 * lại (mỗi lần khởi động) vô hại: khi không còn kết nối nào như vậy thì không đổi gì.
 */
@Injectable()
export class SheetOwnerOnlyWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('SheetOwnerOnlyWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(SHEETS_SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Email mất quyền đi cùng mỗi lần chuyển: queue của nó phải có trước khi handler enqueue.
    await SHEETS_AUTH_REVOKED_EMAIL_QUEUE.ensure(this.boss);
    await registerQueueWorker(this.boss, REVOKE_NON_OWNER_SHEET_GRANTS_QUEUE, {
      logger: this.logger,
      label: 'Thu hồi kết nối Google Sheets do người không phải Owner cấp',
      logContext: () => ({}),
      handle: async () => {
        const revoked = await revokeNonOwnerSheetGrants(this.db, this.boss, this.secretBox.seal(''));
        this.logger.log({ connections: revoked.length }, 'Đã thu hồi kết nối Google Sheets do người không phải Owner cấp');
        return JOB_COMPLETED;
      },
    });
    await this.db.transaction((tx) =>
      REVOKE_NON_OWNER_SHEET_GRANTS_QUEUE.enqueue(this.boss, tx, {}, { singletonKey: REVOKE_NON_OWNER_SHEET_GRANTS_KEY }),
    );
  }
}
