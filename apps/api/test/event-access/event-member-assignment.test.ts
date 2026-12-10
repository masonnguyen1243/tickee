import { randomUUID } from 'node:crypto';
import {
  AssignableAccountList,
  CheckerListItem,
  ErrorResponse,
  EventMember,
  EventMemberList,
  MembershipList,
  Permission,
  REAUTH_HEADER,
} from '@tickee/contracts';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RealtimeHub } from '../../src/platform/realtime/index.js';
import { createHarness, reauthToken, signUp, type Harness } from '../identity/harness.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { listen, openSse, sleep, type SseClient } from '../platform/sse-client.js';
import { addEventMember, MANAGER, SCANNER } from '../support/event-members.js';
import {
  createMemberAccount,
  groupReauthToken,
  signInMemberAccount,
  type MemberAccount,
} from '../support/member-accounts.js';

/*
 * Story 11.3 (AD-13, AD-17, AD-26, AD-30, AD-31): gán Tài khoản Thành viên vào Sự kiện. Từng dòng của I/O Matrix trên
 * `POST …/members` (Owner), `PATCH …/members/:memberId` (grant nhóm khi tập có quyền ngoài Soát vé), `GET/POST
 * …/checkers[/assignable]` (người có `checkers.manage`), thứ tự khóa `users` → `events` (giữ khóa từ test rồi chờ các
 * request xếp hàng qua `pg_stat_activity`), và stream SSE của người bị gán, sửa quyền, thu hồi đóng (`access_changed`).
 */

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let owner: User;
let orgId: string;
let otherOrgId: string;
let grant: string;

beforeAll(async () => {
  h = await createHarness({ TRUST_PROXY_HOPS: 1 });
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC gán thành viên' })).id;
  otherOrgId = (await createOrg(h, await signUp(h), { name: 'BTC khác' })).id;
  grant = await groupReauthToken(h, owner);
});
afterAll(async () => {
  await h.close();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const newEvent = () => createDraftEvent(h, orgId, owner);
const base = (eventId: string) => `/v1/orgs/${orgId}/events/${eventId}`;

/** `POST …/members` của Owner (mặc định kèm grant nhóm còn hạn). */
function assign(eventId: string, username: string, permissions: unknown, token: string | null = grant) {
  const req = h.http.post(`${base(eventId)}/members`).set('cookie', owner.cookie);
  if (token) req.set(REAUTH_HEADER, token);
  return req.send({ username, permissions });
}

function patch(eventId: string, memberId: string, permissions: unknown, token: string | null = grant) {
  const req = h.http.patch(`${base(eventId)}/members/${memberId}`).set('cookie', owner.cookie);
  if (token) req.set(REAUTH_HEADER, token);
  return req.send({ permissions });
}

const act = (eventId: string, memberId: string, action: 'revoke' | 'restore', cookie = owner.cookie) =>
  h.http.post(`${base(eventId)}/members/${memberId}/${action}`).set('cookie', cookie);

async function rowOf(eventId: string, userId: string) {
  const { rows } = await h.db.pool.query<{
    id: string;
    status: string;
    permissions: string[];
    invited_via: string;
    assigned_by: string | null;
    revoked_by: string | null;
  }>(
    'SELECT id, status, permissions, invited_via, assigned_by, revoked_by FROM event_members WHERE event_id = $1 AND user_id = $2',
    [eventId, userId],
  );
  return rows[0];
}

async function auditsOf(memberId: string) {
  const { rows } = await h.db.pool.query<{ action: string; actor_user_id: string; changed_fields: string[] }>(
    `SELECT action, actor_user_id, changed_fields FROM audit_events WHERE target_type = 'event_member' AND target_id = $1 ORDER BY created_at, id`,
    [memberId],
  );
  return rows;
}

const rowsOfEvent = async (eventId: string) =>
  (await h.db.pool.query('SELECT 1 FROM event_members WHERE event_id = $1', [eventId])).rows.length;

/** Tài khoản Thành viên mới của BTC chính, kèm cookie. */
async function account(input: { disabled?: boolean } = {}): Promise<MemberAccount> {
  return createMemberAccount(h, orgId, input);
}

async function withCookie(member: MemberAccount): Promise<MemberAccount & { cookie: string }> {
  return { ...member, cookie: await signInMemberAccount(h, member.username) };
}

describe('POST …/members (Owner gán)', () => {
  it('gán mới bộ manager kèm grant → 201, dòng active, invited_via assigned, assigned_by Owner, audit event_member.assigned; quyền có ở request kế tiếp', async () => {
    const eventId = await newEvent();
    const member = await withCookie(await account());
    const res = await assign(eventId, ` ${member.username.toUpperCase()} `, MANAGER);
    expect(res.status, res.text).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = EventMember.parse(res.body);
    expect(body).toMatchObject({
      username: member.username,
      displayName: member.displayName,
      accountStatus: 'active',
      email: null,
      permissions: MANAGER,
      invitedVia: 'assigned',
      status: 'active',
      left: false,
    });
    const row = await rowOf(eventId, member.userId);
    expect(row).toMatchObject({ id: body.id, status: 'active', invited_via: 'assigned', assigned_by: owner.userId });
    expect(await auditsOf(body.id)).toEqual([
      { action: 'event_member.assigned', actor_user_id: owner.userId, changed_fields: ['permissions'] },
    ]);
    const audit = await h.db.pool.query('SELECT * FROM audit_events WHERE target_id = $1', [body.id]);
    expect(JSON.stringify(audit.rows)).not.toContain(member.username);

    await h.http.get(base(eventId)).set('cookie', member.cookie).expect(200);
    const memberships = MembershipList.parse((await h.http.get('/v1/me/memberships').set('cookie', member.cookie)).body);
    expect(memberships.events.map((event) => event.eventId)).toEqual([eventId]);
  });

  it('bộ Soát vé không cần grant → 201; tập có quyền ngoài Soát vé thiếu grant nhóm (kể cả grant dùng một lần) → 403 REAUTH_REQUIRED, không ghi gì', async () => {
    const eventId = await newEvent();
    const scanner = await account();
    expect((await assign(eventId, scanner.username, [...SCANNER].reverse(), null)).status).toBe(201);
    expect((await rowOf(eventId, scanner.userId))?.permissions).toEqual(SCANNER);

    const other = await account();
    const single = await reauthToken(h, owner);
    for (const token of [null, 'khong-dung', single]) {
      for (const permissions of [MANAGER, [Permission.ORDERS_VIEW], [Permission.CHECKERS_MANAGE, ...SCANNER]]) {
        const res = await assign(eventId, other.username, permissions, token);
        expect(res.status, `${token} ${permissions.join()}`).toBe(403);
        expect(errorOf(res.body).code).toBe('REAUTH_REQUIRED');
      }
    }
    expect(await rowOf(eventId, other.userId)).toBeUndefined();
  });

  it('dòng revoked → 200 khôi phục với tập mới (audit event_member.restored), giữ người gán đầu; cùng tập đang active → 200 không ghi; tập khác → 409 EVENT_MEMBER_ASSIGNED kèm details.memberId', async () => {
    const eventId = await newEvent();
    const member = await account();
    const first = EventMember.parse((await assign(eventId, member.username, SCANNER).expect(201)).body);
    await act(eventId, first.id, 'revoke').expect(204);

    const restored = await assign(eventId, member.username, [Permission.ORDERS_VIEW]);
    expect(restored.status, restored.text).toBe(200);
    expect(EventMember.parse(restored.body)).toMatchObject({ id: first.id, status: 'active', permissions: ['orders.view'] });
    expect(await rowOf(eventId, member.userId)).toMatchObject({
      status: 'active',
      permissions: ['orders.view'],
      assigned_by: owner.userId,
      revoked_by: null,
    });

    const same = await assign(eventId, member.username, [Permission.ORDERS_VIEW]);
    expect(same.status).toBe(200);
    expect(EventMember.parse(same.body)).toMatchObject({ id: first.id, permissions: ['orders.view'] });

    const conflict = await assign(eventId, member.username, MANAGER);
    expect(conflict.status).toBe(409);
    expect(errorOf(conflict.body)).toMatchObject({ code: 'EVENT_MEMBER_ASSIGNED', details: { memberId: first.id } });
    expect((await rowOf(eventId, member.userId))?.permissions).toEqual(['orders.view']);
    expect((await auditsOf(first.id)).map((row) => [row.action, row.changed_fields])).toEqual([
      ['event_member.assigned', ['permissions']],
      ['event_member.revoked', ['status']],
      ['event_member.restored', ['status', 'permissions']],
    ]);
  });

  it('tập quyền sai (rỗng, quyền cấp BTC, một trong hai checkin.*, trùng) hay tên sai dạng → 400 VALIDATION_FAILED, không ghi gì', async () => {
    const eventId = await newEvent();
    const member = await account();
    for (const permissions of [[], [Permission.TOKEN_VIEW], [Permission.CHECKIN_SCAN], [Permission.ORDERS_VIEW, Permission.ORDERS_VIEW]]) {
      const res = await assign(eventId, member.username, permissions);
      expect(res.status, JSON.stringify(permissions)).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
      const issues = (errorOf(res.body).details as { issues: { path: string }[] }).issues;
      for (const issue of issues) expect(issue.path).toMatch(/^permissions(\.|$)/);
    }
    for (const username of ['', 'lan', undefined]) {
      expect((await assign(eventId, username as string, SCANNER)).status).toBe(400);
    }
    expect(await rowsOfEvent(eventId)).toBe(0);
  });

  it('tên lạ, của BTC khác, của owner_account, đã xóa → 404 MEMBER_ACCOUNT_NOT_FOUND (một câu); tài khoản đang khóa vẫn gán được', async () => {
    const eventId = await newEvent();
    const foreign = await createMemberAccount(h, otherOrgId);
    const deleted = await account();
    await h.db.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [deleted.userId]);
    const tickee = await signUp(h);
    const tickeeName = `zz${randomUUID().slice(0, 8)}.owner`;
    await h.db.pool.query('UPDATE users SET username = $2 WHERE id = $1', [tickee.userId, tickeeName]);
    const messages = new Set<string>();
    for (const username of [`khong.co${randomUUID().slice(0, 6)}`, foreign.username, tickeeName, deleted.username]) {
      for (const permissions of [SCANNER, MANAGER]) {
        const res = await assign(eventId, username, permissions);
        expect(res.status, username).toBe(404);
        expect(errorOf(res.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
        messages.add(errorOf(res.body).message);
      }
    }
    expect(messages.size).toBe(1);
    expect(await rowsOfEvent(eventId)).toBe(0);

    const disabled = await account({ disabled: true });
    const res = await assign(eventId, disabled.username, MANAGER);
    expect(res.status).toBe(201);
    expect(EventMember.parse(res.body).accountStatus).toBe('disabled');
  });

  it('Story 11.4: bộ Soát vé ở Sự kiện đã hủy hoặc đã kết thúc → 409 EVENT_ACCESS_WINDOW_CLOSED kèm details.permission; tập có quyền khác vẫn gán được', async () => {
    for (const state of [
      `status = 'cancelled', cancelled_at = now()`,
      `effective_end_at = now() - interval '1 second'`,
    ] as const) {
      const eventId = await newEvent();
      await h.db.pool.query(`UPDATE events SET ${state} WHERE id = $1`, [eventId]);
      const scanner = await account();
      const res = await assign(eventId, scanner.username, SCANNER);
      expect(res.status, state).toBe(409);
      expect(errorOf(res.body)).toMatchObject({
        code: 'EVENT_ACCESS_WINDOW_CLOSED',
        details: { permission: 'checkin.scan' },
      });
      expect(await rowOf(eventId, scanner.userId)).toBeUndefined();
      expect((await assign(eventId, scanner.username, [Permission.ORDERS_VIEW])).status).toBe(201);
    }
  });
});

describe('GET …/members, PATCH, thu hồi, khôi phục', () => {
  it('danh sách có tên đăng nhập, tên hiển thị, trạng thái tài khoản; dòng của tài khoản đã xóa không có; dòng Tài khoản Tickee cũ có username null', async () => {
    const eventId = await newEvent();
    const active = await account();
    const disabled = await account({ disabled: true });
    const removed = await account();
    const tickee = await signUp(h);
    await assign(eventId, active.username, SCANNER).expect(201);
    await assign(eventId, disabled.username, MANAGER).expect(201);
    const removedRow = EventMember.parse((await assign(eventId, removed.username, SCANNER).expect(201)).body);
    await h.http.delete(`/v1/orgs/${orgId}/member-accounts/${removed.userId}`).set('cookie', owner.cookie).expect(204);
    await addEventMember(h, { eventId, userId: tickee.userId, permissions: SCANNER, invitedVia: 'link' });

    const list = EventMemberList.parse((await h.http.get(`${base(eventId)}/members`).set('cookie', owner.cookie).expect(200)).body);
    expect(list.members.map((m) => [m.username, m.displayName, m.accountStatus, m.invitedVia])).toEqual([
      [active.username, active.displayName, 'active', 'assigned'],
      [disabled.username, disabled.displayName, 'disabled', 'assigned'],
      [null, null, null, 'link'],
    ]);
    expect(list.members.map((m) => m.id)).not.toContain(removedRow.id);
  });

  it('PATCH sang tập có quyền ngoài Soát vé thiếu grant → 403 REAUTH_REQUIRED; có grant → 204 (audit permissions_changed, hiệu lực ở request kế tiếp); sang bộ Soát vé không cần grant', async () => {
    const eventId = await newEvent();
    const member = await withCookie(await account());
    const row = EventMember.parse((await assign(eventId, member.username, SCANNER).expect(201)).body);
    await h.http.get(`${base(eventId)}/orders`).set('cookie', member.cookie).expect(403);

    const denied = await patch(eventId, row.id, [Permission.ORDERS_VIEW], null);
    expect(denied.status).toBe(403);
    expect(errorOf(denied.body).code).toBe('REAUTH_REQUIRED');
    expect((await rowOf(eventId, member.userId))?.permissions).toEqual(SCANNER);

    await patch(eventId, row.id, [Permission.ORDERS_VIEW]).expect(204);
    await h.http.get(`${base(eventId)}/orders`).set('cookie', member.cookie).expect(200);
    await patch(eventId, row.id, SCANNER, null).expect(204);
    expect((await rowOf(eventId, member.userId))?.permissions).toEqual(SCANNER);
    expect((await auditsOf(row.id)).map((a) => a.action)).toEqual([
      'event_member.assigned',
      'event_member.permissions_changed',
      'event_member.permissions_changed',
    ]);
  });

  it('PATCH: cùng tập (kể cả tập ngoài Soát vé) → 204 không cần grant, không ghi; dòng revoked → 409 EVENT_MEMBER_REVOKED trước cả grant', async () => {
    const eventId = await newEvent();
    const member = await account();
    const row = EventMember.parse((await assign(eventId, member.username, MANAGER).expect(201)).body);
    await patch(eventId, row.id, [...MANAGER].reverse(), null).expect(204);
    expect((await auditsOf(row.id)).map((a) => a.action)).toEqual(['event_member.assigned']);

    await act(eventId, row.id, 'revoke').expect(204);
    for (const [permissions, token] of [
      [MANAGER, null],
      [[Permission.ORDERS_VIEW], null],
      [[Permission.ORDERS_VIEW], grant],
    ] as const) {
      const res = await patch(eventId, row.id, permissions, token);
      expect(res.status, `${permissions.join()} ${token}`).toBe(409);
      expect(errorOf(res.body).code).toBe('EVENT_MEMBER_REVOKED');
    }
    expect(await rowOf(eventId, member.userId)).toMatchObject({ status: 'revoked', permissions: MANAGER });
  });

  it('thu hồi, khôi phục lặp → 204 không ghi thêm; tài khoản của dòng đã xóa → sửa quyền, khôi phục 404 MEMBER_ACCOUNT_NOT_FOUND; thu hồi không cần grant', async () => {
    const eventId = await newEvent();
    const member = await account();
    const row = EventMember.parse((await assign(eventId, member.username, MANAGER).expect(201)).body);
    for (let i = 0; i < 2; i++) await act(eventId, row.id, 'revoke').expect(204);
    for (let i = 0; i < 2; i++) await act(eventId, row.id, 'restore').expect(204);
    expect((await auditsOf(row.id)).map((a) => a.action)).toEqual([
      'event_member.assigned',
      'event_member.revoked',
      'event_member.restored',
    ]);
    await h.http.delete(`/v1/orgs/${orgId}/member-accounts/${member.userId}`).set('cookie', owner.cookie).expect(204);
    for (const res of [await patch(eventId, row.id, [Permission.ORDERS_VIEW]), await act(eventId, row.id, 'restore')]) {
      expect(res.status).toBe(404);
      expect(errorOf(res.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    }
    expect(await rowOf(eventId, member.userId)).toMatchObject({ status: 'revoked' });
  });
});

describe('tab Check-in: người có checkers.manage gán người soát vé', () => {
  let eventId: string;
  let lead: MemberAccount & { cookie: string };
  let leadRow: string;

  beforeAll(async () => {
    eventId = await newEvent();
    lead = await withCookie(await account());
    leadRow = await addEventMember(h, {
      eventId,
      userId: lead.userId,
      permissions: [Permission.CHECKERS_MANAGE],
      invitedVia: 'link',
    });
  });

  const assignable = async (cookie: string, event = eventId) =>
    AssignableAccountList.parse(
      (await h.http.get(`${base(event)}/checkers/assignable`).set('cookie', cookie).expect(200)).body,
    );
  const assignChecker = (username: unknown, cookie = lead.cookie) =>
    h.http.post(`${base(eventId)}/checkers`).set('cookie', cookie).send({ username });
  const checkerAct = (id: string, action: 'revoke' | 'restore', cookie = lead.cookie) =>
    h.http.post(`${base(eventId)}/checkers/${id}/${action}`).set('cookie', cookie);

  it('ô chọn: chỉ tài khoản chưa có dòng nào ở Sự kiện (kể cả đang khóa), chỉ tên đăng nhập và tên hiển thị; Owner thấy cùng ô chọn; BTC chưa có tài khoản → organizationHasAccounts false', async () => {
    const free = await account();
    const locked = await account({ disabled: true });
    const assigned = await account();
    const revoked = await account();
    const removed = await account();
    await assign(eventId, assigned.username, MANAGER).expect(201);
    const revokedRow = EventMember.parse((await assign(eventId, revoked.username, SCANNER).expect(201)).body);
    await act(eventId, revokedRow.id, 'revoke').expect(204);
    await h.db.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [removed.userId]);

    const res = await h.http.get(`${base(eventId)}/checkers/assignable`).set('cookie', lead.cookie).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const list = AssignableAccountList.parse(res.body);
    expect(list.organizationHasAccounts).toBe(true);
    const names = list.accounts.map((a) => a.username);
    expect(names).toEqual(expect.arrayContaining([free.username, locked.username]));
    for (const hidden of [assigned, revoked, removed, lead]) expect(names).not.toContain(hidden.username);
    for (const item of res.body.accounts as Record<string, unknown>[]) expect(Object.keys(item).sort()).toEqual(['displayName', 'username']);
    expect(await assignable(owner.cookie)).toEqual(list);

    const lonelyOwner = await signUp(h);
    const lonelyOrg = (await createOrg(h, lonelyOwner, { name: 'BTC chưa có tài khoản' })).id;
    const lonelyEvent = await createDraftEvent(h, lonelyOrg, lonelyOwner);
    const empty = await h.http.get(`/v1/orgs/${lonelyOrg}/events/${lonelyEvent}/checkers/assignable`).set('cookie', lonelyOwner.cookie);
    expect(empty.body).toEqual({ accounts: [], organizationHasAccounts: false });
  });

  it('gán → 201 đúng bộ Soát vé, assigned_by và audit của người gán; tài khoản đã có dòng bất kỳ → 409 EVENT_MEMBER_ASSIGNED (không details); tên ngoài phạm vi → 404', async () => {
    const ctv = await account();
    const res = await assignChecker(ctv.username);
    expect(res.status, res.text).toBe(201);
    const item = CheckerListItem.parse(res.body);
    expect(item).toMatchObject({ username: ctv.username, displayName: ctv.displayName, status: 'active', email: null });
    expect(await rowOf(eventId, ctv.userId)).toMatchObject({
      permissions: SCANNER,
      invited_via: 'assigned',
      assigned_by: lead.userId,
    });
    expect(await auditsOf(item.id)).toEqual([
      { action: 'event_member.assigned', actor_user_id: lead.userId, changed_fields: ['permissions'] },
    ]);

    const manager = await account();
    await assign(eventId, manager.username, MANAGER).expect(201);
    for (const username of [ctv.username, manager.username]) {
      const conflict = await assignChecker(username);
      expect(conflict.status).toBe(409);
      expect(errorOf(conflict.body)).toMatchObject({ code: 'EVENT_MEMBER_ASSIGNED', details: null });
    }
    const foreign = await createMemberAccount(h, otherOrgId);
    const notFound = await assignChecker(foreign.username);
    expect(notFound.status).toBe(404);
    expect(errorOf(notFound.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    expect((await assignChecker('lan')).status).toBe(400);
    // Không có quyền ngoài bộ Soát vé trong body: trường lạ bị bỏ qua, vẫn chỉ bộ Soát vé.
    const sneaky = await account();
    await h.http.post(`${base(eventId)}/checkers`).set('cookie', lead.cookie).send({ username: sneaky.username, permissions: MANAGER }).expect(201);
    expect((await rowOf(eventId, sneaky.userId))?.permissions).toEqual(SCANNER);
  });

  it('thu hồi, khôi phục dòng bộ Soát vé → 204; dòng tập khác → 409 EVENT_MEMBER_NOT_SCANNER; dòng của chính mình → 403 FORBIDDEN_ROLE; danh sách CTV có tên đăng nhập, tên hiển thị', async () => {
    const ctv = await account();
    const item = CheckerListItem.parse((await assignChecker(ctv.username).expect(201)).body);
    await checkerAct(item.id, 'revoke').expect(204);
    await checkerAct(item.id, 'revoke').expect(204);
    await checkerAct(item.id, 'restore').expect(204);
    const manager = await account();
    const managerRow = EventMember.parse((await assign(eventId, manager.username, MANAGER).expect(201)).body);
    for (const action of ['revoke', 'restore'] as const) {
      const res = await checkerAct(managerRow.id, action);
      expect(res.status).toBe(409);
      expect(errorOf(res.body).code).toBe('EVENT_MEMBER_NOT_SCANNER');
      const self = await checkerAct(leadRow, action);
      expect(self.status).toBe(403);
      expect(errorOf(self.body).code).toBe('FORBIDDEN_ROLE');
    }
    const list = await h.http.get(`${base(eventId)}/checkers`).set('cookie', lead.cookie).expect(200);
    const mine = (list.body.checkers as CheckerListItem[]).find((c) => c.id === item.id);
    expect(mine).toMatchObject({ username: ctv.username, displayName: ctv.displayName, status: 'active' });
  });

  it('danh sách CTV: tên đăng nhập, tên hiển thị, trạng thái tài khoản; tài khoản đã xóa (route 11.2) → dòng không có, khôi phục → 404 MEMBER_ACCOUNT_NOT_FOUND, dòng vẫn revoked', async () => {
    const ctv = await account();
    const locked = await account({ disabled: true });
    const item = CheckerListItem.parse((await assignChecker(ctv.username).expect(201)).body);
    const lockedItem = CheckerListItem.parse((await assignChecker(locked.username).expect(201)).body);
    expect(item.accountStatus).toBe('active');
    const checkers = async () =>
      (await h.http.get(`${base(eventId)}/checkers`).set('cookie', lead.cookie).expect(200)).body.checkers as CheckerListItem[];
    const before = await checkers();
    expect(before.find((c) => c.id === item.id)).toMatchObject({
      username: ctv.username,
      displayName: ctv.displayName,
      accountStatus: 'active',
    });
    expect(before.find((c) => c.id === lockedItem.id)).toMatchObject({
      username: locked.username,
      displayName: locked.displayName,
      accountStatus: 'disabled',
    });

    await h.http.delete(`/v1/orgs/${orgId}/member-accounts/${ctv.userId}`).set('cookie', owner.cookie).expect(204);
    expect((await checkers()).map((c) => c.id)).not.toContain(item.id);
    const restore = await checkerAct(item.id, 'restore');
    expect(restore.status, restore.text).toBe(404);
    expect(errorOf(restore.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    expect(await rowOf(eventId, ctv.userId)).toMatchObject({ status: 'revoked' });
  });

  it('người quản lý CTV gọi route của Owner (gán ở tab Thành viên) → 403 FORBIDDEN_ROLE', async () => {
    const ctv = await account();
    const res = await h.http
      .post(`${base(eventId)}/members`)
      .set('cookie', lead.cookie)
      .send({ username: ctv.username, permissions: SCANNER });
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
  });
});

async function waitingOnLocks(): Promise<number> {
  const { rows } = await h.db.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'tickee-api' AND wait_event_type = 'Lock'`,
  );
  return rows[0]!.n;
}

/** Chạy `hold` trong một transaction của test, gửi các request, chờ `n` request đợi khóa, rồi `end` (COMMIT/ROLLBACK). */
async function whileHolding<T>(
  hold: (client: pg.PoolClient) => Promise<void>,
  n: number,
  send: () => Promise<T>[],
  end: 'COMMIT' | 'ROLLBACK' = 'ROLLBACK',
) {
  const client = await h.db.pool.connect();
  try {
    await client.query('BEGIN');
    await hold(client);
    const pending = Promise.all(send());
    await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(n);
    await client.query(end);
    return await pending;
  } finally {
    client.release();
  }
}

describe('đồng thời (AD-30): thứ tự khóa users → events → event_members', () => {
  it('xóa thắng: xóa đang giữ users FOR UPDATE thì gán chờ rồi → 404 MEMBER_ACCOUNT_NOT_FOUND, không có dòng', async () => {
    const eventId = await newEvent();
    const member = await account();
    const [res] = await whileHolding(
      async (client) => {
        await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [member.userId]);
        await client.query('UPDATE users SET deleted_at = now() WHERE id = $1', [member.userId]);
      },
      1,
      () => [assign(eventId, member.username, MANAGER).then((r) => r)],
      'COMMIT',
    );
    expect(res!.status).toBe(404);
    expect(errorOf(res!.body).code).toBe('MEMBER_ACCOUNT_NOT_FOUND');
    expect(await rowOf(eventId, member.userId)).toBeUndefined();
  });

  it('gán thắng: gán đã giữ users FOR SHARE (đang chờ Sự kiện), xóa chờ gán commit rồi thu hồi dòng vừa gán → không còn dòng active', async () => {
    const eventId = await newEvent();
    const member = await account();
    const client = await h.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      const assigning = assign(eventId, member.username, MANAGER).then((r) => r);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(1);
      // Gán đã khóa `users FOR SHARE` rồi đợi Sự kiện: xóa (`users FOR UPDATE`) phải xếp sau gán.
      const deleting = h.http
        .delete(`/v1/orgs/${orgId}/member-accounts/${member.userId}`)
        .set('cookie', owner.cookie)
        .then((r) => r);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(2);
      await client.query('ROLLBACK');
      const [assigned, deleted] = await Promise.all([assigning, deleting]);
      expect(assigned.status, assigned.text).toBe(201);
      expect(deleted.status, deleted.text).toBe(204);
    } finally {
      client.release();
    }
    expect(await rowOf(eventId, member.userId)).toMatchObject({ status: 'revoked', revoked_by: owner.userId });
  });

  it('gán và xóa gửi cùng lúc (nhiều lượt): không bao giờ còn dòng active của tài khoản đã xóa', async () => {
    for (let i = 0; i < 4; i++) {
      const eventId = await newEvent();
      const member = await account();
      const [assigned, deleted] = await whileHolding(
        (client) => client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [member.userId]).then(() => undefined),
        2,
        () => [
          assign(eventId, member.username, SCANNER).then((r) => r),
          h.http.delete(`/v1/orgs/${orgId}/member-accounts/${member.userId}`).set('cookie', owner.cookie).then((r) => r),
        ],
      );
      expect(deleted!.status).toBe(204);
      expect([201, 404]).toContain(assigned!.status);
      const row = await rowOf(eventId, member.userId);
      expect(row?.status ?? 'none', `lượt ${i}`).not.toBe('active');
    }
  });

  it('người quản lý CTV bị thu hồi trong lúc lệnh gán đang chờ Sự kiện → kiểm lại trong tx: 403 FORBIDDEN_ROLE, không ghi gì', async () => {
    const eventId = await newEvent();
    const lead = await withCookie(await account());
    const leadRow = await addEventMember(h, { eventId, userId: lead.userId, permissions: [Permission.CHECKERS_MANAGE] });
    const ctv = await account();
    const [res] = await whileHolding(
      async (client) => {
        await client.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      },
      1,
      () => [h.http.post(`${base(eventId)}/checkers`).set('cookie', lead.cookie).send({ username: ctv.username }).then((r) => r)],
    );
    // Không thu hồi: lệnh qua (đối chứng của ca dưới).
    expect(res!.status).toBe(201);

    const second = await account();
    const client = await h.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      const pending = h.http.post(`${base(eventId)}/checkers`).set('cookie', lead.cookie).send({ username: second.username }).then((r) => r);
      await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(1);
      await client.query(`UPDATE event_members SET status = 'revoked', revoked_by = $2, revoked_at = now() WHERE id = $1`, [
        leadRow,
        owner.userId,
      ]);
      await client.query('COMMIT');
      const denied = await pending;
      expect(denied.status, denied.text).toBe(403);
      expect(errorOf(denied.body).code).toBe('FORBIDDEN_ROLE');
    } finally {
      client.release();
    }
    expect(await rowOf(eventId, second.userId)).toBeUndefined();
  });
});

describe('đồng thời: quyền quản lý CTV bị thu hồi khi thu hồi / khôi phục đang chờ Sự kiện', () => {
  it('giữ events FOR UPDATE, thu hồi dòng của người quản lý rồi COMMIT → cả thu hồi lẫn khôi phục 403 FORBIDDEN_ROLE, dòng đích không đổi', async () => {
    const eventId = await newEvent();
    const lead = await withCookie(await account());
    const leadRow = await addEventMember(h, { eventId, userId: lead.userId, permissions: [Permission.CHECKERS_MANAGE] });
    const active = await account();
    const revoked = await account();
    const activeRow = EventMember.parse((await assign(eventId, active.username, SCANNER).expect(201)).body);
    const revokedRow = EventMember.parse((await assign(eventId, revoked.username, SCANNER).expect(201)).body);
    await act(eventId, revokedRow.id, 'revoke').expect(204);

    const send = (id: string, action: 'revoke' | 'restore') =>
      h.http.post(`${base(eventId)}/checkers/${id}/${action}`).set('cookie', lead.cookie).then((r) => r);
    const results = await whileHolding(
      async (client) => {
        await client.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
        await client.query(`UPDATE event_members SET status = 'revoked', revoked_by = $2, revoked_at = now() WHERE id = $1`, [
          leadRow,
          owner.userId,
        ]);
      },
      2,
      () => [send(activeRow.id, 'revoke'), send(revokedRow.id, 'restore')],
      'COMMIT',
    );
    for (const res of results) {
      expect(res.status, res.text).toBe(403);
      expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    }
    expect(await rowOf(eventId, active.userId)).toMatchObject({ status: 'active' });
    expect(await rowOf(eventId, revoked.userId)).toMatchObject({ status: 'revoked' });
  });
});

describe('stream SSE của người bị gán, sửa quyền, thu hồi đóng (access_changed, AD-17)', () => {
  let http: Awaited<ReturnType<typeof listen>>;
  const opened: SseClient[] = [];

  beforeAll(async () => {
    http = await listen(h.app);
    const hub = h.app.get(RealtimeHub);
    for (let i = 0; i < 50 && !hub.isReady(); i++) await sleep(50);
  });
  afterAll(async () => {
    for (const stream of opened) stream.close();
    await http.close();
  });

  const endsWithin = async (stream: SseClient, ms: number) => {
    await Promise.race([stream.ended, sleep(ms)]);
    return stream.isEnded();
  };

  /** Tài khoản có bộ manager ở một Sự kiện và stream cấp BTC đang mở. */
  async function memberWithStream() {
    const home = await newEvent();
    const member = await withCookie(await account());
    const row = EventMember.parse((await assign(home, member.username, MANAGER).expect(201)).body);
    const stream = await openSse(http.baseUrl, `/v1/orgs/${orgId}/live`, { cookie: member.cookie });
    opened.push(stream);
    expect(stream.status).toBe(200);
    return { home, member, row, stream };
  }

  const cases: [string, (ctx: Awaited<ReturnType<typeof memberWithStream>>) => Promise<unknown>][] = [
    ['Owner gán vào Sự kiện khác', async ({ member }) => assign(await newEvent(), member.username, SCANNER).expect(201)],
    ['Owner sửa quyền', ({ home, row }) => patch(home, row.id, [Permission.ORDERS_VIEW]).expect(204)],
    ['Owner thu hồi', ({ home, row }) => act(home, row.id, 'revoke').expect(204)],
  ];
  for (const [name, run] of cases) {
    it(name, async () => {
      const ctx = await memberWithStream();
      const ownerStream = await openSse(http.baseUrl, `/v1/orgs/${orgId}/live`, { cookie: owner.cookie });
      opened.push(ownerStream);
      await run(ctx);
      expect(await endsWithin(ctx.stream, 1_500), name).toBe(true);
      expect(ownerStream.isEnded(), name).toBe(false);
    });
  }

  it('gán lại cùng tập (không ghi gì) không đóng stream', async () => {
    const ctx = await memberWithStream();
    await assign(ctx.home, ctx.member.username, MANAGER).expect(200);
    expect(await endsWithin(ctx.stream, 700)).toBe(false);
  });
});
