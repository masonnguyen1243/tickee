import { Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  GOOGLE_START_PER_IP_PER_HOUR,
  OTP_DAILY_FAILURE_LIMIT,
  OTP_FAILURE_WINDOW_SECONDS,
  OTP_RESEND_AFTER_SECONDS,
  type OtpLockedDetails,
  type OtpRateLimitedDetails,
} from '@tickee/contracts';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { DATABASE, dbNow, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { googleStartEvents, otpSendEvents, otpVerifyFailures } from './schema.js';

/** Giới hạn gửi OTP (NFR-6). */
export const OTP_SEND_LIMITS = {
  /** Mỗi email: 1 lần mỗi 60 giây (cùng số giây web đếm ngược trước khi cho gửi lại). */
  emailCooldownSeconds: OTP_RESEND_AFTER_SECONDS,
  /** Mỗi email: tối đa 5 lần mỗi giờ. */
  emailPerHour: 5,
  /** Mỗi IP: tối đa 20 lần mỗi giờ. */
  ipPerHour: 20,
} as const;

const HOUR_SECONDS = 3_600;

function otpLocked(retryAfterMs: number): AppError {
  const details: OtpLockedDetails = { retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  return new AppError(ErrorCode.OTP_LOCKED, 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau.', { details });
}

/**
 * Bộ đếm gửi OTP trong Postgres, chạy TRƯỚC khi Better Auth tạo mã (nếu chặn sau thì mã cũ đã bị rotate).
 * Bảng `otp_send_events` chỉ chứa HMAC của email (đã chuẩn hóa chữ thường) và IP.
 */
@Injectable()
export class OtpRateLimiter {
  private readonly key: Buffer;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
  ) {
    // Khóa HMAC tách miền khỏi khóa ký session dù cùng gốc BETTER_AUTH_SECRET.
    this.key = hmacKeyOf(config.BETTER_AUTH_SECRET, 'identity.otp-send-events');
  }

  emailHmac(email: string): string {
    return this.hmac(`email:${email.trim().toLowerCase()}`);
  }

  ipHmac(ip: string): string {
    return this.hmac(`ip:${ip}`);
  }

  /**
   * Kiểm giới hạn rồi ghi một lần gửi, trong một transaction khóa theo email rồi theo IP (`pg_advisory_xact_lock`,
   * luôn cùng thứ tự để không deadlock) để request song song cho cùng email hay cùng IP không cùng lọt.
   * Vượt giới hạn → `OTP_RATE_LIMITED` kèm `retryAfterSeconds`. Không dọn rác ở đây (job
   * `identity.purge-expired` của vai `worker` lo, xem `identity-janitor.ts`).
   * @returns id của lần gửi, để `release` nếu gửi email thất bại.
   */
  async consume(input: { email: string; ip: string }): Promise<string> {
    const emailHmac = this.emailHmac(input.email);
    const ipHmac = this.ipHmac(input.ip);

    return this.db.transaction(async (tx) => {
      await advisoryLock(tx, `otp-send:${emailHmac}`);
      await advisoryLock(tx, `otp-send-ip:${ipHmac}`);
      const lockedMs = await this.lockedForMs(tx, emailHmac, (await dbNow(tx)).getTime());
      if (lockedMs !== null) throw otpLocked(lockedMs);

      const t = otpSendEvents;
      const byEmail = eq(t.emailHmac, emailHmac);
      // Cooldown theo email là giới hạn 1 lần trong cửa sổ `emailCooldownSeconds`.
      const retryAfter = await retryAfterSeconds(tx, {
        createdAt: t.createdAt,
        rules: [
          { match: byEmail, limit: 1, windowSeconds: OTP_SEND_LIMITS.emailCooldownSeconds },
          { match: byEmail, limit: OTP_SEND_LIMITS.emailPerHour, windowSeconds: HOUR_SECONDS },
          { match: eq(t.ipHmac, ipHmac), limit: OTP_SEND_LIMITS.ipPerHour, windowSeconds: HOUR_SECONDS },
        ],
      });
      if (retryAfter !== null) {
        const details: OtpRateLimitedDetails = { retryAfterSeconds: retryAfter };
        throw new AppError(ErrorCode.OTP_RATE_LIMITED, 'Bạn đã yêu cầu quá nhiều mã. Vui lòng thử lại sau.', {
          details,
        });
      }

      const [event] = await tx.insert(otpSendEvents).values({ emailHmac, ipHmac }).returning({ id: otpSendEvents.id });
      return event!.id;
    });
  }

  /**
   * Ghi một lần bắt đầu đăng nhập Google nếu IP còn trong giới hạn (`GOOGLE_START_PER_IP_PER_HOUR` lần trong cửa sổ
   * trượt một giờ). Đếm và ghi trong một transaction khóa theo IP (`pg_advisory_xact_lock`) để request song song không
   * cùng lọt. Gọi TRƯỚC `signInSocial`: bị chặn thì không có dòng `verifications` nào được ghi.
   * @returns id của lần bắt đầu (để `releaseGoogleStart` nếu bắt đầu thất bại), hoặc `null` nếu IP đã chạm ngưỡng
   * (lần bị chặn không được ghi).
   */
  async consumeGoogleStart(ip: string): Promise<string | null> {
    const ipHmac = this.ipHmac(ip);
    return this.db.transaction(async (tx) => {
      await advisoryLock(tx, `google-start-ip:${ipHmac}`);
      const [{ n } = { n: 0 }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(googleStartEvents)
        .where(and(eq(googleStartEvents.ipHmac, ipHmac), gt(googleStartEvents.createdAt, sql`now() - interval '1 hour'`)));
      if (n >= GOOGLE_START_PER_IP_PER_HOUR) return null;
      const [event] = await tx.insert(googleStartEvents).values({ ipHmac }).returning({ id: googleStartEvents.id });
      return event!.id;
    });
  }

  /** Bỏ một lần bắt đầu Google khỏi bộ đếm (bắt đầu thất bại thì không tính). */
  async releaseGoogleStart(eventId: string): Promise<void> {
    await this.db.orm.delete(googleStartEvents).where(eq(googleStartEvents.id, eventId));
  }

  /** Email đang bị khóa vì nhập sai quá nhiều lần trong 24 giờ → `OTP_LOCKED`. Gọi trước khi xác minh mã. */
  async assertVerifyAllowed(email: string): Promise<void> {
    const emailHmac = this.emailHmac(email);
    const lockedMs = await this.db.transaction(async (tx) =>
      this.lockedForMs(tx, emailHmac, (await dbNow(tx)).getTime()),
    );
    if (lockedMs !== null) throw otpLocked(lockedMs);
  }

  /**
   * Ghi một lần nhập sai. Lần sai này làm email vượt ngưỡng ngày → trả lỗi `OTP_LOCKED` để thay cho lỗi mã sai.
   * Không khóa advisory: số lần đoán song song đã bị chặn bởi giới hạn 5 lần mỗi mã của Better Auth.
   */
  async recordVerifyFailure(email: string): Promise<AppError | null> {
    const emailHmac = this.emailHmac(email);
    const lockedMs = await this.db.transaction(async (tx) => {
      await tx.insert(otpVerifyFailures).values({ emailHmac });
      return this.lockedForMs(tx, emailHmac, (await dbNow(tx)).getTime());
    });
    return lockedMs === null ? null : otpLocked(lockedMs);
  }

  /**
   * Còn khóa bao lâu (ms), hoặc `null` nếu không khóa. Khóa khi có hơn `OTP_DAILY_FAILURE_LIMIT` lần sai trong
   * 24 giờ; mở lại khi lần sai cũ nhất cần rời cửa sổ để số lần sai về lại ngưỡng.
   */
  private async lockedForMs(tx: Tx, emailHmac: string, now: number): Promise<number | null> {
    const recent = await tx
      .select({ createdAt: otpVerifyFailures.createdAt })
      .from(otpVerifyFailures)
      .where(
        and(
          eq(otpVerifyFailures.emailHmac, emailHmac),
          gt(otpVerifyFailures.createdAt, sql`now() - make_interval(secs => ${OTP_FAILURE_WINDOW_SECONDS})`),
        ),
      )
      .orderBy(desc(otpVerifyFailures.createdAt))
      .limit(OTP_DAILY_FAILURE_LIMIT + 1);
    const pivot = recent[OTP_DAILY_FAILURE_LIMIT]?.createdAt.getTime();
    return pivot === undefined ? null : pivot + OTP_FAILURE_WINDOW_SECONDS * 1000 - now;
  }

  /** Bỏ một lần gửi khỏi bộ đếm (email không gửi được thì không tính). */
  async release(eventId: string): Promise<void> {
    await this.db.orm.delete(otpSendEvents).where(eq(otpSendEvents.id, eventId));
  }

  private hmac(value: string): string {
    return hmacHex(this.key, value);
  }
}
