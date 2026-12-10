import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import {
  ErrorCode,
  REAUTH_TTL_SECONDS,
  ReauthMethod,
  type ReauthGrant,
  type ReauthRequiredDetails,
  type ReauthScope,
} from '@tickee/contracts';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { DATABASE, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { verifyPassword } from './accounts.js';
import type { Auth, AuthSession } from './auth.js';
import { ReauthRateLimiter } from './reauth-rate-limit.js';
import { reauthGrants, sessions } from './schema.js';

/*
 * Xác nhận lại trước thao tác nhạy cảm (Story 2.13): đổi tài khoản nhận tiền mặc định, hủy liên kết tài khoản nhận
 * tiền, đổi key Tingee (2.13-b), chuyển quyền Owner (2.14). Người dùng nhập lại mật khẩu (sai 5 lần liên tiếp thì khóa
 * 15 phút, `ReauthRateLimiter`). Đúng → một lần xác nhận gắn user + session, hết hạn sau
 * `REAUTH_TTL_SECONDS`, dùng một lần. Thao tác nhạy cảm tiêu lần xác nhận bằng `consumeReauth` trong chính transaction
 * của nó (thao tác lỗi thì rollback, lần xác nhận còn dùng được); bước đầu của thao tác nhiều bước chỉ kiểm bằng
 * `assertReauth` (không tiêu).
 */

/** Token: 256 bit ngẫu nhiên; DB chỉ giữ SHA-256 (đủ entropy nên không cần khóa bí mật). */
const TOKEN_BYTES = 32;

const hashReauthToken = (token: string): string => createHash('sha256').update(token, 'utf8').digest('hex');

/** 403 `REAUTH_REQUIRED`; cách xác nhận lại luôn là nhập mật khẩu. */
function reauthRequired(): AppError {
  const details: ReauthRequiredDetails = { method: ReauthMethod.PASSWORD };
  return new AppError(ErrorCode.REAUTH_REQUIRED, 'Bạn cần xác nhận lại để tiếp tục.', { details });
}

const sessionGone = () => new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');

/**
 * Kiểm mật khẩu hiện tại của user dưới khóa `REAUTH_*` (dùng chung cho xác nhận lại và đổi mật khẩu): ghi lượt thử trước,
 * sai → `INVALID_CREDENTIALS` (hoặc `REAUTH_LOCKED` khi lượt này chạm ngưỡng), đúng → xóa bộ đếm. Chỉ thông báo chung,
 * không nói gì thêm về tài khoản.
 */
export async function verifyOwnPassword(
  deps: { auth: Auth; limiter: ReauthRateLimiter; db: Database },
  userId: string,
  password: string,
): Promise<void> {
  await deps.limiter.reserve(userId);
  if (!(await verifyPassword(deps.db.orm, deps.auth, userId, password))) {
    throw (await deps.limiter.lockedAfterFailure(userId)) ?? new AppError(ErrorCode.INVALID_CREDENTIALS, 'Mật khẩu chưa đúng.');
  }
  await deps.limiter.clear(userId);
}

/** Bằng chứng xác nhận lại mà controller của thao tác nhạy cảm đọc từ request. */
export interface ReauthProof {
  /** `sessions.id` của session đang gọi. */
  sessionId: string;
  /** Giá trị header `REAUTH_HEADER` (thiếu → `undefined`). */
  token: string | null | undefined;
}

/** Request đã qua `SessionGuard` (route không công khai nên luôn có session). */
export type SessionRequest = { session: { session: { id: string } } };

/** Lần xác nhận lại mà request mang theo (header `REAUTH_HEADER`) cho đúng session đang gọi; dùng ở controller. */
export const reauthProof = (req: SessionRequest, token: string | undefined): ReauthProof => ({
  sessionId: req.session.session.id,
  token,
});

/**
 * Điều kiện của một lần xác nhận dùng một lần còn dùng được: `token` của đúng user và session, không phải grant nhóm
 * (`scope` NULL), chưa dùng, chưa hết hạn.
 */
const usableGrant = (token: string, input: { userId: string } & ReauthProof) =>
  and(
    eq(reauthGrants.tokenHash, hashReauthToken(token)),
    eq(reauthGrants.userId, input.userId),
    eq(reauthGrants.sessionId, input.sessionId),
    isNull(reauthGrants.scope),
    isNull(reauthGrants.usedAt),
    gt(reauthGrants.expiresAt, sql`now()`),
  );

/**
 * Tiêu một lần xác nhận lại trong `tx` của thao tác nhạy cảm (gọi sau khi đã kiểm quyền và khóa dòng cần khóa): token
 * phải của đúng user và session, chưa dùng, chưa hết hạn. Đúng → đánh dấu đã dùng (rollback `tx` thì lần xác nhận còn
 * dùng được); không có lần xác nhận nào như vậy → 403 `REAUTH_REQUIRED` kèm `method`.
 * Hai request cùng token: request sau chờ khóa dòng của request trước rồi thấy `used_at` đã có → `REAUTH_REQUIRED`.
 */
export async function consumeReauth(tx: Tx, input: { userId: string } & ReauthProof): Promise<void> {
  const token = input.token?.trim();
  if (token) {
    const [used] = await tx
      .update(reauthGrants)
      .set({ usedAt: sql`now()` })
      .where(usableGrant(token, input))
      .returning({ id: reauthGrants.id });
    if (used) return;
  }
  throw reauthRequired();
}

/**
 * Kiểm (không tiêu) lần xác nhận lại cho bước đầu của một thao tác nhạy cảm nhiều bước (đổi key Tingee: mở form, xem
 * trước key mới), cùng điều kiện với `consumeReauth`: còn dùng được → không làm gì; không → 403 `REAUTH_REQUIRED` kèm
 * `method`. Bước ghi cuối cùng vẫn phải `consumeReauth` trong transaction của nó.
 */
export async function assertReauth(db: DbExecutor, input: { userId: string } & ReauthProof): Promise<void> {
  const token = input.token?.trim();
  if (token) {
    const [grant] = await db.select({ id: reauthGrants.id }).from(reauthGrants).where(usableGrant(token, input));
    if (grant) return;
  }
  throw reauthRequired();
}

/**
 * Kiểm grant nhóm `scope` (Story 11.2, AD-26) trong `tx` của thao tác nhóm: token của đúng user và session, đúng `scope`,
 * chưa hết hạn. KHÔNG đặt `used_at`: một grant nhóm dùng được cho mọi thao tác của nhóm tới `expires_at` (ngoại lệ có chủ
 * đích của luật dùng một lần); xóa session (đăng xuất) thì grant mất theo. Không có → 403 `REAUTH_REQUIRED` kèm `method`.
 * Grant dùng một lần (`scope` NULL) không qua được đây, và grant nhóm không qua được `consumeReauth`/`assertReauth`.
 */
export async function assertReauthGroup(
  db: DbExecutor,
  input: { userId: string; scope: ReauthScope } & ReauthProof,
): Promise<void> {
  const token = input.token?.trim();
  if (token) {
    const [grant] = await db
      .select({ id: reauthGrants.id })
      .from(reauthGrants)
      .where(
        and(
          eq(reauthGrants.tokenHash, hashReauthToken(token)),
          eq(reauthGrants.userId, input.userId),
          eq(reauthGrants.sessionId, input.sessionId),
          eq(reauthGrants.scope, input.scope),
          gt(reauthGrants.expiresAt, sql`now()`),
        ),
      );
    if (grant) return;
  }
  throw reauthRequired();
}

/**
 * `POST /v1/identity/reauth`: nhập mật khẩu hiện tại. Sai quá `REAUTH_MAX_FAILURES` lần liên tiếp → khóa tài khoản
 * `REAUTH_LOCK_SECONDS` (`ReauthRateLimiter`, dùng chung với đổi mật khẩu).
 */
@Injectable()
export class ReauthService {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService<Auth>,
    @Inject(ReauthRateLimiter) private readonly limiter: ReauthRateLimiter,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  /**
   * Xác nhận lại bằng mật khẩu. Đúng → lần xác nhận mới cho session hiện tại. Đang khóa → `REAUTH_LOCKED` (kể cả khi
   * mật khẩu đúng); sai → `INVALID_CREDENTIALS`, lần sai thứ `REAUTH_MAX_FAILURES` trả `REAUTH_LOCKED`. Mật khẩu nhập
   * không áp quy tắc `Password` (chỉ mật khẩu MỚI phải đạt). Bộ đếm sai dùng chung cho mọi `scope`.
   */
  async confirm(session: AuthSession, password: string, scope: ReauthScope | null = null): Promise<ReauthGrant> {
    await verifyOwnPassword({ auth: this.auth.instance, limiter: this.limiter, db: this.db }, session.user.id, password);
    return this.db.transaction((tx) => this.issueGrant(tx, session.user.id, session.session.token, scope));
  }

  /**
   * Cấp lần xác nhận cho session `sessionToken` của user (session không còn → `UNAUTHENTICATED`): `scope` NULL = dùng một
   * lần; có `scope` = grant nhóm.
   */
  private async issueGrant(tx: Tx, userId: string, sessionToken: string, scope: ReauthScope | null): Promise<ReauthGrant> {
    const [current] = await tx
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.token, sessionToken), eq(sessions.userId, userId), gt(sessions.expiresAt, sql`now()`)));
    if (!current) throw sessionGone();
    const reauthToken = randomBytes(TOKEN_BYTES).toString('base64url');
    const [grant] = await tx
      .insert(reauthGrants)
      .values({
        userId,
        sessionId: current.id,
        tokenHash: hashReauthToken(reauthToken),
        scope,
        expiresAt: sql`now() + make_interval(secs => ${REAUTH_TTL_SECONDS})`,
      })
      .returning({ expiresAt: reauthGrants.expiresAt });
    if (!grant) throw new Error('INSERT reauth_grants không trả về dòng nào');
    return { reauthToken, expiresAt: grant.expiresAt.toISOString() };
  }
}
