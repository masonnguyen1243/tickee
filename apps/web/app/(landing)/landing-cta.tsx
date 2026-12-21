'use client';

import { useQuery } from '@tanstack/react-query';
import { isMemberAccountMe, organizationDashboardPath } from '@tickee/contracts';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { fetchMe, ME_QUERY_KEY } from '@/lib/auth/api';
import { ORGANIZATIONS_PATH, REGISTER_PATH } from '@/lib/auth/return-to';
import { fetchMemberships, MEMBERSHIPS_QUERY_KEY } from '@/lib/organizer/api';
import { landsOnAssignedEvents } from '@/lib/organizer/viewer';

const JOIN_LABEL = 'Bắt đầu bán vé';

/**
 * CTA chính của landing (hero và cuối trang). Mặc định (SSR, khách, `me` chưa tải xong) → `/dang-ky` (tạo tài khoản và
 * BTC). Đã đăng nhập mà chưa có BTC hoặc không hỏi được memberships → `/btc` (trạng thái "chưa thuộc ban tổ chức nào";
 * màn đó tự lo đồng ý NĐ 13). Là Owner của một BTC → "Vào dashboard" BTC đầu tiên. Không là Owner mà có Sự kiện được giao
 * (Story 10.4) → "Vào Sự kiện được giao", tới trang đích `/btc`. Tài khoản Thành viên (Story 11.1) → "Vào trang làm việc",
 * tới `/btc`. Query trùng khóa và điều kiện với `AccountMenu` nên dùng chung cache.
 * Lỗi tải không hiện gì, giữ đích theo trạng thái biết được.
 * `variant`, `size` chỉ là trình bày, chuyển thẳng xuống `Button` (Story 12.7): hero `primary` lg (chanh trên khối mực),
 * khối chanh cuối trang `primary-on-light` (`button-ink`) cao 60 bằng `h-*` của nơi gọi. Nơi gọi đó truyền `size={null}`
 * (bỏ lớp cỡ của `Button`), có từ khi `cn()` chưa gộp được `h-*` với lớp token spacing; từ Story 12.14-a gộp được, giữ.
 */
export function LandingCta({
  className,
  variant = 'primary',
  size = 'lg',
}: {
  className?: string;
  variant?: 'primary' | 'primary-on-light';
  size?: 'lg' | null;
}) {
  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: ({ signal }) => fetchMe(signal) });
  const memberships = useQuery({
    queryKey: MEMBERSHIPS_QUERY_KEY,
    queryFn: ({ signal }) => fetchMemberships(signal),
    enabled: Boolean(me.data?.consentedAt),
  });
  const firstOrganization = memberships.data?.organizations[0];

  let href: string = REGISTER_PATH;
  let label = JOIN_LABEL;
  if (me.data) {
    if (isMemberAccountMe(me.data)) {
      // Tài khoản Thành viên (Story 11.1): không đăng ký, không BTC riêng; trang đích `/btc` theo Sự kiện được giao.
      href = ORGANIZATIONS_PATH;
      label = 'Vào trang làm việc';
    } else if (firstOrganization) {
      href = organizationDashboardPath(firstOrganization.organizationId);
      label = 'Vào dashboard';
    } else {
      href = ORGANIZATIONS_PATH;
      if (memberships.data && landsOnAssignedEvents(memberships.data)) label = 'Vào Sự kiện được giao';
    }
  }

  return (
    <Button asChild variant={variant} size={size} className={className}>
      <Link href={href}>{label}</Link>
    </Button>
  );
}
