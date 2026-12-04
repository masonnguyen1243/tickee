import { PaymentServiceReason, PaymentServiceResumePath, PaymentServiceStatus, RealtimeTopic } from '@tickee/contracts';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import { audit } from '../../platform/audit/index.js';
import type { Tx } from '../../platform/db/index.js';
import { realtime } from '../../platform/realtime/index.js';
import { PAYMENT_SERVICE_RESUMED_QUEUE } from './payment-service-queues.js';
import { organizations, payoutAccounts, tingeeCredentials } from './schema.js';

/*
 * Cờ dịch vụ thanh toán của BTC (AD-32): bật hoặc đổi lý do (`suspendPaymentService`, và dò qua `applySuspension`), tắt
 * (`resumePaymentService`, một hàm cho mọi đường), và hai đường tắt cờ của Tài khoản nhận tiền (`resumeAfterNewKey`,
 * `resumeAfterDefaultChanged`).
 */

/**
 * Kết quả bật cờ: vừa bật, đổi lý do, đã ở đúng trạng thái đó, credential không còn hiện hành, hoặc (lý do
 * `payout_account_not_allowed`) tài khoản đã gọi Tingee không còn là mặc định hiện hành; hai kết quả sau không đổi gì.
 */
export type PaymentServiceSuspension =
  | 'suspended'
  | 'reason_changed'
  | 'unchanged'
  | 'stale_credential'
  | 'stale_account';

/** Kết quả nội bộ của `applySuspension`: thêm `not_suspended` (chỉ đổi lý do mà BTC đã `active`: không đổi gì). */
type SuspensionResult = PaymentServiceSuspension | 'not_suspended';

export interface SuspensionInput {
  organizationId: string;
  reason: PaymentServiceReason;
  /**
   * Credential của lời gọi bị Tingee từ chối: chỉ bật cờ khi nó vẫn là credential hiện hành của BTC lúc ghi. `null`:
   * lời gọi không dùng credential của BTC (key Master, tài khoản không có credential): không kiểm (coi là hiện hành).
   */
  credentialId: string | null;
  /**
   * Tài khoản nhận tiền (VA) của lời gọi bị Tingee từ chối. Lý do `payout_account_not_allowed`: chỉ bật cờ khi tài
   * khoản này vẫn là mặc định hiện hành của BTC lúc ghi (Owner vừa đổi mặc định thì VA cũ không còn liên quan).
   */
  payoutAccountId: string;
  /** Người gây ra lần ghi (Owner bấm "Kiểm tra lại"); mặc định `null` (hệ thống: tạo link, job dò). */
  actorUserId?: string | null;
}

/**
 * Ghi lý do ngắt trong `tx`. Khóa dòng BTC trước (`FOR NO KEY UPDATE`: chặn ghi cờ, đổi key và đổi tài khoản mặc định
 * song song, không chặn INSERT Đơn hay Sự kiện tham chiếu BTC), rồi kiểm credential bằng một câu mới (READ COMMITTED:
 * đổi key vừa commit thì thấy credential đã gỡ); lý do `payout_account_not_allowed` kiểm thêm tài khoản đã gọi vẫn là
 * mặc định hiện hành (đổi hay hủy mặc định vừa commit → `stale_account`). `activate`: BTC `active` thì bật (lần ngắt
 * mới: xóa `checked_at` của lần trước để thời gian chờ cũ không nuốt lần "Kiểm tra lại" đầu); không thì chỉ đổi lý do
 * của BTC đang `suspended` (`active` → `not_suspended`: dò không bao giờ bật cờ).
 */
export async function applySuspension(tx: Tx, input: SuspensionInput, activate: boolean): Promise<SuspensionResult> {
  const id = input.organizationId;
  const [org] = await tx
    .select({ status: organizations.paymentServiceStatus, reason: organizations.paymentServiceReason })
    .from(organizations)
    .where(eq(organizations.id, id))
    .for('no key update');
  if (!org) return 'unchanged';
  if (input.credentialId !== null) {
    const [current] = await tx
      .select({ id: tingeeCredentials.id })
      .from(tingeeCredentials)
      .where(
        and(
          eq(tingeeCredentials.id, input.credentialId),
          eq(tingeeCredentials.organizationId, id),
          isNull(tingeeCredentials.retiredAt),
        ),
      );
    if (!current) return 'stale_credential';
  }
  if (input.reason === PaymentServiceReason.PAYOUT_ACCOUNT_NOT_ALLOWED) {
    const [account] = await tx
      .select({ id: payoutAccounts.id })
      .from(payoutAccounts)
      .where(
        and(
          eq(payoutAccounts.id, input.payoutAccountId),
          eq(payoutAccounts.organizationId, id),
          eq(payoutAccounts.isDefault, true),
          isNull(payoutAccounts.retiredAt),
        ),
      );
    if (!account) return 'stale_account';
  }

  let result: 'suspended' | 'reason_changed';
  if (org.status === PaymentServiceStatus.ACTIVE) {
    if (!activate) return 'not_suspended';
    await tx
      .update(organizations)
      .set({
        paymentServiceStatus: PaymentServiceStatus.SUSPENDED,
        paymentServiceReason: input.reason,
        paymentServiceSince: sql`now()`,
        paymentServiceCheckedAt: null,
      })
      .where(and(eq(organizations.id, id), eq(organizations.paymentServiceStatus, PaymentServiceStatus.ACTIVE)));
    result = 'suspended';
  } else {
    if (org.reason === input.reason) return 'unchanged';
    await tx
      .update(organizations)
      .set({ paymentServiceReason: input.reason })
      .where(and(eq(organizations.id, id), eq(organizations.paymentServiceStatus, PaymentServiceStatus.SUSPENDED)));
    result = 'reason_changed';
  }
  await audit.record(tx, {
    actorUserId: input.actorUserId ?? null,
    organizationId: id,
    action:
      result === 'suspended' ? 'organization.payment_service_suspended' : 'organization.payment_service_reason_changed',
    target: { type: 'payment_service_reason', id: input.reason },
    changedFields:
      result === 'suspended'
        ? ['payment_service_status', 'payment_service_reason', 'payment_service_since']
        : ['payment_service_reason'],
  });
  await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, id);
  return result;
}

/**
 * Bật cờ trong `tx` của người gọi (`ordering.PaymentLinks`: cùng transaction hết hạn Đơn) khi `create-link` bằng
 * credential `input.credentialId` và tài khoản `input.payoutAccountId` bị Tingee từ chối với lý do ngắt `input.reason`.
 * CAS `active → suspended` (`since` = `now()`); đã `suspended` thì chỉ đổi lý do (giữ `since`), cùng lý do thì không
 * làm gì. Credential không còn hiện hành (Owner vừa đổi key) → `stale_credential`; lý do `payout_account_not_allowed`
 * mà tài khoản không còn là mặc định hiện hành (Owner vừa đổi hay hủy mặc định) → `stale_account`; cả hai không đổi
 * gì. Có đổi thì audit (actor `null`) và `org_status_changed`.
 */
export async function suspendPaymentService(tx: Tx, input: SuspensionInput): Promise<PaymentServiceSuspension> {
  const result = await applySuspension(tx, input, true);
  // `activate` = true: BTC `active` luôn được bật, không bao giờ `not_suspended`.
  return result === 'not_suspended' ? 'unchanged' : result;
}

export interface ResumeInput {
  organizationId: string;
  path: PaymentServiceResumePath;
  /** Người làm (Owner, Quản trị Tingee); `null` với job dò. */
  actorUserId: string | null;
  /** Chỉ tắt khi BTC vẫn ngắt vì lý do này (CAS kèm lý do); thiếu → mọi lý do. */
  expectedReason?: PaymentServiceReason;
}

/**
 * Tắt cờ — hàm duy nhất cho mọi đường. Trong `tx` của người gọi: CAS `suspended → active` (xóa lý do và `since`), audit
 * (`organization.payment_service_resumed`, đối tượng là đường mở lại), `org_status_changed`, enqueue job "đã mở lại"
 * (rollback thì không có job). Người gọi đã `PaymentServiceQueues.ready()` trước transaction. `false`: BTC không
 * `suspended` (kể cả bên kia vừa thắng CAS), hoặc lý do không còn là `expectedReason` — không làm gì.
 */
export async function resumePaymentService(boss: PgBoss, tx: Tx, input: ResumeInput): Promise<boolean> {
  const [row] = await tx
    .update(organizations)
    .set({ paymentServiceStatus: PaymentServiceStatus.ACTIVE, paymentServiceReason: null, paymentServiceSince: null })
    .where(
      and(
        eq(organizations.id, input.organizationId),
        eq(organizations.paymentServiceStatus, PaymentServiceStatus.SUSPENDED),
        input.expectedReason ? eq(organizations.paymentServiceReason, input.expectedReason) : undefined,
      ),
    )
    .returning({ id: organizations.id });
  if (!row) return false;
  await audit.record(tx, {
    actorUserId: input.actorUserId,
    organizationId: input.organizationId,
    action: 'organization.payment_service_resumed',
    target: { type: 'payment_service_resume', id: input.path },
    changedFields: ['payment_service_status', 'payment_service_reason', 'payment_service_since'],
  });
  await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, input.organizationId);
  await PAYMENT_SERVICE_RESUMED_QUEUE.enqueue(boss, tx, { organizationId: input.organizationId });
  return true;
}

/**
 * Đổi key Tingee (`replaceKey`, 2.13-b) trong `tx` của nó: BTC đang `suspended` vì key (`credential_invalid`,
 * `gateway_permission_missing`) hay vì VA của tài khoản mặc định (`payout_account_not_allowed`: key mới kèm tài khoản
 * mặc định mới) → tắt cờ (đường `new_key`, actor là Owner); lý do khác (merchant bị ngắt, hết Token: key mới không
 * chữa được) → giữ cờ. Trả `true` khi đã tắt.
 */
export async function resumeAfterNewKey(boss: PgBoss, tx: Tx, ctx: AccessContext): Promise<boolean> {
  const [org] = await tx
    .select({ reason: organizations.paymentServiceReason })
    .from(organizations)
    .where(
      and(
        orgScope(ctx)({ organizationId: organizations.id }),
        eq(organizations.paymentServiceStatus, PaymentServiceStatus.SUSPENDED),
        inArray(organizations.paymentServiceReason, [
          PaymentServiceReason.CREDENTIAL_INVALID,
          PaymentServiceReason.GATEWAY_PERMISSION_MISSING,
          PaymentServiceReason.PAYOUT_ACCOUNT_NOT_ALLOWED,
        ]),
      ),
    );
  if (!org) return false;
  return resumePaymentService(boss, tx, {
    organizationId: ctx.organizationId,
    path: PaymentServiceResumePath.NEW_KEY,
    actorUserId: ctx.userId,
  });
}

/**
 * Đổi tài khoản nhận tiền mặc định (`setDefault` sang tài khoản khác, `unlink` tài khoản mặc định, còn hay hết tài
 * khoản; Story 4.2-d) trong `tx` của nó: BTC đang `suspended` vì VA của tài khoản mặc định cũ
 * (`payout_account_not_allowed`) → tắt cờ (đường `default_changed`, actor là Owner; CAS kèm lý do: lý do khác không bị
 * đường này tắt). Không gọi Tingee: VA mới còn bị từ chối thì lần tạo link kế bật lại. Người gọi đã
 * `PaymentServiceQueues.ready()` trước transaction và đã khóa dòng BTC. Trả `true` khi đã tắt.
 */
export async function resumeAfterDefaultChanged(boss: PgBoss, tx: Tx, ctx: AccessContext): Promise<boolean> {
  return resumePaymentService(boss, tx, {
    organizationId: ctx.organizationId,
    path: PaymentServiceResumePath.DEFAULT_CHANGED,
    actorUserId: ctx.userId,
    expectedReason: PaymentServiceReason.PAYOUT_ACCOUNT_NOT_ALLOWED,
  });
}
