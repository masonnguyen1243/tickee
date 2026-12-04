import { CreatedCheckerInvite, EmailInUseDetails, ErrorResponse, EventDetail, Me, Role } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sendAdminInvitation } from '../../src/modules/organizer/invitation-jobs.js';
import { TINGEE_MASTER, TINGEE_MERCHANT_CREATE_PATH, HttpTingeeMasterClient } from '../../src/modules/tingee/index.js';
import { Database } from '../../src/platform/db/index.js';
import { migrationDatabaseUrl, TEST_MASTER, TEST_WEB_ORIGIN, uniquePhone } from '../helpers.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import { createHarness, newEmail, sessionCookie, signUp, signUpPhoneOnly, TEST_PASSWORD, uniqueIp, type Harness } from './harness.js';
import { createOrg } from '../organizer/org-fixtures.js';

/*
 * `POST /v1/identity/register-invited` (Task 4): người được mời (Admin hoặc CTV) tạo tài khoản ngay trên trang lời mời.
 * Một transaction: tài khoản + nhận lời mời; không BTC mới, không gọi nhà cung cấp thanh toán. Cùng bộ test: email-less
 * nhận lời mời Admin qua endpoint nhận sẵn có (gắn email của lời mời).
 */

let fake: TingeeFake;
let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let orgId: string;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  const master = new HttpTingeeMasterClient({ baseUrl: fake.url, master: TEST_MASTER, timeoutMs: 1_500 });
  h = await createHarness({ TINGEE_BASE_URL: fake.url }, { overrides: [{ provide: TINGEE_MASTER, useValue: master }] });
  owner = await signUp(h);
});
afterAll(async () => {
  await h.close();
  await fake.close();
});
beforeEach(async () => {
  orgId = (
    await createOrg(h, owner, { name: 'CLB Cờ Vua' })
  ).id as string;
  fake.reset();
  fake.master.replies.length = 0;
  fake.master.merchants.clear();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const createCalls = () => fake.calls(TINGEE_MERCHANT_CREATE_PATH);
const count = async (query: ReturnType<typeof sql>) => Number((await h.db.orm.execute<{ n: string }>(query)).rows[0]!.n);
const totals = async () => ({
  users: await count(sql`SELECT count(*)::text AS n FROM users`),
  accounts: await count(sql`SELECT count(*)::text AS n FROM accounts`),
  orgs: await count(sql`SELECT count(*)::text AS n FROM organizations`),
  members: await count(sql`SELECT count(*)::text AS n FROM members`),
  checkers: await count(sql`SELECT count(*)::text AS n FROM checkers`),
});
const registerInvited = (body: Record<string, unknown>, ip = uniqueIp()) =>
  h.http.post('/v1/identity/register-invited').set('x-forwarded-for', ip).send(body);
const person = (overrides: Record<string, unknown> = {}) => ({
  name: 'Trần Thị Mời',
  phone: uniquePhone(),
  password: TEST_PASSWORD,
  consent: true,
  ...overrides,
});

/** Mời `email` làm Admin rồi gửi email → token. */
async function adminInvite(email: string, org = orgId): Promise<{ id: string; token: string }> {
  const res = await h.http.post(`/v1/orgs/${org}/invitations`).set('cookie', owner.cookie).send({ email }).expect(201);
  const id = res.body.id as string;
  expect(await sendAdminInvitation({ db: h.db, email: h.email, webOrigin: TEST_WEB_ORIGIN }, id)).toBe('sent');
  const token = h.email.sent.findLast((m) => m.to === email)?.text.match(/\/loi-moi-btc#([A-Za-z0-9_-]+)/)?.[1];
  if (!token) throw new Error('Không thấy link mời');
  return { id, token };
}

const rolesOf = async (userId: string) =>
  (await h.db.orm.execute<{ organization_id: string; role: string }>(sql`SELECT organization_id, role FROM members WHERE user_id = ${userId}`)).rows;

describe('register-invited: lời mời Admin', () => {
  it('token hợp lệ → 201, tài khoản mang email của lời mời, là Admin của BTC, không BTC mới, không gọi nhà cung cấp', async () => {
    const email = newEmail();
    const { token } = await adminInvite(email);
    const before = await totals();
    const body = person({ invitationToken: token });
    const res = await registerInvited(body);
    expect(res.status, res.text).toBe(201);
    expect(res.body).toEqual({ organizationId: orgId });

    const after = await totals();
    expect(after).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, members: before.members + 1 });
    expect(createCalls()).toHaveLength(0);

    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ email, phone: body.phone, name: body.name });
    expect(me.consentedAt).not.toBeNull();
    expect(await rolesOf(me.id)).toEqual([{ organization_id: orgId, role: Role.ADMIN }]);
    // Cookie dùng được để vào BTC ngay.
    await h.http.get(`/v1/orgs/${orgId}`).set('cookie', cookie).expect(200);
    // Lời mời đã được nhận bởi tài khoản này; không log mật khẩu hay token.
    const inv = await h.db.orm.execute<{ accepted_by: string }>(
      sql`SELECT accepted_by FROM organization_invitations WHERE token_hash IS NOT NULL AND accepted_by = ${me.id}`,
    );
    expect(inv.rows).toHaveLength(1);
    expect(h.logs.text).not.toContain(TEST_PASSWORD);
    expect(h.logs.text).not.toContain(token);
  });

  it('email trong body bị từ chối: email chỉ lấy từ lời mời', async () => {
    const { token } = await adminInvite(newEmail());
    const before = await totals();
    const res = await registerInvited(person({ invitationToken: token, email: newEmail() }));
    expect(res.status).toBe(400);
    expect(await totals()).toEqual(before);
  });

  it('email lời mời đã có tài khoản đăng nhập được → 409 EMAIL_IN_USE, không gì được tạo, lời mời còn dùng được', async () => {
    const existing = await signUp(h);
    const { token } = await adminInvite(existing.email);
    const before = await totals();
    const res = await registerInvited(person({ invitationToken: token }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    // Có tài khoản đăng nhập được → gợi ý đăng nhập (người gọi đã chứng minh có token lời mời).
    expect(EmailInUseDetails.parse(errorOf(res.body).details)).toEqual({ resolution: 'sign_in' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await totals()).toEqual(before);
    // Người đó đăng nhập rồi nhận lời mời bằng endpoint sẵn có.
    await h.http.post('/v1/org-invitations/accept').set('cookie', existing.cookie).send({ token }).expect(200);
  });

  it('email lời mời thuộc tài khoản cũ không mật khẩu (dòng không phải người mua) → 409 EMAIL_IN_USE', async () => {
    const email = newEmail();
    await h.db.orm.execute(
      sql`INSERT INTO users (name, email, email_verified, consented_at) VALUES ('Cũ', ${email}, true, now())`,
    );
    const { token } = await adminInvite(email);
    const before = await totals();
    const res = await registerInvited(person({ invitationToken: token }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    // Tài khoản cũ chưa có mật khẩu → gợi ý "Quên mật khẩu".
    expect(EmailInUseDetails.parse(errorOf(res.body).details)).toEqual({ resolution: 'reset_password' });
    expect(await totals()).toEqual(before);
  });

  it('email lời mời thuộc dòng người mua → dùng lại dòng đó', async () => {
    const email = newEmail();
    const buyerId = (
      await h.db.orm.execute<{ id: string }>(
        sql`INSERT INTO users (name, email, email_verified) VALUES ('', ${email}, true) RETURNING id`,
      )
    ).rows[0]!.id;
    const { token } = await adminInvite(email);
    const res = await registerInvited(person({ invitationToken: token })).expect(201);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200)).body);
    expect(me.id).toBe(buyerId);
    expect(await rolesOf(buyerId)).toEqual([{ organization_id: orgId, role: Role.ADMIN }]);
  });

  it('số điện thoại đã là số đăng nhập → 409 PHONE_IN_USE, không gì được tạo', async () => {
    const taken = await signUpPhoneOnly(h);
    const { token } = await adminInvite(newEmail());
    const before = await totals();
    const res = await registerInvited(person({ invitationToken: token, phone: taken.phone }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(await totals()).toEqual(before);
  });

  it('token sai, hết hạn, đã dùng, bị thu hồi → lỗi lời mời sẵn có, không tài khoản nào được tạo', async () => {
    const expired = await adminInvite(newEmail());
    await h.db.orm.execute(sql`UPDATE organization_invitations SET expires_at = now() - interval '1 minute' WHERE id = ${expired.id}`);
    const used = await adminInvite(newEmail());
    await registerInvited(person({ invitationToken: used.token })).expect(201);
    const revoked = await adminInvite(newEmail());
    await h.http.delete(`/v1/orgs/${orgId}/invitations/${revoked.id}`).set('cookie', owner.cookie).expect(204);
    const mid = await totals();

    const cases: [string, number, string][] = [
      ['khong-co-token-nay', 404, 'INVITATION_INVALID'],
      [expired.token, 410, 'INVITATION_EXPIRED'],
      [used.token, 409, 'INVITATION_USED'],
      [revoked.token, 404, 'INVITATION_INVALID'],
    ];
    for (const [token, status, code] of cases) {
      const res = await registerInvited(person({ invitationToken: token }));
      expect(res.status, token).toBe(status);
      expect(errorOf(res.body).code).toBe(code);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(await totals()).toEqual(mid);
  });

  it('mật khẩu thiếu chữ hoa → 400 VALIDATION_FAILED, details.issues có path `password` (lỗi theo ô, không phải invalid_union)', async () => {
    const { token } = await adminInvite(newEmail());
    const res = await registerInvited(person({ invitationToken: token, password: 'matkhau@123' }));
    expect(res.status).toBe(400);
    const paths = (errorOf(res.body).details as { issues: { path: string; code: string }[] }).issues;
    expect(paths.map((i) => i.path)).toContain('password');
    expect(paths.map((i) => i.code)).not.toContain('invalid_union');
    // Nhánh CTV cũng vậy.
    const checker = await registerInvited(person({ checkerInviteToken: 'bat-ky', password: 'matkhau@123' }));
    expect(checker.status).toBe(400);
    expect((errorOf(checker.body).details as { issues: { path: string }[] }).issues.map((i) => i.path)).toContain('password');
    // Thiếu đồng ý: cả hai nhánh union cùng lỗi theo ô nên Zod gộp thành `invalid_union` không path nếu không chọn nhánh trước.
    for (const tokenKey of ['invitationToken', 'checkerInviteToken']) {
      const body = Object.fromEntries(Object.entries(person({ [tokenKey]: 'bat-ky' })).filter(([k]) => k !== 'consent'));
      const noConsent = await registerInvited(body);
      expect(noConsent.status).toBe(400);
      const issues = (errorOf(noConsent.body).details as { issues: { path: string; code: string }[] }).issues;
      expect(issues).toEqual([expect.objectContaining({ path: 'consent' })]);
    }
  });

  it('hai yêu cầu đồng thời cùng token → đúng một tài khoản và một thành viên (bên thua không để lại tài khoản)', async () => {
    const { token } = await adminInvite(newEmail());
    const before = await totals();
    const [a, b] = await Promise.all([
      registerInvited(person({ invitationToken: token })),
      registerInvited(person({ invitationToken: token })),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const after = await totals();
    expect(after).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, members: before.members + 1 });
  });

  it('đăng ký bằng lời mời đồng thời với việc Owner gửi lại lời mời cùng email (nhiều vòng): không bên nào nhận 500 / deadlock', async () => {
    // `invite()` khóa dòng BTC rồi thu hồi lời mời cũ; `registerInvited` khóa dòng lời mời rồi chèn `members` (kiểm khóa
    // ngoại đọc dòng BTC). Nếu `invite()` giữ `FOR UPDATE`, hai bên chờ nhau → 40P01. Lệch pha tăng dần để trúng cửa sổ.
    for (let i = 0; i < 16; i++) {
      const org = (await createOrg(h, owner, { name: `Đua ${i}` })).id as string;
      const email = newEmail();
      const { token } = await adminInvite(email, org);
      const resend = async () => {
        await new Promise((r) => setTimeout(r, i * 15));
        return h.http.post(`/v1/orgs/${org}/invitations`).set('cookie', owner.cookie).send({ email });
      };
      const [reg, again] = await Promise.all([registerInvited(person({ invitationToken: token })), resend()]);
      expect([201, 404, 409], reg.text).toContain(reg.status);
      // Gửi lại sau khi đăng ký đã nhận lời mời → 409 (đã là thành viên): hợp lệ; chỉ 5xx (deadlock) là lỗi.
      expect([201, 409], again.text).toContain(again.status);
    }
  });
});

describe('register-invited: lời mời CTV', () => {
  const draft = {
    name: 'Giải chạy Hồ Tây 2026',
    startsAt: '2099-11-16T07:00:00+07:00',
    endsAt: '2099-11-16T17:00:00+07:00',
    refundPolicy: 'Hoàn 100% trước 7 ngày.',
  };
  async function eventWithInvite() {
    const base = `/v1/orgs/${orgId}/events`;
    const event = EventDetail.parse((await h.http.post(base).set('cookie', owner.cookie).send(draft).expect(201)).body);
    await h.http.post(`${base}/${event.id}/ticket-types`).set('cookie', owner.cookie).send({ name: 'Miễn phí', price: 0, capacity: 50 }).expect(201);
    await h.http.post(`${base}/${event.id}/publish`).set('cookie', owner.cookie).expect(200);
    const invite = CreatedCheckerInvite.parse((await h.http.post(`${base}/${event.id}/checker-invite`).set('cookie', owner.cookie).expect(201)).body);
    return { event, invite };
  }
  const checkerStatus = async (eventId: string, userId: string) =>
    (await h.db.orm.execute<{ status: string }>(sql`SELECT status FROM checkers WHERE event_id = ${eventId} AND user_id = ${userId}`)).rows[0]?.status;

  it('token hợp lệ → 201, có quyền soát vé sự kiện đó, không BTC mới, không gọi nhà cung cấp', async () => {
    const { event, invite } = await eventWithInvite();
    const before = await totals();
    const body = person({ checkerInviteToken: invite.token });
    const res = await registerInvited(body);
    expect(res.status, res.text).toBe(201);
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ email: null, phone: body.phone, name: body.name });
    expect(await checkerStatus(event.id, me.id)).toBe('active');
    const after = await totals();
    expect(after).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, checkers: before.checkers + 1 });
    expect(createCalls()).toHaveLength(0);
    expect(h.logs.text).not.toContain(invite.token);
  });

  it('có email tùy chọn: dùng làm email tài khoản; trùng tài khoản đăng nhập được → 409 EMAIL_IN_USE', async () => {
    const { event, invite } = await eventWithInvite();
    const email = newEmail();
    const res = await registerInvited(person({ checkerInviteToken: invite.token, email })).expect(201);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200)).body);
    expect(me.email).toBe(email);
    expect(await checkerStatus(event.id, me.id)).toBe('active');

    const before = await totals();
    const dup = await registerInvited(person({ checkerInviteToken: invite.token, email }));
    expect(dup.status).toBe(409);
    expect(errorOf(dup.body).code).toBe('EMAIL_IN_USE');
    // CTV tự nhập email (chưa chứng minh sở hữu): không gợi ý gì thêm.
    expect(errorOf(dup.body).details).toBeNull();
    expect(await totals()).toEqual(before);
  });

  it('token sai hoặc hết hạn → 404 CHECKER_INVITE_INVALID, không tài khoản nào được tạo; không token → 400', async () => {
    const { invite } = await eventWithInvite();
    // `checker_invites` chỉ sửa được bằng role migrator (như `checker-accept.test.ts`).
    const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1 });
    try {
      await migrator.pool.query(`UPDATE checker_invites SET expires_at = now() - interval '1 minute' WHERE id = $1`, [invite.invite.id]);
    } finally {
      await migrator.close();
    }
    const before = await totals();
    for (const token of ['khong-co-token', invite.token]) {
      const res = await registerInvited(person({ checkerInviteToken: token }));
      expect(res.status).toBe(404);
      expect(errorOf(res.body).code).toBe('CHECKER_INVITE_INVALID');
    }
    expect((await registerInvited(person())).status).toBe(400);
    expect(await totals()).toEqual(before);
  });
});

describe('nhận lời mời Admin bằng tài khoản chỉ có số điện thoại', () => {
  it('email của lời mời được gắn vào tài khoản, Me.email trả email đó, là Admin', async () => {
    const phoneOnly = await signUpPhoneOnly(h);
    const email = newEmail();
    const { token } = await adminInvite(email);
    await h.http.post('/v1/org-invitations/accept').set('cookie', phoneOnly.cookie).send({ token }).expect(200);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', phoneOnly.cookie).expect(200)).body);
    expect(me).toMatchObject({ id: phoneOnly.userId, email, phone: phoneOnly.phone });
    expect(await rolesOf(phoneOnly.userId)).toEqual([{ organization_id: orgId, role: Role.ADMIN }]);
    // Đăng nhập bằng email mới chạy.
    await h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier: email, password: TEST_PASSWORD }).expect(200);
  });

  it('email đã thuộc tài khoản đăng nhập được khác → 409 EMAIL_IN_USE, không gì đổi, lời mời còn treo', async () => {
    const phoneOnly = await signUpPhoneOnly(h);
    const other = await signUp(h);
    const { token } = await adminInvite(other.email);
    const res = await h.http.post('/v1/org-invitations/accept').set('cookie', phoneOnly.cookie).send({ token });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', phoneOnly.cookie).expect(200)).body);
    expect(me.email).toBeNull();
    expect(await rolesOf(phoneOnly.userId)).toEqual([]);
    await h.http.post('/v1/org-invitations/accept').set('cookie', other.cookie).send({ token }).expect(200);
  });

  it('email thuộc dòng người mua → từ chối EMAIL_IN_USE (không gộp dòng), không gì đổi', async () => {
    const phoneOnly = await signUpPhoneOnly(h);
    const email = newEmail();
    await h.db.orm.execute(sql`INSERT INTO users (name, email, email_verified) VALUES ('', ${email}, true)`);
    const { token } = await adminInvite(email);
    const res = await h.http.post('/v1/org-invitations/accept').set('cookie', phoneOnly.cookie).send({ token });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    expect(await rolesOf(phoneOnly.userId)).toEqual([]);
  });

  it('tài khoản có email khác vẫn nhận INVITATION_EMAIL_MISMATCH, email không đổi', async () => {
    const other = await signUp(h);
    const { token } = await adminInvite(newEmail());
    const res = await h.http.post('/v1/org-invitations/accept').set('cookie', other.cookie).send({ token });
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('INVITATION_EMAIL_MISMATCH');
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', other.cookie).expect(200)).body);
    expect(me.email).toBe(other.email);
  });

  it('lời mời hết hạn: không gắn email', async () => {
    const phoneOnly = await signUpPhoneOnly(h);
    const { id, token } = await adminInvite(newEmail());
    await h.db.orm.execute(sql`UPDATE organization_invitations SET expires_at = now() - interval '1 minute' WHERE id = ${id}`);
    const res = await h.http.post('/v1/org-invitations/accept').set('cookie', phoneOnly.cookie).send({ token });
    expect(res.status).toBe(410);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', phoneOnly.cookie).expect(200)).body);
    expect(me.email).toBeNull();
  });
});

describe('giới hạn đăng ký dùng chung', () => {
  it('lỗi lời mời và 409 tính vào 30 lần thất bại mỗi giờ mỗi IP → 429 REGISTER_RATE_LIMITED', async () => {
    const ip = uniqueIp();
    const taken = await signUpPhoneOnly(h);
    for (let i = 0; i < 30; i++) {
      const res = await registerInvited(person({ invitationToken: `khong-co-${i}` }), ip);
      expect(res.status).toBe(404);
    }
    const blocked = await registerInvited(person({ invitationToken: 'khong-co-nua', phone: taken.phone }), ip);
    expect(blocked.status).toBe(429);
    expect(errorOf(blocked.body).code).toBe('REGISTER_RATE_LIMITED');
    // Endpoint đăng ký BTC dùng chung bộ đếm.
    const reg = await h.http
      .post('/v1/identity/register')
      .set('x-forwarded-for', ip)
      .send({ name: 'BTC', phone: uniquePhone(), password: TEST_PASSWORD, consent: true });
    expect(reg.status).toBe(429);
    // IP khác không bị ảnh hưởng.
    expect((await registerInvited(person({ invitationToken: 'x' }))).status).toBe(404);
  });
});
