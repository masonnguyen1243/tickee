---
title: 'Story 12.7: Landing "Mực & Chanh"'
type: 'feature'
created: '2026-12-17'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '468ac47d086a0cd661118009325019a9467fea0f' # cây làm việc sau 12.6 (chưa commit); diff riêng 12.7: git diff 468ac47d
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Landing `/` còn hình "Rạp tối":
- header là thanh nổi bo tròn nền mờ;
- hero căn giữa, minh họa nằm dưới chữ;
- dải "Phù hợp với" là viên `card` có bóng;
- tab demo là thẻ rời;
- số liệu là 4 thẻ mực rời có hiệu ứng nhấc;
- khối cuối là khối mực;
- minh họa còn hex rời và bóng `rgba`.

**Approach:** Restyle theo AC 12.7 (`epics.md:3809-3893`) và DESIGN.md › Components › Landing, chỉ bằng CSS, `className`, thuộc tính trình bày và JSX trình bày.
- Nhịp trang: sáng (header) → mực (hero) → sáng (dải tag, demo) → mực (số liệu) → chanh (khối cuối).
- Câu chữ, luật CTA theo tài khoản, ARIA tabs, tự chuyển tab, marquee, hiện dần và mọi animation Landing giữ như code (Q9).

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web`: `globals.css`, `className`, thuộc tính `data-surface`, JSX trình bày, comment. Token spine ánh xạ như epic context (ink = `stage`, ink-muted = `stage-muted`, brand = `primary`, on-brand = `primary-foreground`, sunken = `muted`, surface = `card`).
- Hex chỉ nằm trong `:root` của `globals.css`; `className` mới không chứa hex, không bóng `rgba`.
- Giữ móc kiểm: `data-slot` (`landing-header-bar`, `stage-block`, `landing-hero-visual`, `landing-marquee`, `landing-marquee-dup`, `product-demo`, `product-demo-frame`, `landing-stat`), `data-autoplay`, `data-reveal`, `id` (`landing-title`, `hanh-trinh`, `journey-title`, `stats-title`, `final-cta-title`), `role`, `aria-*`, tên truy cập, heading (1 `h1`, 3 `h2`), `textContent`.
- Alias chữ ở file chạm: `text-meta` → `text-body-sm`, `text-headline` → `text-h2`.
- Padding đè lên component có sẵn `p-*` (`StageBlock` có `p-gutter-mobile`) dùng `px-… py-…`, kiểm bằng e2e.
- Vòng focus 3px cách 3px không bị cắt (Quyết định 5 spec 12.2).
- `landing-cta.tsx` chỉ thêm prop trình bày (`variant`, `size`) chuyển thẳng xuống `Button`; `useQuery`, luật `href` và nhãn không đổi.
- E2e chỉ sửa selector hay câu chữ; được thêm test mới.
- Không commit, không tạo branch, không mở PR.

**Never:**
- Không sửa `apps/api`, `packages/contracts`, `lib/**`, hook, state, `reveal.tsx`, logic của `product-demo.tsx` (`useState`, `useEffect`, `choose`, `onKeyDown`, `DEMO_AUTOPLAY_MS`, `TABS` trừ `className` trong `frame`), `components/tickee/site-header.tsx`, `account-menu.tsx`, `stage-block.tsx`, `components/ui/button.tsx`.
- Không dựng: CTA hay liên kết điều hướng trong header (Q10); nút, dòng "Closed Beta"; `landing-steps`; lưới `event-card` ví dụ; footer; section mới.
- Không gỡ hay đổi nhịp animation Landing (`landing-rise`, `-fade`, `-phone`, `-float`, `-glow`, `-marquee`, `-frame-in`, `-bar-grow`, `-caret`, `-sweep`, `-pop`, `-tab-progress`, `Reveal`) (Q9). Không thêm chuyển động mới ngoài chuyển màu tab ≤ 150ms.

**Quyết định** (Mason, 17/12/2026):
1. Tab demo dưới `sm`: track thành lưới 2×2, bo `2xl`, mỗi mục vẫn là pill; từ `sm` là một hàng pill.
2. Tiêu đề hero dùng `display` (64px từ `md`, dưới `md` tự thu về `display-sm` 44px), không dùng `display-xl` 96px của AC: câu của code dài gấp đôi câu mock, 96px thành khoảng 6 dòng.
3. Chip chanh xoay −4° là "Vừa nhận tiền +100.000đ", như mock. Được sửa hai assertion màu của test 12.2 (`e2e/landing.spec.ts:341-342`) theo màu chip mới (ngoại lệ của luật "e2e chỉ sửa selector hay câu chữ").
4. Khối chanh cuối rộng hết khung như hero và số liệu; từ `md` tiêu đề trái, nút phải; dưới `md` xếp chồng, căn trái như code.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Header | `/`, sáng/tối, cuộn | `landing-header-bar` phẳng nền `background`, không bo, không bóng, không blur; header cao 84px; vẫn `sticky`; nút trong header không bị ép `bg-muted` | N/A |
| Focus dưới header | Shift+Tab lên phần tử đã cuộn qua | phần tử và vòng focus không nằm dưới header (`scroll-padding-top` 84 + 6) | N/A |
| Hero | 390, `md`, 1280 | `ink-block`, cao ≥ 600; từ `lg` lưới `1.25fr 1fr`, chữ trái, minh họa phải; eyebrow chanh; `h1` có đúng một `<span>` mảnh và một cụm `ink-accent`; đoạn dẫn 18/1.6 `stage-muted`, rộng ≤ 560 | N/A |
| Nút hero | 390 vs ≥ `md` | `LandingCta` `primary` lg 56, "Xem cách hoạt động" `outline` lg 56; dưới `md` xếp chồng | N/A |
| Minh họa | hero | không hex rời, không bóng `rgba`; thẻ mini xoay 3°, chip chanh xoay −4°, xoay tĩnh | N/A |
| Marquee | sáng/tối | nhãn "Phù hợp với" (`aria-hidden`) + `tag` cao ≥ 34px, pill, `caption-strong`, chữ `foreground`, nền pastel xoay vòng lime → pink → sky → peach → lilac, không viền, không bóng; bản lặp cùng màu với bản gốc | N/A |
| Tab demo | sáng/tối | track `muted` cao 36px pill; mục ≥ 44px; mục chọn nền mực chữ sáng (tối: nền chanh chữ mực); vạch tiến độ thấy được trên mục chọn ở cả hai chế độ | N/A |
| Khung demo | sáng/tối | `ink-block` (bo 2xl, tối có viền `stage-line`); thẻ sáng trong khung nền `card` hairline; không hex | N/A |
| Số liệu | ≥ `lg`, `md`, 390 | một `ink-block` 4 cột (2 ở `md`–`lg`, 1–2 dưới `md`); vẫn 4 `landing-stat`; số chanh `display-stat` (dưới `md` `display-sm`), đơn vị mảnh 28px, mô tả `body-sm` `stage-muted`; không nhấc khi hover | N/A |
| Khối cuối | sáng/tối | khối chanh `data-surface="brand"`, nền `primary`, chữ `primary-foreground`, bo 2xl; tiêu đề `display` có một `<span>` mảnh; nút `button-ink` cao 60; vòng focus `focus-on-brand` | N/A |
| CTA theo tài khoản | khách, Owner, được giao, Tài khoản Thành viên, lỗi 5xx | nhãn và `href` như code ở cả hero lẫn khối cuối | e2e hiện có giữ xanh |
| Giảm chuyển động | `reduce` | không animation; marquee tĩnh xuống dòng; demo không tự chuyển | N/A |
| 320px | 320×667 | không cuộn ngang; tab demo nhìn thấy đủ 4 mục | N/A |

</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web/`.

- `app/(landing)/layout.tsx:14-19`: `landing-header-bar` `sticky top-3 mt-3 mb-4 rounded-full bg-card/85 … shadow-card ring-1 backdrop-blur-md … [&_header]:min-h-14 [&_header]:py-2 [&_header_button]:rounded-full [&_header_button]:bg-muted …` bọc `SiteHeader compact` (`components/tickee/site-header.tsx:14`: `min-h-16 py-3`; nút đã restyle ở 12.4). Container `max-w-content-max-landing px-gutter-mobile md:px-8`. Docblock `:5-9` tả thanh nổi.
- `app/(landing)/page.tsx`:
  - `HeroVisual` `:53-110`: điện thoại `landing-phone` `bg-[#0B0809]` `shadow-[0_30px_80px_rgba(0,0,0,.5)]` `:56`; ảnh `from-[#d9c7b8] to-[#8b6f5c]` `:58`; 3 thẻ `landing-float` có `ring-1 ring-black/5 dark:ring-white/10` (`:82` "Vừa nhận tiền", `:92` "Vé #TK-4821" chỉ từ `sm`, `:102` "Đã bán" chỉ từ `md`); chấm `bg-[#2E9E6A]` `:86`. Thẻ sáng dùng `card-foreground`, `neutral-text`, hairline `chart-grid` (12.2).
  - Hero `:121-153`: `StageBlock` `-mx-gutter-mobile rounded-none … pt-12 pb-0 text-center md:mx-0 md:rounded-xl md:px-10 md:pt-16`; eyebrow `text-stage-muted`; `h1` `text-display font-extrabold md:text-[64px] lg:text-[72px]`, hai `span.block.overflow-hidden` bọc `landing-rise` (mặt nạ cho animation trồi); từ khóa `text-primary`; đoạn dẫn `max-w-2xl text-body md:text-title`; nút `flex-col sm:flex-row`.
  - Marquee `:155-173`: `li` `bg-card shadow-card text-label px-4.5 py-2.5`; `ul aria-label="Phù hợp với"` `gap-3` (khớp `translateX(calc(-50% - 6px))` của `@keyframes landing-marquee`).
  - Section `:175`, `:187`, `:213`: `pt-20 md:pt-24`; `h2` `text-headline md:text-[40px]`; eyebrow `text-brand-text`.
  - Số liệu `:194-210`: `ul` lưới, mỗi `li > Reveal(delay) > div[data-slot=landing-stat][data-surface=ink]` `bg-stage p-6 rounded-xl hover:-translate-y-1`; số `text-[48px] text-primary`.
  - Khối cuối `:213-223`: `Reveal > StageBlock landing-glow max-w-3xl … md:p-12 md:text-center`, `h2.text-headline`, `LandingCta className="w-full sm:w-auto"`. `StageBlock` luôn đặt `data-surface="ink"` sau props (`stage-block.tsx:20`), nên khối chanh không dùng được `StageBlock`.
- `app/(landing)/landing-cta.tsx:48-52`: `<Button asChild variant="primary" className>`; nhận mỗi `className`.
- `app/(landing)/product-demo.tsx`: `Frame` `:13-29` (`rounded-lg bg-stage`, `data-surface="ink"`); `FIELD`, `MINI_CARD` (`bg-background`) `:35-36`; ảnh hex `:82`; pill "✓ Hợp lệ" `bg-[#2E9E6A] text-white` `:128`; tablist `:200` `flex flex-wrap gap-2`; tab `:217-220` (`rounded-lg px-4 py-3 text-label shadow-card`, chọn `bg-stage`, chưa chọn `bg-card`); số `opacity-70` `:222`; vạch tiến độ `bg-primary` `:225`; panel `:235` `bg-card shadow-card`; `h3.text-headline` `:238`; `text-meta` ở frame.
- `app/globals.css`: `[data-surface='ink']` `:207-216`, `[data-surface='brand']` `:219-226` (đặt `--ring` = `focus-on-brand`); `--pastel-*` `:88-92`/`:176-180` có bản tối, `--color-pastel-*` `:306-310`; `--text-display*` `:348-367`, dưới `md` thu về `display-sm` `:538-553`; `text-display-light` `:591`; `--spacing-block-padding-desktop`, `-grid-gap-wide`, `-section-landing` `:491-498`; `.duotone-image` (fallback khi không có `<img>`) `:799-838`; `.landing-qr` `:909` có `#fff`; animation Landing `:913-1121`; `scroll-padding-bottom` `:685`, `:700`.
- `components/ui/button.tsx:50-60`: `lg` = `h-control-height-lg px-7.5`; `size={null}` + `h-*` là cách 12.6 đặt cao riêng (`manual-lookup.tsx` "Check-in"), tránh `tailwind-merge` không gộp tên spacing tùy biến.
- Test đang khóa (giữ xanh): `e2e/landing.spec.ts` `:59-84` (1 `h1` chứa "tiền về thẳng tài khoản", 4 tab, list "Phù hợp với", 4 `landing-stat` với câu chữ, `h2` "Sẵn sàng mở bán Sự kiện tiếp theo?"), `:86-181` (CTA), `:183-233` (tab, tự chuyển, giảm chuyển động), `:235-244` (`#hanh-trinh`), `:246-256` (320px), `:312-356` (12.2: `stage-block` đầu và `landing-stat` đầu mang `data-surface="ink"`; màu thẻ sáng, `Vé thường` có đúng một lớp bóng hairline; nút outline), `:358-371` (JS tắt: 3 `h2`).
- Mục hoãn giao 12.7: `deferred-work.md:1910-1913` (spec 12.2, Triage #3, #19): header dính chưa có `scroll-padding-top`, "Header Landing xét ở 12.7" (phần dashboard thuộc 12.8).
- Mock: `ux-designs/ux-tickee-2026-12-15/mockups/direction-ink.html` mock 1 (`.ld-*`, `.marq`, `.stats`, `.endcta`), chỉ tham chiếu phong cách.

## Tasks & Acceptance

**Execution:**
- [x] `app/(landing)/layout.tsx` -- header phẳng: bỏ `top-3 mt-3 mb-4 rounded-full bg-card/85 shadow-card ring-* backdrop-blur* supports-* [&_header_button]:*`; thêm `sticky top-0 z-40 bg-background text-foreground`, tràn hết lề (`-mx-gutter-mobile px-gutter-mobile md:-mx-8 md:px-8`) để hero tràn lề không lộ hai bên khi cuộn; `[&_header]:min-h-21`; viết lại docblock -- AC header.
- [x] `app/globals.css` -- `html:has([data-slot='landing-header-bar'])` `scroll-padding-top` = 84px + 6px (ngoài `@layer`, cạnh rule `scroll-padding-bottom`); `.landing-qr` `#fff` → `var(--qr-plate)`; sửa comment `[data-surface='ink']` (`landing-stat` thành một khối) -- mục hoãn, hex.
- [x] `app/(landing)/landing-cta.tsx` -- thêm prop `variant?: 'primary' | 'primary-on-light'` (mặc định `primary`) và `size?: 'lg' | null` (mặc định `lg`), chuyển thẳng xuống `Button`; cập nhật docblock -- AC khối cuối.
- [x] `app/(landing)/page.tsx` -- hero, minh họa, marquee, section, số liệu, khối cuối theo Design Notes; alias chữ -- AC hero, marquee, khung, số liệu, khối cuối.
- [x] `app/(landing)/product-demo.tsx` -- chỉ `className`: tablist `segmented-control`, mục chọn, vạch tiến độ, `Frame` (`rounded-2xl`, `dark:border dark:border-stage-line`), `MINI_CARD` nền `card` hairline, hex → token, bỏ `opacity-70` của số, alias chữ -- AC product-demo.
- [x] `e2e/landing.spec.ts` -- thêm `describe('Story 12.7 (light|dark)')` phủ mọi hàng Matrix (đo `getComputedStyle`, `boundingBox`); sửa assertion màu `:341-342` của test 12.2 theo chip chanh (Quyết định 3); giữ mọi test khác -- Matrix.

**Acceptance Criteria:**
- Given `/` ở sáng và tối, 390px và 1280px, when quét bằng e2e, then không phần tử nào của Landing có `box-shadow` hay `background-color` chứa màu ngoài token (`rgba(0, 0, 0, 0.5)`, `#0B0809`, `#2E9E6A`, `#d9c7b8`, `#8b6f5c`), và `grep -nE '#[0-9a-fA-F]{3,8}'` trên `layout.tsx`, `page.tsx`, `product-demo.tsx`, `landing-cta.tsx` của `app/(landing)/` rỗng. `opengraph-image.tsx` (12.1) không thuộc AC này: ảnh OG vẽ bằng `next/og`, không đọc được biến CSS.
- Given hero ở 1280px, when đo, then cột minh họa nằm bên phải cột chữ và không chồng lên `h1`, đoạn dẫn hay nút.
- Given `h1` hero ở 390px và 1280px, when đo `Range` chữ trong từng khung `overflow-hidden` bọc `landing-rise`, then mọi hộp chữ (kể cả dấu tiếng Việt) nằm trong hộp của khung đó.
- Given tab demo đang chọn, when lấy màu, then nền và chữ đạt như Matrix; mục chưa chọn có chữ `muted-foreground` không giảm opacity.
- Given `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test`, `pnpm test:e2e`, then đều xanh.

## Implementation Notes

- Subagent làm theo spec (17/12/2026). Đọc diff riêng 12.7 (`git diff 468ac47d 859878d3`): 6 file, chỉ `app/(landing)/{layout,page,product-demo,landing-cta}.tsx`, `globals.css`, `e2e/landing.spec.ts`. `reveal.tsx`, `components/**`, `lib/**`, `apps/api`, `packages` không đổi. `product-demo.tsx` chỉ đổi `className` và comment.
- Lệch có chủ đích so với Design Notes (subagent quyết, đã đọc lại và giữ):
  - `h1` hero là `flex flex-col`: ở luồng block, margin âm của hai khung liền nhau gộp thành một −0.25em nên hai dòng xa thêm khoảng 16px ở 64px; cột flex không gộp margin, khoảng dòng đúng bằng line-height.
  - Minh họa dưới `md` `mt-20 md:mt-12` (code `mt-12`): dưới `md` điện thoại ló lên 64px khỏi khung, cộng góc xoay 3° thì đè lên nút "Xem cách hoạt động" khoảng 22px (code cũ đã đè 16px). Có test.
  - `.landing-marquee-dup` `display: flex` thay `block`: rule không nằm trong `@layer` nên thắng `inline-flex` của tag, làm nhãn bản lặp lệch dọc.
  - Số thứ tự của tab kế thừa `caption-strong` của mục (bỏ `text-meta` thay vì đổi sang `text-body-sm` 14px, to hơn nhãn); `gap-1.5`.
  - Ảnh khung "Trang bán vé" cũng `rounded-none` như ảnh điện thoại (thẻ không đệm).
  - Pill "✓ Hợp lệ" `bg-scan-success text-scan-foreground`, cặp token của kết quả quét hợp lệ.
  - `min-h-150` áp mọi cỡ; dưới `lg` hero đã cao hơn 600.
- AC hex: lệnh grep của spec quét cả `opengraph-image.tsx` (`:13-14`, `#F3F5EA`, `#A6AA97` từ 12.1, ảnh `next/og` không đọc được biến CSS). Sửa câu AC cho đúng phạm vi bốn file Landing; bốn file đó sạch hex.
- Mục hoãn `deferred-work.md:1910-1913` (spec 12.2, Triage #3, #19): phần header Landing làm ở đây (`globals.css` `html:has([data-slot='landing-header-bar'])` `scroll-padding-top: calc(84px + 6px)`; e2e "Shift+Tab lên phần tử đã cuộn qua"). Phần `dashboard-header-bar` vẫn thuộc 12.8.
- Kiểm của subagent: typecheck, lint:deps, 882 unit, `landing.spec.ts` 100 test (hai project), `pnpm test:e2e` 2210 passed, 32 skipped, 0 failed. Thử đột biến: bỏ `scroll-padding-top` và đệm khung `h1` thì test focus và test hộp chữ đỏ.
- Sau review (17/12/2026): 9 vá (Review Triage Log #1–#9) qua cùng subagent, hai lượt; 4 mục hoãn sang 12.14 (#11, #13, #16, #17); 8 phát hiện bác. Đột biến cho test hover mới: thêm lại `hover:-translate-y-1` thì đỏ cả 4 lượt (`translate` = `0px -4px`).
- Kiểm cuối (17/12/2026, cây `e51fb4b3` so với `468ac47d`): `pnpm typecheck`, `pnpm lint:deps` qua; `pnpm --filter @tickee/web test` 882/882; `pnpm test:e2e` 2214 passed, 32 skipped, 0 failed, không test đỏ rồi xanh; scope guard (`apps/api`, `packages`, `apps/web/lib`) rỗng.
- Kiểm thủ công (xem `/` sáng và tối, 390px và 1280px, đối chiếu mock 1): chưa làm. Đang ở `main` nên theo bước kết thúc của workflow không ghi mục hoãn; Mason xem khi duyệt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Review 17/12/2026. Diff `diff-12-7.patch` (72 kB, cây `859878d3` so với `468ac47d`). Verification Gap: một khoảng trống (#1).

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Verification Gap | Test "số liệu … không nhấc khi hover" không thể đỏ: hai project dùng preset cảm ứng, `(hover: hover)` không khớp nên rule `hover:` của Tailwind 4 không bao giờ áp | medium | Đã kiểm sẵn (probe: `matchMedia('(hover: hover)')` false ở iPhone SE, Pixel 5; `theme.spec.ts:359` ghi cùng giới hạn) | vá: tách `describe('chuột')` với `isMobile: false, hasTouch: false`, kiểm `transform` và `translate`; đột biến `hover:-translate-y-1` đỏ cả 4 lượt |
| 2 | Edge Case Hunter; Blind Hunter | `scroll-padding-top: calc(84px + 6px)` tính bằng px, còn header `min-h-21` bằng rem: người dùng tăng cỡ chữ mặc định thì header cao hơn 90px, phần tử được focus nằm dưới header | medium | `min-h-21` = 5.25rem; `scroll-padding-top` cố định 90px | vá: `calc(var(--spacing) * 21 + 6px)` |
| 3 | Edge Case Hunter | `.landing-rise` bắt đầu ở `translateY(105%)`, khung che nay có đệm dưới 0.25em nên mép trên chữ lộ ra trong đệm ở các khung đầu | low | Đệm `py-[0.25em]` của khung (`page.tsx`), 105% chỉ tính chiều cao dòng chữ | vá: `translateY(calc(105% + 0.25em))` |
| 4 | Edge Case Hunter; Blind Hunter | Vạch tiến độ 3px nằm `bottom-0` trong mục `rounded-full overflow-hidden` cao 30px: bo góc 15px cắt hai đầu, đầu chu kỳ gần như không thấy | low | Mục `min-h-7.5 rounded-full overflow-hidden` (`product-demo.tsx`) | vá: vạch nằm trong rãnh `inset-x-3 bottom-1 rounded-full` |
| 5 | Edge Case Hunter; Blind Hunter | Mặt nạ mờ hai mép của marquee vẫn áp khi giảm chuyển động: tag tĩnh xuống dòng sát mép bị mờ chữ | medium | `mask-x-from-90% mask-x-to-100%` không điều kiện; nhãn "Phù hợp với" làm dải hẹp hơn | vá: `motion-safe:` |
| 6 | Verification Gap; Blind Hunter; Edge Case Hunter | Khối cuối còn `landing-glow`: glow `--primary` 22% trên nền `bg-primary`, chanh trên chanh, không thấy mà animation 9 giây vẫn chạy | low | `globals.css:926-933`; `[data-surface='brand']` không đổi `--primary` | vá: bỏ lớp `landing-glow` (không thấy được nên không đụng Q9) |
| 7 | Blind Hunter | `h1` hero không có khoảng trắng giữa hai dòng: `textContent` thành "kiện,tiền"; test mới khóa chuỗi này | low | JSX bỏ xuống dòng giữa hai khung; `landing.spec.ts:573` | vá: `{' '}` giữa hai khung (vô hình trong cột flex), sửa assertion |
| 8 | Blind Hunter | Comment khối test 12.2 vẫn ghi "từng thẻ số liệu là khối mực"; hai assertion 12.2 sửa theo Quyết định 3 ghi cứng `rgb(17, 18, 9)` trong khi đã có `ON_BRAND` | low | `landing.spec.ts:308`, `:341-342`, `:403` | vá |
| 9 | Blind Hunter | Docblock tab ghi "mỗi mục tối thiểu 44px", đọc như chiều cao, trong khi mục cao 30px | low | `product-demo.tsx:148` | vá: "rộng tối thiểu 44px" |
| 10 | Blind Hunter | Mục tab chỉ cao 30px, nên ≥ 44px dưới `sm` | false | EXPERIENCE › Accessibility Floor: vùng chạm ≥ 24×24px; DESIGN `segmented-control` track 36. 44px chỉ là luật của `filter-chip` | bác |
| 11 | Blind Hunter | Nút cuối `button-ink` tối (`#F3F5EA`) trên khối chanh tối (`#D2FF3F`): viền nút so với khối khoảng 1.05:1 | low | Đúng spine: DESIGN.md `landing-cta.action` = `button-ink` (:249), `button-ink` tối nền `text-dark` (:186), bảng tương phản đã xét `focus-on-brand` so với `button-ink` tối (:415), `purchase-bar` tối dùng cùng cặp (:648). Nhãn nút tương phản cao | hoãn (12.14) |
| 12 | Blind Hunter | Quét "không màu rời" chỉ xét khung demo đang mở, bỏ qua pseudo-element, là danh sách cấm thay vì danh sách token | low | Đúng như mô tả; bốn file Landing sạch hex (grep), test "khung demo" kiểm màu từng khung. Sửa cần thêm vòng lặp qua tab và pseudo-element | bác |
| 13 | Blind Hunter | `.landing-sweep::after` còn `box-shadow: 0 0 12px var(--primary)` (glow) | low | Có từ trước, 12.7 không đụng (`globals.css:1017-1024`). DESIGN.md :797 giữ sweep là hành vi (Q9), :818 cấm glow | hoãn (12.14) |
| 14 | Blind Hunter | Lề thanh header `md:-mx-8 md:px-8` thay vì token `gutter-desktop` | false | Thanh phải triệt đúng lề của khung chứa, khung là `md:px-8` (`layout.tsx:16`); dùng token mới là lệch | bác |
| 15 | Blind Hunter | Giá trị rời (`text-[18px]/[1.6]`, `text-[28px]/[1.15]`, `min-h-[34px]`, `h-15 px-8.5`) thay token; đơn vị 28px thiếu letter-spacing | false | Giá trị đúng DESIGN.md (:785 đơn vị `display-light` 28px, :573 tag 34px); `text-display-light` (`globals.css:593-597`) không đặt tracking và DESIGN không ghi tracking. Không có hại cụ thể | bác |
| 16 | Blind Hunter | DESIGN.md chưa cập nhật theo Quyết định 1, 2, 4 (`landing-hero.title` vẫn `display-xl`, tab 2×2 dưới `sm`, khối cuối rộng hết khung) | medium | DESIGN.md :247 và § Typography còn `display-xl`; spine thắng khi mâu thuẫn nên lượt soát sau (12.14) sẽ coi code là sai | hoãn (12.14) |
| 17 | Blind Hunter | Không xử lý `forced-colors`: mục tab chọn chỉ khác nền, khối chanh và khối mực mất cạnh | low | Có từ trước: code cũ phân biệt mục chọn bằng `bg-stage` / `bg-card` + `shadow-card` (`product-demo.tsx:213-214` ở `f4cf835`), cả hai đều bị bỏ trong chế độ màu cưỡng bức | hoãn (12.14) |
| 18 | Blind Hunter | Khối cuối ở `md` tiêu đề 3–4 dòng; chưa test cỡ `md` với nhãn đã đăng nhập | low | Đúng Quyết định 4 (từ `md` tiêu đề trái, nút phải). Ước tính ở 768px: lòng khối 592px, từ dài nhất khoảng 180px + 20 + nút ≤ 260px, không tràn. Sửa (xếp chồng tới `lg`) là đổi Quyết định 4 | bác |
| 19 | Blind Hunter | `scroll-mt-4` của `#hanh-trinh` cộng thêm vào `scroll-padding-top` 90px, mốc rơi ở khoảng 106px | false | Header cao 84px nên mốc nằm dưới header 22px. Trước 12.7 mốc rơi ở 16px, dưới header dính | bác |
| 20 | Blind Hunter | Bộ e2e mới giòn: hằng màu chép từ `globals.css`, `toHaveLength(16)`, `waitForTimeout(1500)`, test 320 trùng | low | Hằng màu là thứ test canh; `waitForTimeout` để lấy mẫu góc xoay trong lúc animation CSS chạy (`page.clock` không điều khiển animation CSS); test 320 mới kiểm thêm 4 mục tab | bác |
| 21 | Blind Hunter | `landing-stat` còn `data-surface="ink"` thừa chỉ để giữ test 12.2 | false | Phạm vi lồng trùng giá trị, không đổi gì khi hiển thị; giữ để không sửa assertion test cũ (ràng buộc Epic 12) | bác |

## Design Notes

- **`h1` hero.** Phần mảnh là dòng đầu, theo mock 1 ("Bán vé," mảnh):

  ```tsx
  <span className="-my-[0.25em] block overflow-hidden py-[0.25em]">
    <span className="landing-rise text-display-light">Bán vé sự kiện,</span>
  </span>
  <span className="-my-[0.25em] block overflow-hidden py-[0.25em]">
    <span className="landing-rise" style={delay(120)}>
      <span className="text-ink-accent">tiền về thẳng tài khoản</span> của bạn
    </span>
  </span>
  ```

  - Epic cấm `overflow: hidden` ở tiêu đề, nhưng `landing-rise` (giữ theo Q9) cần mặt nạ.
  - Giữ mặt nạ, nới đệm 0.25em mỗi phía và bù bằng margin âm. Khoảng dòng không đổi, dấu trên (ề, ẳ, ả) và dưới (ự, ạ, g) không bị cắt ở line-height 1.
  - Khối cuối không có `landing-rise` nên tiêu đề không có `overflow-hidden`.
- **Hero.**
  - Dưới `lg` một cột, căn giữa, minh họa dưới chữ như code. Từ `lg`: lưới `1.25fr 1fr`, `gap-10`, chữ trái, `min-h-150` (600).
  - Padding: dưới `md` như code, `md` như code (`px-10 pt-16`). Từ `lg` là `px-block-padding-desktop py-block-padding-desktop`; cột minh họa tràn xuống mép đáy hero (`-mb-block-padding-desktop`) để điện thoại vẫn ló ra như code.
  - Bo: dưới `md` `rounded-none` tràn lề như code; từ `md` là `rounded-2xl`.
  - `h1` `text-display` (Quyết định 2), bỏ `font-extrabold md:text-[64px] lg:text-[72px]`; dưới `lg` giữ `mx-auto max-w-4xl` căn giữa, từ `lg` căn trái.
  - Eyebrow `text-ink-accent`. Đoạn dẫn `text-[18px]/[1.6] text-stage-muted max-w-140`.
  - Hàng nút `flex-col md:flex-row`, `lg:justify-start`. `LandingCta` mặc định (`primary` lg); "Xem cách hoạt động" `size="lg"`.
- **Minh họa.**
  - Điện thoại `bg-stage` + `ring-1 ring-stage-line`, bỏ bóng. Xoay 3° tĩnh (`rotate-3`): đây là "thẻ mini" của mock (trang bán vé thu nhỏ). Tailwind 4 `rotate-*` là thuộc tính `rotate`, cộng được với `transform`/`translate` của keyframes.
  - Ảnh trong điện thoại và khung "Trang bán vé" là `duotone-image` (không `<img>` nên ra fallback gradient + halftone), `rounded-none` ở điện thoại.
  - Thẻ nổi bỏ `ring-*`; thẻ sáng giữ hairline `chart-grid`.
  - Chip chanh "Vừa nhận tiền +100.000đ" (Quyết định 3): `bg-primary text-primary-foreground`, bỏ hairline, chữ phụ "Vừa nhận tiền" và chấm cũng `primary-foreground` (không chữ nhạt trên chanh), xoay `-rotate-4`. Hai thẻ còn lại không xoay, như chip phụ của mock.
- **Marquee.**
  - Bọc ngoài `flex items-center gap-4`: nhãn `<span aria-hidden="true">Phù hợp với</span>` (`text-body-sm font-semibold text-muted-foreground whitespace-nowrap`, như `.lab` của mock) đứng trước `div[data-slot=landing-marquee]` (`min-w-0 flex-1`, giữ `overflow-hidden` và mặt nạ).
  - `ul` giữ `aria-label`, nhãn hiện bị ẩn với trình đọc để khỏi đọc hai lần.
  - `tag`: `min-h-[34px] px-4 inline-flex items-center rounded-full text-caption-strong text-foreground whitespace-nowrap`, không bóng. Nền `PASTEL[(index % EVENT_KINDS.length) % 5]` với `PASTEL = ['bg-pastel-lime', 'bg-pastel-pink', 'bg-pastel-sky', 'bg-pastel-peach', 'bg-pastel-lilac']`: bản lặp trùng màu bản gốc nên vòng chạy liền. `gap-3` giữ.
- **Section.** `pt-20 md:pt-24` và `mt-6` của marquee → `pt-section-landing` / `mt-section-landing` (40). `h2` `text-headline md:text-[40px] md:leading-tight` → `text-h2 md:text-h1` (cùng cỡ 28/40 bằng token). Eyebrow `text-brand-text` giữ.
- **Số liệu.**
  - `StageBlock` (không `aria-*`, mặc định `rounded-2xl`) bọc `ul` `grid grid-cols-1 gap-x-grid-gap-wide gap-y-8 sm:grid-cols-2 lg:grid-cols-4`.
  - Padding `px-6 py-8`, từ `md` là `md:px-12 md:py-10` (40×48).
  - Mỗi `li > Reveal(delay) > div[data-slot=landing-stat][data-surface=ink]`: giữ `data-surface` để test 12.2 xanh, vô hại vì cùng biến. Bỏ nền, bo, padding, `transition`, `hover:-translate-y-1`.
  - Số `text-display-stat text-ink-accent`. Đơn vị (`title`) `block text-display-light text-[28px]/[1.15]` (chữ sáng kế thừa). Mô tả `text-body-sm text-stage-muted`.
  - Số, đơn vị, mô tả xếp dọc: đơn vị của code ("lần đối soát tay") dài hơn đơn vị một từ của mock nên không đặt cùng hàng với số.
- **Khối cuối.**
  - `<section aria-labelledby="final-cta-title" data-surface="brand" className="landing-glow relative isolate overflow-hidden rounded-2xl bg-primary px-6 py-8 text-primary-foreground md:px-14 md:py-12 …">` trong `Reveal`. Bố cục (Quyết định 4): `flex flex-col items-start gap-5 md:flex-row md:items-center md:justify-between`, bỏ `max-w-3xl`, `mx-auto`, `md:text-center`.
  - `landing-glow` giữ (Q9); trên nền chanh gần như không thấy.
  - Tiêu đề `text-display`: `<span className="text-display-light">Sẵn sàng mở bán</span> Sự kiện tiếp theo?`, giữ khoảng trắng để tên truy cập không đổi.
  - Nút: `<LandingCta variant="primary-on-light" size={null} className="h-15 w-full px-8.5 sm:w-auto" />`. `primary-on-light` ra `button-ink` qua `--btn-on-light-*`, ở tối tự thành nền sáng chữ `page-dark`.
- **Tab demo.**
  - Track `bg-muted p-0.75`. Dưới `sm` (Quyết định 1): `grid grid-cols-2 gap-0.75 rounded-2xl`. Từ `sm`: `sm:inline-flex sm:rounded-full`, cao 36. Mục `min-h-7.5 min-w-11 rounded-full px-3 text-caption-strong transition-colors duration-150`.
  - Chọn: `bg-stage text-stage-foreground dark:bg-primary dark:text-primary-foreground`. Chưa chọn: `text-muted-foreground hover:text-foreground`. Bỏ `shadow-card`, `opacity-70`.
  - Vạch tiến độ `bg-primary dark:bg-primary-foreground`, để không thành chanh trên chanh.
  - Vòng focus của mục tràn 3px ra ngoài track trên nền trang. Track không `overflow-hidden` nên vòng không bị cắt.
- **Header.** Không có liên kết chữ trong header của code, nên dòng "liên kết `body-sm` 500" của AC không có phần tử để áp.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: exit 0
- `pnpm lint:deps` -- expected: exit 0
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh
- `pnpm --filter @tickee/web exec playwright test e2e/landing.spec.ts` -- expected: xanh cả `ios-webkit` và `android-chromium`
- `pnpm test:e2e` -- expected: xanh, không test đỏ rồi xanh
- `git diff 468ac47d <tree> --stat -- apps/api packages apps/web/lib` -- expected: rỗng

**Manual checks (if no CLI):**
- Xem `/` ở sáng và tối, 390px và 1280px; đối chiếu mock 1.
