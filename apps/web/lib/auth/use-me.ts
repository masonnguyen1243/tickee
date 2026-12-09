'use client';

import { useQuery } from '@tanstack/react-query';
import { isMemberAccountMe } from '@tickee/contracts';

import { fetchMe, ME_QUERY_KEY } from './api';

/** Tài khoản đang đăng nhập (`GET /v1/identity/me`), chung cache với mọi nơi khác đọc `ME_QUERY_KEY`. */
export const useMe = () => useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });

/**
 * Đang đăng nhập bằng Tài khoản Thành viên (Story 11.1). Chưa tải `me` → `false` (giao diện Tài khoản Tickee); api vẫn là
 * nơi chặn thật.
 */
export function useIsMemberAccount(): boolean {
  const me = useMe();
  return me.data !== undefined && isMemberAccountMe(me.data);
}
