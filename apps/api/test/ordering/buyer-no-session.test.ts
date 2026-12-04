import { randomUUID } from 'node:crypto';
import { CheckoutForm, ErrorResponse, IDEMPOTENCY_KEY_HEADER } from '@tickee/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createHarness, newEmail, signUp, type Harness } from '../identity/harness.js';
import {
  buyerInput,
  eventOnSale,
  orderBody,
  ordersPath,
  paidReadyOrg,
  rejectingTingee,
  resetOrderRateLimit,
  type Org,
  type SaleEvent,
} from './order-fixtures.js';

/*
 * Người mua không còn phiên (spec 6.8): bốn đường của người mua đã đăng nhập không còn, checkout và tạo Đơn bỏ qua
 * session (người mua luôn là email nhập trong form), và Đơn chỉ đọc được bằng mã truy cập `k`.
 */

let h: Harness;
let org: Org;

beforeAll(async () => {
  h = await createHarness({}, { overrides: [rejectingTingee] });
  org = await paidReadyOrg(h);
});
beforeEach(async () => {
  await resetOrderRateLimit(h);
});
afterAll(async () => {
  await h.close();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const freeEvent = (): Promise<SaleEvent> => eventOnSale(org, [{ name: 'Vé mời', price: 0, capacity: 50 }]);

describe('các đường đã gỡ', () => {
  it('đăng nhập mã email và tạo BTC rời (POST /v1/orgs, /v1/identity/otp, /otp/verify) không còn: 404 kể cả khi có phiên', async () => {
    const user = await signUp(h);
    for (const path of ['/v1/orgs', '/v1/identity/otp', '/v1/identity/otp/verify']) {
      for (const cookie of [undefined, user.cookie]) {
        const req = h.http.post(path);
        const res = await (cookie ? req.set('cookie', cookie) : req).send({ email: newEmail(), otp: '123456', name: 'BTC', contactPhone: '0901234567' });
        expect(res.status, `POST ${path}`).toBe(404);
        expect(errorOf(res.body).code).toBe('NOT_FOUND');
      }
    }
  });

  it('bốn đường của người mua đã đăng nhập: trả 404 NOT_FOUND kể cả khi có phiên hợp lệ, với mọi phương thức', async () => {
    const user = await signUp(h);
    const code = 'TK8F3Q2AXM';
    const routes: Array<['get' | 'post', string]> = [
      ['get', `/v1/me/orders/${code}`],
      ['get', `/v1/me/orders/${code}/live`],
      ['post', `/v1/me/orders/${code}/payment-link`],
      ['post', `/v1/me/tickets/${randomUUID()}/share-link`],
    ];
    for (const [method, path] of routes) {
      const res = await h.http[method](path).set('cookie', user.cookie);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(404);
      expect(errorOf(res.body).code).toBe('NOT_FOUND');
    }
  });
});

describe('checkout và tạo Đơn bỏ qua phiên', () => {
  it('GET checkout có cookie của người đã từng mua: form trống như người lạ, không tự điền tên, SĐT, email từ tài khoản hay Đơn cũ', async () => {
    const sale = await freeEvent();
    const buyer = await signUp(h);
    await h.http
      .post(ordersPath(sale.event.slug))
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
      .send(orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }], { buyer: { ...buyerInput, email: buyer.email } }))
      .expect(201);

    const anonymous = await h.http.get(`/v1/events/${sale.event.slug}/checkout`).expect(200);
    const withSession = await h.http
      .get(`/v1/events/${sale.event.slug}/checkout`)
      .set('cookie', buyer.cookie)
      .expect(200);
    expect(CheckoutForm.parse(withSession.body).buyer).toEqual({ name: '', phone: null, email: '', gender: null, age: null });
    expect(withSession.body).toEqual(anonymous.body);
    expect(withSession.headers['cache-control']).toBe('no-store');
  });

  it('POST Đơn có cookie của A nhưng email trong form của B: Đơn gắn users.id của B, không phải của A', async () => {
    const sale = await freeEvent();
    const a = await signUp(h);
    const emailB = newEmail();
    const res = await h.http
      .post(ordersPath(sale.event.slug))
      .set('cookie', a.cookie)
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
      .send(orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }], { buyer: { ...buyerInput, email: emailB } }));
    expect(res.status, res.text).toBe(201);
    const { rows } = await h.db.pool.query<{ user_id: string; email: string }>(
      `SELECT o.user_id, u.email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.code = $1`,
      [res.body.code],
    );
    expect(rows[0]!.email).toBe(emailB);
    expect(rows[0]!.user_id).not.toBe(a.userId);
  });

  it('POST Đơn có cookie nhưng không có email trong form → 400 tại buyer.email, không lấy email của phiên', async () => {
    const sale = await freeEvent();
    const a = await signUp(h);
    const res = await h.http
      .post(ordersPath(sale.event.slug))
      .set('cookie', a.cookie)
      .set(IDEMPOTENCY_KEY_HEADER, randomUUID())
      .send(orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }]));
    expect(res.status).toBe(400);
    const issues = (errorOf(res.body).details as { issues: { path: string }[] }).issues.map((i) => i.path);
    expect(issues).toContain('buyer.email');
  });
});
