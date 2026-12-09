import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import {
  ErrorCode,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_AFTER_SECONDS,
  PASSWORD_RESET_TTL_SECONDS,
  type OtpInvalidDetails,
  type PasswordResetResponse,
} from '@tickee/contracts';
import { and, eq, ne, sql } from 'drizzle-orm';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { EMAIL_TRANSPORT, type EmailTransport } from '../../platform/email/index.js';
import { AppError } from '../../platform/http/index.js';
import { hmacHex, hmacKeyOf } from '../../platform/rate-limit/index.js';
import { isBuyerRow, revokeAllSessions, setPassword } from './accounts.js';
import type { Auth, AuthSession } from './auth.js';
import { IDENTITY_CONFIG, type IdentityConfig } from './identity.config.js';
import { isInternalEmail, realEmailOf } from './internal-email.js';
import { OtpRateLimiter } from './otp-rate-limit.js';
import { buildPasswordResetEmail } from './password-reset-email.js';
import { verifyOwnPassword } from './reauth.service.js';
import { ReauthRateLimiter } from './reauth-rate-limit.js';
import { SignInRateLimiter } from './sign-in-rate-limit.js';
import { passwordResetCodes, sessions, users } from './schema.js';

const codeExpired = () => new AppError(ErrorCode.OTP_EXPIRED, 'Mã đã hết hạn.');
const attemptsExceeded = () => new AppError(ErrorCode.OTP_ATTEMPTS_EXCEEDED, 'Mã đã hết hiệu lực. Hãy gửi mã mới.');
function codeInvalid(remainingAttempts: number): AppError {
  const details: OtpInvalidDetails = { remainingAttempts };
  return new AppError(ErrorCode.OTP_INVALID, `Mã chưa đúng, còn ${remainingAttempts} lần.`, { details });
}

/** Kết quả kiểm mã trong transaction: đã đặt xong, hoặc lỗi (`countFailure`: tính vào khóa theo ngày của email). */
type ConfirmOutcome = { done: true } | { error: AppError; countFailure: boolean };

/**
 * Đặt lại mật khẩu bằng mã gửi qua email (spec 6.5) và đổi mật khẩu khi đã đăng nhập.
 *
 * Cách hiện thực mã: bảng riêng `password_reset_codes` theo mẫu `reauth_codes` (không dùng `forget-password` của Better
 * Auth: nó trả phản hồi và lỗi tùy ý của thư viện và không cho kiểm mật khẩu mới trước khi tiêu mã). Mã 6 số, 300 giây, tối đa 5 lần sai, chỉ lưu HMAC (khóa tách miền), xin mã mới thì thay
 * mã cũ. Giới hạn gửi và khóa sai theo ngày dùng `OtpRateLimiter`.
 *
 * Không lộ email nào có tài khoản: `request` luôn trả cùng một phản hồi; email không đặt lại được (không có tài khoản,
 * dòng người mua) có một dòng "mồi" không gửi thư (xem `passwordResetCodes`), nên `confirm` cũng trả y hệt lỗi của email
 * thật. Khác biệt còn lại: email thật tốn thêm thời gian gửi SMTP (gửi đồng bộ để không mất lỗi giao thư), và khi SMTP
 * lỗi chỉ email thật nhận 503; cả hai do hạ tầng, người gọi không điều khiển được để dò email.
 */
@Injectable()
export class PasswordService {
  private readonly key: Buffer;

  constructor(
    @Inject(AuthService) private readonly auth: AuthService<Auth>,
    @Inject(OtpRateLimiter) private readonly otpLimiter: OtpRateLimiter,
    @Inject(ReauthRateLimiter) private readonly reauthLimiter: ReauthRateLimiter,
    @Inject(SignInRateLimiter) private readonly signInLimiter: SignInRateLimiter,
    @Inject(DATABASE) private readonly db: Database,
    @Inject(EMAIL_TRANSPORT) private readonly email: EmailTransport,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
  ) {
    this.key = hmacKeyOf(config.BETTER_AUTH_SECRET, 'identity.password-reset');
  }

  /** HMAC của email (đã chuẩn hóa chữ thường): khóa của dòng mã. */
  emailHmac(email: string): string {
    return hmacHex(this.key, `email:${email.trim().toLowerCase()}`);
  }

  private codeHash(emailHmac: string, code: string): string {
    return hmacHex(this.key, `code:${emailHmac}:${code}`);
  }

  /**
   * `POST /v1/identity/password-reset`. Đếm giới hạn gửi trước cho MỌI email (có hay không có tài khoản: `OTP_RATE_LIMITED`,
   * email đang khóa → `OTP_LOCKED`), lưu mã mới thay mã cũ (0 lần sai), rồi chỉ email đặt lại được mới nhận thư. Gửi lỗi
   * → 503, lần gửi không tính và mã vừa lưu bị xóa.
   */
  async request(email: string, ip: string): Promise<PasswordResetResponse> {
    const eventId = await this.otpLimiter.consume({ email, ip });
    const emailHmac = this.emailHmac(email);
    let code: string;
    let codeHash: string;
    let recipient: string | null;
    try {
      recipient = await this.db.transaction(async (tx) => {
        const userId = await this.resettableUserId(tx, email);
        // Email không đặt lại được: mã mồi ngẫu nhiên, không ai biết và không có thư nào mang nó.
        code = userId
          ? String(randomInt(10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0')
          : randomBytes(OTP_LENGTH).toString('hex');
        codeHash = this.codeHash(emailHmac, code);
        const expiresAt = sql`now() + make_interval(secs => ${PASSWORD_RESET_TTL_SECONDS})`;
        await tx
          .insert(passwordResetCodes)
          .values({ emailHmac, userId, codeHash, attempts: 0, expiresAt })
          .onConflictDoUpdate({ target: passwordResetCodes.emailHmac, set: { userId, codeHash, attempts: 0, expiresAt } });
        return userId ? email : null;
      });
    } catch (err) {
      // Dọn best-effort: lỗi dọn không được thay lỗi gốc.
      await this.otpLimiter.release(eventId).catch(() => undefined);
      throw err;
    }
    if (recipient) {
      try {
        await this.email.send({ to: recipient, ...buildPasswordResetEmail(code!, PASSWORD_RESET_TTL_SECONDS) });
      } catch {
        await this.otpLimiter.release(eventId).catch(() => undefined);
        await this.db.orm
          .delete(passwordResetCodes)
          .where(and(eq(passwordResetCodes.emailHmac, emailHmac), eq(passwordResetCodes.codeHash, codeHash!)))
          .catch(() => undefined);
        // Không gắn `cause`: lỗi SMTP có thể chứa địa chỉ email, mà ErrorFilter log `cause` của lỗi 5xx.
        throw new AppError(ErrorCode.SERVICE_UNAVAILABLE, 'Chưa gửi được email. Vui lòng thử lại sau ít phút.');
      }
    }
    return { resendAfterSeconds: OTP_RESEND_AFTER_SECONDS };
  }

  /**
   * Id tài khoản của `email` nếu đặt lại được: có `users` khớp (địa chỉ nội bộ không bao giờ khớp) và không phải dòng
   * người mua. Tài khoản cũ (thành viên, CTV, Quản trị hoặc đã đồng ý NĐ 13, chưa có dòng `accounts`) đặt lại được: đó là
   * cách họ có mật khẩu đầu tiên. Khóa dòng để `isBuyerRow` đọc nhất quán.
   */
  private async resettableUserId(tx: Tx, email: string): Promise<string | null> {
    if (isInternalEmail(email)) return null;
    const [row] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).for('update');
    if (!row || (await isBuyerRow(tx, row.id))) return null;
    return row.id;
  }

  /**
   * `POST /v1/identity/password-reset/confirm`. `newPassword` đã được kiểm bằng `Password` (ở controller) TRƯỚC khi vào
   * đây, nên mật khẩu yếu không làm mất mã. Email đang khóa theo ngày → `OTP_LOCKED`. Không có mã → `OTP_ATTEMPTS_EXCEEDED`;
   * hết hạn → `OTP_EXPIRED`; sai → `OTP_INVALID` (còn N lần), lần sai thứ `OTP_MAX_ATTEMPTS` xóa mã. Đúng → đặt mật khẩu
   * (tạo dòng credential nếu chưa có), hủy MỌI session của tài khoản, xóa mã; không cấp session.
   */
  async confirm(email: string, code: string, newPassword: string): Promise<void> {
    await this.otpLimiter.assertVerifyAllowed(email);
    const emailHmac = this.emailHmac(email);
    const outcome = await this.db.transaction(async (tx): Promise<ConfirmOutcome> => {
      const [row] = await tx
        .select({
          userId: passwordResetCodes.userId,
          codeHash: passwordResetCodes.codeHash,
          attempts: passwordResetCodes.attempts,
          expired: sql<boolean>`${passwordResetCodes.expiresAt} <= now()`,
        })
        .from(passwordResetCodes)
        .where(eq(passwordResetCodes.emailHmac, emailHmac))
        .for('update');
      if (!row) return { error: attemptsExceeded(), countFailure: false };
      if (row.expired) return { error: codeExpired(), countFailure: false };
      if (!row.userId || !this.matches(row.codeHash, this.codeHash(emailHmac, code))) {
        const attempts = row.attempts + 1;
        if (attempts >= OTP_MAX_ATTEMPTS) {
          await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.emailHmac, emailHmac));
          return { error: attemptsExceeded(), countFailure: true };
        }
        await tx.update(passwordResetCodes).set({ attempts }).where(eq(passwordResetCodes.emailHmac, emailHmac));
        return { error: codeInvalid(OTP_MAX_ATTEMPTS - attempts), countFailure: true };
      }
      // Khóa dòng `users` TRƯỚC khi đổi mật khẩu và xóa phiên: đăng nhập đang chạy (`signInWithPassword`) lấy FOR SHARE
      // dòng này sau khi `signInEmail` tạo phiên nên chờ ở đây, rồi thấy mật khẩu đã đổi và hủy phiên của nó.
      const [account] = await tx
        .select({ email: users.email, phone: users.phone })
        .from(users)
        .where(eq(users.id, row.userId))
        .for('update');
      if (!account) return { error: attemptsExceeded(), countFailure: false };
      await setPassword(tx, this.auth.instance, row.userId, newPassword);
      await revokeAllSessions(tx, row.userId);
      // Người tự khóa mình (5 lần sai) đăng nhập được ngay sau khi đặt lại: xóa bộ đếm theo email thật, số điện thoại và
      // theo tài khoản (`user:<id>`).
      await this.signInLimiter.clearAccount(tx, {
        email: realEmailOf(account.email),
        phone: account.phone,
        userId: row.userId,
      });
      await tx.delete(passwordResetCodes).where(eq(passwordResetCodes.emailHmac, emailHmac));
      return { done: true };
    });
    if ('done' in outcome) return;
    if (outcome.countFailure) throw (await this.otpLimiter.recordVerifyFailure(email)) ?? outcome.error;
    throw outcome.error;
  }

  /**
   * `POST /v1/identity/password`: đổi mật khẩu khi đã đăng nhập. Kiểm `currentPassword` dưới cùng khóa với xác nhận lại
   * (`REAUTH_LOCKED` sau 5 lần sai liên tiếp), đặt mật khẩu mới và hủy các session KHÁC (session đang gọi giữ nguyên).
   */
  async change(session: AuthSession, currentPassword: string, newPassword: string): Promise<void> {
    const userId = session.user.id;
    await verifyOwnPassword({ auth: this.auth.instance, limiter: this.reauthLimiter, db: this.db }, userId, currentPassword);
    await this.db.transaction(async (tx) => {
      // Cùng khóa dòng `users` với `confirm`: đăng nhập chạy song song chờ rồi hủy phiên cấp bằng mật khẩu cũ.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
      await setPassword(tx, this.auth.instance, userId, newPassword);
      await tx.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, session.session.id)));
    });
  }

  private matches(storedHex: string, candidateHex: string): boolean {
    const stored = Buffer.from(storedHex, 'hex');
    const candidate = Buffer.from(candidateHex, 'hex');
    return stored.length === candidate.length && timingSafeEqual(stored, candidate);
  }
}
