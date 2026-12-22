'use client';

import type { ReviewQueueItem } from '@tickee/contracts';
import { Fragment } from 'react';

import { StatusBadge } from '@/components/tickee/status-badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { amountSegments, EMPTY_VALUE, reviewTypeBadge, UNMATCHED_ORDER_LABEL } from '@/lib/reporting/review-queue';

import type { OpenItem } from './review-queue-shared';

/** "nhận 250.000đ / Đơn 300.000đ": phần chênh tô `danger-text` (chỉ khi hai số đều có và khác nhau). */
function AmountLine({ received, total }: { received: number | null; total: number | null }) {
  const segments = amountSegments(received, total);
  if (segments.length === 0) return <span>{EMPTY_VALUE}</span>;
  return (
    <span data-slot="review-amount" className="tabular-nums">
      {segments.map((segment, i) =>
        segment.danger ? (
          <span key={i} data-slot="review-amount-diff" className="text-danger-text">
            {segment.text}
          </span>
        ) : (
          <Fragment key={i}>{segment.text}</Fragment>
        ),
      )}
    </span>
  );
}

function TypeBadge({ type }: { type: ReviewQueueItem['type'] }) {
  const badge = reviewTypeBadge(type);
  return <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>;
}

/** Từ `md`: bảng Loại · Mã Đơn · Người mua · Số tiền · Sự kiện. Mã Đơn là nút mở `Sheet`; bấm cả hàng cũng mở. */
export function ReviewTable({ items, onOpen }: { items: ReviewQueueItem[]; onOpen: OpenItem }) {
  return (
    <div className="hidden md:block" data-slot="review-queue-table">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Loại</TableHead>
            <TableHead>Mã Đơn</TableHead>
            <TableHead>Người mua</TableHead>
            <TableHead>Số tiền</TableHead>
            <TableHead>Sự kiện</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow
              key={item.id}
              data-slot="needs-action-row"
              className="cursor-pointer"
              onClick={(event) => {
                // Bôi đen chữ (vd. để chép mã Đơn) không mở `Sheet`.
                if (window.getSelection()?.toString()) return;
                onOpen(item, event.currentTarget.querySelector('button'));
              }}
            >
              <TableCell className="align-top">
                <TypeBadge type={item.type} />
              </TableCell>
              <TableCell className="align-top">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  data-slot="needs-action-open"
                  data-review-item-id={item.id}
                  className={
                    item.order
                      ? 'cursor-pointer text-left font-mono text-code-sm underline-offset-4 hover:underline'
                      : 'cursor-pointer text-left underline-offset-4 hover:underline'
                  }
                >
                  {item.order?.code ?? UNMATCHED_ORDER_LABEL}
                </button>
              </TableCell>
              <TableCell className="align-top text-label whitespace-normal wrap-break-word">
                {item.order?.buyerName ?? EMPTY_VALUE}
              </TableCell>
              <TableCell className="align-top whitespace-normal">
                <AmountLine received={item.receivedAmount} total={item.order?.totalAmount ?? null} />
              </TableCell>
              <TableCell className="align-top whitespace-normal wrap-break-word">{item.event?.name ?? EMPTY_VALUE}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Dưới `md`: danh sách thẻ; mỗi thẻ là một nút mở `Sheet`. */
export function ReviewList({ items, onOpen }: { items: ReviewQueueItem[]; onOpen: OpenItem }) {
  return (
    <ul className="flex flex-col divide-y divide-border md:hidden" data-slot="review-queue-list">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            aria-haspopup="dialog"
            data-slot="needs-action-row"
            data-review-item-id={item.id}
            onClick={(event) => onOpen(item, event.currentTarget)}
            className="flex w-full cursor-pointer flex-col items-start gap-1 py-stack text-left"
          >
            <TypeBadge type={item.type} />
            <span className="text-label wrap-break-word">{item.order?.buyerName ?? EMPTY_VALUE}</span>
            <span className="max-w-full text-body-sm wrap-break-word text-muted-foreground">
              {item.order ? <span className="font-mono">{item.order.code}</span> : UNMATCHED_ORDER_LABEL} ·{' '}
              {item.event?.name ?? EMPTY_VALUE}
            </span>
            <span className="text-body-sm">
              <AmountLine received={item.receivedAmount} total={item.order?.totalAmount ?? null} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function QueueSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="review-queue-skeleton" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải hàng Cần xử lý</span>
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
      <Skeleton className="h-20" />
    </div>
  );
}
