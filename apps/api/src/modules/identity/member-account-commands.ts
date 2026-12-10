import {
  AccountKind,
  ConsentBasis,
  ErrorCode,
  MEMBER_ACCOUNT_CREATE_LIMITS,
  MEMBER_ACCOUNTS_PER_ORG,
  type RateLimitedDetails,
  type UsernamePrefixLockedDetails,
} from '@tickee/contracts';
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm';
import { uniqueViolation, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock, hmacHex, hmacKeyOf, retryAfterSeconds } from '../../platform/rate-limit/index.js';
import { revokeAllSessions } from './accounts.js';
import { newInternalEmail } from './internal-email.js';
import { memberAccountScope, type LockedMemberAccount } from './member-accounts.js';
import {
  accounts,
  memberAccountCreations,
  memberUsernamePrefixes,
  signInLocks,
  users,
} from './schema.js';
import { clearSignInLockouts, signInLimiterKey, signInUserKey } from './sign-in-rate-limit.js';

/*
 * Lệnh vòng đời Tài khoản Thành viên (Story 11.2, AD-13, AD-19, AD-30). Chỉ `identity` ghi các cột của `member_account`
 * (`username`, `display_name`, `disabled_at`, `deleted_at`, `creation_idempotency_key`); `kind` không bao giờ đổi. Mọi
 * hàm chạy trong `tx` của bên gọi (`flows/member-accounts.flow.ts`), sau khi bên gọi đã kiểm lại Owner và khóa theo thứ tự
 * toàn cục `organizations` → `member_username_prefixes` → `users` → `event_members`. Mật khẩu không bao giờ rời hàm (chỉ
 * hash được ghi).
 */

/** `provider_id` của dòng `accounts` giữ mật khẩu (tên do Better Auth quy định). */
const CREDENTIAL_PROVIDER = 'credential';

const USERNAME_KEY = 'users_username_key';
const PREFIX_KEY = 'member_username_prefixes_prefix_unique';

/** Một Tài khoản Thành viên vừa tạo (hoặc đã có theo `Idempotency-Key`). */
export interface CreatedMemberAccount {
  id: string;
  username: string;
  displayName: string;
  /** `false`: tài khoản đã có từ request trước cùng `Idempotency-Key` (không tạo gì). */
  created: boolean;
}

export interface CreateMemberAccountRowInput {
  organizationId: string;
  /** Owner tạo (bộ đếm `MEMBER_ACCOUNT_CREATE_LIMITS`). */
  ownerUserId: string;
  /** Phần tên sau dấu chấm, đã chuẩn hóa. */
  name: string;
  /** Tiền tố gửi lên, đã chuẩn hóa; bắt buộc khi BTC chưa có tiền tố. */
  prefix: string | undefined;
  displayName: string;
  /** Hash mật khẩu (băm ngoài transaction bằng `MemberAccountPort.hashPassword`). */
  passwordHash: string;
  /** `Idempotency-Key` đã chuẩn hóa (chữ thường). */
  idempotencyKey: string;
}

const usernameTaken = () =>
  new AppError(ErrorCode.USERNAME_TAKEN, 'Tên đăng nhập này đã được dùng, kể cả bởi tài khoản đã xóa. Chọn tên khác.');
const prefixTaken = () =>
  new AppError(ErrorCode.USERNAME_PREFIX_TAKEN, 'Tiền tố này đã được BTC khác dùng. Chọn tiền tố khác.');
const prefixLocked = (prefix: string) => {
  const details: UsernamePrefixLockedDetails = { prefix };
  return new AppError(ErrorCode.USERNAME_PREFIX_LOCKED, `BTC đã chốt tiền tố ${prefix}. Kiểm tra lại tên đăng nhập.`, {
    details,
  });
};
const prefixRequired = () =>
  new AppError(ErrorCode.VALIDATION_FAILED, 'Yêu cầu không hợp lệ.', {
    details: { issues: [{ path: 'prefix', code: 'invalid_type' }] },
  });

/** Tài khoản đã tạo theo `Idempotency-Key` của BTC (kể cả đã khóa hay đã xóa sau đó), hoặc `null`. */
export async function memberAccountByIdempotencyKey(
  db: DbExecutor,
  organizationId: string,
  idempotencyKey: string,
): Promise<CreatedMemberAccount | null> {
  const [row] = await db
    .select({ id: users.id, username: users.username, displayName: users.displayName })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), eq(users.creationIdempotencyKey, idempotencyKey)));
  return row ? { id: row.id, username: row.username ?? '', displayName: row.displayName ?? '', created: false } : null;
}

/**
 * Tạo một Tài khoản Thành viên trong `tx` của bên gọi, đã khóa dòng BTC `FOR UPDATE` (các lệnh tạo của cùng BTC chạy
 * tuần tự). Thứ tự:
 * 1. cùng `Idempotency-Key` đã tạo → trả tài khoản đó (`created: false`), không kiểm gì thêm, không ghi gì;
 * 2. giới hạn theo Owner (`MEMBER_ACCOUNT_CREATE_LIMITS`, khóa advisory theo Owner) → `429 RATE_LIMITED`;
 * 3. tiền tố: BTC đã chốt mà gửi khác → `409 USERNAME_PREFIX_LOCKED`; chưa chốt mà thiếu → `400 VALIDATION_FAILED`;
 *    thuộc BTC khác (kể cả vỡ unique khi BTC khác commit trước) → `409 USERNAME_PREFIX_TAKEN`; chưa chốt thì ghi;
 * 4. đủ `MEMBER_ACCOUNTS_PER_ORG` tài khoản chưa xóa → `409 MEMBER_ACCOUNT_LIMIT`;
 * 5. tên đăng nhập đã có (kể cả đã xóa) → `409 USERNAME_TAKEN`;
 * 6. chèn `users` (`member_account`, `consent_basis = 'owner_attested'`), dòng `accounts` `credential`, một dòng đếm.
 * Lệnh chèn có thể vỡ unique đi trong savepoint để dịch thành mã lỗi mà không hỏng `tx`.
 */
export async function createMemberAccountRow(tx: Tx, input: CreateMemberAccountRowInput): Promise<CreatedMemberAccount> {
  const { organizationId } = input;
  const existing = await memberAccountByIdempotencyKey(tx, organizationId, input.idempotencyKey);
  if (existing) return existing;

  await assertCreateRate(tx, input.ownerUserId);
  const prefix = await claimPrefix(tx, organizationId, input.prefix);

  const [active] = await tx
    .select({ n: count() })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), isNull(users.deletedAt)));
  if ((active?.n ?? 0) >= MEMBER_ACCOUNTS_PER_ORG) {
    throw new AppError(
      ErrorCode.MEMBER_ACCOUNT_LIMIT,
      `BTC đã có ${MEMBER_ACCOUNTS_PER_ORG} tài khoản. Xóa tài khoản không dùng để tạo thêm.`,
    );
  }

  const username = `${prefix}.${input.name}`;
  const [holder] = await tx.select({ id: users.id }).from(users).where(eq(users.username, username));
  if (holder) throw usernameTaken();

  let userId: string;
  try {
    userId = await tx.transaction(async (sp) => {
      const [created] = await sp
        .insert(users)
        .values({
          name: input.displayName,
          email: newInternalEmail(),
          emailVerified: false,
          kind: AccountKind.MEMBER_ACCOUNT,
          organizationId,
          username,
          displayName: input.displayName,
          consentedAt: sql`now()`,
          consentBasis: ConsentBasis.OWNER_ATTESTED,
          creationIdempotencyKey: input.idempotencyKey,
        })
        .returning({ id: users.id });
      if (!created) throw new Error('INSERT users không trả về dòng nào');
      await sp.insert(accounts).values({
        userId: created.id,
        accountId: created.id,
        providerId: CREDENTIAL_PROVIDER,
        password: input.passwordHash,
      });
      return created.id;
    });
  } catch (err) {
    // Tên vừa được BTC khác chèn (chờ bên kia commit rồi vỡ unique). Vỡ `IDEMPOTENCY_KEY` không xảy ra: bên gọi đã khóa
    // dòng BTC nên lệnh cùng khóa chạy tuần tự và lần sau thấy tài khoản ở bước 1.
    if (uniqueViolation(err) === USERNAME_KEY) throw usernameTaken();
    throw err;
  }
  await tx.insert(memberAccountCreations).values({ ownerUserId: input.ownerUserId });
  return { id: userId, username, displayName: input.displayName, created: true };
}

/** Giới hạn tạo theo Owner (gộp mọi BTC), dưới khóa advisory của Owner: request song song không cùng lọt quá trần. */
async function assertCreateRate(tx: Tx, ownerUserId: string): Promise<void> {
  const { perOwner, windowSeconds } = MEMBER_ACCOUNT_CREATE_LIMITS;
  await advisoryLock(tx, `member-account-create:${ownerUserId}`);
  const retryAfter = await retryAfterSeconds(tx, {
    createdAt: memberAccountCreations.createdAt,
    rules: [{ match: eq(memberAccountCreations.ownerUserId, ownerUserId), limit: perOwner, windowSeconds }],
  });
  if (retryAfter === null) return;
  const details: RateLimitedDetails = { retryAfterSeconds: retryAfter };
  throw new AppError(ErrorCode.RATE_LIMITED, 'Bạn vừa tạo nhiều tài khoản. Vui lòng thử lại sau.', { details });
}

/** Tiền tố của BTC: đã chốt thì kiểm khớp; chưa thì ghi tiền tố gửi lên (khóa dòng tiền tố của BTC `FOR UPDATE`). */
async function claimPrefix(tx: Tx, organizationId: string, requested: string | undefined): Promise<string> {
  const [locked] = await tx
    .select({ prefix: memberUsernamePrefixes.prefix })
    .from(memberUsernamePrefixes)
    .where(eq(memberUsernamePrefixes.organizationId, organizationId))
    .for('update');
  if (locked) {
    if (requested !== undefined && requested !== locked.prefix) throw prefixLocked(locked.prefix);
    return locked.prefix;
  }
  if (requested === undefined) throw prefixRequired();
  const [other] = await tx
    .select({ organizationId: memberUsernamePrefixes.organizationId })
    .from(memberUsernamePrefixes)
    .where(and(eq(memberUsernamePrefixes.prefix, requested), ne(memberUsernamePrefixes.organizationId, organizationId)));
  if (other) throw prefixTaken();
  try {
    // BTC khác đang chèn cùng tiền tố: lệnh này chờ tới khi bên kia commit rồi vỡ unique (→ `USERNAME_PREFIX_TAKEN`).
    await tx.transaction((sp) => sp.insert(memberUsernamePrefixes).values({ organizationId, prefix: requested }));
  } catch (err) {
    if (uniqueViolation(err) === PREFIX_KEY) throw prefixTaken();
    throw err;
  }
  return requested;
}

/** "Khóa": đặt `disabled_at`. Đã khóa → `false`, không ghi gì. Không xóa session (request kế tiếp gặp `MemberAccountGuard`). */
export async function disableMemberAccount(tx: Tx, account: LockedMemberAccount): Promise<boolean> {
  if (account.disabled) return false;
  await tx.update(users).set({ disabledAt: sql`now()`, updatedAt: sql`now()` }).where(eq(users.id, account.id));
  return true;
}

/** "Mở khóa": xóa `disabled_at` và mọi session còn sót. Đang mở → `false`, không ghi gì. */
export async function enableMemberAccount(tx: Tx, account: LockedMemberAccount): Promise<boolean> {
  if (!account.disabled) return false;
  await tx.update(users).set({ disabledAt: null, updatedAt: sql`now()` }).where(eq(users.id, account.id));
  await revokeAllSessions(tx, account.id);
  return true;
}

/**
 * "Đặt lại mật khẩu": thay hash ở dòng `accounts` `credential` và xóa mọi session của tài khoản. Bên gọi đã khóa dòng
 * `users` `FOR UPDATE` (đăng nhập đang chạy đọc lại dưới `FOR SHARE` rồi hủy phiên vừa cấp, xem `credentialUnchanged`).
 */
export async function resetMemberAccountPassword(tx: Tx, account: LockedMemberAccount, passwordHash: string): Promise<void> {
  await tx
    .insert(accounts)
    .values({ userId: account.id, accountId: account.id, providerId: CREDENTIAL_PROVIDER, password: passwordHash })
    .onConflictDoUpdate({
      target: [accounts.providerId, accounts.accountId],
      set: { password: passwordHash, updatedAt: sql`now()` },
    });
  await tx.update(users).set({ updatedAt: sql`now()` }).where(eq(users.id, account.id));
  await revokeAllSessions(tx, account.id);
}

/** "Xóa": đặt `deleted_at` (dòng giữ lại cho tên trong lịch sử) và xóa mọi session. */
export async function markMemberAccountDeleted(tx: Tx, account: LockedMemberAccount): Promise<void> {
  await tx.update(users).set({ deletedAt: sql`now()`, updatedAt: sql`now()` }).where(eq(users.id, account.id));
  await revokeAllSessions(tx, account.id);
}

/** Khóa HMAC của bộ đếm đăng nhập (cùng nhãn với `sign-in-rate-limit.ts`). */
const signInKeyOf = (secret: string): Buffer => hmacKeyOf(secret, 'identity.sign-in-attempts');

/** Hai khóa đăng nhập theo tài khoản của một Tài khoản Thành viên: `username:<tên>` và `user:<id>`. */
function accountLockHmacs(key: Buffer, account: { id: string; username: string }): string[] {
  return [
    hmacHex(key, `identifier:${signInLimiterKey('username', account.username)}`),
    hmacHex(key, `identifier:${signInUserKey(account.id)}`),
  ];
}

/**
 * "Gỡ tạm khóa": đang có khóa `username:<tên>` hoặc `user:<id>` còn hiệu lực → xóa bộ đếm và khóa của hai khóa đó (không
 * đụng khóa theo IP), trả `true`; không tạm khóa → `false`, không ghi gì.
 */
export async function unlockMemberAccountSignIn(tx: Tx, secret: string, account: LockedMemberAccount): Promise<boolean> {
  const hmacs = accountLockHmacs(signInKeyOf(secret), account);
  const [locked] = await tx
    .select({ key: signInLocks.keyHmac })
    .from(signInLocks)
    .where(and(inArray(signInLocks.keyHmac, hmacs), gt(signInLocks.lockedUntil, sql`now()`)))
    .limit(1);
  if (!locked) return false;
  await clearSignInLockouts(tx, secret, { email: null, phone: null, username: account.username, userId: account.id });
  return true;
}

/** Một dòng danh sách Tài khoản Thành viên (chưa ghép Sự kiện). */
export interface MemberAccountRow {
  id: string;
  username: string;
  displayName: string;
  disabled: boolean;
  signInLocked: boolean;
  lastSignedInAt: Date | null;
}

export interface MemberAccountRows {
  prefix: string | null;
  accounts: MemberAccountRow[];
}

/**
 * Mọi Tài khoản Thành viên chưa xóa của BTC (tạo trước đứng trước) kèm tiền tố đã chốt. `signInLocked`: đang có khóa
 * đăng nhập `username:<tên>` hoặc `user:<id>` còn hiệu lực.
 */
export async function memberAccountsOf(db: DbExecutor, secret: string, organizationId: string): Promise<MemberAccountRows> {
  const [prefixRow] = await db
    .select({ prefix: memberUsernamePrefixes.prefix })
    .from(memberUsernamePrefixes)
    .where(eq(memberUsernamePrefixes.organizationId, organizationId));
  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      disabledAt: users.disabledAt,
      lastSignedInAt: users.lastSignedInAt,
    })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), isNull(users.deletedAt)))
    .orderBy(asc(users.createdAt), asc(users.id));
  const key = signInKeyOf(secret);
  const hmacsOf = new Map(rows.map((row) => [row.id, accountLockHmacs(key, { id: row.id, username: row.username ?? '' })]));
  const allHmacs = [...hmacsOf.values()].flat();
  const lockedKeys = new Set<string>();
  if (allHmacs.length > 0) {
    const locks = await db
      .select({ key: signInLocks.keyHmac })
      .from(signInLocks)
      .where(and(inArray(signInLocks.keyHmac, allHmacs), gt(signInLocks.lockedUntil, sql`now()`)));
    for (const lock of locks) lockedKeys.add(lock.key);
  }
  return {
    prefix: prefixRow?.prefix ?? null,
    accounts: rows.map((row) => ({
      id: row.id,
      username: row.username ?? '',
      displayName: row.displayName ?? '',
      disabled: row.disabledAt !== null,
      signInLocked: (hmacsOf.get(row.id) ?? []).some((hmac) => lockedKeys.has(hmac)),
      lastSignedInAt: row.lastSignedInAt,
    })),
  };
}

/**
 * Tên đăng nhập của các Tài khoản Thành viên `userIds` thuộc BTC `organizationId` (kể cả đã khóa, đã xóa), cho email tóm
 * tắt của `organizer`. Id lạ hay của BTC khác không có trong kết quả.
 */
export async function memberAccountUsernamesOf(
  db: DbExecutor,
  organizationId: string,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(and(memberAccountScope({ organizationId }), inArray(users.id, ids), isNotNull(users.username)));
  return new Map(rows.map((row) => [row.id, row.username ?? '']));
}

/** Dọn dòng đếm tạo Tài khoản Thành viên đã ra khỏi cửa sổ (cho `IdentityJanitor`). */
export async function purgeMemberAccountCreations(db: DbExecutor): Promise<void> {
  await db
    .delete(memberAccountCreations)
    .where(
      lte(
        memberAccountCreations.createdAt,
        sql`now() - make_interval(secs => ${MEMBER_ACCOUNT_CREATE_LIMITS.windowSeconds})`,
      ),
    );
}
