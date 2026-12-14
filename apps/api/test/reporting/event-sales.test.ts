import { TEST_MASTER } from '../helpers.js';
import { ErrorResponse, EventDetail, EventPermission, EventSalesSummaryList, eventSalesSummaryApiPath } from '@tickee/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { postIpn } from '../payment/ipn-fixtures.js';
import { signUpEventMember, SCANNER } from '../support/event-members.js';
import {
  fakeAccount,
  fakeIpnPayload,
  fakeStatusIpnPayload,
  signIpn,
  startTingeeFake,
  type TingeeFake,
} from '../tingee-fake/server.js';
import {
  EVENT_DRAFT,
  eventOnSale,
  eventsPath,
  ipnKeyOf,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  resetOrderRateLimit,
  type Org,
  type SaleEvent,
  type PayoutSpec,
} from '../ordering/order-fixtures.js';

/*
 * Số liệu bán trên thẻ danh sách Sự kiện của BTC (14/12/2026): `GET /v1/orgs/:orgId/event-sales` trên Postgres thật và
 * Tingee fake. `sold`/`capacity` từ tồn kho các Hạng vé còn tồn tại; `revenue` chỉ Đơn `paid`. Lọc `orders.view`.
 */

const MAIN: TingeeCredential = { clientId: 'tg-evsales-main-5b3d', secretToken: 'tg-evsales-main-secret-Hj7Kl6Mn5' };
const account = fakeAccount({ accountName: 'PHAM VAN NAM' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 150_000;

let fake: TingeeFake;
let h: Harness;

beforeAll(async () => {
  fake = await startTingeeFake({ master: TEST_MASTER, merchants: [{ ...MAIN, accounts: [account] }] });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  await h.close();
  await fake.close();
});

const newOrg = (name: string) => paidReadyOrg(h, { name, credential: MAIN, payout: PAYOUT, fake });

const saleEvent = (org: Org) =>
  eventOnSale(org, [
    { name: 'Vé thường', price: PRICE, capacity: 40 },
    { name: 'Vé mời', price: 0, capacity: 10 },
  ]);

/** Người mua mới đặt `quantity` Vé của Hạng vé `tier` (0 có phí, 1 0đ); `pay`: IPN thành công hoặc hết hạn. */
async function place(org: Org, sale: SaleEvent, options: { tier?: number; quantity?: number; pay?: true | 'expired' } = {}) {
  const buyer = await signUp(h);
  const items = [{ ticketTypeId: sale.tiers[options.tier ?? 0]!.id, quantity: options.quantity ?? 1 }];
  const res = await postOrder(h, buyer, sale.event.slug, orderBody(items));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  if (options.pay) {
    const payload =
      options.pay === 'expired'
        ? fakeStatusIpnPayload(order.code, order.totalAmount, 'expired')
        : fakeIpnPayload(order.code, order.totalAmount);
    await postIpn(h, await ipnKeyOf(h, org.orgId), signIpn(MAIN.secretToken, payload)).expect(200);
  }
}

/** Sự kiện nháp có một Hạng vé `capacity` suất. */
async function draftEvent(org: Org, capacity: number): Promise<EventDetail> {
  const event = EventDetail.parse(
    (await h.http.post(eventsPath(org)).set('cookie', org.owner.cookie).send(EVENT_DRAFT).expect(201)).body,
  );
  await h.http
    .post(`${eventsPath(org, event.id)}/ticket-types`)
    .set('cookie', org.owner.cookie)
    .send({ name: 'Vé sớm', price: PRICE, capacity })
    .expect(201);
  return event;
}

async function salesOf(org: Org, cookie = org.owner.cookie): Promise<EventSalesSummaryList> {
  const res = await h.http.get(`/v1${eventSalesSummaryApiPath(org.orgId)}`).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return EventSalesSummaryList.parse(res.body);
}

describe('GET /v1/orgs/:orgId/event-sales', () => {
  let org: Org;
  let first: SaleEvent;
  let second: SaleEvent;
  let draft: EventDetail;

  beforeAll(async () => {
    org = await newOrg('CLB Thẻ Sự kiện');
    first = await saleEvent(org);
    second = await saleEvent(org);
    draft = await draftEvent(org, 30);
    // Sự kiện đầu: 2 Vé có phí đã trả, 1 Vé 0đ (paid ngay), 3 Vé có phí còn chờ (giữ chỗ, không tính bán hay doanh thu).
    await place(org, first, { quantity: 2, pay: true });
    await place(org, first, { tier: 1, quantity: 1 });
    await place(org, first, { quantity: 3 });
    // Sự kiện thứ hai: chỉ một Đơn hết hạn → không bán, không doanh thu.
    await place(org, second, { quantity: 1, pay: 'expired' });
  });

  it('Owner: mọi Sự kiện kể cả nháp, mới tạo trước; sold/capacity theo tồn kho, revenue chỉ Đơn paid', async () => {
    expect((await salesOf(org)).events).toEqual([
      { eventId: draft.id, sold: 0, capacity: 30, revenue: 0 },
      { eventId: second.event.id, sold: 0, capacity: 50, revenue: 0 },
      { eventId: first.event.id, sold: 3, capacity: 50, revenue: 2 * PRICE },
    ]);
  });

  it('Thành viên có orders.view ở một Sự kiện chỉ thấy Sự kiện đó', async () => {
    const member = await signUpEventMember(h, first.event.id, [EventPermission.ORDERS_VIEW]);
    expect((await salesOf(org, member.cookie)).events).toEqual([
      { eventId: first.event.id, sold: 3, capacity: 50, revenue: 2 * PRICE },
    ]);
  });

  it('Thành viên có quyền dashboard nhưng không có orders.view → 200 danh sách rỗng; chỉ Soát vé → 403', async () => {
    const editor = await signUpEventMember(h, second.event.id, [EventPermission.EVENT_EDIT, EventPermission.EVENT_LIFECYCLE]);
    expect(await salesOf(org, editor.cookie)).toEqual({ events: [] });
    const scanner = await signUpEventMember(h, second.event.id, SCANNER);
    const res = await h.http.get(`/v1${eventSalesSummaryApiPath(org.orgId)}`).set('cookie', scanner.cookie).expect(403);
    expect(ErrorResponse.parse(res.body).error.code).toBe('FORBIDDEN_ROLE');
  });

  it('Sự kiện của BTC khác không bao giờ có mặt; người ngoài → 403 NOT_A_MEMBER; chưa đăng nhập → 401', async () => {
    const other = await newOrg('CLB Khác');
    const otherSale = await saleEvent(other);
    await place(other, otherSale, { quantity: 1, pay: true });
    expect((await salesOf(other)).events).toEqual([
      { eventId: otherSale.event.id, sold: 1, capacity: 50, revenue: PRICE },
    ]);
    const mine = (await salesOf(org)).events.map((e) => e.eventId);
    expect(mine).not.toContain(otherSale.event.id);
    const denied = await h.http.get(`/v1${eventSalesSummaryApiPath(org.orgId)}`).set('cookie', other.owner.cookie).expect(403);
    expect(ErrorResponse.parse(denied.body).error.code).toBe('NOT_A_MEMBER');
    await h.http.get(`/v1${eventSalesSummaryApiPath(org.orgId)}`).expect(401);
  });

  it('BTC chưa có Sự kiện → events rỗng', async () => {
    const empty = await newOrg('CLB Trống');
    expect(await salesOf(empty)).toEqual({ events: [] });
  });
});
