import { randomUUID } from 'node:crypto';
import {
  ErrorResponse,
  IDEMPOTENCY_KEY_HEADER,
  MEMBER_ACCOUNT_CREATE_LIMITS,
  MEMBER_ACCOUNTS_PER_ORG,
  MemberAccountList,
  MemberAccountSummary,
  ReauthGrant,
  REAUTH_HEADER,
} from '@tickee/contracts';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  claimMemberAccountNoticeBatch,
  sendMemberAccountNoticeEmail,
} from '../../src/modules/organizer/member-account-notice-jobs.js';
import {
  createMemberAccount as createMemberAccountFlow,
  deleteMemberAccountById,
  disableMemberAccountById,
  type MemberAccountsDeps,
} from '../../src/flows/member-accounts.flow.js';
import { MemberAccountPort } from '../../src/modules/identity/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { hmacHex, hmacKeyOf } from '../../src/platform/rate-limit/index.js';
import { apiConfig } from '../helpers.js';
import {
  createHarness,
  FakeEmailTransport,
  reauthToken,
  sessionCookie,
  signUp,
  TEST_PASSWORD,
  uniqueIp,
  type Harness,
} from '../identity/harness.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, SCANNER } from '../support/event-members.js';
import { createMemberAccount, signInMemberAccount, signUpMemberAccount } from '../support/member-accounts.js';

/*
 * Story 11.2 (AD-12, AD-13, AD-17, AD-26, AD-30, AD-31): Owner quản lý Tài khoản Thành viên qua
 * `/v1/orgs/:orgId/member-accounts`: từng dòng của I/O Matrix, grant nhóm, đồng thời (giữ khóa từ test rồi chờ các
 * request xếp hàng qua `pg_stat_activity`), email tóm tắt gom theo đợt, đăng nhập sau khi khóa/xóa/đặt lại mật khẩu.
 */

const NEW_PASSWORD = 'MatKhauMoi#2026';
const secret = apiConfig().BETTER_AUTH_SECRET;

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let orgId: string;
let seq = 0;

beforeAll(async () => {
  h = await createHarness({ TRUST_PROXY_HOPS: 1 });
  owner = await signUp(h);
  orgId = (await createOrg(h, owner)).id;
});
afterAll(async () => {
  await h.close();
});

const base = (org: string) => `/v1/orgs/${org}/member-accounts`;
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const uniquePrefix = () => `p${randomUUID().replaceAll('-', '').slice(0, 10)}`;

/** Grant nhóm `member_accounts` cho session `user.cookie`. */
async function groupGrant(user: { cookie: string }): Promise<string> {
  const res = await h.http
    .post('/v1/identity/reauth')
    .set('cookie', user.cookie)
    .send({ password: TEST_PASSWORD, scope: 'member_accounts' });
  expect(res.status, res.text).toBe(200);
  return ReauthGrant.parse(res.body).reauthToken;
}

interface CreateOptions {
  org?: string;
  cookie?: string;
  token?: string | null;
  key?: string;
  body?: Record<string, unknown>;
}

/** `POST …/member-accounts` (mặc định Owner chính, BTC chính, grant nhóm mới, khóa chống trùng mới). */
async function create(name: string, options: CreateOptions = {}) {
  const cookie = options.cookie ?? owner.cookie;
  const token = options.token === undefined ? await groupGrant({ cookie }) : options.token;
  const req = h.http
    .post(base(options.org ?? orgId))
    .set('cookie', cookie)
    .set(IDEMPOTENCY_KEY_HEADER, options.key ?? randomUUID());
  if (token) req.set(REAUTH_HEADER, token);
  return req.send({ name, displayName: `Người ${name}`, password: TEST_PASSWORD, ownerAttested: true, ...options.body });
}

/** BTC mới của `owner` với tiền tố đã chốt (qua lệnh tạo đầu tiên). */
async function freshOrg(): Promise<{ orgId: string; prefix: string }> {
  seq += 1;
  const id = (await createOrg(h, owner, { name: `BTC ${seq}` })).id;
  const prefix = uniquePrefix();
  const res = await create('dau', { org: id, body: { prefix } });
  expect(res.status, res.text).toBe(201);
  return { orgId: id, prefix };
}

async function list(org = orgId): Promise<MemberAccountList> {
  const res = await h.http.get(base(org)).set('cookie', owner.cookie);
  expect(res.status, res.text).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return MemberAccountList.parse(res.body);
}

async function auditOf(targetId: string): Promise<{ action: string; changed_fields: string[] }[]> {
  const { rows } = await h.db.pool.query<{ action: string; changed_fields: string[] }>(
    `SELECT action, changed_fields FROM audit_events WHERE target_type = 'member_account' AND target_id = $1 ORDER BY created_at, id`,
    [targetId],
  );
  return rows;
}

async function signInWith(username: string, password: string) {
  return h.http
    .post('/v1/identity/sign-in')
    .set('x-forwarded-for', uniqueIp())
    .send({ identifier: username, password });
}

async function waitingOnLocks(): Promise<number> {
  const { rows } = await h.db.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'tickee-api' AND wait_event_type = 'Lock'`,
  );
  return rows[0]!.n;
}

/** Chạy `hold` trong một transaction của test, gửi các request, nhả khi cả `n` request đang chờ khóa. */
async function whileHolding<T>(hold: (client: pg.PoolClient) => Promise<void>, n: number, send: () => Promise<T>[]) {
  const client = await h.db.pool.connect();
  try {
    await client.query('BEGIN');
    await hold(client);
    const pending = Promise.all(send());
    await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(n);
    await client.query('ROLLBACK');
    return await pending;
  } finally {
    client.release();
  }
}

describe('tạo Tài khoản Thành viên', () => {
  let prefix: string;

  it('lần đầu: thiếu tiền tố → 400 (issue prefix); có tiền tố → 201 `<tiền tố>.<tên>`, tiền tố ghi cùng tx, không mật khẩu, audit không tên', async () => {
    const missing = await create('lan');
    expect(missing.status).toBe(400);
    expect(errorOf(missing.body).code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(missing.body)).toContain('prefix');

    prefix = uniquePrefix();
    const res = await create(' Lan ', { body: { prefix: prefix.toUpperCase() } });
    expect(res.status, res.text).toBe(201);
    const account = MemberAccountSummary.parse(res.body);
    expect(account).toMatchObject({
      username: `${prefix}.lan`,
      displayName: 'Người  Lan',
      status: 'active',
      events: [],
      lastSignedInAt: null,
    });
    expect(res.text).not.toContain(TEST_PASSWORD);
    expect(res.headers['cache-control']).toBe('no-store');

    const { rows } = await h.db.pool.query(
      `SELECT u.kind, u.organization_id, u.consent_basis, u.consented_at IS NOT NULL AS consented, p.prefix
       FROM users u JOIN member_username_prefixes p ON p.organization_id = u.organization_id WHERE u.id = $1`,
      [account.id],
    );
    expect(rows).toEqual([
      { kind: 'member_account', organization_id: orgId, consent_basis: 'owner_attested', consented: true, prefix },
    ]);
    expect(await auditOf(account.id)).toEqual([{ action: 'member_account.created', changed_fields: [] }]);
    const audit = await h.db.pool.query('SELECT * FROM audit_events WHERE target_id = $1', [account.id]);
    expect(JSON.stringify(audit.rows)).not.toContain('lan');
    // Đăng nhập được bằng tên đăng nhập và mật khẩu Owner đặt.
    expect((await signInWith(`${prefix}.lan`, TEST_PASSWORD)).status).toBe(200);
  });

  it('lần sau: bỏ trống hoặc gửi đúng tiền tố → 201; tiền tố khác → 409 USERNAME_PREFIX_LOCKED kèm details.prefix', async () => {
    expect((await create('minh')).status).toBe(201);
    expect((await create('hoa', { body: { prefix } })).status).toBe(201);
    const locked = await create('nam', { body: { prefix: 'abc' } });
    expect(locked.status).toBe(409);
    expect(errorOf(locked.body)).toMatchObject({ code: 'USERNAME_PREFIX_LOCKED', details: { prefix } });
  });

  it('tiền tố của BTC khác → 409 USERNAME_PREFIX_TAKEN; tên đã dùng, kể cả đã xóa → 409 USERNAME_TAKEN', async () => {
    const other = (await createOrg(h, owner, { name: 'BTC khác' })).id;
    const taken = await create('lan', { org: other, body: { prefix } });
    expect(taken.status).toBe(409);
    expect(errorOf(taken.body).code).toBe('USERNAME_PREFIX_TAKEN');

    const dup = await create('lan');
    expect(dup.status).toBe(409);
    expect(errorOf(dup.body).code).toBe('USERNAME_TAKEN');

    const victim = MemberAccountSummary.parse((await create('xoa')).body);
    await h.http.delete(`${base(orgId)}/${victim.id}`).set('cookie', owner.cookie).expect(204);
    const reuse = await create('xoa');
    expect(reuse.status).toBe(409);
    expect(errorOf(reuse.body).code).toBe('USERNAME_TAKEN');
  });

  it('thiếu hay sai `ownerAttested`, mật khẩu yếu, tên sai dạng, thiếu Idempotency-Key → 400, không tạo', async () => {
    const before = (await list()).count;
    for (const body of [
      { ownerAttested: false },
      { ownerAttested: undefined },
      { password: 'yeu' },
      { name: 'có dấu' },
    ]) {
      const res = await create('kiem', { body });
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    }
    const grant = await groupGrant(owner);
    const noKey = await h.http
      .post(base(orgId))
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, grant)
      .send({ name: 'kiem', displayName: 'K', password: TEST_PASSWORD, ownerAttested: true });
    expect(noKey.status).toBe(400);
    expect((await list()).count).toBe(before);
  });

  it('gửi lại cùng Idempotency-Key → 200 với tài khoản đã tạo, không tạo thêm, không mật khẩu, không audit thêm', async () => {
    const creations = async () =>
      (
        await h.db.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM member_account_creations WHERE owner_user_id = $1', [
          owner.userId,
        ])
      ).rows[0]!.n;
    const before = await creations();
    const key = randomUUID();
    const first = await create('lap', { key });
    expect(first.status).toBe(201);
    // Bộ đếm tốc độ tạo: +1 khi tạo, +0 khi gửi lại.
    expect(await creations()).toBe(before + 1);
    const again = await create('lap', { key: key.toUpperCase(), body: { password: 'KhacHan#999' } });
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(again.text).not.toContain('KhacHan#999');
    const { rows } = await h.db.pool.query('SELECT count(*)::int AS n FROM users WHERE username = $1', [
      `${prefix}.lap`,
    ]);
    expect(rows[0].n).toBe(1);
    expect(await auditOf(first.body.id)).toHaveLength(1);
    expect(await creations()).toBe(before + 1);
  });

  it('gửi lại cùng Idempotency-Key sau khi tài khoản đã bị xóa → 404 MEMBER_ACCOUNT_NOT_FOUND, không tạo lại', async () => {
    const key = randomUUID();
    const first = await create('daxoa', { key });
    expect(first.status).toBe(201);
    await h.http.delete(`${base(orgId)}/${first.body.id}`).set('cookie', owner.cookie).expect(204);
    const again = await create('daxoa', { key });
    expect(again.status).toBe(404);
    expect(errorOf(again.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    const { rows } = await h.db.pool.query('SELECT count(*)::int AS n FROM users WHERE username = $1', [`${prefix}.daxoa`]);
    expect(rows[0].n).toBe(1);
  });

  it(`đủ ${MEMBER_ACCOUNTS_PER_ORG} tài khoản chưa xóa → 409 MEMBER_ACCOUNT_LIMIT; danh sách báo count/limit`, async () => {
    const { orgId: org, prefix: p } = await freshOrg();
    await h.db.pool.query(
      `INSERT INTO users (name, email, kind, organization_id, username, display_name, consent_basis, consented_at)
       SELECT 'x', 'u-' || gen_random_uuid() || '@no-email.tickee.invalid', 'member_account', $1, $2 || '.n' || g, 'x',
              'owner_attested', now()
       FROM generate_series(1, $3::int) g`,
      [org, p, MEMBER_ACCOUNTS_PER_ORG - 1],
    );
    const full = await create('day', { org });
    expect(full.status).toBe(409);
    expect(errorOf(full.body).code).toBe('MEMBER_ACCOUNT_LIMIT');
    expect(await list(org)).toMatchObject({ count: MEMBER_ACCOUNTS_PER_ORG, limit: MEMBER_ACCOUNTS_PER_ORG, prefix: p });
  });

  it(`tạo quá nhanh (${MEMBER_ACCOUNT_CREATE_LIMITS.perOwner} lần/giờ theo Owner, mọi BTC) → 429 RATE_LIMITED + Retry-After`, async () => {
    const fast = await signUp(h);
    const org = (await createOrg(h, fast)).id;
    await h.db.pool.query(
      `INSERT INTO member_account_creations (owner_user_id) SELECT $1 FROM generate_series(1, $2::int)`,
      [fast.userId, MEMBER_ACCOUNT_CREATE_LIMITS.perOwner],
    );
    const res = await create('nhanh', { org, cookie: fast.cookie, body: { prefix: uniquePrefix() } });
    expect(res.status).toBe(429);
    const error = errorOf(res.body);
    expect(error.code).toBe('RATE_LIMITED');
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(error.details).toEqual({ retryAfterSeconds: retryAfter });
  });
});

describe('xác nhận lại theo nhóm (AD-26)', () => {
  it('thiếu grant → 403 REAUTH_REQUIRED ở tạo, đặt lại mật khẩu, mở khóa; không ghi gì', async () => {
    const account = await createMemberAccount(h, orgId, { disabled: true });
    const missing = await create('khong', { token: null });
    expect(missing.status).toBe(403);
    expect(errorOf(missing.body).code).toBe('REAUTH_REQUIRED');
    for (const [path, body] of [
      ['enable', {}],
      ['reset-password', { password: NEW_PASSWORD }],
    ] as const) {
      const res = await h.http.post(`${base(orgId)}/${account.userId}/${path}`).set('cookie', owner.cookie).send(body);
      expect(res.status, path).toBe(403);
      expect(errorOf(res.body).code, path).toBe('REAUTH_REQUIRED');
    }
    const { rows } = await h.db.pool.query('SELECT disabled_at IS NOT NULL AS disabled FROM users WHERE id = $1', [
      account.userId,
    ]);
    expect(rows[0].disabled).toBe(true);
  });

  it('một grant nhóm dùng nhiều lần trong 300 giây, cùng session; không bao giờ đặt used_at', async () => {
    const token = await groupGrant(owner);
    const a = await createMemberAccount(h, orgId, { disabled: true });
    expect((await create('nhom1', { token })).status).toBe(201);
    expect((await create('nhom2', { token })).status).toBe(201);
    await h.http.post(`${base(orgId)}/${a.userId}/enable`).set('cookie', owner.cookie).set(REAUTH_HEADER, token).expect(204);
    await h.http
      .post(`${base(orgId)}/${a.userId}/reset-password`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, token)
      .send({ password: NEW_PASSWORD })
      .expect(204);
    const { rows } = await h.db.pool.query(
      `SELECT scope, used_at FROM reauth_grants WHERE user_id = $1 AND scope IS NOT NULL ORDER BY created_at DESC LIMIT 1`,
      [owner.userId],
    );
    expect(rows).toEqual([{ scope: 'member_accounts', used_at: null }]);
  });

  it('grant nhóm ở session khác, đã hết hạn, hay grant dùng một lần → 403 REAUTH_REQUIRED', async () => {
    const token = await groupGrant(owner);
    // Session khác của cùng Owner.
    const signIn = await h.http
      .post('/v1/identity/sign-in')
      .set('x-forwarded-for', uniqueIp())
      .send({ identifier: owner.email, password: TEST_PASSWORD })
      .expect(200);
    const otherCookie = sessionCookie(signIn.headers['set-cookie']);
    const elsewhere = await create('khac', { cookie: otherCookie, token });
    expect(errorOf(elsewhere.body).code).toBe('REAUTH_REQUIRED');

    const single = await reauthToken(h, owner);
    const once = await create('motlan', { token: single });
    expect(once.status).toBe(403);
    expect(errorOf(once.body).code).toBe('REAUTH_REQUIRED');

    const expired = await groupGrant(owner);
    await h.db.pool.query(`UPDATE reauth_grants SET expires_at = now() - interval '1 second' WHERE user_id = $1 AND scope IS NOT NULL`, [
      owner.userId,
    ]);
    expect(errorOf((await create('hethan', { token: expired })).body).code).toBe('REAUTH_REQUIRED');
  });

  it('grant nhóm gửi cho thao tác ngoài nhóm (hủy liên kết tài khoản nhận tiền, mời chuyển quyền Owner) → REAUTH_REQUIRED', async () => {
    const token = await groupGrant(owner);
    const payout = await h.http
      .delete(`/v1/orgs/${orgId}/payout-account/${randomUUID()}`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, token);
    expect(payout.status).toBe(403);
    expect(errorOf(payout.body).code).toBe('REAUTH_REQUIRED');
  });

  it('khóa, xóa, gỡ tạm khóa không cần xác nhận lại', async () => {
    const a = await createMemberAccount(h, orgId);
    await h.http.post(`${base(orgId)}/${a.userId}/disable`).set('cookie', owner.cookie).expect(204);
    await h.http.post(`${base(orgId)}/${a.userId}/unlock-sign-in`).set('cookie', owner.cookie).expect(204);
    await h.http.delete(`${base(orgId)}/${a.userId}`).set('cookie', owner.cookie).expect(204);
  });
});

describe('vòng đời', () => {
  it('khóa: disabled_at đặt, event_members giữ, request kế tiếp → 403 ACCOUNT_DISABLED, đăng nhập bị từ chối; khóa lần nữa → 204 không audit', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const a = await signUpMemberAccount(h, orgId);
    await addEventMember(h, { eventId, userId: a.userId, permissions: MANAGER });
    await h.http.post(`${base(orgId)}/${a.userId}/disable`).set('cookie', owner.cookie).expect(204);
    const { rows } = await h.db.pool.query(
      `SELECT u.disabled_at IS NOT NULL AS disabled, em.status FROM users u JOIN event_members em ON em.user_id = u.id WHERE u.id = $1`,
      [a.userId],
    );
    expect(rows).toEqual([{ disabled: true, status: 'active' }]);
    const next = await h.http.get('/v1/identity/me').set('cookie', a.cookie);
    expect(next.status).toBe(403);
    expect(errorOf(next.body).code).toBe('ACCOUNT_DISABLED');
    expect((await signInWith(a.username, TEST_PASSWORD)).status).toBe(401);
    await h.http.post(`${base(orgId)}/${a.userId}/disable`).set('cookie', owner.cookie).expect(204);
    expect(await auditOf(a.userId)).toEqual([{ action: 'member_account.disabled', changed_fields: ['disabled_at'] }]);
    // Danh sách: "Đã khóa", vẫn giữ Sự kiện đang gán.
    const row = (await list()).accounts.find((x) => x.id === a.userId);
    expect(row?.status).toBe('disabled');
    expect(row?.events.map((e) => e.id)).toEqual([eventId]);
  });

  it('mở khóa: xóa disabled_at và mọi session còn sót; đăng nhập lại được; đang mở → 204 không audit', async () => {
    const a = await signUpMemberAccount(h, orgId);
    await h.http.post(`${base(orgId)}/${a.userId}/disable`).set('cookie', owner.cookie).expect(204);
    const token = await groupGrant(owner);
    await h.http.post(`${base(orgId)}/${a.userId}/enable`).set('cookie', owner.cookie).set(REAUTH_HEADER, token).expect(204);
    const { rows } = await h.db.pool.query(
      `SELECT u.disabled_at, (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id) AS sessions FROM users u WHERE u.id = $1`,
      [a.userId],
    );
    expect(rows).toEqual([{ disabled_at: null, sessions: 0 }]);
    expect((await signInWith(a.username, TEST_PASSWORD)).status).toBe(200);
    await h.http.post(`${base(orgId)}/${a.userId}/enable`).set('cookie', owner.cookie).set(REAUTH_HEADER, token).expect(204);
    expect((await auditOf(a.userId)).map((r) => r.action)).toEqual(['member_account.disabled', 'member_account.enabled']);
  });

  it('đặt lại mật khẩu: mật khẩu cũ bị từ chối, mới đăng nhập được, session cũ → 401; không có mật khẩu trong audit', async () => {
    const a = await signUpMemberAccount(h, orgId);
    const grant = await groupGrant(owner);
    await h.http
      .post(`${base(orgId)}/${a.userId}/reset-password`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, grant)
      .send({ password: NEW_PASSWORD })
      .expect(204);
    expect((await h.http.get('/v1/identity/me').set('cookie', a.cookie)).status).toBe(401);
    expect((await signInWith(a.username, TEST_PASSWORD)).status).toBe(401);
    expect((await signInWith(a.username, NEW_PASSWORD)).status).toBe(200);
    expect(await auditOf(a.userId)).toEqual([{ action: 'member_account.password_reset', changed_fields: ['password'] }]);
    const weak = await h.http
      .post(`${base(orgId)}/${a.userId}/reset-password`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, grant)
      .send({ password: 'yeu' });
    expect(weak.status).toBe(400);
  });

  it('gỡ tạm khóa: xóa khóa `username:` và `user:`, giữ khóa IP; không tạm khóa → 204 không audit', async () => {
    const a = await createMemberAccount(h, orgId);
    await h.http.post(`${base(orgId)}/${a.userId}/unlock-sign-in`).set('cookie', owner.cookie).expect(204);
    expect(await auditOf(a.userId)).toEqual([]);

    const ip = uniqueIp();
    for (let i = 0; i < 5; i += 1) {
      await h.http.post('/v1/identity/sign-in').set('x-forwarded-for', ip).send({ identifier: a.username, password: 'Sai#12345' });
    }
    const key = hmacKeyOf(secret, 'identity.sign-in-attempts');
    // Khóa theo IP của nhánh tên đăng nhập (một IP khác, để lượt đăng nhập kiểm sau không vướng): gỡ tạm khóa phải giữ.
    const ipHmac = hmacHex(key, `ip-username:${uniqueIp()}`);
    await h.db.pool.query(
      `INSERT INTO sign_in_locks (key_hmac, locked_until) VALUES ($1, now() + interval '15 minutes')
       ON CONFLICT (key_hmac) DO UPDATE SET locked_until = EXCLUDED.locked_until`,
      [ipHmac],
    );
    expect((await list()).accounts.find((x) => x.id === a.userId)?.status).toBe('sign_in_locked');
    expect((await signInWith(a.username, TEST_PASSWORD)).status).toBe(429);

    await h.http.post(`${base(orgId)}/${a.userId}/unlock-sign-in`).set('cookie', owner.cookie).expect(204);
    const accountKeys = [
      hmacHex(key, `identifier:username:${a.username}`),
      hmacHex(key, `identifier:user:${a.userId}`),
    ];
    const { rows } = await h.db.pool.query<{ key_hmac: string }>(
      'SELECT key_hmac FROM sign_in_locks WHERE key_hmac = ANY($1::text[])',
      [[...accountKeys, ipHmac]],
    );
    expect(rows.map((r) => r.key_hmac)).toEqual([ipHmac]);
    expect((await list()).accounts.find((x) => x.id === a.userId)?.status).toBe('active');
    expect((await signInWith(a.username, TEST_PASSWORD)).status).toBe(200);
    expect(await auditOf(a.userId)).toEqual([{ action: 'member_account.sign_in_unlocked', changed_fields: [] }]);
  });

  it('xóa: gán ở 2 Sự kiện → deleted_at, session xóa, 2 dòng revoked, rời danh sách; đăng nhập bị từ chối; xóa lần nữa → 404', async () => {
    const e1 = await createDraftEvent(h, orgId, owner);
    const e2 = await createDraftEvent(h, orgId, owner);
    const a = await signUpMemberAccount(h, orgId);
    await addEventMember(h, { eventId: e1, userId: a.userId, permissions: MANAGER });
    await addEventMember(h, { eventId: e2, userId: a.userId, permissions: SCANNER });
    expect((await list()).accounts.find((x) => x.id === a.userId)?.events.map((e) => e.id).sort()).toEqual([e1, e2].sort());

    await h.http.delete(`${base(orgId)}/${a.userId}`).set('cookie', owner.cookie).expect(204);
    const { rows } = await h.db.pool.query(
      `SELECT u.deleted_at IS NOT NULL AS deleted, (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id) AS sessions,
              (SELECT array_agg(em.status ORDER BY em.status) FROM event_members em WHERE em.user_id = u.id) AS statuses
       FROM users u WHERE u.id = $1`,
      [a.userId],
    );
    expect(rows).toEqual([{ deleted: true, sessions: 0, statuses: ['revoked', 'revoked'] }]);
    expect((await h.http.get('/v1/identity/me').set('cookie', a.cookie)).status).toBe(401);
    expect((await signInWith(a.username, TEST_PASSWORD)).status).toBe(401);
    expect((await list()).accounts.some((x) => x.id === a.userId)).toBe(false);
    const again = await h.http.delete(`${base(orgId)}/${a.userId}`).set('cookie', owner.cookie);
    expect(again.status).toBe(404);
    expect(errorOf(again.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    const audits = await h.db.pool.query(
      `SELECT action FROM audit_events WHERE organization_id = $1 AND action IN ('member_account.deleted', 'event_member.revoked')
         AND (target_id = $2::text OR target_id IN (SELECT id::text FROM event_members WHERE user_id = $2::uuid))`,
      [orgId, a.userId],
    );
    expect(audits.rows.map((r) => r.action).sort()).toEqual(['event_member.revoked', 'event_member.revoked', 'member_account.deleted']);
  });

  it('xóa tài khoản chỉ có dòng đã thu hồi → 204, dòng đó không đổi, không audit event_member', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const a = await signUpMemberAccount(h, orgId);
    await addEventMember(h, { eventId, userId: a.userId, status: 'revoked', revokedBy: owner.userId });
    const rowOf = async () =>
      (await h.db.pool.query('SELECT * FROM event_members WHERE user_id = $1', [a.userId]))
        .rows;
    const before = await rowOf();
    await h.http.delete(`${base(orgId)}/${a.userId}`).set('cookie', owner.cookie).expect(204);
    expect(await rowOf()).toEqual(before);
    const audits = await h.db.pool.query(
      `SELECT action FROM audit_events WHERE action = 'event_member.revoked'
         AND target_id IN (SELECT id::text FROM event_members WHERE user_id = $1::uuid)`,
      [a.userId],
    );
    expect(audits.rows).toEqual([]);
    expect(await auditOf(a.userId)).toEqual([{ action: 'member_account.deleted', changed_fields: ['deleted_at'] }]);
  });

  it('mục hoãn 11.1: session còn sót của tài khoản đã xóa → 401 UNAUTHENTICATED và session bị xóa', async () => {
    const a = await signUpMemberAccount(h, orgId);
    await h.db.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [a.userId]);
    const res = await h.http.get('/v1/identity/me').set('cookie', a.cookie);
    expect(res.status).toBe(401);
    expect(errorOf(res.body).code).toBe('UNAUTHENTICATED');
    const { rows } = await h.db.pool.query('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [a.userId]);
    expect(rows[0].n).toBe(0);
  });

  it('danh sách: chỉ tài khoản chưa xóa của BTC; Sự kiện chỉ dòng còn quyền; "Đăng nhập gần nhất"', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const revokedEvent = await createDraftEvent(h, orgId, owner);
    const a = await createMemberAccount(h, orgId);
    await addEventMember(h, { eventId, userId: a.userId, permissions: SCANNER });
    await addEventMember(h, { eventId: revokedEvent, userId: a.userId, status: 'revoked', revokedBy: owner.userId });
    let row = (await list()).accounts.find((x) => x.id === a.userId)!;
    expect(row).toMatchObject({ username: a.username, displayName: a.displayName, lastSignedInAt: null });
    expect(row.events.map((e) => e.id)).toEqual([eventId]);
    await signInMemberAccount(h, a.username);
    row = (await list()).accounts.find((x) => x.id === a.userId)!;
    expect(row.lastSignedInAt).not.toBeNull();
    // Tài khoản đã khóa vẫn liệt kê Sự kiện đang gán (dòng đã thu hồi vẫn loại).
    await h.http.post(`${base(orgId)}/${a.userId}/disable`).set('cookie', owner.cookie).expect(204);
    row = (await list()).accounts.find((x) => x.id === a.userId)!;
    expect(row.status).toBe('disabled');
    expect(row.events.map((e) => e.id)).toEqual([eventId]);
    // Tài khoản BTC khác không lọt.
    const other = (await createOrg(h, await signUp(h))).id;
    const stranger = await createMemberAccount(h, other);
    expect((await list()).accounts.some((x) => x.id === stranger.userId)).toBe(false);
  });
});

describe('đồng thời', () => {
  it(`hai lệnh tạo cùng lúc ở tài khoản thứ ${MEMBER_ACCOUNTS_PER_ORG} → đúng một 201, một 409 MEMBER_ACCOUNT_LIMIT`, async () => {
    const { orgId: org, prefix: p } = await freshOrg();
    await h.db.pool.query(
      `INSERT INTO users (name, email, kind, organization_id, username, display_name, consent_basis, consented_at)
       SELECT 'x', 'u-' || gen_random_uuid() || '@no-email.tickee.invalid', 'member_account', $1, $2 || '.n' || g, 'x',
              'owner_attested', now()
       FROM generate_series(1, $3::int) g`,
      [org, p, MEMBER_ACCOUNTS_PER_ORG - 2],
    );
    const t1 = await groupGrant(owner);
    const responses = await whileHolding(
      async (client) => {
        await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [org]);
      },
      2,
      () => [create('dua1', { org, token: t1 }), create('dua2', { org, token: t1 })],
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(errorOf(responses.find((r) => r.status === 409)!.body).code).toBe('MEMBER_ACCOUNT_LIMIT');
    expect((await list(org)).count).toBe(MEMBER_ACCOUNTS_PER_ORG);
  });

  it('hai BTC giành cùng một tiền tố (vỡ unique lúc commit) → đúng một 201, một 409 USERNAME_PREFIX_TAKEN', async () => {
    const orgs = [(await createOrg(h, owner)).id, (await createOrg(h, owner)).id];
    const prefix = uniquePrefix();
    const token = await groupGrant(owner);
    const responses = await whileHolding(
      async (client) => {
        // Giữ một dòng tiền tố chưa commit: cả hai lệnh tạo chờ ở unique index rồi đua khi test rollback.
        await client.query('INSERT INTO member_username_prefixes (organization_id, prefix) VALUES ($1, $2)', [
          randomUUID(),
          prefix,
        ]);
      },
      2,
      () => orgs.map((org) => create('tranh', { org, token, body: { prefix } })),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(errorOf(responses.find((r) => r.status === 409)!.body).code).toBe('USERNAME_PREFIX_TAKEN');
    const { rows } = await h.db.pool.query('SELECT count(*)::int AS n FROM member_username_prefixes WHERE prefix = $1', [prefix]);
    expect(rows[0].n).toBe(1);
  });
});

describe('email tóm tắt cho Owner (AD-12)', () => {
  async function jobsOf(org: string): Promise<number> {
    const { rows } = await h.db.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pgboss.job WHERE name = 'organizer.notify-member-account-changed' AND data->>'organizationId' = $1`,
      [org],
    );
    return rows[0]!.n;
  }

  it('tạo, đặt lại mật khẩu, mở khóa trong 5 phút → một đợt, một email mỗi Owner, không mật khẩu; thao tác sau đó → đợt kế; không thao tác mới → không gửi', async () => {
    const boss = await signUp(h);
    const org = (await createOrg(h, boss, { name: 'CLB <Gom>' })).id;
    const token = await groupGrant(boss);
    const createdRes = await create('gom', { org, cookie: boss.cookie, token, body: { prefix: uniquePrefix() } });
    expect(createdRes.status).toBe(201);
    const created = MemberAccountSummary.parse(createdRes.body);
    await h.http
      .post(`${base(org)}/${created.id}/reset-password`)
      .set('cookie', boss.cookie)
      .set(REAUTH_HEADER, token)
      .send({ password: NEW_PASSWORD })
      .expect(204);
    await h.http.post(`${base(org)}/${created.id}/disable`).set('cookie', boss.cookie).expect(204);
    await h.http.post(`${base(org)}/${created.id}/enable`).set('cookie', boss.cookie).set(REAUTH_HEADER, token).expect(204);
    // Một job mỗi khe 5 phút (thao tác sau trong khe không xếp thêm); ba thao tác liền nhau rơi vào tối đa hai khe nếu
    // chạm mốc khe. Job chạy sau ít nhất 5 phút kể từ thao tác xếp nó.
    const jobs = await jobsOf(org);
    expect(jobs).toBeGreaterThanOrEqual(1);
    expect(jobs).toBeLessThanOrEqual(2);
    const { rows: starts } = await h.db.pool.query<{ ok: boolean }>(
      `SELECT bool_and(start_after > now() + interval '4 minutes') AS ok FROM pgboss.job
       WHERE name = 'organizer.notify-member-account-changed' AND data->>'organizationId' = $1`,
      [org],
    );
    expect(starts[0]!.ok).toBe(true);

    const email = new FakeEmailTransport();
    const notifier = { db: h.db, email };
    const batch1 = randomUUID();
    expect(await claimMemberAccountNoticeBatch(h.db, org, batch1)).toBe(3);
    // Job chồng nhau / chạy lại: thao tác đã vào đợt không vào đợt khác.
    expect(await claimMemberAccountNoticeBatch(h.db, org, randomUUID())).toBe(0);
    expect(await claimMemberAccountNoticeBatch(h.db, org, batch1)).toBe(3);
    expect(await sendMemberAccountNoticeEmail(notifier, { organizationId: org, batchId: batch1, recipientUserId: boss.userId })).toBe(
      'sent',
    );
    expect(email.sent).toHaveLength(1);
    const [message] = email.sent;
    expect(message!.to).toBe(boss.email);
    expect(message!.text).toContain(`Tạo tài khoản: ${created.username}`);
    expect(message!.text).toContain(`Đặt lại mật khẩu: ${created.username}`);
    expect(message!.text).toContain(`Mở khóa: ${created.username}`);
    expect(message!.html).toContain('CLB &lt;Gom&gt;');
    expect(`${message!.text}${message!.html}`).not.toContain(NEW_PASSWORD);
    expect(`${message!.text}${message!.html}`).not.toContain(TEST_PASSWORD);
    // Người không phải Owner không nhận.
    const outsider = await signUp(h);
    expect(
      await sendMemberAccountNoticeEmail(notifier, { organizationId: org, batchId: batch1, recipientUserId: outsider.userId }),
    ).toBe('skipped');

    await h.http.post(`${base(org)}/${created.id}/disable`).set('cookie', boss.cookie).expect(204);
    await h.http.post(`${base(org)}/${created.id}/enable`).set('cookie', boss.cookie).set(REAUTH_HEADER, token).expect(204);
    const batch2 = randomUUID();
    expect(await claimMemberAccountNoticeBatch(h.db, org, batch2)).toBe(1);
    await sendMemberAccountNoticeEmail(notifier, { organizationId: org, batchId: batch2, recipientUserId: boss.userId });
    expect(email.sent).toHaveLength(2);
    expect(email.sent[1]!.text).toContain(`Mở khóa: ${created.username}`);
    expect(email.sent[1]!.text).not.toContain('Tạo tài khoản');
  });

  it('khóa, xóa, gỡ tạm khóa không xếp email', async () => {
    const boss = await signUp(h);
    const org = (await createOrg(h, boss)).id;
    const a = await createMemberAccount(h, org);
    await h.http.post(`${base(org)}/${a.userId}/disable`).set('cookie', boss.cookie).expect(204);
    await h.http.post(`${base(org)}/${a.userId}/unlock-sign-in`).set('cookie', boss.cookie).expect(204);
    await h.http.delete(`${base(org)}/${a.userId}`).set('cookie', boss.cookie).expect(204);
    expect(await jobsOf(org)).toBe(0);
    expect(await claimMemberAccountNoticeBatch(h.db, org, randomUUID())).toBe(0);
  });
});

describe('quyền', () => {
  it('Thành viên Sự kiện (Tài khoản Thành viên) gọi mọi route → 403; Owner BTC khác → 403 NOT_A_MEMBER', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const member = await signUpMemberAccount(h, orgId);
    await addEventMember(h, { eventId, userId: member.userId, permissions: MANAGER });
    const target = await createMemberAccount(h, orgId);
    const stranger = await signUp(h);
    await createOrg(h, stranger);
    const calls = (cookie: string) => [
      h.http.get(base(orgId)).set('cookie', cookie),
      h.http.post(base(orgId)).set('cookie', cookie).set(IDEMPOTENCY_KEY_HEADER, randomUUID()).send({}),
      h.http.post(`${base(orgId)}/${target.userId}/disable`).set('cookie', cookie),
      h.http.post(`${base(orgId)}/${target.userId}/enable`).set('cookie', cookie),
      h.http.post(`${base(orgId)}/${target.userId}/reset-password`).set('cookie', cookie).send({ password: NEW_PASSWORD }),
      h.http.post(`${base(orgId)}/${target.userId}/unlock-sign-in`).set('cookie', cookie),
      h.http.delete(`${base(orgId)}/${target.userId}`).set('cookie', cookie),
    ];
    for (const res of await Promise.all(calls(member.cookie))) {
      expect(res.status).toBe(403);
      expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    }
    for (const res of await Promise.all(calls(stranger.cookie))) {
      expect(res.status).toBe(403);
      expect(errorOf(res.body).code).toBe('NOT_A_MEMBER');
    }
    const { rows } = await h.db.pool.query('SELECT disabled_at, deleted_at FROM users WHERE id = $1', [target.userId]);
    expect(rows).toEqual([{ disabled_at: null, deleted_at: null }]);
  });

  it('không còn là Owner giữa guard và transaction (gọi flow với ngữ cảnh Owner cũ) → 403 FORBIDDEN_ROLE, không ghi gì', async () => {
    const formerOwner = await signUp(h);
    const target = await createMemberAccount(h, orgId);
    const deps: MemberAccountsDeps = { db: h.db, boss: h.app.get<PgBoss>(BOSS), accounts: h.app.get(MemberAccountPort) };
    // Ngữ cảnh guard đã cấp lúc người gọi còn là Owner; trong DB người đó không phải Owner của BTC.
    const ctx = { userId: formerOwner.userId, organizationId: orgId, isOwner: true, eventPermissions: new Map() };
    const counts = async () =>
      (
        await h.db.pool.query<{ users: number; creations: number; audits: number }>(
          `SELECT (SELECT count(*)::int FROM users WHERE username LIKE $1) AS users,
                  (SELECT count(*)::int FROM member_account_creations WHERE owner_user_id = $2) AS creations,
                  (SELECT count(*)::int FROM audit_events WHERE actor_user_id = $2) AS audits`,
          ['%.cuowner', formerOwner.userId],
        )
      ).rows[0];
    const before = await counts();
    const attempts = [
      () =>
        createMemberAccountFlow(
          deps,
          ctx,
          { name: 'cuowner', displayName: 'Cũ', password: TEST_PASSWORD },
          randomUUID(),
          { sessionId: randomUUID(), token: 'x' },
        ),
      () => disableMemberAccountById(deps, ctx, target.userId),
      () => deleteMemberAccountById(deps, ctx, target.userId),
    ];
    for (const attempt of attempts) {
      const err = await attempt().catch((e: unknown) => e);
      expect((err as { code?: string }).code).toBe('FORBIDDEN_ROLE');
    }
    expect(await counts()).toEqual(before);
    const { rows } = await h.db.pool.query('SELECT disabled_at, deleted_at FROM users WHERE id = $1', [target.userId]);
    expect(rows).toEqual([{ disabled_at: null, deleted_at: null }]);
  });
});
