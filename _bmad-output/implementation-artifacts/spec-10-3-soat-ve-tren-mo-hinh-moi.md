---
title: 'Story 10.3: Soát vé trên mô hình mới'
type: 'feature'
created: '2026-12-07'
status: 'done'
baseline_commit: 'd61af34da077c96381d1947f3d2c4373d2f0e382'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-10-2-owner-moi-va-quan-ly-thanh-vien-su-kien.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 10.1 và 10.2 đã chuyển soát vé sang `event_members`, nhưng còn ba chỗ của mô hình cũ: mã lỗi `CHECKER_REVOKED` chỉ còn ở luồng nhận link soát vé, nhãn vai `admin`/`checker` của người quét lần trước, và người đã là Thành viên Sự kiện mà không có quyền Soát vé nhận link thì được báo thành công rồi Màn quét trả `403`.

**Approach:** Hoàn tất phần soát vé của Epic 10: luồng nhận link soát vé trả tín hiệu rõ cho người đã là thành viên mà thiếu quyền Soát vé và dùng `EVENT_ACCESS_REVOKED` cho người bị thu hồi; `ScanCheckerRole` còn `owner` và `member`; bỏ `CHECKER_REVOKED` khỏi contracts, api và web; bổ sung test khẳng định các luật đã có từ 10.1 (Thành viên `checkers.manage` quản lý đội soát vé, hết quyền quét khi Sự kiện kết thúc hoặc hủy).

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AC Story 10.3 trong `epics.md`, AD-14, AD-26, FR-26, UX-DR39.
- Link soát vé không bao giờ đổi tập quyền của một dòng `event_members` đã có, và không kích hoạt lại dòng `revoked`.
- Người có `checkers.manage` (không phải Owner) chỉ thấy và chỉ thu hồi, khôi phục được thành viên có tập quyền nằm trong bộ `scanner`; mọi `id` khác trả `404` cùng một câu với `id` không tồn tại.
- Mọi Thành viên Sự kiện (kể cả có quyền khác) mất quyền quét và tra tay khi Sự kiện kết thúc hoặc bị hủy; các route khác của Sự kiện họ có quyền vẫn dùng được.
- Sau story: không còn chỗ nào trong `packages/contracts`, `apps/api/src`, `apps/web` (trừ migration và test migration) nhắc `CHECKER_REVOKED`, hay giá trị `admin`/`checker` của `ScanCheckerRole`.

**Never:**
- Không làm dashboard, tab theo quyền hay trang đích cho Thành viên Sự kiện trên web (Story 10.4): tab Check-in trên web vẫn chỉ Owner mở được.
- Không xóa bảng `checkers` trong DB, không sửa migration 0056 hay `test/event-access/migration.test.ts` (Story 10.5).
- Không đổi đường quét, guard hay số truy vấn kiểm quyền; không đo p95 ở story này (Mason hoãn sang Story 10.5, 07/12/2026: repo chưa có bộ test tải).
- Không cho người có `checkers.manage` sửa quyền qua route `…/members/*` của Story 10.2: các route đó vẫn `members.manage`, người không phải Owner nhận `403 FORBIDDEN_ROLE`.
- Không đổi đường dẫn route, không thêm route mới.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Nhận link, người mới | Đã đăng nhập, chưa có dòng | Dòng `active` bộ `scanner`, `invited_via = link`; response `canScan: true`; web vào Màn quét | N/A |
| Nhận link, đã là CTV | Dòng `active` có `checkin.scan` | Không ghi; `canScan: true`; web vào Màn quét | N/A |
| Nhận link, thành viên thiếu quyền quét | Dòng `active` không có `checkin.scan` (vd. chỉ `orders.view`) | Không ghi, tập quyền không đổi; `200` với `canScan: false`; web hiện "Bạn đã là thành viên của Sự kiện này. Nhờ Owner cấp thêm quyền Soát vé.", không vào Màn quét | N/A |
| Nhận link, đã bị thu hồi | Dòng `revoked` | Không kích hoạt lại | `403 EVENT_ACCESS_REVOKED` |
| Nhận link, là Owner | Owner của BTC | Không ghi dòng; `canScan: true` | N/A |
| Đăng ký qua link soát vé | Chưa có tài khoản | Như Story 10.1; response kèm `canScan: true` nếu contract đăng ký cần | N/A |
| Xem trước, thành viên thiếu quyền quét | Đã đăng nhập, dòng `active` không có `checkin.scan` | `scanEventId: null` (như hiện tại); bấm "Nhận soát vé" mới ra câu ở trên | N/A |
| CTV quản lý thu hồi CTV | Thành viên `checkers.manage`, đích trong bộ `scanner` | `204`; audit ghi người gọi là actor | N/A |
| CTV quản lý với đích ngoài `scanner` | `…/checkers/:id/revoke|restore`, đích có quyền khác | Không ghi | `404 NOT_FOUND`, cùng câu với id lạ |
| CTV quản lý xem danh sách | `GET …/checkers` | Chỉ thành viên trong bộ `scanner`; không có người có quyền khác, không có Owner | N/A |
| CTV quản lý tạo link | `POST …/checker-invite` | Như Owner | N/A |
| CTV quản lý gọi route Thành viên | `PATCH/POST …/members/:memberId…` | Chặn | `403 FORBIDDEN_ROLE` |
| Quét, Sự kiện đã kết thúc hoặc hủy | Thành viên có `checkin.*` cùng quyền khác | Chặn quét và tra tay | `403 EVENT_ENDED` / `403 CHECKIN_EVENT_CANCELLED`; route khác của Sự kiện (vd. `orders.view`) vẫn `200` |
| Quét khi đã bị thu hồi | Dòng `revoked` | Chặn | `403 EVENT_ACCESS_REVOKED`; Màn quét hiện màn hết quyền |
| Vé đã check-in, người quét trước là Owner | `checkedBy` | `role: 'owner'` | N/A |
| Vé đã check-in, người quét trước là thành viên | Bất kỳ Thành viên Sự kiện, hoặc tài khoản không còn | `role: 'member'`; web hiện tên, không có tên thì "Thành viên khác" | N/A |

</frozen-after-approval>

## Code Map

Đã đúng từ Story 10.1/10.2, chỉ thêm test, không viết lại:
- `apps/api/src/modules/event-access/checker-invite.controller.ts:12-30`, `checkers.controller.ts:14-42`, `apps/api/src/flows/checkers.controller.ts:11-20` -- cả năm route `…/checker-invite`, `…/checkers*` đã `@RequirePermission(CHECKERS_MANAGE)` ở nhánh Sự kiện của guard: Thành viên có quyền này dùng được.
- `apps/api/src/modules/event-access/event-members.ts` -- `withinScanner` :39-41 (`permissions <@ scanner`), `scannersOf` :224-230, `setScannerStatus` :264-300 (đích ngoài `scanner` → `404 NOT_FOUND` "CTV này không còn trong Sự kiện." :207), `checkerRevoked` :57-59 (bỏ), `joinAsScanner`.
- `apps/api/src/platform/access/permission.guard.ts:130-167` -- nhánh Sự kiện; :155-161 chặn `CHECKIN_EVENT_CANCELLED`/`EVENT_ENDED` khi quyền dùng cho route toàn là `checkin.*`. Không sửa.
- `apps/api/src/modules/checkin/*` -- không import `event-access`, không đọc bảng thành viên hay lời mời. AC "checkin không còn đọc `checkers`, `checker_invites`" đã đạt; `checker_invites` thuộc `event-access` và vẫn dùng.

Phải sửa:
- `apps/api/src/flows/checker-invite.flow.ts` -- `previewCheckerInvite` :45-60, `acceptCheckerInviteWithin` :90-116 (ném `checkerRevoked` ở :100, :106; dòng `active` bất kể quyền trả `{ eventId }`; kiểm Owner trước). `registration.flow.ts:149` gọi cùng hàm.
- `apps/api/src/flows/checkin-scan.flow.ts:46-57` -- `checkedByOf`: scanner `null` → `CHECKER`; có tài khoản → tên, `isOwnerOf` → `OWNER`/`CHECKER`. `ADMIN` không bao giờ phát ra. `toScanResult` :72 dùng chung với check-in tay.
- `apps/api/src/platform/http/app-error.ts:80` -- ánh xạ `CHECKER_REVOKED` → 403.
- `packages/contracts/src/errors.ts:297-302` (`CHECKER_REVOKED`), `checkin.ts:171-183` (`CheckerInvitePreview`, `AcceptedCheckerInvite { eventId }`), `:251-252` (doc `ScanInvalidReason`), `:264-278` (`ScanCheckerRole`, `ScanCheckedBy`); `identity.ts` (`RegisterInvitedResponse`).
- Web: `apps/web/app/(public)/loi-moi-ctv/checker-invite-acceptance.tsx` (:28 `REVOKED_TITLE`, :110-113 chuyển sang Màn quét sau khi nhận, :117/:168 `CHECKER_REVOKED`, comment "Owner/Admin" :89, :130); `apps/web/lib/checkin/checker-view.ts:177-207` (`NO_ACCESS_CODES`, `noAccessView`); `apps/web/lib/checkin/scan-view.ts:46-62` (`CHECKER_ROLE_TEXT`, `checkedByText`); `apps/web/lib/checkin/api.ts:115`, `app/(checkin)/events/[eventId]/checkin-event-screen.tsx:51,406` (comment).
- Comment cũ: `apps/api/test/organizer/isolation.test.ts:214-220` ("Owner và Admin"), `event-access/checkers.controller.ts:18`.

Test hiện có phải cập nhật:
- api: `test/checkin/{checker-accept,checkers,checker-invite,scan,lookup,checkin-access}.test.ts` (`checker-accept.test.ts:373-464` và `checkers.test.ts:351,370` đòi `CHECKER_REVOKED`; `scan.test.ts:322`, `lookup.test.ts:534` đòi `role: 'checker'`), `test/identity/register-invited.test.ts`, `test/event-access/{guard,event-member-management}.test.ts` (:435 route CTV cũ với đích ngoài `scanner`), `test/organizer/isolation.test.ts:286-293`; helper `test/support/event-members.ts` (`MANAGER`, `SCANNER`, `addEventMember`, `signUpEventMember`).
- contracts: `test/checkin.test.ts:120,198`, `test/organizer.test.ts:292`.
- web: `test/{scan-view,checker-view,submit-scan}.test.ts`; `e2e/checkin-mock.ts:37-68` (`checkerRevoked()`, `CHECKER_REVOKED_MESSAGE`); `e2e/{checkin-scan,checkin-lookup,checker-invite-accept}.spec.ts` (`checkin-lookup.spec.ts:512-522` "bởi CTV khác").

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/{errors,checkin,identity}.ts` + test -- bỏ `CHECKER_REVOKED`; `ScanCheckerRole` còn `OWNER: 'owner'`, `MEMBER: 'member'`; `AcceptedCheckerInvite` thêm `canScan: boolean`; sửa doc còn nhắc mã cũ, "Admin", "Story 10.3" -- một nguồn cho api và web.
- [x] `apps/api/src/flows/checker-invite.flow.ts`, `registration.flow.ts`, `apps/api/src/modules/event-access/{event-members,index}.ts`, `apps/api/src/platform/http/app-error.ts` -- nhận link: dòng `revoked` → `403 EVENT_ACCESS_REVOKED` (câu "Bạn không còn quyền ở Sự kiện này."); dòng `active` → không ghi, `canScan` = có `checkin.scan`; người mới và Owner → `canScan: true`; bỏ `checkerRevoked` và ánh xạ mã cũ -- đúng bảng I/O.
- [x] `apps/api/src/flows/checkin-scan.flow.ts` -- `checkedByOf` trả `OWNER` hoặc `MEMBER` (tài khoản không còn → `MEMBER`, không tên) -- bỏ nhãn vai cũ.
- [x] `apps/api/test/checkin/*`, `test/event-access/*`, `test/identity/register-invited.test.ts`, `test/organizer/isolation.test.ts` -- cập nhật theo mã và nhãn mới; thêm ca cho từng dòng bảng I/O chưa có test: Thành viên `checkers.manage` (không phải Owner) tạo link, xem danh sách, thu hồi và khôi phục CTV (audit ghi đúng actor), đích ngoài `scanner` → 404 cùng câu, gọi route `…/members/*` → 403; thành viên `manager` ở Sự kiện đã kết thúc và đã hủy: quét và tra tay 403, `GET` Đơn vẫn 200; nhận link khi thiếu quyền quét không đổi tập quyền.
- [x] `apps/web/app/(public)/loi-moi-ctv/checker-invite-acceptance.tsx`, `apps/web/lib/checkin/{checker-view,scan-view,api}.ts`, `app/(checkin)/events/[eventId]/checkin-event-screen.tsx`, `components/tickee/invited-register-form.tsx` (nếu đọc response) -- `canScan: false` → màn "Bạn đã là thành viên của Sự kiện này." / "Nhờ Owner cấp thêm quyền Soát vé." (quên token, không chuyển trang); `EVENT_ACCESS_REVOKED` thay `CHECKER_REVOKED` ở trang lời mời và `NO_ACCESS_CODES`; nhãn `owner` → "Owner", `member` → "Thành viên khác"; sửa comment "Owner/Admin".
- [x] `apps/web/test/{scan-view,checker-view,submit-scan}.test.ts`, `apps/web/e2e/{checkin-mock.ts,checkin-scan,checkin-lookup,checker-invite-accept}.spec.ts` -- đổi mock và kỳ vọng sang mã, nhãn mới; thêm ca e2e "đã là thành viên, thiếu quyền Soát vé" và "bị thu hồi" trên `/loi-moi-ctv` (320px không cuộn ngang).

**Acceptance Criteria:**
- Given Thành viên có `checkers.manage` không phải Owner, when gọi năm route `…/checker-invite`, `…/checkers*` của Sự kiện mình, then kết quả như Owner trừ việc không thấy và không đụng được thành viên có quyền ngoài `scanner`.
- Given người có dòng `active` chỉ `orders.view` mở link soát vé và bấm "Nhận soát vé", when api trả `canScan: false`, then web hiện đúng câu ở bảng I/O và không vào Màn quét; tập quyền trong DB không đổi.
- Given `grep -rn "CHECKER_REVOKED" packages/contracts/src apps/api/src apps/web --include=*.ts --include=*.tsx`, when chạy sau story, then không còn kết quả; `ScanCheckerRole` chỉ còn hai giá trị.
- Given bộ cách ly của Story 10.1, when chạy, then số route và phân loại không đổi (story không thêm route).

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- `RegisterInvitedResponse` không thêm `canScan`: tài khoản vừa tạo không thể có dòng `event_members` trước đó nên đăng ký qua link soát vé luôn quét được; web vẫn vào thẳng Màn quét theo `eventId`. `registration.flow.ts`, `identity.ts` và `invited-register-form.tsx` không đổi.
- `joinAsScanner` trả thêm `permissions` của dòng (vừa chèn hoặc đã có). Khi `INSERT` trùng với một dòng `active` do lời mời email xen giữa, `canScan` tính từ tập quyền của dòng đó, không mặc định `true` (có test `whileHolding`).
- Lỗi của người bị thu hồi dùng helper `eventAccessRevoked()` trong `event-access/event-members.ts` (thay `checkerRevoked`), cùng mã và cùng câu với guard: "Bạn không còn quyền ở Sự kiện này.". Trang `/loi-moi-ctv` hiện tiêu đề cố định cùng câu đó (trước là "Bạn không còn quyền soát vé cho Sự kiện này."). Màn hết quyền của Màn quét khi `EVENT_ENDED`/`CHECKIN_EVENT_CANCELLED` giữ câu cũ.
- Web: token link được giữ trong tab khi `canScan` là `false` (tải lại về xem trước, nhận lại được khi Owner đã cấp quyền); chỉ quên khi `canScan: true` và ở các đường lỗi sẵn có (review, 07/12/2026).
- `checkedByOf` giữ thứ tự cũ (`self` → tên → vai); chỉ nhánh vai đổi `checker` → `member`. Người quét trước có tên vẫn hiện tên dù là Owner hay thành viên.
- Test contracts giữ chuỗi `CHECKER_REVOKED` ở hai chỗ khẳng định mã đã bỏ (`Object.values(ErrorCode)` không chứa) và một ca `ScanResult` sai; ngoài phạm vi lệnh grep của Verification (`packages/contracts/src`).
- e2e: `checkerRevoked()`/`CHECKER_REVOKED_MESSAGE` của `checkin-mock.ts` đổi thành `eventAccessRevoked()`/`EVENT_ACCESS_REVOKED_MESSAGE` (câu của guard). Sửa kèm một mock `accepted` truyền thẳng làm handler (`'POST …/accept': accepted`) vì tham số mặc định `canScan` sẽ nhận nhầm `Request`.
- Ca mới ở api: `test/checkin/checker-accept.test.ts` (`canScan` cho từng dòng bảng I/O, chèn trùng với dòng thiếu quyền quét), `test/checkin/checkers.test.ts` (đích ngoài `scanner` trả body y hệt id lạ, danh sách không lộ thành viên khác hay Owner, bảy lời gọi route `…/members*`/`…/invitations*` → `403 FORBIDDEN_ROLE`, thành viên `manager` ở Sự kiện đã kết thúc và đã hủy: bốn route CTV `403`, `GET` Đơn `200`), `test/event-access/event-member-management.test.ts` (cùng body với id lạ).
- Thêm `apps/web/e2e-fullstack/checker-invite.spec.ts` (ngoài danh sách task, người điều phối viết sau review để làm mục kiểm thủ công trên stack thật). Chỉ chạy ở `ios-webkit`: api giới hạn 5 lần đăng ký mỗi IP mỗi giờ và bộ full-stack đã dùng 4.
- Kiểm thủ công (07/12/2026): Trên stack local: tạo link soát vé ở tab Check-in; mở link bằng một tài khoản đã là thành viên chỉ có quyền Xem Đơn, bấm "Nhận soát vé" và thấy câu "Nhờ Owner cấp thêm quyền Soát vé."; mở link bằng tài khoản mới, nhận và vào Màn quét — đạt. Agent kiểm bằng `pnpm test:e2e:fullstack` (api thật, bài `checker-invite.spec.ts`, hai lượt xanh): người mới đăng ký trên trang lời mời rồi vào Màn quét; Owner đổi tập quyền của người đó thành chỉ Xem Đơn; mở lại link, bấm "Nhận soát vé" ra đúng câu, tập quyền không đổi, tải lại vẫn còn nút. Khác mục gốc ở một điểm: link tạo qua api, không bấm nút ở tab Check-in (nút này không đổi trong story).

## Spec Change Log

## Review Triage Log

Lượt 1 (07/12/2026), ba lớp: blind-hunter (16), edge-case-hunter (9), verification-gap (không có gap; 1 phát hiện khác). Phát hiện trùng giữa hai lớp ghi chung một dòng.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|-----------|---------|------------|-------|
| 1 | Token bị quên khi `canScan: false`, tải lại trang ra "Link mời đã hết hạn." (hai reviewer) | low | Đúng ở `onSuccess` trước patch; task của spec ghi "quên token" (ngoài khối frozen). Câu sai đẩy người dùng đi xin link mới. | Patch: chỉ quên token khi `canScan: true`; e2e kiểm tải lại. |
| 2 | `canScan: true` cả khi Sự kiện đã hủy/kết thúc; doc ghi "quét được" (hai reviewer) | low | Code chỉ xét Owner hoặc có `checkin.scan`; Màn quét sau đó hiện màn hết quyền đúng như CTV. | Patch: sửa doc cho đúng nghĩa, không đổi hành vi. |
| 3 | Câu kiểm `not.toContain(hidden.userId)` không bao giờ đỏ (hai reviewer) | low | `CheckerListItem` không có user id. | Patch: so id dòng thành viên, email, số điện thoại. |
| 4 | Ca "route Story 10.2 → 403, không ghi gì" chỉ đọc lại hai dòng `event_members` | low | Đúng. | Patch: kiểm thêm không có dòng `event_invitations`. |
| 5 | Tiêu đề test và comment ở `scan.test.ts` còn ghi "checker" | low | Đúng, bốn chỗ. | Patch. |
| 6 | Comment ở `checkin-event-screen.tsx:291` gán câu cũ cho người bị thu hồi (hai reviewer) | low | Đúng. | Patch. |
| 7 | Mock và test web dùng câu `NOT_A_MEMBER` cũ, khác câu của guard | low | `permission.guard.ts:176` trả "Bạn không có quyền ở Sự kiện này.". | Patch. |
| 8 | Doc `EVENT_ACCESS_REVOKED` chưa nhắc luồng nhận link | low | Đúng. | Patch. |
| 9 | Comment "Owner/Admin" còn ở `checkin-tab.tsx`, `checkin-progress.tsx`, `realtime.ts` (hai reviewer) | low | Đúng. | Patch. |
| 10 | Comment vừa sửa dài quá 120 cột | low | Đúng. | Patch. |
| 11 | Thành viên thiếu quyền Soát vé mở thẳng Màn quét nhận `FORBIDDEN_ROLE`, web hiện dải lỗi chung | medium | `NO_ACCESS_CODES` không có mã này; có từ Story 10.1, web chưa dẫn người này tới Màn quét trước 10.4. | Hoãn 10-4 (deferred-work). |
| 12 | Đổi contract gãy (`ScanCheckerRole`, `canScan` bắt buộc) không có xử lý lệch phiên bản web/api (hai reviewer) | low | Đúng, nhưng chưa có production (quyết định 1 của Epic 10); không có tab Màn quét nào đang mở qua một lần triển khai. | Bác. |
| 13 | Màn `canScan: false` không có nút nào | low | Đúng theo bảng I/O; dashboard cho thành viên là Story 10.4. | Bác: intent. |
| 14 | `registration.flow.ts` bỏ qua `canScan` (hai reviewer) | low | Tài khoản vừa tạo không thể có dòng thành viên trước; thêm chốt là chắn một trạng thái không tới được. | Bác. |
| 15 | Câu "Bạn không còn quyền ở Sự kiện này." lặp ở guard, `event-access` và web | low | Đúng; `platform` không import được `event-access`, test khẳng định câu ở cả hai nơi. | Bác. |
| 16 | Ca Sự kiện kết thúc/hủy của `manager` thiếu biến thể (bấm "Kết thúc", thành viên chỉ có một quyền khác) | low | Luật nằm ở guard, đã có test riêng ở `test/event-access/guard.test.ts`. | Bác. |
| 17 | Thiếu ca chỉ `checkin.lookup` hoặc chỉ `checkin.scan` | false | `eventPermissionsSchema` và CHECK của bảng buộc hai quyền `checkin.*` đi cùng nhau. | Bác. |
| 18 | Tên còn chữ "checker" (`ScanCheckerRole`, `CHECKER_ROLE_TEXT`, `NO_LONGER_CHECKER`); "Thành viên khác" hiện cả khi Vé không ghi người quét | low | Chỉ là tên; AC giữ tên `ScanCheckerRole`. | Bác. |
| 19 | Thành viên thiếu quyền quét mở link đã hết hạn: xem trước trả 404 nên không tới được màn `canScan: false` | low | Đúng; họ thấy "Link mời đã hết hạn.", cũng là sự thật về link. | Bác. |

## Design Notes

**Tín hiệu "thiếu quyền quét" đặt ở response nhận link** (`AcceptedCheckerInvite.canScan`), không phải mã lỗi: người đó vẫn là thành viên hợp lệ, link không sai, và `200` cho phép web quên token rồi hiện một màn tĩnh. Xem trước giữ nguyên contract (`scanEventId: null` cho họ).

**Lệch có chủ đích so với `epics.md`:**
- "Sửa quyền với `memberId` của người có quyền ngoài `scanner` → `404`": người có `checkers.manage` không có route sửa quyền nào; route `PATCH …/members/:memberId` của Story 10.2 là `members.manage` nên họ nhận `403 FORBIDDEN_ROLE` trước khi tới đích. `404` áp cho hai route `…/checkers/:id/revoke|restore`.
- "p95 của route quét không tăng": hoãn sang Story 10.5 theo quyết định của Mason (07/12/2026), ghi ở `deferred-work.md`. Story này không đổi đường quét.
- "Tab Check-in cho Thành viên có `checkers.manage`": api đã cho; web chờ Story 10.4.

**Bảng `checkers`** còn trong DB (không còn trong schema Drizzle, không ai ghi); xóa ở Story 10.5 cùng nhịp hai của migration.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: qua.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api build && pnpm --filter @tickee/api test` -- expected: xanh.
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm --filter @tickee/web exec playwright test` -- expected: xanh.
- `grep -rn "CHECKER_REVOKED" packages/contracts/src apps/api/src apps/web/app apps/web/lib apps/web/components apps/web/e2e apps/web/test` -- expected: không có dòng nào.

**Manual checks (if no CLI):**
- Trên stack local: tạo link soát vé ở tab Check-in; mở link bằng một tài khoản đã là thành viên chỉ có quyền Xem Đơn, bấm "Nhận soát vé" và thấy câu "Nhờ Owner cấp thêm quyền Soát vé."; mở link bằng tài khoản mới, nhận và vào Màn quét.
