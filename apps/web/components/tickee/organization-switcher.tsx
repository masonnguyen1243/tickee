'use client';

import {
  EVENT_PERMISSION_BUNDLE_LABELS,
  eventPermissionBundleOf,
  organizationDashboardPath,
  type EventMembership,
  type Membership,
  type MembershipList,
} from '@tickee/contracts';
import { CalendarDays, Check, ChevronsUpDown } from 'lucide-react';
import Link from 'next/link';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { organizationInitial, roleLabel } from '@/lib/organizer/nav';
import { useIsMemberAccount } from '@/lib/auth/use-me';
import { assignedEventPath, sortAssignedEvents, viewerLabel, type OrganizationAccess } from '@/lib/organizer/viewer';
import { cn } from '@/lib/utils';

export type MembershipsState = { data: MembershipList | undefined; isError: boolean };

type OrganizationSwitcherProps = {
  /** BTC đang mở và người xem ở đó: tên và nhãn ở nút lấy từ đây, không từ memberships. */
  organization: OrganizationAccess;
  memberships: MembershipsState;
  /**
   * `sidebar` — đầu sidebar (nền surface); `md`–`lg` chỉ còn ô logo, không khung (lòng sidebar 40px không đủ cho khung
   * viền); từ `lg` khung viền đủ ô logo + tên + vai + chevron.
   * `sheet` — trong Sheet "Thêm" (nền surface), luôn đủ và luôn có khung.
   */
  variant: 'sidebar' | 'sheet';
  /** Gọi khi chọn một mục (vd. đóng Sheet chứa switcher). */
  onNavigate?: () => void;
};

/** Ô logo BTC (DESIGN.md › `organization-switcher`): 34px nền sunken, bo `sm` 12, chữ cái đầu màu chữ. */
export function OrganizationAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="organization-avatar"
      className={cn(
        'inline-flex size-8.5 shrink-0 items-center justify-center rounded-sm bg-muted text-label font-bold text-foreground',
        className,
      )}
    >
      {organizationInitial(name)}
    </span>
  );
}

const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Các BTC tài khoản là Owner. BTC đang mở với vai Owner luôn có mặt (memberships có thể cũ hơn) và lấy tên từ
 * `organization`; BTC đang mở ở chế độ thành viên không nằm trong nhóm này (không có dashboard BTC cho thành viên).
 */
function ownedItems(organization: OrganizationAccess, memberships: readonly Membership[] | undefined): Membership[] {
  const list = memberships ?? [];
  if (organization.viewer !== 'owner') return [...list];
  const current: Membership = { organizationId: organization.id, name: organization.name, role: 'owner' };
  const hasCurrent = list.some((m) => sameId(m.organizationId, organization.id));
  return hasCurrent ? list.map((m) => (sameId(m.organizationId, organization.id) ? current : m)) : [current, ...list];
}

/** Dòng phụ của một Sự kiện được giao: tên BTC và bộ quyền ("Quản lý Sự kiện", "Soát vé", "Tùy chọn"). */
const assignedEventMeta = (event: EventMembership): string =>
  `${event.organizationName} · ${EVENT_PERMISSION_BUNDLE_LABELS[eventPermissionBundleOf(event.permissions)]}`;

/**
 * Khung của nút switcher và nút "Sự kiện được giao" (DESIGN.md › `organization-switcher`, Story 12.8): viền 1px `border`,
 * bo `lg` 20, padding 10×12, không nền, hover `hover`. Biến thể `sidebar` chỉ có khung từ `lg`.
 */
const FRAME = 'rounded-lg border border-border px-3 py-2.5 hover:bg-hover';
const SIDEBAR_FRAME =
  'justify-center rounded-sm hover:bg-hover lg:justify-start lg:rounded-lg lg:border lg:border-border lg:px-3 lg:py-2.5';

/**
 * BTC switcher (UX-DR34): nhóm "BTC của bạn" liệt kê các BTC tài khoản là Owner (`memberships.organizations`; tên + vai),
 * đánh dấu BTC hiện tại; chọn một BTC → `/btc/{id}` (danh sách Sự kiện của BTC đó). Nhóm "Sự kiện được giao" (Story 10.4)
 * liệt kê từng Sự kiện tài khoản là Thành viên Sự kiện (`memberships.events`); chọn thì vào thẳng Sự kiện đó (tab đầu
 * tiên có quyền, hoặc Màn quét khi chỉ Soát vé), không vào dashboard của BTC sở hữu. BTC chỉ được tạo cùng lúc đăng ký
 * tài khoản nên không có mục tạo BTC. Owner chỉ có một BTC và không có Sự kiện được giao thì không hiện switcher (không có
 * gì để đổi). Tài khoản Thành viên (Story 11.1) không có switcher: `MemberAccountHeader`.
 */
export function OrganizationSwitcher(props: OrganizationSwitcherProps) {
  const memberAccount = useIsMemberAccount();
  return memberAccount ? <MemberAccountHeader {...props} /> : <TickeeOrganizationSwitcher {...props} />;
}

/** Một Sự kiện được giao trong menu (tên + dòng phụ). */
function AssignedEventItem({ event, onNavigate, meta }: { event: EventMembership; onNavigate?: () => void; meta: string }) {
  return (
    <DropdownMenuItem asChild onSelect={onNavigate}>
      <Link href={assignedEventPath(event)} data-slot="assigned-event-item" className="py-1.5">
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <CalendarDays className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{event.eventName}</span>
          <span className="block truncate text-body-sm text-muted-foreground">{meta}</span>
        </span>
      </Link>
    </DropdownMenuItem>
  );
}

/**
 * Đầu sidebar của Tài khoản Thành viên (Story 11.1, EXPERIENCE.md): không BTC switcher — tên BTC (không chevron, không
 * bấm được) và bộ chọn "Sự kiện được giao" (đang diễn ra → sắp diễn ra → đã kết thúc); chọn thì vào thẳng Sự kiện đó.
 */
function MemberAccountHeader({ organization, memberships, variant, onNavigate }: OrganizationSwitcherProps) {
  const assigned = sortAssignedEvents(memberships.data?.events ?? organization.events);
  const inSidebar = variant === 'sidebar';
  return (
    <div data-slot="member-account-header" className="flex min-w-0 flex-col gap-2">
      <div
        data-slot="organization-name"
        className={cn(
          'flex min-w-0 items-center gap-2.5',
          inSidebar ? 'justify-center p-0.5 lg:justify-start lg:px-3 lg:py-2' : 'px-3 py-2',
        )}
      >
        <OrganizationAvatar name={organization.name} />
        <span
          data-slot="organization-switcher-name"
          className={cn('min-w-0 flex-1 truncate text-label', inSidebar && 'hidden lg:block')}
        >
          {organization.name}
        </span>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-slot="assigned-event-picker"
            aria-label="Sự kiện được giao"
            className={cn(
              'flex w-full min-w-0 cursor-pointer items-center gap-2 text-left text-label text-foreground',
              inSidebar ? cn(SIDEBAR_FRAME, 'p-2') : FRAME,
            )}
          >
            <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
            <span className={cn('min-w-0 flex-1 truncate', inSidebar && 'hidden lg:block')}>Sự kiện được giao</span>
            <ChevronsUpDown
              aria-hidden="true"
              className={cn('size-4 shrink-0 text-muted-foreground', inSidebar && 'hidden lg:block')}
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
          <DropdownMenuLabel>Sự kiện được giao</DropdownMenuLabel>
          {assigned.length === 0 ? (
            <DropdownMenuItem disabled className="text-body-sm text-muted-foreground">
              {memberships.isError ? 'Chưa tải được danh sách Sự kiện.' : 'Chưa có Sự kiện nào.'}
            </DropdownMenuItem>
          ) : null}
          {assigned.map((event) => (
            <AssignedEventItem
              key={event.eventId}
              event={event}
              onNavigate={onNavigate}
              meta={EVENT_PERMISSION_BUNDLE_LABELS[eventPermissionBundleOf(event.permissions)]}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function TickeeOrganizationSwitcher({ organization, memberships, variant, onNavigate }: OrganizationSwitcherProps) {
  const role = viewerLabel(organization.viewer);
  const owned = ownedItems(organization, memberships.data?.organizations);
  const assigned = memberships.data?.events ?? organization.events;
  const inSidebar = variant === 'sidebar';

  // Owner chỉ có đúng BTC đang mở và không có Sự kiện được giao (29/12/2026): không có gì để đổi nên không hiện ô này
  // (tên BTC đã có ở eyebrow của trang). Lỗi tải memberships thì vẫn hiện: không biết có BTC nào khác, và menu báo "Chưa
  // tải được danh sách BTC.".
  if (organization.viewer === 'owner' && !memberships.isError && owned.length <= 1 && assigned.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-slot="organization-switcher"
          aria-label={`${organization.name}, ${role}. Đổi BTC`}
          className={cn(
            'flex w-full min-w-0 cursor-pointer items-center gap-2.5 text-left text-foreground',
            inSidebar ? cn(SIDEBAR_FRAME, 'p-0.5') : FRAME,
          )}
        >
          <OrganizationAvatar name={organization.name} />
          <span className={cn('min-w-0 flex-1', inSidebar && 'hidden lg:block')}>
            <span data-slot="organization-switcher-name" className="block truncate text-label">
              {organization.name}
            </span>
            <span className="block text-caption text-muted-foreground">{role}</span>
          </span>
          <ChevronsUpDown
            aria-hidden="true"
            className={cn('size-4 shrink-0 text-muted-foreground', inSidebar && 'hidden lg:block')}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
        {owned.length > 0 || memberships.data === undefined ? <DropdownMenuLabel>BTC của bạn</DropdownMenuLabel> : null}
        {owned.map((m) => {
          const current = organization.viewer === 'owner' && sameId(m.organizationId, organization.id);
          return (
            <DropdownMenuItem key={m.organizationId} asChild onSelect={onNavigate}>
              <Link
                href={organizationDashboardPath(m.organizationId)}
                aria-current={current ? 'true' : undefined}
                className="py-1.5"
              >
                <OrganizationAvatar name={m.name} className="size-8 text-body-sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.name}</span>
                  <span className="block text-body-sm text-muted-foreground">{roleLabel(m.role)}</span>
                </span>
                {current ? (
                  <>
                    <Check aria-hidden="true" className="text-brand-text" />
                    <span className="sr-only">(đang chọn)</span>
                  </>
                ) : null}
              </Link>
            </DropdownMenuItem>
          );
        })}
        {memberships.data === undefined ? (
          <DropdownMenuItem disabled className="text-body-sm text-muted-foreground">
            {memberships.isError ? 'Chưa tải được danh sách BTC.' : 'Đang tải danh sách BTC…'}
          </DropdownMenuItem>
        ) : null}
        {assigned.length > 0 ? (
          <>
            {owned.length > 0 || memberships.data === undefined ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>Sự kiện được giao</DropdownMenuLabel>
            {assigned.map((event) => (
              <AssignedEventItem key={event.eventId} event={event} onNavigate={onNavigate} meta={assignedEventMeta(event)} />
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
