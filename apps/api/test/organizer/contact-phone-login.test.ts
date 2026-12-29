import { ErrorResponse, Me, REAUTH_HEADER } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TINGEE_MASTER, TINGEE_MERCHANT_CREATE_PATH, HttpTingeeMasterClient } from '../../src/modules/tingee/index.js';
import { TEST_MASTER, uniquePhone } from '../helpers.js';
import { createHarness, newEmail, reauthToken, sessionCookie, signUpPhoneOnly, TEST_PASSWORD, uniqueIp, type Harness } from '../identity/harness.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import { createOrg } from './org-fixtures.js';

/*
 * Số liên hệ của BTC là số đăng nhập của Owner (Task 4): `PUT /v1/orgs/:orgId/contact-phone` đổi cả `users.phone` trong
 * cùng transaction. Ngoại lệ: Owner giữ nhiều BTC chỉ đổi số liên hệ.
 */

let fake: TingeeFake;
let h: Harness;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  const master = new HttpTingeeMasterClient({ baseUrl: fake.url, master: TEST_MASTER, timeoutMs: 1_500 });
  h = await createHarness({ TINGEE_BASE_URL: fake.url }, { overrides: [{ provide: TINGEE_MASTER, useValue: master }] });
});
afterAll(async () => {
  await h.close();
  await fake.close();
});
beforeEach(() => {
  fake.reset();
  fake.master.replies.length = 0;
  fake.master.merchants.clear();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const createCalls = () => fake.calls(TINGEE_MERCHANT_CREATE_PATH);

/** Đăng ký như người dùng thật: tài khoản + BTC; `phone` vừa là số đăng nhập vừa là số liên hệ. */
async function registerOwner() {
  const phone = uniquePhone();
  const res = await h.http
    .post('/v1/identity/register')
    .set('x-forwarded-for', uniqueIp())
    .send({ name: 'CLB Cờ Vua', phone, email: newEmail(), password: TEST_PASSWORD, consent: true })
    .expect(201);
  const cookie = sessionCookie(res.headers['set-cookie']);
  const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
  return { cookie, userId: me.id, orgId: res.body.organizationId as string, phone };
}
/** `reauth`: token xác nhận lại gửi kèm (mặc định không gửi). */
const put = (cookie: string, orgId: string, contactPhone: string, reauth?: string) => {
  const req = h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', cookie);
  return (reauth ? req.set(REAUTH_HEADER, reauth) : req).send({ contactPhone });
};
/** Gọi như người dùng thật: xác nhận lại bằng mật khẩu rồi đổi số. */
const putConfirmed = async (o: { cookie: string }, orgId: string, contactPhone: string) =>
  put(o.cookie, orgId, contactPhone, await reauthToken(h, o));
const signInWith = (identifier: string) =>
  h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier, password: TEST_PASSWORD });
const loginPhoneOf = async (userId: string) =>
  (await h.db.orm.execute<{ phone: string | null }>(sql`SELECT phone FROM users WHERE id = ${userId}`)).rows[0]!.phone;
const contactPhoneOf = async (orgId: string) =>
  (await h.db.orm.execute<{ p: string }>(sql`SELECT contact_phone AS p FROM organizations WHERE id = ${orgId}`)).rows[0]!.p;

describe('số liên hệ = số đăng nhập', () => {
  it('Owner đổi số → đăng nhập được bằng số mới, không bằng số cũ; cả hai cột cùng đổi', async () => {
    const o = await registerOwner();
    const fresh = uniquePhone();
    expect((await putConfirmed(o, o.orgId, fresh)).status).toBe(200);
    expect(await loginPhoneOf(o.userId)).toBe(fresh);
    expect(await contactPhoneOf(o.orgId)).toBe(fresh);
    await signInWith(fresh).expect(200);
    const old = await signInWith(o.phone);
    expect(old.status).toBe(401);
    expect(errorOf(old.body).code).toBe('INVALID_CREDENTIALS');
  });

  it('số mới là số đăng nhập của tài khoản khác → 409 PHONE_IN_USE, không gì đổi, không gọi nhà cung cấp', async () => {
    const o = await registerOwner();
    // BTC chưa ready: nếu đổi được thì sẽ phải mở lại merchant, nên lời gọi tạo là dấu hiệu rõ.
    await h.db.orm.execute(
      sql`UPDATE organizations SET tingee_merchant_state = 'none', tingee_merchant_id = NULL WHERE id = ${o.orgId}`,
    );
    const other = await signUpPhoneOnly(h);
    const calls = createCalls().length;
    const res = await putConfirmed(o, o.orgId, other.phone);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(await loginPhoneOf(o.userId)).toBe(o.phone);
    expect(await contactPhoneOf(o.orgId)).toBe(o.phone);
    expect(createCalls()).toHaveLength(calls);
    await signInWith(o.phone).expect(200);
  });

  it('Owner giữ hai BTC → chỉ số liên hệ của BTC đó đổi, số đăng nhập giữ nguyên', async () => {
    const o = await registerOwner();
    await createOrg(h, o, { name: 'BTC thứ hai' });
    const fresh = uniquePhone();
    await put(o.cookie, o.orgId, fresh).expect(200);
    expect(await contactPhoneOf(o.orgId)).toBe(fresh);
    expect(await loginPhoneOf(o.userId)).toBe(o.phone);
    await signInWith(o.phone).expect(200);
    // Số liên hệ mới không bị coi là số đăng nhập của ai, nên không đăng nhập được bằng nó.
    expect((await signInWith(fresh)).status).toBe(401);
  });

  it('hai Owner đổi cùng một số cùng lúc → một thắng, một PHONE_IN_USE; số đăng nhập không trùng', async () => {
    const a = await registerOwner();
    const b = await registerOwner();
    const fresh = uniquePhone();
    const [ta, tb] = [await reauthToken(h, a), await reauthToken(h, b)];
    const [ra, rb] = await Promise.all([put(a.cookie, a.orgId, fresh, ta), put(b.cookie, b.orgId, fresh, tb)]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const loser = ra.status === 409 ? ra : rb;
    expect(['PHONE_IN_USE', 'CONTACT_PHONE_IN_USE']).toContain(errorOf(loser.body).code);
    const holders = await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM users WHERE phone = ${fresh}`);
    expect(holders.rows[0]!.n).toBe('1');
  });

  it('đăng ký đồng thời bằng đúng số mà Owner đang đổi sang → không bao giờ hai tài khoản cùng số', async () => {
    const o = await registerOwner();
    const fresh = uniquePhone();
    const token = await reauthToken(h, o);
    const [change, reg] = await Promise.all([
      put(o.cookie, o.orgId, fresh, token),
      h.http
        .post('/v1/identity/register')
        .set('x-forwarded-for', uniqueIp())
        .send({ name: 'BTC khác', phone: fresh, email: newEmail(), password: TEST_PASSWORD, consent: true }),
    ]);
    expect([change.status, reg.status].filter((s) => s < 300)).toHaveLength(1);
    expect([change.status, reg.status].some((s) => s >= 500)).toBe(false);
    const holders = await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM users WHERE phone = ${fresh}`);
    expect(holders.rows[0]!.n).toBe('1');
  });
});

describe('đổi số đăng nhập phải xác nhận lại bằng mật khẩu (sửa review)', () => {
  const sessionsOf = async (userId: string) =>
    (await h.db.orm.execute<{ token: string }>(sql`SELECT token FROM sessions WHERE user_id = ${userId}`)).rows.length;
  const grantUsedOf = async (token: string) =>
    (
      await h.db.orm.execute<{ used: boolean }>(
        sql`SELECT used_at IS NOT NULL AS used FROM reauth_grants WHERE token_hash = encode(sha256(convert_to(${token}, 'UTF8')), 'hex')`,
      )
    ).rows[0]!.used;
  const accountAudits = async (userId: string) =>
    (
      await h.db.orm.execute<Record<string, unknown>>(
        sql`SELECT * FROM audit_events WHERE action = 'account.login_phone_changed' AND target_id = ${userId}`,
      )
    ).rows;

  it('không có xác nhận lại → 403 REAUTH_REQUIRED, không gì đổi, không gọi nhà cung cấp, không audit', async () => {
    const o = await registerOwner();
    await h.db.orm.execute(
      sql`UPDATE organizations SET tingee_merchant_state = 'none', tingee_merchant_id = NULL WHERE id = ${o.orgId}`,
    );
    const calls = createCalls().length;
    const res = await put(o.cookie, o.orgId, uniquePhone());
    expect(res.status).toBe(403);
    expect(errorOf(res.body)).toMatchObject({ code: 'REAUTH_REQUIRED', details: { method: 'password' } });
    expect(await loginPhoneOf(o.userId)).toBe(o.phone);
    expect(await contactPhoneOf(o.orgId)).toBe(o.phone);
    expect(createCalls()).toHaveLength(calls);
    expect(await accountAudits(o.userId)).toHaveLength(0);
    await signInWith(o.phone).expect(200);
  });

  it('có xác nhận lại → đổi được, token bị tiêu (dùng lần hai bị từ chối), phiên khác bị hủy, phiên hiện tại còn, có audit', async () => {
    const o = await registerOwner();
    const other = sessionCookie((await signInWith(o.phone).expect(200)).headers['set-cookie']);
    expect(await sessionsOf(o.userId)).toBe(2);
    const token = await reauthToken(h, o);
    const fresh = uniquePhone();
    await put(o.cookie, o.orgId, fresh, token).expect(200);
    expect(await grantUsedOf(token)).toBe(true);
    expect(await loginPhoneOf(o.userId)).toBe(fresh);
    // Phiên đang gọi còn dùng được, phiên khác đã chết.
    await h.http.get('/v1/identity/me').set('cookie', o.cookie).expect(200);
    await h.http.get('/v1/identity/me').set('cookie', other).expect(401);
    expect(await sessionsOf(o.userId)).toBe(1);
    // Dùng lại token cho lần đổi số tiếp theo → REAUTH_REQUIRED, số giữ nguyên.
    const again = await put(o.cookie, o.orgId, uniquePhone(), token);
    expect(again.status).toBe(403);
    expect(errorOf(again.body).code).toBe('REAUTH_REQUIRED');
    expect(await loginPhoneOf(o.userId)).toBe(fresh);
    // Audit cấp tài khoản: chỉ tên trường, không có số.
    const audits = await accountAudits(o.userId);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actor_user_id: o.userId, organization_id: null, changed_fields: ['phone'] });
    const dump = JSON.stringify(audits);
    for (const v of [fresh, o.phone, fresh.slice(1), o.phone.slice(1)]) expect(dump).not.toContain(v);
  });

  it('đổi số bị từ chối vì số đã có chủ → token không bị tiêu (rollback)', async () => {
    const o = await registerOwner();
    const other = await signUpPhoneOnly(h);
    const token = await reauthToken(h, o);
    expect((await put(o.cookie, o.orgId, other.phone, token)).status).toBe(409);
    expect(await grantUsedOf(token)).toBe(false);
    expect(await accountAudits(o.userId)).toHaveLength(0);
  });

  it('cùng số (không đổi gì) → không cần xác nhận lại, không audit tài khoản, phiên giữ nguyên', async () => {
    const o = await registerOwner();
    await signInWith(o.phone).expect(200);
    await put(o.cookie, o.orgId, o.phone).expect(200);
    expect(await sessionsOf(o.userId)).toBe(2);
    expect(await accountAudits(o.userId)).toHaveLength(0);
  });

  it('Owner nhiều BTC → không cần xác nhận lại, số đăng nhập và phiên khác giữ nguyên, không audit tài khoản', async () => {
    const o = await registerOwner();
    await createOrg(h, o, { name: 'BTC thứ hai' });
    await signInWith(o.phone).expect(200);
    const fresh = uniquePhone();
    await put(o.cookie, o.orgId, fresh).expect(200);
    expect(await loginPhoneOf(o.userId)).toBe(o.phone);
    expect(await sessionsOf(o.userId)).toBe(2);
    expect(await accountAudits(o.userId)).toHaveLength(0);
  });

  it('thứ tự khóa phone → dòng BTC: khi khóa số bị giữ, request đổi số chờ mà CHƯA khóa dòng organizations', async () => {
    const o = await registerOwner();
    const target = uniquePhone();
    const token = await reauthToken(h, o);
    const client = await h.db.pool.connect();
    try {
      await client.query('BEGIN');
      // Giữ khóa số như một đăng ký người được mời đang chạy (khóa số trước, rồi mới ghi `members` cần khóa dòng BTC).
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`account-phone:${target}`]);
      const pending = put(o.cookie, o.orgId, target, token).then((r) => r);
      await new Promise((r) => setTimeout(r, 500));
      // Request đang chờ khóa số; nếu nó đã khóa dòng BTC (thứ tự cũ) thì NOWAIT này lỗi 55P03 và đăng ký kia sẽ deadlock.
      await client.query('SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE NOWAIT', [o.orgId]);
      await client.query('COMMIT');
      expect((await pending).status).toBe(200);
    } finally {
      client.release();
    }
  });
});

describe('đua với đổi mật khẩu', () => {
  it('đổi số liên hệ (tiêu lần xác nhận lại) đồng thời với đổi mật khẩu từ phiên khác (nhiều vòng, lệch pha tăng dần): không 500 / deadlock', async () => {
    // Đổi mật khẩu khóa dòng `users` rồi hủy các phiên khác (xóa lần xác nhận của phiên đó theo khóa ngoại); đổi số tiêu
    // lần xác nhận rồi mới ghi `users`. Nếu hai bên khóa theo hai thứ tự khác nhau thì chờ nhau (40P01).
    for (let i = 0; i < 14; i++) {
      const o = await registerOwner();
      const second = sessionCookie((await signInWith(o.phone).expect(200)).headers['set-cookie']);
      const token = await reauthToken(h, o);
      const change = h.http
        .post('/v1/identity/password')
        .set('cookie', second)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'Matkhau@456' });
      const rename = async () => {
        await new Promise((r) => setTimeout(r, 60 + i * 20));
        return put(o.cookie, o.orgId, uniquePhone(), token);
      };
      const [changed, renamed] = await Promise.all([change, rename()]);
      expect(changed.status, changed.text).toBe(204);
      // Phiên đổi số bị hủy giữa chừng thì 401; chỉ 5xx là lỗi.
      expect([200, 401, 403], renamed.text).toContain(renamed.status);
    }
  });
});
