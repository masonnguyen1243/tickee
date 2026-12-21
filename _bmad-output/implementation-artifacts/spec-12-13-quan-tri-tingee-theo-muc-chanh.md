---
title: 'Story 12.13: Quản trị Tingee theo Mực & Chanh'
type: 'feature'
created: '2026-12-20'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '71b72078217205e471d0ae121bb15b4f17e15df7'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Khu Quản trị Tingee (`/admin`, `/admin/bao-cao/{eventId}`) vẫn mang hình cũ, lệch với Dashboard đã đổi ở 12.8–12.12:
- `SiteHeader` thường nằm trong cột `max-w-6xl`, không có topbar mực;
- thẻ bảng, khung rỗng, khối tải và thẻ của trang chi tiết bo 20;
- còn alias `text-meta`;
- link "Trang công khai" và tên Sự kiện trong bảng Sự kiện của BTC chưa theo `text-link`.

Tab gạch chân, `radio-filter`, bảng, nút chanh trong hộp xác nhận và dòng đếm của ô "Lý do" đã đổi ở 12.2, 12.3, 12.10 qua component dùng chung.

**Approach:** Chỉ đổi JSX và `className`, theo spine và mock `key-admin.html`:
- dựng topbar mực tràn ngang, dùng lại đúng thanh của Dashboard (12.8); nội dung thanh thẳng cột 1152;
- thẻ, khung rỗng, khối tải bo 24;
- `text-meta` → `text-body-sm`;
- hai link đổi sang kiểu `text-link`.

Story kiểm lại các phần đã đổi ở story trước bằng test mới. Câu chữ, hành vi, `data-slot`, `aria-*` giữ như code.

## Boundaries & Constraints

**Always:**
- **Phạm vi sửa:** chỉ JSX và `className` trong `apps/web/app/**`, `apps/web/components/**`. Được thêm một component thuần hiển thị cho thanh mực.
- **Giữ như code:** `data-slot`, `data-*`, role, `aria-*`, tên truy cập, câu chữ, thứ tự, handler, focus ban đầu của hộp thoại.
- **Màu:** chỉ dùng token, không hex trong `className`.
- **Component dùng chung đổi thì mọi chỗ gọi đổi theo:** thanh mực tách ra dùng chung cho `dashboard-shell.tsx` (`dashboard-header-bar`) và layout `(admin)`. Topbar Dashboard phải giữ đúng style tính toán như trước.
- **Test:**
  - Không sửa test cũ, chỉ trừ dòng `import`.
  - Test mới đặt trong `describe('Story 12.13 (light|dark)')`, đo bằng style tính toán ở cả sáng lẫn tối.
  - Test ≥ `md` tự gọi `setViewportSize`.
  - Test hover chạy trong `test.use({ isMobile: false, hasTouch: false })` cùng `emulateMedia({ reducedMotion: 'reduce' })`.

**Never:**
- **Vùng cấm:** `apps/api`, `packages/`, `apps/web/lib/`, DB, route, hook, state, fetch, phân quyền, `globals.css`.
- **Topbar không dính đỉnh:** code hiện không dính, AC không đòi. Không thêm `scroll-padding-top` hay link "Bỏ qua đến nội dung" cho Quản trị.
- **Không thêm** sidebar, `bottom-tab-bar`, mục điều hướng hay nhãn "Quản trị Tingee" vào topbar.
- **Component `ui/` và component dùng chung không đổi:** `ui/tabs.tsx`, `ui/table.tsx`, `ui/textarea.tsx`, `ui/button.tsx`, `confirm-dialog.tsx`, `empty-state.tsx`, `status-badge.tsx`, `page-heading.tsx`, `site-header.tsx`, `account-menu.tsx`, `theme-toggle.tsx`. Không đặt nền lên `SiteHeader compact` (bàn giao của 12.4).
- **Bộ lọc nhóm báo cáo giữ ngoài thẻ bảng, như code:** `FilterPicker` nằm trên thẻ, không chuyển vào trong. Xem Design Notes.
- **Khung chặn của `admin-gate.tsx`** (mạng không được phép, không quyền) giữ `EmptyState` không thẻ như code.
- **Không đổi `ConfirmDialog` sang `AlertDialog`.**
- **E7-6, E7-7** ("trước story đầu tiên chạm lại các file này") không kích hoạt: thay đổi thuần giao diện của Epic 12 không tính là "chạm lại" (Mason quyết 16/12, ghi ở `note` của E7-6).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Topbar sáng | `/admin`, 1280, sáng | Xem chú thích (1) dưới bảng | — |
| Topbar tối, hẹp | `/admin` tối 1280; sáng 390 | Tối: nền ink tối, viền dưới 1px ink-border. 390: lề thanh và lề nội dung đều 16, nội dung thanh thẳng mép nội dung trang | — |
| Tab | `/admin`, ba tab | `TabsList` "Mục quản trị" gạch chân (12.3): tab chọn chữ 700, vạch mực ở sáng, chanh ở tối | — |
| Bảng | Tạm ngừng bán, Dead-letter, Báo cáo có dữ liệu | Thẻ bảng nền surface, bo 24, hairline. "Mở lại", "Requeue" `primary` sm chanh (cả tối). Badge warning "Chờ xử lý", neutral "Đã xử lý", danger "Bị khóa" như code. "Xem chi tiết" là `text-link` | — |
| Rỗng | Báo cáo rỗng ở "Chờ xử lý" và "Tất cả"; Dead-letter rỗng; Tạm ngừng bán rỗng | `empty-state` trong thẻ bo 24: ô sunken 84, icon như code (`Flag`, `CircleCheck`), câu như code, không nút | — |
| Đang tải, lỗi | giữ response; api 5xx | Khối tải bo 24 nền sunken | Lỗi: `StatusBanner` + "Thử lại" như code |
| Chi tiết | `/admin/bao-cao/{eventId}` | Xem chú thích (2) dưới bảng | Không tìm thấy: `EmptyState` trong thẻ bo 24, "Về danh sách báo cáo" `primary` sm. Lỗi: banner như code |
| BTC bị khóa | BTC bị khóa, có Sự kiện | "Bị khóa" danger, "Khóa lúc …" `body-sm` tabular. Bảng Sự kiện của BTC theo `data-table`, tên Sự kiện là `text-link` | Lỗi bảng: banner như code |
| Hộp xác nhận | "Mở lại", "Requeue", "Mở khóa", "Đánh dấu đã xử lý" | `ConfirmDialog` trên scrim, footer xếp dọc, nút xác nhận `primary` chanh rộng hết, nút hủy `secondary` | Lỗi của lần thử trong hộp như code |
| Khóa | hộp "Khóa Sự kiện hoặc BTC?" | Xem chú thích (3) dưới bảng | Lỗi lý do: dòng `FieldError` riêng |
| Hủy Sự kiện | hộp "Hủy Sự kiện?" | Focus đầu ở Textarea. Textarea và dòng gợi ý như hộp Khóa. "Hủy Sự kiện" `destructive`, `opacity .4` tới khi lý do hợp lệ và số liệu xem trước đã tải | Lỗi xem trước: banner + "Thử lại" như code |

Chú thích bảng:
1. **Topbar sáng:**
   - `admin-header-bar` mang `data-surface="ink"`, nền ink, bắt đầu từ x = 0, rộng bằng viewport.
   - Phần `header` cao 60, viền dưới 1px trong suốt.
   - Mép trái wordmark thẳng mép trái eyebrow page-heading; mép phải nút đổi giao diện thẳng mép phải cột nội dung (cột 1152 trừ lề 32).
   - Icon logo chanh. Menu tài khoản `ghost` sm. Nút đổi giao diện tròn 40, viền 1px ink-border.
   - Không sidebar, không `bottom-tab-bar`. Eyebrow "Quản trị Tingee" nằm ở page-heading, không ở thanh.
   - Từ đáy thanh tới eyebrow 32px như mock.
2. **Chi tiết:**
   - "Quay lại" là `text-link` có mũi tên.
   - Thẻ "Xử lý báo cáo" bo 24, gồm badge, dòng `event-report-open-count` `body-sm` muted tabular, "Đánh dấu đã xử lý" `secondary`, "Khóa" và "Hủy Sự kiện" `destructive`.
   - Hai thẻ "Sự kiện", "BTC": nền surface, hairline, bo 24, padding 20, tiêu đề 18; `dt` 14 muted cách `dd` 16 đúng 4px; các cặp cách 10.
   - Link "Trang công khai" là `text-link`, giữ `target="_blank"` và "(mở tab mới)".
   - "Mở khóa Sự kiện", "Mở khóa BTC" `secondary`.
   - Thẻ "Báo cáo (n)" và "Nhật ký khóa" bo 24.
3. **Khóa:**
   - `lock-target` theo `radio-filter`; đối tượng đang bị khóa tắt kèm "Đang bị khóa".
   - Textarea `moderation-reason` padding 11×14.
   - `moderation-reason-hint` caption muted tabular, không đổi màu khi thiếu hay vượt.
   - "Khóa" `destructive`, `opacity .4` tới khi lý do hợp lệ.

</frozen-after-approval>

## Code Map

Gốc `apps/web/`. `A` = `app/(admin)/admin`, `D` = `A/bao-cao/[eventId]`.

**Layout và topbar:**
- `app/(admin)/layout.tsx:9-18`: `<div className="scrollbar-balance"><div className="mx-auto w-full max-w-6xl px-gutter-mobile md:px-8"><SiteHeader /><main className="pb-section">`.
- `components/tickee/dashboard-shell.tsx:74-92` `DashboardHeaderBar` (hàm nội bộ): `data-slot="dashboard-header-bar" data-surface="ink"`, lớp `sticky top-0 z-30 border-b border-transparent bg-stage px-gutter-mobile text-foreground md:px-6 dark:border-stage-line [&_[data-slot=logo-mark]]:text-ink-accent [&_header]:min-h-15 [&_header]:py-2.5`, con `<SiteHeader compact />`. Comment :74-82 giải thích cao `calc(var(--spacing) * 15 + 1px)`.
- `globals.css:767-769` `scroll-padding-top` gắn với `[data-slot='dashboard-header-bar']`: giữ, không chạm.
- `globals.css:967-969` `scrollbar-balance` (`padding-left: calc(100vw - 100%)`).
- `components/tickee/site-header.tsx:12-27` `SiteHeader compact`: không đổi.
- Mock `key-admin.html:100-108`: `.tb` cao 60, `.tb-in` và `.col` cùng `max-width: 1152px; padding: 0 32px`; `.col` padding trên 32.
- Trang có `pt-2` ở `A/admin-console.tsx:246`, `D/event-report-detail.tsx:367`, :382.

**`/admin`:**
- `A/admin-console.tsx`: `EmptyState` :182 và :217 `rounded-lg bg-card px-card-padding shadow-card`. `PageHeading` :247, `TabsList` :249: đã đúng, chỉ kiểm.
- `A/admin-gate.tsx:32` `AdminLoading` `h-40 animate-pulse rounded-lg bg-muted`. `EmptyState` chặn :57, :66 không thẻ: giữ.
- `A/event-reports.tsx`:
  - thẻ bảng :43 và `EmptyState` :160 `rounded-lg`;
  - `FilterPicker` :119-136 (`fieldset data-slot="event-report-filter"`, `radio-filter`, `min-h-11`) đứng trước `body` trong `data-slot="event-reports"` :183;
  - "Xem chi tiết" :94 `Button asChild variant="link" size="sm"`;
  - badge :68, :91.
- `A/dead-letter-jobs.tsx`: thẻ :44 `rounded-lg`; `text-meta` :40, :69, :71, :86, :100. "Requeue" :90-92 đã `primary`.
- `A/suspended-payment-services.tsx`: thẻ :28 `rounded-lg`. "Mở lại" :55-57 đã `primary`.

**Chi tiết báo cáo:**
- `D/event-report-detail.tsx`:
  - `Row` :71-79: `dt` :74 `text-meta`, `dd` :75 `text-body wrap-break-word`, cột `gap-1`.
  - `LockInfo` :86 `text-meta tabular-nums`.
  - `Card` :103-113 `… rounded-lg bg-card p-card-padding shadow-card`, tiêu đề `text-title`.
  - `BackLink` :181-192: `Button asChild variant="link" size="sm"` + `ArrowLeft`, đã đúng.
  - Không tìm thấy :334-345: `EmptyState` :338 `rounded-lg`, nút :340 đã `primary sm`.
  - Thẻ "Xử lý báo cáo" :386-390 `rounded-lg`; `text-meta` :392, :394, :420.
  - Link công khai :444-452 `break-all text-brand-text underline-offset-4 hover:underline`.
- `D/organization-events.tsx:66-71` link tên `text-brand-text underline-offset-4 hover:underline`. Bảng :53, tiêu đề :112 `text-label`, CSV :130 `secondary`: chỉ kiểm.
- `D/moderation-dialogs.tsx`: đã đúng từ 12.2, 12.3, chỉ kiểm:
  - `ReasonField` :81-101 (`rows={4}`, hint :98 `text-caption`);
  - `lock-target` :155 `radio-filter`;
  - `confirmVariant="primary-on-light"` :208, :238 (ánh xạ sang `primary` trong `confirm-dialog.tsx:107`).

**Mẫu `text-link`:** `ui/button.tsx:48` `link: 'text-brand-text text-label underline underline-offset-3'`; DESIGN.md:608.

**Test:**
- Spec có sẵn và mock dùng lại: `e2e/admin-mock.ts` (`mockAdminApi` :314, `SUSPENDED_KEY`, `DEAD_LETTERS_KEY`, `EVENT_REPORTS_KEY`, `eventReportKey`, `organizationEventsKey`, `eventCancelPreviewKey`).
- `e2e/admin-payment-service.spec.ts`, `e2e/admin-dead-letter.spec.ts` (khối 12.10 :252), `e2e/admin-moderation.spec.ts` (ghi chú 12.3 :353, :444), `e2e/admin-event-cancel.spec.ts`.
- Topbar Dashboard: `e2e/dashboard-shell.spec.ts:875` `headerBar`, :1087, :1326. Không spec nào ngoài `admin-*` mở `/admin`. Không test cũ nào đo bo 20 hay header của Quản trị.

## Tasks & Acceptance

**Execution:**
- [x] `components/tickee/ink-topbar.tsx` (mới), `components/tickee/dashboard-shell.tsx`: tách lớp của `DashboardHeaderBar` thành component `InkTopbar` nhận `slot`, `className`, `children`. Component giữ `data-surface="ink"` cùng lớp nền, viền, màu logo, chiều cao `header`. Dashboard truyền `slot="dashboard-header-bar"` cùng `sticky top-0 z-30 px-gutter-mobile md:px-6`. Comment chiều cao chuyển theo. Thuộc AC "Story nào trong 12.8 và 12.13 làm trước thì dựng, story sau dùng lại".
- [x] `app/(admin)/layout.tsx`: theo đoạn mẫu ở Design Notes:
  - `InkTopbar slot="admin-header-bar"` nằm ngoài cột, bên trong là `scrollbar-balance` → cột `mx-auto w-full max-w-6xl px-gutter-mobile md:px-8` → `SiteHeader compact`;
  - nội dung giữ cột cũ, `main` thêm `pt-6`.
  - Sửa comment của layout. Thuộc AC topbar sáng, tối, hẹp.
- [x] `A/admin-console.tsx`, `A/admin-gate.tsx`, `A/event-reports.tsx`, `A/dead-letter-jobs.tsx`, `A/suspended-payment-services.tsx`:
  - thẻ bảng, `EmptyState` trong thẻ, khối tải: `rounded-lg` → `rounded-xl`;
  - `text-meta` → `text-body-sm`.
  - Thuộc AC bảng, rỗng, đang tải.
- [x] `D/event-report-detail.tsx`:
  - `Card`, thẻ "Xử lý báo cáo", `EmptyState` không tìm thấy: `rounded-xl`;
  - `text-meta` → `text-body-sm`;
  - link công khai → `break-all text-label text-brand-text underline underline-offset-3`.
  - Thuộc AC chi tiết.
- [x] `D/organization-events.tsx`: link tên → `text-label text-brand-text underline underline-offset-3`. Thuộc AC BTC bị khóa.
- [x] Test `describe('Story 12.13 (light|dark)')` phủ mọi hàng Matrix:
  - `admin-payment-service.spec.ts`: topbar (sáng, tối 1280; sáng 390, thẳng cột), tab, thẻ bảng, rỗng, khối tải, "Mở lại" và hộp "Mở lại".
  - `admin-dead-letter.spec.ts`: thẻ bảng, rỗng, "Requeue" và hộp.
  - `admin-moderation.spec.ts`: Báo cáo (bảng, badge, "Xem chi tiết", rỗng hai bộ lọc), chi tiết (chú thích 2), không tìm thấy, hộp "Đánh dấu đã xử lý", "Mở khóa", "Khóa" (chú thích 3).
  - `admin-event-cancel.spec.ts`: hộp "Hủy Sự kiện?", bảng Sự kiện của BTC bị khóa.
  - `dashboard-shell.spec.ts`: topbar Dashboard sau khi tách vẫn `sticky`, cao 61, `px` 16 rồi 24 từ `md`, `data-surface="ink"`.

**Acceptance Criteria:**
- Given các trang trong Code Map, when đọc DOM, then mọi `data-slot`, `data-*`, `aria-*`, câu chữ và thứ tự vẫn có.
- Given scope guard `git diff 71b72078 <tree> --stat -- apps/api packages apps/web/lib apps/web/app/globals.css`, then kết quả rỗng.
- Given grep `#[0-9a-fA-F]{3,8}` trên các dòng `.tsx` thêm mới, then kết quả rỗng.
- Given grep `text-meta|text-headline|text-amount|rounded-lg` trong `app/(admin)`, then kết quả rỗng.

## Implementation Notes

- Mã nguồn đúng Code Map, chỉ đổi JSX và `className`, thêm `components/tickee/ink-topbar.tsx` (thuần hiển thị). `InkTopbar` giữ nguyên bộ lớp cũ của `DashboardHeaderBar`, chỉ đổi thứ tự trong chuỗi, nên style tính toán của topbar Dashboard không đổi (test Story 12.8 và 12.13 của `dashboard-shell` qua).
- Comment ở `globals.css` (khoảng dòng 760, quy tắc `scroll-padding-top` của `dashboard-header-bar`) vẫn nói lớp chiều cao nằm ở `dashboard-shell.tsx`; nay ở `ink-topbar.tsx`. Không sửa vì `globals.css` thuộc vùng cấm.
- Test: `describe('Story 12.13 (light|dark)')` thêm vào 5 spec (`admin-payment-service`, `admin-dead-letter`, `admin-moderation`, `admin-event-cancel`, `dashboard-shell`). Test cũ không sửa, chỉ đổi dòng `import` ở `admin-payment-service`, `admin-moderation`, `admin-event-cancel`. Màu viền Textarea không kiểm: hộp mở với focus trong ô nên viền là `ring`.
- Ca thanh cuộn cổ điển của `scrollbar-balance` đo ở Chromium: test tự mở Chromium bỏ `--hide-scrollbars` (`launchOptions` không đặt được trong `describe` vì buộc worker mới), ngữ cảnh desktop không cảm ứng, chèn `::-webkit-scrollbar{width:15px}`; thanh mực từ x=0 rộng bằng `clientWidth`, wordmark thẳng eyebrow, nút giao diện thẳng mép phải `main`. WebKit bỏ qua.
- Vá sau review (#7, #15): `main` mang trọn 32px (`pt-8`), bỏ `pt-2` ở `A/admin-console.tsx` và hai khung của `D/event-report-detail.tsx`; khung chặn của `useAdminGate` và fallback `AdminLoading` nay cũng cách thanh 32, không nhảy khi tải xong. Khác Tasks và Design Notes (ghi `pt-6` + `pt-2`).
- Kiểm lượt đầu của subagent (20/12/2026, trước review):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 882/882; build qua.
  - `pnpm test:e2e`: 2754 passed, 32 skipped, 10 failed, chạy 30,7 phút (gấp đôi bình thường; các test hỏng treo 2 tới 15 phút, `page.goto` hết giờ, `frame was detached`). Mười test hỏng đều ở `android-chromium`, thuộc `checkin-invite`, `checkin-lookup`, `dashboard-shell` (5xx nền, 320px, Story 12.2), `public-event-revalidate`. Chạy lại bốn spec đó cùng `admin-moderation`: 369 passed, 1 failed mới (Story 12.8 ô logo switcher `33.99994` ≠ 34 trên WebKit, lệch dưới pixel). Lặp test đó 6 lần × 2 theme: 12/12 qua. Coi là test chập chờn, không do thay đổi này.
  - Scope guard (`71b72078..f0592053`, `apps/api packages apps/web/lib apps/web/app/globals.css`) rỗng; grep hex trong `.tsx` thêm mới rỗng; grep `text-meta|text-headline|text-amount|rounded-lg` trong `app/(admin)` rỗng.
- Vá sau review vòng 1 (20/12/2026, Triage #1, #2, #4, #5, #7/#15, #8, #10, #11): ngoài `pt-8`, chỉ thêm test (thanh cuộn cổ điển ở Chromium, vòng focus `focus-on-ink` trên thanh, icon và `truncate` của menu tài khoản, 768 và 320 email dài, màn chặn mạng không được phép cách thanh 32 và không thẻ, focus đầu ở radio `lock-target`, `aria-describedby` của "Hủy Sự kiện", Textarea hộp Hủy đo đủ như hộp Khóa và cao ≥ 112) và làm tròn hộp đo trong mọi test 12.13. Hoãn sang 12.14: #6/#16 "Đăng nhập" `secondary` trên thanh mực, #13 comment `globals.css`, #17 dải hở khi Radix khóa cuộn.
- Test chập chờn của lượt đầu ghi vào `deferred-work.md` (`story: E2-8`): một mục mới cho 9 ca `android-chromium`, dòng "Gặp lại" ở mục `public-event-revalidate.spec.ts:15` và mục ô logo switcher `dashboard-shell.spec.ts:1224`.
- Kiểm cuối sau vá (20/12/2026, cây `71d1096c`):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 882/882; build qua.
  - `pnpm test:e2e`: 2782 passed, 34 skipped (thêm 2 ca thanh cuộn cổ điển bỏ qua trên WebKit), 0 failed, 13,1 phút.
  - Scope guard (`71b72078..71d1096c`, `apps/api packages apps/web/lib apps/web/app/globals.css`) rỗng; grep hex trong `.tsx` thêm mới rỗng; grep `text-meta|text-headline|text-amount|rounded-lg` trong `app/(admin)` rỗng. Test cũ chỉ đổi dòng `import`.
- Kiểm thủ công chưa làm: `/admin` (ba tab, có dữ liệu và rỗng) và `/admin/bao-cao/{eventId}` (hộp Khóa, Hủy) ở sáng và tối, 390px và 1280px, đối chiếu `key-admin.html`. Đang ở `main`, chưa commit; Mason kiểm khi duyệt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Vòng 1 (20/12/2026). Diff `71b72078..d4ec6f4a`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Verification | Không test nào đo ca thanh cuộn cổ điển, là ca mà cấu trúc thanh ngoài `scrollbar-balance` dựng ra để giải. Implementation Notes ghi "không đo được", nhưng Chromium bỏ `--hide-scrollbars` cộng `::-webkit-scrollbar{width:15px}` thì đo được | low | Gap đã kiểm: mọi phép đo hiện có chạy với thanh cuộn rộng 0, nên chuyển thanh vào trong `scrollbar-balance` hoặc bỏ `scrollbar-balance` bên trong thanh vẫn qua | patch |
| 2 | Blind | Kiểm "màu lọt" trên thanh không đọc `outline-color`, chưa Tab tới phần tử nào; bản tối chỉ cấm ô-liu, màu không bao giờ có ở tối | low | `admin-payment-service.spec.ts:391-401`. Vòng focus đúng nhờ `data-surface="ink"` của `InkTopbar`, nhưng không test nào giữ nó ở thanh Quản trị | patch |
| 3 | Blind | Cột lỗi của Matrix không có test 12.13 | false | Test cũ phủ đủ cột lỗi "như code": `admin-moderation.spec.ts:229` (danh sách), :566 (chi tiết), :481 (lỗi trong hộp Khóa); `admin-event-cancel.spec.ts:305` (bảng Sự kiện của BTC), :345 (xem trước), :379; `admin-payment-service.spec.ts:229`; `admin-dead-letter.spec.ts:214`. `StatusBanner` không đổi trong diff | reject |
| 4 | Blind | Hai hành vi "như code" của AC 12.13 chưa test nào giữ: focus đầu ở radio `lock-target` khi mở hộp Khóa; `aria-describedby` của "Hủy Sự kiện" trỏ dòng gợi ý | low | `toBeFocused` ở `admin-moderation.spec.ts` chỉ đo tiêu đề (:318, :403); `admin-event-cancel.spec.ts` không có `aria-describedby`. Đây là dòng AC của 12.13 | patch |
| 5 | Blind | Topbar chưa đo icon `CircleUserRound` và `truncate` của email, chưa đo 320 không cuộn ngang, chưa đo 768 (lề đổi 16 → 32) | low | Test chỉ đo ở 390 và 1280 (`admin-payment-service.spec.ts:332`, :406) | patch |
| 6 | Blind | Khách hay phiên hết hạn: "Đăng nhập" `secondary` (nền surface) hiện trên thanh mực, trái ghi chú `ui/button.tsx:36` "Không đặt trên mực" | low | `account-menu.tsx:72-77`. Chỉ lóe khi `/me` trả 401 trước lúc `useAdminGate` chuyển sang đăng nhập, hoặc khi `/me` lỗi. Topbar Dashboard (12.8) có cùng ca. Sửa phải chạm `account-menu.tsx` hay `site-header.tsx` (Never của spec) | reject; defer story 12.14 (gộp #16) |
| 7 | Blind | 32px từ thanh tới nội dung chia đôi giữa `main pt-6` và `pt-2` của ba trang; màn return sớm của `useAdminGate` (đang tải, mạng không được phép, không quyền) chỉ cách thanh 24, nội dung nhảy 8px khi tải xong | low | `admin-console.tsx:169`, `event-report-detail.tsx:326` `if (gate) return gate;` trả về trước lớp `pt-2` (:246, :367, :382) | patch (gộp #15) |
| 8 | Blind | Never "khung chặn của `admin-gate.tsx` giữ không thẻ" không có test, cũng chưa đo thanh ở các màn đó | low | Không test 12.13 nào mở màn mạng không được phép hay không quyền | patch |
| 9 | Blind | Chỉ đo kiểu `data-table` ở hai bảng | false | Mọi bảng Quản trị dùng `ui/table.tsx`, diff không đổi; kiểu bảng đã đo ở 12.10 (`admin-dead-letter.spec.ts:252`) và khối 12.13 của bảng Sự kiện của BTC. Diff không chạm ô nào của các bảng còn lại | reject |
| 10 | Blind | Helper test (`LOOK_1213`, `SCRIM_1213`, `hairline1213`, `box1213`) chép ở bốn spec; bản ở `admin-event-cancel.spec.ts:480` yếu hơn bản ở `admin-moderation.spec.ts` (thiếu padding dưới, phải, bo 12, độ đậm gợi ý); chưa đo cao Textarea | low | Phần chép: chỉ người sửa test gặp, sửa cần file helper mới (như 12.10 #10, 12.12 #18). Phần yếu hơn: sửa trực tiếp bằng vài assertion | patch phần đo Textarea; reject phần tách helper |
| 11 | Blind | So vị trí pixel bằng `toBe` chính xác, dễ đỏ vì lệch dưới pixel trên WebKit | low | Lượt chạy này đã gặp `33.99994` ≠ 34 (`deferred-work.md`, mục `dashboard-shell.spec.ts:1224`). Sửa trực tiếp bằng `Math.round` | patch |
| 12 | Blind | Chuỗi lớp `text-link` chép tay ở `event-report-detail.tsx:448` và `organization-events.tsx:68` | low | Chỉ lệch khi đổi biến thể `link`; sửa phải thêm export dùng chung (như 12.12 #20) | reject |
| 13 | Blind | Comment `globals.css` lỗi thời (danh sách khối mực ~:204 thiếu `admin-header-bar`; ~:760 ghi lớp chiều cao ở `dashboard-shell.tsx`); `epics.md` AC 12.13 còn ghi bộ lọc "trong card" | low | `globals.css` nằm trong Never của spec. Phần `epics.md`: lệch có chủ đích đã ghi ở Design Notes; lần đối chiếu sau retro gom về `epics.md` | defer story 12.14 (phần comment); reject phần `epics.md` |
| 14 | Blind | Prop `slot` của `InkTopbar` là `string`, gõ sai tên thì `scroll-padding-top` lặng lẽ mất | low | Hai chỗ gọi; test `dashboard-shell` và `admin-payment-service` tìm thanh theo đúng slot nên gõ sai thì test đỏ | reject |
| 15 | Edge | Fallback `AdminLoading` và màn chặn của `useAdminGate` không có `pt-2` của trang, nên cách thanh 24 rồi nhảy 8px | low | Như #7 | patch (gộp #7) |
| 16 | Edge | Khách hay `/me` lỗi: "Đăng nhập" `secondary` trắng trên thanh mực | low | Như #6 | reject; defer story 12.14 (gộp #6) |
| 17 | Edge | Radix khóa cuộn (menu tài khoản) trên máy có thanh cuộn cổ điển: `body` nhận `margin-right`, thanh mực tĩnh ngắn lại, hở dải màu trang ở mép phải | low | `react-remove-scroll-bar` đặt `margin-right` cho `body` khi `data-scroll-locked`. Chỉ khi menu mở, chỉ ở thanh cuộn cổ điển; Dialog có scrim che. Topbar Dashboard có từ 12.8. Sửa cần thủ thuật CSS trên biến `--removed-body-scroll-bar-size` | defer story 12.14 |

## Design Notes

**Thanh mực dùng lại.** Mock và DESIGN đòi thanh tràn ngang, nội dung thanh thẳng cột 1152. `scrollbar-balance` đệm trái bằng bề rộng thanh cuộn. Nếu đặt thanh trong phần tử đó thì ở máy có thanh cuộn cổ điển, thanh hở một dải bên trái. Vì vậy thanh nằm ngoài, và đặt `scrollbar-balance` bên trong thanh để cột của thanh và cột nội dung cùng lệch. Playwright mặc định dùng thanh cuộn nổi; ca này đo bằng Chromium bỏ `--hide-scrollbars` (review #1).

```tsx
<>
  <InkTopbar slot="admin-header-bar">
    <div className="scrollbar-balance">
      <div className="mx-auto w-full max-w-6xl px-gutter-mobile md:px-8"><SiteHeader compact /></div>
    </div>
  </InkTopbar>
  <div className="scrollbar-balance">
    <div className="mx-auto w-full max-w-6xl px-gutter-mobile md:px-8"><main className="pt-8 pb-section">{children}</main></div>
  </div>
</>
```

`main` mang trọn 32 (`pt-8`), đúng padding trên của `.col` trong mock; trang bỏ `pt-2` của mình, để màn chặn của `useAdminGate` và khối tải cũng cách thanh 32 (review #7, #15; bản đầu chia `pt-6` của `main` với `pt-2` của trang). Thanh không dính, nên dùng slot riêng `admin-header-bar`. `scroll-padding-top` của `globals.css` chỉ gắn với `dashboard-header-bar`.

**Bộ lọc ngoài thẻ.** AC ghi `radio-filter` "nằm trên bảng, trong card". DESIGN chỉ ghi "trên bảng". Mock khung 1 và 4 vẽ `fieldset.flt` đứng trước `div.card`, code cũng vậy. Theo thứ tự thắng của epic (spine thắng AC, code thắng về cấu trúc), giữ bộ lọc ngoài thẻ. Đây là lệch có chủ đích so với `epics.md`.

**`text-link` cho hai link.** Mock khung 3 vẽ link công khai là `.tlink` (600 14/20, gạch dưới lệch 3px), đúng `ui/button.tsx` `link`. Link tên Sự kiện trong bảng Sự kiện của BTC cùng vai trò (chỗ bấm duy nhất của hàng), nên đổi theo. Chỉ đổi lớp, giữ `break-all`, `target`, `rel`, chữ ẩn.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: không lỗi.
- `pnpm --filter @tickee/web test` -- expected: mọi unit test qua.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` -- expected: build qua.
- `pnpm test:e2e` -- expected: 0 failed. Chạy nền, khoảng 14 phút.
- Scope guard và grep ở Acceptance Criteria -- expected: rỗng.

**Manual checks:**
- `/admin` (ba tab, có dữ liệu và rỗng) và `/admin/bao-cao/{eventId}` (có hộp Khóa, Hủy) ở sáng và tối, 390px và 1280px. Đối chiếu `key-admin.html` khung 1–5.

