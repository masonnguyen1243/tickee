import { randomUUID } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import {
  DASHBOARD_EVENT_PERMISSIONS,
  ErrorResponse,
  EVENT_PERMISSION_PRESETS,
  EventDetail,
  MembershipList,
  Permission,
  toEventIso,
  type EventPermission,
} from '@tickee/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Access,
  can,
  EventAccess,
  RequirePermission,
  type AccessContext,
  type EventAccessContext,
} from '../../src/platform/access/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, revokeEventMember, SCANNER, signUpMember } from '../support/event-members.js';

/*
 * Story 10.1: `PermissionGuard` theo Sự kiện (AD-26), từng dòng của I/O Matrix trong spec. BTC X (Owner `owner`) có Sự
 * kiện A và B; BTC Y (Owner `ownerY`) có Sự kiện C. Thành viên Sự kiện chèn bằng SQL (`addEventMember`).
 */

/** `AccessContext` dạng JSON (Map → object) để so trong test; `eventAccessEndsAt` (Story 11.4) chỉ có với người không phải Owner. */
const plain = (ctx: AccessContext) => ({
  ...ctx,
  eventPermissions: Object.fromEntries(ctx.eventPermissions),
  ...(ctx.eventAccessEndsAt
    ? { eventAccessEndsAt: Object.fromEntries([...ctx.eventAccessEndsAt].map(([id, at]) => [id, at.toISOString()])) }
    : {}),
});

/** Route có `:orgId` + `:eventId`, quyền cấp Sự kiện: trả cả hai ctx. */
@Controller('orgs/:orgId/events/:eventId/test-access')
class EventRouteTestController {
  @Get('orders')
  @RequirePermission(Permission.ORDERS_VIEW)
  orders(@Access() ctx: AccessContext, @EventAccess() event: EventAccessContext) {
    return { access: plain(ctx), event, canEdit: can(event, Permission.EVENT_EDIT) };
  }

  /** Đủ một trong hai quyền. */
  @Get('either')
  @RequirePermission([Permission.EVENT_EDIT, Permission.EVENT_LIFECYCLE])
  either(@EventAccess() event: EventAccessContext) {
    return event;
  }

  /** Quyền Soát vé hoặc quyền khác: người có quyền khác không bị chặn theo thời gian. */
  @Get('scan-or-orders')
  @RequirePermission([Permission.CHECKIN_SCAN, Permission.ORDERS_VIEW])
  scanOrOrders(@EventAccess() event: EventAccessContext) {
    return event;
  }

  /** Quyền cấp BTC trên route có `:eventId`: chỉ Owner. */
  @Get('owner-only')
  @RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)
  ownerOnly(@Access() ctx: AccessContext) {
    return plain(ctx);
  }
}

/** Route chỉ có `:orgId`: quyền cấp BTC và quyền cấp Sự kiện (danh sách gộp). */
@Controller('orgs/:orgId/test-access')
class OrganizationRouteTestController {
  @Get('owner-only')
  @RequirePermission(Permission.ORG_READ)
  ownerOnly(@Access() ctx: AccessContext) {
    return plain(ctx);
  }

  @Get('review')
  @RequirePermission(Permission.REVIEW_QUEUE_HANDLE)
  review(@Access() ctx: AccessContext) {
    return { ...plain(ctx), canHandle: can(ctx, Permission.REVIEW_QUEUE_HANDLE), canCreate: can(ctx, Permission.EVENTS_CREATE) };
  }

  @Get('dashboard')
  @RequirePermission(DASHBOARD_EVENT_PERMISSIONS)
  dashboard(@Access() ctx: AccessContext) {
    return plain(ctx);
  }

  /** Quyền Soát vé trên route gộp (Story 11.4: mã hết quyền theo trạng thái Sự kiện). */
  @Get('scan')
  @RequirePermission(Permission.CHECKIN_SCAN)
  scan(@Access() ctx: AccessContext) {
    return plain(ctx);
  }
}

/** Cấu hình sai: trộn hai nhóm quyền; quyền cấp BTC trên route không có `:orgId`. */
@Controller()
class MisconfiguredTestController {
  @Get('orgs/:orgId/test-access/mixed')
  @RequirePermission([Permission.ORG_READ, Permission.ORDERS_VIEW])
  mixed(): string {
    return 'không được tới đây';
  }

  @Get('checkin/events/:eventId/test-access/org-permission')
  @RequirePermission(Permission.MEMBERS_MANAGE)
  orgPermission(): string {
    return 'không được tới đây';
  }
}

const draft = {
  name: 'Đêm nhạc kiểm quyền 10.1',
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

type User = { cookie: string; userId: string };

let h: Harness;
let owner: User;
let ownerY: User;
let manager: User;
let scanner: User;
let viewer: User;
let revoked: User;
let outsider: User;
let orgX: string;
let orgY: string;
let eventA: string;
let eventB: string;
let eventC: string;

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const get = (path: string, user: User) => h.http.get(path).set('cookie', user.cookie);
const eventPath = (orgId: string, eventId: string, suffix: string) => `/v1/orgs/${orgId}/events/${eventId}${suffix}`;

async function createEvent(orgId: string, user: User, publish = false): Promise<string> {
  const events = `/v1/orgs/${orgId}/events`;
  const event = EventDetail.parse((await h.http.post(events).set('cookie', user.cookie).send(draft).expect(201)).body);
  if (publish) {
    await h.http
      .post(`${events}/${event.id}/ticket-types`)
      .set('cookie', user.cookie)
      .send({ name: 'Miễn phí', price: 0, capacity: 50 })
      .expect(201);
    await h.http.post(`${events}/${event.id}/publish`).set('cookie', user.cookie).expect(200);
  }
  return event.id;
}

/** Mã lỗi và câu của một response 403. */
async function forbidden(path: string, user: User) {
  const res = await get(path, user);
  expect(res.status, path).toBe(403);
  return errorOf(res.body);
}

beforeAll(async () => {
  h = await createHarness(
    {},
    { controllers: [EventRouteTestController, OrganizationRouteTestController, MisconfiguredTestController] },
  );
  [owner, ownerY, outsider] = [await signUp(h), await signUp(h), await signUp(h)];
  orgX = (await createOrg(h, owner, { name: 'BTC X' })).id;
  // Story 11.1: chỉ Tài khoản Thành viên có quyền qua `event_members`.
  [manager, scanner, viewer, revoked] = [
    await signUpMember(h, orgX),
    await signUpMember(h, orgX),
    await signUpMember(h, orgX),
    await signUpMember(h, orgX),
  ];
  orgY = (await createOrg(h, ownerY, { name: 'BTC Y' })).id;
  eventA = await createEvent(orgX, owner, true);
  eventB = await createEvent(orgX, owner, true);
  eventC = await createEvent(orgY, ownerY, true);
  await addEventMember(h, { eventId: eventA, userId: manager.userId, permissions: MANAGER });
  await addEventMember(h, { eventId: eventA, userId: scanner.userId, permissions: SCANNER, invitedVia: 'link' });
  await addEventMember(h, { eventId: eventA, userId: viewer.userId, permissions: [Permission.ORDERS_VIEW] });
  await addEventMember(h, { eventId: eventA, userId: revoked.userId, status: 'revoked', revokedBy: owner.userId });
});
afterAll(async () => {
  await h.close();
});

describe('route có :eventId, quyền cấp Sự kiện', () => {
  it('Owner qua mọi quyền; ctx isOwner, permissions là mọi quyền cấp Sự kiện, eventPermissions rỗng', async () => {
    const res = await get(eventPath(orgX, eventA, '/test-access/orders'), owner).expect(200);
    expect(res.body.event).toEqual({
      userId: owner.userId,
      organizationId: orgX,
      eventId: eventA,
      isOwner: true,
      permissions: [...EVENT_PERMISSION_PRESETS.manager],
      accessEndsAt: null,
    });
    expect(res.body.access).toEqual({ userId: owner.userId, organizationId: orgX, isOwner: true, eventPermissions: {} });
    expect(res.body.canEdit).toBe(true);
    await get(eventPath(orgX, eventA, '/test-access/either'), owner).expect(200);
    await get(`/v1/checkin/events/${eventA}`, owner).expect(200);
  });

  it('Thành viên đủ quyền qua; ctx mang đúng tập quyền của dòng ở đúng Sự kiện', async () => {
    const res = await get(eventPath(orgX, eventA, '/test-access/orders'), viewer).expect(200);
    expect(res.body.event).toEqual({
      userId: viewer.userId,
      organizationId: orgX,
      eventId: eventA,
      isOwner: false,
      permissions: ['orders.view'],
      // Story 11.1: mốc hết quyền của người không phải Owner = `effective_end_at` (Sự kiện chưa hủy).
      accessEndsAt: expect.any(String),
    });
    expect(res.body.access).toEqual({
      userId: viewer.userId,
      organizationId: orgX,
      isOwner: false,
      eventPermissions: { [eventA]: ['orders.view'] },
      // Story 11.4: mốc của Sự kiện cho `validUntil` của stream.
      eventAccessEndsAt: { [eventA]: res.body.event.accessEndsAt },
    });
    expect(res.body.canEdit).toBe(false);
    const managed = await get(eventPath(orgX, eventA, '/test-access/orders'), manager).expect(200);
    expect(managed.body.event.permissions).toEqual(MANAGER);
    expect(managed.body.canEdit).toBe(true);
  });

  it('thiếu quyền → 403 FORBIDDEN_ROLE kèm details.permission; mảng quyền: đủ một là qua, thiếu hết thì kèm anyOf', async () => {
    const error = await forbidden(eventPath(orgX, eventA, '/test-access/orders'), scanner);
    expect(error).toMatchObject({ code: 'FORBIDDEN_ROLE', details: { permission: 'orders.view' } });
    const either = await forbidden(eventPath(orgX, eventA, '/test-access/either'), viewer);
    expect(either).toMatchObject({
      code: 'FORBIDDEN_ROLE',
      details: { permission: 'event.edit', anyOf: ['event.edit', 'event.lifecycle'] },
    });
    await get(eventPath(orgX, eventA, '/test-access/either'), manager).expect(200);
    // Người chỉ xem Đơn gọi route Màn quét (`checkin.scan`).
    expect((await forbidden(`/v1/checkin/events/${eventA}`, viewer)).code).toBe('FORBIDDEN_ROLE');
  });

  it('dòng revoked → 403 EVENT_ACCESS_REVOKED, ở cả hai tiền tố', async () => {
    for (const path of [eventPath(orgX, eventA, '/test-access/orders'), `/v1/checkin/events/${eventA}`]) {
      expect((await forbidden(path, revoked)).code, path).toBe('EVENT_ACCESS_REVOKED');
    }
  });

  it('không có gì ở Sự kiện → 403 NOT_A_MEMBER, cùng một câu, không lộ Sự kiện có thật', async () => {
    const cases: [string, string, User][] = [
      ['Thành viên Sự kiện A gọi Sự kiện B cùng BTC', eventPath(orgX, eventB, '/test-access/orders'), manager],
      ['Thành viên Sự kiện A gọi Màn quét Sự kiện B', `/v1/checkin/events/${eventB}`, scanner],
      ['Owner BTC X, Sự kiện của BTC Y trên đường dẫn BTC X', eventPath(orgX, eventC, '/test-access/orders'), owner],
      ['Owner BTC Y, Sự kiện của mình trên đường dẫn BTC X', eventPath(orgX, eventC, '/test-access/orders'), ownerY],
      ['Owner BTC X, Sự kiện của BTC Y', eventPath(orgY, eventC, '/test-access/orders'), owner],
      ['Sự kiện không tồn tại', eventPath(orgX, randomUUID(), '/test-access/orders'), owner],
      ['eventId sai dạng', eventPath(orgX, 'khong-phai-uuid', '/test-access/orders'), owner],
      ['orgId sai dạng', eventPath('khong-phai-uuid', eventA, '/test-access/orders'), owner],
      ['người ngoài', eventPath(orgX, eventA, '/test-access/orders'), outsider],
      ['người ngoài, Màn quét', `/v1/checkin/events/${eventA}`, outsider],
      ['Màn quét, Sự kiện không tồn tại', `/v1/checkin/events/${randomUUID()}`, owner],
      ['Màn quét, eventId sai dạng', '/v1/checkin/events/khong-phai-uuid', owner],
    ];
    const messages = new Set<string>();
    for (const [label, path, user] of cases) {
      const res = await get(path, user);
      expect(res.status, label).toBe(403);
      const error = errorOf(res.body);
      expect(error.code, label).toBe('NOT_A_MEMBER');
      expect(res.text, label).not.toContain(draft.name);
      messages.add(error.message);
    }
    expect([...messages]).toHaveLength(1);
    // Story 11.1: Tài khoản Thành viên gọi đường dẫn của BTC khác bị `MemberAccountGuard` chặn trước.
    expect((await forbidden(eventPath(orgY, eventA, '/test-access/orders'), manager)).code).toBe('FORBIDDEN_ROLE');
  });

  it('eventId và orgId chữ hoa vẫn là cùng Sự kiện', async () => {
    const res = await get(eventPath(orgX.toUpperCase(), eventA.toUpperCase(), '/test-access/orders'), manager).expect(200);
    expect(res.body.event).toMatchObject({ organizationId: orgX, eventId: eventA });
  });
});

describe('route chỉ có :orgId', () => {
  it('quyền cấp BTC: Owner qua; Thành viên có dòng active → 403 FORBIDDEN_ROLE; người ngoài và dòng revoked → 403 NOT_A_MEMBER', async () => {
    const res = await get(`/v1/orgs/${orgX}/test-access/owner-only`, owner).expect(200);
    expect(res.body).toEqual({ userId: owner.userId, organizationId: orgX, isOwner: true, eventPermissions: {} });
    // Story 11.1: Tài khoản Thành viên (kể cả dòng revoked) bị `MemberAccountGuard` chặn ở route ngoài danh sách.
    for (const member of [manager, scanner, viewer, revoked]) {
      const error = await forbidden(`/v1/orgs/${orgX}/test-access/owner-only`, member);
      expect(error.code).toBe('FORBIDDEN_ROLE');
    }
    for (const stranger of [outsider, ownerY]) {
      expect((await forbidden(`/v1/orgs/${orgX}/test-access/owner-only`, stranger)).code).toBe('NOT_A_MEMBER');
    }
    // Route thật: `GET /v1/orgs/:orgId` (`org.read`).
    expect((await forbidden(`/v1/orgs/${orgX}`, manager)).code).toBe('FORBIDDEN_ROLE');
  });

  it('quyền cấp BTC trên route có :eventId (vd. …/events/:eventId/payout-account): Thành viên manager → 403 FORBIDDEN_ROLE', async () => {
    await get(eventPath(orgX, eventA, '/test-access/owner-only'), owner).expect(200);
    const error = await forbidden(eventPath(orgX, eventA, '/test-access/owner-only'), manager);
    expect(error.code).toBe('FORBIDDEN_ROLE');
    expect((await forbidden(eventPath(orgX, eventA, '/test-access/owner-only'), outsider)).code).toBe('NOT_A_MEMBER');
    // Route thật, trước khi đọc body.
    const real = await h.http.put(eventPath(orgX, eventA, '/payout-account')).set('cookie', manager.cookie).send({});
    expect(real.status).toBe(403);
    expect(errorOf(real.body).code).toBe('FORBIDDEN_ROLE');
  });

  it('quyền cấp Sự kiện (danh sách gộp): Thành viên có quyền ở ít nhất một Sự kiện qua, ctx mang tập quyền theo Sự kiện', async () => {
    // Thêm `manager` vào Sự kiện B với quyền khác: mỗi Sự kiện một tập quyền độc lập.
    await addEventMember(h, { eventId: eventB, userId: manager.userId, permissions: [Permission.ORDERS_VIEW] });
    try {
      const res = await get(`/v1/orgs/${orgX}/test-access/review`, manager).expect(200);
      expect(res.body).toEqual({
        userId: manager.userId,
        organizationId: orgX,
        isOwner: false,
        eventPermissions: { [eventA]: MANAGER, [eventB]: ['orders.view'] },
        eventAccessEndsAt: { [eventA]: expect.any(String), [eventB]: expect.any(String) },
        canHandle: true,
        canCreate: false,
      });
    } finally {
      await h.db.pool.query('DELETE FROM event_members WHERE event_id = $1 AND user_id = $2', [eventB, manager.userId]);
    }
    const ownerRes = await get(`/v1/orgs/${orgX}/test-access/review`, owner).expect(200);
    expect(ownerRes.body).toMatchObject({ isOwner: true, eventPermissions: {}, canHandle: true, canCreate: true });
  });

  it('danh sách gộp, không Sự kiện nào có quyền đó → 403 FORBIDDEN_ROLE; người ngoài → 403 NOT_A_MEMBER', async () => {
    for (const member of [scanner, viewer]) {
      const error = await forbidden(`/v1/orgs/${orgX}/test-access/review`, member);
      expect(error).toMatchObject({ code: 'FORBIDDEN_ROLE', details: { permission: 'review_queue.handle' } });
    }
    // Người chỉ Soát vé không có quyền dashboard nào; người xem Đơn có.
    expect((await forbidden(`/v1/orgs/${orgX}/test-access/dashboard`, scanner)).code).toBe('FORBIDDEN_ROLE');
    await get(`/v1/orgs/${orgX}/test-access/dashboard`, viewer).expect(200);
    for (const stranger of [outsider, revoked]) {
      expect((await forbidden(`/v1/orgs/${orgX}/test-access/review`, stranger)).code).toBe('NOT_A_MEMBER');
    }
    // Route thật: hàng Cần xử lý với người chỉ Soát vé.
    expect((await forbidden(`/v1/orgs/${orgX}/review-items`, scanner)).code).toBe('FORBIDDEN_ROLE');
  });

  it('BTC không tồn tại, orgId sai dạng → 403 NOT_A_MEMBER', async () => {
    for (const orgId of [randomUUID(), 'khong-phai-uuid', `${orgX}x`]) {
      for (const suffix of ['owner-only', 'review']) {
        expect((await forbidden(`/v1/orgs/${orgId}/test-access/${suffix}`, owner)).code, orgId).toBe('NOT_A_MEMBER');
        // Tài khoản Thành viên: `:orgId` khác BTC của tài khoản → `MemberAccountGuard` chặn trước (Story 11.1).
        expect((await forbidden(`/v1/orgs/${orgId}/test-access/${suffix}`, manager)).code, orgId).toBe('FORBIDDEN_ROLE');
      }
    }
  });
});

describe('quyền đọc lại ở mỗi request, không cache', () => {
  it('thu hồi và đổi quyền có hiệu lực ở request kế tiếp', async () => {
    const user = await signUpMember(h, orgX);
    const path = eventPath(orgX, eventA, '/test-access/orders');
    expect((await forbidden(path, user)).code).toBe('NOT_A_MEMBER');
    await addEventMember(h, { eventId: eventA, userId: user.userId, permissions: [Permission.ORDERS_VIEW] });
    await get(path, user).expect(200);
    await h.db.pool.query('UPDATE event_members SET permissions = $3::text[] WHERE event_id = $1 AND user_id = $2', [
      eventA,
      user.userId,
      [Permission.EVENT_EDIT],
    ]);
    expect((await forbidden(path, user)).code).toBe('FORBIDDEN_ROLE');
    await revokeEventMember(h, { eventId: eventA, userId: user.userId, revokedBy: owner.userId });
    expect((await forbidden(path, user)).code).toBe('EVENT_ACCESS_REVOKED');
  });
});

describe('quyền theo thời gian (AD-14)', () => {
  let ended: string;
  let cancelled: string;
  const members: Record<'scan' | 'orders' | 'both', User> = {} as never;

  beforeAll(async () => {
    ended = await createEvent(orgX, owner, true);
    cancelled = await createEvent(orgX, owner, true);
    members.scan = await signUpMember(h, orgX);
    members.orders = await signUpMember(h, orgX);
    members.both = await signUpMember(h, orgX);
    const sets: Record<'scan' | 'orders' | 'both', EventPermission[]> = {
      scan: SCANNER,
      orders: [Permission.ORDERS_VIEW],
      both: [...SCANNER, Permission.ORDERS_VIEW],
    };
    for (const eventId of [ended, cancelled]) {
      for (const key of ['scan', 'orders', 'both'] as const) {
        await addEventMember(h, { eventId, userId: members[key].userId, permissions: sets[key] });
      }
    }
    // Tự hết giờ: đồng hồ DB đã qua `effective_end_at`.
    await h.db.pool.query(`UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = $1`, [ended]);
    await h.http.post(eventPath(orgX, cancelled, '/cancel')).set('cookie', owner.cookie).expect(200);
  });

  it('Soát vé sau kết thúc → 403 EVENT_ENDED; Sự kiện hủy → 403 CHECKIN_EVENT_CANCELLED (quét và tra tay)', async () => {
    for (const [eventId, code] of [
      [ended, 'EVENT_ENDED'],
      [cancelled, 'CHECKIN_EVENT_CANCELLED'],
    ] as const) {
      for (const user of [members.scan, members.both]) {
        expect((await forbidden(`/v1/checkin/events/${eventId}`, user)).code).toBe(code);
        const scan = await h.http.post(`/v1/checkin/events/${eventId}/scans`).set('cookie', user.cookie).send({});
        expect(errorOf(scan.body).code).toBe(code);
        const lookup = await h.http.post(`/v1/checkin/events/${eventId}/lookups`).set('cookie', user.cookie).send({});
        expect(errorOf(lookup.body).code).toBe(code);
      }
    }
  });

  it('quyền khác sau kết thúc hay hủy vẫn qua, kể cả route nhận "Soát vé hoặc quyền khác"', async () => {
    for (const eventId of [ended, cancelled]) {
      for (const user of [members.orders, members.both]) {
        await get(eventPath(orgX, eventId, '/test-access/orders'), user).expect(200);
        await get(eventPath(orgX, eventId, '/test-access/scan-or-orders'), user).expect(200);
      }
      // Chỉ có quyền Soát vé: route nhận một trong hai quyền cũng hết theo Sự kiện.
      const error = await forbidden(eventPath(orgX, eventId, '/test-access/scan-or-orders'), members.scan);
      expect(error.code).toBe(eventId === ended ? 'EVENT_ENDED' : 'CHECKIN_EVENT_CANCELLED');
    }
  });

  it('route gộp cần Soát vé: quyền chỉ hết ở Sự kiện đã hủy → 403 CHECKIN_EVENT_CANCELLED; ở Sự kiện đã kết thúc → EVENT_ENDED', async () => {
    for (const [eventId, code] of [
      [cancelled, 'CHECKIN_EVENT_CANCELLED'],
      [ended, 'EVENT_ENDED'],
    ] as const) {
      const user = await signUpMember(h, orgX);
      await addEventMember(h, { eventId, userId: user.userId, permissions: SCANNER });
      expect((await forbidden(`/v1/orgs/${orgX}/test-access/scan`, user)).code, code).toBe(code);
    }
  });

  it('Owner qua cả khi Sự kiện đã hủy hay đã kết thúc; dòng revoked vẫn EVENT_ACCESS_REVOKED', async () => {
    for (const eventId of [ended, cancelled]) {
      await get(`/v1/checkin/events/${eventId}`, owner).expect(200);
      await get(eventPath(orgX, eventId, '/test-access/orders'), owner).expect(200);
    }
    await revokeEventMember(h, { eventId: ended, userId: members.scan.userId, revokedBy: owner.userId });
    expect((await forbidden(`/v1/checkin/events/${ended}`, members.scan)).code).toBe('EVENT_ACCESS_REVOKED');
  });
});

describe('cấu hình sai → 500, không lặng lẽ trả 403', () => {
  it('mảng quyền trộn hai nhóm; quyền cấp BTC trên route không có :orgId', async () => {
    for (const path of [
      `/v1/orgs/${orgX}/test-access/mixed`,
      `/v1/checkin/events/${eventA}/test-access/org-permission`,
    ]) {
      const res = await get(path, owner);
      expect(res.status, path).toBe(500);
      expect(errorOf(res.body).code, path).toBe('INTERNAL_ERROR');
    }
  });
});

describe('GET /v1/me/memberships', () => {
  it('Tài khoản Thành viên active ở hai Sự kiện của BTC: organizations rỗng, events hai dòng kèm đúng tập quyền; dòng revoked không có', async () => {
    const user = await signUpMember(h, orgX);
    const second = await createEvent(orgX, owner, true);
    const third = await createEvent(orgX, owner);
    await addEventMember(h, { eventId: eventA, userId: user.userId, permissions: MANAGER });
    await addEventMember(h, { eventId: second, userId: user.userId, permissions: SCANNER, invitedVia: 'link' });
    await addEventMember(h, { eventId: third, userId: user.userId, status: 'revoked', revokedBy: owner.userId });

    // Story 10.4: mỗi Sự kiện kèm trạng thái, `ended` (đồng hồ DB) và giờ bắt đầu.
    const state = { eventName: draft.name, status: 'published', ended: false, startsAt: '2099-11-16T12:00:00.000Z' };
    // Story 11.4: mốc hết Soát vé = `effective_end_at`, mốc hết quyền khác = +30 ngày.
    const { rows } = await h.db.pool.query<{ effective_end_at: Date }>('SELECT effective_end_at FROM events WHERE id = $1', [eventA]);
    const accessEndsAt = toEventIso(rows[0]!.effective_end_at);
    const graceEndsAt = toEventIso(new Date(rows[0]!.effective_end_at.getTime() + 30 * 24 * 60 * 60 * 1000));
    const windows = { accessEndsAt, graceEndsAt };
    const res = await get('/v1/me/memberships', user).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const list = MembershipList.parse(res.body);
    expect(list.organizations).toEqual([]);
    expect(list.events).toHaveLength(2);
    expect(list.events).toEqual(
      expect.arrayContaining([
        { eventId: eventA, ...state, ...windows, organizationId: orgX, organizationName: 'BTC X', permissions: MANAGER },
        { eventId: second, ...state, ...windows, organizationId: orgX, organizationName: 'BTC X', permissions: SCANNER },
      ]),
    );
  });

  it('Story 11.1 (Quyết định 1): Owner một BTC có dòng event_members ở BTC khác (tài khoản Tickee) → dòng đó không cho gì', async () => {
    const user = await signUp(h);
    const own = await createOrg(h, user, { name: 'BTC của tôi' });
    await addEventMember(h, { eventId: eventC, userId: user.userId, permissions: SCANNER, invitedVia: 'link' });
    expect(MembershipList.parse((await get('/v1/me/memberships', user).expect(200)).body)).toEqual({
      organizations: [{ organizationId: own.id, name: 'BTC của tôi', role: 'owner' }],
      events: [],
    });
    expect((await forbidden(`/v1/checkin/events/${eventC}`, user)).code).toBe('NOT_A_MEMBER');
  });

  it('Story 10.4: Sự kiện nháp, đã hủy và đã kết thúc trả đúng status và ended', async () => {
    const user = await signUpMember(h, orgX);
    const drafted = await createEvent(orgX, owner);
    const cancelledEvent = await createEvent(orgX, owner, true);
    const endedEvent = await createEvent(orgX, owner, true);
    await h.http.post(eventPath(orgX, cancelledEvent, '/cancel')).set('cookie', owner.cookie).expect(200);
    await h.db.pool.query(`UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = $1`, [endedEvent]);
    for (const eventId of [drafted, cancelledEvent, endedEvent]) {
      await addEventMember(h, { eventId, userId: user.userId, permissions: [Permission.ORDERS_VIEW] });
    }
    const { events } = MembershipList.parse((await get('/v1/me/memberships', user).expect(200)).body);
    expect(events.map(({ eventId, status, ended }) => ({ eventId, status, ended }))).toEqual([
      { eventId: drafted, status: 'draft', ended: false },
      { eventId: cancelledEvent, status: 'cancelled', ended: false },
      { eventId: endedEvent, status: 'published', ended: true },
    ]);
  });

  it('Owner không có dòng Sự kiện nào; người mới không có gì; chưa đăng nhập → 401', async () => {
    const ownerRes = await get('/v1/me/memberships', owner).expect(200);
    expect(ownerRes.body).toEqual({ organizations: [{ organizationId: orgX, name: 'BTC X', role: 'owner' }], events: [] });
    const fresh = await signUp(h);
    expect((await get('/v1/me/memberships', fresh).expect(200)).body).toEqual({ organizations: [], events: [] });
    await h.http.get('/v1/me/memberships').expect(401);
  });
});
