import type { PaymentServiceReason, PaymentServiceState, PaymentServiceStatus } from '@tickee/contracts';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import type { DbExecutor } from '../../platform/db/index.js';
import { organizations } from './schema.js';

/*
 * Read model cờ dịch vụ thanh toán của BTC (AD-32, `organizations.payment_service_*`): dòng cờ, dạng trả web, và đọc cờ
 * cho mô-đun khác. Đổi cờ ở `payment-service-flag.ts`.
 */

/** Cờ dịch vụ thanh toán của một BTC (dòng `organizations`). */
export interface PaymentServiceRow {
  status: PaymentServiceStatus;
  /** Có đúng khi `suspended` (CHECK của DB). */
  reason: PaymentServiceReason | null;
  /** Lúc bắt đầu ngắt; có đúng khi `suspended`. */
  since: Date | null;
  /** Lần dò gần nhất; `null` khi chưa dò lần nào. */
  checkedAt: Date | null;
}

export const stateColumns = {
  status: organizations.paymentServiceStatus,
  reason: organizations.paymentServiceReason,
  since: organizations.paymentServiceSince,
  checkedAt: organizations.paymentServiceCheckedAt,
};

/** Dạng trả web (`PaymentServiceState`). */
export const paymentServiceStateDto = (row: PaymentServiceRow): PaymentServiceState => ({
  status: row.status,
  reason: row.reason,
  since: row.since?.toISOString() ?? null,
  checkedAt: row.checkedAt?.toISOString() ?? null,
});

/**
 * Read model cho mô-đun khác (`ordering.sellability`, `reporting.notices`) và tổng quan Tài khoản nhận tiền: cờ dịch vụ
 * thanh toán của BTC trong `scope` (qua `orgScope`); BTC không còn → `null`.
 */
export async function paymentServiceStateOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<PaymentServiceRow | null> {
  const [row] = await db
    .select(stateColumns)
    .from(organizations)
    .where(orgScope(scope)({ organizationId: organizations.id }));
  return row ?? null;
}
