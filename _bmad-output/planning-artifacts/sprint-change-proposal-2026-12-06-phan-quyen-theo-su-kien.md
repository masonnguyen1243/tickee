---
title: 'Sprint Change Proposal: phân quyền theo từng Sự kiện, gộp Admin và CTV thành Thành viên Sự kiện'
date: '2026-12-06'
author: 'Mason (duyệt) · Developer agent (soạn)'
status: 'approved'
scope: 'major'
trigger_story: 'không có (yêu cầu mới từ phía sản phẩm)'
---

# Sprint Change Proposal: phân quyền theo từng Sự kiện

## 1. Tóm tắt vấn đề

**Thay đổi (Mason, 05–06/12/2026):** một Tài khoản Tickee tạo được nhiều BTC, mỗi BTC có nhiều Sự kiện. Mô hình hiện tại cấp quyền Admin theo cả BTC, nên người được mời để lo một Sự kiện thấy và sửa được mọi Sự kiện khác của BTC. Mason muốn:

- Không cấp quyền theo BTC nữa. Quyền được cấp theo **từng Sự kiện**.
- Người được mời (qua email hoặc link) chỉ nắm đúng những quyền được phân trên **một Sự kiện**, không thấy Sự kiện khác, không sửa, thêm hay xóa những gì Chủ sự kiện không cho phép.
- CTV soát vé vẫn dùng Tài khoản Tickee do chính họ tạo.

**Phân loại:** yêu cầu mới từ phía sản phẩm. Không story nào đang làm phát hiện ra vấn đề này.

**Bằng chứng từ mã hiện tại (đọc 05/12/2026):**

- `members(organization_id, user_id, role)` chỉ có `owner` và `admin`, không có cột Sự kiện (`apps/api/src/modules/organizer/schema.ts`).
- `PermissionGuard` ở route `/v1/orgs/:orgId/…` chỉ tra vai trong BTC; `assignedEventIds` của thành viên BTC luôn là `[]` và không lọc gì (`apps/api/src/platform/access/permission.guard.ts`).
- Chỉ CTV (`checkers(event_id, user_id, status)`) được gắn theo Sự kiện, với đúng hai quyền `checkin.scan` và `checkin.lookup`.

**Lưu ý về tài liệu gốc:** PRD, kiến trúc và UX chưa phản ánh thay đổi ngày 01/12/2026 (bỏ Closed Beta, bỏ 2FA, mua Vé không đăng nhập, gỡ mục Token khỏi sidebar, thêm Tổng quan và Đơn hàng cấp BTC; spec `implementation-artifacts/spec-mua-ve-khong-dang-nhap-dashboard-btc-bo-closed-beta-2fa.md`) và Master Merchant (02/12/2026). Các đoạn OLD ở §4 trích nguyên văn tài liệu hiện có; khi cập nhật, PM và Architect đối chiếu thêm hai thay đổi đó.

**Quyết định Mason đã chốt (06/12/2026):**

| # | Quyết định |
|---|---|
| Q1 | Bỏ hẳn vai Admin toàn BTC. Cấp BTC chỉ còn Owner. |
| Q2 | Chưa có dữ liệu production, không cần chuyển đổi Admin hiện có. Migration xóa dòng `members` vai `admin` ở dev/staging. |
| Q3 | Người được mời chỉ mời tiếp được CTV soát vé (khi có quyền "Quản lý CTV"). Mời người có quyền quản lý là việc của Owner. |
| Q4 | CTV bắt buộc có Tài khoản Tickee, tự tạo khi nhận lời mời (giữ như FR-26). |
| Q5 | Mời qua email gắn đúng địa chỉ, dùng cho mọi bộ quyền. Link chung chỉ cấp bộ quyền Soát vé. |

## 2. Phân tích tác động (kết quả checklist)

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| 1.1 Story kích hoạt | [N/A] | Yêu cầu sản phẩm, không gắn story |
| 1.2 Loại vấn đề | [x] | Yêu cầu mới từ phía sản phẩm |
| 1.3 Bằng chứng | [x] | §1: schema `members`, `PermissionGuard`, `checkers` |
| 2.1 Epic hiện tại | [!] | Epic 7 còn 7.5 và 7.6. Story 7.5 không bị ảnh hưởng. Story 7.6 viết theo "tư cách Admin/CTV", phải viết lại và làm sau epic mới |
| 2.2 Thay đổi cấp epic | [!] | Thêm Epic 10 "Phân quyền theo Sự kiện". Sửa câu tóm tắt Epic 2 và Epic 5 |
| 2.3 Epic tương lai | [!] | Epic 8 không đổi. Epic 9 không đổi nội dung nhưng phải làm sau Epic 10 |
| 2.4 Epic lỗi thời / mới | [!] | Không epic nào lỗi thời. Story 2.4 và 2.14 (đã xong) bị thay thế một phần bởi Epic 10 |
| 2.5 Thứ tự epic | [!] | 7.5 → Epic 10 → 7.6 → Epic 9. Epic 8 vẫn cắt được |
| 3.1 PRD | [!] | Glossary (Owner, Admin, CTV), FR-2, FR-4, FR-26, FR-29, FR-30, FR-31, FR-21, FR-34, FR-38 |
| 3.2 Architecture | [!] | AD-10 (bảng mô-đun), AD-13, AD-14, AD-26, AD-30; danh mục thông báo; `GET /v1/me/memberships` |
| 3.3 UX | [!] | EXPERIENCE.md: bảng IA của BTC và Sự kiện, BTC switcher, trang Thành viên, tab Check-in, trạng thái "Không có quyền", "Bị xóa khỏi BTC giữa phiên" |
| 3.4 Artifact khác | [!] | Bộ test cách ly (thêm cách ly theo Sự kiện); 87 file test và e2e có nhắc Admin; migration mới sau `0055`. README, env, CI không đổi |
| 4.1 Sửa trực tiếp | Viable | Thêm một epic, sửa tài liệu. Effort cao, rủi ro trung bình |
| 4.2 Rollback | Not viable | Mã Epic 2 và Epic 5 vẫn là nền; chỉ thay lớp quyền |
| 4.3 Xem lại MVP | Viable | Phạm vi MVP không giảm. Lên production (Epic 9) lùi lại một epic |
| 4.4 Chọn hướng | [x] | Option 1: thêm Epic 10, làm trước Epic 9 |

## 3. Hướng đi đề xuất

**Chọn: sửa trực tiếp (Option 1).** Thêm Epic 10, làm trước khi lên production.

**Lý do:**

- Chưa có dữ liệu thật (Q2), nên đổi mô hình bây giờ không cần chuyển đổi dữ liệu. Sau khi lên production thì phải viết migration cho từng Admin đang hoạt động và báo trước cho BTC.
- Mã đã có sẵn chỗ nối: `AccessContext.assignedEventIds`, cổng `CheckerAccessResolver`, ma trận quyền khai báo một chỗ trong `packages/contracts`, bộ test cách ly đi qua mọi route có decorator quyền.
- Giữ hai mô hình song song (Admin BTC và thành viên Sự kiện) làm tăng gấp đôi số nhánh phải kiểm ở guard. Q1 đã loại hướng này.

**Mô hình mới:**

- **Owner** (cấp BTC, giữ nguyên): mọi quyền trên mọi Sự kiện của BTC. Riêng Owner mới được tạo Sự kiện, quản lý tài khoản nhận tiền (kể cả tài khoản theo Sự kiện), Token, cài đặt BTC, mời và thu hồi thành viên có quyền quản lý, chuyển quyền Owner.
- **Thành viên Sự kiện** (mới, thay cho Admin và CTV): một dòng cho mỗi cặp (Sự kiện, Tài khoản Tickee) kèm tập quyền. Một người ở hai Sự kiện là hai dòng độc lập.

**Quyền cấp Sự kiện (đề xuất, Mason duyệt cùng đề xuất này):**

| Quyền | Cho phép | Ghi chú |
|---|---|---|
| `event.edit` | Sửa thông tin, Hạng vé, form mua, giới hạn Vé/Đơn, kết nối Google Sheets | |
| `event.lifecycle` | Mở bán, Ẩn, Hiện lại, Kết thúc sớm, Hủy Sự kiện | Tách riêng vì Hủy không hoàn tác được |
| `orders.view` | Tổng quan Sự kiện, tab Đơn, xuất CSV, danh sách hoàn tiền, theo dõi check-in | Thấy dữ liệu cá nhân Người mua |
| `review_queue.handle` | Hàng "Cần xử lý" của Sự kiện: duyệt tay, từ chối, ghép Đơn, đánh dấu đã hoàn tay | |
| `checkers.manage` | Tạo link soát vé, xem, thu hồi và khôi phục người chỉ có bộ quyền Soát vé | Không sửa được quyền của thành viên khác (Q3) |
| `checkin.scan`, `checkin.lookup` | Quét Mã QR vé, tra tay và check-in tay | Luôn đi cùng nhau |

**Bộ quyền dựng sẵn:** "Soát vé" (`checkin.scan`, `checkin.lookup`), "Quản lý Sự kiện" (mọi quyền cấp Sự kiện), "Tùy chọn" (Owner tích từng quyền).

**Hết quyền theo thời gian:** `checkin.scan` và `checkin.lookup` hết ở mốc Sự kiện kết thúc hoặc bị hủy với người không phải Owner (như AD-14 hiện nay). Các quyền còn lại không tự hết, vì sau Sự kiện vẫn cần xem Đơn và xử lý hoàn tiền; Owner thu hồi khi không cần nữa.

**Màn cấp BTC cho người chỉ có quyền theo Sự kiện:**

- Không thấy: Tổng quan BTC, Đơn hàng toàn BTC, Token, Thành viên, Tài khoản nhận tiền, Cài đặt BTC, nút "Tạo Sự kiện".
- Thấy: danh sách Sự kiện chỉ gồm Sự kiện được giao; "Cần xử lý" chỉ gồm việc của Sự kiện mà họ có `review_queue.handle`; "Quét vé" nếu có `checkin.scan`.
- Người chỉ có bộ quyền Soát vé vẫn vào thẳng Màn quét như CTV hiện nay.

**Effort:** cao, cỡ một epic 5 story. Chạm `platform/access`, `organizer`, `checkin`, `reporting`, `flows`, `packages/contracts`, điều hướng dashboard của web, và khoảng 87 file test có nhắc Admin.

**Rủi ro:**

- Trung bình, về bảo mật: guard là nơi dễ sót nhánh. Giảm bằng cách mở rộng bộ test cách ly sang "thành viên Sự kiện A gọi mọi route của Sự kiện B cùng BTC" và chạy trong CI trước khi gộp story đầu.
- Trung bình, về lịch: lên production (Epic 9) lùi lại một epic.
- Thấp, về dữ liệu: không có dữ liệu thật.

**Các điểm còn mở, giao PM và Architect chốt khi cập nhật PRD và kiến trúc:**

| # | Điểm mở | Đề xuất mặc định |
|---|---|---|
| M1 | Chuyển quyền Owner cho ai khi không còn Admin (Story 2.14) | Owner nhập email người nhận, người đó nhận qua link gắn đúng email rồi mới chuyển. Owner cũ không tự nhận quyền gì |
| M2 | Bảng thành viên Sự kiện thuộc mô-đun nào (AD-10: `checkin` không phụ thuộc `organizer`) | Mô-đun mới `event-access` sở hữu bảng và hai loại lời mời; `checkin` chỉ còn quét, tra tay, số liệu |
| M3 | Người nhận email và banner trước đây gửi "Owner và Admin" | Owner, cộng thành viên của đúng Sự kiện liên quan có quyền tương ứng (vd. việc "Cần xử lý" gửi người có `review_queue.handle`) |
| M4 | Kết nối Google Sheets do thành viên cấp, khi thành viên bị thu hồi | Giữ luật Story 6.6: kết nối chuyển `auth_revoked` |
| M5 | Thành viên có được tự rời Sự kiện không | Có, một nút "Rời Sự kiện" ở menu tài khoản |

## 4. Đề xuất thay đổi chi tiết

### 4.1 PRD (`prds/prd-tickee-2026-10-27/prd.md`)

**Glossary, dòng 98–99**

OLD:
> - **Owner** — Thành viên chủ của BTC. Mỗi BTC có đúng một Owner. Chỉ Owner được liên kết tài khoản nhận tiền, quản lý Token và mời hoặc xóa thành viên.
> - **Admin** — Thành viên quản lý của BTC. Admin tạo Sự kiện và xử lý Đơn, nhưng không được quản lý tài khoản nhận tiền hay thành viên.

NEW:
> - **Owner** — Chủ của BTC và của mọi Sự kiện thuộc BTC. Mỗi BTC có đúng một Owner. Chỉ Owner được tạo Sự kiện, liên kết tài khoản nhận tiền, quản lý Token và mời hoặc thu hồi Thành viên Sự kiện có quyền quản lý.
> - **Thành viên Sự kiện** — Tài khoản Tickee được Owner mời vào đúng một Sự kiện, kèm một tập quyền do Owner chọn. Thành viên Sự kiện không thấy Sự kiện khác của BTC. Vai Admin toàn BTC không còn.
> - **CTV** — Thành viên Sự kiện chỉ có bộ quyền Soát vé (quét và tra tay).

Lý do: Q1, Q4.

**FR-2: Tạo BTC và quản lý thành viên**

OLD:
> Một Tài khoản Tickee có thể tạo BTC và trở thành Owner. Owner mời hoặc xóa Admin.
> - Chỉ Owner được mời hoặc xóa thành viên.
> - Một Tài khoản Tickee có thể là thành viên của nhiều BTC và chuyển qua lại giữa các BTC.

NEW:
> Một Tài khoản Tickee có thể tạo BTC và trở thành Owner. Owner mời người khác vào từng Sự kiện bằng email, chọn bộ quyền cho họ, sửa quyền và thu hồi bất kỳ lúc nào.
> - Lời mời qua email chỉ nhận được bằng Tài khoản Tickee có đúng email đó.
> - Chỉ Owner được mời, sửa quyền hoặc thu hồi Thành viên Sự kiện có quyền ngoài Soát vé.
> - Một Tài khoản Tickee có thể là Owner của nhiều BTC và là Thành viên của nhiều Sự kiện thuộc nhiều BTC; mỗi Sự kiện một tập quyền riêng.
> - Thu hồi có hiệu lực ngay ở request kế tiếp của người đó.

Dòng "Mọi thay đổi về phân quyền đều được ghi nhật ký (NFR-11)" giữ nguyên.

**FR-4: Ma trận phân quyền** (thay toàn bộ bảng)

NEW:

> Quyền cấp BTC (chỉ Owner):
>
> | Chức năng | Owner | Thành viên Sự kiện | Người mua |
> |---|---|---|---|
> | Tạo Sự kiện | Có | Không | Không |
> | Liên kết và chọn tài khoản nhận tiền (BTC và theo Sự kiện) | Có | Không | Không |
> | Xem số dư Token, mua Token, đặt ngưỡng cảnh báo | Có | Không | Không |
> | Mời, sửa quyền, thu hồi Thành viên Sự kiện | Có | Chỉ người Soát vé, khi có "Quản lý CTV" | Không |
> | Cài đặt BTC, chuyển quyền Owner | Có | Không | Không |
> | Tổng quan và Đơn hàng gộp mọi Sự kiện | Có | Không | Không |
>
> Quyền cấp Sự kiện (Owner có sẵn mọi quyền; Thành viên Sự kiện có quyền nào được tích):
>
> | Quyền | Nội dung |
> |---|---|
> | Sửa Sự kiện | Thông tin, Hạng vé, form mua, giới hạn Vé/Đơn, Google Sheets |
> | Vòng đời Sự kiện | Mở bán, Ẩn, Hiện lại, Kết thúc sớm, Hủy |
> | Xem Đơn | Tổng quan, Đơn, xuất CSV, danh sách hoàn tiền, theo dõi check-in |
> | Xử lý "Cần xử lý" | Duyệt tay, từ chối, ghép Đơn, đánh dấu đã hoàn tay |
> | Quản lý CTV | Link soát vé, thu hồi và khôi phục người Soát vé |
> | Soát vé | Quét Mã QR vé; tra Vé theo SĐT/email, không thấy Mã QR vé |
>
> Người mua chỉ xem Vé của mình.

Hệ quả, thay dòng đầu:

OLD:
> - Không BTC nào đọc được dữ liệu của BTC khác (NFR-7). CTV chỉ thấy dữ liệu check-in của Sự kiện được giao.

NEW:
> - Không BTC nào đọc được dữ liệu của BTC khác (NFR-7). Thành viên Sự kiện chỉ đọc và ghi được dữ liệu của Sự kiện được giao, trong phạm vi quyền được tích; Sự kiện khác của cùng BTC trả lỗi như Sự kiện không tồn tại.

Đoạn về Quản trị Tingee giữ nguyên.

**FR-26: Mời và thu hồi CTV**

OLD:
> Owner hoặc Admin tạo link mời CTV cho một Sự kiện và gửi qua email hoặc bất kỳ kênh nào. CTV phải đăng nhập Tài khoản Tickee để nhận lời mời.

NEW:
> Owner, hoặc Thành viên Sự kiện có quyền "Quản lý CTV", tạo link soát vé chung cho một Sự kiện và gửi qua bất kỳ kênh nào. Link chung chỉ cấp bộ quyền Soát vé. Người nhận phải đăng nhập Tài khoản Tickee (tự tạo được ngay trên trang lời mời) để nhận.

Xóa nhãn `[ASSUMPTION: một link dùng cho nhiều CTV hay mỗi CTV một link …]` (AD-30 đã chốt link chung). Các hệ quả còn lại giữ nguyên.

**FR-29, FR-30, FR-21, FR-31, FR-34:** thay "Owner và Admin" / "CTV, Owner và Admin" bằng "Owner và Thành viên Sự kiện có quyền tương ứng". FR-34: bỏ "Admin chỉ xem".

**FR-38:** thay "tư cách Admin/CTV" bằng "tư cách Thành viên Sự kiện"; điều kiện chặn "đang là Owner" giữ nguyên, lời hướng dẫn theo M1.

**§11.3 Thay đổi so với BRD:** thêm một dòng ghi thay đổi này và ngày 06/12/2026.

### 4.2 Architecture (`architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md`)

**AD-26 — Kiểm soát truy cập** (viết lại phần cổng và ngữ cảnh)

OLD (rút gọn):
> - `AccessResolver`: vai trò của user ở một BTC, do `organizer` cài đặt.
> - `CheckerAccessResolver`: BTC sở hữu Sự kiện, trạng thái CTV của user ở Sự kiện …
> - Route BTC (`/v1/orgs/:orgId/…`): `AccessContext = { userId, organizationId, role, assignedEventIds, stepUpAt }`.
> - Mỗi BTC có đúng một Owner: unique index một phần `members(organization_id) WHERE role='owner'`.

NEW (nội dung cần có; Architect chốt câu chữ):
> - `AccessResolver`: user có là Owner của BTC không (`organizer`).
> - `EventAccessResolver` (thay `CheckerAccessResolver`): BTC sở hữu Sự kiện; trạng thái (`active` | `revoked` | chưa nhận) và tập quyền của user ở Sự kiện; Sự kiện đã hủy, đã kết thúc chưa.
> - Guard chọn nhánh theo đường dẫn:
>   - Có `:eventId` (dưới `/v1/orgs/:orgId/events/:eventId/…` hoặc `/v1/checkin/events/:eventId/…`): Owner qua; không thì cần dòng thành viên `active` của đúng Sự kiện và có quyền route yêu cầu. Sự kiện không thuộc `:orgId`, không tồn tại, hoặc user không có dòng nào → `403 NOT_A_MEMBER` (không lộ Sự kiện có thật).
>   - Chỉ có `:orgId`: mặc định chỉ Owner. Route nằm trong danh sách "lọc theo Sự kiện được giao" (danh sách Sự kiện, hàng Cần xử lý, thông báo trạng thái) cho Thành viên Sự kiện qua với `assignedEventIds` là các Sự kiện họ có quyền route yêu cầu; service bắt buộc lọc theo danh sách đó.
>   - Route cấp BTC trỏ tới một đối tượng thuộc Sự kiện mà đường dẫn không có `:eventId` (vd. `/v1/orgs/:orgId/review-items/:itemId`) đổi sang có `:eventId`, hoặc service kiểm Sự kiện của đối tượng với `assignedEventIds` trước khi đọc.
> - `AccessContext = { userId, organizationId, isOwner, eventPermissions: Map<eventId, Permission[]> }`.
> - Quyền `checkin.scan` và `checkin.lookup` của người không phải Owner hết ở mốc Sự kiện kết thúc hoặc bị hủy (AD-14); quyền khác không tự hết.
> - `GET /v1/me/memberships` trả BTC mà user là Owner, và từng Sự kiện user là thành viên kèm tập quyền.
> - Mã lỗi: thêm `EVENT_ACCESS_REVOKED` thay `CHECKER_REVOKED`.

Phần xác nhận lại và Quản trị Tingee giữ nguyên. Chuyển quyền Owner theo M1.

**AD-13 — Cách ly dữ liệu**

OLD:
> … Truy vấn dữ liệu BTC trong request đi qua `orgScope(ctx)`, với `ctx` do guard dựng (AD-26); CTV lọc thêm `event_id` được giao.

NEW:
> … Truy vấn dữ liệu BTC trong request đi qua `orgScope(ctx)`. Người không phải Owner luôn lọc thêm `event_id` qua `eventScope(ctx)`; không có đường nào để Thành viên Sự kiện đọc bảng thuộc BTC mà thiếu `eventScope`. Bộ test cách ly thêm một lượt: thành viên của Sự kiện A gọi mọi route có decorator quyền với Sự kiện B cùng BTC và phải nhận `403`.

**AD-30 — Lời mời** (mở rộng)

NEW (nội dung cần có):
> - `event_members(organization_id, event_id, user_id, permissions, status active|revoked, invited_via email|link, revoked_by, revoked_at)`, unique `(event_id, user_id)`. Thay bảng `checkers` và dòng `members` vai `admin`.
> - `event_invitations(event_id, email, permissions, token_hash, expires_at, accepted_at, revoked_at)`: lời mời qua email, chỉ Owner tạo, nhận bằng tài khoản có đúng email.
> - `checker_invites` giữ nguyên luật hiện tại (một link hoạt động mỗi Sự kiện, hạn min(7 ngày, `effective_end_at`)); nhận link tạo dòng `event_members` với bộ quyền Soát vé.
> - Người đã có dòng `active` nhận link chung thì không đổi quyền. Người có dòng `revoked` không tự kích hoạt lại bằng bất kỳ loại lời mời nào.
> - `members.role` chỉ còn `owner`; migration xóa dòng `admin` (Q2).

**AD-10, bảng mô-đun:** thêm mô-đun sở hữu `event_members` và `event_invitations` theo M2; sửa mô tả `checkin` và `organizer`.

**AD-14:** sửa "CTV" thành "quyền Soát vé của người không phải Owner".

**Danh mục thông báo (`packages/contracts`, `NOTIFICATION_CATALOG`):** người nhận theo M3.

### 4.3 Epics (`epics.md`)

**Epic List — thêm Epic 10, đặt trước Epic 9 về thứ tự làm**

NEW:
> ### Epic 10: Phân quyền theo Sự kiện *(bắt buộc trước khi lên production)*
> Owner mời người vào từng Sự kiện với bộ quyền tự chọn; người được mời chỉ thấy và thao tác đúng Sự kiện đó. Vai Admin toàn BTC bị bỏ; CTV thành một bộ quyền dựng sẵn. *(Thêm 06/12/2026, thay một phần Story 2.4, 2.14, 5.1, 5.2, 5.6.)*
> **FRs covered:** FR-2, FR-4, FR-26 (sửa đổi)

**Story mới (PM viết AC đầy đủ bằng `bmad-create-epics-and-stories`):**

| Story | Nội dung | Thay thế |
|---|---|---|
| 10.1 Nền quyền theo Sự kiện | Bảng `event_members`; ma trận quyền mới trong contracts; guard hai nhánh và `eventScope`; bỏ vai `admin`; chuyển dòng `checkers` sang `event_members`; lượt test cách ly theo Sự kiện | Phần quyền của 2.1; AD-26 |
| 10.2 Owner mời và quản lý Thành viên Sự kiện | Mời qua email kèm bộ quyền, nhận lời mời, sửa quyền, thu hồi, khôi phục; tab "Thành viên" trong Sự kiện | 2.4 |
| 10.3 Soát vé trên mô hình mới | Link chung cấp bộ quyền Soát vé; người có "Quản lý CTV" tạo link và thu hồi người Soát vé; Màn quét và tra tay chạy trên `event_members` | 5.1, 5.2, 5.6 |
| 10.4 Dashboard cho người được mời | Danh sách chỉ gồm Sự kiện được giao; tab trong Sự kiện hiện theo quyền; ẩn mục cấp BTC; "Cần xử lý" lọc theo Sự kiện; switcher và trang đích sau đăng nhập | 2.1-b (điều hướng) |
| 10.5 Hệ quả ở các luồng khác | Người nhận email và banner (M3); Google Sheets khi thu hồi (M4); chuyển quyền Owner (M1); tự rời Sự kiện (M5) | 2.14, 6.6 (một phần) |

**Story 2.4 và 2.14:** thêm ghi chú đầu story: *"Thay bởi Epic 10 (06/12/2026): vai Admin toàn BTC không còn."* Không sửa AC cũ (lịch sử).

**Story 5.1, 5.2, 5.6:** thêm ghi chú đầu story: *"Epic 10 đổi nền quyền: 'Owner hoặc Admin' đọc là 'Owner hoặc Thành viên Sự kiện có quyền Quản lý CTV'; bảng `checkers` thành `event_members`."*

**Story 7.6: Xóa Tài khoản Tickee hoặc rút đồng ý**

OLD:
> **And** nếu tôi là Owner của BTC chỉ có mình tôi (không có Admin), thông báo hướng dẫn mời một Admin rồi chuyển quyền, hoặc liên hệ Tingee để đóng BTC
> … tư cách Admin/CTV bị gỡ (FR-38, AD-24)
> **And** `flows.deleteAccount` gỡ tư cách Admin và CTV theo cùng đường với `flows.removeMember` (Story 6.6). Trong cùng transaction, với mọi BTC người đó là Admin: thu hồi CTV (`checkin.revokeCheckersOfMember`) …

NEW:
> **And** nếu tôi là Owner của một BTC, thông báo hướng dẫn chuyển quyền Owner (Story 10.5) hoặc liên hệ Tingee để đóng BTC
> … mọi tư cách Thành viên Sự kiện bị gỡ (FR-38, AD-24)
> **And** `flows.deleteAccount` thu hồi mọi dòng `event_members` của người đó theo cùng đường với thu hồi thành viên (Story 10.2); kết nối Google Sheets người đó cấp chuyển `auth_revoked` (mã `grantor_removed`).

Thêm phụ thuộc: *"Làm sau Epic 10."*

**Epic 2 và Epic 5, câu tóm tắt:** "mời Admin" → "mời Admin *(thay bởi Epic 10)*"; "Owner/Admin theo dõi check-in" → "Owner và Thành viên Sự kiện có quyền theo dõi check-in".

### 4.4 UX (`ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md`)

- **Bảng IA cấp BTC (dòng 67–72):** cột vai trò đổi thành "Owner" cho Tổng quan, Đơn hàng, Token, Thành viên, Tài khoản nhận tiền, Cài đặt. "Sự kiện" và "Cần xử lý": "Owner; Thành viên Sự kiện thấy phần của Sự kiện được giao". Mục "Thành viên" cấp BTC thành trang tổng hợp chỉ đọc: ai đang ở Sự kiện nào.
- **Bảng IA cấp Sự kiện (dòng 73–80):** mỗi tab ghi quyền cần có thay cho "Owner, Admin". Thêm tab "Thành viên" (Owner): mời qua email, bộ quyền dựng sẵn và Tùy chọn, sửa quyền, thu hồi, khôi phục.
- **BTC switcher (dòng 30, 190):** người không là Owner của BTC nào thấy danh sách Sự kiện được giao, nhóm theo tên BTC; không có ngữ cảnh BTC.
- **Tab Check-in (dòng 197, 323):** nhãn "link mời CTV" thành "link soát vé"; danh sách chỉ gồm người có bộ quyền Soát vé.
- **Trạng thái "Không có quyền" (dòng 324):** câu "Chỉ Owner xem được mục này." giữ cho mục cấp BTC; thêm câu cho tab Sự kiện thiếu quyền: "Bạn chưa được cấp quyền cho mục này. Liên hệ Owner của Sự kiện."
- **"Bị xóa khỏi BTC giữa phiên" (dòng 325):** đổi thành "Bạn không còn quyền ở Sự kiện {tên}." rồi về danh sách Sự kiện còn lại, hoặc Vé của tôi.
- **Trang lời mời qua email (mới):** hiện tên Sự kiện, tên BTC và danh sách quyền sẽ nhận trước khi bấm "Nhận".
- DESIGN.md: không cần thành phần mới; dùng lại `status-badge`, `empty-state`, `Dialog`, checkbox group.

### 4.5 Artifact khác

- `sprint-status.yaml`: thêm `epic-10: backlog` và năm story 10.1–10.5; ghi chú thứ tự 7.5 → Epic 10 → 7.6 → Epic 9. Chỉ cập nhật sau khi đề xuất được duyệt.
- Bộ test cách ly (`apps/api/test`): thêm lượt cách ly theo Sự kiện ở Story 10.1.
- Migration: tiếp sau `0055`; tương thích ngược theo quy ước deploy (thêm bảng trước, bỏ `admin` sau).

## 5. Bàn giao

**Phạm vi: Major.** Thay ma trận quyền FR-4 và quyết định kiến trúc AD-26, thêm một epic, lùi mốc lên production.

| Vai | Việc | Skill |
|---|---|---|
| PM | Cập nhật PRD theo §4.1; chốt M1, M3, M5 | `bmad-prd` |
| Architect | Cập nhật AD-10, AD-13, AD-14, AD-26, AD-30 theo §4.2; chốt M2, M4 | `bmad-architecture` |
| UX | Cập nhật EXPERIENCE.md theo §4.4 | `bmad-ux` |
| PM | Viết Epic 10 và AC của 10.1–10.5, sửa 7.6, thêm ghi chú ở 2.4, 2.14, 5.1, 5.2, 5.6 | `bmad-create-epics-and-stories` |
| Developer | Cập nhật `sprint-status.yaml`; làm 7.5, rồi 10.1–10.5, rồi 7.6 | `bmad-sprint-planning`, `bmad-build` |

**Tiêu chí thành công:**

- Thành viên của Sự kiện A không đọc hay ghi được bất kỳ dữ liệu nào của Sự kiện B cùng BTC; bộ test cách ly chứng minh điều này trên mọi route có decorator quyền.
- Thành viên Sự kiện không làm được thao tác nào ngoài tập quyền được tích; API trả `403`, web không hiện mục tương ứng.
- Không còn giá trị `admin` trong `members.role`, trong contracts và trong giao diện.
- Người chỉ có bộ quyền Soát vé dùng Màn quét và tra tay như CTV hiện nay, không chậm hơn (NFR-2).
- Thu hồi và sửa quyền có hiệu lực ở request kế tiếp.
- PRD, kiến trúc, UX và epics không còn câu nào mô tả Admin toàn BTC như một vai đang dùng.
