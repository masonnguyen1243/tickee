---
title: 'Review PRD: Tài khoản Thành viên do BTC tạo (09/12/2026)'
date: '2026-12-09'
reviewer: 'Reviewer độc lập (agent)'
inputs:
  - 'prd.md (bản đang sửa, chưa commit)'
  - 'sprint-change-proposal-2026-12-09-tai-khoan-thanh-vien-do-btc-tao.md (§1 D1–D7, §3 M1–M12, §4.1)'
scope_note: 'Ngoài phạm vi theo chỉ đạo PO: câu chữ về đăng nhập của Người mua (UJ-1, FR-3, R-5, FR-11, vế người mua ở §11.1, dòng BRD về người mua), Closed Beta, Master Merchant / merchant con.'
---

# Review PRD: Tài khoản Thành viên do BTC tạo

**Kết luận:** Bản sửa đã phủ gần đủ §4.1 của đề xuất và các quyết định D1–D7, M1, M2, M4, M5, M9, M10. Mô hình mới đọc được nhất quán ở Glossary, FR-2, FR-4, FR-26, FR-38, §8, §9. Còn một mâu thuẫn lớn về "một tài khoản có mấy BTC", một tham chiếu chéo bị gãy do FR-1 mới bỏ "đổi key Tingee", UJ-2 còn câu đăng ký bằng email, và vài điểm chưa kiểm thử được: hết hạn khi hủy, khóa và xóa, Quản lý CTV thấy gì, Google Sheets của Tài khoản Thành viên. Nên sửa các mục high trước khi chốt PRD; mục medium có thể chuyển cho Architect hoặc UX nếu ghi rõ.

Số dòng theo `prd.md` hiện tại (741 dòng).

## 1. Đối chiếu với đề xuất

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| Glossary (§4.1) | Có | Dòng 96–101. Thêm câu "Tài khoản Tickee không làm Thành viên Sự kiện được" (tốt). Câu người mua bỏ qua theo chỉ đạo |
| UJ-3 | Có | Dòng 82, 84, 89 |
| FR-1 | Có, viết lại đầy đủ | Dòng 147–158. Xem phát hiện #2, #8, #9 |
| FR-2 | Có | Dòng 160–172 |
| FR-4 (bảng, Quản lý CTV, "khi gán", hệ quả 3, 4) | Có | Dòng 194, 203–204, 216, 219, 226–227 |
| FR-26 | Có | Dòng 451–457 |
| FR-38 | Có | Dòng 189–190 |
| §8 | Có | Dòng 588 |
| §9 | Có (R-13) | Dòng 609 |
| §11.3 dòng CTV | Có | Dòng 658 |
| D1 mọi bộ quyền, bỏ lời mời email | Có | FR-2, FR-4 |
| D2 tên đăng nhập có tiền tố | Có, thiếu định dạng | Dòng 164. Xem #7 |
| D3 thuộc BTC, dùng lại | Có | Dòng 97, 169, UJ-3 dòng 89 |
| D4 tự mất quyền, Owner khóa/xóa | Có | Dòng 89, 166, 226 |
| D5 Owner giữ mật khẩu | Có | Dòng 165 |
| D6 bỏ link soát vé chung | Có | Không còn câu nào về link soát vé |
| D7 Soát vé hết ngay, quyền khác ân hạn 30 ngày | Có, mốc khi hủy chưa rõ | Dòng 226. Xem #5 |
| M1 chỉ Owner tạo/xóa/đặt lại | Có | Dòng 167, 203 |
| M2 Quản lý CTV chỉ gán tài khoản có sẵn | Có | Dòng 216, 452. Xem #6 |
| M4 Thành viên chỉ nhận thông báo dashboard | Có | Dòng 170, 227 |
| M5 Owner xác nhận lúc tạo, chờ pháp chế | Có ở §8, §13 #12, §14 | Thiếu trong FR-2. Xem #11 |
| M9 chuyển quyền Owner qua email, Thành viên không nhận | Có | Dòng 169, 171 |
| M10 Owner BTC A làm ở BTC B bằng tài khoản riêng | Có | Dòng 169, 96 |

Không có mục nào của §4.1 bị bỏ sót hoàn toàn.

## 2. Phát hiện

### #1 (high): Mâu thuẫn "một Tài khoản Tickee có mấy BTC"
- **Dòng:** 96, 161 với 665 và 171.
- **Vấn đề:** Glossary (96) và FR-2 (161) nói một Tài khoản Tickee đăng ký là Owner của *một* BTC. Câu cũ "Owner của nhiều BTC … chuyển qua lại" đã bị bỏ khỏi FR-2. Nhưng §11.3 dòng 665 vẫn ghi lý do "Một tài khoản tạo được nhiều BTC, mỗi BTC nhiều Sự kiện; người được mời chỉ nên thấy…". Ngoài ra, chuyển quyền Owner (171) cho một Tài khoản Tickee khác, mà theo FR-1 mọi Tài khoản Tickee đều đã là Owner BTC của chính mình, nên người nhận thành Owner của hai BTC. Còn Owner cũ sau khi chuyển thì là Tài khoản Tickee không có BTC nào, trái với Glossary 96. PRD không nói hai trường hợp này xử lý ra sao.
- **Đề xuất:** Chốt một câu ở FR-2: "Một Tài khoản Tickee có thể là Owner của nhiều BTC (đăng ký tạo BTC đầu tiên; nhận chuyển quyền thì có thêm BTC). Tài khoản không còn BTC nào sau khi chuyển quyền vẫn đăng nhập được, và chỉ còn đường đăng ký BTC mới hoặc xóa tài khoản (FR-38)." Hoặc nếu mã chỉ cho một BTC thì ghi rõ người nhận chuyển quyền không được đang là Owner. Sửa dòng 665: bỏ "Một tài khoản tạo được nhiều BTC" nếu không đúng, và đổi "người được mời" thành "người được giao".

### #2 (high): FR-1 bỏ "đổi key Tingee" khỏi danh sách thao tác nhạy cảm, làm gãy R-11 và lệch với mã
- **Dòng:** 155, 607.
- **Vấn đề:** FR-1 cũ có "đổi key Tingee" trong danh sách xác nhận lại. FR-1 mới (155) không còn. R-11 (607) vẫn ghi "Đổi key phải xác nhận lại (FR-1)". Mã hiện tại có yêu cầu xác nhận lại khi thay key (`apps/api/src/modules/organizer/payout-account.controller.ts:66–100`, `credential/replacement/*` dùng `reauthProof`).
- **Đề xuất:** Thêm "đổi key Tingee (thay credential)" vào danh sách ở dòng 155. Rà lại cả danh sách với mọi chỗ gọi `reauthProof` trong mã để FR-1 khớp mã như PO yêu cầu.

### #3 (high): UJ-2 vẫn đăng ký Tài khoản Tickee "bằng email" rồi mới "tạo BTC"
- **Dòng:** 71.
- **Vấn đề:** FR-1 mới (148) nói BTC đăng ký bằng một form, SĐT bắt buộc, email không bắt buộc, và BTC được tạo cùng lúc. UJ-2 dòng 71 còn "Anh đăng ký Tài khoản Tickee bằng email và tạo BTC" (hai bước, bằng email). Đây là hành trình của BTC, không thuộc phần người mua được loại trừ.
- **Đề xuất:** "Anh đăng ký trên một form: tên CLB, SĐT, mật khẩu (email không bắt buộc). Tài khoản Tickee và BTC được tạo cùng lúc, anh là Owner."

### #4 (high): Tài khoản Thành viên kết nối Google Sheets mâu thuẫn với "chỉ lưu tên hiển thị", và chưa nói hết hạn ảnh hưởng kết nối ra sao
- **Dòng:** 212, 498, 503, 588.
- **Vấn đề:** Quyền "Sửa Sự kiện" gồm kết nối Google Sheets (212). Sheet được tạo trong "Drive của người cấp quyền" (498), tức Tài khoản Thành viên cấp OAuth bằng tài khoản Google cá nhân, nên Tickee lưu token và địa chỉ Google của họ. Điều này trái với §8 dòng 588 "chỉ lưu tên hiển thị", vốn là cơ sở của M5 khi hỏi pháp chế. Ngoài ra dòng 503 chỉ nói "bị thu hồi khỏi Sự kiện" thì kết nối mất quyền, chưa nói tới hết hạn sau 30 ngày, bị khóa hay bị xóa (đề xuất M6 có nói xóa thì chuyển `auth_revoked`).
- **Đề xuất:** Chọn một trong hai: (a) chỉ Owner kết nối Sheets, bỏ phần Sheets khỏi quyền "Sửa Sự kiện" của Thành viên; hoặc (b) sửa §8 thành "chỉ lưu tên hiển thị; nếu Tài khoản Thành viên kết nối Google Sheets thì lưu thêm quyền OAuth Google của họ cho tới khi kết nối bị ngắt", và đưa câu này vào Câu hỏi mở #12 cho pháp chế. Sửa dòng 503: "Người cấp quyền bị thu hồi, hết quyền theo FR-4, bị khóa hoặc bị xóa thì kết nối của họ được coi là mất quyền."

### #5 (medium): Mốc hết quyền khi Sự kiện bị hủy và các trường hợp biên chưa kiểm thử được
- **Dòng:** 106, 226, 456.
- **Vấn đề:**
  - "Các quyền khác tự hết 30 ngày sau mốc đó" (226): "mốc đó" có thể là mốc kết thúc theo lịch hoặc lúc hủy. Với Sự kiện bị hủy trước ngày diễn ra, hai cách hiểu chênh nhau có khi vài tháng.
  - Chưa nói điều gì xảy ra khi Owner sửa ngày kết thúc *sau* khi Sự kiện đã kết thúc, hoặc kết thúc sớm.
  - Chưa nói Sự kiện "Bị khóa" (FR-35) có làm hết quyền không.
  - "Khôi phục không làm quyền đã hết hạn sống lại" (226) không nói việc *gán mới* một tài khoản vào Sự kiện đã quá ân hạn có bị chặn không, hay gán được mà vô hiệu.
  - Glossary dòng 106 chỉ nói quyền Soát vé hết ở mốc kết thúc, không nhắc ân hạn của quyền khác.
- **Đề xuất:** Viết lại dòng 226: "Quyền Soát vé hết ở mốc kết thúc thực tế, là mốc tự động theo §3, lúc bấm 'Kết thúc' sớm, hoặc lúc hủy, lấy mốc nào đến trước. Quyền khác hết 30 ngày sau chính mốc đó. Mốc đã qua thì không lùi lại khi sửa thời gian Sự kiện. Sự kiện đã quá ân hạn thì không gán hay khôi phục thêm ai được." Ghi Sự kiện "Bị khóa" vào Câu hỏi mở #7 hoặc nói rõ là không ảnh hưởng quyền. Thêm vế ân hạn vào dòng 106.

### #6 (medium): Quyền Quản lý CTV: "sửa quyền" và việc xem danh sách tài khoản cấp BTC chưa rõ
- **Dòng:** 204, 216, 225, 452, 457.
- **Vấn đề:**
  - Dòng 204 cho Thành viên có Quản lý CTV "sửa quyền" người chỉ Soát vé. Câu này không chặn rõ việc nâng một CTV lên "Quản lý Sự kiện", tức leo thang quyền. Dòng 167 có chặn ("chỉ Owner gán quyền ngoài Soát vé") nhưng ở chỗ khác.
  - Bảng dòng 196–206 có tiêu đề "Quyền cấp BTC, chỉ Owner có" nhưng dòng 204 lại cho Thành viên Sự kiện. Lỗi này có từ trước, nay vẫn còn.
  - Để "gán Tài khoản Thành viên có sẵn của BTC" (216, 452), người có Quản lý CTV phải xem được danh sách Tài khoản Thành viên của cả BTC. Điều này trái với dòng 225: Thành viên không thấy mục cấp BTC, Sự kiện khác "giống như không tồn tại". Danh sách đó cũng có thể lộ việc ai được giao Sự kiện nào.
  - Nếu tài khoản được chọn đã là Thành viên của Sự kiện này với quyền khác thì sao?
- **Đề xuất:**
  - Dòng 204: "Chỉ gán, thu hồi, khôi phục người chỉ có quyền Soát vé, khi có quyền Quản lý CTV. Không thay đổi tập quyền của ai."
  - Đổi tiêu đề bảng thành "Quyền cấp BTC" và thêm chú thích cho ngoại lệ này.
  - Thêm hệ quả ở FR-26: "Người có Quản lý CTV chọn được trong danh sách Tài khoản Thành viên đang hoạt động của BTC, chỉ thấy tên hiển thị và tên đăng nhập, không thấy các Sự kiện khác họ được gán. Tài khoản đã là Thành viên của Sự kiện này với quyền khác thì không chọn được."
  - Dòng 168: "Owner khôi phục được…" sửa thành "Owner, hoặc người có Quản lý CTV với người chỉ Soát vé, khôi phục được…" cho khớp dòng 216.

### #7 (medium): Tên đăng nhập: định dạng, tiền tố và việc lộ tồn tại chưa được nêu
- **Dòng:** 151, 164.
- **Vấn đề:**
  - Dòng 164 chỉ có ví dụ `clbabc.lan`, chưa nêu luật: ký tự cho phép, độ dài, tiền tố do ai đặt, đặt khi nào, có đổi được không, có phân biệt hoa thường không. M3 giao cho Architect, nhưng PRD cần ít nhất phần người dùng nhìn thấy để test được.
  - Tên đăng nhập là duy nhất toàn hệ thống, nên khi Owner chọn tiền tố hay tên, form tạo sẽ báo "đã dùng". Đây là một ngoại lệ thứ hai cho luật "không cho biết tồn tại" ở dòng 151, nhưng câu ở dòng 151 lại nói "ngoại lệ duy nhất là form đăng ký".
  - Tên đăng nhập bị xóa có được dùng lại không?
- **Đề xuất:**
  - Thêm vào FR-2: "Tên đăng nhập có dạng `<tiền tố BTC>.<tên>`, chữ thường không dấu, số, `-`, `_`. Owner đặt tiền tố một lần ở lần tạo tài khoản đầu tiên và không đổi được. Chi tiết độ dài theo Architecture (M3)."
  - Dòng 151: thêm "và form tạo Tài khoản Thành viên báo tiền tố hoặc tên đăng nhập đã được dùng".
  - Ghi rõ tên của tài khoản đã xóa có được dùng lại hay không. Khuyến nghị: không, vì lịch sử check-in tham chiếu tới tên đó.

### #8 (medium): Tạm khóa đăng nhập khi sai mật khẩu: không có ngưỡng, và có thể bị lợi dụng để khóa CTV ngay tại cổng
- **Dòng:** 153.
- **Vấn đề:** "Sai mật khẩu nhiều lần thì tạm khóa" không có số lần hay thời gian, nên không test được. Ngoài ra tên đăng nhập của Tài khoản Thành viên dễ đoán, vì có tiền tố BTC công khai cộng tên người, nên một người ngoài có thể cố ý nhập sai để khóa tài khoản CTV đúng sáng ngày thi đấu. Trường hợp này không có trong §9.
- **Đề xuất:** Ghi ngưỡng giống mã hiện tại (`sign_in_attempts`/`sign_in_locks`), hoặc dẫn sang Architecture AD-19. Thêm R-14 vào §9: "Khóa đăng nhập có chủ đích nhắm vào Tài khoản Thành viên ngày Sự kiện". Giảm thiểu: khóa theo cặp tài khoản + IP hoặc thiết bị, và Owner gỡ khóa được ngay trên dashboard. Nếu chưa làm thì đánh dấu `[ASSUMPTION]`.

### #9 (medium): "Khóa" và "Xóa" chưa phân biệt đủ để kiểm thử
- **Dòng:** 166, 190.
- **Vấn đề:** Dòng 166 nói cả hai "có hiệu lực ngay và đăng xuất mọi phiên", chỉ xóa thì "thu hồi mọi quyền". Chưa nói:
  - Khóa có giữ nguyên các lần gán Sự kiện không (M7: giữ), và mở khóa có trả lại đúng quyền cũ không.
  - Xóa có hoàn tác được không, và tài khoản đã xóa có còn hiện trong danh sách không.
  - Người bị khóa thấy thông báo gì. FR-1 dòng 151 yêu cầu lỗi chung, còn UX đề xuất "Tài khoản đã bị khóa. Liên hệ BTC." khi bị khóa giữa phiên.
  - "Lịch sử … vẫn giữ tên tài khoản": tên hiển thị hay tên đăng nhập?
  - "Khi BTC bị đóng" (190): PRD không có chức năng hay trạng thái "đóng BTC" nào. FR-35 chỉ có "khóa BTC", và Owner muốn xóa tài khoản thì phải chuyển quyền trước (189).
- **Đề xuất:** Tách dòng 166 thành hai ý:
  - "Khóa: đăng xuất mọi phiên, không đăng nhập được, giữ nguyên các lần gán Sự kiện. Mở khóa thì quyền còn hạn dùng lại được ngay."
  - "Xóa: không hoàn tác, đăng xuất mọi phiên, thu hồi mọi lần gán, tài khoản biến khỏi danh sách. Tên hiển thị còn trong lịch sử check-in và nhật ký."

  Thêm một câu: lúc đăng nhập, tài khoản bị khóa nhận lỗi chung; nếu đang trong phiên thì thấy "Tài khoản đã bị khóa". Dòng 190: định nghĩa "BTC bị đóng" hoặc thay bằng điều kiện có thật, ví dụ "Khi Owner xóa Tài khoản Tickee mà BTC không còn Owner…". Nếu chưa có đường đóng BTC thì đưa câu này vào §13.

### #10 (medium): CTV được gán nhiều Sự kiện thì "vào thẳng màn hình check-in" nào?
- **Dòng:** 84, 455.
- **Vấn đề:** Tài khoản dùng lại được qua nhiều Sự kiện (D3), có thể cùng lúc hai Sự kiện chưa kết thúc. Dòng 455 "vào thẳng màn hình check-in của Sự kiện đó" chỉ đúng khi tài khoản có đúng một Sự kiện còn quyền Soát vé. PRD cũng chưa nói tài khoản không còn Sự kiện nào thì đăng nhập vào đâu.
- **Đề xuất:** "Đăng nhập xong: có đúng một Sự kiện còn quyền thì vào thẳng Sự kiện đó (chỉ Soát vé thì vào màn quét); có nhiều thì chọn trong danh sách; không còn Sự kiện nào thì thấy thông báo liên hệ BTC."

### #11 (low): Bước xác nhận của Owner (M5) chỉ nằm ở §8, không có trong FR-2
- **Dòng:** 164, 588, 724.
- **Vấn đề:** §14 dòng 724 dẫn "§8, FR-2", nhưng FR-2 không có hệ quả nào về việc Owner xác nhận lúc tạo tài khoản, nên story và test sẽ khó lần ra.
- **Đề xuất:** Thêm vào FR-2 dòng 164: "Owner phải đánh dấu xác nhận đã thông báo cho người dùng tài khoản rằng BTC lưu tên của họ (§8) mới tạo được."

### #12 (low): NFR-8, NFR-11, R-8 chưa theo mô hình mới
- **Dòng:** 557, 560, 604.
- **Vấn đề:** NFR-8 "thu thập sự đồng ý" không đúng với Tài khoản Thành viên, vì họ không tự đồng ý (M5). NFR-11 không có thao tác tạo, khóa, xóa, đặt lại mật khẩu, trong khi FR-2 dòng 172 có. R-8 chỉ trỏ FR-3.
- **Đề xuất:** NFR-8 thêm "Tài khoản Thành viên theo §8". NFR-11 thêm "vòng đời Tài khoản Thành viên (tạo, khóa, mở khóa, xóa, đặt lại mật khẩu)". R-8 thêm "§8 (Tài khoản Thành viên)".

### #13 (low): Đặt lại mật khẩu cho Owner không có email trỏ tới chức năng không tồn tại
- **Dòng:** 154.
- **Vấn đề:** "Tài khoản Tickee không có email phải nhờ Quản trị Tingee đặt lại", nhưng FR-35 và FR-37 không có chức năng này cho Quản trị Tingee, nên câu này không test được.
- **Đề xuất:** Thêm chức năng này vào phần Quản trị Tingee ở FR-4 (dòng 221) hoặc FR-35, hoặc đánh dấu `[ASSUMPTION: quy trình thủ công ngoài hệ thống ở MVP]`.

### #14 (low): Câu chữ cũ còn sót
- **Dòng 665:** "người được mời chỉ nên thấy…" → "người được giao…" (gộp với #1).
- **Dòng 658:** "Quyền tự hết khi Sự kiện kết thúc" → thêm "hoặc bị hủy" cho khớp dòng 101, 456.
- **Dòng 98:** "BTC có một hoặc nhiều thành viên" dễ lẫn với thuật ngữ mới → "BTC có đúng một Owner và có thể có các Tài khoản Thành viên".
- **Dòng 638:** "2FA cho Tài khoản Tickee" → "cho Tài khoản Tickee và Tài khoản Thành viên" (khớp dòng 156).
- **Dòng 716:** Câu hỏi mở #12 đứng giữa #9 và #10. Nên chuyển xuống cuối danh sách.

### #15 (low): §14 thiếu giả định mới
- **Dòng:** 720–740.
- **Vấn đề:** Không có mục cho ân hạn 30 ngày (D7 ghi "đề xuất N = 30"), cho giới hạn 200 tài khoản mỗi BTC (M12, nếu PRD muốn nêu), và cho định nghĩa "BTC bị đóng".
- **Đề xuất:** Thêm "FR-4: ân hạn 30 ngày cho quyền ngoài Soát vé (Mason chốt 09/12/2026)" và các mục còn lại nếu giữ trong PRD.

## 3. Đã kiểm, không có vấn đề

- Không còn câu nào mô tả lời mời qua email vào Sự kiện, link soát vé chung, "Rời Sự kiện", hay Tài khoản Tickee làm Thành viên Sự kiện.
- "Các quyền khác không tự hết" đã thay ở dòng 226.
- Google và OTP chỉ còn ở UJ-1 dòng 57 và R-5 dòng 601, đều thuộc phần người mua được loại trừ. Bảng tích hợp §6 đã bỏ Google OAuth đăng nhập.
- 2FA chỉ còn cho Quản trị Tingee (156, 228, 555) và ở các mục lịch sử (663, 715).
- FR-29 (479), FR-30 (483), FR-31 (490), FR-32 (498), FR-33 (507), FR-34 (515) và §4.7 (449) dùng "Thành viên Sự kiện" và "người không phải Owner", vẫn đọc đúng với mô hình mới. Riêng FR-32 có vấn đề nêu ở #4.
- FR-4 dòng 227 (email chỉ gửi Owner) khớp FR-2 dòng 170 và M4.
