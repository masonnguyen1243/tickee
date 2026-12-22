---
title: 'Story 12.1: Nền màu, chữ, logo và chế độ tối'
type: 'feature'
created: '2026-12-15'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `apps/web` vẫn mang token bộ "Rạp tối": coral, nền ấm, bóng mềm, bo 10/12/18/20, một font Be Vietnam Pro. Spine "Mực & Chanh" (DESIGN.md 15/12, final) thay toàn bộ nền này. Các story bề mặt 12.2–12.15 đều đứng trên nó.

**Approach:** Thay giá trị token ở `globals.css` bằng frontmatter DESIGN.md: màu sáng/tối, thang chữ 28 token, bo góc, spacing, chiều sâu phẳng. Tên biến và tên class đang dùng giữ nguyên, nên cả app đổi hình mà không phải sửa `className` ngoài các file kê ở Code Map. Ngoài ra:
- nạp thêm Bricolage Grotesque;
- đổi màu logo, favicon, apple icon, ảnh OG;
- giữ nguyên cơ chế `data-theme`.

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web` (EXPERIENCE › Ràng buộc triển khai). Trong `lib/` chỉ đổi hằng màu thuần hiển thị: `THEME_CONFIG.themeColors` và ba hằng `LOGO_*`.
- Giá trị lấy đúng frontmatter DESIGN.md:
  - đủ 83 khóa `colors`;
  - 28 token `typography`;
  - `rounded`, `spacing`.
- Khóa có cặp `-dark` thì đặt ở `[data-theme='dark']`. Khóa không có cặp thì dùng chung cho cả hai chế độ.
- Tên biến CSS và tên class đang có giữ nguyên, chỉ đổi giá trị.
- `className` mới không chứa hex.
- Hành vi theme giữ như code:
  - `THEME_SCRIPT`, `applyTheme`, storage, nghe hệ thống, đồng bộ giữa các tab;
  - không có JS thì hiện sáng và ẩn nút;
  - đổi màu tức thì, không có transition.
- Animation đang có giữ nguyên (`ticket-rise`, `landing-*`, reduced motion).
- Test e2e chỉ được sửa selector hoặc câu chữ. Unit test không sửa.

**Never:**
- Không đổi `FALLBACK_PRIMARY_COLOR` (`lib/organizer/bank-link-sdk.ts`, vẫn `#FF4D6A`, N13).
- Không chạm `lib/checkin/scan-view.ts`, `lib/organizer/nav.ts`, `apps/api`, `packages/contracts`.
- Không đổi `app/manifest.ts` (`#1C1416` giữ như code). Câu hỏi về nó ghi vào EXPERIENCE › Open items (N15).
- Không đổi tên `text-meta` / `text-headline` / `text-amount` ở file đang dùng. Việc đổi tên thuộc 12.4–12.13, còn 12.14 xóa alias.
- Không làm phần của story sau:
  - `data-surface`, vòng focus 3px, biến thể nút: 12.2;
  - restyle component: 12.3 trở đi;
  - hex rời ở Landing: 12.7;
  - gắn bảy khóa `*-dark` của component: 12.4 và story Dashboard.
- Không tải thêm file font cho ảnh OG. Ảnh OG giữ Be Vietnam Pro trong `assets/fonts`, chỉ đổi màu.
- Không commit, không tạo branch hay PR (Mason commit cả lượt Epic 12).

**Quyết định (Mason, 15/12/2026):**
- Assertion màu trong e2e (27 dòng ở `theme.spec.ts`, `theme-toggle.spec.ts`, `purchase.spec.ts`, `checkin-invite.spec.ts`): chỉ đổi giá trị mong đợi sang token mới. Phần tử, thuộc tính và kiểu kiểm giữ nguyên. Tên test hay chú thích có chữ "coral" được đổi chữ cho khớp. Mỗi dòng đổi ghi vào Implementation Notes.

**Quyết định sau review (Mason, 16/12/2026):**
- `e2e/public-event.spec.ts`: duyệt đổi `isCoral` thành `isLime` (cùng điểm ảnh (40, 20), cùng ngưỡng 60; điều kiện "đỏ và xanh lá đều trội xanh lam") và đổi tên `OG_CORAL`/`coral` cùng chú thích. Quầng chanh của ảnh OG Sự kiện không ảnh giữ alpha 60% như code.
- Thêm test e2e mới để ghim AC của story này: font Bricolage và cỡ, line-height của token chữ (`text-headline` 28/34, `text-display` 44 dưới 768px, 64 từ 768px), Wordmark (màu icon và chữ ở sáng, tối và `tone="stage"`, icon 30px, chữ Bricolage 24), `shadow-card` là hairline 1px `--border` ở sáng và tối, thứ tự lớp (lớp phủ quét trên toast, toast trên Sheet/Dialog), màu apple icon và ảnh OG Landing. Không sửa assertion có sẵn.

</frozen-after-approval>

## Code Map

- `apps/web/app/globals.css`:
  - `:root` / `[data-theme='dark']`: khối biến shadcn và Tickee.
  - `@theme inline`: các khai báo `--color-*`.
  - `@theme`: font, `--text-*`, `--radius-*`, `--spacing-*`.
  - `@layer base`: `body`, `input`.
  - Không đụng các khối `landing-*`, `scrollbar-balance`, `--purchase-bar-clearance`, reduced motion.
- `apps/web/app/layout.tsx`: hiện chỉ có `Be_Vietnam_Pro` 400/500/700, `variable: '--font-sans'`, gắn class vào `<html>`.
  - next/font có Bricolage Grotesque với subset `vietnamese` và các trục `opsz`, `wdth`, `wght` (đã đọc `font-data.json` của next 16.4.6).
- `apps/web/lib/theme.ts:18`: `themeColors: { light: '#F7F3F2', dark: '#0B0809' }`.
- `apps/web/lib/logo-mark.ts:16-18`: `LOGO_CORAL`, `LOGO_BRAND_TEXT` (không ai import), `LOGO_STAGE`.
- `apps/web/app/icon.svg`: favicon SVG, `<style>` có nhánh `prefers-color-scheme`.
- `apps/web/app/apple-icon.tsx`: dùng `LOGO_STAGE` làm nền, `LOGO_CORAL` cho icon.
- `apps/web/app/(landing)/opengraph-image.tsx`: dùng `LOGO_*`, cùng `FOREGROUND` `#FFF7F8` và `MUTED` `#C9BDBF`.
- `apps/web/app/(public)/e/[slug]/opengraph-image.tsx:31-44`:
  - `STAGE`, `STAGE_FALLBACK`, `CORAL`, `FOREGROUND`, `MUTED`;
  - `SHADE` dùng `rgba(28,20,22,…)` (chính là `#1C1416`).
  - Không đụng phần tải ảnh, `sharp`, fallback.
- `apps/web/components/tickee/wordmark.tsx`:
  - `Wordmark` có `text-title font-bold lowercase`;
  - icon `size-7` với `text-brand-text`, hoặc `text-primary` khi `tone="stage"`.
  - `LogoMark` vẽ bằng `currentColor`.
- `apps/web/components/ui/input.tsx`: chú thích còn nhắc `text-input`.
- Thứ tự lớp:
  - `components/tickee/purchase-bar.tsx`: `z-40`;
  - Dialog, Sheet và menu trong `components/ui/*`: `z-50`;
  - `components/ui/sonner.tsx`: CSS của sonner đặt `z-index: 999999999`, component đã có prop `style`;
  - `components/tickee/scan-result-overlay.tsx:59`: `z-50`, nằm dưới toast, sai thứ tự DESIGN.
- `apps/web/e2e/{theme,theme-toggle,purchase,checkin-invite}.spec.ts`: 27 dòng assertion màu của bộ cũ, xử lý theo Quyết định trong khối frozen.
- `_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md` › Open items › [NOTE FOR UX]: mã tiếp theo là N15.
- Số liệu nền, đo ngày 15/12:
  - `text-meta` 237 chỗ, `text-headline` 24, `text-amount` 2, `text-display` 2.
  - Chỉ có một chỗ dùng tiền tố: `md:text-title`.
  - `shadow-card` có 88 chỗ, không chỗ nào kèm `border`.
  - `rounded-2xl`, `rounded-xs` chưa ai dùng.
  - `text-primary` chỉ nằm trên nền stage, `bg-stage` hoặc `bg-bar`. Chanh không rơi lên nền sáng.
  - Không heading nào có `truncate`, `line-clamp` hay `overflow-hidden`.
  - Chỉ hai chỗ `uppercase` ngoài eyebrow: tên chủ tài khoản ở `linked-view.tsx` và `event-payout-account.tsx`, thuộc 12.12.
  - Không có sticker xoay trong Checkout, Trang Đơn hay Dashboard (chỉ có chevron `rotate-180`).
- Bảy khóa `*-dark` của component trỏ tới `on-brand`, `page-dark`, `hover-dark`. Các biến đích đã có sẵn (`--primary-foreground`, `--background` tối, `--accent` / `--hover` tối), nên không cần biến mới.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/app/globals.css` -- Viết lại khối màu.
  - Ánh xạ shadcn theo DESIGN › Colors › Ánh xạ biến shadcn. `--input` lấy `input-border`, không trùng `--border` nữa.
  - Biến Tickee theo bảng Biến riêng Tickee. `--btn-on-light-bg/-fg`: sáng là `ink` / `ink-accent`, tối là `text-dark` / `page-dark`.
  - Biến mới: `--ink-accent`, `--focus-on-ink`, `--focus-on-brand`, `--scan-danger-foreground`, `--scan-stripe`, `--scan-aim-dim`, `--pastel-*`, `--chart-*`, `--hover`, `--scrim`, `--duotone-{shadow,mid,highlight}`, `--halftone-dot`. Mỗi biến có `--color-*` trong `@theme inline`, để 83 khóa đều có biến.
  - `--elevation-card: 0 0 0 1px var(--border)` chỉ khai ở `:root`, bỏ bản tối.
  - Sửa chú thích đầu file theo "Mực & Chanh".
  - -- Nền cho mọi story sau.
- [x] `apps/web/app/globals.css` -- `@theme`: chữ, bo góc, spacing.
  - Thêm `--font-display` (fallback hệ thống).
  - Thay các `--text-*` bằng 28 token. Mỗi token có `--line-height` là tỉ lệ không đơn vị `calc(lh / size)`, cùng `--letter-spacing` và `--font-weight`. `display-light` chỉ là `@utility`, vì không có cỡ chữ.
  - `@utility text-<token>` gắn `font-family: var(--font-display); font-optical-sizing: auto` cho họ Bricolage: `display-*`, `wordmark`, `h1`–`h3`, `price`, `total`, `figure`, `figure-lg`, `stamp`, `scan-result` và alias.
  - Gắn `font-family: var(--font-mono)` cho `code` và `code-sm`.
  - `@apply tabular-nums` cho `price`, `total`, `figure`, `figure-lg`, `display-stat`, `code`, `code-sm`, `amount`. Thêm `lining-nums` cho `figure`, `figure-lg`, `display-stat`, `amount`.
  - Dưới `md` (`@media (width < 48rem)`), `display-xl`, `display`, `display-stat` lấy cỡ, line-height và letter-spacing của `display-sm`.
  - Alias tạm, chú thích "alias tạm, xóa ở Story 12.14": `text-meta` = `body-sm`, `text-headline` = `h2`, `text-amount` = `figure-lg`. Bỏ `--text-input`; rule `input, select, textarea` chuyển sang `--text-body`.
  - `--radius-xs` 8 … `--radius-2xl` 28, `--radius` 12.
  - Đủ token `spacing`: đổi giá trị biến đang có và thêm biến mới theo AC 12.1.
  - -- AC chữ, bo góc, khoảng cách.
- [x] `apps/web/app/layout.tsx` -- Thêm `Bricolage_Grotesque({ subsets: ['vietnamese','latin'], axes: ['opsz','wdth'], variable: '--font-display', display: 'swap' })`. Be Vietnam Pro thêm weight `600`. `<html>` mang cả hai `variable`. -- Font.
- [x] `apps/web/lib/theme.ts` -- `themeColors: { light: '#F5F5F0', dark: '#0B0C08' }`, sửa chú thích. -- `meta theme-color` bằng `--background`.
- [x] `apps/web/lib/logo-mark.ts` -- `LOGO_CORAL` thành `#C6F135` (`ink-accent`), `LOGO_BRAND_TEXT` thành `#111209` (`text`), `LOGO_STAGE` thành `#111209` (`ink`). Path giữ nguyên, sửa chú thích. -- Logo nền mực, icon chanh.
- [x] `apps/web/app/icon.svg` -- Tô `#111209`, khi `prefers-color-scheme: dark` thì `#D2FF3F`. -- Favicon.
- [x] `apps/web/app/apple-icon.tsx`, `apps/web/app/(landing)/opengraph-image.tsx`, `apps/web/app/(public)/e/[slug]/opengraph-image.tsx` -- Đổi giá trị hằng:
  - `FOREGROUND` = `ink-foreground` `#F3F5EA`, `MUTED` = `ink-muted` `#A6AA97`;
  - `STAGE` = `ink` `#111209`, `STAGE_FALLBACK` = `duotone-mid` `#2A3410`, `CORAL` = `ink-accent` `#C6F135`;
  - `SHADE` sang `rgba(17,18,9,…)`, giữ các mức alpha.
  - Sửa chú thích "coral". Logic tải và dựng ảnh giữ nguyên. -- Nền mực, icon chanh.
- [x] `apps/web/components/tickee/wordmark.tsx` -- Chữ dùng `text-wordmark lowercase`, icon `size-7.5` (30px).
  - Tone mặc định: chữ `text-foreground`; icon `text-foreground` ở sáng, `dark:text-ink-accent` ở tối.
  - `tone="stage"`: chữ `text-stage-foreground`, icon `text-ink-accent`.
  - Sửa chú thích. -- Logo mực trên nền sáng, chanh trên mực hoặc ở chế độ tối.
- [x] `apps/web/components/ui/input.tsx` -- Chú thích `text-input` đổi thành `text-body`. -- Alias.
- [x] `apps/web/components/ui/sonner.tsx`, `apps/web/components/tickee/scan-result-overlay.tsx` -- Toaster nhận `zIndex: 60` qua `style`, lớp phủ quét đổi `z-50` thành `z-[70]`. -- Thứ tự lớp: nội dung → purchase-bar (40) → Sheet/Dialog (50) → toast (60) → scan-result-overlay (70).
- [x] `apps/web/e2e/theme.spec.ts`, `apps/web/e2e/theme-toggle.spec.ts`, `apps/web/e2e/purchase.spec.ts`, `apps/web/e2e/checkin-invite.spec.ts` -- Đổi giá trị màu mong đợi theo Quyết định: biến hoặc thuộc tính đang kiểm lấy giá trị mới.
  - Ví dụ: `--primary` sáng `#C6F135`, tối `#D2FF3F`; `ticket-card` tối có nền `surface-dark` `rgb(21, 23, 15)`; viền chip là `ink-accent` `rgb(198, 241, 53)`.
  - Giá trị lấy từ trình duyệt sau khi đổi token, đối chiếu với frontmatter.
  - -- e2e xanh mà không làm yếu phần kiểm.
- [x] `EXPERIENCE.md` › Open items › [NOTE FOR UX] -- Thêm N15: `app/manifest.ts` (`background_color`, `theme_color` `#1C1416` của bộ cũ) chưa có trong spine; 12.1 giữ như code; đề xuất `{colors.ink}`.

**Acceptance Criteria:**
- Given app chạy, ở sáng và ở tối, when đọc `getComputedStyle(document.documentElement)`, then đủ 83 khóa có biến mang đúng giá trị frontmatter. Biến shadcn và Tickee khớp hai bảng ánh xạ của DESIGN › Colors.
- Given trình duyệt đọc `meta theme-color`, when đổi Sáng ↔ Tối bằng nút hoặc theo hệ thống, then giá trị bằng `--background`: `#F5F5F0` ở sáng, `#0B0C08` ở tối. Lựa chọn lưu và đồng bộ giữa các tab như cũ.
- Given một phần tử có `text-h2` hoặc `text-headline`, when render, then font là Bricolage Grotesque, cỡ 28px, line-height 34px. `body`, nhãn và nút vẫn dùng Be Vietnam Pro; ô nhập là 16px.
- Given viewport dưới 768px, when phần tử có `text-display`, then cỡ chữ là 44px. Từ 768px trở lên thì 64px.
- Given một thẻ có `shadow-card`, when render ở sáng hoặc tối, then `box-shadow` là hairline 1px màu `--border`, không có bóng mờ.
- Given header công khai ở sáng, when hiện `Wordmark`, then icon và chữ màu `#111209`, chữ Bricolage 24/800, icon 30px. Ở tối hoặc khi `tone="stage"`, icon là chanh và chữ là `ink-foreground`. Tên truy cập "Tickee — Trang chủ" giữ nguyên.
- Given `scan-result-overlay` đang mở và có toast, when hiện, then lớp phủ nằm trên toast. Toast nằm trên Sheet/Dialog.
- Given tìm trong `globals.css`, `lib/theme.ts`, `lib/logo-mark.ts`, `app/icon.svg`, `app/apple-icon.tsx` và hai file OG, when tìm `#FF4D6A`, `#CF2147`, `#1C1416`, `#F7F3F2`, `#0B0809`, `#FFF7F8`, `#C9BDBF` (không phân biệt hoa thường) và `rgba(28,20,22`, then không còn chỗ nào. `FALLBACK_PRIMARY_COLOR` vẫn là `#FF4D6A`.

## Implementation Notes

**Màu (`globals.css`).** Mọi biến khai bằng hex của frontmatter (không `var()` lồng), để phạm vi `data-theme="dark"` cục bộ (12.6) tự lấy đúng giá trị. Đã đọc `getComputedStyle(document.documentElement)` ở sáng và tối: đủ 83 khóa khớp frontmatter (bản build viết `#FFFFFF` thành `#FFF`, cùng màu). `--elevation-card` chỉ ở `:root` (giữ tên biến cũ). Sau review (Triage #9), `--shadow-card` trong `@theme inline` khai thẳng `0 0 0 1px var(--border)` thay cho `var(--elevation-card)`: biến tùy biến chứa `var()` được tính ở `<html>`, còn khai thẳng thì `--border` tính tại phần tử. Đo: thẻ `shadow-card` bọc trong `data-theme="dark"` (chèn bằng devtools) trên trang sáng ra viền `rgb(43, 46, 34)`; trang sáng và tối vẫn `rgb(220, 221, 210)` / `rgb(43, 46, 34)`. Riêng ai đọc thẳng `var(--elevation-card)` vẫn nhận màu viền của `<html>`.

**Display dưới `md`.** Không đặt `@media` trong `@utility text-display*`: Tailwind 4.3.3 xuất rule cỡ chữ của theme *sau* rule của `@utility` cùng tên (sắp theo thuộc tính, `font-family` trước `font-size`), nên `@media` trong `@utility` bị đè. Thay bằng `@media (width < 48rem) { :root { --text-display*: var(--text-display-sm…) } }`. Đo: `text-display` 44/44 ở 390px, 64/66 ở 1280px. Hai rule vẫn cùng class nên ý của Design Notes giữ nguyên.

**Biến theme chỉ xuất khi dùng.** `--text-h2`, `--radius-2xl`, `--spacing-qr-plate`… chưa có trong CSS build vì chưa file nào dùng class tương ứng; Tailwind sinh khi story sau dùng. Biến màu ở `:root` luôn có.

**Wordmark và tailwind-merge.** `cn()` (`lib/utils.ts`) chỉ biết 14 cỡ chữ cũ; `text-wordmark` bị coi là màu và bị `text-foreground` gộp mất. Spec không cho sửa `lib/utils.ts`, nên `text-wordmark lowercase` đặt trên `<span>` chữ "tickee" bên trong, màu nằm ở khung. `LogoMark` đổi cỡ mặc định thành `size-7.5` (chỉ `Wordmark` dùng). Story sau dùng `text-h2`, `text-body-sm`… cùng màu `text-*` trong `cn()` sẽ gặp lỗi tương tự cho tới khi `lib/utils.ts` đăng ký đủ 28 token.

**Dòng e2e đã đổi (Quyết định 15/12; chỉ giá trị mong đợi, phần tử, thuộc tính và kiểu kiểm giữ nguyên).**
- `theme.spec.ts`:
  - 14–18 `--background` `#F5F5F0`, `--foreground` `#111209`, `--primary` `#C6F135`, `--ring` `#4A6600`, `--brand-text` `#4A6600`.
  - 19 nền `body` `rgb(245, 245, 240)`.
  - 20 chú thích; 21–22 `kit-button-primary-on-light` nền `rgb(17, 18, 9)`, chữ `rgb(198, 241, 53)` (button-ink).
  - 27 chữ ô nhập `rgb(17, 18, 9)`.
  - 36–39 tối: `--background` `#0B0C08`, `--foreground` `#F3F5EA`, `--primary` `#D2FF3F`, `--ring` `#D2FF3F`.
  - 40 nền `body` tối `rgb(11, 12, 8)`.
  - 41 chú thích (bỏ "coral"); 42–43 nút tối nền `rgb(243, 245, 234)`, chữ `rgb(11, 12, 8)`.
  - 49 chữ ô nhập tối `rgb(243, 245, 234)`.
  - 90 `outline-color` `rgb(74, 102, 0)` (`--ring` sáng). Độ dày, offset 2px giữ (12.2 đổi).
- `theme-toggle.spec.ts`: 16 `BACKGROUND` `#F5F5F0` / `#0B0C08`; 239 `rgb(245, 245, 240)`.
- `purchase.spec.ts`:
  - 1183 `ticket-card` tối `rgb(21, 23, 15)` (`surface-dark`).
  - 1292 chú thích (bỏ "coral"); 1293 chữ chip `rgb(198, 241, 53)`; 1294 viền chip `rgb(198, 241, 53)` (`ink-accent`, không còn 50%).
  - 1407 chữ chip `rgb(198, 241, 53)`.
  - 1505 tên test "nút chính coral" → "nút chính button-ink bản tối"; 1515 nền nút "Thanh toán" tối `rgb(243, 245, 234)`.
- `checkin-invite.spec.ts`: 833 thanh tổng `track` `rgb(43, 46, 34)`, `fill` `rgb(198, 241, 53)`; 844 thanh Hạng vé sáng `rgb(234, 234, 226)` / `rgb(17, 18, 9)`; 857 phần đầy tối `rgb(210, 255, 63)`.

**Ngoài danh sách 27 dòng — Mason đã duyệt 16/12 (Quyết định sau review).** `public-event.spec.ts` kiểm điểm ảnh quầng sáng của ảnh OG không ảnh (`isCoral`: đỏ trội xanh lá hơn 60). Hằng `CORAL` thành chanh theo spec nên điểm ảnh ra `rgb(108, 132, 32)` và 3 test × 2 project đỏ. Đã áp cùng quy tắc của Quyết định: cùng điểm ảnh (40, 20), cùng kiểu kiểm một ngưỡng 60, chỉ đổi màu mong đợi sang chanh (`isLime`: đỏ và xanh lá đều trội xanh lam hơn 60); đổi tên `OG_CORAL`/`isCoral`/`coral` và ba chú thích "coral". Dòng 82–85, 346–349, 406, 431–432.

**Sửa sau review (16/12).**
- Tiêu đề Landing (Triage #8, #14): hai khung `overflow-hidden` thêm `pt-[0.2em] -mt-[0.2em]`. Đo trên bản build (canvas `measureText().actualBoundingBoxAscent` so với mép trên khung, baseline đo bằng phần tử 0×0 `vertical-align: baseline`): trước sửa dòng "tiền về thẳng…" bị cắt 6.55px ở 390px và 6.54px ở 1280px; sau sửa 0px. Baseline hai dòng giữ nguyên (196/244 ở 390px, 237/316.59 ở 1280px), có và không có reduced motion; `landing-rise` không đổi.
- Bricolage (Triage #11): thêm `fallback` như Be Vietnam Pro. CSS build: `--font-display: "Bricolage Grotesque", system-ui, -apple-system, Segoe UI, Roboto, sans-serif`.
- Test e2e mới (Quyết định sau review), mỗi test ghi AC nó ghim:
  - `theme.spec.ts`: `text-headline` Bricolage 28/34, `text-display` 44/44 → 64/66 khi rộng 1280px, Bricolage đã tải; toast nằm trên Sheet đang mở (`elementFromPoint` tại tâm toast; bật `pointer-events` trên toaster vì Sheet modal tắt nó ở `body`); Wordmark header sáng (icon và chữ `rgb(17, 18, 9)`, icon 30px, chữ Bricolage 24/800), tối (icon `rgb(210, 255, 63)`, chữ `rgb(243, 245, 234)`), `tone="stage"` ở sáng (icon `rgb(198, 241, 53)`); `shadow-card` chỉ một lớp có màu `rgb(220, 221, 210) 0px 0px 0px 1px` (sáng) / `rgb(43, 46, 34) 0px 0px 0px 1px` (tối).
  - `checkin-scan.spec.ts`: lớp phủ quét nằm trên toast (toast từ `?notice=consent-declined`, `elementFromPoint` tại tâm toast trước và sau khi lớp phủ đỏ hiện).
  - `landing.spec.ts`: apple icon 180×180 và ảnh OG Landing 1200×630, góc là mực `#111209`, điểm trên biểu tượng vé là chanh `#C6F135` (sai số 3 mỗi kênh).

**Không làm (thuộc story sau), ghi để theo dõi.** Lớp phủ quét tone `danger` vẫn `text-scan-foreground`, nay là mực `#111209` trên `scan-invalid` `#A8122C` (khoảng 2.5:1) cho tới khi 12.6 đổi sang `text-scan-danger-foreground`.

- Quy trình (16/12/2026): intent_gap Triage #1–#5, #13, #15, #16 sửa tại chỗ thay cho revert, Mason chọn.

## Spec Change Log

## Review Triage Log

Lượt 1 (16/12/2026). VG = Verification Gap, BH = Blind Hunter, EC = Edge Case Hunter.

| # | Nguồn | Vị trí | Phát hiện | Verdict | Route | Bằng chứng |
|---|---|---|---|---|---|---|
| 1 | VG | `layout.tsx`, `globals.css` `@utility text-*`, `@media (width < 48rem)` | Không e2e nào kiểm font Bricolage, cỡ 28/34 của `text-headline`, `text-display` 44 ↔ 64 | medium | intent_gap | Gap đã kiểm sẵn: grep e2e chỉ có `font-family` của `body` và ô nhập 16px. Khối frozen chỉ cho sửa selector/câu chữ, không nói tới test mới. |
| 2 | VG | `wordmark.tsx` | Không e2e nào kiểm màu, cỡ 30px, chữ Bricolage 24 của Wordmark | medium | intent_gap | Bốn test chạm wordmark chỉ kiểm chữ hoặc có mặt. Cùng câu hỏi với #1. |
| 3 | VG | `scan-result-overlay.tsx`, `sonner.tsx` | Không e2e nào kiểm thứ tự lớp overlay (70) > toast (60) > Dialog (50) | low | intent_gap | Không có `z-index`/`elementFromPoint` với toast. Cùng câu hỏi với #1. |
| 4 | VG | `globals.css` `--elevation-card` | Không e2e nào kiểm `box-shadow` hairline của `shadow-card` | medium | intent_gap | Không test nào đọc `box-shadow`. Cùng câu hỏi với #1. |
| 5 | VG | `app/apple-icon.tsx`, `app/(landing)/opengraph-image.tsx` | Không e2e nào kiểm màu apple icon và ảnh OG Landing | low | intent_gap | Chỉ ảnh OG Sự kiện có test điểm ảnh. Cùng câu hỏi với #1. |
| 6 | VG | `lib/utils.ts:8-25` | Danh sách cỡ chữ của tailwind-merge chưa có 25 token mới | medium | defer | `cn('text-h2','text-foreground')` mất cỡ chữ (EC đã chạy). Chưa chỗ nào bị (Wordmark tách thẻ). Intent frozen chỉ cho sửa `themeColors` và `LOGO_*` trong `lib/`. Story nhận: 12.2. |
| 7 | VG | `scan-result-overlay.tsx:17` | Lớp phủ "dừng lại" chữ mực trên đỏ, khoảng 2.5:1 | medium | reject (ngoài phạm vi) | Intent frozen: không làm phần story sau. 12.6 AC đã ghi chữ, icon và nút "Chạm để quét tiếp" màu `on-scan-invalid`. Cả epic commit một lần (Design Notes › Trạng thái trung gian). |
| 8 | VG | `app/(landing)/page.tsx:126-133` | Tiêu đề Landing: dấu chồng có thể bị cắt trong khung `overflow-hidden` | medium | patch | Đo trên bản build: dòng "tiền về thẳng" bị cắt 6.5px ở 390px (44/44, ẳ cao 42.5 trên chỗ 36) và ở 1280px (72/75.6). Tiền đề Code Map "không heading nào có overflow-hidden" sai. |
| 9 | BH | `globals.css:109,244` | `--elevation-card` tính `var(--border)` ở `<html>`, phạm vi `data-theme`/`data-surface` lồng giữ viền ngoài | low | patch | Biến tùy biến chứa `var()` được tính tại phần tử khai báo. 12.2 (`data-surface` đặt `--border`) và 12.6 (`data-theme` tối cục bộ, `camera-step.tsx` có `shadow-card`) sẽ lệch. Sửa: `--shadow-card` khai thẳng `0 0 0 1px var(--border)`. |
| 10 | BH | `scan-result-overlay.tsx:17,83` | Như #7 | medium | reject (ngoài phạm vi) | Như #7. |
| 11 | BH | `layout.tsx` Bricolage | Thiếu `fallback`, `--font-display` không có họ chung | medium | patch | CSS build: `--font-display:"Bricolage Grotesque", "Bricolage Grotesque Fallback"` (biến của next/font ngoài layer, đè `@theme`). Máy không có Arial (Android, Linux) rơi về font mặc định khi đang swap hoặc tải lỗi. Be Vietnam Pro đã có `fallback`. |
| 12 | BH | `lib/utils.ts` | Như #6 | medium | defer | Như #6. |
| 13 | BH | `e/[slug]/opengraph-image.tsx` | Quầng chanh 60% nằm sau logo: icon chanh khoảng 2.6:1, chữ khoảng 3:1 | low | intent_gap | Tính từ điểm ảnh test đo `rgb(108,132,32)` và tâm quầng. Giảm quầng sẽ làm `isLime` ở (40, 20) đỏ, nên phải đổi điều kiện test, việc khối frozen cấm. |
| 14 | BH | `app/(landing)/page.tsx` | Như #8 | medium | patch | Như #8. |
| 15 | BH | `e2e/public-event.spec.ts` | Sửa ngoài 27 dòng đã duyệt, kiểu kiểm đổi từ một sang hai điều kiện | medium | intent_gap | Quyết định chỉ liệt kê bốn file. Hằng `CORAL` thành chanh theo spec nên `isCoral` đỏ ở 3 test × 2 project. |
| 16 | BH | e2e | Không có test tự động cho AC mới | medium | intent_gap | Như #1–#5. |
| 17 | BH | `ui-kit.tsx` | `/ui-kit` không hiện token mới nên AC3 (`text-h2`) không kiểm được | false | reject | AC3 là "`text-h2` hoặc `text-headline`". `text-headline` (= h2) đã đo Bricolage 28/34. Tailwind sinh `text-h2` khi có người dùng (Design Notes, đã thử). `/ui-kit` thuộc 12.15. |
| 18 | BH | `components/ui/input.tsx` | Chú thích nửa cũ nửa mới | false | reject | "Nền `surface-sunken`" đúng với code hiện tại (`bg-muted`, 12.3 restyle). "`--input` là màu viền ô nhập" đúng với token. |
| 19 | BH | `lib/logo-mark.ts`, hai file OG | Tên hằng `CORAL`/`LOGO_CORAL` sai nghĩa; `LOGO_BRAND_TEXT` không ai dùng | low | reject (ngoài phạm vi) | epics 12.1 AC: hằng "giữ tên, đổi giá trị". Chú thích `logo-mark.ts` đã ghi tên cũ giữ nguyên. `LOGO_BRAND_TEXT` không ai import từ trước. |
| 20 | BH | `globals.css` `--ring` | Vòng focus ô-liu trên khối mực ở sáng khoảng 2.86:1 | medium | reject (ngoài phạm vi) | Vòng focus và `focus-on-ink` theo bề mặt là 12.2 (AC "màu vòng theo bề mặt"). Cả epic commit một lần. |
| 21 | BH | `app/global-error.tsx` | Trang lỗi gốc không có biến hai font | low | reject | Có từ trước (Be Vietnam Pro đã thiếu). `globals.css` vẫn nạp nên rơi về chồng font hệ thống của `@theme`. Hiếm gặp, sửa phải tách font ra module dùng chung. |
| 22 | EC | `scan-result-overlay.tsx:17,83` | Như #7 | medium | reject (ngoài phạm vi) | Như #7. |
| 23 | EC | `globals.css` focus trên stage/bar | Như #20 | medium | reject (ngoài phạm vi) | Như #20. |
| 24 | EC | `lib/utils.ts:9-24` | Như #6 | medium | defer | Như #6. |
| 25 | EC | `countdown-chip.tsx:53` | `surface="light"` có viền chanh trên nền sáng | false | reject | Chỉ `order-payment.tsx:132` dùng `CountdownChip`, không truyền `surface` (mặc định `stage`). |
| 26 | EC | `components/ui/input.tsx:17` | `border-transparent`, token `input-border` không được vẽ | medium | reject (ngoài phạm vi) | Ô nhập là 12.3. |
| 27 | EC | `layout.tsx:24-29` | Như #11 | medium | patch | Như #11. |
| 28 | EC | `globals.css:466-585` | Token Be Vietnam lồng trong phần tử token Bricolage thừa hưởng font Bricolage | maybe-false | reject | Grep các phần tử `text-headline/amount/total/display/scan-result` không thấy token Be Vietnam lồng bên trong (chỉ là phần tử anh em). Nếu có thì chỉ low. |
| 29 | EC | `globals.css:452-464` | `sm:text-display` ở 640–767px ra 44px | false | reject | DESIGN: dưới `md` các token display lấy cỡ `display-sm`. 640–767 thuộc dưới `md`. |
| 30 | EC | `app/(landing)/page.tsx` | Như #8 | medium | patch | Như #8. |
| 31 | EC | `purchase-bar.tsx:38` | `text-total` 19 → 28px/800: tổng 7 chữ số không vừa ở 320px | medium | defer | Đo Bricolage 800 28px: "1.500.000đ" 142px, "12.500.000đ" 158px, chỗ khoảng 118px (cũ 19px: 113px). Purchase-bar là 12.4 (UX-DR71), intent frozen không cho restyle sớm. Story nhận: 12.4. |
| 32 | EC | `lib/organizer/bank-link-sdk.ts:32-41` | Cửa sổ liên kết ngân hàng nhận nút chanh | medium | reject (ngoài phạm vi) | N13 đang mở. epics 12.1 AC và 12.12 AC giữ `readPrimaryColor()`/`FALLBACK_PRIMARY_COLOR` như code. |
| 33 | EC | `lib/utils.ts:15` | Còn `input` trong nhóm cỡ chữ dù đã bỏ `--text-input` | low | defer | Cùng gốc với #6. |
| 34 | EC | `wordmark.tsx:26` | `className` của Wordmark không còn đổi được cỡ chữ | false | reject | Năm chỗ dùng `<Wordmark>` không truyền `className`. |
| 35 | EC | `countdown-chip.tsx:53` (claim) | Như #25 | false | reject | Như #25. |

Giải quyết intent_gap (Mason, 16/12/2026, sửa tại chỗ): #13 và #15 duyệt giữ như code (`isLime`, quầng 60%); #1–#5 và #16 thêm e2e mới theo "Quyết định sau review". Defer #6/#12/#24/#33 → 12.2, #31 → 12.4 (đã ghi `deferred-work.md`).

## Design Notes

- **Font theo token bằng `@utility`.** Theme `--text-*` của Tailwind 4 không mang được font-family. Đã thử với `@tailwindcss/postcss` 4.3.3: `@utility text-h1 { font-family: … }` cạnh `--text-h1` thì hai rule gộp vào cùng một class, có cả bản có tiền tố (`md:text-h1`). `font-sans` ghi rõ vẫn thắng vì được xếp sau. Vì vậy chữ Bricolage tự áp ở 26 chỗ `text-headline` / `text-amount` / `text-display` / `text-total` / `text-scan-result` mà không phải sửa file nào.

  ```css
  @utility text-figure { font-family: var(--font-display); font-optical-sizing: auto; @apply tabular-nums lining-nums; }
  ```

- **Line-height không đơn vị.** Frontmatter ghi line-height bằng px. Token dùng tỉ lệ `calc(26 / 16)`, ra đúng số px ở cỡ của token và co theo khi phần tử con đổi cỡ (`body` truyền xuống). Cách này giống cách Tailwind khai thang mặc định.
- **Display dưới `md`.** Chỉ ba token lớn hơn `display-sm` thu về `display-sm`. `display-xs` (34px) giữ nguyên, vì "thu về" 44 sẽ làm nó to ra.
- **Quy tắc "mọi màn".** `tabular-nums` / `lining-nums` nằm trong token số. Không heading nào đang bị cắt. Chữ hoa của eyebrow do từng story bề mặt đặt (12.4–12.13 nhắc lại quy tắc cho component của mình), nên token `eyebrow` không ép `uppercase`. Nếu ép, eyebrow tên BTC ở `page-heading` và eyebrow Landing sẽ thành chữ hoa trước khi story của chúng quyết. 12.14 soát cả app.
- **Trạng thái trung gian.** Sau 12.1, component chưa restyle (nút bo `rounded-md`, focus 2px, `--primary` chanh trên nút) trông lẫn hai bộ cho tới 12.2–12.13. Cả epic commit một lần nên trạng thái này không ra production.

## Verification

**Commands:**
- `pnpm typecheck` (gốc repo) -- expected: không lỗi.
- `pnpm test` -- expected: mọi unit test qua; không file unit test nào bị sửa.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm test:e2e` (gốc repo: build `@tickee/web` rồi chạy Playwright) -- expected: qua hết; chỉ các dòng màu kê trong Quyết định đổi giá trị.
- `grep -rniE '#FF4D6A|#CF2147|#1C1416|#F7F3F2|#0B0809|#FFF7F8|#C9BDBF|rgba\(28, ?20, ?22' apps/web/app/globals.css apps/web/lib/theme.ts apps/web/lib/logo-mark.ts apps/web/app/icon.svg apps/web/app/apple-icon.tsx 'apps/web/app/(landing)/opengraph-image.tsx' 'apps/web/app/(public)/e/[slug]/opengraph-image.tsx'` -- expected: rỗng.

**Manual checks:**
- Kiểm trên trình duyệt ở 390px và 1280px, cả sáng lẫn tối, các trang `/`, `/ui-kit`, `/dang-nhap`:
  - nền và chữ đúng token;
  - wordmark đúng màu và cỡ;
  - đổi Sáng ↔ Tối không làm nhảy bố cục;
  - dấu tiếng Việt của tiêu đề Bricolage (Ở, Ẩ, Ữ) không bị cắt.
- Mở `/icon.svg`, `/apple-icon`, `/opengraph-image` và xem đúng nền mực, icon chanh.
