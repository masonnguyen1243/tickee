import { Inject, Injectable } from '@nestjs/common';
import { EventPermission, type EventSalesSummaryList } from '@tickee/contracts';
import { eventScope, type AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { organizationEventIdsOf, ticketTypesOfEvents } from '../event/index.js';
import { eventRevenuesOf, inventoryOf } from '../ordering/index.js';

/** Một snapshot (REPEATABLE READ) cho mọi truy vấn; chỉ đọc. */
const READ_TRANSACTION = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

/**
 * Số liệu bán trên thẻ danh sách Sự kiện của BTC (14/12/2026): chỉ đọc qua read model của mô-đun sở hữu — `event` (Sự
 * kiện, Hạng vé), `ordering` (tồn kho, doanh thu). Bốn truy vấn cố định, không theo số Sự kiện hay số Hạng vé.
 */
@Injectable()
export class EventSalesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Mọi Sự kiện của BTC (kể cả nháp, mới tạo trước) mà người gọi được xem Đơn: `eventScope` với `orders.view` (Owner: mọi
   * Sự kiện; Thành viên Sự kiện: chỉ Sự kiện họ có quyền đó, không có Sự kiện nào → danh sách rỗng). `sold`/`capacity`:
   * tổng tồn kho các Hạng vé còn tồn tại (như khối "Vé theo Hạng vé" của Tổng quan: Hạng vé không còn dòng tồn kho thì
   * bỏ); `revenue`: như `EventOverview.revenue.amount` (`paid_amount` của Đơn `paid`).
   */
  list(ctx: AccessContext): Promise<EventSalesSummaryList> {
    return this.db.orm.transaction(async (tx) => {
      const eventIds = await organizationEventIdsOf(tx, ctx, eventScope(ctx, EventPermission.ORDERS_VIEW));
      if (eventIds.length === 0) return { events: [] };
      const [tiers, revenues] = await Promise.all([
        ticketTypesOfEvents(tx, ctx, eventIds),
        eventRevenuesOf(tx, ctx, eventIds),
      ]);
      const stock = await inventoryOf(
        tx,
        tiers.map((tier) => tier.id),
      );
      const totals = new Map<string, { sold: number; capacity: number }>();
      for (const tier of tiers) {
        const row = stock.get(tier.id);
        if (!row) continue;
        const total = totals.get(tier.eventId) ?? { sold: 0, capacity: 0 };
        total.sold += row.sold;
        total.capacity += row.capacity;
        totals.set(tier.eventId, total);
      }
      return {
        events: eventIds.map((eventId) => ({
          eventId,
          sold: totals.get(eventId)?.sold ?? 0,
          capacity: totals.get(eventId)?.capacity ?? 0,
          revenue: revenues.get(eventId)?.amount ?? 0,
        })),
      };
    }, READ_TRANSACTION);
  }
}
