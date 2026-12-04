import { ErrorResponse, JobQueue, TINGEE_IPN_PATH } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { urlValidationToken } from '../../src/modules/tingee/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { IpnFailureMonitor } from '../../src/modules/payment/ipn-failure-alert.js';
import { TEST_MASTER } from '../helpers.js';
import { bankLinkOrg } from '../organizer/bank-link-fixtures.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { eventOnSale, orderBody, parseOrder, paidReadyOrg, postOrder, resetOrderRateLimit, type Org } from '../ordering/order-fixtures.js';
import { fakeIpnPayload, fakeStatusIpnPayload, signIpn, startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import {
  ACK_TEXT,
  expectInvariants,
  ipnPath,
  masterOnlyOrg,
  orderState,
  paymentEventsOf,
  postMasterIpn,
  reviewItemsOf,
} from './ipn-fixtures.js';

/*
 * IPN chung (Task 8, đợt 2): `POST /v1/payments/tingee/ipn`, một URL cho mọi BTC, ký bằng secret Master, BTC tìm theo
 * `merchantId` của merchant con (`ready`). Máy trạng thái của Đơn vẫn do `IpnProcessor` (đã có test ở `ipn*.test.ts`
 * cho đường cũ theo `ipnKey`); ở đây kiểm cửa vào: chữ ký, định tuyến theo `merchantId`, cách từ chối và log chẩn đoán.
 */

const PRICE = 150_000;
const SECRET_OTHER = 'secret-khac-hoan-toan-0123456789';

let fake: TingeeFake;
let h: Harness;
let boss: PgBoss;
let a: Org & { merchantId: number };
let b: Org & { merchantId: number };

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  boss = h.app.get<PgBoss>(BOSS);
  a = await masterOnlyOrg(h, { name: 'CLB Cờ vua Quận 3', fake });
  b = await masterOnlyOrg(h, { name: 'CLB Cầu lông Quận 7', fake });
});
afterAll(async () => {
  await h?.close();
  await fake?.close();
});

interface Placed {
  code: string;
  orderId: string;
  eventId: string;
  total: number;
}

/** Người mua mới đặt `quantity` Vé ở một Sự kiện mới của `own`; Đơn `pending` có link (tạo qua key Master). */
async function place(own: Org, quantity = 2): Promise<Placed> {
  await resetOrderRateLimit(h);
  const sale = await eventOnSale(own, [{ name: 'Cờ nhanh', price: PRICE, capacity: 20 }]);
  const buyer = await signUp(h);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity }])).expect(201);
  const order = parseOrder(res.body);
  const { id } = await orderState(h, order.code);
  return { code: order.code, orderId: id, eventId: sale.event.id, total: quantity * PRICE };
}

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

/** Dòng log `warn` từ chối của endpoint IPN chung (lý do `reason`). */
const rejections = (reason: string) =>
  h.logs.lines.filter((l) => l.level === 40 && l.reason === reason && String(l.msg).startsWith('Từ chối IPN chung'));

describe('đường đi đúng', () => {
  it('ký bằng secret Master, merchantId của BTC → 200 ACK, Đơn paid (nguồn ipn), event gắn đúng BTC', async () => {
    const placed = await place(a, 2);
    const payload = fakeIpnPayload(placed.code, placed.total, { merchantId: a.merchantId });
    const res = await postMasterIpn(h, payload).expect(200);
    expect(res.text).toBe(ACK_TEXT);
    expect(await orderState(h, placed.code)).toMatchObject({ status: 'paid', paid_source: 'ipn', tickets: 2 });
    expect(await paymentEventsOf(h, a.orgId, placed.code)).toMatchObject([
      { kind: 'payment', status: 'success', order_id: placed.orderId, merchant_id: String(a.merchantId) },
    ]);
    await expectInvariants(h, placed.eventId);
  });

  it('merchantId dạng chuỗi số cũng được; IPN lặp → ACK, chỉ một event', async () => {
    const placed = await place(a, 1);
    const payload = fakeIpnPayload(placed.code, placed.total, { merchantId: String(a.merchantId) });
    await postMasterIpn(h, payload).expect(200);
    const again = await postMasterIpn(h, payload).expect(200);
    expect(again.text).toBe(ACK_TEXT);
    expect(await paymentEventsOf(h, a.orgId, placed.code)).toHaveLength(1);
    expect(await orderState(h, placed.code)).toMatchObject({ status: 'paid', tickets: 1 });
  });

  it('IPN trạng thái expired của merchant → Đơn pending hết hạn', async () => {
    const placed = await place(a, 1);
    await postMasterIpn(h, fakeStatusIpnPayload(placed.code, placed.total, 'expired', { merchantId: a.merchantId })).expect(200);
    expect((await orderState(h, placed.code)).status).toBe('expired');
  });

  it('webhook balance-change ký đúng → ACK, không lưu gì', async () => {
    const before = (await paymentEventsOf(h, a.orgId)).length;
    const body = JSON.stringify({ transactionCode: 'SMLT1', amount: 30000, type: 'credit', vaAccountNumber: '960000001' });
    const res = await postMasterIpn(h, body, { headers: { 'webhook-type': 'balance-change' } }).expect(200);
    expect(res.text).toBe(ACK_TEXT);
    expect((await paymentEventsOf(h, a.orgId)).length).toBe(before);
  });
});

describe('định tuyến theo merchantId (Review Focus 3)', () => {
  it('merchantId của A nhưng orderId của B → Đơn của B không đổi; A có mục unmatched; trả 00', async () => {
    const orderOfB = await place(b, 1);
    const itemsBefore = await reviewItemsOf(h, { organizationId: b.orgId });
    const payload = fakeIpnPayload(orderOfB.code, orderOfB.total, { merchantId: a.merchantId });
    const res = await postMasterIpn(h, payload).expect(200);
    expect(res.text).toBe(ACK_TEXT);

    expect(await orderState(h, orderOfB.code)).toMatchObject({ status: 'pending', tickets: 0, paid_at: null });
    expect(await reviewItemsOf(h, { organizationId: b.orgId })).toEqual(itemsBefore);
    expect(await paymentEventsOf(h, b.orgId, orderOfB.code)).toEqual([]);
    const events = await paymentEventsOf(h, a.orgId, orderOfB.code);
    expect(events).toMatchObject([{ order_id: null, kind: 'payment' }]);
    expect(await reviewItemsOf(h, { paymentEventId: events[0]!.id })).toMatchObject([
      { organization_id: a.orgId, type: 'unmatched', order_id: null },
    ]);
    await expectInvariants(h, orderOfB.eventId);
  });

  it('merchantId lạ → 200 ACK, không động tới Đơn nào, không payment_events; log error + cảnh báo vận hành payment_unmatched', async () => {
    const own = await place(a, 1);
    const unknown = 987_654_321;
    const payload = fakeIpnPayload(own.code, own.total, { merchantId: unknown });
    const res = await postMasterIpn(h, payload).expect(200);
    expect(res.text).toBe(ACK_TEXT);

    expect(await orderState(h, own.code)).toMatchObject({ status: 'pending', tickets: 0 });
    expect(await paymentEventsOf(h, a.orgId, own.code)).toEqual([]);
    const logged = h.logs.lines.filter((l) => l.alert === 'payment_unmatched' && l.merchantId === unknown);
    expect(logged).toMatchObject([{ level: 50, merchantId: unknown, orderCode: own.code }]);
    const subject = `merchant:${unknown}:${String(payload.providerTransactionCode)}`;
    const jobs = await boss.findJobs(JobQueue.OPS_ALERT, { data: { kind: 'payment_unmatched', subjects: [subject] } });
    expect(jobs.map((j) => j.data)).toEqual([
      {
        kind: 'payment_unmatched',
        count: 1,
        subjects: [subject],
        details: {
          merchantId: unknown,
          orderCode: own.code,
          providerTransactionCode: String(payload.providerTransactionCode),
          status: 'success',
          reason: 'merchant_unknown',
        },
      },
    ]);
  });

  it('merchant của BTC đang conflict (không phải merchant của BTC nào) → coi như lạ: ACK, không đổi gì', async () => {
    const own = await place(a, 1);
    const conflict = await bankLinkOrg(h, fake, 'conflict');
    const payload = fakeIpnPayload(own.code, own.total, { merchantId: conflict.merchantId! });
    const res = await postMasterIpn(h, payload).expect(200);
    expect(res.text).toBe(ACK_TEXT);
    expect(await orderState(h, own.code)).toMatchObject({ status: 'pending', tickets: 0 });
    expect(await paymentEventsOf(h, conflict.orgId)).toEqual([]);
    expect(await paymentEventsOf(h, a.orgId, own.code)).toEqual([]);
  });
});

describe('chữ ký và hình dạng', () => {
  it('ký bằng secret khác, thiếu chữ ký hoặc timestamp lệch → 401 IPN_SIGNATURE_INVALID; Đơn không đổi', async () => {
    const placed = await place(a, 1);
    const payload = fakeIpnPayload(placed.code, placed.total, { merchantId: a.merchantId });
    const wrong = await postMasterIpn(h, payload, { secret: SECRET_OTHER }).expect(401);
    expect(errorOf(wrong.body).code).toBe('IPN_SIGNATURE_INVALID');
    await postMasterIpn(h, payload, { headers: { 'x-signature': undefined } }).expect(401);
    await postMasterIpn(h, payload, { at: new Date(Date.now() - 3_600_000) }).expect(401);
    expect(await orderState(h, placed.code)).toMatchObject({ status: 'pending', tickets: 0 });
    expect(await paymentEventsOf(h, a.orgId, placed.code)).toEqual([]);
  });

  it('thiếu merchantId → 400 VALIDATION_FAILED (chữ ký đúng); không lưu gì', async () => {
    const placed = await place(a, 1);
    const { merchantId: _omit, ...withoutMerchant } = fakeIpnPayload(placed.code, placed.total);
    const res = await postMasterIpn(h, withoutMerchant).expect(400);
    expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    expect(await paymentEventsOf(h, a.orgId, placed.code)).toEqual([]);
    expect(await orderState(h, placed.code)).toMatchObject({ status: 'pending' });
  });

  it('body không phải JSON hoặc sai schema (chữ ký đúng) → 400', async () => {
    await postMasterIpn(h, '{"orderId":').expect(400);
    await postMasterIpn(h, JSON.stringify({ merchantId: a.merchantId, orderId: '', status: 'success' })).expect(400);
  });

  it('body lớn hơn 64 KB → 413', async () => {
    const big = JSON.stringify({ merchantId: a.merchantId, pad: 'x'.repeat(70 * 1024) });
    await postMasterIpn(h, big).expect(413);
  });

  it('đường cũ theo ipnKey lạ vẫn 404', async () => {
    const signed = signIpn(TEST_MASTER.secretToken, fakeIpnPayload('TG-0000-0000', 1000, { merchantId: a.merchantId }));
    await h.http.post(ipnPath('abc')).set(signed.headers).send(signed.body).expect(404);
  });
});

describe('xác thực URL bằng secret Master', () => {
  const validation = (fields: Record<string, unknown>) =>
    h.http.post(TINGEE_IPN_PATH).set({ 'content-type': 'application/json', 'webhook-type': 'url-validation' }).send(JSON.stringify(fields));

  it('clientId Master + timestamp gần → trả plainToken và encryptedToken ký bằng secret Master', async () => {
    const res = await validation({ event: 'url-validation', plainToken: 'abc123', clientId: TEST_MASTER.clientId, timestamp: Date.now() }).expect(200);
    expect(res.body).toEqual({ plainToken: 'abc123', encryptedToken: urlValidationToken(TEST_MASTER.secretToken, 'abc123') });
  });

  it('thiếu hoặc sai clientId, timestamp cũ → 400, không kèm token', async () => {
    for (const fields of [
      { plainToken: 'abc123', timestamp: Date.now() },
      { plainToken: 'abc123', clientId: 'client-la', timestamp: Date.now() },
      { plainToken: 'abc123', clientId: TEST_MASTER.clientId, timestamp: Date.now() - 3_600_000 },
    ]) {
      const res = await validation(fields).expect(400);
      expect(JSON.stringify(res.body)).not.toContain('encryptedToken');
    }
  });
});

describe('chẩn đoán khi từ chối: chỉ TÊN trường và header, không giá trị', () => {
  const SIGNATURE_TEXT = 'chu-ky-khong-bao-gio-duoc-log';
  const EMAIL = 'nguoi-tra-bi-mat@vidu.vn';

  it('401: log một dòng warn nêu lý do, tên trường của body và tên header; không có giá trị, body, chữ ký, secret', async () => {
    const payload = fakeIpnPayload('TG-1111-2222', 5000, { merchantId: a.merchantId, customerEmail: EMAIL, extraField: 'gia-tri-la' });
    const before = rejections('bad_signature').length;
    await postMasterIpn(h, payload, { secret: SECRET_OTHER, headers: { 'x-signature': SIGNATURE_TEXT, 'x-diag-header': 'v' } }).expect(401);
    const lines = rejections('bad_signature');
    expect(lines).toHaveLength(before + 1);
    const line = lines.at(-1)!;
    expect(line.bodyFields).toEqual(expect.arrayContaining(['merchantId', 'orderId', 'status', 'customerEmail', 'extraField']));
    expect(line.headerNames).toEqual(expect.arrayContaining(['x-signature', 'x-request-timestamp', 'content-type', 'x-diag-header']));
    for (const secret of [SIGNATURE_TEXT, EMAIL, 'gia-tri-la', SECRET_OTHER, TEST_MASTER.secretToken]) {
      expect(h.logs.text).not.toContain(secret);
    }
  });

  it('400 thiếu merchantId: log nêu lý do missing_merchant_id và tên trường có mặt', async () => {
    const { merchantId: _omit, ...payload } = fakeIpnPayload('TG-1111-3333', 5000, { orgNote: 'giá-trị-riêng' });
    await postMasterIpn(h, payload).expect(400);
    const line = rejections('missing_merchant_id').at(-1)!;
    expect(line).toBeDefined();
    expect(line.bodyFields).toEqual(expect.arrayContaining(['orderId', 'status']));
    expect(line.bodyFields).not.toContain('merchantId');
    expect(h.logs.text).not.toContain('giá-trị-riêng');
  });

  it('400 body sai dạng: log nêu invalid_payload kèm tên trường lỗi', async () => {
    await postMasterIpn(h, JSON.stringify({ merchantId: a.merchantId, orderId: 'TG-1111-4444', status: 'success' })).expect(400);
    const line = rejections('invalid_payload').at(-1)!;
    expect(line).toBeDefined();
    expect(line.fields).toEqual(expect.arrayContaining(['providerTransactionCode', 'paidAmount']));
  });

  it('chữ ký sai chỉ đếm cho cảnh báo ipn_failures khi request tự nhận là key Master (x-client-id)', async () => {
    const monitor = h.app.get(IpnFailureMonitor);
    const payload = fakeIpnPayload('TG-1111-5555', 5000, { merchantId: a.merchantId });
    const before = monitor.counts().signature;
    await postMasterIpn(h, payload, { secret: SECRET_OTHER }).expect(401);
    expect(monitor.counts().signature).toBe(before);
    await postMasterIpn(h, payload, { secret: SECRET_OTHER, headers: { 'x-client-id': TEST_MASTER.clientId } }).expect(401);
    expect(monitor.counts().signature).toBe(before + 1);
  });

  it('chữ ký đúng mà body hỏng (400) đếm invalid_body', async () => {
    const monitor = h.app.get(IpnFailureMonitor);
    const before = monitor.counts().invalid_body;
    await postMasterIpn(h, '{"orderId":').expect(400);
    expect(monitor.counts().invalid_body).toBe(before + 1);
  });
});

describe('BTC cũ vẫn có đường riêng', () => {
  it('BTC còn credential + ipnKey vẫn nhận IPN qua /ipn/:ipnKey (không đổi)', async () => {
    const legacy = await paidReadyOrg(h, {
      name: 'CLB Bơi cũ',
      credential: { clientId: 'tg-shared-legacy-1a2b', secretToken: 'tg-shared-legacy-secret-9z8y7x' },
    });
    const { rows } = await h.db.pool.query<{ key: string }>('SELECT tingee_ipn_key AS key FROM organizations WHERE id = $1', [legacy.orgId]);
    const signed = signIpn('tg-shared-legacy-secret-9z8y7x', fakeStatusIpnPayload('TG-0000-0001', 5000, 'expired'));
    const res = await h.http.post(ipnPath(rows[0]!.key)).set(signed.headers).send(signed.body).expect(200);
    expect(res.text).toBe(ACK_TEXT);
  });
});
