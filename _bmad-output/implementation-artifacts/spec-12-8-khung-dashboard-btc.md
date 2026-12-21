---
title: 'Story 12.8: Khung Dashboard BTC: topbar mực, sidebar, thanh tab đáy và page-heading'
type: 'feature'
created: '2026-12-17'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '42f09b2807b98c9feebf62ef4b40ab31b35254e0'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Khung Dashboard BTC còn hình cũ. Thanh header trắng `bg-card` chỉ nằm trên cột nội dung, nút bị ép nền `muted`. Sidebar nền mực, mục chọn là vạch trái chanh, và vòng focus trên mực chỉ 2.86:1 (mục hoãn 12.2 Triage #16). `bottom-tab-bar` nền `bar` có vạch 2px. `page-heading` dùng `text-headline`. Header dính chưa có `scroll-padding-top` (mục hoãn 12.2 Triage #3, #19, phần Dashboard).

**Approach:** Restyle theo DESIGN.md › Components › Dashboard BTC (`dashboard-topbar`, `dashboard-sidebar`, `organization-switcher`, `bottom-tab-bar`, `page-heading`) và AC 12.8, chỉ bằng JSX, `className`, CSS:
- Topbar mực (`data-surface="ink"`) tràn hết khung, nằm trên cả sidebar.
- Sidebar nền surface, mục chọn là pill chanh.
- Tab bar mực, mục chọn có pill chanh sau icon.
- Page-heading `h2`/`h1` có phần mảnh.

Mực chỉ ở topbar và tab bar. Hành vi, quyền, câu chữ và mục điều hướng giữ như code.

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện (hàng rào Epic 12). Giữ mọi móc kiểm và thứ tự Tab: "Bỏ qua đến nội dung" vẫn là điểm Tab đầu tiên.
  - `data-slot`: `dashboard-header-bar`, `dashboard-sidebar`, `bottom-tab-bar`, `bottom-tab-bar-sheet`, `nav-badge`, `organization-switcher`, `organization-avatar`, `organization-switcher-name`, `organization-name`, `member-account-header`, `assigned-event-picker`, `assigned-event-item`.
  - `aria-current`, `data-active`, `aria-label`, `aria-hidden`, tên truy cập.
- Màu lấy từ token hoặc biến, `className` không có hex. Mực của thanh chỉ đến từ `data-surface="ink"`, nên chữ, nút và vòng focus trên thanh dùng biến của bề mặt (vòng `focus-on-ink`).
- Vòng focus 3px cách 3px. Topbar dính không che phần tử được focus, kể cả vòng của nó. Khung cuộn chứa phần tử focus được (sidebar) chừa ít nhất 6px.
- Chiều cao topbar, mép dính của sidebar và `scroll-padding-top` dùng cùng một đơn vị: rem (`--spacing`), như bài học 12.7 Triage #2.
- E2e: với test cũ chỉ sửa selector hay câu chữ, trừ Quyết định bên dưới. Test có `hover:` chạy trong `describe` với `test.use({ isMobile: false, hasTouch: false })` (bài học 12.7). Cột hay khối dịch bằng `-translate-*` thì kiểm thuộc tính `translate`, không chỉ `transform`.
- Alias chữ trong file chạm: `text-meta` → `text-body-sm`, `text-headline` → `text-h2`. Ngoại lệ theo AC: vai trò ở switcher dùng `text-caption`; `h1` của page-heading dùng `text-h2 md:text-h1`.

**Never:**
- Không sửa `lib/organizer/nav.ts` và mọi file `lib/**`.
- Không sửa hook, state, query, effect trong `dashboard-shell.tsx`. Chỉ đổi JSX và `className` của các nhánh render: khung chờ, nhánh `!access` và khung chính.
- Không sửa `apps/api`, `packages/contracts`, route.
- Không sửa `SiteHeader`, `AccountMenu`, `ThemeToggle`, `Wordmark`, `LogoMark`. Chúng dùng chung với Landing, Người mua, `/btc` và Quản trị; AC 12.8 cấm đổi chúng do story này.
- Không dựng:
  - breadcrumb;
  - "Quét vé" dưới nav sidebar (Q2);
  - số dư Token ở topbar (Q3);
  - chân "Closed Beta".
- Không thêm, bớt hay đổi thứ tự mục điều hướng. Không thêm prop, nút hay meta cho `PageHeading`.
- Không xoay phần tử nào. Ngoài nút chính, mục đang chọn và cột biểu đồ, khung chỉ dùng đen, trắng, xám.
- Không đổi layout `(admin)` (12.13). Quản trị và `/btc` dùng chung `PageHeading`, nên chỉ nhận cỡ tiêu đề mới.
- Mục trong Sheet "Thêm" giữ như code; chỉ `organization-switcher` trong đó đổi.
- Không gộp hay đổi cỡ `nav-badge` (chỉ đổi màu ở sidebar). Badge trong tab bar giữ `bg-primary text-primary-foreground`.

**Quyết định (Mason, 17/12/2026):**
1. `e2e/review-queue.spec.ts:731-732` được đổi (ngoại lệ luật test cũ): hai assertion của badge sidebar kiểm màu mới, nền `ink` và chữ `ink-accent`, bằng `toHaveCSS`; tên test đổi cho đúng. Câu "Cần xử lý, 3 mục" và phần `md`–`lg` của test giữ nguyên.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Topbar sáng | Owner, `/btc/{orgId}`, 1280px | `dashboard-header-bar` mang `data-surface="ink"`, nền `ink`. Thanh tràn từ x=0 tới hết khung nhìn, nằm trên sidebar. Mép trên sidebar bằng mép dưới thanh. Thanh vẫn dính đỉnh khi cuộn. Phần `header` cao 60 (`min-h-15`), padding ngang 24 | N/A |
| Nội dung topbar | như trên | Icon logo chanh `ink-accent`, chữ wordmark `ink-foreground`, giữ tên "Tickee — Trang chủ". Menu tài khoản `button-ghost` sm, chữ `ink-foreground`, không nền ép. Nút giao diện tròn 40, viền 1px `ink-border`, mép phải cách mép khung 24. Vòng focus `focus-on-ink` | N/A |
| Topbar tối | `data-theme="dark"` | Nền `ink-dark`, viền dưới 1px `ink-border`. Không dùng `muted` hay `brand-text` trên thanh | N/A |
| Menu tài khoản | Mở menu trên topbar | Menu portal theo theme app (sáng/tối), không nền mực, không nằm trong `data-surface="ink"`. Esc đóng và trả focus về nút | N/A |
| Focus dưới topbar | Cuộn xuống, Shift+Tab lên phần tử đã cuộn qua | `html` `scroll-padding-top` = `calc(var(--spacing) * 15 + 1px + 6px)` (67px ở cỡ gốc 16). Cả phần tử lẫn vòng focus nằm dưới thanh | N/A |
| Sidebar từ `lg` | 1280px | Nền `surface`, rộng 248, viền phải 1px `border`, padding 18×14. Mục là pill cao 42, `body-sm` 500, icon `muted`. Rê chuột lên mục chưa chọn thì nền `hover` (test chế độ chuột) | N/A |
| Mục đang chọn | Đang ở trang của mục | Pill `brand`, chữ và icon `on-brand` 700, giữ `aria-current="page"` và `data-active`. Không có vạch trái (`::before` không vẽ). Vòng focus là vòng của nền sáng (`focus`, tối `focus-dark`), không ô-liu trên mực | N/A |
| Sidebar `md`–`lg` | 900px | Rộng ≤ 64, chỉ icon, nền `surface`. Mục chọn là pill `brand` với icon `on-brand`. Tooltip tên mục như code | N/A |
| Badge sidebar | `openCount` 3 | `nav-badge` ở sidebar có nền `ink`, chữ `ink-accent`. Ở tối: nền `hover-dark`, viền 1px `input-border-dark`, chữ chanh. Giữ `aria-hidden`, tên mục "Cần xử lý, 3 mục". Badge ở tab bar giữ chanh, chữ mực | N/A |
| Switcher | Owner, từ `lg` và trong Sheet "Thêm" | Khung viền 1px `border`, bo `lg` 20, padding 10×12. Ô logo 34 nền `sunken`, bo `sm` 12. Tên `label`, vai trò `caption` `muted`. Không còn màu stage. Ở `md`–`lg` chỉ ô logo. Tài khoản Thành viên: nút "Sự kiện được giao" cùng khung | N/A |
| Khung chờ | Memberships đang tải | Chỗ giữ sidebar nền `surface` với viền phải, không nháy mực. Topbar vẫn hiện | N/A |
| Tab bar | 390px, Owner | `bottom-tab-bar` mang `data-surface="ink"`, nền `ink`, cao ≥ 64 tính tới mép dưới khung nhìn. Chữ và icon `ink-muted`. Mục chọn: chữ `ink-accent`, pill `brand` 52×30 sau icon, icon `on-brand`, giữ `aria-current`, không vạch 2px. Tối: nền `ink-dark`, viền trên 1px `ink-border`. `scroll-padding-bottom` vẫn 70px. Một mục thì ẩn | N/A |
| Page-heading | Mọi trang Dashboard | Eyebrow `eyebrow` `muted`. `h1` 40px từ `md`, 28px dưới `md`, giữ `wrap-break-word`. Tên có " — " thì phần sau là `<span>` nét 300 cùng dòng, nằm trong `h1`, `textContent` giữ tên gốc. Không `overflow: hidden` | N/A |
| 320px | 320×667 | Không cuộn ngang. Topbar vừa: email cắt `truncate` | N/A |

</frozen-after-approval>

## Code Map

- `apps/web/components/tickee/dashboard-shell.tsx`
  - Phần cần đổi:
    - `ContentColumn` (:73-115): thanh `dashboard-header-bar` (:88-95) đang nằm trong cột nội dung, `sticky top-0 z-30 border-b border-border bg-card px-gutter-mobile md:px-8 [&_header_button]:bg-muted [&_header_button:hover]:bg-accent`, bọc `mx-auto max-w-5xl`. Vùng nội dung `px-gutter-mobile md:px-8`, `max-w-5xl pt-6`.
    - Ba nhánh render: khung chờ (:513-524, chỗ giữ sidebar `bg-stage`), `!access` (:528-574, chỉ `ContentColumn`), khung chính (:583-622, `SkipToContent` + `div.flex.min-h-dvh` [Sidebar, ContentColumn, BottomTabBar]).
  - Giữ: `SkipToContent` (:58-67), `MAIN_ID`, mọi hook từ :147.
- `apps/web/components/tickee/dashboard-sidebar.tsx`
  - Phần cần đổi:
    - Khung (:33-36): `sticky top-0 h-dvh w-16 … bg-stage px-3 py-3.5 text-stage-foreground md:flex lg:w-sidebar-width`.
    - Mục (:51-58): `h-10 rounded-sm text-label`. Mục chọn có vạch `before:`, mục chưa chọn `text-stage-muted hover:bg-stage-line`, icon chọn `text-primary`.
    - `NavBadge` (:60) nhận `className`.
  - Docblock nói "nền stage".
- `apps/web/components/tickee/nav-badge.tsx`: base `bg-primary text-primary-foreground` dùng chung với tab bar. Docblock nói "chỉ trên nền tối"; đổi màu sidebar qua `className` ở `dashboard-sidebar.tsx`.
- `apps/web/components/tickee/organization-switcher.tsx`
  - `OrganizationAvatar` (:42-53): `size-9 rounded-full bg-bar text-primary`. Cũng dùng trong item menu (:219, `size-8 text-meta`).
  - `MemberAccountHeader` (:111-170) và `TickeeOrganizationSwitcher` (:173-240): nhánh `onStage` (`text-stage-foreground hover:bg-stage-line lg:bg-stage-line`, `text-stage-muted`). Nhánh `sheet` dùng `bg-muted p-2 hover:bg-accent`. Có `text-meta` ở :100, :155, :198, :219, :222, :235.
  - Hành vi menu (`DropdownMenu`) giữ.
- `apps/web/components/tickee/bottom-tab-bar.tsx`
  - `tabClass` (:27-33): mục chọn có vạch `before:` và `text-primary`; mục chưa chọn `text-stage-muted`; nhãn `text-meta`.
  - `TabLabel` (:35-45): badge `absolute -top-1.5 left-3.5` trên icon.
  - `nav` (:73-78): `bg-bar`, đã có `data-surface="ink"`.
  - Sheet "Thêm" (:103-138) giữ như code.
- `apps/web/components/tickee/page-heading.tsx` (:15-24): eyebrow `text-eyebrow text-muted-foreground` đã đúng; `h1` `text-headline wrap-break-word`.
  - Dùng ở 13 trang Dashboard, `/btc` (`no-organization.tsx:66`) và Quản trị (`admin-console.tsx:247`, `event-report-detail.tsx:333/350/384`).
  - Chỉ `organization-home.tsx:395` có nút cạnh tiêu đề ("Tạo Sự kiện", `CreateEventAction size="sm"`, đã `primary`). Không trang nào có hàng meta, nên không sửa trang.
- `apps/web/components/tickee/split-title.tsx` (12.5): tách " — " đầu tiên, phần sau là `span.block.text-display-light`, `textContent` giữ tên gốc. Dùng ở `event-hero` và cuống `ticket-card`.
- `apps/web/app/globals.css`
  - Đã có: `html:has([data-slot='bottom-tab-bar'])` `scroll-padding-bottom` (:696-704, 12.2) và rule `landing-header-bar` (:705-714, 12.7, mẫu viết).
  - Token: `--spacing-topbar-height` 60px, `--spacing-nav-item-height` 42px, `--spacing-sidebar-width` 248px, `--spacing-tab-bar-height` 64px, `--spacing-icon-button` 40px, `--hover`, `--ink-accent`, `--radius-sm` 12, `--radius-lg` 20.
  - Comment `--bar` (:198, :233) nói `organization-switcher` dùng biến này.
- Tham chiếu: `components/tickee/{site-header,account-menu,theme-toggle,wordmark}.tsx`.
  - `SiteHeader compact` là `min-h-16 py-3`. Nút sm `h-10`, icon `size-icon-button`. `ThemeToggle` có `border border-border`, nên trên `data-surface="ink"` tự thành `ink-border`.
  - `LogoMark` có `data-slot="logo-mark"`, màu `text-foreground dark:text-ink-accent`: trên mực ở chế độ sáng icon sẽ thành `ink-foreground`, chưa phải chanh.
- Test:
  - `e2e/dashboard-shell.spec.ts`: helpers `openDashboard`, `sidebar`, `tabBar`, `moreSheet`, `focusByKeyboard` (:713); test 12.2 (:721-797) cho tab bar mực, vòng `focus-on-ink`, `scroll-padding-bottom` 70px.
  - `e2e/review-queue.spec.ts:412-413` (`tabBadge`, `sidebarBadge`), :725-738 (Quyết định 1).
  - `e2e/status-banners.spec.ts:154-164` (banner nằm phải sidebar, trên `h1`).
  - Test landing 12.7 (`landing.spec.ts:491`) là mẫu cho test Shift+Tab dưới topbar.
- Mock: `mockups/key-btc-overview.html`.
  - `.db` grid 248/1fr, topbar `grid-column:1/-1` cao 60 padding 0 24 (mobile 0 16).
  - `.side` padding 18 14. `.nav a` 42 pill gap 10 padding 0 14. `.sw` viền, bo 20, padding 10 12, logo 34 bo 12.
  - `.tabbar` pill 52×30.
  - `key-event-wizard.html:128,399`: phần mảnh của `h1` page-heading nằm cùng dòng (`.ph h1 .lt{font-weight:300}`, không `display:block`).

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/components/tickee/dashboard-shell.tsx` -- chỉ JSX/`className`:
  - Đưa thanh `dashboard-header-bar` ra khỏi `ContentColumn` thành thanh trên cùng của khung (cột: thanh, rồi hàng sidebar + nội dung), dùng ở cả ba nhánh render.
  - Thanh: `data-surface="ink"`, `sticky top-0 z-30 bg-stage px-gutter-mobile md:px-6`, `border-b border-transparent dark:border-stage-line`, `[&_header]:min-h-15 [&_header]:py-2.5`, `[&_[data-slot=logo-mark]]:text-ink-accent`. Bỏ `bg-card`, `border-border`, các lớp `[&_header_button]:*` và khung `max-w-5xl` trong thanh.
  - Chỗ giữ sidebar lúc tải: `bg-card border-r border-border`, không `bg-stage`.
  - Vùng nội dung giữ `max-w-5xl pt-6`; lề `px-gutter-mobile md:px-gutter-desktop`.
  - Sửa comment.
  -- AC topbar, khung chờ.
- [x] `apps/web/components/tickee/dashboard-sidebar.tsx`
  - Khung: `sticky` dưới thanh (`top-[calc(var(--spacing)*15+1px)]`, cao `100dvh` trừ chừng đó), `bg-card border-r border-border px-3 py-4.5 lg:px-3.5`, bỏ `bg-stage text-stage-foreground`.
  - Mục: `h-nav-item-height rounded-full text-body-sm font-medium lg:px-3.5`, chưa chọn `text-foreground hover:bg-hover`, icon `text-muted-foreground`. Mục chọn: `bg-primary font-bold text-primary-foreground`, icon `text-primary-foreground`, không `before:`.
  - `NavBadge` của sidebar nhận thêm `bg-stage text-ink-accent dark:border dark:border-input dark:bg-hover`.
  - Sửa docblock.
  -- AC sidebar, badge, mục hoãn 12.2 Triage #16.
- [x] `apps/web/components/tickee/nav-badge.tsx` -- chỉ docblock: nền mặc định chanh cho tab bar; sidebar đổi màu qua `className` -- AC badge.
- [x] `apps/web/components/tickee/organization-switcher.tsx`
  - `OrganizationAvatar`: `size-8.5 rounded-sm bg-muted text-foreground`.
  - Nút switcher và nút "Sự kiện được giao" ở cả hai biến thể: `rounded-lg border border-border px-3 py-2.5 hover:bg-hover`, không nền. Biến thể `sidebar` dưới `lg` chỉ ô logo, không khung.
  - Bỏ mọi `stage-*`. Vai trò `text-caption text-muted-foreground`. `text-meta` còn lại → `text-body-sm`.
  - Sửa docblock.
  -- AC switcher.
- [x] `apps/web/components/tickee/bottom-tab-bar.tsx`
  - `nav`: `bg-stage dark:border-t dark:border-stage-line`.
  - `tabClass`: bỏ `before:` và `text-primary`. Chọn `font-semibold text-ink-accent`, chưa chọn `text-stage-muted`. `text-meta` → `text-body-sm`.
  - `TabLabel`: icon nằm trong pill `h-7.5 w-13 rounded-full`; mục chọn pill `bg-primary text-primary-foreground`. Badge neo góc trên phải icon như code, thêm `ring-2 ring-stage` để tách khỏi pill chanh.
  - Sửa docblock.
  -- AC tab bar.
- [x] `apps/web/components/tickee/split-title.tsx` -- thêm prop hiển thị `inline?: boolean`: bật thì phần sau " — " là `span` `text-display-light` không `block`. Mặc định giữ như cũ cho hero và cuống Vé -- AC page-heading.
- [x] `apps/web/components/tickee/page-heading.tsx` -- `h1` `text-h2 md:text-h1 wrap-break-word`, nội dung `<SplitTitle text={title} inline />`; eyebrow giữ; sửa docblock -- AC page-heading.
- [x] `apps/web/app/globals.css` -- `html:has([data-slot='dashboard-header-bar']) { scroll-padding-top: calc(var(--spacing) * 15 + 1px + 6px); }`, ngoài `@layer`, cạnh rule `landing-header-bar`, kèm comment. Sửa comment `--bar` (switcher không còn dùng) -- mục hoãn 12.2 Triage #3, #19.
- [x] `apps/web/e2e/dashboard-shell.spec.ts` -- thêm `describe('Story 12.8 (light|dark)')` phủ mọi hàng Matrix:
  - đo bằng `getComputedStyle` và `boundingBox`;
  - test hover trong `describe` chế độ chuột;
  - test Shift+Tab dưới topbar;
  - vòng focus của mục sidebar và switcher;
  - Tài khoản Thành viên (nút "Sự kiện được giao" của switcher);
  - khung chờ (giữ route memberships);
  - 320px.
  Giữ mọi test khác -- Matrix.
- [x] `apps/web/e2e/review-queue.spec.ts` -- đổi hai assertion `:731-732` và tên test theo Quyết định 1; không đổi gì khác -- AC badge.

**Acceptance Criteria:**
- Given mọi trang dưới `/btc/{orgId}`, when đọc DOM, then mọi `data-slot`, `aria-current`, `data-active`, `aria-label` trong Code Map vẫn có. "Bỏ qua đến nội dung" là điểm Tab đầu tiên. `NAV_SECTIONS` cho cùng mục, cùng thứ tự, cùng quyền như trước.
- Given `/btc/{orgId}` ở sáng và tối, 390px và 1280px, when quét bằng e2e, then không phần tử nào của khung có nền `stage-line` hay ô-liu trên mực. Ngoài nút chính, mục chọn và badge, khung không có nền chanh. `grep -nE '#[0-9a-fA-F]{3,8}'` trên các file `components/tickee` đã sửa rỗng.
- Given `git diff 42f09b28 <tree> --stat -- apps/api packages apps/web/lib`, then rỗng.

## Implementation Notes

- Subagent làm theo spec (17/12/2026). 9 file: `components/tickee/{dashboard-shell,dashboard-sidebar,nav-badge,organization-switcher,bottom-tab-bar,split-title,page-heading}.tsx`, `app/globals.css`, `e2e/{dashboard-shell,review-queue}.spec.ts`. `dashboard-shell.tsx` chỉ đổi JSX, `className`, comment; hook, state, query, effect giữ nguyên (diff lớn vì thụt lề lại nhánh `!access` trong `ShellFrame`). `SiteHeader`, `AccountMenu`, `ThemeToggle`, `Wordmark`, `lib/**`, `apps/api`, `packages` không đổi.
- Lệch hay thêm so với Tasks (subagent quyết):
  - Tách hai component nội bộ trong `dashboard-shell.tsx`: `DashboardHeaderBar` (thanh) và `ShellFrame` (cột thanh + phần dưới), dùng ở cả ba nhánh render.
  - Thêm `data-slot="tab-pill"` cho pill icon của tab bar: hook mới cho e2e (đo 52×30, nền chanh). Không bỏ hook nào.
  - Tên BTC trong switcher bỏ `font-bold`, theo token `label` (600) như AC "tên label".
  - Biến cục bộ `onStage` của `organization-switcher.tsx` đổi tên `inSidebar` (không phải prop). Khung switcher gom vào hai hằng `FRAME` (sheet, và sidebar từ `lg`) và `SIDEBAR_FRAME` (dưới `lg` chỉ ô logo, `p-0.5`; nút "Sự kiện được giao" `p-2`).
  - `openDashboard` của `dashboard-shell.spec.ts` nhận thêm tùy chọn `handlers` (ghi đè API giả, mặc định rỗng); test cũ không đổi.
- Thứ tự Tab đổi theo Design Notes: sau "Bỏ qua đến nội dung" là topbar (logo, tài khoản, giao diện), rồi sidebar. Trước đây sidebar đứng trước thanh.
- Kiểm của subagent: `pnpm typecheck`, `pnpm lint:deps` qua; `pnpm --filter @tickee/web test` 882/882; ba spec Verification 256 passed (hai project); `pnpm test:e2e` 2274 passed, 32 skipped, 0 failed, không test đỏ rồi xanh. Describe `Story 12.8 (light|dark)` thêm 15 test × 2 theme × 2 project = 60. Scope guard (cây hiện tại so với `42f09b28`, `apps/api packages apps/web/lib`) rỗng; grep hex trên 7 file `components/tickee` rỗng.
- Thử đột biến: bỏ rule `scroll-padding-top` rồi build lại thì test Shift+Tab đỏ cả 4 lượt, ở assertion CSS (`auto`) và, khi bỏ assertion đó, ở assertion vị trí (vòng focus ở y=24, dưới thanh 61). Đã khôi phục và build lại; 12.8 xanh.
- Ảnh chụp (chromium, sáng và tối, 390, 900, 1280 trên `/btc/{orgId}` và `/can-xu-ly`) khớp khung 1 và 3 của `key-btc-overview.html` khi xem bằng mắt. Mason vẫn nên xem lại khi duyệt giao diện trước lúc commit.
- Vá sau review (17/12/2026), cùng subagent:
  - Viền trên tối của tab bar chuyển từ `nav` xuống `ul` (border-box, `h-tab-bar-height`): thanh cao đúng 64 ở cả hai chế độ, khớp `scroll-padding-bottom` 70. Test tab bar 12.8 đo viền trên `ul` và chiều cao 64.
  - Pill tab bar đo bằng px (`h-[30px] w-[52px]`) như hàng 64px cố định; rem làm pill tràn thanh khi cỡ chữ gốc 24px.
  - "Bỏ qua đến nội dung" thêm `focus-visible:outline-focus-on-ink` (nằm đè topbar mực nhưng ngoài `data-surface`). Test mới: Tab đầu tiên, vòng `focus-on-ink`, hộp nằm trong topbar.
  - Test mới cho nhánh `!access` (NOT_A_MEMBER, "Chưa tải được BTC"): topbar mực và menu tài khoản vẫn hiện.
  - Gói lại comment "Khối mực" của `globals.css`, chữ giữ nguyên.
  - Kiểm: build lại; `dashboard-shell`, `review-queue`, `event-member-dashboard`, `event-draft`, `payout-account`, `publish` 462 passed (hai project). Describe 12.8 giờ 18 test × 2 theme × 2 project = 72.

- Kiểm cuối (17/12/2026, sau vá; cây `0c078c21` so với `42f09b28`): `pnpm typecheck` 0; `pnpm lint:deps` 0; `pnpm --filter @tickee/web test` 882/882; build lại rồi `pnpm test:e2e` 2286 passed, 32 skipped, 0 failed, không test đỏ rồi xanh (describe 12.8: 72 lượt); `git diff 42f09b28 0c078c21 --stat -- apps/api packages apps/web/lib` rỗng; grep hex trên 7 file `components/tickee` đã sửa rỗng.
- Kiểm thủ công ("Xem `/btc/{orgId}` ở sáng và tối, 390px và 1280px; đối chiếu `key-btc-overview.html`"): chưa làm. Đang ở `main` nên bước trình bày bỏ qua mục này; Mason xem khi duyệt cả lượt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Review 17/12/2026. Diff `diff-12-8.patch` (75 kB, cây `746b53da` so với `42f09b28`). Verification Gap: một khoảng trống (#21).

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Blind Hunter | Ô logo `bg-muted` trùng màu `hover`/`accent` ở sáng (#EAEAE2): rê chuột lên switcher hay tô sáng mục BTC trong menu thì ô logo chìm vào nền | low | Đúng ở `globals.css:31,33,59`. Chữ cái đầu và khung viền vẫn còn nên không mất thông tin; `sunken` = `hover` là cặp token của DESIGN. Sửa cần thêm trạng thái `group-*` ở cả nút lẫn mục menu | bác |
| 2 | Blind Hunter | Trong cùng menu, ô BTC vuông bo `sm` còn ô "Sự kiện được giao" (`AssignedEventItem`) vẫn tròn | false | Không chỉ ra được hại: hai loại mục khác nhau, khác hình không gây nhầm; DESIGN chỉ quy định ô logo BTC | bác |
| 3 | Blind Hunter | Chiều cao topbar (15 × `--spacing` + 1px) viết tay ở ba file; token `--spacing-topbar-height` 60px không ai dùng và tính bằng px | low | Chỉ gặp khi đổi chiều cao topbar (hiếm). Comment ở cả ba nơi trỏ sang nhau. Sửa phải định nghĩa lại token DESIGN, không còn là sửa trực tiếp | bác |
| 4 | Blind Hunter | Tối: `dark:border-t` trên `nav` làm tab bar cao 65, `scroll-padding-bottom` 70 chỉ chừa 5px cho vòng focus 6px | low | `h-tab-bar-height` nằm ở `ul`, viền ở `nav` cộng thêm 1px; vạch đè 1px của vòng. Cùng gốc với #16 | vá: chuyển viền xuống `ul` (border-box, trong 64px) |
| 5 | Blind Hunter | "Bỏ qua đến nội dung" hiện ở `top-2 left-2`, đè lên topbar mực, nhưng vòng focus vẫn là ô-liu của nền sáng (2.86:1) | medium | Link không nằm trong `data-surface="ink"`, `:focus-visible` lấy `--ring` = #4A6600. Mọi người dùng bàn phím gặp ở mỗi lần tải trang. Trước 12.8 desktop đã thế (sidebar mực ở góc trái), mobile là mới | vá: `focus-visible:outline-focus-on-ink` + test |
| 6 | Blind Hunter | Sidebar `md`–`lg` ở sáng: mục chọn chỉ phân biệt bằng nền chanh trên trắng (~1.3:1) và icon mực so với `muted` (~2.8:1), vì nhãn đậm bị ẩn; ô 40×42 `rounded-full` hơi dẹt | medium | Đúng về độ tương phản. Hàng Matrix đóng băng "Sidebar `md`–`lg`" quy định mục chọn là pill `brand` + icon `on-brand`, nên đổi hình là việc của DESIGN; phần hình dẹt chỉ là thẩm mỹ | hoãn → 12.14 |
| 7 | Blind Hunter | `PageHeading` tách " — " cho mọi tiêu đề, kể cả Quản trị và tên BTC | low | Task và Design Notes đặt `SplitTitle inline` trong `PageHeading` dùng chung; với tên Sự kiện ở Quản trị, kết quả khớp quy tắc chữ của DESIGN. Tên BTC có " — " hiếm. Sửa phải thêm prop, mà Never cấm thêm prop | bác |
| 8 | Blind Hunter | Không test nào ghim thứ tự Tab mới (topbar trước sidebar) | low | AC chỉ đòi điểm Tab đầu tiên, đã có test; thứ tự còn lại theo DOM. Thêm test không phải sửa trực tiếp | bác |
| 9 | Blind Hunter | Nhánh `!access` (không phải thành viên, lỗi tải) không có test cho topbar | medium | Trùng #21 | vá (cùng #21) |
| 10 | Blind Hunter | Test khung chờ tìm chỗ giữ sidebar bằng cấu trúc DOM; `release()` không nằm trong `finally` | low | Chỉ ảnh hưởng cách test báo lỗi khi đã đỏ; selector bám khung do story dựng | bác |
| 11 | Blind Hunter | Topbar bị unmount rồi mount lại khi chuyển từ nhánh chờ sang khung chính | false | Có từ trước: code cũ cũng trả gốc khác nhau (`div` ở nhánh chờ, `CurrentOrganizationProvider` ở khung chính), nên header cũ cũng mount lại | bác |
| 12 | Blind Hunter | `ContentColumn` còn một lớp bọc thừa; `<main>` không thụt lề | false | Không có hại; thụt lề của `<main>` có từ trước | bác |
| 13 | Blind Hunter | `FRAME` và `SIDEBAR_FRAME` lặp cùng bộ lớp (một bản có `lg:`) | low | Chỉ lệch khi sửa một bên; hai hằng nằm sát nhau, chung docblock. Gộp phải viết lại cách ghép lớp | bác |
| 14 | Blind Hunter | `--bar` chỉ còn `purchase-bar` dùng; comment `globals.css` ngắt dòng lệch ("…sáng (`ink-brand`). Mỗi cột `landing-stat` nằm") | low | Alias không gây hại, comment đã ghi rõ người dùng còn lại. Dòng ngắt lệch là thật, sửa trực tiếp | vá: dàn lại comment |
| 15 | Blind Hunter | Mục hoãn 12.2 Triage #3, #19, #16 trong `deferred-work.md` vẫn mở | false | Bước trình bày (step-05) ghi dòng "Đã xử lý"; hai rủi ro còn lại được vá ở #4 và #5 | bác |
| 16 | Edge Case Hunter | Tối: viền trên 1px của tab bar làm vạch đè vòng focus 1px | low | Cùng gốc với #4 | vá (cùng #4) |
| 17 | Edge Case Hunter | Cỡ chữ gốc dưới 16px: nút giao diện 40px (px) cao hơn phần lòng của `min-h-15`, thanh cao hơn mép dính của sidebar | low | Ở 14px, thanh cao 58.5 so với 53.5: phần padding sidebar bị đè, vòng focus còn hở 1px. Cỡ chữ gốc nhỏ hơn 16 rất hiếm; sửa phải đè cỡ nút dùng chung | bác |
| 18 | Edge Case Hunter | Cỡ chữ gốc từ 20px: pill `h-7.5` (rem) + `gap-1` + nhãn 22px vượt hàng 64px cố định | low | Ở 24px: 45 + 6 + 22 = 73 > 64, trong khi icon `size-6` cũ vừa đúng 64. Sửa trực tiếp | vá: pill `h-[30px] w-[52px]` theo px như `tab-bar-height` |
| 19 | Edge Case Hunter | Nhánh chờ và `!access` không có "Bỏ qua đến nội dung" | low | Có từ trước: hai nhánh này trước 12.8 cũng không render `SkipToContent` | bác |
| 20 | Edge Case Hunter | Intent nói "Mực chỉ ở topbar và tab bar" nhưng badge sidebar có nền mực | false | Badge mực theo AC 12.8, DESIGN `dashboard-sidebar.count` và Quyết định 1; cách sửa là sửa spec | bác |
| 21 | Verification Gap | Topbar của nhánh `!access` (NOT_A_MEMBER, lỗi 5xx) không có test: bỏ `ShellFrame` khỏi nhánh này thì test cũ vẫn xanh, dù trang bảo người dùng "mở BTC của bạn từ menu tài khoản" | medium | Đã kiểm sẵn (test `:588`, `:661` không chạm `dashboard-header-bar` hay nút tài khoản) | vá: test mới trong `describe('Story 12.8')`, không sửa test cũ |

## Design Notes

**Khung:** thanh tràn ngang nằm trên, rồi hàng sidebar + nội dung. Không đổi sang CSS grid; giữ `flex` của code cho gọn.

```
div.flex.min-h-dvh.flex-col
  div[data-slot=dashboard-header-bar][data-surface=ink]   ← sticky top-0, tràn ngang
  div.flex.flex-1
    DashboardSidebar   ← sticky top = chiều cao thanh
    ContentColumn      ← không còn chứa thanh
    BottomTabBar
```

**Chiều cao thanh:**
- Phần `header` là `min-h-15` cộng `py-2.5`, với nút sm `h-10` cao 40: thanh 60 ở cỡ gốc 16. Cả ba con số đều bằng rem, nên tăng cỡ chữ mặc định thì thanh, mép dính của sidebar và `scroll-padding-top` lớn cùng nhau.
- Viền dưới 1px có ở cả hai chế độ (sáng `transparent`), nên chiều cao không đổi khi đổi theme: `calc(var(--spacing) * 15 + 1px)`.
- `scroll-padding-top` cộng thêm 6px cho vòng focus.

**Logo trên mực:**
- `LogoMark` mặc định là `text-foreground dark:text-ink-accent`. Trên `data-surface="ink"` ở chế độ sáng, icon sẽ là `ink-foreground` chứ không phải chanh.
- Không sửa `Wordmark` (dùng chung). Thanh tự tô `[&_[data-slot=logo-mark]]:text-ink-accent`; độ ưu tiên (0,2,0) thắng lớp `text-*` của icon.
- Chữ wordmark `text-foreground` theo biến của bề mặt, thành `ink-foreground`.

**Badge tab bar:** khi "Cần xử lý" đang chọn, badge chanh nằm đè lên pill chanh. `ring-2 ring-stage` vẽ viền mực quanh badge để giữ hình pill. Màu badge vẫn như code (AC).

**Switcher `md`–`lg`:** sidebar rộng 64 với `px-3` thì lòng còn 40, không đủ cho khung viền với padding 10×12. Vì vậy chỉ hiện ô logo 34 (như code `p-0.5`); khung viền có từ `lg`. Biến thể `sheet` luôn có khung.

**Page-heading:**
- Dùng chung `SplitTitle`, thêm prop `inline` vì mock wizard vẽ phần mảnh cùng dòng (hero và cuống Vé thì xuống dòng).
- `PageHeading` không thêm prop. Mọi chỗ gọi, kể cả Quản trị và `/btc`, nhận cỡ `h2`/`h1` mới.
- Trang không có " — " giữ nguyên một nét.

**Mục hoãn:**
- 12.2 Triage #3, #19 (phần `dashboard-header-bar`): rule `scroll-padding-top` ở `globals.css`, có test Shift+Tab.
- 12.2 Triage #16: sidebar nền surface nên vòng focus là vòng của nền sáng (`focus`, tối `focus-dark`), có test `outline-color` trên mục sidebar và switcher.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: exit 0
- `pnpm lint:deps` -- expected: exit 0
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh
- `pnpm --filter @tickee/web exec playwright test e2e/dashboard-shell.spec.ts e2e/review-queue.spec.ts e2e/status-banners.spec.ts` -- expected: xanh cả `ios-webkit` và `android-chromium`
- `pnpm test:e2e` -- expected: xanh, không test đỏ rồi xanh
- `git diff 42f09b28 <tree> --stat -- apps/api packages apps/web/lib` -- expected: rỗng

**Manual checks (if no CLI):**
- Xem `/btc/{orgId}` ở sáng và tối, 390px và 1280px; đối chiếu `key-btc-overview.html` khung 1 và 3.
