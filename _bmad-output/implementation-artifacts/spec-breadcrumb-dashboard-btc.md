---
title: 'Breadcrumb ở tiêu đề trang Dashboard BTC'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Trang Dashboard BTC chỉ có dòng nhỏ tên BTC (chữ thường, không bấm được) phía trên tiêu đề; trang nằm sâu
(chi tiết Sự kiện, Thiết lập, Tạo Sự kiện) không có lối quay về danh sách. Mason muốn có breadcrumb để thao tác tiện hơn.

**Approach:** Ở mọi trang Dashboard BTC, dòng nhỏ phía trên tiêu đề thành breadcrumb bấm được, thay cho dòng tên BTC
(không thêm dòng mới, bố cục giữ nguyên): "{Tên BTC} › {Trang}" ở trang cấp một; "{Tên BTC} › Sự kiện › {Tên Sự kiện}" ở
chi tiết Sự kiện; thêm "› Thiết lập" ở trang Thiết lập; "{Tên BTC} › Sự kiện › Tạo Sự kiện" ở trang tạo. Tên BTC và "Sự
kiện" dẫn về danh sách Sự kiện của BTC; mục cuối là trang hiện tại, không bấm.

Quyết định (Mason, 29/12/2026): chọn phương án "Thay dòng tên BTC" (không chỉ trang con, không thêm dòng riêng).

</frozen-after-approval>

## Implementation Notes
- `apps/web/components/tickee/page-heading.tsx`: thêm prop `breadcrumb` (danh sách `Crumb`), dựng `<nav aria-label="Đường
  dẫn"><ol>` ở đúng chỗ dòng eyebrow, cùng kiểu chữ `eyebrow` muted; mục có `href` là link (gạch chân khi hover, vùng bấm
  cao 28px bằng đệm dọc bù margin âm), mục cuối `aria-current="page"` màu chữ chính, dấu ngăn là icon `aria-hidden`. Dài thì
  xuống dòng theo mục, mỗi mục cắt ba chấm. Không có `breadcrumb` thì vẫn là dòng `eyebrow` như cũ (Quản trị Tingee, `/btc`,
  trang "Ban tổ chức" của thành viên, UI kit không đổi).
- `apps/web/lib/organizer/breadcrumb.ts`: `organizationCrumbs` (tên BTC + các mục sau) và `eventsCrumb`. Tên BTC và "Sự
  kiện" chỉ là link khi người xem là Owner (cùng dẫn về `/btc/{id}`, là danh sách Sự kiện); người chỉ được giao Sự kiện
  thấy đủ mục nhưng không link vì không có trang BTC. Ở chính trang danh sách Sự kiện, tên BTC không là link.
- Gắn ở 11 chỗ: Tổng quan, Sự kiện (danh sách), Đơn hàng, Cần xử lý, Thành viên, Tài khoản nhận tiền, Quét vé (chọn Sự
  kiện), chi tiết Sự kiện (`event-tabs.tsx`, và các trạng thái của `event-gate.tsx`), Tạo Sự kiện, Thiết lập (tên Sự kiện
  là link về chi tiết). Tab đang mở của chi tiết Sự kiện không vào breadcrumb (thanh tab ngay dưới đã chỉ).
- Test: `e2e/dashboard-shell.spec.ts` (kiểu chữ, link tên BTC, mục hiện tại, chiều cao khối không đổi),
  `e2e/organization-orders.spec.ts`, `e2e/event-overview.spec.ts` (chi tiết → Thiết lập → bấm ngược về danh sách),
  `e2e/event-member-dashboard.spec.ts` (thành viên: không link).
- Tài liệu: DESIGN.md mục `page-heading` (trước ghi "không breadcrumb").
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm lint:deps`, `pnpm test`; Playwright toàn bộ trước khi sửa test: 3191
  đạt, 9 lỗi (8 là hai test dò dòng eyebrow cũ, 1 là test switcher chập chờn đã có mục hoãn, ghi "Gặp lại"); sau khi sửa
  và thêm test: `event-overview`, `event-member-dashboard`, `dashboard-shell`, `organization-orders` 478 đạt, 6 bỏ qua sẵn
  có. Chưa xem tận mắt trên trình duyệt.
- Sau review (29/12/2026), thay cho các ghi chú trên ở điểm tương ứng:
  - Tên BTC và "Sự kiện" là link cho cả người được giao Sự kiện: `/btc/{id}` của họ có trang (tên BTC + "Sự kiện được
    giao"), nên họ cũng có lối quay về. `breadcrumb.ts` bỏ điều kiện Owner.
  - Thêm hai chỗ còn sót: `components/tickee/owner-only.tsx` (trang "Chỉ Owner…"/"chưa được cấp quyền") và
    `coming-soon.tsx` (Cài đặt BTC). Mọi `PageHeading` trong Dashboard BTC giờ dùng breadcrumb, trừ trang chủ BTC của
    thành viên (eyebrow "Ban tổ chức", tiêu đề là tên BTC).
  - Vùng bấm của link: 40px bằng `::after` phủ ngoài chữ (vòng focus ôm sát chữ); cắt ba chấm chuyển vào span trong vì
    `overflow: hidden` trên link cắt mất `::after` (test bắt được).
  - Thêm `test/breadcrumb.test.ts`; EXPERIENCE.md bỏ câu "không breadcrumb". `pnpm test` 1248 đạt; bốn spec e2e trên 478
    đạt; `members`, `review-queue` đạt.
- Hệ quả đã biết: trên màn hẹp, breadcrumb dài (chi tiết Sự kiện, Thiết lập) xuống dòng và đẩy tiêu đề xuống; tên BTC và
  "Sự kiện" cùng dẫn về `/btc/{id}` (trang chủ BTC là danh sách Sự kiện).

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `medium`, patch — người được giao Sự kiện mất lối quay về vì tiền đề sai ("không có trang BTC"). Đúng:
   `OrganizationHome` có nhánh thành viên. Bỏ điều kiện Owner, sửa chú thích, test.
2. `low`, patch — `owner-only.tsx`, `coming-soon.tsx` còn dòng eyebrow cũ. Đã chuyển.
3. `low`, patch — EXPERIENCE.md còn ghi "không breadcrumb". Đã sửa.
4. `low`, bác — DESIGN.md chưa tả hết (trail Tạo Sự kiện, vùng bấm…) và chưa có token `breadcrumb`. Mục đã nêu quy tắc
   chính; thêm token là việc của lượt đối chiếu spine.
5. `low`, patch — `toBe(20)` trên bounding box. Đổi sang dung sai dưới 1px.
6. `low`, bác — breadcrumb dài xuống dòng trên màn hẹp, đẩy tiêu đề. Đúng, ghi ở Implementation Notes; cắt một dòng sẽ
   giấu mục "Sự kiện" là mục cần bấm.
7. `low`, bác — mục bị cắt không có `title`; chữ không link có thể bị cắt dấu. Dòng eyebrow cũ cũng `truncate` như vậy.
8. `medium`, patch — vùng bấm 28px dưới sàn 40px của dự án. Tăng lên 40px bằng `::after`; test kiểm bằng
   `elementFromPoint`.
9. `low`, bác — link không có dấu hiệu lúc nghỉ. Theo quy ước breadcrumb: mọi mục trước mục cuối đều bấm được (sau #1).
10. `low`, bác — tên BTC và "Sự kiện" cùng một đích. Trang chủ BTC chính là danh sách Sự kiện; đã nêu với Mason ở bản xem
    trước phương án.
11. `low`, bác — trạng thái lỗi/không tìm thấy của `event-gate` đánh dấu "Sự kiện" là trang hiện tại. Tiêu đề trang ở đó
    cũng là "Sự kiện", và đã có nút "Về danh sách Sự kiện".
12. `low`, patch một phần — thêm unit test cho helper. Kiểu `Crumb` giữ ở `lib` (luật phụ thuộc không cho `lib` nhập từ
    `components`); mẫu UI kit và test e2e từng trang còn lại không thêm.

