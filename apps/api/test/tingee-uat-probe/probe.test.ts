import { describe, expect, it } from 'vitest';
import { sign, tingeeTimestamp, urlValidationToken } from '../../src/modules/tingee/signing.js';
import {
  COMMAND_NAMES,
  buildRequest,
  handleListenRequest,
  maskClientId,
  parseInvocation,
  resolveConfig,
} from './probe.js';

/*
 * Công cụ thử Master Merchant trên UAT: phần logic thuần (từ chối chạy, che khóa, dựng request, trả lời `listen`).
 * Không gọi mạng.
 */

const SECRET = 'master-secret-token-Zx9Cv8Bn7';
const CLIENT_ID = 'master-client-id-1234abcd';

describe('resolveConfig', () => {
  it('từ chối URL production (mã 2), kể cả có dấu gạch cuối', () => {
    for (const baseUrl of [
      'https://open-api.tingee.vn',
      'https://open-api.tingee.vn/',
      'http://open-api.tingee.vn',
      'https://open-api.tingee.vn:443',
      'https://OPEN-API.tingee.vn/v1',
      'https://open-api.tingee.vn//',
      'https://open-api.tingee.vn./',
      'https://open-api.tingee.vn.:443',
    ]) {
      const r = resolveConfig(
        { TINGEE_BASE_URL: baseUrl, TINGEE_MASTER_CLIENT_ID: CLIENT_ID, TINGEE_MASTER_SECRET_TOKEN: SECRET },
        { needs: 'api' },
      );
      expect(r).toMatchObject({ ok: false, exitCode: 2 });
      expect(r.ok ? '' : r.message).toContain('production');
    }
  });

  it('URL không phân tích được → từ chối mã 2', () => {
    expect(resolveConfig({ TINGEE_BASE_URL: 'not a url' }, { needs: 'none' })).toMatchObject({ ok: false, exitCode: 2 });
  });

  it('mặc định UAT khi không đặt TINGEE_BASE_URL', () => {
    const r = resolveConfig(
      { TINGEE_MASTER_CLIENT_ID: CLIENT_ID, TINGEE_MASTER_SECRET_TOKEN: SECRET },
      { needs: 'api' },
    );
    expect(r).toMatchObject({ ok: true, config: { baseUrl: 'https://uat-open-api.tingee.vn' } });
  });

  it('thiếu credential: lệnh gọi API cần cả hai, báo tên biến thiếu, không lộ giá trị', () => {
    const r = resolveConfig({ TINGEE_MASTER_CLIENT_ID: CLIENT_ID }, { needs: 'api' });
    expect(r).toMatchObject({ ok: false, exitCode: 2 });
    const message = r.ok ? '' : r.message;
    expect(message).toContain('TINGEE_MASTER_SECRET_TOKEN');
    expect(message).not.toContain(CLIENT_ID);
  });

  it('listen chỉ cần secret; không cần credential khi needs=none', () => {
    expect(resolveConfig({}, { needs: 'secret' })).toMatchObject({ ok: false, exitCode: 2 });
    expect(resolveConfig({ TINGEE_MASTER_SECRET_TOKEN: SECRET }, { needs: 'secret' }).ok).toBe(true);
    expect(resolveConfig({}, { needs: 'none' }).ok).toBe(true);
  });
});

describe('maskClientId', () => {
  it('chỉ giữ 4 ký tự cuối', () => {
    expect(maskClientId(CLIENT_ID)).toBe('****abcd');
    expect(maskClientId('ab')).toBe('****');
  });
});

const ARGS: Record<string, string[]> = {
  'create-merchant': ['--name', 'a', '--phone', '1'],
  merchants: [],
  shop: ['--merchant', '1', '--name', 'a'],
  'link-session': ['--merchant', '1'],
  accounts: ['--merchant', '1'],
  'create-link': ['--merchant', '1', '--va', 'v', '--amount', '1', '--return', 'r'],
};

describe('parseInvocation / buildRequest', () => {
  it('không có lệnh xóa merchant; đủ bảy lệnh', () => {
    expect([...COMMAND_NAMES].sort()).toEqual(
      ['accounts', 'create-link', 'create-merchant', 'link-session', 'listen', 'merchants', 'shop'].sort(),
    );
  });

  it('--help và listen --help không cần gì thêm', () => {
    expect(parseInvocation(['--help'])).toMatchObject({ kind: 'help', command: null });
    expect(parseInvocation([])).toMatchObject({ kind: 'help', command: null });
    expect(parseInvocation(['listen', '--help'])).toMatchObject({ kind: 'help', command: 'listen' });
  });

  it('lệnh lạ và thiếu tham số bắt buộc → lỗi mã 2', () => {
    expect(parseInvocation(['delete-merchant'])).toMatchObject({ kind: 'error', exitCode: 2 });
    expect(parseInvocation(['create-merchant', '--name', 'A'])).toMatchObject({ kind: 'error', exitCode: 2 });
  });

  const deps = { uuid: () => '11111111-2222-4333-8444-555555555555', now: () => new Date(1_700_000_000_000) };
  const build = (argv: string[]) => {
    const inv = parseInvocation(argv);
    if (inv.kind !== 'call') throw new Error(`không phải lệnh gọi API: ${JSON.stringify(inv)}`);
    return buildRequest(inv.command, inv.values, deps);
  };

  it('create-merchant: phoneNumber, tùy chọn bỏ qua khi thiếu', () => {
    expect(build(['create-merchant', '--name', 'A', '--phone', '0900000000'])).toEqual({
      path: '/v1/merchant/create',
      body: { name: 'A', phoneNumber: '0900000000' },
    });
    expect(build(['create-merchant', '--name', 'A', '--phone', '0900000000', '--email', 'a@x.test', '--code', 'C1']).body)
      .toEqual({ name: 'A', phoneNumber: '0900000000', email: 'a@x.test', code: 'C1' });
  });

  it('merchants: phân trang mặc định, filter và --skip/--max', () => {
    expect(build(['merchants'])).toEqual({
      path: '/v1/merchant/get-paging',
      body: { skipCount: 0, maxResultCount: 100 },
    });
    expect(build(['merchants', '--filter', '09', '--skip', '5', '--max', '10']).body).toEqual({
      filter: '09',
      skipCount: 5,
      maxResultCount: 10,
    });
  });

  it('shop: merchantId số, isActive true', () => {
    expect(build(['shop', '--merchant', '42', '--name', 'S'])).toEqual({
      path: '/v1/shop/create-or-update',
      body: { merchantId: 42, name: 'S', isActive: true },
    });
  });

  it('link-session: id là số, shop và redirect tùy chọn', () => {
    expect(build(['link-session', '--merchant', '42'])).toEqual({
      path: '/v1/create-bank-link-session',
      body: { merchantId: 42 },
    });
    expect(build(['link-session', '--merchant', '42', '--shop', '7', '--redirect', 'https://x.test/r']).body).toEqual({
      merchantId: 42,
      shopId: 7,
      redirectUrl: 'https://x.test/r',
    });
  });

  it('accounts: merchantId số, phân trang mặc định', () => {
    expect(build(['accounts', '--merchant', '42'])).toEqual({
      path: '/v1/get-va-paging',
      body: { merchantId: 42, skipCount: 0, maxResultCount: 100 },
    });
    expect(build(['accounts', '--merchant', '42', '--skip', '3', '--max', '4']).body).toEqual({
      merchantId: 42,
      skipCount: 3,
      maxResultCount: 4,
    });
  });

  it('create-link: requestId UUID và orderId sinh sẵn, amount số', () => {
    const base = ['create-link', '--merchant', '42', '--va', '123', '--amount', '10000', '--return', 'https://x.test/r'];
    expect(build(base)).toEqual({
      path: '/v1/payment-gateway/create-link',
      body: {
        requestId: '11111111-2222-4333-8444-555555555555',
        orderId: 'probe-1700000000000',
        amount: 10000,
        merchantId: 42,
        vaAccountNumber: '123',
        returnUrl: 'https://x.test/r',
      },
    });
    expect(build([...base, '--order', 'ord_1', '--expire', '15']).body).toEqual({
      requestId: '11111111-2222-4333-8444-555555555555',
      orderId: 'ord_1',
      amount: 10000,
      merchantId: 42,
      vaAccountNumber: '123',
      returnUrl: 'https://x.test/r',
      expireInMinute: 15,
    });
  });

  it('không lệnh nào trỏ tới /v1/merchant/delete', () => {
    for (const name of COMMAND_NAMES) {
      if (name === 'listen') continue;
      const inv = parseInvocation([name, ...(ARGS[name] ?? [])]);
      if (inv.kind !== 'call') throw new Error(`${name} phải là lệnh gọi API`);
      expect(buildRequest(inv.command, inv.values).path).not.toContain('delete');
    }
  });
});

describe('handleListenRequest', () => {
  const ACK = '{"code":"00","message":"Success"}';

  it('trả lời url-validation bằng HMAC của secret Master', () => {
    const body = JSON.stringify({ event: 'url-validation', plainToken: 'abc123', timestamp: 1, clientId: CLIENT_ID });
    const r = handleListenRequest({ headers: { 'webhook-type': 'url-validation' }, body, secret: SECRET });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.responseBody)).toEqual({
      plainToken: 'abc123',
      encryptedToken: urlValidationToken(SECRET, 'abc123'),
    });
    expect(r.report.kind).toBe('url-validation');
  });

  it('IPN thường: luôn trả ACK; chữ ký khớp', () => {
    const body = '{"orderId":"o1","merchantId":"m1"}';
    const timestamp = tingeeTimestamp(new Date());
    const r = handleListenRequest({
      headers: { 'x-request-timestamp': timestamp, 'x-signature': sign(timestamp, body, SECRET) },
      body,
      secret: SECRET,
    });
    expect(r).toMatchObject({ status: 200, responseBody: ACK, report: { kind: 'webhook', signature: 'match' } });
  });

  it('chữ ký sai hoặc ký bằng secret khác → mismatch, vẫn trả ACK; thiếu header → absent', () => {
    const body = '{"a":1}';
    const timestamp = tingeeTimestamp(new Date());
    const wrong = handleListenRequest({
      headers: { 'x-request-timestamp': timestamp, 'x-signature': sign(timestamp, body, 'other-secret') },
      body,
      secret: SECRET,
    });
    expect(wrong).toMatchObject({ responseBody: ACK, report: { signature: 'mismatch' } });
    expect(handleListenRequest({ headers: {}, body, secret: SECRET })).toMatchObject({
      responseBody: ACK,
      report: { signature: 'absent' },
    });
  });

  it('url-validation hỏng (plainToken sai dạng) vẫn trả ACK, không ký chuỗi tùy ý', () => {
    const body = JSON.stringify({ event: 'url-validation', plainToken: 'a:b' });
    const r = handleListenRequest({ headers: {}, body, secret: SECRET });
    expect(r.responseBody).toBe(ACK);
    expect(r.report.kind).toBe('url-validation-rejected');
  });
});
