'use client';

import { displayBuyerPhone, formatVnd, type EventOrderRow } from '@tickee/contracts';

import { StatusBadge } from '@/components/tickee/status-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { orderItemsLabel, orderTimeLines } from '@/lib/reporting/orders';
import { orderStatusBadge, reviewItemLine } from '@/lib/reporting/overview';

/*
 * Danh sách Đơn của tab Đơn (tách từ `orders-tab.tsx`, E6-5): bảng từ `md`, danh sách thẻ dưới `md`, khung chờ tải; và
 * kiểu `OpenOrder` dùng chung với `orders-results.tsx`.
 */

/** Mở `Sheet` của một Đơn; `opener` nhận lại focus khi `Sheet` đóng. */
export type OpenOrder = (order: EventOrderRow, opener: HTMLElement | null) => void;

/** Người mua: tên, email, SĐT dạng hiển thị 4-3-3 như CSV và Sheet (`displayBuyerPhone`, "0912 345 678"). */
function BuyerLines({ order }: { order: EventOrderRow }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-label wrap-break-word">{order.buyerName}</span>
      <span className="text-body-sm break-all text-muted-foreground">{order.buyerEmail}</span>
      <span className="text-body-sm text-muted-foreground tabular-nums">{displayBuyerPhone(order.buyerPhone)}</span>
    </span>
  );
}

/** Badge trạng thái kèm dòng loại Cần xử lý khi Đơn còn mục `open` (mọi trạng thái Đơn). */
function OrderStatusLines({ order }: { order: EventOrderRow }) {
  const badge = orderStatusBadge(order.status);
  const line = reviewItemLine(order);
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      {line ? (
        <span data-slot="review-line" className="text-caption whitespace-normal text-warning-text">
          {line}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Từ `md`: bảng Mã Đơn · Người mua · Vé · Số tiền · Trạng thái · Thời gian. Chỉ nút Mã Đơn mở `Sheet` (hàng không bấm được,
 * nên bôi đen email hay SĐT để chép không mở `Sheet`).
 */
export function OrdersTable({ orders, now, onOpen }: { orders: EventOrderRow[]; now: number; onOpen: OpenOrder }) {
  return (
    <div className="hidden md:block" data-slot="event-orders-table">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Mã Đơn</TableHead>
            <TableHead>Người mua</TableHead>
            <TableHead>Vé</TableHead>
            <TableHead className="text-right">Số tiền</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead>Thời gian</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <TableRow key={order.code} data-slot="event-order-row" className="hover:bg-transparent">
              <TableCell className="align-top">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  data-slot="event-order-open"
                  data-order-code={order.code}
                  onClick={(event) => onOpen(order, event.currentTarget)}
                  className="cursor-pointer text-left font-mono text-code-sm underline-offset-4 hover:underline"
                >
                  {order.code}
                </button>
              </TableCell>
              <TableCell className="max-w-64 align-top whitespace-normal">
                <BuyerLines order={order} />
              </TableCell>
              <TableCell className="align-top whitespace-normal">{orderItemsLabel(order.items)}</TableCell>
              <TableCell className="text-right align-top tabular-nums">{formatVnd(order.totalAmount)}</TableCell>
              <TableCell className="align-top">
                <OrderStatusLines order={order} />
              </TableCell>
              <TableCell className="align-top text-muted-foreground tabular-nums">
                {orderTimeLines(order, now).map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Dưới `md`: danh sách thẻ (khuôn của `recent-orders-block`); mỗi thẻ là một nút mở `Sheet`. */
export function OrdersList({ orders, now, onOpen }: { orders: EventOrderRow[]; now: number; onOpen: OpenOrder }) {
  return (
    <ul className="flex flex-col divide-y divide-border md:hidden" data-slot="event-orders-list">
      {orders.map((order) => {
        const line = reviewItemLine(order);
        const badge = orderStatusBadge(order.status);
        return (
          <li key={order.code}>
            <button
              type="button"
              aria-haspopup="dialog"
              data-slot="event-order-card"
              data-order-code={order.code}
              onClick={(event) => onOpen(order, event.currentTarget)}
              className="flex w-full cursor-pointer items-start justify-between gap-stack py-stack text-left"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-label wrap-break-word">{order.buyerName}</span>
                <span className="text-body-sm wrap-break-word text-muted-foreground tabular-nums">
                  <span className="font-mono">{order.code}</span> · {orderItemsLabel(order.items)}
                </span>
                <span className="text-body-sm break-all text-muted-foreground">{order.buyerEmail}</span>
                <span className="text-body-sm text-muted-foreground tabular-nums">
                  {displayBuyerPhone(order.buyerPhone)} · {orderTimeLines(order, now).join(' · ')}
                </span>
                {line ? (
                  <span data-slot="review-line" className="text-caption text-warning-text">
                    {line}
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-label tabular-nums">{formatVnd(order.totalAmount)}</span>
                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function OrdersSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="event-orders-skeleton" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải danh sách Đơn</span>
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
    </div>
  );
}
