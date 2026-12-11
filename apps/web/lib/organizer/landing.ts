import type { QueryClient } from '@tanstack/react-query';
import { isMemberAccountMe } from '@tickee/contracts';

import { fetchMe, ME_QUERY_KEY } from '@/lib/auth/api';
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
    // Tài khoản Thành viên (Story 11.1) không có trang chủ riêng: luôn tới trang đích `/btc` (kể cả khi chưa được giao gì).
    const me = await queryClient.fetchQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal), retry: false });
    if (isMemberAccountMe(me)) return ORGANIZATIONS_PATH;
  } catch {
    // Không đọc được `me`: theo memberships như trước.
  }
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
