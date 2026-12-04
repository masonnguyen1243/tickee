import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS,
  PaymentServiceReason,
  PaymentServiceResumePath,
  PaymentServiceStatus,
} from '@tickee/contracts';
import { and, eq, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { parseCredentialKeys, SecretBox, SecretBoxError } from '../../platform/crypto/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { BOSS, errorName } from '../../platform/jobs/index.js';
import { TINGEE_CLIENT, type MerchantServiceStatus, type TingeeClient } from '../tingee/index.js';
import { applySuspension, resumePaymentService } from './payment-service-flag.js';
import { PaymentServiceQueues } from './payment-service-queues.js';
import { legacyPayoutTargetOf, type LegacyPayoutTarget } from './payout-targets.js';
import { organizations } from './schema.js';

/*
 * Dò dịch vụ thanh toán của BTC (AD-32): job cron (`payment-service-probe-jobs.ts`) và "Kiểm tra lại" của Owner dùng
 * chung `PaymentServiceProber`. Dò không bao giờ bật cờ.
 */

/** Token DI của cấu hình dò dịch vụ. */
export const PAYMENT_SERVICE_SETTINGS = Symbol('PAYMENT_SERVICE_SETTINGS');

export interface PaymentServiceSettings {
  /** Giải mã Secret Token Tingee của BTC (khóa `TINGEE_CREDENTIAL_KEYS`). */
  secretBox: SecretBox;
}

export function paymentServiceSettings(config: { TINGEE_CREDENTIAL_KEYS: string }): PaymentServiceSettings {
  return { secretBox: new SecretBox(parseCredentialKeys(config.TINGEE_CREDENTIAL_KEYS)) };
}

/**
 * Kết quả một lần dò:
 * - `skipped`: không đổi gì — BTC không `suspended`, lần dò trước chưa quá `PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS`, job
 *   dò gặp lý do Owner tự xác nhận (`OWNER_CONFIRMED_REASONS`, không gọi Tingee), hoặc trong lúc gọi Tingee bên khác
 *   vừa tắt cờ, Owner vừa đổi key, hay lý do vừa đổi (Tingee nhận key nhưng lý do mới không phải lý do đã dò);
 * - `resumed`: Tingee nhận key hiện hành (hoặc Owner "Kiểm tra lại" trên lý do Owner tự xác nhận) → đã tắt cờ;
 * - `still_suspended` / `reason_changed`: Tingee vẫn ngắt (BTC vẫn `suspended` cùng lý do / lý do khác, đã cập nhật);
 * - `unknown`: không kết luận được (Tingee tạm lỗi, timeout, mã khác, không giải mã được credential) → giữ cờ;
 * - `no_target`: BTC không có tài khoản nhận tiền mặc định (không có key để dò) → giữ cờ.
 */
export type PaymentServiceProbeOutcome =
  | 'skipped'
  | 'resumed'
  | 'still_suspended'
  | 'reason_changed'
  | 'unknown'
  | 'no_target';

/** Đường của một lần dò (cũng là đường mở lại ghi vào audit khi dò thấy dịch vụ về). */
export type PaymentServiceProbePath = typeof PaymentServiceResumePath.PROBE | typeof PaymentServiceResumePath.OWNER_CHECK;

/**
 * Lý do Owner tự xác nhận đã xử lý: `get-va-paging` không thấy được key thiếu quyền "Cổng thanh toán"
 * (`gateway_permission_missing`) hay VA chưa được cho phép trên Cổng thanh toán (`payout_account_not_allowed`). Job dò
 * bỏ qua; "Kiểm tra lại" của Owner tắt cờ không gọi Tingee (lần tạo link kế kiểm lại).
 */
const OWNER_CONFIRMED_REASONS: readonly PaymentServiceReason[] = [
  PaymentServiceReason.GATEWAY_PERMISSION_MISSING,
  PaymentServiceReason.PAYOUT_ACCOUNT_NOT_ALLOWED,
];

const isOwnerConfirmed = (reason: PaymentServiceReason): boolean => OWNER_CONFIRMED_REASONS.includes(reason);

/** Lý do mà job dò dò được (khác `OWNER_CONFIRMED_REASONS`). */
export const probeableReason = notInArray(organizations.paymentServiceReason, [...OWNER_CONFIRMED_REASONS]);

/** Dò dịch vụ thanh toán của một BTC (job cron và "Kiểm tra lại" dùng chung). */
@Injectable()
export class PaymentServiceProber {
  private readonly logger = new Logger('PaymentService');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(BOSS) private readonly boss: PgBoss,
    @Inject(TINGEE_CLIENT) private readonly tingee: TingeeClient,
    @Inject(PAYMENT_SERVICE_SETTINGS) private readonly settings: PaymentServiceSettings,
    @Inject(PaymentServiceQueues) private readonly queues: PaymentServiceQueues,
  ) {}

  /**
   * Một lần dò BTC `organizationId`: giành lượt (ghi `payment_service_checked_at`), đọc key hiện hành (tài khoản mặc
   * định), gọi Tingee ngoài transaction, rồi ghi kết quả. `actorUserId`: Owner bấm "Kiểm tra lại"; `null` với job dò.
   * Lỗi DB → ném.
   */
  async probe(
    organizationId: string,
    path: PaymentServiceProbePath,
    actorUserId: string | null,
  ): Promise<PaymentServiceProbeOutcome> {
    const claimed = await this.claim(organizationId, path);
    if (!claimed) return 'skipped';
    // BTC `suspended` lúc giành lượt (CHECK của DB: luôn có lý do). Mọi lần tắt cờ dưới đây CAS kèm lý do này.
    const claimedReason = claimed.reason;
    const context = { organizationId, path };

    // `get-va-paging` không thấy thiếu quyền "Cổng thanh toán" hay VA chưa được cho phép: Owner báo đã xử lý → tắt
    // cờ, không gọi Tingee (job dò không giành được lượt cho các lý do này). CAS kèm lý do: lý do đổi sau lúc giành
    // lượt thì không mở lại.
    if (claimedReason !== null && isOwnerConfirmed(claimedReason)) {
      await this.queues.ready();
      const expectedReason = claimedReason;
      const resumed = await this.db.transaction((tx) =>
        resumePaymentService(this.boss, tx, { organizationId, path, actorUserId, expectedReason }),
      );
      if (resumed) {
        this.logger.log(
          { ...context, reason: expectedReason },
          'Owner báo đã xử lý lỗi cấu hình; đã mở lại, không gọi Tingee',
        );
      }
      return resumed ? 'resumed' : 'skipped';
    }

    let target: LegacyPayoutTarget | null;
    try {
      target = await legacyPayoutTargetOf(this.db.orm, this.settings.secretBox, { organizationId, preferredAccountId: null });
    } catch (err) {
      if (!(err instanceof SecretBoxError)) throw err;
      this.logger.warn({ ...context, error: errorName(err) }, 'Dò dịch vụ thanh toán: không giải mã được key; giữ cờ');
      return 'unknown';
    }
    if (!target) {
      this.logger.warn(context, 'Dò dịch vụ thanh toán: BTC không có tài khoản nhận tiền mặc định; giữ cờ');
      return 'no_target';
    }

    const status: MerchantServiceStatus = await this.tingee.getMerchantServiceStatus(target.credential);
    switch (status.status) {
      case 'active': {
        await this.queues.ready();
        // CAS kèm lý do lúc giành lượt: create-link trong lúc dò vừa đổi lý do (vd. sang `payout_account_not_allowed`,
        // `get-va-paging` không thấy được VA bị từ chối) thì kết quả dò không áp cho lý do mới.
        const expectedReason = claimedReason ?? undefined;
        const resumed = await this.db.transaction((tx) =>
          resumePaymentService(this.boss, tx, { organizationId, path, actorUserId, expectedReason }),
        );
        if (resumed) this.logger.log(context, 'Dò dịch vụ thanh toán: Tingee nhận key; đã mở lại');
        return resumed ? 'resumed' : 'skipped';
      }
      case 'suspended': {
        const input = {
          organizationId,
          reason: status.reason,
          credentialId: target.credentialId,
          payoutAccountId: target.payoutAccountId,
          actorUserId,
        };
        const result = await this.db.transaction((tx) => applySuspension(tx, input, false));
        if (result === 'not_suspended' || result === 'stale_credential' || result === 'stale_account') {
          // Trong lúc gọi Tingee, bên khác vừa mở lại hoặc Owner vừa đổi key: kết quả này đã cũ, không đổi gì.
          this.logger.log({ ...context, reason: status.reason, result }, 'Dò dịch vụ thanh toán: kết quả đã cũ; bỏ qua');
          return 'skipped';
        }
        this.logger.warn({ ...context, reason: status.reason, result }, 'Dò dịch vụ thanh toán: Tingee vẫn ngắt; giữ cờ');
        return result === 'reason_changed' ? 'reason_changed' : 'still_suspended';
      }
      case 'unknown':
        this.logger.warn(context, 'Dò dịch vụ thanh toán: không kết luận được; giữ cờ');
        return 'unknown';
    }
  }

  /**
   * Giành lượt dò: CAS ghi `payment_service_checked_at = now()` khi BTC `suspended` và lần dò trước đã quá thời gian chờ;
   * job dò không giành lượt cho lý do Owner tự xác nhận (`OWNER_CONFIRMED_REASONS`). Hai lần dò cùng lúc (job, Owner
   * bấm liên tục) → chỉ một bên làm. Trả lý do lúc giành; không giành được → `null`.
   */
  private async claim(
    organizationId: string,
    path: PaymentServiceProbePath,
  ): Promise<{ reason: PaymentServiceReason | null } | null> {
    const checkedAt = organizations.paymentServiceCheckedAt;
    const [row] = await this.db.orm
      .update(organizations)
      .set({ paymentServiceCheckedAt: sql`now()` })
      .where(
        and(
          eq(organizations.id, organizationId),
          eq(organizations.paymentServiceStatus, PaymentServiceStatus.SUSPENDED),
          or(
            isNull(checkedAt),
            lte(checkedAt, sql`now() - make_interval(secs => ${PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS})`),
          ),
          path === PaymentServiceResumePath.PROBE ? probeableReason : undefined,
        ),
      )
      .returning({ reason: organizations.paymentServiceReason });
    return row ?? null;
  }
}
