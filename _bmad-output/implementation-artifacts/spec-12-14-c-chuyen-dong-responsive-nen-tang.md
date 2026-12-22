---
title: 'Story 12.14-c: chuyển động, responsive và nền tảng Mực & Chanh'
type: 'fix'
created: '2026-12-20'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '1ee3903e19a7d291a13f92eba28b15fba6e26dba'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Đã soát mã và đo 22 màn ở 320px, 390px, 900px, 1280px, kèm thu phóng 200%.
- **Đạt:**
  - giảm chuyển động: rule `globals.css` tắt mọi animation và transition; demo không tự chuyển, không rung, skeleton đứng yên;
  - không có animation lặp mới;
  - `next/font` có `vietnamese` và `swap`; `theme-color` lấy từ `THEME_CONFIG`; favicon theo hệ thống; `lang="vi"`;
  - không trang nào cuộn ngang.
- **Còn lỗ:**
  - Đổi giao diện sáng/tối: nền đổi ngay, nhưng nút, chip, tab chuyển màu 150ms.
  - Hover ở các chỗ ngoài `Button` dùng `ease-in-out` (mặc định của Tailwind), không phải `ease-out`.
  - Vạch quét Landing còn glow (`box-shadow`), mà DESIGN cấm.
  - Chạm cột giữa biểu đồ doanh thu ở 320px thì tooltip tràn màn, trang cuộn ngang 19px.
  - Tên Sự kiện `text-h3` trong khung cắt dòng bị cắt mất đỉnh dấu (Ẩ thành Ấ). Ở `display-sm` (44/44), dấu chồng dòng dưới chạm chân chữ dòng trên đến 13px; có cả trong câu thật của Landing.
  - Khi menu tài khoản mở trên máy có thanh cuộn cổ điển, thanh mực Dashboard và Quản trị hở một dải 15px.
  - Khi cỡ chữ gốc 200%, thanh mua cao 108px, mà khoảng chừa vẫn 100px, nên che phần tử được focus đến 18px.
  - Khung chờ tab Check-in thấp hơn thẻ thật 4px. Chưa có test hình khung chờ.
  - Nhiều mục của AC chưa có test: thời lượng `sheet`, `dialog`, `toast`, lớp kết quả quét, favicon, `font-display`, `theme-color` ở Màn quét.

**Approach:** Đây là phần (c), cuối của Story 12.14. Cách làm:
- sửa bằng `className`, `globals.css`, chuỗi style trong JSX;
- thêm test cho mọi mục AC chưa có test;
- ghi lại các ca giữ như code;
- xong thì sprint 12.14 sang `review`.

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện `apps/web`: JSX, `className`, chuỗi `style`, `globals.css`, comment. Không sửa `lib/`, trừ `lib/theme.ts` theo Quyết định 1.
- Test mới đặt trong `describe('Story 12.14-c (light|dark)')`, số đo dùng `Math.round`. Test giảm chuyển động dùng `page.emulateMedia({ reducedMotion: 'reduce' })`. Test hover đặt trong `test.use({ isMobile: false, hasTouch: false })`. Test ≥ `md` gọi `setViewportSize`.
- Thanh cuộn cổ điển đo bằng Chromium tự launch (bỏ `--hide-scrollbars`) như test của 12.13.

**Never:**
- Không đụng `apps/api`, `packages/`, DB, route, hook, state, fetch, Tingee, phân quyền, `lib/checkin/scan-view.ts`, `lib/organizer/nav.ts`.
- Không gỡ hay đổi nhịp animation Landing, `product-demo` tự chuyển, `ticket-rise`, rung Thành công, tooltip biểu đồ (Q9, A8; 12.7). Không thêm lại glow của CTA cuối (12.7 #6).
- Không dựng `theme-color` riêng cho Màn quét (12.6). Không sửa `app/manifest.ts` (N15, 12.1).
- Không đảo quyết định trước:
  - 12.2 QĐ6 (`motion-reduce:active:brightness-92`, `scale` trong `transition-property`);
  - toast 200ms (12.3);
  - không chuyển động số (12.9);
  - `TableRow` không `transition-colors` (12.10);
  - vòng focus, `outline-color` đặt sẵn, `forced-colors` (12.14-b).
- Giữ như code, ghi lại:
  - Topbar cao 61px: `min-h-15` cộng viền dưới 1px, khớp mép dính sidebar và `scroll-padding-top`.
  - Tiêu đề hero Trang Sự kiện lên `display` từ `xl` (1280), không từ `lg`: Quyết định 3 của 12.4 (cột chữ 1024px quá hẹp cho 64px). Đồng bộ EXPERIENCE.md › Responsive & Platform.
  - Popover, dropdown, tooltip 150ms `ease` của tw-animate: ngoài AC.
- Không làm lại việc của 12.14-a, 12.14-b.

**Quyết định** (Mason, 21/12/2026):
1. **Đổi theme tức thì:** sửa `sync()` trong `lib/theme.ts` (ngoại lệ duy nhất cho ràng buộc "lib chỉ hằng CSS"). Chèn tạm `<style>` tắt mọi transition (`*, *::before, *::after`), áp theme, đọc lại style để trình duyệt áp ngay, rồi gỡ `<style>` ở khung kế. Không đổi dữ liệu, route, state, `THEME_SCRIPT` hay API của module.
2. **Vạch quét Landing:** bỏ `box-shadow` của `.landing-sweep::after`, giữ nguyên chuyển động quét.
3. **Dấu tiếng Việt ở `display-*`:**
   - tăng line-height: `display-sm` 44/48, `display-xs` 34/38, `display` 64/68;
   - `display-xl` và `display-stat` giữ (chỉ chứa số hoặc không dùng cho chữ có dấu);
   - sửa token ở `globals.css` và DESIGN.md (frontmatter, Typography › Dấu tiếng Việt).
   - Test cũ khẳng định đúng line-height này (`theme.spec.ts:150,153`) được đổi số theo quyết định này. Test cũ khác đỏ vì tiêu đề cao thêm 4px thì đổi số và ghi từng chỗ vào Implementation Notes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Đổi theme | Bấm nút đổi giao diện; đổi theme hệ thống khi chưa chọn | Ngay sau khi đổi, màu nút, chip, tab đã là màu theme mới (không `transition` nào chạy); sau đó hover vẫn có transition 150ms | N/A |
| Easing hover, nhấn | Hover chip lọc Đơn, nút trang, mục `segmented-control`, tab; nhấn thẻ Sự kiện Dashboard | `transition-timing-function` `cubic-bezier(0, 0, 0.2, 1)`, 150ms; `Sheet` giữ easing riêng | N/A |
| Thời lượng mở | `Sheet` Đơn (< `md`, Đơn của Sự kiện); `Dialog` thu hồi lời mời (tab Check-in); toast "Đã sao chép" (lối tắt thẻ Sự kiện) | Sheet 200–250ms; Dialog 200ms; toast 200ms; với `reduce` thì 0 | N/A |
| Lớp kết quả quét | Màn quét, quét hợp lệ | Hiện ngay, fade 150ms; với `reduce` thì không animation | N/A |
| Vạch quét Landing | Khung demo "Soát vé" | `box-shadow` của vạch là `none`; animation quét vẫn chạy | N/A |
| Tooltip biểu đồ | Tổng quan BTC 320 và 390, chạm cột giữa, cột đầu, cột cuối; ngày ≥ 1 tỷ đ | Tooltip nằm trọn trong vùng vẽ; trang không cuộn ngang (`scrollWidth` = bề rộng màn) | N/A |
| `text-h3` cắt dòng | Thẻ Sự kiện Dashboard và chọn Sự kiện ở Quét vé, tên "ẨN ỮỚ Ẫm" | Đỉnh dấu không bị cắt; vị trí chữ và cao thẻ như cũ | N/A |
| Dấu ở `display-*` | Hero Trang Sự kiện (390 và 1280), `h1` Landing (390 và 1280), số tiền vé `ticket-card` | line-height 48px ở 44px, 68px ở 64px, 38px ở 34px | N/A |
| Khóa cuộn | 1280px, thanh cuộn 15px, mở menu tài khoản ở Dashboard và `/admin` | Thanh mực phủ hết bề rộng, không dải màu trang ở mép phải | N/A |
| Cỡ chữ gốc 200% | Trang Sự kiện và Checkout ở 390, thêm vé, Tab tới control ở cuối trang | Thanh mua cao 80px như cỡ thường; phần tử được focus không bị thanh che | N/A |
| Khung chờ | Tổng quan Sự kiện và tab Check-in đang tải | Ô cao bằng thẻ thật (Tổng quan 150, Check-in 154), bo 24, khoảng cách như bố cục thật | N/A |
| Nền tảng | Mọi trang; Màn quét | `@font-face` Be Vietnam Pro và Bricolage `font-display: swap`, có dải Vietnamese; `theme-color` bằng `page`/`page-dark` ở cả Màn quét; `icon.svg` có `prefers-color-scheme: dark` | N/A |

</frozen-after-approval>

## Open Questions

Đã trả lời, xem Quyết định trong khối đóng băng.

## Code Map

Đường dẫn tính từ `apps/web`. `D` = `app/(dashboard)/btc/[orgId]`.

Chuyển động:
- `app/globals.css` `@theme`: thêm `--default-transition-timing-function: cubic-bezier(0, 0, 0.2, 1)`.
  - Phủ hover, nhấn ở `pagination.tsx:35`, `orders-toolbar.tsx:92`, `account-filters.tsx:33`, `organization-dashboard.tsx:76`, `organization-home.tsx:83,183`, `product-demo.tsx:228`, `scan-event-picker.tsx:70`, `assigned-events.tsx:25`, `tabs.tsx`.
  - `Sheet` (`sheet.tsx:63`) có easing riêng nên không đổi; tw-animate dùng `--tw-ease` nên không đổi.
- `lib/theme.ts:75` `sync()`: theo Quyết định 1. `THEME_SCRIPT` (`:65`) không đổi.
- `app/globals.css` (khoảng `:1070-1079`) `.landing-sweep::after`: xóa `box-shadow` (Quyết định 2). Mục hoãn ghi số dòng cũ.
- Đã đúng, chỉ thêm test:
  - `sheet.tsx:31,63`: 200/250ms;
  - `dialog.tsx:32,52`, `alert-dialog.tsx:23,38`: 200ms;
  - toast `globals.css:930-933`: 200ms;
  - `scan-result-overlay.tsx:79`: `fade-in-0 duration-150 motion-reduce:animate-none`;
  - rule `reduce` ở `globals.css:1193-1202`.

Responsive:
- `D/tong-quan/revenue-chart.tsx:61-66,131-139`: chuỗi `transform` của tooltip. Kẹp x trong vùng vẽ bằng `clamp(0px, …, calc(<width>px - 100%))`. `pointer.width` đã có trong state; `100%` là bề rộng tooltip. Giữ luật lật và `translateY`; không đo thêm.
- `D/organization-home.tsx:197` (`line-clamp-2`) và `D/quet-ve/scan-event-picker.tsx:74` (`truncate`): chừa đỉnh dấu bằng padding trên kèm margin âm bằng nhau (ví dụ `pt-1 -mt-1`). Chữ không xê dịch, cao thẻ không đổi. Đo bằng pixel rằng "Ẩ", "Ẫ" không bị cắt.
- `--text-display*` ở `globals.css:357-368, 534-541` và DESIGN.md frontmatter `:112-116`, Typography › Dấu tiếng Việt `:494`: theo Quyết định 3. Ca dưới `md` (`globals.css:534-541`) trỏ về `display-sm` nên tự theo.
- `app/globals.css`: thêm rule cho `body[data-scroll-locked]`. `[data-slot='dashboard-header-bar']` và `[data-slot='admin-header-bar']` có `margin-right: calc(-1 * var(--removed-body-scroll-bar-size, 0px))` và `padding-right` bù bằng nhau. Biến do `react-remove-scroll-bar` đặt trên `body`.
- `components/tickee/purchase-bar.tsx:34`: `py-3.5` → `py-[14px]`, để thanh luôn 80px như `--purchase-bar-clearance` (`globals.css:696`, tính bằng px).
- `components/tickee/checkin-progress.tsx:39`: ô khung chờ đầu cao bằng thẻ thật (154px).
- EXPERIENCE.md › Responsive & Platform, hàng Trang Sự kiện: ghi `display` từ `xl` (12.4 QĐ3).

Nền tảng (đã đúng, chỉ thêm test):
- `app/layout.tsx:16-30` (`next/font`), `:47` (`lang`), `:50` (`THEME_SCRIPT`);
- `lib/theme.ts:20,51-57`;
- `(checkin)/layout.tsx:8`;
- `app/icon.svg`.

Test, thêm `describe('Story 12.14-c …')` vào:
- `theme.spec.ts`: easing, đổi theme, `@font-face`, favicon;
- `theme-toggle.spec.ts`: đổi theme bằng nút và hệ thống;
- `event-orders.spec.ts`: `Sheet`;
- `checkin-invite.spec.ts`: `Dialog`, khung chờ Check-in;
- `event-list.spec.ts`: toast, `text-h3`;
- `checkin-scan.spec.ts`: lớp kết quả, `theme-color` Màn quét;
- `landing.spec.ts`: vạch quét, `display`;
- `organization-dashboard.spec.ts`: tooltip;
- `checkin-event-load.spec.ts` hoặc spec Quét vé: `scan-event-picker`;
- `public-event.spec.ts`, `purchase.spec.ts`: cỡ chữ gốc 200%, hero;
- `dashboard-shell.spec.ts`, `admin-payment-service.spec.ts`: khóa cuộn;
- `event-refunds.spec.ts` hoặc `event-overview.spec.ts`: khung chờ Tổng quan Sự kiện.

Dùng lại `e2e/contrast.ts` (`computed()` chờ transition) và các mock có sẵn.

## Tasks & Acceptance

**Execution:**
- [x] `app/globals.css`: easing mặc định; khóa cuộn; vạch quét và `--text-display*` theo quyết định; comment.
- [x] `lib/theme.ts` theo Quyết định 1.
- [x] `revenue-chart.tsx`: kẹp tooltip.
- [x] `organization-home.tsx`, `scan-event-picker.tsx`: chừa đỉnh dấu.
- [x] `purchase-bar.tsx`: padding px. `checkin-progress.tsx`: cao khung chờ.
- [x] DESIGN.md, EXPERIENCE.md: token và câu theo quyết định; hero từ `xl`; các ca giữ như code.
- [x] Test `Story 12.14-c (light|dark)` phủ mọi hàng Matrix.

**Acceptance Criteria:**
- Given mọi hàng Matrix, when đo ở sáng và tối, then ra đúng cột Expected.
- Given 22 màn ở 320px, when đo, then `scrollWidth` bằng bề rộng màn, kể cả khi tooltip biểu đồ đang mở.
- Given `pnpm test:e2e`, then mọi test qua, gồm test cũ không sửa assertion.

## Implementation Notes

- Subagent (21/12/2026) làm đủ Tasks. Code: `globals.css`, `lib/theme.ts`, `revenue-chart.tsx`, `organization-home.tsx`, `scan-event-picker.tsx`, `purchase-bar.tsx`, `checkin-progress.tsx`. Ngoài `lib/theme.ts` không sửa `lib/`, `apps/api`, `packages/`.
- Lệch so với spec, đã xử lý:
  - `sync()` (Quyết định 1, bản sau review): áp theme trước; chỉ khi theme thật sự đổi mới chèn `<style>` tắt transition (lần đồng bộ lúc hydrate, sự kiện `storage`, hệ thống đổi khi đã chọn thì không chèn). Chạy listener, rồi ở khung kế đọc lại `getComputedStyle(<html>)` và gỡ `<style>` trong cùng một callback `requestAnimationFrame`, để thay đổi DOM do listener gây ra (vd. `data-sonner-theme`) cũng được tính khi transition còn tắt.
  - `checkin-progress.tsx` nằm ở `D/su-kien/[eventId]/`, không ở `components/tickee/`.
  - Easing mặc định cũng đổi `transition-opacity` của dải `chart-band` sau cột đang trỏ (từ `ease-in-out` sang `ease-out`, vẫn 150ms). Tooltip vốn đã `ease-out`, không đổi nhịp.
  - Tên thẻ Sự kiện thêm `data-slot="event-card-name"` để test chọn đúng phần tử.
  - `Sheet` Đơn ở 390 mở từ phải (`data-side="right"`), không phải từ đáy. Test chỉ kiểm thời lượng và easing.
- Test cũ đổi số theo Quyết định 3: `theme.spec.ts:150` (44px → 48px), `:154` (66px → 68px). Không test cũ nào khác đỏ vì tiêu đề cao thêm 4px.
- Test mới `Story 12.14-c (light|dark)`, phủ đủ 12 hàng Matrix:
  - `theme.spec.ts`: easing trên `/ui-kit` (phần tử thử mang `transition-colors`, `transition-[filter]`, `transition-opacity`, `transition-transform`; `Button`; `Sheet` `ease-in-out`; reduce → `none`); `@font-face` `swap` và `U+1EA0-1EF9`; `theme-color` ở `/`, `/ui-kit`, `/dang-nhap`; `icon.svg` có `prefers-color-scheme: dark`.
  - `theme-toggle.spec.ts`: đổi theme bằng nút và bằng hệ thống. Ngay trong task đó, sau 2 khung và khi đã ổn định, màu nút, chip, tab đã là màu mới, không `CSSTransition` nào chạy, `<style>` tạm đã gỡ. Sau đó hover vẫn chạy transition 150ms `ease-out`.
  - `event-orders.spec.ts`: `Sheet` Đơn 390 (mở 250ms, đóng 200ms, lớp phủ 200ms; reduce thì gỡ ngay); hover chip, nút trang, tab.
  - `checkin-invite.spec.ts`: `Dialog` "Thu hồi" 200ms; khung chờ Check-in 154/24, khoảng cách 10, đứng đúng chỗ thẻ thật.
  - `event-list.spec.ts`: toast "Đã sao chép" 200ms (reduce: không transition); tên "ẨN ỮỚ Ẫm" ở 1280 và 390; nhấn thẻ `filter` 150ms `ease-out`.
  - `dashboard-shell.spec.ts`: tên "ẨN ỮỚ Ẫm" ở Quét vé; khóa cuộn Dashboard. `admin-payment-service.spec.ts`: khóa cuộn `/admin`.
  - `organization-dashboard.spec.ts`: tooltip 320 và 390, ngày ≥ 1 tỷ đ, cột 1, 16, 30; hover `segmented-control`.
  - `checkin-scan.spec.ts`: lớp kết quả `enter` 150ms, không trễ (reduce: không animation); `theme-color` Màn quét.
  - `landing.spec.ts`: vạch quét không `box-shadow`, `landing-sweep` 1.6s vẫn chạy (reduce: không); `h1` 48@44, 68@64.
  - `shared-ticket.spec.ts`: tên trên `ticket-card` 34/38 (hàng "số tiền vé `ticket-card`" của Matrix: chữ `display-xs` duy nhất của thẻ là tên Sự kiện).
  - `public-event.spec.ts`: hero 48@44 ở 390 và 1024, 68@64 ở 1280; cỡ chữ gốc 200% (thanh 80, Tab tới "+" của Vé VIP không bị che). `purchase.spec.ts`: Checkout 200% (thanh 80, Shift+Tab từ "Gửi Đơn" tới "Chính sách dữ liệu" không bị che).
  - `event-overview.spec.ts`: khung chờ Tổng quan 1280 và 390 (ô 150, bo 24, khe 14 như thẻ thật).
  - Dấu bị cắt đo bằng điểm ảnh (`accentClipping`, `regionWith` mới trong `e2e/contrast.ts`). Chụp vùng tên nới lên 10px ở ba trạng thái: như đang hiện, bỏ cắt (`overflow: visible`), bỏ đệm. Đang hiện phải giống hệt bỏ cắt. Bỏ đệm phải khác, tức là không đệm thì dấu bị cắt. Hộp chữ (`Range`) và cao thẻ như khi không đệm.
  - Khóa cuộn chỉ đo trên Chromium tự launch: 4 lượt `ios-webkit` bỏ qua.
- Đối chứng (sửa tạm rồi trả lại):
  - `sync()` cũ: test đổi theme đỏ (transition đang chạy).
  - Tắt rule khóa cuộn: thanh hẹp 15px, test đỏ.
  - Bỏ `clamp` của tooltip: ở 320, cột 16, tooltip lệch trái 84px, test đỏ.
  - Đặt lại đệm rem ở 200%: thanh cao 108, phần tử được focus lố đáy 744 > đỉnh thanh 726, test đỏ trên Chromium. WebKit tự cuộn focus đủ xa nên vẫn xanh.
- Kiểm (21/12/2026):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit `@tickee/web` 1231/1231; build qua.
  - Khối `-g "12.14-c"` trên cả hai project: 104 passed, 4 skipped (khóa cuộn trên WebKit).
  - `pnpm test:e2e`: 3051 passed, 64 skipped, 5 failed, 19,7 phút.
    - 4 ca `ios-webkit` (`dashboard-shell.spec.ts:1982` sáng và tối, `event-draft.spec.ts:182`, `:239`) hết giờ chờ hydrate. Lỗi do subagent: lúc lượt đang chạy, đã build lại web để kiểm một sửa chỉ ở comment, nên `.next` bị ghi đè dưới server.
    - 1 ca `android-chromium` (`payout-account.spec.ts:1782`, Story 12.14-b `forced-colors`): bề ngang chip lệch 0.45px giữa hai lần đo, khớp với font về muộn. Ghi E2-8 ở `deferred-work.md`.
    - Chạy lại trọn ba file: 380 passed, 10 skipped, 0 failed.
  - Scope guard `1ee3903e..10300b7b` (`apps/api packages apps/web/lib`): chỉ `apps/web/lib/theme.ts`.
- Vá sau review (21/12/2026):
  - `revenue-chart.tsx`: kích thước tooltip đổi sang px (`min-w-[144px] px-[14px] py-[10px] gap-[2px]`). Theo rem thì ở cỡ chữ gốc 200% tooltip rộng hơn vùng vẽ.
  - `purchase-bar.tsx`: đệm ngang và khoảng cách đổi sang px (`pl-[18px] pr-[10px] gap-[12px]`); comment gọi đúng `--purchase-bar-clearance`.
  - `globals.css`: dưới `md`, `display-xl` và `display-stat` giữ line-height 1.0 (`calc(44 / 44)`), không theo 48 của `display-sm`.
  - Test mới:
    - `theme-toggle.spec.ts`: đổi theme bằng nút và bằng hệ thống mà không đọc style nào. Nghe `transitionrun`, chờ 3 khung; không được có `transitionrun` hay `CSSTransition`. Test đặt `dir="ltr"` lên `<html>`, vì nếu không, `Toaster` của Sonner tự đọc `getComputedStyle(<html>).direction` mỗi lần render. Đối chứng bỏ phép đọc trong `sync()`: 5/8 lượt đỏ (đổi bằng hệ thống đỏ ở cả hai trình duyệt, đổi bằng nút đỏ ở Chromium).
    - `organization-dashboard.spec.ts`: tooltip ở 200%, 390; luật lật dưới phép kẹp ở cột cuối và cột sát ngưỡng. Test chờ transition vị trí của tooltip xong (`getAnimations().finished`) rồi mới đo; `settledBox` cũ có thể đọc hai lần trong cùng một khung nên trả về vị trí giữa transition (đỏ 1/60 lượt khi máy tải, nay 80/80 xanh). Đối chứng ép `flip = false`: đỏ cả 4 lượt.
    - `landing.spec.ts`: `display-stat` 44/44 ở 390, 112/112 ở 1280.
  - Test 12.14-c sửa:
    - `public-event.spec.ts` (200%): thêm tổng lớn nhất (Vé hạng nhất × 4 = 50.000.000đ); tổng và chú thích một dòng, thanh cao 80.
    - `dashboard-shell.spec.ts` (khóa cuộn): chạy thêm ở 700 (dưới `md`). Đối chứng bỏ rule đệm dưới `md`: đỏ.
    - `admin-payment-service.spec.ts`: sau Escape, `body` không còn `data-scroll-locked`.
    - `settled()` của `theme-toggle.spec.ts` bỏ qua animation lặp vô hạn.
  - Kiểm: `tsc --noEmit` của web qua; khối `-g "12.14-c"` của 6 file vừa sửa (`theme-toggle`, `organization-dashboard`, `landing`, `public-event`, `dashboard-shell`, `admin-payment-service`): 60 passed, 4 skipped.
- Kiểm thủ công chưa làm: Windows thật có thanh cuộn cổ điển (chỉ giả lập Chromium), phóng chữ 200% bằng cài đặt trình duyệt (test đặt `html { font-size: 200% }`). Đang ở `main`, chưa commit.
- Kiểm cuối (21/12/2026, sau vá): cây `e40678df`. `pnpm typecheck`, `pnpm lint:deps` qua; unit `@tickee/web` 1231/1231; build qua; `pnpm test:e2e` 3076 passed, 64 skipped, 0 failed (21,3 phút). Scope guard `1ee3903e..e40678df` (`apps/api packages apps/web/lib`): chỉ `apps/web/lib/theme.ts`.
- Quy trình (21/12/2026): subagent triển khai đã ghi năm dòng "Đã xử lý (21/12/2026, 12.14-c)" vào `deferred-work.md`; đã gỡ vì đóng mục hoãn là việc của step-05, bỏ qua khi làm trên `main` (như 12.14-b). Giữ mục E2-8 mới (`payout-account.spec.ts:1782`).

## Spec Change Log

## Review Triage Log

Vòng 1 (21/12/2026). Diff `1ee3903e..dd2a9dc8`. B = Blind Hunter, E = Edge Case Hunter, V = Verification Gap.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|-----------|-------|
| 1 | B | Test `display-*` chỉ kiểm giá trị line-height, không đo chỗ chạm dấu; tỉ lệ 1.06, 1.09 dưới 1.1 | false | Quyết định 3 chọn đúng 44/48, 34/38, 64/68 và ghi "chỗ chạm giảm 4px, không hết hẳn"; test kiểm đúng hành vi đã chốt | bác |
| 2 | B | Test dấu `h3` không kiểm mép dưới, dòng hai, so ảnh từng byte dễ vỡ | false | Đo lúc soát: chân chữ không bị cắt; đỉnh dòng hai không nằm ở mép cắt; có phép đối chứng `clippedUnpadded`, qua ở cả hai engine | bác |
| 3 | B | `sync()` chèn rồi gỡ `<style>` ngay cả khi theme không đổi (hydrate, `storage`, hệ thống đổi khi đã chọn): đổi sheet toàn cục làm mất hiệu lực style cả trang | low | `lib/theme.ts:82-88`; `applyTheme` không đọc style nên chèn sau nó, chỉ khi đổi, là đủ; sửa trực tiếp, bớt mã | patch |
| 4 | B | Đường `storage` (tab khác) chưa có test; chỉ hai engine | low | Cùng `sync()` đã có test; thêm test không phải sửa trực tiếp; engine theo cấu hình Playwright của dự án | bác |
| 5 | B | Kẹp tooltip có thể làm mất chuyển động 150ms | false | V đo độc lập ở Chromium và WebKit: vị trí vẫn nội suy qua giá trị trung gian | bác |
| 6 | B | Rule khóa cuộn chép lại đệm của `dashboard-shell.tsx` | low | Lệch thì nút trên thanh xê dịch khi mở menu; test #25 (đủ hai bề rộng) bắt được; đổi cách làm không phải sửa trực tiếp | bác |
| 7 | B | Test khóa cuộn `/admin` thiếu kiểm gỡ `data-scroll-locked` sau Escape như bản Dashboard | low | `admin-payment-service.spec.ts:796`; thêm một dòng assertion | patch |
| 8 | B | Bề mặt khác dưới khóa cuộn (thanh mua `left-[calc(10px+100vw-100%)]`) có thể xê dịch | maybe-false | Chưa đo; có trước 12.14-c; nếu đúng chỉ xê ~7px khi menu mở ở `md`–`lg`, mức low | bác (low, chưa xác minh: đo thanh mua khi mở menu tài khoản ở 900px, thanh cuộn cổ điển) |
| 9 | B | Thanh mua còn `pl-4.5 pr-2.5 gap-3` theo rem: cỡ chữ gốc 200% thì vùng nội dung hẹp 40px, tổng dài có thể xuống dòng, thanh lại > 80px; comment gọi nhầm khoảng chừa là `--spacing-purchase-bar` | low | `purchase-bar.tsx:36`; khoảng chừa là `--purchase-bar-clearance` (`globals.css:710`); đổi sang px là sửa trực tiếp | patch |
| 10 | B | Khung chờ: ô thứ hai Check-in không so chiều cao; Tổng quan chỉ kiểm hàng đầu; số 154 viết tay | false | Khối Hạng vé thật cao theo số Hạng vé, không có chiều cao cố định để so; hàng đầu là hàng nhảy; cách tính 154 ghi trong comment | bác |
| 11 | B | Easing mặc định đổi cả fade danh sách, chevron; Notes chỉ ghi `chart-band`; viết số thay `var(--ease-out)` | low | `ease-out` hợp hướng chuyển động của DESIGN, không hại người dùng; sửa Notes là sửa spec | bác |
| 12 | B | EXPERIENCE còn ghi `theme-color` Màn quét theo `ink`; DESIGN ghi topbar 61 mà token 60 | false | EXPERIENCE đã chú thích theo 12.6 (không dựng); token 60 là `min-h`, văn bản giải thích +1px viền theo mục "Giữ như code" | bác |
| 13 | B | `deferred-work.md` chưa đóng các mục `story: 12.14` | false | Đóng mục hoãn là việc của step-05, bỏ qua trên `main` (như 12.14-b #8) | bác |
| 14 | B | Hàm phụ test chép lặp giữa các file | low | Chỉ là gom mã test, không hại người dùng; tách ra fixture không phải sửa trực tiếp | bác |
| 15 | B | Test toast nhận cả "Chưa sao chép được" | low | Hai toast cùng là toast Sonner 200ms; Chromium đo đúng "Đã sao chép" | bác |
| 16 | B, E | `pointer.width` cũ khi xoay máy hay đổi cỡ cửa sổ lúc tooltip đang mở | low | Hiếm; vị trí `x` cũ đã có từ trước; sửa cần `ResizeObserver` | bác |
| 17 | E | Cỡ chữ gốc 200%: `min-w-36` = 288px rộng hơn vùng vẽ (~222px ở 390), `clamp` lấy 0, tooltip tràn mép phải vùng vẽ, trang có thể cuộn ngang | medium | `revenue-chart.tsx:139` dùng rem (`min-w-36`, `px-3.5`, `py-2.5`) trong khi chữ là px | patch |
| 18 | E, V | Dưới `md`, `display-stat` và `display-xl` trỏ về line-height của `display-sm` nên thành 48/44, trái Quyết định 3 ("giữ 1.0") | low | `globals.css:547-548, 553-554`; số liệu Landing ở 390 cao 48; spec đã rõ, code sót, sửa trực tiếp | patch |
| 19 | E | Listener (Sonner `data-sonner-theme`) đổi DOM sau lần ép tính style, nên phần đó vẫn có transition | low | `lib/theme.ts:93-96`; ép tính style ngay trước khi gỡ `<style>` trong callback `requestAnimationFrame` là sửa trực tiếp | patch |
| 20 | E | Đổi theme khi transition khác đang chạy (Reveal Landing 700ms) thì nhảy tới trạng thái cuối | low | Hiếm, chỉ nhảy tới đích, không sai nội dung | bác |
| 21 | E | `settled()` chờ mọi animation, có animation lặp vô hạn thì treo | low | `theme-toggle.spec.ts:416`; lọc animation `iterations` vô hạn là sửa trực tiếp | patch |
| 22 | E | Vùng chụp dấu có thể nằm dưới topbar dính, `kept` qua sai | false | Khi bị che, ảnh không đệm cũng bằng ảnh bỏ cắt, `clippedUnpadded` sai và test đỏ | bác |
| 23 | E | AC nói test cũ không sửa assertion mà `theme.spec.ts:151,154` đổi | false | Quyết định 3 cho phép đúng hai dòng này | bác |
| 24 | V | Test đổi theme tự đọc `getComputedStyle` ngay sau khi bấm, nên vẫn xanh nếu bỏ lần ép tính style trong `sync()` | gap | V chứng minh ở Chromium: bỏ dòng ép tính, không đọc giữa chừng thì có `transitionrun` | patch |
| 25 | V | Kẹp tooltip che lỗi luật lật: các assertion lật cũ qua cả khi không lật | gap | V chứng minh: ép `flip = false`, mép phải tooltip vẫn ≤ mép phải vùng vẽ; thêm test mới, không sửa test cũ | patch |
| 26 | V | Rule khóa cuộn dưới `md` (`globals.css:770-772`) không test nào chạy tới | gap | Hai test chỉ chạy 1280 | patch |

## Design Notes

Kẹp tooltip, chỉ đổi chuỗi `transform` (giữ luật lật):

```ts
const x = flip ? `calc(${left}px - 14px - 100%)` : `calc(${left}px + 14px)`;
`translate(clamp(0px, ${x}, calc(${width}px - 100%)), ${y})`
```

Ở vùng vẽ 200px (màn 320) tooltip 144px không đủ chỗ ở cả hai bên cột giữa, nên khi bị kẹp sẽ đè một phần cột đang chạm. Chấp nhận, vì tooltip nói đúng số của cột đó.

## Verification

**Commands:**
- `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test`: qua.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm test:e2e`: qua. Lượt đầy đủ đỏ hàng loạt vì hết giờ khi máy quá tải thì chạy lại các file đỏ, ghi E2-8.
- Scope guard: `git diff <baseline_tree> <cây mới> --stat -- apps/api packages apps/web/lib` chỉ có `lib/theme.ts`.
