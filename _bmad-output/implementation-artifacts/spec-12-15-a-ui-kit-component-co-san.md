---
title: 'Story 12.15-a: UI kit Mực & Chanh, các khóa có component sẵn'
type: 'feature'
created: '2026-12-21'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '274e434b78361508889ba306ed2b9cfbd1137c65'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `/ui-kit` (`apps/web/app/(public)/ui-kit/ui-kit.tsx`) mới có 13 mục; khoảng 20 trong 69 khóa `components` của DESIGN.md (frontmatter dòng 179–249, trùng UX-DR117) có mặt. Kit còn sót bộ cũ:
- tiêu đề "Khối sân khấu";
- ảnh mẫu gradient coral `#FF4D6A` → `#1C1416` (`SAMPLE_IMAGE`, :64);
- khung thẻ `rounded-lg` (:294, :419, :479), trong khi DESIGN là `rounded.xl`.

Chưa có skeleton, checkbox tắt, `checkin-progress`.

**Approach:** Story 12.15 tách hai phần (Quyết định 1). Phần (a), spec này:
- dựng kit cho mọi khóa có component thật đã export, hoặc chỉ cần thêm từ khóa `export` cho hàm có sẵn;
- mỗi mục có nhãn tên khóa và `data-kit-key`;
- đủ trạng thái spine quy định;
- cập nhật các mục cũ;
- đáp được ở sáng và tối bằng nút đổi giao diện của header.

Phần (b) làm các khối chưa thành component: ô Hạng vé, `checkin-progress`, Màn quét, các khối Landing, `tag`. Muốn hiện chúng phải tách JSX ra component mà màn thật dùng lại.

## Boundaries & Constraints

**Always:**
- Mỗi mục là component thật của app với dữ liệu mẫu tĩnh. Không vẽ lại khối bằng class chép từ màn.
- Khung kit (lưới, nhãn khóa, nút mở overlay mẫu) là mã riêng của kit, đặt trong `app/(public)/ui-kit/`.
- Mỗi mục bọc trong phần tử có `data-kit-key="<khóa>"` và nhãn hiện tên khóa (chữ `caption`, mono). Sắp theo thứ tự frontmatter, chia nhóm như § Components.
- Mẫu nhân bản landmark hay điều hướng của trang (`site-header`, `dashboard-topbar`, `dashboard-sidebar`, `bottom-tab-bar`, `organization-switcher`), mẫu có `h1` (`event-hero`, `page-heading`), và mẫu có nút gây điều hướng hay fetch (`payment-summary`) đặt trong khung `inert`. Lý do: không trùng tên truy cập, không request, không nhảy focus.
- Overlay toàn màn, hoặc mẫu tự focus khi mount, chỉ mount khi bấm nút của kit: ba kết quả quét, `order-success-head`, `manual-lookup`.
- Mẫu rộng (bảng, sidebar, biểu đồ) nằm trong khung `overflow-x-auto`: ở 320px trang không cuộn ngang.
- Test mới trong `e2e/ui-kit.spec.ts`, `describe('Story 12.15-a (light|dark)')`, số đo `Math.round`, theme bằng `page.emulateMedia({ colorScheme })`.

**Never:**
- Không đổi props, hành vi, hook hay fetch của component. Ngoại lệ duy nhất là thêm `export` cho hàm có sẵn theo Quyết định 2.
- Không thêm route, API, hook mới. `page.tsx` giữ `force-dynamic` và cổng `TICKEE_UI_KIT`.
- Không đụng `apps/api`, `packages/`, `lib/` (chỉ import, gồm `scanView` của `lib/checkin/scan-view.ts`), Tingee, phân quyền.
- Không đặt `data-slot="scanner-screen"` trong kit: `globals.css:259` sẽ sơn mực cả `body`.
- Không đổi testid hay `id` cũ:
  - `kit-button-primary`, `kit-button-primary-on-light`, `kit-button-outline-lg`, `kit-tooltip-trigger`, `kit-sheet-trigger`, `kit-toast-error`, `kit-checkbox`, `kit-checkbox-checked`, `kit-duotone`, `kit-duotone-fallback`, `kit-dialog-trigger`, `kit-alert-dialog-trigger`, `kit-loading-button`, `kit-loading-clicks`;
  - `#kit-email`, `#kit-code`, `#kit-code-error`, `#kit-username`, `#kit-reason`, `#kit-reason-disabled`, `#kit-combobox`;
  - fieldset `kit-radio-filter`, `lock-target`, `purchase-form-field`.
- `kit-button-primary` vẫn trong khối mực và đứng liền trước `kit-button-primary-on-light` theo thứ tự Tab.
- Dữ liệu mẫu mới không chứa chuỗi mà test cũ tìm theo chữ: "Email", "Đặt lại", "Xem chi tiết", "Hiện thông báo", "Đã lưu thay đổi", "Trạng thái trống", "Tiêu đề lớn", "Số lần bấm được xử lý", "Tickee — Trang chủ".
- Test cũ chỉ được sửa selector hay câu chữ:
  - đổi tên vùng "Khối sân khấu" → "Khối mực";
  - thu phạm vi locator đếm (`status-badge` ×4, `status-banner` ×4, `[data-slot=stage-block]` strict, `.shadow-card` `.first()`, `banners.first()`) vào đúng vùng mục cũ.
  - Không sửa assertion.

**Quyết định** (Mason, 21/12/2026):
1. **Tách Story 12.15 làm hai.** (a) là spec này. (b) tách JSX thành component cho `ticket-tier-row`, `ticket-tier-row-unavailable`, `checkin-progress`, `scanner-screen`, `landing-header`, `landing-hero`, `landing-stat`, `landing-cta`, `tag` (màn thật dùng lại), rồi đưa vào kit; lập spec riêng sau khi (a) xong.
2. **Thêm `export`, không đổi gì khác** cho: `EventCard` (`organization-home.tsx:164`), `Card` và `Row` (`event-report-detail.tsx:92, :71`), `OrderSummary` (`order-view.tsx:202`), `RangePicker` (`organization-dashboard.tsx:59`), `ReasonField` (`moderation-dialogs.tsx:62`), `DashboardHeaderBar` (`dashboard-shell.tsx:80`). Kit import, có thể đặt bí danh (vd. `Card as KeyValueCard`).
3. **Tone:** kit hiện đủ 4 tone đang có (success, warning, danger, neutral) cho `status-badge` và `status-banner`. DESIGN.md ghi `accent` chưa dựng; không thêm mã.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Đủ khóa | `/ui-kit` 390 và 1280, sáng và tối | Mỗi khóa của phần (a) có đúng một `[data-kit-key]` hiện, nhãn đúng tên khóa; thêm `skeleton`, `checkbox` | N/A |
| Nút | Mục nút | Mọi biến thể; tắt (opacity .4); đang chạy (spinner, `aria-busy`) | N/A |
| Tone | `status-badge`, `status-banner` | Mỗi component đủ 4 tone success, warning, danger, neutral | N/A |
| `radio-filter` | Mục form | Chưa chọn, chọn, tắt, xem trước | N/A |
| `filter-chip` | `FilterChips` | Tắt, bật (`aria-pressed`), chip đếm 0 | N/A |
| `pagination` | Trang 1/13 và 13/13 | Trang đang xem; nút trước tắt ở trang 1, nút sau tắt ở trang cuối | N/A |
| `wizard-stepper` | 4 bước, đang ở bước 2 | Xong, hiện tại, sắp tới; một bản dòng mobile ("Bước 2/4 · …") ở mọi bề rộng | N/A |
| Kết quả quét | Bấm "Mở kết quả: Hợp lệ / Không hợp lệ / Đã dùng" | `ScanResultOverlay` thật đúng outcome (`scanView`), đóng như ở Màn quét | N/A |
| Không fetch | Tải kit, bấm mọi nút mẫu | Không request `/api/` nào ngoài request của header như trước 12.15 | N/A |
| Bộ cũ | Toàn trang | Không còn "Khối sân khấu"; không màu `#FF4D6A`, `#1C1416` trong nền hay ảnh mẫu; thẻ kit bo 24 | N/A |
| Hẹp | 320px | `scrollWidth` bằng bề rộng màn | N/A |

</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web`. C = `components/tickee`, U = `components/ui`, D = `app/(dashboard)/btc/[orgId]`, B = `app/(buyer)`.

Kit:
- `app/(public)/ui-kit/ui-kit.tsx`: 13 mục hiện có (`kit-stage`:202 … `kit-type`:478). Giữ các vùng "Chữ và số tiền", "Trạng thái trống" cùng tên. Đổi:
  - "Khối sân khấu" → "Khối mực";
  - `SAMPLE_IMAGE` sang màu Mực & Chanh;
  - `rounded-lg` của thẻ kit → `rounded-xl`.
- Có thể tách khung kit thành file con trong cùng thư mục (vd. `kit-item.tsx`).
- `page.tsx` không đổi. Kit đặt `data-layout="wide"` ở gốc (layout `(public)` đọc nó) để mẫu rộng có chỗ.

Khóa có component sẵn, dữ liệu tĩnh, props có sẵn:
- `focus-ring`: mục sẵn có (Tab trên nền sáng, trong khối mực, trong `data-surface="brand"`).
- `wordmark` (C/wordmark.tsx), `ink-block` (C/stage-block.tsx), `duotone-image` (lớp `.duotone-image`, mục cũ).
- Nút (U/button.tsx `variant` primary, primary-on-light, outline, secondary, ghost, destructive, link): trên nền sáng và trong khối mực; tắt; đang chạy.
- `input` (U/input, textarea, cỡ `h-control-height-toolbar`), `otp-input` (Input với class của `quen-mat-khau/reset-form.tsx:225`), `radio-filter`, checkbox (thêm tắt).
- `status-badge` (C/status-badge.tsx), `status-banner` (C/status-banner.tsx, thêm mẫu `onDismiss`), `offline-banner` (C/offline-banner.tsx).
- `toast`, `dialog` (+ `ConfirmDialog`), `sheet`, `tooltip`, `popover-menu` (`DropdownMenu` có mục hủy sau vạch ngăn), `tabs` (U/tabs.tsx).
- `data-table` (`OrdersTable`, `OrdersList` của D/su-kien/[eventId]/orders-table.tsx; khung kit ép `[&_…]:block` để hiện ở mọi bề rộng).
- `filter-chip` (`FilterChips`, D/su-kien/[eventId]/orders-toolbar.tsx:60), `page-size-select` và `pagination` (C/pagination.tsx).
- `progress-bar`, `countdown-chip`, `empty-state`, `quantity-stepper` (0/4, 2/4, 4/4), `purchase-bar` (`className="static"`, có và không có tổng).
- `recipient-trust-block`, `reassurance-line`, `ticket-card` (hợp lệ, đã check-in kèm `ticket-stamp`, đã hủy), `qr-plate`.
- `scanner-viewport` (`videoRef` rỗng, biến thể `offline`, `sending`).
- `stat-card`, `stat-card-revenue` (C/stat-card.tsx), `revenue-chart` (14 `DashboardDay` tĩnh).
- `wizard-stepper` (hai bản: đủ và dòng mobile, ép bằng class con).
- `needs-action-row` (`ReviewTable`, `ReviewList`, D/can-xu-ly/review-queue-list.tsx:38, :97).
- `skeleton` (U/skeleton.tsx).

Trong khung `inert`:
- `site-header` (C/site-header.tsx);
- `dashboard-topbar` (`DashboardHeaderBar`, Quyết định 2);
- `dashboard-sidebar` (C/dashboard-sidebar.tsx; `organization` mẫu `viewer: 'owner'`, `memberships` tĩnh; khung ép `[&_…]:flex static h-auto`);
- `bottom-tab-bar` (C/bottom-tab-bar.tsx; khung ép `static block`);
- `organization-switcher` (`variant="sheet"`);
- `event-hero` (P/e/[slug]/event-hero.tsx);
- `page-heading` (C/page-heading.tsx, tên có " — ");
- `payment-summary` (`OrderPayment`, B/orders/[code]/order-payment.tsx:90).

Mở bằng nút:
- `scan-result-overlay`, `scan-result-valid`, `scan-result-invalid`, `scan-result-used` (C/scan-result-overlay.tsx + `scanView`; một mục cho khóa chung, ba nút cho ba outcome);
- `order-success-head` (`OrderSuccess`, B/orders/[code]/order-success.tsx:71, `celebrate={false}`);
- `manual-lookup` (C/manual-lookup.tsx, ô trống; chọn props để không phát sinh fetch).

Theo Quyết định 2: `event-card`, `key-value-card`, `checkout-summary`, `segmented-control`, bộ đếm `input`, `dashboard-topbar`.

Tác dụng phụ chấp nhận, chỉ ở kit:
- `:has([data-slot=purchase-bar])` thêm đệm đáy `body` dưới `lg`;
- `bottom-tab-bar` và `dashboard-header-bar` đổi `scroll-padding`;
- `Link` của sidebar, tab bar, thẻ Sự kiện prefetch route mẫu ở bản build.

Test cũ dùng `/ui-kit`:
- `theme.spec.ts`: 63 test. Chỗ dễ vỡ: :209, :270, :385, :1016 (`stage-block` strict), :217, :235 (`.shadow-card` `.first()`), :654 (`status-badge` ×4), :758 (vùng "Khối sân khấu").
- `components.spec.ts`: 4 test; :32, :36-48 đếm badge, banner.
- `theme-toggle.spec.ts:189`.

Thu phạm vi đúng các locator đó (Boundaries), không sửa chỗ khác.

## Tasks & Acceptance

**Execution:**
- [x] `ui-kit.tsx` (và file con): khung `data-kit-key`, nhóm theo § Components, mục cũ cập nhật, mục mới theo Code Map.
- [x] Thêm `export` theo Quyết định 2.
- [x] Test cũ: thu phạm vi locator, đổi tên vùng.
- [x] `e2e/ui-kit.spec.ts`: phủ mọi hàng Matrix, sáng và tối, 390 và 1280.
- [x] DESIGN.md: ghi theo Quyết định 3; ghi phần (b) còn lại.

**Acceptance Criteria:**
- Given mọi hàng Matrix, when đo ở sáng và tối, then ra đúng cột Expected.
- Given `pnpm test:e2e`, then mọi test qua; test cũ chỉ đổi selector hay câu chữ.

## Implementation Notes

- Subagent (21/12/2026) làm đủ Tasks. Code kit: `app/(public)/ui-kit/` gồm `ui-kit.tsx` (viết lại), `kit-frame.tsx` (khung nhóm, mục, vùng, `inert`, cuộn ngang, thẻ), `kit-data.ts` (dữ liệu tĩnh theo contract), `kit-shared.tsx`, `kit-buyer.tsx` (Người mua; Thanh toán & Vé), `kit-checkin.tsx`, `kit-dashboard.tsx`. `export` thêm ở 7 hàm: `EventCard`, `Row` và `Card` (`event-report-detail.tsx`), `OrderSummary`, `RangePicker`, `ReasonField`, `DashboardHeaderBar`; không đổi gì khác. `page.tsx` không đổi. Không sửa `lib/`, `apps/api`, `packages/`.
- Trang: `h1` "Bộ giao diện", năm nhóm (`h2`) "Dùng chung", "Người mua", "Thanh toán & Vé", "Soát vé", "Dashboard BTC & Quản trị Tingee"; một đoạn "Chưa có trong kit" liệt kê 8 khóa phần (b) và mục ngoài khóa `checkin-progress`; nhóm "Mẫu khác" giữ vùng "Chữ và số tiền" và "Ô ảnh bìa" (không mang `data-kit-key`). 63 `data-kit-key` (61 khóa phần a + `checkbox` sau `otp-input`, `skeleton` sau `empty-state`); trong mỗi nhóm khóa theo thứ tự frontmatter.
- Lệch hay chọn thêm so với spec:
  - Khung `inert` mang thêm `aria-hidden="true"` (và `data-kit-inert`): Playwright vẫn thấy phần tử `inert` khi tìm theo role, nên không có thì `h1`, nút đổi theme, link "Tickee — Trang chủ" bị trùng. Có 8 khung.
  - Thứ tự Tab: `kit-button-primary` ("Mua vé") nằm trong khối mực cuối mục `button-primary`; mục `button-ink` mở đầu bằng `kit-button-primary-on-light`. Vùng "Khối mực" (mục `ink-block`) không còn nút.
  - "Đang chạy" của nút: checkbox "Hiện trạng thái đang chạy" (mặc định tắt) ở đầu phần Nút, bật thì mỗi mục nút thêm một mẫu `loading`; mặc định trang không có spinner nào (test giảm chuyển động của `components.spec.ts` đếm spinner cả trang). Mục cũ "Nút đang gọi mạng" (`kit-loading-*`, "Đặt lại") thành vùng trong mục `button-ink`.
  - `ticket-card` hiện hợp lệ và đã hủy; bản đã check-in kèm tem nằm ở mục `ticket-stamp` (mỗi khóa một mục).
  - `scanner-viewport`: truyền `title` là `h3` (không thêm `h1`); khung `data-theme="dark"` + `bg-scanner-screen` cao theo nội dung, khung camera cao tối thiểu 304px để khung ngắm (tối đa 280px) hiện đủ; ba mẫu "Đang quét", "Đang gửi", "Mất kết nối"; "Tra tay" mở cùng mẫu `manual-lookup`.
  - `manual-lookup`: gắn ở lần mở đầu rồi giữ (Sheet đóng có hiệu ứng); `text=""`, `onTextChange` không làm gì nên không tra. Sheet không có Trigger nên Radix không trả focus; kit tự trả focus về nút đã mở khi Sheet đóng.
  - Dữ liệu mẫu: ngày Sự kiện ở 2030 (đếm ngược của thẻ Sự kiện không đổi trạng thái theo ngày chạy); Đơn ở Trang Đơn có 3 Vé khớp `tickets` và "Vé k/3"; Đơn khác nội dung mang mã khác; chủ tài khoản nhận tiền là tài khoản của BTC.
  - Kết quả quét: một state chung, đóng thì focus về nút đã mở.
  - `data-table`, `needs-action-row`: ngoài ép `block`/`flex`, bảng có `min-w-[48rem]` để cuộn ngang trong khung bảng ở 390 thay vì bóp cột.
  - `wizard-stepper` bản đủ: thêm `[&_ol]:w-max` trong khung cuộn để tên bước không bị cắt ở 390.
  - `WIZARD_STEPS` lấy từ `event-wizard.tsx` (đã export sẵn).
  - Khung mục là `figure` `border-t pt-3 gap-3 min-w-0` (Design Notes ghi `gap-2`): chỉ khác bố cục.
- Test cũ chỉ đổi selector: `components.spec.ts` (badge, banner, icon banner thu vào vùng "Huy hiệu trạng thái", "Banner trạng thái"); `theme.spec.ts` (wordmark và `stage-block` thu vào vùng "Khối mực"; `.shadow-card` thu vào vùng "Trạng thái trống"; badge ×4 thu vào vùng; "Khối sân khấu" → "Khối mực"). `theme-toggle.spec.ts` không đổi.
- Kiểm (21/12/2026): `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test` (1237) qua. Build `@tickee/web` qua. `e2e/ui-kit.spec.ts` 60/60 (sau review: 76/76); `theme`, `components`, `theme-toggle` 192 qua, 4 bỏ qua. Lượt `playwright test` đủ (3200, 1,5 giờ, máy quá tải): 2809 qua, 327 đỏ ở 14 file, gần như cả 327 là "Test timeout of 30000ms exceeded" (E2-8); chạy lại 14 file đó: 914 qua, 40 bỏ qua, 0 đỏ. Scope guard `git diff 274e434b… <cây mới> --stat -- apps/api packages apps/web/lib` rỗng.
- Vá sau review (21/12/2026): 9 mục vá gửi cùng subagent triển khai, phủ các dòng patch #1, 2, 3, 7, 8, 9, 11 (bản đang quét), 15, 17, 20, 24 của Review Triage Log. Thêm ngoài lệnh vá: kit tự trả focus về nút đã mở Sheet Tra tay (Sheet không có Trigger); chỉ trong `kit-checkin.tsx`, `ManualLookup` không đổi.
- Kiểm cuối (21/12/2026, cây `2979f4ce`): `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test` (1237/1237), build `@tickee/web` qua; `pnpm test:e2e` 3152 passed, 64 skipped, 0 failed (23,9 phút). Scope guard rỗng. 327 ca hết giờ ở lượt đầy đủ của subagent ghi E2-8 trong `deferred-work.md`.
- Sprint-status: 12.15 giữ `in-progress` vì phần (b) (`deferred-work.md`, `story: 12.15-b`) chưa làm; như 12.14, chuyển `review` khi xong spec con cuối.

## Spec Change Log

## Review Triage Log

Nguồn: VG = Verification Gap, BH = Blind Hunter, EC = Edge Case Hunter.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | VG | `manual-lookup`, `order-success-head` không có test mở được: bỏ `setLookupMounted` hay `onClick` thì mọi test vẫn xanh | medium | Đã kiểm trước theo luật của lớp VG; "Đủ khóa" chỉ thấy `figure` có nút, "Không fetch" không assert gì sau khi bấm | patch |
| 2 | VG, BH, EC | `checkin-progress` được ghi là khóa `components` (`PART_B_KEYS`, "Chưa có trong kit", DESIGN.md:578) | low | Frontmatter có 69 khóa = 61 khóa phần (a) + 8 khóa phần (b); `checkin-progress` chỉ ở thân (:712, :772) và là mục thêm của UX-DR117. Sửa câu chữ | patch |
| 3 | VG | `waitForLoadState('networkidle')` (ui-kit.spec:337) xong ngay, không chờ request sau `selectOption` | low | Playwright: trang đã ở trạng thái đó thì resolve ngay. Sửa một dòng | patch |
| 4 | BH | Danh sách khóa chép tay ở 4 chỗ, không test nào so với DESIGN.md | low | DESIGN `final`, ít đổi; sửa cần đọc frontmatter từ `_bmad-output` trong e2e, hơn sửa trực tiếp | reject |
| 5 | BH | Test không so khóa với nhóm; `event-card` lẽ ra ở Dashboard | false (nhóm), low (test) | Thân § Components không có gạch đầu dòng `event-card`; thứ tự frontmatter đặt nó giữa `event-hero` và `ticket-tier-row` (Người mua), kit theo đúng. Thêm bảng khóa→nhóm là thêm độ phức tạp | reject |
| 6 | BH | Mẫu chép class từ màn (`otp-input`, `popover-menu`, nút Mua, ô hàng công cụ, `RadioDemo`) | low | Code Map chỉ định `otp-input` dùng class của `reset-form.tsx:225`, ô cỡ `h-control-height-toolbar`, `DropdownMenu` có mục hủy; đều ghép component thật bằng props. Tách component là ngoài phần (a) | reject |
| 7 | BH, EC | Dữ liệu Đơn mẫu lệch: `SAMPLE_ORDER` 3 vé 550.000đ nhưng Vé "1/2"; mã `TK7H3K9M2P` ở bảng Đơn là 2 vé 300.000đ đã thanh toán | low | `kit-data.ts`: `items` 2+1, `SAMPLE_PAID_ORDER.tickets` một vé `count: 2`; màn Thành công không có trạng thái này. Sửa dữ liệu tĩnh | patch |
| 8 | BH | `recipient-trust-block` mẫu: chủ tài khoản nhận "NGUYEN THI LAN" trùng người mua | low | `kit-data.ts` `recipient.accountName` = `buyer.name`; khối để báo tiền vào tài khoản BTC. Sửa một chuỗi | patch |
| 9 | BH, EC | Ngày mẫu `2027-03-13`: sau đó thẻ Sự kiện mất đếm ngược, đổi trạng thái | low | `eventCountdown` dùng `Date.now()` (`lib/event/countdown.ts:28`); sau `effectiveEndAt` trả `null`. Sửa: đẩy ngày mẫu ra xa | patch |
| 10 | BH, EC | `payment-summary` đổi sang "đang xác nhận" sau 15 phút mở kit | low | Đúng hành vi màn thật; tải lại là về đầu. Sửa cần đặt lại hạn theo giờ, hơn sửa trực tiếp | reject |
| 11 | BH | Thiếu trạng thái: `order-success-head` (email, pending, đã kết thúc); `scanner-viewport` mặc định (đang quét) | low | Danh sách trạng thái của intent không có các trạng thái này; Code Map chỉ định một mẫu `OrderSuccess`. Riêng bản đang quét là màn hay gặp nhất, thêm một mẫu không cờ là sửa trực tiếp | patch (bản đang quét); reject (phần còn lại) |
| 12 | BH | `manual-lookup` không gõ được, không thấy nút "Check-in" | low | Code Map chỉ định ô trống, chọn props để không fetch; gieo cache truy vấn là thêm độ phức tạp | reject |
| 13 | BH, EC | Mở mẫu màn Thành công thêm `h1` thứ hai; `KitRegion` "Nút đang gọi mạng" là `h3` dưới `h3` "Nút" | low | Spec chấp nhận mount khi bấm vì `OrderSuccess` tự focus `h1`; chỉ có sau khi người xem bấm. Đổi cấp tiêu đề cần thêm tham số | reject |
| 14 | BH | "Không fetch" không bấm nút gắn sau (footer Dialog, mục menu, nội dung `OrderSuccess`, Sheet Tra tay) | low | Đã đọc: footer Dialog, ConfirmDialog chỉ đóng; `OrderSuccess` không có nút gọi mạng; Tra tay ô trống không có hàng kết quả. Dò lặp nút mới là thêm độ phức tạp | reject |
| 15 | BH | Test `inert` chỉ đếm 8 khung, không kiểm đúng khóa | low | Mất `inert` ở `payment-summary` và thêm ở mục khác vẫn qua. Sửa trực tiếp: assert theo danh sách khóa | patch |
| 16 | BH | Test kết quả quét ngủ theo đồng hồ thật (`waitForTimeout(1_800)`), đua với tự đóng 1,5 giây | low | Qua cả ở lượt đủ quá tải (file không nằm trong 14 file đỏ). `page.clock` giả cả `requestAnimationFrame`, rủi ro cho hiệu ứng; hơn sửa trực tiếp | reject |
| 17 | BH | Kit ép bố cục bằng selector vào ruột component; `data-table`, `needs-action-row` không test cả bảng lẫn danh sách | low | "Đủ khóa" chỉ kiểm `figure` hiện. Sửa trực tiếp: assert bảng và danh sách cùng hiện ở 390 và 1280 | patch |
| 18 | BH | Dọn: prop `note` của `KitGroup`, `className` của `KitSample` không dùng; `noop` ×3; `EVENT_ID`, `endsAt` lặp; tên BTC ×7; chuỗi template | false | Không chỉ ra chỗ nào hỏng; prop không dùng vẫn chạy đúng | reject |
| 19 | BH | `Card`, `Row` tên chung export từ module route | low | Quyết định 2 của Mason | reject |
| 20 | BH | Ghi chú `/ui-kit` của DESIGN.md không nói mục thêm `checkbox`, `skeleton` | low | Cùng câu với #2, sửa trực tiếp khi sửa #2 | patch |
| 21 | EC | Kit gắn `purchase-bar`, `bottom-tab-bar`, `dashboard-header-bar`: đệm đáy `body`, `scroll-padding`, topbar lệch khi khóa cuộn | low | Code Map › Tác dụng phụ chấp nhận | reject |
| 22 | EC | Link của `EventCard` không `inert`: bấm thì rời kit sang route mẫu | low | Spec không xếp `event-card` vào khung `inert`; bấm link thì rời trang là hành vi link, trang kit không fetch | reject |
| 23 | EC | Test "Không fetch" qua dù có request prefetch RSC | false | Matrix chỉ tính request `/api/` và API; prefetch `Link` nằm trong Tác dụng phụ chấp nhận | reject |
| 24 | EC | Khung ngắm `scanner-viewport` bị cắt trong khung cao cố định `h-[26rem]` | medium | Ảnh 390 tối của subagent: cả "Đang gửi" lẫn "Mất kết nối" mất góc trên dưới của khung ngắm (`min(17.5rem, 70vw, 48dvh)` cộng tiêu đề, banner, nút vượt 416px). Mẫu vẽ sai component | patch |
| 25 | EC | Đóng banner bằng bàn phím: nút có focus bị gỡ, focus rơi về `body` | low | Chỉ ở mẫu của kit; sửa cần ref và effect | reject |
| 26 | EC | Tám test chỉ chạy một bề rộng | low | Hàng phụ thuộc bề rộng (Đủ khóa, pagination, wizard) chạy cả 390 và 1280; các hàng khác không đổi theo bề rộng | reject |

## Design Notes

Khung mục kit:

```tsx
<figure data-kit-key="button-primary" className="flex flex-col gap-2">
  <figcaption className="font-mono text-caption text-muted-foreground">button-primary</figcaption>
  {/* component thật */}
</figure>
```

## Verification

**Commands:**
- `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test`: qua.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm test:e2e`: qua. Lượt đủ đỏ hàng loạt vì hết giờ khi máy quá tải thì chạy lại file đỏ, ghi E2-8.
- Scope guard: `git diff <baseline_tree> <cây mới> --stat -- apps/api packages apps/web/lib` rỗng.
