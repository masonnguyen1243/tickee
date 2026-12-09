# Review đối kháng — ARCHITECTURE-SPINE, thay đổi 09/12/2026 (Tài khoản Thành viên)

- **Đối tượng:** `ARCHITECTURE-SPINE.md` (bản làm việc 09/12/2026, `git diff` so với `6d87c3c`).
- **Trọng tâm:** AD-19, AD-23, AD-24, AD-25, AD-26, AD-30, AD-31 và giao với AD-10, AD-12, AD-13, AD-14, AD-17, AD-18.
- **Cách làm:** dựng từng cặp đơn vị một tầng dưới (hai story, hoặc một story và mô-đun đã có) mà mỗi bên tuân đúng chữ của mọi AD nhưng ghép lại vẫn sai. Có đối chiếu code hiện có: `platform/realtime/realtime-hub.ts`, `modules/identity/consent.guard.ts`, `modules/identity/sign-in-rate-limit.ts`, `modules/identity/accounts.ts`.
- **Số dòng** là số dòng của file spine hiện tại.

**Kết luận:** chưa đủ để chia story. Có 5 lỗ mức Cao, chủ yếu ở ba chỗ. (1) Thu hồi quyền chỉ có hiệu lực ở request kế tiếp, nhưng SSE không có request kế tiếp. (2) Các kiểm tra chéo mô-đun (tài khoản chưa xóa, đúng BTC, đúng tiền tố) đọc qua read model mà không khóa, nên có đua. (3) Đường đăng nhập và các lệnh của Owner có những cửa phụ mà luật mới không đóng.

---

## Bảng tóm tắt

| # | Mức | Dòng | Tóm tắt |
| --- | --- | --- | --- |
| F1 | Cao | 263, 277, 358, 362, 409–412 | Stream SSE đang mở vẫn nhận tín hiệu sau khi tài khoản bị khóa, xóa, đặt lại mật khẩu, bị thu hồi hoặc hết hạn |
| F2 | Cao | 373, 377, 408, 410 | Session Owner bị đánh cắp tạo được Tài khoản Thành viên `manager` làm cửa hậu lâu dài và chiếm được tài khoản khác, không cần xác nhận lại |
| F3 | Cao | 406, 412 | Đua giữa xóa tài khoản và gán/khôi phục: tài khoản đã xóa vẫn có dòng `active` |
| F4 | Cao | 297, 299, 411 | `member_account` có email nội bộ nên đăng nhập được qua nhánh email: vượt bộ đếm `username:`, và "Gỡ tạm khóa" của Owner không gỡ hết |
| F5 | Cao | 235, 297, 407–412 | Bảng `users` (`organization_id` nullable) nằm ngoài AD-13: không có `orgScope`, bộ test cách ly không phủ, nên có thể có IDOR ở vòng đời tài khoản |
| F6 | Trung bình–Cao | 88, 358, 368 | Guard `identity` kiểm "`:eventId` thuộc BTC của nó" thì tạo vòng `identity → event`, và mã lỗi cho biết Sự kiện có tồn tại hay không |
| F7 | Trung bình | 299, 411 | Khóa theo IP (30 lượt sai) chặn cả đội CTV đang dùng chung mạng ở cổng soát vé; Owner không gỡ được |
| F8 | Trung bình | 362, 373, 375, 408 | Guard kiểm quyền rồi flow mới mở `tx`, nên Owner cũ (sau khi chuyển quyền) hoặc người vừa mất `checkers.manage` vẫn ghi được |
| F9 | Trung bình | 298, 408, 422 | Lệnh tạo không idempotent; `409 USERNAME_TAKEN` gộp ba nghĩa; hai BTC đặt trùng tiền tố cùng lúc ra 500 |
| F10 | Trung bình | 88, 298 | Không ai đảm bảo được tiền tố của `username` khớp `member_username_prefix` của BTC (`identity` không được đọc `organizer`) |
| F11 | Trung bình | 297, 415, 469 | Migration xóa dòng trong lúc bản cũ vẫn đang ghi; chưa nói mặc định và backfill của `users.kind` |
| F12 | Trung bình | 343, 358 | `ConsentGuard` đang chạy chặn mọi request của `member_account` chưa có `consentedAt`; danh sách route cho phép không có route đồng ý |
| F13 | Trung bình | 271, 370, 376 | Hết hạn, khóa tài khoản và "chỉ Owner" mỗi nơi áp một kiểu: thông báo, SSE `org_status_changed`, danh sách chọn |
| F14 | Trung bình | 372, 378, 299, 409 | Mã lỗi mơ hồ: `EVENT_ACCESS_EXPIRED` vừa 403 vừa 409; chữ "khóa" có ba nghĩa; `EVENT_ENDED` và `EVENT_ACCESS_EXPIRED` cho cùng một ca |
| F15 | Thấp–Trung bình | 242, 372 | Sửa giờ kết thúc làm quyền đã hết sống lại, trái mục Prevents của AD-14 |
| F16 | Thấp | 373 | Danh sách chọn không trả `userId`, nhưng lệnh gán cần định danh |
| F17 | Thấp | 248, 409, 412 | Chưa định nghĩa thời điểm có hiệu lực khi khóa hay thu hồi lúc đang có lượt quét chạy dở |
| F18 | Thấp | 342–343, 497 | `display_name`/`username` là dữ liệu cá nhân nhưng chưa có trong danh sách cột PII; log không che |
| F19 | Thấp | 375 | `acceptOwnershipTransfer` "xóa `event_members` của Owner mới" là luật chết; chưa nói `users.kind` được chuyển sang giá trị khác thế nào |
| F20 | Thấp | 408 (và `accounts.ts:68`) | Thứ tự khóa: `createMemberAccount` khóa dòng BTC trước rồi mới lấy khóa advisory của `identity` |

---

## Chi tiết

### F1 — Cao — Stream SSE không bị đóng khi mất quyền

- **Dòng:** 263 (AD-17: lọc theo phạm vi khi đăng ký), 277 (filter của hub cố định lúc mở stream), 358 (session của tài khoản bị khóa bị loại "ở request kế tiếp"), 362 ("đọc lại ở mỗi request, không cache"), 409–412 (khóa, đặt lại mật khẩu, xóa).
- **Cặp xung đột:**
  - Story "Khóa / Đặt lại mật khẩu / Xóa Tài khoản Thành viên" làm đúng AD-30: đặt `disabled_at` hoặc xóa session.
  - SSE `…/overview/live` (`reporting`) và hub làm đúng AD-17: kiểm phiên và quyền **lúc mở** stream. Trong code, `RealtimeHub.open(req, res, filter)` lưu `filter` suốt đời stream và không giữ `userId` hay `sessionId`.
  - Một stream SSE là một request kéo dài, nên không có "request kế tiếp". Tài khoản đã khóa hoặc xóa, Thành viên vừa bị thu hồi, hay quyền đã qua `accessEndsAt + 30 ngày` vẫn nhận `event_orders_changed`, `event_checkins_changed` và `org_review_items_changed` mãi. Heartbeat 25 giây và `resync` giữ stream sống, `retry:` lại mở lại stream.
  - Payload chỉ có `type`, nhưng nhịp tín hiệu vẫn lộ hoạt động bán và check-in theo thời gian thực. Điều này trái mục Prevents của AD-26 ("quyền còn mãi").
  - `AccessContext.eventPermissions` của SSE cấp BTC thực chất là một bản cache, trái câu "không cache" ở dòng 362.
- **Sửa (luật mới ở AD-17):**
  1. Mỗi đăng ký hub mang `userId`, `sessionId`, `organizationId` và `validUntil`. `validUntil` là mốc sớm nhất trong các mốc `accessEndsAt` / `accessEndsAt + MEMBER_GRACE_DAYS` của các quyền mà bộ lọc cần. Hub tự đóng stream khi tới `validUntil`.
  2. Thêm topic nội bộ `access_changed {userId, organizationId, eventId?}`, không đẩy ra client. Phát trong cùng `tx` ở mọi lệnh khóa, xóa, đặt lại mật khẩu, thu hồi, sửa quyền và `acceptOwnershipTransfer`. Hub nhận topic này thì đóng mọi stream của `userId` đó (khớp `eventId` nếu có). Client mở lại stream và gặp guard.
  3. Đặt trần đời stream (ví dụ 15 phút, cộng một khoảng ngẫu nhiên). Hết trần thì đóng, để guard chạy lại. Đây là lưới an toàn cho tín hiệu bị mất trong khoảng `LISTEN` đứt kết nối.
  4. Thêm vào bộ test cách ly (AD-13): mở stream, rồi khóa, xóa, thu hồi, chỉnh đồng hồ quá hạn; stream phải đóng trong vòng ≤ 1 giây (hoặc ≤ trần).

### F2 — Cao — Thao tác `members.manage` không cần xác nhận lại

- **Dòng:** 373 (`members.manage` tạo, đặt lại mật khẩu, gán quyền bất kỳ), 377 (danh sách thao tác nhạy cảm), 408, 410.
- **Cặp xung đột:**
  - AD-26 chỉ đòi xác nhận lại cho các thao tác về tiền và chuyển quyền Owner.
  - Story tạo Tài khoản Thành viên làm đúng chữ, không đòi `reauth_grants`.
  - Kẻ cầm session Owner bị đánh cắp tạo một tài khoản `x.helper` có bộ `manager` ở mọi Sự kiện, tự đặt mật khẩu. Sau đó Owner đổi mật khẩu và xóa session của mình, nhưng cửa hậu vẫn còn: không có email báo, không có màn nào nhắc.
  - "Đặt lại mật khẩu" một Tài khoản Thành viên có sẵn cũng chiếm được tài khoản đó.
  - Trước 09/12, mọi Thành viên đều tự giữ danh tính của mình (lời mời gửi tới email thật), nên mặt tấn công này chưa có.
- **Sửa:**
  - Thêm vào danh sách xác nhận lại ở dòng 377: tạo Tài khoản Thành viên, đặt lại mật khẩu Tài khoản Thành viên, gán hoặc sửa quyền làm tập quyền có thêm quyền ngoài `scanner`, mở khóa.
  - Cho phép một lần xác nhận lại phủ nhiều thao tác trong `REAUTH_TTL_SECONDS` cho riêng nhóm `members.manage`, để Owner tạo 20 tài khoản liền nhau mà không phải nhập lại mật khẩu 20 lần. Ghi rõ đây là ngoại lệ của luật "dùng một lần".
  - Thêm email tới Owner cho `member_account.created`, `member_account.password_reset` và lệnh gán `manager` (queue `organizer.notify-member-account-changed`, gom theo cửa sổ 5 phút).

### F3 — Cao — Đua giữa xóa tài khoản và gán/khôi phục

- **Dòng:** 406 ("`event-access` kiểm qua read model của `identity` khi ghi… không có FK chéo"), 412 (`deleteMemberAccount` thu hồi mọi dòng `event_members`).
- **Cặp xung đột (READ COMMITTED):**
  1. T1 (`flows.createOrRestoreEventMember`) đọc read model, thấy `deleted_at IS NULL`.
  2. T2 (`flows.deleteMemberAccount`) đặt `deleted_at`, rồi chạy `UPDATE event_members SET status='revoked' WHERE user_id=:u`. T2 không thấy dòng mà T1 chưa commit.
  3. T1 `INSERT`/`UPDATE … status='active'`, rồi commit.
  4. Kết quả: tài khoản đã xóa có dòng `active`. Mục Prevents của AD-30 ("tài khoản đã xóa vẫn còn quyền ở đâu đó") bị vi phạm.
  - Khóa tài khoản đi theo cùng mẫu với kiểm "chưa khóa", nếu sau này có luật cấm gán tài khoản đang khóa.
  - Đăng nhập vẫn bị chặn nên thiệt hại trực tiếp nhỏ. Nhưng dòng `active` này vẫn được đếm vào danh sách người nhận thông báo, vào danh sách thành viên, và vào `GET /v1/me/memberships` nếu có đường mở khóa sau này.
- **Sửa (luật mới ở AD-30):**
  - `identity` xuất `lockMemberAccount(tx, userId, organizationId, mode)`, chạy `SELECT … FOR SHARE` (khi gán, khôi phục, sửa quyền) hoặc `FOR UPDATE` (khi khóa, xóa), và ném `MEMBER_ACCOUNT_NOT_FOUND` / `ACCOUNT_DISABLED` theo trạng thái.
  - Mọi luồng ghi `event_members` nằm ở `flows` và gọi hàm này **trước** khi khóa dòng `event_members`.
  - Thứ tự khóa toàn cục: dòng `users` → dòng `event_members`.
  - Test đồng thời: chạy hai transaction xen nhau bằng barrier.

### F4 — Cao — Nhánh email nội bộ vượt bộ đếm `username:`

- **Dòng:** 297 (email nội bộ `u-<uuid>@…`), 299 (khóa đếm theo chuỗi `identifier`), 411 (Gỡ tạm khóa chỉ xóa khóa `username:<tên>`).
- **Cặp xung đột:**
  - Better Auth `emailAndPassword` tra user theo email. `parseSignInIdentifier` gặp `@` thì đi nhánh email.
  - Kẻ tấn công biết id của tài khoản (UUIDv7 lộ qua mọi response có `userId`, ví dụ danh sách thành viên) gửi `u-<uuid>@<domain nội bộ>` kèm mật khẩu và được thêm một ngân sách 5 lượt riêng theo khóa `email:`.
  - Theo code hiện có (`sign-in-rate-limit.ts:38–42`), "Gỡ tạm khóa" xóa theo `email`/`phone` của subject. Story mới chỉ thêm `username:`, nên khóa `email:` của email nội bộ không được gỡ, hoặc ngược lại.
  - Tổng quát hơn: giới hạn "5 lượt liên tiếp mỗi identifier" thực ra là 5 lượt **mỗi cách gọi tên** tài khoản. Tài khoản Tickee có email và SĐT nên đã có 10 lượt.
- **Sửa (AD-19):**
  1. Nhánh email từ chối mọi địa chỉ thuộc miền nội bộ, trước khi tra user, và trả lỗi chung.
  2. `member_account` chỉ đăng nhập được qua nhánh `username`. Kiểm `kind` sau khi tra user, trả lỗi chung.
  3. Khi đã tra ra user, đếm thêm theo `user:<id>` (ngưỡng 5) ngoài khóa theo identifier. Gỡ tạm khóa xóa mọi khóa của user đó.
  4. Kiểm khóa tài khoản hoặc đã xóa **trước** khi so mật khẩu, và đếm mọi lượt thất bại như nhau. Như vậy lỗi chung không trở thành chỗ dò mật khẩu đúng của tài khoản đang khóa.

### F5 — Cao — `users` nằm ngoài lưới cách ly AD-13

- **Dòng:** 235 ("Mọi bảng thuộc BTC có `organization_id NOT NULL`… qua `orgScope`"), 297 (`member_account` có `organization_id`, loại khác thì không), 407–412.
- **Cặp xung đột:**
  - `users` không phải "bảng thuộc BTC" theo định nghĩa của AD-13, vì `organization_id` nullable.
  - Story "Khóa / Đặt lại mật khẩu / Xóa" ở `identity` nhận `/v1/orgs/:orgId/member-accounts/:userId`. `PermissionGuard` xác nhận người gọi là Owner của `:orgId`, rồi `identity.disable(userId)` chạy `UPDATE users … WHERE id=:userId`. Câu này đúng chữ AD-30 nhưng không có `AND organization_id = :ctxOrg`.
  - Kết quả: Owner BTC A đặt lại được mật khẩu của Tài khoản Thành viên BTC B, rồi đăng nhập vào tài khoản đó.
  - Bộ test cách ly chỉ "đi qua mọi route có decorator quyền" và kiểm dữ liệu của "bảng thuộc BTC", nên không bắt được lỗi này.
- **Sửa:**
  - AD-13: nêu `users` với `kind = member_account` là dữ liệu BTC. Mọi lệnh đọc và ghi tài khoản Thành viên trong request đi qua `memberAccountScope(ctx)`, bắt buộc `organization_id = ctx.organizationId AND kind='member_account'`.
  - Thêm CHECK `(kind = 'member_account') = (organization_id IS NOT NULL)`.
  - Bộ test cách ly có lượt "Owner A gọi mọi route `member-accounts` với `userId` của B" (phải `404`) và "Owner A gán `userId` của B vào Sự kiện của A" (phải `404`/`409`, không lộ tài khoản có thật).

### F6 — Trung bình–Cao — Guard `identity` tạo vòng phụ thuộc và lộ Sự kiện có tồn tại

- **Dòng:** 88 (`organizer → identity`, `event → organizer`), 358 ("route có `:eventId` thuộc BTC của nó… route khác → `403 FORBIDDEN_ROLE`"), 368 ("`403 NOT_A_MEMBER` (một mã, không lộ Sự kiện có thật)").
- **Cặp xung đột:**
  - Guard của `identity` muốn biết `:eventId` thuộc BTC nào thì phải đọc `event`. Đồ thị có `event → organizer → identity`, nên thêm `identity → event` là vòng, và dependency-cruiser sẽ chặn.
  - Nếu người build tránh vòng bằng một truy vấn SQL thẳng, thì vi phạm AD-10.
  - Nếu guard trả `FORBIDDEN_ROLE` cho Sự kiện có thật của BTC khác, còn `PermissionGuard` trả `NOT_A_MEMBER` cho id không tồn tại, thì `member_account` dò được Sự kiện nào có thật.
  - `/v1/checkin/events/:eventId/…` không có `:orgId`, nên guard `identity` không có cách nào kiểm BTC mà không đọc `event`.
- **Sửa (AD-26):**
  - Guard `identity` chỉ kiểm theo **mẫu route** (danh sách cho phép trong contracts), cộng `:orgId == users.organization_id` khi route có `:orgId`.
  - Việc Sự kiện có thuộc BTC hay không chỉ do `PermissionGuard` kiểm qua `EventAccessResolver`, với một mã `NOT_A_MEMBER`.
  - Ghi rõ: guard `identity` không bao giờ đọc dữ liệu của mô-đun khác. Route ngoài danh sách cho phép trả `FORBIDDEN_ROLE` chỉ dựa trên mẫu route.

### F7 — Trung bình — Khóa theo IP chặn cả đội CTV ở cổng

- **Dòng:** 299 ("30 lượt sai mỗi IP, cửa sổ 15 phút"), 411.
- **Cặp xung đột:**
  - Tài khoản Thành viên được Owner phát hàng loạt, thường trên giấy. Đội CTV đăng nhập cùng lúc trước giờ mở cổng, cùng Wi-Fi của địa điểm hoặc cùng NAT của nhà mạng.
  - 30 lần gõ sai cộng lại (tên có dấu chấm, chữ hoa, mật khẩu có ký tự đặc biệt) khóa IP đó 15 phút cho **mọi** người, kể cả Owner.
  - "Gỡ tạm khóa" của Owner chỉ xóa khóa `username:`, không đụng khóa IP.
  - `checkers.manage` thấy mọi `username` của BTC (dòng 373), nên một người có quyền này cũng khóa được tài khoản của người khác.
- **Sửa (AD-19):**
  - Lượt sai của nhánh `username` không cộng vào bộ đếm IP chung. Thay vào đó dùng bộ đếm IP riêng cho nhánh `username` với ngưỡng cao hơn (ví dụ 100 lượt / 15 phút), vì không gian tên đã bị chặn theo tiền tố.
  - Chuẩn hóa `identifier` (trim, chữ thường) **trước** khi phân loại, để `ABC.Nam` không rơi sang nhánh SĐT.
  - Danh sách chọn của `checkers.manage` chỉ trả tài khoản chưa được gán, hoặc chỉ trả `display_name` (xem F16).

### F8 — Trung bình — Kiểm quyền của người thực hiện ở guard, ghi ở `tx` sau

- **Dòng:** 362, 373, 375, 408.
- **Cặp xung đột:**
  - `PermissionGuard` đọc quyền ở đầu request. Flow mở `tx` sau đó.
  - (a) Owner cũ bấm "Tạo tài khoản" đúng lúc người nhận bấm "Chấp nhận". `acceptOwnershipTransfer` commit trước. `createMemberAccount` khóa dòng BTC nhưng không kiểm lại `isOwner`, nên tạo được tài khoản dưới danh nghĩa Owner cũ.
  - (b) Owner thu hồi `checkers.manage` của M trong lúc M đang gán CTV: lệnh gán vẫn ghi.
- **Sửa (AD-25):**
  - Mọi flow ghi dữ liệu quyền (`createMemberAccount`, `deleteMemberAccount`, gán, sửa, thu hồi, khôi phục, khóa, đặt lại, gỡ khóa) kiểm lại quyền của **người thực hiện** trong `tx`. Owner kiểm qua `organizer.assertOwner(tx, orgId, userId)`, dòng `members` đọc `FOR SHARE`. Thành viên kiểm qua `event-access.assertPermission(tx, eventId, userId, perm)`, dòng `event_members` đọc `FOR SHARE`.
  - `acceptOwnershipTransfer` và thu hồi giữ `FOR UPDATE` trên đúng các dòng này.

### F9 — Trung bình — Lệnh tạo không idempotent; `USERNAME_TAKEN` gộp ba nghĩa

- **Dòng:** 298, 408, 422.
- **Cặp xung đột:**
  - AD-31 bỏ `Idempotency-Key`; gửi lại thì nhận `409 USERNAME_TAKEN`. Web không phân biệt được ba trường hợp: "lần trước đã thành công", "tên đã có người dùng", "tiền tố đã thuộc BTC khác".
  - Owner thấy lỗi, nghĩ là chưa tạo được, đổi tên rồi tạo lại. Kết quả là một tài khoản mồ côi có mật khẩu Owner đã gõ, ăn vào trần 200 và không ai biết.
  - Hai BTC cùng chọn tiền tố `hoianfest` cùng lúc: mỗi bên chỉ khóa dòng BTC của mình, nên unique trên `organizations.member_username_prefix` vỡ ở lúc commit. Spec không ánh xạ lỗi này, nên ra 500.
  - Không nói body gửi `username` đầy đủ hay chỉ phần `tên` cộng `prefix` (lần đầu). Story web và story api sẽ chọn khác nhau.
- **Sửa:**
  - Lệnh tạo nhận `Idempotency-Key` và lưu khóa trên `users.creation_idempotency_key` (unique theo `organization_id`). Gửi lại cùng khóa thì trả tài khoản đã tạo (`200`, không trả mật khẩu).
  - Tách mã lỗi: `USERNAME_TAKEN` (tên trong BTC đã có, tính cả tài khoản đã xóa) và `USERNAME_PREFIX_TAKEN`. Bắt lỗi unique của tiền tố và đổi thành `USERNAME_PREFIX_TAKEN`.
  - Contracts chốt body: `{ name, prefix? }`. `prefix` bắt buộc khi BTC chưa có tiền tố; khi đã có mà gửi khác thì `409 USERNAME_PREFIX_LOCKED`.

### F10 — Trung bình — Tiền tố của `username` không có chủ

- **Dòng:** 88 (`organizer → identity`, nên `identity` không đọc được `organizer`), 298.
- **Cặp xung đột:**
  - `identity.createMemberAccount(tx, {organizationId, username})` đúng chữ AD-10: chỉ ghi bảng của mình. Nhưng nó không kiểm được `username` có bắt đầu bằng tiền tố của đúng BTC đó, vì đọc `organizer` sẽ tạo vòng.
  - Mọi lời gọi khác ngoài `flows` (script admin, seed, story sau) có thể tạo `hoianfest.x` thuộc BTC khác. Đăng nhập theo tiền tố sẽ chỉ sai BTC.
- **Sửa (AD-19, dùng ngoại lệ khóa ngoại của AD-10):**
  - Thêm cột `users.username_prefix`, cộng CHECK `username LIKE username_prefix || '.%'`.
  - Thêm FK ghép `(organization_id, username_prefix) → organizations(id, member_username_prefix)`, kèm unique `(id, member_username_prefix)`.
  - Ràng buộc nằm ở DB, nên không mô-đun nào phải đọc chéo.

### F11 — Trung bình — Migration không tương thích ngược thật

- **Dòng:** 297, 415, 469 (AD-36: migrate trước, bản cũ còn chạy).
- **Cặp xung đột:**
  - Ở phiên bản 1, migration xóa mọi `event_members` không phải `member_account` (tức là toàn bộ, vì chưa có `member_account` nào) và mọi `sheet_connections` của người không phải Owner. Trong lúc đó, `api` cũ vẫn chạy luồng nhận lời mời (`acceptEventInvitation`, `acceptCheckerInvite`) và kết nối Sheets của Thành viên, nên tạo lại đúng các dòng vừa bị xóa.
  - `api` cũ đăng ký người dùng mà không biết `users.kind`: cột cần `DEFAULT` hoặc nullable, nhưng spec không nói.
  - Xóa `sheet_connections` thẳng bằng migration bỏ qua đường `auth_revoked` của AD-23. Owner không thấy banner, Sheet trong Drive của Thành viên tiếp tục giữ dữ liệu người mua.
- **Sửa (AD-30):**
  - Phiên bản 1: thêm cột với `kind DEFAULT 'owner_account'` (nói rõ backfill: user có dòng `members` → `owner_account`, còn lại → `buyer_record` hoặc giá trị đúng theo định nghĩa ở F19). Code mới bỏ qua dòng `event_members` của người không phải `member_account` ở `EventAccessResolver`.
  - Phiên bản 2, sau khi bản cũ đã thoát hết: xóa dòng, bỏ bảng lời mời.
  - Kết nối Sheets của người không phải Owner đi qua `auth_revoked` (`grantor_removed`) bằng một job một lần, không xóa thẳng.

### F12 — Trung bình — `ConsentGuard` và danh sách cho phép của `member_account`

- **Dòng:** 343 ("không rút đồng ý"), 358 (danh sách cho phép: route Sự kiện, `GET /v1/me/memberships`, đăng xuất).
- **Cặp xung đột:**
  - `ConsentGuard` (guard toàn cục số 2, `consent.guard.ts`) trả `403 CONSENT_REQUIRED` khi `consentedAt` rỗng.
  - Spec không nói ai đồng ý thay cho `member_account`. Nếu tài khoản tạo ra với `consented_at` rỗng, thì route `consent` không nằm trong danh sách cho phép, nên tài khoản bị kẹt. Nếu Owner "đồng ý thay", thì việc này cần cơ sở pháp lý theo NĐ 13.
- **Sửa (AD-19/AD-24):**
  - Chốt một trong hai cách. (a) Tài khoản Thành viên tự đồng ý ở lần đăng nhập đầu: thêm `POST /v1/identity/consent` và `GET /v1/identity/me` vào danh sách cho phép. (b) Tài khoản Thành viên được miễn, cơ sở là cờ Owner xác nhận (§8 PRD): ghi `consent_basis = 'owner_attested'`.
  - Ghi `[ASSUMPTION]` chờ pháp chế.

### F13 — Trung bình — Hết hạn, khóa tài khoản và "chỉ Owner" không áp đồng nhất

- **Dòng:** 271 (`org_status_changed`: "Thành viên BTC"), 370 ("chỉ gồm quyền còn hạn"), 376 (người nhận thông báo: "Thành viên `active`", không nói còn hạn hay tài khoản chưa khóa).
- **Cặp xung đột:**
  - Guard lọc quyền theo hạn, nhưng read model người nhận thông báo của `event-access` chỉ lọc `status='active'`. Thành viên đã quá ân hạn, hoặc tài khoản đang khóa, vẫn được đếm là người nhận.
  - "Thành viên BTC" ở dòng 271 không còn khái niệm tương ứng. Nếu hiểu là mọi `member_account` của BTC, thì Tài khoản Thành viên nhận tín hiệu trạng thái cấp BTC, trái với "Thông báo cấp BTC chỉ gửi Owner" (dòng 376).
- **Sửa:**
  - `event-access` xuất **một** hàm `effectivePermissions(row, event, now)` (gộp `status`, `accessEndsAt`, ân hạn và `disabled_at` qua read model của `identity`). Guard, `memberships`, người nhận thông báo, bộ lọc SSE và danh sách thành viên đều dùng hàm này.
  - Dòng 271 sửa thành "Owner; Thành viên Sự kiện chỉ nhận khi `eventId` thuộc Sự kiện được giao còn hạn".

### F14 — Trung bình — Mã lỗi và thuật ngữ mơ hồ

- **Dòng:** 299, 372, 378, 409.
- **Vấn đề:**
  - `EVENT_ACCESS_EXPIRED` dùng cho cả `403` (khi request) lẫn `409` (khi gán). Trong khi đó, gán bộ `scanner` sau khi Sự kiện kết thúc trả `409 EVENT_ACCESS_EXPIRED`, nhưng lúc request thì cùng quyền đó trả `403 EVENT_ENDED`. Web ánh xạ theo `code` sẽ hiện sai.
  - Chữ "khóa" có ba nghĩa: `disabled_at` (dòng 409), tạm khóa đăng nhập (`sign_in_locks`), và `locked_at` của Sự kiện hoặc BTC (AD-27). Dòng 299 "Tài khoản bị khóa" đọc được theo cả hai nghĩa đầu.
- **Sửa:**
  - Đổi mã khi gán thành `409 EVENT_ACCESS_WINDOW_CLOSED`, kèm `details.permission`.
  - Thuật ngữ: "Vô hiệu hóa" cho `disabled_at` (`member_account.disabled`), "tạm khóa đăng nhập" cho `sign_in_locks`, giữ "khóa" cho `locked_at`. Thêm vào bảng Thuật ngữ trong code.
  - Nói rõ: BTC bị khóa (`organizations.locked_at`) thì Tài khoản Thành viên được làm gì (hiện spec không nói).

### F15 — Thấp–Trung bình — Sửa giờ làm quyền đã hết sống lại

- **Dòng:** 242, 372 ("Tính tại request, nên sửa giờ kết thúc dời theo").
- **Vấn đề:** Sự kiện kết thúc tự nhiên (không qua "Kết thúc" sớm), Owner sửa `ends_at` sau đó. Mọi Thành viên, kể cả CTV đã hết `checkin.*`, có lại quyền mà không có audit `event_member.*` nào. Điều này trái mục Prevents của AD-14.
- **Sửa:** Hoặc cấm sửa giờ khi Sự kiện đã quá `effective_end_at` (`409 EVENT_ENDED`); hoặc khi sửa làm `effective_end_at` lùi qua `now()`, ghi audit `event.access_window_extended` và báo Owner rằng N Thành viên có quyền trở lại.

### F16 — Thấp — Danh sách chọn và lệnh gán không cùng một định danh

- **Dòng:** 373 ("danh sách chọn chỉ trả `display_name` và `username`").
- **Vấn đề:** Story của lệnh gán nhận `userId`, còn story danh sách chọn không trả `userId`.
- **Sửa:** Lệnh gán nhận `username`. Server tra `username` trong `memberAccountScope` (F5); lạ hoặc thuộc BTC khác thì trả `404 MEMBER_ACCOUNT_NOT_FOUND`. Ghi vào contracts.

### F17 — Thấp — Thời điểm có hiệu lực khi đang có lượt quét

- **Dòng:** 248, 409, 412.
- **Vấn đề:** Khóa hoặc thu hồi xen vào giữa lúc guard đã cho qua và lúc `ticketing.checkIn` UPDATE. Lượt quét vẫn ghi `checked_in_by` là người vừa mất quyền. Chấp nhận được, nhưng spec cần chốt để story test không mỗi bên kỳ vọng một kiểu.
- **Sửa:** Ghi ở AD-26: "Thời điểm có hiệu lực của khóa, thu hồi và hết hạn là lúc guard chạy; request đã qua guard chạy tới hết". Hoặc nếu muốn chặt hơn: `flows.scanTicket` đọc `event_members` `FOR SHARE` trong `tx` (F8).

### F18 — Thấp — `display_name` và `username` là dữ liệu cá nhân

- **Dòng:** 342–343, 497.
- **Vấn đề:** Tên thật thường nằm trong `display_name` và cả `username` (`abc.nguyenvana`). Hai cột này chưa có trong danh sách cột PII ở contracts, và log không che `identifier` của nhánh `username`. Khi tài khoản bị xóa, tên vẫn giữ vĩnh viễn mà chưa có cơ sở.
- **Sửa:** Thêm hai cột vào danh sách PII của `identity`. Log che `identifier` mọi nhánh. Thêm câu hỏi pháp chế vào Open Questions: giữ tên trong lịch sử check-in sau khi xóa tài khoản có cần ẩn danh sau một thời hạn không.

### F19 — Thấp — Luật chết và vòng đời của `users.kind`

- **Dòng:** 375, 297.
- **Vấn đề:**
  - Owner mới bắt buộc là `owner_account`. `event_members` chỉ nhận `member_account`. Vì vậy câu "xóa mọi dòng `event_members` của Owner mới" không bao giờ có dòng nào để xóa.
  - Spec không nói `buyer_record` → `owner_account` xảy ra khi nào: đăng ký có tạo BTC không, người mua có nhận chuyển quyền Owner được không. Cũng không nói ai được ghi `kind` và chuyển nào hợp lệ.
- **Sửa:** Bỏ câu ở dòng 375 (hoặc giữ làm phòng thủ và ghi rõ là vậy). Thêm vào AD-19: `kind` chỉ `identity` ghi; `member_account` không bao giờ đổi `kind`; liệt kê các chuyển hợp lệ khác.

### F20 — Thấp — Thứ tự khóa trong `createMemberAccount`

- **Dòng:** 408. Code: `accounts.ts:68` quy ước khóa advisory (SĐT → email) **trước** mọi khóa dòng.
- **Vấn đề:** `createMemberAccount` khóa dòng BTC (để đếm trần 200) rồi gọi `identity` tạo user. Nếu `identity` lấy khóa advisory `account-email:` hoặc một khóa `username:` mới, thì thứ tự bị đảo so với quy ước. Hiện chưa có cặp deadlock cụ thể, vì email nội bộ là duy nhất.
- **Sửa:** AD-30 ghi rõ thứ tự khóa của flow tạo: khóa advisory `username:<username>` → dòng `organizations` `FOR UPDATE` → INSERT `users`. Kiểm bằng test đồng thời.

---

## Trả lời các câu hỏi về quyền sở hữu

- `users.kind`: chỉ `identity` ghi. Hiện chưa có luật nào về giá trị nào được chuyển sang giá trị nào, và chưa nói mặc định khi migration chạy (F11, F19).
- `organizations.member_username_prefix`: `organizer` sở hữu, `flows.createMemberAccount` ghi qua service của `organizer`. Không có ràng buộc nào giữ nó khớp với `users.username` (F10). Đặt trùng giữa hai BTC chưa có mã lỗi (F9).
- `sign_in_locks` / `sign_in_attempts`: chỉ `identity` ghi. Khóa đếm theo chuỗi identifier nên một tài khoản có nhiều khóa, và Owner chỉ gỡ được một phần (F4, F7).
- **Vòng phụ thuộc:** `event-access → identity` hợp lệ. `identity → event` (F6) và `identity → organizer` (F10) sẽ thành vòng nếu story làm theo chữ. Sửa bằng ràng buộc DB và chuyển việc kiểm BTC sang `PermissionGuard`.
- **SSE (AD-17):** có. Tài khoản bị khóa, bị xóa, bị thu hồi hoặc hết hạn đều tiếp tục nhận tín hiệu trên stream đang mở, vô thời hạn (F1).
