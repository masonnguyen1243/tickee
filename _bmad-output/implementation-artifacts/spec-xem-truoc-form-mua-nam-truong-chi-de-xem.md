---
title: 'Xem trước Form mua: đủ năm trường như Checkout, chỉ để xem'
type: 'bugfix'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Ở tab "Form mua" của Sự kiện (và bước Form mua, bước 4 của trình tạo), phần "Xem trước" rê chuột và bấm vào
được như form thật, và cùng danh sách "Trường mặc định" chỉ có ba trường với ghi chú thời Người mua còn đăng nhập ("Chỉ
hỏi nếu tài khoản chưa có", "Tự điền từ tài khoản, không sửa được"). Form thật của khách ở Checkout có năm trường: Họ
tên, Số điện thoại, Email, Giới tính, Tuổi (mục mở N14 của EXPERIENCE.md).

**Approach:** Phần Xem trước chỉ để xem: không nhận chuột, không chọn chữ, ô có nền khác ô nhập thật. Trường mặc định ở
cả hai chỗ khớp Checkout: năm trường, cùng nhãn và thứ tự, Giới tính là Nam/Nữ, Tuổi là ô hẹp, bỏ ghi chú cũ.

</frozen-after-approval>

## Implementation Notes

- `apps/web/components/tickee/purchase-form-preview.tsx`: `PURCHASE_FORM_DEFAULT_FIELDS` thành năm trường (nhãn "Họ tên",
  "Số điện thoại", "Email" kèm gợi ý "Vé và Mã QR vé sẽ gửi về email này.", "Giới tính" dựng từ `BUYER_GENDER_CHOICES`,
  "Tuổi" ô hẹp `max-w-32` placeholder `1–120`), mỗi trường có `summary` cho danh sách "Trường mặc định". Gốc của bản xem
  trước: `pointer-events-none select-none`, `role="group"` tên "Xem trước form mua (chỉ để xem, không nhập được)"; ô nền
  `muted`. Bàn phím vốn đã bị loại (`tabIndex` −1, radio `disabled`) và giữ nguyên; nội dung vẫn đọc được bằng trình đọc màn
  hình.
- `purchase-form-editor.tsx`: danh sách "Trường mặc định" hiện `summary` (vd. "Bắt buộc · Nam hoặc Nữ"); thẻ Xem trước thêm
  câu "Phần này chỉ để xem.". Bước 4 của trình tạo và tab Form mua chỉ đọc (Sự kiện đã hủy, bị khóa) dùng chung component
  nên đổi theo.
- Không đổi Checkout, không đổi API: đây chỉ là phần hiển thị cho BTC bị lệch.
- Test `e2e/purchase-form.spec.ts`: năm trường ở danh sách và ở bản xem trước (thứ tự), không còn ghi chú cũ, bản xem trước
  không nhận chuột (`pointer-events: none`, điểm giữa ô không trả về `INPUT`), Giới tính hai radio tắt, ô Tuổi hẹp, ô nền
  `sunken`.
- Tài liệu: EXPERIENCE.md (N14 đã xử lý), DESIGN.md (bản xem trước Form mua), `epics.md` (N14, bảng việc còn mở).
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm test` (1240 đạt), Playwright `purchase-form`, `publish` 118 đạt; trước đó
  `event-draft`, `ui-kit` đạt. Chưa xem tận mắt trên trình duyệt.
- Sau review (29/12/2026): gợi ý và placeholder khớp Checkout (ví dụ số điện thoại "vd. 0912 345 678" và câu về email nằm
  dưới ô; ô Họ tên, Số điện thoại, Email không placeholder); câu "Phần này chỉ để xem, không nhập được." chuyển vào chính
  `PurchaseFormPreview` nên bước 4 và tab chỉ đọc cũng có; test kiểm phần tử nhận chuột ở giữa ô là thẻ phía sau. Chạy lại
  `purchase-form`, `publish`, `event-draft`: 182 đạt, 2 bỏ qua sẵn có.
- Đã biết, chưa làm: trường mặc định ở bản xem trước vẫn là danh sách chép tay theo Checkout (chưa dùng chung một định
  nghĩa), nên sau này đổi Checkout thì phải đổi cả ở đây; mockup `key-event-wizard.html` còn vẽ ba trường.
- Sau đó (29/12/2026, Mason yêu cầu "màu khác, tạo cảm giác nổi lên"): thẻ Xem trước của trình sửa
  (`purchase-form-editor.tsx`) thành khung mực có bóng đổ, bên trong là "màn hình" nền `surface` chứa form; ở tối khung dùng
  `hover-dark` vì mực trùng màu thẻ. Không dùng `data-surface="ink"` (biến màu của khối mực sẽ lọt vào form nền sáng). Bước
  4 của trình tạo (`PurchaseFormReview`) không đổi. Đã xem ảnh chụp bằng trình duyệt test ở sáng và tối (1280px);
  `purchase-form`, `publish` e2e đạt. Không chạy lượt review độc lập cho chỉnh sửa hình thức này.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `medium`, patch — gợi ý, placeholder của bản xem trước còn lệch Checkout. Đúng; sửa cho khớp, thêm kiểm trong test.
2. `low`, bác — trường mặc định vẫn là danh sách chép tay thứ hai. Đúng; dùng chung định nghĩa phải tách lại
   `checkout-order-form.tsx`. Ghi ở Implementation Notes.
3. `low`, patch — dòng N14 ở EXPERIENCE.md hỏng dấu đậm và tự mâu thuẫn. Viết lại, phần cũ thành ghi chú.
4. `low`, patch một phần — chỗ khác còn tả ba trường: sửa chú thích đầu `purchase-form-editor.tsx` và AC 12.11 ở
   `epics.md`. AC Story 2.9 là lịch sử; mockup không sửa.
5. `low`, patch — tên test và chú thích khối 12.11 đã cũ. Đã sửa.
6. `low`, patch — phép kiểm "không nhận chuột" yếu. Cuộn ô vào khung nhìn và kiểm phần tử nhận chuột là thẻ phía sau.
7. `low`, bác — chỉ một test kiểm thuộc tính chỉ-để-xem; chưa kiểm ở 320/390. Cùng một component cho mọi nơi dùng.
8. `low`, patch — câu "chỉ để xem" chỉ có ở thẻ của trình sửa. Chuyển vào component.
9. `low`, bác — thay đổi giao diện mỏng, chưa xem tận mắt. Ô nền `sunken` + câu chữ + không nhận chuột; báo Mason xem lại.
10. `low`, bác — hình dạng dữ liệu `PURCHASE_FORM_DEFAULT_FIELDS` lỏng. Năm phần tử cố định, đọc trực tiếp được.
11. `low`, bác — `GenderField` gần giống `ChoiceField`. Khác bố cục (ngang) và nguồn lựa chọn.
12. `false` — spec gọi Form mua là bước 4. Spec nêu cả hai: bước Form mua và bước 4 (Xem trước & mở bán), cùng dùng bản
    xem trước. Tên màu: lớp là `bg-muted`, token DESIGN là `sunken`, cùng một giá trị.

