import type { Metadata } from 'next';

import { SiteHeader } from '@/components/tickee/site-header';

import { NoOrganization } from './no-organization';

export const metadata: Metadata = { title: 'Ban tổ chức · Tickee', robots: { index: false, follow: false } };

/**
 * `/btc`: lối vào của tài khoản không biết BTC nào. Có BTC thì chuyển tới BTC đầu tiên; không thuộc BTC nào thì hiện
 * trạng thái rỗng (BTC chỉ được tạo cùng lúc đăng ký tài khoản). Một cột với header như bề mặt công khai.
 */
export default function OrganizationsEntryPage() {
  return (
    <div className="scrollbar-balance">
      <div className="mx-auto w-full max-w-content-max-buyer px-gutter-mobile">
        <SiteHeader />
        <main className="pb-section">
          <NoOrganization />
        </main>
      </div>
    </div>
  );
}
