'use client';

import { formatVnd, formatVnDateTime, ReviewItemType, type ReviewItemDetail } from '@tickee/contracts';
import { useId, type ReactNode } from 'react';

import { StatusBadge } from '@/components/tickee/status-badge';
import { orderStatusBadge, ticketCountLabel } from '@/lib/reporting/overview';
import {
  EMPTY_VALUE,
  paymentMethodLabel,
  reviewLogLabel,
  reviewLogNote,
  reviewReasonLine,
  UNMATCHED_ORDER_LABEL,
} from '@/lib/reporting/review-queue';

/** Một dòng "nhãn — giá trị" của `Sheet`. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right wrap-break-word">{children}</dd>
    </div>
  );
}

function SheetSection({ title, slot, children }: { title: string; slot: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-slot={slot} className="flex flex-col gap-2">
      <h3 id={id} className="text-label font-bold">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Ba phần của `Sheet`: Giao dịch, Đơn liên quan, Nhật ký (dữ liệu sẵn có và dòng thao tác kèm người làm, Story 4.4). */
export function ItemDetail({ detail }: { detail: ReviewItemDetail }) {
  const { transaction, order } = detail;
  const orderBadge = order ? orderStatusBadge(order.status) : null;
  return (
    <div className="flex flex-col gap-section text-label">
      {detail.reason ? (
        <p data-slot="review-reason" className="text-body">
          {reviewReasonLine(detail.reason)}
        </p>
      ) : null}
      <SheetSection title="Giao dịch" slot="review-transaction">
        <dl className="flex flex-col gap-1.5">
          <Field label="Số tiền nhận">
            <span className="tabular-nums">
              {transaction.receivedAmount === null ? EMPTY_VALUE : formatVnd(transaction.receivedAmount)}
            </span>
          </Field>
          <Field label="Mã giao dịch">
            <span className="font-mono break-all">{transaction.transactionCode ?? EMPTY_VALUE}</span>
          </Field>
          <Field label="Thời điểm trả">
            <span className="tabular-nums">
              {transaction.paidAt === null ? EMPTY_VALUE : formatVnDateTime(transaction.paidAt)}
            </span>
          </Field>
          <Field label="Phương thức">{paymentMethodLabel(transaction.paymentMethod)}</Field>
          {detail.type === ReviewItemType.UNMATCHED ? (
            <Field label="Mã Đơn trong giao dịch">
              <span className="font-mono break-all">{transaction.providerOrderId ?? EMPTY_VALUE}</span>
            </Field>
          ) : null}
        </dl>
      </SheetSection>
      <SheetSection title="Đơn liên quan" slot="review-order">
        {order && orderBadge ? (
          <dl className="flex flex-col gap-1.5">
            <Field label="Mã Đơn">
              <span className="font-mono">{order.code}</span>
            </Field>
            <Field label="Trạng thái">
              <StatusBadge tone={orderBadge.tone}>{orderBadge.label}</StatusBadge>
            </Field>
            <Field label="Người mua">{order.buyerName}</Field>
            <Field label="Số Vé">
              <span className="tabular-nums">{ticketCountLabel(order.ticketCount)}</span>
            </Field>
            <Field label="Tổng tiền">
              <span className="tabular-nums">{formatVnd(order.totalAmount)}</span>
            </Field>
            <Field label="Lúc tạo">
              <span className="tabular-nums">{formatVnDateTime(order.createdAt)}</span>
            </Field>
            {detail.event ? <Field label="Sự kiện">{detail.event.name}</Field> : null}
          </dl>
        ) : (
          <p className="text-muted-foreground">{UNMATCHED_ORDER_LABEL}</p>
        )}
      </SheetSection>
      <SheetSection title="Nhật ký" slot="review-log">
        <ol className="flex flex-col gap-1.5">
          {detail.log.map((entry, i) => {
            const note = reviewLogNote(entry);
            return (
              <li key={i} data-slot="review-log-entry" className="flex min-w-0 flex-wrap gap-x-3">
                <time dateTime={entry.at} className="text-muted-foreground tabular-nums">
                  {formatVnDateTime(entry.at)}
                </time>
                <span className="min-w-0 wrap-break-word">{reviewLogLabel(entry, detail.type)}</span>
                {note ? (
                  <span data-slot="review-log-note" className="w-full min-w-0 text-body-sm wrap-break-word text-muted-foreground">
                    {note}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </SheetSection>
    </div>
  );
}
