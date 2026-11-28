import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../src/platform/config/index.js';
import { DEMO_MERCHANTS } from '../tingee-fake/demo-merchants.js';
import {
  classifyTingee,
  collectFindings,
  DEMO_CLIENT_IDS,
  report,
  type DbSnapshot,
  type DevCheckInput,
  type Finding,
  type JournalMigration,
} from './check.js';

/*
 * E6-7: phần thuần của `pnpm dev:check`, mỗi dòng của I/O Matrix một ca (trừ "không có `.env`" và "DB không tới được",
 * thuộc phần IO ở `run.ts`, test ở `run.test.ts`).
 */

const EXAMPLE = [
  '# ---------- apps/api ----------',
  'NODE_ENV=development',
  'TINGEE_BASE_URL=http://localhost:4010',
  '# Cờ opt-in, comment trong .env.example',
  '# TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true',
  'GOOGLE_SHEETS_CLIENT_ID=local-placeholder-sheets.apps.googleusercontent.com',
  'GOOGLE_SHEETS_TOKEN_KEYS=v1:LyyLU9MIkhSXt+ZLRItxJoibMo60B6wmznw1cIxL9I4=',
  'OPS_ALERT_EMAILS=',
  '',
].join('\n');

const JOURNAL: JournalMigration[] = [
  { tag: '0000_init', when: 1000, hash: 'h0' },
  { tag: '0001_identity', when: 2000, hash: 'h1' },
  { tag: '0002_events', when: 3000, hash: 'h2' },
];

const applied = (...entries: JournalMigration[]) =>
  entries.map((entry, i) => ({ id: i + 1, hash: entry.hash, createdAt: entry.when }));

const CLEAN_DB: DbSnapshot = {
  journal: JOURNAL,
  applied: applied(...JOURNAL),
  credentials: [{ organizationName: 'BTC Demo', clientId: 'demo-btc-co-tai-khoan' }],
};

/** Đầu vào "mọi thứ ổn"; từng ca đè phần mình cần. */
function input(overrides: Partial<DevCheckInput> = {}): DevCheckInput {
  return {
    envContent: EXAMPLE,
    exampleContent: EXAMPLE,
    config: [
      { role: 'api', issues: [] },
      { role: 'worker', issues: [] },
    ],
    tingee: { baseUrl: 'http://localhost:4010', allowReal: undefined },
    db: CLEAN_DB,
    ...overrides,
  };
}

const only = (findings: Finding[]) => {
  expect(findings).toHaveLength(1);
  return findings[0]!;
};

describe('dev:check theo I/O Matrix', () => {
  it('thiếu tên biến (có, không comment, trong .env.example) → lỗi liệt kê tên', () => {
    const envContent = ['NODE_ENV=development', 'TINGEE_BASE_URL=http://localhost:4010', 'OPS_ALERT_EMAILS='].join('\n');
    const finding = only(collectFindings(input({ envContent })));
    expect(finding.level).toBe('error');
    expect(finding.message).toContain('GOOGLE_SHEETS_CLIENT_ID, GOOGLE_SHEETS_TOKEN_KEYS');
    expect(finding.message).toContain('.env.example');
    // Tên chỉ có trong dòng comment của .env.example không bị đòi.
    expect(finding.message).not.toContain('TINGEE_ALLOW_REAL_IN_DEVELOPMENT');
    expect(report([finding]).exitCode).toBe(1);
  });

  it('thừa tên biến (có trong .env, không có trong .env.example) → cảnh báo liệt kê tên', () => {
    const envContent = `${EXAMPLE}\nTINGEE_CLIENT_ID=ma-that\nTINGEE_SECRET_TOKEN=bi-mat-that\n# GHI_CHU=comment khong tinh\n`;
    const finding = only(collectFindings(input({ envContent })));
    expect(finding.level).toBe('warning');
    expect(finding.message).toContain('TINGEE_CLIENT_ID, TINGEE_SECRET_TOKEN');
    expect(finding.message).not.toContain('GHI_CHU');
    expect(report([finding]).exitCode).toBe(0);
  });

  it('env không hợp lệ (ConfigError của vai api/worker) → lỗi in issue theo vai', () => {
    const finding = only(
      collectFindings(
        input({
          config: [
            { role: 'api', issues: [{ variable: 'GOOGLE_SHEETS_CLIENT_ID', reason: 'thiếu' }] },
            {
              role: 'worker',
              issues: [
                { variable: 'GOOGLE_SHEETS_CLIENT_ID', reason: 'thiếu' },
                { variable: 'REVALIDATE_SECRET', reason: 'ngoài khoảng cho phép' },
              ],
            },
          ],
        }),
      ).filter((f) => f.message.startsWith('Vai worker')),
    );
    expect(finding.level).toBe('error');
    expect(finding.message).toContain('GOOGLE_SHEETS_CLIENT_ID: thiếu');
    expect(finding.message).toContain('REVALIDATE_SECRET: ngoài khoảng cho phép');
    expect(collectFindings(input({ config: [{ role: 'api', issues: [{ variable: 'X', reason: 'thiếu' }] }] }))[0]!.message)
      .toMatch(/^Vai api/);
  });

  it('Tingee thật có cờ → cảnh báo nêu host, nhắc bỏ cờ sau UAT (README "Hai bẫy")', () => {
    const finding = only(
      collectFindings(input({ tingee: { baseUrl: 'https://uat-open-api.tingee.vn', allowReal: 'true' } })),
    );
    expect(finding.level).toBe('warning');
    expect(finding.message).toContain('uat-open-api.tingee.vn');
    expect(finding.message).toContain('bỏ cờ');
    expect(finding.message).toContain('Hai bẫy');
  });

  it('host Tingee: local không báo; thật không cờ để loadConfig báo; cờ hiểu như z.stringbool', () => {
    expect(classifyTingee('http://localhost:4010', undefined)).toEqual({ kind: 'local' });
    expect(classifyTingee('http://127.0.0.1:4010', 'true')).toEqual({ kind: 'local' });
    expect(classifyTingee('https://open-api.tingee.vn', undefined)).toEqual({ kind: 'real-blocked', host: 'open-api.tingee.vn' });
    expect(classifyTingee('https://open-api.tingee.vn', 'false')).toEqual({ kind: 'real-blocked', host: 'open-api.tingee.vn' });
    expect(classifyTingee('https://open-api.tingee.vn', 'YES')).toEqual({ kind: 'real-allowed', host: 'open-api.tingee.vn' });
    expect(classifyTingee('khong-phai-url', 'true')).toEqual({ kind: 'invalid' });
    expect(collectFindings(input({ tingee: { baseUrl: 'https://open-api.tingee.vn', allowReal: undefined } }))).toEqual([]);
  });

  it('migration mới chưa áp (when > max created_at) → cảnh báo liệt kê tag, pnpm dev tự áp', () => {
    const finding = only(collectFindings(input({ db: { ...CLEAN_DB, applied: applied(JOURNAL[0]!) } })));
    expect(finding.level).toBe('warning');
    expect(finding.message).toContain('0001_identity, 0002_events');
    expect(finding.message).toContain('`pnpm dev` tự áp');
  });

  it('DB chưa migrate lần nào → mọi migration là "chưa áp" (cảnh báo), không phải "bị bỏ qua"', () => {
    const finding = only(collectFindings(input({ db: { ...CLEAN_DB, applied: [] } })));
    expect(finding.level).toBe('warning');
    expect(finding.message).toContain('0000_init, 0001_identity, 0002_events');
  });

  it('migration bị Drizzle bỏ qua (when ≤ max created_at) → lỗi liệt kê tag, giải thích và cách sửa', () => {
    // Nhánh khác đã áp migration `when` 5000; nhánh này có 0001 (`when` 2000) chưa áp.
    const other = { id: 3, hash: 'nhanh-khac', createdAt: 5000 };
    const db = { ...CLEAN_DB, applied: [...applied(JOURNAL[0]!), other] };
    const findings = collectFindings(input({ db }));
    const skipped = findings.find((f) => f.level === 'error')!;
    expect(skipped.message).toContain('0001_identity, 0002_events');
    expect(skipped.message).toContain('bỏ qua âm thầm');
    expect(skipped.message).toContain('dựng lại DB local');
    expect(report(findings).exitCode).toBe(1);
  });

  it('DB chạy migration lạ (hash không khớp journal) → cảnh báo nêu số dòng', () => {
    const strangers = [
      { id: 4, hash: 'nhanh-khac-1', createdAt: 2500 },
      { id: 5, hash: 'nhanh-khac-2', createdAt: 2600 },
    ];
    const db = { ...CLEAN_DB, applied: [...applied(...JOURNAL), ...strangers] };
    const finding = only(collectFindings(input({ db })));
    expect(finding.level).toBe('warning');
    expect(finding.message).toContain('2 dòng');
    expect(finding.message).toContain('id 4, 5');
    expect(finding.message).toContain('nhánh khác');
  });

  it('file migration sửa sau khi áp (hash mới, `when` = created_at của dòng lạ) → một lỗi riêng, không kèm "bỏ qua" hay "dòng lạ"', () => {
    // 0001 đã áp với nội dung cũ (hash `h1-cu`); file trong nhánh đã sửa nên journal mang hash `h1`.
    const db = {
      ...CLEAN_DB,
      applied: [
        { id: 1, hash: 'h0', createdAt: 1000 },
        { id: 2, hash: 'h1-cu', createdAt: 2000 },
        { id: 3, hash: 'h2', createdAt: 3000 },
      ],
    };
    const finding = only(collectFindings(input({ db })));
    expect(finding.level).toBe('error');
    expect(finding.message).toContain('0001_identity');
    expect(finding.message).toContain('sửa sau khi áp');
    expect(finding.message).toContain('dựng lại DB local');
    expect(finding.message).not.toContain('0002_events');
  });

  it('key Tingee thật trong DB (hiện hành, không thuộc DEMO_MERCHANTS) → cảnh báo nêu tên BTC, không nêu client_id', () => {
    const db: DbSnapshot = {
      ...CLEAN_DB,
      credentials: [
        { organizationName: 'BTC Demo', clientId: 'demo-btc-co-tai-khoan' },
        { organizationName: 'test', clientId: 'merchant-that-123456' },
        { organizationName: 'CLB Cờ Tướng', clientId: 'demo-btc-chua-lien-ket' },
      ],
    };
    const finding = only(collectFindings(input({ db })));
    expect(finding.level).toBe('warning');
    expect(finding.message).toContain('"test"');
    expect(finding.message).not.toContain('BTC Demo');
    expect(finding.message).not.toContain('CLB Cờ Tướng');
    expect(finding.message).not.toContain('merchant-that-123456');
  });

  it('mọi thứ ổn → một dòng "Môi trường dev ổn", thoát 0', () => {
    const findings = collectFindings(input());
    expect(findings).toEqual([]);
    expect(report(findings)).toEqual({ lines: ['[dev:check] Môi trường dev ổn.'], exitCode: 0 });
  });

  it('chỉ có cảnh báo → in cảnh báo rồi thoát 0; có lỗi → thoát 1', () => {
    const warning: Finding = { level: 'warning', message: 'w' };
    const error: Finding = { level: 'error', message: 'e' };
    expect(report([warning])).toEqual({
      lines: ['[dev:check] Cảnh báo: w', '[dev:check] Môi trường dev ổn, kèm 1 cảnh báo ở trên.'],
      exitCode: 0,
    });
    const failed = report([warning, error]);
    expect(failed.exitCode).toBe(1);
    expect(failed.lines[0]).toBe('[dev:check] LỖI: e');
  });

  it('không message nào chứa giá trị biến', () => {
    const secrets = {
      TINGEE_SECRET_TOKEN: 'bi-mat-tingee-khong-duoc-in',
      TINGEE_CLIENT_ID: 'client-id-that-khong-duoc-in',
      GOOGLE_SHEETS_CLIENT_SECRET: 'bi-mat-google-khong-duoc-in',
      DATABASE_URL: 'postgresql://tickee_app:mat-khau-db@localhost:5432/tickee',
      BETTER_AUTH_SECRET: 'bi-mat-auth-qua-ngan',
      TICKET_QR_KEYS: 'v1:khong-phai-base64',
    };
    const envContent = [
      ...Object.entries(secrets).map(([name, value]) => `${name}=${value}`),
      'TINGEE_BASE_URL=https://user:mat-khau-url@open-api.tingee.vn/duong?token=token-trong-url',
      'TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true',
      'NODE_ENV=development',
    ].join('\n');
    const env = Object.fromEntries(envContent.split('\n').map((line) => line.split(/=(.*)/s).slice(0, 2)));
    const config = (['api', 'worker'] as const).map((role) => {
      try {
        loadConfig({ ...env, APP_ROLE: role });
        return { role, issues: [] };
      } catch (err) {
        if (!(err instanceof ConfigError)) throw err;
        return { role, issues: err.issues };
      }
    });
    expect(config.every((c) => c.issues.length > 0)).toBe(true);

    const findings = collectFindings({
      envContent,
      exampleContent: EXAMPLE,
      config,
      tingee: { baseUrl: env.TINGEE_BASE_URL, allowReal: env.TINGEE_ALLOW_REAL_IN_DEVELOPMENT },
      db: {
        ...CLEAN_DB,
        applied: [...applied(JOURNAL[0]!), { id: 9, hash: 'hash-la', createdAt: 9000 }],
        credentials: [{ organizationName: 'test', clientId: secrets.TINGEE_CLIENT_ID }],
      },
    });
    expect(findings.map((f) => f.level)).toContain('error');
    const text = report(findings).lines.join('\n');
    expect(text).toContain('open-api.tingee.vn');
    for (const value of [...Object.values(secrets), 'mat-khau-url', 'token-trong-url', 'mat-khau-db', 'hash-la']) {
      expect(text).not.toContain(value);
    }
  });
});

describe('DEMO_CLIENT_IDS', () => {
  it('khớp client ID của DEMO_MERCHANTS (Tingee fake, pnpm db:seed)', () => {
    expect(DEMO_CLIENT_IDS).toEqual(DEMO_MERCHANTS.map((merchant) => merchant.clientId));
  });
});
