import { randomInt } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import {
  CreatedOrganization,
  MembershipList,
  Organization,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '../../src/platform/db/index.js';
import { runMigrations } from '../../src/roles/migrate.js';
import { databaseUrl, migrationDatabaseUrl, uniquePhone } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { addEventMember } from '../support/event-members.js';
import { createOrg, signUpOrgMember } from './org-fixtures.js';

let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

/*
 * `POST /v1/orgs` đã gỡ: BTC chỉ ra đời cùng tài khoản (`POST /v1/identity/register`, xem `identity/register.test.ts`, nơi giữ
 * các quy tắc dữ liệu của form) và qua `createOrganizationFor` (hàm mà đăng ký gọi; test dùng fixture `createOrg`). File này
 * giữ các quy tắc còn sống của hàm đó (Owner, audit không giá trị, số ready trùng, chuẩn hóa) và của BTC đã có (đọc, ràng
 * buộc DB).
 */
const rejection = (promise: Promise<unknown>) => promise.then(() => null, (err: unknown) => err as { code?: string });
const insertOrg = async (state: 'none' | 'ready' | 'conflict', phone: string) =>
  (
    await h.db.orm.execute<{ id: string }>(
      sql`INSERT INTO organizations (name, contact_phone, tingee_merchant_state, tingee_merchant_id)
          VALUES (${`BTC ${state}`}, ${phone}, ${state}, ${state === 'ready' ? 8_000_000_000 + randomInt(0, 1_000_000_000) : null}) RETURNING id`,
    )
  ).rows[0]!.id;

async function rowsFor(userId: string) {
  const members = await h.db.orm.execute<{ organization_id: string; role: string }>(
    sql`SELECT organization_id, role FROM members WHERE user_id = ${userId} ORDER BY created_at, id`,
  );
  const audits = await h.db.orm.execute<Record<string, unknown>>(
    sql`SELECT * FROM audit_events WHERE actor_user_id = ${userId} ORDER BY created_at, id`,
  );
  return { members: members.rows, audits: audits.rows };
}

describe('createOrganizationFor (qua fixture createOrg) — tạo BTC', () => {
  it('trả {id, name, role: owner}; tạo organizations + members(owner) + đúng 1 dòng audit không chứa giá trị', async () => {
    const user = await signUp(h);
    const phone = '0901 234 567';
    const contactEmail = `lien-he-${randomUUID()}@vidu.vn`;
    const name = `CLB Cờ Vua ${randomUUID()}`;
    const created = await createOrg(h, user, { name: `  ${name}  `, contactPhone: phone, contactEmail });
    expect(Object.keys(created).sort()).toEqual(['id', 'name', 'role']);
    expect(CreatedOrganization.parse(created)).toEqual({ id: created.id, name, role: 'owner' });

    const org = await h.db.orm.execute<{ name: string; contact_phone: string; contact_email: string }>(
      sql`SELECT name, contact_phone, contact_email FROM organizations WHERE id = ${created.id}`,
    );
    expect(org.rows).toEqual([{ name, contact_phone: '0901234567', contact_email: contactEmail }]);

    const { members, audits } = await rowsFor(user.userId);
    expect(members).toEqual([{ organization_id: created.id, role: 'owner' }]);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor_user_id: user.userId,
      organization_id: created.id,
      action: 'organization.created',
      target_type: 'organization',
      target_id: created.id,
      changed_fields: ['name'],
    });
    const auditText = JSON.stringify(audits);
    for (const value of [name, '0901234567', phone, contactEmail]) expect(auditText).not.toContain(value);
    expect(auditText).not.toContain('contact');
  });

  it('bỏ trống email và địa chỉ → lưu null; SĐT được lưu, +84901234567 thành 0901234567', async () => {
    const user = await signUp(h);
    const created = await createOrg(h, user, { contactPhone: '+84901234567', contactEmail: '', contactAddress: '  ' });
    const org = await h.http.get(`/v1/orgs/${created.id}`).set('cookie', user.cookie).expect(200);
    expect(Organization.parse(org.body)).toMatchObject({
      contactPhone: '0901234567',
      contactEmail: null,
      contactAddress: null,
    });
  });

  it('BTC khác đang ready với cùng số (cả hai dạng) → CONTACT_PHONE_IN_USE, không tạo BTC, không audit', async () => {
    const user = await signUp(h);
    const phone = uniquePhone();
    await insertOrg('ready', phone);
    for (const sent of [phone, `+84${phone.slice(1)}`]) {
      const err = await rejection(createOrg(h, user, { name: 'BTC trùng số', contactPhone: sent }));
      expect(err).toMatchObject({ code: 'CONTACT_PHONE_IN_USE' });
    }
    const { members, audits } = await rowsFor(user.userId);
    expect(members).toEqual([]);
    expect(audits).toEqual([]);
  });

  it('BTC kia đang conflict hoặc none với cùng số → vẫn tạo được', async () => {
    const user = await signUp(h);
    const a = uniquePhone();
    const b = uniquePhone();
    await insertOrg('conflict', a);
    await insertOrg('none', b);
    await createOrg(h, user, { name: 'BTC số conflict', contactPhone: a });
    await createOrg(h, user, { name: 'BTC số none', contactPhone: b });
  });

  it('dữ liệu hỏng (tên rỗng/dài, SĐT sai, email hỏng) bị schema từ chối trước khi chạm DB: không BTC, không audit', async () => {
    const user = await signUp(h);
    for (const input of [
      { name: '' },
      { name: '    ' },
      { name: ` ${'a'.repeat(101)} ` },
      { contactPhone: '123' },
      { contactEmail: 'khong-phai-email' },
      { contactAddress: 'a'.repeat(501) },
    ]) {
      await expect(createOrg(h, user, input)).rejects.toThrow();
    }
    const { members, audits } = await rowsFor(user.userId);
    expect(members).toEqual([]);
    expect(audits).toEqual([]);
    await createOrg(h, user, { name: ` ${'b'.repeat(100)} ` });
  });

  it('dữ liệu cũ vẫn dựng được: đã là Owner ở BTC X vẫn có thêm BTC Y (Owner cả hai), đã là Thành viên Sự kiện ở BTC khác vẫn có BTC của mình', async () => {
    const user = await signUp(h);
    const x = (await createOrg(h, user, { name: 'BTC X' })).id;
    const y = (await createOrg(h, user, { name: 'BTC Y' })).id;
    expect(x).not.toBe(y);
    const { members } = await rowsFor(user.userId);
    expect(members).toEqual([
      { organization_id: x, role: 'owner' },
      { organization_id: y, role: 'owner' },
    ]);

    // Story 11.1 (AD-19): Tài khoản Thành viên không bao giờ là Owner, kể cả qua đường tạo BTC không HTTP.
    const member = await signUpOrgMember(h, x, user);
    await expect(createOrg(h, member, { name: 'BTC của tôi' })).rejects.toMatchObject({ code: 'FORBIDDEN_ROLE' });

    // Tài khoản Tickee có dòng Thành viên Sự kiện cũ ở BTC X vẫn tạo được BTC của mình; dòng cũ không cho quyền gì
    // (Quyết định 1 của Story 11.1).
    const legacy = await signUp(h);
    await addEventMember(h, { eventId: member.eventId, userId: legacy.userId });
    const own = await createOrg(h, legacy, { name: 'BTC của tôi' });
    expect(own.role).toBe('owner');
    const memberships = MembershipList.parse(
      (await h.http.get('/v1/me/memberships').set('cookie', legacy.cookie).expect(200)).body,
    );
    expect(memberships.organizations).toEqual([{ organizationId: own.id, name: 'BTC của tôi', role: 'owner' }]);
    expect(memberships.events).toEqual([]);
  });
});

describe('GET /v1/me/memberships và GET /v1/orgs/:orgId', () => {
  it('memberships theo created_at tăng, không có kênh liên hệ', async () => {
    const user = await signUp(h);
    const first = (await createOrg(h, user, { name: 'Thứ nhất', contactPhone: '0901234567' })).id;
    const second = (await createOrg(h, user, { name: 'Thứ hai', contactEmail: 'a@vidu.vn' })).id;
    const res = await h.http.get('/v1/me/memberships').set('cookie', user.cookie).expect(200);
    expect(MembershipList.parse(res.body)).toEqual(res.body);
    expect(res.body).toEqual({
      organizations: [
        { organizationId: first, name: 'Thứ nhất', role: 'owner' },
        { organizationId: second, name: 'Thứ hai', role: 'owner' },
      ],
      events: [],
    });
  });

  it('chưa thuộc BTC nào → organizations và events rỗng', async () => {
    const user = await signUp(h);
    await h.http.get('/v1/me/memberships').set('cookie', user.cookie).expect(200, { organizations: [], events: [] });
  });

  it('GET /v1/orgs/:orgId trả kênh liên hệ', async () => {
    const user = await signUp(h);
    const id = (await createOrg(h, user, { name: 'BTC', contactPhone: '+84 901 234 567', contactEmail: 'LH@Vidu.vn' })).id;
    const res = await h.http.get(`/v1/orgs/${id}`).set('cookie', user.cookie).expect(200);
    expect(Organization.parse(res.body)).toEqual({
      id,
      name: 'BTC',
      role: 'owner',
      contactPhone: '0901234567',
      contactEmail: 'lh@vidu.vn',
      contactAddress: null,
      createdAt: res.body.createdAt,
    });
  });
});

describe('ràng buộc DB', () => {
  const pgCode = (err: unknown) => (err as { code?: string }).code;

  it('Owner thứ hai cho cùng BTC (chèn trực tiếp) bị unique index từ chối', async () => {
    const a = await signUp(h);
    const b = await signUp(h);
    const id = (await createOrg(h, a, { name: 'BTC một Owner' })).id;
    await expect(
      h.db.pool.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [id, b.userId]),
    ).rejects.toSatisfy((err) => pgCode(err) === '23505');
    // Cùng người hai lần trong một BTC cũng bị từ chối (unique `(organization_id, user_id)`).
    await expect(
      h.db.pool.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [id, a.userId]),
    ).rejects.toSatisfy((err) => pgCode(err) === '23505');
    const { rows } = await h.db.pool.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'members' AND indexname = 'members_organization_id_user_id_key'`,
    );
    expect(rows[0]?.indexdef).toMatch(/UNIQUE INDEX .*\(organization_id, user_id\)/);
  });

  it('hai request đồng thời tạo Owner cho cùng một BTC → đúng một bị từ chối', async () => {
    const a = await signUp(h);
    const b = await signUp(h);
    const db = new Database({ connectionString: databaseUrl(), max: 2 });
    try {
      const { rows } = await db.pool.query<{ id: string }>(`INSERT INTO organizations (name) VALUES ('BTC đua') RETURNING id`);
      const orgId = rows[0]!.id;
      const insertOwner = async (userId: string) => {
        const client: pg.PoolClient = await db.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(`INSERT INTO members (organization_id, user_id, role) VALUES ($1, $2, 'owner')`, [orgId, userId]);
          await new Promise((r) => setTimeout(r, 50));
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      };
      const results = await Promise.allSettled([insertOwner(a.userId), insertOwner(b.userId)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(rejected).toHaveLength(1);
      expect(pgCode(rejected[0]!.reason)).toBe('23505');
    } finally {
      await db.close();
    }
  });

  it('mọi bảng có cột organization_id đều NOT NULL (trừ audit_events, và users: chỉ member_account có, CHECK users_member_account_organization_check — Story 11.1)', async () => {
    const { rows } = await h.db.pool.query<{ table_name: string; is_nullable: string }>(
      `SELECT table_name, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'organization_id' ORDER BY table_name`,
    );
    expect(rows.map((r) => r.table_name)).toContain('members');
    const nullableOk = new Set(['audit_events', 'users']);
    expect(rows.filter((r) => !nullableOk.has(r.table_name) && r.is_nullable !== 'NO')).toEqual([]);
    const { rows: check } = await h.db.pool.query(
      `SELECT 1 FROM pg_constraint WHERE conname = 'users_member_account_organization_check' AND convalidated`,
    );
    expect(check).toHaveLength(1);
  });

  it('tickee_app chỉ INSERT/SELECT audit_events, kể cả sau khi chạy lại migrate', async () => {
    await runMigrations({ MIGRATION_DATABASE_URL: migrationDatabaseUrl() });
    const { rows } = await h.db.pool.query<{ id: string }>(
      `INSERT INTO audit_events (action, target_type, target_id) VALUES ('organization.created', 'test', 'x') RETURNING id`,
    );
    const id = rows[0]!.id;
    await expect(h.db.pool.query(`UPDATE audit_events SET action = 'sua' WHERE id = $1`, [id])).rejects.toSatisfy(
      (err) => pgCode(err) === '42501',
    );
    await expect(h.db.pool.query(`DELETE FROM audit_events WHERE id = $1`, [id])).rejects.toSatisfy(
      (err) => pgCode(err) === '42501',
    );
    await expect(h.db.pool.query(`TRUNCATE audit_events`)).rejects.toSatisfy((err) => pgCode(err) === '42501');
    const still = await h.db.pool.query(`SELECT 1 FROM audit_events WHERE id = $1`, [id]);
    expect(still.rowCount).toBe(1);
  });
});
