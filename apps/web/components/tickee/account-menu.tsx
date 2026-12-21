'use client';

import { useQuery } from '@tanstack/react-query';
import { isMemberAccountMe, organizationDashboardPath, type MemberAccountMe } from '@tickee/contracts';
import { CalendarDays, CircleUserRound, KeyRound, LayoutDashboard, LogOut, SunMoon } from 'lucide-react';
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
import { toggleTheme } from '@/lib/theme';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import { landsOnAssignedEvents } from '@/lib/organizer/viewer';

import { ChangePasswordDialog } from './change-password-dialog';

/**
 * Menu tài khoản ở header. Chưa đăng nhập: link "Đăng nhập" (kèm `returnTo` là trang hiện tại).
 * Đã đăng nhập: tên gọi của tài khoản trên nút (email, không có thì số điện thoại), trong menu có tên, số điện thoại và email nếu có, lối vào dashboard ("Dashboard BTC" mở BTC
 * đầu tiên; chưa là Owner của BTC nào thì không có mục này; không là Owner mà có Sự kiện được giao thì có "Sự kiện được
 * giao" mở trang đích `/btc`, Story 10.4), "Đổi mật khẩu" và "Đăng xuất" (hủy session ở server, xóa cache, về trang
 * chủ). "Rời Sự kiện" đã gỡ ở Story 11.5: chỉ Owner thu hồi.
 * Tài khoản Thành viên (Story 11.1): nút mang tên hiển thị; menu chỉ có tên hiển thị, tên đăng nhập, "Chuyển giao diện"
 * và "Đăng xuất" (không đổi mật khẩu, không rời Sự kiện, không lối vào BTC).
 * Đặt trong `<Suspense>` vì dùng `useSearchParams`.
 */
export function AccountMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  // Chỉ hỏi khi đã đồng ý NĐ 13 (chưa đồng ý thì api trả CONSENT_REQUIRED và chuyển trang).
  const memberships = useQuery({
    queryKey: MEMBERSHIPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemberships(signal),
    enabled: Boolean(me.data?.consentedAt),
  });
  const firstOrganization = memberships.data?.organizations[0];
  const hasAssignedEvents = memberships.data !== undefined && landsOnAssignedEvents(memberships.data);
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
    // `button-secondary` sm (DESIGN.md › `site-header`), vẫn là link. Nút mở menu khi đã đăng nhập giữ `ghost`.
    // Trong thanh mực (`data-surface="ink"`: topbar Dashboard, Quản trị) `button-secondary` là mảng trắng lạc khối, nên
    // đổi sang kiểu `button-outline` trên mực (Story 12.14-b): nền trong, viền 1.5px và chữ `foreground` của khối
    // (`ink-foreground`), hover `accent` của khối (`ink-border`). Header sáng (Landing, trang công khai) giữ `secondary`.
    return (
      <Button
        asChild
        variant="secondary"
        size="sm"
        className="in-data-[surface=ink]:border-[1.5px] in-data-[surface=ink]:border-foreground in-data-[surface=ink]:bg-transparent in-data-[surface=ink]:text-foreground in-data-[surface=ink]:hover:bg-accent in-data-[surface=ink]:hover:text-accent-foreground"
      >
        <Link href={withReturnTo(LOGIN_PATH, here)}>Đăng nhập</Link>
      </Button>
    );
  }

  if (isMemberAccountMe(me.data)) {
    return <MemberAccountMenu me={me.data} signingOut={logout.isPending} onSignOut={() => logout.mutate()} />;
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
    </>
  );
}

/** Menu tài khoản của Tài khoản Thành viên (Story 11.1, EXPERIENCE.md): tên hiển thị, tên đăng nhập, giao diện, đăng xuất. */
export function MemberAccountMenu({
  me,
  signingOut,
  onSignOut,
}: {
  me: MemberAccountMe;
  signingOut: boolean;
  onSignOut: () => void;
}) {
  const label = accountLabel(me);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="max-w-[60vw] min-w-0 shrink font-medium [&>span]:min-w-0"
          aria-label={`Tài khoản: ${label}`}
        >
          <CircleUserRound aria-hidden="true" />
          <span className="truncate">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel data-slot="account-identity" className="flex flex-col gap-0.5 break-all">
          <span data-slot="account-name">{me.displayName.trim() || me.username}</span>
          <span data-slot="account-username" className="font-mono font-normal text-muted-foreground">
            {me.username}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            toggleTheme();
          }}
        >
          <SunMoon aria-hidden="true" />
          Chuyển giao diện
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={signingOut}
          onSelect={(event) => {
            event.preventDefault();
            onSignOut();
          }}
        >
          <LogOut aria-hidden="true" />
          Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
