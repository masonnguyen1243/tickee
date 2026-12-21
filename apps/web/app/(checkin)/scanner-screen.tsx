import type { ReactNode } from 'react';

/**
 * `scanner-screen` (DESIGN.md › Soát vé, Story 12.6): `<main>` của Màn quét, cột `content-max-buyer` căn giữa, cao tối thiểu
 * hết màn, padding safe-area ở cả bốn phía. Luôn nền mực, không theo theme của app: `data-theme="dark"` cục bộ để
 * component con lấy token tối; nền `scanner-screen` (= `ink`, không có bản tối) thay vì `--stage`, vốn thành `ink-dark`
 * dưới phạm vi tối. `text-foreground` bắt buộc: `body` đã tính màu chữ theo theme của trang, con cháu kế thừa giá trị đó
 * chứ không phải biến. `globals.css` phủ nền mực ra cả phần ngoài cột 480px (`body:has(…)`), trừ bản mẫu nằm trong một
 * mục của `/ui-kit` (`[data-kit-key]`). Dùng ở layout `(checkin)` và `/ui-kit` (Story 12.15-b).
 */
export function ScannerScreen({ children }: { children: ReactNode }) {
  return (
    <main
      data-theme="dark"
      data-slot="scanner-screen"
      className="mx-auto flex min-h-dvh w-full max-w-content-max-buyer flex-col bg-scanner-screen pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-foreground"
    >
      {children}
    </main>
  );
}
