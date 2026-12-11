'use client';

import { useQuery } from '@tanstack/react-query';
import { AccountKind, isMemberAccountMe, landingOf } from '@tickee/contracts';
import { Building2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { EmptyState } from '@/components/tickee/empty-state';
import { PageHeading } from '@/components/tickee/page-heading';
import { StatusBanner } from '@/components/tickee/status-banner';
import { Button } from '@/components/ui/button';
import { messageOf } from '@/lib/api/message-of';
import { fetchMe, ME_QUERY_KEY } from '@/lib/auth/api';
import { useSignOut } from '@/lib/auth/use-sign-out';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import { landingPath } from '@/lib/organizer/viewer';

import { BuyerGate, BuyerSkeleton } from '../../(buyer)/buyer-gate';

import { AssignedEventList } from './assigned-events';

function Content() {
  const router = useRouter();
  const memberships = useQuery({ queryKey: MEMBERSHIPS_QUERY_KEY, queryFn: ({ signal }) => fetchMemberships(signal) });
  // `BuyerGate` đã tải `me` (cùng khóa): chỉ đọc cache để chọn câu của trạng thái rỗng.
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  const memberAccount = me.data !== undefined && isMemberAccountMe(me.data);
  // Owner cũ (Story 11.5): mọi đăng ký tự phục vụ tạo BTC, nên `owner_account` không còn BTC nào là người đã chuyển quyền
  // Owner đi. Không có đường tạo BTC thứ hai: chỉ còn "Đăng xuất".
  const formerOwner = me.data?.kind === AccountKind.OWNER_ACCOUNT;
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
        <AssignedEventList events={memberships.data.events} grouped={!memberAccount} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-section pt-2">
      <EmptyState
        icon={Building2}
        title={
          memberAccount
            ? 'Bạn chưa được giao Sự kiện nào'
            : formerOwner
              ? 'Bạn không còn là Owner của BTC nào.'
              : 'Tài khoản này chưa thuộc ban tổ chức nào'
        }
        description={memberAccount ? 'Liên hệ BTC đã cấp tài khoản cho bạn.' : undefined}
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
 * giao → vào thẳng Sự kiện duy nhất, hoặc danh sách "Sự kiện được giao" nhóm theo BTC; không có gì → trạng thái rỗng:
 * Owner cũ (`kind = owner_account`, đã chuyển quyền BTC duy nhất, Story 11.5) "Bạn không còn là Owner của BTC nào.";
 * tài khoản khác "Tài khoản này chưa thuộc ban tổ chức nào" (không còn câu về link mời). Mọi biến thể có "Đăng xuất".
 * Tài khoản Thành viên (Story 11.1): danh sách không nhóm theo BTC (một BTC), trạng
 * thái rỗng "Bạn chưa được giao Sự kiện nào. Liên hệ BTC đã cấp tài khoản cho bạn." + "Đăng xuất". Tải lỗi → banner
 * "Thử lại".
 */
export function NoOrganization() {
  return (
    <BuyerGate>
      <Content />
    </BuyerGate>
  );
}
