---
title: 'Story 12.14-b: soát accessibility Mực & Chanh (tương phản, focus, vùng chạm, forced-colors)'
type: 'fix'
created: '2026-12-20'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '9d8e60a583498112413ce4d26fe201dcb7990d75'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Đo axe-core trên 22 trạng thái màn (sáng và tối, 375px và 1280px) không ra vi phạm nào. Nhưng đo trên pixel thật và soát mã còn các lỗ sau.

Vòng focus:
- Vòng của hai nút tắt trên ảnh bìa thẻ Sự kiện (Tổng quan BTC) dưới 3:1 tùy vùng ảnh: sáng 2.86 trên vùng mực, tối 1.13 trên vùng chanh.
- Ô tìm của `Command` (trong Combobox) bỏ vòng (`outline-none`). Trigger Combobox không đổi viền khi focus như `Input`.
- Trong 150ms đầu, vòng vẽ bằng `currentColor`, vì `transition-colors` chuyển cả `outline-color`.
- Vạch tab đang chọn che cạnh dưới vòng.

Tương phản và chỉ báo trạng thái:
- Dòng trạng thái camera ở Màn quét dùng màu thô; chỉ đạt 3.98:1 khi khung ngắm sáng (320×480, màn ngang).
- Mục đang chọn của sidebar `md`–`lg` ở chế độ sáng chỉ khác các mục khác bằng màu: nền 1.31, icon 2.8.
- `button-ink` tối gần như lẫn vào khối chanh tối (mép 1.05).

Chưa xử lý `forced-colors` ở các mục đang chọn, vạch tab và mép khối mực, chanh.

Khác:
- "Đăng nhập" `secondary` nằm trên thanh mực.
- Chip lọc Tài khoản Thành viên chỉ cách nhau 4px.

**Approach:** Story 12.14 tách ba spec con; đây là phần (b). Cách làm:
- sửa từng chỗ bằng `className` hoặc `globals.css`, dùng token và vòng focus chung;
- mọi xử lý `forced-colors` chỉ có hiệu lực khi `forced-colors: active`, chế độ thường không đổi;
- những ca đo ra mà giữ nguyên thì ghi lý do.

Phần (c) gồm chuyển động, responsive và nền tảng.

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện `apps/web`: JSX, `className`, `globals.css`, comment. Không sửa `lib/`.
- Vòng chung (`globals.css` `:focus-visible`: outline 3px, lệch 3px, `--ring`) giữ nguyên. Chỉ có hai chỗ ngoại lệ:
  - ô tìm `Command`: vòng lệch vào trong như toast, vì gốc `Command` có `overflow-hidden` cắt vòng ngoài;
  - nút tắt trên ảnh: thêm dải lót.
- `forced-colors` chỉ dùng biến thể `forced-colors:` hoặc `@media (forced-colors: active)`. Test so sánh giá trị tính toán ở chế độ thường trước và sau thay đổi.
- Mỗi chỗ sửa có test ở sáng và tối, đặt trong `describe('Story 12.14-b (light|dark)')`.
  - Số đo dùng `Math.round`.
  - Tỉ lệ tương phản tính bằng helper mới `e2e/contrast.ts` (công thức WCAG 2.x).
  - Test `forced-colors` dùng `page.emulateMedia({ forcedColors: 'active' })` và bỏ qua khi không phải Chromium.

**Never:**
- Không đụng `apps/api`, `packages/`, DB, route, hook, state, fetch, Tingee, phân quyền, `lib/checkin/scan-view.ts`, `lib/organizer/nav.ts`.
- Không thêm `axe-core` hay phụ thuộc nào vào repo. Lần đo tương phản chạy ngoài repo; test mới khóa từng chỗ sửa.
- Không đảo các quyết định trước:
  - `p-1.5` của `TabsList` và Dropdown (12.2 QĐ5);
  - +6px của tab bar (12.2 QĐ7);
  - `link` `sm` cao theo chữ (12.2 #24);
  - màu vòng của skip link (12.8);
  - chip `gap-2`, `-my-1.5 py-1.5`, `scrollIntoView` (12.10);
  - mục 30px của `segmented-control` và tab demo (12.7, 12.9);
  - mặt nạ `overflow-hidden` của `h1` Landing (12.7);
  - `gap-1` của `site-header` (12.4);
  - lối tránh `size={null}` và `h-11!` (12.14-a).
- Giữ nguyên, ghi lại cho lần đối chiếu spine:
  - `status-badge` trên ảnh duotone: nền badge đặc, chữ đạt (thấp nhất danger 4.70, tối 4.73); SC 1.4.11 không đòi mép cho pill không tương tác.
  - Cạnh trên vòng focus của `bottom-tab-bar` tràn ra nền trang (1.2–1.31); ba cạnh còn lại 14.39.
  - Cạnh vòng của mục chưa chọn đè lên mục đang chọn kề bên (`segmented-control`, chip, tab demo, sidebar desktop): một cạnh 2.86, tối 1.0; các cạnh khác 5.4–16.9.
  - `link` `sm` đứng riêng (cao theo chữ): axe `target-size` không báo, nhờ ngoại lệ khoảng cách của SC 2.5.8.
- Không làm việc của 12.14-c: chuyển động, responsive, nền tảng, glow vạch quét, tooltip 320px, test hình khung chờ, `text-h3` và `display-sm` cắt dấu, dải hở khi Radix khóa cuộn, khoảng chừa của `purchase-bar` khi thu phóng 200%. Riêng việc bỏ `outline-color` khỏi chuyển màu thì làm ở đây, vì đó là chuyện đúng màu vòng.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Nút tắt trên ảnh | Tổng quan BTC, Sự kiện có ảnh; Tab tới "Sao chép link bán vé", "Xem trang công khai" | Vòng `--ring` 3px lệch 3px như cũ, khe lệch lấp dải nền `card` 3px; vòng so với dải ≥ 3:1 (sáng 6.58, tối 15.6) | N/A |
| Camera tạm dừng | Màn quét offline ở 320×480 và 667×375, khung ngắm trắng | Chữ `stage-foreground` trên lớp `scrim`, ≥ 4.5:1 trên nền trắng sau lớp phủ; pill "Đang gửi…" nền `scrim` | N/A |
| Sidebar `md`–`lg` | 768–1023px, sáng, mục đang chọn | Mục đang chọn giữ nền chanh, thêm viền mực trong 2px (`foreground`), chỉ ở `md`–`lg` và chế độ sáng; mép so với nền trắng ≥ 3:1. Từ `lg` và chế độ tối không đổi | N/A |
| `forced-colors` | Chromium, `forcedColors: 'active'`: `segmented-control`, tab demo Landing, bước hiện tại của `wizard-stepper` (≥ `md`), mục chọn sidebar, nút trang hiện tại, chip lọc bật (Đơn, Tài khoản nhận tiền, Tài khoản Thành viên) | Mục chọn nền `Highlight`, chữ `HighlightText`; vạch tab và vạch tiến độ demo `CanvasText`; khối mực, chanh có mép `CanvasText` 1px; chip có viền. Chế độ thường không đổi | N/A |
| Combobox | Chọn ngân hàng ở Tài khoản nhận tiền: focus trigger; mở danh sách | Trigger viền `ring` như `Input`; ô tìm có vòng 3px `--ring` nằm trong mép ô | N/A |
| Màu vòng khi chuyển | Tab tới mục `segmented-control` | `outline-color` bằng `--ring` ngay lúc focus (đo ở 0ms) | N/A |
| "Đăng nhập" trên mực | Khách: topbar Dashboard khi `/me` 401 trước lúc chuyển, `/admin` khi `/me` lỗi | Kiểu `outline` trên mực: nền trong suốt, viền 1.5px và chữ `foreground` của mực. Header sáng (Landing) vẫn `secondary` | N/A |
| Chip Thành viên | Bộ lọc trạng thái ở Tài khoản Thành viên | Hai chip cách nhau 8px; thứ tự Tab không đổi | N/A |
| Tab đang chọn | `TabsTrigger` đang chọn nhận focus bàn phím | Vòng focus đủ bốn cạnh, nằm trên vạch; vạch vẫn hiện ngoài chỗ chồng | N/A |
| `button-ink` tối | Nút cuối Landing, `purchase-bar` ở chế độ tối | Không đổi; DESIGN.md ghi mép 1.05 (nhận diện bằng nhãn 17.81) | N/A |
| Nút tra tay | Màn quét, ô tra tay | Đo được cao 44 | N/A |

**Quyết định** (Mason, 20/12/2026):
1. Sidebar `md`–`lg`, chế độ sáng: mục đang chọn giữ nền chanh, thêm viền mực trong 2px.
2. `button-ink` tối trên khối chanh tối: giữ như spine. Ghi vào DESIGN.md › Tương phản › Component, như mép `button-primary` sáng (1.31, nhận diện bằng nhãn).
3. Vạch tab đang chọn: vòng focus nằm trên vạch (vạch vẽ ở lớp dưới của tab).

**Quyết định sau review (Mason, 20/12/2026):** trong `forced-colors`, vạch tiến độ của tab demo Landing dùng `HighlightText`, không `CanvasText` như hàng `forced-colors` của Matrix, vì vạch nằm trên tab đang chọn đã tô `Highlight` (`CanvasText` trên `Highlight` khoảng 1.4–1.8:1). Vạch của `tabs` dùng chung (tab không tô nền) giữ `CanvasText`. Triage #1, #14.
</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web`. `D` = `app/(dashboard)/btc/[orgId]`.

Vòng focus:
- `app/globals.css:771-774`: rule chung `:focus-visible`. Thêm một rule nền (`outline-color: var(--ring)` cho mọi phần tử), để `transition-colors` không còn đi từ `currentColor`.
- `app/globals.css:881-895`: `@media (forced-colors: active)` đang có. Thêm mép `CanvasText` 1px (`outline` lệch −1px) cho `[data-surface='ink' | 'brand' | 'ink-brand']`. Không áp khi chính khối đang `:focus-visible`; bỏ các cột con `landing-stat` (`app/(landing)/page.tsx:231`).
- `D/organization-home.tsx:75-77` `SHORTCUT_CLASS`: thêm dải lót khi focus, ví dụ `focus-visible:shadow-[0_0_0_3px_var(--card)]`; hết focus thì `shadow-card` quay lại. Kỹ thuật WCAG C40.
- `components/ui/command.tsx:22-36` `CommandInput`: input giữ `outline-none`. Wrapper hiện vòng khi input `:focus-visible`: outline 3px `--ring`, lệch −3px, nằm trong mép.
- `components/ui/combobox.tsx:78`: trigger thêm `focus:border-ring` như `components/ui/input.tsx:19`.
- `components/ui/tabs.tsx:41`: vạch `::after` vẽ ở lớp dưới của tab (Quyết định 3), ví dụ `isolate after:-z-10` trên `TabsTrigger` (tab không có nền nên vạch vẫn hiện). Kiểm lại hover và chế độ tối.

Tương phản:
- `components/tickee/scanner-viewport.tsx`:
  - `:109` `bg-black/50` → `bg-scrim`;
  - `:114` `text-white` → `text-stage-foreground`;
  - `:121` `bg-black/60` → `bg-scrim`.
  Token ở `globals.css:43,60` (`--stage-foreground`, `--scrim` #0B0C08 60%).
- `components/tickee/dashboard-sidebar.tsx:58-66`: mục đang chọn thêm viền mực trong 2px chỉ ở `md`–`lg`, chế độ sáng (Quyết định 1), ví dụ `md:max-lg:ring-2 md:max-lg:ring-inset md:max-lg:ring-foreground dark:ring-0`.
- `button-ink` tối trên chanh: không sửa code (Quyết định 2). Thêm một dòng vào bảng DESIGN.md › Tương phản đã kiểm › Component (cạnh dòng "Mép `button-primary`"), test đo mép 1.05 và nhãn 17.81.

`forced-colors`, mục đang chọn (`forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]`, áp cả cho con tự đặt màu):
- `D/tong-quan/organization-dashboard.tsx:74-79` (`segmented-control`);
- `app/(landing)/product-demo.tsx:229-231`: tab demo; vạch tiến độ `forced-colors:bg-[HighlightText]` (nằm trên tab `Highlight`, Quyết định sau review);
- `components/tickee/wizard-stepper.tsx:43` (vòng số bước hiện tại);
- `components/tickee/dashboard-sidebar.tsx:62` (mục chọn);
- `components/tickee/pagination.tsx:35` (nút trang hiện tại);
- chip bật ở `orders-toolbar.tsx:89-93` và `account-filters.tsx:32`; chip có viền `forced-colors:border-[CanvasText]`;
- `D/thanh-vien/member-accounts.tsx:471-480`: chip `primary` bật không có viền, chip `secondary` tắt có viền;
- `components/ui/tabs.tsx:41`: vạch đang chọn `forced-colors:after:bg-[CanvasText]`;
- `quantity-stepper.tsx:29`, `.radio-filter`, `duotone-image`: đã xử lý, giữ.

Khác:
- `components/tickee/account-menu.tsx:72-77`: nút "Đăng nhập" `secondary` `sm`. Thêm lớp `in-data-[surface=ink]:` cho đúng kiểu `outline` trên mực: nền trong suốt, viền 1.5px `foreground`, chữ `foreground`, hover `bg-accent`. Trong khối mực, `--foreground` và `--accent` đã là giá trị mực (`globals.css:213,218`). Đối chiếu biến thể `outline` ở `components/ui/button.tsx`. `InkTopbar` đặt `data-surface="ink"` (`ink-topbar.tsx:21`).
- `D/thanh-vien/member-accounts.tsx:471`: `gap-1` → `gap-2`.
- `components/tickee/manual-lookup.tsx:111-115`: không sửa; test đo cao 44.

Test: `e2e/contrast.ts` (mới) chứa `luminance`, `contrastRatio`, cách đọc màu tính toán và màu nền đã trộn của tổ tiên. Thêm `describe('Story 12.14-b …')` vào:
- `organization-dashboard.spec.ts` (nút tắt, `segmented-control`);
- `checkin-scan.spec.ts` (camera);
- `dashboard-shell.spec.ts` (sidebar, "Đăng nhập");
- `admin-payment-service.spec.ts` hoặc spec Quản trị ("Đăng nhập");
- `payout-account.spec.ts` (Combobox, chip);
- `members.spec.ts` (chip);
- `landing.spec.ts` (tab demo, CTA);
- `event-draft.spec.ts` (`wizard-stepper`);
- `organization-orders.spec.ts` (chip, phân trang);
- `checkin-lookup.spec.ts` (nút tra tay);
- `theme.spec.ts` (màu vòng lúc 0ms, khối mực trong `forced-colors`).

Mock dùng lại `organizer-mock.ts`, `checkin-mock.ts`, `admin-mock.ts`, `identity-mock.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `app/globals.css`: `outline-color` nền; mép khối trong `forced-colors`; comment.
- [x] `D/organization-home.tsx`: dải lót vòng của nút tắt.
- [x] `components/ui/command.tsx`, `components/ui/combobox.tsx`: vòng trong cho ô tìm, `focus:border-ring` cho trigger.
- [x] `components/tickee/scanner-viewport.tsx`: token `stage-foreground`, `scrim`.
- [x] Các file `forced-colors` ở Code Map; `components/ui/tabs.tsx` (Quyết định 3), `dashboard-sidebar.tsx` (Quyết định 1).
- [x] `components/tickee/account-menu.tsx`; `member-accounts.tsx` `gap-2`.
- [x] `e2e/contrast.ts` và các `describe('Story 12.14-b …')`, phủ mọi hàng Matrix ở sáng và tối.
- [x] DESIGN.md: ghi các ca giữ nguyên vào bảng Tương phản › Vòng focus hoặc Component; ghi Quyết định 2; ghi dải lót nút tắt trên ảnh và vòng trong của ô tìm `Command` ở mục focus.

**Acceptance Criteria:**
- Given các màn ở Matrix, when đo ở sáng và tối, then mỗi hàng ra đúng cột Expected, và các tỉ lệ ghi ở đó tính bằng `e2e/contrast.ts`.
- Given chế độ thường, when so giá trị tính toán của các phần tử có lớp `forced-colors:` trước và sau, then không đổi.
- Given mã nguồn `app components`, when tìm `focus-visible:outline-2|focus-visible:outline-offset-2|focus-visible:ring|focus:ring|focus:outline`, then rỗng.
- Given `pnpm test:e2e`, then mọi test qua, gồm test cũ không sửa assertion.

## Implementation Notes

- Subagent (20/12/2026) làm đủ Tasks. Code: `globals.css`, `organization-home.tsx`, `command.tsx`, `combobox.tsx`, `scanner-viewport.tsx`, `tabs.tsx`, `dashboard-sidebar.tsx`, `organization-dashboard.tsx`, `product-demo.tsx`, `wizard-stepper.tsx`, `pagination.tsx`, `orders-toolbar.tsx`, `account-filters.tsx`, `member-accounts.tsx`, `account-menu.tsx`. Không sửa `lib/`, `apps/api`, `packages/`.
- Test mới `Story 12.14-b (light|dark)` ở 13 spec e2e, phủ 11 hàng Matrix: `event-list` (1), `checkin-scan` (2), `dashboard-shell` (3, 4, 7), `organization-dashboard` (4, 6), `landing` (4, 7, 10), `event-draft`, `event-orders`, `payout-account` (4), `theme` (4, 5, 6), `admin-payment-service` (4, 7, 9), `members` (4, 8), `public-event` (10), `checkin-lookup` (11). Tỉ lệ tính bằng `e2e/contrast.ts` (WCAG 2.x, `Math.round` 2 chữ số); test `forced-colors` bỏ qua trên WebKit. Test cũ không sửa assertion; chỉ thêm tham số `events` (mặc định như cũ) cho `openList` của `event-list.spec.ts`.
- Lệch so với spec, đã xử lý:
  - Hai nút tắt trên ảnh nằm ở danh sách Sự kiện `/btc/[orgId]` (`organization-home.tsx`), không ở Tổng quan. Test ở `event-list.spec.ts`, ảnh bìa giả nửa mực nửa chanh; đo cả điểm ảnh thật (dải `card` ở 0–3px, vòng ở 3–6px).
  - Trang Tài khoản nhận tiền không có `Combobox`. Test hàng 5 ở `/ui-kit` (`#kit-combobox`); `Combobox` thật dùng ở `member-assign-form.tsx`, `checker-assign.tsx`.
  - Tỉ lệ chữ `stage-foreground` trên `scrim` phủ trắng đo được 4.70:1 (≥ 4.5), không phải 4.74 như ước lượng ban đầu; đã ghi 4.70 vào comment và DESIGN.md.
  - Viền sidebar dùng `md:max-lg:not-dark:ring-*` thay cho `dark:ring-0` của ví dụ: chế độ tối giữ nguyên `box-shadow` ở mọi bề rộng.
  - Vòng sáng không dải lót so với vùng `duotone-mid` chỉ 2.00 (thấp hơn 2.86 ở vùng mực); DESIGN.md ghi cả hai.
- Ghi chú đo: Chromium ở `forced-colors` giữ alpha 0 cho nền trong suốt nhưng đổi kênh màu (`rgba(255, 255, 255, 0)`), nên test so alpha. Bật tắt `forced-colors` kích hoạt `transition-colors`, nên `computed()` của `contrast.ts` chờ chuyển màu xong mới đọc. Hover "Đăng nhập" đo trong nhóm `chuột` (`isMobile: false`), như 12.8.
- Đối chứng (spec tạm, đã xóa): bỏ `z-index` âm của vạch thì điểm ảnh cạnh dưới vòng ra màu vạch (mực) thay vì vòng; đặt lại `outline-color: currentColor` thì lúc Tab có chuyển màu `outline-color` (`rgb(17, 19, 9)` ở 0ms). Hai test tương ứng bắt được lỗi cũ.
- CSS build: 6 khai báo `Highlight`/`HighlightText`/`CanvasText` đều nằm trong `@media (forced-colors: active)`. Chỉ skip link tự đặt màu vòng; không chỗ nào dựa vào `outline-color: currentColor`.
- DESIGN.md: Vòng focus (nút tắt không dải và có dải, ô tìm `Command`, cạnh trên vòng `bottom-tab-bar`, cạnh vòng đè mục chọn, vạch tab); Component (`button-ink` tối 1.05/17.81 theo Quyết định 2, sidebar `md`–`lg`, `status-badge` trên duotone, `link sm`, nút "Check-in" 44); bảng màn quét (dòng trạng thái 4.70); Elevation › Vòng focus (ngoại lệ, `forced-colors`); bullet sidebar, topbar khách, `tabs`.
- Kiểm (20/12/2026): AC grep trong `app components` rỗng; `pnpm typecheck`, `pnpm lint:deps` qua; unit 1231/1231 (67 file); build qua. Scope guard `9d8e60a5..3b49719d` (`apps/api packages apps/web/lib`) rỗng.
- `pnpm test:e2e`: 2936 passed, 52 skipped (34 cũ + 18 test `forced-colors` bỏ qua trên WebKit), 4 failed, 28,8 phút. Cả 4 lỗi là hết giờ khi máy quá tải (load average ~13): chờ hydrate và `page.goto` ở `event-settings.spec.ts:998, 1081`, `beforeEach` chỉ gọi `emulateMedia` ở `landing.spec.ts:674, 1018` (Story 12.7, không đụng code của story này). Chạy lại trọn `event-settings.spec.ts` và `landing.spec.ts`: 252 passed, 2 skipped, 0 failed.
- Kiểm thủ công chưa làm: Windows High Contrast thật (chỉ giả lập Chromium), trình đọc màn hình. Đang ở `main`, chưa commit.

- Quy trình (20/12/2026): intent_gap Triage #1, #14 (vạch tiến độ demo `HighlightText` trái hàng `forced-colors` của Matrix) sửa tại chỗ thay cho revert, Mason chọn. Lỗi phân loại: lúc triage xếp patch, phát hiện lệch Matrix sau khi vá.
- Vá sau review vòng 1 (20/12/2026, Triage #1–7, #9, #12–17, #19, #20):
  - `forced-colors`: vạch tiến độ demo `HighlightText`; tab đang chọn và hàng đang chọn trong Sheet "Thêm" của `bottom-tab-bar` nền `Highlight`; mục đang trỏ của `CommandItem` nền `Highlight`; nút tắt trên ảnh vòng lệch 0 (dải lót mất khi `box-shadow` bị ép `none`).
  - Test mới: mép `forced-colors` của `purchase-bar` (`public-event.spec.ts`); `Combobox` thật ở form gán Thành viên (`event-members.spec.ts`); `bottom-tab-bar` 375px (`dashboard-shell.spec.ts`); mục Combobox đang trỏ (`theme.spec.ts`); nút tắt trong `forced-colors` (`event-list.spec.ts`).
  - Test sửa: `landing.spec.ts` dừng đồng hồ sau khi tải (`pauseAt`) để demo không tự chuyển; tỉ lệ ở `dashboard-shell`, `event-list` tính từ màu tính toán, không từ hằng; tên test Combobox ở `/ui-kit` nói đúng điều nó kiểm. `contrast.ts` thêm `rgbOf()`, `computed()` chờ bằng `getAnimations()` thay hai khung hình (đồng hồ dừng làm treo).
  - DESIGN.md: frontmatter `focus-ring.preset`, `scanner-viewport` (`status`, `paused-overlay`, `sending-pill`), `dashboard-sidebar.active-ring-md`; dòng "cạnh vòng đè mục đang chọn" chỉ còn ca chạm thật (`segmented-control` 2.86/1.00, sidebar 5.02/1.00); câu màu vòng đặt sẵn chuyển vào rule chung; `text-link` `sm` thành luật theo chỗ đặt; danh sách `forced-colors` thêm `bottom-tab-bar`, `Combobox`.
  - Bác: #8 (đóng mục hoãn, ghi kiểm thủ công là việc của step-05), #10, #11, #18.
- Matrix Test Audit: đủ 11 hàng. Hàng 5 ghi màn Tài khoản nhận tiền nhưng màn đó không có `Combobox`; phủ bằng `/ui-kit` và form gán Thành viên (`member-assign-form.tsx`).
- Kiểm cuối sau vá (20/12/2026, cây `5150d487`):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 1231/1231 (67 file); build qua.
  - `pnpm test:e2e`: 2809 passed, 60 skipped, 143 failed trong 41,6 phút. Mọi ca đỏ ở `ios-webkit`, dồn trong bảy file liền nhau, gần hết quá 30 giây khi máy quá tải (load average 15 phút là 75). Chạy lại bảy file trên `ios-webkit`: 233 passed, 4 skipped, 0 failed. `android-chromium` xanh hết ở lượt đầy đủ. Ghi E2-8 ở `deferred-work.md`.
  - Scope guard `9d8e60a5..5150d487` (`apps/api packages apps/web/lib`) rỗng; grep AC lớp focus riêng trong `app components` rỗng.
- Sprint-status: 12.14 giữ `in-progress`, không đặt `review`, vì 12.14-c chưa làm.
- Kiểm thủ công chưa làm: Windows High Contrast thật (chỉ giả lập Chromium), trình đọc màn hình, các chỗ đổi ở sáng và tối (vòng nút tắt trên ảnh, dòng camera, sidebar 768–1023px, "Đăng nhập" trên thanh mực, ô tìm Combobox, vạch tab khi focus). Đang ở `main`, chưa commit.

## Spec Change Log

## Review Triage Log

Vòng 1 (20/12/2026). Diff `9d8e60a5..2e3ff2a4`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Blind | Vạch tiến độ tab demo `CanvasText` nằm trên nền `Highlight` của tab đang chọn | medium | `product-demo.tsx:230,242`: Windows chỉ bảo đảm cặp `HighlightText`/`Highlight`; `CanvasText` trên `Highlight` khoảng 1.4–1.8:1, vạch gần mất. Cách sửa trái hàng Matrix đã khóa: lẽ ra là intent_gap; phát hiện sau khi vá | intent_gap → sửa tại chỗ (Mason chọn) |
| 2 | Blind | Mục đang trỏ của Combobox (`CommandItem` `data-[selected=true]:bg-accent`) mất trong `forced-colors` | medium | `command.tsx:71`: cmdk giữ focus ở ô tìm nên mục không có vòng; nền `accent` bị ép về `Canvas`, không thấy Enter sẽ chọn mục nào. Intent nhận "mục đang chọn" trong `forced-colors` | patch |
| 3 | Blind | Tab đang chọn của `bottom-tab-bar` và hàng đang chọn trong Sheet "Thêm" không có `Highlight` | medium | `bottom-tab-bar.tsx:58,146`: pill `bg-primary` và hàng `bg-accent` bị ép về `Canvas`, chỉ còn độ đậm; sidebar cùng điều hướng đã có `Highlight`. Code Map liệt kê thiếu, Intent nhận | patch |
| 4 | Blind | Dải lót 3px của nút tắt trên ảnh mất trong `forced-colors` | medium | `box-shadow` bị ép `none` trong `forced-colors`, ảnh không bị chỉnh; vòng lại nằm thẳng trên ảnh, đúng ca dải lót định sửa | patch |
| 5 | Blind | Frontmatter DESIGN.md chưa theo (`dashboard-sidebar` viền `md`–`lg`, `scanner-viewport` `scrim`, `focus-ring` màu đặt sẵn) | low | Chỉ văn và bảng đổi; ai đọc khóa `components` (12.15 dựng `/ui-kit` theo 69 khóa) lấy giá trị cũ. Sửa thẳng | patch |
| 6 | Blind | Dòng DESIGN "cạnh vòng đè mục đang chọn kề bên" sai | low | Chip cách nhau `gap-2` (8px), vòng ra 6px nên không chạm (`orders-toolbar.tsx:74`); sidebar sáng mục chọn là chanh, `focus` so với `brand` 5.02 đạt, chỉ tối 1.0 | patch |
| 7 | Blind | Ghi chú "màu vòng đặt sẵn" nằm dưới "Ngoại lệ của vòng chung" | low | Đây là đổi rule nền cho mọi phần tử, không phải ngoại lệ; người đọc hiểu sai phạm vi | patch |
| 8 | Blind | `deferred-work.md` chưa có dòng "Đã xử lý" cho các mục 12.14 đã làm; kiểm thủ công chưa ghi | false | Đóng mục hoãn và ghi kiểm thủ công là việc của step-05 (mục "Mục hoãn", "Kiểm thủ công chưa làm"), không phải của diff; trên `main` hai mục đó bỏ qua và báo người dùng | reject |
| 9 | Blind | Một số tỉ lệ trong test tính từ hằng (`dashboard-shell` `ratio(hex('#C6F135'), surface)`, `event-list` `ratio(c.ring, c.card)`) | low | `dashboard-shell.spec.ts:1806-1808`: đổi token thì test vẫn qua. Sửa thẳng: đọc màu tính toán | patch |
| 10 | Blind | Khung test lặp giữa các spec (`shadowLayers`, `OUTLINE_BORDER_1214B`, hằng màu) | low | Lặp thật nhưng chỉ hai project trình duyệt; gom về `contrast.ts` là refactor nhiều file, khó gặp lỗi khi dùng | reject |
| 11 | Blind | Test "Đăng nhập" ở Quản trị chờ thử lại `/me` 5xx thật (1s + 2s) | low | Chờ 3s trong hạn 10s; sửa cần `page.clock` cho cả luồng thử lại, thêm độ phức tạp; khó gặp | reject |
| 12 | Blind | Combobox chỉ test ở `/ui-kit`; tên test nói "vòng chỉ có khi ô tìm đang focus" mà không kiểm | low | Matrix hàng 5 ghi màn Tài khoản nhận tiền (không có `Combobox`); `Combobox` thật ở `member-assign-form.tsx:167`, `checker-assign.tsx:160` chưa phủ. Khớp lỗ Matrix Test Audit | patch |
| 13 | Blind | Dòng DESIGN `text-link` `sm` ghi đạt SC 2.5.8 như mọi chỗ | low | Ngoại lệ khoảng cách chỉ đúng theo từng chỗ đặt; câu phải là luật cho chỗ đặt sau | patch |
| 14 | Edge | (= #1) vạch tiến độ demo `CanvasText` trên `Highlight` | medium | Cùng #1 | intent_gap → sửa tại chỗ (Mason chọn) |
| 15 | Edge | (= #4) dải lót nút tắt mất trong `forced-colors` | medium | Cùng #4 | patch |
| 16 | Edge | (= #3) tab đang chọn của `bottom-tab-bar` | medium | Cùng #3 | patch |
| 17 | Edge | `landing.spec.ts:1140` `page.clock.install()` để thời gian chạy thật, tab demo có thể tự chuyển sau 6s giữa test | medium | Không `pauseAt` hay giữ chuột trên demo; máy chậm thì locator tab đang chọn đổi sang tab khác. Sửa thẳng | patch |
| 18 | Edge | `contrast.ts:76,109` canvas không đọc được chuỗi màu thì giữ màu cũ, im lặng | low | Màu tính toán của Chromium, WebKit (`rgb`, `color(srgb …)`, `oklab`) đều đọc được trong canvas; thêm lính gác là thêm nhánh, khó gặp | reject |
| 19 | VG | Mép `forced-colors` của `purchase-bar` (`ink-brand`) không test nào đo | medium | Gap pre-verified: chỉ `ink` và `brand` được đo (`landing`, `theme`); bỏ `ink-brand` khỏi `:is()` thì mọi test vẫn qua | patch |
| 20 | VG | (= #3) `bottom-tab-bar` thiếu `Highlight` | medium | Gap pre-verified, cùng #3 | patch |

## Design Notes

Dải lót của nút tắt (WCAG C40, vòng hai màu): vòng chung vẫn nằm ở 3–6px ngoài nút; dải `card` lấp 0–3px. Ở mọi vùng ảnh, ít nhất cạnh trong của vòng có 3:1.

```tsx
'… shadow-card focus-visible:shadow-[0_0_0_3px_var(--card)]'
```

`forced-colors`: trình duyệt ép `color`, `background-color`, `border-color` về màu hệ thống, nhưng giữ màu hệ thống do tác giả đặt (`Highlight`, `CanvasText`). Nền `::after` (vạch tab) bị ép về `Canvas` nên mất; phải đặt `CanvasText`. Viền trong suốt hiện ra, nên dùng `forced-colors:border` thay vì thêm viền ở chế độ thường.

## Verification

**Commands:**
- `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test`: qua.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm test:e2e`: qua.
- Scope guard: `git diff <baseline_tree> <cây mới> --stat -- apps/api packages apps/web/lib` rỗng.
