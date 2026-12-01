import { Inject, Injectable } from '@nestjs/common';
import {
  DASHBOARD_RECENT_ORDERS_LIMIT,
  DASHBOARD_TOP_EVENTS_LIMIT,
  ErrorCode,
  type DashboardDay,
  type DashboardRange,
  type OrganizationDashboard,
  type OrganizationOrderListValues,
  type OrganizationOrderPage,
} from '@tickee/contracts';
import type { AccessContext } from '../../platform/access/index.js';
import { DATABASE, type Database } from '../../platform/db/index.js';
import { AppError } from '../../platform/http/index.js';
import { assertEventOfOrganization, ticketEventsByIds } from '../event/index.js';
import {
  organizationDailySalesOf,
  organizationPendingOrderCountOf,
  organizationRecentOrdersOf,
  organizationSalesOf,
  organizationTopEventsOf,
} from '../ordering/index.js';
import { openReviewItemsOf, openReviewsOf } from '../payment/index.js';
import { organizationCheckinCountsOf } from '../ticketing/index.js';
import { orderListPageOf } from './order-list.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Giờ Việt Nam là UTC+7 quanh năm (không đổi giờ mùa hè). */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Đầu ngày (00:00 giờ Việt Nam) của ngày chứa `at`. */
export function startOfVnDay(at: Date): Date {
  const shifted = at.getTime() + VN_OFFSET_MS;
  return new Date(shifted - (((shifted % DAY_MS) + DAY_MS) % DAY_MS) - VN_OFFSET_MS);
}

/** Ngày giờ Việt Nam (`YYYY-MM-DD`) của `at`. */
export const vnDateOf = (at: Date): string => new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Dashboard thống kê và mục "Đơn hàng" cấp BTC: chỉ đọc qua read model của mô-đun sở hữu — `ordering` (số bán, Đơn),
 * `ticketing` (check-in), `payment` (mục Cần xử lý của Đơn trên trang), `event` (tên Sự kiện). Số câu truy vấn cố định
 * mỗi lần đọc. Mọi hàm đọc trong `orgScope`.
 */
@Injectable()
export class OrganizationSalesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /**
   * Số liệu của `days` ngày gần nhất tính cả hôm nay (giờ Việt Nam), kèm kỳ liền trước để so sánh. `daily` luôn đủ `days`
   * phần tử (ngày không có Đơn điền 0).
   */
  async dashboard(ctx: AccessContext, days: DashboardRange, now: Date = new Date()): Promise<OrganizationDashboard> {
    const today = startOfVnDay(now);
    const from = new Date(today.getTime() - (days - 1) * DAY_MS);
    const to = new Date(today.getTime() + DAY_MS);
    const range = { from, to };
    const previousRange = { from: new Date(from.getTime() - days * DAY_MS), to: from };
    const db = this.db.orm;
    const [totals, previous, dailyRows, top, checkin, pendingOrders, recent] = await Promise.all([
      organizationSalesOf(db, ctx, range),
      organizationSalesOf(db, ctx, previousRange),
      organizationDailySalesOf(db, ctx, range),
      organizationTopEventsOf(db, ctx, range, DASHBOARD_TOP_EVENTS_LIMIT),
      organizationCheckinCountsOf(db, ctx),
      organizationPendingOrderCountOf(db, ctx),
      organizationRecentOrdersOf(db, ctx, DASHBOARD_RECENT_ORDERS_LIMIT),
    ]);
    const events = await ticketEventsByIds(db, [...top.map((row) => row.eventId), ...recent.map((row) => row.eventId)]);
    const byDate = new Map(dailyRows.map((row) => [row.date, row]));
    const daily: DashboardDay[] = Array.from({ length: days }, (_, index) => {
      const date = vnDateOf(new Date(from.getTime() + index * DAY_MS));
      const row = byDate.get(date);
      return {
        date,
        revenue: row?.revenue ?? 0,
        paidOrders: row?.paidOrders ?? 0,
        ticketsSold: row?.ticketsSold ?? 0,
      };
    });
    return {
      days,
      from: from.toISOString(),
      to: now.toISOString(),
      totals,
      previous,
      daily,
      topEvents: top.map((row) => ({
        eventId: row.eventId,
        name: events.get(row.eventId)?.name ?? '',
        revenue: row.revenue,
        paidOrders: row.paidOrders,
        ticketsSold: row.ticketsSold,
      })),
      checkin: { checkedInCount: checkin.checkedInCount, validTicketCount: checkin.validTicketCount },
      pendingOrders,
      recentOrders: recent.map((row) => ({
        code: row.code,
        eventId: row.eventId,
        eventName: events.get(row.eventId)?.name ?? '',
        buyerName: row.buyerName,
        ticketCount: row.ticketCount,
        totalAmount: row.totalAmount,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  /**
   * Trang `page` các Đơn của BTC khớp bộ lọc, mới nhất trước, kèm tổng và số Đơn của từng chip (theo Sự kiện và ô tìm).
   * Có `eventId` thì Sự kiện phải thuộc BTC (lạ → `404 EVENT_NOT_FOUND`). Chip "Cần xử lý": Đơn có mục Cần xử lý `open`
   * (hàng Cần xử lý của BTC, cùng cách trang Cần xử lý đếm). `review` của mỗi dòng là mục `open` cũ nhất của Đơn.
   */
  async orders(ctx: AccessContext, query: OrganizationOrderListValues): Promise<OrganizationOrderPage> {
    const db = this.db.orm;
    if (query.eventId !== undefined) await assertEventOfOrganization(db, ctx, query.eventId);
    const reviewItems = await openReviewItemsOf(db, ctx);
    const page = await orderListPageOf(
      db,
      ctx,
      {
        eventId: query.eventId?.toLowerCase(),
        status: query.status,
        search: query.q,
        page: query.page,
        limit: query.limit,
      },
      reviewItems.flatMap((item) => (item.orderId ? [item.orderId] : [])),
    );
    const [reviews, events] = await Promise.all([
      openReviewsOf(
        db,
        page.orders.map((order) => order.id),
      ),
      ticketEventsByIds(
        db,
        page.orders.map((order) => order.eventId),
      ),
    ]);
    return {
      orders: page.orders.map((order) => {
        const event = events.get(order.eventId);
        // Đơn luôn có Sự kiện (FK); thiếu là dữ liệu hỏng, không trả dòng thiếu tên.
        if (!event) throw new AppError(ErrorCode.INTERNAL_ERROR, 'Không đọc được Sự kiện của Đơn.');
        const review = reviews.get(order.id);
        return {
          code: order.code,
          eventId: order.eventId,
          eventName: event.name,
          buyerName: order.buyerName,
          buyerEmail: order.buyerEmail,
          buyerPhone: order.buyerPhone,
          items: order.items.map((item) => ({ ticketTypeName: item.ticketTypeName, quantity: item.quantity })),
          totalAmount: order.totalAmount,
          paidAmount: order.paidAmount,
          status: order.status,
          createdAt: new Date(order.createdAt).toISOString(),
          paidAt: order.paidAt ? order.paidAt.toISOString() : null,
          review: review ? { type: review.type, receivedAmount: review.receivedAmount } : null,
        };
      }),
      total: page.total,
      counts: page.counts,
    };
  }
}
