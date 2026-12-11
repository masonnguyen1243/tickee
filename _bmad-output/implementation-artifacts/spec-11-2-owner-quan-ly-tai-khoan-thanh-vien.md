---
title: 'Story 11.2: Owner quản lý Tài khoản Thành viên'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '5859ea027068bf9a07903886928a62f2305baa27'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 11.1 dựng nền Tài khoản Thành viên nhưng chỉ test tạo được chúng. Owner chưa có cách tạo, khóa, mở khóa, đặt lại mật khẩu, gỡ tạm khóa đăng nhập hay xóa tài khoản cho người làm cùng. Trang "Thành viên" cấp BTC vẫn là bảng chỉ đọc của Story 10.5-c.

**Approach:** Thêm các lệnh vòng đời Tài khoản Thành viên. Lệnh chỉ chạm `users` nằm ở `identity`; lệnh chạm thêm `event_members` (xóa) hoặc cần khóa dòng BTC (tạo) đi qua `flows`. Thêm grant xác nhận lại theo nhóm (AD-26) và email tóm tắt gom 5 phút cho Owner (AD-12). Thay trang "Thành viên" cấp BTC bằng `member-accounts` và `member-account-form` theo EXPERIENCE.md.

## Boundaries & Constraints

**Always:**
- Nguồn: AC Story 11.2 trong `epics.md`, AD-12, AD-13, AD-17, AD-26, AD-30, AD-31 (spine 09/12/2026), EXPERIENCE.md mục `member-accounts`, `member-account-form`, bảng trạng thái dòng 353–386. Lệch spine ghi ở Design Notes.
- Mọi route của story này nằm dưới `/v1/orgs/:orgId/member-accounts` và cần `@RequirePermission(Permission.MEMBERS_MANAGE)`. Trong `tx`, trước khi ghi, kiểm lại người gọi còn là Owner (`isOwnerOf(tx, …, { lock: 'share' })`; sai → `403 FORBIDDEN_ROLE`).
- Thứ tự khóa toàn cục: `organizations` → `member_username_prefixes` → `users` → `event_members`. Khóa, mở khóa, xóa, đặt lại mật khẩu dùng `lockMemberAccount(tx, id, orgId, 'update')`. Id của BTC khác, của tài khoản không phải `member_account` hoặc đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`.
- Xác nhận lại theo nhóm chỉ cho tạo, đặt lại mật khẩu và mở khóa. Khóa, xóa và gỡ tạm khóa không hỏi. Một grant nhóm dùng được nhiều lần trong 300 giây, trong cùng session. Grant dùng một lần của các thao tác khác giữ nguyên hành vi cũ.
- Mật khẩu theo schema `Password`; không bao giờ có trong response, log, audit hay email. Audit `member_account.created` không ghi tên đăng nhập hay tên hiển thị.
- Khóa, đặt lại mật khẩu, xóa phát `realtime.accessChanged(tx, { userId, organizationId })` trong cùng `tx`. Đặt lại mật khẩu, xóa và mở khóa xóa mọi session của tài khoản trong cùng `tx`. Khóa không xóa session: request kế tiếp gặp `MemberAccountGuard` (`403 ACCOUNT_DISABLED`, guard xóa session đó).
- Email tóm tắt chỉ gửi Owner, enqueue bằng chính `tx` của lệnh. Mỗi thao tác nhóm có mặt trong đúng một email.
- Web chỉ dùng lại `Dialog`, `AlertDialog`, `DropdownMenu`, `status-badge`, `empty-state`, `Table`. Copy cho Owner. Mọi chuỗi trong EXPERIENCE.md dùng nguyên văn.
- Liệt kê mọi đường ghi vào `users` (A7, Code Map). Bất biến chung: chỉ `identity` ghi các cột của `member_account`; `kind` của `member_account` không đổi.

**Never:**
- Không gán Tài khoản Thành viên vào Sự kiện, không sửa tab Thành viên hay Check-in của Sự kiện, không `Combobox` (Story 11.3).
- Không ân hạn, `EVENT_ACCESS_EXPIRED` (Story 11.4).
- Không gỡ lời mời, link soát vé, "Rời Sự kiện"; không gỡ route `GET /v1/orgs/:orgId/event-members` của bảng 10.5-c (web thôi gọi; route gỡ ở Story 11.5).
- Không cho Owner xem lại mật khẩu đã đặt; không gửi mật khẩu qua email.
- Không tách `members-tab.tsx`, `event-members.ts` (A6, chưa có hạn; story này không chạm hai file đó).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Tạo lần đầu | BTC chưa có tiền tố, `prefix: "clbabc"`, `name: "Lan"`, grant nhóm hợp lệ | `201`, tài khoản `clbabc.lan`, tiền tố ghi trong cùng `tx` | N/A |
| Thiếu tiền tố lần đầu | BTC chưa có tiền tố, không `prefix` | Không tạo | `400 VALIDATION_FAILED` (issue `prefix`) |
| Tiền tố khác tiền tố đã chốt | BTC có `clbabc`, gửi `prefix: "abc"` | Không tạo | `409 USERNAME_PREFIX_LOCKED`, `details.prefix = "clbabc"` |
| Tiền tố của BTC khác | `prefix` đã thuộc BTC B, kể cả khi vỡ unique lúc commit | Không tạo | `409 USERNAME_PREFIX_TAKEN` |
| Tên đã dùng | `clbabc.lan` đã có, kể cả đã xóa | Không tạo | `409 USERNAME_TAKEN` |
| Đủ 200 | 200 tài khoản chưa xóa | Không tạo | `409 MEMBER_ACCOUNT_LIMIT` |
| Thiếu xác nhận người dùng | `ownerAttested` thiếu hay `false` | Không tạo | `400 VALIDATION_FAILED` |
| Gửi lại cùng khóa | Cùng `Idempotency-Key` sau lần thành công | `200`, tài khoản đã tạo, không tạo thêm, không mật khẩu | N/A |
| Tạo quá nhanh | Vượt ngưỡng tạo theo Owner | Không tạo | `429 RATE_LIMITED`, `Retry-After` |
| Chưa xác nhận lại | Tạo, đặt lại mật khẩu hoặc mở khóa khi không có grant nhóm còn hạn | Không ghi | `403 REAUTH_REQUIRED` |
| Grant nhóm dùng lại | Hai lệnh nhóm trong 300 giây, cùng session, cùng một token | Cả hai qua | N/A |
| Grant nhóm ở thao tác khác | Token nhóm gửi cho lệnh ngoài nhóm (vd liên kết tài khoản nhận tiền) | Không qua | `403 REAUTH_REQUIRED` |
| Khóa | Tài khoản có stream SSE mở | `disabled_at` đặt, stream đóng, `event_members` giữ | Request kế tiếp của người đó → `403 ACCOUNT_DISABLED` |
| Gỡ tạm khóa | Có khóa `username:` và `user:`, cùng khóa IP | Xóa hai khóa tài khoản, giữ khóa IP | N/A |
| Xóa | Tài khoản gán ở 2 Sự kiện, có stream mở | `deleted_at` đặt, session xóa, 2 dòng `event_members` `revoked`, stream đóng | Session cũ còn sót → `401 UNAUTHENTICATED` |
| Id ngoài phạm vi | Owner BTC A gọi mọi route `:accountId` với id của BTC B, của `owner_account` hay đã xóa | Không ghi | `404 MEMBER_ACCOUNT_NOT_FOUND` |
| Không phải Owner | Thành viên Sự kiện hoặc Tài khoản Thành viên gọi route bất kỳ | Không ghi | `403` |

## Quyết định (Mason, 10/12/2026)

1. **Ngưỡng tạo quá nhanh: 50 Tài khoản Thành viên mỗi 60 phút cho mỗi Owner** (đếm mọi BTC của Owner đó, trong Postgres theo AD-31), khai thành hằng trong contracts.

</frozen-after-approval>

## Code Map

`A/` = `apps/api/src`, `W/` = `apps/web`, `C/` = `packages/contracts/src`.

- `A/modules/identity/member-accounts.ts` -- 11.1 có sẵn `memberAccountScope` (khớp cả dòng đã xóa: danh sách tự lọc `deleted_at IS NULL`), `lockMemberAccount(tx, id, orgId, 'share'|'update')`, `memberAccountNotFound`, `memberAccountStatesOf`. Thêm các lệnh vòng đời ở đây hoặc ở file mới cùng mô-đun.
- `A/modules/identity/accounts.ts` -- `setPassword(tx, auth, userId, pw)` (:283; `upsertCredential` chỉ đổi `kind` khi `buyer_record`, an toàn với `member_account`), `revokeAllSessions(tx, userId)` (:307, grant xác nhận lại xóa theo nhờ cascade). `insertUser` (:176) chỉ tạo `owner_account`: cần hàm chèn `member_account` mới, kèm dòng `accounts` credential (`account_id = userId`, `provider_id = 'credential'`) như fixture `apps/api/test/support/member-accounts.ts:53-90`.
- `A/modules/identity/sign-in-rate-limit.ts` -- `clearSignInLockouts(db, secret, { username, userId })` (:59; chưa xuất ở `identity/index.ts`), `signInLimiterKey('username', …)`, `signInUserKey(id)` (:37-40), HMAC bằng `BETTER_AUTH_SECRET`. Trạng thái "Tạm khóa đăng nhập" của danh sách = có `sign_in_locks.locked_until > now()` cho một trong hai key đó.
- `A/modules/identity/identity.service.ts` -- `signInWithPassword` (:48) và `credentialUnchanged` (:139) đọc `users FOR SHARE` rồi hủy phiên vừa cấp nếu hash, `disabled_at`, `deleted_at` đổi, nên lệnh khóa, xóa, đặt lại mật khẩu phải `FOR UPDATE` trước `revokeAllSessions`. Ghi `last_signed_in_at` ở nhánh đăng nhập thành công.
- `A/modules/identity/reauth.service.ts`, `reauth.controller.ts`, `reauth-rate-limit.ts`, schema `reauthGrants` (`identity/schema.ts:286`) -- grant hiện dùng một lần (`used_at`), TTL `REAUTH_TTL_SECONDS = 300`, `consumeReauth` (:91), `assertReauth` (:109), sai 5 lần → `429 REAUTH_LOCKED` 900 giây (giữ nguyên). Người dùng: `payout-account.service.ts`, `organizer.service.ts:240`, `flows/event-payout.flow.ts:46`, `flows/ownership-transfer.flow.ts:136`: không đổi hành vi.
- `A/modules/organizer/organizer.service.ts:115` `isOwnerOf(db, userId, orgId, { lock })`, `organization-lock.ts` `lockOrganizationRow(tx, ctx)` (FOR UPDATE). Không có `assertOwner`.
- `A/flows/event-members.flow.ts:165` `revokeEventMember(tx, boss, scope, eventId, userId, actorUserId, reason)` -- gọi `revokeMemberOfEvent`, phát `access_changed`, thu hồi kết nối Sheets của người cấp. Bên gọi khóa Sự kiện trước (`lockEventForCheckerInvite`) và `SheetRevocationQueues.ready()`. Mẫu flow + controller: `flows/event-members.controller.ts:36`, đăng ký ở `flows/flows.module.ts:54-85`.
- `A/platform/http/idempotency-key.ts` `idempotencyKeyOf`; mẫu bắt vỡ unique rồi đọc lại bên thắng: `ordering/orders.service.ts:105-160`. Constraint: `users_organization_id_creation_idempotency_key_key`.
- `A/platform/rate-limit/rate-limit.ts` -- `advisoryLock`, `retryAfterSeconds`, `lockWindowAtLatest`; mỗi bộ đếm giữ bảng riêng (mẫu `event/event-image-rate-limit.ts`).
- `A/platform/jobs/queue.ts` `defineQueue`, `.enqueue(boss, tx, payload, { startAfter, singletonKey, singletonSeconds, singletonNextSlot })`, `fanOut`; mẫu email cho Owner: `organizer/event-payout-jobs.ts` (job gốc chốt Owner rồi `fanOut` theo người nhận), worker đăng ký ở `organizer/organizer-jobs.module.ts`. Mẫu debounce: `integration/sheet-flush-queue.ts:48`.
- `A/platform/audit/audit.ts` -- union `AuditAction` chưa có `member_account.*`; gọi `audit.record(tx, { actorUserId, organizationId, action, target, changedFields })`.
- `A/platform/realtime/notify.ts:81` `realtime.accessChanged(tx, { userId, organizationId, eventId? })`.
- **Đường ghi vào `users` (A7):** `accounts.ts` `insertUser` (INSERT `owner_account`), `createAccount` (buyer → owner), `setLoginPhone`, `attachEmail`, `upsertCredential` (buyer → owner); `user-directory.ts` `findOrCreateUserByEmail` (INSERT `buyer_record`), `setPlatformAdmin` (CLI); `identity.service.ts` `recordConsent`. Story này thêm: chèn `member_account`, đặt/xóa `disabled_at`, đặt `deleted_at`, `last_signed_in_at`. Bảo vệ DB: trigger `users_kind_guard`, `UPDATE_PROTECTED_COLUMNS` (`platform/db/grants.ts:34`). Ghi `member_username_prefixes`: chỉ lệnh tạo.
- `C/member-accounts.ts` (`USERNAME_PREFIX_PATTERN`, `USERNAME_NAME_PATTERN`, `Username`, `MEMBER_ACCOUNTS_PER_ORG`), `C/errors.ts:364-377` (mã lỗi đã khai), `C/identity.ts` (`Password` :46, `ReauthRequest` :307, `REAUTH_HEADER`), `C/order.ts:91` `IDEMPOTENCY_KEY_HEADER`, `C/jobs.ts` `JobQueue`.
- `W/app/(dashboard)/btc/[orgId]/thanh-vien/{page,members-manager}.tsx`, `W/lib/organizer/{members-view,member-label}.ts`, `W/e2e/members.spec.ts` -- bảng 10.5-c sẽ bị thay. Đã grep Review Triage Log các spec trước theo `members-manager`, `MembersManager`, "Thành viên theo Sự kiện": không lời bác nào dựa vào bảng này.
- `W/lib/auth/reauth.ts` (`requestReauth`, `withReauthHeader`, `withReauth` mở `ReauthDialog` toàn cục ở `W/app/providers.tsx:69`) -- chưa có dạng "bước trong cùng Dialog".
- `W/components/tickee/{confirm-dialog,password-field,password-rules,status-badge,empty-state,page-heading}.tsx`, `W/components/ui/{dialog,dropdown-menu,table,checkbox}.tsx` -- chưa có `alert-dialog`; gói `radix-ui` đã có. `PasswordField` mặc định ẩn, không `aria-pressed`. `W/lib/clipboard.ts` `copyWithToast` chưa có nhãn "Đã sao chép" 2 giây. Chưa có hàm sinh mật khẩu.
- `W/lib/auth/form-errors.ts`, `W/lib/api/errors.ts` -- mẫu map mã lỗi sang `{ field, message }`; `waitMessage` cho "Thử lại sau {n} phút".
- `W/app/providers.tsx:13-60`, `W/components/tickee/dashboard-shell.tsx:505-520`, `W/lib/auth/return-to.ts` -- 401 đang về đăng nhập không lý do; câu "Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC." chưa có.
- Mẫu bảng ≥ `md` / thẻ < `md`: `W/app/(dashboard)/btc/[orgId]/don-hang/organization-orders.tsx:101/163`; tìm kiếm debounce `W/lib/use-debounced-value.ts`; Idempotency-Key phía web: `refund-section.tsx:170` (`useRef`), `newFunnelId` (`W/lib/event/funnel.ts:12`).
- e2e: `W/e2e/organizer-mock.ts` (`mockOrganizerApi`, CORS đã cho `x-reauth-token`, `idempotency-key`), `W/e2e/identity-mock.ts` (`memberMe`), mẫu xác nhận lại `W/e2e/ownership-transfer.spec.ts:39-60`.
- Test api: `apps/api/test/organizer/isolation.test.ts` (route tự dò qua `test/organizer/routes.ts`; bảng `reauthRoutes` :459; phần Tài khoản Thành viên :833), `test/identity/harness.ts:190` `reauthToken`, mẫu đồng thời bằng khóa + `pg_stat_activity` ở `test/payment/ipn-concurrency.test.ts:63-80`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/drizzle/0061_member_account_management.sql` + schema -- `reauth_grants.scope` (text, NULL = grant dùng một lần như cũ, `'member_accounts'` = grant nhóm); `users.last_signed_in_at`; bảng giới hạn tạo theo Owner; bảng hoặc cột lưu mốc đã gửi email tóm tắt theo BTC. Chỉ thêm, có backfill nếu cần (AD-36).
- [x] `C/member-accounts.ts`, `C/identity.ts`, `C/jobs.ts`, `C/errors.ts` -- schema `CreateMemberAccountRequest`, `ResetMemberAccountPasswordRequest`, `MemberAccountSummary` (`id`, `username`, `displayName`, `status`: `active` | `disabled` | `sign_in_locked`, `events: { id, name }[]` chỉ dòng còn quyền theo `effectivePermissions`, `lastSignedInAt`), `MemberAccountList` (`prefix`, `count`, `limit`, `accounts`); `ReauthRequest.scope?: 'member_accounts'`; hằng ngưỡng tạo 50 / 60 phút (Quyết định 1); queue `organizer.notify-member-account-changed`.
- [x] `A/modules/identity/*` -- grant nhóm: `reauth` nhận `scope`, `assertReauthGroup(tx, { userId, sessionId, token, scope })` chỉ kiểm (không đặt `used_at`), `consumeReauth` và `assertReauth` từ chối token có `scope`; lệnh `createMemberAccountRow`, `disableMemberAccount`, `enableMemberAccount`, `resetMemberAccountPassword`, `unlockMemberAccountSignIn`, `markMemberAccountDeleted`, `memberAccountsOf` (danh sách); xuất `clearSignInLockouts`; `last_signed_in_at` ở đăng nhập thành công.
- [x] `A/flows/member-accounts.flow.ts` + `member-accounts.controller.ts` + `flows.module.ts` -- 7 route: `GET /v1/orgs/:orgId/member-accounts`; `POST …/member-accounts` (Idempotency-Key, grant nhóm, giới hạn tạo, khóa dòng BTC rồi `member_username_prefixes`); `POST …/:accountId/disable`; `POST …/:accountId/enable` (grant nhóm); `POST …/:accountId/reset-password` (grant nhóm); `POST …/:accountId/unlock-sign-in`; `DELETE …/:accountId` (khóa tài khoản `FOR UPDATE`, rồi từng Sự kiện đang có dòng `active`: `lockEventForCheckerInvite` + `revokeEventMember`, rồi `deleted_at`, `revokeAllSessions`, `access_changed`). Thao tác đã ở trạng thái đích (khóa tài khoản đã khóa, mở khóa tài khoản đang mở, gỡ khi không tạm khóa) trả `204`, không ghi, không audit.
- [x] `A/platform/audit/audit.ts` -- `member_account.created|disabled|enabled|deleted|password_reset|sign_in_unlocked`.
- [x] `A/modules/organizer/member-account-notice-jobs.ts` (hoặc tương đương) + `organizer-jobs.module.ts` -- tạo, đặt lại mật khẩu, mở khóa enqueue `organizer.notify-member-account-changed` bằng `tx` với `singletonKey` theo BTC, chạy sau 5 phút; job đọc audit nhóm của BTC từ mốc đã gửi, gửi một email cho mỗi Owner hiện tại (tên đăng nhập, thao tác, giờ, người làm), rồi dời mốc. Không có thao tác mới thì không gửi.
- [x] `apps/api/test/identity/member-account-management.test.ts`, `test/flows/member-accounts.test.ts` (hoặc chia theo mô-đun) -- mọi dòng I/O Matrix; đồng thời bằng khóa + `pg_stat_activity`: hai lệnh tạo ở tài khoản thứ 200 chỉ một thành công, hai BTC giành cùng tiền tố chỉ một thành công; email gom: ba thao tác trong 5 phút → một email, thao tác sau đó → email kế; đăng nhập sau khi khóa/xóa/đặt lại mật khẩu cũ bị từ chối; mục hoãn 11.2: session của tài khoản đã xóa → `401 UNAUTHENTICATED`, session bị xóa (`member-account.guard.ts:51-53`).
- [x] `apps/api/test/organizer/isolation.test.ts` -- lượt Owner BTC A gọi mọi route `:accountId` với id của BTC B, của `owner_account`, của tài khoản đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`; Thành viên Sự kiện và Tài khoản Thành viên → `403`; route mới vào `reauthRoutes`; lượt stream SSE của Tài khoản Thành viên đóng khi khóa, xóa, đặt lại mật khẩu.
- [x] `W/components/ui/alert-dialog.tsx`, `W/lib/auth/generate-password.ts`, `W/components/tickee/password-field.tsx`, `W/components/tickee/copy-button.tsx` (mới) -- `AlertDialog` từ `radix-ui`; sinh mật khẩu 16 ký tự bằng `crypto.getRandomValues`, không `l 1 I O 0`, luôn đạt `Password`; `PasswordField` thêm biến thể hiện chữ mặc định với `aria-pressed`; nút sao chép đổi nhãn "Đã sao chép" 2 giây, clipboard bị chặn thì chọn chữ kèm "Chưa sao chép được — chọn và sao chép tay."
- [x] `W/lib/organizer/member-accounts.ts` (api, query key, view), `W/lib/auth/reauth.ts` -- lớp api 7 route; grant nhóm giữ trong bộ nhớ trang tới `expiresAt` để thao tác nhóm kế tiếp không hỏi lại; bước xác nhận lại trong `Dialog` gọi `requestReauth(password, 'member_accounts')`. "Mở khóa" (không có Dialog riêng) dùng `ReauthDialog` toàn cục với cùng scope.
- [x] `W/app/(dashboard)/btc/[orgId]/thanh-vien/*` -- thay `MembersManager` bằng `member-accounts` + `member-account-form` + đặt lại mật khẩu + `AlertDialog` Khóa/Xóa theo EXPERIENCE.md (bảng ≥ `md`, thẻ < `md`, tìm và lọc phía client, bộ đếm, dòng tiền tố, dòng phụ email, focus khi đóng). Dòng hiển thị "Đăng nhập gần nhất {ngày giờ}" hoặc "Chưa đăng nhập" (Design Notes). Gỡ `members-view.ts`, `member-label.ts` nếu không còn ai dùng.
- [x] `W/app/providers.tsx` hoặc `dashboard-shell.tsx`, `W/lib/auth/return-to.ts`, `W/app/(public)/dang-nhap/*` -- `401` khi `Me` đang cache là `member_account` → xóa cache, về `/dang-nhap?ly-do=phien-ket-thuc` với "Phiên đăng nhập đã kết thúc. Đăng nhập lại hoặc liên hệ BTC."
- [x] `W/e2e/members.spec.ts` (viết lại), `W/test/*` -- danh sách, trống, đủ 200, từ 180 warning, tìm, lọc; tạo lần đầu và lần sau; từng mã lỗi giữ dữ liệu; xác nhận lại trong cùng Dialog rồi không hỏi lại trong 5 phút; lỗi mạng thử lại cùng `Idempotency-Key` và vẫn hiện mật khẩu từ form; sao chép; cảnh báo đóng khi chưa sao chép; Khóa, Mở khóa, Đặt lại mật khẩu, Gỡ tạm khóa, Xóa; 320px không cuộn ngang; Thành viên không phải Owner thấy "Chỉ Owner"; Tài khoản Thành viên bị đặt lại mật khẩu về đăng nhập với câu phiên kết thúc. Unit test cho sinh mật khẩu và chuẩn hóa phần tên.

**Acceptance Criteria:**
- Given Owner mở trang "Thành viên", when có tài khoản, then bảng hiện mọi tài khoản chưa xóa với trạng thái, Sự kiện đang gán (chỉ dòng còn quyền), đăng nhập gần nhất; bấm tên Sự kiện mở tab Thành viên của Sự kiện đó.
- Given BTC chưa có tài khoản nào, when trang mở, then `empty-state` "Chưa có tài khoản nào." + "Tạo tài khoản".
- Given Owner tạo tài khoản, đặt lại mật khẩu rồi mở khóa trong 5 phút, when xong, then Owner nhận đúng một email tóm tắt ba thao tác, không chứa mật khẩu.
- Given Owner đã tạo tài khoản, when mạng lỗi sau khi server tạo xong rồi Owner bấm "Thử lại", then server trả tài khoản đã tạo và bước kết quả hiện đúng mật khẩu Owner vừa nhập.
- Given `pnpm typecheck`, dependency-cruiser, bộ cách ly, when chạy, then xanh; `identity` vẫn không phụ thuộc mô-đun nào.

## Implementation Notes

- **Contracts.** `CreateMemberAccountRequest`, `ResetMemberAccountPasswordRequest` nằm ở `identity.ts` (cần `Password`; `identity.ts` đã nhập `member-accounts.ts`, đặt ngược lại sẽ thành vòng import). Thêm mã `RATE_LIMITED` (429, `details.retryAfterSeconds`, header `Retry-After` do controller đặt), `ReauthScope`, `MEMBER_ACCOUNT_CREATE_LIMITS = { perOwner: 50, windowSeconds: 3600 }`, `MEMBER_ACCOUNT_NOTICE_WINDOW_SECONDS = 300`.
- **Migration 0061.** `reauth_grants.scope` (+ CHECK), `users.last_signed_in_at`, `member_account_creations` (bộ đếm theo Owner, `IdentityJanitor` dọn), `member_account_notice_items` (thuộc `organizer`). Không cần backfill. Trong lúc lăn bản: bản api cũ không lọc `scope`, nên về lý thuyết tiêu được grant nhóm cho thao tác cũ; grant nhóm chỉ do bản mới cấp nên rủi ro chỉ trong cửa sổ deploy.
- **Mốc email tóm tắt: bảng theo dòng audit thay cho một cột mốc thời gian.** `audit_events.created_at` là giờ BẮT ĐẦU transaction nên mốc thời gian có thể bỏ sót thao tác commit muộn. Job gốc chốt mọi dòng audit nhóm chưa vào đợt nào vào đợt của mình (`batch_id` = id job gốc, dưới khóa advisory theo BTC), rồi `fanOut` mỗi Owner một job con đọc đúng đợt đó → mỗi thao tác vào đúng một email kể cả khi job chạy lại hay chồng nhau.
- **Lệch Design Notes "Email gom 5 phút": không dùng `singletonNextSlot`.** pg-boss chia khe theo epoch; với `singletonNextSlot`, thao tác thứ hai trong khe xếp thêm job ở khe kế, chạy ngay đầu khe kế (có thể chỉ vài giây sau thao tác đầu). Bỏ nó: thao tác đầu của khe xếp một job `startAfter` +300 giây (luôn sau khi khe hết), thao tác sau trong khe không xếp thêm và không bị sót. Đúng ý "thao tác sau trong cửa sổ không xếp thêm".
- **`MemberAccountPort`** (xuất qua `IdentityRegistrationPortModule`): phần cần Better Auth (băm mật khẩu ngoài transaction) hoặc `BETTER_AUTH_SECRET` (HMAC khóa đăng nhập cho trạng thái "Tạm khóa đăng nhập" và "Gỡ tạm khóa"). Lệnh chỉ ghi `users` là hàm tự do trong `identity/member-account-commands.ts`.
- **Thứ tự khóa.** Tạo: `organizations` (FOR UPDATE) → Owner (`isOwnerOf … share`) → grant → advisory theo Owner → `member_username_prefixes` (FOR UPDATE) → `users`. Lệnh trên một tài khoản: Owner (share) → grant (nếu nhóm) → `users` (FOR UPDATE) → (xóa) từng Sự kiện theo id tăng dần: `events` FOR UPDATE + `revokeEventMember`. Vỡ unique (tiền tố, tên) đi trong savepoint để dịch mã lỗi.
- **Gửi lại cùng `Idempotency-Key`**: trả trạng thái hiện của tài khoản (đọc lại danh sách); tài khoản đã xóa sau đó không còn trong danh sách → `404 MEMBER_ACCOUNT_NOT_FOUND`.
- **Đặt lại mật khẩu không xóa bộ đếm đăng nhập** (spec không nêu); Owner dùng "Gỡ tạm khóa" khi cần.
- **`last_signed_in_at`** ghi sau `credentialUnchanged` (không đụng `updated_at`), mọi loại tài khoản.
- **Web** (xem báo cáo): trang mới `member-accounts.tsx`, `member-account-form.tsx`, `reset-password-dialog.tsx`, `reauth-step.tsx`, `credential-result.tsx`; `lib/organizer/member-accounts.ts`; `lib/auth/{generate-password,session-ended}.ts`; `components/ui/alert-dialog.tsx`, `components/tickee/copy-button.tsx`. Gỡ `members-manager.tsx`, `members-view.ts`, `member-label.ts` và test của chúng. Thêm toast "Đã khóa {tên}." / "Đã xóa {tên}." (EXPERIENCE.md không nêu). Câu "Phiên đăng nhập đã kết thúc…" chỉ hiện khi web còn nhớ `Me` là `member_account` lúc gặp 401 đầu tiên.

## Spec Change Log

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Hướng |
|---|-----|-----------|---------|------------|-------|
| 1 | blind, edge | Gửi lại lệnh tạo sau khi tài khoản đã xóa trả `200` với trạng thái giả "disabled" | low | Nhánh `listed ?? {…}` của `createMemberAccount`; web hiện mật khẩu của tài khoản đã chết. Sửa trực tiếp: `404` | patch |
| 2 | blind, edge | Xóa khóa mọi Sự kiện có dòng bất kỳ (kể cả `revoked`), lệch spec "chỉ dòng `active`" | low | `deleteMemberAccountById` gom mọi `event_members`; khóa Sự kiện thừa. Lọc `active` | patch |
| 3 | blind, edge | Tài khoản đã khóa hiện "Chưa gán Sự kiện nào", hộp xóa ghi "0 Sự kiện" dù khóa giữ dòng gán | medium | `effectivePermissions` trả rỗng khi `disabled_at`; copy khóa của EXPERIENCE ghi "Các Sự kiện đang gán được giữ lại" nên chỉ có một cách đọc | patch |
| 4 | blind | Grant nhóm trong `groupGrants` sống qua lúc đăng xuất | low | Map cấp mô-đun ở `lib/auth/reauth.ts` không bị xóa ở các chỗ dọn phiên; sửa trực tiếp | patch |
| 5 | blind | Về đăng nhập vì phiên kết thúc mất `returnTo` | low | Nhánh 401 thường giữ `returnTo`; sửa trực tiếp | patch |
| 6 | blind | "Sao chép cả…" khi clipboard bị chặn chỉ chọn mật khẩu | low | `selectTargetId={passwordId}`; sửa trực tiếp | patch |
| 7 | edge | Đóng Dialog tạo/đặt lại mật khẩu khi lệnh đang chạy làm mất mật khẩu vừa đặt | medium | `closeGuard` không chặn khi `isPending`; tài khoản tạo xong hay mật khẩu đổi xong mà Owner không thấy | patch |
| 8 | edge | "Thử lại" sau lỗi mạng có thể gửi body khác dưới khóa mới, tạo tài khoản thứ hai | medium | UX: "Thử lại" giữ dữ liệu và cùng `Idempotency-Key`; gửi lại đúng payload đã gửi | patch |
| 9 | edge | `404 MEMBER_ACCOUNT_NOT_FOUND` ở thao tác dòng (xóa ở tab khác) để lỗi kẹt trong hộp thoại | low | Sửa trực tiếp: đóng hộp thoại, tải lại danh sách | patch |
| 10 | verification-gap | Không test nào kiểm lệnh tạo ghi `member_account_creations` | medium | Gap đã kiểm sẵn: test 429 tự chèn 50 dòng | patch |
| 11 | verification-gap | Janitor xóa `member_account_creations` chưa có test | medium | Gap đã kiểm sẵn | patch |
| 12 | verification-gap | Worker email tóm tắt (gốc → con → email) chưa chạy trong test nào | medium | Gap đã kiểm sẵn: test gọi thẳng hàm với `batchId` tự sinh | patch |
| 13 | blind | Kiểm lại Owner trong `tx` (`assertStillOwner`) chưa có test | medium | Chỉ có test 403 ở guard | patch |
| 14 | verification-gap | Gửi lại lệnh tạo sau khi xóa chưa có test | low | Gộp vào #1 (test kèm bản sửa) | patch |
| 15 | blind | Email tóm tắt có thể tách hai khi thao tác vắt qua ranh giới slot 5 phút | false | Job đầu chạy sau 300 giây và nhận mọi thao tác đã commit qua bảng `member_account_notice_items`; job thứ hai không còn gì thì không gửi | reject |
| 16 | edge | Thao tác commit sau khi job của slot đã nhận đợt thì không được gửi | low | Cần `tx` kéo dài trên 5 phút; job chạy ở slot kế | reject |
| 17 | edge | Đợt email vào dead-letter thì các thao tác của đợt không bao giờ được báo | low | Cùng mẫu các job email khác (vd `event-payout-jobs`); sửa cần thêm luồng nhả đợt | reject |
| 18 | blind, edge | Cùng `Idempotency-Key` khác body vẫn trả tài khoản cũ; băm mật khẩu trước khi tra khóa | low | Đúng tiền lệ AD-30/tạo Đơn: khóa trùng trả bản ghi đã có; web không đổi body dưới cùng khóa (sau #8) | reject |
| 19 | blind, edge | Thứ tự khóa `users` → `events` khi xóa chưa có trong thứ tự toàn cục | maybe-false | Chưa có đường nào khóa Sự kiện rồi `users` của Tài khoản Thành viên; lệnh gán của 11.3 sẽ là đường đầu tiên. Nếu đúng: medium | defer (11.3) |
| 20 | blind | Tài khoản vừa khóa vừa tạm khóa đăng nhập mất "Gỡ tạm khóa" | low | Sau khi mở khóa, trạng thái thành "Tạm khóa đăng nhập" và nút hiện lại | reject |
| 21 | blind | Bảng `member_account_notice_items` không được dọn | low | Mỗi thao tác nhóm một dòng, tối đa vài trăm dòng mỗi BTC; sửa cần thêm janitor | reject |
| 22 | blind | Lệnh tạo dựng lại cả danh sách sau commit chỉ để trả một tài khoản | low | Tối đa 200 dòng; sửa cần thêm truy vấn riêng | reject |
| 23 | blind | Giá trị scope `member_accounts` khai ở bốn chỗ | low | Không có tác hại cụ thể khi chỉ có một scope | reject |
| 24 | blind | Spec và sprint-status lệch trạng thái | false | Đúng quy trình: sprint-status lên `review`/`done` ở step-05 | reject |
| 25 | blind | Design Notes còn ghi `singletonNextSlot` và mốc thời gian | — | Sửa là sửa spec của build này; Implementation Notes đã ghi lệch | reject |
| 26 | edge | `lastSignedInAt` UPDATE lỗi sau khi cấp session → 500 với session mồ côi | low | Một UPDATE đơn giản theo khóa chính; sửa cần thêm nhánh | reject |
| 27 | edge | Mở khóa tài khoản đang mở mà chưa có grant → `403 REAUTH_REQUIRED` thay vì `204` | low | Web không hiện "Mở khóa" cho tài khoản đang mở | reject |
| 28 | edge | Route `GET /v1/orgs/:orgId/event-members` không còn nơi gọi | low | Spec › Never giữ route tới 11.5; dòng của Tài khoản Tickee không cho quyền gì (Quyết định 1 của 11.1) | defer (11.5) |
| 29 | verification-gap | Danh sách truyền `cancelledAt: null` cho `effectivePermissions` | low | Hiện `effectivePermissions` bỏ qua cửa sổ; thành lỗi khi 11.4 áp `accessEndsAt` | defer (11.4) |

## Design Notes

- **Grant nhóm.** Cột `reauth_grants.scope` tách hai loại: grant cũ (NULL) vẫn dùng một lần; grant `'member_accounts'` không bao giờ đặt `used_at`, hết ở `expiresAt`, gắn với session (xóa session thì mất). Bộ đếm sai 5 lần dùng chung với grant cũ. Một grant nhóm phủ mọi BTC của Owner trong session đó; route vẫn kiểm Owner của `:orgId`.
- **Đăng nhập gần nhất.** Spine không nêu cột; `sessions` bị xóa khi khóa hoặc đặt lại mật khẩu nên không dùng được. Thêm `users.last_signed_in_at`, `identity` ghi khi đăng nhập thành công (mọi loại tài khoản). UX không có cột này: hiện thành dòng phụ trong ô tên.
- **Email gom 5 phút.** `singletonKey = organizationId`, `startAfter` 300 giây, `singletonNextSlot`: thao tác đầu cửa sổ xếp job, thao tác sau trong cửa sổ không xếp thêm. Job đọc audit `member_account.created|password_reset|enabled` của BTC sau mốc đã gửi, nên thao tác nào cũng vào đúng một email kể cả khi job chạy lại.
- **Khóa giữ session.** Theo AC, lệnh khóa không xóa session để request kế tiếp nhận `403 ACCOUNT_DISABLED` và web hiện "Tài khoản đã bị khóa. Liên hệ BTC." (11.1). Đăng nhập đua với lệnh khóa đã được `credentialUnchanged` chặn (đọc lại `disabled_at` dưới `FOR SHARE`).
- **Xóa.** Mỗi Sự kiện của tài khoản: khóa Sự kiện rồi `revokeEventMember` (thứ tự `users` → `event_members` giữ vì tài khoản đã khóa `FOR UPDATE` trước). Tên vẫn hiện ở lịch sử check-in vì dòng `users` còn.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm --filter @tickee/api test` -- expected: xanh, gồm `isolation.test.ts`, `dependency-rules.test.ts`, test mới của story.
- `pnpm --filter @tickee/api lint:deps` và `pnpm --filter @tickee/web lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` và `pnpm --filter @tickee/web test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`.
