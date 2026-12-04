import { Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  maskEmail,
  ORGANIZATION_INVITATION_DAILY_LIMIT,
  ORGANIZATION_INVITATION_TTL_DAYS,
  Role,
  type AcceptedInvitation,
  type InvitationEmailMismatchDetails,
  type InvitationPreview,
  type MemberList,
  type OrganizationInvitation,
} from '@tickee/contracts';
import { and, asc, count, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import { attachEmail, consumeReauth, findUserIdByEmail, realEmailOf, userContacts, type ReauthProof } from '../identity/index.js';
import { AdminInvitationQueues, enqueueAdminInvitation } from './invitation-jobs.js';
import { hashInvitationToken } from './invitation-token.js';
import { lockOrganization } from './organization-lock.js';
import { enqueueOwnershipTransferred, OwnershipTransferQueues } from './ownership-transfer-jobs.js';
import { members, organizationInvitations, organizations } from './schema.js';

const inv = organizationInvitations;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const invitationNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy lời mời.');
const memberNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy thành viên.');
const alreadyMember = () =>
  new AppError(ErrorCode.ALREADY_A_MEMBER, 'Email này đã là thành viên của BTC.', { details: { field: 'email' } });
const invitationInvalid = () => new AppError(ErrorCode.INVITATION_INVALID, 'Link mời không hợp lệ.');
const invitationExpired = () => new AppError(ErrorCode.INVITATION_EXPIRED, 'Link mời đã hết hạn.');
const invitationUsed = () => new AppError(ErrorCode.INVITATION_USED, 'Link mời đã được dùng.');

/**
 * Xóa một Admin khỏi BTC trong `tx` của bên gọi (Story 6.6: luồng `flows.removeMember` còn thu hồi CTV và chuyển kết nối
 * Google Sheets người đó cấp sang `auth_revoked` trong cùng transaction). Chỉ dòng `role='admin'`, không bao giờ Owner;
 * audit `member.removed`. `AccessResolver` không cache vai, nên request kế tiếp của người bị xóa nhận `NOT_A_MEMBER`. Id
 * sai dạng (kiểm trước mọi truy vấn), Owner, id lạ hoặc id của BTC khác → `404 NOT_FOUND`. Trả tài khoản bị xóa.
 */
export async function removeAdminMember(tx: Tx, ctx: AccessContext, memberId: string): Promise<{ userId: string }> {
  if (!UUID.test(memberId)) throw memberNotFound();
  const [removed] = await tx
    .delete(members)
    .where(and(orgScope(ctx)(members), eq(members.id, memberId), eq(members.role, Role.ADMIN)))
    .returning({ userId: members.userId });
  if (!removed) throw memberNotFound();
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'member.removed',
    target: { type: 'user', id: removed.userId },
    changedFields: ['role'],
  });
  return removed;
}

/** Tài khoản đang đăng nhập (đã qua `SessionGuard`); email Better Auth luôn chữ thường. */
export interface SessionUser {
  id: string;
  email: string;
}

/** Cột chung của một lời mời đang chờ; `expired` tính bằng giờ của DB. */
const pendingInvitationColumns = {
  id: inv.id,
  email: inv.email,
  expiresAt: inv.expiresAt,
  createdAt: inv.createdAt,
  expired: sql<boolean>`${inv.expiresAt} <= now()`,
};

type PendingInvitationRow = { id: string; email: string; expiresAt: Date; createdAt: Date; expired: boolean };

const toInvitation = (row: PendingInvitationRow): OrganizationInvitation => ({
  id: row.id,
  email: row.email,
  expiresAt: row.expiresAt.toISOString(),
  expired: row.expired,
  createdAt: row.createdAt.toISOString(),
});

/**
 * Thành viên BTC và lời mời Admin (FR-2, FR-4, Story 2.4). Thao tác trên một BTC đi qua `orgScope(ctx)`; xem trước và
 * nhận lời mời tra theo hash của token (token là năng lực của link, không có ngữ cảnh BTC). Mọi thay đổi ghi audit
 * trong cùng `tx`, không ghi email.
 */
@Injectable()
export class MembersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(AdminInvitationQueues) private readonly queues: AdminInvitationQueues,
    @Inject(OwnershipTransferQueues) private readonly ownershipQueues: OwnershipTransferQueues,
  ) {}

  /** Thành viên (Owner trước, rồi Admin theo thời điểm tham gia) và lời mời đang chờ (mới nhất trước). */
  async list(ctx: AccessContext): Promise<MemberList> {
    const memberRows = await this.db.orm
      .select({ id: members.id, userId: members.userId, role: members.role, createdAt: members.createdAt })
      .from(members)
      .where(orgScope(ctx)(members))
      .orderBy(sql`CASE WHEN ${members.role} = ${Role.OWNER} THEN 0 ELSE 1 END`, asc(members.createdAt), asc(members.id));
    const contacts = await userContacts(
      this.db.orm,
      memberRows.map((m) => m.userId),
    );
    const invitationRows = await this.db.orm
      .select(pendingInvitationColumns)
      .from(inv)
      .where(and(orgScope(ctx)(inv), isNull(inv.acceptedAt), isNull(inv.revokedAt)))
      .orderBy(desc(inv.createdAt), desc(inv.id));
    return {
      members: memberRows.map((m) => ({
        id: m.id,
        userId: m.userId,
        role: m.role,
        email: contacts.get(m.userId)?.email ?? '',
        phone: contacts.get(m.userId)?.phone ?? null,
        name: contacts.get(m.userId)?.name ?? '',
        joinedAt: m.createdAt.toISOString(),
      })),
      invitations: invitationRows.map(toInvitation),
    };
  }

  /**
   * Mời `email` (đã chuẩn hóa) làm Admin: một transaction gồm kiểm giới hạn 24 giờ, kiểm "đã là thành viên", thu hồi
   * lời mời còn treo của cùng email, tạo lời mời (hạn 7 ngày, chưa có token), audit, và enqueue job gửi email.
   */
  async invite(ctx: AccessContext, email: string): Promise<OrganizationInvitation> {
    // pg-boss đã start và queue đã có (ngoài transaction): `boss.send` cần cả hai.
    await this.queues.ready();
    return this.db.transaction(async (tx) => {
      // Khóa dòng BTC: lời mời của cùng BTC chạy tuần tự, nên giới hạn 24 giờ và "mời lại thì thu hồi" không đua nhau.
      // `FOR NO KEY UPDATE` (không phải `FOR UPDATE`): vẫn loại nhau giữa các lần mời, nhưng không xung đột với khóa
      // `KEY SHARE` mà kiểm khóa ngoại lấy khi `registerInvited` chèn `members`. Nếu không, đăng ký (đang giữ dòng lời mời,
      // chờ dòng BTC) và lần mời lại (đang giữ dòng BTC, chờ dòng lời mời để thu hồi) chờ nhau → deadlock.
      const [org] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(orgScope(ctx)({ organizationId: organizations.id }))
        .for('no key update');
      if (!org) throw new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');

      const [recent] = await tx
        .select({ n: count() })
        .from(inv)
        .where(and(orgScope(ctx)(inv), gt(inv.createdAt, sql`now() - interval '24 hours'`)));
      if ((recent?.n ?? 0) >= ORGANIZATION_INVITATION_DAILY_LIMIT) {
        throw new AppError(
          ErrorCode.INVITATION_LIMIT_REACHED,
          `Mỗi BTC gửi tối đa ${ORGANIZATION_INVITATION_DAILY_LIMIT} lời mời trong 24 giờ. Vui lòng thử lại sau.`,
        );
      }

      const userId = await findUserIdByEmail(tx, email);
      if (userId && (await this.isMember(tx, ctx.organizationId, userId))) throw alreadyMember();

      const revoked = await tx
        .update(inv)
        .set({ revokedAt: sql`now()` })
        .where(and(orgScope(ctx)(inv), eq(inv.email, email), isNull(inv.acceptedAt), isNull(inv.revokedAt)))
        .returning({ id: inv.id });
      for (const { id } of revoked) {
        await audit.record(tx, {
          actorUserId: ctx.userId,
          organizationId: ctx.organizationId,
          action: 'member.invitation_revoked',
          target: { type: 'organization_invitation', id },
        });
      }

      // Kiểm lại sau khi thu hồi: `FOR NO KEY UPDATE` cho phép `registerInvited` commit dòng `members` trong lúc UPDATE ở
      // trên chờ dòng lời mời; lần kiểm đầu khi ấy chưa thấy thành viên mới, và sẽ gửi lời mời cho người vừa tham gia.
      const joinedId = await findUserIdByEmail(tx, email);
      if (joinedId && (await this.isMember(tx, ctx.organizationId, joinedId))) throw alreadyMember();

      const [created] = await tx
        .insert(inv)
        .values({
          organizationId: ctx.organizationId,
          email,
          expiresAt: sql`now() + make_interval(days => ${ORGANIZATION_INVITATION_TTL_DAYS})`,
          invitedBy: ctx.userId,
        })
        .returning(pendingInvitationColumns);
      if (!created) throw new Error('INSERT organization_invitations không trả về dòng nào');
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: 'member.invited',
        target: { type: 'organization_invitation', id: created.id },
      });
      await enqueueAdminInvitation(this.boss, tx, created.id);
      return toInvitation(created);
    });
  }

  /** Thu hồi lời mời còn treo của BTC. Id lạ, đã nhận hoặc đã thu hồi → 404. */
  async revokeInvitation(ctx: AccessContext, invitationId: string): Promise<void> {
    if (!UUID.test(invitationId)) throw invitationNotFound();
    await this.db.transaction(async (tx) => {
      const [revoked] = await tx
        .update(inv)
        .set({ revokedAt: sql`now()` })
        .where(and(orgScope(ctx)(inv), eq(inv.id, invitationId), isNull(inv.acceptedAt), isNull(inv.revokedAt)))
        .returning({ id: inv.id });
      if (!revoked) throw invitationNotFound();
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: 'member.invitation_revoked',
        target: { type: 'organization_invitation', id: revoked.id },
      });
    });
  }

  /**
   * Chuyển quyền Owner cho Admin `memberId` (Story 2.14). Một transaction: khóa dòng BTC → tiêu lần xác nhận lại
   * (`REAUTH_REQUIRED`) → hạ Owner đang gọi thành `admin` (không còn là Owner, vd. lần gửi song song đã chuyển xong →
   * `FORBIDDEN_ROLE`) → nâng Admin được chọn thành `owner` (id sai định dạng, lạ, của BTC khác, không phải Admin → 404)
   * → audit → enqueue email. Hạ trước rồi nâng sau vì unique index "mỗi BTC một Owner" không deferrable. Lỗi bất kỳ
   * → rollback, lần xác nhận còn dùng được. `AccessResolver` không cache vai nên request kế tiếp thấy vai mới.
   */
  async transferOwnership(ctx: AccessContext, memberId: string, reauth: ReauthProof): Promise<void> {
    // Id sai định dạng: 404 trước khi mở transaction (không tiêu lần xác nhận).
    if (!UUID.test(memberId)) throw memberNotFound();
    // pg-boss đã start và queue đã có (ngoài transaction): `boss.send` cần cả hai.
    await this.ownershipQueues.ready();
    await this.db.transaction(async (tx) => {
      await lockOrganization(tx, ctx);
      await consumeReauth(tx, { userId: ctx.userId, ...reauth });
      const [demoted] = await tx
        .update(members)
        .set({ role: Role.ADMIN })
        .where(and(orgScope(ctx)(members), eq(members.userId, ctx.userId), eq(members.role, Role.OWNER)))
        .returning({ userId: members.userId });
      if (!demoted) throw new AppError(ErrorCode.FORBIDDEN_ROLE, 'Chỉ Owner mới chuyển được quyền Owner.');
      const [promoted] = await tx
        .update(members)
        .set({ role: Role.OWNER })
        .where(
          and(
            orgScope(ctx)(members),
            eq(members.id, memberId),
            eq(members.role, Role.ADMIN),
            // Dòng của chính Owner vừa bị hạ cũng khớp `role='admin'`: loại riêng.
            ne(members.userId, ctx.userId),
          ),
        )
        .returning({ userId: members.userId });
      if (!promoted) throw memberNotFound();
      await audit.record(tx, {
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        action: 'member.ownership_transferred',
        target: { type: 'user', id: promoted.userId },
        changedFields: ['role'],
      });
      await enqueueOwnershipTransferred(this.boss, tx, {
        organizationId: ctx.organizationId,
        previousOwnerUserId: ctx.userId,
        newOwnerUserId: promoted.userId,
      });
    });
  }

  /** Xem trước lời mời (route công khai): còn dùng được thì trả tên BTC và email lời mời đã che, không thì lỗi nêu lý do. */
  async preview(token: string): Promise<InvitationPreview> {
    const [row] = await this.db.orm
      .select({
        organizationName: organizations.name,
        email: inv.email,
        acceptedAt: inv.acceptedAt,
        revokedAt: inv.revokedAt,
        expired: sql<boolean>`${inv.expiresAt} <= now()`,
      })
      .from(inv)
      .innerJoin(organizations, eq(organizations.id, inv.organizationId))
      .where(eq(inv.tokenHash, hashInvitationToken(token)));
    if (!row || row.revokedAt) throw invitationInvalid();
    if (row.acceptedAt) throw invitationUsed();
    if (row.expired) throw invitationExpired();
    return { organizationName: row.organizationName, maskedEmail: maskEmail(row.email) };
  }

  /**
   * Nhận lời mời bằng tài khoản đang đăng nhập (`acceptInvitationWithin` trong một transaction riêng).
   */
  accept(user: SessionUser, token: string): Promise<AcceptedInvitation> {
    return this.db.transaction((tx) => acceptInvitationWithin(tx, user, token));
  }

  private isMember(tx: Tx, organizationId: string, userId: string): Promise<boolean> {
    return isMemberOf(tx, organizationId, userId);
  }
}

/** Lời mời tìm theo token ở trạng thái chưa dùng: lỗi nêu đúng lý do. Khóa dòng (`FOR UPDATE`) cho tới hết `tx`. */
async function lockPendingInvitation(tx: Tx, tokenHash: string): Promise<{ email: string }> {
  const [row] = await tx
    .select({
      email: inv.email,
      acceptedAt: inv.acceptedAt,
      revokedAt: inv.revokedAt,
      expired: sql<boolean>`${inv.expiresAt} <= now()`,
    })
    .from(inv)
    .where(eq(inv.tokenHash, tokenHash))
    .for('update');
  if (!row || row.revokedAt) throw invitationInvalid();
  if (row.acceptedAt) throw invitationUsed();
  if (row.expired) throw invitationExpired();
  return { email: row.email };
}

/**
 * Email của lời mời Admin còn dùng được, tra theo token (đăng ký người được mời, spec 6.4: email lấy từ lời mời, không từ
 * người dùng). Sai, bị thu hồi, đã dùng, hết hạn → lỗi lời mời như xem trước. Gọi trong transaction của người gọi.
 */
export async function invitedEmailOf(tx: Tx, token: string): Promise<string> {
  return (await lockPendingInvitation(tx, hashInvitationToken(token))).email;
}

/**
 * Nhận lời mời Admin cho `user` trong `tx` của người gọi: đánh dấu đã dùng bằng compare-and-set (còn treo, chưa hết hạn,
 * đúng email) và tạo thành viên `admin` trong cùng `tx`, kèm audit. Hai lần nhận cùng lúc chỉ một lần thắng CAS; lần kia
 * (và mọi lần nhận lại sau đó của cùng người, khi vẫn còn là thành viên) trả cùng kết quả thành công.
 *
 * Tài khoản KHÔNG email (đăng ký chỉ bằng số điện thoại; `user.email` là địa chỉ nội bộ) nhận lời mời còn treo thì email
 * của lời mời được gắn vào tài khoản trước (`attachEmail`: token chứng minh quyền sở hữu email), rồi nhận như thường.
 * Email đó đã thuộc dòng khác (tài khoản hay dòng người mua) → `EMAIL_IN_USE`, không gì đổi (cả transaction rollback).
 */
export async function acceptInvitationWithin(tx: Tx, user: SessionUser, token: string): Promise<AcceptedInvitation> {
  const tokenHash = hashInvitationToken(token);
  let email = user.email.toLowerCase();
  if (realEmailOf(email) === null) {
    const pending = await lockPendingInvitationOrNull(tx, tokenHash);
    if (pending) {
      await attachEmail(tx, user.id, pending.email);
      email = pending.email;
    }
  }
  const [claimed] = await tx
    .update(inv)
    .set({ acceptedAt: sql`now()`, acceptedBy: user.id })
    .where(
      and(
        eq(inv.tokenHash, tokenHash),
        isNull(inv.acceptedAt),
        isNull(inv.revokedAt),
        gt(inv.expiresAt, sql`now()`),
        eq(inv.email, email),
      ),
    )
    .returning({ organizationId: inv.organizationId });

  if (claimed) {
    const joined = await tx
      .insert(members)
      .values({ organizationId: claimed.organizationId, userId: user.id, role: Role.ADMIN })
      .onConflictDoNothing()
      .returning({ id: members.id });
    // Đã là thành viên (vd. Owner nhận lời mời gửi tới chính mình): rollback, lời mời vẫn còn treo.
    if (joined.length === 0) throw new AppError(ErrorCode.ALREADY_A_MEMBER, 'Bạn đã là thành viên của BTC này.');
    await audit.record(tx, {
      actorUserId: user.id,
      organizationId: claimed.organizationId,
      action: 'member.joined',
      target: { type: 'user', id: user.id },
      changedFields: ['role'],
    });
    return acceptedOf(tx, claimed.organizationId);
  }

  // CAS không khớp: tìm lý do. `FOR UPDATE` chờ một lần nhận song song (nếu có) commit rồi mới đọc.
  const [row] = await tx
    .select({
      organizationId: inv.organizationId,
      email: inv.email,
      acceptedBy: inv.acceptedBy,
      revokedAt: inv.revokedAt,
      expired: sql<boolean>`${inv.expiresAt} <= now()`,
    })
    .from(inv)
    .where(eq(inv.tokenHash, tokenHash))
    .for('update');
  if (!row || row.revokedAt) throw invitationInvalid();
  if (row.acceptedBy !== null) {
    if (row.acceptedBy === user.id && (await isMemberOf(tx, row.organizationId, user.id))) {
      return acceptedOf(tx, row.organizationId);
    }
    throw invitationUsed();
  }
  if (row.expired) throw invitationExpired();
  if (row.email !== email) {
    const details: InvitationEmailMismatchDetails = { maskedEmail: maskEmail(row.email) };
    throw new AppError(ErrorCode.INVITATION_EMAIL_MISMATCH, 'Lời mời này gửi tới một email khác.', { details });
  }
  throw invitationInvalid();
}

/** Như `lockPendingInvitation` nhưng trả `null` thay vì ném khi lời mời không còn dùng được (để đường lỗi sẵn có nêu lý do). */
async function lockPendingInvitationOrNull(tx: Tx, tokenHash: string): Promise<{ email: string } | null> {
  const [row] = await tx
    .select({ email: inv.email })
    .from(inv)
    .where(
      and(eq(inv.tokenHash, tokenHash), isNull(inv.acceptedAt), isNull(inv.revokedAt), gt(inv.expiresAt, sql`now()`)),
    )
    .for('update');
  return row ?? null;
}

async function isMemberOf(tx: Tx, organizationId: string, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: members.id })
    .from(members)
    .where(and(orgScope({ organizationId })(members), eq(members.userId, userId)));
  return row !== undefined;
}

async function acceptedOf(tx: Tx, organizationId: string): Promise<AcceptedInvitation> {
  const [org] = await tx
    .select({ name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  if (!org) throw invitationInvalid();
  return { organizationId, organizationName: org.name, role: Role.ADMIN };
}
