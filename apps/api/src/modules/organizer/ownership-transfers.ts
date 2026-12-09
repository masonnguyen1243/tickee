import {
  ErrorCode,
  OWNERSHIP_TRANSFER_DAILY_LIMIT,
  OWNERSHIP_TRANSFER_TTL_DAYS,
  Role,
  toEventIso,
  type PendingOwnershipTransfer,
} from '@tickee/contracts';
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import {
  enqueueOwnershipTransferInvitation,
  enqueueOwnershipTransferStarted,
  resubmitOwnershipTransferInvitation,
} from './ownership-transfer-jobs.js';
import { members, ownershipTransfers } from './schema.js';
import { hashTransferToken } from './transfer-token.js';

/*
 * Lời mời chuyển quyền Owner theo email (Story 10.5-a, AD-26): bảng `ownership_transfers`. File này giữ phần đọc và ghi
 * mà `flows/ownership-transfer.flow.ts` dùng (mời, hủy, lời mời đang chờ, tra theo token, đánh dấu đã nhận, đổi dòng
 * Owner). Đọc theo BTC qua `orgScope`, trừ ngoại lệ có chủ ý: tra theo hash token trên mọi BTC (người mở link chưa thuộc
 * BTC nào; token 128 bit là khóa tra). Token chỉ vào đây để băm: không trả ra, không log, không vào audit. Email của lời
 * mời không vào audit hay log.
 */

const ot = ownershipTransfers;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Scope = Pick<AccessContext, 'organizationId'>;
type Actor = Pick<AccessContext, 'organizationId' | 'userId'>;

/** Lời mời đang chờ: chưa nhận, chưa thu hồi (kể cả đã quá hạn). */
const pending = and(isNull(ot.acceptedAt), isNull(ot.revokedAt));

/** Lời mời còn hiệu lực: đang chờ và đồng hồ DB còn trước `expires_at`. */
const usable = sql<boolean>`(${ot.acceptedAt} IS NULL AND ${ot.revokedAt} IS NULL AND ${ot.expiresAt} > now())`;

/** Trạng thái của một lời mời theo đồng hồ DB lúc đọc. Đã nhận xét trước đã hủy, đã hủy xét trước hết hạn. */
export type OwnershipTransferStatus = 'usable' | 'expired' | 'used' | 'cancelled';

const statusSql = sql<OwnershipTransferStatus>`CASE
  WHEN ${ot.acceptedAt} IS NOT NULL THEN 'used'
  WHEN ${ot.revokedAt} IS NOT NULL THEN 'cancelled'
  WHEN ${ot.expiresAt} <= now() THEN 'expired'
  ELSE 'usable' END`;

const pendingColumns = {
  id: ot.id,
  email: ot.email,
  expiresAt: ot.expiresAt,
  createdAt: ot.createdAt,
  emailSentAt: ot.emailSentAt,
};

const toPending = (row: {
  id: string;
  email: string;
  expiresAt: Date;
  createdAt: Date;
  emailSentAt: Date | null;
}): PendingOwnershipTransfer => ({
  id: row.id,
  email: row.email,
  expiresAt: toEventIso(row.expiresAt),
  createdAt: toEventIso(row.createdAt),
  emailSentAt: row.emailSentAt ? toEventIso(row.emailSentAt) : null,
});

/**
 * BTC đã tạo `OWNERSHIP_TRANSFER_DAILY_LIMIT` lời mời trong 24 giờ → `429 OWNERSHIP_TRANSFER_LIMIT_REACHED`. Gọi trong
 * `tx` đã khóa dòng BTC `FOR UPDATE` (các lần mời của một BTC chạy tuần tự nên hạn mức không đua nhau).
 */
export async function assertOwnershipTransferQuota(tx: Tx, scope: Scope): Promise<void> {
  const [recent] = await tx
    .select({ n: count() })
    .from(ot)
    .where(and(orgScope(scope)(ot), gt(ot.createdAt, sql`now() - interval '24 hours'`)));
  if ((recent?.n ?? 0) >= OWNERSHIP_TRANSFER_DAILY_LIMIT) {
    throw new AppError(
      ErrorCode.OWNERSHIP_TRANSFER_LIMIT_REACHED,
      `Mỗi BTC gửi tối đa ${OWNERSHIP_TRANSFER_DAILY_LIMIT} lời mời chuyển quyền trong 24 giờ. Thử lại sau.`,
    );
  }
}

/**
 * Thu hồi mọi lời mời đang chờ của BTC (kể cả đã quá hạn), trong `tx` của bên gọi đã khóa dòng BTC. `actorUserId` có →
 * mỗi lời mời một audit `ownership_transfer.cancelled` (Owner bấm "Hủy", hoặc mời lại); `null` → không audit (dọn sau
 * khi nhận quyền: dòng `member.ownership_transferred` đã ghi việc đó). Trả id các lời mời vừa thu hồi.
 */
export async function revokePendingOwnershipTransfers(
  tx: Tx,
  scope: Scope,
  actorUserId: string | null,
): Promise<string[]> {
  const revoked = await tx
    .update(ot)
    .set({ revokedAt: sql`now()` })
    .where(and(orgScope(scope)(ot), pending))
    .returning({ id: ot.id });
  if (actorUserId !== null) {
    for (const { id } of revoked) {
      await audit.record(tx, {
        actorUserId,
        organizationId: scope.organizationId,
        action: 'ownership_transfer.cancelled',
        target: { type: 'ownership_transfer', id },
      });
    }
  }
  return revoked.map((row) => row.id);
}

/**
 * Tạo lời mời chuyển quyền cho `email` (đã chuẩn hóa chữ thường) trong `tx` của `flows.inviteOwnershipTransfer` (đã khóa
 * dòng BTC, đã kiểm tên, hạn mức và tiêu lần xác nhận lại): thu hồi lời mời đang chờ (audit
 * `ownership_transfer.cancelled`), chèn lời mời hạn `now() + 7 ngày` (chưa có token), audit `ownership_transfer.invited`
 * (không ghi email), enqueue job gửi email mời và job báo chính Owner đang mời bằng chính `tx`. Bên gọi đã `ready()` hai
 * queue đó trước transaction.
 */
export async function createOwnershipTransfer(
  tx: Tx,
  boss: PgBoss,
  ctx: Actor,
  email: string,
): Promise<PendingOwnershipTransfer> {
  await revokePendingOwnershipTransfers(tx, ctx, ctx.userId);
  const [created] = await tx
    .insert(ot)
    .values({
      organizationId: ctx.organizationId,
      email,
      expiresAt: sql`now() + make_interval(days => ${OWNERSHIP_TRANSFER_TTL_DAYS})`,
      invitedBy: ctx.userId,
    })
    .returning(pendingColumns);
  if (!created) throw new Error('INSERT ownership_transfers không trả về dòng nào');
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'ownership_transfer.invited',
    target: { type: 'ownership_transfer', id: created.id },
  });
  await enqueueOwnershipTransferInvitation(boss, tx, { transferId: created.id });
  // Báo chính Owner đang mời (email tài khoản của họ): tài khoản bị lộ thì Owner thật biết trong lúc còn hủy được.
  await enqueueOwnershipTransferStarted(boss, tx, { transferId: created.id });
  return toPending(created);
}

/** Lời mời đang chờ còn hạn của BTC `scope` (tối đa một); không có → `null`. */
export async function pendingOwnershipTransferOf(db: DbExecutor, scope: Scope): Promise<PendingOwnershipTransfer | null> {
  const [row] = await db
    .select(pendingColumns)
    .from(ot)
    .where(and(orgScope(scope)(ot), usable))
    .orderBy(desc(ot.createdAt), desc(ot.id))
    .limit(1);
  return row ? toPending(row) : null;
}

/**
 * "Gửi lại" email của lời mời chuyển quyền `transferId` (Story 10.5-c), trong `tx` của `flows.resendOwnershipTransfer`
 * (đã khóa dòng BTC `FOR UPDATE`, nên không chạy chồng với mời, hủy hay nhận). Lời mời được gọi theo id: thẻ lời mời
 * đang mở ở web mà lời mời đã bị thay ở nơi khác thì không gửi lại cho người nhận khác người đang hiện. Không tạo lời mời
 * mới, không đổi dòng lời mời, không tính vào hạn mức 24 giờ, không gửi lại email báo cho Owner đang mời.
 * - `transferId` sai dạng, lạ, của BTC khác, hoặc không phải lời mời đang chờ còn hạn của BTC (đã nhận, đã hủy, bị lời
 *   mời mới thay, hết hạn) → `404 NOT_FOUND`;
 * - email đã gửi (`email_sent_at` có) → `409 INVITATION_EMAIL_ALREADY_SENT`: worker sinh token lúc gửi, nên gửi lại sẽ
 *   làm link trong email trước hết dùng.
 * Mỗi lời mời chỉ có tối đa một job gửi còn sống (queue policy `exclusive`): không còn job sống → tạo job mới, audit
 * `ownership_transfer.email_resent`; job cũ còn chờ thử lại → không tạo job, không audit, job đó được kéo về chạy ngay;
 * job đang chạy → không làm gì. Bên gọi đã `OwnershipTransferInvitationQueues.ready()` trước transaction.
 */
export async function resendOwnershipTransferEmail(tx: Tx, boss: PgBoss, ctx: Actor, transferId: string): Promise<void> {
  const notFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy lời mời.');
  if (!UUID.test(transferId)) throw notFound();
  const [transfer] = await tx
    .select({ id: ot.id, emailSentAt: ot.emailSentAt })
    .from(ot)
    .where(and(orgScope(ctx)(ot), eq(ot.id, transferId), usable))
    .for('update');
  if (!transfer) throw notFound();
  if (transfer.emailSentAt !== null) {
    throw new AppError(
      ErrorCode.INVITATION_EMAIL_ALREADY_SENT,
      'Email mời đã được gửi. Tải lại trang để xem trạng thái mới.',
    );
  }
  const outcome = await resubmitOwnershipTransferInvitation(boss, tx, { transferId: transfer.id });
  if (outcome !== 'created') return;
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'ownership_transfer.email_resent',
    target: { type: 'ownership_transfer', id: transfer.id },
  });
}

/** Lời mời tìm theo token (không token, không hash), kèm trạng thái theo đồng hồ DB lúc đọc. */
export interface OwnershipTransferRef {
  id: string;
  organizationId: string;
  email: string;
  invitedBy: string;
  status: OwnershipTransferStatus;
}

/**
 * Lời mời khớp hash của `token`, ở mọi trạng thái (bên gọi xét `status`); không có → `null`. Token sai dạng chỉ là một
 * token không khớp lời mời nào. `lock: 'update'` khóa dòng lời mời trong `tx` của bên gọi.
 */
export async function ownershipTransferByToken(
  db: DbExecutor,
  token: string,
  options: { lock?: 'update' } = {},
): Promise<OwnershipTransferRef | null> {
  const query = db
    .select({
      id: ot.id,
      organizationId: ot.organizationId,
      email: ot.email,
      invitedBy: ot.invitedBy,
      status: statusSql,
    })
    .from(ot)
    .where(eq(ot.tokenHash, hashTransferToken(token)));
  const [row] = await (options.lock ? query.for(options.lock) : query);
  return row ?? null;
}

/**
 * Đánh dấu lời mời `transferId` đã nhận bởi `userId` (CAS trên lời mời còn hiệu lực), trong `tx` của bên gọi đã khóa
 * dòng lời mời. `false` khi không dòng nào đổi.
 */
export async function markOwnershipTransferAccepted(tx: Tx, transferId: string, userId: string): Promise<boolean> {
  const [accepted] = await tx
    .update(ot)
    .set({ acceptedAt: sql`now()`, acceptedBy: userId })
    .where(and(eq(ot.id, transferId), usable))
    .returning({ id: ot.id });
  return accepted !== undefined;
}

/**
 * Đổi dòng Owner của BTC trong `tx` của `flows.acceptOwnershipTransfer` (đã khóa dòng BTC `FOR UPDATE`): xóa dòng Owner
 * của `previousOwnerUserId` rồi chèn dòng Owner cho `newOwnerUserId`. Xóa trước, chèn sau: unique một phần
 * `members_one_owner_per_organization_key` không deferrable. Owner cũ không nhận dòng nào. `false` (không ghi gì) khi
 * `previousOwnerUserId` không còn là Owner của BTC.
 */
export async function replaceOwner(
  tx: Tx,
  scope: Scope,
  previousOwnerUserId: string,
  newOwnerUserId: string,
): Promise<boolean> {
  const removed = await tx
    .delete(members)
    .where(and(orgScope(scope)(members), eq(members.userId, previousOwnerUserId), eq(members.role, Role.OWNER)))
    .returning({ id: members.id });
  if (removed.length === 0) return false;
  await tx.insert(members).values({ organizationId: scope.organizationId, userId: newOwnerUserId, role: Role.OWNER });
  return true;
}

/**
 * Khóa dòng Owner của BTC `FOR UPDATE` tới hết `tx`. `flows.acceptOwnershipTransfer` gọi TRƯỚC khi khóa dòng BTC: lệnh cấp
 * Google Sheets giữ dòng này `FOR SHARE` rồi mới chạm dòng BTC (khóa ngoại của `sheet_connections`), nên nhận quyền phải
 * lấy khóa theo cùng thứ tự (dòng quyền → dòng BTC), không thì hai bên chờ nhau.
 */
export async function lockOwnerRow(tx: Tx, scope: Scope): Promise<void> {
  await tx
    .select({ id: members.id })
    .from(members)
    .where(and(orgScope(scope)(members), eq(members.role, Role.OWNER)))
    .for('update');
}
