import { ErrorResponse, OTP_MAX_ATTEMPTS } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OtpRateLimiter } from '../../src/modules/identity/otp-rate-limit.js';
import { createHarness, newEmail, signUp, uniqueIp, type Harness } from './harness.js';

/*
 * Giới hạn gửi mã và khóa nhập sai của `OtpRateLimiter`, nay chỉ còn phục vụ đặt lại mật khẩu (đăng nhập bằng mã email
 * đã gỡ). Các luật này trước đây được kiểm qua `POST /v1/identity/otp`; ở đây kiểm cùng luật qua `POST
 * /v1/identity/password-reset` và `…/confirm`. Chạy với TRUST_PROXY_HOPS=1 (mặc định của harness): mỗi test dùng IP riêng.
 */

let h: Harness;
const NEW_PASSWORD = 'Moi-Matkhau#9';

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
  h.email.failWith = null;
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;
const request = (email: string, ip: string = uniqueIp(), target: Harness = h) =>
  target.http.post('/v1/identity/password-reset').set('x-forwarded-for', ip).send({ email });
const confirm = (email: string, code: string, ip: string = uniqueIp()) =>
  h.http.post('/v1/identity/password-reset/confirm').set('x-forwarded-for', ip).send({ email, code, newPassword: NEW_PASSWORD });

/** Đổi `n` thành mã sai chắc chắn khác mã thật. */
const wrongCode = (code: string, n = 1): string => String((Number(code) + n) % 1_000_000).padStart(6, '0');

/** Lùi các lần gửi của mọi email `seconds` giây để vượt cửa sổ mà không phải chờ. */
async function ageSendEvents(seconds: number): Promise<void> {
  await h.db.orm.execute(sql`UPDATE otp_send_events SET created_at = created_at - make_interval(secs => ${seconds})`);
}

describe('giới hạn gửi mã đặt lại', () => {
  it('gửi lại trong 60 giây → 429 OTP_RATE_LIMITED kèm retryAfterSeconds', async () => {
    const email = (await signUp(h)).email;
    await request(email).expect(200);
    const res = await request(email);
    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe('OTP_RATE_LIMITED');
    const { retryAfterSeconds } = errorOf(res).details as { retryAfterSeconds: number };
    expect(retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('lần thứ 6 trong một giờ → 429, chờ tới khi lần cũ nhất ra khỏi cửa sổ', async () => {
    const email = (await signUp(h)).email;
    for (let i = 0; i < 5; i++) {
      await request(email).expect(200);
      await ageSendEvents(600); // mỗi lần cách nhau 10 phút
    }
    // Lần cũ nhất đã cách 50 phút → còn khoảng 10 phút.
    const res = await request(email);
    expect(res.status).toBe(429);
    const { retryAfterSeconds } = errorOf(res).details as { retryAfterSeconds: number };
    expect(retryAfterSeconds).toBeGreaterThan(500);
    expect(retryAfterSeconds).toBeLessThanOrEqual(600);
    // Lần cũ nhất ra khỏi cửa sổ một giờ → gửi lại được.
    await ageSendEvents(601);
    await request(email).expect(200);
  });

  it('một IP quá 20 lần mỗi giờ → 429 dù email khác nhau (email không có tài khoản cũng tính)', async () => {
    const ip = uniqueIp();
    for (let i = 0; i < 20; i++) await request(newEmail(), ip).expect(200);
    const res = await request(newEmail(), ip);
    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe('OTP_RATE_LIMITED');
    await request(newEmail(), uniqueIp()).expect(200);
  });

  it('hai request song song cho cùng email → đúng một 200 và một 429, chỉ một thư được gửi', async () => {
    const email = (await signUp(h)).email;
    const results = await Promise.all([request(email), request(email)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(h.email.sent.filter((m) => m.to === email)).toHaveLength(1);
  });

  it('gửi song song cho các email khác nhau từ cùng IP không vượt 20 lần mỗi giờ', async () => {
    const ip = uniqueIp();
    const ipHmac = h.app.get(OtpRateLimiter).ipHmac(ip);
    for (let i = 0; i < 19; i++) {
      await h.db.orm.execute(
        sql`INSERT INTO otp_send_events (email_hmac, ip_hmac, created_at) VALUES (${`hat-giong-${i}`}, ${ipHmac}, now() - interval '10 minutes')`,
      );
    }
    const results = await Promise.all([0, 1, 2].map(() => request(newEmail(), ip)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 429, 429]);
  });

  it('bảng đếm chỉ có HMAC, không có email hay IP dạng rõ', async () => {
    const email = (await signUp(h)).email;
    const ip = uniqueIp();
    await request(email, ip).expect(200);
    const { rows } = await h.db.orm.execute<Record<string, string>>(sql`SELECT * FROM otp_send_events`);
    expect(rows).toHaveLength(1);
    const raw = JSON.stringify(rows);
    expect(raw).not.toContain(email);
    expect(raw).not.toContain(ip);
    expect(rows[0]!.email_hmac).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.ip_hmac).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gửi mã không dọn rác: bản ghi hết hạn còn nguyên (job identity.purge-expired của worker lo)', async () => {
    await h.db.orm.execute(sql`INSERT INTO otp_verify_failures (email_hmac, created_at) VALUES ('khong-don', now() - interval '25 hours')`);
    await h.db.orm.execute(
      sql`INSERT INTO otp_send_events (email_hmac, ip_hmac, created_at) VALUES ('khong-don', 'khong-don', now() - interval '61 minutes')`,
    );
    await request((await signUp(h)).email).expect(200);
    const counts = await h.db.orm.execute<Record<string, number>>(sql`SELECT
      (SELECT count(*)::int FROM otp_send_events WHERE email_hmac = 'khong-don') AS sends,
      (SELECT count(*)::int FROM otp_verify_failures WHERE email_hmac = 'khong-don') AS failures`);
    expect(counts.rows[0]).toEqual({ sends: 1, failures: 1 });
    await h.db.orm.execute(sql`DELETE FROM otp_verify_failures WHERE email_hmac = 'khong-don'`);
  });

  it('TRUST_PROXY_HOPS=1: giới hạn theo IP lấy từ X-Forwarded-For', async () => {
    const proxied = await createHarness({ TRUST_PROXY_HOPS: 1 });
    try {
      for (let i = 0; i < 20; i++) await request(newEmail(), '203.0.113.1', proxied).expect(200);
      await request(newEmail(), '203.0.113.2', proxied).expect(200);
      const blocked = await request(newEmail(), '203.0.113.1', proxied);
      expect(blocked.status).toBe(429);
      expect(errorOf(blocked).code).toBe('OTP_RATE_LIMITED');
    } finally {
      await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
      await proxied.close();
    }
  });

  it('TRUST_PROXY_HOPS=0: X-Forwarded-For do client gửi bị bỏ qua', async () => {
    const direct = await createHarness({ TRUST_PROXY_HOPS: 0 });
    try {
      for (let i = 0; i < 20; i++) await request(newEmail(), `203.0.113.${i + 1}`, direct).expect(200);
      const res = await request(newEmail(), '198.51.100.7', direct);
      expect(res.status).toBe(429);
    } finally {
      await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
      await direct.close();
    }
  });
});

describe('khóa nhập sai mã đặt lại theo ngày', () => {
  it('quá 15 lần sai trong 24 giờ (qua nhiều mã) → khóa xác nhận và gửi bằng OTP_LOCKED; hết cửa sổ thì mở', async () => {
    const user = await signUp(h);
    const email = user.email;
    // 3 mã × 5 lần sai = 15 lần sai: chưa khóa.
    for (let round = 0; round < 3; round++) {
      await ageSendEvents(61);
      await request(email).expect(200);
      const code = h.email.lastCodeFor(email);
      for (let k = 1; k <= OTP_MAX_ATTEMPTS; k++) {
        const res = await confirm(email, wrongCode(code, k));
        expect(res.status).toBe(400);
        expect(['OTP_INVALID', 'OTP_ATTEMPTS_EXCEEDED']).toContain(errorOf(res).code);
      }
    }
    await ageSendEvents(61);
    await request(email).expect(200);
    const code = h.email.lastCodeFor(email);

    // Lần sai thứ 16 → khóa.
    const locked = await confirm(email, wrongCode(code));
    expect(locked.status).toBe(429);
    expect(errorOf(locked).code).toBe('OTP_LOCKED');
    const { retryAfterSeconds } = errorOf(locked).details as { retryAfterSeconds: number };
    expect(retryAfterSeconds).toBeGreaterThan(24 * 3600 - 300);
    expect(retryAfterSeconds).toBeLessThanOrEqual(24 * 3600);

    // Khóa cả mã đúng và cả gửi mã; mật khẩu chưa đổi.
    const right = await confirm(email, code);
    expect(right.status).toBe(429);
    expect(errorOf(right).code).toBe('OTP_LOCKED');
    await ageSendEvents(61);
    const send = await request(email);
    expect(send.status).toBe(429);
    expect(errorOf(send)).toMatchObject({ code: 'OTP_LOCKED', details: { retryAfterSeconds: expect.any(Number) } });

    // Các lần sai rời cửa sổ 24 giờ → gửi và xác nhận lại được.
    await h.db.orm.execute(sql`UPDATE otp_verify_failures SET created_at = created_at - interval '25 hours'`);
    await ageSendEvents(61);
    await request(email).expect(200);
    expect((await confirm(email, h.email.lastCodeFor(email))).status).toBe(204);
  });

  it('xác nhận khi email không có mã nào không bị tính là lần sai: người lạ không khóa được email', async () => {
    const user = await signUp(h);
    const hmac = h.app.get(OtpRateLimiter).emailHmac(user.email);
    const failures = async () =>
      (await h.db.orm.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM otp_verify_failures WHERE email_hmac = ${hmac}`))
        .rows[0]!.n;
    const before = await failures();
    for (let i = 0; i < 20; i++) {
      const res = await confirm(user.email, '000000');
      expect(res.status).toBe(400);
    }
    expect(await failures()).toBe(before);
    await request(user.email).expect(200);
    expect((await confirm(user.email, h.email.lastCodeFor(user.email))).status).toBe(204);
  });
});
