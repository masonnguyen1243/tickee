---
title: 'Story 12.9: Tổng quan BTC và Tổng quan Sự kiện theo Mực & Chanh'
type: 'feature'
created: '2026-12-17'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '3d9dd6d72d7ae773951d4deb96add8cbffff7134'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Tổng quan BTC và Tổng quan Sự kiện còn hình cũ:
- Thẻ số liệu là khối mực `StageBlock`, kể cả thẻ check-in. `MetricCard` là `rounded-lg shadow-card` với `text-headline`.
- Mục chọn của bộ chọn khoảng là nền `surface` trên track `sunken` (1.21:1, bảng Cấm).
- Biểu đồ dùng cột xám, lưới nét đứt `border-border`, tooltip `popover`.
- Card bo `rounded-lg`; `review-line` là `text-meta` muted.

**Approach:** Restyle theo DESIGN.md (`segmented-control`, `stat-card`, `stat-card-revenue`, `revenue-chart`, `progress-bar`, `data-table`, "Đơn gần đây") và AC 12.9 (UX-DR92–96), chỉ bằng JSX, `className`, prop trình bày và hằng hiển thị:
- `StatCard` mặc định là thẻ sáng, thêm biến thể `revenue` (khối mực) chỉ cho ô "Doanh thu".
- Mọi thẻ khác, kể cả thẻ check-in, thành `stat-card` sáng.
- Phần khung Sự kiện (tab, banner, hộp thoại Hủy) đã đúng từ 12.2–12.3: chỉ thêm test kiểm.
- Số trên thẻ (`figure`, `figure-lg`) không bao giờ gãy giữa chừng: cỡ co theo bề rộng thẻ, sàn 28px (Quyết định 2). Câu của `needs-action-card` là chữ `h2` (Quyết định 3).

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện (hàng rào Epic 12). Giữ:
  - mọi `data-slot` (`dashboard-range`, `stat-card*`, `metric-*`, `dashboard-change` + `data-direction`, `revenue-chart*`, `data-active`, `data-state`, `top-event`, `dashboard-recent-order`, `dashboard-skeleton`, `overview-stats`, `needs-action-card`, `needs-action-value`, `ticket-types-table`, `ticket-types-list`, `ticket-type-row`, `checkin-progress*`, `progress-bar*`, `review-line`);
  - mọi `aria-*`, `role`, câu chữ, thứ tự ô, điều kiện hiện;
  - lớp `text-right`, `tabular-nums`, `font-mono` mà test cũ kiểm.
- Hành vi giữ như code:
  - `?ngay=` qua `history.replaceState`, giá trị lạ thành 30;
  - đổi khoảng giữ số cũ, không skeleton;
  - tải lại sau 60 giây và khi quay lại tab;
  - biểu đồ chọn cột theo vị trí ngang, tooltip đi theo và lật, chạm/kéo, bảng `sr-only`, ẩn khi trang trống.
- Giá trị số đổi tại chỗ: không `transition` hay `animate-*` trên số, không đếm chạy (A9).
- Màu lấy từ token, `className` không có hex. Khối mực chỉ qua `StageBlock` (`data-surface="ink"`).
- Bẫy `cn()`: token spacing riêng thì dùng `px-… py-…`, không `p-*`, khi ghi đè lớp có sẵn (vd. `p-gutter-mobile` của `StageBlock`).
- Vòng focus 3px cách 3px.
- E2e: với test cũ chỉ sửa selector hay câu chữ, trừ Quyết định bên dưới. Test có `hover:` chạy với `test.use({ isMobile: false, hasTouch: false })`.
- Alias chữ trong file chạm: `text-meta` → `text-body-sm`, `text-headline` → `text-h2`, trừ chỗ AC nêu `caption`.

**Never:**
- Không sửa `lib/**`, `apps/api`, `packages/contracts`, route, query, hook, effect, phép tính số liệu. `progressLabel` vẫn trả "87/170"; không chỗ nào của code đang tách đơn vị ("/ 240") nên không thêm phần đơn vị.
- Không sửa `components/ui/table.tsx`, `components/ui/dialog.tsx`, `components/tickee/confirm-dialog.tsx`, `components/tickee/status-banner.tsx`, `components/ui/tabs.tsx`, `owner-only.tsx`. Hình `data-table` áp bằng `className` trong `event-overview.tsx`; `ui/table.tsx` để 12.10.
- Không đổi `tone`/`severity` của banner nào:
  - Thông báo khóa lấy `severity` từ api (danger).
  - Banner hoàn tiền lấy tone từ `refundBannerOf` (danger → neutral).
  - Banner chỉ đọc "Thông tin chỉ để xem." ở Cài đặt giữ neutral như code.
- Không dời nút "Thiết lập…" của thẻ "Thông tin" (`event-tabs.tsx:119`) lên cạnh tiêu đề: nó đã là `lockReason ? 'secondary' : 'primary'` từ 12.2.
- Không dựng "7 · 14 ngày · Tất cả", chuỗi so sánh, cột doanh thu theo Hạng vé (Q7).
- E7-6, E7-7 ("trước story đầu tiên chạm lại"): không áp, vì thay đổi thuần giao diện của Epic 12 không tính là chạm lại (Quyết định 3 của spec 12.2).

**Quyết định (Mason, 17/12/2026):**
1. Hai assertion cũ được đổi theo hình mới (ngoại lệ luật test cũ):
   - `e2e/checkin-invite.spec.ts:835` kiểm thanh tổng có rãnh `rgb(234, 234, 226)` và phần đầy `rgb(17, 18, 9)`; tên test sửa cho đúng.
   - `e2e/event-overview.spec.ts:332` kiểm `data-tone` `card`.
   Không đổi gì khác trong hai test đó.
2. Số trên thẻ không gãy giữa chừng (review vòng 1, #13/#16/#17). Ở cỡ 36/44px, `overflow-wrap: break-word` của `body` cắt số giữa chừng khi thẻ hẹp: Tổng quan Sự kiện ở 1024–1100px với "1.250.000đ", Tổng quan BTC ở 320px với "12.345". Cách xử lý:
   - Giá trị số của `stat-card` và `stat-card-revenue` luôn một dòng.
   - Cỡ co theo bề rộng thẻ: tối đa cỡ token (`figure` 36px, `figure-lg` 44px), sàn 28px; thẻ đủ rộng giữ cỡ token.
   - Chỉ bằng CSS (container query), giống cách DESIGN làm với tiêu đề kết quả quét. Lưới giữ như code.
3. Câu của `needs-action-card` ("2 mục Cần xử lý", "Không có gì cần xử lý.") dùng `h2` 28px đậm thay `figure` 36px, vì đó là chữ chứ không phải số (review vòng 1, #6). Khung `stat-card` và link giữ.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Bộ chọn khoảng | `/btc/{orgId}/tong-quan`, sáng và tối | Track nền `sunken`, cao 36, pill. Mục rộng ≥ 44, `caption-strong`. Mục chọn nền `ink` chữ `ink-foreground` (tối: `brand-dark`/`on-brand`), không bóng. `aria-pressed`, `?ngay=` như code | N/A |
| KPI 1280 sáng | Có Đơn | Hàng 1 bốn cột đều, khoảng 14. "Doanh thu" là `stat-card-revenue`: khối mực, bo 24, chiếm 2 cột, giá trị 44px `ink-accent` (thẻ rộng; thẻ hẹp theo hàng "Số dài, thẻ hẹp"), dòng so kỳ trước `ink-foreground`. Thẻ khác: nền `surface`, viền 1px `border`, bo 24, padding 20, cao ≥ 150; nhãn `body-sm` muted; giá trị 36px tabular + lining khi thẻ đủ rộng. Hàng 2 ba cột | N/A |
| KPI 900 và 390 | như trên | Dưới `lg` hàng 1 hai cột, "Doanh thu" cả hàng. Hàng 2 ba cột từ `sm`, một cột dưới `sm`. 320px không cuộn ngang | N/A |
| Số dài, thẻ hẹp | Doanh thu tới "1.250.000.000đ" (13 ký tự), số đếm tới "123.456"; rộng 320, 390, 768, 1024, 1100, 1280 ở cả hai trang | Giá trị luôn một dòng, không gãy giữa số, không vượt mép viền thẻ. Cỡ từ cỡ token (44 hay 36px) co theo bề rộng thẻ, sàn 28px; Doanh thu BTC ở 1280 và thẻ số liệu BTC ở 1280 vẫn đúng cỡ token. Chuỗi không đổi | Ở sàn 28px, số dài nhất được lấn vào padding, không ra khỏi viền |
| Dòng so kỳ trước | `data-direction` up, down, flat; kỳ trước 0; không số kỳ trước | Trên thẻ sáng: up ↗ `success`, down ↘ `danger`, "0%" gạch ngang muted, "Mới" ↗, "Chưa có số liệu kỳ trước" không mũi tên. Trên ô Doanh thu luôn `ink-foreground` | N/A |
| KPI tối | `data-theme="dark"`, 90 ngày | Ô Doanh thu nền `ink-dark` viền 1px `ink-border`, số chanh. `stat-card` dùng nền, viền, chữ `-dark` | N/A |
| Biểu đồ sáng | Có Đơn | Vùng vẽ cao 230. Đường đáy 1.5px `chart-axis`. Lưới liền 1px `chart-grid`. Cột `chart-bar`, bo trên 8, mép trên 2px mực (`inset 0 2px 0`). Câu nhắc `caption` muted `aria-hidden`; trục y `caption` muted căn phải | N/A |
| Cột đang trỏ | Rê chuột hay chạm một cột | `data-active`: viền mực 2px bao quanh cột, dải `chart-band` sau cột. Nhãn ngày của cột (nếu có trên trục) đậm, màu chữ. Tooltip nền `chart-tooltip`, padding 10×14, bo 16, không bóng; giá trị 20px `ink-accent`; ngày và số đếm `ink-muted`. Lật ở mép phải và đi theo như code | N/A |
| Biểu đồ tối | Tối | Cột `chart-bar` tối, không mép trên. Cột đang trỏ vẫn viền 2px. Tooltip `chart-tooltip` tối | N/A |
| Card danh sách | "Sự kiện bán chạy", "Đơn gần đây" (BTC và Sự kiện) | Nền `surface`, bo 24, hairline. "Xem tất cả Đơn" là `text-link` (chữ `brand-text`, gạch chân), không mũi tên. Dòng phụ của hàng Đơn BTC là `caption` muted. `review-line` của Sự kiện (bảng và danh sách) là `caption` `warning` | N/A |
| Trạng thái Tổng quan BTC | Đang tải; lỗi 5xx; BTC chưa có Đơn; khoảng không bán; không phải Owner | Skeleton: hàng KPI (ô đầu rộng gấp đôi) + khối biểu đồ, bo 24. Lỗi: banner danger "Chưa tải được số liệu" + "Thử lại". Chưa có Đơn: KPI vẫn hiện ("0đ", "0", "Chưa có số liệu kỳ trước", "—") + một `empty-state` bo 24 với nút "Xem Sự kiện" `secondary`. Khoảng không bán và không phải Owner: câu như code | N/A |
| KPI Tổng quan Sự kiện | `/su-kien/{id}`, sáng và tối | Hai cột từ `md`, ba từ `lg`, khoảng 14. Ô đầu `stat-card-revenue`. Thẻ check-in là `stat-card` sáng, thanh `progress-bar` rãnh `sunken`, phần đầy mực (tối: `brand-dark`), `data-tone="card"`. `needs-action-card` khung `stat-card`, câu `h2` 28px đậm (xuống dòng ở dấu cách khi hẹp), giữ link "Mở tab Đơn, lọc Cần xử lý" | N/A |
| Bảng Hạng vé | ≥ `md` | Tiêu đề cột `caption-strong`, ô `body-sm`. Tên Hạng vé đậm, giá `caption` muted. Ô "Đã bán": thanh mini 48×6 (`sold`/`capacity`, `aria-hidden`) cạnh số; giữ `text-right tabular-nums`. Không cột doanh thu. Dưới `md` vẫn là `ticket-types-list` | Sức chứa 0 → thanh rỗng |
| Tab Check-in | `/su-kien/{id}/check-in` | Thẻ tổng là `stat-card` sáng, thanh `card`. Mỗi Hạng vé một hàng: tên, "30/50" tabular, `progress-bar` như code | N/A |
| Khung Sự kiện (kiểm) | Tab; Sự kiện bị khóa; Đã hủy còn hay hết Đơn cần hoàn; "Hủy Sự kiện" | 7 tab gạch chân như 12.3. Thông báo khóa danger (icon bát giác). Banner hoàn tiền: danger khi còn Đơn cần hoàn, neutral (icon i) khi hoàn xong. Hộp thoại Hủy: nền `scrim`, bo 28, nút `destructive`, focus ban đầu ở ô "Gõ tên Sự kiện để xác nhận" | N/A |

</frozen-after-approval>

## Code Map

Gốc `apps/web/`. `T` = `app/(dashboard)/btc/[orgId]/tong-quan`, `E` = `app/(dashboard)/btc/[orgId]/su-kien/[eventId]`.

- `components/tickee/stat-card.tsx`: hiện bọc `StageBlock` (`rounded-2xl p-gutter-mobile`, mực). Nhãn `text-label text-stage-muted`, giá trị `text-headline`, `meter` trong `py-1.5`, caption `text-meta text-stage-muted`.
  - Gọi ở `T/organization-dashboard.tsx:243` (Doanh thu, `col-span-2`, caption `ChangeLine onStage`), `E/event-overview.tsx:472` (Doanh thu) và `:234` (`CheckinStatCard`), `E/checkin-progress.tsx:110, 204` (thẻ tổng check-in).
- `components/tickee/progress-bar.tsx`: `tone="card"` đã là rãnh `bg-muted`, phần đầy `bg-foreground dark:bg-primary`. Sau 12.9 không còn chỗ gọi `tone="stage"` (giữ biến thể cho khối mực sau này); docblock :16 còn ghi `stage` "trên `stat-card`", sửa câu chữ, không sửa mã.
  - Chỗ dùng `tone="stage"` phải đổi: `E/event-overview.tsx:238`, `E/checkin-progress.tsx:114, 208`.
- `T/organization-dashboard.tsx`:
  - `RangePicker` :54-81: track `inline-flex rounded-full bg-muted p-1`; mục `min-h-9 rounded-full px-4 text-label`; chọn `bg-card font-bold text-foreground shadow-card`.
  - `ChangeLine` :84-103: tone `text-success-text` / `text-danger-text` / `text-muted-foreground`, `onStage` → `text-stage-foreground`; icon `size-4`.
  - `MetricCard` :106-129: `rounded-lg bg-card p-card-padding shadow-card`, nhãn `text-label`, giá trị `text-headline`, caption `text-meta`.
  - `Panel` :131-148: `rounded-lg … shadow-card`. `linkClass` :150.
  - `TopEvents` :153-182; `RecentOrders` :185-210 (`text-meta` dòng phụ).
  - `DashboardSkeleton` :212-224: `gap-stack`, `h-32`, `h-72`.
  - Lưới KPI :242 `grid-cols-2 gap-stack lg:grid-cols-4`; :263 `grid-cols-1 gap-stack sm:grid-cols-3`.
  - `EmptyState` :311-321 `rounded-lg`.
  - Hình mẫu cho mục chọn của `segmented-control`: `app/(landing)/product-demo.tsx:228-231` (12.7: mục `min-h-7.5 min-w-11 px-3 text-caption-strong`; chọn `bg-stage text-stage-foreground dark:bg-primary dark:text-primary-foreground`; chưa chọn `text-muted-foreground hover:text-foreground`).
- `T/revenue-chart.tsx`:
  - Hằng :10-16: `PLOT_HEIGHT` 200, `TOOLTIP_GAP` 14, `TOOLTIP_ROOM` 176, `TOOLTIP_HALF_HEIGHT` 36 (một nửa chiều cao tooltip, dùng để kẹp).
  - Câu nhắc :61-63 `text-meta`. Trục y :65-72. Vùng vẽ :74-82 `border-b border-border`. Lưới :83-84 `border-dashed border-border`.
  - Cột :89-110: `active = pointer?.visible ? pointer.index : null` (:34). Dải `bg-muted rounded-md`. Cột `rounded-t-[5px]`, chọn `bg-foreground dark:bg-primary`, thường `bg-muted-foreground/70`.
  - Tooltip :115-134 `rounded-md bg-popover px-3 py-2 shadow-card`. Trục x :137-152: nhãn chỉ ở các `ticks`.
- `E/event-overview.tsx`:
  - `overview-stats` :471 `grid gap-stack md:grid-cols-2 lg:grid-cols-3`; skeleton :349.
  - `CheckinStatCard` :231-249. `NeedsActionCard` :190-224 (`rounded-lg … shadow-card`, số `text-title`, link `text-brand-text`).
  - `TicketTypesTable` :265-297 (tên `block`, giá `text-meta`); `TicketTypesList` :300-316; khối :326-330.
  - "Đơn gần đây" :150-183, `review-line` :70 và :130 (`text-meta text-muted-foreground`).
  - Dữ liệu Hạng vé: `name`, `price`, `capacity`, `sold`, `held`, `remaining` (`packages/contracts/src/reporting.ts:246`).
- `E/checkin-progress.tsx`: hàng :48-68 đã đúng; khối Hạng vé :130 `rounded-lg`. `CheckinOverviewProgress` :176-255 (thẻ tổng :204/:208) là khối `data-source="overview"`, render ở `E/checkin-tab.tsx:69` cho Thành viên xem được Đơn nhưng không dùng được trang quét.
- `app/globals.css`:
  - :633-643 `@utility text-figure`, `text-figure-lg` (font display, `@apply tabular-nums lining-nums`); token cỡ :433-440 (line-height là tỉ lệ không đơn vị).
  - :749 `body { overflow-wrap: break-word }`: lý do số bị cắt giữa chừng (Quyết định 2).
- Đã đúng, chỉ kiểm:
  - `components/ui/tabs.tsx` (gạch chân 12.3; test `e2e/event-members.spec.ts:844-870`).
  - `status-banner.tsx` + `tone.ts` (icon theo tone; `e2e/components.spec.ts:37-47`). Thông báo khóa lấy `notice.severity` (`components/tickee/status-banner-stack.tsx:87`).
  - `lib/reporting/refunds.ts:80-87` `refundBannerOf`.
  - `E/cancel-event-section.tsx:187-231` + `confirm-dialog.tsx` + `ui/dialog.tsx` (`bg-scrim`, `rounded-2xl`, focus mặc định của Radix vào phần tử Tab đầu tiên).
- Test:
  - `e2e/organization-dashboard.spec.ts`: `openDashboard` :83, helpers :104-123; không kiểm lớp hay CSS. Phần tử cột (`revenue-chart-bar`) cao hết vùng vẽ nên `hover()` rơi vào giữa (y ≈ 115): muốn chạm mép thì `hover({ position })`.
  - Chromium làm tròn viền 1.5px xuống 1px, WebKit giữ 1.5px: test đáy biểu đồ chấp nhận 1–1.5.
  - `e2e/event-member-dashboard.spec.ts:362, 715, 1052`: khối `[data-slot="checkin-progress"][data-source="overview"]`, hiện chỉ kiểm hiện; :715 là ca Sự kiện đã hủy.
  - `e2e/event-overview.spec.ts`: :162-172 tìm thẻ theo `stat-card-label`; :276-277, :386-387 kiểm lớp `font-mono`, `text-right`, `tabular-nums`; :332 (Quyết định 1).
  - `e2e/checkin-invite.spec.ts:792-860` (Quyết định 1).
  - `e2e/event-refunds.spec.ts:186, 301, 328, 334` (tone banner).
  - `e2e/event-settings.spec.ts:984` (`bg-destructive`).

## Tasks & Acceptance

**Execution:**
- [x] `app/globals.css` -- thêm hai `@utility` cạnh `text-figure` (:633-643), chỉ CSS:
  - `figure-fit`: như `text-figure` (font, tracking, weight, line-height theo token) nhưng `font-size: clamp(28px, <k>cqi, 36px)`, `white-space: nowrap`. Tên không có tiền tố `text-` để tailwind-merge không coi là màu (review #28).
  - `figure-lg-fit`: tương tự, trần 44px.
  - Chọn `k` sao cho chuỗi mẫu dài nhất của hàng Matrix "Số dài, thẻ hẹp" vừa một dòng trong vùng nội dung thẻ cho tới khi chạm sàn, chừa biên khoảng 3–5% dưới giới hạn (review #33). Ghi phép tính vào chú thích.
  -- Quyết định 2.
- [x] `components/tickee/stat-card.tsx` -- prop trình bày `variant?: 'default' | 'revenue'`:
  - Mặc định là `section` sáng: `@container flex min-h-[150px] min-w-0 flex-col gap-1 rounded-xl border border-border bg-card px-card-padding py-card-padding`. Nhãn `text-body-sm text-muted-foreground`; giá trị `figure-fit`; caption `mt-auto text-caption text-muted-foreground`.
  - `revenue`: `StageBlock` với `@container rounded-xl border border-transparent px-card-padding py-card-padding min-h-[150px]` (viền trong suốt ở sáng để chữ thẳng hàng thẻ sáng, review #25). Nhãn và caption `text-stage-muted`; giá trị `figure-lg-fit text-ink-accent`.
  - Phần `meter` luôn nằm ngay dưới số, không dồn đáy, để thanh không nhảy khi dòng phụ "Cập nhật liên tục" hiện sau lúc SSE nối (review #26 đảo #18).
  - Giữ `data-slot`. Xuất hằng lớp dùng chung (khung, nhãn, giá trị, caption) cho `MetricCard` và `NeedsActionCard`. Sửa docblock.
  -- AC stat-card, Quyết định 2.
- [x] `T/organization-dashboard.tsx`:
  - `RangePicker`: track `inline-flex h-9 items-center rounded-full bg-muted px-[3px]`; mục theo mẫu 12.7 (`min-h-7.5 min-w-11 px-3 text-caption-strong`, mục chọn không thêm `font-bold`), bỏ `bg-card shadow-card`.
  - Ô Doanh thu `variant="revenue"`. `MetricCard` dùng hằng `stat-card`.
  - Hai lưới KPI và lưới panel ("Sự kiện bán chạy"/"Đơn gần đây") `gap-grid-gap` (review #2).
  - `Panel`, `EmptyState` `rounded-xl`. `linkClass` thành `text-link` (`text-label text-brand-text underline underline-offset-4`), dùng cho "Xem các Đơn này"; giữ link "Xử lý ngay" màu `danger`.
  - `text-meta` → `text-caption` ở dòng phụ `TopEvents`, `RecentOrders`.
  - Skeleton: `gap-grid-gap`, ô `min-h-[150px] rounded-xl`, khối biểu đồ `rounded-xl`.
  -- AC bộ chọn, KPI, card, trạng thái.
- [x] `T/revenue-chart.tsx`:
  - `PLOT_HEIGHT` 230. Tính lại `TOOLTIP_HALF_HEIGHT` theo chiều cao tooltip mới. Tính lại `TOOLTIP_ROOM` theo bề rộng tooltip với số "1.000.000.000đ" ở `text-h3` và `px-3.5` (review #5). Ghi phép tính vào chú thích; thuật toán giữ nguyên.
  - Câu nhắc và trục `text-caption`. Đáy `border-b-[1.5px] border-chart-axis`. Lưới `border-t border-chart-grid` (liền).
  - Dải `bg-chart-band rounded-xs`.
  - Cột `bg-chart-bar rounded-t-xs`: thường `shadow-[inset_0_2px_0_var(--chart-bar-edge)] dark:shadow-none`; đang trỏ `shadow-[inset_0_0_0_2px_var(--chart-bar-edge)]` ở cả hai chế độ.
  - Nhãn trục x của ngày đang trỏ `font-bold text-foreground`.
  - Tooltip `rounded-md bg-chart-tooltip px-3.5 py-2.5 text-stage-foreground`, bỏ `shadow-card`; giá trị `text-h3 text-ink-accent`; dòng phụ `text-caption text-stage-muted`.
  -- AC biểu đồ.
- [x] `E/event-overview.tsx`:
  - Ô Doanh thu `variant="revenue"`. `CheckinStatCard` thanh `tone="card"`.
  - `NeedsActionCard` dùng khung, nhãn của hằng `stat-card`; câu `needs-action-value` là `text-h2` (Quyết định 3); link `text-link` ở chân (`mt-auto`).
  - `overview-stats` và skeleton `gap-grid-gap`. Các card `rounded-xl`.
  - Bảng Hạng vé: `TableHead` `text-caption-strong font-semibold` (ghi đè `font-medium` của `TableHead`), ô `text-body-sm`; tên `font-semibold`, giá `text-caption`. Ô Đã bán thêm `ProgressBar tone="card"` `aria-hidden` `className="h-1.5 w-12"` (`value={sold} max={capacity}`) cạnh số. Số đặt trong span có bề rộng tối thiểu theo `ch`, để thanh các hàng thẳng cột (review #10).
  - `review-line` `text-caption text-warning-text`.
  -- AC Tổng quan Sự kiện.
- [x] `E/checkin-progress.tsx` -- hai thẻ tổng `tone="card"`; khối Hạng vé `rounded-xl` -- AC tab Check-in.
- [x] `components/tickee/progress-bar.tsx` -- chỉ sửa docblock :16: `stage` dùng trên khối mực, không còn trên `stat-card` (review #4) -- không đổi mã.
- [x] `e2e/organization-dashboard.spec.ts` -- thêm `describe('Story 12.9 (light|dark)')` phủ các hàng Matrix của Tổng quan BTC:
  - đo bằng `getComputedStyle`/`boundingBox` ở 1280, 900, 390, 320; test hover trong chế độ chuột; các trạng thái (giữ route để thấy skeleton);
  - hàng "Số dài, thẻ hẹp" (đổi dữ liệu mock; đo một dòng bằng chiều cao, đo mép chữ bằng `Range` so với viền thẻ);
  - hover sát đỉnh và sát đáy vùng vẽ: tooltip vẫn nằm trong vùng vẽ (review #21).
  -- Matrix.
- [x] `e2e/event-overview.spec.ts` -- thêm `describe('Story 12.9 (light|dark)')` cho KPI (cả hàng "Số dài, thẻ hẹp" và câu `h2` của Cần xử lý), bảng Hạng vé, `review-line`, tab Check-in, khung Sự kiện (tab, banner khóa và hoàn tiền, hộp thoại Hủy với `document.activeElement` là ô gõ tên); sửa `:332` theo Quyết định 1 -- Matrix.
- [x] `e2e/event-member-dashboard.spec.ts` -- thêm test mới, không sửa test cũ: khối `data-source="overview"` có thanh tổng `data-tone="card"` và thẻ không phải khối mực (review #22) -- AC check-in.
- [x] `e2e/checkin-invite.spec.ts` -- chỉ `:835` và tên test, theo Quyết định 1 -- AC check-in.

**Acceptance Criteria:**
- Given hai trang Tổng quan, when đọc DOM, then mọi `data-slot`, `aria-*`, câu chữ và thứ tự ô trong Code Map vẫn có.
- Given mỗi trang, when đếm `[data-surface="ink"]` trong `<main>`, then đúng một khối (ô Doanh thu).
- Given `git diff 3d9dd6d7 <tree> --stat -- apps/api packages apps/web/lib`, then rỗng. `grep -nE '#[0-9a-fA-F]{3,8}\b'` trên các file `.tsx` đã sửa rỗng.

## Implementation Notes

- Vòng 2: một subagent làm theo spec đã duyệt lại, rồi vá sau review vòng 2 (18/12/2026).
  - 8 file giao diện: `app/globals.css`, `components/tickee/{stat-card,progress-bar}.tsx`, `tong-quan/{organization-dashboard,revenue-chart}.tsx`, `su-kien/[eventId]/{event-overview,checkin-progress}.tsx`.
  - 4 file e2e: `organization-dashboard`, `event-overview`, `checkin-invite`, `event-member-dashboard`.
  - `progress-bar.tsx` chỉ đổi docblock. `apps/api`, `packages`, `apps/web/lib` không đổi; hook, query, state giữ nguyên.
- Đo hằng của biểu đồ trên Chromium: `TOOLTIP_ROOM` 173 (tooltip rộng nhất 172.86px, ngày 1 tỷ đ), `TOOLTIP_HALF_HEIGHT` 44.
- Cỡ số co theo thẻ (`figure-fit` 26cqi, `figure-lg-fit` 13.5cqi): Tổng quan BTC ở 1280 giữ đúng 44px và 36px. Doanh thu Tổng quan Sự kiện ở 1024–1230px xuống sàn 28px, nhỏ hơn số check-in 36px. Matrix cho phép điều này (Triage #23); Mason nên xem khi duyệt giao diện.
- Vá sau review vòng 2: #25, #26, #28, #33, #34, #39, #40, #41.
  - #26 bỏ `mt-auto` của `meter`, đảo Task #18 vòng 1: thanh check-in đứng yên khi dòng phụ hiện.
  - Test mới: thanh mini thẳng cột với số Đã bán 1, 4 và 5 chữ số; tooltip ở sát ngưỡng lật; thanh không đổi chỗ khi stream nối; dòng phụ dồn chân thẻ.
- Kiểm cuối (18/12/2026, chạy lại sau khi vá):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 882/882; build qua.
  - `pnpm test:e2e` 2380 passed, 32 skipped, 0 failed, không test đỏ rồi xanh. Test có "Story 12.9" trong tên: 47 mỗi project.
  - Scope guard (`3d9dd6d7..1d2ec892`, `apps/api packages apps/web/lib`) rỗng; grep hex trong `.tsx` thêm mới rỗng.
- Lượt e2e toàn bộ của subagent trước khi vá đỏ 1 lần ở `landing.spec.ts:794` (12.7, chập chờn 1/20, không dùng file 12.9). Đã ghi vào `deferred-work.md` (story E2-8).
- Kiểm thủ công chưa làm: xem hai trang ở sáng và tối, 390px và 1280px, đối chiếu `key-btc-overview.html` khung 1–4. Đang ở `main` nên bước 5 không ghi mục hoãn; Mason kiểm khi duyệt giao diện trước lúc commit.

## Spec Change Log

- 17/12/2026, review vòng 1 → intent_gap.
  - Phát hiện: #13/#16/#17 (số 36/44px gãy giữa chừng ở thẻ hẹp) và #6 (câu Cần xử lý ở cỡ `figure`).
  - Mason quyết định 2 và 3 (khối frozen). Sửa: Matrix thêm hàng "Số dài, thẻ hẹp", hàng KPI Tổng quan Sự kiện đổi câu sang `h2`; Tasks thêm `globals.css`, `progress-bar.tsx` (docblock), `event-member-dashboard.spec.ts` và các patch vòng 1 (#2, #4, #5, #10, #18, #21, #22).
  - Code vòng 1 trả về `baseline_tree`; bản diff cũ để tham khảo ở `/private/tmp/claude-501/s/725362263763/scratchpad/diff-12-9-vong1.patch`.
  - Trạng thái tránh: số bị `break-word` cắt giữa chừng; giá trị cố định 44/36px không vừa lưới ba cột của Tổng quan Sự kiện.

## Review Triage Log

Vòng 1 (17/12/2026). Diff `3d9dd6d7..7ff9bd7f`. Đo bằng test thăm dò tạm (Chromium, đã gỡ) đổi chữ của ô số rồi đo `Range` của chữ.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Blind | Ô Doanh thu ở Tổng quan Sự kiện không rộng nhất (Cần xử lý `md:col-span-2`, `lg` ba cột đều) | false | AC 12.9 ghi "ô đầu và rộng nhất" cho hàng KPI Tổng quan BTC (epics.md:4010-4012); EXPERIENCE.md:505 ghi Tổng quan Sự kiện "ba cột" theo lưới code; span của Cần xử lý có từ trước | reject |
| 2 | Blind | Lưới panel Tổng quan BTC còn `gap-stack` (10px) trong khi hai hàng KPI là 14px, cột phải lệch 2px ở `lg` | low | `organization-dashboard.tsx`: lưới "Sự kiện bán chạy"/"Đơn gần đây" `gap-stack`, hai hàng KPI `gap-grid-gap` | patch (chờ vòng làm lại) |
| 3 | Blind | Thẻ sáng dùng `border`, panel dùng `shadow-card`, mép lệch 1px | low | Đúng (viền trong hộp, bóng ngoài hộp), nhưng viền 1px là component `stat-card` của DESIGN.md:241 và của Tasks; hairline của panel có từ trước. Sửa là sửa spec | reject |
| 4 | Blind | `ProgressBar tone="stage"` hết chỗ gọi, docblock vẫn ghi "trên `stat-card`" | low | grep `apps/web`: không còn `ProgressBar tone="stage"`; `progress-bar.tsx:16` | patch: chỉ sửa docblock (chờ vòng làm lại) |
| 5 | Blind | `TOOLTIP_ROOM` 176 chưa tính lại cho tooltip mới | low | Số tiền `h3` 20px + `px-3.5`: "1.000.000.000đ" rộng ≈ 179px > 176, nên con trỏ cách mép phải 190–193px thì tooltip không lật và lố ~3px | patch (chờ vòng làm lại) |
| 6 | Blind | Câu "Cần xử lý" ở cỡ `figure` 36px | low | Đo: "2 mục Cần xử lý" xuống 2 dòng ở 1024 và 1100 (thẻ cao 202 và 184px), "Không có gì cần xử lý." 2 dòng ở 1280. Matrix đã khóa "số 36px", sửa cần đổi ý định | intent_gap (Câu hỏi 2) |
| 7 | Blind | Khung chờ Tổng quan BTC thiếu hàng KPI 2 và panel | low | Đúng, nhưng hình khung chờ có từ trước và đúng hàng Matrix; khung chờ bị thay cả khối, không phần tử thật nào bị đẩy; sửa là thêm phần tử | reject |
| 8 | Blind | Mục bộ chọn khoảng cao 30px, dưới 44 | false | EXPERIENCE.md:389: sàn vùng chạm ≥ 24px; 44px chỉ quy định cho `filter-chip`, `radio-filter`; mục 30 × ≥ 44 đạt sàn, theo mẫu 12.7 | reject |
| 9 | Blind | Lớp `segmented-control` và `text-link` chép lại thay vì dùng chung | low | Tác hại chỉ là phải sửa nhiều chỗ khi đổi hình; sửa cần module dùng chung mới (bề mặt mới) | reject |
| 10 | Blind | Thanh mini Đã bán không thẳng cột khi số Đã bán khác số chữ số | low | Ô Đã bán `inline-flex` [thanh][số] căn phải: "5" và "120" đẩy thanh lệch nhau ~2 chữ số | patch: bọc số trong span bề rộng tối thiểu (chờ vòng làm lại) |
| 11 | Blind | Cột 2px toàn mực; bo 8 vượt nửa bề rộng cột ở 90 ngày | low | Cột 2px bị mép 2px phủ hết thành gạch mực, vẫn đánh dấu ngày có tiền (mục đích của sàn 2px); bo góc trình duyệt tự co theo cạnh. Sửa cần nhánh theo chiều cao | reject |
| 12 | Blind | `tabular-nums lining-nums` thừa | false | `@utility text-figure`, `text-figure-lg` đã `@apply` hai lớp này (globals.css:633-643); lặp lại không đổi hình, không có tác hại cụ thể | reject |
| 13 | Blind | Test 320px chỉ kiểm cuộn ngang trang, số có thể tràn thẻ | medium | Đo: số không tràn thẻ mà gãy giữa chừng, do `overflow-wrap: break-word` ở `body` (globals.css:749). Ở 320, "12.345" (thẻ còn 95px) gãy 2 dòng; ở 390 là "123.456". Cùng lỗi với #16 | intent_gap (Câu hỏi 1) |
| 14 | Blind | Hàng Matrix thiếu test 12.9 (A9, 5xx, chạm, `canReview=false`, 0 mục) | low | 5xx có test cũ `organization-dashboard.spec.ts:354`; 0 mục có test cũ `event-overview.spec.ts:664`; chạm và `canReview=false` không đổi bởi diff (cùng `data-active`, cùng lưới); A9 là luật Always, diff không thêm `transition` hay `animate-*` trên số | reject |
| 15 | Blind | Fixture test chép lại giữa hai spec; `revenueCard` khớp mọi `stat-card`; kiểm `activeElement` thừa | low | Chỉ tác động người viết test; `revenueCard` hiện khớp đúng một phần tử, có thêm sẽ đỏ rõ (strict mode); kiểm `activeElement` theo Tasks | reject |
| 16 | Edge | Doanh thu 44px không vừa thẻ ở lưới ba cột Tổng quan Sự kiện | medium | Đo: ở 1024 thẻ còn 188px, "1.250.000đ" rộng 220px nên gãy giữa số; 1100 vẫn gãy; 1280 vừa tới "125.000.000đ". Trước 12.9 cỡ 28px không gãy | intent_gap (Câu hỏi 1) |
| 17 | Edge | Số 6 chữ số 36px ở 320px tràn thẻ | medium | Như #13: không tràn mà gãy giữa số | intent_gap (Câu hỏi 1) |
| 18 | Edge | Thẻ có thanh mà không dòng phụ: thanh không dồn xuống đáy | low | `CheckinStatCard` không có dòng phụ khi không nối SSE (polling) hay số cũ; thanh nằm ngay dưới số, chân thẻ không thẳng chân ô Doanh thu | patch: `mt-auto` cho phần `meter` khi không có dòng phụ (chờ vòng làm lại) |
| 19 | Edge | Cột 2px đang trỏ trông như cột thường | low | Đúng với cột 2px; trạng thái trỏ vẫn hiện qua dải `chart-band`, nhãn ngày đậm và tooltip; sửa cần nhánh theo chiều cao | reject |
| 20 | Edge | `tone="stage"` của `ProgressBar` thành mã chết | low | Như #4 | patch (gộp #4) |
| 21 | Verification | Kẹp dọc tooltip (`TOOLTIP_HALF_HEIGHT` 44) không có test | low | Gap đã kiểm: mọi hover đều ở giữa cột (y ≈ 115), kẹp không chạy | patch: test mới hover sát đỉnh và sát đáy vùng vẽ (chờ vòng làm lại) |
| 22 | Verification | `CheckinOverviewProgress` (`data-source="overview"`) không có test cho `tone="card"` | low | Gap đã kiểm: `event-member-dashboard.spec.ts` chỉ kiểm hiện | patch: test mới, không sửa test cũ (chờ vòng làm lại) |

Nhóm: #13, #16, #17 cùng một lỗi (số `figure`/`figure-lg` không vừa thẻ hẹp nên bị `break-word` cắt giữa số), medium, intent_gap. #6 riêng, intent_gap. #4 và #20 cùng gốc. Có intent_gap nên vòng này quay về Mason; các patch giữ lại cho lần làm lại.

Vòng 2 (18/12/2026). Diff `3d9dd6d7..47757174`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 23 | Blind | Doanh thu Tổng quan Sự kiện nhỏ hơn số check-in ở 1024–1230px; nhảy 44→28px khi qua `lg` | low | Đúng: `14cqi` × 188px = 26px, kẹp ở sàn 28px, trong khi check-in `27cqi` vẫn 36px. Đây là hành vi Quyết định 2 và hàng Matrix "Số dài, thẻ hẹp" quy định (k theo chuỗi 13 ký tự); sửa là đổi ý định. Báo Mason ở bước cuối | reject |
| 24 | Blind | Check-in "k/N" ≥ 10.000 ("12345/12345") ở 1024 vượt viền thẻ | low | Đúng ở 36px trong thẻ 188px; cần ≥ 10.000 Vé hợp lệ trên màn 1024–1100, hiếm với BTC của Tickee; ngoài chuỗi mẫu Matrix; sửa cần thêm utility thứ ba | reject |
| 25 | Blind | Ô Doanh thu sáng không viền, nội dung lệch 1px so với thẻ sáng cạnh | low | `StageBlock` chỉ có `dark:border`; test mới ghi `(dark ? 1 : 0) + 20` | patch |
| 26 | Blind | Thanh check-in đổi chỗ theo trạng thái SSE | medium | `connected` khởi đầu `false` (`lib/realtime/use-live-resource.ts:83`), nên lúc tải không có dòng phụ, thanh dồn đáy (`mt-auto`, bản vá #18 vòng 1); SSE nối xong thì dòng phụ hiện, thanh nhảy lên. Trước #18 không nhảy | patch: bỏ `mt-auto` có điều kiện (đảo Task #18) |
| 27 | Blind | Bộ chọn khoảng không có dấu hiệu chọn ngoài màu khi `forced-colors` | low | DESIGN và EXPERIENCE không đặt yêu cầu `forced-colors`; ở chế độ thường mục chọn là pill mực đặc so với không nền (khác độ sáng, không chỉ khác sắc); giống mẫu 12.7. Trước 12.9 mục chọn còn `font-bold` nên vẫn phân biệt được; cách sửa (`forced-colors:` viền hay outline cho mục chọn) đã hoãn sang 12.14 ở mục 12.7 Triage #17 | defer (story 12.14) |
| 28 | Blind | `text-figure-fit`/`text-figure-lg-fit` bắt đầu bằng `text-` nên tailwind-merge coi là màu, gộp mất khi qua `cn()` | low | `statCardClasses.value` được xuất để dùng lại; một lời `cn(value, 'text-…')` sau này sẽ mất cỡ mà không báo | patch: đổi tên không tiền tố `text-` |
| 29 | Blind | Utility `-fit` chép thuộc tính của `text-figure` thay vì `@apply` | low | Cỡ, line-height, tracking, weight đã lấy chung biến token; phần chép (font, opsz, tabular) giống mọi utility số; không có tác hại cụ thể | reject |
| 30 | Blind | Khung thẻ và `min-h-[150px]` lặp nhiều nơi | low | Chỉ tác động người sửa sau; sửa cần thêm hằng dùng chung (bề mặt mới) | reject |
| 31 | Blind | Bảng "Đơn gần đây" của Tổng quan Sự kiện chưa theo `data-table` | low | AC 12.9 (epics.md:4047-4052) chỉ yêu cầu khung card, link, dòng phụ BTC, `review-line`; hình bảng chung đi với `ui/table.tsx` ở 12.10 (Never của spec) | reject |
| 32 | Blind | Tooltip trên điện thoại tràn khỏi vùng vẽ | low | Đo ở 320: tooltip 144px tràn vùng vẽ 28px nhưng trong màn (cuộn ngang 320/320). Bề rộng 144 (`min-w-36`) như trước 12.9; chỉ ngày ≥ 1 tỷ mới rộng hơn. Có từ trước | defer |
| 33 | Blind | k gần sát giới hạn (27/27.07, 14/14.21), test sát dung sai dưới 1px | low | Khác font hay hinting (WebKit Linux ở CI, font dự phòng khi chưa tải) đủ làm test đỏ và số lấn | patch: chừa biên ~3% |
| 34 | Blind | Thanh mini thẳng cột mới kiểm với số 1–2 chữ số | low | Fixture chỉ có 30, 20, 16, 0 | patch: test mới |
| 35 | Edge | Số dài hơn chuỗi mẫu tràn viền ở sàn 28px | low | Ngoài chuỗi mẫu Matrix (≥ 10 tỷ, ≥ 1.000.000); Matrix đã chấp nhận giới hạn; sửa bằng cắt chữ sẽ giấu số | reject |
| 36 | Edge | Tooltip không lật ở vùng vẽ hẹp | low | Như #32 | defer (gộp #32) |
| 37 | Edge | Cột 2px toàn mực, cột đang trỏ trông như cột thường | low | carried #11/#19: cột 2px vẫn đánh dấu ngày có tiền; trạng thái trỏ hiện qua dải, nhãn đậm, tooltip | reject |
| 38 | Edge | Kẹp dọc tooltip bỏ qua viền đáy 1.5px | false | Tooltip là lớp phủ đè lên vùng vẽ (che cả cột, lưới); đè 1.5px đường đáy ở vị trí kẹp không phải hậu quả xấu | reject |
| 39 | Edge | `min-w-[4ch]` chỉ đủ khi Đã bán < 10.000 | low | Số 5 chữ số rộng hơn span, thanh hàng đó lệch | patch: `min-w-[5ch]` |
| 40 | Verification | Ngưỡng lật `TOOLTIP_ROOM` không được ghim | low | Gap đã kiểm: các điểm hover cách ngưỡng ≥ 29px, `TOOLTIP_ROOM` hạ tới ~147 vẫn xanh | patch: test ở sát ngưỡng |
| 41 | Verification | Dòng phụ dồn đáy (`mt-auto` của caption) không có test | low | Gap đã kiểm | patch: test khoảng cách chân thẻ |
| 42 | Verification | Khung chờ Tổng quan Sự kiện và tab Check-in chỉ kiểm hiện | low | Gap đã kiểm; trạng thái chốc lát, ngoài Matrix | defer |

Không có intent_gap hay bad_spec. #26 đảo Task #18 (vòng 1): giữ thanh đứng yên quan trọng hơn chân thẻ thẳng hàng khi không có dòng phụ.

## Design Notes

**`segmented-control`:**
- DESIGN ghi `height: 36px` cho cả control; AC ghi "track cao 36px".
- 12.7 (`product-demo`) đã dựng track cao 36 với mục 30, rộng ≥ 44, nên 12.9 theo đúng mẫu đó.
- Mock vẽ mục 36 trong track 44; spine thắng mock.

**Lưới biểu đồ:** DESIGN và AC ghi "hairline", mock vẽ nét đứt. Theo spine: đường liền 1px `chart-grid`.

**Số co theo thẻ (Quyết định 2):**
- Mỗi khung thẻ là container (`@container`, `container-type: inline-size`). `cqi` của giá trị tính theo bề rộng nội dung thẻ, không theo màn hình.
- Không đo chữ bằng JS, không đổi chuỗi. Cỡ chỉ phụ thuộc bề rộng thẻ: số dài hơn mẫu Matrix ở sàn 28px có thể lấn padding, đã ghi trong Matrix.
- `white-space: nowrap` trên giá trị chặn `break-word` của `body`. Câu của `needs-action-card` không dùng `-fit` nên vẫn xuống dòng ở dấu cách.
- Line-height token là tỉ lệ (`calc(40 / 36)`, `calc(48 / 44)`) nên co theo cỡ.

**Một khối mực mỗi màn:** chỉ ô Doanh thu là `StageBlock`. Thẻ check-in, trước đây là khối mực thứ hai, thành thẻ sáng. Dòng so kỳ trước trên ô Doanh thu giữ `onStage` (`ink-foreground`).

**Thanh mini Hạng vé:**
- Dùng lại `ProgressBar tone="card"` (`progressRatio` đã xử lý sức chứa 0), cao 6, rộng 48.
- `aria-hidden` vì số "Đã bán" đứng ngay cạnh; không thêm tên truy cập trùng.

**Tooltip trên mực:** không gắn `data-surface="ink"`. Rule `[data-surface='ink']` nằm ngoài `@layer` nên sẽ thắng nền `chart-tooltip` (tối là `#2B2E22`, không phải `ink-dark`). Tooltip không có phần tử tương tác (`pointer-events-none`), nên tô chữ bằng lớp `stage-*` và `ink-accent`.

**Đã đúng từ trước, chỉ kiểm:**
- Tab gạch chân (12.3).
- Nút thẻ "Thông tin" `primary`/`secondary` (12.2).
- Hộp thoại xác nhận (`bg-scrim`, `rounded-2xl`, `destructive`).
- Chuỗi banner danger → neutral của UX-DR96. Đó là banner hoàn tiền (`refundBannerOf`) cộng thông báo khóa `severity` danger. Banner "Thông tin chỉ để xem." ở Cài đặt là banner khác và giữ neutral.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: exit 0
- `pnpm lint:deps` -- expected: exit 0
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm --filter @tickee/web exec playwright test e2e/organization-dashboard.spec.ts e2e/event-overview.spec.ts e2e/checkin-invite.spec.ts e2e/event-refunds.spec.ts e2e/event-settings.spec.ts` -- expected: xanh cả hai project
- `pnpm test:e2e` -- expected: xanh, không test đỏ rồi xanh
- `git diff 3d9dd6d7 <tree> --stat -- apps/api packages apps/web/lib` -- expected: rỗng

**Manual checks (if no CLI):**
- Xem Tổng quan BTC và Tổng quan Sự kiện ở sáng và tối, 390px và 1280px; đối chiếu `key-btc-overview.html` khung 1–4.
