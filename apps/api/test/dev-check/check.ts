import { parseEnv } from 'node:util';
import { isLocalHost, type ConfigIssue } from '../../src/platform/config/index.js';

/*
 * Phần thuần của `pnpm dev:check` (E6-7): nhận nội dung, tên biến, issue và dòng DB đã đọc sẵn (IO ở `run.ts`), trả danh
 * sách `{level, message}`. Không đọc file hay DB. Message chỉ nêu tên biến, host, tag migration, tên BTC và số đếm: không
 * bao giờ chứa giá trị biến env, Secret Token, refresh token hay chuỗi kết nối.
 */

export type Level = 'error' | 'warning';

export interface Finding {
  level: Level;
  message: string;
}

/**
 * Client ID của merchant demo của Tingee fake (`DEMO_MERCHANTS` trong `tingee-fake/demo-merchants.ts`). Chép ra đây để
 * `dev:check` chạy được trước khi `@tickee/contracts` được build (`demo-merchants.ts` import contracts); `check.test.ts`
 * giữ hai danh sách khớp nhau.
 */
export const DEMO_CLIENT_IDS: readonly string[] = ['demo-btc-co-tai-khoan', 'demo-btc-chua-lien-ket'];

const README_ENV_TRAPS = 'README › "Hai bẫy của `.env` local"';
const README_DEV_CHECK = 'README › "Kiểm môi trường (`pnpm dev:check`)"';

/** Tên biến của một file env (như `node --env-file`: bỏ dòng comment và dòng trống). */
export function envNames(content: string): string[] {
  return Object.keys(parseEnv(content));
}

/** `.env` so với `.env.example`: thiếu tên → lỗi, thừa tên → cảnh báo. */
export function compareEnvNames(envContent: string, exampleContent: string): Finding[] {
  const env = new Set(envNames(envContent));
  const example = new Set(envNames(exampleContent));
  const missing = [...example].filter((name) => !env.has(name));
  const extra = [...env].filter((name) => !example.has(name));
  const findings: Finding[] = [];
  if (missing.length > 0) {
    findings.push({
      level: 'error',
      message:
        `.env thiếu ${missing.length} biến có trong .env.example: ${missing.join(', ')}. ` +
        'Chép các dòng đó (kèm comment) từ .env.example vào .env.',
    });
  }
  if (extra.length > 0) {
    findings.push({
      level: 'warning',
      message:
        `.env có ${extra.length} biến không có trong .env.example: ${extra.join(', ')}. ` +
        'Biến cũ hay gõ sai thì chuyển dòng đó thành comment.',
    });
  }
  return findings;
}

export interface RoleIssues {
  role: 'api' | 'worker';
  issues: readonly ConfigIssue[];
}

/** `ConfigError` của `loadConfig` theo vai: chỉ tên biến và lý do (lý do của `loadConfig` không chứa giá trị). */
export function configFindings(roles: readonly RoleIssues[]): Finding[] {
  return roles
    .filter(({ issues }) => issues.length > 0)
    .map(({ role, issues }) => ({
      level: 'error' as const,
      message:
        `Vai ${role} không khởi động được với .env này (${issues.length} biến):\n` +
        issues.map((issue) => `  - ${issue.variable}: ${issue.reason}`).join('\n'),
    }));
}

/** Cờ bật theo cách `z.stringbool()` của config hiểu (`true`, `1`, `yes`, `on`, `y`, `enabled`). */
function flagOn(value: string | undefined): boolean {
  return ['true', '1', 'yes', 'on', 'y', 'enabled'].includes((value ?? '').trim().toLowerCase());
}

export type TingeeTarget =
  | { kind: 'local' }
  /** Host không phải local, có cờ `TINGEE_ALLOW_REAL_IN_DEVELOPMENT`: api gọi Tingee thật. */
  | { kind: 'real-allowed'; host: string }
  /** Host không phải local, không cờ: `loadConfig` của api/worker đã báo lỗi (ở `development`). */
  | { kind: 'real-blocked'; host: string }
  /** Thiếu hay không phải URL: `loadConfig` đã báo. */
  | { kind: 'invalid' };

export function classifyTingee(baseUrl: string | undefined, allowReal: string | undefined): TingeeTarget {
  let host: string;
  try {
    host = new URL(baseUrl ?? '').hostname;
  } catch {
    return { kind: 'invalid' };
  }
  if (host === '') return { kind: 'invalid' };
  if (isLocalHost(host)) return { kind: 'local' };
  return flagOn(allowReal) ? { kind: 'real-allowed', host } : { kind: 'real-blocked', host };
}

export function tingeeFindings(target: TingeeTarget): Finding[] {
  if (target.kind !== 'real-allowed') return [];
  return [
    {
      level: 'warning',
      message:
        `TINGEE_BASE_URL trỏ Tingee thật (host ${target.host}) và TINGEE_ALLOW_REAL_IN_DEVELOPMENT đang bật: api gọi ` +
        'Tingee thật, key demo không dùng được. Xong UAT thì bỏ cờ và trả TINGEE_BASE_URL về http://localhost:4010 ' +
        `(${README_ENV_TRAPS}).`,
    },
  ];
}

/** Một entry của `drizzle/meta/_journal.json` kèm sha256 của `drizzle/<tag>.sql` (như migrator của Drizzle). */
export interface JournalMigration {
  tag: string;
  when: number;
  hash: string;
}

/** Một dòng của `drizzle.__drizzle_migrations`. */
export interface AppliedMigration {
  id: number;
  hash: string;
  createdAt: number | null;
}

/**
 * Migration của journal chưa áp (hash chưa có trong DB): `when` mới hơn mọi `created_at` → `pnpm dev` sẽ áp (cảnh báo);
 * không mới hơn → Drizzle chỉ áp entry có `when` > max `created_at` nên bỏ qua âm thầm (lỗi). Entry chưa áp mà có dòng DB
 * lạ cùng thời điểm (`when` = `created_at`, hash khác) → file migration bị sửa sau khi áp (lỗi riêng; entry và dòng đó
 * không tính vào hai loại kia). Dòng DB lạ còn lại → DB đã chạy migration của nhánh khác (cảnh báo).
 */
export function migrationFindings(journal: readonly JournalMigration[], applied: readonly AppliedMigration[]): Finding[] {
  const appliedHashes = new Set(applied.map((row) => row.hash));
  const journalHashes = new Set(journal.map((entry) => entry.hash));
  const lastApplied = Math.max(-Infinity, ...applied.map((row) => row.createdAt ?? -Infinity));
  const notApplied = journal.filter((entry) => !appliedHashes.has(entry.hash));
  const strangers = applied.filter((row) => !journalHashes.has(row.hash));
  const strangerTimes = new Set(strangers.map((row) => row.createdAt));
  const edited = notApplied.filter((entry) => strangerTimes.has(entry.when));
  const editedTimes = new Set<number | null>(edited.map((entry) => entry.when));
  const rest = notApplied.filter((entry) => !edited.includes(entry));
  const pending = rest.filter((entry) => entry.when > lastApplied);
  const skipped = rest.filter((entry) => entry.when <= lastApplied);
  const unknown = strangers.filter((row) => !editedTimes.has(row.createdAt));
  const tags = (entries: readonly JournalMigration[]) => entries.map((entry) => entry.tag).join(', ');

  const findings: Finding[] = [];
  if (skipped.length > 0) {
    findings.push({
      level: 'error',
      message:
        `Drizzle sẽ bỏ qua âm thầm ${skipped.length} migration chưa áp: ${tags(skipped)}. DB đã chạy một migration mới ` +
        'hơn chúng (thường là migration của nhánh khác), mà Drizzle chỉ áp migration mới hơn migration cuối DB đã chạy, ' +
        `nên khởi động lại hay \`db:migrate\` không bao giờ áp chúng. Sửa: dựng lại DB local (${README_DEV_CHECK}).`,
    });
  }
  if (edited.length > 0) {
    findings.push({
      level: 'error',
      message:
        `${edited.length} file migration đã sửa sau khi áp vào DB: ${tags(edited)}. Drizzle không chạy lại migration đã ` +
        `áp, nên schema DB không theo nội dung mới của file. Sửa: dựng lại DB local (${README_DEV_CHECK}).`,
    });
  }
  if (pending.length > 0) {
    findings.push({
      level: 'warning',
      message:
        `DB chưa áp ${pending.length} migration: ${tags(pending)}. \`pnpm dev\` tự áp khi khởi động (hoặc ` +
        '`pnpm --filter @tickee/api db:migrate`); `pnpm dev` đang chạy thì khởi động lại.',
    });
  }
  if (unknown.length > 0) {
    findings.push({
      level: 'warning',
      message:
        `drizzle.__drizzle_migrations có ${unknown.length} dòng không khớp migration nào của nhánh này ` +
        `(id ${unknown.map((row) => row.id).join(', ')}): DB đã chạy migration của nhánh khác. Schema DB có thể lệch ` +
        `code; lệch thật thì dựng lại DB local (${README_DEV_CHECK}).`,
    });
  }
  return findings;
}

/** Credential Tingee hiện hành (`retired_at IS NULL`) kèm tên BTC. */
export interface CurrentCredential {
  organizationName: string;
  clientId: string;
}

/** Key không thuộc merchant demo còn hiện hành: nêu tên BTC, không nêu `client_id`. */
export function credentialFindings(
  credentials: readonly CurrentCredential[],
  demoClientIds: readonly string[] = DEMO_CLIENT_IDS,
): Finding[] {
  const names = [
    ...new Set(credentials.filter((c) => !demoClientIds.includes(c.clientId)).map((c) => `"${c.organizationName}"`)),
  ];
  if (names.length === 0) return [];
  return [
    {
      level: 'warning',
      message:
        `${names.length} BTC trong DB còn key Tingee hiện hành không phải merchant demo: ${names.join(', ')}. Key thật ` +
        'không nên nằm ở DB local, và Tingee fake không hiểu key này (Đơn có phí báo "Chưa tạo được link thanh toán"). ' +
        'Đổi sang key merchant demo ở trang Tài khoản nhận tiền › Thay key, hoặc dùng BTC demo của `pnpm db:seed`.',
    },
  ];
}

/** Journal Drizzle và các dòng DB mà `run.ts` đọc. */
export interface DbSnapshot {
  journal: readonly JournalMigration[];
  applied: readonly AppliedMigration[];
  credentials: readonly CurrentCredential[];
}

export interface DevCheckInput {
  envContent: string;
  exampleContent: string;
  config: readonly RoleIssues[];
  tingee: { baseUrl: string | undefined; allowReal: string | undefined };
  /** `null` khi không kiểm được DB (lỗi kết nối hay journal đã thành một `Finding` riêng ở `run.ts`). */
  db: DbSnapshot | null;
}

/** Gom mọi kiểm tra theo thứ tự in: env, config, Tingee, migration, key. */
export function collectFindings(input: DevCheckInput): Finding[] {
  return [
    ...compareEnvNames(input.envContent, input.exampleContent),
    ...configFindings(input.config),
    ...tingeeFindings(classifyTingee(input.tingee.baseUrl, input.tingee.allowReal)),
    ...(input.db ? migrationFindings(input.db.journal, input.db.applied) : []),
    ...(input.db ? credentialFindings(input.db.credentials) : []),
  ];
}

/** Dòng in ra và mã thoát: có lỗi → 1; chỉ cảnh báo → in rồi 0; không gì → một dòng "Môi trường dev ổn". */
export function report(findings: readonly Finding[]): { lines: string[]; exitCode: 0 | 1 } {
  const errors = findings.filter((f) => f.level === 'error');
  const warnings = findings.filter((f) => f.level === 'warning');
  const format = (f: Finding) => `[dev:check] ${f.level === 'error' ? 'LỖI' : 'Cảnh báo'}: ${f.message}`;
  const lines = [...errors, ...warnings].map(format);
  if (errors.length > 0) {
    lines.push(
      `[dev:check] ${errors.length} lỗi, ${warnings.length} cảnh báo: sửa lỗi rồi chạy lại (\`pnpm dev:check\`). ` +
        README_DEV_CHECK,
    );
    return { lines, exitCode: 1 };
  }
  lines.push(
    warnings.length > 0 ? `[dev:check] Môi trường dev ổn, kèm ${warnings.length} cảnh báo ở trên.` : '[dev:check] Môi trường dev ổn.',
  );
  return { lines, exitCode: 0 };
}
