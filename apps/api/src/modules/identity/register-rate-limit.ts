import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type RegisterRateLimitedDetails } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { registerAttempts } from './schema.js';

/**
 * Giới hạn đăng ký (spec 6.7): 5 lần thành công trong một giờ mỗi IP, và 30 lần THẤT BẠI (trùng số/email, lỗi lời mời)
 * trong một giờ mỗi IP: nếu không, lần thất bại được hoàn lại hạn mức nên có thể dò `PHONE_IN_USE`/`EMAIL_IN_USE` vô hạn.
 */
export const REGISTER_LIMITS = { perIp: 5, failedPerIp: 30, windowSeconds: 60 * 60 } as const;

/**
 * Bộ đếm đăng ký trong Postgres theo mẫu `OtpRateLimiter`: chỉ lưu HMAC của IP. `consume` giữ chỗ TRƯỚC khi đăng ký
 * (dưới khóa advisory theo IP, nên các request song song không lọt quá giới hạn); đăng ký không thành công (trùng số,
 * trùng email, lỗi) thì `release` nhả chỗ, nên chỉ đăng ký thành công mới được đếm vào hạn mức thành công. Lần thất bại
 * có hạn mức riêng: `recordFailure` ghi một dòng dưới khóa HMAC tách miền (`fail-ip:`), `consume` từ chối khi đủ
 * `failedPerIp` dòng trong cửa sổ. Hai khóa dùng chung bảng nên không cần migration; số lần vượt tối đa bằng số yêu cầu
 * đang chạy song song (mỗi yêu cầu đang chạy giữ một chỗ thành công, nên tối đa 5).
 */
@Injectable()
export class RegisterRateLimiter {
  private readonly key: Buffer;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
  ) {
    this.key = hmacKeyOf(config.BETTER_AUTH_SECRET, 'identity.register-attempts');
  }

  ipHmac(ip: string): string {
    return hmacHex(this.key, `ip:${ip}`);
  }

  /** HMAC của IP dưới miền của bộ đếm lần thất bại (khác `ipHmac`, nên hai bộ đếm không lẫn dòng). */
  failureHmac(ip: string): string {
    return hmacHex(this.key, `fail-ip:${ip}`);
  }

  /** @returns id của chỗ vừa giữ, để `release` nếu đăng ký không thành công. Quá giới hạn → `REGISTER_RATE_LIMITED`. */
  async consume(ip: string): Promise<string> {
    const ipHmac = this.ipHmac(ip);
    const failureHmac = this.failureHmac(ip);
    return this.db.transaction(async (tx) => {
      await advisoryLock(tx, `register-ip:${ipHmac}`);
      const retryAfter = await retryAfterSeconds(tx, {
        createdAt: registerAttempts.createdAt,
        rules: [
          {
            match: eq(registerAttempts.ipHmac, ipHmac),
            limit: REGISTER_LIMITS.perIp,
            windowSeconds: REGISTER_LIMITS.windowSeconds,
          },
          {
            match: eq(registerAttempts.ipHmac, failureHmac),
            limit: REGISTER_LIMITS.failedPerIp,
            windowSeconds: REGISTER_LIMITS.windowSeconds,
          },
        ],
      });
      if (retryAfter !== null) {
        const details: RegisterRateLimitedDetails = { retryAfterSeconds: retryAfter };
        throw new AppError(ErrorCode.REGISTER_RATE_LIMITED, 'Bạn đã đăng ký quá nhiều lần. Vui lòng thử lại sau.', {
          details,
        });
      }
      const [event] = await tx.insert(registerAttempts).values({ ipHmac }).returning({ id: registerAttempts.id });
      return event!.id;
    });
  }

  /** Ghi một lần đăng ký bị từ chối (409, lỗi lời mời) của `ip` vào hạn mức thất bại. Không bao giờ ném. */
  async recordFailure(ip: string): Promise<void> {
    await this.db.orm
      .insert(registerAttempts)
      .values({ ipHmac: this.failureHmac(ip) })
      .catch(() => undefined);
  }

  /** Nhả chỗ đã giữ (đăng ký không thành công). Không bao giờ ném. */
  async release(id: string): Promise<void> {
    await this.db.orm
      .delete(registerAttempts)
      .where(eq(registerAttempts.id, id))
      .catch(() => undefined);
  }
}
