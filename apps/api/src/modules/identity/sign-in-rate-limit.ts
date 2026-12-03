import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type SignInLockedDetails } from '@tickee/contracts';
import { and, count, eq, gt, inArray, sql } from 'drizzle-orm';
import { DATABASE, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf } from '../../platform/rate-limit/index.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { realEmailOf } from './internal-email.js';
import { signInAttempts, signInLocks, users } from './schema.js';

/** Giới hạn đăng nhập bằng mật khẩu (spec 6.7), cùng một cửa sổ 15 phút. */
export const SIGN_IN_LIMITS = {
  windowSeconds: 15 * 60,
  /** Lượt thử (đúng hay sai) liên tiếp cho một `identifier` tới khi khóa `identifier` đó. */
  perIdentifier: 5,
  /** Lượt thử sai từ một IP trong cửa sổ tới khi chặn IP đó. */
  perIp: 30,
} as const;

/** Khóa HMAC của bộ đếm đăng nhập, tách miền theo nhãn (cùng gốc `BETTER_AUTH_SECRET`). */
const signInHmacKey = (secret: string): Buffer => hmacKeyOf(secret, 'identity.sign-in-attempts');

/** Khóa bộ đếm theo `identifier` đã chuẩn hóa (`parseSignInIdentifier`): `email:<email>` hoặc `phone:<số>`. */
export const signInLimiterKey = (kind: 'email' | 'phone', value: string): string => `${kind}:${value}`;

/**
 * Xóa bộ đếm đăng nhập của một tài khoản theo email THẬT và số điện thoại của nó (`null` thì bỏ qua), trong `tx` của
 * người gọi. Đặt lại mật khẩu (API và CLI) gọi hàm này để người tự khóa mình xong đăng nhập được ngay. Chỉ xóa bộ đếm
 * theo `identifier`, không đụng bộ đếm theo IP (không thuộc về tài khoản nào).
 */
export async function clearSignInLockouts(
  db: DbExecutor,
  secret: string,
  subject: { email: string | null; phone: string | null },
): Promise<number> {
  const key = signInHmacKey(secret);
  const hmacs: string[] = [];
  if (subject.email) hmacs.push(hmacHex(key, `identifier:${signInLimiterKey('email', subject.email.trim().toLowerCase())}`));
  if (subject.phone) hmacs.push(hmacHex(key, `identifier:${signInLimiterKey('phone', subject.phone)}`));
  if (hmacs.length === 0) return 0;
  await db.delete(signInAttempts).where(inArray(signInAttempts.identifierHmac, hmacs));
  const removed = await db.delete(signInLocks).where(inArray(signInLocks.keyHmac, hmacs)).returning({ key: signInLocks.keyHmac });
  return removed.length;
}

/** Như `clearSignInLockouts`, đọc email thật và số điện thoại từ dòng `users` của `userId` (cho CLI). Trả số dòng khóa đã xóa. */
export async function clearSignInLockoutsOfUser(db: DbExecutor, secret: string, userId: string): Promise<number> {
  const [row] = await db.select({ email: users.email, phone: users.phone }).from(users).where(eq(users.id, userId));
  return row ? clearSignInLockouts(db, secret, { email: realEmailOf(row.email), phone: row.phone }) : 0;
}

/**
 * Bộ đếm đăng nhập bằng mật khẩu trong Postgres, theo mẫu `OtpRateLimiter`: chỉ lưu HMAC của `identifier` (đã chuẩn
 * hóa) và của IP. Mỗi lượt thử được GHI TRƯỚC khi kiểm mật khẩu (dưới khóa advisory), nên một loạt request song song
 * không đoán được nhiều hơn giới hạn; đăng nhập đúng thì xóa các dòng của `identifier`. `identifier` không tồn tại
 * cũng được đếm và khóa như thật, để phản hồi không lộ tài khoản nào có thật.
 */
@Injectable()
export class SignInRateLimiter {
  private readonly key: Buffer;
  private readonly secret: string;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
  ) {
    this.secret = config.BETTER_AUTH_SECRET;
    this.key = signInHmacKey(config.BETTER_AUTH_SECRET);
  }

  identifierHmac(normalizedIdentifier: string): string {
    return hmacHex(this.key, `identifier:${normalizedIdentifier}`);
  }

  ipHmac(ip: string): string {
    return hmacHex(this.key, `ip:${ip}`);
  }

  /**
   * Kiểm khóa rồi ghi một lượt thử. Đang khóa (theo `identifier` hoặc IP) → `SIGN_IN_LOCKED` kèm `retryAfterSeconds`
   * và không ghi thêm. Lượt thử này làm `identifier` chạm ngưỡng thì chưa khóa chính nó: lượt kế tiếp mới bị chặn.
   */
  async reserve(input: { identifier: string; ip: string }): Promise<void> {
    const identifierHmac = this.identifierHmac(input.identifier);
    const ipHmac = this.ipHmac(input.ip);
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `sign-in:${identifierHmac}`);
      await advisoryLock(tx, `sign-in-ip:${ipHmac}`);
      const retryAfter = await this.retryAfter(tx, identifierHmac, ipHmac);
      if (retryAfter !== null) throw signInLocked(retryAfter);
      await tx.insert(signInAttempts).values({ identifierHmac, ipHmac });
      // Lượt này làm `identifier` (hoặc IP) đủ ngưỡng: ghi khóa 15 phút tính từ lượt này. Không viết lại `created_at`
      // của các lượt thử (hai UPDATE chéo từng deadlock, và làm mới cửa sổ của identifier khác cùng IP).
      for (const [keyHmac, match, limit] of [
        [identifierHmac, eq(signInAttempts.identifierHmac, identifierHmac), SIGN_IN_LIMITS.perIdentifier],
        [ipHmac, eq(signInAttempts.ipHmac, ipHmac), SIGN_IN_LIMITS.perIp],
      ] as const) {
        const [row] = await tx
          .select({ n: count() })
          .from(signInAttempts)
          .where(and(match, gt(signInAttempts.createdAt, sql`now() - make_interval(secs => ${SIGN_IN_LIMITS.windowSeconds})`)));
        if ((row?.n ?? 0) < limit) continue;
        const lockedUntil = sql`now() + make_interval(secs => ${SIGN_IN_LIMITS.windowSeconds})`;
        await tx
          .insert(signInLocks)
          .values({ keyHmac, lockedUntil })
          .onConflictDoUpdate({ target: signInLocks.keyHmac, set: { lockedUntil } });
      }
    });
  }

  /**
   * Sau một lượt sai: lượt này đưa `identifier` (hoặc IP) tới ngưỡng thì trả `SIGN_IN_LOCKED` thay cho lỗi sai thông tin,
   * còn không trả `null`.
   */
  async lockedAfterFailure(input: { identifier: string; ip: string }): Promise<AppError | null> {
    const identifierHmac = this.identifierHmac(input.identifier);
    const ipHmac = this.ipHmac(input.ip);
    const retryAfter = await this.db.transaction((tx) => this.retryAfter(tx, identifierHmac, ipHmac));
    return retryAfter === null ? null : signInLocked(retryAfter);
  }

  /**
   * Đăng nhập đúng: xóa bộ đếm và khóa của `identifier`. Lượt đúng này đã được `reserve` ghi trước khi kiểm mật khẩu, nên
   * nó có thể vừa đưa IP chạm ngưỡng và ghi khóa IP; ngưỡng IP chỉ tính lượt SAI, nên đếm lại sau khi xóa và gỡ khóa IP
   * nếu còn dưới ngưỡng. Cùng thứ tự khóa advisory với `reserve` (`identifier` rồi IP).
   */
  async clear(input: { identifier: string; ip: string }): Promise<void> {
    const identifierHmac = this.identifierHmac(input.identifier);
    const ipHmac = this.ipHmac(input.ip);
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `sign-in:${identifierHmac}`);
      await advisoryLock(tx, `sign-in-ip:${ipHmac}`);
      await tx.delete(signInAttempts).where(eq(signInAttempts.identifierHmac, identifierHmac));
      await tx.delete(signInLocks).where(eq(signInLocks.keyHmac, identifierHmac));
      const [row] = await tx
        .select({ n: count() })
        .from(signInAttempts)
        .where(
          and(
            eq(signInAttempts.ipHmac, ipHmac),
            gt(signInAttempts.createdAt, sql`now() - make_interval(secs => ${SIGN_IN_LIMITS.windowSeconds})`),
          ),
        );
      if ((row?.n ?? 0) < SIGN_IN_LIMITS.perIp) await tx.delete(signInLocks).where(eq(signInLocks.keyHmac, ipHmac));
    });
  }

  /** Xóa bộ đếm theo `identifier` của một tài khoản trong `tx` (xem `clearSignInLockouts`). */
  async clearAccount(tx: Tx, subject: { email: string | null; phone: string | null }): Promise<void> {
    await clearSignInLockouts(tx, this.secret, subject);
  }

  /** Số giây còn phải chờ theo khóa dài nhất đang hiệu lực (theo `identifier` hoặc IP), tối thiểu 1; không khóa → `null`. */
  private async retryAfter(tx: Tx, identifierHmac: string, ipHmac: string): Promise<number | null> {
    const [row] = await tx
      .select({ seconds: sql<number>`ceil(extract(epoch FROM max(${signInLocks.lockedUntil}) - now()))::int` })
      .from(signInLocks)
      .where(and(inArray(signInLocks.keyHmac, [identifierHmac, ipHmac]), gt(signInLocks.lockedUntil, sql`now()`)));
    return row?.seconds == null ? null : Math.max(1, row.seconds);
  }
}

function signInLocked(retryAfterSeconds: number): AppError {
  const details: SignInLockedDetails = { retryAfterSeconds };
  return new AppError(ErrorCode.SIGN_IN_LOCKED, 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.', { details });
}
