'use client';

import { ORDER_ACCESS_PARAM } from '@tickee/contracts';
import { MailOpen } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { orderAccessOf, rememberOrderAccess } from '@/lib/order/access';

import { BuyerSkeleton } from '../../buyer-gate';

import { OrderView } from './order-view';

/**
 * Lối vào Trang Đơn. Người mua không đăng nhập (spec 6.8): Đơn chỉ mở bằng mã truy cập, từ link (`?k=…`: link sau khi
 * đặt, link trong email Vé, `returnUrl` của nhà cung cấp thanh toán) hoặc từ mã máy này còn nhớ. Không có mã → trạng
 * thái trung tính "Mở đơn bằng link trong email xác nhận", không chuyển sang đăng nhập. Quyết định sau khi mount (mã
 * đã nhớ nằm ở `localStorage`, server không đọc được).
 */
export function OrderEntry({ code }: { code: string }) {
  const token = useSearchParams().get(ORDER_ACCESS_PARAM);
  const [access, setAccess] = useState<'unknown' | 'token' | 'none'>('unknown');
  useEffect(() => {
    rememberOrderAccess(code, token);
    setAccess(orderAccessOf(code) !== null ? 'token' : 'none');
  }, [code, token]);

  if (access === 'unknown') return <BuyerSkeleton />;
  if (access === 'token') return <OrderView code={code} />;
  return (
    <EmptyState
      icon={MailOpen}
      title="Mở đơn bằng link trong email xác nhận"
      description="Link trong email Tickee gửi cho bạn khi đặt vé có mã riêng để mở đơn này."
    />
  );
}
