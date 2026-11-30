import { Inject, Injectable } from '@nestjs/common';
import {
  EventStatus,
  EXPIRED_ORDER_VISIBLE_MINUTES,
  OrderStatus,
  toEventIso,
  type BuyerOrderOrganizer,
  type MyPendingOrder,
  type MyTicketDetail,
  type MyTicketEvent,
  type MyTicketHistoryItem,
  type MyTicketItem,
  type MyTicketsView,
} from '@tickee/contracts';
import { and, asc, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { DATABASE, dbNow, type Database, type DbExecutor } from '../../platform/db/index.js';
import { ticketEventsByIds, type TicketEventRef } from '../event/index.js';
import { organizerContactOf } from '../organizer/index.js';
import { TicketsService, type OwnTicket } from '../ticketing/index.js';
import { buyerStatusOf } from './buyer-status.js';
import { NO_REFUND_STATE, refundStateOf } from './refund-rule.js';
import { ORDER_REVIEW_ITEMS, type OrderReviewItemReader } from './review-items-port.js';
import { orderItems, orders } from './schema.js';

/*
 * "Vé của tôi" và Chi tiết Vé (Story 3.9, `buyerScope`, AD-13). Chỉ `ordering` đọc được cả Đơn, Vé (`ticketing`) lẫn liên
 * hệ BTC (`organizer`), nên ghép ở đây: `ticketing` trả Vé của người gọi kèm trạng thái và có ký Mã QR vé hay không,
 * `ordering` thêm Đơn đang chờ, biên nhận và liên hệ BTC. Mọi mốc (`effective_end_at`, hạn Đơn, `serverNow`) so bằng đồng
 * hồ DB lúc request (AD-14). Danh sách chạy trong một transaction REPEATABLE READ chỉ đọc: mọi truy vấn cùng một `now()`
 * và cùng một snapshot, nên Đơn vừa `paid` giữa hai truy vấn không biến mất khỏi cả hai nhóm (hoặc còn là Đơn chờ, hoặc
 * đã là Vé).
 */

/** Transaction của `list`: một snapshot (REPEATABLE READ) và một `now()` cho mọi truy vấn; chỉ đọc. */
const LIST_TRANSACTION = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;

/** Trạng thái Đơn của nhóm "Đơn đang chờ" (chưa `paid`), ngoài Đơn `expired` còn trong cửa sổ hiển thị. */
const OPEN_STATUSES = [OrderStatus.PENDING, OrderStatus.REVIEW, OrderStatus.CANCELLED, OrderStatus.REFUNDED];

const eventOf = (event: TicketEventRef): MyTicketEvent => ({
  name: event.name,
  startsAt: toEventIso(event.startsAt),
  endsAt: toEventIso(event.endsAt),
  venue: event.venue,
});

/** Thời điểm mua của Đơn của Vé (`MyTicketItem.purchasedAt`/`free`). */
interface Purchase {
  purchasedAt: string;
  free: boolean;
}

/** So hai chuỗi để xếp ổn định (mã Đơn, id). */
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Vé theo giờ Sự kiện (`direction` 1 tăng dần, −1 giảm dần); cùng giờ thì Đơn mua trước đứng trước (`purchasedAt` tăng
 * dần, khớp "Mua lúc" in trên khối Đơn), rồi mã Đơn, rồi "Vé k/N". Web gom theo thứ tự xuất hiện, nên thứ tự này cũng là
 * thứ tự thẻ Sự kiện và thứ tự khối Đơn trong mỗi thẻ.
 */
const byEventTime =
  (direction: 1 | -1, purchaseOf: (ticket: OwnTicket) => Purchase) =>
  (a: OwnTicket, b: OwnTicket): number =>
    direction * (a.event.startsAt.getTime() - b.event.startsAt.getTime()) ||
    Date.parse(purchaseOf(a).purchasedAt) - Date.parse(purchaseOf(b).purchasedAt) ||
    compareText(a.orderCode, b.orderCode) ||
    a.seq - b.seq;

@Injectable()
export class MyTicketsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(TicketsService) private readonly tickets: TicketsService,
    @Inject(ORDER_REVIEW_ITEMS) private readonly reviewItems: OrderReviewItemReader,
  ) {}

  /**
   * `GET /v1/me/tickets`: chỉ Đơn và Vé có `user_id` = `userId`.
   * - `active`: Vé có Sự kiện chưa quá `effective_end_at`, theo giờ Sự kiện tăng dần (cùng giờ: Đơn mua trước trước).
   * - `pending`: Đơn chưa `paid` (`pending`/`review`/`cancelled`/`refunded`) của Sự kiện chưa kết thúc, cộng Đơn `expired`
   *   trong `EXPIRED_ORDER_VISIBLE_MINUTES` phút sau `expires_at`; mới nhất trước. `buyerStatus` theo `buyerStatusOf`;
   *   `event.ended` (Story 7.1) theo đồng hồ DB của transaction, cùng nghĩa `BuyerOrderView.event.ended`.
   * - `history`: Vé có Sự kiện đã quá `effective_end_at`, theo giờ Sự kiện giảm dần (cùng giờ: Đơn mua trước trước).
   * Mỗi Vé (cả hai nhóm) kèm thời điểm mua của Đơn (`purchasedAt`: `paid_at`, thiếu thì `created_at`; `free`: Đơn tổng 0đ),
   * đọc bằng một truy vấn theo danh sách Đơn của các Vé trong cùng transaction.
   * - Mỗi Vé (cả hai nhóm) kèm `eventId`: web gom thẻ theo Sự kiện theo thứ tự xuất hiện. Lịch sử kèm `eventEndsAt`: mốc sớm
   *   hơn của `ends_at` và `effective_end_at` (BTC bấm "Kết thúc" sớm thì không in giờ kết thúc dự kiến còn ở tương lai).
   */
  list(userId: string): Promise<MyTicketsView> {
    return this.db.orm.transaction(async (tx) => {
      const now = await dbNow(tx);
      const owned = await this.tickets.ticketsOfUser(tx, userId);
      const purchases = await this.purchasesOf(tx, userId, owned.map((t) => t.orderId));
      const purchaseOf = (ticket: OwnTicket): Purchase => {
        const purchase = purchases.get(ticket.orderId);
        // Vé chỉ phát trong `markPaid` của chính Đơn đó, cùng `user_id`: không thể thiếu.
        if (!purchase) throw new Error('Không đọc được Đơn của Vé');
        return purchase;
      };
      const pending = await this.pendingOrders(tx, userId, now);
      return {
        serverNow: now.toISOString(),
        active: owned
          .filter((t) => !t.event.ended)
          .sort(byEventTime(1, purchaseOf))
          .map(
            (t): MyTicketItem => ({
              id: t.id,
              eventId: t.event.id,
              event: eventOf(t.event),
              ticketTypeName: t.ticketTypeName,
              seq: t.seq,
              count: t.count,
              orderCode: t.orderCode,
              status: t.status,
              ...purchaseOf(t),
            }),
          ),
        pending,
        history: owned
          .filter((t) => t.event.ended)
          .sort(byEventTime(-1, purchaseOf))
          .map(
            (t): MyTicketHistoryItem => ({
              id: t.id,
              eventId: t.event.id,
              eventName: t.event.name,
              eventStartsAt: toEventIso(t.event.startsAt),
              eventEndsAt: toEventIso(
                t.event.effectiveEndAt < t.event.endsAt ? t.event.effectiveEndAt : t.event.endsAt,
              ),
              ticketTypeName: t.ticketTypeName,
              seq: t.seq,
              count: t.count,
              attended: t.attended,
              orderCode: t.orderCode,
              ...purchaseOf(t),
            }),
          ),
      };
    }, LIST_TRANSACTION);
  }

  /**
   * `GET /v1/me/tickets/:ticketId`: Vé của chính `userId` (`ticketing` quyết QR/token chia sẻ) + liên hệ BTC + biên nhận
   * của Đơn (mã Đơn, các dòng, tổng đã trả, thời điểm thanh toán) + `refundPending`/`refundRecorded` (Story 7.2,
   * `refundStateOf` khi Sự kiện đã hủy). Vé của người khác hay id sai dạng → `404 TICKET_NOT_FOUND` (từ `ticketing`).
   */
  async detail(userId: string, ticketId: string): Promise<MyTicketDetail> {
    const db = this.db.orm;
    const ticket = await this.tickets.ownTicket(db, userId, ticketId);
    const [[order], items] = await Promise.all([
      db
        .select({
          id: orders.id,
          code: orders.code,
          organizationId: orders.organizationId,
          status: orders.status,
          totalAmount: orders.totalAmount,
          paidAmount: orders.paidAmount,
          paidAt: orders.paidAt,
        })
        .from(orders)
        .where(and(eq(orders.id, ticket.orderId), eq(orders.userId, userId))),
      db
        .select({ name: orderItems.ticketTypeName, unitPrice: orderItems.unitPrice, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.orderId, ticket.orderId))
        .orderBy(asc(orderItems.ticketTypeId)),
    ]);
    // Vé chỉ phát trong `markPaid` của chính Đơn đó, cùng `user_id`: không thể thiếu.
    if (!order) throw new Error('Không đọc được Đơn của Vé');
    const eventCancelled = ticket.event.status === EventStatus.CANCELLED;
    const [organizer, refund] = await Promise.all([
      organizerContactOf(db, { organizationId: order.organizationId }),
      eventCancelled ? refundStateOf(db, this.reviewItems, order) : NO_REFUND_STATE,
    ]);
    if (!organizer) throw new Error('Không đọc được BTC của Đơn');
    return {
      id: ticket.id,
      event: eventOf(ticket.event),
      ticketTypeName: ticket.ticketTypeName,
      seq: ticket.seq,
      count: ticket.count,
      holderName: ticket.holderName,
      status: ticket.status,
      attended: ticket.attended,
      eventCancelled,
      ...refund,
      ended: ticket.event.ended,
      qr: ticket.qr,
      shareToken: ticket.shareToken,
      organizer,
      receipt: {
        orderCode: order.code,
        items: items.map((i) => ({ ...i, amount: i.unitPrice * i.quantity })),
        totalAmount: order.totalAmount,
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
      },
    };
  }

  /**
   * Id mọi Đơn của `userId` lúc mở stream `GET /v1/me/tickets/live` (`orders_user_id_created_at_idx`). Đơn tạo sau đó
   * không có trong tập: web mở lại stream khi tập mã Đơn trong danh sách đổi.
   */
  async liveOrderIds(userId: string): Promise<ReadonlySet<string>> {
    const rows = await this.db.orm.select({ id: orders.id }).from(orders).where(eq(orders.userId, userId));
    return new Set(rows.map((row) => row.id));
  }

  /**
   * Thời điểm mua của các Đơn `orderIds` của chính `userId`, theo id Đơn: một truy vấn (khóa chính), danh sách rỗng thì
   * không chạm DB. `paid_at` thiếu (dữ liệu cũ) → `created_at`.
   */
  private async purchasesOf(
    db: DbExecutor,
    userId: string,
    orderIds: readonly string[],
  ): Promise<Map<string, Purchase>> {
    const ids = [...new Set(orderIds)];
    if (ids.length === 0) return new Map();
    const rows = await db
      .select({ id: orders.id, paidAt: orders.paidAt, createdAt: orders.createdAt, totalAmount: orders.totalAmount })
      .from(orders)
      .where(and(eq(orders.userId, userId), inArray(orders.id, ids)));
    return new Map(
      rows.map((row) => [
        row.id,
        { purchasedAt: (row.paidAt ?? row.createdAt).toISOString(), free: row.totalAmount === 0 },
      ]),
    );
  }

  /** Nhóm "Đơn đang chờ" lúc `now` (đồng hồ DB của transaction `db`). */
  private async pendingOrders(db: DbExecutor, userId: string, now: Date): Promise<MyPendingOrder[]> {
    const rows = await db
      .select({
        id: orders.id,
        code: orders.code,
        status: orders.status,
        eventId: orders.eventId,
        organizationId: orders.organizationId,
        totalAmount: orders.totalAmount,
        expiresAt: orders.expiresAt,
      })
      .from(orders)
      .where(
        and(
          eq(orders.userId, userId),
          or(
            inArray(orders.status, OPEN_STATUSES),
            and(
              eq(orders.status, OrderStatus.EXPIRED),
              gt(sql`${orders.expiresAt} + make_interval(mins => ${EXPIRED_ORDER_VISIBLE_MINUTES})`, sql`now()`),
            ),
          ),
        ),
      )
      .orderBy(desc(orders.createdAt), desc(orders.id));
    const events = await ticketEventsByIds(db, rows.map((row) => row.eventId));
    const open = rows.filter((row) => {
      const event = events.get(row.eventId);
      return event !== undefined && !event.ended;
    });
    if (open.length === 0) return [];

    const lines = await db
      .select({ orderId: orderItems.orderId, name: orderItems.ticketTypeName, quantity: orderItems.quantity })
      .from(orderItems)
      .where(
        inArray(
          orderItems.orderId,
          open.map((row) => row.id),
        ),
      )
      .orderBy(asc(orderItems.orderId), asc(orderItems.ticketTypeId));
    const linesOf = new Map<string, { name: string; quantity: number }[]>();
    for (const { orderId, ...line } of lines) linesOf.set(orderId, [...(linesOf.get(orderId) ?? []), line]);

    const organizers = new Map<string, BuyerOrderOrganizer>();
    for (const organizationId of new Set(open.map((row) => row.organizationId))) {
      const organizer = await organizerContactOf(db, { organizationId });
      if (!organizer) throw new Error('Không đọc được BTC của Đơn');
      organizers.set(organizationId, organizer);
    }

    return open.map((row) => {
      const event = events.get(row.eventId)!;
      return {
        code: row.code,
        buyerStatus: buyerStatusOf(
          { status: row.status, expiresAt: row.expiresAt, eventCancelled: event.status === EventStatus.CANCELLED },
          now,
        ),
        event: { ...eventOf(event), ended: event.ended },
        items: linesOf.get(row.id) ?? [],
        totalAmount: row.totalAmount,
        expiresAt: row.expiresAt.toISOString(),
        organizer: organizers.get(row.organizationId)!,
      };
    });
  }
}
