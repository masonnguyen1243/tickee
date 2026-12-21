import { StageBlock } from '@/components/tickee/stage-block';

import { Reveal } from './reveal';

/** Số liệu nổi bật: chỉ điều sản phẩm làm thật (PRD), không số khách hàng hay số vé. */
const STATS = [
  { value: '0', title: 'ngày giữ tiền', body: 'Tiền vào thẳng tài khoản của bạn, không qua ví trung gian.' },
  { value: '0', title: 'lần đối soát tay', body: 'Đơn tự khớp với giao dịch ngân hàng.' },
  { value: '1', title: 'đường link để bán', body: 'Gửi vào nhóm Zalo, Facebook là xong.' },
  { value: '4', title: 'bước để mở bán', body: 'Thông tin · Hạng vé · Form mua · Mở bán.' },
];

/**
 * `landing-stat` (DESIGN.md › Landing, Story 12.7): một khối mực 4 cột (gộp 4 thẻ rời, người dùng chốt 15/12), thuần hiển
 * thị nên không nhấc khi hover; mỗi cột hiện dần khi cuộn tới (`Reveal`, lệch 80ms). Mỗi cột giữ
 * `data-slot="landing-stat"` (e2e đếm 4) và `data-surface="ink"` (cùng biến với khối). Tiêu đề của section nằm ngoài khối,
 * ở trang. Dùng ở trang Landing và `/ui-kit` (Story 12.15-b).
 */
export function LandingStats() {
  return (
    <StageBlock className="px-6 py-8 md:px-12 md:py-10">
      <ul role="list" className="grid grid-cols-1 gap-x-grid-gap-wide gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map(({ value, title, body }, index) => (
          <li key={title}>
            <Reveal delay={index * 80} className="h-full">
              <div data-slot="landing-stat" data-surface="ink" className="flex h-full flex-col gap-2">
                <span className="text-display-stat text-ink-accent">{value}</span>
                <span className="block text-display-light text-[28px]/[1.15]">{title}</span>
                <span className="text-body-sm text-stage-muted">{body}</span>
              </div>
            </Reveal>
          </li>
        ))}
      </ul>
    </StageBlock>
  );
}
