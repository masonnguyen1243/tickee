import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { Controller, Get, Req, type INestApplication, type Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthService, OptionalAuth } from '@thallesp/nestjs-better-auth';
import { Me, OTP_LENGTH, ReauthGrant } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { expect } from 'vitest';
import { ApiModule } from '../../src/api.module.js';
import { createAccount, setPassword } from '../../src/modules/identity/accounts.js';
import type { Auth } from '../../src/modules/identity/auth.js';
import type { ApiConfig } from '../../src/platform/config/index.js';
import { Database } from '../../src/platform/db/index.js';
import { EMAIL_TRANSPORT, type EmailMessage, type EmailTransport } from '../../src/platform/email/index.js';
import { API_APP_OPTIONS, configureApiApp } from '../../src/roles/api.js';
import { apiConfig, databaseUrl, LogCapture } from '../helpers.js';

/** Transport giả: ghi lại email thay vì gửi SMTP (CI không có Mailpit). */
export class FakeEmailTransport implements EmailTransport {
  readonly sent: EmailMessage[] = [];
  /** Làm lỗi mọi địa chỉ. */
  failWith: Error | null = null;
  /** Làm lỗi riêng từng địa chỉ (`to` → lỗi ném ra); địa chỉ khác vẫn gửi được. */
  readonly failFor = new Map<string, Error>();

  async send(message: EmailMessage): Promise<void> {
    if (this.failWith) throw this.failWith;
    const failure = this.failFor.get(message.to);
    if (failure) throw failure;
    this.sent.push(message);
  }

  /** Mã OTP (`OTP_LENGTH` số) trong email gần nhất gửi tới `to`. */
  lastCodeFor(to: string): string {
    const message = this.sent.findLast((m) => m.to === to);
    const code = message?.text.match(new RegExp(`\\b(\\d{${OTP_LENGTH}})\\b`))?.[1];
    if (!code) throw new Error('Không thấy email OTP cho địa chỉ này');
    return code;
  }
}

/** Endpoint cần đăng nhập và đã đồng ý, không thuộc identity: dùng để kiểm guard. */
@Controller('test-protected')
class ProtectedController {
  @Get()
  get(): { ok: true } {
    return { ok: true };
  }

  /** `@OptionalAuth()`: ẩn danh vẫn qua, có session thì gắn vào request. */
  @Get('optional')
  @OptionalAuth()
  optional(@Req() req: { session?: unknown }): { signedIn: boolean } {
    return { signedIn: Boolean(req.session) };
  }
}

export interface Harness {
  app: INestApplication;
  http: ReturnType<typeof request>;
  email: FakeEmailTransport;
  logs: LogCapture;
  db: Database;
  close(): Promise<void>;
}

export interface HarnessOptions {
  /** Controller test thêm vào gốc DI (vd. route BTC chỉ Owner để kiểm guard quyền). */
  controllers?: Type[];
  /** Module thêm vào gốc DI (vd. `DiscoveryModule` cho bộ test cách ly). */
  imports?: Type[];
  /** Thay provider của gốc DI (vd. `TINGEE_CLIENT` trỏ vào Tingee fake với timeout ngắn). */
  overrides?: { provide: symbol | string | Type; useValue: unknown }[];
  /** Thay cả module của `ApiModule` (vd. bỏ `CheckinModule` để kiểm guard quyền khi không có cổng CTV). */
  moduleOverrides?: { module: Type; useModule: Type }[];
}

export async function createHarness(overrides: Partial<ApiConfig> = {}, options: HarnessOptions = {}): Promise<Harness> {
  const logs = new LogCapture();
  const email = new FakeEmailTransport();
  let builder = Test.createTestingModule({
    imports: [ApiModule.forRoot(apiConfig({ TRUST_PROXY_HOPS: 1, ...overrides }), { destination: logs }), ...(options.imports ?? [])],
    controllers: [ProtectedController, ...(options.controllers ?? [])],
  })
    .overrideProvider(EMAIL_TRANSPORT)
    .useValue(email);
  for (const { provide, useValue } of options.overrides ?? []) builder = builder.overrideProvider(provide).useValue(useValue);
  for (const { module, useModule } of options.moduleOverrides ?? []) builder = builder.overrideModule(module).useModule(useModule);
  const moduleRef = await builder.compile();
  const app = configureApiApp(moduleRef.createNestApplication(API_APP_OPTIONS), { shutdownHooks: false });
  await app.init();
  const db = new Database({ connectionString: databaseUrl(), max: 2 });
  return {
    app,
    http: request(app.getHttpServer()),
    email,
    logs,
    db,
    async close() {
      await db.close();
      await app.close();
    },
  };
}

export const newEmail = (): string => `nguoi-dung-${randomUUID()}@vidu.vn`;

/** Set-cookie đầy đủ của cookie session (`tickee.session_token`, có thể kèm tiền tố `__Secure-` khi HTTPS). */
export function sessionSetCookie(setCookie: string[] | string | undefined): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookie = list.find((c) => /^(__Secure-)?tickee\.session_token=/.test(c));
  if (!cookie) throw new Error('Không có cookie session trong response');
  return cookie;
}

/** Cặp `tên=giá trị` của cookie session (để gửi lại ở request sau). */
export function sessionCookie(setCookie: string[] | string | undefined): string {
  return sessionSetCookie(setCookie).split(';')[0]!;
}

/** Mật khẩu của mọi tài khoản test do harness tạo (đạt quy tắc `Password`). */
export const TEST_PASSWORD = 'Matkhau@123';

/** Số điện thoại 10 số ngẫu nhiên, duy nhất theo từng lần gọi. */
export const newPhone = (): string => `09${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;

const authOf = (h: Harness): Auth => h.app.get<AuthService<Auth>>(AuthService).instance;

let ipSeq = 0;
/**
 * IP riêng cho từng lần gọi (header `X-Forwarded-For`; harness mặc định `TRUST_PROXY_HOPS=1` nên API tin header này),
 * để các hàm trợ giúp không dồn vào một bộ đếm theo IP. Bộ test tự đặt `TRUST_PROXY_HOPS` khác 1 thì header bị bỏ qua.
 */
export const uniqueIp = (): string => `172.${randomInt(16, 32)}.${randomInt(0, 256)}.${(ipSeq = (ipSeq + 1) % 250) + 1}`;

/** Đăng nhập bằng mật khẩu `TEST_PASSWORD` → cookie session (không gọi consent). */
async function signInWithPassword(h: Harness, identifier: string): Promise<string> {
  const res = await h.http
    .post('/v1/identity/sign-in')
    .set('x-forwarded-for', uniqueIp())
    .send({ identifier, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`Đăng nhập thất bại: ${res.status} ${res.text}`);
  return sessionCookie(res.headers['set-cookie']);
}

/**
 * Đăng nhập bằng mật khẩu `TEST_PASSWORD` → cookie của một session mới (không gọi consent). Dùng để mở session thứ hai
 * cho tài khoản đã có. Email chưa có tài khoản (hoặc tài khoản cũ không mật khẩu, vd. dòng người mua) thì harness tạo
 * tài khoản hay đặt mật khẩu `TEST_PASSWORD` trước, chưa đồng ý NĐ 13.
 */
export async function signIn(h: Harness, email: string): Promise<string> {
  const auth = authOf(h);
  await h.db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ id: string; has_password: boolean }>(sql`
      SELECT u.id, EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = u.id AND a.provider_id = 'credential') AS has_password
      FROM users u WHERE u.email = ${email}`);
    const user = rows[0];
    if (!user) await createAccount(tx, auth, { name: '', phone: null, email, password: TEST_PASSWORD, consented: false });
    else if (!user.has_password) await setPassword(tx, auth, user.id, TEST_PASSWORD);
  });
  return signInWithPassword(h, email);
}

/** Tạo tài khoản mới có mật khẩu `TEST_PASSWORD` (qua `createAccount`), đăng nhập và đồng ý NĐ 13 → cookie session + id. */
export async function signUp(h: Harness, email = newEmail()): Promise<{ cookie: string; userId: string; email: string }> {
  const { userId } = await h.db.transaction((tx) =>
    createAccount(tx, authOf(h), { name: '', phone: null, email, password: TEST_PASSWORD, consented: false }),
  );
  const cookie = await signInWithPassword(h, email);
  const consent = await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
  expect(Me.parse(consent.body).id).toBe(userId);
  return { cookie, userId, email };
}

/** Tài khoản chỉ có số điện thoại (không email), đã đồng ý NĐ 13 và đăng nhập bằng số đó. */
export async function signUpPhoneOnly(h: Harness): Promise<{ cookie: string; userId: string; phone: string }> {
  const phone = newPhone();
  const { userId } = await h.db.transaction((tx) =>
    createAccount(tx, authOf(h), { name: 'Người Dùng Test', phone, email: null, password: TEST_PASSWORD, consented: false }),
  );
  const cookie = await signInWithPassword(h, phone);
  await h.http.post('/v1/identity/consent').set('cookie', cookie).expect(200);
  return { cookie, userId, phone };
}

/**
 * Một lần xác nhận lại (Story 2.13) cho session `user.cookie`: xin mã qua email rồi nhập mã đó (xóa bộ đếm gửi OTP
 * trước, như `signIn`). Gọi tuần tự: hai lần xin mã email song song cho cùng tài khoản thì mã sau thay mã trước.
 */
export async function reauthToken(h: Harness, user: { cookie: string; email: string }): Promise<string> {
  await h.db.orm.execute(sql`DELETE FROM otp_send_events`);
  await h.http.post('/v1/identity/reauth/email-code').set('cookie', user.cookie).expect(200);
  const code = h.email.lastCodeFor(user.email);
  const res = await h.http.post('/v1/identity/reauth').set('cookie', user.cookie).send({ code });
  if (res.status !== 200) throw new Error(`Xác nhận lại thất bại: ${res.status} ${res.text}`);
  return ReauthGrant.parse(res.body).reauthToken;
}
