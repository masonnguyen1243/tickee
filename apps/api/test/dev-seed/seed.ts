import { createHash, randomBytes } from 'node:crypto';
import { EmailAddress, Role } from '@tickee/contracts';
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import { setPasswordWithDefaultHash } from '../../src/modules/identity/index.js';
import { accounts, users } from '../../src/modules/identity/schema.js';
import { members, organizations, payoutAccounts, tingeeCredentials } from '../../src/modules/organizer/schema.js';
import { ConfigError, loadConfig, type MigrateConfig } from '../../src/platform/config/index.js';
import { CredentialKeysError, parseCredentialKeys, SecretBox, SecretBoxError } from '../../src/platform/crypto/index.js';
import { Database, type Tx } from '../../src/platform/db/index.js';
import {
  SEED_IPN_KEY,
  SEED_MASTER_ACCOUNT_NUMBER_ID,
  SEED_MASTER_MERCHANT_ID,
  SEED_MERCHANT,
  SEED_PAYOUT_ACCOUNT,
} from '../tingee-fake/demo-merchants.js';

/*
 * Dữ liệu dev local (`pnpm db:seed`): một Tài khoản Tickee làm Owner của BTC demo có key Tingee
 * của merchant demo (Tingee fake) và một tài khoản nhận tiền mặc định, nên BTC mở bán được Vé có phí ngay mà không phải
 * sửa DB bằng SQL. BTC demo nhận `ipnKey` cố định `SEED_IPN_KEY` (khi chưa BTC nào giữ) nên Tingee fake biết sẵn URL IPN
 * của nó: bấm nút trên trang thanh toán giả là Đơn có phí thành `paid`. Code nằm ngoài `src/` nên không vào image.
 *
 * Chạy bằng `tickee_migrator` (như vai migrate), trong một transaction. Chỉ thêm phần còn thiếu, nên chạy lại không tạo
 * trùng. Không gọi Tingee, không ghi audit (không có người thao tác thật).
 *
 * Key Tingee hiện hành của BTC phải giải mã được bằng `TINGEE_CREDENTIAL_KEYS` (đổi giá trị khóa mà giữ số phiên bản, hay
 * bỏ phiên bản cũ, làm api không đọc được Secret Token). Key của merchant demo của seed (`SEED_MERCHANT`) thì seed mã hóa
 * lại tại chỗ bằng khóa hiện hành: Secret Token demo là hằng số, dòng credential giữ nguyên nên tài khoản nhận tiền và
 * Đơn cũ vẫn trỏ đúng. Key khác thì seed không biết Secret Token gốc: ném `UnreadableCredentialError`, không đổi gì.
 * Credential đã thay (`retired_at`) không bị đụng tới, kể cả khi không giải mã được.
 */

export const DEFAULT_SEED_EMAIL = 'btc.demo@tickee.local';
/**
 * Mật khẩu của tài khoản seed (dev local: seed từ chối chạy khi `NODE_ENV=production`). Đạt quy tắc `Password` (8–128
 * ký tự, có chữ in hoa và một ký tự không phải chữ, số hay khoảng trắng). Chỉ đặt cho tài khoản CHƯA có mật khẩu: seed
 * không bao giờ ghi đè mật khẩu có sẵn.
 */
export const DEV_SEED_PASSWORD = 'Demo@12345';
/**
 * Số điện thoại đăng nhập của tài khoản seed: 10 số bắt đầu `09`, suy ra từ email nên cùng email luôn cùng số (chạy lại
 * không đổi) và email khác nhau thường khác số. Trùng với tài khoản khác (hiếm) thì seed bỏ số, đăng nhập bằng email.
 */
export function seedPhoneFor(email: string): string {
  const digits = BigInt(`0x${createHash('sha256').update(`tickee-dev-seed:${email}`).digest('hex').slice(0, 12)}`) % 100_000_000n;
  return `09${String(digits).padStart(8, '0')}`;
}
/** Tên BTC demo; mỗi Owner có một BTC demo, tìm theo tên này và Owner. */
export const DEMO_ORGANIZATION_NAME = 'BTC Demo';
/** `ipnKey`: 128 bit ngẫu nhiên, base64url (như `PayoutAccountService.connect`). */
const IPN_KEY_BYTES = 16;
const newIpnKey = () => randomBytes(IPN_KEY_BYTES).toString('base64url');

/** `SEED_IPN_KEY` còn trống (chưa BTC nào giữ)? Advisory lock của seed tuần tự hóa kiểm-rồi-gán; api chỉ sinh khóa ngẫu nhiên. */
async function seedIpnKeyFree(tx: Tx): Promise<boolean> {
  const [holder] = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.tingeeIpnKey, SEED_IPN_KEY))
    .limit(1);
  return holder === undefined;
}

const SEED_IPN_KEY_CHANGE = `Khóa định tuyến IPN cố định của merchant demo (${SEED_IPN_KEY}): Tingee fake gửi IPN về BTC này`;
const RANDOM_IPN_KEY_CHANGE =
  `Khóa định tuyến IPN ngẫu nhiên (${SEED_IPN_KEY} thuộc BTC khác): Tingee fake gửi IPN của merchant demo về BTC kia; ` +
  'dán URL IPN của BTC này (trang Tài khoản nhận tiền) vào ô "Đường dẫn IPN" trên trang thanh toán giả';

/** Lý do `secretBox` không mở được `ciphertext` (message của `SecretBoxError`, không chứa bí mật); mở được → `null`. */
function unreadableReason(secretBox: SecretBox, ciphertext: string): string | null {
  try {
    secretBox.open(ciphertext);
    return null;
  } catch (err) {
    if (err instanceof SecretBoxError) return err.message;
    throw err;
  }
}

/**
 * Key Tingee hiện hành của BTC demo không giải mã được bằng `TINGEE_CREDENTIAL_KEYS` và không phải key merchant demo: seed
 * không biết Secret Token gốc nên không mã hóa lại được. Ném trong transaction nên không đổi gì. `message` không chứa
 * ciphertext, Secret Token hay Client ID.
 */
export class UnreadableCredentialError extends Error {
  override readonly name = 'UnreadableCredentialError';
  readonly organizationId: string;
  /** Message của `SecretBoxError` (vd. "không có khóa phiên bản v2"). */
  readonly reason: string;

  constructor(organizationId: string, reason: string) {
    super(`Key Tingee hiện hành của BTC không giải mã được bằng TINGEE_CREDENTIAL_KEYS (${reason})`);
    this.organizationId = organizationId;
    this.reason = reason;
  }
}

export interface DevSeedOptions {
  /** Mã hóa Secret Token demo bằng đúng khóa api dùng (`TINGEE_CREDENTIAL_KEYS`), để api giải mã được. */
  secretBox: SecretBox;
  /** Email đã chuẩn hóa (`EmailAddress`). Chưa có tài khoản thì tạo mới (đã đồng ý NĐ 13, có số điện thoại và mật khẩu). */
  email: string;
}

export interface DevSeedResult {
  userId: string;
  organizationId: string;
  /** Số điện thoại đăng nhập của tài khoản (`null` nếu tài khoản không có và không gán được). */
  phone: string | null;
  /** Phần đã thêm hoặc đổi, theo thứ tự; rỗng là không đổi gì. */
  changes: string[];
  /** Cảnh báo (vd. tài khoản có sẵn không có mật khẩu: seed không đặt mật khẩu demo cho tài khoản không phải do nó tạo). */
  warnings: string[];
  /** Tài khoản có sẵn mà chưa có mật khẩu (seed không đặt mật khẩu demo): CLI không in cách đăng nhập bằng mật khẩu demo. */
  passwordMissing: boolean;
}

/**
 * Bảo đảm BTC demo của `email` đủ điều kiện bán Vé có phí. Một transaction; chỉ thêm phần còn thiếu, và mã hóa lại Secret
 * Token của merchant demo khi bản đang lưu không giải mã được. Key hiện hành của merchant khác không giải mã được →
 * `UnreadableCredentialError`, rollback.
 */
export async function seedDevData(db: Database, { secretBox, email }: DevSeedOptions): Promise<DevSeedResult> {
  return db.transaction(async (tx) => {
    // Hai lần seed cùng lúc: lần sau chờ lần trước commit rồi thấy dữ liệu đã có.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('tickee:dev-seed'))`);
    const changes: string[] = [];
    const warnings: string[] = [];
    let passwordMissing = false;
    let created = false;

    let [user] = await tx.select({ id: users.id, phone: users.phone }).from(users).where(eq(users.email, email));
    // Số đăng nhập của seed, nếu chưa thuộc tài khoản nào khác (users.phone duy nhất).
    const wanted = seedPhoneFor(email);
    const [holder] = await tx.select({ id: users.id }).from(users).where(eq(users.phone, wanted));
    const phoneFree = holder === undefined || holder.id === user?.id;
    if (!user) {
      [user] = await tx
        .insert(users)
        .values({
          email,
          name: 'Chủ BTC Demo',
          phone: phoneFree ? wanted : null,
          emailVerified: true,
          consentedAt: sql`now()`,
        })
        .returning({ id: users.id, phone: users.phone });
      if (!user) throw new Error('INSERT users không trả về dòng nào');
      created = true;
      changes.push(`Tài khoản ${email} (đã đồng ý NĐ 13${user.phone ? `, số điện thoại ${user.phone}` : ''})`);
    } else if (user.phone === null && phoneFree) {
      await tx.update(users).set({ phone: wanted, updatedAt: sql`now()` }).where(eq(users.id, user.id));
      user.phone = wanted;
      changes.push(`Số điện thoại đăng nhập ${wanted} cho ${email}`);
    }
    const userId = user.id;
    const phone = user.phone;

    // Mật khẩu demo (công khai trong mã nguồn): CHỈ đặt cho dòng `users` do chính lần chạy này tạo. Tài khoản có sẵn mà
    // chưa có mật khẩu thì bỏ qua và cảnh báo (đặt mật khẩu công khai lên tài khoản thật là mở cửa cho người khác); tài khoản
    // đã có mật khẩu giữ nguyên.
    const [credential] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential')));
    if (!credential) {
      if (created) {
        await setPasswordWithDefaultHash(tx, userId, DEV_SEED_PASSWORD);
        changes.push(`Mật khẩu đăng nhập của ${email} (mật khẩu demo của seed)`);
      } else {
        passwordMissing = true;
        warnings.push(
          `Tài khoản ${email} có sẵn nhưng chưa có mật khẩu: seed KHÔNG đặt mật khẩu demo cho tài khoản không do nó tạo. ` +
            'Đặt mật khẩu bằng "Quên mật khẩu" trên trang đăng nhập (hoặc CLI account:reset-password).',
        );
      }
    }

    const [found] = await tx
      .select({ id: organizations.id })
      .from(organizations)
      .innerJoin(
        members,
        and(eq(members.organizationId, organizations.id), eq(members.userId, userId), eq(members.role, Role.OWNER)),
      )
      .where(eq(organizations.name, DEMO_ORGANIZATION_NAME))
      .orderBy(asc(organizations.createdAt), asc(organizations.id))
      .limit(1);
    let organizationId: string;
    if (found) {
      organizationId = found.id;
    } else {
      // BTC khác đang giữ `SEED_IPN_KEY` (vd. BTC demo của email khác): khóa ngẫu nhiên, BTC này dán URL IPN của mình
      // vào ô trên trang thanh toán giả.
      const seedKey = await seedIpnKeyFree(tx);
      const [created] = await tx
        .insert(organizations)
        .values({
          name: DEMO_ORGANIZATION_NAME,
          // Số liên hệ của BTC là số đăng nhập của Owner (một số).
          contactPhone: phone,
          tingeeIpnKey: seedKey ? SEED_IPN_KEY : newIpnKey(),
        })
        .returning({ id: organizations.id });
      if (!created) throw new Error('INSERT organizations không trả về dòng nào');
      organizationId = created.id;
      await tx.insert(members).values({ organizationId, userId, role: Role.OWNER });
      changes.push(`BTC "${DEMO_ORGANIZATION_NAME}", Owner ${email}`);
      changes.push(seedKey ? SEED_IPN_KEY_CHANGE : RANDOM_IPN_KEY_CHANGE);
    }

    const [existing] = await tx
      .select({
        id: tingeeCredentials.id,
        clientId: tingeeCredentials.clientId,
        secretTokenCiphertext: tingeeCredentials.secretTokenCiphertext,
      })
      .from(tingeeCredentials)
      .where(and(eq(tingeeCredentials.organizationId, organizationId), isNull(tingeeCredentials.retiredAt)));
    let credentialId: string;
    if (!existing) {
      const [created] = await tx
        .insert(tingeeCredentials)
        .values({
          organizationId,
          clientId: SEED_MERCHANT.clientId,
          secretTokenCiphertext: secretBox.seal(SEED_MERCHANT.secretToken),
          createdBy: userId,
        })
        .returning({ id: tingeeCredentials.id });
      if (!created) throw new Error('INSERT tingee_credentials không trả về dòng nào');
      credentialId = created.id;
      changes.push(`Key Tingee của merchant demo ${SEED_MERCHANT.clientId}`);
    } else {
      credentialId = existing.id;
      const reason = unreadableReason(secretBox, existing.secretTokenCiphertext);
      if (reason !== null) {
        if (existing.clientId !== SEED_MERCHANT.clientId) throw new UnreadableCredentialError(organizationId, reason);
        // Sửa tại chỗ (không thay dòng): tài khoản nhận tiền và Đơn cũ trỏ cùng credential, plaintext không đổi.
        await tx
          .update(tingeeCredentials)
          .set({ secretTokenCiphertext: secretBox.seal(SEED_MERCHANT.secretToken) })
          .where(eq(tingeeCredentials.id, existing.id));
        changes.push(
          `Mã hóa lại Secret Token của merchant demo ${SEED_MERCHANT.clientId} bằng khóa v${secretBox.currentVersion} ` +
            `của TINGEE_CREDENTIAL_KEYS (bản đang lưu không giải mã được: ${reason})`,
        );
      }
    }
    // BTC demo seed trước đây (khóa ngẫu nhiên) nhận `SEED_IPN_KEY` nếu chưa BTC nào giữ; BTC khác đang giữ thì giữ
    // nguyên khóa. Như lúc BTC lưu key lần đầu: BTC có key thì có `ipnKey`.
    const [current] = await tx
      .select({ ipnKey: organizations.tingeeIpnKey })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (current?.ipnKey !== SEED_IPN_KEY) {
      if (await seedIpnKeyFree(tx)) {
        await tx.update(organizations).set({ tingeeIpnKey: SEED_IPN_KEY }).where(eq(organizations.id, organizationId));
        changes.push(SEED_IPN_KEY_CHANGE);
      } else if (!current?.ipnKey) {
        const assigned = await tx
          .update(organizations)
          .set({ tingeeIpnKey: newIpnKey() })
          .where(and(eq(organizations.id, organizationId), isNull(organizations.tingeeIpnKey)))
          .returning({ id: organizations.id });
        if (assigned.length > 0) changes.push('Khóa định tuyến IPN của BTC');
      }
    }

    const [linked] = await tx
      .select({ id: payoutAccounts.id })
      .from(payoutAccounts)
      .where(and(eq(payoutAccounts.organizationId, organizationId), isNull(payoutAccounts.retiredAt)))
      .limit(1);
    if (!linked) {
      const account = SEED_PAYOUT_ACCOUNT;
      const accountLast4 = account.accountNumber.slice(-4);
      await tx.insert(payoutAccounts).values({
        organizationId,
        tingeeCredentialId: credentialId,
        vaAccountNumber: account.vaAccountNumber,
        bankBin: account.bankBin,
        bankName: account.bankName,
        accountType: account.accountType,
        accountLast4,
        accountName: account.accountName,
        tingeeShopId: account.shopId,
        tingeeAccountNumberId: SEED_MASTER_ACCOUNT_NUMBER_ID,
        isDefault: true,
        createdBy: userId,
      });
      changes.push(`Tài khoản nhận tiền mặc định ${account.bankName} ••••${accountLast4}`);
    }

    // Merchant con (Master Merchant): link thanh toán tạo bằng key Master và `merchantId` của BTC, nên BTC demo phải
    // `ready`. Dùng id cố định mà Tingee fake đăng ký sẵn lúc khởi động (`registerSeedMasterMerchant`). Chỉ gán khi BTC
    // chưa có merchant (`none`), id còn trống và không BTC `ready` nào khác dùng cùng số liên hệ; không thì để nguyên và
    // cảnh báo (BTC demo đó tự liên kết ngân hàng ở trang Tài khoản nhận tiền).
    const [org] = await tx
      .select({ state: organizations.tingeeMerchantState, contactPhone: organizations.contactPhone })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (org?.state === 'none') {
      const [holder] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.tingeeMerchantId, SEED_MASTER_MERCHANT_ID))
        .limit(1);
      const [samePhone] = org.contactPhone
        ? await tx
            .select({ id: organizations.id })
            .from(organizations)
            .where(
              and(
                eq(organizations.contactPhone, org.contactPhone),
                eq(organizations.tingeeMerchantState, 'ready'),
                ne(organizations.id, organizationId),
              ),
            )
            .limit(1)
        : [];
      if (!holder && !samePhone) {
        await tx
          .update(organizations)
          .set({ tingeeMerchantId: SEED_MASTER_MERCHANT_ID, tingeeMerchantState: 'ready' })
          .where(eq(organizations.id, organizationId));
        changes.push(`Merchant con demo ${SEED_MASTER_MERCHANT_ID} (sẵn sàng bán Vé có phí)`);
      } else {
        warnings.push(
          holder
            ? `Merchant con demo ${SEED_MASTER_MERCHANT_ID} đang thuộc BTC khác: BTC này chưa bán được Vé có phí cho tới khi ` +
                'liên kết ngân hàng ở trang Tài khoản nhận tiền.'
            : 'Số liên hệ của BTC này đã thuộc một BTC khác có merchant: BTC này chưa bán được Vé có phí.',
        );
      }
    }

    return { userId, organizationId, phone, changes, warnings, passwordMissing };
  });
}

export interface DevSeedIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

const USAGE = [
  'Cách dùng (ở gốc repo):',
  `  pnpm db:seed                   BTC demo cho ${DEFAULT_SEED_EMAIL}`,
  '  pnpm db:seed --email <email>   BTC demo cho tài khoản này (có sẵn hoặc tạo mới)',
  'Cần MIGRATION_DATABASE_URL (role tickee_migrator) và TINGEE_CREDENTIAL_KEYS (cùng giá trị với api), đọc từ .env.',
].join('\n');

class UsageError extends Error {}

function parseEmail(raw: string | undefined): string {
  if (raw === undefined) throw new UsageError('Thiếu giá trị cho --email.');
  const parsed = EmailAddress.safeParse(raw);
  if (!parsed.success) throw new UsageError('--email không phải email hợp lệ.');
  return parsed.data;
}

function parseArgs(argv: readonly string[]): { email: string } {
  let email = DEFAULT_SEED_EMAIL;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    // `--` tách tham số (vd. `pnpm db:seed -- --email …`): bỏ qua.
    if (arg === '--') continue;
    if (arg === '--email') email = parseEmail(argv[++i]);
    else if (arg.startsWith('--email=')) email = parseEmail(arg.slice('--email='.length));
    else throw new UsageError(arg.startsWith('-') ? `Tùy chọn lạ: ${arg}` : `Tham số lạ: ${arg}`);
  }
  return { email };
}

/** Mã lỗi Postgres/Node (`42P01`, `ECONNREFUSED`…), kèm gợi ý; không in message để không lộ chuỗi kết nối. */
function describeDbError(err: unknown): string {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const raw = e?.code ?? e?.cause?.code;
  const code = typeof raw === 'string' ? raw : err instanceof Error ? err.name : 'không rõ';
  if (code === '42P01') return `${code}: DB chưa migrate — chạy \`pnpm dev\` trước (pnpm dev tự migrate)`;
  if (code === 'ECONNREFUSED') return `${code}: Postgres chưa chạy — \`docker compose up -d --wait\``;
  return code;
}

/**
 * Hướng dẫn khi key hiện hành của BTC (không phải key merchant demo của seed) không giải mã được; không in bí mật nào.
 * api kiểm chữ ký IPN bằng mọi credential của BTC, kể cả đã thay: liên kết lại key chỉ sửa việc tạo link thanh toán mới.
 */
function unreadableCredentialHelp(err: UnreadableCredentialError, email: string, webOrigin: string): string {
  return [
    `Key Tingee hiện hành của BTC "${DEMO_ORGANIZATION_NAME}" (${email}) không giải mã được bằng TINGEE_CREDENTIAL_KEYS ` +
      `(${err.reason}). Đây không phải key merchant demo của seed (${SEED_MERCHANT.clientId}) nên seed không mã hóa lại ` +
      'được. Không đổi gì.',
    'Cách sửa:',
    '  - Đầy đủ: khôi phục trong .env giá trị cũ của phiên bản khóa đã mã hóa key này (không đổi giá trị của phiên bản',
    '    đã dùng; muốn đổi khóa thì thêm v<k+1> và giữ khóa cũ), khởi động lại `pnpm dev`, rồi chạy lại `pnpm db:seed`.',
    '  - Không còn giá trị cũ: dựng lại DB local (`docker compose down -v`, rồi `pnpm dev` và `pnpm db:seed`).',
    `  - Liên kết lại key Tingee ở trang Tài khoản nhận tiền (${webOrigin}/btc/${err.organizationId}/tai-khoan-nhan-tien)`,
    '    chỉ sửa được việc tạo link thanh toán mới: còn credential nào của BTC (hiện hành hay đã thay) không giải mã được',
    '    thì IPN của BTC này vẫn trả 500.',
  ].join('\n');
}

/**
 * CLI của seed; trả mã thoát (0 = xong, kể cả "không đổi"). Tham số sai, thiếu biến, `NODE_ENV=production`, lỗi DB hoặc
 * key hiện hành của merchant khác không giải mã được: mã ≠ 0 và không đổi gì trong DB.
 */
export async function runDevSeed(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
  io: DevSeedIo = { out: (l) => console.log(l), err: (l) => console.error(l) },
): Promise<number> {
  let email: string;
  try {
    ({ email } = parseArgs(argv));
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    io.err(`${err.message}\n${USAGE}`);
    return 2;
  }

  let config: MigrateConfig;
  try {
    const loaded = loadConfig({ ...env, APP_ROLE: 'migrate' });
    if (loaded.APP_ROLE !== 'migrate') throw new Error('loadConfig trả sai vai');
    config = loaded;
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    io.err(err.message);
    return 2;
  }
  if (config.NODE_ENV === 'production') {
    io.err('Seed chỉ dùng cho dev local: từ chối chạy khi NODE_ENV=production. Không đổi gì.');
    return 1;
  }

  let secretBox: SecretBox;
  try {
    const keys = env.TINGEE_CREDENTIAL_KEYS;
    if (!keys) throw new CredentialKeysError('thiếu');
    secretBox = new SecretBox(parseCredentialKeys(keys));
  } catch (err) {
    if (!(err instanceof CredentialKeysError)) throw err;
    io.err(`Cấu hình môi trường không hợp lệ: TINGEE_CREDENTIAL_KEYS (${err.message}). Không đổi gì.`);
    return 2;
  }

  const db = new Database({
    connectionString: config.MIGRATION_DATABASE_URL,
    max: 1,
    applicationName: 'tickee-dev-seed',
  });
  const webOrigin = env.WEB_ORIGIN || 'http://localhost:3000';
  let result: DevSeedResult;
  try {
    result = await seedDevData(db, { secretBox, email });
  } catch (err) {
    if (err instanceof UnreadableCredentialError) {
      io.err(unreadableCredentialHelp(err, email, webOrigin));
      return 1;
    }
    io.err(`Lỗi khi ghi DB (${describeDbError(err)}). Không đổi gì.`);
    return 1;
  } finally {
    await db.close();
  }

  if (result.changes.length === 0) {
    io.out(`Không đổi: BTC "${DEMO_ORGANIZATION_NAME}" của ${email} đã đủ điều kiện bán Vé có phí.`);
  } else {
    io.out('Đã seed dữ liệu dev:');
    for (const change of result.changes) io.out(`  + ${change}`);
  }
  for (const warning of result.warnings) io.out(`Cảnh báo: ${warning}`);
  if (result.passwordMissing) return 0;
  io.out(
    `Đăng nhập ${webOrigin}/dang-nhap bằng ${result.phone ? `số điện thoại ${result.phone} hoặc ` : ''}email ${email}, ` +
      `mật khẩu ${DEV_SEED_PASSWORD} (mật khẩu demo của seed; tài khoản đã có mật khẩu riêng thì dùng mật khẩu đó).`,
  );
  return 0;
}
