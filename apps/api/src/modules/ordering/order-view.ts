import {
  BuyerOrderStatus,
  EventStatus,
  OrderStatus,
  toEventIso,
  type BuyerOrderPayment,
  type BuyerOrderView,
} from '@tickee/contracts';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../platform/db/index.js';
import { eventOpenForTickets, eventPayoutAccountIdOf, saleEventById } from '../event/index.js';
import { organizerContactOf, payoutRecipientOf } from '../organizer/index.js';
import type { TicketsService } from '../ticketing/index.js';
import { buyerStatusOf } from './buyer-status.js';
import { NO_REFUND_STATE, refundStateOf } from './refund-rule.js';
import type { OrderReviewItemReader } from './review-items-port.js';
import { orderAnswers, orderItems, orders } from './schema.js';

/*
 * Read model `BuyerOrderView` của Trang Đơn: hàm thường (không phải provider Nest) nhận `db` của người gọi (ngoài
 * transaction hay trong `tx`), `TicketsService` để đọc Vé và cổng mục Cần xử lý của `payment` (`moneyReceived`, Story
 * 7.1). Người gọi: `OrdersService` (tạo Đơn, tra Đơn, thử lại link).
 */

type OrderRow = typeof orders.$inferSelect;

/**
 * Đơn + bản chụp + Sự kiện (tên, slug, giờ bắt đầu hiện tại, đã hủy chưa, đã kết thúc chưa theo đồng hồ DB) + BTC →
 * `BuyerOrderView`, kèm `serverNow`. `buyerStatus` theo bảng của `buyerStatusOf` tại `serverNow`; Vé (theo `seq`, kèm
 * Mã QR vé và token link chia sẻ) chỉ khi `buyerStatus = paid` và Sự kiện chưa kết thúc, và chỉ ở lần đọc đầu tiên của
 * Đơn (`claimTicketsShown`; các lần sau `tickets` rỗng, `ticketsShown` là `true`): Vé chỉ đọc sau khi đọc xong
 * Sự kiện (cùng đợt với các truy vấn khác), Sự kiện không còn dùng được cho Vé (`eventOpenForTickets`: đã hủy hay đã quá
 * `effective_end_at`, FR-24, AD-14) thì không đọc Vé, không ký gì. Đơn có phí kèm phần thanh toán (`paymentOf`, đọc
 * sau Sự kiện: Sự kiện đã kết thúc thì không trả checkout URL); `organizer` là tên và kênh liên hệ BTC hiện tại.
 * `moneyReceived`: `paid_amount` > 0, hoặc Đơn có mục Cần xử lý (chỉ hỏi cổng khi `paid_amount` chưa đủ trả lời).
 * `refundPending`, `refundRecorded` (Story 7.2): `refundStateOf` khi Sự kiện đã hủy, còn lại cả hai `false`.
 * `cancelledByPlatform` (Story 7.5): Quản trị Tingee đã hủy Sự kiện; chỉ `true` khi Sự kiện đã hủy.
 */
export async function buyerOrderView(
  db: DbExecutor,
  tickets: TicketsService,
  reviewItems: OrderReviewItemReader,
  row: OrderRow,
): Promise<BuyerOrderView> {
  const eventRead = saleEventById(db, row.eventId);
  const [items, answers, event, ownTickets, payment, organizer, moneyReceived] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, row.id))
      .orderBy(asc(orderItems.ticketTypeId)),
    db
      .select()
      .from(orderAnswers)
      .where(eq(orderAnswers.orderId, row.id))
      .orderBy(asc(orderAnswers.position)),
    eventRead,
    eventRead.then((saleEvent) => {
      // Sự kiện đã hủy hay đã kết thúc (đồng hồ DB): không đọc Vé, không ký Mã QR vé, không tính token chia sẻ.
      const withTickets = row.status === OrderStatus.PAID && eventOpenForTickets(saleEvent);
      return withTickets ? tickets.ticketsOfOrder(db, row.id) : [];
    }),
    eventRead.then((saleEvent) => paymentOf(row, db, saleEvent.ended)),
    organizerContactOf(db, { organizationId: row.organizationId }),
    (row.paidAmount ?? 0) > 0 || reviewItems.ordersWithReviewItems(db, [row.id]).then((ids) => ids.has(row.id)),
  ]);
  if (!organizer) throw new Error('Không đọc được BTC của Đơn');
  const eventCancelled = event.status === EventStatus.CANCELLED;
  const refund = eventCancelled ? await refundStateOf(db, reviewItems, row) : NO_REFUND_STATE;
  const now = new Date();
  const buyerStatus = buyerStatusOf({ status: row.status, expiresAt: row.expiresAt, eventCancelled }, now);
  // Vé chỉ trả khi `buyerStatus = paid`, và chỉ một lần cho mỗi Đơn.
  const shownNow =
    buyerStatus === BuyerOrderStatus.PAID && ownTickets.length > 0 && (await claimTicketsShown(db, row.id));
  return {
    code: row.code,
    buyerStatus,
    event: { slug: event.slug, name: event.name, startsAt: toEventIso(event.startsAt), ended: event.ended },
    items: items.map((i) => ({
      ticketTypeId: i.ticketTypeId,
      name: i.ticketTypeName,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      amount: i.unitPrice * i.quantity,
    })),
    totalAmount: row.totalAmount,
    buyer: {
      name: row.buyerName,
      phone: row.buyerPhone,
      email: row.buyerEmail,
      gender: row.buyerGender,
      age: row.buyerAge,
    },
    accessToken: row.accessToken,
    answers: answers.map((a) => ({ questionId: a.questionId, label: a.label, answer: a.answer })),
    refundPolicy: row.refundPolicy,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    serverNow: now.toISOString(),
    payment,
    tickets: shownNow ? ownTickets : [],
    ticketsShown: row.status === OrderStatus.PAID && !shownNow && (row.ticketsShownAt !== null || ownTickets.length > 0),
    organizer,
    moneyReceived,
    ...refund,
    cancelledByPlatform: eventCancelled && event.cancelledByPlatform,
  };
}

/**
 * Giành lượt hiện Vé duy nhất của Đơn: đặt `tickets_shown_at` nếu còn `NULL` (compare-and-set, không đổi `updated_at`:
 * đây không phải thay đổi của Đơn). `true` → response này được trả Vé; `false` → Vé đã được trả ở một lần đọc khác (kể
 * cả lần đọc song song vừa thắng).
 */
async function claimTicketsShown(db: DbExecutor, orderId: string): Promise<boolean> {
  const claimed = await db
    .update(orders)
    .set({ ticketsShownAt: sql`now()`, updatedAt: sql`${orders.updatedAt}` })
    .where(and(eq(orders.id, orderId), isNull(orders.ticketsShownAt)))
    .returning({ id: orders.id });
  return claimed.length > 0;
}

/**
 * Phần thanh toán của Đơn có phí (Đơn 0đ → `null`): checkout URL chỉ khi `pending`, đã có link và Sự kiện chưa kết thúc
 * (`eventEnded`, đồng hồ DB; E3-2: sau "Kết thúc" máy chủ thôi mời trả, link tự hết hạn); lý do lần tạo link gần nhất
 * thất bại; người nhận tiền theo tài khoản đã chụp (chưa chụp: tài khoản link sẽ dùng, theo Sự kiện rồi mặc định).
 */
async function paymentOf(row: OrderRow, db: DbExecutor, eventEnded: boolean): Promise<BuyerOrderPayment | null> {
  if (row.totalAmount === 0) return null;
  // Chưa chụp tài khoản: người nhận theo đúng quy tắc của link (tài khoản Sự kiện đã chọn nếu còn liên kết, không thì mặc định).
  const preferredAccountId = row.payoutAccountId === null ? await eventPayoutAccountIdOf(db, row.eventId) : null;
  const recipient = await payoutRecipientOf(db, {
    organizationId: row.organizationId,
    payoutAccountId: row.payoutAccountId,
    preferredAccountId,
  });
  if (!recipient) throw new Error('Không đọc được BTC của Đơn');
  return {
    checkoutUrl: row.status === OrderStatus.PENDING && !eventEnded ? row.paymentLink : null,
    linkError: row.paymentLinkError,
    recipient,
  };
}
