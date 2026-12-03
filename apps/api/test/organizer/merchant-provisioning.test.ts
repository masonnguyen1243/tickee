import { randomUUID } from 'node:crypto';
import { ErrorResponse } from '@tickee/contracts';
import pg from 'pg';
import { sql } from 'drizzle-orm';
import { OpsAlerts } from '../../src/platform/alerts/index.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  isCreatedByUs,
  MERCHANT_CREATION_SKEW_MS,
  MerchantProvisioner,
  merchantCodeOf,
} from '../../src/modules/organizer/merchant-provisioning.js';
import { MERCHANT_CLAIM_TTL_SECONDS, PROVIDER_PHASE_BUDGET_MS } from '../../src/modules/organizer/merchant-provisioning.js';
import { merchantIdOf, organizationOfMerchant } from '../../src/modules/organizer/index.js';
import {
  HttpTingeeMasterClient,
  TINGEE_MASTER,
  TINGEE_MERCHANT_CREATE_PATH,
  type MasterMerchantInfo,
  type MasterMerchantInput,
} from '../../src/modules/tingee/index.js';
import { databaseUrl, TEST_MASTER, uniquePhone } from '../helpers.js';
import { createHarness, signUp, type Harness } from '../identity/harness.js';
import { startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';

/*
 * Mở merchant con cho BTC (Task 3 đợt 2): `MerchantProvisioner.ensure` trên Postgres thật và Tingee fake chế độ Master.
 * `ready` chỉ khi có bằng chứng (merchant đúng `tingee_verified_merchant_id`, `code` khớp, hoặc vừa tạo: thời gian có
 * múi giờ trong khoảng cho phép, đúng tên, không BTC nào khác cùng SĐT) hoặc admin duyệt; còn lại là `conflict`.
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
  conflict_id: string | null;
  phone: string | null;
  since: string | null;
};
const ORG_NAME = 'BTC thử merchant';
async function insertOrg(phone: string | null, extra: { verifiedMerchantId?: number } = {}): Promise<string> {
  const rows = await h.db.orm.execute<{ id: string }>(
    sql`INSERT INTO organizations (name, contact_phone, tingee_verified_merchant_id)
        VALUES (${ORG_NAME}, ${phone}, ${extra.verifiedMerchantId ?? null}) RETURNING id`,
  );
  return rows.rows[0]!.id;
}
const rawSet = (orgId: string, state: 'ready' | 'conflict', merchantId: number) =>
  h.db.orm.execute(
    state === 'ready'
      ? sql`UPDATE organizations SET tingee_merchant_state = 'ready', tingee_merchant_id = ${merchantId} WHERE id = ${orgId}`
      : sql`UPDATE organizations SET tingee_merchant_state = 'conflict', tingee_conflict_merchant_id = ${merchantId},
                   tingee_merchant_conflict_since = now() WHERE id = ${orgId}`,
  );
async function rowOf(orgId: string): Promise<OrgRow> {
  const rows = await h.db.orm.execute<OrgRow>(
    sql`SELECT tingee_merchant_state AS state, tingee_merchant_id::text AS merchant_id,
               tingee_conflict_merchant_id::text AS conflict_id, contact_phone AS phone,
               tingee_merchant_conflict_since::text AS since FROM organizations WHERE id = ${orgId}`,
  );
  return rows.rows[0]!;
}
/** Merchant có sẵn từ lâu (không do lần tạo này): `creationTime` cũ. */
const OLD = () => new Date(Date.now() - 24 * 3_600_000);
let seq = 7_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
const nextMerchantId = () => (seq += 1);
type ClaimState = 'none' | 'held' | 'expired';
async function claimState(orgId: string): Promise<ClaimState> {
  const rows = await h.db.orm.execute<{ s: ClaimState }>(
    sql`SELECT CASE WHEN tingee_merchant_claim_until IS NULL THEN 'none'
                    WHEN tingee_merchant_claim_until > now() THEN 'held' ELSE 'expired' END AS s
        FROM organizations WHERE id = ${orgId}`,
  );
  return rows.rows[0]!.s;
}
const expireClaim = (orgId: string) =>
  h.db.orm.execute(sql`UPDATE organizations SET tingee_merchant_claim_until = now() - interval '1 second' WHERE id = ${orgId}`);
const holdClaim = (orgId: string) =>
  h.db.orm.execute(sql`UPDATE organizations SET tingee_merchant_claim_until = now() + interval '1 hour' WHERE id = ${orgId}`);
const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i += 1) await new Promise((r) => setTimeout(r, 25));
  expect(check()).toBe(true);
};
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

  it('Tingee trả merchant có sẵn (creationTime cũ) → conflict, id ở cột chờ duyệt, có audit và cảnh báo', async () => {
    const phone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: phone, code: 'CUA-NGUOI-KHAC', creationTime: OLD() });
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    const row = await rowOf(orgId);
    expect(row.state).toBe('conflict');
    // BTC chưa được chứng minh không giữ mã merchant ở `tingee_merchant_id`, chỉ ở cột chờ duyệt.
    expect(row.merchant_id).toBeNull();
    expect(row.conflict_id).toBe(String(existing.merchantId));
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

  it('tingee_verified_merchant_id = M và nhà cung cấp trả đúng M (creationTime cũ) → ready', async () => {
    const phone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const orgId = await insertOrg(phone, { verifiedMerchantId: existing.merchantId });
    expect(await provisioner.ensure(orgId)).toBe('ready');
    expect(await rowOf(orgId)).toMatchObject({ state: 'ready', merchant_id: String(existing.merchantId), conflict_id: null });
    expect(await merchantIdOf(h.db.orm, orgId)).toBe(existing.merchantId);
    expect(await organizationOfMerchant(h.db.orm, existing.merchantId)).toBe(orgId);
    expect(await conflictAudits(orgId)).toBe(0);
  });

  it('tingee_verified_merchant_id = M nhưng nhà cung cấp trả merchant cũ khác → conflict', async () => {
    const phone = uniquePhone();
    const stranger = fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const mine = fake.master.addMerchant({ phoneNumber: uniquePhone(), creationTime: OLD() });
    const orgId = await insertOrg(phone, { verifiedMerchantId: mine.merchantId });
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect(await rowOf(orgId)).toMatchObject({ state: 'conflict', merchant_id: null, conflict_id: String(stranger.merchantId) });
  });

  it('findMerchant null nhưng M đúng tingee_verified_merchant_id → ready (bằng chứng không cần danh sách)', async () => {
    const phone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: phone, creationTime: OLD() });
    master.find = async () => null;
    const orgId = await insertOrg(phone, { verifiedMerchantId: existing.merchantId });
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('findMerchant trả null → conflict (kể cả khi merchantId đã tạo)', async () => {
    master.find = async () => null;
    const orgId = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect((await rowOf(orgId)).state).toBe('conflict');
  });

  it('Tingee lỗi 500 → pending, DB không đổi; lần sau thử lại được', async () => {
    const orgId = await insertOrg(uniquePhone());
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(await rowOf(orgId)).toMatchObject({ state: 'none', merchant_id: null, conflict_id: null, since: null });
    // Lỗi sau khi yêu cầu tạo đã gửi: quyền gọi giữ tới khi tự hết hạn (lần thử ngay sau đó không tạo thêm merchant).
    expect(await claimState(orgId)).toBe('held');
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(createCalls()).toHaveLength(1);
    await expireClaim(orgId);
    expect(await provisioner.ensure(orgId)).toBe('ready');
    expect(await claimState(orgId)).toBe('none');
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
    await rawSet(readyOrg, 'ready', nextMerchantId());
    await rawSet(conflictOrg, 'conflict', nextMerchantId());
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
    // Nhà cung cấp không chống trùng khi hai lời gọi tạo đồng thời: chỉ một yêu cầu được gửi.
    expect(createCalls()).toHaveLength(1);
    expect([...fake.master.merchants.values()].filter((m) => m.phoneNumber === phone)).toHaveLength(1);
    const row = await rowOf(orgId);
    expect(row.state).toBe('ready');
    expect(row.merchant_id).not.toBeNull();
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('hai BTC nhận cùng merchantId → BTC sau conflict, id chỉ ở cột chờ duyệt', async () => {
    const first = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(first)).toBe('ready');
    const firstId = Number((await rowOf(first)).merchant_id);
    // BTC thứ hai: Tingee (giả) trả lại đúng merchant của BTC thứ nhất, kể cả khi `code` khớp.
    master.createdId = () => firstId;
    master.find = async () => ({ merchantId: firstId, name: ORG_NAME, code: merchantCodeOf(second), creationTime: new Date() });
    const second = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(second)).toBe('conflict');
    expect(await rowOf(second)).toMatchObject({ state: 'conflict', merchant_id: null, conflict_id: String(firstId) });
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
      await rawSet(orgId, 'conflict', 1);
    };
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect((await rowOf(orgId)).merchant_id).toBeNull();
  });

  it('có bằng chứng nhưng BTC ready khác đã giữ số (unique index) → conflict, id ở cột chờ duyệt', async () => {
    const phone = uniquePhone();
    const holder = await insertOrg(phone);
    await rawSet(holder, 'ready', nextMerchantId());
    const existing = fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const orgId = await insertOrg(phone, { verifiedMerchantId: existing.merchantId });
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect(await rowOf(orgId)).toMatchObject({ state: 'conflict', merchant_id: null, conflict_id: String(existing.merchantId) });
    expect((await rowOf(holder)).state).toBe('ready');
  });

  it('cuộc đua: merchantId vừa thuộc BTC khác (qua được kiểm tra trước, thua ở unique constraint) → conflict, id ở cột chờ duyệt', async () => {
    const phone = uniquePhone();
    const existing = fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const orgId = await insertOrg(phone, { verifiedMerchantId: existing.merchantId });
    const holder = await insertOrg(uniquePhone());
    const client = new pg.Client({ connectionString: databaseUrl() });
    await client.connect();
    try {
      // Người giữ chưa commit nên chưa thấy ở kiểm tra trước; lệnh ghi `ready` của BTC chờ khóa unique rồi thua.
      await client.query('BEGIN');
      await client.query(
        `UPDATE organizations SET tingee_merchant_state = 'ready', tingee_merchant_id = $2 WHERE id = $1`,
        [holder, existing.merchantId],
      );
      const pending = provisioner.ensure(orgId);
      for (let i = 0; i < 100; i += 1) {
        const waiting = await h.db.orm.execute<{ n: string }>(sql`SELECT count(*)::text AS n FROM pg_locks WHERE NOT granted`);
        if (Number(waiting.rows[0]!.n) > 0) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      await client.query('COMMIT');
      expect(await pending).toBe('conflict');
    } finally {
      await client.end();
    }
    expect(await rowOf(orgId)).toMatchObject({ state: 'conflict', merchant_id: null, conflict_id: String(existing.merchantId) });
    expect((await rowOf(holder)).merchant_id).toBe(String(existing.merchantId));
  });

  it('BTC chờ giữ id không chặn chủ thật: A conflict với id M; B có tingee_verified_merchant_id = M → ready', async () => {
    const phoneB = uniquePhone();
    const m = fake.master.addMerchant({ phoneNumber: phoneB, creationTime: OLD() });
    const a = await insertOrg(uniquePhone());
    await rawSet(a, 'conflict', m.merchantId);
    const b = await insertOrg(phoneB, { verifiedMerchantId: m.merchantId });
    expect(await provisioner.ensure(b)).toBe('ready');
    expect(await rowOf(b)).toMatchObject({ state: 'ready', merchant_id: String(m.merchantId) });
    expect((await rowOf(a)).state).toBe('conflict');
  });

  it('ràng buộc CHECK: ready không id, none có id, id chờ duyệt ngoài conflict đều bị từ chối', async () => {
    const orgId = await insertOrg(uniquePhone());
    const attempt = (query: ReturnType<typeof sql>) =>
      h.db.orm.execute(query).then(() => 'accepted', () => 'rejected');
    expect(await attempt(sql`UPDATE organizations SET tingee_merchant_state = 'ready' WHERE id = ${orgId}`)).toBe('rejected');
    expect(await attempt(sql`UPDATE organizations SET tingee_merchant_id = ${nextMerchantId()} WHERE id = ${orgId}`)).toBe('rejected');
    expect(await attempt(sql`UPDATE organizations SET tingee_conflict_merchant_id = ${nextMerchantId()} WHERE id = ${orgId}`)).toBe('rejected');
    expect(
      await attempt(sql`UPDATE organizations SET tingee_merchant_state = 'conflict', tingee_merchant_id = ${nextMerchantId()} WHERE id = ${orgId}`),
    ).toBe('rejected');
    expect(await rowOf(orgId)).toMatchObject({ state: 'none', merchant_id: null, conflict_id: null });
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
    expect(await rowOf(orgId)).toMatchObject({ state: 'conflict', merchant_id: null, conflict_id: String(existing.merchantId) });
    const newPhone = uniquePhone();
    const before = createCalls().length;
    await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: newPhone }).expect(200);
    const row = await rowOf(orgId);
    expect(row.state).toBe('ready');
    expect(row.merchant_id).not.toBe(String(existing.merchantId));
    expect(row.conflict_id).toBeNull();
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

  it('đổi SĐT khi conflict mà nhà cung cấp không tới được → none, cả hai cột id null, pending', async () => {
    const owner = await signUp(h);
    const oldPhone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: oldPhone, code: 'CU', creationTime: OLD() });
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC J', contactPhone: oldPhone }).expect(201)).body.id as string;
    expect((await rowOf(orgId)).conflict_id).not.toBeNull();
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: uniquePhone() }).expect(200);
    expect(await rowOf(orgId)).toMatchObject({ state: 'none', merchant_id: null, conflict_id: null, since: null });
  });

  it('BTC đã có tingee_verified_merchant_id đổi SĐT sang số của người khác → conflict (bằng chứng gắn với merchant, không gắn với số)', async () => {
    const owner = await signUp(h);
    const oldPhone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: oldPhone, code: 'CU', creationTime: OLD() });
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC K', contactPhone: oldPhone }).expect(201)).body.id as string;
    await h.db.orm.execute(sql`UPDATE organizations SET tingee_verified_merchant_id = ${nextMerchantId()} WHERE id = ${orgId}`);
    const victimPhone = uniquePhone();
    const victim = fake.master.addMerchant({ phoneNumber: victimPhone, code: 'CUA-NAN-NHAN', creationTime: OLD() });
    await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: victimPhone }).expect(200);
    expect(await rowOf(orgId)).toMatchObject({ state: 'conflict', merchant_id: null, conflict_id: String(victim.merchantId) });
    expect(await merchantIdOf(h.db.orm, orgId)).toBeNull();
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
  const found = (code: string | null, creationTime: Date | null, name: string | null = ORG_NAME) => async (id: number) => ({
    merchantId: id,
    name,
    code,
    creationTime,
  });
  /** Sửa merchant vừa tạo trong fake (sau `createMerchant`, trước `findMerchant`). */
  const tamper = (change: (m: { name: string; creationTime: string }) => void) => {
    master.afterCreate = async () => {
      change([...fake.master.merchants.values()].at(-1)!);
    };
  };

  it('danh sách không có code, creationTime mới, đúng tên → ready; tìm theo SĐT (filter)', async () => {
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

  it('creationTime ở tương lai quá 120 giây → conflict (không có chặn trên thì mọi giờ tương lai là bằng chứng)', async () => {
    tamper((m) => (m.creationTime = new Date(Date.now() + 10 * 60_000).toISOString()));
    const orgId = await insertOrg(uniquePhone());
    expect(await provisioner.ensure(orgId)).toBe('conflict');
  });

  it('creationTime không có múi giờ → conflict (không đoán múi giờ)', async () => {
    tamper((m) => (m.creationTime = new Date().toISOString().replace('Z', '')));
    expect(await provisioner.ensure(await insertOrg(uniquePhone()))).toBe('conflict');
  });

  it('creationTime mới nhưng tên trong danh sách khác tên đã gửi → conflict', async () => {
    tamper((m) => (m.name = 'Tên khác hẳn'));
    expect(await provisioner.ensure(await insertOrg(uniquePhone()))).toBe('conflict');
  });

  it('mới, đúng tên, nhưng BTC khác (none) trong Tickee có cùng SĐT → conflict', async () => {
    const phone = uniquePhone();
    await insertOrg(phone);
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('conflict');
  });

  it('có code khác dù creationTime mới → conflict; code đúng → ready (danh sách dạng with_code)', async () => {
    fake.master.listingShape = 'with_code';
    const phone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: phone, code: 'CUA-NGUOI-KHAC' });
    expect(await provisioner.ensure(await insertOrg(phone))).toBe('conflict');
    expect(await provisioner.ensure(await insertOrg(uniquePhone()))).toBe('ready');
  });

  it('có code đúng nhưng creationTime cũ và BTC khác cùng SĐT vẫn ready (code là bằng chứng)', async () => {
    const phone = uniquePhone();
    await insertOrg(phone);
    const orgId = await insertOrg(phone);
    master.find = (id) => found(merchantCodeOf(orgId), OLD())(id);
    expect(await provisioner.ensure(orgId)).toBe('ready');
  });

  it('isCreatedByUs: khoảng [bắt đầu - 120 s, bây giờ + 120 s], tên, code', () => {
    const t0 = 1_700_000_000_000;
    const expected = { code: 'TK', name: ORG_NAME, startedAt: t0, now: t0 + 1_000 };
    const at = (ms: number, name: string | null = ORG_NAME) => ({ name, code: null, creationTime: new Date(ms) });
    expect(isCreatedByUs(at(t0 - MERCHANT_CREATION_SKEW_MS), expected)).toBe(true);
    expect(isCreatedByUs(at(t0 - MERCHANT_CREATION_SKEW_MS - 1), expected)).toBe(false);
    expect(isCreatedByUs(at(expected.now + MERCHANT_CREATION_SKEW_MS), expected)).toBe(true);
    expect(isCreatedByUs(at(expected.now + MERCHANT_CREATION_SKEW_MS + 1), expected)).toBe(false);
    expect(isCreatedByUs(at(t0, `  ${ORG_NAME} `), expected)).toBe(true);
    expect(isCreatedByUs(at(t0, 'khác'), expected)).toBe(false);
    expect(isCreatedByUs(at(t0, null), expected)).toBe(false);
    expect(isCreatedByUs(null, expected)).toBe(false);
    expect(isCreatedByUs({ name: ORG_NAME, code: null, creationTime: null }, expected)).toBe(false);
    expect(isCreatedByUs({ name: ORG_NAME, code: 'KHAC', creationTime: new Date(t0) }, expected)).toBe(false);
    expect(isCreatedByUs({ name: ORG_NAME, code: 'TK', creationTime: null }, expected)).toBe(true);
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

describe('mỗi BTC chỉ một lời gọi tạo merchant tại một thời điểm', () => {
  it('TTL của quyền gọi lớn hơn thời gian tối đa của phần gọi nhà cung cấp', () => {
    expect(MERCHANT_CLAIM_TTL_SECONDS * 1000).toBeGreaterThan(PROVIDER_PHASE_BUDGET_MS);
  });

  it('hai tiến trình (hai MerchantProvisioner) đồng thời → đúng một yêu cầu tạo; một ready, một pending; sau đó ready', async () => {
    const other = new MerchantProvisioner(h.db, master, h.app.get(OpsAlerts, { strict: false }));
    const orgId = await insertOrg(uniquePhone());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    // Giữ lời gọi đầu bên trong yêu cầu tới nhà cung cấp để hai lần gọi chắc chắn chồng nhau.
    master.afterCreate = () => gate;
    const first = provisioner.ensure(orgId);
    await waitFor(() => createCalls().length === 1);
    const second = await other.ensure(orgId);
    expect(second).toBe('pending');
    release();
    expect(await first).toBe('ready');
    expect(createCalls()).toHaveLength(1);
    expect(await other.ensure(orgId)).toBe('ready');
    expect(await provisioner.ensure(orgId)).toBe('ready');
    expect(createCalls()).toHaveLength(1);
    expect((await rowOf(orgId)).state).toBe('ready');
    expect(await claimState(orgId)).toBe('none');
  });

  it('quyền đã hết hạn → ensure tiếp tục (một yêu cầu tạo); quyền còn hạn do nơi khác giữ → pending, không gọi', async () => {
    const orgId = await insertOrg(uniquePhone());
    await holdClaim(orgId);
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(createCalls()).toHaveLength(0);
    expect(await claimState(orgId)).toBe('held');
    await expireClaim(orgId);
    expect(await provisioner.ensure(orgId)).toBe('ready');
    expect(createCalls()).toHaveLength(1);
    expect(await claimState(orgId)).toBe('none');
  });

  it('ghi kết quả conflict cũng nhả quyền', async () => {
    const phone = uniquePhone();
    fake.master.addMerchant({ phoneNumber: phone, code: 'CU', creationTime: OLD() });
    const orgId = await insertOrg(phone);
    expect(await provisioner.ensure(orgId)).toBe('conflict');
    expect(await claimState(orgId)).toBe('none');
  });

  it('đổi SĐT khi đang giữ quyền → xóa quyền, mở lại ngay với số mới (một yêu cầu tạo, đúng số mới)', async () => {
    const owner = await signUp(h);
    fake.master.replies.push({ code: '9999', message: 'lỗi', httpStatus: 500 });
    const orgId = (await h.http.post('/v1/orgs').set('cookie', owner.cookie).send({ name: 'BTC quyền', contactPhone: uniquePhone() }).expect(201)).body.id as string;
    expect(await claimState(orgId)).toBe('held');
    const before = createCalls().length;
    const newPhone = uniquePhone();
    await h.http.put(`/v1/orgs/${orgId}/contact-phone`).set('cookie', owner.cookie).send({ contactPhone: newPhone }).expect(200);
    expect(createCalls()).toHaveLength(before + 1);
    expect(createCalls().at(-1)!.body).toMatchObject({ phoneNumber: newPhone });
    expect(await rowOf(orgId)).toMatchObject({ state: 'ready', phone: newPhone });
    expect(await claimState(orgId)).toBe('none');
  });

  it('SĐT đổi trong lúc đang gọi nhà cung cấp → bỏ kết quả và không xóa quyền của lần mở mới', async () => {
    const orgId = await insertOrg(uniquePhone());
    const other = uniquePhone();
    master.afterCreate = async () => {
      await h.db.orm.execute(
        sql`UPDATE organizations SET contact_phone = ${other}, tingee_merchant_claim_until = now() + interval '1 hour' WHERE id = ${orgId}`,
      );
    };
    expect(await provisioner.ensure(orgId)).toBe('pending');
    expect(await claimState(orgId)).toBe('held');
  });

  it('HTTP: hai GET payout-account đồng thời cho BTC mới có SĐT → đúng một yêu cầu tạo', async () => {
    const owner = await signUp(h);
    const orgId = await insertOrg(uniquePhone());
    await h.db.orm.execute(sql`INSERT INTO members (organization_id, user_id, role) VALUES (${orgId}, ${owner.userId}, 'owner')`);
    master.afterCreate = () => new Promise((resolve) => setTimeout(resolve, 400));
    const get = () => h.http.get(`/v1/orgs/${orgId}/payout-account`).set('cookie', owner.cookie);
    const [a, b] = await Promise.all([get(), get()]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(createCalls()).toHaveLength(1);
    expect((await rowOf(orgId)).state).toBe('ready');
  });
});
