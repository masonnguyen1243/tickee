---
title: 'Story 12.14-a: dọn mã nền Mực & Chanh (alias chữ, bo góc, cn())'
type: 'refactor'
created: '2026-12-20'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '0880781e1ff44cf9b27a1ce61253bfef06665af1'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau 12.1–12.13, mã nền còn dở dang:
- ba alias chữ tạm (`text-meta`, `text-headline`, `text-amount`) vẫn sống trong `globals.css` và 21 file;
- còn những chỗ bo `rounded-md`/`rounded-lg` trái bảng DESIGN.md › Shapes;
- `cn()` không gộp token spacing riêng, nên lớp của nơi gọi lặng lẽ thua;
- DESIGN.md chưa theo ba quyết định của 12.7;
- comment `globals.css` lỗi thời.

**Approach:** Story 12.14 tách ba spec con; đây là phần (a), Mason chọn ngày 20/12/2026. Hướng làm:
- đổi tên lớp theo vai trò mà giữ nguyên giá trị hiển thị;
- sửa bo góc theo bảng Shapes ở những chỗ vai trò rõ, cộng các mục hoãn đã giao;
- sửa `cn()` (Quyết định 1);
- đồng bộ DESIGN.md với 12.7.

Các nhóm khác thuộc 12.14-b (tương phản, focus, vùng chạm, forced-colors) và 12.14-c (chuyển động, responsive, nền tảng).

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện `apps/web`: JSX, `className`, `globals.css`, comment. `lib/` chỉ sửa những gì Quyết định 1 cho phép.
- Đổi tên alias giữ đúng giá trị tính toán. `text-meta` (14/22/400) → `text-body-sm`; `text-headline` → `text-h2`; `text-amount` → `text-figure-lg`.
- Mỗi chỗ đổi bo góc có test đo `border-radius` ở sáng và tối.
- Test mới đặt trong `describe('Story 12.14-a (light|dark)')`. Số đo vị trí, kích thước dùng `Math.round`.

**Never:**
- Không đụng `apps/api`, `packages/`, DB, route, hook, state, fetch, Tingee, phân quyền, `lib/checkin/scan-view.ts`, `lib/organizer/nav.ts`.
- Không đổi `text-meta` sang `text-caption`. Mọi chỗ còn lại là dòng meta, gợi ý hay bảng (vai trò `body-sm`); đổi cỡ là việc soát vai trò, không thuộc phần dọn mã.
- Không đổi bo góc ở những chỗ spec trước đã quyết giữ, hoặc không có vai trò trong bảng Shapes:
  - `ui/command.tsx` gốc `rounded-md` (12.3:137);
  - khối tiêu đề đang tải `rounded-md` ở `event-gate.tsx`, `checkin-event-screen.tsx:75`, `ownership-transfer-acceptance.tsx:77`, `dashboard-shell.tsx:145` (12.11:45, test `event-draft.spec.ts:877` khóa 16);
  - hàng chưa đạt trong `publish-panel.tsx` (12.11:45, test `publish.spec.ts:772`);
  - mục trong Sheet "Thêm" của `bottom-tab-bar.tsx` (12.8:54);
  - danh sách cuộn trong `match-dialog.tsx`;
  - skip link `dashboard-shell.tsx:67` và link wordmark (`site-header.tsx`, `not-found.tsx`): bo chỉ định hình vòng focus;
  - bản thu nhỏ ở Landing (`MINI_CARD`, hàng Hạng vé, thanh mua mini, chip nổi ở `page.tsx`);
  - `ui/skeleton.tsx` mặc định `rounded-lg`.

  Những chỗ trên ghi lại cho lần đối chiếu spine sau retro.
- Không làm việc của 12.14-b hay 12.14-c, kể cả mục hoãn `story: 12.14` thuộc hai phần đó. Danh sách ở `deferred-work.md` (hai mục `story: 12.14-b`, `12.14-c`), gồm:
  - Combobox, màu thô camera, `button-ink` trên chanh tối, sidebar `md`–`lg`, nút tra tay, badge trên duotone, "Đăng nhập" trên thanh mực, ba chỗ `forced-colors`, vạch tab đang chọn chồng vòng focus (`epic-12-context.md:105`) → 12.14-b;
  - glow vạch quét, tooltip 320px, test hình khung chờ, `text-h3` cắt dấu, dấu tiếng Việt chạm nhau ở `display-sm` 44/44 (`epic-12-context.md:105`), dải hở khi Radix khóa cuộn → 12.14-c.
- Không dọn các lối tránh cũ của bẫy `cn()`: `h-10` của `sm`, `!` ở `orders-toolbar.tsx` và `account-filters.tsx:121`, tách trục ở `stat-card.tsx`, `event-hero.tsx`, `order-success.tsx`, `size={null}` ở `landing-cta.tsx` và `manual-lookup.tsx`. Chỉ sửa câu comment nào thành sai.
- Không dựng lại `/ui-kit` (việc của 12.15), chỉ đổi tên alias trong đó.
- E7-6, E7-7 không kích hoạt: thay đổi thuần giao diện của Epic 12 không tính là "chạm lại" (Mason quyết 16/12).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Alias đã đổi tên | `/ui-kit`; đăng ký (quy tắc mật khẩu); gợi ý `TextField`; `SheetDescription` của Sheet Đơn; nhãn menu tài khoản | `h1` "Bộ giao diện" Bricolage 28/34 700; số tiền mẫu 44/48 800 tabular; các dòng meta 14/22/400 như trước | N/A |
| Alias đã xóa | `globals.css`, `app/`, `components/`, `lib/` | Không còn `--text-meta`, `--text-headline`, `--text-amount`, `@utility text-headline`/`text-amount`; grep `text-meta\|text-headline\|text-amount\|text-input` trong `app components lib` rỗng | N/A |
| Thẻ | Hướng dẫn cấp camera (camera bị chặn); `organizer-contact` biến thể `card` trên Trang Đơn; khối đang tải của Màn quét và `/nhan-quyen-owner` | Bo 24 | N/A |
| Banner | Lỗi gửi Báo cáo Sự kiện (5xx) | Bo 20 | N/A |
| Nút pill | Hai nút tắt trên ảnh thẻ Sự kiện Tổng quan BTC; "Chạm để quét tiếp" trên lớp kết quả quét | Bo tròn hết (rộng hoặc cao chia 2) | N/A |
| Ô nhỏ | Ô chữ tắt ngân hàng (Tài khoản nhận tiền); ô icon thẻ được giao (≥ 640px); ô nhập mini của `product-demo` | Bo 12 | N/A |
| Chip, cột | Chip "Mã VA"; đỉnh cột biểu đồ mini của `product-demo` | Bo 8 (cột: hai góc trên) | N/A |
| Hàng con | Dòng hoàn tiền trong danh sách hoàn tiền | Bo 24 | N/A |
| `cn()` giữ hình | Nút xóa chữ ở bộ lọc Tài khoản nhận tiền; nút sao chép mã VA; link "Tạo Tài khoản Thành viên" (`members-tab`) cỡ mặc định; link cỡ `sm` | 40×40; 40×40; cao 48; cao theo chữ, như trước | N/A |

**Quyết định** (Mason, 20/12/2026):
1. Sửa `cn()`, giữ nguyên hình. Đăng ký 29 token spacing riêng (`globals.css:492-521`) cho tailwind-merge; bỏ ba alias khỏi `classGroups`. `ui/button.tsx` chỉ áp `h-auto` cho `link` cỡ `sm`, các cỡ khác của `link` chỉ `px-0`. Bỏ `size-9` (`account-filters.tsx:109`) và `size-8` (`linked-view.tsx:55`) để hai nút giữ 40 (`icon-button`). Sửa comment thành sai: `button.tsx:52-55`, `orders-toolbar.tsx:40-42`, `stat-card.tsx:78`, `landing-cta.tsx:22-23`, `lib/utils.ts:4-6`, và `lib/checkin/checker-view.ts:71` (`text-meta` → `text-body-sm`, chỉ comment). Không chỗ nào đổi hình; `scan2.cjs` chứng minh.
2. Được sửa test cũ `e2e/theme.spec.ts:135-139`: regex lớp `text-headline` → `text-h2`, sửa tên test và comment; ba phép đo Bricolage 28/34 giữ. Ca `text-input` ở `test/utils.test.ts:27` và comment `theme.spec.ts:46` giữ; grep của AC quét `app components lib`.
3. E5-5 (`epic-5-retro-e5-5-no-ky-thuat`, "tách checkin-event-screen.tsx trước story đầu tiên chạm lại") không kích hoạt. Mason chọn với lý do thay đổi thuần giao diện của Epic 12 không tính là chạm lại; sau đó thấy `note` của E5-5 ghi việc tách file này đã xong ở Story 11.1 (09/12/2026), nên điều kiện không còn mở. Không ghi thêm `note`.

**Quyết định sau review (Mason, 20/12/2026):** hàng con lồng trong thẻ bo `rounded-lg` (20), không 24, theo DESIGN.md:541 "Khối lồng nhau bo nhỏ dần". Áp cho dòng hoàn tiền (`refund-section.tsx:379`, thay hàng Matrix "Hàng con … bo 24") và khối lời mời đang chờ (`ownership-transfer-section.tsx:266`). Triage #9.
</frozen-after-approval>

## Code Map

Viết tắt: `D` = `apps/web/app/(dashboard)/btc/[orgId]`, `E` = `D/su-kien/[eventId]`, `C` = `apps/web/components`.

- `apps/web/app/globals.css`:
  - `:467-481` token alias; `:706-717` `@utility text-headline`, `text-amount`;
  - `~:203-207` danh sách khối mực thiếu `admin-header-bar`;
  - `~:760` comment `scroll-padding-top` ghi lớp chiều cao ở `dashboard-shell.tsx` (nay ở `C/tickee/ink-topbar.tsx`).
- `text-meta` → `text-body-sm`:
  - ở `app/`: `D/cai-dat/ownership-transfer-section.tsx:248,280,328,370`; `E/member-permissions-field.tsx:82,89,119`; `E/member-dialogs.tsx:247`; `E/action-with-reason.tsx:25`; `E/member-row.tsx:50,55,66,70`; `D/can-xu-ly/review-item-detail.tsx:109`; `E/order-sheet.tsx:143,161`; `D/can-xu-ly/match-dialog.tsx:76,77,82,172`; `D/can-xu-ly/review-actions.tsx:254,340`;
  - ở `C/`: `C/ui/sheet.tsx:97`; `C/ui/command.tsx:52`; `C/ui/combobox.tsx:114,117`; `C/tickee/text-field.tsx:29`; `C/tickee/copy-button.tsx:98`; `C/tickee/password-rules.tsx:13,22`; `C/ui/dropdown-menu.tsx:44`; `C/tickee/organizer-contact.tsx:37`.
- `apps/web/app/(public)/ui-kit/ui-kit.tsx`: `:200,206,481` `text-headline`; `:208` `text-amount`; `:207,250,319,474,486` `text-meta`.
- Bo góc (vai trò theo DESIGN.md › Shapes :529-540):
  - `app/(checkin)/events/[eventId]/camera-step.tsx:92,99` thẻ → `rounded-xl`;
  - `app/(buyer)/e/[slug]/report/report-form.tsx:261` banner lỗi, như `checkout-submit-error` → `rounded-lg`;
  - `app/(checkin)/events/[eventId]/checkin-event-screen.tsx:76` và `app/(public)/nhan-quyen-owner/ownership-transfer-acceptance.tsx:78` khối đang tải → `rounded-xl`;
  - `D/cai-dat/ownership-transfer-section.tsx:60` `cardClass` → `rounded-xl`, `:266` khối lời mời đang chờ → `rounded-xl`. Phần này ẩn (`SHOW_OWNERSHIP_TRANSFER = false`), test đều `skip`, chỉ kiểm bằng grep;
  - `D/organization-home.tsx:76` `SHORTCUT_CLASS` → `rounded-full`;
  - `C/tickee/scan-result-overlay.tsx:102` nút "Chạm để quét tiếp" → `rounded-full` (12.6:179 để 12.14);
  - `D/tai-khoan-nhan-tien/linked-view.tsx:91` ô chữ tắt ngân hàng → `rounded-sm`, `:50` chip "Mã VA" → `rounded-xs`;
  - `app/(dashboard)/btc/assigned-events.tsx:29` ô icon → `rounded-sm`;
  - `E/refund-section.tsx:379` dòng hoàn tiền → `rounded-xl` (như hàng Hạng vé, hàng tài khoản nhận tiền);
  - `C/tickee/organizer-contact.tsx:33` biến thể `card` → `rounded-xl`;
  - `app/(landing)/product-demo.tsx:38` `FIELD` → `rounded-sm`, `:112` cột → `rounded-t-xs` (như `revenue-chart.tsx:114`).
- `cn()` (theo Quyết định 1): `apps/web/lib/utils.ts`; `C/ui/button.tsx:51-61` (`size`, `compoundVariants`); `D/tai-khoan-nhan-tien/account-filters.tsx:109`; `D/tai-khoan-nhan-tien/linked-view.tsx:55`. Script đo kết quả `cn` trên mọi chỗ gọi (trước và sau): `/private/tmp/claude-501/s/725362263763/scratchpad/scan2.cjs`.
- `_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md`:
  - `:247` `landing-hero.title` `display-xl`;
  - `:475` vai trò Display;
  - `:587` `segmented-control`, `:784` `product-demo`;
  - `:786` `landing-cta`.

  Nguồn: spec 12.7 Quyết định 1, 2, 4 (`spec-12-7-landing-muc-chanh.md:51-54`).
- `_bmad-output/implementation-artifacts/epic-12-context.md:61,73,105`: ghi alias đã xóa, trạng thái `cn()`, DESIGN đã theo 12.7.
- Test có sẵn khóa bo góc được giữ: `event-draft.spec.ts:877`, `publish.spec.ts:772`, `organization-dashboard.spec.ts:927`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/app/globals.css`:
  - xóa ba token alias và hai `@utility` alias;
  - thêm `admin-header-bar` (topbar Quản trị, 12.13) vào comment danh sách khối mực;
  - sửa comment `scroll-padding-top` trỏ `components/tickee/ink-topbar.tsx`.
- [x] 17 file ở Code Map: `text-meta` → `text-body-sm`, chỉ đổi tên lớp.
- [x] `ui-kit.tsx`: `text-headline` → `text-h2`, `text-amount` → `text-figure-lg`, `text-meta` → `text-body-sm`.
- [x] 16 chỗ bo góc ở Code Map, mỗi chỗ đổi đúng một lớp.
- [x] `cn()` theo Quyết định 1. Chạy `scan2.cjs` trước và sau; chỉ những chỗ đã nêu được phép đổi kết quả lớp, và không chỗ nào đổi hình.
- [x] DESIGN.md:
  - `landing-hero.title` thành `{typography.display}`, có ghi chú 64px từ `md`, `display-sm` dưới `md`;
  - vai trò Display: `display` cho hero landing; `display-xl` còn trong thang, chưa có chỗ dùng;
  - `product-demo`: tab là `segmented-control` dạng lưới 2×2 dưới `sm`, track bo `2xl`, mục vẫn pill;
  - `landing-cta`: rộng hết khung như hero, tiêu đề trái nút phải từ `md`, xếp chồng căn trái dưới `md`.
- [x] `epic-12-context.md`: cập nhật dòng 61, 73, 105 như Code Map.
- [x] Test:
  - `e2e/theme.spec.ts:135-139` theo Quyết định 2;
  - test mới cho mọi hàng Matrix, sáng và tối;
  - ca mới ở `test/utils.test.ts`: `cn('p-gutter-mobile', 'p-5')` → `'p-5'`; `cn('h-control-height', 'h-11')` → `'h-11'`; `cn('size-icon-button', 'size-9')` → `'size-9'`; token chữ và màu vẫn không gộp nhau.

**Acceptance Criteria:**
- Given cây sau khi làm, when grep `text-meta|text-headline|text-amount|text-input` trong `apps/web/app apps/web/components apps/web/lib`, then rỗng.
- Given grep `rounded-md` trong `app components`, when đối chiếu, then chỉ còn những chỗ ở Never và tooltip biểu đồ.
- Given mọi test e2e có sẵn, when chạy `pnpm test:e2e`, then qua mà không sửa test nào ngoài Quyết định 2.

## Implementation Notes

- Subagent (20/12/2026) làm đủ Tasks. Test mới `Story 12.14-a (light|dark)` ở 14 spec e2e (`checkin-scan`, `event-list`, `event-member-dashboard`, `event-members`, `event-orders`, `event-refunds`, `event-report`, `landing`, `no-organization`, `order-live`, `ownership-transfer-accept`, `payout-account`, `register`, `theme`). Test cũ chỉ đổi `theme.spec.ts:135-140` theo Quyết định 2.
- `scan2.cjs` trước và sau (`scan2-before.txt`, `scan3-final.txt` trong scratchpad): không chỗ gọi thật nào đổi hình. Khác biệt còn lại là gộp hai lớp cùng giá trị (`py-section` với `py-6` của `EmptyState`), hoặc tổ hợp biến thể không ai gọi (`link` cỡ `icon` nay 40×40 thay vì cao theo chữ).
- Phần chuyển quyền Owner ở Cài đặt (ẩn) chỉ kiểm bằng grep, không có e2e.
- Quy trình (20/12/2026): intent_gap Triage #9 sửa tại chỗ thay cho revert, Mason chọn.
- Lượt chạy của subagent: typecheck, lint:deps qua; unit 887; `pnpm test:e2e` 2858 passed, 34 skipped, 0 failed (14,2 phút).

- Vá sau review vòng 1 (20/12/2026, Triage #1/#16, #2/#15/#17, #4, #5, #6, #9, #12, #14, #18):
  - hàng con lồng trong thẻ bo 20 (Quyết định sau review);
  - `SPACING_TOKENS` export, `test/utils.test.ts` so với `--spacing-*` của `globals.css` và thử gộp từng tên;
  - `test/text-aliases.test.ts` quét mã nguồn tìm alias;
  - comment thứ tự CSS ở `lib/utils.ts` và `epic-12-context.md` sửa cho đúng;
  - `link` cỡ `icon` về `h-auto` như trước, thêm ca ở `test/button-variants.test.ts`;
  - bỏ câu `text-meta` cũ ở DESIGN.md:591;
  - test `/ui-kit` đo thêm `letter-spacing`, font, `lining-nums`;
  - nối lại comment `globals.css`;
  - bỏ `py-6` ở hai `EmptyState` để giữ `py-section`.

  Chạy lại `scan2.cjs`, `scan3.cjs`: chỉ còn khác biệt không đổi hình (`h-auto` vốn thua ở `link` cỡ mặc định và `lg`, `h-control-height` trùng ở `CommandInput`, hai nhánh ternary ở `dashboard-shell.tsx:119`). Hoãn sang 12.14-b: #11 đo lại nút tra tay.
- Kiểm cuối sau vá (20/12/2026, cây `7e3edea6`):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 1231/1231 (67 file); build qua.
  - `pnpm test:e2e`: 2858 passed, 34 skipped, 0 failed, 15,4 phút.
  - Scope guard (`0880781e..7e3edea6`, `apps/api packages apps/web/lib/checkin/scan-view.ts apps/web/lib/organizer/nav.ts`) rỗng; grep alias trong `app components lib` rỗng.
- Sprint-status: 12.14 giữ `in-progress`, không đặt `review`, vì 12.14-b và 12.14-c chưa làm.
- Kiểm thủ công chưa làm: các chỗ đổi bo góc (camera bị chặn, lớp kết quả quét, thẻ Sự kiện Tổng quan BTC, Tài khoản nhận tiền, dòng hoàn tiền, Landing) ở sáng và tối. Đang ở `main`, chưa commit; Mason kiểm khi duyệt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Vòng 1 (20/12/2026). Diff `0880781e..27d61cb1`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Blind | Test e2e "alias chữ đã xóa" không bắt được alias sót: Tailwind chỉ sinh biến và `@utility` khi có lớp dùng | low | Đúng: `.text-meta` không sinh CSS khi thiếu biến, test chỉ chứng minh không ai dùng; grep của AC chỉ là lệnh Verification, không chạy trong CI | patch (gộp #16) |
| 2 | Blind | `SPACING_TOKENS` chép tay, không gì giữ khớp `globals.css`; `scan2.cjs` nằm ở scratchpad | low | 29 tên khớp hôm nay; thiếu một tên thì bẫy quay lại lặng lẽ. Phần `scan2.cjs`: kết quả đã ghi ở Implementation Notes | patch (gộp #15, #17); phần script: reject |
| 3 | Blind | `cn()` chưa gộp tên tùy biến khác (`shadow-card`, `animate-*`), `text-display-light` bị coi là màu, trong khi tài liệu ghi "đã sửa" | false | Tài liệu chỉ nói token spacing (`epic-12-context.md:73`, `lib/utils.ts`). `text-display-light` chỉ qua `cn()` ở `split-title.tsx:15`, không kèm lớp màu; các chỗ khác là chuỗi thường. Không chỗ gọi nào chạm | reject |
| 4 | Blind | Comment "lớp token luôn thắng" sai: `h-full`, `h-px`, `h-screen`, `w-full` xếp sau tên token nên vốn thắng; `epic-12-context.md:103` còn "(bẫy `cn()` ở trên)" | low | Đúng theo thứ tự chữ cái trong CSS build | patch |
| 5 | Blind | `link` cỡ `icon` đổi từ cao theo chữ sang 40×40, trái "không chỗ nào đổi hình"; chưa có unit test `buttonVariants` cho `link` × cỡ | low | Không chỗ gọi thật; sửa trực tiếp là đưa `icon` về nhóm `h-auto px-0` | patch |
| 6 | Blind | DESIGN.md:591 còn câu "Code đang `text-meta` muted: restyle" | low | Code đã `text-caption text-warning-text` (`orders-table.tsx:38,129`) | patch |
| 7 | Blind | Đồng bộ DESIGN với 12.7 chỉ sửa văn xuôi: frontmatter `segmented-control.radius` vẫn `full`, `landing-cta` thiếu khóa bố cục, chưa ghi `w-full` dưới `sm` | low | `segmented-control` dùng chung vẫn pill (Tổng quan BTC); lưới 2×2 bo `2xl` là riêng tab demo, đã ghi ở `product-demo` :784. Đệm và `w-full` dưới `sm` không thuộc ba quyết định của 12.7 | reject |
| 8 | Blind | Bo mới (`xs` chip "Mã VA"; `sm` ô chữ tắt ngân hàng, ô icon thẻ được giao) chưa có vai trò trong bảng Shapes | low | Lựa chọn ghi ở Code Map của spec; lệch với spine gom về DESIGN.md ở lần đối chiếu sau retro (luật Spec Change Log của dự án) | reject |
| 9 | Blind | Dòng hoàn tiền (24) trong thẻ `refunds-list` (24), khối lời mời đang chờ (24) trong `cardClass` (24) trái "Khối lồng nhau bo nhỏ dần" (DESIGN.md:541) | low | Đúng: cùng bán kính khi lồng; trước đây dòng hoàn tiền 16 trong thẻ 24. Hàng Matrix "Hàng con … bo 24" nằm trong khối đã duyệt | intent_gap → sửa tại chỗ (Mason chọn) |
| 10 | Blind | `deferred-work.md` chưa có dòng "Đã xử lý (…, 12.14-a)"; mục `story: 12.14` còn lại chưa gắn `12.14-b`/`12.14-c` | false | Đang ở `main`: mục "Mục hoãn" của step-05 không sửa file này; Never của spec đã chia đích từng mục | reject |
| 11 | Blind | Mục "nút tra tay 48px" chuyển cho 12.14-b có vẻ sai: `manual-lookup.tsx:113-114` `size={null}` + `h-11` cho 44px | low | Đúng về code hiện tại; không do diff này. 12.14-b đo lại và đóng mục | defer story 12.14-b |
| 12 | Blind | Test đổi tên chưa đo đủ giá trị giữ nguyên: `letter-spacing` (h2 −0.02em, figure-lg −0.04em), `lining-nums` và font Bricolage của số tiền | low | Test `/ui-kit` của 12.14-a chỉ đo cỡ, cao dòng, độ đậm | patch |
| 13 | Blind | Helper và hằng màu của test chép thêm (`isPill1214a`, `MUTED_1214A`, `SUNKEN_1214A`) | low | Chỉ người sửa test gặp; sửa cần file helper chung (như 12.10 #10, 12.12 #18, 12.13 #10) | reject |
| 14 | Blind | Comment `globals.css` trên `html:has([data-slot='dashboard-header-bar'])` ngắt dòng gãy ("tối" rồi xuống dòng) | low | Đúng, ~:731-734 | patch |
| 15 | Edge | Thêm `--spacing-*` mới mà quên `SPACING_TOKENS` thì `cn()` lặng lẽ thôi gộp token đó | low | Như #2 | patch (gộp #2) |
| 16 | Verification | Không kiểm tự động nào bắt `text-meta` sót hay thêm lại ở mã nguồn | low | Gap đã kiểm: test e2e chỉ đọc CSS đã build; grep AC không chạy trong CI | patch (gộp #1) |
| 17 | Verification | Không test nào giữ 29 tên của `SPACING_TOKENS` bằng tập `--spacing-*` của `globals.css` | low | Gap đã kiểm: `test/utils.test.ts` chỉ phủ 7 tên | patch (gộp #2) |
| 18 | Edge | `EmptyState` (`py-section`) với `py-6` của nơi gọi (`match-dialog.tsx:160`, `manual-lookup.tsx:233`) nay ra `py-6`, ngoài danh sách được đổi của Tasks | low | Cùng 24px nên không đổi hình, nhưng hai empty state thôi theo token `section`; bỏ `py-6` ở nơi gọi là giữ đúng lớp cũ | patch |

## Design Notes

**Vì sao `text-meta` thành `body-sm` ở mọi chỗ.** DESIGN.md › Typography › Vai trò gán `body-sm` cho bảng, meta, sidebar và `caption` cho chú thích. Mọi chỗ còn lại đều là dòng meta trong hàng, gợi ý dưới ô, mô tả Sheet hay nhãn menu, không chỗ nào là chú thích ảnh hay biểu đồ. 12.4–12.13 cũng đổi như vậy.

**Giữ hình khi sửa `cn()` (Quyết định 1).** Tailwind v4 xếp lớp cùng thuộc tính theo chữ cái, số đứng trước chữ. Vì vậy hôm nay lớp token luôn thắng lớp số hay `h-auto`. Đăng ký token thì tailwind-merge bỏ lớp đứng trước trong `cn(...)`. Ba chỗ dựa vào cách thắng cũ được chỉnh để kết quả tính toán giữ nguyên:

```ts
compoundVariants: [
  { variant: 'link', size: 'sm', className: 'h-auto px-0' },
  { variant: 'link', size: ['default', 'lg', 'icon'], className: 'px-0' },
],
```

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint:deps` -- expected: qua.
- `pnpm --filter @tickee/web test` -- expected: qua, có ca `cn` mới.
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` -- expected: qua.
- `pnpm test:e2e` -- expected: qua (test chập chờn ghi E2-8).
- `git diff 0880781e <tree mới> --stat -- apps/api packages apps/web/lib/checkin/scan-view.ts apps/web/lib/organizer/nav.ts` -- expected: rỗng.
- `grep -rnE "text-meta|text-headline|text-amount|text-input" apps/web/app apps/web/components apps/web/lib` -- expected: rỗng.
