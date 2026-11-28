import {
  ErrorCode,
  PaymentServiceResumePath,
  PaymentServiceStatus,
  type SuspendedPaymentServiceOrganization,
} from '@tickee/contracts';
import { asc, eq } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import type { PlatformAdminContext, PlatformAdminReader } from '../../platform/access/index.js';
import type { Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { resumePaymentService } from './payment-service-flag.js';
import type { PaymentServiceQueues } from './payment-service-queues.js';
import { stateColumns } from './payment-service-state.js';
import { organizations } from './schema.js';

/*
 * Dịch vụ thanh toán phía Quản trị Tingee (AD-32, mô-đun `admin`): danh sách BTC bị ngắt và mở lại bằng tay.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const organizationNotFound = () => new AppError(ErrorCode.NOT_FOUND, 'Không tìm thấy BTC.');

/**
 * Danh sách BTC `suspended` cho Quản trị Tingee: ngắt lâu nhất trước. Đọc chéo mọi BTC nên chỉ nhận `tx` đã qua
 * `platformAdminScope` (đã có audit). Không có kênh liên hệ hay PII.
 */
export async function listSuspendedPaymentServices(
  reader: PlatformAdminReader,
): Promise<SuspendedPaymentServiceOrganization[]> {
  const rows = await reader
    .select({ id: organizations.id, name: organizations.name, ...stateColumns })
    .from(organizations)
    .where(eq(organizations.paymentServiceStatus, PaymentServiceStatus.SUSPENDED))
    .orderBy(asc(organizations.paymentServiceSince), asc(organizations.id));
  return rows.flatMap((row) =>
    // CHECK của DB bảo đảm `suspended` luôn có lý do và mốc.
    row.reason && row.since
      ? [
          {
            id: row.id,
            name: row.name,
            reason: row.reason,
            since: row.since.toISOString(),
            checkedAt: row.checkedAt?.toISOString() ?? null,
          },
        ]
      : [],
  );
}

/**
 * Quản trị Tingee mở lại dịch vụ thanh toán của một BTC (`resumePaymentService`, đường `platform_admin`). Id lạ hoặc sai
 * dạng → 404; BTC đang `active` (kể cả đường khác vừa mở lại) → 409 `PAYMENT_SERVICE_NOT_SUSPENDED`, không đổi gì.
 */
export async function resumePaymentServiceByPlatformAdmin(
  db: Database,
  boss: PgBoss,
  queues: PaymentServiceQueues,
  ctx: PlatformAdminContext,
  organizationId: string,
): Promise<void> {
  if (!UUID.test(organizationId)) throw organizationNotFound();
  const id = organizationId.toLowerCase();
  await queues.ready();
  await db.transaction(async (tx) => {
    const input = { organizationId: id, path: PaymentServiceResumePath.PLATFORM_ADMIN, actorUserId: ctx.userId };
    if (await resumePaymentService(boss, tx, input)) return;
    const [row] = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, id));
    if (!row) throw organizationNotFound();
    throw new AppError(ErrorCode.PAYMENT_SERVICE_NOT_SUSPENDED, 'Dịch vụ thanh toán của BTC này không bị ngắt.');
  });
}
