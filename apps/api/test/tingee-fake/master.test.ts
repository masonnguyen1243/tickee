import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sign, tingeeTimestamp, verifySignature } from '../../src/modules/tingee/signing.js';
import { TEST_MASTER } from '../helpers.js';
import { fakeAccount, startTingeeFake, type TingeeFake } from './server.js';

/*
 * Tingee fake ở chế độ Master: merchant con theo `merchantId`, trùng số điện thoại, `merchantId` lạ → 1094, và webhook
 * bank-link ký bằng secret Master.
 */

let fake: TingeeFake;
let receiver: Server;
const received: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  receiver = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"code":"00"}');
    });
  });
  await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve));
  fake.master.bankLinkWebhookUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/webhook`;
});
afterAll(async () => {
  await fake.close();
  receiver.closeAllConnections();
  await new Promise<void>((resolve) => receiver.close(() => resolve()));
});
beforeEach(() => {
  fake.reset();
  received.length = 0;
});

/** Gọi fake như Tingee: ký bằng `secret` (mặc định secret Master), body JSON. */
async function call(path: string, body: Record<string, unknown>, creds = TEST_MASTER) {
  const raw = JSON.stringify(body);
  const ts = tingeeTimestamp(new Date());
  const response = await fetch(new URL(path, fake.url), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-client-id': creds.clientId,
      'x-request-timestamp': ts,
      'x-signature': sign(ts, raw, creds.secretToken),
    },
    body: raw,
  });
  return (await response.json()) as { code: string; message?: string; data?: any };
}

describe('merchant/create', () => {
  it('số điện thoại trùng trả cùng merchantId, giữ code và creationTime cũ', async () => {
    const first = await call('/v1/merchant/create', { name: 'A', phoneNumber: '0900000001', code: 'ma-a' });
    const again = await call('/v1/merchant/create', { name: 'B', phoneNumber: '0900000001', code: 'ma-b' });
    expect(first.code).toBe('00');
    expect(again.data.merchantId).toBe(first.data.merchantId);
    // Dạng của tài liệu: danh sách không có `code`, dòng mang `id`; giữ `code` và `creationTime` của merchant cũ.
    const docs = (await call('/v1/merchant/get-paging', { skipCount: 0, maxResultCount: 10, filter: '0900000001' })).data;
    expect(docs.items).toEqual([expect.objectContaining({ id: first.data.merchantId, phoneNumber: '0900000001' })]);
    expect(docs.items[0]).not.toHaveProperty('code');
    fake.master.listingShape = 'with_code';
    const withCode = (await call('/v1/merchant/get-paging', { skipCount: 0, maxResultCount: 10, filter: '0900000001' })).data;
    fake.master.listingShape = 'docs';
    expect(withCode.items[0].code).toBe('ma-a');
    const other = await call('/v1/merchant/create', { name: 'C', phoneNumber: '0900000002', code: 'ma-c' });
    expect(other.data.merchantId).not.toBe(first.data.merchantId);
  });

  it('thiếu tên hoặc số điện thoại → 400', async () => {
    expect((await call('/v1/merchant/create', { name: 'A' })).code).toBe('400');
  });
});

describe('merchantId lạ', () => {
  it.each([
    '/v1/shop/create-or-update',
    '/v1/create-bank-link-session',
    '/v1/get-va-paging',
    '/v1/payment-gateway/create-link',
    '/v1/payment-gateway/get-order',
  ])('%s với merchantId không thuộc Master → 1094', async (path) => {
    const reply = await call(path, { merchantId: 987_654_321, name: 'x', orderId: 'don-1' });
    expect(reply.code).toBe('1094');
  });

  it('thiếu merchantId → 400; key Master sai secret → 97', async () => {
    expect((await call('/v1/get-va-paging', {})).code).toBe('400');
    expect((await call('/v1/get-va-paging', { merchantId: 1 }, { ...TEST_MASTER, secretToken: 'sai' })).code).toBe('97');
  });
});

describe('bank-link', () => {
  it('completeLink thêm VA active vào merchant và gửi webhook ký bằng secret Master, header webhook-type bank-link', async () => {
    const m = fake.master.addMerchant();
    const session = await call('/v1/create-bank-link-session', {
      merchantId: m.merchantId,
      disallowedBanks: [],
      metadata: 'org-42',
    });
    expect(session.code).toBe('00');
    // Dạng của tài liệu: `data` là chuỗi URL.
    expect(typeof session.data).toBe('string');
    const url = new URL(session.data as string);
    const sessionId = url.pathname.split('/').pop()!;

    const done = await fake.master.completeLink(sessionId, fakeAccount({ bankName: 'ACB', bankBin: '970416' }));
    expect(done.delivery?.result).toMatchObject({ kind: 'replied', httpStatus: 200 });
    expect(m.accounts.map((a) => a.vaAccountNumber)).toContain(done.account.vaAccountNumber);

    expect(received).toHaveLength(1);
    const { headers, body } = received[0]!;
    expect(headers['webhook-type']).toBe('bank-link');
    expect(verifySignature(String(headers['x-request-timestamp']), body, TEST_MASTER.secretToken, String(headers['x-signature']))).toBe(true);
    expect(JSON.parse(body)).toMatchObject({
      merchantId: m.merchantId,
      merchantAccountNumberId: done.account.merchantAccountNumberId,
      vaAccountNumber: done.account.vaAccountNumber,
      bankName: 'ACB',
      bankBin: '970416',
      accountType: done.account.accountType,
      type: 'bank-link',
      status: 'success',
      metadata: 'org-42',
    });

    const accounts = await call('/v1/get-va-paging', { merchantId: m.merchantId, skipCount: 0, maxResultCount: 10 });
    expect(accounts.data.items).toHaveLength(1);
  });

  it('completeLink với phiên lạ → lỗi', async () => {
    await expect(fake.master.completeLink('khong-co')).rejects.toThrow();
  });

  it('trang liên kết và script SDK: nút "Liên kết (giả lập)", "Đóng", window.TingeeBankLink.Setup / Url.Open', async () => {
    const m = fake.master.addMerchant();
    const session = await call('/v1/create-bank-link-session', { merchantId: m.merchantId, metadata: 'x' });
    const page = await (await fetch(session.data as string)).text();
    expect(page).toContain('Liên kết (giả lập)');
    expect(page).toContain('Đóng');
    const script = await fetch(`${fake.url}/js/tingee-bank-link.js`);
    expect(script.headers.get('content-type')).toContain('javascript');
    const js = await script.text();
    expect(js).toContain('window.TingeeBankLink');
    expect(js).toContain('Setup');
    expect(js).toContain('window.open');

    // Nút bấm: endpoint của chính fake thêm VA và trả dữ liệu cho `onSuccess`.
    const sessionId = new URL(session.data as string).pathname.split('/').pop()!;
    const completed = await fetch(`${fake.url}/bank-link/${sessionId}/complete`, { method: 'POST' });
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({
      bankName: expect.any(String),
      merchantAccountNumberId: expect.any(Number),
      vaAccountNumber: expect.any(String),
    });
    expect(m.accounts).toHaveLength(1);
    expect((await fetch(`${fake.url}/bank-link/khong-co`)).status).toBe(404);
    // Phiên dùng một lần: hoàn tất xong, bấm lại hay mở lại đều không được, không thêm VA.
    expect((await fetch(`${fake.url}/bank-link/${sessionId}/complete`, { method: 'POST' })).status).toBe(404);
    expect((await fetch(session.data as string)).status).toBe(404);
    expect(m.accounts).toHaveLength(1);
  });

  it('trang chỉ gửi thông điệp tới origin của trang mẹ; SDK kiểm event.source và gọi đủ callback', async () => {
    const m = fake.master.addMerchant();
    const session = await call('/v1/create-bank-link-session', { merchantId: m.merchantId, metadata: 'x' });
    const page = await (await fetch(session.data as string)).text();
    expect(page).not.toContain("'*'");
    expect(page).toContain('window.location.hash');
    const js = await (await fetch(`${fake.url}/js/tingee-bank-link.js`)).text();
    expect(js).toContain('event.source !== popup');
    for (const callback of ['onSuccess', 'onFailed', 'onCancelled', 'onError', 'onClose']) expect(js).toContain(callback);
  });

  it('GET /v1/get-banks: mảng trần ký timestamp:{}, có VietinBank; ký sai → envelope lỗi; reset xóa trạng thái tạm của Master, giữ merchant', async () => {
    const get = async (secret: string) => {
      const ts = tingeeTimestamp(new Date());
      const response = await fetch(`${fake.url}/v1/get-banks`, {
        headers: { 'x-client-id': TEST_MASTER.clientId, 'x-request-timestamp': ts, 'x-signature': sign(ts, '{}', secret) },
      });
      return response.json() as Promise<any>;
    };
    expect(await get(TEST_MASTER.secretToken)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'ICB', bin: '970415' })]));
    expect(await get('sai')).toMatchObject({ code: '97' });
    const kept = fake.master.addMerchant();
    const session = await call('/v1/create-bank-link-session', { merchantId: kept.merchantId, metadata: 'x' });
    fake.master.replies.push({ code: '402' });
    fake.master.banks.length = 0;
    fake.reset();
    expect(fake.master.merchants.has(kept.merchantId)).toBe(true);
    expect(fake.master.replies).toHaveLength(0);
    expect(fake.master.banks.length).toBeGreaterThan(0);
    expect(fake.master.webhookDeliveries).toHaveLength(0);
    expect((await fetch(session.data as string)).status).toBe(404);
  });
});

describe('replies', () => {
  it('ép mã lỗi cho lần gọi kế tiếp, rồi trở lại bình thường', async () => {
    const m = fake.master.addMerchant();
    fake.master.replies.push({ code: '402' });
    expect((await call('/v1/get-va-paging', { merchantId: m.merchantId })).code).toBe('402');
    expect((await call('/v1/get-va-paging', { merchantId: m.merchantId })).code).toBe('00');
  });
});

describe('IPN của đơn tạo qua Master', () => {
  it('fake.signIpn ký bằng secret Master; trang thanh toán ký IPN có merchantId bằng secret Master', async () => {
    const m = fake.master.addMerchant();
    const account = fake.master.addAccount(m.merchantId, fakeAccount());
    const created = await call('/v1/payment-gateway/create-link', {
      merchantId: m.merchantId,
      requestId: '3f2b8f4e-6c1a-4d7b-9e55-0a1b2c3d4e5f',
      orderId: 'don-master-1',
      amount: 50_000,
      vaAccountNumber: account.vaAccountNumber,
      expireInMinute: 15,
      returnUrl: 'https://tickee.vn/don/1',
      description: 'x',
    });
    expect(created.code).toBe('00');
    const signed = fake.signIpn(TEST_MASTER.clientId, { a: 1 });
    expect(verifySignature(signed.headers['x-request-timestamp'], signed.body, TEST_MASTER.secretToken, signed.headers['x-signature'])).toBe(true);

    fake.master.ipnUrl = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/ipn`;
    const page = await fetch(`${fake.url}/checkout/don-master-1`);
    expect(page.status).toBe(200);
    const paid = await fetch(`${fake.url}/checkout/don-master-1`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ipnUrl: fake.master.ipnUrl, status: 'success' }),
      redirect: 'manual',
    });
    expect(paid.status).toBe(303);
    const ipn = received.at(-1)!;
    expect(verifySignature(String(ipn.headers['x-request-timestamp']), ipn.body, TEST_MASTER.secretToken, String(ipn.headers['x-signature']))).toBe(true);
    expect(JSON.parse(ipn.body)).toMatchObject({ orderId: 'don-master-1', merchantId: m.merchantId, status: 'success' });
  });
});
