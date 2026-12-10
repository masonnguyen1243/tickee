import { randomUUID } from 'node:crypto';
import {
  AcceptedEventInvitation,
  ErrorResponse,
  EVENT_INVITATION_DAILY_LIMIT,
  EventInvitationPreview,
  EventMemberList,
  JobQueue,
  MembershipList,
  Permission,
} from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '../../src/platform/db/index.js';
import { migrationDatabaseUrl } from '../helpers.js';
import { createHarness, newEmail, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';
import { deliverInvitation, inviteByEmail, inviteWithToken } from '../support/event-invitations.js';

/*
 * Story 10.2: Owner mời theo email vào một Sự kiện, người nhận xem trước và nhận. Phủ các dòng I/O Matrix về lời mời
 * (mời, mời lại, tập quyền sai, mời Owner, mời người đã bị thu hồi, hạn mức, không phải Owner, xem trước, link không dùng
 * được, nhận, sai email, đã active, đã revoked, là Owner, thu hồi lời mời, đối tượng Sự kiện khác). Sửa quyền, thu hồi,
 * khôi phục ở `event-member-management.test.ts`; job gửi email ở `invitation-job.test.ts`; đăng ký qua lời mời ở
 * `test/identity/register-invited.test.ts`.
 */

type User = Awaited<ReturnType<typeof signUp>>;

const ORG_NAME = 'BTC Lời Mời Bí Mật';
const EVENT_NAME = 'Sự kiện Lời Mời Bí Mật';
const INVALID_MESSAGE = 'Lời mời đã hết hạn. Liên hệ người mời để nhận lời mời mới.';

let h: Harness;
let owner: User;
let orgId: string;
let eventId: string;
let siblingId: string;

const draft = {
  name: EVENT_NAME,
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

const createEvent = async (organizationId = orgId, user = owner, name = EVENT_NAME): Promise<string> =>
  (await h.http.post(`/v1/orgs/${organizationId}/events`).set('cookie', user.cookie).send({ ...draft, name }).expect(201))
    .body.id;

const base = (event = eventId, org = orgId) => `/v1/orgs/${org}/events/${event}`;
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const invite = (email: string, permissions = MANAGER, event = eventId) =>
  inviteWithToken(h, { orgId, eventId: event, owner, email, permissions });
const postInvite = (body: unknown, cookie = owner.cookie, event = eventId) =>
  h.http.post(`${base(event)}/invitations`).set('cookie', cookie).send(body as object);
const preview = (token: string, cookie?: string) => {
  const req = h.http.post('/v1/event-invitations/preview');
  return (cookie ? req.set('cookie', cookie) : req).send({ token });
};
const accept = (token: string, cookie: string) =>
  h.http.post('/v1/event-invitations/accept').set('cookie', cookie).send({ token });

async function invitationRow(id: string) {
  const { rows } = await h.db.pool.query<{
    email: string;
    permissions: string[];
    token_hash: string | null;
    accepted_at: Date | null;
    accepted_by: string | null;
    revoked_at: Date | null;
    invited_by: string;
    ttl_days: number;
  }>(
    `SELECT email, permissions, token_hash, accepted_at, accepted_by, revoked_at, invited_by,
            round(extract(epoch FROM expires_at - created_at) / 86400)::int AS ttl_days
       FROM event_invitations WHERE id = $1`,
    [id],
  );
  return rows[0]!;
}

async function memberRow(userId: string, event = eventId) {
  const { rows } = await h.db.pool.query<{
    id: string;
    status: string;
    permissions: string[];
    invited_via: string;
    invited_by: string | null;
  }>('SELECT id, status, permissions, invited_via, invited_by FROM event_members WHERE event_id = $1 AND user_id = $2', [
    event,
    userId,
  ]);
  return rows;
}

async function audits(targetId: string) {
  const { rows } = await h.db.pool.query<{
    action: string;
    actor_user_id: string | null;
    organization_id: string | null;
    target_type: string;
    changed_fields: string[] | null;
  }>(
    'SELECT action, actor_user_id, organization_id, target_type, changed_fields FROM audit_events WHERE target_id = $1 ORDER BY id',
    [targetId],
  );
  return rows;
}

/**
 * Cột cố định của lời mời (`expires_at`, `created_at`) bị chặn UPDATE với `tickee_app` (`UPDATE_PROTECTED_COLUMNS`); test
 * cần đẩy mốc về quá khứ thì ghi bằng role migrator.
 */
async function asMigrator(statement: string, params: unknown[]): Promise<void> {
  const migrator = new Database({ connectionString: migrationDatabaseUrl(), max: 1 });
  try {
    await migrator.pool.query(statement, params);
  } finally {
    await migrator.close();
  }
}

const invitationCount = async (event = eventId) =>
  Number((await h.db.pool.query('SELECT count(*)::int AS n FROM event_invitations WHERE event_id = $1', [event])).rows[0].n);

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: ORG_NAME })).id;
  eventId = await createEvent();
  siblingId = await createEvent(orgId, owner, 'Sự kiện anh em');
});
afterAll(async () => {
  await h.close();
});

describe('POST …/invitations (mời)', () => {
  it('Owner mời → 201, dòng event_invitations hạn 7 ngày chưa có token, job chỉ mang id và tên BTC, audit không có email', async () => {
    const email = newEmail();
    const res = await postInvite({ email: `  ${email.toUpperCase()} `, permissions: [Permission.ORDERS_VIEW, Permission.EVENT_EDIT] });
    expect(res.status, res.text).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    // Email chuẩn hóa chữ thường; quyền theo thứ tự khai báo.
    expect(res.body).toEqual({
      id: expect.any(String),
      email,
      permissions: ['event.edit', 'orders.view'],
      expiresAt: expect.any(String),
      // Story 10.5-c: lúc mời và trạng thái gửi email (job chưa chạy nên chưa gửi).
      createdAt: expect.any(String),
      emailSentAt: null,
    });
    expect(await invitationRow(res.body.id)).toEqual({
      email,
      permissions: ['event.edit', 'orders.view'],
      token_hash: null,
      accepted_at: null,
      accepted_by: null,
      revoked_at: null,
      invited_by: owner.userId,
      ttl_days: 7,
    });

    const { rows: jobs } = await h.db.pool.query<{ data: Record<string, unknown> }>(
      `SELECT data FROM pgboss.job WHERE name = $1 AND data->>'invitationId' = $2`,
      [JobQueue.EVENT_ACCESS_SEND_INVITATION, res.body.id],
    );
    expect(jobs).toEqual([{ data: { invitationId: res.body.id, organizationName: ORG_NAME } }]);

    const rows = await audits(res.body.id);
    expect(rows).toEqual([
      {
        action: 'event_member.invited',
        actor_user_id: owner.userId,
        organization_id: orgId,
        target_type: 'event_invitation',
        changed_fields: ['permissions'],
      },
    ]);
    const { rows: leaked } = await h.db.pool.query('SELECT 1 FROM audit_events WHERE row_to_json(audit_events)::text LIKE $1', [
      `%${email.split('@')[0]}%`,
    ]);
    expect(leaked).toEqual([]);
    expect(h.logs.text).not.toContain(email);
  });

  it('mời lại cùng email: lời mời trước bị thu hồi, lời mời mới thay; link cũ hết dùng, link mới dùng được', async () => {
    const email = newEmail();
    const first = await invite(email, SCANNER);
    await preview(first.token).expect(200);
    const second = await invite(email, MANAGER);
    expect((await invitationRow(first.invitation.id)).revoked_at).toBeInstanceOf(Date);
    expect((await invitationRow(second.invitation.id)).revoked_at).toBeNull();
    expect((await audits(first.invitation.id)).map((row) => row.action)).toEqual([
      'event_member.invited',
      'event_invitation.revoked',
    ]);
    const stale = await preview(first.token);
    expect(stale.status).toBe(404);
    expect(errorOf(stale.body).code).toBe('EVENT_INVITATION_INVALID');
    expect(EventInvitationPreview.parse((await preview(second.token).expect(200)).body).permissions).toEqual(MANAGER);
    // Danh sách chỉ còn lời mời mới của email đó.
    const list = EventMemberList.parse((await h.http.get(`${base()}/members`).set('cookie', owner.cookie).expect(200)).body);
    expect(list.invitations.filter((row) => row.email === email).map((row) => row.id)).toEqual([second.invitation.id]);
    // Cùng email ở Sự kiện khác là lời mời độc lập.
    await invite(email, SCANNER, siblingId);
    expect((await invitationRow(second.invitation.id)).revoked_at).toBeNull();
  });

  it('tập quyền sai (rỗng, quyền cấp BTC, một trong hai checkin.*, trùng) → 400 VALIDATION_FAILED (details.issues ở permissions), không ghi; body sai khác → 400', async () => {
    const before = await invitationCount();
    for (const permissions of [
      [],
      [Permission.ORG_READ],
      [Permission.ORDERS_VIEW, Permission.MEMBERS_MANAGE],
      [Permission.CHECKIN_SCAN],
      [Permission.CHECKIN_LOOKUP, Permission.ORDERS_VIEW],
      [Permission.ORDERS_VIEW, Permission.ORDERS_VIEW],
      ['khong.co.quyen.nay'],
    ]) {
      const res = await postInvite({ email: newEmail(), permissions });
      expect(res.status, JSON.stringify(permissions)).toBe(400);
      expect(errorOf(res.body).code, JSON.stringify(permissions)).toBe('VALIDATION_FAILED');
      const issues = (errorOf(res.body).details as { issues: { path: string }[] }).issues;
      expect(issues.length, JSON.stringify(permissions)).toBeGreaterThan(0);
      for (const issue of issues) expect(issue.path, JSON.stringify(permissions)).toMatch(/^permissions(\.|$)/);
    }
    for (const body of [{}, { email: 'khong-phai-email', permissions: MANAGER }, { email: newEmail() }, { email: newEmail(), permissions: 'manager' }]) {
      const res = await postInvite(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    }
    expect(await invitationCount()).toBe(before);
  });

  it('mời email của Owner BTC → 409 EVENT_INVITATION_OWNER; Owner của BTC khác thì mời được', async () => {
    const before = await invitationCount();
    const res = await postInvite({ email: owner.email, permissions: MANAGER });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EVENT_INVITATION_OWNER');
    expect(await invitationCount()).toBe(before);
    const otherOwner = await signUp(h);
    await createOrg(h, otherOwner, { name: 'BTC khác' });
    await postInvite({ email: otherOwner.email, permissions: SCANNER }).expect(201);
  });

  it('mời email của người đang bị thu hồi ở Sự kiện → 409 EVENT_MEMBER_REVOKED; bị thu hồi ở Sự kiện khác thì mời được', async () => {
    const user = await signUp(h);
    await addEventMember(h, { eventId, userId: user.userId, status: 'revoked', revokedBy: owner.userId });
    const before = await invitationCount();
    const res = await postInvite({ email: user.email, permissions: MANAGER });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EVENT_MEMBER_REVOKED');
    expect(await invitationCount()).toBe(before);
    await postInvite({ email: user.email, permissions: MANAGER }, owner.cookie, siblingId).expect(201);
  });

  it(`lời mời thứ ${EVENT_INVITATION_DAILY_LIMIT + 1} trong 24 giờ ở một Sự kiện → 429 EVENT_INVITATION_LIMIT_REACHED; Sự kiện khác không bị ảnh hưởng; lời mời cũ hơn 24 giờ không tính`, async () => {
    const limited = await createEvent(orgId, owner, 'Sự kiện kiểm hạn mức');
    for (let i = 0; i < EVENT_INVITATION_DAILY_LIMIT; i++) {
      await inviteByEmail(h, { orgId, eventId: limited, owner, email: newEmail(), permissions: SCANNER });
    }
    const res = await postInvite({ email: newEmail(), permissions: SCANNER }, owner.cookie, limited);
    expect(res.status).toBe(429);
    expect(errorOf(res.body).code).toBe('EVENT_INVITATION_LIMIT_REACHED');
    expect(await invitationCount(limited)).toBe(EVENT_INVITATION_DAILY_LIMIT);
    await postInvite({ email: newEmail(), permissions: SCANNER }).expect(201);
    // Một lời mời rơi ra ngoài cửa sổ 24 giờ: còn chỗ cho đúng một lời mời nữa.
    await asMigrator(
      `UPDATE event_invitations SET created_at = now() - interval '25 hours'
        WHERE id = (SELECT id FROM event_invitations WHERE event_id = $1 ORDER BY id LIMIT 1)`,
      [limited],
    );
    await postInvite({ email: newEmail(), permissions: SCANNER }, owner.cookie, limited).expect(201);
    expect((await postInvite({ email: newEmail(), permissions: SCANNER }, owner.cookie, limited)).status).toBe(429);
    // DB chặn `tickee_app` sửa các cột cố định của lời mời.
    await expect(
      h.db.pool.query(`UPDATE event_invitations SET expires_at = now() + interval '1 year' WHERE event_id = $1`, [limited]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      h.db.pool.query(`UPDATE event_invitations SET permissions = ARRAY['event.edit'] WHERE event_id = $1`, [limited]),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('Sự kiện lạ, sai dạng hoặc của BTC khác với Owner → 404 EVENT_NOT_FOUND ở mọi route quản lý', async () => {
    const otherOwner = await signUp(h);
    const otherOrg = (await createOrg(h, otherOwner, { name: 'BTC của người khác' })).id;
    const foreign = await createEvent(otherOrg, otherOwner);
    for (const event of [randomUUID(), 'khong-phai-uuid', foreign]) {
      const calls = [
        () => h.http.get(`${base(event)}/members`).set('cookie', owner.cookie),
        () => postInvite({ email: newEmail(), permissions: MANAGER }, owner.cookie, event),
        () => h.http.post(`${base(event)}/invitations/${randomUUID()}/revoke`).set('cookie', owner.cookie),
        () => h.http.post(`${base(event)}/invitations/${randomUUID()}/resend`).set('cookie', owner.cookie),
        () => h.http.patch(`${base(event)}/members/${randomUUID()}`).set('cookie', owner.cookie).send({ permissions: MANAGER }),
        () => h.http.post(`${base(event)}/members/${randomUUID()}/revoke`).set('cookie', owner.cookie),
        () => h.http.post(`${base(event)}/members/${randomUUID()}/restore`).set('cookie', owner.cookie),
      ];
      for (const call of calls) {
        const res = await call();
        expect(res.status, `${res.request.method} ${res.request.url}`).toBe(404);
        expect(errorOf(res.body).code).toBe('EVENT_NOT_FOUND');
      }
    }
  });

  it('Thành viên manager gọi mọi route quản lý của chính Sự kiện mình → 403 FORBIDDEN_ROLE, kể cả với chính mình; không ghi gì', async () => {
    const manager = await signUpEventMember(h, eventId, MANAGER);
    const before = await invitationCount();
    const calls = [
      () => h.http.get(`${base()}/members`).set('cookie', manager.cookie),
      () => postInvite({ email: newEmail(), permissions: MANAGER }, manager.cookie),
      () => h.http.post(`${base()}/invitations/${randomUUID()}/revoke`).set('cookie', manager.cookie),
      () => h.http.post(`${base()}/invitations/${randomUUID()}/resend`).set('cookie', manager.cookie),
      () => h.http.patch(`${base()}/members/${manager.memberId}`).set('cookie', manager.cookie).send({ permissions: [Permission.ORDERS_VIEW] }),
      () => h.http.post(`${base()}/members/${manager.memberId}/revoke`).set('cookie', manager.cookie),
      () => h.http.post(`${base()}/members/${manager.memberId}/restore`).set('cookie', manager.cookie),
    ];
    for (const call of calls) {
      const res = await call();
      expect(res.status, `${res.request.method} ${res.request.url}`).toBe(403);
      expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    }
    expect(await invitationCount()).toBe(before);
    expect((await memberRow(manager.userId))[0]).toMatchObject({ status: 'active', permissions: MANAGER });
  });
});

describe('POST /v1/event-invitations/preview', () => {
  it('lời mời còn hiệu lực: tên Sự kiện, tên BTC, tập quyền, email đã che; emailMatches null khi ẩn danh, true/false khi đã đăng nhập', async () => {
    const invitee = await signUp(h);
    const stranger = await signUp(h);
    const { token } = await invite(invitee.email, [Permission.ORDERS_VIEW, ...SCANNER]);
    const anonymous = await preview(token).expect(200);
    expect(anonymous.headers['cache-control']).toBe('no-store');
    const expected = {
      eventName: EVENT_NAME,
      organizationName: ORG_NAME,
      permissions: ['orders.view', 'checkin.scan', 'checkin.lookup'],
      maskedEmail: `${invitee.email[0]}***@vidu.vn`,
    };
    expect(EventInvitationPreview.parse(anonymous.body)).toEqual({ ...expected, emailMatches: null });
    expect(anonymous.text).not.toContain(invitee.email);
    expect((await preview(token, invitee.cookie).expect(200)).body).toEqual({ ...expected, emailMatches: true });
    expect((await preview(token, stranger.cookie).expect(200)).body).toEqual({ ...expected, emailMatches: false });
    const phoneOnly = await signUpPhoneOnly(h);
    expect((await preview(token, phoneOnly.cookie).expect(200)).body.emailMatches).toBe(false);
  });

  it('link sai, sai dạng, hết hạn, đã nhận, đã thu hồi → cùng 404 EVENT_INVITATION_INVALID, một câu, không lộ tên Sự kiện, BTC hay email', async () => {
    const invitee = await signUp(h);
    const accepted = await invite(invitee.email);
    await accept(accepted.token, invitee.cookie).expect(200);
    const revoked = await invite(newEmail());
    await h.http.post(`${base()}/invitations/${revoked.invitation.id}/revoke`).set('cookie', owner.cookie).expect(204);

    const responses = [];
    for (const token of ['A'.repeat(22), 'khong phai token', accepted.token, revoked.token]) {
      responses.push(await preview(token), await accept(token, invitee.cookie));
    }
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: { code: 'EVENT_INVITATION_INVALID', message: INVALID_MESSAGE, details: null } });
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect((await preview('').send({})).status).toBe(400);
  });

  it('lời mời quá hạn (đồng hồ DB) → 404 ở xem trước và nhận; không còn trong danh sách lời mời đang chờ', async () => {
    const invitee = await signUp(h);
    const { invitation, token } = await invite(invitee.email);
    await asMigrator(`UPDATE event_invitations SET expires_at = now() - interval '1 second' WHERE id = $1`, [invitation.id]);
    for (const res of [await preview(token), await accept(token, invitee.cookie)]) {
      expect(res.status).toBe(404);
      expect(errorOf(res.body).code).toBe('EVENT_INVITATION_INVALID');
    }
    expect(await memberRow(invitee.userId)).toEqual([]);
    const list = EventMemberList.parse((await h.http.get(`${base()}/members`).set('cookie', owner.cookie).expect(200)).body);
    expect(list.invitations.map((row) => row.id)).not.toContain(invitation.id);
    // Mời lại email đó vẫn được (lời mời quá hạn bị thu hồi, không vướng unique).
    await invite(invitee.email);
  });
});

describe('POST /v1/event-invitations/accept', () => {
  it('tài khoản có đúng email, chưa có dòng → dòng active invited_via email, invited_by; lời mời accepted; audit event_member.joined; memberships có Sự kiện; Sự kiện khác cùng BTC → 403 NOT_A_MEMBER', async () => {
    const invitee = await signUp(h);
    const { invitation, token } = await invite(invitee.email, MANAGER);
    await accept(token, invitee.cookie.replace(/=.*/, '=sai')).expect(401);
    const res = await accept(token, invitee.cookie);
    expect(res.status, res.text).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(AcceptedEventInvitation.parse(res.body)).toEqual({
      eventId,
      eventName: EVENT_NAME,
      organizationId: orgId,
      organizationName: ORG_NAME,
      permissions: MANAGER,
    });
    const [member] = await memberRow(invitee.userId);
    expect(member).toMatchObject({ status: 'active', permissions: MANAGER, invited_via: 'email', invited_by: owner.userId });
    expect(await invitationRow(invitation.id)).toMatchObject({ accepted_by: invitee.userId, revoked_at: null });
    expect((await invitationRow(invitation.id)).accepted_at).toBeInstanceOf(Date);
    expect(await audits(member!.id)).toEqual([
      {
        action: 'event_member.joined',
        actor_user_id: invitee.userId,
        organization_id: orgId,
        target_type: 'event_member',
        changed_fields: [],
      },
    ]);

    // Story 11.1 (Quyết định 1): dòng được ghi, nhưng người nhận là tài khoản Tickee nên dòng không cho quyền gì.
    const memberships = MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', invitee.cookie).expect(200)).body);
    expect(memberships).toEqual({ organizations: [], events: [] });
    for (const [event, path] of [eventId, siblingId].flatMap((id) =>
      ['', '/orders', '/ticket-types', '/checker-invite'].map((p) => [id, p] as const),
    )) {
      const res = await h.http.get(`${base(event)}${path}`).set('cookie', invitee.cookie);
      expect(res.status, path).toBe(403);
      expect(errorOf(res.body).code, path).toBe('NOT_A_MEMBER');
    }
    // Lời mời đã dùng: không nhận lại được, kể cả bởi chính người đó.
    expect(errorOf((await accept(token, invitee.cookie)).body).code).toBe('EVENT_INVITATION_INVALID');
    expect(await memberRow(invitee.userId)).toHaveLength(1);
  });

  it('tài khoản email khác hoặc không có email → 409 EVENT_INVITATION_EMAIL_MISMATCH kèm email đã che; không ghi gì, lời mời còn dùng được', async () => {
    const invitee = await signUp(h);
    const stranger = await signUp(h);
    const phoneOnly = await signUpPhoneOnly(h);
    const { invitation, token } = await invite(invitee.email);
    for (const caller of [stranger, phoneOnly]) {
      const res = await accept(token, caller.cookie);
      expect(res.status).toBe(409);
      expect(errorOf(res.body)).toMatchObject({
        code: 'EVENT_INVITATION_EMAIL_MISMATCH',
        details: { maskedEmail: `${invitee.email[0]}***@vidu.vn` },
      });
      expect(res.text).not.toContain(invitee.email);
      expect(await memberRow(caller.userId)).toEqual([]);
    }
    expect((await invitationRow(invitation.id)).accepted_at).toBeNull();
    await accept(token, invitee.cookie).expect(200);
  });

  it('đã active (vd. đã nhận link soát vé) → tập quyền là hợp hai tập, audit permissions_changed; lời mời không thêm quyền nào thì không audit', async () => {
    const invitee = await signUp(h);
    const memberId = await addEventMember(h, { eventId, userId: invitee.userId, permissions: SCANNER, invitedVia: 'link' });
    const first = await invite(invitee.email, [Permission.ORDERS_VIEW, Permission.EVENT_EDIT]);
    const res = await accept(first.token, invitee.cookie).expect(200);
    const union = ['event.edit', 'orders.view', 'checkin.scan', 'checkin.lookup'];
    expect(res.body.permissions).toEqual(union);
    // Dòng cũ giữ nguyên cách vào và id; chỉ tập quyền đổi.
    expect(await memberRow(invitee.userId)).toEqual([
      { id: memberId, status: 'active', permissions: union, invited_via: 'link', invited_by: null },
    ]);
    expect(await audits(memberId)).toEqual([
      {
        action: 'event_member.permissions_changed',
        actor_user_id: invitee.userId,
        organization_id: orgId,
        target_type: 'event_member',
        changed_fields: ['permissions'],
      },
    ]);
    const second = await invite(invitee.email, [Permission.ORDERS_VIEW]);
    expect((await accept(second.token, invitee.cookie).expect(200)).body.permissions).toEqual(union);
    expect(await audits(memberId)).toHaveLength(1);
    expect((await invitationRow(second.invitation.id)).accepted_by).toBe(invitee.userId);
  });

  it('đang revoked → 403 EVENT_ACCESS_REVOKED, không kích hoạt lại, lời mời giữ nguyên', async () => {
    const invitee = await signUp(h);
    const { invitation, token } = await invite(invitee.email, MANAGER);
    // Bị thu hồi sau khi lời mời đã gửi (mời người đang revoked bị chặn từ đầu).
    const memberId = await addEventMember(h, {
      eventId,
      userId: invitee.userId,
      permissions: SCANNER,
      status: 'revoked',
      revokedBy: owner.userId,
      invitedVia: 'link',
    });
    const res = await accept(token, invitee.cookie);
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('EVENT_ACCESS_REVOKED');
    expect(await memberRow(invitee.userId)).toEqual([
      { id: memberId, status: 'revoked', permissions: SCANNER, invited_via: 'link', invited_by: null },
    ]);
    expect(await invitationRow(invitation.id)).toMatchObject({ accepted_at: null, accepted_by: null, revoked_at: null });
    expect(await audits(memberId)).toEqual([]);
  });

  describe('Story 11.4: không cấp quyền đã hết qua lời mời', () => {
    /** Đặt giờ kết thúc thực tế của `event` (biểu thức SQL so với `now()`); giờ bắt đầu, kết thúc theo sau cho CHECK. */
    const setEnd = (event: string, at: string) =>
      h.db.pool.query(
        `UPDATE events SET effective_end_at = ${at}, ends_at = ${at} - interval '6 hours',
           starts_at = ${at} - interval '9 hours' WHERE id = $1`,
        [event],
      );

    it('nhận lời mời Soát vé sau mốc kết thúc → 409 EVENT_ACCESS_WINDOW_CLOSED checkin.scan, không ghi dòng', async () => {
      const event = await createEvent();
      const invitee = await signUp(h);
      const { invitation, token } = await invite(invitee.email, SCANNER, event);
      await setEnd(event, `now() - interval '1 day'`);
      const res = await accept(token, invitee.cookie);
      expect(res.status).toBe(409);
      expect(errorOf(res.body)).toMatchObject({
        code: 'EVENT_ACCESS_WINDOW_CLOSED',
        details: { permission: 'checkin.scan' },
      });
      expect(await memberRow(invitee.userId, event)).toEqual([]);
      expect(await invitationRow(invitation.id)).toMatchObject({ accepted_at: null, accepted_by: null });
    });

    it('nhận lời mời Xem Đơn 31 ngày sau mốc kết thúc → 409 orders.view, không ghi dòng', async () => {
      const event = await createEvent();
      const invitee = await signUp(h);
      const { token } = await invite(invitee.email, [Permission.ORDERS_VIEW], event);
      await setEnd(event, `now() - interval '31 days'`);
      const res = await accept(token, invitee.cookie);
      expect(res.status).toBe(409);
      expect(errorOf(res.body)).toMatchObject({
        code: 'EVENT_ACCESS_WINDOW_CLOSED',
        details: { permission: 'orders.view' },
      });
      expect(await memberRow(invitee.userId, event)).toEqual([]);
    });

    it('dòng đang revoked ở Sự kiện đã kết thúc → vẫn 403 EVENT_ACCESS_REVOKED, không phải 409', async () => {
      const event = await createEvent();
      const invitee = await signUp(h);
      const { token } = await invite(invitee.email, SCANNER, event);
      await addEventMember(h, {
        eventId: event,
        userId: invitee.userId,
        permissions: SCANNER,
        status: 'revoked',
        revokedBy: owner.userId,
        invitedVia: 'link',
      });
      await setEnd(event, `now() - interval '1 day'`);
      const res = await accept(token, invitee.cookie);
      expect(res.status).toBe(403);
      expect(errorOf(res.body).code).toBe('EVENT_ACCESS_REVOKED');
      expect((await memberRow(invitee.userId, event)).map((row) => row.status)).toEqual(['revoked']);
    });
  });

  it('người nhận là Owner của BTC → thành công, không ghi dòng thành viên, lời mời accepted', async () => {
    // Lời mời gửi khi người đó chưa là Owner; sau đó họ thành Owner của BTC (mô phỏng chuyển quyền bằng SQL).
    const formerOwner = await signUp(h);
    const org = (await createOrg(h, formerOwner, { name: 'BTC đổi Owner' })).id;
    const event = await createEvent(org, formerOwner);
    const invitee = await signUp(h);
    const invitation = await inviteByEmail(h, { orgId: org, eventId: event, owner: formerOwner, email: invitee.email });
    const token = await deliverInvitation(h, invitation.id);
    await h.db.pool.query('UPDATE members SET user_id = $2 WHERE organization_id = $1', [org, invitee.userId]);

    const res = await accept(token, invitee.cookie).expect(200);
    expect(res.body).toMatchObject({ eventId: event, organizationId: org, permissions: MANAGER });
    expect(await memberRow(invitee.userId, event)).toEqual([]);
    expect(await invitationRow(invitation.id)).toMatchObject({ accepted_by: invitee.userId });
  });

  it('hai lần nhận song song của cùng người chỉ ra một dòng và một audit; lần thua nhận 404', async () => {
    const invitee = await signUp(h);
    const { token } = await invite(invitee.email, SCANNER);
    const results = await Promise.all([accept(token, invitee.cookie), accept(token, invitee.cookie)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 404]);
    const rows = await memberRow(invitee.userId);
    expect(rows).toHaveLength(1);
    expect((await audits(rows[0]!.id)).map((row) => row.action)).toEqual(['event_member.joined']);
  });

  it('nhận được khi Sự kiện đã hủy hoặc đã kết thúc (vẫn cần người xem Đơn, xử lý hoàn tiền)', async () => {
    const ended = await createEvent(orgId, owner, 'Sự kiện đã kết thúc');
    const invitee = await signUp(h);
    const { token } = await invite(invitee.email, [Permission.ORDERS_VIEW], ended);
    await h.db.pool.query(`UPDATE events SET status = 'cancelled', effective_end_at = now() - interval '1 hour' WHERE id = $1`, [ended]);
    await preview(token).expect(200);
    await accept(token, invitee.cookie).expect(200);
    expect((await memberRow(invitee.userId, ended))[0]).toMatchObject({ status: 'active', permissions: ['orders.view'] });
  });
});

describe('POST …/invitations/:invitationId/revoke (thu hồi lời mời)', () => {
  const revoke = (invitationId: string, event = eventId) =>
    h.http.post(`${base(event)}/invitations/${invitationId}/revoke`).set('cookie', owner.cookie);

  it('lời mời đang chờ → 204, link hết dùng, audit; thu hồi lại → 204 không ghi thêm', async () => {
    const invitee = await signUp(h);
    const { invitation, token } = await invite(invitee.email);
    const res = await revoke(invitation.id);
    expect(res.status).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await invitationRow(invitation.id)).revoked_at).toBeInstanceOf(Date);
    expect(errorOf((await accept(token, invitee.cookie)).body).code).toBe('EVENT_INVITATION_INVALID');
    expect(await memberRow(invitee.userId)).toEqual([]);
    await revoke(invitation.id).expect(204);
    expect((await audits(invitation.id)).map((row) => row.action)).toEqual(['event_member.invited', 'event_invitation.revoked']);
  });

  it('lời mời đã nhận, id lạ, sai dạng, hoặc của Sự kiện khác → 404 NOT_FOUND, không đổi gì', async () => {
    const invitee = await signUp(h);
    const accepted = await invite(invitee.email);
    await accept(accepted.token, invitee.cookie).expect(200);
    const elsewhere = await invite(newEmail(), SCANNER, siblingId);
    for (const id of [accepted.invitation.id, randomUUID(), 'khong-phai-uuid', elsewhere.invitation.id]) {
      const res = await revoke(id);
      expect(res.status, id).toBe(404);
      expect(errorOf(res.body).code, id).toBe('NOT_FOUND');
    }
    expect((await invitationRow(accepted.invitation.id)).revoked_at).toBeNull();
    expect((await invitationRow(elsewhere.invitation.id)).revoked_at).toBeNull();
    await revoke(elsewhere.invitation.id, siblingId).expect(204);
  });
});
