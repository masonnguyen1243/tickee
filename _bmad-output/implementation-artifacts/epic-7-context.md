# Epic 7 Context: Niềm tin, an toàn và vòng đời dữ liệu

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

> **12/12/2026:** 7.5 và 7.6 viết lại (Quản trị Tingee hủy Sự kiện đang bị khóa; Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý), mốc đổi thành "trước Sự kiện thật đầu tiên" (`_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-12-pham-vi-epic-7-va-moc-moi.md`). Phần nói về `voidTickets`, trang Tài khoản và Closed Beta bên dưới là bối cảnh cũ; AC hiện hành ở `epics.md`.

## Goal

Epic này đóng các lỗ hổng niềm tin và nghĩa vụ dữ liệu phải xong trước khi mở Closed Beta. Closed Beta chưa có KYC, nên báo cáo vi phạm và khóa là lớp chống Sự kiện lừa đảo chính. Phạm vi gồm sáu việc. BTC hủy được Sự kiện không thể tổ chức: ngừng bán, vô hiệu mọi Vé, báo mọi Người mua. BTC có danh sách hoàn tiền phủ mọi khoản tiền đã về, rồi đánh dấu "Đã hoàn tay" từng khoản. Người mua báo cáo được Sự kiện đáng ngờ. Quản trị Tingee khóa hoặc mở khóa một Sự kiện hay cả BTC, và vô hiệu Vé khi cần. Người dùng xóa được tài khoản hoặc rút đồng ý theo NĐ 13/2023. Quản trị Tingee đặt lại TOTP cho người mất cả thiết bị lẫn mã khôi phục. Epic dựa trên Epic 4 (Đối soát bù, hàng Cần xử lý, thao tác "Đã hoàn tay") và Epic 6 (chuẩn CSV, đồng bộ Google Sheets). Mọi story còn `backlog`, nên AC trong `epics.md` và spine áp dụng trực tiếp. Hành vi đã ship mà epic chạm tới (`markPaid`, thao tác Cần xử lý, Sheets, check-in, `removeMember`) thì theo spec của story đó và spine. Đối chiếu spec sau Epic 6 (E6-3), sửa nhỏ E6-4 và quy trình Build E6-6 đã xong. Đặc tả cột Đơn dùng chung cho CSV, Sheet và danh sách hoàn tiền (E6-5) còn mở và phải xong trước Story 7.2.

## Stories

- Story 7.1: Hủy Sự kiện
- Story 7.2: Danh sách hoàn tiền và đánh dấu "Đã hoàn tay"
- Story 7.3: Người mua báo cáo Sự kiện
- Story 7.4: Quản trị Tingee xem báo cáo và khóa/mở khóa
- Story 7.5: Vô hiệu Vé đã phát
- Story 7.6: Xóa Tài khoản Tickee hoặc rút đồng ý
- Story 7.7: Quản trị Tingee đặt lại TOTP

## Requirements & Constraints

- **Ai làm được gì:**
  - Owner và Admin: hủy Sự kiện, xem và xuất danh sách hoàn tiền, đánh dấu "Đã hoàn tay";
  - Người mua đã đăng nhập: gửi báo cáo;
  - chỉ Quản trị Tingee: xem báo cáo, khóa/mở khóa, vô hiệu Vé, đặt lại TOTP. Bắt buộc đã bật 2FA, có step-up trong session hiện tại, giới hạn IP ở API, và mọi lần truy cập dữ liệu chéo BTC đều ghi audit;
  - mọi người dùng: xóa tài khoản hoặc rút đồng ý.

  Route mới phải nằm trong bộ test cách ly BTC.
- **Hủy Sự kiện (7.1):**
  - chỉ hủy được từ `published` hoặc `hidden`, không hoàn tác được;
  - một transaction duy nhất làm tất cả: ngừng bán; Đơn `pending` → `cancelled` (nhả chỗ); Đơn `paid` và `review` → `cancelled` (`event_cancelled`); mục Cần xử lý `open` của các Đơn đó vẫn mở; mọi Vé `valid` → `cancelled`, kể cả Vé đã check-in; enqueue email cho từng Người mua có Vé; ghi audit;
  - email hủy gồm tên Sự kiện, mã Đơn, số tiền đã trả và câu "BTC sẽ liên hệ hoàn tiền". Chống gửi lặp theo `(event, order)`;
  - sau khi hủy, chặn sửa Sự kiện, Hạng vé và link mời CTV. Trang công khai, "Vé của tôi" và link chia sẻ hiện "Sự kiện đã hủy"; Vé ở trạng thái Đã hủy và không còn Mã QR vé. Quét trả đỏ lý do `CANCELLED`;
  - tiền về sau khi hủy (IPN hoặc Đối soát bù): mỗi khoản một mục `event_cancelled`, không phát Vé. Đơn `expired` → `cancelled` (`event_cancelled`); Đơn `cancelled`, `refunded` giữ nguyên;
  - test bắt buộc: hủy trong lúc có Đơn `pending`. Kịch bản: Đơn `review` lệch tiền → Ghép đủ tiền → `paid` → hủy → "Đã hoàn tay" đóng được mục lệch tiền, kể cả khi Đơn đã `refunded`.
- **Danh sách hoàn tiền (7.2):**
  - là truy vấn động, mỗi khoản tiền một dòng. Phần 1: Đơn có `paid_amount` > 0 của Sự kiện, chưa `refunded`. Phần 2: mọi mục Cần xử lý còn `open` gắn Đơn của Sự kiện, mọi loại (`event_cancelled`, `amount_mismatch`, `orphan`, `duplicate_payment`), mở trước hay sau khi hủy. Số tiền phần 2 lấy từ khoản tiền của mục. Mục `unmatched` không gắn Đơn nên không vào danh sách;
  - một khoản không bao giờ vào cả hai phần. `n` trên banner là số Đơn còn ít nhất một dòng;
  - CSV gồm Người mua, SĐT, email, số tiền, mã Đơn, thời điểm thanh toán. Cùng chuẩn CSV của tab Đơn: UTF-8 có BOM, chống CSV injection. Mỗi lần xuất ghi audit;
  - "Đã hoàn tay" phần 1: Đơn `cancelled` → `refunded` bằng compare-and-set, bắt buộc `Idempotency-Key`, ghi người làm và thời điểm. `n` giảm ngay;
  - "Đã hoàn tay" phần 2: dùng thao tác của hàng Cần xử lý (mục → `resolved`/`refunded`). Bấm được ngay, BTC không phải "Từ chối" trước, nên Người mua không nhận email "BTC đã hủy Đơn này";
  - hết dòng thì banner chuyển trạng thái "Đã hoàn tay hết".
- **Báo cáo (7.3):**
  - phải đăng nhập (giữ `returnTo`). Lý do chọn từ danh mục khai báo trong `packages/contracts`, kèm mô tả;
  - mỗi người tối đa một báo cáo mở cho mỗi Sự kiện. Giới hạn tốc độ theo user và IP;
  - BTC không bao giờ thấy danh tính người báo cáo.
- **Khóa và mở khóa (7.4):**
  - khóa một Sự kiện hoặc cả BTC. Lý do bắt buộc, có tùy chọn vô hiệu Vé;
  - khóa không đổi `status`. Trạng thái bán hiện "Bị khóa" và tạo Đơn mới bị từ chối ngay;
  - Đơn `pending` vẫn được trả tiền và phát Vé. Đơn `expired` có tiền về muộn thì không bán lại (Thanh toán mồ côi `event_locked`). Vé đã phát vẫn hợp lệ;
  - BTC bị khóa vẫn xem Đơn, check-in, xuất CSV, nhưng không tạo hay mở bán Sự kiện;
  - mở khóa giữ nguyên `status` như trước khi khóa, và bán lại nếu Sự kiện còn bán được;
  - mục Báo cáo nhóm theo Sự kiện: tên, BTC, số báo cáo, lý do, thời gian, trạng thái xử lý. Chi tiết có nội dung báo cáo và nhật ký khóa. Mọi thao tác ghi audit.
- **Vô hiệu Vé (7.5):**
  - một transaction chuyển mọi Vé `valid` → `cancelled` (`voided`). Audit ghi số Vé bị vô hiệu;
  - phạm vi: khóa Sự kiện thì chỉ Vé của Sự kiện đó; khóa BTC thì Vé của mọi Sự kiện chưa kết thúc của BTC;
  - Đơn `paid` có Vé bị vô hiệu vào danh sách hoàn tiền như 7.2. Doanh thu không tính Đơn có toàn bộ Vé `voided`;
  - quét hoặc tra tay trả đỏ `VOIDED`. Gửi email cho từng Người mua, chống gửi lặp theo `(event, order)`.
- **Xóa tài khoản và rút đồng ý (7.6):**
  - từ chối khi người dùng đang là Owner của một BTC, hoặc còn Đơn `pending`. Báo rõ lý do, kèm link tới Chuyển quyền Owner. Owner duy nhất của một BTC không có Admin thì được hướng dẫn mời Admin rồi chuyển quyền, hoặc liên hệ Tingee;
  - còn Đơn `review` hoặc Đơn chưa `refunded` trong danh sách hoàn tiền thì vẫn cho xóa, nhưng giữ email và SĐT trên các Đơn đó tới khi đóng. Job ẩn danh chạy lại khi Đơn đóng. `Dialog` phải nói rõ điều này;
  - khi xóa: chặn đăng nhập và xóa mọi phiên ngay. Ngay lúc đó, không chờ job, thay `users.email` bằng một giá trị ẩn danh duy nhất và gỡ mọi liên kết Google. Nhờ vậy đăng nhập lại bằng cùng email tạo một tài khoản mới, không nối với dữ liệu cũ;
  - ẩn danh tên, SĐT, email trên Đơn và Vé. Không xóa cứng Đơn, `payment_events`, `audit_events`. Giữ số tiền, mã Đơn và thời điểm ở dạng tối thiểu;
  - giá trị ẩn danh của `buyer_phone`/`buyer_email` phải là giá trị bộ phân tích tra tay từ chối, để tra tay không bao giờ ra Vé của người đã ẩn danh. Vé vẫn check-in được bằng mã;
  - người đã xóa không còn trong danh sách Đơn, CSV và Sheets của Sự kiện sắp diễn ra;
  - "Rút lại đồng ý" có hệ quả như xóa tài khoản ở MVP, và lưu thời điểm rút đồng ý;
  - có test kiểm mọi cột cá nhân trong danh mục đều có handler ẩn danh. Thiếu thì test fail.
- **Đặt lại TOTP (7.7):**
  - tìm user theo email. Thao tác chỉ có khi user đã bật 2FA. `Dialog` nêu hậu quả, lý do bắt buộc;
  - một transaction: xóa TOTP và mã khôi phục, hủy mọi session, đưa 2FA về chưa bật. Audit ghi người làm, user và lý do, không ghi giá trị cá nhân;
  - email báo cho user và cho Owner/Admin của các BTC user thuộc;
  - quy trình Tingee xác minh người yêu cầu phải ghi ở `docs/` trước Closed Beta.
- **Riêng tư:** audit không chứa giá trị cá nhân. Log che SĐT và email.

## Technical Decisions

**Mô-đun và luồng ghi**

- Luồng ghi chạm từ hai mô-đun trở lên nằm ở `flows/`: `cancelEvent`, `lockEvent`/`lockOrganization`, `voidTickets`, `deleteAccount`. Flow mở `tx` rồi gọi service công khai của từng mô-đun. Mô-đun không bao giờ gọi `flows`.
- **Sở hữu:**
  - `admin`: bảng `event_reports` và endpoint `/v1/admin/*`. Ghi dữ liệu mô-đun khác qua service công khai của mô-đun đó, đọc qua read model;
  - `event`: khóa Sự kiện. `organizer`: khóa BTC;
  - `reporting`: danh sách hoàn tiền và `notices`, chỉ đọc;
  - `identity`: xóa tài khoản, TOTP, đồng ý NĐ 13.
- **Máy trạng thái Sự kiện:** `draft` → `published` ↔ `hidden`; `published`/`hidden` → `cancelled`, bằng compare-and-set.
  - "Đã kết thúc" không lưu, luôn tính từ `effective_end_at`;
  - khóa là trục riêng: `locked_at`, `locked_by`, `lock_reason` trên cả `events` và `organizations`;
  - Vé: `valid` → `cancelled` với `cancel_reason` `event_cancelled` hoặc `voided`.
- **Các chuyển trạng thái Đơn epic dùng:**
  - `pending` → `cancelled`: trả `held`;
  - `paid` → `cancelled` và `cancelled` → `refunded`: tồn kho không đổi;
  - `review` → `cancelled` và `expired` → `cancelled` (tiền về sau khi hủy).

  `cancel_reason` có hai giá trị: `rejected` hoặc `event_cancelled`. Thao tác do thành viên BTC khởi xướng thêm `organization_id` vào câu compare-and-set.
- **Thứ tự khóa:** `cancelEvent` khóa dòng Sự kiện `FOR UPDATE`. `markPaid` đọc Sự kiện `FOR SHARE`, nên hủy và tiền về không xen nhau.
- **Sửa `markPaid`:** nhánh `event_cancelled` chuyển Đơn `expired` → `cancelled` (`event_cancelled`), thay cho `review` như hiện tại. Trạng thái khác giữ nguyên. Bên gọi (`payment`) tạo mục `event_cancelled` trong cùng `tx`, mỗi khoản tiền một mục.
- **Thao tác Cần xử lý sau khi hủy:** mục `open` gắn Đơn `cancelled` (`event_cancelled`) hoặc `refunded`, mọi loại, chỉ có "Đã hoàn tay" và "Bỏ qua". Cả hai chỉ đóng mục, Đơn giữ nguyên. Sửa `closesOnly`/`reviewActionsFor` ở `payment/review-actions.ts` và bảng thao tác chép ở web `can-xu-ly/review-actions.tsx`. Mục `event_cancelled`, `duplicate_payment`, `unmatched` không bao giờ phát Vé.
- "Đã hoàn tay" phần 1 dùng lại `OrderReview.refund` (`ordering/order-review.ts`). Hàm này đã enqueue Sheet bằng cùng `tx`. Viết đường chuyển mới thì cũng phải enqueue như vậy.
- **Chống trùng:** thao tác Cần xử lý bắt buộc `Idempotency-Key` nhưng không lưu khóa. Gửi lại đúng thao tác cho mục đã ở kết quả đó thì trả trạng thái hiện tại; thao tác không còn hợp lệ thì trả `409`.

**Trạng thái bán và hiển thị**

- `ordering.sellability` là nguồn duy nhất cho trạng thái bán, có `eventReason` "Bị khóa" và "Đã hủy". Tạo Đơn kiểm lại trong TX1. `event.publishReadiness` có điều kiện "BTC không bị khóa". Khóa Sự kiện không chặn mở bán, chỉ chặn bán.
- **Cache trang công khai:** trạng thái bán, gồm "Bị khóa" và "Đã hủy", lấy từ availability (cache tối đa 2 giây). Phần tĩnh SSR cache 30 giây và phải revalidate ngay khi Sự kiện đổi; Story 2.11-c đã có helper enqueue revalidate ở `event`, dựng sẵn cho Epic 7 dùng lại. Tạo Đơn luôn kiểm lại trong TX1.
- **`buyerStatus` của Người mua:** Sự kiện đã hủy và Đơn `paid`/`review`/`cancelled`/`refunded` → `event_cancelled`. Ngoài ca đó, `cancelled`/`refunded` → `cancelled_by_organizer`.
- Link chia sẻ của Vé đã hủy hoặc Sự kiện đã hủy trả `404` chung, không lộ thông tin.

**Hiệu ứng phụ, Sheets và realtime**

- **Job:** email và Sheets là job pg-boss, enqueue bằng chính `tx`. Payload chỉ chứa id, handler idempotent. Hết retry thì vào dead-letter.
- **Email:** mô-đun sở hữu nghiệp vụ kích hoạt email thì sở hữu mẫu, queue và handler. Tên queue khai báo trong `packages/contracts`. Producer khác mô-đun xử lý thì queue khai báo ở producer thấp nhất trong đồ thị mô-đun.
- **Sheets:** mọi lệnh đổi Đơn sang `paid`/`review`/`cancelled`/`refunded` và mọi lệnh đổi Vé đều enqueue `integration.sheet_row_changed {eventId, orderId}` bằng chính `tx`. Epic thêm các chỗ:
  - `cancelEvent`: mọi Đơn đổi trạng thái hoặc có Vé đổi;
  - nhánh `event_cancelled` của `markPaid`;
  - hoàn tiền, `voidTickets`;
  - `ordering.anonymize_user`. Handler này nằm ở `ordering`, không phải `integration`.

  Trên Sheet, "Đã check-in" và "Số Vé" chỉ đếm Vé `valid`. Handler của `integration` bỏ qua Sự kiện chưa kết nối.
- **Xóa tài khoản và Sheets:** `deleteAccount` gỡ tư cách Admin/CTV theo đường của `removeMember`, trong cùng transaction. Gồm `checkin.revokeCheckersOfMember`, và `integration.revokeSheetConnectionsOfGrantor` chuyển mọi kết nối người đó cấp sang `auth_revoked` (mã `grantor_removed`).
  - mọi lệnh chuyển `auth_revoked` xóa trắng `refresh_token` trong cùng UPDATE. Cột cho phép `NULL` khi và chỉ khi `status = 'auth_revoked'` (sửa CHECK của migration 0038). Migration xóa trắng token của các kết nối đang `auth_revoked`;
  - không gọi endpoint revoke của Google;
  - kết nối `auth_revoked` giữ dòng bẩn và ghi đè khi BTC kết nối lại. Trong lúc chờ, dashboard hiện "Có dữ liệu cần cập nhật lên Sheet".
- **Realtime:** tín hiệu phát trong cùng `tx`, payload chỉ có `{type, id, organizationId, eventId}`, REST là sự thật. Topic liên quan: `order_changed`, `event_orders_changed`, `event_checkins_changed`, `org_review_items_changed`, `org_status_changed` (khóa/hủy làm đổi `notices`).

**Audit, tiền, dữ liệu cá nhân**

- **Audit:** ghi bằng `audit.record(tx, …)` trong cùng transaction, chỉ id và tên trường. Bắt buộc cho hủy Sự kiện, đánh dấu hoàn tay, khóa/mở khóa, vô hiệu Vé, mọi truy cập của Quản trị Tingee. Action mới đặt dạng `<đối tượng>.<động từ quá khứ>` trong union `AuditAction`.
- **Tiền:** `bigint` theo đồng. Số tiền hoàn lấy từ `paid_amount` hoặc khoản tiền của mục, không từ `total_amount`.
- **Ẩn danh:** danh mục cột cá nhân của từng mô-đun khai báo trong `packages/contracts`. Mỗi mô-đun có cột cá nhân có một job `<module>.anonymize_user`.

**Điểm spec phải chốt**

- **7.1, job Sheets:** mỗi Đơn một job, hay một job cấp Sự kiện đánh dấu mọi Đơn bẩn (Sự kiện có thể có 5.000 Đơn). Đường nào cũng phải dùng cùng `tx`, có test cho cả hai đường và cho rollback, như `sheet-row-changed.test.ts`.
- **7.1, Đơn `pending` bị hủy:** Đơn chưa từng trả tiền chuyển `cancelled`, mà trạng thái này thuộc danh sách lên Sheet. Spec chốt giữ hay loại các Đơn này khỏi Sheet. Lần đẩy đầu và flush phải dùng cùng một luật.
- **7.1, route CTV khi Sự kiện đã hủy:** hiện vẫn cho CTV `active` vào. Chốt trả màn hết quyền hay đỏ `CANCELLED` ở lượt quét, và thêm trạng thái vào `CheckinEvent` nếu cần.
- **Câu hỏi sản phẩm còn treo:**
  - doanh thu sau khi hủy, và có cho bỏ đánh dấu "Đã hoàn tay" không. UX giả định đánh dấu hàng loạt và bỏ đánh dấu được, nhưng AC không có;
  - quyền còn lại của BTC bị khóa: mặc định như AC 7.4;
  - Vé của Sự kiện bị khóa: mặc định hợp lệ;
  - pháp chế chưa xác nhận rằng ẩn danh và giữ Vé hợp lệ theo mã là đủ, và chưa chốt thời hạn lưu dữ liệu Người mua;
  - Tingee chưa trả lời có API hủy link Gateway không. Hiện tiền về sau khi hủy được xử lý bằng mục `event_cancelled`.

## UX & Interaction Patterns

- **Hủy Sự kiện:**
  - nút "Hủy Sự kiện" (`button-destructive`) ở Sự kiện › Cài đặt;
  - `Dialog` nêu hậu quả cụ thể có số liệu, ví dụ "Ngừng bán ngay. Mọi Vé (48) sẽ bị vô hiệu. Email gửi tới 48 Người mua. Bạn tự hoàn tiền ngoài Tickee.";
  - phải gõ đúng tên Sự kiện mới bật nút xác nhận. `Dialog` ghi rõ không hoàn tác được; Esc/"Quay lại" không đổi gì.
- **Sau khi hủy (BTC):**
  - `status-badge` Sự kiện "Đã hủy" (danger);
  - banner danger không đóng được trên Tổng quan: "Sự kiện đã hủy · {n} Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền";
  - tab Đơn lọc sẵn Đơn Đã thanh toán chưa "Đã hoàn tay". Mọi thao tác bán bị tắt;
  - hoàn hết thì banner chuyển neutral "Đã hoàn tay mọi Đơn.", đóng được.
- **Sau khi hủy (Người mua):**
  - trang Sự kiện: banner danger "Sự kiện đã hủy", stepper và "Mua" tắt;
  - Trang Đơn: "Sự kiện đã hủy", Đơn đã trả tiền thì thêm "BTC sẽ liên hệ hoàn tiền.";
  - Chi tiết Vé: badge "Đã hủy" + "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.", không có Mã QR vé. AC mới hơn bản vẽ QR mờ của UX;
  - link chia sẻ: `empty-state` chung;
  - quét: overlay đỏ "Vé không hợp lệ" + một dòng lý do "Vé đã hủy", có âm thanh, chạm để quét tiếp.
- **Bị khóa:**
  - trang công khai: banner danger "Sự kiện tạm thời không nhận Đơn.", không nêu lý do vi phạm;
  - BTC bị khóa: banner danger không đóng được "BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn." + "Liên hệ Tingee", kèm lý do;
  - Sự kiện bị khóa: "Sự kiện bị khóa — ngừng nhận Đơn.". "Mở bán"/"Ẩn" tắt kèm lý do.
- **Banner:** "Bị khóa" ưu tiên cao nhất, "Đã hủy" thứ hai (thứ tự là đề xuất của UX, chờ PM xác nhận). Hiện tối đa 2 banner, còn lại gộp "+N thông báo". Web chỉ ánh xạ `code` từ `notices` sang nội dung.
- **Màu `status-badge`:** Sự kiện Đã hủy/Bị khóa → danger · BTC Bị khóa → danger · Vé Đã hủy → danger · Đơn Đã hủy/Đã hoàn tay → neutral.
- **Báo cáo Sự kiện:**
  - link ở chân trang Sự kiện, mở form chọn lý do + mô tả;
  - gửi xong: "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này.";
  - lỗi: giữ nội dung đã nhập + "Thử lại".
- **`/admin`** (desktop, shadcn mặc định):
  - danh sách báo cáo; khi trống: "Chưa có báo cáo nào.";
  - `Dialog` khóa: chọn khóa Sự kiện hay BTC, lý do bắt buộc, tùy chọn vô hiệu Vé. "Khóa" là `button-destructive`;
  - chi tiết có badge danger "Bị khóa" + nhật ký khóa/mở khóa (ai, lúc nào, lý do). "Mở khóa" qua `Dialog`;
  - vô hiệu Vé: `Dialog` hiện số Vé theo từng Sự kiện và nói rõ không đảo ngược được;
  - đặt lại TOTP: `Dialog` nêu hậu quả + lý do.
- **Trang Tài khoản** (dùng chung mọi vai):
  - "Xóa tài khoản" / "Rút lại đồng ý" qua `Dialog`, liệt kê Vé còn hiệu lực của Sự kiện chưa diễn ra trước khi xác nhận;
  - bị chặn thì báo rõ lý do ("Chuyển quyền Owner trước" / "Chờ Đơn đang thanh toán kết thúc").
- **Ràng buộc chung:**
  - hành động phá hủy luôn qua `Dialog` nêu hậu quả cụ thể. Không mở modal chồng modal;
  - nút gọi mạng hiện spinner và chặn bấm lặp. Nút bị tắt luôn kèm lý do;
  - toast không dùng cho lỗi chặn luồng;
  - WCAG 2.2 AA, chạy được ở 320px không cuộn ngang.

## Cross-Story Dependencies

- **Dựa trên phần đã ship:**
  - `markPaid` và thứ tự kiểm IPN (3.5–3.6), Đối soát bù (4.1);
  - hàng Cần xử lý, `OrderReview.refund`, `review-actions` (4.3–4.4);
  - `notices`/`status-banner` (2.5, Epic 4), `sellability` và trang công khai (2.10–2.11);
  - chuẩn CSV (6.3), doanh thu theo `paid_amount` (6.2);
  - `sheet_row_changed`, `removeMember`, `revokeSheetConnectionsOfGrantor`, `auth_revoked` (6.4–6.6);
  - `ticketing.checkIn`, `ScanResult` (`CANCELLED`, `VOIDED`), tra tay `parseLookupQuery`, luật link mời và thu hồi CTV (Epic 5);
  - Chuyển quyền Owner (2.14), TOTP và mã khôi phục (2.2).
- **Trong epic:**
  - 7.2 cần trạng thái hủy và luật thao tác mục `open` của 7.1;
  - 7.5 dùng lại danh sách hoàn tiền của 7.2;
  - `Dialog` khóa của 7.4 gọi `voidTickets` của 7.5;
  - mục Báo cáo của 7.4 đọc dữ liệu của 7.3;
  - 7.6 và 7.7 độc lập với các story khác.
- **Action item:**
  - E6-5 (đặc tả cột Đơn dùng chung CSV/Sheet/danh sách hoàn tiền) phải xong trước 7.2;
  - E6-1 và E6-2 làm trước lần kết nối Google Sheets thật đầu tiên, không chặn epic.
- **Mục hoãn giao cho epic** (`deferred-work.md`):
  - 7.1 phát `event_checkins_changed` trong cùng `tx` khi hủy. Lý do: tab Check-in và đỉnh Màn quét đang nối SSE thì không polling, nên giữ số k/N cũ;
  - 7.5 phát tín hiệu này khi vô hiệu Vé, cùng lý do;
  - 7.1 sửa câu chữ link mời ở tab Check-in của Sự kiện đã hủy, hiện ra "Đã hết hạn · Hết hạn lúc <thời điểm còn ở tương lai>";
  - 7.1 làm khớp luật "đã kết thúc" giữa web (`isEventEnded` bỏ qua `cancelled`) và api cho Sự kiện `cancelled` đã quá `effective_end_at`;
  - 7.1 chốt route CTV khi Sự kiện đã hủy (xem "Điểm spec phải chốt").
- **Epic sau:** Epic 9 làm sau Epic 5–8. Epic 7 và Epic 9 đều là điều kiện bắt buộc trước Closed Beta.
