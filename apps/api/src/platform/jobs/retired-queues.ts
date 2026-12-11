import type { Logger } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';

/*
 * Queue đã gỡ khỏi mã nhưng có thể còn trong schema `pgboss` của môi trường đã chạy bản cũ (Story 10.5-c). Vai `worker`
 * xóa chúng lúc khởi động: queue mồ côi không có handler, job còn trong đó không bao giờ chạy, và job quét của
 * `platform/alerts` vẫn đếm dead-letter của chúng.
 */

/**
 * Tên cố định, theo thứ tự xóa: queue gốc trước dead-letter của nó (pg-boss không xóa một dead-letter còn queue trỏ tới).
 * Gỡ một queue khỏi `JobQueue` thì thêm tên của nó (và dead-letter) vào đây. Không bao giờ được trùng tên queue đang dùng
 * (`test/platform/retired-queues.test.ts` kiểm).
 */
export const RETIRED_QUEUES: readonly string[] = [
  // Email lời mời vào BTC của mô hình vai cũ (Story 2.4), gỡ ở Story 10.1.
  'organizer.send-admin-invitation',
  'organizer.send-admin-invitation.dead-letter',
  // Email lời mời vào Sự kiện (Story 10.2), gỡ ở Story 11.5.
  'event-access.send-invitation',
  'event-access.send-invitation.dead-letter',
  // Job một lần thu hồi kết nối Google Sheets do người không phải Owner cấp (Story 11.1), gỡ ở Story 11.5.
  'integration.revoke-non-owner-sheet-grants',
];

/**
 * Xóa các queue đã gỡ (kèm job còn trong đó). Gọi lại không sao: `boss.deleteQueue` bỏ qua queue không tồn tại. Lỗi ở
 * một queue chỉ ghi log (tên queue, không payload) rồi làm tiếp queue sau; không bao giờ ném, để không chặn khởi động.
 */
export async function deleteRetiredQueues(
  boss: Pick<PgBoss, 'deleteQueue'>,
  logger: Pick<Logger, 'warn'>,
  names: readonly string[] = RETIRED_QUEUES,
): Promise<void> {
  for (const queue of names) {
    try {
      await boss.deleteQueue(queue);
    } catch (err) {
      logger.warn({ err, queue }, 'Không xóa được queue đã gỡ; sẽ thử lại ở lần khởi động sau');
    }
  }
}
