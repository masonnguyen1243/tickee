import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { Password } from '@tickee/contracts';
import { verifyPassword } from 'better-auth/crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TICKET_QR_KEY_MISSING_ALERT } from '../src/modules/ticketing/index.js';
import { Database } from '../src/platform/db/index.js';
import { BOSS_STOP_TIMEOUT_MS } from '../src/platform/jobs/index.js';
import {
  apiConfig,
  databaseUrl,
  migrationDatabaseUrl,
  TEST_REVALIDATE_SECRET,
  TEST_TICKET_QR_KEY_V2,
} from './helpers.js';
import { createHarness, signUp } from './identity/harness.js';
import {
  eventOnSale,
  orderBody,
  paidReadyOrg,
  parseOrder,
  postOrder,
  rejectingTingee,
  resetOrderRateLimit,
} from './ordering/order-fixtures.js';

/** Env tối thiểu cho vai api, lấy từ cấu hình test (không kế thừa env của tiến trình test). */
function apiRoleEnv(): Record<string, string> {
  const c = apiConfig();
  return {
    APP_ROLE: 'api',
    NODE_ENV: 'test',
    DATABASE_URL: c.DATABASE_URL,
    BETTER_AUTH_SECRET: c.BETTER_AUTH_SECRET,
    API_PUBLIC_URL: c.API_PUBLIC_URL,
    WEB_ORIGIN: c.WEB_ORIGIN,
    SMTP_URL: c.SMTP_URL,
    EMAIL_FROM: c.EMAIL_FROM,
    TINGEE_BASE_URL: c.TINGEE_BASE_URL,
    TINGEE_CREDENTIAL_KEYS: c.TINGEE_CREDENTIAL_KEYS,
    TINGEE_MASTER_CLIENT_ID: c.TINGEE_MASTER_CLIENT_ID,
    TINGEE_MASTER_SECRET_TOKEN: c.TINGEE_MASTER_SECRET_TOKEN,
    TICKET_QR_KEYS: c.TICKET_QR_KEYS,
    // Google Sheets (Story 6.4): bắt buộc ở vai api và worker.
    GOOGLE_SHEETS_CLIENT_ID: c.GOOGLE_SHEETS_CLIENT_ID,
    GOOGLE_SHEETS_CLIENT_SECRET: c.GOOGLE_SHEETS_CLIENT_SECRET,
    GOOGLE_SHEETS_TOKEN_KEYS: c.GOOGLE_SHEETS_TOKEN_KEYS,
    // Ảnh Sự kiện (Story 4.8-a): bắt buộc ở vai api, worker không đọc.
    S3_ENDPOINT: c.S3_ENDPOINT,
    S3_BUCKET: c.S3_BUCKET,
    S3_ACCESS_KEY_ID: c.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: c.S3_SECRET_ACCESS_KEY,
    S3_FORCE_PATH_STYLE: String(c.S3_FORCE_PATH_STYLE),
    S3_PUBLIC_BASE_URL: c.S3_PUBLIC_BASE_URL,
  };
}

/** `.env.example` ở gốc repo, như `.env` local được tạo từ nó (Story 4.7-b). */
function envExample(): Record<string, string> {
  const parsed = parseEnv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
  return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** Dòng log JSON trong output của tiến trình (bỏ dòng không phải JSON). */
function logLines(output: string): Record<string, unknown>[] {
  return output.split('\n').flatMap((line) => {
    try {
      const parsed: unknown = JSON.parse(line);
      return typeof parsed === 'object' && parsed !== null ? [parsed as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}

// Chạy đúng artefact sẽ vào image: dist/main.js (turbo `test` phụ thuộc `build`).
const MAIN = fileURLToPath(new URL('../dist/main.js', import.meta.url));
const ADMIN_CLI = fileURLToPath(new URL('../dist/roles/admin-cli.js', import.meta.url));
const SECRET = 's3cret-Gi4-tri';

/** Chờ worker khởi động (bình thường khoảng 1 giây). */
const WORKER_START_TIMEOUT_MS = 15_000;
/** Phần dư sau thời hạn dừng êm của pg-boss: buộc dừng job dở, đóng pool, tắt SDK telemetry, thoát tiến trình. */
const STOP_MARGIN_MS = 5_000;
/**
 * Thời hạn riêng của test dừng worker: dài hơn hẳn khởi động + thời hạn dừng êm (30 giây, bằng thời hạn mặc định của
 * một test trong `vitest.config.ts`) + phần dư, để một lượt dừng phải chờ hết hạn vẫn không làm test hết giờ.
 */
const WORKER_STOP_TEST_TIMEOUT_MS = 60_000;

interface Proc {
  child: ChildProcess;
  output: () => string;
  exit: Promise<number | null>;
}

/** Chạy main.js (hoặc `script` kèm `args`) với env tối thiểu (không kế thừa DATABASE_URL… của tiến trình test). */
function start(env: Record<string, string>, script = MAIN, args: readonly string[] = []): Proc {
  const child = spawn(process.execPath, [script, ...args], {
    env: { PATH: process.env.PATH ?? '', LOG_LEVEL: 'info', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout?.on('data', (d: Buffer) => (out += d.toString('utf8')));
  child.stderr?.on('data', (d: Buffer) => (out += d.toString('utf8')));
  const exit = once(child, 'exit').then(([code]) => code as number | null);
  return { child, output: () => out, exit };
}

async function run(
  env: Record<string, string>,
  script = MAIN,
  args: readonly string[] = [],
): Promise<{ code: number | null; output: string }> {
  const p = start(env, script, args);
  const code = await p.exit;
  return { code, output: p.output() };
}

async function waitForOutput(p: Proc, text: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!p.output().includes(text)) {
    if (p.child.exitCode !== null || p.child.signalCode !== null) {
      throw new Error(`Tiến trình thoát sớm (${p.child.exitCode ?? p.child.signalCode}):\n${p.output()}`);
    }
    if (Date.now() > deadline) throw new Error(`Không thấy "${text}" sau ${timeoutMs}ms:\n${p.output()}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function freePort(): Promise<number> {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const address = srv.address();
  srv.close();
  if (!address || typeof address === 'string') throw new Error('Không lấy được cổng trống');
  return address.port;
}

describe('main.js theo APP_ROLE (tiến trình thật)', () => {
  beforeAll(() => {
    if (!existsSync(MAIN)) throw new Error(`Thiếu ${MAIN}: chạy build trước (pnpm turbo test tự làm)`);
  });

  describe('vai migrate', () => {
    it('MIGRATION_DATABASE_URL hợp lệ → exit 0', async () => {
      const { code, output } = await run({
        APP_ROLE: 'migrate',
        NODE_ENV: 'test',
        MIGRATION_DATABASE_URL: migrationDatabaseUrl(),
      });
      expect(code, output).toBe(0);
      expect(output).toContain('migrate xong');
    });

    it('DB không tới được → exit ≠ 0, không in mật khẩu', async () => {
      const { code, output } = await run({
        APP_ROLE: 'migrate',
        NODE_ENV: 'test',
        MIGRATION_DATABASE_URL: `postgresql://tickee_migrator:${SECRET}@127.0.0.1:1/tickee_test`,
      });
      expect(code).not.toBe(0);
      expect(output).not.toContain(SECRET);
    });
  });

  describe('thiếu/sai env → dừng ngay, nêu tên biến, không in giá trị', () => {
    it.each([
      ['APP_ROLE=foo', { APP_ROLE: `foo-${SECRET}` }, 'APP_ROLE'],
      ['APP_ROLE=api thiếu DATABASE_URL', { APP_ROLE: 'api', NODE_ENV: 'test' }, 'DATABASE_URL'],
      ['DATABASE_URL mysql://', { APP_ROLE: 'api', NODE_ENV: 'test', DATABASE_URL: `mysql://root:${SECRET}@db/x` }, 'DATABASE_URL'],
      ['APP_ROLE=migrate thiếu MIGRATION_DATABASE_URL', { APP_ROLE: 'migrate', NODE_ENV: 'test' }, 'MIGRATION_DATABASE_URL'],
      [
        'vai migrate thiếu NODE_ENV (Story 4.7-b)',
        { APP_ROLE: 'migrate', MIGRATION_DATABASE_URL: `postgresql://tickee_migrator:${SECRET}@127.0.0.1:1/tickee_test` },
        'NODE_ENV (thiếu)',
      ],
      [
        'APP_ROLE=worker thiếu REVALIDATE_SECRET',
        {
          APP_ROLE: 'worker',
          NODE_ENV: 'test',
          DATABASE_URL: `postgresql://tickee_app:${SECRET}@127.0.0.1:1/tickee_test`,
          WEB_ORIGIN: 'http://web.tickee.test',
          SMTP_URL: 'smtp://127.0.0.1:1',
          EMAIL_FROM: 'Tickee <no-reply@tickee.test>',
        },
        'REVALIDATE_SECRET',
      ],
    ])('%s', async (_name, env, variable) => {
      const { code, output } = await run(env);
      expect(code).not.toBe(0);
      expect(output).toContain(variable);
      expect(output).not.toContain(SECRET);
    });

    it('vai api NODE_ENV=production thiếu ADMIN_ALLOWED_CIDRS (Story 4.7-a) → exit 1, issue "thiếu", không khởi động', async () => {
      const { code, output } = await run({ ...apiRoleEnv(), NODE_ENV: 'production' });
      expect(code, output).toBe(1);
      expect(output).toContain('ADMIN_ALLOWED_CIDRS (thiếu)');
      expect(output).not.toContain('đang nghe cổng');
    });

    it.each([
      [
        'api',
        [
          'ADMIN_ALLOWED_CIDRS',
          'API_PUBLIC_URL',
          'BETTER_AUTH_SECRET',
          'GOOGLE_OAUTH_AUTHORIZE_URL',
          'GOOGLE_OAUTH_TOKEN_URL',
          'GOOGLE_SHEETS_API_URL',
          'GOOGLE_SHEETS_CLIENT_ID',
          'GOOGLE_SHEETS_CLIENT_SECRET',
          'GOOGLE_SHEETS_TOKEN_KEYS',
          'S3_ACCESS_KEY_ID',
          'S3_ENDPOINT',
          'S3_PUBLIC_BASE_URL',
          'S3_SECRET_ACCESS_KEY',
          'TICKET_QR_KEYS',
          'TINGEE_BASE_URL',
          'TINGEE_CREDENTIAL_KEYS',
          'TINGEE_MASTER_CLIENT_ID',
          'TINGEE_MASTER_SECRET_TOKEN',
          'WEB_ORIGIN',
        ],
      ],
      [
        'worker',
        // E4-3: `.env.example` để trống người nhận cảnh báo và bật Đối soát bù (hợp đồng tạm). E6-7: ba URL Google trỏ
        // Google fake (http).
        [
          'GOOGLE_OAUTH_AUTHORIZE_URL',
          'GOOGLE_OAUTH_TOKEN_URL',
          'GOOGLE_SHEETS_API_URL',
          'GOOGLE_SHEETS_CLIENT_ID',
          'GOOGLE_SHEETS_CLIENT_SECRET',
          'GOOGLE_SHEETS_TOKEN_KEYS',
          'OPS_ALERT_EMAILS',
          'REVALIDATE_SECRET',
          'TICKET_QR_KEYS',
          'TINGEE_BASE_URL',
          'TINGEE_CREDENTIAL_KEYS',
          'TINGEE_MASTER_CLIENT_ID',
          'TINGEE_MASTER_SECRET_TOKEN',
          'TINGEE_ORDER_STATUS_QUERY',
          'WEB_ORIGIN',
        ],
      ],
    ])(
      'vai %s: env của image (NODE_ENV=production) với giá trị y .env.example (Story 4.7-b, E4-3) → exit 1, nêu đủ biến vi phạm, không in giá trị',
      async (role, variables) => {
        const env: Record<string, string> = { ...envExample(), APP_ROLE: role, NODE_ENV: 'production' };
        const { code, output } = await run(env);
        expect(code, output).toBe(1);
        const fatal = logLines(output).find((line) => Array.isArray(line.issues));
        expect(fatal, output).toBeDefined();
        const issues = fatal!.issues as { variable: string }[];
        expect(issues.map((i) => i.variable).sort()).toEqual(variables);
        for (const variable of variables) {
          // Cờ boolean (`true`) không phải secret: chuỗi đó có thể xuất hiện hợp lệ trong output.
          if (variable === 'TINGEE_ORDER_STATUS_QUERY') continue;
          const value = env[variable];
          if (value) expect(output, variable).not.toContain(value);
        }
        expect(output).not.toContain('đang nghe cổng');
        expect(output).not.toContain('worker đã chạy');
      },
    );
  });

  it('vai api: /healthz 200 có x-request-id, /readyz 200 (DB + LISTEN realtime), SIGTERM → exit 0', async () => {
    const port = await freePort();
    const p = start({ ...apiRoleEnv(), PORT: String(port) });
    try {
      await waitForOutput(p, `api đang nghe cổng ${port}`);
      const res = await fetch(`http://127.0.0.1:${port}/healthz`);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-request-id')).toBeTruthy();
      expect((await fetch(`http://127.0.0.1:${port}/readyz`)).status).toBe(200);
      p.child.kill('SIGTERM');
      expect(await p.exit, p.output()).toBe(0);
    } finally {
      if (p.child.exitCode === null && p.child.signalCode === null) p.child.kill('SIGKILL');
    }
  });

  describe('NODE_ENV khác production mà origin trông như môi trường thật (Story 4.7-f)', () => {
    /** Chạy vai api tới khi nghe cổng, rồi SIGTERM; trả output. */
    async function bootApi(env: Record<string, string>): Promise<string> {
      const port = await freePort();
      const p = start({ ...env, PORT: String(port) });
      try {
        await waitForOutput(p, `api đang nghe cổng ${port}`);
        p.child.kill('SIGTERM');
        expect(await p.exit, p.output()).toBe(0);
        return p.output();
      } finally {
        if (p.child.exitCode === null && p.child.signalCode === null) p.child.kill('SIGKILL');
      }
    }

    it('vai api, NODE_ENV=development, API_PUBLIC_URL https host thật → vẫn khởi động, log warn kèm marker và tên biến, không giá trị', async () => {
      const output = await bootApi({ ...apiRoleEnv(), NODE_ENV: 'development', API_PUBLIC_URL: 'https://api.tickee.vn' });
      const warns = logLines(output).filter((line) => line.marker === 'node_env_not_production');
      expect(warns, output).toHaveLength(1);
      expect(warns[0]).toMatchObject({ level: 40, context: 'Bootstrap', variables: ['API_PUBLIC_URL'] });
      expect(JSON.stringify(warns[0])).not.toContain('api.tickee.vn');
    });

    it('vai api, NODE_ENV=development, origin local → không warn', async () => {
      const output = await bootApi({
        ...apiRoleEnv(),
        NODE_ENV: 'development',
        API_PUBLIC_URL: 'http://localhost:3001',
        WEB_ORIGIN: 'http://localhost:3000',
      });
      expect(output).not.toContain('node_env_not_production');
    });
  });

  describe('kiểm khóa Mã QR vé lúc khởi động (Story 4.7-g)', () => {
    let ticketId: string;

    beforeAll(async () => {
      // Một Vé phát thật (khóa test mặc định v1) ở Sự kiện còn mở. Job email Vé ký bằng v1: worker của file sau gửi được.
      const h = await createHarness({}, { overrides: [rejectingTingee] });
      try {
        await resetOrderRateLimit(h);
        const org = await paidReadyOrg(h, { name: 'CLB Bơi lội Quận 7' });
        const sale = await eventOnSale(org, [{ name: 'Vé tham dự', price: 0, capacity: 5 }]);
        const buyer = await signUp(h);
        const res = await postOrder(h, buyer, sale.event.slug, orderBody([{ ticketTypeId: sale.tiers[0]!.id, quantity: 1 }]));
        expect(res.status, JSON.stringify(res.body)).toBe(201);
        ticketId = parseOrder(res.body).tickets[0]!.id;
      } finally {
        await h.close();
      }
    });

    it('vai api, TICKET_QR_KEYS chỉ có v2 (khóa v1 của Vé đã seed bị gỡ) → vẫn nghe cổng; dòng error kèm marker, không id Vé hay khóa', async () => {
      const port = await freePort();
      const p = start({ ...apiRoleEnv(), TICKET_QR_KEYS: TEST_TICKET_QR_KEY_V2, PORT: String(port) });
      try {
        await waitForOutput(p, `api đang nghe cổng ${port}`);
        const checkLine = () =>
          logLines(p.output()).find(
            (l) => l.context === 'TicketQrKeyCheck' && l.alert === TICKET_QR_KEY_MISSING_ALERT && l.qrKeyVersion === 1,
          );
        await expect.poll(checkLine, { timeout: 10_000 }).toBeDefined();
        expect(checkLine()).toMatchObject({ level: 50, currentVersion: 2, tickets: expect.any(Number) });
        expect(checkLine()!.tickets).toBeGreaterThanOrEqual(1);
        expect(p.output()).not.toContain(ticketId);
        expect(p.output()).not.toContain(TEST_TICKET_QR_KEY_V2.slice(3));
        // Chỉ cảnh báo: instance vẫn sẵn sàng và tắt êm.
        expect((await fetch(`http://127.0.0.1:${port}/readyz`)).status).toBe(200);
        p.child.kill('SIGTERM');
        expect(await p.exit, p.output()).toBe(0);
      } finally {
        if (p.child.exitCode === null && p.child.signalCode === null) p.child.kill('SIGKILL');
      }
    });

    it('vai migrate trên cùng DB, kèm TICKET_QR_KEYS chỉ có v2 → không kiểm (không có marker), exit 0', async () => {
      const { code, output } = await run({
        APP_ROLE: 'migrate',
        NODE_ENV: 'test',
        MIGRATION_DATABASE_URL: migrationDatabaseUrl(),
        TICKET_QR_KEYS: TEST_TICKET_QR_KEY_V2,
      });
      expect(code, output).toBe(0);
      expect(output).toContain('migrate xong');
      expect(output).not.toContain(TICKET_QR_KEY_MISSING_ALERT);
    });
  });

  it('thời hạn của test dừng worker dài hơn khởi động + thời hạn dừng êm của pg-boss + phần dư', () => {
    expect(BOSS_STOP_TIMEOUT_MS).toBe(30_000);
    expect(WORKER_START_TIMEOUT_MS + BOSS_STOP_TIMEOUT_MS + STOP_MARGIN_MS).toBeLessThan(WORKER_STOP_TEST_TIMEOUT_MS);
  });

  it('vai worker: chạy, không mở HTTP, SIGTERM → stop graceful trong thời hạn khai rõ, exit 0', async () => {
    const c = apiConfig();
    const p = start({
      APP_ROLE: 'worker',
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl(),
      WEB_ORIGIN: c.WEB_ORIGIN,
      SMTP_URL: c.SMTP_URL,
      EMAIL_FROM: c.EMAIL_FROM,
      REVALIDATE_SECRET: TEST_REVALIDATE_SECRET,
      TINGEE_BASE_URL: c.TINGEE_BASE_URL,
      TINGEE_CREDENTIAL_KEYS: c.TINGEE_CREDENTIAL_KEYS,
      TINGEE_MASTER_CLIENT_ID: c.TINGEE_MASTER_CLIENT_ID,
      TINGEE_MASTER_SECRET_TOKEN: c.TINGEE_MASTER_SECRET_TOKEN,
      TICKET_QR_KEYS: c.TICKET_QR_KEYS,
      GOOGLE_SHEETS_CLIENT_ID: c.GOOGLE_SHEETS_CLIENT_ID,
      GOOGLE_SHEETS_CLIENT_SECRET: c.GOOGLE_SHEETS_CLIENT_SECRET,
      GOOGLE_SHEETS_TOKEN_KEYS: c.GOOGLE_SHEETS_TOKEN_KEYS,
      // Không có biến `S3_*`: object storage chỉ là việc của vai api (Story 4.8-a).
    });
    try {
      await waitForOutput(p, 'worker đã chạy', WORKER_START_TIMEOUT_MS);
      const out = p.output();
      expect(out).not.toContain('Nest application successfully started');
      expect(out).not.toContain('Mapped {');
      expect(out).not.toContain('đang nghe cổng');
      // Dừng êm có thời hạn khai rõ (Story 10.5-c): worker thật lấy cả job các test khác để lại trong DB test, nên lúc
      // SIGTERM có thể còn handler đang chờ mạng. Quá `BOSS_STOP_TIMEOUT_MS` thì pg-boss buộc dừng, tiến trình vẫn thoát 0,
      // và cả lượt dừng nằm gọn trong thời hạn riêng của test này.
      const stopStartedAt = Date.now();
      p.child.kill('SIGTERM');
      expect(await p.exit, p.output()).toBe(0);
      expect(Date.now() - stopStartedAt, p.output()).toBeLessThan(BOSS_STOP_TIMEOUT_MS + STOP_MARGIN_MS);
      expect(p.output()).toContain('pg-boss đã dừng');
    } finally {
      if (p.child.exitCode === null && p.child.signalCode === null) p.child.kill('SIGKILL');
    }
  }, WORKER_STOP_TEST_TIMEOUT_MS);
});

describe('CLI admin:grant / admin:revoke (tiến trình thật, role tickee_migrator)', () => {
  let db: Database;

  beforeAll(() => {
    if (!existsSync(ADMIN_CLI)) throw new Error(`Thiếu ${ADMIN_CLI}: chạy build trước (pnpm turbo test tự làm)`);
    db = new Database({ connectionString: databaseUrl(), max: 1 });
  });
  afterAll(async () => {
    await db.close();
  });

  const cli = (
    args: readonly string[],
    env: Record<string, string> = { NODE_ENV: 'test', MIGRATION_DATABASE_URL: migrationDatabaseUrl() },
  ) => run(env, ADMIN_CLI, args);

  async function createUser(): Promise<{ id: string; email: string }> {
    const email = `cli-${randomUUID()}@vidu.vn`;
    const { rows } = await db.pool.query<{ id: string }>('INSERT INTO users (email) VALUES ($1) RETURNING id', [email]);
    return { id: rows[0]!.id, email };
  }

  async function flagOf(userId: string): Promise<boolean> {
    const { rows } = await db.pool.query<{ platform_admin: boolean }>('SELECT platform_admin FROM users WHERE id = $1', [
      userId,
    ]);
    return rows[0]!.platform_admin;
  }

  async function audits(targetId: string) {
    const { rows } = await db.pool.query<{
      action: string;
      actor_user_id: string;
      organization_id: string | null;
      target_type: string;
      changed_fields: string[];
    }>(
      `SELECT action, actor_user_id, organization_id, target_type, changed_fields FROM audit_events
       WHERE target_id = $1 AND action LIKE 'platform_admin.%' ORDER BY created_at, id`,
      [targetId],
    );
    return rows;
  }

  it('lần đầu tự cấp cho chính mình; chạy lại → "không đổi", không audit thêm', async () => {
    const me = await createUser();
    const first = await cli(['grant', me.email.toUpperCase(), '--by', me.email]);
    expect(first.code, first.output).toBe(0);
    expect(first.output).toMatch(/đã cấp/i);
    expect(await flagOf(me.id)).toBe(true);
    expect(await audits(me.id)).toEqual([
      {
        action: 'platform_admin.granted',
        actor_user_id: me.id,
        organization_id: null,
        target_type: 'user',
        changed_fields: ['platform_admin'],
      },
    ]);

    // `--` tách tham số (như `pnpm … admin:grant -- <email> --by …`) được bỏ qua.
    const again = await cli(['grant', '--', me.email, `--by=${me.email}`]);
    expect(again.code, again.output).toBe(0);
    expect(again.output).toMatch(/không đổi/i);
    expect(await audits(me.id)).toHaveLength(1);
  });

  it('cấp rồi thu cho người khác: actor là tài khoản --by', async () => {
    const operator = await createUser();
    const target = await createUser();
    expect((await cli(['grant', target.email, '--by', operator.email])).code).toBe(0);
    const revoked = await cli(['revoke', target.email, '--by', operator.email]);
    expect(revoked.code, revoked.output).toBe(0);
    expect(revoked.output).toMatch(/đã thu/i);
    expect(await flagOf(target.id)).toBe(false);
    expect((await audits(target.id)).map((a) => [a.action, a.actor_user_id])).toEqual([
      ['platform_admin.granted', operator.id],
      ['platform_admin.revoked', operator.id],
    ]);

    const noop = await cli(['revoke', target.email, '--by', operator.email]);
    expect(noop.code).toBe(0);
    expect(noop.output).toMatch(/không đổi/i);
    expect(await audits(target.id)).toHaveLength(2);
  });

  it.each([
    ['email không tồn tại', (u: { email: string }) => ['grant', `khong-co-${randomUUID()}@vidu.vn`, '--by', u.email]],
    ['--by không tồn tại', (u: { email: string }) => ['grant', u.email, '--by', `khong-co-${randomUUID()}@vidu.vn`]],
    ['thiếu --by', (u: { email: string }) => ['grant', u.email]],
    ['--by thiếu giá trị', (u: { email: string }) => ['grant', u.email, '--by']],
    ['thiếu email', (u: { email: string }) => ['grant', '--by', u.email]],
    ['lệnh lạ', (u: { email: string }) => ['promote', u.email, '--by', u.email]],
  ])('%s → thoát ≠ 0, không đổi gì', async (_name, argsOf) => {
    const user = await createUser();
    const { code, output } = await cli(argsOf(user));
    expect(code, output).not.toBe(0);
    expect(output.trim()).not.toBe('');
    expect(await flagOf(user.id)).toBe(false);
    expect(await audits(user.id)).toEqual([]);
  });

  it('thiếu MIGRATION_DATABASE_URL hoặc DB không tới được → thoát ≠ 0, không in mật khẩu', async () => {
    const user = await createUser();
    const missing = await cli(['grant', user.email, '--by', user.email], { NODE_ENV: 'test' });
    expect(missing.code).not.toBe(0);
    expect(missing.output).toContain('MIGRATION_DATABASE_URL');

    const unreachable = await cli(['grant', user.email, '--by', user.email], {
      NODE_ENV: 'test',
      MIGRATION_DATABASE_URL: `postgresql://tickee_migrator:${SECRET}@127.0.0.1:1/tickee_test`,
    });
    expect(unreachable.code).not.toBe(0);
    expect(unreachable.output).not.toContain(SECRET);
    expect(await flagOf(user.id)).toBe(false);
  });

  it('gọi qua symlink vẫn chạy (không thoát 0 trong im lặng)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tickee-admin-cli-'));
    try {
      const link = join(dir, 'admin-cli.js');
      symlinkSync(ADMIN_CLI, link);
      const user = await createUser();
      const missingBy = await run({ NODE_ENV: 'test', MIGRATION_DATABASE_URL: migrationDatabaseUrl() }, link, [
        'grant',
        user.email,
      ]);
      expect(missingBy.code, missingBy.output).toBe(2);
      expect(missingBy.output).toContain('--by');
      const granted = await run({ NODE_ENV: 'test', MIGRATION_DATABASE_URL: migrationDatabaseUrl() }, link, [
        'grant',
        user.email,
        '--by',
        user.email,
      ]);
      expect(granted.code, granted.output).toBe(0);
      expect(await flagOf(user.id)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('chạy bằng DATABASE_URL của tickee_app thì Postgres từ chối (không có UPDATE trên cột)', async () => {
    const user = await createUser();
    const { code, output } = await cli(['grant', user.email, '--by', user.email], {
      NODE_ENV: 'test',
      MIGRATION_DATABASE_URL: databaseUrl(),
    });
    expect(code, output).not.toBe(0);
    expect(output).toContain('42501');
    expect(await flagOf(user.id)).toBe(false);
    expect(await audits(user.id)).toEqual([]);
  });
});

describe('CLI account:reset-password (tiến trình thật, role tickee_migrator)', () => {
  let db: Database;

  beforeAll(() => {
    if (!existsSync(ADMIN_CLI)) throw new Error(`Thiếu ${ADMIN_CLI}: chạy build trước (pnpm turbo test tự làm)`);
    db = new Database({ connectionString: databaseUrl(), max: 1 });
  });
  afterAll(async () => {
    await db.close();
  });

  const cli = (
    args: readonly string[],
    env: Record<string, string> = { NODE_ENV: 'test', MIGRATION_DATABASE_URL: migrationDatabaseUrl() },
  ) => run(env, ADMIN_CLI, ['reset-password', ...args]);

  const phoneOf = (): string => `08${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

  /** Tài khoản có số điện thoại; `withPassword` = đã có dòng credential, `sessions` = số session đang mở. */
  async function createUser(options: { withPassword?: boolean; sessions?: number } = {}) {
    const email = `cli-${randomUUID()}@vidu.vn`;
    const phone = phoneOf();
    const { rows } = await db.pool.query<{ id: string }>(
      'INSERT INTO users (email, phone, name, email_verified) VALUES ($1, $2, $3, true) RETURNING id',
      [email, phone, 'Người Dùng Cli'],
    );
    const id = rows[0]!.id;
    if (options.withPassword) {
      await db.pool.query(
        `INSERT INTO accounts (user_id, account_id, provider_id, password) VALUES ($1::uuid, $1::text, 'credential', 'hash-cu')`,
        [id],
      );
    }
    for (let i = 0; i < (options.sessions ?? 0); i++) {
      await db.pool.query(`INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 day')`, [
        id,
        `cli-${randomUUID()}`,
      ]);
    }
    return { id, email, phone };
  }

  const passwordIn = (output: string): string => {
    const match = output.match(/Mật khẩu tạm: (\S+)/);
    if (!match) throw new Error(`Không thấy mật khẩu trong output: ${output}`);
    return match[1]!;
  };
  const credentialOf = async (userId: string) =>
    (await db.pool.query<{ password: string }>(`SELECT password FROM accounts WHERE user_id = $1 AND provider_id = 'credential'`, [userId])).rows[0]?.password;
  const sessionCount = async (userId: string) =>
    (await db.pool.query('SELECT 1 FROM sessions WHERE user_id = $1', [userId])).rows.length;
  const audits = async (targetId: string) =>
    (
      await db.pool.query<{ action: string; actor_user_id: string; organization_id: string | null; changed_fields: string[]; row: string }>(
        `SELECT action, actor_user_id, organization_id, changed_fields, audit_events::text AS row FROM audit_events WHERE target_id = $1 AND action = 'account.password_reset'`,
        [targetId],
      )
    ).rows;

  it('số có tài khoản (đã có mật khẩu, nhiều phiên): in mật khẩu tạm hợp lệ, đặt đúng mật khẩu đó, hủy mọi phiên, audit không chứa mật khẩu', async () => {
    const operator = await createUser();
    const target = await createUser({ withPassword: true, sessions: 2 });
    const res = await cli([target.phone, '--by', operator.email]);
    expect(res.code, res.output).toBe(0);
    const password = passwordIn(res.output);
    expect(Password.safeParse(password).success).toBe(true);
    expect(await verifyPassword({ hash: (await credentialOf(target.id))!, password })).toBe(true);
    expect(await sessionCount(target.id)).toBe(0);
    const rows = await audits(target.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_user_id: operator.id, organization_id: null, changed_fields: ['password'] });
    expect(rows[0]!.row).not.toContain(password);
    // Người vận hành không bị đụng tới.
    expect(await credentialOf(operator.id)).toBeUndefined();
  });

  it('tài khoản cũ chưa có dòng credential: tạo dòng mới; mỗi lần chạy sinh mật khẩu khác nhau; số viết +84 vẫn khớp', async () => {
    const operator = await createUser();
    const target = await createUser();
    expect(await credentialOf(target.id)).toBeUndefined();
    const first = passwordIn((await cli([target.phone, '--by', operator.email])).output);
    expect(await verifyPassword({ hash: (await credentialOf(target.id))!, password: first })).toBe(true);
    const second = passwordIn((await cli([`+84${target.phone.slice(1)}`, '--by', operator.email])).output);
    expect(second).not.toBe(first);
    expect(await verifyPassword({ hash: (await credentialOf(target.id))!, password: second })).toBe(true);
    expect(await audits(target.id)).toHaveLength(2);
  });

  it.each([
    ['số không tồn tại', (u: { email: string }) => [phoneOf(), '--by', u.email]],
    ['--by không tồn tại', (u: { email: string; phone: string }) => [u.phone, '--by', `khong-co-${randomUUID()}@vidu.vn`]],
    ['thiếu --by', (u: { phone: string }) => [u.phone]],
    ['thiếu số', (u: { email: string }) => ['--by', u.email]],
    ['số sai dạng', (u: { email: string }) => ['12345', '--by', u.email]],
  ])('%s → thoát ≠ 0, không đổi gì, không audit, không in mật khẩu', async (_name, argsOf) => {
    const user = await createUser({ withPassword: true, sessions: 1 });
    const before = await credentialOf(user.id);
    const { code, output } = await cli(argsOf(user));
    expect(code, output).not.toBe(0);
    expect(output).not.toContain('Mật khẩu tạm:');
    expect(await credentialOf(user.id)).toBe(before);
    expect(await sessionCount(user.id)).toBe(1);
    expect(await audits(user.id)).toEqual([]);
  });

  it('chạy bằng DATABASE_URL của tickee_app hoặc thiếu MIGRATION_DATABASE_URL → thoát ≠ 0, không đổi gì', async () => {
    const user = await createUser({ withPassword: true });
    const before = await credentialOf(user.id);
    const missing = await cli([user.phone, '--by', user.email], { NODE_ENV: 'test' });
    expect(missing.code).not.toBe(0);
    expect(missing.output).toContain('MIGRATION_DATABASE_URL');
    expect(await credentialOf(user.id)).toBe(before);
  });
});
