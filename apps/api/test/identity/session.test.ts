import { AllowAnonymous, AuthService } from '@thallesp/nestjs-better-auth';
import { ErrorResponse, Me } from '@tickee/contracts';
import { APIError } from 'better-auth/api';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isAuthHttpPathAllowed } from '../../src/modules/identity/auth-http-gate.js';
import { PUBLIC_ROUTE_KEY } from '../../src/platform/http/index.js';
import { TEST_WEB_ORIGIN } from '../helpers.js';
import {
  createHarness,
  newEmail,
  sessionCookie,
  sessionSetCookie,
  signIn,
  signUp,
  TEST_PASSWORD,
  uniqueIp,
  type Harness,
} from './harness.js';

/*
 * Session, đồng ý NĐ 13, đăng xuất và ranh giới HTTP của Better Auth (trước đây nằm chung với đăng nhập bằng mã email,
 * đã gỡ): phiên do `POST /v1/identity/sign-in` cấp; các luật về phiên không đổi.
 */

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

async function countRows(table: 'users' | 'sessions', email: string): Promise<number> {
  const query =
    table === 'users'
      ? sql`SELECT count(*)::int AS n FROM users WHERE email = ${email}`
      : sql`SELECT count(*)::int AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = ${email}`;
  const { rows } = await h.db.orm.execute<{ n: number }>(query);
  return rows[0]!.n;
}

/** Tài khoản MỚI chưa đồng ý NĐ 13, đăng nhập bằng mật khẩu → cookie session và `consentRequired` của chính response đăng nhập. */
async function signInFresh(email: string): Promise<{ cookie: string; consentRequired: boolean }> {
  const cookie = await signIn(h, email);
  const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
  return { cookie, consentRequired: me.consentedAt === null };
}

describe('session, đồng ý NĐ 13 và đăng xuất', () => {
  it('chưa đăng nhập → me và endpoint cần đăng nhập trả 401 UNAUTHENTICATED', async () => {
    for (const path of ['/v1/identity/me', '/v1/test-protected']) {
      const res = await h.http.get(path);
      expect(res.status).toBe(401);
      expect(errorOf(res.body).code).toBe('UNAUTHENTICATED');
    }
    const res = await h.http.post('/v1/identity/consent');
    expect(errorOf(res.body).code).toBe('UNAUTHENTICATED');
  });

  it('chưa đồng ý → endpoint khác 403 CONSENT_REQUIRED; me/consent dùng được; đồng ý xong thì qua', async () => {
    const email = newEmail();
    const { cookie, consentRequired } = await signInFresh(email);
    expect(consentRequired).toBe(true);

    const blocked = await h.http.get('/v1/test-protected').set('cookie', cookie);
    expect(blocked.status).toBe(403);
    expect(errorOf(blocked.body).code).toBe('CONSENT_REQUIRED');

    const me = await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    expect(Me.parse(me.body)).toMatchObject({ email, consentedAt: null });

    const consent = await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
    const consented = Me.parse(consent.body);
    expect(consented.consentedAt).not.toBeNull();
    const { rows } = await h.db.orm.execute<{ consented_at: string | null }>(
      sql`SELECT consented_at FROM users WHERE email = ${email}`,
    );
    expect(new Date(rows[0]!.consented_at!).toISOString()).toBe(consented.consentedAt);

    // Đồng ý lần nữa giữ nguyên thời điểm đầu.
    const again = await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
    expect(again.body.consentedAt).toBe(consented.consentedAt);

    await h.http.get('/v1/test-protected').set('cookie', cookie).expect(200);
    const meAfter = await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    expect(meAfter.body.consentedAt).toBe(consented.consentedAt);
  });

  it('session được gia hạn khi dùng: cookie mới được chuyển tiếp cho trình duyệt', async () => {
    const email = newEmail();
    const cookie = await signIn(h, email);
    const fresh = await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    expect(fresh.headers['set-cookie']).toBeUndefined();

    // Session 7 ngày đã qua hơn 1 ngày (updateAge) → Better Auth gia hạn và set lại cookie.
    await h.db.orm.execute(
      sql`UPDATE sessions SET expires_at = now() + interval '5 days' FROM users WHERE users.id = sessions.user_id AND users.email = ${email}`,
    );
    const refreshed = await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    const setCookie = ([] as string[]).concat(refreshed.headers['set-cookie'] ?? []);
    expect(setCookie.find((c) => c.startsWith('tickee.session_token='))).toMatch(/Max-Age=604800/);
    const { rows } = await h.db.orm.execute<{ days: number }>(
      sql`SELECT extract(epoch FROM s.expires_at - now()) / 86400 AS days FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = ${email}`,
    );
    expect(Number(rows[0]!.days)).toBeGreaterThan(6.9);
  });

  it('Better Auth lỗi khi tra session → coi như chưa đăng nhập (401, @OptionalAuth vẫn qua), không phải 500', async () => {
    const cookie = await signIn(h, newEmail());
    await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
    const api = h.app.get(AuthService).api as { getSession: (...args: unknown[]) => Promise<unknown> };
    const failing = () => Promise.reject(new APIError('UNAUTHORIZED', { message: 'Failed to get session' }));
    const spy = vi.spyOn(api, 'getSession').mockImplementation(failing);
    try {
      const me = await h.http.get('/v1/identity/me').set('cookie', cookie);
      expect(me.status).toBe(401);
      expect(errorOf(me.body).code).toBe('UNAUTHENTICATED');
      const optional = await h.http.get('/v1/test-protected/optional').set('cookie', cookie).expect(200);
      expect(optional.body).toEqual({ signedIn: false });
    } finally {
      spy.mockRestore();
    }
    const optional = await h.http.get('/v1/test-protected/optional').set('cookie', cookie).expect(200);
    expect(optional.body).toEqual({ signedIn: true });
  });

  it('API_PUBLIC_URL https + AUTH_COOKIE_DOMAIN → cookie __Secure-, Secure, Domain cha', async () => {
    const secure = await createHarness({ API_PUBLIC_URL: 'https://api.tickee.test', AUTH_COOKIE_DOMAIN: 'tickee.test' });
    try {
      const email = newEmail();
      await signUp(secure, email);
      const res = await secure.http
        .post('/v1/identity/sign-in')
        .set('x-forwarded-for', uniqueIp())
        .send({ identifier: email, password: TEST_PASSWORD })
        .expect(200);
      const cookie = sessionSetCookie(res.headers['set-cookie']);
      expect(cookie).toMatch(/^__Secure-tickee\.session_token=/);
      expect(cookie).toMatch(/;\s*Secure/i);
      expect(cookie).toMatch(/;\s*Domain=\.?tickee\.test(;|$)/i);
      expect(cookie).toMatch(/;\s*HttpOnly/i);
      expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    } finally {
      await secure.close();
    }
  });

  it('chưa đồng ý vẫn đăng xuất được; sign-out xóa dòng session và trả cookie hết hạn', async () => {
    const email = newEmail();
    const cookie = await signIn(h, email);
    expect(await countRows('sessions', email)).toBe(1);

    const res = await h.http.post('/v1/identity/sign-out').set('cookie', cookie);
    expect(res.status).toBe(204);
    const expired = ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('tickee.session_token='));
    expect(expired).toMatch(/Max-Age=0/i);
    expect(await countRows('sessions', email)).toBe(0);

    const me = await h.http.get('/v1/identity/me').set('cookie', cookie);
    expect(me.status).toBe(401);
  });
});

describe('không còn đăng nhập Google', () => {
  it('POST /v1/auth/sign-in/social {provider: "google"} và GET /v1/auth/callback/google đều không tạo session, trả 4xx', async () => {
    const before = await h.db.orm.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM sessions`);

    const start = await h.http
      .post('/v1/auth/sign-in/social')
      .set('origin', TEST_WEB_ORIGIN)
      .send({ provider: 'google', callbackURL: `${TEST_WEB_ORIGIN}/`, disableRedirect: true });
    expect(start.status).toBeGreaterThanOrEqual(400);
    expect(start.status).toBeLessThan(500);
    expect(start.headers['set-cookie']).toBeUndefined();
    expect(JSON.stringify(start.body)).not.toContain('accounts.google.com');

    const callback = await h.http.get('/v1/auth/callback/google?code=x&state=y');
    expect(callback.status).toBeGreaterThanOrEqual(400);
    expect(callback.status).toBeLessThan(500);
    expect(callback.headers['set-cookie']).toBeUndefined();

    const after = await h.db.orm.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM sessions`);
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n);
  });

  it('user có sẵn dòng accounts provider google đăng nhập bằng mật khẩu cùng email: vẫn là user đó (cùng users.id), không tạo user mới', async () => {
    const email = newEmail();
    const { rows } = await h.db.orm.execute<{ id: string }>(
      sql`INSERT INTO users (email, name, email_verified, consented_at) VALUES (${email}, 'Người Cũ', true, now()) RETURNING id`,
    );
    const userId = rows[0]!.id;
    await h.db.orm.execute(
      sql`INSERT INTO accounts (user_id, account_id, provider_id) VALUES (${userId}, ${`google-${userId}`}, 'google')`,
    );

    const { cookie, consentRequired } = await signInFresh(email);
    expect(consentRequired).toBe(false);
    const me = await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    expect(Me.parse(me.body)).toMatchObject({ id: userId, email });
    expect(await countRows('users', email)).toBe(1);
    const accounts = await h.db.orm.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM accounts WHERE user_id = ${userId} AND provider_id = 'google'`,
    );
    expect(accounts.rows[0]!.n).toBe(1);
  });
});

describe('ranh giới HTTP', () => {
  it('mọi endpoint HTTP của Better Auth dưới /v1/auth trả 404, kể cả khi có session', async () => {
    const cookie = await signIn(h, newEmail());
    const endpoints = Object.values(h.app.get(AuthService).api as Record<string, { path?: unknown }>)
      .map((e) => e.path)
      .filter((p): p is string => typeof p === 'string');
    // Đủ endpoint lõi; không còn plugin `emailOTP` nên không có đường nào của mã OTP (đăng nhập hay tự tạo tài khoản).
    expect(endpoints.filter((p) => p.toLowerCase().includes('otp'))).toEqual([]);
    expect(endpoints).toEqual(expect.arrayContaining(['/sign-in/social', '/get-session', '/callback/:id']));
    expect(endpoints.length).toBeGreaterThan(20);

    const email = newEmail();
    const sentBefore = h.email.sent.length;
    for (const path of endpoints) {
      const url = `/v1/auth${path.replace(/:[^/]+/g, 'x')}`;
      for (const method of ['get', 'post'] as const) {
        const res = await h.http[method](url)
          .set('origin', TEST_WEB_ORIGIN)
          .set('cookie', cookie)
          .send(method === 'post' ? { email, type: 'sign-in', otp: '123456', name: 'x' } : undefined);
        expect(res.status, `${method.toUpperCase()} ${url}`).toBe(404);
        expect(errorOf(res.body).code).toBe('NOT_FOUND');
      }
    }
    expect(h.email.sent.length).toBe(sentBefore);
  });

  it('allowlist so khớp đường dẫn đã chuẩn hóa, chỉ dưới /v1/auth', () => {
    expect(isAuthHttpPathAllowed('/v1/auth/callback/google?code=x&state=y')).toBe(false);
    expect(isAuthHttpPathAllowed('/v1/auth/callback/github')).toBe(false);
    expect(isAuthHttpPathAllowed('/v1/auth/sign-in/social')).toBe(false);
    const allow = ['/get-session'];
    expect(isAuthHttpPathAllowed('/v1/auth/get-session?x=1', allow)).toBe(true);
    expect(isAuthHttpPathAllowed('/v1/auth/./get-session', allow)).toBe(true);
    expect(isAuthHttpPathAllowed('/v1/auth/sign-out', allow)).toBe(false);
    expect(isAuthHttpPathAllowed('/v1/auth/x/../sign-out', allow)).toBe(false);
    expect(isAuthHttpPathAllowed('/v1/auth/../auth/get-session', allow)).toBe(true);
    expect(isAuthHttpPathAllowed('/v1/authget-session', allow)).toBe(false);
    expect(isAuthHttpPathAllowed('/v1/auth/get-session')).toBe(false);
  });

  it('CORS chỉ cho WEB_ORIGIN kèm credentials, từ chối origin lạ', async () => {
    const preflight = (origin: string) =>
      h.http
        .options('/v1/identity/sign-in')
        .set('origin', origin)
        .set('access-control-request-method', 'POST')
        .set('access-control-request-headers', 'content-type');

    const ok = await preflight(TEST_WEB_ORIGIN);
    expect(ok.headers['access-control-allow-origin']).toBe(TEST_WEB_ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');

    const evil = await preflight('https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();

    const evilAuth = await h.http.get('/v1/auth/get-session').set('origin', 'https://evil.example');
    expect(evilAuth.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('/healthz công khai dù có guard toàn cục; khóa @AllowAnonymous trùng PUBLIC_ROUTE_KEY', async () => {
    await h.http.get('/healthz').expect(200);
    class Marked {}
    AllowAnonymous()(Marked);
    expect(Reflect.getMetadata(PUBLIC_ROUTE_KEY, Marked)).toBe(true);
  });

  it('log của toàn luồng không chứa email, mật khẩu hay token session', async () => {
    const email = newEmail();
    await signUp(h, email);
    const ip = uniqueIp();
    const attempt = (password: string) =>
      h.http.post('/v1/identity/sign-in').set('x-forwarded-for', ip).send({ identifier: email, password });
    const WRONG = 'Sai-mat-khau-9';
    await attempt(WRONG).expect(401);
    const res = await attempt(TEST_PASSWORD).expect(200);
    const cookie = sessionCookie(res.headers['set-cookie']);
    await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
    await h.http.post('/v1/identity/sign-out').set('cookie', cookie).expect(204);

    const token = decodeURIComponent(cookie.split('=')[1]!).split('.')[0]!;
    const raw = h.logs.text;
    expect(raw).toContain('/v1/identity/sign-in');
    expect(raw).not.toContain(email);
    expect(raw).not.toContain(TEST_PASSWORD);
    expect(raw).not.toContain(WRONG);
    expect(raw).not.toContain(token);
  });
});
