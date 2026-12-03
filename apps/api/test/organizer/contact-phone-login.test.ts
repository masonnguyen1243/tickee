import { ErrorResponse, Me } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TINGEE_MASTER, TINGEE_MERCHANT_CREATE_PATH, HttpTingeeMasterClient } from '../../src/modules/tingee/index.js';
import { TEST_MASTER, uniquePhone } from '../helpers.js';
import { createHarness, sessionCookie, signUpPhoneOnly, TEST_PASSWORD, uniqueIp, type Harness } from '../identity/harness.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';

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
    .send({ name: 'CLB Cờ Vua', phone, password: TEST_PASSWORD, consent: true })
    .expect(201);
  const cookie = sessionCookie(res.headers['set-cookie']);
  const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
  return { cookie, userId: me.id, orgId: res.body.organizationId as string, phone };
}
const put = (cookie: string, orgId: string, contactPhone: string) =>
  h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', cookie).send({ contactPhone });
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
    await put(o.cookie, o.orgId, fresh).expect(200);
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
    const res = await put(o.cookie, o.orgId, other.phone);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(await loginPhoneOf(o.userId)).toBe(o.phone);
    expect(await contactPhoneOf(o.orgId)).toBe(o.phone);
    expect(createCalls()).toHaveLength(calls);
    await signInWith(o.phone).expect(200);
  });

  it('Owner giữ hai BTC → chỉ số liên hệ của BTC đó đổi, số đăng nhập giữ nguyên', async () => {
    const o = await registerOwner();
    await h.http.post('/v1/orgs').set('cookie', o.cookie).send({ name: 'BTC thứ hai', contactPhone: uniquePhone() }).expect(201);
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
    const [ra, rb] = await Promise.all([put(a.cookie, a.orgId, fresh), put(b.cookie, b.orgId, fresh)]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const loser = ra.status === 409 ? ra : rb;
    expect(['PHONE_IN_USE', 'CONTACT_PHONE_IN_USE']).toContain(errorOf(loser.body).code);
    const holders = await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM users WHERE phone = ${fresh}`);
    expect(holders.rows[0]!.n).toBe('1');
  });

  it('đăng ký đồng thời bằng đúng số mà Owner đang đổi sang → không bao giờ hai tài khoản cùng số', async () => {
    const o = await registerOwner();
    const fresh = uniquePhone();
    const [change, reg] = await Promise.all([
      put(o.cookie, o.orgId, fresh),
      h.http
        .post('/v1/identity/register')
        .set('x-forwarded-for', uniqueIp())
        .send({ name: 'BTC khác', phone: fresh, password: TEST_PASSWORD, consent: true }),
    ]);
    expect([change.status, reg.status].filter((s) => s < 300)).toHaveLength(1);
    expect([change.status, reg.status].some((s) => s >= 500)).toBe(false);
    const holders = await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM users WHERE phone = ${fresh}`);
    expect(holders.rows[0]!.n).toBe('1');
  });
});
