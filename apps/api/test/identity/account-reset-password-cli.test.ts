import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateTemporaryPassword, runAdminCli } from '../../src/roles/admin-cli.js';
import { Password } from '@tickee/contracts';
import { migrationDatabaseUrl } from '../helpers.js';
import { createHarness, signUp, signUpPhoneOnly, uniqueIp, type Harness } from './harness.js';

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
  const code = await runAdminCli(args, { NODE_ENV: 'test', MIGRATION_DATABASE_URL: migrationDatabaseUrl() }, {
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
