import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import { OpsAlertKind, OpsAlerts } from '../../platform/alerts/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, uniqueViolation, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { TINGEE_MASTER, type TingeeMasterClient } from '../tingee/index.js';
import { READY_PHONE_KEY } from './contact-phone.js';
import { lockOrganizationById } from './organization-lock.js';
import { organizations } from './schema.js';

/*
 * Mở merchant con cho BTC dưới Master Merchant.
 *
 * Nhà cung cấp gắn một merchant CÓ SẴN vào nền tảng khi số điện thoại đã tồn tại (thay vì tạo mới), mà Tickee không xác
 * minh số điện thoại thuộc về ai. Vì vậy `ready` (dùng được tài khoản nhận tiền của merchant) chỉ khi chứng minh được:
 *  - merchant vừa do Tickee tạo (`code` nhà cung cấp trả về đúng bằng `code` Tickee gửi), hoặc
 *  - BTC đã được xác minh từ trước (`tingee_legacy_verified`), hoặc
 *  - Quản trị đã duyệt (`merchant-admin.ts`).
 * Mọi trường hợp không chắc chắn là `conflict`, không bao giờ là `ready`.
 */

export type EnsureResult = 'ready' | 'conflict' | 'pending' | 'phone_required';

/** Thời gian tối đa một request (tạo BTC, đổi SĐT) chờ `ensure`; quá hạn thì trả lời, `ensure` vẫn chạy nốt ở nền. */
export const ENSURE_REQUEST_BUDGET_MS = 4_000;

/**
 * Danh sách merchant của nhà cung cấp không trả `code`, nên bằng chứng "merchant vừa do Tickee tạo" là `creationTime` không
 * cũ hơn lúc bắt đầu gọi tạo quá chừng này (cho lệch đồng hồ giữa hai bên).
 */
export const MERCHANT_CREATION_SKEW_MS = 120_000;

const MERCHANT_ID_KEY = 'organizations_tingee_merchant_id_key';

/** Mã Tickee đặt cho merchant của BTC: `TK` + 18 ký tự đầu của id BTC (bỏ gạch ngang), viết hoa. */
export function merchantCodeOf(organizationId: string): string {
  return `TK${organizationId.replaceAll('-', '').slice(0, 18).toUpperCase()}`;
}

/** `merchantId` của merchant con khi BTC `ready`; ngược lại `null` (chưa mở, đang `conflict`, hay BTC không có). */
export async function merchantIdOf(db: DbExecutor, organizationId: string): Promise<number | null> {
  const [row] = await db
    .select({ merchantId: organizations.tingeeMerchantId })
    .from(organizations)
    .where(and(eq(organizations.id, organizationId), eq(organizations.tingeeMerchantState, 'ready')));
  return row?.merchantId ?? null;
}

/** BTC `ready` sở hữu merchant `merchantId`; ngược lại `null` (kể cả merchant đang ở BTC `conflict`). */
export async function organizationOfMerchant(db: DbExecutor, merchantId: number): Promise<string | null> {
  const [row] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.tingeeMerchantId, merchantId), eq(organizations.tingeeMerchantState, 'ready')));
  return row?.id ?? null;
}

/** Kết quả một lần ghi: trạng thái cuối, và mốc `conflict` nếu lần này vừa vào `conflict`. */
type Commit = { result: Exclude<EnsureResult, 'phone_required'>; conflictSince: Date | null };

/** Mức "hạ cấp" khi ràng buộc DB từ chối: không cho `ready`, hoặc không lưu `merchantId`. */
interface Degrade {
  noReady: boolean;
  noMerchantId: boolean;
}

@Injectable()
export class MerchantProvisioner {
  private readonly logger = new Logger('MerchantProvisioner');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TINGEE_MASTER) private readonly master: TingeeMasterClient,
    @Inject(OpsAlerts) private readonly alerts: OpsAlerts,
  ) {}

  /**
   * Đảm bảo BTC có merchant con. Không có SĐT → `phone_required`. Đã `ready`/`conflict` → trả luôn, không gọi nhà cung
   * cấp. Ngược lại: gọi `createMerchant` rồi `findMerchant` NGOÀI transaction, sau đó ghi kết quả trong một transaction
   * ngắn có khóa BTC, kiểm lại BTC vẫn `none` và SĐT không đổi (không thì bỏ kết quả, trả trạng thái hiện tại). Lỗi
   * nhà cung cấp (mạng, quá giờ, mã lỗi) → `pending`, không đổi DB. Không bao giờ ném.
   */
  async ensure(organizationId: string): Promise<EnsureResult> {
    try {
      return await this.run(organizationId);
    } catch (err) {
      this.logger.warn({ organizationId, error: errorSummary(err) }, 'Không mở được merchant con; để pending');
      return 'pending';
    }
  }

  /** `ensure` cho request của người dùng: chờ tối đa `budgetMs`, không bao giờ ném. */
  async ensureWithin(organizationId: string, budgetMs = ENSURE_REQUEST_BUDGET_MS): Promise<EnsureResult | 'timeout'> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), budgetMs);
    });
    try {
      return await Promise.race([this.ensure(organizationId), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async run(organizationId: string): Promise<EnsureResult> {
    const [org] = await this.db.orm
      .select({
        name: organizations.name,
        phone: organizations.contactPhone,
        address: organizations.contactAddress,
        state: organizations.tingeeMerchantState,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    if (!org) return 'pending';
    if (!org.phone) return 'phone_required';
    if (org.state !== 'none') return org.state;

    const code = merchantCodeOf(organizationId);
    let merchantId: number;
    let info: Awaited<ReturnType<TingeeMasterClient['findMerchant']>>;
    const startedAt = Date.now();
    try {
      // Không gửi email của BTC: email đã dùng ở merchant khác làm nhà cung cấp từ chối tạo, mãi không mở được.
      merchantId = await this.master.createMerchant({
        name: org.name,
        phoneNumber: org.phone,
        fullAddress: org.address ?? undefined,
        code,
      });
      info = await this.master.findMerchant(merchantId, { filter: org.phone });
    } catch (err) {
      // Lỗi của client Master là lỗi miền dành cho luồng khác (thông điệp có thể nêu key hay tên nhà cung cấp): chỉ log
      // mã, không lan ra người gọi.
      this.logger.warn({ organizationId, error: errorSummary(err) }, 'Nhà cung cấp chưa trả lời; để pending');
      return 'pending';
    }
    const provenOurs = isCreatedByUs(info, code, startedAt);

    const degrade: Degrade = { noReady: false, noMerchantId: false };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const commit = await this.db.transaction((tx) =>
          this.commit(tx, { organizationId, phone: org.phone!, merchantId, provenOurs, degrade }),
        );
        if (commit.conflictSince) await this.raiseConflict(organizationId, commit.conflictSince);
        return commit.result;
      } catch (err) {
        const key = uniqueViolation(err);
        // Một BTC `ready` khác vừa giữ số này: không được `ready`, giữ merchant cho Quản trị xem.
        if (key === READY_PHONE_KEY && !degrade.noReady) degrade.noReady = true;
        // merchantId vừa thuộc về BTC khác: conflict và không lưu id.
        else if (key === MERCHANT_ID_KEY && !degrade.noMerchantId) {
          degrade.noMerchantId = true;
          degrade.noReady = true;
        } else throw err;
      }
    }
    throw new Error('Không ghi được kết quả mở merchant sau nhiều lần hạ cấp');
  }

  private async commit(
    tx: Tx,
    input: { organizationId: string; phone: string; merchantId: number; provenOurs: boolean; degrade: Degrade },
  ): Promise<Commit> {
    const { organizationId, phone, merchantId, provenOurs, degrade } = input;
    if (!(await lockOrganizationById(tx, organizationId))) return { result: 'pending', conflictSince: null };
    const [row] = await tx
      .select({
        state: organizations.tingeeMerchantState,
        phone: organizations.contactPhone,
        legacy: organizations.tingeeLegacyVerified,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    // BTC đã đổi SĐT hay đổi trạng thái trong lúc gọi nhà cung cấp: kết quả này không còn thuộc về BTC.
    if (!row || row.state !== 'none' || row.phone !== phone) {
      return { result: row && row.state !== 'none' ? row.state : 'pending', conflictSince: null };
    }

    const [takenBy] = await tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.tingeeMerchantId, merchantId), ne(organizations.id, organizationId)))
      .limit(1);
    const dropId = degrade.noMerchantId || takenBy !== undefined;
    const ready = !dropId && !degrade.noReady && (provenOurs || row.legacy);

    if (ready) {
      await tx
        .update(organizations)
        .set({ tingeeMerchantId: merchantId, tingeeMerchantState: 'ready', tingeeMerchantConflictSince: null })
        .where(eq(organizations.id, organizationId));
      return { result: 'ready', conflictSince: null };
    }
    const since = new Date();
    await tx
      .update(organizations)
      .set({
        tingeeMerchantId: dropId ? null : merchantId,
        tingeeMerchantState: 'conflict',
        tingeeMerchantConflictSince: since,
      })
      .where(eq(organizations.id, organizationId));
    await audit.record(tx, {
      actorUserId: null,
      organizationId,
      action: 'organization.merchant_conflict',
      target: { type: 'organization', id: organizationId },
      changedFields: ['tingee_merchant_state'],
    });
    return { result: 'conflict', conflictSince: since };
  }

  /** Cảnh báo vận hành sau commit (không bao giờ ném): chỉ id BTC, không có số điện thoại. */
  private async raiseConflict(organizationId: string, since: Date): Promise<void> {
    await this.alerts.raise({
      kind: OpsAlertKind.MERCHANT_CONFLICT,
      subjects: [`${organizationId}:${since.getTime()}`],
      details: { organizationId },
    });
  }
}

/**
 * Merchant do Tickee vừa tạo? Có `code`: phải đúng mã ta gửi (mã khác = merchant có sẵn, dù `creationTime` mới). Không có
 * `code` (dạng của danh sách thật): `creationTime` phải có và không cũ hơn lúc bắt đầu gọi tạo quá
 * `MERCHANT_CREATION_SKEW_MS`. Không thấy merchant, thiếu `creationTime`, hay merchant cũ: không chứng minh được gì.
 */
export function isCreatedByUs(
  info: { code: string | null; creationTime: Date | null } | null,
  code: string,
  startedAt: number,
): boolean {
  if (!info) return false;
  if (info.code !== null) return info.code === code;
  return info.creationTime !== null && info.creationTime.getTime() >= startedAt - MERCHANT_CREATION_SKEW_MS;
}

/** Tóm tắt lỗi để log: mã miền hoặc tên lỗi, không bao giờ message (có thể nêu key hay tên nhà cung cấp). */
function errorSummary(err: unknown): { code?: string; type: string } {
  if (err instanceof AppError) return { code: err.code, type: 'AppError' };
  return { type: err instanceof Error ? err.name : typeof err };
}
