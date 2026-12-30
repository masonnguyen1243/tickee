'use client';

import { useQuery } from '@tanstack/react-query';
import {
  eventPath,
  formatVnd,
  OrganizationSection,
  organizationSectionPath,
  StatusNoticeCode,
  type EventSalesSummary,
  type EventSalesSummaryList,
  type EventSaleStatus,
  type EventSummary,
} from '@tickee/contracts';
import { CalendarClock, CalendarDays, ChevronDown, Copy, ExternalLink, MapPin, Plus } from 'lucide-react';
import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { ProgressBar } from '@/components/tickee/progress-bar';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { handledElsewhere } from '@/lib/api/handled-elsewhere';
import { messageOf } from '@/lib/api/message-of';
import { copyWithToast } from '@/lib/clipboard';
import { eventsQueryKey, fetchEvents } from '@/lib/event/api';
import { eventCardDate } from '@/lib/event/card-date';
import { eventCountdown } from '@/lib/event/countdown';
import { groupEvents, type EventGroup } from './su-kien/event-groups';
import { ORGANIZATION_LOCKED_REASON } from '@/lib/event/lock';
import { useEventSaleStatus } from '@/lib/event/sale-status';
import { eventSalesQueryKey, fetchEventSales, fetchStatusNotices, statusNoticesQueryKey } from '@/lib/reporting/api';
import { cn } from '@/lib/utils';

import { AssignedEventList } from '../assigned-events';

import { eventSaleBadge } from './su-kien/event-status';
import { useOrigin } from './su-kien/public-event-link';

/**
 * Ảnh bìa 16:9 của `event-card` (lưới, 14/12/2026): ảnh gốc của Sự kiện, `object-cover`, không qua `duotone-image`
 * (29/12/2026: bỏ lớp chanh và halftone cho dễ nhìn); thẻ đã bo và cắt góc. Không có ảnh hoặc ảnh tải lỗi → ô nền thay thế.
 */
function EventCover({ imageUrl }: { imageUrl: string | null }) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  if (imageUrl && imageUrl !== brokenUrl) {
    return (
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        decoding="async"
        data-slot="event-card-image"
        className="block aspect-video w-full bg-muted object-cover"
        onError={() => setBrokenUrl(imageUrl)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-slot="event-card-placeholder"
      className="flex aspect-video w-full items-center justify-center bg-muted"
    >
      <CalendarDays strokeWidth={1.5} className="size-8 text-muted-foreground" />
    </span>
  );
}

/**
 * Nút tắt trên ảnh bìa. Ảnh bìa có thể có cả vùng rất tối lẫn rất sáng, nên vòng focus chung (`--ring`, cách nút 3px) có chỗ
 * dưới 3:1 so với ảnh. Khi `:focus-visible`, dải nền `card` 3px lấp khe giữa nút và vòng (vòng hai màu, WCAG C40): ở mọi
 * vùng ảnh, ít nhất cạnh trong của vòng nằm trên dải (sáng 6.58, tối 15.60). Hết focus thì `shadow-card` quay lại.
 * `forced-colors` ép `box-shadow: none` nên mất dải: vòng sát nút (lệch 0), nền nút đã bị ép về `Canvas`.
 */
const SHORTCUT_CLASS =
  'flex size-10 items-center justify-center rounded-full bg-card/90 text-foreground shadow-card backdrop-blur-sm ' +
  'transition-colors hover:bg-card focus-visible:shadow-[0_0_0_3px_var(--card)] ' +
  'forced-colors:focus-visible:outline-offset-0';

/** Lối tắt trên ảnh bìa (Sự kiện không còn nháp): sao chép link bán vé, mở trang công khai ở tab mới. */
function EventShortcuts({ event }: { event: EventSummary }) {
  const url = `${useOrigin()}/e/${event.slug}`;
  return (
    <div data-slot="event-card-shortcuts" className="absolute top-2 right-2 flex gap-1.5">
      <button
        type="button"
        aria-label={`Sao chép link bán vé: ${event.name}`}
        title="Sao chép link bán vé"
        className={SHORTCUT_CLASS}
        onClick={() => void copyWithToast(url)}
      >
        <Copy aria-hidden="true" className="size-4" />
      </button>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Xem trang công khai: ${event.name} (mở tab mới)`}
        title="Xem trang công khai"
        className={SHORTCUT_CLASS}
      >
        <ExternalLink aria-hidden="true" className="size-4" />
      </a>
    </div>
  );
}

/**
 * Dòng ngày giờ của thẻ (14/12/2026): icon lịch như dòng địa điểm, thứ viết tắt. Khác ngày: hai cụm nối bằng "→", mỗi
 * cụm không ngắt giữa chừng, thiếu chỗ thì chỉ xuống dòng ở mũi tên. Tên truy cập ghi đủ "Bắt đầu … , kết thúc …".
 */
function EventCardTime({ startsAt, endsAt }: { startsAt: string; endsAt: string }) {
  const { start, end } = eventCardDate(startsAt, endsAt);
  return (
    <span data-slot="event-card-time" className="flex min-w-0 items-start gap-1 text-body-sm text-muted-foreground tabular-nums">
      <CalendarClock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      {end ? (
        <>
          <span className="sr-only">{`Bắt đầu ${start}, kết thúc ${end}`}</span>
          <span aria-hidden="true" className="flex min-w-0 flex-wrap gap-x-1">
            <span className="whitespace-nowrap">{start}</span>
            <span className="whitespace-nowrap">→ {end}</span>
          </span>
        </>
      ) : (
        <span>{start}</span>
      )}
    </span>
  );
}

/** Đã bán/sức chứa (thanh tiến độ) và doanh thu; chỉ khi api trả số liệu bán của Sự kiện (người gọi được xem Đơn). */
function EventSales({ sales }: { sales: EventSalesSummary }) {
  return (
    <span data-slot="event-card-sales" className="mt-auto flex flex-col gap-2 pt-3">
      <ProgressBar
        tone="card"
        value={sales.sold}
        max={sales.capacity}
        label="Vé đã bán"
        valueText={`${sales.sold} trên ${sales.capacity} Vé đã bán`}
      />
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-body-sm text-muted-foreground tabular-nums">
          Đã bán <span className="font-semibold text-foreground">{sales.sold}</span>/{sales.capacity} Vé
        </span>
        <span className="text-label font-semibold tabular-nums">{formatVnd(sales.revenue)}</span>
      </span>
    </span>
  );
}

/**
 * `event-card` (DESIGN.md; lưới, 14/12/2026): ảnh bìa 16:9 có `status-badge` ở góc trái; chạm thẻ mở tab Tổng quan của
 * Sự kiện. Thân thẻ: đếm ngược (Sự kiện chưa kết thúc), tên, khoảng giờ bắt đầu – kết thúc, địa điểm, rồi đã bán/sức chứa và doanh thu khi
 * có. Lối tắt nằm ngoài link (không lồng phần tử tương tác). Nhãn trạng thái bán lấy từ `sale` của api (Story 4.2-c).
 */
export function EventCard({
  orgId,
  event,
  sale,
  sales,
}: {
  orgId: string;
  event: EventSummary;
  sale: EventSaleStatus | undefined;
  sales: EventSalesSummary | undefined;
}) {
  const badge = eventSaleBadge(event, sale);
  const draft = event.status === 'draft';
  const countdown = draft || event.status === 'cancelled' || sale?.reason === 'ended' ? null : eventCountdown(event);
  return (
    <li className="relative min-w-0">
      <Link
        href={eventPath(orgId, event.id)}
        data-slot="event-card"
        className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-card transition-[filter] active:brightness-95"
      >
        <span className="relative block">
          <EventCover imageUrl={event.imageUrl} />
          <StatusBadge tone={badge.tone} className="absolute top-3 left-3">
            {badge.label}
          </StatusBadge>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1 p-card-padding">
          {countdown ? (
            <span data-slot="event-card-countdown" className="text-body-sm font-semibold text-brand-text">
              {countdown}
            </span>
          ) : null}
          {/*
           * `pt-1 -mt-1` (Story 12.14-c): `line-clamp` cắt theo hộp đệm, line-height 28 của `h3` không đủ chỗ cho dấu chồng
           * trên chữ hoa (Ẩ, Ẫ); đệm trên 4px giữ dấu, margin âm cùng cỡ giữ vị trí chữ và chiều cao thẻ.
           */}
          <span data-slot="event-card-name" className="-mt-1 line-clamp-2 pt-1 text-h3">
            {event.name}
          </span>
          <EventCardTime startsAt={event.startsAt} endsAt={event.endsAt} />
          {event.venue ? (
            <span data-slot="event-card-venue" className="flex min-w-0 items-center gap-1 text-body-sm text-muted-foreground">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{event.venue}</span>
            </span>
          ) : null}
          {sales && !draft ? (
            <EventSales sales={sales} />
          ) : draft ? (
            <span className="mt-auto pt-3 text-body-sm text-muted-foreground">Chưa mở bán</span>
          ) : null}
        </span>
      </Link>
      {draft ? null : <EventShortcuts event={event} />}
    </li>
  );
}

function EventListSkeleton() {
  return (
    <div role="status" aria-busy="true" className="grid gap-stack sm:grid-cols-2 lg:grid-cols-3">
      <span className="sr-only">Đang tải</span>
      {[0, 1].map((n) => (
        <div key={n} aria-hidden="true" className="h-72 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}

/**
 * BTC đang bị Quản trị Tingee khóa (Story 7.4-b): đọc `notices` (cùng cache với dải banner của khung, luôn chạy và tự
 * cập nhật theo tín hiệu cấp BTC hoặc polling) có `ORGANIZATION_LOCKED`. Chưa tải được thì coi như không khóa (api vẫn
 * chặn tạo Sự kiện, wizard báo câu của api).
 */
function useOrganizationLocked(orgId: string): boolean {
  const notices = useQuery({
    queryKey: statusNoticesQueryKey(orgId),
    queryFn: ({ signal }) => fetchStatusNotices(orgId, signal),
  });
  return (notices.data ?? []).some((notice) => notice.code === StatusNoticeCode.ORGANIZATION_LOCKED);
}

/**
 * "Tạo Sự kiện": link tới wizard; BTC bị khóa → nút tắt, lý do ngay dưới (nối bằng `aria-describedby`). Nút luôn
 * `primary` cỡ `sm` (cả ở `empty-state`, AC 12.3). `size="sm"`: đặt ở đầu danh sách (kèm icon `Plus`, căn phải từ `sm`);
 * bỏ trống: trong `empty-state` (không icon, căn giữa).
 */
function CreateEventAction({ href, locked, size }: { href: string; locked: boolean; size?: 'sm' }) {
  const reasonId = useId();
  const content = (
    <>
      {size === 'sm' ? <Plus aria-hidden="true" /> : null}
      Tạo Sự kiện
    </>
  );
  if (!locked) {
    return (
      <Button asChild variant="primary" size="sm">
        <Link href={href}>{content}</Link>
      </Button>
    );
  }
  return (
    <div
      className={`flex min-w-0 flex-col gap-1 ${size === 'sm' ? 'items-start sm:items-end sm:text-right' : 'items-center'}`}
      data-slot="create-event-locked"
    >
      <Button type="button" variant="primary" size="sm" disabled aria-describedby={reasonId}>
        {content}
      </Button>
      <p id={reasonId} className="text-body-sm text-muted-foreground">
        {ORGANIZATION_LOCKED_REASON}
      </p>
    </div>
  );
}

/**
 * Một nhóm của danh sách (14/12/2026): tiêu đề kèm số Sự kiện, lưới `event-card` (1 cột điện thoại, 2 tablet, 3 desktop).
 * Nhóm "Đã kết thúc" thu gọn khi còn nhóm khác (nút "Hiện"/"Ẩn", `aria-expanded`); là nhóm duy nhất thì mở sẵn.
 */
function EventGroupSection({
  orgId,
  group,
  collapsible,
  sale,
  sales,
}: {
  orgId: string;
  group: EventGroup;
  collapsible: boolean;
  sale: ReadonlyMap<string, EventSaleStatus> | undefined;
  sales: ReadonlyMap<string, EventSalesSummary> | undefined;
}) {
  const [open, setOpen] = useState(!collapsible);
  const headingId = useId();
  const listId = useId();
  return (
    <section aria-labelledby={headingId} data-slot="event-group" data-group={group.key} className="flex flex-col gap-stack">
      <div className="flex items-center gap-2">
        <h2 id={headingId} className={cn('text-title', collapsible && 'text-muted-foreground')}>
          {group.title}
        </h2>
        <span className="rounded-full bg-muted px-2 text-body-sm text-muted-foreground tabular-nums">
          <span className="sr-only">: </span>
          {group.events.length}
        </span>
        {collapsible ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ml-auto"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Ẩn' : 'Hiện'}
            <ChevronDown aria-hidden="true" className={cn('transition-transform', open && 'rotate-180')} />
          </Button>
        ) : null}
      </div>
      {open ? (
        <ul id={listId} aria-labelledby={headingId} className="grid gap-stack sm:grid-cols-2 lg:grid-cols-3">
          {group.events.map((event) => (
            <EventCard
              key={event.id}
              orgId={orgId}
              event={event}
              sale={sale?.get(event.id)}
              sales={sales?.get(event.id)}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const salesByEventId = (list: EventSalesSummaryList): ReadonlyMap<string, EventSalesSummary> =>
  new Map(list.events.map((event) => [event.eventId, event]));

/**
 * Danh sách Sự kiện của BTC (Story 2.7; lưới chia nhóm, 14/12/2026): tiêu đề trang "Sự kiện" kèm "Tạo Sự kiện", rồi các
 * nhóm Sắp diễn ra · Nháp · Đã kết thúc; trống thì `empty-state` + "Tạo Sự kiện". Số liệu bán tải riêng: chưa có, lỗi
 * hoặc Sự kiện không có trong response thì thẻ không hiện phần đó (không skeleton, không báo lỗi). BTC bị khóa
 * (Story 7.4-b): cả hai nút "Tạo Sự kiện" tắt kèm lý do.
 */
function EventListSection() {
  const organization = useCurrentOrganization();
  const createHref = organizationSectionPath(organization.id, OrganizationSection.CREATE_EVENT);
  const events = useQuery({
    queryKey: eventsQueryKey(organization.id),
    queryFn: ({ signal }) => fetchEvents(organization.id, signal),
  });
  const saleStatus = useEventSaleStatus(organization.id);
  const sales = useQuery({
    queryKey: eventSalesQueryKey(organization.id),
    queryFn: ({ signal }) => fetchEventSales(organization.id, signal),
    select: salesByEventId,
    enabled: Boolean(events.data && events.data.length > 0),
  }).data;
  const locked = useOrganizationLocked(organization.id);

  let body: ReactNode;
  if (events.data && events.data.length > 0) {
    const groups = groupEvents(events.data, saleStatus);
    body = groups.map((group) => (
      <EventGroupSection
        key={group.key}
        orgId={organization.id}
        group={group}
        collapsible={group.key === 'ended' && groups.length > 1}
        sale={saleStatus}
        sales={sales}
      />
    ));
  } else if (events.data) {
    body = (
      <EmptyState
        icon={CalendarDays}
        title="Chưa có Sự kiện nào."
        description="Sự kiện bạn tạo sẽ hiện ở đây."
        className="rounded-xl bg-card px-card-padding shadow-card"
        action={<CreateEventAction href={createHref} locked={locked} />}
      />
    );
  } else if (events.isError && !handledElsewhere(events.error)) {
    // Lỗi do nơi khác xử lý (đồng ý, 401, bị xóa khỏi BTC) giữ khung chờ, không báo lại ở đây.
    body = (
      <StatusBanner
        tone="danger"
        title="Chưa tải được danh sách Sự kiện"
        description={messageOf(events.error)}
        action={
          <Button type="button" variant="link" size="sm" onClick={() => void events.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else {
    body = <EventListSkeleton />;
  }

  return (
    <div className="flex flex-col gap-section">
      <div className="flex flex-wrap items-end justify-between gap-stack">
        <PageHeading breadcrumb={organizationCrumbs(organization, [{ label: 'Sự kiện' }], { orgLink: false })} title="Sự kiện" />
        {events.data && events.data.length > 0 ? (
          <CreateEventAction href={createHref} locked={locked} size="sm" />
        ) : null}
      </div>
      {body}
    </div>
  );
}

/**
 * Danh sách của Thành viên Sự kiện (Story 10.4): chỉ các Sự kiện được giao ở BTC này, đọc từ memberships (không gọi API
 * danh sách Sự kiện: người chỉ Soát vé không có quyền gọi), không có "Tạo Sự kiện". Mỗi dòng vào thẳng tab đầu tiên có
 * quyền, hoặc Màn quét khi chỉ Soát vé.
 */
function AssignedEventSection() {
  const organization = useCurrentOrganization();
  return (
    <section aria-labelledby="org-events" className="flex flex-col gap-stack">
      <h2 id="org-events" className="text-title">
        Sự kiện được giao
      </h2>
      <AssignedEventList events={organization.events} grouped={false} />
    </section>
  );
}

/** Owner: danh sách Sự kiện của BTC (tiêu đề "Sự kiện"); Thành viên Sự kiện: tên BTC + Sự kiện được giao. */
export function OrganizationHome() {
  const organization = useCurrentOrganization();
  if (organization.viewer === 'owner') {
    return (
      <div className="pt-2">
        <EventListSection />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-section pt-2">
      <PageHeading eyebrow="Ban tổ chức" title={organization.name} />
      <AssignedEventSection />
    </div>
  );
}
