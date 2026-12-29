---
title: 'Bỏ header khỏi luồng mua vé của Người mua'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Trang mua vé `/e/{slug}` và các bước sau của Người mua đang có header chung (wordmark, nút đăng nhập/menu tài
khoản, nút sáng/tối). Người mua không cần đăng nhập, nên nút đăng nhập ở đây gây nhiễu.

**Approach:** Bỏ cả header (wordmark, đăng nhập/tài khoản, nút sáng/tối) ở cả luồng mua vé: trang Sự kiện `/e/{slug}`,
Checkout, Trang Đơn `/orders/{code}`, xem vé `/xem-ve`. Giao diện sáng/tối ở các trang này theo thiết lập máy hoặc lựa
chọn đã lưu. Trang đăng nhập, đăng ký, đồng ý, chính sách giữ header.

Quyết định (Mason, 29/12/2026): phạm vi là cả luồng mua vé (không chỉ trang Sự kiện); bỏ cả header, không giữ wordmark
hay nút sáng/tối.

</frozen-after-approval>

## Implementation Notes

- Cách làm: gom luồng mua vé về route group `(buyer)` có layout không header. Chuyển `apps/web/app/(public)/e/[slug]/*`
  (trang Sự kiện, hero, Hạng vé, loading, not-found, ảnh OG) và `(public)/xem-ve` sang `(buyer)`; URL không đổi.
  `apps/web/app/(buyer)/layout.tsx` bỏ `SiteHeader`, thêm đệm trên 16px (`pt-4`, bằng `lg:top-4` của panel Hạng vé dính) và
  quy tắc `data-layout="wide"` cho trang Sự kiện.
- Báo cáo Sự kiện `/e/{slug}/report` (đang chặn bằng `BuyerGate`, cần đăng nhập) chuyển từ `(buyer)` sang `(public)` để
  giữ header: lời bác #24 ở `spec-7-3-nguoi-mua-bao-cao-su-kien.md` ("Có `SiteHeader` và nút quay lại") vẫn đứng. Các lời bác
  khác dựa vào header (`spec-5-2-b` BH11: layout `(public)`, `(checkin)`; `spec-2-2-xac-thuc-hai-lop-tu-bat` #9: `AccountMenu`
  ở mọi trang) không thuộc luồng mua vé: Người mua không đăng nhập, các trang tài khoản vẫn có header.
- Hệ quả đã chấp nhận theo quyết định "bỏ cả header": các trang này không còn wordmark, không còn lối về trang chủ (kể cả
  trạng thái "Không tìm thấy Sự kiện", vốn đã không có nút), không đổi được Sáng/Tối tại chỗ; không còn gọi `GET
  /identity/me` ở trang Sự kiện và `/xem-ve`.
- `ui-kit` nhập `event-hero`, `ticket-tier-row` từ đường dẫn mới; `test/button-variants.test.ts` đổi đường dẫn.
- Test: `e2e/public-event.spec.ts` (test header chuyển sang `/chinh-sach-du-lieu`; thêm test "không có header"; bỏ test đổi
  Sáng ↔ Tối khi đã chọn Vé vì trang không còn nút), `e2e/shared-ticket.spec.ts` (không còn `me`; đối chứng cookie bằng một
  lời gọi cố ý), `e2e/purchase.spec.ts` và `e2e/order-live.spec.ts` (Checkout, Trang Đơn không banner, không "Đăng nhập").
- Tài liệu: DESIGN.md và EXPERIENCE.md (`site-header`, Chế độ màu), `epics.md` (UX-DR67, UX-DR72, AC 12.4, đường dẫn file đã
  chuyển), `epic-12-context.md`. Spec cũ giữ đường dẫn cũ làm lịch sử.
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm test` (1244 đạt), `pnpm lint:deps`. Playwright toàn bộ lần 1 (trước khi
  sửa test): 3187 đạt, 9 lỗi, đều là test dựa vào header. Lần 2 (sau sửa) máy ngủ giữa chừng (2,1 giờ): 3124 đạt, 72 lỗi
  rải ở spec không liên quan; chạy lại `--last-failed` 72/72 đạt không sửa code (ghi `deferred-work.md`).
  `shared-ticket` + `public-event` lặp 3 lần: 486 đạt. Chưa xem tận mắt trên trình duyệt (không có server dev ở máy này);
  `e2e-fullstack` để CI chạy.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `low`, patch — panel Hạng vé `lg:sticky lg:top-4` lệch 8px so với `lg:pt-6` của layout. Đúng; layout dùng `pt-4` mọi cỡ.
2. `low`, bác — đệm trên chỉ kiểm ở 390px. Sau #1 đệm giống nhau ở mọi cỡ.
3. `low`, bác — Checkout, Trang Đơn, `/xem-ve` còn `pt-2` riêng nên bắt đầu ở 24px, trang Sự kiện 16px. Đúng, lệch 8px
   giữa các trang khác nhau; sửa phải đổi đệm của bốn component.
4. `low`, bác — `meCalls` không chờ mạng lặng. `me` chỉ do `AccountMenu` gọi; test đã kiểm không còn `banner`.
5. `medium`, patch — `shared-ticket.spec.ts` mất đối chứng cookie. Đúng; thêm lời gọi cố ý kèm cookie (Chromium).
6. `false` — `BuyerGate` chỉ còn một nơi dùng. Sai: `app/(dashboard)/btc/no-organization.tsx` cũng dùng; vị trí file có
   từ trước.
7. `false` — trang lỗi không còn lối điều hướng. Hệ quả của quyết định "bỏ cả header"; đã ghi ở Implementation Notes.
8. `false` — không còn nhận diện Tickee ở Checkout, Trang Đơn. Mason chọn "Bỏ cả header" thay vì "Giữ mỗi logo".
9. `low`, patch — test kiểu nút "Đăng nhập" và nút giao diện của header bị xóa. Đúng; chuyển sang `/chinh-sach-du-lieu`.
10. `false` — spec thiếu ghi chú. Reviewer đọc trước khi ghi.
11. `low`, patch — chú thích layout liệt kê thiếu trang. Đã sửa.
12. `low`, patch một phần — tài liệu còn sót (UX-DR72, AC 12.4, Chế độ màu, chú thích `theme.spec.ts`): đã sửa. Spec cũ
    giữ đường dẫn cũ làm lịch sử; tên component `PublicEvent*` giữ (trang vẫn công khai).

