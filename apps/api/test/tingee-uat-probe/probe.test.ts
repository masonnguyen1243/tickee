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
    for (const baseUrl of ['https://open-api.tingee.vn', 'https://open-api.tingee.vn/']) {
      const r = resolveConfig(
        { TINGEE_BASE_URL: baseUrl, TINGEE_MASTER_CLIENT_ID: CLIENT_ID, TINGEE_MASTER_SECRET_TOKEN: SECRET },
        { needs: 'api' },
      );
      expect(r).toMatchObject({ ok: false, exitCode: 2 });
      expect(r.ok ? '' : r.message).toContain('production');
    }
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
  shop: ['--merchant', 'm', '--name', 'a'],
  'link-session': ['--merchant', 'm'],
  accounts: ['--merchant', 'm'],
  'create-link': ['--merchant', 'm', '--va', 'v', '--amount', '1', '--return', 'r'],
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

  it('create-merchant: merchantId không nằm trong body, tham số tùy chọn bỏ qua khi thiếu', () => {
    const inv = parseInvocation(['create-merchant', '--name', 'A', '--phone', '0900000000']);
    expect(inv).toMatchObject({ kind: 'call', command: 'create-merchant' });
    if (inv.kind !== 'call') throw new Error('unreachable');
    expect(buildRequest(inv.command, inv.values)).toEqual({
      path: '/v1/merchant/create',
      body: { name: 'A', phone: '0900000000' },
    });
  });

  it('create-link: merchantId trong body, amount là số', () => {
    const inv = parseInvocation([
      'create-link', '--merchant', 'm1', '--va', '123', '--amount', '10000', '--return', 'https://x.test/r',
    ]);
    if (inv.kind !== 'call') throw new Error('unreachable');
    expect(buildRequest(inv.command, inv.values)).toMatchObject({
      path: '/v1/payment-gateway/create-link',
      body: { merchantId: 'm1', amount: 10000 },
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
