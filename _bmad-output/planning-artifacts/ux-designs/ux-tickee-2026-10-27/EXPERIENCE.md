---
title: Tickee
status: final
created: 2026-10-27
updated: 2026-12-26
sources:
  - ../../prds/prd-tickee-2026-10-27/prd.md
  - ../../architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md
  - ../../prds/prd-tickee-2026-10-27/addendum.md
  - .working/reference-sites.md
name: Tickee
---

# Tickee — Experience Spine

Spine hành vi cho Tickee MVP. Nội dung sản phẩm (FR, NFR, persona, phạm vi) nằm ở PRD và chỉ được dẫn theo mã. Hình ảnh nằm ở `DESIGN.md`; token được dẫn bằng cú pháp `{path.to.token}`. Các mock trong `mockups/` chỉ để minh họa và được link tại từng mục; **spine thắng khi mâu thuẫn với mọi mock**.

> **Đã được thay (26/12/2026).** Bộ hiện hành là [ux-tickee-2026-12-15](../ux-tickee-2026-12-15/EXPERIENCE.md); file này chỉ còn là nền mà bộ đó kế thừa, và **bộ đó thắng khi lệch**. Những phần dưới đây không còn hiệu lực, giữ nguyên văn làm lịch sử:
> - Đăng nhập của Người mua, "Vé của tôi", Chi tiết Vé, "Chia sẻ Vé", bước đăng nhập ở Flow 1: gỡ 01/12/2026 (PRD FR-3, FR-22).
> - Closed Beta ở mọi nơi (IA, banner bậc 3 và 6, State Patterns, Landing, Quản trị Tingee, Flow 2): bỏ hẳn (FR-37).
> - Key Tingee, Secret Token, URL IPN riêng, "Cấu hình trên Tingee", bước 2 của Flow 2: thay bằng liên kết ngân hàng trong Tickee (FR-5).
> - Trang Token, ngưỡng, "mua thêm Token", banner bậc 4 và 9 về Token: BTC không thấy Token; tạm ngừng bán theo ba cấp (FR-15, FR-34).
> - Ảnh Story, dòng giới thiệu Tickee: bỏ (FR-25, FR-36). 2FA, SSO: không có (FR-1, FR-4).
> - Báo cáo Sự kiện đòi đăng nhập và Open Questions #10: đã chốt không cần đăng nhập (FR-35).
> - Quản trị Tingee › Yêu cầu dữ liệu: bỏ màn, xử lý bằng lệnh nội bộ (FR-38).

**Cập nhật 09/12/2026 (Sprint Change Proposal Tài khoản Thành viên):** người làm cùng BTC dùng Tài khoản Thành viên do Owner tạo; bỏ lời mời qua email, link soát vé chung và "Rời Sự kiện"; đăng nhập bằng mật khẩu, không còn Google, OTP email hay 2FA (PR #134). Phần đăng nhập của Người mua (Flow 1, Vé của tôi) chưa đồng bộ với thay đổi 01/12/2026, để cho một lượt riêng *(đã đồng bộ 15/12/2026 ở `ux-tickee-2026-12-15/EXPERIENCE.md`)*.

**Cập nhật 09/11/2026 (Sprint Change Proposal E2-4):** thanh toán đi qua Tingee Payment Gateway, mở bằng redirect toàn trang (Architecture AD-6). Tickee không tự hiển thị QR thanh toán, không có QR tĩnh, không có Deep Link. Phần QR thanh toán trong `mockups/directions-2.html` và mục 2 của `mockups/key-success-ticket.html` là mock cũ.

## Foundation

- **Đa bề mặt, một codebase web.** Không app native, không check-in offline (PRD §11.2).
  - **Người mua** (trang Sự kiện → Checkout → Trang Đơn → trang thanh toán của Tingee → Trang Đơn → Vé của tôi): mobile-first trên trình duyệt điện thoại (Safari iOS, Chrome Android bản hiện hành — NFR-9). Mở từ link Zalo/Facebook, chưa đăng nhập.
  - **CTV** (màn quét, tra tay): mobile-first trên trình duyệt điện thoại, camera trình duyệt.
  - **Dashboard BTC** (Owner và Thành viên Sự kiện): responsive đầy đủ — dùng tốt ngang nhau trên điện thoại (tại sự kiện) và laptop.
  - **Landing BTC** (`/`): trang marketing hướng tới BTC; CTA đưa BTC vào Flow 2 (quy tắc ở `landing-hero`).
  - **Quản trị Tingee**: công cụ nội bộ, desktop; dùng shadcn mặc định; trạng thái tối thiểu ở State Patterns › Quản trị Tingee.
- **UI system:** shadcn/ui + Tailwind CSS. Spine này chỉ định phần hành vi khác với mặc định shadcn. `DESIGN.md` là tham chiếu nhận diện hình ảnh (hướng "Rạp tối").
- **Chế độ màu:** light và dark. Mặc định theo cài đặt hệ thống (`prefers-color-scheme`), đổi theo ngay khi hệ thống đổi. Nút chuyển giao diện ở header (cạnh menu tài khoản, khách cũng thấy) đổi Sáng ↔ Tối, không có lựa chọn "theo hệ thống": icon chỉ đích đến (đang sáng hiện mặt trăng, đang tối hiện mặt trời), tên truy cập nói hành động ("Chuyển sang giao diện tối" / "… sáng"). Lần bấm đầu lưu lựa chọn trên trình duyệt; từ đó không theo hệ thống nữa. Các tab khác đang mở đổi theo ngay. Trình duyệt chặn lưu trữ thì lựa chọn chỉ giữ trong phiên. Không có JS thì luôn sáng và ẩn nút. *(Đổi 02/11/2026; trước đó MVP không có công tắc.)* Màn quét cũng theo theme đang dùng; chỉ kết quả quét phủ màu cố định.
- **Email chỉ tới Owner.** Tài khoản Thành viên không có email: mọi cảnh báo về Sự kiện đến với họ qua `status-banner` và badge trên dashboard, theo quyền (FR-4).
- **Ngôn ngữ:** chỉ tiếng Việt (NFR-9). Tiền: số nguyên đồng, "300.000đ" (NFR-12). Giờ hiển thị theo giờ Việt Nam, kèm ngày đầy đủ ("Chủ nhật, 16/11/2026 · 07:00 – 17:00").
- **Hai loại tài khoản** *(09/12/2026)*: **Tài khoản Tickee** (Owner; đăng nhập bằng SĐT hoặc email; có thể là Owner của nhiều BTC, chuyển qua BTC switcher) và **Tài khoản Thành viên** (Owner tạo cho người làm cùng; thuộc đúng một BTC; đăng nhập bằng tên đăng nhập `tiền-tố.tên`; được gán vào từng Sự kiện với một tập quyền). Tài khoản Thành viên không có BTC switcher, không có dashboard cấp BTC và không dùng được ở BTC khác (FR-2).
- **Mức độ:** Consumer (Closed Beta với BTC và Người mua thật). Chuẩn a11y: WCAG 2.2 AA.
- **Hai rủi ro UX ưu tiên:** Minh bỏ ngang ở bước thanh toán → § Niềm tin khi thanh toán; Lan quét chậm ở cổng → § Check-in tại cổng.

## Information Architecture

### Công khai (không cần đăng nhập)

| Bề mặt | Đường dẫn / Vào từ | Mục đích |
|---|---|---|
| Landing BTC | `/` | Giới thiệu Tickee cho BTC; CTA "Đăng ký Closed Beta" (xem `landing-hero`) |
| Trang Sự kiện | `/e/{slug}` — link Zalo/Facebook | Xem Sự kiện, chọn Hạng vé + số lượng, "Mua" (FR-7, FR-8, FR-10) |
| Đăng nhập | Mở trang cần đăng nhập; CTA Landing | Một ô "Số điện thoại hoặc email" + ô mật khẩu (FR-1); chữ trên màn chỉ nhắc SĐT và email, ô vẫn nhận tên đăng nhập của Tài khoản Thành viên (đổi 29/12/2026; trước đó "SĐT, email hoặc tên đăng nhập"). "Quên mật khẩu?" mở đặt lại qua email, kèm dòng "Tài khoản do BTC cấp? Liên hệ BTC để đặt lại mật khẩu." Đăng nhập của Người mua theo lượt đồng bộ 01/12 |
| Checkout | Sau đăng nhập | Form mua vé một lần cho cả Đơn + tóm tắt Đơn (FR-9, FR-12) |
| Trang Đơn | `/orders/{code}` — sau khi gửi Đơn có phí; `returnUrl` khi Tingee đưa Người mua quay về; "Tiếp tục thanh toán" ở Vé của tôi | Chờ thanh toán: số tiền, đếm ngược 15 phút Giữ chỗ, BTC nhận tiền, nút "Thanh toán". Tự chuyển theo trạng thái máy chủ (FR-14, FR-16, FR-18) |
| Trang thanh toán của Tingee | Nút "Thanh toán" (redirect toàn trang) | Ngoài Tickee: Người mua trả tiền trên trang Tingee rồi được đưa về Trang Đơn (AD-6) |
| Thành công | Trang Đơn khi máy chủ báo đã thanh toán; hoặc gửi Đơn Sự kiện miễn phí | Hiện từng Vé + Mã QR vé (FR-11, FR-18, FR-22) |
| Hết hạn | Trang Đơn khi máy chủ báo `expired` | Báo chỗ đã trả lại, mời mua lại (FR-14) |
| Báo cáo Sự kiện | Link ở chân trang Sự kiện | Gửi báo cáo kèm lý do (FR-35) |
| Không tìm thấy | `/e/{slug}` sai, hoặc Sự kiện còn Nháp | Báo không tìm thấy Sự kiện |

Không có trang khám phá Sự kiện (PRD §10 — không phải chợ vé). Người mua luôn vào thẳng trang Sự kiện qua link.

### Người mua (đã đăng nhập)

| Bề mặt | Vào từ | Mục đích |
|---|---|---|
| Vé của tôi | Menu tài khoản; link trong email Vé; nút sau "Thành công" | Ba nhóm: Vé còn hiệu lực · Đơn đang chờ / "BTC đang kiểm tra thanh toán" (`order-card`) · Lịch sử (FR-22, FR-24) |
| Chi tiết Vé | Hàng Vé trong Vé của tôi; link Vé được chia sẻ (không cần đăng nhập, AD-29 — xem State Patterns › Chi tiết Vé qua link chia sẻ) | Mã QR vé, chia sẻ Vé bằng link/ảnh (FR-22), Social Ticket Card (FR-25, Should) |
| Tài khoản | Menu tài khoản | Tài khoản Tickee: không có thao tác tự xóa; yêu cầu xóa dữ liệu hoặc rút đồng ý gửi qua kênh liên hệ của Tingee (FR-38, 12/12/2026). Menu của Tài khoản Thành viên: xem IA › CTV. |

### BTC (dashboard)

Điều hướng hai cấp. Đầu sidebar là **BTC switcher** (FR-2).

*(06/12/2026, Epic 10.)* Cột "Ai thấy" ghi quyền cần có. **Owner thấy mọi bề mặt.** Thành viên Sự kiện chỉ thấy bề mặt của Sự kiện được giao mà họ có quyền ghi trong cột; bề mặt ghi "Owner" thì họ không thấy. Tên quyền: Sửa Sự kiện · Vòng đời Sự kiện · Xem Đơn · Xử lý "Cần xử lý" · Quản lý CTV · Soát vé (FR-4).

| Cấp | Bề mặt | Ai thấy | Mục đích |
|---|---|---|---|
| BTC | Sự kiện | Owner; Thành viên thấy danh sách chỉ gồm Sự kiện được giao | Danh sách Sự kiện + trạng thái; nút "Tạo Sự kiện" chỉ Owner (FR-7) |
| BTC | Cần xử lý (badge số) | Owner; Thành viên có Xử lý "Cần xử lý" | Hàng việc gộp. Thành viên chỉ thấy việc của Sự kiện họ có quyền này; badge đếm theo cùng phạm vi (FR-21) |
| BTC | Token | Owner | Số dư, hạn mức, ngưỡng, "mua thêm Token" (FR-34) |
| BTC | Thành viên | Owner | Danh sách Tài khoản Thành viên (`member-accounts`): tên hiển thị, tên đăng nhập, trạng thái (Hoạt động / Đã khóa / Tạm khóa đăng nhập), các Sự kiện đang gán. "Tạo tài khoản" (`member-account-form`); mỗi dòng có "Đặt lại mật khẩu", "Khóa" / "Mở khóa", "Gỡ tạm khóa" (khi đang tạm khóa), "Xóa" (FR-2, FR-4) |
| BTC | Tài khoản nhận tiền | Owner | Kết nối tài khoản Tingee, chọn, đặt mặc định và hủy liên kết tài khoản nhận tiền, URL IPN và hướng dẫn cấu hình (FR-5) |
| BTC | Cài đặt *(ẩn khỏi sidebar và Sheet "Thêm" từ 14/12/2026 — chưa có chức năng nào; route vẫn còn)* | Owner | Thông tin BTC (tên, kênh liên hệ SĐT/email hiện cho Người mua khi cần liên hệ BTC), trạng thái Closed Beta (FR-37), chuyển quyền Owner (FR-2) — *đang ẩn khỏi giao diện từ 14/12/2026 (Mason): API, trang nhận quyền và link đã gửi vẫn hoạt động; các trạng thái chuyển quyền bên dưới giữ để bật lại* |
| Sự kiện | Tổng quan | Xem Đơn | Doanh thu, check-in, Vé theo Hạng vé, `needs-action-card`, `recent-orders-block`, cảnh báo (FR-31) |
| Sự kiện | Đơn | Xem Đơn | Danh sách Đơn + câu trả lời form, bộ lọc "Cần xử lý", xuất CSV (FR-21, FR-31). Thao tác xử lý trong bộ lọc "Cần xử lý" cần thêm Xử lý "Cần xử lý" |
| Sự kiện | Hạng vé | Sửa Sự kiện | Giá, số suất, mở/đóng bán, giới hạn Vé/Đơn (FR-8, FR-12) |
| Sự kiện | Form mua | Sửa Sự kiện | Trường mặc định, câu hỏi riêng (FR-9; trường dựng sẵn khác ngoài phạm vi MVP) |
| Sự kiện | Check-in | Xem Đơn hoặc Quản lý CTV | Check-in real-time theo Hạng vé (Xem Đơn); gán Tài khoản Thành viên với quyền Soát vé và danh sách người soát vé (Quản lý CTV) (FR-26, FR-30) |
| Sự kiện | Thành viên | Owner | Gán Tài khoản Thành viên của BTC kèm bộ quyền, sửa quyền, thu hồi, khôi phục (FR-2) |
| Sự kiện | Cài đặt | Sửa Sự kiện, Vòng đời Sự kiện hoặc Owner | Ẩn / Hủy / "Kết thúc" sớm (Vòng đời Sự kiện); Google Sheets và tài khoản nhận tiền của Sự kiện chỉ Owner (FR-7, FR-32, FR-33) |
| — | Tạo Sự kiện (wizard 4 bước) | Owner | Thông tin → Hạng vé → Form mua → Xem trước & mở bán |
| — | Quét vé | Soát vé | Cùng màn quét của CTV (FR-27–FR-29) |

**Trang đích sau đăng nhập** của Tài khoản Thành viên, theo các Sự kiện còn quyền:
- **Không có Sự kiện nào:** `empty-state` "Bạn chưa được giao Sự kiện nào. Liên hệ BTC đã cấp tài khoản cho bạn." + "Đăng xuất".
- **Một Sự kiện:** vào thẳng tab đầu tiên có quyền (Tổng quan → Đơn → Hạng vé → Form mua → Check-in → Cài đặt); chỉ còn quyền Soát vé thì vào thẳng Màn quét.
- **Nhiều Sự kiện:** màn "Sự kiện được giao" — danh sách `event-card` (tên, ngày giờ, tóm tắt quyền "Soát vé" / "Quản lý Sự kiện" / "Tùy chọn"); đang diễn ra xếp đầu, rồi sắp diễn ra, rồi đã kết thúc còn ân hạn. Chạm một Sự kiện chỉ có Soát vé → Màn quét; Sự kiện khác → tab đầu tiên có quyền. Người chỉ có Soát vé thấy đúng màn này, không có sidebar hay `bottom-tab-bar`.

**BTC switcher** chỉ có ở Tài khoản Tickee, liệt kê các BTC mà người đó là Owner. Tài khoản Thành viên đổi Sự kiện bằng danh sách "Sự kiện được giao" ở đầu sidebar (hoặc trong "Thêm" trên điện thoại).

"Cần xử lý" có ở **hai cấp**: mục riêng ở sidebar (gộp mọi Sự kiện, badge số) và bộ lọc theo Sự kiện trong tab Đơn. `[ASSUMPTION]` hàng gộp cấp BTC vượt phạm vi FR-31 (dashboard theo từng Sự kiện) — đây chỉ là hàng việc, không phải báo cáo gộp; cần PM xác nhận (Open Questions #5).

Điều hướng: ≥ `lg` dùng `dashboard-sidebar`; < `md` dùng `bottom-tab-bar` (Sự kiện · Cần xử lý · Quét vé · Thêm); `md`–`lg`: xem Responsive & Platform. "Thêm" mở `Sheet` chứa Token, Thành viên, Tài khoản nhận tiền, Cài đặt *(ẩn từ 14/12/2026)*, BTC switcher (Owner) hoặc danh sách Sự kiện được giao (Tài khoản Thành viên). Mục và tab người dùng không có quyền bị **ẩn** (không hiện rồi khóa); `bottom-tab-bar` của Thành viên Sự kiện chỉ còn các mục họ có quyền, ít nhất là "Sự kiện".

### CTV

| Bề mặt | Vào từ | Mục đích |
|---|---|---|
| Đăng nhập lần đầu | Tên đăng nhập và mật khẩu BTC gửi riêng (vd. Zalo) | Đăng nhập → vào thẳng Màn quét của Sự kiện được giao (FR-26) |
| Màn quét | Sau đăng nhập; màn "Sự kiện được giao" khi được giao nhiều Sự kiện | Quét Mã QR vé (FR-27, FR-28). Header có tên Sự kiện (chạm để về "Sự kiện được giao" khi có nhiều hơn một) và menu tài khoản |
| Tra tay | Nút "Tra tay" trên Màn quét | Tìm Vé, check-in tay (FR-29) |
| Hết quyền | Tự động khi Sự kiện kết thúc hoặc bị hủy, khi quyền bị thu hồi, hoặc khi tài khoản bị khóa | Báo hết quyền soát vé (FR-26) |
| Menu tài khoản | Header (dashboard và Màn quét) | Tên hiển thị, tên đăng nhập, nút chuyển giao diện, "Đăng xuất". Không có đổi mật khẩu, xóa tài khoản hay rời Sự kiện (FR-2). |

CTV là Thành viên Sự kiện chỉ có quyền Soát vé: không thấy bất kỳ bề mặt nào khác của Sự kiện hay BTC (NFR-7). Owner và Thành viên khác có quyền Soát vé dùng cùng Màn quét và Tra tay.

### Người nhận quyền Owner

| Bề mặt | Vào từ | Mục đích |
|---|---|---|
| Nhận quyền Owner | Link trong email chuyển quyền Owner | Hiện tên BTC và hậu quả → "Nhận quyền Owner" bằng Tài khoản Tickee có đúng email → vào dashboard BTC (FR-2). Tài khoản Thành viên không nhận được |
| Mở link khi đang đăng nhập bằng tài khoản khác | Link chuyển quyền | Tài khoản Thành viên, hoặc Tài khoản Tickee khác email: "Link này dành cho tài khoản có email {email che một phần}. Đăng xuất rồi đăng nhập bằng tài khoản đó." + "Đăng xuất". Không lộ tên BTC. |

### Quản trị Tingee (nội bộ)

Duyệt Closed Beta · Báo cáo vi phạm · Khóa/mở khóa Sự kiện hoặc BTC · Hủy Sự kiện đang bị khóa · Yêu cầu dữ liệu (FR-35, FR-37, FR-38). Spine-only.

## Voice and Tone

Giọng thương hiệu và tư thế hình ảnh nằm ở `DESIGN.md`. Đây là microcopy. Thuật ngữ PRD giữ nguyên văn (Sự kiện, Hạng vé, Đơn, Vé, Mã QR vé, link thanh toán, Giữ chỗ, Cần xử lý, Vé của tôi…).

**Với Người mua** — thân thiện, xưng "bạn", ngắn gọn. Không dùng thuật ngữ kỹ thuật: IPN, `orderId`, Gateway, Đối soát bù, Token không bao giờ xuất hiện với Người mua.

| Nên | Không nên |
|---|---|
| "Vé của bạn đã sẵn sàng!" | "Giao dịch đã được xử lý thành công." |
| "Còn 12 vé" | "Số lượng còn lại: 12" |
| "Hết vé" | "Hạng vé không khả dụng" |
| "Tiền chuyển thẳng cho CLB ABC" | "Thanh toán qua cổng Tickee" |
| "Đang chờ thanh toán — vé sẽ tự hiện khi BTC nhận được tiền." | "Vui lòng chờ hệ thống xác nhận IPN." |
| "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại." | "Chưa nhận được thanh toán. Vui lòng thử lại." |
| "Đang xác nhận thanh toán. Nếu bạn đã trả, vé sẽ tự hiện." | "Hết hạn" khi máy chủ chưa báo hết hạn |
| "Hạng vé Đôi nam vừa hết. Bạn chọn lại nhé." | "Lỗi 409: tạo Đơn thất bại." |
| "BTC đang kiểm tra thanh toán" | "Đơn đang ở trạng thái Cần xử lý" |
| "Tickee không giữ tiền của bạn" | Hứa hẹn về hoàn tiền (Tickee không xử lý hoàn tiền) |

**Với BTC** (dashboard) — ngắn, nghiệp vụ, ít lời, động từ rõ ràng. Dùng đủ thuật ngữ PRD.

| Nên | Không nên |
|---|---|
| "Mở bán" · "Ẩn" · "Kết thúc" · "Hủy Sự kiện" | "Bắt đầu hành trình bán vé của bạn 🎉" |
| "3 mục Cần xử lý" | "Bạn có 3 việc đang chờ xử lý nè!" |
| "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ" | "Có vấn đề với thanh toán này" |
| "Thiếu chính sách hoàn vé — chưa mở bán được." | "Ôi, có lỗi rồi!" |
| "Đã ghép giao dịch vào Đơn TK8F3Q2AXM. Đã phát 2 Vé." | "Thành công!" |
| "Chờ duyệt Closed Beta" | "Tài khoản đang chờ" |
| "Khóa tài khoản" / "Đã khóa" (Owner khóa Tài khoản Thành viên) | "Bị khóa" (dành cho Sự kiện/BTC do Quản trị Tingee khóa) |
| "Tạm khóa đăng nhập" / "Gỡ tạm khóa" (sai mật khẩu nhiều lần) | "Gỡ khóa" (dễ lẫn với "Mở khóa") |

Copy cho Tài khoản Thành viên gọi người cấp quyền là "BTC" (vd. "Nhờ BTC liên kết tài khoản nhận tiền."); "Owner" chỉ dùng trong copy cho Owner.

**Với CTV** — mệnh lệnh ngắn, đọc trong một cái liếc: "Thành công", "Đã check-in", "Vé không hợp lệ", "Chạm để quét tiếp", "Mất kết nối — chưa quét được".

**Landing BTC** — câu lợi ích ngắn; trang nói đủ các giá trị: tiền về thẳng tài khoản (hero), tạo trong vài phút và tự khớp giao dịch (demo, số liệu), soát vé bằng điện thoại. Số liệu chỉ ghi điều sản phẩm làm thật, không hứa mức phí *(14/12/2026)*.

## Component Patterns

Hành vi. Spec hình ảnh ở `DESIGN.md` › Components (hoặc mặc định shadcn khi kế thừa); nhóm theo bề mặt, cùng tên nhóm với DESIGN. Minh họa: [Màn quét](mockups/key-checkin.html) (`scanner-viewport`, `scan-result-overlay`, `offline-banner`, `manual-lookup`) · [Thành công & Vé của tôi](mockups/key-success-ticket.html) (`ticket-card`, `order-card`) · [Tổng quan Sự kiện](mockups/key-dashboard-event.html) (`dashboard-sidebar`, `bottom-tab-bar`, `stat-card`, `status-banner`) · [Hướng D · Rạp tối](mockups/directions-2.html) (`event-hero`, `ticket-tier-row`, `purchase-bar`; phần QR thanh toán của mock này đã cũ, chưa có mock cho `payment-summary`).

### Dùng chung

| Component | Dùng ở | Quy tắc hành vi |
|---|---|---|
| `button-primary` | Thanh mua vé, stage, sidebar, landing | Một nút chính mỗi màn. Bấm → trạng thái loading (spinner trong nút, giữ nguyên độ rộng, chặn bấm lặp) cho mọi thao tác gọi mạng. Không bao giờ disable mà không có lý do hiển thị gần đó. |
| `button-primary-on-light` | Form dashboard, Checkout nền sáng, Tra tay, `order-card` | Hành vi như `button-primary`. Ở dark mode luôn hiển thị như `button-primary` (coral, chữ mực) — quy tắc chung ở `DESIGN.md` › Nút. |
| `button-secondary` | "Chia sẻ Vé", "Tra tay", "Thử lại" | Hành động phụ; không bao giờ đứng một mình làm hành động chính. |
| `button-destructive` | "Hủy Sự kiện", "Từ chối", "Thu hồi", "Xóa tài khoản", "Khóa tài khoản" (Khóa có `Dialog` vì đăng xuất người khác ngay) | Luôn qua `Dialog` xác nhận nêu hậu quả cụ thể ("Mọi Vé sẽ bị vô hiệu. Email gửi tới 48 Người mua."). "Hủy Sự kiện" yêu cầu gõ tên Sự kiện `[ASSUMPTION]`. |
| `stage-block` | Hero, Trang Đơn (`payment-summary`), stat-card | Không tương tác tự thân; chỉ chứa nội dung/nút. |
| `event-card` | Danh sách Sự kiện (dashboard), lịch sử Vé của tôi | Chạm cả hàng → vào Sự kiện (dashboard: tab Tổng quan). *Trang chủ BTC (14/12/2026):* lưới thẻ chia nhóm **Sắp diễn ra** (đã đăng, chưa kết thúc, kể cả Ẩn/tạm ngừng bán; ngày diễn ra gần nhất trước) · **Nháp** · **Đã kết thúc** (gồm đã hủy; mới nhất trước; thu gọn sau nút "Hiện"/"Ẩn" có `aria-expanded`, mở sẵn khi là nhóm duy nhất); nhóm trống ẩn. Đếm ngược theo ngày lịch giờ Việt Nam. Hai lối tắt nằm ngoài link của thẻ: "Sao chép link bán vé" → toast "Đã sao chép"; "Xem trang công khai" mở `/e/{slug}` ở tab mới; nút có nhãn truy cập kèm tên Sự kiện. Số liệu bán (đã bán/sức chứa, doanh thu) chỉ hiện với Sự kiện người xem được xem Đơn; đang tải hoặc lỗi thì thẻ không có phần đó (không skeleton, không báo lỗi). |
| `status-badge` | Mọi nơi | Không tương tác; luôn có chữ. |
| `status-banner` | Trang Sự kiện (dưới stage), Dashboard (đầu vùng nội dung) | Banner chặn bán hoặc mức danger không đóng được; banner mang tính thông tin có nút đóng. Mỗi banner tối đa một hành động (vd. "Liên kết ngay", "Mua thêm Token", "Kết nối lại Google Sheets"). Hiện tối đa 2; còn lại gộp "+N thông báo". Quy tắc đóng, chồng và thứ tự: § Thứ tự ưu tiên `status-banner` (dưới). Banner đổi nội dung được thông báo `aria-live="polite"`. Người mua chỉ thấy banner trạng thái Sự kiện, không bao giờ thấy banner hệ thống BTC. |
| `empty-state` | Mọi danh sách trống | Một câu nêu tình trạng + tối đa một hành động. |
| `otp-input` | Đặt lại mật khẩu (Tài khoản Tickee có email) | 6 ô; dán cả mã vào ô đầu tự điền đủ; `autocomplete="one-time-code"`; đủ 6 số tự gửi. |
| `Sonner` (toast, shadcn) | Mọi nơi | Phản hồi sau thao tác; không dùng toast cho lỗi chặn luồng (lỗi chặn hiển thị tại chỗ). |

### Người mua

| Component | Dùng ở | Quy tắc hành vi |
|---|---|---|
| `event-hero` | Trang Sự kiện | Địa điểm chạm được → mở bản đồ `[ASSUMPTION]`. Nút chia sẻ dùng Web Share API, fallback sao chép link. |
| `ticket-tier-row` | Trang Sự kiện | Tình trạng chỗ cập nhật khi tải trang và khi quay lại tab; số chính xác "Còn N vé" (FR-10). Hạng vé không bán được thì không chọn được; stepper ẩn. |
| `quantity-stepper` | Trong `ticket-tier-row` | Bắt đầu ở 0. "+" bị chặn tại min(số còn lại, giới hạn Vé/Đơn còn lại của cả Đơn) — kèm dòng giải thích ("Tối đa 4 vé mỗi Đơn"). Một Đơn có thể gồm nhiều Hạng vé (FR-12). Giữ nguyên lựa chọn qua bước đăng nhập (FR-3). |
| `purchase-bar` | Trang Sự kiện, Checkout | Dính đáy, luôn thấy. Tổng cập nhật tức thì khi đổi số lượng. Chưa chọn vé → nút disabled + nhắc "Chọn vé để tiếp tục". Sự kiện miễn phí: tổng "Miễn phí", nút "Đăng ký" thay "Mua"; Checkout vẫn có form mua, nút "Gửi Đơn" `[ASSUMPTION]` (nhãn). |
| `tickee-referral-line` (dòng giới thiệu Tickee) | Chân trang Sự kiện, email Vé | FR-36 (Could): một dòng + link tới `/`; không chặn, không che nội dung. Có thể hoãn nếu thiếu thời gian. |

### Thanh toán & Vé

| Component | Dùng ở | Quy tắc hành vi |
|---|---|---|
| `payment-summary` | Trang Đơn (Chờ thanh toán) | Stage chứa số tiền, `countdown-chip`, mã Đơn. Nút chính "Thanh toán" mở link Gateway bằng **redirect toàn trang** (không popup, không Deep Link); đang tạo link → spinner trong nút. Không tự hiển thị mã QR thanh toán; không có nút "Tôi đã chuyển khoản". Trạng thái lấy qua REST + realtime, không tin tham số trên URL quay về; thanh toán được xác nhận → tự chuyển "Thành công" (FR-16, FR-18, AD-6, AD-17). |
| `countdown-chip` | Trang Đơn, `order-card` | Đếm tới hạn link theo `serverNow` (không theo đồng hồ máy). Về 0 mà Đơn vẫn chờ → "Đang xác nhận thanh toán", **không** tự chuyển Hết hạn; chỉ hiện Hết hạn khi máy chủ báo (AD-4). Không nhấp nháy. |
| `recipient-trust-block` | Trang Đơn | Tĩnh; hiện "Tiền chuyển thẳng cho {BTC}" kèm tên chủ tài khoản và ngân hàng của tài khoản nhận tiền của Đơn, ngay khi màn mở. Trang Tingee hiển thị tên người nhận nào đang chờ Tingee trả lời (Architecture Open Questions); có câu trả lời thì chỉnh copy cho khớp. |
| `reassurance-line` | Trang Đơn | Xuất hiện thay dòng "Đang chờ thanh toán" sau một khoảng chờ (`[ASSUMPTION]` ~2 phút, khớp mốc Đối soát bù FR-20 — Open Questions #14); copy ở State Patterns › Chờ lâu. Thông báo cho trình đọc màn hình (`aria-live="polite"`). |
| `ticket-card` | Thành công, Chi tiết Vé | Mở Chi tiết Vé → giữ màn hình không tối bằng Screen Wake Lock nếu trình duyệt cho phép (không có API chỉnh độ sáng; spec 3.9). Chia sẻ từng Vé bằng link hoặc ảnh (FR-22). |
| `social-ticket-card` | Chi tiết Vé (nút "Tải ảnh Story") | Tạo ảnh tại chỗ rồi lưu/chia sẻ qua Web Share API (fallback tải ảnh). Ảnh **không bao giờ chứa Mã QR vé** hay thông tin check-in được (FR-25). Chỉ hiện với Vé hợp lệ; Vé Đã hủy không có nút `[ASSUMPTION]`. Đang tạo ảnh → spinner trong nút; lỗi → toast "Chưa tạo được ảnh. Thử lại." `[ASSUMPTION]`. |
| `order-card` | Vé của tôi › Đơn đang chờ | Chờ thanh toán: đếm ngược theo `serverNow`; "Tiếp tục thanh toán" mở Trang Đơn của đúng Đơn đó (không tạo Đơn mới); về 0 → "Đang xác nhận thanh toán", rời nhóm chờ khi máy chủ báo Hết hạn hoặc Đã thanh toán. "BTC đang kiểm tra thanh toán": không hành động chính, hiện kênh liên hệ BTC (SĐT, email BTC đã nhập). Đã hủy: hiện kênh liên hệ BTC. Không bao giờ có QR. Tự cập nhật khi trạng thái Đơn đổi (Đơn được duyệt → thành Vé trong nhóm hiệu lực). |

### Màn quét

| Component | Dùng ở | Quy tắc hành vi |
|---|---|---|
| `scanner-viewport` | Màn quét | Camera chạy liên tục; nhận QR → khóa quét cho tới khi kết quả đóng (chống đọc lặp cùng mã). Kết quả < 1s (NFR-2). |
| `scan-result-overlay` | Màn quét | Xanh: tự đóng sau ~1.5s, quay về quét. Đỏ: giữ tới khi CTV chạm (bất kỳ đâu). Đỏ phát âm thanh cảnh báo (FR-27). Xem "Check-in tại cổng". |
| `offline-banner` | Màn quét | Hiện ngay khi mất mạng; camera tạm dừng, khung ngắm hiện "Camera tạm dừng · tự thử lại"; tự thử lại; tự ẩn khi có mạng. Không đóng tay được. Nút "Tra tay" vẫn hiện (giữ vị trí ổn định), nhưng tra tay cũng cần mạng — không có check-in offline. |
| `manual-lookup` | Tra tay | Một ô tìm theo **SĐT hoặc email** của Người mua (đúng FR-29); nhãn luôn hiển thị: "SĐT hoặc email Người mua". Thêm tìm theo tên hoặc vài số cuối SĐT là `[ASSUMPTION]` chờ PM/Architecture (Open Questions #3); nếu được duyệt, nhãn đổi thành "Tên, SĐT/email hoặc số cuối SĐT". Kết quả hiện ngay khi gõ (debounce ~200ms `[ASSUMPTION]`), chỉ trong Sự kiện được giao; mỗi hàng chỉ có tên, Hạng vé, trạng thái check-in và nút "Check-in" — hàng "Đã check-in" không có nút; check-in tay vẫn một lần, ghi người thực hiện (FR-29). Không bao giờ hiện Mã QR vé. |

### Dashboard

| Component | Dùng ở | Quy tắc hành vi |
|---|---|---|
| `dashboard-sidebar` | Dashboard ≥ `lg` | BTC switcher đầu sidebar: đổi BTC → về danh sách Sự kiện của BTC đó; chọn một "Sự kiện được giao" → vào Sự kiện đó. Mục người dùng không có quyền bị ẩn. |
| `bottom-tab-bar` | Dashboard < `md` | Owner: 4 mục cố định. Tài khoản Thành viên: chỉ các mục có quyền; một mục duy nhất thì ẩn thanh; badge số ở "Cần xử lý" cập nhật real-time. "Quét vé" mở Màn quét của Sự kiện đang chọn; nếu nhiều Sự kiện đang diễn ra → chọn Sự kiện trước `[ASSUMPTION]`. |
| `stat-card` | Tổng quan, Check-in | Số check-in cập nhật liên tục không reload (FR-30); doanh thu chỉ tính Đơn Đã thanh toán (FR-31). |
| `needs-action-card` (thẻ Cần xử lý) | Tổng quan Sự kiện | Số mục Cần xử lý của Sự kiện, cập nhật real-time; link "Mở tab Đơn, lọc Cần xử lý" → tab Đơn với bộ lọc "Cần xử lý" bật sẵn. |
| `recent-orders-block` (khối "Đơn gần đây") | Tổng quan Sự kiện | 5 Đơn mới nhất mọi trạng thái, tự cập nhật như tab Đơn (Đơn mới hiện đầu khối, không reload); "Xem tất cả Đơn" → tab Đơn. Chỉ là lối tắt — danh sách đầy đủ, bộ lọc và xuất CSV vẫn ở tab Đơn. |
| `revenue-chart` (biểu đồ "Doanh thu theo ngày") *(14/12/2026)* | Dashboard thống kê BTC | Rê chuột trên vùng vẽ: ngày được chọn theo vị trí ngang của con trỏ (lướt qua khe giữa hai cột không bị chớp), cột của ngày đó đậm lên kèm dải nền mờ. Tooltip nổi cạnh con trỏ và đi theo con trỏ: mặc định ở bên phải, lật sang trái khi bên phải không đủ chỗ và bên trái rộng hơn; theo chiều dọc luôn nằm trong vùng vẽ. Chuột rời vùng vẽ thì tooltip mờ dần tại chỗ. Trên màn cảm ứng: chạm hoặc kéo để chọn ngày; tooltip vẫn hiện sau khi nhấc tay, tới lần chạm sau. Câu nhắc "Rê chuột hoặc chạm vào cột để xem từng ngày." luôn hiện dưới tiêu đề. Hình và tooltip ẩn với trình đọc màn hình; bảng dữ liệu ẩn (mỗi ngày một hàng) thay cho hình. |
| `wizard-stepper` | Tạo Sự kiện | 4 bước; quay lại bước trước không mất dữ liệu. Bước "Xem trước & mở bán" liệt kê mọi điều kiện còn thiếu theo `publishReadiness` (chính sách hoàn vé, BTC không bị khóa; với Hạng vé có phí: Closed Beta, liên kết tài khoản, giá ≥ 2.000đ — AD-34) với link sửa nhanh; "Mở bán" chỉ bật khi đủ. Có thể "Lưu nháp" ở mọi bước. Tự lưu nháp: `[ASSUMPTION]`. |
| `needs-action-row` | Cần xử lý (tab Đơn chỉ lọc và xem Đơn Cần xử lý, không có thao tác; lệch có chủ đích, Story 6.1, Mason chốt 26/11/2026) | Mở → `Sheet` chi tiết: giao dịch, Đơn liên quan, nhật ký. Thao tác theo loại (Story 4.4): "Lệch số tiền" / "Thanh toán mồ côi" → duyệt tay phát Vé (chỉ khi còn chỗ) hoặc từ chối; "Giao dịch chưa khớp" → ghép với một Đơn hết hạn hoặc Cần xử lý cùng số tiền; "Thanh toán trùng" và giao dịch không ghép → "Đã hoàn tay" hoặc "Bỏ qua" (lý do bắt buộc); Đơn đã hủy mà khách đã trả → "Đã hoàn tay" (FR-21). Sau thao tác: hàng rời hàng đợi + toast nêu kết quả. |
| `checkin-progress` | Tab Check-in | Theo từng Hạng vé, real-time. Phần số liệu cần Xem Đơn. Dưới đó, cần Quản lý CTV: ô chọn Tài khoản Thành viên của BTC chưa được gán vào Sự kiện này (tìm theo tên hiển thị hoặc tên đăng nhập) + nút "Gán soát vé", rồi danh sách người chỉ có quyền Soát vé, mỗi người có "Thu hồi" hoặc "Khôi phục" (FR-26). Thành viên có quyền khác không hiện ở đây và không chọn được; Owner quản lý họ ở tab Thành viên. Chưa có tài khoản nào để gán: Owner thấy link "Tạo Tài khoản Thành viên"; người có Quản lý CTV thấy "Nhờ BTC tạo tài khoản." Mọi tài khoản đã được gán: "Mọi tài khoản của BTC đã có trong Sự kiện này." Người có Quản lý CTV chỉ thấy tên hiển thị và tên đăng nhập trong ô chọn. Sau mốc kết thúc: ô chọn và "Gán soát vé" ẩn, thay bằng "Sự kiện đã kết thúc — không gán thêm người soát vé." |
| `event-members` *(06/12/2026; 09/12/2026)* | Tab Thành viên của Sự kiện (Owner) | Ô chọn (`Combobox`) gồm mọi Tài khoản Thành viên chưa xóa của BTC, tìm theo tên hiển thị hoặc tên đăng nhập; tài khoản đã có dòng ở Sự kiện này hiện chữ phụ "Đã gán · {bộ quyền}" (chọn → mở "Sửa quyền") hoặc "Đã thu hồi" (nút đổi thành "Khôi phục với quyền này"); tài khoản đã khóa hiện badge neutral "Đã khóa", vẫn gán được, kèm "Mở khóa ở trang Thành viên để người này đăng nhập được." Chọn bộ quyền bằng nhóm radio "Quản lý Sự kiện" · "Soát vé" · "Tùy chọn"; "Tùy chọn" mở nhóm checkbox sáu quyền, mỗi quyền một dòng mô tả ngắn; phải chọn ít nhất một; nút "Gán". Danh sách thành viên: tên hiển thị, tên đăng nhập, quyền (`status-badge` neutral), trạng thái; trạng thái: không badge (đang có quyền) · "Đã thu hồi" · "Hết quyền" · "Tài khoản đã khóa" (đều neutral); Sự kiện đã kết thúc thì mỗi dòng có chữ phụ "Còn quyền tới {ngày}". Mỗi dòng có "Sửa quyền" (mở `Dialog` cùng nhóm radio + checkbox như form gán), "Thu hồi" hoặc "Khôi phục". "Thu hồi" mở `Dialog`: "Thu hồi {tên} khỏi {Sự kiện}? Người này mất quyền ngay ở thao tác kế tiếp. Khôi phục được sau, khi Sự kiện chưa quá thời hạn." với "Giữ lại" và "Thu hồi". Sau mốc kết thúc, radio "Soát vé" và checkbox Soát vé, Quản lý CTV tắt kèm lý do; sau ân hạn cả form gán ẩn: "Đã quá thời hạn cấp quyền cho Sự kiện này." Dùng lại `Dialog`, `status-badge`, `empty-state`; không thêm thành phần vào DESIGN.md. |
| `member-accounts` *(09/12/2026)* | Thành viên (cấp BTC, Owner) | Bảng (< `md`: danh sách thẻ): tên hiển thị, tên đăng nhập (font mono, nút "Sao chép"), trạng thái `status-badge` (Hoạt động: không badge; Đã khóa: neutral; Tạm khóa đăng nhập: warning), các Sự kiện đang gán (bấm mở tab Thành viên của Sự kiện đó). Thao tác mỗi dòng trong `DropdownMenu`: "Đặt lại mật khẩu", "Khóa" / "Mở khóa", "Gỡ tạm khóa" (chỉ khi đang tạm khóa), "Xóa" (mục destructive). Đầu bảng: "Tạo tài khoản", dòng "Tiền tố tên đăng nhập: clbabc (không đổi được)", ô tìm theo tên hiển thị hoặc tên đăng nhập, bộ lọc trạng thái (Tất cả · Đã khóa · Tạm khóa đăng nhập), bộ đếm đọc thành "Đã dùng {n} trên 200 tài khoản" (từ 180 dùng màu warning kèm chữ). Cột Sự kiện đang gán chỉ gồm dòng còn quyền. Nút mở menu có `aria-label="Thao tác cho {tên đăng nhập}"`; "Xóa" là mục destructive cuối menu, tách bằng separator; đóng `Dialog` thì focus về nút menu, xóa xong focus tới dòng kế tiếp hoặc tiêu đề bảng. |
| `member-account-form` *(09/12/2026)* | `Dialog` "Tạo tài khoản" | Trường: tiền tố BTC (chỉ hiện ở lần tạo đầu, gợi ý từ tên BTC, ghi rõ "Không đổi được sau này"), phần tên, tên hiển thị, mật khẩu (theo luật FR-1, nút "Tạo mật khẩu" sinh mật khẩu đạt luật). Chữ hướng dẫn luôn hiện (gắn `aria-describedby`): tiền tố "3–16 ký tự, bắt đầu bằng chữ cái"; phần tên "2–32 ký tự: chữ thường không dấu, số, - hoặc _"; luật mật khẩu FR-1. Từ lần tạo thứ hai, tiền tố là phần cố định "clbabc." trước ô phần tên. Chữ hoa và chữ có dấu được chuẩn hóa khi rời ô ("Lân" → "lan"); khoảng trắng và ký tự khác báo lỗi tại ô; bản xem trước tên đăng nhập `clbabc.lan` cập nhật khi rời ô. Ô mật khẩu `autocomplete="new-password"`, hiện chữ mặc định, có nút "Ẩn/Hiện mật khẩu" (`aria-pressed`); "Tạo mật khẩu" điền ô, tránh ký tự dễ nhầm (l, 1, I, O, 0), báo `aria-live` "Đã tạo mật khẩu mới." Ô phần tên `autocomplete="off"`. Không có checkbox xác nhận và không hỏi mật khẩu Owner *(11/12/2026: Mason bỏ ô tích "Tôi đã báo người dùng tài khoản…" và bước "Nhập mật khẩu để tiếp tục")*: "Tạo" đi thẳng tới bước kết quả, là **bước trong cùng `Dialog`**, không mở `Dialog` thứ hai. Bước kết quả: tiêu đề "Đã tạo {tên đăng nhập}" (nhận focus); tên đăng nhập và mật khẩu (font mono) **lấy từ form trên máy Owner**; nút "Sao chép tên đăng nhập", "Sao chép mật khẩu", "Sao chép cả tên đăng nhập và mật khẩu" (gồm tên đăng nhập, mật khẩu và URL đăng nhập, mỗi thứ một dòng); nhãn nút đổi "Đã sao chép" 2 giây; clipboard bị chặn → tự chọn chữ kèm "Chưa sao chép được — chọn và sao chép tay." Nhắc "Mật khẩu chỉ hiện một lần. Gửi riêng cho từng người, không gửi vào nhóm chung." Đóng bằng "Xong"; Esc hay bấm ra ngoài khi chưa sao chép gì thì lần đầu hiện cảnh báo tại chỗ "Bạn chưa sao chép mật khẩu. Đóng rồi sẽ không xem lại được." Lỗi mạng khi gửi: "Chưa tạo được tài khoản. Kiểm tra kết nối rồi thử lại." + "Thử lại", giữ dữ liệu; thử lại không tạo tài khoản thứ hai (AD-30). Tải lại trang trước khi thấy kết quả → tài khoản vẫn có trong danh sách, Owner dùng "Đặt lại mật khẩu". Dùng lại `Dialog`, `status-badge`, `empty-state`. |

**Bố cục Tổng quan Sự kiện** (đã chốt; minh họa: [Tổng quan Sự kiện](mockups/key-dashboard-event.html)):

- `status-banner` warning "Token dưới ngưỡng" (khi có) ở đầu vùng nội dung, trên các khối số liệu.
- Hàng số liệu: hai `stat-card` (doanh thu; check-in đã vào / tổng) + `needs-action-card` cạnh bên — nhãn "Cần xử lý", giá trị "2 mục Cần xử lý", link "Mở tab Đơn, lọc Cần xử lý".
- `recent-orders-block`: tiêu đề + link "Xem tất cả Đơn" bên phải; bảng 5 Đơn mới nhất: Mã Đơn · Người mua · Vé · Số tiền · Trạng thái (Đơn Cần xử lý kèm dòng loại, vd. "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ") · Thời gian. < `md`: danh sách thẻ như bảng Đơn.
- Bảng Vé theo Hạng vé: đã bán · đang giữ chỗ · còn lại / sức chứa. Không có cột doanh thu theo Hạng vé như mockup, vì `paid_amount` là của cả Đơn và không chia được khi duyệt tay lệch tiền (lệch có chủ đích, Story 6.2).

### Landing

| Component | Dùng ở | Quy tắc hành vi |
|---|---|---|
| `landing-hero` | `/` | CTA "Đăng ký Closed Beta" dẫn tới form đăng ký (tạo Tài khoản Tickee và BTC cùng lúc, FR-1) rồi vào dashboard → banner "Chờ duyệt Closed Beta". Không có form đăng ký riêng. CTA lặp lại ở section cuối trang. Đã đăng nhập và đã có BTC → CTA đổi thành "Vào dashboard" `[ASSUMPTION]`. |
| `product-demo` | `/` "Cách hoạt động" | 4 tab (Tạo Sự kiện · Trang bán vé · Doanh thu · Soát vé) theo mẫu ARIA tabs: mũi tên trái/phải vòng quanh, Home/End, chỉ tab đang chọn có trong thứ tự Tab. Tự chuyển tab mỗi 6 giây kèm thanh tiến độ; tạm dừng khi rê chuột hoặc focus trong khối (WCAG 2.2.2), dừng hẳn khi người dùng bấm hoặc chọn tab bằng phím, và không tự chuyển khi bật giảm chuyển động. Khung minh họa `aria-hidden`; nội dung đọc được nằm ở tiêu đề và danh sách bên trái. Không JS: hiện tab đầu. *(14/12/2026)* |
| `landing-marquee` | `/` dưới hero | Danh sách "Phù hợp với" đọc được một lần (bản lặp để chạy vòng `aria-hidden`); rê chuột → dừng. Giảm chuyển động → hàng tĩnh, xuống dòng, không bản lặp. *(14/12/2026)* |
| Hiện dần khi cuộn | Section landing | Chỉ khối còn nằm dưới màn hình lúc tải mới ẩn rồi hiện khi cuộn tới; không JS hoặc giảm chuyển động → hiện ngay. *(14/12/2026)* |

### Thứ tự ưu tiên `status-banner`

- **Đóng được hay không**: banner danger và banner chặn bán (Bị khóa, Đã hủy, Closed Beta bị thu hồi, chạm hạn mức Token, key Tingee không còn dùng được, chưa liên kết tài khoản nhận tiền) **không đóng được**. Banner warning/neutral mang tính thông tin (Token dưới ngưỡng, Google Sheets) có nút đóng; đóng rồi thì ẩn tới phiên sau hoặc tới khi trạng thái đổi `[ASSUMPTION]`.
- **Chồng nhiều banner**: hiện tối đa 2 banner theo thứ tự dưới; còn lại gộp thành dòng "+N thông báo" mở `Sheet` danh sách. `offline-banner` của Màn quét không tính vào giới hạn này.
- **Thứ tự** `[ASSUMPTION]` (đề xuất, cao → thấp — Open Questions #7):
  1. BTC hoặc Sự kiện Bị khóa
  2. Đã hủy
  3. Closed Beta bị thu hồi
  4. Token chạm hạn mức (Tạm ngừng bán) / Key Tingee không còn dùng được
  5. Chưa liên kết tài khoản nhận tiền
  6. "Chờ duyệt Closed Beta"
  7. Ẩn / Tạm ngừng bán
  8. Mất quyền Google Sheets
  9. Token dưới ngưỡng
  10. Đã kết thúc

## State Patterns

### Trang Sự kiện & mua vé

Minh họa: [Trang Sự kiện](mockups/directions-2.html) (mục "Hướng D · Rạp tối").

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Tải lần đầu | Trang Sự kiện | `Skeleton` theo bố cục stage + 2 thẻ Hạng vé; mục tiêu < 2s trên 4G (NFR-1). |
| Không tìm thấy (slug sai / Sự kiện Nháp) | Không tìm thấy | `empty-state` "Không tìm thấy Sự kiện này. Kiểm tra lại link BTC gửi bạn." Không có nút khám phá; Sự kiện Nháp trả cùng trạng thái, không lộ là có tồn tại `[ASSUMPTION]`. |
| Hạng vé đang bán | `ticket-tier-row` | "Còn N vé" chính xác (FR-10). Sắp hết (≤ 10 vé còn lại): chữ `{colors.brand-text}` đậm. |
| "Hết vé" / "Chưa mở bán" / "Đã đóng bán" | `ticket-tier-row-unavailable` | Nhãn thay stepper; "Chưa mở bán" kèm giờ mở (FR-8). |
| Mọi Hạng vé hết | Trang Sự kiện | `purchase-bar` thay bằng thông báo "Hết vé"; nút ẩn. |
| "Tạm ngừng bán" | Trang Sự kiện | Banner warning dưới stage; stepper và "Mua" tắt (FR-15, FR-37). |
| Ẩn | Trang Sự kiện | Xem được, `status-banner` warning "Sự kiện tạm dừng nhận Đơn", không mua được (FR-7). |
| Bị khóa (Sự kiện hoặc BTC) | Trang Sự kiện | `status-banner` danger, không nhận Đơn (FR-35). Copy: "Sự kiện tạm thời không nhận Đơn." — không nêu lý do vi phạm `[ASSUMPTION]`. |
| Đã hủy | Trang Sự kiện | Banner danger "Sự kiện đã hủy"; không mua được (FR-33). |
| Đã kết thúc | Trang Sự kiện | Banner neutral "Sự kiện đã kết thúc"; không mua được. |
| Phòng chờ (Sự kiện đông) | Trang Sự kiện | Chưa quyết — Open Questions #1 (PRD OQ #5, NFR-3). |
| Đăng nhập: sai thông tin | Đăng nhập | Một lỗi chung dưới form "Số điện thoại, email hoặc mật khẩu chưa đúng." (ô có dạng tên đăng nhập: "Tên đăng nhập hoặc mật khẩu chưa đúng."; đổi 29/12/2026), giống nhau cho sai, không tồn tại và Tài khoản Thành viên bị khóa hay đã xóa. Giữ nội dung ô định danh, xóa ô mật khẩu. |
| Đăng nhập: tạm khóa | Đăng nhập | "Bạn đã đăng nhập sai quá nhiều lần. Thử lại sau {n} phút." Khi ô định danh có dạng tên đăng nhập (có dấu chấm, không có @), thêm "Tài khoản do BTC cấp: BTC có thể gỡ tạm khóa cho bạn." — dựa vào dạng đã nhập, không lộ tài khoản có tồn tại. Khóa theo mạng (IP) chỉ hiện câu đầu `[ASSUMPTION: API phân biệt khóa theo IP với khóa theo tài khoản; không phân biệt thì bỏ câu thứ hai]`. |
| Đặt lại mật khẩu | Quên mật khẩu | Một ô "SĐT hoặc email". Luôn trả lời "Nếu tài khoản có email, mã đã được gửi. Mã có hiệu lực 5 phút." → `otp-input` + ô mật khẩu mới (luật FR-1). Sai 5 lần hoặc hết hạn: "Mã không còn dùng được. Gửi mã mới." Dòng phụ: "Tài khoản không có email: liên hệ Tingee. Tài khoản do BTC cấp: liên hệ BTC." Gõ dạng tên đăng nhập → lỗi tại ô "Tài khoản do BTC cấp không tự đặt lại mật khẩu được. Liên hệ BTC." |
| Form thiếu/sai | Checkout | Lỗi tại từng trường khi rời trường và khi gửi; cuộn + focus trường lỗi đầu tiên. Ghi rõ thông tin chia sẻ cho BTC (FR-3). |
| Hết chỗ khi gửi Đơn | Checkout | Không tạo Đơn; báo đúng Hạng vé nào hết; quay lại trang Sự kiện với số lượng hạng đó về 0, các hạng khác giữ nguyên (FR-13). |
| Dịch vụ thanh toán của BTC đang tạm ngừng | Checkout, Trang Đơn | Tạo link bị Tingee từ chối: Đơn hết hạn, chỗ trả lại; "Sự kiện tạm ngừng bán. Bạn thử lại sau nhé." (FR-15). |
| Gửi Đơn lỗi (mạng / máy chủ) | Checkout | Lỗi tại chỗ trên nút: "Chưa gửi được Đơn. Kiểm tra kết nối rồi thử lại." + nút "Thử lại"; form giữ nguyên dữ liệu. Thử lại dùng cùng khóa chống trùng (`Idempotency-Key`) của lần gửi đầu nên không tạo Đơn thứ hai; nếu Đơn đã được tạo ở lần trước → chuyển thẳng tới Trang Đơn của Đơn đó (AD-31). |
| Chưa tạo được link thanh toán (Tingee báo lỗi) | Trang Đơn | Đơn và Giữ chỗ vẫn còn; nút "Thanh toán" thay bằng "Chưa tạo được link thanh toán" + nút "Thử lại" (`button-secondary`) cho **cùng Đơn** trong 60 giây; `recipient-trust-block` và đếm ngược vẫn hiện. Hết 60 giây, hoặc lỗi không rõ (timeout) → Hết hạn, mời mua lại (AD-5). |
| Báo cáo Sự kiện | Báo cáo Sự kiện | Form chọn lý do + mô tả ngắn; yêu cầu đăng nhập Tài khoản Tickee `[ASSUMPTION]`. Đã gửi: "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này." Lỗi: lỗi tại chỗ + "Thử lại", giữ nội dung đã nhập. `[ASSUMPTION]` copy. |

### Thanh toán & Trang Đơn

Minh họa: chưa có mock cho Trang Đơn theo Gateway; trạng thái trấn an trong [Hướng D · Rạp tối](mockups/directions-2.html) vẫn dùng được về hình ảnh. Trạng thái lấy từ `buyerStatus` của máy chủ (`awaiting_payment`, `confirming`, `paid`, `expired`, `under_review`, `cancelled_by_organizer`, `event_cancelled`), không từ tham số trên URL quay về.

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Chờ thanh toán | Trang Đơn | `payment-summary` (số tiền, đếm ngược, mã Đơn) + `recipient-trust-block` + link chính sách hoàn vé (mở `Sheet`) + "Đang chờ thanh toán — vé sẽ tự hiện khi BTC nhận được tiền." + nút "Thanh toán" + chân "Tickee không giữ tiền của bạn". |
| Đang mở trang thanh toán | Trang Đơn | Bấm "Thanh toán" → spinner trong nút rồi chuyển toàn trang sang trang thanh toán của Tingee. |
| Quay về từ Tingee / quay lại tab | Trang Đơn | Kiểm tra trạng thái ngay (REST khi tải và khi `visibilitychange`); đã thanh toán → "Thành công"; chưa → giữ Chờ thanh toán. |
| Chờ lâu | Trang Đơn | `reassurance-line` (copy chuẩn): "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại." |
| Đang xác nhận thanh toán | Trang Đơn | Đồng hồ về 0 mà máy chủ chưa báo kết quả: "Đang xác nhận thanh toán. Nếu bạn đã trả, vé sẽ tự hiện — đừng trả lại."; ẩn nút "Thanh toán" (AD-4). |
| Mất mạng khi đang chờ | Trang Đơn | Dòng nhỏ "Mất kết nối — vé vẫn được gửi qua email và Vé của tôi." `[ASSUMPTION]`; có mạng lại thì kiểm tra trạng thái ngay. |
| BTC đang kiểm tra thanh toán | Trang Đơn | "BTC đang kiểm tra thanh toán" + kênh liên hệ BTC; không lộ loại Cần xử lý hay số tiền lệch (FR-21). |
| Sự kiện đã hủy | Trang Đơn | "Sự kiện đã hủy"; Đơn đã trả tiền thì thêm "BTC sẽ liên hệ hoàn tiền." (FR-33). |
| Thành công | Trang Đơn | Chuyển cảnh nhẹ: thẻ Vé trượt lên từ stage tối + rung nhẹ nếu thiết bị hỗ trợ. "Vé của bạn đã sẵn sàng!" + từng `ticket-card` + "Đã gửi Vé tới {email}" (FR-18, FR-22, FR-23). Bố cục (đã chốt): stage block đầu màn chứa wordmark, tên Sự kiện, "Vé của bạn đã sẵn sàng!" và "Đã gửi Vé tới {email}"; `ticket-card` đầu tiên chồng mép dưới stage (vị trí cuối của chuyển cảnh), các Vé sau xếp dưới; mỗi Vé có "Chia sẻ Vé"; cuối màn một nút chính `button-primary-on-light` "Xem Vé của tôi" → Vé của tôi. Reduced motion: hiện ngay, không trượt, không rung. Minh họa: [Thành công](mockups/key-success-ticket.html). |
| Hết hạn | Trang Đơn | Chỉ hiện khi máy chủ báo `expired`. "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + `button-primary` "Mua lại" về trang Sự kiện (FR-14). Dòng phụ: "Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra Vé của tôi hoặc email." `[ASSUMPTION]` |
| Sự kiện miễn phí | Trang Sự kiện → Checkout → Thành công | Giá "Miễn phí", nút "Đăng ký"; vẫn qua đăng nhập + form mua (FR-9); không qua thanh toán; gửi Đơn → Thành công ngay với Mã QR vé (FR-11). Nhãn nút `[ASSUMPTION]`. |
| Email Vé lỗi | — | Tự thử lại phía sau; không hiện với Người mua (FR-23). |

### Vé của tôi & Chi tiết Vé

Minh họa: [Vé của tôi](mockups/key-success-ticket.html) (mục 3).

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Tải lần đầu | Vé của tôi, Chi tiết Vé | `Skeleton` theo bố cục thẻ (Vé của tôi: 2 thẻ; Chi tiết Vé: `ticket-card` với ô QR xám). |
| Trống | Vé của tôi | "Bạn chưa có vé nào. Vé bạn mua sẽ hiện ở đây." Không có nút khám phá (không chợ vé). |
| Đơn Chờ thanh toán | Vé của tôi | `order-card` với đếm ngược + "Tiếp tục thanh toán" → Trang Đơn của cùng Đơn. |
| "BTC đang kiểm tra thanh toán" | Vé của tôi | `order-card`. Mọi loại Cần xử lý hiện cùng một trạng thái phía Người mua (không lộ tên loại), kèm kênh liên hệ BTC; email gửi cho mọi loại — `[ASSUMPTION]`, xem Open Questions #4. |
| Đơn Đã hủy (BTC từ chối) | Vé của tôi | `order-card` badge "Đã hủy" + liên hệ BTC. `[ASSUMPTION]` hiển thị Đơn bị từ chối cho Người mua. |
| Vé hợp lệ | Chi tiết Vé | `ticket-card` + Mã QR vé đầy đủ. |
| Vé Đã check-in | Chi tiết Vé | QR mờ + badge "Đã check-in". |
| Vé Đã hủy (Sự kiện hủy) | Chi tiết Vé | QR mờ + badge "Đã hủy" + "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền." (FR-33) |
| Sau Sự kiện kết thúc | Vé của tôi | Vé rời nhóm hiệu lực, chỉ còn hàng lịch sử: tên, ngày, "Đã tham dự"/"Chưa check-in" (FR-24). |
| Xóa dữ liệu khi còn Vé | Quản trị Tingee › Yêu cầu dữ liệu | `Dialog` liệt kê Vé còn hiệu lực và Đơn còn giữ liên hệ (review, chờ hoàn tiền) trước khi xác nhận; bị chặn khi đang là Owner hoặc còn Đơn pending (FR-38, 12/12/2026). |

### Chi tiết Vé qua link chia sẻ

Đã chốt theo Architecture AD-29 (đóng Open Questions #11):

- **Ai có link đều xem được, không cần đăng nhập.** Người nhận thấy Mã QR vé, tên Sự kiện, Hạng vé, số thứ tự Vé và trạng thái; không thấy SĐT, email hay tên Người mua. Vé không vào Vé của tôi của người nhận (không có chuyển nhượng Vé, PRD OQ #10).
- **Vé đã check-in** — nhất quán với chủ Vé: QR mờ + badge "Đã check-in".
- **Vé Đã hủy, quá mốc Sự kiện kết thúc, link sai hoặc link cũ đã bị tạo lại** — cùng một `empty-state`, không lộ thông tin Vé hay Người mua.
- **Chủ Vé tạo lại link được**; link cũ mất hiệu lực ngay.

### Dashboard BTC

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Tải | Mọi trang | `Skeleton` theo bố cục. |
| Chưa có Sự kiện | Sự kiện | `empty-state` "Chưa có Sự kiện nào." + "Tạo Sự kiện". |
| "Chờ duyệt Closed Beta" | Mọi trang (banner) | Banner warning + hướng dẫn liên hệ Tingee; vẫn tạo được Sự kiện nháp và Sự kiện miễn phí (FR-37). |
| Closed Beta bị thu hồi | Banner + Sự kiện | Banner danger; Sự kiện có phí "Tạm ngừng bán" (FR-37). |
| Chưa liên kết tài khoản nhận tiền | Banner (Owner) / Wizard bước 4 | Owner: "Liên kết tài khoản nhận tiền để bán Vé có phí." Thành viên Sự kiện không thấy banner cấp BTC; ở Wizard bước 4 và trang Sự kiện họ thấy "Nhờ BTC liên kết tài khoản nhận tiền." |
| Chưa kết nối Tingee | Tài khoản nhận tiền | Hướng dẫn 3 bước (đăng ký merchant Tingee, liên kết ngân hàng, lấy API key) + form Client ID, Secret Token, nút "Kết nối" (FR-5). |
| Đang kiểm tra key | Tài khoản nhận tiền | Nút loading; lỗi tại chỗ: "Client ID hoặc Secret Token không đúng." / "Tingee tạm lỗi, thử lại sau ít phút." + "Thử lại", giữ dữ liệu đã nhập. |
| Chọn tài khoản | Tài khoản nhận tiền | Danh sách thẻ (ngân hàng, `•••• 1234` `tabular-nums`, tên chủ tài khoản in hoa); VietinBank mờ + "Chưa hỗ trợ VietinBank"; rỗng → `empty-state` + link portal Tingee + "Tải lại". |
| Đã liên kết | Tài khoản nhận tiền | Danh sách tài khoản (ngân hàng, `•••• 1234`, tên chủ tài khoản); tài khoản mặc định có `status-badge` neutral "Mặc định", tài khoản khác có "Đặt làm mặc định"; mỗi tài khoản có "Hủy liên kết"; nút "Thêm tài khoản" mở danh sách Tingee (tài khoản đã liên kết hiện "Đã liên kết"). Khối "Cấu hình trên Tingee": URL IPN + "Sao chép" (toast "Đã sao chép"), checklist hai bước (bước 2: chọn mọi tài khoản đã liên kết). |
| Hủy liên kết | Tài khoản nhận tiền | `Dialog` "Hủy liên kết tài khoản này?" nêu hậu quả: tài khoản mặc định → tài khoản nào thành mặc định, hoặc hủy tài khoản cuối thì không bán được Vé có phí; nhắc bỏ chọn trên portal Tingee; nút "Hủy liên kết" (danger) và "Giữ tài khoản". |
| Key không còn dùng được | Tài khoản nhận tiền + `status-banner` danger | `status-badge` danger "Key Tingee không còn dùng được" + "Nhập lại key" (qua xác nhận lại, Story 2.13). Banner trên dashboard: Owner "Nhập lại key"; Thành viên Sự kiện không thấy banner này, chỉ thấy nhãn "Tạm ngừng bán" trên Sự kiện của mình kèm "Nhờ BTC cập nhật key Tingee." (AD-32 `credential_invalid`). |
| Token dưới ngưỡng / chạm hạn mức | Banner + Token | Dưới ngưỡng: warning "Token khả dụng dưới ngưỡng cảnh báo." + hành động "mua thêm Token" (Owner). Chạm hạn mức: danger "Mọi Sự kiện có phí đang Tạm ngừng bán" (FR-34). |
| Google Sheets | Cài đặt Sự kiện (Owner) | Đã kết nối · đang đồng bộ · lỗi/thử lại · mất quyền → banner trên Tổng quan "Kết nối lại Google Sheets" chỉ Owner thấy (FR-32). Thành viên không thấy mục Google Sheets. |
| Cần xử lý trống | Cần xử lý | "Không có gì cần xử lý." |
| Đơn trống | Tab Đơn | "Chưa có Đơn nào. Gửi link Sự kiện để bắt đầu bán." + "Sao chép link". |
| Chặn mở bán | Wizard bước 4 | Danh sách điều kiện còn thiếu, mỗi mục có link sửa. |
| Giảm số suất dưới (đã bán + Giữ chỗ) | Hạng vé | Lỗi tại trường: "Tối thiểu {n} — đã bán và đang giữ chỗ." (FR-8) |
| Sửa thời gian/địa điểm khi đã phát Vé | Sửa Sự kiện | `Dialog` báo sẽ email Người mua (`[ASSUMPTION]` kế thừa PRD (FR-7)). |
| Chưa có Tài khoản Thành viên | Thành viên (cấp BTC) | `empty-state` "Chưa có tài khoản nào." + "Tạo tài khoản". |
| Đủ 200 tài khoản | Thành viên (cấp BTC) | "Tạo tài khoản" tắt kèm "BTC đã có 200 tài khoản. Xóa tài khoản không dùng để tạo thêm." |
| Tên đăng nhập đã dùng | `member-account-form` | Ô tên: "Tên đăng nhập này đã được dùng, kể cả bởi tài khoản đã xóa. Chọn tên khác." Ô tiền tố: "Tiền tố này đã được BTC khác dùng. Chọn tiền tố khác." Giữ dữ liệu đã nhập. |
| Tiền tố vừa được chốt ở nơi khác | `member-account-form` | Ô tiền tố đổi thành phần cố định "{tiền tố}." kèm "BTC đã chốt tiền tố {tiền tố}. Kiểm tra lại tên đăng nhập." Giữ phần tên. |
| Tạo quá nhanh | `member-account-form` | "Bạn vừa tạo nhiều tài khoản. Thử lại sau {n} phút." Giữ dữ liệu. |
| Đủ 200 khi đang mở form | `member-account-form` | Lỗi chung trong form như hàng "Đủ 200 tài khoản"; nút "Tạo" tắt kèm lý do. |
| Khóa tài khoản | Thành viên (cấp BTC) | `AlertDialog` "Khóa {tên}? Người này bị đăng xuất ngay và không đăng nhập được. Các Sự kiện đang gán được giữ lại." Focus ban đầu ở nút an toàn; nút "Khóa tài khoản" / "Không khóa". |
| Mở khóa tài khoản | Thành viên (cấp BTC) | Thực hiện ngay, không hỏi mật khẩu *(11/12/2026: Mason bỏ xác nhận lại)*, không có `Dialog` riêng. Toast "Đã mở khóa {tên}. Người này đăng nhập lại được bằng mật khẩu hiện tại; quyền còn hạn dùng lại ngay." |
| Đặt lại mật khẩu | Thành viên (cấp BTC) | `Dialog` ô mật khẩu mới + "Tạo mật khẩu" (cùng luật trường như `member-account-form`); kết quả là bước trong cùng `Dialog`, không hỏi mật khẩu Owner *(11/12/2026: Mason bỏ xác nhận lại)*; bước kết quả dùng cùng mẫu sao chép, kèm "Người này đã bị đăng xuất ở mọi thiết bị." |
| Xóa tài khoản | Thành viên (cấp BTC) | `AlertDialog` "Xóa {tên}? Đang gán ở {n} Sự kiện. Người này mất quyền ở mọi Sự kiện; tên vẫn hiện trong lịch sử check-in. Tên đăng nhập không dùng lại được." + dòng riêng, đậm "Không hoàn tác được." (`aria-describedby`); nút "Xóa tài khoản" / "Giữ tài khoản", focus ban đầu ở "Giữ tài khoản". |
| Tạm khóa đăng nhập | Thành viên (cấp BTC) | `status-badge` warning "Tạm khóa đăng nhập" + "Gỡ tạm khóa" → toast "Đã gỡ tạm khóa. {tên} đăng nhập lại được ngay." |
| Hết quyền ở Sự kiện | Tab Thành viên, `checkin-progress` | `status-badge` neutral "Hết quyền" trên dòng thành viên; "Khôi phục" và "Sửa quyền" không mở lại quyền đã hết hạn (lỗi "Sự kiện đã quá thời hạn cấp quyền này."). |
| Trong ân hạn sau Sự kiện | Mọi trang của Sự kiện (Thành viên) | Mục và tab cần quyền đã hết bị ẩn (sau mốc kết thúc: "Quét vé", ô gán ở `checkin-progress`). `status-banner` neutral, đóng được: "Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới {ngày giờ}." |
| Hết hạn quyền giữa phiên | Mọi trang của Sự kiện đó | Như "Bị thu hồi khỏi Sự kiện giữa phiên", copy "Quyền của bạn ở Sự kiện {tên} đã hết hạn." Còn quyền khác thì tải lại điều hướng như "Quyền bị sửa giữa phiên", không hiện `Dialog`. |
| Sửa giờ trong ân hạn | Sửa Sự kiện (Thành viên) | Ô giờ bắt đầu và kết thúc chỉ đọc, kèm "Sự kiện đã kết thúc. Chỉ BTC đổi được giờ." |
| Tab Thành viên chưa có ai | Tab Thành viên (Owner) | `empty-state` "Chưa gán ai vào Sự kiện này." + ô chọn tài khoản ngay bên trên; BTC chưa có tài khoản nào thì kèm nút "Tạo Tài khoản Thành viên". Từ 29/12/2026 nút này (và nút cùng tên cạnh ô chọn tài khoản của form gán) mở hộp "Tạo tài khoản" ngay tại tab, không sang trang Thành viên của BTC; tạo xong thì tài khoản mới được chọn sẵn trong ô chọn. |
| Chuyển quyền Owner đang chờ *(ẩn từ 14/12/2026)* | Cài đặt BTC (Owner) | Hiện email người nhận, hạn và "Hủy"; Owner vẫn là Owner cho tới khi người kia nhận. Trước khi gửi: xác nhận lại + `Dialog` gõ tên BTC, nêu rõ "Sau khi {email} nhận, bạn không còn quyền gì ở {BTC}." |
| Thiếu quyền mở bán | Wizard bước 4, trang Sự kiện | Người có Sửa Sự kiện mà không có Vòng đời Sự kiện không thấy nút "Mở bán"; thấy "Nhờ BTC hoặc người có quyền mở bán." |
| Không có quyền (mở thẳng URL) | Mục cấp BTC; tab của Sự kiện | Không hiện trang lỗi chung. Mục cấp BTC: `empty-state` "Chỉ Owner xem được mục này." + nút về danh sách Sự kiện. Tab của Sự kiện được giao mà thiếu quyền: `empty-state` "Bạn chưa được cấp quyền cho mục này. Liên hệ BTC." + nút về tab đầu tiên có quyền. URL của Sự kiện không được giao: trang "Không tìm thấy Sự kiện", giống hệt Sự kiện không tồn tại. Mục vẫn ẩn khỏi điều hướng. |
| Bị thu hồi khỏi Sự kiện giữa phiên | Mọi trang của Sự kiện đó | Thao tác kế tiếp (hoặc cập nhật real-time) → `Dialog` "Bạn không còn quyền ở Sự kiện {tên}." → về danh sách Sự kiện được giao còn lại, hoặc `empty-state` "Bạn chưa được giao Sự kiện nào…" nếu không còn Sự kiện nào. Không lưu thao tác dở. |
| Quyền bị sửa giữa phiên | Mọi trang của Sự kiện đó | Thao tác kế tiếp bị từ chối → điều hướng tải lại theo quyền mới, không hiện `Dialog`; nếu đang ở tab vừa mất quyền thì hiện `empty-state` thiếu quyền ở dòng trên. |
| Tài khoản bị khóa giữa phiên | Mọi trang (Tài khoản Thành viên) | Thao tác kế tiếp → về màn đăng nhập với thông báo "Tài khoản đã bị khóa. Liên hệ BTC." Đặt lại mật khẩu hoặc xóa → về màn đăng nhập với "Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC." |
| Owner cũ sau khi chuyển quyền | Mọi trang của BTC đó | `Dialog` "{BTC} đã có Owner mới. Bạn không còn quyền ở BTC này." → về BTC khác trong switcher, hoặc trang chủ. |
| BTC bị khóa (góc nhìn BTC) | Mọi trang của BTC | `status-banner` danger không đóng được "BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn." + "Liên hệ Tingee"; vẫn xem được Đơn, check-in, xuất CSV; không tạo/mở bán Sự kiện (FR-35) `[ASSUMPTION]` (quyền còn lại khi bị khóa — Open Questions #9). |
| Sự kiện bị khóa (góc nhìn BTC) | Tổng quan Sự kiện | `status-banner` danger "Sự kiện bị khóa — ngừng nhận Đơn."; Vé đã phát vẫn check-in được trừ khi Quản trị Tingee vô hiệu (`[ASSUMPTION]` kế thừa PRD (FR-35)). Nút "Mở bán"/"Ẩn" tắt kèm lý do. |
| Mất mạng | Dashboard | Toast một lần "Mất kết nối. Đang thử lại…"; số liệu real-time giữ giá trị cuối + nhãn "Cập nhật lúc HH:MM" `[ASSUMPTION]`. |
| Sau khi Hủy Sự kiện | Sự kiện (BTC) | `status-badge` "Đã hủy"; `status-banner` danger trên Tổng quan "Sự kiện đã hủy · {n} Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền"; tab Đơn lọc sẵn Đơn Đã thanh toán chưa "Đã hoàn tay"; khoản tiền đang ở hàng Cần xử lý của Sự kiện (lệch số tiền, về muộn, trả trùng, về sau khi hủy) cũng nằm trong danh sách hoàn tiền và được đánh dấu "Đã hoàn tay" từ hàng Cần xử lý (Story 4.4); mọi thao tác bán tắt (FR-33, AD-28). Xem Flow 4. |
| Đã hoàn tay hết | Sự kiện (BTC) | Banner đổi sang neutral "Đã hoàn tay mọi Đơn." và có thể đóng `[ASSUMPTION]`. |

### Tài khoản (mọi vai)

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Xác nhận lại (`REAUTH_REQUIRED`) | Đổi SĐT liên hệ, Đổi key Tingee, Đặt làm mặc định, Hủy liên kết tài khoản nhận tiền, chọn tài khoản nhận tiền cho Sự kiện, Chuyển quyền Owner (FR-1, AD-26) | `Dialog` "Nhập mật khẩu để tiếp tục"; đúng → thực hiện thao tác, giữ dữ liệu đã nhập; sai → lỗi tại ô; sai 5 lần → "Thử lại sau 15 phút". Thao tác Tài khoản Thành viên (tạo, đặt lại mật khẩu, mở khóa, gán, sửa quyền, kể cả ngoài Soát vé) không hỏi mật khẩu *(11/12/2026: Mason bỏ xác nhận lại theo nhóm)*. Owner vẫn nhận một email tóm tắt (gom trong 5 phút) khi có tài khoản được tạo, đặt lại mật khẩu, mở khóa, hoặc được gán hay sửa quyền ngoài Soát vé; trang Thành viên có dòng phụ "Tickee gửi email báo cho bạn mỗi khi có tài khoản được tạo, đặt lại mật khẩu, mở khóa, hoặc được gán hay sửa quyền ngoài Soát vé." |

### Landing BTC

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Khách chưa đăng nhập bấm CTA | Landing → Đăng ký | Form đăng ký (tên BTC, SĐT, email bắt buộc, địa chỉ không bắt buộc, mật khẩu, đồng ý dữ liệu) → tạo Tài khoản Tickee và BTC cùng lúc → dashboard. |
| Đã đăng nhập bằng Tài khoản Thành viên | Landing | CTA đổi thành "Vào trang làm việc" → trang đích của Tài khoản Thành viên. Không có form đăng ký. |
| Owner không còn BTC nào (sau khi chuyển quyền) | Landing | CTA "Vào dashboard" → `empty-state` "Bạn không còn là Owner của BTC nào." `[ASSUMPTION: chưa có đường tạo BTC thứ hai; chờ PM]` |
| Đã có BTC (đang chờ duyệt hoặc đã duyệt) | Landing | CTA "Vào dashboard"; dashboard hiện `status-banner` "Chờ duyệt Closed Beta" nếu chưa duyệt `[ASSUMPTION]`. |
| Lỗi đăng ký | Đăng ký | Lỗi tại chỗ + "Thử lại", giữ dữ liệu đã nhập (dùng các trạng thái Đăng nhập ở trên). |

### Quản trị Tingee

Trạng thái tối thiểu `[ASSUMPTION]` (PRD chưa đặc tả quy trình — PRD OQ #7, Open Questions #9):

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Hàng chờ duyệt Closed Beta rỗng | Duyệt Closed Beta | `empty-state` "Không có BTC chờ duyệt." |
| Duyệt / thu hồi Closed Beta | Duyệt Closed Beta | Nút "Duyệt"; "Thu hồi" (`button-destructive`) qua `Dialog` nêu hậu quả "Sự kiện có phí của {BTC} sẽ Tạm ngừng bán." (FR-37). |
| Danh sách báo cáo rỗng | Báo cáo vi phạm | `empty-state` "Chưa có báo cáo nào." |
| Xác nhận khóa | Báo cáo vi phạm, chi tiết Sự kiện/BTC | `Dialog` chọn khóa Sự kiện hay khóa BTC, lý do bắt buộc (FR-35); "Khóa" là `button-destructive`. |
| Hủy Sự kiện bị khóa | Chi tiết Sự kiện (Quản trị Tingee) | `Dialog` nêu số Vé sẽ bị hủy và số Người mua nhận email, không hoàn tác, lý do bắt buộc; chỉ có khi Sự kiện hoặc BTC đang bị khóa (FR-35, 12/12/2026). |
| Đã khóa / mở khóa | Chi tiết Sự kiện/BTC | `status-badge` danger "Bị khóa" + nhật ký khóa/mở khóa (ai, lúc nào, lý do); "Mở khóa" qua `Dialog` (FR-35). |

### CTV / Màn quét

Minh họa: [Màn quét](mockups/key-checkin.html).

| Trạng thái | Bề mặt | Cách thể hiện |
|---|---|---|
| Xin quyền camera | Màn quét | Trước khi trình duyệt hỏi: màn giải thích ngắn "Cho phép camera để quét Mã QR vé" + nút "Bật camera". |
| Camera bị từ chối | Màn quét | Hướng dẫn bật lại theo trình duyệt (Safari iOS / Chrome Android) + nút "Tra tay" để vẫn làm việc được. |
| Đang quét | Màn quét | Khung ngắm + số đã check-in của Sự kiện. |
| Xanh "Thành công" | `scan-result-success` | Tên Người mua · "Vé 2/2" · Hạng vé; tự đóng ~1.5s. |
| Đỏ đã check-in | `scan-result-danger` | "Đã check-in" + giờ + người quét lần trước; âm thanh; chạm để đóng (FR-27, FR-28). |
| Đỏ "Vé không hợp lệ" | `scan-result-danger` | Tiêu đề "Vé không hợp lệ" + một dòng lý do ngay dưới: "Mã QR vé không đúng" (sai chữ ký) / "Vé đã hủy" / "Vé của Sự kiện khác"; âm thanh; chạm để đóng. |
| Mất mạng | `offline-banner` | "Mất kết nối — chưa quét được"; hành vi: xem `offline-banner` (Component Patterns › Màn quét). |
| Tra tay: không có kết quả | Tra tay | "Không tìm thấy Vé khớp." |
| Hết quyền (giữa ca) | Hết quyền | Lượt quét kế tiếp → màn "Bạn không còn quyền soát vé cho Sự kiện này." (FR-26). Tài khoản bị khóa → về đăng nhập với "Tài khoản đã bị khóa. Liên hệ BTC." |
| Sự kiện kết thúc | Hết quyền | Như trên, kèm "Sự kiện đã kết thúc." |
| Sự kiện bị hủy (giữa ca) | Hết quyền | "Bạn không còn quyền soát vé cho Sự kiện này." kèm "Sự kiện đã hủy." |

## Interaction Primitives

- **Chạm để hành động**; không có thao tác chỉ-hover. Một hành động chính mỗi màn, đặt trong vùng ngón cái (nửa dưới) trên điện thoại.
- **Thanh mua vé dính đáy** trên trang Sự kiện và Checkout.
- **Không reload để biết kết quả**: Trang Đơn, Check-in real-time, badge Cần xử lý đều tự cập nhật.
- **Thanh toán bằng redirect toàn trang** sang trang của Tingee; quay về Tickee tự kiểm tra trạng thái. Không popup, không Deep Link (AD-6).
- **Web Share API** cho chia sẻ Sự kiện và Vé; fallback sao chép link + toast "Đã sao chép".
- **Sao chép**: link Sự kiện, link Vé, tên đăng nhập và mật khẩu Tài khoản Thành viên — luôn kèm toast xác nhận.
- **Phản hồi xúc giác**: rung nhẹ khi "Thành công" (Người mua) nếu thiết bị hỗ trợ. Rung trên Màn quét: `[ASSUMPTION]` chưa quyết.
- **Âm thanh**: chỉ trên Màn quét — kết quả đỏ luôn có âm thanh (FR-27); kết quả xanh: `[ASSUMPTION]` một tiếng "bíp" ngắn, nhẹ, khác hẳn tiếng đỏ.
- **Phím tắt dashboard**: không có ở MVP `[ASSUMPTION]`; dashboard dùng tốt bằng bàn phím (Tab/Enter/Esc).
- **Cấm**: carousel tự chạy, cuộn vô hạn (dùng phân trang ở bảng Đơn), kéo-thả, modal chồng modal, pop-up quảng bá, xác nhận "Bạn có chắc?" cho thao tác không phá hủy, đổi màu đếm ngược sang đỏ nhấp nháy.

## Accessibility Floor

Hành vi. Tương phản hình ảnh nằm ở `DESIGN.md` › Colors (mọi cặp chữ/nền đã kiểm, gồm `brand-text` #CF2147 trên `page`).

- **WCAG 2.2 AA** trên mọi bề mặt.
- **Focus**: mọi control có focus ring `{colors.ring}` / `{colors.ring-dark}` 2px, offset 2px, chỉ hiện khi điều hướng bàn phím (`:focus-visible`). Focus không bao giờ bị che bởi thanh mua vé dính đáy hay tab bar (2.4.11) — `scroll-padding-bottom` bằng chiều cao thanh.
- **Kích thước vùng chạm**: tối thiểu 24×24px (2.5.8); control chính cao `{spacing.control-height}`; stepper `{spacing.stepper-button}`.
- **Không chỉ dựa vào màu**: kết quả quét = màu + chữ lớn + hình icon khác nhau + âm thanh (đỏ); badge trạng thái luôn có chữ; Hạng vé hết dùng nhãn chữ + viền nét đứt.
- **Trình đọc màn hình**:
  - Kết quả quét thông báo `aria-live="assertive"`: "Thành công. Minh, vé 2 trên 2, Đôi nam." / "Dừng lại. Vé đã check-in lúc 7 giờ 42."
  - Trang Đơn: đếm ngược không đọc mỗi giây — chỉ thông báo ở mốc 5 phút và 1 phút còn lại (`aria-live="polite"`).
  - Chuyển "Đang xác nhận thanh toán", "Thành công" và `reassurance-line` thông báo `polite`.
  - Stepper: nút có nhãn "Giảm/Tăng số vé Đơn nam" (Đơn nam là tên Hạng vé), giá trị đọc dạng "2 vé".
- **Chuyển động**: tôn trọng `prefers-reduced-motion` — bỏ trượt thẻ Vé, bỏ rung, kết quả quét hiện tức thì không fade.
- **Thời gian**: đếm ngược 15 phút là giới hạn bắt buộc của nghiệp vụ Giữ chỗ (ngoại lệ 2.2.1 "real-time"); luôn hiển thị thời gian còn lại. Kết quả xanh tự đóng sau ~1.5s, không chứa thông tin chỉ có ở đó (số check-in vẫn cập nhật trên màn quét).
- **Ô mật khẩu và định danh**: form tạo hoặc đặt lại mật khẩu cho người khác dùng `autocomplete="new-password"`, không để trình duyệt tự điền mật khẩu của người đang đăng nhập; ô xác nhận lại dùng `autocomplete="current-password"`; ô định danh ở màn đăng nhập dùng `type="text"`, `autocomplete="username"`, `autocapitalize="none"`, `autocorrect="off"`, `spellcheck="false"`.
- **Form**: nhãn hiển thị luôn (không chỉ placeholder); lỗi gắn `aria-describedby`; không bắt nhập lại thông tin đã có (3.3.7) — email tự điền (FR-3); SĐT tự điền nếu Tài khoản Tickee đã có, không thì Người mua nhập một lần. Xác thực không dùng câu đố nhận thức (3.3.8): OTP hỗ trợ dán và tự điền.
- **Thu phóng**: dùng được ở 200% chữ, không cuộn ngang ở 320px.
- **Ngôn ngữ**: `lang="vi"`.

## Niềm tin khi thanh toán

Minh họa: chưa có mock cho Trang Đơn theo Gateway (phần QR thanh toán của [Hướng D · Rạp tối](mockups/directions-2.html) đã cũ).

Rủi ro UX số 1: Minh (Người mua, UJ-1) bỏ ngang ở bước thanh toán vì **không tin / sợ mất tiền**, không phải vì thao tác. Tickee không điều khiển trang thanh toán của Tingee, nên mọi tín hiệu tin cậy dồn vào Trang Đơn trước khi Minh rời Tickee:

1. **Tên người nhận là tín hiệu chính.** `recipient-trust-block` hiện tên BTC + chủ tài khoản + ngân hàng của tài khoản nhận tiền. Trang Tingee và app ngân hàng hiển thị tên gì đang chờ Tingee trả lời (Architecture Open Questions); khi có câu trả lời, copy phải khớp thứ Minh sẽ thấy ở đó.
2. **"Tiền chuyển thẳng cho [tên BTC]"** và "Tickee không giữ tiền của bạn" (FR-16) luôn thấy mà không cần cuộn trên màn 375×667.
3. **Chính sách hoàn vé** có link ngay trên Trang Đơn (FR-16), mở trong `Sheet` — không rời Trang Đơn.
4. **Không có nút "Tôi đã chuyển khoản".** Xác nhận tự động; quay về Tickee là trạng thái tự cập nhật.
5. **Dòng trấn an** (`reassurance-line`) sau khoảng chờ ngăn chuyển lặp; copy ở State Patterns › Chờ lâu.
6. **Không bao giờ để Minh mất dấu Đơn**: nếu rời trang, Đơn đang chờ nằm trong Vé của tôi; nếu Đơn vào Cần xử lý, Minh thấy "BTC đang kiểm tra thanh toán" + kênh liên hệ BTC + email.
7. **Đồng hồ bình tĩnh**: đếm ngược coral, không đỏ, không nhấp nháy; về 0 thì "Đang xác nhận thanh toán", không dọa "Hết hạn".

Thứ tự trên màn (trên xuống): số tiền + đếm ngược + mã Đơn (stage) → khối người nhận → link chính sách hoàn vé → trạng thái chờ → nút "Thanh toán" → chân trang niềm tin.

## Check-in tại cổng

Minh họa: [Màn quét](mockups/key-checkin.html).

Rủi ro UX số 2: Lan (CTV, UJ-3) quét chậm vì **đọc kết quả chậm** và **tra tay mất thời gian**.

- **Đọc bằng một cái liếc**: kết quả phủ toàn màn hình xanh `{colors.scan-success}` / đỏ `{colors.scan-danger}`, tiêu đề `{typography.scan-result}`, đọc được ở khoảng cách cánh tay ngoài trời.
- **Nhịp quét**: xanh tự quay về quét sau ~1.5s — Lan không chạm gì giữa hai khách hợp lệ. Đỏ phải chạm để đóng — buộc Lan dừng lại xử lý.
- **Thông tin trên xanh**: "Minh · Vé 2/2 · Đôi nam" — đủ để đối chiếu nhanh; Vé không mang tên người đi cùng (PRD FR-22).
- **Thông tin trên đỏ**: lý do (một dòng dưới tiêu đề) + (nếu đã check-in) giờ và người quét lần trước, để Lan giải thích với khách.
- **Quét song song**: cùng Vé quét gần đồng thời → chỉ một xanh, người còn lại đỏ kèm thông tin lượt trước (FR-28).
- **Tra tay nhanh**: nút "Tra tay" luôn ở vùng ngón cái; ô tìm tự focus; kết quả hiện khi gõ theo SĐT hoặc email (FR-29), thêm tên / vài số cuối SĐT nếu PM duyệt (Open Questions #3); "Check-in" ngay trên hàng kết quả, không qua màn chi tiết.
- **Mất mạng là trạng thái rõ ràng**, không phải lỗi im lặng: banner cố định, camera dừng (để Lan không tưởng đã quét được), tự thử lại.

## Key Flows

### Flow 1 — Minh mua Vé giải Pickleball qua link (UJ-1)

Minh họa: [Trang Sự kiện](mockups/directions-2.html) (bước 1–4; phần QR thanh toán của mock đã cũ) · [Thành công & Vé của tôi](mockups/key-success-ticket.html) (bước 8–9).

Minh chơi Pickleball phong trào, mở link CLB ABC đăng trong nhóm Zalo, trên điện thoại, muốn mua vé cho mình và bạn đánh đôi.

1. Minh chạm link → trang Sự kiện mở trên trình duyệt, chưa đăng nhập. `event-hero` tối hiện tên giải, ngày-giờ, địa điểm; BTC "CLB ABC" ngay dưới.
2. Minh thấy "Đơn nam · 300.000đ · Còn 12 vé" và "Đôi nam". Minh tăng `quantity-stepper` mỗi hạng lên 1. `purchase-bar` cập nhật tổng.
3. Minh bấm "Mua" → màn đăng nhập: "Tiếp tục với Google" (một chạm) hoặc OTP email. Đăng nhập xong quay lại Checkout với đúng 1 vé Đơn nam + 1 vé Đôi nam (FR-3).
4. Checkout: email tự điền; SĐT tự điền nếu tài khoản đã có, không thì Minh nhập; Minh nhập Tên, trả lời câu hỏi "Trình độ" của BTC — một lần cho cả Đơn. Dòng ghi rõ thông tin chia sẻ cho BTC. Minh bấm "Gửi Đơn".
5. Trang Đơn: số tiền, "Giữ chỗ còn 14:59", mã Đơn trên stage tối. Ngay dưới: "Tiền chuyển thẳng cho CLB ABC · Chủ tài khoản NGUYEN VAN TUAN · Vietcombank".
6. Minh bấm "Thanh toán" → trình duyệt chuyển sang trang thanh toán của Tingee; Minh trả tiền ở đó.
7. Tingee đưa Minh về Trang Đơn; màn kiểm tra trạng thái ngay.
8. **Cao trào:** Trang Đơn tự chuyển sang "Thành công" — hai thẻ Vé trượt lên từ sân khấu tối, điện thoại rung nhẹ: "Vé của bạn đã sẵn sàng!" Mỗi Vé một Mã QR vé riêng; email Vé đến cùng lúc.
9. Minh bấm "Chia sẻ Vé" trên Vé thứ hai, gửi link cho bạn đánh đôi qua Zalo. Cả hai Vé nằm trong Vé của tôi.

Nhánh lỗi:
- Hết 15 phút chưa trả → đồng hồ về 0 hiện "Đang xác nhận thanh toán"; khi máy chủ báo hết hạn → màn Hết hạn: "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" (FR-14).
- Minh trả rồi nhưng chưa thấy xác nhận → sau khoảng chờ hiện `reassurance-line`; Minh không trả lại.
- Tingee báo số tiền nhận khác số tiền của Đơn → không phát Vé; Vé của tôi hiện "BTC đang kiểm tra thanh toán" + kênh liên hệ BTC; Minh nhận email (FR-21; email mọi loại — Open Questions #4).
- Chưa tạo được link thanh toán → "Thử lại" cho cùng Đơn trong 60 giây; quá thời gian → Hết hạn, mua lại (FR-16).
- Gửi Đơn khi "Đôi nam" vừa hết → không tạo Đơn: "Hạng vé Đôi nam vừa hết. Bạn chọn lại nhé." (FR-13).
- Gửi Đơn lỗi mạng → "Chưa gửi được Đơn…" + "Thử lại"; thử lại không tạo Đơn trùng.
- Đến cổng không mở được Vé → Minh đọc SĐT hoặc email của tài khoản; CTV tra tay theo thông tin đó (`manual-lookup`, Flow 3).

### Flow 2 — Anh Tuấn mở bán giải Pickleball đầu tiên (UJ-2)

Minh họa: [Tổng quan Sự kiện](mockups/key-dashboard-event.html) (bước 7–9).

Anh Tuấn, chủ nhiệm CLB ABC, trước đây thu tiền bằng Google Forms rồi dò sao kê; mở Tickee từ link giới thiệu của Tingee, trên laptop buổi tối.

1. Anh điền một form đăng ký: tên "CLB ABC", SĐT (cũng là SĐT liên hệ cho Người mua), email, mật khẩu, đồng ý điều khoản dữ liệu cá nhân. Tài khoản Tickee và BTC được tạo cùng lúc — anh là Owner.
2. Banner trên dashboard dẫn anh tới **Tài khoản nhận tiền**: dán Client ID và Secret Token lấy trên Tingee, chọn tài khoản CLB trong danh sách, rồi sao chép URL IPN dán vào portal Tingee. CLB đã được duyệt Closed Beta nên không có banner "Chờ duyệt Closed Beta".
3. Anh bấm "Tạo Sự kiện" → `wizard-stepper` bước 1 **Thông tin**: tên, thời gian, địa điểm, mô tả, ảnh, chính sách hoàn vé.
4. Bước 2 **Hạng vé**: "Đơn nam" 300.000đ, 32 suất, giờ mở/đóng bán; thêm "Đôi nam". Giá có phí dưới 2.000đ báo lỗi tại trường (AD-6).
5. Bước 3 **Form mua**: giữ trường mặc định, thêm câu hỏi "Trình độ" (lựa chọn, bắt buộc).
6. Bước 4 **Xem trước & mở bán**: xem trang Sự kiện như Người mua sẽ thấy; mọi điều kiện đã đủ. Anh bấm "Mở bán" → nhận link + "Sao chép link"; dán vào nhóm Zalo và Facebook (preview đúng ảnh, tên, thời gian — FR-10).
7. Anh mở Tổng quan Sự kiện trên điện thoại.
8. **Cao trào:** Đơn đầu tiên được thanh toán — tiền vào thẳng tài khoản CLB, Đơn tự duyệt; `stat-card` doanh thu nhảy lên 300.000đ và tên Người mua hiện ngay đầu khối "Đơn gần đây" và tab Đơn, không cần reload. Anh Tuấn không phải dò sao kê.
9. Những ngày sau, anh theo dõi doanh thu, Vé theo Hạng vé, xuất CSV hoặc kết nối Google Sheets ở Cài đặt Sự kiện.

Nhánh lỗi:
- Tingee báo một Đơn nhận thiếu tiền → badge "Cần xử lý" trên sidebar/tab bar tăng lên 1. Anh mở hàng: `needs-action-row` "Lệch số tiền · nhận 250.000đ / Đơn 300.000đ". Anh chọn "Từ chối" (Đơn → Đã hủy) hoặc "Duyệt tay phát Vé" nếu còn chỗ; sau khi tự hoàn tiền ngoài hệ thống, đánh dấu "Đã hoàn tay". Mọi thao tác ghi nhật ký (FR-21).
- Thiếu chính sách hoàn vé ở bước 4 → "Mở bán" tắt, danh sách nêu "Thiếu chính sách hoàn vé" kèm link về bước 1.
- Token dưới ngưỡng → banner warning + email; Owner bấm "mua thêm Token" sang luồng Tingee (FR-34).
- Liên kết tài khoản nhận tiền thất bại ở bước 2 → lỗi tại chỗ + "Thử lại", `status-banner` "Chưa liên kết tài khoản nhận tiền" vẫn còn; anh vẫn tạo được Sự kiện nháp, nhưng "Mở bán" Sự kiện có phí tắt ở bước 4 (FR-5).
- BTC chưa được duyệt Closed Beta → `status-banner` warning "Chờ duyệt Closed Beta" + hướng dẫn liên hệ Tingee; anh vẫn tạo Sự kiện nháp và Sự kiện miễn phí; bước 4 liệt kê "Chờ duyệt Closed Beta" trong điều kiện còn thiếu cho Sự kiện có phí (FR-37).

### Flow 3 — Lan soát vé ở cổng (UJ-3)

Minh họa: [Màn quét](mockups/key-checkin.html).

Lan, sinh viên được CLB ABC nhờ soát vé, đứng cổng ngoài trời sáng ngày thi đấu cùng vài CTV khác, chỉ có điện thoại.

1. Tối hôm trước, anh Tuấn tạo tài khoản `clbabc.lan` ở trang Thành viên (nhập mật khẩu một lần để xác nhận, tick ô đã báo Lan), gán vào giải ở tab Check-in, rồi nhắn riêng tên đăng nhập và mật khẩu cho Lan qua Zalo.
2. Sáng hôm sau Lan mở Tickee, gõ `clbabc.lan` và mật khẩu → vào thẳng Màn quét của đúng Sự kiện. Lan không thấy dữ liệu nào khác của BTC.
3. Màn giải thích quyền camera → Lan bấm "Bật camera" → trình duyệt hỏi → cho phép.
4. Khách đưa Vé; Lan đưa khung ngắm vào Mã QR vé.
5. Màn phủ xanh: "Thành công · Minh · Vé 2/2 · Đôi nam". Sau ~1.5s tự quay về quét.
6. Khách kế tiếp đưa ảnh chụp Vé đã được người khác dùng → màn phủ đỏ, có âm thanh: "Đã check-in · lúc 07:42 · bởi Hùng". Lan chạm để đóng, mời khách gặp BTC.
7. Một khách không mở được Vé → Lan bấm "Tra tay", gõ SĐT do khách đọc → hàng "Minh · Đôi nam · Hợp lệ" hiện ngay → "Check-in".
8. **Cao trào:** khách qua cổng liên tục. Mỗi lượt Lan chỉ liếc: xanh cho vào, đỏ dừng lại — không đọc chữ nhỏ, không chạm giữa hai khách hợp lệ. Anh Tuấn xem số đã check-in tăng real-time trên `checkin-progress`.
9. Sự kiện kết thúc → lượt quét kế tiếp của Lan hiện "Bạn không còn quyền soát vé cho Sự kiện này." Tài khoản `clbabc.lan` vẫn còn; giải sau anh Tuấn chỉ cần gán lại Lan.

Nhánh lỗi:
- Sóng 4G ở cổng chập chờn → `offline-banner` "Mất kết nối — chưa quét được", camera dừng; Lan chuyển khách sang hàng chờ; banner tự ẩn khi có mạng.
- Lan lỡ từ chối quyền camera → màn hướng dẫn bật lại + nút "Tra tay" để vẫn làm việc.
- Anh Tuấn thu hồi quyền của một CTV → hiệu lực ngay lượt quét kế tiếp của người đó (FR-26).
- Lan gõ sai mật khẩu nhiều lần và bị tạm khóa đăng nhập → anh Tuấn bấm "Gỡ tạm khóa" ở trang Thành viên, Lan đăng nhập lại ngay.
- Vé của Sự kiện khác / Vé đã hủy → đỏ "Vé không hợp lệ".

### Flow 4 — Anh Tuấn hủy giải Pickleball (FR-33, Should)

Minh họa: không có mock; xây từ spine.

Sân thi đấu báo hỏng mái ba ngày trước giải; anh Tuấn phải hủy giải đã bán 48 Vé, trên laptop.

1. Anh vào Sự kiện › Cài đặt → "Hủy Sự kiện" (`button-destructive`).
2. `Dialog` nêu hậu quả cụ thể: "Ngừng bán ngay. Mọi Vé (48) sẽ bị vô hiệu. Email gửi tới 48 Người mua. Bạn tự hoàn tiền ngoài Tickee." Anh gõ tên Sự kiện để xác nhận (`[ASSUMPTION]`, như `button-destructive`) rồi bấm "Hủy Sự kiện".
3. Hệ thống ngừng bán, vô hiệu mọi Vé, gửi email cho mọi Người mua; Đơn đang Chờ thanh toán hết hiệu lực (Người mua thấy "Sự kiện đã hủy" trên Trang Đơn / `order-card`) `[ASSUMPTION]` (xử lý Đơn đang chờ — Open Questions #8). Trang Sự kiện hiện `status-banner` danger "Sự kiện đã hủy".
4. Tổng quan Sự kiện: badge "Đã hủy" + `status-banner` "Sự kiện đã hủy · 48 Đơn cần hoàn tiền" + nút "Xuất danh sách hoàn tiền".
5. Anh xuất danh sách (CSV: Người mua, SĐT, email, số tiền đã trả, mã Đơn — FR-33) và chuyển khoản hoàn từng người từ app ngân hàng.
6. Trong tab Đơn (lọc sẵn Đơn Đã thanh toán chưa "Đã hoàn tay"), anh đánh dấu từng Đơn "Đã hoàn tay"; chọn nhiều Đơn để đánh dấu cùng lúc `[ASSUMPTION]`. Mỗi thao tác ghi nhật ký; bộ đếm "còn N Đơn" giảm dần.
7. **Cao trào:** Đơn cuối cùng được đánh dấu — banner chuyển neutral "Đã hoàn tay mọi Đơn." Anh không phải dò lại sao kê để biết ai đã được hoàn.

Nhánh lỗi:
- Anh bấm nhầm "Hủy Sự kiện" → `Dialog` chặn bằng bước gõ tên; Esc/"Quay lại" không thay đổi gì. Sau khi xác nhận thì không hoàn tác được (`Dialog` ghi rõ).
- Email tới một số Người mua lỗi → hệ thống tự thử lại (FR-23); không chặn BTC.
- Khách vẫn đến cổng với Vé cũ → CTV quét thấy đỏ "Vé không hợp lệ" (FR-33); Vé trong Vé của tôi hiện "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền."
- Một Đơn được đánh dấu "Đã hoàn tay" nhầm → bỏ đánh dấu được, có ghi nhật ký `[ASSUMPTION]`.

## Inspiration & Anti-patterns

- **Lấy từ flip.vn:** thanh mua vé dính đáy kèm tổng tiền; chọn vé bằng bộ đếm +/− theo từng hạng; thông tin cốt lõi (ngày-giờ, địa điểm) là hàng icon + 2 dòng ngay dưới tên Sự kiện; giá định dạng VN; một CTA chính mỗi màn.
- **Lấy từ luma.com:** gom mua/đăng ký vào một vùng có trạng thái rõ (còn / hết); font sạch, ít cỡ chữ; hỗ trợ sáng/tối theo hệ thống; hiện người tổ chức (BTC) như tín hiệu tin cậy.
- **Lấy từ weeztix.com (landing BTC, cập nhật 14/12/2026):** hero căn giữa chữ lớn, demo sản phẩm theo tab tự chuyển, dải loại sự kiện chạy ngang, khối số liệu; hero một câu lợi ích + câu giải thích + CTA; kể sản phẩm theo hành trình BTC (tạo Sự kiện → bán → theo dõi → soát vé); tiêu đề thẻ tính năng là lợi ích; CTA lặp theo nhịp và khép trang bằng section CTA cuối.
- **Không lấy — nhiều màu pastel và mega-menu (weeztix):** trái với "ít màu mè"; Tickee một màu thương hiệu.
- **Không lấy — toast đánh giá nổi và bong bóng chat che nội dung trên mobile (weeztix).**
- **Không lấy — hero có đồ họa nặng tải chậm (luma landing):** trang Sự kiện phải < 2s trên 4G.
- **Không lấy — nhuộm nền theo ảnh cover (flip, luma):** "Rạp tối" dùng stage cố định để coral luôn đạt tương phản.
- **Không lấy — trang khám phá / carousel Sự kiện nổi bật (flip, luma); gửi ảnh chụp chuyển khoản / nút "Tôi đã chuyển khoản":** xem Information Architecture và Niềm tin khi thanh toán.

## Responsive & Platform

| Bề mặt | < `md` (< 768px) | `md`–`lg` | ≥ `lg` (≥ 1024px) |
|---|---|---|---|
| Trang Sự kiện | Một cột, `purchase-bar` nổi đáy | Cột căn giữa tối đa `{spacing.content-max-buyer}` `[ASSUMPTION]` | 2 cột: trái ảnh bìa + mô tả, phải thẻ chọn vé dính khi cuộn (đã chốt) |
| Checkout, Trang Đơn, Vé của tôi | Một cột, `purchase-bar` nổi đáy | Cột căn giữa tối đa `{spacing.content-max-buyer}` `[ASSUMPTION]` | Như `md` `[ASSUMPTION]` |
| Dashboard BTC | `bottom-tab-bar`; bảng Đơn thành danh sách thẻ; `Dialog` → `Sheet` toàn màn | Sidebar thu icon `[ASSUMPTION]` | `dashboard-sidebar` đầy đủ; bảng Đơn dạng `Table` |
| Màn quét CTV | Toàn màn, dọc | Như điện thoại | Như điện thoại (không tối ưu desktop) |
| Landing BTC | Một cột, CTA xếp chồng | 2 cột | 2–3 cột |

Nền tảng (trình duyệt: xem Foundation): camera qua `getUserMedia` (HTTPS, NFR-6). Rung qua Vibration API (Safari iOS không hỗ trợ — chỉ là tính năng bổ sung). Thanh toán mở trang Tingee bằng redirect toàn trang, giống nhau trên điện thoại và desktop (không popup, AD-6). OG preview cho Zalo/Facebook (FR-10). Safe-area inset cho thanh dính đáy.

## Open Questions

Nhóm theo người quyết; số thứ tự liên tục để dẫn chiếu ("Open Questions #n"). Câu hỏi mở của PRD dẫn là "PRD OQ #n".

**PM**

1. **Phòng chờ** khi Sự kiện đông (NFR-3, PRD OQ #5): Người mua thấy gì.
2. ~~**2FA Owner**~~ — **Đã chốt (30/10/2026), sau đó gỡ (01/12/2026):** không có 2FA; thao tác nhạy cảm xác nhận lại bằng mật khẩu (PRD FR-1).
3. **Tra tay theo tên + số cuối SĐT** vượt phạm vi FR-29 (SĐT/email đầy đủ là bắt buộc, đã có) — PM/Architecture xác nhận (quyền riêng tư: CTV thấy danh sách tên khớp). Đây là nơi theo dõi chính của `[ASSUMPTION]` này.
4. **Email + liên hệ BTC cho mọi loại Cần xử lý** — kênh liên hệ BTC đã có: SĐT và email BTC nhập khi tạo BTC (Story 2.1). Còn chờ PM xác nhận việc gửi email cho mọi loại. Đây là nơi theo dõi chính của `[ASSUMPTION]` này.
5. **Hàng "Cần xử lý" gộp cấp BTC** vượt phạm vi FR-31 — PM xác nhận.
6. ~~**Người mua thấy gì với QR tĩnh khi BTC bị ngắt dịch vụ** (PRD OQ #4).~~ Đã chốt 03/11/2026: thanh toán chỉ qua Gateway (AD-6), không dùng QR tĩnh.
7. **Thứ tự ưu tiên `status-banner`** (đề xuất ở Component Patterns › Thứ tự ưu tiên `status-banner`) và banner nào đóng được — PM xác nhận.
8. **Xử lý Đơn đang Chờ thanh toán khi Hủy Sự kiện**, đánh dấu "Đã hoàn tay" hàng loạt và bỏ đánh dấu (Flow 4) — PM xác nhận.
9. **Quyền còn lại của BTC khi bị khóa** (xem Đơn, check-in, xuất CSV) và quy trình Quản trị Tingee (PRD OQ #7).
10. **Báo cáo Sự kiện có cần đăng nhập không** (FR-35).

**Architecture**

11. ~~**Chi tiết Vé qua link chia sẻ**~~ — **Đã chốt (Architecture AD-29):** không cần đăng nhập, thấy Mã QR vé, không thấy thông tin cá nhân của Người mua; chi tiết ở State Patterns › Chi tiết Vé qua link chia sẻ.
12. ~~**Retry an toàn khi Gửi Đơn / tạo link lỗi**~~ — **Đã chốt:** khóa chống trùng `Idempotency-Key` (AD-31); thử lại tạo link cho cùng Đơn trong 60 giây (AD-5).
13. **Vé khi mất mạng ở cổng**: Chi tiết Vé có cần lưu sẵn để mở offline không (hiện dựa vào tra tay FR-29).

**UX**

14. **Khoảng chờ hiện `reassurance-line`** trên Trang Đơn — đề xuất ~2 phút.
15. **Âm thanh/rung cho kết quả xanh** trên Màn quét.

`[ASSUMPTION]` inline không có trong danh sách trên là mặc định UX (copy, nhãn nút, chi tiết tương tác), không chặn triển khai; chúng nằm ở Foundation, Component Patterns, State Patterns (mọi nhóm), Interaction Primitives, Responsive & Platform và Flow 4.
