import { RealtimeTopic, type EventCancelPreview, type EventDetail } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import {
  assertEventOfOrganization,
  cancelEventRow,
  enqueuePublicPageRevalidation,
  eventDetailOf,
  eventPayoutAccountOf,
  type EventImageUrls,
} from '../modules/event/index.js';
import {
  cancelEmailBuyerCountOf,
  cancelOrdersOfEvent,
  enqueueEventCancelled,
  notifyEventOrdersCancelled,
} from '../modules/ordering/index.js';
import { cancelTicketsOfEvent, validTicketCountOfEvent } from '../modules/ticketing/index.js';
import type { AccessContext } from '../platform/access/index.js';
import { audit } from '../platform/audit/index.js';
import type { Database } from '../platform/db/index.js';
import { realtime } from '../platform/realtime/index.js';

/*
 * Hủy Sự kiện (Story 7.1, FR-33, AD-25, AD-27, AD-28): một lệnh ghi `event` (trạng thái), `ordering` (Đơn, tồn kho, job
 * gốc) và `ticketing` (Vé) trong một transaction, nên đặt ở flows; mỗi mô-đun ghi bảng của mình qua hàm công khai. Thứ
 * tự khóa như `markPaid`: dòng Sự kiện `FOR UPDATE` trước, rồi Đơn, rồi tồn kho theo id; không chạm `review_items` (mục
 * `open` vẫn mở). IPN tới giữa lúc hủy chờ khóa `FOR SHARE` của Sự kiện rồi chạy sau, trên Đơn đã hủy. Rollback (lỗi DB,
 * lỗi enqueue…) thì không đổi gì: không job, không tín hiệu, không audit. Người gọi đã `PublicPageQueues.ready()` và
 * `EventCancelledQueues.ready()` trước transaction.
 */

/**
 * `POST /v1/orgs/:orgId/events/:eventId/cancel` (Owner, Admin), một transaction:
 * 1–2. khóa Sự kiện, kiểm trạng thái (`published`/`hidden`, kể cả đã quá `effective_end_at`; khác → `409
 *      EVENT_STATUS_CONFLICT`) và khóa (Sự kiện hay BTC bị khóa → `409 EVENT_LOCKED` / `ORGANIZATION_LOCKED`, Story 7.4),
 *      compare-and-set sang `cancelled` (`event.cancelEventRow`);
 * 3. Đơn `pending` → `cancelled` (`event_cancelled`) và nhả `held`; Đơn `paid`/`review` → `cancelled` (`event_cancelled`),
 *    giữ `paid_*` (`ordering.cancelOrdersOfEvent`);
 * 4. mọi Vé `valid`, kể cả đã check-in → `cancelled` (`event_cancelled`) (`ticketing.cancelTicketsOfEvent`);
 * 5. `review_items` không đổi;
 * 6. job gốc `ordering.event-cancelled` `{ eventId }`, id cố định (fan-out email hủy và Google Sheets lúc xử lý);
 * 7. audit `event.cancelled` (`changedFields: ['status']`);
 * 8. tín hiệu: `order_changed` cho mọi Đơn của Sự kiện và một `event_orders_changed`, một `event_checkins_changed`,
 *    `org_review_items_changed` (thao tác của các mục `open` đổi);
 * 9. revalidate trang `/e/{slug}`.
 * Trả `EventDetail` như Ẩn/Hiện lại/Kết thúc.
 */
export async function cancelEvent(
  db: Database,
  boss: PgBoss,
  images: EventImageUrls,
  ctx: AccessContext,
  eventId: string,
): Promise<EventDetail> {
  const row = await db.transaction(async (tx) => {
    const event = await cancelEventRow(tx, ctx, eventId);
    const scope = { organizationId: event.organizationId, eventId: event.id };
    await cancelOrdersOfEvent(tx, scope);
    await cancelTicketsOfEvent(tx, scope);
    await enqueueEventCancelled(boss, tx, event.id);
    await audit.record(tx, {
      actorUserId: ctx.userId,
      organizationId: ctx.organizationId,
      action: 'event.cancelled',
      target: { type: 'event', id: event.id },
      changedFields: ['status'],
    });
    await notifyEventOrdersCancelled(tx, scope);
    await realtime.notify(tx, RealtimeTopic.EVENT_CHECKINS_CHANGED, { id: event.id, ...scope });
    await realtime.notifyOrganization(tx, RealtimeTopic.ORG_REVIEW_ITEMS_CHANGED, scope.organizationId);
    await enqueuePublicPageRevalidation(boss, tx, event.slug);
    return event;
  });
  // Lệnh ghi đã qua kiểm khóa BTC trong cùng transaction (Story 7.4).
  return eventDetailOf(row, images, false, await eventPayoutAccountOf(db.orm, row));
}

/**
 * `GET /v1/orgs/:orgId/events/:eventId/cancel-preview`: số Vé `valid` (`ticketing`) và số Người mua sẽ nhận email hủy
 * (`ordering`) nếu hủy lúc này, cho `Dialog` xác nhận của web. Chỉ đọc, không khóa. Sự kiện lạ, sai dạng hoặc của BTC
 * khác → `404 EVENT_NOT_FOUND`.
 */
export async function eventCancelPreview(db: Database, ctx: AccessContext, eventId: string): Promise<EventCancelPreview> {
  await assertEventOfOrganization(db.orm, ctx, eventId);
  const [validTickets, emailBuyers] = await Promise.all([
    validTicketCountOfEvent(db.orm, ctx, eventId),
    cancelEmailBuyerCountOf(db.orm, { organizationId: ctx.organizationId, eventId }),
  ]);
  return { validTickets, emailBuyers };
}
