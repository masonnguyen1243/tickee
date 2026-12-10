'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { clearLeftEvents } from '@/lib/organizer/left-events';

import { signOut } from './api';
import { clearGroupGrants } from './reauth';

/**
 * Đăng xuất: hủy session ở server, xóa toàn bộ cache của tài khoản rồi gọi `onSignedOut` (nơi gọi tự điều hướng).
 * Cache xóa trước khi điều hướng để trang đích không thấy dữ liệu của tài khoản cũ. Lỗi: nơi gọi tự báo, qua
 * `onError` hoặc `mutation.error`.
 */
export function useSignOut(onSignedOut: () => void, options: { onError?: (error: unknown) => void } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      queryClient.clear();
      clearGroupGrants();
      // Dấu "vừa tự rời Sự kiện" là của tài khoản vừa đăng xuất (Story 10.5-b).
      clearLeftEvents();
      onSignedOut();
    },
    onError: options.onError,
  });
}
