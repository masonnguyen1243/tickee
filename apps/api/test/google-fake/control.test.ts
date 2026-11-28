import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startGoogleFakeControl, type GoogleFakeControl } from './control.js';
import { FAKE_AUTHORIZE_PATH, FAKE_TOKEN_PATH, startGoogleFake, type GoogleFake } from './server.js';

/*
 * E6-7: cổng điều khiển JSON của Google fake (`control.ts`). Fake và cổng điều khiển trên cổng ngẫu nhiên; lời gọi "Google"
 * đi qua HTTP thật như api gọi, lời gọi điều khiển như curl của người kiểm tay.
 */

const CLIENT_ID = 'control-test.apps.googleusercontent.com';
const CLIENT_SECRET = 'control-test-secret';
const REDIRECT_URI = 'http://api.tickee.test/v1/integrations/google-sheets/callback';
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

let fake: GoogleFake;
let control: GoogleFakeControl;

beforeAll(async () => {
  fake = await startGoogleFake({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
  control = await startGoogleFakeControl(fake, { port: 0 });
});

afterAll(async () => {
  await control.close();
  await fake.close();
});

beforeEach(() => {
  fake.reset();
});

/** Lời gọi điều khiển; `body` là chuỗi thì gửi nguyên (để thử body hỏng). */
async function ctl(method: 'GET' | 'POST', path: string, body?: unknown) {
  const res = await fetch(`${control.url}${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

/** Như trình duyệt qua màn đồng ý: trả `Location` (redirect về Tickee). */
async function consent(): Promise<{ location: URL; verifier: string }> {
  const verifier = randomBytes(32).toString('base64url');
  const url = new URL(fake.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: DRIVE_FILE_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state: 'state-1',
    code_challenge: createHash('sha256').update(verifier, 'ascii').digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return { location: new URL(await fake.authorize(url.toString())), verifier };
}

async function token(form: Record<string, string>) {
  const res = await fetch(fake.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...form }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, string> };
}

/** Đồng ý rồi đổi `code` lấy token, như callback của api. */
async function grant(): Promise<{ accessToken: string; refreshToken: string }> {
  const { location, verifier } = await consent();
  const code = location.searchParams.get('code');
  if (!code) throw new Error(`Không có code: ${location.toString()}`);
  const { status, body } = await token({
    grant_type: 'authorization_code',
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });
  expect(status).toBe(200);
  return { accessToken: body.access_token!, refreshToken: body.refresh_token! };
}

async function createSpreadsheet(accessToken: string, title = 'Tickee · Thử điều khiển') {
  const res = await fetch(`${fake.url}/v4/spreadsheets`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ properties: { title }, sheets: [{ properties: { title: 'Đơn' } }] }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function spreadsheetWithRows(rows: (string | number)[][]): Promise<string> {
  const { accessToken } = await grant();
  const created = await createSpreadsheet(accessToken);
  const id = created.body.spreadsheetId as string;
  rows.forEach((row, r) => row.forEach((cell, c) => fake.setCell(id, r, c, cell)));
  return id;
}

describe('knob của fake', () => {
  it('revoke-all: lời refresh kế tiếp trả invalid_grant', async () => {
    const { refreshToken } = await grant();
    expect((await token({ grant_type: 'refresh_token', refresh_token: refreshToken })).status).toBe(200);

    expect(await ctl('POST', '/revoke-all')).toEqual({ status: 200, body: { ok: true } });

    const refreshed = await token({ grant_type: 'refresh_token', refresh_token: refreshToken });
    expect(refreshed).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
  });

  it('replies/sheets {status: 429}: lời gọi Sheets kế tiếp nhận 429, lời sau chạy như thường', async () => {
    const { accessToken } = await grant();
    const queued = await ctl('POST', '/replies/sheets', { replies: [{ status: 429 }] });
    expect(queued).toEqual({ status: 200, body: { ok: true, pending: 1 } });
    expect((await ctl('GET', '/state')).body.pending).toEqual({ token: 0, refresh: 0, sheets: 1 });

    expect((await createSpreadsheet(accessToken)).status).toBe(429);
    expect((await createSpreadsheet(accessToken)).status).toBe(200);
    expect((await ctl('GET', '/state')).body.pending).toEqual({ token: 0, refresh: 0, sheets: 0 });
  });

  it('replies/token và replies/refresh nối thêm vào hàng chờ của token endpoint', async () => {
    const { refreshToken } = await grant();
    await ctl('POST', '/replies/refresh', { replies: ['rate_limited'] });
    await ctl('POST', '/replies/refresh', { replies: [{ status: 503, body: { error: 'backend_error' } }] });
    await ctl('POST', '/replies/token', { replies: ['invalid_client'] });
    expect((await ctl('GET', '/state')).body.pending).toEqual({ token: 1, refresh: 2, sheets: 0 });

    expect((await token({ grant_type: 'refresh_token', refresh_token: refreshToken })).status).toBe(429);
    expect(await token({ grant_type: 'refresh_token', refresh_token: refreshToken })).toEqual({
      status: 503,
      body: { error: 'backend_error' },
    });
    expect((await token({ grant_type: 'authorization_code', code: 'bất kỳ' })).status).toBe(401);
  });

  it('consent deny: màn đồng ý trả access_denied; allow trả code', async () => {
    expect(await ctl('POST', '/consent', { value: 'deny' })).toEqual({
      status: 200,
      body: { ok: true, consent: 'deny' },
    });
    const denied = (await consent()).location;
    expect(denied.searchParams.get('error')).toBe('access_denied');
    expect(denied.searchParams.get('code')).toBeNull();

    await ctl('POST', '/consent', { value: 'allow' });
    expect((await consent()).location.searchParams.get('code')).toMatch(/^4\/fake-code-/);
  });

  it('account: grant cùng tài khoản thấy Sheet của nhau; đặt null thì grant mới là tài khoản riêng', async () => {
    expect(await ctl('POST', '/account', { value: 'btc@vidu.vn' })).toEqual({
      status: 200,
      body: { ok: true, account: 'btc@vidu.vn' },
    });
    const first = await grant();
    const id = (await createSpreadsheet(first.accessToken)).body.spreadsheetId as string;
    const second = await grant();
    const read = (accessToken: string) =>
      fetch(`${fake.url}/v4/spreadsheets/${id}`, { headers: { authorization: `Bearer ${accessToken}` } });
    expect((await read(second.accessToken)).status).toBe(200);

    await ctl('POST', '/account', { value: null });
    expect((await ctl('GET', '/state')).body.account).toBeNull();
    const stranger = await grant();
    expect((await read(stranger.accessToken)).status).toBe(404);
  });

  it('reset: đặt lại consent, account và hàng chờ', async () => {
    await ctl('POST', '/consent', { value: 'deny' });
    await ctl('POST', '/account', { value: 'a@vidu.vn' });
    await ctl('POST', '/replies/sheets', { replies: ['hang', 'pass'] });
    expect(await ctl('POST', '/reset')).toEqual({ status: 200, body: { ok: true } });
    expect((await ctl('GET', '/state')).body).toMatchObject({
      consent: 'allow',
      account: null,
      pending: { token: 0, refresh: 0, sheets: 0 },
    });
  });
});

describe('thao tác của BTC trên spreadsheet', () => {
  it('insert-columns chèn cột trống, sort-rows sắp dòng 2 trở đi theo cột; values đọc lại', async () => {
    const id = await spreadsheetWithRows([
      ['Mã Đơn', 'Tổng'],
      ['TK-3', 300],
      ['TK-1', 100],
      ['TK-2', 200],
    ]);

    expect((await ctl('POST', `/spreadsheets/${id}/insert-columns`, { column: 1 })).status).toBe(200);
    expect(fake.values(id)).toEqual([
      ['Mã Đơn', '', 'Tổng'],
      ['TK-3', '', 300],
      ['TK-1', '', 100],
      ['TK-2', '', 200],
    ]);

    expect((await ctl('POST', `/spreadsheets/${id}/sort-rows`, { column: 2, direction: 'asc' })).status).toBe(200);
    const sorted = await ctl('GET', `/spreadsheets/${id}/values`);
    expect(sorted).toEqual({
      status: 200,
      body: {
        values: [
          ['Mã Đơn', '', 'Tổng'],
          ['TK-1', '', 100],
          ['TK-2', '', 200],
          ['TK-3', '', 300],
        ],
      },
    });

    await ctl('POST', `/spreadsheets/${id}/sort-rows`, { column: 0, direction: 'desc' });
    expect(fake.values(id).map((row) => row[0])).toEqual(['Mã Đơn', 'TK-3', 'TK-2', 'TK-1']);
  });

  it('sort-rows: ô trống luôn xuống cuối, số trước chữ khi asc, desc đảo thứ tự các ô có giá trị', async () => {
    const id = await spreadsheetWithRows([
      ['Mã', 'Giá trị'],
      ['A', 'chữ'],
      ['B', ''],
      ['C', 5],
    ]);
    await ctl('POST', `/spreadsheets/${id}/sort-rows`, { column: 1, direction: 'asc' });
    expect(fake.values(id).slice(1).map((row) => row[0])).toEqual(['C', 'A', 'B']);
    await ctl('POST', `/spreadsheets/${id}/sort-rows`, { column: 1, direction: 'desc' });
    expect(fake.values(id).slice(1).map((row) => row[0])).toEqual(['A', 'C', 'B']);
  });

  it('các thao tác khác gọi đúng hàm cùng tên của fake', async () => {
    const id = await spreadsheetWithRows([
      ['A', 'B', 'C'],
      ['a1', 'b1', 'c1'],
    ]);
    await ctl('POST', `/spreadsheets/${id}/set-cell`, { row: 2, column: 0, value: 'a2' });
    await ctl('POST', `/spreadsheets/${id}/insert-rows`, { row: 1, count: 2 });
    await ctl('POST', `/spreadsheets/${id}/delete-rows`, { row: 1, count: 2 });
    await ctl('POST', `/spreadsheets/${id}/move-column`, { from: 0, to: 2 });
    await ctl('POST', `/spreadsheets/${id}/delete-column`, { column: 0 });
    expect(fake.values(id)).toEqual([
      ['C', 'A'],
      ['c1', 'a1'],
      ['', 'a2'],
    ]);

    const added = await ctl('POST', `/spreadsheets/${id}/add-tab`, { title: 'Ghi chú' });
    expect(added).toEqual({ status: 200, body: { ok: true, sheetId: 1 } });
    await ctl('POST', `/spreadsheets/${id}/rename-tab`, { sheetId: 1, title: 'Ghi chú BTC' });
    expect((await ctl('GET', `/spreadsheets/${id}/values?tab=${encodeURIComponent('Ghi chú BTC')}`)).body).toEqual({
      values: [],
    });
    await ctl('POST', `/spreadsheets/${id}/delete-tab`, { sheetId: 1 });
    expect(fake.spreadsheets.get(id)!.tabs.map((t) => t.title)).toEqual(['Đơn']);

    expect(await ctl('POST', `/spreadsheets/${id}/delete`)).toEqual({ status: 200, body: { ok: true } });
    expect(fake.spreadsheets.has(id)).toBe(false);
  });
});

describe('.env.example', () => {
  it('ba URL Google trỏ đúng các đường mà Google fake của `pnpm dev` (cổng 4020) phục vụ', () => {
    const example = parseEnv(readFileSync(join(import.meta.dirname, '../../../../.env.example'), 'utf8'));
    expect({
      GOOGLE_OAUTH_AUTHORIZE_URL: example.GOOGLE_OAUTH_AUTHORIZE_URL,
      GOOGLE_OAUTH_TOKEN_URL: example.GOOGLE_OAUTH_TOKEN_URL,
      GOOGLE_SHEETS_API_URL: example.GOOGLE_SHEETS_API_URL,
    }).toEqual({
      GOOGLE_OAUTH_AUTHORIZE_URL: `http://127.0.0.1:4020${FAKE_AUTHORIZE_PATH}`,
      GOOGLE_OAUTH_TOKEN_URL: `http://127.0.0.1:4020${FAKE_TOKEN_PATH}`,
      GOOGLE_SHEETS_API_URL: 'http://127.0.0.1:4020',
    });
  });
});

describe('GET /state', () => {
  it('liệt kê spreadsheet (id, tiêu đề, tab, số dòng) và không chứa token, code hay chủ sở hữu', async () => {
    const id = await spreadsheetWithRows([['Mã Đơn'], ['TK-1'], ['TK-2']]);
    const { status, body } = await ctl('GET', '/state');
    expect(status).toBe(200);
    expect(body.spreadsheets).toContainEqual({
      spreadsheetId: id,
      title: 'Tickee · Thử điều khiển',
      url: `${fake.url}/spreadsheets/d/${id}/edit`,
      tabs: [{ sheetId: 0, title: 'Đơn', rows: 3 }],
    });

    const text = JSON.stringify(body);
    const secrets = [...fake.issued.codes, ...fake.issued.refreshTokens, ...fake.issued.accessTokens];
    expect(secrets.length).toBeGreaterThan(0);
    for (const secret of secrets) expect(text).not.toContain(secret);
    expect(text).not.toContain(CLIENT_SECRET);
  });
});

describe('lỗi', () => {
  it('đường lạ → 404 JSON', async () => {
    expect(await ctl('GET', '/khong-co')).toMatchObject({ status: 404, body: { error: expect.any(String) } });
    expect(await ctl('POST', '/state')).toMatchObject({ status: 404, body: { error: expect.any(String) } });
    expect(await ctl('GET', '/revoke-all')).toMatchObject({ status: 404, body: { error: expect.any(String) } });
    expect(await ctl('POST', '/replies/other', { replies: [] })).toMatchObject({ status: 404 });
  });

  it('spreadsheetId lạ → 404 JSON; thao tác lạ → 404', async () => {
    expect(await ctl('GET', '/spreadsheets/khong-co/values')).toEqual({
      status: 404,
      body: { error: 'Không có spreadsheet khong-co' },
    });
    expect(await ctl('POST', '/spreadsheets/khong-co/set-cell', { row: 0, column: 0, value: 'x' })).toMatchObject({
      status: 404,
      body: { error: 'Không có spreadsheet khong-co' },
    });
    const id = await spreadsheetWithRows([['A']]);
    expect(await ctl('POST', `/spreadsheets/${id}/lam-gi-do`, {})).toMatchObject({ status: 404 });
    expect(await ctl('GET', `/spreadsheets/${id}/values?tab=Kh%C3%B4ng`)).toMatchObject({ status: 404 });
    expect(await ctl('POST', `/spreadsheets/${id}/rename-tab`, { sheetId: 9, title: 'X' })).toMatchObject({ status: 404 });
  });

  it('body sai → 400 kèm lý do; không đổi gì', async () => {
    const bad = [
      ['/consent', { value: 'maybe' }],
      ['/consent', {}],
      ['/account', { value: 42 }],
      ['/replies/sheets', { replies: [{ status: 'nhiều' }] }],
      ['/replies/sheets', { replies: [] }],
      ['/replies/token', { replies: ['invalid_scope'] }],
      ['/revoke-all', { all: true }],
      ['/consent', '{không phải json'],
    ] as const;
    for (const [path, body] of bad) {
      const res = await ctl('POST', path, body);
      expect(res, `${path} ${JSON.stringify(body)}`).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    }
    expect((await ctl('GET', '/state')).body).toMatchObject({
      consent: 'allow',
      account: null,
      pending: { token: 0, refresh: 0, sheets: 0 },
    });

    const id = await spreadsheetWithRows([['A', 'B'], ['a', 'b']]);
    const before = fake.values(id);
    for (const [action, body] of [
      ['set-cell', { row: 0, column: 'B', value: 'x' }],
      ['set-cell', { row: 0, column: 0 }],
      ['insert-columns', { column: -1 }],
      ['sort-rows', { column: 0, direction: 'up' }],
      ['move-column', { from: 0, to: 99 }],
      ['delete-column', { column: 26 }],
      ['delete-tab', { sheetId: 0 }],
    ] as const) {
      const res = await ctl('POST', `/spreadsheets/${id}/${action}`, body);
      expect(res, `${action} ${JSON.stringify(body)}`).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    }
    expect(fake.values(id)).toEqual(before);
    expect(fake.spreadsheets.get(id)!.tabs).toHaveLength(1);
  });
});
