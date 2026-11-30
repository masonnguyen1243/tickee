'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ErrorCode } from '@tickee/contracts';
import { ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactElement } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { Button } from '@/components/ui/button';
import { ADMIN_QUERY_KEY } from '@/lib/admin/api';
import { hasErrorCode } from '@/lib/auth/api';
import { LOGIN_PATH, TOTP_ENROLL_PATH, withReturnTo } from '@/lib/auth/return-to';

/*
 * Cổng quyền dùng chung của khu Quản trị Tingee (`/admin` và trang chi tiết `/admin/bao-cao/:eventId`, Story 7.4-b): cùng
 * trạng thái chặn ở mọi trang, theo lỗi của danh sách (hoặc chi tiết) đang mở.
 */

/**
 * Lỗi làm cả trang đổi trạng thái (không phải lỗi của một thao tác): truy cập từ mạng ngoài dải IP được phép (Story
 * 4.7-a), mất cờ, chưa bật 2FA, hết phiên.
 */
export const isAdminGateError = (error: unknown) =>
  hasErrorCode(error, ErrorCode.ADMIN_IP_NOT_ALLOWED) ||
  hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE) ||
  hasErrorCode(error, ErrorCode.TWO_FACTOR_NOT_ENABLED) ||
  hasErrorCode(error, ErrorCode.UNAUTHENTICATED);

export function AdminLoading() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-40 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

/**
 * Trạng thái chặn theo `error` của danh sách/chi tiết đang mở; `null` khi không chặn. Mạng ngoài dải IP được phép
 * (`ADMIN_IP_NOT_ALLOWED`, api chặn trước mọi kiểm tra quyền) → `empty-state` mạng không được phép; không có cờ →
 * `empty-state` không quyền; có cờ mà chưa bật 2FA → `empty-state` + "Bật xác thực hai lớp" (xong quay về `returnTo`);
 * chưa đăng nhập (`401`) → bỏ cache của khu admin rồi sang đăng nhập, quay về `returnTo` (trang hiện tại).
 * `CONSENT_REQUIRED` do `Providers` chuyển sang màn đồng ý; chưa qua lớp hai do `Providers` mở dialog "Xác thực hai lớp".
 */
export function useAdminGate(error: unknown, returnTo: string): ReactElement | null {
  const router = useRouter();
  const queryClient = useQueryClient();
  const unauthenticated = hasErrorCode(error, ErrorCode.UNAUTHENTICATED);
  useEffect(() => {
    if (!unauthenticated) return;
    // Bỏ cache để quay lại sau đăng nhập thì tải mới, không giữ lỗi 401 cũ.
    queryClient.removeQueries({ queryKey: ADMIN_QUERY_KEY });
    router.replace(withReturnTo(LOGIN_PATH, returnTo));
  }, [unauthenticated, queryClient, router, returnTo]);

  // Api chặn theo IP trước mọi kiểm tra quyền: mạng không được phép thì không có gì khác để làm trên trang.
  if (hasErrorCode(error, ErrorCode.ADMIN_IP_NOT_ALLOWED)) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Bạn đang truy cập từ mạng không được phép."
        description="Kết nối mạng được cấp quyền của Tingee rồi tải lại trang."
      />
    );
  }
  if (hasErrorCode(error, ErrorCode.FORBIDDEN_ROLE)) {
    return (
      <EmptyState
        icon={ShieldX}
        title="Bạn không có quyền vào trang này."
        description="Trang này chỉ dành cho Quản trị Tingee."
      />
    );
  }
  if (hasErrorCode(error, ErrorCode.TWO_FACTOR_NOT_ENABLED)) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Bật xác thực hai lớp để vào trang quản trị."
        description="Quản trị Tingee bắt buộc bật xác thực hai lớp. Bật xong bạn sẽ quay lại đây."
        action={
          <Button asChild>
            <Link href={withReturnTo(TOTP_ENROLL_PATH, returnTo)}>Bật xác thực hai lớp</Link>
          </Button>
        }
      />
    );
  }
  // 401 chuyển sang đăng nhập ở effect trên; CONSENT_REQUIRED do `Providers` chuyển sang màn đồng ý.
  if (unauthenticated || hasErrorCode(error, ErrorCode.CONSENT_REQUIRED)) return <AdminLoading />;
  return null;
}
