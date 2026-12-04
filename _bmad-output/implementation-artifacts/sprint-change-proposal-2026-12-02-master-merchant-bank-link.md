---
title: 'Sprint Change Proposal: Tickee làm Master Merchant, liên kết ngân hàng ngay trong Tickee'
date: '2026-12-02'
author: 'Mason (duyệt) · Developer agent (soạn)'
status: 'draft'
scope: 'major'
trigger_story: '2.6'
supersedes: 'sprint-change-proposal-2026-11-03.md (phần mô hình BYO key)'
---
# Sprint Change Proposal: Tickee làm Master Merchant, liên kết ngân hàng ngay trong Tickee

## 1. Tóm tắt vấn đề

**Thay đổi:** bỏ mô hình mỗi BTC tự nhập Client ID và Secret Token Tingee (chốt 03/11/2026). Mô hình mới:

- Tickee là **Master Merchant** trên Tingee. Mỗi BTC là một **merchant con** của Tickee.
- Mọi lời gọi Tingee ký bằng **một bộ key của Tickee**, kèm `merchantId` của BTC.
- Owner liên kết tài khoản ngân hàng **ngay trong Tickee** bằng Tingee Bank Link SDK. Owner không vào portal Tingee, không lấy API key.
- BTC liên kết được nhiều tài khoản và **chọn tài khoản nhận tiền cho từng Sự kiện**.
- Token tính cho Master Merchant, tức Tickee trả.

**Phân loại:** đổi chiến lược tích hợp, theo yêu cầu sản phẩm của Mason (02/12/2026).

**Bối cảnh:**

- Story 2.6 và 2.13 đã xong theo mô hình BYO key. Màn "Tài khoản nhận tiền" hiện bắt Owner dán key và làm ba bước trên portal Tingee. Đây là rào cản lớn nhất khi BTC mới vào.
- Chưa có môi trường thật (Story 9.1 còn backlog), nên chưa có dữ liệu BTC thật phải chuyển đổi.
- Proposal 03/11 bỏ Master Merchant vì ba lý do. Bank Link SDK gỡ được lý do thứ nhất (Tickee phải tự làm form và OTP từng ngân hàng). Lý do thứ hai (BTC cấu hình cổng thanh toán trên portal) chưa có lời giải, nằm ở câu hỏi T2 dưới đây.

**Bằng chứng (developers.tingee.vn, đọc 02/12/2026):**

- Master Merchant gọi API bằng `x-client-id` của mình và thêm `merchantId`. Không đăng ký tự động: "Vui lòng liên hệ đội ngũ Tingee."
- `POST /v1/merchant/create`: bắt buộc `name`, `phoneNumber` (10 ký tự, bắt đầu bằng `0`); tùy chọn `email`, `code` (≤ 20, không trùng), `password`. Trả `data.merchantId`. **SĐT đã tồn tại thì Tingee gắn merchant có sẵn vào Master thay vì tạo mới.** Không có bước OTP. Không có API sửa merchant; `DELETE /v1/merchant/delete` là xóa vĩnh viễn.
- `POST /v1/create-bank-link-session`: nhận `merchantId`, `allowedBanks`, `disallowedBanks`, `bankAccountType`, `redirectUrl`, `metadata` (≤ 1000). Trả URL để SDK mở. Key cần quyền `Bank`.
- SDK web: `https://bank-link.tingee.vn/js/tingee-bank-link.js` (UAT: `uat-bank-link.tingee.vn`), mở popup hoặc nhúng inline. Tùy biến được `theme.primaryColor` và `size`. Callback `onSuccess` trả `merchantAccountNumberId`, `vaAccountNumber`, `bankName`.
- Webhook `bank-link`: `merchantId`, `merchantAccountNumberId`, `accountType`, `vaAccountNumber`, `bankName`, `bankBin`, `status`, `metadata`. "Với mô hình Master Merchant, webhook được gửi tới endpoint của Master Merchant."
- `create-link`: `merchantId` "bắt buộc nếu kết nối bằng tài khoản Master Merchant"; `vaAccountNumber` để chỉ định tài khoản nhận. IPN của cổng thanh toán có `merchantId`, `orderId`, `paidAmount`, `providerTransactionCode`.
- `get-va-paging`, `delete-va`, `confirm-delete-va` đều nhận `merchantId`. Xóa VA ở ACB, OCB, PGBank, VietinBank, Sacombank, VIB cần OTP ngân hàng.
- "Các tài khoản cho phép thanh toán" và URL IPN của cổng thanh toán: tài liệu chỉ mô tả cấu hình trên portal, không có API.

**Quyết định đã chốt với Mason (02/12/2026):**

| #  | Câu hỏi                                             | Quyết định                                                                                                              |
| -- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| D1 | Chờ Tingee trả lời rồi mới soạn?                | Soạn ngay. Story đầu tiên của epic mới kiểm chứng trên UAT; chưa xóa code BYO key cho tới khi story đó xong  |
| D2 | Xác minh SĐT của BTC trước khi tạo merchant con | **Không xác minh.** Rủi ro ghi ở R-13.                                                                          |
| D3 | Ẩn thương hiệu Tingee                             | **Giữ nguyên chữ Tingee.** Chỉ sửa câu chữ ở nơi cơ chế đổi (không còn "key Tingee", "portal Tingee") |
| D4 | Cách duyệt                                          | Batch                                                                                                                      |

**Quyết định còn mở, cần Mason chốt khi duyệt:**

| #  | Câu hỏi                                                              | Giả định trong proposal này                                                                                                                                  |
| -- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D5 | Tickee trả Token cho mọi giao dịch thì thu lại từ BTC thế nào? | `[ASSUMPTION]` MVP Tickee chịu, chưa thu BTC. Thay Q3 của proposal 03/11                                                                                    |
| D6 | Tạo merchant con lúc nào?                                           | `[ASSUMPTION]` Khi Owner bấm "Thêm tài khoản" lần đầu, không phải lúc đăng ký tài khoản. Merchant gắn với BTC, không gắn với người dùng |
| D7 | "Hủy liên kết" có xóa VA bên Tingee không?                      | `[ASSUMPTION]` Không. Vẫn gỡ mềm trong Tickee như hiện nay; `delete-va` kèm OTP để sau MVP                                                          |

**Câu hỏi chờ Tingee (Story 10.1 kiểm chứng):**

| #  | Câu hỏi                                                                                                                              | Nếu câu trả lời xấu                                                                        |
| -- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| T1 | Token của giao dịch merchant con có tính cho Master không? Master hết Token thì mọi merchant con bị ngắt?                    | Mô hình phí phải bàn lại                                                                  |
| T2 | "Tài khoản cho phép thanh toán" của merchant con cấu hình thế nào: tự động khi liên kết, qua API, hay chỉ trên portal? | **Chặn.** Chỉ trên portal thì không còn tự phục vụ                               |
| T3 | IPN cổng thanh toán của merchant con có về endpoint của Master, ký bằng secret của Master không?                             | **Chặn.** Phải thiết kế lại định tuyến IPN                                        |
| T4 | Tạo merchant: Tingee có gửi SMS/email cho SĐT đó không? Gắn merchant có sẵn có cần chủ merchant đồng ý không?         | Buộc phải làm D2                                                                             |
| T5 | Giao diện Bank Link có bỏ được logo Tingee không?                                                                               | Không chặn (D3)                                                                               |
| T6 | Tickee có trách nhiệm KYC gì với merchant con?                                                                                    | Sửa FR-6, thêm việc pháp chế                                                               |
| T7 | Hạn mức 20 request/10 giây tính theo key Master cho mọi merchant con hay theo từng `merchantId`?                               | **Chặn NFR-3.** Tính theo key Master thì cả nền tảng chỉ tạo được 2 link/giây |
| T8 | Bank Link có cần `shopId` không? Merchant con mới tạo có shop mặc định không?                                              | Thêm bước tạo shop                                                                          |

## 2. Phân tích tác động (kết quả checklist)

| Mục                            | Trạng thái | Ghi chú                                                                                           |
| ------------------------------- | ------------ | -------------------------------------------------------------------------------------------------- |
| 1.1 Story kích hoạt           | [x]          | Story 2.6 (kéo theo 2.13)                                                                         |
| 1.2 Loại vấn đề             | [x]          | Đổi chiến lược tích hợp                                                                     |
| 1.3 Bằng chứng                | [x]          | Tài liệu Tingee ở §1                                                                           |
| 2.1 Epic hiện tại             | [x]          | Epic 2, 3, 4 đã done; không mở lại, thay bằng story mới                                     |
| 2.2 Thay đổi cấp epic        | [!]          | Thêm Epic 10                                                                                      |
| 2.3 Epic còn lại              | [!]          | 7.6 (xóa dữ liệu: thêm SĐT merchant), 9.1 (secret, biến môi trường, webhook)              |
| 2.4 Epic lỗi thời / epic mới | [!]          | Story 2.13-b và 4.5 hết hiệu lực; Epic 10 mới                                                 |
| 2.5 Thứ tự epic               | [!]          | Epic 10 trước Epic 9                                                                             |
| 3.1 PRD                         | [!]          | §4.3                                                                                              |
| 3.2 Architecture                | [!]          | §4.4                                                                                              |
| 3.3 UX                          | [!]          | §4.5                                                                                              |
| 3.4 Artifact khác              | [!]          | `.env.example`, config Zod, Tingee fake, test hợp đồng, sprint-status                         |
| 4.1 Sửa trực tiếp            | Viable       | Effort cao, rủi ro trung bình (phụ thuộc T2, T3, T7)                                           |
| 4.2 Rollback                    | Not viable   | Commit `178bd2c` (Master Merchant cũ) dùng `create-va` kèm form OTP, khác luồng Bank Link |
| 4.3 Xem lại MVP                | Viable       | Không giảm phạm vi; thêm chọn tài khoản theo Sự kiện                                      |
| 4.4 Chọn hướng               | [x]          | Sửa trực tiếp: thêm Epic 10, có cổng go/no-go sau Story 10.1                                 |

### Epic

- **Epic 2:** Story 2.6 và 2.13-b bị thay bởi 10.3, 10.4. Story 2.13-a (xác nhận lại khi đổi mặc định, hủy liên kết) giữ nguyên. Story 2.1 thêm SĐT bắt buộc. Story 2.10 không đổi (`publishReadiness` vẫn đọc "đã liên kết").
- **Epic 3:** 3.4 (tạo link) và 3.5, 3.6 (IPN) đổi cách ký và định tuyến; bảng xử lý IPN của AD-7 giữ nguyên.
- **Epic 4:** 4.1 (Đối soát bù) đổi credential. 4.2 đổi tập lý do ngắt. 4.5 (Token của BTC) bỏ.
- **Epic 7:** 7.6 thêm SĐT đã gửi Tingee vào phạm vi dữ liệu cá nhân.
- **Epic 9:** 9.1 thêm secret key Master, đăng ký webhook trên portal Master; bỏ `TINGEE_CREDENTIAL_KEYS`.
- **Epic 10 (mới):** §4.2.

### Kỹ thuật

- **Bỏ:** bảng `tingee_credentials`, mã hóa secret theo BTC, `organizations.tingee_ipn_key`, route `/ipn/:ipnKey`, luồng đổi key ba bước, checklist portal, logic secret cũ của AD-7, trang Token của BTC.
- **Thêm:** `organizations.tingee_merchant_id` (unique), `payout_accounts.tingee_account_id`, `events.payout_account_id`, endpoint webhook chung, API tạo phiên Bank Link, SDK trên web, giám sát Token cấp nền tảng.
- **Điểm tập trung rủi ro mới:** một secret thao tác được trên mọi merchant con; Master hết Token hoặc bị khóa thì mọi BTC ngừng bán.

## 3. Hướng đi đề xuất

**Sửa trực tiếp bằng Epic 10, có cổng go/no-go.**

1. Story 10.1 thử tám câu T1–T8 trên UAT bằng key Master. T2, T3, T7 xấu thì dừng, quay lại Correct Course.
2. 10.1 đạt thì cập nhật PRD, Architecture, UX theo §4, rồi làm 10.2 → 10.7.
3. Story 10.8 xóa code BYO key sau khi luồng mới chạy đủ e2e.

**Lý do:**

- Bỏ được bước khó nhất của BTC (đăng ký Tingee, lấy key, cấu hình portal), đúng mục tiêu SM-5 (liên kết xong đến mở bán < 15 phút).
- Chưa có dữ liệu thật, nên chi phí chuyển đổi thấp nhất là lúc này.
- Phần lõi không đổi: máy trạng thái Đơn, bảng xử lý IPN, `orders.payout_account_id`, "Tickee không giữ tiền".

**Đánh đổi:**

- Tickee gánh phí Token và phải có mô hình thu lại (D5).
- Mất cách ly theo BTC ở tầng credential: sự cố key hoặc Token là sự cố toàn nền tảng.
- Phụ thuộc Tingee cấp quyền Master Merchant (hợp đồng, thời gian chờ).

**Effort:** cao (8 story, đụng 4 mô-đun `tingee`, `organizer`, `ordering`, `payment` và web). **Rủi ro:** trung bình, dồn vào T2, T3, T7.

## 4. Đề xuất chỉnh sửa chi tiết

### 4.1 Sprint status

- Thêm `epic-10: backlog` và 8 story `backlog`, đặt trước `epic-9`.
- Đóng action item epic 2 "key merchant có gọi được Chi hộ/rút tiền không": đổi thành câu hỏi cho key Master.
- Action item epic 4 "API đọc Token bằng key merchant": đổi thành "bằng key Master", gộp vào Story 10.1.

### 4.2 Epic 10: Tickee làm Master Merchant *(bắt buộc trước Closed Beta, trước Epic 9)*

| Story                                             | Nội dung                                                                                                                                           | Thay cho           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 10.1 Kiểm chứng Master Merchant trên UAT       | Thử T1–T8 bằng key Master UAT; ghi hợp đồng API thật vào Architecture; kết luận go/no-go                                                  | Action item epic 4 |
| 10.2 Adapter Tingee ký bằng key Master          | Mọi lời gọi ký bằng key trong secret store, kèm `merchantId`. Tingee fake có Master, merchant con, phiên Bank Link, webhook `bank-link` | AD-9               |
| 10.3 Tạo merchant con cho BTC                    | SĐT bắt buộc khi tạo BTC. Tạo merchant khi Owner bấm "Thêm tài khoản" lần đầu, `code` = mã BTC; lưu `tingee_merchant_id`          | —                 |
| 10.4 Liên kết tài khoản bằng Bank Link       | Tạo phiên, mở SDK, nhận webhook, đồng bộ `get-va-paging`; nhiều tài khoản, mặc định, hủy liên kết                                 | 2.6, 2.13-b        |
| 10.5 Link thanh toán và IPN theo Master         | `create-link` kèm `merchantId`; một endpoint IPN chung; Đối soát bù; lý do ngắt dịch vụ mới                                          | 3.4, 3.5, 4.1, 4.2 |
| 10.6 Chọn tài khoản nhận tiền theo Sự kiện | Ô chọn trong cài đặt Sự kiện khi BTC có ≥ 2 tài khoản; để trống là dùng mặc định                                                 | —                 |
| 10.7 Token cấp nền tảng                        | Bỏ trang Token của BTC; cảnh báo vận hành khi Token của Master thấp hoặc Master bị ngắt                                                  | 4.5                |
| 10.8 Gỡ BYO key                                  | Xóa `tingee_credentials`, `TINGEE_CREDENTIAL_KEYS`, `tingee_ipn_key`, route `/ipn/:ipnKey`, code đổi key                                 | 2.13-b             |

AC chính của từng story:

**10.3**

- Tạo BTC thiếu SĐT → lỗi tại chỗ. BTC cũ chưa có SĐT → trang Tài khoản nhận tiền hỏi SĐT trước khi liên kết.
- `merchant/create` gọi ngoài transaction (AD-5); gọi lặp cho cùng BTC không tạo merchant thứ hai.
- Tingee trả `merchantId` đã thuộc BTC khác trên Tickee → từ chối `MERCHANT_PHONE_IN_USE`, không lưu. Hai BTC không bao giờ dùng chung merchant.
- Sau khi có merchant, đổi SĐT liên hệ của BTC không đổi SĐT bên Tingee; trang ghi rõ điều này.

**10.4**

- Owner bấm "Thêm tài khoản" → server tạo phiên (`metadata` = mã BTC và nonce một lần) → web mở SDK. Secret không bao giờ xuống trình duyệt.
- Webhook `bank-link` hợp lệ, hoặc `onSuccess` gọi API đồng bộ → server đọc `get-va-paging` theo `merchantId` rồi lưu tài khoản (ngân hàng, 4 số cuối, tên chủ tài khoản, `tingee_account_id`). Hai đường cùng về một kết quả, idempotent theo `tingee_account_id`.
- Tài khoản đầu tiên thành mặc định. Vẫn chặn VietinBank (`disallowedBanks`) cho tới khi Tingee trả lời.
- Người dùng đóng popup, ngân hàng từ chối, hết phiên → trang giữ nguyên, có "Thử lại".
- Không còn form key, "Đổi key Tingee", URL IPN và ba bước portal.
- Hủy liên kết: gỡ mềm như cũ (D7). Tài khoản đã gỡ mà còn bên Tingee thì "Thêm tài khoản" cho chọn lại, không phải liên kết lại với ngân hàng.

**10.5**

- `create-link` ký bằng key Master, `merchantId` của BTC, `vaAccountNumber` của tài khoản áp dụng cho Sự kiện.
- IPN về `POST /v1/payments/tingee/ipn`, kiểm chữ ký bằng secret Master (chấp nhận secret hiện hành và secret liền trước khi xoay key). BTC xác định bằng `merchantId` trong body; `merchantId` lạ → từ chối và ghi lại. Bảng bảy bước của AD-7 giữ nguyên.
- Lỗi cấp nền tảng (sai key, thiếu quyền, hết Token của Master) không gắn cờ ngắt cho từng BTC: cảnh báo vận hành mức cao nhất và hiện banner chung. Lỗi cấp BTC (merchant con bị khóa, tài khoản không được phép) vẫn "Tạm ngừng bán" theo AD-32.

**10.6**

- Cài đặt Sự kiện có ô "Tài khoản nhận tiền" khi BTC có ≥ 2 tài khoản; mặc định là "Theo tài khoản mặc định của BTC".
- Đổi tài khoản của Sự kiện đang mở bán: áp cho Đơn tạo link sau đó; Đơn đã có link giữ tài khoản cũ (AD-35). Thao tác cần xác nhận lại và gửi email cảnh báo như đổi mặc định (2.13-a).
- Hủy liên kết tài khoản đang gán cho Sự kiện: `Dialog` liệt kê các Sự kiện bị ảnh hưởng; các Sự kiện đó chuyển về tài khoản mặc định.
- `recipient-trust-block` hiện đúng tài khoản của Đơn (đã đọc từ `orders.payout_account_id`).

### 4.3 PRD (`prd.md`)

| Chỗ                                | Cũ                                                                                            | Mới                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UJ-2 bước 2 (dòng 72)            | "BTC nhập Client ID và Secret Token Tingee của mình, chọn tài khoản…"                  | "Anh bấm 'Thêm tài khoản', chọn ngân hàng và xác nhận với ngân hàng ngay trong Tickee."                                                                                                                                                                                                                                                                                                |
| Thuật ngữ BTC (97)                | "tối đa một bộ credential Tingee hiện hành"                                              | "một merchant con trên Tingee do Tickee tạo"                                                                                                                                                                                                                                                                                                                                                     |
| Thuật ngữ Credential Tingee (102) | Client ID và Secret Token của BTC                                                            | Bỏ. Thêm **Merchant con**: tài khoản merchant Tingee của BTC, nằm dưới Master Merchant của Tickee                                                                                                                                                                                                                                                                                    |
| Thuật ngữ Token (115–116)        | Tingee trừ Token trên tài khoản của BTC                                                   | Tingee trừ Token của Tickee (Master Merchant) cho mỗi IPN                                                                                                                                                                                                                                                                                                                                        |
| FR-1 thao tác nhạy cảm (156)     | có "đổi key Tingee"                                                                         | bỏ "đổi key Tingee"; thêm "đổi tài khoản nhận tiền của Sự kiện"                                                                                                                                                                                                                                                                                                                        |
| FR-2 tạo BTC                       | SĐT tùy chọn                                                                                | SĐT bắt buộc; dùng để tạo merchant con, không đổi được bên Tingee sau đó                                                                                                                                                                                                                                                                                                            |
| FR-4 bảng quyền (190)             | "Xem số dư Token, mua Token"                                                                 | Bỏ dòng                                                                                                                                                                                                                                                                                                                                                                                           |
| FR-5 (210–223)                     | Kết nối bằng Client ID và Secret Token; URL IPN; đổi key; hướng dẫn đăng ký Tingee | Viết lại theo AC 10.3, 10.4, 10.6. Giữ: nhiều tài khoản, mặc định, hủy liên kết gỡ mềm, chưa liên kết thì không bán Vé có phí                                                                                                                                                                                                                                                |
| FR-6 (225–226)                     | KYC do BTC làm trực tiếp với Tingee                                                        | `[ASSUMPTION, chờ T6]` Tickee tạo merchant con bằng tên và SĐT; nghĩa vụ KYC theo hợp đồng Master Merchant                                                                                                                                                                                                                                                                             |
| FR-15 (328)                         | "vượt hạn mức Token, hoặc key Tingee của BTC không còn dùng được"                  | Tách: sự cố cấp BTC → Tạm ngừng bán; sự cố cấp nền tảng → cảnh báo vận hành, banner chung                                                                                                                                                                                                                                                                                         |
| FR-16 (340)                         | "tiền vào tài khoản nhận tiền mặc định của BTC"                                      | "tiền vào tài khoản nhận tiền của Sự kiện, không chọn thì là tài khoản mặc định của BTC"                                                                                                                                                                                                                                                                                         |
| FR-19 (365)                         | "kiểm bằng Secret Token của BTC sở hữu URL IPN"                                           | "kiểm bằng secret của Tickee; BTC xác định theo `merchantId` trong IPN"                                                                                                                                                                                                                                                                                                                     |
| FR-34 (490–497)                    | Owner xem Token, đặt ngưỡng, mua thêm                                                     | BTC không còn Token. FR-34 thành yêu cầu vận hành: Tickee theo dõi Token của Master và được cảnh báo trước khi hết                                                                                                                                                                                                                                                                |
| NFR-6 (531)                         | "Secret Token Tingee của BTC mã hóa khi lưu"                                               | "Key Master của Tickee nằm trong secret store, không lưu trong DB, không ghi log"                                                                                                                                                                                                                                                                                                              |
| §6 Phụ thuộc (543–546)          | theo key merchant                                                                              | thêm Master Merchant (tạo merchant), Bank Link (phiên, SDK, webhook); Token đọc bằng key Master                                                                                                                                                                                                                                                                                               |
| §7 (554–559)                      | BTC trả trước hoặc được cấp hạn mức                                                  | Tickee trả Token cho Tingee. `[D5]` MVP chưa thu BTC                                                                                                                                                                                                                                                                                                                                            |
| R-3 (575)                           | BTC bị ngắt dịch vụ                                                                        | Thêm: Master hết Token hoặc bị ngắt làm mọi BTC ngừng bán. Mức: Cao. Giảm nhẹ: cảnh báo sớm, hạn mức trả sau cho Master                                                                                                                                                                                                                                                           |
| R-9 (581)                           | API Token                                                                                      | Giữ, đổi thành "bằng key Master"                                                                                                                                                                                                                                                                                                                                                               |
| R-11 (583)                          | Lộ Secret Token của BTC                                                                      | Lộ key Master: thao tác được trên mọi merchant con. Giảm nhẹ: secret store, xoay key, hỏi Tingee về key giới hạn quyền                                                                                                                                                                                                                                                                |
| R-12 (584)                          | BTC cấu hình portal sai                                                                      | Bỏ nếu T2 tốt; giữ nếu T2 xấu                                                                                                                                                                                                                                                                                                                                                                 |
| R-13 (mới)                         | —                                                                                             | **SĐT không được xác minh (D2).** Người nhập SĐT của người khác có thể khiến merchant có sẵn của họ bị gắn vào Tickee và thấy tài khoản ngân hàng của họ trong danh sách chọn. Mức: Cao. Rủi ro chấp nhận có chủ đích; xem lại sau T4. Giảm nhẹ chưa đưa vào phạm vi: từ chối khi merchant trả về đã có sẵn tài khoản ngân hàng |
| §11.3 (638)                        | "Tickee không làm Master Merchant…"                                                         | "Tickee là Master Merchant; BTC là merchant con, liên kết ngân hàng trong Tickee (đổi lại ngày 02/12/2026)"                                                                                                                                                                                                                                                                               |
| §9 ngoài phạm vi                 | —                                                                                             | Thêm: xác minh SĐT bằng OTP; xóa VA bên Tingee khi hủy liên kết; ẩn thương hiệu Tingee                                                                                                                                                                                                                                                                                                 |

### 4.4 Architecture (`ARCHITECTURE-SPINE.md`)

| AD           | Thay đổi                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AD-5         | Danh sách lời gọi Tingee đồng bộ thêm: tạo merchant, tạo phiên Bank Link                                                                                                                                                                                        |
| AD-6         | "ký bằng credential của BTC… không gửi `merchantId`" → "ký bằng key Master, gửi `merchantId` của BTC; `vaAccountNumber` = tài khoản của Sự kiện, không có thì tài khoản mặc định"                                                           |
| AD-7         | Endpoint `POST /v1/payments/tingee/ipn`, không còn `ipnKey`. Secret = key Master (hiện hành, rồi liền trước). BTC lấy từ `merchantId`. Bỏ đoạn secret của credential cũ. Khóa unique của `payment_events` và bảng bảy bước giữ nguyên     |
| AD-7 (thêm) | Webhook `bank-link` dùng chung cách kiểm chữ ký; idempotent theo `merchantAccountNumberId`; không tin `metadata` khi chưa đối chiếu `merchantId` với BTC                                                                                               |
| AD-8         | Đối soát bù ký bằng key Master kèm `merchantId`; bỏ nhánh `TINGEE_CREDENTIAL_INVALID` của credential cũ                                                                                                                                                    |
| AD-9         | Adapter nhận `merchantId`, không nhận credential. Env: `TINGEE_BASE_URL`, `TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`, `TINGEE_MASTER_SECRET_TOKEN_PREVIOUS` (tùy chọn). Bỏ `TINGEE_CREDENTIAL_KEYS`. Tingee fake mô phỏng Master         |
| AD-9 (thêm) | Hạn mức gọi Tingee là tài nguyên chung của nền tảng (chờ T7): `create-link` được ưu tiên trước mọi lời gọi khác                                                                                                                                    |
| AD-32        | Lý do cấp BTC còn `tingee_disabled`, `payout_account_not_allowed`. `token`, `credential_invalid`, `gateway_permission_missing` thành sự cố nền tảng: không gắn cờ từng BTC, cảnh báo vận hành. Bỏ đoạn đọc Token bằng credential của BTC |
| AD-34        | Thêm notice cấp nền tảng "Thanh toán đang gián đoạn"                                                                                                                                                                                                             |
| AD-35        | `orders.payout_account_id` chụp tài khoản của Sự kiện lúc tạo link. Bỏ câu về credential cũ. Thêm: `events.payout_account_id` nullable, trỏ tài khoản chưa gỡ của cùng BTC                                                                        |
| AD-36        | Mỗi môi trường một bộ key Master trong secret store; webhook `bank-link` và IPN đăng ký trên portal Master của từng môi trường                                                                                                                          |
| ER           | `organizations`: thêm `tingee_merchant_id` (unique), bỏ `tingee_ipn_key`; `contact_phone` bắt buộc. `payout_accounts`: thêm `tingee_account_id`, bỏ `tingee_credential_id`. `events`: thêm `payout_account_id`. Bỏ `tingee_credentials`       |

Các chỗ ghi "chờ T…" do `bmad-architecture` chốt sau Story 10.1.

### 4.5 UX (`EXPERIENCE.md`)

- **IA (dòng 69, 71):** bỏ trang Token của BTC. Trang Tài khoản nhận tiền: "Liên kết, đặt mặc định, hủy liên kết tài khoản nhận tiền".
- **Trạng thái trang Tài khoản nhận tiền (310–315):** thay "Chưa kết nối Tingee", "Đang kiểm tra key", "Key không còn dùng được" bằng: "Chưa có tài khoản" (một nút "Thêm tài khoản"), "Đang liên kết" (popup Bank Link, màu chủ đạo của Tickee), "Liên kết chưa xong" (đóng popup hoặc ngân hàng từ chối, có "Thử lại"), "Đang chờ xác nhận" (đã xong ở popup, chưa có webhook). Giữ "Chọn tài khoản", "Đã liên kết", "Hủy liên kết".
- **Banner (214–225):** bỏ "Token chạm hạn mức", "Key Tingee không còn dùng được", "Token dưới ngưỡng". Thêm "Thanh toán đang gián đoạn" (cấp nền tảng).
- **Xác nhận lại (341):** bỏ "Đổi key Tingee"; thêm "Đổi tài khoản nhận tiền của Sự kiện".
- **Cài đặt Sự kiện:** thêm ô "Tài khoản nhận tiền" (10.6).
- **Tạo BTC:** SĐT bắt buộc, có dòng giải thích "dùng để mở tài khoản nhận tiền".
- **Flow 2 (479, 491):** bước 2 thành "bấm 'Thêm tài khoản', chọn ngân hàng, xác nhận với ngân hàng"; bỏ nhánh "Token dưới ngưỡng".
- Theo D3, các chỗ khác có chữ Tingee giữ nguyên.

### 4.6 Artifact khác

- `.env.example`, schema Zod của `config`, README: biến môi trường mới.
- Tingee fake: endpoint Master, trang Bank Link giả, gửi webhook `bank-link`.
- Test hợp đồng UAT: dùng key Master UAT và một merchant con thử.
- Điều khoản sử dụng và chính sách dữ liệu cá nhân: nêu Tingee là bên nhận SĐT và tên BTC (việc pháp chế, ngoài code).

## 5. Bàn giao

**Phạm vi: Major.** Đảo một quyết định nền của PRD và Architecture, thêm một epic.

| Việc                                                          | Người / skill                                             | Kết quả                                  |
| -------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------ |
| Xin quyền Master Merchant và key UAT; gửi T1–T8 cho Tingee | Mason                                                       | Key Master UAT; câu trả lời             |
| Story 10.1                                                     | `bmad-build`                                              | Kết luận go/no-go, hợp đồng API thật |
| Cập nhật PRD theo §4.3                                      | `bmad-prd` (John)                                         | `prd.md`                                 |
| Cập nhật Architecture theo §4.4                             | `bmad-architecture` (Winston)                             | `ARCHITECTURE-SPINE.md`                  |
| Cập nhật UX theo §4.5                                       | `bmad-ux` (Sally)                                         | `EXPERIENCE.md`                          |
| Thêm Epic 10 vào `epics.md`, cập nhật sprint status      | `bmad-create-epics-and-stories`, `bmad-sprint-planning` | `epics.md`, `sprint-status.yaml`       |
| Story 10.2 → 10.8                                             | `bmad-build`                                              | Code                                       |

**Thứ tự:** quyền Master và 10.1 trước. PRD, Architecture, UX chỉ sửa sau khi 10.1 kết luận "go", để không sửa hai lần.

**Tiêu chí thành công:**

1. Owner mới liên kết xong tài khoản nhận tiền mà không rời Tickee và không nhập key nào.
2. Một Đơn có phí của Sự kiện gán tài khoản thứ hai: tiền về đúng tài khoản đó, Vé phát qua IPN chung.
3. Không còn `tingee_credentials`, `TINGEE_CREDENTIAL_KEYS` và route `/ipn/:ipnKey` trong code.
4. Vận hành nhận cảnh báo khi Token của Master xuống dưới ngưỡng.
5. Bộ test cách ly (AD-13) chứng minh IPN của merchant con này không đụng được Đơn của BTC khác.
