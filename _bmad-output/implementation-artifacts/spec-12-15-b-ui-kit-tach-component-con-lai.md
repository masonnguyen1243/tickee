---
title: 'Story 12.15-b: UI kit Mực & Chanh, tách component cho 8 khóa còn lại và checkin-progress'
type: 'refactor'
created: '2026-12-21'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '9408dcffc6e557ad4fe75148a032300e20403ea0'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-12-15-a-ui-kit-component-co-san.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau 12.15-a, `/ui-kit` còn thiếu 8 khóa `components` của DESIGN.md và mục ngoài khóa `checkin-progress`:
- `tag`, `ticket-tier-row`, `ticket-tier-row-unavailable`, `scanner-screen`;
- `landing-header`, `landing-hero`, `landing-stat`, `landing-cta`.

Các khối này đang là JSX nằm trong màn thật, chưa thành component, nên kit chưa lấy ra dùng được: ô Hạng vé của Trang Sự kiện, `<main>` của Màn quét, các khối Landing, phần hiển thị của tiến độ check-in. Kit vì thế chưa đạt AC "đủ 69 khóa cộng skeleton, checkbox, `checkin-progress`". Mục hoãn nguồn: `deferred-work.md`, mục `story: 12.15-b` ("Story 12.15-b: tách JSX thành component…").

**Approach:**
- Tách mỗi khối thành component đặt cạnh màn của nó. Màn thật gọi component đó và render y như trước: cùng DOM, class, `data-slot`, `id`, `aria`, câu chữ, thứ tự Tab, hành vi.
- Đưa chín mục vào kit theo khung của 12.15-a. Thêm nhóm "Landing" và bỏ đoạn "Chưa có trong kit".

## Boundaries & Constraints

**Always:**
- Mọi khối tách ra render **giống hệt** trước khi tách. Không thêm hay bớt phần tử bọc. Mọi test cũ của các màn đó xanh mà không sửa gì:
  - `landing.spec.ts`, `public-event.spec.ts`, `purchase.spec.ts`;
  - `checkin-invite.spec.ts`, `event-member-dashboard.spec.ts`, `checkin-scan.spec.ts`.
- Component mới chỉ nhận dữ liệu và callback qua props. Hook, fetch, `useLiveResource`, effect 401 và state của màn ở lại container như cũ.
- Kit theo đúng khung 12.15-a:
  - mỗi mục là `KitItem` có `data-kit-key` và nhãn tên khóa, dữ liệu tĩnh trong `kit-data.ts`;
  - đúng nhóm và thứ tự frontmatter;
  - mẫu rộng thì cuộn ngang, ở 320px trang không cuộn ngang.
- Ba mẫu sau đặt trong `KitInert`: `landing-header` (trùng link "Tickee — Trang chủ" và nút đổi theme), `landing-hero` (có `h1`), `scanner-screen` (landmark `main`).
- Test mới đặt trong `e2e/ui-kit.spec.ts`, `describe('Story 12.15-b (light|dark)')`. Số đo dùng `Math.round`; theme đặt bằng `page.emulateMedia({ colorScheme })`.
- Test của 12.15-a trong `ui-kit.spec.ts` (cùng Story 12.15) chỉ được đổi danh sách và số đếm theo bộ khóa đủ:
  - `PART_A_KEYS` thành đủ 69 khóa;
  - `EXTRA_KEYS` thêm `checkin-progress`;
  - số nhóm 5 → 6;
  - `INERT_KEYS` thêm ba khóa trên.

**Never:**
- Không đổi props, hành vi hay API của component đã có. Hàm nội bộ chưa export (`TierStatus`, `TicketTypeRow`, `ProgressSkeleton`, `HeroVisual`) được đổi chữ ký khi kết quả render y như cũ.
- Không đụng các phần sau:
  - `apps/api`, `packages/`, route, Tingee, phân quyền;
  - `lib/` (chỉ import, gồm `tierStatusText`, `checkinProgressCaption`, `scanView`);
  - `reveal.tsx`, logic của `product-demo.tsx`, `landing-cta.tsx` (`LandingCta` giữ tên và API).
- Không đổi câu chữ, thời gian hay chuyển động của Landing (marquee, `landing-rise`, Reveal).
- Không đổi `ScannerBackdrop` và ba mẫu `scanner-viewport` của 12.15-a.

**Quyết định** (Mason, 21/12/2026):
1. **`scanner-screen` trong kit: sửa CSS, không đổi API.** Luật `globals.css:259` thành `body:has([data-slot='scanner-screen']:not([data-kit-key] *))`. Đây là thay đổi duy nhất được phép ở `globals.css`. Kit đặt `ScannerScreen` thật trong `KitInert`, ép `min-h-0` bằng class con (như `dashboard-topbar`). Màn quét thật vẫn sơn `body` mực như cũ.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Đủ khóa | `/ui-kit` 390 và 1280, sáng và tối | Đủ 69 khóa + `checkbox`, `skeleton`, `checkin-progress`, mỗi khóa đúng một mục hiện, đúng 6 nhóm; không còn "Chưa có trong kit" | N/A |
| Màn thật | `/`, `/e/{slug}`, tab Check-in, Tổng quan Sự kiện, Màn quét | Test cũ của các màn xanh, không sửa | N/A |
| Ô Hạng vé | Mục `ticket-tier-row`, `ticket-tier-row-unavailable` | Chưa chọn ("Còn N vé"), đang chọn (viền 2px), sắp hết; Hết vé (giá gạch), Chưa mở bán hai dòng (giá không gạch), Đã đóng bán; stepper đổi số tại chỗ | N/A |
| Tiến độ check-in | Mục `checkin-progress` | Đang tải (2 ô skeleton), lỗi (banner + "Thử lại"), có số (k/N, thanh, hàng theo Hạng vé) | "Thử lại" không gọi mạng |
| Nền Màn quét | Mục `scanner-screen`, sáng và tối; Màn quét thật | Mẫu nền mực ở mọi theme; `body` của kit giữ nền trang; `body` Màn quét thật vẫn mực | N/A |
| Landing | Nhóm "Landing" | `landing-header`, `landing-hero` trong khung `inert`; `tag` đủ 5 màu pastel cao 34; `landing-stat` khối mực 4 số; `landing-cta` khối chanh | N/A |
| Không fetch | Tải kit, bấm mọi nút mẫu | Như 12.15-a: không request `/api/` hay API nào ngoài của header | N/A |

</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web`. L = `app/(landing)`, P = `app/(public)/e/[slug]`, E = `app/(dashboard)/btc/[orgId]/su-kien/[eventId]`, K = `app/(public)/ui-kit`.

Landing (server component, không async; `metadata` ở lại `page.tsx`):
- `L/layout.tsx:17-22`: `div[data-slot=landing-header-bar]` (sticky, `-mx-gutter-mobile md:-mx-8`, `[&_header]:min-h-21`) bọc `<SiteHeader compact />`. Tách thành `LandingHeaderBar`, không props.
- `L/page.tsx:135-171`: hero là `StageBlock` có `aria-labelledby="landing-title"`, `h1#landing-title`, `HeroVisual` (:63-124), `LandingCta`, link `#hanh-trinh`. `JOURNEY_ID` (:24) dùng chung với `section#hanh-trinh` (:200), nên đưa thành hằng export chung. Tách thành `LandingHero`.
- `L/page.tsx:183-193`: `tag` là chính `li` của marquee: lớp `inline-flex min-h-[34px] … rounded-full px-4 text-caption-strong`, nền `PASTEL[i % 5]` (:52); bản lặp mang `landing-marquee-dup` và `aria-hidden`. Tách thành component render đúng `li` đó (màu, cờ bản lặp, chữ). Đây là chỗ duy nhất dùng pastel.
- `L/page.tsx:226-240`: `landing-stat` là cả khối mực: `StageBlock > ul > li > Reveal > div[data-slot=landing-stat]` với 3 `span`, dữ liệu `STATS` (:41-46). Tiêu đề `stats-title` (:215-221) ở ngoài khối. Tách thành `LandingStats`, giữ `Reveal` bên trong.
- `L/page.tsx:248-257`: `landing-cta` là `section[aria-labelledby=final-cta-title][data-surface=brand]`, gồm `h2#final-cta-title` và `LandingCta variant="primary-on-light" size={null}`. `Reveal` (:243) ở ngoài. Tên `LandingCta` đã dùng cho nút, nên khối đặt tên khác (vd. `LandingCtaBlock`).
- `LandingCta` dùng chung khóa query `me` và memberships với `AccountMenu` của header, nên mẫu trong kit không thêm request.
- Test nhạy DOM (`e2e/landing.spec.ts`):
  - 4 `landing-stat` (:72, :252);
  - `stat.locator('> span')` (:878);
  - hero là `stage-block` **đầu tiên** (:410), `h1.nextElementSibling` (:594-608), `h1.children` (:627);
  - marquee `preceding-sibling::span` (:740), màu `pastel[(i%8)%5]` (:772), 8 `li[aria-hidden]` (:1011);
  - CTA rộng bằng hero (:943), tiêu đề đúng 1 `span` (:948).

Trang Sự kiện:
- `P/ticket-tiers.tsx:246-286`: một `li` trong `TicketPicker` (:174):
  - `data-slot` là `ticket-tier-row` hoặc `-unavailable`; lớp ở :249-253;
  - `h3`, mô tả, `p[data-slot=ticket-tier-price]` (gạch ngang chỉ khi SOLD_OUT);
  - `QuantityStepper` chỉ khi đang bán (:276-282);
  - status đứng trong cột trái khi bán được (:272), sau chỗ stepper khi không bán (:285).
- Trạng thái của ô Hạng vé:
  - `unavailable = tier ? !tierStatusText(tier).available : false` (:236), `showStatus` (:240).
  - `TierStatus` (:68) đang tìm lại tier trong `availability`, được đổi sang nhận `tier`.
  - `orderLimitNoteId = useId()` (:205) giữ ở `TicketPicker`, truyền xuống làm `incrementDescribedBy` (`purchase.spec.ts:387-390` so hai id).
- Tách thành `TicketTierRow`, cùng file hoặc file mới cùng thư mục. `key` đặt ở nơi gọi.
- Test nhạy DOM (`public-event.spec.ts`):
  - `[data-slot^="ticket-tier-row"]` (:69);
  - 2 ô unavailable (:173);
  - `row.locator('h3')` (:670);
  - không có `group` (:713);
  - `pill.locator('> span')` (:733-734).
- Trạng thái lấy từ `lib/event/public-sale.ts:45` (chỉ import):
  - ON_SALE: "Còn N vé", `lowStock` khi còn ít;
  - NOT_STARTED: hai dòng "Chưa mở bán / mở …" (:86-100);
  - CLOSED, SOLD_OUT, PAUSED, UNAVAILABLE.
- Ở `lg` ô có nền `bg-background`, vì ở màn thật nằm trên panel `lg:bg-card`. Mẫu kit đặt trong `ul` trên `KitCard`.

Tab Check-in:
- `E/checkin-progress.tsx`:
  - `CheckinProgress` (:83): phần dữ liệu ở :84-109 (`useLiveResource`, effect 401, `stale`), phần render ở :111-171.
  - Ba nhánh render: loaded (`StatCard` + `ProgressBar` + caption `aria-live` + `div[data-slot=checkin-progress-types]` với `TicketTypeRow` :53); lỗi (`checkin-progress-error`, `StatusBanner`, "Thử lại"); còn lại `ProgressSkeleton` (:42, `min-h-[154px]`).
  - `CheckinOverviewProgress` (:181) render cùng hình, không có khối Hạng vé, `section` mang `data-source="overview"`.
- Tách một `CheckinProgressView` thuần cho cả hai container:
  - state `loading | error{message, retrying, onRetry} | ready{checkedInCount, validTicketCount, ticketTypes?, caption}`;
  - `source?`;
  - `titleId` dùng `useId` trong view được.
- Nơi gọi: `checkin-tab.tsx:66, :69`.
- Test nhạy DOM:
  - `checkin-invite.spec.ts:446-449`: `[data-slot="checkin-tab"] > section` theo thứ tự, nên view trả thẳng `section`;
  - `checkin-invite.spec.ts:1146`: đúng 2 ô skeleton;
  - `event-member-dashboard.spec.ts:362, 715, 1052, 1312`: `data-source="overview"`.

Màn quét:
- `app/(checkin)/layout.tsx:23-29`: `<main data-theme="dark" data-slot="scanner-screen" className="mx-auto flex min-h-dvh … bg-scanner-screen pt/pr/pb/pl-[env(safe-area-inset-*)] text-foreground">`. Tách thành `ScannerScreen({ children })`.
- `globals.css:259`: `body:has([data-slot='scanner-screen'])` sơn `body`, nằm ngoài `@layer`.
- `checkin-scan.spec.ts:1278` (`closest('[data-slot="scanner-screen"]')`), `:1343-1349` (tag `MAIN`, màu phần tử và `body`, bề rộng).

Kit (K):
- `ui-kit.tsx`: bỏ `PART_B_KEYS`, `PendingKeys`; thêm nhóm "Landing" sau "Dashboard BTC & Quản trị Tingee", trước "Mẫu khác".
- Vị trí từng mục:
  - `kit-shared.tsx`: `tag` sau `checkbox`, trước `status-badge`;
  - `kit-buyer.tsx`: hai ô Hạng vé sau `event-card`, trước `quantity-stepper`;
  - `kit-checkin.tsx`: `scanner-screen` đầu nhóm, trước `scanner-viewport`. Mẫu chứa một `ScannerViewport` tĩnh, không mang `data-kit-scanner`;
  - `kit-dashboard.tsx`: `checkin-progress` ngay sau `stat-card-revenue`;
  - `kit-landing.tsx` (mới): bốn khóa `landing-*`.
- Khung cho Landing:
  - header ép `static` qua `[&_[data-slot=landing-header-bar]]:static` như `dashboard-topbar` (`kit-dashboard.tsx:172`);
  - lề âm (`-mx-gutter-mobile`, `md:-mx-8`) cắt bằng `overflow-hidden` của khung.
- `e2e/ui-kit.spec.ts`:
  - `ORDER` chèn `checkin-progress` sau `stat-card-revenue`;
  - các danh sách đổi như Boundaries;
  - test 3 backdrop quét của 12.15-a giữ nguyên.
- `DESIGN.md:578` (ghi chú `/ui-kit`): kit đủ 69 khóa + `checkbox`, `skeleton`, `checkin-progress`.

Tác dụng phụ chấp nhận, chỉ ở kit:
- `html:has([data-slot=landing-header-bar])` (`globals.css:744`) đổi `scroll-padding-top`. Luật của `dashboard-header-bar` (:757) đứng sau nên vẫn thắng.
- Link của `LandingCta`, `landing-cta` prefetch ở bản build.

## Tasks & Acceptance

**Execution:**
- [x] `app/(landing)/` (`layout.tsx`, `page.tsx`, file component mới): tách `LandingHeaderBar`, `LandingHero`, tag của marquee, `LandingStats`, khối CTA cuối; trang gọi lại, DOM y như cũ.
- [x] `P/ticket-tiers.tsx` (và file mới nếu tách): `TicketTierRow`, `TierStatus` nhận `tier`; `TicketPicker` gọi lại.
- [x] `E/checkin-progress.tsx`: `CheckinProgressView` dùng cho `CheckinProgress` và `CheckinOverviewProgress`.
- [x] `app/(checkin)/layout.tsx` (+ file component): `ScannerScreen`; sửa luật `globals.css:259` theo Quyết định 1.
- [x] K: thêm chín mục theo Code Map, dữ liệu tĩnh ở `kit-data.ts`, bỏ "Chưa có trong kit".
- [x] `e2e/ui-kit.spec.ts`: đổi danh sách và số đếm của test 12.15-a; thêm `Story 12.15-b (light|dark)` phủ mọi hàng Matrix trừ "Màn thật" (do test cũ phủ).
- [x] `DESIGN.md`: sửa ghi chú `/ui-kit`.

**Acceptance Criteria:**
- Given mọi hàng Matrix, when đo ở sáng và tối, then ra đúng cột Expected.
- Given `pnpm test:e2e`, then mọi test qua. Test cũ ngoài `ui-kit.spec.ts` không sửa dòng nào. `ui-kit.spec.ts` chỉ đổi những gì Boundaries cho phép.

## Implementation Notes

- Subagent (21/12/2026) làm đủ Tasks. JSX của mỗi khối tách ra so với `baseline_tree` bằng `diff` từng đoạn: giống từng dòng, chỉ khác chỗ dữ liệu thành props.
- Component mới, đặt cạnh màn (Landing không `'use client'`: là server component ở trang, client component khi kit import):
  - `app/(landing)/landing-header-bar.tsx` `LandingHeaderBar`; `landing-hero.tsx` `LandingHero` (kèm `HeroVisual` nội bộ, hằng `JOURNEY_ID` export, trang import lại cho `section#hanh-trinh`); `pastel-tag.tsx` `PastelTag` (`pastel`, `duplicate`, chữ) và `TAG_PASTELS`; `landing-stats.tsx` `LandingStats` (giữ `STATS`, `Reveal` bên trong); `landing-cta-block.tsx` `LandingCtaBlock` (`Reveal` vẫn ở trang). `metadata` ở lại `page.tsx`.
  - `app/(public)/e/[slug]/ticket-tier-row.tsx`: `TicketTierRow` (`ticketType`, `tier`, `showStatus`, `quantity`, `max`, `incrementDescribedBy`, `onQuantityChange`) và `TierStatus({ tier })` (không có `tier` → skeleton). `TicketPicker` tính `showStatus`, `plusCeiling` ở nơi gọi; `orderLimitNoteId` vẫn của `TicketPicker`. `plusCeiling` nay tính cho mọi ô (hàm thuần, trả 0 khi không đang bán), render không đổi.
  - `checkin-progress.tsx`: `CheckinProgressView({ state, source? })` và kiểu `CheckinProgressState` (`loading | error{message, retrying, onRetry} | ready{checkedInCount, validTicketCount, ticketTypes?, caption}`); `useId` chuyển vào view. Hai container giữ hook, `useLiveResource`, effect 401, `stale`, chỉ dựng `state`.
  - `app/(checkin)/scanner-screen.tsx`: `ScannerScreen({ children })`; layout gọi lại. `globals.css`: đổi selector theo Quyết định 1, thêm một câu vào chú thích của luật.
- Kit:
  - `tag` (nhóm Dùng chung, sau `checkbox`): 5 `PastelTag` trong `ul`, đủ năm nền, không bản lặp.
  - `ticket-tier-row`, `-unavailable` (Người mua, sau `event-card`): mỗi trạng thái một `KitSample` gồm `KitCard > ul > TicketTierRow`; stepper giữ số trong trang, trần "+" tính bằng `plusCeiling` như `TicketPicker` (giới hạn Vé/Đơn mẫu 4).
  - `scanner-screen` (đầu Soát vé): `ScannerScreen` thật chứa một `ScannerViewport` tĩnh, trong `KitInert` rộng bằng cột 480, ép `[&_[data-slot=scanner-screen]]:min-h-0` và `[&_[data-slot=scanner-camera]]:min-h-76` (như backdrop của 12.15-a, để khung ngắm hiện đủ).
  - `checkin-progress` (sau `stat-card-revenue`, `wide`): ba mẫu `CheckinProgressView` (đang tải, lỗi, có số). "Thử lại" của mẫu lỗi chỉ bật spinner một giây; mô tả lỗi là `GENERIC_ERROR` (import từ `lib/api/message-of`).
  - `kit-landing.tsx` (nhóm Landing, sau Dashboard, trước "Mẫu khác"): bốn mục `wide`. Lệch nhỏ so với Design Notes: khung `inert` của header và hero thêm đệm đúng bằng lề âm (`px-gutter-mobile md:px-8`, `px-gutter-mobile md:px-0`) để thanh và hero vừa khít khung, không mất đệm trong; header thêm viền `border` để thấy khung trên nền trang. `overflow-hidden` vẫn giữ.
  - `ui-kit.tsx`: bỏ `PART_B_KEYS`, `PendingKeys`.
- Test: phần 12.15-a của `ui-kit.spec.ts` chỉ đổi danh sách (`PART_A_KEYS` 69 khóa, khớp frontmatter theo thứ tự; `EXTRA_KEYS`, `ORDER`, `INERT_KEYS`), chú thích của hai danh sách, số nhóm 5 → 6; import thêm `checkin-mock`, `identity-mock` cho test mới. `Story 12.15-b (light|dark)`: Đủ khóa (390, 1280), Ô Hạng vé, Ô không bán được, Tiến độ check-in, Nền Màn quét (kit và Màn quét thật `/events/:id` với API giả), Landing (thanh và hero nằm trọn trong khung ở 1280 và 390), Hẹp 320. Không có test "Không fetch" riêng: test của 12.15-a đã bấm mọi nút của mọi mục.
- Sau review: thêm test mới (không sửa dòng cũ) ở `public-event.spec.ts` (skeleton khi `/availability` đang tải; Hạng vé thiếu trong số vé chỉ hiện giá) và `event-member-dashboard.spec.ts` (khối tiến độ đọc từ Tổng quan: "12/40" kèm "Cập nhật liên tục"; Tổng quan lỗi 5xx → banner có "Thử lại").
- Kiểm chứng (21/12/2026): `pnpm typecheck`, `pnpm lint:deps` (không vi phạm), `pnpm --filter @tickee/web test` (1245 ca) xanh; build rồi `pnpm test:e2e` cả bộ: 3188 passed, 64 skipped, 0 đỏ (23,1 phút, không gặp E2-8). Scope guard so `baseline_tree`: `apps/api`, `packages`, `apps/web/lib` không đổi; `apps/web/e2e` chỉ đổi `ui-kit.spec.ts`.

- Vá sau review (21/12/2026): 9 mục patch của Review Triage Log (#1, 2, 4, 5, 6, 7, 12, 13, 16) do chính subagent triển khai sửa: hai cặp test màn thật mới ở trên; chú thích `ScannerBackdrop`, hai chú thích `globals.css` (chỉ chú thích), docstring `PastelTag` ("Dùng chung"); note mục `tag` (34px như marquee, 26px của frontmatter chưa màn nào dùng); `TierRowDemo` dùng `plusCeiling`; test Landing kiểm khung thêm ở 390; bỏ test "Không fetch" trùng của 12.15-b.
- Kiểm cuối (21/12/2026, cây `bd157d2e`): `pnpm typecheck`, `pnpm lint:deps`, unit 1245/1245, build xanh; `pnpm test:e2e` cả bộ 3192 passed, 64 skipped, 0 đỏ (24,8 phút). Matrix Test Audit: mỗi hàng có test và đã chạy qua trong lượt này ("Màn thật" bằng test của sáu file màn, cộng bốn test mới). Scope guard so `baseline_tree`: `apps/api`, `packages`, `apps/web/lib` không đổi. `apps/web/e2e`: ngoài `ui-kit.spec.ts` còn `public-event.spec.ts` (+39/−0) và `event-member-dashboard.spec.ts` (+35/−0), chỉ thêm test mới theo review #1, #2, không dòng cũ nào đổi.
- Đóng (21/12/2026): spec `done`; sprint 12.15 → `review` (12.15-b là spec con cuối). Trên `main`, không commit (Mason dặn commit chung khi xong phần giao diện); bỏ qua kiểm thủ công (spec không có mục), dòng "Đã xử lý" của mục hoãn `story: 12.15-b`, và sprint `done`.

## Spec Change Log

## Review Triage Log

Lượt 1 (21/12/2026, diff so `baseline_tree`, 109,6 kB): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG).

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | VG | `CheckinOverviewProgress` dựng `state` mới nhưng không test nào đọc giá trị hay trạng thái lỗi của khối overview | medium | Lỗ hổng do VG lập: e2e chỉ kiểm `toBeVisible` và màu (`event-member-dashboard.spec.ts:362, 715, 1052, 1304-1325`), fixture `emptyOverview` là 0/0 nên đảo hai số vẫn qua | patch: test mới (12/40, caption; lỗi lần đầu có "Thử lại") |
| 2 | VG | Hợp đồng `showStatus`/`tier` của `TicketTierRow` (skeleton khi đang tải, không gì khi Hạng vé thiếu trong số vé) chưa có test trên trang thật | medium | Lỗ hổng do VG lập: không fixture nào thiếu Hạng vé, không assertion skeleton của ô; `TierStatus` nay hiện skeleton khi `tier` thiếu, chỉ còn `showStatus` chặn | patch: hai test mới ở `public-event.spec.ts` |
| 3 | VG, EC, BH | Kit đặt `<main>` thật của `ScannerScreen` trong `<main>` của layout `(public)`: HTML không hợp lệ | low | Có thật (`kit-checkin.tsx:101-111`, `(public)/layout.tsx:14`); khung `inert` + `aria-hidden` nên trình đọc màn hình không thấy; trang kit nội bộ có cổng env. Sửa cần prop `as` (đổi API), đúng phương án Mason không chọn ở Quyết định 1 | reject |
| 4 | BH | Chú thích `ScannerBackdrop` nói slot `scanner-screen` "đổi nền cả body" | low | `kit-checkin.tsx:18-22`; sau Quyết định 1 slot trong `[data-kit-key]` không sơn `body` nữa, lý do thật là ba mẫu phải bấm được và không thêm landmark `main` | patch |
| 5 | BH | `globals.css` chú thích trỏ chỗ cũ | low | `:256` "`<main>` của layout", `:740` "`[&_header]:min-h-21` ở `app/(landing)/layout.tsx`"; nay ở `scanner-screen.tsx`, `landing-header-bar.tsx` | patch |
| 6 | BH | Docstring `PastelTag` ghi "DESIGN.md › Landing" | low | DESIGN.md:600 đặt `tag` ở "Dùng chung" (từ :582 tới :654), kit cũng đặt ở Dùng chung | patch |
| 7 | BH | `tag` trong kit cao 34, frontmatter ghi 26px, không ghi chú | low | DESIGN.md:195 `height: 26px`; :600 "trong `landing-marquee` cao 34px"; code chỉ có cỡ marquee; note của mục không nói | patch: note của mục |
| 8 | BH | Không test nào đếm landmark `main` của kit | false | Test inert của 12.15-a (`ui-kit.spec.ts:479-489`) bắt mỗi khóa trong `INERT_KEYS` (có `scanner-screen`) có đúng một khung inert; test 12.15-b tìm `[data-kit-inert] [data-slot="scanner-screen"]`; bỏ inert là đỏ | reject |
| 9 | BH | Kit thiếu trạng thái ô Hạng vé: PAUSED, UNAVAILABLE, skeleton, chỉ giá, stepper chạm trần | false | DESIGN.md:663-667 quy định Đang chọn, Sắp hết, Hết vé, Chưa mở bán, Đã đóng bán; kit hiện đủ cả năm | reject |
| 10 | BH | Kit thiếu caption "Cập nhật lúc…" và bản overview của `checkin-progress` | low | Matrix chỉ định đang tải, lỗi, có số; bản overview khác mỗi `data-source` và không có khối Hạng vé. Ít ai cần, thêm mẫu là hơn một sửa trực tiếp | reject |
| 11 | BH | Test ô Hạng vé không kiểm nền `lg`, tên/giá muted, gạch 2px | false | Trang thật đã kiểm trên cùng component: `public-event.spec.ts:893-909` (1280, thẻ Hạng vé nền page), `:701-707` (h3, giá muted, `text-decoration-thickness` 2px) | reject |
| 12 | BH | Khung header và hero chỉ kiểm nằm trọn ở 1280, nơi lề âm không có tác dụng | low | `kit-landing.tsx` bù `-mx-gutter-mobile` bằng đệm khung; dưới `md` sai lệch bị `overflow-hidden` cắt lặng lẽ, test 320 chỉ đo `figure` | patch: kiểm thêm ở 390 |
| 13 | BH | Test 12.15-b lặp test 12.15-a; `toBe(7)` dễ gãy | low | "Không fetch" của 12.15-b trùng hẳn test 12.15-a (`ui-kit.spec.ts:407-440` bấm mọi nút không inert trong mọi `[data-kit-key]`, kiểm request), tốn thêm lượt mở kit trên bộ đã hay quá tải (E2-8). "Hẹp 320" thêm kiểm từng mục nên giữ | patch: xóa test trùng |
| 14 | BH | `CheckinProgressView` ở chung file với container, kit kéo theo hook và fetcher | low | Code Map đặt view trong `checkin-progress.tsx`; kit không gọi hook nào, chỉ thêm module vào bundle trang kit. Tách file là hơn một sửa trực tiếp | reject |
| 15 | BH | Hai container còn lặp effect 401 và `stale` | low | Có từ trước (story này còn giảm lặp); sửa cần hook mới, trái Always "hook, effect 401 ở lại container như cũ" | reject |
| 16 | BH | `TierRowDemo` tự tính trần, `SampleTierRow.id` không được đọc | low | `kit-buyer.tsx` dùng `Math.min(remaining, 4)` thay `plusCeiling` của `TicketPicker`; `id` chỉ dựng `ticketTypeId` | patch: dùng `plusCeiling` |
| 17 | BH | Vòng màu pastel viết hai chỗ với `!` | low | `page.tsx` và `kit-shared.tsx`; kết quả đúng ở cả hai. Helper mới là thêm API, hơn một sửa trực tiếp | reject |
| 18 | BH | Chỉ luật quét có ngoại lệ kit; CSS phụ thuộc `data-kit-key` không ghi | false | `scroll-padding-top` của `landing-header-bar` trên kit là tác dụng phụ spec đã chấp nhận (Code Map); đổi tên `data-kit-key` làm đỏ test "Nền Màn quét" (`body` phải giữ nền trang) | reject |
| 19 | BH | Tên `PART_A_KEYS` nay chứa đủ 69 khóa | low | Boundaries (frozen) cho test 12.15-a chỉ đổi danh sách và số đếm, ghi rõ "`PART_A_KEYS` thành đủ 69 khóa" | reject |
| 20 | BH | Mục hoãn `story: 12.15-b` chưa có dòng "Đã xử lý", sprint chưa đổi | false | Trên `main` quy trình không ghi "Đã xử lý" vào `deferred-work.md`; sprint đồng bộ ở step-05 | reject |

## Design Notes

**Vì sao giữ `ScannerBackdrop`.** `ScannerScreen` là `main`. Đặt ba mẫu `scanner-viewport` vào trong nó thì kit có bốn landmark `main`. Bọc `inert` thì không bấm được "Tra tay", mà test 12.15-a cần bấm nút đó. Vì vậy chỉ mục `scanner-screen` dùng component thật, trong khung `inert`.

Khung kit cho mẫu có lề âm:

```tsx
<KitItem k="landing-header" wide>
  <KitInert className="overflow-hidden rounded-xl [&_[data-slot=landing-header-bar]]:static">
    <LandingHeaderBar />
  </KitInert>
</KitItem>
```

## Verification

**Commands:**
- `pnpm typecheck`, `pnpm lint:deps`, `pnpm --filter @tickee/web test`: qua.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm test:e2e`: qua. Lượt đủ đỏ hàng loạt vì hết giờ khi máy quá tải thì chạy lại file đỏ, ghi E2-8.
- Scope guard: `git diff <baseline_tree> <cây mới> --stat -- apps/api packages apps/web/lib` rỗng.
- Test cũ không sửa: `git diff <baseline_tree> <cây mới> --stat -- apps/web/e2e` chỉ có `ui-kit.spec.ts`.
