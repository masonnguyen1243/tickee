import { ErrorResponse, JobQueue, Role } from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { expect } from 'vitest';
import type { Response } from 'supertest';
import { BOSS } from '../../src/platform/jobs/index.js';
import { sign, tingeeTimestamp } from '../../src/modules/tingee/signing.js';
import { TEST_MASTER, uniquePhone } from '../helpers.js';
import { signUp, type Harness } from '../identity/harness.js';
import type { TingeeFake } from '../tingee-fake/server.js';

/*
 * Dùng chung cho test Bank Link (API và webhook): BTC với trạng thái merchant định sẵn bằng SQL (không phụ thuộc việc mở
 * merchant thật), đọc dòng `payout_accounts` và job email, dựng webhook bank-link ký bằng secret Master.
 */

export type MerchantKind = 'ready' | 'conflict' | 'none' | 'no_phone';

export interface BankLinkOrg {
  orgId: string;
  owner: Awaited<ReturnType<typeof signUp>>;
  admin: Awaited<ReturnType<typeof signUp>>;
  /** `ready`: merchant con của BTC; `conflict`: merchant đang chờ duyệt (không phải merchant của BTC); khác: `null`. */
  merchantId: number | null;
}

export async function bankLinkOrg(h: Harness, fake: TingeeFake, kind: MerchantKind = 'ready'): Promise<BankLinkOrg> {
  const owner = await signUp(h);
  const admin = await signUp(h);
  const created = await h.http
    .post('/v1/orgs')
    .set('cookie', owner.cookie)
    .send({ contactPhone: uniquePhone(), name: 'CLB Bank Link' })
    .expect(201);
  const orgId = created.body.id as string;
  await h.db.orm.execute(
    sql`INSERT INTO members (organization_id, user_id, role) VALUES (${orgId}, ${admin.userId}, ${Role.ADMIN})`,
  );
  let merchantId: number | null = null;
  if (kind === 'ready') {
    merchantId = fake.master.addMerchant().merchantId;
    await h.db.orm.execute(sql`
      UPDATE organizations SET tingee_merchant_id = ${merchantId}, tingee_merchant_state = 'ready',
             tingee_conflict_merchant_id = NULL, tingee_merchant_conflict_since = NULL
       WHERE id = ${orgId}`);
  } else if (kind === 'conflict') {
    merchantId = fake.master.addMerchant().merchantId;
    await h.db.orm.execute(sql`
      UPDATE organizations SET tingee_merchant_id = NULL, tingee_merchant_state = 'conflict',
             tingee_conflict_merchant_id = ${merchantId}, tingee_merchant_conflict_since = now()
       WHERE id = ${orgId}`);
  } else {
    await h.db.orm.execute(sql`
      UPDATE organizations SET tingee_merchant_id = NULL, tingee_merchant_state = 'none',
             tingee_conflict_merchant_id = NULL, tingee_merchant_conflict_since = NULL,
             contact_phone = ${kind === 'no_phone' ? null : uniquePhone()}
       WHERE id = ${orgId}`);
  }
  return { orgId, owner, admin, merchantId };
}

export interface AccountRowOf {
  id: string;
  va: string;
  isDefault: boolean;
  retired: boolean;
  credentialId: string | null;
  accountNumberId: number | null;
  createdBy: string;
}

export async function accountRows(h: Harness, orgId: string): Promise<AccountRowOf[]> {
  const { rows } = await h.db.pool.query(
    `SELECT id, va_account_number AS va, is_default, retired_at IS NOT NULL AS retired, tingee_credential_id,
            tingee_account_number_id, created_by
       FROM payout_accounts WHERE organization_id = $1 ORDER BY linked_at, id`,
    [orgId],
  );
  return rows.map((r) => ({
    id: r.id,
    va: r.va,
    isDefault: r.is_default,
    retired: r.retired,
    credentialId: r.tingee_credential_id,
    accountNumberId: r.tingee_account_number_id === null ? null : Number(r.tingee_account_number_id),
    createdBy: r.created_by,
  }));
}

/** Job email "đổi tài khoản mặc định" của BTC (api không chạy worker nên job còn đó). */
export async function defaultChangeJobs(h: Harness, orgId: string) {
  const boss = h.app.get<PgBoss>(BOSS);
  return boss.findJobs(JobQueue.ORGANIZER_NOTIFY_DEFAULT_PAYOUT_CHANGED, { data: { organizationId: orgId } });
}

export function expectError(res: Response, status: number, code: string) {
  expect(res.status, res.text).toBe(status);
  const { error } = ErrorResponse.parse(res.body);
  expect(error.code).toBe(code);
  return error;
}

/** Webhook bank-link như Tingee gửi, ký bằng secret Master (đúng chuỗi byte đã ký). */
export function bankLinkWebhook(
  fields: { merchantId: unknown; vaAccountNumber: unknown } & Record<string, unknown>,
  options: { secret?: string; at?: Date; webhookType?: string | null } = {},
) {
  const body = JSON.stringify({
    type: 'bank-link',
    merchantAccountNumberId: 1,
    accountType: 'personal-account',
    bankName: 'MB',
    bankBin: '970422',
    shopId: null,
    status: 'success',
    metadata: null,
    ...fields,
  });
  const timestamp = tingeeTimestamp(options.at ?? new Date());
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'x-request-timestamp': timestamp,
    'x-signature': sign(timestamp, body, options.secret ?? TEST_MASTER.secretToken),
  };
  if (options.webhookType !== null) headers['webhook-type'] = options.webhookType ?? 'bank-link';
  return { body, headers };
}
