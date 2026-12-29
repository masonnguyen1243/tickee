'use client';

import { useQuery } from '@tanstack/react-query';
import { TicketX } from 'lucide-react';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { TicketCard } from '@/components/tickee/ticket-card';
import { fetchSharedTicket, sharedTicketQueryKey } from '@/lib/order/api';
import { sharedTicketTokenFromHash } from '@/lib/order/shared-ticket';
import { useScreenWakeLock } from '@/lib/tickets/wake-lock';

/** Token trong `#` của URL, đọc sau khi hydrate và theo dõi `hashchange`. `undefined`: chưa đọc; `null`: thiếu/sai dạng. */
function useHashToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setToken(sharedTicketTokenFromHash(window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return token;
}

/**
 * Skeleton theo hình `ticket-card` (DESIGN.md › skeleton: khối `sunken`, cùng bo góc với phần tử thật): pill chỗ badge
 * trạng thái trên thẻ, vỏ `card` bo `2xl` hairline, khối cuống bo hai góc trên, vùng QR có dòng nhãn rồi khối tấm QR
 * 228px. Giữ chỗ cho badge và nhãn để thẻ và tấm QR không nhảy xuống khi có dữ liệu.
 */
function Loading() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-stack pt-2">
      <span className="sr-only">Đang tải Vé</span>
      <div aria-hidden="true" className="h-6 w-24 animate-pulse rounded-full bg-muted" />
      <div aria-hidden="true" data-slot="skeleton" className="rounded-2xl bg-card shadow-card">
        <div className="h-44 animate-pulse rounded-t-2xl bg-muted" />
        <div className="flex flex-col items-center gap-stack px-5 pt-5.5 pb-5">
          <div className="h-5 w-52 animate-pulse rounded-full bg-muted" />
          <div className="size-57 animate-pulse rounded-lg bg-muted" />
        </div>
      </div>
    </div>
  );
}

/**
 * Vé được chia sẻ (Story 3.8): đọc `#token`, gọi `GET /v1/shared-tickets/:token` không kèm cookie, hiện `ticket-card`
 * không có dòng Người mua (QR, Sự kiện, Hạng vé, "Vé k/N", địa điểm; badge trạng thái ngay trên thẻ; đã check-in →
 * cuống nhạt màu, QR mờ + tem "Đã check-in").
 * Thiếu token, token sai dạng, `404` hay lỗi bất kỳ → cùng một `empty-state`, không nút (không lộ lý do). Đang hiện Vé
 * thì giữ màn hình không tối (Story 5.3: người nhận link thường là người đưa QR ở cổng), như Chi tiết Vé.
 */
export function SharedTicket() {
  const token = useHashToken();
  const ticket = useQuery({
    queryKey: sharedTicketQueryKey(token ?? ''),
    queryFn: ({ signal }) => fetchSharedTicket(token!, signal),
    enabled: Boolean(token),
  });
  useScreenWakeLock(Boolean(ticket.data));

  if (token === undefined || (token !== null && ticket.isPending)) return <Loading />;
  if (token === null || !ticket.data) {
    return (
      <EmptyState
        icon={TicketX}
        title="Không tìm thấy Vé"
        description="Link không đúng hoặc không còn hiệu lực."
      />
    );
  }
  const view = ticket.data;
  return (
    <div data-slot="shared-ticket" className="flex flex-col gap-stack pt-2">
      <h1 className="sr-only">
        Vé {view.seq}/{view.count} · {view.eventName}
      </h1>
      <TicketCard
        eventName={view.eventName}
        ticketTypeName={view.ticketTypeName}
        seq={view.seq}
        count={view.count}
        startsAt={view.eventStartsAt}
        venue={view.venue}
        status={view.status}
        qr={view.qr}
      />
    </div>
  );
}
