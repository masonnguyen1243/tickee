# Epic 10 Context: Phân quyền theo Sự kiện

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Owner mời người vào từng Sự kiện với tập quyền tự chọn; người được mời chỉ thấy và thao tác đúng Sự kiện đó, trong đúng tập quyền. Vai Admin toàn BTC bị bỏ (cấp BTC chỉ còn Owner); CTV trở thành Thành viên Sự kiện chỉ có quyền Soát vé. Lý do: một tài khoản có nhiều BTC, mỗi BTC nhiều Sự kiện, nên giao việc một Sự kiện không được kéo theo cả BTC. Làm trước khi lên production vì chưa có dữ liệu thật, không cần chuyển đổi Admin hiện có.

**Lưu ý tài liệu lỗi thời:** tài liệu kế hoạch còn nhắc Closed Beta, 2FA/TOTP/`stepUpAt` và "Vé của tôi"; các phần này đã bị gỡ khỏi sản phẩm ngày 01/12/2026 (xem `spec-mua-ve-khong-dang-nhap-dashboard-btc-bo-closed-beta-2fa.md`). Story spec phải đối chiếu với mã hiện có (hình dạng context của guard, cơ chế "xác nhận lại", trang đích khi không còn Sự kiện nào) thay vì tin tài liệu.

## Stories

- Story 10.1: Nền quyền theo Sự kiện
- Story 10.2: Owner mời và quản lý Thành viên Sự kiện
- Story 10.3: Soát vé trên mô hình mới
- Story 10.4: Dashboard cho người được mời
- Story 10.5: Chuyển quyền Owner, thông báo và dọn mô hình cũ

## Requirements & Constraints

- Mỗi BTC có đúng một Owner; Owner có sẵn mọi quyền ở mọi Sự kiện. Chỉ Owner tạo Sự kiện, quản lý tài khoản nhận tiền (kể cả theo Sự kiện), Token, cài đặt BTC, mời/sửa quyền/thu hồi người có quyền ngoài Soát vé, chuyển quyền Owner.
- Thành viên Sự kiện: một dòng cho mỗi cặp (Sự kiện, tài khoản); một người ở hai Sự kiện có hai tập quyền độc lập. Với họ, Sự kiện khác cùng BTC và mọi dữ liệu cấp BTC giống như không tồn tại.
- Quyền cấp Sự kiện: `event.edit`, `event.lifecycle`, `orders.view`, `review_queue.handle`, `checkers.manage`, `checkin.scan` + `checkin.lookup` (luôn cấp cùng nhau). Bộ dựng sẵn: `scanner` (hai quyền `checkin.*`), `manager` (tất cả).
- Người có `checkers.manage` chỉ tạo link soát vé và thu hồi/khôi phục người có tập quyền nằm trong `scanner`; thành viên khác với họ là "không tồn tại". Không ai tự sửa quyền của mình; thành viên tự rời Sự kiện được.
- Lời mời email gắn đúng địa chỉ, dùng cho mọi bộ quyền; link chung chỉ cấp Soát vé. Người nhận bắt buộc có Tài khoản Tickee.
- Quyền Soát vé của người không phải Owner hết khi Sự kiện kết thúc hoặc bị hủy; các quyền khác không tự hết (sau Sự kiện vẫn cần xem Đơn, xử lý hoàn tiền).
- Người đã bị thu hồi không tự vào lại bằng bất kỳ lời mời hay link nào; chỉ "khôi phục" đưa họ về với tập quyền cũ.
- Tiêu chí thành công: Thành viên Sự kiện A không đọc/ghi được gì của Sự kiện B cùng BTC và không làm được gì ngoài tập quyền; API trả `403`, web ẩn mục tương ứng; bộ test cách ly trong CI chứng minh trên mọi route có decorator quyền.
- Thời gian phản hồi của route quét không được tăng so với trước epic.
- Không bỏ test cũ dùng vai Admin mà không có test thay (khoảng 87 file test/e2e có nhắc Admin).

## Technical Decisions

- **Mô-đun mới `event-access`** (global, như `ticketing`): sở hữu `event_members`, `event_invitations`, `checker_invites`, cài cổng `EventAccessResolver` và read model "thành viên của Sự kiện có quyền X". Phụ thuộc cho phép: `event-access → event`, `event-access → identity`, `checkin → event-access`; không vòng, dependency-cruiser kiểm. `checkin` không còn sở hữu lời mời hay danh sách CTV, chỉ gọi service công khai của `event-access`.
- **Quyền khai báo một lần trong `packages/contracts`**, hai nhóm rời nhau: cấp BTC (chỉ Owner: `org.read`, `events.create`, `members.manage`, `payout_account.manage`, `token.view`, `token.purchase`, `token_alert.manage`, `org_reports.view`) và cấp Sự kiện. `ROLE_PERMISSIONS` và vai `admin` bị bỏ; `events.manage` tách thành `events.create` / `event.edit` / `event.lifecycle`. API nhận và trả danh sách quyền, không lưu tên bộ.
- **Guard chọn nhánh theo tham số đường dẫn**, đọc lại mỗi request, không cache; không mô-đun nào tự truy vấn quyền:
  - Có `:eventId`: route phải khai báo quyền cấp Sự kiện. Owner qua; người khác cần dòng `active` có quyền đó. Sự kiện không tồn tại / không thuộc BTC / không có dòng → `403 NOT_A_MEMBER` (một mã, không lộ Sự kiện có thật); `revoked` → `403 EVENT_ACCESS_REVOKED`; thiếu quyền → `403 FORBIDDEN_ROLE`.
  - Chỉ `:orgId` + quyền cấp BTC: chỉ Owner.
  - Chỉ `:orgId` + quyền cấp Sự kiện (danh sách Sự kiện, Cần xử lý, thông báo trạng thái, SSE cấp BTC): thành viên qua khi có quyền ở ít nhất một Sự kiện; context mang bản đồ quyền theo Sự kiện.
- **Cách ly**: người không phải Owner luôn lọc thêm qua `eventScope(ctx, permission)`; với Owner hàm này không lọc gì, service không tự rẽ nhánh theo `isOwner`. Dòng thuộc BTC nhưng không gắn Sự kiện nào chỉ Owner thấy. Route cấp BTC trỏ tới đối tượng thuộc Sự kiện (vd. một mục Cần xử lý) đọc qua `eventScope` và trả mã "không tìm thấy" của chính route đó.
- **`event_members`** là nguồn duy nhất về quyền của người không phải Owner: unique `(event_id, user_id)`, `permissions` khác rỗng và chỉ gồm quyền cấp Sự kiện (CHECK), dòng `revoked` giữ lại. Ghi nhận cách vào (`email` | `link`).
- **Lời mời**: token 128 bit, DB chỉ lưu hash, hạn 7 ngày, mỗi `(Sự kiện, email)` tối đa một lời mời còn hiệu lực. Nhận khi đã `active` → hợp hai tập quyền. Link soát vé giữ luật cũ (một link hoạt động mỗi Sự kiện, hạn = min(7 ngày, mốc kết thúc)); người đã `active` nhận link thì không đổi gì.
- **Thu hồi, tự rời, mất `event.edit`** đi qua một flow dùng chung (`flows.revokeEventMember`): nếu người đó là người cấp quyền Google Sheets của Sự kiện thì kết nối chuyển `auth_revoked` trong cùng transaction.
- **Chuyển quyền Owner** theo email người nhận (không còn "chuyển cho Admin"): lời mời riêng thuộc `organizer`, mỗi BTC tối đa một lời mời hiệu lực; khi nhận, trong một transaction dưới khóa BTC: đổi dòng Owner, xóa mọi dòng `event_members` của Owner mới trong BTC; Owner cũ không còn quyền gì.
- **Thông báo**: danh mục thông báo khai báo một quyền thay cho danh sách vai; thông báo về một Sự kiện gửi Owner và thành viên `active` của đúng Sự kiện có quyền đó; thông báo cấp BTC chỉ gửi Owner. Banner trạng thái lọc cùng luật.
- **SSE**: tín hiệu Đơn cần `orders.view`; tín hiệu check-in cần `orders.view` hoặc `checkin.scan`; tín hiệu Cần xử lý chỉ đẩy cho Sự kiện mà người nhận có `review_queue.handle`.
- **Quy ước**: email gửi qua job enqueue trong cùng transaction; mọi thao tác thành viên ghi audit (email dạng đã che); mời, sửa quyền, thu hồi, khôi phục không nhận `Idempotency-Key`, lặp lại ở trạng thái đích trả `204`. `CHECKER_REVOKED` thay bằng `EVENT_ACCESS_REVOKED`; `FORBIDDEN_ROLE` giữ tên, nghĩa là thiếu quyền. `GET /v1/me/memberships` trả BTC mình là Owner và từng Sự kiện mình là thành viên `active` kèm tập quyền.
- **Migration hai nhịp** (tương thích ngược khi deploy): nhịp đầu thêm bảng và chép `checkers` sang `event_members` với bộ `scanner`; nhịp sau (story cuối) xóa `checkers`, dòng `members` vai `admin`, siết `members.role` chỉ còn `owner`, gỡ lời mời Admin. CI có kiểm tự động không còn chuỗi `admin` chỉ vai BTC (route và cờ Quản trị Tingee không tính).

## UX & Interaction Patterns

- Mục và tab không có quyền bị **ẩn**, không hiện rồi khóa. Hiện/ẩn suy ra từ quyền trong contracts và `GET /v1/me/memberships`, không viết tay theo vai; API vẫn là nơi chặn thật.
- Quyền theo tab của Sự kiện: Tổng quan, Đơn → Xem Đơn; Hạng vé, Form mua → Sửa Sự kiện; Check-in → Xem Đơn hoặc Quản lý CTV; Cài đặt → Sửa Sự kiện hoặc Vòng đời Sự kiện (nhóm Google Sheets theo Sửa, nhóm Ẩn/Kết thúc/Hủy theo Vòng đời, tài khoản nhận tiền chỉ Owner); Thành viên → chỉ Owner; Quét vé → Soát vé. Nút "Mở bán" cần Vòng đời Sự kiện.
- Cấp BTC, người không phải Owner chỉ thấy danh sách Sự kiện được giao và "Cần xử lý" (khi có quyền, badge đếm cùng phạm vi); không có nút "Tạo Sự kiện".
- Trang đích của người không là Owner: danh sách "Sự kiện được giao" nhóm theo BTC; một Sự kiện thì vào thẳng tab đầu tiên có quyền; chỉ có Soát vé thì vào thẳng Màn quét. BTC switcher thêm nhóm "Sự kiện được giao"; không có dashboard BTC cho người không phải Owner.
- Tab Thành viên (Owner) dùng mẫu `event-members`: form mời email + radio "Quản lý Sự kiện" · "Soát vé" · "Tùy chọn" (checkbox sáu quyền, Soát vé là một ô); danh sách thành viên và lời mời đang chờ. Chỉ dùng lại `Dialog`, `status-badge`, `empty-state`. Trang Thành viên cấp BTC thành bảng chỉ đọc "ai đang ở Sự kiện nào".
- Trang lời mời email xem trước tên Sự kiện, tên BTC, danh sách quyền trước khi đăng nhập; link sai/hết hạn/đã dùng/đã thu hồi dùng một thông báo chung, không lộ tên Sự kiện; sai email thì nêu email đã che.
- Mở thẳng URL thiếu quyền: `empty-state` riêng cho mục cấp BTC và cho tab Sự kiện, kèm nút về chỗ có quyền; Sự kiện không được giao hiện y hệt "Không tìm thấy Sự kiện".
- Bị thu hồi giữa phiên: `Dialog` báo hết quyền rồi về danh sách Sự kiện còn lại. Quyền bị sửa giữa phiên: tải lại điều hướng theo quyền mới, không `Dialog`. Owner cũ sau chuyển quyền thấy `Dialog` báo BTC đã có Owner mới.
- Thành viên Sự kiện không thấy banner cấp BTC; ở chỗ bị chặn họ thấy câu "Nhờ Owner…" thay cho nút hành động.

## Cross-Story Dependencies

- Thứ tự bắt buộc 10.1 → 10.5; mỗi story phải chạy được với các story trước. Epic làm sau Story 7.5, trước Story 7.6 và Epic 9.
- 10.1 là nền (contracts, guard, bảng, bộ test cách ly); mọi endpoint mới của story sau phải qua bộ cách ly đó. Sau 10.1, trang Thành viên cấp BTC tạm là `empty-state` cho tới khi 10.2 có tab Thành viên.
- 10.3 chuyển hẳn `checkin` sang `event-access`; 10.5 mới xóa bảng và mã cũ, nên chỉ chạy khi 10.1–10.4 đã lên.
- Thay một phần các story đã xong: mời Admin (2.4), chuyển quyền Owner (2.14), link và thu hồi CTV (5.1, 5.2, 5.6); luật Google Sheets khi người cấp bị gỡ (Epic 6) được giữ qua flow thu hồi mới. Story 7.6 (xóa tài khoản) dựa trên mô hình thành viên của epic này.
