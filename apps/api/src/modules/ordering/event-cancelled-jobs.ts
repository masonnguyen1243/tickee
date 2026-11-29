import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { BuyerEmailKind, EventCancelledPayload, JobQueue, OrderCancelReason } from '@tickee/contracts';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import {
  BOSS,
  childJobId,
  defineQueue,
  derivedJobId,
  JOB_COMPLETED,
  QueueProducer,
  registerQueueWorker,
} from '../../platform/jobs/index.js';
import { SHEET_ROW_CHANGED_QUEUE } from '../ticketing/index.js';
import { BUYER_EMAIL_QUEUE, buyerEmailJobId } from './buyer-email-jobs.js';
import { cancelEmailEligibilityOf } from './event-cancel.js';
import { ORDER_REVIEW_ITEMS, type OrderReviewItemReader } from './review-items-port.js';
import { orders } from './schema.js';

/*
 * Job gốc sau khi hủy Sự kiện (Story 7.1, FR-33, AD-12, AD-23). Một Sự kiện có thể có hàng nghìn Đơn: enqueue mỗi Đơn
 * một job email và một job Google Sheets ngay trong `tx` hủy (đang giữ khóa `FOR UPDATE` của Sự kiện) sẽ kéo dài khóa.
 * Thay vào đó `flows.cancelEvent` enqueue đúng một job gốc `{ eventId }` bằng chính `tx` hủy (rollback thì không có),
 * id cố định theo Sự kiện. Worker đọc mọi Đơn `cancel_reason = 'event_cancelled'` của Sự kiện lúc chạy (đúng tập lệnh
 * hủy vừa đổi: Đơn `pending` bị hủy cũng mang lý do này vì CHECK bắt buộc) theo lô keyset (id tăng dần), rồi mỗi lô:
 * - mỗi Đơn một job `integration.sheet_row_changed` (Đơn `pending` bị hủy vẫn lên Sheet thành dòng "Đã hủy", Quyết định
 *   2), id suy từ id job gốc và id Đơn;
 * - Đơn thuộc diện nhận (từng có Vé hoặc có tiền về, `cancelEmailEligibilityOf`) một email `event_cancelled`, id
 *   `buyerEmailJobId` theo Đơn — cùng id với email mà nhánh Sự kiện đã hủy của `markPaid` enqueue, nên không gửi lặp.
 * Chạy lại (retry sau lỗi DB) chỉ chèn lại đúng các id cũ (`insert` bỏ qua id đã có). Payload và log chỉ có id.
 */

/**
 * Queue job gốc. Retry khi lỗi DB: 5 lần, chờ 10 giây rồi tăng gấp đôi (tối đa 5 phút), hết lượt thì sang dead-letter.
 * Lô nhỏ, tuần tự: mỗi job đã có thể chèn hàng nghìn job con. Lô đầy thì lấy lô kế ngay (`burstWhenBatchFull`), không
 * chờ lượt poll: job tồn lại lúc worker ngừng chạy hết ngay khi worker lên lại.
 */
export const EVENT_CANCELLED_QUEUE = defineQueue({
  name: JobQueue.ORDERING_EVENT_CANCELLED,
  deadLetter: JobQueue.ORDERING_EVENT_CANCELLED_DEAD_LETTER,
  options: { retryLimit: 5, retryDelay: 10, retryBackoff: true, retryDelayMax: 300 },
  work: { batchSize: 2, burstWhenBatchFull: true, perJobResults: true },
  payload: EventCancelledPayload,
});

/** Id cố định của job gốc của Sự kiện `eventId` (mỗi Sự kiện chỉ hủy được một lần). */
export const eventCancelledJobId = (eventId: string): string =>
  derivedJobId(eventId, JobQueue.ORDERING_EVENT_CANCELLED);

/**
 * Enqueue job gốc `{ eventId }` bằng chính `tx` hủy, id cố định (`eventCancelledJobId`; đã có thì không làm gì). Người
 * gọi đã `EventCancelledQueues.ready()` trước transaction.
 */
export async function enqueueEventCancelled(boss: PgBoss, tx: Tx, eventId: string): Promise<void> {
  await EVENT_CANCELLED_QUEUE.enqueue(boss, tx, { eventId }, { id: eventCancelledJobId(eventId) });
}

/**
 * Số Đơn mỗi lô mặc định: một câu đọc Đơn, một câu đọc Vé, một câu đọc mục Cần xử lý và tối đa hai lần `insert`; bộ nhớ
 * của job chỉ giữ một lô.
 */
export const EVENT_CANCELLED_CHUNK = 500;

/** Kết quả job gốc (cho log và test): số Đơn `event_cancelled` (= số job Sheet) và số email hủy. */
export interface EventCancelledFanOut {
  orders: number;
  emails: number;
}

/**
 * Xử lý job gốc của Sự kiện `eventId` (xem đầu file). Đọc Đơn theo keyset: mỗi lô một câu `SELECT … WHERE id > <id cuối
 * lô trước> ORDER BY id LIMIT chunkSize` (mặc định `EVENT_CANCELLED_CHUNK`), xử lý xong lô mới đọc lô kế; lô ngắn hơn
 * `chunkSize` là lô cuối. Không có `OFFSET`, nên Đơn đổi giữa hai lô (vd. `markPaid` chuyển một Đơn `expired` sang
 * `event_cancelled`) không làm sót hay lặp Đơn đã đọc; Đơn mới có id nhỏ hơn con trỏ thì `markPaid` đã tự enqueue Sheet
 * và email. Lỗi DB → ném (job gốc retry, các job con đã chèn được giữ nguyên nhờ id cố định).
 */
export async function fanOutEventCancelled(
  db: Database,
  boss: PgBoss,
  reviewItems: OrderReviewItemReader,
  { eventId }: EventCancelledPayload,
  chunkSize: number = EVENT_CANCELLED_CHUNK,
): Promise<EventCancelledFanOut> {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new Error(`Cỡ lô không hợp lệ: ${chunkSize}`);
  const rootJobId = eventCancelledJobId(eventId);
  const ofEvent = and(eq(orders.eventId, eventId), eq(orders.cancelReason, OrderCancelReason.EVENT_CANCELLED));
  let total = 0;
  let emails = 0;
  let after: string | null = null;
  for (;;) {
    const chunk = await db.orm
      .select({ id: orders.id, paidAt: orders.paidAt, paidAmount: orders.paidAmount })
      .from(orders)
      .where(after === null ? ofEvent : and(ofEvent, gt(orders.id, after)))
      .orderBy(asc(orders.id))
      .limit(chunkSize);
    if (chunk.length === 0) break;
    total += chunk.length;
    after = chunk[chunk.length - 1]!.id;
    const eligible = await cancelEmailEligibilityOf(db.orm, reviewItems, chunk);
    await boss.insert(
      SHEET_ROW_CHANGED_QUEUE.name,
      chunk.map((order) => ({
        id: childJobId(rootJobId, order.id),
        data: SHEET_ROW_CHANGED_QUEUE.payload.parse({ eventId, orderId: order.id }),
      })),
    );
    const emailJobs = chunk
      .filter((order) => eligible.has(order.id))
      .map((order) => ({
        id: buyerEmailJobId(BuyerEmailKind.EVENT_CANCELLED, order.id),
        data: BUYER_EMAIL_QUEUE.payload.parse({ kind: BuyerEmailKind.EVENT_CANCELLED, orderId: order.id }),
      }));
    if (emailJobs.length > 0) await boss.insert(BUYER_EMAIL_QUEUE.name, emailJobs);
    emails += emailJobs.length;
    if (chunk.length < chunkSize) break;
  }
  return { orders: total, emails };
}

/**
 * Vai `api`: start pg-boss (producer) và tạo queue lúc khởi động; `ready()` chờ việc đó trước transaction hủy Sự kiện
 * (lần trước lỗi thì làm lại). Không đăng ký handler.
 */
@Injectable()
export class EventCancelledQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, EVENT_CANCELLED_QUEUE, 'khi hủy Sự kiện');
  }
}

/**
 * Vai `worker`: tạo queue job gốc và hai queue đích (email Người mua, `sheet_row_changed`: `insert` ném lỗi khi queue
 * chưa có), rồi đăng ký handler job gốc.
 */
@Injectable()
export class EventCancelledWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger('EventCancelledWorker');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(ORDER_REVIEW_ITEMS) private readonly reviewItems: OrderReviewItemReader,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await BUYER_EMAIL_QUEUE.ensure(this.boss);
    await SHEET_ROW_CHANGED_QUEUE.ensure(this.boss);
    await registerQueueWorker(this.boss, EVENT_CANCELLED_QUEUE, {
      logger: this.logger,
      label: 'Job gốc sau khi hủy Sự kiện',
      logContext: ({ eventId }) => ({ eventId }),
      handle: async (payload, job) => {
        const result = await fanOutEventCancelled(this.db, this.boss, this.reviewItems, payload);
        // Chỉ id và số đếm trong log.
        this.logger.log({ jobId: job.id, eventId: payload.eventId, ...result }, 'Xử lý job gốc sau khi hủy Sự kiện');
        return JOB_COMPLETED;
      },
    });
  }
}
