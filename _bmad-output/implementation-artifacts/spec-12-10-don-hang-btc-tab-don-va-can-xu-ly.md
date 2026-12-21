---
title: 'Story 12.10: Đơn hàng BTC, tab Đơn và Cần xử lý theo Mực & Chanh'
type: 'feature'
created: '2026-12-18'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '7b232a8018a5b5dc6eab666a85905480115d57a7'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Danh sách Đơn (Đơn hàng BTC, tab Đơn của Sự kiện) và hàng Cần xử lý còn hình cũ:
- `ui/table.tsx` có nền hover `hover:bg-muted/50`, ô `text-label` (600), tiêu đề `font-medium`.
- Chip lọc bật là `bg-foreground` và tắt là `bg-secondary` với `hover:brightness-95`. Chip cách nhau 4px, nên vòng focus 6px đè chip bên cạnh; hàng cuộn ngang dưới `md` cắt vòng focus.
- Nút trang vuông `rounded-md`, nút đang xem `bg-foreground`, cách nhau 4px. Ô "Mỗi trang" là `<select>` mặc định.
- Dòng phụ Cần xử lý là `text-meta` muted. Card bo `rounded-lg`. "Tìm", "Xuất CSV" mang lớp `border shadow-none` riêng.

**Approach:** Restyle theo DESIGN.md (`data-table`, `filter-chip`, `pagination`, `page-size-select`, `needs-action-row`, `button-secondary`, `button-ghost`, `input`) và AC 12.10 (UX-DR97–100, UX-DR104), chỉ bằng JSX, `className` và icon trang trí:
- `ui/table.tsx` đổi cho mọi chỗ gọi: Đơn, Tổng quan Sự kiện, Cần xử lý, Thành viên, Quản trị.
- Chip, ô tìm, nút "Tìm" dùng chung qua `orders-toolbar.tsx` cho cả hai trang Đơn.
- `pagination.tsx` dùng chung cho hai trang Đơn.
- Phần đã đúng từ 12.2–12.3 (sheet, hộp thoại, radio, nút hành động, banner, `empty-state`) chỉ thêm test kiểm.

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện (hàng rào Epic 12). Giữ:
  - mọi `data-slot` (`order-filter-chips`, `order-filter-chip`, `order-filter-chip-label`, `order-filter-chip-count`, `order-search`, `order-search-clear`, `orders-clear-filters`, `orders-export-csv`, `order-event-filter`, `event-orders*`, `event-order-*`, `organization-order*`, `pagination-range`, `pagination-size`, `review-line`, `review-queue*`, `needs-action-row`, `needs-action-open`, `review-amount`, `review-amount-diff`, `review-filter-chip`, `status-badge`, `empty-state`);
  - mọi `aria-*` (`aria-pressed` của chip, `aria-current="page"`, `aria-busy`, `aria-label` của nút trang), `role`, câu chữ, thứ tự Tab, cột, chip, số đếm, điều kiện hiện;
  - lớp `font-mono`, `text-right`, `tabular-nums`, `text-danger-text`, `bg-primary` mà test cũ kiểm.
- Hành vi giữ như code: chỉ nút Mã Đơn (bảng) và cả thẻ (dưới `md`) mở `sheet`; ở Cần xử lý cả hàng mở `sheet`, trừ khi đang bôi đen chữ. Bộ lọc và trang nằm trong URL; đổi bộ lọc về trang 1; tối đa 7 ô trang; tìm chỉ khi Enter hay "Tìm"; tự tải lại như code.
- Vòng focus 3px cách 3px, toàn cục. Chip với chip, nút trang với nút trang cách 8px, nên vòng (ra ngoài 6px) không đè phần tử bên cạnh. Khung cuộn ngang của chip chừa ≥ 6px để vòng không bị cắt (validation-report L317-321).
- Màu lấy từ token, `className` không có hex. Ánh xạ: surface = `card`, sunken = `muted`, ink = `stage`, ink-border = `stage-line`, ink-foreground = `stage-foreground`, brand-dark = `primary` (tối), on-brand = `primary-foreground`, warning = `warning-text`, danger = `danger-text`, input-border = `input`, hover = `hover`. Ở tối `--border` bằng hover-dark (#2B2E22).
- Bẫy `cn()`: token spacing hay chiều cao riêng (`h-control-height-*`, `p-card-padding`) không gộp được với lớp có sẵn. Ghi đè thì dùng lớp số (`h-11`, `h-10`) như code đang dùng.
- E2e: test cũ chỉ sửa selector hay câu chữ. Test có `hover:` chạy với `test.use({ isMobile: false, hasTouch: false })`.
- Alias chữ trong file chạm: `text-meta` → `text-body-sm`, trừ chỗ AC nêu `caption`.

**Never:**
- Không sửa `lib/**`, `apps/api`, `packages/contracts`, route, query, hook, effect, URL state.
- Không đổi tone badge loại mục Cần xử lý: `reviewTypeBadge` (`lib/reporting/review-queue.ts:44-47`) trả `danger`, spine ghi "badge warning". Chỗ lệch ghi vào EXPERIENCE.md › Open items (N16).
- Không thêm `data-slot="review-line"` vào `StatusLines` của `organization-orders.tsx`: code không có móc đó ở đây, AC chỉ giữ móc ở chỗ đang có.
- Không thêm cột, nút, bộ lọc, câu mô tả. Không đổi `<select>` sang popover.
- Không sửa file chỉ kiểm: `components/tickee/{empty-state,status-banner,status-badge,confirm-dialog,owner-only,page-heading}.tsx`, `components/ui/{sheet,button,input}.tsx`, `can-xu-ly/{event-filter-chip,review-item-sheet,review-item-detail,review-actions,match-dialog}.tsx`. Không sửa file Quản trị và Thành viên; chúng nhận hình mới qua `ui/table.tsx`. Không gỡ `hover:bg-transparent` thừa ở chỗ gọi.
- E7-6, E7-7 ("trước story đầu tiên chạm lại"): không áp, vì thay đổi thuần giao diện của Epic 12 không tính là chạm lại (Quyết định 3 của spec 12.2).

**Quyết định (Mason, 18/12/2026):**
1. E6-5 (`epic-6-retro-e6-5-no-ky-thuat`), F9 phần sau ("luồng SSE thứ hai khi mở Sheet chi tiết Đơn … orders-results.tsx và order-sheet.tsx, trước story đầu tiên chạm lại"): để lại. 12.10 không sửa `E/orders-results.tsx` và `E/order-sheet.tsx`; điều kiện F9 giữ cho story đầu tiên sửa hai file đó.

**Quyết định sau review (Mason, 19/12/2026):**
2. Giữ `onFocus` trên chip lọc Đơn (`orders-toolbar.tsx`), ngoại lệ của "chỉ bằng JSX, `className`" (Triage #1, #17). Khi chip được focus bằng bàn phím (`:focus-visible`), nó gọi `scrollIntoView({ block: 'nearest', inline: 'nearest' })` để cuộn chip vào trong `scroll-padding`. Lý do: Chrome và Safari không tự cuộn ngang khi chip đã hiện được từ 32px, nên vòng focus bị cắt. Đoạn này không phải hook hay state, không đụng dữ liệu; chuột và chạm giữ như code.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Bảng Đơn ≥ `md` | Đơn hàng BTC và tab Đơn, sáng và tối, 1280 | Card nền `surface`, bo 24, hairline. Tiêu đề cột không nền, `caption-strong` 12/16 600 muted. Hàng ngăn bằng viền 1px `border`; không nền khi hover. Ô `body-sm` 14/22 400. Mã Đơn là nút `code-sm` 13px mono mở `sheet`. Số tiền căn phải tabular. `status-badge` tone theo `ORDER_STATUS_BADGE`. Không thêm cột | N/A |
| Dòng phụ Cần xử lý | Đơn có `reviewItem` (lệch tiền, trùng) | Dòng phụ dưới badge ở bảng và thẻ của cả hai trang: `caption` 12/18, màu `warning` (tối `warning-dark`). Chuỗi `reviewItemLine` như code | N/A |
| Chip sáng | Hàng chip, sáng | Pill, cao 40 từ `md`, 44 dưới `md`, padding 0 10, `label`. Cách nhau 8. Tắt: nền `sunken`, chữ `text`; hover nền `border`. Bật (`aria-pressed`): nền `ink`, chữ `ink-foreground` 700, icon tích 16 trước nhãn. Pill số cao 20, rộng ≥ 20, padding 0 6, `caption-strong` tabular, nền `surface` chữ `muted`; trên chip bật nền `ink-border` chữ `ink-foreground` | Số 0 trên chip tắt: nét 400; trên chip bật giữ đậm như code |
| Chip tối | Tối | Tắt: nền `sunken-dark`; hover `hover-dark`. Bật: nền `brand-dark`, chữ `on-brand`. Pill số trên chip bật: nền `on-brand`, chữ `brand-dark` | N/A |
| Chip dưới `md` | 390 và 320 | Một hàng cuộn ngang như code, chạy tới mép card. Tab tới mọi chip, kể cả chip phải cuộn mới thấy: vòng focus không bị cắt ở trên, dưới, trái, phải. Trang không cuộn ngang | N/A |
| Hàng công cụ | Hai trang, sáng và tối | Ô tìm cao 44, icon kính lúp, nút "Xóa ô tìm" khi có chữ. "Tìm" là `button-secondary` 44 (nền `surface`, viền 1px `border`, pill). Đơn hàng BTC: ô "Tất cả Sự kiện" `<select>` native như `input`, cao 44, rộng 256 từ `md`, vòng focus chung. Tab Đơn: "Xuất CSV" `button-secondary` 44. "Bỏ lọc" `button-ghost` 44, chỉ hiện khi đang lọc. Vị trí như code | N/A |
| Thẻ Đơn dưới `md` | 390 | Mỗi thẻ (`event-order-card`, `organization-order-card`) là một nút mở `sheet`; dòng phụ Cần xử lý theo hàng "Dòng phụ" | N/A |
| Chân bảng ≥ `sm` | Nhiều trang, trang giữa | Hàng chân ngăn bằng hairline, padding 12×20. Trái: `pagination-range` `body-sm` muted tabular. Phải: "Mỗi trang" `caption` muted, ô chọn, rồi trước · số trang · sau. Nút trang tròn 40×40, viền 1px `border`, nền `surface`, `label` tabular, hover `hover`; cách nhau 8. Trang đang xem: nền `ink` chữ `ink-foreground` 700, không viền khác màu nền (tối `brand-dark`/`on-brand`). "…" muted, rộng 24, `aria-hidden` | Trang đầu: nút trước `opacity .4`, vẫn giữ chỗ; trang cuối: nút sau như vậy |
| Ô "Mỗi trang" | Sáng và tối | `<select>` native, cao 40, rộng 76, nền `surface`, viền 1px `input-border`, bo 12, 16px tabular, `appearance: none`, chevron 16 `muted` bên phải. Lựa chọn 10 · 20 · 50 như code. `getByLabel('Mỗi trang')` vẫn tìm được | N/A |
| Chân bảng dưới `sm` | 390 | "Trang k/N" `label` tabular thay dãy số như code | N/A |
| Focus bằng bàn phím | Tab qua chip và nút trang | Vòng 3px cách 3px. Vòng của phần tử đang focus không chạm phần tử bên cạnh. Thứ tự Tab như code | N/A |
| Trạng thái Đơn hàng BTC | Chưa có Đơn; lọc không khớp; lỗi; không phải Owner | Trống: `empty-state` "Chưa có Đơn nào." + "Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây." + "Xem Sự kiện" `button-secondary`. Lọc không khớp: "Không có Đơn nào khớp bộ lọc." + "Bỏ lọc" `button-secondary`. Lỗi: banner danger "Chưa tải được danh sách Đơn" + "Thử lại". Không phải Owner: khung chỉ-Owner như code. `page-heading`: eyebrow tên BTC, không nút | N/A |
| Trạng thái tab Đơn | Trống, lọc không khớp, lỗi | Câu, icon, nút như code ("Sao chép link" khi không phải nháp; "Bỏ lọc"; banner danger + "Thử lại") | N/A |
| Cần xử lý ≥ `md` | `/btc/{orgId}/can-xu-ly` có mục, sáng và tối | Card nền `surface`, bo 24. Bảng theo hàng "Bảng Đơn". Mỗi `needs-action-row`: badge loại mục tone `danger`, Mã `code-sm` mono, Người mua, số tiền tabular; phần lệch (`review-amount-diff`) `danger`. Hàng không nền hover, `cursor-pointer`; bấm Mã hay bấm hàng mở `sheet` | Bôi đen chữ trong hàng không mở `sheet` |
| Cần xử lý dưới `md` | 390 | Card bo 24; mỗi mục là một nút mở `sheet` như code | N/A |
| Cần xử lý: sheet, hộp, trạng thái (kiểm) | Mở mục; "Ghép với Đơn"; trống; lỗi; Sự kiện không có | `sheet` phải theo 12.3. Nút hành động `primary`/`secondary`; xác nhận "Ghép với Đơn" là `primary` (chanh); radio `radio-filter`. Trống: `empty-state` "Không có gì cần xử lý." trong card bo 24. Lỗi: banner danger "Chưa tải được hàng Cần xử lý" + "Thử lại". Không tìm thấy Sự kiện: "Không tìm thấy Sự kiện này." + "Xem mọi mục Cần xử lý" `button-secondary`, card bo 24. `review-filter-chip` giữ cấu trúc và link "Bỏ lọc" | N/A |
| Bảng ở bề mặt khác | Thành viên BTC, một bảng Quản trị, bảng "Đơn gần đây" và Hạng vé của Tổng quan Sự kiện | Cùng hình `data-table` qua `ui/table.tsx`: tiêu đề `caption-strong` không nền, hàng viền `border`, không nền hover, ô `body-sm`. Lớp riêng mà chỗ gọi đã đặt (vd. tên Hạng vé `font-semibold`) vẫn thắng | N/A |

</frozen-after-approval>

## Code Map

Gốc `apps/web/`. `E` = `app/(dashboard)/btc/[orgId]/su-kien/[eventId]`, `O` = `app/(dashboard)/btc/[orgId]/don-hang`, `R` = `app/(dashboard)/btc/[orgId]/can-xu-ly`.

- `components/ui/table.tsx`:
  - `Table` :10 `w-full caption-bottom text-label`; wrapper :9 `table-container` `relative w-full overflow-x-auto`.
  - `TableHeader` :16 `[&_tr]:border-b`.
  - `TableRow` :37 `border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted`.
  - `TableHead` :48 `h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-muted-foreground …`.
  - `TableCell` :60 `p-2 align-middle whitespace-nowrap …`. `TableCaption` :67 `text-meta`.
  - Chỗ gọi (mọi chỗ đặt `hover:bg-transparent` trên hàng tiêu đề): `E/orders-table.tsx`, `O/organization-orders.tsx`, `E/event-overview.tsx` (:81 `recent-orders-table`, :277 `ticket-types-table`, 12.9 ghi đè tiêu đề `text-caption-strong font-semibold`), `R/review-queue-list.tsx`, `thanh-vien/member-accounts.tsx`, `(admin)/admin/{suspended-payment-services,event-reports,dead-letter-jobs}.tsx`, `(admin)/admin/bao-cao/[eventId]/{organization-events,event-report-detail}.tsx`.
- `E/orders-toolbar.tsx` (dùng chung, `O/organization-orders.tsx:46` import):
  - `FilterChips` :60 `order-filter-chips`: `-mx-card-padding flex min-w-0 gap-1 overflow-x-auto px-card-padding [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden`.
  - Chip :73-74 `inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-label md:min-h-10 whitespace-nowrap transition-colors`. Bật `bg-foreground font-bold text-background`, có `<Check className="size-4">`. Tắt `bg-secondary text-secondary-foreground hover:brightness-95`.
  - Pill số :83-85 `min-w-5 rounded-full px-1.5 text-center text-meta font-bold tabular-nums`. Bật `bg-background/20 text-background`. Tắt `bg-card text-muted-foreground`. `count===0 && !active` → `font-normal`.
  - `ClearFiltersButton` :101 `variant="ghost"` `h-11 px-3` (đúng).
  - `SearchForm` :163-205: icon :174, `Input` :191 `cn('h-11 pl-10', text && 'pr-11')`, nút xóa :197 `w-11`. "Tìm" :205 `variant="secondary" className="h-11 border border-border px-4 shadow-none"`.
  - `ExportCsvButton` :234-238 `variant="secondary"` `h-11 border border-border px-4 shadow-none`.
  - `button-secondary` (`components/ui/button.tsx`) đã có `border border-border bg-card … hover:bg-hover`, bo pill.
- `E/orders-tab.tsx` :55 card `flex min-w-0 flex-col rounded-lg bg-card shadow-card`; toolbar :57 `… border-b border-border p-card-padding md:p-5`.
- `E/orders-table.tsx`:
  - `BuyerLines` :22-25: tên `text-label`, email và SĐT `text-meta`.
  - `OrderStatusLines` :35; `review-line` :38 `text-meta whitespace-normal text-muted-foreground`.
  - Nút Mã :68-74 `event-order-open` `cursor-pointer text-left font-mono text-code underline-offset-4 hover:underline`. Số tiền :83 `text-right align-top tabular-nums`.
  - Thẻ dưới `md` :114-135: `event-order-card`; mã :122 `font-mono` trong dòng `text-meta`; dòng phụ :129 `text-meta text-muted-foreground`; số tiền :135 `text-label tabular-nums`.
- `O/organization-orders.tsx`:
  - `<select>` :74 `order-event-filter` `h-11 w-full min-w-0 cursor-pointer truncate rounded-sm border border-input bg-card px-3.5 text-body text-foreground`; vỏ :66 `md:w-64`. Không có `outline-none` hay `ring`; vòng focus chung đã có test `e2e/organization-orders.spec.ts:722-725`.
  - `StatusLines` :91-93 (dòng phụ `text-meta whitespace-normal text-muted-foreground`, không `data-slot`).
  - Bảng :101; nút Mã :123 (như tab Đơn); "Sự kiện · Vé" :135-138 `text-meta`.
  - Thẻ :172-187 (dòng Sự kiện :179, mã :181 `font-mono`, dòng phụ :187).
  - Card :399 `rounded-lg bg-card shadow-card`. Trống :309-319, lỗi :276-279, không khớp :325-336, chân :345/352 `border-t border-border px-card-padding py-3 md:px-5`.
- `components/tickee/pagination.tsx` (chỉ hai trang Đơn gọi):
  - Range :72 `text-meta text-muted-foreground tabular-nums`. Nhãn :77 `text-meta`.
  - Ô chọn :80-85 `pagination-size` `h-10 cursor-pointer rounded-md border border-input bg-card px-2 text-label text-foreground tabular-nums`.
  - `ul` :95 `gap-1`. `PageButton` :22-36 là `<button>` thường: `inline-flex size-10 … rounded-md text-label tabular-nums transition-colors disabled:cursor-default disabled:opacity-40`; đang xem `bg-foreground font-bold text-background`; khác `text-foreground hover:bg-accent disabled:hover:bg-transparent`.
  - "…" :107 `w-6`. "Trang k/N" :125.
- `R/review-queue.tsx`: section :180-187 `rounded-lg bg-card px-card-padding py-2 shadow-card`; trống :171-176 và không tìm thấy Sự kiện :142-152 `EmptyState` `rounded-lg … shadow-card`; giờ cập nhật :199 `text-meta`.
- `R/review-queue-list.tsx`:
  - Hàng :53-62 `cursor-pointer` (onClick bỏ qua khi đang bôi đen). Nút Mã :67-79 `font-mono text-code` khi có Đơn.
  - `review-amount-diff` `text-danger-text` (đúng).
  - Danh sách :97-124: mã `font-mono` :113 trong dòng `text-meta` :112, số tiền `text-meta` :116.
- Đã đúng, chỉ kiểm: `R/match-dialog.tsx:228` `confirmVariant="primary-on-light"` (`confirm-dialog.tsx:107` đổi thành `primary`), radio `radio-filter` :67; `R/review-actions.tsx:236` `primary`/`secondary`; `R/review-item-sheet.tsx` và `E/order-sheet.tsx` dùng `ui/sheet` (12.3); `E/orders-results.tsx` chân bảng 12×20, trống và lỗi đúng câu; `empty-state.tsx` ô 84.
- Token (`app/globals.css`): `text-code-sm` :449-452 và `@utility` :701 (mono, tabular), `text-caption-strong` :404, `text-caption` :400, `text-body-sm` :396, `rounded-sm` 12px :485, `--spacing-card-padding` 20px :496.
- Spine: DESIGN `data-table` :206, `filter-chip` :207, `page-size-select` :208, `pagination` :209, `needs-action-row` :245, thân :588-593, :742-759. EXPERIENCE :248, :252, :270-278, :335-337, :390, Open items :531-539 (số kế tiếp N16).
- Test:
  - `e2e/event-orders.spec.ts`:
    - :300, :304 kiểm `font-mono`, `text-right`; :357 chip ≥ 44 ở 320; :522 `aria-current`; :524 `getByLabel('Mỗi trang')`; :543 "Trang 1/3"; :573 sheet góc vuông.
    - :810-818 vị trí "Xuất CSV" so với hàng chip và ô tìm, sai số 1px, nên đệm chống cắt vòng phải bù bằng margin âm.
  - `e2e/organization-orders.spec.ts`: :266, :270, :303, :529-550, :600-702 (không cuộn ngang), :722-725.
  - `e2e/review-queue.spec.ts`: locator :405-409; :437 `text-danger-text`; :1190 `bg-primary`; 320px :615-627, :1117-1130, :1440-1449.
  - `e2e/event-overview.spec.ts`: :284 `font-mono`; :1106-1117 (12.9) tiêu đề 600, ô 400, tên 600.

## Tasks & Acceptance

**Execution:**
- [x] `components/ui/table.tsx`:
  - `Table` `text-label` → `text-body-sm`.
  - `TableHead`: bỏ `font-medium`, thêm `text-caption-strong`; giữ `h-10`, muted, căn trái.
  - `TableRow`: bỏ `hover:bg-muted/50`; giữ `border-b` (màu `border`) và `data-[state=selected]`.
  - `TableCaption` `text-meta` → `text-body-sm`. Docblock ghi hình `data-table`.
  -- AC `data-table`.
- [x] `E/orders-toolbar.tsx`:
  - Hàng chip: `gap-1` → `gap-2`. Đệm dọc 6px bù margin âm (`-my-1.5 py-1.5`), để vòng focus không bị `overflow-x-auto` cắt mà vị trí hàng không đổi. `scroll-padding-inline` bằng `card-padding` để chip cuộn vào tầm nhìn còn chừa chỗ cho vòng.
  - Chip tắt: `bg-muted text-foreground hover:bg-border`. Ở tối `--border` là hover-dark, nên không cần lớp `dark:` riêng.
  - Chip bật: `bg-stage font-bold text-stage-foreground dark:bg-primary dark:text-primary-foreground`.
  - Pill số: `inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-caption-strong tabular-nums`, bỏ `font-bold`, giữ `font-normal` khi `count===0 && !active`. Tắt `bg-card text-muted-foreground`. Bật `bg-stage-line text-stage-foreground dark:bg-primary-foreground dark:text-primary`.
  - "Tìm" và "Xuất CSV": bỏ `border border-border shadow-none`, giữ `h-11 px-4`.
  -- AC chip, hàng công cụ, focus.
- [x] `E/orders-tab.tsx` -- card `rounded-lg` → `rounded-xl` -- AC hàng công cụ.
- [x] `E/orders-table.tsx`:
  - Nút Mã `text-code` → `text-code-sm`, giữ `font-mono`.
  - `review-line` (bảng :38 và thẻ :129) `text-caption text-warning-text`, giữ `whitespace-normal` ở bảng.
  - `text-meta` còn lại → `text-body-sm`.
  -- AC bảng, dòng phụ, thẻ.
- [x] `O/organization-orders.tsx`:
  - Card :399 `rounded-xl`. Nút Mã `text-code-sm`, giữ `font-mono`.
  - Dòng phụ `StatusLines` (bảng và thẻ :187) `text-caption text-warning-text`, không thêm `data-slot`.
  - `text-meta` còn lại → `text-body-sm`. `<select>` giữ như code.
  -- AC bảng, dòng phụ, hàng công cụ.
- [x] `components/tickee/pagination.tsx`:
  - Range `text-body-sm`. Nhãn "Mỗi trang" `text-caption text-muted-foreground`, giữ liên kết nhãn.
  - Ô chọn bọc trong `span` `relative`: `h-10 w-[76px] cursor-pointer appearance-none rounded-sm border border-input bg-card pr-8 pl-3 text-body text-foreground tabular-nums`. Chevron `ChevronDown` `size-4 text-muted-foreground`, `aria-hidden`, `pointer-events-none`, đặt tuyệt đối bên phải.
  - `ul` `gap-2`.
  - `PageButton`: `rounded-full border`. Nút khác: `border-border bg-card text-foreground hover:bg-hover`, khi `disabled` không đổi nền lúc hover. Trang đang xem: `border-stage bg-stage font-bold text-stage-foreground dark:border-primary dark:bg-primary dark:text-primary-foreground`. Giữ `size-10`, `disabled:opacity-40`.
  -- AC chân bảng, "Mỗi trang".
- [x] `R/review-queue.tsx` -- section và hai `EmptyState` `rounded-lg` → `rounded-xl`; giờ cập nhật `text-body-sm` -- AC Cần xử lý.
- [x] `R/review-queue-list.tsx` -- nút Mã `text-code` → `text-code-sm`, giữ `font-mono`; `text-meta` → `text-body-sm` -- AC `needs-action-row`.
- [x] `_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md` -- thêm N16 vào Open items sau N15: `needs-action-row` ghi "badge warning" nhưng `reviewTypeBadge` trả `danger` cho mọi loại mục; đổi tone là đổi giá trị trả về của `lib/`, nên lượt này giữ `danger`; cần người dùng quyết -- AC Cần xử lý.
- [x] `e2e/event-orders.spec.ts`, `e2e/organization-orders.spec.ts`, `e2e/review-queue.spec.ts` -- mỗi file thêm `describe('Story 12.10 (light|dark)')` phủ các hàng Matrix của trang đó:
  - đo bằng `getComputedStyle`/`boundingBox` ở 1280, 390, 320;
  - hover trong chế độ chuột;
  - focus bằng phím Tab: so hộp phần tử với hộp khung cuộn và với phần tử bên cạnh;
  - trạng thái trống, không khớp, lỗi.
  -- Matrix.
- [x] `e2e/members.spec.ts` (`member-accounts-table`) và `e2e/admin-dead-letter.spec.ts` (`dead-letter-row`) -- mỗi file thêm một test mới cho hàng Matrix "Bảng ở bề mặt khác" -- Matrix.

**Acceptance Criteria:**
- Given ba trang, when đọc DOM, then mọi `data-slot`, `aria-*`, câu chữ, cột, chip và thứ tự Tab trong Code Map vẫn có.
- Given `git diff 7b232a80 <tree> --stat -- apps/api packages apps/web/lib`, then rỗng. `grep -nE '#[0-9a-fA-F]{3,8}\b'` trên các dòng `.tsx` thêm mới rỗng.

## Implementation Notes

- Quy trình (19/12/2026): intent_gap Triage #1/#17 sửa tại chỗ thay cho revert, Mason chọn.
- Một subagent làm theo spec (18/12/2026), rồi vá sau review (19/12/2026).
  - 9 file giao diện: `components/ui/table.tsx`, `components/tickee/pagination.tsx`, `su-kien/[eventId]/{orders-toolbar,orders-tab,orders-table,event-overview}.tsx`, `don-hang/organization-orders.tsx`, `can-xu-ly/{review-queue,review-queue-list}.tsx`. `event-overview.tsx` chỉ sửa bảng "Đơn gần đây" (Mã `code-sm`, tên Người mua `text-label`) và một comment, sau review #6, #16, #21.
  - EXPERIENCE.md thêm N16. 6 file e2e thêm test: `event-orders`, `organization-orders`, `review-queue`, `event-overview`, `members`, `admin-dead-letter`. Test cũ không đổi, trừ dòng `import type`.
  - `orders-results.tsx`, `order-sheet.tsx` và các file chỉ kiểm không đổi (Quyết định 1).
- Lệch so với chữ của Tasks:
  - Bốn ô công cụ viết `h-control-height-toolbar!`, không giữ `h-11`. Trước 12.10 chúng cao 48: `Input` và `Button` mang `h-control-height`, tailwind-merge không gộp được với `h-11`, và trong CSS đã build lớp 48 đứng sau. Nay đúng 44 như AC. Chỗ khác còn lỗi này đã ghi vào `deferred-work.md` (12.12, 12.14).
  - Chip có `onFocus` → `scrollIntoView` khi focus bằng bàn phím (Quyết định 2).
  - `PageButton` là `h-10 min-w-10 px-1` thay `size-10`: số 1–3 chữ số vẫn tròn 40×40, "1.000" nở thành pill (review #14).
  - `TableRow` bỏ `transition-colors` (review #12).
- Kiểm cuối (19/12/2026, sau khi vá):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 882/882; build qua.
  - `pnpm test:e2e` 2472 passed, 32 skipped, 0 failed, không test đỏ rồi xanh. Test có "Story 12.10" trong tên: 46 mỗi project.
  - Scope guard (`7b232a80..a21a2aef`, `apps/api packages apps/web/lib`) rỗng; grep hex trong `.tsx` thêm mới rỗng.
- Kiểm thủ công chưa làm: xem Đơn hàng BTC, tab Đơn và Cần xử lý ở sáng và tối, 390px và 1280px, đối chiếu `key-btc-orders.html` khung 1–5. Đang ở `main` nên bước 5 không ghi mục hoãn; Mason kiểm khi duyệt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Vòng 1 (18/12/2026). Diff `7b232a80..910ce1cb`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Blind | Code lệch spec mà không ghi: `h-11!`, `onFocus` → `scrollIntoView`, công cụ thật sự đổi 48 → 44 | medium | Phần `onFocus` (`orders-toolbar.tsx:84-88`) là hành vi chạy, vượt Approach "chỉ bằng JSX, `className`" trong khối frozen. Phần `h-11!` và 48 → 44 đúng AC (44); ghi vào Implementation Notes, không phải lỗi | intent_gap → sửa tại chỗ, giữ code (Quyết định 2; gộp #17) |
| 2 | Blind | Lỗi `h-11` thua `h-control-height` còn ở nơi khác | low | `tai-khoan-nhan-tien/account-filters.tsx:114`, `components/tickee/manual-lookup.tsx:115` vẫn 48px. Có từ trước 12.10, ngoài bề mặt của story | defer (12.12, 12.14) |
| 3 | Blind | `h-11!` viết số cứng thay token | low | `--spacing-control-height-toolbar: 44px` có sẵn; token đổi thì bốn ô bị bỏ lại | patch: `h-control-height-toolbar!` |
| 4 | Blind | Docblock `ui/table.tsx` ghi "chỉ nút trong hàng là chỗ bấm", sai với `needs-action-row` | low | `review-queue-list.tsx:53-62` bấm cả hàng (AC giữ như code) | patch: sửa câu |
| 5 | Blind | Kiểm hover hàng ở Đơn, Đơn hàng BTC, Thành viên không đo `TableRow` | low | Ba chỗ gọi tự đặt `hover:bg-transparent` (`orders-table.tsx:66`, `organization-orders.tsx:115`, `member-accounts.tsx:197`); test Thành viên ghi trong tên là có kiểm | patch: bỏ phần hover khỏi test Thành viên |
| 6 | Blind | Comment `TABLE_HEAD` ở `event-overview.tsx:267` còn ghi "ghi đè `font-medium`" | low | `TableHead` không còn `font-medium` | patch: sửa comment |
| 7 | Blind | Tên Người mua bảng Cần xử lý 400, danh sách dưới `md` và bảng Đơn 600 | low | Ô không có lớp riêng nên theo `text-body-sm` mới; cùng trang hai cỡ màn hai nét | patch (gộp #16): `text-label` cho tên |
| 8 | Blind | Matrix ghi dòng phụ "dưới badge" ở thẻ, code để ở cột trái | false | AC chỉ dùng cụm đó để chỉ dòng nào; cấu trúc giữ như code (Always), chỉ đổi chữ và màu | reject |
| 9 | Blind | `onFocus` không có test cho chiều lùi (Shift+Tab) | low | Verification Gap đo: bỏ `onFocus` thì test chip đỏ 4/4, nên chiều tới đã được phủ; chiều lùi, mép trái chưa | patch: thêm Shift+Tab |
| 10 | Blind | Helper test lặp giữa các spec; `LOOK` của Đơn hàng BTC thiếu màu số trên chip bật | low | Chỉ tác động người sửa test; `FilterChips` dùng chung đã kiểm đủ ở tab Đơn; sửa cần file helper mới | reject |
| 11 | Blind | `PageButton` chép tay hình `button-secondary` | low | Dùng `buttonVariants` kéo theo cỡ và chữ của `Button`, không còn là sửa trực tiếp | reject |
| 12 | Blind | `TableRow` còn `transition-colors`; `TableFooter` còn `bg-muted/50` | low | Không còn màu hover để chuyển; chuyển tiếp làm test hover đọc sớm (#19). `TableFooter` không chỗ nào gọi | patch: bỏ `transition-colors` của `TableRow` |
| 13 | Blind | Hàng Matrix "Bảng ở bề mặt khác" chưa kiểm bảng "Đơn gần đây" | low | `event-overview.spec.ts` chỉ kiểm tiêu đề `ticket-types-table` (có lớp riêng); tiêu đề "Đơn gần đây" đổi 14/500 → 12/600 không test nào thấy | patch: test mới |
| 14 | Edge | Số trang từ "1.000" tràn nút tròn 40 | low | `size-10` cố định; "1.000" ở `label` ≈ 38px trong lòng 38px; xảy ra khi danh sách ≥ 9.991 Đơn ở 10 dòng/trang | patch: `h-10 min-w-10` + đệm ngang |
| 15 | Edge | Nhãn "chưa ghép Đơn" ở ô Mã từ 600 về 400 | false | Matrix: ô `body-sm` 400; nhãn không phải mã hay tên người, 400 là kết quả đúng | reject |
| 16 | Edge | Tên Người mua bảng "Đơn gần đây" 400, tab Đơn 600 | low | `event-overview.tsx:97` không có lớp riêng | patch (gộp #7) |
| 17 | Edge | `onFocus` thêm hành vi cuộn, ngoài "chỉ `className`" | medium | Như #1 | intent_gap → sửa tại chỗ, giữ code (Quyết định 2; gộp #1) |
| 18 | Edge | Bốn ô công cụ 48 → 44 mà Task ghi "giữ `h-11`" | false | AC và Matrix đòi 44; trước đây 48 là lỗi `cn()`. Ghi vào Implementation Notes | reject |
| 19 | Verification | Kiểm "hàng không nền khi hover" vẫn xanh khi nền hover quay lại | low | Gap đã kiểm: `toHaveCSS` đọc ngay khi chuyển tiếp mới bắt đầu, 29/30 lần xanh với lỗi giả | patch (gộp #20): `reducedMotion: 'reduce'` |
| 20 | Verification | Kiểm chip bật và nút trang tắt "giữ màu khi hover" không bắt được lỗi | low | Gap đã kiểm: 19/20 xanh với lỗi giả; với `reducedMotion` thì đỏ 4/4 | patch (gộp #19) |
| 21 | Verification | Mã Đơn ở "Đơn gần đây" còn `text-code` 15px | low | Gap đã kiểm. AC 12.10 xếp Tổng quan Sự kiện vào bảng `data-table` (Mã `code-sm`); một lớp ở `event-overview.tsx:96` | patch |

## Design Notes

**Đệm chống cắt vòng focus ở hàng chip:** `overflow-x: auto` buộc `overflow-y` cũng cắt, nên vòng (ra ngoài 6px) của chip bị cắt trên và dưới. Theo validation-report L317-321, chừa 6px:
- `py-1.5` thêm chỗ; `-my-1.5` trả lại để hàng không đổi vị trí (test :810-818).
- Chiều ngang đã có `px-card-padding` (20px). Khi focus một chip đang khuất, trình duyệt cuộn mép chip tới mép khung; `scroll-padding-inline` giữ chip cách mép khung đủ để vòng còn nguyên.

**Nút trang đang xem "không viền riêng":** viền cùng màu nền (như mock `.pg` đang chọn) để nút vẫn đúng 40×40, không nhảy cỡ khi đổi trang.

**Lệch mock, theo spine:** range là `body-sm` (mock `caption`); nút trang 40 (mock 38); bảng giữ padding ô của code (`p-2`), spine không nêu.

**`ui/table.tsx` đổi ở mọi bề mặt:** ô thành 400. Chỗ gọi nào cần chữ đậm thì đã đặt lớp riêng (`text-label` ở tên Người mua, `font-semibold` ở Hạng vé). Màn Quản trị và Thành viên còn lại sẽ được soát ở 12.12–12.13.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: exit 0
- `pnpm lint:deps` -- expected: exit 0
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm --filter @tickee/web exec playwright test e2e/event-orders.spec.ts e2e/organization-orders.spec.ts e2e/review-queue.spec.ts e2e/event-overview.spec.ts` e2e/members.spec.ts e2e/admin-dead-letter.spec.ts -- expected: xanh cả hai project
- `pnpm test:e2e` -- expected: xanh, không test đỏ rồi xanh
- `git diff 7b232a80 <tree> --stat -- apps/api packages apps/web/lib` -- expected: rỗng

**Manual checks (if no CLI):**
- Xem Đơn hàng BTC, tab Đơn và Cần xử lý ở sáng và tối, 390px và 1280px; đối chiếu `key-btc-orders.html` khung 1–5.
