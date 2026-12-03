import { LOGIN_PATH, OTP_LENGTH, OTP_MAX_ATTEMPTS, PASSWORD_MAX, PASSWORD_MIN } from '@tickee/contracts';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { emailOTP } from 'better-auth/plugins/email-otp';
import type { Database } from '../../platform/db/index.js';
import type { EmailTransport } from '../../platform/email/index.js';
import { logBetterAuth } from './better-auth-logger.js';
import type { IdentityConfig } from './identity.config.js';
import { buildOtpEmail } from './otp-email.js';
import { EmailDeliveryError, otpDelivery } from './otp-delivery.js';
import { authSchema } from './schema.js';

/** Better Auth mount dưới REST `/v1` (không đường dẫn HTTP nào mở ra ngoài, xem `auth-http-gate.ts`). */
export const AUTH_BASE_PATH = '/v1/auth';

/** OTP hết hạn sau 300 giây (AD-19). */
export const OTP_EXPIRES_IN_SECONDS = 300;

/** Better Auth (AD-19) — nơi duy nhất cấp session. Chỉ được dựng trong mô-đun `identity`. */
export function createAuth(config: IdentityConfig, db: Database, emailTransport: EmailTransport) {
  return betterAuth({
    appName: 'Tickee',
    baseURL: config.API_PUBLIC_URL,
    basePath: AUTH_BASE_PATH,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.WEB_ORIGIN],
    database: drizzleAdapter(db.orm, { provider: 'pg', usePlural: true, schema: authSchema }),
    user: {
      additionalFields: {
        // Chỉ `POST /v1/identity/consent` ghi cột này; client không tự đặt được.
        consentedAt: { type: 'date', required: false, input: false },
        // Số điện thoại đăng nhập; chỉ `accounts.ts` ghi, client không tự đặt được.
        phone: { type: 'string', required: false, input: false },
      },
    },
    // Chỉ để `signInEmail` (gọi phía server trong `IdentityService`) và hàm băm có hiệu lực; không `/v1/auth/*` nào mở
    // ra ngoài. Quy tắc mật khẩu mới (chữ in hoa, ký tự đặc biệt) do schema `Password` của contracts áp ở API.
    // `autoSignIn: false`: không đường nào tự cấp phiên sau khi tạo tài khoản.
    emailAndPassword: { enabled: true, minPasswordLength: PASSWORD_MIN, maxPasswordLength: PASSWORD_MAX, autoSignIn: false },
    // Không bật `session.cookieCache` hay `secondaryStorage`: session bị hủy bằng cách xóa dòng `sessions`, nên mỗi
    // request phải đọc session từ DB.
    // Lỗi do Better Auth tự xử lý về màn đăng nhập của web, không về `/v1/auth/error` (đã bị cổng HTTP chặn).
    onAPIError: { errorURL: `${config.WEB_ORIGIN}${LOGIN_PATH}` },
    // Không tự xóa verification hết hạn của người khác mỗi lần tra: nếu xóa, người nhập mã đã hết hạn
    // nhận `INVALID_OTP` thay vì `OTP_EXPIRED`. Bản ghi bị thay khi gửi mã mới hoặc bị tiêu khi xác minh.
    verification: { disableCleanup: true },
    // Giới hạn gửi mã đếm trong Postgres ở `OtpRateLimiter`, không dùng rate limiter của Better Auth.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    logger: { level: 'warn', log: logBetterAuth },
    advanced: {
      database: { generateId: false },
      cookiePrefix: 'tickee',
      // Áp cho mọi cookie của Better Auth (session OTP).
      // httpOnly + SameSite=Lax là mặc định của Better Auth; Secure (và tiền tố `__Secure-`) khi api chạy HTTPS,
      // theo URL công khai chứ không theo NODE_ENV (staging HTTPS cũng phải có Secure).
      useSecureCookies: new URL(config.API_PUBLIC_URL).protocol === 'https:',
      ...(config.AUTH_COOKIE_DOMAIN
        ? { crossSubDomainCookies: { enabled: true, domain: config.AUTH_COOKIE_DOMAIN } }
        : {}),
    },
    plugins: [
      emailOTP({
        otpLength: OTP_LENGTH,
        expiresIn: OTP_EXPIRES_IN_SECONDS,
        allowedAttempts: OTP_MAX_ATTEMPTS,
        storeOTP: 'hashed',
        resendStrategy: 'rotate',
        async sendVerificationOTP({ email, otp }) {
          try {
            await emailTransport.send({ to: email, ...buildOtpEmail(otp, OTP_EXPIRES_IN_SECONDS) });
          } catch (cause) {
            const failure = new EmailDeliveryError(cause);
            const state = otpDelivery.getStore();
            if (state) state.failure = failure;
            throw failure;
          }
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth['$Infer']['Session'];
