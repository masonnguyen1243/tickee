---
title: 'Story 12.4: Trang Sự kiện và header công khai'
type: 'feature'
created: '2026-12-16'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '5c6c9d742c76372168cb0a1593d4d5a9ec0ef8fd' # cây làm việc sau 12.3 (chưa commit); diff riêng 12.4: git diff 5c6c9d74
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Trang Sự kiện `/e/{slug}` vẫn mang hình cũ:
- hero mực đệm 16px, ảnh 16:9 với fallback gradient coral, eyebrow chữ "Sự kiện", tiêu đề `headline`;
- thẻ Hạng vé bo 16px, không phân biệt thẻ đang chọn;
- stepper vuông;
- `purchase-bar` không mang `data-surface`, ở tối vẫn là khối mực, và tổng 7–8 chữ số tràn sang nút ở 320px.

Header công khai có nút "Đăng nhập" `ghost` và nút đổi giao diện không viền. Các trang tài khoản và trang Báo cáo còn alias chữ cũ.

**Approach:** Restyle theo AC 12.4 (`epics.md:3452-3574`) và DESIGN.md › Components, chỉ bằng CSS, `className` và JSX trình bày. Dùng lại `duotone-image`, `StageBlock` và các biến `data-surface` đã có. Hành vi, câu chữ, `data-slot`, `role` và `aria-*` giữ như code.

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web`: CSS, `className`, JSX trình bày, `variant`/`size` của `Button`, comment.
- Token spine ánh xạ sang biến code: surface = `card`, sunken = `muted`, ink = `stage`, ink-border = `stage-line`, ink-accent = `ink-accent`, brand = `primary`, on-brand = `primary-foreground`.
- Giữ mọi móc kiểm (`data-slot`, `data-*` trạng thái, `role`, `aria-*`, tên truy cập).
- Giữ `textContent` của `<h1>` hero và của dòng tình trạng Hạng vé.
- `className` mới không chứa hex.
- Khung có cuộn chứa phần tử focus được đệm đủ 6px (Quyết định 5 của spec 12.2).
- Khi `prefers-reduced-motion: reduce` thì không có hiệu ứng.
- File nào story chạm thì đổi alias chữ sang tên mới cùng giá trị: `text-meta` → `text-body-sm`, `text-headline` → `text-h2`. Đây là luật của Epic 12; chỗ AC nêu cỡ khác thì theo AC.
- E2e chỉ sửa selector hay câu chữ, trừ chỗ có quyết định ghi bên dưới.
- Không commit, không tạo branch, không mở PR.

**Never:**
- Không sửa logic, hook, state, data fetching, `apps/api`, `packages/contracts`, route. Không sửa `lib/`: `lib/event/public-sale.ts` (`tierStatusText`, ngưỡng sắp hết), `lib/share.ts` và các helper định dạng giữ nguyên. Không viết helper định dạng mới.
- Không sửa `app/(buyer)/e/[slug]/checkout/checkout-order-form.tsx`: Checkout là 12.5. `purchase-bar` ở Checkout chỉ đổi qua component dùng chung.
- Không dựng tag loại trên ảnh (Q4), dòng "Khách mời", "Vé của tôi" ở header, nút Chia sẻ ở header (N6), logo hay dữ liệu BTC mới.
- Không dựng dòng "2 × Vé thường" của mock. Dòng trái thanh mua giữ chuỗi của code.
- Không đổi thứ tự `AccountMenu` → `ThemeToggle` trong header, vì test thứ tự Tab khóa thứ tự này.
- Không đặt nền lên `SiteHeader` bản `compact`, vì nó nằm trong thanh `bg-card` của Landing và Dashboard.
- Không đổi giá trị tối của `--bar`, không đổi line-height của token chữ. Finding Medium L311 (dấu tiếng Việt chạm nhau ở `display-sm` 44/44) của `validation-report.md` để 12.14 soát.
- Action item E7-6 và E7-7 không bị kích hoạt: thay đổi thuần giao diện của Epic 12 không tính là "chạm lại" (Mason quyết 16/12). Chuỗi "đã kết thúc" của E7-6 nằm ở Dashboard, không ở các file này.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Hero có ảnh | `imageUrl` hợp lệ | ảnh trong khung `duotone-image`; < `lg` cao 210px; ≥ `lg` nửa trái, cao ≥ 440px | `onError` → fallback |
| Hero không ảnh hoặc ảnh lỗi | không `imageUrl`, hoặc ảnh hỏng | `event-hero-fallback` là `duotone-image` không `<img>` (gradient + halftone), không coral, cùng khung | N/A |
| Tên có " — " | "Giải chạy — Hồ Gươm" | phần sau " — " xuống dòng, `text-display-light`; `textContent` của `<h1>` không đổi | tên không có " — " thì một khối |
| Hạng vé đang bán | số lượng 0 / > 0 | viền 1px `border` / 2px `foreground`, không nhảy bố cục | N/A |
| Sắp hết | `lowStock` | "Còn N vé" `text-brand-text` đậm (class `font-bold text-brand-text` giữ) | N/A |
| Hết vé | `SOLD_OUT` | nền trong, viền đứt, giá muted gạch 2px, pill "Hết vé" nền `muted` thay stepper | N/A |
| Chưa mở bán | `NOT_STARTED` | như Hết vé, giá không gạch, nhãn hai dòng; `textContent` giữ "Chưa mở bán · mở …" | N/A |
| Đã đóng bán, Tạm ngừng, Không nhận Đơn | `ENDED`/`PAUSED`/`UNAVAILABLE` | như Chưa mở bán, một dòng | N/A |
| Stepper "+" | sáng / tối / hết tăng được | nền mực, glyph chanh / nền `text-dark`, glyph `page-dark` / không nền đậm, glyph muted | `aria-disabled` giữ |
| Thanh mua sáng | có chọn Vé | khối mực, tổng chanh, nút `primary` cao 52, vòng `focus-on-ink` | N/A |
| Thanh mua tối | có chọn Vé | nền `--primary`, chữ và tổng `primary-foreground`, nút `button-ink` bản tối, vòng `focus-on-brand` | N/A |
| Tổng dài ở 320px | tổng "12.500.000đ" | tổng một dòng, không đè nút, nhãn nút đủ, không cuộn ngang | N/A |
| Mọi Hạng vé hết | thanh không có nút | giữ vị trí và cao 80, chỉ chữ "Hết vé" | N/A |
| Header | khách / đã đăng nhập | "Đăng nhập" là `secondary` sm, vẫn là link; nút giao diện tròn 40×40 viền 1px | N/A |

## Quyết định (Mason, 16/12/2026)

1. **Test tỉ lệ ảnh hero:** sửa assertion của `e2e/public-event.spec.ts:405-416` theo AC. Test đo ảnh cao 210px ở 390px, và từ `lg` ảnh nằm nửa trái, cao ≥ 440px. Đây là ngoại lệ có duyệt cho luật "e2e chỉ sửa selector hay câu chữ". Lý do: test cũ khóa tỉ lệ 16:9 / 2:1, trái với giá trị AC 12.4 đặt.
2. **JSX trình bày được làm cả ba chỗ.** Không đụng `lib/`, state hay dữ liệu:
   - (a) Tách tên Sự kiện tại " — " khi render: phần sau là `<span>` `display-light` xuống dòng. `textContent` và tên truy cập của `<h1>` giữ nguyên.
   - (b) Tách chuỗi "Chưa mở bán · mở {ngày giờ}" của `tierStatusText` tại " · " đầu tiên thành hai dòng. " · " giữ trong DOM dạng `sr-only`.
   - (c) `EventHero` nhận prop `organizationName` để dòng "Tổ chức bởi …" (`event-organizer`) chuyển từ `page.tsx` vào hàng BTC của hero. Chữ và móc giữ.

## Quyết định sau review (Mason, 16/12/2026)

3. **Cỡ tiêu đề hero từ `lg` tới 1279px** (Triage #1): `<h1>` giữ `display-sm` (44px) từ `lg` tới hết 1279px, lên `display` (64px) từ `xl` (1280px). Lý do: từ `lg` hero chia đôi, nên ở 1024px cột chữ chỉ rộng khoảng 212px; ở 64px các từ như "trường", "Marathon" bị bẻ giữa chữ. Đây là ngoại lệ có duyệt cho câu "`display` từ `lg`" của AC 12.4. Phần " — " vẫn cùng cỡ với `<h1>`.

</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web/`.

- `app/(public)/e/[slug]/event-hero.tsx`:
  - `StageBlock data-slot="event-hero"` ở `:71`.
  - `HeroImage` ở `:31-63`: `<img>` `aspect-[16/9] lg:aspect-[2/1] rounded-md bg-stage-fallback object-cover`, có `alt` và `onError`, kiểm ảnh đã hỏng lúc mount. Fallback dùng gradient `--primary`.
  - Eyebrow "Sự kiện" ở `:74` (`tracking-wide` đè letter-spacing của token). `<h1>` `text-headline` ở `:75`.
  - Meta `text-body` ở `:77`, icon `size-5 text-stage-muted`. Link địa điểm `decoration-stage-muted`, chữ `sr-only` giữ.
  - "Chia sẻ" ở `:100-110`: `variant="outline" size="sm"`, gọi `shareEvent` → `shareLink`. Giữ nguyên văn `Chia sẻ` theo sau là xuống dòng, vì `test/button-variants.test.ts:87-89` neo vào chuỗi đó.
- `components/tickee/stage-block.tsx:18`: `rounded-2xl bg-stage p-gutter-mobile`, tối có `border-stage-line`.
  - tailwind-merge không biết tên spacing tùy chỉnh, nên `p-block-inset-mobile` không thắng `p-gutter-mobile`. Dùng `px-block-inset-mobile py-block-inset-mobile`.
- `app/(public)/e/[slug]/page.tsx`:
  - Lưới ở `:99`: `lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-x-8`.
  - `TextSection` ở `:58-65` là `h2 text-title`, không có thẻ. `ReportLink` `text-meta` ở `:72-78`.
  - Hero ở `:102`, dòng `event-organizer` ở `:109-115`.
  - `aside aria-label="Hạng vé"` ở `:118`; con của nó là `div lg:sticky lg:top-4`.
- `app/(public)/e/[slug]/ticket-tiers.tsx`:
  - `SaleStatusBanner` ở `:55`. `TierStatus` ở `:62-78`: `text-meta`; khi `lowStock` thì `font-bold text-brand-text`; có skeleton lúc tải.
  - Thẻ danh sách ở `:187`: `rounded-lg bg-card p-card-padding shadow-card`, tiêu đề `text-title`.
  - `li` ở `:218-224`: `rounded-md border p-card-padding`; khi không bán được thì `border-dashed border-muted-foreground/40`.
  - Tên ở `:227`, `text-label font-bold`. Giá và tình trạng chung một `<p>` ở `:233-236`, ngăn bằng "·" `aria-hidden`.
  - Stepper chỉ render khi `onSale` (`:250`). `order-limit-note` ở `:264`.
  - Lỗi tải và rỗng ở `:195` và `:209` (`text-meta`). Người gọi thanh mua ở `:281-300`: `Button variant="primary" className="w-35 shrink"`.
  - Số lượng đang chọn: `selection.get(ticketType.id)`, có sẵn trong vòng lặp. `TierSaleStatus` đã import.
- `components/tickee/quantity-stepper.tsx`:
  - Track ở `:41`: `rounded-md bg-muted p-[3px]`.
  - Nút ở `:22-27`: `size-stepper-button rounded-sm`; "+" bật là `bg-stage text-primary`; tắt là `opacity-45`.
  - Số ở `:56`: `text-label font-bold`.
  - Biến `--btn-on-light-bg`/`-fg` đã đúng giá trị AC cần: sáng `#111209`/`#C6F135`, tối `#F3F5EA`/`#0B0C08` (`globals.css:114-115`, `:182-183`; utility `bg-btn-on-light`, `text-btn-on-light-foreground`).
- `components/tickee/purchase-bar.tsx`:
  - Khung ở `:24-28`: `fixed … bottom-[calc(10px+env(safe-area-inset-bottom))] z-40 min-h-purchase-bar max-w-content-max-buyer rounded-xl bg-bar text-stage-foreground py-2.5 pr-2.5 pl-4.5 gap-3.5`; từ `lg` là `lg:static`. Chưa có `data-surface`.
  - Chú thích ở `:33`: `text-meta text-stage-muted`. Tổng ở `:38`: `text-total tabular-nums`.
  - Người gọi ở Checkout: `checkout-order-form.tsx:499-507` (không sửa).
- `app/globals.css`:
  - Khối `[data-surface='brand'], [data-theme='dark'] [data-surface='ink-brand']` ở `:211-219` chỉ đặt biến, chưa có nền.
  - `--purchase-bar-clearance` ở `:644-655` đã đủ (80 + 20 + safe-area). Giữ.
- `app/(public)/e/[slug]/loading.tsx:8-15`: lưới cũ, skeleton `h-48`. `not-found.tsx` đã đạt AC, không đổi.
- `components/tickee/site-header.tsx:14`: không có nền (đã hiện `page`). Được dùng ở `(landing)`, `dashboard-shell`, `(admin)`, `btc/page.tsx`.
- `components/tickee/theme-toggle.tsx:16-20`: `ghost` `size="icon"` (40×40, tròn), chưa viền; class `[html:not([data-theme])_&]:hidden` giữ.
- `components/tickee/account-menu.tsx`: "Đăng nhập" của khách ở `:72` (`ghost sm`, `asChild` Link). Nút mở menu khi đã đăng nhập giữ `ghost` (DESIGN.md:190). Code chưa có mục "Vé của tôi".
- Trang tài khoản và Báo cáo: nút chính đã là `primary`, ô nhập đã theo 12.3. Còn alias chữ cũ:
  - `text-headline`: `dang-nhap/page.tsx:24`, `quen-mat-khau/page.tsx:17`, `dang-ky/page.tsx:12`, `dong-y/consent-form.tsx:52`, `chinh-sach-du-lieu/page.tsx:17`, `nhan-quyen-owner/ownership-transfer-acceptance.tsx:65`, `(buyer)/e/[slug]/report/page.tsx:41`.
  - `text-meta`: `login-form.tsx:172`, `reset-form.tsx:52,275`, `register-form.tsx:249`, `ownership-transfer-acceptance.tsx:106,239`, `report/page.tsx:38`, `report-form.tsx:204,247`.
  - Thẻ `rounded-lg … shadow-card` ở `consent-form.tsx:58` và `report-form.tsx:203`. Bộ đếm Textarea ở `report-form.tsx:247`.
- Test khóa sẵn:
  - `public-event.spec.ts`:
    - `:97`: chữ `<h1>`.
    - `:101`: `event-organizer` tìm theo cả trang.
    - `:127-129`: class của `lowStock`.
    - `:140`: chuỗi "Chưa mở bán · mở …".
    - `:142`: viền đứt.
    - `:301-330`: "Chia sẻ" trong hero (viền 1.5px, cao 40; Shift+Tab về link địa điểm).
    - `:346-357`: hero và aside từ `lg` (aside > div `sticky`, lệch y < 4).
    - `:405-416`: tỉ lệ ảnh, sửa theo Quyết định 1.
  - `purchase.spec.ts`:
    - `:421`: thanh chỉ có "Hết vé".
    - `:1821-1864`: thanh `fixed` ở 375px, mép 10px ở 320px.
    - `:1866-1874`: từ `lg` thanh nằm trong aside, `static`, `|bar.x − section.x| < 2`.
  - `event-report.spec.ts:121-130`: link báo cáo nằm trên thanh.
  - `theme-toggle.spec.ts`: `:247-264` nút đúng 40×40; `:269-309` thứ tự Tab.
  - `login.spec.ts`: "Đăng nhập" là link; menu thành viên đúng hai mục.
  - `landing.spec.ts:18`: header là `banner`.

## Tasks & Acceptance

**Execution:**
- [x] `components/tickee/theme-toggle.tsx`: thêm `border border-border`, giữ 40×40.
- [x] `components/tickee/account-menu.tsx:72`: nút "Đăng nhập" của khách `variant="secondary" size="sm"`, vẫn là Link. Nút mở menu khi đã đăng nhập giữ như code.
- [x] `event-hero.tsx`, hero:
  - Đệm `px-block-inset-mobile py-block-inset-mobile`. Dưới `lg` hero cách mép màn 10px (`max-lg:-mx-1.5` trên lề 16px).
  - Từ `lg` chia hai cột: ảnh nửa trái cao ≥ 440px, chữ nửa phải.
  - Ảnh bọc trong `duotone-image` cao 210px dưới `lg`. Fallback là khung `duotone-image` không có `<img>`. Bỏ gradient coral và `bg-stage-fallback`; giữ `object-cover`, `alt`, `onError`, kiểm lúc mount.
- [x] `event-hero.tsx`, chữ:
  - Eyebrow là `formatEventDateTime(startsAt)`, `text-eyebrow uppercase text-brand-text`, bỏ `tracking-wide`.
  - `<h1>` `text-display-sm lg:text-display`, tách " — " theo Quyết định 2.
  - Meta `text-body-sm`; icon trong tròn 22px `bg-primary text-primary-foreground`. Link địa điểm gạch dưới 2px `decoration-brand-text`.
- [x] `event-hero.tsx`, hàng BTC cuối hero:
  - Ngăn với phần trên bằng `border-t border-border` (ink-border trong khối mực).
  - Gồm avatar tròn chanh chứa `Building2`, dòng `event-organizer` (prop mới `organizationName`, chữ và móc giữ) và "Chia sẻ".
  - Thứ tự Tab: link địa điểm rồi tới "Chia sẻ".
- [x] `app/(public)/e/[slug]/page.tsx`:
  - Lưới `lg:grid-cols-[minmax(0,1fr)_var(--spacing-buy-panel-width)] lg:gap-x-6`.
  - Truyền `organizationName` vào hero, bỏ `<p>` cũ. `SaleStatusBanner` ngay dưới hero.
  - `TextSection` thành thẻ `rounded-xl bg-card p-card-padding shadow-card`, tiêu đề `text-h3`; `id` giữ.
  - `ReportLink` dùng `text-body-sm`.
- [x] `ticket-tiers.tsx`, panel và thẻ:
  - Panel chỉ từ `lg`, đặt trên khung bọc cả `section` lẫn thanh: `lg:rounded-xl lg:bg-card lg:p-card-padding lg:shadow-card`. `section` bỏ thẻ, tiêu đề `text-h2`. Dưới `lg` không có panel.
  - Thẻ `rounded-xl border border-border bg-card p-card-padding-sm lg:bg-background`, cách nhau `stack`.
  - Tên `text-label`, giá `text-price tabular-nums`, tình trạng `text-caption` muted. `lowStock` giữ `font-bold text-brand-text`.
  - Thẻ đang chọn viền 2px `foreground`, không nhảy bố cục.
- [x] `ticket-tiers.tsx`, thẻ không bán được: nền trong, `border-dashed border-border`, tên và giá muted. Giá gạch `line-through decoration-2` chỉ khi `SOLD_OUT`. `TierStatus` sang phải thành pill `rounded-full bg-muted` (`ticket-tier-status` giữ). `NOT_STARTED` hai dòng theo Quyết định 2.
- [x] `ticket-tiers.tsx`, chữ: `:195`, `:209`, `:264` đổi alias sang `text-body-sm`; bỏ dấu "·" `aria-hidden` khi giá và tình trạng tách chỗ.
- [x] `components/tickee/quantity-stepper.tsx`:
  - Track `rounded-full bg-muted p-1`. Nút `rounded-full bg-card`.
  - "+" bật `bg-btn-on-light text-btn-on-light-foreground`.
  - Nút tắt: không nền đậm, `text-muted-foreground`, bỏ `opacity-45`.
  - Số `text-body font-semibold tabular-nums`. `aria-disabled` và nhãn nút giữ.
- [x] `components/tickee/purchase-bar.tsx`:
  - `data-surface="ink-brand"`, `rounded-2xl`, cao 80 (nút 52 cộng đệm dọc 14).
  - Chú thích `text-caption text-muted-foreground`, tổng `text-total text-brand-text tabular-nums`.
  - Nút con: cao `control-height-bar`; ở tối là `button-ink` (`bg-btn-on-light text-btn-on-light-foreground`), đặt bằng selector con trong component.
  - Ở 320px tổng "12.500.000đ" một dòng, không đè nút, không cuộn ngang.
- [x] `app/globals.css`: thêm rule riêng `[data-theme='dark'] [data-surface='ink-brand'] { background-color: var(--primary); }` ngoài layer, có comment. Khối biến dùng chung với `brand` và `--bar` giữ.
- [x] `app/(public)/e/[slug]/loading.tsx`: lưới như `page.tsx`, hero skeleton `rounded-2xl` (cùng lề với hero), hai thẻ Hạng vé `rounded-xl`.
- [x] Trang tài khoản và Báo cáo (các file:dòng ở Code Map):
  - Đổi alias chữ.
  - Thẻ ở `consent-form.tsx:58` và `report-form.tsx:203` thành `rounded-xl`.
  - Bộ đếm ở `report-form.tsx:247` là `text-caption text-muted-foreground tabular-nums`.
- [x] `apps/web/e2e/*.spec.ts`: test mới ở sáng và tối, theo từng dòng I/O Matrix:
  - hero: đệm 10, bo 28, ảnh duotone, fallback, eyebrow, cỡ `<h1>` và phần mảnh, tròn icon, hàng BTC;
  - Hạng vé: các trạng thái và viền chọn;
  - màu stepper; màu, cao và nút của thanh mua;
  - tổng dài ở 320px;
  - viền nút giao diện, "Đăng nhập" `secondary`.

  Sửa `public-event.spec.ts:405-416` theo Quyết định 1. Test cũ khác chỉ sửa selector hay câu chữ.
- [x] `ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md` › Open items: thêm Q15 (ngày lặp giữa eyebrow và dòng giờ, hành vi giữ như code) và Q16 (nội dung avatar BTC, tạm là icon `Building2`).
- [x] `_bmad-output/implementation-artifacts/deferred-work.md`: thêm dòng "Đã xử lý" theo mẫu của file ngay dưới mục 12.4 (tổng của `purchase-bar` ở 320px), kèm bằng chứng file:dòng và test.

**Acceptance Criteria:**
- Given Trang Sự kiện ở 390px và 1280px, sáng và tối, then bố cục và giá trị khớp AC 12.4, không cuộn ngang ở 320px.
- Given người dùng bàn phím, when Tab qua hero, thẻ Hạng vé và thanh mua, then chỉ link, "Chia sẻ", nút stepper và nút thanh mua nhận focus, vòng focus hiện đủ (`focus-on-ink` trên mực, `focus-on-brand` trên chanh).
- Given đổi Sáng ↔ Tối khi đã chọn Vé, then số Vé đang chọn giữ.
- Given `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test` và `pnpm test:e2e`, then tất cả qua.

## Implementation Notes

- Quy trình (16/12/2026): intent_gap Triage #1 sửa tại chỗ thay cho revert, Mason chọn.
- Kiểm lượt code (16/12/2026):
  - `pnpm typecheck` 5/5; `pnpm lint:deps` sạch; `pnpm --filter @tickee/web test` 882/882.
  - `pnpm test:e2e`: 2038 passed, 32 skipped, 0 failed (11,5 phút).
  - Guard `lib/`/api rỗng, guard hex rỗng.
- Review (16/12/2026): 3 layer, 19 phát hiện gộp thành 17 mục (Review Triage Log). 1 intent_gap (#1) sửa tại chỗ, 8 patch, 8 bác; không mục hoãn mới.
- Kiểm sau patch (16/12/2026):
  - `pnpm typecheck` qua; `pnpm lint:deps` sạch; unit 882/882.
  - `pnpm test:e2e`: 2042 passed, 32 skipped, 0 failed (11,8 phút).
  - Guard `lib/`/api và hex rỗng.
- Matrix Test Audit: đủ 14 dòng I/O Matrix có test chạy qua, ở cả sáng và tối, ios-webkit và android-chromium:
  - `public-event.spec.ts` describe `Story 12.4 (light|dark)`;
  - `purchase.spec.ts` (tổng dài ở 320px).
- Kiểm thủ công trong Verification chưa làm. Đang ở `main` nên bước "Kiểm thủ công chưa làm" của step-05 bỏ qua, như 12.3.
  - Subagent code đã chụp bản build `next start` ở 320, 390, 1024 và 1280, sáng và tối.
  - Ảnh chụp ở `/private/tmp/claude-501/s/725362263763/scratchpad/shots/`; người chưa xem.

## Spec Change Log

## Review Triage Log

Ba layer chạy trên diff `git diff 5c6c9d74 f6e826f7` (85,4 kB): Blind Hunter 13, Edge Case Hunter 4, Verification Gap 2. Tổng 19 phát hiện; #1 và #2 gộp hai phát hiện cùng gốc.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|---|---|---|---|---|
| 1 | Blind #1, Edge #3 | `<h1>` hero 64px từ `lg` trong cột chữ hẹp: từ bị bẻ giữa chữ | medium | 1024px: khung 992, cột trái 548, trong hero 528, nửa cột 260, trừ `lg:px-6` còn 212px. 64px chứa khoảng 6 ký tự, nên "trường", "Marathon" bị `overflow-wrap: break-word` (globals.css:696) bẻ. Ở 1280 cột 340px. AC ghi `display` từ `lg`, nên sửa nào cũng lệch câu chữ AC | intent_gap |
| 2 | Blind #2, Edge #1 | Tổng 10 chữ số ở 320px làm nút co hơn nhãn | low | Chỉ khi Đơn ≥ 1.000.000.000đ trên màn 320px. 9 chữ số còn nút khoảng 88px. Dòng "Đã xử lý" chỉ nói "12.500.000đ". Muốn sửa phải thêm nhánh đổi cỡ | bác (hiếm, sửa thêm nhánh) |
| 3 | Blind #3 | Chế độ tương phản cao (forced-colors): nút stepper tắt trông như nút bật, vì mất `opacity-45` | low | `quantity-stepper.tsx` tắt chỉ còn `text-muted-foreground`; forced-colors thay màu tác giả. Phần viền chọn: trước đây không có trạng thái chọn, số lượng vẫn hiện, nên không thoái lui | patch |
| 4 | Blind #4 | Rule ngoài layer `[data-theme='dark'] [data-surface='ink-brand']` chặn `className` nền của nơi gọi | false | Hai nơi gọi (`ticket-tiers.tsx`, `checkout-order-form.tsx`) không truyền class nền nào. Rule đúng Design Notes | bác |
| 5 | Blind #5 | `PurchaseBar` đè mọi nút con; `variant="primary"` sai ở tối | false | Mỗi nơi gọi truyền đúng một `Button`. Spec yêu cầu hai trang giống nhau. Hover của `primary` chỉ là `brightness-92` (`button.tsx:29`), không đổi nền | bác |
| 6 | Blind #6 | Test "sắp hết chanh/ô-liu đậm" không kiểm màu của "Còn 7 vé" | low | `public-event.spec.ts` chỉ kiểm cỡ và độ đậm; màu chỉ kiểm cho "Vé VIP" | patch |
| 7 | Blind #7 | Test dùng RGB literal; chú thích `PALETTE` nêu `page` nhưng không có khóa | low | Literal là quy ước của repo (test ghim giá trị spine). Chú thích `public-event.spec.ts:489` sai | patch (chú thích) |
| 8 | Blind #8 | Thiếu test đổi giao diện khi đang mở trang, `NOT_STARTED` không có ngày, pill hai dòng ở 320px | low | Đổi giao diện dùng cùng selector CSS với lúc tải. `NOT_STARTED` không ngày đi chung nhánh `split < 0` với "Hết vé" (đã có test). Pill khoảng 200px, lòng thẻ 256px nên vừa | bác (thấp, không đường lỗi riêng) |
| 9 | Blind #9 | Viền nút giao diện và "Đăng nhập" `secondary` ảnh hưởng Landing, Dashboard, Admin mà không ai kiểm | false | `site-header` là component chung theo DESIGN.md › `site-header`. Khoảng `gap-1` có sẵn (`site-header.tsx:18`). Restyle Landing và Dashboard là 12.6–12.8 | bác |
| 10 | Blind #10 | Sprint `in-progress`, spec `in-review` lệch nhau | false | Trạng thái giữa chừng đúng quy trình: step-05 mới đặt sprint `review` | bác |
| 11 | Blind #11 | Trình đọc màn hình đọc ngày giờ hai lần | low | Eyebrow là `formatEventDateTime(startsAt)`; dòng giờ `formatEventTimeRange` mở đầu bằng đúng chuỗi đó (`packages/contracts/src/event.ts:441-446`) | patch (`aria-hidden` eyebrow, ghi vào Q15) |
| 12 | Blind #12 | `HeroTitle` chỉ tách tại " — ", hằng `3` | false | Quyết định 2(a) chốt " — ". `3` đúng bằng `' — '.length` | bác |
| 13 | Blind #13 | Skeleton không khớp bố cục thật; pill tình trạng nhảy chỗ khi tải xong | low | Skeleton đúng AC (hero `2xl`, hai thẻ `xl`). Stepper vốn cũng chỉ hiện sau khi tải số vé | bác (thấp, sửa không trực tiếp) |
| 14 | Verif #1 | Màu chữ của thanh mua khi không có tổng ("Hết vé", "Chọn vé để tiếp tục") chưa có test | medium | Gap đã kiểm sẵn: bỏ `text-foreground` thì chữ mực trên mực ở sáng, chữ sáng trên chanh ở tối, mà test vẫn xanh | patch |
| 15 | Verif #2 | Hàng BTC xuống dòng ở 1024px chưa có test | low | Gap đã kiểm sẵn: test chỉ chạy 320, 375, 390 và 1280 | patch |
| 16 | Edge #2 | Tên Hạng vé có cụm dài không ngắt gây tràn ngang ở 320px | low | Cột trái `min-w-min` lấy min-content; `<h3>` không có `wrap-anywhere`, mà `break-word` không làm giảm min-content. Trước đây cột là `min-w-0` | patch |
| 17 | Edge #4 | Ảnh hero đang tải hiện khối chanh lốm đốm | low | `<img>` chưa tải trong suốt; khung nền `duotone-highlight`; `::before` `lighten` mực vẫn ra chanh. Trước đây `<img>` có nền tối | patch (nền `bg-stage` cho `<img>`) |

## Design Notes

- **Tiêu đề hai phần:** render `{trước}{' '}<span className="block text-display-light">— {sau}</span>`. `textContent` vẫn là "trước — sau", nên tên truy cập và các test chữ không đổi. Tên không có " — " thì giữ một khối.
- **Chưa mở bán hai dòng:** tách tại " · " đầu tiên của chuỗi `tierStatusText`. Ngày giờ phía sau cũng chứa " · ", nên chỉ tách lần đầu. Giữ `<span className="sr-only"> · </span>` giữa hai dòng.
- **Viền chọn 2px không nhảy bố cục:** giữ viền 1px, thêm `ring-1 ring-inset ring-foreground` và `border-foreground`; hoặc viền 2px rồi bớt 1px đệm. Chọn cách nào miễn hộp không đổi cỡ.
- **Panel từ `lg`:** đệm của panel đặt trên khung bọc, không đặt trên `section`, để `purchase.spec.ts:1866-1874` (thanh thẳng mép `section`) vẫn đúng.
- **Thanh mua ở tối:** khối biến chanh đã có. Chỉ thiếu nền, nên thêm một rule ngoài layer để thắng `bg-bar`. Thanh Hết vé không có nút nên không bị ảnh hưởng.
- **Tổng dài ở 320px:** khoảng trống cho tổng chỉ còn khoảng 118px, trong khi "12.500.000đ" rộng 158px. Cho tổng `whitespace-nowrap` và để nút co theo nhãn (bỏ `w-35` cố định dưới `sm`, hoặc `min-w-0` kèm đệm ngang của nút). Đo lại bằng test ở 320px.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: pass.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh.
- `pnpm test:e2e` -- expected: 0 failed.
- `git diff 5c6c9d74 --stat -- apps/api packages apps/web/lib` -- expected: rỗng.
- `git diff 5c6c9d74 -U0 -- apps/web | grep '^+' | grep -E "className=.*#[0-9A-Fa-f]{3,6}"` -- expected: rỗng.

**Manual checks:**
- Bản build (`next start`) ở 320px, 390px và 1280px, sáng và tối:
  - Trang Sự kiện có ảnh và không ảnh;
  - đủ các trạng thái Hạng vé;
  - chọn Vé rồi đổi giao diện;
  - thanh mua với tổng 8 chữ số;
  - `/dang-nhap` (khách) và header khi đã đăng nhập.
