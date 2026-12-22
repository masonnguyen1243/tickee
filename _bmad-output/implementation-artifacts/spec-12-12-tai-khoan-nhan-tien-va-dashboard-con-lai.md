---
title: 'Story 12.12: Tài khoản nhận tiền và các trang Dashboard còn lại theo Mực & Chanh'
type: 'feature'
created: '2026-12-20'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '1ea611f1eb0b9e8b1d5c77b17a8ea482aa422bb2'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Các trang Dashboard còn lại vẫn mang hình cũ, nên lệch với các trang 12.8–12.11 đã đổi. Gồm: Tài khoản nhận tiền, lưới và danh sách thẻ Sự kiện, Thành viên, các trạng thái rỗng, Cài đặt BTC ẩn, và chín thẻ ở các tab Sự kiện. Hình cũ ở đây là:
- thẻ bo 20;
- chip lọc tài khoản đảo màu chữ và nền (`bg-foreground`);
- ảnh thẻ Sự kiện là ảnh gốc;
- tên thẻ cỡ `title`.

**Approach:** Chỉ đổi `className`, thêm một thẻ bọc ảnh, theo spine:
- thẻ và khối tải bo 24;
- chip lọc tài khoản dùng đúng lớp chip của danh sách Đơn (12.10);
- ảnh thẻ Sự kiện ở Dashboard qua `duotone-image`;
- tên thẻ cỡ `h3`;
- `text-meta` → `text-body-sm` trong các file chạm.

Câu chữ, hành vi, `data-slot` và `aria-*` giữ như code.

## Boundaries & Constraints

**Always:**
- **Phạm vi sửa:** chỉ JSX và `className` trong `apps/web/app/**`, `apps/web/components/**`.
- **Giữ như code:** `data-slot`, `data-*`, role, `aria-*`, tên truy cập, câu chữ, thứ tự, handler.
- **Màu:** chỉ dùng token, không hex trong `className`.
- **Component dùng chung đổi thì mọi chỗ gọi đổi theo:**
  - `OwnerOnly`: khung không quyền ở 8 trang Dashboard.
  - `ComingSoon`.
  - `cardClass` của `PA/shared.tsx`: thẻ chính, `merchant-notice`, `payment-service-block`.
- **Test:**
  - Không sửa test cũ, chỉ trừ dòng `import`.
  - Test mới đặt trong `describe('Story 12.12 (light|dark)')`, đo bằng style tính toán ở cả sáng lẫn tối.
  - Test ≥ `md` tự gọi `setViewportSize`.
  - Test hover chạy trong `test.use({ isMobile: false, hasTouch: false })` cùng `emulateMedia({ reducedMotion: 'reduce' })`.

**Never:**
- **Vùng cấm:** `apps/api`, `packages/`, `apps/web/lib/`, DB, route, hook, state, fetch, Tingee, phân quyền. Cũng không đụng `readPrimaryColor()`, `FALLBACK_PRIMARY_COLOR` (N13 còn mở) hay cửa sổ liên kết ngân hàng.
- **Handler:** không thêm handler nào. Chip tài khoản không nhận `onFocus`/`scrollIntoView` như chip Đơn.
- **Component `ui/` không đổi:**
  - `ui/skeleton.tsx`.
  - `ui/dropdown-menu.tsx`: menu bo 20 đúng `popover-menu` `{rounded.lg}`; test `dashboard-shell.spec.ts:694` giữ.
  - `ui/table.tsx`.
- **Để lại `ownership-transfer-section.tsx`:** bị ẩn bởi `SHOW_OWNERSHIP_TRANSFER = false`, mọi test của nó `skip`. Alias của nó do 12.14 dọn.
- **Alias `text-meta` ở file không chạm:** để 12.14 dọn. Ví dụ `member-row.tsx`, `member-dialogs.tsx`, `member-permissions-field.tsx`, `action-with-reason.tsx`, `order-sheet.tsx`.
- **Tên người trong danh sách Thành viên Sự kiện và CTV giữ `text-body`:** đây không phải `data-table` (`member-row.tsx:46`, `checker-list.tsx:77`).
- **Thẻ Sự kiện không có trường giá:** doanh thu giữ `text-label font-semibold tabular-nums`.
- **Lưới giữ như code:** `grid gap-stack sm:grid-cols-2 lg:grid-cols-3`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Chưa liên kết | `/tai-khoan-nhan-tien`, 0 tài khoản; 1280 và 390 | `payout-account-card` nền surface, bo 24, hairline. Câu như code. "Liên kết tài khoản ngân hàng" `primary` chanh, cao 48 | — |
| Đã liên kết | 2 tài khoản: một mặc định, một không nhận được tiền | Xem chú thích (1) dưới bảng | — |
| Bộ lọc | ≥ 3 tài khoản | Xem chú thích (2) dưới bảng | Không khớp: `payout-account-no-match` bo 24, câu và nút "Bỏ lọc" như code |
| Merchant chưa sẵn | merchant chờ, hoặc thiếu SĐT | `merchant-notice` là thẻ bo 24. `Input` SĐT cao 48 bo 12. "Thử lại" `secondary`, "Lưu" `primary` | Lỗi SĐT như code |
| Tạm ngừng bán | `payment-service-block` | Thẻ bo 24, badge danger. Câu và trạng thái như code | — |
| Đang tải, lỗi | giữ response; api lỗi | Khối tải bo 24, nền sunken. Lỗi: "Chưa tải được tài khoản nhận tiền" + "Thử lại" như code | — |
| Lưới Sự kiện | `/btc/{orgId}`: thẻ có ảnh, không ảnh, ảnh lỗi | Xem chú thích (3) dưới bảng | Ảnh lỗi → placeholder như code |
| Sự kiện được giao | `/btc` của Thành viên | `assigned-event-card` bo 24, tên `h3`, ngày theo Quyết định | — |
| Quét vé chọn Sự kiện | `/btc/{orgId}/quet-ve` | `scan-event-card` bo 24, tên `h3`, ngày theo Quyết định. Khối tải bo 24 | Rỗng: `EmptyState` trong thẻ bo 24, nút `primary` sm |
| Rỗng, không quyền | Lưới rỗng; `/cai-dat`; `OwnerOnly` không quyền; `/btc` không có BTC | `EmptyState` trong thẻ bo 24 ở lưới, Quét vé, `ComingSoon`, `OwnerOnly`. `/btc`: không thẻ, `SiteHeader` thường, khung một cột như code | — |
| Thành viên | `/thanh-vien`, 1280 và 390 | Xem chú thích (4) dưới bảng | — |
| Tab Sự kiện | Cài đặt, Thành viên, Check-in, Hoàn tiền, Tổng quan | 9 thẻ trong Code Map bo 24, nền surface | — |

Chú thích bảng:
1. **Đã liên kết:**
   - Hàng `payout-account-row` bo 24.
   - Ô chữ tắt ngân hàng nền sunken; tên ngân hàng `label`.
   - Badge "Mặc định" neutral, kèm dòng "Đơn mới nhận tiền vào tài khoản này."; badge "Không nhận được tiền" danger.
   - "•••• 1234" `tabular-nums`; "Mã VA" `body-sm`, kèm nút chép.
   - "Đặt làm mặc định" `secondary` sm cao 40; "Hủy liên kết" `ghost` sm như code; "Thêm tài khoản" `secondary`.
   - Hộp hủy liên kết theo `ConfirmDialog`, như code.
2. **Bộ lọc:**
   - Ô tìm cao 48 như `input`.
   - Chip cao 40 từ `md`, 44 dưới `md`; chip cách nhau 8.
   - Chip tắt: nền sunken, chữ text, hover nền border (ở tối là hover-dark).
   - Chip bật: nền ink, chữ ink-foreground đậm 700, icon tích 16. Ở tối: nền brand-dark, chữ on-brand.
   - Số đếm `caption-strong`.
   - "Bỏ lọc" cao 44.
   - `aria-pressed` và hai nhóm giữ như code.
3. **Lưới Sự kiện:**
   - `event-card` nền surface, bo 24.
   - Ảnh nằm trong khung `duotone-image`, `img` có `filter` grayscale, badge nằm trên lớp duotone.
   - Không ảnh hoặc ảnh lỗi: `event-card-placeholder` như code, không duotone.
   - Tên `h3`; ngày theo Quyết định.
   - Khối tải bo 24.
4. **Thành viên:**
   - Khung bảng bo 24; bảng như 12.10.
   - Nút lọc đang chọn `primary`, nút khác `secondary`.
   - Menu của hàng bo 20.
   - `AlertDialog` và focus ban đầu như code.
   - Khối tải bo 24.

**Quyết định (Mason, 20/12/2026):**
1. Màu dòng ngày (lựa chọn B):
   - `event-card` giữ như code: dòng đếm ngược `event-card-countdown` là dòng ngày `brand-text`, dòng giờ `event-card-time` vẫn `text-muted-foreground`.
   - `assigned-event-card` và `scan-event-card` đổi dòng ngày sang `text-brand-text`.
   - Mỗi thẻ đúng một dòng màu nhấn.

**Quyết định sau review (Mason, 20/12/2026):**
1. Dòng ngày của `assigned-event-card` chỉ `text-brand-text` khi Sự kiện còn diễn ra: `status` là `published` hoặc `hidden` và chưa `ended`. Sự kiện đã kết thúc, đã hủy hay còn nháp giữ `text-muted-foreground` như code cũ, khớp lưới (dòng đếm ngược mất với đúng các trạng thái này). Review #9, #15; sửa tại chỗ, không revert.

</frozen-after-approval>

## Code Map

Gốc `apps/web/`.
- `O` = `app/(dashboard)/btc/[orgId]`
- `PA` = `O/tai-khoan-nhan-tien`
- `TH` = `O/thanh-vien`
- `EV` = `O/su-kien/[eventId]`

**Tài khoản nhận tiền:**
- `PA/shared.tsx`: `cardClass` :42 `rounded-lg`; khối tải `PageSkeleton` :48 `h-48 animate-pulse rounded-lg bg-muted`.
- `PA/linked-view.tsx`:
  - Hàng `<li>` :80-81 `… rounded-lg border p-4 …`. Bản mặc định thêm `border-foreground/25 bg-muted/40`.
  - Khối không khớp :334 `rounded-lg border border-dashed`.
  - `text-meta` :49, :50, :109, :316, :321.
  - Đã đúng, chỉ kiểm:
    - ô chữ tắt :91 `rounded-md bg-muted`, tên :97 `text-label`;
    - badge :98-99;
    - dòng số :101-106 `tabular-nums`;
    - "Đặt làm mặc định" :117 `secondary sm`, "Hủy liên kết" :128 `ghost sm`;
    - `ConfirmDialog` :231-253, confirm mặc định `destructive`.
- `PA/account-filters.tsx`:
  - Chip :29-30. Bật: `bg-foreground font-bold text-background`. Tắt: `bg-secondary text-secondary-foreground hover:brightness-95`. Ngang: `px-3`.
  - Số đếm :37-39: `… text-meta font-bold …`; bật `bg-background/20 text-background`.
  - Hàng chip `chipRowClass` :48-49: `gap-1.5`, chưa có đệm dọc cho vòng focus.
  - "Bỏ lọc" :110-119: `ghost`, `className="h-11 px-3"`. Đo thực tế 48 (mục hoãn).
  - Ô tìm :94 giữ 48.
  - Nhóm :122 và :135, `aria-pressed` :28: giữ.
- Mẫu cần chép: chip 12.10 ở `EV/orders-toolbar.tsx:72` (hàng chip), :90-93 (chip) và :102-106 (số đếm). Chép lớp, không chép `onFocus`.
- `PA/payment-service-block.tsx:89`, `PA/phone-form.tsx:91`: `text-meta`.
- Đã đúng, chỉ kiểm:
  - `PA/link-account-button.tsx:122` `hasAccounts ? 'secondary' : 'primary'`;
  - `PA/merchant-notice.tsx:36` `secondary`;
  - `PA/phone-form.tsx:96` `primary`;
  - `PA/payment-service-block.tsx:97` `primary`.

**Thẻ Sự kiện:**
- `O/organization-home.tsx`:
  - `EventCover` :44-68: `<img data-slot="event-card-image" className="aspect-video w-full bg-muted object-cover">`, `onError` → placeholder :60-67.
  - Thẻ :171 `… rounded-lg bg-card shadow-card …`.
  - Badge :175 `absolute top-3 left-3`, đứng sau `EventCover` trong DOM.
  - Đếm ngược :181 `text-meta font-semibold text-brand-text`. Tên :185 `line-clamp-2 text-title`.
  - `event-card-time` :109 `text-meta text-muted-foreground tabular-nums`.
  - Khối tải :207/:210 `h-72 … rounded-lg`.
  - `EmptyState` :366-372 `rounded-lg bg-card px-card-padding shadow-card`.
  - `text-meta` :109, :138, :181, :188, :196, :257, :290.
  - Đã đúng, chỉ kiểm: `SHORTCUT_CLASS` :70-72 không còn `focus-visible:outline*`; `CreateEventAction` :244/:254 `primary sm`.
- `app/(dashboard)/btc/assigned-events.tsx`: thẻ :25 `rounded-lg`, tên :34 `text-title`, ngày :37 `text-meta text-muted-foreground tabular-nums`, `text-meta` :37, :40.
- `O/quet-ve/scan-event-picker.tsx`: thẻ :70 `rounded-lg`, tên :74 `truncate text-title`, ngày :77, khối tải :26 `h-[72px] … rounded-lg`, `EmptyState` :90 `rounded-lg`. Nút :96 đã `primary sm`.
- `components/tickee/owner-only.tsx:40-52` và `components/tickee/coming-soon.tsx:22-27`: `EmptyState` `rounded-lg bg-card …`.
- `app/(dashboard)/btc/no-organization.tsx`: `EmptyState` không thẻ, đã đúng.
- Tham chiếu:
  - `globals.css:867-924` `.duotone-image`: `position: relative`, `isolation`, `border-radius: var(--radius-lg)`, `::before`/`::after` `z-index: 1`.
  - `.duotone-image img` có `filter: grayscale(1) contrast(1.1)`.
  - Cách dùng mẫu: `app/(public)/e/[slug]/event-hero.tsx:33`, `app/(landing)/page.tsx:72` (`rounded-none`).
  - Token: `text-h3` 20/28 600 (`globals.css:384`); `--brand-text` :52, bản tối :161.

**Thành viên:**
- `TH/member-accounts.tsx`: khung :416 `rounded-lg bg-card shadow-card`; khối tải :243 `h-24 animate-pulse rounded-lg bg-muted`; `text-meta` :80, :87, :155, :413, :437, :442, :450.
- `TH/member-accounts.tsx`, đã đúng, chỉ kiểm:
  - bảng `ui/table.tsx` :183-216, tên :152 `text-label`;
  - nút lọc :473-478 `primary`/`secondary` sm kèm `aria-pressed`;
  - `DropdownMenu` :114-139;
  - `AlertDialog` :509-543.
- `TH/member-account-form.tsx` `text-meta` :234, :262, :266, :319; `TH/credential-result.tsx` :48, :54.

**Tab Sự kiện:** thẻ `rounded-lg` đổi `rounded-xl` (mục hoãn của 12.11):
- `EV/event-settings.tsx:475`;
- `EV/google-sheets-section.tsx:70` (`cardClass`);
- `EV/cancel-event-section.tsx:156`;
- `EV/members-tab.tsx:30` (`cardClass`, 6 chỗ);
- `EV/member-assign-form.tsx:50`;
- `EV/checkin-tab.tsx:33`;
- `EV/checker-list.tsx:257`;
- `EV/refund-section.tsx:349`;
- `EV/event-tabs.tsx:91`.

`text-meta` cần đổi trong các file trên:
- `cancel-event-section.tsx` :181, :227;
- `checker-list.tsx` :81, :86, :92, :262;
- `checkin-tab.tsx:38`;
- `event-settings.tsx:445`;
- `event-tabs.tsx:47`;
- `google-sheets-section.tsx` :103, :108, :117, :120;
- `member-assign-form.tsx:190`;
- `refund-section.tsx` :364, :367, :423.

**Test:**
- Playwright chỉ có project di động.
- Spec có sẵn, kèm mock để dùng lại:
  - `e2e/payout-account.spec.ts`: `openPage` :162, `linkedAccount` :79, `MANY()` :1302, `suspended()` :124.
  - `e2e/event-list.spec.ts` (lưới).
  - `e2e/event-image.spec.ts`: ảnh thẻ :240-247 kiểm `object-cover` và tỉ lệ 16:9; placeholder :581, :600, :659.
  - `e2e/event-member-dashboard.spec.ts` (`assigned-event-card`).
  - `e2e/dashboard-shell.spec.ts`: Quét vé :501-562, `/cai-dat` :418.
  - `e2e/members.spec.ts`: khối Story 12.10 :618.
  - `e2e/event-settings.spec.ts`, `e2e/event-google-sheets.spec.ts`, `e2e/event-members.spec.ts`, `e2e/checkin-invite.spec.ts`, `e2e/event-refunds.spec.ts`, `e2e/event-overview.spec.ts`.
- Không test cũ nào đo bo 20 của các thẻ đổi.

## Tasks & Acceptance

**Execution:**
- [x] `PA/shared.tsx`, `PA/linked-view.tsx`, `PA/payment-service-block.tsx`, `PA/phone-form.tsx`:
  - `cardClass`, khối tải, hàng tài khoản và khối không khớp: `rounded-lg` → `rounded-xl`.
  - `text-meta` → `text-body-sm`.
  - Thuộc AC thẻ, hàng, khối tải, tạm ngừng bán.
- [x] `PA/account-filters.tsx`:
  - Chip, số đếm và hàng chip lấy đúng lớp của `orders-toolbar.tsx`: `px-2.5`, bật `bg-stage … dark:bg-primary …`, tắt `bg-muted text-foreground hover:bg-border`, `gap-2 -my-1.5 py-1.5 scroll-px-card-padding`, số đếm `text-caption-strong`.
  - "Bỏ lọc": `h-11 px-3` → `h-control-height-toolbar! px-3`.
  - Thuộc AC bộ lọc và mục hoãn "Nút 'Bỏ lọc' ở Tài khoản nhận tiền … cao 48px thay vì 44px".
- [x] `O/organization-home.tsx`:
  - Bọc `<img>` của `EventCover` trong `<span className="duotone-image block rounded-none">`; giữ nguyên lớp và thuộc tính của `img`. Placeholder không bọc.
  - Thẻ và khối tải: `rounded-lg` → `rounded-xl`.
  - Tên: `text-title` → `text-h3`.
  - Ngày: theo Quyết định.
  - `EmptyState`: `rounded-xl`.
  - `text-meta` → `text-body-sm`.
  - Thuộc AC lưới, ảnh, rỗng.
- [x] `app/(dashboard)/btc/assigned-events.tsx`, `O/quet-ve/scan-event-picker.tsx`:
  - Thẻ, khối tải, `EmptyState`: `rounded-xl`.
  - Tên: `text-h3`.
  - Ngày: theo Quyết định.
  - `text-meta` → `text-body-sm`.
- [x] `components/tickee/owner-only.tsx`, `components/tickee/coming-soon.tsx`: `EmptyState` → `rounded-xl`. Thuộc AC rỗng, không quyền.
- [x] `TH/member-accounts.tsx`, `TH/member-account-form.tsx`, `TH/credential-result.tsx`:
  - Khung và khối tải: `rounded-xl`.
  - `text-meta` → `text-body-sm`.
  - Thuộc AC Thành viên.
- [x] Chín file `EV` trong Code Map:
  - Thẻ: `rounded-lg` → `rounded-xl`.
  - `text-meta` → `text-body-sm`.
  - Thuộc mục hoãn "Thẻ của Cài đặt Sự kiện và các tab Sự kiện chưa soát còn bo 20".
- [x] Test `describe('Story 12.12 (light|dark)')` phủ mọi hàng Matrix, mỗi khối thêm vào spec có sẵn mock của trang đó:
  - `payout-account.spec.ts`: thẻ, hàng, badge, nút, chip ở 1280 và 390, hover, bật/tắt, số đếm, "Bỏ lọc" 44, không khớp, merchant, tạm ngừng, đang tải, lỗi.
  - `event-list.spec.ts` hoặc `event-image.spec.ts`:
    - thẻ bo 24, tên 20px;
    - màu ngày;
    - khung duotone có `img`, `filter` khác `none`, `elementFromPoint` ở tâm badge trả về badge;
    - placeholder không nằm trong `.duotone-image`;
    - khối tải, rỗng.
  - `event-member-dashboard.spec.ts`: `assigned-event-card`.
  - `dashboard-shell.spec.ts`: `scan-event-card`, rỗng Quét vé, `/cai-dat`, `OwnerOnly` không quyền.
  - `members.spec.ts`: khung, khối tải, nút lọc, menu 20.
  - Các spec tab Sự kiện: mỗi thẻ đổi một phép đo bo 24.

**Acceptance Criteria:**
- Given các trang trong Code Map, when đọc DOM, then mọi `data-slot`, `data-*`, `aria-*`, câu chữ và thứ tự trong Code Map vẫn có.
- Given scope guard `git diff 1ea611f1 <tree> --stat -- apps/api packages apps/web/lib`, then kết quả rỗng.
- Given grep `#[0-9a-fA-F]{3,8}` trên các dòng `.tsx` thêm mới, then kết quả rỗng.
- Given grep `text-meta` trên các file đã chạm, then kết quả rỗng.

## Implementation Notes

- Quy trình (20/12/2026): intent_gap Triage #9, #15 sửa tại chỗ thay cho revert, Mason chọn.
- Mã nguồn đúng Code Map, chỉ đổi `className` và thêm một thẻ bọc ảnh. Badge và nút tắt tự vẽ trên lớp duotone (khung `isolation`, đứng trước trong DOM), nên không cần `z-10`. `SHORTCUT_CLASS` và các nút "Tạo Sự kiện", Quét vé đã đúng từ trước, chỉ kiểm.
- Vá sau review (20/12/2026):
  - `event-not-found.tsx` và khối tải `LoadingContent` của `dashboard-shell.tsx`: `rounded-lg` → `rounded-xl` (review #3, #4, #10).
  - `img` ảnh bìa trong khung duotone: `bg-muted` → `bg-stage`, như `event-hero.tsx` (review #8).
  - Dòng ngày `assigned-event-card` chỉ `brand-text` khi Sự kiện còn diễn ra (Quyết định sau review).
  - Sửa comment `Chip` (review #20).
  - Test: kiểm thứ tự vẽ bằng cấu trúc thay cho `elementFromPoint`, màu số đếm chip bật, `scroll-padding-left`, `SiteHeader` ở `/btc`, thẻ giao theo trạng thái, "Không tìm thấy Sự kiện này.", khối tải khung.
- Test: `describe('Story 12.12 (light|dark)')` thêm vào 12 spec (`payout-account`, `event-list`, `event-image`, `event-member-dashboard`, `dashboard-shell`, `members`, `event-settings`, `event-google-sheets`, `event-members`, `checkin-invite`, `event-refunds`, `event-overview`). Test cũ không sửa, chỉ đổi dòng `import` ở `payout-account.spec.ts` và `event-list.spec.ts`.
- Hai mục hoãn giao 12.12 đã làm xong: "Bỏ lọc" 44 (`tai-khoan-nhan-tien/account-filters.tsx`, `h-control-height-toolbar!`) và chín thẻ tab Sự kiện bo 24. Đang ở `main` nên chưa ghi dòng "Đã xử lý" vào `deferred-work.md`; ghi khi commit.
- Kiểm cuối (20/12/2026, sau khi vá):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 882/882; build qua.
  - `pnpm test:e2e` 2668 passed, 32 skipped, 0 failed, không test đỏ rồi xanh.
  - Scope guard (`1ea611f1..ebc6d28c`, `apps/api packages apps/web/lib`) rỗng; grep hex trong `.tsx` thêm mới rỗng; các file đã chạm không còn `text-meta`.
- Kiểm thủ công chưa làm: xem ở sáng và tối, 390px và 1280px các trang Tài khoản nhận tiền (chưa liên kết, ba tài khoản có lọc), lưới Sự kiện (ảnh duotone), `/btc` của Thành viên, Quét vé, Thành viên, các tab Sự kiện. Đang ở `main` nên step-05 không ghi mục hoãn; Mason kiểm khi duyệt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Vòng 1 (20/12/2026). Diff `1ea611f1..8faab989`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Verification | Màu số đếm của chip đang bật ở Tài khoản nhận tiền không test nào đo | low | Gap đã kiểm: test 12.12 chỉ đo nền, cỡ và độ đậm của số đếm chip bật; `event-orders.spec.ts:1194` có đo màu này cho chip Đơn | patch |
| 2 | Verification | `scroll-px-card-padding` của hàng chip không có phép đo | low | Gap đã kiểm: xóa lớp này không test nào đỏ; một phép `toHaveCSS('scroll-padding-left', …)` là đủ | patch |
| 3 | Verification | `EventNotFound` (chỉ render ở Dashboard) còn bo 20, cạnh khung không quyền của `EventGate` đã bo 24 | low | `components/tickee/event-not-found.tsx:24` `rounded-lg`; gọi từ `su-kien/event-gate.tsx:145`, `dashboard-shell.tsx:562` | patch (gộp #10) |
| 4 | Verification | Khối tải của khung Dashboard còn bo 20, ngay trước khối tải bo 24 của trang | low | `components/tickee/dashboard-shell.tsx:155` `h-32 animate-pulse rounded-lg bg-muted`; cùng loại mục hoãn 12.11 #3 | patch (gộp #10) |
| 5 | Verification | Tên thẻ đổi sang `text-h3` (Bricolage) nằm trong khung `overflow: hidden` (`line-clamp-2`, `truncate`), có thể cắt dấu chồng của chữ hoa tiếng Việt | maybe-false | `text-title` cũ dùng font sans, `text-h3` dùng `--font-display` (`globals.css:616`); 20/28 còn 4px mỗi bên. Cần đo nét chữ "Ở", "Ẩ" bằng `measureText().actualBoundingBoxAscent`. Nếu đúng thì chỉ low | reject; defer story 12.14 (đã nhận lỗi dấu chạm nhau ở `display-sm`) |
| 6 | Edge | Chip tài khoản thiếu `onFocus` `scrollIntoView` như chip Đơn, nên vòng focus có thể bị cắt khi Tab tới chip khuất | maybe-false | Trình duyệt tự cuộn phần tử vừa nhận focus vào vùng nhìn thấy; đệm dọc 6px và `scroll-px` đã có. Thêm handler bị Never (khối frozen) cấm. Nếu đúng thì chỉ low | reject |
| 7 | Edge | Kiểm badge nằm trên lớp duotone bằng `elementFromPoint` không chứng minh được gì, vì `::before`/`::after` mang `pointer-events: none` | low | `globals.css:880-886`; `elementFromPoint` bỏ qua phần tử `pointer-events: none` | patch (gộp #13) |
| 8 | Edge | Ảnh lazy chưa tải xong trong khung duotone: nền `bg-muted` của `img` bị nhân lên nền chanh, hiện khối chanh lưới chấm thay cho ô xám | low | `.duotone-image img` `mix-blend-mode: multiply` trên `--duotone-highlight`. `event-hero.tsx:52-64` dùng `bg-stage` cho `img` trong cùng khung | patch |
| 9 | Edge | Dòng ngày `assigned-event-card` luôn `brand-text`, kể cả Sự kiện đã kết thúc, đã hủy hay còn nháp; còn ở lưới thì dòng nhấn (đếm ngược) mất với các trạng thái này | low | `assigned-events.tsx:37`; `assignedEventBadge` (`su-kien/event-status.ts:21`) có các trạng thái ended, cancelled, draft; lưới `organization-home.tsx` `countdown = null` khi draft, cancelled, ended | intent_gap (gộp #15): Quyết định B không nêu theo trạng thái |
| 10 | Edge | `EventNotFound` và khối tải khung Dashboard còn bo 20 | low | Như #3, #4 | patch (gộp #3, #4) |
| 11 | Edge | Phần chuyển quyền Owner đang ẩn vẫn bo 20 và còn `text-meta` | low | `cai-dat/ownership-transfer-section.tsx:60` và 4 dòng `text-meta`; Never (khối frozen) để nguyên phần ẩn | reject; defer story 12.14 |
| 12 | Blind | Badge nằm trên ảnh duotone, trái câu "Không đặt chữ lên ảnh duotone"; mép pill sáng gần trùng nền chanh (~1.06:1) | low | Matrix (khối frozen) chọn "badge nằm trên lớp duotone". Chữ nằm trên nền pill riêng nên vẫn đủ tương phản; mép pill không phải thông tin bắt buộc (SC 1.4.11) | reject; defer story 12.14 (soát tương phản, chờ N7) |
| 13 | Blind | Chỉ kiểm thứ tự vẽ cho badge, không kiểm cho nút tắt | low | Nút tắt nằm ngoài `Link` (`organization-home.tsx`, `EventShortcuts` sau `Link` trong `li`), `absolute`, đứng sau trong DOM nên vẽ trên; chưa có test | patch (gộp #7) |
| 14 | Blind | `rounded-md` (16) còn ở nút tắt `SHORTCUT_CLASS`, ô chữ tắt ngân hàng, chip "Mã VA", ô icon thẻ giao, dòng hoàn tiền; DESIGN chỉ dành `rounded.md` cho tooltip biểu đồ | low | DESIGN.md:537. Các lớp này có từ trước, diff không đổi | defer story 12.14 |
| 15 | Blind | Như #9: dòng ngày thẻ giao nhấn màu bất kể trạng thái | low | Như #9 | intent_gap (gộp #9) |
| 16 | Blind | Tên thẻ `h3` 20px lớn hơn tiêu đề nhóm `title` 18px phía trên | false | Đây là thang của chính spine: `event-card` `title: '{typography.h3}'` (DESIGN.md:216), tiêu đề khối `title`. Tiêu đề nhóm đậm 700, kèm số đếm và nút Hiện/Ẩn | reject |
| 17 | Blind | Phép đo 14px/22px vẫn qua trên code cũ, nên không giữ được việc đổi alias | false | `text-meta` và `body-sm` cùng 14/22 400 (`globals.css:396-399`, :467-471): không có hình nào để giữ. Grep `text-meta` trên file đã chạm rỗng | reject |
| 18 | Blind | Helper test (`CARD_1212`, `expectCard1212`, bảng RGB) chép ở khoảng 10 file | low | Chỉ người sửa test gặp; sửa cần file helper mới (như 12.10 #10, 12.11 #13) | reject |
| 19 | Blind | Test tìm phần tử theo vị trí (`+ span`, `.first()`, `.last()`); chip tài khoản thiếu `data-slot` cho nhãn và số đếm | low | Chỉ vỡ khi đổi thứ tự JSX; sửa phải thêm móc ở nhiều file rồi viết lại test | reject |
| 20 | Blind | Lớp chip chép giữa `account-filters.tsx` và `orders-toolbar.tsx`; comment `Chip` ghi "nền đậm", sai ở chế độ tối | low | Comment `account-filters.tsx:20`: ở tối chip bật nền chanh. Tách lớp chung phải sửa file của 12.10 | patch phần comment; reject phần tách lớp |
| 21 | Blind | "Bỏ lọc" 44 lệch ô tìm 48; nút "Xóa chữ đang tìm" 36 dưới 44 | false | Design Notes chọn ô tìm 48 (DESIGN chỉ hạ ô nhập xuống 44 trong hàng công cụ Đơn), sửa là sửa spec. Vùng chạm tối thiểu là 24 (SC 2.5.8); 44 chỉ là luật chip dưới `md` | reject |
| 22 | Blind | Chưa đo 3 chỗ dùng `cardClass` của `members-tab`; chưa đo chip số đếm 0 đậm 400 | false | `cardClass` là một hằng (`members-tab.tsx:30`), đã đo qua 4 chỗ dùng. Dòng `count === 0 && !active && 'font-normal'` không đổi trong diff | reject |
| 23 | Blind | Test `/btc` không có BTC chỉ kiểm cái không có, không kiểm `SiteHeader` có mặt | low | Test 12.12 trong `dashboard-shell.spec.ts` chỉ phủ định topbar mực và sidebar | patch |
| 24 | Blind | Mục hoãn `story: 12.12` còn mở; Implementation Notes trống | false | Step-05 ghi Implementation Notes và xử lý mục hoãn; đang ở `main` nên mục hoãn chỉ báo Mason | reject |

## Design Notes

**Chip tài khoản dùng lại lớp chip Đơn (12.10):** cùng token `filter-chip`. Ở tối, `--border` bằng `hover-dark` (`#2B2E22`), nên `hover:bg-border` đúng cả hai chế độ. Hàng chip có `overflow-x-auto`, nên cần đệm 6px (`-my-1.5 py-1.5`) để vòng focus không bị cắt. Không thêm `onFocus`, vì đó là hành vi mới.

**Chiều cao hàng công cụ:** "Bỏ lọc" về 44 như code định (`h-11`) qua `h-control-height-toolbar!`; đây là bẫy `cn()` của mục hoãn. Ô tìm giữ 48, vì DESIGN chỉ hạ ô nhập xuống 44 trong hàng công cụ danh sách Đơn.

**Duotone trên thẻ Dashboard** (tạm, chờ N7):
```tsx
<span className="duotone-image block rounded-none">
  <img … className="aspect-video w-full bg-muted object-cover" … />
</span>
```
- `rounded-none` vì thẻ đã `overflow-hidden rounded-xl`.
- `isolation` tạo stacking context riêng, và badge đứng sau trong DOM, nên badge vẽ trên lớp duotone. Nếu đo thấy bị che thì thêm `z-10` cho badge.
- Test cũ `event-image.spec.ts:242-246` vẫn đọc được `object-cover` và tỉ lệ của `img`.

**Hàng tài khoản bo 24 trong thẻ bo 24:** theo AC (`payout-account-row` `{rounded.xl}`).

## Verification

**Commands:**
- `pnpm typecheck` và `pnpm lint:deps`: qua.
- `pnpm --filter @tickee/web test`: qua.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web`: qua.
- `pnpm --filter @tickee/web exec playwright test` với các spec có khối Story 12.12, cộng `e2e/event-image.spec.ts`: xanh cả hai project.
- `pnpm test:e2e`: xanh. Test đỏ rồi xanh → mục hoãn `story: E2-8`.
- Scope guard như AC (so với tree `1ea611f1`): rỗng.

**Manual checks:**
- Xem ở sáng và tối, 390px và 1280px: Tài khoản nhận tiền (chưa liên kết, ba tài khoản có lọc), lưới Sự kiện, `/btc` của Thành viên, Quét vé, Thành viên, các tab Sự kiện.
