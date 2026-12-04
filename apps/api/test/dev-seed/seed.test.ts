import { randomBytes, randomUUID } from 'node:crypto';
import { isBlockedBankBin, Password, tingeeIpnUrl } from '@tickee/contracts';
import { verifyPassword } from 'better-auth/crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { paidSalesAllowed } from '../../src/modules/event/index.js';
import { payoutTargetOf } from '../../src/modules/organizer/payout-targets.js';
import { HttpTingeeClient } from '../../src/modules/tingee/index.js';
import { parseCredentialKeys, SecretBox, SecretBoxError } from '../../src/platform/crypto/index.js';
import { Database } from '../../src/platform/db/index.js';
import { migrationDatabaseUrl, TEST_CREDENTIAL_KEYS, testCredentialKey } from '../helpers.js';
import {
  DEFAULT_API_PUBLIC_URL,
  DEMO_MERCHANTS,
  fakeDemoMerchants,
  registerSeedMasterMerchant,
  SEED_IPN_KEY,
  SEED_MASTER_ACCOUNT_NUMBER_ID,
  SEED_MASTER_MERCHANT_ID,
  SEED_MERCHANT,
  SEED_PAYOUT_ACCOUNT,
} from '../tingee-fake/demo-merchants.js';
import { startTingeeFake } from '../tingee-fake/server.js';
import {
  DEFAULT_SEED_EMAIL,
  DEMO_ORGANIZATION_NAME,
  DEV_SEED_PASSWORD,
  runDevSeed,
  seedDevData,
  seedPhoneFor,
  UnreadableCredentialError,
  type DevSeedIo,
} from './seed.js';

/*
 * E2-7: seed dev (`pnpm db:seed`) trên Postgres thật (DB `tickee_test`, role `tickee_migrator` như CLI). DB test không
 * bị xóa giữa các lần chạy, nên mỗi test dùng email mới; test cần `SEED_IPN_KEY` còn trống thì tự giải phóng khóa trước.
 */

let db: Database;
const secretBox = new SecretBox(parseCredentialKeys(TEST_CREDENTIAL_KEYS));
const newEmail = () => `seed-${randomUUID()}@tickee.test`;

beforeAll(() => {
  db = new Database({ connectionString: migrationDatabaseUrl(), max: 2, applicationName: 'tickee-test-dev-seed' });
});
afterAll(async () => {
  await db.close();
});

/** Số dòng của các bảng seed ghi (và `audit_events`: seed không ghi audit). */
async function rowCounts(): Promise<Record<string, number>> {
  const result = await db.orm.execute<Record<string, string>>(sql`
    SELECT (SELECT count(*) FROM users) AS users,
           (SELECT count(*) FROM organizations) AS organizations,
           (SELECT count(*) FROM members) AS members,
           (SELECT count(*) FROM accounts) AS accounts,
           (SELECT count(*) FROM tingee_credentials) AS tingee_credentials,
           (SELECT count(*) FROM payout_accounts) AS payout_accounts,
           (SELECT count(*) FROM audit_events) AS audit_events`);
  return Object.fromEntries(Object.entries(result.rows[0]!).map(([k, v]) => [k, Number(v)]));
}

const cliEnv = (overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> => ({
  NODE_ENV: 'test',
  MIGRATION_DATABASE_URL: migrationDatabaseUrl(),
  TINGEE_CREDENTIAL_KEYS: TEST_CREDENTIAL_KEYS,
  ...overrides,
});

function captureIo(): DevSeedIo & { lines: string[]; errors: string[] } {
  const lines: string[] = [];
  const errors: string[] = [];
  return { lines, errors, out: (l) => lines.push(l), err: (l) => errors.push(l) };
}

async function demoOrganizationsOf(userId: string) {
  const result = await db.orm.execute<{ id: string; tingee_ipn_key: string | null }>(sql`
    SELECT o.id, o.tingee_ipn_key
    FROM organizations o JOIN members m ON m.organization_id = o.id
    WHERE m.user_id = ${userId} AND m.role = 'owner' AND o.name = ${DEMO_ORGANIZATION_NAME}`);
  return result.rows;
}

describe('seedDevData', () => {
  it('lần đầu: tài khoản đã đồng ý NĐ 13, BTC demo, key demo, một tài khoản nhận tiền mặc định; không audit', async () => {
    const email = newEmail();
    const before = await rowCounts();

    const result = await seedDevData(db, { secretBox, email });

    expect(result.changes.length).toBeGreaterThan(0);
    const after = await rowCounts();
    expect(after).toEqual({
      ...before,
      users: before.users! + 1,
      accounts: before.accounts! + 1,
      organizations: before.organizations! + 1,
      members: before.members! + 1,
      tingee_credentials: before.tingee_credentials! + 1,
      payout_accounts: before.payout_accounts! + 1,
    });

    const user = (
      await db.orm.execute<{ id: string; email_verified: boolean; consented_at: Date | null; platform_admin: boolean }>(
        sql`SELECT id, email_verified, consented_at, platform_admin FROM users WHERE email = ${email}`,
      )
    ).rows[0]!;
    expect(user.id).toBe(result.userId);
    expect(user.email_verified).toBe(true);
    expect(user.consented_at).not.toBeNull();
    expect(user.platform_admin).toBe(false);

    // Đăng nhập được bằng số điện thoại và mật khẩu demo: số suy ra từ email, mật khẩu đạt quy tắc và băm bằng hàm của Better Auth.
    expect(Password.safeParse(DEV_SEED_PASSWORD).success).toBe(true);
    const phone = seedPhoneFor(email);
    expect(phone).toMatch(/^09\d{8}$/);
    expect(result.phone).toBe(phone);
    const login = (
      await db.orm.execute<{ phone: string; password: string }>(sql`
        SELECT u.phone, a.password FROM users u JOIN accounts a ON a.user_id = u.id AND a.provider_id = 'credential'
        WHERE u.id = ${result.userId}`)
    ).rows;
    expect(login).toHaveLength(1);
    expect(login[0]!.phone).toBe(phone);
    expect(await verifyPassword({ hash: login[0]!.password, password: DEV_SEED_PASSWORD })).toBe(true);

    const [org] = await demoOrganizationsOf(result.userId);
    expect(org?.id).toBe(result.organizationId);
    // Số liên hệ của BTC demo là số đăng nhập của Owner.
    expect(
      (await db.orm.execute<{ contact_phone: string | null }>(sql`SELECT contact_phone FROM organizations WHERE id = ${result.organizationId}`))
        .rows[0]!.contact_phone,
    ).toBe(phone);
    expect(org?.tingee_ipn_key).toMatch(/^[A-Za-z0-9_-]{22}$/);

    const credential = (
      await db.orm.execute<{ id: string; client_id: string; secret_token_ciphertext: string; created_by: string }>(sql`
        SELECT id, client_id, secret_token_ciphertext, created_by FROM tingee_credentials
        WHERE organization_id = ${result.organizationId} AND retired_at IS NULL`)
    ).rows;
    expect(credential).toHaveLength(1);
    expect(credential[0]!.client_id).toBe(SEED_MERCHANT.clientId);
    expect(credential[0]!.created_by).toBe(result.userId);
    // Mã hóa bằng khóa của api (không lưu plaintext), giải mã ra đúng Secret Token của merchant demo.
    expect(credential[0]!.secret_token_ciphertext).not.toContain(SEED_MERCHANT.secretToken);
    expect(secretBox.open(credential[0]!.secret_token_ciphertext)).toBe(SEED_MERCHANT.secretToken);

    const accounts = (
      await db.orm.execute<{
        tingee_credential_id: string;
        va_account_number: string;
        account_last4: string;
        is_default: boolean;
      }>(sql`
        SELECT tingee_credential_id, va_account_number, account_last4, is_default FROM payout_accounts
        WHERE organization_id = ${result.organizationId} AND retired_at IS NULL`)
    ).rows;
    expect(accounts).toEqual([
      {
        tingee_credential_id: credential[0]!.id,
        va_account_number: SEED_PAYOUT_ACCOUNT.vaAccountNumber,
        account_last4: SEED_PAYOUT_ACCOUNT.accountNumber.slice(-4),
        is_default: true,
      },
    ]);

    // Cùng luật với mở bán: BTC demo bán được Vé có phí.
    expect(await paidSalesAllowed(db.orm, { organizationId: result.organizationId })).toEqual({ payoutLinked: true });
  });

  it('lần hai: không thêm hay đổi dòng nào, báo không đổi', async () => {
    await releaseSeedMasterMerchant();
    const email = newEmail();
    const first = await seedDevData(db, { secretBox, email });
    const before = await rowCounts();

    const second = await seedDevData(db, { secretBox, email });

    expect(second).toEqual({
      userId: first.userId,
      organizationId: first.organizationId,
      phone: first.phone,
      changes: [],
      warnings: [],
      passwordMissing: false,
    });
    expect(await rowCounts()).toEqual(before);
  });

  it('chỉ thêm phần thiếu: tài khoản nhận tiền đã hủy liên kết → liên kết lại, không tạo BTC mới', async () => {
    const email = newEmail();
    const first = await seedDevData(db, { secretBox, email });
    const orgId = first.organizationId;
    await db.orm.execute(sql`
      UPDATE payout_accounts SET retired_at = now(), is_default = false WHERE organization_id = ${orgId}`);

    const second = await seedDevData(db, { secretBox, email });

    expect(second.organizationId).toBe(first.organizationId);
    expect(second.changes).toHaveLength(1);
    expect(await demoOrganizationsOf(first.userId)).toHaveLength(1);
    expect(await paidSalesAllowed(db.orm, { organizationId: first.organizationId })).toEqual({ payoutLinked: true });
  });
});

/** `ipnKey` hiện tại của BTC. */
async function ipnKeyOf(organizationId: string): Promise<string | null> {
  const result = await db.orm.execute<{ tingee_ipn_key: string | null }>(
    sql`SELECT tingee_ipn_key FROM organizations WHERE id = ${organizationId}`,
  );
  return result.rows[0]!.tingee_ipn_key;
}

/** Giải phóng `SEED_IPN_KEY`: BTC đang giữ (của lần chạy hay test trước) nhận khóa ngẫu nhiên. */
async function releaseSeedIpnKey(): Promise<void> {
  await db.orm.execute(sql`
    UPDATE organizations SET tingee_ipn_key = ${randomBytes(16).toString('base64url')}
     WHERE tingee_ipn_key = ${SEED_IPN_KEY}`);
}

/** Giải phóng merchant con demo: BTC đang giữ (của lần chạy hay test trước) về `none`. */
async function releaseSeedMasterMerchant(): Promise<void> {
  await db.orm.execute(sql`
    UPDATE organizations SET tingee_merchant_id = NULL, tingee_merchant_state = 'none'
     WHERE tingee_merchant_id = ${SEED_MASTER_MERCHANT_ID}`);
}

async function merchantOf(organizationId: string) {
  const result = await db.orm.execute<{ state: string; merchant_id: string | null }>(
    sql`SELECT tingee_merchant_state AS state, tingee_merchant_id AS merchant_id FROM organizations WHERE id = ${organizationId}`,
  );
  return result.rows[0]!;
}

describe('seedDevData: merchant con demo (Master Merchant)', () => {
  it('chưa BTC nào giữ: BTC demo `ready` với merchant con cố định, có nơi nhận tiền cho link thanh toán; chạy lại không đổi', async () => {
    await releaseSeedMasterMerchant();
    const result = await seedDevData(db, { secretBox, email: newEmail() });

    expect(await merchantOf(result.organizationId)).toEqual({ state: 'ready', merchant_id: String(SEED_MASTER_MERCHANT_ID) });
    expect(result.changes.filter((c) => c.includes(String(SEED_MASTER_MERCHANT_ID)))).toHaveLength(1);
    expect(result.warnings).toEqual([]);
    // Đúng điều kiện mà bước tạo link thanh toán đòi (`payoutTargetOf`).
    const target = await payoutTargetOf(db.orm, { organizationId: result.organizationId, preferredAccountId: null });
    expect(target).toMatchObject({
      merchantId: SEED_MASTER_MERCHANT_ID,
      vaAccountNumber: SEED_PAYOUT_ACCOUNT.vaAccountNumber,
      blocked: false,
    });
    const account = await db.orm.execute<{ id: string | null }>(
      sql`SELECT tingee_account_number_id AS id FROM payout_accounts WHERE organization_id = ${result.organizationId}`,
    );
    expect(Number(account.rows[0]!.id)).toBe(SEED_MASTER_ACCOUNT_NUMBER_ID);
  });

  it('BTC khác đang giữ: BTC demo mới để `none`, cảnh báo, BTC đang giữ không đổi; CLI vẫn in cách đăng nhập', async () => {
    await releaseSeedMasterMerchant();
    const holder = await seedDevData(db, { secretBox, email: newEmail() });
    const email = newEmail();

    const other = await seedDevData(db, { secretBox, email });

    expect(await merchantOf(other.organizationId)).toEqual({ state: 'none', merchant_id: null });
    expect(other.warnings).toHaveLength(1);
    expect(other.warnings[0]).toContain(String(SEED_MASTER_MERCHANT_ID));
    expect(other.passwordMissing).toBe(false);
    expect((await merchantOf(holder.organizationId)).state).toBe('ready');
    const io = captureIo();
    expect(await runDevSeed(['--email', email], cliEnv(), io)).toBe(0);
    expect(io.lines.join('\n')).toContain('Cảnh báo:');
    expect(io.lines.join('\n')).toContain(DEV_SEED_PASSWORD);
  });

  it('Tingee fake chế độ Master biết sẵn merchant con demo: tạo link bằng key Master cho VA của seed; không nối với merchant demo cũ (IPN đi đường chung ký bằng secret Master)', async () => {
    const fake = await startTingeeFake({
      merchants: fakeDemoMerchants(undefined),
      master: { clientId: 'm', secretToken: 's' },
    });
    try {
      registerSeedMasterMerchant(fake);
      const merchant = fake.master.merchants.get(SEED_MASTER_MERCHANT_ID)!;
      expect(merchant.accounts).toEqual([
        expect.objectContaining({
          vaAccountNumber: SEED_PAYOUT_ACCOUNT.vaAccountNumber,
          merchantAccountNumberId: SEED_MASTER_ACCOUNT_NUMBER_ID,
        }),
      ]);
      // Task 8: bỏ cầu nối; IPN của link Master ký bằng secret Master tới IPN chung, không qua merchant demo cũ.
      expect(fake.merchant(SEED_MERCHANT.clientId).masterMerchantIds).toBeUndefined();
      expect(() => registerSeedMasterMerchant(fake)).toThrow();
    } finally {
      await fake.close();
    }
  });
});

describe('seedDevData: khóa IPN cố định của merchant demo (SEED_IPN_KEY)', () => {
  it('chưa BTC nào giữ: BTC demo mới nhận SEED_IPN_KEY, báo thay đổi; chạy lại không đổi', async () => {
    await releaseSeedIpnKey();
    const email = newEmail();

    const result = await seedDevData(db, { secretBox, email });

    expect(await ipnKeyOf(result.organizationId)).toBe(SEED_IPN_KEY);
    expect(result.changes.filter((c) => c.includes(SEED_IPN_KEY))).toHaveLength(1);
    expect((await seedDevData(db, { secretBox, email })).changes).toEqual([]);
    expect(await ipnKeyOf(result.organizationId)).toBe(SEED_IPN_KEY);
  });

  it('chưa BTC nào giữ: BTC demo seed trước đây (khóa ngẫu nhiên) nhận SEED_IPN_KEY, báo đúng một thay đổi', async () => {
    const email = newEmail();
    const first = await seedDevData(db, { secretBox, email });
    // BTC này đang giữ khóa (nếu vừa nhận) thì giải phóng: nó còn khóa ngẫu nhiên như BTC demo seed trước spec này.
    await releaseSeedIpnKey();
    const before = await ipnKeyOf(first.organizationId);
    expect(before).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(before).not.toBe(SEED_IPN_KEY);
    const rows = await rowCounts();

    const second = await seedDevData(db, { secretBox, email });

    expect(second.organizationId).toBe(first.organizationId);
    expect(second.changes).toHaveLength(1);
    expect(second.changes[0]).toContain(SEED_IPN_KEY);
    expect(await ipnKeyOf(first.organizationId)).toBe(SEED_IPN_KEY);
    expect(await rowCounts()).toEqual(rows);
    expect((await seedDevData(db, { secretBox, email })).changes).toEqual([]);
  });

  it('BTC khác đang giữ: BTC demo mới nhận khóa ngẫu nhiên, BTC demo cũ giữ nguyên khóa, BTC đang giữ không đổi', async () => {
    await releaseSeedIpnKey();
    const holder = await seedDevData(db, { secretBox, email: newEmail() });
    expect(await ipnKeyOf(holder.organizationId)).toBe(SEED_IPN_KEY);

    const email = newEmail();
    const fresh = await seedDevData(db, { secretBox, email });
    const freshKey = await ipnKeyOf(fresh.organizationId);
    expect(freshKey).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(freshKey).not.toBe(SEED_IPN_KEY);
    // Báo khóa ngẫu nhiên: IPN của merchant demo về BTC kia, BTC này phải dán URL IPN vào trang thanh toán giả.
    const randomLines = fresh.changes.filter((c) => c.includes('ngẫu nhiên'));
    expect(randomLines).toHaveLength(1);
    expect(randomLines[0]).toContain(`${SEED_IPN_KEY} thuộc BTC khác`);
    expect(randomLines[0]).toContain('Đường dẫn IPN');
    expect(randomLines[0]).toContain('trang thanh toán giả');
    expect(await paidSalesAllowed(db.orm, { organizationId: fresh.organizationId })).toEqual({ payoutLinked: true });

    const again = await seedDevData(db, { secretBox, email });

    expect(again.changes).toEqual([]);
    expect(await ipnKeyOf(fresh.organizationId)).toBe(freshKey);
    expect(await ipnKeyOf(holder.organizationId)).toBe(SEED_IPN_KEY);
  });
});

describe('seedDevData: BTC demo cũ có ipnKey NULL', () => {
  /** BTC demo đã seed, rồi `tingee_ipn_key` bị xóa về NULL. */
  async function seededWithNullKey(email: string): Promise<string> {
    const { organizationId } = await seedDevData(db, { secretBox, email });
    await db.orm.execute(sql`UPDATE organizations SET tingee_ipn_key = NULL WHERE id = ${organizationId}`);
    return organizationId;
  }

  it('BTC khác đang giữ SEED_IPN_KEY → khóa ngẫu nhiên 22 ký tự, đúng một thay đổi "Khóa định tuyến IPN của BTC"', async () => {
    const email = newEmail();
    const orgId = await seededWithNullKey(email);
    await releaseSeedIpnKey();
    const holder = await seedDevData(db, { secretBox, email: newEmail() });
    expect(await ipnKeyOf(holder.organizationId)).toBe(SEED_IPN_KEY);

    const again = await seedDevData(db, { secretBox, email });

    expect(again.changes).toEqual(['Khóa định tuyến IPN của BTC']);
    const key = await ipnKeyOf(orgId);
    expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(key).not.toBe(SEED_IPN_KEY);
    expect(await ipnKeyOf(holder.organizationId)).toBe(SEED_IPN_KEY);
  });

  it('SEED_IPN_KEY còn trống → nhận SEED_IPN_KEY', async () => {
    const email = newEmail();
    const orgId = await seededWithNullKey(email);
    await releaseSeedIpnKey();

    const again = await seedDevData(db, { secretBox, email });

    expect(again.changes).toHaveLength(1);
    expect(again.changes[0]).toContain(SEED_IPN_KEY);
    expect(await ipnKeyOf(orgId)).toBe(SEED_IPN_KEY);
  });
});

/** Credential hiện hành (`retired_at IS NULL`) của BTC. */
async function currentCredentialOf(organizationId: string) {
  const result = await db.orm.execute<{ id: string; client_id: string; secret_token_ciphertext: string }>(sql`
    SELECT id, client_id, secret_token_ciphertext FROM tingee_credentials
    WHERE organization_id = ${organizationId} AND retired_at IS NULL`);
  expect(result.rows).toHaveLength(1);
  return result.rows[0]!;
}

/** `tingee_credential_id` của mọi tài khoản nhận tiền của BTC (kể cả đã hủy). */
async function payoutCredentialIdsOf(organizationId: string): Promise<string[]> {
  const result = await db.orm.execute<{ tingee_credential_id: string }>(
    sql`SELECT tingee_credential_id FROM payout_accounts WHERE organization_id = ${organizationId}`,
  );
  return result.rows.map((row) => row.tingee_credential_id);
}

/** Đầu ra CLI không lộ bí mật nào trong `secrets` (ciphertext, Secret Token, chuỗi kết nối, giá trị khóa). */
function expectNoSecrets(io: { lines: string[]; errors: string[] }, secrets: string[]): void {
  const output = [...io.lines, ...io.errors].join('\n');
  for (const secret of secrets) expect(output).not.toContain(secret);
}

describe('seedDevData: Secret Token của key hiện hành không giải mã được bằng TINGEE_CREDENTIAL_KEYS', () => {
  // DB mã hóa bằng khóa cũ, rồi `.env` đổi khóa: cùng `v1` khác giá trị, hoặc chỉ còn khóa phiên bản khác.
  const OTHER_VALUE_V1 = testCredentialKey(1, 13);
  const ONLY_V2 = testCredentialKey(2, 13);
  /** Giá trị base64 của các khóa (phần sau `v<k>:`), không được xuất hiện trong đầu ra. */
  const keyMaterial = [TEST_CREDENTIAL_KEYS, OTHER_VALUE_V1, ONLY_V2].map((k) => k.slice(k.indexOf(':') + 1));

  it.each([
    ['ciphertext mã hóa bằng giá trị khóa khác (cùng v1)', OTHER_VALUE_V1, 'không giải mã được ciphertext'],
    ['ciphertext có phiên bản khóa không có trong env (v2)', ONLY_V2, 'không có khóa phiên bản v2'],
  ])(
    'merchant demo, %s → mã hóa lại tại chỗ bằng khóa hiện hành, đúng một thay đổi, thoát 0; lần hai "Không đổi"',
    async (_name, oldKeys, reason) => {
      const email = newEmail();
      const oldBox = new SecretBox(parseCredentialKeys(oldKeys));
      const { organizationId } = await seedDevData(db, { secretBox: oldBox, email });
      const before = await currentCredentialOf(organizationId);
      expect(() => secretBox.open(before.secret_token_ciphertext)).toThrow(SecretBoxError);
      expect(await payoutCredentialIdsOf(organizationId)).toEqual([before.id]);
      const rows = await rowCounts();

      const io = captureIo();
      expect(await runDevSeed(['--email', email], cliEnv(), io), io.errors.join('\n')).toBe(0);

      // Cùng dòng credential (tài khoản nhận tiền vẫn trỏ vào), cùng Client ID, Secret Token mở được bằng khóa hiện hành.
      const after = await currentCredentialOf(organizationId);
      expect(after.id).toBe(before.id);
      expect(after.client_id).toBe(SEED_MERCHANT.clientId);
      expect(after.secret_token_ciphertext).toMatch(new RegExp(`^v${secretBox.currentVersion}:`));
      expect(secretBox.open(after.secret_token_ciphertext)).toBe(SEED_MERCHANT.secretToken);
      expect(await payoutCredentialIdsOf(organizationId)).toEqual([before.id]);
      expect(await rowCounts()).toEqual(rows);
      expect(await paidSalesAllowed(db.orm, { organizationId })).toEqual({ payoutLinked: true });

      const changeLines = io.lines.filter((line) => line.startsWith('  + '));
      expect(changeLines).toHaveLength(1);
      expect(changeLines[0]).toContain(`Mã hóa lại Secret Token của merchant demo ${SEED_MERCHANT.clientId}`);
      expect(changeLines[0]).toContain(reason);
      expect(io.errors).toEqual([]);
      expectNoSecrets(io, [
        before.secret_token_ciphertext,
        after.secret_token_ciphertext,
        SEED_MERCHANT.secretToken,
        migrationDatabaseUrl(),
        ...keyMaterial,
      ]);

      const again = captureIo();
      expect(await runDevSeed(['--email', email], cliEnv(), again)).toBe(0);
      expect(again.lines[0]).toMatch(/^Không đổi/);
      expect(await currentCredentialOf(organizationId)).toEqual(after);
      expect(await rowCounts()).toEqual(rows);
    },
  );

  it('còn mở được bằng khóa cũ vẫn có trong env (đang xoay khóa v1 → v2): không mã hóa lại, báo "Không đổi"', async () => {
    const email = newEmail();
    const { organizationId } = await seedDevData(db, { secretBox, email });
    const before = await currentCredentialOf(organizationId);
    const rotating = `${TEST_CREDENTIAL_KEYS},${ONLY_V2}`;

    const io = captureIo();
    expect(await runDevSeed(['--email', email], cliEnv({ TINGEE_CREDENTIAL_KEYS: rotating }), io)).toBe(0);

    expect(io.lines[0]).toMatch(/^Không đổi/);
    expect(await currentCredentialOf(organizationId)).toEqual(before);
  });

  it('credential đã thay (retired_at) không giải mã được, key hiện hành mở được → không đụng tới, báo "Không đổi"', async () => {
    const email = newEmail();
    const { organizationId, userId } = await seedDevData(db, { secretBox, email });
    const current = await currentCredentialOf(organizationId);
    const oldBox = new SecretBox(parseCredentialKeys(OTHER_VALUE_V1));
    const retired = (
      await db.orm.execute<{ id: string }>(sql`
        INSERT INTO tingee_credentials (organization_id, client_id, secret_token_ciphertext, created_by, retired_at)
        VALUES (${organizationId}, ${SEED_MERCHANT.clientId}, ${oldBox.seal(SEED_MERCHANT.secretToken)}, ${userId}, now())
        RETURNING id`)
    ).rows[0]!;
    const retiredRow = async () =>
      (
        await db.orm.execute<{ secret_token_ciphertext: string; retired_at: Date | null }>(
          sql`SELECT secret_token_ciphertext, retired_at FROM tingee_credentials WHERE id = ${retired.id}`,
        )
      ).rows[0]!;
    const before = await retiredRow();
    expect(() => secretBox.open(before.secret_token_ciphertext)).toThrow(SecretBoxError);
    const rows = await rowCounts();

    try {
      const io = captureIo();
      expect(await runDevSeed(['--email', email], cliEnv(), io), io.errors.join('\n')).toBe(0);

      expect(io.lines[0]).toMatch(/^Không đổi/);
      expect(await retiredRow()).toEqual(before);
      expect(before.retired_at).not.toBeNull();
      expect(await currentCredentialOf(organizationId)).toEqual(current);
      expect(await rowCounts()).toEqual(rows);
    } finally {
      // DB test dùng chung giữa các lần chạy: không để lại credential không giải mã được.
      await db.orm.execute(sql`
        UPDATE tingee_credentials SET secret_token_ciphertext = ${secretBox.seal(SEED_MERCHANT.secretToken)}
         WHERE id = ${retired.id}`);
    }
  });

  it('key hiện hành của merchant khác không giải mã được → mã 1, không đổi gì, hướng dẫn sửa, không lộ bí mật', async () => {
    const email = newEmail();
    const { organizationId } = await seedDevData(db, { secretBox, email });
    // BTC đã nhập key riêng ở trang Tài khoản nhận tiền (mã hóa bằng giá trị khóa cũ), rồi `.env` đổi giá trị `v1`.
    const otherClientId = `btc-rieng-${randomUUID()}`;
    const otherSecretToken = `secret-rieng-${randomUUID()}`;
    const oldBox = new SecretBox(parseCredentialKeys(OTHER_VALUE_V1));
    const { id: credentialId } = await currentCredentialOf(organizationId);
    await db.orm.execute(sql`
      UPDATE tingee_credentials
         SET client_id = ${otherClientId}, secret_token_ciphertext = ${oldBox.seal(otherSecretToken)}
       WHERE id = ${credentialId}`);
    const before = await currentCredentialOf(organizationId);
    const rows = await rowCounts();

    try {
      await expect(seedDevData(db, { secretBox, email })).rejects.toBeInstanceOf(UnreadableCredentialError);

      const io = captureIo();
      expect(await runDevSeed(['--email', email], cliEnv(), io)).toBe(1);

      expect(await currentCredentialOf(organizationId)).toEqual(before);
      expect(await rowCounts()).toEqual(rows);

      expect(io.lines).toEqual([]);
      const message = io.errors.join('\n');
      expect(message).toContain('không giải mã được ciphertext');
      expect(message).toContain('Không đổi gì');
      expect(message).toContain('TINGEE_CREDENTIAL_KEYS');
      expect(message).toContain(`không phải key merchant demo của seed (${SEED_MERCHANT.clientId})`);
      expect(message).toContain('giá trị cũ');
      expect(message).toContain('docker compose down -v');
      expect(message).toContain(`Tài khoản nhận tiền (http://localhost:3000/btc/${organizationId}/tai-khoan-nhan-tien)`);
      // Liên kết lại key không sửa được IPN: api kiểm chữ ký bằng mọi credential của BTC, kể cả đã thay.
      expect(message).toContain('IPN của BTC này vẫn trả 500');
      expect(message).not.toContain('Lỗi khi ghi DB');
      expectNoSecrets(io, [
        before.secret_token_ciphertext,
        otherSecretToken,
        otherClientId,
        SEED_MERCHANT.secretToken,
        migrationDatabaseUrl(),
        ...keyMaterial,
      ]);
    } finally {
      // DB test dùng chung giữa các lần chạy: không để lại credential không giải mã được.
      await db.orm.execute(sql`
        UPDATE tingee_credentials SET secret_token_ciphertext = ${secretBox.seal(otherSecretToken)} WHERE id = ${credentialId}`);
    }
  });
});

describe('dữ liệu demo dùng chung với Tingee fake', () => {
  it('fakeDemoMerchants: merchant của seed biết sẵn URL IPN của SEED_IPN_KEY; API_PUBLIC_URL thiếu/rỗng → mặc định; merchant khác không có', () => {
    const custom = fakeDemoMerchants('http://api.tickee.test:3001');
    expect(custom.find((m) => m.clientId === SEED_MERCHANT.clientId)?.ipnUrl).toBe(
      tingeeIpnUrl('http://api.tickee.test:3001', SEED_IPN_KEY),
    );
    expect(DEFAULT_API_PUBLIC_URL).toBe('http://localhost:3001');
    for (const unset of [undefined, '']) {
      expect(fakeDemoMerchants(unset).find((m) => m.clientId === SEED_MERCHANT.clientId)?.ipnUrl).toBe(
        tingeeIpnUrl('http://localhost:3001', SEED_IPN_KEY),
      );
    }
    const others = custom.filter((m) => m.clientId !== SEED_MERCHANT.clientId);
    expect(others).toHaveLength(DEMO_MERCHANTS.length - 1);
    for (const merchant of others) expect(merchant.ipnUrl).toBeUndefined();
    // Không lộ `ipnKey`, không sửa dữ liệu dùng chung.
    for (const merchant of custom) expect(merchant).not.toHaveProperty('ipnKey');
    expect(SEED_MERCHANT).not.toHaveProperty('ipnUrl');
  });

  it('merchant demo của seed biết sẵn ipnKey cố định: 22 ký tự base64url (128 bit) như khóa api sinh', () => {
    expect(SEED_MERCHANT.ipnKey).toBe(SEED_IPN_KEY);
    expect(SEED_IPN_KEY).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(SEED_IPN_KEY, 'base64url')).toHaveLength(16);
    expect(DEMO_MERCHANTS.filter((m) => m.ipnKey !== undefined)).toEqual([SEED_MERCHANT]);
  });

  it('VA seed liên kết là một tài khoản fake trả về cho key demo và chọn được (ngân hàng không bị chặn)', async () => {
    const fake = await startTingeeFake({ merchants: DEMO_MERCHANTS });
    try {
      const client = new HttpTingeeClient({ baseUrl: fake.url, timeoutMs: 2_000 });
      const accounts = await client.listAccounts({
        clientId: SEED_MERCHANT.clientId,
        secretToken: SEED_MERCHANT.secretToken,
      });
      const seeded = accounts.find((a) => a.vaAccountNumber === SEED_PAYOUT_ACCOUNT.vaAccountNumber);
      expect(seeded).toBeDefined();
      expect(isBlockedBankBin(seeded!.bankBin)).toBe(false);
      expect(seeded!.accountLast4).toBe(SEED_PAYOUT_ACCOUNT.accountNumber.slice(-4));
    } finally {
      await fake.close();
    }
  });
});

describe('runDevSeed (CLI)', () => {
  it('mặc định: BTC demo của btc.demo@tickee.local, in cách đăng nhập (số điện thoại, email, mật khẩu demo); chạy lại báo không đổi', async () => {
    const io = captureIo();
    expect(await runDevSeed([], cliEnv(), io), io.errors.join('\n')).toBe(0);
    expect(io.lines.join('\n')).toContain(DEFAULT_SEED_EMAIL);
    expect(io.lines.join('\n')).toContain(seedPhoneFor(DEFAULT_SEED_EMAIL));
    expect(io.lines.join('\n')).toContain(DEV_SEED_PASSWORD);

    const again = captureIo();
    const before = await rowCounts();
    expect(await runDevSeed([], cliEnv(), again)).toBe(0);
    expect(again.lines[0]).toMatch(/^Không đổi/);
    expect(again.lines.join('\n')).toContain(DEFAULT_SEED_EMAIL);
    expect(await rowCounts()).toEqual(before);
  });

  it('--email tài khoản có sẵn: tài khoản đó làm Owner của BTC demo, không tạo tài khoản mới, không đổi đồng ý NĐ 13; chưa có số thì được bổ sung số, KHÔNG đặt mật khẩu demo (chỉ cảnh báo)', async () => {
    const email = newEmail();
    const existing = (
      await db.orm.execute<{ id: string }>(sql`INSERT INTO users (email) VALUES (${email}) RETURNING id`)
    ).rows[0]!;
    const before = await rowCounts();

    const io = captureIo();
    // Email viết hoa, có `--` của pnpm phía trước: vẫn là tài khoản đó.
    expect(await runDevSeed(['--', '--email', email.toUpperCase()], cliEnv(), io), io.errors.join('\n')).toBe(0);

    expect((await rowCounts()).users).toBe(before.users);
    const orgs = await demoOrganizationsOf(existing.id);
    expect(orgs).toHaveLength(1);
    expect(await paidSalesAllowed(db.orm, { organizationId: orgs[0]!.id })).toEqual({ payoutLinked: true });
    // Tài khoản có sẵn giữ nguyên: chưa đồng ý NĐ 13 thì vẫn qua màn đồng ý như bình thường.
    const user = (
      await db.orm.execute<{ consented_at: Date | null }>(sql`SELECT consented_at FROM users WHERE id = ${existing.id}`)
    ).rows[0]!;
    expect(user.consented_at).toBeNull();
    expect(io.lines.join('\n')).toContain(email);
    // Tài khoản có sẵn chưa có mật khẩu: seed bổ sung số đăng nhập nhưng KHÔNG đặt mật khẩu demo (mật khẩu demo công khai
    // sẽ mở được tài khoản thật), chỉ in cảnh báo.
    const row = (await db.orm.execute<{ phone: string | null }>(sql`SELECT phone FROM users WHERE id = ${existing.id}`)).rows[0]!;
    expect(row.phone).toBe(seedPhoneFor(email));
    const credential = await db.orm.execute(
      sql`SELECT 1 FROM accounts WHERE user_id = ${existing.id} AND provider_id = 'credential'`,
    );
    expect(credential.rows).toHaveLength(0);
    const out = io.lines.join('\n');
    expect(out).toContain('Cảnh báo');
    expect(out).not.toContain(DEV_SEED_PASSWORD);
  });

  it('--email tài khoản đã có mật khẩu riêng: seed không ghi đè mật khẩu', async () => {
    const email = newEmail();
    const existing = (await db.orm.execute<{ id: string }>(sql`INSERT INTO users (email) VALUES (${email}) RETURNING id`)).rows[0]!;
    await db.orm.execute(
      sql`INSERT INTO accounts (user_id, account_id, provider_id, password) VALUES (${existing.id}, ${existing.id}, 'credential', 'hash-rieng')`,
    );
    const io = captureIo();
    expect(await runDevSeed(['--email', email], cliEnv(), io), io.errors.join('\n')).toBe(0);
    const { rows } = await db.orm.execute<{ password: string }>(
      sql`SELECT password FROM accounts WHERE user_id = ${existing.id} AND provider_id = 'credential'`,
    );
    expect(rows).toEqual([{ password: 'hash-rieng' }]);
  });

  it('NODE_ENV=production → từ chối, mã ≠ 0, không ghi gì', async () => {
    const email = newEmail();
    const before = await rowCounts();
    const io = captureIo();

    expect(await runDevSeed(['--email', email], cliEnv({ NODE_ENV: 'production' }), io)).not.toBe(0);

    expect(io.errors.join('\n')).toContain('NODE_ENV=production');
    expect(await rowCounts()).toEqual(before);
  });

  it.each([
    ['email sai dạng', ['--email', 'khong-phai-email']],
    ['--email thiếu giá trị', ['--email']],
    ['tham số lạ', ['--force']],
  ])('%s → mã ≠ 0, không ghi gì', async (_name, argv) => {
    const before = await rowCounts();
    const io = captureIo();

    expect(await runDevSeed(argv, cliEnv(), io)).not.toBe(0);

    expect(io.errors.join('\n')).toContain('Cách dùng');
    expect(await rowCounts()).toEqual(before);
  });

  it('DB không tới được → mã ≠ 0, nêu ECONNREFUSED, không in mật khẩu', async () => {
    const secret = 's3cret-Gi4-tri-seed';
    const io = captureIo();

    const code = await runDevSeed(
      ['--email', newEmail()],
      cliEnv({ MIGRATION_DATABASE_URL: `postgresql://tickee_migrator:${secret}@127.0.0.1:1/tickee_test` }),
      io,
    );

    expect(code).not.toBe(0);
    const output = [...io.lines, ...io.errors].join('\n');
    expect(output).toContain('ECONNREFUSED');
    expect(output).not.toContain(secret);
  });

  it('thiếu TINGEE_CREDENTIAL_KEYS → mã ≠ 0, nêu tên biến, không ghi gì', async () => {
    const before = await rowCounts();
    const io = captureIo();

    expect(await runDevSeed(['--email', newEmail()], cliEnv({ TINGEE_CREDENTIAL_KEYS: undefined }), io)).not.toBe(0);

    expect(io.errors.join('\n')).toContain('TINGEE_CREDENTIAL_KEYS');
    expect(await rowCounts()).toEqual(before);
  });
});
