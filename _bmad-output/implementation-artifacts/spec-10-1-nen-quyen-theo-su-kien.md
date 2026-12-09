---
title: 'Story 10.1: Nền quyền theo Sự kiện'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_commit: 'dada1eae03fe84cb54af205bd5dece1bdf72a653'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Quyền của người không phải Owner đang tính theo cả BTC (vai `admin` trong `members`), nên người được nhờ lo một Sự kiện đọc và sửa được mọi Sự kiện khác. Chỉ CTV (`checkers`) được gắn theo Sự kiện, với đúng hai quyền.

**Approach:** Thay ma trận vai bằng hai nhóm quyền (cấp BTC chỉ Owner; cấp Sự kiện theo tập quyền của từng người ở từng Sự kiện), lưu ở bảng mới `event_members` của mô-đun mới `event-access`. `PermissionGuard` kiểm theo Sự kiện, mọi truy vấn của người không phải Owner lọc qua `eventScope`. Vai `admin` bị bỏ; CTV hiện có được chép sang bảng mới và chạy như cũ.

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AD-10, AD-13, AD-14, AD-26, AD-30 (spine, 06/12/2026) và AC Story 10.1 trong `epics.md`. Spine nhắc `stepUpAt`, 2FA: mã không còn, bỏ qua.
- Quyền đọc lại ở mỗi request, không cache. Không mô-đun nào tự truy vấn quyền ngoài hai cổng của `platform/access`.
- `event_members` là nguồn duy nhất về quyền của người không phải Owner. Sau migration không mã nào đọc hay ghi `checkers`.
- Người không phải Owner không bao giờ nhận dữ liệu của Sự kiện ngoài `eventScope`, kể cả qua route cấp BTC; dòng không gắn Sự kiện nào chỉ Owner thấy.
- Sự kiện không tồn tại, không thuộc `:orgId`, `eventId` sai dạng và "không có dòng nào" trả cùng `403 NOT_A_MEMBER`, cùng câu.
- Đường dẫn và hình dạng response của mọi route giữ nguyên, trừ `GET /v1/me/memberships`.
- Migration tương thích ngược: thêm bảng, chép dữ liệu, xóa dòng `admin`; không xóa bảng `checkers`, không siết CHECK `members.role` (Story 10.5).
- Mọi test cũ dùng vai Admin ở api được chuyển sang Owner hoặc Thành viên Sự kiện có quyền tương ứng. Chỉ xóa test khi hành vi nó kiểm bị gỡ ở story này (lời mời Admin, xóa Admin, chuyển Owner cho Admin); liệt kê trong Implementation Notes.

**Never:**
- Không làm lời mời qua email, tab Thành viên, sửa quyền (Story 10.2). Dòng `event_members` có quyền quản lý chỉ được tạo trong test bằng SQL.
- Không đổi đường dẫn link soát vé, danh sách CTV, mã `CHECKER_REVOKED` của luồng nhận lời mời, nhãn `ScanCheckerRole` (Story 10.3).
- Không làm trang đích, switcher, tab theo quyền cho Thành viên Sự kiện ở web (Story 10.4). Sau story này dashboard web vẫn chỉ Owner mở được.
- Không đổi người nhận email theo quyền, `NOTIFICATION_CATALOG` chỉ bỏ `admin` (Story 10.5).
- Không xóa bảng `checkers`, bảng lời mời Admin, không siết CHECK (Story 10.5).
- Không tách `checkin-event-screen.tsx` (E5-5): story này không sửa file đó.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Owner, route có `:eventId` | Owner của BTC sở hữu Sự kiện | Qua mọi quyền, kể cả Sự kiện đã hủy hay kết thúc | N/A |
| Thành viên đủ quyền | Dòng `active` có quyền route yêu cầu | Qua; ctx mang đúng tập quyền | N/A |
| Thành viên thiếu quyền | Dòng `active`, không có quyền đó | Chặn | `403 FORBIDDEN_ROLE`, `details.permission` |
| Thành viên bị thu hồi | Dòng `revoked` | Chặn | `403 EVENT_ACCESS_REVOKED` |
| Sự kiện khác cùng BTC | Thành viên Sự kiện A gọi route của Sự kiện B | Chặn, không lộ B có thật | `403 NOT_A_MEMBER` |
| `:eventId` không thuộc `:orgId` | Owner BTC X, Sự kiện của BTC Y | Chặn | `403 NOT_A_MEMBER` |
| Route quyền cấp BTC | Thành viên có dòng `active` trong BTC | Chặn | `403 FORBIDDEN_ROLE` |
| Route quyền cấp BTC | Người ngoài BTC | Chặn | `403 NOT_A_MEMBER` |
| Route cấp BTC có `:eventId` | `…/events/:eventId/payout-account`, Thành viên `manager` | Chặn (quyền cấp BTC) | `403 FORBIDDEN_ROLE` |
| Danh sách gộp | Thành viên có quyền ở A, gọi `GET /events`, `/review-items`, `/event-sale-status`, `/notices` | Chỉ dòng của A; dòng không gắn Sự kiện bị loại | N/A |
| Danh sách gộp, không quyền nào | Thành viên chỉ có `scanner`, gọi `GET /review-items` | Chặn | `403 FORBIDDEN_ROLE` |
| Đối tượng ngoài phạm vi | Thành viên A gọi `/review-items/:itemId` của B | Như không tồn tại | Mã "không tìm thấy" sẵn có của route |
| Soát vé sau kết thúc | Thành viên có `checkin.scan`, Sự kiện quá `effective_end_at` | Chặn quét, tra tay | `403 EVENT_ENDED` |
| Soát vé, Sự kiện hủy | Như trên, Sự kiện `cancelled` | Chặn | `403 CHECKIN_EVENT_CANCELLED` |
| Quyền khác sau kết thúc | Thành viên có `orders.view`, Sự kiện đã kết thúc | Vẫn qua | N/A |
| CTV cũ | Dòng `checkers` `active` trước migration | Quét, tra tay như trước | N/A |
| Nhận link soát vé | Người chưa có dòng | Ghi `event_members` bộ `scanner`, `invited_via = link` | Đã `revoked` → `403 CHECKER_REVOKED` (giữ tới 10.3) |

## Quyết định (Mason, 06/12/2026)

1. Bỏ hẳn vai Admin toàn BTC; chưa có dữ liệu production nên migration xóa dòng `members` vai `admin`, không chuyển đổi.
2. Mời Admin, xóa Admin và chuyển quyền Owner cho một Admin bị gỡ ngay ở story này (route, luồng đăng ký theo lời mời BTC, giao diện), vì chúng ghi vai `admin`. Trang `/loi-moi-btc` báo lời mời đã hết hiệu lực. Từ story này tới khi Story 10.5 xong, không có cách chuyển quyền Owner trên giao diện hay API; chấp nhận vì chưa có BTC thật.

</frozen-after-approval>

## Code Map

Nguồn quyền và guard:
- `packages/contracts/src/organizer/roles.ts` -- `Role`, `Permission`, `ROLE_PERMISSIONS`, `CHECKER_PERMISSIONS`: viết lại thành hai nhóm quyền.
- `apps/api/src/platform/access/{access-resolver,permission.guard,org-scope,require-permission,index}.ts` -- hai cổng, guard hai nhánh theo đường dẫn, `AccessContext.role`, `orgScope`, `@Access()`, `@EventAccess()`.
- `apps/api/src/modules/organizer/{access-resolver.impl,organizer.service}.ts` -- `roleOf` :297, `memberRoleOf` :117, `lockMemberRole` :130, `memberUserIdsOf` :98, `listMemberships` :287, `get()` :283.
- `apps/api/src/modules/checkin/{schema,checkers,checker-access-resolver.impl,checker-invite.service,checker-invite.controller,checkers.controller,invite-rule,invite-token,index}.ts` -- bảng và logic CTV, chuyển sang `event-access`.
- `apps/api/module-graph.cjs`, `apps/api/test/dependency-rules.test.ts` -- sơ đồ mô-đun, nguồn duy nhất của luật depcruise.
- `apps/api/src/platform/db/grants.ts:30,91,94` -- `UPDATE_PROTECTED_COLUMNS`.
- `apps/api/drizzle/` -- migration mới nhất `0055_sign_in_locks`; schema nạp theo glob `src/**/schema.ts`.

Nơi đọc vai (phải đổi):
- `reporting/organization-live.controller.ts:29`, `checkin/checkin-event.controller.ts:39`, `organizer/token.service.ts:226` -- `roleHasPermission(ctx.role, …)`.
- `reporting/notices.service.ts:44-46,222` -- `MEMBERS = [OWNER, ADMIN]`, lọc theo `scope.role`.
- `integration/sheet-connection.service.ts:249,331` -- `memberRoleOf` + `EVENTS_MANAGE` (callback OAuth, `canGrant`).
- `integration/sheet-revoked-email-jobs.ts:44,82,101`, `organizer/{token-alert-jobs,payout-alert-shared,ownership-transfer-jobs}.ts` -- người nhận theo vai.
- `flows/checkin-scan.flow.ts:52` -- `checkedByOf` dùng `memberRoleOf`.
- `identity/accounts.ts:44` -- `isBuyerRow`: `NOT EXISTS members / checkers`.
- `platform/audit/audit.ts:212-236` -- action `checker.*`.

Route (28 route `EVENTS_MANAGE` và các route cấp BTC; danh sách phân loại ở Design Notes):
- `event/events.controller.ts`, `flows/{event-edit,event-cancel,ticket-types}.controller.ts`, `event/form.controller.ts`, `integration/sheet-connection.controller.ts`, `event/event-images.controller.ts`, `ordering/event-sale-status.controller.ts`.
- `reporting/{review-queue,organization-sales,notices,organization-live,event-overview,event-orders,event-refunds}.controller.ts`, `payment/review-actions.controller.ts`, `ordering/event-refunds.controller.ts`, `organizer/*.controller.ts`, `flows/event-payout.controller.ts`.

Gỡ ở story này:
- `organizer/{invitations.controller,invitation-jobs,invitation-email,invitation-token}.ts`, `members.controller.ts` (invite, revoke, ownership-transfer), `members.service.ts` (`invite`, `accept*`, `removeAdminMember`, `transferOwnership`), `registration-port.ts:38-43`, `flows/{member-removal.controller,member-removal.flow}.ts`, `flows/registration.flow.ts:124`, `organizer/ownership-transfer-{jobs,email}.ts`.

Test:
- `apps/api/test/organizer/{isolation.test,routes,org-fixtures}.ts` -- bộ cách ly; `discoverRoutes` :42 theo `REQUIRE_PERMISSION_KEY`; kỳ vọng cứng ở `isolation.test.ts:180-231,480-493`; chèn `checkers` bằng SQL :400.
- Khoảng 42 file dưới `apps/api/test` chèn `members` vai admin bằng SQL, mỗi file tự viết helper; 18 file tạo CTV qua mời và nhận. `apps/api/test/dev-seed/seed.ts` cũng tạo members và checkers.

Web:
- `packages/contracts/src/organizer/organization.ts:84-92` -- `Membership`, `MembershipList`.
- `apps/web/lib/organizer/{api,nav}.ts`, `components/tickee/{dashboard-shell,organization-switcher,account-menu,owner-only,bottom-tab-bar,dashboard-sidebar,status-banner-stack}.tsx`, `app/(landing)/landing-cta.tsx`, `app/(dashboard)/btc/no-organization.tsx` -- đọc memberships và `organization.role`.
- `apps/web/lib/reporting/status-notices.ts:38,60-104,181` -- câu chữ theo vai, có nhánh `admin`.
- `app/(dashboard)/btc/[orgId]/su-kien/{publish-panel,event-wizard}.tsx`, `…/[eventId]/{event-settings,event-payout-account}.tsx` -- nhánh theo vai.
- `app/(dashboard)/btc/[orgId]/thanh-vien/{page,members-manager}.tsx`, `app/(public)/loi-moi-btc/*`, `lib/organizer/invitation-token.ts`.
- `apps/web/lib/checkin/checker-view.ts:180` -- `NO_ACCESS_CODES`.
- `apps/web/e2e/organizer-mock.ts:167,262`; 18 spec có ca Admin (nhiều nhất: `members`, `dashboard-shell`, `status-banners`, `invitation`); khoảng 26 spec mock `memberships`; `e2e-fullstack/global-setup.ts:37`.
- `apps/web/test/{status-notices,nav,scan-view,invitation-token}.test.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/organizer/roles.ts` -- `Role` chỉ còn `OWNER`. Tách `OrgPermission` (`org.read`, `events.create`, `members.manage`, `payout_account.manage`, `token.view`, `token.purchase`, `token_alert.manage`, `org_reports.view`) và `EventPermission` (`event.edit`, `event.lifecycle`, `orders.view`, `review_queue.handle`, `checkers.manage`, `checkin.scan`, `checkin.lookup`); `Permission` là hợp. Thêm `EVENT_PERMISSION_PRESETS` (`scanner`, `manager`), `DASHBOARD_EVENT_PERMISSIONS` (mọi quyền cấp Sự kiện trừ `checkin.*`), `isEventPermission`, `eventPermissionsSchema` (khác rỗng, không trùng, hai quyền `checkin.*` đi cùng nhau). Bỏ `ROLE_PERMISSIONS`, `CHECKER_PERMISSIONS`, `checkerHasPermission`, `events.manage`. `roleHasPermission(Role.OWNER, p)` luôn đúng, giữ cho web -- nền của FR-4 mới.
- [x] `packages/contracts/src/{errors,organizer/organization,organizer/members,notifications,reporting,checkin}.ts` -- thêm `EVENT_ACCESS_REVOKED` (403). `MembershipList` thành `{ organizations: Membership[], events: EventMembership[] }` với `EventMembership = { eventId, eventName, organizationId, organizationName, permissions }`. Bỏ contract lời mời Admin và `AcceptedInvitation`. `NOTIFICATION_CATALOG.sheets_auth_revoked.recipients` còn `[OWNER]`. Cập nhật test contracts.
- [x] `apps/api/src/modules/event-access/` (mới: `schema.ts`, `event-members.ts`, `event-access-resolver.impl.ts`, `checker-invite.service.ts`, `checker-invite.controller.ts`, `checkers.controller.ts`, `invite-rule.ts`, `invite-token.ts`, `event-access.module.ts`, `index.ts`) -- bảng `event_members` theo AD-30 (unique `(event_id, user_id)`, CHECK quyền khác rỗng và thuộc nhóm cấp Sự kiện, CHECK trạng thái thu hồi như `checkers`); chuyển `checker_invites` và toàn bộ logic CTV từ `checkin` sang, đổi tên hàm theo thành viên (`memberStatusOf`, `joinAsScanner`, `scannersOf`, `revokeMembersOfUser`…). Thu hồi và khôi phục ở tab Check-in chỉ tác động dòng có tập quyền nằm trong `scanner`. Mô-đun `@Global()`, cài `EVENT_ACCESS_RESOLVER`.
- [x] `apps/api/module-graph.cjs`, `apps/api/test/fixtures/depcruise-violation/` -- thêm `'event-access': ['event', 'identity']`; thêm `event-access` vào `checkin`, `reporting`, `integration` -- AD-10.
- [x] `apps/api/drizzle/0056_event_members.sql` (+ snapshot, journal) -- tạo `event_members`; chép `checkers` (bộ `scanner`, `invited_via = 'link'`, giữ `id`, `status`, `revoked_*`, `created_at`); xóa `members` vai `admin`; đặt `revoked_at` cho lời mời Admin đang chờ.
- [x] `apps/api/src/platform/db/grants.ts` -- `event_members`: chỉ `permissions`, `status`, `revoked_by`, `revoked_at` được UPDATE.
- [x] `apps/api/src/platform/access/*` -- `AccessResolver.isOwner(userId, organizationId)`. `EventAccessResolver` hai phép đọc: `resolveEvent(userId, eventId)` (BTC sở hữu, trạng thái, tập quyền, `cancelled`, `ended`) và `resolveOrganization(userId, organizationId)` (map Sự kiện → tập quyền của các dòng `active`). `@RequirePermission` nhận một quyền hoặc mảng (đủ một trong số đó). Guard chọn nhánh như I/O Matrix: có `:eventId` + quyền cấp Sự kiện; chỉ `:orgId` + quyền cấp BTC; chỉ `:orgId` + quyền cấp Sự kiện (danh sách gộp); quyền cấp BTC trên route có `:eventId` vẫn chỉ Owner. Route có cả `:orgId` và `:eventId` kiểm Sự kiện thuộc `:orgId`. `AccessContext = { userId, organizationId, isOwner, eventPermissions }`, `EventAccessContext = { userId, organizationId, eventId, isOwner, permissions }`. Thêm `eventScope(ctx, permission | permissions)(table)` trả điều kiện `event_id IN (…)`, với Owner là điều kiện luôn đúng, và `can(ctx, permission)`.
- [x] Các controller ở Code Map › Route -- đổi quyền theo bảng ở Design Notes; service của route danh sách gộp và route trỏ tới đối tượng thuộc Sự kiện lọc bằng `eventScope` -- AD-13.
- [x] Các file ở Code Map › "Nơi đọc vai" -- thay `ctx.role` bằng `isOwner` / `can(ctx, …)`; `sheet-connection.service` hỏi `event-access` (Owner hoặc `event.edit` ở Sự kiện); `notices.service` trả cho Thành viên chỉ notice mang `eventId` trong `eventScope`; `checkedByOf` trả `owner` hoặc `checker`; `isBuyerRow` thêm `event_members`; audit dùng `event_member.joined|revoked|restored`.
- [x] `apps/api/src/modules/organizer/*`, `apps/api/src/flows/*` -- gỡ các file ở Code Map › "Gỡ ở story này" và mọi tham chiếu; `listMemberships` trả hình dạng mới (ghép qua `flows` hoặc read model vì cần `event-access` và `event`); `memberUserIdsOf` và các truy vấn người nhận chỉ còn Owner.
- [x] `apps/api/src/modules/checkin/*` -- bỏ `schema` của `checkers` và `checker_invites` khỏi mô-đun (bảng `checkers` giữ trong DB), gọi `event-access` qua `index.ts`.
- [x] `apps/api/test/support/event-members.ts` (mới) + các test dùng Admin -- helper `addEventMember(h, { eventId, userId, permissions, status? })`; chuyển khoảng 42 file: ca "Admin làm được" thành Thành viên `manager` của đúng Sự kiện, ca "Admin bị chặn ở route Owner" thành Thành viên `manager` bị `403 FORBIDDEN_ROLE`. Cập nhật `dev-seed/seed.ts`.
- [x] `apps/api/test/organizer/isolation.test.ts`, `routes.ts` -- thêm hai lượt: Thành viên `manager` của Sự kiện A gọi mọi route có `:eventId` với Sự kiện B cùng BTC (`403 NOT_A_MEMBER`) và mọi route danh sách gộp (không có dòng của B); gọi mọi route quyền cấp BTC (`403 FORBIDDEN_ROLE`). Lượt nào cũng tự tìm route bằng `discoverRoutes`; route mới thiếu phân loại làm test đỏ.
- [x] `apps/api/test/event-access/{guard,event-members,migration}.test.ts` (mới) -- phủ từng dòng I/O Matrix; migration chép `checkers` đúng và xóa dòng admin.
- [x] `apps/web/lib/organizer/{api,nav}.ts`, các component ở Code Map › Web -- đọc `memberships.organizations`; bỏ nhánh `Role.ADMIN`; câu chữ theo vai đổi khóa `admin` thành `member` (kiểu `Viewer = 'owner' | 'member'`, giữ nguyên câu, hiện chưa ai tới được nhánh `member`); `NO_ACCESS_CODES` thêm `EVENT_ACCESS_REVOKED`.
- [x] `apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/*`, `app/(public)/loi-moi-btc/*`, `lib/organizer/invitation-token.ts` -- trang Thành viên chỉ còn danh sách (Owner) và `empty-state` "Mời người vào từng Sự kiện ở tab Thành viên của Sự kiện."; `/loi-moi-btc` hiện "Lời mời này đã hết hiệu lực." kèm nút về trang chủ.
- [x] `apps/web/e2e/*`, `apps/web/test/*`, `apps/web/e2e-fullstack/global-setup.ts` -- cập nhật mock memberships; ca Admin của nhánh giao diện còn giữ đổi thành `member` ở test đơn vị; ca e2e của giao diện đã gỡ thì xóa và ghi vào Implementation Notes.

**Acceptance Criteria:**
- Given DB có `checkers` (`active` và `revoked`) và `members` vai admin, when chạy migration, then mỗi dòng `checkers` có một dòng `event_members` cùng `id`, trạng thái và mốc thu hồi với bộ `scanner`, và không còn dòng `members` vai admin.
- Given CTV đã nhận link trước migration, when mở Màn quét, quét và tra tay, then kết quả như trước story; thu hồi ở tab Check-in có hiệu lực ở request kế tiếp.
- Given mã nguồn sau story, when grep `apps/api/src`, then không còn tham chiếu `checkers` ngoài migration, không còn `Role.ADMIN`, `ctx.role`, `assignedEventIds`, `events.manage`.
- Given `pnpm lint:deps`, when chạy, then qua với sơ đồ mới và không có vòng.
- Given người dùng là Owner của một BTC và thành viên `active` của hai Sự kiện ở BTC khác, when gọi `GET /v1/me/memberships`, then `organizations` có một dòng và `events` có hai dòng kèm đúng tập quyền; dòng `revoked` không xuất hiện.
- Given Owner mở dashboard web, when dùng mọi mục hiện có, then hoạt động như trước, trừ ba thao tác đã gỡ.
- Given hai lượt cách ly mới, when thêm một route `@RequirePermission` mà quên `eventScope`, then bộ test đỏ.

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- Guard trả `403 NOT_A_MEMBER` cho Sự kiện lạ, sai dạng hoặc ngoài `:orgId` cả với Owner (đúng I/O Matrix), nên mọi route quyền cấp Sự kiện không còn trả `404 EVENT_NOT_FOUND` từ service cho các ca đó. Web đổi mã này về `EVENT_NOT_FOUND` tại API client (`apps/web/lib/api/errors.ts` `errorCodeFor`, chỉ với đường `/orgs/:orgId/events/:eventId…`) để màn "Không tìm thấy Sự kiện" của Owner giữ nguyên. Route quyền cấp BTC có `:eventId` (`PUT …/payout-account`) vẫn `404 EVENT_NOT_FOUND`.
- Câu của `NOT_A_MEMBER` ở nhánh Sự kiện: "Bạn không có quyền ở Sự kiện này." (một câu cho cả hai tiền tố; câu cũ của Màn quét bỏ). Câu của `FORBIDDEN_ROLE`: "Bạn không có quyền thực hiện thao tác này."; route nhận nhiều quyền trả thêm `details.anyOf`.
- `MemberList.invitations` giữ trong response (luôn `[]`) để hình dạng không đổi; `GET /v1/me/memberships` chuyển sang `flows` (ghép `organizer`, `event-access`, `event`).
- `event_members` có thêm `invited_by` (AD-30) và không có FK tới `users` (như `checkers`). Snapshot drizzle 0056 không còn `checkers`: Story 10.5 phải viết tay `DROP TABLE checkers`.
- Bỏ luôn sáu mã lỗi lời mời Admin (`ALREADY_A_MEMBER`, `INVITATION_*`), hai queue (`organizer.send-admin-invitation`, `organizer.notify-ownership-transferred`) và dạng `invitationToken` của `register-invited`.
- Tên người thao tác trong nhật ký Cần xử lý và `connectedByName` của Google Sheets đọc thêm tên Thành viên Sự kiện `active` qua `event-access.eventMemberNamesOf` (trước chỉ đọc `members`).
- Thành viên `manager` mất route `/v1/checkin/events/:eventId/*` (kể cả GET và stream của tab Check-in) khi Sự kiện kết thúc hoặc hủy, vì các route đó chỉ khai báo `checkin.scan` (AD-14). Admin cũ không bị chặn ở đây; để Story 10.4 quyết.
- Email mất quyền Google Sheets: câu "Owner hoặc Admin…" đổi thành câu không nêu vai; chân thư "vì là Owner của BTC". `checkin-tab.tsx`: "Owner và Admin mở được Màn quét" thành "Owner mở được Màn quét".
- `revokeMembersOfUser` (event-access) chưa có nơi gọi sau khi gỡ xóa Admin; giữ theo danh sách hàm của spec, có test.
- Migration, trước khi xóa dòng `admin`, chuyển `auth_revoked` (mã `grantor_removed`, không email) mọi kết nối Google Sheets chưa mất quyền do một Admin của chính BTC đó cấp; kết nối do Owner cấp giữ nguyên.
- Dev seed không có Admin hay CTV nên không đổi; bước kiểm tay "đăng nhập bằng CTV của dev seed" không làm được.
- Kiểm thủ công (06/12/2026): Chạy migration trên DB dev rồi đăng nhập bằng một CTV của dev seed: Màn quét mở và quét được — đạt. Agent kiểm trên stack local (api và web chạy trên DB dev): migration 0056 chép đủ 5 dòng `checkers` sang `event_members` (khớp id, trạng thái, bộ `scanner`), không còn dòng admin. Dev seed không có CTV và mật khẩu Owner demo đã bị đổi, nên dùng tài khoản thử `ctv.kiem-10-1@tickee.local` (tạo bằng `pnpm db:seed --email`), thêm dòng `event_members` bộ `scanner` bằng SQL ở Sự kiện "E4 S2 Cần xử lý A": Màn quét mở, Tra tay tìm thấy Vé, Check-in ghi `checked_in_by` đúng tài khoản; thu hồi dòng rồi tải lại → "Bạn không còn quyền ở Sự kiện này." (403). Chưa kiểm bằng tay: quét bằng camera, và nhận link soát vé (không đăng nhập được Owner để tạo link; luồng này có test tự động ở `checker-accept.test.ts`).

**Test đã xóa (hành vi bị gỡ ở story này):**
- api `test/organizer/admin-invitation-job.test.ts` (8 ca), `admin-invitation-queues.test.ts` (1 ca), `ownership-transfer-job.test.ts` (14 ca): job và queue đã gỡ.
- api `test/organizer/members.test.ts`: các nhóm mời Admin, thu hồi lời mời, xem trước và nhận lời mời, xóa Admin (kể cả phần Story 6.6: thu hồi CTV và kết nối Sheets của người bị xóa), chuyển quyền Owner. File còn 7 ca (danh sách, quyền, sáu route đã gỡ trả 404, memberships).
- api `test/identity/register-invited.test.ts`: 9 ca của dạng `invitationToken` và `POST /v1/org-invitations/accept`.
- contracts `test/organizer.test.ts`: ma trận Admin, `InviteAdminRequest`, hằng số lời mời, `InvitationTokenRequest`, `AcceptedInvitation`, `InvitationPreview`; `test/identity.test.ts`: ca Admin của `RegisterInvitedRequest`; `test/checkin.test.ts`: `CHECKER_PERMISSIONS` (thay bằng bộ `scanner`).
- web unit: `test/invitation-token.test.ts` (cả file), ca `tokenFromHash` của link Admin trong `hash-token.test.ts`, hai ca `memberOption` trong `member-label.test.ts`, ca "Admin bị ẩn Thành viên và Tài khoản nhận tiền" trong `nav.test.ts`.
- web e2e: `members.spec.ts` (9 ca mời, thu hồi, xóa Admin, chuyển quyền, Admin mở trang), `invitation.spec.ts` (14 ca cũ, thay bằng 2 ca trang hết hiệu lực), `dashboard-shell.spec.ts` (4 ca Admin), `status-banners.spec.ts` (2 ca Admin; câu `member` có ở `test/status-notices.test.ts`), `event-settings.spec.ts` (2), `payout-account.spec.ts` (2), `organization-orders.spec.ts` (1). Lý do chung: sau story này chỉ Owner mở được dashboard.

## Spec Change Log

## Review Triage Log

Lượt 1 (06/12/2026), ba lớp: blind-hunter, edge-case-hunter, verification-gap (không có gap nào về test).

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|
| 1 | `pending-payment-count` đòi `event.edit` trong khi nơi dùng duy nhất là hộp thoại "Kết thúc" (`event.lifecycle`) | medium | `event-edit.controller.ts`; `POST …/end` đòi `event.lifecycle`. Dòng `…/pending-payment-count` trong bảng Design Notes bị thay bằng "`event.edit` hoặc `event.lifecycle`" | patch: đã sửa, có test ở `payment-link.test.ts` |
| 2 | Migration xóa dòng admin nhưng kết nối Google Sheets họ cấp vẫn đồng bộ | medium | `0056_event_members.sql` không có lệnh nào trên `sheet_connections`; `flows.removeMember` cũ có | patch: thêm `UPDATE sheet_connections` trước `DELETE`, có test |
| 3 | Comment đổi máy móc từ "Owner/Admin" nay sai (Token, người nhận email Sheets, `org_reports.view`, 404 thành 403, CTV nhận `FORBIDDEN_ROLE`) | low | Đối chiếu từng file với guard và decorator | patch: đã sửa |
| 4 | `revokeSheetConnectionsOfGrantor`, `revokeMembersOfUser` không còn nơi gọi; comment và catalog vẫn nói có | low | grep `apps/api/src`: chỉ còn dòng export. Chưa tới được: chỉ dòng `scanner` bị thu hồi được, và không giữ `event.edit` | patch phần comment; nối dây ở Story 10.2 (`flows.revokeEventMember`, đã có trong epics) |
| 5 | Nhận link soát vé báo thành công cho thành viên `active` không có `checkin.scan` | low | `acceptCheckerInviteWithin` trả `eventId` cho mọi dòng `active`. Chưa tới được trước 10.2 | defer → 10-3 |
| 6 | Dữ liệu Cần xử lý hiện ở Tổng quan, tab Đơn chỉ với `orders.view` | maybe-false | Hành vi có thật; có phải lỗi hay không tùy `orders.view` gồm gì, cần Mason quyết | defer → 10-4 (medium, chưa xác minh) |
| 7 | Thành viên không nhận notice cấp BTC đang chặn họ; `SHEETS_AUTH_REVOKED` tới người không có `event.edit` | low | Đúng ràng buộc Always "dòng không gắn Sự kiện nào chỉ Owner thấy"; web chưa có dashboard cho thành viên | defer → 10-4 |
| 8 | Web đổi `NOT_A_MEMBER` thành `EVENT_NOT_FOUND` nuốt lần mất quyền BTC thật; đổi cả route `payout-account` | low | `errorCodeFor`. Hiện chỉ Owner mở dashboard và không có cách mất vai Owner | defer → 10-4 |
| 9 | Guard trả 403 thay 404 cho Sự kiện lạ, kể cả Owner | false | Đúng dòng "`:eventId` không thuộc `:orgId`" của I/O Matrix (frozen) | bác |
| 10 | `GET /live` không lọc tín hiệu theo Sự kiện | low | Tín hiệu chỉ `{ type }`, không mang dữ liệu Sự kiện; Design Notes đã để lọc cho 10.4 | bác (ghi chung mục 10-4) |
| 11 | Migration chép `checkers` một lần, không an toàn khi triển khai cuốn chiếu | low | Đúng, nhưng chưa có dữ liệu production (Quyết định 1); sửa cần trigger hoặc ghi kép | bác ở story này, ghi defer → 10-5 |
| 12 | CHECK `event_members.permissions` lỏng hơn `eventPermissionsSchema` | low | Không đường ghi nào tạo dòng sai (`joinAsScanner`, migration đều ghi đủ cặp) | bác, ghi chung mục 10-5 |
| 13 | `/v1/me/memberships` không giới hạn, không mang trạng thái Sự kiện; Owner có dòng thành viên ở chính BTC mình xuất hiện hai nơi | low | Hình dạng theo task của spec; web chưa dùng `events`; Owner nhận link không ghi dòng | bác, ghi chung mục 10-4 |
| 14 | Hai mã `EVENT_ACCESS_REVOKED` và `CHECKER_REVOKED` cho cùng trạng thái | false | Ràng buộc Never của spec giữ `CHECKER_REVOKED` tới 10.3; web coi hai mã như nhau | bác |
| 15 | Thành viên chỉ còn dòng `revoked` nhận `NOT_A_MEMBER` ở route gộp | false | Đúng dòng "Route quyền cấp BTC / Người ngoài BTC" và test `guard.test.ts` khẳng định | bác |
| 16 | Guard bỏ `@Optional()` trên `EVENT_ACCESS_RESOLVER` | false | `EventAccessModule` là `@Global()`; 141 file test api khởi động được | bác |
| 17 | Job pg-boss còn chờ của hai queue đã gỡ | low | Chưa có production | bác, ghi chung mục 10-5 |
| 18 | Phần cũ còn lại không có người giữ (`checkers`, `organization_invitations`, `ScanCheckerRole.ADMIN`, action `checker.*`) | false | Đã là phạm vi Story 10.3 và 10.5 trong `epics.md` | bác |
| 19 | Guard chạy ba truy vấn cho Owner ở route Sự kiện | low | Đúng, chi phí nhỏ; sửa cần đổi thứ tự kiểm làm lộ khác biệt lỗi | bác |

Không có `intent_gap` hay `bad_spec`. Mục 1 lệch bảng Design Notes nhưng sửa là một dòng decorator nên xử lý như patch.

## Design Notes

**Phân loại quyền cho route** (đường dẫn dưới `/v1/orgs/:orgId`, trừ khi ghi khác):

| Quyền mới | Route |
|---|---|
| `events.create` | `POST /events` |
| `event.edit` | `PATCH /events/:eventId`, `…/order-limit`, `…/buyer-count`, `…/pending-payment-count`; ticket-types `POST/PATCH/DELETE`; form (mọi method); google-sheets (mọi method); `POST /event-images` (danh sách gộp: có quyền ở ít nhất một Sự kiện) |
| `event.lifecycle` | `…/publish`, `hide`, `unhide`, `end`, `cancel`, `cancel-preview` |
| `event.edit` hoặc `event.lifecycle` | `…/publish-readiness` |
| `DASHBOARD_EVENT_PERMISSIONS` (một trong) | `GET /events` (gộp), `GET /events/:eventId`, `GET …/ticket-types`, `GET /event-sale-status` (gộp), `GET /notices` (gộp), `GET /live` (gộp) |
| `orders.view` | overview, orders, refunds của Sự kiện (như cũ) |
| `review_queue.handle` | `/review-items*` (gộp, lọc `eventScope`), hành động trên item, `…/orders/:code` refund |
| `checkers.manage`, `checkin.*` | như cũ |
| `org_reports.view` | `GET /dashboard`, `GET /orders` cấp BTC |
| `org.read`, `members.manage`, `payout_account.manage` (kể cả `…/events/:eventId/payout-account`), `token.*` | như cũ, chỉ Owner |

`GET /live`: Thành viên nhận `ORG_STATUS_CHANGED`; `ORG_REVIEW_ITEMS_CHANGED` chỉ khi là Owner hoặc có `review_queue.handle` ở ít nhất một Sự kiện. Lọc tín hiệu theo từng Sự kiện để Story 10.4.

**Lệch có chủ đích so với `epics.md`:**
- AC 10.1 nói "mã không còn ghi vai `admin`"; cách duy nhất không để lại mã chết là gỡ luôn lời mời Admin, xóa Admin và chuyển Owner cho Admin, vốn được ghi ở Story 10.5. Story 10.5 còn lại: bảng lời mời, CHECK, bảng `checkers`.
- Guard trả `EVENT_ACCESS_REVOKED` cho dòng `revoked` (AC 10.1), còn luồng nhận link soát vé giữ `CHECKER_REVOKED` tới Story 10.3. Web coi hai mã như nhau ở `NO_ACCESS_CODES`.
- Audit đổi sang `event_member.*` ngay vì story này ghi dòng `event_members`; action `checker_invite.*` giữ nguyên.
- Người nhận email mất quyền Google Sheets chỉ còn Owner cho tới Story 10.5.

**`eventScope` với bảng không có `event_id`:** bảng nối qua Đơn (vd. `review_items`) lọc bằng `event_id` của Đơn; mục không có Đơn hoặc Đơn không xác định được Sự kiện chỉ Owner thấy.

**Action item có điều kiện thứ tự:** E5-5 ("tách `checkin-event-screen.tsx` trước story đầu tiên chạm lại") không khớp: danh sách mã lỗi nằm ở `lib/checkin/checker-view.ts`, story này không sửa file màn quét. Các file của E4-10 và E6-5 đã tách (`contracts/organizer/`, `orders-tab.tsx`, `review-queue.tsx`, `payment-service.ts`).

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi ở contracts, api, web.
- `pnpm lint:deps` -- expected: qua.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api test` -- expected: xanh, gồm `test/organizer/isolation.test.ts`, `test/event-access/*`, `test/dependency-rules.test.ts`.
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm --filter @tickee/web exec playwright test` -- expected: xanh (Tingee fake, API mock).
- `git grep -nE "Role\.ADMIN|ctx\.role|assignedEventIds|EVENTS_MANAGE|events\.manage" -- apps packages` -- expected: không kết quả.

**Manual checks (if no CLI):**
- Chạy migration trên DB dev rồi đăng nhập bằng một CTV của dev seed: Màn quét mở và quét được.
