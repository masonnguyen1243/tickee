import { randomInt } from 'node:crypto';
import { ErrorResponse, Organization, REAUTH_HEADER } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniquePhone } from '../helpers.js';
import { createHarness, reauthToken, signUp, type Harness } from '../identity/harness.js';
import { createOrg, signUpOrgMember } from './org-fixtures.js';

/*
 * `PUT /v1/orgs/:orgId/contact-phone` và `assertPhoneFree`: chỉ BTC `ready` giữ số; số lưu dạng chuẩn hóa; audit không
 * chứa số.
 */

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

async function newOrg(phone = uniquePhone()) {
  const owner = await signUp(h);
  const orgId = (
    await createOrg(h, owner, { name: 'BTC đổi số', contactPhone: phone })
  ).id as string;
  return { owner, orgId, phone };
}
const setState = (orgId: string, state: 'ready' | 'conflict') =>
  h.db.orm.execute(
    state === 'ready'
      ? sql`UPDATE organizations SET tingee_merchant_state = 'ready', tingee_merchant_id = ${9_000_000_000 + randomInt(0, 1_000_000_000)} WHERE id = ${orgId}`
      : sql`UPDATE organizations SET tingee_merchant_state = 'conflict' WHERE id = ${orgId}`,
  );
/**
 * Kèm xác nhận lại (Owner đổi số đăng nhập cần). Tài khoản Thành viên không xác nhận lại được (Story 11.1,
 * `MemberAccountGuard`): `reauth = false` gửi không kèm header; route chặn quyền trước đó.
 */
const put = async (cookie: string, orgId: string, body: unknown, reauth = true) => {
  const token = reauth ? await reauthToken(h, { cookie }) : null;
  const req = h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', cookie);
  return (token ? req.set(REAUTH_HEADER, token) : req).send(body as object);
};
const auditCount = async (orgId: string) =>
  (
    await h.db.orm.execute<{ n: string }>(
      sql`SELECT count(*)::text AS n FROM audit_events WHERE organization_id = ${orgId} AND action = 'organization.contact_phone_changed'`,
    )
  ).rows[0]!.n;

describe('PUT /v1/orgs/:orgId/contact-phone', () => {
  it('Thành viên Sự kiện (manager) → 403 FORBIDDEN_ROLE, số không đổi', async () => {
    const o = await newOrg();
    const member = await signUpOrgMember(h, o.orgId, o.owner);
    const res = await put(member.cookie, o.orgId, { contactPhone: uniquePhone() }, false);
    expect(res.status).toBe(403);
    expect(errorOf(res.body).code).toBe('FORBIDDEN_ROLE');
    const got = await h.http.get(`/v1/orgs/${o.orgId}`).set('cookie', o.owner.cookie).expect(200);
    expect(got.body.contactPhone).toBe(o.phone);
  });

  it('Owner → 200 trả Organization, số chuẩn hóa, audit không chứa số', async () => {
    const o = await newOrg();
    const fresh = uniquePhone();
    const res = await put(o.owner.cookie, o.orgId, { contactPhone: `+84${fresh.slice(1)}` });
    expect(res.status).toBe(200);
    expect(Organization.parse(res.body)).toMatchObject({ id: o.orgId, role: 'owner', contactPhone: fresh });
    const audits = await h.db.orm.execute<Record<string, unknown>>(
      sql`SELECT * FROM audit_events WHERE organization_id = ${o.orgId} AND action = 'organization.contact_phone_changed'`,
    );
    expect(audits.rows).toHaveLength(1);
    expect(audits.rows[0]).toMatchObject({ actor_user_id: o.owner.userId, changed_fields: ['contact_phone'] });
    const text = JSON.stringify(audits.rows);
    for (const v of [fresh, o.phone, fresh.slice(1)]) expect(text).not.toContain(v);
  });

  it('cùng số → 200, không audit', async () => {
    const o = await newOrg();
    expect((await put(o.owner.cookie, o.orgId, { contactPhone: o.phone })).status).toBe(200);
    expect(await auditCount(o.orgId)).toBe('0');
  });

  it('số sai định dạng hoặc thiếu → 400 tại contactPhone', async () => {
    const o = await newOrg();
    for (const body of [{ contactPhone: '123' }, {}]) {
      const res = await put(o.owner.cookie, o.orgId, body);
      expect(res.status).toBe(400);
      expect((errorOf(res.body).details as { issues: { path: string }[] }).issues.map((i) => i.path)).toContain(
        'contactPhone',
      );
    }
  });

  it('trùng số BTC khác đang ready → 409 CONTACT_PHONE_IN_USE, số cũ giữ nguyên', async () => {
    const holder = await newOrg();
    await setState(holder.orgId, 'ready');
    const o = await newOrg();
    const res = await put(o.owner.cookie, o.orgId, { contactPhone: `+84${holder.phone.slice(1)}` });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('CONTACT_PHONE_IN_USE');
    const got = await h.http.get(`/v1/orgs/${o.orgId}`).set('cookie', o.owner.cookie).expect(200);
    expect(got.body.contactPhone).toBe(o.phone);
    expect(await auditCount(o.orgId)).toBe('0');
  });

  it('BTC kia đang conflict thì đổi sang số đó được', async () => {
    const other = await newOrg();
    await setState(other.orgId, 'conflict');
    const o = await newOrg();
    expect((await put(o.owner.cookie, o.orgId, { contactPhone: other.phone })).status).toBe(200);
  });

  it('BTC ready đổi sang số của chính mình (dạng khác) không bị coi là trùng', async () => {
    const o = await newOrg();
    await setState(o.orgId, 'ready');
    expect((await put(o.owner.cookie, o.orgId, { contactPhone: `+84${o.phone.slice(1)}` })).status).toBe(200);
  });

  it('unique index một phần chặn hai BTC ready cùng số khi chèn thẳng', async () => {
    const a = await newOrg();
    await setState(a.orgId, 'ready');
    const b = await newOrg();
    await h.db.orm.execute(sql`UPDATE organizations SET contact_phone = ${a.phone} WHERE id = ${b.orgId}`);
    await expect(setState(b.orgId, 'ready')).rejects.toSatisfy(
      (err) => (err as { cause?: { code?: string } }).cause?.code === '23505' || (err as { code?: string }).code === '23505',
    );
  });

  it('đổi đồng thời tới cùng một số: qua được kiểm tra trước nhưng thua ở unique index → 409 CONTACT_PHONE_IN_USE', async () => {
    const x = await newOrg();
    const y = await newOrg();
    await setState(x.orgId, 'ready');
    await setState(y.orgId, 'ready');
    const target = uniquePhone();
    // Giao dịch giữ dở: X đã đổi sang `target` nhưng chưa commit nên `assertPhoneFree` của Y chưa thấy.
    const client = await h.db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE organizations SET contact_phone = $1 WHERE id = $2', [target, x.orgId]);
      const pending = put(y.owner.cookie, y.orgId, { contactPhone: target }).then((r) => r);
      // Y chạm vào index và chờ giao dịch của X; cho nó thời gian tới đó rồi commit X.
      await new Promise((r) => setTimeout(r, 500));
      await client.query('COMMIT');
      const res = await pending;
      expect(res.status).toBe(409);
      expect(errorOf(res.body).code).toBe('CONTACT_PHONE_IN_USE');
    } finally {
      client.release();
    }
    const holders = await h.db.orm.execute<{ id: string }>(
      sql`SELECT id FROM organizations WHERE contact_phone = ${target} AND tingee_merchant_state = 'ready'`,
    );
    expect(holders.rows).toEqual([{ id: x.orgId }]);
    const got = await h.http.get(`/v1/orgs/${y.orgId}`).set('cookie', y.owner.cookie).expect(200);
    expect(got.body.contactPhone).toBe(y.phone);
    expect(await auditCount(y.orgId)).toBe('0');
  });
});
