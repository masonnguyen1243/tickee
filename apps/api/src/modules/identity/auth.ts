import { LOGIN_PATH, PASSWORD_MAX, PASSWORD_MIN } from '@tickee/contracts';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Database } from '../../platform/db/index.js';
import { logBetterAuth } from './better-auth-logger.js';
import type { IdentityConfig } from './identity.config.js';
import { authSchema } from './schema.js';

/** Better Auth mount dưới REST `/v1` (không đường dẫn HTTP nào mở ra ngoài, xem `auth-http-gate.ts`). */
export const AUTH_BASE_PATH = '/v1/auth';

/** Better Auth (AD-19) — nơi duy nhất cấp session. Chỉ được dựng trong mô-đun `identity`. */
export function createAuth(config: IdentityConfig, db: Database) {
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
        // Tài khoản Thành viên (Story 11.1, AD-19): `MemberAccountGuard` và `Me` đọc các cột này từ session (Better Auth đọc
        // lại dòng `users` ở mỗi request). Chỉ `identity` ghi; client không tự đặt được.
        kind: { type: 'string', required: false, input: false },
        organizationId: { type: 'string', required: false, input: false },
        username: { type: 'string', required: false, input: false },
        displayName: { type: 'string', required: false, input: false },
        disabledAt: { type: 'date', required: false, input: false },
        deletedAt: { type: 'date', required: false, input: false },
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
    // Không tự xóa verification khi tra: dọn rác do job `identity.purge-expired` lo.
    verification: { disableCleanup: true },
    // Mọi giới hạn tần suất đếm trong Postgres (`SignInRateLimiter`, `OtpRateLimiter`…), không dùng bộ giới hạn của Better Auth.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    logger: { level: 'warn', log: logBetterAuth },
    advanced: {
      database: { generateId: false },
      cookiePrefix: 'tickee',
      // Áp cho mọi cookie của Better Auth (cookie session).
      // httpOnly + SameSite=Lax là mặc định của Better Auth; Secure (và tiền tố `__Secure-`) khi api chạy HTTPS,
      // theo URL công khai chứ không theo NODE_ENV (staging HTTPS cũng phải có Secure).
      useSecureCookies: new URL(config.API_PUBLIC_URL).protocol === 'https:',
      ...(config.AUTH_COOKIE_DOMAIN
        ? { crossSubDomainCookies: { enabled: true, domain: config.AUTH_COOKIE_DOMAIN } }
        : {}),
    },
    // Không plugin nào: không `emailOTP` (không còn đăng nhập hay tự tạo tài khoản bằng mã email; đặt lại mật khẩu dùng
    // bảng `password_reset_codes` riêng). Bảng `verifications` giữ nguyên cho Better Auth và dữ liệu cũ.
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth['$Infer']['Session'];
