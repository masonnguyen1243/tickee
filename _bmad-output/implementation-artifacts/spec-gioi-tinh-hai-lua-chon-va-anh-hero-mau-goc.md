---
title: 'Giới tính ở Checkout còn Nam, Nữ; ảnh Trang Sự kiện hiện màu gốc'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** (1) Ô Giới tính của form người mua ở Checkout có ba lựa chọn Nam, Nữ, Khác; Mason muốn chỉ còn Nam và Nữ.
(2) Ảnh Sự kiện ở Trang Sự kiện công khai `/e/{slug}` còn qua hiệu ứng duotone (xanh chanh, chấm halftone) như thẻ Sự kiện
Dashboard trước đây; Mason muốn sửa màu như đã làm với thẻ.

**Approach:** (1) Checkout chỉ hiện và chỉ nhận Nam, Nữ; api từ chối Đơn mới khai "Khác"; Đơn cũ đã khai "Khác" vẫn đọc và
hiện được. (2) Ảnh thật ở hero Trang Sự kiện hiện màu gốc `object-cover`; khi Sự kiện chưa có ảnh hoặc ảnh lỗi thì giữ nền
trang trí `duotone-image` như cũ.

Mason yêu cầu 29/12/2026 (hai tin nhắn liên tiếp), làm chung một lượt.

</frozen-after-approval>

## Implementation Notes

- Giới tính: `packages/contracts/src/order.ts` thêm `BUYER_GENDER_CHOICES` (`male`, `female`) và `buyerGenderChoiceSchema`;
  `CreateOrderRequest.buyer.gender` dùng schema này nên `POST` Đơn với `other` trả 400 tại `buyer.gender`. `BuyerGender`,
  `buyerGenderSchema`, nhãn "Khác", cột DB và ràng buộc `orders_buyer_gender_check` giữ nguyên để đọc Đơn cũ (chi tiết Đơn của
  BTC, xuất CSV, Google Sheets). Web: `checkout-order-form.tsx` dựng radio từ `BUYER_GENDER_CHOICES`;
  `lib/order/checkout-form.ts` kiểm bằng schema mới; api hiện luôn trả phần người mua trống nên nhánh "giá trị cũ Khác → để
  trống" chỉ là phòng hờ.
  Web và api cần ra cùng lượt (tab Checkout đang mở bản cũ gửi "Khác" sẽ nhận lỗi tại ô Giới tính).
- Ảnh hero: `apps/web/app/(buyer)/e/[slug]/event-hero.tsx` tách khung có ảnh (`relative overflow-hidden rounded-lg`, không
  `duotone-image`) khỏi khung fallback (`duotone-image`). Cỡ khung, `alt`, `onError`, `fetchPriority` không đổi. Không đổi:
  ảnh OG, cuống vé, khung minh họa ở Landing (đều không phải ảnh thật của Sự kiện qua duotone).
- Test: `e2e/purchase.spec.ts`, `test/checkout-form.test.ts`, `apps/api/test/ordering/guest-orders.test.ts` (hai lựa chọn;
  `other` → 400, không tạo Đơn); `e2e/public-event.spec.ts` (ảnh hero không filter, không trộn màu, không lớp phủ, bo 20).
- Tài liệu: PRD FR-9, EXPERIENCE.md (Checkout, `event-hero`, lý do duotone), DESIGN.md (bảng "luôn duotone"), `epics.md`
  UX-DR68.
- Kiểm chứng (29/12/2026): `turbo typecheck` 5/5; contracts 511 đạt; web `pnpm test` 1248 đạt; api `test/ordering` 345 đạt;
  Playwright `purchase`, `purchase-form`, `event-orders` 314 đạt; sau thay đổi ảnh: `public-event`, `event-image`, `ui-kit`,
  `theme`, `purchase` 572 đạt, 6 bỏ qua sẵn có. Chưa xem tận mắt trên trình duyệt.
- Đơn cũ đã khai "Khác" giữ nguyên, không chuyển đổi dữ liệu; BTC vẫn thấy "Khác" ở chi tiết Đơn và bản xuất.
- Sau review (29/12/2026): test api kiểm mã lỗi và đường dẫn `buyer.gender`, và kiểm Đơn cũ `other` vẫn đọc được ở chi tiết
  của BTC và trang Đơn; thêm ca `other` vào `packages/contracts/test/order.test.ts`; bổ sung các dòng tài liệu còn ghi ảnh
  hero là duotone. Chạy lại: contracts, api `guest-orders`, web typecheck và `purchase` e2e.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `low`, patch — nhánh điền sẵn "Khác" không có gì kích hoạt (api luôn trả `null`). Đúng; giữ làm phòng hờ, sửa chú thích.
2. `medium`, patch — không còn test nào chứng minh Đơn cũ "Khác" vẫn đọc được. Thêm vào test api (đặt bằng SQL).
3. `low`, patch — thiếu ca `other` ở test contracts. Đã thêm.
4. `low`, patch — phép kiểm từ chối `other` yếu. Đổi sang mã lỗi + đường dẫn issue.
5. `low`, bác — chưa có e2e cho tab cũ gửi `other`. Lỗi 400 tại `buyer.gender` đi cùng đường báo lỗi tại ô đã có test.
6. `low`, patch một phần — tài liệu còn ghi hero duotone: sửa DESIGN.md (ba dòng), AC ở `epics.md`. Token `event-hero.image`
   giữ (fallback vẫn là `duotone-image`); bản review 26/12 là ảnh chụp có ngày, giữ nguyên.
7. `low`, patch — hai dòng tài liệu để lại mâu thuẫn. Viết lại thành quy tắc hiện hành.
8. `low`, bác — CSS duotone cho ảnh thật không còn trang nào dùng. Còn mẫu ở UI kit; gỡ là việc dọn riêng.
9. `low`, patch — chú thích cũ ở `purchase.spec.ts`. Đã sửa.
10. `low`, patch — `GENDER_OPTIONS` chỉ là bí danh. Dùng thẳng `BUYER_GENDER_CHOICES`.
11. `low`, bác — ảnh màu gốc lộ các ca ảnh trong suốt, ảnh tối. `<img>` có nền mực khi tải; chưa xem tận mắt, báo Mason.
12. `false` — hero chưa có test ở `lg` và ca ảnh lỗi. Đã có: `public-event.spec.ts` kiểm bố cục 1280 và "ảnh tải lỗi".
13. `low`, patch — spec còn `in-progress`, thiếu quyết định giữ dữ liệu cũ. Đã sửa.

