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
   * `sidebar` — trên nền stage; `md`–`lg` chỉ còn avatar, từ `lg` đủ avatar + tên + vai + chevron.
   * `sheet` — trong Sheet "Thêm" (nền card), luôn đủ.
   */
  variant: 'sidebar' | 'sheet';
  /** Gọi khi chọn một mục (vd. đóng Sheet chứa switcher). */
  onNavigate?: () => void;
};

export function OrganizationAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="organization-avatar"
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-bar text-label font-bold text-primary',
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
 * BTC switcher (UX-DR34): nhóm "BTC của bạn" liệt kê các BTC tài khoản là Owner (`memberships.organizations`; tên + vai),
 * đánh dấu BTC hiện tại; chọn một BTC → `/btc/{id}` (danh sách Sự kiện của BTC đó). Nhóm "Sự kiện được giao" (Story 10.4)
 * liệt kê từng Sự kiện tài khoản là Thành viên Sự kiện (`memberships.events`); chọn thì vào thẳng Sự kiện đó (tab đầu
 * tiên có quyền, hoặc Màn quét khi chỉ Soát vé), không vào dashboard của BTC sở hữu. BTC chỉ được tạo cùng lúc đăng ký
 * tài khoản nên không có mục tạo BTC. Tài khoản Thành viên (Story 11.1) không có switcher: `MemberAccountHeader`.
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
          <span className="block truncate text-meta text-muted-foreground">{meta}</span>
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
  const onStage = variant === 'sidebar';
  return (
    <div data-slot="member-account-header" className="flex min-w-0 flex-col gap-2">
      <div
        data-slot="organization-name"
        className={cn(
          'flex min-w-0 items-center gap-2.5 rounded-md',
          onStage ? 'justify-center p-0.5 lg:justify-start lg:p-2' : 'p-2',
        )}
      >
        <OrganizationAvatar name={organization.name} />
        <span
          data-slot="organization-switcher-name"
          className={cn('min-w-0 flex-1 truncate text-label font-bold', onStage && 'hidden lg:block')}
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
              'flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md text-left text-label',
              onStage
                ? 'justify-center p-2 text-stage-foreground hover:bg-stage-line lg:justify-start lg:bg-stage-line'
                : 'bg-muted p-2 text-foreground hover:bg-accent',
            )}
          >
            <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
            <span className={cn('min-w-0 flex-1 truncate', onStage && 'hidden lg:block')}>Sự kiện được giao</span>
            <ChevronsUpDown
              aria-hidden="true"
              className={cn('size-4 shrink-0', onStage ? 'hidden text-stage-muted lg:block' : 'text-muted-foreground')}
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
          <DropdownMenuLabel>Sự kiện được giao</DropdownMenuLabel>
          {assigned.length === 0 ? (
            <DropdownMenuItem disabled className="text-meta text-muted-foreground">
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
  const onStage = variant === 'sidebar';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-slot="organization-switcher"
          aria-label={`${organization.name}, ${role}. Đổi BTC`}
          className={cn(
            'flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md text-left',
            onStage
              ? 'justify-center p-0.5 text-stage-foreground hover:bg-stage-line lg:justify-start lg:bg-stage-line lg:p-2'
              : 'bg-muted p-2 text-foreground hover:bg-accent',
          )}
        >
          <OrganizationAvatar name={organization.name} />
          <span className={cn('min-w-0 flex-1', onStage && 'hidden lg:block')}>
            <span data-slot="organization-switcher-name" className="block truncate text-label font-bold">
              {organization.name}
            </span>
            <span className={cn('block text-meta', onStage ? 'text-stage-muted' : 'text-muted-foreground')}>
              {role}
            </span>
          </span>
          <ChevronsUpDown
            aria-hidden="true"
            className={cn('size-4 shrink-0', onStage ? 'hidden text-stage-muted lg:block' : 'text-muted-foreground')}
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
                <OrganizationAvatar name={m.name} className="size-8 text-meta" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.name}</span>
                  <span className="block text-meta text-muted-foreground">{roleLabel(m.role)}</span>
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
          <DropdownMenuItem disabled className="text-meta text-muted-foreground">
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
