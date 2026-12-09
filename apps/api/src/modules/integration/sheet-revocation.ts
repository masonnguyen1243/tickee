import { Inject, Injectable } from '@nestjs/common';
import {
  JobQueue,
  NOTIFICATION_CATALOG,
  RealtimeTopic,
  SheetConnectionStatus,
  SheetsAuthRevokedEmailPayload,
  SheetSyncErrorCode,
} from '@tickee/contracts';
import { and, asc, eq, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import type { Database, DbExecutor, Tx } from '../../platform/db/index.js';
import { ownerUserIdsOf } from '../organizer/index.js';
import { BOSS, defineQueue, derivedJobId, QueueProducer } from '../../platform/jobs/index.js';
import { realtime } from '../../platform/realtime/index.js';
import { sheetConnections } from './schema.js';

/*
 * Kết nối Google Sheets chuyển `auth_revoked` (Story 6.6, FR-32, AD-23, AD-34). Hai nguồn, chung một cách chuyển:
 * - lỗi Google ở lần đẩy đầu hay flush (`invalid_grant`, 401, 403 không vì quota): `revokeSheetConnection`;
 * - người cấp OAuth mất quyền ở Sự kiện (bị thu hồi, hoặc mất `event.edit` khi Owner sửa quyền):
 *   `revokeSheetConnectionOfGrantorForEvent`, mã `grantor_removed`, gọi từ `flows/event-members.flow.ts` (Story 10.2);
 * - người cấp không còn là Owner (Story 11.1: Sheets chỉ Owner kết nối): `revokeSheetConnectionsOfGrantor` khi chuyển
 *   quyền Owner, và job một lần `revokeNonOwnerSheetGrants`.
 * Trong `tx` của người gọi, CAS `status <> 'auth_revoked'`: đặt `status`, `last_error_code`, `auth_revoked_at = now()`,
 * enqueue job gốc email mất quyền (id cố định theo kết nối và mốc) và phát `org_status_changed` (banner hiện ngay qua
 * SSE). Kết nối đã `auth_revoked` thì không đổi gì: giữ mã và mốc đầu tiên, không email thứ hai. Dòng bẩn giữ nguyên,
 * không thử lại; "Kết nối lại" ghi bù. Không gọi Google (không bao giờ gọi endpoint revoke: nó hủy cả grant của tài
 * khoản đó, làm hỏng kết nối Sự kiện khác của cùng người cấp).
 */

/** Queue email mất quyền, đọc từ danh mục thông báo (nguồn duy nhất). */
const EMAIL_QUEUE = NOTIFICATION_CATALOG.sheets_auth_revoked.emailQueue;

/**
 * Queue email mất quyền Google Sheets (job gốc và job con chung queue). Retry và dead-letter như email cảnh báo Token: 8
 * lần, chờ 30 giây rồi tăng gấp đôi (tối đa 1 giờ), hết lượt thì sang dead-letter. Lô tối đa 10 job, lấy tiếp ngay khi lô
 * đầy; mỗi job được chốt riêng.
 */
export const SHEETS_AUTH_REVOKED_EMAIL_QUEUE = defineQueue({
  name: EMAIL_QUEUE,
  deadLetter: JobQueue.INTEGRATION_SHEETS_AUTH_REVOKED_EMAIL_DEAD_LETTER,
  options: { retryLimit: 8, retryDelay: 30, retryBackoff: true, retryDelayMax: 3600 },
  work: { batchSize: 10, burstWhenBatchFull: true, perJobResults: true },
  payload: SheetsAuthRevokedEmailPayload,
});

/**
 * Id job gốc email của một lần mất quyền: suy cố định từ id kết nối và mốc (`derivedJobId(connectionId, '<queue>:<mốc
 * ISO>')`), nên enqueue lặp cho cùng lần mất quyền không tạo job thứ hai.
 */
export const sheetsAuthRevokedEmailJobId = (connectionId: string, authRevokedAt: Date): string =>
  derivedJobId(connectionId, `${EMAIL_QUEUE}:${authRevokedAt.toISOString()}`);

/**
 * Start pg-boss và tạo queue email mất quyền (gọi lại không sao). Vai api: provider của `FlowsModule`; lệnh thu hồi và
 * sửa quyền Thành viên Sự kiện gọi `ready()` trước transaction (Story 10.2). Vai worker: lần đẩy đầu và flush tạo queue
 * lúc khởi động (`ensure`). Không đăng ký handler.
 */
@Injectable()
export class SheetRevocationQueues extends QueueProducer {
  constructor(@Inject(BOSS) boss: PgBoss) {
    super(boss, SHEETS_AUTH_REVOKED_EMAIL_QUEUE, 'khi kết nối Google Sheets mất quyền');
  }
}

const revokedColumns = {
  id: sheetConnections.id,
  organizationId: sheetConnections.organizationId,
  authRevokedAt: sheetConnections.authRevokedAt,
};

/**
 * Chuyển `auth_revoked` mọi kết nối khớp `target` (chưa `auth_revoked`), rồi email và tín hiệu; trả id đã chuyển.
 * `blankRefreshToken`: ciphertext của chuỗi rỗng ghi đè refresh token trong cùng UPDATE (job một lần của Story 11.1).
 */
async function revokeWhere(
  tx: Tx,
  boss: PgBoss,
  target: SQL | undefined,
  code: SheetSyncErrorCode,
  blankRefreshToken?: string,
): Promise<string[]> {
  const rows = await tx
    .update(sheetConnections)
    .set({
      status: SheetConnectionStatus.AUTH_REVOKED,
      lastErrorCode: code,
      authRevokedAt: sql`now()`,
      updatedAt: sql`now()`,
      ...(blankRefreshToken === undefined ? {} : { refreshToken: blankRefreshToken }),
    })
    .where(and(target, ne(sheetConnections.status, SheetConnectionStatus.AUTH_REVOKED)))
    .returning(revokedColumns);
  for (const row of rows) {
    const authRevokedAt = row.authRevokedAt!;
    await SHEETS_AUTH_REVOKED_EMAIL_QUEUE.enqueue(
      boss,
      tx,
      { connectionId: row.id, authRevokedAt: authRevokedAt.toISOString() },
      { id: sheetsAuthRevokedEmailJobId(row.id, authRevokedAt) },
    );
  }
  for (const organizationId of new Set(rows.map((row) => row.organizationId))) {
    await realtime.notifyOrganization(tx, RealtimeTopic.ORG_STATUS_CHANGED, organizationId);
  }
  return rows.map((row) => row.id);
}

/**
 * Lỗi Google mất quyền ở lần đẩy đầu hay flush: chuyển kết nối `connectionId` sang `auth_revoked` với mã `code` (xem chú
 * thích đầu file). `false` khi kết nối đã bị xóa hoặc đã `auth_revoked` (không đổi gì). Người gọi đã có queue email
 * (vai worker tạo lúc khởi động).
 */
export async function revokeSheetConnection(
  tx: Tx,
  boss: PgBoss,
  connectionId: string,
  code: SheetSyncErrorCode,
): Promise<boolean> {
  return (await revokeWhere(tx, boss, eq(sheetConnections.id, connectionId), code)).length > 0;
}

/**
 * Người cấp `userId` mất quyền ở BTC `organizationId` (trong `tx` của lệnh thu hồi): mọi kết nối người đó cấp trong BTC
 * chuyển `auth_revoked` với mã `grantor_removed`, mỗi kết nối một email (một tín hiệu cho cả BTC). Trả id các kết nối vừa
 * chuyển (rỗng khi người đó không cấp kết nối nào, hay mọi kết nối đã `auth_revoked`). Người gọi đã
 * `SheetRevocationQueues.ready()` trước transaction. Nơi gọi: nhận quyền Owner (`flows.acceptOwnershipTransfer`, Story
 * 10.5-a: Owner cũ không còn quyền gì ở BTC). Thu hồi ở một Sự kiện dùng `revokeSheetConnectionOfGrantorForEvent`.
 */
export async function revokeSheetConnectionsOfGrantor(
  tx: Tx,
  boss: PgBoss,
  organizationId: string,
  userId: string,
): Promise<string[]> {
  return revokeWhere(
    tx,
    boss,
    and(orgScope({ organizationId })(sheetConnections), eq(sheetConnections.grantedByUserId, userId)),
    SheetSyncErrorCode.GRANTOR_REMOVED,
  );
}

/**
 * Người cấp `userId` mất quyền ở đúng Sự kiện `eventId` của BTC `scope` (Story 10.2, AD-23): bị thu hồi, hoặc Owner sửa
 * quyền làm mất `event.edit`. Trong `tx` của lệnh đó, kết nối của Sự kiện (tối đa một) do chính người đó cấp chuyển
 * `auth_revoked` với mã `grantor_removed`, kèm email và tín hiệu như mọi lần mất quyền. Kết nối do người khác cấp, hay
 * kết nối người đó cấp ở Sự kiện khác, giữ nguyên. Trả id kết nối vừa chuyển (rỗng khi không có). Người gọi đã
 * `SheetRevocationQueues.ready()` trước transaction.
 */
export async function revokeSheetConnectionOfGrantorForEvent(
  tx: Tx,
  boss: PgBoss,
  scope: Pick<AccessContext, 'organizationId'>,
  eventId: string,
  userId: string,
): Promise<string[]> {
  return revokeWhere(
    tx,
    boss,
    and(
      orgScope(scope)(sheetConnections),
      eq(sheetConnections.eventId, eventId),
      eq(sheetConnections.grantedByUserId, userId),
    ),
    SheetSyncErrorCode.GRANTOR_REMOVED,
  );
}

/** Một kết nối mất quyền, cho banner (`reporting.notices`). */
export interface RevokedSheetConnection {
  eventId: string;
  /** Lúc mất quyền (`version` của banner). */
  authRevokedAt: Date;
  lastErrorCode: SheetSyncErrorCode | null;
}

/**
 * Read model cho `reporting.notices` (Story 6.6): mọi kết nối `auth_revoked` của BTC trong `scope` (qua `orgScope`), mất
 * quyền trước đứng trước (rồi theo Sự kiện). Không có token, id spreadsheet hay người cấp.
 */
export async function revokedSheetConnectionsOf(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
): Promise<RevokedSheetConnection[]> {
  const rows = await db
    .select({
      eventId: sheetConnections.eventId,
      authRevokedAt: sheetConnections.authRevokedAt,
      lastErrorCode: sheetConnections.lastErrorCode,
    })
    .from(sheetConnections)
    .where(
      and(orgScope(scope)(sheetConnections), eq(sheetConnections.status, SheetConnectionStatus.AUTH_REVOKED)),
    )
    .orderBy(asc(sheetConnections.authRevokedAt), asc(sheetConnections.eventId));
  return rows.flatMap((row) =>
    row.authRevokedAt
      ? [
          {
            eventId: row.eventId,
            authRevokedAt: row.authRevokedAt,
            lastErrorCode: row.lastErrorCode as SheetSyncErrorCode | null,
          },
        ]
      : [],
  );
}

/**
 * Job một lần `integration.revoke-non-owner-sheet-grants` (Story 11.1, AD-23, AD-30): Google Sheets chỉ Owner kết nối
 * (`sheets.manage`). Mỗi BTC có kết nối chưa `auth_revoked`, trong một transaction: đọc Owner hiện tại (`organizer`), rồi
 * mọi kết nối chưa `auth_revoked` do người KHÁC cấp chuyển `auth_revoked` (`grantor_removed`) — không xóa dòng — với
 * refresh token bị ghi đè bằng `blankRefreshToken` (ciphertext của chuỗi rỗng: "xóa trắng" mà vẫn qua CHECK dạng
 * ciphertext) trong cùng UPDATE; email (chỉ Owner) và tín hiệu như mọi lần mất quyền. Chạy lại vô hại (kết nối đã
 * `auth_revoked` không đổi). Trả id các kết nối vừa chuyển.
 */
export async function revokeNonOwnerSheetGrants(
  db: Database,
  boss: PgBoss,
  blankRefreshToken: string,
): Promise<string[]> {
  const organizations = await db.orm
    .selectDistinct({ organizationId: sheetConnections.organizationId })
    .from(sheetConnections)
    .where(ne(sheetConnections.status, SheetConnectionStatus.AUTH_REVOKED));
  const revoked: string[] = [];
  for (const { organizationId } of organizations) {
    const ids = await db.transaction(async (tx) => {
      const owners = await ownerUserIdsOf(tx, { organizationId });
      return revokeWhere(
        tx,
        boss,
        and(
          orgScope({ organizationId })(sheetConnections),
          owners.length > 0 ? notInArray(sheetConnections.grantedByUserId, owners) : undefined,
        ),
        SheetSyncErrorCode.GRANTOR_REMOVED,
        blankRefreshToken,
      );
    });
    revoked.push(...ids);
  }
  return revoked;
}
