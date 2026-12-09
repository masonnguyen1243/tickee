---
title: 'Review rubric — cập nhật spine 09/12/2026 (Tài khoản Thành viên, Epic 11)'
date: '2026-12-09'
reviewer: 'Reviewer độc lập (rubric)'
target: 'ARCHITECTURE-SPINE.md (diff chưa commit, updated 2026-12-09)'
inputs:
  - sprint-change-proposal-2026-12-09-tai-khoan-thanh-vien-do-btc-tao.md (§3 M1–M12, §4.2)
  - prds/prd-tickee-2026-10-27/prd.md (bản chưa commit: FR-1, FR-2, FR-4, FR-26, FR-32, FR-38, §8)
  - code: apps/api, packages/contracts (đọc 09/12/2026)
scope: 'Chỉ các AD đã đổi: AD-10 (bảng mô-đun, bảng email), AD-14, AD-15, AD-19, AD-23, AD-24, AD-25, AD-26, AD-30, AD-31, ER, dòng Deferred SSO'
---

# Review rubric — spine 09/12/2026

## Kết luận

Bản cập nhật đi đúng hướng và phủ gần hết M1–M12 cùng các yêu cầu PRD. Nhưng có bốn chỗ chưa build được như đang viết:

- luật ân hạn neo vào một cột `cancelled_at` không có trong code;
- FK `users.organization_id` trái luật hướng phụ thuộc mà CI đang chạy;
- `ConsentGuard` hiện có sẽ chặn mọi request của Tài khoản Thành viên;
- thao tác của `identity` lên Tài khoản Thành viên thiếu luật phạm vi theo BTC và theo loại tài khoản.

Cần sửa các mục **high** trước khi tách story Epic 11.

Số liệu: 0 critical, 4 high, 9 medium, 9 low.

Dòng tham chiếu theo `ARCHITECTURE-SPINE.md` hiện tại (666 dòng).

---

## Findings

### F1 — high — Ân hạn neo vào `cancelled_at`, nhưng `events` không có cột này (L372, L242, L415)

- **Vấn đề:** AD-26 định nghĩa `accessEndsAt = min(effective_end_at, cancelled_at)`. Bảng `events` không có `cancelled_at` (`apps/api/src/modules/event/schema.ts`: chỉ có `status`, `effective_end_at`, `ended_manually_at`, `locked_at`…). AD-27 và AD-28 cũng không ghi mốc hủy. Migration ở AD-30 (L415) không thêm cột. `EventAccessResolver` hiện chỉ trả cờ `cancelled: event.status === 'cancelled'` (`event-access-resolver.impl.ts:28`).
- **Hệ quả:** Không tính được "30 ngày sau lúc hủy" (PRD FR-4 L237, D7). Người build sẽ tự chọn một trong ba cách: dùng `updated_at`, dùng `effective_end_at` (sai khi hủy trước khi diễn ra), hoặc tự thêm cột. Chọn sai thì Thành viên của Sự kiện bị hủy sớm giữ quyền tới 30 ngày sau ngày kết thúc dự kiến, có thể là nhiều tháng.
- **Đề xuất:**
  - Thêm `events.cancelled_at timestamptz`, đặt trong cùng UPDATE chuyển `cancelled` của `flows.cancelEvent`. Thêm CHECK `(status = 'cancelled') = (cancelled_at IS NOT NULL)`.
  - Ghi cột này vào AD-27, AD-28 và danh sách cột của migration AD-30.
  - Backfill Sự kiện đã hủy bằng thời điểm của audit `event.cancelled`, hoặc `now()` nếu staging chấp nhận.
  - `EventAccessResolver` trả `accessEndsAt` đã tính sẵn.

### F2 — high — FK `users.organization_id → organizations` trái hướng phụ thuộc mà CI đang kiểm (L297)

- **Vấn đề:** Spine viết "FK tới `organizations`, theo ngoại lệ khóa ngoại của AD-10". Nhưng ngoại lệ AD-10 chỉ cho `schema.ts` import `schema.ts` của mô-đun khác. Luật hướng (`module-direction-*`) vẫn áp cho mọi file, kể cả `schema.ts` (`apps/api/.dependency-cruiser.cjs:17-30`).
- Trong `apps/api/module-graph.cjs`, `identity: []` còn `organizer: ['identity', 'tingee']`. Vì vậy `identity/schema.ts` import `organizer/schema.ts` vừa bị dependency-cruiser chặn, vừa tạo vòng `organizer ↔ identity`.
- **Đề xuất:** Chọn một trong ba cách và ghi rõ ở AD-19:
  - (a) Cột `organization_id uuid` không FK. Toàn vẹn giữ bằng `flows.createMemberAccount` (đã khóa dòng BTC), cộng test. Đây là cùng kiểu `orders.user_id` đang dùng.
  - (b) FK chỉ khai báo bằng SQL tay trong migration, không qua Drizzle schema. Ghi rõ đây là ngoại lệ thứ hai.
  - (c) Đặt quan hệ tài khoản–BTC ở bảng do `organizer` sở hữu.

  Khuyên (a), vì xóa BTC đã đi bằng flow (AD-24 L343).

### F3 — high — `ConsentGuard` chặn Tài khoản Thành viên; danh sách cho phép thiếu `GET /v1/identity/me`; thứ tự guard sai với code (L358, L343)

- **Vấn đề 1:** Code có guard toàn cục số 2 `ConsentGuard` (`modules/identity/consent.guard.ts`). Session có `consented_at IS NULL` nhận `403 CONSENT_REQUIRED` ở mọi route, trừ `me`, `consent` và `sign-out`. `SignInResponse` trả `consentRequired`.
  - AD-24 L343 nói Tài khoản Thành viên "không rút đồng ý", còn PRD §8 cho Owner xác nhận thay. Spine không nói `member_account` qua `ConsentGuard` bằng cách nào.
  - Nếu không xử lý, mọi request của CTV bị `CONSENT_REQUIRED`. Nếu web tự gọi `POST /v1/identity/consent` thì lại trái §8.
- **Vấn đề 2:** Danh sách cho phép ở L358 (route có `:eventId`, route danh sách, `GET /v1/me/memberships`, đăng xuất) không có `GET /v1/identity/me`. Web cần route này để biết ai đang đăng nhập và đang ở loại tài khoản nào. Kiểu `Me` hiện không có `kind`, `username` hay `display_name`.
- **Vấn đề 3:** L358 ghi guard mới chạy "ngay sau `SessionGuard`". Code có thứ tự `SessionGuard` → `ConsentGuard` → `PlatformAdminGuard` → `PermissionGuard` (`permission.guard.ts:40`). Chèn ngay sau `SessionGuard` là đổi số thứ tự của cả chuỗi. Đặt sau `ConsentGuard` thì tài khoản bị khóa nhận `CONSENT_REQUIRED` thay vì `ACCOUNT_DISABLED`.
- **Đề xuất:**
  - Ghi ở AD-19 hoặc AD-26: `ConsentGuard` bỏ qua `kind = member_account`, vì đồng ý thay bằng xác nhận của Owner (xem F19). Không đặt `consented_at` giả.
  - Thêm `GET /v1/identity/me` vào danh sách cho phép, và thêm `kind`, `username`, `displayName` vào schema `Me`.
  - Ghi thứ tự guard đầy đủ: `SessionGuard` → `MemberAccountGuard` (khóa + danh sách cho phép) → `ConsentGuard` → `PlatformAdminGuard` → `PermissionGuard`.

### F4 — high — Thao tác của `identity` lên Tài khoản Thành viên thiếu luật phạm vi BTC và loại tài khoản (L407–L412, L373)

- **Vấn đề:** Khóa, mở khóa, đặt lại mật khẩu và gỡ tạm khóa được giao cho service của `identity`, kèm câu "mọi thao tác cần `members.manage`". `members.manage` chỉ chứng minh người gọi là Owner của `ctx.organizationId`, không nói gì về tài khoản đích.
  - Spine không bắt `users.organization_id = ctx.organizationId AND kind = 'member_account' AND deleted_at IS NULL`.
  - `users` cũng không nằm trong luật `orgScope` của AD-13, vì cột chỉ có ở một loại dòng.
- **Hệ quả:** Thiếu luật này thì Owner BTC A gọi `…/member-accounts/:userId/password` với id của một `owner_account`, hoặc của Tài khoản Thành viên BTC B, là chiếm được tài khoản.
- **Đề xuất:**
  - Ghi vào AD-30 một luật chung: mọi thao tác trên Tài khoản Thành viên tra đích bằng `(id, organization_id = ctx.organizationId, kind = 'member_account', deleted_at IS NULL)`. Không khớp → `404 MEMBER_ACCOUNT_NOT_FOUND`, một mã chung.
  - Thêm vào bộ test cách ly AD-13 lượt "Owner A thao tác trên tài khoản của BTC B và trên `owner_account`".

### F5 — medium — Khóa xóa session "lười" nên Mở khóa sớm làm session cũ sống lại; SSE đang mở không bị cắt (L409, L358)

- **Vấn đề:** PRD FR-2 L174 ghi "Khóa: đăng xuất mọi phiên". Spine chỉ xóa session khi session đó gửi request kế tiếp (M7 đã đổi có chủ đích để hiện được câu "Tài khoản đã bị khóa").
  - Owner khóa rồi mở khóa trước khi thiết bị kia gửi request thì session trên thiết bị đó còn nguyên. Như vậy khóa không đăng xuất phiên đó.
  - SSE đã mở trước khi khóa vẫn nhận tín hiệu (chỉ có loại tín hiệu, không có dữ liệu).
- **Đề xuất:** Giữ cách lười để hiện câu thông báo, nhưng thêm một mốc:
  - thêm `users.sessions_valid_after`, đặt khi Khóa;
  - guard từ chối session có `created_at < sessions_valid_after`;
  - Mở khóa không xóa mốc đó.

  Hoặc đơn giản hơn: Mở khóa xóa mọi session tạo trước lúc mở khóa. Ghi thêm: SSE kiểm lại session ở mỗi heartbeat, hoặc chấp nhận rủi ro và ghi lại.

### F6 — medium — `parseSignInIdentifier` theo thứ tự mới đẩy SĐT có một dấu chấm sang nhánh username (L299)

- **Vấn đề:** `ContactPhone` bỏ khoảng trắng, `.` và `-` trước khi kiểm (`contracts/src/organizer/organization.ts:19-22`). Vì vậy "0901.234567" hiện là SĐT hợp lệ.
  - Với thứ tự spine (có `.` và khớp `USERNAME` → username), chuỗi này khớp `USERNAME` (tiền tố "0901", tên "234567") và bị tra như tên đăng nhập. Owner không đăng nhập được bằng cách gõ SĐT đang dùng được.
  - Proposal M3 ghi "10 chữ số → SĐT", nhưng spine đổi thành "còn lại → SĐT".
  - Spine cũng không nói chuẩn hóa chữ hoa: "CLBABC.lan" không khớp regex chữ thường nên rơi về nhánh SĐT và trả lỗi chung.
- **Đề xuất:**
  - Thứ tự phân loại: `@` → email; khớp `ContactPhone` → SĐT; `trim().toLowerCase()` rồi khớp `USERNAME` → username.
  - Hoặc bắt tiền tố phải bắt đầu bằng chữ cái (`^[a-z][a-z0-9_-]{2,15}\.`), để không chuỗi số nào khớp. Nên làm cả hai.

### F7 — medium — Luật hết hạn từng quyền chưa đủ để guard và service cài đặt giống nhau (L372, L368, L370)

- **Vấn đề 1:** Code guard tính `held` = các quyền route cần mà dòng có, rồi chặn khi `held` chỉ gồm `checkin.*` (`permission.guard.ts:153-161`). Spine không nói:
  - lọc quyền hết hạn trước hay sau khi tính `held`;
  - mã nào thắng khi route nhận một trong nhiều quyền (vd. `orders.view | checkin.scan` của SSE check-in) và cả hai đã hết hạn (`EVENT_ENDED` hay `EVENT_ACCESS_EXPIRED`).
- **Vấn đề 2:** `EventAccessContext.permissions` (L368) không ghi "chỉ gồm quyền còn hạn" như `AccessContext` (L370). Service nào tự kiểm `ctx.permissions` sẽ thấy `checkin.*` đã hết.
- **Vấn đề 3:** "Gán, khôi phục hay thêm quyền mà quyền đó đã quá hạn → 409" chưa rõ khi tập quyền chỉ hết hạn một phần. Ví dụ: gán `manager` sau mốc kết thúc nhưng còn trong ân hạn thì từ chối cả tập hay bỏ `checkin.*`? PRD L239 chỉ nói "Gán vào Sự kiện đã quá thời hạn bị từ chối".
- **Đề xuất:** Viết lại thành ba bước:
  1. Resolver trả `livePermissions` = quyền của dòng trừ quyền đã hết hạn tại `now()`. `ctx.permissions` và `eventPermissions` chỉ chứa `livePermissions`.
  2. Guard: `held = required ∩ permissions`. Rỗng thì so với `required ∩ livePermissions`: rỗng vì hết hạn → `EVENT_ACCESS_EXPIRED`, hoặc `EVENT_ENDED` / `CHECKIN_EVENT_CANCELLED` nếu chỉ `checkin.*` từng khớp.
  3. Gán hoặc khôi phục: từ chối (409) khi mọi quyền trong tập đã hết hạn. Còn ít nhất một quyền sống thì ghi cả tập.

### F8 — medium — `checkers.manage` "gán lại" đổi được tập quyền của người khác (L373, L406, L422)

- **Vấn đề:** L406 viết "gán lại một tài khoản có dòng `revoked` = khôi phục với tập quyền mới". L373 cho `checkers.manage` gán bất kỳ Tài khoản Thành viên nào của BTC với bộ `scanner`.
  - Nếu tài khoản đó đang có dòng `revoked` với bộ `manager`, người có `checkers.manage` "gán" nó với `scanner`. Họ đã đổi tập quyền của một dòng không phải scanner, và khôi phục dòng mà họ không có quyền khôi phục.
  - Tương tự, gán tài khoản đang `active` với tập khác (L422 chỉ nói "cùng tập quyền") thì không rõ kết quả.
- **Đề xuất:** Ghi rõ ở AD-26/AD-30:
  - `checkers.manage` gán được khi tài khoản chưa có dòng ở Sự kiện đó, hoặc dòng có tập quyền đúng bằng `scanner`. Còn lại → `403 FORBIDDEN_ROLE`.
  - Với `members.manage`, gán tài khoản đang `active` mà khác tập quyền → `409 ALREADY_ASSIGNED` (dùng "sửa quyền").

### F9 — medium — Thành viên có `event.edit` trong ân hạn tự kéo dài quyền bằng cách dời giờ kết thúc (L372, L242)

- **Vấn đề:** Quyền tính theo `effective_end_at` hiện tại, nên "sửa giờ kết thúc dời theo". `assertEventWritable` chỉ chặn Sự kiện đã hủy hoặc bị khóa (`modules/event/write-guard.ts`), không chặn Sự kiện đã kết thúc (trừ khi `ended_manually_at`).
  - Một Thành viên có `event.edit` trong 30 ngày ân hạn dời ngày kết thúc thì quyền của chính họ sống lại, kể cả `checkin.*` của mọi CTV.
  - Điều này trái mục Prevents mới "quyền còn mãi sau khi Sự kiện xong" (L355).
- **Đề xuất:** Thêm luật: sau `effective_end_at`, chỉ Owner sửa được giờ hoặc ngày của Sự kiện (`409 EVENT_ALREADY_ENDED` cho người khác). Hoặc ghi rõ đây là rủi ro đã chấp nhận, có Mason duyệt.

### F10 — medium — "Chỉ Owner kết nối Google Sheets" chưa có điểm cưỡng chế; banner vẫn gửi người có `event.edit` (L328, L376)

- **Vấn đề:** Code hiện khai báo `@RequirePermission(Permission.EVENT_EDIT)` cho cả ba route kết nối (`modules/integration/sheet-connection.controller.ts:18,30,39`). Spine chỉ viết "chỉ Owner của BTC tạo", không nói route đổi sang quyền nào.
  - `NOTIFICATION_CATALOG.sheets_auth_revoked.permission = event.edit` (`contracts/src/notifications.ts:63-73`). Vì vậy banner "kết nối lại" vẫn tới Thành viên có `event.edit`, trong khi họ không kết nối được.
  - PRD FR-32 ghi "dashboard báo cho Owner kết nối lại".
- **Đề xuất:**
  - Ghi ở AD-23: route tạo, kết nối lại và ngắt kết nối khai báo một quyền cấp BTC (vd. `org.read` hoặc quyền mới `integrations.manage`). Guard nhánh "quyền cấp BTC có `:eventId`" đã hỗ trợ việc này. Quyết định riêng xem GET trạng thái kết nối có còn mở cho `event.edit` không.
  - Đổi `sheets_auth_revoked.permission` sang quyền cấp BTC.

### F11 — medium — Owner không gỡ được khóa theo IP; khu soát vé dùng chung IP (L299, L411)

- **Vấn đề:** `SIGN_IN_LIMITS.perIp = 30` lượt sai mỗi IP trong 15 phút. Ở cổng Sự kiện, nhiều CTV thường dùng chung một NAT hoặc wifi.
  - Chỉ cần 30 lượt sai từ IP đó (CTV gõ nhầm, hoặc người cố tình) là mọi lần đăng nhập mới bị chặn.
  - "Gỡ tạm khóa" (L411) chỉ xóa khóa `username:<tên>`. Danh sách của Owner hiện tài khoản "không bị khóa" mà CTV vẫn không vào được, nên PRD FR-2 L172 ("Owner gỡ khóa được ngay") không đạt ở ca này.
- **Đề xuất:** Ghi rủi ro và cách xử lý. Ví dụ:
  - lượt sai của nhánh username đếm IP theo `(ip, tiền tố BTC)`, hoặc nâng ngưỡng IP cho nhánh này;
  - hoặc màn hình của Owner hiện "bị chặn theo mạng, chờ X phút".

  Tối thiểu, ghi ở AD-19 rằng gỡ khóa không đụng khóa IP.

### F12 — medium — Session bị đánh cắp tạo được "cửa sau" lâu dài (L355, L377, L408, L410)

- **Vấn đề:** Mục Prevents của AD-26 vẫn nhắm tới session bị đánh cắp. Nhưng tạo Tài khoản Thành viên với bộ `manager`, và đặt lại mật khẩu Tài khoản Thành viên, đều không đòi xác nhận lại.
  - Kẻ cầm session Owner tạo một tài khoản riêng, hoặc đặt lại mật khẩu một tài khoản sẵn có. Sau khi Owner đổi mật khẩu (code chỉ hủy session của chính Owner), kẻ đó vẫn đọc được Đơn và dữ liệu cá nhân Người mua.
  - Danh sách thao tác nhạy cảm của PRD FR-1 L156 không có hai thao tác này. Đây là quyết định của PM, nhưng spine nên nói rõ.
- **Đề xuất:** Nêu lên PM/Mason:
  - thêm "tạo Tài khoản Thành viên" và "đặt lại mật khẩu Tài khoản Thành viên" vào danh sách xác nhận lại;
  - hoặc ghi vào AD-26 là rủi ro đã chấp nhận (R-13 mở rộng).

  Gợi ý thêm: đổi mật khẩu Owner thì hiện danh sách Tài khoản Thành viên tạo trong N ngày qua.

### F13 — medium — Danh sách cho phép cho `member_account` không cài đặt được đúng hướng mô-đun; luật cách ly chưa vào AD-13 (L358, AD-13 L235)

- **Vấn đề 1:** "route có `:eventId` thuộc BTC của nó" đòi guard của `identity` biết Sự kiện thuộc BTC nào. `identity` không được gọi `event` hay `event-access` (`module-graph.cjs`: `identity: []`).
- **Vấn đề 2:** Một danh sách route viết tay trong contracts dễ lệch khỏi controller.
- **Vấn đề 3:** Proposal §3 (rủi ro bảo mật) yêu cầu thêm lượt "Tài khoản Thành viên của BTC A gọi mọi route cấp BTC và mọi route của BTC B" vào bộ test cách ly. AD-13 chưa đổi.
- **Đề xuất:**
  - Guard của `identity` chỉ kiểm theo metadata: route có `@RequirePermission` toàn quyền cấp Sự kiện, hoặc có decorator `@MemberAccountAllowed()` (dùng cho `me`, `sign-out`, `memberships`).
  - Phần "đúng BTC" để `PermissionGuard` lo, cùng luật `event_members` ở AD-30 L406.
  - Thêm vào AD-13 các lượt test: `member_account` gọi mọi route không có decorator quyền (`/v1/me/*`, `/v1/identity/password`, `/v1/identity/reauth`, đăng ký) và nhận `403 FORBIDDEN_ROLE`; `member_account` BTC A gọi route của BTC B.

### F14 — low — Gửi lại lệnh tạo trả `409 USERNAME_TAKEN` cho chính tài khoản vừa tạo (L422)

- **Vấn đề:** Mạng chập chờn làm Owner thấy "tên đã được dùng" cho tài khoản mình vừa tạo xong. Owner dễ tạo thêm tài khoản thứ hai với tên khác.
- **Đề xuất:** Lệnh tạo trùng `username`, cùng BTC, cùng người tạo, trong vòng 5 phút → `200` trả tài khoản đã có. Hoặc trả `409 USERNAME_TAKEN` kèm `details.sameOrganization = true` để web chuyển sang tài khoản đó.

### F15 — low — Các câu cũ còn sót, giờ là bước chết hoặc lệch (L342, L375, L325, AD-18 L289)

- AD-24 L342: `flows.deleteAccount` "thu hồi mọi dòng `event_members` … gồm chuyển `auth_revoked` mọi kết nối Google Sheets người đó cấp". Tài khoản Tickee không còn là Thành viên Sự kiện. Owner phải chuyển quyền trước khi xóa, và lúc chuyển đã thu hồi Sheets. Cả hai bước là bước chết. PRD (proposal §4.1 FR-38) đã bỏ câu tương ứng.
- AD-26 L375: "xóa mọi dòng `event_members` của Owner mới" cũng là bước chết, vì `owner_account` không có dòng nào sau migration. Có thể giữ làm phòng thủ, nhưng nên ghi như vậy.
- AD-23 L325 vẫn Binds `deleteAccount`.
- AD-18 ví dụ `member.invited` đã lỗi thời.
- AD-30 L414 bỏ `event_member.joined|left`, nhưng `audit_events` chỉ cho INSERT. Union `AuditAction` phải giữ hai tên này cho dòng cũ, theo cùng lý do AD-18 nêu cho tên của 4.4–4.5.
- **Đề xuất:** Sửa câu chữ theo các ý trên. Thêm một dòng ở AD-30: "giữ `event_member.joined|left` trong `AuditAction` cho dòng lịch sử".

### F16 — low — Câu về người nhận thông báo tự mâu thuẫn và chưa lọc quyền hết hạn (L376, L53)

- **Vấn đề:** L376 mở đầu "Người nhận thông báo **và email** về một Sự kiện: Owner và Thành viên `active`…", rồi kết "Email chỉ gửi Owner". Read model "thành viên có quyền X" (L38) cũng chưa nói phải bỏ Thành viên đã quá `accessEndsAt` hoặc ân hạn, và tài khoản bị khóa hoặc đã xóa.
- **Đề xuất:** Viết lại: "Banner về một Sự kiện: Owner và Thành viên `active` còn hạn quyền đó (AD-26), tài khoản chưa khóa và chưa xóa. Email: chỉ Owner."

### F17 — low — Xác nhận lại và Owner nhiều BTC: lệch nhỏ với code (L377, L378, L375)

- `REAUTH_LOCKED` (429) có trong code (`contracts/src/errors.ts:30`) nhưng không có trong danh sách mã lỗi L378.
- Code chỉ đòi xác nhận lại khi đổi SĐT liên hệ làm **số đăng nhập** đổi thật. Owner nhiều BTC đổi số liên hệ thì không cần (`organizer.service.ts:195-206`). L377 ghi như luôn luôn cần.
- Code coi Owner nhiều BTC là "dữ liệu trước đợt này". Spine (L375) biến nó thành đường bình thường qua chuyển quyền, nhưng không nói SĐT liên hệ của BTC nhận về xử lý thế nào: PRD FR-1 coi nó là SĐT đăng nhập của Owner, và có unique `organizations_ready_contact_phone_key`.
- **Đề xuất:** Thêm `REAUTH_LOCKED` vào L378. Ghi điều kiện "khi số đăng nhập đổi". Thêm một câu: sau chuyển quyền, SĐT liên hệ giữ nguyên tới khi Owner mới tự đổi; khi Owner giữ nhiều BTC, số liên hệ tách khỏi số đăng nhập.

### F18 — low — Migration: chưa có backfill `users.kind`, thiếu CHECK cho bất biến, ASSUMPTION lệch với proposal (L415, L297, L379)

- **Vấn đề 1:** Không nói dòng `users` cũ thành loại gì. Các tài khoản tạo qua `register-invited` không có BTC nên không phải Owner, không phải Thành viên, cũng không phải người mua.
- **Vấn đề 2:** Bất biến "`member_account` ⇔ có `organization_id` và `username`, `phone IS NULL`" và "`platform_admin` chỉ trên `owner_account`" (L379) chưa có CHECK, chỉ là lời văn.
- **Vấn đề 3:** L415 ghi `[ASSUMPTION: M11, chờ Mason xác nhận]`, trong khi proposal M11 ghi "Mason xác nhận staging không có dữ liệu cần giữ".
- **Đề xuất:**
  - Backfill: có dòng `members` → `owner_account`; còn lại → `owner_account` không BTC (memberships rỗng), hoặc xóa nếu staging cho phép.
  - Thêm CHECK: `(kind = 'member_account') = (organization_id IS NOT NULL AND username IS NOT NULL)`, `kind <> 'member_account' OR phone IS NULL`, `NOT platform_admin OR kind = 'owner_account'`.
  - Sửa câu ASSUMPTION cho khớp proposal, hoặc ghi rõ vì sao vẫn chờ.

### F19 — low — Xác nhận của Owner (§8) chỉ là cờ trong body, không lưu lại; `display_name` trùng vai với `users.name` (L408, L297)

- **Vấn đề 1:** PRD §8 dùng xác nhận của Owner thay cho đồng ý NĐ 13. Thiếu cờ trả `400`, nhưng không có gì lưu lại để chứng minh sau này. Audit chỉ ghi tên trường.
- **Vấn đề 2:** `users` đã có cột `name` (Better Auth, đang để rỗng). Thêm `display_name` tạo hai cột cùng nghĩa.
- **Đề xuất:**
  - Lưu `users.member_notice_confirmed_at` và `…_by`, hoặc ghi audit `member_account.created` kèm `noticeConfirmed: true` (không phải dữ liệu cá nhân).
  - Dùng lại `users.name` làm tên hiển thị, hoặc ghi lý do tách.

### F20 — low — Owner đặt lại mật khẩu không gỡ tạm khóa; FR-1 "Quản trị đặt lại cho tài khoản không email" chưa có chỗ (L410, L300)

- **Vấn đề:** Đặt lại mật khẩu trong code luôn gọi `clearSignInLockouts`, để người tự khóa mình đăng nhập được ngay (`sign-in-rate-limit.ts:26-33`). L410 không nói Owner đặt lại mật khẩu thì cũng xóa khóa `username:`. PRD FR-1 L155 ("Tài khoản Tickee không có email phải nhờ Quản trị Tingee đặt lại", thủ công) không có trong AD-19.
- **Đề xuất:**
  - L410 thêm "và xóa bộ đếm đăng nhập của `username:<tên>`". Mở rộng `clearSignInLockouts` nhận `username`.
  - L300 thêm "Tài khoản Tickee không email: Quản trị Tingee đặt lại bằng CLI nội bộ (không có màn trong `/admin`)".

### F21 — low — "Cùng một lỗi chung" lệch với `SIGN_IN_LOCKED` (L299)

- **Vấn đề:** Khi đang khóa, code trả mã riêng `SIGN_IN_LOCKED` kèm `retryAfterSeconds` (`sign-in-rate-limit.ts:80-88`), không trả lỗi sai mật khẩu chung. Mã này không lộ tài khoản có tồn tại hay không, vì khóa theo chuỗi nhập vào. Nhưng câu "cùng một lỗi chung" dễ làm người build gộp hai mã.
- **Đề xuất:** "…cùng `INVALID_CREDENTIALS` khi sai, cùng `SIGN_IN_LOCKED` khi đang khóa, và tài khoản bị khóa hoặc đã xóa trả `INVALID_CREDENTIALS`."

### F22 — low — PRD FR-4 L241 vẫn ghi Quản trị Tingee "bắt buộc 2FA", spine ghi "chưa có 2FA" (L379, L633)

- **Vấn đề:** Hai tài liệu nói ngược nhau. Spine đúng với code. Dòng Deferred chỉ nói chờ SSO, không nói đây là lệch có chủ đích so với PRD.
- **Đề xuất:** Dòng Deferred ghi "lệch PRD FR-4 (2FA bắt buộc) tới khi có SSO; rủi ro: chỉ còn mật khẩu và giới hạn IP". Báo PM sửa câu PRD, hoặc đưa vào Câu hỏi mở.

---

## Phụ lục A — Đối chiếu M1–M12 và yêu cầu "lặng"

| Mục | Đã vào spine? | Chỗ | Ghi chú |
|---|---|---|---|
| M1 Chỉ Owner tạo, xóa, đặt lại mật khẩu | Có | L373, L407 | Thiếu phạm vi tài khoản đích (F4) |
| M2 Nghĩa của Quản lý CTV | Có | L373 | Lỗ hổng gán lại (F8) |
| M3 Định dạng tên đăng nhập | Có | L298–L299 | Thứ tự phân loại, chữ hoa (F6) |
| M4 Chỉ email cho Owner | Có | L53, L376 | Câu tự mâu thuẫn (F16) |
| M5 NĐ 13: chỉ tên hiển thị, Owner xác nhận | Một phần | L343, L408 | Không lưu bằng chứng; `ConsentGuard` (F3, F19) |
| M6 Xóa | Có | L412 | PRD thắng về Sheets: đúng |
| M7 Khóa | Có, đổi có chủ đích | L358, L409 | Mở khóa làm session sống lại (F5) |
| M8 Đặt lại mật khẩu | Có | L410 | Không gỡ khóa đăng nhập (F20) |
| M9 Chuyển quyền Owner | Có | L375 | — |
| M10 Owner BTC A làm ở BTC B bằng tài khoản riêng | Có (ngầm) | L406 | `user_id` phải là `member_account` cùng BTC |
| M11 Dọn dữ liệu cũ | Có | L415 | Backfill, ASSUMPTION lệch (F18) |
| M12 Giới hạn 200, tần suất tạo, bộ giới hạn đăng nhập | Có | L408, L299 | Khóa IP (F11) |
| Câu "Tài khoản đã bị khóa" giữa phiên | Có | L358 | F3 (thứ tự guard), F5 |
| Màn đến sau đăng nhập | Có | L378 | Bị F3 chặn (thiếu `me`, `kind`) |
| Owner đánh dấu xác nhận | Có (400) | L408 | Không lưu (F19) |
| Tên đăng nhập không dùng lại | Có | L298 | — |
| Tạm khóa không đăng xuất phiên | Có | L299 | — |
| Owner gỡ tạm khóa | Có | L411 | Không phủ khóa IP (F11) |
| Ân hạn 30 ngày neo vào mốc kết thúc hoặc lúc hủy | **Không cưỡng chế được** | L372 | Không có `cancelled_at` (F1) |
| Chỉ Owner kết nối Sheets (PRD FR-32) | Lời văn có, điểm cưỡng chế không | L328 | F10 |
| Người có Quản lý CTV chỉ thấy tên hiển thị và tên đăng nhập | Có | L373 | — |
| Tài khoản đã xóa biến khỏi danh sách BTC | Ngầm | L412 | Nên ghi `listMemberAccounts` lọc `deleted_at IS NULL` |

## Phụ lục B — Lời khẳng định về code đã kiểm

| Khẳng định | Kết quả |
|---|---|
| `SIGN_IN_LIMITS` 5 / 30 / 15 phút, khóa đếm `email:`/`phone:` | Khớp (`modules/identity/sign-in-rate-limit.ts:12-24`) |
| `REAUTH_TTL_SECONDS` 300, `REAUTH_MAX_FAILURES` 5, `REAUTH_LOCK_SECONDS` 900 | Khớp (`contracts/src/identity.ts:253-285`). Thiếu `REAUTH_LOCKED` (F17) |
| `PASSWORD_RESET_TTL_SECONDS` 300, `OTP_MAX_ATTEMPTS` 5 | Khớp |
| `Password` 8–128, chữ in hoa, ký tự đặc biệt | Khớp (`contracts/src/identity.ts:45-50`) |
| `parseSignInIdentifier` hiện chỉ có email/SĐT | Đúng; nhánh mới gây F6 |
| Địa chỉ nội bộ `u-<uuid>@…`, `realEmailOf` | Khớp (`modules/identity/internal-email.ts`) |
| Chuyển quyền Owner thu hồi Sheets của Owner cũ | Khớp (`flows/ownership-transfer.flow.ts`: `revokeSheetConnectionsOfGrantor`) |
| `stepUpAt`, TOTP không còn trong code | Khớp |
| Thứ tự guard | **Lệch** (F3) |
| FK chéo mô-đun qua ngoại lệ AD-10 | **Lệch** với dependency-cruiser (F2) |
| `events.cancelled_at` | **Không tồn tại** (F1) |
| Route Sheets chỉ Owner | **Lệch**: code đang dùng `event.edit` (F10) |
