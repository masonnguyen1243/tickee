# Epic 7 Context: Niềm tin, an toàn và vòng đời dữ liệu

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Epic 7 đóng các lỗ hổng niềm tin và nghĩa vụ dữ liệu, và phải xong trước Sự kiện thật đầu tiên. Đó là Sự kiện đầu tiên bán hoặc phát Vé cho người thật, có phí hay miễn phí. Tickee chưa có KYC, nên báo cáo, khóa và hủy Sự kiện bị khóa là lớp chống lừa đảo chính. NĐ 13/2023 thì đòi xóa dữ liệu và rút đồng ý theo yêu cầu. Story 7.1–7.4 đã ship: hủy Sự kiện, danh sách hoàn tiền, báo cáo, khóa/mở khóa. Ngày 12/12/2026 epic mở lại với hai story, cả hai do Quản trị Tingee thao tác. Ở 7.5, Quản trị Tingee hủy một Sự kiện lừa đảo đang bị khóa bằng đúng luồng hủy của 7.1: Vé quét ra đỏ, Người mua nhận email kèm hướng dẫn đòi tiền, Đơn vào danh sách hoàn tiền. Ở 7.6, Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý đã xác minh của Người mua (`buyer_record`) và Owner (`owner_account`). Dữ liệu cá nhân được ẩn danh ở mọi mô-đun, dữ liệu giao dịch giữ ở dạng tối thiểu. Làm 7.5 trước. 7.6 chờ Mason cùng pháp chế chốt kênh nhận yêu cầu (E7-2). Story 7.7 đóng, không làm, vì TOTP đã gỡ.

## Stories

- Story 7.1: Hủy Sự kiện *(đã xong)*
- Story 7.2: Danh sách hoàn tiền và đánh dấu "Đã hoàn tay" *(đã xong)*
- Story 7.3: Người mua báo cáo Sự kiện *(đã xong)*
- Story 7.4: Quản trị Tingee xem báo cáo và khóa/mở khóa *(đã xong)*
- Story 7.5: Quản trị Tingee hủy Sự kiện đang bị khóa
- Story 7.6: Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý
- Story 7.7: Quản trị Tingee đặt lại TOTP *(đóng 01/12/2026, không làm)*

## Requirements & Constraints

**Hủy Sự kiện đang bị khóa (7.5)**
- Thao tác chỉ có khi Sự kiện ở `published`/`hidden` và Sự kiện hoặc BTC của nó đang bị khóa. Nếu cả hai đều chưa khóa thì không có thao tác, Quản trị Tingee phải khóa trước (7.4).
- Lý do bắt buộc, không hoàn tác được. Gọi lại với Sự kiện đã `cancelled` → `409 EVENT_STATUS_CONFLICT`.
- Hệ quả giống hệt khi BTC hủy (7.1). Sau khi hủy, Sự kiện vẫn giữ trạng thái khóa.
- Lệnh hủy của BTC vẫn bị chặn khi Sự kiện hoặc BTC đang khóa (`409 EVENT_LOCKED`/`ORGANIZATION_LOCKED`). Phải có test cho ca này.
- Khóa không chặn hoàn tiền. Danh sách, CSV và "Đã hoàn tay" của 7.2 vẫn chạy trên Sự kiện đã hủy mà đang khóa. Có test `POST` "Đã hoàn tay" khi đang khóa.
- Quản trị Tingee tải được CSV danh sách hoàn tiền của Sự kiện từ `/admin`, cùng cột với CSV của BTC.
- Không có trạng thái `voided`. Gỡ mã `VOIDED` khỏi contracts và check-in. Quét hoặc tra tay Vé của Sự kiện này trả đỏ như 7.1.

**Xử lý yêu cầu dữ liệu (7.6)**
- Người dùng không tự xóa được. Màn đồng ý (`/dong-y`), trang chính sách dữ liệu và chân email Vé hiện cách gửi yêu cầu qua kênh liên hệ của Tingee, thay cho câu hứa tự làm được "bất kỳ lúc nào". Quy trình xác minh người yêu cầu (chủ email hoặc SĐT trên Đơn) ghi ở `docs/`.
- Tìm theo email hoặc SĐT, kết quả gồm `buyer_record` và `owner_account`, không có Tài khoản Thành viên (Owner xóa các tài khoản này theo FR-2). Mỗi bản ghi hiện: số Đơn, Vé còn hiệu lực của Sự kiện chưa diễn ra, Đơn `pending`, Đơn `review`, Đơn trong danh sách hoàn tiền chưa `refunded`.
- Từ chối khi người đó đang là Owner của một BTC ("Cần chuyển quyền Owner trước") hoặc còn Đơn `pending` ("Chờ Đơn đang thanh toán kết thúc").
- Còn Đơn `review`, hoặc Đơn chưa `refunded` trong danh sách hoàn tiền, thì vẫn cho xóa. Email và SĐT trên các Đơn đó được giữ tới khi Đơn `refunded` hoặc mục Cần xử lý đóng, rồi job ẩn danh chạy lại.
- Bắt buộc có lý do hoặc mã yêu cầu. Ở MVP, "Rút lại đồng ý" có hệ quả như xóa, và lưu thêm thời điểm rút đồng ý.
- Sau khi xóa:
  - Owner cũ không đăng nhập được nữa;
  - người đó không còn trong danh sách Đơn, CSV và Sheets của Sự kiện sắp diễn ra;
  - Vé đã phát vẫn check-in được bằng mã, nhưng không tra tay được;
  - mua lại bằng cùng email thì tạo `buyer_record` mới, không nối với dữ liệu cũ.
- Không xóa cứng Đơn, `payment_events`, `audit_events`. Giữ số tiền, mã Đơn và thời điểm.
- Test bắt buộc:
  - mỗi cột cá nhân trong danh mục đều có handler ẩn danh;
  - tra tay bằng chính giá trị ẩn danh không ra Vé.
- Thời hạn lưu dữ liệu Người mua nằm ngoài story này, chờ pháp chế.

**Riêng tư:** audit không chứa giá trị cá nhân. Log che SĐT và email.

## Technical Decisions

**Khu Quản trị Tingee**
- Route mới mang `@RequirePlatformAdmin` (cờ `platform_admin`, chỉ có trên `owner_account`) và **phải** nằm dưới `/v1/admin`.
  - `AdminIpMiddleware` giới hạn IP theo đường dẫn. Route đặt ngoài tiền tố này sẽ mất giới hạn IP mà không test nào báo, vì test kho route admin đã bị xóa (E7-4 khôi phục).
  - Route trong `flows` dùng `@Controller('admin')`, như `moderation.controller.ts`.
- Không còn step-up TOTP. 2FA đã gỡ ngày 01/12/2026. Quản trị Tingee chỉ có mật khẩu và giới hạn IP, SSO để sau. Chữ "step-up TOTP" trong AC 7.4 là chữ cũ. Mason quyết ở E7-4 sẽ thêm lớp bảo vệ khác hay chấp nhận rủi ro. Không dựng lại TOTP.
- Lệnh ghi bắt buộc header `Idempotency-Key` (UUID, không lưu), kiểm trước body, như lock/unlock. Chống trùng dựa vào trạng thái của đối tượng.
- Đọc chéo BTC chỉ đi qua `platformAdminScope`, và mỗi lần dùng ghi audit `platform_admin.read`. Gồm lượt tìm ở 7.6 và lượt tải CSV ở 7.5.

**Hủy Sự kiện bị khóa (`flows.cancelLockedEvent`)**
- Dùng chung các bước của `flows.cancelEvent`, không viết luồng thứ hai. Mọi bước chạy trong một `tx`:
  - khóa dòng Sự kiện `FOR UPDATE`, compare-and-set sang `cancelled`, ghi `cancelled_at`;
  - Đơn `pending` → `cancelled` (nhả chỗ);
  - Đơn `paid`/`review` → `cancelled` (`event_cancelled`), mục Cần xử lý `open` của các Đơn đó vẫn mở;
  - mọi Vé `valid`, kể cả đã check-in → `cancelled`;
  - enqueue `integration.sheet_row_changed` và job gốc `ordering.event-cancelled {eventId}`;
  - phát tín hiệu realtime, revalidate trang công khai, ghi audit.
- Chỉ khác `cancelEvent` ở mấy điểm:
  - bỏ bước kiểm khóa, và chỉ khi người gọi là Quản trị Tingee;
  - người làm là Quản trị Tingee, audit `event.cancelled` ghi kèm lý do;
  - ghi thêm một dòng `moderation_log` (bảng của `admin`).
- Tiền về sau khi hủy đi theo nhánh `event_cancelled` của `markPaid`, vì bước kiểm hủy đứng trước bước kiểm khóa. Mỗi khoản tiền thành một mục `event_cancelled`, không phát Vé. Đơn `expired` → `cancelled`.
- `Dialog` dùng cùng số liệu với `cancel-preview` của 7.1: số Vé `valid` và số Người mua nhận email. Route đọc số liệu cho admin cũng phải nằm dưới `/v1/admin`.
- Mã đỏ khi quét Vé của Sự kiện đã hủy hiện là `ScanInvalidReason.CANCELLED`, trong khi AC 7.5 viết `EVENT_CANCELLED`; spec 7.5 chốt tên. AD-27 vẫn liệt kê `cancel_reason = voided`, đó là chữ cũ.

**Danh sách hoàn tiền và CSV** (đã có từ 7.2)
- Danh sách là truy vấn động, mỗi khoản tiền một dòng. Phần 1: Đơn có `paid_amount` > 0, chưa `refunded`. Phần 2: mọi `review_item` còn `open` gắn Đơn của Sự kiện, mọi loại trừ `unmatched`; số tiền lấy từ `payment_events` của mục. Một khoản không bao giờ vào cả hai phần. `n` là số Đơn còn ít nhất một dòng.
- CSV gồm Người mua, SĐT, email, số tiền, mã Đơn, thời điểm thanh toán. File UTF-8 có BOM, chống CSV injection, mỗi lần xuất ghi audit.
- "Đã hoàn tay" ở phần 1 đi qua `OrderReview.refund`: compare-and-set `cancelled` → `refunded`, bắt buộc `Idempotency-Key`, enqueue Sheets trong cùng `tx`. Ở phần 2, dùng thao tác của hàng Cần xử lý.
- Tiền là `bigint` theo đồng, lấy từ `paid_amount` hoặc khoản tiền của mục, không lấy từ `total_amount`.

**Email**
- Mô-đun sở hữu nghiệp vụ kích hoạt email thì sở hữu mẫu, queue và handler. Email hủy thuộc `ordering`.
- Tên queue khai báo trong `packages/contracts`. Job enqueue bằng chính `tx`, payload chỉ chứa id. Handler idempotent, hết lượt retry thì vào dead-letter.
- Email khi Quản trị Tingee hủy:
  - nói Tingee đã hủy Sự kiện (không phải BTC), và Vé không còn dùng được;
  - hướng dẫn đòi lại tiền: liên hệ BTC qua kênh liên hệ của BTC; BTC không phản hồi thì liên hệ Tingee;
  - vẫn idempotent theo `(event, order)`.
- Payload chỉ có id, nên handler phải tự biết ai đã hủy. Spec 7.5 chốt cách đọc thông tin này.

**Xóa dữ liệu (`flows.deleteAccount`)**
- Gọi từ route dưới `/v1/admin`. Không có route tự xóa. Mọi bước chạy trong một `tx`:
  - `identity` vô hiệu đăng nhập và xóa mọi phiên;
  - thay `users.email` và SĐT bằng giá trị ẩn danh duy nhất, gỡ mọi dòng `accounts` ngay, không chờ job;
  - thu hồi `event_members` của người đó như `revokeEventMember`;
  - `integration.revokeSheetConnectionsOfGrantor` chuyển các kết nối người đó cấp sang `auth_revoked` (`grantor_removed`);
  - enqueue `<module>.anonymize_user` cho từng mô-đun có cột cá nhân;
  - audit ghi người làm, mã yêu cầu và loại yêu cầu (xóa hay rút đồng ý).
- Danh mục cột cá nhân của từng mô-đun khai báo trong `packages/contracts`. Mỗi handler chỉ ghi bảng của mô-đun mình, vd. `event_reports` thuộc `admin`, `payout_accounts` thuộc `organizer`.
- Ẩn danh tên, SĐT, email trên Đơn và Vé.
  - Giá trị ẩn danh của `orders.buyer_phone`/`buyer_email` phải là giá trị `parseLookupQuery` từ chối.
  - `ordering.anonymize_user` enqueue `integration.sheet_row_changed` bằng chính `tx` cho mọi Đơn nó ghi đè. Kết nối đang `auth_revoked` thì giữ dòng bẩn, ghi đè khi BTC kết nối lại.
- Cột cá nhân ngoài Đơn:
  - `event_reports.reporter_user_id`, `reporter_ip_hmac`: gỡ. Migration cho phép `NULL`, sửa `UPDATE_PROTECTED_COLUMNS`;
  - `event_reports.description`: ẩn danh;
  - `payout_accounts.created_by`, `account_name`, `account_last4` của các lần thử thất bại: xóa trắng;
  - id Quản trị Tingee trên `moderation_log`, `event_reports.closed_by`, `events.locked_by`, `organizations.locked_by`: giữ nguyên.
- Refresh token:
  - mọi lệnh chuyển `auth_revoked` (`invalid_grant`, người cấp thu hồi quyền, `grantor_removed`) xóa trắng `refresh_token` trong cùng UPDATE;
  - cột cho phép `NULL` khi và chỉ khi `status = 'auth_revoked'` (sửa CHECK của migration 0038);
  - migration xóa trắng token của các kết nối đang `auth_revoked`;
  - không gọi endpoint revoke của Google.
- Spec 7.6 phải chốt cách chạy lại job ẩn danh khi Đơn còn giữ liên hệ đóng lại (Đơn `refunded` hoặc mục Cần xử lý đóng).

**Audit**
- Ghi bằng `audit.record(tx, …)` trong cùng transaction, chỉ id và tên trường. `audit_events` chỉ cho INSERT.
- Bắt buộc cho: hủy Sự kiện bị khóa, xử lý yêu cầu xóa dữ liệu, mọi truy cập của Quản trị Tingee.
- Action mới đặt dạng `<đối tượng snake_case>.<động từ quá khứ>`, khai báo trong union `AuditAction`.

**Ranh giới mô-đun**
- `admin` sở hữu `event_reports`, `moderation_log` và các endpoint `/v1/admin/*`. Mô-đun này ghi dữ liệu của mô-đun khác qua service công khai. Luồng ghi chạm nhiều mô-đun nằm ở `flows`.
- Code đã có các cạnh `admin → event`, `admin → identity`, `flows → admin`, khai báo trong `module-graph.cjs` và kiểm bằng `lint:deps`. Spine chưa vẽ các cạnh này (E7-8). Cạnh mới cũng phải khai báo ở `module-graph.cjs`.

**Còn treo**
- Pháp chế chưa xác nhận hai điều: Quản trị Tingee làm thay người dùng là đủ, và ẩn danh mà giữ Vé hợp lệ theo mã là đủ. Thời hạn lưu dữ liệu cũng chưa chốt.
- Tingee chưa trả lời có API hủy link Gateway không. Hiện tiền về sau khi hủy được xử lý bằng mục `event_cancelled`.
- Chưa chốt doanh thu sau khi hủy, và có cho bỏ đánh dấu "Đã hoàn tay" không.
- Chưa chốt ai trực xử lý báo cáo và thời gian phản hồi.

## UX & Interaction Patterns

- `/admin` chạy trên desktop, dùng shadcn mặc định, trạng thái tối thiểu.
- **Hủy Sự kiện bị khóa:**
  - nút "Hủy Sự kiện" (`button-destructive`) ở chi tiết Sự kiện, chỉ hiện khi Sự kiện hoặc BTC đang bị khóa;
  - `Dialog` nêu số Vé sẽ bị hủy, số Người mua nhận email, không hoàn tác được, và bắt buộc ghi lý do;
  - chi tiết một BTC bị khóa liệt kê các Sự kiện `published`/`hidden` kèm số Vé `valid`, và hủy từng Sự kiện;
  - chi tiết Sự kiện có nút tải CSV danh sách hoàn tiền.
- **BTC thấy gì sau khi Quản trị Tingee hủy:**
  - giống 7.1: badge "Đã hủy", banner danger "Sự kiện đã hủy · {n} Đơn cần hoàn tiền" kèm "Xuất danh sách hoàn tiền";
  - thêm banner "Bị khóa", ưu tiên trước "Đã hủy". Hiện tối đa 2 banner, còn lại gộp "+N thông báo";
  - web chỉ ánh xạ `code` từ `notices` sang nội dung.
- **Yêu cầu dữ liệu:**
  - mục "Yêu cầu dữ liệu" ở `/admin`, tìm theo email hoặc SĐT;
  - trước khi xác nhận, `Dialog` liệt kê Vé còn hiệu lực và các Đơn còn giữ liên hệ (Đơn `review`, Đơn chờ hoàn tiền), và nói rõ hệ quả của "Rút lại đồng ý";
  - khi bị chặn thì báo rõ lý do.
- Trang Tài khoản không có thao tác tự xóa.
- **Ràng buộc chung:**
  - hành động phá hủy luôn qua `Dialog` nêu hậu quả cụ thể, không mở modal chồng modal;
  - nút gọi mạng hiện spinner và chặn bấm lặp; nút bị tắt luôn kèm lý do;
  - không dùng toast cho lỗi chặn luồng;
  - đạt WCAG 2.2 AA.

## Cross-Story Dependencies

- 7.5 dựa trên phần đã ship:
  - `flows.cancelEvent` và `cancel-preview` (7.1);
  - danh sách hoàn tiền, CSV, `OrderReview.refund` (7.2, 4.4);
  - khóa, `moderation_log` và trang chi tiết ở `/admin` (7.4);
  - `markPaid` và Đối soát bù (3.5–3.6, 4.1); chuẩn CSV (6.3).
- 7.6 dựa trên:
  - Chuyển quyền Owner (`acceptOwnershipTransfer`, 10.5);
  - Sheets: `sheet_row_changed`, `auth_revoked`, `grantor_removed` (6.5–6.6);
  - tra tay `parseLookupQuery` (Epic 5);
  - `event_reports` (7.3), `payout_accounts` (2.6);
  - đường xóa riêng của Tài khoản Thành viên (`deleteMemberAccount`, Epic 11).
- Thứ tự: làm 7.5 trước 7.6. Chỉ build 7.6 sau khi E7-2 chốt kênh liên hệ và pháp chế xác nhận cách Quản trị Tingee làm thay là đủ theo NĐ 13.
- Action item áp vào epic:
  - **E7-4** (đang mở): chọn lớp bảo vệ thay step-up cho khu Quản trị Tingee, khôi phục test kho route admin.
  - **E7-6** (làm trước story đầu tiên chạm lại file của Epic 7): sửa lỗi nhỏ và bổ sung test còn thiếu, gồm:
    - tiền về khi Sự kiện vừa hủy vừa khóa;
    - `POST` "Đã hoàn tay" khi đang khóa;
    - doanh thu của Sự kiện đã hủy;
    - rollback Sheet ở nhánh `settleEventCancelled`;
    - email hủy khi tiền về sau hủy chưa nêu số tiền.
  - **E7-7** (làm trước story đầu tiên chạm lại): gom các luật đang viết trùng, như điều kiện khóa (5 chỗ), luật dòng hoàn tiền phần 1, hủy Đơn vì Sự kiện hủy.
  - **E7-8**: đồng bộ AC 7.1–7.4 và đồ thị mô-đun trong spine.
