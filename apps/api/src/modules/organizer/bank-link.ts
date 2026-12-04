import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BLOCKED_BANK_BINS,
  ErrorCode,
  isBlockedBankBin,
  RealtimeTopic,
  type BankLinkSession,
  type PayoutAccountOverview,
  type SyncPayoutAccountRequest,
} from '@tickee/contracts';
import { and, eq, gte, isNull } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import type { AccessContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, dbNow, uniqueViolation, type Database, type DbExecutor } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { BOSS } from '../../platform/jobs/index.js';
import { realtime } from '../../platform/realtime/index.js';
import { bankLinkScriptUrl, TINGEE_MASTER, type TingeeMasterClient } from '../tingee/index.js';
import { MerchantProvisioner, merchantIdOf } from './merchant-provisioning.js';
import { lockOrganizationById } from './organization-lock.js';
import { DefaultPayoutQueues, enqueueDefaultPayoutChanged } from './payout-default-jobs.js';
import { CURRENT_VA_KEY, PayoutAccountService } from './payout-account.service.js';
import { members, organizations, payoutAccounts } from './schema.js';

/*
 * Liên kết tài khoản nhận tiền qua Bank Link (đợt 2): BTC mở phiên liên kết (`link-session`), SDK của nhà cung cấp chạy
 * ở trình duyệt, rồi tài khoản được kích hoạt từ MỘT trong hai nguồn: web gọi `sync` sau khi SDK báo thành công, hoặc
 * webhook chung của nhà cung cấp (`payment/bank-link-webhook.controller.ts`). Cả hai đi qua `activateLinkedAccount`:
 * thông tin tài khoản luôn đọc lại từ nhà cung cấp theo merchant con của chính BTC (`get-va-paging`), không bao giờ tin
 * số liệu từ trình duyệt hay `metadata`. VA không nằm trong danh sách `active` của đúng merchant đó thì không kích hoạt
 * gì; BTC không `ready` (chưa mở, `conflict`) không có merchant nên không kích hoạt được.
 *
 * Nhà cung cấp luôn được gọi NGOÀI transaction. Ghi một transaction có khóa dòng BTC, kiểm lại merchant của BTC không đổi
 * và VA chưa liên kết; unique index một phần (BTC, VA hiện hành) là lưới an toàn cuối. Hai nguồn tới đồng thời thì đúng một
 * dòng và một email (nguồn thua thấy `already_linked`).
 *
 * Lỗi của client Master là lỗi miền viết cho luồng key cũ (thông điệp có thể nêu key hay tên nhà cung cấp): không bao giờ
 * đưa ra người gọi, chỉ log mã; người gọi nhận `PAYMENT_PROVIDER_UNAVAILABLE` trung tính.
 */

/** `sync` không kèm số VA chỉ nhận tài khoản nhà cung cấp ghi nhận trong khoảng này (một phiên liên kết dài nhất). */
export const RECENT_LINK_WINDOW_MS = 60 * 60 * 1000;

/** Token DI của `BankLinkSettings`. */
export const BANK_LINK_SETTINGS = Symbol('BANK_LINK_SETTINGS');

export interface BankLinkSettings {
  /** `TINGEE_BASE_URL`: suy ra script SDK. */
  baseUrl: string;
  /** `TINGEE_BANK_LINK_REQUIRES_SHOP`: tạo cửa hàng cho BTC trước khi tạo phiên và gửi `shopId`. */
  requiresShop: boolean;
}

export type ActivationResult = 'activated' | 'already_linked' | 'not_found' | 'blocked_bank' | 'superseded';

export interface ActivationDeps {
  db: Database;
  master: TingeeMasterClient;
  boss: PgBoss;
  queues: DefaultPayoutQueues;
}

export interface ActivationInput {
  organizationId: string;
  vaAccountNumber: string;
  /** Người bấm (`sync`); `null` khi do webhook: `created_by` là Owner của BTC. */
  actorUserId: string | null;
  /**
   * Thời điểm của sự kiện webhook (`x-request-timestamp`); chỉ đường webhook truyền. Có thì VA mà BTC đã hủy liên kết vào
   * hoặc sau thời điểm này không được kích hoạt lại (`superseded`): webhook gửi lại không khôi phục tài khoản Owner vừa
   * hủy. `sync` (thao tác của Owner) không truyền.
   */
  eventAt?: Date;
}

const pa = payoutAccounts;

const currentVas = async (db: DbExecutor, organizationId: string): Promise<Set<string>> => {
  const rows = await db
    .select({ va: pa.vaAccountNumber })
    .from(pa)
    .where(and(eq(pa.organizationId, organizationId), isNull(pa.retiredAt)));
  return new Set(rows.map((row) => row.va));
};

/**
 * Kích hoạt VA `vaAccountNumber` của merchant con của BTC thành tài khoản nhận tiền. Kết quả:
 * - `not_found`: BTC không `ready` (không có merchant), hoặc VA không có trong danh sách `active` của merchant đó;
 * - `blocked_bank`: ngân hàng của VA trong `BLOCKED_BANK_BINS` (không lưu gì);
 * - `already_linked`: BTC đã có dòng chưa hủy cùng VA (gọi lặp, hoặc nguồn kia vừa kích hoạt);
 * - `superseded` (chỉ khi có `eventAt`): BTC đã hủy liên kết VA này vào hoặc sau `eventAt`; không làm gì;
 * - `activated`: đã chèn dòng; tài khoản đầu tiên của BTC thành mặc định và enqueue email đổi tài khoản mặc định.
 * Ném khi nhà cung cấp không trả lời (người gọi tự quyết: `sync` trả 503, webhook trả 503 để được gửi lại).
 */
export async function activateLinkedAccount(deps: ActivationDeps, input: ActivationInput): Promise<ActivationResult> {
  const { db, master, boss, queues } = deps;
  const { organizationId, vaAccountNumber } = input;
  const merchantId = await merchantIdOf(db.orm, organizationId);
  if (merchantId === null) return 'not_found';
  if ((await currentVas(db.orm, organizationId)).has(vaAccountNumber)) return 'already_linked';

  const accounts = await master.listAccounts(merchantId);
  const chosen = accounts.find((account) => account.vaAccountNumber === vaAccountNumber);
  if (!chosen) return 'not_found';
  if (isBlockedBankBin(chosen.bankBin)) return 'blocked_bank';

  // pg-boss đã start và queue đã có (ngoài transaction): `enqueue` cần cả hai.
  await queues.ready();
  try {
    return await db.transaction(async (tx) => {
      if (!(await lockOrganizationById(tx, organizationId))) return 'not_found';
      // Merchant của BTC có thể đã đổi (Quản trị duyệt lại) hoặc BTC vào `conflict` trong lúc gọi nhà cung cấp.
      if ((await merchantIdOf(tx, organizationId)) !== merchantId) return 'not_found';
      const linked = await currentVas(tx, organizationId);
      if (linked.has(vaAccountNumber)) return 'already_linked';
      if (input.eventAt) {
        // Cùng transaction đã khóa BTC với `unlink`: hủy liên kết xen vào giữa không lọt qua được.
        const [newer] = await tx
          .select({ id: pa.id })
          .from(pa)
          .where(and(eq(pa.organizationId, organizationId), eq(pa.vaAccountNumber, vaAccountNumber), gte(pa.retiredAt, input.eventAt)))
          .limit(1);
        if (newer) return 'superseded';
      }
      const isDefault = linked.size === 0;

      const [owner] = await tx
        .select({ userId: members.userId })
        .from(members)
        .where(and(eq(members.organizationId, organizationId), eq(members.role, 'owner')));
      const actorUserId = input.actorUserId ?? owner?.userId;
      if (!actorUserId) throw new Error('BTC không có Owner');

      const [created] = await tx
        .insert(pa)
        .values({
          organizationId,
          tingeeCredentialId: null,
          vaAccountNumber: chosen.vaAccountNumber,
          bankBin: chosen.bankBin,
          bankName: chosen.bankName,
          accountType: chosen.accountType,
          accountLast4: chosen.accountLast4,
          accountName: chosen.accountName,
          tingeeShopId: chosen.shopId,
          tingeeAccountNumberId: chosen.accountNumberId,
          isDefault,
          createdBy: actorUserId,
        })
        .returning({ id: pa.id });
      if (!created) throw new Error('INSERT payout_accounts không trả về dòng nào');
      await audit.record(tx, {
        actorUserId: input.actorUserId,
        organizationId,
        action: 'payout_account.linked',
        target: { type: 'payout_account', id: created.id },
        changedFields: [
          'va_account_number',
          'bank_bin',
          'bank_name',
          'account_type',
          'account_last4',
          'account_name',
          'tingee_shop_id',
          'tingee_account_number_id',
          ...(isDefault ? ['is_default'] : []),
          'linked_at',
        ],
      });
      if (isDefault) {
        await audit.record(tx, {
          actorUserId: input.actorUserId,
          organizationId,
          action: 'payout_account.default_changed',
          target: { type: 'payout_account', id: created.id },
          changedFields: ['is_default'],
        });
        // Trước đó BTC không có tài khoản nhận tiền nào ("chưa có") → tài khoản này.
        await enqueueDefaultPayoutChanged(boss, tx, {
          organizationId,
          previousAccountId: null,
          nextAccountId: created.id,
          actorUserId,
          changedAt: (await dbNow(tx)).toISOString(),
          reason: 'default_changed',
        });
      }
      // Banner `PAYOUT_ACCOUNT_NOT_LINKED` và tổng quan tải lại ngay.
      await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, organizationId);
      return 'activated' as const;
    });
  } catch (err) {
    // Khóa dòng BTC đã xếp hàng các nguồn; unique index một phần là lưới an toàn cuối cùng.
    if (uniqueViolation(err) === CURRENT_VA_KEY) return 'already_linked';
    throw err;
  }
}

const providerUnavailable = () =>
  new AppError(ErrorCode.PAYMENT_PROVIDER_UNAVAILABLE, 'Chưa kết nối được dịch vụ liên kết ngân hàng. Thử lại sau ít phút.');

/** Mã ngân hàng của `BLOCKED_BANK_BINS` nhớ trong tiến trình tối đa chừng này. */
export const BANK_CODES_TTL_MS = 60 * 60 * 1000;
/** Tra mã không được: không thử lại trong chừng này (không chặn từng request bằng một lời gọi chậm). */
export const BANK_CODES_FAILURE_TTL_MS = 60 * 1000;

const errorCodeOf = (err: unknown): string => (err instanceof AppError ? err.code : err instanceof Error ? err.name : 'unknown');

@Injectable()
export class BankLinkService {
  private readonly logger = new Logger('BankLinkService');
  private bankCodes: { codes: string[]; expiresAt: number } | null = null;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TINGEE_MASTER) private readonly master: TingeeMasterClient,
    @Inject(MerchantProvisioner) private readonly provisioner: MerchantProvisioner,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(DefaultPayoutQueues) private readonly queues: DefaultPayoutQueues,
    @Inject(PayoutAccountService) private readonly payout: PayoutAccountService,
    @Inject(BANK_LINK_SETTINGS) private readonly settings: BankLinkSettings,
  ) {}

  /** Đồng hồ của bộ nhớ đệm mã ngân hàng. */
  protected now: () => number = Date.now;

  /** Quên mã ngân hàng đã nhớ (test; lần tạo phiên sau tra lại). */
  forgetBankCodes(): void {
    this.bankCodes = null;
  }

  /**
   * Phiên liên kết cho BTC. Merchant chưa `ready` thì `ensure` một lần (có thể `ready` ngay lúc này); vẫn chưa →
   * `MERCHANT_NOT_READY`. `metadata` chỉ mang `organizationId` (webhook không tin nó; chỉ để đối chiếu khi gỡ lỗi).
   */
  async linkSession(ctx: AccessContext): Promise<BankLinkSession> {
    const organizationId = ctx.organizationId;
    let merchantId = await merchantIdOf(this.db.orm, organizationId);
    if (merchantId === null) {
      await this.provisioner.ensureWithin(organizationId);
      merchantId = await merchantIdOf(this.db.orm, organizationId);
    }
    if (merchantId === null) {
      throw new AppError(
        ErrorCode.MERCHANT_NOT_READY,
        'BTC chưa sẵn sàng liên kết tài khoản nhận tiền.',
      );
    }
    try {
      const shopId = this.settings.requiresShop ? await this.shopOf(organizationId, merchantId) : undefined;
      const disallowedBanks = await this.disallowedBanks();
      const url = await this.master.createBankLinkSession({
        merchantId,
        ...(shopId === undefined ? {} : { shopId }),
        disallowedBanks,
        metadata: JSON.stringify({ organizationId }),
      });
      return { url, scriptUrl: bankLinkScriptUrl(this.settings.baseUrl) };
    } catch (err) {
      this.logger.warn({ organizationId, error: errorCodeOf(err) }, 'Không tạo được phiên liên kết ngân hàng');
      throw providerUnavailable();
    }
  }

  /**
   * Sau khi SDK báo thành công: kích hoạt VA (đọc lại từ nhà cung cấp theo merchant của BTC) rồi trả tổng quan mới.
   * `not_found` → 404 `PAYOUT_ACCOUNT_UNAVAILABLE`; `blocked_bank` → 400 `BANK_NOT_SUPPORTED`; `already_linked` → như
   * thành công (gọi lặp không lỗi).
   */
  async sync(ctx: AccessContext, input: SyncPayoutAccountRequest): Promise<PayoutAccountOverview> {
    const result =
      input.vaAccountNumber === undefined
        ? await this.activateRecent(ctx)
        : await this.activate({
            organizationId: ctx.organizationId,
            vaAccountNumber: input.vaAccountNumber,
            actorUserId: ctx.userId,
          });
    if (result === 'not_found' || result === 'superseded') {
      throw new AppError(
        ErrorCode.PAYOUT_ACCOUNT_UNAVAILABLE,
        'Không tìm thấy tài khoản này trong các tài khoản đã liên kết. Thử liên kết lại.',
        { status: 404 },
      );
    }
    if (result === 'blocked_bank') {
      throw new AppError(ErrorCode.BANK_NOT_SUPPORTED, 'Chưa hỗ trợ VietinBank. Chọn tài khoản ở ngân hàng khác.', { status: 400 });
    }
    return this.payout.current(ctx);
  }

  /**
   * `sync` không kèm số VA: cửa sổ liên kết đã đóng mà web không nhận được số (người dùng đóng cửa sổ ở màn hình "thành
   * công", hoặc kết quả của SDK thiếu số). Kích hoạt các tài khoản `active` của merchant của BTC mà nhà cung cấp ghi nhận
   * trong `RECENT_LINK_WINDOW_MS` gần đây và BTC CHƯA TỪNG có (kể cả đã hủy liên kết): không đưa lại tài khoản Owner đã hủy,
   * không tự thêm tài khoản cũ của một merchant có sẵn. Cũ trước, nên tài khoản liên kết trước thành mặc định. Kết quả gộp:
   * có tài khoản dùng được → `activated`/`already_linked`; chỉ có ngân hàng bị chặn → `blocked_bank`; không có gì → `not_found`.
   */
  private async activateRecent(ctx: AccessContext): Promise<ActivationResult> {
    const organizationId = ctx.organizationId;
    const merchantId = await merchantIdOf(this.db.orm, organizationId);
    if (merchantId === null) return 'not_found';
    let accounts;
    try {
      accounts = await this.master.listAccounts(merchantId);
    } catch (err) {
      this.logger.warn({ organizationId, error: errorCodeOf(err) }, 'Không đọc được tài khoản vừa liên kết');
      throw providerUnavailable();
    }
    const known = new Set(
      (
        await this.db.orm
          .select({ va: payoutAccounts.vaAccountNumber })
          .from(payoutAccounts)
          .where(eq(payoutAccounts.organizationId, organizationId))
      ).map((row) => row.va),
    );
    const since = this.now() - RECENT_LINK_WINDOW_MS;
    const recent = accounts
      .filter((a) => a.createdAt !== null && a.createdAt.getTime() >= since && !known.has(a.vaAccountNumber))
      .sort((a, b) => a.createdAt!.getTime() - b.createdAt!.getTime());
    let outcome: ActivationResult = 'not_found';
    for (const account of recent) {
      const result = await this.activate({ organizationId, vaAccountNumber: account.vaAccountNumber, actorUserId: ctx.userId });
      if (result === 'activated' || result === 'already_linked') outcome = 'activated';
      else if (result === 'blocked_bank' && outcome === 'not_found') outcome = 'blocked_bank';
    }
    return outcome;
  }

  /** `activateLinkedAccount` với lỗi nhà cung cấp đổi thành lỗi trung tính. */
  private async activate(input: ActivationInput): Promise<ActivationResult> {
    try {
      return await activateLinkedAccount(
        { db: this.db, master: this.master, boss: this.boss, queues: this.queues },
        input,
      );
    } catch (err) {
      if (err instanceof AppError && err.code === ErrorCode.NOT_A_MEMBER) throw err;
      this.logger.warn({ organizationId: input.organizationId, error: errorCodeOf(err) }, 'Không kích hoạt được tài khoản liên kết');
      throw providerUnavailable();
    }
  }

  /** `shopId` của BTC: dùng cái đã lưu, chưa có thì tạo cửa hàng theo tên BTC và lưu. */
  private async shopOf(organizationId: string, merchantId: number): Promise<number> {
    const [org] = await this.db.orm
      .select({ shopId: organizations.tingeeShopId, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (org?.shopId != null) return org.shopId;
    const shopId = await this.master.ensureShop(merchantId, org?.name ?? 'Tickee');
    await this.db.orm
      .update(organizations)
      .set({ tingeeShopId: shopId })
      .where(and(eq(organizations.id, organizationId), eq(organizations.tingeeMerchantId, merchantId), isNull(organizations.tingeeShopId)));
    return shopId;
  }

  /**
   * Mã ngân hàng (không phải BIN) của `BLOCKED_BANK_BINS`, nhớ trong tiến trình. Tra không được hoặc không ra mã nào thì
   * trả mảng rỗng (bỏ `disallowedBanks`; kích hoạt vẫn chặn theo BIN).
   */
  private async disallowedBanks(): Promise<string[]> {
    const now = this.now();
    if (this.bankCodes && this.bankCodes.expiresAt > now) return this.bankCodes.codes;
    try {
      const banks = await this.master.listBanks();
      const codes = banks.filter((bank) => (BLOCKED_BANK_BINS as readonly string[]).includes(bank.bin)).map((bank) => bank.code);
      this.bankCodes = { codes, expiresAt: now + (codes.length > 0 ? BANK_CODES_TTL_MS : BANK_CODES_FAILURE_TTL_MS) };
    } catch (err) {
      this.logger.warn({ error: errorCodeOf(err) }, 'Không tra được mã ngân hàng bị chặn; bỏ disallowedBanks');
      this.bankCodes = { codes: [], expiresAt: now + BANK_CODES_FAILURE_TTL_MS };
    }
    return this.bankCodes.codes;
  }
}
