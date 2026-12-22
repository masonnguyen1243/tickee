# Spine Pair Review — tickee

## Overall verdict

Về mặt cơ học, cặp spine rất sạch. 130 tham chiếu `{…}` trong DESIGN và 39 trong EXPERIENCE đều trỏ tới token có thật. Mọi màu đều có hex. Mọi component trong DESIGN đều có dòng hành vi ở EXPERIENCE. Mọi `sources` và anchor sang EXP-cũ đều mở được. 38 câu chữ EXPERIENCE trích dẫn đều có nguyên văn trong `apps/web`.

Tuy vậy, cặp spine **chưa đủ an toàn để giao story-dev làm lượt chỉ-giao-diện**, vì ba lý do:
- DESIGN.Components vẫn tả bốn phần tử mà ràng buộc cấm: số dư Token, "Quét vé" ở sidebar, nút Chia sẻ ở header, tag loại Sự kiện. EXPERIENCE chặn bốn phần tử này, nhưng DESIGN không đánh dấu gì.
- `ALREADY` màu hổ phách được viết như quy tắc chính. Muốn làm được thì phải sửa `scan-view.ts`, unit test và điều kiện e2e, đồng thời trái FR-27 của PRD.
- Một số token component ở chế độ tối ra chanh trên chanh (tỉ lệ 1:1).

Sửa xong 5 finding high thì có thể Finalize.

## 1. Flow coverage — adequate

Đã đối chiếu UJ-1…UJ-3 (PRD §2.3), FR-33 (Should), năm quyết định của spec 01/12 và hai bề mặt mới (Tổng quan BTC, Đơn hàng BTC).
- Flow 1 viết đầy đủ: Minh, 8 bước, cao trào ở bước 7, 10 nhánh lỗi.
- Flow 2–4 là bản tóm tắt cộng link sang EXP-cũ. Cả ba có nhân vật, bước đánh số và cao trào.

### Findings
- **medium** Cao trào Flow 3 bị viết lại thành "xanh cho vào, màu khác dừng lại", và phần Delta coi "Đã check-in" hổ phách là mặc định. PRD UJ-3 ghi "xanh thì cho vào, đỏ thì dừng lại"; FR-27 và FR-28 ghi "Vé đã check-in: báo đỏ". Câu chữ của Flow 3 đang đi trước Q1 khi Q1 chưa được duyệt (EXPERIENCE › Key Flows › Flow 3, bước 6 và Delta giao diện, L380–383). *Fix:* giữ câu cao trào theo PRD và chuyển nhánh hổ phách thành "nếu Q1 được duyệt" (gốc vấn đề ở §9).
- **medium** Tổng quan BTC và Đơn hàng BTC (quyết định 3 của spec 01/12) không có Key Flow nào (J1, J2). Đây là hai bề mặt dày dữ liệu nhất trong lượt này và cũng chưa có mock, nên story-dev chỉ có bảng component để dựng (EXPERIENCE › Key Flows L369; Open items J1, J2). *Fix:* xin người dùng kể J1/J2 trước khi chia story. Nếu không kể được, ghi rõ rằng với lượt chỉ-giao-diện thì IA, State Patterns và `stat-card`/`data-table` là hợp đồng duy nhất.
- **medium** Flow 2 bước 2 biết là sai mà vẫn để: vẫn tả Client ID, Secret Token, URL IPN, trong khi code từ PR #134 là liên kết ngân hàng qua cửa sổ ngân hàng (Q11). Phần Delta giao diện của Flow 2 cũng bỏ qua màn Tài khoản nhận tiền (EXPERIENCE › Flow 2, L358). *Fix:* viết lại bước 2 theo code, hoặc ghi ngay tại bước: "dựng theo code hiện có, không theo câu này".
- **low** Nhánh lỗi của Flow 3 và Flow 4 không có dòng nào trong file này; Flow 4 hoàn toàn không có nhánh lỗi. EXP-cũ, nơi được trỏ tới, vẫn còn hành vi đã gỡ (EXPERIENCE › Flow 3, Flow 4). *Fix:* thêm một dòng cho mỗi flow, liệt kê các nhánh lỗi kế thừa còn hiệu lực (ví dụ Flow 4: Đơn đang chờ khi hủy, OQ #8).

## 2. Token completeness — adequate

Đã trích frontmatter DESIGN:
- 80 khóa `colors`, đều là hex; 3 màu có alpha 8 chữ số.
- 28 `typography`, 28 `spacing`, 7 `rounded`, 61 `components`.

Tham chiếu: 130 tham chiếu `{…}` duy nhất trong DESIGN và 39 trong EXPERIENCE, không cái nào treo. Không có khóa `-dark` mồ côi. 16 màu không có cặp `-dark` được phủ bằng quy tắc "khóa không có cặp dùng chung hai chế độ" (L17).

Tương phản: bảng tương phản đã phủ 16 cặp chịu lực.

### Findings
- **high** Thiếu khóa `*-dark` ở cấp component. Theo quy tắc tự thay `-dark` (L167, L416), các khóa này ra chanh trên chanh hoặc biến mất:
  - `purchase-bar.total-color`: ra `ink-accent-dark` #D2FF3F trên `background-dark` = `brand-dark` #D2FF3F, tức 1:1. Tổng tiền trên thanh mua biến mất ở chế độ tối.
  - `wizard-stepper.current-foreground` cũng ra 1:1 trên `brand-dark`.
  - `quantity-stepper.increment-foreground` ra #D2FF3F trên `increment-dark` = `text-dark` #F3F5EA, khoảng 1.05:1.
  - `dashboard-sidebar.count` ra `ink-dark` trên `surface-dark` (cùng #15170F), nên pill biến mất.

  Prose có ghi "tổng mực", "số mực", nhưng code bám theo frontmatter (DESIGN frontmatter L201, L202, L217, L223). *Fix:* thêm `total-color-dark: '{colors.on-brand}'`, `current-foreground-dark: '{colors.on-brand}'`, `increment-foreground-dark: '{colors.page-dark}'` và `count-dark` (kèm viền `{colors.ink-border}`).
- **medium** Cỡ chữ ở prose nằm ngoài thang token. Code sẽ thành giá trị tùy ý kiểu `text-[13px]`:
  - breadcrumb 13px (L518)
  - đoạn dẫn landing 18/1.6 (L554)
  - đơn vị `display-light` 24px và 28px (L530, L564)
  - số landing-steps "Bricolage 300 64px" (L562)
  - số stepper "16px 600" (L481)
  - `button-ink` "cao 60px" ở `landing-cta` (L565), lệch với `control-height-lg` 56px

  *Fix:* thêm token (`breadcrumb`, `lead`, `figure-unit`, `step-number`), hoặc gán về token có sẵn (`caption`, `body-sm`, `{spacing.control-height-lg}`).
- **medium** `scanner-screen.background: '{colors.ink}'` cộng với `data-theme="dark"` cục bộ và quy tắc tự thay `-dark` sẽ ra `ink-dark` #15170F, không phải #111209. Câu "token tối trùng giá trị với token mực" cũng sai: `surface-dark` #15170F ≠ `ink` #111209, và `brand-dark` #D2FF3F ≠ `ink-accent` #C6F135 (DESIGN L209, L505). *Fix:* chốt một giá trị (ví dụ ghi rõ `background-dark: '{colors.ink}'`) và bỏ câu "trùng giá trị".
- **low** Bảng tương phản thiếu các cặp tối hoặc cặp suy ra:
  - `page-dark` trên `text-dark` (`button-ink` ở chế độ tối)
  - `chart-bar-dark` trên `surface-dark` (để chứng minh "cột không cần mép")
  - `success`, `danger`, `warning` làm chữ trơn trên `surface` (dòng so kỳ trước, số lệch, caption cảnh báo)
  - `ink-muted` trên `ink-dark`; `muted-dark` trên `page-dark`

  (DESIGN › Colors, L312–330). *Fix:* thêm các dòng này.
- **low** Tên trùng giữa các nhóm: `qr-plate` có ở colors, spacing và components; `purchase-bar` có ở spacing và components. Đúng theo đường dẫn, nhưng sẽ đụng nhau khi phẳng hóa thành biến CSS (DESIGN frontmatter). *Fix:* đổi tên spacing thành `qr-plate-size`, `purchase-bar-height`.
- **low** 13 token còn `[ASSUMPTION]`, trong đó có các token chịu lực `scan-*`, `input-border` và `scan-result` (DESIGN Open items 1–6). *Fix:* người dùng xác nhận trước Finalize.

## 3. Component coverage — adequate

Đã đối chiếu 61 component ở frontmatter và khoảng 12 component chỉ có ở prose (page-heading, checkin-progress, nav-badge, skeleton, checkbox, pagination, landing-marquee, landing-steps, product-demo, footer…) với các dòng của EXPERIENCE › Component Patterns. Chiều DESIGN → EXPERIENCE đủ hết. Chiều ngược lại có thiếu.

### Findings
- **medium** `RECENT` ("Bạn vừa check-in Vé này") là trạng thái có thật trong code (`tone: 'neutral'` ở `lib/checkin/scan-view.ts`), nhưng không có component hay token nào trong DESIGN. EXPERIENCE tự chế lớp phủ `{colors.ink-foreground}` dưới dạng `[ASSUMPTION]` (EXPERIENCE › Check-in tại cổng; N2). *Fix:* thêm `scan-result-recent` vào frontmatter và § Soát vé.
- **medium** Hàng công cụ của danh sách Đơn đã có hành vi đầy đủ ở EXPERIENCE: chip trạng thái kèm số và dấu tích, ô chọn "Mỗi trang", phân trang 7 ô và "Trang 2/7". DESIGN chỉ có đúng một dòng "`pagination` dùng `button-secondary` sm" và không có component chip nào (DESIGN L460; EXPERIENCE `data-table` L154; N10). *Fix:* thêm `filter-chip` và `pagination` (cả frontmatter lẫn prose).
- **medium** Các component được nêu ở EXPERIENCE hoặc IA nhưng không có spec hình (EXPERIENCE L170, L206; IA):
  - `member-accounts`, `member-account-form`, `event-members`
  - nút chọn (radio) của Checkout
  - menu tài khoản, nút đổi giao diện
  - Sheet chi tiết Đơn

  *Fix:* mỗi component thêm một dòng, hoặc ghi rõ "chỉ restyle qua token, không có spec riêng".
- **low** Các component chỉ có ở prose không có mục trong `components` của frontmatter, nên code không có token để bám (DESIGN § Components). *Fix:* thêm mục frontmatter cho page-heading, nav-badge, checkin-progress, landing-steps, product-demo, skeleton, checkbox.
- **low** Nhiều dòng EXPERIENCE chỉ ghi "Kế thừa", nên người đọc phải mở thêm EXP-cũ: button-secondary, button-destructive, text-link, otp-input, popover-menu, tooltip, checkbox, recipient-trust-block, page-heading, checkin-progress (EXPERIENCE L142, L177, L206). Mô hình kế thừa cho phép như vậy. *Fix:* tùy chọn; có thể dán một cụm quy tắc chính.

## 4. State coverage — adequate

Đã đi qua 27 dòng IA, đối chiếu với State Patterns (Toàn cục 3, Người mua 14, Dashboard 9, Soát vé 4), bảng Check-in và phần kế thừa từ EXP-cũ. Các bề mặt mới của 01/12 được phủ kỹ:
- Tổng quan BTC: tải, lỗi, trống, khoảng không bán, không phải Owner.
- Đơn hàng BTC.
- Checkout.
- Trang Đơn: không mã, mã sai, chờ thanh toán, `shown`, `email`, `pending`.

### Findings
- **medium** IA có dòng "Trang Đơn · Hết hạn, Đang kiểm tra, Đã hủy, Đã kết thúc" (L89), nhưng State Patterns chỉ có cách thể hiện mới cho Hết hạn và Đã kết thúc. Hai trạng thái còn thiếu:
  - "Đang kiểm tra" (FR-21, lệch tiền)
  - "Đã hủy" (Đơn bị hủy, Sự kiện hủy, Đã hoàn tay)

  Story-dev không biết dùng `ink-block` hay `status-banner`, tone nào, icon nào. *Fix:* thêm hai dòng vào bảng "Trang Sự kiện, Checkout, Trang Đơn".
- **medium** Khoảng 10 bề mặt chưa có mock và cũng không có chỉ dẫn bố cục nào ngoài danh sách component (IA L91–104; DESIGN › Layout & Spacing chỉ phủ Người mua, khung Dashboard, Landing và Soát vé):
  - Đăng nhập, Quên mật khẩu (OTP), Đăng ký, Đồng ý dữ liệu, Nhận quyền Owner
  - wizard Tạo và Thiết lập Sự kiện
  - Thành viên, Tài khoản nhận tiền, Cần xử lý
  - Quét vé (chọn Sự kiện), Quản trị Tingee

  *Fix:* thêm vào DESIGN › Layout một mục "Trang form và trang công cụ tiết chế": khung, độ rộng tối đa, vị trí page-heading, card.
- **low** "Không tìm thấy Sự kiện" và "Báo cáo Sự kiện" không có dòng trạng thái nào. Báo cáo còn vướng chỗ Người mua không có tài khoản mà code vẫn đòi đăng nhập (OQ #10) (EXPERIENCE IA L81–82). *Fix:* thêm dòng, hoặc ghi "kế thừa EXP-cũ, chỉ đổi token".
- **low** Màn quét còn hai chỗ chưa tả trên nền mực: lỗi mạng hoặc 5xx khi quét ("không hiện phủ màu" — vậy hiện gì?) và dialog mất quyền khi Sự kiện kết thúc (EXPERIENCE L189, Flow 3 bước 7). *Fix:* thêm một dòng vào § State Patterns › Soát vé.

## 5. Visual reference coverage — adequate

Tệp tham chiếu: `.working/` có color-themes-1.html, direction-bento.html, direction-ink.html, direction-poster.html, reference-weeztix.md, type-specimens-1.html; `imports/` có logo-icon.svg. Cả 7 tệp đều được link inline từ DESIGN và ghi rõ minh họa gì:
- `#vD` và `#p1` mở được.
- direction-ink được dẫn tới từng mock (1, 2a–2c, 3a–3c, 4a–4c), các nhãn này có thật trong caption.
- Bento và Poster được ghi là đã loại.

Câu "spine thắng" có một lần ở DESIGN và hai lần ở EXPERIENCE. Không có tệp tham chiếu nào bị bỏ rơi.

### Findings
- **medium** Chỉ có một bộ mock. 18 trên 27 dòng IA là "chưa có mock", trong đó có toàn bộ phần chịu lực:
  - Checkout
  - Trang Đơn (Chờ thanh toán; Thành công `shown` và `email`, tức cao trào Flow 1)
  - Màn quét và bốn lớp phủ
  - Tổng quan BTC, Đơn hàng BTC

  Các mock 3a–3c, một phần mock 1, 2c và 4a vẽ tính năng đã gỡ (danh sách xung đột dài 18 mục) (EXPERIENCE IA cột Mock; L475). *Fix:* trước khi nâng lên `mockups/`, dựng key-screen cho Trang Đơn (chờ, `shown`, `email`), Checkout, Màn quét cùng các lớp phủ, Tổng quan BTC và Đơn hàng BTC.
- **low** Link tới direction-ink.html không có anchor; mã mock chỉ nằm trong caption (DESIGN L367, L469, L484, L495, L515, L550). *Fix:* khi nâng lên, thêm `id="m2c"`… và link thẳng tới `#m2c`.
- **low** Đường dẫn `.working/…` trong cả hai spine và trong `sources` sẽ gãy khi nâng lên `mockups/`. `reconcile-weeztix.md` ở gốc workspace không được spine nào link. *Fix:* cập nhật đường dẫn cùng lúc nâng; link reconcile từ EXPERIENCE › Inspiration, hoặc chuyển nó vào `.working/`.
- **low** Câu "spine thắng" lặp hai lần trong EXPERIENCE (L24 và blockquote L47). *Fix:* giữ một chỗ.

## 6. Bloat & overspecification — adequate

Giọng prose của EXPERIENCE trung tính; giọng biên tập của DESIGN gọn và gắn với quyết định. Rủi ro chính là dung lượng (EXPERIENCE khoảng 72KB) và kiểu viết mệnh lệnh cho hành vi đã có sẵn.

### Findings
- **medium** EXPERIENCE chép lại hành vi đang chạy trong code bằng đúng giọng mệnh lệnh dùng cho delta giao diện. Nhiều dòng không gắn nhãn "Kế thừa" hay "Delta" (`segmented-control` L153, `data-table` L154, Form Checkout L170, `stat-card` Tổng quan BTC L200). Các chi tiết bị chép lại:
  - tham số URL `?trangThai=&suKien=…`, `history.replaceState`
  - chu kỳ tải lại 30 và 60 giây
  - `Idempotency-Key`
  - `localStorage` `tickee:order-access` (20 Đơn)

  Với ràng buộc chỉ-giao-diện, story-dev có thể hiểu các câu này là tiêu chí nghiệm thu cần làm, hoặc cần "sửa cho khớp". *Fix:* gắn nhãn từng quy tắc "[code hiện có — chỉ giữ]" hoặc "[delta giao diện]", hoặc gom phần chép lại vào một phụ lục "Hành vi đang chạy (tham chiếu, không sửa)".
- **low** DESIGN ghi số px ở chỗ đã có token tương ứng: "khoảng cách 24px" (= `{spacing.section}`, L365), "mục menu cao 40px" (= `{spacing.icon-button}`, L452), "padding ngang 24" (L517). *Fix:* dẫn token.
- **low** Open items phình to. Các mục đã xử lý vẫn còn (N1, N4, N12 gạch ngang; Q6, Q8 đã đóng). Danh sách A trùng với DESIGN Open items. 18 xung đột mock dồn trong một đoạn văn (EXPERIENCE L420–479; DESIGN L601–613). *Fix:* chuyển mục đã xử lý sang memlog; đổi danh sách xung đột mock thành bảng.
- **low** § Ràng buộc kế thừa chép lại PRD, Architecture và các SCP (AD-6, chi tiết Tài khoản Thành viên 09/12 và 11/12) dù không gắn với delta giao diện nào (EXPERIENCE L58–69). *Fix:* giữ link và một dòng tóm tắt.
- **low** Ràng buộc triển khai được chép ở ba nơi: DESIGN Brand & Style, dòng cuối Do's and Don'ts, và EXPERIENCE § Ràng buộc. Lần sửa sau dễ làm ba bản lệch nhau (DESIGN L233, L599; EXPERIENCE L41–47). *Fix:* để bản gốc ở EXPERIENCE; DESIGN chỉ link tới.

## 7. Inheritance discipline — thin

Tất cả `sources` (5 trong EXPERIENCE, 7 trong DESIGN) và 15 anchor `#…` sang EXP-cũ đều mở được. EXPERIENCE dẫn token đúng tên DESIGN. Các lần đổi tên component (`stage-block` → `ink-block`, `scan-result-*`) đều có ghi lại. Vấn đề nằm ở chỗ nguồn này mâu thuẫn với nguồn kia.

### Findings
- **medium** PRD (`sources[0]`) đã cũ so với hành vi 01/12, nhưng spine không tuyên bố mình thắng PRD; nó chỉ tuyên bố thắng EXP-cũ (L26, Q8). Các chỗ PRD còn ghi khác:
  - Glossary: "Người mua — Tài khoản Tickee đặt Đơn"
  - FR-3 Đăng nhập khi mua; FR-22 Vé của tôi; FR-25 Social Ticket Card; FR-37 Closed Beta
  - UJ-1 bước 2 và đoạn kết; UJ-2 bước 2

  Người đọc đối chiếu PRD sẽ gặp mâu thuẫn ở khắp nơi (EXPERIENCE § Ràng buộc kế thừa). *Fix:* thêm một dòng "spec 01/12 và code thắng PRD ở FR-3, FR-22, FR-25, FR-37, UJ-1 bước 2 và đoạn kết, glossary Người mua / Vé của tôi / Closed Beta", rồi mở correct-course cho PRD.
- **medium** DESIGN và EXPERIENCE mâu thuẫn về `payment-summary`. DESIGN đặt `button-primary` sang Tingee bên trong khối mực (L492). EXPERIENCE giữ thứ tự EXP-cũ, nút nằm dưới `recipient-trust-block` (L176), nhưng Q5 lại vẫn ghi là "câu hỏi mở". *Fix:* chốt Q5, rồi sửa DESIGN cho khớp.
- **low** Tham chiếu chéo đã cũ: dòng `segmented-control` vẫn ghi "không nằm trong card biểu đồ như DESIGN `revenue-chart` tả (N12)", trong khi DESIGN đã chuyển segmented-control ra cạnh page-heading (EXPERIENCE L153; DESIGN L534). *Fix:* xóa vế này.
- **low** Frontmatter `landing-header.primary: '{components.button-ink}'` vẫn giữ chỗ cho CTA header đã bỏ (Q10), trong khi prose ghi không có CTA (DESIGN L225, L552). *Fix:* bỏ khóa này.
- **low** Lệch từ vựng (DESIGN L337, L442, L479; EXPERIENCE L117–118):
  - DESIGN viết "mã Vé"; glossary chỉ có "Mã QR vé".
  - Tone accent của `status-badge` gắn với "Đang diễn ra", không phải trạng thái Sự kiện nào trong PRD.
  - Định dạng ngày "16.12" (DESIGN) và ví dụ "Sài Gòn 20.12" ở cột Nên của Voice and Tone, trong khi cột Không nên cấm đúng định dạng "20.12".

  *Fix:* sửa cho khớp glossary và helper ngày.
- **low** Tên flow rút gọn so với tên UJ trong PRD (ví dụ UJ-1 thiếu vế "…và nhận Vé ngay trên điện thoại"). Mã UJ vẫn còn nên vẫn truy được (EXPERIENCE › Key Flows). *Fix:* tùy chọn, dùng nguyên văn.
- **low** Quy tắc xoay sticker lệch nhau. DESIGN cho xoay "ở bề mặt Người mua và Landing", mà Người mua bao gồm cả Checkout và Trang Đơn. EXPERIENCE A10 loại trừ Checkout và Trang Đơn (DESIGN L388, L598; EXPERIENCE L282). *Fix:* sửa DESIGN theo A10.

## 8. Shape fit — strong

DESIGN đi đúng thứ tự chuẩn: Brand & Style → Colors → Typography → Layout & Spacing → Elevation & Depth → Shapes → Components → Do's and Don'ts.

EXPERIENCE có đủ 8 mục mặc định. Hai mục bắt buộc-khi-áp-dụng cũng có:
- Inspiration & Anti-patterns: có Weeztix và các hướng đã loại.
- Responsive & Platform: vì sản phẩm đa bề mặt.

Các mục tự thêm đều xứng đáng: Ràng buộc triển khai, Ràng buộc kế thừa, Niềm tin khi thanh toán, Check-in tại cổng.

### Findings
- **low** DESIGN đặt "### Open items" bên trong "## Do's and Don'ts" và "### Chuyển động" bên trong "## Components". Ai trích riêng hai mục đó sẽ nhận thêm nội dung không phải quy tắc (DESIGN L568, L601). *Fix:* tách Open items thành mục cuối riêng (hoặc chuyển vào memlog); chuyển Chuyển động sang Elevation & Depth hoặc một mục cuối riêng.
- **low** Các câu hỏi chặn việc dựng (Q1, Q5, Q9, Q10) vẫn đang mở trong spine sắp Finalize (EXPERIENCE › Open items). *Fix:* chốt các câu này trước `status: final`, hoặc ghi rõ mặc định "giữ như code" ngay tại từng dòng.

## 9. Ràng buộc chỉ-giao-diện (kiểm tra bổ sung) — thin

Ràng buộc được nêu rõ, đặt ở chỗ dễ thấy và nhất quán giữa ba nơi:
- DESIGN L233
- DESIGN L599
- EXPERIENCE L41–56, kèm 6 hệ quả cho builder

Danh sách cấm cụ thể. Tuy vậy, khi rà cả hai spine tìm câu nào đòi đổi logic, dữ liệu hay điều hướng rồi đối chiếu với code, vẫn còn chỗ lọt. Các tệp đã đối chiếu:
- `lib/organizer/nav.ts`
- `lib/checkin/scan-view.ts`
- `e2e/checkin-scan.spec.ts`
- `lib/theme.ts`
- `app/(landing)/`

### Findings
- **high** DESIGN.Components ra lệnh thêm hai thứ mà hệ quả 4 và danh sách cấm chặn. Chỉ có EXPERIENCE (Q2, Q3) nói "không"; DESIGN không có dấu gì (DESIGN › Components › Dashboard BTC, L519, L525):
  - `dashboard-sidebar`: "Dưới nav: `button-ink` 'Quét vé' toàn chiều rộng". `NAV_SECTIONS` chỉ đặt `scan` ở `placements: ['tab']`.
  - `dashboard-topbar`: "Phải: số dư Token muted". Cần fetch mới, và giao diện Token đã gỡ 01/12.

  *Fix:* xóa khỏi DESIGN, hoặc ghi ngay tại chỗ "KHÔNG DỰNG — Q2/Q3".
- **high** DESIGN cũng ra lệnh thêm hai thứ ở bề mặt Người mua (DESIGN L468, L471):
  - `event-hero`: "Tag loại Sự kiện trên ảnh". Cần trường mới trong contracts và DB (Q4).
  - `site-header`: "nút icon … (Chia sẻ, đổi giao diện)". Thêm hành động mới vào header (N6).

  *Fix:* như trên.
- **high** Ánh xạ `ALREADY` → `scan-result-used` hổ phách được viết làm quy tắc chính:
  - EXPERIENCE: bảng § Check-in tại cổng (L316) và Flow 3 Delta.
  - DESIGN: Colors, Components (L507–510) và Do's and Don'ts.

  Câu dự phòng "nếu Q1 không được duyệt" chỉ là một dòng đuôi (L320). Muốn làm hổ phách thì phải:
  - đổi `ScanTone` trong `lib/checkin/scan-view.ts` (hiện `ALREADY` là `'danger'`)
  - sửa `test/scan-view.test.ts`
  - đổi **điều kiện e2e** `e2e/checkin-scan.spec.ts:376` (`toHaveAttribute('data-tone', 'danger')`, test tên "đỏ: 'Đã check-in…'"). Việc này bị cấm nguyên văn.

  Hổ phách còn trái PRD FR-27 và FR-28 ("Vé đã check-in: báo đỏ"). *Fix:* đưa đỏ (kiểu `scan-result-invalid`) thành mặc định đã chốt trong bảng. Chuyển hổ phách (cả icon riêng, nếu cần thêm trường vào `ScanView`) sang Q1 như một yêu cầu đổi PRD.
- **high** EXPERIENCE ra lệnh gỡ hành vi Landing, trong khi chính Q9 ghi đó là hành vi EXP-cũ đã chốt ngày 14/12 (EXPERIENCE L214, L218, L285; DESIGN L576):
  - `landing-marquee`: "bỏ bản lặp và chạy vòng". Bản chốt là chạy vòng, rê chuột thì dừng.
  - Hiện dần khi cuộn: "**Gỡ**".
  - Interaction Primitives thêm hai thứ này vào danh sách Cấm.

  Như vậy spine đang yêu cầu đổi "hành vi đã chốt" khi câu hỏi còn mở. *Fix:* đổi hai dòng này thành "chờ Q9 — giữ như code".
- **medium** Responsive & Platform ghi "`theme-color` … Màn quét theo `{colors.ink}`" (A4). Hiện `lib/theme.ts` đặt meta bằng JS theo theme đã chọn. Muốn có màu riêng cho Màn quét thì phải thêm logic phía client (hook hoặc effect) hoặc khai metadata riêng cho route, tức là chạm vùng cấm (EXPERIENCE L418; DESIGN L310). *Fix:* chỉ đổi giá trị `THEME_CONFIG.themeColors`; chuyển phần theme-color của Màn quét sang câu hỏi mở.
- **medium** Bốn thuật ngữ của ràng buộc còn mơ hồ, story-dev có thể tự biện minh (EXPERIENCE § Ràng buộc triển khai):
  - "route": là cấu trúc URL, hay mọi tệp trong `app/`? Muốn đặt `data-theme` thì bắt buộc phải sửa layout `(checkin)`.
  - Unit test: không có quy tắc, chỉ có quy tắc cho e2e, trong khi Q1 đã ngầm cho sửa unit test.
  - Tệp `lib/` thuần hiển thị hoặc cấu hình (`scan-view.ts`, `theme.ts`) có tính là "component thuần hiển thị" không?
  - "Hành vi đã chốt" có gồm chuyển động không?

  *Fix:* thêm định nghĩa:
  - route = đường dẫn, redirect, guard
  - được sửa: JSX và `className` trong `app/**` và `components/**`, `globals.css`, `app/icon.svg`, giá trị `THEME_CONFIG`
  - unit test theo cùng quy tắc với e2e
  - chuyển động có trong EXP-cũ là hành vi
- **low** Còn hai kẽ hở nhỏ:
  - Hệ quả 2 ghi "Câu chữ giữ như code, trừ khi spine ghi đổi", nhưng spine không có danh sách câu chữ nào được đổi.
  - DESIGN gắn tone accent của `status-badge` với "Đang diễn ra", gợi ý phải suy ra một trạng thái mới, tức là logic (EXPERIENCE L52; DESIGN L442).

  *Fix:* ghi rõ "lượt này không đổi câu chữ nào", và bỏ "Đang diễn ra" khỏi DESIGN.

## Mechanical notes

- **Sources:** tất cả đều mở được (`../../prds/…/prd.md`, `../ux-tickee-2026-10-27/{DESIGN,EXPERIENCE}.md`, `../../architecture/…/ARCHITECTURE-SPINE.md`, `../../../implementation-artifacts/spec-mua-ve-khong-dang-nhap-…md` và 7 tệp trong `.working/` và `imports/`). 15 anchor sang EXP-cũ đều khớp slug heading (`#niềm-tin-khi-thanh-toán`, `#flow-2--anh-tuấn-…-uj-2`…). Hai anchor `#vD` và `#p1` có thật.
- **Token:** DESIGN có 130 tham chiếu duy nhất, EXPERIENCE có 39; không cái nào treo. Số lượng thực tế là 80 khóa màu, 28 typography, 28 spacing, 7 rounded, 61 components; con số trong memlog ("50 color, 29 typography, 63 component") đã cũ. Thang spacing ghi "4px của Tailwind giữ nguyên", nhưng có nhiều token lẻ: `stack` 10, `block-inset-mobile` 10, `grid-gap` 14, `stepper-button` 34, `control-height-sm` 38, `nav-item-height` 42.
- **Đồng bộ code:** đã grep 38 câu chữ mà State Patterns và Flow 1 trích dẫn; tất cả có nguyên văn trong `apps/web`. Các chu kỳ 30 và 60 giây, `?ngay=`/`replaceState` và `RECENT` → `neutral` đều có trong code. Nghĩa là các quy tắc hành vi là mô tả code, không phải việc mới; chỉ thiếu nhãn để người đọc nhận ra (§6).
- **Tên:** việc đổi tên `stage-block` → `ink-block`, `button-primary-on-light` → `button-ink`, `scan-result-success/danger` → `valid/used/invalid` và `needs-action-card` → `stat-card` đều có ghi lại. Trong EXPERIENCE, `landing-marquee`, `product-demo`, `page-heading` lúc có backtick, lúc không (chỉ là chuyện trình bày).
- **Frontmatter:** cả hai file có đủ `title`, `status: draft`, `created`, `updated`, `sources`, `name`; DESIGN có thêm `description`. Không có Mermaid.
- **Mock:** direction-ink.html có caption "1 · Landing…", "2a…2c", "3a…3c", "4a…4c", nhưng không có `id`. Vẫn còn 6 chỗ "Closed Beta" trong mock; spine đã liệt kê chúng ở danh sách xung đột.
