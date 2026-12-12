import { randomUUID } from 'node:crypto';
import { Permission } from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  activeMembershipsOfUser,
  eventMemberNamesOf,
  memberStatusOf,
  scannersOf,
} from '../../src/modules/event-access/index.js';
import { EVENT_ACCESS_RESOLVER, type AccessContext, type EventAccessResolver } from '../../src/platform/access/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, revokeEventMember, SCANNER, signUpMember } from '../support/event-members.js';
import { createMemberAccount } from '../support/member-accounts.js';

/*
 * Story 10.1: read model và lệnh ghi của `event-access` trên `event_members` (nguồn duy nhất về quyền của người không
 * phải Owner). Guard và route nằm ở `guard.test.ts`, `test/checkin/*`. CHECK và quyền UPDATE theo cột ở cuối file (chuyển
 * từ `checker-accept.test.ts` khi gỡ link soát vé, Story 11.5).
 */

type User = { cookie: string; userId: string };

let h: Harness;
let owner: User;
let orgId: string;
let otherOrgId: string;
let eventA: string;
let eventB: string;
let eventOther: string;

const draft = {
  name: 'Sự kiện kiểm event_members',
  startsAt: '2099-11-16T07:00:00+07:00',
  endsAt: '2099-11-16T17:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

const createEvent = async (organizationId: string, user: User): Promise<string> =>
  (await h.http.post(`/v1/orgs/${organizationId}/events`).set('cookie', user.cookie).send(draft).expect(201)).body.id;

const ownerCtx = (): AccessContext => ({ userId: owner.userId, organizationId: orgId, isOwner: true, eventPermissions: new Map() });

const rowsOf = async (userId: string) =>
  (
    await h.db.pool.query<{ id: string; event_id: string; status: string; revoked_by: string | null; permissions: string[] }>(
      'SELECT id, event_id, status, revoked_by, permissions FROM event_members WHERE user_id = $1 ORDER BY created_at, id',
      [userId],
    )
  ).rows;

beforeAll(async () => {
  h = await createHarness();
  owner = await signUp(h);
  const otherOwner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC event_members' })).id;
  otherOrgId = (await createOrg(h, otherOwner, { name: 'BTC khác' })).id;
  eventA = await createEvent(orgId, owner);
  eventB = await createEvent(orgId, owner);
  eventOther = await createEvent(otherOrgId, otherOwner);
});
afterAll(async () => {
  await h.close();
});

describe('đọc dòng thành viên', () => {
  it('memberStatusOf: trạng thái và tập quyền ở đúng Sự kiện, trong đúng BTC; không có dòng → null', async () => {
    const user = await signUpMember(h, orgId);
    await addEventMember(h, { eventId: eventA, userId: user.userId, permissions: [Permission.ORDERS_VIEW] });
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventA, user.userId)).toEqual({
      status: 'active',
      permissions: ['orders.view'],
    });
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventB, user.userId)).toBeNull();
    // Sai BTC (orgScope): như không có.
    expect(await memberStatusOf(h.db.orm, { organizationId: otherOrgId }, eventA, user.userId)).toBeNull();
    await revokeEventMember(h, { eventId: eventA, userId: user.userId, revokedBy: owner.userId });
    // Story 11.1 (`effectivePermissions`): dòng revoked không cho quyền nào.
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventA, user.userId)).toEqual({
      status: 'revoked',
      permissions: [],
    });
    // Quyết định 1: dòng của tài khoản Tickee như không có.
    const tickee = await signUp(h);
    await addEventMember(h, { eventId: eventA, userId: tickee.userId, permissions: [Permission.ORDERS_VIEW] });
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventA, tickee.userId)).toBeNull();
  });

  it('activeMembershipsOfUser: mọi dòng active của một người, theo lúc vào; dòng revoked không có; tài khoản Tickee không có gì', async () => {
    // Story 11.1: Tài khoản Thành viên chỉ ở một BTC.
    const user = await signUpMember(h, orgId);
    const eventC = await createEvent(orgId, owner);
    await addEventMember(h, { eventId: eventB, userId: user.userId, permissions: MANAGER });
    await addEventMember(h, { eventId: eventC, userId: user.userId, permissions: SCANNER });
    await addEventMember(h, { eventId: eventA, userId: user.userId, status: 'revoked', revokedBy: owner.userId });
    expect(await activeMembershipsOfUser(h.db.orm, user.userId)).toEqual([
      // Story 11.4: kèm mốc hết Soát vé và hết ân hạn của Sự kiện.
      expect.objectContaining({ eventId: eventB, organizationId: orgId, permissions: MANAGER }),
      expect.objectContaining({ eventId: eventC, organizationId: orgId, permissions: SCANNER }),
    ]);
    const tickee = await signUp(h);
    await addEventMember(h, { eventId: eventOther, userId: tickee.userId, permissions: SCANNER });
    expect(await activeMembershipsOfUser(h.db.orm, tickee.userId)).toEqual([]);
  });

  it('eventMemberNamesOf (retro E11-3): tên của Tài khoản Thành viên của BTC kể cả bị thu hồi, khóa hay xóa; Owner, BTC khác, Tài khoản Tickee thường và id lạ không có', async () => {
    const named = await signUpMember(h, orgId);
    const unnamed = await signUpMember(h, orgId);
    const gone = await signUpMember(h, orgId);
    const locked = await signUpMember(h, orgId);
    const removed = await signUpMember(h, orgId);
    const elsewhere = await signUpMember(h, otherOrgId);
    const tickee = await signUp(h);
    const setName = (userId: string, name: string) =>
      h.db.pool.query('UPDATE users SET name = $1 WHERE id = $2', [name, userId]);
    await setName(unnamed.userId, '');
    await setName(named.userId, 'Trần Minh Anh');
    await setName(gone.userId, 'Phạm Thu Hà');
    await setName(locked.userId, 'Vũ Đức Long');
    await setName(removed.userId, 'Ngô Bảo Châu');
    await setName(elsewhere.userId, 'Trần Minh Anh');
    await setName(tickee.userId, 'Hoàng Gia Huy');
    await addEventMember(h, { eventId: eventA, userId: named.userId });
    await addEventMember(h, { eventId: eventB, userId: named.userId, status: 'revoked', revokedBy: owner.userId });
    await addEventMember(h, { eventId: eventA, userId: unnamed.userId, permissions: SCANNER });
    // Bị thu hồi khỏi mọi Sự kiện (tài khoản còn, không khóa, không xóa): vẫn có tên (Quyết định 11/12/2026).
    await addEventMember(h, { eventId: eventA, userId: gone.userId, status: 'revoked', revokedBy: owner.userId });
    await addEventMember(h, { eventId: eventA, userId: locked.userId });
    await h.db.pool.query('UPDATE users SET disabled_at = now() WHERE id = $1', [locked.userId]);
    await addEventMember(h, { eventId: eventA, userId: removed.userId, status: 'revoked', revokedBy: owner.userId });
    await h.db.pool.query('UPDATE users SET deleted_at = now() WHERE id = $1', [removed.userId]);
    await addEventMember(h, { eventId: eventOther, userId: elsewhere.userId });
    // Tài khoản Tickee thường có dòng ở BTC (dòng như không có, Story 11.1): không phải Tài khoản Thành viên.
    await addEventMember(h, { eventId: eventA, userId: tickee.userId });
    const names = await eventMemberNamesOf(h.db.orm, { organizationId: orgId }, [
      named.userId,
      named.userId,
      unnamed.userId,
      gone.userId,
      locked.userId,
      removed.userId,
      elsewhere.userId,
      tickee.userId,
      owner.userId,
      randomUUID(),
    ]);
    expect([...names].sort()).toEqual(
      [
        [named.userId, 'Trần Minh Anh'],
        [unnamed.userId, ''],
        [gone.userId, 'Phạm Thu Hà'],
        [locked.userId, 'Vũ Đức Long'],
        [removed.userId, 'Ngô Bảo Châu'],
      ].sort(),
    );
    // Quyền không đổi: guard vẫn bỏ tài khoản bị khóa hay đã xóa.
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventA, locked.userId)).toBeNull();
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventA, removed.userId)).toBeNull();
  });

  it('eventMemberNamesOf: danh sách rỗng → không chạm DB', async () => {
    const touch = vi.fn(() => {
      throw new Error('không được chạm DB');
    });
    const db = new Proxy({}, { get: touch }) as unknown as typeof h.db.orm;
    expect(await eventMemberNamesOf(db, { organizationId: orgId }, [])).toEqual(new Map());
    expect(touch).not.toHaveBeenCalled();
  });

  it('eventMemberNamesOf (Story 11.4): người đã hết quyền theo thời gian vẫn có tên (tên là lịch sử, không phải quyền)', async () => {
    const ended = await createEvent(orgId, owner);
    await h.db.pool.query(
      `UPDATE events SET effective_end_at = now() - interval '31 days', ends_at = now() - interval '31 days 6 hours',
         starts_at = now() - interval '31 days 9 hours' WHERE id = $1`,
      [ended],
    );
    const past = await signUpMember(h, orgId);
    await h.db.pool.query('UPDATE users SET name = $1 WHERE id = $2', ['Lê Văn Cũ', past.userId]);
    await addEventMember(h, { eventId: ended, userId: past.userId, permissions: MANAGER });
    expect(await eventMemberNamesOf(h.db.orm, { organizationId: orgId }, [past.userId])).toEqual(
      new Map([[past.userId, 'Lê Văn Cũ']]),
    );
  });
});

describe('scannersOf', () => {
  it('chỉ dòng có tập quyền nằm trong bộ scanner (kể cả đã thu hồi); thành viên có quyền khác không có', async () => {
    const eventId = await createEvent(orgId, owner);
    const scanner = await signUp(h);
    const revoked = await signUp(h);
    const manager = await signUp(h);
    const mixed = await signUp(h);
    await addEventMember(h, { eventId, userId: scanner.userId, permissions: SCANNER });
    await addEventMember(h, { eventId, userId: revoked.userId, permissions: SCANNER, status: 'revoked', revokedBy: owner.userId });
    await addEventMember(h, { eventId, userId: manager.userId, permissions: MANAGER });
    await addEventMember(h, { eventId, userId: mixed.userId, permissions: [...SCANNER, Permission.ORDERS_VIEW] });
    const rows = await scannersOf(h.db.orm, { organizationId: orgId }, eventId);
    expect(rows.map((row) => [row.userId, row.status])).toEqual([
      [scanner.userId, 'active'],
      [revoked.userId, 'revoked'],
    ]);
  });
});

describe('effectivePermissions: dòng active nhưng không cho quyền (Story 11.1)', () => {
  const noAccess = async (userId: string, organizationId: string, eventId: string) => {
    expect(await memberStatusOf(h.db.orm, { organizationId }, eventId, userId)).toBeNull();
    const state = await h.app.get<EventAccessResolver>(EVENT_ACCESS_RESOLVER).resolveEvent(userId, eventId);
    expect(state).toMatchObject({ status: null, permissions: [] });
  };

  it('Tài khoản Thành viên của BTC A có dòng active ở Sự kiện của BTC B → không quyền', async () => {
    const account = await createMemberAccount(h, orgId);
    await addEventMember(h, { eventId: eventOther, userId: account.userId, permissions: MANAGER });
    await noAccess(account.userId, otherOrgId, eventOther);
  });

  it.each(['disabled_at', 'deleted_at'])('Tài khoản Thành viên có %s, dòng active → không quyền', async (column) => {
    const account = await createMemberAccount(h, orgId);
    await addEventMember(h, { eventId: eventA, userId: account.userId, permissions: MANAGER });
    expect(await memberStatusOf(h.db.orm, { organizationId: orgId }, eventA, account.userId)).toMatchObject({ status: 'active' });
    await h.db.pool.query(`UPDATE users SET ${column} = now() WHERE id = $1`, [account.userId]);
    await noAccess(account.userId, orgId, eventA);
  });
});

describe('ràng buộc DB của event_members (Story 11.5: không còn invited_via, invited_by)', () => {
  it('cột đúng; tickee_app chỉ UPDATE được permissions, status, revoked_by, revoked_at', async () => {
    const { rows: columns } = await h.db.pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'event_members' ORDER BY ordinal_position`,
    );
    expect(columns.map((c) => c.column_name)).toEqual([
      'id',
      'organization_id',
      'event_id',
      'user_id',
      'permissions',
      'status',
      'revoked_by',
      'revoked_at',
      'created_at',
      'assigned_by',
    ]);

    const member = await signUpMember(h, orgId);
    const eventId = await createEvent(orgId, owner);
    await addEventMember(h, { eventId, userId: member.userId, permissions: SCANNER });
    const [row] = await rowsOf(member.userId);
    for (const column of [
      'id = id',
      'organization_id = organization_id',
      'event_id = event_id',
      'user_id = user_id',
      'assigned_by = assigned_by',
      'created_at = now()',
    ]) {
      await expect(h.db.pool.query(`UPDATE event_members SET ${column} WHERE id = $1`, [row!.id]), column).rejects.toThrow(
        /permission denied/,
      );
    }
    await h.db.pool.query('UPDATE event_members SET permissions = permissions WHERE id = $1', [row!.id]);
    await h.db.pool.query(
      `UPDATE event_members SET status = 'revoked', revoked_by = $2, revoked_at = now() WHERE id = $1`,
      [row!.id, owner.userId],
    );
    expect((await rowsOf(member.userId)).map((r) => r.status)).toEqual(['revoked']);
  });

  it('unique (event_id, user_id); status chỉ active|revoked; permissions khác rỗng và chỉ gồm quyền cấp Sự kiện', async () => {
    const member = await signUpMember(h, orgId);
    const eventId = await createEvent(orgId, owner);
    await addEventMember(h, { eventId, userId: member.userId, permissions: SCANNER });
    const insert = (userId: string, status: string, permissions: string[] = SCANNER) =>
      h.db.pool.query(
        `INSERT INTO event_members (organization_id, event_id, user_id, permissions, status) VALUES ($1, $2, $3, $4::text[], $5)`,
        [orgId, eventId, userId, permissions, status],
      );
    await expect(insert(member.userId, 'active')).rejects.toMatchObject({
      code: '23505',
      constraint: 'event_members_event_id_user_id_key',
    });
    // `paused` vi phạm cả `event_members_status_check` lẫn `event_members_revoked_check`; Postgres báo ràng buộc đầu.
    await expect(insert(owner.userId, 'paused')).rejects.toMatchObject({
      code: '23514',
      constraint: expect.stringMatching(/^event_members_(status|revoked)_check$/),
    });
    for (const permissions of [[], ['org.read'], ['checkin.scan', 'khong-co']]) {
      await expect(insert(owner.userId, 'active', permissions), JSON.stringify(permissions)).rejects.toMatchObject({
        code: '23514',
        constraint: 'event_members_permissions_check',
      });
    }
    const { rows } = await h.db.pool.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE conrelid = 'event_members'::regclass AND contype = 'c' ORDER BY conname`,
    );
    expect(rows.map((r) => r.conname)).toEqual([
      'event_members_permissions_check',
      'event_members_revoked_check',
      'event_members_status_check',
    ]);
  });
});
