'use client';

import type { MyTicketsView } from '@tickee/contracts';
import { History, Ticket } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { OrderCard } from '@/components/tickee/order-card';
import { StatusBanner } from '@/components/tickee/status-banner';
import { TicketEventCard } from '@/components/tickee/ticket-event-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { messageOf } from '@/lib/api/message-of';
import { useLiveResource } from '@/lib/realtime/use-live-resource';
import { fetchMyTickets, myTicketsQueryKey } from '@/lib/tickets/api';
import { defaultTabOf, groupByEvent, isMyTicketsTab, MY_TICKETS_TABS, type MyTicketsTab } from '@/lib/tickets/group';
import { myTicketsLivePath, myTicketsPollInterval } from '@/lib/tickets/live';
import { cn } from '@/lib/utils';

/**
 * Tải lần đầu: `Skeleton` gồm 2 thẻ (EXPERIENCE › Vé của tôi & Chi tiết Vé), cao gần bằng thẻ Sự kiện một khối Đơn để
 * trang không nhảy khi tải xong.
 */
function MyTicketsSkeleton() {
  return (
    <div role="status" aria-busy="true" data-slot="my-tickets-skeleton" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải Vé của bạn</span>
      <Skeleton className="h-56" />
      <Skeleton className="h-56" />
    </div>
  );
}

/**
 * Một khu của tab: tiêu đề `h2` + danh sách. `hideHeading`: khu duy nhất của tab thì tiêu đề chỉ cho trình đọc màn hình
 * (tên tab đã nói đủ), thẻ bên trong (`h3`) vẫn đúng cấp. Khu rỗng thì nơi gọi không render.
 */
function Section({
  slot,
  title,
  hideHeading = false,
  children,
}: {
  slot: string;
  title: string;
  hideHeading?: boolean;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} data-slot={slot} className="flex flex-col gap-stack">
      <h2 id={headingId} className={cn('text-title', hideHeading && 'sr-only')}>
        {title}
      </h2>
      <ul className="flex flex-col gap-stack">{children}</ul>
    </section>
  );
}

type TabsBodyProps = { view: MyTicketsView; receivedAt: number };

/**
 * Hai tab "Sắp diễn ra" / "Đã kết thúc". URL là nguồn của tab đang mở (`?tab=`, mẫu `event-tabs.tsx`): `?tab` vắng hoặc
 * lạ → tab mặc định theo dữ liệu lúc mở (`defaultTabOf`: chỉ có lịch sử thì "Đã kết thúc"). Bấm tab → thay URL bằng
 * `history.replaceState` (không tải lại trang; tab mặc định không ghi `?tab`), nên mở Chi tiết Vé rồi Back quay về đúng
 * tab. "Sắp diễn ra": "Đơn đang chờ" (có đếm ngược Giữ chỗ, cần làm ngay) đứng trên khu Vé; "Đã kết thúc": lịch sử.
 */
function MyTicketsTabs({ view, receivedAt }: TabsBodyProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  // Chốt lúc mount: dữ liệu tải lại (Đơn mới, Vé sang lịch sử) không tự đổi tab đang mở.
  const [fallback] = useState(() => defaultTabOf(view));
  const tab: MyTicketsTab = isMyTicketsTab(tabParam) ? tabParam : fallback;

  const select = (value: string) => {
    if (!isMyTicketsTab(value) || value === tab) return;
    window.history.replaceState(null, '', value === fallback ? pathname : `${pathname}?tab=${value}`);
  };

  const { active, pending, history, serverNow } = view;
  return (
    <Tabs value={tab} onValueChange={select} className="min-w-0 gap-section">
      <TabsList aria-label="Vé theo thời gian Sự kiện" className="w-full">
        {MY_TICKETS_TABS.map((t) => (
          <TabsTrigger key={t.key} value={t.key}>
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="upcoming" className="flex flex-col gap-section">
        {pending.length + active.length === 0 ? (
          <EmptyState icon={Ticket} title="Không có vé sắp diễn ra." />
        ) : null}
        {pending.length > 0 ? (
          <Section slot="my-tickets-pending" title="Đơn đang chờ">
            {pending.map((order) => (
              <li key={order.code}>
                <OrderCard order={order} serverNow={serverNow} receivedAt={receivedAt} />
              </li>
            ))}
          </Section>
        ) : null}
        {active.length > 0 ? (
          <Section slot="my-tickets-active" title="Vé còn hiệu lực" hideHeading={pending.length === 0}>
            {groupByEvent(active).map((group) => (
              <li key={group.eventId}>
                <TicketEventCard variant="upcoming" group={group} serverNow={serverNow} />
              </li>
            ))}
          </Section>
        ) : null}
      </TabsContent>
      <TabsContent value="ended" className="flex flex-col gap-section">
        {history.length > 0 ? (
          <Section slot="my-tickets-history" title="Lịch sử" hideHeading>
            {groupByEvent(history).map((group) => (
              <li key={group.eventId}>
                <TicketEventCard variant="history" group={group} />
              </li>
            ))}
          </Section>
        ) : (
          <EmptyState icon={History} title="Chưa có Sự kiện nào kết thúc." />
        )}
      </TabsContent>
    </Tabs>
  );
}

/**
 * "Vé của tôi" (Story 3.9, FR-22, FR-24; hai tab: spec Vé của tôi: ngày mua và giao diện; thẻ theo Sự kiện: spec Vé của
 * tôi: thẻ theo Sự kiện, ô lịch là ngày mua): một nơi gom mọi Vé và Đơn đang chờ của chính Người mua. Mỗi Sự kiện một thẻ
 * (tên, chip, dòng giờ gọn, địa điểm, "N Vé · M Đơn"), bên trong mỗi Đơn một khối (ô lịch ngày mua, "Mua lúc HH:mm · Mã
 * Đơn", các dòng Vé mở Chi tiết Vé); `order-card` không bao giờ có QR. Không có gì → `empty-state` không nút, không tab.
 * Tự cập nhật qua `useLiveResource` + `GET /v1/me/tickets/live` (Đơn được trả → thẻ Đơn chờ rời, thẻ Vé hiện mà không cần
 * tải lại); stream mở lại khi tập mã Đơn trong danh sách đổi; không có SSE thì polling 2 giây khi có Đơn chờ tiền.
 */
export function MyTickets() {
  const { query } = useLiveResource({
    queryKey: myTicketsQueryKey,
    queryFn: (signal) => fetchMyTickets(signal),
    livePath: myTicketsLivePath,
    pollInterval: myTicketsPollInterval,
  });

  let body: ReactNode;
  if (query.isError && !query.data) {
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được Vé của bạn"
        description={messageOf(query.error)}
        action={
          <Button type="button" variant="link" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else if (!query.data) {
    body = <MyTicketsSkeleton />;
  } else {
    const { active, pending, history } = query.data;
    body =
      active.length + pending.length + history.length === 0 ? (
        <EmptyState icon={Ticket} title="Bạn chưa có vé nào." description="Vé bạn mua sẽ hiện ở đây." />
      ) : (
        <MyTicketsTabs view={query.data} receivedAt={query.dataUpdatedAt} />
      );
  }

  return (
    <div data-slot="my-tickets" className="flex flex-col gap-section pt-2">
      <h1 className="text-headline">Vé của tôi</h1>
      {body}
    </div>
  );
}
