# Tham chiếu API Tingee cho Master Merchant và Bank Link

Đọc trực tiếp từ developers.tingee.vn ngày 2026-12-02 (tài liệu bản 1.2.4). Chỉ ghi những điểm code của Tickee phụ thuộc vào. Chưa điểm nào được thử trên UAT bằng key Master; các điểm cần thử nằm ở cuối.

## Nguồn

| Nội dung | Trang |
|---|---|
| Master Merchant, luồng tích hợp | `/docs/master-merchant/` |
| Tạo merchant con | `/docs/master-merchant/merchant/create` |
| Danh sách merchant con | `/docs/master-merchant/merchant/get-paging` |
| Tạo phiên liên kết | `/docs/bank-link/create-session` |
| SDK giao diện liên kết ngân hàng | `/docs/bank-link/ui-sdk` |
| Webhook liên kết ngân hàng | `/docs/webhook/webhook-bank-link` |
| Webhook chung, xác thực URL | `/docs/webhook/` |
| Tạo link thanh toán và IPN | `/docs/payment-gateway/create-payment-link` |
| Mã lỗi | `/docs/error-list` |

Mỗi trang có bản Markdown tại `/md/docs/<đường dẫn>.md`.

## Điều chung

- Base URL: `https://uat-open-api.tingee.vn` (UAT), `https://open-api.tingee.vn` (production).
- Header mọi request: `x-client-id`, `x-request-timestamp` (`yyyyMMddHHmmssSSS`, UTC+7), `x-signature` = HMAC-SHA512 của `timestamp + ':' + body` bằng Secret Token.
- API luôn trả HTTP 200; kết quả nằm ở trường `code` (`00` là thành công).
- Master gọi bằng key của Master và thêm `merchantId` của merchant con.

## Tạo merchant con: `POST /v1/merchant/create`

- Bắt buộc: `name` (tối đa 500), `phoneNumber` (10 ký tự, bắt đầu bằng `0`).
- Tùy chọn: `password`, `email`, `website`, `code` (tối đa 20, không trùng), `address` (tối đa 125), `fullAddress` (tối đa 250), `provinceId`, `districtId`, `communeId`, `businessSectorIds`, `referralCode`.
- Trả `data.merchantId`.
- Số điện thoại đã tồn tại trên Tingee: merchant có sẵn được gắn vào Master thay vì tạo mới.
- `email` phải chưa được merchant khác dùng. Tickee không gửi `email`, để một email trùng không làm hỏng việc tạo merchant.
- Không truyền `password` thì Tingee đặt mật khẩu mặc định cho tài khoản merchant. Tickee gửi một mật khẩu ngẫu nhiên, không lưu, để không tồn tại tài khoản merchant với mật khẩu mặc định. Điểm này khác spec (spec ghi "không gửi password").
- Lỗi `1133`: key không phải của Master.

## Danh sách merchant con: `POST /v1/merchant/get-paging`

- Body: `filter` (tìm gần đúng theo mã, tên, email, số điện thoại), `skipCount`, `maxResultCount` (tối đa 2000).
- Trả `data.totalCount` và `data.items`, sắp theo `id` giảm dần.
- Trường của mỗi merchant theo tài liệu: `id`, `name`, `phoneNumber`, `fullAddress`, `creationTime` (ISO 8601), `isMasterMerchant`, `isLockoutEnabled`, `isLockEvent`, và vài trường giới thiệu. **Không có `code`.**
- Hệ quả: không thể chứng minh "merchant vừa do Tickee tạo" bằng `code`. Tickee dùng `creationTime`: merchant được coi là mới khi `creationTime` không sớm hơn thời điểm gọi `merchant/create` quá 120 giây. Nếu Tingee có trả `code` thì `code` khớp vẫn được chấp nhận, `code` khác thì từ chối.

## Tạo phiên liên kết: `POST /v1/create-bank-link-session`

- Body tùy chọn: `type` (`bank-link` mặc định), `shopId`, `allowedBanks`, `disallowedBanks`, `bankName`, `bankAccountType`, `redirectUrl`, `metadata` (tối đa 1000), `isEnableQRScan`, `merchantId` (bắt buộc với key Master).
- `allowedBanks` và `disallowedBanks` nhận **mã ngân hàng** (trường `code` của `GET /v1/get-banks`, ví dụ `BIDV`, `TPB`), không phải mã BIN. Tickee phải tra mã của VietinBank từ `get-banks` theo BIN `970415`.
- Trả `data` là một chuỗi URL, dùng nguyên văn ở frontend.
- Lỗi: `1063` (không còn ngân hàng khả dụng), `1031` (không thấy cửa hàng), `1094` (cửa hàng không thuộc Master), `1095`/`1096` (lỗi `merchantId`).
- `shopId` là tùy chọn theo tài liệu. Sơ đồ luồng Master lại vẽ bước tạo cửa hàng trước khi liên kết, nên cần thử.

## SDK giao diện liên kết ngân hàng

- Script: `https://uat-bank-link.tingee.vn/js/tingee-bank-link.js` (UAT), `https://bank-link.tingee.vn/js/tingee-bank-link.js` (production). Có gói npm `@tingee/sdk-ui` bọc cùng thư viện, chọn môi trường bằng `environment: 'uat' | 'prod'`.
- Tickee dùng thẻ script (cách tích hợp gốc), và suy địa chỉ script từ `TINGEE_BASE_URL`. Lý do không dùng gói npm: Tingee giả ở local phải tự phục vụ một bản script giả lập.
- `window.TingeeBankLink.Setup({ size, theme: { primaryColor }, onSuccess, onFailed, onCancelled, onError, onClose })`, rồi `window.TingeeBankLink.Url.Open(url)`. `Url.Open(url, { containerId })` để nhúng inline.
- `onSuccess`: `{ status: 'success', bankName, merchantAccountNumberId, vaAccountNumber, shopId }`.
- `onFailed`: `{ status: 'failed', errorCode, errorMessage }`. `onCancelled`: `{ status: 'cancelled', errorCode: 'USER_CLOSED' }`. `onError`: lỗi hệ thống của SDK. `onClose`: luôn gọi sau các callback trên.

## Webhook liên kết ngân hàng

- Gửi tới URL webhook cấu hình trên Portal, loại sự kiện `bank-link`. Endpoint phải được bật scope tương ứng.
- Body: `merchantId`, `type` (`bank-link`), `merchantAccountNumberId`, `accountType`, `vaAccountNumber`, `bankName` (mã ngân hàng), `bankBin`, `shopId`, `status` (`success`), `metadata`.
- Header: `x-request-id`, `x-request-timestamp`, và tùy kiểu chứng thực chọn trên Portal: `x-signature` (HMAC-SHA512 của `timestamp + ':' + body`), hoặc API key tùy chỉnh, hoặc `x-client-id` kèm `x-signature`.
- Tickee yêu cầu cấu hình kiểu **API Credentials** bằng chính key Master, để chữ ký tính bằng Secret Token của Master.
- Phản hồi: HTTP 200 với `{ "code": "00", "message": "Success" }`. Tingee gửi lại tối đa 5 lần (sau 1, 2, 3, 4, 5 phút) khi lỗi hoặc quá thời gian.

## Xác thực URL webhook

- Khi lưu hoặc đổi URL, Tingee gửi `webhook-type: url-validation` với body `{ event: 'url-validation', plainToken, timestamp, clientId }`.
- Trả `{ plainToken, encryptedToken }`, `encryptedToken` = HMAC-SHA256(secretToken, plainToken) dạng hex.
- `secretToken` ở đây là của credentials có quyền **"Xác thực webhook"**; mỗi tài khoản chỉ có một credentials mang quyền này, và tài liệu ghi nó không nhất thiết là secret dùng ký `x-signature`.
- Tickee dùng một bộ key Master cho mọi việc, nên bộ key đó phải được bật quyền "Xác thực webhook" (cùng các quyền Bank và cổng thanh toán).

## Tạo link thanh toán: `POST /v1/payment-gateway/create-link`

- Body: `requestId` (UUID), `orderId` (tối đa 100, chữ, số, `-`, `_`), `amount` (2.000 đến 10.000.000.000), `merchantId` (bắt buộc với key Master), `expireInMinute` (5 đến 30, mặc định 30), `description` (tối đa 200), `vaAccountNumber`, `returnUrl` (tối đa 500), `orderInfo`, `customerEmail`.
- Trả `data` là URL trang thanh toán.
- IPN gửi về "Đường dẫn IPN" cấu hình trên Portal: `requestId`, `orderId`, `amount`, `paidAmount`, `status` (`success`, `expired`, `canceled`), `statusCode`, `billId`, `paymentMethod`, `providerTransactionCode`, `paidAt`, `merchantId`.

## Mã lỗi Tickee xử lý riêng

| Mã | Nghĩa theo tài liệu | Tickee coi là |
|---|---|---|
| `402` | Không đủ số dư tài khoản dịch vụ | Sự cố nền tảng (Master hết Token) |
| `2008` | Chưa cấu hình cổng thanh toán | Sự cố nền tảng |
| `2023` | Tài khoản không nằm trong danh sách cấu hình của Payment Gateway | Tài khoản đó không nhận được tiền |
| `1007` | Tài khoản đã bị khóa | Merchant của BTC bị khóa |
| `1033` | Gói dịch vụ đã hết hạn | Merchant của BTC bị tạm ngừng |
| `1094`, `1095`, `1096` | Cửa hàng hoặc merchant không thuộc Master | Lỗi cấu hình, không hiện cho BTC |
| `92`, `97`, `1133` | Sai client id, sai chữ ký, không có quyền | Sự cố key Master |

## Điểm tài liệu chưa trả lời, phải thử trên UAT

1. Mã `2023` cho thấy cổng thanh toán có một "danh sách tài khoản cho phép", và tài liệu chỉ nói cấu hình trên Portal. Một VA vừa liên kết qua Bank Link của merchant con có tự vào danh sách đó không? Nếu không, BTC không thể tự phục vụ và thiết kế phải bàn lại.
2. IPN của đơn tạo bằng key Master có về "Đường dẫn IPN" của Master không, hay về của merchant con.
3. `create-bank-link-session` với key Master có chạy khi không có `shopId` không.
4. `merchant/get-paging` thực tế có trả `code` không.
5. Tingee có gửi SMS hoặc email tới số điện thoại khi tạo merchant con không.
6. Mã `1033` và `402` dưới Master tính theo merchant con hay theo Master.
7. Mã ngân hàng của VietinBank trong `get-banks`.

## Kết quả thử UAT bằng key Master (04/12/2026, chỉ các lệnh đọc)

Chạy bằng `tingee:probe` (`merchants`, `accounts`). Chưa chạy lệnh nào ghi lên UAT.

- **Câu 4, đã rõ:** `merchant/get-paging` không trả `code`. Mỗi dòng có `id`, `name`, `phoneNumber`, `fullAddress`, `creationTime`, `isMasterMerchant`, `isLockoutEnabled`, `isLockEvent`, và thêm các trường tài liệu không nêu: `referralCode`, `userReferralLevel`, `userReferralAncestorIds`, `baasType`, `assignedUserId`, `assignedUserName`. Cách nhận merchant mới bằng `creationTime` (đính chính 02/12) là đúng hướng.
- **`get-va-paging` với key Master + `merchantId` chạy được**, trả `data.totalCount` và `data.items`. Mỗi dòng: `bankName`, `bankBin`, `accountType`, `accountName`, `accountNumber`, `vaAccountNumber`, `status`, `shopId`, `creationTime`, `transactionType`. **Không có `merchantAccountNumberId`** (Tingee giả đang trả trường này): `payout_accounts.tingee_account_number_id` chỉ có được từ webhook bank-link hoặc `onSuccess` của SDK; code đọc danh sách đã coi trường này là tùy chọn.
- **`vaAccountNumber` không chỉ gồm chữ số** (thấy một VA có chữ cái). Không được kiểm VA bằng mẫu toàn số; contracts hiện chỉ giới hạn độ dài 1–64.
- **`bankName` trong danh sách là tên ngắn** (`ACB`, `BIDV`), và mọi tài khoản của một merchant có thể chung một `shopId`.
- Master trên UAT đang có 2 merchant con, đều tạo trước tháng 12: một merchant chưa liên kết tài khoản nào, một merchant có 2 tài khoản `active` (ACB, BIDV). Chưa merchant nào do Tickee tạo qua `merchant/create`.

Còn chưa thử: câu 1 (mã `2023`), 2 (IPN về đâu), 3 (`shopId` khi tạo phiên liên kết), 5 (SMS/email khi tạo merchant), 6 (`1033`/`402` tính theo ai), 7 (mã VietinBank trong `get-banks`).

### Tạo link bằng key Master (04/12/2026)

`create-link` với key Master, `merchantId` 8858, `vaAccountNumber` của tài khoản ACB (liên kết 18/11), `amount` 10000, `expireInMinute` 5, `returnUrl` `http://localhost:3000/...` → `code: "00"`, `data` là URL `https://uat-payment-gateway.tingee.vn/checkout?token=…&s=…`. Vậy:

- Key Master + `merchantId` tạo được link cho VA của merchant con; `returnUrl` localhost không bị chặn trên UAT.
- **Câu 1 mới trả lời được một nửa.** VA này do Mason liên kết từ trước, ngoài Tickee (không qua Bank Link của Tickee); không rõ đã được thêm tay vào danh sách cho phép của cổng thanh toán chưa. Chưa chứng minh được rằng một VA VỪA liên kết qua Bank Link dưới Master tự dùng được. Cần thử: tạo merchant con mới → liên kết một tài khoản qua Bank Link → `create-link` ngay cho VA đó.
- Link không được thanh toán; đơn `probe-…` tự hết hạn sau 5 phút.

### Đăng ký và Bank Link thật trên UAT (04/12/2026, Mason thao tác trên giao diện)

- **`merchant/create` chạy được:** đăng ký qua `/dang-ky` tạo merchant con `10152` dưới Master (thấy trên portal và `merchant/get-paging`).
- **Bank Link chạy được không cần `shopId` (câu 3):** `TINGEE_BANK_LINK_REQUIRES_SHOP` không bật, phiên vẫn tạo được và liên kết xong; nhà cung cấp tự tạo một cửa hàng (`shopId`) cho MỖI lần liên kết.
- **VA do Bank Link tạo có dạng `VQR` + số** (không phải số tài khoản), `bankName` là mã ngắn (`MBB`).
- **Liên kết cùng một tài khoản ngân hàng hai lần tạo hai VA khác nhau**, cả hai `active`.
- **Lỗi đã gặp:** cửa sổ liên kết báo "Liên kết thành công" nhưng Tickee hiện "Liên kết chưa xong." và không lưu tài khoản. SDK (`tingee-bank-link.js`) chỉ gọi `onSuccess` khi trang trong iframe gửi `TINGEE_BANK_LINK_RESULT`; nút X của SDK luôn gọi `onCancelled` (`USER_CLOSED`), kể cả khi đang ở màn hình thành công. Chưa xác định được lần này SDK đã báo gì (không có log trình duyệt). Webhook bank-link không tới được máy dev nên không có nguồn thứ hai.
- **Cách sửa (không phụ thuộc nguyên nhân):** `POST …/payout-account/sync` nhận body không có `vaAccountNumber`: api đọc `get-va-paging` của merchant của BTC và kích hoạt các tài khoản `active` có `creationTime` trong 60 phút gần đây mà BTC chưa từng có (kể cả đã hủy). Web gọi dạng này mỗi khi cửa sổ đóng mà không có số VA, hoặc khi số VA của SDK không khớp.
- Chưa thử: tạo link thanh toán cho VA vừa liên kết qua Bank Link (câu 1), IPN (câu 2).
- **Đã kiểm trên UAT sau khi sửa (`ddc30f1`):** BTC "Tickee test" (merchant `10152`) nhận đủ ba VA đã liên kết, VA liên kết sớm nhất là mặc định. Còn tồn tại về hiển thị: ba dòng trông giống hệt nhau (cùng ngân hàng, cùng 4 số cuối, cùng chủ tài khoản) vì mỗi lần liên kết cùng một tài khoản ngân hàng nhà cung cấp cấp một VA mới; và tên ngân hàng hiện mã ngắn `MBB`.

### IPN thật của Master trên UAT (04/12/2026, quan sát qua ngrok; chỉ ghi tên trường, không ghi giá trị)

Mua một vé có phí của BTC "Tickee test" (merchant `10152`), trả tiền trên trang thanh toán UAT. Đơn `paid`, một `payment_events`, một Vé. Portal của Master khai MỘT URL `…/v1/payments/tingee/ipn`.

- **Câu 1, đã rõ:** VA vừa liên kết qua Bank Link của merchant con dùng được ngay cho `create-link` bằng key Master. Không có mã `2023`, không cần thêm tay vào danh sách nào.
- **Câu 2, đã rõ:** IPN của đơn tạo bằng key Master gửi về "Đường dẫn IPN" của **Master**, ký bằng secret Master (api xác minh được bằng `verifyWebhook`), body có `merchantId` kiểu số.
- **Header của mọi request:** `webhook-type`, `x-client-id`, `x-request-id`, `x-request-timestamp`, `x-signature`.
- **Ba loại request tới cùng URL:**
  - `webhook-type: url-validation` lúc lưu URL; body `clientId`, `event`, `plainToken`, `timestamp`. Api trả lời và portal lưu được.
  - `webhook-type: payment-link` (IPN thanh toán); body: `requestId`, `orderId`, `amount`, `paidAmount`, `status`, `statusCode`, `billId`, `paymentMethod`, `providerTransactionCode`, `paidAt`, `merchantId`, và thêm các trường tài liệu không nêu: `clientId`, `paymentLinkId`, `description`, `orderInfo`, `customerEmail`, `creationTime`, `lastModificationTime`, `eventTime`, `expiredAt`.
  - `webhook-type: balance-change` cho cùng khoản tiền, gửi cùng lúc; body: `accountNumber`, `vaAccountNumber`, `amount`, `content`, `transactionCode`, `transactionDate`, `bank`, `bankBin`, `type`, `clientId`, `additionalData`; KHÔNG có `merchantId` hay `orderId`. Api ACK và bỏ qua (đúng thiết kế).
- Chưa quan sát: webhook `bank-link` thật (chưa liên kết tài khoản nào sau khi khai URL), IPN `expired`/`canceled`, và việc gửi lại khi api trả lỗi.
