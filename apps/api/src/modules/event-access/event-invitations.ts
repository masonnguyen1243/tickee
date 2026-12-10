import {
  ErrorCode,
  EVENT_INVITATION_DAILY_LIMIT,
  EVENT_INVITATION_TTL_DAYS,
  normalizeEventPermissions,
  toEventIso,
  type EventInvitation,
  type EventPermission,
} from '@tickee/contracts';
import { and, count, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { userContacts } from '../identity/index.js';
import { eventMemberRevoked, memberRowOf } from './event-members.js';
import { enqueueEventInvitation, resubmitEventInvitation } from './invitation-jobs.js';
import { hashCheckerInviteToken } from './invite-token.js';
import { eventInvitations } from './schema.js';

/*
 * Lời mời vào một Sự kiện qua email (Story 10.2, AD-30): bảng `event_invitations`. File này giữ phần đọc và ghi lời mời
 * mà `flows` dùng (mời, thu hồi lời mời, xem trước, nhận). Đọc theo BTC qua `orgScope`, trừ ngoại lệ có chủ ý: tra theo
 * hash token trên mọi BTC (người mở link chưa thuộc BTC nào; token 128 bit là khóa tra). Token chỉ vào đây để băm:
 * không trả ra, không log, không vào audit. Email của lời mời không vào audit hay log.
 */

const ei = eventInvitations;

type Scope = Pick<AccessContext, 'organizationId'>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lời mời đang chờ: chưa nhận, chưa thu hồi (kể cả đã quá hạn). */
const pending = and(isNull(ei.acceptedAt), isNull(ei.revokedAt));

/** Lời mời còn hiệu lực: đang chờ và đồng hồ DB còn trước `expires_at`. */
const usable = sql<boolean>`(${ei.acceptedAt} IS NULL AND ${ei.revokedAt} IS NULL AND ${ei.expiresAt} > now())`;

/** Cột `permissions` (text[]) đọc ra là quyền cấp Sự kiện: CHECK của bảng bảo đảm giá trị. */
const permissionsOf = (row: { permissions: string[] }): EventPermission[] => row.permissions as EventPermission[];

/**
 * Mọi lỗi về link (sai, sai dạng, hết hạn, đã nhận, đã thu hồi, Sự kiện không còn): một mã, một câu, không dữ liệu.
 */
export const eventInvitationInvalid = () =>
  new AppError(
    ErrorCode.EVENT_INVITATION_INVALID,
    'Lời mời đã hết hạn. Liên hệ người mời để nhận lời mời mới.',
  );

const invitationNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy lời mời.');

/** "Gửi lại" một lời mời mà email đã gửi (Story 10.5-c): cùng câu cho lời mời Sự kiện và lời mời chuyển quyền Owner. */
const invitationEmailAlreadySent = () =>
  new AppError(ErrorCode.INVITATION_EMAIL_ALREADY_SENT, 'Email mời đã được gửi. Tải lại trang để xem trạng thái mới.');

const toInvitation = (row: {
  id: string;
  email: string;
  permissions: string[];
  expiresAt: Date;
  createdAt: Date;
  emailSentAt: Date | null;
}): EventInvitation => ({
  id: row.id,
  email: row.email,
  permissions: permissionsOf(row),
  expiresAt: toEventIso(row.expiresAt),
  createdAt: toEventIso(row.createdAt),
  emailSentAt: row.emailSentAt ? toEventIso(row.emailSentAt) : null,
});

const invitationColumns = {
  id: ei.id,
  email: ei.email,
  permissions: ei.permissions,
  expiresAt: ei.expiresAt,
  createdAt: ei.createdAt,
  emailSentAt: ei.emailSentAt,
};

export interface CreateEventInvitationInput {
  eventId: string;
  /** Đã chuẩn hóa chữ thường (`EmailAddress`). */
  email: string;
  permissions: readonly EventPermission[];
  /** Tên BTC lúc mời, đưa vào payload job (`event-access` không đọc `organizer`). */
  organizationName: string;
  /** Tài khoản đang giữ email đó (đọc ở `flows`), `null` khi chưa có tài khoản. */
  inviteeUserId: string | null;
}

/**
 * Tạo lời mời trong `tx` của bên gọi (`flows.inviteEventMember`, đã khóa dòng Sự kiện `FOR UPDATE` nên các lần mời của
 * cùng Sự kiện chạy tuần tự: hạn mức và "mời lại thì thu hồi" không đua nhau). Theo thứ tự:
 * 1. tài khoản của email đang có dòng `revoked` ở Sự kiện → `409 EVENT_MEMBER_REVOKED`;
 * 2. Sự kiện đã tạo `EVENT_INVITATION_DAILY_LIMIT` lời mời trong 24 giờ → `429 EVENT_INVITATION_LIMIT_REACHED`;
 * 3. thu hồi mọi lời mời đang chờ của cùng email (audit `event_invitation.revoked`);
 * 4. chèn lời mời hạn `now() + 7 ngày` (chưa có token), audit `event_member.invited` (không ghi email), enqueue job gửi
 *    email bằng chính `tx`. Bên gọi đã `EventInvitationQueues.ready()` trước transaction.
 */
export async function createEventInvitation(
  tx: Tx,
  boss: PgBoss,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  input: CreateEventInvitationInput,
): Promise<EventInvitation> {
  if (input.inviteeUserId) {
    const member = await memberRowOf(tx, ctx, input.eventId, input.inviteeUserId);
    if (member?.status === 'revoked') throw eventMemberRevoked();
  }

  const inEvent = and(orgScope(ctx)(ei), eq(ei.eventId, input.eventId));
  const [recent] = await tx
    .select({ n: count() })
    .from(ei)
    .where(and(inEvent, gt(ei.createdAt, sql`now() - interval '24 hours'`)));
  if ((recent?.n ?? 0) >= EVENT_INVITATION_DAILY_LIMIT) {
    throw new AppError(
      ErrorCode.EVENT_INVITATION_LIMIT_REACHED,
      `Mỗi Sự kiện gửi tối đa ${EVENT_INVITATION_DAILY_LIMIT} lời mời trong 24 giờ. Thử lại sau.`,
    );
  }

  await revokePendingEventInvitationsOf(tx, ctx, input.eventId, input.email);

  const [created] = await tx
    .insert(ei)
    .values({
      organizationId: ctx.organizationId,
      eventId: input.eventId,
      email: input.email,
      permissions: normalizeEventPermissions(input.permissions),
      expiresAt: sql`now() + make_interval(days => ${EVENT_INVITATION_TTL_DAYS})`,
      invitedBy: ctx.userId,
    })
    .returning(invitationColumns);
  if (!created) throw new Error('INSERT event_invitations không trả về dòng nào');
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'event_member.invited',
    target: { type: 'event_invitation', id: created.id },
    changedFields: ['permissions'],
  });
  await enqueueEventInvitation(boss, tx, { invitationId: created.id, organizationName: input.organizationName });
  return toInvitation(created);
}

/**
 * Thu hồi mọi lời mời đang chờ (chưa nhận, chưa thu hồi, kể cả đã quá hạn) của `email` ở Sự kiện `eventId`, trong `tx`
 * của bên gọi; mỗi lời mời một audit `event_invitation.revoked` (actor `ctx.userId`). Dùng khi mời lại cùng email, và khi
 * Owner sửa quyền hay thu hồi thành viên có email đó (`flows`): lời mời cũ không đưa lại quyền Owner vừa bỏ. `eventId`
 * `null`: mọi Sự kiện của BTC `ctx` (người có email đó vừa thành Owner, `flows.acceptOwnershipTransfer`, Story 10.5-a).
 * Trả id các lời mời vừa thu hồi.
 */
export async function revokePendingEventInvitationsOf(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  eventId: string | null,
  email: string,
): Promise<string[]> {
  const revoked = await tx
    .update(ei)
    .set({ revokedAt: sql`now()` })
    .where(and(orgScope(ctx)(ei), eventId === null ? undefined : eq(ei.eventId, eventId), eq(ei.email, email), pending))
    .returning({ id: ei.id });
  for (const { id } of revoked) {
    await audit.record(tx, {
      actorUserId: ctx.userId,
      organizationId: ctx.organizationId,
      action: 'event_invitation.revoked',
      target: { type: 'event_invitation', id },
    });
  }
  return revoked.map((row) => row.id);
}

/**
 * Như `revokePendingEventInvitationsOf`, cho email của tài khoản `userId` (so chữ thường): "Thu hồi" CTV ở tab Check-in
 * (`flows.setCheckerStatus`) gọi trong `tx` của nó, để lời mời cũ không dùng được sau "Khôi phục". Tài khoản không có email
 * (chỉ số điện thoại) hoặc không còn → không có gì để thu hồi.
 */
export async function revokePendingEventInvitationsOfUser(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  eventId: string,
  userId: string,
): Promise<string[]> {
  const email = (await userContacts(tx, [userId])).get(userId)?.email?.toLowerCase();
  if (!email) return [];
  return revokePendingEventInvitationsOf(tx, ctx, eventId, email);
}

/**
 * "Thu hồi lời mời" `invitationId` của Sự kiện `eventId` (bên gọi đã kiểm Sự kiện thuộc BTC), một lệnh CAS trên lời mời
 * đang chờ, kèm audit `event_invitation.revoked`. Đã thu hồi → xong, không ghi gì. `invitationId` sai dạng, lạ, của Sự
 * kiện khác, hoặc lời mời đã nhận → `404 NOT_FOUND`.
 */
export async function revokeEventInvitation(
  tx: Tx,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  eventId: string,
  invitationId: string,
): Promise<void> {
  if (!UUID.test(invitationId)) throw invitationNotFound();
  const target = and(orgScope(ctx)(ei), eq(ei.eventId, eventId), eq(ei.id, invitationId));
  const [revoked] = await tx
    .update(ei)
    .set({ revokedAt: sql`now()` })
    .where(and(target, pending))
    .returning({ id: ei.id });
  if (!revoked) {
    const [existing] = await tx.select({ revokedAt: ei.revokedAt }).from(ei).where(target);
    if (!existing || existing.revokedAt === null) throw invitationNotFound();
    return;
  }
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'event_invitation.revoked',
    target: { type: 'event_invitation', id: revoked.id },
  });
}

/**
 * "Gửi lại" email của lời mời `invitationId` ở Sự kiện `eventId` (Story 10.5-c; bên gọi đã kiểm Sự kiện thuộc BTC), trong
 * `tx` của bên gọi: khóa dòng lời mời còn hiệu lực `FOR UPDATE`, rồi gửi lại job bằng chính `tx`. Không tạo lời mời mới,
 * không đổi dòng lời mời, không tính vào hạn mức 24 giờ. Mỗi lời mời chỉ có tối đa một job gửi còn sống (queue policy
 * `exclusive`): không còn job sống → tạo job mới, audit `event_invitation.email_resent`; job cũ còn chờ thử lại → không
 * tạo job, không audit, job đó được kéo về chạy ngay; job đang chạy → không làm gì. Cả ba trường hợp bên gọi trả `204`.
 * - `invitationId` sai dạng, lạ, của Sự kiện hay BTC khác, hoặc lời mời đã nhận, đã thu hồi, hết hạn → `404 NOT_FOUND`;
 * - email đã gửi (`email_sent_at` có) → `409 INVITATION_EMAIL_ALREADY_SENT`: worker sinh token lúc gửi, nên gửi lại sẽ
 *   làm link trong email trước hết dùng.
 * Bên gọi đã `EventInvitationQueues.ready()` trước transaction.
 */
export async function resendEventInvitationEmail(
  tx: Tx,
  boss: PgBoss,
  ctx: Pick<AccessContext, 'organizationId' | 'userId'>,
  eventId: string,
  invitationId: string,
  organizationName: string,
): Promise<void> {
  if (!UUID.test(invitationId)) throw invitationNotFound();
  const [invitation] = await tx
    .select({ id: ei.id, emailSentAt: ei.emailSentAt })
    .from(ei)
    .where(and(orgScope(ctx)(ei), eq(ei.eventId, eventId), eq(ei.id, invitationId), usable))
    .for('update');
  if (!invitation) throw invitationNotFound();
  if (invitation.emailSentAt !== null) throw invitationEmailAlreadySent();
  const outcome = await resubmitEventInvitation(boss, tx, { invitationId: invitation.id, organizationName });
  if (outcome !== 'created') return;
  await audit.record(tx, {
    actorUserId: ctx.userId,
    organizationId: ctx.organizationId,
    action: 'event_invitation.email_resent',
    target: { type: 'event_invitation', id: invitation.id },
  });
}

/** Lời mời còn hiệu lực của Sự kiện `eventId` (BTC `scope`), mới nhất trước. Lời mời quá hạn không có. */
export async function pendingEventInvitationsOf(
  db: DbExecutor,
  scope: Scope,
  eventId: string,
): Promise<EventInvitation[]> {
  const rows = await db
    .select(invitationColumns)
    .from(ei)
    .where(and(orgScope(scope)(ei), eq(ei.eventId, eventId), usable))
    .orderBy(desc(ei.createdAt), desc(ei.id));
  return rows.map(toInvitation);
}

/** Lời mời tìm theo token (không token, không hash). `usable`: còn hiệu lực theo đồng hồ DB lúc đọc. */
export interface EventInvitationRef {
  id: string;
  organizationId: string;
  eventId: string;
  email: string;
  permissions: EventPermission[];
  invitedBy: string;
  usable: boolean;
}

/**
 * Lời mời khớp hash của `token`, kể cả đã hết hiệu lực (bên gọi xét `usable`); không có → `null`. Token sai dạng chỉ là
 * một token không khớp lời mời nào. `lock: 'update'` khóa dòng lời mời trong `tx` của bên gọi: hai lần nhận song song
 * của cùng link xếp hàng, lần sau thấy `usable = false`.
 */
export async function eventInvitationByToken(
  db: DbExecutor,
  token: string,
  options: { lock?: 'update' } = {},
): Promise<EventInvitationRef | null> {
  const query = db
    .select({
      id: ei.id,
      organizationId: ei.organizationId,
      eventId: ei.eventId,
      email: ei.email,
      permissions: ei.permissions,
      invitedBy: ei.invitedBy,
      usable,
    })
    .from(ei)
    .where(eq(ei.tokenHash, hashCheckerInviteToken(token)));
  const [row] = await (options.lock ? query.for(options.lock) : query);
  return row ? { ...row, permissions: permissionsOf(row) } : null;
}

/**
 * Đánh dấu lời mời `invitationId` đã nhận bởi `userId` (CAS trên lời mời còn hiệu lực), trong `tx` của bên gọi đã khóa
 * dòng lời mời. Không dòng nào đổi → `404 EVENT_INVITATION_INVALID` (cả transaction rollback).
 */
export async function markEventInvitationAccepted(tx: Tx, invitationId: string, userId: string): Promise<void> {
  const [accepted] = await tx
    .update(ei)
    .set({ acceptedAt: sql`now()`, acceptedBy: userId })
    .where(and(eq(ei.id, invitationId), usable))
    .returning({ id: ei.id });
  if (!accepted) throw eventInvitationInvalid();
}
