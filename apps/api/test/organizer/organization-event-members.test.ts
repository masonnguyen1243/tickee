import { ErrorResponse, EventMemberList, OrganizationEventMembers, Permission, type EventPermission } from '@tickee/contracts';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember } from '../support/event-members.js';
import { createMemberAccount } from '../support/member-accounts.js';
import { createOrg } from './org-fixtures.js';

/*
 * Story 10.5-c: bảng chỉ đọc "ai đang ở Sự kiện nào" của trang Thành viên cấp BTC (`GET /v1/orgs/:orgId/event-members`,
 * flows; `members.manage`, chỉ Owner). Phủ các dòng I/O Matrix: mọi Sự kiện có thành viên kèm tập quyền và trạng thái
 * (đang hoạt động, đã thu hồi, tự rời), Sự kiện mới nhất trước, Sự kiện chưa có ai không có; không phải Owner bị chặn;
 * Sự kiện và thành viên của BTC khác không xuất hiện.
 */

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let owner: User;
let orgId: string;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC Bảng Thành Viên' })).id;
});
afterAll(async () => {
  await h.close();
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;
function expectError(res: Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(errorOf(res).code).toBe(code);
}

const createEvent = async (name: string, organizationId = orgId, user = owner): Promise<string> =>
  (
    await h.http
      .post(`/v1/orgs/${organizationId}/events`)
      .set('cookie', user.cookie)
      .send({
        name,
        startsAt: '2099-11-16T07:00:00+07:00',
        endsAt: '2099-11-16T17:00:00+07:00',
        refundPolicy: 'Không hoàn vé.',
      })
      .expect(201)
  ).body.id;

/** Tài khoản Tickee có dòng `event_members` (lời mời email/link còn tới Story 11.5; dòng không cho quyền gì). */
async function tickeeEventMember(eventId: string, permissions: readonly EventPermission[]) {
  const user = await signUp(h);
  return { ...user, memberId: await addEventMember(h, { eventId, userId: user.userId, permissions }) };
}

const path = (organizationId = orgId) => `/v1/orgs/${organizationId}/event-members`;
const list = async (cookie = owner.cookie, organizationId = orgId): Promise<OrganizationEventMembers> =>
  OrganizationEventMembers.parse((await h.http.get(path(organizationId)).set('cookie', cookie).expect(200)).body);

describe('GET /v1/orgs/:orgId/event-members', () => {
  it('BTC chưa có thành viên ở Sự kiện nào → events rỗng, no-store (Sự kiện không có ai không được liệt kê)', async () => {
    const lonely = await signUp(h);
    const lonelyOrg = (await createOrg(h, lonely, { name: 'BTC chưa mời ai' })).id;
    await createEvent('Sự kiện chưa có ai', lonelyOrg, lonely);
    const res = await h.http.get(path(lonelyOrg)).set('cookie', lonely.cookie).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ events: [] });
  });

  it('mọi Sự kiện có thành viên, mới nhất trước; mỗi thành viên kèm tập quyền và trạng thái (active, revoked, tự rời), theo lúc vào; cùng hình dạng với tab Thành viên của Sự kiện; Owner không có dòng', async () => {
    const first = await createEvent('Sự kiện tạo trước');
    await createEvent('Sự kiện không có ai');
    const second = await createEvent('Sự kiện tạo sau');

    // Danh sách liệt kê mọi dòng (kể cả dòng của tài khoản Tickee, còn tới Story 11.5): dùng tài khoản Tickee để có email
    // thật và đi được "Rời Sự kiện" (Tài khoản Thành viên không gọi được route đó).
    const manager = await tickeeEventMember(first, MANAGER);
    const revoked = await signUp(h);
    const revokedId = await addEventMember(h, {
      eventId: first,
      userId: revoked.userId,
      permissions: [Permission.ORDERS_VIEW],
      status: 'revoked',
      revokedBy: owner.userId,
    });
    // Tự rời: dòng `revoked` mà người thu hồi là chính họ.
    const left = await tickeeEventMember(first, SCANNER);
    await h.http.post(`/v1/me/events/${first}/leave`).set('cookie', left.cookie).expect(204);
    // Vào bằng link soát vé, tài khoản chỉ có số điện thoại; và cùng một người ở hai Sự kiện với hai tập quyền.
    const phoneOnly = await signUpPhoneOnly(h);
    const phoneOnlyId = await addEventMember(h, {
      eventId: second,
      userId: phoneOnly.userId,
      permissions: SCANNER,
      invitedVia: 'link',
    });
    const managerInSecond = await addEventMember(h, {
      eventId: second,
      userId: manager.userId,
      permissions: [Permission.ORDERS_VIEW, Permission.REVIEW_QUEUE_HANDLE],
    });

    const { events } = await list();
    expect(events.map((event) => [event.eventId, event.eventName, event.status, event.ended])).toEqual([
      [second, 'Sự kiện tạo sau', 'draft', false],
      [first, 'Sự kiện tạo trước', 'draft', false],
    ]);
    expect(events[1]!.members).toEqual([
      {
        id: manager.memberId,
        name: expect.toBeOneOf([null, expect.any(String)]),
        email: manager.email,
        phone: expect.toBeOneOf([null, expect.any(String)]),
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
      expect.objectContaining({
        id: revokedId,
        email: revoked.email,
        permissions: ['orders.view'],
        status: 'revoked',
        left: false,
      }),
      expect.objectContaining({ id: left.memberId, email: left.email, permissions: SCANNER, status: 'revoked', left: true }),
    ]);
    expect(events[0]!.members).toEqual([
      expect.objectContaining({
        id: phoneOnlyId,
        email: null,
        phone: phoneOnly.phone,
        permissions: SCANNER,
        invitedVia: 'link',
        status: 'active',
        left: false,
      }),
      expect.objectContaining({
        id: managerInSecond,
        email: manager.email,
        permissions: ['orders.view', 'review_queue.handle'],
        status: 'active',
      }),
    ]);
    // Cùng dữ liệu với tab Thành viên của từng Sự kiện (một nguồn: `toEventMember`).
    for (const event of events) {
      const tab = EventMemberList.parse(
        (await h.http.get(`/v1/orgs/${orgId}/events/${event.eventId}/members`).set('cookie', owner.cookie).expect(200)).body,
      );
      expect(event.members).toEqual(tab.members);
    }
    // Owner không có dòng thành viên.
    const text = JSON.stringify(events);
    expect(text).not.toContain(owner.email);
  });

  it('Sự kiện đã hủy vẫn hiện kèm trạng thái của nó', async () => {
    const solo = await signUp(h);
    const soloOrg = (await createOrg(h, solo, { name: 'BTC có Sự kiện hủy' })).id;
    const event = await createEvent('Sự kiện sẽ hủy', soloOrg, solo);
    const member = await signUpEventMember(h, event, MANAGER);
    await h.db.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [event]);
    const { events } = await list(solo.cookie, soloOrg);
    expect(events).toEqual([
      expect.objectContaining({ eventId: event, status: 'cancelled', members: [expect.objectContaining({ id: member.memberId })] }),
    ]);
  });

  it('Tài khoản Thành viên được gán (Story 11.3): có tên đăng nhập, tên hiển thị, trạng thái tài khoản; tài khoản đã xóa → dòng không có', async () => {
    const solo = await signUp(h);
    const soloOrg = (await createOrg(h, solo, { name: 'BTC gán Tài khoản Thành viên' })).id;
    const event = await createEvent('Sự kiện có tài khoản được gán', soloOrg, solo);
    const active = await createMemberAccount(h, soloOrg);
    const locked = await createMemberAccount(h, soloOrg, { disabled: true });
    for (const account of [active, locked]) {
      await h.http
        .post(`/v1/orgs/${soloOrg}/events/${event}/members`)
        .set('cookie', solo.cookie)
        .send({ username: account.username, permissions: SCANNER })
        .expect(201);
    }
    const members = async () => (await list(solo.cookie, soloOrg)).events[0]?.members ?? [];
    expect((await members()).map((m) => [m.username, m.displayName, m.accountStatus, m.invitedVia])).toEqual([
      [active.username, active.displayName, 'active', 'assigned'],
      [locked.username, locked.displayName, 'disabled', 'assigned'],
    ]);

    await h.http.delete(`/v1/orgs/${soloOrg}/member-accounts/${active.userId}`).set('cookie', solo.cookie).expect(204);
    expect((await members()).map((m) => m.username)).toEqual([locked.username]);
  });

  it('BTC khác: Sự kiện và thành viên của BTC khác không xuất hiện ở cả hai chiều', async () => {
    const mine = await createEvent('Sự kiện của tôi');
    const myMember = await signUpEventMember(h, mine, MANAGER);
    const otherOwner = await signUp(h);
    const otherOrg = (await createOrg(h, otherOwner, { name: 'BTC khác có thành viên' })).id;
    const otherEvent = await createEvent('Sự kiện Của BTC Khác', otherOrg, otherOwner);
    const otherMember = await signUpEventMember(h, otherEvent, MANAGER);
    // Cùng một người là thành viên ở cả hai BTC: mỗi BTC chỉ thấy dòng của mình.
    const shared = await signUp(h);
    const sharedMine = await addEventMember(h, { eventId: mine, userId: shared.userId, permissions: SCANNER });
    const sharedOther = await addEventMember(h, { eventId: otherEvent, userId: shared.userId, permissions: MANAGER });

    const own = JSON.stringify(await list());
    expect(own).toContain(myMember.memberId);
    expect(own).toContain(sharedMine);
    for (const leaked of [otherEvent, 'Sự kiện Của BTC Khác', otherMember.memberId, otherMember.email, sharedOther]) {
      expect(own).not.toContain(leaked);
    }
    const other = await list(otherOwner.cookie, otherOrg);
    expect(other.events.map((event) => event.eventId)).toEqual([otherEvent]);
    expect(other.events[0]!.members.map((member) => member.id)).toEqual([otherMember.memberId, sharedOther]);
  });

  it('Thành viên Sự kiện (manager, scanner) → 403 FORBIDDEN_ROLE; người ngoài, Owner BTC khác → 403 NOT_A_MEMBER; chưa đăng nhập → 401', async () => {
    const event = await createEvent('Sự kiện kiểm quyền');
    const manager = await signUpEventMember(h, event, MANAGER);
    const scanner = await signUpEventMember(h, event, SCANNER);
    for (const member of [manager, scanner]) {
      const res = await h.http.get(path()).set('cookie', member.cookie);
      // Story 11.1: Tài khoản Thành viên bị `MemberAccountGuard` chặn (route quyền cấp BTC), không kèm `details`.
      expectError(res, 403, 'FORBIDDEN_ROLE');
      expect(res.text).not.toContain(manager.email);
    }
    const outsider = await signUp(h);
    const otherOwner = await signUp(h);
    await createOrg(h, otherOwner, { name: 'BTC ngoài' });
    for (const stranger of [outsider, otherOwner]) {
      expectError(await h.http.get(path()).set('cookie', stranger.cookie), 403, 'NOT_A_MEMBER');
    }
    expectError(await h.http.get(path()), 401, 'UNAUTHENTICATED');
  });
});
