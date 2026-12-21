# Validation Report — tickee

- **DESIGN.md:** `_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md`
- **EXPERIENCE.md:** `_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md`
- **Run at:** 2026-12-15T11:36:05+07:00

## Overall verdict

Về mặt cơ học, cặp spine rất sạch: 130 tham chiếu `{…}` trong DESIGN và 39 trong EXPERIENCE đều trỏ tới token có thật, mọi màu đều có hex, mọi component trong DESIGN đều có dòng hành vi ở EXPERIENCE, mọi `sources` và anchor sang EXP-cũ đều mở được, và 38 câu chữ EXPERIENCE trích dẫn đều có nguyên văn trong `apps/web`. Tuy vậy, cặp spine **chưa đủ an toàn để giao story-dev làm lượt chỉ-giao-diện**, vì ba lý do: DESIGN.Components vẫn tả bốn phần tử mà ràng buộc cấm (số dư Token, "Quét vé" ở sidebar, nút Chia sẻ ở header, tag loại Sự kiện) — EXPERIENCE chặn cả bốn, nhưng DESIGN không đánh dấu gì; `ALREADY` màu hổ phách được viết như quy tắc chính, mà muốn làm được thì phải sửa `scan-view.ts`, unit test và điều kiện e2e, đồng thời trái FR-27 của PRD; và một số token component ở chế độ tối ra chanh trên chanh (1:1). Rubric kết luận: sửa xong 5 finding high thì có thể Finalize.

Reviewer accessibility (WCAG 2.2 AA, tính lại mọi tỉ lệ từ hex) dời vạch Finalize lên. Bảng token lõi vẫn vững — chữ thân, muted, ô-liu, badge, pastel và khối mực đạt AA ở cả hai chế độ, mọi số spine tự ghi đều đúng — nhưng lỗi nằm ở những cặp spine không kiểm, chỗ các bề mặt ghép với nhau. Finding chanh-trên-chanh của rubric hóa ra nặng hơn: trên `purchase-bar` tối, vòng focus `focus-dark` so với nền `brand-dark` là **1.00:1**, nên người dùng bàn phím không thấy focus trên "Mua" và "Gửi Đơn" — lối duy nhất để mua (gộp với finding của rubric thành một mục critical). Bốn high mới: chữ cuống vé trên ảnh duotone `.55` chỉ còn 1.58–3.41:1 ngay ở màn cao trào Thành công `shown`; ba màu Soát vé gần như trùng nhau với người mù màu đỏ-lục (1.03–1.23) trong khi Flow 3 dựa vào "liếc màu"; `ink-block` không có khối biến CSS có phạm vi, nên control shadcn trong khối mực thừa hưởng `--muted-foreground` và `--ring` khoảng 2.85:1 (spine còn tự ghi `muted` cho landing-hero và landing-stat); mục chọn của segmented control 7 · 30 · 90 ngày chỉ 1.21:1. Hầu hết các fix là token và biến CSS có phạm vi, nằm gọn trong lượt chỉ-giao-diện. Hai chỗ phải chốt cùng nhau: màu Soát vé (Q1 — rubric đòi giữ đỏ theo FR-27, accessibility đòi kênh liếc chính là độ sáng và hoa văn) và Q9 (rubric đòi giữ chuyển động Landing đã chốt, accessibility đòi bỏ hoặc cho dừng `product-demo` tự chuyển tab). Vạch mới: 1 critical và 8 high phải sửa trước khi builder bắt đầu. Tổng sau khi gộp trùng giữa hai reviewer: 1 critical · 8 high · 31 medium · 32 low.

## Category verdicts

- Flow coverage — adequate
- Token completeness — adequate
- Component coverage — adequate
- State coverage — adequate
- Visual reference coverage — adequate
- Bloat & overspecification — adequate
- Inheritance discipline — thin
- Shape fit — strong
- Ràng buộc chỉ-giao-diện (kiểm tra bổ sung) — thin

## Findings by severity

### Critical (1)

**[Accessibility + Token completeness]** — Chế độ tối: chanh trên chanh trên khối `brand-dark` — vòng focus, tổng tiền và stepper còn 1:1 (§ DESIGN › frontmatter `focus-ring`, `purchase-bar` L201, `wizard-stepper` L202, `quantity-stepper` L217, `dashboard-sidebar` L223; § Elevation & Depth "Vòng focus"; EXPERIENCE › Accessibility Floor, A3/N3; SC 2.4.7, 1.4.11)

Cả hai reviewer cùng chỉ ra một gốc: ở chế độ tối `purchase-bar` đảo thành khối `brand-dark` #D2FF3F, và mọi khóa không có biến thể tối riêng rơi đúng vào màu đó. Accessibility xếp critical, rubric xếp high; lấy mức cao hơn.

- **Vòng focus (accessibility):** `--ring` = `focus-dark` cũng là #D2FF3F, nên vòng focus so với nền là **1.00:1** (so với `button-ink` tối khoảng 1.1:1). Người dùng bàn phím ở chế độ tối không thấy focus trên "Mua" và "Gửi Đơn"/"Đăng ký", lối duy nhất để mua. DESIGN `focus-ring` chỉ có `color` và `on-ink`; `on-brand` mới có ở EXPERIENCE dưới dạng giả định (A3/N3), nên builder đọc DESIGN sẽ dựng ra 1:1.
- **Token component (rubric):** theo quy tắc tự thay `-dark` (L167, L416), `purchase-bar.total-color` ra 1:1 (tổng tiền biến mất), `wizard-stepper.current-foreground` 1:1 trên `brand-dark`, `quantity-stepper.increment-foreground` khoảng 1.05:1, `dashboard-sidebar.count` trùng nền `surface-dark` nên pill biến mất. Prose có ghi "tổng mực", "số mực", nhưng code bám theo frontmatter.

Fix: Sửa trong cùng một lượt token:

- Thêm `colors.focus-on-brand: '#111209'` (dùng chung hai chế độ; 14.39 trên `brand`, 16.26 trên `brand-dark`, 17.10 so với `button-ink` tối) và `focus-ring.on-brand: '{colors.focus-on-brand}'`.
- Gắn bằng biến CSS có phạm vi, không để builder tự chọn từng chỗ: `[data-surface="brand"] { --ring: var(--focus-on-brand) }`. `purchase-bar` đặt `data-surface="ink"` ở chế độ sáng, `"brand"` ở chế độ tối; `landing-cta` và `ticket-ready-bar` luôn là `"brand"`.
- Thêm `total-color-dark: '{colors.on-brand}'`, `current-foreground-dark: '{colors.on-brand}'`, `increment-foreground-dark: '{colors.page-dark}'` và `count-dark` (kèm viền `{colors.ink-border}`).
- Thêm vào bảng "Tương phản đã kiểm" dòng `focus-dark` trên `brand-dark` = 1.00, đánh dấu **Cấm**.

### High (8)

**[Ràng buộc chỉ-giao-diện]** — DESIGN ra lệnh dựng nút "Quét vé" ở sidebar và số dư Token ở topbar (§ DESIGN › Components › Dashboard BTC, L519, L525)

Hệ quả 4 và danh sách cấm chặn cả hai. Chỉ có EXPERIENCE (Q2, Q3) nói "không"; DESIGN không có dấu gì.

- `dashboard-sidebar`: "Dưới nav: `button-ink` 'Quét vé' toàn chiều rộng". `NAV_SECTIONS` chỉ đặt `scan` ở `placements: ['tab']`.
- `dashboard-topbar`: "Phải: số dư Token muted". Cần fetch mới, và giao diện Token đã gỡ 01/12.

Fix: Xóa khỏi DESIGN, hoặc ghi ngay tại chỗ "KHÔNG DỰNG — Q2/Q3".

**[Ràng buộc chỉ-giao-diện]** — DESIGN ra lệnh thêm tag loại Sự kiện và nút Chia sẻ ở header Người mua (§ DESIGN L468, L471)

Hai thứ này cũng bị ràng buộc chặn:

- `event-hero`: "Tag loại Sự kiện trên ảnh". Cần trường mới trong contracts và DB (Q4).
- `site-header`: "nút icon … (Chia sẻ, đổi giao diện)". Thêm hành động mới vào header (N6).

Fix: Như trên: xóa khỏi DESIGN, hoặc ghi ngay tại chỗ "KHÔNG DỰNG — Q4/N6".

**[Ràng buộc chỉ-giao-diện]** — `ALREADY` hổ phách được viết làm quy tắc chính: phải sửa logic, unit test và điều kiện e2e (§ EXPERIENCE § Check-in tại cổng L316, L320, Flow 3 Delta; DESIGN Colors, Components L507–510, Do's and Don'ts)

Câu dự phòng "nếu Q1 không được duyệt" chỉ là một dòng đuôi (L320). Hổ phách còn trái PRD FR-27 và FR-28 ("Vé đã check-in: báo đỏ"). Muốn làm hổ phách thì phải:

- đổi `ScanTone` trong `lib/checkin/scan-view.ts` (hiện `ALREADY` là `'danger'`)
- sửa `test/scan-view.test.ts`
- đổi **điều kiện e2e** `e2e/checkin-scan.spec.ts:376` (`toHaveAttribute('data-tone', 'danger')`, test tên "đỏ: 'Đã check-in…'"). Việc này bị cấm nguyên văn.

↔ Liên quan finding high của accessibility về ba màu Soát vé: dù chốt đỏ hay hổ phách, kênh liếc chính vẫn phải là độ sáng và hoa văn.

Fix: Đưa đỏ (kiểu `scan-result-invalid`) thành mặc định đã chốt trong bảng. Chuyển hổ phách (cả icon riêng, nếu cần thêm trường vào `ScanView`) sang Q1 như một yêu cầu đổi PRD.

**[Ràng buộc chỉ-giao-diện]** — EXPERIENCE ra lệnh gỡ chuyển động Landing đã chốt 14/12 khi Q9 còn mở (§ EXPERIENCE L214, L218, L285; DESIGN L576)

Chính Q9 ghi đó là hành vi EXP-cũ đã chốt ngày 14/12. Như vậy spine đang yêu cầu đổi "hành vi đã chốt" khi câu hỏi còn mở:

- `landing-marquee`: "bỏ bản lặp và chạy vòng". Bản chốt là chạy vòng, rê chuột thì dừng.
- Hiện dần khi cuộn: "**Gỡ**".
- Interaction Primitives thêm hai thứ này vào danh sách Cấm.

↔ Reviewer accessibility kéo Q9 theo chiều ngược lại (`product-demo` tự chuyển tab, SC 2.2.2) — chốt Q9 phải xét cả hai.

Fix: Đổi hai dòng này thành "chờ Q9 — giữ như code".

**[Accessibility]** — Chữ cuống vé nằm trên ảnh duotone `opacity .55` không đạt tương phản (§ DESIGN › Components › Thanh toán & Vé › ticket-card ("Cuống: … ảnh duotone nền `opacity .55`"); SC 1.4.3)

Vùng sáng (chanh) của ảnh, phủ 55% lên mực, ra khoảng `#758D21`. Trên nền đó, nhãn caption viết hoa `ink-muted` chỉ còn **1.58:1**, eyebrow chanh 12px **2.87:1**, giá trị meta `ink-foreground` (body-sm) **3.41:1**; ở chế độ tối là 3.33:1. Ảnh thật nào có mảng sáng cũng sẽ rơi vào vùng này. Màn bị ảnh hưởng là màn cao trào Thành công `shown` (Mã QR vé chỉ hiện một lần), nơi mọi Người mua đọc tên, Hạng vé, "Vé k/N" và giờ, nhiều khi ngoài trời.

Fix: Ảnh dưới chữ để `opacity ≤ .15`. Khi đó ở vùng sáng nhất: `ink-muted` 5.55, `ink-foreground` 12.0, chanh 10.1. Cách khác: chỉ cho ảnh vào một dải không có chữ, phủ gradient `ink` 0→100% trước vùng chữ. Thêm dòng "chữ trên ảnh trong khối mực" vào bảng kiểm.

**[Accessibility]** — Ba màu Soát vé sập vào nhau với người mù màu, trong khi luồng quét dựa vào "liếc màu" (§ DESIGN › Colors "Soát vé", § Components › scan-result-*; EXPERIENCE › Check-in tại cổng, Flow 3 Delta, Accessibility Floor "Soát vé không chỉ dựa vào màu"; SC 1.4.1, 1.4.11)

Mô phỏng Machado (mức 1.0): người mù màu lục thấy `scan-valid` là #C5BA8F và `scan-invalid` là #B2A87E, chênh độ chói **1.23:1**, tức cùng một màu kaki. Người mù màu đỏ thấy `scan-valid` và `scan-used` chênh **1.03:1**. Kể cả với mắt thường, độ chói ba nền chỉ cách nhau 1.13–1.68. Flow 3 bước 6 viết "Lan chỉ liếc: xanh cho vào, màu khác dừng lại", và khoảng 6–8% CTV nam sẽ không làm được như vậy. Icon, tiêu đề và âm thanh giúp spine đạt 1.4.1 trên giấy, nhưng ý đồ "đọc từ xa" thì không còn.

↔ Liên quan hai finding của rubric: `ALREADY` hổ phách (Ràng buộc chỉ-giao-diện, high) và câu cao trào Flow 3 (Flow coverage, medium). Chốt Q1 phải xét cả ba.

Fix: Mã hóa "cho vào" và "dừng lại" bằng **độ sáng và hoa văn** chứ không chỉ bằng màu. `scan-result-valid` giữ nền sáng trơn. `scan-result-used` và `scan-result-invalid` thêm sọc chéo 45° (`{colors.scan-foreground}` alpha 14%, bước 24px) phủ toàn màn, hoặc đổi sang nền `ink` có dải màu trạng thái dày 24px ở mép trên và dưới, tiêu đề tô màu trạng thái (`scan-used` trên mực 11.57, `scan-invalid` 6.89). Icon tăng lên 128px. Ghi rõ trong spine: "kênh liếc chính là sáng/sọc + hình icon; màu là kênh phụ".

**[Accessibility]** — Khối mực không có cơ chế đổi biến CSS, và spine tự ghi sai token trên mực (§ DESIGN › Components › Landing › landing-hero, landing-stat; § Dùng chung › ink-block; EXPERIENCE › Component Patterns › focus-ring; SC 1.4.3, 1.4.11)

shadcn mặc định dùng `--muted-foreground` = `muted` #5C5E52, trên mực chỉ **2.85:1**. `--ring` ô-liu trên mực là **2.86:1**. `text-link` ô-liu trên mực cũng 2.86:1. Spine lại ghi đúng những cặp sai này: `landing-hero` "Đoạn dẫn 18/1.6 **muted**" và `landing-stat` "mô tả body-sm **muted**" đều nằm trong `ink-block` (mock dùng `--blkMu`, tức `ink-muted`, nhưng spine thắng mock). Các control shadcn đặt trong khối mực ("Chia sẻ", "Tra tay", nút trong `toast`, avatar topbar) sẽ thừa hưởng biến của `:root`. Màn quét có giải pháp riêng (`data-theme="dark"` cục bộ), các khối mực còn lại thì chưa có.

Fix: Sửa hai dòng trên thành `{colors.ink-muted}`. Thêm vào `ink-block` một khối biến có phạm vi: `[data-surface="ink"] { --foreground: var(--ink-foreground); --muted-foreground: var(--ink-muted); --border: var(--ink-border); --ring: var(--focus-on-ink); --brand-text: var(--ink-accent) }`. Mọi component trong § "Khối mực" (hero, `purchase-bar` sáng, cuống vé, `payment-summary`, topbar, `stat-card-revenue`, `toast` sáng, `tooltip`, `bottom-tab-bar`, `reassurance-line`, `landing-*`) đều mang thuộc tính này.

**[Accessibility]** — Segmented control "7 · 30 · 90 ngày" không cho thấy mục đang chọn (§ DESIGN › frontmatter `segmented-control`, § Dùng chung › segmented-control; EXPERIENCE › Component Patterns › segmented-control; SC 1.4.11, 1.4.1, 2.5.8)

Mục chọn là `surface` trên track `sunken`, chỉ **1.21:1** (tối: `surface-dark` trên `sunken-dark` **1.11:1**). Chỉ báo không-màu còn lại là "chữ đậm", mà `caption-strong` vốn đã 600, lên 700 ở 12px gần như không thấy. Control này đổi khoảng thời gian cho cả trang (KPI, biểu đồ, bán chạy, Đơn gần đây), nên đọc nhầm khoảng là đọc nhầm doanh thu. Segmented control cũng chưa có token chiều cao.

Fix: Mục chọn ở chế độ sáng nền `{colors.ink}` chữ `{colors.ink-foreground}` (17.10), ở chế độ tối nền `{colors.brand-dark}` chữ `{colors.on-brand}`. Nếu muốn giữ nền surface thì thêm viền 1.5px `{colors.text}` cộng icon tích 12px. Thêm `segmented-control.height: 36px`, mỗi mục tối thiểu 44px ngang. Áp cùng quy tắc cho `product-demo`, vì nó cũng dùng `segmented-control`.

### Medium (31)

**[Flow coverage]** — Cao trào Flow 3 đi trước Q1: "màu khác dừng lại" thay cho "đỏ thì dừng lại" (§ EXPERIENCE › Key Flows › Flow 3, bước 6 và Delta giao diện, L380–383)

Câu cao trào bị viết lại thành "xanh cho vào, màu khác dừng lại", và phần Delta coi "Đã check-in" hổ phách là mặc định. PRD UJ-3 ghi "xanh thì cho vào, đỏ thì dừng lại"; FR-27 và FR-28 ghi "Vé đã check-in: báo đỏ". Câu chữ của Flow 3 đang đi trước Q1 khi Q1 chưa được duyệt.

Fix: Giữ câu cao trào theo PRD và chuyển nhánh hổ phách thành "nếu Q1 được duyệt" (gốc vấn đề ở mục Ràng buộc chỉ-giao-diện).

**[Flow coverage]** — Tổng quan BTC và Đơn hàng BTC không có Key Flow (J1, J2) (§ EXPERIENCE › Key Flows L369; Open items J1, J2)

Đây là quyết định 3 của spec 01/12 và là hai bề mặt dày dữ liệu nhất trong lượt này, lại chưa có mock, nên story-dev chỉ có bảng component để dựng.

Fix: Xin người dùng kể J1/J2 trước khi chia story. Nếu không kể được, ghi rõ rằng với lượt chỉ-giao-diện thì IA, State Patterns và `stat-card`/`data-table` là hợp đồng duy nhất.

**[Flow coverage]** — Flow 2 bước 2 vẫn tả luồng Tingee cũ (Client ID, Secret Token, URL IPN) (§ EXPERIENCE › Flow 2, L358)

Biết là sai mà vẫn để: code từ PR #134 là liên kết ngân hàng qua cửa sổ ngân hàng (Q11). Phần Delta giao diện của Flow 2 cũng bỏ qua màn Tài khoản nhận tiền.

Fix: Viết lại bước 2 theo code, hoặc ghi ngay tại bước: "dựng theo code hiện có, không theo câu này".

**[Token completeness]** — Cỡ chữ trong prose nằm ngoài thang token (§ DESIGN L481, L518, L530, L554, L562, L564, L565)

Code sẽ thành giá trị tùy ý kiểu `text-[13px]`:

- breadcrumb 13px (L518)
- đoạn dẫn landing 18/1.6 (L554)
- đơn vị `display-light` 24px và 28px (L530, L564)
- số landing-steps "Bricolage 300 64px" (L562)
- số stepper "16px 600" (L481)
- `button-ink` "cao 60px" ở `landing-cta` (L565), lệch với `control-height-lg` 56px

Fix: Thêm token (`breadcrumb`, `lead`, `figure-unit`, `step-number`), hoặc gán về token có sẵn (`caption`, `body-sm`, `{spacing.control-height-lg}`).

**[Token completeness]** — `scanner-screen.background` ra `ink-dark` chứ không phải `ink`; câu "trùng giá trị" sai (§ DESIGN L209, L505)

`scanner-screen.background: '{colors.ink}'` cộng với `data-theme="dark"` cục bộ và quy tắc tự thay `-dark` sẽ ra `ink-dark` #15170F, không phải #111209. Câu "token tối trùng giá trị với token mực" cũng sai: `surface-dark` #15170F ≠ `ink` #111209, và `brand-dark` #D2FF3F ≠ `ink-accent` #C6F135.

Fix: Chốt một giá trị (ví dụ ghi rõ `background-dark: '{colors.ink}'`) và bỏ câu "trùng giá trị".

**[Component coverage]** — Trạng thái `RECENT` không có component hay token nào trong DESIGN (§ EXPERIENCE › Check-in tại cổng; N2)

"Bạn vừa check-in Vé này" là trạng thái có thật trong code (`tone: 'neutral'` ở `lib/checkin/scan-view.ts`), nhưng DESIGN không có gì cho nó. EXPERIENCE tự chế lớp phủ `{colors.ink-foreground}` dưới dạng `[ASSUMPTION]`.

↔ Khi thêm, xét luôn đề xuất nền `RECENT` của reviewer accessibility (finding low "Nháy toàn màn khi quét").

Fix: Thêm `scan-result-recent` vào frontmatter và § Soát vé.

**[Component coverage + Accessibility]** — Hàng công cụ danh sách Đơn thiếu spec hình: `filter-chip`, `pagination` và ô trang hiện tại (§ DESIGN L460 (data-table); EXPERIENCE `data-table` L154, mục 3; N10; SC 1.4.11, 1.3.1)

Rubric (medium): EXPERIENCE đã có hành vi đầy đủ — chip trạng thái kèm số và dấu tích, ô chọn "Mỗi trang", phân trang 7 ô và "Trang 2/7" — nhưng DESIGN chỉ có đúng một dòng "`pagination` dùng `button-secondary` sm" và không có component chip nào. Accessibility (low): vì mọi ô số đều là `button-secondary` sm, trang hiện tại chỉ có `aria-current`, không có kiểu hình. Lấy mức medium.

Fix: Thêm `filter-chip` và `pagination` vào cả frontmatter lẫn prose của DESIGN. Ô trang hiện tại nền `{colors.ink}` chữ `{colors.ink-foreground}` (tối: `brand-dark` chữ `on-brand`). Kích thước `filter-chip` lấy theo finding "Nhiều control chưa có token vùng chạm" (32px, `radius: full`).

**[Component coverage]** — Component nêu ở EXPERIENCE/IA nhưng không có spec hình (§ EXPERIENCE L170, L206; IA)

Các component sau không có dòng nào trong DESIGN:

- `member-accounts`, `member-account-form`, `event-members`
- nút chọn (radio) của Checkout
- menu tài khoản, nút đổi giao diện
- Sheet chi tiết Đơn

Fix: Mỗi component thêm một dòng, hoặc ghi rõ "chỉ restyle qua token, không có spec riêng".

**[State coverage]** — Trang Đơn thiếu cách thể hiện cho "Đang kiểm tra" và "Đã hủy" (§ EXPERIENCE IA L89; State Patterns)

IA có dòng "Trang Đơn · Hết hạn, Đang kiểm tra, Đã hủy, Đã kết thúc", nhưng State Patterns chỉ có cách thể hiện mới cho Hết hạn và Đã kết thúc. Story-dev không biết dùng `ink-block` hay `status-banner`, tone nào, icon nào. Còn thiếu:

- "Đang kiểm tra" (FR-21, lệch tiền)
- "Đã hủy" (Đơn bị hủy, Sự kiện hủy, Đã hoàn tay)

Fix: Thêm hai dòng vào bảng "Trang Sự kiện, Checkout, Trang Đơn".

**[State coverage]** — Khoảng 10 bề mặt chưa có mock và không có chỉ dẫn bố cục (§ EXPERIENCE IA L91–104; DESIGN › Layout & Spacing)

DESIGN › Layout & Spacing chỉ phủ Người mua, khung Dashboard, Landing và Soát vé. Các bề mặt chỉ có danh sách component:

- Đăng nhập, Quên mật khẩu (OTP), Đăng ký, Đồng ý dữ liệu, Nhận quyền Owner
- wizard Tạo và Thiết lập Sự kiện
- Thành viên, Tài khoản nhận tiền, Cần xử lý
- Quét vé (chọn Sự kiện), Quản trị Tingee

Fix: Thêm vào DESIGN › Layout một mục "Trang form và trang công cụ tiết chế": khung, độ rộng tối đa, vị trí page-heading, card.

**[Visual reference coverage]** — Chỉ có một bộ mock; 18/27 dòng IA chưa có mock, gồm toàn bộ phần chịu lực (§ EXPERIENCE IA cột Mock; L475)

Các bề mặt chịu lực chưa có mock nào. Ngoài ra mock 3a–3c, một phần mock 1, 2c và 4a vẽ tính năng đã gỡ (danh sách xung đột dài 18 mục).

- Checkout
- Trang Đơn (Chờ thanh toán; Thành công `shown` và `email`, tức cao trào Flow 1)
- Màn quét và bốn lớp phủ
- Tổng quan BTC, Đơn hàng BTC

Fix: Trước khi nâng lên `mockups/`, dựng key-screen cho Trang Đơn (chờ, `shown`, `email`), Checkout, Màn quét cùng các lớp phủ, Tổng quan BTC và Đơn hàng BTC.

**[Bloat & overspecification]** — EXPERIENCE chép hành vi code đang chạy bằng giọng mệnh lệnh, không gắn nhãn (§ EXPERIENCE `segmented-control` L153, `data-table` L154, Form Checkout L170, `stat-card` L200)

Nhiều dòng không gắn nhãn "Kế thừa" hay "Delta". Với ràng buộc chỉ-giao-diện, story-dev có thể hiểu các câu này là tiêu chí nghiệm thu cần làm, hoặc cần "sửa cho khớp". Các chi tiết bị chép lại:

- tham số URL `?trangThai=&suKien=…`, `history.replaceState`
- chu kỳ tải lại 30 và 60 giây
- `Idempotency-Key`
- `localStorage` `tickee:order-access` (20 Đơn)

Fix: Gắn nhãn từng quy tắc "[code hiện có — chỉ giữ]" hoặc "[delta giao diện]", hoặc gom phần chép lại vào một phụ lục "Hành vi đang chạy (tham chiếu, không sửa)".

**[Inheritance discipline]** — Spine không tuyên bố thắng PRD dù PRD đã cũ so với hành vi 01/12 (§ EXPERIENCE § Ràng buộc kế thừa; L26; Q8)

Spine chỉ tuyên bố thắng EXP-cũ. Người đọc đối chiếu PRD (`sources[0]`) sẽ gặp mâu thuẫn ở khắp nơi:

- Glossary: "Người mua — Tài khoản Tickee đặt Đơn"
- FR-3 Đăng nhập khi mua; FR-22 Vé của tôi; FR-25 Social Ticket Card; FR-37 Closed Beta
- UJ-1 bước 2 và đoạn kết; UJ-2 bước 2

Fix: Thêm một dòng "spec 01/12 và code thắng PRD ở FR-3, FR-22, FR-25, FR-37, UJ-1 bước 2 và đoạn kết, glossary Người mua / Vé của tôi / Closed Beta", rồi mở correct-course cho PRD.

**[Inheritance discipline]** — DESIGN và EXPERIENCE mâu thuẫn về vị trí nút trong `payment-summary` (§ DESIGN L492; EXPERIENCE L176; Q5)

DESIGN đặt `button-primary` sang Tingee bên trong khối mực. EXPERIENCE giữ thứ tự EXP-cũ, nút nằm dưới `recipient-trust-block`, nhưng Q5 lại vẫn ghi là "câu hỏi mở".

Fix: Chốt Q5, rồi sửa DESIGN cho khớp.

**[Ràng buộc chỉ-giao-diện]** — theme-color riêng cho Màn quét cần thêm logic phía client (§ EXPERIENCE L418; DESIGN L310)

Responsive & Platform ghi "`theme-color` … Màn quét theo `{colors.ink}`" (A4). Hiện `lib/theme.ts` đặt meta bằng JS theo theme đã chọn. Muốn có màu riêng cho Màn quét thì phải thêm hook hoặc effect, hoặc khai metadata riêng cho route, tức là chạm vùng cấm.

Fix: Chỉ đổi giá trị `THEME_CONFIG.themeColors`; chuyển phần theme-color của Màn quét sang câu hỏi mở.

**[Ràng buộc chỉ-giao-diện]** — Bốn thuật ngữ của ràng buộc còn mơ hồ (§ EXPERIENCE § Ràng buộc triển khai)

Story-dev có thể tự biện minh ở bốn chỗ:

- "route": là cấu trúc URL, hay mọi tệp trong `app/`? Muốn đặt `data-theme` thì bắt buộc phải sửa layout `(checkin)`.
- Unit test: không có quy tắc, chỉ có quy tắc cho e2e, trong khi Q1 đã ngầm cho sửa unit test.
- Tệp `lib/` thuần hiển thị hoặc cấu hình (`scan-view.ts`, `theme.ts`) có tính là "component thuần hiển thị" không?
- "Hành vi đã chốt" có gồm chuyển động không?

Fix: Thêm định nghĩa:

- route = đường dẫn, redirect, guard
- được sửa: JSX và `className` trong `app/**` và `components/**`, `globals.css`, `app/icon.svg`, giá trị `THEME_CONFIG`
- unit test theo cùng quy tắc với e2e
- chuyển động có trong EXP-cũ là hành vi

**[Accessibility]** — Mục đang chọn ở sidebar dựa vào nền chanh 1.31:1 trên trắng (§ DESIGN › Dashboard › dashboard-sidebar; SC 1.4.11)

Ngoài nền đó chỉ còn chữ 500→700 và `aria-current`; người nhìn kém hoặc mù màu khó tìm "đang ở trang nào".

Fix: Mục chọn thêm viền trong 1.5px `{colors.text}` hoặc vạch mực 3px ở mép trái pill, icon đổi sang ô tròn mực glyph chanh. Chế độ tối giữ nguyên (chanh trên `surface-dark` 15.6).

**[Accessibility]** — Biểu đồ: chuỗi so sánh không phân biệt được, cột tối không có mép (§ DESIGN › frontmatter `chart-bar-muted*`, § Dashboard › revenue-chart ("Chế độ tối: cột không cần mép", "so sánh dùng `chart-bar-muted` có mép"); SC 1.4.11, 1.4.1)

`chart-bar` so với `chart-bar-muted` chỉ **1.08:1**, và `chart-bar-muted` so với `surface` 1.21. Ở chế độ tối, spine ghi "cột không cần mép", trong khi `chart-bar-muted-dark` trên `surface-dark` chỉ **1.89:1**. Tooltip tối (#2B2E22) trên `surface-dark` 1.31, không có viền.

Fix: Chuỗi so sánh vẽ bằng cột **rỗng** viền 2px `{colors.chart-axis}` hoặc gạch chéo 45°, kèm chú giải bằng chữ. Đổi `chart-bar-muted-dark` → `#6E8226` (4.21 trên `surface-dark`, 3.71 so với `chart-bar-dark`). Tooltip tối thêm viền 1px `{colors.input-border-dark}` (3.45).

**[Accessibility]** — Biểu đồ không dùng được bằng bàn phím với người nhìn được (§ EXPERIENCE › Dashboard › revenue-chart ("Kế thừa nguyên hành vi 14/12"); SC 2.1.1, 1.4.13)

Code hiện có đặt vùng vẽ `aria-hidden` và chỉ phản hồi con trỏ hay chạm; bảng dữ liệu `sr-only` thì người nhìn được lại không thấy. Người chỉ dùng bàn phím không đọc được doanh thu từng ngày.

Fix: Vùng vẽ nhận một tab stop (`role="group"`, `aria-label`), dùng ←/→ để chuyển cột đang trỏ, tooltip hiện theo focus và Esc đóng được. Nếu không thì thêm nút `button-secondary` sm "Xem dạng bảng" để hiện bảng thật.

**[Accessibility]** — Lớp phủ kết quả quét: ngữ nghĩa cho trình đọc màn hình và màu focus chưa định nghĩa (§ DESIGN › Soát vé › scan-result-overlay; EXPERIENCE › Soát vé, Check-in tại cổng; SC 4.1.2, 4.1.3, 2.4.7, 1.4.11)

Code hiện có dùng `role="alert"`, đồng thời `autoFocus` nút "Chạm để quét tiếp". Khi focus đổi, VoiceOver và TalkBack thường đọc nút và nuốt mất lời báo ("Đã check-in lúc 07:42 · bởi Hùng"). Lớp phủ không có `aria-modal`, nên nội dung phía sau vẫn đọc được. Màn quét đặt `data-theme="dark"` nên `--ring` = chanh, mà chanh trên `scan-used` chỉ **1.24:1**, trên `scan-invalid` **2.09:1**.

Fix: `ALREADY` và `INVALID` dùng `role="alertdialog"` `aria-modal="true"`, `aria-labelledby` trỏ tới tiêu đề, `aria-describedby` trỏ tới dòng chi tiết, rồi mới focus nút. `OK` và `RECENT` giữ `role="alert"` và không lấy focus. Thêm token `focus-on-scan: '{colors.scan-foreground}'` (6.89–11.57) cho mọi control nằm trên lớp phủ màu.

**[Accessibility]** — Thông tin của lượt quét `OK` và `RECENT` chỉ hiện 1,5 giây rồi mất (§ EXPERIENCE › Check-in tại cổng, bảng kết quả ("tự đóng 1.500ms"); SC 2.2.1)

Tên, "Vé k/N" và Hạng vé chỉ có trên lớp phủ. EXP-cũ viết "không chứa thông tin chỉ có ở đó", nhưng điều đó sai: số check-in vẫn còn, còn tên và Hạng vé thì mất. CTV đọc chậm hay nhìn kém không có cách xem lại.

Fix: Thêm dòng cố định "Vừa quét: {tên} · Vé k/N · {Hạng vé} · HH:MM" ở nửa dưới Màn quét. Dòng này chỉ hiển thị dữ liệu đã có trong state, nằm trong phạm vi lớp giao diện, và không đặt `aria-live` vì lớp phủ đã đọc rồi.

**[Accessibility]** — `product-demo` tự chuyển tab mỗi 6 giây mà không có nút tạm dừng (§ EXPERIENCE › Landing › product-demo, Interaction Primitives › Cấm; Q9; SC 2.2.2)

Dừng khi hover hay focus không dùng được trên cảm ứng, và cũng không phải cơ chế bền vững. Nội dung tabpanel đổi ngay lúc người dùng trình đọc màn hình đang đọc. Hành vi này mâu thuẫn với danh sách Cấm ("carousel tự chạy", "animation lặp"). Code hiện có không có nút dừng (`DEMO_AUTOPLAY_MS = 6000`).

↔ Kéo Q9 theo chiều ngược với finding high của rubric (Ràng buộc chỉ-giao-diện: không gỡ chuyển động Landing đã chốt khi Q9 còn mở). Chốt Q9 phải xét cả hai.

Fix: Bỏ tự chuyển (khuyến nghị, và khớp với "không animation lặp"). Nếu giữ: thêm nút "Tạm dừng"/"Tiếp tục" ≥ 32px, nằm **trước** tablist trong thứ tự focus; không bao giờ tự chuyển khi focus đang ở trong tablist hoặc panel.

**[Accessibility]** — Không reflow ở 320px hay 400%, và gãy khi giãn khoảng chữ (§ DESIGN › frontmatter `typography`, `spacing.purchase-bar`, `components.tag`/`status-badge`/`button-*`; § Typography "Vai trò"; EXPERIENCE › Responsive & Platform; SC 1.4.10, 1.4.12, 1.4.4)

- `purchase-bar` ở 320px có khoảng 268px dùng được, nhưng tổng `total` 28px "1.500.000đ" (~168px) cộng nút cao 52px (~140px) đã vượt.
- `display-stat` 112px, "1.200+" ≈ 400px, mà spine chỉ thu `display` về `display-sm` (giả định) và không nói rõ `display-stat`.
- `display-sm` 44px với tên tiếng Anh dài (≈ 23px/ký tự) tràn khoảng 260px của hero.
- Nhiều token khóa `height` cố định: `purchase-bar` 80, `tag` 26, `status-badge` 24, nút 48/38/52; mock còn đặt `white-space: nowrap`. Khi ép line-height 1.5 và letter-spacing .12em (1.4.12), chữ bị cắt hoặc tràn: riêng `purchase-bar` cần khoảng 88px.

Fix:

- Đổi mọi `height` của component thành `min-height`; bỏ `nowrap` ở badge, tag và nút.
- `purchase-bar` dưới 360px xếp hai hàng (tổng ở trên, nút rộng hết).
- `total` = `clamp(20px, 7vw, 28px)`.
- `display-stat` dưới `md` → 56px, ghi rõ "mọi token `display*` dưới `md` ≤ 44px".
- Tiêu đề tên Sự kiện thêm `overflow-wrap: anywhere`.
- Token cỡ chữ ghi bằng rem.

**[Accessibility]** — Dấu tiếng Việt va nhau vì line-height 1.0 và tracking âm (§ DESIGN › Typography › Quy tắc "Dấu tiếng Việt", frontmatter `display*`, `wordmark`, `stamp`; SC 1.4.8 (tham khảo), 1.4.12)

Tiêu đề hero luôn có ít nhất hai dòng (phần mảnh bắt buộc xuống dòng). Ở `display-*` line-height 1.0, dấu chồng của dòng dưới (Ẩ, Ở, Ữ, Ặ) đè lên dấu nặng hoặc phần chân chữ của dòng trên (ạ, ộ, ụ, g, y). Tracking −0.045em (display-sm/xs) và −0.06em (display-stat) làm dấu móc và ngã dính sang chữ bên cạnh. Mock còn đặt `overflow:hidden` ở `.ticket`, `.duo` và `.ld-hero`, đều là tổ tiên của tiêu đề, nên quy tắc "không `overflow: hidden` khung tiêu đề" chưa đủ.

Fix: Line-height `display-xl`/`display` ≥ 1.05, `display-sm`/`display-xs` ≥ 1.1. Letter-spacing ≥ −0.03em cho `display-sm`/`display-xs` (tên Sự kiện do BTC nhập), giữ −0.04em trở xuống chỉ cho số. Tổ tiên có `overflow:hidden` phải chừa padding-top ≥ 0.3em. Thêm chuỗi kiểm thử "Ổ Ẩ Ỗ Ữ Ặ Ự / ạ ộ ụ ỵ" xếp hai dòng vào `/ui-kit`.

**[Accessibility]** — Vòng focus bị cắt trong vùng cuộn và vùng `overflow:hidden` (§ DESIGN › § Elevation & Depth "Vòng focus"; EXPERIENCE › data-table "một hàng cuộn ngang"; SC 2.4.7, 2.4.11)

Vòng 3px lệch 3px vẽ ra ngoài phần tử 6px. Hàng chip lọc cuộn ngang dưới `md` (`overflow-x:auto` kéo theo `overflow-y` cũng bị cắt), bảng cuộn ngang, sidebar cuộn dọc, và các khối bo góc dùng `overflow:hidden` đều cắt mất vòng ở các mép.

Fix: Thêm `focus-ring.inset: { offset: -3px }` cho control nằm sát mép vùng cuộn, hoặc cho container cuộn `padding: 6px` cộng `scroll-padding` tương ứng. Ghi quy tắc: "không đặt control focus được trong vùng `overflow:hidden` mà không chừa ≥ 6px".

**[Accessibility]** — Thanh dính và toast có thể che phần tử đang focus (§ EXPERIENCE › Accessibility Floor "Vòng focus … Không bị thanh dính che"; DESIGN › Layout "Cơ chế chừa đáy"; SC 2.4.11)

- Công thức spine `scroll-padding-bottom` = `purchase-bar` + `block-inset-mobile` + safe-area = 90px: nhỏ hơn code (`--purchase-bar-clearance` = bar + 20px) và chưa cộng 6px của vòng focus.
- Spine không có `scroll-padding-top` cho `dashboard-topbar` (nếu dính) và `offline-banner` (dính).
- Toast Sonner ở đáy màn mobile đè lên `purchase-bar` ("Mua", "Gửi Đơn") trong 4 giây.

Fix:

- Clearance = `{spacing.purchase-bar}` + `{spacing.block-inset-mobile}` + 16px + safe-area, tức giữ +20 như code.
- `scroll-padding-top: {spacing.topbar-height}` khi topbar dính.
- Trên trang có `purchase-bar` dưới `lg`, toast đặt `top-center`.

**[Accessibility]** — Toast mang thông tin quyết định rồi chuyển trang ngay (§ EXPERIENCE › Người mua › Form Checkout mục 4; Flow 1 nhánh lỗi; `toast` "thời gian giữ như code"; SC 2.2.1, 4.1.3)

"Hạng vé Đôi nam vừa hết. Bạn chọn lại nhé." đưa về Trang Sự kiện; "Email này đang có Đơn chờ…" mở Trang Đơn. Sonner mặc định tự đóng sau 4 giây, chuyển trang làm trình đọc màn hình dễ mất lời báo, người đọc chậm không kịp.

Fix: Toast lỗi hoặc cảnh báo kéo dài ≥ 8 giây (hoặc `Infinity` nếu có nút hành động). Trang đích lặp lại câu đó trong `status-banner` (lấy từ state điều hướng đã có), `h1` hoặc banner nhận focus.

**[Accessibility]** — Lời nhắc "Mã QR vé chỉ hiện trên trang này một lần" đặt sau mọi thẻ Vé (§ EXPERIENCE › Thanh toán & Vé › ticket-card; State Patterns › Thành công `shown`; SC 1.3.2, 3.3.2 (tinh thần))

Người dùng trình đọc màn hình và người phóng to đọc qua N thẻ rồi mới gặp câu này, nên dễ rời trang trước. Safari iOS còn có thể tự tải lại tab nền, làm mất QR.

Fix: Chỉ đổi bố cục, giữ nguyên câu chữ: đưa câu nhắc lên ngay dưới `ticket-ready-bar`, trước `<ol aria-label="Vé của bạn">`, và gắn `aria-describedby` từ `h1` sang câu này, để lần focus đầu đọc luôn.

**[Accessibility]** — Đơn hàng BTC tự tải lại mỗi 30 giây mà không có cách dừng (§ EXPERIENCE › data-table mục 5; SC 2.2.2, 2.4.3)

Hàng có thể đổi vị trí ngay dưới focus, focus có thể rơi về `body` khi danh sách render lại.

Fix: Khi focus hay hover đang trong bảng, hoặc `sheet` chi tiết đang mở, thì hoãn áp dữ liệu mới và hiện nút "Có N Đơn mới · Cập nhật" (`aria-live="polite"`, một lần). Key hàng giữ ổn định theo mã Đơn.

**[Accessibility]** — Chế độ tương phản cao của Windows (forced colors) xóa phần lớn hình ảnh (§ DESIGN › § Elevation (`--elevation-card` = `0 0 0 1px`), § Components › duotone-image, revenue-chart; SC 1.4.11, 1.4.1)

- `box-shadow` bị xóa: `--elevation-card` (hairline của mọi thẻ) và mép cột biểu đồ (`inset 0 2px 0`) mất theo.
- `background-color` bị ép về `Canvas`: cột biểu đồ (div nền) biến mất; pill chọn của sidebar, segmented và bottom-tab mất chỉ báo; khối mực, chanh và `purchase-bar` mất ranh giới.
- `<img>` duotone dùng `mix-blend-mode: multiply` trên `Canvas` đen nên ra đen hoàn toàn.

Fix: Thêm mục "Forced colors" vào DESIGN:

- Pill, khối, thẻ và badge có `border: 1px solid transparent`.
- Mục chọn và `aria-pressed` dùng `Highlight`/`HighlightText`.
- Cột biểu đồ `forced-color-adjust: none` (đã kiểm) hoặc `background: CanvasText`.
- `.duotone img { mix-blend-mode: normal; filter: none }` trong `@media (forced-colors: active)`.

**[Accessibility]** — Nhiều control chưa có token vùng chạm (§ EXPERIENCE › data-table, Accessibility Floor "Vùng chạm"; DESIGN › input checkbox 20px; SC 2.5.8)

Chip lọc trạng thái (N10), nút "Xóa ô tìm", ô số trang và "…", segmented, checkbox 20px, "Bỏ chọn" của câu hỏi chọn, nút hành động Sonner (~24px). Dashboard được dùng trên điện thoại ngay tại sự kiện.

Fix: Thêm `filter-chip: { height: 32px, radius: full, selected: ink/ink-foreground + icon tích }`, `icon-button-sm: 32px` cho "Xóa ô tìm", checkbox có nhãn bọc và vùng chạm ≥ 24px, nút hành động toast `min-height: 32px`.

### Low (32)

**[Flow coverage]** — Flow 3 và Flow 4 không liệt kê nhánh lỗi còn hiệu lực (§ EXPERIENCE › Flow 3, Flow 4)

Nhánh lỗi của Flow 3 và Flow 4 không có dòng nào trong file này; Flow 4 hoàn toàn không có nhánh lỗi. EXP-cũ, nơi được trỏ tới, vẫn còn hành vi đã gỡ.

Fix: Thêm một dòng cho mỗi flow, liệt kê các nhánh lỗi kế thừa còn hiệu lực (ví dụ Flow 4: Đơn đang chờ khi hủy, OQ #8).

**[Token completeness]** — Bảng tương phản thiếu các cặp tối và cặp suy ra (§ DESIGN › Colors, L312–330)

Thiếu các cặp:

- `page-dark` trên `text-dark` (`button-ink` ở chế độ tối)
- `chart-bar-dark` trên `surface-dark` (để chứng minh "cột không cần mép")
- `success`, `danger`, `warning` làm chữ trơn trên `surface` (dòng so kỳ trước, số lệch, caption cảnh báo)
- `ink-muted` trên `ink-dark`; `muted-dark` trên `page-dark`

↔ Reviewer accessibility đã tính sẵn các cặp này (đều đạt) trong `review-a11y.md` › Contrast table; có thể chép số sang.

Fix: Thêm các dòng này.

**[Token completeness]** — Tên trùng giữa các nhóm token: `qr-plate`, `purchase-bar` (§ DESIGN frontmatter)

`qr-plate` có ở colors, spacing và components; `purchase-bar` có ở spacing và components. Đúng theo đường dẫn, nhưng sẽ đụng nhau khi phẳng hóa thành biến CSS.

Fix: Đổi tên spacing thành `qr-plate-size`, `purchase-bar-height`.

**[Token completeness]** — 13 token còn `[ASSUMPTION]`, gồm cả token chịu lực (§ DESIGN Open items 1–6)

Trong đó có các token chịu lực `scan-*`, `input-border` và `scan-result`.

Fix: Người dùng xác nhận trước Finalize.

**[Component coverage]** — Component chỉ có ở prose không có mục frontmatter (§ DESIGN § Components)

Code không có token để bám.

Fix: Thêm mục frontmatter cho page-heading, nav-badge, checkin-progress, landing-steps, product-demo, skeleton, checkbox.

**[Component coverage]** — Nhiều dòng EXPERIENCE chỉ ghi "Kế thừa" (§ EXPERIENCE L142, L177, L206)

button-secondary, button-destructive, text-link, otp-input, popover-menu, tooltip, checkbox, recipient-trust-block, page-heading, checkin-progress: người đọc phải mở thêm EXP-cũ. Mô hình kế thừa cho phép như vậy.

Fix: Tùy chọn; có thể dán một cụm quy tắc chính.

**[State coverage]** — "Không tìm thấy Sự kiện" và "Báo cáo Sự kiện" không có dòng trạng thái (§ EXPERIENCE IA L81–82)

Báo cáo còn vướng chỗ Người mua không có tài khoản mà code vẫn đòi đăng nhập (OQ #10).

Fix: Thêm dòng, hoặc ghi "kế thừa EXP-cũ, chỉ đổi token".

**[State coverage]** — Màn quét: lỗi mạng/5xx và dialog mất quyền chưa tả trên nền mực (§ EXPERIENCE L189; Flow 3 bước 7)

Khi lỗi mạng hoặc 5xx lúc quét, spine ghi "không hiện phủ màu" — vậy hiện gì? Dialog mất quyền khi Sự kiện kết thúc cũng chưa được tả.

Fix: Thêm một dòng vào § State Patterns › Soát vé.

**[Visual reference coverage]** — Link tới direction-ink.html không có anchor (§ DESIGN L367, L469, L484, L495, L515, L550)

Mã mock chỉ nằm trong caption.

Fix: Khi nâng lên, thêm `id="m2c"`… và link thẳng tới `#m2c`.

**[Visual reference coverage]** — Đường dẫn `.working/…` sẽ gãy khi nâng; `reconcile-weeztix.md` không được link (§ Cả hai spine; `sources`)

Đường dẫn `.working/…` trong cả hai spine và trong `sources` sẽ gãy khi nâng lên `mockups/`. `reconcile-weeztix.md` ở gốc workspace không được spine nào link.

Fix: Cập nhật đường dẫn cùng lúc nâng; link reconcile từ EXPERIENCE › Inspiration, hoặc chuyển nó vào `.working/`.

**[Visual reference coverage]** — Câu "spine thắng" lặp hai lần trong EXPERIENCE (§ EXPERIENCE L24, L47)

Một lần ở L24 và một lần trong blockquote L47.

Fix: Giữ một chỗ.

**[Bloat & overspecification]** — DESIGN ghi số px ở chỗ đã có token (§ DESIGN L365, L452, L517)

"khoảng cách 24px" (= `{spacing.section}`), "mục menu cao 40px" (= `{spacing.icon-button}`), "padding ngang 24".

Fix: Dẫn token.

**[Bloat & overspecification]** — Open items phình to (§ EXPERIENCE L420–479; DESIGN L601–613)

Các mục đã xử lý vẫn còn (N1, N4, N12 gạch ngang; Q6, Q8 đã đóng). Danh sách A trùng với DESIGN Open items. 18 xung đột mock dồn trong một đoạn văn.

Fix: Chuyển mục đã xử lý sang memlog; đổi danh sách xung đột mock thành bảng.

**[Bloat & overspecification]** — § Ràng buộc kế thừa chép lại PRD, Architecture và các SCP (§ EXPERIENCE L58–69)

AD-6, chi tiết Tài khoản Thành viên 09/12 và 11/12 được chép lại dù không gắn với delta giao diện nào.

Fix: Giữ link và một dòng tóm tắt.

**[Bloat & overspecification]** — Ràng buộc triển khai được chép ở ba nơi (§ DESIGN L233, L599; EXPERIENCE L41–47)

DESIGN Brand & Style, dòng cuối Do's and Don'ts và EXPERIENCE § Ràng buộc. Lần sửa sau dễ làm ba bản lệch nhau.

Fix: Để bản gốc ở EXPERIENCE; DESIGN chỉ link tới.

**[Inheritance discipline]** — Tham chiếu chéo đã cũ ở dòng `segmented-control` (§ EXPERIENCE L153; DESIGN L534)

Dòng này vẫn ghi "không nằm trong card biểu đồ như DESIGN `revenue-chart` tả (N12)", trong khi DESIGN đã chuyển segmented-control ra cạnh page-heading.

Fix: Xóa vế này.

**[Inheritance discipline]** — `landing-header.primary` vẫn giữ chỗ cho CTA header đã bỏ (§ DESIGN L225, L552)

Frontmatter `landing-header.primary: '{components.button-ink}'` vẫn còn (Q10), trong khi prose ghi không có CTA.

Fix: Bỏ khóa này.

**[Inheritance discipline]** — Lệch từ vựng với glossary và Voice and Tone (§ DESIGN L337, L442, L479; EXPERIENCE L117–118)

Ba chỗ lệch:

- DESIGN viết "mã Vé"; glossary chỉ có "Mã QR vé".
- Tone accent của `status-badge` gắn với "Đang diễn ra", không phải trạng thái Sự kiện nào trong PRD.
- Định dạng ngày "16.12" (DESIGN) và ví dụ "Sài Gòn 20.12" ở cột Nên của Voice and Tone, trong khi cột Không nên cấm đúng định dạng "20.12".

Fix: Sửa cho khớp glossary và helper ngày.

**[Inheritance discipline]** — Tên flow rút gọn so với tên UJ trong PRD (§ EXPERIENCE › Key Flows)

Ví dụ UJ-1 thiếu vế "…và nhận Vé ngay trên điện thoại". Mã UJ vẫn còn nên vẫn truy được.

Fix: Tùy chọn: dùng nguyên văn.

**[Inheritance discipline]** — Quy tắc xoay sticker lệch giữa DESIGN và EXPERIENCE A10 (§ DESIGN L388, L598; EXPERIENCE L282)

DESIGN cho xoay "ở bề mặt Người mua và Landing", mà Người mua bao gồm cả Checkout và Trang Đơn. EXPERIENCE A10 loại trừ Checkout và Trang Đơn.

Fix: Sửa DESIGN theo A10.

**[Shape fit]** — Open items và Chuyển động lồng sai mục trong DESIGN (§ DESIGN L568, L601)

"### Open items" nằm bên trong "## Do's and Don'ts", "### Chuyển động" nằm bên trong "## Components". Ai trích riêng hai mục đó sẽ nhận thêm nội dung không phải quy tắc.

Fix: Tách Open items thành mục cuối riêng (hoặc chuyển vào memlog); chuyển Chuyển động sang Elevation & Depth hoặc một mục cuối riêng.

**[Shape fit]** — Câu hỏi chặn việc dựng vẫn mở (Q1, Q5, Q9, Q10) (§ EXPERIENCE › Open items)

Spine sắp Finalize mà các câu này chưa chốt.

Fix: Chốt các câu này trước `status: final`, hoặc ghi rõ mặc định "giữ như code" ngay tại từng dòng.

**[Ràng buộc chỉ-giao-diện]** — Hai kẽ hở nhỏ: câu chữ được đổi và "Đang diễn ra" (§ EXPERIENCE L52; DESIGN L442)

- Hệ quả 2 ghi "Câu chữ giữ như code, trừ khi spine ghi đổi", nhưng spine không có danh sách câu chữ nào được đổi.
- DESIGN gắn tone accent của `status-badge` với "Đang diễn ra", gợi ý phải suy ra một trạng thái mới, tức là logic.

Fix: Ghi rõ "lượt này không đổi câu chữ nào", và bỏ "Đang diễn ra" khỏi DESIGN.

**[Accessibility]** — Trạng thái tắt dùng `opacity .4` (§ DESIGN › Nút ("disabled `opacity .4`"); EXPERIENCE › purchase-bar)

Nhãn nút chính tắt trên thanh mực còn 3.18:1, trên `page` 2.37:1, trên thanh chanh tối 2.66:1. Control tắt được miễn 1.4.3, nhưng spine đòi "không disable thiếu lý do", và lý do ("Chọn vé để tiếp tục") phải đọc được.

Fix: Nút tắt trên mực dùng nền `{colors.ink-border}`, chữ `{colors.ink-muted}` (5.81). Câu lý do là chữ thường ≥ 4.5:1, không phải nhãn bị làm mờ.

**[Accessibility]** — Ở chế độ tối, dialog, sheet, popover và toast không có ranh giới (§ DESIGN › § Elevation ("Dialog và Sheet nằm trên scrim, không bóng"); `toast.background-dark`)

`surface-dark` trên `page-dark`, dù đã có scrim, chỉ 1.09:1, lại không bóng và không viền, nên không thấy modal kết thúc ở đâu.

Fix: Ở chế độ tối thêm viền 1px `{colors.ink-border}` (giống khối mực tối), hoặc `{colors.input-border-dark}` (3.45) cho dialog và sheet.

**[Accessibility]** — Nháy toàn màn khi quét: hiện đạt 2.3.1 nhưng chưa ghi thành ràng buộc (§ EXPERIENCE › Interaction Primitives ("giữ fade 150ms"); Check-in tại cổng; SC 2.3.1)

Mỗi lượt quét đổi toàn màn từ mực (L≈0.006) sang nền sáng (L 0.33–0.90). Khóa quét cộng bỏ qua mã lặp 2 giây trong code giữ tần số ≤ 1 nháy/giây, và #FF6B81 không phải "đỏ bão hòa" theo định nghĩa WCAG. Nền `RECENT` gần trắng (#F3F5EA) là cú chói nhất trong bóng tối.

↔ Liên quan finding medium của rubric (Component coverage: `RECENT` chưa có component hay token trong DESIGN). Nên chốt nền `RECENT` khi thêm `scan-result-recent`.

Fix: Ghi vào spine "giữa hai lớp phủ luôn có ≥ 400ms nền mực; không bao giờ quá 2 lớp phủ mỗi giây". Cân nhắc cho `RECENT` dùng nền `{colors.ink-border}` chữ `{colors.ink-foreground}` (12.57) thay cho nền trắng.

**[Accessibility]** — Vùng lặng của QR sát ngưỡng (§ DESIGN › frontmatter `qr-plate`, `qr-plate-padding`; § ticket-card)

DESIGN ghi tấm 224px, đệm 14px, nên ảnh còn 196px, nhỏ hơn code (ảnh 200px cộng đệm). Với `margin: 1` module, vùng lặng chỉ khoảng 3–4 module. Ở chế độ tối, quanh tấm là nền tối nên phần dư trắng không còn bù được.

Fix: `qr-plate` ≥ 232px (ảnh ≥ 200 như code), `qr-plate-padding: 16px`, QR `margin: 2`. Ghi alt "Mã QR vé k/N · {Hạng vé}".

**[Accessibility]** — Duotone xóa nội dung ảnh, và chưa có quy tắc alt (§ DESIGN › duotone-image; EXPERIENCE › duotone-image; SC 1.1.1, 1.4.5 (tham khảo))

Poster BTC thường có chữ (giờ, lineup); qua grayscale, multiply và halftone, chữ đó gần như không đọc được với người nhìn kém. Spine chỉ ghi "`alt` … giữ nguyên".

Fix: Ảnh bìa đã có tiêu đề ngay cạnh thì để `alt=""`. Ghi nguyên tắc "mọi thông tin của Sự kiện phải có bằng chữ trong Giới thiệu". Đưa "chạm để xem ảnh gốc" vào Open items.

**[Accessibility]** — Chữ 11–12px mang thông tin chính (§ DESIGN › frontmatter `eyebrow`, `caption*`; § ticket-card)

Eyebrow ngày giờ của Sự kiện chỉ 12px, viết hoa, tracking .09em: chữ hoa có dấu ở cỡ này khó đọc. Nhãn cuống vé trong mock 11px. Badge và header bảng 12px.

Fix: Eyebrow ngày giờ 13px, tracking .06em. Nhãn trên cuống ≥ 12px. Không viết hoa câu dài hơn 4 từ.

**[Accessibility]** — Thẻ Sự kiện ví dụ trên Landing nằm ngoài thứ tự Tab nhưng vẫn trong cây truy cập (§ EXPERIENCE › Landing › event-card (Landing); Accessibility Floor "Ngoài thứ tự Tab")

Trình đọc màn hình đọc "Còn 70 vé" như một Sự kiện thật.

Fix: Bọc trong `section` có heading "Ví dụ trang bán vé"; mỗi thẻ thêm tiền tố `sr-only` "Ví dụ:".

**[Accessibility]** — `ticket-ready-bar` và các khối Thành công bị đọc hai lần (§ EXPERIENCE › ticket-ready-bar; State Patterns ("Cả ba trạng thái Thành công … `aria-live="polite"`, `h1` nhận focus"))

Cùng một khối vừa có `h1` nhận focus vừa có `aria-live="polite"`, nên lời báo bị đọc hai lần.

Fix: Chỉ chọn một cách: focus `h1` (`tabindex="-1"`, ẩn outline khi focus bằng code) và bỏ `aria-live` ở khối đó.

**[Accessibility]** — `input-border` trên `sunken` chỉ 2.84:1 (§ DESIGN › Colors ("ô nhập dùng `input-border` (≥ 3:1)"); SC 1.4.11)

Xảy ra nếu ô nhập đặt trên nền `sunken` (hàng công cụ, track).

Fix: Ghi "ô nhập luôn nền `surface`", hoặc đổi `input-border` → `#787B6D` (3.58 trên `sunken`, 4.33 trên `surface`, 3.96 trên `page`).

## Mechanical notes

- **Sources:** tất cả đều mở được (`../../prds/…/prd.md`, `../ux-tickee-2026-10-27/{DESIGN,EXPERIENCE}.md`, `../../architecture/…/ARCHITECTURE-SPINE.md`, `../../../implementation-artifacts/spec-mua-ve-khong-dang-nhap-…md` và 7 tệp trong `.working/` và `imports/`). 15 anchor sang EXP-cũ đều khớp slug heading; hai anchor `#vD` và `#p1` có thật.
- **Token:** DESIGN có 130 tham chiếu duy nhất, EXPERIENCE có 39; không cái nào treo. Số thực tế là 80 khóa màu, 28 typography, 28 spacing, 7 rounded, 61 components; con số trong memlog ("50 color, 29 typography, 63 component") đã cũ. Thang spacing ghi "4px của Tailwind giữ nguyên", nhưng có nhiều token lẻ: `stack` 10, `block-inset-mobile` 10, `grid-gap` 14, `stepper-button` 34, `control-height-sm` 38, `nav-item-height` 42.
- **Đồng bộ code:** 38 câu chữ mà State Patterns và Flow 1 trích dẫn đều có nguyên văn trong `apps/web`. Các chu kỳ 30 và 60 giây, `?ngay=`/`replaceState` và `RECENT` → `neutral` đều có trong code: các quy tắc hành vi là mô tả code, không phải việc mới; chỉ thiếu nhãn để người đọc nhận ra (xem Bloat & overspecification).
- **Tên:** việc đổi tên `stage-block` → `ink-block`, `button-primary-on-light` → `button-ink`, `scan-result-success/danger` → `valid/used/invalid` và `needs-action-card` → `stat-card` đều có ghi lại. Trong EXPERIENCE, `landing-marquee`, `product-demo`, `page-heading` lúc có backtick, lúc không (chỉ là chuyện trình bày).
- **Frontmatter:** cả hai file có đủ `title`, `status: draft`, `created`, `updated`, `sources`, `name`; DESIGN có thêm `description`. Không có Mermaid.
- **Mock:** direction-ink.html có caption "1 · Landing…", "2a…2c", "3a…3c", "4a…4c", nhưng không có `id`. Vẫn còn 6 chỗ "Closed Beta" trong mock; spine đã liệt kê chúng ở danh sách xung đột.
- **Tương phản (reviewer accessibility):** mọi tỉ lệ spine tự ghi trong DESIGN › Colors đều khớp khi tính lại từ hex; lỗi chỉ nằm ở các cặp chưa kiểm.

## Reviewer files

- `review-rubric.md`
- `review-a11y.md`
