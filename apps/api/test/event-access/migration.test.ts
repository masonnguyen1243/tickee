import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationDatabaseUrl } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { createOrg } from '../organizer/org-fixtures.js';

/*
 * Story 10.5-c: migration `0059_drop_legacy_access.sql` (nhịp hai của migration hai nhịp): xóa bảng `checkers` và
 * `organization_invitations`, CHECK `members_role_check` chỉ còn `owner`. DB test đã ở sau migration, nên ngoài việc kiểm
 * trạng thái hiện có, test dựng lại trạng thái trước 0059 trong MỘT transaction của role `tickee_migrator` (hai bảng cũ
 * dạng tối thiểu, CHECK còn nhận `admin`), chạy đúng các lệnh đọc từ file, kiểm, rồi ROLLBACK: không để lại gì.
 * Test của phần dữ liệu 0056 (chép `checkers` sang `event_members`) đã bỏ cùng story: bảng nguồn không còn.
 */

const MIGRATION = fileURLToPath(new URL('../../drizzle/0059_drop_legacy_access.sql', import.meta.url));

/** Các lệnh của file migration theo thứ tự, đã bỏ dòng comment. */
function statements(): string[] {
  return readFileSync(MIGRATION, 'utf8')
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

const tableExists = async (client: pg.PoolClient | pg.Pool, name: string): Promise<boolean> =>
  (await client.query<{ found: boolean }>(`SELECT to_regclass($1) IS NOT NULL AS found`, [`public.${name}`])).rows[0]!
    .found;

const roleCheckOf = async (client: pg.PoolClient | pg.Pool): Promise<string> =>
  (
    await client.query<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
       WHERE conname = 'members_role_check' AND conrelid = 'public.members'::regclass`,
    )
  ).rows[0]!.def;

const indexDefOf = async (client: pg.PoolClient | pg.Pool): Promise<string | undefined> =>
  (
    await client.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'event_members_organization_id_event_id_idx'`,
    )
  ).rows[0]?.indexdef;

describe('migration 0059: dọn mô hình cũ', () => {
  it('file migration: xóa đúng hai bảng cũ, thay CHECK vai, thêm index theo BTC của event_members; đầu file nêu điều kiện triển khai; không lệnh dữ liệu nào', () => {
    expect(statements()).toEqual([
      'DROP TABLE "checkers";',
      'DROP TABLE "organization_invitations";',
      'ALTER TABLE "members" DROP CONSTRAINT "members_role_check";',
      `ALTER TABLE "members" ADD CONSTRAINT "members_role_check" CHECK ("members"."role" = 'owner');`,
      // Index cho bảng "ai đang ở Sự kiện nào" của BTC (đọc `event_members` theo BTC rồi theo Sự kiện).
      'CREATE INDEX "event_members_organization_id_event_id_idx" ON "event_members" USING btree ("organization_id","event_id");',
    ]);
    const header = readFileSync(MIGRATION, 'utf8').split('\n').filter((line) => line.startsWith('--')).join('\n');
    expect(header).toMatch(/ĐIỀU KIỆN TRIỂN KHAI: dừng mọi bản api và worker cũ/);
  });

  it('DB đã áp 0059: không còn bảng checkers, organization_invitations; members vai admin bị CHECK từ chối, vai owner vẫn ghi được', async () => {
    expect(await tableExists(h.db.pool, 'checkers')).toBe(false);
    expect(await tableExists(h.db.pool, 'organization_invitations')).toBe(false);
    expect(await roleCheckOf(h.db.pool)).not.toMatch(/admin/);
    expect(await indexDefOf(h.db.pool)).toMatch(/\(organization_id, event_id\)/);

    const owner = await signUp(h);
    const other = await signUp(h);
    // Vai owner: BTC mới có đúng một dòng owner.
    const org = await createOrg(h, owner, { name: 'BTC sau 0059' });
    expect(
      (await h.db.pool.query('SELECT user_id, role FROM members WHERE organization_id = $1', [org.id])).rows,
    ).toEqual([{ user_id: owner.userId, role: 'owner' }]);
    await expect(
      migrator.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'admin')`, [
        org.id,
        other.userId,
      ]),
    ).rejects.toMatchObject({ code: '23514', constraint: 'members_role_check' });
    expect((await h.db.pool.query(`SELECT count(*)::int AS n FROM members WHERE role <> 'owner'`)).rows).toEqual([
      { n: 0 },
    ]);
  });

  it('chạy các lệnh của 0059 trên trạng thái trước đó (0058): hai bảng biến mất, CHECK siết lại, dòng owner giữ nguyên', async () => {
    const owner = await signUp(h);
    const other = await signUp(h);
    const org = await createOrg(h, owner, { name: 'BTC trước 0059' });
    const otherOrg = await createOrg(h, other, { name: 'BTC khác trước 0059' });

    const client = await migrator.connect();
    try {
      await client.query('BEGIN');
      // Trạng thái trước 0059: hai bảng cũ còn (dạng tối thiểu, có dữ liệu sót) và CHECK còn nhận `admin`.
      await client.query('CREATE TABLE "checkers" ("id" uuid PRIMARY KEY DEFAULT uuidv7(), "user_id" uuid NOT NULL)');
      await client.query(
        'CREATE TABLE "organization_invitations" ("id" uuid PRIMARY KEY DEFAULT uuidv7(), "email" text NOT NULL)',
      );
      await client.query('INSERT INTO "checkers" ("user_id") VALUES ($1)', [other.userId]);
      await client.query(`INSERT INTO "organization_invitations" ("email") VALUES ('cu@vidu.vn')`);
      await client.query('ALTER TABLE "members" DROP CONSTRAINT "members_role_check"');
      await client.query(
        `ALTER TABLE "members" ADD CONSTRAINT "members_role_check" CHECK ("members"."role" IN ('owner', 'admin'))`,
      );
      await client.query('DROP INDEX "event_members_organization_id_event_id_idx"');
      // Trước 0059 DB còn nhận vai admin (savepoint: dòng thử không ở lại).
      await client.query('SAVEPOINT truoc');
      await client.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'admin')`, [
        org.id,
        other.userId,
      ]);
      await client.query('ROLLBACK TO SAVEPOINT truoc');

      for (const statement of statements()) await client.query(statement);

      expect(await tableExists(client, 'checkers')).toBe(false);
      expect(await tableExists(client, 'organization_invitations')).toBe(false);
      expect(await roleCheckOf(client)).not.toMatch(/admin/);
      expect(await indexDefOf(client)).toMatch(/\(organization_id, event_id\)/);
      await client.query('SAVEPOINT sau');
      await expect(
        client.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'admin')`, [
          org.id,
          other.userId,
        ]),
      ).rejects.toMatchObject({ code: '23514', constraint: 'members_role_check' });
      await client.query('ROLLBACK TO SAVEPOINT sau');
      // Vai owner vẫn ghi được qua CHECK mới (đổi Owner của BTC khác: xóa dòng cũ rồi chèn dòng mới).
      await client.query('DELETE FROM members WHERE organization_id = $1', [otherOrg.id]);
      await client.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [
        otherOrg.id,
        owner.userId,
      ]);
      expect((await client.query('SELECT user_id, role FROM members WHERE organization_id = $1', [org.id])).rows).toEqual(
        [{ user_id: owner.userId, role: 'owner' }],
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
