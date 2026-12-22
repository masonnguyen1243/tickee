# Accessibility Review — tickee

Phạm vi: `DESIGN.md`, `EXPERIENCE.md`, `.memlog.md` (ux-tickee-2026-12-15), đối chiếu `.working/direction-ink.html` và code hiện có trong `apps/web` (stepper, `scan-result-overlay`, `qr-plate`, `revenue-chart`, `product-demo`, `globals.css`) ở những chỗ spine ghi "kế thừa". Chuẩn: WCAG 2.2 AA. Mọi tỉ lệ dưới đây tính lại từ hex bằng công thức độ chói tương đối WCAG 2.x; không lấy số spine ghi. Mọi con số spine tự ghi trong DESIGN › Colors đều khớp khi tính lại; lỗi nằm ở **các cặp spine không kiểm**.

## Verdict

Chưa đạt để dựng. Bảng token lõi ổn: chữ thân, muted, ô-liu, badge trạng thái, pastel và khối mực đều đạt AA ở cả hai chế độ, các số spine ghi đều đúng. Lỗi nằm ở chỗ các bề mặt ghép với nhau: vòng focus trên khối chanh ở chế độ tối là **1.00:1** (nút "Mua" và "Gửi Đơn"); chữ cuống vé đặt trên ảnh duotone `.55` chỉ còn **1.58–3.41:1**; ba màu Soát vé gần như trùng nhau với người mù màu đỏ-lục, trong khi Flow 3 dựa hẳn vào "liếc màu"; mục đang chọn của segmented control và sidebar dưới 1.4.11. Cần sửa 1 critical và 4 high trước khi builder bắt đầu, các mục medium sửa trong cùng lượt token.

## Findings

### Critical

- **[critical]** **Vòng focus vô hình trên khối chanh ở chế độ tối.** Ở chế độ tối `purchase-bar` đảo thành khối `brand-dark`, mà `--ring` = `focus-dark` cũng là `#D2FF3F`, nên vòng focus so với nền là **1.00:1**, so với `button-ink` tối (#F3F5EA) khoảng 1.1:1. Người dùng bàn phím ở chế độ tối không thấy focus trên "Mua" (Trang Sự kiện) và "Gửi Đơn"/"Đăng ký" (Checkout), mà đây là lối duy nhất để mua. DESIGN `components.focus-ring` chỉ có `color` và `on-ink`, không có biến thể trên chanh. Màu `on-brand` cho vòng focus mới chỉ có ở EXPERIENCE dưới dạng giả định (A3/N3), nên builder đọc DESIGN sẽ dựng ra 1:1. (DESIGN › frontmatter `focus-ring`, § Elevation & Depth "Vòng focus", § Components › purchase-bar; EXPERIENCE › Accessibility Floor, A3/N3; SC 2.4.7, 1.4.11). *Fix:* thêm `colors.focus-on-brand: '#111209'` (dùng chung hai chế độ; so với `brand` 14.39, `brand-dark` 16.26, `button-ink` tối 17.10) và `focus-ring.on-brand: '{colors.focus-on-brand}'`. Gắn token vào bề mặt bằng biến CSS có phạm vi, không để builder tự chọn từng chỗ: `[data-surface="brand"] { --ring: var(--focus-on-brand) }`. `purchase-bar` đặt `data-surface="ink"` ở chế độ sáng và `"brand"` ở chế độ tối. `landing-cta` và `ticket-ready-bar` luôn là `"brand"`. Thêm vào bảng "Tương phản đã kiểm" dòng `focus-dark` trên `brand-dark` = 1.00, đánh dấu **Cấm**.

### High

- **[high]** **Chữ cuống vé nằm trên ảnh duotone `opacity .55` không đạt tương phản.** Vùng sáng (chanh) của ảnh, phủ 55% lên mực, ra khoảng `#758D21`. Trên nền đó, nhãn caption viết hoa `ink-muted` chỉ còn **1.58:1**, eyebrow chanh 12px **2.87:1**, giá trị meta `ink-foreground` (body-sm) **3.41:1**; ở chế độ tối là 3.33:1. Ảnh thật nào có mảng sáng cũng sẽ rơi vào vùng này. Màn bị ảnh hưởng là màn cao trào Thành công `shown` (Mã QR vé chỉ hiện một lần), nơi mọi Người mua đọc tên, Hạng vé, "Vé k/N" và giờ, nhiều khi ngoài trời. (DESIGN › Components › Thanh toán & Vé › ticket-card "Cuống: … ảnh duotone nền `opacity .55`"; SC 1.4.3). *Fix:* ảnh dưới chữ để `opacity ≤ .15`. Khi đó ở vùng sáng nhất: `ink-muted` 5.55, `ink-foreground` 12.0, chanh 10.1. Cách khác: chỉ cho ảnh vào một dải không có chữ, phủ gradient `ink` 0→100% trước vùng chữ. Thêm dòng "chữ trên ảnh trong khối mực" vào bảng kiểm.

- **[high]** **Ba màu Soát vé sập vào nhau với người mù màu, trong khi luồng quét dựa vào "liếc màu".** Mô phỏng Machado (mức 1.0): người mù màu lục thấy `scan-valid` là #C5BA8F và `scan-invalid` là #B2A87E, chênh độ chói **1.23:1**, tức cùng một màu kaki. Người mù màu đỏ thấy `scan-valid` và `scan-used` chênh **1.03:1**. Kể cả với mắt thường, độ chói ba nền chỉ cách nhau 1.13–1.68. Flow 3 bước 6 viết "Lan chỉ liếc: xanh cho vào, màu khác dừng lại", và khoảng 6–8% CTV nam sẽ không làm được như vậy. Icon, tiêu đề và âm thanh giúp spine đạt 1.4.1 trên giấy, nhưng ý đồ "đọc từ xa" thì không còn. (DESIGN › Colors "Soát vé", § Components › scan-result-*; EXPERIENCE › Check-in tại cổng, Flow 3 Delta, Accessibility Floor "Soát vé không chỉ dựa vào màu"; SC 1.4.1, 1.4.11). *Fix:* mã hóa "cho vào" và "dừng lại" bằng **độ sáng và hoa văn** chứ không chỉ bằng màu. `scan-result-valid` giữ nền sáng trơn. `scan-result-used` và `scan-result-invalid` thêm sọc chéo 45° (`{colors.scan-foreground}` alpha 14%, bước 24px) phủ toàn màn, hoặc đổi sang nền `ink` có dải màu trạng thái dày 24px ở mép trên và dưới, tiêu đề tô màu trạng thái (`scan-used` trên mực 11.57, `scan-invalid` 6.89). Icon tăng lên 128px. Ghi rõ trong spine: "kênh liếc chính là sáng/sọc + hình icon; màu là kênh phụ".

- **[high]** **Khối mực không có cơ chế đổi biến CSS, và spine tự ghi sai token trên mực.** shadcn mặc định dùng `--muted-foreground` = `muted` #5C5E52, trên mực chỉ **2.85:1**. `--ring` ô-liu trên mực là **2.86:1**. `text-link` ô-liu trên mực cũng 2.86:1. Spine lại ghi đúng những cặp sai này: `landing-hero` "Đoạn dẫn 18/1.6 **muted**" và `landing-stat` "mô tả body-sm **muted**" đều nằm trong `ink-block` (mock dùng `--blkMu`, tức `ink-muted`, nhưng spine thắng mock). Các control shadcn đặt trong khối mực ("Chia sẻ", "Tra tay", nút trong `toast`, avatar topbar) sẽ thừa hưởng biến của `:root`. Màn quét có giải pháp riêng (`data-theme="dark"` cục bộ), các khối mực còn lại thì chưa có. (DESIGN › Components › Landing › landing-hero, landing-stat; § Dùng chung › ink-block; EXPERIENCE › Component Patterns › focus-ring; SC 1.4.3, 1.4.11). *Fix:* sửa hai dòng trên thành `{colors.ink-muted}`. Thêm vào `ink-block` một khối biến có phạm vi: `[data-surface="ink"] { --foreground: var(--ink-foreground); --muted-foreground: var(--ink-muted); --border: var(--ink-border); --ring: var(--focus-on-ink); --brand-text: var(--ink-accent) }`. Mọi component trong § "Khối mực" (hero, `purchase-bar` sáng, cuống vé, `payment-summary`, topbar, `stat-card-revenue`, `toast` sáng, `tooltip`, `bottom-tab-bar`, `reassurance-line`, `landing-*`) đều mang thuộc tính này.

- **[high]** **Segmented control "7 · 30 · 90 ngày" không cho thấy mục đang chọn.** Mục chọn là `surface` trên track `sunken`, chỉ **1.21:1** (tối: `surface-dark` trên `sunken-dark` **1.11:1**). Chỉ báo không-màu còn lại là "chữ đậm", mà `caption-strong` vốn đã 600, lên 700 ở 12px gần như không thấy. Control này đổi khoảng thời gian cho cả trang (KPI, biểu đồ, bán chạy, Đơn gần đây), nên đọc nhầm khoảng là đọc nhầm doanh thu. Segmented control cũng chưa có token chiều cao. (DESIGN › frontmatter `segmented-control`, § Dùng chung › segmented-control; EXPERIENCE › Component Patterns › segmented-control; SC 1.4.11, 1.4.1, 2.5.8). *Fix:* mục chọn ở chế độ sáng nền `{colors.ink}` chữ `{colors.ink-foreground}` (17.10), ở chế độ tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`. Nếu muốn giữ nền surface thì thêm viền 1.5px `{colors.text}` cộng icon tích 12px. Thêm `segmented-control.height: 36px`, mỗi mục tối thiểu 44px ngang. Áp cùng quy tắc cho `product-demo`, vì nó cũng dùng `segmented-control`.

### Medium

- **[medium]** **Mục đang chọn ở sidebar dựa vào nền chanh 1.31:1 trên trắng.** Ngoài nền đó chỉ còn chữ 500→700 và `aria-current`; người nhìn kém hoặc mù màu khó tìm "đang ở trang nào". (DESIGN › Dashboard › dashboard-sidebar; SC 1.4.11). *Fix:* mục chọn thêm viền trong 1.5px `{colors.text}` hoặc vạch mực 3px ở mép trái pill, icon đổi sang ô tròn mực glyph chanh. Chế độ tối giữ nguyên (chanh trên `surface-dark` 15.6).

- **[medium]** **Biểu đồ: chuỗi so sánh không phân biệt được, cột tối không có mép.** `chart-bar` so với `chart-bar-muted` chỉ **1.08:1**, và `chart-bar-muted` so với `surface` 1.21. Ở chế độ tối, spine ghi "cột không cần mép", trong khi `chart-bar-muted-dark` trên `surface-dark` chỉ **1.89:1**. Tooltip tối (#2B2E22) trên `surface-dark` 1.31, không có viền. (DESIGN › frontmatter `chart-bar-muted*`, § Dashboard › revenue-chart "Chế độ tối: cột không cần mép", "so sánh dùng `chart-bar-muted` có mép"; SC 1.4.11, 1.4.1). *Fix:* chuỗi so sánh vẽ bằng cột **rỗng** viền 2px `{colors.chart-axis}` hoặc gạch chéo 45°, kèm chú giải bằng chữ. Đổi `chart-bar-muted-dark` → `#6E8226` (4.21 trên `surface-dark`, 3.71 so với `chart-bar-dark`). Tooltip tối thêm viền 1px `{colors.input-border-dark}` (3.45).

- **[medium]** **Biểu đồ không dùng được bằng bàn phím với người nhìn được.** Code hiện có đặt vùng vẽ `aria-hidden` và chỉ phản hồi con trỏ hay chạm; bảng dữ liệu `sr-only` thì người nhìn được lại không thấy. Người chỉ dùng bàn phím không đọc được doanh thu từng ngày. (EXPERIENCE › Dashboard › revenue-chart "Kế thừa nguyên hành vi 14/12"; SC 2.1.1, 1.4.13). *Fix:* vùng vẽ nhận một tab stop (`role="group"`, `aria-label`), dùng ←/→ để chuyển cột đang trỏ, tooltip hiện theo focus và Esc đóng được. Nếu không thì thêm nút `button-secondary` sm "Xem dạng bảng" để hiện bảng thật.

- **[medium]** **Lớp phủ kết quả quét: ngữ nghĩa cho trình đọc màn hình và màu focus chưa định nghĩa.** Code hiện có dùng `role="alert"`, đồng thời `autoFocus` nút "Chạm để quét tiếp". Khi focus đổi, VoiceOver và TalkBack thường đọc nút và nuốt mất lời báo ("Đã check-in lúc 07:42 · bởi Hùng"). Lớp phủ không có `aria-modal`, nên nội dung phía sau vẫn đọc được. Màn quét đặt `data-theme="dark"` nên `--ring` = chanh, mà chanh trên `scan-used` chỉ **1.24:1**, trên `scan-invalid` **2.09:1**. (DESIGN › Soát vé › scan-result-overlay; EXPERIENCE › Soát vé, Check-in tại cổng; SC 4.1.2, 4.1.3, 2.4.7, 1.4.11). *Fix:* `ALREADY` và `INVALID` dùng `role="alertdialog"` `aria-modal="true"`, `aria-labelledby` trỏ tới tiêu đề, `aria-describedby` trỏ tới dòng chi tiết, rồi mới focus nút. `OK` và `RECENT` giữ `role="alert"` và không lấy focus. Thêm token `focus-on-scan: '{colors.scan-foreground}'` (6.89–11.57) cho mọi control nằm trên lớp phủ màu.

- **[medium]** **Thông tin của lượt quét `OK` và `RECENT` chỉ hiện 1,5 giây rồi mất.** Tên, "Vé k/N" và Hạng vé chỉ có trên lớp phủ. EXP-cũ viết "không chứa thông tin chỉ có ở đó", nhưng điều đó sai: số check-in vẫn còn, còn tên và Hạng vé thì mất. CTV đọc chậm hay nhìn kém không có cách xem lại. (EXPERIENCE › Check-in tại cổng, bảng kết quả "tự đóng 1.500ms"; SC 2.2.1). *Fix:* thêm dòng cố định "Vừa quét: {tên} · Vé k/N · {Hạng vé} · HH:MM" ở nửa dưới Màn quét. Dòng này chỉ hiển thị dữ liệu đã có trong state, nằm trong phạm vi lớp giao diện, và không đặt `aria-live` vì lớp phủ đã đọc rồi.

- **[medium]** **`product-demo` tự chuyển tab mỗi 6 giây mà không có nút tạm dừng.** Dừng khi hover hay focus không dùng được trên cảm ứng, và cũng không phải cơ chế bền vững. Nội dung tabpanel đổi ngay lúc người dùng trình đọc màn hình đang đọc. Hành vi này mâu thuẫn với danh sách Cấm ("carousel tự chạy", "animation lặp"). Code hiện có không có nút dừng (`DEMO_AUTOPLAY_MS = 6000`). (EXPERIENCE › Landing › product-demo, Interaction Primitives › Cấm; Q9; SC 2.2.2). *Fix:* bỏ tự chuyển (khuyến nghị, và khớp với "không animation lặp"). Nếu giữ: thêm nút "Tạm dừng"/"Tiếp tục" ≥ 32px, nằm **trước** tablist trong thứ tự focus; không bao giờ tự chuyển khi focus đang ở trong tablist hoặc panel.

- **[medium]** **Không reflow ở 320px hay 400%, và gãy khi giãn khoảng chữ.**
  - `purchase-bar` ở 320px có khoảng 268px dùng được, nhưng tổng `total` 28px "1.500.000đ" (~168px) cộng nút cao 52px (~140px) đã vượt.
  - `display-stat` 112px, "1.200+" ≈ 400px, mà spine chỉ thu `display` về `display-sm` (giả định) và không nói rõ `display-stat`.
  - `display-sm` 44px với tên tiếng Anh dài (≈ 23px/ký tự) tràn khoảng 260px của hero.
  - Nhiều token khóa `height` cố định: `purchase-bar` 80, `tag` 26, `status-badge` 24, nút 48/38/52; mock còn đặt `white-space: nowrap`. Khi ép line-height 1.5 và letter-spacing .12em (1.4.12), chữ bị cắt hoặc tràn: riêng `purchase-bar` cần khoảng 88px.
  - (DESIGN › frontmatter `typography`, `spacing.purchase-bar`, `components.tag`/`status-badge`/`button-*`; § Typography "Vai trò"; EXPERIENCE › Responsive & Platform; SC 1.4.10, 1.4.12, 1.4.4.)
  - *Fix:*
    - Đổi mọi `height` của component thành `min-height`; bỏ `nowrap` ở badge, tag và nút.
    - `purchase-bar` dưới 360px xếp hai hàng (tổng ở trên, nút rộng hết).
    - `total` = `clamp(20px, 7vw, 28px)`.
    - `display-stat` dưới `md` → 56px, ghi rõ "mọi token `display*` dưới `md` ≤ 44px".
    - Tiêu đề tên Sự kiện thêm `overflow-wrap: anywhere`.
    - Token cỡ chữ ghi bằng rem.

- **[medium]** **Dấu tiếng Việt va nhau vì line-height 1.0 và tracking âm.** Tiêu đề hero luôn có ít nhất hai dòng (phần mảnh bắt buộc xuống dòng). Ở `display-*` line-height 1.0, dấu chồng của dòng dưới (Ẩ, Ở, Ữ, Ặ) đè lên dấu nặng hoặc phần chân chữ của dòng trên (ạ, ộ, ụ, g, y). Tracking −0.045em (display-sm/xs) và −0.06em (display-stat) làm dấu móc và ngã dính sang chữ bên cạnh. Mock còn đặt `overflow:hidden` ở `.ticket`, `.duo` và `.ld-hero`, đều là tổ tiên của tiêu đề, nên quy tắc "không `overflow: hidden` khung tiêu đề" chưa đủ. (DESIGN › Typography › Quy tắc "Dấu tiếng Việt", frontmatter `display*`, `wordmark`, `stamp`; SC 1.4.8 tham khảo, 1.4.12). *Fix:* line-height `display-xl`/`display` ≥ 1.05, `display-sm`/`display-xs` ≥ 1.1. Letter-spacing ≥ −0.03em cho `display-sm`/`display-xs` (tên Sự kiện do BTC nhập), giữ −0.04em trở xuống chỉ cho số. Tổ tiên có `overflow:hidden` phải chừa padding-top ≥ 0.3em. Thêm chuỗi kiểm thử "Ổ Ẩ Ỗ Ữ Ặ Ự / ạ ộ ụ ỵ" xếp hai dòng vào `/ui-kit`.

- **[medium]** **Vòng focus bị cắt trong vùng cuộn và vùng `overflow:hidden`.** Vòng 3px lệch 3px vẽ ra ngoài phần tử 6px. Hàng chip lọc cuộn ngang dưới `md` (`overflow-x:auto` kéo theo `overflow-y` cũng bị cắt), bảng cuộn ngang, sidebar cuộn dọc, và các khối bo góc dùng `overflow:hidden` đều cắt mất vòng ở các mép. (DESIGN › § Elevation & Depth "Vòng focus"; EXPERIENCE › data-table "một hàng cuộn ngang"; SC 2.4.7, 2.4.11). *Fix:* thêm `focus-ring.inset: { offset: -3px }` cho control nằm sát mép vùng cuộn, hoặc cho container cuộn `padding: 6px` cộng `scroll-padding` tương ứng. Ghi quy tắc: "không đặt control focus được trong vùng `overflow:hidden` mà không chừa ≥ 6px".

- **[medium]** **Thanh dính và toast có thể che phần tử đang focus.**
  - Công thức spine `scroll-padding-bottom` = `purchase-bar` + `block-inset-mobile` + safe-area = 90px: nhỏ hơn code (`--purchase-bar-clearance` = bar + 20px) và chưa cộng 6px của vòng focus.
  - Spine không có `scroll-padding-top` cho `dashboard-topbar` (nếu dính) và `offline-banner` (dính).
  - Toast Sonner ở đáy màn mobile đè lên `purchase-bar` ("Mua", "Gửi Đơn") trong 4 giây.
  - (EXPERIENCE › Accessibility Floor "Vòng focus … Không bị thanh dính che"; DESIGN › Layout "Cơ chế chừa đáy"; SC 2.4.11.)
  - *Fix:*
    - Clearance = `{spacing.purchase-bar}` + `{spacing.block-inset-mobile}` + 16px + safe-area, tức giữ +20 như code.
    - `scroll-padding-top: {spacing.topbar-height}` khi topbar dính.
    - Trên trang có `purchase-bar` dưới `lg`, toast đặt `top-center`.

- **[medium]** **Toast mang thông tin quyết định rồi chuyển trang ngay.** "Hạng vé Đôi nam vừa hết. Bạn chọn lại nhé." đưa về Trang Sự kiện; "Email này đang có Đơn chờ…" mở Trang Đơn. Sonner mặc định tự đóng sau 4 giây, chuyển trang làm trình đọc màn hình dễ mất lời báo, người đọc chậm không kịp. (EXPERIENCE › Người mua › Form Checkout mục 4; Flow 1 nhánh lỗi; `toast` "thời gian giữ như code"; SC 2.2.1, 4.1.3). *Fix:* toast lỗi hoặc cảnh báo kéo dài ≥ 8 giây (hoặc `Infinity` nếu có nút hành động). Trang đích lặp lại câu đó trong `status-banner` (lấy từ state điều hướng đã có), `h1` hoặc banner nhận focus.

- **[medium]** **Lời nhắc "Mã QR vé chỉ hiện trên trang này một lần" đặt sau mọi thẻ Vé.** Người dùng trình đọc màn hình và người phóng to đọc qua N thẻ rồi mới gặp câu này, nên dễ rời trang trước. Safari iOS còn có thể tự tải lại tab nền, làm mất QR. (EXPERIENCE › Thanh toán & Vé › ticket-card "Lời nhắc … nằm dưới danh sách thẻ"; State Patterns › Thành công `shown`; SC 1.3.2, 3.3.2 tinh thần). *Fix:* chỉ đổi bố cục, giữ nguyên câu chữ: đưa câu nhắc lên ngay dưới `ticket-ready-bar`, trước `<ol aria-label="Vé của bạn">`, và gắn `aria-describedby` từ `h1` sang câu này, để lần focus đầu đọc luôn.

- **[medium]** **Đơn hàng BTC tự tải lại mỗi 30 giây mà không có cách dừng.** Hàng có thể đổi vị trí ngay dưới focus, focus có thể rơi về `body` khi danh sách render lại. (EXPERIENCE › data-table mục 5; SC 2.2.2, 2.4.3). *Fix:* khi focus hay hover đang trong bảng, hoặc `sheet` chi tiết đang mở, thì hoãn áp dữ liệu mới và hiện nút "Có N Đơn mới · Cập nhật" (`aria-live="polite"`, một lần). Key hàng giữ ổn định theo mã Đơn.

- **[medium]** **Chế độ tương phản cao của Windows (forced colors) xóa phần lớn hình ảnh.**
  - `box-shadow` bị xóa: `--elevation-card` (hairline của mọi thẻ) và mép cột biểu đồ (`inset 0 2px 0`) mất theo.
  - `background-color` bị ép về `Canvas`: cột biểu đồ (div nền) biến mất, pill chọn của sidebar, segmented và bottom-tab mất chỉ báo, khối mực, chanh và `purchase-bar` mất ranh giới.
  - `<img>` duotone dùng `mix-blend-mode: multiply` trên `Canvas` đen nên ra đen hoàn toàn.
  - (DESIGN › § Elevation "`--elevation-card` = `0 0 0 1px`", § Components › duotone-image, revenue-chart; SC 1.4.11, 1.4.1.)
  - *Fix:* thêm mục "Forced colors" vào DESIGN:
    - Pill, khối, thẻ và badge có `border: 1px solid transparent`.
    - Mục chọn và `aria-pressed` dùng `Highlight`/`HighlightText`.
    - Cột biểu đồ `forced-color-adjust: none` (đã kiểm) hoặc `background: CanvasText`.
    - `.duotone img { mix-blend-mode: normal; filter: none }` trong `@media (forced-colors: active)`.

- **[medium]** **Nhiều control chưa có token vùng chạm.** Chip lọc trạng thái (N10), nút "Xóa ô tìm", ô số trang và "…", segmented, checkbox 20px, "Bỏ chọn" của câu hỏi chọn, nút hành động Sonner (~24px). Dashboard được dùng trên điện thoại ngay tại sự kiện. (EXPERIENCE › data-table, Accessibility Floor "Vùng chạm"; DESIGN › input checkbox 20px; SC 2.5.8). *Fix:* thêm `filter-chip: { height: 32px, radius: full, selected: ink/ink-foreground + icon tích }`, `icon-button-sm: 32px` cho "Xóa ô tìm", checkbox có nhãn bọc và vùng chạm ≥ 24px, nút hành động toast `min-height: 32px`.

### Low

- **[low]** **Trạng thái tắt dùng `opacity .4`.** Nhãn nút chính tắt trên thanh mực còn 3.18:1, trên `page` 2.37:1, trên thanh chanh tối 2.66:1. Control tắt được miễn 1.4.3, nhưng spine đòi "không disable thiếu lý do", và lý do ("Chọn vé để tiếp tục") phải đọc được. (DESIGN › Nút "disabled `opacity .4`"; EXPERIENCE › purchase-bar). *Fix:* nút tắt trên mực dùng nền `{colors.ink-border}`, chữ `{colors.ink-muted}` (5.81). Câu lý do là chữ thường ≥ 4.5:1, không phải nhãn bị làm mờ.

- **[low]** **Ở chế độ tối, dialog, sheet, popover và toast không có ranh giới.** `surface-dark` trên `page-dark`, dù đã có scrim, chỉ 1.09:1, lại không bóng và không viền, nên không thấy modal kết thúc ở đâu. (DESIGN › § Elevation "Dialog và Sheet nằm trên scrim, không bóng"; `toast.background-dark`). *Fix:* ở chế độ tối thêm viền 1px `{colors.ink-border}` (giống khối mực tối), hoặc `{colors.input-border-dark}` (3.45) cho dialog và sheet.

- **[low]** **Nháy toàn màn khi quét: hiện đạt 2.3.1 nhưng chưa ghi thành ràng buộc.** Mỗi lượt quét đổi toàn màn từ mực (L≈0.006) sang nền sáng (L 0.33–0.90). Khóa quét cộng bỏ qua mã lặp 2 giây trong code giữ tần số ≤ 1 nháy/giây, và #FF6B81 không phải "đỏ bão hòa" theo định nghĩa WCAG. Nền `RECENT` gần trắng (#F3F5EA) là cú chói nhất trong bóng tối. (EXPERIENCE › Interaction Primitives "giữ fade 150ms"; Check-in tại cổng; SC 2.3.1). *Fix:* ghi vào spine "giữa hai lớp phủ luôn có ≥ 400ms nền mực; không bao giờ quá 2 lớp phủ mỗi giây". Cân nhắc cho `RECENT` dùng nền `{colors.ink-border}` chữ `{colors.ink-foreground}` (12.57) thay cho nền trắng.

- **[low]** **Vùng lặng của QR sát ngưỡng.** DESIGN ghi tấm 224px, đệm 14px, nên ảnh còn 196px, nhỏ hơn code (ảnh 200px cộng đệm). Với `margin: 1` module, vùng lặng chỉ khoảng 3–4 module. Ở chế độ tối, quanh tấm là nền tối nên phần dư trắng không còn bù được. (DESIGN › frontmatter `qr-plate`, `qr-plate-padding`; § ticket-card). *Fix:* `qr-plate` ≥ 232px (ảnh ≥ 200 như code), `qr-plate-padding: 16px`, QR `margin: 2`. Ghi alt "Mã QR vé k/N · {Hạng vé}".

- **[low]** **Duotone xóa nội dung ảnh, và chưa có quy tắc alt.** Poster BTC thường có chữ (giờ, lineup); qua grayscale, multiply và halftone, chữ đó gần như không đọc được với người nhìn kém. Spine chỉ ghi "`alt` … giữ nguyên". (DESIGN › duotone-image; EXPERIENCE › duotone-image; SC 1.1.1, 1.4.5 tham khảo). *Fix:* ảnh bìa đã có tiêu đề ngay cạnh thì để `alt=""`. Ghi nguyên tắc "mọi thông tin của Sự kiện phải có bằng chữ trong Giới thiệu". Đưa "chạm để xem ảnh gốc" vào Open items.

- **[low]** **Chữ 11–12px mang thông tin chính.** Eyebrow ngày giờ của Sự kiện chỉ 12px, viết hoa, tracking .09em: chữ hoa có dấu ở cỡ này khó đọc. Nhãn cuống vé trong mock 11px. Badge và header bảng 12px. (DESIGN › frontmatter `eyebrow`, `caption*`; § ticket-card). *Fix:* eyebrow ngày giờ 13px, tracking .06em. Nhãn trên cuống ≥ 12px. Không viết hoa câu dài hơn 4 từ.

- **[low]** **Thẻ Sự kiện ví dụ trên Landing nằm ngoài thứ tự Tab nhưng vẫn trong cây truy cập.** Trình đọc màn hình đọc "Còn 70 vé" như một Sự kiện thật. (EXPERIENCE › Landing › event-card (Landing); Accessibility Floor "Ngoài thứ tự Tab"). *Fix:* bọc trong `section` có heading "Ví dụ trang bán vé"; mỗi thẻ thêm tiền tố `sr-only` "Ví dụ:".

- **[low]** **`ticket-ready-bar` và các khối Thành công vừa có `h1` nhận focus vừa có `aria-live="polite"` trên cùng khối,** nên bị đọc hai lần. (EXPERIENCE › ticket-ready-bar; State Patterns "Cả ba trạng thái Thành công … `aria-live="polite"`, `h1` nhận focus"). *Fix:* chỉ chọn một cách: focus `h1` (`tabindex="-1"`, ẩn outline khi focus bằng code) và bỏ `aria-live` ở khối đó.

- **[low]** **`input-border` trên `sunken` chỉ 2.84:1,** nếu ô nhập đặt trên nền `sunken` (hàng công cụ, track). (DESIGN › Colors "ô nhập dùng `input-border` (≥ 3:1)"; SC 1.4.11). *Fix:* ghi "ô nhập luôn nền `surface`", hoặc đổi `input-border` → `#787B6D` (3.58 trên `sunken`, 4.33 trên `surface`, 3.96 trên `page`).

- **[low]** **Trang hiện tại trong phân trang chỉ có `aria-current`, chưa có kiểu hình.** `pagination` dùng `button-secondary` sm cho mọi ô số. (DESIGN › data-table "`pagination` dùng `button-secondary` sm"; EXPERIENCE › data-table mục 3; SC 1.4.11, 1.3.1). *Fix:* ô trang hiện tại nền `{colors.ink}` chữ `{colors.ink-foreground}` (tối: `brand-dark` chữ `on-brand`), viết vào DESIGN cùng `filter-chip` (N10).

## Contrast table

Tính bằng `(L1+0.05)/(L2+0.05)`. Cặp có alpha được ghép trước khi tính:
- Cuống vé = chanh 55% trên mực.
- Nút tắt = chanh 40% trên mực.
- Scrim = `#0B0C0899` trên `page`.

Ngưỡng: chữ thường 4.5:1, chữ lớn và UI/đồ họa 3:1. Dòng "Không" có ghi "(UI)", "trang trí" hoặc "phân biệt" là thông tin, không phải lỗi; chỉ là lỗi khi cặp đó là chỉ báo duy nhất, xem Findings.

| Cặp | Chế độ | Tỉ lệ | Ngưỡng | Đạt? |
|---|---|---|---|---|
| text trên page | sáng | 17.23 | 4.5:1 | Đạt |
| muted trên page | sáng | 6.04 | 4.5:1 | Đạt |
| brand-text trên page | sáng | 6.02 | 4.5:1 | Đạt |
| text trên surface | sáng | 18.85 | 4.5:1 | Đạt |
| muted trên surface | sáng | 6.61 | 4.5:1 | Đạt |
| brand-text trên surface | sáng | 6.58 | 4.5:1 | Đạt |
| text trên sunken | sáng | 15.58 | 4.5:1 | Đạt |
| muted trên sunken | sáng | 5.46 | 4.5:1 | Đạt |
| brand-text trên sunken | sáng | 5.44 | 4.5:1 | Đạt |
| text-dark trên page-dark | tối | 17.81 | 4.5:1 | Đạt |
| muted-dark trên page-dark | tối | 8.24 | 4.5:1 | Đạt |
| brand-text-dark trên page-dark | tối | 16.93 | 4.5:1 | Đạt |
| text-dark trên surface-dark | tối | 16.41 | 4.5:1 | Đạt |
| muted-dark trên surface-dark | tối | 7.59 | 4.5:1 | Đạt |
| brand-text-dark trên surface-dark | tối | 15.60 | 4.5:1 | Đạt |
| text-dark trên sunken-dark | tối | 18.22 | 4.5:1 | Đạt |
| muted-dark trên sunken-dark | tối | 8.43 | 4.5:1 | Đạt |
| brand-text-dark trên sunken-dark | tối | 17.32 | 4.5:1 | Đạt |
| text-dark trên hover-dark | tối | 12.57 | 4.5:1 | Đạt |
| muted-dark trên hover-dark | tối | 5.81 | 4.5:1 | Đạt |
| brand-text-dark trên hover-dark | tối | 11.95 | 4.5:1 | Đạt |
| on-brand trên brand | sáng | 14.39 | 4.5:1 | Đạt |
| on-brand trên brand-dark | tối | 16.26 | 4.5:1 | Đạt |
| white trên brand | — | 1.31 | 4.5:1 | **Không** |
| brand (lime) trên page (UI) | sáng | 1.20 | 3:1 | **Không** |
| brand (lime) trên surface (UI: sidebar active pill, chart bar) | sáng | 1.31 | 3:1 | **Không** |
| ink-fg trên ink | sáng | 17.10 | 4.5:1 | Đạt |
| ink-muted trên ink | sáng | 7.91 | 4.5:1 | Đạt |
| ink-accent trên ink | sáng | 14.39 | 4.5:1 | Đạt |
| ink-fg trên ink-dark | tối | 16.41 | 4.5:1 | Đạt |
| ink-muted trên ink-dark | tối | 7.59 | 4.5:1 | Đạt |
| ink-accent-dark trên ink-dark | tối | 15.60 | 4.5:1 | Đạt |
| muted (#5C5E52, nếu dùng nhầm --muted-foreground) trên ink | sáng | 2.85 | 4.5:1 | **Không** |
| brand-text olive trên ink (link/eyebrow nhầm token) | sáng | 2.86 | 4.5:1 | **Không** |
| focus olive so với page | sáng | 6.02 | 3:1 | Đạt |
| focus olive so với surface | sáng | 6.58 | 3:1 | Đạt |
| focus olive so với sunken | sáng | 5.44 | 3:1 | Đạt |
| focus olive so với success-bg | sáng | 5.32 | 3:1 | Đạt |
| focus olive so với warning-bg | sáng | 5.41 | 3:1 | Đạt |
| focus olive so với danger-bg | sáng | 5.23 | 3:1 | Đạt |
| focus olive so với hover | sáng | 5.44 | 3:1 | Đạt |
| focus olive so với ink (cấm) | sáng | 2.86 | 3:1 | **Không** |
| focus olive so với brand (khối chanh, nếu dùng mặc định) | sáng | 5.02 | 3:1 | Đạt |
| focus-on-ink so với ink | sáng | 14.39 | 3:1 | Đạt |
| on-brand ring so với brand (landing-cta, ticket-ready-bar) | sáng | 14.39 | 3:1 | Đạt |
| focus-dark so với page-dark | tối | 16.93 | 3:1 | Đạt |
| focus-dark so với surface-dark | tối | 15.60 | 3:1 | Đạt |
| focus-dark so với brand-dark (purchase-bar tối, nếu dùng mặc định) | tối | 1.00 | 3:1 | **Không** |
| on-brand ring so với brand-dark (purchase-bar tối) | tối | 16.26 | 3:1 | Đạt |
| on-brand ring so với button-ink tối (#F3F5EA) | tối | 17.10 | 3:1 | Đạt |
| focus-on-ink lime so với scan-valid (nút "Chạm để quét tiếp") | Soát vé | 1.40 | 3:1 | **Không** |
| focus-dark #D2FF3F so với scan-valid | Soát vé | 1.58 | 3:1 | **Không** |
| scan-foreground ink ring so với scan-valid | Soát vé | 10.26 | 3:1 | Đạt |
| focus-on-ink lime so với scan-used (nút "Chạm để quét tiếp") | Soát vé | 1.24 | 3:1 | **Không** |
| focus-dark #D2FF3F so với scan-used | Soát vé | 1.40 | 3:1 | **Không** |
| scan-foreground ink ring so với scan-used | Soát vé | 11.57 | 3:1 | Đạt |
| focus-on-ink lime so với scan-invalid (nút "Chạm để quét tiếp") | Soát vé | 2.09 | 3:1 | **Không** |
| focus-dark #D2FF3F so với scan-invalid | Soát vé | 2.36 | 3:1 | **Không** |
| scan-foreground ink ring so với scan-invalid | Soát vé | 6.89 | 3:1 | Đạt |
| input-border so với surface | sáng | 3.44 | 3:1 | Đạt |
| input-border so với page | sáng | 3.14 | 3:1 | Đạt |
| input-border so với sunken | sáng | 2.84 | 3:1 | **Không** |
| input-border-dark so với surface-dark | tối | 3.45 | 3:1 | Đạt |
| input-border-dark so với page-dark | tối | 3.75 | 3:1 | Đạt |
| input-border-dark so với sunken-dark | tối | 3.84 | 3:1 | Đạt |
| border so với surface (card, button-secondary) | sáng | 1.37 | 3:1 | **Không** |
| surface so với page (button-secondary nền) | sáng | 1.09 | 3:1 | **Không** |
| success trên success-bg (badge) | sáng | 5.34 | 4.5:1 | Đạt |
| success trên surface (chữ trạng thái) | sáng | 6.61 | 4.5:1 | Đạt |
| success trên page | sáng | 6.04 | 4.5:1 | Đạt |
| success-dark trên success-bg-dark (badge) | tối | 6.13 | 4.5:1 | Đạt |
| success-dark trên surface-dark | tối | 9.84 | 4.5:1 | Đạt |
| warning trên warning-bg (badge) | sáng | 4.71 | 4.5:1 | Đạt |
| warning trên surface (chữ trạng thái) | sáng | 5.73 | 4.5:1 | Đạt |
| warning trên page | sáng | 5.24 | 4.5:1 | Đạt |
| warning-dark trên warning-bg-dark (badge) | tối | 6.63 | 4.5:1 | Đạt |
| warning-dark trên surface-dark | tối | 11.11 | 4.5:1 | Đạt |
| danger trên danger-bg (badge) | sáng | 4.70 | 4.5:1 | Đạt |
| danger trên surface (chữ trạng thái) | sáng | 5.91 | 4.5:1 | Đạt |
| danger trên page | sáng | 5.41 | 4.5:1 | Đạt |
| danger-dark trên danger-bg-dark (badge) | tối | 4.73 | 4.5:1 | Đạt |
| danger-dark trên surface-dark | tối | 6.61 | 4.5:1 | Đạt |
| neutral muted trên sunken (badge) | sáng | 5.46 | 4.5:1 | Đạt |
| neutral muted-dark trên sunken-dark | tối | 8.43 | 4.5:1 | Đạt |
| on-danger trên danger (button) | sáng | 5.91 | 4.5:1 | Đạt |
| on-danger-dark trên danger-dark | tối | 6.89 | 4.5:1 | Đạt |
| danger-dark icon trên ink (toast) | sáng | 6.89 | 3:1 | Đạt |
| offline-banner warning-dark trên warning-bg-dark | Soát vé | 6.63 | 4.5:1 | Đạt |
| success-bg so với surface (badge shape) | sáng | 1.24 | 3:1 | **Không** |
| text trên pastel-lime | sáng | 17.16 | 4.5:1 | Đạt |
| text-dark trên pastel-lime-dark | tối | 11.93 | 4.5:1 | Đạt |
| text trên pastel-pink | sáng | 14.71 | 4.5:1 | Đạt |
| text-dark trên pastel-pink-dark | tối | 13.97 | 4.5:1 | Đạt |
| text trên pastel-sky | sáng | 15.12 | 4.5:1 | Đạt |
| text-dark trên pastel-sky-dark | tối | 13.80 | 4.5:1 | Đạt |
| text trên pastel-peach | sáng | 15.57 | 4.5:1 | Đạt |
| text-dark trên pastel-peach-dark | tối | 12.54 | 4.5:1 | Đạt |
| text trên pastel-lilac | sáng | 14.62 | 4.5:1 | Đạt |
| text-dark trên pastel-lilac-dark | tối | 14.39 | 4.5:1 | Đạt |
| scan-foreground trên scan-valid | Soát vé | 10.26 | 4.5:1 | Đạt |
| scan-valid so với ink (khối phủ so với nền mực) | Soát vé | 10.26 | 3:1 | Đạt |
| scan-foreground trên scan-used | Soát vé | 11.57 | 4.5:1 | Đạt |
| scan-used so với ink (khối phủ so với nền mực) | Soát vé | 11.57 | 3:1 | Đạt |
| scan-foreground trên scan-invalid | Soát vé | 6.89 | 4.5:1 | Đạt |
| scan-invalid so với ink (khối phủ so với nền mực) | Soát vé | 6.89 | 3:1 | Đạt |
| RECENT: ink trên ink-fg | Soát vé | 17.10 | 4.5:1 | Đạt |
| scan-used so với scan-invalid (phân biệt chỉ bằng màu) | Soát vé | 1.68 | 3:1 | **Không** |
| scan-valid so với scan-invalid | Soát vé | 1.49 | 3:1 | **Không** |
| scan-valid so với scan-used | Soát vé | 1.13 | 3:1 | **Không** |
| scanner frame lime trên ink | Soát vé | 14.39 | 3:1 | Đạt |
| chart-bar so với surface (không mép) | sáng | 1.31 | 3:1 | **Không** |
| chart-bar-edge ink so với surface | sáng | 18.85 | 3:1 | Đạt |
| chart-bar-edge ink so với chart-bar | sáng | 14.39 | 3:1 | Đạt |
| chart-bar-muted so với surface | sáng | 1.21 | 3:1 | **Không** |
| chart-bar so với chart-bar-muted (phân biệt chuỗi) | sáng | 1.08 | 3:1 | **Không** |
| chart-bar-dark so với surface-dark | tối | 15.60 | 3:1 | Đạt |
| chart-bar-muted-dark so với surface-dark (không mép) | tối | 1.89 | 3:1 | **Không** |
| chart-bar-dark so với chart-bar-muted-dark | tối | 8.25 | 3:1 | Đạt |
| tooltip-dark: text-dark trên #2B2E22 | tối | 12.57 | 4.5:1 | Đạt |
| tooltip-dark: lime value trên #2B2E22 | tối | 11.95 | 4.5:1 | Đạt |
| tooltip-dark #2B2E22 so với surface-dark (ranh giới) | tối | 1.31 | 3:1 | **Không** |
| chart-axis-dark so với surface-dark | tối | 16.41 | 3:1 | Đạt |
| progress fill ink so với sunken track | sáng | 15.58 | 3:1 | Đạt |
| progress fill brand-dark so với sunken-dark | tối | 17.32 | 3:1 | Đạt |
| segmented active surface so với sunken track | sáng | 1.21 | 3:1 | **Không** |
| segmented active surface-dark so với sunken-dark track | tối | 1.11 | 3:1 | **Không** |
| stepper button surface so với sunken track | sáng | 1.21 | 3:1 | **Không** |
| stepper "+" ink so với sunken track | sáng | 15.58 | 3:1 | Đạt |
| stepper "+" dark (text-dark) so với sunken-dark | tối | 18.22 | 3:1 | Đạt |
| wizard upcoming sunken so với surface | sáng | 1.21 | 3:1 | **Không** |
| ink-border so với page-dark (khối mực tối) | tối | 1.42 | 3:1 | **Không** |
| surface-dark (toast tối) so với page-dark | tối | 1.09 | 3:1 | **Không** |
| disabled button-primary .4 trên purchase-bar mực: nhãn ink so với nền | sáng | 3.18 | 4.5:1 | **Không** |
| disabled button-primary .4 trên page: nhãn so với nền | sáng | 2.37 | 4.5:1 | **Không** |
| disabled button-ink .4 trên purchase-bar chanh (tối): nhãn so với nền | tối | 2.66 | 4.5:1 | **Không** |
| cuống vé: ink-foreground trên vùng sáng ảnh duotone (.55 trên mực) | sáng | 3.41 | 4.5:1 | **Không** |
| cuống vé: ink-muted trên vùng sáng ảnh duotone (.55 trên mực) | sáng | 1.58 | 4.5:1 | **Không** |
| cuống vé: ink-accent eyebrow trên vùng sáng ảnh duotone (.55 trên mực) | sáng | 2.87 | 4.5:1 | **Không** |
| cuống vé: ink-foreground trên vùng trung tính ảnh (duotone-mid .55) | sáng | 14.34 | 4.5:1 | Đạt |
| cuống vé tối: ink-foreground trên vùng sáng ảnh | tối | 3.33 | 4.5:1 | **Không** |
| scrim 60% trên page (nền sau dialog) so với surface dialog | sáng | 5.51 | 3:1 | Đạt |
| scrim 60% trên page-dark so với surface-dark dialog | tối | 1.09 | 3:1 | **Không** |
| Mô phỏng mù màu lục: scan-valid (#C5BA8F) so với scan-invalid (#B2A87E) | Soát vé | 1.23 | phân biệt | **Không** |
| Mô phỏng mù màu lục: scan-valid so với scan-used | Soát vé | 1.25 | phân biệt | **Không** |
| Mô phỏng mù màu đỏ: scan-valid (#D6C685) so với scan-used (#DAC343) | Soát vé | 1.03 | phân biệt | **Không** |
| Đề xuất: ink-muted trên ảnh cuống opacity .15 (vùng sáng) | sáng | 5.55 | 4.5:1 | Đạt |
| Đề xuất: chart-bar-muted-dark #6E8226 trên surface-dark | tối | 4.21 | 3:1 | Đạt |
| Đề xuất: input-border #787B6D trên sunken | sáng | 3.58 | 3:1 | Đạt |
| Đề xuất: nút tắt trên mực, ink-muted trên ink-border | sáng | 5.81 | 4.5:1 | Đạt |
| Đề xuất: focus-on-brand #111209 so với brand-dark | tối | 16.26 | 3:1 | Đạt |
| Đề xuất: focus-on-scan #111209 so với scan-invalid | Soát vé | 6.89 | 3:1 | Đạt |
