'use client';

import { ORDER_ACCESS_PARAM } from '@tickee/contracts';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { orderAccessOf, rememberOrderAccess } from '@/lib/order/access';

import { BuyerGate, BuyerSkeleton } from '../../buyer-gate';

import { OrderView } from './order-view';

/**
 * Lối vào Trang Đơn. Link có mã truy cập (`?k=…`: link sau khi đặt, link trong email Vé, `returnUrl` của Tingee) hoặc
 * máy này còn nhớ mã của Đơn → mở Đơn không cần đăng nhập. Không có mã → Trang Đơn của tài khoản (`BuyerGate`: chưa đăng
 * nhập thì sang đăng nhập). Quyết định sau khi mount (mã đã nhớ nằm ở `localStorage`, server không đọc được).
 */
export function OrderEntry({ code }: { code: string }) {
  const token = useSearchParams().get(ORDER_ACCESS_PARAM);
  const [access, setAccess] = useState<'unknown' | 'token' | 'session'>('unknown');
  useEffect(() => {
    rememberOrderAccess(code, token);
    setAccess(orderAccessOf(code) !== null ? 'token' : 'session');
  }, [code, token]);

  if (access === 'unknown') return <BuyerSkeleton />;
  if (access === 'token') return <OrderView code={code} />;
  return (
    <BuyerGate>
      <OrderView code={code} />
    </BuyerGate>
  );
}
