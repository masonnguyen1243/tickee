import { AuthService } from '@thallesp/nestjs-better-auth';
import { ErrorCode, PASSWORD_MAX, PASSWORD_MIN } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAccount,
  findAccountByIdentifier,
  isBuyerRow,
  setPassword,
  verifyPassword,
  type CreateAccountInput,
} from '../../src/modules/identity/accounts.js';
import type { Auth } from '../../src/modules/identity/auth.js';
import { findOrCreateUserByEmail } from '../../src/modules/identity/index.js';
import { isInternalEmail, newInternalEmail, realEmailOf } from '../../src/modules/identity/internal-email.js';
import { AppError } from '../../src/platform/http/index.js';
import { migrationDatabaseUrl, uniquePhone } from '../helpers.js';
import { createHarness, newEmail, newPhone, signUp, TEST_PASSWORD, type Harness } from './harness.js';
import { createOrg } from '../organizer/org-fixtures.js';
import { addEventMember, MANAGER, SCANNER } from '../support/event-members.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const auth = (): Auth => h.app.get<AuthService<Auth>>(AuthService).instance;
const input = (overrides: Partial<CreateAccountInput> = {}): CreateAccountInput => ({
  name: 'Nguyễn An',
  phone: newPhone(),
  email: newEmail(),
  password: TEST_PASSWORD,
  consented: true,
  ...overrides,
});
const create = (overrides: Partial<CreateAccountInput> = {}) =>
  h.db.transaction((tx) => createAccount(tx, auth(), input(overrides)));

async function rowOf(userId: string) {
  const { rows } = await h.db.orm.execute<{
    email: string;
    phone: string | null;
    name: string;
    consented_at: Date | null;
  }>(sql`SELECT email, phone, name, consented_at FROM users WHERE id = ${userId}`);
  return rows[0]!;
}
async function credentialsOf(userId: string) {
  const { rows } = await h.db.orm.execute<{ account_id: string; password: string }>(
    sql`SELECT account_id, password FROM accounts WHERE user_id = ${userId} AND provider_id = 'credential'`,
  );
  return rows;
}
async function failureOf(promise: Promise<unknown>): Promise<AppError> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  return err as AppError;
}

describe('internal-email', () => {
  it('địa chỉ nội bộ dịch thành null, email thật giữ nguyên', () => {
    const internal = newInternalEmail();
    expect(internal).toMatch(/^u-[0-9a-f-]{36}@no-email\.tickee\.invalid$/);
    expect(isInternalEmail(internal.toUpperCase())).toBe(true);
    expect(realEmailOf(internal)).toBeNull();
    expect(realEmailOf('an@vidu.vn')).toBe('an@vidu.vn');
    expect(realEmailOf('an@no-email.tickee.invalid.vn')).toBe('an@no-email.tickee.invalid.vn');
  });
});

describe('createAccount', () => {
  it('tạo users và accounts credential (account_id là id user), mật khẩu được băm', async () => {
    const data = input();
    const { userId } = await h.db.transaction((tx) => createAccount(tx, auth(), data));
    expect(await rowOf(userId)).toMatchObject({ email: data.email, phone: data.phone, name: data.name });
    expect((await rowOf(userId)).consented_at).not.toBeNull();
    const creds = await credentialsOf(userId);
    expect(creds).toHaveLength(1);
    expect(creds[0]!.account_id).toBe(userId);
    expect(creds[0]!.password).not.toContain(TEST_PASSWORD);
    expect(await verifyPassword(h.db.orm, auth(), userId, TEST_PASSWORD)).toBe(true);
    expect(await verifyPassword(h.db.orm, auth(), userId, 'Sai-mat-khau1')).toBe(false);
  });

  it('không email: mang địa chỉ nội bộ; consented=false thì chưa đồng ý', async () => {
    const { userId } = await create({ email: null, consented: false });
    const row = await rowOf(userId);
    expect(isInternalEmail(row.email)).toBe(true);
    expect(row.consented_at).toBeNull();
  });

  it('email thuộc miền nội bộ → 400 VALIDATION_FAILED, không để lại dòng nào', async () => {
    const internal = newInternalEmail();
    for (const email of [internal, internal.toUpperCase()]) {
      const err = await failureOf(create({ email }));
      expect(err.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(err.status).toBe(400);
    }
    const { rows } = await h.db.orm.execute<{ n: string }>(
      sql`SELECT count(*)::text AS n FROM users WHERE email = ${internal}`,
    );
    expect(rows[0]!.n).toBe('0');
  });

  it('mật khẩu ngắn hơn PASSWORD_MIN hoặc dài hơn PASSWORD_MAX → ném trước khi băm, không để lại dòng nào', async () => {
    for (const password of ['Aa@1', 'A@'.repeat(PASSWORD_MAX / 2) + 'x']) {
      const data = input({ password });
      const err = await failureOf(create({ ...data }));
      expect(err.code).toBe(ErrorCode.VALIDATION_FAILED);
      const { rows } = await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM users WHERE email = ${data.email}`);
      expect(rows[0]!.n).toBe('0');
    }
    // Đúng biên thì qua.
    await create({ password: 'A@' + 'a'.repeat(PASSWORD_MIN - 2) });
    await create({ password: 'A@' + 'a'.repeat(PASSWORD_MAX - 2) });
  });

  it('trùng số điện thoại → PHONE_IN_USE, không để lại dòng nào', async () => {
    const phone = newPhone();
    await create({ phone });
    const email = newEmail();
    const err = await failureOf(create({ phone, email }));
    expect(err.code).toBe(ErrorCode.PHONE_IN_USE);
    expect(err.status).toBe(409);
    const { rows } = await h.db.orm.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM users WHERE email = ${email}`);
    expect(rows[0]!.n).toBe(0);
  });

  it('trùng email của tài khoản thật → EMAIL_IN_USE', async () => {
    const email = newEmail();
    await create({ email });
    const err = await failureOf(create({ email }));
    expect(err.code).toBe(ErrorCode.EMAIL_IN_USE);
  });

  it('hai yêu cầu đồng thời cùng số: đúng một thắng, bên thua PHONE_IN_USE (không lỗi unique 500)', async () => {
    const phone = newPhone();
    const results = await Promise.allSettled([create({ phone }), create({ phone }), create({ phone })]);
    const ok = results.filter((r) => r.status === 'fulfilled');
    const lost = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(lost).toHaveLength(2);
    for (const r of lost) expect((r.reason as AppError).code).toBe(ErrorCode.PHONE_IN_USE);
    const { rows } = await h.db.orm.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM users WHERE phone = ${phone}`);
    expect(rows[0]!.n).toBe(1);
  });

  it('hai yêu cầu đồng thời cùng email: đúng một thắng, bên thua EMAIL_IN_USE', async () => {
    const email = newEmail();
    const results = await Promise.allSettled([create({ email }), create({ email })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')!;
    expect((lost.reason as AppError).code).toBe(ErrorCode.EMAIL_IN_USE);
  });

  it('transaction rollback thì không còn user lẫn account', async () => {
    const data = input();
    await h.db
      .transaction(async (tx) => {
        await createAccount(tx, auth(), data);
        throw new Error('rollback');
      })
      .catch(() => undefined);
    const { rows } = await h.db.orm.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM users WHERE email = ${data.email}`);
    expect(rows[0]!.n).toBe(0);
  });
});

describe('dùng lại dòng người mua (isBuyerRow)', () => {
  it('email của dòng người mua → dùng lại đúng dòng đó, gắn tên, số, mật khẩu', async () => {
    const email = newEmail();
    const buyerId = await findOrCreateUserByEmail(h.db.orm, email);
    const phone = newPhone();
    const { userId } = await create({ email, phone, name: 'Trần Bình' });
    expect(userId).toBe(buyerId);
    expect(await rowOf(userId)).toMatchObject({ email, phone, name: 'Trần Bình' });
    expect(await credentialsOf(userId)).toHaveLength(1);
  });

  it('dòng người mua không dùng lại được hai lần (lần hai đã có mật khẩu)', async () => {
    const email = newEmail();
    await findOrCreateUserByEmail(h.db.orm, email);
    await create({ email });
    expect((await failureOf(create({ email }))).code).toBe(ErrorCode.EMAIL_IN_USE);
  });

  it('dòng người mua trùng số điện thoại của người khác → PHONE_IN_USE, dòng người mua giữ nguyên', async () => {
    const taken = newPhone();
    await create({ phone: taken });
    const email = newEmail();
    const buyerId = await findOrCreateUserByEmail(h.db.orm, email);
    expect((await failureOf(create({ email, phone: taken }))).code).toBe(ErrorCode.PHONE_IN_USE);
    expect(await rowOf(buyerId)).toMatchObject({ phone: null, name: '' });
    expect(await credentialsOf(buyerId)).toHaveLength(0);
  });

  const notBuyer = async (setup: (userId: string, email: string) => Promise<void>) => {
    const email = newEmail();
    const userId = await findOrCreateUserByEmail(h.db.orm, email);
    expect(await h.db.transaction((tx) => isBuyerRow(tx, userId))).toBe(true);
    await setup(userId, email);
    expect(await h.db.transaction((tx) => isBuyerRow(tx, userId))).toBe(false);
    expect((await failureOf(create({ email }))).code).toBe(ErrorCode.EMAIL_IN_USE);
  };

  it('đã từng có phiên → không phải dòng người mua', () =>
    notBuyer(async (userId) => {
      await h.db.orm.execute(
        sql`INSERT INTO sessions (user_id, token, expires_at) VALUES (${userId}, ${`t-${userId}`}, now() + interval '1 day')`,
      );
    }));

  it('đã có số điện thoại → không phải dòng người mua', () =>
    notBuyer(async (userId) => {
      await h.db.orm.execute(sql`UPDATE users SET phone = ${newPhone()} WHERE id = ${userId}`);
    }));

  it('đã đồng ý NĐ 13 → không phải dòng người mua', () =>
    notBuyer(async (userId) => {
      await h.db.orm.execute(sql`UPDATE users SET consented_at = now() WHERE id = ${userId}`);
    }));

  it('có tên → không phải dòng người mua', () =>
    notBuyer(async (userId) => {
      await h.db.orm.execute(sql`UPDATE users SET name = 'Có Tên' WHERE id = ${userId}`);
    }));

  it('là Quản trị → không phải dòng người mua', () =>
    notBuyer(async (userId) => {
      // `tickee_app` không được UPDATE cột này (UPDATE_PROTECTED_COLUMNS): dùng role migrator như CLI `admin:grant`.
      const migrator = new pg.Client({ connectionString: migrationDatabaseUrl() });
      await migrator.connect();
      try {
        await migrator.query('UPDATE users SET platform_admin = true WHERE id = $1', [userId]);
      } finally {
        await migrator.end();
      }
    }));

  it('có dòng accounts (cũ, kiểu bất kỳ) → không phải dòng người mua', () =>
    notBuyer(async (userId) => {
      await h.db.orm.execute(
        sql`INSERT INTO accounts (user_id, account_id, provider_id) VALUES (${userId}, ${`g-${userId}`}, 'google')`,
      );
    }));

  it('là thành viên BTC → không phải dòng người mua', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner, { name: 'CLB A' })).id as string;
    await notBuyer(async (userId) => {
      // Cấp BTC chỉ còn Owner (Story 10.1) và mỗi BTC một Owner: chuyển dòng Owner của BTC sang người này.
      await h.db.orm.execute(sql`UPDATE members SET user_id = ${userId} WHERE organization_id = ${orgId}`);
    });
  });

  it('là Thành viên Sự kiện (bộ Soát vé hay manager, kể cả dòng đã bị thu hồi) → không phải dòng người mua', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner, { name: 'CLB B' })).id as string;
    const eventId = (
      await h.http
        .post(`/v1/orgs/${orgId}/events`)
        .set('cookie', owner.cookie)
        .send({
          name: 'Giải Pickleball',
          startsAt: '2099-11-16T07:00:00+07:00',
          endsAt: '2099-11-16T17:00:00+07:00',
          refundPolicy: 'Hoàn 100% trước 7 ngày.',
        })
        .expect(201)
    ).body.id as string;
    await notBuyer(async (userId) => {
      await addEventMember(h, { eventId, userId, permissions: SCANNER, invitedVia: 'link' });
    });
    await notBuyer(async (userId) => {
      await addEventMember(h, { eventId, userId, permissions: MANAGER });
    });
    await notBuyer(async (userId) => {
      await addEventMember(h, { eventId, userId, permissions: SCANNER, status: 'revoked', revokedBy: owner.userId });
    });
  });
});

describe('setPassword, verifyPassword, findAccountByIdentifier', () => {
  it('setPassword ném khi mật khẩu ngoài khoảng PASSWORD_MIN..PASSWORD_MAX, mật khẩu cũ giữ nguyên', async () => {
    const { userId } = await create();
    for (const password of ['Aa@1', 'A@'.repeat(PASSWORD_MAX / 2) + 'x']) {
      const err = await failureOf(h.db.transaction((tx) => setPassword(tx, auth(), userId, password)));
      expect(err.code).toBe(ErrorCode.VALIDATION_FAILED);
    }
    expect(await verifyPassword(h.db.orm, auth(), userId, TEST_PASSWORD)).toBe(true);
  });

  it('tài khoản cũ không có dòng accounts: setPassword tạo dòng credential, đổi tiếp thì thay mật khẩu', async () => {
    const userId = await findOrCreateUserByEmail(h.db.orm, newEmail());
    expect(await verifyPassword(h.db.orm, auth(), userId, TEST_PASSWORD)).toBe(false);
    await h.db.transaction((tx) => setPassword(tx, auth(), userId, TEST_PASSWORD));
    expect(await credentialsOf(userId)).toHaveLength(1);
    expect(await verifyPassword(h.db.orm, auth(), userId, TEST_PASSWORD)).toBe(true);
    await h.db.transaction((tx) => setPassword(tx, auth(), userId, 'Moi@Matkhau9'));
    expect(await credentialsOf(userId)).toHaveLength(1);
    expect(await verifyPassword(h.db.orm, auth(), userId, TEST_PASSWORD)).toBe(false);
    expect(await verifyPassword(h.db.orm, auth(), userId, 'Moi@Matkhau9')).toBe(true);
  });

  it('findAccountByIdentifier: theo số, theo email; địa chỉ nội bộ không bao giờ khớp', async () => {
    const phone = newPhone();
    const email = newEmail();
    const { userId } = await create({ phone, email });
    expect(await findAccountByIdentifier(h.db.orm, { kind: 'phone', value: phone })).toMatchObject({ userId });
    expect(await findAccountByIdentifier(h.db.orm, { kind: 'email', value: email })).toMatchObject({ userId });
    expect(await findAccountByIdentifier(h.db.orm, { kind: 'phone', value: newPhone() })).toBeNull();

    const noEmail = await create({ email: null });
    const internal = (await rowOf(noEmail.userId)).email;
    expect(await findAccountByIdentifier(h.db.orm, { kind: 'email', value: internal })).toBeNull();
  });
});

describe('migration 0051: chép số liên hệ của BTC thành số đăng nhập', () => {
  const sqlText = readFileSync(new URL('../../drizzle/0051_password_accounts.sql', import.meta.url), 'utf8');
  const copyStatement = sqlText.split('--> statement-breakpoint').pop()!.trim();

  async function ownerWithOrg(name: string, userName: string): Promise<{ userId: string; orgId: string; phone: string }> {
    const owner = await signUp(h);
    const phone = uniquePhone();
    const orgId = (await createOrg(h, owner, { name, contactPhone: phone }))
      .id as string;
    await h.db.orm.execute(sql`UPDATE users SET name = ${userName} WHERE id = ${owner.userId}`);
    return { userId: owner.userId, orgId, phone };
  }

  it('Owner của đúng một BTC, số không trùng: chép số, tên rỗng thì lấy tên BTC; các trường hợp còn lại giữ nguyên', async () => {
    const single = await ownerWithOrg('CLB Một BTC', '');
    const named = await ownerWithOrg('CLB Có Tên', 'Chủ Có Tên');
    const multi = await ownerWithOrg('CLB Nhiều BTC 1', '');
    // Owner thứ hai của một BTC khác dùng cùng số liên hệ với `dup` (chưa là "ready" nên không chặn trùng số).
    const dup = await ownerWithOrg('CLB Trùng Số A', '');
    const dupOther = await ownerWithOrg('CLB Trùng Số B', '');
    await h.db.orm.execute(sql`UPDATE organizations SET contact_phone = ${dup.phone} WHERE id = ${dupOther.orgId}`);
    // Owner thứ hai BTC cho `multi`.
    const multiOrg2 = await ownerWithOrg('CLB Nhiều BTC 2', '');
    await h.db.orm.execute(sql`UPDATE members SET user_id = ${multi.userId} WHERE organization_id = ${multiOrg2.orgId}`);

    const ids = [single, named, multi, dup, dupOther].map((u) => u.userId);
    const scoped = copyStatement.replace('WHERE u.id = oo.user_id', `WHERE u.id = oo.user_id AND u.id IN (${ids.map((id) => `'${id}'`).join(',')})`);
    expect(scoped).not.toBe(copyStatement);
    await h.db.orm.execute(sql.raw(scoped));

    expect(await rowOf(single.userId)).toMatchObject({ phone: single.phone, name: 'CLB Một BTC' });
    expect(await rowOf(named.userId)).toMatchObject({ phone: named.phone, name: 'Chủ Có Tên' });
    expect(await rowOf(multi.userId)).toMatchObject({ phone: null, name: '' });
    expect(await rowOf(dup.userId)).toMatchObject({ phone: null, name: '' });
    expect(await rowOf(dupOther.userId)).toMatchObject({ phone: null, name: '' });
  });
});

describe('migration 0054: xóa mọi phiên đăng nhập', () => {
  it('là migration dữ liệu duy nhất một câu lệnh `DELETE FROM sessions` (không điều kiện, không đổi cấu trúc), nằm sau 0053 trong journal', () => {
    const sqlText = readFileSync(new URL('../../drizzle/0054_drop_sessions.sql', import.meta.url), 'utf8');
    const statements = sqlText
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    expect(statements).toEqual(['DELETE FROM "sessions"']);
    const journal = JSON.parse(readFileSync(new URL('../../drizzle/meta/_journal.json', import.meta.url), 'utf8')) as {
      entries: { tag: string }[];
    };
    const tags = journal.entries.map((e) => e.tag);
    expect(tags.indexOf('0054_drop_sessions')).toBe(tags.indexOf('0053_password_reset') + 1);
  });
});
