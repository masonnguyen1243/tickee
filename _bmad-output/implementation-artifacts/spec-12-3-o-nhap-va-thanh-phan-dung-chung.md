---
title: 'Story 12.3: Ô nhập và thành phần dùng chung'
type: 'feature'
created: '2026-12-16'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '20bd9dbc3aac4f314c9e5e32604a75d969d7b811' # cây làm việc sau 12.2 (chưa commit); diff riêng 12.3: git diff 20bd9dbc
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau 12.1–12.2, token và nút đã theo Mực & Chanh, nhưng các thành phần dùng chung vẫn mang hình cũ:
- ô nhập nền xám, không viền, bo 16px;
- badge không chấm; banner, Dialog, menu bo lệch thang;
- tab là dải pill; radio là radio mặc định của trình duyệt;
- empty-state chỉ có icon trơn; toast là nền trắng;
- chưa có lớp `duotone-image` cho 12.4.

**Approach:** Restyle từng component theo AC 12.3 (`epics.md:3283-3450`) và DESIGN.md › Components › Dùng chung, chỉ bằng CSS, `className` và JSX trình bày. Thêm một lớp `radio-filter` và một lớp `duotone-image` trong `globals.css`. Hành vi, câu chữ, `data-slot`, `role`, `aria-*` giữ như code.

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web` (EXPERIENCE › Ràng buộc triển khai): CSS, `className`, JSX trình bày, `size`/`variant` của `Button`, comment.
- Giá trị lấy đúng AC 12.3 và DESIGN.md. Tên biến của code ứng với token spine: surface = `card`, sunken = `muted`, input-border = `input`, ink = `stage`, ink-border = `stage-line`, danger = `danger-text`.
- Giữ mọi móc kiểm (`data-slot`, `data-tone`, `data-variant`, `data-side`, `role`, `aria-*`, tên truy cập) và DOM mà test dựa vào.
- `className` mới không chứa hex. Hex mới chỉ nằm ở `:root` của `globals.css`.
- Khung có cuộn chứa phần tử focus được (`TabsList`, `DropdownMenuContent`, `CommandList`, `PopoverContent`) đệm đủ 6px để vòng focus 3px cách 3px không bị cắt (Quyết định 5 của spec 12.2).
- Khi `prefers-reduced-motion: reduce`: không hiệu ứng, skeleton đứng yên (rule cuối `globals.css` đã lo).
- Không commit, không tạo branch, không mở PR (Mason commit cả lượt khi giao diện xong).

**Never:**
- Không sửa logic, hook, state, data fetching, `apps/api`, `packages/contracts`, route, guard, phân quyền. Không sửa `lib/` (chuỗi gợi ý `lockReasonHint`, `ORDER_STATUS_BADGE`, tone của badge giữ).
- Không tách ô mã OTP thành nhiều `<input>`, không thêm xử lý dán (AC 12.3).
- Không thêm tone `accent` vào `tone.ts`: chưa trạng thái nào dùng (N5). Story đầu tiên cần thì thêm.
- Không áp `duotone-image` vào ảnh thật: `event-hero` làm ở 12.4, `event-image-picker` giữ ảnh gốc (A6).
- Không đổi radio của Checkout và form báo cáo của Người mua.
- Không đổi `ProgressBar` `tone="stage"`, không chuyển `CheckinStatCard` khỏi khối mực: AC 12.9 (`epics.md:4005`) làm. Cặp khối mực liền nhau ở `event-overview.tsx:472-477` tự hết ở 12.9.
- Không đổi tên alias `text-meta` ở chỗ AC không nêu cỡ chữ (12.14).
- Action item E7-6 không bị kích hoạt: thay đổi thuần giao diện của Epic 12 không tính là "chạm lại" (Mason quyết 16/12, ghi trong `note` của `epic-7-retro-e7-6-loi-nho-va-test`). E7-7 nói về luật nghiệp vụ trùng, 12.3 không chạm.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Ô nhập thường | Input, Textarea, Combobox | nền `card`, viền 1px `input`, bo 12px, cao 48, chữ 16px | N/A |
| Ô lỗi | `aria-invalid="true"` | viền `danger-text`; dòng lỗi 12px có `OctagonAlert`, `role="alert"` | `aria-describedby` giữ |
| Ô tắt | `disabled` | nền `muted`, không `opacity` | N/A |
| Radio chưa chọn / đã chọn | `.radio-filter` | vòng 20px viền 1.5px `input`; chọn: viền 2px + chấm 10px màu `foreground` | N/A |
| Radio tắt ở Khóa | `lock-target`, đối tượng "Đang bị khóa" | viền `border`, nền `muted`, nhãn giữ màu | N/A |
| Radio tắt ở xem trước Form mua | `purchase-form-field` | viền `input`, nền `muted`, nhãn `foreground`, không mờ | N/A |
| Toast | `toast.success`/`error` ở sáng và tối | nền `stage` (sáng `#111209`, tối `#15170F`), chữ sáng, icon lỗi `#FF6B81`, nút hành động chanh | N/A |
| Badge | mọi tone | cao ≥ 24px, pill, chữ 12/600, chấm 6px `currentColor` trước chữ | N/A |
| Tab | Tab tới tab đang chọn | vạch 4px đè đường chia 1px; vòng focus hiện đủ | N/A |
| Duotone không ảnh | khung `.duotone-image` không có `<img>` | gradient `duotone-mid` → `stage` + halftone, bố cục không đổi | N/A |

## Quyết định (Mason, 16/12/2026)

1. **Viền ở chế độ tối:** chỉ ở chế độ tối, `DialogContent`, `AlertDialogContent` và `SheetContent` có viền 1px `stage-line` (ink-border, giống khối mực tối). Toast có sẵn viền này qua `--normal-border`. Lý do: finding Medium của validation-report, nền tối của hộp chỉ 1.09:1 so với nền trang.
2. **Dialog dưới `md` giữ giữa màn như code.** Không dựng "dưới `md` thành `sheet`". Sửa các dòng ghi đó là hành vi kế thừa (`epics.md:3393`, `:4271`, `:4304`, `:4448`; EXPERIENCE `:169`), và ghi câu hỏi vào EXPERIENCE › Open items. Lý do: code chưa từng có hành vi này. Trên iOS, hộp dính đáy dễ bị bàn phím che ô nhập.

</frozen-after-approval>

## Code Map

- `apps/web/app/globals.css` -- token (`:18` `--radius` 12; `:430-435` radius xs 8 … 2xl 28; `:449-453` control-height). Khối mực `:189-198` (thêm `[data-sonner-toast]` vào selector). Base `input,select,textarea{font-size:var(--text-body)}` `:687-692`. Rule reduced motion `:930-937`. Chưa có `--warning-bg-dark`, `--warning-dark`, `--danger-dark` dạng hằng (giá trị tối `:153-156`, `:134`).
- `apps/web/components/ui/input.tsx:17`, `textarea.tsx:14`, `combobox.tsx:78` (trigger) -- hiện `rounded-md border-transparent bg-muted px-3`, `disabled:opacity-45`, `aria-invalid:border-danger-text`. Combobox không có `focus:border-ring`.
- `apps/web/components/ui/checkbox.tsx:16` -- `rounded-sm border-2 border-muted-foreground`, chọn: `btn-on-light`.
- `apps/web/components/tickee/field-error.tsx:9-12` -- `role="alert"`, `text-meta`, đã có `OctagonAlert size-4`.
- `apps/web/app/(admin)/admin/bao-cao/[eventId]/moderation-dialogs.tsx:62-104` (`ReasonField`, `rows={4}`, gợi ý `:98` `data-slot="moderation-reason-hint"` `text-meta`). Radio `lock-target`: fieldset `:155`, nhãn `:162`, input `:165`, dòng "Đang bị khóa" `:177`.
- `apps/web/app/(public)/quen-mat-khau/reset-form.tsx:207-226` -- một `Input` OTP (`maxLength={OTP_LENGTH + 4}`, `tracking-widest`, không có xử lý dán).
- `apps/web/app/(dashboard)/btc/[orgId]/don-hang/organization-orders.tsx:74` -- `<select>` hàng công cụ `h-11 rounded-md border-input bg-card`. `orders-toolbar.tsx:191` Input `h-11`.
- Radio native: `admin/event-reports.tsx:124`, `components/tickee/purchase-form-preview.tsx:108`, `su-kien/purchase-form-editor.tsx:315`, `su-kien/[eventId]/event-payout-account.tsx:144`, `su-kien/[eventId]/member-permissions-field.tsx:71`, `can-xu-ly/match-dialog.tsx:60`. Đều `size-5 shrink-0`, ba file có `accent-btn-on-light`; nhãn `min-h-11`.
- `apps/web/components/tickee/stage-block.tsx:16-19` -- `rounded-lg bg-stage p-gutter-mobile`, không viền tối. Người gọi: `event-hero`, `order-success`, `order-payment`, Landing, `stat-card`, `ui-kit`.
- `apps/web/components/tickee/status-badge.tsx:17`, `tone.ts:4-9` -- `rounded-full px-2.5 py-0.5 text-label`, không chấm. Màu tone đã đúng spine.
- `apps/web/components/tickee/status-banner.tsx:37-43` -- `rounded-md`, mô tả `text-meta`. Icon theo tone đã đúng.
- `apps/web/components/tickee/offline-banner.tsx:13-19` -- `bg-warning-subtle text-warning-text rounded-md`. Màn quét chưa ép tối (12.6), nên phải dùng hằng tối. Bọc trong `scanner-viewport.tsx:72-76`.
- `apps/web/components/ui/sonner.tsx:16-37` -- chỉ đặt `--normal-bg: var(--popover)`, `--normal-border`, `--border-radius: var(--radius)`; vị trí, thời gian mặc định. Toaster gắn ở `app/layout.tsx:54`.
- `apps/web/components/ui/tooltip.tsx:36-46` -- đã `data-surface="ink"`, `bg-stage rounded-sm text-meta shadow-card`. `theme.spec.ts:291-297` khóa `box-shadow`.
- `apps/web/components/ui/dropdown-menu.tsx:30,54,66`, `popover.tsx:31`, `command.tsx:15,41,62` -- `rounded-md shadow-card`. Separator `-mx-1` lệch `p-1.5`. `CommandItem` `min-h-11`. Mục "Xóa" ở `thanh-vien/member-accounts.tsx:136-142` đã cuối menu, có `data-variant="destructive"` và màu danger ở chỗ gọi.
- `apps/web/components/ui/dialog.tsx:29,49,58,70,78`, `alert-dialog.tsx:22,37,55`, `sheet.tsx:29,40-45,61,70,92` -- overlay `bg-black/50` (chưa dùng `bg-scrim`), `rounded-xl shadow-card`, tiêu đề `text-title`, X `rounded-md`. Sheet chưa có tay nắm, mở 300ms. Footer đã là cột.
- `apps/web/components/tickee/confirm-dialog.tsx` -- `Dialog`; focus đầu do Radix (phần tử tabbable đầu). Chỉ restyle qua `dialog.tsx`.
- `apps/web/components/tickee/empty-state.tsx:19` -- icon `size-icon-button` không ô, mô tả `text-body`. Nút chính trong empty-state ở Dashboard và Quản trị: `quet-ve/scan-event-picker.tsx:96`, `thanh-vien/member-accounts.tsx:373`, `admin/bao-cao/[eventId]/event-report-detail.tsx:340`, `components/tickee/event-not-found.tsx`.
- `apps/web/components/ui/tabs.tsx:22,35` -- `TabsList h-11 p-1.5 rounded-md bg-muted`; Trigger `data-[state=active]:bg-card shadow-card`. Người dùng: `admin/admin-console.tsx:249-253`, `su-kien/[eventId]/event-tabs.tsx:164-176`. `event-members.spec.ts:802-824` khóa khoảng chừa 6px.
- `apps/web/components/tickee/countdown-chip.tsx:53` -- viền 1px `brand-border`; `light`: chữ `brand-text`. `progress-bar.tsx` và `ui/skeleton.tsx` đã khớp spine: không đổi.
- Test khóa sẵn: `theme.spec.ts:264-279` (biến khối mực), `checkin-invite.spec.ts:809-859` (màu progress), `purchase.spec.ts:1293,1407` (countdown trên mực), `admin-moderation.spec.ts:435-456` (chuỗi gợi ý), `event-settings.spec.ts:486` (`bg-destructive`).

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/app/globals.css` -- thêm hằng `--warning-bg-dark`, `--warning-dark`, `--danger-dark` vào `:root` (giá trị tối hiện có) và ánh xạ `--color-*`. Thêm `[data-sonner-toast]` vào selector khối mực. Thêm lớp `radio-filter` (AC 12.3 radio: `appearance:none`, 20px, viền, chấm `radial-gradient`, `cursor`, hai kiểu tắt phân biệt theo `fieldset[data-slot]`). Thêm lớp `duotone-image` (AC 12.3 duotone, kể cả nhánh không có `<img>` qua `:not(:has(img))`, và `@media (forced-colors: active)` bỏ blend, filter). Thêm rule cho toast: viền theo biến khối, icon lỗi `--danger-dark`, chuyển động 200ms -- một chỗ cho lớp CSS dùng chung.
- [x] `components/ui/input.tsx`, `textarea.tsx`, `combobox.tsx`, `command.tsx` -- ô: `rounded-sm border border-input bg-card px-3.5`, tắt `bg-muted` bỏ `opacity`, lỗi `border-danger-text`. Textarea padding 11×14. Command: `CommandList p-1.5`, `CommandItem min-h-10 rounded-sm` -- `components.input`, `popover-menu`.
- [x] `components/tickee/field-error.tsx` -- `text-caption`; icon giữ `OctagonAlert`.
- [x] `components/ui/checkbox.tsx` -- `rounded-xs`, chưa chọn viền 1.5px `input` nền `card`; chọn: nền `stage` dấu tích `ink-accent`; tối: nền `ink-accent` dấu tích `primary-foreground`.
- [x] `moderation-dialogs.tsx` -- gợi ý `text-caption text-muted-foreground tabular-nums`; radio `lock-target` dùng `radio-filter`, fieldset `gap-2`.
- [x] `quen-mat-khau/reset-form.tsx` -- ô OTP thêm `text-h3 tabular-nums`, giữ một `<input>` và mọi thuộc tính.
- [x] `organization-orders.tsx:74` -- `<select>` `rounded-sm`, giữ `h-11`.
- [x] Sáu file radio còn lại -- thêm `radio-filter`, bỏ `accent-btn-on-light`; khoảng giữa các lựa chọn 8px dọc, 16px ngang.
- [x] `components/tickee/stage-block.tsx` -- `rounded-2xl`, tối thêm `border border-stage-line`.
- [x] `components/tickee/status-badge.tsx` -- `min-h-6 gap-1.5 px-2.5 text-caption-strong`, chấm 6px `bg-current` `aria-hidden` trước chữ.
- [x] `status-banner.tsx` -- `rounded-lg`, mô tả `text-body-sm`. `offline-banner.tsx` -- `rounded-lg bg-warning-bg-dark text-warning-dark`. `scanner-viewport.tsx:72` -- khung bọc banner `sticky top-0 z-10`.
- [x] `components/ui/sonner.tsx` -- `--normal-bg: var(--stage)`, `--normal-text: var(--stage-foreground)`, `--normal-border: var(--stage-line)`, `--border-radius: var(--radius-lg)`; `classNames.actionButton` chữ `ink-accent`. Vị trí, thời gian giữ.
- [x] `components/ui/tooltip.tsx` -- `text-caption`.
- [x] `dropdown-menu.tsx`, `popover.tsx` -- `rounded-lg border border-border`, bỏ `shadow-card`, `p-1.5`; Separator `-mx-1.5`.
- [x] `dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx` -- overlay `bg-scrim`; Dialog `rounded-2xl`, bỏ bóng, tiêu đề `text-h3`, X `rounded-full`, mở 200ms. Sheet: `side="bottom"` bo trên `rounded-t-2xl` có tay nắm 36×4 `aria-hidden`; `top` `rounded-b-2xl`; mở 250ms. Tối: ba content thêm `dark:border dark:border-stage-line` (Quyết định 1). Không đổi vị trí theo cỡ màn (Quyết định 2).
- [x] `components/tickee/empty-state.tsx` -- ô 84px `rounded-2xl bg-muted` chứa icon 40px; mô tả `text-body-sm max-w-[340px]`. Bốn nút chính trong Code Map thêm `size="sm"`.
- [x] `components/ui/tabs.tsx` -- gạch chân: dải trong suốt, đường chia 1px `border` ở đáy dải; tab cao ≥ 40, `text-body-sm` 500 muted; đang chọn 700 `foreground` với vạch 4px bo trên (`stage`, tối `ink-accent`) đè đường chia; đổi màu ≤ 150ms; giữ `p-1.5`.
- [x] `components/tickee/countdown-chip.tsx` -- viền 1.5px; `stage`: viền và chữ `ink-accent`; `light`: viền và chữ `foreground`.
- [x] `app/(public)/ui-kit/ui-kit.tsx` -- thêm mẫu: `duotone-image` có ảnh (tài sản tĩnh có sẵn) và không ảnh, badge mỗi tone, radio-filter (thường, tắt hai kiểu), checkbox, empty-state -- để e2e đo.
- [x] `apps/web/e2e/*.spec.ts` -- test mới (`theme.spec.ts` khối "Story 12.3", trên `/ui-kit` và trang thật): đọc computed style cho từng dòng I/O Matrix, ở sáng và tối; tab gạch chân trên `event-tabs`; Dialog (bo, scrim, tiêu đề); toast; offline-banner. Test cũ chỉ đổi selector hay câu chữ.
- [x] `_bmad-output/planning-artifacts/epics.md` -- `:296`, `:3402`, `:3564`: nút `event-not-found.tsx` là `primary` (Quyết định 2 của spec 12.2); `:3564` sửa thành `not-found.tsx` dùng `EmptyState` riêng. Thêm dòng `Đã xử lý` cho mục hoãn này trong `deferred-work.md`.
- [x] `_bmad-output/planning-artifacts/epics.md` -- `:3393`, `:4271`, `:4304`, `:4448`: bỏ "dưới `md` thành `sheet`", ghi Dialog giữ giữa màn như code (Quyết định 2).
- [x] `ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md` -- `:169` bỏ "Dashboard dưới `md` thành `sheet`". Open items: thêm câu hỏi OTP 6 ô (Design Notes) và câu hỏi Dialog thành `sheet` dưới `md` (Quyết định 2).

**Acceptance Criteria:**
- Given mọi ô nhập, khi Tab vào, then vòng focus 3px cách 3px của 12.2 hiện đủ, không bị khung cha cắt.
- Given tab Sự kiện hay Quản trị, khi dùng phím mũi tên, then Radix chuyển tab như cũ, `aria-selected` đúng, tab thiếu quyền vẫn ẩn.
- Given `ConfirmDialog` có ô nhập, khi mở, then focus vào ô đầu; đang chạy không đóng được; lỗi là banner danger trong hộp.
- Given trang có `+N thông báo`, then tối đa 2 banner, stack `aria-live="polite"`, thứ tự như cũ.
- Given `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test`, `pnpm test:e2e`, then tất cả qua.

## Implementation Notes

- **Code (16/12/2026, subagent):** 39 file trong `apps/web` (36 file giao diện + 3 file e2e) và 3 tài liệu BMad (`epics.md`, `EXPERIENCE.md`, `deferred-work.md`). Diff riêng của 12.3: `git diff 20bd9dbc`. Không đụng `apps/api`, `packages`, `apps/web/lib`; không có hex mới trong `className`.
- **Kiểm:** `pnpm typecheck` qua; `pnpm lint:deps` không vi phạm; `pnpm --filter @tickee/web test` 882/882; e2e toàn bộ (build lại rồi `playwright test`) 1.974 qua, 32 bỏ qua, 0 đỏ. Chưa làm Manual checks trên bản build.
- **Diễn giải và lệch nhỏ:**
  - Nút hành động của toast: nền trong suốt, chữ `ink-accent` 600 gạch chân (Sonner mặc định tô nền bằng màu chữ, tức nền sáng; chanh trên nền đó bị cấm). CSS của Sonner chèn lúc chạy, không trong layer, nên rule toast ở `globals.css` có tiền tố `[data-sonner-toaster]` và nút dùng `!`.
  - Toast bỏ bóng của Sonner; vì Sonner tắt `outline` và vẽ vòng focus bằng bóng, vòng focus của toast vẽ lại bằng `outline` 3px `--ring` (bên trong, `outline-offset: -6px`), của nút trong toast 3px cách 3px. Chữ phụ (`[data-description]`) dùng `--muted-foreground` của khối mực: màu `#3f3f3f` của Sonner không đọc được trên mực.
  - Vạch tab bo trên 4px theo mock `key-admin.html` (DESIGN không ghi bán kính). `TabsList` rộng hết (`w-full`) để đường chia chạy hết hàng; tab không còn `flex-1`, xếp từ trái.
  - Giữ như code, AC không nêu: tooltip giữ `shadow-card` (hairline, `theme.spec.ts` 12.2 khóa); checkbox tắt giữ `opacity-45`; `Command` gốc giữ `rounded-md`; tiêu đề Sheet giữ `text-title`; nhãn quyền tắt ở `member-permissions-field.tsx` giữ `has-disabled:opacity-60`.
- **ui-kit:** ô `kit-email` đổi từ `<input>` thô sang `Input`; thêm ô lỗi (`FieldError`), ô tắt, Textarea, Combobox, nút toast lỗi (`kit-toast-error`), mục "Radio và ô chọn" (radio thường và hai kiểu tắt theo `fieldset[data-slot]`, checkbox), "Ảnh duotone" (ảnh mẫu nội tuyến `SAMPLE_IMAGE`, không có thư mục `public/`) và "Hộp thoại".
- **e2e mới:** `theme.spec.ts` khối "Story 12.3" (sáng/tối: ô thường, lỗi, tắt gồm Textarea; radio; checkbox; toast; badge; duotone; `Dialog` và `AlertDialog`; Sheet đáy; empty-state); `event-members.spec.ts` tab gạch chân; `checkin-scan.spec.ts` `offline-banner`. Test cũ chỉ thêm assertion: khối mực và tooltip (`theme.spec.ts`), banner (`components.spec.ts`), Sheet phải không tay nắm (`event-orders.spec.ts`), radio thật ở xem trước Form mua và hộp Khóa, gợi ý `caption` (`purchase-form.spec.ts`, `admin-moderation.spec.ts`), menu (`dashboard-shell.spec.ts`, `no-organization.spec.ts`), OTP 20px (`forgot-password.spec.ts`), nút empty-state 40px (`members.spec.ts`, `dashboard-shell.spec.ts`), viền `countdown-chip` (`purchase.spec.ts`).
- **Sau review (16/12/2026):** `<select>` của `match-dialog.tsx` theo `components.input` (có kiểu tắt); `<select>` Đơn hàng `px-3.5`; "Tạo Sự kiện" luôn `sm` (cả empty-state); khung bọc `offline-banner` dính dưới safe-area, nền `background`; `[data-theme='dark']` trỏ `--destructive`, `--warning-*`, `--danger-text` về hằng `--*-dark` của `:root`; ui-kit thêm `AlertDialog` và Textarea tắt.
- **Tài liệu:** ngoài các dòng Tasks nêu, câu "dialog thành sheet dưới `md`" còn ở UX-DR63, UX-DR106, UX-DR115 của `epics.md` và bảng Responsive của `EXPERIENCE.md`: sửa cùng lượt. UX-DR72 sửa theo `not-found.tsx` thật. Open items thêm Q13 (OTP 6 ô) và Q14 (Dialog thành `sheet` dưới `md`).
- **Review (16/12/2026):** 3 lớp, 22 phát hiện (Review Triage Log). 13 patch, 1 hoãn, 8 bác; không có intent_gap hay bad_spec nên không quay vòng (`review_loop_iteration` giữ 0). Patch do chính subagent triển khai sửa một lượt.
- **Hoãn:** Triage #16 (viền focus của trigger `Combobox`, có từ trước) → 12.14, ghi trong `deferred-work.md`.
- **Kiểm sau patch (16/12/2026):** `pnpm typecheck` 5/5; `pnpm lint:deps` không vi phạm; `pnpm --filter @tickee/web test` 882/882; `git diff 20bd9dbc` không chạm `apps/api`, `packages`, `apps/web/lib`, không hex trong `className`. `pnpm test:e2e` (build lại) 1.981 xanh, 32 bỏ qua, 1 đỏ: `public-event-revalidate.spec.ts:15` (android-chromium), ca chập chờn E2-8 đã ghi từ 4.7-d; chạy lại riêng `--repeat-each=5` hai project 10/10 xanh; ghi "Gặp lại" trong `deferred-work.md`.
- **Manual checks:** chưa làm. Đang ở `main` nên bước "Kiểm thủ công chưa làm" của step-05 bỏ qua (không sửa file, không commit theo yêu cầu của Mason); Mason kiểm khi gom commit lượt giao diện.

## Spec Change Log

## Review Triage Log

Review lần 1 (16/12/2026): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG) trên `git diff 20bd9dbc` (cây `b63a4fd5`), không gồm spec.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Hướng |
|---|---|---|---|---|---|
| 1 | BH1, EC1 | `<select>` "Sự kiện" của hộp ghép giao dịch còn kiểu ô cũ, không có kiểu tắt | medium | `match-dialog.tsx:256` còn `rounded-md border-transparent bg-muted px-3` cạnh các ô đã restyle; `disabled={pending}` không đổi nền. UX-DR58 tính Select là `input`; Code Map sót chỗ này. Sửa chỉ bằng className. | patch |
| 2 | BH1 | `<select>` hàng công cụ Đơn `px-3`, Input bên cạnh `px-3.5` | low | `organization-orders.tsx:74`. Lệch 2px, sửa trực tiếp. | patch |
| 3 | BH2 | UX-DR58 (`epics.md:297`) và `DESIGN.md:571` còn ghi `otp-input` 6 ô, không trỏ tới Q13 | low | Q14 đã sửa đủ chỗ, Q13 chỉ có ở EXPERIENCE. Người làm story sau đọc UX-DR58 dễ dựng 6 ô. Thêm một mệnh đề. | patch |
| 4 | BH3 | Tab đang chọn: vòng focus và vạch 4px chồng nhau ở đáy | low | Vạch chiếm 2–6px dưới tab, vòng 3–6px. Vạch `::after` định vị nên vẽ sau vòng: ở sáng che cạnh đáy vòng, ở tối cùng màu chanh. Vòng vẫn hiện rõ ba cạnh và nối liền vào vạch; vòng không bị khung cắt (Quyết định 5 của 12.2 giữ). Chỉ người dùng bàn phím trên tab đang chọn thấy. Sửa cần chọn thiết kế (vòng đè vạch hay vạch đè vòng), không phải sửa trực tiếp. | bác (low, ít gặp, sửa không trực tiếp); 12.14 soát focus |
| 5 | BH4, EC3 | `offline-banner` dính đỉnh không chừa safe-area; khung bọc trong suốt | low | `(checkin)/layout.tsx` dùng `viewportFit: 'cover'`, `<main>` đệm `env(safe-area-inset-top)`; khung `sticky top-0` không nền (`scanner-viewport.tsx:74`). Chỉ gặp khi cuộn lúc mất mạng trên máy tai thỏ. Sửa trực tiếp bằng className. | patch |
| 6 | BH5 | Hằng `--warning-bg-dark`, `--warning-dark`, `--danger-dark` chép hex của khối tối | low | `globals.css:82-84` trùng `:142`, `:161-163`. Đổi màu warning/danger tối sau này thì `offline-banner` và icon lỗi toast lệch khỏi banner tối. Sửa: khối tối dùng `var()`. | patch |
| 7 | BH6, VG4 | `radio-filter` và hai kiểu tắt chỉ đo trên bản chép ở `/ui-kit` | medium | VG (đã kiểm): `purchase-form.spec.ts:294`, `admin-moderation.spec.ts:183-476` chỉ đếm hay bấm radio. Kiểu tắt của bản xem trước dựa vào `data-slot` của `fieldset` thật (`globals.css:752`). Tasks đã yêu cầu test "trên trang thật". | patch |
| 8 | BH7, VG1 | `SheetContent` (tay nắm chỉ Sheet đáy, bo trên, viền tối của Quyết định 1) không có test | medium | VG (đã kiểm): `theme.spec.ts:161,179`, `dashboard-shell.spec.ts:264-292` chỉ kiểm lớp và đóng mở. Đảo điều kiện `side === 'bottom'` hay bỏ viền tối không test nào đỏ. | patch |
| 9 | BH7, VG2 | `AlertDialogContent` restyle như `Dialog` nhưng chỉ `Dialog` được đo | medium | VG (đã kiểm): `members.spec.ts` mở alertdialog, không `toHaveCSS`. Viền tối của Quyết định 1 không được giữ. | patch |
| 10 | VG3 | Test `radio-filter` đã chọn không đo màu chấm | medium | VG (đã kiểm): `theme.spec.ts:569` chỉ khớp `/radial-gradient/`; chấm `--card` (vô hình) hay `--primary` (chanh trên trắng, cấm) vẫn qua. | patch |
| 11 | BH7, VG5 | Menu, Popover, Command, `StageBlock`, `StatusBanner`, tooltip không có test style | low | VG (đã kiểm): không `toHaveCSS` nào trên `dropdown-menu-content`, `stage-block` (bo), `status-banner` (bo), tooltip (cỡ chữ). | patch |
| 12 | BH7, VG6 | OTP `h3`, gợi ý `caption`, Textarea tắt, nút empty-state sm không có test ở chỗ gọi | low | VG (đã kiểm): `forgot-password.spec.ts` không `toHaveCSS`; `admin-moderation.spec.ts:435-456` chỉ đo chữ; test "ô tắt" chỉ đo Input; nút empty-state chỉ được bấm. | patch |
| 13 | BH7 | `countdown-chip` viền 1.5px không có test | low | Implementation Notes tự ghi; `purchase.spec.ts:1293,1407` chỉ đo màu. | patch |
| 14 | BH7 | `/ui-kit` chưa có mẫu `otp-input` dù UX-DR117 liệt kê | false | UX-DR117 là AC của Story 12.15 (`epics.md:4478`), không thuộc ý định 12.3; mẫu ở `/ui-kit` của 12.3 chỉ phục vụ test. 12.15 đã có dòng này. | bác |
| 15 | BH8 | Các chỗ "giữ như code" chỉ ghi ở Implementation Notes, không vào `deferred-work.md` | false | Không chỗ nào trái AC 12.3: checkbox không có quy tắc tắt; AC chỉ đặt `h3` cho tiêu đề Dialog; giá trị menu áp cho khung Popover, không cho `Command` gốc; quy tắc tắt của UX-DR103 chỉ cho "Đang bị khóa" và bản xem trước; tooltip không có "không bóng" (12.2 khóa bóng hairline). Không có gì để hoãn. | bác |
| 16 | BH9 | Combobox trigger không có `focus:border-ring` như Input | low | Có từ trước 12.3 (Code Map đã ghi); trigger là nút, focus bàn phím vẫn có vòng chung. | defer (12.14) |
| 17 | BH10 | AC 12.4 viết lại bỏ mô tả "Kiểm tra lại link BTC gửi bạn." | low | `not-found.tsx` đang render mô tả này; `epics.md:3565` chỉ liệt kê icon, tiêu đề, "không nút". Người làm 12.4 có thể bỏ mất. | patch |
| 18 | BH11 | Dòng "Đã xử lý" của 12.3 trong `deferred-work.md` không theo mẫu | low | `deferred-work.md:1920` thiếu "mục ngay trên" và "Bằng chứng:" như `:1850-1903`. | patch |
| 19 | BH12 | `transition-duration: 200ms` của toast rút cả chuyển động xếp chồng, mở rộng, vuốt | false | DESIGN.md:794 đặt "Toast: 200ms" cho chuyển động của toast nói chung, không chỉ lúc hiện; rút 400ms của Sonner về 200ms khớp spine. | bác |
| 20 | EC2 | Nhãn radio tắt ở `member-permissions-field.tsx` giữ `has-disabled:opacity-60`, trái "nhãn giữ màu chữ" | false | Quy tắc "nhãn giữ màu chữ" (AC 12.3 `epics.md:3441-3444`, UX-DR103) chỉ cho đối tượng "Đang bị khóa" của hộp Khóa; gói quyền bị khóa là trường hợp tắt khác, AC không nêu, giữ như code. | bác |
| 21 | EC4 | Nút "Tạo Sự kiện" trong empty-state danh sách Sự kiện BTC vẫn cỡ mặc định | low | `organization-home.tsx:370` gọi `CreateEventAction` không `size`, Button 48px; AC 12.3 `:3400` nút chính empty-state ở Dashboard là `button-primary` sm. Code Map sót. Truyền `size="sm"` sẽ kèm icon và căn phải nên phải cố định `size="sm"` cho Button. | patch |
| 22 | EC5 | Danh sách radio Tài khoản nhận tiền và ghép giao dịch giữ hàng `divide-y py-3`, không phải 8px | low | `event-payout-account.tsx:163`, `match-dialog.tsx:176`: hàng nhiều dòng chi tiết có đường chia, không có mock; khoảng 8px của AC hợp danh sách lựa chọn đơn. Không hại người dùng; đổi sang `gap-2` là dựng lại bố cục, không phải sửa trực tiếp. | bác (low, ít hại, sửa không trực tiếp) |

## Design Notes

- **OTP giữ một ô:** AC cho dựng 6 ô bằng CSS chỉ khi hành vi không đổi. Ô của code nhận tối đa 10 ký tự (cho phép dấu cách), có placeholder "123456", và chữ số Bricolage không rộng đều theo px. Vì vậy ô vẽ bằng gradient sẽ lệch chữ và lệch con trỏ. Giữ một ô kiểu `input`, chữ `h3` `tabular-nums`, và ghi câu hỏi vào EXPERIENCE › Open items như AC dặn.
- **Tab gạch chân trong khung có cuộn:** giữ `p-1.5` để vòng focus không bị cắt. Đường chia vẽ ở đáy dải, ví dụ `shadow-[inset_0_-1px_0_var(--border)]`. Vạch của tab đang chọn là `after:` tuyệt đối, kéo xuống 6px (`after:-bottom-1.5`), nên đè đúng lên đường chia mà vẫn nằm trong khung.
- **Toast lấy biến khối mực bằng selector,** không bằng `data-surface`: Sonner không chuyển thuộc tính tùy ý xuống phần tử toast. Ở tối `--stage` là `#15170F`, đúng `surface-dark` của spine, nên một biến dùng được cho cả hai chế độ.
- **Sheet:** spine tả Sheet đáy. Sheet phải (Đơn, Cần xử lý trên desktop) giữ góc vuông, không tay nắm.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: pass.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh.
- `pnpm test:e2e` -- expected: 0 failed.
- `git diff 20bd9dbc --stat -- apps/api packages apps/web/lib` -- expected: rỗng.
- `git diff 20bd9dbc -U0 -- apps/web | grep '^+' | grep -E "className=.*#[0-9A-Fa-f]{3,6}"` -- expected: rỗng.

**Manual checks:**
- Bản build (`next start`) ở 390px và 1280px, sáng và tối: form đăng nhập, hộp "Khóa Sự kiện hoặc BTC?", tab Sự kiện, menu tài khoản, toast "Đã lưu", empty-state Đơn hàng BTC.
