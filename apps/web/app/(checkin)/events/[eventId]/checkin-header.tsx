'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';

import { AccountMenu } from '@/components/tickee/account-menu';
import { ORGANIZATIONS_PATH } from '@/lib/auth/return-to';
import { useMe } from '@/lib/auth/use-me';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';

/*
 * Đỉnh Màn quét (Story 11.1): tên Sự kiện và menu tài khoản (Tài khoản Thành viên không có `SiteHeader` nào khác để đăng
 * xuất). Tài khoản có nhiều hơn một Sự kiện được giao: chạm tên Sự kiện về trang "Sự kiện được giao" (`/btc`).
 */

/**
 * Tên Sự kiện ở đỉnh Màn quét (`text-h3`: kiểu chữ `h3`, phần tử vẫn là `h1`; DESIGN.md › Soát vé › scanner-screen); là
 * link về "Sự kiện được giao" khi tài khoản được giao nhiều hơn một Sự kiện.
 */
export function CheckinEventTitle({ eventName }: { eventName: string }) {
  const me = useMe();
  // Chung khóa và điều kiện với `AccountMenu`: một lần tải.
  const memberships = useQuery({
    queryKey: MEMBERSHIPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemberships(signal),
    enabled: Boolean(me.data?.consentedAt),
  });
  const several = (memberships.data?.events.length ?? 0) > 1;
  if (!several) return <h1 className="min-w-0 text-h3 wrap-break-word">{eventName}</h1>;
  return (
    <h1 className="min-w-0 text-h3 wrap-break-word">
      <Link
        href={ORGANIZATIONS_PATH}
        data-slot="checkin-event-title-link"
        aria-label={`${eventName}. Về Sự kiện được giao`}
        className="inline-flex items-start gap-1 rounded-sm underline-offset-4 hover:underline"
      >
        {/* Canh giữa dòng đầu của tiêu đề `text-h3` (cao 28px). */}
        <ChevronLeft aria-hidden="true" className="mt-1 size-5 shrink-0" />
        <span>{eventName}</span>
      </Link>
    </h1>
  );
}

/**
 * Menu tài khoản của Màn quét (dùng `useSearchParams` nên nằm trong `Suspense`): nút chỉ còn icon (tên vẫn là tên truy cập)
 * để tên Sự kiện và số đã check-in giữ đủ chỗ ở 320px.
 */
export function CheckinAccountMenu() {
  return (
    <div data-slot="checkin-account-menu" className="flex shrink-0 items-center [&_button>span]:sr-only">
      <Suspense fallback={null}>
        <AccountMenu />
      </Suspense>
    </div>
  );
}

/** Đỉnh các màn trước camera của Màn quét: tên Sự kiện và menu tài khoản. */
export function CheckinHeader({ eventName }: { eventName: string }) {
  return (
    <header className="flex items-start justify-between gap-stack px-gutter-mobile pt-2 pb-3">
      <CheckinEventTitle eventName={eventName} />
      <CheckinAccountMenu />
    </header>
  );
}
