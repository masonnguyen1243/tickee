import { RealtimeTopic, type LockStatus } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { appendModerationLog } from '../modules/admin/index.js';
import {
  clearEventLock,
  enqueuePublicPageRevalidation,
  saleEventsOfOrganization,
  setEventLock,
  type EventLock,
} from '../modules/event/index.js';
import { clearOrganizationLock, setOrganizationLock, type OrganizationLock } from '../modules/organizer/index.js';
import { everyEvent, type PlatformAdminContext } from '../platform/access/index.js';
import { audit } from '../platform/audit/index.js';
import type { Database, Tx } from '../platform/db/index.js';
import { realtime } from '../platform/realtime/index.js';

/*
 * Khóa và mở khóa Sự kiện hoặc BTC của Quản trị Tingee (Story 7.4, FR-35, AD-25, AD-27): một lệnh ghi cột khóa
 * (`event` hoặc `organizer`), nhật ký khóa (`admin.appendModerationLog`), audit, tín hiệu `org_status_changed` và job revalidate
 * trang công khai trong cùng một transaction, nên đặt ở flows. Khóa không bao giờ đổi `status`; mở khóa chỉ đặt ba cột
 * khóa về `NULL`. Khóa BTC và khóa Sự kiện độc lập. Gửi lại đúng thao tác khi đối tượng đã ở kết quả đó → trả trạng thái
 * hiện tại, không ghi nhật ký, audit, tín hiệu hay job (khóa lặp giữ lý do cũ). Rollback (lỗi DB, lỗi enqueue…) thì
 * không còn gì: cột khóa, nhật ký, audit, tín hiệu, job. Người gọi đã kiểm `Idempotency-Key`, body (`LockRequest`) và đã
 * `PublicPageQueues.ready()` trước transaction. Không email hay thông báo cho BTC/Người mua (PRD Câu hỏi mở #7).
 */

/** Ba cột khóa mà audit ghi tên (AD-18: chỉ tên trường, lý do ở nhật ký). */
const LOCK_COLUMNS = ['locked_at', 'locked_by', 'lock_reason'] as const;

const lockStateOf = (lock: EventLock | OrganizationLock | null): LockStatus['lock'] =>
  lock ? { lockedAt: lock.lockedAt.toISOString(), reason: lock.reason } : null;

type Direction = 'locked' | 'unlocked';

/**
 * Khóa (`lock`) hoặc mở khóa Sự kiện không còn nháp (nháp hay id sai → `404 EVENT_NOT_FOUND`; `cancelled` và đã kết thúc
 * vẫn được): `event.setEventLock`/`clearEventLock` (khóa dòng Sự kiện `FOR UPDATE`, cùng khóa với mọi lệnh ghi của BTC
 * lên Sự kiện), rồi khi có đổi: nhật ký, audit `event.locked`/`event.unlocked`, `org_status_changed` của BTC (notices có
 * `EVENT_LOCKED`), revalidate `/e/{slug}`.
 */
async function moderateEvent(
  db: Database,
  boss: PgBoss,
  ctx: PlatformAdminContext,
  eventId: string,
  reason: string,
  direction: Direction,
): Promise<LockStatus> {
  return db.transaction(async (tx) => {
    const { changed, event } =
      direction === 'locked'
        ? await setEventLock(tx, { eventId, actorUserId: ctx.userId, reason })
        : await clearEventLock(tx, eventId);
    if (changed) {
      await appendModerationLog(tx, {
        organizationId: event.organizationId,
        eventId: event.id,
        target: 'event',
        action: direction,
        reason,
        actorUserId: ctx.userId,
      });
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: event.organizationId,
        action: direction === 'locked' ? 'event.locked' : 'event.unlocked',
        target: { type: 'event', id: event.id },
        changedFields: LOCK_COLUMNS,
      });
      await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, event.organizationId);
      await enqueuePublicPageRevalidation(boss, tx, event.slug);
    }
    return { target: 'event', id: event.id, lock: lockStateOf(event.lock) };
  });
}

/**
 * Khóa hoặc mở khóa BTC (id lạ hay sai dạng → `404 NOT_FOUND`): `organizer.setOrganizationLock`/`clearOrganizationLock`
 * (khóa dòng BTC `FOR UPDATE`), rồi khi có đổi: nhật ký, audit `organization.locked`/`organization.unlocked`,
 * `org_status_changed` (notices có `ORGANIZATION_LOCKED`), revalidate trang công khai của mọi Sự kiện không còn nháp của
 * BTC. Mở khóa BTC không xóa khóa Sự kiện nào.
 */
async function moderateOrganization(
  db: Database,
  boss: PgBoss,
  ctx: PlatformAdminContext,
  organizationId: string,
  reason: string,
  direction: Direction,
): Promise<LockStatus> {
  return db.transaction(async (tx: Tx) => {
    const { changed, lock, id } = await changeOrganizationLock(tx, ctx, organizationId, reason, direction);
    if (changed) {
      await appendModerationLog(tx, {
        organizationId: id,
        eventId: null,
        target: 'organization',
        action: direction,
        reason,
        actorUserId: ctx.userId,
      });
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: id,
        action: direction === 'locked' ? 'organization.locked' : 'organization.unlocked',
        target: { type: 'organization', id },
        changedFields: LOCK_COLUMNS,
      });
      await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, id);
      for (const event of await saleEventsOfOrganization(tx, { organizationId: id }, everyEvent)) {
        await enqueuePublicPageRevalidation(boss, tx, event.slug);
      }
    }
    return { target: 'organization', id, lock: lockStateOf(lock) };
  });
}

/** Đặt/xóa khóa BTC; trả id chữ thường (như DB) để mọi bước sau dùng cùng một giá trị. */
async function changeOrganizationLock(
  tx: Tx,
  ctx: PlatformAdminContext,
  organizationId: string,
  reason: string,
  direction: Direction,
): Promise<{ changed: boolean; lock: OrganizationLock | null; id: string }> {
  const result =
    direction === 'locked'
      ? await setOrganizationLock(tx, { organizationId, actorUserId: ctx.userId, reason })
      : await clearOrganizationLock(tx, organizationId);
  return { ...result, id: organizationId.toLowerCase() };
}

/** `POST /v1/admin/events/:eventId/lock`. */
export const lockEvent = (db: Database, boss: PgBoss, ctx: PlatformAdminContext, eventId: string, reason: string) =>
  moderateEvent(db, boss, ctx, eventId, reason, 'locked');

/** `POST /v1/admin/events/:eventId/unlock`. Sự kiện bán lại nếu `sellability` cho phép; `status` như trước khi khóa. */
export const unlockEvent = (db: Database, boss: PgBoss, ctx: PlatformAdminContext, eventId: string, reason: string) =>
  moderateEvent(db, boss, ctx, eventId, reason, 'unlocked');

/** `POST /v1/admin/organizations/:orgId/lock`. */
export const lockOrganization = (
  db: Database,
  boss: PgBoss,
  ctx: PlatformAdminContext,
  organizationId: string,
  reason: string,
) => moderateOrganization(db, boss, ctx, organizationId, reason, 'locked');

/** `POST /v1/admin/organizations/:orgId/unlock`. Không xóa khóa của Sự kiện nào. */
export const unlockOrganization = (
  db: Database,
  boss: PgBoss,
  ctx: PlatformAdminContext,
  organizationId: string,
  reason: string,
) => moderateOrganization(db, boss, ctx, organizationId, reason, 'unlocked');
