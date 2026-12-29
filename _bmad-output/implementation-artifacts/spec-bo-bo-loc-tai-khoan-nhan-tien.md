---
title: 'Bỏ bộ lọc ở thẻ Tài khoản nhận tiền'
type: 'chore'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Thẻ "Tài khoản nhận tiền" của trang Tài khoản nhận tiền hiện ô tìm và các chip lọc (trạng thái, ngân hàng) khi
BTC có từ ba tài khoản. Mason thấy không cần.

**Approach:** Gỡ bộ lọc: thẻ chỉ còn tiêu đề, số tài khoản, câu mô tả, danh sách đủ mọi tài khoản (mặc định xếp đầu) và nút
liên kết. Gỡ luôn mã và test chỉ phục vụ bộ lọc.

</frozen-after-approval>

## Implementation Notes

- `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/linked-view.tsx`: bỏ `AccountFilters`, state lọc, khối "Không có
  tài khoản nào khớp bộ lọc." và dạng đếm "n / tổng"; danh sách dựng thẳng từ thứ tự mặc định-lên-đầu.
- Xóa `account-filters.tsx`, `lib/organizer/payout-account-filter.ts` và `test/payout-account-filter.test.ts`.
  `normalizeSearch` (ô chọn tài khoản của `Combobox` còn dùng) chuyển sang `lib/combobox-filter.ts`, test của nó sang
  `test/combobox-filter.test.ts`.
- `e2e/payout-account.spec.ts`: xóa 8 test chỉ kiểm bộ lọc (tìm, chip, hover, forced-colors của chip) và helper của chúng;
  test "nhiều tài khoản" thêm kiểm không còn ô tìm, không còn chip.
- Tài liệu: EXPERIENCE.md (dòng "Tài khoản nhận tiền · đã liên kết").
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm lint:deps`, `pnpm test` (1240 đạt; giảm 8 do bỏ test của bộ lọc);
  Playwright `payout-account`, `event-members`, `ui-kit` 286 đạt. Thay đổi chủ yếu là xóa mã nên không chạy lượt review độc
  lập. Chưa xem tận mắt trên trình duyệt.
