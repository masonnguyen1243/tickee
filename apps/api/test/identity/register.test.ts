import { randomUUID } from 'node:crypto';
import { Controller, Inject } from '@nestjs/common';
import { ErrorCode, ErrorResponse, Me, RegisterRateLimitedDetails, RegisterResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '@thallesp/nestjs-better-auth';
import { createAccount, findOrCreateUserByEmail, IdentityRegistrationPort } from '../../src/modules/identity/index.js';
import { IdentityService } from '../../src/modules/identity/identity.service.js';
import type { Auth } from '../../src/modules/identity/auth.js';
import { AppError } from '../../src/platform/http/index.js';
import { MerchantProvisioner } from '../../src/modules/organizer/merchant-provisioning.js';
import { OrganizerService } from '../../src/modules/organizer/organizer.service.js';
import { OrganizerRegistrationPort } from '../../src/modules/organizer/index.js';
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

  it('thiếu email (không gửi, null, chuỗi trống, toàn khoảng trắng): 400 VALIDATION_FAILED tại `email`, không tạo gì, không gọi Tingee', async () => {
    const before = await totals();
    for (const email of [undefined, null, '', '   ']) {
      const res = await register(validBody({ email })).expect(400);
      const error = errorOf(res.body);
      expect(error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect((error.details as { issues: { path: string }[] }).issues.map((i) => i.path)).toContain('email');
    }
    expect(await totals()).toEqual(before);
    expect(createCalls()).toHaveLength(0);
  });

  it('không địa chỉ: vẫn đăng ký được, đăng nhập bằng số chạy', async () => {
    const body = validBody({ address: undefined });
    const res = await register(body).expect(201);
    const cookie = sessionCookie(res.headers['set-cookie']);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', cookie).expect(200)).body);
    expect(me).toMatchObject({ email: body.email, phone: body.phone });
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
    // Lời gọi tạo merchant thật sự đã tới Tingee giả (không phải lỗi sớm hơn): lỗi nằm ở nhà cung cấp.
    expect(createCalls().length).toBeGreaterThanOrEqual(1);
  });
});

describe('quy tắc dữ liệu của BTC khi đăng ký (chuyển từ POST /v1/orgs đã gỡ)', () => {
  const rowsOf = async (userId: string) => ({
    members: (
      await h.db.orm.execute<{ organization_id: string; role: string }>(
        sql`SELECT organization_id, role FROM members WHERE user_id = ${userId}`,
      )
    ).rows,
    audits: (await h.db.orm.execute<Record<string, unknown>>(sql`SELECT * FROM audit_events WHERE actor_user_id = ${userId}`))
      .rows,
  });

  it('đúng một dòng audit organization.created, không chứa tên, số, email hay địa chỉ; log không có kênh liên hệ', async () => {
    const plain = uniquePhone();
    const spaced = `${plain.slice(0, 4)} ${plain.slice(4, 7)} ${plain.slice(7)}`;
    const body = validBody({ phone: spaced, address: `99 Nguyễn Huệ ${randomUUID().slice(0, 8)}` });
    const res = await register(body).expect(201);
    const { organizationId } = RegisterResponse.parse(res.body);
    const userId = (await h.db.orm.execute<{ id: string }>(sql`SELECT id FROM users WHERE phone = ${plain}`)).rows[0]!.id;
    const { members, audits } = await rowsOf(userId);
    expect(members).toEqual([{ organization_id: organizationId, role: 'owner' }]);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_user_id: userId,
      organization_id: organizationId,
      action: 'organization.created',
      target_type: 'organization',
      target_id: organizationId,
      changed_fields: ['name'],
    });
    const auditText = JSON.stringify(audits);
    for (const value of [body.name as string, plain, spaced, body.email as string, body.address as string]) {
      expect(auditText).not.toContain(value);
    }
    expect(auditText).not.toContain('contact');
    for (const value of [plain, spaced, body.email as string, body.address as string]) {
      expect(h.logs.text).not.toContain(value);
    }
  });

  it('+84… lưu thành 0…; tên và địa chỉ bị cắt khoảng trắng; email viết hoa lưu chữ thường', async () => {
    const phone = uniquePhone();
    const email = newEmail();
    const res = await register(
      validBody({ phone: `+84${phone.slice(1)}`, name: '  CLB Cầu Lông  ', address: '  12 Lê Lợi  ', email: email.toUpperCase() }),
    ).expect(201);
    const { organizationId } = RegisterResponse.parse(res.body);
    const org = (
      await h.db.orm.execute<Record<string, unknown>>(
        sql`SELECT name, contact_phone, contact_email, contact_address FROM organizations WHERE id = ${organizationId}`,
      )
    ).rows;
    expect(org).toEqual([
      { name: 'CLB Cầu Lông', contact_phone: phone, contact_email: email, contact_address: '12 Lê Lợi' },
    ]);
  });

  it.each([
    ['tên rỗng', { name: '' }, 'name'],
    ['tên toàn khoảng trắng', { name: '    ' }, 'name'],
    ['tên > 100 ký tự sau trim', { name: ` ${'a'.repeat(101)} ` }, 'name'],
    ['thiếu tên', { name: undefined }, 'name'],
    ['thiếu SĐT', { phone: undefined }, 'phone'],
    ['SĐT rỗng', { phone: '' }, 'phone'],
    ['SĐT "123"', { phone: '123' }, 'phone'],
    ['email hỏng', { email: 'khong-phai-email' }, 'email'],
    ['địa chỉ > 500 ký tự', { address: 'a'.repeat(501) }, 'address'],
  ])('%s → 400 VALIDATION_FAILED tại đúng trường, không ghi DB', async (_label, override, field) => {
    const before = await totals();
    const res = await register(validBody(override));
    expect(res.status).toBe(400);
    const error = errorOf(res.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect((error.details as { issues: { path: string }[] }).issues.map((i) => i.path)).toContain(field);
    expect(await totals()).toEqual(before);
  });

  it('tên đúng 100 ký tự sau trim → 201', async () => {
    await register(validBody({ name: ` ${'b'.repeat(100)} ` })).expect(201);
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
    // Endpoint công khai không bao giờ gợi ý tài khoản có đăng nhập được hay không.
    expect(errorOf(res.body).details).toBeNull();
    expect(await totals()).toEqual(before);
  });

  it('trùng email của tài khoản cũ không mật khẩu → cũng 409 EMAIL_IN_USE không kèm details', async () => {
    const email = newEmail();
    await h.db.orm.execute(
      sql`INSERT INTO users (name, email, email_verified, consented_at) VALUES ('Cũ', ${email}, true, now())`,
    );
    const res = await register(validBody({ email }));
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('EMAIL_IN_USE');
    expect(errorOf(res.body).details).toBeNull();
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
    // Đơn vẫn của dòng đó.
    const orderOwner = await h.db.orm.execute<{ user_id: string }>(sql`SELECT user_id FROM orders WHERE id = ${order.id}`);
    expect(orderOwner.rows[0]!.user_id).toBe(buyerId);

    // Phiên mới (cùng users.id với người mua) không đọc được Đơn đó bằng bất kỳ đường nào thiếu mã `k` (mục 6.8).
    const token = 'AbCdEfGhIjKlMnOpQrStUv';
    await h.db.orm.execute(sql`UPDATE orders SET access_token = ${token} WHERE id = ${order.id}`);
    await h.db.orm.execute(sql`UPDATE events SET status = 'published' WHERE id = ${event.id}`);
    const unreadable = async (method: 'get' | 'post', path: string) => {
      const res = await h.http[method](path).set('cookie', cookie);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(404);
    };
    await unreadable('get', `/v1/me/orders/${order.code}`);
    await unreadable('get', `/v1/me/orders/${order.code}/live`);
    await unreadable('post', `/v1/me/orders/${order.code}/payment-link`);
    await unreadable('get', `/v1/orders/${order.code}`);
    await unreadable('get', `/v1/orders/${order.code}?k=${'x'.repeat(22)}`);
    await unreadable('get', `/v1/orders/${order.code}/live`);
    await unreadable('post', `/v1/orders/${order.code}/payment-link`);
    // Chỉ mã `k` mở được Đơn, có hay không có phiên.
    await h.http.get(`/v1/orders/${order.code}?k=${token}`).set('cookie', cookie).expect(200);
    await h.http.get(`/v1/orders/${order.code}?k=${token}`).expect(200);
  });

  it('hai POST đồng thời cùng số → một 201 và một 409 PHONE_IN_USE; một BTC, một lời gọi tạo merchant', async () => {
    const phone = uniquePhone();
    const before = await totals();
    const [a, b] = await Promise.all([
      register(validBody({ phone })),
      register(validBody({ phone })),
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

describe('đua cùng email (B5)', () => {
  it('hai POST đồng thời cùng email → đúng một 201, bên thua 409 EMAIL_IN_USE, một BTC', async () => {
    const email = newEmail();
    const before = await totals();
    const [a, b] = await Promise.all([register(validBody({ email })), register(validBody({ email }))]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const loser = a.status === 409 ? a : b;
    expect(errorOf(loser.body).code).toBe('EMAIL_IN_USE');
    expect(loser.headers['set-cookie']).toBeUndefined();
    const after = await totals();
    expect(after).toEqual({ users: before.users + 1, orgs: before.orgs + 1, members: before.members + 1 });
    expect(createCalls()).toHaveLength(1);
  });
});

describe('giới hạn lần thất bại (B1)', () => {
  it('30 lần bị từ chối (409) mỗi giờ mỗi IP; lần kế tiếp → 429 dù yêu cầu hợp lệ; IP khác vẫn đăng ký được', async () => {
    const ip = uniqueIp();
    const phone = uniquePhone();
    await register(validBody({ phone }), ip).expect(201);
    for (let i = 0; i < 29; i++) {
      const res = await register(validBody({ phone }), ip);
      expect(res.status).toBe(409);
    }
    // Lần thứ 30 vẫn được xử lý (và là lần thất bại thứ 30)…
    expect((await register(validBody({ phone }), ip)).status).toBe(409);
    // …từ lần sau bị chặn, kể cả yêu cầu hợp lệ.
    const blocked = await register(validBody(), ip);
    expect(blocked.status).toBe(429);
    expect(errorOf(blocked.body).code).toBe('REGISTER_RATE_LIMITED');
    expect(RegisterRateLimitedDetails.parse(errorOf(blocked.body).details).retryAfterSeconds).toBeGreaterThan(0);
    await register(validBody()).expect(201);
  });

  it('lần thất bại không làm mất hạn mức 5 lần thành công, và chỉ lưu HMAC', async () => {
    const ip = uniqueIp();
    const phone = uniquePhone();
    await register(validBody({ phone }), ip).expect(201);
    for (let i = 0; i < 5; i++) expect((await register(validBody({ phone }), ip)).status).toBe(409);
    for (let i = 0; i < 4; i++) await register(validBody(), ip).expect(201);
    expect((await register(validBody(), ip)).status).toBe(429);
    const { rows } = await h.db.orm.execute<{ row: string }>(sql`SELECT t::text AS row FROM register_attempts t`);
    expect(rows.map((r) => r.row).join('\n')).not.toContain(ip);
  });

  it('createAccount kiểm số và email trùng TRƯỚC khi băm mật khẩu', async () => {
    const auth = h.app.get<AuthService<Auth>>(AuthService).instance;
    const ctx = await auth.$context;
    const hash = vi.spyOn(ctx.password, 'hash');
    try {
      const phone = uniquePhone();
      const email = newEmail();
      await register(validBody({ phone, email })).expect(201);
      hash.mockClear();
      for (const input of [
        { phone, email: newEmail() },
        { phone: uniquePhone(), email },
      ]) {
        await expect(
          h.db.transaction((tx) =>
            createAccount(tx, auth, { name: 'X', phone: input.phone, email: input.email, password: TEST_PASSWORD, consented: true }),
          ),
        ).rejects.toMatchObject({ code: expect.stringMatching(/PHONE_IN_USE|EMAIL_IN_USE/) });
      }
      expect(hash).not.toHaveBeenCalled();
    } finally {
      hash.mockRestore();
    }
  });
});

describe('phạm vi của IdentityModule và cấp phiên (B2)', () => {
  it('IdentityService, OrganizerService và MerchantProvisioner không tiêm được từ provider ngoài mô-đun; chỉ hai cổng đăng ký', async () => {
    @Controller('probe-identity')
    class ProbeIdentity {
      constructor(@Inject(IdentityService) readonly service: IdentityService) {}
    }
    @Controller('probe-organizer')
    class ProbeOrganizer {
      constructor(@Inject(OrganizerService) readonly service: OrganizerService) {}
    }
    @Controller('probe-merchant')
    class ProbeMerchant {
      constructor(@Inject(MerchantProvisioner) readonly service: MerchantProvisioner) {}
    }
    for (const probe of [ProbeIdentity, ProbeOrganizer, ProbeMerchant]) {
      await expect(createHarness({}, { controllers: [probe] }), probe.name).rejects.toThrow(/can't resolve dependencies/i);
    }
    expect(h.app.get(IdentityRegistrationPort)).toBeDefined();
    expect(h.app.get(OrganizerRegistrationPort)).toBeDefined();
  });

  it('cổng chỉ lộ withinLimits, không lộ bộ đếm hay HMAC; lỗi 4xx của work ghi một lần thất bại, thành công thì giữ chỗ', async () => {
    const port = h.app.get(IdentityRegistrationPort);
    expect((port as unknown as { limiter?: unknown }).limiter).toBeUndefined();
    expect(typeof port.withinLimits).toBe('function');
    const ip = uniqueIp();
    const hmacs = h.app.get(RegisterRateLimiter);
    const countOf = async (key: string) =>
      Number((await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM register_attempts WHERE ip_hmac = ${key}`)).rows[0]!.n);
    await expect(port.withinLimits(ip, async () => 'ok')).resolves.toBe('ok');
    expect(await countOf(hmacs.ipHmac(ip))).toBe(1);
    const err = new AppError(ErrorCode.PHONE_IN_USE, 'x');
    await expect(port.withinLimits(ip, async () => Promise.reject(err))).rejects.toBe(err);
    expect(await countOf(hmacs.ipHmac(ip))).toBe(1);
    expect(await countOf(hmacs.failureHmac(ip))).toBe(1);
    // Lỗi không phải 4xx nghiệp vụ: nhả chỗ nhưng không tính thất bại.
    await expect(port.withinLimits(ip, async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(await countOf(hmacs.ipHmac(ip))).toBe(1);
    expect(await countOf(hmacs.failureHmac(ip))).toBe(1);
  });

  it('cấp phiên cho tài khoản cũ hoặc đã có phiên đều bị từ chối', async () => {
    const port = h.app.get(IdentityRegistrationPort);
    // Tài khoản đã đăng ký xong (đã có phiên).
    const body = validBody();
    const res = await register(body).expect(201);
    const me = Me.parse((await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200)).body);
    await expect(port.issueSession(me.id, TEST_PASSWORD, {})).rejects.toThrow();
    // Tài khoản tạo từ lâu (mật khẩu tạo cách đây hơn 60 giây), chưa có phiên.
    const old = await signUpPhoneOnlyNoSession();
    await expect(port.issueSession(old, TEST_PASSWORD, {})).rejects.toThrow();
    // Tài khoản vừa tạo, chưa có phiên: được, một lần duy nhất.
    const fresh = await h.db.transaction((tx) =>
      port.createAccount(tx, { name: 'Mới', phone: uniquePhone(), email: null, password: TEST_PASSWORD, consented: true }),
    );
    await expect(port.issueSession(fresh.userId, 'Sai@matkhau1', {})).rejects.toThrow();
    const ok = await port.issueSession(fresh.userId, TEST_PASSWORD, {});
    expect(ok.headers.get('set-cookie')).toContain('session_token');
    await expect(port.issueSession(fresh.userId, TEST_PASSWORD, {})).rejects.toThrow();
  });

  it('transaction đăng ký chờ khóa lâu (created_at = lúc bắt đầu transaction, đã quá 60 giây) vẫn cấp được phiên sau commit', async () => {
    const port = h.app.get(IdentityRegistrationPort);
    // `sealNewAccount` đóng dấu thời điểm ở CUỐI transaction; không đóng dấu thì tài khoản "quá cũ" (xem test trên).
    const sealed = await h.db.transaction(async (tx) => {
      const acc = await port.createAccount(tx, { name: 'Chờ lâu', phone: uniquePhone(), email: null, password: TEST_PASSWORD, consented: true });
      await tx.execute(sql`UPDATE accounts SET created_at = now() - interval '2 minutes' WHERE user_id = ${acc.userId}`);
      await port.sealNewAccount(tx, acc.userId);
      return acc;
    });
    expect((await port.issueSession(sealed.userId, TEST_PASSWORD, {})).headers.get('set-cookie')).toContain('session_token');
    // Đóng dấu không mở đường cho tài khoản đã có phiên.
    await expect(port.issueSession(sealed.userId, TEST_PASSWORD, {})).rejects.toThrow();
  });

  it('POST /register: transaction chờ lâu vẫn trả 201 kèm cookie phiên dùng được', async () => {
    const port = h.app.get(IdentityRegistrationPort);
    const create = port.createAccount.bind(port);
    const spy = vi.spyOn(port, 'createAccount').mockImplementation(async (tx, input) => {
      const acc = await create(tx, input);
      await tx.execute(sql`UPDATE accounts SET created_at = now() - interval '5 minutes' WHERE user_id = ${acc.userId}`);
      return acc;
    });
    try {
      const res = await register(validBody()).expect(201);
      await h.http.get('/v1/identity/me').set('cookie', sessionCookie(res.headers['set-cookie'])).expect(200);
    } finally {
      spy.mockRestore();
    }
  });
});

async function signUpPhoneOnlyNoSession(): Promise<string> {
  const auth = h.app.get<AuthService<Auth>>(AuthService).instance;
  const { userId } = await h.db.transaction((tx) =>
    createAccount(tx, auth, { name: 'Cũ', phone: uniquePhone(), email: null, password: TEST_PASSWORD, consented: true }),
  );
  await h.db.orm.execute(sql`UPDATE accounts SET created_at = now() - interval '2 minutes' WHERE user_id = ${userId}`);
  return userId;
}

describe('email nội bộ không phải email Người mua (B4)', () => {
  it('findOrCreateUserByEmail từ chối địa chỉ nội bộ, không tạo dòng nào', async () => {
    const internal = `u-${randomUUID()}@no-email.tickee.invalid`;
    await expect(findOrCreateUserByEmail(h.db.orm, internal)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(findOrCreateUserByEmail(h.db.orm, internal.toUpperCase())).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const rows = await h.db.orm.execute(sql`SELECT 1 FROM users WHERE email = ${internal}`);
    expect(rows.rows).toHaveLength(0);
  });
});
