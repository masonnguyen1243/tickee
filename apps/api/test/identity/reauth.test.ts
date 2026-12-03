import { createHash } from 'node:crypto';
import {
  ErrorResponse,
  REAUTH_LOCK_SECONDS,
  REAUTH_MAX_FAILURES,
  REAUTH_TTL_SECONDS,
  ReauthGrant,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { consumeReauth } from '../../src/modules/identity/index.js';
import { AppError } from '../../src/platform/http/index.js';
import { createHarness, reauthToken, signIn, signUp, signUpPhoneOnly, TEST_PASSWORD, type Harness } from './harness.js';

/*
 * Xác nhận lại trước thao tác nhạy cảm (Story 2.13-a), phần `identity`: nhập mật khẩu → một lần xác nhận gắn user +
 * session, hết hạn sau 5 phút, dùng một lần (`consumeReauth` trong transaction của thao tác). Sai 5 lần liên tiếp →
 * khóa 15 phút. Phần thao tác (đặt mặc định, hủy liên kết) ở `test/organizer/payout-account.test.ts`.
 */

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;
function expectError(res: Response, status: number, code: string) {
  expect(res.status, res.text).toBe(status);
  const error = errorOf(res);
  expect(error.code).toBe(code);
  return error;
}

const confirm = (cookie: string, password: unknown) =>
  h.http.post('/v1/identity/reauth').set('cookie', cookie).send({ password });
const WRONG = 'Sai-mat-khau-1';
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const tokenOf = (cookie: string) => decodeURIComponent(cookie.split('=')[1]!).split('.')[0]!;

async function sessionIdOf(cookie: string): Promise<string> {
  const { rows } = await h.db.pool.query<{ id: string }>('SELECT id FROM sessions WHERE token = $1', [tokenOf(cookie)]);
  return rows[0]!.id;
}

async function grantRow(token: string) {
  const { rows } = await h.db.pool.query<{
    user_id: string;
    session_id: string;
    expires_at: Date;
    used_at: Date | null;
    created_at: Date;
  }>('SELECT user_id, session_id, expires_at, used_at, created_at FROM reauth_grants WHERE token_hash = $1', [
    sha256(token),
  ]);
  return rows[0];
}

async function failureRows(userId: string): Promise<number> {
  const { rows } = await h.db.pool.query('SELECT 1 FROM reauth_attempts WHERE user_id = $1', [userId]);
  return rows.length;
}

/** Tiêu token như thao tác nhạy cảm (trong transaction riêng); trả mã lỗi hoặc `ok`. */
async function consume(userId: string, sessionId: string, token: string | undefined): Promise<string> {
  try {
    await h.db.transaction((tx) => consumeReauth(tx, { userId, sessionId, token }));
    return 'ok';
  } catch (err) {
    if (err instanceof AppError) return `${err.code}:${(err.details as { method: string }).method}`;
    throw err;
  }
}

describe('xác nhận bằng mật khẩu', () => {
  it('mật khẩu đúng → 200 {reauthToken, expiresAt +5 phút}, no-store, gắn user + session hiện tại, DB chỉ giữ hash của token, không xoay session', async () => {
    const user = await signUp(h);
    const at = Date.now();
    const res = await confirm(user.cookie, TEST_PASSWORD);
    expect(res.status, res.text).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();
    const grant = ReauthGrant.parse(res.body);
    expect(grant.reauthToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const expiresIn = new Date(grant.expiresAt).getTime() - at;
    expect(expiresIn).toBeGreaterThan((REAUTH_TTL_SECONDS - 10) * 1000);
    expect(expiresIn).toBeLessThanOrEqual((REAUTH_TTL_SECONDS + 10) * 1000);
    const granted = await grantRow(grant.reauthToken);
    expect(granted).toMatchObject({ user_id: user.userId, session_id: await sessionIdOf(user.cookie), used_at: null });
    expect(granted!.expires_at.toISOString()).toBe(grant.expiresAt);
    const dump = JSON.stringify((await h.db.pool.query('SELECT * FROM reauth_grants WHERE user_id = $1', [user.userId])).rows);
    expect(dump).not.toContain(grant.reauthToken);
  });

  it('tài khoản chỉ có số điện thoại (không email) xác nhận lại được', async () => {
    const user = await signUpPhoneOnly(h);
    expect(ReauthGrant.parse((await confirm(user.cookie, TEST_PASSWORD)).body).reauthToken).toBeTruthy();
  });

  it('sai mật khẩu → 401 INVALID_CREDENTIALS, không cấp token, không lộ gì thêm; mật khẩu nhập không áp quy tắc mật khẩu mới', async () => {
    const user = await signUp(h);
    const error = expectError(await confirm(user.cookie, WRONG), 401, 'INVALID_CREDENTIALS');
    expect(error.message).toBe('Mật khẩu chưa đúng.');
    expect(error.details ?? null).toBeNull();
    // Chuỗi yếu (không đạt `Password`) vẫn chỉ là "sai", không phải 400.
    expectError(await confirm(user.cookie, 'a'), 401, 'INVALID_CREDENTIALS');
    expect((await h.db.pool.query('SELECT 1 FROM reauth_grants WHERE user_id = $1', [user.userId])).rows).toEqual([]);
  });

  it('sai 5 lần liên tiếp → lần thứ 5 là 429 REAUTH_LOCKED {retryAfterSeconds ≤ 15 phút}; mật khẩu đúng cũng bị chặn; tài khoản khác không bị ảnh hưởng', async () => {
    const user = await signUp(h);
    const other = await signUp(h);
    for (let i = 1; i < REAUTH_MAX_FAILURES; i++) expectError(await confirm(user.cookie, WRONG), 401, 'INVALID_CREDENTIALS');
    const locked = expectError(await confirm(user.cookie, WRONG), 429, 'REAUTH_LOCKED');
    const retryAfter = (locked.details as { retryAfterSeconds: number }).retryAfterSeconds;
    expect(retryAfter).toBeGreaterThan(REAUTH_LOCK_SECONDS - 10);
    expect(retryAfter).toBeLessThanOrEqual(REAUTH_LOCK_SECONDS);
    expectError(await confirm(user.cookie, TEST_PASSWORD), 429, 'REAUTH_LOCKED');
    expect((await h.db.pool.query('SELECT 1 FROM reauth_grants WHERE user_id = $1', [user.userId])).rows).toEqual([]);
    expect((await confirm(other.cookie, TEST_PASSWORD)).status).toBe(200);
    // Hết 15 phút (lùi mốc các lượt thử) thì mở lại.
    await h.db.orm.execute(
      sql`UPDATE reauth_attempts SET created_at = created_at - make_interval(secs => ${REAUTH_LOCK_SECONDS + 1}) WHERE user_id = ${user.userId}`,
    );
    expect((await confirm(user.cookie, TEST_PASSWORD)).status).toBe(200);
  });

  it('khóa tính 15 phút từ lượt sai THỨ 5, không từ lượt đầu: 4 lượt cách đây 14 phút rồi lượt thứ 5 → khóa gần đủ 15 phút', async () => {
    const user = await signUp(h);
    for (let i = 1; i < REAUTH_MAX_FAILURES; i++) expectError(await confirm(user.cookie, WRONG), 401, 'INVALID_CREDENTIALS');
    await h.db.orm.execute(
      sql`UPDATE reauth_attempts SET created_at = created_at - interval '14 minutes' WHERE user_id = ${user.userId}`,
    );
    const locked = expectError(await confirm(user.cookie, WRONG), 429, 'REAUTH_LOCKED');
    expect((locked.details as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(REAUTH_LOCK_SECONDS - 10);
    // 10 phút sau lượt thứ 5: còn khóa (khoảng 5 phút), dù 4 lượt đầu đã cũ hơn 15 phút.
    await h.db.orm.execute(
      sql`UPDATE reauth_attempts SET created_at = created_at - interval '10 minutes' WHERE user_id = ${user.userId}`,
    );
    const still = expectError(await confirm(user.cookie, TEST_PASSWORD), 429, 'REAUTH_LOCKED');
    const left = (still.details as { retryAfterSeconds: number }).retryAfterSeconds;
    expect(left).toBeGreaterThan(4 * 60);
    expect(left).toBeLessThanOrEqual(5 * 60 + 5);
    // Quá 15 phút kể từ lượt thứ 5 thì mở lại.
    await h.db.orm.execute(
      sql`UPDATE reauth_attempts SET created_at = created_at - interval '6 minutes' WHERE user_id = ${user.userId}`,
    );
    expect((await confirm(user.cookie, TEST_PASSWORD)).status).toBe(200);
  });

  it('mật khẩu đúng xóa bộ đếm sai: sai 4 lần, đúng, rồi sai 4 lần nữa vẫn chưa khóa', async () => {
    const user = await signUp(h);
    for (let i = 1; i < REAUTH_MAX_FAILURES; i++) await confirm(user.cookie, WRONG);
    expect((await confirm(user.cookie, TEST_PASSWORD)).status).toBe(200);
    expect(await failureRows(user.userId)).toBe(0);
    for (let i = 1; i < REAUTH_MAX_FAILURES; i++) expectError(await confirm(user.cookie, WRONG), 401, 'INVALID_CREDENTIALS');
  });

  it('request sai song song không đoán được quá 5 lần (khóa theo tài khoản)', async () => {
    const user = await signUp(h);
    const results = await Promise.all(Array.from({ length: 12 }, () => confirm(user.cookie, WRONG)));
    const codes = results.map((r) => errorOf(r).code);
    // Chỉ 5 lượt được kiểm mật khẩu; request còn lại bị chặn. Lượt đang chạy có thể đã thấy khóa khi xong nên trả
    // `REAUTH_LOCKED` thay vì sai mật khẩu; không request nào được 200.
    expect(codes.every((c) => c === 'INVALID_CREDENTIALS' || c === 'REAUTH_LOCKED')).toBe(true);
    expect(codes.filter((c) => c === 'INVALID_CREDENTIALS').length).toBeLessThan(REAUTH_MAX_FAILURES);
    expect(codes.filter((c) => c === 'REAUTH_LOCKED').length).toBeGreaterThanOrEqual(12 - REAUTH_MAX_FAILURES);
    expect(await failureRows(user.userId)).toBe(REAUTH_MAX_FAILURES);
  });

  it('body sai → 400 VALIDATION_FAILED, không đếm lần sai', async () => {
    const user = await signUp(h);
    for (const password of ['', 123456, undefined, 'a'.repeat(129)]) {
      expectError(await confirm(user.cookie, password), 400, 'VALIDATION_FAILED');
    }
    expect(await failureRows(user.userId)).toBe(0);
  });

  it('email-code đã gỡ → 404, không gửi email; chưa đăng nhập → 401', async () => {
    const user = await signUp(h);
    const sent = h.email.sent.length;
    expect((await h.http.post('/v1/identity/reauth/email-code').set('cookie', user.cookie)).status).toBe(404);
    expectError(await h.http.post('/v1/identity/reauth').send({ password: TEST_PASSWORD }), 401, 'UNAUTHENTICATED');
    expect(h.email.sent).toHaveLength(sent);
  });
});

describe('tiêu lần xác nhận (consumeReauth)', () => {
  it('dùng một lần: lần đầu ok (đánh dấu used_at), lần sau REAUTH_REQUIRED', async () => {
    const user = await signUp(h);
    const token = await reauthToken(h, user);
    const sessionId = await sessionIdOf(user.cookie);
    expect(await consume(user.userId, sessionId, token)).toBe('ok');
    expect((await grantRow(token))?.used_at).not.toBeNull();
    expect(await consume(user.userId, sessionId, token)).toBe('REAUTH_REQUIRED:password');
  });

  it('transaction của thao tác rollback → lần xác nhận vẫn còn dùng được', async () => {
    const user = await signUp(h);
    const token = await reauthToken(h, user);
    const sessionId = await sessionIdOf(user.cookie);
    await expect(
      h.db.transaction(async (tx) => {
        await consumeReauth(tx, { userId: user.userId, sessionId, token });
        throw new Error('thao tác lỗi');
      }),
    ).rejects.toThrow('thao tác lỗi');
    expect((await grantRow(token))?.used_at).toBeNull();
    expect(await consume(user.userId, sessionId, token)).toBe('ok');
  });

  it('thiếu token, token lạ, hết hạn, session khác, user khác → REAUTH_REQUIRED {method: password}', async () => {
    const user = await signUp(h);
    const token = await reauthToken(h, user);
    const sessionId = await sessionIdOf(user.cookie);
    const other = await signUp(h);

    expect(await consume(user.userId, sessionId, undefined)).toBe('REAUTH_REQUIRED:password');
    expect(await consume(user.userId, sessionId, '')).toBe('REAUTH_REQUIRED:password');
    expect(await consume(user.userId, sessionId, 'khong-phai-token')).toBe('REAUTH_REQUIRED:password');
    // Session khác của cùng tài khoản (đăng nhập ở máy khác) không dùng được token của session này.
    const secondSession = await sessionIdOf(await signIn(h, user.email));
    expect(await consume(user.userId, secondSession, token)).toBe('REAUTH_REQUIRED:password');
    // Tài khoản khác (kể cả cùng session id) không dùng được.
    expect(await consume(other.userId, sessionId, token)).toBe('REAUTH_REQUIRED:password');
    expect((await grantRow(token))?.used_at).toBeNull();

    // Quá 5 phút.
    await h.db.pool.query(`UPDATE reauth_grants SET expires_at = now() - interval '1 second' WHERE token_hash = $1`, [
      sha256(token),
    ]);
    expect(await consume(user.userId, sessionId, token)).toBe('REAUTH_REQUIRED:password');
  });

  it('hai thao tác song song cùng token: đúng một lần tiêu được', async () => {
    const user = await signUp(h);
    const token = await reauthToken(h, user);
    const sessionId = await sessionIdOf(user.cookie);
    const results = await Promise.all([1, 2, 3].map(() => consume(user.userId, sessionId, token)));
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);
  });

  it('đăng xuất → lần xác nhận của session bị xóa theo', async () => {
    const user = await signUp(h);
    const token = await reauthToken(h, user);
    await h.http.post('/v1/identity/sign-out').set('cookie', user.cookie).expect(204);
    expect(await grantRow(token)).toBeUndefined();
  });
});
