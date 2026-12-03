import { ErrorCode, PASSWORD_MAX, PASSWORD_MIN } from '@tickee/contracts';
import { hashPassword as defaultHashPassword } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { advisoryLock } from '../../platform/rate-limit/index.js';
import type { Auth } from './auth.js';
import { isInternalEmail, newInternalEmail } from './internal-email.js';
import { accounts, sessions, users } from './schema.js';

/** `provider_id` của dòng `accounts` giữ mật khẩu (tên do Better Auth quy định). */
const CREDENTIAL_PROVIDER = 'credential';

export interface CreateAccountInput {
  name: string;
  /** Đã chuẩn hóa như `ContactPhone`; `null` = không có số. */
  phone: string | null;
  /** Đã chuẩn hóa như `EmailAddress`; `null` = tài khoản không email (mang địa chỉ nội bộ). */
  email: string | null;
  password: string;
  /** Đã đồng ý NĐ 13 ngay lúc đăng ký. */
  consented: boolean;
}

/**
 * Quy tắc nhận diện "dòng người mua": dòng `users` do `findOrCreateUserByEmail` tạo để gắn Đơn và Vé, chưa là tài khoản
 * của ai. Đúng khi dòng KHÔNG có bất kỳ dòng `accounts` nào, không số điện thoại, tên rỗng, chưa đồng ý NĐ 13, không là
 * Quản trị Tingee, không từng có phiên (còn dòng `sessions`), không là thành viên BTC và không là CTV của Sự kiện nào.
 * Đăng ký bằng email của dòng như vậy thì dùng lại dòng đó; mọi dòng khác thì email là `EMAIL_IN_USE`.
 * Gọi trong transaction, sau khi đã khóa dòng (`FOR UPDATE`).
 */
export async function isBuyerRow(tx: Tx, userId: string): Promise<boolean> {
  const result = await tx.execute<{ ok: boolean }>(sql`
    SELECT true AS ok FROM users u
    WHERE u.id = ${userId}
      AND u.phone IS NULL AND u.name = '' AND u.consented_at IS NULL AND NOT u.platform_admin
      AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM members m WHERE m.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM checkers c WHERE c.user_id = u.id)
  `);
  return result.rows.length > 0;
}

/**
 * Chặn mật khẩu ngoài khoảng cho phép trước khi băm (lớp phòng thủ thứ hai: người gọi vẫn phải kiểm bằng `Password`).
 * Chỉ kiểm độ dài; chữ in hoa và ký tự đặc biệt do `Password` ở contracts áp.
 */
function assertPasswordLength(password: string): void {
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new AppError(ErrorCode.VALIDATION_FAILED, `Mật khẩu phải từ ${PASSWORD_MIN} đến ${PASSWORD_MAX} ký tự.`);
  }
}

async function hashPassword(auth: Auth, password: string): Promise<string> {
  assertPasswordLength(password);
  return (await auth.$context).password.hash(password);
}

/**
 * Tạo tài khoản đăng nhập được (`users` + `accounts` `credential`) trong transaction của người gọi, bằng hàm băm của
 * Better Auth (`signUpEmail` không chạy được trong `tx` của ta và trả phản hồi chung cho email trùng nên không dùng).
 * Số điện thoại và email trùng → `PHONE_IN_USE` / `EMAIL_IN_USE`. Khóa advisory theo số và theo email, nên hai đăng ký
 * đồng thời cùng số hay cùng email xếp hàng: bên sau thấy dòng của bên trước và nhận lỗi, không bao giờ lỗi unique 500.
 */
export async function createAccount(tx: Tx, auth: Auth, input: CreateAccountInput): Promise<{ userId: string }> {
  // Email thuộc miền nội bộ chỉ do `newInternalEmail` tạo; không ai được đăng ký bằng nó (sẽ bị dịch thành "không email").
  if (input.email && isInternalEmail(input.email)) {
    throw new AppError(ErrorCode.VALIDATION_FAILED, 'Email không hợp lệ.');
  }
  const passwordHash = await hashPassword(auth, input.password);
  if (input.phone) await advisoryLock(tx, `account-phone:${input.phone}`);
  if (input.email) await advisoryLock(tx, `account-email:${input.email}`);

  if (input.phone) {
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.phone, input.phone));
    if (taken) throw new AppError(ErrorCode.PHONE_IN_USE, 'Số điện thoại này đã được dùng cho một tài khoản.');
  }

  let userId: string;
  const consentedAt = input.consented ? sql`now()` : null;
  if (input.email) {
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .for('update');
    if (existing) {
      if (!(await isBuyerRow(tx, existing.id))) {
        throw new AppError(ErrorCode.EMAIL_IN_USE, 'Email này đã được dùng cho một tài khoản.');
      }
      await tx
        .update(users)
        .set({ name: input.name, phone: input.phone, consentedAt, updatedAt: sql`now()` })
        .where(eq(users.id, existing.id));
      userId = existing.id;
    } else {
      userId = await insertUser(tx, input, input.email, consentedAt);
    }
  } else {
    userId = await insertUser(tx, input, newInternalEmail(), consentedAt);
  }

  await tx.insert(accounts).values({
    userId,
    accountId: userId,
    providerId: CREDENTIAL_PROVIDER,
    password: passwordHash,
  });
  return { userId };
}

async function insertUser(
  tx: Tx,
  input: CreateAccountInput,
  email: string,
  consentedAt: ReturnType<typeof sql> | null,
): Promise<string> {
  const [created] = await tx
    .insert(users)
    // `email_verified` đặt `true` như dòng người mua: đăng nhập bằng mật khẩu không đòi xác minh email.
    .values({ name: input.name, email, phone: input.phone, emailVerified: true, consentedAt })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!created) throw new AppError(ErrorCode.EMAIL_IN_USE, 'Email này đã được dùng cho một tài khoản.');
  return created.id;
}

/** Ghi hash vào dòng `accounts` `credential` của user; tạo dòng nếu chưa có. */
async function upsertCredential(tx: Tx, userId: string, passwordHash: string): Promise<void> {
  await tx
    .insert(accounts)
    .values({ userId, accountId: userId, providerId: CREDENTIAL_PROVIDER, password: passwordHash })
    .onConflictDoUpdate({
      target: [accounts.providerId, accounts.accountId],
      set: { password: passwordHash, updatedAt: sql`now()` },
    });
}

/** Đặt (hoặc thay) mật khẩu của tài khoản; tạo dòng `accounts` `credential` nếu chưa có (tài khoản cũ đăng nhập bằng mã). */
export async function setPassword(tx: Tx, auth: Auth, userId: string, password: string): Promise<void> {
  await upsertCredential(tx, userId, await hashPassword(auth, password));
}

/**
 * Như `setPassword` nhưng không cần dựng Better Auth: dùng đúng hàm băm mặc định của nó (`better-auth/crypto`, cùng hàm
 * `auth.$context.password.hash` dùng khi không cấu hình `emailAndPassword.password.hash`; test khóa sự trùng này). Cho CLI
 * `account:reset-password`, nơi không có cấu hình Better Auth.
 */
export async function setPasswordWithDefaultHash(tx: Tx, userId: string, password: string): Promise<void> {
  assertPasswordLength(password);
  await upsertCredential(tx, userId, await defaultHashPassword(password));
}

/** Hủy MỌI session của tài khoản (kèm các lần xác nhận lại gắn session đó, theo khóa ngoại `ON DELETE CASCADE`). */
export async function revokeAllSessions(tx: Tx, userId: string): Promise<void> {
  await tx.delete(sessions).where(eq(sessions.userId, userId));
}

/**
 * Mật khẩu có đúng không. Tài khoản không có mật khẩu vẫn chạy một lần băm (thời gian không lộ việc có mật khẩu hay
 * không) rồi trả `false`.
 */
export async function verifyPassword(db: DbExecutor, auth: Auth, userId: string, password: string): Promise<boolean> {
  const ctx = await auth.$context;
  const [row] = await db
    .select({ password: accounts.password })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, CREDENTIAL_PROVIDER)));
  if (!row?.password) {
    await ctx.password.hash(password);
    return false;
  }
  return ctx.password.verify({ hash: row.password, password });
}

/**
 * Tài khoản khớp `identifier` đã chuẩn hóa (`parseSignInIdentifier`). Địa chỉ thuộc miền nội bộ không bao giờ khớp.
 * Trả thêm `email` đang lưu (có thể là địa chỉ nội bộ) cho `signInEmail`; giá trị này không ra khỏi `identity`.
 */
export async function findAccountByIdentifier(
  db: DbExecutor,
  identifier: { kind: 'email' | 'phone'; value: string },
): Promise<{ userId: string; email: string } | null> {
  if (identifier.kind === 'email' && isInternalEmail(identifier.value)) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(identifier.kind === 'email' ? eq(users.email, identifier.value) : eq(users.phone, identifier.value));
  return row ? { userId: row.id, email: row.email } : null;
}
