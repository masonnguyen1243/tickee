import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { JobQueue } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  IpnProcessor,
  PAYMENT_RECONCILIATION_STOPPED_ALERT,
  reconciliationSettings,
  ReconciliationWorker,
} from '../../src/modules/payment/index.js';
import { ReconcileOrderPayload } from '../../src/modules/ordering/reconciliation-jobs.js';
import { TINGEE_CLIENT, TINGEE_MASTER } from '../../src/modules/tingee/index.js';
import { OpsAlerts } from '../../src/platform/alerts/index.js';
import { Database, DATABASE } from '../../src/platform/db/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { TEST_CREDENTIAL_KEYS, TEST_MASTER } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { eventOnSale, orderBody, parseOrder, paidReadyOrg, postOrder, resetOrderRateLimit, type Org } from '../ordering/order-fixtures.js';
import { GET_ORDER_PATH, startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import { masterOnlyOrg, orderState, paymentEventsOf, postMasterIpn } from './ipn-fixtures.js';

/*
 * Đối soát bù bằng key Master (Task 8, đợt 2): Đơn của BTC có merchant con `ready` được tra bằng
 * `master.getGatewayOrder(merchantId, mã Đơn)` (key Master, body có `merchantId`), không cần credential riêng của BTC. BTC
 * không còn merchant `ready` mà còn credential thì đi đường cũ (`reconciliation.test.ts`); không có cả hai thì dừng kèm
 * cảnh báo `payment_reconciliation_stopped`.
 */

const PRICE = 150_000;

let fake: TingeeFake;
let h: Harness;
let boss: PgBoss;
let worker: ReconciliationWorker;
let a: Org & { merchantId: number };

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  boss = h.app.get<PgBoss>(BOSS);
  worker = new ReconciliationWorker(
    h.app.get<Database>(DATABASE),
    boss,
    h.app.get(TINGEE_CLIENT),
    h.app.get(TINGEE_MASTER),
    h.app.get(IpnProcessor),
    reconciliationSettings({ TINGEE_CREDENTIAL_KEYS: TEST_CREDENTIAL_KEYS, TINGEE_ORDER_STATUS_QUERY: true }),
    h.app.get(OpsAlerts),
  );
  a = await masterOnlyOrg(h, { name: 'CLB Đối soát Master', fake });
});
beforeEach(() => {
  fake.master.replies.length = 0;
});
afterAll(async () => {
  await h?.close();
  await fake?.close();
});

interface Placed {
  code: string;
  orderId: string;
  total: number;
}

async function place(own: Org, quantity = 2): Promise<Placed> {
  await resetOrderRateLimit(h);
  const sale = await eventOnSale(own, [{ name: 'Cờ nhanh', price: PRICE, capacity: 20 }]);
  const buyer = await signUp(h);
  const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity }])).expect(201);
  const order = parseOrder(res.body);
  const { id } = await orderState(h, order.code);
  return { code: order.code, orderId: id, total: quantity * PRICE };
}

async function jobOf(orderId: string) {
  const jobs = await boss.findJobs(JobQueue.PAYMENT_RECONCILE_ORDER, { data: { orderId } });
  expect(jobs).toHaveLength(1);
  return { id: jobs[0]!.id, data: ReconcileOrderPayload.parse(jobs[0]!.data) };
}

const lookupsOf = (code: string) => fake.calls(GET_ORDER_PATH).filter((r) => r.body.orderId === code);
const alertsOf = (code: string) =>
  h.logs.lines.filter((l) => l.orderCode === code && l.alert === PAYMENT_RECONCILIATION_STOPPED_ALERT);

describe('đối soát bằng key Master', () => {
  it('BTC không có credential riêng, IPN mất, nhà cung cấp báo success → Đơn paid (reconciliation); tra bằng key Master kèm merchantId', async () => {
    const placed = await place(a, 2);
    const paid = fake.markPaid(placed.code);
    const job = await jobOf(placed.orderId);

    expect(await worker.reconcile(job.data, job.id)).toEqual({ result: 'checked', gatewayStatus: 'success', branch: 'paid', next: null });

    expect(await orderState(h, placed.code)).toMatchObject({ status: 'paid', paid_source: 'reconciliation', tickets: 2 });
    expect(await paymentEventsOf(h, a.orgId, placed.code)).toMatchObject([
      { kind: 'payment', status: 'success', provider_transaction_code: paid.providerTransactionCode },
    ]);
    expect(lookupsOf(placed.code)).toMatchObject([
      { clientId: TEST_MASTER.clientId, signatureValid: true, body: { merchantId: a.merchantId, orderId: placed.code } },
    ]);
    expect(h.logs.text).not.toContain(TEST_MASTER.secretToken);
  });

  it('IPN chung tới trước rồi job chạy → Đơn đã chốt: không gọi nhà cung cấp', async () => {
    const placed = await place(a, 1);
    const paid = fake.markPaid(placed.code);
    await postMasterIpn(h, {
      requestId: randomUUID(),
      orderId: placed.code,
      amount: placed.total,
      paidAmount: placed.total,
      status: 'success',
      providerTransactionCode: paid.providerTransactionCode,
      merchantId: a.merchantId,
    }).expect(200);
    const job = await jobOf(placed.orderId);
    expect(await worker.reconcile(job.data, job.id)).toEqual({ result: 'skipped', reason: 'not_open' });
    expect(lookupsOf(placed.code)).toEqual([]);
  });

  it('link hết hạn trên nhà cung cấp → Đơn hết hạn như IPN trạng thái', async () => {
    const placed = await place(a, 1);
    fake.markExpired(placed.code);
    const job = await jobOf(placed.orderId);
    expect(await worker.reconcile(job.data, job.id)).toMatchObject({ result: 'checked', gatewayStatus: 'expired', branch: 'expired' });
    expect((await orderState(h, placed.code)).status).toBe('expired');
  });

  it('BTC có cả credential cũ lẫn merchant `ready` → vẫn tra bằng key Master (merchant ưu tiên)', async () => {
    const both = await paidReadyOrg(h, {
      name: 'CLB Có cả hai',
      credential: { clientId: 'tg-recon-both-5e6f', secretToken: 'tg-recon-both-secret-1q2w3e' },
      fake,
    });
    const placed = await place(both, 1);
    fake.markPaid(placed.code);
    const job = await jobOf(placed.orderId);
    expect(await worker.reconcile(job.data, job.id)).toMatchObject({ result: 'checked', gatewayStatus: 'success', branch: 'paid' });
    expect(lookupsOf(placed.code)).toMatchObject([{ clientId: TEST_MASTER.clientId, body: { merchantId: both.merchantId } }]);
  });

  it('nhà cung cấp không thấy đơn → tra lại cùng mốc (order_not_found), chưa dừng', async () => {
    const placed = await place(a, 1);
    // Link chưa từng có ở nhà cung cấp: xóa khỏi fake bằng cách hỏi mã Đơn khác? Dùng hồi đáp cài trước của Master.
    fake.master.replies.push({ code: '2004', message: 'Không tìm thấy đơn hàng' });
    const job = await jobOf(placed.orderId);
    expect(await worker.reconcile(job.data, job.id)).toMatchObject({ result: 'retry', error: 'order_not_found', failures: 1 });
  });

  it('key Master bị nhà cung cấp từ chối (mã 97) → dừng chuỗi, cảnh báo credential_invalid; secret không vào log', async () => {
    const placed = await place(a, 1);
    // Nhà cung cấp trả mã 97 (sai chữ ký): key Master không còn dùng được.
    fake.master.replies.push({ code: '97', message: 'Sai chữ ký' });
    const job = await jobOf(placed.orderId);
    expect(await worker.reconcile(job.data, job.id)).toEqual({ result: 'stopped', reason: 'credential_invalid', error: null });
    expect(alertsOf(placed.code)).toMatchObject([{ level: 50, reason: 'credential_invalid', organizationId: a.orgId }]);
    expect(h.logs.text).not.toContain(TEST_MASTER.secretToken);
  });
});

describe('BTC không còn merchant `ready` và không có credential', () => {
  it('dừng với cảnh báo payment_reconciliation_stopped (no_merchant); không gọi nhà cung cấp', async () => {
    const own = await masterOnlyOrg(h, { name: 'CLB Mất merchant', fake });
    const placed = await place(own, 1);
    // Merchant bị gỡ khỏi BTC (không còn `ready`) sau khi Đơn đã có link.
    await h.db.pool.query(
      `UPDATE organizations SET tingee_merchant_state = 'none', tingee_merchant_id = NULL WHERE id = $1`,
      [own.orgId],
    );
    const job = await jobOf(placed.orderId);
    expect(await worker.reconcile(job.data, job.id)).toEqual({ result: 'stopped', reason: 'no_merchant', error: null });
    expect(lookupsOf(placed.code)).toEqual([]);
    expect(alertsOf(placed.code)).toMatchObject([{ level: 50, reason: 'no_merchant', organizationId: own.orgId }]);
    const ops = await boss.findJobs(JobQueue.OPS_ALERT, {
      data: { kind: PAYMENT_RECONCILIATION_STOPPED_ALERT, subjects: [placed.code] },
    });
    expect(ops.map((j) => j.data)).toMatchObject([{ details: { reason: 'no_merchant', orderCode: placed.code } }]);
    expect(await orderState(h, placed.code)).toMatchObject({ status: 'pending' });
  });
});
