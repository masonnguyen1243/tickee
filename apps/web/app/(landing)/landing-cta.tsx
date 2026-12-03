'use client';

import { useQuery } from '@tanstack/react-query';
import { organizationDashboardPath } from '@tickee/contracts';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { fetchMe, ME_QUERY_KEY } from '@/lib/auth/api';
import { ORGANIZATIONS_PATH, REGISTER_PATH } from '@/lib/auth/return-to';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';

const JOIN_LABEL = 'Bắt đầu bán vé';

/**
 * CTA chính của landing (hero và cuối trang). Mặc định (SSR, khách, `me` chưa tải xong) → `/dang-ky` (tạo tài khoản và
 * BTC). Đã đăng nhập mà chưa có BTC hoặc không hỏi được memberships → `/btc` (trạng thái "chưa thuộc ban tổ chức nào";
 * màn đó tự lo đồng ý NĐ 13). Đã thuộc BTC → "Vào dashboard" BTC đầu tiên. Query trùng khóa và điều kiện với `AccountMenu` nên dùng chung cache.
 * Lỗi tải không hiện gì, giữ đích theo trạng thái biết được.
 */
export function LandingCta({ className }: { className?: string }) {
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  const memberships = useQuery({
    queryKey: MEMBERSHIPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemberships(signal),
    enabled: Boolean(me.data?.consentedAt),
  });
  const firstOrganization = memberships.data?.[0];

  let href: string = REGISTER_PATH;
  let label = JOIN_LABEL;
  if (me.data) {
    if (firstOrganization) {
      href = organizationDashboardPath(firstOrganization.organizationId);
      label = 'Vào dashboard';
    } else {
      href = ORGANIZATIONS_PATH;
    }
  }

  return (
    <Button asChild variant="primary" className={className}>
      <Link href={href}>{label}</Link>
    </Button>
  );
}
