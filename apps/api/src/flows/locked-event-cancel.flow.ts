import {
  EventStatus,
  ModeratedOrganizationEventStatus,
  RealtimeTopic,
  type ModeratedOrganizationEventList,
  type EventCancelPreview,
  type LockedEventCancelResult,
  type LockState,
} from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { appendModerationLog } from '../modules/admin/index.js';
import {
  cancelLockedEventRow,
  eventNotFound,
  moderatedEventsOf,
  moderatedEventsOfOrganization,
  type EventLock,
  type ModeratedEventRow,
} from '../modules/event/index.js';
import { cancelEmailBuyerCountOf } from '../modules/ordering/index.js';
import { moderatedOrganizationsOf, organizationNotFound } from '../modules/organizer/index.js';
import { validTicketCountOfEvent, validTicketCountsOfEvents } from '../modules/ticketing/index.js';
import { platformAdminScope, type PlatformAdminContext } from '../platform/access/index.js';
import type { Database } from '../platform/db/index.js';
import { realtime } from '../platform/realtime/index.js';
import { cancelEventEffects } from './event-cancel.flow.js';

/*
 * Quản trị Tingee hủy Sự kiện đang bị khóa (Story 7.5, FR-35, AD-25, AD-27): đúng luồng hủy của BTC (Story 7.1, bước 3–9 ở
 * `cancelEventEffects`) trong một transaction, khác ba điểm: bỏ kiểm khóa nhưng đòi Sự kiện hoặc BTC đang bị khóa; người
 * làm là Quản trị Tingee; thêm một dòng nhật ký khóa (`cancelled`, lý do) và tín hiệu `org_status_changed`. Sự kiện
 * mang cờ `cancelled_by_platform` để email hủy nói Tingee đã hủy. Khóa Sự kiện và BTC giữ nguyên; không email hay thông
 * báo cho BTC; không đóng báo cáo, không mở khóa. Hai đường đọc (xem trước, Sự kiện của BTC) đặt cạnh lệnh hủy như
 * `eventCancelPreview` của 7.1, vì đọc cả `event`, `ordering`, `ticketing`; mỗi lần đọc ghi `platform_admin.read` trong
 * transaction đọc (`platformAdminScope`).
 */

const lockStateOf = (lock: EventLock | null): LockState | null =>
  lock ? { lockedAt: lock.lockedAt.toISOString(), reason: lock.reason } : null;

/**
 * `POST /v1/admin/events/:eventId/cancel`, một transaction:
 * 1. khóa dòng Sự kiện `FOR UPDATE`; nháp, lạ, id sai → `404 EVENT_NOT_FOUND`; đã hủy → `409 EVENT_STATUS_CONFLICT`; cả
 *    Sự kiện lẫn BTC không bị khóa → `409 EVENT_NOT_LOCKED`; rồi `cancelled` + `cancelled_at` + cờ Tingee hủy
 *    (`event.cancelLockedEventRow`), kể cả đã quá `effective_end_at`;
 * 2. một dòng nhật ký khóa (`event`, `cancelled`, lý do, người hủy; `appendModerationLog`);
 * 3. `org_status_changed` của BTC;
 * 4. bước 3–9 của 7.1 (`cancelEventEffects`: Đơn, Vé, job gốc `ordering.event-cancelled`, audit `event.cancelled` với
 *    actor là Quản trị Tingee và BTC của Sự kiện, tín hiệu, revalidate `/e/{slug}` ở cuối).
 * Nhật ký và tín hiệu BTC ghi trước `cancelEventEffects`, để lỗi ở bất kỳ bước nào sau đó (tới revalidate, bước cuối) đều
 * rollback cả hai. Rollback thì không còn gì (cờ, Đơn, Vé, nhật ký, audit, job, tín hiệu). Người gọi đã kiểm
 * `Idempotency-Key` và body, và đã `PublicPageQueues.ready()`, `EventCancelledQueues.ready()` trước transaction.
 */
export async function cancelLockedEvent(
  db: Database,
  boss: PgBoss,
  ctx: PlatformAdminContext,
  eventId: string,
  reason: string,
): Promise<LockedEventCancelResult> {
  return db.transaction(async (tx) => {
    const event = await cancelLockedEventRow(tx, eventId);
    await appendModerationLog(tx, {
      organizationId: event.organizationId,
      eventId: event.id,
      target: 'event',
      action: 'cancelled',
      reason,
      actorUserId: ctx.userId,
    });
    await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, event.organizationId);
    await cancelEventEffects(tx, boss, event, ctx.userId);
    // Khóa giữ nguyên (`null` khi chỉ BTC bị khóa); CHECK `events_lock_check` bảo đảm ba cột khóa cùng có.
    const lock =
      event.lockedAt !== null && event.lockedBy !== null && event.lockReason !== null
        ? lockStateOf({ lockedAt: event.lockedAt, lockedBy: event.lockedBy, reason: event.lockReason })
        : null;
    return { id: event.id, name: event.name, slug: event.slug, status: EventStatus.CANCELLED, lock };
  });
}

/**
 * `GET /v1/admin/events/:eventId/cancel-preview`: số Vé `valid` và số Người mua sẽ nhận email hủy nếu hủy lúc này, cùng
 * hàm đếm với `eventCancelPreview` của BTC. Sự kiện nháp, lạ hay id sai → `404 EVENT_NOT_FOUND`. Chỉ đọc, không khóa; ghi
 * `platform_admin.read` trong transaction đọc.
 */
export async function platformAdminEventCancelPreview(
  db: Database,
  ctx: PlatformAdminContext,
  eventId: string,
): Promise<EventCancelPreview> {
  return db.transaction(async (tx) => {
    const reader = await platformAdminScope(tx, ctx, { type: 'event_cancel_preview', id: eventId });
    const event = (await moderatedEventsOf(reader, [eventId])).get(eventId.toLowerCase());
    if (!event) throw eventNotFound();
    const scope = { organizationId: event.organizationId };
    const validTickets = await validTicketCountOfEvent(reader, scope, event.id);
    const emailBuyers = await cancelEmailBuyerCountOf(reader, { ...scope, eventId: event.id });
    return { validTickets, emailBuyers };
  });
}

/**
 * Trạng thái `events.status` → trạng thái trong danh sách Sự kiện của BTC: đủ ba giá trị, không mặc định. Trạng thái khác
 * (nháp, đã lọc ở `moderatedEventsOfOrganization`) là lỗi lập trình → ném, cả transaction đọc rollback.
 */
function organizationEventStatusOf(status: ModeratedEventRow['status']): ModeratedOrganizationEventStatus {
  switch (status) {
    case EventStatus.PUBLISHED:
      return ModeratedOrganizationEventStatus.PUBLISHED;
    case EventStatus.HIDDEN:
      return ModeratedOrganizationEventStatus.HIDDEN;
    case EventStatus.CANCELLED:
      return ModeratedOrganizationEventStatus.CANCELLED;
    default:
      throw new Error(`platformAdminOrganizationEvents: trạng thái Sự kiện không có trong danh sách: ${status}`);
  }
}

/**
 * `GET /v1/admin/organizations/:orgId/events`: Sự kiện `published`/`hidden`/`cancelled` của BTC (kể cả đã quá giờ kết
 * thúc; không nháp; Quyết định 7: Sự kiện đã hủy, do ai hủy cũng vậy, vẫn có để mở lại trang có CSV hoàn tiền), mới tạo
 * trước, mỗi Sự kiện kèm khóa và số Vé `valid` (Sự kiện đã hủy có 0). BTC lạ hay id sai → `404 NOT_FOUND`. Ghi
 * `platform_admin.read`.
 */
export async function platformAdminOrganizationEvents(
  db: Database,
  ctx: PlatformAdminContext,
  organizationId: string,
): Promise<ModeratedOrganizationEventList> {
  return db.transaction(async (tx) => {
    const reader = await platformAdminScope(tx, ctx, { type: 'organization_events', id: organizationId });
    const organization = (await moderatedOrganizationsOf(reader, [organizationId])).get(organizationId.toLowerCase());
    if (!organization) throw organizationNotFound();
    const rows = await moderatedEventsOfOrganization(reader, organization.id);
    const counts = await validTicketCountsOfEvents(
      reader,
      { organizationId: organization.id },
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: organizationEventStatusOf(row.status),
      lock: lockStateOf(row.lock),
      validTickets: counts.get(row.id) ?? 0,
    }));
  });
}
