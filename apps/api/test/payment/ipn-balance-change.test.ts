import { ErrorResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isBalanceChangeWebhook } from '../../src/modules/payment/ipn.controller.js';
import { IpnFailureMonitor } from '../../src/modules/payment/ipn-failure-alert.js';
import { tingeeTimestamp, type TingeeCredential } from '../../src/modules/tingee/index.js';
import { createHarness, type Harness } from '../identity/harness.js';
import { ipnKeyOf, linkPayoutAccount, paidReadyOrg, type Org } from '../ordering/order-fixtures.js';
import { fakeIpnPayload, signIpn } from '../tingee-fake/server.js';
import { ACK_TEXT, ipnPath, paymentEventsOf, reviewItemsOf } from './ipn-fixtures.js';

/*
 * Webhook biến động số dư của Tingee (kênh "QR code", `webhook-type: balance-change`) gửi tới URL IPN khi BTC gắn URL
 * cho cả kênh này: cùng giao dịch đã báo qua IPN `payment-link`. Ký đúng → 200 ACK, không parse, không lưu, không đếm
 * vào `IpnFailureMonitor`; ký sai → 401 như IPN. Body theo đúng hình dạng webhook thật ở UAT (30/11/2026), giá trị giả.
 */

const MAIN: TingeeCredential = { clientId: 'tg-balchg-main-7d2e', secretToken: 'tg-balchg-main-secret-Mn4Bv5Cx6' };
const NEXT: TingeeCredential = { clientId: 'tg-balchg-next-3a8f', secretToken: 'tg-balchg-next-secret-Qw7Er8Ty9' };
const OTHER_SECRET = 'tg-balchg-other-secret-Zx1Lk2Jh3';

/** Số tài khoản và nội dung chuyển khoản giả: không được xuất hiện trong log. */
const ACCOUNT_NUMBER = '96247000012345';
const CONTENT = 'TG 8858 47976CC9';

/** Body như webhook `balance-change` thật (thứ tự khóa của Tingee), giá trị giả. */
const balanceChangeBody = (transactionCode = 'SMLT17960000000000001') =>
  JSON.stringify({
    clientId: MAIN.clientId,
    transactionCode,
    amount: 30000,
    content: CONTENT,
    type: 'credit',
    bank: 'ACB',
    bankBin: '970416',
    accountNumber: ACCOUNT_NUMBER,
    vaAccountNumber: ACCOUNT_NUMBER,
    transactionDate: '20261130122331',
    additionalData: [{ name: 'bankTransactionDate', value: '20261130122331' }],
  });

let h: Harness;
let monitor: IpnFailureMonitor;
let org: Org;
let ipnKey: string;
/** BTC đã đổi key `MAIN` → `NEXT`: `MAIN` là credential đã thay. */
let rotated: Org;
let rotatedKey: string;

beforeAll(async () => {
  h = await createHarness({});
  monitor = h.app.get(IpnFailureMonitor);
  org = await paidReadyOrg(h, { name: 'CLB Cầu lông Thủ Đức', credential: MAIN });
  ipnKey = await ipnKeyOf(h, org.orgId);

  rotated = await paidReadyOrg(h, { name: 'CLB Bóng rổ Quận 7', credential: MAIN });
  rotatedKey = await ipnKeyOf(h, rotated.orgId);
  await h.db.orm.execute(sql`
    UPDATE payout_accounts SET is_default = false, retired_at = now() WHERE organization_id = ${rotated.orgId}`);
  await h.db.orm.execute(sql`
    UPDATE tingee_credentials SET retired_at = now() WHERE organization_id = ${rotated.orgId} AND retired_at IS NULL`);
  await linkPayoutAccount(rotated, NEXT);
});
afterAll(async () => {
  await h?.close();
});

const post = (body: string, secret: string, webhookType: string, key = ipnKey) => {
  const signed = signIpn(secret, body);
  return h.http
    .post(ipnPath(key))
    .set({ ...signed.headers, 'webhook-type': webhookType, 'x-client-id': MAIN.clientId })
    .send(signed.body);
};

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

const ignoredLogs = (organizationId = org.orgId) =>
  h.logs.lines.filter(
    (line) =>
      line.organizationId === organizationId &&
      line.webhookType === 'balance-change' &&
      line.level === 30 &&
      String(line.msg).startsWith('Bỏ qua webhook biến động số dư'),
  );

/** Số dòng `payment_events` và `review_items` của BTC. */
async function storedRows(): Promise<[number, number]> {
  return [
    (await paymentEventsOf(h, org.orgId)).length,
    (await reviewItemsOf(h, { organizationId: org.orgId })).length,
  ];
}

describe('webhook balance-change', () => {
  it('ký đúng → 200 ACK; không lưu, không đếm lỗi; log info (retiredKey: false)', async () => {
    const rowsBefore = await storedRows();
    const failuresBefore = monitor.counts();
    const logsBefore = ignoredLogs().length;

    const res = await post(balanceChangeBody(), MAIN.secretToken, 'balance-change').expect(200);
    expect(res.text).toBe(ACK_TEXT);

    expect(await storedRows()).toEqual(rowsBefore);
    expect(monitor.counts()).toEqual(failuresBefore);
    expect(ignoredLogs()).toHaveLength(logsBefore + 1);
    expect(ignoredLogs().at(-1)!.retiredKey).toBe(false);
  });

  it('header không phân biệt hoa thường; body không phải JSON vẫn ACK (không parse)', async () => {
    const rowsBefore = await storedRows();
    const failuresBefore = monitor.counts();
    for (const webhookType of ['Balance-Change', 'BALANCE-CHANGE']) {
      const res = await post(balanceChangeBody('SMLT17960000000000002'), MAIN.secretToken, webhookType);
      expect(res.status, webhookType).toBe(200);
      expect(res.text, webhookType).toBe(ACK_TEXT);
    }
    const res = await post('{"transactionCode":', MAIN.secretToken, 'balance-change').expect(200);
    expect(res.text).toBe(ACK_TEXT);
    expect(await storedRows()).toEqual(rowsBefore);
    expect(monitor.counts()).toEqual(failuresBefore);
  });

  it('chỉ khớp secret của credential đã thay → vẫn ACK (không có gì đổi), log ghi retiredKey: true', async () => {
    const failuresBefore = monitor.counts();
    const logsBefore = ignoredLogs(rotated.orgId).length;
    const res = await post(balanceChangeBody('SMLT17960000000000003'), MAIN.secretToken, 'balance-change', rotatedKey);
    expect(res.status).toBe(200);
    expect(res.text).toBe(ACK_TEXT);
    expect(monitor.counts()).toEqual(failuresBefore);
    expect(ignoredLogs(rotated.orgId)).toHaveLength(logsBefore + 1);
    expect(ignoredLogs(rotated.orgId).at(-1)!.retiredKey).toBe(true);
  });

  it('ký sai hay thiếu chữ ký → 401 IPN_SIGNATURE_INVALID, đếm signature như IPN', async () => {
    const before = monitor.counts();
    const wrong = await post(balanceChangeBody(), OTHER_SECRET, 'balance-change');
    expect(wrong.status).toBe(401);
    expect(errorOf(wrong.body).code).toBe('IPN_SIGNATURE_INVALID');

    // Timestamp hợp lệ, không có `x-signature`: dừng ở `signature_missing` (không phải `timestamp_missing`).
    const unsigned = await h.http
      .post(ipnPath(ipnKey))
      .set({
        'content-type': 'application/json',
        'webhook-type': 'balance-change',
        'x-request-timestamp': tingeeTimestamp(new Date()),
      })
      .send(balanceChangeBody());
    expect(unsigned.status).toBe(401);
    expect(errorOf(unsigned.body).code).toBe('IPN_SIGNATURE_INVALID');

    expect(monitor.counts()).toEqual({ ...before, failures: before.failures + 2, signature: before.signature + 2 });
    const rejected = h.logs.lines.filter((line) => line.organizationId === org.orgId && line.level === 40);
    expect(rejected.at(-2)).toMatchObject({ reason: 'signature_mismatch', webhookType: 'balance-change' });
    expect(rejected.at(-1)).toMatchObject({ reason: 'signature_missing', webhookType: 'balance-change' });
  });

  it('IPN payment-link giữ nguyên: ký đúng → 200 ACK và được lưu; body balance-change gửi kèm webhook-type khác → 400 như cũ', async () => {
    const code = 'TK7BC00001';
    const ipn = signIpn(MAIN.secretToken, fakeIpnPayload(code, 30_000));
    const res = await h.http
      .post(ipnPath(ipnKey))
      .set({ ...ipn.headers, 'webhook-type': 'payment-link' })
      .send(ipn.body)
      .expect(200);
    expect(res.text).toBe(ACK_TEXT);
    expect(await paymentEventsOf(h, org.orgId, code)).toHaveLength(1);

    const before = monitor.counts();
    const mislabeled = await post(balanceChangeBody(), MAIN.secretToken, 'payment-link');
    expect(mislabeled.status).toBe(400);
    expect(monitor.counts()).toEqual({ ...before, failures: before.failures + 1, invalid_body: before.invalid_body + 1 });
    const invalid = h.logs.lines.filter((line) => line.organizationId === org.orgId && line.level === 50);
    expect(invalid.at(-1)).toMatchObject({ reason: 'invalid_payload', webhookType: 'payment-link' });
  });

  it('mọi nhánh ở trên (ACK, 401, 400) không log số tài khoản hay nội dung chuyển khoản', () => {
    expect(h.logs.text).not.toContain(ACCOUNT_NUMBER);
    expect(h.logs.text).not.toContain(CONTENT);
  });
});

describe('isBalanceChangeWebhook', () => {
  it('chỉ đúng với balance-change (hoa thường, khoảng trắng hai đầu bất kỳ)', () => {
    expect(isBalanceChangeWebhook('balance-change')).toBe(true);
    expect(isBalanceChangeWebhook(' Balance-Change ')).toBe(true);
    expect(isBalanceChangeWebhook('payment-link')).toBe(false);
    expect(isBalanceChangeWebhook('url-validation')).toBe(false);
    expect(isBalanceChangeWebhook('balance-change-x')).toBe(false);
    expect(isBalanceChangeWebhook(undefined)).toBe(false);
  });
});
