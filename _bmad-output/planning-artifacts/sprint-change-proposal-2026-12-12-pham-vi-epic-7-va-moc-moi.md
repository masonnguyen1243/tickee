---
title: 'Sprint Change Proposal: số phận Story 7.5, 7.6 và mốc thay "trước Closed Beta"'
date: '2026-12-12'
author: 'Mason (quyết) · Developer agent (soạn)'
status: 'approved'
approved: '2026-12-12'
scope: 'moderate'
trigger_story: 'retro Epic 7 (epic-7-retro-2026-12-12.md), action item E7-1 và E7-5'
---

# Sprint Change Proposal: số phận Story 7.5, 7.6 và mốc thay "trước Closed Beta"

## 1. Tóm tắt vấn đề

### Nguồn gốc

Retro Epic 7 (`_bmad-output/implementation-artifacts/epic-7-retro-2026-12-12.md`, verdict `rejected`) nêu hai việc mà chỉ Mason quyết được.

**E7-1: 7.5 và 7.6 ghi `done` nhưng chưa có code** (retro R1, R3, C1).
- `sprint-status.yaml:106-113` ghi hai story là `done` kèm câu "không làm thêm" (06/12/2026).
- Tài liệu kế hoạch vẫn coi cả hai là bắt buộc:
  - PRD: FR-35 (tùy chọn vô hiệu Vé), FR-38, NFR-8, §8;
  - spine: AD-24, AD-25, AD-28;
  - `epics.md` 7.5, 7.6.
- SCP 06/12 đã đặt thứ tự "7.5 → Epic 10 → 7.6". SCP 09/12 (Phát hiện phụ) cũng nêu chuyện 7.6 chưa có code, nhưng chưa ai quyết.
- Ở HEAD không có `voidTickets`, `deleteAccount` hay `anonymize_user`.
- Lệnh hủy (`apps/api/src/modules/event/event-status.service.ts:96`) chặn Sự kiện đang bị khóa. Phía Quản trị Tingee chỉ có khóa và mở khóa (`apps/api/src/flows/moderation.controller.ts:36,49,62,75`).
  - Hệ quả: Sự kiện lừa đảo bị khóa vẫn giữ Vé quét xanh, và Đơn của nó không vào danh sách hoàn tiền, vì danh sách đó chỉ áp cho Sự kiện `cancelled` (`ordering/event-refunds.ts:196`).
- Giao diện vẫn hứa người dùng tự xóa dữ liệu và tự rút đồng ý được:
  - `apps/web/app/(public)/dong-y/consent-form.tsx:76`;
  - `chinh-sach-du-lieu/page.tsx:46-48`.
- 10 mục hoãn trong `deferred-work.md` đang trỏ tới 7.5 hoặc 7.6.

**E7-5: mốc "trước Closed Beta" không còn** (retro R6).
- Closed Beta đã bị gỡ khỏi code ngày 01/12/2026 (`spec-mua-ve-khong-dang-nhap-dashboard-btc-bo-closed-beta-2fa.md`, migration `0043_drop_closed_beta.sql`).
- Epic 7, Epic 9, sáu action item và nhiều mục hoãn vẫn mang mốc cũ.
- Epic 10 và 11 dùng mốc "trước khi lên production", nhưng Epic 9 (lên production) cũng đã đóng không làm ngày 06/12.

### Bối cảnh đã đổi từ khi viết 7.5 và 7.6

- **Từ 01/12, Người mua không có tài khoản đăng nhập.** Đơn tạo dòng `users.kind = buyer_record`, không đăng nhập được (`identity/user-directory.ts:55-56`). Nút "Xóa tài khoản" trên trang Tài khoản (AC cũ của 7.6) vì vậy không phục vụ được Người mua.
- **Owner thì luôn bị từ chối.** Owner phải chuyển quyền Owner trước khi xóa, mà mọi Owner đều đang làm Owner một BTC (đăng ký tạo BTC luôn). Ở AC cũ, mọi lần Owner bấm xóa đều bị từ chối.
- **Tài khoản Thành viên không đi qua 7.6.** Owner xóa các tài khoản này theo FR-2 (Epic 11).
- **"Vé của tôi" đã gỡ.** Các AC của 7.5 về "Vé của tôi" và link chia sẻ không còn đối tượng.

### Quyết định Mason đã chốt (12/12/2026)

| # | Quyết định |
|---|---|
| D1 | **7.5 viết lại thành "Quản trị Tingee hủy Sự kiện đang bị khóa".** Dùng lại toàn bộ luồng hủy của 7.1: Vé bị hủy, Đơn vào danh sách hoàn tiền 7.2, email và Sheets chạy như cũ. Bỏ `voidTickets` và trạng thái `voided`. |
| D2 | **7.6 viết lại thành "Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý".** Người dùng gửi yêu cầu qua kênh liên hệ. Quản trị Tingee tìm theo email hoặc SĐT rồi chạy `flows.deleteAccount`. Phần ẩn danh, Sheets và K5 giữ như AC cũ. Sửa câu hứa trên web cho khớp. |
| D3 | **Mốc mới: "trước Sự kiện thật đầu tiên".** Đây là Sự kiện đầu tiên bán hoặc phát Vé cho người thật, có phí hay miễn phí. Mốc này thay "trước Closed Beta", và thay luôn "trước khi lên production" của Epic 10 và 11. |
| D4 | **Phạm vi đề xuất:** chỉ phần Epic 7 và nhãn mốc. Việc gỡ Closed Beta, đăng nhập khi mua và "Vé của tôi" khỏi tài liệu kế hoạch (FR-37, Story 2.5, landing, §11.1, EXPERIENCE.md) để cho lượt đồng bộ đặc tả E7-8 và E11-4 (`deferred-work.md:1558`). |

## 2. Phân tích tác động (kết quả checklist)

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| 1.1 Story kích hoạt | [x] | Retro Epic 7, action item E7-1 và E7-5 |
| 1.2 Loại vấn đề | [x] | Hiểu sai trạng thái (đóng không làm nhưng ghi `done`), cộng với bối cảnh đã đổi sau thay đổi 01/12 |
| 1.3 Bằng chứng | [x] | §1, các dòng code và tài liệu dẫn ở trên |
| 2.1 Epic hiện tại | [!] | Epic 7 chưa xong theo kế hoạch: mở lại, `done` → `in-progress` |
| 2.2 Thay đổi cấp epic | [!] | Viết lại AC 7.5 và 7.6; ghi chú đóng 7.7; sửa mô tả Epic 7 |
| 2.3 Epic tương lai | [x] | Không còn epic nào chưa làm. Epic 8 và 9 đóng không làm; Epic 10 và 11 đã xong |
| 2.4 Epic lỗi thời / mới | [!] | Không thêm epic. Epic 9 đóng không làm, nên không còn epic nào mang việc hạ tầng trước Sự kiện thật đầu tiên (§3, rủi ro) |
| 2.5 Thứ tự | [!] | 7.5 làm trước 7.6. 7.5 nhỏ (dùng lại 7.1) và đóng lỗ hổng chống lừa đảo; 7.6 chờ kênh liên hệ chốt ở E7-2 |
| 3.1 PRD | [!] | §2 (vai Quản trị Tingee), FR-38, §4.9, FR-35, NFR-8, §8, R-1, §11.1 (hai dòng), §11.4 (một hàng), §13 câu #7, §14 (hai giả định) |
| 3.2 Architecture | [!] | AD-24, AD-25 (danh sách flow), AD-28, bảng phủ FR, bảng Deferred, câu hỏi mở, mốc diễn tập khôi phục |
| 3.3 UX | [!] | EXPERIENCE.md: IA Tài khoản, IA Quản trị Tingee, hai trạng thái (xóa tài khoản khi còn Vé, xác nhận khóa) |
| 3.4 Artifact khác | [!] | `sprint-status.yaml` (story, epic, 9 action item); `deferred-work.md` (10 mục hoãn, 1 ghi chú mốc); `epic-7-context.md` (ghi chú đầu file) |
| 4.1 Sửa trực tiếp | Viable | Viết lại hai story trong Epic 7. Effort: 7.5 thấp, 7.6 trung bình. Rủi ro thấp |
| 4.2 Rollback | Not viable | Không có code của 7.5 hay 7.6 để gỡ |
| 4.3 Xem lại MVP | Viable | Phạm vi MVP giữ nguyên về nghĩa vụ (chống lừa đảo, NĐ 13). Chỉ đổi cách làm sang Quản trị Tingee thao tác, bỏ phần tự phục vụ |
| 4.4 Chọn hướng | [x] | Option 1: sửa trực tiếp trong Epic 7 |

## 3. Hướng đi đề xuất

**Chọn sửa trực tiếp (Option 1):** viết lại 7.5 và 7.6, mở lại Epic 7, đổi nhãn mốc.

### Lý do

**7.5: hủy thay vì vô hiệu Vé.**
- Luồng hủy của 7.1 đã có sẵn những gì cần:
  - hủy Vé (quét ra đỏ `EVENT_CANCELLED`);
  - Đơn vào danh sách hoàn tiền 7.2;
  - email hủy;
  - Sheets và tín hiệu realtime.
- Luồng này đã được test và chạy thử trên stack thật (retro, mục Behavior verification).
- Đi theo hướng này, không cần trạng thái `voided`, không cần nhánh doanh thu riêng cho Vé `voided`, không cần email riêng. 5 mục hoãn của 7.5 hết đối tượng.

**7.6: Quản trị Tingee làm thay người dùng.**
- Người cần quyền xóa dữ liệu nhiều nhất là Người mua, mà Người mua không đăng nhập được.
- Owner thì luôn bị chặn bởi luật "chuyển quyền Owner trước".
- Vì vậy chỉ cách Quản trị Tingee làm thay mới phủ được cả hai nhóm.
- Lõi ẩn danh (`deleteAccount`, `anonymize_user`, Sheets, K5) giữ nguyên như AC cũ.

**Mốc "trước Sự kiện thật đầu tiên".**
- Mốc này rõ nghĩa: là lúc dữ liệu thật của Người mua đầu tiên đi vào hệ thống. Từ đó NĐ 13, chống lừa đảo và giới hạn tốc độ (E4-4, E4-6) đều có hiệu lực, dù Sự kiện có phí hay miễn phí.
- Mốc này không phụ thuộc Epic 9, vốn đã đóng.

### Effort, rủi ro, lịch

- **Effort:**
  - 7.5: thấp. Thêm một route admin và một nhánh người gọi ở lệnh hủy, đổi câu chữ email, thêm nút ở `/admin`.
  - 7.6: trung bình. Gồm `flows.deleteAccount`, handler ẩn danh theo từng mô-đun, migration cho các cột `NOT NULL`, và màn tìm kiếm ở `/admin`.
- **Rủi ro:**
  - **Thấp, về kỹ thuật.** 7.5 dùng lại code đã test.
  - **Trung bình, về pháp lý.** Cách xử lý yêu cầu qua Quản trị Tingee còn chờ pháp chế xác nhận là đủ (E7-2). Kênh liên hệ cụ thể (email hỗ trợ) phải chốt trước khi build 7.6.
  - **Cao, ngoài phạm vi đề xuất này.** Epic 9 đóng không làm, nên các việc hạ tầng sau chưa có ai nhận trước Sự kiện thật đầu tiên: môi trường production, diễn tập khôi phục (NFR-4, NFR-5), kiểm thử tải NFR-3. Đề xuất này chỉ đổi nhãn mốc của Epic 9 và ghi khoảng trống đó lại (§5). Không mở lại Epic 9.
- **Lịch:** Epic 7 mở lại với 2 story. Mốc "trước Sự kiện thật đầu tiên" lùi theo 7.5, 7.6 và các action item mang mốc này.

## 4. Đề xuất thay đổi chi tiết

### 4.1 Epics (`epics.md`)

**E1. Yêu cầu tóm tắt FR-35 (dòng 90)**

OLD:
> - FR-35: … Vé đã phát vẫn hợp lệ, trừ khi Quản trị Tingee chọn vô hiệu. Có danh sách báo cáo và lịch sử khóa. Mọi thao tác ghi nhật ký.

NEW:
> - FR-35: … Vé đã phát vẫn hợp lệ. Khi xác định Sự kiện lừa đảo, Quản trị Tingee hủy Sự kiện đang bị khóa: Vé bị hủy, Người mua nhận email, Đơn vào danh sách hoàn tiền. Có danh sách báo cáo và lịch sử khóa. Mọi thao tác ghi nhật ký.

**Lý do:** D1.

**E2. Yêu cầu tóm tắt FR-38 (dòng 33)**

OLD:
> - FR-38: Người dùng xóa được Tài khoản Tickee hoặc rút lại đồng ý xử lý dữ liệu. Sau khi xóa thì không đăng nhập được nữa …

NEW:
> - FR-38: Người mua và Owner yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý qua kênh liên hệ của Tingee; Quản trị Tingee xác minh rồi thực hiện. Sau khi xóa thì không đăng nhập được nữa (với Owner) và không còn xuất hiện trong dữ liệu Người mua của các Sự kiện sắp diễn ra. Dữ liệu giao dịch mà pháp luật bắt buộc lưu được giữ ở dạng tối thiểu. Quản trị Tingee thấy trước Vé còn hiệu lực của Sự kiện chưa diễn ra.

**Lý do:** D2.

**E3. Sao lưu (dòng 172) và nhà cung cấp hạ tầng (dòng 180)**

Thay "trước Closed Beta" bằng "trước Sự kiện thật đầu tiên".
- Dòng 180: "Phải chốt trước Story 9.1 và Closed Beta" thành "Phải chốt trước Sự kiện thật đầu tiên (Epic 9 đã đóng không làm, 06/12/2026)".

**Lý do:** D3.

**E4. UX-DR24 (dòng 217) và UX-DR44 (dòng 246)**

UX-DR24:
- OLD: "Trang Tài khoản: xóa tài khoản / rút đồng ý qua `Dialog` liệt kê Vé còn hiệu lực trước khi xác nhận. Báo rõ khi bị chặn (đang là Owner, còn Đơn pending)."
- NEW: "Quản trị Tingee › Yêu cầu dữ liệu: tìm người theo email hoặc SĐT, xóa dữ liệu / rút đồng ý qua `Dialog` liệt kê Vé còn hiệu lực và Đơn còn giữ liên hệ trước khi xác nhận. Báo rõ khi bị chặn (đang là Owner, còn Đơn pending). Màn đồng ý và trang chính sách dữ liệu chỉ cách gửi yêu cầu."

UX-DR44:
- Thay "tùy chọn vô hiệu Vé" bằng "nút Hủy Sự kiện ở chi tiết Sự kiện đang bị khóa (`Dialog` nêu số Vé, số Người mua nhận email, lý do bắt buộc)".
- Thêm "Yêu cầu dữ liệu (UX-DR24)".
- Phần "hàng duyệt Closed Beta" để nguyên (D4).

**E5. Bảng phủ FR (dòng 291, 294)**

- `| FR-35 | E7 | Báo cáo, khóa/mở khóa, vô hiệu Vé |` thành `| FR-35 | E7 | Báo cáo, khóa/mở khóa, hủy Sự kiện bị khóa |`
- `| FR-38 | E7 | Xóa tài khoản, rút đồng ý |` thành `| FR-38 | E7 | Xử lý yêu cầu xóa dữ liệu, rút đồng ý |`

**E6. Thứ tự (dòng 306)**

OLD:
> Phase 1 = E1–E4; Phase 2 = E5–E8. E7 thuộc Phase 2 về thứ tự làm, nhưng là điều kiện bắt buộc trước khi mở Closed Beta. E9 làm cuối, cũng là điều kiện bắt buộc trước Closed Beta.

NEW:
> Phase 1 = E1–E4; Phase 2 = E5–E8. E7 thuộc Phase 2 về thứ tự làm, nhưng là điều kiện bắt buộc trước Sự kiện thật đầu tiên. E9 đóng không làm (06/12/2026); việc hạ tầng trước Sự kiện thật đầu tiên chưa có epic nhận (Sprint Change Proposal 12/12/2026). *(Mốc "trước Closed Beta" và "trước khi lên production" đổi thành "trước Sự kiện thật đầu tiên" từ 12/12/2026: Sự kiện đầu tiên bán hoặc phát Vé cho người thật, có phí hay miễn phí.)*

**E7. Danh sách epic: Epic 7, 9, 11 (dòng 340-343, 350, 360) và tiêu đề phần thân (dòng 1963, 2227, 2565)**

- Epic 7: tiêu đề đổi thành "*(bắt buộc trước Sự kiện thật đầu tiên)*".
  - Mô tả mới: "Người mua báo cáo Sự kiện; Quản trị Tingee khóa/mở khóa Sự kiện hoặc BTC và hủy Sự kiện đang bị khóa; BTC hủy Sự kiện kèm danh sách hoàn tiền; Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý. *(Story 7.7 đóng 01/12/2026; 7.5 và 7.6 viết lại 12/12/2026.)*"
  - Dòng mô tả dưới tiêu đề phần thân (dòng 1965) sửa giống như vậy.
- Epic 9: tiêu đề đổi thành "*(đóng không làm 06/12/2026)*". Hai dòng 2298, 2307 thay "Closed Beta" bằng "Sự kiện thật đầu tiên".
- Epic 11: tiêu đề đổi "*(bắt buộc trước khi lên production)*" thành "*(bắt buộc trước Sự kiện thật đầu tiên)*".

**E8. Story 7.4, AC Dialog khóa (dòng 2062)**

- OLD: "**Then** chọn khóa Sự kiện hay cả BTC, lý do bắt buộc, tùy chọn "Vô hiệu Vé đã phát" (UX-DR44)"
- NEW: "**Then** chọn khóa Sự kiện hay cả BTC, lý do bắt buộc (UX-DR44). *(12/12/2026: bỏ tùy chọn "Vô hiệu Vé đã phát"; Sự kiện lừa đảo xử lý bằng Story 7.5.)*"

**Lý do:** code 7.4 đã làm như vậy (7.4-a Quyết định 1).

**E9. Story 7.5: thay toàn bộ** (dòng 2078-2105)

> ### Story 7.5: Quản trị Tingee hủy Sự kiện đang bị khóa
>
> *(Viết lại 12/12/2026 theo Sprint Change Proposal 12/12/2026, thay "Vô hiệu Vé đã phát". Bỏ `flows.voidTickets` và `cancel_reason = voided`.)*
>
> As a Quản trị Tingee,
> I want hủy một Sự kiện lừa đảo đang bị khóa,
> So that Vé của Sự kiện đó không vào cổng được và Người mua biết để đòi lại tiền.
>
> **Acceptance Criteria:**
>
> **Given** Sự kiện `published` hoặc `hidden` đang bị khóa, hoặc BTC của nó đang bị khóa
> **When** Quản trị Tingee mở chi tiết Sự kiện ở `/admin` và bấm "Hủy Sự kiện"
> **Then** `Dialog` hiện số Vé `valid` và số Người mua sẽ nhận email (cùng số liệu với `cancel-preview` của Story 7.1), nói rõ không hoàn tác được và bắt buộc ghi lý do (FR-35, UX-DR44)
> **And** Sự kiện chưa bị khóa, và BTC của nó cũng không bị khóa, thì không có thao tác này. Quản trị Tingee khóa trước (Story 7.4)
> **And** BTC bị khóa thì chi tiết BTC liệt kê các Sự kiện `published`/`hidden` kèm số Vé `valid`; Quản trị Tingee hủy từng Sự kiện
>
> **Given** đã xác nhận
> **When** gọi `POST /v1/admin/events/:eventId/cancel` (`@RequirePlatformAdmin`, dưới tiền tố `/v1/admin` để giới hạn IP phủ, bắt buộc `Idempotency-Key` như lock/unlock)
> **Then** chạy trong một transaction đúng các bước của `flows.cancelEvent` (Story 7.1): Sự kiện → `cancelled`, Đơn, Vé, job `ordering.event-cancelled`, tín hiệu, revalidate trang (AD-28)
> **And** chỉ khác hai điểm: bỏ bước kiểm khóa, và người làm là Quản trị Tingee. Kiểm khóa vẫn giữ nguyên cho lệnh hủy của BTC. Có test: BTC hủy Sự kiện đang khóa vẫn nhận `409`
> **And** audit `event.cancelled` ghi người làm là Quản trị Tingee kèm lý do; `moderation_log` ghi một dòng; Sự kiện vẫn giữ trạng thái khóa
> **And** gọi lại với Sự kiện đã `cancelled` thì trả `409 EVENT_STATUS_CONFLICT`
>
> **Given** Sự kiện do Quản trị Tingee hủy
> **When** job gửi email hủy cho Người mua
> **Then** email nói Tingee đã hủy Sự kiện (không phải BTC) và Vé không còn dùng được. Email hướng dẫn đòi lại tiền: liên hệ BTC qua kênh liên hệ của BTC; nếu BTC không phản hồi thì liên hệ Tingee. Email vẫn idempotent theo `(event, order)` như Story 7.1 (AD-12)
>
> **Given** Sự kiện đã hủy và đang bị khóa
> **When** BTC mở danh sách hoàn tiền
> **Then** danh sách, CSV và "Đã hoàn tay" chạy như Story 7.2, vì khóa không chặn hoàn tiền (7.4-a Quyết định 2). Có test cho `POST` "Đã hoàn tay" khi đang khóa *(retro Epic 7 C3)*
> **And** Quản trị Tingee tải được CSV danh sách hoàn tiền của Sự kiện đó từ chi tiết Sự kiện ở `/admin`, cùng cột với CSV của Story 7.2, ghi audit `platform_admin.read`
>
> **Given** quét hoặc tra tay Vé của Sự kiện này
> **Then** đỏ `EVENT_CANCELLED` như Story 7.1
> **And** mã `VOIDED` (chưa đường nào ghi) được gỡ khỏi contracts và check-in

**E10. Story 7.6: thay toàn bộ** (dòng 2106-2153)

> ### Story 7.6: Quản trị Tingee xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý
>
> *(Viết lại 12/12/2026 theo Sprint Change Proposal 12/12/2026. Từ 01/12/2026 Người mua không có tài khoản đăng nhập, nên bỏ thao tác tự phục vụ trên trang Tài khoản. Tài khoản Thành viên không đi qua story này; Owner xóa theo FR-2.)*
>
> As a Người mua hoặc Owner,
> I want yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý xử lý dữ liệu,
> So that dữ liệu của tôi không còn được dùng, đúng quyền của tôi theo NĐ 13/2023.
>
> **Acceptance Criteria:**
>
> **Given** màn đồng ý (`/dong-y`), trang chính sách dữ liệu và chân email Vé
> **When** người dùng đọc phần quyền của mình
> **Then** thấy cách gửi yêu cầu xóa dữ liệu hoặc rút đồng ý qua kênh liên hệ của Tingee (kênh do Mason chốt cùng pháp chế, action item E7-2), thay cho câu hứa tự làm được "bất kỳ lúc nào" (FR-38)
> **And** quy trình Tingee xác minh người yêu cầu (chủ email hoặc SĐT trên Đơn) ghi ở `docs/`
>
> **Given** Quản trị Tingee nhận một yêu cầu đã xác minh
> **When** mở `/admin` › "Yêu cầu dữ liệu" và tìm theo email hoặc SĐT
> **Then** thấy các bản ghi khớp (`buyer_record`, `owner_account`), mỗi bản ghi có: số Đơn, Vé còn hiệu lực của Sự kiện chưa diễn ra, Đơn `pending`, Đơn `review`, Đơn trong danh sách hoàn tiền chưa `refunded`; mỗi lần tìm ghi audit `platform_admin.read` (AD-26, UX-DR24)
> **And** Tài khoản Thành viên không hiện ở đây
>
> **Given** người đó đang là Owner của một BTC, hoặc còn Đơn `pending`
> **When** Quản trị Tingee chọn xóa
> **Then** từ chối, báo rõ lý do: "Cần chuyển quyền Owner trước (Story 10.5)" hoặc "Chờ Đơn đang thanh toán kết thúc" (AD-24)
>
> **Given** người đó có Đơn `review`, hoặc Đơn thuộc danh sách hoàn tiền chưa `refunded`
> **When** xác nhận xóa
> **Then** vẫn cho xóa, nhưng email và SĐT trên các Đơn đó được giữ lại (không ẩn danh) cho tới khi Đơn `refunded` hoặc mục Cần xử lý đóng, để BTC còn liên hệ hoàn tiền. `Dialog` nói rõ điều này. Job ẩn danh chạy lại khi Đơn đóng (NĐ 13: lưu giữ để thực hiện nghĩa vụ)
>
> **Given** đủ điều kiện, lý do hoặc mã yêu cầu bắt buộc
> **When** gọi `flows.deleteAccount` từ route dưới `/v1/admin` (`@RequirePlatformAdmin`, `Idempotency-Key`)
> **Then** `identity` vô hiệu đăng nhập và xóa mọi phiên (với Owner cũ). Lệnh thay `users.email` và SĐT của bản ghi bằng giá trị ẩn danh duy nhất, gỡ mọi liên kết `accounts` ngay, không chờ job, rồi enqueue `<module>.anonymize_user` cho từng mô-đun có cột cá nhân khai báo trong `packages/contracts` (FR-38, AD-24)
> **And** kết nối Google Sheets người đó cấp chuyển `auth_revoked` (`grantor_removed`) trong cùng transaction (AD-23)
> **And** kết nối `auth_revoked` không giữ refresh token. Mọi lệnh chuyển `auth_revoked` (`invalid_grant`, người cấp thu hồi quyền, `grantor_removed`) xóa trắng `refresh_token` trong cùng UPDATE. Cột cho phép `NULL` khi và chỉ khi `status = 'auth_revoked'` (sửa CHECK của migration 0038), và migration xóa trắng token của các kết nối đang `auth_revoked`. "Kết nối lại" vẫn chạy vì luôn lấy token mới qua OAuth. Không gọi endpoint revoke của Google (AD-23, NFR-8) *(Mason chốt 28/11/2026, retro Epic 6 K5)*
> **And** audit ghi người làm, mã yêu cầu và loại yêu cầu (xóa hay rút đồng ý), không ghi giá trị cá nhân
>
> **Given** job `anonymize_user` chạy
> **When** xong
> **Then** tên, SĐT, email trên Đơn và Vé được thay bằng giá trị ẩn danh. Đơn, `payment_events` và `audit_events` không bị xóa cứng; số tiền, mã Đơn và thời điểm được giữ ở dạng tối thiểu (FR-38, NFR-8)
> **And** giá trị ẩn danh của `orders.buyer_phone` và `orders.buyer_email` là giá trị mà `parseLookupQuery` (`packages/contracts/src/checkin.ts`) từ chối, nên tra tay không bao giờ ra Vé đã ẩn danh. Có test tra tay bằng chính giá trị ẩn danh *(retro Epic 5 S6)*
> **And** người đó không còn trong danh sách Đơn, CSV và Sheets của Sự kiện sắp diễn ra. Vé đã phát vẫn check-in được bằng mã, nhưng không tra tay được (AD-24)
> **And** handler `ordering.anonymize_user` dùng chính `tx` để enqueue `integration.sheet_row_changed` cho mọi Đơn bị ẩn danh, để lần flush kế tiếp ghi giá trị ẩn danh lên Sheet. Kết nối đang `auth_revoked` thì dòng được giữ trong hàng tồn đọng và ghi đè khi BTC kết nối lại (Story 6.5, 6.6, AD-12, AD-23) *(retro Epic 6 K2)*
> **And** cột cá nhân ngoài Đơn được xử lý như sau:
>   - `event_reports.reporter_user_id`, `reporter_ip_hmac`: gỡ; migration cho phép `NULL`, sửa `UPDATE_PROTECTED_COLUMNS`.
>   - `event_reports.description`: ẩn danh.
>   - `payout_accounts.created_by`, `account_name`, `account_last4` của các lần thử thất bại: xóa trắng.
>   - Id Quản trị Tingee trên `moderation_log`, `event_reports.closed_by`, `events.locked_by`, `organizations.locked_by`: giữ nguyên, vì là tài khoản nội bộ và không đi qua luồng này.
>
> **Given** người đó mua Vé lại bằng cùng email sau khi xóa
> **When** tạo Đơn
> **Then** tạo `buyer_record` mới, không nối với dữ liệu cũ. Unique email không trùng, vì email cũ đã được thay
>
> **Given** yêu cầu là "Rút lại đồng ý" (không phải "Xóa dữ liệu")
> **When** xác nhận
> **Then** hệ quả giống xóa ở MVP; thời điểm rút đồng ý được lưu; `Dialog` nói rõ điều này (FR-38, NFR-8)
>
> **And** có test kiểm mỗi cột cá nhân trong danh mục đều có handler ẩn danh; thiếu thì test fail
> **And** thời hạn lưu dữ liệu Người mua (PRD Câu hỏi mở #8) chưa thuộc story này; chờ pháp chế (E7-2)

**E11. Story 7.7: ghi chú đóng (dòng 2154) và dòng 2173**

- Thêm dưới tiêu đề: "*(Đóng 01/12/2026, không làm: TOTP đã gỡ, story hết đối tượng.)*"
- Dòng 2173 thay "trước Closed Beta" bằng "trước Sự kiện thật đầu tiên".

### 4.2 PRD (`prds/prd-tickee-2026-10-27/prd.md`)

**P1. §2, vai Quản trị Tingee (dòng 232):** thêm vào danh sách quyền: "hủy Sự kiện đang bị khóa (FR-35), xử lý yêu cầu xóa dữ liệu hoặc rút đồng ý (FR-38)". Phần Closed Beta để nguyên (D4).

**P2. FR-38 (dòng 193-201)**

OLD:
> Người dùng yêu cầu xóa Tài khoản Tickee hoặc rút lại đồng ý xử lý dữ liệu cá nhân. …
> - Sau khi xóa, người đó không đăng nhập được nữa …
> - Nếu Tài khoản Tickee còn Vé hợp lệ của Sự kiện chưa diễn ra, hệ thống cảnh báo trước khi xóa.

NEW:
> Người mua và Owner yêu cầu xóa dữ liệu cá nhân hoặc rút lại đồng ý xử lý dữ liệu qua kênh liên hệ của Tingee. Quản trị Tingee xác minh người yêu cầu rồi thực hiện. `[ASSUMPTION: PM đề xuất, bổ sung theo NĐ 13/2023; 12/12/2026: Quản trị Tingee làm thay vì Người mua không có tài khoản đăng nhập — chờ pháp chế xác nhận cách này đủ]`
> - Sau khi xóa, Owner cũ không đăng nhập được nữa, và người đó không còn xuất hiện trong dữ liệu Người mua của các Sự kiện sắp diễn ra.
> - Dữ liệu giao dịch mà pháp luật bắt buộc lưu vẫn được giữ, ở dạng tối thiểu. Thời hạn lưu do pháp chế chốt.
> - Quản trị Tingee thấy trước Vé còn hiệu lực của Sự kiện chưa diễn ra trước khi xác nhận.
> - Người đang là Owner của một BTC phải chuyển quyền Owner (FR-2) trước khi xóa được.
> - Tài khoản Thành viên không đi qua yêu cầu này; Owner xóa theo FR-2. *(09/12/2026)*

**P3. §4.9 mô tả (dòng 541)**

- OLD: "Closed Beta chưa có KYC, nên báo cáo vi phạm và khóa là lớp kiểm soát chính chống Sự kiện lừa đảo."
- NEW: "Chưa có KYC, nên báo cáo vi phạm, khóa và hủy Sự kiện bị khóa là lớp kiểm soát chính chống Sự kiện lừa đảo."

**P4. FR-35, hệ quả (dòng 549)**

- OLD: "- Vé đã phát của Sự kiện bị khóa: `[ASSUMPTION: vẫn hợp lệ để check-in trừ khi Quản trị Tingee chọn vô hiệu]`"
- NEW: "- Vé đã phát của Sự kiện bị khóa vẫn hợp lệ. Khi xác định Sự kiện lừa đảo, Quản trị Tingee hủy Sự kiện đang bị khóa: Vé bị hủy, Người mua nhận email kèm hướng dẫn đòi tiền, Đơn vào danh sách hoàn tiền (FR-33). *(Mason chốt 12/12/2026)*"

**P5. NFR-8 (dòng 573):** thêm câu "Xóa dữ liệu và rút đồng ý theo yêu cầu, do Quản trị Tingee thực hiện (FR-38)."

**P6. §8, gạch đầu NĐ 13 (dòng 603)**

- OLD: "Người dùng xóa được Tài khoản Tickee và rút lại đồng ý (FR-38)."
- NEW: "Người mua và Owner yêu cầu xóa dữ liệu hoặc rút đồng ý qua kênh liên hệ của Tingee; Quản trị Tingee thực hiện (FR-38)."

**P7. R-1 (dòng 613)**

OLD:
> **Closed Beta chấp nhận rủi ro có chủ đích:** chỉ BTC được Quản trị Tingee duyệt mới bán được Vé có phí (FR-37), có báo cáo và khóa (FR-35). …

NEW:
> **Chấp nhận rủi ro có chủ đích tới khi có KYC:** từ 01/12/2026 không còn bước duyệt BTC (FR-37 đã gỡ khỏi code), BTC nào liên kết tài khoản nhận tiền cũng bán được Vé có phí. Lớp kiểm soát là báo cáo, khóa và hủy Sự kiện bị khóa (FR-35). Đã cân nhắc và không áp trần số Vé hay số tiền cho BTC chưa KYC. Trước khi mở công khai bắt buộc có KYC (FR-6) và biện pháp chống lừa đảo.

**Lý do:** câu cũ dựa vào FR-37, nhưng FR-37 đã gỡ khỏi code. Gỡ FR-37 khỏi PRD vẫn để cho E7-8 (D4).

**P8. §11.1 (dòng 641, 648)**

- "Xóa Tài khoản Tickee và rút lại đồng ý xử lý dữ liệu." thành "Yêu cầu xóa dữ liệu và rút lại đồng ý, Quản trị Tingee thực hiện."
- "Báo cáo và khóa Sự kiện hoặc BTC." thành "Báo cáo và khóa Sự kiện hoặc BTC; Quản trị Tingee hủy Sự kiện bị khóa."

**P9. §11.4, hàng "Trước Closed Beta" (dòng 692)**

- Cột Phase đổi thành "Trước Sự kiện thật đầu tiên".
- Cột nội dung thêm "*(Epic 9 đóng không làm 06/12/2026; chưa có epic nhận)*".
- Hàng Phase 3 để nguyên (D4).

**P10. §13, câu hỏi #7 (dòng 729):** thêm "**Đã chốt một phần (12/12/2026):** Vé của Sự kiện bị khóa vẫn hợp lệ; Sự kiện lừa đảo thì Quản trị Tingee hủy (FR-35). Ai trực và thời gian phản hồi vẫn mở."

**P11. §14 (dòng 743, 755)**

- FR-3, FR-38: "Có xóa Tài khoản Tickee và rút lại đồng ý." thành "Xóa dữ liệu và rút đồng ý theo yêu cầu, Quản trị Tingee thực hiện."
- FR-35: "Vé của Sự kiện bị khóa vẫn hợp lệ, trừ khi Quản trị Tingee chọn vô hiệu." thành "Vé của Sự kiện bị khóa vẫn hợp lệ; Sự kiện lừa đảo thì Quản trị Tingee hủy."

### 4.3 Architecture (`architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md`)

**A1. AD-24 (dòng 344).** Thêm sau câu đầu về `flows.deleteAccount()`:

> *(12/12/2026)* Người gọi là Quản trị Tingee, qua route dưới `/v1/admin`, sau khi xác minh yêu cầu; không có route tự xóa cho người dùng. Áp cho `buyer_record` và `owner_account`. Lệnh thay email và SĐT của `users` bằng giá trị ẩn danh duy nhất và gỡ `accounts` ngay, không chờ job.

Câu "Trước khi xóa, web cảnh báo nếu còn Vé hợp lệ…" sửa thành "Trước khi xóa, màn Quản trị Tingee hiện Vé hợp lệ của Sự kiện chưa diễn ra."

**A2. AD-25, danh sách flow (dòng 351)**

- OLD: "`lockEvent`/`lockOrganization` và `voidTickets` (AD-28)"
- NEW: "`lockEvent`/`lockOrganization` và `cancelLockedEvent` (AD-28: Quản trị Tingee hủy Sự kiện đang bị khóa)"

**A3. AD-28, câu cuối (dòng 393)**

- OLD: "`flows.voidTickets` (Quản trị Tingee chọn vô hiệu) chuyển Vé `valid` → `cancelled` với `cancel_reason = voided`, ghi audit."
- NEW: "Sự kiện lừa đảo: Quản trị Tingee hủy Sự kiện đang bị khóa bằng `flows.cancelLockedEvent`. Lệnh này dùng chung các bước của `flows.cancelEvent`, chỉ bỏ bước kiểm khóa (chỉ cho người gọi là Quản trị Tingee) và ghi `moderation_log`. Kiểm khóa vẫn giữ cho lệnh hủy của BTC. Không có trạng thái `voided` *(12/12/2026, thay `voidTickets`)*."

**A4. Mốc.** Thay "trước Closed Beta" bằng "trước Sự kiện thật đầu tiên" ở ba chỗ:
- dòng 481 (diễn tập khôi phục);
- dòng 641 (Deferred, nhà cung cấp hạ tầng; "Trước Story 9.1 (Epic 9), trước Closed Beta" đổi thành "Trước Sự kiện thật đầu tiên (Epic 9 đã đóng)");
- dòng 645 (thời hạn lưu dữ liệu).

Dòng 646 "Phản hồi từ Closed Beta" đổi thành "Phản hồi từ các Sự kiện thật đầu tiên".

**A5. Bảng phủ FR (dòng 634):** "Báo cáo vi phạm, khóa, vô hiệu Vé (FR-35)" thành "Báo cáo vi phạm, khóa, hủy Sự kiện bị khóa (FR-35)".

**A6. Câu hỏi mở (dòng 669)**

- OLD: "Vé đã phát của Sự kiện bị khóa (PRD Câu hỏi mở #7): mặc định vẫn hợp lệ, Quản trị Tingee có thể vô hiệu (AD-28)."
- NEW: "~~Vé đã phát của Sự kiện bị khóa~~ — Đã chốt (12/12/2026): vẫn hợp lệ; Sự kiện lừa đảo thì Quản trị Tingee hủy (AD-28)."

### 4.4 UX (`ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md`)

**U1. IA Tài khoản (dòng 63)**

- OLD: "Tài khoản Tickee: Xóa Tài khoản Tickee / rút đồng ý (FR-38)."
- NEW: "Tài khoản Tickee: không có thao tác tự xóa; yêu cầu xóa dữ liệu hoặc rút đồng ý gửi qua kênh liên hệ của Tingee (FR-38, 12/12/2026)."

**U2. IA Quản trị Tingee (dòng 121):** thêm "· Hủy Sự kiện đang bị khóa · Yêu cầu dữ liệu (FR-38)". Phần "Duyệt Closed Beta" để nguyên (D4).

**U3. Trạng thái "Xóa tài khoản khi còn Vé" (dòng 320)**

- OLD: `| Xóa tài khoản khi còn Vé | Tài khoản | \`Dialog\` cảnh báo liệt kê Vé còn hiệu lực trước khi xác nhận (FR-38). |`
- NEW: `| Xóa dữ liệu khi còn Vé | Quản trị Tingee › Yêu cầu dữ liệu | \`Dialog\` liệt kê Vé còn hiệu lực và Đơn còn giữ liên hệ (review, chờ hoàn tiền) trước khi xác nhận; bị chặn khi đang là Owner hoặc còn Đơn pending (FR-38). |`

**U4. Trạng thái "Xác nhận khóa" (dòng 407)**

- Bỏ "tùy chọn vô hiệu Vé đã phát".
- Thêm hàng: `| Hủy Sự kiện bị khóa | Chi tiết Sự kiện (Quản trị Tingee) | \`Dialog\` nêu số Vé sẽ bị hủy và số Người mua nhận email, không hoàn tác, lý do bắt buộc; chỉ có khi Sự kiện hoặc BTC đang bị khóa (FR-35). |`

### 4.5 Action item và artifact khác

**S1. `sprint-status.yaml`, phần story**
- `epic-7`: `done` → `in-progress`.
- `7-5-vô-hiệu-vé-đã-phát: done` → `7-5-quản-trị-tingee-hủy-sự-kiện-bị-khóa: backlog`.
- `7-6-xóa-tài-khoản-tickee-hoặc-rút-đồng-ý: done` → `7-6-quản-trị-tingee-xử-lý-yêu-cầu-xóa-dữ-liệu: backlog`.
- Dòng comment 06/12 sửa thành "06/12/2026: Mason đóng Epic 7; 12/12/2026 mở lại, 7.5 và 7.6 viết lại (sprint-change-proposal-2026-12-12-pham-vi-epic-7-va-moc-moi.md)".
- `epic-7-retrospective` giữ `done`, vì retro đã chạy.

**S2. `sprint-status.yaml`, phần action item:** thay "trước Closed Beta" bằng "trước Sự kiện thật đầu tiên" trong text của 9 mục:
- hai mục cũ của epic 3 (dòng 169, 175);
- E3-4, E3-8, E4-4 (hai chỗ), E4-6, E4-11, E6-1.

Sửa bằng một script nhỏ, kiểm YAML parse được trước và sau khi sửa. Không đổi trạng thái của các mục này.

**S3. Trạng thái E7-1 và E7-5:** khi các sửa đổi trên đã áp dụng, chuyển `done` bằng `sprint_status.py --set-action-status`, ghi chú trỏ về đề xuất này.

**S4. `deferred-work.md`:** thêm một dòng xử lý dưới từng mục.

| Mục | Đích cũ | Xử lý |
|---|---|---|
| `:159-162` `organization_invitations` giữ email | 7.6 | Đã xử lý: bảng đã drop (`0059_drop_legacy_access.sql`) |
| `:203-205` `payout_accounts` FK và PII | 7.6 | Story nhận: 7.6 mới (AC cột cá nhân ngoài Đơn) |
| `:481-487` Vé `voided` trên Đơn `paid` | 7.5 | Hết đối tượng: bỏ `voided` (D1), "Vé của tôi" đã gỡ |
| `:681-685` C6 doanh thu bỏ Vé `voided` | 7.5 | Hết đối tượng: bỏ `voided`; hủy đi qua đường của 7.1 đã phát tín hiệu |
| `:1326-1329` `event_checkins_changed` khi vô hiệu | 7.5 | Hết đối tượng: lệnh hủy đã phát (`flows/event-cancel.flow.ts:67`); 7.5 mới dùng chung |
| `:1402-1406` dòng Sheets của người đã xóa | 7.6 | Story nhận: 7.6 mới (giữ AC Sheets) |
| `:1485-1488` `event_reports` người báo cáo | 7.6 | Story nhận: 7.6 mới |
| `:1497-1500` `moderation_log`, `closed_by`, `locked_by` | 7.6 | Story nhận: 7.6 mới, giữ id Quản trị Tingee |
| `:1550-1553` thẻ lịch sử "Vé của tôi" | 7.5 | Hết đối tượng: "Vé của tôi" đã gỡ (01/12) |
| `:1579-1581` cách báo Người mua khi Vé bị vô hiệu | 7.5 | Story nhận: 7.5 mới (email "Tingee đã hủy" kèm hướng dẫn đòi tiền) |

Mục `:1565` (mốc "trước Closed Beta" của mục hoãn và action item) ghi xử lý: "mốc mới 'trước Sự kiện thật đầu tiên' (đề xuất này) thay mọi mốc 'trước Closed Beta' trong file này". Không sửa từng mục cũ, vì đó là nhật ký bằng chứng. Mục `:1558` (đồng bộ tài liệu kế hoạch với thay đổi 01/12) vẫn mở cho E7-8 và E11-4.

**S5. `epic-7-context.md`:** thêm ghi chú đầu file: "12/12/2026: 7.5 và 7.6 viết lại, mốc đổi thành 'trước Sự kiện thật đầu tiên' (sprint-change-proposal-2026-12-12-pham-vi-epic-7-va-moc-moi.md). Phần nói về `voidTickets`, trang Tài khoản và Closed Beta bên dưới là bối cảnh cũ."

## 5. Bàn giao

**Phạm vi: Moderate.**
- Sắp lại backlog: mở lại Epic 7 với 2 story.
- Sửa có giới hạn PRD, spine và UX.
- Không đổi kiến trúc nền: dùng lại `cancelEvent` và AD-24.

| Ai | Việc |
|---|---|
| Developer agent (correct-course, ngay) | Áp dụng §4 sau khi Mason duyệt; chuyển E7-1, E7-5 sang `done`; commit trên nhánh |
| Mason cùng pháp chế (E7-2) | Chốt kênh liên hệ nhận yêu cầu dữ liệu và xác nhận cách Quản trị Tingee làm thay là đủ theo NĐ 13. Đây là điều kiện trước khi build 7.6 |
| Developer agent (`bmad-build`) | Build 7.5 trước, rồi 7.6 sau khi có kênh liên hệ |
| Mason | Quyết ai nhận việc hạ tầng trước Sự kiện thật đầu tiên mà Epic 9 bỏ lại (production, diễn tập khôi phục, kiểm thử tải NFR-3). Ngoài phạm vi đề xuất này |

**Tiêu chí hoàn thành:**
- `grep -i "closed beta"` trong `epics.md` không còn ở tiêu đề epic hay dòng thứ tự. Phần FR-37 và Story 2.5 vẫn còn, theo D4.
- Không còn `voidTickets` hay "vô hiệu Vé" trong `epics.md`, PRD, spine và EXPERIENCE.md, trừ ghi chú lịch sử.
- `sprint-status.yaml` parse được: `epic-7: in-progress`, hai story `backlog`, E7-1 và E7-5 `done`.
- 10 mục hoãn có dòng xử lý.
