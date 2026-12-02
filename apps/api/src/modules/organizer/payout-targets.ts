import { and, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { SecretBox } from '../../platform/crypto/index.js';
import type { DbExecutor } from '../../platform/db/index.js';
import type { TingeeCredential } from '../tingee/index.js';
import { organizations, payoutAccounts, tingeeCredentials } from './schema.js';

/*
 * Read model tài khoản nhận tiền cho `ordering` (Story 3.4, AD-6, AD-35), người nhận IPN cho `payment` (Story 3.5,
 * AD-7), credential đã chụp của Đơn cho Đối soát bù (Story 4.1) và credential hiện hành cho dò dịch vụ (Story 4.2). `organizer` chỉ đọc: không ghi gì, không giữ secret. Khóa giải mã (`SecretBox`) do bên gọi truyền vào;
 * credential đã giải mã chỉ sống trong lời gọi Tingee hay lần kiểm chữ ký của bên gọi, không bao giờ được lưu hay log.
 */

const pa = payoutAccounts;
const cred = tingeeCredentials;

/**
 * Nơi nhận tiền của Đơn mới: tài khoản mà link của Đơn dùng (tài khoản Sự kiện đã chọn nếu còn liên kết, không thì tài
 * khoản mặc định của BTC) và credential (đã giải mã) để ký `create-link`.
 */
export interface PayoutTarget {
  payoutAccountId: string;
  /** VA Tingee dùng để nhận tiền (`create-link` truyền số này). */
  vaAccountNumber: string;
  /**
   * `tingee_credentials.id` của credential hiện hành (Story 4.2): lời gọi bằng key này bị từ chối thì chỉ bật cờ dịch vụ
   * thanh toán khi credential vẫn hiện hành lúc ghi (`suspendPaymentService`).
   */
  credentialId: string;
  credential: TingeeCredential;
  /** Tên chủ tài khoản (PII). */
  accountName: string;
  bankName: string;
}

/**
 * Quy tắc DUY NHẤT chọn tài khoản cho link của Đơn mới (dùng cho cả `payoutTargetOf` và `payoutRecipientOf`, để người
 * Người mua thấy và nơi tiền về không lệch nhau): trong các tài khoản còn liên kết (`retired_at IS NULL`) của BTC có
 * credential còn hiện hành, lấy `preferredAccountId` nếu có, không thì tài khoản mặc định. Truy vấn gọi phải
 * `from(pa).innerJoin(cred, eq(cred.id, pa.tingeeCredentialId))` rồi `.where(where).orderBy(...order).limit(1)`.
 */
function newOrderAccountRule(organizationId: string, preferredAccountId: string | null): { where: SQL; order: SQL[] } {
  const chosen = preferredAccountId === null ? eq(pa.isDefault, true) : or(eq(pa.id, preferredAccountId), eq(pa.isDefault, true))!;
  return {
    where: and(
      eq(pa.organizationId, organizationId),
      isNull(pa.retiredAt),
      eq(cred.organizationId, organizationId),
      isNull(cred.retiredAt),
      chosen,
    )!,
    // Tài khoản đã chọn đứng trước tài khoản mặc định.
    order: preferredAccountId === null ? [] : [sql`${pa.id} = ${preferredAccountId} DESC`],
  };
}

/**
 * Nơi nhận tiền của Đơn mới của BTC `organizationId`: tài khoản `preferredAccountId` (tài khoản Sự kiện đã chọn) khi nó
 * thuộc đúng BTC, còn liên kết (`retired_at IS NULL`) và credential của nó còn hiện hành; mọi trường hợp khác (không
 * chọn, tài khoản đã hủy liên kết, credential đã thay, thuộc BTC khác) → tài khoản mặc định hiện hành của BTC (credential
 * hiện hành: tài khoản mặc định luôn thuộc credential hiện hành). BTC không còn tài khoản mặc định (chưa liên kết, hoặc
 * đã hủy liên kết hết) → `null`. Secret Token giải mã bằng `secretBox`. Ciphertext hỏng hay thiếu khóa giải mã → ném
 * `SecretBoxError`.
 */
export async function payoutTargetOf(
  db: DbExecutor,
  secretBox: SecretBox,
  input: { organizationId: string; preferredAccountId: string | null },
): Promise<PayoutTarget | null> {
  const rule = newOrderAccountRule(input.organizationId, input.preferredAccountId);
  const [row] = await db
    .select({
      payoutAccountId: pa.id,
      vaAccountNumber: pa.vaAccountNumber,
      accountName: pa.accountName,
      bankName: pa.bankName,
      credentialId: cred.id,
      clientId: cred.clientId,
      secretTokenCiphertext: cred.secretTokenCiphertext,
    })
    .from(pa)
    .innerJoin(cred, eq(cred.id, pa.tingeeCredentialId))
    .where(rule.where)
    .orderBy(...rule.order)
    .limit(1);
  if (!row) return null;
  return {
    payoutAccountId: row.payoutAccountId,
    vaAccountNumber: row.vaAccountNumber,
    credentialId: row.credentialId,
    credential: { clientId: row.clientId, secretToken: secretBox.open(row.secretTokenCiphertext) },
    accountName: row.accountName,
    bankName: row.bankName,
  };
}

/**
 * Một credential Tingee của BTC với Secret Token đã giải mã, để kiểm chữ ký IPN và ký phản hồi xác thực URL IPN
 * (`url-validation`).
 */
export interface IpnCredential {
  /** `tingee_credentials.id`: IPN chỉ khớp secret của credential đã thay thì phải ràng được Đơn của credential này. */
  id: string;
  /** `x-client-id` (không phải secret): request xác thực URL IPN gửi kèm để chọn credential ký phản hồi. */
  clientId: string;
  secretToken: string;
  /** Credential hiện hành (`retired_at IS NULL`). */
  current: boolean;
}

/** BTC sở hữu một `ipnKey` và các credential để kiểm chữ ký IPN, theo thứ tự thử. */
export interface IpnRecipient {
  organizationId: string;
  /**
   * Credential hiện hành trước, rồi các credential đã thay (`retired_at`), mới thay nhất trước. Secret của credential
   * đã thay chỉ có hiệu lực với IPN của Đơn có link tạo bằng chính credential đó (AD-35, Story 3.5). Rỗng khi BTC chưa
   * từng lưu credential.
   */
  credentials: IpnCredential[];
}

/**
 * BTC sở hữu `ipnKey` (`organizations.tingee_ipn_key`, AD-7) cùng mọi credential Tingee của BTC, Secret Token giải mã
 * bằng `secretBox`. Không có BTC nào → `null`. Ciphertext hỏng hay thiếu khóa giải mã → ném `SecretBoxError` (cấu hình
 * sai: IPN trả 500 để Tingee gửi lại).
 */
export async function ipnRecipientOf(db: DbExecutor, secretBox: SecretBox, ipnKey: string): Promise<IpnRecipient | null> {
  const [org] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.tingeeIpnKey, ipnKey));
  if (!org) return null;
  const rows = await db
    .select({
      id: cred.id,
      clientId: cred.clientId,
      secretTokenCiphertext: cred.secretTokenCiphertext,
      retiredAt: cred.retiredAt,
    })
    .from(cred)
    .where(eq(cred.organizationId, org.id))
    .orderBy(sql`${cred.retiredAt} DESC NULLS FIRST`, desc(cred.createdAt), desc(cred.id));
  return {
    organizationId: org.id,
    credentials: rows.map((row) => ({
      id: row.id,
      clientId: row.clientId,
      secretToken: secretBox.open(row.secretTokenCiphertext),
      current: row.retiredAt === null,
    })),
  };
}

/**
 * Id credential Tingee mà tài khoản nhận tiền `payoutAccountId` được đọc bằng (`payout_accounts.tingee_credential_id`,
 * kể cả khi tài khoản hay credential đã bị thay). Không có tài khoản → `null`. Không giải mã gì.
 */
export async function payoutAccountCredentialOf(db: DbExecutor, payoutAccountId: string): Promise<string | null> {
  const [row] = await db
    .select({ credentialId: pa.tingeeCredentialId })
    .from(pa)
    .where(eq(pa.id, payoutAccountId));
  return row?.credentialId ?? null;
}

/**
 * Credential Tingee (Secret Token giải mã bằng `secretBox`) mà tài khoản nhận tiền `payoutAccountId` của BTC
 * `organizationId` được đọc bằng: credential đã ký link của một Đơn (`orders.payout_account_id`, chụp ở TX2), kể cả khi
 * tài khoản hay credential đã bị thay hoặc gỡ mềm (`retired_at`). Đối soát bù (Story 4.1) gọi ngay trước lời gọi Tingee;
 * credential không được lưu hay log. Tài khoản không có, hoặc không thuộc BTC đó → `null`. Ciphertext hỏng hay thiếu
 * khóa giải mã → ném `SecretBoxError`.
 */
export async function payoutCredentialOf(
  db: DbExecutor,
  secretBox: SecretBox,
  input: { organizationId: string; payoutAccountId: string },
): Promise<TingeeCredential | null> {
  const [row] = await db
    .select({ clientId: cred.clientId, secretTokenCiphertext: cred.secretTokenCiphertext })
    .from(pa)
    .innerJoin(cred, eq(cred.id, pa.tingeeCredentialId))
    .where(
      and(
        eq(pa.id, input.payoutAccountId),
        eq(pa.organizationId, input.organizationId),
        eq(cred.organizationId, input.organizationId),
      ),
    );
  if (!row) return null;
  return { clientId: row.clientId, secretToken: secretBox.open(row.secretTokenCiphertext) };
}

/**
 * Nhãn một tài khoản nhận tiền của BTC `organizationId`, chỉ khi tài khoản còn liên kết (`retired_at IS NULL`).
 * Tài khoản không có, đã hủy liên kết hoặc của BTC khác → `null`.
 */
export async function payoutAccountLabelOf(
  db: DbExecutor,
  input: { organizationId: string; payoutAccountId: string },
): Promise<{ id: string; bankName: string; accountLast4: string; accountName: string } | null> {
  const [row] = await db
    .select({ id: pa.id, bankName: pa.bankName, accountLast4: pa.accountLast4, accountName: pa.accountName })
    .from(pa)
    .where(and(eq(pa.id, input.payoutAccountId), eq(pa.organizationId, input.organizationId), isNull(pa.retiredAt)));
  return row ?? null;
}

/** Người nhận tiền hiện cho Người mua (`recipient-trust-block`). Không có credential hay VA. */
export interface PayoutRecipient {
  organizationName: string;
  /** Tên chủ tài khoản (PII); BTC không còn tài khoản nào → `null`. */
  accountName: string | null;
  bankName: string | null;
}

/**
 * Người nhận tiền của một Đơn: tên BTC, và tên chủ tài khoản + ngân hàng của tài khoản `payoutAccountId` (tài khoản đã
 * chụp lúc gắn link, kể cả khi đã hủy liên kết sau đó). `payoutAccountId` `null` (chưa chụp) → tài khoản mà link sẽ dùng
 * theo cùng quy tắc với `payoutTargetOf` (`preferredAccountId` nếu còn liên kết, không thì tài khoản mặc định); không
 * giải mã gì. Không có tài khoản → hai trường đó `null`. BTC không tồn tại → `null`.
 */
export async function payoutRecipientOf(
  db: DbExecutor,
  input: { organizationId: string; payoutAccountId: string | null; preferredAccountId: string | null },
): Promise<PayoutRecipient | null> {
  const { organizationId, payoutAccountId } = input;
  if (payoutAccountId !== null) {
    const [row] = await db
      .select({ organizationName: organizations.name, accountName: pa.accountName, bankName: pa.bankName })
      .from(organizations)
      .leftJoin(pa, and(eq(pa.organizationId, organizations.id), eq(pa.id, payoutAccountId)))
      .where(eq(organizations.id, organizationId))
      .limit(1);
    return row ? { organizationName: row.organizationName, accountName: row.accountName, bankName: row.bankName } : null;
  }
  const rule = newOrderAccountRule(organizationId, input.preferredAccountId);
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId));
  if (!org) return null;
  const [account] = await db
    .select({ accountName: pa.accountName, bankName: pa.bankName })
    .from(pa)
    .innerJoin(cred, eq(cred.id, pa.tingeeCredentialId))
    .where(rule.where)
    .orderBy(...rule.order)
    .limit(1);
  return { organizationName: org.name, accountName: account?.accountName ?? null, bankName: account?.bankName ?? null };
}
