import { Inject, Injectable } from '@nestjs/common';
import { ErrorCode, REAUTH_LOCK_SECONDS, REAUTH_MAX_FAILURES, type ReauthLockedDetails } from '@tickee/contracts';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, lockWindowAtLatest, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { reauthAttempts } from './schema.js';

/**
 * Khóa nhập sai mật khẩu ở bước xác nhận lại và đổi mật khẩu (spec 6.6), theo tài khoản: mẫu `SignInRateLimiter`. Mỗi
 * lượt thử được GHI TRƯỚC khi kiểm mật khẩu (dưới khóa advisory theo user), nên request song song không đoán được nhiều
 * hơn `REAUTH_MAX_FAILURES` lần; mật khẩu đúng thì xóa bộ đếm. Một lần xác nhận lại và đổi mật khẩu dùng chung một bộ
 * đếm vì cùng là "đoán mật khẩu của phiên đang đăng nhập".
 */
@Injectable()
export class ReauthRateLimiter {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Kiểm khóa rồi ghi một lượt thử. Đang khóa → `REAUTH_LOCKED` kèm `retryAfterSeconds` và không ghi thêm. Lượt thử này
   * làm đủ ngưỡng thì chưa khóa chính nó: lượt kế tiếp mới bị chặn.
   */
  async reserve(userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await advisoryLock(tx, `reauth:${userId}`);
      const retryAfter = await this.retryAfter(tx, userId);
      if (retryAfter !== null) throw reauthLocked(retryAfter);
      await tx.insert(reauthAttempts).values({ userId });
      // Lượt này làm đủ ngưỡng: khóa REAUTH_LOCK_SECONDS giây tính từ lượt này (không từ lượt đầu), xem `lockWindowAtLatest`.
      await lockWindowAtLatest(tx, {
        table: reauthAttempts,
        createdAt: reauthAttempts.createdAt,
        createdAtKey: 'createdAt',
        match: eq(reauthAttempts.userId, userId),
        limit: REAUTH_MAX_FAILURES,
        windowSeconds: REAUTH_LOCK_SECONDS,
      });
    });
  }

  /** Sau một lượt sai: lượt này chạm ngưỡng thì trả `REAUTH_LOCKED` thay cho lỗi sai mật khẩu, còn không `null`. */
  async lockedAfterFailure(userId: string): Promise<AppError | null> {
    const retryAfter = await this.db.transaction((tx) => this.retryAfter(tx, userId));
    return retryAfter === null ? null : reauthLocked(retryAfter);
  }

  /** Mật khẩu đúng: xóa bộ đếm của tài khoản. */
  async clear(userId: string): Promise<void> {
    await this.db.orm.delete(reauthAttempts).where(eq(reauthAttempts.userId, userId));
  }

  private retryAfter(tx: Tx, userId: string): Promise<number | null> {
    return retryAfterSeconds(tx, {
      createdAt: reauthAttempts.createdAt,
      rules: [{ match: eq(reauthAttempts.userId, userId), limit: REAUTH_MAX_FAILURES, windowSeconds: REAUTH_LOCK_SECONDS }],
    });
  }
}

function reauthLocked(retryAfterSeconds: number): AppError {
  const details: ReauthLockedDetails = { retryAfterSeconds };
  return new AppError(ErrorCode.REAUTH_LOCKED, 'Bạn đã nhập sai mật khẩu quá nhiều lần. Vui lòng thử lại sau.', {
    details,
  });
}
