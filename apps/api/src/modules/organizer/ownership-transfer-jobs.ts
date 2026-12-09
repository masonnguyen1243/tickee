import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  JobQueue,
  maskEmail,
  organizationSectionPath,
  OwnershipTransferStartedPayload,
  OwnershipTransferredPayload,
  ownershipTransferUrl,
  SendOwnershipTransferInvitationPayload,
} from '@tickee/contracts';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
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
  type ResubmitOutcome,
} from '../../platform/jobs/index.js';
import { userContacts } from '../identity/index.js';
import { organizationNameOf } from './organizer.service.js';
import {
  buildOwnershipTransferInvitationEmail,
  buildOwnershipTransferredEmail,
  buildOwnershipTransferStartedEmail,
} from './ownership-transfer-email.js';
import { ownershipTransfers } from './schema.js';
import { generateTransferToken, hashTransferToken } from './transfer-token.js';

/*
 * Job email của chuyển quyền Owner (Story 10.5-a, AD-12, AD-26).
 * - Email mời: lệnh mời enqueue bằng chính `tx` của nó; worker sinh token lúc gửi, nên token thô không bao giờ nằm trong
 *   DB hay payload job. Payload chỉ id lời mời; email người nhận, hạn và tên BTC đọc lúc gửi.
 * - Email báo đã chuyển: lệnh nhận quyền enqueue một job gốc bằng chính `tx`; job gốc tạo hai job con (Owner cũ, Owner
 *   mới), mỗi job con gửi đúng một email. SMTP lỗi với một địa chỉ thì chỉ job con của người đó retry.
 */

/** Origin web của worker: link nhận quyền và link trang BTC trong email. */
export const OWNERSHIP_TRANSFER_EMAIL_SETTINGS = Symbol('OWNERSHIP_TRANSFER_EMAIL_SETTINGS');

export interface OwnershipTransferEmailSettings {
  webOrigin: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Email mời nhận quyền Owner
// ---------------------------------------------------------------------------------------------------------------

/**
 * Queue gửi email mời. Retry khi gửi lỗi (SMTP chập chờn): 8 lần, chờ 30 giây rồi tăng gấp đôi (tối đa 1 giờ): vài giờ
 * trước khi bỏ cuộc, còn xa hạn 7 ngày của lời mời. Hết lượt thì pg-boss chép job sang dead-letter. Policy `exclusive`
 * với `singletonKey` = id lời mời: mỗi lời mời có tối đa một job còn sống (chờ chạy, chờ thử lại hoặc đang chạy), nên hai
 * lượt gửi của cùng một lời mời không bao giờ chạy chồng nhau.
 */
export const OWNERSHIP_TRANSFER_INVITATION_QUEUE = defineQueue({
  name: JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION,
  deadLetter: JobQueue.ORGANIZER_SEND_OWNERSHIP_TRANSFER_INVITATION_DEAD_LETTER,
  options: { policy: 'exclusive', retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: SendOwnershipTransferInvitationPayload,
});
export const OWNERSHIP_TRANSFER_INVITATION_QUEUE_OPTIONS = OWNERSHIP_TRANSFER_INVITATION_QUEUE.queueOptions;

/** Tạo queue gửi lời mời và dead-letter của nó (gọi lại không sao). */
export const ensureOwnershipTransferInvitationQueues = (boss: PgBoss): Promise<void> =>
  OWNERSHIP_TRANSFER_INVITATION_QUEUE.ensure(boss);

/**
 * Enqueue job gửi email mời bằng chính `tx` tạo lời mời: `tx` rollback thì không có job; commit thì job chắc chắn có.
 * Email không bao giờ được gửi trong transaction.
 */
export async function enqueueOwnershipTransferInvitation(
  boss: PgBoss,
  tx: Tx,
  payload: SendOwnershipTransferInvitationPayload,
): Promise<void> {
  await OWNERSHIP_TRANSFER_INVITATION_QUEUE.enqueue(boss, tx, payload, { singletonKey: payload.transferId });
}

/**
 * "Gửi lại" (Story 10.5-c), bằng `tx` của bên gọi: không còn job sống của lời mời → tạo job mới (`created`); job cũ còn
 * chờ chạy hoặc chờ thử lại → không tạo gì, kéo job đó về chạy ngay (`expedited`); job đang chạy → không làm gì
 * (`running`). Không bao giờ có hai job sống cho một lời mời.
 */
export const resubmitOwnershipTransferInvitation = (
  boss: PgBoss,
  tx: Tx,
  payload: SendOwnershipTransferInvitationPayload,
): Promise<ResubmitOutcome> => OWNERSHIP_TRANSFER_INVITATION_QUEUE.resubmit(boss, tx, payload, payload.transferId);

export interface OwnershipTransferInvitationSender {
  db: Database;
  email: EmailTransport;
  /** Origin web, link là `{webOrigin}/nhan-quyen-owner#{token}`. */
  webOrigin: string;
}

/**
 * Gửi email mời (handler của job). Idempotent: lời mời đã gửi, đã hủy, đã nhận, hết hạn, không tồn tại, hoặc BTC không
 * còn → bỏ qua (`skipped`), job vẫn hoàn tất. Còn cần gửi thì sinh token mới, ghi hash (ghi đè hash của lần chạy trước
 * nếu lần đó chưa gửi được: link cũ chưa tới tay ai), gửi email ngoài transaction, rồi đánh dấu đã gửi. Hàm này KHÔNG tự
 * chặn hai lượt chạy chồng nhau của cùng một lời mời (cả hai sẽ gửi, link của lượt trước chết): việc đó do queue bảo đảm
 * (policy `exclusive`, mỗi lời mời một job sống). Gửi lỗi → ném
 * lỗi để pg-boss retry; lỗi chỉ mang tên lớp (message của lỗi SMTP có thể chứa địa chỉ email, mà job lưu lỗi vào DB).
 */
export async function sendOwnershipTransferInvitation(
  sender: OwnershipTransferInvitationSender,
  { transferId }: SendOwnershipTransferInvitationPayload,
): Promise<'sent' | 'skipped'> {
  const token = generateTransferToken();
  const tokenHash = hashTransferToken(token);
  const ot = ownershipTransfers;
  const [pending] = await sender.db.orm
    .update(ot)
    .set({ tokenHash })
    .where(
      and(
        eq(ot.id, transferId),
        isNull(ot.emailSentAt),
        isNull(ot.revokedAt),
        isNull(ot.acceptedAt),
        gt(ot.expiresAt, sql`now()`),
      ),
    )
    .returning({ email: ot.email, organizationId: ot.organizationId, expiresAt: ot.expiresAt });
  if (!pending) return 'skipped';

  const organizationName = await organizationNameOf(sender.db.orm, pending);
  if (organizationName === null) return 'skipped';

  try {
    await sender.email.send({
      to: pending.email,
      ...buildOwnershipTransferInvitationEmail({
        organizationName,
        link: ownershipTransferUrl(sender.webOrigin, token),
        expiresAt: pending.expiresAt,
      }),
    });
  } catch (err) {
    throw new Error(`Không gửi được email mời nhận quyền Owner (${errorName(err)})`);
  }

  // Chỉ đánh dấu khi hash vẫn là của lần chạy này (không đè dấu của một lần chạy khác).
  await sender.db.orm
    .update(ot)
    .set({ emailSentAt: sql`now()` })
    .where(and(eq(ot.id, transferId), eq(ot.tokenHash, tokenHash)));
  return 'sent';
}

/**
 * Vai `api`: start pg-boss (producer) và tạo queue lúc khởi động; `ready()` chờ việc đó trước khi enqueue (lần trước lỗi
 * thì làm lại). Không đăng ký handler. Provider của `FlowsModule` (lệnh mời nằm ở flows).
 */
@Injectable()
export class OwnershipTransferInvitationQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, OWNERSHIP_TRANSFER_INVITATION_QUEUE, 'khi mời nhận quyền Owner');
  }
}

/** Vai `worker`: tạo queue và đăng ký handler gửi email mời nhận quyền Owner. */
@Injectable()
export class OwnershipTransferInvitationWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('OwnershipTransferInvitationWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
    @Inject(OWNERSHIP_TRANSFER_EMAIL_SETTINGS) private readonly settings: OwnershipTransferEmailSettings,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const sender: OwnershipTransferInvitationSender = {
      db: this.db,
      email: this.email,
      webOrigin: this.settings.webOrigin,
    };
    await registerQueueWorker(this.boss, OWNERSHIP_TRANSFER_INVITATION_QUEUE, {
      logger: this.logger,
      label: 'Gửi email mời nhận quyền Owner',
      // Chỉ id (không email, không tên): lần theo khi có người báo "không nhận được email".
      logContext: ({ transferId }) => ({ transferId }),
      handle: async (payload, job) => {
        if ((await sendOwnershipTransferInvitation(sender, payload)) === 'skipped') {
          this.logger.log(
            { jobId: job.id, transferId: payload.transferId },
            'Bỏ qua job gửi lời mời chuyển quyền: đã gửi, đã hủy, đã nhận, hết hạn hoặc không còn',
          );
        }
        return JOB_COMPLETED;
      },
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Email báo chính Owner đang mời: một lời mời chuyển quyền vừa được tạo
// ---------------------------------------------------------------------------------------------------------------

/** Như email mời: 8 lần retry, 30 giây rồi gấp đôi (tối đa 1 giờ), rồi dead-letter. */
export const OWNERSHIP_TRANSFER_STARTED_QUEUE = defineQueue({
  name: JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED,
  deadLetter: JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFER_STARTED_DEAD_LETTER,
  options: { retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: OwnershipTransferStartedPayload,
});
export const OWNERSHIP_TRANSFER_STARTED_QUEUE_OPTIONS = OWNERSHIP_TRANSFER_STARTED_QUEUE.queueOptions;

/** Enqueue bằng chính `tx` tạo lời mời. Người gọi đã `OwnershipTransferStartedQueues.ready()` trước transaction. */
export async function enqueueOwnershipTransferStarted(
  boss: PgBoss,
  tx: Tx,
  payload: OwnershipTransferStartedPayload,
): Promise<void> {
  await OWNERSHIP_TRANSFER_STARTED_QUEUE.enqueue(boss, tx, payload);
}

/**
 * Gửi email "bạn vừa bắt đầu chuyển quyền Owner" tới email tài khoản của người mời (handler của job). Lời mời hay BTC
 * không còn, hoặc tài khoản người mời không có email → `skipped`. Gửi cả khi lời mời đã bị hủy hay đã nhận trong lúc chờ
 * (Owner thật vẫn cần biết việc đã xảy ra). Thư chỉ có email người nhận dạng đã che, không có token. Gửi lỗi → ném lỗi
 * chỉ mang tên lớp để pg-boss retry.
 */
export async function sendOwnershipTransferStartedEmail(
  notifier: OwnershipTransferNotifier,
  { transferId }: OwnershipTransferStartedPayload,
): Promise<'sent' | 'skipped'> {
  const ot = ownershipTransfers;
  const [transfer] = await notifier.db.orm
    .select({ organizationId: ot.organizationId, email: ot.email, expiresAt: ot.expiresAt, invitedBy: ot.invitedBy })
    .from(ot)
    .where(eq(ot.id, transferId));
  if (!transfer) return 'skipped';
  const organizationName = await organizationNameOf(notifier.db.orm, transfer);
  if (organizationName === null) return 'skipped';
  const to = (await userContacts(notifier.db.orm, [transfer.invitedBy])).get(transfer.invitedBy)?.email;
  if (!to) return 'skipped';
  try {
    await notifier.email.send({
      to,
      ...buildOwnershipTransferStartedEmail({
        organizationName,
        maskedEmail: maskEmail(transfer.email),
        expiresAt: transfer.expiresAt,
        settingsUrl: `${notifier.webOrigin.replace(/\/+$/, '')}${organizationSectionPath(transfer.organizationId, 'settings')}`,
      }),
    });
  } catch (err) {
    throw new Error(`Không gửi được email báo Owner về lời mời chuyển quyền (${errorName(err)})`);
  }
  return 'sent';
}

/** Vai `api`: producer của queue báo Owner; `ready()` trước transaction của lệnh mời. Provider của `FlowsModule`. */
@Injectable()
export class OwnershipTransferStartedQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, OWNERSHIP_TRANSFER_STARTED_QUEUE, 'khi mời nhận quyền Owner (báo Owner)');
  }
}

/** Vai `worker`: gửi email báo Owner về lời mời chuyển quyền vừa tạo. */
@Injectable()
export class OwnershipTransferStartedWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('OwnershipTransferStartedWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
    @Inject(OWNERSHIP_TRANSFER_EMAIL_SETTINGS) private readonly settings: OwnershipTransferEmailSettings,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const notifier: OwnershipTransferNotifier = { db: this.db, email: this.email, webOrigin: this.settings.webOrigin };
    await registerQueueWorker(this.boss, OWNERSHIP_TRANSFER_STARTED_QUEUE, {
      logger: this.logger,
      label: 'Gửi email báo Owner về lời mời chuyển quyền',
      // Chỉ id trong log (không email).
      logContext: ({ transferId }) => ({ transferId }),
      handle: async (payload, job) => {
        if ((await sendOwnershipTransferStartedEmail(notifier, payload)) === 'skipped') {
          this.logger.log(
            { jobId: job.id, transferId: payload.transferId },
            'Bỏ qua email báo Owner: lời mời, BTC không còn hoặc Owner không có email',
          );
        }
        return JOB_COMPLETED;
      },
    });
  }
}

export interface OwnershipTransferNotifier {
  db: Database;
  email: EmailTransport;
  webOrigin: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Email báo quyền Owner đã chuyển (Owner cũ và Owner mới)
// ---------------------------------------------------------------------------------------------------------------

/** Như email cảnh báo đổi tài khoản nhận tiền: 8 lần retry, 30 giây rồi gấp đôi (tối đa 1 giờ), rồi dead-letter. */
export const OWNERSHIP_TRANSFERRED_QUEUE = defineQueue({
  name: JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED,
  deadLetter: JobQueue.ORGANIZER_NOTIFY_OWNERSHIP_TRANSFERRED_DEAD_LETTER,
  options: { retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: OwnershipTransferredPayload,
});
export const OWNERSHIP_TRANSFERRED_QUEUE_OPTIONS = OWNERSHIP_TRANSFERRED_QUEUE.queueOptions;

/** Tạo queue và dead-letter (gọi lại không sao). */
export const ensureOwnershipTransferredQueues = (boss: PgBoss): Promise<void> => OWNERSHIP_TRANSFERRED_QUEUE.ensure(boss);

/**
 * Enqueue job gốc báo chuyển quyền bằng chính `tx` của thay đổi: `tx` rollback thì không có job. Người gọi đã
 * `OwnershipTransferredQueues.ready()` trước transaction.
 */
export async function enqueueOwnershipTransferred(
  boss: PgBoss,
  tx: Tx,
  payload: Omit<OwnershipTransferredPayload, 'recipientUserId'>,
): Promise<void> {
  await OWNERSHIP_TRANSFERRED_QUEUE.enqueue(boss, tx, payload);
}

/** Job gốc: người nhận email báo chuyển quyền: Owner cũ rồi Owner mới. BTC không còn → `skipped`. */
export async function ownershipTransferRecipients(
  db: Database,
  payload: OwnershipTransferredPayload,
): Promise<string[] | 'skipped'> {
  if ((await organizationNameOf(db.orm, payload)) === null) return 'skipped';
  return [payload.previousOwnerUserId, payload.newOwnerUserId];
}

/**
 * Job con: gửi email báo chuyển quyền cho đúng một người (tên BTC, tên của Owner cũ và Owner mới đọc lúc gửi). BTC không
 * còn, người nhận không còn tài khoản hoặc không có email → `skipped`. Gửi lỗi → ném lỗi (chỉ tên lớp: message của lỗi
 * SMTP có thể chứa địa chỉ email, mà job lưu lỗi vào DB) để pg-boss retry riêng job con này.
 */
export async function sendOwnershipTransferredEmail(
  notifier: OwnershipTransferNotifier,
  payload: OwnershipTransferredPayload,
  recipientUserId: string,
): Promise<'sent' | 'skipped'> {
  const { db } = notifier;
  const name = await organizationNameOf(db.orm, payload);
  if (name === null) return 'skipped';

  const contacts = await userContacts(db.orm, [payload.previousOwnerUserId, payload.newOwnerUserId, recipientUserId]);
  const to = contacts.get(recipientUserId)?.email;
  if (!to) return 'skipped';
  // Tên, không thì email đã che, không thì nhãn chung: thư của người này không lộ email hay số điện thoại của người kia.
  const label = (userId: string, fallback: string) => {
    const contact = contacts.get(userId);
    return contact?.name.trim() || (contact?.email ? maskEmail(contact.email) : fallback);
  };
  const message = buildOwnershipTransferredEmail({
    organizationName: name,
    previousOwner: label(payload.previousOwnerUserId, 'Owner trước'),
    newOwner: label(payload.newOwnerUserId, 'Owner mới'),
    recipient: recipientUserId === payload.newOwnerUserId ? 'new' : 'previous',
    contactPhoneUrl: `${notifier.webOrigin.replace(/\/+$/, '')}${organizationSectionPath(payload.organizationId, 'payout-account')}`,
  });
  try {
    await notifier.email.send({ to, ...message });
  } catch (err) {
    throw new Error(`Không gửi được email báo chuyển quyền Owner (${errorName(err)})`);
  }
  return 'sent';
}

/**
 * Vai `api`: start pg-boss (producer) và tạo queue lúc khởi động; `ready()` chờ việc đó trước transaction (lần trước lỗi
 * thì làm lại). Provider của `FlowsModule`.
 */
@Injectable()
export class OwnershipTransferredQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, OWNERSHIP_TRANSFERRED_QUEUE, 'khi chuyển quyền Owner');
  }
}

/** Vai `worker`: tạo queue và đăng ký handler: job gốc tạo job con theo người nhận, job con gửi một email. */
@Injectable()
export class OwnershipTransferredWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('OwnershipTransferredWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
    @Inject(OWNERSHIP_TRANSFER_EMAIL_SETTINGS) private readonly settings: OwnershipTransferEmailSettings,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const notifier: OwnershipTransferNotifier = { db: this.db, email: this.email, webOrigin: this.settings.webOrigin };
    await registerQueueWorker(this.boss, OWNERSHIP_TRANSFERRED_QUEUE, {
      logger: this.logger,
      label: 'Gửi email chuyển quyền Owner',
      // Chỉ id trong log (không email, không tên).
      logContext: ({ organizationId, recipientUserId }) => ({ organizationId, recipientUserId }),
      handle: async (payload, job) => {
        const { organizationId, recipientUserId } = payload;
        if (recipientUserId === undefined) {
          const recipients = await ownershipTransferRecipients(this.db, payload);
          if (recipients === 'skipped') {
            this.logger.log({ jobId: job.id, organizationId }, 'Bỏ qua email chuyển quyền: BTC không còn');
            return JOB_COMPLETED;
          }
          await fanOut(
            this.boss,
            OWNERSHIP_TRANSFERRED_QUEUE,
            job.id,
            recipients.map((userId) => ({ key: userId, payload: { ...payload, recipientUserId: userId } })),
          );
          return JOB_COMPLETED;
        }
        if ((await sendOwnershipTransferredEmail(notifier, payload, recipientUserId)) === 'skipped') {
          this.logger.log(
            { jobId: job.id, organizationId, recipientUserId },
            'Bỏ qua email chuyển quyền: BTC hoặc người nhận không còn',
          );
        }
        return JOB_COMPLETED;
      },
    });
  }
}
