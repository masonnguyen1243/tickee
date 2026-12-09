'use client';

import { useQuery } from '@tanstack/react-query';
import { organizationDashboardPath } from '@tickee/contracts';
import { CalendarDays, CircleUserRound, DoorOpen, KeyRound, LayoutDashboard, LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { accountLabel, fetchMe, ME_QUERY_KEY } from '@/lib/auth/api';
import {
  FORGOT_PASSWORD_PATH,
  LOGIN_PATH,
  ORGANIZATIONS_PATH,
  REGISTER_PATH,
  withReturnTo,
} from '@/lib/auth/return-to';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import { landsOnAssignedEvents } from '@/lib/organizer/viewer';

import { ChangePasswordDialog } from './change-password-dialog';
import { LeaveEventDialog, preselectedLeaveEvent } from './leave-event-dialog';

/**
 * Menu tài khoản ở header. Chưa đăng nhập: link "Đăng nhập" (kèm `returnTo` là trang hiện tại).
 * Đã đăng nhập: tên gọi của tài khoản trên nút (email, không có thì số điện thoại), trong menu có tên, số điện thoại và email nếu có, lối vào dashboard ("Dashboard BTC" mở BTC
 * đầu tiên; chưa là Owner của BTC nào thì không có mục này; không là Owner mà có Sự kiện được giao thì có "Sự kiện được
 * giao" mở trang đích `/btc`, Story 10.4), "Rời Sự kiện" khi tài khoản là Thành viên Sự kiện ở ít nhất một Sự kiện (Story
 * 10.5-b: một Sự kiện thì rời Sự kiện đó, nhiều Sự kiện thì chọn trong `Dialog`; Owner không có dòng thành viên ở BTC của
 * mình nên không có mục này cho BTC đó), "Đổi mật khẩu" và "Đăng xuất" (hủy session ở server, xóa cache, về trang chủ).
 * Đặt trong `<Suspense>` vì dùng `useSearchParams`.
 */
export function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [leaveEventOpen, setLeaveEventOpen] = useState(false);
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  // Chỉ hỏi khi đã đồng ý NĐ 13 (chưa đồng ý thì api trả CONSENT_REQUIRED và chuyển trang).
  const memberships = useQuery({
    queryKey: MEMBERSHIPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemberships(signal),
    enabled: Boolean(me.data?.consentedAt),
  });
  const firstOrganization = memberships.data?.organizations[0];
  const hasAssignedEvents = memberships.data !== undefined && landsOnAssignedEvents(memberships.data);
  const assignedEvents = memberships.data?.events ?? [];
  const name = me.data?.name.trim() ?? '';

  const logout = useSignOut(() => {
    router.replace('/');
    router.refresh();
  });

  if (me.isPending) return <span aria-hidden="true" className="block h-10 w-24" />;

  if (!me.data) {
    if (pathname === LOGIN_PATH || pathname === REGISTER_PATH || pathname === FORGOT_PASSWORD_PATH) return null;
    const query = searchParams.toString();
    const here = `${pathname}${query ? `?${query}` : ''}`;
    return (
      <Button asChild variant="ghost" size="sm">
        <Link href={withReturnTo(LOGIN_PATH, here)}>Đăng nhập</Link>
      </Button>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {/* Co lại được (email cắt bằng `truncate`) để header vừa 320px cùng nút chuyển giao diện. */}
          <Button
            variant="ghost"
            size="sm"
            className="max-w-[60vw] min-w-0 shrink font-medium [&>span]:min-w-0"
            aria-label={`Tài khoản: ${accountLabel(me.data)}`}
          >
            <CircleUserRound aria-hidden="true" />
            <span className="truncate">{accountLabel(me.data)}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel data-slot="account-identity" className="flex flex-col gap-0.5 break-all">
            {name ? <span data-slot="account-name">{name}</span> : null}
            {me.data.phone ? (
              <span data-slot="account-phone" className="font-normal text-muted-foreground">
                {me.data.phone}
              </span>
            ) : null}
            {me.data.email ? (
              <span data-slot="account-email" className="font-normal text-muted-foreground">
                {me.data.email}
              </span>
            ) : null}
            {!name && !me.data.phone && !me.data.email ? accountLabel(me.data) : null}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {firstOrganization ? (
            <DropdownMenuItem asChild>
              <Link href={organizationDashboardPath(firstOrganization.organizationId)}>
                <LayoutDashboard aria-hidden="true" />
                Dashboard BTC
              </Link>
            </DropdownMenuItem>
          ) : null}
          {hasAssignedEvents ? (
            <DropdownMenuItem asChild>
              <Link href={ORGANIZATIONS_PATH}>
                <CalendarDays aria-hidden="true" />
                Sự kiện được giao
              </Link>
            </DropdownMenuItem>
          ) : null}
          {assignedEvents.length > 0 ? (
            <DropdownMenuItem onSelect={() => setLeaveEventOpen(true)}>
              <DoorOpen aria-hidden="true" />
              Rời Sự kiện
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => setChangePasswordOpen(true)}>
            <KeyRound aria-hidden="true" />
            Đổi mật khẩu
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={logout.isPending}
            onSelect={(event) => {
              event.preventDefault();
              logout.mutate();
            }}
          >
            <LogOut aria-hidden="true" />
            Đăng xuất
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
      <LeaveEventDialog
        open={leaveEventOpen}
        onOpenChange={setLeaveEventOpen}
        events={assignedEvents}
        initialEventId={preselectedLeaveEvent(assignedEvents, pathname)}
      />
    </>
  );
}
