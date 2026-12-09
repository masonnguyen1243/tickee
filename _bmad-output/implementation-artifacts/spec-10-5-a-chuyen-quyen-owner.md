---
title: 'Story 10.5-a: Chuyển quyền Owner'
type: 'feature'
created: '2026-12-07'
status: 'done'
baseline_commit: '06d31a6d4606c49e5f5afd7eaafc04da7a747d0e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-10-2-owner-moi-va-quan-ly-thanh-vien-su-kien.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Từ Story 10.1 mỗi BTC chỉ còn một Owner và không còn Admin, nên cách chuyển quyền cũ ("chuyển cho một Admin", Story 2.14) đã bị gỡ: hiện không có cách nào đổi người chịu trách nhiệm của một BTC.

**Approach:** Owner mời một email nhận quyền Owner (bảng mới `ownership_transfers` trong `organizer`, email gửi qua job, token 128 bit chỉ lưu hash, hạn 7 ngày) sau khi xác nhận lại bằng mật khẩu và gõ tên BTC. Người nhận mở link, đăng nhập bằng tài khoản có đúng email đó và bấm "Nhận quyền Owner"; `flows.acceptOwnershipTransfer` đổi Owner trong một transaction dưới khóa BTC. Đây là spec con đầu tiên của Story 10.5 (Mason tách ngày 07/12/2026); 10.5-b và 10.5-c làm sau.

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AC Story 10.5 (phần chuyển quyền) trong `epics.md`, AD-26 (spine :366), `EXPERIENCE.md` :110, :343, :349.
- Mọi route của Owner đòi `members.manage`. Lệnh mời đòi xác nhận lại (`x-reauth-token`, cơ chế mật khẩu sẵn có của Story 2.13) và tên BTC gõ lại khớp tên hiện tại; api kiểm cả hai, không chỉ web.
- Mỗi BTC tối đa một lời mời chuyển quyền còn hiệu lực; mời lại thì lời mời trước bị thu hồi. Trong lúc chờ, Owner vẫn là Owner và hủy được.
- DB chỉ lưu hash của token; token thô không nằm trong payload job, log hay audit. Email người nhận không ghi vào audit hay log dưới dạng đầy đủ.
- Nhận quyền chạy trong một transaction, dưới khóa dòng BTC `FOR UPDATE`, sau khi đọc lại lời mời dưới khóa: xóa dòng Owner cũ, ghi dòng Owner mới, xóa mọi dòng `event_members` của Owner mới trong BTC đó (mọi trạng thái), thu hồi mọi lời mời chuyển quyền còn lại của BTC. Sau commit BTC có đúng một Owner.
- Owner cũ không nhận dòng nào: request kế tiếp của họ ở BTC nhận `403 NOT_A_MEMBER`.
- Kết nối Google Sheets do Owner cũ cấp ở BTC chuyển `auth_revoked` (`grantor_removed`) trong cùng transaction (Mason, 07/12/2026).
- Số điện thoại liên hệ của BTC giữ nguyên; màn nhận quyền và email gửi Owner mới nhắc cập nhật (Mason, 07/12/2026).
- Email báo cho cả Owner cũ và Owner mới sau khi nhận, gửi qua job enqueue trong transaction.
- BTC đang bị Quản trị Tingee khóa không đổi được Owner: mời và nhận trả `409 ORGANIZATION_LOCKED`, không ghi gì; hủy lời mời vẫn được (Mason thêm 08/12/2026, sau review).
- Khi lời mời được tạo, Owner hiện tại nhận một email báo (email người nhận đã che, hạn, cách hủy, nhắc đổi mật khẩu nếu không phải mình) (Mason thêm 08/12/2026, sau review).

**Never:**
- Không làm thông báo theo quyền, banner theo quyền, "Rời Sự kiện" (10.5-b); không xóa bảng `checkers`, không siết CHECK `members.role`, không làm bảng "ai ở Sự kiện nào" (10.5-c).
- Không dùng lại đường `POST /v1/orgs/:orgId/members/:memberId/ownership-transfer` hay `/v1/org-invitations/*` (bộ cách ly cấm).
- Không đổi tài khoản nhận tiền, key Tingee, Token, phiên đăng nhập của ai; các thứ đó thuộc BTC.
- Không cho đăng ký tài khoản ngay trên trang nhận quyền, không thêm cách xác nhận lại mới (OTP, TOTP).
- Không tự chuyển quyền khi Owner không hoạt động, không cho Quản trị Tingee chuyển quyền thay.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Mời | Owner, `x-reauth-token` hợp lệ, email hợp lệ, tên BTC khớp | `201`; dòng `ownership_transfers` hạn 7 ngày; job gửi email; audit `ownership_transfer.invited` | N/A |
| Mời, thiếu xác nhận lại | Không có hoặc đã dùng `x-reauth-token` | Không ghi | `403 REAUTH_REQUIRED` |
| Mời, tên BTC sai | `organizationName` khác tên hiện tại (so sau `trim` + NFC) | Không ghi; token xác nhận lại chưa bị tiêu | `422 OWNERSHIP_TRANSFER_NAME_MISMATCH` |
| Mời chính mình | Email của Owner hiện tại | Không ghi | `409 OWNERSHIP_TRANSFER_SELF` |
| Mời lại | Đang có lời mời còn hiệu lực | Lời mời cũ `revoked_at`, lời mời mới thay; link cũ hết dùng | N/A |
| Quá hạn mức | Hơn 5 lời mời trong 24 giờ ở một BTC | Không ghi | `429 OWNERSHIP_TRANSFER_LIMIT_REACHED` |
| Xem lời mời đang chờ | Owner | Email người nhận, thời điểm hết hạn; không có thì `null` | N/A |
| Hủy | Owner, lời mời đang chờ | `204`; link hết dùng; audit `ownership_transfer.cancelled` | Không có lời mời đang chờ → `204`, không ghi |
| Không phải Owner | Thành viên Sự kiện gọi ba route trên | Chặn | `403 FORBIDDEN_ROLE` |
| Xem trước | Token còn hiệu lực, chưa hoặc đã đăng nhập | Tên BTC, email đã che, `emailMatches` (`null` khi ẩn danh) | N/A |
| Link sai | Token không khớp lời mời nào | Không lộ gì | `404 OWNERSHIP_TRANSFER_INVALID` |
| Link hết hạn | Quá `expires_at` | Không đổi gì | `410 OWNERSHIP_TRANSFER_EXPIRED` |
| Link đã dùng | `accepted_at` có | Không đổi gì | `409 OWNERSHIP_TRANSFER_USED` |
| Link đã hủy | `revoked_at` có (hủy, hoặc bị lời mời mới thay) | Không đổi gì | `409 OWNERSHIP_TRANSFER_CANCELLED` |
| Nhận, sai email | Tài khoản email khác hoặc không có email | Không đổi gì | `409 OWNERSHIP_TRANSFER_EMAIL_MISMATCH`, `details.maskedEmail` |
| Nhận | Tài khoản có đúng email | `200 { organizationId }`; đổi Owner như ở Always; lời mời `accepted_at`, `accepted_by`; audit `member.ownership_transferred`; hai job email | N/A |
| Nhận, đang là thành viên Sự kiện | Người nhận có dòng `event_members` (`active` hoặc `revoked`) ở BTC | Các dòng đó bị xóa; `GET /v1/me/memberships` chỉ còn BTC ở `organizations` | N/A |
| Nhận song song | Hai request cùng link | Một `200`, một `409 OWNERSHIP_TRANSFER_USED`; đúng một Owner | N/A |
| Người mời không còn là Owner | Lời mời do Owner trước đó tạo, BTC đã đổi Owner | Không dùng được | `409 OWNERSHIP_TRANSFER_CANCELLED` |
| Owner cũ sau khi chuyển | Request bất kỳ ở BTC | `403 NOT_A_MEMBER`; web hiện `Dialog` "{BTC} đã có Owner mới. Bạn không còn quyền ở BTC này." | N/A |
| Sheets của Owner cũ | Owner cũ cấp kết nối ở một hoặc nhiều Sự kiện | Các kết nối `auth_revoked` (`grantor_removed`) cùng transaction | N/A |

</frozen-after-approval>

## Code Map

Dùng lại, không viết lại:
- `apps/api/src/modules/organizer/schema.ts:141-160` -- `members` (`role` chỉ `owner`; unique `members_one_owner_per_organization_key` trên `(organization_id) WHERE role='owner'`, không deferrable nên phải xóa Owner cũ trước khi chèn Owner mới; unique `(organization_id, user_id)`). `organizer.service.ts:30` `organizationNameOf`, `:118` `isOwnerOf`. `organization-lock.ts` `lockOrganization(tx, ctx)`, `lockOrganizationById(tx, id)` (hiện chỉ dùng trong `organizer`: cần export cho `flows`).
- Xác nhận lại (Story 2.13): `apps/api/src/modules/identity/reauth.service.ts:91` `consumeReauth(tx, { userId, ...proof })`, `reauthProof(req, token)`, header `x-reauth-token` (`packages/contracts/src/identity.ts:251`); nơi dùng mẫu: `organizations.controller.ts:30-43`, `payout-account.service.ts:353`. Web: `apps/web/lib/auth/reauth.ts` (`withReauth`), `ReauthDialog` ở `app/providers.tsx:56`.
- Mẫu lời mời của Story 10.2: `apps/api/src/modules/event-access/{event-invitations,invitation-jobs,invitation-email,invite-token}.ts` (token sinh trong worker, CAS ghi `token_hash`, gửi ngoài `tx`, rồi ghi `email_sent_at`; `usable` theo đồng hồ DB; `…ByToken(db, token, { lock: 'update' })`), `apps/api/src/flows/event-invitation.{flow,controller}.ts` (`@OptionalAuth` cho xem trước, `accountEmailOf`, lỗi sai email kèm `maskedEmail`, `cache-control: no-store`). `organizer` không import được `event-access` (`module-graph.cjs`: `organizer: ['identity','tingee']`): token helper viết cục bộ trong `organizer` (16 byte base64url, SHA-256 hex; tiền lệ `git show dada1ea:apps/api/src/modules/organizer/invitation-token.ts`).
- Job: `apps/api/src/platform/jobs/queue.ts` (`defineQueue`, `QueueProducer`, `registerQueueWorker`), `apps/api/src/modules/organizer/organizer-jobs.module.ts` (worker, có `WEB_ORIGIN`), `organizer.module.ts:70-80` (producer), tên queue ở `packages/contracts/src/jobs.ts`. Mẫu email thông báo sau chuyển quyền đã gỡ: `git show dada1ea:apps/api/src/modules/organizer/{ownership-transfer-jobs,ownership-transfer-email}.ts`.
- `apps/api/src/modules/event-access/event-members.ts:311` `revokeMembersOfUser` chỉ đặt `revoked`; chưa có hàm xóa: thêm `deleteMembersOfUser(tx, scope, userId)` (trả số dòng, không audit từng dòng).
- `apps/api/src/modules/integration/sheet-revocation.ts:120` `revokeSheetConnectionsOfGrantor(tx, boss, organizationId, userId)` (chưa có nơi gọi; cần `SheetRevocationQueues.ready()` trước `tx`).
- `apps/api/src/platform/audit/audit.ts:25-29` `member.ownership_transferred` (comment còn tả 2.14: sửa); `platform/db/grants.ts` (`UPDATE_PROTECTED_COLUMNS`); migration mới nhất `0057_event_invitations`.
- `packages/contracts/src/organizer/event-members.ts:26-36` (mẫu hằng đường dẫn, TTL, `maskEmail` ở `organizer/members.ts:41`).

Web:
- `apps/web/app/(dashboard)/btc/[orgId]/cai-dat/page.tsx` -- đang là `OwnerOnly` + `ComingSoon`. UI cũ để tham khảo: `git show dada1ea:apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/members-manager.tsx` :217-420 (`Dialog` "Chuyển quyền Owner?", nhãn "Gõ tên BTC để xác nhận").
- `apps/web/app/(public)/loi-moi-su-kien/{page,event-invitation-acceptance}.tsx`, `lib/organizer/event-invitation-token.ts` -- mẫu trang nhận: token ở `#hash`, nhớ trong tab, `referrer: 'no-referrer'`, sai email kèm "Đăng xuất".
- `apps/web/components/tickee/dashboard-shell.tsx` (`useRemovedMidSession`), `removed-from-organization-dialog.tsx` (câu hiện tại "Owner của BTC đã xóa bạn." không còn đúng: không còn ai bị xóa khỏi BTC); `apps/web/lib/api/errors.ts:18-31` đổi `NOT_A_MEMBER` trên đường của Sự kiện thành `EVENT_NOT_FOUND`, nên Owner cũ đang ở trang Sự kiện không thấy `Dialog`.

Test: `apps/api/test/organizer/isolation.test.ts:121-128` (đường cấm), `members.test.ts:144-147`; mẫu test cũ `git show dada1ea:apps/api/test/organizer/{members.test.ts,ownership-transfer-job.test.ts}`; `apps/api/test/event-access/{event-invitations,invitation-job}.test.ts` (mẫu mới); `apps/web/e2e/{event-invitation,event-member-dashboard}.spec.ts`, `organizer-mock.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/organizer/ownership-transfer.ts` (mới) + `organizer.ts`, `errors.ts`, `jobs.ts` + test -- `InviteOwnershipTransferRequest { email, organizationName }`, `PendingOwnershipTransfer { id, email, expiresAt }`, `OwnershipTransferResponse { transfer | null }`, `OwnershipTransferTokenRequest`, `OwnershipTransferPreview { organizationName, maskedEmail, emailMatches }`, `AcceptedOwnershipTransfer { organizationId }`; hằng `OWNERSHIP_TRANSFER_PATH = '/nhan-quyen-owner'`, TTL 7 ngày, hạn mức 5; bảy mã lỗi ở bảng I/O; hai queue `organizer.send-ownership-transfer-invitation`, `organizer.notify-ownership-transferred`.
- [x] `apps/api/src/modules/organizer/{schema,ownership-transfers,ownership-transfer-jobs,ownership-transfer-email,transfer-token,organizer.module,organizer-jobs.module,index}.ts`, `apps/api/drizzle/0058_ownership_transfers.sql` (+ snapshot, journal), `platform/db/grants.ts` -- bảng `ownership_transfers` (`organization_id`, `email`, `token_hash` null tới khi gửi, `expires_at`, `email_sent_at`, `accepted_at`, `accepted_by`, `revoked_at`, `invited_by`, `created_at`; unique một phần trên `organization_id` khi đang chờ; chỉ các cột trạng thái được UPDATE); tạo, hủy, đọc lời mời đang chờ, tra theo token kèm trạng thái (`usable` | `expired` | `used` | `cancelled`), đánh dấu đã nhận; worker gửi email mời (mẫu 10.2) và worker báo hai người sau khi chuyển; hàm đổi dòng Owner (xóa cũ, chèn mới) cho `flows`.
- [x] `apps/api/src/modules/event-access/{event-members,index}.ts` -- `deleteMembersOfUser`.
- [x] `apps/api/src/flows/{ownership-transfer.flow,ownership-transfer.controller,flows.module,index}.ts`, `platform/audit/audit.ts`, `worker.module.ts` -- route ở Design Notes; `inviteOwnershipTransfer` (khóa BTC → tên khớp → không phải chính mình → hạn mức → `consumeReauth` → thu hồi lời mời cũ → chèn → audit → enqueue, một `tx`); `cancelOwnershipTransfer`; `previewOwnershipTransfer`; `acceptOwnershipTransfer` theo Always (thứ tự: tra token → khóa BTC → đọc lại lời mời `FOR UPDATE` → trạng thái → người mời còn là Owner → đúng email → đổi Owner → xóa `event_members` → thu hồi Sheets của Owner cũ → đánh dấu đã nhận, thu hồi lời mời khác → audit → enqueue email); audit `ownership_transfer.invited`, `ownership_transfer.cancelled`.
- [x] `apps/api/test/organizer/{ownership-transfer,ownership-transfer-job}.test.ts` (mới), `test/organizer/isolation.test.ts` -- phủ từng dòng bảng I/O; nhận song song; Owner cũ `NOT_A_MEMBER` ở route BTC và route Sự kiện; Owner mới gọi được route Owner; Sheets của Owner cũ `auth_revoked`, của người khác không đổi; email mời có link `/nhan-quyen-owner#<token>`, lỗi gửi không lộ token hay email; cập nhật số route.
- [x] `apps/web/app/(dashboard)/btc/[orgId]/cai-dat/{page,ownership-transfer-section}.tsx`, `apps/web/lib/organizer/{ownership-transfer-api,ownership-transfer-view}.ts` -- khối "Chuyển quyền Owner": ô email → `withReauth` → `Dialog` "Chuyển quyền Owner?" nêu "Sau khi {email} nhận, bạn không còn quyền gì ở {BTC}." và ô "Gõ tên BTC để xác nhận" (nút tắt tới khi khớp); lời mời đang chờ hiện email, hạn (giờ Việt Nam) và "Hủy" (`ConfirmDialog`); lỗi email tại ô, lỗi khác ở banner.
- [x] `apps/web/app/(public)/nhan-quyen-owner/{page,ownership-transfer-acceptance}.tsx`, `lib/organizer/ownership-transfer-token.ts` -- xem trước: tên BTC, "Bạn sẽ quản lý tài khoản nhận tiền, Token và mọi Sự kiện của {BTC}.", nhắc cập nhật số điện thoại liên hệ của BTC; chưa đăng nhập → "Đăng nhập" (quay lại đây) kèm dòng "Chưa có tài khoản? Đăng ký rồi mở lại link trong email."; nút "Nhận quyền Owner" → `/btc/{organizationId}`; sai email kèm "Đăng xuất"; mỗi trạng thái link (sai, hết hạn, đã dùng, đã hủy) một câu riêng.
- [x] `apps/web/components/tickee/{dashboard-shell,removed-from-organization-dialog}.tsx` -- `Dialog` của Owner cũ dùng câu ở bảng I/O; ở chế độ Owner, khi một request nhận `NOT_A_MEMBER` hoặc `EVENT_NOT_FOUND`, tải lại memberships và mở `Dialog` nếu BTC không còn trong `organizations` (Owner cũ đang ở trang Sự kiện cũng thấy).
- [x] `apps/web/e2e/{ownership-transfer,ownership-transfer-accept}.spec.ts` (mới), `e2e/organizer-mock.ts`, `apps/web/test/ownership-transfer-view.test.ts`, `apps/web/e2e-fullstack/ownership-transfer.spec.ts` (mới, không đăng ký tài khoản mới: dùng hai tài khoản có sẵn của stack hoặc tạo qua seed) -- ca theo bảng I/O nhìn từ web; 320px không cuộn ngang.

**Acceptance Criteria:**
- Given Owner đã mời và người nhận đã nhận, when đọc bảng `members` của BTC, then có đúng một dòng `owner` là người nhận, và Owner cũ không còn dòng nào ở `members` hay `event_members` của BTC.
- Given lời mời đang chờ, when Owner tiếp tục dùng dashboard, then mọi quyền Owner còn nguyên cho tới khi người kia nhận.
- Given bộ cách ly của Story 10.1, when chạy, then ba route mới của Owner được tự phát hiện ở nhánh BTC và Thành viên `manager` nhận `403 FORBIDDEN_ROLE`; hai đường bị cấm vẫn không tồn tại.
- Given worker gửi email mời lỗi, when job thử lại, then log và lỗi lưu ở job không có token hay email.

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- Bảng I/O có tám mã lỗi mới, không phải bảy như dòng task ghi: `OWNERSHIP_TRANSFER_NAME_MISMATCH` (422), `_SELF` (409), `_LIMIT_REACHED` (429), `_INVALID` (404), `_EXPIRED` (410), `_USED` (409), `_CANCELLED` (409), `_EMAIL_MISMATCH` (409). Làm đủ tám theo bảng I/O.
- `packages/contracts/test/organizer.test.ts` (Story 10.1) cấm mọi queue có tên `notify-ownership-transferred`; spec này đòi đúng tên queue đó nên phép kiểm chỉ còn cấm `send-admin-invitation`.
- Payload job mời là `{ transferId }` (không có tên BTC: `organizer` tự đọc tên lúc gửi). Payload job báo đã chuyển là `{ organizationId, previousOwnerUserId, newOwnerUserId, recipientUserId? }`: job gốc tạo hai job con (Owner cũ, Owner mới), mỗi job con một email.
- Thứ tự trạng thái link khi một lời mời vừa bị hủy vừa quá hạn: đã dùng → đã hủy → hết hạn (lời mời quá hạn rồi bị lời mời mới thay trả `409 OWNERSHIP_TRANSFER_CANCELLED`).
- "Người mời không còn là Owner" kiểm ở cả xem trước lẫn nhận. Sau một lần nhận thành công, mọi lời mời đang chờ của BTC đã bị thu hồi, nên nhánh này chỉ chạy khi dòng Owner đổi ngoài luồng nhận; test tạo trạng thái đó bằng SQL.
- Người nhận chính là người mời (Owner đổi email tài khoản sang email được mời sau khi mời) → `409 OWNERSHIP_TRANSFER_SELF`, không đổi gì. Bảng I/O không có dòng này.
- "Hủy" và "mời lại" thu hồi mọi lời mời đang chờ kể cả đã quá hạn, mỗi lời mời một audit `ownership_transfer.cancelled`. Lần thu hồi "lời mời còn lại" sau khi nhận không ghi audit (dòng `member.ownership_transferred` đã ghi việc đó).
- Audit `member.ownership_transferred`: actor và đối tượng đều là Owner mới (người bấm "Nhận quyền Owner"), `changedFields: ['role']`; người mời nằm ở dòng `ownership_transfer.invited`. Audit `ownership_transfer.invited` không ghi email (kể cả dạng đã che), như `event_member.invited`.
- `GET …/ownership-transfer` chỉ trả lời mời còn hạn; lời mời quá hạn vẫn chiếm unique "một lời mời đang chờ mỗi BTC" tới khi mời lại hoặc hủy.
- `organizer` xuất `lockOrganization`/`lockOrganizationById` cho `flows` dưới tên `lockOrganizationRow`/`lockOrganizationRowById` (`flows` đã có `lockOrganization` của Quản trị Tingee, nghĩa khác).
- Email gửi Owner mới dẫn tới trang "Tài khoản nhận tiền" của BTC (nơi sửa số điện thoại liên hệ hiện nay), không phải Cài đặt.
- Web, Cài đặt BTC: giữ thẻ "Sắp có" (sửa tên và kênh liên hệ chưa làm), khối "Chuyển quyền Owner" nằm dưới. Thứ tự thao tác: nhập email → "Chuyển quyền Owner" → `Dialog` gõ tên BTC → api trả `REAUTH_REQUIRED` → hộp mật khẩu → lệnh tự gửi lại. Api kiểm tên, email của chính mình và hạn mức trước khi xét lần xác nhận, nên ba lỗi đó hiện ngay trong `Dialog`, không tốn một lần nhập mật khẩu.
- Web, trang nhận: dòng "Chưa có tài khoản? Đăng ký rồi mở lại link trong email." kèm link sang `/dang-ky` (không có form hay nút đăng ký trên trang).
- Web, `Dialog` của Owner cũ: `NOT_A_MEMBER` (route cấp BTC) và `EVENT_NOT_FOUND` (route Sự kiện) đều tải lại memberships rồi mới kết luận. Không tải lại được memberships thì `NOT_A_MEMBER` vẫn mở `Dialog`, `EVENT_NOT_FOUND` thì không. Owner mở một Sự kiện không tồn tại tốn thêm một lần tải memberships.
- Full-stack: stack chạy `db:seed --email` cho bốn tài khoản `e2e-chuyen-quyen-{a,b}-{project}@tickee.local` (mỗi project Playwright một cặp, mỗi tài khoản có một BTC demo riêng), vì ca này đổi Owner và không được đụng BTC demo chung của các ca chạy song song. Ca tự chọn chiều chuyển theo tài khoản đang giữ BTC, nên chạy lại được.
- BTC đang bị Quản trị Tingee khóa (`organizations.locked_at`, Story 7.4) không đổi Owner được: mời và nhận trả `409 ORGANIZATION_LOCKED` sau khi khóa dòng BTC, không ghi gì (mời không tốn lần xác nhận lại); hủy và xem trước vẫn được; trang nhận hiện câu của api (Mason, 08/12/2026).
- Khi tạo lời mời, cùng transaction enqueue thêm job `organizer.notify-ownership-transfer-started` (payload chỉ `{ transferId }`): email gửi tới email tài khoản của chính Owner đang mời, nêu BTC, email người nhận đã che, hạn giờ Việt Nam, câu "Không phải bạn? Hủy lời mời ở Cài đặt BTC và đổi mật khẩu ngay." và link Cài đặt BTC; Owner không có email thì bỏ qua (Mason, 08/12/2026).
- Nhận quyền thu hồi mọi lời mời Sự kiện đang chờ gửi tới email của Owner mới ở BTC đó, cùng transaction, mỗi lời mời một audit `event_invitation.revoked` (actor: Owner mới) (review).
- Kiểm thủ công (08/12/2026): Trên stack local: Owner mời một email ở Cài đặt BTC (nhập mật khẩu, gõ tên BTC), mở link trong hộp thư dev bằng tài khoản có email đó, bấm "Nhận quyền Owner" và vào dashboard BTC; trình duyệt của Owner cũ hiện `Dialog` "đã có Owner mới" ở thao tác kế tiếp — đạt. Agent kiểm bằng `pnpm test:e2e:fullstack` sau các bản sửa của review (api, worker, Mailpit thật; 9 qua, 1 bỏ qua có chủ ý): `e2e-fullstack/ownership-transfer.spec.ts` đi đủ các bước ở cả hai trình duyệt, gồm email báo Owner cũ.
- Sau lượt patch, người điều phối sửa một test: ca "ràng buộc DB" trong `test/organizer/ownership-transfer.test.ts` dùng hash cố định nên trùng unique `token_hash` từ lượt chạy thứ hai (DB test giữ dòng cũ); đổi sang hash riêng mỗi lượt.

## Spec Change Log

## Review Triage Log

Lượt 1 (08/12/2026), ba lớp: blind-hunter (18), edge-case-hunter (6), verification-gap (3 gap + 1 phát hiện khác). Hai mục cần ý Mason đã hỏi trực tiếp và làm như patch. Phát hiện trùng giữa các lớp ghi chung một dòng.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|-----------|---------|------------|-------|
| 1 | Mời và nhận không xét BTC đang bị khóa | medium | `ownership-transfer.flow.ts` không đọc `locked_at`; spec không nêu. | Mason chọn chặn. Patch + test. |
| 2 | Owner không được báo khi một lời mời chuyển quyền được tạo | medium | Chỉ có email sau khi chuyển xong; tài khoản Owner bị lộ thì 7 ngày còn hủy được trôi qua im lặng. | Mason chọn gửi email báo. Patch: queue `organizer.notify-ownership-transfer-started` + test. |
| 3 | Vòng deadlock giữa nhận quyền và cấp kết nối Google Sheets | high | Subagent kiểm theo yêu cầu: lệnh cấp giữ dòng quyền `FOR SHARE` rồi chèn `sheet_connections` (FK khóa `organizations`), nhận quyền giữ `organizations FOR UPDATE` rồi xóa đúng dòng đó. Hai test mới đỏ khi gỡ bản sửa. | Patch: nhận quyền khóa dòng `members` của Owner và các dòng `event_members` của người nhận trước, rồi mới khóa BTC. |
| 4 | Email "đã chuyển quyền" in email hoặc số điện thoại thật của người kia khi tài khoản không có tên; test không đi nhánh có tên (hai lớp) | medium | `label()`: `name \|\| email \|\| phone`. | Patch: tên, không thì email đã che, không thì nhãn trung tính; test hai nhánh. |
| 5 | Câu cảnh báo gửi Owner cũ viết ở ngôi thứ ba | low | Đúng. | Patch. |
| 6 | Mời/hủy qua guard rồi chờ khóa BTC trong lúc người kia nhận quyền: chạy tiếp với tư cách Owner cũ | medium | Guard kiểm Owner trước khóa. | Patch: kiểm lại `isOwnerOf` sau khóa → `403 NOT_A_MEMBER`; test. |
| 7 | Lời mời Sự kiện đang chờ của email Owner mới không được dọn | low | `deleteMembersOfUser` chỉ xóa `event_members`. | Patch: thu hồi trong cùng transaction; test. |
| 8 | Thiếu test: quyền ghi cột của `ownership_transfers` | medium | Gap của lớp verification-gap. | Patch. |
| 9 | Thiếu test: nhánh tải lại memberships thất bại của `useRemovedMidSession` | medium | Gap. | Patch: hai ca e2e. |
| 10 | Thiếu test: hạn mức đếm cả lời mời đã hủy | low | Đúng. | Patch. |
| 11 | `cancelling` giữ `true` khi lời mời đang chờ biến mất lúc hộp hủy đang mở | low | Đúng. | Patch (chưa có test riêng). |
| 12 | Truy vấn xem trước (khóa chứa token) còn trong cache sau khi quên token | low | Đúng. | Patch. |
| 13 | Job gửi lại sinh token mới làm link của email đã tới chết; hai lượt chạy chồng nhau cùng ghi `token_hash` (hai lớp) | low | Cùng mẫu với Story 10.2 (đã bác ở đó): chỉ khi gửi xong mà ghi `email_sent_at` lỗi; người nhận có hai email, link sau dùng được. | Bác. |
| 14 | Owner không thấy email mời gửi thất bại hẳn, không có nút gửi lại | medium | `PendingOwnershipTransfer` không có `emailSentAt`. | Hoãn 10.5-c (deferred-work), làm cùng mục của lời mời Sự kiện. |
| 15 | Audit `member.ownership_transferred` không nối được với lời mời; thu hồi ngầm không có audit; mời đè lên lời mời đã hết hạn ghi `cancelled` | low | Dòng lời mời giữ `invited_by`, `accepted_by`, `accepted_at`; audit chỉ có tên trường. | Bác. |
| 16 | Hạn tính theo `now()` lúc transaction bắt đầu, không phải sau khi chờ khóa | low | Lệch tối đa bằng thời gian chờ khóa (mili giây tới vài giây) trên hạn 7 ngày. | Bác. |
| 17 | `replaceOwner` dựa vào bất biến "không có dòng `members` nào ngoài Owner" | low | Migration 0056 đã xóa mọi dòng Admin; không nơi nào chèn vai khác. | Bác. |
| 18 | Email trong `ownership_transfers` không có đường dọn | low | Cùng loại với `event_invitations`; chưa có chính sách lưu giữ chung. | Bác. |
| 19 | `Dialog` "đã có Owner mới" hiện cả khi BTC không còn tồn tại | low | Chưa có tính năng xóa BTC. | Bác. |
| 20 | Mọi `EVENT_NOT_FOUND` ở chế độ Owner gây một lần tải lại memberships | low | Đúng; một request cho một URL Sự kiện sai. | Bác. |
| 21 | `sessionStorage` bị chặn thì mất token sau khi đăng nhập; link "Đăng ký" không kèm `returnTo` | low | Cùng cơ chế với hai trang lời mời có sẵn. | Bác. |
| 22 | Nhận lời mời Sự kiện song song với nhận quyền Owner có thể để lại một dòng `event_members` của Owner mới | low | Cần hai thao tác của cùng một người trong cùng khoảnh khắc; hậu quả là Owner có một dòng thừa không đổi quyền. | Bác. |
| 23 | memberships đang tải dở có thể bị dùng lại, không mở `Dialog` | maybe-false | `fetchQuery` với `staleTime: 0`; chưa dựng được ca tái hiện. Nếu đúng chỉ làm trễ `Dialog` tới lỗi kế tiếp. | Bác (thấp). |
| 24 | Tám mã lỗi thay vì "bảy" ghi ở task | false | Bảng I/O liệt kê tám; chữ "bảy" ở task là đếm nhầm khi viết spec. | Bác. |
| 25 | Nhánh `OWNERSHIP_TRANSFER_SELF` ở lệnh nhận không tới được qua api | low | Chưa có tính năng đổi email tài khoản; nhánh chặn vô hại. | Bác. |
| 26 | Danh sách tài khoản seed của bộ full-stack chép tay ở hai nơi | low | Đúng; lệch nhau thì bài full-stack đỏ ngay. | Bác. |

## Design Notes

**Route:** dưới `/v1/orgs/:orgId` (`members.manage`, `no-store`): `GET /ownership-transfer` (lời mời đang chờ hoặc `null`); `POST /ownership-transfer` (`201`, cần `x-reauth-token`); `POST /ownership-transfer/cancel` (`204`). Ngoài nhánh BTC: `POST /v1/ownership-transfers/preview` (`@OptionalAuth`), `POST /v1/ownership-transfers/accept` (đăng nhập). Token chỉ đi trong body.

**Vì sao lỗi link tách bốn mã** (khác lời mời Sự kiện, một mã): AC đòi "thông báo rõ từng trường hợp"; người cầm token 128 bit đã chứng minh nhận được email, và câu báo lỗi không nêu tên BTC.

**Xác nhận lại bằng mật khẩu:** spine và `EXPERIENCE.md` ghi OTP/TOTP, nhưng cơ chế đang chạy của Story 2.13 là nhập lại mật khẩu (`ReauthMethod.PASSWORD`) và mọi thao tác nhạy cảm khác đang dùng nó; story này dùng cơ chế sẵn có.

**Người nhận chưa có tài khoản:** mời được (không lộ email đó có tài khoản hay không); muốn nhận thì phải có tài khoản với đúng email. Trang nhận không có form đăng ký vì đăng ký thường của Tickee tạo luôn một BTC mới.

**Không cần xử lý riêng:** thông báo cấp BTC đọc Owner từ `members` lúc gửi nên tự theo Owner mới; `created_by` ở tài khoản nhận tiền và key Tingee chỉ là dấu vết.

**Mục hoãn 10-5 làm ở đây:** phần "mất quyền Owner thật trên đường của Sự kiện hiện thành Không tìm thấy Sự kiện" (task web thứ ba). Phần "Owner có dòng thành viên ở chính BTC mình" hết khả năng xảy ra: nhận quyền xóa các dòng đó.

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
- Trên stack local: Owner mời một email ở Cài đặt BTC (nhập mật khẩu, gõ tên BTC), mở link trong hộp thư dev bằng tài khoản có email đó, bấm "Nhận quyền Owner" và vào dashboard BTC; trình duyệt của Owner cũ hiện `Dialog` "đã có Owner mới" ở thao tác kế tiếp.
