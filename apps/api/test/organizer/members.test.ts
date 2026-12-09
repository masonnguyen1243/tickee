import { randomUUID } from 'node:crypto';
import { ErrorResponse, MemberList, MembershipList, Permission, REAUTH_HEADER } from '@tickee/contracts';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { uniquePhone } from '../helpers.js';
import { createHarness, newEmail, reauthToken, signUp, type Harness } from '../identity/harness.js';
import { MANAGER, SCANNER } from '../support/event-members.js';
import { createDraftEvent, createOrg, signUpOrgMember } from './org-fixtures.js';

/*
 * Thành viên cấp BTC sau Story 10.1: chỉ còn `GET /v1/orgs/:orgId/members` (chỉ Owner, `members.manage`), trả đúng dòng
 * Owner (trường `invitations` đã bỏ ở Story 10.5-c). Lời mời Admin (mời, thu hồi, xem trước, nhận), xóa Admin và chuyển quyền Owner cho Admin
 * đã gỡ: các route đó phải không còn (404 từ router), để không ai thêm lại mà không biết. Người không phải Owner chỉ có
 * mặt qua `event_members` (Thành viên Sự kiện), không bao giờ xuất hiện trong danh sách này.
 */

let h: Harness;
let owner: Awaited<ReturnType<typeof signUp>>;
let orgId: string;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
});
beforeEach(async () => {
  orgId = (await createOrg(h, owner, { name: 'CLB Cờ Vua Quận 3' })).id;
});
afterAll(async () => {
  await h.close();
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;

function expectError(res: Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

async function listMembers(cookie = owner.cookie, org = orgId): Promise<MemberList> {
  const res = await h.http.get(`/v1/orgs/${org}/members`).set('cookie', cookie).expect(200);
  return MemberList.parse(res.body);
}

async function memberRows(organizationId: string) {
  const { rows } = await h.db.pool.query<{ user_id: string; role: string }>(
    'SELECT user_id, role FROM members WHERE organization_id = $1 ORDER BY created_at, id',
    [organizationId],
  );
  return rows;
}

describe('danh sách thành viên', () => {
  it('chỉ có dòng Owner (email, số điện thoại), không có trường invitations; Thành viên Sự kiện không nằm trong danh sách', async () => {
    const manager = await signUpOrgMember(h, orgId, owner);
    await signUpOrgMember(h, orgId, owner, { eventId: manager.eventId, permissions: SCANNER });

    const list = await listMembers();
    expect(list.members).toEqual([
      expect.objectContaining({
        userId: owner.userId,
        role: 'owner',
        email: owner.email,
        phone: expect.toBeOneOf([null, expect.any(String)]),
      }),
    ]);
    expect(list).not.toHaveProperty('invitations');
    expect(JSON.stringify(list)).not.toContain(manager.userId);
    expect(JSON.stringify(list)).not.toContain(manager.email);
  });

  it('mỗi thành viên kèm số điện thoại đăng nhập (web hiện thay email khi không có email)', async () => {
    const phone = uniquePhone();
    await h.db.pool.query('UPDATE users SET phone = $1 WHERE id = $2', [phone, owner.userId]);
    const list = await listMembers();
    expect(list.members.find((m) => m.userId === owner.userId)).toMatchObject({ phone });
  });

  it('thành viên của BTC khác không lẫn vào (orgScope)', async () => {
    const otherOwner = await signUp(h);
    const otherOrg = (await createOrg(h, otherOwner, { name: 'BTC khác' })).id;
    expect((await listMembers()).members.map((m) => m.userId)).toEqual([owner.userId]);
    expect((await listMembers(otherOwner.cookie, otherOrg)).members.map((m) => m.userId)).toEqual([otherOwner.userId]);
  });
});

describe('quyền', () => {
  it('Thành viên Sự kiện (manager, scanner) → 403 FORBIDDEN_ROLE; người ngoài, Owner BTC khác → 403 NOT_A_MEMBER; chưa đăng nhập → 401', async () => {
    const manager = await signUpOrgMember(h, orgId, owner, { permissions: MANAGER });
    const scanner = await signUpOrgMember(h, orgId, owner, { eventId: manager.eventId, permissions: SCANNER });
    for (const member of [manager, scanner]) {
      const res = await h.http.get(`/v1/orgs/${orgId}/members`).set('cookie', member.cookie);
      // Story 11.1: Tài khoản Thành viên bị `MemberAccountGuard` chặn (route quyền cấp BTC), không kèm `details`.
      expectError(res, 403, 'FORBIDDEN_ROLE');
    }
    const outsider = await signUp(h);
    const otherOwner = await signUp(h);
    await createOrg(h, otherOwner, { name: 'BTC khác' });
    for (const stranger of [outsider, otherOwner]) {
      expectError(await h.http.get(`/v1/orgs/${orgId}/members`).set('cookie', stranger.cookie), 403, 'NOT_A_MEMBER');
    }
    expectError(await h.http.get(`/v1/orgs/${orgId}/members`), 401, 'UNAUTHENTICATED');
  });
});

describe('route đã gỡ ở Story 10.1 không còn (404 từ router)', () => {
  it('mời Admin, thu hồi lời mời, xem trước và nhận lời mời, xóa thành viên, chuyển quyền Owner: 404 với Owner (kèm xác nhận lại) lẫn Thành viên Sự kiện; không dòng members nào đổi', async () => {
    const manager = await signUpOrgMember(h, orgId, owner);
    const ownerRow = (await listMembers()).members[0]!;
    const before = await memberRows(orgId);
    const token = await reauthToken(h, owner);

    for (const user of [owner, manager]) {
      const calls: [string, Response][] = [
        [
          'POST invitations',
          await h.http.post(`/v1/orgs/${orgId}/invitations`).set('cookie', user.cookie).send({ email: newEmail() }),
        ],
        [
          'DELETE invitations/:id',
          await h.http.delete(`/v1/orgs/${orgId}/invitations/${randomUUID()}`).set('cookie', user.cookie),
        ],
        [
          'POST org-invitations/preview',
          await h.http.post('/v1/org-invitations/preview').set('cookie', user.cookie).send({ token: 'khong-co-token-nay' }),
        ],
        [
          'POST org-invitations/accept',
          await h.http.post('/v1/org-invitations/accept').set('cookie', user.cookie).send({ token: 'khong-co-token-nay' }),
        ],
        [
          'DELETE members/:id',
          await h.http.delete(`/v1/orgs/${orgId}/members/${ownerRow.id}`).set('cookie', user.cookie),
        ],
        [
          'POST members/:id/ownership-transfer',
          await h.http
            .post(`/v1/orgs/${orgId}/members/${ownerRow.id}/ownership-transfer`)
            .set('cookie', user.cookie)
            .set(REAUTH_HEADER, token),
        ],
      ];
      for (const [label, res] of calls) expect(res.status, `${label}: ${res.text}`).toBe(404);
    }
    // Xem trước từng là route công khai: không đăng nhập cũng 404.
    expect((await h.http.post('/v1/org-invitations/preview').send({ token: 'khong-co-token-nay' })).status).toBe(404);

    expect(await memberRows(orgId)).toEqual(before);
    expect(before).toEqual([{ user_id: owner.userId, role: 'owner' }]);
  });
});

describe('GET /v1/me/memberships (hình dạng mới)', () => {
  it('Owner: BTC ở organizations (role owner), events rỗng; Thành viên Sự kiện: organizations rỗng, events mang đúng Sự kiện và tập quyền', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const manager = await signUpOrgMember(h, orgId, owner, { eventId });

    const own = MembershipList.parse(
      (await h.http.get('/v1/me/memberships').set('cookie', owner.cookie).expect(200)).body,
    );
    expect(own.organizations).toContainEqual({ organizationId: orgId, name: 'CLB Cờ Vua Quận 3', role: 'owner' });
    expect(own.events).toEqual([]);

    const theirs = MembershipList.parse(
      (await h.http.get('/v1/me/memberships').set('cookie', manager.cookie).expect(200)).body,
    );
    expect(theirs.organizations).toEqual([]);
    expect(theirs.events).toEqual([
      expect.objectContaining({
        eventId,
        organizationId: orgId,
        organizationName: 'CLB Cờ Vua Quận 3',
        permissions: MANAGER,
      }),
    ]);
  });
});
