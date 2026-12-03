import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type SignInLockedDetails } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { signInAttempts } from './schema.js';

/** Giới hạn đăng nhập bằng mật khẩu (spec 6.7), cùng một cửa sổ 15 phút. */
export const SIGN_IN_LIMITS = {
  windowSeconds: 15 * 60,
  /** Lượt thử (đúng hay sai) liên tiếp cho một `identifier` tới khi khóa `identifier` đó. */
  perIdentifier: 5,
  /** Lượt thử sai từ một IP trong cửa sổ tới khi chặn IP đó. */
  perIp: 30,
} as const;

/**
 * Bộ đếm đăng nhập bằng mật khẩu trong Postgres, theo mẫu `OtpRateLimiter`: chỉ lưu HMAC của `identifier` (đã chuẩn
 * hóa) và của IP. Mỗi lượt thử được GHI TRƯỚC khi kiểm mật khẩu (dưới khóa advisory), nên một loạt request song song
 * không đoán được nhiều hơn giới hạn; đăng nhập đúng thì xóa các dòng của `identifier`. `identifier` không tồn tại
 * cũng được đếm và khóa như thật, để phản hồi không lộ tài khoản nào có thật.
 */
@Injectable()
export class SignInRateLimiter {
  private readonly key: Buffer;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
  ) {
    this.key = hmacKeyOf(config.BETTER_AUTH_SECRET, 'identity.sign-in-attempts');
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

  /** Đăng nhập đúng: xóa bộ đếm của `identifier`. */
  async clear(identifier: string): Promise<void> {
    await this.db.orm.delete(signInAttempts).where(eq(signInAttempts.identifierHmac, this.identifierHmac(identifier)));
  }

  private retryAfter(tx: Tx, identifierHmac: string, ipHmac: string): Promise<number | null> {
    const t = signInAttempts;
    return retryAfterSeconds(tx, {
      createdAt: t.createdAt,
      rules: [
        { match: eq(t.identifierHmac, identifierHmac), limit: SIGN_IN_LIMITS.perIdentifier, windowSeconds: SIGN_IN_LIMITS.windowSeconds },
        { match: eq(t.ipHmac, ipHmac), limit: SIGN_IN_LIMITS.perIp, windowSeconds: SIGN_IN_LIMITS.windowSeconds },
      ],
    });
  }
}

function signInLocked(retryAfterSeconds: number): AppError {
  const details: SignInLockedDetails = { retryAfterSeconds };
  return new AppError(ErrorCode.SIGN_IN_LOCKED, 'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.', { details });
}
