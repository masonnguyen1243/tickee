import { CreatedCheckerInvite, ErrorResponse, EventDetail, Me } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TINGEE_MASTER, TINGEE_MERCHANT_CREATE_PATH, HttpTingeeMasterClient } from '../../src/modules/tingee/index.js';
import { Database } from '../../src/platform/db/index.js';
import { migrationDatabaseUrl, TEST_MASTER, uniquePhone } from '../helpers.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import { createHarness, newEmail, sessionCookie, signUp, signUpPhoneOnly, TEST_PASSWORD, uniqueIp, type Harness } from './harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { inviteWithToken } from '../support/event-invitations.js';
import { MANAGER, SCANNER } from '../support/event-members.js';

/*
 * `POST /v1/identity/register-invited` (Task 4): người mở link soát vé tạo tài khoản ngay trên trang lời mời. Một
 * transaction: tài khoản + nhận link (dòng `event_members` bộ Soát vé, `invited_via = 'link'`); không BTC mới, không gọi
 * nhà cung cấp thanh toán. Story 10.1 gỡ biến thể `invitationToken` (lời mời Admin của BTC) cùng các route lời mời Admin:
 * body chỉ còn `checkerInviteToken`. Story 10.2 thêm dạng `eventInvitationToken` (lời mời Sự kiện qua email): tài khoản
 * tạo với email của lời mời và nhận lời mời trong cùng transaction.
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
  eventMembers: await count(sql`SELECT count(*)::text AS n FROM event_members`),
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

const draft = {
  name: 'Giải chạy Hồ Tây 2026',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Hoàn 100% trước 7 ngày.',
};

/** Sự kiện miễn phí đã mở bán của BTC `org`, kèm link soát vé mới (Owner tạo). */
async function eventWithInvite(org = orgId) {
  const base = `/v1/orgs/${org}/events`;
  const event = EventDetail.parse((await h.http.post(base).set('cookie', owner.cookie).send(draft).expect(201)).body);
  await h.http.post(`${base}/${event.id}/ticket-types`).set('cookie', owner.cookie).send({ name: 'Miễn phí', price: 0, capacity: 50 }).expect(201);
  await h.http.post(`${base}/${event.id}/publish`).set('cookie', owner.cookie).expect(200);
  const invite = CreatedCheckerInvite.parse((await h.http.post(`${base}/${event.id}/checker-invite`).set('cookie', owner.cookie).expect(201)).body);
  return { event, invite };
}

/** Dòng `event_members` của `userId` ở Sự kiện (không có → `undefined`). */
const memberRow = async (eventId: string, userId: string) =>
  (
    await h.db.orm.execute<{ status: string; permissions: string[]; invited_via: string; organization_id: string }>(
      sql`SELECT status, permissions, invited_via, organization_id FROM event_members
          WHERE event_id = ${eventId} AND user_id = ${userId}`,
    )
  ).rows[0];
const checkerStatus = async (eventId: string, userId: string) => (await memberRow(eventId, userId))?.status;

const rolesOf = async (userId: string) =>
  (await h.db.orm.execute<{ organization_id: string; role: string }>(sql`SELECT organization_id, role FROM members WHERE user_id = ${userId}`)).rows;

describe('register-invited: link soát vé (CTV)', () => {
  it('token hợp lệ → 201, ghi dòng soát vé (Story 11.1: không cho quyền gì), không BTC mới, không gọi nhà cung cấp', async () => {
    const { event, invite } = await eventWithInvite();
    const before = await totals();
    const body = person({ checkerInviteToken: invite.token });
    const res = await registerInvited(body);
    expect(res.status, res.text).toBe(201);
    expect(res.body).toEqual({ eventId: event.id });
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ email: null, phone: body.phone, name: body.name });
    expect(me.consentedAt).not.toBeNull();
    expect(await memberRow(event.id, me.id)).toEqual({
      status: 'active',
      permissions: SCANNER,
      invited_via: 'link',
      organization_id: orgId,
    });
    // Không thành thành viên cấp BTC. Story 11.1 (Quyết định 1): dòng của tài khoản Tickee không cho quyền gì, nên cookie
    // không vào được Màn quét lẫn BTC (luồng link vẫn ghi dòng tới Story 11.5).
    expect(await rolesOf(me.id)).toEqual([]);
    expect(errorOf((await h.http.get(`/v1/checkin/events/${event.id}`).set('cookie', cookie).expect(403)).body).code).toBe('NOT_A_MEMBER');
    expect(errorOf((await h.http.get(`/v1/orgs/${orgId}`).set('cookie', cookie).expect(403)).body).code).toBe('NOT_A_MEMBER');
    const after = await totals();
    expect(after).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, eventMembers: before.eventMembers + 1 });
    expect(createCalls()).toHaveLength(0);
    expect(h.logs.text).not.toContain(invite.token);
    expect(h.logs.text).not.toContain(TEST_PASSWORD);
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

  it('biến thể invitationToken (lời mời Admin) đã gỡ ở Story 10.1 → 400 VALIDATION_FAILED, kể cả khi kèm checkerInviteToken hợp lệ; không gì được tạo', async () => {
    const { invite } = await eventWithInvite();
    const before = await totals();
    for (const body of [
      person({ invitationToken: 'bat-ky-token' }),
      person({ invitationToken: 'bat-ky-token', checkerInviteToken: invite.token }),
    ]) {
      const res = await registerInvited(body);
      expect(res.status).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(await totals()).toEqual(before);
  });

  it('email (tùy chọn) thuộc tài khoản cũ không mật khẩu (dòng không phải người mua) → 409 EMAIL_IN_USE, không gợi ý, không gì được tạo', async () => {
    const { invite } = await eventWithInvite();
    const email = newEmail();
    await h.db.orm.execute(
      sql`INSERT INTO users (name, email, email_verified, consented_at) VALUES ('Cũ', ${email}, true, now())`,
    );
    const before = await totals();
    const res = await registerInvited(person({ checkerInviteToken: invite.token, email }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    // Người gọi tự nhập email (chưa chứng minh sở hữu): không lộ tài khoản đó đăng nhập được hay chưa.
    expect(errorOf(res.body).details).toBeNull();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await totals()).toEqual(before);
  });

  it('email (tùy chọn) thuộc dòng người mua → dùng lại dòng đó', async () => {
    const { event, invite } = await eventWithInvite();
    const email = newEmail();
    const buyerId = (
      await h.db.orm.execute<{ id: string }>(
        sql`INSERT INTO users (name, email, email_verified) VALUES ('', ${email}, true) RETURNING id`,
      )
    ).rows[0]!.id;
    const before = await totals();
    const res = await registerInvited(person({ checkerInviteToken: invite.token, email })).expect(201);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200)).body);
    expect(me.id).toBe(buyerId);
    expect(me.email).toBe(email);
    expect(await checkerStatus(event.id, buyerId)).toBe('active');
    expect(await totals()).toEqual({ ...before, accounts: before.accounts + 1, eventMembers: before.eventMembers + 1 });
  });

  it('số điện thoại đã là số đăng nhập → 409 PHONE_IN_USE, không gì được tạo', async () => {
    const taken = await signUpPhoneOnly(h);
    const { invite } = await eventWithInvite();
    const before = await totals();
    const res = await registerInvited(person({ checkerInviteToken: invite.token, phone: taken.phone }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await totals()).toEqual(before);
  });

  it('mật khẩu thiếu chữ hoa → 400 VALIDATION_FAILED, details.issues có path `password`; thiếu đồng ý → path `consent` (lỗi theo ô, không phải invalid_union)', async () => {
    const res = await registerInvited(person({ checkerInviteToken: 'bat-ky', password: 'matkhau@123' }));
    expect(res.status).toBe(400);
    const paths = (errorOf(res.body).details as { issues: { path: string; code: string }[] }).issues;
    expect(paths.map((i) => i.path)).toContain('password');
    expect(paths.map((i) => i.code)).not.toContain('invalid_union');
    const body = Object.fromEntries(Object.entries(person({ checkerInviteToken: 'bat-ky' })).filter(([k]) => k !== 'consent'));
    const noConsent = await registerInvited(body);
    expect(noConsent.status).toBe(400);
    const issues = (errorOf(noConsent.body).details as { issues: { path: string; code: string }[] }).issues;
    expect(issues).toEqual([expect.objectContaining({ path: 'consent' })]);
  });

  it('hai yêu cầu đồng thời cùng link và cùng số điện thoại → đúng một tài khoản và một dòng thành viên (bên thua không để lại tài khoản)', async () => {
    const { invite } = await eventWithInvite();
    const before = await totals();
    const phone = uniquePhone();
    const [a, b] = await Promise.all([
      registerInvited(person({ checkerInviteToken: invite.token, phone })),
      registerInvited(person({ checkerInviteToken: invite.token, phone })),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(errorOf((a.status === 409 ? a : b).body).code).toBe('PHONE_IN_USE');
    const after = await totals();
    expect(after).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, eventMembers: before.eventMembers + 1 });
  });

  it('đăng ký bằng link đồng thời với việc Owner "Tạo link mới" cho cùng Sự kiện (nhiều vòng): không bên nào nhận 500 / deadlock', async () => {
    // "Tạo link mới" khóa dòng Sự kiện `FOR UPDATE` rồi thu hồi link cũ; `registerInvited` khóa Sự kiện `FOR SHARE` trước
    // mọi khóa advisory của đăng ký rồi chèn `event_members`. Lệch pha tăng dần để trúng cửa sổ.
    const org = (await createOrg(h, owner, { name: 'Đua link' })).id as string;
    for (let i = 0; i < 16; i++) {
      const { event, invite } = await eventWithInvite(org);
      const renew = async () => {
        await new Promise((r) => setTimeout(r, i * 15));
        return h.http.post(`/v1/orgs/${org}/events/${event.id}/checker-invite`).set('cookie', owner.cookie);
      };
      const [reg, again] = await Promise.all([registerInvited(person({ checkerInviteToken: invite.token })), renew()]);
      // Đăng ký thắng → 201; link đã bị thay trước → 404 CHECKER_INVITE_INVALID. Chỉ 5xx (deadlock) là lỗi.
      expect([201, 404], reg.text).toContain(reg.status);
      expect(again.status, again.text).toBe(201);
    }
  });
});

describe('register-invited: lời mời Sự kiện qua email (Story 10.2)', () => {
  /** Sự kiện nháp của BTC kèm một lời mời bộ `manager` gửi tới `email` (token đọc từ email như người nhận). */
  async function eventWithInvitation(email = newEmail(), permissions = MANAGER) {
    const event = EventDetail.parse(
      (await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(draft).expect(201)).body,
    );
    const { invitation, token } = await inviteWithToken(h, { orgId, eventId: event.id, owner, email, permissions });
    return { event, invitation, token, email };
  }
  const invitationOf = async (id: string) =>
    (
      await h.db.orm.execute<{ accepted_by: string | null; revoked_at: Date | null }>(
        sql`SELECT accepted_by, revoked_at FROM event_invitations WHERE id = ${id}`,
      )
    ).rows[0]!;

  it('token hợp lệ → 201: tài khoản tạo với email của lời mời, dòng Sự kiện đúng tập quyền (Story 11.1: không cho quyền gì), lời mời accepted; không BTC mới, không gọi nhà cung cấp', async () => {
    const { event, invitation, token, email } = await eventWithInvitation();
    const before = await totals();
    const body = person({ eventInvitationToken: token });
    const res = await registerInvited(body);
    expect(res.status, res.text).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      eventId: event.id,
      eventInvitation: {
        eventId: event.id,
        eventName: draft.name,
        organizationId: orgId,
        organizationName: 'CLB Cờ Vua',
        permissions: MANAGER,
      },
    });
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ email, phone: body.phone, name: body.name });
    expect(me.consentedAt).not.toBeNull();
    expect(await memberRow(event.id, me.id)).toEqual({
      status: 'active',
      permissions: MANAGER,
      invited_via: 'email',
      organization_id: orgId,
    });
    expect(await invitationOf(invitation.id)).toEqual({ accepted_by: me.id, revoked_at: null });
    expect(await rolesOf(me.id)).toEqual([]);
    // Story 11.1 (Quyết định 1): dòng của tài khoản Tickee không cho quyền gì, kể cả ở Sự kiện được mời.
    expect(errorOf((await h.http.get(`/v1/orgs/${orgId}/events/${event.id}/orders`).set('cookie', cookie).expect(403)).body).code).toBe('NOT_A_MEMBER');
    expect(errorOf((await h.http.get(`/v1/orgs/${orgId}`).set('cookie', cookie).expect(403)).body).code).toBe('NOT_A_MEMBER');
    expect(await totals()).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, eventMembers: before.eventMembers + 1 });
    expect(createCalls()).toHaveLength(0);
    expect(h.logs.text).not.toContain(token);
    expect(h.logs.text).not.toContain(TEST_PASSWORD);
  });

  it('email của lời mời đã có tài khoản → 409 EMAIL_IN_USE kèm gợi ý, không gì được tạo, lời mời còn dùng được', async () => {
    const existing = await signUp(h);
    const { event, invitation, token } = await eventWithInvitation(existing.email);
    const before = await totals();
    const res = await registerInvited(person({ eventInvitationToken: token }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body)).toMatchObject({ code: 'EMAIL_IN_USE', details: { resolution: 'sign_in' } });
    expect(await totals()).toEqual(before);
    expect(await invitationOf(invitation.id)).toEqual({ accepted_by: null, revoked_at: null });
    // Người đó đăng nhập rồi nhận như thường.
    await h.http.post('/v1/event-invitations/accept').set('cookie', existing.cookie).send({ token }).expect(200);
    expect((await memberRow(event.id, existing.userId))?.status).toBe('active');
  });

  it('email của lời mời thuộc dòng người mua → dùng lại dòng đó', async () => {
    const email = newEmail();
    const { rows } = await h.db.pool.query<{ id: string }>(
      `INSERT INTO users (email, name, email_verified) VALUES ($1, '', true) RETURNING id`,
      [email],
    );
    const { event, token } = await eventWithInvitation(email);
    const before = await totals();
    const res = await registerInvited(person({ eventInvitationToken: token })).expect(201);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200)).body);
    expect(me.id).toBe(rows[0]!.id);
    expect((await memberRow(event.id, me.id))?.status).toBe('active');
    expect((await totals()).users).toBe(before.users);
  });

  it('token sai, lời mời đã thu hồi hoặc đã nhận → 404 EVENT_INVITATION_INVALID, không tài khoản nào được tạo', async () => {
    const revoked = await eventWithInvitation();
    await h.http
      .post(`/v1/orgs/${orgId}/events/${revoked.event.id}/invitations/${revoked.invitation.id}/revoke`)
      .set('cookie', owner.cookie)
      .expect(204);
    const used = await eventWithInvitation();
    await registerInvited(person({ eventInvitationToken: used.token })).expect(201);
    const before = await totals();
    for (const token of ['A'.repeat(22), 'khong phai token', revoked.token, used.token]) {
      const res = await registerInvited(person({ eventInvitationToken: token }));
      expect(res.status, token).toBe(404);
      expect(errorOf(res.body).code, token).toBe('EVENT_INVITATION_INVALID');
    }
    expect(await totals()).toEqual(before);
  });

  it('gửi kèm email, gửi cả hai token, hoặc không token nào → 400 VALIDATION_FAILED, không gì được tạo', async () => {
    const { token, invitation } = await eventWithInvitation();
    const { invite } = await eventWithInvite();
    const before = await totals();
    for (const body of [
      person({ eventInvitationToken: token, email: newEmail() }),
      person({ eventInvitationToken: token, checkerInviteToken: invite.token }),
      person(),
    ]) {
      const res = await registerInvited(body);
      expect(res.status, JSON.stringify(Object.keys(body))).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    }
    expect(await totals()).toEqual(before);
    expect(await invitationOf(invitation.id)).toEqual({ accepted_by: null, revoked_at: null });
  });

  it('số điện thoại đã là số đăng nhập → 409 PHONE_IN_USE, không gì được tạo, lời mời còn dùng được', async () => {
    const taken = await signUpPhoneOnly(h);
    const { token, invitation } = await eventWithInvitation();
    const before = await totals();
    const res = await registerInvited(person({ eventInvitationToken: token, phone: taken.phone }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(await totals()).toEqual(before);
    expect(await invitationOf(invitation.id)).toEqual({ accepted_by: null, revoked_at: null });
  });

  it('hai yêu cầu đồng thời cùng lời mời, khác số điện thoại → đúng một tài khoản và một dòng thành viên', async () => {
    const { event, token } = await eventWithInvitation();
    const before = await totals();
    const results = await Promise.all([
      registerInvited(person({ eventInvitationToken: token })),
      registerInvited(person({ eventInvitationToken: token })),
    ]);
    expect(results.map((res) => res.status).sort(), results.map((res) => res.text).join(' | ')).toEqual([201, 409]);
    expect(errorOf(results.find((res) => res.status === 409)!.body).code).toBe('EMAIL_IN_USE');
    const after = await totals();
    expect(after).toEqual({ ...before, users: before.users + 1, accounts: before.accounts + 1, eventMembers: before.eventMembers + 1 });
    const { rows } = await h.db.pool.query('SELECT 1 FROM event_members WHERE event_id = $1', [event.id]);
    expect(rows).toHaveLength(1);
  });
});

describe('giới hạn đăng ký dùng chung', () => {
  it('lỗi link soát vé và 409 tính vào 30 lần thất bại mỗi giờ mỗi IP → 429 REGISTER_RATE_LIMITED', async () => {
    const ip = uniqueIp();
    const taken = await signUpPhoneOnly(h);
    for (let i = 0; i < 30; i++) {
      const res = await registerInvited(person({ checkerInviteToken: `khong-co-${i}` }), ip);
      expect(res.status).toBe(404);
    }
    const blocked = await registerInvited(person({ checkerInviteToken: 'khong-co-nua', phone: taken.phone }), ip);
    expect(blocked.status).toBe(429);
    expect(errorOf(blocked.body).code).toBe('REGISTER_RATE_LIMITED');
    // Endpoint đăng ký BTC dùng chung bộ đếm.
    const reg = await h.http
      .post('/v1/identity/register')
      .set('x-forwarded-for', ip)
      .send({ name: 'BTC', phone: uniquePhone(), password: TEST_PASSWORD, consent: true });
    expect(reg.status).toBe(429);
    // IP khác không bị ảnh hưởng.
    expect((await registerInvited(person({ checkerInviteToken: 'x' }))).status).toBe(404);
  });
});
