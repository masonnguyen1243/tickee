import {
  CheckerAction,
  ErrorCode,
  EVENT_PERMISSION_PRESETS,
  normalizeEventPermissions,
  type EventPermission,
} from '@tickee/contracts';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { orgScope, type AccessContext, type EventMemberStatus } from '../../platform/access/index.js';
import { audit, type AuditAction } from '../../platform/audit/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { realtime } from '../../platform/realtime/index.js';
import { eventCancelled, lockEventForCheckerInvite, type LockedCheckinEventRef } from '../event/index.js';
import { memberAccountStatesOf, userContacts } from '../identity/index.js';
import { effectivePermissions } from './effective-permissions.js';
import { inviteActiveSql, type InviteEventState } from './invite-rule.js';
import { hashCheckerInviteToken } from './invite-token.js';
import { checkerInvites, eventMembers } from './schema.js';

/*
 * Thành viên Sự kiện (Story 10.1, AD-26, AD-30): bảng `event_members` là nguồn duy nhất về quyền của người không phải
 * Owner. File này giữ phần đọc và ghi mà cổng quyền (`EventAccessResolver`), luồng nhận link soát vé
 * (`flows.acceptCheckerInvite`, `flows.previewCheckerInvite`, Story 5.2), danh sách người Soát vé và "Thu hồi"/"Khôi phục"
 * ở tab Check-in (Story 5.6), `GET /v1/me/memberships`, `integration` (người cấp Google Sheets) và tab Thành viên của
 * Owner (Story 10.2: nhận lời mời email, danh sách, sửa quyền, thu hồi, khôi phục; Story 11.3: gán Tài khoản Thành viên;
 * `flows/event-members.flow.ts`, `flows/checkers.flow.ts`) cần. Token chỉ vào đây
 * và chỉ được băm: không trả ra, không log. Đọc theo BTC qua `orgScope`, trừ hai ngoại lệ có chủ ý: `checkerInviteByToken`
 * tìm link theo hash token trên mọi BTC (người mở link chưa thuộc BTC nào; token 128 bit là khóa tra), và
 * `activeMembershipsOfUser` đọc mọi Sự kiện của chính người gọi.
 */

const ci = checkerInvites;
const em = eventMembers;

type Scope = Pick<AccessContext, 'organizationId'>;

/** Bộ quyền Soát vé mà link chung cấp, và là giới hạn của "Thu hồi"/"Khôi phục" ở tab Check-in. */
const SCANNER_PERMISSIONS: readonly EventPermission[] = EVENT_PERMISSION_PRESETS.scanner;

/** `permissions <@ scanner`: tập quyền của dòng nằm trong bộ Soát vé (người có `checkers.manage` chỉ thấy các dòng này). */
const withinScanner = sql`${em.permissions} <@ ${sql.raw(
  `ARRAY[${SCANNER_PERMISSIONS.map((permission) => `'${permission}'`).join(', ')}]::text[]`,
)}`;

/** Cột `permissions` (text[]) đọc ra là quyền cấp Sự kiện: CHECK của bảng bảo đảm giá trị. */
const permissionsOf = (row: { permissions: string[] }): EventPermission[] => row.permissions as EventPermission[];

/** Link soát vé tìm theo token: BTC và Sự kiện của link (không token, không hash). */
export interface CheckerInviteRef {
  id: string;
  organizationId: string;
  eventId: string;
}

/** Mọi lỗi về link (sai, sai dạng, hết hạn, bị thu hồi, Sự kiện đã hủy hay đã kết thúc): một mã, một câu, không dữ liệu. */
export const checkerInviteInvalid = () =>
  new AppError(ErrorCode.CHECKER_INVITE_INVALID, 'Link mời đã hết hạn. Liên hệ BTC để nhận link mới.');

/** Người đã bị thu hồi ở Sự kiện này nhận lại link: không tự kích hoạt lại. Cùng mã, cùng câu với guard (AD-26). */
export const eventAccessRevoked = () =>
  new AppError(ErrorCode.EVENT_ACCESS_REVOKED, 'Bạn không còn quyền ở Sự kiện này.');

/**
 * Link khớp hash của `token`, kể cả link đã hết hạn hay bị thu hồi (bên gọi áp luật hiệu lực sau); không có → `null`.
 * Token sai dạng chỉ là một token không khớp link nào.
 */
export async function checkerInviteByToken(db: DbExecutor, token: string): Promise<CheckerInviteRef | null> {
  const [row] = await db
    .select({ id: ci.id, organizationId: ci.organizationId, eventId: ci.eventId })
    .from(ci)
    .where(eq(ci.tokenHash, hashCheckerInviteToken(token)));
  return row ?? null;
}

/** Link `invite` còn hiệu lực với Sự kiện `event` của nó (luật chung `inviteActiveSql`, so bằng `now()` của DB). */
export async function checkerInviteActive(
  db: DbExecutor,
  invite: CheckerInviteRef,
  event: InviteEventState,
): Promise<boolean> {
  const [row] = await db
    .select({ active: inviteActiveSql(event) })
    .from(ci)
    .where(and(orgScope(invite)(ci), eq(ci.id, invite.id)));
  return row?.active === true;
}

/** Trạng thái và tập quyền của một người ở một Sự kiện. */
export interface EventMemberState {
  status: EventMemberStatus;
  permissions: EventPermission[];
}

/**
 * Dòng thành viên THÔ của `userId` ở Sự kiện `eventId` của BTC `scope` (mọi loại tài khoản); chưa từng vào → `null`.
 * Chỉ cho đường ghi cần trạng thái dòng (lời mời, link soát vé, "Rời Sự kiện"); đọc quyền dùng `memberStatusOf`. `lock:
 * 'share'` khóa dòng `FOR SHARE` trong `tx` của bên gọi.
 */
export async function memberRowOf(
  db: DbExecutor,
  scope: Scope,
  eventId: string,
  userId: string,
  options: { lock?: 'share' } = {},
): Promise<EventMemberState | null> {
  const query = db
    .select({ status: em.status, permissions: em.permissions })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId), eq(em.userId, userId)));
  const [row] = await (options.lock ? query.for(options.lock) : query);
  return row ? { status: row.status, permissions: permissionsOf(row) } : null;
}

/**
 * Quyền còn hiệu lực (`effectivePermissions`, Story 11.1) của `userId` ở Sự kiện `eventId` của BTC `scope`: `null` khi như
 * không có dòng (không có, dòng của Tài khoản Tickee, tài khoản khóa hay xóa); `revoked` khi dòng của Tài khoản Thành viên
 * đã bị thu hồi. `lock: 'share'` khóa dòng `FOR SHARE` trong `tx` của bên gọi (người cấp Google Sheets, `integration`):
 * lệnh thu hồi đang chạy thì chờ nó commit rồi thấy dòng đã `revoked`; khóa được trước thì lệnh thu hồi chờ `tx` này.
 */
export async function memberStatusOf(
  db: DbExecutor,
  scope: Scope,
  eventId: string,
  userId: string,
  options: { lock?: 'share' } = {},
): Promise<EventMemberState | null> {
  const row = await memberRowOf(db, scope, eventId, userId, options);
  if (!row) return null;
  const accounts = await memberAccountStatesOf(db, [userId]);
  const access = effectivePermissions(
    { organizationId: scope.organizationId, ...row },
    null,
    accounts.get(userId),
    new Date(),
  );
  return access.status ? { status: access.status, permissions: [...access.permissions] } : null;
}

/**
 * Tập quyền còn hiệu lực (`effectivePermissions`) của `userId` ở từng Sự kiện của BTC `scope` (cổng quyền, nhánh chỉ có
 * `:orgId`): Sự kiện không còn quyền nào không có trong map.
 */
export async function activePermissionsInOrganization(
  db: DbExecutor,
  scope: Scope,
  userId: string,
): Promise<Map<string, EventPermission[]>> {
  const rows = await db
    .select({ eventId: em.eventId, organizationId: em.organizationId, status: em.status, permissions: em.permissions })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.userId, userId)));
  if (rows.length === 0) return new Map();
  const account = (await memberAccountStatesOf(db, [userId])).get(userId);
  const now = new Date();
  const result = new Map<string, EventPermission[]>();
  for (const row of rows) {
    const { permissions } = effectivePermissions({ ...row, permissions: permissionsOf(row) }, null, account, now);
    if (permissions.length > 0) result.set(row.eventId, [...permissions]);
  }
  return result;
}

/**
 * Lọc các dòng thô `rows` theo `effectivePermissions`: giữ dòng còn ít nhất một quyền (và có `permission` khi truyền), kèm
 * tập quyền còn hiệu lực. Một lần đọc trạng thái tài khoản cho cả danh sách.
 */
async function withEffectivePermissions<
  T extends { userId: string; organizationId: string; status: EventMemberStatus; permissions: string[] },
>(db: DbExecutor, rows: readonly T[], permission?: EventPermission): Promise<(T & { effective: EventPermission[] })[]> {
  if (rows.length === 0) return [];
  const accounts = await memberAccountStatesOf(
    db,
    rows.map((row) => row.userId),
  );
  const now = new Date();
  return rows.flatMap((row) => {
    const { permissions } = effectivePermissions(
      { organizationId: row.organizationId, status: row.status, permissions: permissionsOf(row) },
      null,
      accounts.get(row.userId),
      now,
    );
    if (permissions.length === 0 || (permission && !permissions.includes(permission))) return [];
    return [{ ...row, effective: [...permissions] }];
  });
}

/**
 * Read model tên hiển thị (nhật ký thao tác của `reporting`, người cấp Google Sheets của `integration`): tên của các tài
 * khoản trong `userIds` còn quyền (`effectivePermissions`) ở ít nhất một Sự kiện của BTC `scope`, chỉ tên (không email).
 * Tài khoản không có tên → chuỗi rỗng; id không còn quyền ở đâu (kể cả đã bị thu hồi) không có trong kết quả — bên gọi
 * hiện tên chung. Bổ sung cho `organizer.memberNamesOf` (chỉ Owner). Danh sách rỗng → không chạm DB.
 */
export async function eventMemberNamesOf(
  db: DbExecutor,
  scope: Scope,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ userId: em.userId, organizationId: em.organizationId, status: em.status, permissions: em.permissions })
    .from(em)
    .where(and(orgScope(scope)(em), inArray(em.userId, ids)));
  const holders = [...new Set((await withEffectivePermissions(db, rows)).map((row) => row.userId))];
  const contacts = await userContacts(db, holders);
  return new Map(holders.map((userId) => [userId, contacts.get(userId)?.name ?? '']));
}

/**
 * Read model người nhận thông báo của một Sự kiện (Story 10.5, AD-26): `userId` của mọi Thành viên Sự kiện còn quyền
 * `permission` (`effectivePermissions`) ở đúng Sự kiện `eventId` (BTC `scope`), theo lúc vào tăng dần (rồi id). Đọc lúc
 * gọi: người vừa bị thu hồi, vừa rời, vừa mất quyền đó, bị khóa hay không phải Tài khoản Thành viên không có trong kết
 * quả. Owner không có dòng ở đây; bên gọi tự thêm Owner (`organizer.ownerUserIdsOf`).
 */
export async function activeMemberUserIdsWithPermission(
  db: DbExecutor,
  scope: Scope,
  eventId: string,
  permission: EventPermission,
): Promise<string[]> {
  const rows = await db
    .select({ userId: em.userId, organizationId: em.organizationId, status: em.status, permissions: em.permissions })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId)))
    .orderBy(asc(em.createdAt), asc(em.id));
  return (await withEffectivePermissions(db, rows, permission)).map((row) => row.userId);
}

/** Một Sự kiện mà một người còn quyền (cho `GET /v1/me/memberships`; tên đọc ở `flows`). */
export interface ActiveMembershipRow {
  eventId: string;
  organizationId: string;
  permissions: EventPermission[];
}

/**
 * Mọi Sự kiện trên mọi BTC mà `userId` còn quyền (`effectivePermissions`), theo lúc vào tăng dần (rồi id). Dòng `revoked`
 * và dòng của người không phải Tài khoản Thành viên không có.
 */
export async function activeMembershipsOfUser(db: DbExecutor, userId: string): Promise<ActiveMembershipRow[]> {
  const rows = await db
    .select({
      eventId: em.eventId,
      organizationId: em.organizationId,
      userId: em.userId,
      status: em.status,
      permissions: em.permissions,
    })
    .from(em)
    .where(eq(em.userId, userId))
    .orderBy(asc(em.createdAt), asc(em.id));
  return (await withEffectivePermissions(db, rows)).map((row) => ({
    eventId: row.eventId,
    organizationId: row.organizationId,
    permissions: row.effective,
  }));
}

/**
 * Ghi `userId` làm thành viên `active` bộ Soát vé của Sự kiện `eventId` (BTC `scope`), `invited_via = 'link'`, trong
 * `tx` của bên gọi: `INSERT … ON CONFLICT DO NOTHING` trên unique `(event_id, user_id)`, rồi đọc lại khi trùng. Hai lần
 * nhận song song của cùng người: lần sau chờ lần đầu commit rồi không chèn gì, nên chỉ có một dòng. `joined`: dòng vừa
 * được chèn (bên gọi ghi audit); `false` thì `status` và `permissions` là của dòng đã có (có thể đã bị thu hồi xen giữa,
 * hoặc vừa vào bằng lời mời email với tập quyền khác): dòng đã có không bao giờ bị đổi.
 */
export async function joinAsScanner(
  tx: Tx,
  scope: Scope,
  eventId: string,
  userId: string,
): Promise<{ id: string; joined: boolean; status: EventMemberStatus; permissions: EventPermission[] }> {
  const [inserted] = await tx
    .insert(em)
    .values({
      organizationId: scope.organizationId,
      eventId,
      userId,
      permissions: [...SCANNER_PERMISSIONS],
      status: 'active',
      invitedVia: 'link',
    })
    .onConflictDoNothing({ target: [em.eventId, em.userId] })
    .returning({ id: em.id });
  if (inserted) return { id: inserted.id, joined: true, status: 'active', permissions: [...SCANNER_PERMISSIONS] };

  const [existing] = await tx
    .select({ id: em.id, status: em.status, permissions: em.permissions })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId), eq(em.userId, userId)));
  if (!existing) throw new Error('INSERT event_members trùng khóa nhưng không đọc lại được dòng');
  return { id: existing.id, joined: false, status: existing.status, permissions: permissionsOf(existing) };
}

// ---------------------------------------------------------------------------------------------------------------
// Danh sách, thu hồi, khôi phục người Soát vé ở tab Check-in (Story 5.6, FR-26, AD-30)
// ---------------------------------------------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `checkerId` sai dạng, lạ, của Sự kiện khác, hoặc của người có quyền ngoài Soát vé: một mã, một câu. */
export const checkerNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'CTV này không còn trong Sự kiện.');

/** Một người Soát vé cho danh sách CTV của tab Check-in (tên, email đọc ở `flows` qua `identity`). */
export interface ScannerRow {
  id: string;
  userId: string;
  status: EventMemberStatus;
  /** Lúc nhận lời mời lần đầu (`created_at`). */
  acceptedAt: Date;
  revokedAt: Date | null;
  /** Người thu hồi; bằng `userId` khi chính người đó tự "Rời Sự kiện" (Story 10.5-b). `null` khi `active`. */
  revokedBy: string | null;
}

/**
 * Mọi thành viên của Sự kiện `eventId` (BTC `scope`) có tập quyền nằm trong bộ Soát vé, kể cả đã bị thu hồi, theo lúc
 * nhận lời mời tăng dần (rồi id, UUIDv7): thứ tự không đổi khi đổi trạng thái. Thành viên có quyền khác không có ở đây
 * (với người có `checkers.manage` họ như không tồn tại, AD-26). Bên gọi đã kiểm Sự kiện thuộc BTC.
 */
export async function scannersOf(db: DbExecutor, scope: Scope, eventId: string): Promise<ScannerRow[]> {
  return db
    .select({
      id: em.id,
      userId: em.userId,
      status: em.status,
      acceptedAt: em.createdAt,
      revokedAt: em.revokedAt,
      revokedBy: em.revokedBy,
    })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId), withinScanner))
    .orderBy(asc(em.createdAt), asc(em.id));
}

/** Trạng thái đích và audit của mỗi thao tác. */
const ACTION_RULES = {
  [CheckerAction.REVOKE]: { status: 'revoked', audit: 'event_member.revoked' },
  [CheckerAction.RESTORE]: { status: 'active', audit: 'event_member.restored' },
} as const satisfies Record<CheckerAction, { status: EventMemberStatus; audit: AuditAction }>;

/**
 * Luật khôi phục một dòng chỉ có quyền Soát vé (quyền Soát vé hết khi Sự kiện kết thúc hoặc bị hủy, AD-14): Sự kiện đã
 * hủy → `409 EVENT_CANCELLED` (xét trước); đã kết thúc → `409 EVENT_ALREADY_ENDED`. Dùng chung cho route CTV và "Khôi
 * phục" ở tab Thành viên.
 */
function assertScannerRestorable(event: LockedCheckinEventRef): void {
  if (event.status === 'cancelled') throw eventCancelled();
  if (event.ended) {
    throw new AppError(ErrorCode.EVENT_ALREADY_ENDED, 'Sự kiện đã kết thúc, không khôi phục được CTV.');
  }
}

/** Dòng do chính người đó tự "Rời Sự kiện": chỉ Owner khôi phục được (câu của hộp thoại rời, Story 10.5-b). */
const selfLeftRestoreForbidden = () =>
  new AppError(ErrorCode.FORBIDDEN_ROLE, 'Người này đã tự rời Sự kiện. Chỉ Owner khôi phục được.');

/** Dòng có tập quyền khác đúng bộ Soát vé ở route CTV (Story 11.3): Owner quản lý ở tab Thành viên. */
export const eventMemberNotScanner = () =>
  new AppError(
    ErrorCode.EVENT_MEMBER_NOT_SCANNER,
    'Người này có quyền khác ngoài Soát vé. Chỉ Owner quản lý họ ở tab Thành viên.',
  );

/** Không ai tự sửa quyền, tự thu hồi hay tự khôi phục dòng của chính mình (Story 11.3). */
export const selfMemberChangeForbidden = () =>
  new AppError(ErrorCode.FORBIDDEN_ROLE, 'Bạn không tự đổi quyền của chính mình được.');

/** `permissions` đúng bằng bộ Soát vé (CHECK của bảng bảo đảm hai quyền `checkin.*` đi cặp). */
export const isScannerSet = (permissions: readonly EventPermission[]): boolean =>
  permissions.length > 0 && permissions.every((permission) => SCANNER_PERMISSIONS.includes(permission));

/** Kết quả "Thu hồi"/"Khôi phục" một người Soát vé: tài khoản của dòng và dòng có đổi không. */
export interface ScannerStatusChange {
  userId: string;
  changed: boolean;
}

/**
 * "Thu hồi" (`revoke`) hoặc "Khôi phục" (`restore`) người Soát vé `checkerId` của Sự kiện `event`, trong `tx` của
 * `flows.setCheckerStatus` (đã kiểm lại người thực hiện, khóa `users` của chủ dòng rồi khóa Sự kiện `FOR UPDATE`):
 * 1. khôi phục khi Sự kiện đã hủy → `409 EVENT_CANCELLED` (Story 7.1, xét trước mọi kiểm khác), khi Sự kiện đã kết thúc
 *    → `409 EVENT_ALREADY_ENDED`; thu hồi không bị chặn theo thời gian hay trạng thái Sự kiện;
 * 2. khóa dòng `FOR UPDATE`: `checkerId` sai dạng, lạ, của Sự kiện khác → `404 NOT_FOUND`; dòng của chính người gọi →
 *    `403 FORBIDDEN_ROLE`; tập quyền khác đúng bộ Soát vé → `409 EVENT_MEMBER_NOT_SCANNER` (Story 11.3, kể cả Owner);
 * 3. khôi phục dòng do chính người đó tự "Rời Sự kiện" mà người gọi không phải Owner (`actorIsOwner`, đã kiểm lại trong
 *    `tx`) → `403 FORBIDDEN_ROLE`, dòng không đổi;
 * 4. dòng đã ở trạng thái đích → `changed = false`, không ghi gì, không audit (lần bấm trước giữ người/lúc thu hồi);
 * 5. thu hồi ghi `revoked` + người bấm + `now()`; khôi phục ghi `active` và xóa `revoked_*` (lịch sử ở audit); audit
 *    `event_member.revoked` / `event_member.restored` (`changedFields: ['status']`).
 * Bên gọi thu hồi lời mời email đang chờ và phát `access_changed` khi `changed`.
 */
export async function setScannerStatus(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  event: LockedCheckinEventRef,
  checkerId: string,
  action: CheckerAction,
  actorIsOwner: boolean,
): Promise<ScannerStatusChange> {
  const rule = ACTION_RULES[action];
  if (action === CheckerAction.RESTORE) assertScannerRestorable(event);
  if (!UUID.test(checkerId)) throw checkerNotFound();
  const [row] = await tx
    .select({ id: em.id, status: em.status, userId: em.userId, revokedBy: em.revokedBy, permissions: em.permissions })
    .from(em)
    .where(and(orgScope(ctx)(em), eq(em.eventId, event.id), eq(em.id, checkerId)))
    .for('update');
  if (!row) throw checkerNotFound();
  if (row.userId === ctx.userId) throw selfMemberChangeForbidden();
  if (!isScannerSet(permissionsOf(row))) throw eventMemberNotScanner();
  if (row.status === rule.status) return { userId: row.userId, changed: false };
  // Sự kiện đang khóa `FOR UPDATE` và dòng đang khóa: "Rời Sự kiện" và thu hồi khác không chen vào giữa.
  if (action === CheckerAction.RESTORE && !actorIsOwner && row.revokedBy === row.userId) {
    throw selfLeftRestoreForbidden();
  }
  await tx
    .update(em)
    .set(
      rule.status === 'revoked'
        ? { status: 'revoked', revokedBy: ctx.userId, revokedAt: sql`now()` }
        : { status: 'active', revokedBy: null, revokedAt: null },
    )
    .where(eq(em.id, row.id));
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: rule.audit,
    target: { type: 'event_member', id: row.id },
    changedFields: ['status'],
  });
  return { userId: row.userId, changed: true };
}

/**
 * Khóa `FOR UPDATE` mọi dòng `event_members` của `userId` trong BTC `scope` tới hết `tx`. `flows.acceptOwnershipTransfer`
 * gọi TRƯỚC khi khóa dòng BTC (rồi mới xóa các dòng này): lệnh cấp Google Sheets của một thành viên giữ dòng của họ `FOR
 * SHARE` rồi mới chạm dòng BTC, nên nhận quyền lấy khóa theo cùng thứ tự.
 */
export async function lockMembersOfUser(tx: Tx, scope: Scope, userId: string): Promise<void> {
  await tx
    .select({ id: em.id })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.userId, userId)))
    .for('update');
}

/**
 * Xóa mọi dòng `event_members` của `userId` trong các Sự kiện của BTC `scope` (mọi trạng thái, kể cả `revoked`), trong
 * `tx` của bên gọi (`flows.acceptOwnershipTransfer`, Story 10.5-a: Owner mới không giữ dòng thành viên ở chính BTC mình).
 * Không audit từng dòng (dòng `member.ownership_transferred` của lệnh đó ghi việc này). Trả số dòng đã xóa.
 */
export async function deleteMembersOfUser(tx: Tx, scope: Scope, userId: string): Promise<number> {
  const deleted = await tx
    .delete(em)
    .where(and(orgScope(scope)(em), eq(em.userId, userId)))
    .returning({ id: em.id });
  return deleted.length;
}

// ---------------------------------------------------------------------------------------------------------------
// Tab Thành viên của Owner (Story 10.2, AD-26, AD-30): nhận lời mời email, danh sách, sửa quyền, thu hồi, khôi phục
// ---------------------------------------------------------------------------------------------------------------

/** Người đang bị thu hồi ở Sự kiện: không mời lại, không sửa quyền; Owner dùng "Khôi phục". */
export const eventMemberRevoked = () =>
  new AppError(
    ErrorCode.EVENT_MEMBER_REVOKED,
    'Người này đã bị thu hồi ở Sự kiện. Bấm "Khôi phục" để họ vào lại với quyền cũ.',
  );

/** `memberId` sai dạng, lạ hoặc của Sự kiện khác: một mã, một câu. */
export const eventMemberNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Thành viên này không còn trong Sự kiện.');

/** Kết quả nhận một lời mời email. */
export interface JoinByInvitationResult {
  id: string;
  /**
   * `joined`: vừa chèn dòng mới; `merged`: dòng `active` đã có, tập quyền vừa đổi thành hợp hai tập; `unchanged`: dòng
   * `active` đã có đủ các quyền của lời mời; `revoked`: dòng đang bị thu hồi, không đổi gì.
   */
  outcome: 'joined' | 'merged' | 'unchanged' | 'revoked';
  /** Tập quyền của dòng sau lời gọi. */
  permissions: EventPermission[];
}

/**
 * Nhận lời mời email: ghi `userId` làm thành viên `active` của Sự kiện `eventId` (BTC `scope`) với tập `permissions`,
 * `invited_via = 'email'`, `invited_by = invitedBy`, trong `tx` của bên gọi (đã khóa Sự kiện `FOR SHARE`).
 * `INSERT … ON CONFLICT DO NOTHING` trên unique `(event_id, user_id)`; đã có dòng thì khóa dòng đó (`FOR UPDATE`): dòng
 * `revoked` không được kích hoạt lại; dòng `active` nhận hợp của hai tập quyền (AD-30). Bên gọi ghi audit theo `outcome`.
 */
export async function joinByInvitation(
  tx: Tx,
  scope: Scope,
  eventId: string,
  userId: string,
  invitation: { permissions: readonly EventPermission[]; invitedBy: string },
): Promise<JoinByInvitationResult> {
  const invited = normalizeEventPermissions(invitation.permissions);
  const [inserted] = await tx
    .insert(em)
    .values({
      organizationId: scope.organizationId,
      eventId,
      userId,
      permissions: invited,
      status: 'active',
      invitedVia: 'email',
      invitedBy: invitation.invitedBy,
    })
    .onConflictDoNothing({ target: [em.eventId, em.userId] })
    .returning({ id: em.id });
  if (inserted) return { id: inserted.id, outcome: 'joined', permissions: invited };

  const mine = and(orgScope(scope)(em), eq(em.eventId, eventId), eq(em.userId, userId));
  const [existing] = await tx
    .select({ id: em.id, status: em.status, permissions: em.permissions })
    .from(em)
    .where(mine)
    .for('update');
  if (!existing) throw new Error('INSERT event_members trùng khóa nhưng không đọc lại được dòng');
  const current = permissionsOf(existing);
  if (existing.status === 'revoked') return { id: existing.id, outcome: 'revoked', permissions: current };

  const merged = normalizeEventPermissions([...current, ...invited]);
  if (merged.length === new Set(current).size) return { id: existing.id, outcome: 'unchanged', permissions: merged };
  await tx.update(em).set({ permissions: merged }).where(mine);
  return { id: existing.id, outcome: 'merged', permissions: merged };
}

/** Một thành viên của Sự kiện cho tab Thành viên (tên, email đọc ở `flows` qua `identity`). */
export interface EventMemberRow {
  id: string;
  userId: string;
  permissions: EventPermission[];
  status: EventMemberStatus;
  invitedVia: 'email' | 'link' | 'assigned';
  /** Lúc vào Sự kiện lần đầu (`created_at`). */
  joinedAt: Date;
  /** Người thu hồi của dòng `revoked` (chính `userId` khi họ tự rời, Story 10.5-b); dòng `active` → `null`. */
  revokedBy: string | null;
}

const memberColumns = {
  id: em.id,
  userId: em.userId,
  permissions: em.permissions,
  status: em.status,
  invitedVia: em.invitedVia,
  joinedAt: em.createdAt,
  revokedBy: em.revokedBy,
};

/**
 * Mọi thành viên của Sự kiện `eventId` (BTC `scope`) với mọi tập quyền, kể cả đã bị thu hồi, theo lúc vào tăng dần (rồi
 * id): thứ tự không đổi khi đổi trạng thái hay quyền. Chỉ Owner đọc (`members.manage`). Bên gọi đã kiểm Sự kiện thuộc BTC.
 */
export async function eventMembersOf(db: DbExecutor, scope: Scope, eventId: string): Promise<EventMemberRow[]> {
  const rows = await db
    .select(memberColumns)
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId)))
    .orderBy(asc(em.createdAt), asc(em.id));
  return rows.map((row) => ({ ...row, permissions: permissionsOf(row) }));
}

/** Một dòng của bảng "ai đang ở Sự kiện nào" (Story 10.5-c): `EventMemberRow` kèm Sự kiện của dòng. */
export type OrganizationEventMemberRow = EventMemberRow & { eventId: string };

/**
 * Mọi thành viên của mọi Sự kiện trong BTC `scope` (mọi tập quyền, kể cả đã bị thu hồi và đã tự rời), cho bảng chỉ đọc
 * của trang Thành viên cấp BTC (`flows.listOrganizationEventMembers`; chỉ Owner, `members.manage`). Sự kiện tạo sau đứng
 * trước (id Sự kiện là UUIDv7, giảm dần); trong một Sự kiện theo lúc vào tăng dần rồi id, như `eventMembersOf`. Lọc theo
 * BTC qua `orgScope`: dòng của BTC khác không bao giờ có.
 */
export async function eventMembersOfOrganization(db: DbExecutor, scope: Scope): Promise<OrganizationEventMemberRow[]> {
  const rows = await db
    .select({ ...memberColumns, eventId: em.eventId })
    .from(em)
    .where(orgScope(scope)(em))
    .orderBy(desc(em.eventId), asc(em.createdAt), asc(em.id));
  return rows.map((row) => ({ ...row, permissions: permissionsOf(row) }));
}

/**
 * Dòng thành viên `memberId` của Sự kiện `eventId` (BTC `scope`), khóa `FOR UPDATE` trong `tx` của bên gọi. `memberId`
 * sai dạng, lạ hoặc của Sự kiện khác → `404 NOT_FOUND`.
 */
async function lockEventMember(tx: Tx, scope: Scope, eventId: string, memberId: string): Promise<EventMemberRow> {
  if (!UUID.test(memberId)) throw eventMemberNotFound();
  const [row] = await tx
    .select(memberColumns)
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId), eq(em.id, memberId)))
    .for('update');
  if (!row) throw eventMemberNotFound();
  return { ...row, permissions: permissionsOf(row) };
}

/** Tài khoản của dòng `memberId` (đã khóa dòng), cho `flows.revokeEventMember`. Không có → `404 NOT_FOUND`. */
export async function eventMemberUserOf(tx: Tx, scope: Scope, eventId: string, memberId: string): Promise<string> {
  return (await lockEventMember(tx, scope, eventId, memberId)).userId;
}

/**
 * Dòng thành viên `memberId` của Sự kiện `eventId` (BTC `scope`), đọc không khóa; sai dạng, lạ hay của Sự kiện khác →
 * `null`. `flows` đọc trước khi khóa để biết tài khoản chủ dòng (khóa `users` trước `events`, Story 11.3); `user_id` không
 * đổi được nên lần đọc này còn đúng khi dòng được khóa lại.
 */
export async function eventMemberOf(
  db: DbExecutor,
  scope: Scope,
  eventId: string,
  memberId: string,
): Promise<EventMemberRow | null> {
  if (!UUID.test(memberId)) return null;
  const [row] = await db
    .select(memberColumns)
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId), eq(em.id, memberId)));
  return row ? { ...row, permissions: permissionsOf(row) } : null;
}

/** Tài khoản của mọi dòng (mọi trạng thái, mọi tập quyền) ở Sự kiện `eventId` của BTC `scope`. */
export async function eventMemberUserIdsOf(db: DbExecutor, scope: Scope, eventId: string): Promise<Set<string>> {
  const rows = await db
    .select({ userId: em.userId })
    .from(em)
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId)));
  return new Set(rows.map((row) => row.userId));
}

/** Tài khoản đã có dòng ở Sự kiện (Story 11.3). `memberId` chỉ có ở route của Owner (web mở "Sửa quyền" của dòng đó). */
export const eventMemberAssigned = (memberId: string | null) =>
  new AppError(
    ErrorCode.EVENT_MEMBER_ASSIGNED,
    memberId
      ? 'Tài khoản này đã được gán vào Sự kiện với quyền khác. Dùng "Sửa quyền" để đổi.'
      : 'Tài khoản này đã có trong Sự kiện.',
    { details: memberId ? { memberId } : null },
  );

/** Kết quả gán một Tài khoản Thành viên vào Sự kiện. */
export interface AssignMemberResult {
  /** `assigned`: vừa chèn dòng; `restored`: dòng `revoked` vừa về `active` với tập mới; `unchanged`: đã `active` cùng tập. */
  outcome: 'assigned' | 'restored' | 'unchanged';
  member: EventMemberRow;
}

/**
 * Gán Tài khoản Thành viên `userId` vào Sự kiện `event` (BTC `ctx`) với tập `permissions` (đã qua
 * `eventPermissionsSchema`), trong `tx` của bên gọi đã kiểm lại người thực hiện, khóa `users` của tài khoản `FOR SHARE` rồi
 * khóa Sự kiện `FOR UPDATE` (Story 11.3, AD-30):
 * - chưa có dòng → chèn `active`, `invited_via = 'assigned'`, `assigned_by` = người gọi; audit `event_member.assigned`;
 * - `onlyIfAbsent` (người có `checkers.manage`) và đã có dòng bất kỳ → `409 EVENT_MEMBER_ASSIGNED` (không `memberId`);
 * - dòng `revoked` → về `active` với tập mới (giữ người gán đầu); audit `event_member.restored`;
 * - dòng `active` cùng tập → `unchanged`, không ghi gì; tập khác → `409 EVENT_MEMBER_ASSIGNED` (`details.memberId`).
 * Tập chỉ có Soát vé theo luật khôi phục của route CTV (`assertScannerRestorable`: đã hủy, đã kết thúc → `409`), xét khi có
 * ghi. Bên gọi phát `access_changed` khi có ghi.
 */
export async function assignMember(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  event: LockedCheckinEventRef,
  userId: string,
  permissions: readonly EventPermission[],
  options: { onlyIfAbsent?: boolean } = {},
): Promise<AssignMemberResult> {
  const target = normalizeEventPermissions(permissions);
  const mine = and(orgScope(ctx)(em), eq(em.eventId, event.id), eq(em.userId, userId));
  const [existing] = await tx.select(memberColumns).from(em).where(mine).for('update');
  if (existing) {
    const current = { ...existing, permissions: permissionsOf(existing) };
    if (options.onlyIfAbsent) throw eventMemberAssigned(null);
    if (current.status === 'active') {
      const before = normalizeEventPermissions(current.permissions);
      const same = before.length === target.length && before.every((permission, i) => permission === target[i]);
      if (same) return { outcome: 'unchanged', member: current };
      throw eventMemberAssigned(current.id);
    }
    if (isScannerSet(target)) assertScannerRestorable(event);
    const changedFields = ['status'];
    if (normalizeEventPermissions(current.permissions).join() !== target.join()) changedFields.push('permissions');
    await tx
      .update(em)
      .set({ status: 'active', permissions: target, revokedBy: null, revokedAt: null })
      .where(eq(em.id, current.id));
    await audit.record(tx, {
      actorUserId: ctx.userId,
      organizationId: ctx.organizationId,
      action: ACTION_RULES[CheckerAction.RESTORE].audit,
      target: { type: 'event_member', id: current.id },
      changedFields,
    });
    return {
      outcome: 'restored',
      member: { ...current, status: 'active', permissions: target, revokedBy: null },
    };
  }
  if (isScannerSet(target)) assertScannerRestorable(event);
  const [inserted] = await tx
    .insert(em)
    .values({
      organizationId: ctx.organizationId,
      eventId: event.id,
      userId,
      permissions: target,
      status: 'active',
      invitedVia: 'assigned',
      assignedBy: ctx.userId,
    })
    // Sự kiện đang khóa `FOR UPDATE` nên không lệnh ghi nào khác chèn dòng của cùng người; trùng chỉ khi có lỗi luồng.
    .onConflictDoNothing({ target: [em.eventId, em.userId] })
    .returning(memberColumns);
  if (!inserted) throw eventMemberAssigned(null);
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'event_member.assigned',
    target: { type: 'event_member', id: inserted.id },
    changedFields: ['permissions'],
  });
  return { outcome: 'assigned', member: { ...inserted, permissions: permissionsOf(inserted) } };
}

/** Kết quả sửa quyền: tài khoản của dòng, tập quyền trước và sau; `changed = false` khi tập quyền không đổi. */
export interface PermissionChange {
  userId: string;
  before: EventPermission[];
  after: EventPermission[];
  changed: boolean;
}

/**
 * "Sửa quyền": thay cả tập quyền của thành viên `memberId` bằng `permissions` (đã qua `eventPermissionsSchema`), trong
 * `tx` của bên gọi (đã khóa Sự kiện `FOR UPDATE`). Dòng `revoked` → `409 EVENT_MEMBER_REVOKED`; không có dòng →
 * `404 NOT_FOUND`. Tập quyền trùng tập đang có → không ghi gì, không audit. Đổi thì audit
 * `event_member.permissions_changed` (`changedFields: ['permissions']`). Có hiệu lực ở request kế tiếp của người đó
 * (quyền đọc lại mỗi request). Bên gọi xử lý hệ quả mất `event.edit` (kết nối Google Sheets). `beforeWrite` chạy ngay
 * trước khi ghi (chỉ khi tập đổi).
 */
export async function setEventMemberPermissions(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  eventId: string,
  memberId: string,
  permissions: readonly EventPermission[],
  beforeWrite?: () => Promise<void>,
): Promise<PermissionChange> {
  const member = await lockEventMember(tx, ctx, eventId, memberId);
  if (member.status === 'revoked') throw eventMemberRevoked();
  const before = normalizeEventPermissions(member.permissions);
  const after = normalizeEventPermissions(permissions);
  const changed = before.length !== after.length || before.some((permission, i) => permission !== after[i]);
  if (!changed) return { userId: member.userId, before, after, changed };
  // Kiểm của bên gọi chỉ khi thực sự ghi (Story 11.3: grant nhóm; cùng tập → `204`, dòng `revoked` → `409` trước).
  if (beforeWrite) await beforeWrite();
  await tx.update(em).set({ permissions: after }).where(eq(em.id, member.id));
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'event_member.permissions_changed',
    target: { type: 'event_member', id: member.id },
    changedFields: ['permissions'],
  });
  return { userId: member.userId, before, after, changed };
}

/**
 * Lý do một dòng thành `revoked`: `revoked` là Owner (hoặc người có `checkers.manage`) "Thu hồi"; `left` là chính thành
 * viên "Rời Sự kiện" (Story 10.5). Dòng trong bảng giống nhau, chỉ khác action của audit.
 */
export type EventMemberRevocationReason = 'revoked' | 'left';

const REVOCATION_AUDIT = {
  revoked: ACTION_RULES[CheckerAction.REVOKE].audit,
  left: 'event_member.left',
} as const satisfies Record<EventMemberRevocationReason, AuditAction>;

/**
 * Thu hồi dòng `active` của `userId` ở Sự kiện `eventId` (BTC `scope`) với mọi tập quyền, trong `tx` của bên gọi (đã khóa
 * Sự kiện `FOR UPDATE`): `revoked`, người thu hồi `actorUserId`, lúc thu hồi `now()`. Audit theo `reason`:
 * `event_member.revoked` (mặc định), hoặc `event_member.left` khi chính thành viên tự rời (`actorUserId` phải là
 * `userId`). Trả id dòng vừa thu hồi; `null` khi không có dòng `active` (đã `revoked` hoặc chưa từng vào): không ghi gì.
 * Phần lõi của `flows.revokeEventMember`, nơi còn chuyển kết nối Google Sheets người đó cấp.
 */
export async function revokeMemberOfEvent(
  tx: Tx,
  scope: Scope,
  eventId: string,
  userId: string,
  actorUserId: string,
  reason: EventMemberRevocationReason = 'revoked',
): Promise<string | null> {
  if (reason === 'left' && actorUserId !== userId) {
    throw new Error('revokeMemberOfEvent: chỉ chính thành viên mới "rời" được Sự kiện');
  }
  const [revoked] = await tx
    .update(em)
    .set({ status: 'revoked', revokedBy: actorUserId, revokedAt: sql`now()` })
    .where(and(orgScope(scope)(em), eq(em.eventId, eventId), eq(em.userId, userId), eq(em.status, 'active')))
    .returning({ id: em.id });
  if (!revoked) return null;
  await audit.record(tx, {
    actorUserId,
    organizationId: scope.organizationId,
    action: REVOCATION_AUDIT[reason],
    target: { type: 'event_member', id: revoked.id },
    changedFields: ['status'],
  });
  return revoked.id;
}

/**
 * "Khôi phục" thành viên `memberId` về `active` với tập quyền cũ, trong `tx` của bên gọi đã khóa Sự kiện `event`
 * (`FOR UPDATE`). Đã `active` → không ghi gì. Dòng chỉ có quyền Soát vé theo luật của route CTV
 * (`assertScannerRestorable`: Sự kiện đã hủy hoặc đã kết thúc → `409`); dòng có quyền khác khôi phục được ở mọi trạng
 * thái Sự kiện. Không có dòng → `404 NOT_FOUND`. Audit `event_member.restored`. Trả tài khoản của dòng vừa khôi phục
 * (`null` khi đã `active`, không ghi gì) để bên gọi phát `access_changed`.
 */
export async function restoreEventMember(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  event: LockedCheckinEventRef,
  memberId: string,
): Promise<string | null> {
  const member = await lockEventMember(tx, ctx, event.id, memberId);
  if (member.status === 'active') return null;
  if (member.permissions.every((permission) => SCANNER_PERMISSIONS.includes(permission))) {
    assertScannerRestorable(event);
  }
  const rule = ACTION_RULES[CheckerAction.RESTORE];
  await tx.update(em).set({ status: rule.status, revokedBy: null, revokedAt: null }).where(eq(em.id, member.id));
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: rule.audit,
    target: { type: 'event_member', id: member.id },
    changedFields: ['status'],
  });
  return member.userId;
}
