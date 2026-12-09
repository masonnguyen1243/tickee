import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { JobQueue } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { orgScope } from '../../platform/access/index.js';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { EMAIL_TRANSPORT, type EmailTransport } from '../../platform/email/index.js';
import {
  BOSS,
  defineQueue,
  errorName,
  fanOut,
  JOB_COMPLETED,
  QueueProducer,
  registerQueueWorker,
} from '../../platform/jobs/index.js';
import { userContacts } from '../identity/index.js';
import { buildEventPayoutChangedEmail } from './event-payout-email.js';
import type { PayoutAccountLabel } from './payout-default-email.js';
import { payoutAccountLabels, payoutAlertRecipients } from './payout-alert-shared.js';
import { organizations } from './schema.js';

/*
 * Email cảnh báo đổi tài khoản nhận tiền của một Sự kiện: Owner đặt tài khoản riêng cho Sự kiện hoặc quay về tài khoản
 * mặc định của BTC, `flows/event-payout.flow.ts` enqueue một job gốc bằng chính `tx` của thay đổi. Worker chốt danh sách
 * Owner lúc xử lý rồi tạo mỗi người một job con trong cùng queue; job con gửi đúng một email (như
 * `payout-default-jobs.ts`). `organizer` không đọc được Sự kiện nên tên Sự kiện nằm trong payload; ngân hàng và 4 số
 * cuối đọc lúc gửi từ `payout_accounts` (dòng đã hủy liên kết vẫn đọc được).
 */

/** Payload của job: id, tên Sự kiện và mốc giờ; không có số tài khoản hay email. */
export const EventPayoutChangedPayload = z
  .object({
    organizationId: z.uuid(),
    eventId: z.uuid(),
    eventName: z.string().min(1),
    /** Tài khoản riêng trước đó; `null`: Sự kiện dùng tài khoản mặc định của BTC. */
    previousAccountId: z.uuid().nullable(),
    /** Tài khoản riêng sau đó; `null`: quay về tài khoản mặc định của BTC. */
    nextAccountId: z.uuid().nullable(),
    actorUserId: z.uuid(),
    changedAt: z.iso.datetime({ offset: true }),
    /** Có: job con, gửi đúng một email cho người này. Thiếu: job gốc, tính danh sách người nhận rồi tạo job con. */
    recipientUserId: z.uuid().optional(),
  })
  .refine((p) => p.previousAccountId !== p.nextAccountId, { message: 'previousAccountId và nextAccountId phải khác nhau' });
export type EventPayoutChangedPayload = z.infer<typeof EventPayoutChangedPayload>;

/** Retry như `DEFAULT_PAYOUT_QUEUE`: 8 lần, chờ 30 giây rồi tăng gấp đôi (tối đa 1 giờ), hết lượt sang dead-letter. */
export const EVENT_PAYOUT_QUEUE = defineQueue({
  name: JobQueue.ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED,
  deadLetter: JobQueue.ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED_DEAD_LETTER,
  options: { retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: EventPayoutChangedPayload,
});
export const EVENT_PAYOUT_QUEUE_OPTIONS = EVENT_PAYOUT_QUEUE.queueOptions;

/** Tạo queue cảnh báo và dead-letter của nó (gọi lại không sao). */
export const ensureEventPayoutQueues = (boss: PgBoss): Promise<void> => EVENT_PAYOUT_QUEUE.ensure(boss);

/**
 * Enqueue job gốc cảnh báo bằng chính `tx` của thay đổi: `tx` rollback thì không có job. Người gọi đã
 * `EventPayoutQueues.ready()` trước transaction.
 */
export async function enqueueEventPayoutChanged(
  boss: PgBoss,
  tx: Tx,
  payload: Omit<EventPayoutChangedPayload, 'recipientUserId'>,
): Promise<void> {
  await EVENT_PAYOUT_QUEUE.enqueue(boss, tx, payload);
}

export interface EventPayoutNotifier {
  db: Database;
  email: EmailTransport;
}

interface EventPayoutChange {
  /** `null`: tài khoản mặc định của BTC. */
  previous: PayoutAccountLabel | null;
  next: PayoutAccountLabel | null;
}

/**
 * Ngân hàng + 4 số cuối của hai tài khoản (kể cả dòng đã hủy liên kết). BTC không còn, hoặc id tài khoản trong payload
 * không còn (hay của BTC khác) → `undefined`.
 */
async function loadChange(db: Database, payload: EventPayoutChangedPayload): Promise<EventPayoutChange | undefined> {
  const scope = orgScope({ organizationId: payload.organizationId });
  const [org] = await db.orm
    .select({ id: organizations.id })
    .from(organizations)
    .where(scope({ organizationId: organizations.id }));
  if (!org) return undefined;

  return payoutAccountLabels(db, payload.organizationId, payload.previousAccountId, payload.nextAccountId);
}

/**
 * Job gốc: người nhận theo thứ tự Owner của BTC lúc xử lý. BTC hay tài khoản không còn →
 * `skipped`.
 */
export async function eventPayoutRecipients(
  db: Database,
  payload: EventPayoutChangedPayload,
): Promise<string[] | 'skipped'> {
  if ((await loadChange(db, payload)) === undefined) return 'skipped';
  return payoutAlertRecipients(db, payload.organizationId);
}

/**
 * Job con: gửi email cảnh báo cho đúng một người. Người nhận tính lại ở đây (lúc gửi): BTC hay tài khoản không còn, người
 * nhận không còn là Owner của BTC (quyền Owner vừa chuyển; không gửi bù cho Owner mới), hoặc không còn tài khoản hay
 * email → `skipped`. Gửi lỗi → ném lỗi để pg-boss retry riêng job con này; lỗi chỉ mang tên lớp (message của lỗi SMTP có thể
 * chứa địa chỉ email, mà job lưu lỗi vào DB).
 */
export async function sendEventPayoutChangedEmail(
  notifier: EventPayoutNotifier,
  payload: EventPayoutChangedPayload,
  recipientUserId: string,
): Promise<'sent' | 'skipped'> {
  const { db } = notifier;
  const change = await loadChange(db, payload);
  if (change === undefined) return 'skipped';

  const to = (await userContacts(db.orm, [recipientUserId])).get(recipientUserId)?.email;
  if (!to) return 'skipped';
  const message = buildEventPayoutChangedEmail({ eventName: payload.eventName, ...change });
  // Tính lại người nhận ngay trước khi gửi: job đang retry khi quyền Owner chuyển thì Owner cũ không nhận tên ngân hàng, 4 số cuối.
  if (!(await payoutAlertRecipients(db, payload.organizationId)).includes(recipientUserId)) return 'skipped';
  try {
    await notifier.email.send({ to, ...message });
  } catch (err) {
    throw new Error(`Không gửi được email cảnh báo đổi tài khoản nhận tiền của Sự kiện (${errorName(err)})`);
  }
  return 'sent';
}

/** Vai `api`: start pg-boss (producer) và tạo queue lúc khởi động; `ready()` chờ việc đó trước transaction có thể enqueue. */
@Injectable()
export class EventPayoutQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, EVENT_PAYOUT_QUEUE, 'khi đổi tài khoản nhận tiền của Sự kiện');
  }
}

/** Vai `worker`: tạo queue và đăng ký handler: job gốc tạo job con theo người nhận, job con gửi một email. */
@Injectable()
export class EventPayoutWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('EventPayoutWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const notifier: EventPayoutNotifier = { db: this.db, email: this.email };
    await registerQueueWorker(this.boss, EVENT_PAYOUT_QUEUE, {
      logger: this.logger,
      label: 'Gửi email cảnh báo',
      logContext: ({ organizationId, eventId, recipientUserId }) => ({ organizationId, eventId, recipientUserId }),
      handle: async (payload, job) => {
        const { organizationId, eventId, recipientUserId } = payload;
        // Chỉ id trong log (không email, không 4 số cuối).
        if (recipientUserId === undefined) {
          const recipients = await eventPayoutRecipients(this.db, payload);
          if (recipients === 'skipped') {
            this.logger.log({ jobId: job.id, organizationId, eventId }, 'Bỏ qua cảnh báo: BTC/tài khoản không còn');
            return JOB_COMPLETED;
          }
          await fanOut(
            this.boss,
            EVENT_PAYOUT_QUEUE,
            job.id,
            recipients.map((userId) => ({ key: userId, payload: { ...payload, recipientUserId: userId } })),
          );
          return JOB_COMPLETED;
        }
        if ((await sendEventPayoutChangedEmail(notifier, payload, recipientUserId)) === 'skipped') {
          this.logger.log(
            { jobId: job.id, organizationId, eventId, recipientUserId },
            'Bỏ qua cảnh báo: BTC/tài khoản không còn, hoặc người nhận không còn là Owner hay không có email',
          );
        }
        return JOB_COMPLETED;
      },
    });
  }
}
