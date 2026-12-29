'use client';

import {
  eventPath,
  eventPermissionsSignature,
  formatEventDateTime,
  type EventDetail,
  type EventView,
} from '@tickee/contracts';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { useCurrentOrganization, useEventView } from '@/components/tickee/current-organization';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBadge } from '@/components/tickee/status-badge';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { eventsCrumb, organizationCrumbs } from '@/lib/organizer/breadcrumb';
import { eventFreezeOf, lockReasonOf, readOnlyReasonOf } from '@/lib/event/lock';
import { useEventSaleStatus } from '@/lib/event/sale-status';
import {
  graceBannerEndsAt,
  graceBannerTitle,
  isGraceBannerDismissed,
  saveGraceBannerDismissed,
} from '@/lib/organizer/event-access-window';
import { assignedEventOf, type OrganizationAccess } from '@/lib/organizer/viewer';

import { EventGate, type EventAccess } from '../event-gate';
import { eventSaleBadge } from '../event-status';
import { PublicEventLink } from '../public-event-link';
import { PurchaseFormEditor } from '../purchase-form-editor';
import { ReadOnlyPurchaseForm } from '../read-only-purchase-form';
import { TicketTypesEditor } from '../ticket-types-editor';

import { CheckinTab } from './checkin-tab';
import { EventOverviewLive } from './event-overview';
import { EventSettings } from './event-settings';
import { DEFAULT_EVENT_TAB, EVENT_TABS, isEventTab, type EventTab } from './event-tab-list';
import { MembersTab } from './members-tab';
import { OrdersTab } from './orders-tab';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-body-sm text-muted-foreground">{label}</dt>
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
function Overview({ orgId, event, access }: { orgId: string; event: EventDetail; access: EventAccess }) {
  return (
    <div className="flex min-w-0 flex-col gap-section">
      {event.status !== 'draft' ? (
        // `key` theo tập quyền: quyền của stream Tổng quan chụp lúc mở, nên quyền đổi thì mở lại stream (Story 10.4).
        <EventOverviewLive
          key={eventPermissionsSignature(access.viewer)}
          orgId={orgId}
          eventId={event.id}
          cancelled={event.status === 'cancelled'}
          cancelledByPlatform={event.cancelledByPlatform}
        />
      ) : null}
      <EventInfo orgId={orgId} event={event} canSetup={access.view.blocks.setup} />
    </div>
  );
}

/**
 * Thẻ "Thông tin" của tab Tổng quan. Badge trạng thái bán dùng chung query với thẻ Sự kiện ở trang chủ BTC (Story 4.2-c);
 * nháp không cần api. `canSetup`: người xem mở được trình thiết lập (Sửa Sự kiện); không thì Sự kiện nháp không có nút
 * "Tiếp tục thiết lập".
 */
function EventInfo({ orgId, event, canSetup }: { orgId: string; event: EventDetail; canSetup: boolean }) {
  const saleStatus = useEventSaleStatus(orgId, event.status !== 'draft');
  const badge = eventSaleBadge(event, saleStatus?.get(event.id));
  const lockReason = lockReasonOf(eventFreezeOf(event));
  return (
    <section
      aria-label="Tóm tắt Sự kiện"
      data-slot="event-overview"
      className="flex flex-col gap-section rounded-xl bg-card p-card-padding shadow-card"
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
      {event.status === 'draft' && canSetup ? (
        <div className="flex min-w-0 flex-col items-start gap-stack">
          {lockReason ? (
            <p className="text-body text-muted-foreground" data-slot="event-setup-locked">
              {lockReason}
            </p>
          ) : null}
          <Button asChild variant={lockReason ? 'secondary' : 'primary'}>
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
 * Banner ân hạn của Thành viên (Story 11.4, EXPERIENCE.md "Trong ân hạn sau Sự kiện"): Sự kiện đã qua mốc kết thúc mà
 * quyền khác Soát vé còn hạn → `status-banner` neutral "Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới {ngày giờ}.",
 * đóng được, nhớ theo Sự kiện trong `sessionStorage`. Owner không có membership nên không thấy.
 */
function GraceBanner({ organization, eventId }: { organization: OrganizationAccess; eventId: string }) {
  const [dismissed, setDismissed] = useState(false);
  const graceEndsAt = graceBannerEndsAt(assignedEventOf(organization, eventId) ?? null);
  if (!graceEndsAt || dismissed || isGraceBannerDismissed(organization.id, eventId)) return null;
  return (
    <StatusBanner
      tone="neutral"
      title={graceBannerTitle(graceEndsAt)}
      onDismiss={() => {
        saveGraceBannerDismissed(organization.id, eventId);
        setDismissed(true);
      }}
    />
  );
}

/** Thanh tab của Sự kiện: chỉ các tab người xem có quyền (`view.tabs`), theo thứ tự của contracts. */
function EventTabList({ view }: { view: EventView }) {
  const tabs = EVENT_TABS.filter((t) => view.tabs.includes(t.key));
  if (tabs.length === 0) return null;
  return (
    <TabsList aria-label="Mục của Sự kiện">
      {tabs.map((t) => (
        <TabsTrigger key={t.key} value={t.key}>
          {t.label}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

/**
 * Khung tab của một Sự kiện. URL là nguồn của tab đang mở (`?tab=`; không có thì là tab đầu tiên người xem có quyền, với
 * Owner là Tổng quan, không ghi vào URL): link
 * trong trang đổi `?tab=` (vd. "Xem tất cả Đơn", `needs-action-card` của Story 6.1) thì khung không remount mà vẫn chuyển
 * tab, và bộ lọc tab Đơn (`trangThai`, `tim`) đọc cùng URL. Bấm tab → thay URL bằng `history.replaceState` (Next đồng bộ
 * `useSearchParams`, không tải lại trang, không gọi server), chỉ giữ `?tab=`. Sự kiện đã hủy (Story 7.1), bị khóa hoặc
 * thuộc BTC bị khóa (Story 7.4-b): tab "Hạng vé", "Form mua" và "Cài đặt" chỉ đọc.
 *
 * Tab theo quyền (Story 10.4): chỉ hiện tab người xem có quyền (`eventViewOf` của contracts, quyền đọc từ memberships).
 * `?tab=` của tab thiếu quyền → `empty-state` "Bạn chưa được cấp quyền cho mục này." kèm nút về tab đầu tiên có quyền;
 * nội dung của tab đó không mount nên không gọi API của nó.
 */
export function EventTabs({ eventId }: { eventId: string }) {
  const organization = useCurrentOrganization();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const firstTab = useEventView(eventId)?.view.firstTab ?? DEFAULT_EVENT_TAB;
  const tabParam = searchParams.get('tab');
  const tab: EventTab = isEventTab(tabParam) ? tabParam : firstTab;

  const select = (value: string) => {
    if (!isEventTab(value) || value === tab) return;
    window.history.replaceState(null, '', value === firstTab ? pathname : `${pathname}?tab=${value}`);
  };

  return (
    <EventGate
      eventId={eventId}
      allowed={(view) => view.tabs.includes(tab)}
      tabs={(view) => (
        // Tab đang ở URL không có trong thanh tab: không tab nào được chọn, bấm một tab thì chuyển như thường.
        <Tabs value={tab} onValueChange={select} className="min-w-0">
          <EventTabList view={view} />
        </Tabs>
      )}
    >
      {(event, access) => (
        <div className="flex min-w-0 flex-col gap-section pt-2">
          <PageHeading
            breadcrumb={organizationCrumbs(organization, [eventsCrumb(organization), { label: event.name }])}
            title={event.name}
          />
          <GraceBanner organization={organization} eventId={event.id} />
          <Tabs value={tab} onValueChange={select} className="min-w-0">
            <EventTabList view={access.view} />
            {EVENT_TABS.filter((t) => access.view.tabs.includes(t.key)).map((t) => (
              <TabsContent key={t.key} value={t.key}>
                {t.key === 'don' ? (
                  // `key` theo tập quyền như Tổng quan: tab Đơn mở cùng stream, quyền đổi thì mở lại.
                  <OrdersTab key={eventPermissionsSignature(access.viewer)} orgId={organization.id} event={event} />
                ) : t.key === 'hang-ve' ? (
                  <TicketTypesEditor orgId={organization.id} event={event} />
                ) : t.key === 'form-mua' ? (
                  <PurchaseFormTab orgId={organization.id} event={event} />
                ) : t.key === 'check-in' ? (
                  <CheckinTab orgId={organization.id} event={event} access={access} />
                ) : t.key === 'thanh-vien' ? (
                  <MembersTab orgId={organization.id} event={event} />
                ) : t.key === 'cai-dat' ? (
                  <EventSettings orgId={organization.id} event={event} view={access.view} />
                ) : (
                  <Overview orgId={organization.id} event={event} access={access} />
                )}
              </TabsContent>
            ))}
          </Tabs>
        </div>
      )}
    </EventGate>
  );
}
