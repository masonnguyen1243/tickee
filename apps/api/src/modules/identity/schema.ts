import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from '../../platform/db/index.js';

/*
 * Bảng của Better Auth (AD-19), do `identity` sở hữu. Khóa của object (users, sessions…) và tên thuộc tính
 * (emailVerified, expiresAt…) phải khớp đúng tên Better Auth dùng (`usePlural`), vì adapter Drizzle tìm bảng
 * và cột theo các tên này; tên cột trong DB là snake_case. PK do Postgres sinh (`uuidv7()`, `generateId: false`).
 */

const updatedAt = () => timestamptz('updated_at').notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: id(),
    /** Để rỗng với đăng nhập OTP (trước đây có thể lấy từ Google). */
    name: text('name').notNull().default(''),
    /**
     * Email đăng nhập. Tài khoản không nhập email mang địa chỉ nội bộ `@no-email.tickee.invalid` (`internal-email.ts`):
     * chỉ `realEmailOf` được dịch nó thành `null`, địa chỉ này không ra khỏi `identity`.
     */
    email: text('email').notNull().unique(),
    /** Số điện thoại đăng nhập, chuẩn hóa như `ContactPhone` (10 số, bắt đầu `0`); duy nhất khi khác `null`. */
    phone: text('phone'),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    /** Thời điểm đồng ý xử lý dữ liệu cá nhân (NĐ 13/2023); `null` = chưa đồng ý. */
    consentedAt: timestamptz('consented_at'),
    /**
     * Cờ Quản trị Tingee (AD-26). Chỉ CLI `admin:grant`/`admin:revoke` (role `tickee_migrator`) đổi. DB chặn UPDATE cột
     * này từ `tickee_app` (`UPDATE_PROTECTED_COLUMNS`); INSERT thì DB không chặn, chỉ dựa vào việc Better Auth không khai
     * báo trường nên không nhận từ input (user mới luôn mang mặc định `false`).
     */
    platformAdmin: boolean('platform_admin').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /**
     * Loại tài khoản (Story 11.1, AD-19): `owner_account` | `member_account` | `buyer_record`. Chỉ `identity` ghi. Trigger
     * `users_kind_guard` chặn mọi lần đổi trừ `buyer_record` → `owner_account` (đăng ký bằng email của dòng người mua);
     * `member_account` không bao giờ đổi loại, không dòng nào đổi thành `member_account`.
     */
    kind: text('kind', { enum: ['owner_account', 'member_account', 'buyer_record'] })
      .notNull()
      .default('owner_account'),
    /**
     * BTC sở hữu Tài khoản Thành viên; có khi và chỉ khi `kind = 'member_account'` (CHECK). Không FK: `identity` không phụ
     * thuộc mô-đun nào (AD-10). `tickee_app` không UPDATE được (`UPDATE_PROTECTED_COLUMNS`).
     */
    organizationId: uuid('organization_id'),
    /** Tên đăng nhập `<tiền tố>.<tên>` của Tài khoản Thành viên; unique tính cả dòng đã xóa (tên đã xóa không dùng lại). */
    username: text('username'),
    /** Tên hiển thị của Tài khoản Thành viên (Owner đặt). */
    displayName: text('display_name'),
    /** Owner khóa Tài khoản Thành viên ("Đã khóa"); `null` = đang dùng. */
    disabledAt: timestamptz('disabled_at'),
    /** Owner xóa Tài khoản Thành viên; dòng giữ lại cho tên trong lịch sử. */
    deletedAt: timestamptz('deleted_at'),
    /** `Idempotency-Key` của lệnh tạo Tài khoản Thành viên (Story 11.2); unique theo `organization_id`. */
    creationIdempotencyKey: text('creation_idempotency_key'),
    /**
     * Cơ sở của đồng ý NĐ 13: `self` (người dùng tự đồng ý) hoặc `owner_attested` (Owner xác nhận đã báo người dùng, lúc
     * tạo Tài khoản Thành viên). `null` khi chưa đồng ý.
     */
    consentBasis: text('consent_basis', { enum: ['self', 'owner_attested'] }),
    /**
     * Lần đăng nhập bằng mật khẩu thành công gần nhất (Story 11.2), mọi loại tài khoản; `null` = chưa từng. Chỉ `identity`
     * ghi, ở nhánh đăng nhập thành công. Trang Thành viên cấp BTC hiện "Đăng nhập gần nhất" của Tài khoản Thành viên.
     */
    lastSignedInAt: timestamptz('last_signed_in_at'),
  },
  (t) => [
    uniqueIndex('users_phone_key').on(t.phone).where(sql`${t.phone} IS NOT NULL`),
    uniqueIndex('users_username_key').on(t.username),
    uniqueIndex('users_organization_id_creation_idempotency_key_key')
      .on(t.organizationId, t.creationIdempotencyKey)
      .where(sql`${t.creationIdempotencyKey} IS NOT NULL`),
    // Danh sách Tài khoản Thành viên của một BTC (Story 11.2) và bộ đếm `MEMBER_ACCOUNTS_PER_ORG`.
    index('users_organization_id_idx').on(t.organizationId).where(sql`${t.organizationId} IS NOT NULL`),
    check('users_kind_check', sql`${t.kind} IN ('owner_account', 'member_account', 'buyer_record')`),
    check('users_member_account_organization_check', sql`(${t.kind} = 'member_account') = (${t.organizationId} IS NOT NULL)`),
    check('users_consent_basis_check', sql`${t.consentBasis} IS NULL OR ${t.consentBasis} IN ('self', 'owner_attested')`),
  ],
);

/**
 * Tiền tố tên đăng nhập của một BTC (Story 11.1, AD-19): ghi trong transaction tạo Tài khoản Thành viên đầu tiên của BTC
 * rồi không đổi; `prefix` unique toàn hệ thống. `organization_id` không FK (`identity` không phụ thuộc mô-đun nào).
 */
export const memberUsernamePrefixes = pgTable('member_username_prefixes', {
  organizationId: uuid('organization_id').primaryKey(),
  prefix: text('prefix').notNull().unique(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamptz('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamptz('access_token_expires_at'),
    refreshTokenExpiresAt: timestamptz('refresh_token_expires_at'),
    scope: text('scope'),
    /** Hash mật khẩu (hàm băm của Better Auth) ở dòng `provider_id = 'credential'`; `null` ở các dòng khác. */
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('accounts_user_id_idx').on(t.userId),
    uniqueIndex('accounts_provider_id_account_id_key').on(t.providerId, t.accountId),
  ],
);

export const verifications = pgTable(
  'verifications',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    /** Giá trị Better Auth lưu (đăng nhập bằng mã email đã gỡ; bảng giữ nguyên, không còn ai ghi). */
    value: text('value').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Unique theo `identifier` (giữ nguyên từ thời đăng nhập bằng mã email).
  (t) => [uniqueIndex('verifications_identifier_key').on(t.identifier)],
);

/** Nhật ký gửi OTP để giới hạn tần suất (NFR-6). Chỉ lưu HMAC, không bao giờ lưu email hay IP dạng rõ. */
export const otpSendEvents = pgTable(
  'otp_send_events',
  {
    id: id(),
    emailHmac: text('email_hmac').notNull(),
    ipHmac: text('ip_hmac').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('otp_send_events_email_hmac_created_at_idx').on(t.emailHmac, t.createdAt),
    index('otp_send_events_ip_hmac_created_at_idx').on(t.ipHmac, t.createdAt),
  ],
);

/**
 * Lần xác minh mã sai (NFR-6, khóa theo ngày): quá `OTP_DAILY_FAILURE_LIMIT` lần trong 24 giờ thì email bị khóa
 * gửi và xác minh. Chỉ lưu HMAC của email.
 */
export const otpVerifyFailures = pgTable(
  'otp_verify_failures',
  {
    id: id(),
    emailHmac: text('email_hmac').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('otp_verify_failures_email_hmac_created_at_idx').on(t.emailHmac, t.createdAt)],
);

/**
 * Lần đăng nhập bằng mật khẩu (mỗi dòng là một lượt thử còn trong cửa sổ 15 phút; đăng nhập đúng thì xóa các dòng của
 * `identifier` đó). Quá `SIGN_IN_*_LIMIT` lượt thì `identifier` hoặc IP bị khóa. Chỉ lưu HMAC, không lưu số điện thoại,
 * email hay IP dạng rõ.
 */
export const signInAttempts = pgTable(
  'sign_in_attempts',
  {
    id: id(),
    identifierHmac: text('identifier_hmac').notNull(),
    ipHmac: text('ip_hmac').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('sign_in_attempts_identifier_hmac_created_at_idx').on(t.identifierHmac, t.createdAt),
    index('sign_in_attempts_ip_hmac_created_at_idx').on(t.ipHmac, t.createdAt),
  ],
);

/**
 * Khóa đăng nhập đang có hiệu lực: một dòng cho mỗi `identifier` (HMAC của `identifier:<khóa>`) hoặc IP (HMAC của
 * `ip:<ip>`) đã chạm ngưỡng, `locked_until` là thời điểm được thử lại. Ghi dưới khóa advisory của bộ đếm; KHÔNG viết lại
 * `created_at` của `sign_in_attempts` (hai lượt UPDATE chéo từng gây deadlock). Chỉ lưu HMAC.
 */
export const signInLocks = pgTable('sign_in_locks', {
  keyHmac: text('key_hmac').primaryKey(),
  lockedUntil: timestamptz('locked_until').notNull(),
});

/**
 * Lần đăng ký thành công theo IP (`POST /v1/identity/register`): quá `REGISTER_LIMITS.perIp` lần trong `windowSeconds` thì
 * IP đó bị chặn đăng ký. Chỉ lưu HMAC của IP; dòng được nhả (xóa) khi đăng ký bị từ chối vì trùng.
 */
export const registerAttempts = pgTable(
  'register_attempts',
  {
    id: id(),
    ipHmac: text('ip_hmac').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('register_attempts_ip_hmac_created_at_idx').on(t.ipHmac, t.createdAt)],
);

/**
 * Dữ liệu cũ của đăng nhập Google (đã bỏ): lần bắt đầu giới hạn theo IP, chỉ lưu HMAC của IP. Không còn ghi; giữ bảng
 * để không phải migration, `IdentityJanitor` vẫn dọn dòng còn sót.
 */
export const googleStartEvents = pgTable(
  'google_start_events',
  {
    id: id(),
    ipHmac: text('ip_hmac').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('google_start_events_ip_hmac_created_at_idx').on(t.ipHmac, t.createdAt)],
);

/**
 * ĐÃ NGỪNG DÙNG từ khi xác nhận lại bằng mật khẩu: không còn code nào ghi vào bảng này (giữ định nghĩa để drizzle-kit
 * không sinh migration xóa bảng; janitor vẫn dọn dòng còn sót).
 * Mã xác nhận lại qua email (Story 2.13): mỗi user tối đa một mã đang chờ (gửi mã mới thì thay mã cũ), hết hạn sau `REAUTH_TTL_SECONDS`, tối đa `OTP_MAX_ATTEMPTS` lần nhập sai. Chỉ lưu HMAC của mã (gắn với user);
 * dùng đúng thì xóa dòng.
 */
export const reauthCodes = pgTable('reauth_codes', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamptz('expires_at').notNull(),
});

/**
 * Mã đặt lại mật khẩu (spec 6.5): mỗi email tối đa một mã đang chờ (xin mã mới thì thay mã cũ), hết hạn sau
 * `PASSWORD_RESET_TTL_SECONDS`, tối đa `OTP_MAX_ATTEMPTS` lần nhập sai. Khóa theo HMAC của email (không lưu email thô);
 * `code_hash` là HMAC của mã gắn với email, không bao giờ lưu mã. Email KHÔNG có tài khoản đặt lại được (không có tài
 * khoản, dòng người mua) vẫn có một dòng "mồi" (`user_id` NULL, `code_hash` ngẫu nhiên không ai biết, không gửi thư) để
 * bước xác nhận trả lỗi y hệt email thật, nên không dùng làm công cụ dò email nào có tài khoản. Dùng đúng thì xóa dòng.
 */
export const passwordResetCodes = pgTable('password_reset_codes', {
  emailHmac: text('email_hmac').primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamptz('expires_at').notNull(),
});

/**
 * Lượt nhập mật khẩu ở bước xác nhận lại hoặc đổi mật khẩu (mỗi dòng một lượt còn trong cửa sổ 15 phút; đúng thì xóa các
 * dòng của user). Quá `REAUTH_MAX_FAILURES` lượt thì tài khoản bị khóa tới khi lượt cũ nhất rời cửa sổ.
 */
export const reauthAttempts = pgTable(
  'reauth_attempts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [index('reauth_attempts_user_id_created_at_idx').on(t.userId, t.createdAt)],
);

/**
 * Lần xác nhận lại đã cấp (Story 2.13): gắn user và session, hết hạn sau `REAUTH_TTL_SECONDS`, dùng một lần
 * (`used_at`). Chỉ lưu SHA-256 của token (token 256 bit ngẫu nhiên chỉ nằm trong response và header của request thao
 * tác). Session bị xóa (đăng xuất) thì lần xác nhận đi theo.
 */
export const reauthGrants = pgTable(
  'reauth_grants',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamptz('expires_at').notNull(),
    usedAt: timestamptz('used_at'),
    createdAt: createdAt(),
    /**
     * Phạm vi (Story 11.2, AD-26): `null` = grant dùng một lần như cũ (`consumeReauth`, `assertReauth`);
     * `member_accounts` = grant nhóm Tài khoản Thành viên, không bao giờ đặt `used_at`, hết ở `expires_at`, chỉ
     * `assertReauthGroup` nhận.
     */
    scope: text('scope', { enum: ['member_accounts'] }),
  },
  (t) => [
    index('reauth_grants_session_id_idx').on(t.sessionId),
    index('reauth_grants_user_id_idx').on(t.userId),
    check('reauth_grants_scope_check', sql`${t.scope} IS NULL OR ${t.scope} IN ('member_accounts')`),
  ],
);

/**
 * Lần tạo Tài khoản Thành viên thành công theo Owner (Story 11.2, AD-31): bộ đếm `MEMBER_ACCOUNT_CREATE_LIMITS` (cửa sổ
 * trượt, gộp mọi BTC của Owner). Ghi trong transaction tạo (rollback thì không đếm). `owner_user_id` không FK: dòng chỉ
 * sống trong cửa sổ, `IdentityJanitor` dọn dòng cũ.
 */
export const memberAccountCreations = pgTable(
  'member_account_creations',
  {
    id: id(),
    ownerUserId: uuid('owner_user_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('member_account_creations_owner_user_id_created_at_idx').on(t.ownerUserId, t.createdAt)],
);

/** Schema truyền cho adapter Drizzle của Better Auth. */
export const authSchema = { users, sessions, accounts, verifications };
