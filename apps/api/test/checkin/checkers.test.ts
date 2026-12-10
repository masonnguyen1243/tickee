import { randomUUID } from 'node:crypto';
import {
  CheckerList,
  CreatedCheckerInvite,
  ErrorResponse,
  IDEMPOTENCY_KEY_HEADER,
  leaveEventApiPath,
  Permission,
  ScanResult,
  toEventIso,
  type BuyerTicket,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { uniquePhone } from '../helpers.js';
import { createHarness, signUp, signUpPhoneOnly, type Harness } from '../identity/harness.js';
import {
  buyerInput,
  eventOnSale,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  rejectingTingee,
  resetOrderRateLimit,
  type Org,
  type SaleEvent,
  type User,
} from '../ordering/order-fixtures.js';
import { inviteWithToken } from '../support/event-invitations.js';
import { addEventMember, MANAGER, SCANNER, signUpEventMember, signUpMember } from '../support/event-members.js';

/*
 * Story 5.6: danh sách CTV (`GET /v1/orgs/:orgId/events/:eventId/checkers`, flows), "Thu hồi" / "Khôi phục"
 * (`POST …/checkers/:checkerId/{revoke,restore}`, event-access), CHECK `event_members_revoked_check` và hết quyền theo
 * thời gian (`403 EVENT_ENDED` ở guard nhánh Sự kiện, AD-14), trên Postgres thật. BTC chính có Owner; `manager` là Thành
 * viên Sự kiện chỉ có `checkers.manage` ở mọi Sự kiện `freeEvent()` tạo cho BTC chính (Story 10.1, chèn bằng
 * `addEventMember`; tập quyền ngoài bộ Soát vé nên không nằm trong danh sách CTV). CTV nhận lời mời bằng link thật (dòng
 * `event_members` bộ Soát vé). Mốc kết thúc của Sự kiện đặt bằng SQL như `scan.test.ts`.
 */

const TIER = 'Vé tham dự';

let h: Harness;
let org: Org;
let orgB: Org;
let manager: User;

beforeAll(async () => {
  h = await createHarness({}, { overrides: [rejectingTingee] });
  org = await paidReadyOrg(h, { name: 'CLB Bơi Lội Quận 7' });
  orgB = await paidReadyOrg(h, { name: 'CLB Cầu Lông' });
  // Story 11.1 (Quyết định 1): Thành viên `manager` là Tài khoản Thành viên của BTC chính.
  manager = await signUpMember(h, org.orgId);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  await h.close();
});

type Caller = User | Org['owner'];

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

/** Sự kiện 0đ đã mở bán của BTC `owner` (mặc định BTC chính: `manager` có `checkers.manage` ở Sự kiện này). */
async function freeEvent(owner: Org = org): Promise<SaleEvent> {
  const sale = await eventOnSale(owner, [{ name: TIER, price: 0, capacity: 100 }]);
  if (owner === org) {
    await addEventMember(h, { eventId: sale.event.id, userId: manager.userId, permissions: [Permission.CHECKERS_MANAGE] });
  }
  return sale;
}

/** Token link mời mới của Sự kiện (Owner tạo link mới). */
async function inviteToken(sale: SaleEvent, owner: Org = org): Promise<string> {
  const res = await h.http
    .post(`/v1/orgs/${owner.orgId}/events/${sale.event.id}/checker-invite`)
    .set('cookie', owner.owner.cookie)
    .expect(201);
  return CreatedCheckerInvite.parse(res.body).token;
}

const accept = (token: string, caller: Pick<Caller, 'cookie'>) =>
  h.http.post('/v1/checkin/invites/accept').set('cookie', caller.cookie).send({ token });

/** Tài khoản mới nhận lời mời CTV của Sự kiện. */
async function checkerOf(sale: SaleEvent, owner: Org = org): Promise<User> {
  const created = await signUp(h);
  await accept(await inviteToken(sale, owner), created).expect(200);
  return created;
}

/**
 * CTV là Tài khoản Thành viên (Story 11.1, Quyết định 1: chỉ dòng của `member_account` cho quyền): dòng bộ Soát vé
 * `invited_via = 'link'` chèn thẳng (Tài khoản Thành viên không gọi được route nhận link). Dùng ở ca kiểm quyền của chính
 * CTV (quét, tra tay, hết giờ, bị thu hồi); `checkerOf` (tài khoản Tickee nhận link thật) giữ cho ca chỉ kiểm danh sách,
 * thu hồi/khôi phục dòng, tự rời, lời mời email.
 */
async function scannerOf(sale: SaleEvent, owner: Org = org): Promise<User> {
  const created = await signUpMember(h, owner.orgId);
  await addEventMember(h, { eventId: sale.event.id, userId: created.userId, permissions: SCANNER, invitedVia: 'link' });
  return created;
}

/** Id dòng `event_members` của `user` ở Sự kiện. */
async function checkerIdOf(sale: SaleEvent, user: Pick<User, 'userId'>): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>(
    'SELECT id FROM event_members WHERE event_id = $1 AND user_id = $2',
    [sale.event.id, user.userId],
  );
  return rows[0]!.id;
}

interface CheckerDbRow {
  status: string;
  revoked_by: string | null;
  revoked_at: Date | null;
}

async function checkerRow(id: string): Promise<CheckerDbRow> {
  const { rows } = await h.db.pool.query<CheckerDbRow>(
    'SELECT status, revoked_by, revoked_at FROM event_members WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

/** Dòng audit thu hồi/khôi phục của một CTV, cũ trước (bỏ `event_member.joined` lúc nhận lời mời). */
async function audits(checkerId: string) {
  const { rows } = await h.db.pool.query<Record<string, unknown>>(
    `SELECT action, actor_user_id, organization_id, target_type, target_id, changed_fields FROM audit_events
      WHERE target_type = 'event_member' AND target_id = $1 AND action IN ('event_member.revoked', 'event_member.restored')
      ORDER BY id`,
    [checkerId],
  );
  return rows;
}

const auditOf = (action: string, actor: Caller, checkerId: string, organizationId = org.orgId) => ({
  action,
  actor_user_id: actor.userId,
  organization_id: organizationId,
  target_type: 'event_member',
  target_id: checkerId,
  changed_fields: ['status'],
});

const listPath = (eventId: string, orgId = org.orgId) => `/v1/orgs/${orgId}/events/${eventId}/checkers`;
const actionPath = (eventId: string, checkerId: string, action: 'revoke' | 'restore', orgId = org.orgId) =>
  `${listPath(eventId, orgId)}/${checkerId}/${action}`;

const list = (eventId: string, caller: Caller = org.owner, orgId = org.orgId) =>
  h.http.get(listPath(eventId, orgId)).set('cookie', caller.cookie);

async function listOk(eventId: string, caller: Caller = org.owner): Promise<CheckerList> {
  const res = await list(eventId, caller);
  expect(res.status, res.text).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return CheckerList.parse(res.body);
}

const act = (
  eventId: string,
  checkerId: string,
  action: 'revoke' | 'restore',
  caller: Caller = org.owner,
  orgId = org.orgId,
) => h.http.post(actionPath(eventId, checkerId, action, orgId)).set('cookie', caller.cookie);

async function actOk(eventId: string, checkerId: string, action: 'revoke' | 'restore', caller: Caller = org.owner) {
  const res = await act(eventId, checkerId, action, caller);
  expect(res.status, res.text).toBe(204);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.text).toBe('');
}

async function waitingOnLocks(): Promise<number> {
  const { rows } = await h.db.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
      WHERE datname = current_database() AND application_name = 'tickee-api' AND wait_event_type = 'Lock'`,
  );
  return rows[0]!.n;
}

/**
 * Gửi các request trong một transaction khác đang giữ khóa (chạy `statements` trước); commit khi cả `n` request đang chờ
 * khóa. Lỗi giữa chừng thì ROLLBACK và chờ các request xong trước khi trả kết nối về pool (không để lại khóa).
 */
async function whileHolding<T>(statements: [string, unknown[]][], n: number, send: () => Promise<T>[]): Promise<T[]> {
  const client: pg.PoolClient = await h.db.pool.connect();
  let pending: Promise<T[]> | undefined;
  try {
    await client.query('BEGIN');
    for (const statement of statements) await client.query(...statement);
    pending = Promise.all(send());
    await expect.poll(waitingOnLocks, { timeout: 15_000, interval: 50 }).toBe(n);
    await client.query('COMMIT');
    return await pending;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    await pending?.catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Người mua mới nhận một Vé 0đ của Sự kiện. */
async function issue(sale: SaleEvent): Promise<BuyerTicket> {
  const buyer = await signUp(h);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }]));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return parseOrder(res.body).tickets[0]!;
}

const scan = (eventId: string, caller: Caller, code: string) =>
  h.http.post(`/v1/checkin/events/${eventId}/scans`).set('cookie', caller.cookie).send({ code, scanId: randomUUID() });

const okOf = (ticket: BuyerTicket) => ({
  outcome: 'ok',
  holderName: buyerInput.name,
  seq: ticket.seq,
  count: ticket.count,
  ticketTypeName: TIER,
});

/** Bốn route CTV (`/v1/checkin/events/:eventId/…`): Sự kiện của Màn quét, quét, tra tay, check-in tay. */
const checkerRoutes = (eventId: string, ticket: BuyerTicket) =>
  [
    ['GET Sự kiện', (c: Caller) => h.http.get(`/v1/checkin/events/${eventId}`).set('cookie', c.cookie)],
    ['quét', (c: Caller) => scan(eventId, c, ticket.qr)],
    [
      'tra tay',
      (c: Caller) =>
        h.http.post(`/v1/checkin/events/${eventId}/lookups`).set('cookie', c.cookie).send({ query: '0912345678' }),
    ],
    [
      'check-in tay',
      (c: Caller) =>
        h.http
          .post(`/v1/checkin/events/${eventId}/tickets/${ticket.id}/check-in`)
          .set('cookie', c.cookie)
          .set(IDEMPOTENCY_KEY_HEADER, randomUUID()),
    ],
  ] as const;

/** Lời mời email: mốc thu hồi và mốc nhận. */
async function invitationState(id: string) {
  const { rows } = await h.db.pool.query<{ revoked_at: Date | null; accepted_at: Date | null }>(
    'SELECT revoked_at, accepted_at FROM event_invitations WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

/** Dòng audit `event_invitation.revoked` của một lời mời. */
async function invitationAudits(invitationId: string) {
  const { rows } = await h.db.pool.query<Record<string, unknown>>(
    `SELECT action, actor_user_id, organization_id FROM audit_events
      WHERE target_type = 'event_invitation' AND target_id = $1 AND action = 'event_invitation.revoked' ORDER BY id`,
    [invitationId],
  );
  return rows;
}

const acceptInvitation = (token: string, caller: Caller) =>
  h.http.post('/v1/event-invitations/accept').set('cookie', caller.cookie).send({ token });

const leave = (eventId: string, caller: Caller) =>
  h.http.post(`/v1${leaveEventApiPath(eventId)}`).set('cookie', caller.cookie);

async function permissionsOf(checkerId: string): Promise<string[]> {
  const { rows } = await h.db.pool.query<{ permissions: string[] }>('SELECT permissions FROM event_members WHERE id = $1', [
    checkerId,
  ]);
  return [...rows[0]!.permissions].sort();
}

const NO_LONGER = 'Bạn không còn quyền soát vé cho Sự kiện này.';
/** Câu của guard cho dòng `revoked` (`EVENT_ACCESS_REVOKED`, Story 10.1). */
const ACCESS_REVOKED = 'Bạn không còn quyền ở Sự kiện này.';

const CLOSE = {
  /** Đồng hồ DB đã qua `effective_end_at`. */
  time_ended: (eventId: string) =>
    h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = ${eventId}`),
  /** "Kết thúc" với mốc còn "tương lai" theo đồng hồ DB: vẫn là đã kết thúc. */
  ended_manually: (eventId: string) =>
    h.db.orm.execute(
      sql`UPDATE events SET ended_manually_at = now() + interval '5 seconds', effective_end_at = now() + interval '5 seconds'
          WHERE id = ${eventId}`,
    ),
} satisfies Record<string, (eventId: string) => Promise<unknown>>;

describe('GET /v1/orgs/:orgId/events/:eventId/checkers', () => {
  it('chưa có CTV → []; Owner và Thành viên có checkers.manage đọc được; no-store', async () => {
    const sale = await freeEvent();
    expect(await listOk(sale.event.id)).toEqual({ checkers: [] });
    expect(await listOk(sale.event.id, manager)).toEqual({ checkers: [] });
  });

  it('mọi CTV kể cả đã thu hồi, theo lúc nhận tăng dần (không đổi chỗ khi đổi trạng thái); tên đã trim, rỗng → null; tài khoản không còn → name/email null', async () => {
    const sale = await freeEvent();
    const first = await checkerOf(sale);
    const second = await checkerOf(sale);
    const third = await checkerOf(sale);
    await h.db.orm.execute(sql`UPDATE users SET name = '  Trần Thị Bình  ' WHERE id = ${second.userId}`);
    await h.db.orm.execute(sql`UPDATE users SET name = '   ' WHERE id = ${third.userId}`);
    // Số đăng nhập có trong danh sách (hiện thay email khi CTV không có email).
    const secondPhone = uniquePhone();
    await h.db.orm.execute(sql`UPDATE users SET phone = ${secondPhone} WHERE id = ${second.userId}`);
    // Tài khoản không còn: `event_members.user_id` không có FK tới `users`. Chèn sau cùng nên đứng cuối danh sách.
    const ghostId = randomUUID();
    await addEventMember(h, { eventId: sale.event.id, userId: ghostId, permissions: SCANNER, invitedVia: 'link' });
    const ids = [await checkerIdOf(sale, first), await checkerIdOf(sale, second), await checkerIdOf(sale, third)];
    // Thu hồi CTV đầu (thứ tự giữ nguyên).
    await actOk(sale.event.id, ids[0]!, 'revoke', manager);

    const { checkers } = await listOk(sale.event.id);
    // Dòng của `manager` (quyền ngoài bộ Soát vé) không thuộc danh sách CTV.
    const { rows } = await h.db.pool.query<{ id: string; created_at: Date; revoked_at: Date | null }>(
      'SELECT id, created_at, revoked_at FROM event_members WHERE event_id = $1 AND user_id <> $2 ORDER BY created_at, id',
      [sale.event.id, manager.userId],
    );
    expect(checkers.map((c) => c.id)).toEqual(rows.map((r) => r.id));
    expect(checkers.slice(0, 3).map((c) => c.id)).toEqual(ids);
    const active = (i: number, name: string | null, email: string | null, phone: string | null = null) => ({
      id: rows[i]!.id,
      name,
      email,
      phone,
      username: null,
      displayName: null,
      accountStatus: null,
      acceptedAt: toEventIso(rows[i]!.created_at),
      status: 'active',
      revokedAt: null,
      left: false,
      accessEndsAt: expect.any(String),
      expired: false,
    });
    expect(checkers).toEqual([
      {
        id: ids[0],
        name: null,
        email: first.email,
        phone: null,
        username: null,
        displayName: null,
        accountStatus: null,
        acceptedAt: toEventIso(rows[0]!.created_at),
        status: 'revoked',
        revokedAt: toEventIso(rows[0]!.revoked_at!),
        // Do người khác thu hồi: không phải tự rời.
        left: false,
        accessEndsAt: expect.any(String),
        expired: false,
      },
      active(1, 'Trần Thị Bình', second.email, secondPhone),
      active(2, null, third.email),
      active(3, null, null),
    ]);
  });

  it('chỉ CTV của đúng Sự kiện', async () => {
    const sale = await freeEvent();
    const other = await freeEvent();
    const mine = await checkerOf(sale);
    await checkerOf(other);
    const { checkers } = await listOk(sale.event.id);
    expect(checkers.map((c) => c.email)).toEqual([mine.email]);
  });

  it('Sự kiện của BTC khác, lạ, sai dạng → 403 NOT_A_MEMBER (guard); không lộ CTV', async () => {
    const foreign = await freeEvent(orgB);
    const foreignChecker = await checkerOf(foreign, orgB);
    for (const eventId of [foreign.event.id, randomUUID(), 'khong-phai-uuid']) {
      for (const caller of [org.owner, manager]) {
        const res = await list(eventId, caller);
        expect(res.status, eventId).toBe(403);
        expect(errorOf(res.body).code, eventId).toBe('NOT_A_MEMBER');
        expect(res.text).not.toContain(foreignChecker.email);
      }
    }
    // Owner A trên đường dẫn của BTC B → 403 NOT_A_MEMBER (guard).
    const cross = await list(foreign.event.id, org.owner, orgB.orgId);
    expect(cross.status).toBe(403);
    expect(errorOf(cross.body).code).toBe('NOT_A_MEMBER');
  });

  it('chỉ thành viên có tập quyền nằm trong bộ Soát vé: Thành viên manager hay có thêm quyền khác không có trong danh sách', async () => {
    const sale = await freeEvent();
    const ctv = await checkerOf(sale);
    // Tập quyền con của bộ Soát vé vẫn là người Soát vé.
    const scanOnly = await signUpEventMember(h, sale.event.id, [Permission.CHECKIN_SCAN]);
    const full = await signUpEventMember(h, sale.event.id, MANAGER);
    const mixed = await signUpEventMember(h, sale.event.id, [...SCANNER, Permission.ORDERS_VIEW]);
    for (const caller of [org.owner, manager, full]) {
      const { checkers } = await listOk(sale.event.id, caller);
      // Tài khoản Thành viên không có email thật (danh sách trả `null`): so theo id dòng.
      expect(checkers.map((c) => c.id)).toEqual([await checkerIdOf(sale, ctv), scanOnly.memberId]);
      expect(checkers.map((c) => c.id)).not.toContain(full.memberId);
      expect(checkers.map((c) => c.id)).not.toContain(mixed.memberId);
    }
  });
});

describe('POST …/checkers/:checkerId/revoke và …/restore', () => {
  it('Thành viên có checkers.manage thu hồi → 204; dòng revoked + người/lúc thu hồi; 1 audit; CTV quét, tra tay → 403 EVENT_ACCESS_REVOKED, nhận lại lời mời → 403 EVENT_ACCESS_REVOKED', async () => {
    const sale = await freeEvent();
    const ctv = await scannerOf(sale);
    // CTV tài khoản Tickee nhận link: nhận lại sau khi bị thu hồi vẫn gặp dòng `revoked` (luồng nhận đọc dòng thô).
    const linkCtv = await checkerOf(sale);
    const linkId = await checkerIdOf(sale, linkCtv);
    const id = await checkerIdOf(sale, ctv);
    const ticket = await issue(sale);

    await actOk(sale.event.id, id, 'revoke', manager);
    const row = await checkerRow(id);
    expect(row).toMatchObject({ status: 'revoked', revoked_by: manager.userId });
    expect(row.revoked_at).toBeInstanceOf(Date);
    expect(await audits(id)).toEqual([auditOf('event_member.revoked', manager, id)]);

    for (const [label, call] of checkerRoutes(sale.event.id, ticket)) {
      const res = await call(ctv);
      expect(res.status, label).toBe(403);
      expect(errorOf(res.body), label).toEqual({ code: 'EVENT_ACCESS_REVOKED', message: ACCESS_REVOKED, details: null });
    }
    await actOk(sale.event.id, linkId, 'revoke', manager);
    const again = await accept(await inviteToken(sale), linkCtv);
    expect(again.status).toBe(403);
    expect(errorOf(again.body)).toEqual({ code: 'EVENT_ACCESS_REVOKED', message: ACCESS_REVOKED, details: null });
  });

  it('thu hồi CTV có lời mời email đang chờ → lời mời đó bị thu hồi (audit event_invitation.revoked, actor là người bấm), link không dùng được; lời mời ở Sự kiện khác và của email khác giữ nguyên; khôi phục rồi nhận lời mời cũ → EVENT_INVITATION_INVALID, tập quyền vẫn chỉ Soát vé; thu hồi lặp không ghi gì thêm', async () => {
    const sale = await freeEvent();
    const other = await freeEvent();
    const ctv = await checkerOf(sale);
    const bystander = await checkerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    const invite = { orgId: org.orgId, owner: org.owner, permissions: MANAGER };
    // Email của lời mời lưu chữ thường; tài khoản test có email chữ thường.
    const pending = await inviteWithToken(h, { ...invite, eventId: sale.event.id, email: ctv.email });
    const elsewhere = await inviteWithToken(h, { ...invite, eventId: other.event.id, email: ctv.email });
    const ofBystander = await inviteWithToken(h, { ...invite, eventId: sale.event.id, email: bystander.email });

    await actOk(sale.event.id, id, 'revoke', manager);
    expect((await invitationState(pending.invitation.id)).revoked_at).toBeInstanceOf(Date);
    expect(await invitationAudits(pending.invitation.id)).toEqual([
      { action: 'event_invitation.revoked', actor_user_id: manager.userId, organization_id: org.orgId },
    ]);
    expect((await invitationState(elsewhere.invitation.id)).revoked_at).toBeNull();
    expect((await invitationState(ofBystander.invitation.id)).revoked_at).toBeNull();
    expect(await invitationAudits(elsewhere.invitation.id)).toEqual([]);
    expect(await invitationAudits(ofBystander.invitation.id)).toEqual([]);
    // Mở link lời mời: như link không dùng được.
    const preview = await h.http.post('/v1/event-invitations/preview').send({ token: pending.token });
    expect(errorOf(preview.body).code).toBe('EVENT_INVITATION_INVALID');

    // Thu hồi lặp: không audit thêm (thành viên lẫn lời mời).
    await actOk(sale.event.id, id, 'revoke', org.owner);
    expect(await audits(id)).toEqual([auditOf('event_member.revoked', manager, id)]);
    expect(await invitationAudits(pending.invitation.id)).toHaveLength(1);

    await actOk(sale.event.id, id, 'restore', manager);
    const accepted = await acceptInvitation(pending.token, ctv);
    expect(accepted.status, accepted.text).not.toBe(200);
    expect(errorOf(accepted.body).code).toBe('EVENT_INVITATION_INVALID');
    expect((await invitationState(pending.invitation.id)).accepted_at).toBeNull();
    expect(await checkerRow(id)).toMatchObject({ status: 'active' });
    expect(await permissionsOf(id)).toEqual([...SCANNER].sort());
  });

  it('thu hồi CTV không có email (chỉ số điện thoại) → 204; không lời mời nào đổi', async () => {
    const sale = await freeEvent();
    const phoneOnly = await signUpPhoneOnly(h);
    await accept(await inviteToken(sale), phoneOnly).expect(200);
    const id = await checkerIdOf(sale, phoneOnly);
    const stranger = await signUp(h);
    const pending = await inviteWithToken(h, {
      orgId: org.orgId,
      eventId: sale.event.id,
      owner: org.owner,
      email: stranger.email,
    });

    await actOk(sale.event.id, id, 'revoke', manager);
    expect(await checkerRow(id)).toMatchObject({ status: 'revoked', revoked_by: manager.userId });
    expect((await invitationState(pending.invitation.id)).revoked_at).toBeNull();
    const { rows } = await h.db.pool.query(
      `SELECT 1 FROM event_invitations WHERE event_id = $1 AND revoked_at IS NOT NULL`,
      [sale.event.id],
    );
    expect(rows).toEqual([]);
  });

  it('dòng tự rời: danh sách trả left; người có checkers.manage khôi phục → 403 FORBIDDEN_ROLE, dòng không đổi, không audit; Owner khôi phục → 204, dòng active, left false', async () => {
    const sale = await freeEvent();
    const leaver = await checkerOf(sale);
    const removed = await checkerOf(sale);
    const leaverId = await checkerIdOf(sale, leaver);
    const removedId = await checkerIdOf(sale, removed);
    await leave(sale.event.id, leaver).expect(204);
    await actOk(sale.event.id, removedId, 'revoke');
    const before = await checkerRow(leaverId);
    expect(before).toMatchObject({ status: 'revoked', revoked_by: leaver.userId });

    for (const caller of [org.owner, manager]) {
      const { checkers } = await listOk(sale.event.id, caller);
      expect(checkers.map((c) => ({ id: c.id, status: c.status, left: c.left }))).toEqual([
        { id: leaverId, status: 'revoked', left: true },
        { id: removedId, status: 'revoked', left: false },
      ]);
    }

    const denied = await act(sale.event.id, leaverId, 'restore', manager);
    expect(denied.status, denied.text).toBe(403);
    expect(errorOf(denied.body)).toMatchObject({
      code: 'FORBIDDEN_ROLE',
      message: 'Người này đã tự rời Sự kiện. Chỉ Owner khôi phục được.',
    });
    expect(denied.headers['cache-control']).toBe('no-store');
    expect(await checkerRow(leaverId)).toEqual(before);
    expect(await audits(leaverId)).toEqual([]);
    // Dòng do Owner thu hồi: người có `checkers.manage` vẫn khôi phục được (Story 10.3).
    await actOk(sale.event.id, removedId, 'restore', manager);

    await actOk(sale.event.id, leaverId, 'restore', org.owner);
    expect(await checkerRow(leaverId)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });
    expect(await audits(leaverId)).toEqual([auditOf('event_member.restored', org.owner, leaverId)]);
    expect((await listOk(sale.event.id, manager)).checkers.map((c) => c.left)).toEqual([false, false]);
    // Đã `active`: người có `checkers.manage` thu hồi lại được như thường.
    await actOk(sale.event.id, leaverId, 'revoke', manager);
  });

  it('dòng tự rời, người có checkers.manage khôi phục khi Sự kiện đã kết thúc hoặc đã hủy → 409 EVENT_ACCESS_WINDOW_CLOSED (Story 11.4; cửa sổ quyền xét trước luật tự rời, không phải 403); dòng không đổi', async () => {
    const sale = await freeEvent();
    const leaver = await checkerOf(sale);
    const id = await checkerIdOf(sale, leaver);
    await leave(sale.event.id, leaver).expect(204);
    const before = await checkerRow(id);

    await CLOSE.time_ended(sale.event.id);
    const ended = await act(sale.event.id, id, 'restore', manager);
    expect(ended.status, ended.text).toBe(409);
    expect(errorOf(ended.body).code).toBe('EVENT_ACCESS_WINDOW_CLOSED');

    // Vừa kết thúc vừa hủy: cùng một mã.
    await h.db.orm.execute(sql`UPDATE events SET status = 'cancelled' WHERE id = ${sale.event.id}`);
    const cancelled = await act(sale.event.id, id, 'restore', manager);
    expect(cancelled.status, cancelled.text).toBe(409);
    expect(errorOf(cancelled.body).code).toBe('EVENT_ACCESS_WINDOW_CLOSED');
    expect(await checkerRow(id)).toEqual(before);
    expect(await audits(id)).toEqual([]);
  });

  it('thu hồi lặp (kể cả hai người bấm cùng lúc) → 204, không thêm audit, revoked_by giữ người đầu', async () => {
    const sale = await freeEvent();
    const ctv = await checkerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    await actOk(sale.event.id, id, 'revoke', manager);
    const before = await checkerRow(id);
    await actOk(sale.event.id, id, 'revoke', org.owner);
    expect(await checkerRow(id)).toEqual(before);
    expect(await audits(id)).toEqual([auditOf('event_member.revoked', manager, id)]);

    const racer = await checkerOf(sale);
    const racerId = await checkerIdOf(sale, racer);
    const results = await Promise.all([
      act(sale.event.id, racerId, 'revoke', manager),
      act(sale.event.id, racerId, 'revoke', org.owner),
    ]);
    expect(results.map((r) => r.status)).toEqual([204, 204]);
    const trail = await audits(racerId);
    expect(trail).toHaveLength(1);
    expect((await checkerRow(racerId)).revoked_by).toBe(trail[0]!.actor_user_id);
  });

  it('thu hồi rồi khôi phục → CTV quét lại như CTV mới (không cần link mới); dòng active, revoked_* NULL; audit đủ revoked, restored; khôi phục lặp → 204 không audit', async () => {
    const sale = await freeEvent();
    const ctv = await scannerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    const ticket = await issue(sale);

    await actOk(sale.event.id, id, 'revoke');
    expect((await scan(sale.event.id, ctv, ticket.qr)).status).toBe(403);
    await actOk(sale.event.id, id, 'restore', manager);
    expect(await checkerRow(id)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });

    const res = await scan(sale.event.id, ctv, ticket.qr);
    expect(res.status, res.text).toBe(200);
    expect(ScanResult.parse(res.body)).toEqual(okOf(ticket));
    await h.http.get(`/v1/checkin/events/${sale.event.id}`).set('cookie', ctv.cookie).expect(200);

    await actOk(sale.event.id, id, 'restore');
    expect(await audits(id)).toEqual([
      auditOf('event_member.revoked', org.owner, id),
      auditOf('event_member.restored', manager, id),
    ]);
    expect((await listOk(sale.event.id)).checkers).toEqual([
      expect.objectContaining({ id, status: 'active', revokedAt: null }),
    ]);
  });

  it.each(Object.keys(CLOSE) as (keyof typeof CLOSE)[])(
    'Sự kiện đã kết thúc (%s): khôi phục → 409 EVENT_ACCESS_WINDOW_CLOSED (Story 11.4) không ghi gì; thu hồi vẫn được',
    async (state) => {
      const sale = await freeEvent();
      const revoked = await checkerOf(sale);
      const active = await checkerOf(sale);
      const revokedId = await checkerIdOf(sale, revoked);
      const activeId = await checkerIdOf(sale, active);
      await actOk(sale.event.id, revokedId, 'revoke');
      const before = await checkerRow(revokedId);
      await CLOSE[state](sale.event.id);

      for (const caller of [org.owner, manager]) {
        const res = await act(sale.event.id, revokedId, 'restore', caller);
        expect(res.status).toBe(409);
        expect(errorOf(res.body)).toMatchObject({
          code: 'EVENT_ACCESS_WINDOW_CLOSED',
          details: { permission: 'checkin.scan' },
        });
        expect(res.headers['cache-control']).toBe('no-store');
      }
      expect(await checkerRow(revokedId)).toEqual(before);
      expect(await audits(revokedId)).toEqual([auditOf('event_member.revoked', org.owner, revokedId)]);

      await actOk(sale.event.id, activeId, 'revoke', manager);
      expect(await checkerRow(activeId)).toMatchObject({ status: 'revoked', revoked_by: manager.userId });
      expect(await audits(activeId)).toEqual([auditOf('event_member.revoked', manager, activeId)]);
    },
  );

  it('khôi phục chờ khóa Sự kiện (FOR UPDATE) trong lúc BTC "Kết thúc" → đọc trạng thái đã commit: 409 EVENT_ACCESS_WINDOW_CLOSED, dòng vẫn revoked, không audit', async () => {
    const sale = await freeEvent();
    const ctv = await checkerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    await actOk(sale.event.id, id, 'revoke');
    const before = await checkerRow(id);
    // Như "Kết thúc": khóa dòng Sự kiện `FOR UPDATE`, đặt `ended_manually_at` = `effective_end_at` = `now()`.
    const [res] = await whileHolding(
      [
        ['SELECT id FROM events WHERE id = $1 FOR UPDATE', [sale.event.id]],
        ['UPDATE events SET ended_manually_at = now(), effective_end_at = now() WHERE id = $1', [sale.event.id]],
      ],
      1,
      () => [act(sale.event.id, id, 'restore').then((r) => r)],
    );
    expect(res!.status, res!.text).toBe(409);
    expect(errorOf(res!.body).code).toBe('EVENT_ACCESS_WINDOW_CLOSED');
    expect(await checkerRow(id)).toEqual(before);
    expect(before).toMatchObject({ status: 'revoked', revoked_by: org.owner.userId });
    expect(await audits(id)).toEqual([auditOf('event_member.revoked', org.owner, id)]);
  });

  it('checkerId của Sự kiện khác (cùng BTC), lạ, sai dạng → 404 NOT_FOUND; không ghi gì', async () => {
    const sale = await freeEvent();
    const other = await freeEvent();
    const otherCtv = await checkerOf(other);
    const otherId = await checkerIdOf(other, otherCtv);
    for (const action of ['revoke', 'restore'] as const) {
      for (const checkerId of [otherId, randomUUID(), 'khong-phai-uuid']) {
        const res = await act(sale.event.id, checkerId, action);
        expect(res.status, `${action} ${checkerId}`).toBe(404);
        expect(errorOf(res.body), `${action} ${checkerId}`).toEqual({
          code: 'NOT_FOUND',
          message: 'CTV này không còn trong Sự kiện.',
          details: null,
        });
      }
    }
    expect(await checkerRow(otherId)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });
    expect(await audits(otherId)).toEqual([]);
  });

  it('Sự kiện của BTC khác, lạ, sai dạng → 403 NOT_A_MEMBER (guard, kiểm trước checkerId); đường dẫn BTC khác → 403 NOT_A_MEMBER', async () => {
    const foreign = await freeEvent(orgB);
    const foreignCtv = await checkerOf(foreign, orgB);
    const foreignId = await checkerIdOf(foreign, foreignCtv);
    for (const action of ['revoke', 'restore'] as const) {
      for (const eventId of [foreign.event.id, randomUUID(), 'khong-phai-uuid']) {
        for (const checkerId of [foreignId, 'khong-phai-uuid']) {
          for (const caller of [org.owner, manager]) {
            const res = await act(eventId, checkerId, action, caller);
            expect(res.status, `${action} ${eventId} ${checkerId}`).toBe(403);
            expect(errorOf(res.body).code).toBe('NOT_A_MEMBER');
          }
        }
      }
      const cross = await act(foreign.event.id, foreignId, action, org.owner, orgB.orgId);
      expect(cross.status).toBe(403);
      expect(errorOf(cross.body).code).toBe('NOT_A_MEMBER');
    }
    expect(await checkerRow(foreignId)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });
  });

  it('CTV (chỉ có quyền Soát vé) gọi danh sách, thu hồi → 403 FORBIDDEN_ROLE (details.permission checkers.manage); người ngoài → 403 NOT_A_MEMBER', async () => {
    const sale = await freeEvent();
    const ctv = await scannerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    for (const res of [await list(sale.event.id, ctv), await act(sale.event.id, id, 'revoke', ctv)]) {
      expect(res.status).toBe(403);
      expect(errorOf(res.body)).toMatchObject({ code: 'FORBIDDEN_ROLE', details: { permission: 'checkers.manage' } });
    }
    const outsider = await signUp(h);
    for (const res of [await list(sale.event.id, outsider), await act(sale.event.id, id, 'revoke', outsider)]) {
      expect(res.status).toBe(403);
      expect(errorOf(res.body).code).toBe('NOT_A_MEMBER');
    }
    expect((await checkerRow(id)).status).toBe('active');
  });

  it('thành viên có quyền ngoài bộ Soát vé (manager, Soát vé + quyền khác): thu hồi/khôi phục id của họ → 409 EVENT_MEMBER_NOT_SCANNER (Story 11.3), dòng của chính người bấm → 403 FORBIDDEN_ROLE; không ghi gì, kể cả Owner bấm', async () => {
    const sale = await freeEvent();
    const full = await signUpEventMember(h, sale.event.id, MANAGER);
    const mixed = await signUpEventMember(h, sale.event.id, [...SCANNER, Permission.ORDERS_VIEW]);
    const revokedFull = await signUp(h);
    const revokedFullId = await addEventMember(h, {
      eventId: sale.event.id,
      userId: revokedFull.userId,
      permissions: MANAGER,
      status: 'revoked',
      revokedBy: org.owner.userId,
    });
    const managerId = await checkerIdOf(sale, manager);
    const before = new Map<string, CheckerDbRow>();
    for (const id of [full.memberId, mixed.memberId, revokedFullId, managerId]) before.set(id, await checkerRow(id));

    for (const action of ['revoke', 'restore'] as const) {
      for (const id of before.keys()) {
        for (const caller of [org.owner, manager, full]) {
          const res = await act(sale.event.id, id, action, caller);
          const own = (caller === full && id === full.memberId) || (caller === manager && id === managerId);
          expect(res.status, `${action} ${id}`).toBe(own ? 403 : 409);
          expect(errorOf(res.body).code, `${action} ${id}`).toBe(own ? 'FORBIDDEN_ROLE' : 'EVENT_MEMBER_NOT_SCANNER');
        }
      }
    }
    for (const [id, row] of before) {
      expect(await checkerRow(id)).toEqual(row);
      expect(await audits(id)).toEqual([]);
    }
    // Họ vẫn dùng được quyền của mình.
    await h.http.get(`/v1/checkin/events/${sale.event.id}`).set('cookie', full.cookie).expect(200);
    expect((await listOk(sale.event.id, manager)).checkers).toEqual([]);
  });

  it('Thành viên chỉ có checkers.manage: tạo link, xem danh sách, thu hồi và khôi phục người Soát vé; không quét được; Sự kiện khác cùng BTC → 403 NOT_A_MEMBER', async () => {
    const sale = await freeEvent();
    const other = await freeEvent();
    const only = await signUpEventMember(h, sale.event.id, [Permission.CHECKERS_MANAGE]);
    const otherCtv = await checkerOf(other);
    const otherId = await checkerIdOf(other, otherCtv);

    const createdInvite = await h.http
      .post(`/v1/orgs/${org.orgId}/events/${sale.event.id}/checker-invite`)
      .set('cookie', only.cookie)
      .expect(201);
    const ctv = await signUp(h);
    await accept(CreatedCheckerInvite.parse(createdInvite.body).token, ctv).expect(200);
    const id = await checkerIdOf(sale, ctv);
    expect((await listOk(sale.event.id, only)).checkers).toEqual([
      expect.objectContaining({ id, email: ctv.email, status: 'active', revokedAt: null }),
    ]);

    await actOk(sale.event.id, id, 'revoke', only);
    expect(await checkerRow(id)).toMatchObject({ status: 'revoked', revoked_by: only.userId });
    expect((await listOk(sale.event.id, only)).checkers).toEqual([expect.objectContaining({ id, status: 'revoked' })]);
    await actOk(sale.event.id, id, 'restore', only);
    expect(await checkerRow(id)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });
    expect(await audits(id)).toEqual([
      auditOf('event_member.revoked', only, id),
      auditOf('event_member.restored', only, id),
    ]);

    // Không có `checkin.scan`: Màn quét chặn.
    const scanScreen = await h.http.get(`/v1/checkin/events/${sale.event.id}`).set('cookie', only.cookie);
    expect(scanScreen.status).toBe(403);
    expect(errorOf(scanScreen.body)).toMatchObject({ code: 'FORBIDDEN_ROLE', details: { permission: 'checkin.scan' } });

    // Sự kiện khác cùng BTC: không có dòng nào ở đó.
    for (const res of [
      await list(other.event.id, only),
      await act(other.event.id, otherId, 'revoke', only),
    ]) {
      expect(res.status).toBe(403);
      expect(errorOf(res.body).code).toBe('NOT_A_MEMBER');
    }
    // CTV của Sự kiện khác qua đường dẫn Sự kiện của mình: như không tồn tại.
    const crossId = await act(sale.event.id, otherId, 'revoke', only);
    expect(crossId.status).toBe(404);
    expect(errorOf(crossId.body).code).toBe('NOT_FOUND');
    expect((await checkerRow(otherId)).status).toBe('active');
  });

  it('Thành viên chỉ có checkers.manage (Story 10.3, 11.3): đích có quyền ngoài bộ Soát vé → 409 EVENT_MEMBER_NOT_SCANNER, dòng của chính mình → 403 FORBIDDEN_ROLE, không ghi gì; danh sách không có họ, không có Owner', async () => {
    const sale = await freeEvent();
    const only = await signUpEventMember(h, sale.event.id, [Permission.CHECKERS_MANAGE]);
    const viewer = await signUpEventMember(h, sale.event.id, [Permission.ORDERS_VIEW]);
    const mixed = await signUpEventMember(h, sale.event.id, [...SCANNER, Permission.ORDERS_VIEW]);
    const ctv = await checkerOf(sale);

    for (const action of ['revoke', 'restore'] as const) {
      const unknown = await act(sale.event.id, randomUUID(), action, only);
      expect(unknown.status).toBe(404);
      for (const target of [viewer.memberId, mixed.memberId]) {
        const res = await act(sale.event.id, target, action, only);
        expect(res.status, `${action} ${target}`).toBe(409);
        expect(errorOf(res.body).code, `${action} ${target}`).toBe('EVENT_MEMBER_NOT_SCANNER');
      }
      const self = await act(sale.event.id, only.memberId, action, only);
      expect(self.status, action).toBe(403);
      expect(errorOf(self.body).code, action).toBe('FORBIDDEN_ROLE');
    }
    for (const id of [viewer.memberId, mixed.memberId, only.memberId]) {
      expect(await checkerRow(id)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });
      expect(await audits(id)).toEqual([]);
    }

    const { checkers } = await listOk(sale.event.id, only);
    expect(checkers.map((c) => c.email)).toEqual([ctv.email]);
    expect(checkers.map((c) => c.id)).toEqual([await checkerIdOf(sale, ctv)]);
    const hiddenIds = [viewer.memberId, mixed.memberId, only.memberId, await checkerIdOf(sale, manager)];
    for (const id of hiddenIds) expect(checkers.map((c) => c.id)).not.toContain(id);
    // Owner không có dòng `event_members`; so cả email và số điện thoại của người bị ẩn.
    const { rows: contacts } = await h.db.pool.query<{ email: string | null; phone: string | null }>(
      'SELECT email, phone FROM users WHERE id = ANY($1::uuid[])',
      [[viewer, mixed, only, manager, org.owner].map((u) => u.userId)],
    );
    expect(contacts).toHaveLength(5);
    const shown = checkers.flatMap((c) => [c.email, c.phone]).filter((v) => v !== null);
    for (const value of contacts.flatMap((c) => [c.email, c.phone])) {
      if (value !== null) expect(shown).not.toContain(value);
    }
  });

  it('Thành viên chỉ có checkers.manage (Story 10.3): route Thành viên của Story 10.2 (…/members*, …/invitations*) → 403 FORBIDDEN_ROLE, không ghi gì', async () => {
    const sale = await freeEvent();
    const only = await signUpEventMember(h, sale.event.id, [Permission.CHECKERS_MANAGE]);
    const ctv = await checkerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    const base = `/v1/orgs/${org.orgId}/events/${sale.event.id}`;
    const calls = [
      ['GET members', () => h.http.get(`${base}/members`)],
      ['PATCH member', () => h.http.patch(`${base}/members/${id}`).send({ permissions: MANAGER })],
      ['revoke member', () => h.http.post(`${base}/members/${id}/revoke`)],
      ['restore member', () => h.http.post(`${base}/members/${id}/restore`)],
      // Kể cả với chính mình: không ai tự sửa quyền.
      ['PATCH chính mình', () => h.http.patch(`${base}/members/${only.memberId}`).send({ permissions: MANAGER })],
      ['mời', () => h.http.post(`${base}/invitations`).send({ email: 'ai-do@example.com', permissions: SCANNER })],
      ['thu hồi lời mời', () => h.http.post(`${base}/invitations/${randomUUID()}/revoke`)],
    ] as const;
    for (const [label, call] of calls) {
      const res = await call().set('cookie', only.cookie);
      expect(res.status, label).toBe(403);
      expect(errorOf(res.body).code, label).toBe('FORBIDDEN_ROLE');
    }
    expect(await checkerRow(id)).toEqual({ status: 'active', revoked_by: null, revoked_at: null });
    const { rows } = await h.db.pool.query<{ permissions: string[] }>(
      'SELECT permissions FROM event_members WHERE id = ANY($1::uuid[]) ORDER BY id',
      [[id, only.memberId].sort()],
    );
    expect(rows.map((r) => r.permissions)).toEqual(
      [id, only.memberId].sort().map((m) => (m === id ? SCANNER : [Permission.CHECKERS_MANAGE])),
    );
    const invitations = await h.db.pool.query('SELECT id FROM event_invitations WHERE event_id = $1', [sale.event.id]);
    expect(invitations.rows).toEqual([]);
  });
});

describe('CHECK event_members_revoked_check', () => {
  it('active không mang revoked_*; revoked phải có cả revoked_at lẫn revoked_by', async () => {
    const sale = await freeEvent();
    const ctv = await checkerOf(sale);
    const id = await checkerIdOf(sale, ctv);
    const violation = { code: '23514', constraint: 'event_members_revoked_check' };
    const update = (set: string, params: unknown[] = []) =>
      h.db.pool.query(`UPDATE event_members SET ${set} WHERE id = $1`, [id, ...params]);
    await expect(update("status = 'revoked'")).rejects.toMatchObject(violation);
    await expect(update("status = 'revoked', revoked_at = now()")).rejects.toMatchObject(violation);
    await expect(update("status = 'revoked', revoked_by = $2", [org.owner.userId])).rejects.toMatchObject(violation);
    await expect(update('revoked_at = now()')).rejects.toMatchObject(violation);
    await expect(update('revoked_by = $2', [org.owner.userId])).rejects.toMatchObject(violation);
    await update("status = 'revoked', revoked_at = now(), revoked_by = $2", [org.owner.userId]);
    await expect(update("status = 'active'")).rejects.toMatchObject(violation);
    await expect(update('revoked_at = NULL')).rejects.toMatchObject(violation);
    await update("status = 'active', revoked_at = NULL, revoked_by = NULL");
    const insert = (status: string, revoked: boolean) =>
      h.db.pool.query(
        `INSERT INTO event_members (organization_id, event_id, user_id, permissions, status, invited_via, revoked_at, revoked_by)
         VALUES ($1, $2, $3, ARRAY['checkin.scan', 'checkin.lookup'], $4, 'link', ${revoked ? 'now()' : 'NULL'}, ${revoked ? '$5' : 'NULL'})`,
        revoked
          ? [org.orgId, sale.event.id, randomUUID(), status, org.owner.userId]
          : [org.orgId, sale.event.id, randomUUID(), status],
      );
    await expect(insert('active', true)).rejects.toMatchObject(violation);
    await expect(insert('revoked', false)).rejects.toMatchObject(violation);
  });
});

describe('hết quyền theo thời gian (AD-14): guard nhánh Sự kiện', () => {
  it.each(Object.keys(CLOSE) as (keyof typeof CLOSE)[])(
    'Sự kiện đã kết thúc (%s): CTV active và Thành viên manager → 403 EVENT_ENDED ở cả 4 route CTV, không ghi gì; Owner vẫn vào, quét ra invalid EVENT_ENDED; CTV bị thu hồi → EVENT_ACCESS_REVOKED',
    async (state) => {
      const sale = await freeEvent();
      const ctv = await scannerOf(sale);
      const revoked = await scannerOf(sale);
      await actOk(sale.event.id, await checkerIdOf(sale, revoked), 'revoke');
      // Thành viên bộ `manager`: quyền Soát vé của họ cũng hết theo Sự kiện (chỉ Owner không bị chặn theo thời gian).
      const full = await signUpEventMember(h, sale.event.id, MANAGER);
      const ticket = await issue(sale);
      await CLOSE[state](sale.event.id);

      for (const [label, call] of checkerRoutes(sale.event.id, ticket)) {
        for (const member of [ctv, full]) {
          const res = await call(member);
          expect(res.status, label).toBe(403);
          expect(errorOf(res.body), label).toEqual({ code: 'EVENT_ENDED', message: NO_LONGER, details: null });
          expect(res.text, label).not.toContain(sale.event.name);
        }
        const gone = await call(revoked);
        expect(gone.status, label).toBe(403);
        expect(errorOf(gone.body).code, label).toBe('EVENT_ACCESS_REVOKED');
      }
      const { rows } = await h.db.pool.query('SELECT checked_in_at FROM tickets WHERE id = $1', [ticket.id]);
      expect(rows).toEqual([{ checked_in_at: null }]);

      // Quyền khác của Thành viên manager không hết theo thời gian: vẫn xem được danh sách CTV.
      expect((await listOk(sale.event.id, full)).checkers).toHaveLength(2);

      await h.http.get(`/v1/checkin/events/${sale.event.id}`).set('cookie', org.owner.cookie).expect(200);
      const res = await scan(sale.event.id, org.owner, ticket.qr);
      expect(res.status, res.text).toBe(200);
      expect(res.body).toEqual({ outcome: 'invalid', reason: 'EVENT_ENDED' });
    },
  );

  it.each([
    ['đã kết thúc', (eventId: string) => CLOSE.time_ended(eventId), 'EVENT_ENDED'],
    [
      'đã hủy',
      (eventId: string) => h.db.orm.execute(sql`UPDATE events SET status = 'cancelled' WHERE id = ${eventId}`),
      'CHECKIN_EVENT_CANCELLED',
    ],
  ] as const)(
    'Thành viên manager ở Sự kiện %s (Story 10.3): quét, tra tay, check-in tay → 403 %s, Vé không đổi; GET Đơn và danh sách CTV vẫn 200',
    async (_label, close, code) => {
      const sale = await freeEvent();
      const full = await signUpEventMember(h, sale.event.id, MANAGER);
      const ticket = await issue(sale);
      const ordersPath = `/v1/orgs/${org.orgId}/events/${sale.event.id}/orders`;
      await h.http.get(ordersPath).set('cookie', full.cookie).expect(200);
      expect((await scan(sale.event.id, full, 'khong-phai-ma-qr')).status).toBe(200);

      await close(sale.event.id);
      for (const [label, call] of checkerRoutes(sale.event.id, ticket)) {
        const res = await call(full);
        expect(res.status, label).toBe(403);
        expect(errorOf(res.body).code, label).toBe(code);
      }
      const { rows } = await h.db.pool.query('SELECT checked_in_at FROM tickets WHERE id = $1', [ticket.id]);
      expect(rows).toEqual([{ checked_in_at: null }]);

      // Quyền khác không hết theo Sự kiện (sau Sự kiện vẫn cần xem Đơn).
      const orders = await h.http.get(ordersPath).set('cookie', full.cookie);
      expect(orders.status, orders.text).toBe(200);
      await listOk(sale.event.id, full);
    },
  );

  it('đọc lại ở mỗi request (không cache): mốc kết thúc lùi lại tương lai → CTV vào lại được', async () => {
    const sale = await freeEvent();
    const ctv = await scannerOf(sale);
    const path = `/v1/checkin/events/${sale.event.id}`;
    await h.http.get(path).set('cookie', ctv.cookie).expect(200);
    await CLOSE.time_ended(sale.event.id);
    expect(errorOf((await h.http.get(path).set('cookie', ctv.cookie)).body).code).toBe('EVENT_ENDED');
    await h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() + interval '1 day' WHERE id = ${sale.event.id}`);
    await h.http.get(path).set('cookie', ctv.cookie).expect(200);
  });
});
