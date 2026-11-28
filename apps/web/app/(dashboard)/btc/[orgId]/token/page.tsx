import type { Metadata } from 'next';

import { navSection } from '@/lib/organizer/nav';

import { TokenView } from './token-view';

const { label } = navSection('token');

export const metadata: Metadata = { title: `${label} · Tickee`, robots: { index: false, follow: false } };

/**
 * Token của BTC (Story 4.5-a, FR-34): số dư và hạn mức đọc thẳng từ Tingee, không lưu (các lần xem cùng BTC, cùng
 * credential dùng chung lời gọi Tingee đang chạy và kết quả của nó thêm 5 giây sau khi lời gọi xong, chỉ trong bộ nhớ
 * tiến trình api), "Mua thêm Token" mở portal Tingee (chỉ Owner). Owner và Admin (`token.view`); api tự chặn vai khác.
 */
export default function TokenPage() {
  return <TokenView />;
}
