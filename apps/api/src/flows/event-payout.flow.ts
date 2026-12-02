import type { EventDetail, SetEventPayoutAccountRequest } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import {
  eventDetailOf,
  eventPayoutAccountOf,
  organizationLocked,
  setEventPayoutAccount,
  type EventImageUrls,
} from '../modules/event/index.js';
import { consumeReauth, type ReauthProof } from '../modules/identity/index.js';
import { accountNotFound, enqueueEventPayoutChanged, payoutAccountLabelOf } from '../modules/organizer/index.js';
import type { AccessContext } from '../platform/access/index.js';
import { audit } from '../platform/audit/index.js';
import type { Database } from '../platform/db/index.js';

/*
 * Đổi tài khoản nhận tiền của một Sự kiện (Owner, có xác nhận lại): một lệnh ghi `events.payout_account_id` (`event`),
 * kiểm tài khoản đích (`organizer`), tiêu lần xác nhận (`identity`), ghi audit và enqueue email cảnh báo cho Owner +
 * Admin (`organizer`) trong cùng một transaction, nên đặt ở flows. Lỗi (404, enqueue…) ném trong transaction thì cả
 * lần tiêu xác nhận cũng rollback. Người gọi đã `EventPayoutQueues.ready()` trước transaction.
 */

export interface EventPayoutDeps {
  db: Database;
  boss: PgBoss;
}

/**
 * `PUT /v1/orgs/:orgId/events/:eventId/payout-account`. Thứ tự trong transaction: tiêu xác nhận lại; khi
 * `payoutAccountId` khác `null`, tài khoản phải đang liên kết và của BTC (không thì `404` cùng mã với hủy liên kết tài
 * khoản lạ); đặt cột (Sự kiện lạ, sai dạng hay của BTC khác → `404 EVENT_NOT_FOUND`; Sự kiện đã hủy vẫn đổi được);
 * khi giá trị thực sự đổi: audit `event.payout_account_changed` rồi enqueue email. Đặt lại đúng giá trị đang lưu vẫn
 * tiêu xác nhận nhưng không audit, không email. Trả `EventDetail` mới.
 */
export async function changeEventPayoutAccount(
  deps: EventPayoutDeps,
  ctx: AccessContext,
  eventId: string,
  input: SetEventPayoutAccountRequest,
  reauth: ReauthProof,
  images: EventImageUrls,
): Promise<EventDetail> {
  const { db, boss } = deps;
  const { payoutAccountId } = input;
  const row = await db.transaction(async (tx) => {
    await consumeReauth(tx, { userId: ctx.userId, ...reauth });
    if (
      payoutAccountId !== null &&
      !(await payoutAccountLabelOf(tx, { organizationId: ctx.organizationId, payoutAccountId }))
    ) {
      throw accountNotFound();
    }
    const { previousAccountId, changed, event } = await setEventPayoutAccount(tx, ctx, eventId, payoutAccountId);
    if (changed) {
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: 'event.payout_account_changed',
        target: { type: 'event', id: event.id },
        changedFields: ['payout_account_id'],
      });
      await enqueueEventPayoutChanged(boss, tx, {
        organizationId: ctx.organizationId,
        eventId: event.id,
        eventName: event.name,
        previousAccountId,
        nextAccountId: payoutAccountId,
        actorUserId: ctx.userId,
        changedAt: new Date().toISOString(),
      });
    }
    return event;
  });
  return eventDetailOf(row, images, await organizationLocked(db.orm, ctx), await eventPayoutAccountOf(db.orm, row));
}
