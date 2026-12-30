---
title: 'Ẩn BTC switcher khi Owner chỉ có một BTC'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Ô tên BTC ở đầu sidebar Dashboard ("Tickee test · Owner") là bộ chuyển BTC. Với Owner chỉ có một BTC và không
có Sự kiện được giao, ô này không đổi được gì và lặp lại tên BTC đã có ở eyebrow của trang. Mason hỏi có cần không, không
thì bỏ.

**Approach:** Không hiện ô này khi không có gì để đổi: người xem là Owner của BTC đang mở, danh sách chỉ có đúng BTC đó
và không có Sự kiện được giao. Giữ nguyên khi có từ hai BTC (nhận quyền Owner của BTC khác), có Sự kiện được giao, đang
xem ở chế độ thành viên, và với Tài khoản Thành viên (tên BTC + "Sự kiện được giao").

</frozen-after-approval>

## Implementation Notes

- `apps/web/components/tickee/organization-switcher.tsx` (`TickeeOrganizationSwitcher`): trả `null` khi
  `viewer === 'owner' && !memberships.isError && owned.length <= 1 && assigned.length === 0`. Áp cho cả hai biến thể
  (`sidebar`, và `sheet` trong "Thêm" trên điện thoại). Lỗi tải memberships thì ô vẫn hiện như trước (menu báo "Chưa tải
  được danh sách BTC."), vì không biết có BTC nào khác. Khung Dashboard chỉ dựng sidebar sau khi memberships trả lời
  (xem ca "khung chờ"), nên ô không nháy hiện rồi ẩn.
- Khi memberships lỗi: trong lúc đang thử lại (khoảng 3 giây) sidebar chưa có ô, hết thử lại thì ô hiện ra; chỉ xảy ra ở
  trường hợp lỗi.
- Sidebar và Sheet dùng `gap` nên không để lại khoảng trống khi ô ẩn.
- Test `e2e/dashboard-shell.spec.ts`: thêm ca một BTC (không switcher, điều hướng sát đệm trên 18px); ca khung chờ (một BTC)
  đổi sang "không có switcher"; ca memberships lỗi 500 giữ như cũ (switcher vẫn hiện). Ca nhiều BTC, Sự kiện được giao, Tài khoản Thành viên không đổi.
- Tài liệu: DESIGN.md, EXPERIENCE.md (mục `organization-switcher`).
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm test` (1245 đạt), Playwright `dashboard-shell`, `ui-kit`,
  `event-member-dashboard`, `no-organization`, `event-list` (476 đạt, 8 bỏ qua sẵn có); sau review chạy lại
  `dashboard-shell` (186 đạt, 6 bỏ qua sẵn có). Chưa xem tận mắt trên trình duyệt.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `false` — Owner nhiều BTC bị xô bố cục mỗi lần tải. Khung Dashboard không dựng sidebar khi memberships đang tải
   (`dashboard-shell.spec.ts` › "khung chờ": `sidebar` có 0 phần tử tới khi có phản hồi).
2. `medium`, patch — lỗi tải memberships thì Owner nhiều BTC mất lối đổi BTC mà không báo gì. Đúng; thêm
   `!memberships.isError`, ca test lỗi 500 trở lại như cũ.
3. `false` — phép kiểm "không có switcher" có thể đạt trước khi memberships trả lời. Sidebar chỉ có sau khi memberships
   trả lời (như #1), và test chờ điều hướng trong sidebar trước.
4. `low`, bác — chưa có test trạng thái ẩn cho biến thể `sheet` và dải icon `md`–`lg`. Cùng một component, cùng điều
   kiện; `sheet` là phần tử cuối của khối dùng `gap`.
5. `low`, patch — `toBe(18)` so khớp tuyệt đối trên bounding box. Đổi sang dung sai dưới 1px.
6. `low`, patch một phần — tài liệu: thêm ghi chú ở `epics.md` UX-DR34; các mục khác tả switcher khi có mặt, vẫn đúng.
7. `low`, bác — chưa xem tận mắt. Máy này không có server dev đang chạy; báo Mason ở phần trình bày.

