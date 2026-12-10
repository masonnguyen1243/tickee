import { AccountKind, ErrorCode } from '@tickee/contracts';
import { and, asc, eq, inArray, isNull, type SQL } from 'drizzle-orm';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { users } from './schema.js';

/*
 * Tài khoản Thành viên (Story 11.1, AD-13, AD-19, AD-30): dữ liệu của BTC dù nằm ở `users`. Mọi đọc và ghi chúng trong
 * request đi qua `memberAccountScope(ctx)`; lệnh ghi khóa dòng bằng `lockMemberAccount`. Tài khoản lạ, của BTC khác, của
 * `owner_account`/`buyer_record` hay đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`, một mã, một câu.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const memberAccountNotFound = () =>
  new AppError(ErrorCode.MEMBER_ACCOUNT_NOT_FOUND, 'Không tìm thấy tài khoản này trong BTC.');

/**
 * Điều kiện cách ly Tài khoản Thành viên (AD-13): `organization_id = ctx.organizationId AND kind = 'member_account'`.
 * Tài khoản đã xóa vẫn khớp (lịch sử, danh sách của Story 11.2 tự lọc `deleted_at`); `lockMemberAccount` loại chúng.
 */
export const memberAccountScope = (ctx: { organizationId: string }): SQL =>
  and(eq(users.organizationId, ctx.organizationId), eq(users.kind, AccountKind.MEMBER_ACCOUNT))!;

/** Một Tài khoản Thành viên vừa khóa dòng. */
export interface LockedMemberAccount {
  id: string;
  organizationId: string;
  username: string;
  displayName: string;
  disabled: boolean;
}

/**
 * Khóa dòng `users` của Tài khoản Thành viên `userId` thuộc BTC `organizationId` trong `tx` của bên gọi (AD-30): `share`
 * khi gán, khôi phục, sửa quyền, thu hồi; `update` khi khóa, xóa, đặt lại mật khẩu. Thứ tự khóa toàn cục: `organizations`
 * → `member_username_prefixes` → `users` → `events` → `event_members` (Story 11.3). Id sai dạng, lạ, của BTC khác, không phải `member_account` hay
 * đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`.
 */
export async function lockMemberAccount(
  tx: Tx,
  userId: string,
  organizationId: string,
  mode: 'share' | 'update',
): Promise<LockedMemberAccount> {
  if (!UUID.test(userId)) throw memberAccountNotFound();
  const [row] = await tx
    .select({
      id: users.id,
      organizationId: users.organizationId,
      username: users.username,
      displayName: users.displayName,
      disabledAt: users.disabledAt,
    })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), eq(users.id, userId.toLowerCase()), isNull(users.deletedAt)))
    .for(mode);
  if (!row || !row.organizationId) throw memberAccountNotFound();
  return {
    id: row.id,
    organizationId: row.organizationId,
    username: row.username ?? '',
    displayName: row.displayName ?? '',
    disabled: row.disabledAt !== null,
  };
}

/**
 * Như `lockMemberAccount` nhưng tra theo tên đăng nhập (đã chuẩn hóa: chữ thường, không khoảng trắng hai đầu) trong
 * `memberAccountScope` (Story 11.3: gán bằng tên đăng nhập). Tên lạ, của BTC khác, của `owner_account` hay đã xóa → `404
 * MEMBER_ACCOUNT_NOT_FOUND`, cùng một câu với tra theo id.
 */
export async function lockMemberAccountByUsername(
  tx: Tx,
  username: string,
  organizationId: string,
  mode: 'share' | 'update',
): Promise<LockedMemberAccount> {
  const [row] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), eq(users.username, username.trim().toLowerCase())));
  if (!row) throw memberAccountNotFound();
  // Khóa theo id: cùng luật (đã xóa → 404) và cùng một chỗ khóa với mọi lệnh khác.
  return lockMemberAccount(tx, row.id, organizationId, mode);
}

/** Một Tài khoản Thành viên chưa xóa của BTC cho ô chọn gán vào Sự kiện (Story 11.3). */
export interface AssignableMemberAccount {
  id: string;
  username: string;
  displayName: string;
  disabled: boolean;
}

/** Mọi Tài khoản Thành viên chưa xóa của BTC `organizationId`, tạo trước đứng trước (kể cả đang khóa). */
export async function memberAccountsForAssignment(
  db: DbExecutor,
  organizationId: string,
): Promise<AssignableMemberAccount[]> {
  const rows = await db
    .select({ id: users.id, username: users.username, displayName: users.displayName, disabledAt: users.disabledAt })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), isNull(users.deletedAt)))
    .orderBy(asc(users.createdAt), asc(users.id));
  return rows.map((row) => ({
    id: row.id,
    username: row.username ?? '',
    displayName: row.displayName ?? '',
    disabled: row.disabledAt !== null,
  }));
}

/** Tên đăng nhập, tên hiển thị và trạng thái của một Tài khoản Thành viên chủ dòng `event_members` (Story 11.3). */
export interface MemberAccountProfile {
  username: string;
  displayName: string;
  disabled: boolean;
  deleted: boolean;
}

/**
 * Hồ sơ của các Tài khoản Thành viên `userIds` thuộc BTC `organizationId` (kể cả đã khóa, đã xóa), cho danh sách thành
 * viên của tab Thành viên và tab Check-in. Id của Tài khoản Tickee, của BTC khác hay lạ không có trong kết quả. Rỗng → không
 * chạm DB.
 */
export async function memberAccountProfilesOf(
  db: DbExecutor,
  organizationId: string,
  userIds: readonly string[],
): Promise<Map<string, MemberAccountProfile>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      disabledAt: users.disabledAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), inArray(users.id, ids)));
  return new Map(
    rows.map((row) => [
      row.id,
      {
        username: row.username ?? '',
        displayName: row.displayName ?? '',
        disabled: row.disabledAt !== null,
        deleted: row.deletedAt !== null,
      },
    ]),
  );
}

/** Trạng thái tài khoản mà quyền ở Sự kiện phụ thuộc vào (read model cho `event-access.effectivePermissions`). */
export interface MemberAccountState {
  kind: AccountKind;
  /** BTC của Tài khoản Thành viên; `null` với loại khác. */
  organizationId: string | null;
  disabledAt: Date | null;
  deletedAt: Date | null;
}

/**
 * Read model của `identity` cho `event-access` (AD-30, AD-33): loại tài khoản và trạng thái khóa/xóa theo id. Id không
 * tồn tại không có trong kết quả (bên gọi coi như không có quyền). Danh sách rỗng → không chạm DB.
 */
export async function memberAccountStatesOf(
  db: DbExecutor,
  userIds: readonly string[],
): Promise<Map<string, MemberAccountState>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: users.id,
      kind: users.kind,
      organizationId: users.organizationId,
      disabledAt: users.disabledAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(inArray(users.id, ids));
  return new Map(
    rows.map((row) => [
      row.id,
      { kind: row.kind, organizationId: row.organizationId, disabledAt: row.disabledAt, deletedAt: row.deletedAt },
    ]),
  );
}

/** Loại tài khoản của `userId` (`null` khi không có). Cho `flows.acceptOwnershipTransfer` (từ chối `member_account`). */
export async function accountKindOf(db: DbExecutor, userId: string): Promise<AccountKind | null> {
  const [row] = await db.select({ kind: users.kind }).from(users).where(eq(users.id, userId));
  return row?.kind ?? null;
}
