---
title: 'Story 11.1: Nền Tài khoản Thành viên'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: 'faa4f8bcd1f308d9eb3ef1f7f106bcb3b1fb2d55'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Mọi tài khoản hiện là Tài khoản Tickee tự đăng ký bằng email hoặc SĐT. Chưa có loại tài khoản do BTC cấp, chưa đăng nhập được bằng tên đăng nhập, và không gì chặn một tài khoản như vậy đi ra ngoài BTC hay ngoài Sự kiện được giao.

**Approach:** Thêm `users.kind` và các cột của `member_account` (migration phiên bản 1 của AD-30), nhánh đăng nhập theo tên đăng nhập, `MemberAccountGuard` giữ Tài khoản Thành viên trong danh sách route cho phép, một hàm `effectivePermissions` duy nhất ở `event-access`, `memberAccountScope` cho story sau. Kèm hai việc spine gắn vào nền: stream SSE tự đóng khi mất quyền hoặc quá 15 phút, và Google Sheets chỉ Owner kết nối. Web: màn đăng nhập nhận tên đăng nhập, trang đích, sidebar, menu và Màn quét cho Tài khoản Thành viên. Tài khoản Thành viên ở story này chỉ tạo bằng fixture test; route tạo ở Story 11.2.

## Boundaries & Constraints

**Always:**
- Nguồn: AD-13, AD-14, AD-17, AD-19, AD-23, AD-26, AD-30 (spine 09/12/2026), AC Story 11.1 trong `epics.md`, EXPERIENCE.md 09/12/2026. Lệch spine ghi ở Design Notes.
- `identity` không phụ thuộc mô-đun nào (`module-graph.cjs`): không FK `users.organization_id` → `organizations`, `member_username_prefixes` không FK.
- Mọi thất bại đăng nhập trả cùng `INVALID_CREDENTIALS`, cùng thời gian xử lý tương đương; không lộ tài khoản có tồn tại, đã khóa hay đã xóa.
- `effectivePermissions` là chỗ duy nhất quyết định một dòng `event_members` còn hiệu lực; mọi chỗ đang lọc `status = 'active'` (Code Map) đi qua nó.
- Thứ tự guard: `SessionGuard` → `MemberAccountGuard` → `ConsentGuard` → `PlatformAdminGuard` → `PermissionGuard`.
- Migration tương thích ngược (AD-36): chỉ thêm cột, bảng, CHECK có backfill; không xóa gì.
- Copy cho Tài khoản Thành viên gọi người cấp quyền là "BTC", không là "Owner".
- Đường ghi vào `users` và `event_members` (A7, Code Map) giữ bất biến: chỉ `identity` ghi `kind`; `member_account` không đổi `kind`; CHECK `(kind = 'member_account') = (organization_id IS NOT NULL)`.

**Never:**
- Không làm route tạo, khóa, mở khóa, đặt lại mật khẩu, xóa Tài khoản Thành viên, trang Thành viên cấp BTC, xác nhận lại theo nhóm (Story 11.2).
- Không làm gán Tài khoản Thành viên vào Sự kiện, lệnh gán nhận `username` (Story 11.3).
- Không làm ân hạn 30 ngày, `EVENT_ACCESS_EXPIRED`, `EVENT_ACCESS_WINDOW_CLOSED` ở guard (Story 11.4). Story này chỉ khai báo mã và hằng số.
- Không gỡ lời mời email, link soát vé, "Rời Sự kiện", không chạy migration phiên bản 2 (Story 11.5).
- Không gom băm token về `platform/crypto`, không tách `members-tab.tsx`, `event-members.ts` (A6, E5-5 phần hash: chưa có hạn).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Đăng nhập tên đăng nhập | ` ClbABC.Lan ` + mật khẩu đúng, `member_account` chưa khóa | Chuẩn hóa `clbabc.lan`, cấp session | N/A |
| Tên đăng nhập của loại khác | Tên đăng nhập khớp nhưng tài khoản không phải `member_account` | Không cấp session | `INVALID_CREDENTIALS` |
| Thành viên qua nhánh email | Email nội bộ `u-…@no-email.tickee.invalid` | Từ chối trước khi tra user | `INVALID_CREDENTIALS` |
| Tài khoản đã khóa / đã xóa | `disabled_at` hoặc `deleted_at` có, mật khẩu đúng | Không so mật khẩu, đếm một lượt sai | `INVALID_CREDENTIALS` |
| Chuỗi không thuộc dạng nào | `abc` | Đếm một lượt sai | `INVALID_CREDENTIALS` |
| Tạm khóa theo tài khoản | 5 lượt sai cho `username:clbabc.lan` | Chặn | `SIGN_IN_LOCKED`, `details.scope = 'account'` |
| Tạm khóa theo IP | Nhánh username: 100 lượt sai cùng IP; nhánh email/SĐT: 30 | Chặn | `SIGN_IN_LOCKED`, `details.scope = 'ip'` |
| Session của tài khoản bị khóa | `disabled_at` đặt sau khi đăng nhập | Xóa session đó | `403 ACCOUNT_DISABLED` |
| Route ngoài danh sách | `member_account` gọi `GET /v1/orgs/:orgId/payout-accounts` | Chặn | `403 FORBIDDEN_ROLE` |
| BTC khác | `member_account` gọi route có `:orgId` ≠ `users.organization_id` | Chặn | `403 FORBIDDEN_ROLE` |
| Route Sự kiện được giao | `member_account` có dòng `active` gọi route `:eventId` đủ quyền | Qua như Thành viên Sự kiện | N/A |
| Chuyển quyền Owner | `member_account` gọi `POST /v1/ownership-transfers/accept` | Chặn ở guard; flow cũng từ chối theo `kind` | `403 FORBIDDEN_ROLE` |
| Sheets, không phải Owner | Thành viên có `event.edit` gọi `…/google-sheets/connect` | Chặn | `403 FORBIDDEN_ROLE` |
| Stream khi mất quyền | Stream mở, rồi thu hồi / sửa quyền / chuyển Owner | Hub đóng stream của user đó | Client mở lại qua guard |
| Stream quá trần | Stream mở 15 phút + ≤ 60 giây | Hub đóng stream | Client mở lại |
| Stream soát vé quá giờ | Stream `checkin/events/:eventId/live` của Thành viên, tới `effective_end_at` | Hub đóng ở `validUntil` | Mở lại → `403 EVENT_ENDED` |

## Quyết định (Mason, 09/12/2026)

1. **Dòng `event_members` của Tài khoản Tickee: theo spine, bỏ qua ngay.** Từ story này `effectivePermissions` bỏ qua mọi dòng của người không phải `member_account`. Lời mời email và link soát vé vẫn còn tới Story 11.5 nhưng người nhận không có quyền gì; tới 11.3 staging chỉ Owner thao tác được. Mọi test api và e2e của 10.2–10.5 dùng Tài khoản Tickee làm Thành viên Sự kiện đổi sang fixture `member_account` ngay trong story này; test chỉ kiểm luồng lời mời (tạo, nhận, ghi dòng) giữ nguyên, cộng một kiểm rằng dòng đó không cho quyền gì.
2. **E5-5: tách `checkin-event-screen.tsx` trong spec này**, trước khi thêm header mới, không đổi hành vi.

</frozen-after-approval>

## Code Map

API (`apps/api/src`, `A/`), contracts (`packages/contracts/src`, `C/`), web (`apps/web`, `W/`):

- `A/modules/identity/schema.ts:13-40` -- `users`; thêm cột mới. `:134 signInAttempts`, `:153 signInLocks`.
- `A/modules/identity/auth.ts:22-27` -- `additionalFields` của Better Auth; thêm các cột cần đọc từ session (`kind`, `disabledAt`), `input: false`.
- `A/modules/identity/identity.service.ts:45 signInWithPassword`, `:53` khóa limiter, `:56 findAccountByIdentifier`, `:130-142` kiểm lại dưới `FOR SHARE`, `:185 toMe` -- nhánh username, kiểm khóa/xóa trước khi so mật khẩu.
- `A/modules/identity/accounts.ts:309 findAccountByIdentifier` (không bao giờ khớp email nội bộ), `:38 isBuyerRow`, `:103 createAccount`, `:160 insertUser` -- tra theo `username`; đặt `kind`.
- `A/modules/identity/sign-in-rate-limit.ts:12 SIGN_IN_LIMITS`, `:24 signInLimiterKey`, `:75 ipHmac`, `:83 reserve`, `:116 lockedAfterFailure` -- thêm `username`, ngưỡng IP theo nhánh, `details.scope`.
- `A/modules/identity/consent.guard.ts:18` -- giữ nguyên logic; `member_account` có `consentedAt` lúc tạo.
- `A/modules/identity/identity.module.ts:97-99` -- APP_GUARD; chèn `MemberAccountGuard` sau `SessionGuard`.
- `A/modules/identity/internal-email.ts` -- `newInternalEmail`, `isInternalEmail`, `realEmailOf`.
- `A/modules/identity/index.ts` -- xuất `memberAccountScope`, `lockMemberAccount`, read model trạng thái tài khoản (`memberAccountStatesOf`) cho `event-access`.
- `A/platform/db/grants.ts:30 UPDATE_PROTECTED_COLUMNS` -- thêm `kind`, `organization_id`.
- `A/platform/access/permission.guard.ts:61` (`eventRoute` `:127-167`, `organizationRoute` `:101-125`), `access-resolver.ts:24 EventAccessState`, `require-permission.ts:8,27` -- đọc qua `effectivePermissions`.
- `A/modules/event-access/event-members.ts` -- mọi chỗ lọc `status='active'`: `memberStatusOf :97`, `activePermissionsInOrganization :113`, `eventMemberNamesOf :131`, `activeMemberUserIdsWithPermission :155`, `activeMembershipsOfUser :184`, `revokeMemberOfEvent :596`; resolver `event-access-resolver.impl.ts:20,33`.
- `A/flows/memberships.flow.ts:18`, `memberships.controller.ts:20,28` -- `GET /v1/me/memberships`.
- `A/flows/ownership-transfer.flow.ts:211 acceptOwnershipTransfer`, `ownership-transfer.controller.ts:140` -- từ chối `member_account`, phát `access_changed`.
- `A/flows/event-members.flow.ts:164 revokeEventMember`, `:240 restoreEventMember`, `:258 changeEventMemberPermissions`, `:216 leaveEvent` -- phát `access_changed`.
- `A/flows/event-cancel.flow.ts:48`, `A/modules/event/event-status.service.ts:90 cancelEventRow`, `A/modules/event/schema.ts:41-51` -- `events.cancelled_at`.
- `A/modules/integration/sheet-connection.controller.ts:17,28,37` (`EVENT_EDIT` → `SHEETS_MANAGE`), `sheet-revocation.ts:120,141`, `sheet-revoked-email-jobs.ts:52-57 recipientsOf`, `A/modules/reporting/notices.service.ts:190`.
- `A/platform/realtime/realtime-hub.ts:36 SignalFilter`, `:38 Stream`, `:127 open`, `:248` dispatch; `notify.ts`. SSE: `reporting/organization-live.controller.ts:27`, `reporting/event-overview.controller.ts:49`, `checkin/checkin-event.controller.ts:41`, `ordering/orders.controller.ts:78` (`@Public`, chỉ cần trần 15 phút).
- `A/../drizzle/` -- migration mới `0060_…`, sinh bằng `db:generate` rồi sửa tay, đầu file ghi Story 11.1, AD-19, AD-30.
- `C/identity.ts:66 parseSignInIdentifier`, `:53 SignInRequest`, `:178 Me`; `C/organizer/organization.ts:19 ContactPhone`, `:28 INTERNAL_EMAIL_DOMAIN`; `C/organizer/roles.ts:18-29 OrgPermission`; `C/errors.ts`; `C/organizer/event-members.ts` (hằng số); `C/pii.ts:5-6`; `C/notifications.ts:68 sheets_auth_revoked`; `C/organizer/event-access-view.ts:46 blocks.sheets`, `:90 eventViewOf`, `:149 landingOf`.
- `W/app/(public)/dang-nhap/login-form.tsx:72-78,104-132`, `W/lib/auth/form-errors.ts`, `W/app/(public)/quen-mat-khau/reset-form.tsx:105-107`.
- `W/lib/auth/api.ts:52 fetchMe`, `:55 accountLabel`; `W/app/providers.tsx:13-20` (lỗi toàn cục); `W/lib/api/handled-elsewhere.ts`.
- `W/lib/organizer/landing.ts`, `W/app/(dashboard)/btc/no-organization.tsx:22-60`, `assigned-events.tsx` (chưa sắp theo trạng thái).
- `W/components/tickee/account-menu.tsx:43,111-144`, `organization-switcher.tsx:81,150`, `bottom-tab-bar.tsx:51`, `dashboard-sidebar.tsx:28`, `W/lib/organizer/nav.ts`.
- `W/app/(checkin)/events/[eventId]/checkin-event-screen.tsx:91,109-114,311`, `W/app/(checkin)/layout.tsx` -- header Màn quét; tách file trước (Quyết định 2).
- `W/app/(landing)/landing-cta.tsx:36,39`.
- Copy "Owner" ở bề mặt Thành viên: `W/app/(dashboard)/btc/[orgId]/su-kien/event-gate.tsx:93`, `publish-panel.tsx:96,107`, thông báo trạng thái (`W/test/status-notices.test.ts:45-57` cho thấy chuỗi `member`).
- Test: `apps/api/test/identity/harness.ts` (`createHarness :79`, `signIn :152`), `apps/api/test/support/event-members.ts`, `apps/api/test/organizer/isolation.test.ts:81` + `routes.ts`, `apps/api/test/dependency-rules.test.ts`; web `W/e2e/login.spec.ts`, `forgot-password.spec.ts`, `event-member-dashboard.spec.ts`, `checkin-scan.spec.ts`, `landing.spec.ts`, `event-google-sheets.spec.ts`, mock `identity-mock.ts`, `organizer-mock.ts`.

**Đường ghi (A7).** `users`: `recordConsent`, `findOrCreateUserByEmail`, `setPlatformAdmin`, `createAccount`, `insertUser`, `setLoginPhone`, `attachEmail`, và Better Auth qua adapter. Bất biến chung: không đường nào đổi `kind` của `member_account`, không đường nào gắn `phone` hay email thật cho `member_account`, không đường nào đặt `platform_admin` cho `member_account`. `event_members`: chỉ `event-members.ts` (`joinAsScanner`, `joinByInvitation`, `setScannerStatus`, `setEventMemberPermissions`, `revokeMemberOfEvent`, `restoreEventMember`, `deleteMembersOfUser`). Story này không thêm đường ghi `event_members`; các đường đổi quyền phát `access_changed`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/drizzle/0060_member_accounts.sql` -- migration phiên bản 1: cột `users.kind` (CHECK ba giá trị, backfill theo Design Notes), `organization_id`, `username` (unique), `display_name`, `disabled_at`, `deleted_at`, `creation_idempotency_key` (unique theo `organization_id`), `consent_basis` (`self` | `owner_attested`, backfill `self` khi `consented_at` có); CHECK `kind`/`organization_id`; bảng `member_username_prefixes`; `events.cancelled_at` + CHECK + backfill; `event_members.assigned_by` -- AD-19, AD-30.
- [x] `A/modules/identity/schema.ts`, `A/modules/event/schema.ts`, `A/modules/event-access/schema.ts`, `A/platform/db/grants.ts` -- khai báo khớp migration; `kind`, `organization_id` vào cột cấm UPDATE từ role app ngoài `identity`.
- [x] `C/identity.ts`, `C/errors.ts`, `C/organizer/roles.ts`, `C/organizer/event-members.ts`, `C/pii.ts`, `C/notifications.ts` -- `USERNAME`, `parseSignInIdentifier` nhánh username, `Me` có `kind` (+ `username`, `displayName`, `organizationId` khi `member_account`), `SHEETS_MANAGE`, `MEMBER_ACCOUNTS_PER_ORG`, `MEMBER_GRACE_DAYS`, `MEMBER_ACCOUNT_ROUTES` (danh sách cho phép), các mã lỗi của AC; `SIGN_IN_LOCKED.details.scope`; `display_name`, `username` vào PII; `sheets_auth_revoked.permission = SHEETS_MANAGE`.
- [x] `A/modules/identity/*` -- nhánh đăng nhập username, chặn email nội bộ, kiểm khóa/xóa trước mật khẩu, bộ đếm `username:`/`user:`, ngưỡng IP theo nhánh; `toMe`; đặt `kind` ở `insertUser`/`createAccount`/`findOrCreateUserByEmail`; `MemberAccountGuard`; `memberAccountScope`, `lockMemberAccount`, `memberAccountStatesOf` -- AD-19, AD-26.
- [x] `A/modules/event-access/effective-permissions.ts` + các hàm ở Code Map + resolver -- `effectivePermissions(row, event, account, now)`; mọi đọc quyền đi qua nó; dòng của người không phải `member_account` không cho quyền gì (Quyết định 1).
- [x] `A/platform/realtime/*` + 4 controller SSE -- đăng ký mang `userId`, `sessionId`, `organizationId`, `validUntil`; topic nội bộ `access_changed` không đẩy ra client; trần 15 phút + jitter ≤ 60 giây -- AD-17.
- [x] `A/flows/event-members.flow.ts`, `A/flows/ownership-transfer.flow.ts` -- phát `access_changed` trong cùng `tx`; `acceptOwnershipTransfer` từ chối `member_account` theo `kind`.
- [x] `A/flows/event-cancel.flow.ts`, `A/modules/event/event-status.service.ts` -- đặt `cancelled_at`.
- [x] `A/modules/integration/*`, `A/modules/reporting/notices.service.ts` -- route Sheets `SHEETS_MANAGE`; email và banner `sheets_auth_revoked` chỉ Owner; job một lần `integration.revoke-non-owner-sheet-grants` (Design Notes).
- [x] `apps/api/test/**` -- fixture `createMemberAccount` trong `test/support/`; đổi mọi test 10.2–10.5 dùng Tài khoản Tickee làm Thành viên sang fixture này (Quyết định 1), liệt kê ở Implementation Notes; test cho mọi dòng I/O Matrix; lượt cách ly mới trong `isolation.test.ts`; test stream đóng khi `access_changed`, quá trần, quá `validUntil` (đồng hồ giả); test migration backfill.
- [x] `W/app/(public)/dang-nhap/*`, `W/lib/auth/*`, `W/app/(public)/quen-mat-khau/reset-form.tsx` -- ô định danh theo AC; copy tạm khóa theo `details.scope`; màn quên mật khẩu từ chối dạng tên đăng nhập.
- [x] `W/app/providers.tsx`, `W/lib/api/handled-elsewhere.ts` -- `ACCOUNT_DISABLED` → xóa cache, về `/dang-nhap?ly-do=khoa` với "Tài khoản đã bị khóa. Liên hệ BTC."
- [x] `W/components/tickee/{account-menu,organization-switcher,bottom-tab-bar,dashboard-sidebar}.tsx`, `W/app/(dashboard)/btc/{no-organization,assigned-events}.tsx`, `W/app/(landing)/landing-cta.tsx` -- giao diện Tài khoản Thành viên theo AC và EXPERIENCE.md.
- [x] `W/app/(checkin)/events/[eventId]/*` -- header Màn quét có tên Sự kiện (chạm về "Sự kiện được giao" khi có nhiều hơn một) và menu tài khoản. Trước đó tách `CameraStep`, `NoAccessScreen` và header khỏi `checkin-event-screen.tsx` ra file riêng, không đổi hành vi (Quyết định 2, E5-5); ghi `note` cho `epic-5-retro-e5-5-no-ky-thuat` rằng phần tách file xong ở Story 11.1.
- [x] `W/app/(dashboard)/btc/[orgId]/su-kien/*`, `C/organizer/event-access-view.ts`, chuỗi thông báo trạng thái -- copy "Owner" → "BTC" ở bề mặt người không phải Owner; nhóm Google Sheets chỉ Owner thấy.
- [x] `apps/web/e2e/*`, `apps/web/e2e-fullstack/*` -- cập nhật `login`, `forgot-password`, `event-member-dashboard`, `checkin-scan`, `landing`, `event-google-sheets`; thêm ca Tài khoản Thành viên đăng nhập bằng tên đăng nhập.
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- `note` của `epic-5-retro-e5-2-realtime-o-cong`: phần "server đóng stream sau khoảng 15 phút" làm ở Story 11.1; `note` của `epic-10-retro-a4-dieu-kien-deploy`: "Story 11.4" → "Story 11.5".

**Acceptance Criteria:**
- Given migration chạy trên DB có dữ liệu Epic 10, when xong, then mọi dòng `users` có `kind` đúng luật backfill, mọi CHECK đứng, và bản api trước story chạy được trên schema mới.
- Given `member_account` đăng nhập, when gọi `GET /v1/identity/me`, then nhận `kind`, `username`, `displayName`, `organizationId`, `email` và `phone` rỗng.
- Given `member_account` có `consent_basis = 'owner_attested'`, when gọi route có `ConsentGuard`, then qua.
- Given web, Tài khoản Thành viên đăng nhập, when `events` rỗng / một / nhiều, then theo đúng ba nhánh trang đích của EXPERIENCE.md; danh sách nhiều Sự kiện sắp đang diễn ra → sắp diễn ra → đã kết thúc.
- Given web, Tài khoản Thành viên, when mở dashboard, then không có BTC switcher (đầu sidebar là tên BTC không chevron + bộ chọn "Sự kiện được giao"), `bottom-tab-bar` chỉ mục có quyền (một mục thì ẩn), menu tài khoản chỉ có tên hiển thị, tên đăng nhập, chuyển giao diện, "Đăng xuất".
- Given Tài khoản Thành viên mở Landing, when đã đăng nhập, then CTA là "Vào trang làm việc", không có form đăng ký.
- Given `pnpm typecheck`, dependency-cruiser và bộ cách ly, when chạy, then xanh; `identity` vẫn không phụ thuộc mô-đun nào.

## Implementation Notes

- **Contracts.** `member-accounts.ts` mới (`AccountKind`, `USERNAME`, `MEMBER_ACCOUNT_ROUTES`, `memberAccountRouteAllowed`, `MEMBER_ACCOUNTS_PER_ORG`, `MEMBER_GRACE_DAYS`, `ConsentBasis`); `Me` là discriminated union theo `kind` (`isMemberAccountMe`); `SignInLockedDetails.scope`; `OrgPermission.SHEETS_MANAGE`; mã lỗi mới (`EVENT_ACCESS_EXPIRED`, `EVENT_ACCESS_WINDOW_CLOSED` chỉ khai báo cho 11.4). Câu lỗi đăng nhập chung: "SĐT, email, tên đăng nhập hoặc mật khẩu chưa đúng."
- **Đăng nhập.** Thứ tự: `reserve` (identifier + IP theo nhánh) → tra tài khoản → `reserveUser` (`user:<id>`) → tài khoản khóa/xóa hay sai nhánh (username chỉ khớp `member_account`; email/SĐT không bao giờ khớp `member_account`) thì băm giả rồi `INVALID_CREDENTIALS` → Better Auth → kiểm lại `FOR SHARE` (thêm `disabled_at`, `deleted_at`, `username`). 5 lượt sai khóa cả bộ đếm `user:<id>`; `account:reset-password` xóa 3 khóa (SĐT, email, user).
- **`MemberAccountGuard`** (APP_GUARD số 2) đọc `req.route.path` và metadata `@RequirePermission`. Route `:eventId` chỉ được phép khi route khai báo quyền cấp Sự kiện, nên `POST /v1/me/events/:eventId/leave` (không có `@RequirePermission`) bị chặn với Tài khoản Thành viên (Thành viên không tự rời; 11.5 gỡ route). Route `@OptionalAuth` (xem trước lời mời, xem trước chuyển quyền, nhận link soát vé) không được miễn: Tài khoản Thành viên nhận `403 FORBIDDEN_ROLE`. `FORBIDDEN_ROLE` của guard này không có `details.permission` (chặn trước `PermissionGuard`); web không đọc trường đó. Tài khoản Thành viên không gọi được `/v1/identity/reauth`.
- **`effectivePermissions`** ở `event-access/effective-permissions.ts`; `memberStatusOf`, `activePermissionsInOrganization`, `eventMemberNamesOf`, `activeMemberUserIdsWithPermission`, `activeMembershipsOfUser` và resolver đi qua nó. Đường ghi dùng `memberRowOf` (dòng thô): lời mời, nhận link soát vé, rời Sự kiện, CAS của `revokeMemberOfEvent`. Danh sách Thành viên Sự kiện và CTV (`eventMembersOf`, `scannersOf`) vẫn hiện dòng thô để Owner thấy và thu hồi được dòng cũ. Tham số cửa sổ Sự kiện của `effectivePermissions` có sẵn nhưng 11.1 chưa áp ân hạn (11.4). `EventAccessContext.accessEndsAt` = min(`effective_end_at`, `cancelled_at`) cho người không phải Owner.
- **Realtime.** `RealtimeHub.open(req, res, filter, subscriber?)`; trần đời 15 phút + ngẫu nhiên ≤ 60 giây (`maxLifetimeMs`, `lifetimeJitterMs` cấu hình được cho test); đóng ở `validUntil` (stream Soát vé của người không phải Owner: `accessEndsAt`); tín hiệu nội bộ `access_changed` đi chung kênh `NOTIFY`, không bao giờ đẩy ra client (`realtime.accessChanged(tx, …)`). Phát ở: thu hồi (kể cả rời), khôi phục, sửa quyền Thành viên Sự kiện, thu hồi/khôi phục CTV (`setScannerStatus`), nhận quyền Owner (Owner cũ và mới). Stream Đơn công khai chỉ có trần đời.
- **Owner.** `acceptOwnershipTransfer` và `createOrganizationFor` từ chối `member_account` (`403 FORBIDDEN_ROLE`) dù guard đã chặn route (AD-19).
- **Sheets.** Ba route `SHEETS_MANAGE`; cấp grant chỉ Owner (`isOwnerOf`); danh mục `sheets_auth_revoked` khai `sheets.manage` nên email và banner chỉ Owner; câu cuối email: "Bạn nhận email này vì là Owner của BTC tổ chức …". Job một lần `SheetOwnerOnlyWorker` (vai worker) ghi đè refresh token bằng ciphertext của chuỗi rỗng (CHECK `sheet_connections_refresh_token_check` không nhận chuỗi trống) trong cùng UPDATE; mỗi BTC một transaction, đọc Owner hiện tại trong đó.
- **Web.** Ô định danh, copy tạm khóa theo `scope`, chặn tên đăng nhập ở quên mật khẩu, `ACCOUNT_DISABLED` → `/dang-nhap?ly-do=khoa`, sidebar/menu/bottom-tab/trang đích/landing cho Tài khoản Thành viên, tách `checkin-event-screen.tsx` rồi thêm header, copy "BTC", Sheets chỉ Owner; e2e cập nhật kèm ca đăng nhập bằng tên đăng nhập. Màn "không có quyền" của Màn quét chưa có menu tài khoản. Thứ tự đang diễn ra → sắp diễn ra → đã kết thúc áp cho mọi danh sách "Sự kiện được giao".
- **Test api đổi sang fixture `member_account` (Quyết định 1).** Fixture `test/support/member-accounts.ts` (`createMemberAccount`, `signUpMemberAccount`); `signUpEventMember`, `signUpOrgMember`, `signUpMember` tạo Tài khoản Thành viên. Đã đổi: `checkin/*` (scan, lookup, checkers, checker-accept, checker-invite, checkin-access, checkin-live), `event/*` (form, events, ticket-types, event-status, publish, event-payout-account, event-image-rate-limit, event-cancel), `event-access/*` (guard, event-members, event-member-management, event-invitations, invitation-resend, leave-event), `organizer/*` (permission-guard, members, organization-event-members, ownership-transfer, payout-account, token-alert, token, contact-phone, isolation), `reporting/*` (organization-live, notices, organization-sales), `integration/*` (google-sheets, sheet-reconnect), `identity/*` (password-sign-in, register-invited, account-reset-password-cli), `telemetry/log-context`. Test chỉ kiểm luồng lời mời, link soát vé, rời Sự kiện giữ tài khoản Tickee và thêm kiểm dòng đó không cho quyền gì (`canScan: false`, `403 NOT_A_MEMBER`, memberships rỗng). Test mới: `identity/member-accounts.test.ts` (I/O Matrix), `identity/member-accounts-migration.test.ts` (backfill, trigger, CHECK, tương thích ngược), `platform/realtime-lifetime.test.ts` (trần đời, `validUntil`, `access_changed`, thu hồi qua HTTP), `integration/sheet-owner-only.test.ts` (job một lần), hai ca stream CTV trong `checkin-live`, lượt "cách ly Tài khoản Thành viên" trong `organizer/isolation.test.ts`.

## Spec Change Log

- **Backfill `kind` theo `isBuyerRow`, không theo `credential`.** Design Notes ghi "không có `accounts` `credential` → `buyer_record`"; tài khoản cũ đăng nhập bằng mã (chưa đặt mật khẩu) cũng không có `credential` nên sẽ bị xếp nhầm. Migration dùng đúng quy tắc dòng người mua của `identity.isBuyerRow`. `upsertCredential` (đặt mật khẩu) chuyển `buyer_record` → `owner_account`.
- **`kind` được bảo vệ bằng trigger, không bằng grant.** `grants.ts` bảo vệ `organization_id`; `kind` vẫn UPDATE được bởi `tickee_app` vì `buyer_record` → `owner_account` là đường ghi hợp lệ. Trigger `users_kind_guard` chặn mọi chiều khác ở DB cho mọi role. `event_members.assigned_by` chưa vào danh sách cột cấm UPDATE (11.3 ghi cột này).
- **Trigger tương thích ngược `events_cancelled_at_fill`.** CHECK `events_cancelled_at_check` sẽ làm hỏng lệnh hủy của bản api cũ (không đặt `cancelled_at`) trong lúc cuốn chiếu; trigger đặt `now()` khi thiếu. Gỡ ở migration phiên bản 2 (11.5).
- **`setScannerStatus` cũng phát `access_changed`** (thu hồi/khôi phục CTV), ngoài các lệnh nêu ở task.

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Hướng |
|---|-----|-----------|---------|------------|-------|
| 1 | verification-gap, blind | `access_changed` của khôi phục, sửa quyền, nhận chuyển Owner không có test đầu-cuối | medium | Gap đã kiểm sẵn: không test nào mở stream trước PATCH quyền, `/restore` hay `ownership-transfers/accept`; xóa lời gọi không làm đỏ test | patch |
| 2 | verification-gap | Nhánh khác BTC và khóa/xóa của `effectivePermissions` chưa có test | high | Gap đã kiểm sẵn: `/v1/checkin/events/:eventId` không có `:orgId`, dòng 61 là rào duy nhất của cách ly BTC (AD-13) | patch |
| 3 | verification-gap | Không test nào cho thấy `SheetOwnerOnlyWorker` xếp job lúc khởi động | medium | Gap đã kiểm sẵn: grep `SheetOwnerOnlyWorker`/queue trong `test/` rỗng | patch |
| 4 | verification-gap | Nhánh tài khoản đã xóa của `MemberAccountGuard` (401 + xóa session) chưa có test | low | Gap đã kiểm sẵn; 11.2 thêm lệnh xóa tài khoản và xóa session, đây là lớp phòng thủ thêm | defer (11.2) |
| 5 | blind, edge | `closeStreamsOf` bỏ qua `organizationId`: đổi quyền ở một BTC đóng stream ở BTC khác | low | `realtime-hub.ts:317-326` chỉ so `userId`/`eventId`; tín hiệu có `organizationId` (`notify.ts:18`). Sửa một dòng | patch |
| 6 | blind, verification-gap | Chú thích lỗi thời: `sheet-revocation.ts:26` ("chưa có nơi gọi") và `EffectiveEventWindow` ("bên gọi truyền `null`") | low | `ownership-transfer.flow.ts` gọi `revokeSheetConnectionsOfGrantor`; `event-access-resolver.impl.ts:28` truyền cửa sổ thật. Sửa trực tiếp | patch |
| 7 | blind, edge | Dòng người mua do bản api cũ chèn trong lúc cuốn chiếu nhận `kind = owner_account` mãi mãi | medium | `0060` đặt `DEFAULT 'owner_account'`; `users_kind_guard` cấm `owner_account → buyer_record`. Chưa golive nên chỉ cần đóng trước khi lên production; chỗ sửa tự nhiên là migration phiên bản 2 | defer (11.5) |
| 8 | blind | `Me` là union bắt buộc `kind`: web mới gọi api cũ thì `fetchMe` hỏng | maybe-false | Chỉ xảy ra nếu web lên trước api; chưa thấy thứ tự triển khai ghi ở đâu. Nếu đúng: medium | defer (11.5) |
| 9 | blind | Job một lần Sheets chạy lại mỗi lần worker khởi động, không có kế hoạch gỡ | low | `sheet-owner-only-jobs.ts:41-56`; chạy lại không đổi gì nhưng là mã một lần không có hạn | defer (11.5) |
| 10 | blind, edge | Bộ đếm `user:<id>` để lộ email/SĐT cùng tài khoản; khóa được Tài khoản Thành viên từ mọi IP | low | Khóa theo tài khoản là hành vi I/O Matrix yêu cầu; liên kết email↔SĐT cần biết sẵn cả hai. Sửa cần thêm nhánh | reject |
| 11 | blind | Hủy/kết thúc Sự kiện, đăng xuất, đặt lại mật khẩu không đóng stream; `sessionId` không dùng | low | Stream chỉ đẩy tín hiệu làm mới, không dữ liệu; lần đọc lại bị guard chặn; trần 15 phút là lưới chặn theo AD-17. Sửa cần phát tín hiệu theo Sự kiện/session | reject |
| 12 | blind | Câu "Tài khoản đã bị khóa" có thể mất nếu request đầu chạm guard là EventSource | low | Hiếm; sửa cần thêm dấu vết trạng thái | reject |
| 13 | blind | Bất biến A7 (không SĐT, email thật, `platform_admin`) không ép ở DB; `meOf` với `organizationId` null | low | Các route đó nằm ngoài danh sách cho phép của `MemberAccountGuard`; CHECK `users_member_account_organization_check` loại trường hợp `organizationId` null (false cho phần `meOf`) | reject |
| 14 | blind | Task đánh dấu xong nhưng file không có trong diff (`dashboard-sidebar.tsx`, `e2e-fullstack/*`, `event-google-sheets.spec.ts`, `event-cancel.flow.ts`, snapshot) | false | Đầu sidebar làm ở `organization-switcher.tsx`; `cancelled_at` đặt ở `cancelEventRow` (`event-status.service.ts`); nhóm Sheets ẩn qua `event-access-view.ts` (`sheets: OWNER_ONLY`) và e2e mock xanh; snapshot chỉ bị loại khỏi file diff review | reject |
| 15 | blind | Mâu thuẫn trong Design Notes của spec (backfill theo `credential`, `@AllowAnonymous`) | — | Sửa là sửa spec của build này; Spec Change Log đã ghi lệch backfill | reject |
| 16 | blind | Thiếu test cho đăng nhập tài khoản khóa/xóa, khóa `user:<id>` chéo email/SĐT, `createOrganizationFor` từ chối | false | `member-accounts.test.ts:87-95`, `password-sign-in.test.ts:184-282`, `organization-creation` test đã kiểm | reject |
| 17 | edge | Tài khoản Tickee nhận link soát vé → ghi dòng không cho quyền gì | false | Đúng Quyết định 1: lời mời và link vẫn chạy tới 11.5, người nhận không có quyền | reject |
| 18 | edge | Tài khoản Thành viên bị khóa gọi đăng xuất → 403, cookie còn | low | Guard đã xóa session; web xử lý `ACCOUNT_DISABLED` bằng xóa cache và về `/dang-nhap?ly-do=khoa` | reject |
| 19 | edge | Tài khoản Thành viên mở trang xem trước `@OptionalAuth` → 403 chung | low | Implementation Notes ghi rõ; Tài khoản Thành viên không có lý do nhận các link này | reject |
| 20 | edge | `kind` không nằm trong cột cấm UPDATE của `grants.ts` | low | Lệch spec đã ghi ở Spec Change Log; trigger `users_kind_guard` chỉ cho `buyer_record → owner_account` | reject |

## Design Notes

- **Backfill `kind`.** Dòng có tài khoản đăng nhập (`accounts` provider `credential`) → `owner_account`; dòng không có (bản ghi do `findOrCreateUserByEmail` tạo) → `buyer_record`. Mã mới: `insertUser` và `createAccount` đặt `owner_account`, `findOrCreateUserByEmail` đặt `buyer_record`. Spine ghi "backfill theo `members`"; luật này chi tiết hơn và không đổi kết quả cho Owner.
- **Tạm khóa theo IP hay theo tài khoản.** `SIGN_IN_LOCKED` thêm `details.scope: 'account' | 'ip'`, nên câu "BTC có thể gỡ tạm khóa" chỉ hiện khi khóa theo tài khoản. Bỏ được `[ASSUMPTION]` ở EXPERIENCE.md và epics. Khóa IP nhánh username dùng khóa HMAC riêng (`ip-username:<ip>`, ngưỡng 100) để không cộng dồn với nhánh email/SĐT (30).
- **Danh sách route cho phép.** `MEMBER_ACCOUNT_ROUTES` trong contracts gồm mẫu tường minh (`GET /v1/identity/me`, `GET /v1/me/memberships`, `POST /v1/identity/sign-out`) và hai luật: mẫu có `:eventId`, mẫu có `:orgId` khai báo quyền cấp Sự kiện (đọc metadata `@RequirePermission`). Route `@Public`/`@AllowAnonymous` không bị chặn. Mọi route khác → `403 FORBIDDEN_ROLE`.
- **Sheets: job một lần.** Worker enqueue `integration.revoke-non-owner-sheet-grants` lúc khởi động với `singletonKey` cố định; handler chỉ chuyển `auth_revoked` (`grantor_removed`) kết nối chưa `auth_revoked` có người cấp không phải Owner hiện tại, nên chạy lại vô hại.
- **E5-2.** Trần đời 15 phút + jitter của AD-17 là một phần action item `epic-5-retro-e5-2-realtime-o-cong`; phần heartbeat có tên và watchdog client vẫn mở.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm --filter @tickee/api test` -- expected: xanh, gồm `isolation.test.ts`, `dependency-rules.test.ts`, test identity mới.
- `pnpm --filter @tickee/api lint:deps` và `pnpm --filter @tickee/web lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` và `pnpm --filter @tickee/web test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`.
