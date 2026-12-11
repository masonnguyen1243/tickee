---
title: 'Story 11.5: Dọn mô hình lời mời'
type: 'refactor'
created: '2026-12-10'
status: 'done'
route: 'dispatch'
baseline_commit: '87c8f040935b725b829cff62796034256e96bba9'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau 11.1–11.4, người có quyền ở Sự kiện chỉ còn đến từ Tài khoản Thành viên do Owner gán. Mã, bảng và trang của Epic 10 vẫn còn: lời mời email, link soát vé, `register-invited`, "Rời Sự kiện". Dòng của người nhận theo các đường đó không cho quyền gì, nhưng vẫn nằm trong danh sách và vẫn phải bảo trì.

**Approach:**
- Gỡ hết đường vào bằng lời mời ở contracts, api và web, viết lại hoặc thay test tương ứng.
- Chạy migration phiên bản 2 (AD-30, AD-36) để xóa dữ liệu và cấu trúc cũ.
- Thêm kiểm CI để những chuỗi này không quay lại.
- Xác nhận chuyển quyền Owner tới người đã là Owner BTC khác vẫn được.
- Cập nhật runbook.

## Boundaries & Constraints

**Always:**
- **Nguồn:** AC Story 11.5 trong `epics.md`, AD-18, AD-25, AD-26, AD-30, AD-36; EXPERIENCE.md dòng 18, 90, 94, 108, 375, 394.
- **Gỡ hết đường lời mời:**
  - `POST /v1/identity/register-invited`;
  - `event-invitations/preview|accept`, `checkin/invites/preview|accept`;
  - `GET|POST …/checker-invite`, `POST …/invitations`, `…/invitations/:id/revoke|resend`;
  - `flows.acceptEventInvitation`, `flows.acceptCheckerInvite`;
  - queue và email `event-access.send-invitation`;
  - "Rời Sự kiện" và `POST /v1/me/events/:eventId/leave`;
  - trang `/loi-moi-su-kien`, `/loi-moi-ctv`.
  - Cùng đợt gỡ (mục hoãn 11.5): `GET /v1/orgs/:orgId/event-members` và job một lần `integration.revoke-non-owner-sheet-grants`. Queue đã gỡ vào `retired-queues.ts`.
- **Audit:** `event_member.invited|joined|left` (và `checker_invite.*`, `event_invitation.*`) giữ trong union `AuditAction`, vì `audit_events` chỉ cho INSERT. Không mã nào còn ghi các tên này. Thu hồi luôn audit `event_member.revoked`.
- **Test:** test của các đường đã gỡ bị xóa hoặc viết lại theo Tài khoản Thành viên. Không xóa test cách ly hay e2e (mock hoặc fullstack) nào mà không có test thay phủ cùng hành vi còn lại. Riêng `e2e-fullstack` cần một spec mới: Owner tạo Tài khoản Thành viên, gán vào Sự kiện; người đó đăng nhập, thấy Sự kiện và quét được.
- **Migration `0063`, phiên bản 2.** Mason xác nhận M11 ngày 10/12/2026: staging không có dữ liệu cần giữ. Migration gồm:
  - xóa mọi dòng `event_members` của người không phải `member_account`;
  - bỏ bảng `event_invitations`, `checker_invites`;
  - bỏ cột `event_members.invited_via`, `invited_by` cùng CHECK, index và grant;
  - sửa dòng người mua bị gắn sai `owner_account` khi triển khai cuốn chiếu 0060 (mục hoãn 11.5), dùng cùng vị từ `isBuyerRow` và tạm tắt `users_kind_guard` trong migration;
  - bỏ trigger tương thích `events_cancelled_at_fill` ("gỡ ở phiên bản 2" trong 0060).
  - Header migration ghi điều kiện triển khai theo mẫu 0059: dừng mọi bản api cũ trước khi chạy.
- **Chuyển quyền Owner tới người đã là Owner BTC khác thì nhận được.** Switcher hiện mọi BTC họ là Owner. Người nhận là `member_account` vẫn bị từ chối.
- **Owner cũ không còn BTC nào:** dashboard hiện `empty-state` "Bạn không còn là Owner của BTC nào." với một nút "Đăng xuất" (Mason chốt 10/12/2026; chưa có đường tạo BTC thứ hai). Tài khoản Tickee chưa từng là Owner giữ câu hiện có, nhưng bỏ phần nói về link mời.
- **Kiểm CI:** một test Vitest quét `packages/contracts/src`, `apps/api/src`, `apps/web/{app,components,lib}`. Test đỏ khi gặp `checker_invites`, `event_invitations`, `invited_via`, `invited_by`, hay đường dẫn route lời mời (`register-invited`, `event-invitations`, `checkin/invites`, `checker-invite`, `/invitations`, `/leave`, `loi-moi-su-kien`, `loi-moi-ctv`). Có allowlist có lý do cho tên audit lịch sử. Không quét `apps/api/drizzle`.
- **Runbook (`README.md`):**
  - cách Owner cấp tài khoản cho CTV (trang Thành viên, gán ở tab Thành viên hoặc tab Check-in);
  - cách gỡ tạm khóa đăng nhập ("Gỡ tạm khóa" của Owner);
  - không có đường tự đặt lại mật khẩu cho Tài khoản Thành viên, chỉ Owner đặt lại;
  - điều kiện triển khai Epic 11: api lên trước web vì `Me.kind` (mục hoãn 11.5), dừng bản api cũ trước khi chạy `0063`;
  - gỡ các dòng nói về lời mời email và `/loi-moi-su-kien`.

**Never:**
- Không đổi luồng chuyển quyền Owner qua email (10.5) ngoài phần bỏ thu hồi lời mời Sự kiện. Giữ mọi thứ nó dùng chung: `invitationEmailStateOf`, `INVITATION_EMAIL_ALREADY_SENT`, `maskEmail`, `hash-token`, `invitation-email-view`, `use-invitation-clock`.
- Không sửa migration cũ (`0059`–`0062`).
- Không đổi hành vi gán, sửa quyền, thu hồi, khôi phục và hết quyền của 11.3–11.4, ngoài phần bỏ trường `invitedVia`, `left`.
- Không thêm đường tạo BTC thứ hai.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Route lời mời cũ | Gọi bất kỳ route đã gỡ | Không có route | `404` của Nest |
| Trang cũ | Mở `/loi-moi-su-kien?…`, `/loi-moi-ctv?…` | Trang 404 của web | N/A |
| Migration có dữ liệu cũ | Dòng `event_members` của `owner_account` (đường email/link), dòng của `member_account`, lời mời, link | Chỉ còn dòng của `member_account`; hai bảng và hai cột không còn | N/A |
| Người mua sai loại | `users.kind = owner_account` khớp `isBuyerRow` | Thành `buyer_record` | N/A |
| Owner thật | `owner_account` có `members` hay `sessions` | Giữ nguyên | N/A |
| Chuyển quyền tới Owner BTC khác | Người nhận đã là Owner BTC B, nhận quyền BTC A | Nhận được; `/v1/me/memberships` có A và B; switcher hiện cả hai | N/A |
| Chuyển quyền tới Tài khoản Thành viên | Người nhận là `member_account` | Không nhận được | Như Story 11.1 |
| Owner cũ hết BTC | Chuyển quyền BTC duy nhất | Dialog "{BTC} đã có Owner mới…" rồi `empty-state` "Bạn không còn là Owner của BTC nào." + "Đăng xuất" | N/A |
| Thu hồi | Owner hay người quản lý CTV thu hồi | Audit `event_member.revoked`; không còn `left` | N/A |
| Chuỗi bị cấm quay lại | Thêm `invited_via` vào `apps/api/src` | Test kiểm CI đỏ, kèm `file:line` | N/A |

</frozen-after-approval>

## Code Map

`A/` = `apps/api/src`, `W/` = `apps/web`, `C/` = `packages/contracts/src`, `T/` = `apps/api/test`.

**Xóa cả file (api):**
- `A/flows/{event-invitation,checker-invite}.{controller,flow}.ts`;
- `A/flows/organization-members.{controller,flow}.ts`;
- `A/modules/event-access/{checker-invite.controller,checker-invite.service,event-invitations,invitation-email,invitation-jobs,invite-rule,invite-token}.ts`;
- `A/modules/integration/sheet-owner-only-jobs.ts`.

**Sửa (api):**
- `A/flows/registration.{controller,flow}.ts`: `registerInvited`. Kéo theo `explainEmailInUse` (`A/modules/identity/accounts.ts`) và `EmailInUseDetails` không còn dùng.
- `A/flows/event-members.controller.ts`: route `invitations*`, inject `EventInvitationQueues`.
- `A/flows/event-members.flow.ts`:
  - bỏ `inviteEventMember`, `revokeEventInvitation`, `resendEventInvitation`, `leaveEvent`, `notAMemberOfEvent`;
  - `listEventMembers` bỏ `invitations`;
  - `revokeEventMember` bỏ tham số `reason` và lệnh thu hồi lời mời đang chờ;
  - `toEventMember` bỏ `invitedVia`, `left`.
- `A/flows/memberships.controller.ts`: route `leave`.
- `A/flows/checkers.flow.ts`: `left`, `revokePendingEventInvitationsOfUser`, tham số `owner` của `setScannerStatus`.
- `A/flows/ownership-transfer.flow.ts`: `revokePendingEventInvitationsOf`, kèm doc bước 7.
- `A/flows/{index,flows.module}.ts`: export, controller, provider.
- `A/modules/event-access/event-members.ts`:
  - phần `checkerInvites`, `joinAsScanner`, `joinByInvitation`, `selfLeftRestoreForbidden` và nhánh "tự rời" trong `setScannerStatus`;
  - `EventMemberRow.invitedVia`, `memberColumns.invitedVia`;
  - `EventMemberRevocationReason`, `REVOCATION_AUDIT.left`;
  - `assignMember` bỏ ghi `invitedVia: 'assigned'`.
- `A/modules/event-access/{index,event-access.module,schema}.ts`. Trong `schema.ts`: bảng `checkerInvites`, `eventInvitations`; cột `invitedVia`, `invitedBy`; CHECK `event_members_invited_via_check`.
- `A/modules/event/checkin-gate.ts`: `lockCheckinEventByIdForShare` chỉ còn flow đã gỡ dùng, nên xóa. `lockEventForCheckerInvite` còn được dùng, đổi tên thành `lockEventForMemberChange` vì tên cũ chứa chuỗi bị cấm.
- `A/modules/integration/{integration-jobs.module,index,sheet-revocation}.ts`: `SheetOwnerOnlyWorker`, `revokeNonOwnerSheetGrants`.
- `A/worker.module.ts`: `EventAccessJobsModule.forRoot`.
- `A/platform/jobs/retired-queues.ts` (test `T/platform/retired-queues.test.ts:17`).
- `A/platform/http/app-error.ts`: mã lỗi đã gỡ.
- `A/platform/db/grants.ts`: `UPDATE_PROTECTED_COLUMNS` của hai bảng và hai cột.
- `A/platform/audit/audit.ts`: giữ union, ghi chú tên lịch sử.

**Contracts:**
- `C/organizer/event-members.ts`: mọi `EVENT_INVITATION_*`, path lời mời, `leaveEventApiPath`, `InviteEventMemberRequest`, `EventInvitation`, `EventMemberInvitedVia`, `EventMember.invitedVia|left`, `EventMemberList.invitations`, `EventInvitation*Preview|Accepted|EmailMismatchDetails`.
- `C/checkin.ts`: `CHECKER_INVITE_*`, `checkerInvite*`, `CheckerInvite*`, `CheckerListItem.left`.
- `C/identity.ts`: `INVITED_NAME_MAX`, `InvitedName`, `InvitedEmail`, `InviteToken`, `RegisterInvited*`, `EmailInUseDetails`.
- `C/organizer/members.ts`: `organizationEventMembersApiPath`, `EventMembersOfEvent`, `OrganizationEventMembers`.
- `C/jobs.ts`: `EVENT_ACCESS_SEND_INVITATION*`, `INTEGRATION_REVOKE_NON_OWNER_SHEET_GRANTS`, `SendEventInvitationPayload`.
- `C/errors.ts`: xóa `EVENT_INVITATION_OWNER`, `_LIMIT_REACHED`, `_INVALID`, `_EMAIL_MISMATCH`, `CHECKER_INVITE_INVALID`. Giữ `INVITATION_EMAIL_ALREADY_SENT`, `EVENT_ACCESS_REVOKED` (sửa doc), `EVENT_MEMBER_REVOKED`.
- Giữ cho chuyển quyền: `INVITATION_EMAIL_GRACE_SECONDS`, `InvitationEmailState`, `invitationEmailStateOf` (nên dời sang file của chuyển quyền), `maskEmail`.

**DB:**
- Migration mới nhất là `0062`. Mẫu cho "nhịp hai": header điều kiện triển khai ở `apps/api/drizzle/0059_*`; 0060 dòng 1–6 hẹn xóa dòng không phải `member_account`, dòng 16 đặt default `owner_account`, dòng 51–61 `users_kind_guard`, và trigger `events_cancelled_at_fill`.
- Vị từ người mua: `isBuyerRow` (`A/modules/identity/accounts.ts:38-55`). Chạy sau lệnh xóa `event_members`, hoặc giữ mệnh đề `event_members`.
- Test migration theo mẫu `T/identity/member-accounts-migration.test.ts`: dùng pool `tickee_migrator`, dựng trạng thái trước trong một transaction rồi ROLLBACK.

**Chuyển quyền:** `A/flows/ownership-transfer.flow.ts:215-280` không chặn người nhận đã là Owner; `members` chỉ unique theo `(organization_id, user_id)` (`A/modules/organizer/schema.ts:155`). Cần test ở `T/organizer/ownership-transfer.test.ts`.

**Web, xóa:**
- `W/app/(public)/{loi-moi-su-kien,loi-moi-ctv}/*`;
- `W/components/tickee/{invited-register-form,leave-event-dialog}.tsx`;
- `W/lib/organizer/{event-invitation-token,left-events}.ts`, `W/lib/checkin/invite-token.ts`;
- `W/test/leave-event.test.ts`.

**Web, sửa:**
- `W/lib/auth/{api,use-sign-out}.ts`.
- `W/lib/organizer/{api,event-members-api,event-members-view}.ts`: `leaveEvent`, preview/accept, `EVENT_MEMBER_LEFT_BADGE`, `INVITED_VIA_LABEL`, dòng meta "… · Nhận lúc".
- `W/lib/checkin/{api,checker-view}.ts`: preview/accept, `RESTORE_DISABLED_LEFT`, `CHECKER_LEFT_BADGE`.
- `W/components/tickee/account-menu.tsx`: mục "Rời Sự kiện".
- `W/components/tickee/dashboard-shell.tsx`: `wasEventLeft`, `useDepartingAfterLeave`.
- `W/app/(dashboard)/btc/no-organization.tsx:69-86`: biến thể Owner cũ, bỏ câu link mời ở :77.
- Chú thích nhắc lời mời ở `member-row.tsx`, `members-tab.tsx`, `checkin-tab.tsx`, `public-event-link.tsx`, `event-status.ts`, `(checkin)/events/[eventId]/page.tsx`, `login-form.tsx`, `btc/page.tsx`.
- Owner cũ sau chuyển quyền: `dashboard-shell.tsx` `leave()` (:499–517) đi về `/btc`. Phân biệt "từng là Owner" bằng dữ liệu có sẵn, ví dụ Dialog vừa hiện; nếu không phân biệt được thì mọi `owner_account` không còn BTC đều thấy câu mới. Ghi ở Implementation Notes.

**Test api, xóa:**
- `T/checkin/{checker-invite,checker-accept}.test.ts`;
- `T/event-access/{event-invitations,invitation-job,invitation-resend,leave-event}.test.ts`;
- `T/identity/register-invited.test.ts`, `T/integration/sheet-owner-only.test.ts`, `T/organizer/organization-event-members.test.ts`;
- `T/support/event-invitations.ts`.

**Test api, viết lại:**
- `T/checkin/{checkers,checkin-access,checkin-live,lookup,scan}.test.ts`;
- `T/event-access/{event-member-management,event-member-assignment,event-members,guard,event-access-expiry}.test.ts`;
- `T/event/event-cancel.test.ts`, `T/admin/moderation.test.ts:1027`, `T/integration/sheet-flush-worker.test.ts`;
- `T/organizer/{ownership-transfer,members}.test.ts`;
- helper `T/support/event-members.ts` (INSERT có `invited_via`), các tham số `invitedVia:` ở `T/telemetry/log-context.test.ts:70`, `T/reporting/organization-live.test.ts:58`, `T/platform/realtime-lifetime.test.ts:202`, `T/identity/{accounts,member-accounts-migration}.test.ts`.
- `T/organizer/isolation.test.ts`:
  - `EVENT_MEMBER_ROUTES` (55–65);
  - danh sách 10.5-c (125–157) đổi thành assert "đã gỡ";
  - `checker-invite` (244, 319);
  - kiểm kê route lời mời (357–364);
  - ca `/v1/me` chỉ còn `memberships` (379–399);
  - `toHaveLength(50)` → 45;
  - danh sách chỉ Owner (651, 802).
  - Ca `EVENT_ACCESS_REVOKED` của dòng bị thu hồi dựng bằng gán + thu hồi.

**Test contracts:** `packages/contracts/test/{checkin,identity,organizer}.test.ts`.

**e2e:**
- Xóa `W/e2e/{event-invitation,checker-invite-accept,leave-event}.spec.ts` và `W/e2e-fullstack/{event-invitation,checker-invite,invitation-resend-outage}.spec.ts`.
- Viết lại `W/e2e/{event-members,checkin-invite,event-member-dashboard,no-organization}.spec.ts`.
- Mock: `W/e2e/organizer-mock.ts:8-9,37,47,224`, `W/e2e/checkin-mock.ts:7,46-69`.
- Test đơn vị web: `W/test/{hash-token,password-form-method,checker-view,event-members-view}.test.ts`.
- Mẫu fullstack: `W/e2e-fullstack/{ownership-transfer,login}.spec.ts`, `sign-in.ts`, `mailpit.ts`.

**Kiểm CI:** mẫu `T/no-org-admin-role.test.ts`, chạy trong `pnpm turbo test` (CI `.github/workflows/ci.yml:91`).

**Runbook:** `README.md`:
- 339–358 (dòng 356 nói hạn mức `event_invitations`);
- 460–473 (CLI `account:reset-password` theo SĐT, không xét `kind`);
- 820–823 (`WEB_ORIGIN`, `SMTP` nhắc `/loi-moi-su-kien`).
- Action item `epic-10-retro-a4-dieu-kien-deploy` (`sprint-status.yaml:840-849`): ghi `note` là đã làm ở 11.5.

## Tasks & Acceptance

**Execution:**
- [x] `C/*` + test contracts -- Gỡ schema, path, mã lỗi, job ở Code Map. Dời phần chuyển quyền còn dùng ra khỏi `event-members.ts` nếu file chỉ còn nó.
- [x] `A/**` (Code Map) -- Gỡ controller, flow, module, queue, worker, mã lỗi. `revokeMemberOfEvent` luôn audit `event_member.revoked`. Đổi tên `lockEventForCheckerInvite`. Queue đã gỡ vào `retired-queues.ts`.
- [x] `apps/api/drizzle/0063_invitation_model_v2.sql` + journal/snapshot + `A/modules/event-access/schema.ts`, `A/platform/db/grants.ts` -- Migration phiên bản 2 theo Boundaries, header ghi điều kiện triển khai. Test migration mới theo mẫu `member-accounts-migration.test.ts`, phủ ba dòng Migration/Người mua/Owner thật của Matrix.
- [x] `T/**` -- Xóa và viết lại theo Code Map. Kiểm từng file bị xóa: hành vi nào còn tồn tại ở đường mới thì có test thay. `isolation.test.ts` khớp bộ route mới. Ca chuyển quyền tới người đã là Owner BTC khác (`T/organizer/ownership-transfer.test.ts`).
- [x] `T/no-invitation-model.test.ts` (mới) -- Kiểm CI theo Boundaries. Báo `file:line`, có allowlist có lý do.
- [x] `W/**` (Code Map) -- Gỡ trang, component, lib, mục "Rời Sự kiện", nhãn `left`/`invitedVia`, chú thích nhắc lời mời. `no-organization.tsx` có biến thể "Bạn không còn là Owner của BTC nào." + "Đăng xuất".
- [x] `W/e2e/**`, `W/test/**` -- Xóa và viết lại theo Code Map. e2e: Owner cũ chuyển BTC duy nhất thấy `empty-state` mới; switcher có hai BTC khi người nhận đã là Owner BTC khác.
- [x] `W/e2e-fullstack/member-account.spec.ts` (mới) -- Owner tạo Tài khoản Thành viên, gán bộ Soát vé vào Sự kiện; người đó đăng nhập bằng tên đăng nhập, thấy Sự kiện, mở Màn quét và quét một vé hợp lệ. Thay cho ba spec fullstack bị xóa.
- [x] `README.md` -- Runbook theo Boundaries.
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- `note` của `epic-10-retro-a4-dieu-kien-deploy`: điều kiện triển khai Epic 11 viết ở `README.md` (Story 11.5).

**Acceptance Criteria:**
- Given cây mã sau story, when chạy `T/no-invitation-model.test.ts`, then xanh; thêm `invited_via` vào một file `A/` thì đỏ kèm `file:line`.
- Given DB sau `0063`, when đọc `information_schema`, then không còn `event_invitations`, `checker_invites`, `event_members.invited_via|invited_by`, trigger `events_cancelled_at_fill`.
- Given `pnpm typecheck`, test contracts, api, web, e2e mock và e2e fullstack, when chạy, then xanh.

## Implementation Notes

- **Thứ tự trong `0063`:** sửa người mua TRƯỚC khi xóa `event_members` của người không phải `member_account` (cách thứ nhất của Design Notes), nên mệnh đề `event_members` của `isBuyerRow` đọc đúng dữ liệu cũ: người chỉ có dòng lời mời/link vẫn là `owner_account`. `users_kind_guard` tạm tắt quanh bước sửa rồi bật lại.
- **Phân biệt Owner cũ:** theo `Me.kind === owner_account`. Mọi đường đăng ký tự phục vụ đều tạo BTC, nên `owner_account` không còn BTC nào là Owner cũ; `buyer_record` giữ câu hiện có (không còn phần link mời), `member_account` giữ "Bạn chưa được giao Sự kiện nào". Tài khoản Tickee cũ được mời (mặc định `owner_account`, chưa từng là Owner) cũng thấy câu Owner cũ: fallback Boundaries cho phép.
- **Gỡ thêm `attachEmail`** (identity) vì chỉ `register-invited` dùng; `dependency-rules.test.ts` bỏ tên này khỏi danh sách hàm ghi bị canh.
- **`checkerRowView(checker, event)`** và `restoreDisabledReason(event)` (web) bỏ tham số người xem: chỉ dùng cho nhãn/lý do của dòng tự rời.
- **Test thay cho test đã xóa:** ràng buộc DB của `event_members` (cột, grant UPDATE, CHECK) dời từ `checker-accept.test.ts` sang `event-members.test.ts`; khôi phục sau thu hồi của Owner và `409 EVENT_ACCESS_WINDOW_CLOSED` ở `checkers.test.ts`; queue job một lần của Sheets kiểm đã gỡ ở `sheet-flush-worker.test.ts`; giới hạn đăng ký theo IP vẫn ở `register.test.ts`; switcher hai BTC ở `e2e/dashboard-shell.spec.ts`. Ba spec fullstack lời mời thay bằng `e2e-fullstack/member-account.spec.ts`.
- **Test đặt `status = 'cancelled'` bằng SQL** nay đặt thêm `cancelled_at = now()` (21 file test; 3 file đặt trạng thái theo tham số dùng `CASE WHEN … = 'cancelled'`): trigger `events_cancelled_at_fill` đã bỏ nên CHECK `events_cancelled_at_check` đứng như ở bản api mới.

- **`0063` thu hồi kết nối Google Sheets do người không phải Owner cấp** (AD-23), thay job một lần `integration.revoke-non-owner-sheet-grants` đã gỡ (Epic 11 lên một lần nên job đó chưa từng chạy). Cùng luật: chỉ ở BTC có Owner. SQL không xóa trắng được refresh token (CHECK `^v[1-9]`), không gửi email mất quyền; ghi ở header migration và README.
- **e2e tải Sự kiện của Màn quét** (200, 401, 403, tải lại, 5xx) dời từ `checker-invite-accept.spec.ts` sang `e2e/checkin-event-load.spec.ts`.
- **Hàng CTV luôn "Gán lúc"**: sau `0063` chỉ còn dòng của Tài khoản Thành viên.
- **`e2e-fullstack/sign-in.ts`:** nhãn ô đăng nhập đổi thành "SĐT, email hoặc tên đăng nhập" (Story 11.1 đổi nhãn mà helper còn nhãn cũ); `member-account.spec.ts` dùng helper này để đăng nhập bằng tên đăng nhập.

## Spec Change Log

- **Allowlist của kiểm CI rộng hơn Design Notes:** ngoài tên audit lịch sử trong `audit.ts`, cho thêm `ownership_transfers.invited_by` (cột của luồng chuyển quyền Owner, Story 10.5, phải giữ theo Never): `uuid('invited_by')` ở `organizer/schema.ts` và dòng `public.ownership_transfers` ở `platform/db/grants.ts`. Allowlist theo từng file, kèm lý do.

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Route |
|---|-----|-----------|---------|------------|-------|
| 1 | edge, blind | Tài khoản Tickee cũ đăng ký qua lời mời (`owner_account`, chưa từng là Owner) thấy "Bạn không còn là Owner của BTC nào." và không có lối đi tiếp | low | Đúng ở `no-organization.tsx:31`; chỉ có trên staging (chưa golive, M11: dữ liệu bỏ được). Sửa cần thêm dữ liệu ở api để phân biệt | reject |
| 2 | edge | Biến thể không phải Tài khoản Thành viên không có `description` | false | Đúng ý đã chốt: một câu + một nút "Đăng xuất"; câu cũ chỉ bỏ phần link mời | reject |
| 3 | edge, blind | Gỡ job một lần `integration.revoke-non-owner-sheet-grants`: Epic 11 triển khai một lần từ nhánh, job chưa từng chạy ở môi trường nào, kết nối Google Sheets do người không phải Owner cấp vẫn `active` | medium | `retired-queues.ts` xóa queue; không còn mã hay SQL nào thu hồi (AD-23 chỉ Owner kết nối) | patch |
| 4 | edge | Dòng `member_account` không do gán vẫn hiện "Gán lúc" | false | `member_account` có từ 11.2, sau khi 11.1 bỏ quyền của lời mời; chỉ `assignMember` chèn dòng cho họ | reject |
| 5 | edge | Import `type MembershipList` không còn dùng ở `dashboard-shell.tsx:9` | low | grep chỉ thấy dòng import | patch |
| 6 | edge | Link lời mời cũ ra 404 trơn | false | Matrix "Trang cũ" yêu cầu đúng 404 | reject |
| 7 | edge | Người quản lý CTV không phải Owner khôi phục được dòng tự rời cũ | low | Chỉ dòng cũ trên staging (M11); sửa cần thêm nhánh | reject |
| 8 | edge, blind | Chú thích trỏ tới file đã xóa (`oauth-secrets.ts:5` → `checkin/invite-token.ts`, `checkin-scan.spec.ts:40` → `checker-invite-accept.spec.ts`); `audit.ts` mất chú thích "TÊN LỊCH SỬ" ở `event_member.joined`, `event_invitation.email_resent` | low | Đọc tại chỗ | patch |
| 9 | gap, blind | Test migration không cô lập mệnh đề `members`, `sessions`, `phone`, `name`, `platform_admin` của bước sửa người mua (Owner thật) | medium | Pre-verified: `signUp` đã có `accounts` + `consented_at` nên bỏ mệnh đề `members`/`sessions` vẫn xanh | patch |
| 10 | blind | Xóa `checker-invite-accept.spec.ts` làm mất e2e tải Màn quét lần đầu (200, 401 + `returnTo`, 403 các mã, tải lại 403, 5xx + "Thử lại") | medium | grep "Chưa tải được Màn quét" trong `e2e/` không thấy; vi phạm "không xóa e2e mà không có test thay" | patch |
| 11 | blind | Chưa có e2e Owner cũ chuyển BTC duy nhất: Dialog → "Đồng ý" → `empty-state` mới | low | `ownership-transfer.spec.ts:435-460` dừng ở `/btc`; `no-organization.spec.ts` chỉ mock trạng thái cuối | patch |
| 12 | blind | Switcher hai BTC sau khi nhận chuyển quyền không có e2e riêng | false | Switcher hiện đúng danh sách `memberships`: test hai BTC sẵn có ở `dashboard-shell.spec.ts`; api `ownership-transfer.test.ts:710` kiểm danh sách có cả A và B | reject |
| 13 | blind | Kiểm CI không bắt tên camelCase (`invitedVia`, `checkerInvite`, `eventInvitation`, `registerInvited`, `leaveEvent`) và tên queue `event-access.send-invitation` | low | `no-invitation-model.test.ts` chỉ có chuỗi snake_case và route; thêm chuỗi là sửa trực tiếp | patch |
| 14 | blind | Tên audit lịch sử `event_member.invited|joined|left` không bị cấm ngoài `audit.ts` | low | Không có trong danh sách chuỗi cấm; thêm chuỗi + allowlist `audit.ts` | patch |
| 15 | blind | README chỉ nói dừng api cũ, header `0063` nói api **và worker**; không nói `0063` không quay lui được | low | `README.md:675` | patch |
| 16 | blind | Nhánh "Nhận lúc" cho tài khoản Tickee cũ còn ở `checker-view.ts:75,113`, chú thích `checker-list.tsx:46`, e2e `checkin-invite.spec.ts:502` | low | Sau `0063` chỉ còn dòng `member_account`; Code Map yêu cầu bỏ dòng meta "Nhận lúc" | patch |
| 17 | blind | `0063_snapshot.json` không có trong diff review | false | Lệnh tạo diff loại snapshot có chủ ý; snapshot do `drizzle-kit` sinh | reject |
| 18 | blind | Spec còn `in-progress`, Triage Log trống | false | Lúc review spec đã `in-review`; log viết ở bước này | reject |

## Design Notes

- **Một migration cho cả phiên bản 2.** Gộp xóa dữ liệu, bỏ cấu trúc, sửa người mua và bỏ trigger tương thích. Tất cả có chung một điều kiện "bản api cũ đã thoát hết", và M11 đã chốt.
- **Sửa người mua trước khi xóa `event_members` có ảnh hưởng.** `isBuyerRow` đòi người đó không có dòng `event_members`. Nếu xóa trước, người từng nhận lời mời mà không còn tài khoản nào sẽ bị coi là người mua. Hai cách đều chấp nhận được: sửa người mua trước, hoặc giữ mệnh đề `event_members` trên ảnh dữ liệu trước khi xóa. Chọn một cách và ghi ở Implementation Notes.
- **Allowlist của kiểm CI** chỉ cho tên audit lịch sử và chú thích lịch sử trong `audit.ts`. Mọi chỗ khác phải sạch.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api test` -- expected: xanh, gồm `isolation.test.ts`, test migration và `no-invitation-model.test.ts` mới.
- `pnpm --filter @tickee/api lint:deps` và `pnpm --filter @tickee/web lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test`, rồi build web (`NEXT_PUBLIC_API_BASE_URL=http://localhost:3001 pnpm exec next build` trong `apps/web`) và `pnpm --filter @tickee/web test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`.
- `pnpm test:e2e:fullstack` -- expected: xanh, gồm `member-account.spec.ts` mới.
