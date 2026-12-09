import type { QueryClient } from '@tanstack/react-query';

import { DEFAULT_RETURN_TO, ORGANIZATIONS_PATH } from '@/lib/auth/return-to';

import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from './api';
import { landsOnAssignedEvents } from './viewer';

/**
 * Đích sau khi đăng nhập không kèm `returnTo` (Story 10.4): tài khoản không là Owner của BTC nào mà có Sự kiện được giao
 * → trang đích `/btc` (vào thẳng Sự kiện duy nhất, hoặc danh sách "Sự kiện được giao"); còn lại → trang chủ như trước.
 * Không đọc được memberships (lỗi mạng, chưa đồng ý NĐ 13…) → trang chủ; không thử lại để không giữ chân người vừa đăng
 * nhập.
 */
export async function landingAfterSignIn(queryClient: QueryClient): Promise<string> {
  try {
    const memberships = await queryClient.fetchQuery({
      queryKey: MEMBERSHIPS_QUERY_KEY,
      queryFn: ({ signal }) => fetchMemberships(signal),
      retry: false,
    });
    return landsOnAssignedEvents(memberships) ? ORGANIZATIONS_PATH : DEFAULT_RETURN_TO;
  } catch {
    return DEFAULT_RETURN_TO;
  }
}
