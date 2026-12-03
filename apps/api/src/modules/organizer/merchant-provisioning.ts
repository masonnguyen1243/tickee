import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { OpsAlertKind, OpsAlerts } from '../../platform/alerts/index.js';
import { audit } from '../../platform/audit/index.js';
import { DATABASE, uniqueViolation, type Database, type DbExecutor, type Tx } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { TINGEE_MASTER, TINGEE_TIMEOUT_MS, type TingeeMasterClient } from '../tingee/index.js';
import { READY_PHONE_KEY } from './contact-phone.js';
import { lockOrganizationById } from './organization-lock.js';
import { organizations } from './schema.js';

/*
 * Mở merchant con cho BTC dưới Master Merchant.
 *
 * Nhà cung cấp gắn một merchant CÓ SẴN vào nền tảng khi số điện thoại đã tồn tại (thay vì tạo mới), mà Tickee không xác
 * minh số điện thoại thuộc về ai. Vì vậy sau `createMerchant` (id M) và `findMerchant` (dòng L), BTC chỉ `ready` khi có
 * ít nhất một bằng chứng:
 *  1. M bằng `tingee_verified_merchant_id` (merchant BTC từng chắc chắn sở hữu; gắn với merchant, không gắn với SĐT);
 *  2. L có `code` và bằng `merchantCodeOf(BTC)`;
 *  3. L không có `code`, `creationTime` đọc được (có múi giờ tường minh) nằm trong [lúc bắt đầu gọi - 120 s, bây giờ +
 *     120 s], tên đúng tên Tickee vừa gửi, và không BTC nào khác trong Tickee đang có cùng SĐT.
 * `code` khác thì `conflict` bất kể thời gian. Ngoài ra chỉ Quản trị duyệt (`merchant-admin.ts`). Mọi trường hợp còn lại là
 * `conflict` (id lưu ở `tingee_conflict_merchant_id`, không bao giờ ở `tingee_merchant_id`), không bao giờ là `ready`.
 */

export type EnsureResult = 'ready' | 'conflict' | 'pending' | 'phone_required';

/** Thời gian tối đa một request (tạo BTC, đổi SĐT) chờ `ensure`; quá hạn thì trả lời, `ensure` vẫn chạy nốt ở nền. */
export const ENSURE_REQUEST_BUDGET_MS = 4_000;

/**
 * Danh sách merchant của nhà cung cấp không trả `code`, nên bằng chứng "merchant vừa do Tickee tạo" là `creationTime` không
 * cũ hơn lúc bắt đầu gọi tạo quá chừng này (cho lệch đồng hồ giữa hai bên).
 */
export const MERCHANT_CREATION_SKEW_MS = 120_000;

/**
 * Thời gian tối đa phần gọi nhà cung cấp của một lần `ensure` (create + tra cứu, kể cả quét lại không lọc): bốn lần
 * timeout của một lời gọi. Quá mốc này `ensure` bỏ cuộc (pending), nên không bao giờ ghi kết quả sau khi quyền gọi đã hết hạn.
 */
export const PROVIDER_PHASE_BUDGET_MS = 4 * TINGEE_TIMEOUT_MS;

/**
 * Quyền gọi `merchant/create` (cột `tingee_merchant_claim_until`) sống chừng này giây: lớn hơn `PROVIDER_PHASE_BUDGET_MS`
 * cộng 30 giây dự phòng (ghi DB, lệch đồng hồ giữa tiến trình), nên khi quyền hết hạn thì lần gọi trước chắc chắn đã xong
 * hoặc đã bỏ cuộc. Tiến trình chết giữa chừng chỉ chặn thử lại tối đa chừng này.
 */
export const MERCHANT_CLAIM_TTL_SECONDS = Math.ceil((PROVIDER_PHASE_BUDGET_MS + 30_000) / 1000);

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

@Injectable()
export class MerchantProvisioner {
  private readonly logger = new Logger('MerchantProvisioner');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TINGEE_MASTER) private readonly master: TingeeMasterClient,
    @Inject(OpsAlerts) private readonly alerts: OpsAlerts,
  ) {}

  /** Mỗi BTC một lần `ensure` đang chạy trong tiến trình này; lần gọi trùng chờ và nhận cùng kết quả. */
  private readonly inflight = new Map<string, Promise<EnsureResult>>();

  /**
   * Đảm bảo BTC có merchant con. Không có SĐT → `phone_required`. Đã `ready`/`conflict` → trả luôn, không gọi nhà cung
   * cấp. Ngược lại: giành quyền gọi (UPDATE nguyên tử `tingee_merchant_claim_until`, chặn cả tiến trình khác; nhà cung
   * cấp không chống trùng khi hai `merchant/create` chạy đồng thời), gọi `createMerchant` rồi `findMerchant` NGOÀI
   * transaction, sau đó ghi kết quả trong một transaction ngắn có khóa BTC (nhả quyền), kiểm lại BTC vẫn `none` và SĐT
   * không đổi (không thì bỏ kết quả, trả trạng thái hiện tại). Quyền đang do nơi khác giữ → `pending`, không gọi nhà cung
   * cấp. Lỗi nhà cung cấp (mạng, quá giờ, mã lỗi) → `pending`, không đổi trạng thái BTC. Không bao giờ ném.
   *
   * Quy tắc nhả quyền: đã ghi kết quả thì nhả; lỗi SAU KHI yêu cầu `merchant/create` đã gửi (kể cả quá giờ mơ hồ, nhà cung
   * cấp có thể đã tạo) thì để quyền tự hết hạn, để lần thử ngay sau đó không tạo thêm merchant; lỗi TRƯỚC khi gửi thì nhả
   * ngay. Kết quả bị bỏ vì SĐT đổi: không đụng quyền (lúc đổi SĐT đã xóa quyền cũ, và quyền hiện có có thể là của lần
   * mở mới).
   */
  ensure(organizationId: string): Promise<EnsureResult> {
    const running = this.inflight.get(organizationId);
    if (running) return running;
    const task = this.ensureOnce(organizationId).finally(() => {
      this.inflight.delete(organizationId);
    });
    this.inflight.set(organizationId, task);
    return task;
  }

  private async ensureOnce(organizationId: string): Promise<EnsureResult> {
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

  /** Giành quyền gọi nhà cung cấp và đọc dữ liệu cần thiết trong một câu UPDATE; không có dòng → `null`. */
  private async claim(organizationId: string) {
    const [org] = await this.db.orm
      .update(organizations)
      .set({ tingeeMerchantClaimUntil: sql`now() + make_interval(secs => ${MERCHANT_CLAIM_TTL_SECONDS})` })
      .where(
        and(
          eq(organizations.id, organizationId),
          eq(organizations.tingeeMerchantState, 'none'),
          isNotNull(organizations.contactPhone),
          or(isNull(organizations.tingeeMerchantClaimUntil), lt(organizations.tingeeMerchantClaimUntil, sql`now()`)),
        ),
      )
      .returning({
        name: organizations.name,
        phone: organizations.contactPhone,
        address: organizations.contactAddress,
      });
    return org ?? null;
  }

  private async releaseClaim(organizationId: string, phone: string): Promise<void> {
    // Chỉ nhả khi BTC vẫn còn đúng số đã giành quyền: số đã đổi thì quyền hiện tại là của lần mở khác.
    await this.db.orm
      .update(organizations)
      .set({ tingeeMerchantClaimUntil: null })
      .where(and(eq(organizations.id, organizationId), eq(organizations.contactPhone, phone)));
  }

  private async run(organizationId: string): Promise<EnsureResult> {
    const claimed = await this.claim(organizationId);
    if (!claimed || !claimed.phone) {
      const [org] = await this.db.orm
        .select({ phone: organizations.contactPhone, state: organizations.tingeeMerchantState })
        .from(organizations)
        .where(eq(organizations.id, organizationId));
      if (!org) return 'pending';
      if (org.state !== 'none') return org.state;
      if (!org.phone) return 'phone_required';
      // Nơi khác đang giữ quyền gọi: không gọi nhà cung cấp lần nữa.
      return 'pending';
    }
    const org = { name: claimed.name, phone: claimed.phone, address: claimed.address };

    const code = merchantCodeOf(organizationId);
    let merchantId: number;
    let info: Awaited<ReturnType<TingeeMasterClient['findMerchant']>>;
    const startedAt = Date.now();
    let createSent = false;
    try {
      // Không gửi email của BTC: email đã dùng ở merchant khác làm nhà cung cấp từ chối tạo, mãi không mở được.
      const provider = (async () => {
        createSent = true;
        const id = await this.master.createMerchant({
          name: org.name,
          phoneNumber: org.phone,
          fullAddress: org.address ?? undefined,
          code,
        });
        return { id, info: await this.master.findMerchant(id, { filter: org.phone }) };
      })();
      provider.catch(() => undefined); // lần chạy quá hạn có thể lỗi muộn
      let timer: NodeJS.Timeout | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Quá thời gian gọi nhà cung cấp')), PROVIDER_PHASE_BUDGET_MS);
      });
      try {
        const result = await Promise.race([provider, deadline]);
        merchantId = result.id;
        info = result.info;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      // Lỗi của client Master là lỗi miền dành cho luồng khác (thông điệp có thể nêu key hay tên nhà cung cấp): chỉ log
      // mã, không lan ra người gọi.
      this.logger.warn({ organizationId, error: errorSummary(err) }, 'Nhà cung cấp chưa trả lời; để pending');
      if (!createSent) await this.releaseClaim(organizationId, org.phone);
      return 'pending';
    }

    // Lần ghi đầu thử `ready` (nếu có bằng chứng); ràng buộc DB từ chối (SĐT hay merchantId đã thuộc BTC `ready` khác do
    // cuộc đua) thì ghi lại là `conflict`.
    let noReady = false;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const commit = await this.db.transaction((tx) =>
          this.commit(tx, { organizationId, phone: org.phone, name: org.name, code, merchantId, info, startedAt, noReady }),
        );
        if (commit.conflictSince) await this.raiseConflict(organizationId, commit.conflictSince);
        return commit.result;
      } catch (err) {
        const key = uniqueViolation(err);
        if (!noReady && (key === READY_PHONE_KEY || key === MERCHANT_ID_KEY)) noReady = true;
        else throw err;
      }
    }
    throw new Error('Không ghi được kết quả mở merchant');
  }

  private async commit(
    tx: Tx,
    input: {
      organizationId: string;
      phone: string;
      name: string;
      code: string;
      merchantId: number;
      info: Awaited<ReturnType<TingeeMasterClient['findMerchant']>>;
      startedAt: number;
      noReady: boolean;
    },
  ): Promise<Commit> {
    const { organizationId, phone, merchantId, noReady } = input;
    if (!(await lockOrganizationById(tx, organizationId))) return { result: 'pending', conflictSince: null };
    const [row] = await tx
      .select({
        state: organizations.tingeeMerchantState,
        phone: organizations.contactPhone,
        verifiedMerchantId: organizations.tingeeVerifiedMerchantId,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId));
    // BTC đã đổi SĐT hay đổi trạng thái trong lúc gọi nhà cung cấp: kết quả này không còn thuộc về BTC.
    if (!row || row.state !== 'none' || row.phone !== phone) {
      return { result: row && row.state !== 'none' ? row.state : 'pending', conflictSince: null };
    }

    const proven = noReady ? false : await this.isProven(tx, input, row.verifiedMerchantId);
    if (proven) {
      const [takenBy] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(and(eq(organizations.tingeeMerchantId, merchantId), ne(organizations.id, organizationId)))
        .limit(1);
      if (!takenBy) {
        await tx
          .update(organizations)
          .set({
            tingeeMerchantId: merchantId,
            tingeeConflictMerchantId: null,
            tingeeMerchantState: 'ready',
            tingeeMerchantConflictSince: null,
            tingeeMerchantClaimUntil: null,
          })
          .where(eq(organizations.id, organizationId));
        return { result: 'ready', conflictSince: null };
      }
    }
    const since = new Date();
    await tx
      .update(organizations)
      .set({
        tingeeMerchantId: null,
        tingeeConflictMerchantId: merchantId,
        tingeeMerchantState: 'conflict',
        tingeeMerchantConflictSince: since,
        tingeeMerchantClaimUntil: null,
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

  /** Có một trong ba bằng chứng (xem đầu file)? Bằng chứng 3 cần đọc BTC khác cùng SĐT nên chạy trong transaction. */
  private async isProven(
    tx: Tx,
    input: { organizationId: string; phone: string; name: string; code: string; merchantId: number; info: Awaited<ReturnType<TingeeMasterClient['findMerchant']>>; startedAt: number },
    verifiedMerchantId: number | null,
  ): Promise<boolean> {
    if (verifiedMerchantId !== null && verifiedMerchantId === input.merchantId) return true;
    const expected = { code: input.code, name: input.name, startedAt: input.startedAt, now: Date.now() };
    if (!isCreatedByUs(input.info, expected)) return false;
    if (input.info?.code !== null) return true; // bằng chứng 2
    const [other] = await tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.contactPhone, input.phone), ne(organizations.id, input.organizationId)))
      .limit(1);
    return other === undefined;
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
 * Bằng chứng 2 và 3 (không tính "không BTC nào khác cùng SĐT", kiểm trong transaction): `code` có thì phải đúng mã ta gửi
 * (mã khác = merchant có sẵn, dù `creationTime` mới); không có `code` thì `creationTime` phải đọc được và nằm trong
 * khoảng [`startedAt` - skew, `now` + skew] (không chặn trên thì thời gian tương lai cũng thành bằng chứng), và tên phải
 * đúng tên ta gửi.
 */
export function isCreatedByUs(
  info: { name: string | null; code: string | null; creationTime: Date | null } | null,
  expected: { code: string; name: string; startedAt: number; now: number },
): boolean {
  if (!info) return false;
  if (info.code !== null) return info.code === expected.code;
  if (info.creationTime === null || info.name === null) return false;
  const created = info.creationTime.getTime();
  return (
    created >= expected.startedAt - MERCHANT_CREATION_SKEW_MS &&
    created <= expected.now + MERCHANT_CREATION_SKEW_MS &&
    info.name.trim() === expected.name.trim()
  );
}

/** Tóm tắt lỗi để log: mã miền hoặc tên lỗi, không bao giờ message (có thể nêu key hay tên nhà cung cấp). */
function errorSummary(err: unknown): { code?: string; type: string } {
  if (err instanceof AppError) return { code: err.code, type: 'AppError' };
  return { type: err instanceof Error ? err.name : typeof err };
}
