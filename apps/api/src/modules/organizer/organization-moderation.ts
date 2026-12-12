import { ErrorCode } from '@tickee/contracts';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { orgScope, type AccessContext, type PlatformAdminReader } from '../../platform/access/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { organizations } from './schema.js';

/*
 * Khóa BTC (Story 7.4, FR-35, AD-27): `organizer` sở hữu `organizations.locked_at`, `locked_by`, `lock_reason` (trục riêng,
 * không đổi trạng thái nào khác). Quản trị Tingee đặt/xóa qua `flows.lockOrganization`/`unlockOrganization` (cùng
 * transaction với nhật ký, audit, tín hiệu và revalidate); `event.organizationLocked` và `reporting.notices` đọc qua
 * `organizationLockOf`. Tên hàm khác `lockOrganization` của `organization-lock.ts` (chỉ khóa dòng `FOR UPDATE`).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** BTC lạ hoặc id sai dạng ở các route `/v1/admin/organizations/:orgId/*` → `404 NOT_FOUND`. */
export const organizationNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy BTC.');

/** Khóa đang có của một BTC. */
export interface OrganizationLock {
  lockedAt: Date;
  /** Quản trị Tingee khóa. */
  lockedBy: string;
  reason: string;
}

type LockColumns = { lockedAt: Date | null; lockedBy: string | null; lockReason: string | null };

const lockColumns = {
  lockedAt: organizations.lockedAt,
  lockedBy: organizations.lockedBy,
  lockReason: organizations.lockReason,
};

/** Ba cột khóa → khóa (CHECK `organizations_lock_check` bảo đảm ba cột cùng có hoặc cùng `NULL`). */
function lockOf(row: LockColumns): OrganizationLock | null {
  if (row.lockedAt === null || row.lockedBy === null || row.lockReason === null) return null;
  return { lockedAt: row.lockedAt, lockedBy: row.lockedBy, reason: row.lockReason };
}

/** Read model cho mô-đun khác (`event`, `reporting`): khóa của BTC trong `scope`; `null` khi không bị khóa hay BTC không còn. */
export async function organizationLockOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<OrganizationLock | null> {
  const [row] = await db
    .select(lockColumns)
    .from(organizations)
    .where(orgScope(scope)({ organizationId: organizations.id }));
  return row ? lockOf(row) : null;
}

/** Một BTC ở mục Báo cáo của Quản trị Tingee: id, tên, khóa. */
export interface ModeratedOrganizationRow {
  id: string;
  name: string;
  lock: OrganizationLock | null;
}

/**
 * Bản theo lô cho mục Báo cáo (Story 7.4): tên và khóa của các BTC trong `ids`. Đọc chéo BTC nên chỉ nhận `tx` đã qua
 * `platformAdminScope`. Id sai dạng, trùng hay không có thì không có trong kết quả; danh sách rỗng → không chạm DB.
 */
export async function moderatedOrganizationsOf(
  reader: PlatformAdminReader,
  ids: readonly string[],
): Promise<Map<string, ModeratedOrganizationRow>> {
  const wanted = [...new Set(ids.filter((id) => UUID.test(id)).map((id) => id.toLowerCase()))];
  if (wanted.length === 0) return new Map();
  const rows = await reader
    .select({ id: organizations.id, name: organizations.name, ...lockColumns })
    .from(organizations)
    .where(inArray(organizations.id, wanted));
  return new Map(rows.map((row) => [row.id, { id: row.id, name: row.name, lock: lockOf(row) }]));
}

/** Kết quả đặt/xóa khóa: `changed` khi lệnh này đổi cột khóa; `lock` là khóa hiện tại sau lệnh. */
export interface OrganizationLockChange {
  changed: boolean;
  lock: OrganizationLock | null;
}

/** Khóa dòng BTC `FOR UPDATE` (Quản trị Tingee, không qua `orgScope`); id lạ hoặc sai dạng → `404 NOT_FOUND`. */
async function lockRow(tx: Tx, organizationId: string): Promise<{ id: string } & LockColumns> {
  if (!UUID.test(organizationId)) throw organizationNotFound();
  const [row] = await tx
    .select({ id: organizations.id, ...lockColumns })
    .from(organizations)
    .where(eq(organizations.id, organizationId.toLowerCase()))
    .for('update');
  if (!row) throw organizationNotFound();
  return row;
}

/**
 * Khóa BTC trong `tx` của `flows.lockOrganization`: khóa dòng `FOR UPDATE`, đã khóa → `changed: false` (giữ lý do cũ),
 * không thì compare-and-set `locked_at IS NULL` → `locked_at = now()`, `locked_by`, `lock_reason`. Hai Quản trị Tingee
 * khóa cùng lúc: bên sau chờ khóa dòng rồi thấy đã khóa. Id lạ hoặc sai dạng → `404 NOT_FOUND`.
 */
export async function setOrganizationLock(
  tx: Tx,
  input: { organizationId: string; actorUserId: string; reason: string },
): Promise<OrganizationLockChange> {
  const current = await lockRow(tx, input.organizationId);
  const existing = lockOf(current);
  if (existing) return { changed: false, lock: existing };
  const [updated] = await tx
    .update(organizations)
    .set({ lockedAt: sql`now()`, lockedBy: input.actorUserId, lockReason: input.reason })
    .where(and(eq(organizations.id, current.id), isNull(organizations.lockedAt)))
    .returning(lockColumns);
  // Dòng đã khóa nên CAS không thể thua; 0 dòng là lỗi lập trình → ném, cả `tx` rollback.
  if (!updated) throw new Error('setOrganizationLock: CAS thua dù đã khóa dòng BTC');
  return { changed: true, lock: lockOf(updated) };
}

/**
 * Mở khóa BTC trong `tx` của `flows.unlockOrganization`: khóa dòng `FOR UPDATE`, chưa khóa → `changed: false`; không thì
 * compare-and-set ba cột khóa về `NULL`. Không chạm khóa của Sự kiện nào. Id lạ hoặc sai dạng → `404 NOT_FOUND`.
 */
export async function clearOrganizationLock(tx: Tx, organizationId: string): Promise<OrganizationLockChange> {
  const current = await lockRow(tx, organizationId);
  if (!lockOf(current)) return { changed: false, lock: null };
  const [updated] = await tx
    .update(organizations)
    .set({ lockedAt: null, lockedBy: null, lockReason: null })
    .where(and(eq(organizations.id, current.id), isNotNull(organizations.lockedAt)))
    .returning({ id: organizations.id });
  if (!updated) throw new Error('clearOrganizationLock: CAS thua dù đã khóa dòng BTC');
  return { changed: true, lock: null };
}
