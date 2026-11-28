import { Inject, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS,
  PaymentServiceCheckOutcome,
  PaymentServiceResumePath,
  PaymentServiceStatus,
  type PaymentServiceCheckResult,
} from '@tickee/contracts';
import { sql } from 'drizzle-orm';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { PaymentServiceProber } from './payment-service-probe.js';
import { paymentServiceStateDto, stateColumns } from './payment-service-state.js';
import { organizations } from './schema.js';

/*
 * Dịch vụ thanh toán của BTC (FR-15, FR-20, AD-32, Story 4.2-a): `organizer` sở hữu cờ `organizations.payment_service_*`.
 *
 * - Bật (`suspendPaymentService`, trong `tx` hết hạn Đơn của `ordering.PaymentLinks`): `create-link` bằng key hiện hành bị
 *   Tingee từ chối với mã ngắt dịch vụ. CAS `active → suspended`; đã `suspended` thì chỉ đổi lý do (giữ `since`).
 *   Credential đã bị thay trước lúc ghi → không bật (key cũ, như Đối soát bù của 4.1); lý do
 *   `payout_account_not_allowed` mà tài khoản đã gọi không còn là mặc định hiện hành lúc ghi → không bật.
 * - Tắt (`resumePaymentService`, một hàm cho mọi đường: dò, "Kiểm tra lại", Quản trị Tingee, lưu key mới): CAS
 *   `suspended → active`, audit đường mở lại, `org_status_changed`, và job "đã mở lại" (`payment.service-resumed`) cùng
 *   `tx`: `payment` nhận job rồi Đối soát bù mọi Đơn còn mở của BTC. Bên thua CAS không làm gì.
 * - Dò (`PaymentServiceProber`): giành lượt bằng `payment_service_checked_at` (CAS: BTC `suspended`, lần dò trước đã quá
 *   `PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS`), rồi gọi `tingee.getMerchantServiceStatus` bằng key hiện hành NGOÀI
 *   transaction (adapter có timeout): hoạt động → tắt cờ; vẫn ngắt → cập nhật lý do; không biết, hay BTC không có tài
 *   khoản mặc định → giữ cờ, chỉ log. Dò không bao giờ bật cờ. Job cron mỗi `PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES` phút
 *   (vai worker) dò tuần tự các BTC `suspended`; Owner bấm "Kiểm tra lại" dò một BTC.
 * - Lý do Owner tự xác nhận (`OWNER_CONFIRMED_REASONS`): `gateway_permission_missing` (1133: key đúng nhưng chưa
 *   được cấp quyền "Cổng thanh toán"; quyết định 13/11/2026 sau review lượt 1) và `payout_account_not_allowed` (nhóm
 *   VA của `create-link`; quyết định 14/11/2026, Story 4.2-d). `get-va-paging` không thấy được hai lỗi cấu hình này,
 *   nên job dò bỏ qua BTC có các lý do này (không gọi Tingee), và "Kiểm tra lại" của Owner tắt cờ không cần Tingee xác
 *   nhận (vẫn sau lượt chờ 30 giây; còn lỗi thì lần tạo link kế bật lại). Lưu key mới hợp lệ tắt cờ cho cả hai lý do
 *   này và `credential_invalid` (`resumeAfterNewKey`); đổi hoặc hủy tài khoản mặc định tắt cờ
 *   `payout_account_not_allowed` (`resumeAfterDefaultChanged`, đường `default_changed`).
 *
 * Mỗi lần đổi cờ có audit (`organization.payment_service_*`, actor `null` khi do hệ thống) và `org_status_changed` trong
 * cùng `tx`. Không bao giờ log credential.
 *
 * Chia file (E4-10): `payment-service-state.ts` (read model cờ, dạng trả web), `payment-service-queues.ts` (job "đã mở
 * lại"), `payment-service-flag.ts` (bật, đổi lý do, tắt cờ; tắt cờ khi lưu key mới hay đổi tài khoản mặc định),
 * `payment-service-probe.ts` (`PaymentServiceProber`, lý do Owner tự xác nhận), `payment-service-probe-jobs.ts` (job dò
 * theo lịch), `payment-service-admin.ts` (Quản trị Tingee). File này giữ "Kiểm tra lại" của Owner
 * (`PaymentServiceService`) và re-export các phần trên để import cũ không đổi.
 */

const notAMember = () => new AppError(ErrorCode.NOT_A_MEMBER, 'Bạn không phải thành viên của BTC này.');

/** "Kiểm tra lại" của Owner (`POST /v1/orgs/:orgId/payment-service/check`). */
@Injectable()
export class PaymentServiceService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PaymentServiceProber) private readonly prober: PaymentServiceProber,
  ) {}

  /**
   * Dò rồi trả trạng thái mới kèm kết quả (Story 4.2-b). BTC đang `active` → `not_suspended`; lần dò trước chưa quá thời
   * gian chờ → `cooldown` kèm số giây còn lại; cả hai không gọi Tingee. `reason_changed` của lần dò gộp vào
   * `still_suspended`. Lần dò giành được lượt nhưng kết quả đã cũ (bên khác vừa mở lại, Owner vừa đổi key, lý do vừa
   * đổi) cũng trả `skipped`: đọc trạng thái sau đó để chọn `not_suspended` (đã `active`) hay `cooldown` (đã có lần dò:
   * lượt vừa giành mở thời gian chờ mới; ngay mốc 30 giây vẫn `cooldown`, tối thiểu 1 giây). `checked_at` NULL (vừa bị
   * ngắt lại giữa lúc giành lượt và lúc đọc) → `unknown`.
   */
  async check(ctx: AccessContext): Promise<PaymentServiceCheckResult> {
    const probed = await this.prober.probe(ctx.organizationId, PaymentServiceResumePath.OWNER_CHECK, ctx.userId);
    const [row] = await this.db.orm
      .select({
        ...stateColumns,
        // Giây còn phải chờ theo đồng hồ DB (cùng đồng hồ với lượt dò); làm tròn lên để không báo "0 giây".
        cooldownLeft: sql<number | null>`ceil(extract(epoch from (${organizations.paymentServiceCheckedAt}
          + make_interval(secs => ${PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS}) - now())))::int`,
      })
      .from(organizations)
      .where(orgScope(ctx)({ organizationId: organizations.id }));
    if (!row) throw notAMember();
    const { cooldownLeft, ...state } = row;
    const result = (outcome: PaymentServiceCheckOutcome, retryAfterSeconds: number | null = null) => ({
      state: paymentServiceStateDto(state),
      outcome,
      retryAfterSeconds,
    });
    switch (probed) {
      case 'resumed':
        return result(PaymentServiceCheckOutcome.RESUMED);
      case 'still_suspended':
      case 'reason_changed':
        return result(PaymentServiceCheckOutcome.STILL_SUSPENDED);
      case 'unknown':
        return result(PaymentServiceCheckOutcome.UNKNOWN);
      case 'no_target':
        return result(PaymentServiceCheckOutcome.NO_TARGET);
      case 'skipped':
        if (state.status !== PaymentServiceStatus.SUSPENDED) return result(PaymentServiceCheckOutcome.NOT_SUSPENDED);
        // Đã có lần dò: lượt bị chặn vì thời gian chờ. Ngay mốc 30 giây (giành lượt thất bại, lúc đọc đã hết chờ) vẫn là
        // `cooldown`, tối thiểu 1 giây.
        if (state.checkedAt !== null) {
          const seconds = Math.max(1, Math.min(cooldownLeft ?? 1, PAYMENT_SERVICE_CHECK_COOLDOWN_SECONDS));
          return result(PaymentServiceCheckOutcome.COOLDOWN, seconds);
        }
        // `checked_at` NULL: vừa bị ngắt lại giữa lúc giành lượt và lúc đọc (lần ngắt mới xóa lần dò cũ), chưa kiểm tra
        // được lần này.
        return result(PaymentServiceCheckOutcome.UNKNOWN);
    }
  }
}

// Các phần đã tách ra file riêng (E4-10): import qua file này vẫn như cũ.
export { paymentServiceStateDto, paymentServiceStateOf } from './payment-service-state.js';
export type { PaymentServiceRow } from './payment-service-state.js';
export { PAYMENT_SERVICE_RESUMED_QUEUE, PaymentServiceQueues } from './payment-service-queues.js';
export {
  resumeAfterDefaultChanged,
  resumeAfterNewKey,
  resumePaymentService,
  suspendPaymentService,
} from './payment-service-flag.js';
export type { PaymentServiceSuspension, ResumeInput, SuspensionInput } from './payment-service-flag.js';
export { PAYMENT_SERVICE_SETTINGS, PaymentServiceProber, paymentServiceSettings } from './payment-service-probe.js';
export type {
  PaymentServiceProbeOutcome,
  PaymentServiceProbePath,
  PaymentServiceSettings,
} from './payment-service-probe.js';
export {
  PAYMENT_SERVICE_PROBE_CRON,
  PAYMENT_SERVICE_PROBE_QUEUE,
  PaymentServiceProbeWorker,
  suspendedOrganizationIds,
} from './payment-service-probe-jobs.js';
export { listSuspendedPaymentServices, resumePaymentServiceByPlatformAdmin } from './payment-service-admin.js';
