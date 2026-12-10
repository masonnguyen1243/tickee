import { randomUUID } from 'node:crypto';
import { Controller, Get, Module } from '@nestjs/common';
import { CheckinEvent, CreatedCheckerInvite, ErrorResponse, EventDetail, Permission } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CheckinModule } from '../../src/modules/checkin/index.js';
import {
  Access,
  EventAccess,
  RequirePermission,
  type AccessContext,
  type EventAccessContext,
} from '../../src/platform/access/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { EventsTestController, plainAccess } from '../organizer/test-controllers.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, revokeEventMember, SCANNER, signUpMember } from '../support/event-members.js';

/*
 * Story 5.2-a: nhánh Sự kiện của `PermissionGuard` (route CTV `/v1/checkin/events/:eventId/…`, AD-26) và
 * `GET /v1/checkin/events/:eventId`. BTC A có hai Sự kiện (A1, A2), BTC B có B1; CTV nhận lời mời của A1 (dòng
 * `event_members` bộ Soát vé); `manager` là Thành viên Sự kiện bộ `manager` của A1 và A2 (Story 10.1, chèn bằng
 * `addEventMember`). Thu hồi đặt bằng SQL.
 */

/** Route CTV cần `checkin.lookup` (trong bộ Soát vé): trả lại ctx. */
@Controller('checkin/events/:eventId/test-lookup')
class LookupTestController {
  @Get()
  @RequirePermission(Permission.CHECKIN_LOOKUP)
  get(@EventAccess() ctx: EventAccessContext): EventAccessContext {
    return ctx;
  }
}

/** Route dưới tiền tố CTV nhưng cần quyền ngoài bộ Soát vé (`orders.view`). */
@Controller('checkin/events/:eventId/test-orders')
class OrdersTestController {
  @Get()
  @RequirePermission(Permission.ORDERS_VIEW)
  get(@EventAccess() ctx: EventAccessContext): EventAccessContext {
    return ctx;
  }
}

/**
 * Route chỉ Owner có `:eventId` (`members.manage`, quyền cấp BTC): Thành viên Sự kiện → `FORBIDDEN_ROLE`. Quyền cấp BTC
 * cần `:orgId` trên đường dẫn (thiếu là lỗi cấu hình 500, ca đó ở `event-access/guard.test.ts`), nên route này nằm dưới
 * `/v1/orgs/:orgId/events/:eventId/…` thay cho tiền tố CTV như trước Story 10.1.
 */
@Controller('orgs/:orgId/events/:eventId/test-owner-only')
class OwnerOnlyEventTestController {
  @Get()
  @RequirePermission(Permission.MEMBERS_MANAGE)
  get(@Access() ctx: AccessContext) {
    return plainAccess(ctx);
  }
}

const draft = {
  name: 'Đêm nhạc Trịnh 2026',
  startsAt: '2099-11-16T19:00:00+07:00',
  endsAt: '2099-11-16T22:00:00+07:00',
  refundPolicy: 'Không hoàn vé.',
};

/**
 * Sự kiện chưa phát Vé nào (số đếm của Story 5.3, theo Hạng vé của Story 5.7; ca có Vé ở `scan.test.ts` và
 * `checkin-live.test.ts`): Sự kiện đã đăng có một Hạng vé "Miễn phí" `0/0`, Sự kiện nháp chưa có Hạng vé nào.
 */
const noTickets = (published = true) => ({
  checkedInCount: 0,
  validTicketCount: 0,
  ticketTypes: published
    ? [{ ticketTypeId: expect.any(String), name: 'Miễn phí', checkedInCount: 0, validTicketCount: 0 }]
    : [],
});

type User = Awaited<ReturnType<typeof signUp>>;

let h: Harness;
let owner: User;
let manager: User;
let ctv: User;
let stranger: User;
let ownerB: User;
let orgA: string;
let orgB: string;
let eventA1: EventDetail;
let eventA2: EventDetail;
let eventB1: EventDetail;

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const checkinPath = (eventId: string, suffix = '') => `/v1/checkin/events/${eventId}${suffix}`;
const get = (path: string, cookie?: string) => {
  const req = h.http.get(path);
  return cookie ? req.set('cookie', cookie) : req;
};

async function createEvent(orgId: string, cookie: string, publish: boolean): Promise<EventDetail> {
  const events = `/v1/orgs/${orgId}/events`;
  const event = EventDetail.parse((await h.http.post(events).set('cookie', cookie).send(draft).expect(201)).body);
  if (!publish) return event;
  await h.http
    .post(`${events}/${event.id}/ticket-types`)
    .set('cookie', cookie)
    .send({ name: 'Miễn phí', price: 0, capacity: 50 })
    .expect(201);
  await h.http.post(`${events}/${event.id}/publish`).set('cookie', cookie).expect(200);
  return event;
}

/** Thu hồi (helper chung) hoặc đưa dòng `event_members` về `active` (xóa dấu thu hồi, như "Khôi phục"). */
const setChecker = (eventId: string, userId: string, status: 'active' | 'revoked') =>
  status === 'revoked'
    ? revokeEventMember(h, { eventId, userId, revokedBy: owner.userId })
    : h.db.orm.execute(
        sql`UPDATE event_members SET status = 'active', revoked_at = NULL, revoked_by = NULL
            WHERE event_id = ${eventId} AND user_id = ${userId}`,
      );

beforeAll(async () => {
  h = await createHarness(
    {},
    { controllers: [LookupTestController, OrdersTestController, OwnerOnlyEventTestController, EventsTestController] },
  );
  owner = await signUp(h);
  stranger = await signUp(h);
  ownerB = await signUp(h);
  orgA = (await createOrg(h, owner, { name: 'BTC A' })).id;
  orgB = (await createOrg(h, ownerB, { name: 'BTC B' })).id;
  // Story 11.1 (Quyết định 1): người có quyền qua `event_members` là Tài khoản Thành viên của BTC A.
  manager = await signUpMember(h, orgA);
  ctv = await signUpMember(h, orgA);
  eventA1 = await createEvent(orgA, owner.cookie, true);
  eventA2 = await createEvent(orgA, owner.cookie, true);
  for (const event of [eventA1, eventA2]) await addEventMember(h, { eventId: event.id, userId: manager.userId });
  eventB1 = await createEvent(orgB, ownerB.cookie, true);
  // CTV: dòng bộ Soát vé như nhận link (Tài khoản Thành viên không gọi route nhận link; luồng đó ở checker-accept.test.ts).
  await addEventMember(h, { eventId: eventA1.id, userId: ctv.userId, permissions: SCANNER, invitedVia: 'link' });
});
afterAll(async () => {
  await h.close();
});

describe('GET /v1/checkin/events/:eventId', () => {
  it('CTV active của Sự kiện → 200 {eventId, eventName, số đếm}; no-store', async () => {
    const res = await get(checkinPath(eventA1.id), ctv.cookie).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(CheckinEvent.parse(res.body)).toEqual({ eventId: eventA1.id, eventName: draft.name, ...noTickets() });
  });

  it('Owner của BTC sở hữu và Thành viên manager của Sự kiện → 200 không cần link soát vé (kể cả Sự kiện nháp)', async () => {
    const draftEvent = await createEvent(orgA, owner.cookie, false);
    await addEventMember(h, { eventId: draftEvent.id, userId: manager.userId });
    for (const [event, published] of [
      [eventA1, true],
      [eventA2, true],
      [draftEvent, false],
    ] as const) {
      for (const cookie of [owner.cookie, manager.cookie]) {
        const res = await get(checkinPath(event.id), cookie).expect(200);
        expect(res.body).toEqual({ eventId: event.id, eventName: draft.name, ...noTickets(published) });
      }
    }
  });

  it('id chữ hoa vẫn là cùng Sự kiện', async () => {
    const res = await get(checkinPath(eventA1.id.toUpperCase()), ctv.cookie).expect(200);
    expect(res.body).toEqual({ eventId: eventA1.id, eventName: draft.name, ...noTickets() });
  });

  it('chưa đăng nhập → 401 UNAUTHENTICATED', async () => {
    const res = await get(checkinPath(eventA1.id));
    expect(res.status).toBe(401);
    expect(errorOf(res.body).code).toBe('UNAUTHENTICATED');
  });
});

describe('cách ly route CTV → 403 NOT_A_MEMBER, không lộ dữ liệu', () => {
  const cases: [string, () => string, () => string][] = [
    ['CTV của A1 gọi A2 (cùng BTC)', () => ctv.cookie, () => eventA2.id],
    ['Thành viên manager của A1, A2 gọi B1 (BTC khác)', () => manager.cookie, () => eventB1.id],
    ['CTV của A1 gọi B1 (BTC khác)', () => ctv.cookie, () => eventB1.id],
    ['người lạ', () => stranger.cookie, () => eventA1.id],
    ['Owner BTC khác', () => ownerB.cookie, () => eventA1.id],
    ['Sự kiện không tồn tại', () => owner.cookie, () => randomUUID()],
    ['id sai dạng', () => owner.cookie, () => 'khong-phai-uuid'],
    ['id gần giống uuid', () => ctv.cookie, () => `${eventA1.id}x`],
  ];
  it.each(cases)('%s', async (_label, cookie, eventId) => {
    for (const suffix of ['', '/test-lookup', '/test-orders']) {
      const res = await get(checkinPath(eventId(), suffix), cookie());
      expect(res.status, suffix).toBe(403);
      expect(errorOf(res.body), suffix).toEqual({
        code: 'NOT_A_MEMBER',
        message: 'Bạn không có quyền ở Sự kiện này.',
        details: null,
      });
      expect(res.text).not.toContain(draft.name);
    }
  });

  it('CTV gọi route BTC (/v1/orgs/:orgId…): có dòng active nhưng không có quyền dashboard → 403 FORBIDDEN_ROLE; Sự kiện khác, BTC khác → 403 NOT_A_MEMBER', async () => {
    for (const path of [
      `/v1/orgs/${orgA}`,
      `/v1/orgs/${orgA}/events`,
      `/v1/orgs/${orgA}/events/${eventA1.id}`,
      `/v1/orgs/${orgA}/events/${eventA1.id}/checker-invite`,
      `/v1/orgs/${orgA}/test-events`,
    ]) {
      const res = await get(path, ctv.cookie);
      expect(res.status, path).toBe(403);
      expect(errorOf(res.body).code, path).toBe('FORBIDDEN_ROLE');
      expect(res.text, path).not.toContain(draft.name);
    }
    for (const path of [`/v1/orgs/${orgA}/events/${eventA2.id}`, `/v1/orgs/${orgA}/events/${eventA2.id}/checker-invite`]) {
      const res = await get(path, ctv.cookie);
      expect(res.status, path).toBe(403);
      expect(errorOf(res.body).code, path).toBe('NOT_A_MEMBER');
      expect(res.text, path).not.toContain(draft.name);
    }
    // BTC khác: Tài khoản Thành viên bị `MemberAccountGuard` chặn trước (`:orgId` khác BTC của tài khoản, Story 11.1).
    for (const path of [
      `/v1/orgs/${orgB}`,
      `/v1/orgs/${orgB}/events`,
      `/v1/orgs/${orgB}/events/${eventB1.id}`,
      `/v1/orgs/${orgB}/test-events`,
    ]) {
      const res = await get(path, ctv.cookie);
      expect(res.status, path).toBe(403);
      expect(errorOf(res.body).code, path).toBe('FORBIDDEN_ROLE');
      expect(res.text, path).not.toContain(draft.name);
    }
  });
});

describe('quyền và EventAccessContext', () => {
  it('Owner: isOwner, mọi quyền cấp Sự kiện; Thành viên manager và CTV: isOwner false, đúng tập quyền của dòng', async () => {
    const ownerCtx = await get(checkinPath(eventA1.id, '/test-lookup'), owner.cookie).expect(200);
    expect(ownerCtx.body).toEqual({
      userId: owner.userId,
      organizationId: orgA,
      eventId: eventA1.id,
      isOwner: true,
      permissions: MANAGER,
      accessEndsAt: null,
    });
    // Story 11.1: người không phải Owner có mốc hết quyền (min(effective_end_at, cancelled_at)).
    const managerCtx = await get(checkinPath(eventA1.id, '/test-lookup'), manager.cookie).expect(200);
    expect(managerCtx.body).toEqual({
      userId: manager.userId,
      organizationId: orgA,
      eventId: eventA1.id,
      isOwner: false,
      permissions: MANAGER,
      accessEndsAt: expect.any(String),
    });
    const ctvCtx = await get(checkinPath(eventA1.id.toUpperCase(), '/test-lookup'), ctv.cookie).expect(200);
    expect(ctvCtx.body).toEqual({
      userId: ctv.userId,
      organizationId: orgA,
      eventId: eventA1.id,
      isOwner: false,
      permissions: SCANNER,
      accessEndsAt: expect.any(String),
    });
  });

  it('CTV gọi route cần quyền ngoài bộ Soát vé → 403 FORBIDDEN_ROLE; Owner và Thành viên manager qua; route chỉ Owner: Thành viên manager và CTV → 403 FORBIDDEN_ROLE', async () => {
    const res = await get(checkinPath(eventA1.id, '/test-orders'), ctv.cookie);
    expect(res.status).toBe(403);
    expect(errorOf(res.body)).toMatchObject({ code: 'FORBIDDEN_ROLE', details: { permission: 'orders.view' } });
    for (const cookie of [owner.cookie, manager.cookie]) await get(checkinPath(eventA1.id, '/test-orders'), cookie).expect(200);

    const ownerOnly = `/v1/orgs/${orgA}/events/${eventA1.id}/test-owner-only`;
    const ownerRes = await get(ownerOnly, owner.cookie).expect(200);
    expect(ownerRes.body).toEqual({ userId: owner.userId, organizationId: orgA, isOwner: true, eventPermissions: {} });
    for (const cookie of [manager.cookie, ctv.cookie]) {
      const denied = await get(ownerOnly, cookie);
      expect(denied.status).toBe(403);
      // Tài khoản Thành viên: route quyền cấp BTC nằm ngoài danh sách của `MemberAccountGuard` (Story 11.1), chặn trước
      // `PermissionGuard` nên không có `details.permission`.
      expect(errorOf(denied.body).code).toBe('FORBIDDEN_ROLE');
    }
  });

  it('CTV bị thu hồi → 403 EVENT_ACCESS_REVOKED ở ngay request kế tiếp (không cache); trạng thái active lại → 200', async () => {
    await get(checkinPath(eventA1.id), ctv.cookie).expect(200);
    await setChecker(eventA1.id, ctv.userId, 'revoked');
    try {
      for (const suffix of ['', '/test-lookup', '/test-orders']) {
        const res = await get(checkinPath(eventA1.id, suffix), ctv.cookie);
        expect(res.status, suffix).toBe(403);
        expect(errorOf(res.body), suffix).toEqual({
          code: 'EVENT_ACCESS_REVOKED',
          message: 'Bạn không còn quyền ở Sự kiện này.',
          details: null,
        });
        expect(res.text).not.toContain(draft.name);
      }
      // Thu hồi ở A1 không biến CTV thành "bị thu hồi" ở Sự kiện khác.
      expect(errorOf((await get(checkinPath(eventA2.id), ctv.cookie)).body).code).toBe('NOT_A_MEMBER');
    } finally {
      await setChecker(eventA1.id, ctv.userId, 'active');
    }
    await get(checkinPath(eventA1.id), ctv.cookie).expect(200);
  });

  it('Thành viên manager bị thu hồi ở A2 → 403 EVENT_ACCESS_REVOKED ở A2, vẫn quét được ở A1 (quyền theo từng Sự kiện)', async () => {
    await setChecker(eventA2.id, manager.userId, 'revoked');
    try {
      const res = await get(checkinPath(eventA2.id, '/test-lookup'), manager.cookie);
      expect(res.status).toBe(403);
      expect(errorOf(res.body).code).toBe('EVENT_ACCESS_REVOKED');
      await get(checkinPath(eventA1.id, '/test-lookup'), manager.cookie).expect(200);
    } finally {
      await setChecker(eventA2.id, manager.userId, 'active');
    }
  });

  it('Owner thắng trạng thái dòng thành viên: Owner có dòng revoked vẫn quét được', async () => {
    await addEventMember(h, {
      eventId: eventA2.id,
      userId: owner.userId,
      permissions: SCANNER,
      status: 'revoked',
      revokedBy: owner.userId,
      invitedVia: 'link',
    });
    const res = await get(checkinPath(eventA2.id, '/test-lookup'), owner.cookie).expect(200);
    expect(res.body).toMatchObject({ isOwner: true, permissions: MANAGER });
  });
});

/** Thay `CheckinModule`: app không có mô-đun `checkin`. */
@Module({})
class NoCheckinModule {}

describe('harness không nạp CheckinModule (cổng quyền theo Sự kiện ở EventAccessModule toàn cục)', () => {
  let bare: Harness;
  beforeAll(async () => {
    bare = await createHarness(
      {},
      {
        controllers: [EventsTestController, LookupTestController],
        moduleOverrides: [{ module: CheckinModule, useModule: NoCheckinModule }],
      },
    );
  });
  afterAll(async () => {
    await bare.close();
  });

  it('route BTC và route CTV vẫn được guard kiểm như trước (không phụ thuộc checkin); route của checkin không còn', async () => {
    const res = await bare.http.get(`/v1/orgs/${orgA}/test-events`).set('cookie', manager.cookie).expect(200);
    // `manager` còn là thành viên của Sự kiện nháp tạo ở ca trên, nên chỉ so hai Sự kiện đã biết.
    expect(res.body).toEqual({
      userId: manager.userId,
      organizationId: orgA,
      isOwner: false,
      eventPermissions: expect.objectContaining({ [eventA1.id]: MANAGER, [eventA2.id]: MANAGER }),
      // Story 11.4: mốc hết quyền theo Sự kiện (Map, ra JSON là `{}`).
      eventAccessEndsAt: {},
    });
    const outsider = await bare.http.get(`/v1/orgs/${orgA}/test-events`).set('cookie', stranger.cookie);
    expect(outsider.status).toBe(403);
    expect(errorOf(outsider.body).code).toBe('NOT_A_MEMBER');

    const ctvRoute = await bare.http.get(checkinPath(eventA1.id, '/test-lookup')).set('cookie', ctv.cookie).expect(200);
    expect(ctvRoute.body).toMatchObject({ userId: ctv.userId, eventId: eventA1.id, isOwner: false, permissions: SCANNER });
    const denied = await bare.http.get(checkinPath(eventA2.id, '/test-lookup')).set('cookie', ctv.cookie);
    expect(denied.status).toBe(403);
    expect(errorOf(denied.body).code).toBe('NOT_A_MEMBER');
    await bare.http.get(checkinPath(eventA1.id)).set('cookie', owner.cookie).expect(404);
  });
});
