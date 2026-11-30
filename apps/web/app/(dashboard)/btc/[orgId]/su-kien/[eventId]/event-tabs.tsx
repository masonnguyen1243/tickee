'use client';

import { eventPath, formatEventDateTime, type EventDetail } from '@tickee/contracts';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';

import { useCurrentOrganization } from '@/components/tickee/current-organization';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBadge } from '@/components/tickee/status-badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { eventFreezeOf, lockReasonOf, readOnlyReasonOf } from '@/lib/event/lock';
import { useEventSaleStatus } from '@/lib/event/sale-status';

import { EventGate } from '../event-gate';
import { eventSaleBadge } from '../event-status';
import { PublicEventLink } from '../public-event-link';
import { PurchaseFormEditor } from '../purchase-form-editor';
import { ReadOnlyPurchaseForm } from '../read-only-purchase-form';
import { TicketTypesEditor } from '../ticket-types-editor';

import { CheckinTab } from './checkin-tab';
import { EventOverviewLive } from './event-overview';
import { EventSettings } from './event-settings';
import { DEFAULT_EVENT_TAB, EVENT_TABS, isEventTab, type EventTab } from './event-tab-list';
import { OrdersTab } from './orders-tab';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="text-body wrap-break-word whitespace-pre-line">{children}</dd>
    </div>
  );
}

/**
 * Tab Tổng quan: Sự kiện đã rời nháp → các thẻ Doanh thu, Check-in, Cần xử lý, khối "Vé theo Hạng vé" (Story 6.2) và
 * "Đơn gần đây" (Story 3.11), tự cập nhật, nằm trên thẻ "Thông tin" (Sự kiện đã hủy: banner và danh sách hoàn tiền đứng
 * đầu, Story 7.2); nháp → chỉ thẻ "Thông tin" (không gọi API Tổng quan). Thẻ "Thông tin": nháp → "Tiếp tục thiết lập"
 * (BTC bị khóa, Story 7.4-b: lý do khóa + "Xem thiết lập", wizard chỉ đọc); đã mở bán (kể cả Ẩn, Đã hủy: link vẫn mở
 * được) → link trang Sự kiện công khai kèm "Sao chép link".
 */
function Overview({ orgId, event }: { orgId: string; event: EventDetail }) {
  return (
    <div className="flex min-w-0 flex-col gap-section">
      {event.status !== 'draft' ? (
        <EventOverviewLive orgId={orgId} eventId={event.id} cancelled={event.status === 'cancelled'} />
      ) : null}
      <EventInfo orgId={orgId} event={event} />
    </div>
  );
}

/**
 * Thẻ "Thông tin" của tab Tổng quan. Badge trạng thái bán dùng chung query với thẻ Sự kiện ở trang chủ BTC (Story 4.2-c);
 * nháp không cần api.
 */
function EventInfo({ orgId, event }: { orgId: string; event: EventDetail }) {
  const saleStatus = useEventSaleStatus(orgId, event.status !== 'draft');
  const badge = eventSaleBadge(event, saleStatus?.get(event.id));
  const lockReason = lockReasonOf(eventFreezeOf(event));
  return (
    <section
      aria-label="Tóm tắt Sự kiện"
      data-slot="event-overview"
      className="flex flex-col gap-section rounded-lg bg-card p-card-padding shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-stack">
        <h2 className="text-title">Thông tin</h2>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </div>
      <dl className="flex flex-col gap-stack">
        {event.status !== 'draft' ? (
          <Row label="Link cho Người mua">
            <PublicEventLink slug={event.slug} />
          </Row>
        ) : null}
        <Row label="Thời gian">
          <span className="tabular-nums">
            {formatEventDateTime(event.startsAt)} – {formatEventDateTime(event.endsAt)}
          </span>
        </Row>
        <Row label="Địa điểm">{event.venue ?? 'Chưa có'}</Row>
        <Row label="Mô tả">{event.description ?? 'Chưa có'}</Row>
        <Row label="Chính sách hoàn vé">{event.refundPolicy ?? 'Chưa có — cần có để mở bán.'}</Row>
      </dl>
      {event.status === 'draft' ? (
        <div className="flex min-w-0 flex-col items-start gap-stack">
          {lockReason ? (
            <p className="text-body text-muted-foreground" data-slot="event-setup-locked">
              {lockReason}
            </p>
          ) : null}
          <Button asChild variant={lockReason ? 'secondary' : 'primary-on-light'}>
            <Link href={eventPath(orgId, event.id, 'thiet-lap')}>
              {lockReason ? 'Xem thiết lập' : 'Tiếp tục thiết lập'}
            </Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Tab "Form mua": trình sửa, hoặc bản xem trước chỉ đọc kèm banner khi Sự kiện không sửa được (đã hủy, Story 7.1; Sự kiện
 * hoặc BTC bị khóa, Story 7.4-b).
 */
function PurchaseFormTab({ orgId, event }: { orgId: string; event: EventDetail }) {
  const reason = readOnlyReasonOf(event, 'purchase-form');
  return reason ? (
    <ReadOnlyPurchaseForm orgId={orgId} eventId={event.id} reason={reason} />
  ) : (
    <PurchaseFormEditor orgId={orgId} eventId={event.id} />
  );
}

/**
 * Khung tab của một Sự kiện. URL là nguồn của tab đang mở (`?tab=`, Tổng quan là mặc định, không ghi vào URL): link
 * trong trang đổi `?tab=` (vd. "Xem tất cả Đơn", `needs-action-card` của Story 6.1) thì khung không remount mà vẫn chuyển
 * tab, và bộ lọc tab Đơn (`trangThai`, `tim`) đọc cùng URL. Bấm tab → thay URL bằng `history.replaceState` (Next đồng bộ
 * `useSearchParams`, không tải lại trang, không gọi server), chỉ giữ `?tab=`. Sự kiện đã hủy (Story 7.1), bị khóa hoặc
 * thuộc BTC bị khóa (Story 7.4-b): tab "Hạng vé", "Form mua" và "Cài đặt" chỉ đọc.
 */
export function EventTabs({ eventId }: { eventId: string }) {
  const organization = useCurrentOrganization();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: EventTab = isEventTab(tabParam) ? tabParam : DEFAULT_EVENT_TAB;

  const select = (value: string) => {
    if (!isEventTab(value) || value === tab) return;
    window.history.replaceState(null, '', value === DEFAULT_EVENT_TAB ? pathname : `${pathname}?tab=${value}`);
  };

  return (
    <EventGate eventId={eventId}>
      {(event) => (
        <div className="flex min-w-0 flex-col gap-section pt-2">
          <PageHeading eyebrow={organization.name} title={event.name} />
          <Tabs value={tab} onValueChange={select} className="min-w-0">
            <TabsList aria-label="Mục của Sự kiện">
              {EVENT_TABS.map((t) => (
                <TabsTrigger key={t.key} value={t.key}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
            {EVENT_TABS.map((t) => (
              <TabsContent key={t.key} value={t.key}>
                {t.key === 'don' ? (
                  <OrdersTab orgId={organization.id} event={event} />
                ) : t.key === 'hang-ve' ? (
                  <TicketTypesEditor orgId={organization.id} event={event} />
                ) : t.key === 'form-mua' ? (
                  <PurchaseFormTab orgId={organization.id} event={event} />
                ) : t.key === 'check-in' ? (
                  <CheckinTab orgId={organization.id} event={event} />
                ) : t.key === 'cai-dat' ? (
                  <EventSettings orgId={organization.id} event={event} />
                ) : (
                  <Overview orgId={organization.id} event={event} />
                )}
              </TabsContent>
            ))}
          </Tabs>
        </div>
      )}
    </EventGate>
  );
}
