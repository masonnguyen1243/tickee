---
title: Tickee
status: final
created: 2026-10-27
updated: 2026-12-26
---

# PRD: Tickee — MVP v1
*Tên làm việc — cần xác nhận.*

## 0. Mục đích tài liệu

PRD này mô tả các yêu cầu sản phẩm cho MVP của Tickee. Người đọc là đội sản phẩm, kinh doanh, thiết kế, phát triển và kiểm thử. PRD cũng là đầu vào cho các bước tiếp theo: UX, Architecture và chia Epic/Story. PRD kế thừa BRD *Tickee – BRD MVP v1* (26/10/2026) và *Ghi chú rà soát mô hình dữ liệu* (27/10/2026). Khi hai nguồn này khác với PRD, **PRD là bản có hiệu lực**. Các điểm PRD đổi so với BRD được ghi ở §11.3.

Cách đọc tài liệu:
- Mọi thuật ngữ dùng đúng như định nghĩa trong Glossary (§3).
- Tính năng được nhóm ở §4. Mỗi FR mang mã toàn cục FR-1…FR-N, mã này không dùng chung với số FR trong BRD. FR được xếp theo nhóm chức năng, nên FR-38 (§4.1) và FR-37 (§4.2) không nằm theo thứ tự số.
- Phần **Hệ quả** của mỗi FR gồm các điều kiện kiểm thử được.
- FR không ghi mức ưu tiên là Must. Chỉ các FR Should hoặc Could mới được ghi rõ mức ưu tiên.
- Các giả định chưa được xác nhận gắn thẻ `[ASSUMPTION]` ngay tại chỗ và được tổng hợp ở §14.
- Chi tiết kỹ thuật và các phương án đã cân nhắc nằm trong `addendum.md`.

## 1. Vision

Tickee là nền tảng bán vé sự kiện cho các ban tổ chức (BTC) vừa và nhỏ ở Việt Nam, chạy trên hạ tầng thanh toán Tingee. BTC tạo trang Sự kiện trong vài phút và gửi link lên nhóm Zalo hoặc Facebook. Người mua trả tiền trên trang thanh toán của Tingee là nhận Vé ngay. Tiền vé chuyển thẳng vào tài khoản của BTC, Tickee không giữ đồng nào. Hệ thống tự khớp từng giao dịch, nên BTC không còn phải dò sao kê hay xem ảnh chụp chuyển khoản. Ngày diễn ra Sự kiện, CTV quét Vé bằng trình duyệt trên điện thoại, không cần cài app.

Tickee thay cho cách làm thủ công hiện nay: Google Forms, ảnh chụp giao dịch, đối chiếu sao kê bằng mắt và điểm danh trên giấy. Phí của Tickee cũng thấp hơn nhiều lần so với các sàn vé lớn. Sàn vé thu 8–15% kèm phí cố định và giữ tiền 7–14 ngày. Ở MVP Tickee chưa thu phí BTC. Phí dịch vụ của Tingee (Token) do Tickee chịu, cả ở MVP và khi ra mắt chính thức (§7). Cách Tickee thu phí sẽ chốt sau MVP.

Đích đến lâu dài: **Tickee là nền tảng đầu tiên giới trẻ nghĩ đến khi muốn tổ chức một sự kiện hay workshop.**

## 2. Người dùng mục tiêu

Các phân khúc ban đầu: thể thao phong trào (Pickleball, cầu lông, bóng đá phủi, chạy CLB), workshop và networking, phòng trà, livehouse, hài độc thoại, sự kiện sinh viên. Quy mô mỗi Sự kiện từ 30 đến 300 khách.

### 2.1 Jobs To Be Done

- **BTC:** "Mở bán vé thật nhanh và nhận tiền ngay vào tài khoản của mình để kịp chi trả chi phí tổ chức, không phải duyệt tay từng người."
- **BTC:** "Biết chính xác ai đã trả tiền và ai đã vào cổng, ai mua là người thật chứ không phải bot. Không sợ bán quá số suất."
- **BTC:** "Không phải trả 10% doanh thu cho sàn vé, chỉ vì cần một cái QR và một danh sách khách."
- **Người mua:** "Mua xong là có vé ngay. Không phải gửi ảnh chụp chuyển khoản rồi chờ BTC nhắn xác nhận."
- **Người mua:** "Yên tâm rằng tiền chuyển thẳng cho BTC, và biết chính sách hoàn vé trước khi trả tiền."
- **CTV:** "Cho khách qua cổng thật nhanh và không nhầm lẫn, chỉ cần cái điện thoại."

### 2.2 Không phải người dùng (v1)

- BTC sự kiện lớn, trên 300 khách mỗi sự kiện, cần sơ đồ chỗ ngồi hoặc bán vé theo bàn.
- Người tìm sự kiện để tham gia. Tickee không phải chợ vé, nên không có trang khám phá sự kiện.
- BTC không có tài khoản ở ngân hàng mà Tingee hỗ trợ liên kết (FR-5).

### 2.3 Hành trình người dùng chính

- **UJ-1. Minh mua Vé giải Pickleball qua link trên mạng xã hội và nhận Vé ngay trên điện thoại.**
  - **Nhân vật và bối cảnh:** Minh chơi Pickleball phong trào. CLB ABC đăng giải "Đơn nam" giá 300.000đ lên nhóm Zalo và Facebook. Minh muốn mua nhanh vé cho mình và cho bạn đánh đôi.
  - **Điểm vào:** Minh bấm link trên mạng xã hội. Trang Sự kiện công khai mở trên trình duyệt điện thoại, không cần đăng nhập.
  - **Diễn biến:**
    1. Minh xem trang Sự kiện và chọn số lượng Vé. Một Đơn có thể gồm nhiều Hạng vé, ví dụ 1 "Đơn nam" và 1 "Đôi nam".
    2. Minh bấm "Mua" và điền form mua vé **một lần cho cả Đơn**: họ tên, SĐT, email, giới tính, tuổi và câu hỏi "Trình độ" của BTC. Minh không phải đăng nhập hay tạo tài khoản.
    3. Màn thanh toán hiện số tiền của Đơn, BTC nhận tiền và đếm ngược 15 phút. Minh bấm "Thanh toán", được chuyển sang trang thanh toán của Tingee, trả tiền ở đó rồi quay lại Tickee.
  - **Cao trào:** Trang Đơn trên Tickee tự chuyển sang "Thành công" và hiện từng Vé, mỗi Vé có một Mã QR vé riêng. Cùng lúc đó Minh nhận email có ảnh Mã QR vé của từng Vé.
  - **Kết thúc:** Mã QR vé chỉ hiện trên web một lần, nên từ đó Minh xem Vé trong email. Minh gửi ảnh Mã QR của một Vé cho bạn đánh đôi để mỗi người tự vào cổng. Ngày thi đấu, CTV quét từng Vé ở cổng. Sau khi Sự kiện kết thúc, Mã QR vé không check-in được nữa. → FR-3, FR-12–FR-18, FR-22–FR-24.
  - **Tình huống lỗi:**
    - Minh chưa trả tiền khi link thanh toán hết hạn. Màn hình báo hết hạn, chỗ được trả lại, Minh phải mua lại từ đầu. → FR-14.
    - Tingee báo số tiền nhận được khác số tiền của Đơn. Hệ thống không phát Vé tự động, Đơn vào hàng "Cần xử lý". → FR-21.
    - Đến cổng Minh không mở được Vé. Minh đọc SĐT hoặc email đã điền khi mua. Người có quyền Soát vé ở Sự kiện (CTV, Owner hoặc Thành viên Sự kiện khác được cấp quyền này) tra theo thông tin đó rồi check-in tay. → FR-29.

- **UJ-2. Anh Tuấn, chủ nhiệm CLB ABC, mở bán giải Pickleball đầu tiên trên Tickee và thấy tiền về thẳng tài khoản CLB.**
  - **Nhân vật và bối cảnh:** Anh Tuấn tổ chức giải phong trào cho CLB. Trước đây anh thu tiền bằng Google Forms rồi dò sao kê. Anh biết đến Tickee qua giới thiệu và quảng cáo của Tingee.
  - **Điểm vào:** Anh chưa có Tài khoản Tickee, mở Tickee từ link giới thiệu của Tingee.
  - **Diễn biến:**
    1. Anh đăng ký Tài khoản Tickee bằng một form (tên CLB, SĐT, mật khẩu); BTC được tạo cùng lúc và anh là Owner.
    2. Anh bấm "Liên kết tài khoản ngân hàng", chọn ngân hàng của CLB và xác nhận với ngân hàng ngay trong Tickee. Anh không cần có tài khoản Tingee và không phải nhập key nào. Xong bước này là mở bán được Vé có phí.
    3. Anh tạo Sự kiện: tên, thời gian, địa điểm, mô tả, ảnh, chính sách hoàn vé. Sau đó tạo các Hạng vé với giá, số suất và thời gian mở/đóng bán.
    4. Anh cấu hình form mua vé: các trường mặc định và câu hỏi riêng của BTC.
    5. Anh mở bán và gửi link vào nhóm Zalo và Facebook của CLB.
  - **Cao trào:** Đơn đầu tiên được thanh toán. Tiền vào thẳng tài khoản CLB, Đơn tự duyệt, dashboard hiện ngay tên Người mua. Anh Tuấn không phải dò sao kê.
  - **Kết thúc:** Anh theo dõi doanh thu, số Vé theo Hạng vé và danh sách Người mua trên dashboard, có thể xuất CSV hoặc đồng bộ Google Sheets. Tiền vé đã về được dùng để chi trả chi phí tổ chức trước ngày thi đấu. → FR-1, FR-2, FR-5, FR-7–FR-11, FR-31, FR-32.
  - **Tình huống lỗi:** Tingee báo một Đơn nhận thiếu tiền. Đơn không được duyệt mà nằm trong hàng "Cần xử lý" chờ anh Tuấn kiểm tra và quyết định. → FR-21.

- **UJ-3. Lan, sinh viên được CLB ABC nhờ soát vé, cho khách qua cổng nhanh chỉ bằng điện thoại.**
  - **Nhân vật và bối cảnh:** Lan là CTV, không thuộc BTC. Sáng ngày thi đấu Lan đứng cổng cùng vài CTV khác.
  - **Điểm vào:** Anh Tuấn tạo cho Lan Tài khoản Thành viên `clbabc.lan` trên dashboard, gán vào Sự kiện với quyền Soát vé, rồi gửi tên đăng nhập và mật khẩu cho Lan.
  - **Diễn biến:**
    1. Lan đăng nhập và vào thẳng màn hình quét của đúng Sự kiện được giao. Lan không thấy dữ liệu nào khác của BTC.
    2. Khách đưa Vé, Lan quét Mã QR vé bằng camera điện thoại.
    3. Vé hợp lệ: báo xanh, "thành công", kèm tên khách và Hạng vé. Vé đã check-in: báo đỏ, có âm thanh, kèm giờ check-in và người quét lần trước. Vé không hợp lệ: báo đỏ, có âm thanh, "vé không hợp lệ".
    4. Nhiều CTV quét song song ở các cổng. BTC theo dõi số người đã vào theo thời gian thực.
  - **Cao trào:** Khách qua cổng liên tục. Mỗi lượt quét Lan chỉ cần liếc: xanh thì cho vào, đỏ thì dừng lại.
  - **Kết thúc:** Sự kiện kết thúc thì quyền soát vé của Lan tự hết. Tài khoản của Lan vẫn còn; anh Tuấn gán Lan vào Sự kiện sau, hoặc khóa hay xóa tài khoản. Anh Tuấn thu hồi quyền của Lan được bất kỳ lúc nào. → FR-2, FR-26–FR-30.
  - **Tình huống lỗi:** Khách không mở được Vé. Lan tra theo SĐT hoặc email của khách, chỉ thấy tên và Hạng vé chứ không thấy Mã QR vé, rồi check-in tay. → FR-29.

## 3. Glossary

- **Tingee** — Hạ tầng thanh toán (cổng thanh toán Payment Gateway) và đối soát mà Tickee chạy trên đó. Tingee là nguồn dữ liệu gốc về tiền và Token, kết nối với 14 ngân hàng.
- **Quản trị Tingee** — Nhân sự vận hành nội bộ của Tingee: hỗ trợ, xử lý báo cáo vi phạm, khóa Sự kiện hoặc BTC, nhận cảnh báo hệ thống. "Đội vận hành" trong PRD này là những người này.
- **Tài khoản Tickee** — Danh tính đăng nhập do BTC tự đăng ký bằng SĐT, email (bắt buộc từ 29/12/2026) và mật khẩu. Người đăng ký là Owner của BTC tạo cùng lúc (FR-1). Tài khoản Tickee không làm Thành viên Sự kiện được. *(09/12/2026.)*
- **Tài khoản Thành viên** — Tài khoản do Owner tạo cho người làm cùng, thuộc đúng một BTC. Đăng nhập bằng tên đăng nhập và mật khẩu do Owner đặt. Không có SĐT, email hay BTC riêng (FR-2). *(09/12/2026: thay lời mời qua email và link soát vé chung.)*
- **BTC (Ban tổ chức)** — Tổ chức bán Vé trên Tickee. Mỗi BTC có một Merchant con trên Tingee và có thể liên kết nhiều tài khoản nhận tiền, trong đó đúng một tài khoản mặc định. BTC có đúng một Owner và có thể có các Tài khoản Thành viên.
- **Owner** — Chủ của BTC và của mọi Sự kiện thuộc BTC. Mỗi BTC có đúng một Owner. Chỉ Owner được tạo Sự kiện, liên kết tài khoản nhận tiền, tạo Tài khoản Thành viên và cấp quyền quản lý cho họ.
- **Thành viên Sự kiện** — Tài khoản Thành viên được Owner gán vào một Sự kiện của BTC, kèm một tập quyền (FR-4). Thành viên Sự kiện không thấy Sự kiện khác của BTC. Một tài khoản gán vào hai Sự kiện có hai tập quyền độc lập. *(06/12/2026: thay vai Admin toàn BTC. 09/12/2026: chỉ Tài khoản Thành viên mới là Thành viên Sự kiện.)*
- **CTV (Cộng tác viên soát vé)** — Thành viên Sự kiện chỉ có quyền Soát vé. Quyền Soát vé tự hết khi Sự kiện kết thúc hoặc bị hủy.
- **Người mua** — Người đặt Đơn. Người mua không có tài khoản và không đăng nhập; Tickee nhận diện Người mua theo email điền trong form mua vé. Một Người mua có thể mua nhiều Vé trong một Đơn. *(01/12/2026.)*
- **Master Merchant** — Tài khoản merchant của Tickee trên Tingee. Mọi lệnh gọi tới Tingee ký bằng key của tài khoản này, và Tingee trừ Token ở đây. *(02/12/2026.)*
- **Merchant con** — Tài khoản merchant của một BTC trên Tingee, nằm dưới Master Merchant. Tickee tạo Merchant con bằng tên và SĐT của BTC. *(02/12/2026: thay cho bộ Client ID và Secret Token riêng của từng BTC.)*
- **Tài khoản nhận tiền** — Tài khoản ngân hàng BTC đã liên kết ngay trong Tickee để nhận tiền vé (Tingee gọi là VA của Merchant con).
- **Sự kiện** — Một buổi hoặc một giải có thời gian và địa điểm, thuộc một BTC. Mỗi Sự kiện có một hoặc nhiều Hạng vé.
- **Sự kiện kết thúc** — Mốc Sự kiện chuyển sang "Đã kết thúc". Hệ thống tự chuyển vào mốc muộn hơn trong hai mốc: 23:59 của ngày kết thúc đã khai báo, hoặc giờ kết thúc đã khai báo cộng 6 tiếng. Owner, hoặc Thành viên Sự kiện có quyền Vòng đời Sự kiện, có thể bấm "Kết thúc" sớm hơn. Từ mốc này Mã QR vé không check-in được nữa và quyền Soát vé của người không phải Owner hết hạn.
- **Sự kiện miễn phí** — Sự kiện mà mọi Hạng vé đều có giá 0đ. Không tạo link thanh toán và không tiêu Token.
- **Hạng vé** — Một loại Vé trong Sự kiện, có giá, số suất và thời gian mở/đóng bán.
- **Đơn** — Một lần mua của Người mua trong một Sự kiện. Một Đơn gồm một hoặc nhiều Vé thuộc một hoặc nhiều Hạng vé. Mỗi Đơn có một mã Đơn. Với Đơn có phí, mã Đơn là `orderId` gửi cổng thanh toán Tingee, không phải `billId`; Đơn có phí trả tiền qua một link thanh toán. Form mua vé được điền một lần cho cả Đơn.
- **Vé** — Quyền vào cổng của một người, được phát khi Đơn đã thanh toán. Mỗi Vé có một Mã QR vé riêng.
- **Mã QR vé** — Mã QR có chữ ký số trên mỗi Vé, dùng để check-in. Mã này chỉ dùng để check-in, không dùng để thanh toán.
- **Link thanh toán** — Link tới trang thanh toán của Tingee Payment Gateway, tạo riêng cho từng Đơn có phí, đúng số tiền của Đơn, hết hạn sau 15 phút. Người mua được chuyển hẳn sang trang này (redirect toàn trang), trả tiền ở đó rồi quay về Trang Đơn của Tickee. Tickee không tự hiển thị mã QR thanh toán, không dùng QR tĩnh hay Deep Link. *(Thay mục "QR thanh toán" (QR động, QR tĩnh) từ 09/11/2026, theo Architecture AD-6.)*
- **Giữ chỗ** — Số suất tạm khóa cho một Đơn chưa thanh toán, kéo dài theo thời hạn link thanh toán (15 phút). Chỗ được trả lại theo các điều kiện ở FR-14, hoặc khi Tingee từ chối tạo link vì dịch vụ bị ngắt (FR-15).
- **IPN** — Thông báo giao dịch Tingee gửi về Tickee, có kèm số tiền thực nhận.
- **Đối soát bù** — Việc Tickee chủ động hỏi Tingee về trạng thái thanh toán của Đơn trên cổng thanh toán khi IPN đến trễ hoặc bị mất.
- **Token** — Đơn vị phí dịch vụ do Tingee quản lý. Tingee trừ Token của Tickee (Master Merchant) mỗi khi gửi IPN về một giao dịch. BTC không trả và không thấy Token. Token không quy đổi ngược ra tiền và không chuyển nhượng được.
- **Cần xử lý** — Hàng các giao dịch hoặc Đơn mà hệ thống không tự phát Vé được, gồm năm loại: "Lệch số tiền", "Thanh toán mồ côi" (tiền về sau khi đã trả lại chỗ mà Hạng vé đã hết), "Giao dịch chưa khớp" (tiền về với mã Đơn không tồn tại), "Thanh toán trùng" (tiền về cho Đơn đã thanh toán, đã hủy hoặc đã hoàn) và "Sự kiện đã hủy" (tiền về sau khi Sự kiện bị hủy).
- **Trang Đơn** — Trang xem trạng thái của một Đơn, mở bằng link có mã truy cập riêng của Đơn đó, không cần đăng nhập. Ngay sau khi Vé được phát, trang hiện các Vé kèm Mã QR vé đúng một lần (FR-22).
- **Mở công khai** (ra mắt chính thức) — Mốc sau MVP, khi Tickee đạt đủ các điều kiện ở §11.4, trong đó có KYC. Trước mốc này BTC nào cũng đăng ký và bán Vé có phí được, nhưng chưa qua KYC (R-1). `[ASSUMPTION: bỏ Closed Beta nhưng vẫn giữ mốc này; chờ Mason xác nhận]`
- **Check-in** — Lượt xác nhận một Vé đã vào cổng. Mỗi Vé chỉ check-in thành công một lần.

**Trạng thái Đơn:**

| Trạng thái | Ý nghĩa |
|---|---|
| Chờ thanh toán | Đang Giữ chỗ, chờ Người mua trả tiền qua link thanh toán |
| Đã thanh toán | Đã khớp IPN và phát Vé |
| Hết hạn | Đơn chưa thanh toán đã trả lại chỗ, theo các điều kiện ở FR-14 và FR-15. Nếu tiền về muộn sau đó, Đơn chuyển sang Đã thanh toán (còn chỗ) hoặc Cần xử lý (hết chỗ) |
| Cần xử lý | Lệch số tiền, Thanh toán mồ côi, Giao dịch chưa khớp, Thanh toán trùng hoặc Sự kiện đã hủy |
| Đã hủy | Sự kiện bị hủy, hoặc BTC từ chối Đơn đang Cần xử lý |
| Đã hoàn tay | BTC tự chuyển hoàn tiền ngoài hệ thống rồi đánh dấu |

**Trạng thái Vé:** Hợp lệ → Đã check-in, hoặc Hợp lệ → Đã hủy.

**Trạng thái Sự kiện:** Nháp → Đang mở bán → Đã kết thúc. Từ trạng thái Đang mở bán, Sự kiện có thể chuyển sang Ẩn, Đã hủy, hoặc Bị khóa (do Quản trị Tingee). "Tạm ngừng bán" không phải một trạng thái riêng. Đây là thông báo hiện trên Sự kiện đang mở bán khi hệ thống tạm thời không bán được Vé có phí, vì dịch vụ thanh toán bị ngắt ở cấp nền tảng, cấp BTC hoặc cấp tài khoản nhận tiền (FR-15).

`[ASSUMPTION: danh sách trạng thái Đơn, Vé và Sự kiện do PM đề xuất; Architecture chốt máy trạng thái chi tiết]`

## 4. Tính năng

### 4.1 Tài khoản và phân quyền

**Mô tả:** BTC đăng nhập bằng Tài khoản Tickee (SĐT hoặc email cộng mật khẩu); người làm cùng BTC đăng nhập bằng Tài khoản Thành viên do Owner tạo (tên đăng nhập cộng mật khẩu). *(09/12/2026.)* Người mua không có tài khoản và không phải đăng nhập (FR-3). Hiện thực hóa UJ-1, UJ-2, UJ-3.

#### FR-1: Đăng ký và đăng nhập
BTC đăng ký Tài khoản Tickee bằng một form duy nhất: tên ban tổ chức, SĐT, email (bắt buộc từ 29/12/2026), địa chỉ (không bắt buộc) và mật khẩu, kèm đồng ý xử lý dữ liệu cá nhân. Đăng ký xong thì tài khoản, BTC (người đăng ký là Owner) và Merchant con trên Tingee cùng được tạo (FR-5). Tài khoản Tickee đăng nhập bằng SĐT hoặc email cộng mật khẩu. Tài khoản Thành viên (FR-2) đăng nhập bằng tên đăng nhập cộng mật khẩu, trên cùng một ô đăng nhập. *(09/12/2026: viết lại theo thay đổi ngày 03/12/2026, bỏ Google, OTP qua email và 2FA; thêm tên đăng nhập.)*

**Hệ quả:**
- Ô đăng nhập nhận SĐT, email hoặc tên đăng nhập; hệ thống phân biệt theo dạng nhập vào.
- Thông báo lỗi không cho biết một SĐT, email hay tên đăng nhập có tồn tại hay không. Ngoại lệ: form đăng ký báo SĐT hoặc email đã được dùng, và form tạo Tài khoản Thành viên báo tên đăng nhập đã được dùng (FR-2).
- Mật khẩu từ 8 đến 128 ký tự, có ít nhất một chữ in hoa và một ký tự đặc biệt. Luật này áp cho mọi mật khẩu mới, kể cả mật khẩu Owner đặt cho Tài khoản Thành viên.
- Sai mật khẩu nhiều lần thì tạm khóa đăng nhập, theo cùng một luật cho mọi loại tài khoản.
- Tài khoản Tickee có email tự đặt lại mật khẩu bằng mã gửi qua email (hiệu lực 5 phút, tối đa 5 lần nhập sai). Tài khoản Tickee không có email phải nhờ Quản trị Tingee đặt lại. `[ASSUMPTION: ở MVP đây là quy trình thủ công bằng công cụ nội bộ, không có màn hình trong /admin]` Tài khoản Thành viên chỉ được Owner đặt lại mật khẩu (FR-2).
- Thao tác nhạy cảm luôn yêu cầu nhập lại mật khẩu ngay lúc thao tác: đổi SĐT liên hệ của BTC (cũng là SĐT đăng nhập của Owner; ngoại lệ ở gạch đầu dòng dưới), đổi tài khoản nhận tiền mặc định, hủy liên kết tài khoản nhận tiền, chọn tài khoản nhận tiền cho một Sự kiện, chuyển quyền Owner.
- Owner đang giữ nhiều BTC đổi SĐT liên hệ của một BTC thì chỉ số của BTC đó đổi, SĐT đăng nhập giữ nguyên, và không phải nhập lại mật khẩu. *(26/12/2026: Mason chốt; chấp nhận rủi ro người cầm phiên Owner bị lộ đổi được số liên hệ mà Người mua thấy.)*
- Tạo Tài khoản Thành viên, đặt lại mật khẩu, mở khóa, gán hoặc sửa quyền (kể cả ngoài Soát vé) không hỏi lại mật khẩu Owner; Owner nhận email tóm tắt (gom trong 5 phút) mỗi khi có tài khoản được tạo, đặt lại mật khẩu, mở khóa, hoặc được gán hay sửa quyền ở Sự kiện mà tập quyền sau lệnh có quyền ngoài Soát vé. *(11/12/2026: Mason bỏ bước nhập lại mật khẩu ở 5 thao tác này, thay luật 09/12/2026; chấp nhận rủi ro người cầm phiên Owner bị lộ tạo được tài khoản, email tóm tắt là lớp báo động.)*
- Nhập sai mật khẩu xác nhận 5 lần liên tiếp thì tạm khóa 15 phút.
- Tài khoản Tickee và Tài khoản Thành viên không có xác thực hai lớp ở MVP. Quản trị Tingee theo FR-4.

**Ngoài phạm vi:** xác minh SĐT (chưa có kênh SMS), xác minh email, đăng nhập bằng Google, SSO tài khoản Tingee `[ASSUMPTION: SSO Tingee để sau MVP]`.

#### FR-2: BTC, Tài khoản Thành viên và Thành viên Sự kiện
Một Tài khoản Tickee đăng ký là Owner của một BTC (FR-1). Owner tạo Tài khoản Thành viên cho người làm cùng, gán họ vào từng Sự kiện với tập quyền tự chọn (FR-4), sửa quyền và thu hồi bất kỳ lúc nào. *(06/12/2026: quyền cấp theo từng Sự kiện, không còn vai Admin toàn BTC. 09/12/2026: Owner tự tạo tài khoản, thay lời mời qua email và link soát vé chung.)*

**Hệ quả:**
- Khi tạo tài khoản, Owner đặt tên đăng nhập, tên hiển thị và mật khẩu, rồi tự gửi cho người dùng tài khoản.
- Không có ô tích xác nhận khi tạo; BTC tự báo cho người dùng tài khoản rằng BTC lưu tên của họ (§8). *(11/12/2026: Mason bỏ ô tích "Tôi đã báo người dùng tài khoản…".)*
- Tên đăng nhập gồm tiền tố của BTC, dấu chấm và phần tên (vd. `clbabc.lan`), chỉ dùng chữ thường không dấu, số, `-` và `_`. Độ dài cụ thể do Architecture chốt.
- Owner chọn tiền tố một lần, ở lần tạo tài khoản đầu tiên, và không đổi được.
- Tên đăng nhập là duy nhất trên Tickee. Form tạo tài khoản báo khi tiền tố hoặc tên đã được dùng; đây là ngoại lệ có chủ đích với luật không lộ tồn tại ở FR-1, vì chỉ Owner thấy form này.
- Người dùng tài khoản không tự đổi mật khẩu. Owner đặt lại khi cần, và mọi phiên đang mở của tài khoản đó bị đăng xuất.
- Tài khoản Thành viên bị tạm khóa vì đăng nhập sai nhiều lần (FR-1) hiện rõ trong danh sách của Owner, và Owner gỡ khóa được ngay.
- Tạm khóa không đăng xuất phiên đang mở. CTV đang quét không bị gián đoạn khi người khác cố tình nhập sai tên đăng nhập của họ.
- **Khóa:** đăng xuất mọi phiên, không đăng nhập được, giữ nguyên các lần gán Sự kiện. Mở khóa thì các quyền còn hạn dùng lại được ngay. Đăng nhập vào tài khoản bị khóa nhận lỗi chung như sai mật khẩu; đang trong phiên thì thấy "Tài khoản đã bị khóa. Liên hệ BTC."
- **Xóa:** không hoàn tác; đăng xuất mọi phiên, thu hồi mọi lần gán Sự kiện, tài khoản biến khỏi danh sách của BTC. Tên hiển thị vẫn còn trong lịch sử check-in và nhật ký. Tên đăng nhập đã xóa không dùng lại được.
- Đăng nhập xong: Tài khoản Thành viên có đúng một Sự kiện còn quyền thì vào thẳng Sự kiện đó (chỉ có quyền Soát vé thì vào màn hình check-in); có nhiều thì chọn từ danh sách; không còn Sự kiện nào thì thấy "Bạn chưa được giao Sự kiện nào. Liên hệ BTC đã cấp tài khoản cho bạn."
- Chỉ Owner được tạo, khóa, xóa, đặt lại mật khẩu, và gán tài khoản vào Sự kiện với quyền ngoài Soát vé. Gán và thu hồi người chỉ có quyền Soát vé theo FR-26.
- Thu hồi và sửa quyền có hiệu lực ngay ở thao tác kế tiếp của người đó. Owner khôi phục được Thành viên đã bị thu hồi.
- Một Tài khoản Thành viên được gán vào nhiều Sự kiện của cùng BTC, mỗi Sự kiện một tập quyền. Tài khoản Thành viên không dùng được ở BTC khác, không là Owner được và không nhận chuyển quyền Owner được. Người làm cho hai BTC dùng hai Tài khoản Thành viên, mỗi BTC tạo một.
- Tài khoản Thành viên không có email, nên chỉ nhận thông báo trên dashboard (FR-4).
- Owner chuyển quyền Owner bằng cách nhập email người nhận; quyền chỉ chuyển sau khi người đó nhận bằng Tài khoản Tickee có đúng email. Owner cũ không tự nhận quyền gì ở BTC sau khi chuyển.
- Mọi thay đổi về tài khoản và phân quyền đều được ghi nhật ký (NFR-11).

#### FR-3: Mua vé không cần đăng nhập
Người mua xem trang Sự kiện, đặt Đơn và trả tiền mà không cần đăng nhập hay tạo tài khoản. Hiện thực hóa UJ-1. *(01/12/2026: thay yêu cầu đăng nhập khi bấm "Mua".)*

**Hệ quả:**
- Bấm "Mua" là vào thẳng form mua vé, giữ nguyên Hạng vé và số lượng đã chọn.
- Đơn gắn với email điền trong form. Mỗi email chỉ có một Đơn đang Chờ thanh toán trong cùng một Sự kiện. Vì vậy người gõ email của người khác biết được email đó đang có Đơn chờ, hoặc đã đủ Vé miễn phí, ở Sự kiện này, nhưng không mở được Đơn. *(26/12/2026: Mason chấp nhận.)*
- Số lần tạo Đơn bị giới hạn theo email và theo IP, để hạn chế bot giữ chỗ (R-16).
- Trang Đơn chỉ mở được bằng link có mã truy cập của Đơn. Thiếu mã hoặc sai mã thì báo "Không tìm thấy Đơn này", không cho biết Đơn có tồn tại hay không.
- Người mua đồng ý xử lý dữ liệu cá nhân theo NĐ 13/2023 ở mỗi lần gửi Đơn: form ghi rõ thông tin được chia sẻ cho BTC nào, và gửi Đơn là đồng ý để Tickee cùng BTC đó xử lý, kèm link Chính sách dữ liệu. BTC đồng ý khi tạo Tài khoản Tickee (FR-1). `[ASSUMPTION: chờ pháp chế xác nhận cách thu đồng ý này đủ]`

#### FR-38: Xóa Tài khoản Tickee và rút lại đồng ý
Người mua và Owner yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý xử lý dữ liệu qua kênh liên hệ của Tingee. Quản trị Tingee xác minh người yêu cầu rồi thực hiện bằng lệnh nội bộ; không có màn hình trong `/admin`. *(26/12/2026: Mason thu gọn, vì dự kiến ít yêu cầu.)* `[ASSUMPTION: PM đề xuất, bổ sung theo NĐ 13/2023; 12/12/2026: Quản trị Tingee làm thay vì Người mua không có tài khoản đăng nhập — chờ pháp chế xác nhận cách này đủ]`

**Hệ quả:**
- Trang chính sách dữ liệu, màn đồng ý và chân email Vé ghi rõ kênh nhận yêu cầu, không hứa tự làm được trong Tickee.
- Sau khi xóa, Owner cũ không đăng nhập được nữa, và người đó không còn xuất hiện trong dữ liệu Người mua của các Sự kiện sắp diễn ra.
- Dữ liệu giao dịch mà pháp luật bắt buộc lưu vẫn được giữ, ở dạng tối thiểu. Thời hạn lưu do pháp chế chốt.
- Đơn đang Cần xử lý hoặc còn chờ hoàn tiền: giữ email và SĐT trên Đơn đó để BTC liên hệ hoàn tiền; khoản đó đóng thì tự ẩn danh. Dữ liệu khác xóa ngay. *(26/12/2026)* `[ASSUMPTION: chờ pháp chế]`
- Còn Đơn đang Chờ thanh toán thì chưa xóa, chờ Đơn đó kết thúc.
- Quản trị Tingee thấy trước Vé còn hiệu lực của Sự kiện chưa diễn ra trước khi xác nhận.
- Người đang là Owner của một BTC phải chuyển quyền Owner (FR-2) trước khi xóa được.
- Tài khoản Thành viên không đi qua yêu cầu này; Owner xóa theo FR-2. *(09/12/2026)*

#### FR-4: Ma trận phân quyền

*(06/12/2026: thay ma trận Owner / Admin / CTV bằng quyền theo từng Sự kiện. 09/12/2026: Thành viên Sự kiện là Tài khoản Thành viên do Owner tạo; quyền ngoài Soát vé tự hết sau 30 ngày.)*

Quyền cấp BTC, chỉ Owner có:

| Chức năng | Owner | Thành viên Sự kiện | Người mua |
|---|---|---|---|
| Tạo Sự kiện | Có | Không | Không |
| Liên kết và chọn tài khoản nhận tiền, của BTC và của từng Sự kiện | Có | Không | Không |
| Tạo, khóa, xóa, đặt lại mật khẩu Tài khoản Thành viên | Có | Không | Không |
| Gán vào Sự kiện, sửa quyền, thu hồi, khôi phục Thành viên Sự kiện | Có | Chỉ gán, thu hồi, khôi phục với đúng quyền Soát vé, khi có quyền Quản lý CTV; không đổi tập quyền của ai | Không |
| Cài đặt BTC, chuyển quyền Owner | Có | Không | Không |
| Tổng quan và Đơn hàng gộp mọi Sự kiện của BTC | Có | Không | Không |

Quyền cấp Sự kiện. Owner có sẵn mọi quyền ở mọi Sự kiện của BTC; Thành viên Sự kiện chỉ có những quyền Owner đã chọn cho họ ở Sự kiện đó:

| Quyền | Cho phép |
|---|---|
| Sửa Sự kiện | Sửa thông tin, Hạng vé, form mua, giới hạn Vé/Đơn. Không gồm kết nối Google Sheets (chỉ Owner, FR-32) |
| Vòng đời Sự kiện | Mở bán, ẩn, hiện lại, kết thúc sớm, hủy Sự kiện |
| Xem Đơn | Xem tổng quan, Đơn, doanh thu, danh sách hoàn tiền, số check-in; xuất CSV |
| Xử lý "Cần xử lý" | Ghép tay, duyệt tay, từ chối, đánh dấu "Đã hoàn tay" |
| Quản lý CTV | Gán Tài khoản Thành viên có sẵn của BTC vào Sự kiện với quyền Soát vé; thu hồi và khôi phục người chỉ có quyền Soát vé. Không tạo tài khoản, không đặt lại mật khẩu |
| Soát vé | Quét Mã QR vé; tra Vé theo SĐT/email tại cổng, không thấy Mã QR vé |

Có ba bộ quyền để chọn khi gán: "Soát vé" (chỉ quyền Soát vé), "Quản lý Sự kiện" (mọi quyền cấp Sự kiện) và "Tùy chọn" (Owner chọn từng quyền). Người mua chỉ xem được Đơn của mình, qua link Trang Đơn.

Quản trị Tingee không thuộc BTC nào. Quản trị Tingee có quyền xác nhận Merchant con của BTC khi SĐT bị trùng (FR-5), xem báo cáo vi phạm, khóa hoặc mở khóa Sự kiện và BTC, hủy Sự kiện đang bị khóa (FR-35), xem và mở lại dịch vụ thanh toán đang bị ngắt (FR-15), đặt lại mật khẩu cho Owner không có email (FR-1), xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý bằng lệnh nội bộ (FR-38). Đây là ngoại lệ duy nhất được xem dữ liệu của nhiều BTC, và mọi lần truy cập đều ghi nhật ký. `[ASSUMPTION: PM khôi phục từ BRD §12.2]`

**Hệ quả:**
- Không BTC nào đọc được dữ liệu của BTC khác (NFR-7). Thành viên Sự kiện chỉ đọc và ghi được dữ liệu của Sự kiện được giao, trong phạm vi quyền đã cấp; với họ, Sự kiện khác của cùng BTC giống như không tồn tại.
- Thành viên Sự kiện không thấy các mục cấp BTC (Tổng quan và Đơn hàng gộp, tài khoản nhận tiền, Cài đặt BTC). Danh sách Sự kiện và hàng "Cần xử lý" của họ chỉ gồm phần của Sự kiện được giao.
- Quyền Soát vé của Thành viên Sự kiện tự hết ở mốc Sự kiện kết thúc (§3) hoặc khi Sự kiện bị hủy.
- Các quyền khác tự hết 30 ngày sau mốc đó (mốc kết thúc, hoặc lúc hủy nếu hủy trước), để kịp xem Đơn và xử lý hoàn tiền. Owner thu hồi sớm hơn được bất kỳ lúc nào.
- Thời hạn luôn tính theo mốc hiện tại của Sự kiện: sửa giờ kết thúc thì thời hạn đổi theo.
- Khôi phục hay gán mới không làm quyền đã hết hạn sống lại. Gán vào Sự kiện đã quá thời hạn bị từ chối.
- Cảnh báo trên dashboard về một Sự kiện hiện cho Owner và cho Thành viên của đúng Sự kiện đó có quyền liên quan. Email về Sự kiện chỉ gửi Owner, vì Tài khoản Thành viên không có email. Cảnh báo cấp BTC (dịch vụ thanh toán, tài khoản nhận tiền) chỉ gửi Owner.
- Quản trị Tingee đăng nhập bằng mật khẩu và chỉ truy cập được từ dải IP cho phép. Không yêu cầu SSO hay 2FA (R-17). *(26/12/2026: Mason bỏ yêu cầu SSO nội bộ và 2FA của BRD §12.2.)*

### 4.2 Liên kết tài khoản nhận tiền

**Mô tả:** Owner liên kết tài khoản ngân hàng của BTC ngay trong Tickee để nhận tiền vé. Tickee là Master Merchant trên Tingee, mỗi BTC là một Merchant con. Liên kết xong là mở bán Vé có phí được. **KYC đầy đủ là điều kiện bắt buộc trước khi mở công khai.** Hiện thực hóa UJ-2. *(02/12/2026: thay cách BTC nhập key Tingee của mình.)*

#### FR-5: Tài khoản nhận tiền
Owner liên kết một hoặc nhiều tài khoản ngân hàng để nhận tiền vé, xác nhận với ngân hàng ngay trong Tickee. BTC không cần có tài khoản Tingee, không nhập key và không cấu hình gì trên Tingee.

**Hệ quả:**
- Tickee tạo Merchant con khi BTC đăng ký (FR-1). Tingee lỗi hoặc chậm thì đăng ký vẫn thành công; Merchant con được tạo lại sau, và trang Tài khoản nhận tiền có nút "Thử lại".
- SĐT của BTC đã thuộc một merchant có sẵn trên Tingee thì Tickee không tự gắn merchant đó. Owner đổi sang SĐT khác, hoặc chờ Quản trị Tingee xác nhận. Trong lúc chờ, BTC chưa liên kết được tài khoản (R-14).
- Thông tin tài khoản đã liên kết luôn đọc từ Tingee theo đúng Merchant con của BTC, không lấy từ dữ liệu trình duyệt gửi lên.
- Chưa liên kết được tài khoản VietinBank; trang báo rõ điều này.
- Tài khoản liên kết đầu tiên là tài khoản mặc định. Owner đổi tài khoản mặc định được.
- Owner chọn được tài khoản nhận tiền riêng cho từng Sự kiện. Sự kiện không chọn, hoặc tài khoản đã chọn không còn liên kết, thì nhận tiền vào tài khoản mặc định.
- Đổi tài khoản chỉ áp dụng cho Đơn mới. Đơn đã có link thanh toán không đổi.
- Owner hủy liên kết được từng tài khoản; Tickee chỉ ngừng dùng tài khoản đó (không xóa VA trên Tingee). Hủy tài khoản mặc định thì tài khoản liên kết sớm nhất còn lại thành mặc định; hủy hết thì BTC quay về "chưa có tài khoản nhận tiền".
- Đổi tài khoản mặc định, hủy liên kết và chọn tài khoản cho Sự kiện là thao tác nhạy cảm, cần nhập lại mật khẩu (FR-1). Liên kết tài khoản thì chưa đòi nhập lại mật khẩu (Câu hỏi mở #14).
- Owner nhận email khi tài khoản mặc định thay đổi, kể cả lần liên kết đầu tiên, và khi một Sự kiện đổi tài khoản nhận tiền.
- Chưa có tài khoản nhận tiền thì không mở bán được Sự kiện có phí; Sự kiện miễn phí vẫn mở bán được.
- Tickee không lưu số dư hay tiền của BTC.

#### FR-6: KYC BTC *(điều kiện mở công khai)*
MVP chưa có bước KYC: Tickee tạo Merchant con chỉ bằng tên và SĐT của BTC. `[ASSUMPTION: nghĩa vụ KYC theo hợp đồng Master Merchant giữa Tickee và Tingee — chờ Tingee xác nhận, Câu hỏi mở #3]`

**Hệ quả:** Trước khi mở công khai, mọi BTC bán Vé có phí đã hoàn tất KYC, không thì bị tạm ngừng bán Vé có phí. Quy trình KYC và các biện pháp chống lừa đảo đi kèm sẽ được đặc tả trong một bản cập nhật PRD trước khi mở công khai.

#### FR-37: ~~Duyệt BTC vào Closed Beta~~ (bỏ)
BTC nào liên kết tài khoản nhận tiền cũng mở bán được Vé có phí, không cần Quản trị Tingee duyệt (R-1). Giữ mã FR-37 để truy vết. *(Bỏ bước duyệt ngày 01/12/2026; bỏ cả giai đoạn Closed Beta ngày 26/12/2026.)*

### 4.3 Sự kiện, Hạng vé và form mua vé

**Mô tả:** BTC tạo Sự kiện nhanh, mở bán và gửi link trang Sự kiện công khai. Trang này tối ưu cho điện thoại và có ảnh xem trước khi chia sẻ lên Facebook hoặc Zalo. Hiện thực hóa UJ-2.

#### FR-7: Tạo và quản lý Sự kiện
Owner tạo Sự kiện. Owner và Thành viên Sự kiện có quyền tương ứng (FR-4) sửa, ẩn, hủy Sự kiện. Thông tin Sự kiện gồm tên, thời gian bắt đầu và kết thúc, địa điểm, mô tả, ảnh và chính sách hoàn vé.

**Hệ quả:**
- Chính sách hoàn vé là trường bắt buộc. Thiếu trường này thì Sự kiện không mở bán được.
- Sự kiện ở trạng thái "Ẩn" thì vẫn truy cập được bằng link nhưng không nhận Đơn mới. `[ASSUMPTION: "ẩn" = tạm dừng nhận Đơn; Tickee không có chợ vé nên không có khái niệm ẩn khỏi danh sách]`
- Khi đã có Vé được phát, sửa thời gian hoặc địa điểm sẽ gửi email báo cho Người mua. `[ASSUMPTION: có email báo Người mua khi sửa thời gian hoặc địa điểm]`
- Mọi thay đổi Sự kiện đều được ghi nhật ký (NFR-11).
- Sự kiện tự chuyển sang "Đã kết thúc" theo mốc Sự kiện kết thúc (§3). Owner, hoặc Thành viên Sự kiện có quyền Vòng đời Sự kiện, bấm "Kết thúc" sớm được. Trước mốc đó, check-in vẫn hoạt động kể cả khi Sự kiện kéo dài quá giờ đã khai báo.
- Hủy Sự kiện: xem FR-33.

#### FR-8: Hạng vé
Owner, và Thành viên Sự kiện có quyền Sửa Sự kiện, tạo nhiều Hạng vé cho một Sự kiện. Mỗi Hạng vé có tên, giá, số suất và thời gian mở/đóng bán.

**Hệ quả:**
- Ngoài thời gian mở bán, Hạng vé hiện "Chưa mở bán" hoặc "Đã đóng bán" và không cho chọn.
- Số suất không được giảm xuống thấp hơn số Vé đã bán cộng số đang Giữ chỗ.
- Giá được chốt vào Đơn tại thời điểm đặt. Đổi giá về sau không ảnh hưởng đến Đơn đã tạo.
- Giá Hạng vé có phí tối thiểu 2.000đ, kiểm khi lưu Hạng vé (AD-6).

#### FR-9: Cấu hình form mua vé
Owner, và Thành viên Sự kiện có quyền Sửa Sự kiện, cấu hình form mua vé của Sự kiện.
- Trường mặc định, luôn có và bắt buộc: Họ tên, SĐT, Email, Giới tính (Nam, Nữ; bỏ "Khác" từ 29/12/2026, Đơn cũ đã khai "Khác" vẫn hiện), Tuổi. *(01/12/2026: thêm Giới tính và Tuổi; Người mua tự điền SĐT và email vì không có tài khoản.)*
- Câu hỏi riêng của BTC: dạng văn bản hoặc lựa chọn, bắt buộc hoặc không bắt buộc.

**Hệ quả:**
- Form được điền một lần cho mỗi Đơn, dù Đơn có bao nhiêu Vé.
- Không gửi được Đơn khi còn trường bắt buộc để trống.
- Họ tên, SĐT, Email và câu trả lời cho câu hỏi riêng hiện trong danh sách Đơn, file CSV và Google Sheets. Giới tính và Tuổi chỉ hiện ở chi tiết Đơn.

**Ngoài phạm vi MVP:** trường dựng sẵn khác (vd. Ngày sinh, CCCD, Size áo). Mỗi trường cần định dạng và cách xử lý dữ liệu cá nhân riêng. Câu hỏi riêng của BTC đủ cho MVP. *(Mason chốt 05/11/2026 ở Story 2.9, xác nhận 09/11/2026.)*

#### FR-10: Trang Sự kiện công khai
Ai có link đều xem được trang Sự kiện mà không cần đăng nhập. Trang tối ưu cho điện thoại và có ảnh xem trước khi chia sẻ lên Facebook hoặc Zalo.

**Hệ quả:**
- Trang tải xong dưới 2 giây trên mạng 4G (NFR-1).
- Chia sẻ link lên Facebook hoặc Zalo hiện đúng ảnh, tên và thời gian của Sự kiện.
- Trang hiện số chỗ còn lại hoặc trạng thái "Hết vé" của từng Hạng vé. `[ASSUMPTION: hiện "còn ít chỗ" thay vì số chính xác là tùy chọn của BTC — để UX quyết]`

#### FR-11: Sự kiện miễn phí
Owner tạo Sự kiện miễn phí. Người mua đăng ký Vé mà không phải thanh toán.

**Hệ quả:**
- Không tạo link thanh toán và không tiêu Token.
- Người mua điền form mua vé như Đơn có phí, không cần đăng nhập (FR-3).
- Vé được phát ngay khi gửi Đơn.
- Trong một Sự kiện, tổng số Vé miễn phí của một Người mua (theo email) không vượt giới hạn Vé/Đơn của Sự kiện đó (FR-12).
- Mỗi Sự kiện có tối đa 200 suất miễn phí: tổng số suất của mọi Hạng vé 0đ ≤ 200, áp cho mọi Sự kiện ở mọi trạng thái, kể cả Sự kiện có cả Hạng vé có phí. `[ASSUMPTION: BRD ghi 200 là "tham khảo" — PRD coi là trần cứng ở MVP]` *(Quyết định Mason 09/11/2026, E2-3.)*

### 4.4 Checkout và Giữ chỗ

**Mô tả:** Người mua chọn Vé, điền form rồi được chuyển sang trang thanh toán của Tingee. Hệ thống Giữ chỗ trong 15 phút và không bao giờ bán quá số suất. Hiện thực hóa UJ-1.

#### FR-12: Tạo Đơn nhiều Vé, nhiều Hạng vé
Người mua chọn số lượng Vé, có thể thuộc nhiều Hạng vé trong cùng Sự kiện, rồi gửi một Đơn.

**Hệ quả:**
- Mỗi Đơn có giới hạn số Vé tối đa. `[ASSUMPTION: BTC đặt cho từng Sự kiện, mặc định 10 Vé/Đơn — xem Câu hỏi mở #2]`
- Tổng tiền của Đơn bằng tổng giá các Vé đã chốt (FR-8).

#### FR-13: Không bán quá số suất
Với mỗi Hạng vé, số Vé đã bán cộng số đang Giữ chỗ không bao giờ vượt số suất.

**Hệ quả:**
- Hạng vé còn 1 chỗ mà hai Người mua cùng gửi Đơn: chỉ một người được Giữ chỗ, người kia thấy "Hết vé".
- Một Đơn có nhiều Hạng vé được Giữ chỗ theo kiểu được hết hoặc không được gì. Thiếu chỗ ở bất kỳ Hạng vé nào thì cả Đơn không được tạo, và hệ thống báo rõ Hạng vé nào hết.
- Điều kiện này vẫn đúng khi 5.000 người cùng vào mua một Sự kiện 300 Vé (NFR-3).

#### FR-14: Giữ chỗ 15 phút và hết hạn
Khi Đơn có phí được tạo, hệ thống Giữ chỗ và hiện đồng hồ đếm ngược theo hạn link thanh toán (15 phút).

**Hệ quả:**
- Chỗ được trả lại và Đơn chuyển "Hết hạn" khi gặp điều kiện đầu tiên trong ba điều kiện:
  - chưa tạo được link thanh toán sau 60 giây;
  - Tingee xác nhận Đơn chưa được trả;
  - quá hạn link 5 phút mà vẫn chưa có xác nhận.
- Màn hình báo hết hạn và mời Người mua tạo Đơn mới.
- Đồng hồ về 0 mà chưa có xác nhận thì màn hình hiện "Đang xác nhận thanh toán", chưa báo hết hạn.
- Chỗ đã trả lại được người khác mua ngay.
- IPN hợp lệ hoặc Đối soát bù xác nhận tiền đã về sau khi chỗ đã trả lại (ví dụ ngân hàng xử lý chậm ở sát giây cuối):
  - Hạng vé còn chỗ: Giữ chỗ lại và phát Vé bình thường.
  - Hạng vé đã hết: không phát Vé. Đơn vào "Cần xử lý" với loại "Thanh toán mồ côi", hệ thống báo cho BTC và gửi email cho Người mua. BTC tự hoàn tiền hoặc mở thêm chỗ.
- Không bao giờ phát Vé vượt số suất, kể cả với tiền về muộn (FR-13).

#### FR-15: Tạm ngừng bán khi dịch vụ thanh toán bị ngắt
Tickee không tự tính Token trước khi tạo link. Khi Tingee từ chối tạo link vì dịch vụ bị ngắt, hệ thống tạm ngừng bán Vé có phí ở đúng cấp bị ảnh hưởng: *(02/12/2026: thay một cấp BTC bằng ba cấp.)*

| Cấp | Khi nào | Sự kiện có phí bị ảnh hưởng | Mở lại |
|---|---|---|---|
| Nền tảng | Master Merchant hết Token, cổng thanh toán của Tickee không dùng được, hoặc Tingee từ chối key Master Merchant (bị khóa, sai, mất quyền) *(26/12/2026: Mason thêm trường hợp key)* | Của mọi BTC | Đội vận hành xử lý với Tingee rồi mở lại. Chưa hết sự cố thì lần tạo link kế tiếp bật tạm ngừng lại |
| BTC | Tingee khóa Merchant con | Của BTC đó | Hệ thống tự kiểm tra lại định kỳ, Owner bấm "Kiểm tra lại", hoặc Quản trị Tingee mở lại |
| Tài khoản nhận tiền | Tingee từ chối tài khoản đó | Đang nhận tiền vào tài khoản đó | Owner bấm "Kiểm tra lại", hoặc đổi tài khoản nhận tiền |

**Hệ quả:**
- Đơn đang tạo link bị từ chối thì hết hạn, chỗ được trả lại, Người mua thấy "Sự kiện tạm ngừng bán".
- Sự kiện bị ảnh hưởng hiện "Tạm ngừng bán" cho tới khi dịch vụ mở lại.
- Tài khoản nhận tiền bị từ chối thì hệ thống không tự chuyển sang tài khoản khác. Sự kiện dùng tài khoản khác vẫn bán bình thường.
- Tạm ngừng ở cấp nền tảng thì đội vận hành được cảnh báo ngay (NFR-10, FR-34).
- Dịch vụ mở lại thì hệ thống Đối soát bù mọi Đơn còn mở bị ảnh hưởng (FR-20).
- Sự kiện miễn phí không bị ảnh hưởng.

#### FR-16: Thanh toán qua cổng thanh toán Tingee
Người mua thấy màn thanh toán của Tickee với số tiền, đếm ngược và BTC nhận tiền, rồi bấm "Thanh toán" để chuyển sang trang thanh toán của Tingee (redirect toàn trang, không popup). Trả tiền xong, Tingee đưa Người mua về Trang Đơn của Tickee.

**Hệ quả:**
- Link đúng số tiền của Đơn, tiền vào tài khoản nhận tiền của Sự kiện lúc tạo link (tài khoản Owner chọn, không chọn thì tài khoản mặc định của BTC), hết hạn sau 15 phút.
- Link tạo xong dưới 2 giây (NFR-1).
- Trang thanh toán ghi rõ "Tiền chuyển thẳng cho [tên BTC]" và hiện chính sách hoàn vé của BTC.
- Tingee báo lỗi rõ ràng khi tạo link thì Người mua thử lại được cho cùng Đơn trong 60 giây. Hết thời gian hoặc kết quả không rõ thì Đơn hết hạn, Người mua tạo Đơn mới.
- Trang Đơn luôn lấy trạng thái từ Tickee, không tin tham số trên link quay về.
- Tickee không tự hiển thị mã QR thanh toán, không dùng QR tĩnh, không mở thẳng app ngân hàng (Deep Link).

#### FR-17: ~~Thanh toán bằng QR tĩnh~~ (bỏ)
Mọi thanh toán đi qua cổng thanh toán (FR-16, AD-6). Cổng tự khớp giao dịch với Đơn, nên Tickee không đối soát theo nội dung chuyển khoản và không có QR tĩnh. Giữ mã FR-17 để truy vết. *(Bỏ ngày 09/11/2026, theo Architecture 28/10/2026.)*

#### FR-18: Tự chuyển sang "Thành công"
Khi Đơn được thanh toán, màn hình của Người mua tự chuyển sang "Thành công" và hiện tất cả Vé của Đơn, không cần tải lại trang.

**Hệ quả:** Từ lúc Tickee nhận IPN đến lúc Vé hiện trên trình duyệt mất dưới 3 giây (NFR-2).

### 4.5 Thanh toán và đối soát

**Mô tả:** Tickee nhận trạng thái thanh toán từ Tingee qua IPN, khớp với Đơn rồi phát Vé. Tickee không bao giờ giữ tiền. Hiện thực hóa UJ-1, UJ-2.

#### FR-19: Xử lý IPN và phát Vé
Hệ thống nhận IPN, xác thực chữ ký, khớp mã Đơn và số tiền thực nhận với Đơn, rồi phát Vé.

**Hệ quả:**
- Chỉ phát Vé khi IPN hợp lệ và số tiền thực nhận bằng đúng số tiền của Đơn.
- Mỗi giao dịch chỉ được xử lý một lần. Tingee gửi lặp cùng một IPN thì hệ thống không phát thêm Vé và không gửi thêm email.
- Mọi IPN về một địa chỉ chung của Tickee và được kiểm chữ ký bằng key của Master Merchant. IPN sai chữ ký bị từ chối và được ghi lại để tra soát.
- BTC được xác định theo mã Merchant con trong IPN. Một IPN chỉ tác động được tới Đơn của đúng BTC đó.
- IPN có mã Merchant con không thuộc BTC nào thì không đổi Đơn và không vào hàng "Cần xử lý" của BTC nào; đội vận hành được cảnh báo (NFR-10).
- Ghi nhận thanh toán, phát Vé và lên lịch gửi email diễn ra trọn gói hoặc không diễn ra gì (NFR-5).

#### FR-20: Đối soát bù
Khi IPN đến trễ hoặc bị mất, và khi dịch vụ thanh toán mở lại (FR-15), hệ thống chủ động hỏi Tingee trạng thái thanh toán của các Đơn còn mở rồi phát Vé bù.

**Hệ quả:**
- Đơn đã thanh toán mà sau một khoảng thời gian vẫn chưa nhận IPN thì được Đối soát bù tự động. `[ASSUMPTION: bắt đầu hỏi sau 2 phút; Architecture chốt nhịp]`
- Sau khi dịch vụ mở lại, mọi Đơn còn mở bị ảnh hưởng đều được kiểm tra trạng thái.
- Đối soát bù tuân theo cùng quy tắc chỉ xử lý một lần như FR-19.

**Phụ thuộc:** Tingee chưa công bố API tra trạng thái theo mã Đơn (§6, Câu hỏi mở #3). Chưa có API này thì Đối soát bù chưa chạy được trên môi trường thật: Đơn bị mất IPN sẽ hết hạn dù khách đã trả tiền (R-3).

**Lưu ý:** Câu hỏi mở #4 (QR tĩnh khi BTC bị ngắt dịch vụ) đã chốt 03/11/2026: thanh toán chỉ qua Gateway (AD-6), không dùng QR tĩnh.

#### FR-21: Hàng "Cần xử lý"
Giao dịch lệch số tiền, Thanh toán mồ côi, Giao dịch chưa khớp (tiền về với mã Đơn không tồn tại), Thanh toán trùng (tiền về cho Đơn đã thanh toán, đã hủy hoặc đã hoàn) và tiền về cho Sự kiện đã hủy vào hàng "Cần xử lý". Owner, hoặc Thành viên Sự kiện có quyền Xử lý "Cần xử lý", ghép tay giao dịch với Đơn, duyệt tay để phát Vé, hoặc từ chối. Thành viên Sự kiện chỉ thấy việc của Sự kiện được giao; giao dịch chưa gắn được với Sự kiện nào chỉ Owner thấy.

**Hệ quả:**
- Đơn lệch số tiền không được phát Vé tự động.
- Ghép tay một giao dịch chưa khớp vào một Đơn đã hết hạn hoặc đang Cần xử lý của cùng BTC, cùng số tiền, thì phát Vé cho Đơn đó, với điều kiện Hạng vé còn chỗ.
- "Thanh toán trùng" và "Giao dịch chưa khớp" không ghép được thì chỉ đánh dấu "Đã hoàn tay" hoặc bỏ qua (kèm lý do), không phát Vé.
- Khi BTC từ chối và tự chuyển hoàn tiền ngoài hệ thống, BTC đánh dấu Đơn là "Đã hoàn tay".
- Mọi thao tác xử lý tay đều ghi nhật ký: ai làm, lúc nào, quyết định gì (NFR-11).
- Dashboard hiện số mục đang chờ trong hàng "Cần xử lý".

### 4.6 Vé và gửi Vé

**Mô tả:** Mỗi Vé có Mã QR vé riêng được ký số. Người mua thấy Mã QR vé một lần trên Trang Đơn và nhận Vé qua email. Hiện thực hóa UJ-1.

#### FR-22: Phát Vé và Mã QR vé
Mỗi Vé trong Đơn đã thanh toán có một Mã QR vé riêng được ký số. Trang Đơn hiện tất cả Vé của Đơn ngay khi Vé được phát. *(01/12/2026: bỏ trang "Vé của tôi".)*

**Hệ quả:**
- Đơn có N Vé thì sinh ra N Mã QR vé khác nhau. Mỗi Mã QR vé check-in độc lập.
- Trang Đơn hiện Mã QR vé đúng một lần. Rời trang, tải lại hoặc mở lại link thì chỉ còn trạng thái Đơn; từ đó Người mua xem Mã QR vé trong email (FR-23).
- Người mua chia sẻ Vé bằng cách gửi ảnh Mã QR của từng Vé cho người đi cùng. Email chứa Mã QR của mọi Vé trong Đơn, nên email dặn Người mua đừng chuyển tiếp cho người không được nhận Vé. `[ASSUMPTION: MVP không có chuyển nhượng Vé, tức đổi tên người giữ Vé]`
- Giao diện và email không còn đưa link chia sẻ từng Vé. Link đã gửi trước 01/12/2026 vẫn mở được cho tới khi Vé hết hiệu lực; người mở chỉ thấy đúng Vé đó, không thấy tên, SĐT hay email Người mua (AD-29).
- Người mua không tra được Vé theo SĐT hay email, và không có trang liệt kê Vé.

#### FR-23: Gửi Vé qua email
Khi Vé được phát, hệ thống gửi email Vé tới địa chỉ Người mua đã điền trong form. Đây là nơi Người mua xem lại Mã QR vé.

**Hệ quả:**
- Email có tên, thời gian và địa điểm Sự kiện, mã Đơn, và mỗi Vé một ảnh Mã QR vé nhúng trong thư kèm Hạng vé và số thứ tự Vé.
- Email Vé không có link nào.
- Gửi email lỗi thì hệ thống tự thử lại. Vé vẫn hợp lệ; khách không mở được Vé thì check-in tay theo SĐT hoặc email (FR-29).
- MVP chưa có cách gửi lại email Vé theo yêu cầu (R-15, Câu hỏi mở #13).

**Ngoài phạm vi:** gửi Vé qua Zalo ZNS (để sau MVP).

#### FR-24: Vé sau khi Sự kiện kết thúc
Sau mốc Sự kiện kết thúc (§3), Mã QR vé không check-in được nữa và Trang Đơn không còn hiện Vé.

**Hệ quả:**
- Trang Đơn báo Sự kiện đã kết thúc. Người mua không có trang lịch sử tham dự. *(01/12/2026.)*
- Dữ liệu Đơn và check-in phía BTC vẫn còn cho báo cáo. `[ASSUMPTION: thời gian lưu dữ liệu do pháp chế chốt]`

#### FR-25: ~~Ảnh Social Ticket Card~~ (bỏ)
Tickee không làm ảnh Vé để chia sẻ lên Story. Giữ mã FR-25 để truy vết. *(Epic 8 đóng không làm 06/12/2026; Mason bỏ hẳn 26/12/2026.)*

### 4.7 Check-in

**Mô tả:** Người có quyền Soát vé ở Sự kiện (Owner, CTV và Thành viên Sự kiện khác được cấp quyền này) quét Mã QR vé bằng ứng dụng web chạy trong trình duyệt điện thoại, không cần cài app. Kết quả hiện rõ bằng màu: xanh hoặc đỏ. Hiện thực hóa UJ-3.

#### FR-26: Gán và thu hồi CTV
Owner, hoặc Thành viên Sự kiện có quyền Quản lý CTV, gán Tài khoản Thành viên có sẵn của BTC vào Sự kiện với quyền Soát vé. Chỉ Owner tạo được tài khoản mới (FR-2). *(09/12/2026: thay link soát vé chung.)*

**Hệ quả:**
- CTV chỉ thấy màn hình check-in của Sự kiện được gán, không thấy gì khác. Màn hình sau khi đăng nhập theo FR-2.
- Quyền CTV tự hết theo FR-4.
- Owner, hoặc người có quyền Quản lý CTV, thu hồi CTV được bất kỳ lúc nào. Thu hồi có hiệu lực ngay ở lượt quét tiếp theo.
- Người có quyền Quản lý CTV không đổi tập quyền của bất kỳ ai, kể cả nâng CTV lên quyền khác.
- Khi gán, người có quyền Quản lý CTV chỉ thấy tên hiển thị và tên đăng nhập của các Tài khoản Thành viên trong BTC.

#### FR-27: Quét Mã QR vé
Người có quyền check-in quét Mã QR vé bằng camera trình duyệt.

**Hệ quả:**
- Vé hợp lệ, chưa check-in: báo xanh, "thành công", kèm tên Người mua, số thứ tự Vé trong Đơn và Hạng vé. Ví dụ: "Minh · Vé 2/2 · Đôi nam". Vé không mang tên riêng của người đi cùng.
- Vé đã check-in: báo đỏ, có âm thanh, kèm giờ check-in và người quét lần trước.
- Mã không kiểm tra được chữ ký, Vé đã hủy, hoặc Vé của Sự kiện khác: báo đỏ, có âm thanh, "vé không hợp lệ".
- Màn hình quét không bao giờ hiện Mã QR vé.
- Kết quả quét hiện dưới 1 giây (NFR-2).

#### FR-28: Check-in một lần, nhiều người quét song song
Mỗi Vé chỉ check-in thành công một lần, kể cả khi nhiều CTV quét cùng lúc.

**Hệ quả:** Hai CTV quét cùng một Vé gần như đồng thời thì chỉ một người thấy xanh, người còn lại thấy đỏ kèm thông tin lượt check-in trước.

#### FR-29: Tra Vé và check-in tay
Người có quyền Soát vé ở Sự kiện tra Vé theo SĐT hoặc email của Người mua rồi check-in tay khi khách không mở được Vé.

**Hệ quả:**
- Kết quả tra chỉ hiện tên, Hạng vé và trạng thái check-in, không hiện Mã QR vé.
- Người không phải Owner chỉ tra được trong Sự kiện được giao.
- Check-in tay cũng tuân theo quy tắc check-in một lần (FR-28) và ghi lại người thực hiện.

#### FR-30: Theo dõi check-in thời gian thực
Owner, và Thành viên Sự kiện có quyền Xem Đơn, xem số người đã check-in trên tổng số Vé, theo từng Hạng vé, cập nhật liên tục trong lúc Sự kiện diễn ra.

### 4.8 Dashboard, dữ liệu và Token

**Mô tả:** BTC theo dõi doanh thu, Đơn và Người mua trên dashboard, xuất dữ liệu và đồng bộ một chiều sang Google Sheets. Hiện thực hóa UJ-2.

#### FR-31: Dashboard và xuất CSV
Owner, và Thành viên Sự kiện có quyền Xem Đơn, xem doanh thu, số Vé theo Hạng vé, danh sách Đơn kèm câu trả lời form, và xuất CSV. Thành viên Sự kiện chỉ xem được số liệu của Sự kiện được giao; số liệu gộp mọi Sự kiện của BTC chỉ Owner xem.

**Hệ quả:**
- Doanh thu chỉ tính các Đơn "Đã thanh toán".
- File CSV chứa đủ các trường hiện trên danh sách Đơn.
- Owner có thêm hai trang gộp mọi Sự kiện của BTC: Tổng quan (doanh thu và số bán trong 7, 30 hoặc 90 ngày, kèm số check-in) và Đơn hàng (Đơn của mọi Sự kiện).

#### FR-32: Đồng bộ Google Sheets
Owner kết nối Sự kiện với Google Sheets. Tickee tạo một Google Sheet mới trong Drive của Owner, ghi mỗi Đơn thành một dòng, rồi cập nhật trạng thái thanh toán và trạng thái check-in. *(28/11/2026, Epic 6: luôn tạo Sheet mới, không kết nối Sheet có sẵn. 09/12/2026: chỉ Owner kết nối, để Tickee không lưu quyền Google của Tài khoản Thành viên, §8.)*

**Hệ quả:**
- Đơn được thanh toán hoặc check-in thì Sheet có dòng mới hoặc dòng được cập nhật trong vòng 1 phút.
- Chỉ đồng bộ một chiều, từ Tickee sang Sheet. Sửa trên Sheet không ảnh hưởng đến Tickee.
- Ghi Sheet lỗi thì hệ thống tự thử lại. Mất quyền truy cập Sheet thì dashboard báo cho Owner kết nối lại. Chuyển quyền Owner thì kết nối do Owner cũ cấp được coi là mất quyền.
- BTC chèn, xóa hay sắp xếp lại dòng, hoặc thêm cột: Tickee tìm dòng theo Mã Đơn và chỉ ghi các cột của mình, nên không ghi đè cột do BTC tự thêm. Dòng BTC xóa được ghi lại khi Đơn đó đổi trạng thái hoặc có check-in, không phải ở lần đồng bộ kế tiếp. BTC xóa cả Sheet thì Tickee tạo Sheet mới. *(Đã chốt 28/11/2026, Câu hỏi mở #6.)*

#### FR-33: Hủy Sự kiện *(Should)*
Khi Owner, hoặc Thành viên Sự kiện có quyền Vòng đời Sự kiện, hủy Sự kiện, hệ thống ngừng bán, vô hiệu mọi Vé, gửi email cho tất cả Người mua và xuất danh sách cần hoàn tiền.

**Hệ quả:**
- Sau khi hủy, quét Vé của Sự kiện này đều báo "vé không hợp lệ".
- Danh sách cần hoàn tiền gồm Người mua, SĐT, email, số tiền đã trả và mã Đơn, cho mọi khoản tiền đã về mà chưa hoàn: Đơn đã thanh toán, và các khoản về mà không thành Vé (lệch số tiền, về muộn, trả trùng), dù về trước hay sau khi hủy (AD-28).
- BTC tự chuyển hoàn tiền ngoài hệ thống rồi đánh dấu từng khoản là "Đã hoàn tay".

#### FR-34: Theo dõi Token của Tickee
Tickee chịu phí Token nên BTC không xem, không mua và không đặt ngưỡng cảnh báo Token. Đội vận hành theo dõi Token của Master Merchant để việc bán vé không bị gián đoạn. *(02/12/2026: thay trang Token của BTC.)*

**Hệ quả:**
- Dashboard và email của BTC không có số dư, ngưỡng hay nút mua Token.
- Tingee từ chối tạo link vì hết Token thì đội vận hành được cảnh báo ngay, và việc bán Vé có phí tạm ngừng ở cấp nền tảng (FR-15).
- Tingee chưa có API đọc số dư Token của Master Merchant, nên Tickee không cảnh báo trước khi hết được. `[ASSUMPTION: ở MVP đội vận hành tự xem số dư trên Tingee và xin hạn mức trả sau]`
- Tickee không lưu số dư Token.

### 4.9 Niềm tin và an toàn

**Mô tả:** Chưa có KYC, nên báo cáo vi phạm, khóa và hủy Sự kiện bị khóa là lớp kiểm soát chính chống Sự kiện lừa đảo.

#### FR-35: Báo cáo và khóa Sự kiện hoặc BTC
Người mở trang Sự kiện báo cáo được Sự kiện đó, kèm lý do, không cần đăng nhập. Quản trị Tingee xem báo cáo rồi khóa Sự kiện hoặc khóa cả BTC vi phạm. *(26/12/2026: bỏ yêu cầu đăng nhập, vì Người mua không có tài khoản.)*

**Hệ quả:**
- Số lần gửi báo cáo bị giới hạn theo IP. `[ASSUMPTION: PM đề xuất, để hạn chế báo cáo rác khi không còn đăng nhập]`
- Sự kiện bị khóa ngừng nhận Đơn ngay và hiện thông báo trên trang Sự kiện.
- BTC bị khóa thì mọi Sự kiện của BTC ngừng nhận Đơn.
- Vé đã phát của Sự kiện bị khóa vẫn hợp lệ. Khi xác định Sự kiện lừa đảo, Quản trị Tingee hủy Sự kiện đang bị khóa: Vé bị hủy, Người mua nhận email kèm hướng dẫn đòi tiền, Đơn vào danh sách hoàn tiền (FR-33). *(Mason chốt 12/12/2026)*
- Quản trị Tingee có nơi xem danh sách báo cáo, chi tiết Sự kiện, lịch sử khóa và mở khóa.
- Mọi thao tác khóa và mở khóa đều ghi nhật ký.

**Lưu ý:** Quy trình xử lý báo cáo (ai trực, thời gian phản hồi, có báo cho BTC hay không) chưa được định nghĩa. Xem Câu hỏi mở #7.

### 4.10 Lan truyền

#### FR-36: ~~Dòng giới thiệu Tickee~~ (bỏ)
Trang mua Vé và email Vé không có dòng giới thiệu Tickee. Giữ mã FR-36 để truy vết. *(Epic 8 đóng không làm 06/12/2026; Mason bỏ hẳn 26/12/2026.)*

## 5. Yêu cầu phi chức năng

Các con số dưới đây là mục tiêu đề xuất. Đội kỹ thuật cần xác nhận trước khi chốt.

| ID | Nhóm | Yêu cầu |
|---|---|---|
| NFR-1 | Hiệu năng | Trang Sự kiện tải dưới 2 giây trên 4G. Tạo link thanh toán dưới 2 giây |
| NFR-2 | Hiệu năng | Từ lúc nhận IPN đến lúc Vé hiện trên trình duyệt dưới 3 giây. Quét check-in phản hồi dưới 1 giây |
| NFR-3 | Chịu tải | 5.000 người cùng vào mua một Sự kiện 300 Vé mà không bán quá số suất. Có phòng chờ cho Sự kiện đông Người mua `[ASSUMPTION: tiêu chí bật phòng chờ — Câu hỏi mở #5]` |
| NFR-4 | Sẵn sàng | Uptime 99,9%/tháng cho Checkout, IPN và check-in |
| NFR-5 | Toàn vẹn dữ liệu | Ghi nhận thanh toán, phát Vé và lên lịch gửi email/Sheets diễn ra trọn gói hoặc không diễn ra gì. Sao lưu và khôi phục được về một thời điểm bất kỳ |
| NFR-6 | Bảo mật | Toàn bộ dùng HTTPS. Mọi request tới Tingee và mọi IPN đều có chữ ký được xác thực. Key Master Merchant chỉ nằm trong cấu hình bí mật của máy chủ: không lưu trong database, không trả về trình duyệt, không ghi log. Mã QR vé được ký số. Mật khẩu băm khi lưu; đăng nhập sai nhiều lần bị tạm khóa; Quản trị Tingee chỉ vào được từ dải IP cho phép (FR-4); thao tác nhạy cảm luôn xác nhận lại bằng mật khẩu (FR-1) |
| NFR-7 | Cách ly dữ liệu | BTC này không đọc được dữ liệu của BTC khác. Thành viên Sự kiện chỉ đọc và ghi được dữ liệu của Sự kiện được giao, trong phạm vi quyền đã cấp |
| NFR-8 | Dữ liệu cá nhân | Thu thập sự đồng ý xử lý dữ liệu theo NĐ 13/2023: Người mua ở mỗi lần gửi Đơn (FR-3), BTC khi tạo Tài khoản Tickee; Tài khoản Thành viên theo §8. Không lưu thông tin tài khoản ngân hàng của Người mua. Dữ liệu Người mua chỉ dùng cho Sự kiện họ đã mua. Xóa dữ liệu và rút đồng ý theo yêu cầu, do Quản trị Tingee thực hiện (FR-38) |
| NFR-9 | Khả dụng | Tối ưu cho điện thoại. Chạy được trên Safari iOS và Chrome Android bản hiện hành. Giao diện tiếng Việt |
| NFR-10 | Giám sát | Cảnh báo cho đội vận hành khi IPN lỗi, khi tỉ lệ phát Vé giảm bất thường, khi dịch vụ thanh toán bị ngắt ở cấp nền tảng (FR-15), hoặc khi hàng đợi gửi email/Sheets bị ùn |
| NFR-11 | Kiểm toán | Ghi nhật ký mọi thay đổi Sự kiện, phân quyền, vòng đời Tài khoản Thành viên (tạo, khóa, mở khóa, xóa, đặt lại mật khẩu), tài khoản nhận tiền (liên kết, hủy liên kết, đổi mặc định, chọn cho Sự kiện, xác nhận Merchant con), xử lý Đơn tay và thao tác khóa của Quản trị Tingee |
| NFR-12 | Dữ liệu tiền | Tiền lưu dưới dạng số nguyên theo đồng. Mọi mốc thời gian có múi giờ |

## 6. Tích hợp và phụ thuộc

| Hệ thống | Dùng cho | Trạng thái |
|---|---|---|
| Tingee: Master Merchant | Tạo Merchant con cho BTC (FR-1, FR-5) | Có |
| Tingee: Bank Link | Liên kết tài khoản ngân hàng ngay trong Tickee, đọc tài khoản đã liên kết (FR-5) | Có, đã thử trên UAT 04/12/2026 |
| Tingee: Payment Gateway | Tạo link thanh toán cho từng Đơn (FR-16), tra trạng thái theo mã Đơn (FR-20) | Tạo link: có. **Tra trạng thái: Tingee chưa công bố API**, Đối soát bù chưa chạy thật được |
| Tingee: Webhook (IPN) | Nhận giao dịch kèm số tiền thực nhận, về một địa chỉ chung của Tickee (FR-19) | Có. Mỗi IPN trừ Token của Tickee |
| Tingee: Token | Theo dõi số dư và hạn mức của Master Merchant (FR-34) | **Tingee chưa có API**, đội vận hành tự theo dõi |
| Email | Gửi Vé, mã đặt lại mật khẩu, thông báo, cảnh báo | Cần chọn nhà cung cấp (Architecture) |
| Google Sheets API | Đồng bộ một chiều (FR-32) | BTC cấp quyền OAuth |
| Zalo ZNS, SMS OTP | Gửi Vé, cảnh báo, OTP qua SĐT | **Không thuộc MVP** |

## 7. Mô hình phí và Token

- **Tickee chịu phí Token cho mọi giao dịch, cả ở MVP và khi ra mắt chính thức.** BTC không trả và không thấy Token. *(Mason chốt 26/12/2026.)*
- Tingee quản lý số dư Token, lịch sử trừ, bảng giá và hóa đơn. Tickee không lưu bản sao.
- Tickee trả trước cho Tingee, hoặc được Tingee cấp hạn mức âm hay trả sau.
- Tingee trừ Token cho mỗi IPN báo một giao dịch, gồm cả giao dịch lệch tiền và giao dịch chưa khớp.
- Token được trừ **theo giao dịch, tức theo mỗi Đơn**, không theo mỗi Vé. Mức do Tingee quy định. Mức tham khảo tương đương 3.000–5.000đ/giao dịch, sẽ chốt sau. Bảng so sánh chi phí trong BRD giả định mỗi Đơn chỉ có 1 Vé. Với Đơn nhiều Vé, chi phí Tickee chịu trên mỗi Vé sẽ thấp hơn (xem Câu hỏi mở #11). `[ASSUMPTION: PM suy ra từ BR-05 của BRD]`
- Sự kiện miễn phí không tiêu Token.
- Tickee hết Token hoặc vượt hạn mức thì mọi BTC ngừng bán Vé có phí được. Tickee phát hiện việc này khi tạo link bị từ chối, rồi chuyển các Sự kiện có phí sang "Tạm ngừng bán" (FR-15).
- Token chỉ dùng cho dịch vụ Tingee, không quy đổi ngược ra tiền và không chuyển nhượng, để không bị coi là ví điện tử.

## 8. Pháp lý và dữ liệu cá nhân

- **NĐ 13/2023:** Người mua đồng ý xử lý dữ liệu cá nhân ở mỗi lần gửi Đơn, form báo rõ dữ liệu được chia sẻ cho BTC nào (FR-3). BTC đồng ý khi tạo Tài khoản Tickee (FR-1). Người mua và Owner yêu cầu xóa dữ liệu hoặc rút đồng ý qua kênh liên hệ của Tingee; Quản trị Tingee thực hiện (FR-38). Thời gian lưu dữ liệu Người mua do pháp chế chốt.
- **Tài khoản Thành viên:** chỉ lưu tên hiển thị do Owner đặt. Việc thông báo cho người dùng tài khoản rằng BTC lưu tên của họ do BTC tự lo; Tickee không đòi Owner xác nhận khi tạo. *(11/12/2026: Mason bỏ ô tích xác nhận.)* `[ASSUMPTION: chờ pháp chế xác nhận cách này đủ]`
- **NĐ 117/2025, thương mại điện tử và thuế:** pháp chế xác định Tickee là SaaS hay sàn thương mại điện tử, xét theo pháp nhân Tingee. Đây là điều kiện trước khi mở công khai.
- **Token:** pháp chế xác nhận mô hình Token không phải ví điện tử trước khi mở công khai.
- **Tiếp thị:** không dùng công cụ cào dữ liệu.

## 9. Rủi ro

| ID | Rủi ro | Mức | Giảm thiểu |
|---|---|---|---|
| R-1 | Sự kiện lừa đảo, tiền đã về tài khoản kẻ gian | Cao | **Chấp nhận rủi ro có chủ đích tới khi có KYC:** từ 01/12/2026 không còn bước duyệt BTC (FR-37 đã bỏ), BTC nào liên kết tài khoản nhận tiền cũng bán được Vé có phí. Lớp kiểm soát là báo cáo, khóa và hủy Sự kiện bị khóa (FR-35). Đã cân nhắc và không áp trần số Vé hay số tiền cho BTC chưa KYC. Trước khi mở công khai bắt buộc có KYC (FR-6) và biện pháp chống lừa đảo |
| R-2 | Khách đổ lỗi cho Tickee khi không được hoàn tiền | Cao | Chính sách hoàn vé bắt buộc. Ghi rõ "Tiền chuyển thẳng cho [tên BTC]" (FR-7, FR-16) |
| R-3 | Dịch vụ thanh toán bị ngắt hoặc IPN bị mất khi còn Đơn đang chờ thanh toán: khách đã trả tiền mà không nhận Vé. Ngắt ở cấp nền tảng thì mọi BTC ngừng bán | Cao | Tạm ngừng bán ngay ở đúng cấp (FR-15), cảnh báo vận hành (NFR-10), xin hạn mức trả sau cho Master Merchant. Đối soát bù (FR-20) chỉ có tác dụng khi Tingee có API tra trạng thái (Câu hỏi mở #3) |
| ~~R-4~~ | ~~BTC dùng QR tĩnh: tỉ lệ ghép tay cao, vẫn bị trừ Token cho giao dịch sai nội dung~~ | — | Bỏ 09/11/2026: không còn QR tĩnh (FR-17) |
| ~~R-5~~ | ~~Bắt đăng nhập trước khi mua làm giảm tỉ lệ mua~~ | — | Bỏ 01/12/2026: mua Vé không cần đăng nhập (FR-3) |
| R-6 | Nghĩa vụ thương mại điện tử và thuế theo NĐ 117/2025 | Trung bình | Có ý kiến pháp chế trước khi mở công khai |
| R-7 | Token bị coi là ví điện tử | Trung bình | BTC không mua và không giữ Token (§7). Không rút, không chuyển nhượng |
| R-8 | Dữ liệu cá nhân theo NĐ 13/2023 | Trung bình | NFR-8, thu sự đồng ý ở FR-3; Tài khoản Thành viên theo §8 |
| R-9 | Không có API đọc số dư Token của Master Merchant, nên Tickee chỉ biết hết Token khi link đã bị từ chối và mọi BTC đã ngừng bán | Cao | Đội vận hành tự theo dõi số dư trên Tingee, xin hạn mức trả sau (FR-34). Hỏi Tingee về API (Câu hỏi mở #3) |
| R-10 | Đối thủ hạ phí hoặc sao chép | Trung bình | Trải nghiệm sản phẩm và mạng lưới merchant Tingee |
| R-11 | Lộ key Master Merchant: thao tác được trên Merchant con của mọi BTC | Cao | Key chỉ nằm trong cấu hình bí mật của máy chủ (NFR-6), đổi key khi nghi ngờ lộ. Hỏi Tingee về key giới hạn quyền (Câu hỏi mở #3) |
| ~~R-12~~ | ~~BTC cấu hình cổng thanh toán trên portal Tingee sai~~ | — | Bỏ 02/12/2026: BTC không còn cấu hình gì trên Tingee (FR-5) |
| R-13 | Owner biết mật khẩu Tài khoản Thành viên, nên nhật ký chỉ chứng minh tài khoản nào thao tác, không chứng minh người nào | Trung bình | Chấp nhận có chủ đích (Mason, 09/12/2026). Mỗi người một tài khoản; Owner đặt lại mật khẩu khi đổi người dùng tài khoản. Quyền tự hết sau Sự kiện (FR-4) |
| R-14 | SĐT của BTC không được xác minh: nhập SĐT của người khác có thể trỏ tới merchant có sẵn của họ trên Tingee | Trung bình | Không tự gắn merchant có sẵn; Quản trị Tingee xác nhận từng trường hợp (FR-5). Xác minh SĐT qua OTP để sau MVP (§11.2) |
| R-15 | Người mua điền sai email thì không nhận được Vé, và người khác có thể nhận Vé đó. Mã QR vé chỉ hiện trên web một lần | Trung bình | Trang Đơn hiện Vé ngay khi trả tiền xong (FR-22). Check-in tay theo SĐT ở cổng (FR-29). Gửi lại email: Câu hỏi mở #13 |
| R-16 | Không có đăng nhập nên bot dễ tạo Đơn ảo để giữ hết chỗ của Sự kiện | Cao | Mỗi email một Đơn đang chờ trong một Sự kiện, giới hạn số lần tạo Đơn theo email và IP (FR-3), chỗ tự trả lại khi hết hạn (FR-14). **Các giới hạn này chưa chặn được bot dùng nhiều email.** Phải chốt cách chặn trước Sự kiện thật đầu tiên (§11.4) |
| R-17 | Lộ mật khẩu Quản trị Tingee: xem được dữ liệu của mọi BTC và khóa được Sự kiện | Cao | Chấp nhận có chủ đích, không có SSO hay 2FA (Mason, 26/12/2026). Giới hạn dải IP (FR-4), ghi nhật ký mọi lần truy cập |
| R-18 | Lộ link Trang Đơn: ai có link cũng xem được tên, SĐT, email Người mua, và người mở đầu tiên thấy Mã QR vé | Trung bình | Mã truy cập không đoán được (FR-3). Email Vé không chứa link này (FR-23). Link hiện chưa có hạn dùng |

## 10. Non-Goals

- Tickee **không giữ tiền** và không xử lý hoàn tiền. Mọi khoản hoàn tiền do BTC tự chuyển.
- Tickee **không phải chợ vé**: không có trang khám phá Sự kiện, không gợi ý Sự kiện cho Người mua.
- Tickee **không lưu Token, tiền hay thông tin tài khoản ngân hàng** của Người mua.
- Tickee không phải công cụ CRM hay email marketing cho BTC.
- Tickee không bán Vé có sơ đồ chỗ ngồi hay Vé theo bàn.

## 11. Phạm vi MVP

### 11.1 Trong phạm vi
- Tài khoản Tickee đăng ký và đăng nhập bằng SĐT hoặc email cộng mật khẩu (FR-1). Người mua không cần đăng nhập (FR-3).
- BTC, Owner, Tài khoản Thành viên do Owner tạo, Thành viên Sự kiện, CTV và ma trận phân quyền theo từng Sự kiện.
- Liên kết tài khoản ngân hàng ngay trong Tickee, chọn tài khoản nhận tiền cho BTC và cho từng Sự kiện (FR-5).
- Yêu cầu xóa dữ liệu và rút lại đồng ý, Quản trị Tingee thực hiện.
- Sự kiện, Hạng vé, form mua vé tùy chỉnh, trang Sự kiện công khai, Sự kiện miễn phí.
- Đơn nhiều Vé và nhiều Hạng vé, Giữ chỗ 15 phút, thanh toán qua cổng thanh toán Tingee (redirect).
- IPN, Đối soát bù, hàng "Cần xử lý".
- Mỗi Vé một Mã QR vé, hiện một lần trên Trang Đơn và gửi qua email.
- Check-in bằng ứng dụng web, nhiều người quét song song, tra Vé và check-in tay, theo dõi check-in thời gian thực.
- Dashboard theo Sự kiện và gộp cả BTC, xuất CSV, đồng bộ Google Sheets một chiều.
- Báo cáo và khóa Sự kiện hoặc BTC; Quản trị Tingee hủy Sự kiện bị khóa.
- Should: hủy Sự kiện kèm danh sách hoàn tiền.

### 11.2 Ngoài phạm vi MVP
- **KYC:** để giai đoạn trước khi mở công khai. Đây là điều kiện bắt buộc để mở công khai (FR-6).
- **Zalo ZNS và xác minh SĐT qua OTP:** làm cùng một đợt sau MVP.
- **Xác thực hai lớp (2FA)** cho Tài khoản Tickee và Tài khoản Thành viên: đã gỡ khỏi MVP (01/12/2026). Quản trị Tingee cũng không yêu cầu 2FA hay SSO (26/12/2026).
- **Voucher:** chưa cần thiết cho MVP.
- Hoàn tiền tự động hoặc hàng loạt. API Chi hộ không hỗ trợ việc này.
- Hủy hoặc hoàn tiền cho từng Đơn đã thanh toán. BTC tự hoàn tiền ngoài hệ thống, Vé của Đơn đó vẫn hợp lệ và chỗ không được trả lại. Chỉ khi hủy cả Sự kiện mới có danh sách hoàn tiền (FR-33).
- Chợ vé, app mobile native, check-in offline, in thẻ.
- Đồng bộ Sheets hai chiều, báo cáo nâng cao, Apple Wallet và Google Wallet.
- Tài khoản cho Người mua, trang liệt kê Vé và lịch sử tham dự: đã gỡ (01/12/2026).
- Chuyển nhượng Vé (đổi tên người giữ Vé), Sự kiện định kỳ, hóa đơn điện tử cho Người mua.
- SSO tài khoản Tingee.
- Trường dựng sẵn trong form mua vé ngoài Họ tên, SĐT, Email, Giới tính, Tuổi (vd. Ngày sinh, CCCD, Size áo) (FR-9).

### 11.3 Thay đổi so với BRD

Các mã trong cột BRD (FR-xx, BR-xx, R-xx) là mã của BRD, không phải mã trong PRD này.

| BRD | PRD | Lý do |
|---|---|---|
| Mua Vé không cần tài khoản (FR-08), tra Vé bằng OTP (FR-17) | Mua Vé không cần tài khoản, giống BRD (FR-3). Không có tra Vé bằng OTP: Người mua xem Vé trong email, chỉ người có quyền Soát vé ở Sự kiện tra được theo SĐT hoặc email | Bản PRD đầu bắt đăng nhập khi mua; Mason đổi lại ngày 01/12/2026. Đánh đổi: BTC không còn biết chắc Người mua là người thật (R-16) |
| Gửi Vé qua ZNS và email (FR-16) | Chỉ gửi qua email | ZNS và OTP qua SĐT làm cùng một đợt sau MVP |
| KYC trước khi mở bán Sự kiện có phí (BR-10) | MVP chưa có KYC. KYC bắt buộc trước khi mở công khai (FR-6) | Rút ngắn thời gian tới Sự kiện thật đầu tiên |
| Voucher (FR-06, Should) | Bỏ khỏi MVP | Chưa cần thiết |
| CTV vào bằng link hoặc mã, không cần tài khoản | CTV dùng Tài khoản Thành viên do BTC tạo, đăng nhập bằng tên đăng nhập. Quyền tự hết khi Sự kiện kết thúc hoặc bị hủy | Có danh tính theo tài khoản để hiện "người quét lần trước"; BTC nắm và dọn được danh sách người làm (Sprint Change Proposal 09/12/2026) |
| Chưa rõ một Đơn có mấy Vé | Một Đơn có nhiều Vé, nhiều Hạng vé, mỗi Vé một Mã QR vé, điền form một lần | Đã chốt khi làm UJ-1 |
| Closed Beta 5–10 Sự kiện | Không có giai đoạn Closed Beta. Mốc chạy thật là Sự kiện thật đầu tiên (§11.4) | Bỏ bước duyệt BTC 01/12/2026, bỏ cả giai đoạn 26/12/2026 (Mason) |
| Giới hạn số Vé có phí cho BTC mới (R-01) | Không áp trần, không duyệt BTC. Lớp kiểm soát là báo cáo, khóa và hủy Sự kiện bị khóa (FR-35) | Chấp nhận rủi ro có chủ đích tới khi có KYC (R-1) |
| Điều kiện mở công khai có "Mẫu ZNS đã duyệt" | Bỏ điều kiện này | ZNS không thuộc MVP |
| Bắt buộc 2FA cho Owner (NFR-06, §12) | Không có 2FA cho Tài khoản Tickee ở MVP; thao tác nhạy cảm luôn xác nhận lại bằng mật khẩu (FR-1) | 30/10/2026: 2FA tự bật, không bắt buộc. 01/12/2026: gỡ 2FA; 03/12/2026: đăng nhập bằng mật khẩu thay Google và OTP email |
| Quản trị Tingee dùng SSO nội bộ, 2FA và giới hạn IP (§12.2) | Mật khẩu và giới hạn dải IP (FR-4) | Mason bỏ yêu cầu SSO và 2FA ngày 26/12/2026 (R-17) |
| Tickee là Master Merchant, BTC là merchant con (BRD 43, 110, D-02) | Giống BRD (FR-5) | Ngày 03/11/2026 từng đổi sang BTC dùng merchant Tingee của mình; đổi lại ngày 02/12/2026 để BTC liên kết ngân hàng ngay trong Tickee |
| BTC trả phí Token, xem số dư, nhận cảnh báo và mua thêm (FR-24, BR-06, §13) | Tickee chịu phí Token. BTC không thấy Token (FR-34, §7) | Tingee trừ Token ở Master Merchant. Mason chốt 26/12/2026: áp dụng cả ở MVP và khi ra mắt chính thức |
| Ảnh Social Ticket Card (FR-18, Should), dòng giới thiệu Tickee (FR-27, Could) | Bỏ (FR-25, FR-36) | Epic 8 đóng không làm 06/12/2026; Mason bỏ hẳn 26/12/2026 |
| Vai Admin quản lý mọi Sự kiện của BTC (§12.1) | Bỏ vai Admin. Quyền cấp theo từng Sự kiện cho Thành viên Sự kiện, Owner chọn tập quyền (FR-2, FR-4) | Mỗi BTC có nhiều Sự kiện; người làm cùng chỉ nên thấy và làm đúng Sự kiện được giao (Sprint Change Proposal 06/12/2026; Tài khoản Thành viên do Owner tạo từ 09/12/2026) |
| QR động, QR tĩnh do Tickee hiển thị; Deep Link mở app ngân hàng | Thanh toán qua Tingee Payment Gateway, redirect toàn trang (FR-16); bỏ QR tĩnh (FR-17) | Gateway tự khớp giao dịch với Đơn, bỏ đối soát theo nội dung chuyển khoản (Architecture AD-6, 28/10/2026; PRD cập nhật 09/11/2026) |

### 11.4 Lộ trình và điều kiện ra mắt

`[ASSUMPTION: các phase của BRD được sắp lại theo năng lực, vì BRD gán US-01 và US-05 vào Phase 1 trong khi chúng phụ thuộc vào FR của Phase 2]`

| Phase | Nội dung | Điều kiện hoàn thành |
|---|---|---|
| Phase 1, tuần 1–2 | Tài khoản, BTC, Sự kiện, Hạng vé, form, Checkout, Giữ chỗ, link thanh toán Gateway, IPN, Đối soát bù, "Cần xử lý", phát Vé, gửi email | Trên sandbox Tingee: mua Vé qua Gateway thành công, không bán quá số suất, IPN lặp không phát Vé trùng, Tingee ngắt dịch vụ thì "Tạm ngừng bán" |
| Phase 2, tuần 3–4 | Check-in, CTV, Dashboard, CSV, Sheets, báo cáo và khóa, hủy Sự kiện | Check-in tại cổng đạt yêu cầu. Sheets cập nhật trong vòng 1 phút |
| Trước Sự kiện thật đầu tiên | Chốt nhà cung cấp hạ tầng, email và giám sát theo pháp chế (NĐ 53/2022); staging và production; diễn tập khôi phục; kiểm thử tải NFR-3 trên staging; chốt cách chặn giữ chỗ hàng loạt (R-16); chốt cách xử lý Đơn bị mất IPN khi Tingee chưa có API tra trạng thái (FR-20) *(Epic 9 đóng không làm 06/12/2026; chưa có epic nhận)* | Diễn tập khôi phục đạt RTO ≤ 1 giờ. Kiểm thử tải NFR-3 đạt. Hai điểm cần chốt đã có cách làm và chạy được |
| Sự kiện thật đầu tiên | Sự kiện đầu tiên bán hoặc phát Vé cho người thật, có phí hay miễn phí *(26/12/2026: thay Phase 3 Closed Beta)* | Chạy trọn từ mở bán đến check-in, không còn lỗi nghiêm trọng nào chưa xử lý (SM-1) |

**Điều kiện mở công khai:**
1. Trong các Sự kiện thật đã chạy không có Vé phát trùng, không bán quá số suất, và không bán Vé có phí khi dịch vụ thanh toán bị ngắt.
2. Đa số Đơn tự duyệt, không cần BTC can thiệp (SM-2).
3. KYC đầy đủ và các biện pháp chống lừa đảo đã hoạt động (FR-6).
4. Pháp chế xác nhận mô hình Token và nghĩa vụ thương mại điện tử, thuế.

## 12. Chỉ số thành công

**Chính**
- **SM-1: Sự kiện thật đầu tiên không lỗi.** Sự kiện thật đầu tiên (§11.4) chạy trọn từ mở bán đến check-in, không có lỗi nghiêm trọng nào. Lỗi nghiêm trọng gồm: Vé phát trùng, bán quá số suất, phát Vé khi chưa nhận tiền, khách đã trả tiền mà không nhận được Vé, check-in sai. Kiểm chứng FR-13, FR-19, FR-20, FR-28.

**Phụ** `[ASSUMPTION: mục tiêu số do PM đề xuất, chưa có con số được xác nhận]`
- **SM-2: Tỉ lệ Đơn tự duyệt.** Là số Đơn có phí được phát Vé mà không qua "Cần xử lý", chia cho tổng số Đơn có phí đã thanh toán. Mục tiêu ≥ 95%. Kiểm chứng FR-16, FR-19.
- **SM-3: Thời gian từ chuyển khoản đến có Vé.** Tính từ lúc tiền vào tài khoản BTC đến lúc Vé hiện trên màn hình Người mua. Mục tiêu p95 < 10 giây. Kiểm chứng FR-18, FR-19.
- **SM-4: Tỉ lệ BTC quay lại.** Là tỉ lệ BTC tạo Sự kiện thứ hai trong vòng 60 ngày sau Sự kiện đầu tiên. Mục tiêu ≥ 50%. Kiểm chứng giá trị của UJ-2.
- **SM-5: Thời gian tạo Sự kiện.** Tính từ lúc BTC liên kết xong tài khoản nhận tiền đến lúc Sự kiện đầu tiên mở bán. Mục tiêu trung vị < 15 phút. Kiểm chứng FR-7 đến FR-9.

**Dài hạn (chưa có mục tiêu số)**
- Số BTC mới mỗi tháng, dùng làm chỉ báo cho mục tiêu "nền tảng đầu tiên giới trẻ nghĩ đến".
- Số Token tiêu thụ mỗi tháng qua Tickee, cũng là chi phí Tickee chịu (§7).

**Chỉ số đối trọng (không tối ưu)** `[ASSUMPTION: do PM đề xuất]`
- **SM-C1: Số báo cáo vi phạm trên 100 Sự kiện.** Không được đổi lấy tăng trưởng số BTC bằng cách nới lỏng kiểm soát. Cân bằng với SM-4 và chỉ số BTC mới.
- ~~**SM-C2: Tỉ lệ bỏ ngang ở bước đăng nhập.**~~ Bỏ 01/12/2026: mua Vé không còn bước đăng nhập (FR-3).
- **SM-C3: Số mục trong hàng "Cần xử lý" trên mỗi Sự kiện.** Không được kéo SM-2 lên bằng cách tự duyệt lỏng các giao dịch lệch tiền.

## 13. Câu hỏi mở

1. ~~**Giữ chỗ với QR tĩnh**~~ — **Đã chốt (27/10/2026):** Giữ chỗ 15 phút như QR động. Đơn QR tĩnh đang Chờ thanh toán được tính vào phần trừ của Token khả dụng (FR-17). Không còn áp dụng từ 03/11/2026: không dùng QR tĩnh (AD-6).
2. **Giới hạn Vé:** mỗi Đơn tối đa bao nhiêu Vé? Mỗi Người mua (theo email) tối đa bao nhiêu Vé có phí cho một Sự kiện? Vé miễn phí đã có giới hạn (FR-11).
3. **Các điểm chờ Tingee xác nhận** *(người phụ trách: Mason; hạn: trước Sự kiện thật đầu tiên; sửa 26/12/2026 theo Master Merchant)*:
    - API tra trạng thái theo mã Đơn. Thiếu API này thì Đối soát bù (FR-20) không chạy thật được.
    - API đọc số dư và hạn mức Token của Master Merchant (FR-34).
    - Nghĩa vụ KYC với Merchant con theo hợp đồng Master Merchant (FR-6).
    - Key Master Merchant có giới hạn quyền được không, vd. không cho Chi hộ (R-11)?
4. ~~**QR tĩnh khi BTC bị ngắt dịch vụ**~~ — **Đã chốt (03/11/2026):** thanh toán chỉ qua Gateway (AD-6), không dùng QR tĩnh.
5. **Phòng chờ:** tiêu chí nào thì coi là Sự kiện đông, ai bật phòng chờ, Người mua thấy gì khi đang chờ?
6. ~~**Google Sheets**~~ — **Đã chốt (28/11/2026, Epic 6):** Tickee luôn tạo Sheet mới, tìm dòng theo Mã Đơn, chỉ ghi cột của mình; dòng BTC xóa được ghi lại khi Đơn đó đổi (FR-32). Mất quyền OAuth → dashboard và email báo BTC kết nối lại (Story 6.6).
7. **Xử lý báo cáo vi phạm:** ai trực, thời gian phản hồi bao lâu, có báo cho BTC hoặc Người mua không? Vé đã phát của Sự kiện bị khóa xử lý ra sao? **Đã chốt một phần (12/12/2026):** Vé của Sự kiện bị khóa vẫn hợp lệ; Sự kiện lừa đảo thì Quản trị Tingee hủy (FR-35). Ai trực và thời gian phản hồi vẫn mở.
8. **Thời gian lưu dữ liệu Người mua** sau Sự kiện: chờ pháp chế. Ảnh hưởng đến FR-24.
9. ~~**Phương thức 2FA cho Owner.**~~ — **Đã chốt (30/10/2026), sau đó gỡ (01/12/2026):** MVP không có 2FA cho Tài khoản Tickee; thao tác nhạy cảm xác nhận lại bằng mật khẩu (FR-1, §11.3).
10. **Chuyển nhượng Vé:** gửi ảnh Mã QR vé có đủ không, hay cần đổi tên người giữ Vé?
11. **Token với Đơn nhiều Vé:** Token tính theo giao dịch, nên một Đơn 10 Vé chỉ bị trừ một lần. Tingee có giữ cách tính này không? Nếu tính theo số Vé thì chi phí Tickee chịu sẽ tăng (§7). Có cần sửa mục tiêu BO-05 của BRD không?
12. **Đồng ý xử lý dữ liệu của Tài khoản Thành viên (09/12/2026, sửa 11/12/2026):** BTC tự thông báo cho người dùng tài khoản, Tickee không đòi Owner xác nhận khi tạo (11/12/2026: Mason bỏ ô tích); chỉ lưu tên hiển thị (§8). Pháp chế xác nhận cách này đủ theo NĐ 13/2023 chưa? Không đủ thì thêm bước người dùng tài khoản tự đồng ý ở lần đăng nhập đầu.
13. **Gửi lại email Vé (26/12/2026):** Người mua điền sai email hoặc mất email thì lấy lại Vé bằng cách nào? MVP chỉ có check-in tay ở cổng (FR-29). Có cần cho BTC sửa email và gửi lại không?
14. **Nhập lại mật khẩu khi liên kết tài khoản nhận tiền (26/12/2026):** tài khoản liên kết đầu tiên thành nơi nhận tiền mặc định, nên người chiếm phiên đăng nhập của Owner có thể gắn ngân hàng của mình vào BTC chưa có tài khoản. Có cần nhập lại mật khẩu ở bước liên kết không (FR-5)?

## 14. Danh mục giả định

- §3: Danh sách trạng thái Đơn, Vé và Sự kiện do PM đề xuất.
- §3: Bỏ Closed Beta nhưng vẫn giữ mốc Mở công khai (chờ Mason xác nhận).
- FR-1: SSO Tingee để sau MVP.
- §8, FR-2: BTC tự thông báo cho người dùng Tài khoản Thành viên (không ô tích xác nhận, 11/12/2026) là đủ cho NĐ 13/2023 (chờ pháp chế, Câu hỏi mở #12).
- FR-4: ân hạn 30 ngày cho quyền ngoài Soát vé (Mason chốt 09/12/2026).
- FR-1: Owner không có email đặt lại mật khẩu qua quy trình thủ công của Quản trị Tingee.
- FR-3, FR-38: Người mua đồng ý NĐ 13 ở mỗi lần gửi Đơn, BTC đồng ý khi tạo Tài khoản Tickee (chờ pháp chế). Xóa dữ liệu và rút đồng ý theo yêu cầu, Quản trị Tingee thực hiện.
- FR-4: Quản trị Tingee là ngoại lệ duy nhất được xem dữ liệu nhiều BTC.
- FR-6: Nghĩa vụ KYC theo hợp đồng Master Merchant (chờ Tingee, Câu hỏi mở #3).
- FR-7: "Ẩn" nghĩa là tạm dừng nhận Đơn. Có báo email khi sửa thời gian hoặc địa điểm.
- FR-10: Cách hiện số chỗ còn lại do UX quyết.
- FR-11: Trần 200 suất miễn phí mỗi Sự kiện (tổng số suất các Hạng vé 0đ, kể cả trong Sự kiện có phí) là giới hạn cứng.
- FR-12: Mặc định tối đa 10 Vé/Đơn, BTC chỉnh được.
- FR-20: Bắt đầu Đối soát bù sau 2 phút.
- FR-22: Không có chuyển nhượng Vé.
- FR-24: BTC vẫn giữ dữ liệu Đơn và check-in sau Sự kiện; thời gian lưu do pháp chế chốt.
- FR-32: Cách xử lý khi BTC sửa Sheet. Đã chốt 28/11/2026, xem FR-32 và Câu hỏi mở #6.
- FR-34: Ở MVP đội vận hành tự theo dõi số dư Token trên Tingee.
- FR-35: Báo cáo không cần đăng nhập, giới hạn theo IP. Vé của Sự kiện bị khóa vẫn hợp lệ; Sự kiện lừa đảo thì Quản trị Tingee hủy.
- NFR-3: Tiêu chí bật phòng chờ.
- §7: Token trừ theo giao dịch (mỗi Đơn), không theo Vé.
- §11.4: Sắp lại các phase theo năng lực.
- §12: Mục tiêu số cho SM-2 đến SM-5 và các chỉ số đối trọng.
