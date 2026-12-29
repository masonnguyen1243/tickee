# Epic 12 Context: Làm mới giao diện "Mực & Chanh"

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Thay bộ nhận diện "Rạp tối" (coral, nền ấm, bóng mềm) bằng "Mực & Chanh" cho mọi bề mặt của `apps/web`, ở cả chế độ sáng và tối. "Mực & Chanh" là song sắc khối mực với điểm nhấn chanh axit, tiêu đề Bricolage Grotesque cỡ lớn, ảnh Sự kiện duotone, bo tròn lớn và phẳng. Mỗi bề mặt một cường độ. Người mua (Trang Sự kiện, Checkout, Trang Đơn) và Landing *rực*. Dashboard BTC và Quản trị Tingee *tiết chế*, nút chính chanh. Màn quét luôn nền mực để CTV liếc là đọc được kết quả. Tương phản và vòng focus đạt WCAG 2.2 AA. Epic chỉ đổi lớp giao diện, không thêm FR hay NFR: hành vi, câu chữ, dữ liệu và route giữ như code. Trong lúc làm, giao diện lẫn cũ và mới là chấp nhận được, vì chưa có môi trường thật. Mason commit cả lượt khi giao diện xong.

## Stories

- Story 12.1: Nền màu, chữ, logo và chế độ tối
- Story 12.2: Bề mặt mực, vòng focus và nút
- Story 12.3: Ô nhập và thành phần dùng chung
- Story 12.4: Trang Sự kiện và header công khai
- Story 12.5: Checkout và Trang Đơn
- Story 12.6: Màn Soát vé
- Story 12.7: Landing "Mực & Chanh"
- Story 12.8: Khung Dashboard BTC: topbar mực, sidebar, thanh tab đáy và page-heading
- Story 12.9: Tổng quan BTC và Tổng quan Sự kiện theo Mực & Chanh
- Story 12.10: Đơn hàng BTC, tab Đơn và Cần xử lý theo Mực & Chanh
- Story 12.11: Wizard tạo và thiết lập Sự kiện theo Mực & Chanh
- Story 12.12: Tài khoản nhận tiền và các trang Dashboard còn lại theo Mực & Chanh
- Story 12.13: Quản trị Tingee theo Mực & Chanh
- Story 12.14: Soát accessibility, chuyển động, responsive và nền tảng của lượt Mực & Chanh
- Story 12.15: UI kit nội bộ theo Mực & Chanh

## Requirements & Constraints

**Hàng rào phạm vi (mọi story):**
- **Được sửa:** JSX và `className` trong `app/**`, `components/**`, kể cả đổi `variant` của `Button`; `globals.css`; `app/icon.svg`; giá trị `THEME_CONFIG`; component thuần hiển thị. Được thêm thuộc tính hiển thị `data-theme`, `data-surface` trong `layout.tsx`/`page.tsx`.
- **Cấm:** `apps/api`, `packages/contracts`, database, hook, state, data fetching, logic nghiệp vụ, route (URL, guard, redirect, middleware, thư mục route), luồng thanh toán Tingee, phân quyền. Không viết helper định dạng mới.
- **`lib/`:** chỉ sửa hằng số thuần CSS. Không đổi giá trị trả về, kiểu, tone, chuỗi hay thời gian. Không sửa `lib/checkin/scan-view.ts`, `lib/organizer/nav.ts`, `FALLBACK_PRIMARY_COLOR` (vẫn coral, vì là giá trị trả về của `readPrimaryColor()`).
- **Giữ mọi móc kiểm:** `data-slot`, `data-*` mang trạng thái, role, `aria-*`, tên truy cập. Khi DOM đổi, móc đi theo phần tử mang nghĩa đó. Tên file giữ nguyên.
- **Câu chữ giữ như code**, trừ chỗ spine ghi đổi. Chữ trong mock chỉ để minh họa.
- **Không dựng** phần tử nào của mock cần lối vào điều hướng, fetch hay trường dữ liệu mới, ví dụ "Quét vé" ở sidebar, số dư Token ở topbar, tag loại trên hero, nút Chia sẻ ở `site-header`, CTA ở header Landing.
- Chỗ nào giao diện *có vẻ* đòi đổi hành vi: giữ hành vi, ghi câu hỏi vào EXPERIENCE.md › Open items. Giá trị `[ASSUMPTION]` dựng đúng như spine đang ghi.
- **Chuyển động đang có là hành vi, phải giữ:** marquee và hiện dần ở Landing, `product-demo` tự chuyển tab, `ticket-rise` 560ms, rung ở Thành công. Chuyển động mới chỉ làm phản hồi trạng thái (hover/nhấn 120–150ms, sheet/dialog 200–250ms, toast 200ms, tab ≤ 150ms). Không parallax, không đếm số chạy. Đổi theme không có hiệu ứng. `prefers-reduced-motion` tắt hết.
- Thay đổi thuần giao diện của Epic 12 không tính là "chạm lại" theo action item E7-6, E7-7 (Mason quyết 16/12).

**Điều kiện xong story:**
- `pnpm typecheck`, `pnpm test`, `pnpm lint:deps`, `pnpm test:e2e` đều qua.
- E2e chỉ sửa selector hoặc câu chữ. Unit test chỉ sửa snapshot thuần hoặc assertion `className`. Ngoại lệ chỉ khi Mason duyệt và ghi vào spec của story (như test tỉ lệ ảnh hero ở 12.4).
- Xem ở sáng và tối, rộng 390px và desktop. Đối chiếu mock của bề mặt, nếu có.
- Chỉ dùng cặp màu có trong bảng tương phản đã kiểm của DESIGN.md, không dùng cặp trong bảng "Cấm".
- Story chạm bề mặt có finding trong `validation-report.md` thì đọc finding đó trước.

**Accessibility:** chữ ≥ 4.5:1, thành phần ≥ 3:1. Chanh không bao giờ là chỉ báo duy nhất trên nền sáng: mục chọn có thêm chữ đậm và `aria-current`. Trạng thái đổi cả màu lẫn icon. Vùng chạm ≥ 24px, chip dưới `md` 44px. Chip với chip, nút trang với nút trang cách ≥ 8px. Thanh dính không che vòng focus (SC 2.4.11). Thu phóng 200% và màn 320px không cuộn ngang.

## Technical Decisions

- **Thứ tự thắng:** spine `ux-designs/ux-tickee-2026-12-15/` là hợp đồng: DESIGN.md quy định hình, EXPERIENCE.md quy định hành vi. Spine thắng mock và AC lệch spine. Giữa spine và code: code thắng về câu chữ, cấu trúc, dữ liệu, route, điều hướng; spine thắng về restyle.
- **Tên token spine ↔ biến code:** surface = `card`, sunken = `muted`, input-border = `input`, ink = `stage`, ink-border = `stage-line`, brand = `primary`, on-brand = `primary-foreground`, danger = `danger-text`. Hex chỉ nằm trong `:root` của `globals.css`; `className` không chứa hex.
- **Token màu:** đủ 83 khóa `colors`. `:root` mang giá trị sáng, `[data-theme='dark']` mang bản `-dark`. Biến shadcn và biến riêng Tickee (`--stage`, `--bar`, `--btn-on-light-*`…) giữ tên, đổi giá trị. `--input` tách khỏi `--border` để viền ô nhập đạt 3:1. Pastel chỉ cho `tag`. Tone success/warning/danger chỉ cho badge, banner, chữ trạng thái, nút phá hủy.
- **`data-surface`** (`ink`, `ink-brand`, `brand`, `scan-stop`) đặt lại `--foreground`, `--muted-foreground`, `--border`, `--brand-text`, `--ring`, `--accent`. Nhờ vậy control trong khối tự đúng màu. JS không đọc theme. `stage-block.tsx` (hiển thị `ink-block`) luôn mang `ink`. `purchase-bar` mang `ink-brand`: mực ở sáng, chanh ở tối. Giá trị tối của `--bar` không đổi vì `bottom-tab-bar` và `organization-switcher` dùng chung.
- **Vòng focus:** outline 3px, offset 3px, chỉ khi `:focus-visible`, màu theo `--ring` của bề mặt. Nút chanh trên nền thường (Dashboard, Quản trị, Dialog) lấy vòng của nền, không lấy `focus-on-brand`. Vòng chiếm 6px quanh phần tử, nên mọi khoảng chừa phải tính đủ 6px đó:
  - Người mua giữ cơ chế `--purchase-bar-clearance`, không nhỏ hơn `purchase-bar` 80 + `block-inset-mobile` 10 + safe-area.
  - Dashboard dưới `md`, khi `bottom-tab-bar` hiện: `scroll-padding-bottom` = `tab-bar-height` + safe-area + 6px.
  - Khung có cuộn chứa phần tử focus được (dải tab, menu, `CommandList`, `PopoverContent`) đệm 6px để vòng không bị cắt.
  - Portal của Màn quét tự mang `data-theme="dark"` hoặc `data-surface="scan-stop"`.
- **Chữ:** Bricolage Grotesque (`--font-display`) cho display, heading, giá, số liệu, tem, wordmark. Be Vietnam Pro 400–700 (`--font-sans`) cho thân chữ, nhãn, nút, bảng, form. Cả hai nạp qua `next/font/google`, subset `vietnamese`, `display: swap`. Thang 28 token. `tabular-nums` cho tiền, số Vé, giờ, mã. Trộn đậm–mảnh tối đa một lần, phần mảnh là `<span>` trong heading. Không `overflow: hidden` ở tiêu đề. Ô nhập 16px.
- **Alias chữ tạm (đã xóa ở 12.14-a):** `text-meta`, `text-headline`, `text-amount` không còn trong `globals.css` hay `lib/utils.ts`. Từ 12.4 đến 12.13, file nào story chạm thì đổi sang tên mới theo vai trò; 12.14-a đổi nốt chỗ còn lại, giữ giá trị (`text-meta` → `text-body-sm`, `text-headline` → `text-h2`, `text-amount` → `text-figure-lg`). Dùng tên theo vai trò, không dựng lại alias.
- **Hình khối:** bo `xs` 8 đến `2xl` 28; nút, chip, badge, mục nav là pill; ô nhập không pill. Phẳng: `--elevation-card` là hairline. Ở chế độ tối, khối mực (`StageBlock`) và nội dung `Dialog`, `AlertDialog`, `Sheet` có viền 1px `stage-line`, vì nền hộp tối gần trùng nền trang; toast có sẵn viền này. Thứ tự lớp: nội dung → `purchase-bar` → Sheet/Dialog → toast → `scan-result-overlay`.
- **Nút:**
  - `primary-on-light` (mặc định của code) tự thành `button-ink` qua `--btn-on-light-*`. Ngoài Dashboard và Quản trị, `button-ink` chỉ còn ở "Thanh toán", nút trong Sheet chính sách hoàn vé và "Mua lại" của Người mua, cộng nút `landing-cta` và nút `purchase-bar` ở tối.
  - Đổi `variant` sang `primary` (chanh, chữ mực) ở: mọi `Button` mặc định hay `primary-on-light` trong `app/(dashboard)/**`, `app/(admin)/**` (kể cả `ConfirmDialog`); nút của `event-not-found.tsx` (chỉ render trong Dashboard); nút chính các trang auth và `/e/{slug}/report`; "Bật camera", "Thử lại", "Check-in" ở Soát vé; bốn hộp thoại dùng chung.
  - `button-ink` không bao giờ là nút chính ở Dashboard hay Quản trị. `button-outline` chỉ cho hành động phụ ("Chia sẻ", "Tra tay", "Xem cách hoạt động").
- **Khóa `*-dark` riêng** (chữ hay glyph chanh trên nền chanh hoặc nền sáng) có biến sẵn từ 12.1. Mỗi khóa gắn vào component ở story của component đó. Không bao giờ để chanh trên chanh.
- **Lớp CSS dùng chung đã có trong `globals.css`** (từ 12.3), story sau dùng lại, không dựng lớp mới:
  - `duotone-image`: thuần CSS trên `<img>` đang có, có fallback gradient + halftone khi không có ảnh. 12.4 đã áp cho `event-hero`. 12.5 dùng lớp fallback cho cuống `ticket-card` (`opacity ≤ .15`, `aria-hidden`). 12.12 áp tạm cho `event-card` Dashboard; N7 chốt 29/12/2026: bỏ, thẻ Dashboard hiện ảnh gốc. Wizard hiện ảnh gốc.
  - `radio-filter`: radio native của Dashboard và Quản trị. Hai kiểu tắt phân biệt bằng `fieldset[data-slot]` có sẵn (`lock-target` mờ nền; `purchase-form-field` không mờ, đọc như Người mua thấy). Radio Checkout và form báo cáo của Người mua không dùng lớp này.
- **Dialog giữ giữa màn ở mọi cỡ màn** như code, không thành `sheet` dưới `md` (Q14 còn mở). Footer xếp dọc, nút xác nhận rộng hết ở trên. Sheet đáy bo hai góc trên, có tay nắm chỉ để trang trí; Sheet phải (Đơn, Cần xử lý trên desktop) góc vuông, không tay nắm.
- **`otp-input`** giữ một `<input>` của code (số `h3` `tabular-nums`), không tách 6 ô (Q13 còn mở).
- **`cn()` gộp token spacing (đã sửa ở 12.14-a, Mason duyệt):** `lib/utils.ts` đăng ký 29 token spacing riêng của `globals.css` (`gutter-mobile`, `control-height`, `icon-button`…) vào `theme.spacing` của tailwind-merge, nên lớp của nơi gọi thay lớp token: `cn('h-control-height', 'h-11')` → `h-11`. Trước đó cả hai lớp cùng ở lại và thứ tự trong CSS build quyết định (Tailwind xếp lớp cùng thuộc tính theo chữ cái, số và giá trị tùy ý đứng trước): lớp số, `auto` và `[…]` luôn thua lớp token; từ khóa thắng hay thua tùy vị trí chữ cái so với tên token (`h-full` thắng `h-control-height`, thua `h-nav-item-height`). Ba chỗ dựa vào cách thắng cũ đã chỉnh để giữ hình: `Button` `link` chỉ `h-auto` ở cỡ `sm` và `icon` (cỡ mặc định giữ 48, `lg` 56); nút xóa chữ ở bộ lọc Tài khoản nhận tiền và nút sao chép mã VA bỏ `size-9`/`size-8`, giữ 40 (`icon-button`). Lối tránh cũ (`!` như `h-control-height-toolbar!`, tách trục `px-5 py-5`, `size={null}`, `h-10` của `sm`) để nguyên, vô hại. Thêm token spacing mới vào `globals.css` thì thêm cả vào `SPACING_TOKENS` của `lib/utils.ts` (`test/utils.test.ts` so hai danh sách).

## UX & Interaction Patterns

- **Khối mực theo bề mặt** (hai khối mực không liền nhau):
  - Trang Sự kiện: `event-hero` và `purchase-bar`. Checkout: chỉ `purchase-bar`.
  - Trang Đơn chờ thanh toán: `payment-summary` và `reassurance-line`.
  - Trang Đơn Thành công: `order-success-head` và cuống `ticket-card`. Vé đầu đè 30px lên khối đầu, là ngoại lệ duy nhất.
  - Dashboard: mực chỉ ở topbar và `stat-card-revenue`. Chanh chỉ ở nút chính, mục đang chọn, cột biểu đồ.
  - Quản trị: mực chỉ ở topbar; một cột, không sidebar.
  - Màn quét: luôn mực, không theo nút đổi giao diện.
- **Ảnh Sự kiện** ở bề mặt Người mua luôn duotone, không đặt chữ lên ảnh. Wizard hiện ảnh gốc.
- **`event-hero`** (đã dựng ở 12.4): eyebrow ngày giờ mang `aria-hidden` vì dòng giờ ngay dưới tiêu đề đã đọc cùng chuỗi (Q15); hàng BTC cuối hero là avatar tròn chanh chứa icon `Building2` trang trí, tên BTC đọc từ dòng `event-organizer` (Q16).
- **Xoay sticker** chỉ ở Người mua và Landing. Không xoay ở Checkout, Trang Đơn, Dashboard.
- **Logo** giữ hình vé có cuống, chỉ đổi màu: mực trên nền sáng, chanh trên khối mực hoặc ở chế độ tối. Favicon theo `prefers-color-scheme` của hệ thống.
- **QR** luôn đen trên tấm trắng. Tickee không hiện QR thanh toán.
- **`empty-state`:** ô icon sunken 84px, tối đa một nút; câu, icon và biến thể nút theo code ở từng chỗ gọi (Dashboard: `button-secondary` "Xem Sự kiện"; chỗ code dùng nút chính là `button-primary` sm). Trang `/e/{slug}` không tìm thấy (`app/(public)/e/[slug]/not-found.tsx`) dùng `EmptyState` riêng: icon `SearchX`, tiêu đề "Không tìm thấy Sự kiện này.", mô tả "Kiểm tra lại link BTC gửi bạn.", không nút; không dùng `event-not-found.tsx`.
- **Soát vé:** kênh liếc chính là độ sáng, sọc, icon 128px và tiêu đề; màu là kênh phụ. "Đã check-in" dùng cùng hình "dừng lại" đỏ với "Vé không hợp lệ".
- **Chế độ tối:** giữ cơ chế `data-theme`. Đổi chế độ thì màu đổi ngay; vị trí, kích thước, nhãn và lựa chọn đang có giữ nguyên.
- Trang thanh toán Tingee và cửa sổ liên kết ngân hàng không restyle.

## Cross-Story Dependencies

- Làm tuần tự 12.1 → 12.2 → 12.3. 12.1–12.10 đã xong (16–19/12), 12.11–12.13, 12.14-a và 12.14-b xong 20/12, 12.14-c, 12.15-a và 12.15-b (tách component cho 8 khóa còn lại và `checkin-progress`) xong 21/12, đang review: cả 15 story của Epic 12 đã làm. `tag` dựng ở 12.7. Làm 12.14 (soát toàn epic, xóa alias chữ) và 12.15 (`/ui-kit` đủ 69 khóa `components`) cuối cùng.
- Story 7.6 (backlog) thêm màn Quản trị: nên làm trước 12.13. Nếu làm sau 12.3 thì dựng thẳng theo Mực & Chanh.
- Epic 12 dựa trên hành vi đã ship của Epic 1–11.
- **AC hay spine cũ chưa sửa, quyết định đã duyệt thắng:**
  - UX-DR55, AC 12.8, AC 12.14 và EXPERIENCE › Accessibility Floor còn ghi `scroll-padding-bottom` của tab bar là `tab-bar-height` + safe-area, thiếu + 6px (quyết định của 12.2).
  - AC 12.4 và EXPERIENCE › Responsive ghi tiêu đề hero `display` từ `lg`. Code giữ `display-sm` (44px) tới 1279px và lên `display` (64px) từ `xl`, vì ở 1024px cột chữ hero chỉ khoảng 212px và từ bị bẻ giữa chữ (Mason duyệt sau review 12.4). 12.14 không "sửa" lại.
- **Việc chuyển từ review 12.1–12.10** (phần cho 12.5–12.9 đã làm xong):
  - 12.12: nút "Bỏ lọc" ở Tài khoản nhận tiền cao 48px thay vì 44px của hàng công cụ (do `cn()` khi đó chưa gộp token spacing; nút đã tránh bằng `h-control-height-toolbar!`, `cn()` đã sửa ở 12.14-a nên không còn là bẫy).
  - 12.13: `site-header` dùng chung đã đổi ở 12.4 ("Đăng nhập" `secondary` sm, nút giao diện tròn 40×40 viền 1px). Kiểm lại trong topbar Quản trị. Không đặt nền lên bản `compact`, vì nó nằm trong thanh của Landing và Dashboard.
  - 12.14 (tách ba spec con 20/12: 12.14-a dọn mã nền, 12.14-b a11y, 12.14-c chuyển động, responsive, nền tảng): trigger `Combobox` chưa đổi viền khi focus như `Input`; vạch tab đang chọn chồng lên cạnh đáy vòng focus; dấu tiếng Việt chạm nhau ở `display-sm` 44/44 (finding Medium L311 của `validation-report.md`). Review 12.5–12.10 xếp thêm cho 12.14, chi tiết trong danh sách việc hoãn: `forced-colors` cho mục chọn và khối; màu thô trên camera Màn quét; nút `button-ink` tối trên khối chanh tối; glow vạch quét Landing (cùng Q9); mục chọn sidebar `md`–`lg` dưới 3:1; tooltip biểu đồ tràn ở 320px; nút tra tay 48px. Đã xong ở 12.14-a: sửa `cn()`; DESIGN.md theo Quyết định 1, 2, 4 của 12.7 (`landing-hero.title` là `display`, tab `product-demo` lưới 2×2 dưới `sm`, `landing-cta` rộng hết khung); xóa alias chữ; bo góc `rounded-md`/`rounded-lg` sót theo bảng Shapes.
- **Câu hỏi còn mở, không chặn. Trong lúc chờ, giữ như code:**
  - hổ phách cho "Đã check-in" (Q1);
  - gỡ chuyển động Landing (Q9);
  - rút `ticket-rise` (A8);
  - `otp-input` 6 ô (Q13);
  - Dialog thành `sheet` dưới `md` ở Dashboard và Quản trị (Q14);
  - ngày giờ lặp hai lần trong `event-hero`: giữ cả eyebrow lẫn dòng giờ (Q15);
  - avatar BTC ở `event-hero`: icon `Building2`, chữ cái đầu, hay chờ trường logo (Q16);
  - màu nút trong cửa sổ liên kết ngân hàng (lấy từ `--primary`, nên sẽ thành chanh; N13);
  - bản xem trước Form mua của wizard còn ghi ba trường mặc định của mô hình có đăng nhập, lệch Checkout hiện tại. Đây là lỗi ngoài lớp giao diện: restyle như code, không sửa chữ hay danh sách trường (N14);
  - `app/manifest.ts` (`background_color`, `theme_color`) vẫn mang `#1C1416` của "Rạp tối". Đề xuất dùng `ink` `#111209` cho cả hai, khớp `apple-icon` nền mực, nhưng chưa sửa khi người dùng chưa quyết (N15). File này nằm ngoài danh sách phải sạch hex "Rạp tối" của 12.1;
  - tone badge loại mục Cần xử lý: DESIGN ghi `warning`, code trả `danger` cho mọi loại mục. Đổi tone là đổi giá trị trả về của `lib/`, nên 12.10 giữ `danger` như code. Chờ người dùng quyết giữ `danger` hay đổi sang `warning` (sửa `lib/` và test) (N16).
