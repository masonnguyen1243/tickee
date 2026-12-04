import {
  ErrorResponse,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_AFTER_SECONDS,
  PASSWORD_RESET_TTL_SECONDS,
  PasswordResetResponse,
  REAUTH_MAX_FAILURES,
} from '@tickee/contracts';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { sql } from 'drizzle-orm';
import type { Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccount } from '../../src/modules/identity/accounts.js';
import type { Auth } from '../../src/modules/identity/auth.js';
import { findOrCreateUserByEmail } from '../../src/modules/identity/index.js';
import { PasswordService } from '../../src/modules/identity/password-reset.js';
import {
  createHarness,
  newEmail,
  newPhone,
  signIn,
  signUp,
  signUpPhoneOnly,
  TEST_PASSWORD,
  uniqueIp,
  type Harness,
} from './harness.js';

/*
 * Đặt lại mật khẩu bằng mã gửi qua email (spec 6.5), đổi mật khẩu khi đã đăng nhập. Không có bước xác minh email:
 * mã đi tới email thật của tài khoản (đăng nhập được hoặc tài khoản cũ), không tới dòng người mua.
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
  h.email.failWith = null;
  await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
});

const errorOf = (res: Response) => ErrorResponse.parse(res.body).error;
function expectError(res: Response, status: number, code: string) {
  expect(res.status, res.text).toBe(status);
  const error = errorOf(res);
  expect(error.code).toBe(code);
  return error;
}

const requestReset = (email: unknown) =>
  h.http.post('/v1/identity/password-reset').set('x-forwarded-for', uniqueIp()).send({ email });
const confirmReset = (body: Record<string, unknown>) =>
  h.http.post('/v1/identity/password-reset/confirm').set('x-forwarded-for', uniqueIp()).send(body);
const me = (cookie: string) => h.http.get('/v1/identity/me').set('cookie', cookie);
const signInRaw = (identifier: string, password: string) =>
  h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier, password });

async function requestOk(email: string): Promise<Response> {
  await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
  const res = await requestReset(email);
  expect(res.status, res.text).toBe(200);
  return res;
}

async function codeRowFor(email: string) {
  const hmac = h.app.get(PasswordService).emailHmac(email);
  const { rows } = await h.db.pool.query<{
    code_hash: string;
    attempts: number;
    expires_at: Date;
    user_id: string | null;
  }>('SELECT code_hash, attempts, expires_at, user_id FROM password_reset_codes WHERE email_hmac = $1', [hmac]);
  return rows[0];
}

/** Tài khoản cũ: có số liên hệ/đã đồng ý, nhưng KHÔNG có dòng `accounts` (từng đăng nhập bằng mã email). */
async function insertLegacyAccount(): Promise<{ userId: string; email: string }> {
  const email = newEmail();
  const { rows } = await h.db.pool.query<{ id: string }>(
    `INSERT INTO users (email, name, email_verified, consented_at) VALUES ($1, 'Chủ Cũ', true, now()) RETURNING id`,
    [email],
  );
  return { userId: rows[0]!.id, email };
}

describe('POST /v1/identity/password-reset', () => {
  it('email có tài khoản → 200 {resendAfterSeconds}, một thư có mã 6 số, DB chỉ giữ hash, hạn 300 giây, 0 lần sai', async () => {
    const user = await signUp(h);
    const before = Date.now();
    const res = await requestOk(user.email);
    expect(PasswordResetResponse.parse(res.body)).toEqual({ resendAfterSeconds: OTP_RESEND_AFTER_SECONDS });
    const mails = h.email.sent.filter((m) => m.to === user.email);
    expect(mails).toHaveLength(1);
    const code = h.email.lastCodeFor(user.email);
    expect(mails[0]!.text).toContain('5 phút');
    expect(mails[0]!.html).toContain(code);
    expect(JSON.stringify(mails[0])).not.toMatch(/tingee/i);
    const row = await codeRowFor(user.email);
    expect(row).toMatchObject({ attempts: 0, user_id: user.userId });
    expect(row!.code_hash).not.toContain(code);
    const expiresIn = row!.expires_at.getTime() - before;
    expect(expiresIn).toBeGreaterThan((PASSWORD_RESET_TTL_SECONDS - 10) * 1000);
    expect(expiresIn).toBeLessThanOrEqual((PASSWORD_RESET_TTL_SECONDS + 10) * 1000);
  });

  it('email không có tài khoản, dòng người mua: cùng phản hồi 200, KHÔNG thư nào, không dùng được để đặt mật khẩu', async () => {
    const known = await signUp(h);
    const unknownEmail = newEmail();
    const buyerEmail = newEmail();
    const buyerId = await findOrCreateUserByEmail(h.db.orm, buyerEmail);
    const sent = h.email.sent.length;

    const knownRes = await requestOk(known.email);
    const unknownRes = await requestOk(unknownEmail);
    const buyerRes = await requestOk(buyerEmail);
    expect(unknownRes.body).toEqual(knownRes.body);
    expect(buyerRes.body).toEqual(knownRes.body);
    // Chỉ tài khoản thật nhận thư.
    expect(h.email.sent).toHaveLength(sent + 1);
    expect(h.email.sent.at(-1)!.to).toBe(known.email);

    // Không bao giờ có mã dùng được: đoán mã nào cũng không đặt được mật khẩu cho dòng người mua.
    for (const email of [unknownEmail, buyerEmail]) {
      const row = await codeRowFor(email);
      expect(row?.user_id ?? null).toBeNull();
    }
    const guess = await confirmReset({ email: buyerEmail, code: '123456', newPassword: NEW_PASSWORD });
    expect(guess.status).toBe(400);
    expect((await h.db.pool.query('SELECT 1 FROM accounts WHERE user_id = $1', [buyerId])).rows).toEqual([]);
  });

  it('địa chỉ nội bộ và email sai dạng → 400 VALIDATION_FAILED, không thư, không mã', async () => {
    const sent = h.email.sent.length;
    for (const email of ['u-abc@no-email.tickee.invalid', 'khong-phai-email', 12, undefined]) {
      expectError(await requestReset(email), 400, 'VALIDATION_FAILED');
    }
    expect(h.email.sent).toHaveLength(sent);
  });

  it('tài khoản chỉ có số điện thoại không nhận được thư (email nội bộ không bao giờ khớp)', async () => {
    const user = await signUpPhoneOnly(h);
    const { rows } = await h.db.pool.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [user.userId]);
    const sent = h.email.sent.length;
    expectError(await requestReset(rows[0]!.email), 400, 'VALIDATION_FAILED');
    expect(h.email.sent).toHaveLength(sent);
  });

  it('gửi dồn → 429 OTP_RATE_LIMITED như nhau cho email có và không có tài khoản, không thêm thư', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    const unknown = newEmail();
    expect((await requestReset(unknown)).status).toBe(200);
    const sent = h.email.sent.length;
    const a = expectError(await requestReset(user.email), 429, 'OTP_RATE_LIMITED');
    const b = expectError(await requestReset(unknown), 429, 'OTP_RATE_LIMITED');
    expect(Object.keys(a.details as object)).toEqual(Object.keys(b.details as object));
    expect(h.email.sent).toHaveLength(sent);
  });

  it('gửi mã mới thay mã cũ (mã cũ hết dùng, về 0 lần sai)', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    const first = h.email.lastCodeFor(user.email);
    await confirmReset({ email: user.email, code: first === '000000' ? '111111' : '000000', newPassword: NEW_PASSWORD });
    expect((await codeRowFor(user.email))?.attempts).toBe(1);
    await requestOk(user.email);
    const second = h.email.lastCodeFor(user.email);
    expect((await codeRowFor(user.email))?.attempts).toBe(0);
    if (second !== first) {
      expectError(
        await confirmReset({ email: user.email, code: first, newPassword: NEW_PASSWORD }),
        400,
        'OTP_INVALID',
      );
    }
    expect((await confirmReset({ email: user.email, code: second, newPassword: NEW_PASSWORD })).status).toBe(204);
  });

  it('SMTP lỗi → 503, mã vừa lưu bị xóa và lần gửi không tính (không lộ địa chỉ trong lỗi)', async () => {
    const user = await signUp(h);
    await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
    h.email.failWith = new Error(`SMTP từ chối ${user.email}`);
    const error = expectError(await requestReset(user.email), 503, 'SERVICE_UNAVAILABLE');
    expect(error.message).not.toContain(user.email);
    expect(await codeRowFor(user.email)).toBeUndefined();
    h.email.failWith = null;
    expect((await requestReset(user.email)).status).toBe(200);
  });
});

describe('POST /v1/identity/password-reset/confirm', () => {
  it('mã đúng → 204, không cấp phiên; đăng nhập bằng mật khẩu mới, mật khẩu cũ sai, mọi phiên cũ hết hiệu lực; mã không dùng lại được', async () => {
    const user = await signUp(h);
    const second = await signIn(h, user.email);
    await requestOk(user.email);
    const code = h.email.lastCodeFor(user.email);
    const res = await confirmReset({ email: user.email, code, newPassword: NEW_PASSWORD });
    expect(res.status, res.text).toBe(204);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(NEW_PASSWORD);

    expect((await me(user.cookie)).status).toBe(401);
    expect((await me(second)).status).toBe(401);
    expectError(await signInRaw(user.email, TEST_PASSWORD), 401, 'INVALID_CREDENTIALS');
    const ok = await signInRaw(user.email, NEW_PASSWORD);
    expect(ok.status, ok.text).toBe(200);
    expect(await codeRowFor(user.email)).toBeUndefined();
    expectError(
      await confirmReset({ email: user.email, code, newPassword: NEW_PASSWORD }),
      400,
      'OTP_ATTEMPTS_EXCEEDED',
    );
  });

  it('tài khoản cũ (không có dòng accounts) đặt lại được rồi đăng nhập được: dòng credential được tạo', async () => {
    const legacy = await insertLegacyAccount();
    expect((await h.db.pool.query('SELECT 1 FROM accounts WHERE user_id = $1', [legacy.userId])).rows).toEqual([]);
    // Chưa có mật khẩu nên chưa đăng nhập được.
    expectError(await signInRaw(legacy.email, NEW_PASSWORD), 401, 'INVALID_CREDENTIALS');

    await requestOk(legacy.email);
    expect(h.email.sent.at(-1)!.to).toBe(legacy.email);
    const code = h.email.lastCodeFor(legacy.email);
    expect((await confirmReset({ email: legacy.email, code, newPassword: NEW_PASSWORD })).status).toBe(204);
    const { rows } = await h.db.pool.query('SELECT 1 FROM accounts WHERE user_id = $1 AND provider_id = $2', [
      legacy.userId,
      'credential',
    ]);
    expect(rows).toHaveLength(1);
    expect((await signInRaw(legacy.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('mã sai → OTP_INVALID còn 4..1, lần sai thứ 5 → OTP_ATTEMPTS_EXCEEDED và mã bị xóa (mã đúng cũng hết dùng)', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    const code = h.email.lastCodeFor(user.email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) {
      const error = expectError(
        await confirmReset({ email: user.email, code: wrong, newPassword: NEW_PASSWORD }),
        400,
        'OTP_INVALID',
      );
      expect(error.details).toEqual({ remainingAttempts: OTP_MAX_ATTEMPTS - i });
    }
    expectError(
      await confirmReset({ email: user.email, code: wrong, newPassword: NEW_PASSWORD }),
      400,
      'OTP_ATTEMPTS_EXCEEDED',
    );
    expect(await codeRowFor(user.email)).toBeUndefined();
    expectError(
      await confirmReset({ email: user.email, code, newPassword: NEW_PASSWORD }),
      400,
      'OTP_ATTEMPTS_EXCEEDED',
    );
    expect((await signInRaw(user.email, TEST_PASSWORD)).status).toBe(200);
  });

  it('hết hạn → OTP_EXPIRED; chưa xin mã → OTP_ATTEMPTS_EXCEEDED', async () => {
    const user = await signUp(h);
    expectError(
      await confirmReset({ email: user.email, code: '123456', newPassword: NEW_PASSWORD }),
      400,
      'OTP_ATTEMPTS_EXCEEDED',
    );
    await requestOk(user.email);
    const code = h.email.lastCodeFor(user.email);
    await h.db.pool.query(`UPDATE password_reset_codes SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [
      user.userId,
    ]);
    expectError(await confirmReset({ email: user.email, code, newPassword: NEW_PASSWORD }), 400, 'OTP_EXPIRED');
    expect((await signInRaw(user.email, TEST_PASSWORD)).status).toBe(200);
  });

  it('email không có tài khoản trả đúng các lỗi như email có tài khoản (không lộ tài khoản qua bước xác nhận)', async () => {
    const known = await signUp(h);
    const unknown = newEmail();
    await requestOk(known.email);
    await requestOk(unknown);
    const knownCode = h.email.lastCodeFor(known.email);
    const wrong = knownCode === '000000' ? '111111' : '000000';
    for (let i = 1; i <= OTP_MAX_ATTEMPTS; i++) {
      const a = await confirmReset({ email: known.email, code: wrong, newPassword: NEW_PASSWORD });
      const b = await confirmReset({ email: unknown, code: wrong, newPassword: NEW_PASSWORD });
      expect(b.status).toBe(a.status);
      expect(errorOf(b).code).toBe(errorOf(a).code);
      expect(errorOf(b).details).toEqual(errorOf(a).details);
    }
    // Chưa xin mã: cùng một lỗi.
    const a = await confirmReset({ email: newEmail(), code: wrong, newPassword: NEW_PASSWORD });
    const b = await confirmReset({ email: (await signUp(h)).email, code: wrong, newPassword: NEW_PASSWORD });
    expect(errorOf(a).code).toBe(errorOf(b).code);
  });

  it('mật khẩu mới yếu → 400 VALIDATION_FAILED và mã CHƯA bị tiêu (không tính lần sai); sau đó mã đúng + mật khẩu hợp lệ vẫn dùng được', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    const code = h.email.lastCodeFor(user.email);
    for (const newPassword of ['yeu', 'khongcochuhoa@1', 'KhongCoKyTuDacBiet1', 'A!' + 'a'.repeat(200), undefined]) {
      expectError(await confirmReset({ email: user.email, code, newPassword }), 400, 'VALIDATION_FAILED');
    }
    expect((await codeRowFor(user.email))?.attempts).toBe(0);
    expect((await confirmReset({ email: user.email, code, newPassword: NEW_PASSWORD })).status).toBe(204);
  });

  it('hai xác nhận song song cùng mã đúng: đúng một bên thành công', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    const code = h.email.lastCodeFor(user.email);
    const results = await Promise.all(
      [NEW_PASSWORD, 'Khac-Matkhau#1', 'Khac-Matkhau#2'].map((newPassword) =>
        confirmReset({ email: user.email, code, newPassword }),
      ),
    );
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
  });

  it('mật khẩu mới không vào log, thư hay bảng mã', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    await confirmReset({ email: user.email, code: h.email.lastCodeFor(user.email), newPassword: NEW_PASSWORD });
    expect(h.logs.text).not.toContain(NEW_PASSWORD);
    expect(JSON.stringify(h.email.sent)).not.toContain(NEW_PASSWORD);
  });
});

describe('POST /v1/identity/password (đổi mật khẩu)', () => {
  const change = (cookie: string, body: Record<string, unknown>) =>
    h.http.post('/v1/identity/password').set('cookie', cookie).send(body);

  it('đúng mật khẩu hiện tại → 204; phiên hiện tại còn, phiên khác hết hiệu lực; đăng nhập bằng mật khẩu mới', async () => {
    const user = await signUp(h);
    const other = await signIn(h, user.email);
    const res = await change(user.cookie, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status, res.text).toBe(204);
    expect((await me(user.cookie)).status).toBe(200);
    expect((await me(other)).status).toBe(401);
    expectError(await signInRaw(user.email, TEST_PASSWORD), 401, 'INVALID_CREDENTIALS');
    expect((await signInRaw(user.email, NEW_PASSWORD)).status).toBe(200);
    expect(h.logs.text).not.toContain(NEW_PASSWORD);
  });

  it('sai mật khẩu hiện tại → 401 INVALID_CREDENTIALS, không đổi gì, phiên khác còn nguyên', async () => {
    const user = await signUp(h);
    const other = await signIn(h, user.email);
    expectError(
      await change(user.cookie, { currentPassword: 'Sai-matkhau#1', newPassword: NEW_PASSWORD }),
      401,
      'INVALID_CREDENTIALS',
    );
    expect((await me(other)).status).toBe(200);
    expect((await signInRaw(user.email, TEST_PASSWORD)).status).toBe(200);
  });

  it('sai 5 lần → REAUTH_LOCKED (cùng khóa với xác nhận lại), kể cả mật khẩu đúng; xác nhận lại cũng bị khóa', async () => {
    const user = await signUp(h);
    for (let i = 1; i < REAUTH_MAX_FAILURES; i++) {
      expectError(
        await change(user.cookie, { currentPassword: 'Sai-matkhau#1', newPassword: NEW_PASSWORD }),
        401,
        'INVALID_CREDENTIALS',
      );
    }
    expectError(
      await change(user.cookie, { currentPassword: 'Sai-matkhau#1', newPassword: NEW_PASSWORD }),
      429,
      'REAUTH_LOCKED',
    );
    expectError(
      await change(user.cookie, { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD }),
      429,
      'REAUTH_LOCKED',
    );
    expectError(
      await h.http.post('/v1/identity/reauth').set('cookie', user.cookie).send({ password: TEST_PASSWORD }),
      429,
      'REAUTH_LOCKED',
    );
    expect((await signInRaw(user.email, TEST_PASSWORD)).status).toBe(200);
  });

  it('mật khẩu mới yếu → 400 và không tính lần sai; chưa đăng nhập → 401', async () => {
    const user = await signUp(h);
    expectError(await change(user.cookie, { currentPassword: TEST_PASSWORD, newPassword: 'yeu' }), 400, 'VALIDATION_FAILED');
    expect((await signInRaw(user.email, TEST_PASSWORD)).status).toBe(200);
    expectError(
      await h.http.post('/v1/identity/password').send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD }),
      401,
      'UNAUTHENTICATED',
    );
  });
});

describe('đặt lại mật khẩu và khóa đăng nhập', () => {
  const authOf = (): Auth => h.app.get<AuthService<Auth>>(AuthService).instance;
  const wrongSignIn = async (identifier: string, times: number) => {
    for (let i = 0; i < times; i++) await signInRaw(identifier, 'Sai-mat-khau1');
  };

  it('xóa khóa đăng nhập của email VÀ số điện thoại của tài khoản: đặt lại xong đăng nhập được ngay; khóa của người khác còn nguyên', async () => {
    const email = newEmail();
    const phone = newPhone();
    await h.db.transaction((tx) =>
      createAccount(tx, authOf(), { name: 'Chủ Khóa', phone, email, password: TEST_PASSWORD, consented: true }),
    );
    const bystander = await signUp(h);
    await wrongSignIn(bystander.email, 5);
    await wrongSignIn(email, 5);
    await wrongSignIn(phone, 5);
    expectError(await signInRaw(email, TEST_PASSWORD), 429, 'SIGN_IN_LOCKED');
    expectError(await signInRaw(phone, TEST_PASSWORD), 429, 'SIGN_IN_LOCKED');

    await requestOk(email);
    const res = await confirmReset({ email, code: h.email.lastCodeFor(email), newPassword: NEW_PASSWORD });
    expect(res.status, res.text).toBe(204);
    expect((await signInRaw(email, NEW_PASSWORD)).status).toBe(200);
    expect((await signInRaw(phone, NEW_PASSWORD)).status).toBe(200);
    // Chỉ khóa của tài khoản này được xóa.
    expectError(await signInRaw(bystander.email, TEST_PASSWORD), 429, 'SIGN_IN_LOCKED');
  });

  it('xác nhận khóa dòng users (FOR UPDATE) trước khi đổi mật khẩu và xóa phiên: chờ transaction đang giữ dòng đó', async () => {
    const user = await signUp(h);
    await requestOk(user.email);
    const code = h.email.lastCodeFor(user.email);
    const client = await h.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.userId]);
      let finished = false;
      const pending = confirmReset({ email: user.email, code, newPassword: NEW_PASSWORD }).then((r) => {
        finished = true;
        return r;
      });
      await new Promise((r) => setTimeout(r, 600));
      expect(finished).toBe(false);
      await client.query('COMMIT');
      expect((await pending).status).toBe(204);
    } finally {
      client.release();
    }
  });

  it('đăng nhập đang chạy khi mật khẩu bị đổi: phiên vừa cấp bằng mật khẩu cũ bị hủy, không có phiên nào sống sót', async () => {
    const user = await signUp(h);
    const api = h.app.get<AuthService<Auth>>(AuthService).api as unknown as {
      signInEmail: (...args: unknown[]) => Promise<unknown>;
    };
    const original = api.signInEmail.bind(api);
    // Mô phỏng kết cục của cuộc đua "kiểm mật khẩu cũ xong → đặt lại commit → mới tạo phiên": phiên được tạo, rồi mật
    // khẩu đổi mà phiên đó không bị xóa (lệnh xóa phiên của lần đặt lại đã chạy trước khi dòng phiên tồn tại).
    const spy = vi.spyOn(api, 'signInEmail').mockImplementation(async (...args: unknown[]) => {
      const result = await original(...args);
      await h.db.pool.query(`UPDATE accounts SET password = password || 'x' WHERE user_id = $1 AND provider_id = 'credential'`, [
        user.userId,
      ]);
      return result;
    });
    try {
      const before = (await h.db.pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.userId])).rowCount;
      const res = await signInRaw(user.email, TEST_PASSWORD);
      expectError(res, 401, 'INVALID_CREDENTIALS');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await h.db.pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [user.userId])).rowCount).toBe(before);
    } finally {
      spy.mockRestore();
    }
  });
});
