---
title: 'Story 10.5-b: Thông báo theo quyền và Rời Sự kiện'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '3d4fb298b14dab5ba1a249a4e9be368dcc1f53f2'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-10-4-dashboard-cho-nguoi-duoc-moi.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Người nhận thông báo vẫn khai báo theo vai (`recipients: [Role.OWNER]`) nên Thành viên Sự kiện có quyền Sửa Sự kiện không nhận email mất quyền Google Sheets của chính Sự kiện mình lo, trong khi banner đó lại hiện cho mọi thành viên có quyền dashboard dù họ không bấm "Kết nối lại" được. Thành viên cũng không thấy các banner cấp BTC đang chặn thao tác của họ, và chưa có cách tự rời một Sự kiện.

**Approach:** `NOTIFICATION_CATALOG` khai báo một quyền cho mỗi loại thông báo; thông báo về một Sự kiện gửi Owner và Thành viên `active` của đúng Sự kiện đó có quyền ấy, đọc qua một read model mới của `event-access`; thông báo cấp BTC chỉ gửi Owner. Banner trạng thái lọc theo cùng luật, cộng ba loại banner cấp BTC đang chặn việc hiện cho thành viên bằng câu chữ dành cho thành viên. Thêm "Rời Sự kiện" ở menu tài khoản, đi qua `flows.revokeEventMember`. Đây là spec con thứ hai của Story 10.5.

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AC Story 10.5 (phần thông báo và rời Sự kiện) trong `epics.md`, FR-2, FR-4, AD-26 (spine :364, :367), AD-30 (:406), AD-34, `EXPERIENCE.md` :59, :348.
- Mỗi mục của `NOTIFICATION_CATALOG` khai báo đúng một quyền (`permission`): quyền cấp Sự kiện thì người nhận là Owner và Thành viên `active` của đúng Sự kiện đó có quyền ấy; quyền cấp BTC thì chỉ Owner. Không còn `recipients: Role[]`.
- Người nhận được tính lúc gửi (không chụp lúc enqueue): thành viên vừa bị thu hồi hoặc vừa mất quyền không nhận.
- Banner (`GET …/notices`) với người không phải Owner: banner của một Sự kiện chỉ hiện khi họ có quyền mà banner đó khai báo ở đúng Sự kiện đó; ba loại banner cấp BTC đang chặn việc (BTC bị khóa, dịch vụ thanh toán tạm ngưng, chưa liên kết tài khoản nhận tiền) hiện cho thành viên có quyền dashboard, bằng câu chữ dành cho thành viên và không có nút xử lý (Mason, 08/12/2026: lệch có chủ đích so với AC); banner Token thấp chỉ Owner.
- Rời Sự kiện đi qua `flows.revokeEventMember` với người thực hiện là chính thành viên: dòng thành `revoked`, `revoked_by` là họ, kèm luật Google Sheets và thu hồi lời mời đang chờ của Story 10.2; audit `event_member.left` (không ghi `event_member.revoked`). Họ không tự vào lại được bằng lời mời hay link soát vé; Owner "Khôi phục" được như mọi dòng `revoked`.
- Rời được ở mọi trạng thái Sự kiện và với mọi tập quyền (kể cả chỉ Soát vé ở Sự kiện đã kết thúc).
- Owner phân biệt được tự rời với bị thu hồi: danh sách thành viên trả cờ `left` cho dòng do chính người đó rời, tab Thành viên hiện "Đã rời" thay cho "Đã thu hồi"; "Khôi phục" giữ nguyên (Mason thêm 08/12/2026, sau review).

**Never:**
- Không thêm loại email mới (email "Kết thúc" sớm, email việc Cần xử lý, email dịch vụ thanh toán tạm ngưng chưa tồn tại; AC chỉ lấy chúng làm ví dụ). Chỉ đổi người nhận của các thông báo đang có.
- Không đổi người nhận của email tài khoản nhận tiền, Token, chuyển quyền Owner (cấp BTC hoặc gửi đích danh).
- Không cho Owner "rời" BTC hay Sự kiện qua đường này (Owner chuyển quyền, Story 10.5-a).
- Không xóa dòng `event_members` khi rời, không cho tự khôi phục.
- Không dọn mô hình cũ (`checkers`, CHECK `members.role`, bảng "ai ở Sự kiện nào"): Story 10.5-c.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Email mất quyền Sheets | Kết nối của Sự kiện A chuyển `auth_revoked` | Email tới Owner và mọi Thành viên `active` của A có `event.edit` (mỗi người một email, có email tài khoản) | Người không có email → bỏ qua |
| Email Sheets, người không liên quan | Thành viên của A không có `event.edit`; thành viên của Sự kiện B; thành viên `revoked` | Không nhận | N/A |
| Email Sheets, quyền đổi trước khi gửi | Thành viên mất `event.edit` hoặc bị thu hồi sau khi job được xếp hàng | Không nhận (tính lại lúc gửi) | N/A |
| Email Token thấp | BTC dưới ngưỡng | Chỉ Owner | N/A |
| Banner Sheets | Thành viên của A có `event.edit` | Thấy `SHEETS_AUTH_REVOKED` của A kèm "Kết nối lại" | N/A |
| Banner Sheets, thiếu quyền | Thành viên của A chỉ `orders.view` | Không thấy | N/A |
| Banner Sự kiện bị khóa | Thành viên của A có một quyền dashboard bất kỳ | Thấy `EVENT_LOCKED` của A; không thấy của B | N/A |
| Banner cấp BTC đang chặn việc | Thành viên có quyền dashboard; BTC bị khóa, hoặc dịch vụ thanh toán tạm ngưng, hoặc chưa liên kết tài khoản nhận tiền | Thấy banner với câu "Nhờ Owner …", không có nút hay link xử lý | N/A |
| Banner Token thấp | Thành viên | Không thấy | N/A |
| Banner, chỉ Soát vé | Thành viên chỉ có quyền `checkin.*` | `403 FORBIDDEN_ROLE` như hiện tại (không có khung dashboard) | N/A |
| Banner, Owner | Owner | Mọi banner như trước story | N/A |
| Rời Sự kiện | Thành viên `active`, xác nhận ở `Dialog` | `204`; dòng `revoked`, `revoked_by` = chính họ; audit `event_member.left`; request kế tiếp ở Sự kiện `403 EVENT_ACCESS_REVOKED` | N/A |
| Rời, là người cấp Sheets | Thành viên đã cấp kết nối Sheets của Sự kiện | Kết nối `auth_revoked` (`grantor_removed`) cùng transaction; lời mời đang chờ của email họ ở Sự kiện bị thu hồi | N/A |
| Rời lần hai | Dòng đã `revoked` | `204`, không ghi gì | N/A |
| Rời, không phải thành viên | Không có dòng ở Sự kiện, Sự kiện lạ, id sai dạng, hoặc là Owner của BTC | Không ghi | `404 NOT_FOUND`, cùng một câu |
| Vào lại sau khi rời | Nhận lời mời email hoặc link soát vé | Không kích hoạt lại | `403 EVENT_ACCESS_REVOKED` |
| Owner khôi phục | Owner bấm "Khôi phục" ở tab Thành viên | `active` với tập quyền cũ | N/A |
| Web sau khi rời | Thành viên rời Sự kiện đang mở | Toast "Đã rời Sự kiện {tên}."; về trang đích (`/btc`); không hiện `Dialog` "Owner đã thu hồi quyền" | N/A |

</frozen-after-approval>

## Code Map

Thông báo:
- `packages/contracts/src/notifications.ts` -- `NotificationSpec` :30-45 (`recipients: readonly Role[]`, comment :33 "Story 10.5 thay bằng một quyền"), `NOTIFICATION_CATALOG` :47-72: `token_below_threshold` và `sheets_auth_revoked`, đều `[Role.OWNER]`. Không có helper. Web không đọc catalog.
- Nơi đọc `recipients`: `apps/api/src/modules/reporting/notices.service.ts:155,163,180,191`; `modules/integration/sheet-revoked-email-jobs.ts:44` (job gốc `sheetsAuthRevokedRecipients` :76-83 gọi `organizer.memberUserIdsOf(db, connection, RECIPIENTS)`; job con kiểm lại người nhận :101); `modules/organizer/token-alert-jobs.ts:48,73-78`; `organizer/token-alert.ts:79`. `organizer/organizer.service.ts:98-111` `memberUserIdsOf` (theo vai).
- `apps/api/module-graph.cjs:7-20` -- `integration` và `reporting` import được `event-access`; `organizer` thì không (đủ cho thông báo cấp BTC chỉ Owner).
- `apps/api/src/modules/event-access/event-members.ts` -- `memberStatusOf` :97, `eventMembersOf` :451 (mọi dòng); chưa có hàm "thành viên `active` của Sự kiện X có quyền P": thêm mới, trả `userId[]`. Email lấy qua `identity.userContacts`.

Banner:
- `apps/api/src/modules/reporting/notices.service.ts` -- `MEMBERS = [Role.OWNER]` :51 làm `audience` mọi notice (comment :47-50 hoãn sang 10.5); mã: `ORGANIZATION_LOCKED`, năm `PAYMENT_SERVICE_SUSPENDED_*`, `PAYOUT_ACCOUNT_NOT_LINKED`, `token_below_threshold` (cấp BTC); `EVENT_LOCKED`, `SHEETS_AUTH_REVOKED` (có `eventId`). Lọc :233 `inEventScope(scope, DASHBOARD_EVENT_PERMISSIONS, eventIdOf(n))`: không `eventId` → người không phải Owner không thấy. Route `notices.controller.ts:14-15` (`DASHBOARD_EVENT_PERMISSIONS`).
- `packages/contracts/src/reporting.ts` -- `StatusNoticeCode` :28-89, `PAYMENT_SERVICE_NOTICE_CODES` :117, schema notice có `audience: z.array(roleSchema).min(1)` :150.
- Web: `apps/web/lib/reporting/status-notices.ts` -- câu `member` đã có cho năm `PAYMENT_SERVICE_SUSPENDED_*` (:54-110) và `PAYOUT_ACCOUNT_NOT_LINKED` (:182), chọn theo viewer :194-202; `SHEETS_AUTH_REVOKED` có "Kết nối lại" (`sheetsReconnect` :127) cho mọi viewer; `ORGANIZATION_LOCKED`, `EVENT_LOCKED` một câu chung. `components/tickee/status-banner-stack.tsx:81-104`. `dashboard-shell.tsx:398` mount stack khi `hasDashboardAccess`.
- Test: `apps/api/test/reporting/notices.test.ts` :70 (NOT_LINKED ẩn với thành viên: đổi), :101, :181 (thành viên của A không thấy banner cấp BTC: đổi), :265.

Rời Sự kiện:
- `apps/api/src/flows/event-members.flow.ts:147` `revokeEventMember(tx, boss, scope, eventId, userId, actorUserId)` → `revokeMemberOfEvent` (audit `event_member.revoked` gắn cứng qua `ACTION_RULES`, `event-members.ts:234-237,525-553`) + `revokeSheetConnectionOfGrantorForEvent` + `revokePendingInvitationsOfUser`. Người gọi phải khóa Sự kiện (`lockEventForCheckerInvite`) và `SheetRevocationQueues.ready()` trước.
- `apps/api/src/platform/audit/audit.ts:239-261` -- có `event_member.joined/revoked/restored/invited/permissions_changed`; chưa có `event_member.left`.
- `apps/api/src/flows/memberships.controller.ts:11-15` (`/v1/me/memberships`, không `@RequirePermission`); khôi phục `event-members.ts:555-583` (không xét `revoked_by`); vào lại bị chặn ở `flows/event-invitation.flow.ts:131-132`, `flows/checker-invite.flow.ts:102,109`.
- Web: `apps/web/components/tickee/account-menu.tsx` (đọc `me` và memberships; không có ngữ cảnh Sự kiện hiện tại), `event-access-revoked-dialog.tsx` + `useEventAccessChanges` (`dashboard-shell.tsx:219`; sau khi tự rời có thể bật `Dialog` sai câu), `lib/organizer/landing.ts`, `apps/web/app/(dashboard)/btc/assigned-events.tsx`.
- `apps/api/test/organizer/isolation.test.ts` -- phân loại route; route mới dưới `/v1/me` nằm ngoài nhánh BTC như `memberships`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/{notifications,reporting}.ts` + test -- `NotificationSpec.permission: Permission` thay `recipients`; `token_below_threshold` → `token.view`, `sheets_auth_revoked` → `event.edit`; notice bỏ `audience: Role[]`, thêm `permission` (quyền cần để thấy) và hằng liệt kê ba nhóm mã cấp BTC hiện cho thành viên (`ORGANIZATION_LOCKED`, `PAYMENT_SERVICE_NOTICE_CODES`, `PAYOUT_ACCOUNT_NOT_LINKED`); contract `leaveEventApiPath(eventId)`.
- [x] `apps/api/src/modules/event-access/{event-members,index}.ts` -- read model `activeMemberUserIdsWithPermission(db, scope, eventId, permission)`; `revokeMemberOfEvent` nhận lý do để ghi `event_member.left` khi người thực hiện là chính thành viên.
- [x] `apps/api/src/modules/integration/sheet-revoked-email-jobs.ts`, `modules/organizer/{token-alert-jobs,token-alert,organizer.service}.ts` -- người nhận email Sheets = Owner + `activeMemberUserIdsWithPermission(…, event.edit)`, khử trùng, tính ở job gốc và kiểm lại ở job con; Token giữ Owner, đọc `permission` từ catalog; bỏ mọi chỗ đọc `recipients`.
- [x] `apps/api/src/modules/reporting/notices.service.ts` -- mỗi notice mang `permission`; lọc người không phải Owner: notice có `eventId` cần quyền đó ở đúng Sự kiện (`EVENT_LOCKED`: một quyền dashboard bất kỳ; `SHEETS_AUTH_REVOKED`: `event.edit`); ba nhóm cấp BTC đang chặn việc hiện khi có quyền dashboard ở ít nhất một Sự kiện; Token không hiện; bỏ comment hoãn.
- [x] `apps/api/src/flows/{event-members.flow,memberships.controller hoặc controller mới,index,flows.module}.ts`, `platform/audit/audit.ts` -- `POST /v1/me/events/:eventId/leave` (đăng nhập, `204`, `no-store`): tìm Sự kiện và dòng của người gọi, khóa Sự kiện, gọi `revokeEventMember` với `actor` = chính họ; không có dòng, Sự kiện lạ, hoặc là Owner → `404 NOT_FOUND`; audit `event_member.left`.
- [x] `apps/api/test/reporting/notices.test.ts`, `test/integration/*` (job email Sheets), `test/organizer/token-alert.test.ts`, mới `test/event-access/leave-event.test.ts`, `test/organizer/isolation.test.ts` -- phủ từng dòng bảng I/O; người nhận tính lại lúc gửi; rời rồi nhận lại lời mời và link đều `403`; Owner khôi phục được; kết nối Sheets của người rời `auth_revoked`.
- [x] `apps/web/lib/reporting/status-notices.ts`, `components/tickee/status-banner-stack.tsx` -- thành viên: ba nhóm banner cấp BTC dùng câu `member`, không nút; `ORGANIZATION_LOCKED` thêm câu cho thành viên ("Nhờ Owner liên hệ Tingee."); "Kết nối lại" chỉ hiện khi người xem có khối `sheets` của Sự kiện đó.
- [x] `apps/web/components/tickee/{account-menu,dashboard-shell}.tsx`, mới `leave-event-dialog.tsx`, `apps/web/lib/organizer/api.ts`, `app/(dashboard)/btc/assigned-events.tsx` -- menu tài khoản: mục "Rời Sự kiện" (một Sự kiện thì rời Sự kiện đó; nhiều Sự kiện thì chọn trong `Dialog`); `Dialog` "Rời Sự kiện {tên}? Bạn sẽ không vào lại được trừ khi Owner khôi phục."; xong thì toast, tải lại memberships, về `/btc`, và `useEventAccessChanges` không bật `Dialog` thu hồi cho lần rời này; Owner không có mục này.
- [x] `apps/web/test/*`, `apps/web/e2e/{status-banners hoặc spec banner hiện có,event-member-dashboard}.spec.ts`, mới `e2e/leave-event.spec.ts`, `e2e-fullstack/event-invitation.spec.ts` (thêm bước người được mời tự rời, Owner khôi phục) -- ca theo bảng I/O nhìn từ web; 320px không cuộn ngang.

**Acceptance Criteria:**
- Given `grep -rn "recipients" packages/contracts/src/notifications.ts apps/api/src/modules`, when chạy sau story, then không còn khai báo người nhận theo vai cho thông báo.
- Given thành viên có `event.edit` ở Sự kiện A, when kết nối Sheets của A mất quyền, then họ nhận đúng một email và thấy banner kèm "Kết nối lại"; thành viên chỉ `orders.view` của A không nhận email và không thấy banner.
- Given thành viên đã rời Sự kiện, when Owner mở tab Thành viên, then dòng của họ ở trạng thái "Đã thu hồi" và "Khôi phục" dùng được.
- Given bộ cách ly của Story 10.1, when chạy, then route mới được phân loại và không route nào khác đổi.

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- Notice mang `permissions: Permission[]` (đủ một trong số đó), không phải một `permission` đơn: `EVENT_LOCKED` cần "một quyền dashboard bất kỳ", một giá trị đơn không diễn đạt được. Giá trị: `ORGANIZATION_LOCKED` → `org.read`; năm mã dịch vụ thanh toán và `PAYOUT_ACCOUNT_NOT_LINKED` → `payout_account.manage`; Token → `token.view` (đọc từ catalog); `EVENT_LOCKED` → `DASHBOARD_EVENT_PERMISSIONS`; `SHEETS_AUTH_REVOKED` → `event.edit` (đọc từ catalog). `NotificationSpec.permission` trong catalog vẫn là một quyền đơn đúng như spec. Hằng ba nhóm cấp BTC: `MEMBER_VISIBLE_ORGANIZATION_NOTICE_CODES`.
- Banner cấp BTC trả cho thành viên bị bỏ `data.tingeePortalUrl` (link "Mua thêm Token" chỉ dùng cho nút của Owner); `data.reason` của `ORGANIZATION_LOCKED` vẫn trả (như `EVENT_LOCKED` trước nay), web hiện "Lý do: … Nhờ Owner liên hệ Tingee.".
- `organizer.memberUserIdsOf(db, scope, roles)` đổi thành `ownerUserIdsOf(db, scope)`. Email Sheets: Owner trước, rồi thành viên theo lúc vào, khử trùng bằng `Set`. Token: `TOKEN_ALERT_PERMISSION: OrgPermission` đọc từ catalog, kiểu chặn lúc biên dịch nếu catalog đổi sang quyền cấp Sự kiện (`organizer` không gọi được `event-access`). `token-alert.ts` không đọc `recipients` nên không đổi.
- Route rời nằm trong `MembershipsController` (`leave`). `lockEventForCheckerInvite` nới kiểu tham số thành `Pick<AccessContext, 'organizationId'>`. Owner có dòng `event_members` lệch ở chính BTC mình vẫn nhận `404` (không ghi). Dòng do Owner thu hồi mà người đó bấm rời: `204`, giữ `revoked_by` của Owner.
- `revokeMemberOfEvent(…, reason = 'revoked' | 'left')`; `left` mà `actorUserId !== userId` thì ném lỗi lập trình. Lời mời đang chờ bị thu hồi khi rời ghi audit `event_invitation.revoked` với actor là người rời.
- Menu tài khoản hiện "Rời Sự kiện" khi memberships có ít nhất một Sự kiện được giao (kể cả tài khoản vừa là Owner BTC khác); nhiều Sự kiện thì `Dialog` chọn sẵn Sự kiện đang mở trên trang nếu có. Rời xong: cập nhật memberships trong cache ngay rồi invalidate, `router.replace('/btc')`.
- Không bật `Dialog` thu hồi cho lần tự rời: `lib/organizer/left-events.ts` giữ dấu phía trình duyệt (đặt trước khi gửi lệnh, gỡ khi lệnh lỗi hoặc memberships lại có Sự kiện); `useEventAccessChanges` bỏ qua Sự kiện có dấu, `useDepartingAfterLeave` giữ khung ở trạng thái đang tải (không gọi `GET /orgs/:orgId`) tới khi sang `/btc`.
- `EventMember.left` (Mason, 08/12/2026): `true` khi dòng `revoked` có `revoked_by` là chính thành viên (tự rời); tab Thành viên hiện nhãn "Đã rời" thay cho "Đã thu hồi", "Khôi phục" giữ nguyên.
- `apps/web/app/(dashboard)/btc/assigned-events.tsx` không cần sửa: danh sách đọc memberships nên tự bỏ Sự kiện vừa rời.

**Test đổi kỳ vọng ngoài danh sách task** (đều do banner cấp BTC nay hiện cho thành viên, hoặc `audience` → `permissions`): `apps/api/test/organizer/{payment-service,payout-account}.test.ts`, `test/admin/moderation.test.ts`, `test/organizer/isolation.test.ts` (lượt 1b: thành viên nay thấy `PAYOUT_ACCOUNT_NOT_LINKED`), `packages/contracts/test/{admin-reporting,google-sheets,token,organizer}.test.ts`, `apps/web/e2e/organizer-mock.ts`.

**Chưa làm / còn lệch:**
- `deferred-work.md` chưa cập nhật (hai mục hoãn từ 10.1/10.4 đã làm ở đây).
- Ca hoãn từ 10.4 "luồng SSE mở lại khi quyền đổi" vẫn chưa có test.
- Kiểm thủ công (08/12/2026): Trên stack local: thành viên được mời bấm "Rời Sự kiện" ở menu tài khoản, xác nhận, về trang đích; mở lại link lời mời cũ thấy không vào lại được; Owner bấm "Khôi phục" ở tab Thành viên và người đó vào lại được — đạt. Agent kiểm bằng `pnpm test:e2e:fullstack` sau các bản sửa của review (api, worker, Mailpit thật; 9 qua, 1 bỏ qua có chủ ý): `e2e-fullstack/event-invitation.spec.ts` đi đủ các bước, gồm nhãn "Đã rời" ở tab Thành viên.
- Sau lượt patch, người điều phối sửa một test: ca "lệnh rời đang chạy: Esc không đóng Dialog…" ở `e2e/leave-event.spec.ts` bấm lần hai vào nút đang gửi nên Playwright chờ nút sẵn sàng tới hết giờ trên `android-chromium` (đỏ 4/5 lượt); đổi sang bấm cưỡng bức, chạy lại 120/120.

## Spec Change Log

## Review Triage Log

Lượt 1 (08/12/2026), ba lớp: blind-hunter (17), edge-case-hunter (19), verification-gap (2 gap + 4 phát hiện khác). Một mục cần ý Mason đã hỏi trực tiếp và làm như patch. Phát hiện trùng giữa các lớp ghi chung một dòng.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|-----------|---------|------------|-------|
| 1 | Owner không phân biệt được tự rời với bị thu hồi | medium | `EventMemberList` không có dấu; tab hiện "Đã thu hồi" cho cả hai. | Mason chọn hiện "Đã rời". Patch: cờ `left` + nhãn + test. |
| 2 | Chân email mất quyền Sheets vẫn ghi người nhận là Owner | medium | `sheet-revoked-email.ts` không nằm trong diff; email giờ gửi cả thành viên. | Patch + test. |
| 3 | Rời Sự kiện chạy đua với nhận quyền Owner: dòng bị xóa giữa chừng mà vẫn `204`; đọc dòng không khóa (hai phát hiện) | low | `revokeEventMember` trả `false` không được xét. | Patch: đọc `lock: 'share'`, `false` → `404`. Nhánh `404` này chưa có test (không dựng được chen ngang khi đã có khóa). |
| 4 | Dữ liệu banner gửi thành viên lọc bằng danh sách cấm một khóa; notice gắn Sự kiện không có quyền cấp Sự kiện bị ẩn ngầm (hai lớp) | low | `OWNER_ACTION_DATA_KEYS = ['tingeePortalUrl']`. | Patch: danh sách cho phép (`reason`), nhánh ẩn tường minh. |
| 5 | Catalog không thật sự quyết định người nhận: job Token ghi cứng vai Owner, `notificationEventPermission` không có nơi gọi (ba lớp) | low | Đúng. | Patch: hai job đi qua một đường theo quyền của catalog. |
| 6 | Dấu "vừa tự rời" không xóa khi đăng xuất (hai lớp) | medium | `left-events.ts` là `Set` cấp mô-đun. | Patch: xóa ở `useSignOut` + test. |
| 7 | Rời đã ghi ở server nhưng mất phản hồi: bỏ dấu, lần sau hiện "Owner đã thu hồi quyền" (hai lớp) | low | `onError` gọi `unmarkEventLeft` vô điều kiện. | Patch: tải lại memberships rồi mới quyết định; e2e. |
| 8 | Hộp thoại đóng được khi request đang chạy, mở lại gửi lần hai (hai lớp) | low | `onOpenChange` không chặn. | Patch + e2e. |
| 9 | Hộp thoại kẹt khi Sự kiện đã chọn biến mất lúc đang mở | low | Đúng. | Patch (chưa có test). |
| 10 | Hộp xác nhận không nêu hậu quả Google Sheets, không nêu tên BTC khi chỉ có một Sự kiện | low | Đúng. | Patch + e2e. |
| 11 | `ul role="radiogroup"` sai ARIA | low | Đúng. | Patch. |
| 12 | `[].every(...)` đúng với danh sách rỗng, có thể chặn `Dialog` thu hồi thật (hai lớp) | low | Đúng. | Patch. |
| 13 | `useDepartingAfterLeave` không có lối thoát khi điều hướng không tới (hai lớp) | low | Đúng. | Patch: sau 5 giây điều hướng cứng (chưa có test). |
| 14 | Thiếu test: dấu được xóa sau lần rời lỗi | medium | Gap của lớp verification-gap. | Patch: e2e. |
| 15 | Thiếu test: nhánh hai Sự kiện cùng BTC trên mạng chậm | medium | Gap. | Patch: e2e. |
| 16 | Tiêu đề test ghi "(khử trùng)" nhưng không có người nhận trùng | low | Đúng. | Patch: thêm Owner có dòng `event.edit`. |
| 17 | Câu chữ cũ: doc `lockEventForCheckerInvite`, "theo vai", nhãn `grantor_removed` "đã rời BTC" | low | Đúng. | Patch. |
| 18 | Không báo cho Owner (email, notice) khi có người rời | low | Spec cấm thêm loại email mới; mục 1 cho Owner thấy ở tab Thành viên. | Bác. |
| 19 | `permissions` trên notice là mảng, và notice cấp BTC gửi thành viên mang quyền cấp BTC họ không giữ (hai lớp) | low | `EVENT_LOCKED` cần "một quyền dashboard bất kỳ" nên một giá trị không đủ; web không dùng trường này để ẩn. Ghi ở Implementation Notes. | Bác. |
| 20 | Người vừa được cấp `event.edit` sau khi job gốc chia người nhận không nhận email | low | Đúng; họ vẫn thấy banner. Bảng I/O chỉ đòi không gửi cho người mất quyền. | Bác. |
| 21 | Thành viên của Sự kiện đã kết thúc/hủy vẫn nhận email Sheets và thấy banner cấp BTC | low | Sau khi kết thúc vẫn có người xem Đơn và xử lý hoàn tiền; không gây sai. | Bác. |
| 22 | Bỏ `audience`, thêm `permissions` bắt buộc: lệch phiên bản web/api khi triển khai | low | Chưa có production. | Bác. |
| 23 | Thành viên chỉ `orders.view` không còn thấy banner Sheets | false | Đúng bảng I/O. | Bác. |
| 24 | Route rời không giới hạn tần suất, không `Idempotency-Key`, lệch thời gian giữa id lạ và id thật; không có "hoàn tác" | low | Lệnh idempotent theo trạng thái; id Sự kiện là UUID không đoán được; Owner khôi phục được. | Bác. |
| 25 | Không có test chạy đua rời với thu hồi, khôi phục, sửa quyền | low | Các lệnh đó cùng khóa dòng Sự kiện `FOR UPDATE` như lệnh rời. | Bác. |
| 26 | Nhánh `hasDashboard` trong `visibleTo` không tới được qua HTTP; nhánh `reason === 'left' && actor !== user` không có test | low | Phòng thủ; một nơi gọi duy nhất. | Bác. |

## Design Notes

**Route rời Sự kiện nằm dưới `/v1/me`**, không dưới `/v1/orgs/:orgId/events/:eventId`: guard nhánh Sự kiện chặn người chỉ có quyền Soát vé khi Sự kiện đã kết thúc hoặc hủy (AD-14), mà rời phải làm được ở mọi trạng thái. Handler tự tra dòng của người gọi; mọi trường hợp không có dòng trả cùng một `404`.

**Lệch có chủ đích so với `epics.md`:**
- "Thành viên Sự kiện không thấy banner cấp BTC": ba nhóm đang chặn việc vẫn hiện, câu cho thành viên (quyết định của Mason ở trên).
- "Thông báo Kết thúc sớm, việc Cần xử lý": chưa có email nào như vậy; story không tạo mới. Khi có, mỗi loại thêm một mục catalog với quyền tương ứng (`event.lifecycle`, `review_queue.handle`) là đủ.
- Email "Tài khoản nhận tiền của Sự kiện đổi" có `eventId` nhưng là việc của tài khoản nhận tiền: giữ chỉ Owner.

**Mục hoãn làm ở đây:** thông báo cấp BTC cho thành viên và lọc `SHEETS_AUTH_REVOKED` theo `event.edit` (từ 10.1/10.4).

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: qua, không vòng.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api build && pnpm --filter @tickee/api test` -- expected: xanh.
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm test:e2e` -- expected: xanh.
- `pnpm test:e2e:fullstack` -- expected: xanh.

**Manual checks (if no CLI):**
- Trên stack local: thành viên được mời bấm "Rời Sự kiện" ở menu tài khoản, xác nhận, về trang đích; mở lại link lời mời cũ thấy không vào lại được; Owner bấm "Khôi phục" ở tab Thành viên và người đó vào lại được.
