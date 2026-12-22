---
title: 'Story 12.6: Màn Soát vé'
type: 'feature'
created: '2026-12-17'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '4346070569b3e1d55910dc471c9ba065cbf969d8' # cây làm việc sau 12.5 (chưa commit); diff riêng 12.6: git diff 43460705
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Màn quét `/events/{eventId}` đang theo theme của app. Ở chế độ sáng, nền và các màn trước camera sáng; khung ngắm trắng; camera nền `stage`, ở tối thành `#15170F`. Bốn kết quả quét còn hình cũ:
- `RECENT` nền `neutral-subtle` đổi theo theme;
- "dừng lại" đỏ trơn, không sọc, chữ mực thay vì trắng;
- icon 96px; tiêu đề gãy trong từ (`wrap-break-word`).
- `manual-lookup` theo theme của app.

**Approach:** Restyle theo AC 12.6 (`epics.md:3720-3808`) và DESIGN.md › Components › Soát vé, chỉ bằng CSS, `className`, thuộc tính trình bày (`data-theme`, `data-surface`) và JSX trình bày.
- Layout `(checkin)` đặt `data-theme="dark"` cục bộ, phủ nền mực `#111209` không đổi theo theme.
- Portal (`scan-result-overlay`, `manual-lookup`) tự mang `data-theme="dark"`; tone "dừng lại" thêm `data-surface="scan-stop"`.
- Hành vi, câu chữ, `data-slot`, `role`, `aria-*`, thứ tự và nhịp (bíp, tự đóng, chạm để đóng, fade 150ms) giữ như code.

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web`: CSS trong `globals.css`, `className`, thuộc tính trình bày `data-theme`/`data-surface`, JSX trình bày, comment.
- Token spine ánh xạ sang biến code như epic context (ink = `stage`, ink-foreground = `stage-foreground`, ink-muted = `stage-muted`, brand-dark = `primary` dưới `data-theme="dark"`).
- Nền Màn quét đúng `#111209`, kể cả dưới `data-theme="dark"`: biến mới trong `:root`, không có bản tối. Hex chỉ nằm trong `:root` của `globals.css`; `className` mới không chứa hex.
- Giữ mọi móc kiểm (`data-slot`, `data-tone`, `data-paused`, `data-checked-in`, `role`, `aria-*`, tên truy cập, heading) và `textContent` của mọi phần tử có chữ.
- File nào story chạm thì đổi alias chữ: `text-meta` → `text-body-sm`, `text-headline` → `text-h2`. Chỗ AC nêu cỡ khác thì theo AC.
- `prefers-reduced-motion: reduce`: không hiệu ứng mới; fade 150ms của lớp phủ giữ `motion-reduce:animate-none`.
- E2e chỉ sửa selector hay câu chữ. Được thêm test mới.
- Padding: `cn()` không gộp token spacing riêng (mục defer `story: 12.14`). Đổi đệm của component có sẵn `p-*` thì dùng `px-… py-…` và kiểm bằng e2e.
- Không commit, không tạo branch, không mở PR.

**Never:**
- Không sửa `lib/checkin/scan-view.ts` (`ScanTone`, ánh xạ, chuỗi, `SCAN_AUTO_CLOSE_MS`), `lib/checkin/checker-view.ts`, `lib/theme.ts` (`THEME_SCRIPT`, meta `theme-color`), hook, state, data fetching, `apps/api`, `packages/contracts`, route, guard, cấu trúc thư mục `(checkin)`.
- Không dựng:
  - `checkin-progress` theo Hạng vé ở Màn quét;
  - nền hổ phách hay đồng hồ trong tam giác cho `ALREADY` (Q1);
  - token hay component `scan-result-recent` riêng (N2);
  - `meta theme-color` riêng cho Màn quét;
  - `role="alertdialog"`, `aria-modal` (AC giữ `role="alert"`).
- Không đặt `scan-valid` cạnh đỏ cũ `#FF6B81` hay hổ phách `#F5C451`.
- Không chạm `components/tickee/account-menu.tsx`: menu thả của tài khoản (portal) theo theme của app như code, kể cả khi sáng trên nền mực (Quyết định 1).
- Không đổi nút "Bật camera", "Thử lại", "Check-in" khỏi `variant="primary"` (đã đổi ở 12.2) và "Tra tay" khỏi `variant="outline"` (khóa bởi `test/button-variants.test.ts:52-53,82-85`).

**Quyết định** (Mason, 17/12/2026):
1. Menu thả của tài khoản giữ như code (theo theme của app), không thêm prop cho `AccountMenu`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Nền Màn quét | app sáng hoặc tối; 390px và 1280px | khối gốc `data-theme="dark"`, nền `#111209` phủ toàn màn (cả ngoài cột 480px), chữ `ink-foreground`; cột dọc 480px căn giữa như code | N/A |
| Header | camera đang quét | tên Sự kiện `h3` 20px; "Đã check-in" caption 12px `ink-muted`, số `total` 28px `tabular-nums`; menu tài khoản như code | N/A |
| Màn trước camera | chưa bật camera / bị từ chối quyền / không mở được camera / hết quyền | nền mực, heading `ink-foreground`; "Bật camera", "Thử lại" nền `brand-dark` chữ `on-brand`; câu, icon, nút như code | N/A |
| Khung ngắm | camera đang quét | `scanner-frame` viền 3px chanh `ink-accent`, bo 24px; ngoài khung phủ đen 28% (`--scan-aim-dim`); `scanner-camera` nền `#111209` | N/A |
| "Tra tay" | camera đang quét | `button-outline`: nền trong suốt, viền và chữ `ink-foreground`; ở vùng ngón cái dưới camera như code | N/A |
| Mất mạng | offline | `offline-banner` dính trên cùng (màu như 12.3), dải chứa banner nền `#111209`; khung hiện "Camera tạm dừng · tự thử lại" | tự ẩn khi có mạng (như code) |
| `OK` | `data-tone="success"` | gốc lớp phủ `data-theme="dark"`; nền `scan-valid` `#5BD68A` trơn (không sọc), chữ và icon `#111209`, `CircleCheck` 128px | tự đóng 1500ms (như code) |
| `RECENT` | `data-tone="neutral"` | nền `ink-foreground` `#F3F5EA`, chữ và icon `#111209`, `Info` 128px; "Bạn vừa check-in Vé này" | tự đóng 1500ms (như code) |
| `INVALID` / `ALREADY` | `data-tone="danger"` | gốc thêm `data-surface="scan-stop"`; nền `#A8122C` phủ sọc 45° `scan-stripe` bước 24px; chữ, icon, viền nút `#FFFFFF`; `OctagonX` 128px; "Chạm để quét tiếp" có focus sẵn, vòng `focus-on-ink` | chạm để đóng (như code) |
| Tiêu đề kết quả | 390px, 320px, 1280px | cỡ `clamp(32px, 10vw, 40px)` (39 / 32 / 40px), `hyphens: none`, `overflow-wrap: normal`; "Bạn vừa check-in" một dòng ở 390px | N/A |
| Lỗi khi quét | mạng hoặc 5xx | không lớp phủ màu (như code) | banner cảnh báo như code |
| Tra tay | mở Sheet | `SheetContent` `data-theme="dark"` (nền `surface-dark`, viền `stage-line`), lớp phủ `scrim`; ô tìm tự focus, nhãn như code; tên `title`, meta caption 12px; "Check-in" `brand-dark` cao 44px; hàng đã check-in không nút; không QR | N/A |
| 320px | Màn quét, các màn trước camera, lớp phủ, Tra tay | không cuộn ngang; nút chính chạm được (như test hiện có) | N/A |

</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web/`.

- `app/(checkin)/layout.tsx:17`: `<main className="mx-auto flex min-h-dvh w-full max-w-content-max-buyer flex-col pt-[env(...)] …">`. Chưa có `data-theme` hay nền: nền lấy từ `body` (`globals.css:689-697`, `background-color` và `color` theo theme của trang). Comment `:10-13` ghi "theo theme đang dùng".
- `app/(checkin)/events/[eventId]/`:
  - `checkin-header.tsx`:
    - tên Sự kiện `:28`, `:30` `h1.min-w-0 text-label wrap-break-word`;
    - nhiều Sự kiện thì link `checkin-event-title-link` có `ChevronLeft` `mt-0.5 size-4`;
    - `CheckinAccountMenu` `:50`; `CheckinHeader` `:61` (chỉ ở màn trước camera).
  - `camera-step.tsx`: nút `variant="primary"` `:49`, `:81`, `:128`. Icon `size-icon-button text-muted-foreground` `:28`. Thẻ trợ giúp `:92`, `:99` (`bg-card … shadow-card`, chữ `text-meta`).
  - `no-access-screen.tsx:21`: `h1.text-headline`. Không header, không nút.
  - `checkin-event-screen.tsx`: skeleton `:73-76`, `StatusBanner` lỗi tải `:370-378`, cảnh báo gửi lỗi `:121`. Không cần đổi; không chạm file này nếu không bắt buộc.
- `components/tickee/scanner-viewport.tsx`:
  - dải offline `:74` `sticky … bg-background` (dưới `data-theme="dark"` thành `page-dark` `#0B0C08`, lệch nền mực);
  - header `:78` `items-end`; tiêu đề mặc định `:79` `text-label`;
  - `scanner-count` `:80-82`: nhãn `text-meta text-muted-foreground`, số `text-total tabular-nums`;
  - `scanner-camera` `:90-92` `rounded-lg bg-stage` (tối thành `#15170F`);
  - `scanner-frame` `:104-105` `rounded-lg border-3 border-white shadow-[0_0_0_9999px_rgb(0_0_0/0.28)]`;
  - phủ tạm dừng `:107` `bg-black/50`; dòng trạng thái `:108-111` `text-meta text-white`;
  - `ManualLookupButton` `:20` `variant="outline"` (`button.tsx:46`: `border-foreground text-foreground`, nên tự đúng màu dưới phạm vi tối).
- `components/tickee/scan-result-overlay.tsx`:
  - gốc `:52-64`: portal `body`, `role="alert"`, `aria-live="assertive"`, `data-tone`, chưa có `data-theme` hay `data-surface`;
  - `TONE_CLASS` `:14-18`: neutral `bg-neutral-subtle text-neutral-text`; danger `bg-scan-danger text-scan-foreground` (chữ mực, sai so với docblock `:29`);
  - icon `:67` `size-24`; tiêu đề `:68` `text-scan-result wrap-break-word`; dòng dưới `:72`;
  - nút "Chạm để quét tiếp" `:80-83`: `<button>` thô (không phải `Button`), `autoFocus`, `border-2 border-current … text-scan-foreground`. Chỉ có khi `dismissable` (tone danger).
- `components/tickee/manual-lookup.tsx`:
  - `SheetContent` `:281-285` (`data-slot="manual-lookup"`). Base trong `components/ui/sheet.tsx:60-64` có `bg-card text-card-foreground dark:border dark:border-stage-line`; lớp phủ `bg-scrim` `:31`;
  - gợi ý `:328`, offline `:333`, đếm `:233` `text-meta`;
  - hàng `:93`: tên `:95` `text-title`, meta `:99` `text-meta`;
  - "Check-in" `:108-112` `variant="primary" size={null} h-11`.
- `app/globals.css`:
  - `:root`: `--stage` `#111209` `:42`, `--stage-foreground` `#F3F5EA` `:43` (dùng chung); `--ink-accent` `:48`; `--focus-on-ink` `:55`; `--scan-*` `:95-100` (không có bản tối).
  - `[data-theme='dark']` `:129`: `--background` `#0B0C08`, `--primary` `#D2FF3F`, `--stage`/`--bar` `#15170F`, `--ink-accent` `#D2FF3F`, `--focus-on-ink` `#D2FF3F`, `color-scheme: dark` `:185`.
  - Không có biến nào giữ `#111209` dưới `data-theme="dark"` mà mang nghĩa nền.
  - `[data-surface='scan-stop']` `:231-233` đặt `--ring`; comment `:230` nói tới `data-theme` của `(checkin)` (chưa có).
  - `--text-scan-result` 40px `:426-429`; `@utility text-scan-result` `:619` thêm font display. Chỉ `scan-result-overlay.tsx` dùng hai token này.
  - `--color-scan-stripe`, `--color-scan-aim-dim`, `--color-scan-danger-foreground` có sẵn, chưa ai dùng.
  - `body` `:696` `overflow-wrap: break-word`.
- Test đang khóa (giữ xanh):
  - `e2e/checkin-scan.spec.ts`:
    - `:198-219`: chạm được, không cuộn ngang;
    - `:285`, `:309`: `scanner-count`;
    - `:294-298`, `:344-351`: tone và câu;
    - `:397`: nút có focus;
    - `:407-434`: lớp phủ trên toast;
    - `:602-606`: offline;
    - `:1104-1180`: 320×568;
    - `:1189-1203`: offline-banner sáng/tối, `rgb(70, 61, 30)`, `rgb(245, 196, 81)`, bo 20px, dải `sticky` nền không trong suốt.
  - `e2e/checkin-lookup.spec.ts`: `:168-173` Sheet đáy; `:222`, `:699` nút cao 44px; `:693-708` 320px.
  - `e2e/theme.spec.ts:450-467`: `scan-stop` đặt `--ring`.
  - `test/button-variants.test.ts:52-53`, `:82-85`: variant các nút.
- Mock: `mockups/key-checkin.html` khung 1–6. Spine thắng mock (dim 28% chứ không phải scrim 60%; tiêu đề 40 chứ không 48).

## Tasks & Acceptance

**Execution:**
- [x] `app/globals.css`:
  - thêm `--scanner-screen: #111209` vào `:root`, không có bản trong `[data-theme='dark']`, kèm `--color-scanner-screen` trong `@theme inline`; comment nêu "nền Màn quét = ink, không đổi theo theme";
  - đổi `--text-scan-result` sang `clamp(32px, 10vw, 40px)`, giữ line-height tỉ lệ `calc(44 / 40)`, letter-spacing, weight;
  - sửa comment `:230` cho đúng.
  -- AC nền `#111209`, tiêu đề cỡ lỏng.
- [x] `app/(checkin)/layout.tsx`:
  - `<main>` thêm `data-theme="dark"`, `data-slot="scanner-screen"` và `bg-scanner-screen text-foreground`, giữ nguyên class cũ;
  - `text-foreground` bắt buộc, vì `body` đã tính `color` theo theme của trang;
  - `globals.css` thêm rule ngoài `@layer`: `body:has([data-slot='scanner-screen']) { background-color: var(--scanner-screen); }`, để phần ngoài cột 480px và vùng kéo quá (overscroll) cũng là mực;
  - sửa comment.
  -- AC layout.
- [x] `app/(checkin)/events/[eventId]/checkin-header.tsx` -- hai `h1` `text-label` → `text-h3`; chevron canh theo dòng 20px (vd. `mt-1 size-5`) -- AC header.
- [x] `components/tickee/scanner-viewport.tsx`:
  - tiêu đề mặc định `text-h3`;
  - nhãn `scanner-count` `text-caption`;
  - dải offline `bg-scanner-screen`;
  - `scanner-camera` `bg-scanner-screen`;
  - `scanner-frame` `rounded-xl border-ink-accent shadow-[0_0_0_9999px_var(--scan-aim-dim)]` (giữ `border-3`, cỡ, vị trí);
  - dòng trạng thái `text-body-sm`.
  -- AC header, khung ngắm, mất mạng.
- [x] `app/(checkin)/events/[eventId]/camera-step.tsx`, `no-access-screen.tsx` -- `text-meta` → `text-body-sm`, `text-headline` → `text-h2`. Nút giữ variant -- AC màn trước camera.
- [x] `components/tickee/scan-result-overlay.tsx`:
  - gốc `data-theme="dark"`; tone `danger` thêm `data-surface="scan-stop"` qua một bản đồ hằng theo `ScanTone`, như `TONE_CLASS`;
  - `TONE_CLASS`: neutral `bg-stage-foreground text-scan-foreground`; danger `bg-scan-danger` + sọc `bg-[image:repeating-linear-gradient(45deg,transparent_0_12px,var(--scan-stripe)_12px_24px)]` (ghi rõ `image:` để Tailwind không đoán nhầm sang màu) + `text-scan-danger-foreground`;
  - icon `size-32`; tiêu đề `text-scan-result hyphens-none wrap-normal` (bỏ `wrap-break-word`);
  - nút "Chạm để quét tiếp" bỏ `text-scan-foreground` để lấy màu chữ của lớp phủ;
  - sửa docblock.
  -- AC lớp phủ.
- [x] `components/tickee/manual-lookup.tsx` -- `SheetContent` thêm `data-theme="dark"`. Meta hàng `text-caption`; gợi ý, đếm, offline `text-body-sm` -- AC Tra tay.
- [x] `e2e/checkin-scan.spec.ts` -- thêm describe `Story 12.6 (light|dark)` (`emulateMedia({ colorScheme })`, `PALETTE` như 12.5) phủ các hàng Matrix "Nền Màn quét" (390 và 1280: điểm ngoài cột 480 cũng `rgb(17, 18, 9)`), "Header", "Màn trước camera" (bốn màn), "Khung ngắm", "Tra tay", "Mất mạng", "OK", "RECENT", "INVALID / ALREADY" (sọc là `background-image` chứa `repeating-linear-gradient`, `outline-color` của nút có focus), "Tiêu đề kết quả" (cỡ tính được ở 390/320/1280; "Bạn vừa check-in" một dòng ở 390 đo bằng `Range.getClientRects()`). Selector theo `data-slot` có sẵn -- Matrix.
- [x] `e2e/checkin-lookup.spec.ts` -- thêm test `Story 12.6 (light|dark)` cho hàng "Tra tay": `data-theme`, nền Sheet `rgb(21, 23, 15)`, meta 12px, "Check-in" nền `rgb(210, 255, 63)` chữ `rgb(17, 18, 9)` -- Matrix.

**Acceptance Criteria:**
- Given app ở chế độ sáng, when mở Màn quét, then không phần tử nào của Màn quét (kể cả portal Tra tay và lớp phủ) lấy màu sáng của app, trừ menu thả của tài khoản (như code).
- Given mọi màn của story, when đối chiếu bảng tương phản DESIGN.md › Colors, then không có cặp màu ngoài bảng hay trong bảng "Cấm".
- Given `git diff 43460705 --stat -- apps/api packages apps/web/lib`, when chạy, then rỗng.

## Implementation Notes

- 17/12/2026, subagent làm theo spec. Diff 12.6: `git diff 43460705 fc2bdd8e` (cây tạm, bỏ spec và sprint-status). Gồm 7 file giao diện và 2 file e2e (chỉ thêm).
- `--scanner-screen` chỉ ở `:root`. Nó được dùng ở `<main>` của layout, `body:has([data-slot='scanner-screen'])`, `scanner-camera` và dải offline.
- Lớp phủ:
  - thêm bản đồ `TONE_SURFACE`;
  - sọc ghi `bg-[image:…]`;
  - nút "Chạm để quét tiếp" lấy màu chữ của lớp phủ, vẫn `rounded-md` như code (dáng nút để 12.14).
- E2e:
  - `checkin-scan.spec.ts` thêm describe `Story 12.6 (light|dark)`, 13 test mỗi chế độ;
  - `checkin-lookup.spec.ts` thêm một test mỗi chế độ.
  - Viền 1.5px của "Tra tay" kiểm trong khoảng 1–1.5px: Chromium làm tròn xuống 1px, như `purchase.spec.ts`.
- Kiểm của subagent:
  - `pnpm typecheck` ✓;
  - `pnpm lint:deps` ✓;
  - web unit 882/882;
  - `pnpm test:e2e` 2146 passed / 32 skipped (đều đã có từ trước ở `ownership-transfer.spec.ts`) / 0 failed;
  - lệnh kiểm phạm vi và lệnh tìm hex đều ra rỗng.
- Sau review (17/12/2026): ba bản vá.
  - Lệnh quét màu sáng của app kiểm thêm `box-shadow`, và có assertion cho nền và hairline của thẻ hướng dẫn camera.
  - Comment `scan-stop` trong `globals.css`.
  - Comment và tên test ghi `text-h3` thay cho "`h3`".
  - Dàn lại một dòng docblock dài trong `scanner-viewport.tsx`.
- Kiểm cuối (17/12/2026, cây `157ef916`):
  - `pnpm typecheck` ✓;
  - `pnpm lint:deps` ✓;
  - web unit 882/882 (66 file);
  - `pnpm test:e2e` (build và cả bộ, hai project): 2146 passed / 32 skipped (có sẵn từ trước) / 0 failed, 13.9 phút; không test nào lúc đỏ lúc xanh;
  - kiểm phạm vi `git diff 43460705 157ef916 --stat -- apps/api packages apps/web/lib`: rỗng;
  - kiểm hex: rỗng.
- Kiểm thủ công trên bản build `next start` có camera thật: chưa làm. Đang ở `main` nên bước 5 bỏ qua mục kiểm thủ công.

## Spec Change Log

## Review Triage Log

Review 17/12/2026. Diff `diff-12-6.patch` (53 kB, cây `fc2bdd8e` so với `43460705`). Verification Gap: không có khoảng trống.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Blind Hunter | Toast và hộp "Đổi mật khẩu" (portal) không vào phạm vi tối: toast nền `--stage` trùng nền mực khi app sáng; hộp đổi mật khẩu sáng trên mực | low | Toast chỉ hiện ở Màn quét khi URL có notice (`notice-toast.tsx`, test 12.1). Toast vẫn có viền `stage-line` như ở mọi trang tối (DESIGN.md › toast: khối mực + viền ink-border). Sonner không nhận `data-surface`. Hộp đổi mật khẩu nằm trong `AccountMenu` (`account-menu.tsx:146`): Quyết định 1 và Never không cho chạm; phương án B của câu hỏi cũng đã ghi hộp này theo theme app | bác |
| 2 | Blind Hunter | Lệnh quét màu sáng của app bỏ qua `box-shadow` (cách `shadow-card` vẽ hairline); thẻ hướng dẫn camera không được kiểm nền và hairline | low | Đúng: `lightAppColorsIn` (`checkin-scan.spec.ts`) và bản chép trong `checkin-lookup.spec.ts` chỉ đọc `background-color`, `color`, `border-*`. Comment test ghi "trên nền surface tối" nhưng không có assertion. Hiện chưa rò, vì dưới `data-theme="dark"` `--border` là `#2B2E22`. Sửa trực tiếp: thêm kiểm `box-shadow` và hai assertion | patch |
| 3 | Blind Hunter | Lệnh quét không bắt được `bg-background` (page-dark) trong Màn quét | low | Hiện không có lỗi: dải offline và `scanner-camera` đã kiểm nền `ink` tường minh. Page-dark là token tối hợp lệ; cấm nó trên cả cây là quyết định spec chưa nêu | bác |
| 4 | Blind Hunter | AC "nút đổi giao diện vẫn đổi theme của app" chưa được kiểm bằng cách bấm nút | false | `emulateMedia` khiến `THEME_SCRIPT` đặt `<html data-theme>` (test có kiểm thuộc tính này). Nút đổi giao diện đặt đúng thuộc tính đó (`lib/theme.ts:50`), và CSS chỉ đọc thuộc tính, không phân biệt ai đặt | bác |
| 5 | Blind Hunter | `data-surface="scan-stop"` không đổi giá trị nào dưới `data-theme="dark"` (`--ring` đã là `#D2FF3F`); comment không nói điều này | low | Đúng: `--ring` tối (focus-dark) trùng `--focus-on-ink` tối. Người dùng không thấy khác, nhưng người đọc code có thể tưởng rule thừa rồi xóa đi. Sửa: thêm comment trong `globals.css` | patch |
| 6 | Blind Hunter | Test chevron chỉ kiểm lại `mt-1` | low | Đúng là test chỉ khẳng định cấu tạo. Chevron hiện vẫn canh giữa (4 + 10 = 28/2); lệch chỉ khi đổi line-height `h3`. Sửa cần đo `getClientRects()`, thêm phức tạp cho một rủi ro hiếm | bác |
| 7 | Blind Hunter | `<html>` giữ `color-scheme: light` nên thanh cuộn gốc sáng trên nền mực | low | Màn quét gần như không cuộn (`min-h-dvh`, cột 480); di động dùng thanh cuộn nổi. Đặt `color-scheme: dark` lên `html` sẽ đổi cả menu thả của tài khoản và toast, vốn theo theme app (Quyết định 1) | bác |
| 8 | Blind Hunter | Dòng trạng thái trên camera còn `text-white`, `bg-black/50`, `bg-black/60`; cặp màu này không có trong bảng tương phản | low | Có từ trước 12.6 (Code Map ghi "như code"). Không phải hex, và nằm trên video camera, không trên nền mực | defer |
| 9 | Blind Hunter | Skeleton, banner lỗi tải, banner gửi lỗi và các trạng thái rỗng/lỗi/offline của Sheet chưa có test màu 12.6 | low | Các phần này nằm trong `data-theme="dark"` nên chỉ lấy token tối, vốn đã kiểm ở 12.2/12.3. Không có class màu sáng cứng; Verification Gap không ghi khoảng trống nào | bác |
| 10 | Blind Hunter | Spec Tra tay chép lại logic quét và bảng màu thay vì dùng chung | low | Đúng là lặp, nhưng chỉ gây hại khi đổi bảng màu (hiếm). Sửa phải tách module, không phải một chỉnh trực tiếp | bác |
| 11 | Blind Hunter | `loadDisplayFont` lấy font từ `h1` của header, không từ tiêu đề kết quả | false | `h1` của header dùng `text-h3`, mà `@utility text-h3` đặt `--font-display` (`globals.css:610-613`), cùng họ font với `text-scan-result`. Test nạp đúng Bricolage | bác |
| 12 | Blind Hunter | Comment và tên test gọi tên Sự kiện là "`h3`", trong khi phần tử là `h1` | low | Đúng: `checkin-header.tsx:19`, docblock `scanner-viewport.tsx`, tên test "tên Sự kiện h3". Sửa trực tiếp sang `text-h3` | patch |
| 13 | Edge Case Hunter | Khi app sáng, `meta theme-color` và `color-scheme` gốc vẫn sáng | low | `theme-color` riêng bị Never loại (AC 12.6; validation-report :235). `color-scheme`: lý do như #7 | bác |
| 14 | Edge Case Hunter | Trình duyệt không hỗ trợ `:has()` sẽ thấy phần ngoài cột 480 sáng | false | Tailwind 4 cần Safari 16.4+, Chrome 111+, Firefox 128+; cả ba đều đã có `:has()` (từ Safari 15.4, Chrome 105, Firefox 121). Trình duyệt cũ hơn vốn không render được giao diện | bác |
| 15 | Edge Case Hunter | Dưới khoảng 301px, hay khi đang dùng font dự phòng, "check-in" gãy ở dấu gạch nối | false | Đo bằng Playwright ngày 17/12 (spec tạm, đã xóa) ở 320/340/360/375/390/414px trên `android-chromium` và `ios-webkit`: "check-in" không tách dòng. Cỡ chữ theo `10vw` nên tỉ lệ chữ/màn giữ nguyên xuống tới 320, và sản phẩm hỗ trợ từ 320px. Tiêu đề header đã nạp Bricolage trước khi có kết quả quét | bác |
| 16 | Edge Case Hunter | Hộp "Đổi mật khẩu" của Owner sáng trên Màn quét | low | Như #1: Quyết định 1 và Never không cho chạm `account-menu.tsx` | bác |
| 17 | Edge Case Hunter | Comment `ScanTone` ở `lib/checkin/scan-view.ts:16` vẫn ghi tone trung tính dùng nền `neutral-subtle` | low | Đúng (`scan-view.ts:16`). Muốn sửa phải chạm file Epic 12 cấm | defer |

## Design Notes

- **Nền `#111209` dưới phạm vi tối.** `--stage` và `--bar` đổi sang `#15170F` dưới `[data-theme='dark']`, nên Màn quét cần biến riêng `--scanner-screen` chỉ khai ở `:root` (validation-report: finding `scanner-screen.background`).
  - Bốn chỗ dùng biến này: `<main>` của layout, `body:has(…)`, `scanner-camera`, dải offline. Trên nền đó, "Tra tay" và chữ của header vẫn lấy token tối (`--foreground` `#F3F5EA` = ink-foreground, `--muted-foreground` `#A6AA97` = ink-muted).
- **Chanh dưới phạm vi tối.** `border-ink-accent` của khung ngắm, nền nút `primary` và vòng focus ra bản tối `#D2FF3F` (ink-accent-dark, brand-dark, focus-on-ink-dark). AC nêu `brand-dark` cho nút; khung ngắm theo cùng phạm vi, chênh không thấy bằng mắt. Chỉ nền là ngoại lệ phải đúng `#111209`.
- **Màu chữ kế thừa.** `body` tính `color` một lần theo theme của trang; con cháu kế thừa giá trị đã tính, không phải biến. Vì vậy khối `data-theme="dark"` nào không tự đặt màu chữ đều phải có `text-foreground`.
  - Layout: thêm.
  - `SheetContent`: đã có `text-card-foreground` trên chính phần tử mang `data-theme`.
  - Lớp phủ: `TONE_CLASS` đã đặt màu.
- **Lớp phủ:**

  ```tsx
  const TONE_SURFACE: Record<ScanTone, string | undefined> = { success: undefined, neutral: undefined, danger: 'scan-stop' };
  // gốc: data-theme="dark" data-surface={TONE_SURFACE[view.tone]}
  danger: 'bg-scan-danger bg-[image:repeating-linear-gradient(45deg,transparent_0_12px,var(--scan-stripe)_12px_24px)] text-scan-danger-foreground',
  ```

  - RECENT dùng `text-scan-foreground` (`#111209`, "chữ trên lớp phủ sáng"), cùng giá trị ink, không đổi theo theme.
  - Vòng focus của nút lấy `--ring` qua `scan-stop` = `--focus-on-ink`, dưới `data-theme="dark"` là `#D2FF3F`: trên `#A8122C` trên 5.75:1 (DESIGN.md:442 tính với `#C6F135`, sáng hơn thì cao hơn).
- **Cỡ tiêu đề:**
  - Đặt `clamp()` thẳng vào `--text-scan-result`. Không chồng `text-[clamp(…)]` lên `text-scan-result`: hai lớp cùng đặt `font-size` thì thứ tự CSS quyết định, giống bẫy `p-*`.
  - `10vw` ở 390px là 39px, ở 320px là 32px; từ 400px trở lên là 40px.
  - `hyphens-none` và `wrap-normal` (Tailwind 4) là lớp tiện ích, thắng `overflow-wrap: break-word` của `body`.
- **Đo "một dòng" trong e2e:**
  - Lấy `Range` trên nút chữ đầu của `scan-result-title`, từ đầu tới hết "check-in".
  - Mọi `getClientRects()` cùng `top` (lệch ≤ 1px) thì đạt.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: pass.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh (gồm `button-variants.test.ts`).
- `pnpm test:e2e` -- expected: 0 failed.
- `git diff 43460705 --stat -- apps/api packages apps/web/lib` -- expected: rỗng.
- `git diff 43460705 -U0 -- apps/web ':(exclude)apps/web/app/globals.css' | grep '^+' | grep -E "#[0-9A-Fa-f]{3,8}\b"` -- expected: rỗng (hex chỉ ở `:root` của `globals.css`).

**Manual checks:**
- Bản build (`next start`) ở 390px và 1280px, app sáng và tối:
  - Màn quét có camera giả;
  - bốn màn trước camera;
  - bốn lớp phủ;
  - Tra tay;
  - offline.
