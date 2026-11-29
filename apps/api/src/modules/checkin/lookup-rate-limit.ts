import { Inject, Injectable } from '@nestjs/common';
import { CHECKIN_LOOKUP_RATE_LIMITS, ErrorCode, type CheckinLookupRateLimitedDetails } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { checkinLookupAttempts } from './schema.js';

/** Token DI của cấu hình `checkin` (env vai api). */
export const CHECKIN_CONFIG = Symbol('CHECKIN_CONFIG');

export interface CheckinConfig {
  /** Khóa gốc HMAC IP của bộ đếm tra tay (tách miền bằng HKDF, như bộ đếm tạo Đơn của `ordering`). */
  BETTER_AUTH_SECRET: string;
}

/**
 * Giới hạn tốc độ tra tay (Story 5.5, AD-31) đếm trong Postgres bằng lõi chung `platform/rate-limit`: tối đa
 * `perUser` lần mỗi tài khoản và `perIp` lần mỗi IP trong cửa sổ trượt `windowSeconds` (`CHECKIN_LOOKUP_RATE_LIMITS`).
 * Đếm mỗi lần tra đủ dạng tới server (kể cả không khớp Vé nào); lần sai dạng bị chặn trước (`400`) nên không đếm. Bảng
 * chỉ có HMAC của IP, không có giá trị đã tra.
 *
 * Chỉ khóa theo tài khoản (giới hạn chính, không lọt khi gửi song song). Không khóa theo IP: WiFi sự kiện hay CGNAT dồn
 * nhiều CTV vào một IP, một khóa theo IP bắt mọi lần tra xếp hàng. Giới hạn theo IP chỉ là lưới chặn cuối nên các request
 * song song có thể vượt vài lần do đua: chấp nhận được.
 */
@Injectable()
export class CheckinLookupRateLimiter {
  private readonly key: Buffer;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CHECKIN_CONFIG) config: CheckinConfig,
  ) {
    this.key = hmacKeyOf(config.BETTER_AUTH_SECRET, 'checkin.lookup-attempts');
  }

  ipHmac(ip: string): string {
    return hmacHex(this.key, `ip:${ip}`);
  }

  /**
   * Kiểm giới hạn rồi ghi một lượt tra, trong một transaction riêng (commit trước khi tra: lần tra lỗi vẫn tính). Khóa
   * theo tài khoản (`pg_advisory_xact_lock`) để request song song của cùng tài khoản không cùng lọt. Mỗi giới hạn chỉ đọc
   * đúng một dòng: lượt thứ `limit` tính từ mới nhất trong cửa sổ (có → đã chạm giới hạn, và đó là mốc được tra lại).
   * Vượt → `429 CHECKIN_LOOKUP_RATE_LIMITED` kèm `retryAfterSeconds` theo giới hạn chặn lâu nhất, không ghi.
   */
  async consume(userId: string, ip: string): Promise<void> {
    const ipHmac = this.ipHmac(ip);
    const { windowSeconds, perUser, perIp } = CHECKIN_LOOKUP_RATE_LIMITS;
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `checkin-lookup-user:${userId}`);
      const t = checkinLookupAttempts;
      const retryAfter = await retryAfterSeconds(tx, {
        createdAt: t.createdAt,
        rules: [
          { match: eq(t.userId, userId), limit: perUser, windowSeconds },
          { match: eq(t.ipHmac, ipHmac), limit: perIp, windowSeconds },
        ],
      });
      if (retryAfter !== null) {
        const details: CheckinLookupRateLimitedDetails = { retryAfterSeconds: retryAfter };
        throw new AppError(ErrorCode.CHECKIN_LOOKUP_RATE_LIMITED, 'Tra quá nhiều lần. Vui lòng thử lại sau.', {
          details,
        });
      }
      await tx.insert(t).values({ userId, ipHmac });
    });
  }
}
