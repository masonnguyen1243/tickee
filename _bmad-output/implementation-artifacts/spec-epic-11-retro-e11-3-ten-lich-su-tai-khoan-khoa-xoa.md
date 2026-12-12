---
title: 'Retro Epic 11 E11-3: tên trong lịch sử của Tài khoản Thành viên bị khóa hay đã xóa'
type: 'bugfix'
created: '2026-12-11'
status: 'done'
baseline_commit: '4217495c682e2417627874fd0d4acb82b7352fd2'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Retro Epic 11 (`epic-11-retro-2026-12-11.md`, F3). `eventMemberNamesOf` lọc qua `effectivePermissions`. Hàm này trả `NONE` cho Tài khoản Thành viên bị khóa (`disabled_at`) hay đã xóa (`deleted_at`), nên Owner khóa hoặc xóa một tài khoản là tên người đó biến mất khỏi nhật ký thao tác Cần xử lý và khỏi tên người cấp Google Sheets. Điều này trái với thiết kế "dòng `users` giữ lại cho tên trong lịch sử" (`identity/schema.ts:57`).

**Approach:** Tên là lịch sử, không phải quyền. `eventMemberNamesOf` thôi đi qua `effectivePermissions` và trả tên của Tài khoản Thành viên thuộc BTC `scope` (`kind = member_account`, `organization_id` = BTC), dù tài khoản đang bị khóa, đã xóa, đã bị thu hồi khỏi mọi Sự kiện hay mọi quyền đã hết theo thời gian.

**Quyết định (Mason, 11/12/2026):** người bị thu hồi khỏi mọi Sự kiện (tài khoản còn, không khóa, không xóa) vẫn hiện tên trong lịch sử (phương án A). Luật cũ "bị thu hồi → tên chung" bỏ; ba test giữ luật cũ sửa theo luật mới: `review-actions.test.ts:612-614`, `google-sheets.test.ts:342-361`, ca "người đã bị thu hồi không có" ở `event-members.test.ts:105`.

## Boundaries & Constraints

**Always:**
- Chỉ trả tên (không email, không số điện thoại); tài khoản không có tên → chuỗi rỗng (bên gọi hiện tên chung), như hiện nay.
- Owner (Tài khoản Tickee, đọc qua `organizer.memberNamesOf`), Tài khoản Thành viên của BTC khác, Tài khoản Tickee thường và id không tồn tại → không có trong kết quả.
- Danh sách rỗng → không chạm DB.
- `event-access` chỉ đọc `users` qua read model của `identity` (`memberAccountStatesOf`, `userContacts`); `lint:deps` sạch.
- Hai bên gọi (`reporting/review-queue.service.ts`, `integration/sheet-connection.service.ts`) giữ cách gộp tên Owner và tên thành viên như cũ.

**Never:**
- Không đổi `effectivePermissions` hay luật quyền: guard, danh sách, người nhận thông báo vẫn bỏ tài khoản bị khóa hay đã xóa.
- Không đổi `organizer.memberNamesOf` (tên Owner) và không đụng các mục khác của retro (E11-1, E11-2, E11-4 đến E11-7).
- Không xóa trắng hay ẩn danh `users.name` khi xóa tài khoản (ngoài phạm vi; xóa vẫn chỉ đặt `deleted_at`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Bị khóa | Tài khoản Thành viên của BTC có tên, `disabled_at` đặt | Có tên | N/A |
| Đã xóa | Tài khoản Thành viên của BTC có tên, `deleted_at` đặt | Có tên | N/A |
| Bị thu hồi | Tài khoản Thành viên của BTC có tên, mọi dòng `event_members` là `revoked` | Có tên | N/A |
| Hết quyền theo thời gian | Dòng `active`, Sự kiện đã quá ân hạn 30 ngày | Có tên (giữ hành vi của Story 11.4) | N/A |
| Không có tên | Tài khoản Thành viên của BTC, `name = ''` | Chuỗi rỗng | N/A |
| Người ngoài | Owner, Tài khoản Thành viên của BTC khác, Tài khoản Tickee thường, id lạ | Không có trong kết quả | N/A |
| Nhật ký Cần xử lý | Thành viên từ chối một mục, rồi bị thu hồi khỏi Sự kiện; sau đó Owner khóa, rồi xóa tài khoản đó | `GET …/review-items/:id`: dòng thao tác giữ `actorName` là tên người đó ở cả ba lúc | N/A |
| Người cấp Google Sheets | Kết nối cũ do Thành viên cấp; người đó bị thu hồi | `GET …/sheet-connection` của Owner: `connectedByName` là tên người đó | N/A |

</frozen-after-approval>

## Code Map

- `apps/api/src/modules/event-access/event-members.ts:194-224` -- `eventMemberNamesOf` hiện đọc `event_members` rồi `withEffectivePermissions(..., { keepExpired: true })`. Thay bằng: `memberAccountStatesOf(db, ids)` (identity) → giữ id có `kind === AccountKind.MEMBER_ACCOUNT` và `organizationId === scope.organizationId` → `userContacts` lấy `name`. Sửa JSDoc (bỏ câu "còn dòng `active`", "id bị thu hồi khắp nơi không có").
- `apps/api/src/modules/identity/member-accounts.ts:166-191` -- `memberAccountStatesOf`: dùng lại, không đổi.
- `apps/api/src/modules/identity/user-directory.ts:66` -- `userContacts`: dùng lại, không đổi.
- `apps/api/src/modules/event-access/effective-permissions.ts:9-13` -- chú thích đầu file liệt kê "tên hiển thị của thành viên" trong các nơi dùng `effectivePermissions`: bỏ cụm này (giữ "người cấp Google Sheets": đó là `memberStatusOf`, kiểm quyền thật).
- `apps/api/src/modules/reporting/review-queue.service.ts:202-221` và `apps/api/src/modules/integration/sheet-connection.service.ts:142-151` -- chỉ sửa chú thích ("còn `active`", "không còn là thành viên", "còn trong BTC") cho khớp luật mới.
- `apps/api/test/event-access/event-members.test.ts:105-150` -- test `eventMemberNamesOf`; thêm ca khóa và xóa (đặt cột bằng SQL như các ca cũ), ca Tài khoản Tickee thường có dòng ở BTC.
- `apps/api/test/payment/review-actions.test.ts:590-648` -- ca từ chối của Thành viên `manager` (tên "Đặng Thu Trang"); mẫu cho ca khóa/xóa qua HTTP.
- `apps/api/test/integration/google-sheets.test.ts:342-361` -- ca người cấp bị thu hồi: nay `connectedByName` giữ tên (Quyết định).
- `apps/api/test/support/member-accounts.ts:53`, `apps/api/test/support/event-members.ts` -- `createMemberAccount`, `signUpMember`, `addEventMember`, `revokeEventMember`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/src/modules/event-access/event-members.ts` -- viết lại `eventMemberNamesOf` theo Code Map, sửa JSDoc -- tên không phụ thuộc quyền.
- [x] `apps/api/src/modules/event-access/effective-permissions.ts`, `apps/api/src/modules/reporting/review-queue.service.ts`, `apps/api/src/modules/integration/sheet-connection.service.ts` -- chỉ sửa chú thích -- khớp luật mới.
- [x] `apps/api/test/event-access/event-members.test.ts` -- sửa ca "người đã bị thu hồi không có" theo Quyết định; test mọi hàng mức hàm của I/O Matrix.
- [x] `apps/api/test/payment/review-actions.test.ts` -- ca ở `:612-614` đổi thành giữ tên sau khi bị thu hồi, rồi thêm khóa và xóa tài khoản (vẫn giữ tên); sửa kỳ vọng `actorName` của dòng "rejected" ở `:641-644` cho khớp.
- [x] `apps/api/test/integration/google-sheets.test.ts` -- ca `:342` đổi kỳ vọng thành `connectedByName: 'Lê Văn Bình'` và đổi tên ca cho khớp.

**Acceptance Criteria:**
- Given Tài khoản Thành viên của BTC đã thao tác một mục Cần xử lý, when Owner khóa rồi xóa tài khoản đó, then nhật ký của mục vẫn hiện tên người đó.
- Given toàn bộ suite api, when chạy `typecheck`, `lint:deps` và test, then xanh.

## Implementation Notes

- `eventMemberNamesOf` chỉ còn hai lượt đọc qua `identity`: `memberAccountStatesOf` (lọc `kind` và BTC, như `effectivePermissions`) rồi `userContacts` lấy `name`. Không đọc `event_members`, nên một Tài khoản Thành viên của BTC chưa từng được gán Sự kiện nào cũng có tên (không đường thao tác nào tạo ra người như vậy trong lịch sử).
- Test mức hàm khẳng định `memberStatusOf` vẫn trả `null` cho tài khoản bị khóa hay đã xóa: luật quyền không đổi. Ca danh sách rỗng dùng DB giả ném lỗi khi bị chạm.
- `review-actions.test.ts`: khóa và xóa qua HTTP thật (`POST …/member-accounts/:id/disable`, `DELETE …/member-accounts/:id`); test chờ các tín hiệu `access_changed` của hai lệnh này (đếm từ mốc trước khi khóa) để chúng không lẫn vào tín hiệu mong đợi của thao tác sau.
- Đổi ngược tên trả về (bản cũ của hàm) làm ba ca mới đỏ (người làm báo khi implement).
- Review: 9 phát hiện → 2 vá (chú thích, kể cả `connectedByName` ở `contracts`; mốc đếm tín hiệu), 2 hoãn (Owner cũ mất tên sau chuyển quyền → `epic-10-retro-a3`; luật xóa trắng tên tài khoản đã xóa theo NĐ 13 → E11-6), 5 bác.

## Spec Change Log

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Route |
|---|-----|-----------|---------|------------|-------|
| 1 | blind | `eventMemberNamesOf` đọc Tài khoản Thành viên qua `memberAccountStatesOf` (không scope SQL) rồi lọc `kind` và BTC bằng JS: trái AD-13 và trùng `memberAccountProfilesOf`; `userContacts` đọc thừa email, SĐT | false | `memberAccountStatesOf` là read model của `identity` dành cho `event-access` (`identity/member-accounts.ts:166-167`, AD-30, AD-33); `effectivePermissions` lọc đúng như vậy (`effective-permissions.ts:66`). Lọc `kind` và BTC chạy trước `userContacts`, nên không có tên ngoài BTC nào được đọc; email, SĐT không ra khỏi hàm | reject |
| 2 | blind | Tên lịch sử đọc `users.name`, còn tên Owner đặt cho Tài khoản Thành viên là `display_name`: đổi tên sau này sẽ lệch | false | Không đường ghi nào làm hai cột lệch: tạo đặt `name = displayName` (`member-account-commands.ts:133`), không có lệnh đổi tên, cổng HTTP Better Auth chặn mọi đường (`auth-http-gate.ts:11` allowlist rỗng). Code cũ cũng đọc `name` qua `userContacts` | reject |
| 3 | blind | Tên `eventMemberNamesOf` và module `event-access` không còn khớp việc hàm làm | low | Hai bên gọi, JSDoc nói rõ luật; sửa là đổi tên export qua nhiều module (hay dời sang `identity`), hơn một sửa trực tiếp. Tách `event-members.ts` đã có ở E11-5 | reject |
| 4 | blind | Không có ca Tài khoản Thành viên không có dòng `event_members` nào; ca Story 11.4 qua dễ | false | Test mức hàm đã chốt luật mới: ca thu hồi, khóa, xóa đỏ khi quay về lọc theo quyền (Verification Gap xác nhận). Người thao tác hay người cấp luôn từng có dòng, mà dòng không bị xóa vật lý | reject |
| 5 | blind, edge | Chú thích lệch luật mới: `connectedByName` ở `contracts/src/google-sheets.ts:148` ("còn trong BTC… không thì `null`"), `event-access/index.ts:25` ("Thành viên Sự kiện `active`"), `review-actions.test.ts:600`, `flows/member-accounts.flow.ts:258-259` ("tên trong lịch sử check-in"); chú thích mới ở hai service viết "Owner" mà `memberNamesOf` chỉ có Owner hiện tại | low | Đọc tại chỗ. Không tài liệu kế hoạch nào ghi luật `connectedByName` null của 6.4 (grep `planning-artifacts`), nên sửa chú thích là đủ | patch |
| 6 | blind, edge | Owner cũ mất tên trong lịch sử sau chuyển quyền Owner | medium | `organizer/ownership-transfers.ts:263` xóa dòng `members` của Owner cũ; `memberNamesOf` cần dòng hiện tại. Có từ Story 10.5-a, không do thay đổi này | defer |
| 7 | blind | Chờ `.toBe(2)` tín hiệu `access_changed` của manager đếm từ đầu suite: giòn nếu manager còn dòng `active` lúc xóa | low | `review-actions.test.ts:272-274`; xóa tài khoản còn dòng `active` phát thêm tín hiệu thu hồi (`event-members.flow.ts:254`) | patch |
| 8 | blind | Sheets: khóa hay xóa người cấp chưa test qua HTTP | false | Bên gọi chuyển thẳng id vào `eventMemberNamesOf`; ca mức hàm phủ khóa và xóa; ca HTTP thu hồi phủ đường gọi. Tên cạnh lỗi `grantor_removed` đúng Quyết định A | reject |
| 9 | blind | Chưa có mục theo dõi xóa trắng tên Tài khoản Thành viên đã bị Owner xóa (NĐ 13) | medium (chưa kiểm pháp lý) | Giữ tên sau khi xóa có từ Story 11.2 (`identity/schema.ts:57`); E11-3 thêm nơi hiện tên. Mục `deferred-work.md` của 7.6 chỉ nói tài khoản Tickee thường | defer |

## Verification

**Commands:**
- `pnpm --filter @tickee/api typecheck` -- expected: không lỗi
- `pnpm --filter @tickee/api lint:deps` -- expected: không vi phạm
- `cd apps/api && pnpm exec vitest run test/event-access/event-members.test.ts test/payment/review-actions.test.ts test/integration/google-sheets.test.ts` -- expected: xanh
- `cd apps/api && pnpm exec vitest run` -- expected: xanh toàn bộ
