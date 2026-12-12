import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { orgScope, type AccessContext, type PlatformAdminReader } from '../../platform/access/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { notFound, UUID } from './event.service.js';
import { events } from './schema.js';

/*
 * Khóa Sự kiện (Story 7.4, FR-35, AD-27): `event` sở hữu `events.locked_at`, `locked_by`, `lock_reason` (trục riêng, không
 * đổi `status`). Quản trị Tingee đặt/xóa qua `flows.lockEvent`/`unlockEvent` (cùng transaction với nhật ký, audit, tín
 * hiệu và revalidate); `admin` đọc theo lô cho mục Báo cáo; `reporting.notices` đọc Sự kiện đang bị khóa của một BTC.
 * Chỉ Sự kiện không còn nháp khóa được (nháp chưa bán gì, và trang công khai không có nên không ai báo cáo được);
 * `cancelled` và đã kết thúc vẫn khóa được.
 */

type EventRow = typeof events.$inferSelect;

/** Khóa đang có của một Sự kiện. */
export interface EventLock {
  lockedAt: Date;
  /** Quản trị Tingee khóa. */
  lockedBy: string;
  reason: string;
}

/** Sự kiện ở mục Báo cáo và ở lệnh khóa: id, BTC, tên, slug, trạng thái, khóa. */
export interface ModeratedEventRow {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  status: EventRow['status'];
  lock: EventLock | null;
}

const moderatedColumns = {
  id: events.id,
  organizationId: events.organizationId,
  name: events.name,
  slug: events.slug,
  status: events.status,
  lockedAt: events.lockedAt,
  lockedBy: events.lockedBy,
  lockReason: events.lockReason,
};

type ModeratedColumns = Pick<
  EventRow,
  'id' | 'organizationId' | 'name' | 'slug' | 'status' | 'lockedAt' | 'lockedBy' | 'lockReason'
>;

/** Ba cột khóa → khóa (CHECK `events_lock_check` bảo đảm ba cột cùng có hoặc cùng `NULL`). */
function lockOf(row: Pick<EventRow, 'lockedAt' | 'lockedBy' | 'lockReason'>): EventLock | null {
  if (row.lockedAt === null || row.lockedBy === null || row.lockReason === null) return null;
  return { lockedAt: row.lockedAt, lockedBy: row.lockedBy, reason: row.lockReason };
}

const moderatedOf = ({ lockedAt, lockedBy, lockReason, ...row }: ModeratedColumns): ModeratedEventRow => ({
  ...row,
  lock: lockOf({ lockedAt, lockedBy, lockReason }),
});

/**
 * Bản theo lô cho mục Báo cáo (Story 7.4): Sự kiện không còn nháp trong `ids`. Đọc chéo BTC nên chỉ nhận `tx` đã qua
 * `platformAdminScope`. Id sai dạng, trùng, không có hay còn nháp thì không có trong kết quả; danh sách rỗng → không
 * chạm DB.
 */
export async function moderatedEventsOf(
  reader: PlatformAdminReader,
  ids: readonly string[],
): Promise<Map<string, ModeratedEventRow>> {
  const wanted = [...new Set(ids.filter((id) => UUID.test(id)).map((id) => id.toLowerCase()))];
  if (wanted.length === 0) return new Map();
  const rows = await reader
    .select(moderatedColumns)
    .from(events)
    .where(and(inArray(events.id, wanted), ne(events.status, 'draft')));
  return new Map(rows.map((row) => [row.id, moderatedOf(row)]));
}

/**
 * Sự kiện còn bán, ẩn hoặc đã hủy (`published`/`hidden`/`cancelled`, kể cả đã quá `effective_end_at`; không nháp) của BTC
 * `organizationId`, mới tạo trước (Story 7.5, Quyết định 7): bảng ở thẻ BTC bị khóa trên `/admin`. Sự kiện còn bán hoặc ẩn
 * hủy được từng cái; Sự kiện đã hủy (do ai hủy cũng vậy) vẫn có để Quản trị Tingee mở lại trang có CSV hoàn tiền. Đọc
 * chéo BTC nên chỉ nhận `tx` đã qua `platformAdminScope`. Id sai dạng → `[]`, không chạm DB.
 */
export async function moderatedEventsOfOrganization(
  reader: PlatformAdminReader,
  organizationId: string,
): Promise<ModeratedEventRow[]> {
  if (!UUID.test(organizationId)) return [];
  const rows = await reader
    .select(moderatedColumns)
    .from(events)
    .where(
      and(
        eq(events.organizationId, organizationId.toLowerCase()),
        inArray(events.status, ['published', 'hidden', 'cancelled']),
      ),
    )
    .orderBy(desc(events.createdAt), desc(events.id));
  return rows.map(moderatedOf);
}

/** Một Sự kiện đang bị khóa của BTC (thông báo `EVENT_LOCKED`). */
export interface LockedEventOfOrganization {
  id: string;
  name: string;
  lock: EventLock;
}

/**
 * Sự kiện bị khóa còn bán được nếu mở khóa của BTC trong `scope` (`reporting.notices`, Story 7.4 Quyết định 7): không
 * nháp, chưa `cancelled`, `effective_end_at` sau `now()` của DB; khóa trước đứng trước. Sự kiện đã hủy hay đã kết thúc vẫn
 * giữ khóa và vẫn bị đóng băng, chỉ không có thông báo. Một truy vấn, qua `orgScope`.
 */
export async function lockedEventsOfOrganization(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<LockedEventOfOrganization[]> {
  const rows = await db
    .select(moderatedColumns)
    .from(events)
    .where(
      and(
        orgScope(scope)(events),
        notInArray(events.status, ['draft', 'cancelled']),
        isNotNull(events.lockedAt),
        gt(events.effectiveEndAt, sql`now()`),
      ),
    )
    .orderBy(asc(events.lockedAt), asc(events.id));
  return rows.flatMap((row) => {
    const lock = lockOf(row);
    return lock ? [{ id: row.id, name: row.name, lock }] : [];
  });
}

/** Kết quả đặt/xóa khóa: `changed` khi lệnh này đổi cột khóa; `event` là Sự kiện sau lệnh. */
export interface EventLockChange {
  changed: boolean;
  event: ModeratedEventRow;
}

/**
 * Khóa dòng Sự kiện không còn nháp `FOR UPDATE` (Quản trị Tingee, không qua `orgScope`). Id lạ, sai dạng hoặc Sự kiện
 * nháp → `404 EVENT_NOT_FOUND`. Cùng khóa dòng với mọi lệnh ghi của BTC lên Sự kiện, nên khóa và lệnh ghi chạy tuần tự.
 */
async function lockRow(tx: Tx, eventId: string): Promise<ModeratedColumns> {
  if (!UUID.test(eventId)) throw notFound();
  const [row] = await tx
    .select(moderatedColumns)
    .from(events)
    .where(and(eq(events.id, eventId.toLowerCase()), ne(events.status, 'draft')))
    .for('update');
  if (!row) throw notFound();
  return row;
}

/**
 * Khóa Sự kiện trong `tx` của `flows.lockEvent`: khóa dòng, đã khóa → `changed: false` (giữ lý do cũ), không thì
 * compare-and-set `locked_at IS NULL` → `locked_at = now()`, `locked_by`, `lock_reason`. `status` giữ nguyên.
 */
export async function setEventLock(
  tx: Tx,
  input: { eventId: string; actorUserId: string; reason: string },
): Promise<EventLockChange> {
  const current = await lockRow(tx, input.eventId);
  if (lockOf(current)) return { changed: false, event: moderatedOf(current) };
  const [updated] = await tx
    .update(events)
    .set({ lockedAt: sql`now()`, lockedBy: input.actorUserId, lockReason: input.reason })
    .where(and(eq(events.id, current.id), isNull(events.lockedAt)))
    .returning(moderatedColumns);
  // Dòng đã khóa nên CAS không thể thua; 0 dòng là lỗi lập trình → ném, cả `tx` rollback.
  if (!updated) throw new Error('setEventLock: CAS thua dù đã khóa dòng Sự kiện');
  return { changed: true, event: moderatedOf(updated) };
}

/**
 * Mở khóa Sự kiện trong `tx` của `flows.unlockEvent`: khóa dòng, chưa khóa → `changed: false`; không thì compare-and-set
 * ba cột khóa về `NULL`. `status` giữ nguyên: Sự kiện bán lại nếu `sellability` cho phép.
 */
export async function clearEventLock(tx: Tx, eventId: string): Promise<EventLockChange> {
  const current = await lockRow(tx, eventId);
  if (!lockOf(current)) return { changed: false, event: moderatedOf(current) };
  const [updated] = await tx
    .update(events)
    .set({ lockedAt: null, lockedBy: null, lockReason: null })
    .where(and(eq(events.id, current.id), isNotNull(events.lockedAt)))
    .returning(moderatedColumns);
  if (!updated) throw new Error('clearEventLock: CAS thua dù đã khóa dòng Sự kiện');
  return { changed: true, event: moderatedOf(updated) };
}
