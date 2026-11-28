import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { ConfigError, loadConfig } from '../../src/platform/config/index.js';
import {
  collectFindings,
  report,
  type AppliedMigration,
  type CurrentCredential,
  type DbSnapshot,
  type Finding,
  type JournalMigration,
  type RoleIssues,
} from './check.js';

/*
 * Phần IO của `pnpm dev:check` (E6-7; điểm vào ở `main.ts`): đọc `.env` và `.env.example` ở gốc repo (không dùng
 * `--env-file`: biến đã có trong shell được ưu tiên, như `node --env-file`), gọi `loadConfig` cho vai api và worker, đọc
 * journal Drizzle và hash file SQL, truy vấn `drizzle.__drizzle_migrations` và `tingee_credentials` bằng
 * `MIGRATION_DATABASE_URL`. Phân loại ở `check.ts`. Có lỗi → mã thoát 1 (`pnpm dev` dừng). Không in giá trị biến hay chuỗi
 * kết nối; không gọi Google hay Tingee; không ghi gì vào DB. Đường dẫn và env truyền vào để test chạy được (`run.test.ts`).
 */

export interface DevCheckOptions {
  /** Gốc repo: nơi có `.env` và `.env.example`. */
  repoRoot: string;
  /** `apps/api/drizzle` (journal và file SQL). */
  drizzleDir: string;
  /** Env của tiến trình (thắng biến của `.env`, như `node --env-file`). */
  processEnv: Record<string, string | undefined>;
  out: (line: string) => void;
}

function errorCode(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : err instanceof Error ? err.name : 'không rõ';
}

/** Host và cổng của chuỗi kết nối (không user, mật khẩu hay tên DB); `null` khi không phải URL. */
function hostOf(connectionString: string): string | null {
  try {
    const url = new URL(connectionString);
    return `${url.hostname}:${url.port || '5432'}`;
  } catch {
    return null;
  }
}

/** Journal hay file SQL của Drizzle không đọc được: nêu file và lý do (không stack trace). */
class JournalError extends Error {
  constructor(
    readonly file: string,
    readonly reason: string,
  ) {
    super(`${file}: ${reason}`);
  }
}

function readJournal(drizzleDir: string): JournalMigration[] {
  const read = (file: string): string => {
    try {
      return readFileSync(file).toString();
    } catch (err) {
      throw new JournalError(file, errorCode(err) === 'ENOENT' ? 'không có file' : `không đọc được (${errorCode(err)})`);
    }
  };
  const journalPath = join(drizzleDir, 'meta', '_journal.json');
  const raw = read(journalPath);
  let entries: unknown;
  try {
    entries = (JSON.parse(raw) as { entries?: unknown } | null)?.entries;
  } catch {
    throw new JournalError(journalPath, 'không phải JSON hợp lệ');
  }
  const valid = (entry: unknown): entry is { tag: string; when: number } =>
    typeof (entry as { tag?: unknown } | null)?.tag === 'string' &&
    typeof (entry as { when?: unknown } | null)?.when === 'number';
  if (!Array.isArray(entries) || !entries.every(valid)) {
    throw new JournalError(journalPath, 'sai dạng (cần `entries` gồm `tag` và `when`)');
  }
  // Như `readMigrationFiles` của drizzle-orm: sha256 (hex) của nội dung file đọc dạng chuỗi.
  return entries.map(({ tag, when }) => ({
    tag,
    when,
    hash: createHash('sha256').update(read(join(drizzleDir, `${tag}.sql`))).digest('hex'),
  }));
}

/** Bảng chưa có (DB chưa migrate lần nào) → coi như rỗng. */
async function rowsOrEmpty<T extends pg.QueryResultRow>(client: pg.Client, sql: string): Promise<T[]> {
  try {
    return (await client.query<T>(sql)).rows;
  } catch (err) {
    if (['42P01', '3F000'].includes(errorCode(err))) return [];
    throw err;
  }
}

export async function readDb(
  connectionString: string,
  drizzleDir: string,
): Promise<{ snapshot: DbSnapshot } | { problem: Finding }> {
  // Journal đọc trước và ngoài khối DB: file hỏng không bị báo thành lỗi DB.
  let journal: JournalMigration[];
  try {
    journal = readJournal(drizzleDir);
  } catch (err) {
    if (!(err instanceof JournalError)) throw err;
    return {
      problem: {
        level: 'error',
        message: `Không đọc được migration Drizzle: ${err.file} (${err.reason}). Lấy lại file từ git rồi chạy lại.`,
      },
    };
  }

  let client: pg.Client;
  try {
    // Tạo client trong `try`: chuỗi kết nối sai dạng thì `pg` ném ngay ở đây.
    client = new pg.Client({ connectionString, connectionTimeoutMillis: 3_000, application_name: 'tickee-dev-check' });
    await client.connect();
  } catch (err) {
    const code = errorCode(err);
    const host = hostOf(connectionString);
    return {
      problem: {
        level: 'error',
        message:
          host === null
            ? `MIGRATION_DATABASE_URL không phải URL hợp lệ (${code}): sửa theo dạng trong .env.example.`
            : `Không kết nối được DB của MIGRATION_DATABASE_URL ở ${host} (${code}). ` +
              (code === 'ECONNREFUSED' || code === 'ETIMEDOUT'
                ? 'Postgres chưa chạy: `docker compose up -d --wait`.'
                : 'Kiểm Postgres (`docker compose up -d --wait`) và user/DB trong MIGRATION_DATABASE_URL như .env.example.'),
      },
    };
  }
  try {
    const applied = await rowsOrEmpty<{ id: number; hash: string; created_at: string | null }>(
      client,
      'SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id',
    );
    const credentials = await rowsOrEmpty<{ organization_name: string; client_id: string }>(
      client,
      `SELECT o.name AS organization_name, c.client_id
         FROM tingee_credentials c JOIN organizations o ON o.id = c.organization_id
        WHERE c.retired_at IS NULL
        ORDER BY o.name`,
    );
    return {
      snapshot: {
        journal,
        applied: applied.map(
          (row): AppliedMigration => ({
            id: row.id,
            hash: row.hash,
            createdAt: row.created_at === null ? null : Number(row.created_at),
          }),
        ),
        credentials: credentials.map(
          (row): CurrentCredential => ({ organizationName: row.organization_name, clientId: row.client_id }),
        ),
      },
    };
  } catch (err) {
    return { problem: { level: 'error', message: `Không đọc được DB (${errorCode(err)}).` } };
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Chạy mọi kiểm tra, in qua `out`, trả mã thoát (1 khi có lỗi). */
export async function runDevCheck({ repoRoot, drizzleDir, processEnv, out }: DevCheckOptions): Promise<number> {
  const envPath = join(repoRoot, '.env');
  if (!existsSync(envPath)) {
    out('[dev:check] LỖI: Không có .env ở gốc repo: `cp .env.example .env` rồi chạy lại.');
    return 1;
  }
  const envContent = readFileSync(envPath, 'utf8');
  const exampleContent = readFileSync(join(repoRoot, '.env.example'), 'utf8');

  // Như `node --env-file`: biến đã có trong shell thắng biến của `.env`.
  const fileEnv = parseEnv(envContent);
  const env: Record<string, string | undefined> = { ...fileEnv, ...processEnv };
  if (env.NODE_ENV === 'production') {
    out('[dev:check] LỖI: NODE_ENV=production: dev:check chỉ dùng cho dev local, không kiểm gì.');
    return 1;
  }

  const config: RoleIssues[] = [];
  for (const role of ['api', 'worker'] as const) {
    try {
      loadConfig({ ...env, APP_ROLE: role });
      config.push({ role, issues: [] });
    } catch (err) {
      if (!(err instanceof ConfigError)) throw err;
      config.push({ role, issues: err.issues });
    }
  }

  const extra: Finding[] = [];
  let db: DbSnapshot | null = null;
  const connectionString = env.MIGRATION_DATABASE_URL;
  if (!connectionString) {
    extra.push({ level: 'error', message: 'MIGRATION_DATABASE_URL trống: không kiểm được migration và key Tingee trong DB.' });
  } else {
    const result = await readDb(connectionString, drizzleDir);
    if ('problem' in result) extra.push(result.problem);
    else db = result.snapshot;
  }

  const { lines, exitCode } = report([
    ...collectFindings({
      envContent,
      exampleContent,
      config,
      tingee: { baseUrl: env.TINGEE_BASE_URL, allowReal: env.TINGEE_ALLOW_REAL_IN_DEVELOPMENT },
      db,
    }),
    ...extra,
  ]);
  for (const line of lines) out(line);
  return exitCode;
}
