import type { Metadata } from 'next';

import { Suspense } from 'react';

import { BuyerSkeleton } from '../../buyer-gate';

import { OrderEntry } from './order-entry';

export const metadata: Metadata = { title: 'Đơn của bạn · Tickee', robots: { index: false, follow: false } };

type OrderPageProps = { params: Promise<{ code: string }> };

/**
 * Trang Đơn `/orders/{code}` (Story 3.2): mở bằng mã truy cập của Đơn trên link (`?k=…`, không cần đăng nhập; không có mã thì
 * `OrderEntry` hướng về link trong email); Đơn tải ở trình duyệt. Đơn
 * có phí đang chờ hiện màn thanh toán (Story 3.4); đây cũng là `returnUrl` khi Tingee đưa Người mua quay về. Story 3.7
 * tự chuyển trạng thái theo thời gian thực.
 */
export default async function OrderPage({ params }: OrderPageProps) {
  const { code } = await params;
  return (
    <Suspense fallback={<BuyerSkeleton />}>
      <OrderEntry code={code} />
    </Suspense>
  );
}
