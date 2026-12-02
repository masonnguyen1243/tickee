import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ErrorResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IpnFailureMonitor } from '../../src/modules/payment/ipn-failure-alert.js';
import {
  answerUrlValidation,
  isUrlValidationRequest,
  PLAIN_TOKEN_PATTERN,
} from '../../src/modules/payment/ipn-url-validation.js';
import { urlValidationToken, type TingeeCredential } from '../../src/modules/tingee/index.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { ipnKeyOf, linkPayoutAccount, paidReadyOrg, type Org } from '../ordering/order-fixtures.js';
import { fakeIpnPayload, signIpn } from '../tingee-fake/server.js';
import { ACK_TEXT, ipnPath, paymentEventsOf, postIpn, reviewItemsOf } from './ipn-fixtures.js';
import { uniquePhone } from '../helpers.js';

/*
 * Xác thực URL IPN của Tingee (`webhook-type: url-validation`) trên endpoint IPN thật (harness api, Postgres thật): mỗi
 * dòng của I/O Matrix qua HTTP, cộng vài ca của hàm thuần. Phản hồi ký bằng Secret Token của credential hiện hành của BTC
 * sở hữu `ipnKey`; vector HMAC-SHA256 tính độc lập bằng `printf %s <plainToken> | openssl dgst -sha256 -hmac <secret>`.
 * Request xác thực không lưu gì và không được ghi nhận vào `IpnFailureMonitor`. IPN không gọi Tingee: credential ghi
 * thẳng vào DB.
 */

const MAIN: TingeeCredential = { clientId: 'tg-urlval-main-4c7e', secretToken: 'tg-urlval-main-secret-Rt5Yu6Io7' };
const NEXT: TingeeCredential = { clientId: 'tg-urlval-next-9b3d', secretToken: 'tg-urlval-next-secret-Gh8Jk9Lz0' };
const OTHER: TingeeCredential = { clientId: 'tg-urlval-other-2f6a', secretToken: 'tg-urlval-other-secret-Wq3Ea4Sd5' };

/** `plainToken` như Tingee gửi (hex ngẫu nhiên) và `encryptedToken` tính bằng openssl cho secret `MAIN` / `NEXT`. */
const PLAIN = '5f1c9a7e3b2d4c6e8a0f1b3d5c7e9a2b';
const ENCRYPTED_MAIN = 'a44d80d9c6cad531a2e9ffb41833fa394babeb7ba1f1f1ba2f76e4f727d6b54c';
const ENCRYPTED_NEXT = '1c137f3550fe960d13a31857ccdd3eab40bf1a7e9b38c859007f45a98f975a95';

const VALIDATION_HEADERS = { 'content-type': 'application/json', 'webhook-type': 'url-validation' };

let h: Harness;
let monitor: IpnFailureMonitor;
/** BTC có credential hiện hành `MAIN`. */
let org: Org;
let ipnKey: string;
/** BTC đã đổi key `MAIN` → `NEXT` (credential hiện hành `NEXT`). */
let rotated: Org;
let rotatedKey: string;
/** BTC khác, credential hiện hành `OTHER`. */
let other: Org;
/** BTC có `ipnKey` nhưng chưa kết nối key nào. */
let unconnected: Org;
let unconnectedKey: string;
/** BTC có `ipnKey` mà mọi credential đã thay. */
let allRetired: Org;
let allRetiredKey: string;

beforeAll(async () => {
  h = await createHarness({});
  monitor = h.app.get(IpnFailureMonitor);
  org = await paidReadyOrg(h, { name: 'CLB Bóng chuyền Gò Vấp', credential: MAIN });
  ipnKey = await ipnKeyOf(h, org.orgId);

  rotated = await paidReadyOrg(h, { name: 'CLB Bóng bàn Bình Thạnh', credential: MAIN });
  rotatedKey = await ipnKeyOf(h, rotated.orgId);
  await retireCredentials(rotated);
  await linkPayoutAccount(rotated, NEXT);

  other = await paidReadyOrg(h, { name: 'CLB Quần vợt Quận 1', credential: OTHER });

  // Chưa kết nối: `ipnKey` chỉ sinh khi kết nối key, nên đặt thẳng vào DB.
  const owner = await signUp(h);
  const orgId = (
    await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ contactPhone: uniquePhone(), name: 'CLB Bi-a Quận 5' }).expect(201)
  ).body.id as string;
  unconnected = { h, owner, orgId };
  await h.db.orm.execute(sql`
    UPDATE organizations SET tingee_ipn_key = ${`urlval-chua-ket-noi-${orgId}`} WHERE id = ${orgId}`);
  unconnectedKey = await ipnKeyOf(h, orgId);

  allRetired = await paidReadyOrg(h, { name: 'CLB Đá cầu Tân Phú', credential: MAIN });
  allRetiredKey = await ipnKeyOf(h, allRetired.orgId);
  await retireCredentials(allRetired);
});
afterAll(async () => {
  await h?.close();
});

/** Thay mọi credential và tài khoản nhận tiền hiện hành của BTC (như sau "Đổi key Tingee" / hủy liên kết). */
async function retireCredentials(target: Org) {
  await h.db.orm.execute(sql`
    UPDATE payout_accounts SET is_default = false, retired_at = now() WHERE organization_id = ${target.orgId}`);
  await h.db.orm.execute(sql`
    UPDATE tingee_credentials SET retired_at = now() WHERE organization_id = ${target.orgId} AND retired_at IS NULL`);
}

/** Body request xác thực như Tingee; `clientId: undefined` bỏ hẳn trường. */
const validationBody = (fields: { plainToken?: unknown; clientId?: unknown } = {}) =>
  JSON.stringify({
    event: 'url-validation',
    plainToken: 'plainToken' in fields ? fields.plainToken : PLAIN,
    timestamp: Date.now(),
    ...('clientId' in fields ? (fields.clientId === undefined ? {} : { clientId: fields.clientId }) : { clientId: MAIN.clientId }),
  });

const validate = (key: string, body: string, headers: Record<string, string> = VALIDATION_HEADERS) =>
  h.http.post(ipnPath(key)).set(headers).send(body);

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

const logsWith = (fields: Record<string, unknown>) =>
  h.logs.lines.filter((line) => Object.entries(fields).every(([k, v]) => line[k] === v));

/** Số dòng `payment_events` và `review_items` của mọi BTC trong file (request xác thực không được ghi gì). */
async function storedRows(): Promise<number[]> {
  const counts: number[] = [];
  for (const target of [org, rotated, other, unconnected, allRetired]) {
    counts.push((await paymentEventsOf(h, target.orgId)).length);
    counts.push((await reviewItemsOf(h, { organizationId: target.orgId })).length);
  }
  return counts;
}

/** Chạy `run`, rồi kiểm không có dòng `payment_events` / `review_items` mới và không có IPN lỗi nào được ghi nhận. */
async function expectNothingRecorded(run: () => Promise<void>) {
  const rowsBefore = await storedRows();
  const failuresBefore = monitor.counts();
  await run();
  expect(await storedRows()).toEqual(rowsBefore);
  expect(monitor.counts()).toEqual(failuresBefore);
}

/** Server HTTP thật trên cùng app Express (để gửi request thô: body treo). */
async function listen(): Promise<{ server: Server; port: number }> {
  const server = createServer(h.app.getHttpAdapter().getInstance());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

describe('xác thực đúng', () => {
  it('header url-validation, clientId của credential hiện hành → 200 đúng hai khóa, encryptedToken = HMAC-SHA256 bằng Secret Token đó', async () => {
    await expectNothingRecorded(async () => {
      const res = await validate(ipnKey, validationBody());
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.headers.location).toBeUndefined();
      expect(res.text).toBe(JSON.stringify({ plainToken: PLAIN, encryptedToken: ENCRYPTED_MAIN }));
      expect(urlValidationToken(MAIN.secretToken, PLAIN)).toBe(ENCRYPTED_MAIN);
    });
    expect(
      logsWith({ organizationId: org.orgId, msg: 'Trả lời xác thực URL IPN của Tingee' }).some((line) => line.level === 30),
    ).toBe(true);
  });

  it('BTC đã đổi key: ký bằng Secret Token của credential hiện hành (NEXT), không phải key cũ', async () => {
    const res = await validate(rotatedKey, validationBody({ clientId: NEXT.clientId })).expect(200);
    expect(res.body).toEqual({ plainToken: PLAIN, encryptedToken: ENCRYPTED_NEXT });
  });

  it('webhook-type không phân biệt hoa thường; plainToken y nguyên (chữ hoa, `_`, `-`, dài 256)', async () => {
    for (const value of ['URL-Validation', 'Url-validation', ' url-validation ']) {
      const res = await validate(ipnKey, validationBody(), { ...VALIDATION_HEADERS, 'webhook-type': value });
      expect(res.status, value).toBe(200);
      expect(res.body).toEqual({ plainToken: PLAIN, encryptedToken: ENCRYPTED_MAIN });
    }
    for (const token of ['AbC_123-xyz', 'a', 'f'.repeat(256)]) {
      const res = await validate(ipnKey, validationBody({ plainToken: token })).expect(200);
      expect(res.body).toEqual({ plainToken: token, encryptedToken: urlValidationToken(MAIN.secretToken, token) });
      expect(res.body.encryptedToken).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('không cần x-signature hay x-request-timestamp; có kèm (sai) cũng không kiểm', async () => {
    const res = await validate(ipnKey, validationBody(), {
      ...VALIDATION_HEADERS,
      'x-request-timestamp': 'sai',
      'x-signature': 'ab'.repeat(64),
    }).expect(200);
    expect(res.body).toEqual({ plainToken: PLAIN, encryptedToken: ENCRYPTED_MAIN });
  });
});

describe('không có clientId', () => {
  it('thiếu, null hay rỗng → 200, ký bằng credential hiện hành của BTC', async () => {
    await expectNothingRecorded(async () => {
      for (const clientId of [undefined, null, '']) {
        const res = await validate(ipnKey, validationBody({ clientId }));
        expect(res.status, String(clientId)).toBe(200);
        expect(res.body).toEqual({ plainToken: PLAIN, encryptedToken: ENCRYPTED_MAIN });
      }
      const res = await validate(rotatedKey, validationBody({ clientId: undefined })).expect(200);
      expect(res.body).toEqual({ plainToken: PLAIN, encryptedToken: ENCRYPTED_NEXT });
    });
  });
});

describe('từ chối', () => {
  it('clientId không khớp (key đã thay, key BTC khác, key lạ) → 400 VALIDATION_FAILED, không có encryptedToken; log warn', async () => {
    const cases: [string, string, string][] = [
      ['key đã thay', rotatedKey, MAIN.clientId],
      ['key BTC khác', ipnKey, OTHER.clientId],
      ['key lạ', ipnKey, 'tg-khong-ai-biet'],
    ];
    await expectNothingRecorded(async () => {
      for (const [name, key, clientId] of cases) {
        const res = await validate(key, validationBody({ clientId }));
        expect(res.status, name).toBe(400);
        expect(errorOf(res.body).code, name).toBe('VALIDATION_FAILED');
        expect(res.text, name).not.toContain('encryptedToken');
      }
    });
    expect(logsWith({ organizationId: rotated.orgId, reason: 'url_validation_client_mismatch' }).length).toBeGreaterThanOrEqual(1);
    expect(logsWith({ organizationId: org.orgId, reason: 'url_validation_client_mismatch' }).length).toBeGreaterThanOrEqual(2);
  });

  it('BTC chưa có credential hiện hành (chưa kết nối, hoặc mọi credential đã thay) → 400; log warn', async () => {
    await expectNothingRecorded(async () => {
      for (const [target, key] of [
        [unconnected, unconnectedKey],
        [allRetired, allRetiredKey],
      ] as const) {
        for (const clientId of [MAIN.clientId, undefined]) {
          const res = await validate(key, validationBody({ clientId }));
          expect(res.status).toBe(400);
          expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
          expect(res.text).not.toContain('encryptedToken');
        }
        expect(logsWith({ organizationId: target.orgId, reason: 'url_validation_no_credential' }).length).toBe(2);
      }
    });
  });

  it('ipnKey lạ → 404 NOT_FOUND, không đọc body (body treo vẫn nhận 404 ngay); log unknown_ipn_key', async () => {
    const before = logsWith({ reason: 'unknown_ipn_key' }).length;
    await expectNothingRecorded(async () => {
      for (const key of ['khong-co-btc-nao-URLVAL', 'a.b']) {
        const res = await validate(key, validationBody());
        expect(res.status).toBe(404);
        expect(errorOf(res.body).code).toBe('NOT_FOUND');
      }
    });
    expect(logsWith({ reason: 'unknown_ipn_key' }).length).toBeGreaterThanOrEqual(before + 2);

    const { server, port } = await listen();
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('api chờ body của ipnKey lạ')), 5_000);
        const req = httpRequest(
          {
            host: '127.0.0.1',
            port,
            method: 'POST',
            path: ipnPath('khong-co-btc-nao-URLVAL2'),
            headers: { ...VALIDATION_HEADERS, 'content-length': '1000' },
          },
          (response: IncomingMessage) => {
            clearTimeout(timer);
            resolve(response.statusCode ?? 0);
            response.resume();
            req.destroy();
          },
        );
        req.on('error', () => undefined);
        req.write('{');
      });
      expect(status).toBe(404);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('body hỏng (không phải JSON, thiếu plainToken, plainToken sai dạng) → 400, không có encryptedToken; log tên trường', async () => {
    const cases: [string, string, string[]][] = [
      ['không phải JSON', '{"event":"url-validation","plainToken":', []],
      ['JSON không phải object', '["url-validation"]', ['(body)']],
      ['thiếu plainToken', JSON.stringify({ event: 'url-validation', clientId: MAIN.clientId }), ['plainToken']],
      ['plainToken rỗng', validationBody({ plainToken: '' }), ['plainToken']],
      ['plainToken có dấu :', validationBody({ plainToken: '20261130:{"a":1}' }), ['plainToken']],
      ['plainToken có khoảng trắng', validationBody({ plainToken: 'abc def' }), ['plainToken']],
      ['plainToken dài 257', validationBody({ plainToken: 'f'.repeat(257) }), ['plainToken']],
      ['plainToken là số', validationBody({ plainToken: 123456 }), ['plainToken']],
      ['clientId không phải chuỗi', validationBody({ clientId: 42 }), ['clientId']],
    ];
    await expectNothingRecorded(async () => {
      for (const [name, body, fields] of cases) {
        const before = logsWith({ organizationId: org.orgId, reason: 'url_validation_invalid_body' }).length;
        const res = await validate(ipnKey, body);
        expect(res.status, name).toBe(400);
        expect(errorOf(res.body).code, name).toBe('VALIDATION_FAILED');
        expect(res.text, name).not.toContain('encryptedToken');
        const logged = logsWith({ organizationId: org.orgId, reason: 'url_validation_invalid_body' });
        expect(logged.length, name).toBe(before + 1);
        expect(logged.at(-1)!.fields, name).toEqual(fields);
      }
    });
  });

  it('body > 64 KB → 413 như IPN; không ghi nhận', async () => {
    await expectNothingRecorded(async () => {
      const res = await validate(ipnKey, validationBody({ plainToken: 'x'.repeat(70 * 1024) }));
      expect(res.status).toBe(413);
    });
  });

  it('log không chứa plainToken, encryptedToken, secret hay body', async () => {
    await validate(ipnKey, validationBody()).expect(200);
    await validate(ipnKey, validationBody({ clientId: OTHER.clientId })).expect(400);
    await validate(ipnKey, validationBody({ plainToken: 'bi-mat:khong-log' })).expect(400);
    for (const secret of [PLAIN, ENCRYPTED_MAIN, ENCRYPTED_NEXT, MAIN.secretToken, NEXT.secretToken, 'bi-mat:khong-log']) {
      expect(h.logs.text).not.toContain(secret);
    }
  });
});

describe('nhận diện', () => {
  it('không có header webhook-type, body event "url-validation" → xử lý như request xác thực', async () => {
    await expectNothingRecorded(async () => {
      const res = await validate(ipnKey, validationBody(), { 'content-type': 'application/json' }).expect(200);
      expect(res.body).toEqual({ plainToken: PLAIN, encryptedToken: ENCRYPTED_MAIN });
      const rejected = await validate(rotatedKey, validationBody({ clientId: MAIN.clientId }), {
        'content-type': 'application/json',
      });
      expect(rejected.status).toBe(400);
    });
  });

  it('IPN thường (không header, hoặc webhook-type khác) giữ nguyên hành vi: ký đúng → 200 ACK, ký sai → 401 và được ghi nhận', async () => {
    const ipn = () => signIpn(MAIN.secretToken, fakeIpnPayload('TK70000001', 100_000));
    const plain = await postIpn(h, ipnKey, ipn()).expect(200);
    expect(plain.text).toBe(ACK_TEXT);
    const signed = ipn();
    const typed = await h.http
      .post(ipnPath(ipnKey))
      .set({ ...signed.headers, 'webhook-type': 'payment' })
      .send(signed.body)
      .expect(200);
    expect(typed.text).toBe(ACK_TEXT);
    expect(await paymentEventsOf(h, org.orgId, 'TK70000001')).toHaveLength(2);

    const before = monitor.counts();
    const bad = ipn();
    const res = await h.http
      .post(ipnPath(ipnKey))
      .set({ ...bad.headers, 'x-signature': 'ab'.repeat(64) })
      .send(bad.body);
    expect(res.status).toBe(401);
    expect(errorOf(res.body).code).toBe('IPN_SIGNATURE_INVALID');
    expect(monitor.counts()).toEqual({ ...before, failures: before.failures + 1, signature: before.signature + 1 });

    // Body không phải JSON, không header: IPN thường (401 vì thiếu chữ ký), không phải xác thực.
    const unsigned = await h.http.post(ipnPath(ipnKey)).set('content-type', 'application/json').send('not json');
    expect(unsigned.status).toBe(401);
  });
});

describe('hàm thuần', () => {
  const credentials = [
    { clientId: NEXT.clientId, secretToken: NEXT.secretToken, current: true },
    { clientId: MAIN.clientId, secretToken: MAIN.secretToken, current: false },
  ];

  it('isUrlValidationRequest: header (hoa thường bất kỳ) hoặc body event; còn lại là IPN', () => {
    expect(isUrlValidationRequest('url-validation', '')).toBe(true);
    expect(isUrlValidationRequest('URL-VALIDATION', 'not json')).toBe(true);
    // Qua HTTP, Node đã bỏ khoảng trắng hai đầu giá trị header; hàm vẫn tự `trim`.
    expect(isUrlValidationRequest(' url-validation ', '')).toBe(true);
    expect(isUrlValidationRequest(undefined, '{"event":"url-validation"}')).toBe(true);
    expect(isUrlValidationRequest('payment', '{"event":"url-validation"}')).toBe(true);
    expect(isUrlValidationRequest(undefined, '{"event":"payment"}')).toBe(false);
    expect(isUrlValidationRequest(undefined, '["url-validation"]')).toBe(false);
    expect(isUrlValidationRequest(undefined, 'url-validation')).toBe(false);
    expect(isUrlValidationRequest('payment', JSON.stringify(fakeIpnPayload('TK70000002', 1_000)))).toBe(false);
  });

  it('answerUrlValidation: chọn credential hiện hành theo clientId; credential đã thay không bao giờ ký', () => {
    expect(answerUrlValidation(validationBody({ clientId: NEXT.clientId }), credentials)).toEqual({
      ok: true,
      response: { plainToken: PLAIN, encryptedToken: ENCRYPTED_NEXT },
    });
    expect(answerUrlValidation(validationBody({ clientId: MAIN.clientId }), credentials)).toEqual({
      ok: false,
      reason: 'url_validation_client_mismatch',
    });
    expect(answerUrlValidation(validationBody({ clientId: undefined }), credentials)).toMatchObject({
      ok: true,
      response: { encryptedToken: ENCRYPTED_NEXT },
    });
    expect(answerUrlValidation(validationBody(), [{ ...credentials[1]!, current: false }])).toEqual({
      ok: false,
      reason: 'url_validation_no_credential',
    });
    expect(answerUrlValidation('{', credentials)).toEqual({ ok: false, reason: 'url_validation_invalid_body', fields: [] });
    expect(PLAIN_TOKEN_PATTERN.test(PLAIN)).toBe(true);
  });
});
