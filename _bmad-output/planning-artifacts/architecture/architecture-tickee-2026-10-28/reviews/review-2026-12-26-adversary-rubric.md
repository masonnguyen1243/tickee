# Review 26/12/2026: đối thủ và rubric spine

Đối tượng: `ARCHITECTURE-SPINE.md`, bản cập nhật 26/12/2026 chưa commit. Đối chiếu với `prd-tickee-2026-10-27/prd.md`, Story 7.6 trong `epics.md`, spec và kế hoạch Master Merchant đợt 2, và code hiện tại (chỉ đọc, không chạy test hay app). Số dòng là số dòng của spine tại thời điểm review, trừ khi ghi khác.

## Kết luận

Spine đã chuyển sang mô hình Master Merchant và người mua không phiên, không sót câu cũ nào mà không ghi là nợ hay lịch sử. Còn 1 lỗi high (AD-7 cấm ghép tay giao dịch chưa khớp, trái PRD FR-21) và 10 lỗi medium. Nên sửa trước Task 7, Task 10 và Story 7.6, vì đó là những phần sẽ được xây theo các câu này.

| Mức | Số lượng |
| --- | --- |
| Critical | 0 |
| High | 1 |
| Medium | 10 |
| Low | 10 |

Ở phần lớn các mục medium, code hiện tại đã làm đúng và spine ghi thiếu. Rủi ro nằm ở lần sửa sau: người làm theo đúng chữ của spine sẽ gỡ mất phần đúng. Mục nào code cũng chưa đúng hoặc chưa có thì ghi rõ trong mục đó.

## Tóm tắt

| Mã | Mức | Vị trí | Vấn đề |
| --- | --- | --- | --- |
| H1 | high | AD-7 L195, AD-1 L105 | Cấm phát Vé từ mục `unmatched`, trái FR-21 và "ghép" ở AD-3, AD-18 |
| M1 | medium | AD-6 L170 | Tên người nhận hiện cho Người mua có thể khác nơi tiền về khi Đơn đã có link |
| M2 | medium | AD-7 L176, L193 | Thứ tự xử lý IPN thiếu nhánh `bank-link` và điều kiện của `url-validation` |
| M3 | medium | AD-38 L510 | Webhook Bank Link gửi lại có thể khôi phục tài khoản Owner vừa hủy |
| M4 | medium | AD-38 L507–509 | Không nói `ready` là trạng thái cuối; thiếu chỗ lưu merchant chờ duyệt |
| M5 | medium | AD-39 L523, AD-17 L286, Conventions L536 | "Vé trả một lần" xung với hook tự tải lại |
| M6 | medium | AD-24 L355 | Ẩn danh làm mất liên hệ hoàn tiền; có cuộc đua với lúc tạo Đơn |
| M7 | medium | AD-19 L310, AD-39 L520 | Thiếu luật `buyer_record` thành `owner_account` |
| M8 | medium | AD-32 L460 | Key Master lỗi: vẫn hiện đang bán, Đối soát bù không chạy lại |
| M9 | medium | Open Questions L693, L698 | Nói "an toàn" cho mã 402/1033 trong khi không an toàn |
| M10 | medium | AD-19, AD-26 L390, AD-38 L507 | Không AD nào nói SĐT liên hệ BTC cũng là SĐT đăng nhập Owner |

## High

### H1. AD-7 cấm phát Vé từ giao dịch chưa khớp

- **Dòng:** L195 (AD-7), L105 (AD-1); đối chiếu L129 (AD-3), L302 (AD-18), PRD L429 (FR-21).
- **Trích:** "Mục `event_cancelled`, `duplicate_payment` và `unmatched` chỉ kết thúc bằng `refunded` hoặc `dismissed`, không phát Vé."
- **Xung đột:** FR-21 viết: ghép tay một giao dịch chưa khớp vào Đơn đã hết hạn hoặc đang Cần xử lý của cùng BTC, cùng số tiền, thì phát Vé nếu Hạng vé còn chỗ. AD-3 liệt kê "ghép" là thao tác của BTC, AD-18 liệt kê `review_item.match` và `payment_event.match`. Code làm theo PRD (`payment/review-actions.ts` hàm `match`; CHECK ở `payment/schema.ts` cho `unmatched` kết thúc bằng `approved`).
- **Kịch bản:** Story A sửa hàng Cần xử lý theo AD-7, siết CHECK để `unmatched` chỉ còn `refunded`/`dismissed`. Story B làm màn BTC theo FR-21, vẫn có nút "Ghép với Đơn". Khách trả đủ tiền nhưng mã Đơn không khớp thì không cách nào nhận được Vé.
- **Hai câu lệch đi kèm:**
  - L195 "`tickee_app` chỉ UPDATE được `status`, `resolution`" thiếu lý do bỏ qua (`dismiss_reason`, FR-21 đòi lý do) và `payment_events.order_id` khi ghép.
  - L105 mô tả nguồn `manual` chỉ có `review` → `paid`, trong khi ghép còn đi từ `expired`.
- **Sửa đề xuất (L195):** "Mục `event_cancelled` và `duplicate_payment` chỉ kết thúc bằng `refunded` hoặc `dismissed`. Mục `unmatched` có thêm `approved` qua 'Ghép với Đơn': Đơn `expired` hoặc `review` của cùng BTC, `total_amount` bằng số tiền của mục, `markPaid(source=manual)`. Chỉ khi kết quả là `paid` mới gắn `payment_events.order_id` (đang null) và đóng mục; kết quả khác thì Đơn và mục giữ nguyên."
- **Sửa đề xuất (L105):** "Nguồn `manual` (`review` → `paid` khi duyệt tay; `review` hoặc `expired` → `paid` khi ghép)". Hàng `expired` → `paid` ở bảng AD-2 (L122) nên ghi: khi ghép tay mà hết chỗ thì Đơn giữ `expired`, không sang `review`.

## Medium

### M1. Tên người nhận và nơi tiền về có thể lệch nhau

- **Dòng:** L170 (AD-6) với L483 (AD-35) và Prevents L168.
- **Trích:** "`organizer.payoutTargetOf` là quy tắc duy nhất, dùng cho cả link và tên người nhận hiện cho Người mua."
- **Kịch bản:** Đơn có link gắn tài khoản A, `orders.payout_account_id` = A. Owner đổi mặc định sang B trong lúc Đơn còn 10 phút. Màn thanh toán làm đúng chữ AD-6, gọi `payoutTargetOf` khi vẽ và hiện tên chủ tài khoản B, còn tiền về A. Đây đúng là điều Prevents của AD-6 muốn chặn. Code (`ordering/order-view.ts`) đọc bản chụp trước.
- **Sửa đề xuất:** "Đơn chưa có link: dùng `organizer.payoutTargetOf` cho cả link và tên người nhận. Đơn đã có link: tên người nhận luôn lấy từ tài khoản ở `orders.payout_account_id`, kể cả khi tài khoản đó đã hủy liên kết."

### M2. Thứ tự xử lý IPN thiếu nhánh `bank-link` và điều kiện của `url-validation`

- **Dòng:** L176 và L193 (AD-7).
- **Trích:** "request `url-validation` thì trả lời bằng secret Master rồi dừng → kiểm `x-signature` … → webhook `balance-change` thì trả thành công rồi dừng → parse và đọc `merchantId`, thiếu hoặc sai dạng → `400`".
- **Kịch bản (a):** L193 nói webhook `bank-link` có thể tới địa chỉ IPN chung, nhưng chuỗi bước ở L176 không có nhánh đó. Người viết lại endpoint ở Task 10 theo L176 sẽ parse `bank-link` như IPN thanh toán và trả lỗi. Owner đóng trình duyệt sớm thì mất nguồn báo duy nhất, tài khoản không được liên kết.
- **Kịch bản (b):** L176 không nêu điều kiện của `url-validation`. Làm đúng chữ thì có một endpoint công khai ký mọi chuỗi gửi tới bằng secret Master. Code hiện chỉ ký khi `clientId` là của Master, `timestamp` lệch không quá 10 phút và `plainToken` khớp mẫu ký tự giới hạn. Không xếp critical vì phép ký này là HMAC-SHA256, còn chữ ký IPN là HMAC-SHA512, nên kết quả không dùng để giả IPN được.
- **Sửa đề xuất:** "`url-validation`: chỉ trả lời khi `clientId` đúng của Master, `timestamp` lệch không quá 10 phút và `plainToken` khớp `[A-Za-z0-9_-]{1,256}`; sai thì từ chối, không ký". Sau bước kiểm chữ ký thêm: "webhook `bank-link` thì chuyển cho bộ xử lý Bank Link rồi dừng".

### M3. Webhook Bank Link gửi lại có thể khôi phục tài khoản đã hủy

- **Dòng:** L510 (AD-38) với L483 (AD-35) và PRD L258 (FR-5).
- **Trích:** "Chạy lặp hay đồng thời vẫn ra một dòng và một email."
- **Kịch bản:** Owner liên kết tài khoản A rồi hủy ngay. Hủy chỉ gỡ mềm ở Tickee, VA vẫn `active` ở Tingee. Webhook gửi lại (tối đa 5 lần) tới sau lúc hủy: VA có trong danh sách `active`, không còn dòng hiện hành nào, AD-35 nói liên kết lại tạo dòng mới, nên một dòng mới được chèn. Nếu đó là tài khoản duy nhất, nó thành mặc định và tiền về tài khoản Owner đã bỏ.
- **Code:** đã chặn bằng `eventAt`/`superseded` (`organizer/bank-link.ts`), và lượt đồng bộ không kèm VA bỏ qua VA BTC từng có. `eventAt` lấy từ header `x-request-timestamp`, nên nếu Tingee ký lại bằng timestamp mới ở mỗi lần gửi lại thì vẫn lọt. `deferred-work.md` đã ghi đây là điều phải thử ở UAT.
- **Sửa đề xuất:** thêm vào L510: "Chỉ thao tác của Owner mới liên kết lại một VA đã hủy. Webhook mang thời điểm sự kiện; VA có `retired_at` từ thời điểm đó trở đi thì không kích hoạt. `sync` không kèm số VA chỉ nhận VA BTC chưa từng có, kể cả đã hủy. `[ASSUMPTION: Tingee giữ timestamp cũ khi gửi lại, chờ UAT]`".

### M4. Vòng đời merchant con thiếu hai luật

- **Dòng:** L507–509 (AD-38) với L176 (AD-7).
- **Trích:** "`organizer.ensureMerchant` là đường duy nhất tạo merchant con: chạy sau khi commit đăng ký, khi Owner mở lại trang Tài khoản nhận tiền và khi đổi SĐT."
- **Kịch bản (a):** câu trên không loại trừ BTC đang `ready`. Làm đúng chữ thì Owner của BTC `ready` đổi SĐT sẽ nhận merchant mới và `tingee_merchant_id` mới. IPN của các Đơn đang mở vẫn mang `merchantId` cũ, `organizationOfMerchant` không ra BTC, AD-7 trả `00` và "không lưu". Khách đã trả tiền, không có Vé và không có mục Cần xử lý. VA cũ gửi kèm merchant mới cũng bị Tingee từ chối.
- **Kịch bản (b):** L507 nói `tingee_merchant_id` có khi và chỉ khi `ready`, còn L509 cho Quản trị Tingee xác nhận merchant khi `conflict`. Spine không nói id chờ duyệt nằm ở đâu. Story quản trị có thể ghi tạm vào `tingee_merchant_id` và vỡ CHECK, hoặc tạo thêm bảng. Code dùng `tingee_conflict_merchant_id`.
- **Sửa đề xuất:** "`ready` là trạng thái cuối: `tingee_merchant_id` không bao giờ đổi sau đó, và đổi SĐT khi `ready` chỉ đổi số trong Tickee. Đổi SĐT khi chưa `ready` thì bỏ merchant đang chờ, về `none` rồi mở lại. Merchant chờ duyệt lưu ở `tingee_conflict_merchant_id`, chỉ có khi `conflict`."

### M5. "Vé trả đúng một lần" xung với hook tự tải lại

- **Dòng:** L523 (AD-39) với L286 và L296 (AD-17), L536 (Conventions).
- **Trích:** L523 "lần đọc đầu tiên khi Đơn `paid` giành lượt bằng compare-and-set trên `orders.tickets_shown_at`; các lần sau chỉ trả trạng thái"; L286 "gọi REST khi kết nối, khi nhận tín hiệu … và khi `visibilitychange` sang visible"; L536 "Vé chỉ có khi `paid` và Sự kiện chưa kết thúc".
- **Kịch bản:** Người mua trả tiền xong, Trang Đơn nhận Vé ở lần đọc đầu. Họ chuyển sang app khác rồi quay lại, hook tải lại, response mới không có Vé và ghi đè: Mã QR vé biến mất trước mắt họ. Tương tự, nếu một story cho server web đọc Đơn trước để dựng trang thì lượt đó tiêu mất, trình duyệt nhận Đơn không có Vé. L536 cũng khiến người đọc Conventions nghĩ response nào cũng có Vé.
- **Code:** web giữ Vé đã nhận trong state của trang (`orders/[code]/order-view.tsx`).
- **Sửa đề xuất (L523):** "Web giữ Vé đã nhận trong bộ nhớ của trang và không ghi đè bằng response không có Vé. Chỉ trình duyệt gọi route này; server web không đọc Đơn. Response có `ticketsShown` để phân biệt 'đã hiện rồi' với 'chưa có Vé'." Ở L536 thêm "và là lần đọc đầu tiên (AD-39)".

### M6. Ẩn danh làm mất liên hệ hoàn tiền và đua với lúc tạo Đơn

- **Dòng:** L355 (AD-24) với L404 (AD-28), L520 (AD-39), PRD L536 (FR-33) và Story 7.6.
- **Trích:** "`identity` vô hiệu đăng nhập và enqueue `<module>.anonymize_user` cho từng mô-đun có cột cá nhân"; điều kiện từ chối chỉ gồm đang là Owner hoặc "còn Đơn `pending`".
- **Kịch bản (a):** Người mua có Đơn đang chờ hoàn tiền sau khi Sự kiện bị hủy, yêu cầu xóa dữ liệu. Theo AD-24, tên, SĐT, email trên Đơn bị ghi đè ngay. Danh sách hoàn tiền (FR-33) còn khoản tiền nhưng BTC không liên hệ được ai. Story 7.6 giữ dữ liệu của các Đơn này tới khi hoàn xong hoặc mục Cần xử lý đóng, nhưng spine không có ngoại lệ đó.
- **Kịch bản (b):** L520 tra `users.id` trước TX1. Nếu `deleteAccount` commit và job ẩn danh chạy xong trước khi TX1 chèn Đơn, thì Đơn mới mang tên, SĐT, email thật dưới một user đã ẩn danh, và không còn job nào chạy lại.
- **Code:** Story 7.6 chưa làm, nên đây là lỗi sẽ được xây theo spine.
- **Sửa đề xuất:** "Đơn `review`, Đơn còn trong danh sách hoàn tiền và Đơn có mục Cần xử lý `open` thì giữ dữ liệu cá nhân tới khi khoản đó đóng, rồi `ordering` ẩn danh Đơn. TX1 khóa dòng `users` `FOR SHARE` và kiểm email vẫn khớp, không khớp thì tra lại; `deleteAccount` khóa cùng dòng `FOR UPDATE`. Email gửi tới địa chỉ ẩn danh thì bỏ qua."

### M7. Thiếu luật `buyer_record` thành `owner_account`

- **Dòng:** L310 (AD-19), L520 (AD-39), L355 (AD-24).
- **Trích:** "Chỉ `identity` ghi `kind`; `member_account` không bao giờ đổi `kind`."
- **Vấn đề:** spine không nói gì khi email đăng ký BTC trùng một `buyer_record`. Code nhận lại đúng dòng đó và đổi `kind` (`identity/accounts.ts`, `isBuyerRow`), trong khi email chưa được xác minh.
- **Kịch bản (a):** một story trả "email đã được dùng" cho trường hợp này sẽ cho biết email đó từng mua Vé, trái Prevents của AD-39.
- **Kịch bản (b):** người lạ đăng ký BTC bằng email của một người mua. Các Đơn cũ của người mua giờ gắn với `users.id` của Owner lạ. Khi người mua yêu cầu xóa dữ liệu (FR-38), AD-24 từ chối vì user "đang là Owner của một BTC". Nếu xóa user đó thì ngược lại, Đơn của người mua thật bị ẩn danh theo yêu cầu của Owner.
- **Sửa đề xuất:** thêm vào AD-19: "Chuyển `kind` duy nhất được phép là `buyer_record` → `owner_account`, khi đăng ký BTC bằng email của dòng chưa có `accounts`, SĐT, session hay vai trò nào. Response không khác đăng ký bằng email mới. Tài khoản mới không mở được Đơn cũ (AD-39)." Thêm vào AD-24: "Yêu cầu của Người mua mà user là `owner_account` thì ẩn danh các Đơn mang email đó, không đòi chuyển Owner và không đụng tài khoản."

### M8. Key Master lỗi thì trang vẫn bán và Đối soát bù không chạy lại

- **Dòng:** L460 (AD-32) với L203–204 (AD-8), Prevents L449 và PRD L366 (FR-15).
- **Trích:** "Lỗi key Master (chữ ký, quyền) là sự cố cấu hình: cảnh báo vận hành, Đơn nhận `provider_error`, không bật cờ nào và không gắn vào BTC."
- **Kịch bản:** key Master bị thu hồi quyền Cổng thanh toán. Mọi trang Sự kiện vẫn hiện "đang bán", người mua điền form rồi nhận lỗi, lặp lại cho từng người. Theo L203, chuỗi Đối soát bù của các Đơn đang mở dừng sau 4 lần lỗi "kể cả key Master bị từ chối". Theo L204, Đối soát bù chỉ chạy lại khi dịch vụ mở lại, tức khi tắt cờ. Không cờ nào được bật nên không có lần tắt nào, và các Đơn đó không được tra lại. Đây là điều Prevents L449 nêu: "Đối soát bù sau khi mở lại dịch vụ không bao giờ chạy". FR-15 xếp "cổng thanh toán của Tickee không dùng được" vào cấp nền tảng.
- **Lưu ý:** spec §5.9 và Task 7 cố ý chọn không bật cờ. API tra đơn cũng đang tắt, nên phần Đối soát bù chỉ thành lỗi thật khi bật cờ `TINGEE_ORDER_STATUS_QUERY`. Phần "vẫn hiện đang bán" thì có ngay.
- **Sửa đề xuất:** chọn một trong hai. (1) Bật cờ nền tảng với lý do `master_key`, tắt như hai lý do kia. (2) Giữ không bật cờ, nhưng ghi rõ đây là ngoại lệ với FR-15 và thêm lệnh Quản trị "Đối soát lại" phạm vi nền tảng để chạy sau khi sửa key.

### M9. Open Questions nói "an toàn" cho hai mã không an toàn

- **Dòng:** L693 và L698 (Open Questions) với L216 (AD-9) và bảng AD-32.
- **Trích:** "quy tắc hiện tại an toàn cả khi câu trả lời là 'không'"; "Mã 402 và 1033 dưới Master tính theo merchant con hay theo Master (AD-32)?"
- **Kịch bản:** AD-9 đặt 402 ở cấp nền tảng và 1033 ở cấp BTC. Nếu 1033 thật ra tính theo Master thì mỗi BTC bị gắn cờ riêng và phải gỡ từng BTC, đúng điều Prevents của AD-32. Nếu 402 tính theo merchant con thì một BTC làm ngừng bán cả nền tảng. `tham-chieu-api-tingee-master-merchant.md` ghi câu này chưa thử trên UAT.
- **Sửa đề xuất:** đưa câu hỏi này ra khỏi nhóm "an toàn". Ở AD-32 thêm "`[ASSUMPTION: 402 theo Master, 1033 theo merchant con; phải thử UAT trước khi đóng Task 7]`. Ánh xạ mã sang cấp nằm ở đúng một bảng trong `tingee`, đổi giả định chỉ sửa một chỗ."

### M10. Không AD nào nói SĐT liên hệ BTC cũng là SĐT đăng nhập

- **Dòng:** L312 (AD-19), L388 và L390 (AD-26), L507 (AD-38), đối chiếu PRD L154 (FR-1).
- **Trích:** L390 "Xác nhận lại cho thao tác nhạy cảm (đổi SĐT liên hệ của BTC, …)".
- **Vấn đề:** PRD nói SĐT liên hệ của BTC "cũng là SĐT đăng nhập của Owner". Hai giá trị nằm ở hai mô-đun (`organizations.contact_phone`, `users.phone`), nhưng spine không nói chúng phải đổi cùng nhau.
- **Kịch bản (a):** một story làm trang tài khoản cá nhân cho đổi `users.phone` theo AD-19. SĐT liên hệ BTC và SĐT dùng tìm merchant (AD-38) giữ số cũ.
- **Kịch bản (b):** code hiện bỏ qua xác nhận lại khi Owner giữ nhiều BTC, vì lúc đó chỉ đổi số liên hệ (`organizer.service.ts`, `setContactPhone`). Điều này trái L390 và PRD L154, và không nơi nào ghi là ngoại lệ.
- **Kịch bản (c):** sau khi chuyển Owner, số liên hệ của BTC vẫn là số đăng nhập của Owner cũ. Email gửi Owner mới có nhắc cập nhật, nhưng spine không nêu trạng thái này.
- **Sửa đề xuất:** thêm vào AD-38 hoặc AD-26: "`organizer.setContactPhone` là đường duy nhất đổi SĐT liên hệ, và đổi luôn `users.phone` của Owner trong cùng transaction; thứ tự khóa là số điện thoại → email → dòng. Owner nhiều BTC thì chỉ đổi số liên hệ của BTC đó. Luôn cần xác nhận lại. Chuyển Owner không đổi SĐT liên hệ hay tài khoản nhận tiền của BTC." Nếu giữ hành vi hiện tại của code cho Owner nhiều BTC thì ghi nó là ngoại lệ ở L390.

## Low

- **L1. AD-17 L284.** "mỗi đăng ký ở hub mang `userId`, `sessionId`, `organizationId` và `validUntil`", nhưng stream của Trang Đơn không có phiên (AD-39). Sửa: ghi các trường này chỉ bắt buộc với stream của BTC; stream Trang Đơn gắn theo Đơn và chỉ có trần đời 15 phút.
- **L2. AD-39 L517, L520.** `409 PENDING_ORDER_EXISTS` (kèm mã Đơn) và `FREE_TICKET_LIMIT_REACHED` cho người gõ email của người khác biết email đó có Đơn ở Sự kiện này. Prevents nêu "lộ email nào đã từng mua Vé". Sửa: ghi hai mã này là ngoại lệ được chấp nhận và `details` không bao giờ chứa mã truy cập Đơn.
- **L3. AD-39 L521.** "không route nào trả Đơn hay Vé theo email hoặc SĐT, trừ tra tay", nhưng Story 7.6 cho Quản trị Tingee tìm người theo email hoặc SĐT, và AD-13 có các route Đơn của BTC. Sửa: giới hạn câu này cho route công khai.
- **L4. Bảng AD-2, L113–123.** Thiếu hàng `expired` → `cancelled` và `review` → `cancelled` (không đổi tồn kho), dù sơ đồ AD-3 và AD-28 có hai chuyển này.
- **L5. AD-24 L355.** Tên queue `<module>.anonymize_user` là snake_case, trái luật kebab-case ở AD-12 L240 (chỉ một ngoại lệ). Sửa thành `<module>.anonymize-user` trước khi làm Story 7.6.
- **L6. AD-32 L457.** Không nói "Kiểm tra lại" cấp tài khoản kiểm bằng gì; không có API dò VA nên thực chất chỉ gỡ cờ. Khi Owner đổi tài khoản thay vì gỡ cờ thì cờ cũ giữ nguyên, nên Đơn mở của tài khoản cũ không được Đối soát bù. Sửa: ghi rõ cả hai.
- **L7. `binds` L11.** FR-6, NFR-9 và NFR-12 có trong `binds` nhưng không AD nào bind (FR-6 ở Deferred, NFR-12 ở Conventions). Sửa: bỏ khỏi `binds` hoặc trỏ tới nơi xử lý.
- **L8. Capability map L660, L673.** FR-38 thiếu `admin` và `ordering`; FR-35 thiếu AD-31. `moderation_log` (AD-28) không có trong bảng mô-đun, nên không rõ `admin` sở hữu.
- **L9. AD-19 L313.** Đặt lại mật khẩu chỉ nói tới tài khoản có email. PRD cho Owner không có email được đội vận hành đặt lại, nhưng không AD nào nêu đường làm (CLI hay route quản trị) và audit của nó.
- **L10. AD-9 L216.** Danh sách mã thiếu 1094, 1095, 1096 (merchant không thuộc Master). Code có lỗi miền `MERCHANT_NOT_UNDER_MASTER` và không bật cờ. Sửa: thêm vào danh sách và nói rõ không bật cờ cấp nào.

## Đã kiểm và đạt

- **Mô hình cũ:** mọi chỗ còn nhắc ipnKey, credential theo BTC, Closed Beta, "Vé của tôi", 2FA/TOTP, SSO, `/v1/me/orders`, đăng nhập mạng xã hội và Token theo BTC đều ghi rõ là nợ hoặc lịch sử.
- **Đồ thị phụ thuộc:** sơ đồ mermaid L61–97 khớp `apps/api/module-graph.cjs`.
- **Phủ FR:** `binds` đã bỏ FR-17, 25, 36, 37 và giữ FR-38. Mọi FR còn hiệu lực có ít nhất một AD bind, trừ FR-6 (Deferred).
- **IPN sai BTC:** xác định BTC chỉ bằng `merchantId`, `orderId` không được dùng để suy ra BTC, và khóa unique theo từng BTC. Không dựng được cặp nào để IPN của BTC này đổi Đơn của BTC khác.
- **Tạm ngừng ba cấp:** bảng AD-32, phạm vi Đối soát bù ở AD-8 và "không tự chuyển tài khoản" ở AD-6 khớp nhau, ngoài M8, M9 và L6.
- **Deferred:** không thấy mục nào khiến hai phần đang xây lệch nhau, ngoài các mục đã nêu ở trên.

## Ghi chú ngoài phạm vi: một chỗ code trái spine

Email báo từ chối Đơn dựng link bằng `orderPath(order.code)`, không kèm mã truy cập (`apps/api/src/modules/ordering/buyer-email-jobs.ts` L185). AD-39 L522 đòi link trong email phải có mã, nên theo spine link này sẽ ra "Không tìm thấy Đơn này". Spine đúng, code cần sửa. Tôi chỉ đọc code, chưa mở thử link.
