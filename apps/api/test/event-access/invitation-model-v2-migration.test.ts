import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationDatabaseUrl } from '../helpers.js';
import { createHarness, newEmail, signUp, type Harness } from '../identity/harness.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { createMemberAccount } from '../support/member-accounts.js';

/*
 * Story 11.5 (AD-30, AD-36): migration phiên bản 2 `0063_invitation_model_v2.sql`. DB test đã ở sau migration; trong MỘT
 * transaction của role `tickee_migrator`, dựng lại trạng thái trước 0063 (hai bảng lời mời, hai cột, CHECK, trigger
 * tương thích của 0060) kèm dòng mẫu, chạy lại MỌI lệnh của file, kiểm, rồi ROLLBACK. Kèm kiểm `information_schema` của
 * DB thật sau migration.
 */

const MIGRATION_0063 = fileURLToPath(new URL('../../drizzle/0063_invitation_model_v2.sql', import.meta.url));
const MIGRATION_0060 = fileURLToPath(new URL('../../drizzle/0060_member_accounts.sql', import.meta.url));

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

/** Một BTC trống (chưa có Owner) để gắn dòng `members` của người mẫu. */
async function createOrgRow(client: pg.PoolClient): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO organizations (name) VALUES ('BTC mẫu 0063') RETURNING id`,
  );
  return rows[0]!.id;
}

const kindOf = async (client: pg.PoolClient, userId: string): Promise<string> =>
  (await client.query<{ kind: string }>('SELECT kind FROM users WHERE id = $1', [userId])).rows[0]!.kind;

/** Trạng thái trước 0063: hai bảng lời mời, hai cột của `event_members` cùng CHECK, trigger tương thích của 0060. */
async function restorePre0063(client: pg.PoolClient): Promise<void> {
  await client.query(`ALTER TABLE event_members ADD COLUMN invited_via text NOT NULL DEFAULT 'assigned'`);
  await client.query(`ALTER TABLE event_members ALTER COLUMN invited_via DROP DEFAULT`);
  await client.query(`ALTER TABLE event_members ADD COLUMN invited_by uuid`);
  await client.query(
    `ALTER TABLE event_members ADD CONSTRAINT event_members_invited_via_check CHECK (invited_via IN ('email', 'link', 'assigned'))`,
  );
  await client.query(
    `CREATE TABLE checker_invites (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES events(id))`,
  );
  await client.query(
    `CREATE TABLE event_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES events(id))`,
  );
  // Đúng hai lệnh tạo trigger tương thích của 0060.
  for (const statement of statementsOf(MIGRATION_0060).filter((s) => s.includes('"events_cancelled_at_fill"'))) {
    await client.query(statement);
  }
}

describe('migration 0063: phiên bản 2 của Epic 11', () => {
  it('thứ tự: sửa người mua (tắt tạm users_kind_guard) trước khi xóa event_members; rồi bỏ bảng, cột, trigger', () => {
    const statements = statementsOf(MIGRATION_0063);
    const index = (pattern: RegExp) => statements.findIndex((statement) => pattern.test(statement));
    expect(index(/DISABLE TRIGGER "users_kind_guard"/)).toBe(0);
    expect(index(/SET "kind" = 'buyer_record'/)).toBe(1);
    expect(index(/ENABLE TRIGGER "users_kind_guard"/)).toBe(2);
    expect(index(/^DELETE FROM "event_members"/)).toBe(3);
    expect(index(/DROP TRIGGER "events_cancelled_at_fill"/)).toBeGreaterThan(3);
  });

  it('chỉ còn dòng của member_account; người mua sai loại thành buyer_record; Owner thật giữ nguyên; bảng, cột, trigger bị bỏ', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const eventId = await createDraftEvent(h, orgId, owner);
    const member = await createMemberAccount(h, orgId);
    // Tài khoản Tickee từng nhận lời mời email (có phiên, có mật khẩu).
    const invitee = await signUp(h);
    const client = await migrator.connect();
    try {
      await client.query('BEGIN');
      await restorePre0063(client);
      const insertUser = async (): Promise<string> =>
        (await client.query<{ id: string }>(`INSERT INTO users (name, email) VALUES ('', $1) RETURNING id`, [newEmail()]))
          .rows[0]!.id;
      // Dòng người mua do bản api cũ chèn trong lúc triển khai cuốn chiếu 0060: mang mặc định `owner_account`.
      const misTaggedBuyer = await insertUser();
      // Người nhận link soát vé cũ mà không còn gì khác: dòng `event_members` có trước 0063 → không phải người mua.
      const linkOnly = await insertUser();
      expect(await kindOf(client, misTaggedBuyer)).toBe('owner_account');
      // Giống người mua, khác đúng một điều kiện loại trừ của `isBuyerRow`: phải giữ `owner_account`.
      const withMember = await insertUser();
      await client.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [
        (await createOrgRow(client)),
        withMember,
      ]);
      const withSession = await insertUser();
      await client.query(`INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, now() + interval '1 day')`, [
        withSession,
        `tok-${withSession}`,
      ]);
      const withPhone = await insertUser();
      await client.query(`UPDATE users SET phone = $2 WHERE id = $1`, [withPhone, `09${String(Date.now()).slice(-8)}`]);
      const withName = await insertUser();
      await client.query(`UPDATE users SET name = 'Nguyễn Văn An' WHERE id = $1`, [withName]);
      const withAdmin = await insertUser();
      await client.query(`UPDATE users SET platform_admin = true WHERE id = $1`, [withAdmin]);
      const nearBuyers = { withMember, withSession, withPhone, withName, withAdmin };
      const insertRow = (userId: string, via: string) =>
        client.query(
          `INSERT INTO event_members (organization_id, event_id, user_id, permissions, status, invited_via, invited_by)
           VALUES ($1, $2, $3, '{checkin.scan,checkin.lookup}', 'active', $4, $5)`,
          [orgId, eventId, userId, via, via === 'email' ? owner.userId : null],
        );
      await insertRow(member.userId, 'assigned');
      await insertRow(invitee.userId, 'email');
      await insertRow(linkOnly, 'link');
      await client.query(`INSERT INTO checker_invites (event_id) VALUES ($1)`, [eventId]);
      await client.query(`INSERT INTO event_invitations (event_id) VALUES ($1)`, [eventId]);

      for (const statement of statementsOf(MIGRATION_0063)) await client.query(statement);

      const { rows: members } = await client.query<{ user_id: string }>(
        'SELECT user_id FROM event_members WHERE event_id = $1',
        [eventId],
      );
      expect(members.map((row) => row.user_id)).toEqual([member.userId]);
      expect(await kindOf(client, misTaggedBuyer)).toBe('buyer_record');
      expect(await kindOf(client, linkOnly)).toBe('owner_account');
      for (const [label, userId] of Object.entries(nearBuyers)) {
        expect(await kindOf(client, userId), label).toBe('owner_account');
      }
      expect(await kindOf(client, owner.userId)).toBe('owner_account');
      expect(await kindOf(client, invitee.userId)).toBe('owner_account');
      expect(await kindOf(client, member.userId)).toBe('member_account');
      // `users_kind_guard` bật lại sau lệnh sửa người mua.
      await expect(client.query(`UPDATE users SET kind = 'owner_account' WHERE id = $1`, [member.userId])).rejects.toMatchObject({
        code: '23514',
      });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});

describe('migration 0063: kết nối Google Sheets do người không phải Owner cấp (AD-23)', () => {
  it('kết nối do người không phải Owner cấp → auth_revoked (grantor_removed); do Owner cấp giữ nguyên; BTC không có Owner không đổi', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const ownerEvent = await createDraftEvent(h, orgId, owner);
    const memberEvent = await createDraftEvent(h, orgId, owner);
    const member = await createMemberAccount(h, orgId);
    const client = await migrator.connect();
    try {
      await client.query('BEGIN');
      await restorePre0063(client);
      const insertConnection = async (eventId: string, grantedBy: string): Promise<string> =>
        (
          await client.query<{ id: string }>(
            `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token)
             VALUES ($1, $2, $3, 'active', 'v1:sealed') RETURNING id`,
            [orgId, eventId, grantedBy],
          )
        ).rows[0]!.id;
      const byOwner = await insertConnection(ownerEvent, owner.userId);
      const byMember = await insertConnection(memberEvent, member.userId);

      for (const statement of statementsOf(MIGRATION_0063)) await client.query(statement);

      const { rows } = await client.query<{ id: string; status: string; last_error_code: string | null; revoked: boolean }>(
        `SELECT id, status, last_error_code, auth_revoked_at IS NOT NULL AS revoked FROM sheet_connections WHERE id = ANY($1)`,
        [[byOwner, byMember]],
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(byMember)).toMatchObject({ status: 'auth_revoked', last_error_code: 'grantor_removed', revoked: true });
      expect(byId.get(byOwner)).toMatchObject({ status: 'active', last_error_code: null, revoked: false });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('BTC không có Owner nào → không thu hồi kết nối', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const eventId = await createDraftEvent(h, orgId, owner);
    const member = await createMemberAccount(h, orgId);
    const client = await migrator.connect();
    try {
      await client.query('BEGIN');
      await restorePre0063(client);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO sheet_connections (organization_id, event_id, granted_by_user_id, status, refresh_token)
         VALUES ($1, $2, $3, 'active', 'v1:sealed') RETURNING id`,
        [orgId, eventId, member.userId],
      );
      await client.query(`DELETE FROM members WHERE organization_id = $1`, [orgId]);
      for (const statement of statementsOf(MIGRATION_0063)) await client.query(statement);
      const { rows: after } = await client.query<{ status: string }>('SELECT status FROM sheet_connections WHERE id = $1', [
        rows[0]!.id,
      ]);
      expect(after[0]!.status).toBe('active');
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});

describe('DB sau 0063', () => {
  it('information_schema: không còn event_invitations, checker_invites, event_members.invited_via|invited_by, trigger events_cancelled_at_fill', async () => {
    const { rows: tables } = await h.db.pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name IN ('event_invitations', 'checker_invites')`,
    );
    expect(tables).toEqual([]);
    const { rows: columns } = await h.db.pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'event_members' AND column_name IN ('invited_via', 'invited_by')`,
    );
    expect(columns).toEqual([]);
    const { rows: triggers } = await h.db.pool.query<{ trigger_name: string }>(
      `SELECT trigger_name FROM information_schema.triggers WHERE trigger_name = 'events_cancelled_at_fill'`,
    );
    expect(triggers).toEqual([]);
    const { rows: functions } = await h.db.pool.query(
      `SELECT 1 FROM pg_proc WHERE proname = 'events_cancelled_at_fill'`,
    );
    expect(functions).toEqual([]);
    // `users_kind_guard` (0060) vẫn còn.
    const { rows: guard } = await h.db.pool.query<{ trigger_name: string }>(
      `SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_name = 'users_kind_guard'`,
    );
    expect(guard).toHaveLength(1);
  });

  it('hủy kiểu bản cũ (không đặt cancelled_at) bị CHECK chặn: trigger tương thích đã gỡ', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const eventId = await createDraftEvent(h, orgId, owner);
    await expect(h.db.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId])).rejects.toMatchObject({
      code: '23514',
    });
  });
});
