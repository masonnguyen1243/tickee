---
title: 'Story 10.2: Owner mời và quản lý Thành viên Sự kiện'
type: 'feature'
created: '2026-12-06'
status: 'done'
baseline_commit: '144296acd656d954dcecf8f0dfe9dcb2aad5f55e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-10-1-nen-quyen-theo-su-kien.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau Story 10.1, cách duy nhất để một người không phải Owner có quyền ở Sự kiện là link soát vé chung (chỉ quyền Soát vé). Owner chưa giao được việc quản lý một Sự kiện cho ai, và chưa có nơi xem, sửa quyền hay thu hồi thành viên.

**Approach:** Owner mời theo email vào đúng một Sự kiện với tập quyền tự chọn (bảng mới `event_invitations` trong `event-access`, email gửi qua job). Người nhận xem trước rồi nhận bằng tài khoản có đúng email đó. Tab "Thành viên" của Sự kiện cho Owner xem danh sách, sửa quyền, thu hồi, khôi phục và thu hồi lời mời. Thu hồi và mất `event.edit` đi qua một flow chung, kéo theo kết nối Google Sheets người đó cấp.

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AC Story 10.2 trong `epics.md`, AD-12, AD-18, AD-23, AD-25, AD-26, AD-30, AD-31 (spine, 06/12/2026), mẫu `event-members` trong `EXPERIENCE.md`.
- Mọi endpoint quản lý của story đòi `members.manage` (chỉ Owner). Chỉ xem trước và nhận lời mời là ngoài nhánh BTC.
- Tập quyền luôn qua `eventPermissionsSchema` (khác rỗng, không trùng, hai quyền `checkin.*` đi cùng nhau). API nhận và trả danh sách quyền, không lưu tên bộ.
- DB chỉ lưu hash của token; token thô không nằm trong payload job, log hay audit. Email không ghi vào audit hay log dưới dạng đầy đủ.
- Mỗi `(Sự kiện, email)` tối đa một lời mời còn hiệu lực; mời lại thì lời mời trước bị thu hồi. Hạn 7 ngày, tính theo đồng hồ DB.
- Người có dòng `revoked` không vào lại được bằng lời mời nào; chỉ "Khôi phục" đưa về `active` với tập quyền cũ.
- Email enqueue bằng chính `tx` của lệnh mời. Mời, sửa quyền, thu hồi, khôi phục không nhận `Idempotency-Key`; lặp lại ở trạng thái đích trả `204`, không ghi gì.
- Link sai, hết hạn, đã dùng, đã thu hồi: một mã lỗi, một câu, không lộ tên Sự kiện.
- Mọi route mới qua bộ test cách ly của Story 10.1.

**Never:**
- Không làm dashboard, trang đích, switcher hay tab theo quyền cho Thành viên Sự kiện (Story 10.4): sau story này người được mời có quyền ở API, còn dashboard web vẫn chỉ Owner mở được.
- Không đổi link soát vé, route `…/checkers/*`, mã `CHECKER_REVOKED`, Màn quét (Story 10.3).
- Không làm tự rời Sự kiện, chuyển quyền Owner, đổi người nhận thông báo theo quyền, bảng "ai ở Sự kiện nào" cấp BTC (Story 10.4, 10.5).
- Không cho người không phải Owner mời, sửa quyền hay thu hồi qua các route mới, kể cả với chính mình.
- Không xác minh email qua OTP, không thêm cách gắn email cho tài khoản chỉ có số điện thoại.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Mời | Owner, email hợp lệ, tập quyền hợp lệ | `201`; dòng `event_invitations`; job gửi email; audit `event_member.invited` | N/A |
| Mời lại cùng email | Đã có lời mời còn hiệu lực | Lời mời cũ `revoked_at`, lời mời mới thay; link cũ hết dùng | N/A |
| Tập quyền sai | Rỗng, quyền cấp BTC, một trong hai `checkin.*`, trùng | Không ghi | `400 VALIDATION_FAILED` (Mason đổi 06/12/2026; bản duyệt đầu ghi `422 VALIDATION_ERROR`, mã không có trong codebase) |
| Mời Owner | Email của Owner BTC | Không ghi | `409 EVENT_INVITATION_OWNER` |
| Mời người đã bị thu hồi | Email của tài khoản có dòng `revoked` ở Sự kiện | Không ghi | `409 EVENT_MEMBER_REVOKED` |
| Quá hạn mức | Hơn 20 lời mời trong 24 giờ ở một Sự kiện | Không ghi | `429 EVENT_INVITATION_LIMIT_REACHED` |
| Không phải Owner | Thành viên `manager` gọi route quản lý | Chặn | `403 FORBIDDEN_ROLE` |
| Xem trước | Token còn hiệu lực, chưa hoặc đã đăng nhập | Tên Sự kiện, tên BTC, danh sách quyền, email đã che, `emailMatches` | N/A |
| Link không dùng được | Sai, hết hạn, đã nhận, đã thu hồi, Sự kiện không còn | Không lộ gì | `404 EVENT_INVITATION_INVALID` |
| Nhận | Tài khoản có đúng email, chưa có dòng | Dòng `active`, `invited_via = email`, `invited_by`; lời mời `accepted_at`; audit `event_member.joined` | N/A |
| Nhận, sai email | Tài khoản email khác hoặc không có email | Không ghi | `409 EVENT_INVITATION_EMAIL_MISMATCH`, `details.maskedEmail` |
| Nhận khi đã `active` | Vd. đã nhận link soát vé | Tập quyền = hợp hai tập; audit `event_member.permissions_changed` (không đổi thì không ghi audit) | N/A |
| Nhận khi `revoked` | Dòng `revoked` | Không kích hoạt lại, lời mời giữ nguyên | `403 EVENT_ACCESS_REVOKED` |
| Nhận, là Owner | Owner của BTC | Thành công, không ghi dòng, lời mời `accepted_at` | N/A |
| Đăng ký qua lời mời | Chưa có tài khoản | Tài khoản tạo với email của lời mời và nhận trong một transaction | Email đã có tài khoản → `409 EMAIL_IN_USE` |
| Sửa quyền | Owner, thành viên `active` | `204`; hiệu lực ở request kế tiếp; audit ghi `permissions` | Thành viên `revoked` → `409 EVENT_MEMBER_REVOKED` |
| Sửa quyền, mất `event.edit` | Người đó cấp kết nối Google Sheets của Sự kiện | Kết nối `auth_revoked` (`grantor_removed`) cùng transaction | N/A |
| Thu hồi | Owner, thành viên `active` | `204`; `revoked_by`, `revoked_at`; kết nối Sheets người đó cấp ở Sự kiện này `auth_revoked`; request kế tiếp của họ `403 EVENT_ACCESS_REVOKED` | Đã `revoked` → `204`, không ghi |
| Khôi phục | Owner, thành viên `revoked` | `204`; `active` với tập quyền cũ | Dòng chỉ có quyền Soát vé ở Sự kiện đã hủy/kết thúc → `409` như route CTV |
| Thu hồi lời mời | Owner, lời mời đang chờ | `204`; link hết dùng | Đã thu hồi → `204`; đã nhận hoặc không có → `404 NOT_FOUND` |
| Đối tượng Sự kiện khác | `memberId`/`invitationId` của Sự kiện khác | Như không tồn tại | `404 NOT_FOUND` |

</frozen-after-approval>

## Code Map

Nền có sẵn (Story 10.1), dùng lại, không viết lại:
- `apps/api/src/modules/event-access/event-members.ts` -- `memberStatusOf` :90 (có `lock: 'share'`), `joinAsScanner` :165, `scannersOf` :217, `setScannerStatus` :245 (khóa Sự kiện `FOR UPDATE`, `UPDATE … WHERE status <> đích`, luật khôi phục khi Sự kiện hủy/kết thúc), `revokeMembersOfUser` :293 (không có nơi gọi; giữ cho Story 7.6, sửa comment).
- `apps/api/src/modules/event-access/{schema,invite-token,invite-rule,checker-invite.service,index,event-access.module}.ts` -- token 16 byte base64url + SHA-256 hex; `inviteActiveSql`, `timestamptzParam`; mô-đun `@Global`, không có config.
- `apps/api/src/flows/{checker-invite.flow,checkers.flow,checkers.controller,registration.flow}.ts` -- mẫu xem trước `@OptionalAuth` và nhận (khóa Sự kiện `FOR SHARE` trước mọi khóa advisory), `listCheckers` ghép `identity.userContacts`, `registerInvited` :110 (một `tx`: kiểm link → `createAccount` → nhận → `sealNewAccount`).
- `apps/api/src/modules/integration/sheet-revocation.ts` -- `revokeWhere` :71 (CAS, enqueue email, tín hiệu), `revokeSheetConnectionsOfGrantor` :119 (theo BTC + người cấp), `SheetRevocationQueues` :58 (phải `ready()` trước `tx`; hiện không mô-đun nào provide, thêm lại vào `flows/flows.module.ts:52`). `sheet_connections` có `event_id` (unique) và `granted_by_user_id`.
- `apps/api/src/platform/jobs/queue.ts:123` (`QueueProducer`, `defineQueue`, `registerQueueWorker`), `apps/api/src/modules/organizer/organizer-jobs.module.ts`, `apps/api/src/worker.module.ts:56` -- cách đăng ký queue và worker.
- `apps/api/src/platform/audit/audit.ts:226-237` -- action `event_member.*`; chỉ có `changedFields` (tên trường), không có chỗ ghi giá trị.
- `packages/contracts/src/organizer/{roles,members,organization}.ts`, `checkin.ts`, `errors.ts`, `jobs.ts`; `apps/api/src/platform/http/app-error.ts:3` (`DEFAULT_STATUS`).
- `apps/api/module-graph.cjs` -- `event-access: ['event','identity']`: không gọi `organizer`, tên BTC lấy ở `flows` (`organizationNameOf`).
- `apps/api/src/platform/db/grants.ts:30`; migration mới nhất `0056_event_members`.

Mẫu đã gỡ, đọc bằng `git show dada1ea:<path>` để dựng lại cho Sự kiện:
- `apps/api/src/modules/organizer/{invitation-jobs,invitation-email,members.service}.ts` -- token sinh trong worker lúc gửi (CAS ghi `token_hash`, gửi ngoài `tx`, rồi ghi `email_sent_at`), payload chỉ `{ invitationId }`; `queues.ready()` trước `tx`; hạn mức theo ngày; email `{ subject, text, html }`, link `${webOrigin}${PATH}#${token}`.
- `apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/members-manager.tsx`, `apps/web/app/(public)/loi-moi-btc/invitation-acceptance.tsx` -- form mời (kiểm email, lỗi tại ô), hàng lời mời, đọc token từ `#hash`, sai email kèm "Đăng xuất".

Test:
- `apps/api/test/organizer/isolation.test.ts` -- số route Sự kiện ghi cứng `toHaveLength(40)` :532; danh sách "đã gỡ" :111 cấm `POST/DELETE /v1/orgs/:orgId/invitations*` và `DELETE /v1/orgs/:orgId/members/:memberId` (đường mới nằm dưới `…/events/:eventId/`, không trùng).
- `apps/api/test/support/event-members.ts` -- `addEventMember`, `signUpEventMember`, `MANAGER`, `SCANNER`.

Web:
- `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/{event-tab-list.ts,event-tabs.tsx}` -- tab chọn bằng `?tab=`, danh sách `EVENT_TABS` :2-13, nhánh render :144-169. Chưa có cơ chế ẩn tab theo quyền.
- `…/[eventId]/{checkin-tab,checker-list}.tsx`, `apps/web/lib/checkin/{checker-view,api}.ts` -- mẫu gần nhất: `useQuery`/`useMutation`, `ConfirmDialog` theo `target`, `StatusBadge`, xử lý lỗi (`UNAUTHENTICATED` → đăng nhập; mã "cũ" → toast + tải lại), helper thuần có test vitest.
- `apps/web/app/(public)/loi-moi-ctv/checker-invite-acceptance.tsx`, `components/tickee/invited-register-form.tsx:37-55`, `lib/auth/hash-token.ts` -- trang nhận link, form đăng ký theo lời mời (hiện chỉ nhận token soát vé).
- `apps/web/components/ui/` có `checkbox`, chưa có radio-group. Chưa có nhãn tiếng Việt cho quyền ở đâu cả.
- `apps/web/e2e/organizer-mock.ts:166-210` (`defaultHandler`: route chưa mock trả 500), `e2e/{checkin-invite,checker-invite-accept,members}.spec.ts`, quy ước 320px.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/organizer/event-members.ts` (mới) + `errors.ts`, `jobs.ts`, `identity.ts`, `index` -- schema `InviteEventMemberRequest`, `EventMemberList` (`members[]`: id, tên, email, quyền, `invitedVia`, `joinedAt`, trạng thái; `invitations[]`: id, email, quyền, `expiresAt`), `UpdateEventMemberRequest`, `EventInvitationTokenRequest`, `EventInvitationPreview`, `AcceptedEventInvitation`; hằng `EVENT_INVITATION_PATH = '/loi-moi-su-kien'`, TTL 7 ngày, hạn mức 20; nhãn tiếng Việt của sáu quyền (Soát vé là một mục gồm hai quyền) kèm một dòng mô tả, và hàm suy ra bộ (`manager` | `scanner` | `custom`) từ tập quyền; mã lỗi mới ở bảng I/O; queue `event-access.send-invitation`; `RegisterInvitedRequest` thêm dạng `eventInvitationToken` -- một nguồn cho api và web.
- [x] `apps/api/src/modules/event-access/{schema,event-invitations,event-members,invitation-jobs,invitation-email,index,event-access.module}.ts` -- bảng `event_invitations` theo AD-30 (thêm `email_sent_at`, `accepted_by`; unique một phần trên `(event_id, email)` khi đang chờ; `token_hash` null cho tới khi worker gửi); hàm tạo/thu hồi/đọc lời mời, nhận lời mời (`joinByInvitation`: chèn hoặc hợp quyền), đổi quyền, đặt trạng thái cho mọi thành viên (dùng lại luật của `setScannerStatus`), liệt kê thành viên và lời mời đang chờ; producer + worker gửi email theo mẫu đã gỡ; mô-đun job nhận `WEB_ORIGIN`.
- [x] `apps/api/drizzle/0057_event_invitations.sql` (+ snapshot, journal), `apps/api/src/platform/db/grants.ts` -- bảng mới; chỉ `token_hash`, `email_sent_at`, `accepted_at`, `accepted_by`, `revoked_at` được UPDATE.
- [x] `apps/api/src/modules/integration/{sheet-revocation,index}.ts` -- thêm `revokeSheetConnectionOfGrantorForEvent(tx, boss, scope, eventId, userId)` trên `revokeWhere`; sửa các comment "chờ Story 10.2".
- [x] `apps/api/src/flows/{event-members.flow,event-members.controller,event-invitation.flow,event-invitation.controller,registration.flow,flows.module,index}.ts` -- `inviteEventMember`, `listEventMembers`, `changeEventMemberPermissions`, `revokeEventMember(tx, scope, eventId, userId, actor)`, `restoreEventMember`, `revokeEventInvitation`, `previewEventInvitation`, `acceptEventInvitation` (+ `…Within` cho đăng ký); route ở Design Notes; `SheetRevocationQueues` và queue lời mời vào providers, `ready()` trước `tx`; `registerInvited` nhận `eventInvitationToken` (email lấy từ lời mời).
- [x] `apps/api/src/platform/audit/audit.ts`, `apps/api/src/worker.module.ts` -- action `event_member.invited`, `event_member.permissions_changed`, `event_invitation.revoked`; đăng ký worker.
- [x] `apps/api/test/event-access/{event-invitations,event-member-management,invitation-job}.test.ts` (mới), `test/organizer/isolation.test.ts`, `test/identity/register-invited.test.ts`, `test/integration/*` -- phủ từng dòng I/O Matrix; hai lần nhận song song chỉ ra một dòng; Sheets `auth_revoked` khi thu hồi và khi mất `event.edit`, không đổi khi người bị thu hồi không phải người cấp; cập nhật số route.
- [x] `apps/web/lib/organizer/{event-members-api,event-members-view}.ts`, `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/{event-tab-list.ts,event-tabs.tsx,members-tab.tsx,member-permissions-field.tsx}` -- tab "Thành viên" sau "Check-in": form mời (email + chọn bộ "Quản lý Sự kiện" · "Soát vé" · "Tùy chọn" với sáu ô, mỗi ô một dòng mô tả), danh sách thành viên (tên, email, quyền, cách vào, thời điểm nhận, `StatusBadge`), "Sửa quyền" (`Dialog`), "Thu hồi"/"Khôi phục" (`ConfirmDialog` nêu hậu quả, kể cả Google Sheets), lời mời đang chờ kèm "Thu hồi lời mời"; `empty-state` "Chưa mời ai vào Sự kiện này."
- [x] `apps/web/app/(public)/loi-moi-su-kien/{page,event-invitation-acceptance}.tsx`, `components/tickee/invited-register-form.tsx` -- trang nhận theo mẫu `/loi-moi-ctv`: xem trước, "Đăng nhập" hoặc "Tạo tài khoản", nút "Nhận", sai email kèm "Đăng xuất", một màn "Lời mời đã hết hạn. Liên hệ người mời để nhận lời mời mới."; sau khi nhận hiện màn xác nhận (Design Notes).
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/checkin-tab.tsx`, `…/thanh-vien/members-manager.tsx` -- chỉ sửa câu chữ trỏ sang tab Thành viên nếu cần.
- [x] `apps/web/e2e/{event-members,event-invitation}.spec.ts` (mới), `e2e/organizer-mock.ts`, `apps/web/test/event-members-view.test.ts` -- mock mặc định cho `GET …/members`; ca theo I/O Matrix nhìn từ web; 320px không cuộn ngang.

**Acceptance Criteria:**
- Given Owner mời một email, when worker chạy, then người nhận có email tiếng Việt nêu tên Sự kiện, tên BTC, danh sách quyền, hạn theo giờ Việt Nam và link `/loi-moi-su-kien#<token>`; gửi lỗi thì job thử lại và không lộ token trong log.
- Given thành viên vừa bị thu hồi, when gọi bất kỳ route nào của Sự kiện đó, then `403 EVENT_ACCESS_REVOKED`; khôi phục xong thì request kế tiếp qua với tập quyền cũ.
- Given người được mời bộ `manager` đã nhận, when gọi `GET /v1/me/memberships`, then Sự kiện có trong `events` với đủ quyền, và các route của Sự kiện khác cùng BTC trả `403 NOT_A_MEMBER`.
- Given bộ cách ly của Story 10.1, when chạy, then mọi route mới được tự phát hiện và phân loại, Thành viên `manager` nhận `403 FORBIDDEN_ROLE` ở mọi route quản lý.
- Given Owner ở tab "Thành viên", when mời, sửa quyền, thu hồi, khôi phục, thu hồi lời mời, then danh sách cập nhật không cần tải lại trang và mỗi lỗi hiện đúng chỗ (lỗi email tại ô, lỗi khác ở banner hoặc toast).

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- Tập quyền sai ở `POST …/invitations` và `PATCH …/members/:memberId` trả `400 VALIDATION_FAILED` qua `parseRequest` (`details.issues` có path `permissions`), không thêm mã `VALIDATION_ERROR` hay status 422 (quyết định của người duyệt, 06/12/2026). Web chọn ô báo lỗi theo `details.issues[].path`.
- Sửa quyền (khi tập quyền thực sự đổi) và thu hồi (khi dòng thực sự chuyển `revoked`) thì thu hồi luôn mọi lời mời đang chờ (kể cả quá hạn) gửi tới email tài khoản của thành viên đó ở Sự kiện, cùng transaction, mỗi lời mời một audit `event_invitation.revoked` (actor: Owner): lời mời cũ không đưa lại quyền Owner vừa bỏ. Thành viên không có email thì không có gì để thu hồi (quyết định của người duyệt, 06/12/2026).
- Payload job là `{ invitationId, organizationName }` (không chỉ `{ invitationId }`): `event-access` không đọc được `organizer` (module-graph), nên tên BTC chụp lúc mời, như tên Sự kiện trong payload `organizer.notify-event-payout-changed`. Không email, không token.
- Lời mời đã nhận trả `404 EVENT_INVITATION_INVALID` cho mọi người, kể cả chính người vừa nhận (đúng dòng "Link không dùng được"). Hai lần nhận song song: một lần `200`, lần kia `404`, một dòng thành viên.
- Thứ tự kiểm khi nhận: link hợp lệ → đúng email → Owner → dòng thành viên. Owner có email khác email được mời nhận `409 EVENT_INVITATION_EMAIL_MISMATCH`.
- Thứ tự kiểm khi mời: body → Sự kiện của BTC (`404 EVENT_NOT_FOUND`) → email của Owner → người đang `revoked` → hạn mức → thu hồi lời mời đang chờ → chèn. Người đã là thành viên `active` vẫn mời được.
- `EventMember` có thêm `phone` (người vào bằng link soát vé có thể không có email); `EventInvitationPreview.emailMatches` là `null` khi chưa đăng nhập.
- `RegisterInvitedRequest` là một object phẳng với hai token tùy chọn (đúng một trong hai, `eventInvitationToken` không kèm `email`), không phải union: test sẵn có đòi lỗi từng ô giữ `path` của ô (không gộp thành `invalid_union`). `RegisterInvitedResponse` thêm `eventInvitation` (hình dạng `AcceptedEventInvitation`) cho màn xác nhận.
- Đăng ký qua lời mời bật `explainEmailInUse` (token chứng minh quyền với email): `EMAIL_IN_USE` kèm `details.resolution`. Email của lời mời thuộc "dòng người mua" thì dùng lại dòng đó, như đăng ký thường.
- Danh sách lời mời đang chờ chỉ gồm lời mời còn hạn; lời mời quá hạn vẫn chiếm unique `(event_id, email)` cho tới khi mời lại (lần mời lại thu hồi nó).
- `flows.revokeEventMember(tx, boss, scope, eventId, userId, actorUserId)` có thêm `boss` so với chữ ký trong task (cần để enqueue email mất quyền Google Sheets). Sửa quyền làm mất `event.edit` gọi thẳng `integration.revokeSheetConnectionOfGrantorForEvent`, cùng hàm mà flow thu hồi gọi.
- "Khôi phục" áp luật Sự kiện đã hủy/kết thúc cho dòng có tập quyền nằm trong bộ `scanner`; dòng có thêm quyền khác khôi phục được ở mọi trạng thái Sự kiện.
- Kết nối Google Sheets đã chuyển `auth_revoked` không tự nối lại khi "Khôi phục" thành viên (cần "Kết nối lại").
- Web: `components/ui/tabs.tsx` đổi `justify-center` thành `justify-start` ở `TabsList`. Với tab thứ bảy, dải tab tràn ở 375px và dải flex căn giữa cắt mất "Tổng quan" ở mép trái (10 ca e2e android cũ đỏ trước khi sửa). Dải `w-fit` nên khi vừa màn không đổi gì; trang Quản trị dùng chung component.
- Web: khi xem trước trả `emailMatches: false`, trang hiện ngay màn sai email kèm "Đăng xuất" thay vì nút "Nhận lời mời". `checkin-tab.tsx` và `thanh-vien/members-manager.tsx` không cần sửa; `checker-list.tsx` thêm câu "Người có quyền khác quản lý ở tab Thành viên."
- Test Google Sheets của story nằm ở `test/event-access/event-member-management.test.ts` (kết nối chèn bằng SQL, kiểm trạng thái, mã `grantor_removed` và job email), không thêm file dưới `test/integration/`.
- Thêm `apps/web/e2e-fullstack/event-invitation.spec.ts` (ngoài danh sách task): bước kiểm thủ công của spec chạy bằng api, worker và Mailpit thật.
- Kiểm thủ công (06/12/2026): Trên stack local: Owner mời một email ở tab "Thành viên", mở link trong email (hộp thư dev), đăng ký hoặc đăng nhập đúng email rồi nhận; Owner thấy thành viên mới, sửa quyền, thu hồi, khôi phục — đạt. Agent kiểm sau các bản sửa của review bằng `pnpm test:e2e:fullstack event-invitation` (api, worker, Mailpit thật, hai trình duyệt): đi nhánh đăng ký trên trang lời mời; nhánh đăng nhập bằng tài khoản có sẵn chỉ có test api và e2e mock, chưa thử trên stack thật. Lượt chạy đầu đỏ cả hai trình duyệt, ba lượt sau xanh (ghi ở deferred-work, E2-8).

## Spec Change Log

## Review Triage Log

Lượt 1 (06/12/2026), ba lớp: blind-hunter (15), edge-case-hunter (7), verification-gap (3 gap + 2 phát hiện khác). Hai mục cần ý Mason đã hỏi trực tiếp và làm như patch, không quay lại bước lập spec.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|-----------|---------|------------|-------|
| 1 | Mã mới `VALIDATION_ERROR` (422) nằm cạnh `VALIDATION_FAILED` (400), tách bằng suy đoán ở `parseWithPermissions` | medium | Bảng I/O ghi một mã không có trong codebase (lỗi khi viết spec); hai mã gần tên làm client phải đoán. | Mason chọn dùng `400 VALIDATION_FAILED`; bỏ mã mới, sửa dòng bảng I/O. Patch. |
| 2 | Web đoán ô sai theo tên mã: `inviteFailure` coi mọi `VALIDATION_FAILED` là lỗi email, hộp "Sửa quyền" coi mọi lỗi kiểm dữ liệu là "Chọn ít nhất một quyền" (hai reviewer) | low | Đúng ở `event-members-view.ts` và `members-tab.tsx` trước patch. | Patch: đọc `details.issues[].path`. |
| 3 | Lời mời đang chờ của một thành viên `active` vẫn dùng được sau khi Owner thu hẹp quyền hoặc thu hồi; nhận xong (hợp hai tập) thì quyền vừa bỏ quay lại | medium | `joinByInvitation` hợp quyền; không lệnh nào thu hồi lời mời khi sửa quyền. Spec không nêu. | Mason chọn tự thu hồi lời mời đang chờ của email đó. Patch + 3 test. |
| 4 | Thiếu test: tài khoản chưa đồng ý NĐ 13 trên `/loi-moi-su-kien` | medium | Gap của lớp verification-gap (đã kèm bằng chứng). | Patch: thêm ca e2e. |
| 5 | Thiếu test: `accept` trả 401 (phiên hết hạn) | medium | Gap của lớp verification-gap. | Patch: thêm ca e2e. |
| 6 | Thiếu test: job bỏ qua lời mời đã quá hạn | low | Gap của lớp verification-gap. | Patch: thêm ca vào `invitation-job.test.ts`. |
| 7 | Cache xem trước chỉ theo token, `emailMatches` lại theo người đăng nhập | low | `eventInvitationPreviewQueryKey(token)`, `staleTime` 30 giây. | Patch: thêm id người dùng vào key. |
| 8 | `onRegistered` gán `organizationId: result.eventId` ở nhánh dự phòng | low | Đúng; chưa ai đọc trường đó. | Patch: bỏ trường khỏi state. |
| 9 | Email ghi "có hiệu lực 7 ngày, tới …" dù hạn tính từ lúc mời | low | `invitation-email.ts:29`. | Patch: chỉ ghi hạn tuyệt đối. |
| 10 | `EVENT_INVITATION_TOKEN_PATTERN` không ai dùng | low | grep chỉ thấy nơi khai báo. | Patch: xóa. |
| 11 | Comment "mọi response `no-store`" sai với lỗi của guard | low | `@Header` chạy sau guard. | Patch: sửa comment. |
| 12 | Owner không thấy lời mời gửi email thất bại hẳn, không có nút gửi lại (hai reviewer) | medium | `EventInvitation` không có `emailSentAt`; toast "Đã gửi" hiện khi mới xếp hàng. Sửa cần thêm trường contract và UI. | Hoãn 10-5 (deferred-work). Giá: khi hệ thống thư hỏng kéo dài, Owner phải tự mời lại. |
| 13 | Tài khoản chỉ có số điện thoại không nhận được lời mời qua email | medium | `accountEmailOf` trả null → `EMAIL_MISMATCH`. Intent chủ ý loại (Never: không gắn email cho tài khoản chỉ có số điện thoại). | Hoãn 10-5 (deferred-work), cần Mason quyết cách gỡ. |
| 14 | Job gửi lại sinh token mới, link của lần gửi trước chết nếu email đó thực ra đã tới (hai reviewer) | low | Chỉ khi gửi xong mà ghi `email_sent_at` lỗi, hoặc SMTP trả kết quả mập mờ; người nhận có hai email, link sau dùng được. Sửa cần token tất định và một secret mới. | Bác: hiếm, hậu quả nhẹ, sửa không nhỏ. |
| 15 | Hạn mức chỉ theo Sự kiện, không theo BTC hay người nhận | low | Đúng; hạn mức 20/Sự kiện/24 giờ là luật Mason duyệt trong spec. | Bác: intent đã chọn. |
| 16 | Không có CHECK chữ thường cho `event_invitations.email` | low | Mọi nơi ghi đều qua `EmailAddress` đã chuẩn hóa; chưa có nơi ghi nào khác. | Bác: chắn một trạng thái chưa xảy ra. |
| 17 | Nhận lời mời với tư cách Owner, hoặc không đổi quyền, không có audit | low | `accepted_at`, `accepted_by` trên dòng lời mời đủ truy vết; bảng I/O ghi "không đổi thì không ghi audit". | Bác. |
| 18 | Hợp quyền vào dòng link soát vé giữ `invited_via = link`, `invited_by` null | low | Hai cột được bảo vệ khỏi UPDATE từ Story 10.1; tab hiện "Link soát vé" là đúng cách người đó vào lần đầu. | Bác. |
| 19 | `RegisterInvitedResponse.eventInvitation` khai lại hình dạng `AcceptedEventInvitation` | low | Đúng, để tránh import vòng; lệch nhau thì typecheck ở `registration.flow.ts` báo. | Bác. |
| 20 | Lời mời dùng lại `generateCheckerInviteToken`, `lockEventForCheckerInvite` (tên gây hiểu nhầm) | low | Chỉ là tên; hành vi đúng. Đổi tên chạm code Story 10.3. | Bác. |
| 21 | Lời mời hết hạn, đã thu hồi không được dọn hay hiển thị | low | Đúng; không gây sai hành vi (mời lại thì thu hồi dòng cũ). | Bác. |
| 22 | Không báo cho người bị ảnh hưởng khi sửa quyền, thu hồi, khôi phục; nhận xong không có đường vào Sự kiện | low | Intent loại: thông báo theo quyền và dashboard thành viên là Story 10.4. | Bác: ngoài intent. |
| 23 | `sessionStorage` bị chặn thì quay lại sau đăng nhập thấy "Lời mời đã hết hạn" | low | Cùng cơ chế với `/loi-moi-ctv` có từ trước; hiếm. | Bác. |
| 24 | Chữ ký `revokeEventMember` khác chữ ký trong task (thêm `boss`) | false | Đã ghi ở Implementation Notes; cách sửa là sửa spec. | Bác. |
| 25 | Mất `event.edit` không đi qua `revokeEventMember` | false | Cả hai gọi cùng `revokeSheetConnectionOfGrantorForEvent` và (sau patch) cùng `revokePendingInvitationsOfUser`; sửa quyền không phải thu hồi dòng. | Bác. |

## Design Notes

**Route** (dưới `/v1/orgs/:orgId/events/:eventId`, đều `members.manage`, `Cache-Control: no-store`): `GET /members`; `POST /invitations` (`201`); `POST /invitations/:invitationId/revoke`; `PATCH /members/:memberId`; `POST /members/:memberId/revoke`; `POST /members/:memberId/restore` (các lệnh ghi còn lại `204`). Ngoài nhánh BTC: `POST /v1/event-invitations/preview` (`@OptionalAuth`), `POST /v1/event-invitations/accept` (đăng nhập). Vì là quyền cấp BTC trên route có `:eventId`, Sự kiện lạ với Owner trả `404 EVENT_NOT_FOUND` từ handler (như `payout-account`).

**Lệch có chủ đích so với `epics.md`:**
- "Web đưa họ vào Sự kiện đó" và `Dialog` "Bạn không còn quyền ở Sự kiện {tên}": dashboard cho người được mời là Story 10.4. Ở story này, sau khi nhận hiện màn xác nhận nêu Sự kiện và quyền; có quyền Soát vé thì kèm nút "Mở Màn quét", không thì nút về trang chủ. Người bị thu hồi thấy màn "không còn quyền" sẵn có của Màn quét.
- Token sinh trong worker lúc gửi email (không phải lúc `POST`), như mẫu lời mời đã gỡ: token thô không bao giờ nằm trong DB hay payload job.
- Audit `event_member.invited` không ghi email (kể cả dạng đã che) vì audit chỉ có tên trường; target là id lời mời, `changedFields: ['permissions']`. Email nằm ở dòng lời mời.
- Thêm ba luật AC không nêu: hạn mức 20 lời mời mỗi Sự kiện trong 24 giờ; mời email của người đang `revoked` trả `409` (hướng Owner sang "Khôi phục"); người chưa có tài khoản đăng ký ngay trên trang lời mời.

**Luật theo trạng thái Sự kiện:** mời, sửa quyền, thu hồi được ở mọi trạng thái Sự kiện (sau khi kết thúc hoặc hủy vẫn cần người xem Đơn, xử lý hoàn tiền). Khôi phục giữ luật hiện có cho dòng chỉ có quyền Soát vé.

**Route CTV cũ** (`…/checkers/:id/revoke|restore`, `checkers.manage`) giữ nguyên, không qua flow mới: dòng trong bộ `scanner` không giữ `event.edit`, và mất `event.edit` đã thu hồi kết nối Sheets ngay lúc sửa quyền.

**Khóa:** nhận lời mời khóa Sự kiện `FOR SHARE`; sửa quyền, thu hồi, khôi phục khóa `FOR UPDATE` như `setScannerStatus`, nên lệnh cấp kết nối Sheets (đã kiểm lại `canGrant` trong transaction) không chen giữa.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: qua, không vòng.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api build && pnpm --filter @tickee/api test` -- expected: xanh, gồm `test/event-access/*` và `test/organizer/isolation.test.ts`.
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm --filter @tickee/web exec playwright test` -- expected: xanh.

**Manual checks (if no CLI):**
- Trên stack local: Owner mời một email ở tab "Thành viên", mở link trong email (hộp thư dev), đăng ký hoặc đăng nhập đúng email rồi nhận; Owner thấy thành viên mới, sửa quyền, thu hồi, khôi phục.
