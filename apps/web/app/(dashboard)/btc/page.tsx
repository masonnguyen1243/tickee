import type { Metadata } from 'next';

import { SiteHeader } from '@/components/tickee/site-header';

import { NoOrganization } from './no-organization';

export const metadata: Metadata = { title: 'Ban tổ chức · Tickee', robots: { index: false, follow: false } };

/**
 * `/btc`: trang đích theo quyền. Owner thì chuyển tới BTC đầu tiên; người được gán vào Sự kiện thì vào thẳng Sự kiện
 * duy nhất hoặc thấy danh sách "Sự kiện được giao" (Story 10.4); không có gì thì hiện trạng thái rỗng (Owner cũ: "Bạn không
 * còn là Owner của BTC nào."; BTC chỉ được tạo cùng lúc đăng ký tài khoản). Một cột với header như bề mặt công khai.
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
