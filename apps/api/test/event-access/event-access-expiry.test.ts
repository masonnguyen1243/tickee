import { Controller, Get } from '@nestjs/common';
import {
  CheckerListItem,
  ErrorResponse,
  EventMemberList,
  MembershipList,
  Permission,
  REAUTH_HEADER,
  toEventIso,
} from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Access,
  EventAccess,
  RequirePermission,
  type AccessContext,
  type EventAccessContext,
} from '../../src/platform/access/index.js';
import { TEST_WEB_ORIGIN } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { listen, openSse, sleep, type SseClient } from '../platform/sse-client.js';
import { addEventMember, MANAGER, SCANNER } from '../support/event-members.js';
import { createMemberAccount, groupReauthToken, signInMemberAccount } from '../support/member-accounts.js';

/*
 * Story 11.4 (AD-14, AD-17, AD-26, AD-30): quyền của người không phải Owner hết theo cửa sổ của Sự kiện. `accessEndsAt` =
 * min(`effective_end_at`, `cancelled_at`); `checkin.*` hết từ `accessEndsAt`, quyền khác từ `accessEndsAt + 30 ngày`.
 * Mọi mốc giả lập bằng cách đặt cột Sự kiện so với `now()` của DB (không có đồng hồ inject): trước mốc, giữa ân hạn, sau ân
 * hạn, bị hủy, bị dời giờ kết thúc, "Kết thúc" sớm. Mỗi dòng của I/O Matrix trong spec một `it`.
 */

/** Route thử có `:eventId`: trả `EventAccessContext` (tập quyền còn hạn). */
@Controller('orgs/:orgId/events/:eventId/test-expiry')
class ExpiryTestController {
  @Get('orders')
  @RequirePermission(Permission.ORDERS_VIEW)
  orders(@EventAccess() event: EventAccessContext) {
    return event;
  }

  @Get('lifecycle')
  @RequirePermission(Permission.EVENT_LIFECYCLE)
  lifecycle(@EventAccess() event: EventAccessContext) {
    return event;
  }
}

/** Route thử chỉ có `:orgId` (danh sách gộp): trả các Sự kiện trong ctx. */
@Controller('orgs/:orgId/test-expiry')
class OrganizationExpiryTestController {
  @Get('orders')
  @RequirePermission(Permission.ORDERS_VIEW)
  orders(@Access() ctx: AccessContext) {
    return { events: Object.fromEntries(ctx.eventPermissions) };
  }
}

type User = { cookie: string; userId: string; username: string };

let h: Harness;
let http: Awaited<ReturnType<typeof listen>>;
let owner: Awaited<ReturnType<typeof signUp>>;
let orgId: string;
let grant: string;
const streams: SseClient[] = [];

const DAY_MS = 24 * 60 * 60 * 1000;
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const base = (eventId: string) => `/v1/orgs/${orgId}/events/${eventId}`;
const get = (path: string, user: { cookie: string }) => h.http.get(path).set('cookie', user.cookie);

beforeAll(async () => {
  h = await createHarness({}, { controllers: [ExpiryTestController, OrganizationExpiryTestController] });
  http = await listen(h.app);
  owner = await signUp(h);
  orgId = (await createOrg(h, owner, { name: 'BTC hết quyền' })).id;
  grant = await groupReauthToken(h, owner);
});
afterAll(async () => {
  for (const s of streams) s.close();
  await http.close();
  await h.close();
});

/** Tài khoản Thành viên đã đăng nhập, gán vào `eventId` với `permissions` (bằng SQL). */
async function member(eventId: string, permissions = MANAGER): Promise<User & { memberId: string }> {
  const account = await createMemberAccount(h, orgId);
  const cookie = await signInMemberAccount(h, account.username);
  const memberId = await addEventMember(h, { eventId, userId: account.userId, permissions });
  return { cookie, userId: account.userId, username: account.username, memberId };
}

/** Sự kiện đã kết thúc `daysAgo` ngày (giờ kết thúc thực tế = `now() - daysAgo ngày`, giờ bắt đầu, kết thúc trước đó). */
async function endedEvent(daysAgo: number): Promise<string> {
  const eventId = await createDraftEvent(h, orgId, owner);
  await setEnd(eventId, `now() - interval '${daysAgo} days'`);
  return eventId;
}

/**
 * Đặt `effective_end_at` (biểu thức SQL so với `now()`, không làm tròn: mốc SSE giữ nguyên biên); giờ bắt đầu, kết thúc theo sau
 * để CHECK còn đúng.
 */
async function setEnd(eventId: string, at: string): Promise<void> {
  const expression = `(${at})`;
  await h.db.pool.query(
    `UPDATE events SET effective_end_at = ${expression}, ends_at = ${expression} - interval '6 hours',
       starts_at = ${expression} - interval '9 hours' WHERE id = $1`,
    [eventId],
  );
}

async function eventEnd(eventId: string): Promise<Date> {
  const { rows } = await h.db.pool.query<{ end: Date }>(
    // Cắt về giây như giờ API trả (`toEventIso`).
    `SELECT date_trunc('second', LEAST(effective_end_at, COALESCE(cancelled_at, effective_end_at))) AS end
       FROM events WHERE id = $1`,
    [eventId],
  );
  return rows[0]!.end;
}

async function membershipsOf(user: { cookie: string }) {
  return MembershipList.parse((await get('/v1/me/memberships', user).expect(200)).body).events;
}

async function forbidden(path: string, user: { cookie: string }) {
  const res = await get(path, user);
  expect(res.status, `${path} ${res.text}`).toBe(403);
  return errorOf(res.body);
}

describe('guard và memberships theo cửa sổ của Sự kiện', () => {
  it('trước mốc: mọi quyền còn; memberships có accessEndsAt = giờ kết thúc thực tế, graceEndsAt = +30 ngày', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const manager = await member(eventId);
    const res = await get(`${base(eventId)}/test-expiry/orders`, manager).expect(200);
    expect(res.body.permissions).toEqual(MANAGER);
    await get(`/v1/checkin/events/${eventId}`, manager).expect(200);
    const end = await eventEnd(eventId);
    expect(await membershipsOf(manager)).toEqual([
      expect.objectContaining({
        eventId,
        permissions: MANAGER,
        accessEndsAt: toEventIso(end),
        graceEndsAt: toEventIso(new Date(end.getTime() + 30 * DAY_MS)),
      }),
    ]);
  });

  it('giữa ân hạn (kết thúc 1 ngày): orders.view, event.edit còn; checkin.* hết → quét 403 EVENT_ENDED; context và memberships không còn checkin.*', async () => {
    const eventId = await endedEvent(1);
    const manager = await member(eventId);
    const res = await get(`${base(eventId)}/test-expiry/orders`, manager).expect(200);
    const withoutScan = MANAGER.filter((p) => !SCANNER.includes(p));
    expect(res.body.permissions).toEqual(withoutScan);
    expect((await forbidden(`/v1/checkin/events/${eventId}`, manager)).code).toBe('EVENT_ENDED');
    const scan = await h.http.post(`/v1/checkin/events/${eventId}/scans`).set('cookie', manager.cookie).send({});
    expect(errorOf(scan.body).code).toBe('EVENT_ENDED');
    const [membership] = await membershipsOf(manager);
    expect(membership).toMatchObject({ eventId, ended: true, permissions: withoutScan });
    // Route thật cần `orders.view` vẫn qua.
    await get(`${base(eventId)}/overview`, manager).expect(200);
  });

  it('sau ân hạn (kết thúc 31 ngày): route cần orders.view → 403 EVENT_ACCESS_EXPIRED details.permission; Sự kiện biến khỏi memberships và danh sách gộp', async () => {
    const eventId = await endedEvent(31);
    const live = await createDraftEvent(h, orgId, owner);
    const manager = await member(eventId);
    await addEventMember(h, { eventId: live, userId: manager.userId, permissions: [Permission.ORDERS_VIEW] });
    const error = await forbidden(`${base(eventId)}/overview`, manager);
    expect(error).toMatchObject({ code: 'EVENT_ACCESS_EXPIRED', details: { permission: 'orders.view' } });
    expect((await forbidden(`${base(eventId)}/test-expiry/lifecycle`, manager)).details).toEqual({
      permission: 'event.lifecycle',
    });
    // Soát vé vẫn trả mã cũ.
    expect((await forbidden(`/v1/checkin/events/${eventId}`, manager)).code).toBe('EVENT_ENDED');
    expect((await membershipsOf(manager)).map((m) => m.eventId)).toEqual([live]);
    const org = await get(`/v1/orgs/${orgId}/test-expiry/orders`, manager).expect(200);
    expect(org.body.events).toEqual({ [live]: ['orders.view'] });
  });

  it('sau ân hạn ở mọi Sự kiện: route gộp cần quyền đã hết → 403 EVENT_ACCESS_EXPIRED; người chưa từng có quyền đó vẫn FORBIDDEN_ROLE', async () => {
    const eventId = await endedEvent(31);
    const viewer = await member(eventId, [Permission.ORDERS_VIEW]);
    expect(await forbidden(`/v1/orgs/${orgId}/test-expiry/orders`, viewer)).toMatchObject({
      code: 'EVENT_ACCESS_EXPIRED',
      details: { permission: 'orders.view' },
    });
    expect(await forbidden(`${base(eventId)}/test-expiry/lifecycle`, viewer)).toMatchObject({ code: 'FORBIDDEN_ROLE' });
  });

  it('bị hủy: mốc = cancelled_at (sớm hơn giờ kết thúc); quét → 403 CHECKIN_EVENT_CANCELLED; hủy 31 ngày → EVENT_ACCESS_EXPIRED', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const manager = await member(eventId);
    await h.db.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() - interval '1 day' WHERE id = $1`, [
      eventId,
    ]);
    expect((await forbidden(`/v1/checkin/events/${eventId}`, manager)).code).toBe('CHECKIN_EVENT_CANCELLED');
    await get(`${base(eventId)}/test-expiry/orders`, manager).expect(200);
    const { rows } = await h.db.pool.query<{ cancelled_at: Date }>('SELECT cancelled_at FROM events WHERE id = $1', [eventId]);
    const [membership] = await membershipsOf(manager);
    expect(membership!.accessEndsAt).toBe(toEventIso(rows[0]!.cancelled_at));

    await h.db.pool.query(`UPDATE events SET cancelled_at = now() - interval '31 days' WHERE id = $1`, [eventId]);
    expect((await forbidden(`${base(eventId)}/test-expiry/orders`, manager)).code).toBe('EVENT_ACCESS_EXPIRED');
    expect((await forbidden(`/v1/checkin/events/${eventId}`, manager)).code).toBe('CHECKIN_EVENT_CANCELLED');
    expect(await membershipsOf(manager)).toEqual([]);
  });

  it('dời giờ kết thúc: Owner đổi endsAt muộn hơn → quyền đã hết có lại ở request kế tiếp', async () => {
    const eventId = await endedEvent(31);
    const manager = await member(eventId);
    expect((await forbidden(`${base(eventId)}/test-expiry/orders`, manager)).code).toBe('EVENT_ACCESS_EXPIRED');
    const detail = (await get(base(eventId), owner).expect(200)).body as { name: string; refundPolicy: string };
    await h.http
      .patch(base(eventId))
      .set('cookie', owner.cookie)
      .send({
        name: detail.name,
        startsAt: '2099-12-01T19:00:00+07:00',
        endsAt: '2099-12-01T22:00:00+07:00',
        refundPolicy: detail.refundPolicy,
      })
      .expect(200);
    const res = await get(`${base(eventId)}/test-expiry/orders`, manager).expect(200);
    expect(res.body.permissions).toEqual(MANAGER);
    await get(`/v1/checkin/events/${eventId}`, manager).expect(200);
  });

  it('"Kết thúc" sớm: mốc = lúc bấm (effective_end_at = ended_manually_at); Soát vé hết ngay, quyền khác còn', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const scanner = await member(eventId, SCANNER);
    const viewer = await member(eventId, [Permission.ORDERS_VIEW]);
    await h.db.pool.query(
      `UPDATE events SET status = 'published', starts_at = now() - interval '1 hour' WHERE id = $1`,
      [eventId],
    );
    await h.http.post(`${base(eventId)}/end`).set('cookie', owner.cookie).expect(200);
    const { rows } = await h.db.pool.query<{ ended_manually_at: Date }>(
      'SELECT ended_manually_at FROM events WHERE id = $1',
      [eventId],
    );
    expect((await forbidden(`/v1/checkin/events/${eventId}`, scanner)).code).toBe('EVENT_ENDED');
    expect(await membershipsOf(scanner)).toEqual([]);
    const [membership] = await membershipsOf(viewer);
    expect(membership!.accessEndsAt).toBe(toEventIso(rows[0]!.ended_manually_at));
    await get(`${base(eventId)}/test-expiry/orders`, viewer).expect(200);
  });

  it('Owner: Sự kiện kết thúc từ lâu vẫn mọi quyền, accessEndsAt null', async () => {
    const eventId = await endedEvent(400);
    const res = await get(`${base(eventId)}/test-expiry/orders`, owner).expect(200);
    expect(res.body).toMatchObject({ isOwner: true, accessEndsAt: null });
    await get(`/v1/checkin/events/${eventId}`, owner).expect(200);
    await get(`${base(eventId)}/overview`, owner).expect(200);
  });
});

describe('khóa giờ sau mốc kết thúc', () => {
  const input = (detail: { name: string; startsAt: string; endsAt: string; refundPolicy: string }, patch = {}) => ({
    name: detail.name,
    startsAt: detail.startsAt,
    endsAt: detail.endsAt,
    refundPolicy: detail.refundPolicy,
    ...patch,
  });

  it('Thành viên có event.edit đổi startsAt/endsAt sau mốc kết thúc → 403 FORBIDDEN_ROLE reason event_ended_time_locked, không ghi; đổi tên vẫn ghi; Owner đổi giờ được', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    // Giờ cắt về giây như API trả: gửi lại nguyên giờ thì không tính là đổi giờ.
    await setEnd(eventId, `date_trunc('second', now() - interval '1 day')`);
    const manager = await member(eventId);
    const detail = (await get(base(eventId), owner).expect(200)).body as {
      name: string;
      startsAt: string;
      endsAt: string;
      refundPolicy: string;
    };
    const later = new Date(Date.parse(detail.endsAt) + 60 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const locked = await h.http.patch(base(eventId)).set('cookie', manager.cookie).send(input(detail, { endsAt: later }));
    expect(locked.status, locked.text).toBe(403);
    expect(errorOf(locked.body)).toMatchObject({
      code: 'FORBIDDEN_ROLE',
      details: { reason: 'event_ended_time_locked' },
    });
    const { rows } = await h.db.pool.query<{ ends_at: Date }>('SELECT ends_at FROM events WHERE id = $1', [eventId]);
    expect(rows[0]!.ends_at.toISOString()).toBe(new Date(detail.endsAt).toISOString());

    const renamed = await h.http
      .patch(base(eventId))
      .set('cookie', manager.cookie)
      .send(input(detail, { name: 'Tên mới trong ân hạn' }));
    expect(renamed.status, renamed.text).toBe(200);
    expect(renamed.body.name).toBe('Tên mới trong ân hạn');

    const ownerEdit = await h.http
      .patch(base(eventId))
      .set('cookie', owner.cookie)
      .send(input(detail, { name: 'Tên mới trong ân hạn', endsAt: later }));
    expect(ownerEdit.status, ownerEdit.text).toBe(200);
  });

  it('trước mốc kết thúc Thành viên đổi giờ được', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const manager = await member(eventId);
    const detail = (await get(base(eventId), owner).expect(200)).body as {
      name: string;
      startsAt: string;
      endsAt: string;
      refundPolicy: string;
    };
    const res = await h.http
      .patch(base(eventId))
      .set('cookie', manager.cookie)
      .send(input(detail, { endsAt: '2099-11-16T23:00:00+07:00' }));
    expect(res.status, res.text).toBe(200);
  });
});

describe('không mở lại quyền đã hết (409 EVENT_ACCESS_WINDOW_CLOSED)', () => {
  const assign = (eventId: string, username: string, permissions: unknown) =>
    h.http
      .post(`${base(eventId)}/members`)
      .set('cookie', owner.cookie)
      .set(REAUTH_HEADER, grant)
      .send({ username, permissions });

  it('gán bộ Soát vé sau mốc kết thúc (route Owner và route CTV) → 409 checkin.scan; gán orders.view trong ân hạn được; sau ân hạn → 409', async () => {
    const eventId = await endedEvent(1);
    const scanner = await createMemberAccount(h, orgId);
    const owned = await assign(eventId, scanner.username, SCANNER);
    expect(owned.status, owned.text).toBe(409);
    expect(errorOf(owned.body)).toMatchObject({ code: 'EVENT_ACCESS_WINDOW_CLOSED', details: { permission: 'checkin.scan' } });
    const ctv = await h.http.post(`${base(eventId)}/checkers`).set('cookie', owner.cookie).send({ username: scanner.username });
    expect(ctv.status).toBe(409);
    expect(errorOf(ctv.body)).toMatchObject({ code: 'EVENT_ACCESS_WINDOW_CLOSED', details: { permission: 'checkin.scan' } });
    // Bộ manager có Soát vé: cũng bị chặn.
    expect(errorOf((await assign(eventId, scanner.username, MANAGER)).body).code).toBe('EVENT_ACCESS_WINDOW_CLOSED');
    expect((await assign(eventId, scanner.username, [Permission.ORDERS_VIEW])).status).toBe(201);

    const late = await endedEvent(31);
    const res = await assign(late, scanner.username, [Permission.ORDERS_VIEW]);
    expect(res.status).toBe(409);
    expect(errorOf(res.body)).toMatchObject({ code: 'EVENT_ACCESS_WINDOW_CLOSED', details: { permission: 'orders.view' } });
  });

  it('khôi phục dòng có quyền đã hết (Owner, CTV) → 409, dòng vẫn revoked; thu hồi luôn được', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const scanner = await member(eventId, SCANNER);
    const viewer = await member(eventId, [Permission.ORDERS_VIEW]);
    for (const row of [scanner, viewer]) {
      await h.http.post(`${base(eventId)}/members/${row.memberId}/revoke`).set('cookie', owner.cookie).expect(204);
    }
    await setEnd(eventId, `now() - interval '1 day'`);
    const restore = await h.http.post(`${base(eventId)}/members/${scanner.memberId}/restore`).set('cookie', owner.cookie);
    expect(errorOf(restore.body)).toMatchObject({ code: 'EVENT_ACCESS_WINDOW_CLOSED', details: { permission: 'checkin.scan' } });
    const ctv = await h.http.post(`${base(eventId)}/checkers/${scanner.memberId}/restore`).set('cookie', owner.cookie);
    expect(ctv.status).toBe(409);
    expect(errorOf(ctv.body).code).toBe('EVENT_ACCESS_WINDOW_CLOSED');
    // Trong ân hạn: dòng chỉ có quyền khác khôi phục được.
    await h.http.post(`${base(eventId)}/members/${viewer.memberId}/restore`).set('cookie', owner.cookie).expect(204);
    await h.http.post(`${base(eventId)}/members/${viewer.memberId}/revoke`).set('cookie', owner.cookie).expect(204);
    await setEnd(eventId, `now() - interval '31 days'`);
    const late = await h.http.post(`${base(eventId)}/members/${viewer.memberId}/restore`).set('cookie', owner.cookie);
    expect(errorOf(late.body)).toMatchObject({ code: 'EVENT_ACCESS_WINDOW_CLOSED', details: { permission: 'orders.view' } });
    const { rows } = await h.db.pool.query<{ status: string }>('SELECT status FROM event_members WHERE id = ANY($1)', [
      [scanner.memberId, viewer.memberId],
    ]);
    expect(rows.map((r) => r.status)).toEqual(['revoked', 'revoked']);
  });

  it('PATCH thêm quyền đã hết → 409 (không cần grant); bỏ bớt quyền luôn được', async () => {
    const eventId = await endedEvent(1);
    const viewer = await member(eventId, [Permission.ORDERS_VIEW, Permission.EVENT_EDIT]);
    const patch = (permissions: unknown, token: string | null) => {
      const req = h.http.patch(`${base(eventId)}/members/${viewer.memberId}`).set('cookie', owner.cookie);
      if (token) req.set(REAUTH_HEADER, token);
      return req.send({ permissions });
    };
    const added = await patch([Permission.ORDERS_VIEW, Permission.EVENT_EDIT, ...SCANNER], null);
    expect(added.status).toBe(409);
    expect(errorOf(added.body)).toMatchObject({ code: 'EVENT_ACCESS_WINDOW_CLOSED', details: { permission: 'checkin.scan' } });
    await patch([Permission.ORDERS_VIEW], grant).expect(204);
  });
});

describe('danh sách: accessEndsAt và expired', () => {
  it('tab Thành viên, tab Check-in, bảng theo Sự kiện, trang Tài khoản Thành viên dùng cùng cửa sổ', async () => {
    const eventId = await endedEvent(1);
    const scanner = await member(eventId, SCANNER);
    const viewer = await member(eventId, [Permission.ORDERS_VIEW]);
    const end = await eventEnd(eventId);
    const grace = new Date(end.getTime() + 30 * DAY_MS);

    const list = EventMemberList.parse((await get(`${base(eventId)}/members`, owner).expect(200)).body);
    const byId = new Map(list.members.map((m) => [m.id, m]));
    expect(byId.get(scanner.memberId)).toMatchObject({ expired: true });
    expect(new Date(byId.get(scanner.memberId)!.accessEndsAt!).getTime()).toBe(end.getTime());
    expect(byId.get(viewer.memberId)).toMatchObject({ expired: false });
    expect(new Date(byId.get(viewer.memberId)!.accessEndsAt!).getTime()).toBe(grace.getTime());

    const checkers = (await get(`${base(eventId)}/checkers`, owner).expect(200)).body.checkers.map((c: unknown) =>
      CheckerListItem.parse(c),
    );
    expect(checkers).toEqual([expect.objectContaining({ id: scanner.memberId, expired: true })]);

    const board = (await get(`/v1/orgs/${orgId}/event-members`, owner).expect(200)).body as {
      events: { eventId: string; members: { id: string; expired: boolean }[] }[];
    };
    const group = board.events.find((e) => e.eventId === eventId)!;
    expect(group.members.map((m) => [m.id, m.expired])).toEqual([
      [scanner.memberId, true],
      [viewer.memberId, false],
    ]);

    const accounts = (await get(`/v1/orgs/${orgId}/member-accounts`, owner).expect(200)).body as {
      accounts: { id: string; events: { id: string; expired: boolean }[] }[];
    };
    const eventsOf = (userId: string) => accounts.accounts.find((a) => a.id === userId)!.events;
    expect(eventsOf(scanner.userId)).toEqual([expect.objectContaining({ id: eventId, expired: true })]);
    expect(eventsOf(viewer.userId)).toEqual([expect.objectContaining({ id: eventId, expired: false })]);
  });
});

// overview/live: ca của bộ cách ly (`test/organizer/isolation.test.ts`).
describe('stream SSE đóng ở validUntil (lượt cách ly)', () => {
  async function open(path: string, cookie: string): Promise<SseClient> {
    const s = await openSse(http.baseUrl, path, { origin: TEST_WEB_ORIGIN, cookie });
    streams.push(s);
    return s;
  }

  it('/orgs/:orgId/live của Thành viên đóng khi quyền dashboard cuối cùng hết; mở lại → 403', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const viewer = await member(eventId, [Permission.ORDERS_VIEW]);
    await setEnd(eventId, `now() - interval '30 days' + interval '3 seconds'`);
    const s = await open(`/v1/orgs/${orgId}/live`, viewer.cookie);
    expect(s.status).toBe(200);
    await Promise.race([s.ended, sleep(8_000)]);
    expect(s.isEnded()).toBe(true);
    const again = await open(`/v1/orgs/${orgId}/live`, viewer.cookie);
    await again.ended;
    expect(again.status).toBe(403);
    expect(errorOf(JSON.parse(again.text())).code).toBe('EVENT_ACCESS_EXPIRED');
  });

  it('stream Màn quét đóng ở accessEndsAt (Soát vé), không đợi ân hạn', async () => {
    const eventId = await createDraftEvent(h, orgId, owner);
    const manager = await member(eventId);
    await setEnd(eventId, `now() + interval '3 seconds'`);
    const s = await open(`/v1/checkin/events/${eventId}/live`, manager.cookie);
    expect(s.status).toBe(200);
    await Promise.race([s.ended, sleep(8_000)]);
    expect(s.isEnded()).toBe(true);
  });
});
