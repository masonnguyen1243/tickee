import { TEST_MASTER } from '../helpers.js';
import { ErrorResponse, OrganizationDashboard, OrganizationOrderPage } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startOfVnDay, vnDateOf } from '../../src/modules/reporting/organization-sales.service.js';
import type { TingeeCredential } from '../../src/modules/tingee/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { signUpOrgMember } from '../organizer/org-fixtures.js';
import { orderState, postIpn } from '../payment/ipn-fixtures.js';
import {
  fakeAccount,
  fakeIpnPayload,
  fakeStatusIpnPayload,
  signIpn,
  startTingeeFake,
  type TingeeFake,
} from '../tingee-fake/server.js';
import {
  eventOnSale,
  ipnKeyOf,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  resetOrderRateLimit,
  type Org,
  type PayoutSpec,
  type SaleEvent,
} from '../ordering/order-fixtures.js';

/*
 * Dashboard thống kê và mục "Đơn hàng" cấp BTC: `GET /v1/orgs/:orgId/dashboard` và `GET /v1/orgs/:orgId/orders` trên
 * Postgres thật và Tingee fake. Số bán tính Đơn `paid` theo `paid_at` (giờ Việt Nam), tiền là tiền đã nhận.
 */

const MAIN: TingeeCredential = { clientId: 'tg-orgsales-main-7c2a', secretToken: 'tg-orgsales-main-secret-Zx9Cv8Bn7' };
const account = fakeAccount({ accountName: 'LE THI HOA' });
const PAYOUT: PayoutSpec = {
  vaAccountNumber: String(account.vaAccountNumber),
  accountName: String(account.accountName),
  bankName: String(account.bankName),
};
const PRICE = 200_000;
const DAY_MS = 24 * 60 * 60 * 1000;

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
    { name: 'Vé thường', price: PRICE, capacity: 50 },
    { name: 'Vé mời', price: 0, capacity: 50 },
  ]);

/**
 * Người mua mới đặt `quantity` Vé của Hạng vé `tier` (0 có phí, 1 0đ). `pay`: `true` → IPN thành công cho Đơn có phí;
 * một số tiền → IPN với số tiền đó (khác tổng → Đơn `review`, mục Cần xử lý "Lệch số tiền"); `'expired'` → IPN hết hạn.
 */
async function place(
  org: Org,
  sale: SaleEvent,
  options: { tier?: number; quantity?: number; name?: string; pay?: boolean | number | 'expired' } = {},
) {
  const buyer = await signUp(h);
  const items = [{ ticketTypeId: sale.tiers[options.tier ?? 0]!.id, quantity: options.quantity ?? 1 }];
  const res = await postOrder(h, buyer, sale.event.slug, orderBody(items));
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const order = parseOrder(res.body);
  if (options.pay !== undefined && options.pay !== false) {
    const payload =
      options.pay === 'expired'
        ? fakeStatusIpnPayload(order.code, order.totalAmount, 'expired')
        : fakeIpnPayload(order.code, options.pay === true ? order.totalAmount : options.pay);
    await postIpn(h, await ipnKeyOf(h, org.orgId), signIpn(MAIN.secretToken, payload)).expect(200);
  }
  return { code: order.code, id: (await orderState(h, order.code)).id, buyer };
}

async function dashboardOf(org: Org, days?: number, cookie = org.owner.cookie): Promise<OrganizationDashboard> {
  const res = await h.http.get(`/v1/orgs/${org.orgId}/dashboard${days ? `?days=${days}` : ''}`).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return OrganizationDashboard.parse(res.body);
}

async function ordersOf(org: Org, query = '', cookie = org.owner.cookie): Promise<OrganizationOrderPage> {
  const res = await h.http.get(`/v1/orgs/${org.orgId}/orders${query}`).set('cookie', cookie);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  return OrganizationOrderPage.parse(res.body);
}

describe('giờ Việt Nam', () => {
  it('đầu ngày và ngày theo UTC+7', () => {
    // 2026-11-30T18:30Z = 01/12 01:30 giờ Việt Nam.
    const at = new Date('2026-11-30T18:30:00.000Z');
    expect(startOfVnDay(at).toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(vnDateOf(at)).toBe('2026-12-01');
    expect(startOfVnDay(new Date('2026-11-30T16:59:59.999Z')).toISOString()).toBe('2026-11-29T17:00:00.000Z');
  });
});

describe('GET /v1/orgs/:orgId/dashboard', () => {
  it('BTC chưa có Đơn: mọi số bằng 0, daily đủ số ngày (mặc định 30), danh sách rỗng', async () => {
    const org = await newOrg('CLB Chưa Bán');
    const body = await dashboardOf(org);
    expect(body.days).toBe(30);
    expect(body.totals).toEqual({ revenue: 0, paidOrders: 0, ticketsSold: 0 });
    expect(body.previous).toEqual({ revenue: 0, paidOrders: 0, ticketsSold: 0 });
    expect(body.daily).toHaveLength(30);
    expect(body.daily.at(-1)!.date).toBe(vnDateOf(new Date()));
    expect(body.daily.every((day) => day.revenue === 0 && day.paidOrders === 0)).toBe(true);
    expect(body).toMatchObject({ topEvents: [], recentOrders: [], pendingOrders: 0 });
    expect(body.checkin).toEqual({ checkedInCount: 0, validTicketCount: 0 });
    expect((await dashboardOf(org, 7)).daily).toHaveLength(7);
    expect((await dashboardOf(org, 90)).daily).toHaveLength(90);
  });

  it('chỉ tính Đơn paid theo paid_at; tiền, số Đơn, số Vé; kỳ trước; theo ngày; Sự kiện bán chạy; Đơn gần đây', async () => {
    const org = await newOrg('CLB Bán Chạy');
    const first = await saleEvent(org);
    const second = await saleEvent(org);
    const a = await place(org, first, { quantity: 2, pay: true });
    const b = await place(org, first, { tier: 1, quantity: 3 });
    const c = await place(org, second, { quantity: 1, pay: true });
    const pending = await place(org, second, { quantity: 4 });
    // Một Đơn đã thanh toán từ kỳ trước của khoảng 7 ngày (10 ngày trước) và vẫn trong khoảng 30 ngày.
    const old = await place(org, second, { quantity: 1, pay: true });
    await h.db.orm.execute(sql`UPDATE orders SET paid_at = now() - interval '10 days' WHERE id = ${old.id}`);

    const week = await dashboardOf(org, 7);
    expect(week.totals).toEqual({ revenue: 3 * PRICE, paidOrders: 3, ticketsSold: 6 });
    expect(week.previous).toEqual({ revenue: PRICE, paidOrders: 1, ticketsSold: 1 });
    const today = week.daily.at(-1)!;
    expect(today).toEqual({ date: vnDateOf(new Date()), revenue: 3 * PRICE, paidOrders: 3, ticketsSold: 6 });
    expect(week.daily.slice(0, -1).every((day) => day.paidOrders === 0)).toBe(true);
    expect(week.pendingOrders).toBe(1);
    expect(week.checkin).toEqual({ checkedInCount: 0, validTicketCount: 7 });
    expect(week.topEvents).toEqual([
      { eventId: first.event.id, name: first.event.name, revenue: 2 * PRICE, paidOrders: 2, ticketsSold: 5 },
      { eventId: second.event.id, name: second.event.name, revenue: PRICE, paidOrders: 1, ticketsSold: 1 },
    ]);
    expect(week.recentOrders.map((order) => order.code)).toEqual([old.code, pending.code, c.code, b.code, a.code]);
    expect(week.recentOrders[1]).toMatchObject({ eventId: second.event.id, ticketCount: 4, status: 'pending' });

    const month = await dashboardOf(org, 30);
    expect(month.totals).toEqual({ revenue: 4 * PRICE, paidOrders: 4, ticketsSold: 7 });
    const tenDaysAgo = vnDateOf(new Date(Date.now() - 10 * DAY_MS));
    expect(month.daily.find((day) => day.date === tenDaysAgo)).toMatchObject({ revenue: PRICE, paidOrders: 1 });
  });

  it('days lạ → 400; Thành viên Sự kiện (manager) → 403 FORBIDDEN_ROLE (org_reports.view chỉ Owner); người ngoài BTC → 403 NOT_A_MEMBER; chưa đăng nhập → 401', async () => {
    const org = await newOrg('CLB Quyền');
    const res = await h.http.get(`/v1/orgs/${org.orgId}/dashboard?days=14`).set('cookie', org.owner.cookie).expect(400);
    expect(ErrorResponse.parse(res.body).error.code).toBe('VALIDATION_FAILED');
    expect((await dashboardOf(org, 7)).days).toBe(7);
    const member = await signUpOrgMember(h, org.orgId, org.owner);
    const forbidden = await h.http.get(`/v1/orgs/${org.orgId}/dashboard`).set('cookie', member.cookie).expect(403);
    // Story 11.1: Tài khoản Thành viên bị `MemberAccountGuard` chặn trước (route ngoài danh sách, không kèm `details`).
    expect(ErrorResponse.parse(forbidden.body).error.code).toBe('FORBIDDEN_ROLE');
    const outsider = await signUp(h);
    const denied = await h.http.get(`/v1/orgs/${org.orgId}/dashboard`).set('cookie', outsider.cookie).expect(403);
    expect(ErrorResponse.parse(denied.body).error.code).toBe('NOT_A_MEMBER');
    await h.http.get(`/v1/orgs/${org.orgId}/dashboard`).expect(401);
  });
});

describe('GET /v1/orgs/:orgId/orders', () => {
  it('Đơn của mọi Sự kiện, mới nhất trước, kèm Sự kiện; lọc theo trạng thái, Sự kiện, ô tìm; phân trang; không lẫn BTC khác', async () => {
    const org = await newOrg('CLB Đơn Hàng');
    const other = await newOrg('CLB Khác');
    const first = await saleEvent(org);
    const second = await saleEvent(org);
    const foreign = await saleEvent(other);
    const a = await place(org, first, { quantity: 1, pay: true });
    const b = await place(org, second, { quantity: 2 });
    const c = await place(org, second, { tier: 1, quantity: 1 });
    await place(other, foreign, { tier: 1 });

    const all = await ordersOf(org);
    expect(all.orders.map((order) => order.code)).toEqual([c.code, b.code, a.code]);
    expect(all.total).toBe(3);
    expect(all.counts).toEqual({ all: 3, paid: 2, pending: 1, needs_action: 0, expired: 0, cancelled: 0, refunded: 0 });
    expect(all.orders[0]).toMatchObject({
      eventId: second.event.id,
      eventName: second.event.name,
      status: 'paid',
      buyerEmail: c.buyer.email,
      items: [{ ticketTypeName: 'Vé mời', quantity: 1 }],
    });

    expect((await ordersOf(org, '?status=paid')).orders.map((order) => order.code)).toEqual([c.code, a.code]);
    expect((await ordersOf(org, '?status=pending')).orders.map((order) => order.code)).toEqual([b.code]);
    expect((await ordersOf(org, `?eventId=${first.event.id}`)).orders.map((order) => order.code)).toEqual([a.code]);
    expect((await ordersOf(org, `?eventId=${second.event.id}&status=paid`)).orders.map((order) => order.code)).toEqual([
      c.code,
    ]);
    expect((await ordersOf(org, `?q=${b.code.toLowerCase()}`)).orders.map((order) => order.code)).toEqual([b.code]);
    expect((await ordersOf(org, `?q=${encodeURIComponent(a.buyer.email)}`)).orders.map((order) => order.code)).toEqual([
      a.code,
    ]);

    const page1 = await ordersOf(org, '?limit=2');
    expect(page1.orders.map((order) => order.code)).toEqual([c.code, b.code]);
    expect(page1.total).toBe(3);
    const page2 = await ordersOf(org, '?limit=2&page=2');
    expect(page2.orders.map((order) => order.code)).toEqual([a.code]);
    expect(page2.total).toBe(3);
    expect((await ordersOf(org, '?limit=2&page=3')).orders).toEqual([]);
    // Tổng theo bộ lọc; số của từng chip theo Sự kiện và ô tìm, không theo chip.
    const secondPaid = await ordersOf(org, `?eventId=${second.event.id}&status=paid`);
    expect(secondPaid.total).toBe(1);
    expect(secondPaid.counts).toMatchObject({ all: 2, paid: 1, pending: 1 });
  });

  it('chip "Cần xử lý" (mục open ở mọi Sự kiện của BTC) và "Hết hạn"; số của từng chip theo Sự kiện', async () => {
    const org = await newOrg('CLB Chip');
    const first = await saleEvent(org);
    const second = await saleEvent(org);
    const mismatch = await place(org, first, { pay: PRICE - 50_000 });
    const expired = await place(org, second, { pay: 'expired' });
    const free = await place(org, second, { tier: 1 });
    expect((await orderState(h, mismatch.code)).status).toBe('review');
    expect((await orderState(h, expired.code)).status).toBe('expired');

    const all = await ordersOf(org);
    expect(all.counts).toEqual({ all: 3, paid: 1, pending: 0, needs_action: 1, expired: 1, cancelled: 0, refunded: 0 });
    const needsAction = await ordersOf(org, '?status=needs_action');
    expect(needsAction.orders.map((order) => [order.code, order.status, order.review?.type])).toEqual([
      [mismatch.code, 'review', 'amount_mismatch'],
    ]);
    expect(needsAction.total).toBe(1);
    expect((await ordersOf(org, '?status=expired')).orders.map((order) => order.code)).toEqual([expired.code]);
    expect((await ordersOf(org, '?status=paid')).orders.map((order) => order.code)).toEqual([free.code]);

    const secondOnly = await ordersOf(org, `?eventId=${second.event.id}&status=needs_action`);
    expect(secondOnly).toMatchObject({ orders: [], total: 0 });
    expect(secondOnly.counts).toEqual({ all: 2, paid: 1, pending: 0, needs_action: 0, expired: 1, cancelled: 0, refunded: 0 });
  });

  it('eventId của BTC khác → 404 EVENT_NOT_FOUND; query sai → 400; người ngoài → 403 NOT_A_MEMBER; Thành viên Sự kiện (manager, kể cả lọc đúng Sự kiện của mình) → 403 FORBIDDEN_ROLE', async () => {
    const org = await newOrg('CLB Chặn');
    const other = await newOrg('CLB Lạ');
    const foreign = await saleEvent(other);
    const notFound = await h.http
      .get(`/v1/orgs/${org.orgId}/orders?eventId=${foreign.event.id}`)
      .set('cookie', org.owner.cookie)
      .expect(404);
    expect(ErrorResponse.parse(notFound.body).error.code).toBe('EVENT_NOT_FOUND');
    for (const query of ['?status=review', '?q=nguyen', '?eventId=abc', '?page=0', '?limit=101']) {
      const res = await h.http.get(`/v1/orgs/${org.orgId}/orders${query}`).set('cookie', org.owner.cookie);
      expect(res.status, query).toBe(400);
    }
    const denied = await h.http.get(`/v1/orgs/${org.orgId}/orders`).set('cookie', other.owner.cookie).expect(403);
    expect(ErrorResponse.parse(denied.body).error.code).toBe('NOT_A_MEMBER');
    const own = await saleEvent(org);
    const member = await signUpOrgMember(h, org.orgId, org.owner, { eventId: own.event.id });
    for (const query of ['', `?eventId=${own.event.id}`]) {
      const res = await h.http.get(`/v1/orgs/${org.orgId}/orders${query}`).set('cookie', member.cookie).expect(403);
      expect(ErrorResponse.parse(res.body).error.code, query).toBe('FORBIDDEN_ROLE');
    }
  });
});
