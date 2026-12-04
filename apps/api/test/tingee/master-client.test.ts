import { ErrorCode, PaymentServiceReason } from '@tickee/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CreateLinkError,
  HttpTingeeMasterClient,
  platformReasonOf,
  sign,
  tingeeTimestamp,
  urlValidationToken,
  type PaymentLinkInput,
} from '../../src/modules/tingee/index.js';
import { AppError } from '../../src/platform/http/index.js';
import { TEST_MASTER } from '../helpers.js';
import { fakeAccount, startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';

/*
 * Client Master của Tingee (Task 1 đợt 2): mọi lời gọi ký bằng key Master, `merchantId` nằm trong body JSON. Chạy trên
 * Tingee fake chế độ Master (server HTTP thật). Không bao giờ gọi Tingee thật.
 */

let fake: TingeeFake;
let client: HttpTingeeMasterClient;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  client = new HttpTingeeMasterClient({ baseUrl: fake.url, master: TEST_MASTER });
});
afterAll(() => fake.close());
beforeEach(() => {
  fake.reset();
  fake.master.replies.length = 0;
});

const linkInput = (overrides: Partial<PaymentLinkInput> = {}): PaymentLinkInput => ({
  orderId: `don-${Math.random().toString(36).slice(2, 10)}`,
  amount: 50_000,
  vaAccountNumber: '',
  expireInMinute: 15,
  returnUrl: 'https://tickee.vn/don/1',
  description: 'Thanh toán Đơn',
  ...overrides,
});

const rejected = async (promise: Promise<unknown>): Promise<unknown> => promise.then(() => null, (e: unknown) => e);

describe('merchant/create và merchant/get-paging', () => {
  it('createMerchant trả merchantId; số điện thoại trùng trả đúng merchant cũ', async () => {
    const id = await client.createMerchant({ name: 'BTC A', phoneNumber: '0901234567', code: 'tk-a' });
    expect(id).toBeGreaterThan(0);
    expect(await client.createMerchant({ name: 'BTC A2', phoneNumber: '0901234567', code: 'tk-khac' })).toBe(id);
    const request = fake.calls('/v1/merchant/create')[0]!;
    expect(request.body).toMatchObject({ name: 'BTC A', phoneNumber: '0901234567', code: 'tk-a' });
  });

  it('findMerchant theo id qua nhiều trang; không có thì null; dạng tài liệu không có code, dạng with_code có', async () => {
    const first = await client.createMerchant({ name: 'M1', phoneNumber: '0911111111', code: 'code-m1' });
    for (let i = 0; i < 520; i += 1) fake.master.addMerchant({ code: `bulk-${i}` });
    const last = fake.master.addMerchant({ code: 'cuoi' });
    // `first` nằm cuối danh sách (id giảm dần): phải đọc qua nhiều trang.
    expect(await client.findMerchant(first)).toEqual({ merchantId: first, name: 'M1', code: null, creationTime: expect.any(Date) });
    expect((await client.findMerchant(last.merchantId))?.code).toBeNull();
    expect(await client.findMerchant(999_999_999)).toBeNull();
    fake.master.listingShape = 'with_code';
    expect((await client.findMerchant(first))?.code).toBe('code-m1');
    // Gọi lại createMerchant với số cũ: code và creationTime không đổi.
    await client.createMerchant({ name: 'M1', phoneNumber: '0911111111', code: 'doi-code' });
    expect((await client.findMerchant(first))?.code).toBe('code-m1');
  });

  it('creationTime không có Z hoặc độ lệch múi giờ → null; có độ lệch → đúng thời điểm', async () => {
    const id = await client.createMerchant({ name: 'M3', phoneNumber: '0933333334', code: 'code-m3' });
    const merchant = fake.master.merchants.get(id)!;
    merchant.creationTime = '2026-12-02T10:00:00';
    expect((await client.findMerchant(id))?.creationTime).toBeNull();
    merchant.creationTime = '2026-12-02T10:00:00.123';
    expect((await client.findMerchant(id))?.creationTime).toBeNull();
    merchant.creationTime = '2026-12-02T10:00:00+07:00';
    expect((await client.findMerchant(id))?.creationTime?.toISOString()).toBe('2026-12-02T03:00:00.000Z');
    merchant.creationTime = '2026-12-02T03:00:00Z';
    expect((await client.findMerchant(id))?.creationTime?.toISOString()).toBe('2026-12-02T03:00:00.000Z');
    // Chuỗi chỉ có ngày không phải mốc thời gian: không đoán nửa đêm UTC.
    for (const bad of ['2026-12-02', '2026-12']) {
      merchant.creationTime = bad;
      expect((await client.findMerchant(id))?.creationTime, bad).toBeNull();
    }
    for (const good of ['2026-12-02T16:00:00Z', '2026-12-02T16:00:00+07:00', '2026-12-02T16:00:00+0700']) {
      merchant.creationTime = good;
      expect((await client.findMerchant(id))?.creationTime, good).toBeInstanceOf(Date);
    }
    merchant.creationTime = '2026-12-02T16:00:00';
    expect((await client.findMerchant(id))?.creationTime).toBeNull();
  });

  it('listBanks: GET get-banks ký timestamp:{}, đọc mảng trần, có VietinBank; lỗi xác thực hoặc mạng → PAYMENT_PROVIDER_UNAVAILABLE', async () => {
    const banks = await client.listBanks();
    expect(banks).toEqual(expect.arrayContaining([{ code: 'ICB', bin: '970415' }]));
    const call = fake.calls('/v1/get-banks')[0]!;
    expect(call.signatureValid).toBe(true);
    const bad = new HttpTingeeMasterClient({ baseUrl: fake.url, master: { ...TEST_MASTER, secretToken: 'sai' } });
    expect(await rejected(bad.listBanks())).toMatchObject({ code: ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE });
    const down = new HttpTingeeMasterClient({ baseUrl: 'http://127.0.0.1:1', master: TEST_MASTER, timeoutMs: 500 });
    expect(await rejected(down.listBanks())).toMatchObject({ code: ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE });
  });

  it('findMerchant có filter: thu hẹp bằng filter; filter không chứa id thì quét lại không lọc', async () => {
    const id = await client.createMerchant({ name: 'M2', phoneNumber: '0922222222', code: 'code-m2' });
    fake.requests.length = 0;
    expect((await client.findMerchant(id, { filter: '0922222222' }))?.merchantId).toBe(id);
    expect(fake.calls('/v1/merchant/get-paging')).toHaveLength(1);
    expect(fake.calls('/v1/merchant/get-paging')[0]!.body).toMatchObject({ filter: '0922222222' });
    fake.requests.length = 0;
    expect((await client.findMerchant(id, { filter: '0999999999' }))?.merchantId).toBe(id);
    const bodies = fake.calls('/v1/merchant/get-paging').map((c) => c.body as Record<string, unknown>);
    expect(bodies[0]).toHaveProperty('filter');
    expect(bodies.at(-1)).not.toHaveProperty('filter');
  });
});

describe('shop, phiên liên kết, tài khoản', () => {
  it('ensureShop trả shopId và idempotent theo (merchant, tên)', async () => {
    const m = fake.master.addMerchant();
    const a = await client.ensureShop(m.merchantId, 'Cửa hàng');
    expect(a).toBeGreaterThan(0);
    expect(await client.ensureShop(m.merchantId, 'Cửa hàng')).toBe(a);
    expect(await client.ensureShop(m.merchantId, 'Khác')).not.toBe(a);
    expect(fake.calls('/v1/shop/create-or-update')[0]!.body).toMatchObject({ merchantId: m.merchantId, name: 'Cửa hàng' });
  });

  it('createBankLinkSession trả URL trang liên kết, body có merchantId, disallowedBanks và metadata', async () => {
    const m = fake.master.addMerchant();
    const url = await client.createBankLinkSession({
      merchantId: m.merchantId,
      shopId: 5,
      disallowedBanks: ['970415'],
      metadata: 'org-1',
    });
    expect(url).toMatch(new RegExp(`^${fake.url}/bank-link/[^/]+$`));
    expect(fake.calls('/v1/create-bank-link-session')[0]!.body).toMatchObject({
      merchantId: m.merchantId,
      shopId: 5,
      disallowedBanks: ['970415'],
      metadata: 'org-1',
    });
  });

  it('listAccounts chỉ trả VA active của đúng merchant, kèm accountNumberId', async () => {
    const m = fake.master.addMerchant();
    const other = fake.master.addMerchant();
    const mine = fake.master.addAccount(m.merchantId, fakeAccount({ bankName: 'MB Bank' }));
    fake.master.addAccount(m.merchantId, fakeAccount({ status: 'inactive' }));
    fake.master.addAccount(other.merchantId, fakeAccount());
    const accounts = await client.listAccounts(m.merchantId);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({
      vaAccountNumber: String(mine.vaAccountNumber),
      bankName: 'MB Bank',
      accountNumberId: mine.merchantAccountNumberId,
    });
  });
});

describe('create-link, get-order, dò dịch vụ', () => {
  it('createPaymentLink gửi merchantId, trả checkout URL; getGatewayOrder đọc lại đúng đơn, đơn của merchant khác là null', async () => {
    const m = fake.master.addMerchant();
    const other = fake.master.addMerchant();
    const account = fake.master.addAccount(m.merchantId, fakeAccount());
    const input = linkInput({ vaAccountNumber: String(account.vaAccountNumber) });
    const url = await client.createPaymentLink(m.merchantId, input);
    expect(url).toContain(`${fake.url}/checkout/`);
    expect(fake.calls('/v1/payment-gateway/create-link')[0]!.body).toMatchObject({ merchantId: m.merchantId, orderId: input.orderId });
    const order = (await client.getGatewayOrder(m.merchantId, input.orderId)) as Record<string, unknown>;
    expect(order).toMatchObject({ orderId: input.orderId, status: 'pending', merchantId: m.merchantId });
    expect(await client.getGatewayOrder(other.merchantId, input.orderId)).toBeNull();
    expect(await client.getGatewayOrder(m.merchantId, 'khong-co')).toBeNull();
  });

  it('getMerchantServiceStatus: active; 1033/1007 là suspended tingee_disabled; mã platform hoặc lạ là unknown', async () => {
    const m = fake.master.addMerchant();
    expect(await client.getMerchantServiceStatus(m.merchantId)).toEqual({ status: 'active' });
    fake.master.replies.push({ code: '1033' });
    expect(await client.getMerchantServiceStatus(m.merchantId)).toEqual({
      status: 'suspended',
      reason: PaymentServiceReason.TINGEE_DISABLED,
    });
    fake.master.replies.push({ code: '1007' });
    expect(await client.getMerchantServiceStatus(m.merchantId)).toEqual({
      status: 'suspended',
      reason: PaymentServiceReason.TINGEE_DISABLED,
    });
    fake.master.replies.push({ code: '402' });
    expect(await client.getMerchantServiceStatus(m.merchantId)).toEqual({ status: 'unknown' });
    fake.master.replies.push({ code: '9999' });
    expect(await client.getMerchantServiceStatus(m.merchantId)).toEqual({ status: 'unknown' });
  });
});

describe('ký bằng key Master', () => {
  it('mọi request mang Client ID Master và chữ ký hợp lệ bằng secret Master, body có merchantId', async () => {
    const m = fake.master.addMerchant();
    await client.listAccounts(m.merchantId);
    await client.ensureShop(m.merchantId, 'S');
    await client.getMerchantServiceStatus(m.merchantId);
    expect(fake.requests).toHaveLength(3);
    for (const request of fake.requests) {
      expect(request.clientId).toBe(TEST_MASTER.clientId);
      expect(request.signatureValid).toBe(true);
      expect(request.body.merchantId).toBe(m.merchantId);
    }
  });

  it('secret Master sai: 97 → TINGEE_CREDENTIAL_INVALID theo bảng mã', async () => {
    const bad = new HttpTingeeMasterClient({ baseUrl: fake.url, master: { ...TEST_MASTER, secretToken: 'sai-secret' } });
    const err = await rejected(bad.listAccounts(1));
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe(ErrorCode.TINGEE_CREDENTIAL_INVALID);
  });
});

describe('lỗi', () => {
  it('merchantId không thuộc Master: 1094 → MERCHANT_NOT_UNDER_MASTER (mọi phương thức theo merchant)', async () => {
    const unknown = 424_242;
    for (const call of [
      () => client.listAccounts(unknown),
      () => client.ensureShop(unknown, 'S'),
      () => client.createBankLinkSession({ merchantId: unknown, disallowedBanks: [], metadata: 'x' }),
      () => client.getGatewayOrder(unknown, 'don-1'),
    ]) {
      const err = await rejected(call());
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ErrorCode.MERCHANT_NOT_UNDER_MASTER);
      expect((err as AppError).message).not.toMatch(/tingee/i);
    }
    const link = await rejected(client.createPaymentLink(unknown, linkInput()));
    expect(link).toBeInstanceOf(CreateLinkError);
    expect((link as CreateLinkError).code).toBe(ErrorCode.MERCHANT_NOT_UNDER_MASTER);
    expect((link as CreateLinkError).outcome).toBe('rejected');
  });

  it.each(['1094', '1095', '1096'])('mã %s → MERCHANT_NOT_UNDER_MASTER', async (code) => {
    const m = fake.master.addMerchant();
    fake.master.replies.push({ code });
    const err = await rejected(client.listAccounts(m.merchantId));
    expect((err as AppError).code).toBe(ErrorCode.MERCHANT_NOT_UNDER_MASTER);
  });

  it('create-link bị từ chối mang platformReason: 402 / "Không đủ số dư" → master_token, 2008, 1133 → master_key', async () => {
    const m = fake.master.addMerchant();
    const cases: [{ code: string; message?: string }, string | null][] = [
      [{ code: '402' }, 'master_token'],
      [{ code: '400', message: 'Không đủ số dư' }, 'master_token'],
      [{ code: '400', message: 'Dữ liệu không hợp lệ' }, null],
      [{ code: '2008' }, 'gateway_not_configured'],
      [{ code: '1133' }, 'master_key'],
    ];
    for (const [reply, expected] of cases) {
      fake.master.replies.push(reply);
      const err = (await rejected(client.createPaymentLink(m.merchantId, linkInput()))) as CreateLinkError;
      expect(err).toBeInstanceOf(CreateLinkError);
      expect(err.outcome).toBe('rejected');
      expect(err.platformReason, JSON.stringify(reply)).toBe(expected);
    }
  });

  it('create-link mã 1033 → MERCHANT_SUSPENDED với serviceReason tingee_disabled', async () => {
    const m = fake.master.addMerchant();
    fake.master.replies.push({ code: '1033' });
    const err = (await rejected(client.createPaymentLink(m.merchantId, linkInput()))) as CreateLinkError;
    expect(err.code).toBe(ErrorCode.MERCHANT_SUSPENDED);
    expect(err.serviceReason).toBe(PaymentServiceReason.TINGEE_DISABLED);
    expect(err.platformReason).toBeNull();
  });

  it('create-link: HTTP 500 là ambiguous, không có platformReason', async () => {
    const m = fake.master.addMerchant();
    fake.master.replies.push({ code: '500', httpStatus: 500 });
    const err = (await rejected(client.createPaymentLink(m.merchantId, linkInput()))) as CreateLinkError;
    expect(err.outcome).toBe('ambiguous');
    expect(err.platformReason).toBeNull();
  });
});

describe('platformReasonOf', () => {
  it('402 và 400 kèm "Không đủ số dư" → master_token; 400 thông điệp khác → null', () => {
    expect(platformReasonOf('402', '')).toBe('master_token');
    expect(platformReasonOf('400', 'Không đủ số dư')).toBe('master_token');
    expect(platformReasonOf('400', 'Tài khoản không đủ số dư để thực hiện')).toBeNull();
    expect(platformReasonOf('400', 'Dữ liệu không hợp lệ')).toBeNull();
  });
  it('2008 → gateway_not_configured; 92, 97, 1009, 1133 → master_key; mã khác → null', () => {
    expect(platformReasonOf('2008', '')).toBe('gateway_not_configured');
    for (const code of ['92', '97', '1009', '1133']) expect(platformReasonOf(code, ''), code).toBe('master_key');
    for (const code of ['1033', '1094', '2023', '9999']) expect(platformReasonOf(code, ''), code).toBeNull();
  });
});

describe('webhook', () => {
  const body = Buffer.from('{"merchantId":1}');
  const signed = (at: Date, raw = body) => {
    const timestamp = tingeeTimestamp(at);
    return { timestamp, signature: sign(timestamp, raw.toString('utf8'), TEST_MASTER.secretToken), rawBody: raw };
  };

  it('verifyWebhook: ok / bad_timestamp / bad_signature', () => {
    expect(client.verifyWebhook(signed(new Date()))).toBe('ok');
    expect(client.verifyWebhook({ ...signed(new Date()), signature: undefined })).toBe('bad_signature');
    expect(client.verifyWebhook({ ...signed(new Date()), timestamp: undefined })).toBe('bad_timestamp');
    expect(client.verifyWebhook({ ...signed(new Date()), timestamp: 'khong-phai-gio' })).toBe('bad_timestamp');
    expect(client.verifyWebhook(signed(new Date(Date.now() - 11 * 60_000)))).toBe('bad_timestamp');
    expect(client.verifyWebhook(signed(new Date(Date.now() + 11 * 60_000)))).toBe('bad_timestamp');
    expect(client.verifyWebhook(signed(new Date(Date.now() - 9 * 60_000)))).toBe('ok');
    expect(client.verifyWebhook({ ...signed(new Date()), rawBody: Buffer.from('{"merchantId":2}') })).toBe('bad_signature');
    const wrongSecret = { ...signed(new Date()) };
    wrongSecret.signature = sign(wrongSecret.timestamp, body.toString('utf8'), 'secret-khac');
    expect(client.verifyWebhook(wrongSecret)).toBe('bad_signature');
  });

  it('urlValidationReply: HMAC-SHA256 của plainToken bằng secret Master', () => {
    expect(client.urlValidationReply('abc')).toBe(urlValidationToken(TEST_MASTER.secretToken, 'abc'));
  });
});
