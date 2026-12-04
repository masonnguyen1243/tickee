'use client';

import type { QueryClient } from '@tanstack/react-query';
import type { PayoutAccountOverview } from '@tickee/contracts';

import { refreshEventSaleStatus } from '@/lib/event/sale-status';
import { payoutAccountQueryKey } from '@/lib/organizer/api';
import { bankDisplayName } from '@/lib/organizer/bank-names';
import { statusNoticesQueryKey } from '@/lib/reporting/api';

/** Lỗi nhà cung cấp thanh toán (mã `PAYMENT_PROVIDER_UNAVAILABLE`). */
export const PROVIDER_DOWN = 'Chưa kết nối được dịch vụ thanh toán. Thử lại sau ít phút.';
export const VIETINBANK = 'Chưa hỗ trợ VietinBank';
/** Cửa sổ liên kết đóng, ngân hàng từ chối, hoặc tài khoản chưa xác nhận được sau khi liên kết. */
export const LINK_INCOMPLETE = 'Liên kết chưa xong.';
/** Script của cửa sổ liên kết không tải được. */
export const WINDOW_UNAVAILABLE = 'Chưa mở được cửa sổ liên kết. Kiểm tra kết nối rồi thử lại.';

/**
 * Đọc lại tổng quan, dải banner và nhãn trạng thái bán của Sự kiện (Story 4.2-c).
 */
export function refreshOverview(queryClient: QueryClient, orgId: string) {
  void queryClient.invalidateQueries({ queryKey: payoutAccountQueryKey(orgId), exact: true });
  void queryClient.invalidateQueries({ queryKey: statusNoticesQueryKey(orgId) });
  void refreshEventSaleStatus(queryClient, orgId);
}

/**
 * Tổng quan mới do api trả (liên kết xong, hủy liên kết, đặt mặc định) thay cache; dải banner và nhãn trạng thái bán của
 * Sự kiện (Story 4.2-c) đọc lại. Hủy lần đọc tổng quan đang chạy trước: nó có thể về sau và ghi đè bằng dữ liệu cũ.
 */
export async function applyOverview(queryClient: QueryClient, orgId: string, overview: PayoutAccountOverview) {
  await queryClient.cancelQueries({ queryKey: payoutAccountQueryKey(orgId), exact: true });
  queryClient.setQueryData(payoutAccountQueryKey(orgId), overview);
  void queryClient.invalidateQueries({ queryKey: statusNoticesQueryKey(orgId) });
  void refreshEventSaleStatus(queryClient, orgId);
}

export const accountLabel = (account: { bankBin?: string; bankName: string; accountLast4: string }) =>
  `${bankDisplayName(account)} •••• ${account.accountLast4}`;

export const cardClass = 'flex flex-col gap-stack rounded-lg bg-card p-card-padding shadow-card';

export function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-stack">
      <span className="sr-only">Đang tải</span>
      <div aria-hidden="true" className="h-48 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
