'use client';

import { useQuery } from '@tanstack/react-query';
import { organizationDashboardPath } from '@tickee/contracts';
import { Building2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { messageOf } from '@/lib/api/message-of';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';

import { BuyerGate, BuyerSkeleton } from '../../(buyer)/buyer-gate';

function Content() {
  const router = useRouter();
  const memberships = useQuery({ queryKey: MEMBERSHIPS_QUERY_KEY, queryFn: ({ signal }) => fetchMemberships(signal) });
  const logout = useSignOut(() => {
    router.replace('/');
    router.refresh();
  });
  const first = memberships.data?.[0];

  useEffect(() => {
    if (first) router.replace(organizationDashboardPath(first.organizationId));
  }, [first, router]);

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
  if (!memberships.data || first) return <BuyerSkeleton />;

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

/** Trạng thái rỗng "Tài khoản này chưa thuộc ban tổ chức nào" (CTV soát vé, Admin đã bị gỡ), sau khi đã đăng nhập. */
export function NoOrganization() {
  return (
    <BuyerGate>
      <Content />
    </BuyerGate>
  );
}
