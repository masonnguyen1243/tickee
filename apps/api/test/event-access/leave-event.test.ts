import { randomUUID } from 'node:crypto';
import {
  CreatedCheckerInvite,
  ErrorResponse,
  EventMemberList,
  JobQueue,
  leaveEventApiPath,
  MembershipList,
  Permission,
  type EventPermission,
} from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { inviteWithToken } from '../support/event-invitations.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';

/*
 * Story 10.5-b: "Rời Sự kiện" (`POST /v1/me/events/:eventId/leave`, FR-4, AD-30). Thành viên tự chuyển dòng của mình sang
 * `revoked` qua `flows.revokeEventMember` (người thực hiện là chính họ): audit `event_member.left`, kết nối Google Sheets
 * họ cấp chuyển `auth_revoked`, lời mời đang chờ của email họ bị thu hồi. Rời được ở mọi trạng thái Sự kiện và với mọi tập
 * quyền; không tự vào lại được bằng lời mời hay link soát vé; Owner "Khôi phục" được. Không có dòng, Sự kiện lạ, id sai
 * dạng hoặc là Owner → `404 NOT_FOUND`, cùng một câu.
 *
 * Story 11.1: "Rời Sự kiện" còn tới Story 11.5 và chỉ tài khoản Tickee gọi được (Tài khoản Thành viên bị
 * `MemberAccountGuard` chặn: route không khai quyền cấp Sự kiện). Dòng của tài khoản Tickee không cho quyền gì
 * (Quyết định 1), nên test kiểm luồng ghi (dòng, audit, Sheets, lời mời) và kiểm rằng dòng không mở route nào.
 */

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let owner: User;
let orgId: string;

const draft = {
  name: 'Sự kiện kiểm rời Sự kiện',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

const base = (eventId: string) => `/v1/orgs/${orgId}/events/${eventId}`;
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const leave = (eventId: string, cookie: string) => h.http.post(`/v1${leaveEventApiPath(eventId)}`).set('cookie', cookie);

const createEvent = async (): Promise<string> =>
  (await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(draft).expect(201)).body.id;

/** Sự kiện miễn phí đã mở bán (link soát vé chỉ tạo được khi Sự kiện đã mở bán). */
async function publishedEvent(): Promise<string> {
  const eventId = await createEvent();
  await h.http
    .post(`${base(eventId)}/ticket-types`)
    .set('cookie', owner.cookie)
    .send({ name: 'Miễn phí', price: 0, capacity: 50 })
    .expect(201);
  await h.http.post(`${base(eventId)}/publish`).set('cookie', owner.cookie).expect(200);
  return eventId;
}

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

const auditCount = async (): Promise<number> =>
  Number((await h.db.pool.query('SELECT count(*) AS n FROM audit_events WHERE organization_id = $1', [orgId])).rows[0].n);

/** Kết nối Google Sheets `active` của Sự kiện do `grantedBy` cấp, ghi thẳng DB (không gọi Google). Trả id kết nối. */
async function connectSheet(eventId: string, grantedBy: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token)
     VALUES ($1, $2, $3, 'active', 'v1:khong-dung') RETURNING id`,
    [orgId, eventId, grantedBy],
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

const invitationState = async (id: string) =>
  (await h.db.pool.query<{ revoked_at: Date | null }>('SELECT revoked_at FROM event_invitations WHERE id = $1', [id])).rows[0]!;

/** Tài khoản Tickee có dòng `event_members` (luồng lời mời/link còn tới Story 11.5). */
async function tickeeEventMember(eventId: string, permissions: readonly EventPermission[]) {
  const user = await signUp(h);
  return { ...user, memberId: await addEventMember(h, { eventId, userId: user.userId, permissions }) };
}

/** Dòng của tài khoản Tickee không mở route nào ở Sự kiện (Story 11.1, Quyết định 1). */
async function expectNoAccess(eventId: string, user: { cookie: string }, path = '/orders') {
  const res = await h.http.get(`${base(eventId)}${path}`).set('cookie', user.cookie);
  expect(res.status, path).toBe(403);
  expect(errorOf(res.body).code, path).toBe('NOT_A_MEMBER');
}

const membershipsOf = async (user: { cookie: string }) =>
  MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', user.cookie).expect(200)).body);

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC kiểm rời Sự kiện' })).id;
});
afterAll(async () => {
  await h.close();
});

describe('POST /v1/me/events/:eventId/leave', () => {
  it('thành viên active rời → 204 no-store; dòng revoked, revoked_by = chính họ; audit event_member.left (không ghi event_member.revoked); request kế tiếp ở Sự kiện → 403 EVENT_ACCESS_REVOKED; memberships không còn Sự kiện; Sự kiện khác của họ không đổi', async () => {
    const eventId = await createEvent();
    const siblingId = await createEvent();
    const custom = [Permission.EVENT_EDIT, Permission.ORDERS_VIEW];
    const member = await tickeeEventMember(eventId, custom);
    const siblingMemberId = await addEventMember(h, { eventId: siblingId, userId: member.userId, permissions: MANAGER });
    await expectNoAccess(eventId, member);

    const res = await leave(eventId, member.cookie);
    expect(res.status, res.text).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    const row = await memberOf(member.memberId);
    expect(row).toMatchObject({ status: 'revoked', permissions: custom, revoked_by: member.userId });
    expect(row.revoked_at).toBeInstanceOf(Date);
    expect(await audits(member.memberId)).toEqual([
      { action: 'event_member.left', actor_user_id: member.userId, changed_fields: ['status'] },
    ]);

    for (const path of ['', '/orders', '/ticket-types']) await expectNoAccess(eventId, member, path);
    expect((await membershipsOf(member)).events).toEqual([]);
    expect(await memberOf(siblingMemberId)).toMatchObject({ status: 'active', revoked_by: null });
    await expectNoAccess(siblingId, member);
  });

  it('rời lần hai (dòng đã revoked, kể cả do Owner thu hồi) → 204, không ghi gì: giữ người và lúc thu hồi cũ, không audit thêm', async () => {
    const eventId = await createEvent();
    const member = await tickeeEventMember(eventId, [Permission.ORDERS_VIEW]);
    await leave(eventId, member.cookie).expect(204);
    const first = await memberOf(member.memberId);
    const before = await auditCount();
    await leave(eventId, member.cookie).expect(204);
    expect(await memberOf(member.memberId)).toEqual(first);
    expect(await auditCount()).toBe(before);

    // Dòng do Owner thu hồi: rời không đổi người thu hồi thành chính họ.
    const removed = await tickeeEventMember(eventId, MANAGER);
    await h.http.post(`${base(eventId)}/members/${removed.memberId}/revoke`).set('cookie', owner.cookie).expect(204);
    await leave(eventId, removed.cookie).expect(204);
    expect(await memberOf(removed.memberId)).toMatchObject({ status: 'revoked', revoked_by: owner.userId });
    expect((await audits(removed.memberId)).map((a) => a.action)).toEqual(['event_member.revoked']);
  });

  it('là người cấp Google Sheets: kết nối chuyển auth_revoked (grantor_removed) kèm job email, lời mời đang chờ của email họ ở Sự kiện bị thu hồi; kết nối của người khác, lời mời của email khác và của Sự kiện khác giữ nguyên', async () => {
    const eventId = await createEvent();
    const siblingId = await createEvent();
    const otherEventId = await createEvent();
    const grantor = await tickeeEventMember(eventId, MANAGER);
    const bystander = await tickeeEventMember(otherEventId, MANAGER);
    await addEventMember(h, { eventId: siblingId, userId: grantor.userId, permissions: MANAGER });
    const mine = await connectSheet(eventId, grantor.userId);
    const siblings = await connectSheet(siblingId, grantor.userId);
    const others = await connectSheet(otherEventId, owner.userId);
    const pending = await inviteWithToken(h, { orgId, eventId, owner, email: grantor.email, permissions: MANAGER });
    const pendingElsewhere = await inviteWithToken(h, { orgId, eventId: siblingId, owner, email: grantor.email });
    const pendingOther = await inviteWithToken(h, { orgId, eventId, owner, email: bystander.email });

    await leave(eventId, grantor.cookie).expect(204);
    const sheet = await sheetOf(mine);
    expect(sheet).toMatchObject({ status: 'auth_revoked', last_error_code: 'grantor_removed' });
    expect(sheet.auth_revoked_at).toBeInstanceOf(Date);
    expect(await revokedEmailJobs(mine)).toBe(1);
    expect((await invitationState(pending.invitation.id)).revoked_at).toBeInstanceOf(Date);

    const untouched = { status: 'active', last_error_code: null, auth_revoked_at: null };
    expect(await sheetOf(siblings)).toEqual(untouched);
    expect(await sheetOf(others)).toEqual(untouched);
    expect((await invitationState(pendingElsewhere.invitation.id)).revoked_at).toBeNull();
    expect((await invitationState(pendingOther.invitation.id)).revoked_at).toBeNull();

    // Người rời không phải người cấp: kết nối của Sự kiện giữ nguyên.
    await leave(otherEventId, bystander.cookie).expect(204);
    expect(await sheetOf(others)).toEqual(untouched);
  });

  it('không phải thành viên → 404 NOT_FOUND, cùng một câu, không ghi gì: không có dòng ở Sự kiện, thành viên của Sự kiện khác, Sự kiện lạ, id sai dạng, Owner của BTC (kể cả khi có dòng lệch); chưa đăng nhập → 401', async () => {
    const eventId = await createEvent();
    const siblingId = await createEvent();
    const outsider = await signUp(h);
    const elsewhere = await tickeeEventMember(siblingId, MANAGER);
    const before = await auditCount();

    const attempts: [string, string, string][] = [
      ['không có dòng', eventId, outsider.cookie],
      ['thành viên của Sự kiện khác', eventId, elsewhere.cookie],
      ['Sự kiện lạ', randomUUID(), elsewhere.cookie],
      ['id sai dạng', 'khong-phai-uuid', elsewhere.cookie],
      ['Owner của BTC', eventId, owner.cookie],
    ];
    const messages = new Set<string>();
    for (const [label, id, cookie] of attempts) {
      const res = await leave(id, cookie);
      expect(res.status, label).toBe(404);
      expect(res.headers['cache-control'], label).toBe('no-store');
      expect(errorOf(res.body).code, label).toBe('NOT_FOUND');
      messages.add(errorOf(res.body).message);
      expect(res.text, label).not.toContain(draft.name);
    }
    expect(messages.size).toBe(1);

    // Owner có dòng `event_members` lệch ở chính BTC mình: vẫn 404, dòng không đổi (Owner chuyển quyền, không "rời").
    const strayId = await addEventMember(h, { eventId, userId: owner.userId, permissions: MANAGER });
    expect((await leave(eventId, owner.cookie)).status).toBe(404);
    expect(await memberOf(strayId)).toMatchObject({ status: 'active', revoked_by: null });
    expect(await auditCount()).toBe(before);
    await h.db.pool.query('DELETE FROM event_members WHERE id = $1', [strayId]);

    await h.http.post(`/v1${leaveEventApiPath(eventId)}`).expect(401);
  });

  it('rời được ở mọi trạng thái Sự kiện và với mọi tập quyền: chỉ Soát vé ở Sự kiện đã kết thúc, đã hủy; thành viên chỉ có số điện thoại', async () => {
    for (const set of [
      "status = 'cancelled'",
      "status = 'published', starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour', effective_end_at = now() - interval '1 hour'",
    ]) {
      const eventId = await createEvent();
      const scanner = await signUpPhoneOnly(h);
      const memberId = await addEventMember(h, { eventId, userId: scanner.userId, permissions: SCANNER, invitedVia: 'link' });
      await h.db.pool.query(`UPDATE events SET ${set} WHERE id = $1`, [eventId]);
      // Guard nhánh Sự kiện đã chặn người chỉ Soát vé ở Sự kiện này (AD-14); rời vẫn được.
      expect((await h.http.get(`/v1/checkin/events/${eventId}`).set('cookie', scanner.cookie)).status, set).toBe(403);
      expect((await leave(eventId, scanner.cookie)).status, set).toBe(204);
      expect(await memberOf(memberId), set).toMatchObject({ status: 'revoked', revoked_by: scanner.userId });
      expect((await audits(memberId)).map((a) => a.action), set).toEqual(['event_member.left']);
    }
  });

  it('không tự vào lại được: lời mời email mới gửi sau khi rời bị chặn từ lúc mời, lời mời cũ đã bị thu hồi → 404, link soát vé → 403 EVENT_ACCESS_REVOKED; dòng vẫn revoked', async () => {
    const eventId = await publishedEvent();
    const member = await tickeeEventMember(eventId, [Permission.ORDERS_VIEW]);
    const old = await inviteWithToken(h, { orgId, eventId, owner, email: member.email, permissions: MANAGER });
    const link = CreatedCheckerInvite.parse(
      (await h.http.post(`${base(eventId)}/checker-invite`).set('cookie', owner.cookie).expect(201)).body,
    );
    // Rời thu hồi luôn lời mời đang chờ của email họ: link cũ hết dùng.
    await leave(eventId, member.cookie).expect(204);

    const viaOld = await h.http.post('/v1/event-invitations/accept').set('cookie', member.cookie).send({ token: old.token });
    expect(viaOld.status).toBe(404);
    const reinvite = await h.http
      .post(`${base(eventId)}/invitations`)
      .set('cookie', owner.cookie)
      .send({ email: member.email, permissions: MANAGER });
    expect(reinvite.status).toBe(409);
    expect(errorOf(reinvite.body).code).toBe('EVENT_MEMBER_REVOKED');

    const viaLink = await h.http.post('/v1/checkin/invites/accept').set('cookie', member.cookie).send({ token: link.token });
    expect(viaLink.status).toBe(403);
    expect(errorOf(viaLink.body).code).toBe('EVENT_ACCESS_REVOKED');

    expect(await memberOf(member.memberId)).toMatchObject({ status: 'revoked', revoked_by: member.userId });
    expect((await membershipsOf(member)).events).toEqual([]);
  });

  it('lời mời email còn hiệu lực gặp dòng đã rời → 403 EVENT_ACCESS_REVOKED, lời mời giữ nguyên', async () => {
    const eventId = await createEvent();
    const member = await tickeeEventMember(eventId, [Permission.ORDERS_VIEW]);
    await leave(eventId, member.cookie).expect(204);
    // API chặn mời thẳng người đang `revoked`, nên mời một email chưa có tài khoản rồi đổi email tài khoản của người đã
    // rời sang đúng địa chỉ đó: lời mời còn hiệu lực, đúng email, gặp dòng `revoked`.
    const invited = `khac-${member.email}`.toLowerCase();
    const fresh = await inviteWithToken(h, { orgId, eventId, owner, email: invited, permissions: MANAGER });
    await h.db.pool.query('UPDATE users SET email = $2 WHERE id = $1', [member.userId, invited]);

    const res = await h.http.post('/v1/event-invitations/accept').set('cookie', member.cookie).send({ token: fresh.token });
    expect(res.status, res.text).toBe(403);
    expect(errorOf(res.body).code).toBe('EVENT_ACCESS_REVOKED');
    expect(await memberOf(member.memberId)).toMatchObject({ status: 'revoked', permissions: ['orders.view'] });
    expect((await invitationState(fresh.invitation.id)).revoked_at).toBeNull();
  });

  it('Owner thấy dòng "Đã thu hồi" ở tab Thành viên và "Khôi phục" được: active với tập quyền cũ, request kế tiếp qua; audit left rồi restored', async () => {
    const eventId = await createEvent();
    const custom = [Permission.EVENT_LIFECYCLE, Permission.ORDERS_VIEW];
    const member = await tickeeEventMember(eventId, custom);
    await leave(eventId, member.cookie).expect(204);

    // Dòng do Owner thu hồi ở cùng Sự kiện: `left` phân biệt tự rời với bị thu hồi (Mason, 08/12/2026).
    const removed = await tickeeEventMember(eventId, [Permission.ORDERS_VIEW]);
    await h.http.post(`${base(eventId)}/members/${removed.memberId}/revoke`).set('cookie', owner.cookie).expect(204);
    const membersOf = async () =>
      EventMemberList.parse((await h.http.get(`${base(eventId)}/members`).set('cookie', owner.cookie).expect(200)).body).members;
    expect(await membersOf()).toEqual([
      expect.objectContaining({ id: member.memberId, status: 'revoked', permissions: custom, left: true }),
      expect.objectContaining({ id: removed.memberId, status: 'revoked', left: false }),
    ]);

    await h.http.post(`${base(eventId)}/members/${member.memberId}/restore`).set('cookie', owner.cookie).expect(204);
    expect(await memberOf(member.memberId)).toEqual({ status: 'active', permissions: custom, revoked_by: null, revoked_at: null });
    expect((await membersOf())[0]).toMatchObject({ id: member.memberId, status: 'active', left: false });
    await expectNoAccess(eventId, member);
    expect((await membershipsOf(member)).events).toEqual([]);
    expect(await audits(member.memberId)).toEqual([
      { action: 'event_member.left', actor_user_id: member.userId, changed_fields: ['status'] },
      { action: 'event_member.restored', actor_user_id: owner.userId, changed_fields: ['status'] },
    ]);

    // Khôi phục rồi rời lại được: một lần rời mới, một dòng audit mới.
    await leave(eventId, member.cookie).expect(204);
    expect((await audits(member.memberId)).map((a) => a.action)).toEqual([
      'event_member.left',
      'event_member.restored',
      'event_member.left',
    ]);
  });

  it('Story 11.1: Tài khoản Thành viên gọi rời → 403 FORBIDDEN_ROLE (MemberAccountGuard), dòng giữ nguyên', async () => {
    const eventId = await createEvent();
    const member = await signUpEventMember(h, eventId, MANAGER);
    const res = await leave(eventId, member.cookie);
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    expect(await memberOf(member.memberId)).toMatchObject({ status: 'active', revoked_by: null });
  });
});
