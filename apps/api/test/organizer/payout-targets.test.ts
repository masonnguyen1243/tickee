import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { payoutRecipientOf, payoutTargetOf } from '../../src/modules/organizer/index.js';
import { createHarness, type Harness } from '../identity/harness.js';
import { paidReadyOrg, type PaidOrg } from '../ordering/order-fixtures.js';

/*
 * Quy tắc chọn tài khoản của Đơn mới (`payoutTargetOf`, `payoutRecipientOf`): tài khoản của Sự kiện nếu còn liên kết,
 * không thì mặc định; không điều kiện credential; chỉ BTC `ready` có target; tài khoản bị chặn vẫn được chọn (`blocked`).
 */

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

/** BTC `ready` có tài khoản mặc định A (từ fixture) và tài khoản B (không mặc định), cả hai không có credential. */
async function org(): Promise<{ own: PaidOrg; aId: string; bId: string }> {
  const own = await paidReadyOrg(h, { name: 'CLB Quy tắc' });
  await h.db.orm.execute(sql`UPDATE payout_accounts SET tingee_credential_id = NULL WHERE organization_id = ${own.orgId}`);
  const inserted = await h.db.pool.query<{ id: string }>(
    `INSERT INTO payout_accounts
       (organization_id, va_account_number, bank_bin, bank_name, account_type, account_last4, account_name, created_by, is_default)
     VALUES ($1, '9600000777', '970416', 'ACB', 'personal-account', '0777', 'LE VAN B', $2, false) RETURNING id`,
    [own.orgId, own.owner.userId],
  );
  return { own, aId: own.payoutAccountId, bId: inserted.rows[0]!.id };
}

const target = (orgId: string, preferredAccountId: string | null) =>
  payoutTargetOf(h.db.orm, { organizationId: orgId, preferredAccountId });

describe('payoutTargetOf', () => {
  it('không chọn → mặc định; chọn B → B; kèm merchantId của BTC; không cần credential', async () => {
    const { own, aId, bId } = await org();
    expect(await target(own.orgId, null)).toMatchObject({
      payoutAccountId: aId,
      merchantId: own.merchantId,
      vaAccountNumber: '9600000001',
      blocked: false,
    });
    expect(await target(own.orgId, bId)).toMatchObject({ payoutAccountId: bId, vaAccountNumber: '9600000777', blocked: false });
  });

  it('tài khoản chọn đã hủy liên kết, thuộc BTC khác, hoặc không tồn tại → mặc định', async () => {
    const { own, aId, bId } = await org();
    const { bId: foreign } = await org();
    await h.db.pool.query('UPDATE payout_accounts SET retired_at = now() WHERE id = $1', [bId]);
    for (const preferred of [bId, foreign, randomUUID()]) {
      expect(await target(own.orgId, preferred)).toMatchObject({ payoutAccountId: aId });
    }
  });

  it('tài khoản bị chặn vẫn được chọn (blocked: true), không chuyển sang tài khoản khác', async () => {
    const { own, aId, bId } = await org();
    await h.db.pool.query(`UPDATE payout_accounts SET blocked_at = now(), blocked_code = '2023' WHERE id = $1`, [bId]);
    expect(await target(own.orgId, bId)).toMatchObject({ payoutAccountId: bId, blocked: true });
    expect(await target(own.orgId, null)).toMatchObject({ payoutAccountId: aId, blocked: false });
    await h.db.pool.query('UPDATE payout_accounts SET blocked_at = now() WHERE id = $1', [aId]);
    expect(await target(own.orgId, null)).toMatchObject({ payoutAccountId: aId, blocked: true });
  });

  it.each(['none', 'conflict'])('BTC %s → null (không bao giờ có target)', async (state) => {
    const { own, bId } = await org();
    await h.db.orm.execute(sql`UPDATE organizations SET tingee_merchant_state = ${state}, tingee_merchant_id = NULL WHERE id = ${own.orgId}`);
    expect(await target(own.orgId, null)).toBeNull();
    expect(await target(own.orgId, bId)).toBeNull();
  });

  it('không còn tài khoản mặc định (và không chọn được) → null', async () => {
    const { own, aId } = await org();
    await h.db.pool.query('UPDATE payout_accounts SET is_default = false WHERE id = $1', [aId]);
    expect(await target(own.orgId, null)).toBeNull();
  });
});

describe('payoutRecipientOf (cùng quy tắc, chưa chụp tài khoản)', () => {
  it('theo tài khoản chọn rồi mặc định, kể cả tài khoản không có credential', async () => {
    const { own, bId } = await org();
    const recipient = (preferredAccountId: string | null) =>
      payoutRecipientOf(h.db.orm, { organizationId: own.orgId, payoutAccountId: null, preferredAccountId });
    expect(await recipient(bId)).toMatchObject({ accountName: 'LE VAN B', bankName: 'ACB' });
    expect(await recipient(null)).toMatchObject({ accountName: 'NGUYEN VAN A', bankName: 'MB Bank' });
    await h.db.pool.query('UPDATE payout_accounts SET retired_at = now() WHERE id = $1', [bId]);
    expect(await recipient(bId)).toMatchObject({ accountName: 'NGUYEN VAN A' });
  });
});
