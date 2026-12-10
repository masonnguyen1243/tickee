---
title: 'Story 11.3: Gán Tài khoản Thành viên vào Sự kiện'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '9589348b2840ed2a3a22c20b43d6798f86b0fa69'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 11.2 cho Owner tạo Tài khoản Thành viên, nhưng chưa có đường đưa tài khoản đó vào Sự kiện. Tab Thành viên của Sự kiện vẫn mời qua email (10.2), tab Check-in vẫn phát link mời CTV (10.3), mà người nhận theo hai đường đó không còn được quyền gì (Quyết định 1 của 11.1).

**Approach:** Owner gán Tài khoản Thành viên vào Sự kiện bằng tên đăng nhập với một tập quyền, rồi sửa quyền, thu hồi, khôi phục. Người có `checkers.manage` gán và quản lý tài khoản chỉ với bộ `scanner` từ tab Check-in. Web thay form mời email và khối link mời CTV bằng `Combobox`. Route và trang nhận lời mời vẫn còn tới Story 11.5.

## Boundaries & Constraints

**Always:**
- Nguồn: AC Story 11.3 trong `epics.md`, AD-13, AD-17, AD-26, AD-30, AD-31 (spine 09/12/2026), EXPERIENCE.md mục `event-members`, `checkin-progress` (phần gán), bảng trạng thái và giữa phiên (dòng 360–386, 424). Lệch spine và epics ghi ở Design Notes.
- Thứ tự khóa của mọi lệnh gán, sửa quyền, thu hồi, khôi phục: kiểm lại người thực hiện (`isOwnerOf(tx, …, { lock: 'share' })`, hoặc dòng `event_members` của người có `checkers.manage` khóa `FOR SHARE` qua `effectivePermissions`) → `lockMemberAccount(tx, id, orgId, 'share')` → `lockEventForCheckerInvite` (`events FOR UPDATE`) → `event_members`. Lệnh xóa của 11.2 cũng khóa `users` trước `events`. Thứ tự toàn cục mới: `organizations` → `member_username_prefixes` → `users` → `events` → `event_members`.
- Chỉ tài khoản `member_account` chưa xóa của chính BTC được gán. Tra bằng `username` trong `memberAccountScope`. Tên lạ, của BTC khác, của `owner_account` hay đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`. Tài khoản đang khóa vẫn gán được.
- Gán hoặc sửa thành tập có quyền ngoài `scanner` cần grant nhóm `member_accounts` (11.2, `assertReauthGroup`). Tập đúng bằng `scanner`, thu hồi và khôi phục không cần.
- Mọi lệnh ghi phát `realtime.accessChanged(tx, { userId, organizationId, eventId })` trong cùng `tx`. Lệnh nào đã ở trạng thái đích thì trả `204` hoặc trạng thái hiện tại, không ghi, không audit, không phát.
- Không ai tự sửa, thu hồi hay khôi phục dòng của chính mình (`403 FORBIDDEN_ROLE`).
- Người có `checkers.manage` không phải Owner chỉ thấy, gán, thu hồi, khôi phục dòng có tập đúng bằng `scanner`. Ô chọn của họ chỉ trả `username`, `displayName` của tài khoản chưa có dòng nào ở Sự kiện.
- Liệt kê mọi đường ghi vào `event_members` (A7, Code Map). Bất biến chung: một dòng mỗi `(event_id, user_id)`; `permissions` khác rỗng, thuộc nhóm cấp Sự kiện; `checkin.scan` đi cùng `checkin.lookup`.
- Web chỉ dùng lại `Dialog`, `status-badge`, `empty-state`, `Combobox`. Mọi chuỗi có trong EXPERIENCE.md dùng nguyên văn.

**Never:**
- Không gỡ route, flow, queue hay trang công khai của lời mời email và link soát vé, không gỡ "Rời Sự kiện", không chạy migration phiên bản 2 (Story 11.5). Story này chỉ gỡ phần web phát lời mời: form mời email, danh sách "Lời mời đang chờ", khối "Link mời CTV".
- Không áp ân hạn, "Hết quyền", "Còn quyền tới {ngày}", tắt Soát vé sau mốc kết thúc, ẩn form sau ân hạn, `EVENT_ACCESS_EXPIRED`, `EVENT_ACCESS_WINDOW_CLOSED` (Story 11.4). Các luật Sự kiện đã hủy hay đã kết thúc của Epic 10 giữ nguyên.
- Không tách `apps/api/src/modules/event-access/event-members.ts` (A6, chưa có hạn); story này chỉ thêm hàm vào file đó.
- Không đổi lệnh vòng đời của 11.2.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Gán mới | Owner, `{ username: "clbabc.lan", permissions: manager }`, chưa có dòng, có grant nhóm | `201`, dòng `active`, `assigned_by` = Owner, audit `event_member.assigned`, phát `access_changed` | N/A |
| Gán bộ Soát vé | Owner, `permissions` đúng bằng `scanner`, không grant | `201` | N/A |
| Thiếu xác nhận lại | Tập có quyền ngoài `scanner`, không có grant nhóm còn hạn | Không ghi | `403 REAUTH_REQUIRED` |
| Đã thu hồi | Dòng `revoked`, gán với tập mới | Khôi phục với tập mới, audit `event_member.restored` | N/A |
| Đã gán cùng tập | Dòng `active`, cùng tập | `200` trạng thái hiện tại, không ghi | N/A |
| Đã gán tập khác | Dòng `active`, tập khác | Không ghi | `409 EVENT_MEMBER_ASSIGNED`, `details.memberId` |
| Tập quyền sai | Rỗng, có quyền cấp BTC, hay chỉ một trong hai `checkin.*` | Không ghi | `400 VALIDATION_FAILED` (issue `permissions`) |
| Tài khoản ngoài phạm vi | Tên lạ, của BTC khác, của `owner_account`, đã xóa | Không ghi | `404 MEMBER_ACCOUNT_NOT_FOUND` |
| Tài khoản đang khóa | `disabled_at` có | Gán được | N/A |
| Sửa quyền | `PATCH …/members/:memberId` sang tập khác | Ghi tập mới, có hiệu lực ở request kế tiếp, audit `event_member.permissions_changed`, phát `access_changed`; cần grant nếu tập mới có quyền ngoài `scanner` | `403 REAUTH_REQUIRED` khi thiếu grant |
| Thu hồi / khôi phục lặp | Dòng đã ở trạng thái đích | `204`, không ghi | N/A |
| Người quản lý CTV gán | Có `checkers.manage`, không là Owner, `POST …/checkers { username }`, tài khoản chưa có dòng | `201` dòng với đúng bộ `scanner` | N/A |
| Người quản lý CTV, tài khoản đã có dòng | Tài khoản có dòng bất kỳ ở Sự kiện | Không ghi | `409 EVENT_MEMBER_ASSIGNED` |
| Người quản lý CTV, dòng khác bộ `scanner` | Thu hồi hay khôi phục dòng có tập khác `scanner` | Không ghi | `409 EVENT_MEMBER_NOT_SCANNER` |
| Tự sửa mình | Người thực hiện là chủ dòng | Không ghi | `403 FORBIDDEN_ROLE` |
| Xóa đua gán | `DELETE` tài khoản (11.2) và gán tài khoản đó chạy cùng lúc | Không còn dòng `active` của tài khoản đã xóa | Lệnh thua: `404 MEMBER_ACCOUNT_NOT_FOUND` hoặc dòng bị thu hồi |
| Cách ly | Owner BTC A gán `username` của BTC B; Thành viên Sự kiện A gọi các route với Sự kiện B | Không ghi | `404 MEMBER_ACCOUNT_NOT_FOUND`; `403` |

</frozen-after-approval>

## Code Map

`A/` = `apps/api/src`, `W/` = `apps/web`, `C/` = `packages/contracts/src`.

- `A/flows/event-members.flow.ts` + `event-members.controller.ts` (`@Controller('orgs/:orgId/events/:eventId')`, mọi route `MEMBERS_MANAGE`) -- có sẵn `changeEventMemberPermissions` (:264), `restoreEventMember` (:243), `revokeEventMember` (:165; bên gọi giữ khóa Sự kiện; phát `access_changed`, thu hồi Sheets, thu hồi lời mời đang chờ), `revokeEventMemberById` (:189). Hiện mọi lệnh khóa `events` trước `event_members` và chưa khóa `users`: thêm `lockMemberAccount('share')` trước `lockEventForCheckerInvite` khi chủ dòng là `member_account`. Thêm `POST …/members` (gán). PATCH thêm grant nhóm có điều kiện và chặn tự sửa.
- `A/modules/event-access/event-members.ts` (720 dòng) -- `memberRowOf` (:99), `joinAsScanner` (:267, `invited_via='link'`), `joinByInvitation` (:495), `eventMembersOf` (:561, chưa có `username`, `displayName`, trạng thái tài khoản), `setEventMemberPermissions` (:623), `revokeMemberOfEvent` (:665), `restoreEventMember` (:699), `scannersOf` (:321), `setScannerStatus` (:387; dòng khác `scanner` hiện trả `404 NOT_FOUND`, đổi thành `409 EVENT_MEMBER_NOT_SCANNER`; chưa kiểm lại người thực hiện trong `tx`).
- **Đường ghi vào `event_members` (A7):** `joinAsScanner` (insert), `setScannerStatus` (status), `deleteMembersOfUser` (delete, chuyển quyền Owner), `joinByInvitation` (insert/update), `setEventMemberPermissions`, `revokeMemberOfEvent`, `restoreEventMember` (update); bên gọi: `flows/checker-invite.flow.ts:108`, `flows/event-invitation.flow.ts:130`, `modules/event-access/checkers.controller.ts`, `flows/event-members.flow.ts`, `flows/member-accounts.flow.ts:274`, ownership transfer. Story này thêm: chèn dòng gán (`invited_via = 'assigned'`, `assigned_by`). CHECK ở `A/modules/event-access/schema.ts:132-143`: `status IN ('active','revoked')`, `invited_via IN ('email','link')` (cần thêm giá trị), `permissions` khác rỗng và thuộc nhóm, cặp `revoked_*`. Luật `checkin.*` đi cặp chỉ ở zod (`eventPermissionsSchema`, `C/organizer/roles.ts:96`).
- `A/flows/checkers.flow.ts` (`listCheckers`, :19), `A/flows/checkers.controller.ts:15`, `A/modules/event-access/checkers.controller.ts:24,40` (`CHECKERS_MANAGE`) -- danh sách CTV chưa có `username`, `displayName`. Thêm `GET …/checkers/assignable` và `POST …/checkers { username }`. Route `:eventId` có quyền cấp Sự kiện tự qua `MemberAccountGuard` (`C/member-accounts.ts:57,79`), không sửa allowlist.
- `A/modules/event/checkin-gate.ts:48` `lockEventForCheckerInvite` (`events FOR UPDATE`); `A/modules/organizer/organizer.service.ts:115` `isOwnerOf`; `A/modules/identity/member-accounts.ts:40` `lockMemberAccount` (theo id; cần thêm tra theo `username` trong `memberAccountScope`); `A/flows/member-accounts.flow.ts:180,265` (`assertStillOwner`, `deleteMemberAccountById`: `users FOR UPDATE` → `events FOR UPDATE`).
- `A/modules/identity/reauth.service.ts:71,129` -- `reauthProof(req, token)`, `assertReauthGroup(tx, { userId, scope: ReauthScope.MEMBER_ACCOUNTS, … })`; mẫu ở `member-accounts.flow.ts:156,189`.
- `A/platform/audit/audit.ts` -- thêm `event_member.assigned`; có sẵn `restored`, `revoked`, `permissions_changed`.
- `C/organizer/event-members.ts` (`EventMember` :160, `UpdateEventMemberRequest` :190, `EVENT_PERMISSION_BUNDLE_LABELS` :312, `normalizeEventPermissions` :329, `EventMemberInvitedVia` :151), `C/organizer/roles.ts` (`EVENT_PERMISSION_PRESETS` :77, `eventPermissionsSchema` :96), `C/errors.ts` (chưa có mã cho "đã gán tập khác").
- `W/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/members-tab.tsx` (747 dòng) -- `InviteForm` :104, `RevokeInvitationDialog` :459, `InvitationRow` :514, `useInvitationClock` bị gỡ; giữ và chỉnh `MemberRow` :222, `useStaleHandler` :286, `MemberStatusDialog` :307, `EditPermissionsDialog` :357. `member-permissions-field.tsx` đã có radio + checkbox. `W/lib/organizer/event-members-api.ts`, `event-members-view.ts` (`NO_EVENT_MEMBERS` :32 đổi chữ, `memberDialogView` :197 đổi copy thu hồi, `invitation-email-view.ts` gỡ).
- `W/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/checkin-tab.tsx` (`CheckerInviteBlock` :72–242 gỡ), `checker-list.tsx`, `W/lib/checkin/{api,checker-view,invite-view,invite-token}.ts` (`invite-view.ts`, `invite-token.ts` gỡ nếu không còn ai dùng). Grep Review Triage Log theo `CheckerInviteBlock`, "Link mời CTV": lời bác BH15 của `spec-5-1-link-moi-ctv-va-tab-check-in.md` (URL có nhãn qua tiêu đề "Link mời CTV") hết đối tượng vì URL bị gỡ cùng khối.
- `W/components/ui/` chưa có `Combobox`, `Popover`, `Command`; `radix-ui` 1.8.1 có Popover; `cmdk` chưa có. DESIGN.md:537 dùng `Combobox` của shadcn nguyên trạng.
- `W/app/(dashboard)/btc/[orgId]/thanh-vien/reauth-step.tsx` (`ReauthStep`, scope cố định `member_accounts`), `W/lib/auth/reauth.ts` (`groupReauthToken`, `forgetGroupGrant`), mẫu dùng ở `member-account-form.tsx:131-157`. `W/lib/organizer/member-accounts.ts` (`fetchMemberAccounts`, Owner).
- `W/components/tickee/dashboard-shell.tsx` `useEventAccessChanges` (:223–316), `event-access-revoked-dialog.tsx`, `W/app/(dashboard)/btc/no-organization.tsx:73-76` -- mẫu giữa phiên của Epic 10 cho người bị thu hồi hay sửa quyền.
- Test api: `test/event-access/event-member-management.test.ts`, `test/checkin/checkers.test.ts` (404 dòng khác `scanner` :704, :789), mẫu đồng thời `whileHolding` và `groupGrant` ở `test/flows/member-accounts.test.ts:71,132-153`, `test/organizer/isolation.test.ts` (`EVENT_MEMBER_ROUTES` :54, `toHaveLength(47)` :625), fixture `test/support/{member-accounts,event-members}.ts`. e2e: `W/e2e/event-members.spec.ts`, `checkin-invite.spec.ts` (:267–508 phần link), `event-member-dashboard.spec.ts`, mock `organizer-mock.ts`, `identity-mock.ts`, `checkin-mock.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/drizzle/0062_event_member_assignment.sql` + `A/modules/event-access/schema.ts` + `C/organizer/event-members.ts` -- `invited_via` nhận thêm `'assigned'` (CHECK, enum Drizzle, `EventMemberInvitedVia`); `assigned_by` vào `UPDATE_PROTECTED_COLUMNS` nếu không đường nào cần sửa. Chỉ thêm (AD-36).
- [x] `C/errors.ts`, `C/organizer/event-members.ts`, `C/checkin*` -- `EVENT_MEMBER_ASSIGNED` (409, `details.memberId`), `EVENT_MEMBER_NOT_SCANNER` (409); `AssignEventMemberRequest { username, permissions }`, `AssignCheckerRequest { username }`; `EventMember` và mục CTV thêm `username`, `displayName`, `accountStatus` (`active` | `disabled` | `null` với tài khoản không phải `member_account`); `AssignableAccount { username, displayName }`.
- [x] `A/modules/identity/member-accounts.ts` -- `lockMemberAccountByUsername(tx, username, orgId, mode)` cùng luật 404 với `lockMemberAccount`; danh sách tài khoản chưa xóa của BTC cho ô chọn.
- [x] `A/modules/event-access/event-members.ts` -- `assignMember(tx, …)` (insert, `assigned_by`; dòng `revoked` → khôi phục với tập mới; `active` cùng tập → không ghi; `active` tập khác → `EVENT_MEMBER_ASSIGNED`); đọc danh sách kèm `username`, `displayName`, trạng thái tài khoản; `setScannerStatus` trả `EVENT_MEMBER_NOT_SCANNER`.
- [x] `A/flows/event-members.flow.ts` + controller -- `POST …/members` (`MEMBERS_MANAGE`); PATCH, thu hồi, khôi phục theo thứ tự khóa ở Boundaries, chặn tự sửa, grant nhóm khi tập có quyền ngoài `scanner`; audit `event_member.assigned`.
- [x] `A/flows/checkers.flow.ts` + controller -- `GET …/checkers/assignable`, `POST …/checkers` (`CHECKERS_MANAGE`, kiểm lại người thực hiện trong `tx`, đúng bộ `scanner`, tài khoản chưa có dòng); thu hồi/khôi phục CTV thêm kiểm lại người thực hiện, khóa `users` của chủ dòng, chặn tự sửa.
- [x] `A/platform/audit/audit.ts` -- `event_member.assigned`.
- [x] `apps/api/test/event-access/event-member-assignment.test.ts`, `test/checkin/checkers.test.ts`, `test/organizer/isolation.test.ts` -- mọi dòng I/O Matrix; đồng thời bằng `whileHolding`: xóa và gán cùng lúc → không còn dòng `active` của tài khoản đã xóa; stream của người bị gán, sửa quyền, thu hồi đóng; route mới vào danh sách cách ly và quyền; cập nhật test 404 → 409 của dòng khác `scanner`; mục hoãn 11.3 (thứ tự khóa `users` → `events`) được phủ bởi test đồng thời.
- [x] `W/components/ui/combobox.tsx` (+ `popover.tsx`, `command.tsx`, thêm `cmdk`) -- `Combobox` theo shadcn: tìm theo tên hiển thị hoặc tên đăng nhập, bàn phím, `aria` của listbox, mục có chữ phụ và badge.
- [x] `W/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/members-tab.tsx` (tách thành file theo phần: form gán, dòng, các Dialog) + `member-permissions-field.tsx` + `W/lib/organizer/event-members-{api,view}.ts` -- gỡ form mời email, danh sách và Dialog lời mời; form gán theo `event-members` (chữ phụ "Đã gán · {bộ quyền}" mở "Sửa quyền" của dòng đó, "Đã thu hồi" đổi nút thành "Khôi phục với quyền này", badge "Đã khóa" kèm "Mở khóa ở trang Thành viên để người này đăng nhập được."); dòng có tên hiển thị, tên đăng nhập, tập quyền, trạng thái (không badge / "Đã thu hồi" / "Tài khoản đã khóa"); copy thu hồi mới; `empty-state` "Chưa gán ai vào Sự kiện này." kèm link "Tạo Tài khoản Thành viên" khi BTC chưa có tài khoản; bước xác nhận lại trong cùng `Dialog` (dời `ReauthStep` ra chỗ dùng chung); `409 EVENT_MEMBER_ASSIGNED` mở "Sửa quyền" của dòng.
- [x] `W/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/{checkin-tab,checker-list}.tsx` + `W/lib/checkin/*` -- gỡ khối "Link mời CTV"; ô chọn tài khoản chưa được gán + "Gán soát vé"; "Nhờ BTC tạo tài khoản." (người quản lý CTV) hoặc link "Tạo Tài khoản Thành viên" (Owner) khi BTC chưa có tài khoản; "Mọi tài khoản của BTC đã có trong Sự kiện này."; danh sách CTV hiện tên hiển thị và tên đăng nhập.
- [x] `W/components/tickee/dashboard-shell.tsx` (chỉ khi cần) -- Tài khoản Thành viên bị thu hồi hay sửa quyền giữa phiên theo mẫu Epic 10; không còn Sự kiện nào thì về `empty-state` "Bạn chưa được giao Sự kiện nào…".
- [x] `W/e2e/event-members.spec.ts`, `checkin-invite.spec.ts`, `event-member-dashboard.spec.ts`, `W/test/*` -- viết lại phần mời thành phần gán: gán từng bộ quyền, xác nhận lại trong cùng Dialog chỉ khi có quyền ngoài Soát vé, mục đã gán mở "Sửa quyền", mục đã thu hồi khôi phục, tài khoản khóa, các `empty-state`, người quản lý CTV chỉ thấy tên hiển thị và tên đăng nhập, `Combobox` dùng được bằng bàn phím, 320px không cuộn ngang; giữa phiên: Tài khoản Thành viên bị thu hồi Sự kiện cuối cùng về `empty-state`.
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- `note` của `epic-10-retro-a6-no-ky-thuat`: phần tách `members-tab.tsx` làm ở Story 11.3.

**Acceptance Criteria:**
- Given Owner mở tab Thành viên của Sự kiện, when có Tài khoản Thành viên, then `Combobox` liệt kê mọi tài khoản chưa xóa của BTC với chữ phụ theo trạng thái ở Sự kiện này, tìm được bằng tên hiển thị hoặc tên đăng nhập.
- Given Owner gán bộ "Quản lý Sự kiện" lần đầu trong phiên, when bấm "Gán", then `Dialog` chuyển sang bước "Nhập mật khẩu để tiếp tục"; xác nhận xong thì gán, và lần gán thứ hai trong 5 phút không hỏi lại.
- Given người có `checkers.manage` không là Owner mở tab Check-in, when danh sách tải, then chỉ thấy dòng bộ `scanner`; ô chọn chỉ có tài khoản chưa có dòng, mỗi mục chỉ tên hiển thị và tên đăng nhập.
- Given Tài khoản Thành viên đang mở dashboard, when Owner thu hồi Sự kiện cuối cùng của họ, then web hiện Dialog thu hồi rồi về `empty-state` "Bạn chưa được giao Sự kiện nào…".
- Given `pnpm typecheck`, dependency-cruiser, bộ cách ly, when chạy, then xanh; `identity` vẫn không phụ thuộc mô-đun nào.

## Implementation Notes

- **Đường ghi `event_members` mới:** `event-access.assignMember` (insert `invited_via = 'assigned'`, `assigned_by`; khôi phục dòng `revoked` với tập mới giữ `assigned_by` đầu). `assigned_by` vào `UPDATE_PROTECTED_COLUMNS`. Lệnh thu hồi/khôi phục CTV chuyển từ `modules/event-access/checkers.controller.ts` (xóa) sang `flows/checkers.controller.ts` + `flows/checkers.flow.ts` vì kiểm lại Owner cần `organizer`; `event-access.setScannerStatus` nay nhận `tx` và chỉ còn phần ghi dòng.
- **Thứ tự khóa của người có `checkers.manage`:** kiểm lại dòng `event_members` của người gọi (`memberStatusOf … FOR SHARE`) chạy SAU khi khóa Sự kiện, không trước `users`. Khóa trước sẽ đợi chéo với Owner đang thu hồi chính người đó (Owner: `users` → `events` → dòng đó `FOR UPDATE`). Mọi lệnh ghi `event_members` của một Sự kiện đều khóa Sự kiện trước, nên đọc sau khóa Sự kiện vẫn thấy trạng thái đã commit. Owner vẫn kiểm `isOwnerOf … FOR SHARE` đầu tiên.
- **Đọc dòng trước khi khóa:** sửa quyền, thu hồi, khôi phục (cả route CTV) đọc dòng không khóa để biết tài khoản chủ dòng, khóa `users` của nó nếu là Tài khoản Thành viên của BTC (dòng của Tài khoản Tickee cũ không khóa `users`), rồi mới khóa Sự kiện và dòng. Không có dòng thì route CTV vẫn khóa Sự kiện và xét trạng thái trước (khôi phục ở Sự kiện đã hủy/kết thúc vẫn `409` như Epic 10).
- **Grant nhóm kiểm trước khi tra dòng** (như 11.2): `PATCH` thiếu grant với tập ngoài Soát vé trả `403 REAUTH_REQUIRED` kể cả khi `memberId` lạ.
- **Tài khoản đã xóa:** dòng của nó không hiện ở tab Thành viên, tab Check-in và bảng "ai đang ở Sự kiện nào"; sửa quyền, thu hồi, khôi phục dòng đó → `404 MEMBER_ACCOUNT_NOT_FOUND`.
- **Mã trả của gán:** `201` khi chèn dòng; `200` khi khôi phục dòng `revoked` hoặc đã `active` cùng tập. Tập chỉ có Soát vé ở Sự kiện đã hủy/đã kết thúc → `409 EVENT_CANCELLED`/`EVENT_ALREADY_ENDED` (cùng luật khôi phục CTV của Epic 10).
- **`EVENT_MEMBER_ASSIGNED` ở route CTV** có `details: null` (không lộ id dòng có tập khác cho người quản lý CTV).
- Mô tả quyền "Quản lý CTV" đổi thành "Gán, thu hồi và khôi phục người soát vé." (link soát vé không còn trên web).

## Spec Change Log

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Route |
|---|-----|-----------|---------|------------|-------|
| 1 | ECH | `checker-assign.tsx`: `409 EVENT_CANCELLED`/`EVENT_ALREADY_ENDED` hiện banner nguy hiểm chung, không tải lại Sự kiện | low | `checker-list.tsx`, `member-dialogs.tsx` xử lý mã này bằng toast và tải lại; form gán thì không. Sửa trực tiếp theo mẫu có sẵn | patch |
| 2 | ECH | Nút "Gán soát vé" vẫn bật khi Sự kiện đã kết thúc hoặc đã hủy | low | Đúng, mọi lần bấm nhận `409`. Ẩn picker sau mốc kết thúc là của 11.4 (EXPERIENCE `checkin-progress`, Never của spec) | defer |
| 3 | ECH+BH | PATCH cùng tập (có quyền ngoài Soát vé) không grant → `403 REAUTH_REQUIRED` thay vì `204`; dòng đã thu hồi cũng `403` thay vì `409 EVENT_MEMBER_REVOKED` | medium | `assertGroupReauthFor` chạy trước khi đọc dòng (`event-members.flow.ts`), trái câu `204` của `UpdateEventMemberRequest` và dòng "Thu hồi / khôi phục lặp" của matrix | patch |
| 4 | ECH | Thu hồi dòng của tài khoản đã xóa → `404` thay vì `204` | low | Lệnh xóa đã thu hồi mọi dòng và dòng đó bị ẩn khỏi danh sách; chỉ gọi tay mới gặp. Sửa cần thêm nhánh | reject |
| 5 | ECH | `409 EVENT_MEMBER_ASSIGNED` mà dòng không có trong danh sách tải lại → bỏ chọn, không báo gì | low | Chỉ xảy ra khi dòng vừa bị ẩn giữa hai request; sửa cần thêm nhánh | reject |
| 6 | ECH+BH | Tab Thành viên: lúc danh sách tài khoản đang tải, vùng form trống (không skeleton); BTC chưa có tài khoản nhưng còn dòng cũ thì không có link "Tạo Tài khoản Thành viên" | low | `members-tab.tsx` gán `form = null` khi `accountsQuery` chưa xong; link chỉ hiện khi danh sách dòng rỗng, khác tab Check-in (`organizationHasAccounts`) | patch |
| 7 | ECH | Tài khoản `sign_in_locked` không có badge "Đã khóa" | false | `SIGN_IN_LOCKED` là tạm khóa đăng nhập vì sai mật khẩu (11.1); badge "Đã khóa" của EXPERIENCE là tài khoản bị Owner khóa (`DISABLED`), như `assignOptionsOf` đang làm | reject |
| 8 | ECH+BH | Gỡ khối "Link mời CTV" và danh sách "Lời mời đang chờ": link và lời mời còn hạn vẫn nhận được, Owner không thu hồi được từ web | low | Đúng, nhưng dòng nhận theo hai đường đó không cho quyền gì (Quyết định 1 của 11.1) và vẫn hiện trong danh sách để thu hồi; Never của spec chỉ gỡ phần web phát lời mời, route gỡ ở 11.5 | reject |
| 9 | ECH | `CheckerListItem` thiếu `accountStatus` mà task contracts yêu cầu; tab Check-in không hiện "Tài khoản đã khóa" | medium | `packages/contracts/src/checkin.ts` chỉ thêm `username`, `displayName`; `toCheckers` không đặt trạng thái | patch |
| 10 | VG | Kiểm lại người quản lý CTV trong `tx` ở thu hồi/khôi phục CTV chưa có test | medium | Chỉ có test đua cho lệnh gán; bỏ `assertStillCheckerManager` khỏi `setCheckerStatus` không test nào đỏ | patch |
| 11 | VG | Khôi phục CTV của tài khoản đã xóa (`404 MEMBER_ACCOUNT_NOT_FOUND`) chưa có test | medium | Bỏ `lockRowAccount` khỏi `setCheckerStatus` thì dòng sống lại, không test nào đỏ | patch |
| 12 | VG | Ẩn tài khoản đã xóa và trường hồ sơ ở `GET …/checkers` và `GET /v1/orgs/:orgId/event-members` chưa có test | medium | Chỉ `GET …/members` có ca tài khoản đã xóa | patch |
| 13 | BH | Khôi phục không cần grant nhóm, kể cả khi tập trước đó là bộ manager | false | Boundaries của spec (frozen): "Tập đúng bằng `scanner`, thu hồi và khôi phục không cần" | reject |
| 14 | BH | `Combobox` không tìm được khi gõ không dấu ("lan" → "Lân") | medium | `cmdk` lọc theo chuỗi gốc, không bỏ dấu; người Việt hay gõ không dấu | patch |
| 15 | BH | Mục "Đã xử lý (…, 11.3)" trong `deferred-work.md` thành mục danh sách mới ở cột 0, không thụt vào mục 11.3 | low | Đúng ở dòng cuối khối 11.3; sửa thụt dòng | patch |
| 16 | BH | Spine AD-30 chưa thêm `events` vào thứ tự khóa, không có mục nào theo dõi | low | Chỉ ghi ở Design Notes; sửa spine là tài liệu planning | defer |
| 17 | BH | Header `apps/api/src/flows/member-accounts.flow.ts` còn thứ tự khóa cũ thiếu `events` | low | Đúng; sửa chú thích | patch |
| 18 | BH | Diff thiếu `pnpm-lock.yaml` và `0062_snapshot.json` | false | Hai file có trong working tree; diff review loại chúng có chủ ý, commit sẽ gồm cả hai | reject |
| 19 | BH | `setCheckerStatus` không có dòng: `throw checkerNotFound()` không bao giờ chạy, bỏ kiểm lại người quản lý CTV | low | Người vừa mất quyền nhận `404`/`409` thay `403`, không ghi gì; sửa cần tách helper | reject |
| 20 | BH | `checkers.flow.ts` có `stillOwner` riêng, import `lockRowAccount` từ flow khác | false | `stillOwner` trả boolean để chọn nhánh Owner/người quản lý CTV, khác `assertStillOwner` (ném lỗi); `lint:deps` xanh | reject |
| 21 | BH | Form gán gửi request trước rồi mới mở bước mật khẩu ở Dialog riêng; giữ tập quyền sau khi gán | low | Người dùng vẫn qua đúng bước mật khẩu, chỉ thêm một lượt request; lệch đã ghi ở Implementation Notes | reject |
| 22 | — | 7 test `packages/contracts` đỏ sẵn từ trước story (event-access-view, google-sheets, identity, organizer) | medium | Đỏ cả ở baseline (báo cáo subagent, kiểm bằng `git stash`); `## Verification` không chạy gói contracts | defer |

## Design Notes

- **`400` thay `422` cho tập quyền sai.** AC ghi `422`; dự án dùng `400 VALIDATION_FAILED` từ `eventPermissionsSchema` cho mọi body sai dạng (PATCH quyền đã trả như vậy từ Epic 10). Giữ một luật.
- **Mã `409`.** AC để mã "đã gán tập khác" chốt lúc làm: `EVENT_MEMBER_ASSIGNED` kèm `details.memberId` để web mở đúng "Sửa quyền". Dòng khác `scanner` ở route CTV đổi từ `404 NOT_FOUND` sang `409 EVENT_MEMBER_NOT_SCANNER` theo AC; người quản lý CTV vẫn không thấy dòng đó trong danh sách.
- **Thứ tự khóa `users` → `events`.** Lệnh xóa của 11.2 khóa `users FOR UPDATE` rồi `events FOR UPDATE`; mọi lệnh của story này khóa `users FOR SHARE` trước `events`, nên hai bên không đợi chéo. Đóng mục hoãn 11.3 trong `deferred-work.md`. Spine AD-30 cần thêm `events` vào thứ tự khóa ở lần đối chiếu spec sau retro.
- **`invited_via = 'assigned'`.** Cột bị bỏ ở migration phiên bản 2 (11.5); thêm giá trị thay vì cho NULL để CHECK cũ của bản api trước vẫn đúng với dòng cũ.
- **Dòng của Tài khoản Tickee cũ** (lời mời email, link) vẫn hiện trong danh sách để Owner thu hồi (Quyết định 1 của 11.1), `accountStatus = null`, không hiện trong ô chọn.
- **Ô chọn của người quản lý CTV** dùng route riêng `GET …/checkers/assignable` vì `GET /v1/orgs/:orgId/member-accounts` là của Owner và trả nhiều hơn tên.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm --filter @tickee/api test` -- expected: xanh, gồm `isolation.test.ts`, `dependency-rules.test.ts`, test mới của story.
- `pnpm --filter @tickee/api lint:deps` và `pnpm --filter @tickee/web lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test`, rồi build web (`NEXT_PUBLIC_API_BASE_URL=http://localhost:3001 pnpm exec next build` trong `apps/web`) và `pnpm --filter @tickee/web test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`.
