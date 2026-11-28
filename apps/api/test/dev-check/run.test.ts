import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { migrationDatabaseUrl } from '../helpers.js';
import { migrationFindings } from './check.js';
import { readDb, runDevCheck } from './run.js';

/*
 * Phần IO của `dev:check` (E6-7): hai dòng IO của I/O Matrix (không có `.env`, DB không tới được), `readDb` trên DB
 * `tickee_test` đã migrate (global setup), thứ tự ưu tiên env và lỗi đọc journal. Phân loại ở `check.test.ts`.
 */

const DRIZZLE_DIR = join(import.meta.dirname, '../../drizzle');
/** Cổng 1 trên loopback: không ai nghe, kết nối bị từ chối ngay. */
const DEAD_DB_URL = 'postgresql://ai-do:mat-khau-bi-mat@127.0.0.1:1/ten_db_bi_mat';

describe('dev:check: phần IO theo I/O Matrix', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const tempDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'dev-check-'));
    dirs.push(dir);
    return dir;
  };

  /** Gốc repo tạm có `.env` (và `.env.example` cùng tên biến); chạy `runDevCheck`, trả mã thoát và các dòng in ra. */
  async function run(envLines: string[], processEnv: Record<string, string | undefined> = {}) {
    const repoRoot = tempDir();
    writeFileSync(join(repoRoot, '.env'), `${envLines.join('\n')}\n`);
    writeFileSync(join(repoRoot, '.env.example'), `${envLines.join('\n')}\n`);
    const lines: string[] = [];
    const exitCode = await runDevCheck({ repoRoot, drizzleDir: DRIZZLE_DIR, processEnv, out: (line) => lines.push(line) });
    return { exitCode, lines };
  }

  it('không có .env → lỗi gợi ý cp .env.example .env, thoát 1', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'dev-check-'));
    dirs.push(repoRoot);
    const lines: string[] = [];
    const exitCode = await runDevCheck({ repoRoot, drizzleDir: DRIZZLE_DIR, processEnv: {}, out: (line) => lines.push(line) });
    expect(exitCode).toBe(1);
    expect(lines).toEqual([expect.stringContaining('`cp .env.example .env`')]);
  });

  it('DB không tới được → lỗi gợi ý docker compose up, chỉ nêu host:cổng (không user, mật khẩu, tên DB)', async () => {
    const result = await readDb(DEAD_DB_URL, DRIZZLE_DIR);
    expect('problem' in result).toBe(true);
    if (!('problem' in result)) return;
    expect(result.problem.level).toBe('error');
    expect(result.problem.message).toContain('127.0.0.1:1');
    expect(result.problem.message).toContain('`docker compose up -d --wait`');
    expect(result.problem.message).not.toMatch(/ai-do|mat-khau-bi-mat|ten_db_bi_mat/);
  });

  it('readDb trên tickee_test đã migrate: hash của mọi entry journal đều đã áp, không lỗi, không "chưa áp"', async () => {
    const result = await readDb(migrationDatabaseUrl(), DRIZZLE_DIR);
    if ('problem' in result) throw new Error(result.problem.message);
    const { journal, applied } = result.snapshot;
    expect(journal.length).toBeGreaterThan(0);
    const appliedHashes = new Set(applied.map((row) => row.hash));
    for (const entry of journal) expect(appliedHashes.has(entry.hash), entry.tag).toBe(true);
    const findings = migrationFindings(journal, applied);
    expect(findings.filter((f) => f.level === 'error')).toEqual([]);
    expect(findings.filter((f) => f.message.includes('chưa áp'))).toEqual([]);
  });

  it('runDevCheck: DB của MIGRATION_DATABASE_URL không tới được → thoát 1, gợi ý docker compose up', async () => {
    const { exitCode, lines } = await run(['NODE_ENV=development', `MIGRATION_DATABASE_URL=${DEAD_DB_URL}`]);
    expect(exitCode).toBe(1);
    expect(lines.some((line) => line.includes('`docker compose up -d --wait`'))).toBe(true);
    expect(lines.join('\n')).not.toMatch(/ai-do|mat-khau-bi-mat|ten_db_bi_mat/);
  });

  it('runDevCheck: NODE_ENV=production trong shell (thắng .env) → từ chối chạy, thoát 1', async () => {
    const { exitCode, lines } = await run(['NODE_ENV=development', `MIGRATION_DATABASE_URL=${DEAD_DB_URL}`], {
      NODE_ENV: 'production',
    });
    expect(exitCode).toBe(1);
    expect(lines).toEqual([expect.stringContaining('NODE_ENV=production')]);
  });

  it('runDevCheck: MIGRATION_DATABASE_URL của shell thắng giá trị hỏng trong .env → không có lỗi kết nối DB', async () => {
    const { lines } = await run(['NODE_ENV=development', `MIGRATION_DATABASE_URL=${DEAD_DB_URL}`], {
      MIGRATION_DATABASE_URL: migrationDatabaseUrl(),
    });
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((line) => line.includes('Không kết nối được DB'))).toEqual([]);
  });

  it('journal Drizzle hỏng hay thiếu file SQL → lỗi nêu file, không phải lỗi DB', async () => {
    const drizzleDir = tempDir();
    mkdirSync(join(drizzleDir, 'meta'));
    writeFileSync(join(drizzleDir, 'meta', '_journal.json'), '{ "entries": [ hỏng');
    const broken = await readDb(migrationDatabaseUrl(), drizzleDir);
    if (!('problem' in broken)) throw new Error('journal hỏng mà không báo lỗi');
    expect(broken.problem.level).toBe('error');
    expect(broken.problem.message).toContain(join(drizzleDir, 'meta', '_journal.json'));
    expect(broken.problem.message).toContain('không phải JSON hợp lệ');
    expect(broken.problem.message).not.toContain('Không đọc được DB');

    writeFileSync(join(drizzleDir, 'meta', '_journal.json'), JSON.stringify({ entries: [{ tag: '0000_mat', when: 1 }] }));
    const missing = await readDb(migrationDatabaseUrl(), drizzleDir);
    if (!('problem' in missing)) throw new Error('thiếu file SQL mà không báo lỗi');
    expect(missing.problem.message).toContain(join(drizzleDir, '0000_mat.sql'));
    expect(missing.problem.message).toContain('không có file');
  });

  it('MIGRATION_DATABASE_URL sai dạng → lỗi kết nối, không ném; không lộ URL, user, mật khẩu hay tên DB', async () => {
    const url = 'postgresql://ai-do:mat-khau-bi-mat@[127.0.0.1/ten_db_bi_mat';
    const result = await readDb(url, DRIZZLE_DIR);
    if (!('problem' in result)) throw new Error('URL sai dạng mà không báo lỗi');
    expect(result.problem.level).toBe('error');
    expect(result.problem.message).toContain('MIGRATION_DATABASE_URL không phải URL hợp lệ');
    expect(result.problem.message).not.toMatch(/ai-do|mat-khau-bi-mat|ten_db_bi_mat|postgresql:/);
  });
});
