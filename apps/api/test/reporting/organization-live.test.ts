import { randomUUID } from 'node:crypto';
import { ErrorResponse, organizationLiveApiPath, Permission, RealtimeTopic } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RealtimeHub, realtime } from '../../src/platform/realtime/index.js';
import { signUpPlatformAdmin } from '../admin/platform-admin.js';
import { TEST_WEB_ORIGIN, uniquePhone } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { resetPaymentService } from '../ordering/order-fixtures.js';
import { listen, openSse, sleep, type SseClient } from '../platform/sse-client.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, SCANNER, signUpMember } from '../support/event-members.js';

/*
 * Story 4.2-b: stream SSE cấp BTC `GET /v1/orgs/:orgId/live` (`reporting`, một quyền dashboard bất kỳ) trên Postgres thật, server HTTP
 * thật và client SSE thật. Chỉ đẩy tín hiệu cấp BTC của đúng BTC (không có `eventId`: `org_status_changed`, và
 * `org_review_items_changed` của Story 4.3); tín hiệu cấp Sự kiện của cùng BTC hay tín hiệu của BTC khác không tới.
 * Owner và Thành viên Sự kiện có một quyền dashboard mở được (Story 10.1). Story 10.4: `org_review_items_changed` mang
 * Sự kiện của mục, chỉ tới Owner và người có `review_queue.handle` ở đúng Sự kiện đó; mục không gắn Đơn chỉ tới Owner; Thành viên chỉ Soát vé → 403 FORBIDDEN_ROLE, người ngoài → 403
 * NOT_A_MEMBER, chưa đăng nhập → 401 (JSON, không treo); hub chưa `LISTEN` → 503.
 */

let h: Harness;
let http: Awaited<ReturnType<typeof listen>>;
let owner: Awaited<ReturnType<typeof signUp>>;
/** Thành viên Sự kiện của một Sự kiện ở BTC A: `manager` (mọi quyền), `viewer` (chỉ `orders.view`), `scanner` (chỉ Soát vé). */
let manager: Awaited<ReturnType<typeof signUp>>;
let viewer: Awaited<ReturnType<typeof signUp>>;
let scanner: Awaited<ReturnType<typeof signUp>>;
let platformAdmin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
/** Thành viên chỉ có `review_queue.handle` ở Sự kiện B (Sự kiện thứ hai của BTC A). */
let handlerB: Awaited<ReturnType<typeof signUp>>;
let orgA: string;
let orgB: string;
let eventA: string;
let eventB: string;
const streams: SseClient[] = [];

const newOrgId = async (user: { userId: string }, name: string): Promise<string> => (await createOrg(h, user, { name })).id;

beforeAll(async () => {
  h = await createHarness();
  http = await listen(h.app);
  owner = await signUp(h);
  platformAdmin = await signUpPlatformAdmin(h);
  orgA = await newOrgId(owner, 'CLB Cờ Tướng Quận 5');
  orgB = await newOrgId(await signUp(h), 'CLB Bóng bàn Quận 1');
  // Story 11.1: Thành viên Sự kiện là Tài khoản Thành viên của BTC A.
  manager = await signUpMember(h, orgA);
  viewer = await signUpMember(h, orgA);
  scanner = await signUpMember(h, orgA);
  handlerB = await signUpMember(h, orgA);
  eventA = await createDraftEvent(h, orgA, owner);
  eventB = await createDraftEvent(h, orgA, owner);
  const eventId = eventA;
  await addEventMember(h, { eventId, userId: manager.userId, permissions: MANAGER });
  await addEventMember(h, { eventId, userId: viewer.userId, permissions: [Permission.ORDERS_VIEW] });
  await addEventMember(h, { eventId, userId: scanner.userId, permissions: SCANNER, invitedVia: 'link' });
  await addEventMember(h, { eventId: eventB, userId: handlerB.userId, permissions: [Permission.REVIEW_QUEUE_HANDLE] });
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  for (const s of streams) s.close();
  for (const orgId of [orgA, orgB]) await resetPaymentService(h, orgId);
  await http.close();
  await h.close();
});

/** Mở stream như `EventSource(url, { withCredentials: true })` từ web. */
async function live(orgId: string, cookie?: string): Promise<SseClient> {
  const headers: Record<string, string> = { origin: TEST_WEB_ORIGIN, ...(cookie ? { cookie } : {}) };
  const s = await openSse(http.baseUrl, `/v1${organizationLiveApiPath(orgId)}`, headers);
  streams.push(s);
  return s;
}

const statusChanged = (orgId: string) =>
  h.db.transaction((tx) => realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, orgId));

describe('GET /v1/orgs/:orgId/live: quyền', () => {
  it('Owner và Thành viên có quyền dashboard → 200 text/event-stream (CORS cho web); Thành viên chỉ Soát vé → 403 FORBIDDEN_ROLE; người ngoài → 403 NOT_A_MEMBER; chưa đăng nhập → 401; không treo', async () => {
    for (const cookie of [owner.cookie, manager.cookie, viewer.cookie]) {
      const s = await live(orgA, cookie);
      expect(s.status).toBe(200);
      expect(s.headers['content-type']).toBe('text/event-stream; charset=utf-8');
      expect(s.headers['access-control-allow-origin']).toBe(TEST_WEB_ORIGIN);
      expect(s.isEnded()).toBe(false);
    }

    const scanOnly = await live(orgA, scanner.cookie);
    await scanOnly.ended;
    expect(scanOnly.status).toBe(403);
    expect(scanOnly.headers['content-type']).toMatch(/^application\/json/);
    expect(ErrorResponse.parse(JSON.parse(scanOnly.text())).error.code).toBe('FORBIDDEN_ROLE');

    const stranger = await signUp(h);
    const forbidden = await live(orgA, stranger.cookie);
    await forbidden.ended;
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers['content-type']).toMatch(/^application\/json/);
    expect(ErrorResponse.parse(JSON.parse(forbidden.text())).error.code).toBe('NOT_A_MEMBER');

    // Owner BTC A trên BTC B: cùng 403 (guard), không mở stream.
    const cross = await live(orgB, owner.cookie);
    await cross.ended;
    expect(cross.status).toBe(403);
    expect(ErrorResponse.parse(JSON.parse(cross.text())).error.code).toBe('NOT_A_MEMBER');

    const anonymous = await live(orgA);
    await anonymous.ended;
    expect(anonymous.status).toBe(401);
    expect(ErrorResponse.parse(JSON.parse(anonymous.text())).error.code).toBe('UNAUTHENTICATED');
  });

  it('hub chưa LISTEN → 503 SERVICE_UNAVAILABLE (JSON): web tiếp tục polling', async () => {
    vi.spyOn(h.app.get(RealtimeHub), 'isReady').mockReturnValue(false);
    const s = await live(orgA, owner.cookie);
    await s.ended;
    expect(s.status).toBe(503);
    expect(ErrorResponse.parse(JSON.parse(s.text())).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('GET /v1/orgs/:orgId/live: chỉ tín hiệu của BTC này', () => {
  it('org_status_changed của BTC A → stream A (Owner, Thành viên manager, Thành viên chỉ orders.view, id HOA trên URL) nhận {type} trong 1 giây; stream B không nhận', async () => {
    const ownerStream = await live(orgA, owner.cookie);
    const managerStream = await live(orgA, manager.cookie);
    const viewerStream = await live(orgA, viewer.cookie);
    const upperStream = await live(orgA.toUpperCase(), owner.cookie);
    const otherOwner = await signUp(h);
    const orgC = await newOrgId(otherOwner, 'CLB Cầu lông Quận 2');
    const streamC = await live(orgC, otherOwner.cookie);
    expect(upperStream.status).toBe(200);

    await statusChanged(orgA);
    for (const s of [ownerStream, managerStream, viewerStream, upperStream]) {
      const [message] = await s.waitForMessages(1, 1_000);
      expect(message!.raw).toBe('{"type":"org_status_changed"}');
    }
    await sleep(300);
    expect(streamC.messages).toEqual([]);

    await statusChanged(orgC);
    expect((await streamC.waitForMessages(1, 1_000))[0]!.raw).toBe('{"type":"org_status_changed"}');
    await sleep(300);
    expect(ownerStream.messages).toHaveLength(1);
  });

  it('tín hiệu cấp Sự kiện của cùng BTC (Đơn, check-in) không tới stream cấp BTC', async () => {
    const s = await live(orgA, owner.cookie);
    const eventId = randomUUID();
    await h.db.transaction(async (tx) => {
      const ids = { id: randomUUID(), organizationId: orgA, eventId };
      await realtime.notify(tx, RealtimeTopic.EVENT_ORDERS_CHANGED, ids);
      await realtime.notify(tx, RealtimeTopic.ORDER_CHANGED, ids);
      await realtime.notify(tx, RealtimeTopic.EVENT_CHECKINS_CHANGED, ids);
    });
    await sleep(400);
    expect(s.messages).toEqual([]);
  });

  it('Story 4.3, 10.4: org_review_items_changed của Sự kiện A → stream BTC của Owner và Thành viên có review_queue.handle ở A nhận {type} trong 1 giây; Thành viên chỉ orders.view ở A, Thành viên chỉ có quyền ở B không nhận; stream BTC khác không nhận; rollback → không gì', async () => {
    const ownerStream = await live(orgA, owner.cookie);
    const managerStream = await live(orgA, manager.cookie);
    const viewerStream = await live(orgA, viewer.cookie);
    const handlerBStream = await live(orgA, handlerB.cookie);
    expect(viewerStream.status).toBe(200);
    expect(handlerBStream.status).toBe(200);
    const otherOwner = await signUp(h);
    const orgC = await newOrgId(otherOwner, 'CLB Bơi lội Quận 7');
    const streamC = await live(orgC, otherOwner.cookie);

    await h.db.transaction((tx) => realtime.notifyReviewItems(tx, orgA, eventA));
    for (const s of [ownerStream, managerStream]) {
      const [message] = await s.waitForMessages(1, 1_000);
      expect(message!.raw).toBe('{"type":"org_review_items_changed"}');
    }
    // Người chỉ xem Đơn ở A và người chỉ có quyền ở B: stream mở nhưng không nhận tín hiệu Cần xử lý của A; vẫn nhận
    // `org_status_changed`.
    await sleep(400);
    expect(viewerStream.messages).toEqual([]);
    expect(handlerBStream.messages).toEqual([]);
    await statusChanged(orgA);
    for (const s of [viewerStream, handlerBStream]) {
      expect((await s.waitForMessages(1, 1_000))[0]!.raw).toBe('{"type":"org_status_changed"}');
    }
    for (const s of [ownerStream, managerStream]) await s.waitForMessages(2, 1_000);

    // Transaction rollback: Postgres không giao NOTIFY.
    await expect(
      h.db.transaction(async (tx) => {
        await realtime.notifyReviewItems(tx, orgA, eventA);
        throw new Error('rollback giả lập');
      }),
    ).rejects.toThrow('rollback giả lập');
    await sleep(400);
    expect(ownerStream.messages).toHaveLength(2);
    expect(managerStream.messages).toHaveLength(2);
    expect(viewerStream.messages).toHaveLength(1);
    expect(handlerBStream.messages).toHaveLength(1);
    expect(streamC.messages).toEqual([]);
  });

  it('Story 10.4: mục của Sự kiện B → Owner và Thành viên có review_queue.handle ở B (id HOA trong tín hiệu vẫn khớp); manager của A không nhận. Mục không gắn Đơn (không eventId) → chỉ Owner', async () => {
    const ownerStream = await live(orgA, owner.cookie);
    const managerStream = await live(orgA, manager.cookie);
    const handlerBStream = await live(orgA, handlerB.cookie);

    await h.db.transaction((tx) => realtime.notifyReviewItems(tx, orgA, eventB.toUpperCase()));
    for (const s of [ownerStream, handlerBStream]) {
      expect((await s.waitForMessages(1, 1_000))[0]!.raw).toBe('{"type":"org_review_items_changed"}');
    }
    await sleep(400);
    expect(managerStream.messages).toEqual([]);

    // Mục `unmatched`: không gắn Sự kiện nào, chỉ Owner thấy mục nên chỉ Owner nhận tín hiệu.
    await h.db.transaction((tx) => realtime.notifyReviewItems(tx, orgA, null));
    await ownerStream.waitForMessages(2, 1_000);
    await sleep(400);
    expect(ownerStream.messages.map((m) => m.raw)).toEqual([
      '{"type":"org_review_items_changed"}',
      '{"type":"org_review_items_changed"}',
    ]);
    expect(managerStream.messages).toEqual([]);
    expect(handlerBStream.messages).toHaveLength(1);
  });

  it('đường thật: Quản trị Tingee mở lại dịch vụ thanh toán của BTC A → stream A nhận org_status_changed', async () => {
    await h.db.orm.execute(sql`
      UPDATE organizations
         SET payment_service_status = 'suspended', payment_service_reason = 'tingee_disabled',
             payment_service_since = now()
       WHERE id = ${orgA}`);
    const s = await live(orgA, manager.cookie);
    await h.http
      .post(`/v1/admin/organizations/${orgA}/payment-service/resume`)
      .set('cookie', platformAdmin.cookie)
      .expect(204);
    const [message] = await s.waitForMessages(1, 1_000);
    expect(message!.raw).toBe('{"type":"org_status_changed"}');
  });
});
