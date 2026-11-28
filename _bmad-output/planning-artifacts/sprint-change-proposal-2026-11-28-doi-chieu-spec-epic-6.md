---
title: 'Sprint Change Proposal: đối chiếu spec sau Epic 6 (E6-3)'
date: '2026-11-28'
author: 'Mason (duyệt) · Developer agent (soạn)'
status: 'approved'
scope: 'minor'
trigger_story: 'retro Epic 6, action item E6-3 (F2, F3, K2, K5, K6, D1, D2, F8, F10)'
---

# Sprint Change Proposal: đối chiếu spec sau Epic 6 (E6-3)

## 1. Tóm tắt vấn đề

**Nguồn:** action item E6-3 của retro Epic 6 (`implementation-artifacts/epic-6-retro-2026-11-28.md:334`). Gồm các phát hiện F2, F3, K2, K5, K6, D1, D2, F8, F10. Hạn: trước Story 7.1.

**Phân loại:**
- Spine lệch với code Epic 6 đã ship: `git diff e0e3610..be782ac -- _bmad-output/planning-artifacts` rỗng (F3). AD-23 vẫn tả bản thiết kế trước Epic 6. Không có code nào sai vì các lệch này: theo luật ở đầu `epics.md`, với story đã `done` thì spec và spine thắng. Nhưng Epic 7 và 9 sẽ đọc spine khi lập spec.
- AC của story chưa làm (7.1, 7.2, 7.5, 7.6, 9.1) chưa có việc phải làm cho Google Sheets. Hiện việc này chỉ nằm ở `epic-6-context.md:171-176` và mục Never của spec 6.5 (F2, K2, K5, D1, K6).
- Ba lệch có chủ đích của 6.1, 6.2, 6.3 chưa về `epics.md` và UX, dù spec của chúng ghi "lần đối chiếu spec sau retro Epic 6 sẽ gom" (D2).
- PRD FR-32 và câu hỏi mở 6 còn tả cách làm cũ (F10).
- Đề xuất chỉ sửa tài liệu. Code thay đổi theo do story nhận làm (7.1, 7.2, 7.5, 7.6, 9.1) và action item E6-2.

**Bằng chứng** (đã kiểm lại trên HEAD `5135817`):

- **F2, hủy Sự kiện và vô hiệu Vé chưa có AC cho Sheets:**
  - Mọi đường đổi Đơn hay check-in hiện có đều enqueue `integration.sheet_row_changed` bằng `tx` của lệnh đổi: `mark-paid.ts:468`, `:183`, `order-review.ts:63, 93`, `ticketing/check-in.ts:106` (bảng ở cụm S của retro).
  - AC 7.1 (`epics.md:1956-1958`) đổi hàng loạt Đơn `pending`/`paid`/`review` → `cancelled` và Vé → `cancelled`. AC 7.5 (`:2060`) đổi Vé → `cancelled` (`voided`). Cả hai không nhắc Sheet. "Đã check-in" và "Số Vé" trên Sheet chỉ đếm Vé `valid` (`sheet-rows.ts:28-42`), nên Sheet sẽ lệch dashboard mà không ai thấy.
  - Thêm một điểm retro chưa nêu: `GOOGLE_SHEET_ORDER_STATUSES` (`packages/contracts/src/google-sheets.ts:217`) gồm `cancelled`. Đơn `pending` bị hủy (chưa từng trả tiền) sẽ lên Sheet thành dòng mới "Đã hủy". Hiện chưa có đường nào tạo Đơn như vậy.
- **K2, xóa tài khoản không chuyển `auth_revoked`:**
  - Nơi duy nhất gọi `revokeSheetConnectionsOfGrantor` là `flows/member-removal.flow.ts:40`.
  - AC 7.6 (`epics.md:2100`) chỉ ghi "tư cách Admin/CTV bị gỡ". Nếu 7.6 không đi qua đường của `removeMember`, kết nối do người xóa tài khoản cấp vẫn `active`, và worker vẫn dùng refresh token của họ.
  - AC 7.6 (`:2107`) ghi "handler ẩn danh của mô-đun đồng bộ Sheets enqueue `integration.sheet_row_changed`". Mô-đun ghi đè tên, SĐT, email trên Đơn là `ordering`, không phải `integration` (AD-10, AD-24).
- **K5, refresh token giữ vô thời hạn:** `revokeWhere` (`sheet-revocation.ts:72-79`) chỉ đổi trạng thái. `refresh_token` là `NOT NULL` kèm CHECK tiền tố (`integration/schema.ts:56`, migration 0038). "Kết nối lại" luôn lấy token mới qua OAuth rồi mới dò Sheet (`sheet-connection.service.ts:294-295, 363`), nên token cũ của kết nối `auth_revoked` không còn dùng vào việc gì.
- **D1, email và SĐT nằm trên URL:** web giữ bộ lọc ở `?tab=don&tim=…` (`apps/web/lib/reporting/orders.ts:40-42`); api nhận `q=` ở `GET …/orders` và `…/orders/export` (`packages/contracts/src/event-orders.ts:314, 344`). `redactUrlQuery` chỉ che log bên trong api. Load balancer, ingress, CDN hay server Next ghi nguyên URI.
- **K6, xoay `GOOGLE_SHEETS_TOKEN_KEYS`:** chỉ có đường thêm khóa. Không có công cụ mã hóa lại, không có runbook. Thiếu khóa thì flush ném lỗi trước khi ghi trạng thái (`sheet-flush-jobs.ts:179`): UI vẫn `active`, chỉ dead-letter báo vận hành.
- **F3, spine lệch code:**
  - AD-23 (`ARCHITECTURE-SPINE.md:311`) ghi flush "tối đa một lần mỗi phút". Code debounce 45 giây theo kết nối (`sheet-flush-queue.ts:16`, Quyết định 4 của spec 6.5).
  - Spine chưa có `sheet_dirty_rows`, `sheet_tab_id`, `auth_revoked_at`, metadata `tickee.column`, việc tự tạo Sheet mới khi Sheet mất, lần đẩy đầu `integration.sheet-initial-sync`, email `integration.sheets-auth-revoked-email`.
  - Stack (`:484`) ghi `@googleapis/sheets` 18.1.1. Code gọi Google bằng `fetch` (`google-client.ts:9-10`).
  - AD-25 thiếu flow `removeMember` (`flows/member-removal.flow.ts`). Bảng "Email theo mô-đun" (`:47-52`) thiếu `integration`. AD-15 thiếu cột `tickets.checkin_method` (`ticketing/schema.ts:71, 97-98`).
- **F8, quy ước queue:**
  - Queue `integration.sheet_row_changed` khai báo ở `ticketing/sheet-row-changed-queue.ts:20`, vì `ticketing` là producer thấp nhất. Tiền lệ: `PAYMENT_RECONCILE_ORDER` khai báo ở `ordering/reconciliation-jobs.ts:60`. AD-12 chưa ghi quy ước này.
  - Đây là tên snake_case duy nhất trong 22 queue (`packages/contracts/src/jobs.ts:156`), đúng theo chữ AD-23.
- **D2, lệch có chủ đích chưa về tài liệu:**
  - 6.1: tab Đơn không có thao tác Cần xử lý (`spec-6-1:97`), lệch `EXPERIENCE.md:196`.
  - 6.2: không có cột doanh thu theo Hạng vé như mockup (`spec-6-2:51`).
  - 6.3: "k/N" tách thành hai cột "Đã check-in" + "Số Vé" (`spec-6-3:38`); AC `epics.md:1851` vẫn ghi "k/N". AC 6.3 (`:1860`) dẫn "AD-22" cho mã `TK…`, đúng ra là AD-20 (`spine:289-293`).
- **F10, PRD FR-32:** PRD (`prd.md:474`) ghi "kết nối một Google Sheet của BTC"; thực tế Tickee luôn tạo spreadsheet mới. PRD giả định "ghi lại dòng bị mất ở lần cập nhật kế tiếp" (`:480`); thực tế flush chỉ đọc dòng bẩn (`sheet-flush-jobs.ts:177`), nên dòng BTC xóa chỉ được ghi lại khi chính Đơn đó đổi.

**Quyết định của Mason (28/11/2026):**
1. **E6-2** (trong retro, trước khi soạn): sau `grantor_removed`, "Kết nối lại" luôn tạo Sheet mới, không dò Sheet cũ. Đề xuất này ghi quyết định vào AC 6.6 và AD-23; code vẫn thuộc E6-2.
2. **F10:** giữ cách làm thực tế, sửa câu chữ PRD (theo chữ của E6-3).
3. **F8:** giữ tên `integration.sheet_row_changed`, ghi thành ngoại lệ có chủ đích trong AD-12. Không đổi code.
4. **K5:** mọi lần chuyển `auth_revoked` đều xóa trắng refresh token trong cùng UPDATE, không riêng khi người cấp rời BTC.
5. **Cách duyệt:** batch.

## 2. Phân tích tác động (kết quả checklist)

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| 1.1 Story kích hoạt | [x] | Retro Epic 6 E6-3 (F2, F3, K2, K5, K6, D1, D2, F8, F10) |
| 1.2 Loại vấn đề | [x] | Tài liệu lệch code đã ship; AC story chưa làm thiếu ràng buộc cho Sheets |
| 1.3 Bằng chứng | [x] | §1, dẫn file:dòng, đã kiểm lại trên HEAD `5135817` |
| 2.1 Epic hiện tại | [x] | Epic 6 vẫn `done`, không mở lại. Chỉ sửa chữ AC 6.1, 6.2, 6.3, 6.5, 6.6 cho khớp spec và quyết định E6-2 |
| 2.2 Thay đổi cấp epic | [N/A] | Không thêm, bỏ hay đổi phạm vi epic |
| 2.3 Epic tương lai | [!] | Epic 7: AC 7.1, 7.2, 7.5 (enqueue Sheet), 7.6 (K2, K5, sửa chữ handler ẩn danh). Epic 9: AC 9.1 thêm log truy cập không ghi bộ lọc Người mua (D1) và runbook xoay `GOOGLE_SHEETS_TOKEN_KEYS` (K6) |
| 2.4 Epic lỗi thời / mới | [N/A] | Không |
| 2.5 Thứ tự epic | [N/A] | Giữ nguyên |
| 3.1 PRD | [!] | FR-32 (câu đầu, giả định về dòng bị xóa), câu hỏi mở 6, một dòng ở §14. MVP không đổi |
| 3.2 Architecture | [!] | Bảng mô-đun (`integration`), bảng email theo mô-đun, AD-12, AD-15, AD-23, AD-24, AD-25, Stack |
| 3.3 UX | [!] | `EXPERIENCE.md`: `needs-action-row` (6.1), bố cục Tổng quan (6.2). Không sửa mockup HTML |
| 3.4 Artifact khác | [!] | `deferred-work.md` (ghi thêm vào mục 7.6), `sprint-status.yaml` (E6-3, E6-2). Không sửa `epic-6-context.md` (tài liệu của epic đã đóng, như tiền lệ E4-7, E5-4) |
| 4.1 Sửa trực tiếp | Viable | Effort thấp, rủi ro thấp. Chỉ sửa tài liệu |
| 4.2 Rollback | Not viable | Không có code cần lùi |
| 4.3 Xem lại MVP | Not viable | MVP không đổi |
| 4.4 Chọn hướng | [x] | Sửa trực tiếp |

## 3. Hướng đi đề xuất

**Chọn: sửa trực tiếp tài liệu.**

- Story 7.1 bắt đầu được với một luật rõ: mọi lệnh đổi Đơn hay Vé đều enqueue Sheet bằng `tx` của lệnh đó. Áp cho 7.1, 7.2, 7.5, 7.6.
- Story 7.6 nhận đủ phần Sheets: gỡ người xóa tài khoản như `removeMember`, không giữ refresh token của kết nối đã mất quyền, và đúng mô-đun enqueue khi ẩn danh.
- Spine AD-23 tả đúng thứ đã ship: lần đẩy đầu, dòng bẩn có phiên bản, debounce 45 giây, cột nhận theo metadata, tự tạo Sheet mới, mất quyền và kết nối lại. Từ nay không cần lục 3 spec để biết Sheets chạy thế nào.
- AC 9.1 nhận hai ràng buộc vận hành mà retro tìm thấy (D1, K6).

**Rủi ro:**
- Thấp: chỉ đổi tài liệu.
- AC 6.6 và AD-23 ghi quyết định E6-2 trước khi code đổi. Trước khi E6-2 xong, spine và code khác nhau ở điểm này, có chủ đích (như AD-16 ghi trước luật của 9.1).
- Quyết định 4 (K5) đổi schema của bảng đã ship (`refresh_token` cho phép `NULL` khi `auth_revoked`). Story 7.6 làm, kèm migration xóa trắng token của kết nối đang `auth_revoked`. Trước 7.6, AD-23 ghi luật với mốc "từ Story 7.6".
- AC 7.1 mở một câu hỏi cho spec 7.1: Đơn `pending` bị hủy có lên Sheet không (§1, F2). Chưa chốt ở đây vì cần nhìn cả CSV và danh sách hoàn tiền của 7.2.

**Ngoài phạm vi** (retro có nêu nhưng thuộc action item khác):
- Code của E6-2 (kết nối lại sau `grantor_removed`, `driveNote`, chốt thế hệ cho `saveSpreadsheet` và `markSynced`).
- Kiểm với Google thật: E6-1. Bốn mục `story: 9.1` trong `deferred-work.md` đóng khi E6-1 xong, không chuyển sang AC 9.1.
- Sửa nhỏ và chú thích code cũ "k/N" ở `ticketing/index.ts:17`: E6-4.
- Đặc tả cột Đơn dùng chung cho CSV, Sheet và danh sách hoàn tiền (trước 7.2): E6-5.
- Quy trình Build: E6-6. Môi trường dev: E6-7.
- Câu hỏi mở 3–6 của retro Epic 6 (D4, F5/E5-5, E4-5 B2, G3).

## 4. Chi tiết đề xuất sửa

### 4.1 Epics (`epics.md`)

**E1. Requirements Inventory, FR-32 (`:82`)**

OLD:
> - FR-32: Đồng bộ Google Sheets một chiều: mỗi Đơn một dòng, cập nhật trạng thái thanh toán và check-in trong vòng 1 phút. Ghi lỗi thì tự thử lại. Mất quyền thì dashboard báo kết nối lại. Không ghi đè cột do BTC tự thêm.

NEW:
> - FR-32: Đồng bộ Google Sheets một chiều vào một Sheet mới Tickee tạo trong Drive của người cấp quyền: mỗi Đơn một dòng, cập nhật trạng thái thanh toán và check-in trong vòng 1 phút. Ghi lỗi thì tự thử lại. Mất quyền thì dashboard báo kết nối lại. Không ghi đè cột do BTC tự thêm; dòng BTC xóa được ghi lại khi Đơn đó đổi.

Lý do: F10.

**E2. Requirements Inventory, AD-23 (`:162`)**

OLD:
> - AD-23: Google Sheets OAuth riêng với scope `drive.file`. Refresh token mã hóa AES-GCM. Đánh dấu dòng bẩn rồi flush theo Sự kiện mỗi phút. Tìm dòng theo mã Đơn. Trạng thái kết nối `active`/`syncing`/`retrying`/`auth_revoked`.

NEW:
> - AD-23: Google Sheets OAuth riêng với scope `drive.file`; Tickee tạo Sheet mới. Refresh token mã hóa AES-GCM. Đánh dấu dòng bẩn rồi flush theo kết nối, debounce 45 giây (P95 ≤ 1 phút). Tìm dòng theo mã Đơn, cột theo metadata `tickee.column`. Trạng thái kết nối `active`/`syncing`/`retrying`/`auth_revoked`.

Lý do: F3.

**E3. Story 6.1, thêm AC sau khối bộ lọc (`:1809`)**

NEW:
> **And** tab Đơn chỉ để xem và lọc. Thao tác của Cần xử lý (duyệt tay, từ chối, hoàn tay, ghép) chỉ có ở hàng Cần xử lý (Story 4.3, 4.4) *(lệch có chủ đích so với `needs-action-row` của `EXPERIENCE.md`; Mason chốt 26/11/2026, spec 6.1)*

Lý do: D2.

**E4. Story 6.2, thêm AC sau AC bảng Vé theo Hạng vé (`:1831`)**

NEW:
> **And** bảng không có cột doanh thu theo Hạng vé (mockup `key-dashboard-event.html` có): `paid_amount` là của cả Đơn, nên không chia được theo Hạng vé khi duyệt tay lệch tiền *(lệch có chủ đích, spec 6.2)*

Lý do: D2.

**E5. Story 6.3, AC xuất (`:1851`)**

OLD:
> **Then** tải file chứa mọi Đơn khớp bộ lọc hiện tại, mỗi Đơn một dòng, đủ các trường của danh sách cộng mỗi câu hỏi form một cột (nhãn lúc đặt), cột trạng thái check-in "k/N" (FR-31)

NEW:
> **Then** tải file chứa mọi Đơn khớp bộ lọc hiện tại, mỗi Đơn một dòng, đủ các trường của danh sách cộng mỗi câu hỏi form một cột (nhãn lúc đặt), và hai cột số "Đã check-in" (số Vé `valid` đã check-in) và "Số Vé" (số Vé `valid` của Đơn). Không dùng một ô "k/N", vì Excel và Google Sheets đổi "2/3" thành ngày (FR-31) *(Mason chốt 27/11/2026, spec 6.3)*

Lý do: D2.

**E6. Story 6.3, AC stream (`:1860`)**

OLD:
> **Then** server stream theo cursor, không nạp hết vào bộ nhớ; mã Đơn là `TK…`, không lộ id nội bộ (AD-22)

NEW:
> **Then** server stream theo cursor, không nạp hết vào bộ nhớ; mã Đơn là `TK…`, không lộ id nội bộ (AD-20)

Lý do: D2.

**E7. Story 6.5, AC flush (`:1901`)**

OLD:
> **When** job flush theo Sự kiện chạy (singleton, tối đa một lần mỗi phút)

NEW:
> **When** job flush theo kết nối chạy (mỗi Sự kiện tối đa một kết nối; singleton, debounce 45 giây để P95 ≤ 1 phút cả khi Đơn đổ liên tục) *(Quyết định 4 của spec 6.5, lệch có chủ đích với "tối đa một lần mỗi phút" ban đầu)*

Lý do: F3.

**E8. Story 6.6, thêm AC sau AC kết nối lại (`:1936`)**

NEW:
> **And** sau `grantor_removed` (người cấp đã rời BTC), "Kết nối lại" luôn tạo Sheet mới, không dò Sheet cũ, vì Sheet cũ nằm trong Drive của người đã rời. Câu "Sheet nằm trong Drive của …" ghi đúng chủ file *(Mason chốt 28/11/2026, retro Epic 6 K1, K4; code ở action item E6-2)*

Lý do: quyết định 1.

**E9. Story 7.1, thêm hai AC sau AC Cần xử lý (`:1958`)**

NEW:
> **And** `cancelEvent` enqueue `integration.sheet_row_changed` bằng chính `tx` cho mọi Đơn mà lệnh đổi trạng thái hoặc có Vé đổi: Đơn `pending`/`paid`/`review` → `cancelled`, và Đơn có Vé `valid` → `cancelled` ("Đã check-in" và "Số Vé" trên Sheet chỉ đếm Vé `valid`). Nhánh `event_cancelled` của `markPaid` (Đơn `expired` → `cancelled`) cũng enqueue. Spec 7.1 chọn mỗi Đơn một job hay một job cấp Sự kiện đánh dấu mọi Đơn bẩn (Sự kiện 5.000 Đơn), miễn là cùng `tx`. Có test cho cả hai đường và cho rollback, như `sheet-row-changed.test.ts` (FR-32, AD-12, AD-23) *(retro Epic 6 F2)*
> **And** Đơn `pending` bị hủy chưa từng trả tiền có trạng thái `cancelled`, thuộc `GOOGLE_SHEET_ORDER_STATUSES`, nên sẽ lên Sheet thành dòng mới "Đã hủy". Spec 7.1 chốt giữ hay loại các Đơn này khỏi Sheet, và lần đẩy đầu với flush dùng cùng một luật *(đối chiếu spec sau Epic 6)*

Lý do: F2.

**E10. Story 7.2, thêm AC sau AC "Đã hoàn tay" phần 1 (`:1989`)**

NEW:
> **And** chuyển `cancelled → refunded` dùng lại `OrderReview.refund` của Story 4.4 (`ordering/order-review.ts`), vốn đã enqueue `integration.sheet_row_changed` bằng cùng `tx`. Viết đường chuyển mới thì phải enqueue như vậy (FR-32, AD-23) *(retro Epic 6 F2)*

Lý do: F2.

**E11. Story 7.5, thêm AC sau AC `voidTickets` (`:2061`)**

NEW:
> **And** `voidTickets` enqueue `integration.sheet_row_changed` bằng chính `tx` cho mọi Đơn có Vé vừa bị vô hiệu, cách làm như Story 7.1 ("Đã check-in" và "Số Vé" chỉ đếm Vé `valid`) (FR-32, AD-23) *(retro Epic 6 F2)*

Lý do: F2.

**E12. Story 7.6, thêm hai AC sau AC `flows.deleteAccount` (`:2100`)**

NEW:
> **And** `flows.deleteAccount` gỡ tư cách Admin và CTV theo cùng đường với `flows.removeMember` (Story 6.6). Trong cùng transaction, với mọi BTC người đó là Admin: thu hồi CTV (`checkin.revokeCheckersOfMember`), và mọi kết nối Google Sheets người đó cấp chuyển `auth_revoked` (`integration.revokeSheetConnectionsOfGrantor`, mã `grantor_removed`). Owner/Admin còn lại nhận email và banner của Story 6.6. Có test: Admin là người cấp tự xóa tài khoản → kết nối `auth_revoked`, worker không gọi Google bằng token của họ nữa (AD-23, AD-24) *(retro Epic 6 K2)*
> **And** kết nối `auth_revoked` không giữ refresh token. Mọi lệnh chuyển `auth_revoked` (`invalid_grant`, người cấp thu hồi quyền, `grantor_removed` từ `removeMember` hay `deleteAccount`) xóa trắng `refresh_token` trong cùng UPDATE. Cột cho phép `NULL` khi và chỉ khi `status = 'auth_revoked'` (sửa CHECK của migration 0038), và migration xóa trắng token của kết nối đang `auth_revoked`. "Kết nối lại" vẫn chạy vì luôn lấy token mới qua OAuth. Không gọi endpoint revoke của Google (như Story 6.4) (AD-23, NFR-8) *(Mason chốt 28/11/2026, retro Epic 6 K5)*

Lý do: K2, K5, quyết định 4.

**E13. Story 7.6, AC enqueue khi ẩn danh (`:2107`)**

OLD:
> **And** handler ẩn danh của mô-đun đồng bộ Sheets enqueue `integration.sheet_row_changed` cho mọi Đơn bị ẩn danh thuộc Sự kiện có kết nối Google Sheets, để lần flush kế tiếp ghi đè các cột tên, SĐT, email trên Sheet bằng giá trị ẩn danh (Story 6.5)

NEW:
> **And** handler `ordering.anonymize_user` enqueue `integration.sheet_row_changed` bằng chính `tx` ghi đè cho mọi Đơn bị ẩn danh, để lần flush kế tiếp ghi đè các cột tên, SĐT, email trên Sheet bằng giá trị ẩn danh. `ordering` không biết Sự kiện nào có kết nối: handler của `integration` bỏ qua Sự kiện chưa kết nối (Story 6.5, AD-12, AD-23)

Lý do: K2 (cùng cụm). Mô-đun ghi đè tên, SĐT, email trên Đơn là `ordering`.

**E14. Story 9.1, khối AC mới (thêm sau khối `TRUST_PROXY_HOPS`, trước khối image `web`)**

NEW:
> **Given** load balancer, ingress, CDN và server Next ở staging, production
> **When** cấu hình log truy cập
> **Then** log không ghi giá trị bộ lọc Người mua trên URL: `q` của `GET /v1/orgs/:orgId/events/:eventId/orders` và `…/orders/export`, `tim` của trang tab Đơn (`?tab=don`). Bỏ query string hoặc che hai tham số này; kiểm bằng một request thử rồi đọc log của từng tầng (AD-35, NFR-8) *(retro Epic 6 D1)*

Lý do: D1.

**E15. Story 9.1, khối AC mới (thêm sau khối runbook xoay khóa Mã QR vé)**

NEW:
> **Given** runbook xoay khóa `GOOGLE_SHEETS_TOKEN_KEYS` (gộp cùng tài liệu với runbook xoay khóa Mã QR vé)
> **When** viết runbook và diễn tập ở staging
> **Then** runbook có lệnh tra phiên bản khóa đang dùng (`SELECT split_part(refresh_token, ':', 1), count(*) FROM sheet_connections WHERE refresh_token IS NOT NULL GROUP BY 1`, và tương tự cho `sheet_oauth_states.code_verifier`). Runbook chọn một cách bỏ khóa cũ: giữ khóa cũ tới khi không còn ciphertext nào dùng nó, hoặc công cụ mã hóa lại. Khóa đã lộ phải mã hóa lại ngay rồi bỏ khỏi env (AD-23, AD-36) *(retro Epic 6 K6)*
> **And** instance thiếu phiên bản khóa của một ciphertext đang dùng thì phát cảnh báo vận hành ngay, không chờ tới lúc flush vào dead-letter trong khi UI vẫn `active`

Lý do: K6.

### 4.2 Architecture (`ARCHITECTURE-SPINE.md`)

**A1. Bảng mô-đun, dòng `integration` (`:40`)**

OLD:
> | `integration` | Kết nối Google Sheets và ánh xạ dòng, danh mục thông báo |

NEW:
> | `integration` | Kết nối Google Sheets (`sheet_connections`, `sheet_oauth_states`), dòng bẩn (`sheet_dirty_rows`), adapter Google (`google-client.ts`, gọi bằng `fetch`), email mất quyền, danh mục thông báo. Queue `integration.sheet_row_changed` khai báo ở `ticketing` (producer thấp nhất, AD-12) |

Lý do: F3, F8.

**A2. Bảng "Email theo mô-đun", thêm dòng sau dòng `ordering` (`:51`)**

NEW:
> | `integration` | Báo mất quyền ghi Google Sheet của một Sự kiện, mỗi mốc `auth_revoked_at` một lần, tới Owner và mọi Admin còn vai | Queue `integration.sheets-auth-revoked-email` (job gốc theo kết nối và mốc, job con theo người nhận) |

Lý do: F3.

**A3. AD-12, thêm vào cuối Rule (`:220`)**

NEW:
> **Nơi khai báo queue** *(retro Epic 6 F8)*: tên queue nằm trong `packages/contracts` (`JobQueue`). `defineQueue` nằm ở mô-đun xử lý, trừ khi producer ở mô-đun khác: khi đó queue khai báo ở producer thấp nhất trong đồ thị mô-đun, để không producer nào import mô-đun xử lý (vd. `payment.reconcile-order` ở `ordering`, `integration.sheet_row_changed` ở `ticketing`). Tên queue là `<mô-đun>.<kebab-case>`. Ngoại lệ có chủ đích: `integration.sheet_row_changed` giữ snake_case theo chữ AD-23 (Mason chốt 28/11/2026).

Lý do: F8, quyết định 3.

**A4. AD-15, câu UPDATE trong Rule (`:240`)**

OLD:
> …rồi chạy `UPDATE tickets SET checked_in_at=now(), checked_in_by=:user, checkin_scan_id=:scanId WHERE id=:id AND event_id=:event AND status='valid' AND checked_in_at IS NULL`.

NEW:
> …rồi chạy `UPDATE tickets SET checked_in_at=now(), checked_in_by=:user, checkin_scan_id=:scanId, checkin_method=:method WHERE id=:id AND event_id=:event AND status='valid' AND checked_in_at IS NULL`. `checkin_method` là `scan` (quét Mã QR vé) hoặc `manual` (tra tay rồi check-in); `NULL` khi chưa check-in, hoặc Vé check-in trước Story 6.5 (CHECK). UPDATE ghi được thì enqueue `integration.sheet_row_changed` bằng cùng `tx` (AD-23).

Lý do: F3.

**A5. AD-23, thay toàn bộ (`:307-311`)**

OLD:
> ### AD-23 — Google Sheets đồng bộ một chiều theo mã Đơn
>
> - **Binds:** FR-32; `integration`
> - **Prevents:** Ghi đè sai dòng khi BTC chèn, xóa hay sắp xếp lại Sheet; dùng token của người đã rời BTC.
> - **Rule:** Mỗi Sự kiện có tối đa một kết nối Sheet, … chỉ `auth_revoked` sinh thông báo cho BTC.

NEW:
> ### AD-23 — Google Sheets đồng bộ một chiều theo mã Đơn
>
> - **Binds:** FR-32, NFR-6, NFR-8; `integration`, `flows` (`removeMember`, `deleteAccount`), mọi producer đổi Đơn hay Vé
> - **Prevents:** Ghi đè sai dòng khi BTC chèn, xóa hay sắp xếp lại Sheet; mất thay đổi khi throttle; dùng token của người đã rời BTC; tiếp tục ghi dữ liệu Người mua vào Drive của người đã rời.
> - **Rule:**
>   - **Kết nối:** mỗi Sự kiện tối đa một kết nối (`sheet_connections`, unique `event_id`), do Owner/Admin tạo bằng OAuth riêng: scope `drive.file`, PKCE S256, `state` dùng một lần (DB chỉ giữ hash, `sheet_oauth_states`). Refresh token và `code_verifier` mã hóa bằng `SecretBox` với khóa riêng `GOOGLE_SHEETS_TOKEN_KEYS` (ciphertext `v<k>:`). Adapter `google-client.ts` gọi Google bằng `fetch` (`redirect: 'error'`, timeout 10 giây), không dùng SDK.
>   - **Lần đẩy đầu:** job `integration.sheet-initial-sync` tạo một spreadsheet mới trong Drive của người cấp (không kết nối Sheet có sẵn), lưu `spreadsheet_id`/`spreadsheet_url` ngay sau khi tạo (retry không tạo Sheet thứ hai), ghi tiêu đề và mọi Đơn có trạng thái trong `GOOGLE_SHEET_ORDER_STATUSES` (`paid`, `review`, `cancelled`, `refunded`), rồi chuyển `active`.
>   - **Dòng bẩn:** mọi lệnh đổi Đơn sang một trạng thái trong `GOOGLE_SHEET_ORDER_STATUSES`, mọi check-in và mọi lệnh đổi Vé enqueue `integration.sheet_row_changed {eventId, orderId}` bằng chính `tx` (AD-12). Hiện có: `markPaid` (`pay`, `moveToReview`), `OrderReview` (từ chối, hoàn tay), `ticketing.checkIn`; Epic 7 thêm hủy Sự kiện, hoàn tiền, vô hiệu Vé, ẩn danh. Handler upsert `sheet_dirty_rows (connection_id, order_id)` và tăng `version`; Sự kiện chưa kết nối thì bỏ qua.
>   - **Flush:** queue `integration.sheet-flush` theo kết nối, policy `singleton`, debounce 45 giây (`SHEET_FLUSH_WINDOW_SECONDS`) để P95 từ lúc Đơn đổi tới lúc lên Sheet ≤ 1 phút (Quyết định 4 của Story 6.5). Ghi `valueInputOption=RAW`; tìm dòng theo cột Mã Đơn, thiếu thì thêm; tìm tab theo `sheet_tab_id`, cột theo developer metadata `tickee.column`; chỉ ghi cột Tickee, thiếu cột thì thêm. Xóa dòng bẩn theo cặp `(order_id, version)` đã đọc, nên thay đổi đến giữa lượt không mất. Chỉ ghi lại dòng của Đơn bẩn: dòng BTC xóa trên Sheet được ghi lại khi Đơn đó đổi.
>   - **Sheet mất** (spreadsheet 404, mất tab, mất cột Mã Đơn): đặt lại spreadsheet, chuyển `syncing` và chạy lại lần đẩy đầu vào Sheet mới.
>   - **Trạng thái:** `active` | `syncing` | `retrying` | `auth_revoked`, kèm `last_synced_at`, `last_error_code`, `auth_revoked_at` (có khi và chỉ khi `auth_revoked`). Lỗi tạm thời và quota → `retrying`, retry có backoff, hết lượt → dead-letter (NFR-10), không báo BTC. Chuyển `auth_revoked` là một CAS cùng transaction với enqueue email (`integration.sheets-auth-revoked-email`, mỗi mốc một lần) và tín hiệu `org_status_changed`; dòng bẩn được giữ. Nguồn: Google trả `invalid_grant` hoặc người cấp thu hồi quyền; người cấp bị xóa khỏi BTC (`flows.removeMember`) hoặc xóa tài khoản (`flows.deleteAccount`, từ Story 7.6), mã `grantor_removed`, trong cùng transaction của lệnh đó. Chỉ `auth_revoked` sinh thông báo cho BTC (banner qua `reporting.notices`, AD-34).
>   - **Token sau khi mất quyền** *(từ Story 7.6; Mason chốt 28/11/2026, retro Epic 6 K5)*: lệnh chuyển `auth_revoked` xóa trắng `refresh_token` trong cùng UPDATE. Không gọi endpoint revoke của Google.
>   - **Kết nối lại:** OAuth mới, token mới. Dùng lại Sheet cũ nếu dò được bằng token mới, không thì tạo Sheet mới. Sau `grantor_removed` luôn tạo Sheet mới, không dò *(Mason chốt 28/11/2026, retro Epic 6 K1; code ở E6-2)*. Rồi flush mọi dòng bẩn và chuyển `active`.
>   - **Ngắt kết nối:** xóa dòng kết nối (dòng bẩn xóa theo nhờ `ON DELETE CASCADE`), audit và tín hiệu trong một transaction; Sheet giữ nguyên trong Drive.

Lý do: F3, F10, K2, K5, quyết định 1 và 4.

**A6. AD-24, Rule (`:317`)**

OLD (câu thứ tư):
> Xóa Tài khoản Tickee hoặc rút lại đồng ý = `flows.deleteAccount()`: `identity` vô hiệu đăng nhập và enqueue `<module>.anonymize_user` cho từng mô-đun có cột cá nhân; không xóa cứng Đơn, `payment_events` hay `audit_events`.

NEW:
> Xóa Tài khoản Tickee hoặc rút lại đồng ý = `flows.deleteAccount()`: `identity` vô hiệu đăng nhập và enqueue `<module>.anonymize_user` cho từng mô-đun có cột cá nhân; trong cùng transaction gỡ tư cách Admin và CTV như `flows.removeMember`, gồm chuyển `auth_revoked` (`grantor_removed`) mọi kết nối Google Sheets người đó cấp (AD-23); không xóa cứng Đơn, `payment_events` hay `audit_events`. Handler `ordering.anonymize_user` enqueue `integration.sheet_row_changed` cho mọi Đơn nó ghi đè, để Sheet nhận giá trị ẩn danh.

Lý do: K2.

**A7. AD-25, danh sách flow MVP (`:323`)**

OLD (cuối câu):
> …`deleteAccount` (AD-24), `acceptCheckerInvite` (AD-30), `scanTicket` (AD-15), `lookupTickets` và `manualCheckIn` (tra tay, check-in tay).

NEW:
> …`deleteAccount` (AD-24), `removeMember` (Story 2.4, 6.6: xóa Admin, thu hồi CTV của người đó trong các Sự kiện của BTC, chuyển `auth_revoked` mọi kết nối Google Sheets người đó cấp; `DELETE /v1/orgs/:orgId/members/:memberId` ở `flows/member-removal.controller.ts`), `acceptCheckerInvite` (AD-30), `scanTicket` (AD-15), `lookupTickets` và `manualCheckIn` (tra tay, check-in tay).

Lý do: F3.

**A8. Stack, dòng `@googleapis/sheets` (`:484`)**

OLD:
> | `@googleapis/sheets` | 18.1.1 |

NEW:
> | Google Sheets API (REST, gọi bằng `fetch` qua `google-client.ts`; không dùng `@googleapis/sheets`, Story 6.4) | v4 |

Lý do: F3.

### 4.3 PRD (`prds/prd-tickee-2026-10-27/prd.md`)

**P1. Frontmatter:** `updated: 2026-11-13` → `updated: 2026-11-28`.

**P2. FR-32 (`:474`, `:480`)**

OLD:
> Owner hoặc Admin kết nối một Google Sheet của BTC. Hệ thống ghi mỗi Đơn thành một dòng, rồi cập nhật trạng thái thanh toán và trạng thái check-in.
> …
> - BTC sửa hoặc xóa cột/dòng trên Sheet: `[ASSUMPTION: hệ thống ghi lại dòng bị mất ở lần cập nhật kế tiếp và không ghi đè cột do BTC tự thêm — xem Câu hỏi mở #6]`

NEW:
> Owner hoặc Admin kết nối Sự kiện với Google Sheets. Tickee tạo một Google Sheet mới trong Drive của người cấp quyền, ghi mỗi Đơn thành một dòng, rồi cập nhật trạng thái thanh toán và trạng thái check-in. *(28/11/2026, Epic 6: luôn tạo Sheet mới, không kết nối Sheet có sẵn.)*
> …
> - BTC chèn, xóa hay sắp xếp lại dòng, hoặc thêm cột: Tickee tìm dòng theo Mã Đơn và chỉ ghi các cột của mình, nên không ghi đè cột do BTC tự thêm. Dòng BTC xóa được ghi lại khi Đơn đó đổi trạng thái hoặc có check-in, không phải ở lần đồng bộ kế tiếp. BTC xóa cả Sheet thì Tickee tạo Sheet mới. *(Đã chốt 28/11/2026, Câu hỏi mở #6.)*

Lý do: F10, quyết định 2.

**P3. §13 Câu hỏi mở, câu 6 (`:685`)**

OLD:
> 6. **Google Sheets:** hệ thống xử lý thế nào khi BTC sửa hoặc xóa cột/dòng, hoặc khi quyền OAuth hết hạn?

NEW:
> 6. ~~**Google Sheets**~~ — **Đã chốt (28/11/2026, Epic 6):** Tickee luôn tạo Sheet mới, tìm dòng theo Mã Đơn, chỉ ghi cột của mình; dòng BTC xóa được ghi lại khi Đơn đó đổi (FR-32). Mất quyền OAuth → dashboard và email báo BTC kết nối lại (Story 6.6).

**P4. §14 Danh mục giả định (`:708`)**

OLD:
> - FR-32: Cách xử lý khi BTC sửa Sheet.

NEW:
> - FR-32: Cách xử lý khi BTC sửa Sheet. Đã chốt 28/11/2026, xem FR-32 và Câu hỏi mở #6.

Lý do P3, P4: F10.

### 4.4 UX (`ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md`)

**U1. Frontmatter:** `updated: 2026-11-13` → `updated: 2026-11-28`.

**U2. Bảng thành phần, dòng `needs-action-row` (`:196`), cột "Ở đâu"**

OLD:
> | `needs-action-row` | Cần xử lý, tab Đơn | Mở → `Sheet` chi tiết: …

NEW:
> | `needs-action-row` | Cần xử lý (tab Đơn chỉ lọc và xem Đơn Cần xử lý, không có thao tác; lệch có chủ đích, Story 6.1, Mason chốt 26/11/2026) | Mở → `Sheet` chi tiết: …

Phần còn lại của dòng giữ nguyên.

**U3. Bố cục Tổng quan Sự kiện, thêm gạch đầu dòng sau dòng `recent-orders-block` (`:203`)**

NEW:
> - Bảng Vé theo Hạng vé: đã bán · đang giữ chỗ · còn lại / sức chứa. Không có cột doanh thu theo Hạng vé như mockup, vì `paid_amount` là của cả Đơn và không chia được khi duyệt tay lệch tiền (lệch có chủ đích, Story 6.2).

Lý do U2, U3: D2. Không sửa mockup HTML.

### 4.5 `deferred-work.md`

- **D1.** Sau mục "Sheet chứa tên, email, SĐT…" có `story: 7.6` (`:1345`), thêm:
  > - Ghi thêm (28/11/2026, retro Epic 6 K2, K5, E6-3): AC 7.6 đã có ba vế: `ordering.anonymize_user` enqueue `sheet_row_changed`; `deleteAccount` chuyển `auth_revoked` các kết nối người đó cấp, như `removeMember`; mọi kết nối `auth_revoked` xóa trắng refresh token. Spine AD-23, AD-24 đã ghi. Câu báo cho BTC lúc kết nối đã có từ 6.4 (`driveNote`).

### 4.6 `sprint-status.yaml`

- `last_updated`: ngày giờ áp đề xuất.
- `epic-6-retro-e6-3-doi-chieu-spec`: `status: done`, thêm `note`: xong qua `sprint-change-proposal-2026-11-28-doi-chieu-spec-epic-6.md`. F8 giữ tên queue, ghi ngoại lệ ở AD-12; K5 xóa trắng refresh token ở mọi lần `auth_revoked` (AC 7.6).
- `epic-6-retro-e6-2-ket-noi-lai-sheet-moi`: giữ `status: open`, thêm `note`: quyết định "luôn tạo Sheet mới sau `grantor_removed`" đã ghi vào AC 6.6 và AD-23 qua đề xuất E6-3; còn code.
- Không đổi epic hay story. Không sửa câu hỏi mở của retro Epic 6 (E6-3 không trả lời câu nào trong đó).

## 5. Bàn giao

**Phạm vi:** Minor. Chỉ sửa tài liệu, không thêm story, không đổi thứ tự epic.

| Vai | Việc |
|---|---|
| Developer agent (phiên này) | Áp §4.1–4.6 trên branch `docs/e6-3-doi-chieu-spec`; commit và mở PR khi Mason bảo |
| Mason | Duyệt đề xuất; quyết định commit, push, PR |
| Story 7.1 | Enqueue Sheet cho `cancelEvent` và nhánh `event_cancelled` của `markPaid`; chốt Đơn `pending` bị hủy có lên Sheet không |
| Story 7.2, 7.5 | Enqueue Sheet cho hoàn tiền và vô hiệu Vé |
| Story 7.6 | `deleteAccount` chuyển `auth_revoked` như `removeMember`; xóa trắng refresh token khi `auth_revoked` (migration); `ordering.anonymize_user` enqueue Sheet |
| Story 9.1 | Log truy cập không ghi bộ lọc Người mua; runbook xoay `GOOGLE_SHEETS_TOKEN_KEYS` |
| E6-2, E6-4, E6-6 (phiên riêng) | Còn lại trước Story 7.1: E6-6 bắt buộc, E6-4 nên làm. E6-2 trước kết nối Sheets thật đầu tiên |

**Tiêu chí hoàn thành:**
- `grep -n 'cột trạng thái check-in "k/N"\|không lộ id nội bộ (AD-22)\|tối đa một lần mỗi phút)$\|handler ẩn danh của mô-đun đồng bộ Sheets' epics.md` không còn kết quả.
- `grep -n "integration.sheet_row_changed" epics.md` có kết quả ở Story 7.1, 7.2, 7.5, 7.6.
- AC 7.6 có `revokeSheetConnectionsOfGrantor` và câu xóa trắng `refresh_token`; AC 9.1 có khối log truy cập (`q`, `tim`) và khối runbook `GOOGLE_SHEETS_TOKEN_KEYS`.
- `grep -n "@googleapis/sheets\` | 18\|tối đa một lần mỗi phút" ARCHITECTURE-SPINE.md` không còn kết quả.
- Spine: AD-23 có `sheet_dirty_rows`, `tickee.column`, `SHEET_FLUSH_WINDOW_SECONDS`, `auth_revoked_at`, `grantor_removed`; AD-25 có `removeMember`; AD-12 có đoạn "Nơi khai báo queue"; AD-15 có `checkin_method`; bảng email có dòng `integration`.
- PRD: FR-32 không còn `[ASSUMPTION`; câu hỏi mở 6 gạch và ghi ngày chốt.
- `EXPERIENCE.md`: dòng `needs-action-row` có ghi chú Story 6.1; bố cục Tổng quan có dòng bảng Vé theo Hạng vé.
- `deferred-work.md` có D1; `sprint-status.yaml` có E6-3 `done` và E6-2 kèm `note`.
