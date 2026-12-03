import { randomUUID } from 'node:crypto';
import { ErrorResponse, Me, RegisterRateLimitedDetails, RegisterResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { findOrCreateUserByEmail } from '../../src/modules/identity/index.js';
import { RegisterRateLimiter } from '../../src/modules/identity/register-rate-limit.js';
import { TINGEE_MASTER, TINGEE_MERCHANT_CREATE_PATH, HttpTingeeMasterClient } from '../../src/modules/tingee/index.js';
import { randomOrderCode } from '../../src/modules/ordering/order-code.js';
import { TEST_MASTER, uniquePhone } from '../helpers.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import { createHarness, newEmail, sessionCookie, TEST_PASSWORD, uniqueIp, type Harness } from './harness.js';

/*
 * Đăng ký (`POST /v1/identity/register`): tài khoản + BTC + Owner + merchant con trong một bước, trên Postgres thật và
 * Tingee giả. TRUST_PROXY_HOPS=1 (mặc định của harness): mỗi test dùng IP riêng qua X-Forwarded-For để bộ đếm theo IP
 * của test này không chặn test khác.
 */

let fake: TingeeFake;
let h: Harness;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  const master = new HttpTingeeMasterClient({ baseUrl: fake.url, master: TEST_MASTER, timeoutMs: 1_500 });
  h = await createHarness({ TINGEE_BASE_URL: fake.url }, { overrides: [{ provide: TINGEE_MASTER, useValue: master }] });
});
afterAll(async () => {
  await h.close();
  await fake.close();
});
beforeEach(() => {
  fake.reset();
  fake.master.replies.length = 0;
  fake.master.merchants.clear();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
const createCalls = () => fake.calls(TINGEE_MERCHANT_CREATE_PATH);
const validBody = (overrides: Record<string, unknown> = {}) => ({
  name: `CLB Cờ Vua ${randomUUID().slice(0, 8)}`,
  phone: uniquePhone(),
  email: newEmail(),
  address: '12 Lê Lợi, Quận 1',
  password: TEST_PASSWORD,
  consent: true,
  ...overrides,
});
const register = (body: Record<string, unknown>, ip = uniqueIp()) =>
  h.http.post('/v1/identity/register').set('x-forwarded-for', ip).send(body);
const count = async (query: ReturnType<typeof sql>) => Number((await h.db.orm.execute<{ n: string }>(query)).rows[0]!.n);
const totals = async () => ({
  users: await count(sql`SELECT count(*)::text AS n FROM users`),
  orgs: await count(sql`SELECT count(*)::text AS n FROM organizations`),
  members: await count(sql`SELECT count(*)::text AS n FROM members`),
});

describe('đăng ký hợp lệ', () => {
  it('201 {organizationId}; một users, một organizations, một members Owner, đồng ý NĐ 13, cookie dùng được', async () => {
    const body = validBody();
    const res = await register(body);
    expect(res.status).toBe(201);
    const { organizationId } = RegisterResponse.parse(res.body);
    expect(Object.keys(res.body)).toEqual(['organizationId']);

    const user = (
      await h.db.orm.execute<{ id: string; name: string; phone: string; email: string; consented: boolean }>(
        sql`SELECT id, name, phone, email, consented_at IS NOT NULL AS consented FROM users WHERE phone = ${body.phone as string}`,
      )
    ).rows;
    expect(user).toHaveLength(1);
    expect(user[0]).toMatchObject({ name: body.name, phone: body.phone, email: body.email, consented: true });

    const org = (
      await h.db.orm.execute<Record<string, unknown>>(
        sql`SELECT name, contact_phone, contact_email, contact_address, tingee_merchant_state FROM organizations WHERE id = ${organizationId}`,
      )
    ).rows;
    expect(org).toEqual([
      {
        name: body.name,
        contact_phone: body.phone,
        contact_email: body.email,
        contact_address: body.address,
        tingee_merchant_state: 'ready',
      },
    ]);
    const members = (
      await h.db.orm.execute<{ user_id: string; role: string }>(
        sql`SELECT user_id, role FROM members WHERE organization_id = ${organizationId}`,
      )
    ).rows;
    expect(members).toEqual([{ user_id: user[0]!.id, role: 'owner' }]);

    // Cookie dùng được ngay, không cần đồng ý lại.
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ id: user[0]!.id, email: body.email, phone: body.phone, name: body.name });
    expect(me.consentedAt).not.toBeNull();

    // Đúng một lời gọi tạo merchant, đúng dữ liệu, không có mật khẩu hay email của người dùng.
    expect(createCalls()).toHaveLength(1);
    expect(createCalls()[0]!.body).toMatchObject({ name: body.name, phoneNumber: body.phone, fullAddress: body.address });
    const sent = JSON.stringify(createCalls()[0]!.body);
    expect(sent).not.toContain(TEST_PASSWORD);
    expect(sent).not.toContain(body.email as string);
    // Không log mật khẩu.
    expect(h.logs.text).not.toContain(TEST_PASSWORD);
  });

  it('không email: Me.email là null, đăng nhập bằng số chạy', async () => {
    const body = validBody({ email: undefined, address: undefined });
    const res = await register(body).expect(201);
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ email: null, phone: body.phone });
    const signIn = await h.http
      .post('/v1/identity/sign-in')
      .set('x-forwarded-for', uniqueIp())
      .send({ identifier: body.phone, password: TEST_PASSWORD })
      .expect(200);
    expect(signIn.body).toEqual({ consentRequired: false });
    expect(res.text).not.toContain('invalid');
  });

  it('Tingee giả lỗi → vẫn 201, có phiên, merchant chưa ready', async () => {
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    const body = validBody();
    const res = await register(body).expect(201);
    const { organizationId } = RegisterResponse.parse(res.body);
    const cookie = sessionCookie(res.headers['set-cookie']);
    await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200);
    const [org] = (
      await h.db.orm.execute<{ state: string }>(
        sql`SELECT tingee_merchant_state AS state FROM organizations WHERE id = ${organizationId}`,
      )
    ).rows;
    expect(org!.state).not.toBe('ready');
  });
});

describe('từ chối', () => {
  it('thiếu consent, consent false, mật khẩu yếu, email nội bộ → 400, không tạo gì', async () => {
    const before = await totals();
    for (const body of [
      validBody({ consent: undefined }),
      validBody({ consent: false }),
      validBody({ password: 'matkhauyeu' }),
      validBody({ password: 'Ngan@1' }),
      validBody({ email: 'u-1@no-email.tickee.invalid' }),
      validBody({ phone: '12345' }),
      validBody({ name: '   ' }),
    ]) {
      const res = await register(body);
      expect(res.status).toBe(400);
      expect(errorOf(res.body).code).toBe('VALIDATION_FAILED');
    }
    expect(await totals()).toEqual(before);
    expect(createCalls()).toHaveLength(0);
  });

  it('trùng số của tài khoản khác → 409 PHONE_IN_USE, không dòng nào được tạo', async () => {
    const phone = uniquePhone();
    await register(validBody({ phone })).expect(201);
    const calls = createCalls().length;
    const before = await totals();
    const res = await register(validBody({ phone }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await totals()).toEqual(before);
    expect(createCalls()).toHaveLength(calls);
  });

  it('trùng số của BTC đã ready → 409 PHONE_IN_USE, không dòng nào được tạo', async () => {
    const phone = uniquePhone();
    await h.db.orm.execute(
      sql`INSERT INTO organizations (name, contact_phone, tingee_merchant_state, tingee_merchant_id)
          VALUES ('BTC cũ', ${phone}, 'ready', ${9_100_000_000 + Math.floor(Math.random() * 900_000_000)})`,
    );
    const before = await totals();
    const res = await register(validBody({ phone }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('PHONE_IN_USE');
    expect(await totals()).toEqual(before);
    expect(createCalls()).toHaveLength(0);
  });

  it('số chỉ trùng BTC cũ chưa ready thì vẫn đăng ký được', async () => {
    const phone = uniquePhone();
    await h.db.orm.execute(sql`INSERT INTO organizations (name, contact_phone) VALUES ('BTC chưa ready', ${phone})`);
    await register(validBody({ phone })).expect(201);
  });

  it('trùng email của tài khoản đăng nhập được → 409 EMAIL_IN_USE, không dòng nào được tạo', async () => {
    const email = newEmail();
    await register(validBody({ email })).expect(201);
    const before = await totals();
    const res = await register(validBody({ email: email.toUpperCase() }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    expect(await totals()).toEqual(before);
  });
});

describe('dòng người mua và đua nhau', () => {
  it('email trùng dòng người mua (có một đơn) → dùng lại đúng users.id', async () => {
    const email = newEmail();
    const buyerId = await findOrCreateUserByEmail(h.db.orm, email);
    const orgRow = (
      await h.db.orm.execute<{ id: string }>(sql`INSERT INTO organizations (name) VALUES ('BTC bán vé') RETURNING id`)
    ).rows[0]!;
    const event = (
      await h.db.orm.execute<{ id: string }>(sql`
        INSERT INTO events (organization_id, slug, name, status, starts_at, ends_at, effective_end_at, refund_policy)
        VALUES (${orgRow.id}, ${`su-kien-${randomUUID()}`}, 'Sự kiện', 'draft', now(), now() + interval '1 hour',
                now() + interval '1 hour', 'none')
        RETURNING id`)
    ).rows[0]!;
    const order = (
      await h.db.orm.execute<{ id: string; code: string }>(sql`
        INSERT INTO orders (code, user_id, event_id, organization_id, status, total_amount, buyer_name, buyer_phone,
          buyer_email, idempotency_key, expires_at)
        VALUES (${randomOrderCode()}, ${buyerId}, ${event.id}, ${orgRow.id}, 'expired', 0, 'An', '0912345678', ${email},
          ${randomUUID()}, now())
        RETURNING id, code`)
    ).rows[0]!;

    const res = await register(validBody({ email })).expect(201);
    const { rows } = await h.db.orm.execute<{ id: string }>(sql`SELECT id FROM users WHERE email = ${email}`);
    expect(rows).toEqual([{ id: buyerId }]);
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me.id).toBe(buyerId);
    // Đơn vẫn của dòng đó. Việc phiên mới không đọc được đơn kiểm ở Task 6 (mục 6.8 của spec).
    const orderOwner = await h.db.orm.execute<{ user_id: string }>(sql`SELECT user_id FROM orders WHERE id = ${order.id}`);
    expect(orderOwner.rows[0]!.user_id).toBe(buyerId);
  });

  it('hai POST đồng thời cùng số → một 201 và một 409 PHONE_IN_USE; một BTC, một lời gọi tạo merchant', async () => {
    const phone = uniquePhone();
    const before = await totals();
    const [a, b] = await Promise.all([
      register(validBody({ phone, email: undefined })),
      register(validBody({ phone, email: undefined })),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(errorOf(loser.body).code).toBe('PHONE_IN_USE');
    expect(loser.headers['set-cookie']).toBeUndefined();
    const after = await totals();
    expect(after).toEqual({ users: before.users + 1, orgs: before.orgs + 1, members: before.members + 1 });
    expect(createCalls()).toHaveLength(1);
  });

  it('chỉ mục duy nhất users.phone cũng thành 409 PHONE_IN_USE khi bỏ qua kiểm tra (không 500)', async () => {
    // Giả bên thua lọt qua kiểm tra: một dòng giữ số được chèn thẳng ngay khi bên kia đang giữ khóa là khó dựng, nên kiểm
    // đường dịch lỗi unique ở cấp flow bằng cách gọi trực tiếp hàm dịch.
    const { phoneInUseFromUnique } = await import('../../src/flows/registration.flow.js');
    const err = phoneInUseFromUnique('users_phone_key');
    expect(err?.code).toBe('PHONE_IN_USE');
    expect(phoneInUseFromUnique('organizations_ready_contact_phone_key')?.code).toBe('PHONE_IN_USE');
    expect(phoneInUseFromUnique('users_email_key')).toBeNull();
  });
});

describe('giới hạn theo IP', () => {
  it('lần thứ 6 từ cùng IP trong một giờ → 429 REGISTER_RATE_LIMITED; yêu cầu bị từ chối vì trùng không tính', async () => {
    const ip = uniqueIp();
    const dupPhone = uniquePhone();
    await register(validBody({ phone: dupPhone }), ip).expect(201);
    // Bị từ chối vì trùng số: không tính vào hạn mức.
    for (let i = 0; i < 3; i++) {
      const dup = await register(validBody({ phone: dupPhone }), ip);
      expect(dup.status).toBe(409);
    }
    for (let i = 0; i < 4; i++) await register(validBody(), ip).expect(201);
    const sixth = await register(validBody(), ip);
    expect(sixth.status).toBe(429);
    expect(errorOf(sixth.body).code).toBe('REGISTER_RATE_LIMITED');
    expect(RegisterRateLimitedDetails.parse(errorOf(sixth.body).details).retryAfterSeconds).toBeGreaterThan(0);
    expect(sixth.headers['set-cookie']).toBeUndefined();
    // IP khác vẫn đăng ký được.
    await register(validBody()).expect(201);
  });

  it('bộ đếm chỉ lưu HMAC, không có IP dạng rõ', async () => {
    const ip = uniqueIp();
    await register(validBody(), ip).expect(201);
    const { rows } = await h.db.orm.execute<{ row: string }>(
      sql`SELECT t::text AS row FROM register_attempts t ORDER BY created_at DESC LIMIT 20`,
    );
    expect(rows.map((r) => r.row).join('\n')).not.toContain(ip);
    expect(h.app.get(RegisterRateLimiter).ipHmac(ip)).toMatch(/^[0-9a-f]{64}$/);
  });
});
