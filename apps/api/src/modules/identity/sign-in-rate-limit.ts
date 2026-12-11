import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, SignInLockScope, type SignInIdentifier, type SignInLockedDetails } from '@tickee/contracts';
import { and, count, eq, gt, inArray, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf } from '../../platform/rate-limit/index.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { realEmailOf } from './internal-email.js';
import { signInAttempts, signInLocks, users } from './schema.js';

/** Giới hạn đăng nhập bằng mật khẩu (spec 6.7, AD-19), cùng một cửa sổ 15 phút. */
export const SIGN_IN_LIMITS = {
  windowSeconds: 15 * 60,
  /** Lượt thử (đúng hay sai) liên tiếp cho một `identifier` tới khi khóa `identifier` đó. */
  perIdentifier: 5,
  /** Lượt thử liên tiếp vào một tài khoản đã tra ra (khóa `user:<id>`, gộp mọi định danh của tài khoản). */
  perUser: 5,
  /** Lượt thử sai từ một IP trong cửa sổ tới khi chặn IP đó, nhánh email/SĐT. */
  perIp: 30,
  /**
   * Như `perIp` cho nhánh tên đăng nhập (Story 11.1): một đội CTV gõ sai ở cùng Wi-Fi không khóa nhau. Đếm bằng khóa IP
   * riêng (`ip-username:<ip>`), không cộng dồn với nhánh email/SĐT.
   */
  perIpUsername: 100,
} as const;

/** Nhánh đăng nhập theo dạng `identifier`: tên đăng nhập, hoặc liên hệ (email/SĐT, kể cả chuỗi sai dạng). */
export type SignInBranch = 'username' | 'contact';

/** Khóa HMAC của bộ đếm đăng nhập, tách miền theo nhãn (cùng gốc `BETTER_AUTH_SECRET`). */
const signInHmacKey = (secret: string): Buffer => hmacKeyOf(secret, 'identity.sign-in-attempts');

/**
 * Khóa bộ đếm theo `identifier` đã chuẩn hóa (`parseSignInIdentifier`): `email:<email>`, `phone:<số>` hoặc
 * `username:<tên>`.
 */
export const signInLimiterKey = (kind: SignInIdentifier['kind'], value: string): string => `${kind}:${value}`;

/** Khóa bộ đếm theo tài khoản đã tra ra (`user:<id>`), gộp mọi định danh của cùng tài khoản. */
export const signInUserKey = (userId: string): string => `user:${userId}`;

/** IP của các dòng đếm theo tài khoản (`user:<id>`): không thuộc IP nào, không khóa IP nào. */
const NO_IP = 'ip-none:';

/** Tài khoản mà bộ đếm đăng nhập cần xóa: email THẬT, số điện thoại, tên đăng nhập, id (`null` thì bỏ qua). */
export interface SignInSubject {
  email: string | null;
  phone: string | null;
  username?: string | null;
  userId?: string | null;
}

/**
 * Xóa bộ đếm đăng nhập của một tài khoản theo email THẬT, số điện thoại, tên đăng nhập và id của nó (`null` thì bỏ qua),
 * trong `tx` của người gọi. Đặt lại mật khẩu (API và CLI) và "Gỡ tạm khóa" Tài khoản Thành viên (Story 11.2) gọi hàm này
 * để người tự khóa mình xong đăng nhập được ngay. Chỉ xóa bộ đếm theo tài khoản, không đụng bộ đếm theo IP (không thuộc
 * về tài khoản nào).
 */
export async function clearSignInLockouts(db: DbExecutor, secret: string, subject: SignInSubject): Promise<number> {
  const key = signInHmacKey(secret);
  const hmacs: string[] = [];
  if (subject.email) hmacs.push(hmacHex(key, `identifier:${signInLimiterKey('email', subject.email.trim().toLowerCase())}`));
  if (subject.phone) hmacs.push(hmacHex(key, `identifier:${signInLimiterKey('phone', subject.phone)}`));
  if (subject.username) hmacs.push(hmacHex(key, `identifier:${signInLimiterKey('username', subject.username)}`));
  if (subject.userId) hmacs.push(hmacHex(key, `identifier:${signInUserKey(subject.userId)}`));
  if (hmacs.length === 0) return 0;
  await db.delete(signInAttempts).where(inArray(signInAttempts.identifierHmac, hmacs));
  const removed = await db.delete(signInLocks).where(inArray(signInLocks.keyHmac, hmacs)).returning({ key: signInLocks.keyHmac });
  return removed.length;
}

/**
 * Như `clearSignInLockouts`, đọc email thật, số điện thoại, tên đăng nhập từ dòng `users` của `userId` (cho CLI). Trả số
 * dòng khóa đã xóa.
 */
export async function clearSignInLockoutsOfUser(db: DbExecutor, secret: string, userId: string): Promise<number> {
  const [row] = await db
    .select({ email: users.email, phone: users.phone, username: users.username })
    .from(users)
    .where(eq(users.id, userId));
  return row
    ? clearSignInLockouts(db, secret, { email: realEmailOf(row.email), phone: row.phone, username: row.username, userId })
    : 0;
}

/** Một lượt đăng nhập: khóa `identifier`, IP, nhánh (chọn khóa và ngưỡng IP), và tài khoản đã tra ra (nếu có). */
export interface SignInAttempt {
  identifier: string;
  ip: string;
  branch?: SignInBranch;
  userId?: string | null;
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

  /** HMAC của IP theo nhánh: nhánh tên đăng nhập đếm ở khóa riêng (`ip-username:<ip>`). */
  ipHmac(ip: string, branch: SignInBranch = 'contact'): string {
    return hmacHex(this.key, branch === 'username' ? `ip-username:${ip}` : `ip:${ip}`);
  }

  /**
   * Kiểm khóa rồi ghi một lượt thử. Đang khóa (theo `identifier` hoặc IP của nhánh) → `SIGN_IN_LOCKED` kèm
   * `retryAfterSeconds`, `scope` và không ghi thêm. Lượt thử này làm `identifier` chạm ngưỡng thì chưa khóa chính nó: lượt
   * kế tiếp mới bị chặn.
   */
  async reserve(input: SignInAttempt): Promise<void> {
    const branch = input.branch ?? 'contact';
    const identifierHmac = this.identifierHmac(input.identifier);
    const ipHmac = this.ipHmac(input.ip, branch);
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `sign-in:${identifierHmac}`);
      await advisoryLock(tx, `sign-in-ip:${ipHmac}`);
      const locked = await this.retryAfter(tx, [identifierHmac], ipHmac);
      if (locked) throw signInLocked(locked);
      await tx.insert(signInAttempts).values({ identifierHmac, ipHmac });
      // Lượt này làm `identifier` (hoặc IP) đủ ngưỡng: ghi khóa 15 phút tính từ lượt này. Không viết lại `created_at`
      // của các lượt thử (hai UPDATE chéo từng deadlock, và làm mới cửa sổ của identifier khác cùng IP).
      await this.lockAtLimit(tx, identifierHmac, eq(signInAttempts.identifierHmac, identifierHmac), SIGN_IN_LIMITS.perIdentifier);
      await this.lockAtLimit(tx, ipHmac, eq(signInAttempts.ipHmac, ipHmac), ipLimitOf(branch));
    });
  }

  /**
   * Lượt thử vào tài khoản `userId` đã tra ra (khóa `user:<id>`, Story 11.1), sau `reserve` và trước khi so mật khẩu:
   * đang khóa → `SIGN_IN_LOCKED` (`scope: 'account'`), không thì ghi một lượt (không tính vào IP nào). Gộp các định danh của
   * cùng tài khoản (email và SĐT), nên đổi định danh không có thêm lượt đoán.
   */
  async reserveUser(userId: string): Promise<void> {
    const userHmac = this.identifierHmac(signInUserKey(userId));
    const noIp = this.ipHmac(NO_IP);
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `sign-in:${userHmac}`);
      const locked = await this.retryAfter(tx, [userHmac], null);
      if (locked) throw signInLocked(locked);
      await tx.insert(signInAttempts).values({ identifierHmac: userHmac, ipHmac: noIp });
      await this.lockAtLimit(tx, userHmac, eq(signInAttempts.identifierHmac, userHmac), SIGN_IN_LIMITS.perUser);
    });
  }

  /**
   * Sau một lượt sai: lượt này đưa `identifier`, tài khoản (hoặc IP) tới ngưỡng thì trả `SIGN_IN_LOCKED` thay cho lỗi sai
   * thông tin, còn không trả `null`.
   */
  async lockedAfterFailure(input: SignInAttempt): Promise<AppError | null> {
    const identifierHmacs = [this.identifierHmac(input.identifier)];
    if (input.userId) identifierHmacs.push(this.identifierHmac(signInUserKey(input.userId)));
    const ipHmac = this.ipHmac(input.ip, input.branch ?? 'contact');
    const locked = await this.db.transaction((tx) => this.retryAfter(tx, identifierHmacs, ipHmac));
    return locked ? signInLocked(locked) : null;
  }

  /**
   * Đăng nhập đúng: xóa bộ đếm và khóa của `identifier` và của tài khoản. Lượt đúng này đã được `reserve` ghi trước khi
   * kiểm mật khẩu, nên nó có thể vừa đưa IP chạm ngưỡng và ghi khóa IP; ngưỡng IP chỉ tính lượt SAI, nên đếm lại sau khi
   * xóa và gỡ khóa IP nếu còn dưới ngưỡng. Cùng thứ tự khóa advisory với `reserve` (`identifier` rồi IP).
   */
  async clear(input: SignInAttempt): Promise<void> {
    const branch = input.branch ?? 'contact';
    const identifierHmac = this.identifierHmac(input.identifier);
    const ipHmac = this.ipHmac(input.ip, branch);
    const userHmac = input.userId ? this.identifierHmac(signInUserKey(input.userId)) : null;
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `sign-in:${identifierHmac}`);
      await advisoryLock(tx, `sign-in-ip:${ipHmac}`);
      const keys = userHmac ? [identifierHmac, userHmac] : [identifierHmac];
      await tx.delete(signInAttempts).where(inArray(signInAttempts.identifierHmac, keys));
      await tx.delete(signInLocks).where(inArray(signInLocks.keyHmac, keys));
      const [row] = await tx
        .select({ n: count() })
        .from(signInAttempts)
        .where(
          and(
            eq(signInAttempts.ipHmac, ipHmac),
            gt(signInAttempts.createdAt, sql`now() - make_interval(secs => ${SIGN_IN_LIMITS.windowSeconds})`),
          ),
        );
      if ((row?.n ?? 0) < ipLimitOf(branch)) await tx.delete(signInLocks).where(eq(signInLocks.keyHmac, ipHmac));
    });
  }

  /** Xóa bộ đếm theo tài khoản trong `tx` (xem `clearSignInLockouts`). */
  async clearAccount(tx: Tx, subject: SignInSubject): Promise<void> {
    await clearSignInLockouts(tx, this.secret, subject);
  }

  /** Đủ `limit` lượt khớp `match` trong cửa sổ → ghi (hoặc gia hạn) khóa `keyHmac` 15 phút. */
  private async lockAtLimit(tx: Tx, keyHmac: string, match: SQL, limit: number): Promise<void> {
    const [row] = await tx
      .select({ n: count() })
      .from(signInAttempts)
      .where(and(match, gt(signInAttempts.createdAt, sql`now() - make_interval(secs => ${SIGN_IN_LIMITS.windowSeconds})`)));
    if ((row?.n ?? 0) < limit) return;
    const lockedUntil = sql`now() + make_interval(secs => ${SIGN_IN_LIMITS.windowSeconds})`;
    await tx
      .insert(signInLocks)
      .values({ keyHmac, lockedUntil })
      .onConflictDoUpdate({ target: signInLocks.keyHmac, set: { lockedUntil } });
  }

  /**
   * Khóa dài nhất đang hiệu lực trong các khóa theo tài khoản `identifierHmacs` và khóa IP `ipHmac`: số giây còn phải chờ
   * (tối thiểu 1) và phạm vi (`ip` khi khóa IP đang hiệu lực, vì không ai gỡ được; còn lại `account`); không khóa → `null`.
   */
  private async retryAfter(
    tx: Tx,
    identifierHmacs: readonly string[],
    ipHmac: string | null,
  ): Promise<{ seconds: number; scope: SignInLockScope } | null> {
    const keys = ipHmac ? [...identifierHmacs, ipHmac] : [...identifierHmacs];
    const rows = await tx
      .select({
        key: signInLocks.keyHmac,
        seconds: sql<number>`ceil(extract(epoch FROM ${signInLocks.lockedUntil} - now()))::int`,
      })
      .from(signInLocks)
      .where(and(inArray(signInLocks.keyHmac, keys), gt(signInLocks.lockedUntil, sql`now()`)));
    if (rows.length === 0) return null;
    const seconds = Math.max(1, ...rows.map((row) => row.seconds));
    const scope = rows.some((row) => row.key === ipHmac) ? SignInLockScope.IP : SignInLockScope.ACCOUNT;
    return { seconds, scope };
  }
}

const ipLimitOf = (branch: SignInBranch): number =>
  branch === 'username' ? SIGN_IN_LIMITS.perIpUsername : SIGN_IN_LIMITS.perIp;

function signInLocked(lock: { seconds: number; scope: SignInLockScope }): AppError {
  const details: SignInLockedDetails = { retryAfterSeconds: lock.seconds, scope: lock.scope };
  return new AppError(ErrorCode.SIGN_IN_LOCKED, 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.', { details });
}
