import { randomUUID } from 'node:crypto';
import {
  ErrorResponse,
  EventMemberList,
  JobQueue,
  MembershipList,
  Permission,
  REAUTH_HEADER,
  type EventPermission,
} from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, newEmail, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';
import { inviteByEmail, inviteWithToken } from '../support/event-invitations.js';
import { groupReauthToken } from '../support/member-accounts.js';

/*
 * Story 10.2: tab Thành viên của Owner. Danh sách, "Sửa quyền", "Thu hồi", "Khôi phục", và hệ quả với kết nối Google
 * Sheets do người mất quyền cấp (AD-23): `auth_revoked` (`grantor_removed`) trong cùng transaction, kèm job email. Lời
 * mời và nhận ở `event-invitations.test.ts`; quyền của route (chỉ Owner) ở đó và ở `test/organizer/isolation.test.ts`.
 */

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let owner: User;
let orgId: string;
let eventId: string;
let siblingId: string;

const draft = {
  name: 'Sự kiện kiểm tab Thành viên',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

const createEvent = async (): Promise<string> =>
  (await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(draft).expect(201)).body.id;

const base = (event = eventId) => `/v1/orgs/${orgId}/events/${event}`;
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
/** Grant nhóm của Owner, lấy một lần (còn hạn 5 phút, đủ cho cả file): Story 11.3, sửa quyền ngoài Soát vé cần grant. */
let grant: string;
const patch = (memberId: string, permissions: unknown, event = eventId) =>
  h.http
    .patch(`${base(event)}/members/${memberId}`)
    .set('cookie', owner.cookie)
    .set(REAUTH_HEADER, grant)
    .send({ permissions });
const act = (memberId: string, action: 'revoke' | 'restore', event = eventId) =>
  h.http.post(`${base(event)}/members/${memberId}/${action}`).set('cookie', owner.cookie);

async function memberOf(memberId: string) {
  const { rows } = await h.db.pool.query<{
    status: string;
    permissions: string[];
    revoked_by: string | null;
    revoked_at: Date | null;
  }>('SELECT status, permissions, revoked_by, revoked_at FROM event_members WHERE id = $1', [memberId]);
  return rows[0]!;
}

async function audits(memberId: string) {
  const { rows } = await h.db.pool.query<{ action: string; actor_user_id: string; changed_fields: string[] }>(
    `SELECT action, actor_user_id, changed_fields FROM audit_events WHERE target_type = 'event_member' AND target_id = $1 ORDER BY id`,
    [memberId],
  );
  return rows;
}

/** Kết nối Google Sheets `active` của Sự kiện do `grantedBy` cấp, ghi thẳng DB (không gọi Google). Trả id kết nối. */
async function connectSheet(event: string, grantedBy: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token)
     VALUES ($1, $2, $3, 'active', 'v1:khong-dung') RETURNING id`,
    [orgId, event, grantedBy],
  );
  return rows[0]!.id;
}

async function sheetOf(connectionId: string) {
  const { rows } = await h.db.pool.query<{ status: string; last_error_code: string | null; auth_revoked_at: Date | null }>(
    'SELECT status, last_error_code, auth_revoked_at FROM sheet_connections WHERE id = $1',
    [connectionId],
  );
  return rows[0]!;
}

const revokedEmailJobs = async (connectionId: string) =>
  (
    await h.db.pool.query(`SELECT 1 FROM pgboss.job WHERE name = $1 AND data->>'connectionId' = $2`, [
      JobQueue.INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL,
      connectionId,
    ])
  ).rows.length;

const UNTOUCHED = { status: 'active', last_error_code: null, auth_revoked_at: null };
const GRANTOR_REMOVED = { status: 'auth_revoked', last_error_code: 'grantor_removed' };

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC tab Thành viên' })).id;
  grant = await groupReauthToken(h, owner);
  eventId = await createEvent();
  siblingId = await createEvent();
});
afterAll(async () => {
  await h.close();
});

describe('GET …/members', () => {
  it('mọi thành viên của Sự kiện (kể cả bộ scanner và đã bị thu hồi) theo lúc vào, kèm lời mời đang chờ; không có dòng của Sự kiện khác, không có Owner', async () => {
    const event = await createEvent();
    const manager = await signUp(h);
    await h.db.pool.query('UPDATE users SET name = $2 WHERE id = $1', [manager.userId, '  Trần Minh Anh ']);
    const scanner = await signUpPhoneOnly(h);
    const revoked = await signUp(h);
    const managerId = await addEventMember(h, { eventId: event, userId: manager.userId, permissions: MANAGER });
    const scannerId = await addEventMember(h, { eventId: event, userId: scanner.userId, permissions: SCANNER, invitedVia: 'link' });
    const revokedId = await addEventMember(h, {
      eventId: event,
      userId: revoked.userId,
      permissions: [Permission.ORDERS_VIEW],
      status: 'revoked',
      revokedBy: owner.userId,
    });
    await addEventMember(h, { eventId: siblingId, userId: (await signUp(h)).userId });
    const pendingEmail = newEmail();
    const older = await inviteByEmail(h, { orgId, eventId: event, owner, email: newEmail(), permissions: SCANNER });
    const newer = await inviteByEmail(h, { orgId, eventId: event, owner, email: pendingEmail, permissions: [Permission.ORDERS_VIEW] });
    await inviteByEmail(h, { orgId, eventId: siblingId, owner, email: newEmail() });

    const res = await h.http.get(`${base(event)}/members`).set('cookie', owner.cookie).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const list = EventMemberList.parse(res.body);
    expect(list.members).toEqual([
      {
        id: managerId,
        name: 'Trần Minh Anh',
        email: manager.email,
        phone: null,
        username: null,
        displayName: null,
        accountStatus: null,
        permissions: MANAGER,
        invitedVia: 'email',
        joinedAt: expect.any(String),
        status: 'active',
        left: false,
        accessEndsAt: expect.any(String),
        expired: false,
      },
      {
        id: scannerId,
        name: 'Người Dùng Test',
        email: null,
        phone: scanner.phone,
        username: null,
        displayName: null,
        accountStatus: null,
        permissions: SCANNER,
        invitedVia: 'link',
        joinedAt: expect.any(String),
        status: 'active',
        left: false,
        accessEndsAt: expect.any(String),
        expired: false,
      },
      {
        id: revokedId,
        name: null,
        email: revoked.email,
        phone: null,
        username: null,
        displayName: null,
        accountStatus: null,
        permissions: ['orders.view'],
        invitedVia: 'email',
        joinedAt: expect.any(String),
        status: 'revoked',
        // Owner thu hồi (không phải tự rời).
        left: false,
        accessEndsAt: expect.any(String),
        expired: false,
      },
    ]);
    // Story 10.5-c: mỗi lời mời đang chờ kèm lúc mời và trạng thái gửi email (job chưa chạy: chưa gửi).
    expect(list.invitations).toEqual([
      {
        id: newer.id,
        email: pendingEmail,
        permissions: ['orders.view'],
        expiresAt: newer.expiresAt,
        createdAt: newer.createdAt,
        emailSentAt: null,
      },
      {
        id: older.id,
        email: older.email,
        permissions: SCANNER,
        expiresAt: older.expiresAt,
        createdAt: older.createdAt,
        emailSentAt: null,
      },
    ]);
    expect(res.text).not.toContain(owner.email);
    // Sự kiện chưa mời ai: hai danh sách rỗng.
    const empty = await createEvent();
    expect((await h.http.get(`${base(empty)}/members`).set('cookie', owner.cookie).expect(200)).body).toEqual({
      members: [],
      invitations: [],
    });
  });
});

describe('PATCH …/members/:memberId (sửa quyền)', () => {
  it('thay tập quyền → 204, hiệu lực ở request kế tiếp của người đó, audit permissions_changed; gửi lại cùng tập → 204 không ghi thêm', async () => {
    const member = await signUpEventMember(h, eventId, MANAGER);
    await h.http.get(`${base()}/orders`).set('cookie', member.cookie).expect(200);
    await h.http.get(`${base()}/form`).set('cookie', member.cookie).expect(200);

    const res = await patch(member.memberId, [Permission.EVENT_EDIT, Permission.CHECKIN_LOOKUP, Permission.CHECKIN_SCAN]);
    expect(res.status, res.text).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    expect((await memberOf(member.memberId)).permissions).toEqual(['event.edit', 'checkin.scan', 'checkin.lookup']);

    const denied = await h.http.get(`${base()}/orders`).set('cookie', member.cookie);
    expect(denied.status).toBe(403);
    expect(errorOf(denied.body).code).toBe('FORBIDDEN_ROLE');
    await h.http.get(`${base()}/form`).set('cookie', member.cookie).expect(200);
    const memberships = MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', member.cookie).expect(200)).body);
    expect(memberships.events.map((event) => event.permissions)).toEqual([['event.edit', 'checkin.scan', 'checkin.lookup']]);

    // Cùng tập, khác thứ tự: trạng thái đích.
    await patch(member.memberId, [Permission.CHECKIN_SCAN, Permission.CHECKIN_LOOKUP, Permission.EVENT_EDIT]).expect(204);
    expect(await audits(member.memberId)).toEqual([
      { action: 'event_member.permissions_changed', actor_user_id: owner.userId, changed_fields: ['permissions'] },
    ]);
  });

  it('thành viên revoked → 409 EVENT_MEMBER_REVOKED; tập quyền sai hoặc body sai → 400 VALIDATION_FAILED; không đổi gì', async () => {
    const revoked = await signUp(h);
    const revokedId = await addEventMember(h, { eventId, userId: revoked.userId, status: 'revoked', revokedBy: owner.userId });
    const conflict = await patch(revokedId, [Permission.ORDERS_VIEW]);
    expect(conflict.status).toBe(409);
    expect(errorOf(conflict.body).code).toBe('EVENT_MEMBER_REVOKED');
    expect(await memberOf(revokedId)).toMatchObject({ status: 'revoked', permissions: MANAGER });

    const member = await signUpEventMember(h, eventId, MANAGER);
    for (const permissions of [[], [Permission.TOKEN_VIEW], [Permission.CHECKIN_SCAN], [Permission.EVENT_EDIT, Permission.EVENT_EDIT]]) {
      const res = await patch(member.memberId, permissions);
      expect(res.status, JSON.stringify(permissions)).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
      const issues = (errorOf(res.body).details as { issues: { path: string }[] }).issues;
      for (const issue of issues) expect(issue.path, JSON.stringify(permissions)).toMatch(/^permissions(\.|$)/);
    }
    for (const permissions of [undefined, 'manager', [1]]) {
      const res = await patch(member.memberId, permissions);
      expect(res.status, JSON.stringify(permissions)).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    }
    expect((await memberOf(member.memberId)).permissions).toEqual(MANAGER);
    expect(await audits(member.memberId)).toEqual([]);
  });

  it('mất event.edit: kết nối Google Sheets người đó cấp ở Sự kiện chuyển auth_revoked (grantor_removed) kèm job email; giữ event.edit hoặc kết nối của người khác thì không đổi', async () => {
    const event = await createEvent();
    const grantor = await signUpEventMember(h, event, MANAGER);
    const other = await signUpEventMember(h, event, MANAGER);
    const connection = await connectSheet(event, grantor.userId);
    const elsewhere = await connectSheet(siblingId, grantor.userId);

    // Người không phải người cấp mất `event.edit`: kết nối giữ nguyên.
    await patch(other.memberId, [Permission.ORDERS_VIEW], event).expect(204);
    expect(await sheetOf(connection)).toEqual(UNTOUCHED);
    // Người cấp đổi quyền nhưng còn `event.edit`: giữ nguyên.
    await patch(grantor.memberId, [Permission.EVENT_EDIT, Permission.ORDERS_VIEW], event).expect(204);
    expect(await sheetOf(connection)).toEqual(UNTOUCHED);
    expect(await revokedEmailJobs(connection)).toBe(0);

    await patch(grantor.memberId, [Permission.ORDERS_VIEW], event).expect(204);
    expect(await sheetOf(connection)).toMatchObject(GRANTOR_REMOVED);
    expect((await sheetOf(connection)).auth_revoked_at).toBeInstanceOf(Date);
    expect(await revokedEmailJobs(connection)).toBe(1);
    // Kết nối người đó cấp ở Sự kiện khác không bị kéo theo.
    expect(await sheetOf(elsewhere)).toEqual(UNTOUCHED);
    await h.db.pool.query('DELETE FROM sheet_connections WHERE id = $1', [elsewhere]);
  });
});

describe('lời mời đang chờ của thành viên khi Owner sửa quyền hoặc thu hồi', () => {
  const invitationState = async (id: string) =>
    (await h.db.pool.query<{ revoked_at: Date | null }>('SELECT revoked_at FROM event_invitations WHERE id = $1', [id])).rows[0]!;
  const invitationAudits = async (id: string) =>
    (
      await h.db.pool.query<{ action: string; actor_user_id: string }>(
        `SELECT action, actor_user_id FROM audit_events WHERE target_type = 'event_invitation' AND target_id = $1 ORDER BY id`,
        [id],
      )
    ).rows;
  const previewStatus = async (token: string) => {
    const res = await h.http.post('/v1/event-invitations/preview').send({ token });
    return res.status === 200 ? 200 : `${res.status} ${errorOf(res.body).code}`;
  };
  /**
   * Lời mời gửi theo email (Story 10.2, còn tới Story 11.5): người nhận là tài khoản Tickee có email. Dòng của họ không
   * cho quyền gì (Story 11.1, Quyết định 1), nhưng lệnh sửa quyền/thu hồi của Owner vẫn đi qua dòng đó.
   */
  const tickeeEventMember = async (eventId: string, permissions: readonly EventPermission[]) => {
    const user = await signUp(h);
    return { ...user, memberId: await addEventMember(h, { eventId, userId: user.userId, permissions }) };
  };
  const REVOKED_AUDITS = () => [
    { action: 'event_member.invited', actor_user_id: owner.userId },
    { action: 'event_invitation.revoked', actor_user_id: owner.userId },
  ];

  it('thu hẹp quyền → lời mời đang chờ của email người đó ở Sự kiện bị thu hồi (audit, link 404); sửa không đổi gì thì giữ; email khác và Sự kiện khác không bị đụng', async () => {
    const event = await createEvent();
    const member = await tickeeEventMember(event, MANAGER);
    const mine = await inviteWithToken(h, { orgId, eventId: event, owner, email: member.email, permissions: MANAGER });
    const others = await inviteWithToken(h, { orgId, eventId: event, owner, email: newEmail(), permissions: MANAGER });
    const elsewhere = await inviteWithToken(h, { orgId, eventId: siblingId, owner, email: member.email, permissions: MANAGER });

    // Cùng tập quyền: không đổi dòng nào, lời mời giữ nguyên.
    await patch(member.memberId, [...MANAGER].reverse(), event).expect(204);
    expect((await invitationState(mine.invitation.id)).revoked_at).toBeNull();
    expect(await previewStatus(mine.token)).toBe(200);

    await patch(member.memberId, [Permission.ORDERS_VIEW], event).expect(204);
    expect((await invitationState(mine.invitation.id)).revoked_at).toBeInstanceOf(Date);
    expect(await invitationAudits(mine.invitation.id)).toEqual(REVOKED_AUDITS());
    expect(await previewStatus(mine.token)).toBe('404 EVENT_INVITATION_INVALID');
    const accept = await h.http.post('/v1/event-invitations/accept').set('cookie', member.cookie).send({ token: mine.token });
    expect(accept.status).toBe(404);
    expect((await memberOf(member.memberId)).permissions).toEqual(['orders.view']);

    expect((await invitationState(others.invitation.id)).revoked_at).toBeNull();
    expect((await invitationState(elsewhere.invitation.id)).revoked_at).toBeNull();
    expect(await previewStatus(others.token)).toBe(200);
    expect(await previewStatus(elsewhere.token)).toBe(200);
  });

  it('thu hồi thành viên → lời mời đang chờ của email người đó bị thu hồi, khôi phục xong link vẫn 404; thu hồi lặp không đụng lời mời mới; email khác và Sự kiện khác không bị đụng', async () => {
    const event = await createEvent();
    const member = await tickeeEventMember(event, [Permission.ORDERS_VIEW]);
    const mine = await inviteWithToken(h, { orgId, eventId: event, owner, email: member.email, permissions: MANAGER });
    const others = await inviteWithToken(h, { orgId, eventId: event, owner, email: newEmail(), permissions: MANAGER });
    const elsewhere = await inviteWithToken(h, { orgId, eventId: siblingId, owner, email: member.email, permissions: MANAGER });

    await act(member.memberId, 'revoke', event).expect(204);
    expect((await invitationState(mine.invitation.id)).revoked_at).toBeInstanceOf(Date);
    expect(await invitationAudits(mine.invitation.id)).toEqual(REVOKED_AUDITS());
    await act(member.memberId, 'restore', event).expect(204);
    expect(await previewStatus(mine.token)).toBe('404 EVENT_INVITATION_INVALID');
    expect((await h.http.post('/v1/event-invitations/accept').set('cookie', member.cookie).send({ token: mine.token })).status).toBe(404);
    expect(await memberOf(member.memberId)).toMatchObject({ status: 'active', permissions: ['orders.view'] });
    expect((await invitationState(others.invitation.id)).revoked_at).toBeNull();
    expect((await invitationState(elsewhere.invitation.id)).revoked_at).toBeNull();

    // Thu hồi lặp (dòng đã `revoked`): không ghi gì, lời mời đang chờ giữ nguyên. Mời người đang `revoked` bị chặn, nên
    // lời mời mới tạo lúc còn `active`, rồi thu hồi hai lần.
    const fresh = await inviteWithToken(h, { orgId, eventId: event, owner, email: member.email, permissions: MANAGER });
    await act(member.memberId, 'revoke', event).expect(204);
    expect((await invitationState(fresh.invitation.id)).revoked_at).toBeInstanceOf(Date);
    const repeat = await tickeeEventMember(event, MANAGER);
    await act(repeat.memberId, 'revoke', event).expect(204);
    // Lời mời còn chờ của người đã `revoked` (chèn thẳng DB: API chặn mời người đang bị thu hồi).
    const { rows } = await h.db.pool.query<{ id: string }>(
      `INSERT INTO event_invitations (organization_id, event_id, email, permissions, expires_at, invited_by)
       VALUES ($1, $2, $3, ARRAY['orders.view'], now() + interval '7 days', $4) RETURNING id`,
      [orgId, event, repeat.email, owner.userId],
    );
    await act(repeat.memberId, 'revoke', event).expect(204);
    expect((await invitationState(rows[0]!.id)).revoked_at).toBeNull();
  });

  it('thành viên không có email (vào bằng link, chỉ có số điện thoại): sửa quyền và thu hồi vẫn chạy, không lời mời nào bị đụng', async () => {
    const event = await createEvent();
    const phoneOnly = await signUpPhoneOnly(h);
    const memberId = await addEventMember(h, { eventId: event, userId: phoneOnly.userId, permissions: SCANNER, invitedVia: 'link' });
    const other = await inviteByEmail(h, { orgId, eventId: event, owner, email: newEmail() });
    await patch(memberId, [Permission.ORDERS_VIEW, ...SCANNER], event).expect(204);
    await act(memberId, 'revoke', event).expect(204);
    expect((await invitationState(other.id)).revoked_at).toBeNull();
  });
});

describe('POST …/members/:memberId/revoke và restore', () => {
  it('thu hồi → 204, revoked_by, revoked_at; request kế tiếp của họ → 403 EVENT_ACCESS_REVOKED; thu hồi lại → 204 không ghi; khôi phục → active với tập quyền cũ, request kế tiếp qua', async () => {
    const custom = [Permission.EVENT_EDIT, Permission.ORDERS_VIEW];
    const member = await signUpEventMember(h, eventId, custom);
    await h.http.get(`${base()}/orders`).set('cookie', member.cookie).expect(200);

    const res = await act(member.memberId, 'revoke');
    expect(res.status, res.text).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    const revoked = await memberOf(member.memberId);
    expect(revoked).toMatchObject({ status: 'revoked', permissions: custom, revoked_by: owner.userId });
    expect(revoked.revoked_at).toBeInstanceOf(Date);
    for (const path of ['', '/orders', '/form', '/ticket-types']) {
      const denied = await h.http.get(`${base()}${path}`).set('cookie', member.cookie);
      expect(denied.status, path).toBe(403);
      expect(errorOf(denied.body).code, path).toBe('EVENT_ACCESS_REVOKED');
    }
    expect(
      MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', member.cookie).expect(200)).body).events,
    ).toEqual([]);

    await act(member.memberId, 'revoke').expect(204);
    expect((await memberOf(member.memberId)).revoked_at).toEqual(revoked.revoked_at);

    await act(member.memberId, 'restore').expect(204);
    expect(await memberOf(member.memberId)).toEqual({ status: 'active', permissions: custom, revoked_by: null, revoked_at: null });
    await h.http.get(`${base()}/orders`).set('cookie', member.cookie).expect(200);
    const lifecycle = await h.http.post(`${base()}/hide`).set('cookie', member.cookie);
    expect(errorOf(lifecycle.body).code).toBe('FORBIDDEN_ROLE');
    await act(member.memberId, 'restore').expect(204);

    expect(await audits(member.memberId)).toEqual([
      { action: 'event_member.revoked', actor_user_id: owner.userId, changed_fields: ['status'] },
      { action: 'event_member.restored', actor_user_id: owner.userId, changed_fields: ['status'] },
    ]);
  });

  it('thu hồi người cấp Google Sheets: kết nối của Sự kiện chuyển auth_revoked (grantor_removed) kèm job email; thu hồi người khác thì kết nối giữ nguyên; khôi phục không tự nối lại', async () => {
    const event = await createEvent();
    const grantor = await signUpEventMember(h, event, MANAGER);
    const other = await signUpEventMember(h, event, MANAGER);
    const connection = await connectSheet(event, grantor.userId);

    await act(other.memberId, 'revoke', event).expect(204);
    expect(await sheetOf(connection)).toEqual(UNTOUCHED);
    expect(await revokedEmailJobs(connection)).toBe(0);

    await act(grantor.memberId, 'revoke', event).expect(204);
    const revoked = await sheetOf(connection);
    expect(revoked).toMatchObject(GRANTOR_REMOVED);
    expect(await revokedEmailJobs(connection)).toBe(1);
    // Thu hồi lại và khôi phục không đụng kết nối: giữ mốc mất quyền đầu tiên, không email thứ hai.
    await act(grantor.memberId, 'revoke', event).expect(204);
    await act(grantor.memberId, 'restore', event).expect(204);
    expect(await sheetOf(connection)).toEqual(revoked);
    expect(await revokedEmailJobs(connection)).toBe(1);
  });

  it('kết nối do Owner cấp không đổi khi thu hồi hay sửa quyền thành viên', async () => {
    const event = await createEvent();
    const member = await signUpEventMember(h, event, MANAGER);
    const connection = await connectSheet(event, owner.userId);
    await patch(member.memberId, [Permission.ORDERS_VIEW], event).expect(204);
    await act(member.memberId, 'revoke', event).expect(204);
    expect(await sheetOf(connection)).toEqual(UNTOUCHED);
  });

  it('Story 11.4: khôi phục dòng có quyền Soát vé khi Sự kiện đã hủy hoặc đã kết thúc → 409 EVENT_ACCESS_WINDOW_CLOSED; dòng chỉ có quyền khác vẫn khôi phục được; thu hồi luôn được', async () => {
    for (const state of [`status = 'cancelled'`, `effective_end_at = now() - interval '1 second'`] as const) {
      const code = 'EVENT_ACCESS_WINDOW_CLOSED';
      const event = await createEvent();
      const scanner = await signUpEventMember(h, event, SCANNER);
      const manager = await signUpEventMember(h, event, [Permission.ORDERS_VIEW]);
      // Tập trộn (có quyền khác lẫn Soát vé): quyền Soát vé đã hết nên cả dòng không khôi phục được.
      const mixed = await signUpEventMember(h, event, [Permission.ORDERS_VIEW, ...SCANNER]);
      const full = await signUpEventMember(h, event, MANAGER);
      await h.db.pool.query(`UPDATE events SET ${state} WHERE id = $1`, [event]);
      await act(scanner.memberId, 'revoke', event).expect(204);
      await act(manager.memberId, 'revoke', event).expect(204);
      for (const row of [mixed, full]) {
        await act(row.memberId, 'revoke', event).expect(204);
        const res = await act(row.memberId, 'restore', event);
        expect(res.status, state).toBe(409);
        expect(errorOf(res.body)).toMatchObject({ code, details: { permission: 'checkin.scan' } });
        expect((await memberOf(row.memberId)).status).toBe('revoked');
      }

      const blocked = await act(scanner.memberId, 'restore', event);
      expect(blocked.status, state).toBe(409);
      expect(errorOf(blocked.body)).toMatchObject({ code, details: { permission: 'checkin.scan' } });
      expect((await memberOf(scanner.memberId)).status).toBe('revoked');
      await act(manager.memberId, 'restore', event).expect(204);
      expect((await memberOf(manager.memberId)).status).toBe('active');
      // Sửa quyền cũng được ở mọi trạng thái Sự kiện.
      await patch(manager.memberId, [Permission.ORDERS_VIEW], event).expect(204);
    }
  });

  it('memberId lạ, sai dạng hoặc của Sự kiện khác → 404 NOT_FOUND ở sửa quyền, thu hồi, khôi phục; dòng kia không đổi', async () => {
    const elsewhere = await signUpEventMember(h, siblingId, MANAGER);
    for (const id of [randomUUID(), 'khong-phai-uuid', elsewhere.memberId]) {
      for (const res of [await patch(id, [Permission.ORDERS_VIEW]), await act(id, 'revoke'), await act(id, 'restore')]) {
        expect(res.status, id).toBe(404);
        expect(errorOf(res.body).code, id).toBe('NOT_FOUND');
      }
    }
    expect(await memberOf(elsewhere.memberId)).toMatchObject({ status: 'active', permissions: MANAGER });
  });

  it('route CTV: người có checkers.manage không thu hồi được thành viên có quyền ngoài Soát vé → 409 EVENT_MEMBER_NOT_SCANNER (Story 11.3)', async () => {
    const lead = await signUpEventMember(h, eventId, [Permission.CHECKERS_MANAGE]);
    const manager = await signUpEventMember(h, eventId, MANAGER);
    const unknown = await h.http.post(`${base()}/checkers/${randomUUID()}/revoke`).set('cookie', lead.cookie);
    expect(errorOf(unknown.body).code).toBe('NOT_FOUND');
    const res = await h.http.post(`${base()}/checkers/${manager.memberId}/revoke`).set('cookie', lead.cookie);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EVENT_MEMBER_NOT_SCANNER');
    expect((await memberOf(manager.memberId)).status).toBe('active');
  });
});
