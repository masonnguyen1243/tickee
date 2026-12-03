import type { IncomingHttpHeaders } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import { AuthService } from '@thallesp/nestjs-better-auth';
import {
  ErrorCode,
  OTP_RESEND_AFTER_SECONDS,
  parseSignInIdentifier,
  type Me,
  type OtpInvalidDetails,
  type SendOtpResponse,
} from '@tickee/contracts';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { DATABASE, type Database, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import type { Auth, AuthSession } from './auth.js';
import { createAccount, findAccountByIdentifier, type CreateAccountInput } from './accounts.js';
import { realEmailOf } from './internal-email.js';
import { otpDelivery, type OtpDeliveryState } from './otp-delivery.js';
import { OtpRateLimiter } from './otp-rate-limit.js';
import { users } from './schema.js';
import { SignInRateLimiter } from './sign-in-rate-limit.js';
import { SignInOtpStore } from './sign-in-otp-store.js';

/** Tài khoản chỉ được cấp phiên "vừa đăng ký" trong chừng này giây sau khi dòng mật khẩu được tạo. */
export const NEW_ACCOUNT_SESSION_WINDOW_SECONDS = 60;

export interface SignInResult {
  consentRequired: boolean;
  /** Header `set-cookie` của session mới, controller chuyển tiếp cho trình duyệt. */
  headers: Headers;
}

/** Luồng đăng nhập OTP email bọc quanh `auth.api.*` (web không gọi thẳng endpoint OTP của Better Auth). */
@Injectable()
export class IdentityService {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService<Auth>,
    @Inject(OtpRateLimiter) private readonly rateLimiter: OtpRateLimiter,
    @Inject(SignInOtpStore) private readonly otpStore: SignInOtpStore,
    @Inject(SignInRateLimiter) private readonly signInLimiter: SignInRateLimiter,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  /** Đếm giới hạn trong Postgres trước, rồi mới để Better Auth tạo (rotate) mã và gửi email. */
  async sendSignInCode(email: string, ip: string): Promise<SendOtpResponse> {
    const eventId = await this.rateLimiter.consume({ email, ip });
    const delivery: OtpDeliveryState = {};
    try {
      await otpDelivery.run(delivery, () => this.auth.api.sendVerificationOTP({ body: { email, type: 'sign-in' } }));
    } catch (err) {
      await this.rateLimiter.release(eventId);
      throw err;
    }
    if (delivery.failure) {
      await this.rateLimiter.release(eventId);
      // Better Auth đã lưu mã mới (0 lần sai) dù email không đi: xóa đi, nếu không mỗi vòng "gửi → 503" lại cho
      // thêm 5 lần đoán mà không tốn lượt gửi.
      await this.otpStore.delete(email);
      // Không gắn `cause`: lỗi SMTP có thể chứa địa chỉ email, mà ErrorFilter log `cause` của lỗi 5xx.
      throw new AppError(ErrorCode.SERVICE_UNAVAILABLE, 'Chưa gửi được email. Vui lòng thử lại sau ít phút.');
    }
    return { resendAfterSeconds: OTP_RESEND_AFTER_SECONDS };
  }

  /**
   * Xác minh mã; user chỉ được tạo ở lần xác minh đúng đầu tiên (`signInEmailOTP`). Email đang bị khóa theo ngày
   * thì từ chối trước khi tới Better Auth; mỗi lần đoán sai một mã đang tồn tại được ghi lại để tính ngưỡng khóa.
   */
  async signInWithCode(email: string, otp: string, requestHeaders: Headers): Promise<SignInResult> {
    await this.rateLimiter.assertVerifyAllowed(email);
    // Chỉ đếm lần sai khi có mã để đoán: nếu không, ai biết email cũng khóa được người đó 24 giờ chỉ bằng
    // 16 request verify mà không cần gửi mã nào.
    const hadCode = await this.otpStore.has(email);
    try {
      const { headers, response } = await this.auth.api.signInEmailOTP({
        body: { email, otp },
        headers: requestHeaders,
        returnHeaders: true,
      });
      // Kiểu trả về của endpoint plugin không gồm additionalFields, nhưng giá trị runtime có `consentedAt`.
      const user = response.user as typeof response.user & Pick<AuthSession['user'], 'consentedAt'>;
      return { consentRequired: !user.consentedAt, headers };
    } catch (err) {
      const mapped = await this.mapOtpError(err, email);
      if (
        hadCode &&
        mapped instanceof AppError &&
        (mapped.code === ErrorCode.OTP_INVALID || mapped.code === ErrorCode.OTP_ATTEMPTS_EXCEEDED)
      ) {
        throw (await this.rateLimiter.recordVerifyFailure(email)) ?? mapped;
      }
      throw mapped;
    }
  }

  /**
   * Đăng nhập bằng số điện thoại hoặc email và mật khẩu. Mọi thất bại (không có tài khoản, không có mật khẩu, sai mật
   * khẩu) là cùng một `INVALID_CREDENTIALS` và đều chạy đúng một lần băm; mọi lượt thử (kể cả `identifier` không tồn
   * tại) được đếm vào khóa trước khi kiểm mật khẩu. Địa chỉ nội bộ không bao giờ khớp. Session do `signInEmail` của
   * Better Auth cấp (gọi phía server, không qua HTTP).
   */
  async signInWithPassword(
    identifier: string,
    password: string,
    ip: string,
    requestHeaders: Headers,
  ): Promise<SignInResult> {
    const parsed = parseSignInIdentifier(identifier);
    // Khóa theo dạng đã chuẩn hóa (`0912…` và `+84 912…` là một); identifier sai dạng khóa theo chuỗi gõ vào.
    const limiterKey = parsed ? `${parsed.kind}:${parsed.value}` : `raw:${identifier.trim().toLowerCase()}`;
    await this.signInLimiter.reserve({ identifier: limiterKey, ip });

    const account = parsed ? await findAccountByIdentifier(this.db.orm, parsed) : null;
    if (!account) {
      // Chạy một lần băm để thời gian phản hồi không lộ việc tài khoản có tồn tại hay không.
      await (await this.auth.instance.$context).password.hash(password);
      throw await this.invalidCredentials(limiterKey, ip);
    }
    try {
      const { headers, response } = await this.auth.api.signInEmail({
        body: { email: account.email, password },
        headers: requestHeaders,
        returnHeaders: true,
      });
      await this.signInLimiter.clear(limiterKey);
      const user = response.user as typeof response.user & Pick<AuthSession['user'], 'consentedAt'>;
      return { consentRequired: !user.consentedAt, headers };
    } catch (err) {
      // `signInEmail` tự băm khi tài khoản không có mật khẩu; mọi lỗi nghiệp vụ của nó (sai mật khẩu, quá dài) là sai thông tin.
      if (isAPIError(err)) throw await this.invalidCredentials(limiterKey, ip);
      throw err;
    }
  }

  /** Tạo tài khoản đăng nhập được trong transaction `tx` của người gọi (đăng ký ở `flows`; Better Auth không rời `identity`). */
  createAccount(tx: Tx, input: CreateAccountInput): Promise<{ userId: string }> {
    return createAccount(tx, this.auth.instance, input);
  }

  /**
   * Cấp session cho tài khoản VỪA tạo bằng `createAccount` (đã commit), qua `signInEmail` phía server với đúng mật khẩu
   * vừa đặt. Không đếm vào khóa đăng nhập: người gọi đã qua giới hạn đăng ký, nên hàm này TỰ giới hạn phạm vi: chỉ cấp khi
   * dòng `accounts` `credential` của tài khoản được tạo trong `NEW_ACCOUNT_SESSION_WINDOW_SECONDS` giây gần đây VÀ tài
   * khoản chưa có session nào. Nhờ vậy nó không dùng được để thử mật khẩu hay mở phiên cho tài khoản có sẵn. Không đủ
   * điều kiện → ném lỗi thường (lỗi lập trình, không phải thông tin sai).
   */
  async issueSessionForNewAccount(
    userId: string,
    password: string,
    requestHeaders: IncomingHttpHeaders,
  ): Promise<{ headers: Headers }> {
    const { rows } = await this.db.orm.execute<{ email: string }>(sql`
      SELECT u.email FROM users u
      WHERE u.id = ${userId}
        AND EXISTS (
          SELECT 1 FROM accounts a
          WHERE a.user_id = u.id AND a.provider_id = 'credential'
            AND a.created_at > now() - make_interval(secs => ${NEW_ACCOUNT_SESSION_WINDOW_SECONDS})
        )
        AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id)`);
    const row = rows[0];
    if (!row) throw new Error('Không có tài khoản mới để cấp phiên');
    const { headers } = await this.auth.api.signInEmail({
      body: { email: row.email, password },
      headers: fromNodeHeaders(requestHeaders),
      returnHeaders: true,
    });
    return { headers };
  }

  private async invalidCredentials(limiterKey: string, ip: string): Promise<AppError> {
    return (
      (await this.signInLimiter.lockedAfterFailure({ identifier: limiterKey, ip })) ??
      new AppError(ErrorCode.INVALID_CREDENTIALS, 'Số điện thoại, email hoặc mật khẩu chưa đúng.')
    );
  }

  async signOut(requestHeaders: Headers): Promise<Headers> {
    const { headers } = await this.auth.api.signOut({ headers: requestHeaders, returnHeaders: true });
    return headers;
  }

  /** Ghi thời điểm đồng ý NĐ 13; gọi lại khi đã đồng ý thì giữ thời điểm cũ. */
  async recordConsent(session: AuthSession): Promise<Me> {
    await this.db.orm
      .update(users)
      .set({ consentedAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(users.id, session.user.id), isNull(users.consentedAt)));
    const [user] = await this.db.orm
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        name: users.name,
        consentedAt: users.consentedAt,
      })
      .from(users)
      .where(eq(users.id, session.user.id));
    if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, 'Bạn cần đăng nhập để tiếp tục.');
    return {
      id: user.id,
      email: realEmailOf(user.email),
      phone: user.phone,
      name: user.name,
      consentedAt: user.consentedAt?.toISOString() ?? null,
    };
  }

  toMe(session: AuthSession): Me {
    const consentedAt = session.user.consentedAt;
    return {
      id: session.user.id,
      email: realEmailOf(session.user.email),
      phone: session.user.phone ?? null,
      name: session.user.name,
      consentedAt: consentedAt ? new Date(consentedAt).toISOString() : null,
    };
  }

  private async mapOtpError(err: unknown, email: string): Promise<unknown> {
    if (!isAPIError(err)) return err;
    const code = (err.body as { code?: string } | undefined)?.code;
    switch (code) {
      case 'OTP_EXPIRED':
        return new AppError(ErrorCode.OTP_EXPIRED, 'Mã đã hết hạn.');
      case 'TOO_MANY_ATTEMPTS':
        return attemptsExceeded();
      case 'INVALID_OTP': {
        // Better Auth đã ghi lại lần sai vào phần `:attempts`; còn 0 lượt (lần sai thứ 5) hoặc không còn mã → hết hiệu lực.
        const remaining = await this.otpStore.remainingAttempts(email);
        if (remaining <= 0) return attemptsExceeded();
        const details: OtpInvalidDetails = { remainingAttempts: remaining };
        return new AppError(ErrorCode.OTP_INVALID, `Mã chưa đúng, còn ${remaining} lần.`, { details });
      }
      default:
        return err;
    }
  }
}

const attemptsExceeded = (): AppError =>
  new AppError(ErrorCode.OTP_ATTEMPTS_EXCEEDED, 'Mã đã hết hiệu lực. Hãy gửi mã mới.');
