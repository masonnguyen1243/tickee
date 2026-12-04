import { randomUUID } from 'node:crypto';
import { ErrorResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniquePhone } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { signUpPlatformAdmin } from './platform-admin.js';

/*
 * Quản trị nền tảng xem và duyệt BTC ở trạng thái `conflict` (merchant có sẵn dính SĐT của BTC).
 */

let h: Harness;
let admin: Awaited<ReturnType<typeof signUpPlatformAdmin>>;
let member: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  h = await createHarness();
  admin = await signUpPlatformAdmin(h);
  member = await signUp(h);
});
afterAll(async () => {
  await h.close();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;
let nextMerchantId = 5_000_000_000 + Math.floor(Math.random() * 1_000_000_000);

async function seed(state: 'none' | 'ready' | 'conflict', phone = uniquePhone(), merchantId: number | null = nextMerchantId++): Promise<string> {
  // Bất biến của DB: `ready` có `tingee_merchant_id`; id chờ duyệt chỉ có ở `conflict`; `none` không có id nào.
  const ready = state === 'ready' ? merchantId : null;
  const pending = state === 'conflict' ? merchantId : null;
  const since = state === 'conflict' ? sql`now()` : sql`NULL`;
  const rows = await h.db.orm.execute<{ id: string }>(
    sql`INSERT INTO organizations (name, contact_phone, tingee_merchant_state, tingee_merchant_id, tingee_conflict_merchant_id, tingee_merchant_conflict_since)
        VALUES ('BTC duyệt merchant', ${phone}, ${state}, ${ready}, ${pending}, ${since}) RETURNING id`,
  );
  return rows.rows[0]!.id;
}
const stateOf = async (orgId: string) =>
  (await h.db.orm.execute<{ s: string; since: string | null; id: string | null; pending: string | null }>(
    sql`SELECT tingee_merchant_state AS s, tingee_merchant_conflict_since::text AS since, tingee_merchant_id::text AS id,
               tingee_conflict_merchant_id::text AS pending FROM organizations WHERE id = ${orgId}`,
  )).rows[0]!;
const acceptAudits = async (orgId: string) =>
  Number((await h.db.orm.execute<{ n: string }>(
    sql`SELECT count(*)::text AS n FROM audit_events WHERE organization_id = ${orgId} AND action = 'organization.merchant_accepted'`,
  )).rows[0]!.n);

describe('GET /v1/admin/organizations/merchant-conflicts', () => {
  it('không phải Quản trị → 403; Quản trị thấy đúng các BTC conflict', async () => {
    await h.http.get('/v1/admin/organizations/merchant-conflicts').set('cookie', member.cookie).expect(403);
    const conflictPhone = uniquePhone();
    const conflictId = nextMerchantId;
    const conflictOrg = await seed('conflict', conflictPhone);
    const readyOrg = await seed('ready');
    const res = await h.http.get('/v1/admin/organizations/merchant-conflicts').set('cookie', admin.cookie).expect(200);
    const items = res.body.items as { organizationId: string; name: string; contactPhone: string; since: string }[];
    const found = items.find((i) => i.organizationId === conflictOrg);
    expect(found).toMatchObject({ name: 'BTC duyệt merchant', contactPhone: conflictPhone, merchantId: conflictId });
    expect(Number.isNaN(Date.parse(found!.since))).toBe(false);
    expect(items.find((i) => i.organizationId === readyOrg)).toBeUndefined();
  });
});

describe('POST /v1/admin/organizations/:id/merchant/accept', () => {
  const accept = (cookie: string, id: string) => h.http.post(`/v1/admin/organizations/${id}/merchant/accept`).set('cookie', cookie);

  it('không phải Quản trị → 403, BTC giữ nguyên', async () => {
    const orgId = await seed('conflict');
    await accept(member.cookie, orgId).expect(403);
    expect((await stateOf(orgId)).s).toBe('conflict');
  });

  it('conflict → 204, thành ready, xóa mốc conflict, có audit', async () => {
    const merchantId = nextMerchantId;
    const orgId = await seed('conflict');
    await accept(admin.cookie, orgId).expect(204);
    // Id chuyển từ cột chờ duyệt sang `tingee_merchant_id`.
    expect(await stateOf(orgId)).toEqual({ s: 'ready', since: null, id: String(merchantId), pending: null });
    expect(await acceptAudits(orgId)).toBe(1);
  });

  it('không ở conflict (none, ready) → 409 MERCHANT_NOT_IN_CONFLICT', async () => {
    for (const state of ['none', 'ready'] as const) {
      const orgId = await seed(state);
      const res = await accept(admin.cookie, orgId);
      expect(res.status).toBe(409);
      expect(errorOf(res.body).code).toBe('MERCHANT_NOT_IN_CONFLICT');
      expect(errorOf(res.body).message).not.toMatch(/tingee/i);
      expect((await stateOf(orgId)).s).toBe(state);
    }
  });

  it('SĐT trùng BTC ready khác → 409 CONTACT_PHONE_IN_USE, vẫn conflict', async () => {
    const phone = uniquePhone();
    await seed('ready', phone);
    const orgId = await seed('conflict', phone);
    const res = await accept(admin.cookie, orgId);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('CONTACT_PHONE_IN_USE');
    expect((await stateOf(orgId)).s).toBe('conflict');
    expect(await acceptAudits(orgId)).toBe(0);
  });

  it('conflict mà không lưu id → 409 MERCHANT_ID_UNKNOWN, vẫn conflict', async () => {
    const orgId = await seed('conflict', uniquePhone(), null);
    const res = await accept(admin.cookie, orgId);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('MERCHANT_ID_UNKNOWN');
    expect(errorOf(res.body).message).not.toMatch(/tingee/i);
    expect((await stateOf(orgId)).s).toBe('conflict');
  });

  it('merchant đã thuộc BTC ready khác (chủ thật vào trước) → 409 MERCHANT_ID_TAKEN, vẫn conflict', async () => {
    const merchantId = nextMerchantId++;
    await seed('ready', uniquePhone(), merchantId);
    const squatter = await seed('conflict', uniquePhone(), merchantId);
    const res = await accept(admin.cookie, squatter);
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('MERCHANT_ID_TAKEN');
    expect(errorOf(res.body).message).not.toMatch(/tingee/i);
    expect(await stateOf(squatter)).toMatchObject({ s: 'conflict', id: null, pending: String(merchantId) });
    expect(await acceptAudits(squatter)).toBe(0);
  });

  it('hai lần duyệt đồng thời cùng một BTC → đúng một 204, một 409, một dòng audit', async () => {
    const orgId = await seed('conflict');
    const [a, b] = await Promise.all([accept(admin.cookie, orgId), accept(admin.cookie, orgId)]);
    expect([a.status, b.status].sort()).toEqual([204, 409]);
    const loser = a.status === 409 ? a : b;
    expect(errorOf(loser.body).code).toBe('MERCHANT_NOT_IN_CONFLICT');
    expect((await stateOf(orgId)).s).toBe('ready');
    expect(await acceptAudits(orgId)).toBe(1);
  });

  it('id lạ hoặc sai dạng → 404', async () => {
    await accept(admin.cookie, randomUUID()).expect(404);
    await accept(admin.cookie, 'khong-phai-uuid').expect(404);
  });
});
