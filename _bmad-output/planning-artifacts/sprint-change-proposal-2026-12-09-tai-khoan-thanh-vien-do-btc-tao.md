---
title: 'Sprint Change Proposal: BTC tự tạo tài khoản Thành viên, bỏ lời mời qua email và link soát vé chung'
date: '2026-12-09'
author: 'Mason (duyệt) · Developer agent (soạn)'
status: 'approved'
approved: '2026-12-09'
scope: 'major'
trigger_story: 'không có (yêu cầu mới từ phía sản phẩm, sau Epic 10)'
---

# Sprint Change Proposal: BTC tự tạo tài khoản Thành viên

## 1. Tóm tắt vấn đề

**Thay đổi (Mason, 09/12/2026):** Epic 10 cho Owner mời người vào từng Sự kiện qua email, và phát link soát vé chung để CTV tự tạo Tài khoản Tickee. Mason muốn thay cả hai bằng một cách duy nhất: **Owner tự tạo tài khoản cho người làm cùng, rồi đưa tên đăng nhập và mật khẩu cho họ**. Mục tiêu là BTC nắm toàn bộ danh sách người làm, và dọn quyền dễ khi Sự kiện kết thúc hoặc bị hủy. Dự án chưa lên production, nên Mason chấp nhận thay ngay.

**Phân loại:** yêu cầu mới từ phía sản phẩm. Thay đổi này đảo ngược hai quyết định ở đề xuất 06/12/2026: Q4 ("CTV tự tạo Tài khoản Tickee khi nhận lời mời") và Q5 ("mời qua email gắn đúng địa chỉ").

**Bằng chứng từ mã hiện tại (đọc 09/12/2026):**

- Hai đường vào Sự kiện cho người không phải Owner:
  - lời mời qua email: bảng `event_invitations` (migration 0057), job `event-access.send-invitation`, trang `/loi-moi-su-kien`;
  - link soát vé chung: bảng `checker_invites` (migration 0033), trang `/loi-moi-ctv`.
  Cả hai đều tạo tài khoản qua `POST /v1/identity/register-invited` (`apps/api/src/flows/registration.flow.ts:114`).
- `users` không có tên đăng nhập. Đăng nhập là `POST /v1/identity/sign-in` với `identifier` là email (có `@`) hoặc SĐT (`packages/contracts/src/identity.ts:66`). Tài khoản không có email mang địa chỉ nội bộ, và `realEmailOf()` trả `null` cho địa chỉ đó (`identity/internal-email.ts`).
- Quyền tự hết theo thời gian chỉ áp cho `checkin.*`, kiểm ở `PermissionGuard.eventRoute` (`apps/api/src/platform/access/permission.guard.ts:155-161`).
- Phạm vi chạm: khoảng 34 file test (19 api, 8 Playwright mock, 3 fullstack, 4 unit web), cùng các trang `loi-moi-su-kien`, `loi-moi-ctv`, `members-tab.tsx`, `checkin-tab.tsx`, `checker-list.tsx` và `thanh-vien/`.

**Tài liệu gốc đã cũ:** PRD FR-1, AD-19 và EXPERIENCE.md vẫn mô tả đăng nhập bằng Google hoặc OTP email, và người mua có tài khoản. Mã đã đổi sang đăng nhập bằng SĐT hoặc email cộng mật khẩu, và người mua không có tài khoản (`spec-dang-ky-dang-nhap-mat-khau.md`, PR #134). Đề xuất này sửa FR-1 và AD-19 luôn, vì tên đăng nhập nằm đúng chỗ đó.

**Quyết định Mason đã chốt (09/12/2026):**

| # | Quyết định |
|---|---|
| D1 | Tài khoản do Owner tạo dùng cho **mọi bộ quyền** cấp Sự kiện. Bỏ hẳn lời mời qua email cho Thành viên Sự kiện. |
| D2 | Tài khoản này đăng nhập bằng **tên đăng nhập** do Owner đặt, có tiền tố theo BTC, cộng mật khẩu. Không dùng SĐT. |
| D3 | Tài khoản **thuộc BTC**. Owner gán tài khoản vào từng Sự kiện với tập quyền riêng, và dùng lại được cho Sự kiện sau. |
| D4 | Khi Sự kiện kết thúc hoặc bị hủy, tài khoản **tự mất quyền ở Sự kiện đó**. Tài khoản vẫn còn trong BTC; Owner khóa hoặc xóa bằng tay. |
| D5 | **Owner đặt và giữ mật khẩu.** Người dùng tài khoản không tự đổi được; Owner đặt lại khi cần. |
| D6 | **Bỏ link soát vé chung.** |
| D7 | Soát vé hết **ngay** lúc Sự kiện kết thúc hoặc bị hủy (như AD-14). Các quyền khác hết sau một **ân hạn N ngày** (đề xuất N = 30) để kịp xem Đơn và xử lý hoàn tiền. |

## 2. Phân tích tác động (kết quả checklist)

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| 1.1 Story kích hoạt | [N/A] | Yêu cầu sản phẩm, không gắn story |
| 1.2 Loại vấn đề | [x] | Yêu cầu mới từ phía sản phẩm; đảo Q4 và Q5 của đề xuất 06/12 |
| 1.3 Bằng chứng | [x] | §1: hai đường mời, `register-invited`, mô hình định danh, chỗ kiểm hết quyền |
| 2.1 Epic hiện tại | [!] | Epic 10 đã `done`. Nền quyền theo Sự kiện (10.1), Dashboard cho người được giao (10.4), thông báo theo quyền và chuyển quyền Owner (10.5) giữ nguyên. Phần lời mời của 10.2, 10.3, 10.5-b bị thay |
| 2.2 Thay đổi cấp epic | [!] | Thêm Epic 11 "Tài khoản Thành viên do BTC tạo" |
| 2.3 Epic tương lai | [x] | Không còn epic nào sau Epic 10 trong `epics.md` |
| 2.4 Epic lỗi thời / mới | [!] | Không epic nào lỗi thời. Story 10.2, 10.3 và phần lời mời của 10.5 bị thay một phần. Một số action item của Epic 10 hết đối tượng (§4.5) |
| 2.5 Thứ tự | [!] | Epic 11 làm trước khi lên production thật. Tạm dừng A3 (phần R8, R9), A6 (phần lời mời) và E10-3 |
| 3.1 PRD | [!] | Glossary, UJ-3, FR-1, FR-2, FR-4, FR-26, FR-38, §8, §11.3 |
| 3.2 Architecture | [!] | AD-10 (mô tả `event-access`), AD-14, AD-19, AD-24, AD-25, AD-26, AD-30, AD-31 |
| 3.3 UX | [!] | EXPERIENCE.md: màn đăng nhập, bảng IA (Thành viên cấp BTC và cấp Sự kiện), mục CTV, `checkin-progress`, `event-members`, các trạng thái lời mời, Flow của Lan, menu Tài khoản |
| 3.4 Artifact khác | [!] | 34 file test; migration mới sau `0059`; runbook deploy (A4); `deferred-work.md` |
| 4.1 Sửa trực tiếp | Viable | Thêm một epic 4 story. Effort trung bình–cao, rủi ro trung bình |
| 4.2 Rollback | Not viable | Nền quyền theo Sự kiện của Epic 10 vẫn dùng nguyên. Chỉ thay đường vào và loại tài khoản, không revert commit |
| 4.3 Xem lại MVP | Viable | Phạm vi MVP không giảm. Lên production lùi thêm một epic |
| 4.4 Chọn hướng | [x] | Option 1: thêm Epic 11 |

### Phát hiện phụ (ngoài phạm vi đề xuất, cần Mason xử lý riêng)

`sprint-status.yaml` ghi Story 7.6 (xóa Tài khoản Tickee) là `done`, nhưng trong mã **không có `deleteAccount`**. `integration/sheet-revocation.ts:23` vẫn ghi hàm thu hồi Sheets "để dành cho 7.6". Epic 11 cần một đường xóa tài khoản Thành viên, và sẽ dựng phần dùng chung đủ cho nhu cầu đó. Còn FR-38 cho Owner vẫn chưa có, nên cần quyết riêng: mở lại 7.6, hay ghi rõ là hoãn.

## 3. Hướng đi đề xuất

**Chọn: sửa trực tiếp (Option 1).** Thêm Epic 11, làm trước khi lên production.

**Lý do:**

- Chưa có dữ liệu thật, nên bỏ hai bảng lời mời và dọn dòng `event_members` của tài khoản thật không cần chuyển đổi dữ liệu.
- Nền của Epic 10 vẫn dùng nguyên: `event_members` (tập quyền theo từng Sự kiện), `EventAccessResolver`, `PermissionGuard` hai nhánh, `eventScope`, danh mục thông báo theo quyền, dashboard lọc theo Sự kiện được giao. Epic 11 chỉ thay *ai* có thể có dòng `event_members` và *bằng cách nào*.
- Một cơ chế thay hai (D1, D6): bỏ được job gửi email lời mời, hai trang lời mời, `register-invited`, luật hợp hai tập quyền và luật "đã `revoked` thì lời mời không kích hoạt lại".

**Mô hình mới:**

- **Owner** (giữ nguyên): Tài khoản Tickee thật, đăng ký bằng SĐT hoặc email. Có mọi quyền ở mọi Sự kiện của BTC.
- **Tài khoản Thành viên** (mới): do Owner tạo, thuộc đúng một BTC, đăng nhập bằng tên đăng nhập và mật khẩu do Owner đặt. Không có SĐT, email, BTC riêng hay merchant con. Không tự đổi mật khẩu, không bật 2FA, không là Owner được, không nhận chuyển quyền Owner được.
- **Thành viên Sự kiện:** một dòng `event_members` cho mỗi cặp (Sự kiện, Tài khoản Thành viên), kèm tập quyền như Epic 10. Chỉ Tài khoản Thành viên của chính BTC sở hữu Sự kiện mới có dòng `event_members`.
- **CTV:** Tài khoản Thành viên được gán vào Sự kiện với bộ quyền Soát vé.

**Hết quyền theo thời gian (D4, D7)**, tính tại request như AD-14, không cần job:

| Quyền | Hết hiệu lực |
|---|---|
| `checkin.scan`, `checkin.lookup` | Ngay từ mốc Sự kiện kết thúc (`effective_end_at`) hoặc lúc bị hủy |
| Các quyền cấp Sự kiện khác | Mốc kết thúc, hoặc lúc hủy, cộng `MEMBER_GRACE_DAYS` (đề xuất 30 ngày) |

Dòng `event_members` không đổi trạng thái khi hết hạn. Khôi phục không làm quyền sống lại sau khi đã hết hạn. Muốn cho làm tiếp sau ân hạn thì không có cách nào ngoài Owner tự làm (giữ đơn giản ở MVP).

**Các điểm còn mở, đề xuất mặc định (PM và Architect chốt khi cập nhật tài liệu):**

| # | Điểm mở | Đề xuất mặc định |
|---|---|---|
| M1 | Ai được tạo, xóa, đặt lại mật khẩu Tài khoản Thành viên | Chỉ Owner (quyền cấp BTC `members.manage`) |
| M2 | Quyền "Quản lý CTV" còn nghĩa gì | Gán Tài khoản Thành viên có sẵn của BTC vào Sự kiện với bộ Soát vé; thu hồi và khôi phục dòng chỉ có bộ Soát vé. Không tạo tài khoản, không đặt lại mật khẩu |
| M3 | Định dạng tên đăng nhập | `<tiền tố BTC>.<tên>`, chữ thường a–z, số, `-`, `_`; tiền tố 3–16 ký tự, Owner đặt một lần ở lần tạo tài khoản đầu tiên rồi không đổi; phần tên 2–32 ký tự. Duy nhất toàn hệ thống. Luôn có `.` nên không lẫn với email (có `@`) hay SĐT (10 chữ số) |
| M4 | Thông báo và email cho Thành viên | Tài khoản Thành viên không có email, nên chỉ nhận banner và thông báo trên dashboard theo quyền. Email về Sự kiện chỉ gửi Owner |
| M5 | Đồng ý xử lý dữ liệu cá nhân (NĐ 13/2023) | Tài khoản Thành viên chỉ lưu tên hiển thị. Owner xác nhận lúc tạo rằng mình chịu trách nhiệm thông báo cho người dùng tài khoản. Hỏi pháp chế có đủ không |
| M6 | Xóa Tài khoản Thành viên | Owner bấm "Xóa": vô hiệu đăng nhập, xóa mọi phiên, thu hồi mọi dòng `event_members` qua `flows.revokeEventMember` (gồm chuyển `auth_revoked` cho kết nối Google Sheets người đó cấp). Tên hiển thị giữ lại trong lịch sử check-in và audit ("quét bởi …"). Người dùng tài khoản không tự xóa và không tự "Rời Sự kiện" được |
| M7 | Khóa tài khoản | Owner "Khóa" / "Mở khóa": khóa thì xóa mọi phiên và đăng nhập trả lỗi chung; dòng `event_members` giữ nguyên |
| M8 | Đặt lại mật khẩu | Owner đặt mật khẩu mới (theo schema `Password` hiện có): xóa mọi phiên của tài khoản đó |
| M9 | Chuyển quyền Owner | Giữ qua email như Story 10.5-a. Người nhận phải là Tài khoản Tickee thật có email. Tài khoản Thành viên không nhận được |
| M10 | Owner của BTC A làm việc ở Sự kiện của BTC B | Không còn dùng tài khoản thật của mình. BTC B tạo cho họ một Tài khoản Thành viên riêng |
| M11 | Dữ liệu cũ ở dev/staging | Migration xóa `event_invitations`, `checker_invites` và mọi dòng `event_members` của tài khoản không phải Tài khoản Thành viên. Mason xác nhận staging không có dữ liệu cần giữ |
| M12 | Giới hạn | Tối đa 200 Tài khoản Thành viên mỗi BTC; giới hạn tần suất tạo theo Owner. Đăng nhập dùng chung bộ giới hạn hiện có (`sign_in_attempts`, `sign_in_locks`) |

**Effort:** trung bình–cao, một epic 4 story.
- Phía api chạm `identity` (tên đăng nhập, loại tài khoản, khóa, đặt lại mật khẩu), `event-access`, `flows`, `platform/access` (ân hạn) và `packages/contracts`.
- Phía web chạm trang đăng nhập, trang Thành viên cấp BTC, tab Thành viên và tab Check-in, và xóa các trang lời mời.
- Viết lại hoặc xóa khoảng 34 file test.

**Rủi ro:**

- **Trung bình, bảo mật.** Tài khoản Thành viên phải không đi được vào bất kỳ đường nào của Owner: đăng ký, tạo BTC, chuyển quyền, tài khoản nhận tiền, Token. Cách giảm: kiểm loại tài khoản ở một chỗ trong guard, và mở rộng bộ test cách ly thêm lượt "Tài khoản Thành viên của BTC A gọi mọi route cấp BTC và mọi route của BTC B".
- **Trung bình, trách nhiệm.** D5 cho Owner biết mật khẩu, nên nhật ký chỉ chứng minh được "tài khoản X đã làm", không chứng minh được người nào làm. Mason đã chấp nhận. Ghi vào PRD §9 Rủi ro.
- **Thấp, dữ liệu.** Chưa có dữ liệu thật (M11).
- **Trung bình, lịch.** Lên production lùi thêm một epic.

## 4. Đề xuất thay đổi chi tiết

### 4.1 PRD (`prds/prd-tickee-2026-10-27/prd.md`)

**Glossary, dòng 96–100**

OLD:
> - **Tài khoản Tickee** — Danh tính đăng nhập của một người. Một tài khoản có thể là Người mua, Owner của một hay nhiều BTC, và Thành viên Sự kiện của một hay nhiều Sự kiện. `[ASSUMPTION: …]`
> - **Thành viên Sự kiện** — Tài khoản Tickee được mời vào đúng một Sự kiện, kèm một tập quyền do Owner chọn (FR-4). …
> - **CTV (Cộng tác viên soát vé)** — Thành viên Sự kiện chỉ có quyền Soát vé. Quyền Soát vé của người không phải Owner tự hết khi Sự kiện kết thúc.

NEW:
> - **Tài khoản Tickee** — Danh tính đăng nhập của Owner, đăng ký bằng SĐT (email không bắt buộc) và mật khẩu. Người mua không có Tài khoản Tickee.
> - **Tài khoản Thành viên** — Tài khoản do Owner tạo cho người làm cùng, thuộc đúng một BTC. Đăng nhập bằng tên đăng nhập và mật khẩu do Owner đặt. Không có SĐT, email hay BTC riêng. *(09/12/2026: thay lời mời qua email và link soát vé chung.)*
> - **Thành viên Sự kiện** — Tài khoản Thành viên được Owner gán vào một Sự kiện của BTC, kèm một tập quyền (FR-4). Một tài khoản gán vào hai Sự kiện có hai tập quyền độc lập. Thành viên Sự kiện không thấy Sự kiện khác của BTC.
> - **CTV (Cộng tác viên soát vé)** — Thành viên Sự kiện chỉ có quyền Soát vé.

Lý do: D1, D2, D3. Đồng bộ với thay đổi 03/12/2026 (người mua không có tài khoản).

**UJ-3, dòng 82 và 89**

OLD:
> - **Điểm vào:** BTC gửi link mời soát vé cho Lan qua email hoặc bất kỳ kênh nào. Lan đăng nhập Tài khoản Tickee để nhận lời mời.
> - **Kết thúc:** Sự kiện kết thúc thì quyền soát vé của Lan tự hết. BTC cũng có thể thu hồi quyền này bất kỳ lúc nào.

NEW:
> - **Điểm vào:** Anh Tuấn tạo cho Lan tài khoản `clbabc.lan` trên dashboard, gán vào Sự kiện với bộ quyền Soát vé, rồi gửi tên đăng nhập và mật khẩu cho Lan. Lan đăng nhập là vào thẳng Màn quét.
> - **Kết thúc:** Sự kiện kết thúc thì quyền soát vé của Lan tự hết. Tài khoản vẫn còn để anh Tuấn gán vào giải sau, hoặc khóa hay xóa. Anh Tuấn thu hồi quyền được bất kỳ lúc nào.

**FR-1: Đăng ký và đăng nhập**

OLD: (toàn bộ FR-1 hiện tại, dòng 146–159: Google hoặc OTP email, "Không có luồng đăng nhập bằng mật khẩu hay bằng SĐT ở MVP", 2FA cho mọi tài khoản, xác nhận lại bằng TOTP hoặc OTP email, "cùng một email luôn ra cùng một Tài khoản Tickee").

NEW:
> BTC đăng ký Tài khoản Tickee bằng một form duy nhất: tên ban tổ chức, SĐT, email (không bắt buộc), địa chỉ (không bắt buộc), mật khẩu. Đăng ký xong thì tài khoản, BTC và merchant con cùng được tạo. Tài khoản Tickee đăng nhập bằng SĐT hoặc email cộng mật khẩu. Tài khoản Thành viên đăng nhập bằng tên đăng nhập cộng mật khẩu, trên cùng một ô đăng nhập.
>
> **Hệ quả:**
> - Ô đăng nhập nhận SĐT, email hoặc tên đăng nhập. Hệ thống phân biệt theo dạng nhập vào, và không cho biết một SĐT, email hay tên đăng nhập có tồn tại hay không.
> - Sai mật khẩu nhiều lần thì tạm khóa đăng nhập theo cùng một luật cho mọi loại tài khoản.
> - Tài khoản Tickee có email tự đặt lại mật khẩu qua email. Tài khoản Thành viên chỉ được Owner đặt lại mật khẩu (FR-2).
> - Thao tác nhạy cảm (đổi tài khoản nhận tiền, chuyển quyền Owner, …) xác nhận lại bằng mật khẩu.
> - Người mua không đăng ký, không đăng nhập.

Lý do: đồng bộ tài liệu với PR #134 (03/12/2026) và thêm tên đăng nhập (D2). PM soát lại phần 2FA với mã hiện có trước khi chốt câu chữ.

**FR-2: Tạo BTC và quản lý Thành viên Sự kiện**

OLD:
> Một Tài khoản Tickee có thể tạo BTC và trở thành Owner. Owner mời người khác vào từng Sự kiện bằng email, chọn tập quyền cho họ (FR-4), sửa quyền và thu hồi bất kỳ lúc nào. …
> - Lời mời qua email chỉ nhận được bằng Tài khoản Tickee có đúng email đó. …
> - Chỉ Owner được mời, sửa quyền hoặc thu hồi Thành viên Sự kiện có quyền ngoài Soát vé. Người chỉ Soát vé được mời và thu hồi theo FR-26.
> - Thu hồi và sửa quyền có hiệu lực ngay … Người đã bị thu hồi không tự vào lại được bằng bất kỳ lời mời nào; …
> - Thành viên Sự kiện tự rời Sự kiện được.
> - Một Tài khoản Tickee có thể là Owner của nhiều BTC và là Thành viên của nhiều Sự kiện thuộc nhiều BTC, …

NEW:
> Một Tài khoản Tickee đăng ký là Owner của một BTC. Owner tạo Tài khoản Thành viên cho người làm cùng, gán họ vào từng Sự kiện với tập quyền tự chọn (FR-4), sửa quyền và thu hồi bất kỳ lúc nào. *(09/12/2026: thay lời mời qua email.)*
>
> **Hệ quả:**
> - Owner đặt tên đăng nhập và mật khẩu khi tạo tài khoản, rồi tự gửi cho người dùng. Người dùng tài khoản không tự đổi mật khẩu; Owner đặt lại khi cần, và mọi phiên đang mở của tài khoản đó bị đăng xuất.
> - Owner khóa, mở khóa hoặc xóa Tài khoản Thành viên. Khóa hay xóa có hiệu lực ngay, mọi phiên bị đăng xuất. Lịch sử check-in và nhật ký vẫn giữ tên tài khoản.
> - Chỉ Owner tạo, khóa, xóa, đặt lại mật khẩu, và gán tài khoản vào Sự kiện với quyền ngoài Soát vé. Gán và thu hồi người chỉ có quyền Soát vé theo FR-26.
> - Thu hồi và sửa quyền có hiệu lực ngay ở thao tác kế tiếp của người đó.
> - Một Tài khoản Thành viên được gán vào nhiều Sự kiện của cùng BTC, mỗi Sự kiện một tập quyền. Tài khoản Thành viên không dùng được ở BTC khác, không là Owner được, và không nhận chuyển quyền Owner được.
> - Owner chuyển quyền Owner bằng cách nhập email người nhận; quyền chỉ chuyển sau khi người đó nhận bằng Tài khoản Tickee có đúng email. Owner cũ không tự nhận quyền gì ở BTC sau khi chuyển.
> - Mọi thay đổi về tài khoản và phân quyền đều được ghi nhật ký (NFR-11).

**FR-4: Ma trận phân quyền**

Dòng thứ tư của bảng quyền cấp BTC:

OLD:
> | Mời, sửa quyền, thu hồi Thành viên Sự kiện | Có | Chỉ với người Soát vé, khi có quyền Quản lý CTV | Không |

NEW:
> | Tạo, khóa, xóa, đặt lại mật khẩu Tài khoản Thành viên | Có | Không | Không |
> | Gán vào Sự kiện, sửa quyền, thu hồi Thành viên Sự kiện | Có | Chỉ với người Soát vé, khi có quyền Quản lý CTV | Không |

Dòng "Quản lý CTV" của bảng quyền cấp Sự kiện:

OLD:
> | Quản lý CTV | Tạo link soát vé; thu hồi và khôi phục người chỉ có quyền Soát vé |

NEW:
> | Quản lý CTV | Gán Tài khoản Thành viên có sẵn của BTC vào Sự kiện với quyền Soát vé; thu hồi và khôi phục người chỉ có quyền Soát vé |

Câu "Có ba bộ quyền để chọn khi mời" thành "khi gán".

Hệ quả thứ ba:

OLD:
> - Quyền Soát vé của người không phải Owner tự hết ở mốc Sự kiện kết thúc (§3) hoặc khi Sự kiện bị hủy. Các quyền khác không tự hết, vì sau Sự kiện vẫn cần xem Đơn và xử lý hoàn tiền; Owner thu hồi khi không cần nữa.

NEW:
> - Quyền Soát vé của Thành viên Sự kiện tự hết ở mốc Sự kiện kết thúc (§3) hoặc khi Sự kiện bị hủy. Các quyền khác tự hết 30 ngày sau mốc đó, để kịp xem Đơn và xử lý hoàn tiền. Owner thu hồi sớm hơn được bất kỳ lúc nào.

Hệ quả thứ tư (email và cảnh báo): thêm "Thành viên Sự kiện chỉ nhận cảnh báo trên dashboard, vì Tài khoản Thành viên không có email."

**FR-26: Mời và thu hồi CTV → Gán và thu hồi CTV**

OLD: (toàn bộ FR-26, dòng 448–455: link soát vé chung, đăng nhập Tài khoản Tickee để nhận, một link dùng chung cho nhiều CTV, người đã là thành viên mở link thì quyền không đổi).

NEW:
> #### FR-26: Gán và thu hồi CTV
> Owner, hoặc Thành viên Sự kiện có quyền Quản lý CTV, gán Tài khoản Thành viên của BTC vào Sự kiện với quyền Soát vé. Chỉ Owner tạo được tài khoản mới (FR-2).
>
> **Hệ quả:**
> - CTV đăng nhập là vào thẳng màn hình check-in của Sự kiện đó, không thấy gì khác.
> - Quyền CTV tự hết ở mốc Sự kiện kết thúc (§3) hoặc khi Sự kiện bị hủy. Owner, hoặc người có quyền Quản lý CTV, thu hồi được bất kỳ lúc nào, và thu hồi có hiệu lực ngay ở lượt quét tiếp theo.
> - Người có quyền Quản lý CTV không sửa được quyền của Thành viên có quyền khác Soát vé.

**FR-38: Xóa Tài khoản Tickee và rút lại đồng ý** — thêm hệ quả:
> - Tài khoản Thành viên không tự xóa. Owner xóa theo FR-2. Khi BTC bị đóng, mọi Tài khoản Thành viên của BTC bị xóa theo.

Câu "Mọi tư cách Thành viên Sự kiện của người đó bị thu hồi khi xóa" bỏ, vì Tài khoản Tickee không còn là Thành viên Sự kiện.

**§8 Pháp lý** — thêm:
> - Tài khoản Thành viên chỉ lưu tên hiển thị do Owner đặt. Owner xác nhận khi tạo rằng mình đã thông báo cho người dùng tài khoản. `[ASSUMPTION: chờ pháp chế xác nhận]`

**§9 Rủi ro** — thêm:
> | Owner biết mật khẩu Tài khoản Thành viên, nên nhật ký chỉ chứng minh tài khoản nào thao tác, không chứng minh người nào | Mason chấp nhận (09/12/2026). Owner đặt lại mật khẩu khi đổi người dùng tài khoản |

**§11.3 Thay đổi so với BRD** — sửa dòng "CTV vào bằng link hoặc mã, không cần tài khoản":

OLD:
> | CTV vào bằng link hoặc mã, không cần tài khoản | CTV phải có Tài khoản Tickee. Quyền tự hết khi Sự kiện kết thúc | Có danh tính để hiện "người quét lần trước" |

NEW:
> | CTV vào bằng link hoặc mã, không cần tài khoản | CTV dùng Tài khoản Thành viên do BTC tạo, đăng nhập bằng tên đăng nhập. Quyền tự hết khi Sự kiện kết thúc | Có danh tính theo tài khoản để hiện "người quét lần trước"; BTC nắm và dọn danh sách người làm (Sprint Change Proposal 09/12/2026) |

### 4.2 Architecture (`architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md`)

**AD-19 — Danh tính và session** (Architect viết lại câu chữ)

OLD (rút gọn):
> Better Auth … Google và `emailOTP` (hiệu lực 5 phút, …); cùng email = một Tài khoản Tickee. …

NEW (nội dung cần có):
> - Better Auth chỉ bật `emailAndPassword`; mọi route `/v1/auth/*` bị chặn, đăng nhập và đăng ký đi qua `/v1/identity/*` (đồng bộ PR #134).
> - `users.kind`: `owner_account` | `member_account` | `buyer_record`. `member_account` có `organization_id NOT NULL`, `username` (unique, dạng ở M3), `disabled_at`, `deleted_at`; không có `phone`, email là địa chỉ nội bộ.
> - `POST /v1/identity/sign-in` phân `identifier` theo dạng: có `@` → email; 10 chữ số → SĐT; có `.` và khớp mẫu tên đăng nhập → `username`. Cả ba dùng chung giới hạn `sign_in_attempts` / `sign_in_locks` và cùng một lỗi chung.
> - Tài khoản `member_account` bị khóa hoặc xóa: đăng nhập trả lỗi chung; khóa, xóa và đặt lại mật khẩu xóa mọi phiên trong cùng transaction.

**AD-26 — Kiểm soát truy cập** — thêm:
> - Một guard của `identity`, chạy sau `SessionGuard`, chặn `member_account` khỏi mọi route ngoài danh sách cho phép trong `packages/contracts`: route có `:eventId` của chính BTC, các route danh sách cấp BTC lọc theo Sự kiện được giao, `GET /v1/me/memberships`, đăng xuất. Bị chặn → `403 FORBIDDEN_ROLE`.
> - `member_account` không có dòng `members`, không nhận `ownership_transfers` (`OWNERSHIP_TRANSFER_EMAIL_MISMATCH` đã chặn vì không có email thật; thêm kiểm loại tài khoản cho rõ). 2FA và xác nhận lại không áp cho `member_account`, vì loại tài khoản này không làm được thao tác nhạy cảm nào.
> - Quyền theo thời gian:
>   - OLD: "với người không phải Owner, `checkin.scan` và `checkin.lookup` hết từ mốc Sự kiện kết thúc … Quyền cấp Sự kiện khác không tự hết."
>   - NEW: "với người không phải Owner, `checkin.*` hết từ mốc kết thúc hoặc khi hủy (như cũ); quyền cấp Sự kiện khác hết từ mốc đó cộng `MEMBER_GRACE_DAYS` (contracts, 30) → `403 EVENT_ACCESS_EXPIRED`. `EventAccessResolver` trả thêm `accessEndsAt`; kiểm ở `PermissionGuard.eventRoute` cạnh luật `checkin.*`. Route danh sách cấp BTC bỏ các Sự kiện đã quá ân hạn khỏi `eventPermissions`."
> - `GET /v1/me/memberships` của `member_account` trả `{ organizations: [], events: [Sự kiện còn quyền, kèm tập quyền] }`.

**AD-30 — Thành viên Sự kiện và lời mời → Tài khoản Thành viên và Thành viên Sự kiện** (viết lại)

NEW (nội dung cần có):
> - `event_members` giữ nguyên cột và luật, trừ: `user_id` phải là `member_account` của đúng `organization_id` (kiểm trong service và có test; không dùng FK chéo mô-đun); `invited_via` thay bằng `assigned_by`; không còn `email` | `link`.
> - Bỏ `event_invitations` và `checker_invites`. Bỏ luật "nhận lời mời khi đã có dòng `active` thì hợp hai tập quyền" và "dòng `revoked` thì mọi loại lời mời trả `EVENT_ACCESS_REVOKED`". Gán lại một tài khoản có dòng `revoked` = khôi phục với tập quyền mới.
> - Tạo, khóa, xóa và đặt lại mật khẩu Tài khoản Thành viên: `flows.createMemberAccount`, `flows.disableMemberAccount`, `flows.deleteMemberAccount`, `flows.resetMemberPassword`. Xóa thu hồi mọi dòng `event_members` qua `flows.revokeEventMember` (gồm phần Google Sheets, AD-23) trong cùng transaction.
> - Bỏ "tự rời Sự kiện".
> - Audit: `member_account.created|disabled|enabled|deleted|password_reset`, `event_member.assigned|permissions_changed|revoked|restored`.
> - Migration: bảng và cột mới trước; xóa dòng `event_members` của tài khoản không phải `member_account`, rồi bỏ hai bảng lời mời ở bản sau (tương thích ngược theo quy ước deploy).

**AD-14:** câu "Kiểm tra quyền Soát vé (`checkin.scan`, `checkin.lookup`) của người không phải Owner … so `now()` với giá trị này" thêm "; các quyền cấp Sự kiện khác so `now()` với giá trị này cộng ân hạn (AD-26)".

**AD-24:** thêm "Tài khoản Thành viên không đi qua `flows.deleteAccount`; Owner xóa bằng `flows.deleteMemberAccount` (AD-30). Tên hiển thị giữ trong lịch sử check-in và audit."

**AD-25:** danh sách flow bỏ `acceptEventInvitation`, `acceptCheckerInvite`; thêm bốn flow ở AD-30.

**AD-31:** câu ngoại lệ "tạo link soát vé, mời qua email, …" thành "tạo Tài khoản Thành viên, gán, sửa quyền, thu hồi/khôi phục Thành viên Sự kiện".

**AD-10, bảng mô-đun:** dòng `event-access` bỏ "lời mời qua email (`event_invitations`), link soát vé chung (`checker_invites`)". Tài khoản Thành viên thuộc `identity` (bảng `users`); quan hệ với BTC đọc qua read model.

### 4.3 Epics (`epics.md`)

**Epic List — thêm Epic 11**

NEW:
> ### Epic 11: Tài khoản Thành viên do BTC tạo *(bắt buộc trước khi lên production)*
> Owner tự tạo tài khoản cho người làm cùng, gán vào từng Sự kiện với tập quyền, khóa, xóa và đặt lại mật khẩu. Quyền tự hết khi Sự kiện kết thúc. Bỏ lời mời qua email và link soát vé chung. *(Thêm 09/12/2026, thay một phần Story 10.2, 10.3, 10.5.)*
> **FRs covered:** FR-1, FR-2, FR-4, FR-26 (sửa đổi 09/12/2026); NFR-7

**Story mới (PM viết AC đầy đủ bằng `bmad-create-epics-and-stories`):**

| Story | Nội dung | Thay thế |
|---|---|---|
| 11.1 Nền Tài khoản Thành viên | `users.kind`, `username`, `organization_id`, `disabled_at`, `deleted_at`; đăng nhập bằng tên đăng nhập; guard chặn `member_account` khỏi route ngoài danh sách cho phép; `event_members` chỉ nhận `member_account` cùng BTC; lượt test cách ly mới | AD-19, AD-26 (phần loại tài khoản) |
| 11.2 Owner quản lý Tài khoản Thành viên | Trang Thành viên cấp BTC: tạo (tiền tố BTC lần đầu, tên, mật khẩu), danh sách, đặt lại mật khẩu, khóa/mở khóa, xóa; tab Thành viên của Sự kiện: gán tài khoản với bộ quyền, sửa quyền, thu hồi, khôi phục; tab Check-in: người có Quản lý CTV gán và thu hồi người Soát vé | 10.2, 10.3 (phần lời mời và link) |
| 11.3 Hết quyền theo Sự kiện | Ân hạn `MEMBER_GRACE_DAYS` cho quyền ngoài Soát vé; `accessEndsAt` trong resolver; `403 EVENT_ACCESS_EXPIRED`; dashboard và trang đích sau đăng nhập bỏ Sự kiện đã hết quyền; trạng thái "Đã hết quyền" trên danh sách Thành viên | AD-14 (mở rộng) |
| 11.4 Dọn mô hình lời mời | Migration bỏ `event_invitations`, `checker_invites` và dòng `event_members` của tài khoản thật; xóa `register-invited`, hai trang lời mời, job và email lời mời, "Rời Sự kiện"; xóa hoặc viết lại test; cập nhật runbook | 10.5-b (rời Sự kiện), 10.5-c |

**Thứ tự:** 11.1 → 11.2 → 11.3 → 11.4. 11.3 làm song song được với 11.2 sau 11.1.

**Story 10.2, 10.3:** thêm ghi chú đầu story: *"Thay bởi Epic 11 (09/12/2026): lời mời qua email và link soát vé chung không còn; Thành viên Sự kiện là Tài khoản Thành viên do Owner tạo."* Không sửa AC cũ (lịch sử).

**Story 10.5:** thêm ghi chú: *"Chuyển quyền Owner giữ nguyên. 'Rời Sự kiện' và phần lời mời đang chờ bị Epic 11 bỏ."*

**Epic 10, câu tóm tắt:** thêm *"(Đường vào bằng lời mời thay bởi Epic 11, 09/12/2026.)"*

### 4.4 UX (`ux-designs/ux-tickee-2026-10-27/EXPERIENCE.md`)

- **Đăng nhập (dòng 42, 263–264):**
  - Màn đăng nhập có một ô "SĐT, email hoặc tên đăng nhập" và ô mật khẩu.
  - Bỏ mô tả Google và OTP email (đồng bộ PR #134).
  - Tài khoản Thành viên bị khóa hoặc sai thông tin thấy cùng một lỗi chung.
  - Tài khoản Thành viên không thấy "Quên mật khẩu", mà thấy dòng "Quên mật khẩu? Liên hệ BTC đã cấp tài khoản cho bạn."
- **Dòng 30, "Một Tài khoản Tickee cho mọi vai trò":** viết lại thành hai loại tài khoản: Tài khoản Tickee (Owner) và Tài khoản Thành viên (do Owner tạo, thuộc một BTC). Bỏ BTC switcher với Tài khoản Thành viên.
- **Dòng 59, menu Tài khoản:** Tài khoản Thành viên chỉ có "Đăng xuất". Không có Bảo mật tài khoản, Xóa tài khoản, Rời Sự kiện.
- **Bảng IA cấp BTC, dòng 72 ("Thành viên"):** "Owner. Danh sách Tài khoản Thành viên: tên hiển thị, tên đăng nhập, trạng thái (Hoạt động / Đã khóa), các Sự kiện đang gán. Nút 'Tạo tài khoản'; mỗi dòng có 'Đặt lại mật khẩu', 'Khóa' / 'Mở khóa', 'Xóa'."
- **Bảng IA cấp Sự kiện:**
  - Dòng 79 (Check-in): "link soát vé chung và danh sách người soát vé" → "gán Tài khoản Thành viên với quyền Soát vé và danh sách người soát vé".
  - Dòng 80 (Thành viên): "Mời qua email kèm bộ quyền, lời mời đang chờ, …" → "Gán Tài khoản Thành viên của BTC kèm bộ quyền, sửa quyền, thu hồi, khôi phục".
- **Trang đích sau đăng nhập (dòng 85):** "người không là Owner của BTC nào" → "Tài khoản Thành viên". Bỏ "nhóm theo tên BTC", vì tài khoản chỉ thuộc một BTC. Không còn Sự kiện nào có quyền → `empty-state` "Bạn chưa được giao Sự kiện nào. Liên hệ BTC đã cấp tài khoản cho bạn."
- **Mục CTV (dòng 93–109):**
  - Bỏ "Nhận lời mời", "Xem trước lời mời" và "Nhận lời mời" qua email.
  - Thêm "Đăng nhập lần đầu: tên đăng nhập và mật khẩu BTC gửi → vào thẳng Màn quét".
  - Hết quyền: thêm "hoặc tài khoản bị khóa".
- **Thành phần:**
  - `checkin-progress` (dòng 212): thay "link soát vé chung (nút 'Sao chép link')" bằng ô chọn Tài khoản Thành viên kèm nút "Gán soát vé".
  - `event-members` (dòng 213): form mời bằng email thành ô chọn Tài khoản Thành viên (tìm theo tên) cộng nhóm radio bộ quyền. Bỏ danh sách lời mời đang chờ và cột "cách vào".
  - Thêm `member-account-form` (trang Thành viên cấp BTC):
    - Trường: tiền tố BTC (chỉ lần đầu), tên đăng nhập, tên hiển thị, mật khẩu (theo luật `Password`, nút "Tạo mật khẩu").
    - Ô xác nhận: "Tôi đã báo người dùng tài khoản rằng BTC lưu tên của họ."
    - Tạo xong hiện `Dialog` có tên đăng nhập và mật khẩu, kèm nút "Sao chép".
    - Dùng lại `Dialog`, `status-badge`, `empty-state`; không thêm thành phần vào DESIGN.md.
- **Trạng thái (dòng 340–342, 394–395):**
  - Bỏ các trạng thái lời mời và link soát vé.
  - Thêm "Chưa có Tài khoản Thành viên": `empty-state` "Chưa có tài khoản nào." kèm "Tạo tài khoản".
  - Thêm "Đã hết quyền ở Sự kiện": badge neutral "Hết quyền" trên dòng thành viên.
  - Thêm "Tài khoản bị khóa giữa phiên": về màn đăng nhập với "Tài khoản đã bị khóa. Liên hệ BTC."
- **Flow 3, dòng 525–526:**
  - OLD: "anh Tuấn sao chép link soát vé chung ở tab Check-in và gửi vào nhóm CTV. Lan mở link → đăng nhập Tài khoản Tickee → màn Nhận lời mời …"
  - NEW: "anh Tuấn tạo tài khoản `clbabc.lan` ở trang Thành viên, gán vào giải ở tab Check-in, rồi gửi tên đăng nhập và mật khẩu vào nhóm CTV. Lan đăng nhập → vào thẳng Màn quét của đúng Sự kiện."
- **DESIGN.md dòng 682:** sửa "(các mục chỉ dành cho Owner bị ẩn với Admin)" thành "bị ẩn với Tài khoản Thành viên". Mục này đã nằm trong A5 của retro Epic 10.

### 4.5 Action item và artifact khác

**`sprint-status.yaml`**, chỉ cập nhật sau khi đề xuất được duyệt:
- Thêm `epic-11: backlog` và bốn story `11-1` đến `11-4`, mỗi story `backlog`.
- Đổi trạng thái các action item Epic 10:

| Action item | Đề xuất |
|---|---|
| `epic-10-retro-a3-siet-chuyen-quyen-owner` | Giữ R4 (đăng ký ngay trên trang nhận quyền) và R11. Bỏ R8, R9 (không còn lời mời Sự kiện đang chờ). Ghi note |
| `epic-10-retro-a6-no-ky-thuat` | Bỏ "rút khuôn chung cho hai luồng lời mời" và "trang lời mời Sự kiện xóa cache chứa token thô". Các vế còn lại giữ |
| `epic-10-e10-3-tai-khoan-chi-co-sdt` | Giữ `open`, thu hẹp: vế "vào Sự kiện" hết đối tượng; vế "nhận quyền Owner" của tài khoản chỉ có SĐT vẫn còn |
| `epic-10-retro-a4-dieu-kien-deploy` | Viết lại theo migration của Story 11.4 |
| `epic-5-retro-…` vế "xoay link khi thu hồi" (E5-1) | Hết đối tượng; ghi note |

**Test:** Story 11.4 xóa hoặc viết lại 34 file. Danh sách lấy từ lần kiểm kê ngày 09/12/2026, gồm các nhóm `apps/api/test/checkin/checker-*`, `apps/api/test/event-access/*`, `apps/api/test/identity/register-invited`, `apps/web/e2e/{checker-invite-accept,checkin-invite,event-invitation,…}` và `apps/web/e2e-fullstack/{checker-invite,event-invitation,invitation-resend-outage}`. Bộ test cách ly thêm lượt cho `member_account` ở Story 11.1.

**Migration:** tiếp sau `0059`, tương thích ngược theo quy ước deploy:
- Bản 1 (11.1): thêm cột `users` và chỉ mục `username`.
- Bản 2 (11.4): xóa dòng `event_members` cũ, bỏ `event_invitations` và `checker_invites`.

## 5. Bàn giao

**Phạm vi: Major.** Thay cách vào Sự kiện của mọi người không phải Owner, thêm một loại tài khoản (AD-19, AD-26, AD-30), thêm một epic, lùi mốc lên production.

| Vai | Việc | Skill |
|---|---|---|
| PM | Cập nhật PRD theo §4.1 (gồm đồng bộ FR-1 với PR #134); chốt M1, M2, M4, M5, M9, M10 | `bmad-prd` |
| Architect | Cập nhật AD-10, AD-14, AD-19, AD-24, AD-25, AD-26, AD-30, AD-31 theo §4.2; chốt M3, M6, M7, M8, M12 | `bmad-architecture` |
| UX | Cập nhật EXPERIENCE.md theo §4.4, DESIGN.md dòng 682 | `bmad-ux` |
| PM | Viết Epic 11 và AC của 11.1–11.4; thêm ghi chú ở 10.2, 10.3, 10.5 | `bmad-create-epics-and-stories` |
| Mason | Xác nhận M11 (staging không có dữ liệu cần giữ); hỏi pháp chế M5; quyết phát hiện phụ về Story 7.6 | — |
| Developer | Cập nhật `sprint-status.yaml` theo §4.5; làm 11.1 → 11.4 | `bmad-sprint-planning`, `bmad-build` |

**Tiêu chí thành công:**

- Owner tạo được Tài khoản Thành viên, gán vào Sự kiện, và người đó đăng nhập bằng tên đăng nhập vào đúng Sự kiện với đúng tập quyền.
- Tài khoản Thành viên của BTC A không đọc hay ghi được gì của BTC B, không gọi được route nào chỉ dành cho Owner. Bộ test cách ly chứng minh điều này trên mọi route có decorator quyền.
- Soát vé hết đúng mốc Sự kiện kết thúc hoặc bị hủy. Quyền khác hết đúng mốc cộng 30 ngày. Cả hai tính tại request, không phụ thuộc job.
- Khóa, xóa hay đặt lại mật khẩu đăng xuất mọi phiên của tài khoản ngay.
- Không còn bảng, route, trang, job hay email nào của lời mời Sự kiện và link soát vé chung. Chuyển quyền Owner qua email vẫn chạy.
- PRD, kiến trúc, UX và epics không còn câu nào mô tả lời mời qua email hay link soát vé chung như một cách đang dùng.
