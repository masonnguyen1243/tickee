'use client';

import { useQuery } from '@tanstack/react-query';
import { landingOf } from '@tickee/contracts';
import { Building2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { messageOf } from '@/lib/api/message-of';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import { landingPath } from '@/lib/organizer/viewer';

import { BuyerGate, BuyerSkeleton } from '../../(buyer)/buyer-gate';

import { AssignedEventList } from './assigned-events';

function Content() {
  const router = useRouter();
  const memberships = useQuery({ queryKey: MEMBERSHIPS_QUERY_KEY, queryFn: ({ signal }) => fetchMemberships(signal) });
  const logout = useSignOut(() => {
    router.replace('/');
    router.refresh();
  });
  // Trang đích theo quyền (`landingOf`): BTC đầu tiên của Owner, Sự kiện duy nhất được giao (tab đầu tiên có quyền, hoặc
  // Màn quét khi chỉ Soát vé); danh sách và trạng thái rỗng hiện ngay tại đây.
  const landing = memberships.data ? landingOf(memberships.data) : null;
  const target = landing ? landingPath(landing) : null;

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  if (memberships.isError) {
    return (
      <div className="pt-2">
        <StatusBanner
          tone="danger"
          title="Chưa tải được danh sách BTC"
          description={messageOf(memberships.error)}
          action={
            <Button type="button" variant="link" size="sm" loading={memberships.isFetching} onClick={() => void memberships.refetch()}>
              Thử lại
            </Button>
          }
        />
      </div>
    );
  }
  if (!memberships.data || !landing || target) return <BuyerSkeleton />;

  if (landing.kind === 'list') {
    return (
      <div className="flex flex-col gap-section pt-2">
        <PageHeading eyebrow="Tickee" title="Sự kiện được giao" />
        <AssignedEventList events={memberships.data.events} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-section pt-2">
      <EmptyState
        icon={Building2}
        title="Tài khoản này chưa thuộc ban tổ chức nào"
        description="Nếu bạn được mời quản lý một BTC hoặc soát vé, hãy mở lại link mời đã nhận qua email hoặc từ BTC."
        action={
          <Button type="button" variant="secondary" loading={logout.isPending} onClick={() => logout.mutate()}>
            Đăng xuất
          </Button>
        }
      />
      {logout.isError ? <StatusBanner tone="danger" title="Chưa đăng xuất được. Vui lòng thử lại." /> : null}
    </div>
  );
}

/**
 * Trang đích `/btc` sau khi đã đăng nhập (Story 10.4, UX-DR34): Owner → BTC đầu tiên; không là Owner mà có Sự kiện được
 * giao → vào thẳng Sự kiện duy nhất, hoặc danh sách "Sự kiện được giao" nhóm theo BTC; không có gì → trạng thái rỗng "Tài
 * khoản này chưa thuộc ban tổ chức nào". Tải lỗi → banner "Thử lại".
 */
export function NoOrganization() {
  return (
    <BuyerGate>
      <Content />
    </BuyerGate>
  );
}
