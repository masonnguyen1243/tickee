---
title: 'Tạo Tài khoản Thành viên và liên kết tài khoản nhận tiền ngay trong trang Sự kiện'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Khi tạo và chỉnh sửa Sự kiện, Owner muốn gán nhân viên hoặc chọn tài khoản nhận tiền thì phải rời trang Sự
kiện sang hai mục khác ở sidebar (Thành viên, Tài khoản nhận tiền) để tạo Tài khoản Thành viên hoặc liên kết ngân hàng,
rồi quay lại.

**Approach:** Thêm lối làm ngay tại trang Sự kiện, dùng lại đúng hộp và nút của hai trang kia: (1) tab Thành viên của Sự
kiện có nút "Tạo Tài khoản Thành viên" mở hộp tạo tài khoản tại chỗ, tạo xong chọn sẵn tài khoản mới ở form gán; (2) mục
"Tài khoản nhận tiền" của Sự kiện (tab Cài đặt và bước "Xem trước & mở bán" của trình tạo) có nút liên kết tài khoản ngân
hàng, và mục này hiện cả khi BTC chưa có hoặc mới có một tài khoản.

</frozen-after-approval>

## Implementation Notes

- Thành viên: `members-tab.tsx` dựng `MemberAccountForm` của `thanh-vien/member-account-form.tsx` (tiền tố, trần 200 tài
  khoản lấy từ danh sách tài khoản tab đã tải). `member-assign-form.tsx` có nút `secondary` sm "Tạo Tài khoản Thành viên"
  cạnh nhãn "Tài khoản"; hai chỗ "BTC chưa có tài khoản" đổi từ link sang trang Thành viên thành nút kiểu link mở hộp đó.
  `MemberAccountForm` thêm `onCreated(username)`; form gán chọn sẵn tài khoản vừa tạo khi danh sách tải lại đã có nó.
  Tab Thành viên chỉ Owner thấy, và tạo tài khoản là quyền của Owner, nên không thêm kiểm quyền.
- Tài khoản nhận tiền: `event-payout-account.tsx` (`OwnerPicker`) dựng `LinkAccountButton` của
  `tai-khoan-nhan-tien/link-account-button.tsx` khi `merchant === 'ready'`. Mục hiện khi có danh sách chọn (như trước) hoặc
  liên kết được; chưa đủ hai tài khoản và Sự kiện chưa chọn riêng thì thay danh sách + "Lưu" bằng một dòng (chưa có tài
  khoản / đang nhận vào tài khoản duy nhất). Liên kết xong, tổng quan trong cache đổi (`applyOverview`) nên danh sách ở đây
  đổi theo. Merchant chưa sẵn sàng (thiếu số điện thoại, trùng, đang chờ): không liên kết được ở đây, mục giữ điều kiện cũ;
  các bước đó vẫn làm ở trang Tài khoản nhận tiền.
- Ở trình tạo, mục này vẫn chỉ hiện ở bước 4 khi Sự kiện có Hạng vé có phí (không đổi).
- Chưa làm: tab Check-in còn link "Tạo Tài khoản Thành viên" sang trang Thành viên (`checker-assign.tsx`); không thuộc hai
  chỗ được nêu.
- Test: `e2e/event-members.spec.ts` (nút ở empty-state và ở form gán, tạo xong chọn sẵn rồi gán; hai test kích thước nút
  kiểu link), `e2e/publish.spec.ts` (một tài khoản, chưa có tài khoản, hai tài khoản có "Thêm tài khoản"; bấm thì gọi
  `link-session`), `e2e/event-settings.spec.ts` (một tài khoản ở Cài đặt). Luồng cửa sổ ngân hàng kiểm sẵn ở
  `payout-account.spec.ts` (cùng component).
- Tài liệu: EXPERIENCE.md bản 2026-12-15 (mục tài khoản nhận tiền của Sự kiện) và bản 2026-10-27 (tab Thành viên chưa có ai).
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm lint:deps`, `pnpm test` (1248 đạt); Playwright `publish`,
  `event-members`, `event-settings`, `members`, `payout-account`, `event-member-dashboard`, `checkin-invite`, `event-draft`:
  722 đạt + 2 test sửa sau đó đạt (`event-settings` 134 đạt). Chưa xem tận mắt trên trình duyệt; chưa chạy toàn bộ e2e.
- Sau review (29/12/2026):
  - Liên kết xong tại bước 4 thì danh sách điều kiện mở bán đọc lại: `OwnerPicker` theo dõi số tài khoản của BTC và làm
    mới `eventReadinessQueryKey` khi số đó đổi. Chưa có test e2e cho ca liên kết thành công ngay tại trang Sự kiện.
  - BTC chỉ có một tài khoản mà tài khoản đó đang bị chặn (`blocked`): dòng đổi thành "Tài khoản {…} đang không nhận được
    tiền. Liên kết tài khoản khác để bán Vé có phí.".
  - Tạo tài khoản xong: bỏ lỗi "chọn tài khoản" còn treo, chỉ chọn sẵn một lần (nơi gọi bỏ `createdUsername` sau khi dùng),
    đóng hộp thì focus về ô "Tài khoản" của form gán.
  - Chạy lại: `pnpm test` 1248 đạt; Playwright `publish`, `event-members`, `event-settings`, `members`, `payout-account`
    452 đạt, 4 bỏ qua sẵn có.
- Đã biết, chưa làm: ở Cài đặt của Sự kiện chỉ có vé miễn phí, Owner chưa có tài khoản vẫn thấy mục kèm nút liên kết; khi
  merchant chưa sẵn sàng thì mục không có nút và không dẫn sang trang Tài khoản nhận tiền; BTC đủ 200 tài khoản thì nút tạo
  vẫn bấm được và hộp tạo tự báo đã đủ.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `medium`, patch — liên kết xong ở bước 4 mà panel mở bán vẫn báo "Chưa có tài khoản nhận tiền.". Đúng: readiness chỉ
   tải khi dựng. Làm mới theo số tài khoản.
2. `medium`, patch — dòng một tài khoản bỏ qua `blocked`. Đúng; thêm câu riêng.
3. `low`, bác — Cài đặt của Sự kiện miễn phí hiện nút liên kết. Đúng; Mason muốn liên kết được ngay khi sửa Sự kiện, câu
   chữ vẫn đúng. Ghi ở Implementation Notes.
4. `low`, bác — merchant chưa sẵn sàng thì không có lối nào ở mục này. Như trước thay đổi; các bước đó thuộc trang Tài
   khoản nhận tiền.
5. `medium`, patch — đóng hộp tạo thì mất focus. Đúng; focus về ô "Tài khoản", có test.
6. `low`, patch — chọn sẵn để lại lỗi "chọn tài khoản". Đã xóa lỗi và banner khi chọn sẵn.
7. `low`, patch — `createdUsername` không bao giờ được bỏ. Bỏ sau khi dùng.
8. `low`, bác — đủ 200 tài khoản mà nút vẫn bấm được. Hộp tạo đã tắt "Tạo" kèm lý do.
9. `low`, patch — ba chú thích cũ. Đã sửa. Hằng `CREATE_MEMBER_ACCOUNT_LINK` giữ tên (đổi tên chạm nhiều file không liên quan).
10. `low`, bác — tab Check-in còn link sang trang Thành viên. Tab đó dùng danh sách khác (không có tiền tố, trần tài
    khoản); báo Mason để quyết định làm tiếp.
11. `false` — nút `secondary` sm 40px chưa kiểm cỡ. 40px là cỡ `sm` chuẩn của `Button`, đã kiểm ở test của Button.
12. `low`, bác — test "Chưa liên kết được tài khoản." dựa vào API giả không có `link-session`; thiếu ca liên kết thành
    công tại trang Sự kiện. Đúng; ca thành công cần SDK giả của `payout-account.spec.ts`, ghi là chưa có test.
13. `low`, patch một phần — đặt `status: done`, ghi lượt chạy cuối. Hai bản EXPERIENCE: bản 2026-12-15 kế thừa mục
    `event-members` từ bản 2026-10-27 nên sửa ở bản gốc là đúng chỗ.

