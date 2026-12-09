import { randomUUID } from 'node:crypto';
import {
  AccountKind,
  ErrorResponse,
  INTERNAL_EMAIL_DOMAIN,
  Me,
  SignInLockedDetails,
  SignInLockScope,
} from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptOwnershipTransfer } from '../../src/flows/ownership-transfer.flow.js';
import { SignInRateLimiter, SIGN_IN_LIMITS } from '../../src/modules/identity/sign-in-rate-limit.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER } from '../support/event-members.js';
import { createMemberAccount, signUpMemberAccount } from '../support/member-accounts.js';
import { createHarness, sessionCookie, signUp, TEST_PASSWORD, uniqueIp, type Harness } from './harness.js';

/*
 * Story 11.1 (AD-19, AD-26, AD-30): Tài khoản Thành viên — từng dòng của I/O Matrix về đăng nhập, `Me`, `ConsentGuard`,
 * `MemberAccountGuard` (danh sách route, BTC khác, tài khoản bị khóa), chuyển quyền Owner, Google Sheets chỉ Owner, và
 * Quyết định 1 (dòng `event_members` của tài khoản Tickee không cho quyền gì). Tài khoản Thành viên tạo bằng fixture.
 */

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let orgId: string;
let eventId: string;
let otherOrgId: string;

beforeAll(async () => {
  h = await createHarness({ TRUST_PROXY_HOPS: 1 });
  owner = await signUp(h);
  orgId = (await createOrg(h, owner)).id;
  eventId = await createDraftEvent(h, orgId, owner);
  const otherOwner = await signUp(h);
  otherOrgId = (await createOrg(h, otherOwner)).id;
});
afterAll(async () => {
  await h.close();
});

const signInReq = (identifier: string, password: string, ip = uniqueIp()) =>
  h.http.post('/v1/identity/sign-in').set('x-forwarded-for', ip).send({ identifier, password });
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

describe('đăng nhập bằng tên đăng nhập', () => {
  it('chuẩn hóa (cắt khoảng trắng, chữ thường) rồi cấp session; Me có kind, username, displayName, BTC, không email/SĐT', async () => {
    const account = await createMemberAccount(h, orgId, { name: 'lan' });
    const [prefix, name] = account.username.split('.');
    const typed = `  ${prefix!.toUpperCase()}.${name!.charAt(0).toUpperCase()}${name!.slice(1)} `;
    const res = await signInReq(typed, TEST_PASSWORD).expect(200);
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({
      id: account.userId,
      kind: AccountKind.MEMBER_ACCOUNT,
      username: account.username,
      displayName: account.displayName,
      organizationId: orgId,
      email: null,
      phone: null,
    });
  });

  it('consent_basis = owner_attested qua ConsentGuard (route có ConsentGuard trả 200)', async () => {
    const account = await signUpMemberAccount(h, orgId);
    await h.http.get('/v1/me/memberships').set('cookie', account.cookie).expect(200);
  });

  it('tên đăng nhập trùng dạng nhưng tài khoản không phải member_account → INVALID_CREDENTIALS', async () => {
    const tickee = await signUp(h);
    const username = `t${randomUUID().replaceAll('-', '').slice(0, 10)}.khac`;
    // Dữ liệu hỏng (không đường ghi nào tạo được): owner_account mang username; nhánh username vẫn không khớp.
    await h.db.pool.query('UPDATE users SET username = $2 WHERE id = $1', [tickee.userId, username]);
    const res = await signInReq(username, TEST_PASSWORD).expect(401);
    expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
    await h.db.pool.query('UPDATE users SET username = NULL WHERE id = $1', [tickee.userId]);
  });

  it('email nội bộ của Tài khoản Thành viên qua nhánh email → INVALID_CREDENTIALS', async () => {
    const account = await createMemberAccount(h, orgId);
    expect(account.email.endsWith(`@${INTERNAL_EMAIL_DOMAIN}`)).toBe(true);
    const res = await signInReq(account.email, TEST_PASSWORD).expect(401);
    expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
  });

  it.each([
    ['đã khóa', 'disabled_at'],
    ['đã xóa', 'deleted_at'],
  ])('tài khoản %s, mật khẩu đúng → INVALID_CREDENTIALS', async (_label, column) => {
    const account = await createMemberAccount(h, orgId);
    await h.db.pool.query(`UPDATE users SET ${column} = now() WHERE id = $1`, [account.userId]);
    const res = await signInReq(account.username, TEST_PASSWORD).expect(401);
    expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
  });

  it('chuỗi không thuộc dạng nào (`abc`) → INVALID_CREDENTIALS', async () => {
    const res = await signInReq('abc', TEST_PASSWORD).expect(401);
    expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
  });

  it('5 lượt sai cho một tên đăng nhập → SIGN_IN_LOCKED scope account; mật khẩu đúng từ IP khác cũng bị chặn', async () => {
    const account = await createMemberAccount(h, orgId);
    for (let i = 0; i < SIGN_IN_LIMITS.perIdentifier - 1; i++) {
      await signInReq(account.username, 'Sai-mat-khau1').expect(401);
    }
    const locked = await signInReq(account.username, 'Sai-mat-khau1');
    expect(locked.status).toBe(429);
    expect(SignInLockedDetails.parse(errorOf(locked.body).details).scope).toBe(SignInLockScope.ACCOUNT);
    const right = await signInReq(account.username, TEST_PASSWORD);
    expect(right.status).toBe(429);
    expect(errorOf(right.body).code).toBe('SIGN_IN_LOCKED');
  });

  it('khóa theo IP: nhánh username ngưỡng 100, nhánh email/SĐT ngưỡng 30, hai bộ đếm tách nhau; scope ip', async () => {
    const limiter = h.app.get(SignInRateLimiter);
    const ip = uniqueIp();
    const seed = (ipHmac: string, n: number) =>
      h.db.pool.query(
        `INSERT INTO sign_in_attempts (identifier_hmac, ip_hmac)
         SELECT md5(random()::text), $1 FROM generate_series(1, $2)`,
        [ipHmac, n],
      );
    // 29 lượt nhánh email/SĐT: không ảnh hưởng nhánh username cùng IP.
    await seed(limiter.ipHmac(ip, 'contact'), SIGN_IN_LIMITS.perIp - 1);
    await seed(limiter.ipHmac(ip, 'username'), SIGN_IN_LIMITS.perIpUsername - 1);
    const account = await createMemberAccount(h, orgId);
    // Lượt thứ 100 của nhánh username từ IP này: khóa IP nhánh username.
    const hundredth = await signInReq(account.username, 'Sai-mat-khau1', ip);
    expect(hundredth.status).toBe(429);
    expect(SignInLockedDetails.parse(errorOf(hundredth.body).details).scope).toBe(SignInLockScope.IP);
    // Lượt thứ 30 của nhánh email/SĐT từ cùng IP: khóa IP nhánh đó.
    const thirtieth = await signInReq(`khong-co-${randomUUID()}@vidu.vn`, 'Sai-mat-khau1', ip);
    expect(thirtieth.status).toBe(429);
    expect(SignInLockedDetails.parse(errorOf(thirtieth.body).details).scope).toBe(SignInLockScope.IP);
  });
});

describe('MemberAccountGuard', () => {
  it('session của tài khoản bị khóa sau khi đăng nhập → 403 ACCOUNT_DISABLED, session bị xóa', async () => {
    const account = await signUpMemberAccount(h, orgId);
    await h.db.pool.query('UPDATE users SET disabled_at = now() WHERE id = $1', [account.userId]);
    const res = await h.http.get('/v1/me/memberships').set('cookie', account.cookie).expect(403);
    expect(errorOf(res.body).code).toBe('ACCOUNT_DISABLED');
    const { rows } = await h.db.pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [account.userId]);
    expect(rows).toHaveLength(0);
    await h.http.get('/v1/identity/me').set('cookie', account.cookie).expect(401);
  });

  it('route ngoài danh sách (payout-account của BTC) → 403 FORBIDDEN_ROLE', async () => {
    const account = await signUpMemberAccount(h, orgId);
    const res = await h.http.get(`/v1/orgs/${orgId}/payout-account`).set('cookie', account.cookie).expect(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
  });

  it('route có :orgId của BTC khác → 403 FORBIDDEN_ROLE', async () => {
    const account = await signUpMemberAccount(h, orgId);
    const res = await h.http.get(`/v1/orgs/${otherOrgId}/live`).set('cookie', account.cookie).expect(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
  });

  it('route :eventId của Sự kiện được giao, đủ quyền → qua như Thành viên Sự kiện', async () => {
    const account = await signUpMemberAccount(h, orgId);
    await addEventMember(h, { eventId, userId: account.userId, permissions: MANAGER });
    const res = await h.http.get(`/v1/orgs/${orgId}/events/${eventId}`).set('cookie', account.cookie).expect(200);
    expect((res.body as { id: string }).id).toBe(eventId);
  });

  it('Google Sheets: Thành viên có event.edit gọi connect → 403 FORBIDDEN_ROLE', async () => {
    const account = await signUpMemberAccount(h, orgId);
    await addEventMember(h, { eventId, userId: account.userId, permissions: MANAGER });
    const res = await h.http
      .post(`/v1/orgs/${orgId}/events/${eventId}/google-sheets/connect`)
      .set('cookie', account.cookie)
      .send({});
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
  });
});

describe('chuyển quyền Owner', () => {
  it('member_account gọi accept → 403 FORBIDDEN_ROLE ở guard; flow cũng từ chối theo kind', async () => {
    const account = await signUpMemberAccount(h, orgId);
    const res = await h.http
      .post('/v1/ownership-transfers/accept')
      .set('cookie', account.cookie)
      .send({ token: 'x'.repeat(43) });
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    await expect(acceptOwnershipTransfer({ db: h.db, boss: undefined as never }, account.userId, 'x'.repeat(43))).rejects.toMatchObject({
      code: 'FORBIDDEN_ROLE',
    });
  });
});

describe('Quyết định 1: dòng event_members của tài khoản Tickee', () => {
  it('không cho quyền gì (như không có dòng)', async () => {
    const tickee = await signUp(h);
    await addEventMember(h, { eventId, userId: tickee.userId, permissions: MANAGER });
    const res = await h.http.get(`/v1/orgs/${orgId}/events/${eventId}`).set('cookie', tickee.cookie);
    expect(res.status).toBe(403);
    const memberships = await h.http.get('/v1/me/memberships').set('cookie', tickee.cookie).expect(200);
    expect(JSON.stringify(memberships.body)).not.toContain(eventId);
  });
});
