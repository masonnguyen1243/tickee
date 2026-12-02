import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { TINGEE_BANK_LINK_WEBHOOK_PATH } from '@tickee/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { urlValidationToken } from '../../src/modules/tingee/index.js';
import { TEST_MASTER } from '../helpers.js';
import { createHarness, type Harness } from '../identity/harness.js';
import {
  accountRows,
  bankLinkOrg,
  bankLinkWebhook,
  defaultChangeJobs,
  expectError,
} from '../organizer/bank-link-fixtures.js';
import { fakeAccount, startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';

/*
 * Webhook Bank Link chung (Task 5, đợt 2): `POST /v1/payments/tingee/bank-link`, `@Public`, byte thô, ký bằng secret
 * Master. Organizer chỉ tìm được qua `merchantId` của merchant con (không bao giờ qua `metadata`). Chữ ký đúng thì luôn
 * ACK `00`, kể cả khi không kích hoạt gì; chỉ timestamp hoặc chữ ký sai mới 401.
 */

let fake: TingeeFake;
let h: Harness;
let api: Server;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  api = createServer(h.app.getHttpAdapter().getInstance());
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  fake.master.bankLinkWebhookUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}${TINGEE_BANK_LINK_WEBHOOK_PATH}`;
});
afterAll(async () => {
  api.closeAllConnections();
  await new Promise<void>((resolve) => api.close(() => resolve()));
  await h.close();
  await fake.close();
});
beforeEach(() => {
  fake.reset();
});

const post = (webhook: { body: string; headers: Record<string, string> }) =>
  h.http.post(TINGEE_BANK_LINK_WEBHOOK_PATH).set(webhook.headers).send(webhook.body);

const ACK = { code: '00', message: 'Success' };

describe('chữ ký', () => {
  it('chữ ký sai, thiếu hoặc timestamp lệch → 401 IPN_SIGNATURE_INVALID, không kích hoạt gì', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const fields = { merchantId: org.merchantId!, vaAccountNumber: account.vaAccountNumber };
    expectError(await post(bankLinkWebhook(fields, { secret: 'sai-secret' })), 401, 'IPN_SIGNATURE_INVALID');
    expectError(await post(bankLinkWebhook(fields, { at: new Date(Date.now() - 3_600_000) })), 401, 'IPN_SIGNATURE_INVALID');
    const unsigned = bankLinkWebhook(fields);
    delete unsigned.headers['x-signature'];
    expectError(await post(unsigned), 401, 'IPN_SIGNATURE_INVALID');
    expect(await accountRows(h, org.orgId)).toEqual([]);
  });

  it('ký bằng secret của merchant thường (không phải Master) → 401', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const res = await post(bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: account.vaAccountNumber }, { secret: 'tg-secret-main-Zx9Yw8Vu7' }));
    expectError(res, 401, 'IPN_SIGNATURE_INVALID');
  });
});

describe('kích hoạt', () => {
  it('đúng chữ ký → kích hoạt: một dòng mặc định do Owner tạo, một job email; gửi lặp vẫn một dòng', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const webhook = bankLinkWebhook({
      merchantId: org.merchantId!,
      vaAccountNumber: account.vaAccountNumber,
      merchantAccountNumberId: account.merchantAccountNumberId,
    });
    for (let i = 0; i < 3; i += 1) {
      const res = await post(webhook);
      expect(res.status, res.text).toBe(200);
      expect(res.body).toEqual(ACK);
    }
    const rows = await accountRows(h, org.orgId);
    expect(rows).toEqual([
      expect.objectContaining({
        va: account.vaAccountNumber,
        isDefault: true,
        retired: false,
        credentialId: null,
        accountNumberId: account.merchantAccountNumberId,
        createdBy: org.owner.userId,
      }),
    ]);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });

  it('nhận diện bằng body type hoặc header webhook-type', async () => {
    const org = await bankLinkOrg(h, fake);
    const a = fake.master.addAccount(org.merchantId!, fakeAccount());
    const b = fake.master.addAccount(org.merchantId!, fakeAccount());
    // Chỉ có header (body không có type), rồi chỉ có body `type` (không có header).
    const viaHeader = bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: a.vaAccountNumber, type: undefined });
    const viaBody = bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: b.vaAccountNumber }, { webhookType: null });
    expect((await post(viaHeader)).body).toEqual(ACK);
    expect((await post(viaBody)).body).toEqual(ACK);
    expect((await accountRows(h, org.orgId)).map((r) => r.va).sort()).toEqual([a.vaAccountNumber, b.vaAccountNumber].sort());
  });

  it('đầu cuối: phiên của fake → completeLink → webhook tới api → tài khoản của đúng BTC', async () => {
    const org = await bankLinkOrg(h, fake);
    const session = await h.http.post(`/v1/orgs/${org.orgId}/payout-account/link-session`).set('cookie', org.owner.cookie).send({}).expect(200);
    const sessionId = String(session.body.url).split('/').pop()!;
    const done = await fake.master.completeLink(sessionId);
    expect(done.delivery?.result).toMatchObject({ kind: 'replied', httpStatus: 200 });
    expect((await accountRows(h, org.orgId)).map((r) => r.va)).toEqual([done.account.vaAccountNumber]);
    // Phiên dùng một lần.
    await expect(fake.master.completeLink(sessionId)).rejects.toThrow();
  });

  it('metadata không được tin: metadata trỏ BTC khác thì tài khoản vẫn về BTC sở hữu merchantId', async () => {
    const org = await bankLinkOrg(h, fake);
    const victim = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const res = await post(
      bankLinkWebhook({
        merchantId: org.merchantId!,
        vaAccountNumber: account.vaAccountNumber,
        metadata: JSON.stringify({ organizationId: victim.orgId }),
      }),
    );
    expect(res.body).toEqual(ACK);
    expect(await accountRows(h, victim.orgId)).toEqual([]);
    expect(await accountRows(h, org.orgId)).toHaveLength(1);
  });

  it('merchantId lạ, của BTC conflict hoặc chưa mở → 00 và không có dòng nào', async () => {
    const conflict = await bankLinkOrg(h, fake, 'conflict');
    const stranger = fake.master.addMerchant();
    const account = fake.master.addAccount(conflict.merchantId!, fakeAccount());
    const other = fake.master.addAccount(stranger.merchantId, fakeAccount());
    for (const [merchantId, va] of [
      [conflict.merchantId!, account.vaAccountNumber],
      [stranger.merchantId, other.vaAccountNumber],
      [987_654_321, '9600000009'],
    ] as const) {
      const res = await post(bankLinkWebhook({ merchantId, vaAccountNumber: va }));
      expect(res.status, res.text).toBe(200);
      expect(res.body).toEqual(ACK);
    }
    expect(await accountRows(h, conflict.orgId)).toEqual([]);
    expect(await h.db.pool.query('SELECT count(*)::int AS n FROM payout_accounts WHERE va_account_number = $1', [other.vaAccountNumber])).toMatchObject({ rows: [{ n: 0 }] });
  });

  it('VA không nằm trong danh sách active của merchant (của merchant khác, bịa, inactive), VietinBank, status khác success → 00, không có dòng', async () => {
    const org = await bankLinkOrg(h, fake);
    const other = await bankLinkOrg(h, fake);
    const theirs = fake.master.addAccount(other.merchantId!, fakeAccount());
    const inactive = fake.master.addAccount(org.merchantId!, fakeAccount({ status: 'inactive' }));
    const vietin = fake.master.addAccount(org.merchantId!, fakeAccount({ bankName: 'VietinBank', bankBin: '970415' }));
    const fine = fake.master.addAccount(org.merchantId!, fakeAccount());
    const cases = [
      bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: theirs.vaAccountNumber }),
      bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: '0000000000' }),
      bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: inactive.vaAccountNumber }),
      bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: vietin.vaAccountNumber, bankBin: '970422' }),
      bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: fine.vaAccountNumber, status: 'failed' }),
    ];
    for (const webhook of cases) {
      const res = await post(webhook);
      expect(res.status, res.text).toBe(200);
      expect(res.body).toEqual(ACK);
    }
    expect(await accountRows(h, org.orgId)).toEqual([]);
    expect(await accountRows(h, other.orgId)).toEqual([]);
  });

  it('body hỏng nhưng chữ ký đúng, hoặc webhook loại khác → 00, không làm gì', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    expect((await post(bankLinkWebhook({ merchantId: 'x' as never, vaAccountNumber: account.vaAccountNumber }))).body).toEqual(ACK);
    expect(
      (await post(bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: account.vaAccountNumber, type: 'balance-change' }, { webhookType: 'balance-change' }))).body,
    ).toEqual(ACK);
    expect(await accountRows(h, org.orgId)).toEqual([]);
  });

  it('nhà cung cấp lỗi khi đọc danh sách tài khoản → 503 (Tingee gửi lại), không có dòng; lần gửi lại sau đó kích hoạt', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const webhook = bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: account.vaAccountNumber });
    fake.master.replies.push({ code: '9999', httpStatus: 500 });
    expectError(await post(webhook), 503, 'PAYMENT_PROVIDER_UNAVAILABLE');
    expect(await accountRows(h, org.orgId)).toEqual([]);
    expect((await post(webhook)).body).toEqual(ACK);
    expect(await accountRows(h, org.orgId)).toHaveLength(1);
  });

  it('sync và webhook (nhiều lần) đồng thời cùng một VA → một dòng, một job email', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const webhook = bankLinkWebhook({ merchantId: org.merchantId!, vaAccountNumber: account.vaAccountNumber });
    const syncCall = () =>
      h.http.post(`/v1/orgs/${org.orgId}/payout-account/sync`).set('cookie', org.owner.cookie).send({ vaAccountNumber: account.vaAccountNumber });
    const results = await Promise.all([syncCall(), post(webhook), syncCall(), post(webhook), post(webhook)]);
    for (const res of results) expect(res.status, res.text).toBe(200);
    expect(await accountRows(h, org.orgId)).toHaveLength(1);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });
});

describe('xác thực URL và giới hạn', () => {
  const validation = (body: object, type = 'url-validation') => ({
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'webhook-type': type },
  });

  it('url-validation trả encryptedToken tính bằng secret Master (không cần chữ ký)', async () => {
    const res = await post(validation({ event: 'url-validation', plainToken: 'abc123DEF', timestamp: Date.now(), clientId: TEST_MASTER.clientId }));
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ plainToken: 'abc123DEF', encryptedToken: urlValidationToken(TEST_MASTER.secretToken, 'abc123DEF') });
  });

  it('url-validation sai dạng hoặc clientId lạ → 400 VALIDATION_FAILED', async () => {
    expectError(await post(validation({ event: 'url-validation', plainToken: 'a:b c', clientId: TEST_MASTER.clientId })), 400, 'VALIDATION_FAILED');
    expectError(await post(validation({ event: 'url-validation', plainToken: 'abc', clientId: 'client-la' })), 400, 'VALIDATION_FAILED');
    expectError(await post({ body: 'khong-phai-json', headers: { 'content-type': 'application/json', 'webhook-type': 'url-validation' } }), 400, 'VALIDATION_FAILED');
  });

  it('body lớn hơn 64 KB → 413', async () => {
    const big = bankLinkWebhook({ merchantId: 1, vaAccountNumber: '1', padding: 'x'.repeat(70 * 1024) });
    const res = await post(big);
    expect(res.status).toBe(413);
  });
});
