import { Inject, Injectable } from '@nestjs/common';
import { JobQueue, PaymentServiceResumedPayload } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { BOSS, defineQueue, QueueProducer } from '../../platform/jobs/index.js';

/*
 * Job "đã mở lại" của dịch vụ thanh toán (AD-32): `organizer` enqueue cùng `tx` tắt cờ, `payment` đăng ký worker (Đối
 * soát bù mọi Đơn còn mở).
 */

/**
 * Queue "đã mở lại". Retry chỉ cho lỗi DB khi enqueue job tra: 5 lần, chờ 30 giây rồi tăng gấp đôi (tối đa 10 phút), hết
 * lượt thì sang dead-letter. Khai báo ở đây (không ở `payment`) để mọi đường tắt cờ enqueue bằng chính `tx` mà
 * `organizer`/`admin` không import `payment`.
 */
export const PAYMENT_SERVICE_RESUMED_QUEUE = defineQueue({
  name: JobQueue.PAYMENT_SERVICE_RESUMED,
  deadLetter: JobQueue.PAYMENT_SERVICE_RESUMED_DEAD_LETTER,
  options: { retryLimit: 5, retryDelay: 30, retryBackoff: true, retryDelayMax: 600 },
  work: { batchSize: 5, perJobResults: true },
  payload: PaymentServiceResumedPayload,
});

/**
 * Start pg-boss (vai api: producer) và tạo queue "đã mở lại"; mọi đường tắt cờ gọi `ready()` trước transaction (cả vai
 * worker: job dò). Không đăng ký handler.
 */
@Injectable()
export class PaymentServiceQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, PAYMENT_SERVICE_RESUMED_QUEUE, 'khi mở lại dịch vụ thanh toán');
  }
}
