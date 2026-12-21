import { WifiOff } from 'lucide-react';

/** Câu của `offline-banner` (EXPERIENCE › Giọng với CTV). */
export const OFFLINE_BANNER_TEXT = 'Mất kết nối — chưa quét được';

/**
 * `offline-banner` (UX-DR31, DESIGN.md › Components › status-banner): dải trên cùng Màn quét, trên tên Sự kiện, dính khi
 * cuộn (khung bọc ở `scanner-viewport.tsx`). Màn quét luôn tối nên dùng hằng màu warning bản tối (`warning-bg-dark`,
 * `warning-dark`), không theo theme của trang. Icon mất sóng, `role="status"`. Không có nút đóng: tự ẩn khi có phản hồi
 * hoặc có mạng lại (nơi gọi quyết định). Không tính vào giới hạn chồng banner.
 */
export function OfflineBanner() {
  return (
    <div
      role="status"
      data-slot="offline-banner"
      className="flex items-center gap-2.5 rounded-lg bg-warning-bg-dark p-card-padding text-warning-dark"
    >
      <WifiOff aria-hidden="true" className="size-5 shrink-0" />
      <p className="min-w-0 text-body font-bold wrap-break-word">{OFFLINE_BANNER_TEXT}</p>
    </div>
  );
}
