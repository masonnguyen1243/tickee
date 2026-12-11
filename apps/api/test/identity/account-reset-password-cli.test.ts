import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccount } from '../../src/modules/identity/accounts.js';
import type { Auth } from '../../src/modules/identity/auth.js';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { generateTemporaryPassword, runAdminCli } from '../../src/roles/admin-cli.js';
import { Password } from '@tickee/contracts';
import { apiConfig, migrationDatabaseUrl } from '../helpers.js';
import { createHarness, newEmail, newPhone, signUp, signUpPhoneOnly, TEST_PASSWORD, uniqueIp, type Harness } from './harness.js';

/*
 * `account:reset-password` (chạy trong tiến trình test): mật khẩu in ra đăng nhập được qua API thật, tức hàm băm CLI dùng
 * khớp hàm băm của Better Auth. Hành vi tiến trình (mã thoát, audit, DB) ở `test/roles.process.test.ts`.
 */

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

async function runCli(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  // BETTER_AUTH_SECRET: cùng khóa gốc HMAC với api, để xóa được khóa đăng nhập của tài khoản (xem `runResetPassword`).
  const env = { NODE_ENV: 'test', MIGRATION_DATABASE_URL: migrationDatabaseUrl(), BETTER_AUTH_SECRET: apiConfig().BETTER_AUTH_SECRET };
  const code = await runAdminCli(args, env, {
    out: (l) => out.push(l),
    err: (l) => err.push(l),
  });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('account:reset-password', () => {
  it('tài khoản không email: đăng nhập được bằng mật khẩu tạm in ra, mật khẩu cũ sai, phiên cũ hết hiệu lực', async () => {
    const operator = await signUp(h);
    const target = await signUpPhoneOnly(h);
    const { code, out } = await runCli(['reset-password', target.phone, '--by', operator.email]);
    expect(code, out).toBe(0);
    const password = out.match(/Mật khẩu tạm: (\S+)/)![1]!;
    expect(Password.safeParse(password).success).toBe(true);
    expect((await h.http.get('/v1/identity/me').set('cookie', target.cookie)).status).toBe(401);
    const old = await h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier: target.phone, password: 'Matkhau@123' });
    expect(old.status).toBe(401);
    const fresh = await h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier: target.phone, password });
    expect(fresh.status, fresh.text).toBe(200);
  });

  it('xóa khóa đăng nhập của số điện thoại và email thật của tài khoản: đăng nhập được ngay bằng mật khẩu tạm', async () => {
    const operator = await signUp(h);
    const email = newEmail();
    const phone = newPhone();
    const auth = h.app.get<AuthService<Auth>>(AuthService).instance;
    await h.db.transaction((tx) => createAccount(tx, auth, { name: 'Chủ Khóa', phone, email, password: TEST_PASSWORD, consented: true }));
    const attempt = (identifier: string, password: string) =>
      h.http.post('/v1/identity/sign-in').set('x-forwarded-for', uniqueIp()).send({ identifier, password });
    for (const identifier of [email, phone]) for (let i = 0; i < 5; i++) await attempt(identifier, 'Sai-mat-khau1');
    expect((await attempt(phone, TEST_PASSWORD)).status).toBe(429);
    expect((await attempt(email, TEST_PASSWORD)).status).toBe(429);

    const { code, out } = await runCli(['reset-password', phone, '--by', operator.email]);
    expect(code, out).toBe(0);
    // Khóa của số điện thoại, email và khóa theo tài khoản `user:<id>` (Story 11.1).
    expect(out).toContain('Đã xóa 3 khóa đăng nhập của tài khoản.');
    expect(out).toContain('BETTER_AUTH_SECRET của CLI khác máy chủ');
    const password = out.match(/Mật khẩu tạm: (\S+)/)![1]!;
    expect((await attempt(phone, password)).status).toBe(200);
    expect((await attempt(email, password)).status).toBe(200);
  });

  it('generateTemporaryPassword: luôn đạt Password, đủ độ dài, không lặp', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const password = generateTemporaryPassword();
      expect(Password.safeParse(password).success, password).toBe(true);
      seen.add(password);
    }
    expect(seen.size).toBe(200);
  });
});
