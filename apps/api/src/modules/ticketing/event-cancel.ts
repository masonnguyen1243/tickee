import { and, count, eq, inArray } from 'drizzle-orm';
import { orgScope, type AccessContext } from '../../platform/access/index.js';
import type { DbExecutor, Tx } from '../../platform/db/index.js';
import { TICKET_CANCEL_REASON, tickets } from './schema.js';

/*
 * Phần Vé của "Hủy Sự kiện" (Story 7.1, FR-33; Quản trị Tingee hủy, Story 7.5): hủy mọi Vé của Sự kiện trong `tx` của
 * `flows.cancelEvent`/`cancelLockedEvent`, đếm Vé cho `Dialog` xác nhận, và cho `ordering` biết Đơn nào từng có Vé
 * (người nhận email hủy). `ticketing` sở hữu `tickets`, nên flow và `ordering` đi qua đây (xuất từ `index.ts`), không ghi
 * hay join bảng `tickets` trực tiếp.
 */

/** Sự kiện và BTC sở hữu nó. */
export interface TicketEventScope {
  organizationId: string;
  eventId: string;
}

/**
 * Mọi Vé `valid` của Sự kiện `eventId` (BTC `organizationId`), kể cả Vé đã check-in, → `cancelled` với `cancel_reason =
 * 'event_cancelled'` (`TICKET_CANCEL_REASON.EVENT_CANCELLED`; quét ra `invalid CANCELLED`). `checked_in_*` giữ nguyên.
 * Vé đã `cancelled` giữ nguyên lý do cũ. Trong `tx` của bên gọi, sau khi đã khóa dòng Sự kiện
 * `FOR UPDATE` (lần quét đang chạy giữ khóa `FOR SHARE` nên lệnh hủy chờ nó xong). Không phát tín hiệu, không enqueue: bên
 * gọi phát `event_checkins_changed` và enqueue Google Sheets. Trả số Vé vừa hủy.
 */
export async function cancelTicketsOfEvent(tx: Tx, scope: TicketEventScope): Promise<number> {
  const cancelled = await tx
    .update(tickets)
    .set({ status: 'cancelled', cancelReason: TICKET_CANCEL_REASON.EVENT_CANCELLED })
    .where(
      and(
        orgScope({ organizationId: scope.organizationId })(tickets),
        eq(tickets.eventId, scope.eventId),
        eq(tickets.status, 'valid'),
      ),
    )
    .returning({ id: tickets.id });
  return cancelled.length;
}

/**
 * Số Vé `valid` của Sự kiện `eventId` thuộc BTC `scope` (kể cả Vé đã check-in): số Vé sẽ bị vô hiệu nếu hủy lúc này
 * (`GET …/cancel-preview`, Story 7.1). Không khóa. Quét theo `tickets_event_id_idx`.
 */
export async function validTicketCountOfEvent(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
  eventId: string,
): Promise<number> {
  const [row] = await db
    .select({ valid: count() })
    .from(tickets)
    .where(and(orgScope(scope)(tickets), eq(tickets.eventId, eventId), eq(tickets.status, 'valid')));
  return row?.valid ?? 0;
}

/**
 * Bản theo lô của `validTicketCountOfEvent` (Story 7.5, bảng Sự kiện của BTC bị khóa ở `/admin`): số Vé `valid` (kể cả đã
 * check-in) của mỗi Sự kiện trong `eventIds` thuộc BTC `scope`, một truy vấn. Sự kiện không có Vé `valid` không có trong
 * kết quả (người gọi coi là 0). Danh sách rỗng → không chạm DB.
 */
export async function validTicketCountsOfEvents(
  db: DbExecutor,
  scope: Pick<AccessContext, 'organizationId'>,
  eventIds: readonly string[],
): Promise<Map<string, number>> {
  if (eventIds.length === 0) return new Map();
  const rows = await db
    .select({ eventId: tickets.eventId, valid: count() })
    .from(tickets)
    .where(and(orgScope(scope)(tickets), inArray(tickets.eventId, [...eventIds]), eq(tickets.status, 'valid')))
    .groupBy(tickets.eventId);
  return new Map(rows.map((row) => [row.eventId, row.valid]));
}

/**
 * Id các Đơn trong `orderIds` có ít nhất một dòng `tickets` (mọi trạng thái Vé: Vé đã hủy vẫn tính), tức Đơn từng có Vé
 * (Story 7.1, người nhận email hủy). Danh sách rỗng → không truy vấn. Quét theo `tickets_order_id_seq_key`.
 */
export async function ordersWithTickets(db: DbExecutor, orderIds: readonly string[]): Promise<Set<string>> {
  if (orderIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ orderId: tickets.orderId })
    .from(tickets)
    .where(inArray(tickets.orderId, [...orderIds]));
  return new Set(rows.map((row) => row.orderId));
}
