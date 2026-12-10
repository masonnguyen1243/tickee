import { randomUUID } from 'node:crypto';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { INTERNAL_EMAIL_DOMAIN, ReauthGrant, ReauthScope } from '@tickee/contracts';
import type { Auth } from '../../src/modules/identity/auth.js';
import { TEST_PASSWORD, uniqueIp, sessionCookie, type Harness } from '../identity/harness.js';

/*
 * Tài khoản Thành viên cho test (Story 11.1, AD-19): chèn thẳng `users` (`kind = member_account`) và dòng `accounts`
 * `credential` (mật khẩu `TEST_PASSWORD`, băm bằng Better Auth) bằng SQL, vì lệnh tạo (Story 11.2) chưa có. Tiền tố tên
 * đăng nhập của BTC được ghi (một lần) vào `member_username_prefixes`. Đồng ý NĐ 13 do Owner xác nhận (`owner_attested`).
 */

let seq = 0;
const prefixOf = new Map<string, string>();

export interface MemberAccount {
  userId: string;
  username: string;
  displayName: string;
  organizationId: string;
  /**
   * Email nội bộ (`u-…@no-email.tickee.invalid`) của dòng `users`: không bao giờ hiện ra ngoài, không đăng nhập được. Có để
   * fixture thay được tài khoản Tickee ở chỗ kiểu cần `email`.
   */
  email: string;
}

export interface CreateMemberAccountInput {
  /** Mặc định `tv<n>`. Phần sau dấu chấm của tên đăng nhập. */
  name?: string;
  displayName?: string;
  /** Khóa sẵn (`disabled_at = now()`). */
  disabled?: boolean;
}

/** Tiền tố tên đăng nhập của BTC `organizationId`: dùng tiền tố đã có, chưa có thì ghi một tiền tố ngẫu nhiên. */
async function prefixFor(h: Harness, organizationId: string): Promise<string> {
  const known = prefixOf.get(organizationId);
  if (known) return known;
  const candidate = `t${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const { rows } = await h.db.pool.query<{ prefix: string }>(
    `INSERT INTO member_username_prefixes (organization_id, prefix) VALUES ($1, $2)
     ON CONFLICT (organization_id) DO UPDATE SET prefix = member_username_prefixes.prefix
     RETURNING prefix`,
    [organizationId, candidate],
  );
  const prefix = rows[0]!.prefix;
  prefixOf.set(organizationId, prefix);
  return prefix;
}

/** Tạo một Tài khoản Thành viên của BTC `organizationId` (chưa gán Sự kiện nào). */
export async function createMemberAccount(
  h: Harness,
  organizationId: string,
  input: CreateMemberAccountInput = {},
): Promise<MemberAccount> {
  const prefix = await prefixFor(h, organizationId);
  seq += 1;
  const username = `${prefix}.${input.name ?? `tv${seq}`}`;
  const displayName = input.displayName ?? `Thành viên ${seq}`;
  const auth = h.app.get<AuthService<Auth>>(AuthService).instance;
  const hash = await (await auth.$context).password.hash(TEST_PASSWORD);
  const email = `u-${randomUUID()}@${INTERNAL_EMAIL_DOMAIN}`;
  const client = await h.db.pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO users (name, email, email_verified, kind, organization_id, username, display_name, consented_at,
                          consent_basis, disabled_at)
       VALUES ($1, $2, false, 'member_account', $3, $4, $1, now(), 'owner_attested', CASE WHEN $5 THEN now() END)
       RETURNING id`,
      [displayName, email, organizationId, username, input.disabled ?? false],
    );
    const userId = rows[0]!.id;
    await client.query(
      `INSERT INTO accounts (account_id, provider_id, user_id, password) VALUES ($1::text, 'credential', $1::uuid, $2)`,
      [userId, hash],
    );
    await client.query('COMMIT');
    return { userId, username, displayName, organizationId, email };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Đăng nhập Tài khoản Thành viên bằng tên đăng nhập và `TEST_PASSWORD` → cookie session. */
export async function signInMemberAccount(h: Harness, username: string): Promise<string> {
  const res = await h.http
    .post('/v1/identity/sign-in')
    .set('x-forwarded-for', uniqueIp())
    .send({ identifier: username, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`Đăng nhập Tài khoản Thành viên thất bại: ${res.status} ${res.text}`);
  return sessionCookie(res.headers['set-cookie']);
}

/** Tạo rồi đăng nhập một Tài khoản Thành viên → tài khoản kèm cookie. */
export async function signUpMemberAccount(
  h: Harness,
  organizationId: string,
  input: CreateMemberAccountInput = {},
): Promise<MemberAccount & { cookie: string }> {
  const account = await createMemberAccount(h, organizationId, input);
  return { ...account, cookie: await signInMemberAccount(h, account.username) };
}

/** Grant nhóm `member_accounts` (Story 11.2) cho session `user.cookie`: tạo, mở khóa, đặt lại mật khẩu, gán quyền ngoài Soát vé. */
export async function groupReauthToken(h: Harness, user: { cookie: string }): Promise<string> {
  const res = await h.http
    .post('/v1/identity/reauth')
    .set('cookie', user.cookie)
    .send({ password: TEST_PASSWORD, scope: ReauthScope.MEMBER_ACCOUNTS });
  if (res.status !== 200) throw new Error(`Xác nhận lại theo nhóm thất bại: ${res.status} ${res.text}`);
  return ReauthGrant.parse(res.body).reauthToken;
}
