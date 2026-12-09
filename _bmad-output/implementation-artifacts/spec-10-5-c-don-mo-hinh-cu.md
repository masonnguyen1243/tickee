---
title: 'Story 10.5-c: Dọn mô hình cũ, bảng "ai ở Sự kiện nào" và gửi lại email mời'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '41e6fd8939a24ca5de2cb9424485629ec02441dc'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-10-5-a-chuyen-quyen-owner.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 10 đã chạy trên mô hình mới nhưng DB và mã còn dấu vết mô hình cũ: bảng `checkers` và `organization_invitations` không ai dùng, CHECK `members.role` còn cho `admin`, trang Thành viên cấp BTC chỉ liệt kê Owner, và chữ "Admin" chỉ vai BTC còn rải rác. Ngoài ra Owner không biết một lời mời (vào Sự kiện, chuyển quyền) chưa gửi được email và không gửi lại được.

**Approach:** Một migration xóa hai bảng cũ và siết CHECK; gỡ mã, trang và câu chữ Admin còn sót, kèm một kiểm tự động chạy trong CI; trang Thành viên cấp BTC thành bảng chỉ đọc "ai đang ở Sự kiện nào"; lời mời đang chờ hiện trạng thái gửi email và có "Gửi lại". Kèm hai sửa hạ tầng test đã gây đỏ lặp lại. Đây là spec con cuối của Story 10.5 và của Epic 10.

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AC Story 10.5 (phần dọn) trong `epics.md`, AD-26, AD-30; lựa chọn của Mason ngày 08/12/2026 (làm "email mời lỗi + gửi lại" ở đây).
- Migration chỉ xóa thứ không còn mã nào đọc hay ghi: bảng `checkers`, bảng `organization_invitations`; CHECK `members_role_check` chỉ còn `owner`. Chưa có dữ liệu production (quyết định 1 của Epic 10) nên không chép hay giữ dữ liệu.
- Sau story, không còn chuỗi `admin` chỉ vai cấp BTC hay tính năng mời Admin trong `packages/contracts/src`, `apps/api/src`, `apps/web/{app,components,lib}`; mọi thứ của Quản trị Tingee (mô-đun `admin`, `platform_admin`, route `/admin`, `ADMIN_*`, `merchant-admin`, `payment-service-admin`, `admin_policy_enforced` của Google) giữ nguyên. Luật này có test tự động chạy trong `turbo test` của CI, kèm ca đối chứng dương.
- Bảng "ai đang ở Sự kiện nào" chỉ đọc, đòi `members.manage`: mọi Sự kiện của BTC có ít nhất một thành viên, mỗi thành viên kèm tập quyền và trạng thái (`active`, `revoked`, tự rời). Mọi thao tác (mời, sửa quyền, thu hồi, khôi phục) vẫn ở tab Thành viên của từng Sự kiện.
- Lời mời đang chờ (vào Sự kiện và chuyển quyền Owner) trả `emailSentAt`. "Gửi lại" chỉ dùng được khi email chưa gửi được (`emailSentAt` rỗng): xếp lại job gửi, không tạo lời mời mới, không tính vào hạn mức lời mời.
- Giá trị audit cũ (`member.invited`, `member.removed`…) giữ trong kiểu để đọc được nhật ký đã ghi; chỉ sửa mô tả.

**Never:**
- Không đo p95 route quét, không viết test luồng SSE mở lại, không làm nhận lời mời cho tài khoản chỉ có số điện thoại (Mason không chọn; thành action item riêng).
- Không đổi quyền, guard, hay hành vi của route nào ngoài ba route mới ở Design Notes và trường mới của hai contract lời mời.
- Không cho "Gửi lại" khi email đã gửi (gửi lại sẽ làm link trong email trước chết).
- Không sửa migration 0056 đã áp dụng.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Migration | Chạy 0059 trên DB đã có 0058 | Không còn bảng `checkers`, `organization_invitations`; `INSERT members … role='admin'` bị CHECK từ chối; `role='owner'` vẫn được | N/A |
| Queue cũ | pg-boss còn queue `organizer.send-admin-invitation` (và queue đã gỡ khác) | Worker xóa các queue đó lúc khởi động; không có thì bỏ qua | Xóa lỗi → ghi log, không chặn khởi động |
| Bảng thành viên theo Sự kiện | Owner mở trang Thành viên của BTC | Dòng Owner; mỗi Sự kiện có thành viên: tên Sự kiện, trạng thái, danh sách người (tên, email hoặc số điện thoại, bộ quyền, "Đang hoạt động" / "Đã thu hồi" / "Đã rời"), link sang tab Thành viên của Sự kiện đó | Chưa có ai → `empty-state` "Chưa có thành viên ở Sự kiện nào." |
| Bảng, không phải Owner | Thành viên Sự kiện gọi route | Chặn | `403 FORBIDDEN_ROLE` |
| Bảng, BTC khác | Sự kiện và thành viên của BTC khác | Không xuất hiện | N/A |
| Lời mời vừa tạo | `emailSentAt` rỗng, tạo chưa quá 2 phút | Hàng lời mời ghi "Đang gửi email…"; không có "Gửi lại" | N/A |
| Lời mời chưa gửi được | `emailSentAt` rỗng, tạo quá 2 phút | Hàng ghi "Chưa gửi được email." kèm "Gửi lại" | N/A |
| Lời mời đã gửi | `emailSentAt` có | Như hiện tại ("Đang chờ nhận"), không có "Gửi lại" | N/A |
| Gửi lại | Owner, lời mời đang chờ, `emailSentAt` rỗng | `204`; mỗi lời mời tối đa một job gửi còn sống: job cũ đã chết thì xếp một job mới, job cũ còn chờ thử lại thì kéo chính job đó về chạy ngay (Mason đổi 08/12/2026 sau review; bản duyệt đầu ghi "một job gửi mới được xếp hàng"); toast "Đang gửi lại email mời." | N/A |
| Gửi lại, đã gửi | `emailSentAt` có | Không xếp hàng | `409 INVITATION_EMAIL_ALREADY_SENT` |
| Gửi lại, lời mời không còn chờ | Đã nhận, đã thu hồi, hết hạn, id lạ hoặc của Sự kiện/BTC khác | Không xếp hàng | `404 NOT_FOUND` |
| Toast khi mời | `201` | "Đã tạo lời mời cho {email}. Email đang được gửi." (không còn "Đã gửi lời mời") | N/A |
| Kiểm CI, vi phạm | Thêm `Role.ADMIN` hoặc chuỗi "Admin của BTC" vào nguồn | Test đỏ, nêu file và dòng | N/A |
| Kiểm CI, ngoại lệ | `modules/admin/**`, `platformAdmin`, `/admin`, `ADMIN_ALLOWED_CIDRS` | Test xanh | N/A |
| Fixture số điện thoại | Nhiều file test tạo BTC trên cùng DB test qua nhiều lượt chạy | Không còn `CONTACT_PHONE_IN_USE` do trùng số ngẫu nhiên | N/A |
| Worker dừng | `SIGTERM` | Dừng êm trong thời hạn khai báo rõ, nhỏ hơn thời hạn của test; test không còn hết giờ ngẫu nhiên | Quá hạn → pg-boss buộc dừng, tiến trình vẫn thoát 0 |

</frozen-after-approval>

## Code Map

Migration và schema:
- `apps/api/drizzle/0034_checkers.sql`, `0037_checkers_revoked_check.sql` (tạo `checkers`); `0006_organization_invitations.sql`; `0004_organizer.sql:7` (`members_role_check` cho `owner`, `admin`); `0056_event_members.sql:1-3,25-29,41` (chép `checkers`, chủ ý chưa DROP). Schema Drizzle không còn `checkers` từ 0056; `apps/api/src/modules/organizer/schema.ts:137-138,151,158` (CHECK còn `admin`), `:203-241` (`organizationInvitations`, không mã nào dùng). Mới nhất `0058`; quy ước: `db:generate` rồi sửa tay SQL (comment đầu file tiếng Việt, `--> statement-breakpoint`), kèm snapshot và journal.
- `apps/api/test/event-access/migration.test.ts` -- test của 0056: chèn `checkers`, `members` vai `admin`, `organization_invitations` rồi chạy 0056; sau 0059 không dựng lại được. `test/organizer/members.test.ts:80,158` đọc `organization_invitations`.
- Queue đã gỡ còn có thể tồn tại trong pg-boss: tra tên ở `git show dada1ea:packages/contracts/src/jobs.ts` so với `packages/contracts/src/jobs.ts` hiện tại (`organizer.send-admin-invitation`, queue báo xóa thành viên, kèm dead-letter). `apps/api/src/platform/jobs/{jobs.module,queue}.ts`.

Dấu vết Admin cần gỡ hoặc sửa câu:
- contracts: `organizer/members.ts:6-13` (`ORGANIZATION_INVITATION_PATH = '/loi-moi-btc'`), `:30-36` (`MemberList.invitations: z.array(z.never())`), `errors.ts:46`, `identity.ts:117`, `refunds.ts:22`, `pii.ts:7`, `checkin.ts:18`.
- api: `platform/audit/audit.ts:17-29` (mô tả), `modules/organizer/{members.controller.ts:7,members.service.ts:10-17,organizer-jobs.module.ts:33,payout-default-jobs.ts:63}`, `modules/identity/{accounts.ts:25,207,index.ts:4}`, `platform/config/config.schema.ts:497,501`, `modules/event-access/event-members.ts:334` (`revokeMembersOfUser`, không có nơi gọi).
- web: `app/(public)/loi-moi-btc/page.tsx` (trang tĩnh "hết hạn"), `thanh-vien/members-manager.tsx:52`, `tai-khoan-nhan-tien/page.tsx:14`, `components/tickee/invited-register-form.tsx:57`, `lib/checkin/invite-token.ts:3`, `lib/auth/hash-token.ts:2`, `e2e/invitation.spec.ts` (cả file), `e2e/members.spec.ts:9,50,68`.
- Được phép (Quản trị Tingee): `contracts/src/admin.ts`, `ADMIN_IP_NOT_ALLOWED`, `AdminEventReport`, `pii.ts:17`; `apps/api/src/modules/admin/**`, `platform_admin`/`platformAdmin`/`PlatformAdminGuard`/`RequirePlatformAdmin`, `ADMIN_ALLOWED_CIDRS`, `roles/admin-cli.ts`, `merchant-admin.ts`, `payment-service-admin.ts`, comment nêu mô-đun `admin`, `admin_policy_enforced`; `apps/web/app/(admin)/**`, `lib/admin/**`, `e2e/admin-*`.
- Mẫu test quét nguồn: `apps/api/test/platform/db-clock-usage.test.ts:10-22` (đệ quy + regex + ca đối chứng dương), `apps/api/test/dependency-rules.test.ts:53-71`, `packages/contracts/test/organizer.test.ts:296-311`. CI: `.github/workflows/ci.yml` chạy `turbo test`.

Bảng "ai ở Sự kiện nào":
- `apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/{page,members-manager}.tsx` (`OwnerOnly`; liệt kê dòng Owner + `empty-state`), `GET /v1/orgs/:orgId/members` (`organizer/members.controller.ts:14-18`, `members.service.ts:18-43`).
- `apps/api/src/modules/event-access/event-members.ts` -- `eventMembersOf` :481 (một Sự kiện, có `revokedBy`), chưa có read model toàn BTC. `organizer` không import được `event-access`; ghép ở `flows` như `flows/{event-members.flow.ts (listEventMembers),memberships.flow.ts}` (`ticketEventsByIds`, `userContacts`). Web: `lib/organizer/event-members-view.ts` (nhãn quyền, bộ quyền, "Đã rời").

Gửi lại email mời:
- `apps/api/src/modules/event-access/{schema.ts:68,event-invitations.ts:66,197,invitation-jobs.ts:65-115}` (`email_sent_at`; `invitationColumns` và `pendingEventInvitationsOf` không trả; worker CAS chỉ gửi khi `email_sent_at` rỗng), `flows/event-members.{flow,controller}.ts`; contract `packages/contracts/src/organizer/event-members.ts:99-104` (`EventInvitation`).
- `apps/api/src/modules/organizer/{schema.ts:180,ownership-transfers.ts:47-53,137,ownership-transfer-jobs.ts:108,136}`, `flows/ownership-transfer.{flow,controller}.ts`; contract `organizer/ownership-transfer.ts:72-76` (`PendingOwnershipTransfer`).
- Web: `su-kien/[eventId]/members-tab.tsx` (hàng lời mời, toast "Đã gửi lời mời tới …"), `cai-dat/ownership-transfer-section.tsx` (thẻ "Đang chờ nhận").

Hạ tầng test:
- `apps/api/test/helpers.ts:153-166` `uniquePhone` (`09` + 8 số ngẫu nhiên, chỉ khử trùng trong một tiến trình; DB test giữ dữ liệu qua các lượt) dùng ở `test/organizer/org-fixtures.ts:27`; `identity/harness.ts:126` `newPhone`. Lỗi `CONTACT_PHONE_IN_USE` từ `organizer/contact-phone.ts` (unique `organizations_ready_contact_phone_key`).
- `apps/api/test/roles.process.test.ts:375-407` (chờ "pg-boss đã dừng", thời hạn test 30 giây ở `vitest.config.ts:15-16`), `apps/api/src/platform/jobs/jobs.module.ts:44-46` (`boss.stop({ graceful: true, close: true })`, không khai `timeout`), `roles/worker.ts:11`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/drizzle/0059_drop_legacy_access.sql` (+ snapshot, journal), `apps/api/src/modules/organizer/schema.ts`, `platform/db/grants.ts` nếu có mục liên quan -- `DROP TABLE checkers`, `DROP TABLE organization_invitations`, CHECK `members_role_check` chỉ `owner`; bỏ `organizationInvitations` khỏi schema; comment đầu file nêu điều kiện triển khai (dừng bản API cũ trước khi chạy).
- [x] `apps/api/test/event-access/migration.test.ts`, `test/organizer/members.test.ts` -- bỏ test của 0056 (bảng nguồn không còn); thêm test của 0059 theo dòng "Migration" của bảng I/O.
- [x] `apps/api/src/platform/jobs/*`, `roles/worker.ts` hoặc mô-đun job phù hợp -- xóa các queue đã gỡ lúc worker khởi động (danh sách tên cố định, idempotent) + test.
- [x] Các file ở mục "Dấu vết Admin" của Code Map -- gỡ `ORGANIZATION_INVITATION_PATH`, `MemberList.invitations`, trang `/loi-moi-btc`, `e2e/invitation.spec.ts`, `revokeMembersOfUser` (không có nơi gọi); sửa câu chữ còn nhắc Admin như một vai BTC.
- [x] `apps/api/test/no-org-admin-role.test.ts` (mới, hoặc đặt cạnh `dependency-rules.test.ts`) -- quét `packages/contracts/src`, `apps/api/src`, `apps/web/{app,components,lib}` tìm `admin` (không phân biệt hoa thường) ngoài danh sách cho phép của Quản trị Tingee; báo file:dòng; có ca đối chứng dương.
- [x] `packages/contracts/src/organizer/members.ts`, `apps/api/src/modules/event-access/{event-members,index}.ts`, `apps/api/src/flows/{organization-members.flow,organization-members.controller hoặc controller sẵn có,flows.module,index}.ts` + test -- read model thành viên của mọi Sự kiện trong BTC; `GET /v1/orgs/:orgId/event-members` trả `{ events: [{ eventId, eventName, status, ended, members: EventMember[] }] }` (Sự kiện mới nhất trước, chỉ Sự kiện có thành viên).
- [x] `apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/{page,members-manager}.tsx`, `apps/web/lib/organizer/{api,members-view}.ts` -- bảng chỉ đọc theo bảng I/O (dùng lại nhãn của `event-members-view`), không có nút thao tác; 320px không cuộn ngang.
- [x] `packages/contracts/src/organizer/{event-members,ownership-transfer}.ts`, `errors.ts`, `apps/api/src/modules/event-access/event-invitations.ts`, `modules/organizer/ownership-transfers.ts`, `flows/{event-members,ownership-transfer}.{flow,controller}.ts` -- `emailSentAt` ở `EventInvitation` và `PendingOwnershipTransfer`; hai route gửi lại ở Design Notes; mã `INVITATION_EMAIL_ALREADY_SENT`; test theo bảng I/O (gửi lại xếp đúng một job, worker gửi được, link trong email dùng được).
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/members-tab.tsx`, `cai-dat/ownership-transfer-section.tsx`, view helper + test -- ba trạng thái hàng lời mời, nút "Gửi lại", toast mới.
- [x] `apps/api/test/helpers.ts`, `test/organizer/org-fixtures.ts`, `test/identity/harness.ts` -- số điện thoại test không trùng qua các tiến trình và các lượt chạy (vd. ghép thời điểm, pid và bộ đếm; hoặc sinh lại khi DB đã có).
- [x] `apps/api/src/platform/jobs/jobs.module.ts`, `apps/api/test/roles.process.test.ts` -- khai rõ thời hạn dừng êm của pg-boss, nhỏ hơn thời hạn của test; ghi vào Implementation Notes thời gian dừng đo được (10 lượt) và nguyên nhân các lượt chậm nếu tìm ra.
- [x] `apps/web/e2e/{members,event-members,ownership-transfer}.spec.ts`, `e2e/organizer-mock.ts`, `apps/web/test/*` -- ca theo bảng I/O nhìn từ web; bỏ kỳ vọng cũ về `/loi-moi-btc`.

**Acceptance Criteria:**
- Given DB đã áp 0059, when chạy `pnpm dev:check`, then không báo migration thiếu và không lỗi schema lệch.
- Given `git grep -inw admin -- packages/contracts/src apps/api/src apps/web/app apps/web/components apps/web/lib`, when đọc kết quả sau story, then mọi dòng còn lại thuộc Quản trị Tingee, và test quét nguồn xanh.
- Given bộ cách ly của Story 10.1, when chạy, then ba route mới được phân loại ở nhánh BTC hoặc Sự kiện với `members.manage`, không route nào khác đổi.
- Given chạy `test/roles.process.test.ts` 10 lượt liên tiếp và bộ api hai lượt, when xem kết quả, then không lượt nào đỏ vì hết giờ dừng worker hay `CONTACT_PHONE_IN_USE`.

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- Queue đã gỡ: so `packages/contracts/src/jobs.ts` qua mọi commit của file và schema `pgboss` của ba DB local (`tickee`, `tickee_test`, `tickee_e2e`) chỉ ra đúng một cặp còn sót: `organizer.send-admin-invitation` và dead-letter của nó. "Queue báo xóa thành viên" mà Code Map nhắc không có tên riêng: `organizer.notify-ownership-transferred` đã có lại ở 10.5-a nên không nằm trong danh sách xóa. Danh sách ở `platform/jobs/retired-queues.ts` (`RETIRED_QUEUES`), xóa trong `BossLifecycle.onModuleInit` của vai `worker` (vai `api` không xóa), queue gốc trước dead-letter.
- Test quét nguồn (`apps/api/test/no-org-admin-role.test.ts`) bỏ khỏi từng dòng các mẫu của Quản trị Tingee rồi không cho còn chữ `admin`. Ngoài danh sách trong spec, test cho phép thêm: tên mô-đun `admin` viết trong backtick ở comment (`` `admin` ``, `` `admin.appendModerationLog` ``), `@Controller('admin')`, cụm "route admin" (hai comment của guard Quản trị), `AdminModule`, `admin:grant`/`admin:revoke`, `tickee-admin-cli`, khóa `admin` của `PII_COLUMNS` (chỉ ở `pii.ts`), và tên queue đã gỡ `send-admin-invitation` (bắt buộc phải nêu trong danh sách dọn). Sau review, vai cũ viết trong backtick ("vai `admin` của BTC") và kiểu "Owner/Admin" cũng bị bắt; `Role.ADMIN`, `'admin'`, "Admin của BTC", `inviteAdmin`… đều bị bắt (ca đối chứng dương).
- Ngoại lệ so với AC "mọi dòng `admin` còn lại thuộc Quản trị Tingee": hai dòng tên queue đã gỡ trong `apps/api/src/platform/jobs/retired-queues.ts` (`organizer.send-admin-invitation` và dead-letter). Spec đòi một danh sách tên cố định để worker xóa, nên tên cũ buộc phải nằm trong nguồn; test quét cho phép đúng chuỗi `send-admin-invitation`.
- Mô tả các audit action cũ (`member.invited`, `member.invitation_revoked`, `member.joined`, `member.removed`, phần Story 2.14 của `member.ownership_transferred`) viết lại thành "mô hình cũ… thành viên cấp BTC", không còn chữ Admin; giá trị trong union giữ nguyên.
- "Gửi lại" ghi audit: `event_invitation.email_resent` và `ownership_transfer.email_resent` (hai action mới; spec không nêu, làm theo quy ước "mọi thao tác thành viên ghi audit" của Epic 10). Không ghi email.
- "Gửi lại" của lời mời Sự kiện không khóa dòng Sự kiện, chỉ khóa dòng lời mời `FOR UPDATE`; của lời mời chuyển quyền khóa dòng BTC như mời và hủy, kiểm lại người gọi còn là Owner (`403 NOT_A_MEMBER`), không xét BTC đang bị Tingee khóa (lệnh nhận mới là nơi chặn) và không gửi lại email báo cho chính Owner. Sự kiện lạ hoặc của BTC khác trên route gửi lại trả `404 EVENT_NOT_FOUND` như các route cùng tab.
- Hai contract lời mời thêm cả `createdAt` (mốc 2 phút tính từ đây) lẫn `emailSentAt`. Mốc 2 phút là `INVITATION_EMAIL_GRACE_SECONDS = 120` và hàm `invitationEmailStateOf` trong contracts (`sent` | `sending` | `failed`). Api chỉ xét `emailSentAt`: gọi "Gửi lại" trong 2 phút đầu vẫn được `204` (web mới là nơi ẩn nút).
- Web: sau khi "Gửi lại" được `204`, hàng hiện lại "Đang gửi email…" trong 2 phút tính từ lúc bấm (trạng thái nhớ ở trang, không lưu server), để không mời bấm liên tiếp. Trong lúc còn lời mời "Đang gửi email…", trang tự tải lại danh sách mỗi 5 giây nên email gửi xong thì hàng tự về như cũ. "Gửi lại" gặp `409` hoặc `404` → toast và tải lại; lỗi khác → toast lỗi.
- Toast khi mời chuyển quyền Owner cũng đổi: "Đã tạo lời mời nhận quyền Owner cho {email}. Email đang được gửi." (bảng I/O chỉ nêu câu của lời mời Sự kiện).
- Bảng "ai đang ở Sự kiện nào": "Sự kiện mới nhất trước" làm theo lúc tạo Sự kiện (id UUIDv7 giảm dần); thành viên trong một Sự kiện theo lúc vào, cùng hình dạng `EventMember` với tab Thành viên (một hàm ghép `toEventMember`). Web giữ dòng Owner ở trên, mỗi Sự kiện một thẻ (không dùng `<table>`, để 320px không cuộn ngang), link "Quản lý thành viên" sang `?tab=thanh-vien`; `empty-state` ghi "Chưa có thành viên ở Sự kiện nào." kèm câu chỉ sang tab Thành viên của Sự kiện.
- Số điện thoại test: chọn cách "sinh lại khi DB đã có", làm theo lô. `test/setup-phones.ts` (`setupFiles` của vitest) chạy trước mỗi file test: sinh 4.000 số ngẫu nhiên, bỏ mọi số đã có ở `users.phone` hoặc `organizations.contact_phone` (một truy vấn), `uniquePhone`/`newPhone` lấy từ kho đó. Lúc làm DB test có 52.402 số liên hệ khác nhau trong không gian 10^8, tức mỗi lần tạo BTC trùng với xác suất khoảng 5×10⁻⁴. Kho cạn (một file dùng quá 4.000 số) thì quay về số ngẫu nhiên chưa kiểm.
- Thời hạn dừng êm của pg-boss (review, 08/12/2026): `BOSS_STOP_TIMEOUT_MS = 30_000`, khai rõ nhưng giữ đúng giá trị mặc định cũ của pg-boss (bản đầu đặt 10 giây cho vừa thời hạn test 30 giây: một lô lành mạnh chạy lâu hơn thế nên mỗi lần deploy sẽ buộc lỗi job đang chạy). Thay vào đó test dừng worker của `test/roles.process.test.ts` có thời hạn riêng 60 giây (khởi động 15 s + dừng 30 s + dư 5 s) và đo thời gian từ SIGTERM tới lúc thoát; `test/platform/jobs-stop.test.ts` kiểm handler treo bị buộc dừng sau đúng thời hạn, `close()` vẫn xong và job không kẹt `active` (test này dài khoảng 30 giây).
- Mỗi lời mời tối đa một job gửi còn sống (review, 08/12/2026): hai queue gửi email mời (`event-access.send-invitation`, `organizer.send-ownership-transfer-invitation`) dùng policy `exclusive` của pg-boss với `singletonKey` = id lời mời, cho lần enqueue đầu lẫn "Gửi lại" (`QueueDefinition.resubmit`, gọi `boss.upsert`). "Gửi lại" khi job cũ còn chờ chạy hoặc chờ thử lại: không tạo job thứ hai, không ghi audit, chính job đó được kéo về chạy ngay (không thì nút vô tác dụng tới lượt thử lại kế, có thể cả giờ); job đang chạy: không làm gì; chỉ khi job cũ đã chết (hết lượt thử lại) mới tạo job mới kèm audit. Cả ba trả `204`. Vì vậy dòng "Gửi lại → một job gửi mới được xếp hàng" của bảng I/O chỉ còn đúng khi không còn job sống. pg-boss không đổi được policy của queue đã có, nên `defineQueue.ensure` xóa rồi tạo lại queue có policy khác policy khai báo (một lần, lúc khởi động đầu tiên sau khi đổi): job gửi lời mời đang chờ ở môi trường đã chạy bản trước mất theo, người mời bấm "Gửi lại" để gửi.
- "Gửi lại" lời mời chuyển quyền gọi theo id (review, 08/12/2026): `POST /v1/orgs/:orgId/ownership-transfer/:transferId/resend` thay cho đường không có id ở Design Notes; id không phải lời mời đang chờ còn hạn của BTC (đã bị lời mời mới thay, hủy, nhận, hết hạn, lạ) → `404 NOT_FOUND`, để thẻ còn mở sau khi lời mời bị thay ở tab khác không gửi lại cho người nhận khác.
- Sau review (08/12/2026): migration 0059 thêm index `event_members(organization_id, event_id)` cho bảng theo Sự kiện (DB local đã áp bản 0059 trước đó được tạo index và sửa hash bằng tay); test quét nguồn siết mẫu route (`/admin` không đứng sau chữ cái) và mẫu backtick (chỉ các cách nhắc mô-đun đang có), quét thêm `README.md`; `test/setup-phones.ts` không ném khi không nối được DB.
- README: dòng giới hạn "Lời mời Admin" trỏ vào bảng `organization_invitations` (0059 xóa) thay bằng hai dòng của lời mời Sự kiện và lời mời chuyển quyền Owner; ba chỗ nhắc "lời mời Admin" ở phần worker và biến env sửa câu. Sau review: các đoạn còn nhắc Admin như vai đang có (ảnh Sự kiện, Google Sheets) viết lại theo mô hình mới, và README nằm trong phạm vi test quét.
- Trang `.next/dev/types` (cache sinh ra của `next dev`, đã gitignore) còn trỏ tới trang `/loi-moi-btc` vừa xóa làm `next build` lỗi kiểu; đã xóa thư mục cache đó ở máy local. Máy khác gặp lỗi tương tự thì xóa `apps/web/.next/dev/types`.

**Thời gian dừng worker đo được (08/12/2026):** 10 lượt chạy `dist/main.js` vai `worker` trên DB test, đo từ SIGTERM tới lúc thoát: 21, 22, 23, 24, 25, 30, 35, 270, 835, 1.161 ms (trung vị 30 ms), cả 10 lượt thoát 0 và có dòng "pg-boss đã dừng". `test/roles.process.test.ts` chạy 10 lượt liên tiếp: 10/10 xanh. Không tái hiện được lượt chậm ở máy local. Cơ chế tìm ra: worker thật của test dùng chung DB test nên lấy luôn job các test khác để lại (lúc đo có 89 job `event-access.send-invitation` và hàng chục job email, Google Sheets, revalidate đang chờ thử lại); lượt dừng lâu hơn (270–1.161 ms) là lượt có handler đang chạy lúc SIGTERM (10 job gửi lời mời, job Google Sheets). Các handler đó gọi ra ngoài với timeout 5 giây (revalidate tới `web.tickee.test`) và 10 giây (Google), nên ở máy mà DNS hay kết nối không lỗi ngay, một lượt dừng có thể kéo dài tới gần thời hạn; với mặc định 30 giây của pg-boss thì chạm đúng thời hạn test. Đây là suy luận từ mã và số đo, chưa bắt được một lượt chậm thật.

**Kết quả kiểm (08/12/2026, máy local):** `pnpm typecheck`, `pnpm lint:deps` qua; contracts 508/508; web vitest 741/741; api `vitest run` hai lượt, mỗi lượt 152 file và 2.630 test, không lượt nào đỏ vì `CONTACT_PHONE_IN_USE` hay hết giờ dừng worker (1.013 và 1.018 giây); `pnpm test:e2e`: 1.877 qua, 1 đỏ ở `e2e/event-image.spec.ts:348` (android-chromium; chạy lại riêng 6 lượt thì 5 qua, 1 đỏ: test đếm số lần PUT ngay sau khi ảnh xem trước hiện, không chờ; file không thuộc story này, chưa sửa); `pnpm test:e2e:fullstack`: 9 qua, 1 bỏ qua có chủ ý (DB `tickee_e2e` tạo lại từ đầu nên chạy đủ mọi migration tới 0059; ca lời mời Sự kiện kiểm thêm hàng lời mời hết "Đang gửi email…" khi worker gửi xong và bảng theo Sự kiện ở trang Thành viên của BTC); `pnpm --filter @tickee/api db:migrate` trên DB dev `tickee` áp 0057, 0058, 0059 (hai migration trước chưa từng áp ở DB dev), sau đó `pnpm dev:check` không còn báo migration thiếu.

**Chưa làm:** bước kiểm tay cuối của mục Verification (tắt hộp thư dev, chờ 2 phút, bật lại rồi bấm "Gửi lại" trên stack local) chưa chạy bằng tay: cần dừng container Mailpit dùng chung của máy dev. Phần tương đương có test tự động: api và worker thật với transport lỗi rồi "Gửi lại" (`test/event-access/invitation-resend.test.ts`: đúng một email, link trong email dùng được), và web với đồng hồ giả (`e2e/event-members.spec.ts`: sau 2 phút hàng tự chuyển sang "Chưa gửi được email." kèm "Gửi lại").
- Sau lượt patch, người điều phối thêm một dòng log cảnh báo ở `platform/jobs/queue.ts` khi `ensure` xóa rồi tạo lại queue vì đổi policy (job còn trong queue mất).
- Kiểm thủ công (08/12/2026): Trên stack local: mở trang Thành viên của BTC, thấy bảng theo Sự kiện với người đã mời ở các story trước và link sang tab Thành viên; tắt hộp thư dev, mời một email, sau 2 phút thấy "Chưa gửi được email." và "Gửi lại"; bật lại hộp thư, bấm "Gửi lại" và nhận được email có link dùng được — phần gửi lại đạt. Mason chọn "Kiểm ngay"; agent kiểm bằng bài mới `apps/web/e2e-fullstack/invitation-resend-outage.spec.ts` (api, worker thật; dừng container Mailpit bằng `docker stop`, chờ qua mốc 2 phút thật, `docker start`, bấm "Gửi lại", mở link trong email): 1 qua (2,3 phút). Bài chỉ chạy khi đặt `MAILPIT_OUTAGE=1` vì nó dừng Mailpit của máy. Phần "bảng theo Sự kiện với người đã mời" chỉ có e2e mock (`e2e/members.spec.ts`) và test api, chưa xem trên stack thật.

## Spec Change Log

- 08/12/2026, sau review lượt 1. **Phát hiện kích hoạt:** hai reviewer chỉ ra Design Notes ghi sai rằng "job cũ còn đang thử lại và job mới chạy chồng nhau đã được CAS của worker xử lý": hai lượt chạy cùng qua bước `email_sent_at IS NULL`, cùng ghi `token_hash` và cùng gửi, nên link của email gửi trước chết. **Đã sửa:** câu đó ở Design Notes; code đổi sang một job sống cho mỗi lời mời (làm dạng patch, không dựng lại từ đầu vì phần còn lại của story không phụ thuộc). **Trạng thái xấu tránh được:** hai email cho một lời mời với một link chết. **Hệ quả lên bảng I/O (khối frozen, không sửa):** dòng "Gửi lại → một job gửi mới được xếp hàng" chỉ đúng khi không còn job sống; khi job gốc còn chờ thử lại thì "Gửi lại" kéo job đó về chạy ngay và vẫn trả `204`. Cần Mason xác nhận cách hiểu này. **Giữ nguyên:** điều kiện `emailSentAt` rỗng mới gửi lại được, mã `409 INVITATION_EMAIL_ALREADY_SENT`, ba trạng thái hàng lời mời ở web.

## Review Triage Log

Lượt 1 (08/12/2026), ba lớp: blind-hunter (15), edge-case-hunter (15), verification-gap (2 gap + 1 phát hiện khác). Phát hiện trùng giữa các lớp ghi chung một dòng.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|-----------|---------|------------|-------|
| 1 | "Gửi lại" xếp job thứ hai chồng lên job gốc còn đang thử lại; hai lượt chạy cùng ghi `token_hash` và cùng gửi, link gửi trước chết; gọi lặp tạo job không giới hạn (hai lớp, bốn phát hiện) | high | Design Notes của spec ghi "CAS của worker xử lý" là sai: cả hai job đều qua bước `email_sent_at IS NULL` trước khi ai đánh dấu. Lỗi nằm ở phần không frozen của spec. | Patch: hai queue lời mời dùng policy `exclusive` + `singletonKey` = id lời mời; gửi lại qua `resubmit` (không tạo job thứ hai, kéo job đang chờ về chạy ngay). Test. |
| 2 | Thời hạn dừng êm 10 giây ngắn hơn việc hợp lệ của worker, đặt theo thời hạn của test (hai lớp) | medium | Lô job tuần tự gọi ra ngoài 5–10 giây mỗi job; queue `retryLimit: 0` mất lượt chạy. | Patch: 30 giây khai báo rõ (bằng hành vi trước), test riêng nới 60 giây. |
| 3 | Route gửi lại lời mời chuyển quyền không nhận id (hai lớp) | medium | Thẻ cũ ở tab khác gửi lại cho người nhận khác người đang hiện. | Patch: `…/ownership-transfer/:transferId/resend`, id không phải lời mời đang chờ → 404. Test + e2e. |
| 4 | Test quét nguồn để lọt "Owner/admin" và vai trong backtick; README còn tả vai Admin (hai lớp) | medium | `/\/admin\b/g` khớp sau chữ cái; README dòng ~113, ~477, ~517–519. | Patch: siết mẫu, thêm ca đối chứng, sửa README và đưa README vào phạm vi quét. |
| 5 | Truy vấn bảng "ai ở Sự kiện nào" lọc theo `organization_id` không có index; `userContacts` nhận id trùng | low | `event_members` chỉ có index `(event_id, user_id)`, `(user_id, organization_id)`. | Patch: index `(organization_id, event_id)` trong 0059 (chưa commit); khử trùng id. |
| 6 | `setup-phones.ts` mở kết nối DB trước mọi file test, kể cả test thuần | low | Đúng. | Patch: không ném lỗi khi DB không tới được (chưa chạy thử lượt không có Postgres). |
| 7 | Bấm "Gửi lại" ở hàng khác khi một hàng đang gửi bị bỏ qua im lặng; chữ trạng thái không có `aria-live` (hai lớp) | low | Đúng. | Patch + e2e. |
| 8 | Thiếu test: thẻ chuyển quyền tự chuyển sang "Chưa gửi được email." sau 2 phút | medium | Gap của lớp verification-gap. | Patch: e2e với `page.clock`. |
| 9 | Thiếu test: nhánh `FORBIDDEN_ROLE` của mời, hủy, gửi lại ở thẻ chuyển quyền | low | Gap (lớp đó đề nghị hoãn; đây là story cuối nên làm luôn). | Patch: ba ca e2e. |
| 10 | `ensure` xóa rồi tạo lại queue khi policy khác: job còn trong queue mất lặng lẽ | low | Phát sinh từ patch #1 (pg-boss không cho đổi policy). Chưa có production; lời mời mất job thì Owner thấy "Chưa gửi được email." và gửi lại được. | Patch (người điều phối): ghi log cảnh báo tên queue và policy khi xóa. |
| 11 | `emailSentAt` rỗng không chứng minh chưa có link nào tới tay người nhận (gửi xong mà ghi dấu lỗi) | low | Cùng khe hở đã bác ở 10.2 và 10.5-a; nay một lời mời chỉ có một job sống nên khe hở không rộng thêm. | Bác. |
| 12 | Trạng thái gửi tính theo đồng hồ trình duyệt so với `createdAt` của server (hai lớp) | low | Lệch trên 2 phút mới sai; bấm "Gửi lại" sớm không còn tạo job trùng (mục 1). | Bác. |
| 13 | `GET …/event-members` không phân trang | low | Bảng chỉ đọc cho Owner; số thành viên mỗi BTC nhỏ so với Đơn. Đã thêm index. | Bác. |
| 14 | Điều kiện triển khai của 0059 chỉ là comment; `DROP TABLE` không `IF EXISTS`; không tự xóa dòng `members` vai khác trước khi siết CHECK (hai lớp) | low | Chưa có production; 0056 đã xóa mọi dòng Admin; CHECK hỏng khi còn dòng lạ là dừng đúng chỗ thay vì âm thầm xóa. | Bác. |
| 15 | Test dữ liệu của 0056 bị xóa | false | Chủ ý, ghi ở Design Notes; ba bảng nguồn không còn. | Bác. |
| 16 | Danh sách queue đã gỡ chỉ có một cặp; không ghi số job bị xóa | low | Subagent đối chiếu `jobs.ts` ở `dada1ea` với hiện tại và ba DB local: chỉ có cặp `send-admin-invitation`. | Bác. |
| 17 | Xóa `/loi-moi-btc` làm link cũ ra 404 chung | low | Mọi lời mời Admin đã bị thu hồi ở 0056; chưa có production. | Bác. |
| 18 | Trường bắt buộc mới ở hai contract lời mời: lệch phiên bản web/api khi triển khai (hai lớp) | low | Chưa có production. | Bác. |
| 19 | Dừng worker giữa lúc gửi email và ghi dấu: job thử lại gửi email thứ hai | low | Cùng khe hở với mục 11; thời hạn 30 giây (mục 2) thu hẹp. | Bác. |
| 20 | Polling dừng khi hàng đã "failed"; `resentAt` là trạng thái trang; câu `INVITATION_EMAIL_ALREADY_SENT` lặp ở hai mô-đun; `revokeMembersOfUser` bị xóa dù từng để dành cho Story 7.6 | low | Tải lại trang thì đúng; hai mô-đun không import nhau; Epic 7 đã đóng không làm 7.6. | Bác. |
| 21 | `git grep` còn `organizer.send-admin-invitation` trong `retired-queues.ts` | false | Ngoại lệ có chủ ý, ghi ở Implementation Notes; test chỉ cho phép đúng chuỗi đó. | Bác. |
| 22 | `uniquePhone` lùi về số chưa kiểm khi hết 4000 số của một file | low | Chưa file nào dùng tới mức đó. | Bác. |

## Design Notes

**Ba route mới** (đều `members.manage`, `no-store`): `GET /v1/orgs/:orgId/event-members`; `POST /v1/orgs/:orgId/events/:eventId/invitations/:invitationId/resend` (`204`); `POST /v1/orgs/:orgId/ownership-transfer/resend` (`204`, không cần xác nhận lại: không đổi người nhận, chỉ gửi lại email của lời mời đã được xác nhận).

**Vì sao "Gửi lại" chỉ khi chưa gửi:** worker sinh token lúc gửi; gửi lại một lời mời đã gửi sẽ ghi đè hash và làm link trong email trước chết. Khi `emailSentAt` rỗng thì gần như chắc chắn chưa có link nào tới tay người nhận. Mỗi lời mời chỉ có tối đa một job gửi còn sống (queue policy `exclusive`, `singletonKey` = id lời mời): gửi lại khi job cũ còn chờ thử lại thì kéo chính job đó về chạy ngay, không tạo job thứ hai (sửa sau review, xem Spec Change Log).

**Mốc 2 phút** giữa "Đang gửi email…" và "Chưa gửi được email." là hằng trong contracts, tính từ `createdAt` của lời mời (thêm vào hai contract nếu chưa có); job thường gửi trong vài giây.

**Test của migration 0056 bị bỏ:** nó dựng dữ liệu trong ba bảng mà 0059 xóa. Migration 0056 đã áp dụng và không còn chạy lại trên DB nào có dữ liệu cũ (chưa có production).

**Mục hoãn không làm ở đây** (thành action item khi đóng story): đo p95 route quét; test luồng SSE mở lại khi quyền đổi; nhận lời mời cho tài khoản chỉ có số điện thoại. Mục "an toàn triển khai cuốn chiếu của 0056" được thay bằng điều kiện triển khai ghi ở đầu 0059.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: qua, không vòng.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api build && pnpm --filter @tickee/api test` -- expected: xanh, gồm test quét nguồn và test 0059.
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm test:e2e` -- expected: xanh.
- `pnpm test:e2e:fullstack` -- expected: xanh.
- `pnpm dev:check` -- expected: môi trường ổn (sau `pnpm --filter @tickee/api db:migrate` trên DB dev).

**Manual checks (if no CLI):**
- Trên stack local: mở trang Thành viên của BTC, thấy bảng theo Sự kiện với người đã mời ở các story trước và link sang tab Thành viên; tắt hộp thư dev, mời một email, sau 2 phút thấy "Chưa gửi được email." và "Gửi lại"; bật lại hộp thư, bấm "Gửi lại" và nhận được email có link dùng được.
