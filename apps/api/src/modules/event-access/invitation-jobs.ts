import { Inject, Injectable, Logger, Module, type DynamicModule, type OnApplicationBootstrap } from '@nestjs/common';
import { eventInvitationUrl, JobQueue, SendEventInvitationPayload, type EventPermission } from '@tickee/contracts';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { EMAIL_TRANSPORT, type EmailTransport } from '../../platform/email/index.js';
import {
  BOSS,
  defineQueue,
  errorName,
  JOB_COMPLETED,
  QueueProducer,
  registerQueueWorker,
  type ResubmitOutcome,
} from '../../platform/jobs/index.js';
import { checkinEventById } from '../event/index.js';
import { buildEventInvitationEmail } from './invitation-email.js';
import { generateCheckerInviteToken, hashCheckerInviteToken } from './invite-token.js';
import { eventInvitations } from './schema.js';

/*
 * Job gửi email mời vào Sự kiện (Story 10.2, AD-12, AD-30). Lệnh mời enqueue bằng chính `tx` của nó; worker sinh token
 * lúc gửi, nên token thô không bao giờ nằm trong DB hay payload job. Payload: id lời mời và tên BTC lúc mời
 * (`event-access` không đọc `organizer`); email người nhận, tập quyền và hạn đọc từ dòng lời mời, tên Sự kiện đọc qua
 * `event`.
 */

/**
 * Queue gửi email mời. Retry khi gửi lỗi (SMTP chập chờn): 8 lần, chờ 30 giây rồi tăng gấp đôi (tối đa 1 giờ): vài giờ
 * trước khi bỏ cuộc, còn xa hạn 7 ngày của lời mời. Hết lượt thì pg-boss chép job sang dead-letter. Lô tối đa 10 job,
 * lấy tiếp ngay khi lô đầy; mỗi job được chốt riêng. Policy `exclusive` với `singletonKey` = id lời mời: mỗi lời mời có
 * tối đa một job còn sống (chờ chạy, chờ thử lại hoặc đang chạy), nên hai lượt gửi của cùng một lời mời không bao giờ
 * chạy chồng nhau (mỗi lượt sinh token mới và ghi đè hash: chồng nhau thì link của email tới trước chết).
 */
export const EVENT_INVITATION_QUEUE = defineQueue({
  name: JobQueue.EVENT_ACCESS_SEND_INVITATION,
  deadLetter: JobQueue.EVENT_ACCESS_SEND_INVITATION_DEAD_LETTER,
  options: { policy: 'exclusive', retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: SendEventInvitationPayload,
});
export const EVENT_INVITATION_QUEUE_OPTIONS = EVENT_INVITATION_QUEUE.queueOptions;

/** Tạo queue gửi lời mời và dead-letter của nó (gọi lại không sao). */
export const ensureEventInvitationQueues = (boss: PgBoss): Promise<void> => EVENT_INVITATION_QUEUE.ensure(boss);

/**
 * Enqueue job gửi email mời bằng chính `tx` tạo lời mời: `tx` rollback thì không có job; commit thì job chắc chắn có.
 * Email không bao giờ được gửi trong transaction.
 */
export async function enqueueEventInvitation(boss: PgBoss, tx: Tx, payload: SendEventInvitationPayload): Promise<void> {
  await EVENT_INVITATION_QUEUE.enqueue(boss, tx, payload, { singletonKey: payload.invitationId });
}

/**
 * "Gửi lại" (Story 10.5-c), bằng `tx` của bên gọi: không còn job sống của lời mời → tạo job mới (`created`); job cũ còn
 * chờ chạy hoặc chờ thử lại → không tạo gì, kéo job đó về chạy ngay (`expedited`); job đang chạy → không làm gì
 * (`running`). Không bao giờ có hai job sống cho một lời mời.
 */
export const resubmitEventInvitation = (
  boss: PgBoss,
  tx: Tx,
  payload: SendEventInvitationPayload,
): Promise<ResubmitOutcome> => EVENT_INVITATION_QUEUE.resubmit(boss, tx, payload, payload.invitationId);

export interface EventInvitationSender {
  db: Database;
  email: EmailTransport;
  /** Origin web, link là `{webOrigin}/loi-moi-su-kien#{token}`. */
  webOrigin: string;
}

/**
 * Gửi email mời (handler của job). Idempotent: lời mời đã gửi, đã thu hồi, đã nhận, hết hạn, không tồn tại, hoặc Sự kiện
 * không còn → bỏ qua (`skipped`), job vẫn hoàn tất. Còn cần gửi thì sinh token mới, ghi hash (ghi đè hash của lần chạy
 * trước nếu lần đó chưa gửi được: link cũ chưa tới tay ai), gửi email ngoài transaction, rồi đánh dấu đã gửi. Hàm này
 * KHÔNG tự chặn hai lượt chạy chồng nhau của cùng một lời mời (cả hai sẽ gửi, link của lượt trước chết): việc đó do queue
 * bảo đảm (policy `exclusive`, mỗi lời mời một job sống). Gửi lỗi →
 * ném lỗi để pg-boss retry; lỗi chỉ mang tên lớp (message của lỗi SMTP có thể chứa địa chỉ email, mà job lưu lỗi vào DB).
 */
export async function sendEventInvitation(
  sender: EventInvitationSender,
  { invitationId, organizationName }: SendEventInvitationPayload,
): Promise<'sent' | 'skipped'> {
  const token = generateCheckerInviteToken();
  const tokenHash = hashCheckerInviteToken(token);
  const ei = eventInvitations;
  const [pending] = await sender.db.orm
    .update(ei)
    .set({ tokenHash })
    .where(
      and(
        eq(ei.id, invitationId),
        isNull(ei.emailSentAt),
        isNull(ei.revokedAt),
        isNull(ei.acceptedAt),
        gt(ei.expiresAt, sql`now()`),
      ),
    )
    .returning({ email: ei.email, eventId: ei.eventId, permissions: ei.permissions, expiresAt: ei.expiresAt });
  if (!pending) return 'skipped';

  const event = await checkinEventById(sender.db.orm, pending.eventId);
  if (!event) return 'skipped';

  try {
    await sender.email.send({
      to: pending.email,
      ...buildEventInvitationEmail({
        eventName: event.name,
        organizationName,
        permissions: pending.permissions as EventPermission[],
        link: eventInvitationUrl(sender.webOrigin, token),
        expiresAt: pending.expiresAt,
      }),
    });
  } catch (err) {
    throw new Error(`Không gửi được email mời vào Sự kiện (${errorName(err)})`);
  }

  // Chỉ đánh dấu khi hash vẫn là của lần chạy này (không đè dấu của một lần chạy khác).
  await sender.db.orm
    .update(ei)
    .set({ emailSentAt: sql`now()` })
    .where(and(eq(ei.id, invitationId), eq(ei.tokenHash, tokenHash)));
  return 'sent';
}

/**
 * Vai `api`: start pg-boss (producer) và tạo queue lúc khởi động; `ready()` chờ việc đó trước khi enqueue (lần trước lỗi
 * thì làm lại). Không đăng ký handler. Provider của `FlowsModule` (lệnh mời nằm ở flows).
 */
@Injectable()
export class EventInvitationQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, EVENT_INVITATION_QUEUE, 'khi mời');
  }
}

export const EVENT_ACCESS_JOBS_CONFIG = Symbol('EVENT_ACCESS_JOBS_CONFIG');

export interface EventAccessJobsConfig {
  WEB_ORIGIN: string;
}

/** Vai `worker`: tạo queue và đăng ký handler gửi email mời vào Sự kiện. */
@Injectable()
export class EventInvitationWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('EventInvitationWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
    @Inject(EVENT_ACCESS_JOBS_CONFIG) private readonly config: EventAccessJobsConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const sender: EventInvitationSender = { db: this.db, email: this.email, webOrigin: this.config.WEB_ORIGIN };
    await registerQueueWorker(this.boss, EVENT_INVITATION_QUEUE, {
      logger: this.logger,
      label: 'Gửi email mời vào Sự kiện',
      // Chỉ id (không email, không tên): lần theo khi có người báo "không nhận được email".
      logContext: ({ invitationId }) => ({ invitationId }),
      handle: async (payload, job) => {
        if ((await sendEventInvitation(sender, payload)) === 'skipped') {
          this.logger.log(
            { jobId: job.id, invitationId: payload.invitationId },
            'Bỏ qua job gửi lời mời Sự kiện: đã gửi, đã thu hồi, đã nhận, hết hạn hoặc không còn',
          );
        }
        return JOB_COMPLETED;
      },
    });
  }
}

/**
 * Job nền của `event-access` cho vai `worker` (gửi email mời vào Sự kiện, Story 10.2). Cần `DbModule`, `JobsModule` và
 * `EmailModule` (toàn cục) ở gốc DI.
 */
@Module({})
export class EventAccessJobsModule {
  static forRoot(config: EventAccessJobsConfig): DynamicModule {
    return {
      module: EventAccessJobsModule,
      providers: [{ provide: EVENT_ACCESS_JOBS_CONFIG, useValue: config }, EventInvitationWorker],
    };
  }
}
