# Tài khoản nhận tiền qua Master Merchant và Bank Link SDK

Ngày: 2026-12-02. Trạng thái: đang làm. Đợt 1 và đợt 2 (Task 1 đến 6, Task 8) đã gộp vào `main` qua PR #134 (04/12/2026); còn Task 7, 9, 10, 11 của đợt 2. Kết quả thử UAT ở `tham-chieu-api-tingee-master-merchant.md`; việc hoãn ở `deferred-work.md`.

Tài liệu này thay thế mô hình "mỗi BTC một key Tingee" (sprint-change-proposal-2026-11-03) và sửa AD-9 ("không để credential Tingee trong env").

## 1. Mục đích

BTC hiện phải tự đăng ký Tingee, lấy Client ID/Secret Token, dán URL IPN và cấu hình cổng thanh toán trên portal Tingee. Quá nhiều bước, và BTC phải biết một sản phẩm thứ hai.

Sau thay đổi này, BTC chỉ làm việc trong Tickee: tạo BTC, bấm "Thêm tài khoản", liên kết ngân hàng trong một cửa sổ, xong. Tickee là Master Merchant của Tingee; mỗi BTC là một merchant con.

## 2. Mục tiêu, ngoài phạm vi, điều phải tránh

**Mục tiêu**

- BTC không bao giờ thấy hay nhập Client ID, Secret Token, URL IPN, và không cần vào portal Tingee.
- Một BTC liên kết được nhiều tài khoản ngân hàng, có một tài khoản mặc định.
- Mỗi sự kiện chọn được tài khoản nhận tiền riêng; không chọn thì dùng mặc định của BTC.
- Token Tingee trừ vào Master (Tickee). BTC không thấy gì về Token.
- Giao diện và email của Tickee không nhắc đến chữ "Tingee".

**Ngoài phạm vi**

- Xác minh số điện thoại bằng OTP/SMS (đã quyết định không làm).
- Thu phí lại BTC cho Token mà Tickee trả.
- Ẩn tên miền Tingee: cửa sổ liên kết chạy trên `bank-link.tingee.vn`, trang thanh toán của người mua chạy trên `payment-gateway.tingee.vn`. Chấp nhận như hiện có.
- Hủy liên kết ở phía ngân hàng (`delete-va`, có bước OTP tùy ngân hàng). "Hủy liên kết" trong Tickee chỉ ngừng dùng tài khoản đó.
- Đổi cách đăng nhập. Vẫn email OTP và Google.
- Chạy song song với mô hình key riêng.

**Điều phải tránh**

- Tickee giữ tiền của BTC. Tiền vẫn chuyển thẳng vào tài khoản ngân hàng của BTC.
- Một BTC nhìn thấy hoặc dùng được tài khoản ngân hàng của merchant khác.
- Gọi `DELETE /v1/merchant/delete` từ code. API này xóa vĩnh viễn merchant.

## 3. Ràng buộc từ Tingee

Theo tài liệu developers.tingee.vn bản 1.2.4:

- Master gọi mọi API bằng key của Master và truyền `merchantId` của merchant con (trong body, riêng `delete-va` là query).
- `POST /v1/merchant/create`: bắt buộc `name` (tối đa 500) và `phoneNumber` (10 ký tự, bắt đầu bằng 0). Tùy chọn: `email`, `website`, `code` (tối đa 20, duy nhất), `address`, `fullAddress`, `provinceId`, `districtId`, `communeId`, `password`. Trả về chỉ `merchantId`.
- Nếu `phoneNumber` đã tồn tại trên Tingee, merchant có sẵn được gắn vào Master thay vì tạo mới.
- Không có API sửa merchant. `merchant/get-paging` chỉ liệt kê merchant thuộc Master đang gọi.
- `POST /v1/create-bank-link-session` nhận `merchantId`, `shopId`, `allowedBanks`, `disallowedBanks`, `bankAccountType`, `redirectUrl`, `metadata` (tối đa 1000). Trả về một URL, frontend phải dùng nguyên văn. Key cần scope "Bank".
- SDK web: script `https://bank-link.tingee.vn/js/tingee-bank-link.js` (UAT: `uat-bank-link.tingee.vn`), `TingeeBankLink.Setup` và `TingeeBankLink.Url.Open(url)`. Sự kiện `onSuccess` trả `{bankName, merchantAccountNumberId, vaAccountNumber, shopId}`. Chỉ tùy biến được `theme.primaryColor`.
- Webhook bank-link gửi về endpoint của Master, có `merchantId`, `vaAccountNumber`, `bankBin`, `accountType`, `status`, `metadata`.
- `POST /v1/payment-gateway/create-link` nhận `merchantId` và `vaAccountNumber`.
- IPN cổng thanh toán có `merchantId`, `orderId`, `status`, `providerTransactionCode`. Không có trường VA.
- Lỗi 402 "Không đủ số dư" và 1033 liên quan đến số dư/gói dịch vụ; 1094/1095/1096 là lỗi `merchantId`/`shopId` không thuộc Master.

## 4. Các hướng đã cân nhắc

**Merchant con gắn với ai**

- Gắn với BTC (đã chọn). Form "Tạo BTC" đã có tên, số điện thoại, email. Người mua vé không bị ảnh hưởng. Đổi lại, hai BTC không dùng chung một số điện thoại.
- Gắn với người dùng lúc đăng ký. Loại vì mọi người mua vé cũng thành merchant, và hai BTC của một người phải tách bằng `shopId`.

**Xử lý BTC đang dùng key riêng**

- Cắt hẳn (đã chọn). Xóa toàn bộ luồng key riêng. BTC cũ liên kết lại tài khoản.
- Chạy song song. Loại vì phải giữ hai luồng tạo link và hai đường IPN.

**Trang thanh toán**

- Giữ trang thanh toán của Tingee qua `create-link` (đã chọn). Ít thay đổi nhất.
- Tự dựng trang bằng `generate-dynamic-qr`. Loại ở đợt này: chỉ hỗ trợ một số ngân hàng và webhook thanh toán không có `merchantId`/`orderId`.

## 5. Thiết kế

### 5.1 Cấu hình

- Thêm env `TINGEE_MASTER_CLIENT_ID` và `TINGEE_MASTER_SECRET_TOKEN`. Bắt buộc ở mọi môi trường không dùng Tingee giả.
- Bỏ env `TINGEE_CREDENTIAL_KEYS` (khóa mã hóa secret của từng BTC) sau khi xóa bảng `tingee_credentials`.
- Cấu hình một lần trên portal Tingee của Master, làm tay, ngoài code: cổng thanh toán, webhook thanh toán và webhook bank-link trỏ về Tickee.

### 5.2 Dữ liệu

- `organizations`:
  - thêm `tingee_merchant_id` (số, nullable, unique);
  - thêm `tingee_merchant_state`: `none`, `ready`, `conflict` (xem 5.3);
  - `contact_phone` bắt buộc với BTC tạo mới; unique giữa các BTC đã có merchant;
  - bỏ `tingee_ipn_key`.
- `payout_accounts`: bỏ `tingee_credential_id`; thêm `tingee_account_number_id` (`merchantAccountNumberId`). Các cột khác giữ nguyên.
- `events`: thêm `payout_account_id` (FK, nullable).
- Xóa bảng `tingee_credentials`.
- Migration cắt chuyển: mọi `payout_accounts` hiện có được đánh dấu ngừng dùng (`retired_at`); đơn có phí đang chờ thanh toán bị hết hạn.
- Cắt chuyển thẳng, không có giai đoạn tạm ngừng bán hay giữ đường IPN cũ (đã quyết định, vì đang closed beta). Hệ quả được chấp nhận: thanh toán hoàn tất ngay trước lúc triển khai có thể không được ghi nhận và phải xử lý tay; sự kiện có vé có phí ngừng bán cho đến khi Owner liên kết lại tài khoản. Không dựng công tắc tạm ngừng hay email thông báo tự động cho đợt này.

### 5.3 Tạo merchant con

- Form "Tạo BTC": số điện thoại thành bắt buộc; thêm địa chỉ (tùy chọn). Không nhắc đến Tingee.
- Sau khi tạo BTC, backend gọi `merchant/create` với `name`, `phoneNumber`, `email`, `address`, và `code` suy ra từ id BTC (tối đa 20 ký tự). Không gửi `password`.
- Việc tạo BTC không phụ thuộc Tingee: nếu lời gọi lỗi hoặc quá thời gian, BTC vẫn được tạo với trạng thái `none`. Lần Owner mở trang "Tài khoản nhận tiền" sẽ thử lại.
- BTC cũ chưa có số điện thoại: trang "Tài khoản nhận tiền" yêu cầu nhập trước.
- Chặn số điện thoại đã thuộc merchant khác, không cần OTP:
  - trùng với BTC khác trong Tickee: từ chối ngay tại form;
  - sau khi `merchant/create` trả về, đọc lại merchant qua `merchant/get-paging`. Nếu merchant không phải vừa được tạo (theo `creationTime`, hoặc `code` không khớp), đặt trạng thái `conflict`: BTC không liên kết được tài khoản, thấy thông báo "Số điện thoại này cần được Tickee kiểm tra", và admin Tickee nhận một mục cần xử lý.
  - Admin có thao tác "chấp nhận merchant" để chuyển `conflict` sang `ready`.
  - Nếu admin không chấp nhận: Owner đổi số điện thoại của BTC, backend gọi `merchant/create` lại và thay `tingee_merchant_id`. Merchant gắn nhầm vẫn nằm dưới Master (không xóa), nhưng không BTC nào trỏ tới nó.
  - BTC ở trạng thái `conflict` không giữ chỗ số điện thoại: BTC khác vẫn nhập được số đó.
  - BTC cũ từng kết nối key hợp lệ được tự chấp nhận (đã chứng minh quyền sở hữu bằng key): migration đánh dấu các BTC này, và khi `merchant/create` trả về merchant có sẵn thì vào thẳng `ready`.
  - Bề mặt cho admin: API cộng email cảnh báo vận hành, theo cách phần quản trị dịch vụ thanh toán đang làm. Không dựng trang admin mới.
- Đổi số điện thoại của BTC sau khi đã có merchant: không đồng bộ sang Tingee (không có API sửa).

### 5.4 Liên kết tài khoản

- `POST /v1/orgs/:orgId/payout-account/link-session` (chỉ Owner): gọi `create-bank-link-session` với `merchantId`, `metadata` chứa id BTC, và danh sách ngân hàng bị chặn (VietinBank vẫn chặn như hiện tại). Trả URL cho frontend.
- Frontend nạp script SDK và gọi `Url.Open(url)` dạng popup, `primaryColor` theo màu Tickee. CSP phải cho phép tên miền bank-link của Tingee.
- Khi SDK báo `onSuccess`, frontend gọi `POST .../payout-account/sync`. Backend đọc `get-va-paging` với `merchantId`, và chỉ kích hoạt VA mà SDK/webhook vừa báo, sau khi thấy nó `active` trong danh sách. Tài khoản đầu tiên thành mặc định.
- Webhook bank-link: `POST /v1/payments/tingee/bank-link`, xác minh chữ ký bằng secret của Master, tìm BTC theo `merchantId`, rồi chạy cùng logic kích hoạt. Hai đường (SDK và webhook) phải cho cùng kết quả khi chạy lặp.
- Tài khoản đã ngừng dùng mà được liên kết lại thì tạo dòng `payout_accounts` mới, như hiện tại; dòng cũ không bao giờ được kích hoạt lại. Nhờ vậy một sự kiện từng trỏ tới dòng cũ không tự quay về tài khoản đó.
- Nếu `create-bank-link-session` đòi `shopId`: tạo một shop cho merchant qua `shop/create-or-update` và lưu id.

### 5.5 Hủy liên kết và đặt mặc định

- Giữ hành vi hiện có: cần xác thực lại, xóa mềm, tài khoản mặc định bị hủy thì tài khoản sớm nhất còn lại lên thay, email cảnh báo khi đổi mặc định.
- Thêm: nếu tài khoản bị hủy đang được sự kiện nào chọn, hộp xác nhận liệt kê các sự kiện đó; sau khi hủy, các sự kiện đó quay về dùng mặc định. Việc quay về là do quy tắc lúc tạo link ở 5.6 (tài khoản không còn liên kết thì dùng mặc định), không phải do xóa lựa chọn trên sự kiện: `organizer` không được ghi vào `event`.

### 5.6 Tài khoản nhận tiền theo sự kiện

- Trong cài đặt sự kiện, thêm mục "Tài khoản nhận tiền" với lựa chọn "Mặc định của BTC" và từng tài khoản đang liên kết. Hiện khi BTC có từ hai tài khoản, hoặc khi sự kiện đang chọn riêng một tài khoản (để Owner còn thấy và đặt lại được dù BTC chỉ còn một tài khoản).
- Chỉ Owner đổi được (cùng quyền `PAYOUT_ACCOUNT_MANAGE`), vì đây là đổi nơi nhận tiền. Vai trò khác thấy giá trị ở dạng chỉ đọc.
- Đổi tài khoản của sự kiện xử lý giống "Đặt làm mặc định": cần xác thực lại, gửi email cảnh báo cho Owner và Admin, được phép cả khi sự kiện đang bán, và chỉ áp dụng cho đơn mới.
- Khi tạo link thanh toán: dùng tài khoản của sự kiện nếu có và còn liên kết, nếu không thì dùng mặc định của BTC. Đơn vẫn lưu `payout_account_id` như hiện tại.
- Điều kiện xuất bản không đổi: BTC có ít nhất một tài khoản liên kết.

### 5.7 Tạo link thanh toán

- `createPaymentLink` ký bằng key Master và gửi thêm `merchantId`. Các trường khác giữ nguyên.
- `TingeeClient` không còn nhận key theo từng lời gọi; mọi phương thức nhận `merchantId`.

### 5.8 IPN

- Route mới `POST /v1/payments/tingee/ipn`, không có khóa trên đường dẫn. Bỏ route `/ipn/:ipnKey`.
- Thứ tự: giới hạn 64 KB, trả lời thử thách `url-validation` bằng secret Master, kiểm tra lệch thời gian và chữ ký bằng secret Master, bỏ qua `balance-change`, rồi tìm BTC theo `merchantId` trong payload.
- `merchantId` không khớp BTC nào: ghi nhận là thanh toán chưa khớp, vẫn trả `00`.
- `IpnProcessor` giữ nguyên quy tắc: đơn tìm theo `orderId` phải thuộc đúng BTC đó.
- Bỏ toàn bộ nhánh "key đã thu hồi".

### 5.9 Token và trạng thái dịch vụ

- Các lỗi sau khi tạo link giờ là sự cố của cả nền tảng: mã 402; mã 400 kèm thông điệp "Không đủ số dư" (đã gặp trên UAT ngày 29/11, phải khớp cả mã lẫn thông điệp vì 400 là mã chung); mã 2008 "Vui lòng cấu hình cổng thanh toán". Khi gặp: bật cờ "tạm ngừng bán vé có phí" toàn hệ thống, báo admin Tickee, người mua thấy thông báo tạm ngừng như hiện có.
- Không có API đọc số dư Token của Master, nên thao tác "kiểm tra lại" của admin chỉ gỡ cờ; nếu vẫn hết Token thì lần tạo link kế tiếp bật lại. Không dựng job thăm dò.
- Mã 1033 giữ nguyên cách hiểu hiện tại (merchant bị tạm ngừng, tính theo BTC) cho đến khi thử trên UAT cho kết quả khác.
- Trạng thái theo từng BTC chỉ còn một lý do: merchant bị Tingee khóa.
- "Tài khoản nhận tiền không được phép" chuyển từ cấp BTC xuống cấp tài khoản: khi `create-link` từ chối một VA, tài khoản đó bị đánh dấu không dùng được. Sự kiện nào đang trỏ tới tài khoản đó (chọn riêng hoặc qua mặc định) thì ngừng bán vé có phí; sự kiện dùng tài khoản khác vẫn bán. Không tự chuyển sang tài khoản khác. Dấu này được gỡ khi Owner bấm "Kiểm tra lại"; sự kiện bán lại ngay khi Owner đổi tài khoản của sự kiện hoặc đổi mặc định.
- Lỗi chữ ký/quyền của key Master là cảnh báo cấp nền tảng, không gắn vào BTC.
- Bỏ trang Token và ngưỡng cảnh báo Token của BTC (`/orgs/:orgId/token`, `token_alert_threshold`).

### 5.10 Giao diện trang "Tài khoản nhận tiền"

```
Tài khoản nhận tiền                                   [Đã liên kết]
Đơn mới nhận tiền vào tài khoản mặc định. Tickee không giữ tiền của BTC.

ACB  [Mặc định]
•••• 4222
CONG TY TNHH LAN LAN TEST
[Hủy liên kết]
---------------------------------------------------------------
BIDV
•••• 6232
CƯỜNG
[Đặt làm mặc định] [Hủy liên kết]

[Thêm tài khoản]
```

- Bỏ: dòng "Key Tingee · Client ID", "Đổi key Tingee", form nhập key, hướng dẫn portal, cả khối "Cấu hình trên Tingee".
- Trạng thái trống: một câu giải thích và nút "Liên kết tài khoản ngân hàng".
- Trạng thái `conflict` và "chưa có số điện thoại": thông báo thay cho nút.

### 5.11 Tingee giả và kiểm thử

- Tingee giả (cổng 4010) thêm `merchant/create`, `merchant/get-paging`, `create-bank-link-session`, một trang liên kết giả phát sự kiện giống SDK, và gửi webhook bank-link; mọi API kiểm tra `merchantId` thuộc Master.
- Cập nhật kiểm thử ở các khu vực: `tingee/`, `organizer/payout-account`, `payment/ipn*`, `ordering/payment-link*`, `event/`, e2e `payout-account` và `paid-order`. Xóa kiểm thử của luồng key và Token theo BTC.

### 5.12 Tài liệu

- Viết sprint change proposal mới trong `_bmad-output/planning-artifacts/` ghi nhận việc quay lại Master Merchant, và cập nhật AD-5, AD-7, AD-9, AD-32 cùng FR-5/FR-6.

## 6. Phải thử trên UAT trước khi viết code phụ thuộc

Tài liệu Tingee không nói rõ các điểm sau. Người làm thử bằng key Master UAT và ghi kết quả vào tài liệu này:

1. `create-link` với key Master + `merchantId` có chạy khi cổng thanh toán chỉ cấu hình ở Master không, và có cần thêm VA của merchant con vào danh sách cho phép không.
2. IPN thanh toán của merchant con có về webhook của Master không, ký bằng secret nào.
3. `create-bank-link-session` có bắt buộc `shopId` không.
4. `merchant/get-paging` có trả `code` và `creationTime` đủ để phân biệt merchant vừa tạo với merchant có sẵn không.
5. Tingee có gửi SMS/email cho số điện thoại khi tạo merchant con không.
6. Tài khoản doanh nghiệp VPBank/Vietcombank qua SDK có vướng lỗi 1133 không.
7. Mã 1033 dưới Master tính theo merchant con hay theo Master.
8. Merchant cũ của một BTC được gắn vào Master có giữ nguyên các tài khoản đã liên kết không.

Nếu điểm 1 hoặc 2 không đạt, dừng lại và báo: thiết kế phải đổi.

## 7. Để người làm tự quyết

- Tên cột, tên route con, cấu trúc module.
- Cách suy ra `code` 20 ký tự từ id BTC.
- Cách lưu cờ tạm ngừng toàn nền tảng.
- Thứ tự chia nhỏ công việc. Gợi ý: (a) tài khoản theo sự kiện, (b) merchant con và key Master, (c) Bank Link, (d) IPN chung, (e) dọn luồng key và Token cũ.
