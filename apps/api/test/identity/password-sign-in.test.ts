import { randomInt } from 'node:crypto';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { ErrorResponse, Me, SignInLockedDetails, SignInResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAccount } from '../../src/modules/identity/accounts.js';
import type { Auth } from '../../src/modules/identity/auth.js';
import { findOrCreateUserByEmail, userContacts } from '../../src/modules/identity/index.js';
import { SignInRateLimiter } from '../../src/modules/identity/sign-in-rate-limit.js';
import { INTERNAL_EMAIL_DOMAIN } from '../../src/modules/identity/internal-email.js';
import { createHarness, newEmail, newPhone, sessionCookie, signUp, signUpPhoneOnly, TEST_PASSWORD, type Harness } from './harness.js';

/*
 * Đăng nhập bằng mật khẩu (`POST /v1/identity/sign-in`): theo số điện thoại hoặc email, mọi thất bại cùng một lỗi, khóa
 * theo `identifier` và theo IP. TRUST_PROXY_HOPS=1: mỗi test dùng IP riêng (X-Forwarded-For) để bộ đếm theo IP của test
 * này không chặn các file test khác chạy song song (cùng một DB, cùng IP loopback).
 */

const GENERIC_MESSAGE = 'SĐT, email, tên đăng nhập hoặc mật khẩu chưa đúng.';
let h: Harness;

beforeAll(async () => {
  h = await createHarness({ TRUST_PROXY_HOPS: 1 });
});
afterAll(async () => {
  await h.close();
});

let ipSeq = 0;
const uniqueIp = (): string => `10.${randomInt(0, 256)}.${randomInt(0, 256)}.${(ipSeq = (ipSeq + 1) % 250) + 1}`;

const signInReq = (identifier: string, password: string, ip: string) =>
  h.http.post('/v1/identity/sign-in').set('x-forwarded-for', ip).send({ identifier, password });
const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

/**
 * Dời thời gian về quá khứ `minutes` phút cho các lượt thử của `column` = `hmac` và khóa tương ứng (`sign_in_locks`
 * giữ `locked_until`, nên cũng phải lùi cùng để mô phỏng thời gian trôi).
 */
async function ageSignIn(column: 'identifier_hmac' | 'ip_hmac', hmac: string, minutes: number): Promise<void> {
  await h.db.pool.query(
    `UPDATE sign_in_attempts SET created_at = created_at - make_interval(mins => $2) WHERE ${column} = $1`,
    [hmac, minutes],
  );
  await h.db.pool.query(`UPDATE sign_in_locks SET locked_until = locked_until - make_interval(mins => $2) WHERE key_hmac = $1`, [
    hmac,
    minutes,
  ]);
}

const authOf = (): Auth => h.app.get<AuthService<Auth>>(AuthService).instance;
async function accountWith(input: { phone: string | null; email: string | null; name?: string }) {
  return h.db.transaction((tx) =>
    createAccount(tx, authOf(), { name: input.name ?? 'An', phone: input.phone, email: input.email, password: TEST_PASSWORD, consented: true }),
  );
}

describe('đăng nhập thành công', () => {
  it.each([
    ['dạng 0xxxxxxxxx', (p: string) => p],
    ['dạng +84 có khoảng trắng', (p: string) => `+84 ${p.slice(1, 4)} ${p.slice(4, 7)} ${p.slice(7)}`],
    ['dạng có dấu chấm', (p: string) => `${p.slice(0, 4)}.${p.slice(4, 7)}.${p.slice(7)}`],
  ])('bằng số điện thoại %s', async (_label, format) => {
    const phone = newPhone();
    const { userId } = await accountWith({ phone, email: null });
    const res = await signInReq(format(phone), TEST_PASSWORD, uniqueIp()).expect(200);
    expect(SignInResponse.parse(res.body)).toEqual({ consentRequired: false });
    const me = await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200);
    expect(Me.parse(me.body)).toMatchObject({ id: userId, phone, email: null });
  });

  it('bằng email, không phân biệt hoa thường và khoảng trắng hai đầu', async () => {
    const email = newEmail();
    const { userId } = await accountWith({ phone: null, email });
    const res = await signInReq(`  ${email.toUpperCase()} `, TEST_PASSWORD, uniqueIp()).expect(200);
    const me = await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200);
    expect(Me.parse(me.body)).toMatchObject({ id: userId, email, phone: null });
  });

  it('tài khoản chưa đồng ý NĐ 13 → consentRequired', async () => {
    const email = newEmail();
    await h.db.transaction((tx) =>
      createAccount(tx, authOf(), { name: '', phone: null, email, password: TEST_PASSWORD, consented: false }),
    );
    const res = await signInReq(email, TEST_PASSWORD, uniqueIp()).expect(200);
    expect(SignInResponse.parse(res.body).consentRequired).toBe(true);
  });
});

describe('thất bại', () => {
  it('không có tài khoản, tài khoản không mật khẩu, sai mật khẩu: cùng mã lỗi, cùng thông báo, cùng status', async () => {
    const ip = uniqueIp();
    const wrongPassword = await signUp(h);
    const buyerEmail = newEmail();
    await findOrCreateUserByEmail(h.db.orm, buyerEmail);

    const results = [
      await signInReq(newEmail(), TEST_PASSWORD, ip),
      await signInReq(newPhone(), TEST_PASSWORD, ip),
      await signInReq(buyerEmail, TEST_PASSWORD, ip),
      await signInReq(wrongPassword.email, 'Sai-mat-khau1', ip),
    ];
    for (const res of results) {
      expect(res.status).toBe(401);
      expect(errorOf(res.body)).toMatchObject({ code: 'INVALID_CREDENTIALS', message: GENERIC_MESSAGE });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('identifier sai dạng cũng cùng lỗi', async () => {
    const res = await signInReq('abc', TEST_PASSWORD, uniqueIp());
    expect(res.status).toBe(401);
    expect(errorOf(res.body)).toMatchObject({ code: 'INVALID_CREDENTIALS', message: GENERIC_MESSAGE });
  });

  it('địa chỉ nội bộ làm identifier không khớp dù mật khẩu đúng, và không lọt ra response', async () => {
    const phoneOnly = await signUpPhoneOnly(h);
    const { rows } = await h.db.orm.execute<{ email: string }>(sql`SELECT email FROM users WHERE id = ${phoneOnly.userId}`);
    const internal = rows[0]!.email;
    expect(internal.endsWith(`@${INTERNAL_EMAIL_DOMAIN}`)).toBe(true);

    const res = await signInReq(internal, TEST_PASSWORD, uniqueIp());
    expect(res.status).toBe(401);
    expect(errorOf(res.body)).toMatchObject({ code: 'INVALID_CREDENTIALS', message: GENERIC_MESSAGE });
    expect(res.text).not.toContain(INTERNAL_EMAIL_DOMAIN);

    const me = await h.http.get('/v1/identity/me').set('cookie', phoneOnly.cookie).expect(200);
    expect(me.text).not.toContain(INTERNAL_EMAIL_DOMAIN);
    expect(Me.parse(me.body).email).toBeNull();
  });

  it('thất bại vẫn chạy một lần băm (identifier không tồn tại và tài khoản không mật khẩu)', async () => {
    const hash = vi.spyOn((await authOf().$context).password, 'hash');
    try {
      const buyerEmail = newEmail();
      await findOrCreateUserByEmail(h.db.orm, buyerEmail);
      await signInReq(newEmail(), TEST_PASSWORD, uniqueIp()).expect(401);
      expect(hash).toHaveBeenCalledTimes(1);
      await signInReq(buyerEmail, TEST_PASSWORD, uniqueIp()).expect(401);
      expect(hash).toHaveBeenCalledTimes(2);
    } finally {
      hash.mockRestore();
    }
  });

  it('thiếu trường hoặc mật khẩu dài hơn 128 ký tự → 400', async () => {
    await h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier: 'a@b.vn' }).expect(400);
    await signInReq('a@b.vn', 'x'.repeat(129), uniqueIp()).expect(400);
  });
});

describe('khóa', () => {
  it('5 lần sai → SIGN_IN_LOCKED kèm retryAfterSeconds; đúng mật khẩu cũng bị chặn trong lúc khóa', async () => {
    const user = await signUp(h);
    const ip = uniqueIp();
    for (let i = 0; i < 4; i++) {
      const res = await signInReq(user.email, 'Sai-mat-khau1', ip);
      expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
    }
    const fifth = await signInReq(user.email, 'Sai-mat-khau1', ip);
    expect(fifth.status).toBe(429);
    expect(errorOf(fifth.body).code).toBe('SIGN_IN_LOCKED');
    const details = SignInLockedDetails.parse(errorOf(fifth.body).details);
    expect(details.retryAfterSeconds).toBeGreaterThan(0);
    expect(details.retryAfterSeconds).toBeLessThanOrEqual(15 * 60);

    // Khóa theo identifier: đổi IP, dạng viết khác của cùng email vẫn bị chặn dù mật khẩu đúng.
    const locked = await signInReq(user.email.toUpperCase(), TEST_PASSWORD, uniqueIp());
    expect(locked.status).toBe(429);
    expect(errorOf(locked.body).code).toBe('SIGN_IN_LOCKED');
    expect(locked.headers['set-cookie']).toBeUndefined();
  });

  it('identifier không tồn tại cũng bị khóa như thật', async () => {
    const ghost = newPhone();
    const ip = uniqueIp();
    for (let i = 0; i < 4; i++) await signInReq(ghost, TEST_PASSWORD, ip).expect(401);
    const fifth = await signInReq(ghost, TEST_PASSWORD, ip);
    expect(fifth.status).toBe(429);
    expect(errorOf(fifth.body).code).toBe('SIGN_IN_LOCKED');
    expect(SignInLockedDetails.safeParse(errorOf(fifth.body).details).success).toBe(true);
  });

  it('quá 15 phút thì mở lại', async () => {
    const user = await signUp(h);
    const ip = uniqueIp();
    for (let i = 0; i < 5; i++) await signInReq(user.email, 'Sai-mat-khau1', ip);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(429);
    const hmac = h.app.get(SignInRateLimiter).identifierHmac(`email:${user.email}`);
    // Story 11.1: cùng lúc khóa theo tài khoản (`user:<id>`); thời gian trôi cho cả hai khóa.
    const userHmac = h.app.get(SignInRateLimiter).identifierHmac(`user:${user.userId}`);
    await ageSignIn('identifier_hmac', hmac, 16);
    await ageSignIn('identifier_hmac', userHmac, 16);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(200);
  });

  it('khóa identifier tính 15 phút từ lượt thứ 5, không từ lượt đầu (4 lượt cách đây 14 phút)', async () => {
    const user = await signUp(h);
    const ip = uniqueIp();
    for (let i = 0; i < 4; i++) await signInReq(user.email, 'Sai-mat-khau1', ip).expect(401);
    const hmac = h.app.get(SignInRateLimiter).identifierHmac(`email:${user.email}`);
    // Story 11.1: lượt sai cũng đếm vào khóa theo tài khoản (`user:<id>`); thời gian trôi cho cả hai.
    const userHmac = h.app.get(SignInRateLimiter).identifierHmac(`user:${user.userId}`);
    const age = async (minutes: number) => {
      await ageSignIn('identifier_hmac', hmac, minutes);
      await ageSignIn('identifier_hmac', userHmac, minutes);
    };
    await age(14);
    const fifth = await signInReq(user.email, 'Sai-mat-khau1', ip);
    expect(errorOf(fifth.body).code).toBe('SIGN_IN_LOCKED');
    expect(SignInLockedDetails.parse(errorOf(fifth.body).details).retryAfterSeconds).toBeGreaterThan(15 * 60 - 10);
    // 10 phút sau lượt thứ 5: còn khóa khoảng 5 phút.
    await age(10);
    const still = await signInReq(user.email, TEST_PASSWORD, ip);
    expect(still.status).toBe(429);
    const left = SignInLockedDetails.parse(errorOf(still.body).details).retryAfterSeconds;
    expect(left).toBeGreaterThan(4 * 60);
    expect(left).toBeLessThanOrEqual(5 * 60 + 5);
    await age(6);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(200);
  });

  it('chặn IP tính 15 phút từ lượt thứ 30, không từ lượt đầu (29 lượt cách đây 14 phút)', async () => {
    const user = await signUp(h);
    const ip = uniqueIp();
    const ipHmac = h.app.get(SignInRateLimiter).ipHmac(ip);
    // 29 lượt trải trong 14 phút (khác identifier, nên khóa theo identifier không chạm).
    await h.db.orm.execute(sql`
      INSERT INTO sign_in_attempts (identifier_hmac, ip_hmac, created_at)
      SELECT 'ip-fill-' || g::text, ${ipHmac}, now() - make_interval(secs => 840 - g * 10) FROM generate_series(1, 29) g`);
    const thirtieth = await signInReq(newEmail(), 'Sai-mat-khau1', ip);
    expect(errorOf(thirtieth.body).code).toBe('SIGN_IN_LOCKED');
    expect(SignInLockedDetails.parse(errorOf(thirtieth.body).details).retryAfterSeconds).toBeGreaterThan(15 * 60 - 10);
    await ageSignIn('ip_hmac', ipHmac, 10);
    const still = await signInReq(user.email, TEST_PASSWORD, ip);
    expect(still.status).toBe(429);
    expect(SignInLockedDetails.parse(errorOf(still.body).details).retryAfterSeconds).toBeGreaterThan(4 * 60);
    await ageSignIn('ip_hmac', ipHmac, 6);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(200);
  });

  it('30 lần sai từ một IP (identifier khác nhau) → chặn IP đó 15 phút, kể cả đúng mật khẩu', async () => {
    const user = await signUp(h);
    const ip = uniqueIp();
    // Mỗi lượt dùng một identifier riêng nên khóa theo identifier không chạm; 29 lượt sai đầu đều là sai thông tin.
    for (let i = 0; i < 29; i++) {
      const res = await signInReq(newEmail(), 'Sai-mat-khau1', ip);
      expect(res.status).toBe(401);
      expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
    }
    // Lượt sai thứ 30 đưa IP tới ngưỡng: trả khóa ngay (xem `lockedAfterFailure`).
    const thirtieth = await signInReq(newEmail(), 'Sai-mat-khau1', ip);
    expect(thirtieth.status).toBe(429);
    expect(errorOf(thirtieth.body).code).toBe('SIGN_IN_LOCKED');
    const blocked = await signInReq(user.email, TEST_PASSWORD, ip);
    expect(blocked.status).toBe(429);
    expect(errorOf(blocked.body).code).toBe('SIGN_IN_LOCKED');
    // IP khác vẫn đăng nhập được.
    await signInReq(user.email, TEST_PASSWORD, uniqueIp()).expect(200);
  });

  it('lượt thứ 30 từ một IP là đăng nhập ĐÚNG: không khóa IP (ngưỡng IP chỉ tính lượt sai)', async () => {
    const user = await signUp(h);
    const other = await signUp(h);
    const ip = uniqueIp();
    for (let i = 0; i < 29; i++) await signInReq(newEmail(), 'Sai-mat-khau1', ip).expect(401);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(200);
    // Người khác cùng IP vẫn đăng nhập được; một lượt sai nữa (thứ 30) mới khóa.
    await signInReq(other.email, TEST_PASSWORD, ip).expect(200);
    const thirtieth = await signInReq(newEmail(), 'Sai-mat-khau1', ip);
    expect(thirtieth.status).toBe(429);
  });

  it('đăng nhập đúng xóa bộ đếm của identifier', async () => {
    const user = await signUp(h);
    const ip = uniqueIp();
    for (let i = 0; i < 4; i++) await signInReq(user.email, 'Sai-mat-khau1', ip).expect(401);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(200);
    // Nếu bộ đếm không bị xóa, lần sai thứ 5 (và các lần sau) sẽ khóa.
    for (let i = 0; i < 4; i++) await signInReq(user.email, 'Sai-mat-khau1', ip).expect(401);
    await signInReq(user.email, TEST_PASSWORD, ip).expect(200);
  });

  it('bộ đếm chỉ lưu HMAC, không có email, số điện thoại hay IP dạng rõ', async () => {
    const email = newEmail();
    const ip = uniqueIp();
    await signInReq(email, 'Sai-mat-khau1', ip).expect(401);
    const { rows } = await h.db.orm.execute<{ row: string }>(sql`SELECT t::text AS row FROM sign_in_attempts t ORDER BY created_at DESC LIMIT 20`);
    const dump = rows.map((r) => r.row).join('\n');
    expect(dump).not.toContain(email);
    expect(dump).not.toContain(ip);
  });
});

describe('Me và userContacts', () => {
  it('tài khoản không email: Me.email null, có phone và name; userContacts cũng null', async () => {
    const user = await signUpPhoneOnly(h);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', user.cookie).expect(200)).body);
    expect(me).toMatchObject({ id: user.userId, email: null, phone: user.phone, name: 'Người Dùng Test' });
    const contacts = await userContacts(h.db.orm, [user.userId]);
    expect(contacts.get(user.userId)).toEqual({ email: null, phone: user.phone, name: 'Người Dùng Test' });
  });

  it('POST /consent cũng trả email null cho tài khoản không email', async () => {
    const phone = newPhone();
    await accountWith({ phone, email: null });
    const cookie = sessionCookie((await signInReq(phone, TEST_PASSWORD, uniqueIp()).expect(200)).headers['set-cookie']);
    const res = await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
    expect(Me.parse(res.body)).toMatchObject({ email: null, phone });
    expect(res.text).not.toContain(INTERNAL_EMAIL_DOMAIN);
  });
});

describe('đổi số đăng nhập giữa lúc đăng nhập', () => {
  it.each([
    ['số điện thoại', 'phone'],
    ['email', 'email'],
  ] as const)('%s đổi sau khi mật khẩu được kiểm: phiên vừa cấp bị hủy, INVALID_CREDENTIALS, không phiên nào sống sót', async (_label, kind) => {
    const phone = newPhone();
    const email = newEmail();
    const { userId } = await accountWith({ phone, email });
    const api = authOf().api as unknown as { signInEmail: (...args: unknown[]) => Promise<unknown> };
    const original = api.signInEmail.bind(api);
    // Mô phỏng: kiểm mật khẩu xong, rồi (đổi số liên hệ của Owner) identifier đã dùng không còn là của tài khoản này, mật khẩu
    // thì không đổi nên chỉ so mật khẩu không đủ.
    const spy = vi.spyOn(api, 'signInEmail').mockImplementation(async (...args: unknown[]) => {
      const result = await original(...args);
      if (kind === 'phone') await h.db.pool.query('UPDATE users SET phone = $2 WHERE id = $1', [userId, newPhone()]);
      else await h.db.pool.query('UPDATE users SET email = $2 WHERE id = $1', [userId, newEmail()]);
      return result;
    });
    try {
      const res = await signInReq(kind === 'phone' ? phone : email, TEST_PASSWORD, uniqueIp());
      expect(res.status).toBe(401);
      expect(errorOf(res.body).code).toBe('INVALID_CREDENTIALS');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await h.db.pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [userId])).rowCount).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});
