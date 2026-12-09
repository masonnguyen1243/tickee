import { randomUUID } from 'node:crypto';
import {
  CheckinEvent,
  ErrorResponse,
  IDEMPOTENCY_KEY_HEADER,
  ScanResult,
  type BuyerTicket,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TICKET_CANCEL_REASON } from '../../src/modules/ticketing/schema.js';
import { TEST_WEB_ORIGIN } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import {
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
import { listen, openSse, sleep, type SseClient } from '../platform/sse-client.js';
import { addEventMember, MANAGER, revokeEventMember, SCANNER, signUpMember } from '../support/event-members.js';

/*
 * Story 5.7: số check-in theo Hạng vé của `GET /v1/checkin/events/:eventId` và stream `GET …/live`
 * (`event_checkins_changed` lọc theo Sự kiện và BTC, dùng chung cho Owner, Thành viên Sự kiện và CTV) trên Postgres thật,
 * server HTTP thật và client SSE thật. Vé lấy từ Đơn 0đ (`markPaid` nguồn `free`); tạo Đơn cũng phát
 * `event_orders_changed` cho cùng Sự kiện. Story 6.2: stream của Owner và của Thành viên có `orders.view` nhận thêm
 * `event_orders_changed` của đúng Sự kiện (Vé mới phát làm tăng mẫu số N), stream của CTV không bao giờ nhận (AD-17).
 * `manager` là Thành viên Sự kiện bộ `manager` của mọi Sự kiện `tieredEvent()` tạo cho BTC chính (Story 10.1). Trạng
 * thái Vé, CTV, tên Hạng vé và mốc kết thúc đặt bằng SQL. Story 11.1: `manager` và CTV là Tài khoản Thành viên (dòng
 * CTV chèn thẳng, `invited_via = 'link'`); stream đóng khi bị thu hồi qua route và ở mốc hết quyền của người không phải Owner.
 */

const TIERS = ['Vé thường', 'Vé VIP', 'Vé mời'] as const;
const CHECKINS_CHANGED = '{"type":"event_checkins_changed"}';
const ORDERS_CHANGED = '{"type":"event_orders_changed"}';
const NO_LONGER = 'Bạn không còn quyền soát vé cho Sự kiện này.';
/** Câu của guard cho dòng `revoked` (`EVENT_ACCESS_REVOKED`, Story 10.1). */
const ACCESS_REVOKED = 'Bạn không còn quyền ở Sự kiện này.';

let h: Harness;
let org: Org;
let otherOrg: Org;
let manager: User;
let http: Awaited<ReturnType<typeof listen>>;
const streams: SseClient[] = [];

beforeAll(async () => {
  h = await createHarness({}, { overrides: [rejectingTingee] });
  org = await paidReadyOrg(h, { name: 'CLB Bóng Rổ Gò Vấp' });
  otherOrg = await paidReadyOrg(h, { name: 'CLB Bơi Lội Thủ Đức' });
  // Story 11.1 (Quyết định 1): người có quyền qua `event_members` là Tài khoản Thành viên.
  manager = await signUpMember(h, org.orgId);
  http = await listen(h.app);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  for (const s of streams) s.close();
  await http.close();
  await h.close();
});

type Caller = User | Org['owner'];

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const eventPath = (eventId: string) => `/v1/checkin/events/${eventId}`;

/**
 * Sự kiện 0đ đã mở bán của BTC `owner` (mặc định BTC chính) với ba Hạng vé, tạo theo thứ tự `TIERS` (tổng suất 0đ dưới
 * trần 200 của Sự kiện miễn phí). Ở BTC chính, `manager` là Thành viên bộ `manager` của Sự kiện.
 */
async function tieredEvent(owner: Org = org): Promise<SaleEvent> {
  const sale = await eventOnSale(owner, TIERS.map((name) => ({ name, price: 0, capacity: 50 })));
  if (owner === org) await addEventMember(h, { eventId: sale.event.id, userId: manager.userId, permissions: MANAGER });
  return sale;
}

/**
 * CTV mới của Sự kiện: Tài khoản Thành viên có dòng bộ Soát vé `invited_via = 'link'` (Story 11.1, Quyết định 1: dòng
 * của tài khoản Tickee nhận link không cho quyền; luồng nhận link kiểm ở `checker-accept.test.ts`).
 */
async function checkerOf(sale: SaleEvent, owner: Org = org): Promise<User> {
  const created = await signUpMember(h, owner.orgId);
  await addEventMember(h, { eventId: sale.event.id, userId: created.userId, permissions: SCANNER, invitedVia: 'link' });
  return created;
}

/** Người mua mới nhận `quantity` Vé 0đ của Hạng vé thứ `tier` của Sự kiện `sale`. */
async function issue(sale: SaleEvent, tier: number, quantity = 1): Promise<BuyerTicket[]> {
  const buyer = await signUp(h);
  const body = orderBody([{ ticketTypeId: sale.tiers[tier]!.id, quantity }]);
  const res = await postOrder(h, buyer, sale.event.slug, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  expect(order.tickets).toHaveLength(quantity);
  return order.tickets;
}

/** Quét Mã QR vé `ticket` ở Sự kiện `eventId` bằng `scanner`: đòi kết quả xanh. */
async function scanOk(eventId: string, scanner: Caller, ticket: BuyerTicket): Promise<void> {
  const res = await h.http
    .post(`${eventPath(eventId)}/scans`)
    .set('cookie', scanner.cookie)
    .send({ code: ticket.qr, scanId: randomUUID() });
  expect(res.status, res.text).toBe(200);
  expect(ScanResult.parse(res.body).outcome).toBe('ok');
}

/** Check-in tay Vé `ticket` ở Sự kiện `eventId` bằng `caller`: đòi kết quả xanh. */
async function checkInByHandOk(eventId: string, caller: Caller, ticket: BuyerTicket): Promise<void> {
  const res = await h.http
    .post(`${eventPath(eventId)}/tickets/${ticket.id}/check-in`)
    .set('cookie', caller.cookie)
    .set(IDEMPOTENCY_KEY_HEADER, randomUUID());
  expect(res.status, res.text).toBe(200);
  expect(ScanResult.parse(res.body).outcome).toBe('ok');
}

/** `GET /v1/checkin/events/:eventId` bằng `caller`: `200`, `no-store`, đúng schema. */
async function checkinEventOf(eventId: string, caller: Caller): Promise<CheckinEvent> {
  const res = await h.http.get(eventPath(eventId)).set('cookie', caller.cookie);
  expect(res.status, res.text).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return CheckinEvent.parse(res.body);
}

/** Mở stream như `EventSource(url, { withCredentials: true })` từ web. */
async function live(eventId: string, cookie?: string): Promise<SseClient> {
  const headers: Record<string, string> = { origin: TEST_WEB_ORIGIN, ...(cookie ? { cookie } : {}) };
  const s = await openSse(http.baseUrl, `${eventPath(eventId)}/live`, headers);
  streams.push(s);
  return s;
}

/** Stream bị từ chối trước khi mở: response JSON lỗi (không treo), đúng mã. */
async function expectRejected(s: SseClient, status: number, code: string): Promise<void> {
  await s.ended;
  expect(s.status, code).toBe(status);
  expect(s.headers['content-type']).toMatch(/^application\/json/);
  expect(errorOf(JSON.parse(s.text())).code).toBe(code);
}

const cancelTicket = (ticketId: string, reason: string) =>
  h.db.orm.execute(sql`UPDATE tickets SET status = 'cancelled', cancel_reason = ${reason} WHERE id = ${ticketId}`);

const revokeChecker = (eventId: string, userId: string) =>
  revokeEventMember(h, { eventId, userId, revokedBy: org.owner.userId });

describe('GET /v1/checkin/events/:eventId: số theo Hạng vé (Story 5.7)', () => {
  it('mọi Hạng vé theo thứ tự tạo, kể cả Hạng vé chưa có Vé (0/0); chỉ Vé valid (Vé hủy hay vô hiệu không tính, kể cả đã check-in); tổng = tổng các Hạng vé; tên hiện tại; Owner, Thành viên manager, CTV thấy như nhau', async () => {
    const sale = await tieredEvent();
    const ctv = await checkerOf(sale);
    const [regular, vip, guest] = sale.tiers.map((t) => t.id) as [string, string, string];
    const view = async () => {
      const own = await checkinEventOf(sale.event.id, org.owner);
      expect(await checkinEventOf(sale.event.id, manager)).toEqual(own);
      expect(await checkinEventOf(sale.event.id, ctv)).toEqual(own);
      expect(own).toMatchObject({ eventId: sale.event.id, eventName: sale.event.name });
      // Tổng luôn khớp các thanh.
      const sum = (key: 'checkedInCount' | 'validTicketCount') =>
        own.ticketTypes.reduce((total, type) => total + type[key], 0);
      expect(own.checkedInCount).toBe(sum('checkedInCount'));
      expect(own.validTicketCount).toBe(sum('validTicketCount'));
      return own;
    };
    const row = (ticketTypeId: string, name: string, checkedInCount: number, validTicketCount: number) => ({
      ticketTypeId,
      name,
      checkedInCount,
      validTicketCount,
    });

    expect(await view()).toMatchObject({
      checkedInCount: 0,
      validTicketCount: 0,
      ticketTypes: [row(regular, TIERS[0], 0, 0), row(vip, TIERS[1], 0, 0), row(guest, TIERS[2], 0, 0)],
    });

    const regularTickets = await issue(sale, 0, 3);
    const vipTickets = await issue(sale, 1, 2);
    // Vé của Sự kiện khác (cùng BTC), đã check-in: không tính.
    const elsewhere = await tieredEvent();
    const [foreign] = await issue(elsewhere, 0);
    await scanOk(elsewhere.event.id, org.owner, foreign!);
    expect(await view()).toMatchObject({
      checkedInCount: 0,
      validTicketCount: 5,
      ticketTypes: [row(regular, TIERS[0], 0, 3), row(vip, TIERS[1], 0, 2), row(guest, TIERS[2], 0, 0)],
    });

    await scanOk(sale.event.id, ctv, regularTickets[0]!);
    await checkInByHandOk(sale.event.id, manager, vipTickets[0]!);
    expect(await view()).toMatchObject({
      checkedInCount: 2,
      validTicketCount: 5,
      ticketTypes: [row(regular, TIERS[0], 1, 3), row(vip, TIERS[1], 1, 2), row(guest, TIERS[2], 0, 0)],
    });

    // Vé chưa check-in bị hủy theo Sự kiện; Vé đã check-in bị vô hiệu: ra khỏi cả hai số của Hạng vé đó.
    await cancelTicket(regularTickets[1]!.id, TICKET_CANCEL_REASON.EVENT_CANCELLED);
    await cancelTicket(vipTickets[0]!.id, TICKET_CANCEL_REASON.VOIDED);
    // Đổi tên Hạng vé: trả tên hiện tại (bản chụp trên Vé không đổi).
    await h.db.orm.execute(sql`UPDATE ticket_types SET name = 'Vé khách mời' WHERE id = ${guest}`);
    expect(await view()).toMatchObject({
      checkedInCount: 1,
      validTicketCount: 3,
      ticketTypes: [row(regular, TIERS[0], 1, 2), row(vip, TIERS[1], 0, 1), row(guest, 'Vé khách mời', 0, 0)],
    });
  });

  it('Sự kiện đã kết thúc: Owner vẫn đọc được số; CTV và Thành viên manager (route chỉ nhận checkin.scan) → 403 EVENT_ENDED', async () => {
    const sale = await tieredEvent();
    const ctv = await checkerOf(sale);
    await issue(sale, 1);
    await h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = ${sale.event.id}`);
    expect((await checkinEventOf(sale.event.id, org.owner)).ticketTypes.map((t) => t.validTicketCount)).toEqual([0, 1, 0]);
    for (const caller of [ctv, manager]) {
      const res = await h.http.get(eventPath(sale.event.id)).set('cookie', caller.cookie);
      expect(res.status).toBe(403);
      expect(errorOf(res.body)).toEqual({ code: 'EVENT_ENDED', message: NO_LONGER, details: null });
    }
  });
});

describe('stream GET /v1/checkin/events/:eventId/live (Story 5.7, AD-17)', () => {
  it('Owner, Thành viên manager và CTV (id thường hay HOA) nhận {type} dưới 1 giây sau khi quét xanh và sau check-in tay; Sự kiện khác cùng BTC và BTC khác không lọt', async () => {
    const x = await tieredEvent();
    const y = await tieredEvent();
    const z = await tieredEvent(otherOrg);
    const ctv = await checkerOf(x);

    const memberStreams = [
      await live(x.event.id, org.owner.cookie),
      await live(x.event.id, manager.cookie),
      // Id Sự kiện viết HOA trên URL vẫn khớp `eventId` (chữ thường) của tín hiệu.
      await live(x.event.id.toUpperCase(), org.owner.cookie),
    ];
    const checkerStreams = [await live(x.event.id, ctv.cookie), await live(x.event.id.toUpperCase(), ctv.cookie)];
    const ownStreams = [...memberStreams, ...checkerStreams];
    const streamY = await live(y.event.id, org.owner.cookie);
    const streamZ = await live(z.event.id, otherOrg.owner.cookie);
    for (const s of [...ownStreams, streamY, streamZ]) {
      expect(s.status).toBe(200);
      expect(s.headers['content-type']).toBe('text/event-stream; charset=utf-8');
      expect(s.headers['access-control-allow-origin']).toBe(TEST_WEB_ORIGIN);
    }

    // Tạo Đơn ở cả ba Sự kiện (Story 6.2: xem ca riêng bên dưới): mỗi Sự kiện một `event_orders_changed`.
    const xTickets = await issue(x, 0, 2);
    const [yTicket] = await issue(y, 1);
    const [zTicket] = await issue(z, 2);
    for (const s of [...memberStreams, streamY, streamZ]) await s.waitForMessages(1, 1_000);
    await sleep(300);
    for (const s of checkerStreams) expect(s.messages).toEqual([]);
    // Số tin mỗi stream đã có trước khi quét.
    const base = new Map(ownStreams.map((s) => [s, s.messages.length]));

    // Quét xanh ở X (CTV).
    await scanOk(x.event.id, ctv, xTickets[0]!);
    for (const s of ownStreams) {
      const signal = (await s.waitForMessages(base.get(s)! + 1, 1_000)).at(-1);
      expect(signal!.raw).toBe(CHECKINS_CHANGED);
    }
    // Check-in tay ở X (Thành viên manager).
    await checkInByHandOk(x.event.id, manager, xTickets[1]!);
    for (const s of ownStreams) {
      const signal = (await s.waitForMessages(base.get(s)! + 2, 1_000)).at(-1);
      expect(signal!.raw).toBe(CHECKINS_CHANGED);
    }
    await sleep(300);
    expect(streamY.messages.map((m) => m.raw)).toEqual([ORDERS_CHANGED]);
    expect(streamZ.messages.map((m) => m.raw)).toEqual([ORDERS_CHANGED]);

    // Check-in ở Sự kiện khác cùng BTC và ở BTC khác: chỉ stream của Sự kiện đó nhận.
    await scanOk(y.event.id, org.owner, yTicket!);
    await scanOk(z.event.id, otherOrg.owner, zTicket!);
    expect((await streamY.waitForMessages(2, 1_000))[1]!.raw).toBe(CHECKINS_CHANGED);
    expect((await streamZ.waitForMessages(2, 1_000))[1]!.raw).toBe(CHECKINS_CHANGED);
    await sleep(300);
    for (const s of memberStreams) {
      expect(s.messages.map((m) => m.raw)).toEqual([ORDERS_CHANGED, CHECKINS_CHANGED, CHECKINS_CHANGED]);
      expect(s.isEnded()).toBe(false);
    }
    for (const s of checkerStreams) {
      expect(s.messages.map((m) => m.raw)).toEqual([CHECKINS_CHANGED, CHECKINS_CHANGED]);
      expect(s.isEnded()).toBe(false);
    }
    expect(streamY.messages).toHaveLength(2);
    expect(streamZ.messages).toHaveLength(2);
  });

  it('Story 6.2: Đơn mới của Sự kiện chuyển paid → stream Owner và Thành viên manager (có orders.view) nhận event_orders_changed dưới 1 giây, mẫu số N tăng không cần check-in; CTV, Sự kiện khác cùng BTC và BTC khác không nhận', async () => {
    const x = await tieredEvent();
    const y = await tieredEvent();
    const z = await tieredEvent(otherOrg);
    const ctv = await checkerOf(x);
    const ownerX = await live(x.event.id, org.owner.cookie);
    const managerX = await live(x.event.id, manager.cookie);
    const ctvX = await live(x.event.id, ctv.cookie);
    const ownerY = await live(y.event.id, org.owner.cookie);
    const otherOwnerZ = await live(z.event.id, otherOrg.owner.cookie);
    for (const s of [ownerX, managerX, ctvX, ownerY, otherOwnerZ]) expect(s.status).toBe(200);
    expect((await checkinEventOf(x.event.id, org.owner)).validTicketCount).toBe(0);

    // Đơn 0đ của X: `markPaid` nguồn `free` phát Vé, chỉ phát `event_orders_changed`.
    await issue(x, 1, 3);
    for (const s of [ownerX, managerX]) {
      expect((await s.waitForMessages(1, 1_000))[0]!.raw).toBe(ORDERS_CHANGED);
    }
    // Web tải lại `CheckinEvent`: N tăng mà chưa có lần check-in nào.
    expect(await checkinEventOf(x.event.id, org.owner)).toMatchObject({ checkedInCount: 0, validTicketCount: 3 });

    // Đơn ở Sự kiện khác cùng BTC và ở BTC khác: chỉ stream Owner của Sự kiện đó nhận.
    await issue(y, 0);
    await issue(z, 0);
    expect((await ownerY.waitForMessages(1, 1_000))[0]!.raw).toBe(ORDERS_CHANGED);
    expect((await otherOwnerZ.waitForMessages(1, 1_000))[0]!.raw).toBe(ORDERS_CHANGED);
    await sleep(300);
    for (const s of [ownerX, managerX]) expect(s.messages.map((m) => m.raw)).toEqual([ORDERS_CHANGED]);
    expect(ctvX.messages).toEqual([]);
    expect(ctvX.isEnded()).toBe(false);
    expect(ownerY.messages).toHaveLength(1);
    expect(otherOwnerZ.messages).toHaveLength(1);
  });

  it('quét không ghi gì (Vé đã check-in, Vé của Sự kiện khác) → không tín hiệu', async () => {
    const sale = await tieredEvent();
    const [ticket] = await issue(sale, 0);
    const elsewhere = await tieredEvent();
    const [foreign] = await issue(elsewhere, 0);
    await scanOk(sale.event.id, org.owner, ticket!);
    const s = await live(sale.event.id, org.owner.cookie);
    expect(s.status).toBe(200);
    for (const code of [ticket!.qr, foreign!.qr]) {
      // Người khác quét lại: đỏ "đã check-in"; Vé của Sự kiện khác: đỏ.
      const res = await h.http
        .post(`${eventPath(sale.event.id)}/scans`)
        .set('cookie', manager.cookie)
        .send({ code, scanId: randomUUID() });
      expect(res.status, res.text).toBe(200);
      expect(ScanResult.parse(res.body).outcome).not.toBe('ok');
    }
    await sleep(400);
    expect(s.messages).toEqual([]);
  });

  it('CTV và Thành viên manager quá hạn (active, sau effective_end_at) → 403 EVENT_ENDED, không mở stream; Owner vẫn mở được', async () => {
    const sale = await tieredEvent();
    const ctv = await checkerOf(sale);
    await h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() - interval '1 second' WHERE id = ${sale.event.id}`);
    for (const caller of [ctv, manager]) {
      const rejected = await live(sale.event.id, caller.cookie);
      await expectRejected(rejected, 403, 'EVENT_ENDED');
      expect(errorOf(JSON.parse(rejected.text())).message).toBe(NO_LONGER);
    }
    const s = await live(sale.event.id, org.owner.cookie);
    expect(s.status).toBe(200);
    expect(s.isEnded()).toBe(false);
  });

  it('không có quyền → JSON lỗi trước khi mở stream: CTV bị thu hồi 403 EVENT_ACCESS_REVOKED; CTV Sự kiện khác, Owner BTC khác, người lạ, Sự kiện lạ, id sai dạng 403 NOT_A_MEMBER; chưa đăng nhập 401', async () => {
    const sale = await tieredEvent();
    const revoked = await checkerOf(sale);
    await revokeChecker(sale.event.id, revoked.userId);
    const otherEvent = await tieredEvent();
    const otherChecker = await checkerOf(otherEvent);
    const stranger = await signUp(h);

    await expectRejected(await live(sale.event.id, revoked.cookie), 403, 'EVENT_ACCESS_REVOKED');
    for (const [eventId, cookie] of [
      [sale.event.id, otherChecker.cookie],
      [sale.event.id, otherOrg.owner.cookie],
      [sale.event.id, stranger.cookie],
      [randomUUID(), org.owner.cookie],
      ['khong-phai-uuid', org.owner.cookie],
    ] as const) {
      const s = await live(eventId, cookie);
      await expectRejected(s, 403, 'NOT_A_MEMBER');
      expect(s.text()).not.toContain(sale.event.name);
    }
    await expectRejected(await live(sale.event.id), 401, 'UNAUTHENTICATED');
  });

  it('CTV bị thu hồi khi stream đang mở (qua route "Thu hồi"): server đóng stream (access_changed, Story 11.1); mở lại hay tải lại → 403 EVENT_ACCESS_REVOKED', async () => {
    const sale = await tieredEvent();
    const ctv = await checkerOf(sale);
    const s = await live(sale.event.id, ctv.cookie);
    expect(s.status).toBe(200);
    const owner = await live(sale.event.id, org.owner.cookie);

    const { rows } = await h.db.pool.query<{ id: string }>(
      'SELECT id FROM event_members WHERE event_id = $1 AND user_id = $2',
      [sale.event.id, ctv.userId],
    );
    await h.http
      .post(`/v1/orgs/${org.orgId}/events/${sale.event.id}/checkers/${rows[0]!.id}/revoke`)
      .set('cookie', org.owner.cookie)
      .expect(204);
    await Promise.race([s.ended, sleep(1_500)]);
    expect(s.isEnded()).toBe(true);
    // Stream của người khác (Owner) không bị đóng.
    expect(owner.isEnded()).toBe(false);

    await expectRejected(await live(sale.event.id, ctv.cookie), 403, 'EVENT_ACCESS_REVOKED');
    const res = await h.http.get(eventPath(sale.event.id)).set('cookie', ctv.cookie);
    expect(res.status).toBe(403);
    expect(errorOf(res.body)).toEqual({ code: 'EVENT_ACCESS_REVOKED', message: ACCESS_REVOKED, details: null });
  });

  it('stream của CTV đóng ở mốc hết quyền (validUntil = effective_end_at, Story 11.1); mở lại → 403 EVENT_ENDED; stream của Owner vẫn mở', async () => {
    const sale = await tieredEvent();
    const ctv = await checkerOf(sale);
    await h.db.orm.execute(sql`UPDATE events SET effective_end_at = now() + interval '1500 milliseconds' WHERE id = ${sale.event.id}`);
    const s = await live(sale.event.id, ctv.cookie);
    expect(s.status).toBe(200);
    const owner = await live(sale.event.id, org.owner.cookie);
    expect(s.isEnded()).toBe(false);
    await Promise.race([s.ended, sleep(4_000)]);
    expect(s.isEnded()).toBe(true);
    expect(owner.isEnded()).toBe(false);
    await expectRejected(await live(sale.event.id, ctv.cookie), 403, 'EVENT_ENDED');
  });
});
