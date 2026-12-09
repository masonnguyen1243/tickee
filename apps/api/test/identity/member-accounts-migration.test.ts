import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrationDatabaseUrl } from '../helpers.js';
import { createDraftEvent, createOrg } from '../organizer/org-fixtures.js';
import { createMemberAccount } from '../support/member-accounts.js';
import { createHarness, newEmail, signUp, type Harness } from './harness.js';

/*
 * Story 11.1 (AD-30): migration phiên bản 1 `0060_member_accounts.sql`. DB test đã ở sau migration; phần backfill được
 * chạy lại (đúng các lệnh `UPDATE` đọc từ file) trong MỘT transaction của role `tickee_migrator` sau khi dựng lại trạng
 * thái trước 0060 cho vài dòng mẫu (tắt tạm trigger và CHECK trong chính transaction đó), kiểm, rồi ROLLBACK. Kèm các bất
 * biến sau migration: trigger `users_kind_guard`, CHECK `kind`/`organization_id`, và trigger tương thích ngược
 * `events_cancelled_at_fill` (bản api cũ hủy Sự kiện không đặt `cancelled_at`).
 */

const MIGRATION = fileURLToPath(new URL('../../drizzle/0060_member_accounts.sql', import.meta.url));

/** Các lệnh `UPDATE` (backfill) của file migration theo thứ tự, đã bỏ dòng comment. */
function backfills(): string[] {
  return readFileSync(MIGRATION, 'utf8')
    .split('--> statement-breakpoint')
    .map((chunk) =>
      chunk
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter((statement) => statement.startsWith('UPDATE'));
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

const kindOf = async (client: pg.PoolClient | pg.Pool, userId: string): Promise<string> =>
  (await client.query<{ kind: string }>('SELECT kind FROM users WHERE id = $1', [userId])).rows[0]!.kind;

describe('migration 0060: backfill', () => {
  it('có đúng ba lệnh backfill: kind, consent_basis, cancelled_at', () => {
    const statements = backfills();
    expect(statements).toHaveLength(3);
    expect(statements[0]).toMatch(/SET "kind" = 'buyer_record'/);
    expect(statements[1]).toMatch(/SET "consent_basis" = 'self'/);
    expect(statements[2]).toMatch(/SET "cancelled_at"/);
  });

  it('kind theo quy tắc dòng người mua; consent_basis self khi đã đồng ý; cancelled_at từ audit muộn nhất, không có thì updated_at', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const withAudit = await createDraftEvent(h, orgId, owner);
    const withoutAudit = await createDraftEvent(h, orgId, owner);
    const client = await migrator.connect();
    try {
      await client.query('BEGIN');
      // Trạng thái trước 0060 cho các dòng mẫu.
      await client.query('ALTER TABLE users DISABLE TRIGGER users_kind_guard');
      await client.query('ALTER TABLE events DISABLE TRIGGER events_cancelled_at_fill');
      await client.query('ALTER TABLE events DROP CONSTRAINT events_cancelled_at_check');
      const insertUser = async (name: string, consented: boolean): Promise<string> =>
        (
          await client.query<{ id: string }>(
            `INSERT INTO users (name, email, consented_at) VALUES ($1, $2, CASE WHEN $3 THEN now() END) RETURNING id`,
            [name, newEmail(), consented],
          )
        ).rows[0]!.id;
      const buyer = await insertUser('', false);
      // Tài khoản cũ đăng nhập bằng mã: không có mật khẩu nhưng có phiên → vẫn là tài khoản.
      const otpAccount = await insertUser('', false);
      await client.query(
        `INSERT INTO sessions (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')`,
        [randomUUID(), otpAccount, randomUUID()],
      );
      // Dòng người mua đã được mời vào Sự kiện: không còn là dòng người mua.
      const invitedBuyer = await insertUser('', false);
      await client.query(
        `INSERT INTO event_members (organization_id, event_id, user_id, permissions, status, invited_via)
         VALUES ($1, $2, $3, '{orders.view}', 'active', 'email')`,
        [orgId, withAudit, invitedBuyer],
      );
      await client.query(`UPDATE users SET kind = 'owner_account', consent_basis = NULL WHERE id = ANY($1)`, [
        [owner.userId, buyer, otpAccount, invitedBuyer],
      ]);
      const cancelledAt = '2026-11-01T03:00:00.000Z';
      await client.query(
        `INSERT INTO audit_events (organization_id, action, target_type, target_id, created_at)
         VALUES ($1, 'event.cancelled', 'event', $2, '2026-10-01T00:00:00Z'), ($1, 'event.cancelled', 'event', $2, $3)`,
        [orgId, withAudit, cancelledAt],
      );
      await client.query(`UPDATE events SET status = 'cancelled', cancelled_at = NULL WHERE id = ANY($1)`, [
        [withAudit, withoutAudit],
      ]);

      for (const statement of backfills()) await client.query(statement);

      expect(await kindOf(client, buyer)).toBe('buyer_record');
      expect(await kindOf(client, otpAccount)).toBe('owner_account');
      expect(await kindOf(client, invitedBuyer)).toBe('owner_account');
      expect(await kindOf(client, owner.userId)).toBe('owner_account');
      const { rows: basis } = await client.query<{ id: string; consent_basis: string | null }>(
        'SELECT id, consent_basis FROM users WHERE id = ANY($1)',
        [[owner.userId, buyer]],
      );
      expect(Object.fromEntries(basis.map((r) => [r.id, r.consent_basis]))).toEqual({
        [owner.userId]: 'self',
        [buyer]: null,
      });
      const { rows: events } = await client.query<{ id: string; cancelled_at: Date; updated_at: Date }>(
        'SELECT id, cancelled_at, updated_at FROM events WHERE id = ANY($1)',
        [[withAudit, withoutAudit]],
      );
      const byId = new Map(events.map((e) => [e.id, e]));
      expect(byId.get(withAudit)!.cancelled_at.toISOString()).toBe(cancelledAt);
      expect(byId.get(withoutAudit)!.cancelled_at.getTime()).toBe(byId.get(withoutAudit)!.updated_at.getTime());
      // CHECK đứng được sau backfill.
      await client.query(
        `ALTER TABLE events ADD CONSTRAINT events_cancelled_at_check CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))`,
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});

describe('migration 0060: bất biến', () => {
  it('users_kind_guard: member_account không đổi loại; không dòng nào thành member_account; buyer_record → owner_account được', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const member = await createMemberAccount(h, orgId);
    await expect(h.db.pool.query(`UPDATE users SET kind = 'owner_account' WHERE id = $1`, [member.userId])).rejects.toMatchObject({
      code: '23514',
    });
    await expect(h.db.pool.query(`UPDATE users SET kind = 'member_account' WHERE id = $1`, [owner.userId])).rejects.toMatchObject({
      code: '23514',
    });
    const { rows } = await h.db.pool.query<{ id: string }>(
      `INSERT INTO users (email, kind) VALUES ($1, 'buyer_record') RETURNING id`,
      [newEmail()],
    );
    await h.db.pool.query(`UPDATE users SET kind = 'owner_account' WHERE id = $1`, [rows[0]!.id]);
    expect(await kindOf(h.db.pool, rows[0]!.id)).toBe('owner_account');
  });

  it('CHECK: member_account phải có organization_id, loại khác không được có', async () => {
    await expect(
      h.db.pool.query(`INSERT INTO users (email, kind) VALUES ($1, 'member_account')`, [newEmail()]),
    ).rejects.toMatchObject({ code: '23514' });
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    await expect(
      h.db.pool.query(`INSERT INTO users (email, kind, organization_id) VALUES ($1, 'owner_account', $2)`, [newEmail(), orgId]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('tương thích ngược: lệnh hủy kiểu bản cũ (không đặt cancelled_at) vẫn chạy, trigger đặt cancelled_at', async () => {
    const owner = await signUp(h);
    const orgId = (await createOrg(h, owner)).id;
    const eventId = await createDraftEvent(h, orgId, owner);
    await h.db.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);
    const { rows } = await h.db.pool.query<{ cancelled_at: Date | null }>('SELECT cancelled_at FROM events WHERE id = $1', [
      eventId,
    ]);
    expect(rows[0]!.cancelled_at).not.toBeNull();
  });
});
