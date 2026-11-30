'use client';

import { useQuery } from '@tanstack/react-query';
import { formatEventDateTime, formatVnd, type EventDetail, type TicketTypeDetail } from '@tickee/contracts';
import { Ticket } from 'lucide-react';
import { useId, useState } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { fetchTicketTypes, ticketTypesQueryKey } from '@/lib/event/api';
import { readOnlyReasonOf } from '@/lib/event/lock';

import { OrderLimitField } from './order-limit-field';
import { DeleteDialog, TicketTypeForm } from './ticket-type-dialogs';

/*
 * Trình sửa Hạng vé (Story 2.8) dùng chung cho wizard bước 2 và tab "Hạng vé": danh sách Hạng vé (tên, giá, số suất,
 * giờ bán), "Thêm Hạng vé" / "Sửa" mở `Dialog` chứa form, "Xóa" mở `Dialog` xác nhận nêu hậu quả. Ô "Giới hạn Vé/Đơn"
 * đặt cạnh danh sách. Lỗi 409 về số suất (dưới đã bán + đang giữ chỗ, trần suất miễn phí) hiện tại ô số suất. Lỗi 409 khác
 * (BTC chưa đủ điều kiện bán Vé có phí, xóa Hạng vé cuối của Sự kiện đã mở bán) hiện câu của server. Giờ bán luôn hiểu
 * theo giờ Việt Nam (+07:00).
 *
 * E4-10 F3 (Story 7.1-b): form Thêm/Sửa và `Dialog` Xóa ở `ticket-type-dialogs.tsx`, ô "Giới hạn Vé/Đơn" ở
 * `order-limit-field.tsx`.
 */

// ---------------------------------------------------------------------------------------------------------------
// Danh sách
// ---------------------------------------------------------------------------------------------------------------

function saleWindowText(t: TicketTypeDetail): string {
  const start = t.saleStartsAt ? `từ ${formatEventDateTime(t.saleStartsAt)}` : 'từ khi mở bán';
  const end = t.saleEndsAt ? `đến ${formatEventDateTime(t.saleEndsAt)}` : 'đến khi Sự kiện kết thúc';
  return `Bán ${start} ${end}`;
}

/** Một hàng Hạng vé; `actions` = `false` (Sự kiện không sửa được) thì không có "Sửa", "Xóa". */
function TicketTypeRow({
  ticketType: t,
  actions,
  onEdit,
  onDelete,
}: {
  ticketType: TicketTypeDetail;
  actions: boolean;
  onEdit: (t: TicketTypeDetail) => void;
  onDelete: (t: TicketTypeDetail) => void;
}) {
  const committed = t.sold + t.held;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3" data-slot="ticket-type-row">
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
        <span className="text-body font-semibold wrap-break-word">{t.name}</span>
        <span className="text-body tabular-nums">
          <span data-slot="ticket-type-price">{t.price === 0 ? 'Miễn phí' : formatVnd(t.price)}</span>
          {' · '}
          <span data-slot="ticket-type-capacity">{t.capacity.toLocaleString('vi-VN')} suất</span>
        </span>
        <span className="text-meta text-muted-foreground tabular-nums">{saleWindowText(t)}</span>
        {committed > 0 ? (
          <span className="text-meta text-muted-foreground tabular-nums">
            Đã bán {t.sold} · Đang giữ chỗ {t.held}
          </span>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="secondary" size="sm" aria-label={`Sửa ${t.name}`} onClick={() => onEdit(t)}>
            Sửa
          </Button>
          <Button type="button" variant="secondary" size="sm" aria-label={`Xóa ${t.name}`} onClick={() => onDelete(t)}>
            Xóa
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

type Editing = { kind: 'new' } | { kind: 'edit'; ticketType: TicketTypeDetail } | null;

/**
 * Trình sửa Hạng vé của một Sự kiện, kèm ô "Giới hạn Vé/Đơn". Sự kiện không sửa được (`readOnlyReasonOf`: đã hủy, Story
 * 7.1; Sự kiện hoặc BTC bị khóa, Story 7.4-b), ở tab "Hạng vé" lẫn wizard bước 2: banner nêu lý do, không có "Thêm Hạng
 * vé", "Sửa", "Xóa"; ô giới hạn và nút "Lưu" của nó bị tắt. `Dialog` đang mở lúc Sự kiện thành chỉ đọc (409
 * `EVENT_CANCELLED`/`EVENT_LOCKED`/`ORGANIZATION_LOCKED` trên trang cũ) vẫn mở, giữ banner lỗi câu của api.
 */
export function TicketTypesEditor({ orgId, event }: { orgId: string; event: EventDetail }) {
  const readOnlyReason = readOnlyReasonOf(event, 'ticket-types');
  const readOnly = readOnlyReason !== null;
  const titleId = useId();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<TicketTypeDetail | null>(null);
  const list = useQuery({
    queryKey: ticketTypesQueryKey(orgId, event.id),
    queryFn: ({ signal }) => fetchTicketTypes(orgId, event.id, signal),
  });

  let body;
  if (list.data) {
    body =
      list.data.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="Chưa có Hạng vé nào."
          description={readOnly ? undefined : 'Thêm Hạng vé với giá và số suất để bán vé.'}
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {list.data.map((t) => (
            <TicketTypeRow
              key={t.id}
              ticketType={t}
              actions={!readOnly}
              onEdit={(ticketType) => setEditing({ kind: 'edit', ticketType })}
              onDelete={setDeleting}
            />
          ))}
        </ul>
      );
  } else if (list.isError && !handledElsewhere(list.error)) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được Hạng vé"
        description={messageOf(list.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void list.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <ListSkeleton />;
  }

  // Giữ nội dung form trong lúc `Dialog` đóng (hiệu ứng thoát); mở lại thì form mount mới.
  const [shownEditing, setShownEditing] = useState<Editing>(editing);
  if (editing && editing !== shownEditing) setShownEditing(editing);
  const closeForm = () => setEditing(null);
  const formTarget = shownEditing?.kind === 'edit' ? shownEditing.ticketType : null;

  return (
    <div
      className="grid min-w-0 items-start gap-section lg:grid-cols-[minmax(0,1fr)_18rem]"
      data-slot="ticket-types-editor"
      data-read-only={readOnly ? 'true' : undefined}
    >
      {readOnlyReason ? <StatusBanner tone="neutral" title={readOnlyReason} className="lg:col-span-2" /> : null}
      <section
        aria-labelledby={titleId}
        className="flex min-w-0 flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-stack">
          <h2 id={titleId} className="text-title">
            Hạng vé
          </h2>
          {readOnly ? null : (
            <Button
              id={`${titleId}-add`}
              type="button"
              variant="primary-on-light"
              size="sm"
              onClick={() => setEditing({ kind: 'new' })}
            >
              Thêm Hạng vé
            </Button>
          )}
        </div>
        {body}
      </section>

      <OrderLimitField orgId={orgId} event={event} />

      <Dialog open={editing !== null} onOpenChange={(open) => !open && closeForm()}>
        <DialogContent>
          {shownEditing ? (
            <TicketTypeForm
              key={formTarget?.id ?? 'new'}
              orgId={orgId}
              eventId={event.id}
              target={formTarget}
              onDone={closeForm}
              onCancel={closeForm}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <DeleteDialog
        orgId={orgId}
        eventId={event.id}
        target={deleting}
        returnFocusId={`${titleId}-add`}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
