import { BankLinkSession, PayoutAccountOverview, REAUTH_HEADER } from '@tickee/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BankLinkService } from '../../src/modules/organizer/bank-link.js';
import { MerchantProvisioner } from '../../src/modules/organizer/merchant-provisioning.js';
import { PayoutAccountService } from '../../src/modules/organizer/payout-account.service.js';
import { TINGEE_MASTER } from '../../src/modules/tingee/index.js';
import { DATABASE } from '../../src/platform/db/index.js';
import { BOSS } from '../../src/platform/jobs/index.js';
import { TEST_MASTER } from '../helpers.js';
import { createHarness, reauthToken, signUp, type Harness } from '../identity/harness.js';
import { fakeAccount, startTingeeFake, type TingeeFake } from '../tingee-fake/server.js';
import { DefaultPayoutQueues } from '../../src/modules/organizer/payout-default-jobs.js';
import {
  accountRows,
  bankLinkOrg,
  defaultChangeJobs,
  expectError,
  type BankLinkOrg,
} from './bank-link-fixtures.js';
import { signUpOrgMember } from './org-fixtures.js';

/*
 * Task 5 (đợt 2): BTC liên kết tài khoản nhận tiền bằng Bank Link: `link-session` (tạo phiên), `sync` (sau khi SDK báo
 * thành công) và `GET` tổng quan. Trên Tingee fake chế độ Master (server HTTP thật) và Postgres thật. Webhook ở
 * `test/payment/bank-link-webhook.test.ts`.
 */

let fake: TingeeFake;
let h: Harness;
let service: BankLinkService;

beforeAll(async () => {
  fake = await startTingeeFake({ merchants: [], master: TEST_MASTER });
  h = await createHarness({ TINGEE_BASE_URL: fake.url });
  service = h.app.get(BankLinkService);
});
afterAll(async () => {
  await h.close();
  await fake.close();
});
beforeEach(() => {
  fake.reset();
  service.forgetBankCodes();
});

const base = (org: BankLinkOrg) => `/v1/orgs/${org.orgId}/payout-account`;
const linkSession = (org: BankLinkOrg, cookie = org.owner.cookie, orgId = org.orgId) =>
  h.http.post(`/v1/orgs/${orgId}/payout-account/link-session`).set('cookie', cookie).send({});
const sync = (org: BankLinkOrg, body: unknown, cookie = org.owner.cookie, orgId = org.orgId) =>
  h.http.post(`/v1/orgs/${orgId}/payout-account/sync`).set('cookie', cookie).send(body as object);

/** Hủy liên kết bằng route thật (có xác nhận lại của Owner). */
const unlink = async (org: BankLinkOrg, accountId: string) => {
  // Token trước, request sau (supertest đóng server dùng chung khi request xác nhận lại xong).
  const token = await reauthToken(h, org.owner);
  return h.http.delete(`/v1/orgs/${org.orgId}/payout-account/${accountId}`).set('cookie', org.owner.cookie).set(REAUTH_HEADER, token);
};

describe('link-session', () => {
  it('BTC chưa có merchant dùng được (conflict, chưa có số điện thoại) → 409 MERCHANT_NOT_READY, không nhắc nhà cung cấp, không gọi tạo phiên', async () => {
    for (const kind of ['conflict', 'no_phone'] as const) {
      const org = await bankLinkOrg(h, fake, kind);
      const res = await linkSession(org);
      const error = expectError(res, 409, 'MERCHANT_NOT_READY');
      // Đúng cho cả `conflict` lẫn chưa có số điện thoại: không nhắc nhà cung cấp, không khuyên thử lại.
      expect(error.message).not.toMatch(/tingee|thử lại/i);
    }
    expect(fake.calls('/v1/create-bank-link-session')).toHaveLength(0);
  });

  it('BTC chưa mở merchant nhưng mở được ngay: ensure chạy một lần rồi trả phiên', async () => {
    const org = await bankLinkOrg(h, fake, 'none');
    const res = await linkSession(org);
    expect(res.status, res.text).toBe(200);
    const merchants = await h.db.pool.query('SELECT tingee_merchant_id, tingee_merchant_state FROM organizations WHERE id = $1', [org.orgId]);
    expect(merchants.rows[0].tingee_merchant_state).toBe('ready');
    expect(fake.calls('/v1/create-bank-link-session')[0]!.body).toMatchObject({ merchantId: Number(merchants.rows[0].tingee_merchant_id) });
  });

  it('ready → url nguyên văn của nhà cung cấp và scriptUrl suy từ TINGEE_BASE_URL; metadata chỉ có organizationId; chặn VietinBank theo mã ngân hàng', async () => {
    const org = await bankLinkOrg(h, fake);
    const res = await linkSession(org);
    expect(res.status, res.text).toBe(200);
    const session = BankLinkSession.parse(res.body);
    expect(session.url).toMatch(new RegExp(`^${fake.url}/bank-link/[0-9a-f-]{36}$`));
    expect(session.scriptUrl).toBe(`${fake.url}/js/tingee-bank-link.js`);
    const [request] = fake.calls('/v1/create-bank-link-session');
    expect(request!.body).toEqual({
      merchantId: org.merchantId,
      disallowedBanks: ['ICB'],
      metadata: JSON.stringify({ organizationId: org.orgId }),
    });
    expect(request!.signatureValid).toBe(true);
    expect(request!.clientId).toBe(TEST_MASTER.clientId);
  });

  it('mã ngân hàng nhớ đệm: nhiều lần tạo phiên chỉ tra danh sách một lần; tra không được hoặc không có VietinBank → bỏ disallowedBanks', async () => {
    const org = await bankLinkOrg(h, fake);
    await linkSession(org).expect(200);
    await linkSession(org).expect(200);
    expect(fake.calls('/v1/get-banks')).toHaveLength(1);

    service.forgetBankCodes();
    fake.master.banks.length = 0;
    await linkSession(org).expect(200);
    expect(fake.calls('/v1/create-bank-link-session').at(-1)!.body).not.toHaveProperty('disallowedBanks');
  });

  it('tra danh sách ngân hàng ném lỗi → vẫn tạo được phiên, không có disallowedBanks', async () => {
    const org = await bankLinkOrg(h, fake);
    const spy = vi.spyOn(h.app.get(TINGEE_MASTER), 'listBanks').mockRejectedValue(new Error('hỏng'));
    try {
      const res = await linkSession(org);
      expect(res.status, res.text).toBe(200);
    } finally {
      spy.mockRestore();
    }
    expect(fake.calls('/v1/create-bank-link-session').at(-1)!.body).not.toHaveProperty('disallowedBanks');
  });

  it('nhà cung cấp lỗi khi tạo phiên → 503 PAYMENT_PROVIDER_UNAVAILABLE, thông điệp trung tính', async () => {
    const org = await bankLinkOrg(h, fake);
    fake.master.replies.push({ code: '9999', message: 'Tingee nội bộ lỗi key Master', httpStatus: 500 });
    const res = await linkSession(org);
    const error = expectError(res, 503, 'PAYMENT_PROVIDER_UNAVAILABLE');
    expect(res.text).not.toMatch(/tingee|master/i);
    expect(error.message).toBeTruthy();
  });

  it('Thành viên Sự kiện (manager) → 403 FORBIDDEN_ROLE; người ngoài → 403 NOT_A_MEMBER', async () => {
    const org = await bankLinkOrg(h, fake);
    const member = await signUpOrgMember(h, org.orgId, org.owner);
    expectError(await linkSession(org, member.cookie), 403, 'FORBIDDEN_ROLE');
    expectError(await sync(org, { vaAccountNumber: '1' }, member.cookie), 403, 'FORBIDDEN_ROLE');
    const outsider = await signUp(h);
    expectError(await linkSession(org, outsider.cookie), 403, 'NOT_A_MEMBER');
  });

  it('TINGEE_BANK_LINK_REQUIRES_SHOP bật: ensureShop rồi lưu shopId, gửi shopId; lần sau dùng lại shopId đã lưu', async () => {
    const org = await bankLinkOrg(h, fake);
    const withShop = new BankLinkService(
      h.app.get(DATABASE),
      h.app.get(TINGEE_MASTER),
      h.app.get(MerchantProvisioner),
      h.app.get(BOSS),
      h.app.get(DefaultPayoutQueues),
      h.app.get(PayoutAccountService),
      { baseUrl: fake.url, requiresShop: true },
    );
    const ctx = { organizationId: org.orgId, userId: org.owner.userId } as never;
    await withShop.linkSession(ctx);
    await withShop.linkSession(ctx);
    const sessions = fake.calls('/v1/create-bank-link-session');
    expect(sessions[0]!.body.shopId).toEqual(expect.any(Number));
    expect(sessions[1]!.body.shopId).toBe(sessions[0]!.body.shopId);
    expect(fake.calls('/v1/shop/create-or-update')).toHaveLength(1);
    const stored = await h.db.pool.query('SELECT tingee_shop_id FROM organizations WHERE id = $1', [org.orgId]);
    expect(Number(stored.rows[0].tingee_shop_id)).toBe(sessions[0]!.body.shopId);
  });
});

describe('sync', () => {
  it('VA active của đúng merchant → một tài khoản, là mặc định, không gắn credential, lưu id số tài khoản, có một job email', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const res = await sync(org, { vaAccountNumber: account.vaAccountNumber });
    expect(res.status, res.text).toBe(200);
    const overview = PayoutAccountOverview.parse(res.body);
    expect(overview.merchant).toBe('ready');
    expect(overview.platformPaused).toBe(false);
    expect(overview.accounts).toHaveLength(1);
    expect(overview.accounts[0]).toMatchObject({ vaAccountNumber: account.vaAccountNumber, isDefault: true, blocked: false });
    const rows = await accountRows(h, org.orgId);
    expect(rows).toEqual([
      expect.objectContaining({
        va: account.vaAccountNumber,
        isDefault: true,
        credentialId: null,
        accountNumberId: account.merchantAccountNumberId,
        createdBy: org.owner.userId,
      }),
    ]);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });

  it('gọi lại → vẫn một dòng, không thêm email', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    await sync(org, { vaAccountNumber: account.vaAccountNumber }).expect(200);
    const again = await sync(org, { vaAccountNumber: account.vaAccountNumber });
    expect(again.status, again.text).toBe(200);
    expect(PayoutAccountOverview.parse(again.body).accounts).toHaveLength(1);
    expect(await accountRows(h, org.orgId)).toHaveLength(1);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });

  it('VA của merchant khác, VA bịa, VA inactive → 404 PAYOUT_ACCOUNT_UNAVAILABLE, không có dòng nào', async () => {
    const org = await bankLinkOrg(h, fake);
    const other = await bankLinkOrg(h, fake);
    const theirs = fake.master.addAccount(other.merchantId!, fakeAccount());
    const inactive = fake.master.addAccount(org.merchantId!, fakeAccount({ status: 'inactive' }));
    for (const va of [theirs.vaAccountNumber, '0000000000', inactive.vaAccountNumber]) {
      expectError(await sync(org, { vaAccountNumber: va }), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
    }
    expect(await accountRows(h, org.orgId)).toEqual([]);
    expect(await accountRows(h, other.orgId)).toEqual([]);
  });

  it('server chỉ tin vaAccountNumber: trường khác của body (merchantId, orgId, bankBin) bị bỏ qua', async () => {
    const org = await bankLinkOrg(h, fake);
    const other = await bankLinkOrg(h, fake);
    const theirs = fake.master.addAccount(other.merchantId!, fakeAccount());
    const res = await sync(org, { vaAccountNumber: theirs.vaAccountNumber, merchantId: other.merchantId, organizationId: other.orgId });
    expectError(res, 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
    expect(await accountRows(h, org.orgId)).toEqual([]);
    // Body `{}` giờ hợp lệ (api tự tìm tài khoản vừa liên kết, xem nhóm test bên dưới); số VA rỗng vẫn bị từ chối.
    expectError(await sync(org, { vaAccountNumber: '  ' }), 400, 'VALIDATION_FAILED');
  });

  it('BTC conflict hoặc chưa mở merchant không liên kết được dù biết số VA của merchant đang chờ', async () => {
    const org = await bankLinkOrg(h, fake, 'conflict');
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    expectError(await sync(org, { vaAccountNumber: account.vaAccountNumber }), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
    const none = await bankLinkOrg(h, fake, 'none');
    expectError(await sync(none, { vaAccountNumber: account.vaAccountNumber }), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
    expect(await accountRows(h, org.orgId)).toEqual([]);
    expect(await accountRows(h, none.orgId)).toEqual([]);
    expect(fake.calls('/v1/get-va-paging').filter((c) => c.body.merchantId === org.merchantId)).toHaveLength(0);
  });

  it('VietinBank → 400 BANK_NOT_SUPPORTED, không có dòng', async () => {
    const org = await bankLinkOrg(h, fake);
    const vietin = fake.master.addAccount(org.merchantId!, fakeAccount({ bankName: 'VietinBank', bankBin: '970415' }));
    expectError(await sync(org, { vaAccountNumber: vietin.vaAccountNumber }), 400, 'BANK_NOT_SUPPORTED');
    expect(await accountRows(h, org.orgId)).toEqual([]);
  });

  it('tài khoản thứ hai không thành mặc định và không gửi thêm email', async () => {
    const org = await bankLinkOrg(h, fake);
    const first = fake.master.addAccount(org.merchantId!, fakeAccount());
    const second = fake.master.addAccount(org.merchantId!, fakeAccount());
    await sync(org, { vaAccountNumber: first.vaAccountNumber }).expect(200);
    const res = await sync(org, { vaAccountNumber: second.vaAccountNumber });
    expect(res.status, res.text).toBe(200);
    const rows = await accountRows(h, org.orgId);
    expect(rows.map((r) => [r.va, r.isDefault])).toEqual([
      [first.vaAccountNumber, true],
      [second.vaAccountNumber, false],
    ]);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });

  describe('không kèm số VA (cửa sổ liên kết đóng mà web không nhận được số)', () => {
    const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
    const linkedAt = (m: number, overrides: Record<string, unknown> = {}) => fakeAccount({ creationTime: minutesAgo(m), ...overrides });

    it('tài khoản vừa liên kết ở nhà cung cấp → được kích hoạt, là mặc định, một job email', async () => {
      const org = await bankLinkOrg(h, fake);
      const account = fake.master.addAccount(org.merchantId!, linkedAt(2));
      const res = await sync(org, {});
      expect(res.status, res.text).toBe(200);
      expect(PayoutAccountOverview.parse(res.body).accounts).toEqual([
        expect.objectContaining({ vaAccountNumber: account.vaAccountNumber, isDefault: true }),
      ]);
      expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
    });

    it('hai tài khoản vừa liên kết (liên kết hai lần) → cả hai, cái liên kết trước là mặc định; gọi lại không thêm dòng', async () => {
      const org = await bankLinkOrg(h, fake);
      const later = fake.master.addAccount(org.merchantId!, linkedAt(1));
      const earlier = fake.master.addAccount(org.merchantId!, linkedAt(3));
      await sync(org, {}).expect(200);
      const rows = await accountRows(h, org.orgId);
      expect(rows.map((r) => [r.va, r.isDefault])).toEqual([
        [earlier.vaAccountNumber, true],
        [later.vaAccountNumber, false],
      ]);
      expectError(await sync(org, {}), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
      expect(await accountRows(h, org.orgId)).toHaveLength(2);
      expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
    });

    it('không tự thêm tài khoản cũ: liên kết quá 60 phút trước, giờ không có độ lệch múi giờ, thiếu giờ → 404, không có dòng', async () => {
      const org = await bankLinkOrg(h, fake);
      fake.master.addAccount(org.merchantId!, linkedAt(61));
      fake.master.addAccount(org.merchantId!, fakeAccount({ creationTime: new Date().toISOString().replace('Z', '') }));
      fake.master.addAccount(org.merchantId!, fakeAccount({ creationTime: undefined }));
      expectError(await sync(org, {}), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
      expect(await accountRows(h, org.orgId)).toEqual([]);
    });

    it('không đưa lại tài khoản Owner đã hủy liên kết, không lấy tài khoản của merchant khác', async () => {
      const org = await bankLinkOrg(h, fake);
      const other = await bankLinkOrg(h, fake);
      fake.master.addAccount(other.merchantId!, linkedAt(1));
      const account = fake.master.addAccount(org.merchantId!, linkedAt(2));
      await sync(org, {}).expect(200);
      const [row] = await accountRows(h, org.orgId);
      expect((await unlink(org, row!.id)).status).toBe(200);
      expectError(await sync(org, {}), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
      const rows = await accountRows(h, org.orgId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ va: account.vaAccountNumber, retired: true });
    });

    it('chỉ có VietinBank vừa liên kết → 400 BANK_NOT_SUPPORTED; có thêm ngân hàng khác → 200 chỉ với tài khoản đó', async () => {
      const org = await bankLinkOrg(h, fake);
      fake.master.addAccount(org.merchantId!, linkedAt(2, { bankName: 'VietinBank', bankBin: '970415' }));
      expectError(await sync(org, {}), 400, 'BANK_NOT_SUPPORTED');
      const ok = fake.master.addAccount(org.merchantId!, linkedAt(1));
      await sync(org, {}).expect(200);
      expect((await accountRows(h, org.orgId)).map((r) => r.va)).toEqual([ok.vaAccountNumber]);
    });

    it('BTC chưa có merchant dùng được → 404; nhà cung cấp lỗi → 503 trung tính', async () => {
      expectError(await sync(await bankLinkOrg(h, fake, 'conflict'), {}), 404, 'PAYOUT_ACCOUNT_UNAVAILABLE');
      const org = await bankLinkOrg(h, fake);
      fake.master.addAccount(org.merchantId!, linkedAt(1));
      fake.master.replies.push({ code: '500' });
      const down = await sync(org, {});
      expectError(down, 503, 'PAYMENT_PROVIDER_UNAVAILABLE');
      expect(down.text).not.toMatch(/tingee/i);
      expect(await accountRows(h, org.orgId)).toEqual([]);
    });
  });

  it('VA từng hủy liên kết (qua route hủy thật) → dòng mới, dòng cũ vẫn retired_at', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    await sync(org, { vaAccountNumber: account.vaAccountNumber }).expect(200);
    const [first] = await accountRows(h, org.orgId);
    expect((await unlink(org, first!.id)).status).toBe(200);
    const res = await sync(org, { vaAccountNumber: account.vaAccountNumber });
    expect(res.status, res.text).toBe(200);
    const rows = await accountRows(h, org.orgId);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: first!.id, retired: true, isDefault: false });
    expect(rows[1]).toMatchObject({ retired: false, isDefault: true });
  });

  it('hai VA KHÁC nhau sync đồng thời khi chưa có tài khoản nào → hai dòng, đúng một mặc định, đúng một job email', async () => {
    const org = await bankLinkOrg(h, fake);
    const a = fake.master.addAccount(org.merchantId!, fakeAccount());
    const b = fake.master.addAccount(org.merchantId!, fakeAccount());
    const results = await Promise.all([sync(org, { vaAccountNumber: a.vaAccountNumber }), sync(org, { vaAccountNumber: b.vaAccountNumber })]);
    for (const res of results) expect(res.status, res.text).toBe(200);
    const rows = await accountRows(h, org.orgId);
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.isDefault)).toHaveLength(1);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });

  it('hai sync đồng thời cùng một VA → một dòng, một job email', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    const results = await Promise.all([1, 2, 3, 4].map(() => sync(org, { vaAccountNumber: account.vaAccountNumber })));
    for (const res of results) expect(res.status, res.text).toBe(200);
    expect(await accountRows(h, org.orgId)).toHaveLength(1);
    expect(await defaultChangeJobs(h, org.orgId)).toHaveLength(1);
  });

  it('nhà cung cấp lỗi → 503 PAYMENT_PROVIDER_UNAVAILABLE, thông điệp trung tính, không có dòng', async () => {
    const org = await bankLinkOrg(h, fake);
    const account = fake.master.addAccount(org.merchantId!, fakeAccount());
    fake.master.replies.push({ code: '97', message: 'Sai chữ ký key Master Tingee' });
    const res = await sync(org, { vaAccountNumber: account.vaAccountNumber });
    expectError(res, 503, 'PAYMENT_PROVIDER_UNAVAILABLE');
    expect(res.text).not.toMatch(/tingee|master/i);
    expect(await accountRows(h, org.orgId)).toEqual([]);
  });
});

describe('GET tổng quan', () => {
  it('merchant theo trạng thái; vẫn trả lời khi nhà cung cấp lỗi (pending)', async () => {
    const ready = await bankLinkOrg(h, fake);
    const conflict = await bankLinkOrg(h, fake, 'conflict');
    const noPhone = await bankLinkOrg(h, fake, 'no_phone');
    const get = async (org: BankLinkOrg) => {
      const res = await h.http.get(base(org)).set('cookie', org.owner.cookie);
      expect(res.status, res.text).toBe(200);
      return PayoutAccountOverview.parse(res.body);
    };
    expect((await get(ready)).merchant).toBe('ready');
    expect((await get(conflict)).merchant).toBe('conflict');
    expect((await get(noPhone)).merchant).toBe('phone_required');

    const pending = await bankLinkOrg(h, fake, 'none');
    fake.master.replies.push({ code: '9999', httpStatus: 500 });
    expect((await get(pending)).merchant).toBe('pending');
  });

  it('gọi ensure trước khi trả: BTC chưa mở merchant được mở ngay', async () => {
    const org = await bankLinkOrg(h, fake, 'none');
    const res = await h.http.get(base(org)).set('cookie', org.owner.cookie).expect(200);
    expect(PayoutAccountOverview.parse(res.body).merchant).toBe('ready');
  });

  it('blocked: tài khoản VietinBank có sẵn trong DB được đánh dấu blocked', async () => {
    const org = await bankLinkOrg(h, fake);
    await h.db.pool.query(
      `INSERT INTO payout_accounts (organization_id, va_account_number, bank_bin, bank_name, account_type, account_last4, account_name, created_by, is_default)
       VALUES ($1, '9600000001', '970415', 'VietinBank', 'personal-account', '0001', 'A', $2, true)`,
      [org.orgId, org.owner.userId],
    );
    const res = await h.http.get(base(org)).set('cookie', org.owner.cookie).expect(200);
    expect(PayoutAccountOverview.parse(res.body).accounts[0]!.blocked).toBe(true);
  });
});

describe('cách ly BTC', () => {
  it('Owner của A gọi link-session và sync với orgId của B → NOT_A_MEMBER', async () => {
    const a = await bankLinkOrg(h, fake);
    const b = await bankLinkOrg(h, fake);
    expectError(await linkSession(a, a.owner.cookie, b.orgId), 403, 'NOT_A_MEMBER');
    expectError(await sync(a, { vaAccountNumber: '1' }, a.owner.cookie, b.orgId), 403, 'NOT_A_MEMBER');
  });
});
