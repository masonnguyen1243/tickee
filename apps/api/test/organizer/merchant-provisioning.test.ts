import { randomUUID } from 'node:crypto';
import { ErrorResponse } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  isCreatedByUs,
  MERCHANT_CREATION_SKEW_MS,
  MerchantProvisioner,
  merchantCodeOf,
} from '../../src/modules/organizer/merchant-provisioning.js';
import { merchantIdOf, organizationOfMerchant } from '../../src/modules/organizer/index.js';
import {
  HttpTingeeMasterClient,
  TINGEE_MASTER,
  TINGEE_MERCHANT_CREATE_PATH,
  type MasterMerchantInfo,
  type MasterMerchantInput,
} from '../../src/modules/tingee/index.js';
import { TEST_MASTER, uniquePhone } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';

/*
 * Mở merchant con cho BTC (Task 3 đợt 2): `MerchantProvisioner.ensure` trên Postgres thật và Tingee fake chế độ Master.
 * `ready` chỉ khi chứng minh được merchant do Tickee vừa tạo (`code` khớp), BTC đã xác minh từ trước, hoặc admin duyệt;
 * mọi trường hợp còn lại là `conflict`.
 */

class HookedMaster extends HttpTingeeMasterClient {
  afterCreate: (() => Promise<void>) | null = null;
  createdId: ((id: number) => number) | null = null;
  find: ((id: number, real: () => Promise<MasterMerchantInfo | null>) => Promise<MasterMerchantInfo | null>) | null = null;
  findHints: ({ filter?: string } | undefined)[] = [];

  override async createMerchant(input: MasterMerchantInput): Promise<number> {
    const id = await super.createMerchant(input);
    if (this.afterCreate) await this.afterCreate();
    return this.createdId ? this.createdId(id) : id;
  }

  override findMerchant(merchantId: number, hint?: { filter?: string }): Promise<MasterMerchantInfo | null> {
    this.findHints.push(hint);
    const real = () => super.findMerchant(merchantId, hint);
    return this.find ? this.find(merchantId, real) : real();
  }
}

let fake: TingeeFake;
let master: HookedMaster;
let h: Harness;
let provisioner: MerchantProvisioner;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  master = new HookedMaster({ baseUrl: fake.url, master: TEST_MASTER, timeoutMs: 1_500 });
  h = await createHarness({ TINGEE_BASE_URL: fake.url }, { overrides: [{ provide: TINGEE_MASTER, useValue: master }] });
  provisioner = h.app.get(MerchantProvisioner, { strict: false });
});
afterAll(async () => {
  await h.close();
  await fake.close();
});
beforeEach(() => {
  fake.reset();
  fake.master.replies.length = 0;
  fake.master.merchants.clear();
  master.afterCreate = null;
  master.createdId = null;
  master.find = null;
  master.findHints = [];
  fake.master.listingShape = 'docs';
  h.logs.lines.length = 0;
});

type OrgRow = {
  state: string;
  merchant_id: string | null;
  phone: string | null;
  since: string | null;
};
async function insertOrg(phone: string | null, extra: { legacy?: boolean } = {}): Promise<string> {
  const rows = await h.db.orm.execute<{ id: string }>(
    sql`INSERT INTO organizations (name, contact_phone, tingee_legacy_verified)
        VALUES ('BTC thử merchant', ${phone}, ${extra.legacy ?? false}) RETURNING id`,
  );
  return rows.rows[0]!.id;
}
async function rowOf(orgId: string): Promise<OrgRow> {
  const rows = await h.db.orm.execute<OrgRow>(
    sql`SELECT tingee_merchant_state AS state, tingee_merchant_id::text AS merchant_id, contact_phone AS phone,
               tingee_merchant_conflict_since::text AS since FROM organizations WHERE id = ${orgId}`,
  );
  return rows.rows[0]!;
}
/** Merchant có sẵn từ lâu (không do lần tạo này): `creationTime` cũ. */
const OLD = () => new Date(Date.now() - 24 * 3_600_000);
const createCalls = () => fake.calls(TINGEE_MERCHANT_CREATE_PATH);
const count = async (query: ReturnType<typeof sql>) => Number((await h.db.orm.execute<{ n: string }>(query)).rows[0]!.n);
const conflictAudits = (orgId: string) =>
  count(sql`SELECT count(*)::text AS n FROM audit_events WHERE organization_id = ${orgId} AND action = 'organization.merchant_conflict'`);
const conflictAlerts = (orgId: string) =>
  count(sql`SELECT count(*)::text AS n FROM ops_alert_marks WHERE kind = 'merchant_conflict' AND subject LIKE ${`${orgId}%`}`);

describe('merchantCodeOf', () => {
  it('dài đúng 20 ký tự, bắt đầu bằng TK, viết hoa, khác nhau giữa hai id', () => {
    const a = merchantCodeOf(randomUUID());
    const b = merchantCodeOf(randomUUID());
    expect(a).toHaveLength(20);
    expect(a).toMatch(/^TK[0-9A-F]{18}$/);
    expect(a).not.toBe(b);
    expect(merchantCodeOf('0a1b2c3d-4e5f-6789-abcd-ef0123456789')).toBe('TK0A1B2C3D4E5F6789AB');
  });
});

describe('MerchantProvisioner.ensure', () => {
  it('merchant mới do Tickee vừa tạo (danh sách không có code, creationTime mới) → ready, lưu merchantId, không có cảnh báo', async () => {
    const phone = uniquePhone();
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('ready');
    const row = await rowOf(orgId);
    expect(row.state).toBe('ready');
    expect(row.merchant_id).not.toBeNull();
    expect(createCalls()).toHaveLength(1);
    expect(createCalls()[0]!.body).toMatchObject({ phoneNumber: phone, code: merchantCodeOf(orgId) });
    expect(await conflictAudits(orgId)).toBe(0);
  });

  it('Tingee trả merchant có sẵn (code khác) → conflict, giữ merchantId, có audit và cảnh báo', async () => {
    const phone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: phone, code: 'CUA-NGUOI-KHAC', creationTime: OLD() });
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    const row = await rowOf(orgId);
    expect(row.state).toBe('conflict');
    expect(row.merchant_id).toBe(String(existing.merchantId));
    expect(row.since).not.toBeNull();
    expect(await conflictAudits(orgId)).toBe(1);
    expect(await conflictAlerts(orgId)).toBe(1);
    // Không dùng được cho đến khi admin duyệt.
    expect(await merchantIdOf(h.db.orm, orgId)).toBeNull();
    expect(await organizationOfMerchant(h.db.orm, existing.merchantId)).toBeNull();
  });

  it('merchant có sẵn không có code → conflict', async () => {
    const phone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: phone, code: null, creationTime: OLD() });
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('conflict');
  });

  it('cùng tình huống nhưng tingee_legacy_verified → ready', async () => {
    const phone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const orgId = await insertOrg(phone, { legacy: true });
    expect(await provisioner.ensure(orgId)).toBe('ready');
    expect((await rowOf(orgId)).merchant_id).toBe(String(existing.merchantId));
    expect(await merchantIdOf(h.db.orm, orgId)).toBe(existing.merchantId);
    expect(await organizationOfMerchant(h.db.orm, existing.merchantId)).toBe(orgId);
    expect(await conflictAudits(orgId)).toBe(0);
  });

  it('findMerchant trả null → conflict (kể cả khi merchantId đã tạo)', async () => {
    master.find = async () => null;
    const orgId = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect((await rowOf(orgId)).state).toBe('conflict');
  });

  it('findMerchant null nhưng BTC đã xác minh → ready', async () => {
    master.find = async () => null;
    const orgId = await insertOrg(uniquePhone(), { legacy: true });
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('Tingee lỗi 500 → pending, DB không đổi; lần sau thử lại được', async () => {
    const orgId = await insertOrg(uniquePhone());
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(await rowOf(orgId)).toMatchObject({ state: 'none', merchant_id: null, since: null });
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('createMerchant xong mà findMerchant lỗi → pending, không ghi gì', async () => {
    master.find = async () => {
      throw new Error('mạng đứt');
    };
    const orgId = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(await rowOf(orgId)).toMatchObject({ state: 'none', merchant_id: null });
  });

  it('không có số điện thoại → phone_required, không gọi Tingee', async () => {
    const orgId = await insertOrg(null);
    expect(await provisioner.ensure(orgId)).toBe('phone_required');
    expect(createCalls()).toHaveLength(0);
  });

  it('đã ready hoặc conflict → trả luôn, không gọi Tingee', async () => {
    const readyOrg = await insertOrg(uniquePhone());
    const conflictOrg = await insertOrg(uniquePhone());
    await h.db.orm.execute(sql`UPDATE organizations SET tingee_merchant_state = 'ready' WHERE id = ${readyOrg}`);
    await h.db.orm.execute(
      sql`UPDATE organizations SET tingee_merchant_state = 'conflict', tingee_merchant_conflict_since = now() WHERE id = ${conflictOrg}`,
    );
    expect(await provisioner.ensure(readyOrg)).toBe('ready');
    expect(await provisioner.ensure(conflictOrg)).toBe('conflict');
    expect(createCalls()).toHaveLength(0);
  });

  it('BTC không tồn tại → pending, không gọi Tingee', async () => {
    expect(await provisioner.ensure(randomUUID())).toBe('pending');
    expect(createCalls()).toHaveLength(0);
  });

  it('gọi ensure hai lần song song → một merchant, một merchantId, cùng kết quả', async () => {
    const phone = uniquePhone();
    const orgId = await insertOrg(phone);
    const results = await Promise.all([provisioner.ensure(orgId), provisioner.ensure(orgId)]);
    expect(results).toEqual(['ready', 'ready']);
    expect([...fake.master.merchants.values()].filter((m) => m.phoneNumber === phone)).toHaveLength(1);
    const row = await rowOf(orgId);
    expect(row.state).toBe('ready');
    expect(row.merchant_id).not.toBeNull();
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('hai BTC nhận cùng merchantId → BTC sau conflict và không lưu id', async () => {
    const first = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(first)).toBe('ready');
    const firstId = Number((await rowOf(first)).merchant_id);
    // BTC thứ hai: Tingee (giả) trả lại đúng merchant của BTC thứ nhất, kể cả khi `code` khớp.
    master.createdId = () => firstId;
    master.find = async () => ({ merchantId: firstId, code: merchantCodeOf(second), creationTime: new Date() });
    const second = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(second)).toBe('conflict');
    expect(await rowOf(second)).toMatchObject({ state: 'conflict', merchant_id: null });
    expect(await rowOf(first)).toMatchObject({ state: 'ready', merchant_id: String(firstId) });
    expect(await conflictAlerts(second)).toBe(1);
  });

  it('SĐT đã đổi trong lúc gọi Tingee → bỏ kết quả, trả trạng thái hiện tại', async () => {
    const orgId = await insertOrg(uniquePhone());
    const other = uniquePhone();
    master.afterCreate = async () => {
      await h.db.orm.execute(sql`UPDATE organizations SET contact_phone = ${other} WHERE id = ${orgId}`);
    };
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(await rowOf(orgId)).toMatchObject({ state: 'none', merchant_id: null, phone: other });
  });

  it('trạng thái đã đổi trong lúc gọi Tingee → bỏ kết quả, trả trạng thái hiện tại', async () => {
    const orgId = await insertOrg(uniquePhone());
    master.afterCreate = async () => {
      await h.db.orm.execute(
        sql`UPDATE organizations SET tingee_merchant_state = 'conflict', tingee_merchant_conflict_since = now() WHERE id = ${orgId}`,
      );
    };
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect((await rowOf(orgId)).merchant_id).toBeNull();
  });

  it('muốn ready nhưng BTC ready khác đã giữ số (unique index) → conflict', async () => {
    const phone = uniquePhone();
    const holder = await insertOrg(phone);
    await h.db.orm.execute(sql`UPDATE organizations SET tingee_merchant_state = 'ready' WHERE id = ${holder}`);
    fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const orgId = await insertOrg(phone, { legacy: true });
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect((await rowOf(orgId)).state).toBe('conflict');
    expect((await rowOf(holder)).state).toBe('ready');
  });
});

describe('tạo BTC và đổi SĐT qua API', () => {
  const errorOf = (body: unknown) => ErrorResponse.parse(body).error;

  it('tạo BTC khi Tingee lỗi hoặc treo → vẫn 201, BTC ở trạng thái none (pending)', async () => {
    const owner = await signUp(h);
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    const failed = await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC A', contactPhone: uniquePhone() });
    expect(failed.status).toBe(201);
    expect((await rowOf(failed.body.id)).state).toBe('none');

    fake.master.replies.push('hang');
    const started = Date.now();
    const hung = await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC B', contactPhone: uniquePhone() });
    expect(hung.status).toBe(201);
    expect(Date.now() - started).toBeLessThan(6_000);
    expect((await rowOf(hung.body.id)).state).toBe('none');
  });

  it('tạo BTC khi Tingee ổn → ready ngay; trùng merchant có sẵn → conflict', async () => {
    const owner = await signUp(h);
    const ok = await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC C', contactPhone: uniquePhone() }).expect(201);
    expect((await rowOf(ok.body.id)).state).toBe('ready');
    const phone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: phone, code: 'CUA-NGUOI-KHAC', creationTime: OLD() });
    const clash = await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC D', contactPhone: phone }).expect(201);
    expect((await rowOf(clash.body.id)).state).toBe('conflict');
  });

  it('đổi SĐT khi conflict → xóa id cũ, gọi createMerchant với số mới, ready với id mới', async () => {
    const owner = await signUp(h);
    const oldPhone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: oldPhone, code: 'CU', creationTime: OLD() });
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC E', contactPhone: oldPhone }).expect(201)).body.id as string;
    expect(await rowOf(orgId)).toMatchObject({ state: 'conflict', merchant_id: String(existing.merchantId) });
    const newPhone = uniquePhone();
    const before = createCalls().length;
    await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: newPhone }).expect(200);
    const row = await rowOf(orgId);
    expect(row.state).toBe('ready');
    expect(row.merchant_id).not.toBe(String(existing.merchantId));
    expect(row.since).toBeNull();
    expect(createCalls()).toHaveLength(before + 1);
    expect(createCalls().at(-1)!.body).toMatchObject({ phoneNumber: newPhone });
  });

  it('đổi SĐT khi ready → chỉ đổi số, không gọi Tingee', async () => {
    const owner = await signUp(h);
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC F', contactPhone: uniquePhone() }).expect(201)).body.id as string;
    const before = await rowOf(orgId);
    expect(before.state).toBe('ready');
    const calls = createCalls().length;
    const newPhone = uniquePhone();
    await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: newPhone }).expect(200);
    expect(await rowOf(orgId)).toMatchObject({ state: 'ready', merchant_id: before.merchant_id, phone: newPhone });
    expect(createCalls()).toHaveLength(calls);
  });

  it('đổi SĐT khi none (Tingee lỗi lần đầu) → thử lại với số mới', async () => {
    const owner = await signUp(h);
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC G', contactPhone: uniquePhone() }).expect(201)).body.id as string;
    expect((await rowOf(orgId)).state).toBe('none');
    const res = await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: uniquePhone() });
    expect(res.status).toBe(200);
    expect((await rowOf(orgId)).state).toBe('ready');
  });

  it('đổi sang số của BTC ready khác vẫn 409 CONTACT_PHONE_IN_USE', async () => {
    const owner = await signUp(h);
    const phone = uniquePhone();
    await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC H', contactPhone: phone }).expect(201);
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC I', contactPhone: uniquePhone() }).expect(201)).body.id as string;
    const res = await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: phone });
    expect(res.status).toBe(409);
    expect(errorOf(res.body).code).toBe('CONTACT_PHONE_IN_USE');
  });
});

describe('bằng chứng "merchant vừa do Tickee tạo"', () => {
  const found = (code: string | null, creationTime: Date | null) => async (id: number) => ({ merchantId: id, code, creationTime });

  it('danh sách không có code, creationTime mới → ready; tìm theo SĐT (filter)', async () => {
    const phone = uniquePhone();
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('ready');
    expect(master.findHints).toEqual([{ filter: phone }]);
    expect(fake.calls('/v1/merchant/get-paging')[0]!.body).toMatchObject({ filter: phone });
  });

  it('merchant có sẵn, không có code, creationTime cũ → conflict', async () => {
    const phone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    expect(await provisioner.ensure(await insertOrg(phone))).toBe('conflict');
  });

  it('không có code và không có creationTime → conflict', async () => {
    master.find = (id) => found(null, null)(id);
    expect(await provisioner.ensure(await insertOrg(uniquePhone()))).toBe('conflict');
  });

  it('có code khác dù creationTime mới → conflict; code đúng → ready (danh sách dạng with_code)', async () => {
    fake.master.listingShape = 'with_code';
    const phone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: phone, code: 'CUA-NGUOI-KHAC' });
    expect(await provisioner.ensure(await insertOrg(phone))).toBe('conflict');
    expect(await provisioner.ensure(await insertOrg(uniquePhone()))).toBe('ready');
  });

  it('có code đúng nhưng creationTime cũ vẫn ready (code là bằng chứng)', async () => {
    const orgId = await insertOrg(uniquePhone());
    master.find = (id) => found(merchantCodeOf(orgId), OLD())(id);
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('isCreatedByUs: ranh giới 120 giây', () => {
    const t0 = 1_700_000_000_000;
    const at = (ms: number) => ({ code: null, creationTime: new Date(ms) });
    expect(isCreatedByUs(at(t0 - MERCHANT_CREATION_SKEW_MS), 'TK', t0)).toBe(true);
    expect(isCreatedByUs(at(t0 - MERCHANT_CREATION_SKEW_MS - 1), 'TK', t0)).toBe(false);
    expect(isCreatedByUs(at(t0 + 5_000), 'TK', t0)).toBe(true);
    expect(isCreatedByUs(null, 'TK', t0)).toBe(false);
    expect(isCreatedByUs({ code: null, creationTime: null }, 'TK', t0)).toBe(false);
    expect(isCreatedByUs({ code: 'KHAC', creationTime: new Date(t0) }, 'TK', t0)).toBe(false);
  });
});

describe('merchant/create gửi gì', () => {
  it('không gửi email, gửi fullAddress cắt 250 ký tự, kèm mật khẩu ngẫu nhiên đạt chính sách; mật khẩu không vào log hay DB', async () => {
    const phone = uniquePhone();
    const orgId = await insertOrg(phone);
    await h.db.orm.execute(
      sql`UPDATE organizations SET contact_email = 'btc@vidu.vn', contact_address = ${'Đ'.repeat(300)} WHERE id = ${orgId}`,
    );
    expect(await provisioner.ensure(orgId)).toBe('ready');
    const body = createCalls()[0]!.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('email');
    expect(body).not.toHaveProperty('address');
    expect(body.fullAddress).toBe('Đ'.repeat(250));
    const password = body.password as string;
    expect(password.length).toBeGreaterThanOrEqual(6);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/\d/);
    expect(password).toMatch(/[^A-Za-z0-9]/);
    // Mỗi lần gọi một mật khẩu mới.
    const second = await insertOrg(uniquePhone());
    await provisioner.ensure(second);
    expect((createCalls()[1]!.body as Record<string, unknown>).password).not.toBe(password);
    expect(h.logs.text).not.toContain(password);
    const dump = await h.db.orm.execute<{ t: string }>(
      sql`SELECT (SELECT coalesce(string_agg(to_jsonb(o)::text, ' '), '') FROM organizations o WHERE id = ${orgId})
            || (SELECT coalesce(string_agg(to_jsonb(a)::text, ' '), '') FROM audit_events a WHERE organization_id = ${orgId})
            || (SELECT coalesce(string_agg(to_jsonb(m)::text, ' '), '') FROM ops_alert_marks m) AS t`,
    );
    expect(dump.rows[0]!.t).not.toContain(password);
  });
});
