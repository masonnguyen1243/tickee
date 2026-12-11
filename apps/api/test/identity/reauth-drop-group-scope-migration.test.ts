import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationDatabaseUrl } from '../helpers.js';
import { createHarness, signUp, type Harness } from './harness.js';

/*
 * Migration `0064_reauth_drop_group_scope.sql` (11/12/2026: Mason bỏ xác nhận lại ở thao tác Tài khoản Thành viên). DB test
 * đã ở sau migration; trong MỘT transaction của role `tickee_migrator`, dựng lại trạng thái trước 0064 (cột `scope` và CHECK
 * `reauth_grants_scope_check` của 0061) kèm một grant nhóm và một grant dùng một lần, chạy lại MỌI lệnh của file, kiểm,
 * rồi ROLLBACK. Kèm kiểm `information_schema` của DB thật sau migration.
 */

const MIGRATION_0064 = fileURLToPath(new URL('../../drizzle/0064_reauth_drop_group_scope.sql', import.meta.url));

/** Các lệnh của file migration theo thứ tự, đã bỏ dòng comment. */
function statementsOf(file: string): string[] {
  return readFileSync(file, 'utf8')
    .split('--> statement-breakpoint')
    .map((chunk) =>
      chunk
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter((statement) => statement.length > 0);
}

let h: Harness;
let migrator: pg.Pool;

beforeAll(async () => {
  h = await createHarness();
  migrator = new pg.Pool({ connectionString: migrationDatabaseUrl(), max: 1 });
});
afterAll(async () => {
  await migrator.end();
  await h.close();
});

const scopeColumn = async (client: pg.PoolClient | pg.Pool): Promise<number> =>
  (
    await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.columns
       WHERE table_name = 'reauth_grants' AND column_name = 'scope'`,
    )
  ).rows[0]!.n;

const scopeCheck = async (client: pg.PoolClient | pg.Pool): Promise<number> =>
  (
    await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_constraint WHERE conname = 'reauth_grants_scope_check'`,
    )
  ).rows[0]!.n;

describe('migration 0064: bỏ grant nhóm `member_accounts`', () => {
  it('xóa grant có scope, giữ grant scope NULL, rồi gỡ CHECK và cột `scope`', async () => {
    const user = await signUp(h);
    const client = await migrator.connect();
    try {
      await client.query('BEGIN');
      // Trạng thái trước 0064 (như 0061).
      await client.query(`ALTER TABLE reauth_grants ADD COLUMN scope text`);
      await client.query(
        `ALTER TABLE reauth_grants ADD CONSTRAINT reauth_grants_scope_check CHECK (scope IS NULL OR scope IN ('member_accounts'))`,
      );
      const { rows: sessions } = await client.query<{ id: string }>(
        'SELECT id FROM sessions WHERE user_id = $1 LIMIT 1',
        [user.userId],
      );
      const sessionId = sessions[0]!.id;
      const insert = (hash: string, scope: string | null) =>
        client.query<{ id: string }>(
          `INSERT INTO reauth_grants (user_id, session_id, token_hash, scope, expires_at)
           VALUES ($1, $2, $3, $4, now() + interval '5 minutes') RETURNING id`,
          [user.userId, sessionId, hash, scope],
        );
      const group = (await insert(`group-${user.userId}`, 'member_accounts')).rows[0]!.id;
      const once = (await insert(`once-${user.userId}`, null)).rows[0]!.id;

      const statements = statementsOf(MIGRATION_0064);
      expect(statements[0]).toMatch(/^DELETE FROM "reauth_grants" WHERE "scope" IS NOT NULL/);
      for (const statement of statements) await client.query(statement);

      const { rows } = await client.query<{ id: string; used_at: Date | null }>(
        'SELECT id, used_at FROM reauth_grants WHERE id = ANY($1::uuid[])',
        [[group, once]],
      );
      expect(rows).toEqual([{ id: once, used_at: null }]);
      expect(await scopeColumn(client)).toBe(0);
      expect(await scopeCheck(client)).toBe(0);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('DB thật sau migration không có cột `scope` hay CHECK của nó', async () => {
    expect(await scopeColumn(h.db.pool)).toBe(0);
    expect(await scopeCheck(h.db.pool)).toBe(0);
  });
});
