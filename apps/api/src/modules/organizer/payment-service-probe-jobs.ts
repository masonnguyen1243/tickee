import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  JobQueue,
  PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES,
  PaymentServiceResumePath,
  PaymentServiceStatus,
} from '@tickee/contracts';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { DATABASE, type Database, type DbExecutor } from '../../platform/db/index.js';
import { BOSS, defineQueue, errorName, JOB_COMPLETED, registerQueueWorker } from '../../platform/jobs/index.js';
import { PaymentServiceProber, probeableReason, type PaymentServiceProbeOutcome } from './payment-service-probe.js';
import { organizations } from './schema.js';

/*
 * Job dò dịch vụ thanh toán theo lịch (AD-32, vai worker): mỗi `PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES` phút dò tuần tự
 * các BTC `suspended`.
 */

/**
 * Id các BTC đang `suspended` mà job dò dò được (trừ lý do Owner tự xác nhận, `OWNER_CONFIRMED_REASONS`), BTC dò lâu
 * nhất (chưa dò lần nào) trước. Không qua `orgScope`: chỉ job nền của worker.
 */
export async function suspendedOrganizationIds(db: DbExecutor): Promise<string[]> {
  const rows = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.paymentServiceStatus, PaymentServiceStatus.SUSPENDED), probeableReason))
    .orderBy(
      sql`${organizations.paymentServiceCheckedAt} ASC NULLS FIRST`,
      asc(organizations.paymentServiceSince),
      asc(organizations.id),
    );
  return rows.map((row) => row.id);
}

/** Lịch job dò (cron, UTC): mỗi `PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES` phút. */
export const PAYMENT_SERVICE_PROBE_CRON = `*/${PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES} * * * *`;

/**
 * Queue cron của job dò: không payload (pg-boss gửi `null`), không retry, không dead-letter (lần chạy kế tiếp làm lại).
 * Hai lần chạy chồng nhau (nhiều worker, một lượt chạy lâu) không gọi Tingee hai lần cho một BTC nhờ lượt dò.
 */
export const PAYMENT_SERVICE_PROBE_QUEUE = defineQueue({
  name: JobQueue.ORGANIZER_PROBE_PAYMENT_SERVICE,
  options: { retryLimit: 0 },
  work: { batchSize: 1, perJobResults: true },
  payload: z.unknown(),
});

/** Vai `worker`: tạo queue, lên lịch mỗi 5 phút (upsert: nhiều worker vẫn một lịch) và đăng ký handler dò. */
@Injectable()
export class PaymentServiceProbeWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('PaymentServiceProbeWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(PaymentServiceProber) private readonly prober: PaymentServiceProber,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await registerQueueWorker(this.boss, PAYMENT_SERVICE_PROBE_QUEUE, {
      logger: this.logger,
      label: 'Dò dịch vụ thanh toán',
      logContext: () => ({}),
      handle: async () => {
        await this.probeSuspended();
        return JOB_COMPLETED;
      },
    });
    await this.boss.schedule(PAYMENT_SERVICE_PROBE_QUEUE.name, PAYMENT_SERVICE_PROBE_CRON);
  }

  /**
   * Dò tuần tự mọi BTC `suspended`. Lỗi (DB) ở một BTC chỉ log rồi sang BTC kế (lần chạy sau dò lại). Trả kết quả theo
   * BTC (log, test).
   */
  async probeSuspended(): Promise<Map<string, PaymentServiceProbeOutcome | 'error'>> {
    const outcomes = new Map<string, PaymentServiceProbeOutcome | 'error'>();
    for (const organizationId of await suspendedOrganizationIds(this.db.orm)) {
      try {
        outcomes.set(organizationId, await this.prober.probe(organizationId, PaymentServiceResumePath.PROBE, null));
      } catch (err) {
        outcomes.set(organizationId, 'error');
        this.logger.warn({ organizationId, error: errorName(err) }, 'Dò dịch vụ thanh toán lỗi; lần chạy sau dò lại');
      }
    }
    if (outcomes.size > 0) this.logger.log({ organizations: outcomes.size }, 'Đã dò dịch vụ thanh toán các BTC bị ngắt');
    return outcomes;
  }
}
