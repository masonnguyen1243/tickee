import { CalendarX } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';

import { EmptyState } from './empty-state';

/**
 * "Không tìm thấy Sự kiện": một trang cho Sự kiện không tồn tại, của BTC khác, hoặc không được giao cho người xem (Story
 * 10.4: không lộ Sự kiện nào có thật). `scope` `organization`: trong dashboard một BTC, `backHref` là danh sách Sự kiện của
 * BTC đó. `account`: ngoài mọi BTC (URL của BTC mà tài khoản không có gì), `backHref` là trang đích `/btc`.
 */
export function EventNotFound({ backHref, scope = 'organization' }: { backHref: string; scope?: 'organization' | 'account' }) {
  const inOrganization = scope === 'organization';
  return (
    <EmptyState
      icon={CalendarX}
      title="Không tìm thấy Sự kiện này."
      description={
        inOrganization
          ? 'Sự kiện không tồn tại hoặc không thuộc BTC này.'
          : 'Sự kiện không tồn tại hoặc tài khoản này không có quyền ở Sự kiện đó.'
      }
      className="rounded-xl bg-card px-card-padding shadow-card"
      action={
        <Button asChild variant="primary" size="sm">
          <Link href={backHref}>{inOrganization ? 'Về danh sách Sự kiện' : 'Về trang của bạn'}</Link>
        </Button>
      }
    />
  );
}
