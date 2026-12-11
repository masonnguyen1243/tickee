import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { JobQueue, MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS } from '@tickee/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { auditEvents, type AuditAction } from '../../platform/audit/index.js';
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
import { advisoryLock } from '../../platform/rate-limit/index.js';
import { memberAccountUsernamesOf, userContacts } from '../identity/index.js';
import { buildMemberAccountNoticeEmail, type MemberAccountNoticeEntry } from './member-account-notice-email.js';
import { organizationNameOf, ownerUserIdsOf } from './organizer.service.js';
import { memberAccountNoticeItems } from './schema.js';

/*
 * Email tóm tắt thao tác nhóm Tài khoản Thành viên cho Owner (Story 11.2, AD-12). `flows/member-accounts.flow.ts` enqueue
 * job gốc bằng chính `tx` của thao tác (tạo, đặt lại mật khẩu, mở khóa; `flows/event-members.flow.ts`: gán hay sửa quyền
 * khi tập quyền sau lệnh có quyền ngoài bộ Soát vé, 11/12/2026), gom theo BTC: `singletonKey` = id BTC, khe
 * `MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS` giây (pg-boss chia khe theo epoch). Thao tác đầu của khe xếp một job chạy sau
 * `MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS` giây (tức sau khi khe hết); thao tác sau trong cùng khe không xếp thêm (khe đã có
 * job, kể cả đã chạy xong) và không bị sót, vì job của khe luôn chạy sau mọi thao tác của khe. Không dùng
 * `singletonNextSlot`: job khe kế có thể chạy ngay ở đầu khe kế, làm email đi sớm hơn 5 phút. Job gốc chốt mọi dòng audit nhóm chưa vào đợt nào của BTC vào đợt
 * của mình (`member_account_notice_items`, dưới khóa advisory của BTC), rồi tạo mỗi Owner hiện tại một job con; job con
 * gửi đúng một email liệt kê đúng các dòng của đợt. Nhờ vậy mỗi thao tác có mặt trong đúng một email (cho mỗi Owner), kể
 * cả khi job gốc chạy lại hay hai job chồng nhau. Không có thao tác mới → không gửi. Không bao giờ có mật khẩu.
 */

/** Hành động audit của nhóm cần báo Owner, và tên thao tác trong email. */
const NOTICE_ACTIONS = {
  'member_account.created': 'created',
  'member_account.password_reset': 'password_reset',
  'member_account.enabled': 'enabled',
  'member_account.event_assigned': 'event_assigned',
  'member_account.event_permissions_changed': 'event_permissions_changed',
} as const satisfies Partial<Record<AuditAction, MemberAccountNoticeEntry['action']>>;
type NoticeAction = keyof typeof NOTICE_ACTIONS;
const NOTICE_ACTION_NAMES = Object.keys(NOTICE_ACTIONS) as NoticeAction[];

/** Chỉ gom dòng audit trong chừng này ngày gần đây (job đã hỏng lâu hơn thì không báo bù). */
const NOTICE_LOOKBACK_DAYS = 7;

/** Payload: id BTC; job con thêm id đợt (id job gốc) và người nhận. Không có tên đăng nhập hay email. */
export const MemberAccountNoticePayload = z.object({
  organizationId: z.uuid(),
  batchId: z.uuid().optional(),
  recipientUserId: z.uuid().optional(),
});
export type MemberAccountNoticePayload = z.infer<typeof MemberAccountNoticePayload>;

/** Retry như email cảnh báo: 8 lần, chờ 30 giây rồi tăng gấp đôi (tối đa 1 giờ), hết lượt sang dead-letter. */
export const MEMBER_ACCOUNT_NOTICE_QUEUE = defineQueue({
  name: JobQueue.ORGANIZER_NOTIFY_MEMBER_ACCOUNT_CHANGED,
  deadLetter: JobQueue.ORGANIZER_NOTIFY_MEMBER_ACCOUNT_CHANGED_DEAD_LETTER,
  options: { retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: MemberAccountNoticePayload,
});

/**
 * Hẹn email tóm tắt cho BTC bằng `tx` của thao tác nhóm (rollback thì không có job). Người gọi đã
 * `MemberAccountNoticeQueues.ready()` trước transaction.
 */
export async function enqueueMemberAccountNotice(boss: PgBoss, tx: Tx, organizationId: string): Promise<void> {
  await MEMBER_ACCOUNT_NOTICE_QUEUE.enqueue(
    boss,
    tx,
    { organizationId },
    {
      startAfter: new Date(Date.now() + MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS * 1000),
      singletonKey: organizationId,
      singletonSeconds: MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS,
    },
  );
}

/**
 * Job gốc: chốt vào đợt `batchId` mọi dòng audit nhóm của BTC chưa vào đợt nào (trong `NOTICE_LOOKBACK_DAYS` ngày), dưới
 * khóa advisory của BTC. Trả số dòng của đợt (kể cả dòng đã chốt ở lần chạy trước của cùng job).
 */
export async function claimMemberAccountNoticeBatch(db: Database, organizationId: string, batchId: string): Promise<number> {
  return db.transaction(async (tx) => {
    await advisoryLock(tx, `member-account-notice:${organizationId}`);
    await tx.execute(sql`
      INSERT INTO ${memberAccountNoticeItems} (audit_event_id, organization_id, batch_id)
      SELECT ae.id, ae.organization_id, ${batchId}::uuid
      FROM ${auditEvents} ae
      WHERE ae.organization_id = ${organizationId}::uuid
        AND ae.action IN (${sql.join(
          NOTICE_ACTION_NAMES.map((action) => sql`${action}`),
          sql`, `,
        )})
        AND ae.created_at > now() - make_interval(days => ${NOTICE_LOOKBACK_DAYS})
        AND NOT EXISTS (SELECT 1 FROM ${memberAccountNoticeItems} n WHERE n.audit_event_id = ae.id)
      ON CONFLICT (audit_event_id) DO NOTHING`);
    const rows = await tx
      .select({ id: memberAccountNoticeItems.auditEventId })
      .from(memberAccountNoticeItems)
      .where(
        and(eq(memberAccountNoticeItems.batchId, batchId), eq(memberAccountNoticeItems.organizationId, organizationId)),
      );
    return rows.length;
  });
}

/** Các thao tác của đợt `batchId` (cũ trước), kèm tên đăng nhập và tên người làm. */
export async function memberAccountNoticeEntries(
  db: Database,
  organizationId: string,
  batchId: string,
): Promise<MemberAccountNoticeEntry[]> {
  const rows = await db.orm
    .select({
      action: auditEvents.action,
      targetId: auditEvents.targetId,
      actorUserId: auditEvents.actorUserId,
      at: auditEvents.createdAt,
    })
    .from(memberAccountNoticeItems)
    .innerJoin(auditEvents, eq(auditEvents.id, memberAccountNoticeItems.auditEventId))
    .where(
      and(
        eq(memberAccountNoticeItems.batchId, batchId),
        eq(memberAccountNoticeItems.organizationId, organizationId),
        inArray(auditEvents.action, NOTICE_ACTION_NAMES),
      ),
    )
    .orderBy(asc(auditEvents.createdAt), asc(auditEvents.id));
  const usernames = await memberAccountUsernamesOf(
    db.orm,
    organizationId,
    rows.map((row) => row.targetId),
  );
  const actors = await userContacts(
    db.orm,
    rows.flatMap((row) => (row.actorUserId ? [row.actorUserId] : [])),
  );
  return rows.flatMap((row) => {
    const username = usernames.get(row.targetId);
    if (!username) return [];
    return [
      {
        username,
        action: NOTICE_ACTIONS[row.action as NoticeAction],
        at: row.at,
        actorName: (row.actorUserId ? actors.get(row.actorUserId)?.name.trim() : undefined) || null,
      },
    ];
  });
}

export interface MemberAccountNotifier {
  db: Database;
  email: EmailTransport;
}

/**
 * Job con: gửi email tóm tắt của đợt cho đúng một người. Người nhận không còn là Owner của BTC, không có email, BTC không
 * còn, hay đợt không còn dòng nào → `skipped`. Gửi lỗi → ném lỗi (chỉ tên lớp) để pg-boss retry riêng job con này.
 */
export async function sendMemberAccountNoticeEmail(
  notifier: MemberAccountNotifier,
  payload: { organizationId: string; batchId: string; recipientUserId: string },
): Promise<'sent' | 'skipped'> {
  const { db } = notifier;
  const { organizationId, batchId, recipientUserId } = payload;
  const organizationName = await organizationNameOf(db.orm, { organizationId });
  if (organizationName === null) return 'skipped';
  if (!(await ownerUserIdsOf(db.orm, { organizationId })).includes(recipientUserId)) return 'skipped';
  const to = (await userContacts(db.orm, [recipientUserId])).get(recipientUserId)?.email;
  if (!to) return 'skipped';
  const entries = await memberAccountNoticeEntries(db, organizationId, batchId);
  if (entries.length === 0) return 'skipped';
  const message = buildMemberAccountNoticeEmail({ organizationName, entries });
  try {
    await notifier.email.send({ to, ...message });
  } catch (err) {
    throw new Error(`Không gửi được email tóm tắt Tài khoản Thành viên (${errorName(err)})`);
  }
  return 'sent';
}

/** Vai `api`: start pg-boss (producer) và tạo queue lúc khởi động; `ready()` chờ việc đó trước transaction có thể enqueue. */
@Injectable()
export class MemberAccountNoticeQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, MEMBER_ACCOUNT_NOTICE_QUEUE, 'khi tạo, đặt lại mật khẩu, mở khóa Tài khoản Thành viên hay gán quyền ngoài Soát vé');
  }
}

/** Vai `worker`: job gốc chốt đợt rồi tạo job con theo Owner, job con gửi một email. */
@Injectable()
export class MemberAccountNoticeWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('MemberAccountNoticeWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const notifier: MemberAccountNotifier = { db: this.db, email: this.email };
    await registerQueueWorker(this.boss, MEMBER_ACCOUNT_NOTICE_QUEUE, {
      logger: this.logger,
      label: 'Gửi email tóm tắt Tài khoản Thành viên',
      logContext: ({ organizationId, batchId, recipientUserId }) => ({ organizationId, batchId, recipientUserId }),
      handle: async (payload, job) => {
        const { organizationId, batchId, recipientUserId } = payload;
        if (batchId === undefined || recipientUserId === undefined) {
          const claimed = await claimMemberAccountNoticeBatch(this.db, organizationId, job.id);
          if (claimed === 0) return JOB_COMPLETED;
          const owners = await ownerUserIdsOf(this.db.orm, { organizationId });
          await fanOut(
            this.boss,
            MEMBER_ACCOUNT_NOTICE_QUEUE,
            job.id,
            owners.map((userId) => ({ key: userId, payload: { organizationId, batchId: job.id, recipientUserId: userId } })),
          );
          return JOB_COMPLETED;
        }
        if ((await sendMemberAccountNoticeEmail(notifier, { organizationId, batchId, recipientUserId })) === 'skipped') {
          this.logger.log(
            { jobId: job.id, organizationId, batchId, recipientUserId },
            'Bỏ qua email tóm tắt: BTC không còn, người nhận không còn là Owner hay không có email, hoặc đợt rỗng',
          );
        }
        return JOB_COMPLETED;
      },
    });
  }
}
