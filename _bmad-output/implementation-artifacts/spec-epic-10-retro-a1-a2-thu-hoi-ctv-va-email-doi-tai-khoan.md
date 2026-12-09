---
title: 'Retro Epic 10 A1, A2: thu hồi CTV cùng đường với thu hồi thành viên; email đổi tài khoản nhận tiền kiểm lại Owner'
type: 'bugfix'
created: '2026-12-08'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '59a2e6870bb0e8c22c9081c4adf1b87802e62251'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Hai lỗi ở ranh giới story do retrospective Epic 10 tìm ra (`epic-10-retro-2026-12-08.md`, R1, R10, R2). (A1) "Thu hồi" CTV ở tab Check-in không thu hồi lời mời email đang chờ của người đó như tab Thành viên, nên sau khi được "Khôi phục" họ mở link cũ và nhận quyền rộng hơn; cùng route cho người có `checkers.manage` (không phải Owner) khôi phục người đã tự "Rời Sự kiện", trái câu trong hộp thoại rời: "trừ khi Owner khôi phục". (A2) Job con gửi email "đổi tài khoản nhận tiền" không kiểm người nhận còn là Owner lúc gửi; job đang retry khi chuyển quyền thì Owner cũ nhận tên ngân hàng và 4 số cuối.

**Approach:** Route thu hồi CTV thu hồi luôn lời mời đang chờ của email người đó trong cùng transaction. Dòng do chính người đó tự rời chỉ Owner khôi phục được; danh sách CTV trả cờ `left` và tab Check-in hiện "Đã rời". Hai job con email đổi tài khoản nhận tiền tính lại người nhận lúc gửi, không còn là Owner thì `skipped`.

## Boundaries & Constraints

**Always:**
- Thu hồi lời mời ghi audit `event_invitation.revoked` với actor là người bấm thu hồi, như `revokePendingEventInvitationsOf` đang làm.
- Thu hồi CTV đã ở `revoked` (lần bấm lặp) không ghi gì thêm, vẫn `204`.
- Owner khôi phục được dòng tự rời ở cả tab Check-in và tab Thành viên (Mason chốt 08/12/2026 ở 10.5-b: "Khôi phục giữ nguyên").
- `event-access` chỉ import `event` và `identity`; `organizer` không import `event-access`.
- Cờ `left` cùng nghĩa với `EventMember.left`: dòng `revoked` có `revoked_by` là chính người đó.

**Never:**
- Không đổi luật khôi phục dòng do người khác thu hồi (người có `checkers.manage` vẫn khôi phục được, kể cả dòng do Owner thu hồi): thiết kế của Story 10.3.
- Không gửi bù email đổi tài khoản nhận tiền cho Owner mới khi job của Owner cũ bị bỏ qua: Owner mới xem được tài khoản hiện tại ở Cài đặt; gửi bù cần fan-out lại và chống gửi trùng.
- Không đụng các mục khác của retro (A3–A8, R8, R9, R11) và không tách `event-members.ts` (A6).
- Không thêm mã lỗi mới.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Thu hồi CTV có lời mời chờ | CTV `active` có email, có lời mời email đang chờ ở Sự kiện; `POST …/checkers/:id/revoke` | `204`; dòng `revoked`; lời mời đó `revoked_at` khác null, audit `event_invitation.revoked`; mở link lời mời → như link không dùng được | N/A |
| Thu hồi rồi khôi phục | Như trên, rồi `POST …/checkers/:id/restore`, rồi nhận lời mời cũ | Nhận lời mời thất bại (`EVENT_INVITATION_INVALID`); tập quyền vẫn chỉ Soát vé | N/A |
| CTV không có email | CTV chỉ có số điện thoại | `204`; không lời mời nào đổi | N/A |
| Lời mời ở Sự kiện khác | CTV có lời mời chờ ở Sự kiện khác của cùng BTC | Lời mời đó giữ nguyên | N/A |
| Người có `checkers.manage` khôi phục dòng tự rời | Dòng `revoked`, `revoked_by` = chính người đó; người gọi không phải Owner | `403 FORBIDDEN_ROLE`, câu "Người này đã tự rời Sự kiện. Chỉ Owner khôi phục được."; dòng không đổi | N/A |
| Owner khôi phục dòng tự rời ở tab Check-in | Như trên, người gọi là Owner | `204`; dòng `active` | N/A |
| Danh sách CTV | `GET …/checkers` | Mỗi dòng có `left: boolean` | N/A |
| Tab Check-in, dòng tự rời | Người xem không phải Owner | Nhãn "Đã rời"; nút "Khôi phục" tắt kèm lý do "Người này đã tự rời. Chỉ Owner khôi phục được." | N/A |
| Tab Check-in, dòng tự rời, Owner | Người xem là Owner | Nhãn "Đã rời"; "Khôi phục" bấm được (vẫn tắt khi Sự kiện đã hủy hoặc kết thúc) | N/A |
| Email đổi tài khoản, người nhận hết là Owner | Job con chạy sau khi quyền Owner đã chuyển | `skipped`; không email nào gửi tới Owner cũ | N/A |
| Email đổi tài khoản, người nhận còn là Owner | Job con chạy bình thường | `sent` như hiện tại | Lỗi SMTP vẫn ném để retry |

</frozen-after-approval>

## Code Map

- `apps/api/src/modules/event-access/event-members.ts:292` (`setScannerStatus`) -- chỗ sửa A1. Đã khóa Sự kiện `FOR UPDATE`. `UPDATE … RETURNING` cần trả thêm `userId`; nhánh RESTORE cần đọc `revokedBy`/`userId` của dòng để chặn người không phải Owner (`ctx.isOwner`, `apps/api/src/platform/access/org-scope.ts:16`).
- `apps/api/src/modules/event-access/event-invitations.ts:158` (`revokePendingEventInvitationsOf(tx, ctx, eventId, email)`) -- dùng lại nguyên; cùng module.
- `apps/api/src/flows/event-members.flow.ts:160-170` (`revokePendingInvitationsOfUser`) -- mẫu lấy email: `userContacts(tx, [userId])`, lowercase, không có email thì thôi. `event-access` được import `identity`.
- `apps/api/src/flows/event-members.flow.ts:70` -- cách tính `left`.
- `apps/api/src/modules/event-access/event-members.ts:238-257` (`ScannerRow`, `scannersOf`) và `apps/api/src/flows/checkers.flow.ts:20` (`listCheckers`) -- thêm `left`.
- `packages/contracts/src/checkin.ts:99` (`CheckerListItem`) -- thêm `left: z.boolean()`.
- `apps/api/src/platform/access/permission.guard.ts` -- factory lỗi `FORBIDDEN_ROLE` hiện có; dùng `AppError(ErrorCode.FORBIDDEN_ROLE, …)`.
- `apps/web/lib/checkin/checker-view.ts:98` (`checkerRowView`, `restoreDisabledReason`) và `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/checker-list.tsx` -- nhãn và lý do tắt nút; cần biết người xem có phải Owner (`checkin-tab.tsx:294` đã có `viewer === 'owner'`). Nhãn dùng lại `EVENT_MEMBER_LEFT_BADGE` (`apps/web/lib/organizer/event-members-view.ts:106`) hoặc cùng chữ "Đã rời", tone `neutral`.
- `apps/web/e2e/checkin-mock.ts` (hoặc mock chứa `CheckerList`) -- thêm `left` vào dữ liệu mock.
- `apps/api/src/modules/organizer/event-payout-jobs.ts:117` (`sendEventPayoutChangedEmail`) và `payout-default-jobs.ts:139` (`sendDefaultPayoutChangedEmail`) -- chỗ sửa A2; `payoutAlertRecipients(db, organizationId)` (`payout-alert-shared.ts:41`) đã import sẵn.
- `apps/api/src/modules/integration/sheet-revoked-email-jobs.ts:118` -- mẫu "tính lại người nhận lúc gửi".
- Test hiện có: `apps/api/test/checkin/checkers.test.ts` (`:351` thu hồi, `:395` khôi phục), `apps/api/test/event-access/leave-event.test.ts`, `apps/api/test/organizer/event-payout-job.test.ts`, `payout-default-job.test.ts`, `apps/web/test/` (view CTV), `apps/web/e2e/checkin-invite.spec.ts`; helper `apps/api/test/support/event-invitations.ts`, `event-members.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/checkin.ts` -- thêm `left` vào `CheckerListItem`, cập nhật chú thích và test contracts -- web cần phân biệt tự rời.
- [x] `apps/api/src/modules/event-access/event-members.ts` -- `setScannerStatus`: REVOKE thu hồi lời mời đang chờ của email người đó ở Sự kiện (chỉ khi dòng vừa đổi sang `revoked`); RESTORE của người không phải Owner trên dòng tự rời → `403 FORBIDDEN_ROLE`; `scannersOf` trả `revokedBy` để tính `left`; cập nhật chú thích hàm -- A1.
- [x] `apps/api/src/flows/checkers.flow.ts`, `apps/api/src/modules/event-access/checkers.controller.ts` -- `listCheckers` trả `left`; chú thích controller nêu hai hành vi mới -- A1.
- [x] `apps/api/test/checkin/checkers.test.ts` (và `test/event-access/leave-event.test.ts` nếu hợp) -- test theo từng dòng A1 của bảng I/O, viết đỏ trước -- A1.
- [x] `apps/api/src/modules/organizer/{event-payout-jobs,payout-default-jobs}.ts` -- job con: người nhận không nằm trong `payoutAlertRecipients` lúc gửi → `skipped`; cập nhật chú thích -- A2.
- [x] `apps/api/test/organizer/{event-payout-job,payout-default-job}.test.ts` -- ca "người nhận không còn là Owner → skipped, không gửi" và ca còn là Owner vẫn `sent` -- A2.
- [x] `apps/web/lib/checkin/checker-view.ts`, `…/su-kien/[eventId]/checker-list.tsx` (và nơi truyền viewer) -- nhãn "Đã rời", lý do tắt "Khôi phục" cho người không phải Owner; xử lý `403 FORBIDDEN_ROLE` khi khôi phục (toast câu của api, tải lại danh sách) -- A1.
- [x] `apps/web/test/*` (view CTV), `apps/web/e2e/checkin-invite.spec.ts` hoặc spec danh sách CTV, mock -- ca nhãn "Đã rời" và nút tắt cho thành viên, bật cho Owner -- A1.

**Acceptance Criteria:**
- Given CTV bị thu hồi ở tab Check-in khi đang có lời mời email chờ, when người đó được khôi phục rồi mở link lời mời cũ, then họ không nhận được quyền nào ngoài Soát vé.
- Given một CTV đã tự rời, when thành viên có `checkers.manage` mở tab Check-in, then thấy "Đã rời" và không khôi phục được; Owner thì khôi phục được.
- Given quyền Owner vừa chuyển, when job email đổi tài khoản nhận tiền của Owner cũ chạy lại, then không email nào tới Owner cũ.
- Given bộ cách ly và `pnpm lint:deps`, when chạy, then vẫn xanh.

## Implementation Notes

- `event-members.ts` không import thẳng `revokePendingEventInvitationsOf`: `event-invitations.ts` đã import `event-members.ts`, import ngược tạo vòng (`pnpm lint:deps`, luật `no-circular`). `setScannerStatus` nhận hàm thu hồi lời mời qua tham số; `checkers.controller.ts` truyền `revokePendingEventInvitationsOfUser` (mới, ở `event-invitations.ts`: tra email của tài khoản rồi gọi `revokePendingEventInvitationsOf`).
- `checkerRowView` nhận thêm tham số thứ ba `viewerIsOwner`; `CheckerList` nhận prop `owner` từ `checkin-tab.tsx`. Lý do tắt "Khôi phục" xét Sự kiện đã hủy, đã kết thúc trước, rồi mới tới dòng tự rời (cùng thứ tự kiểm của api).
- `403 FORBIDDEN_ROLE` khi "Khôi phục" ở web (`isRestoreForbidden`): đóng hộp, toast câu của api, tải lại danh sách. Mã này của guard (người xem vừa mất `checkers.manage`) cũng đi đường đó.
- Test cũ phải đổi vì A2: ca SMTP của `payout-default-job.test.ts` từng gửi job con cho một Thành viên Sự kiện và chờ `sent`; ca "Owner không email" từng gửi cho Owner cũ sau khi đổi dòng Owner. BTC chỉ có một Owner (`members_one_owner_per_organization_key`) nên hai ca này viết lại quanh Owner hiện tại.
- Sau review lượt 1 (08/12/2026): sáu bản vá theo Review Triage Log (#1, #3, #6, #8, #13, #15). `flows/event-members.flow.ts` nay gọi `revokePendingEventInvitationsOfUser` của `event-access`, bản riêng đã xóa.
- Kiểm chứng sau vá (08/12/2026): `pnpm typecheck`, `pnpm lint:deps` sạch; contracts 508, api 2640/2640, web 745; `pnpm test:e2e` 1.898/1.898; `pnpm test:e2e:fullstack` 9 qua, 3 bỏ qua có chủ ý; `pnpm dev:check` ổn. Không có bài fullstack riêng cho luồng A1 (phủ bằng test api trên Postgres thật và e2e giả API).
- Test đỏ rồi xanh trong lượt của subagent triển khai: `publish.spec.ts:267` (`ios-webkit`), `public-event-revalidate.spec.ts:15` (`android-chromium`); đã ghi "Gặp lại" trong `deferred-work.md` (E2-8).

## Spec Change Log

## Review Triage Log

Lượt 1 (08/12/2026). BH = blind-hunter, EC = edge-case-hunter, VG = verification-gap.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|
| 1 | BH: A2 kiểm Owner rồi mới đọc liên hệ và gửi, còn khe giữa kiểm và gửi | low | Đúng: ba bước rời nhau trong `sendEventPayoutChangedEmail` và `sendDefaultPayoutChangedEmail`; khe cỡ mili giây. Sửa là dời một dòng. | Patch: kiểm Owner ngay trước `email.send`. |
| 2 | BH: `skipped` gộp lý do, không đếm được lần bỏ qua vì hết là Owner | low | Đúng, một dòng log chung. Sửa cần thêm biến thể giá trị trả về ở hai job và hai worker. | Bác: hiếm gặp, sửa thêm bề mặt. |
| 3 | BH: `flows/event-members.flow.ts` giữ bản riêng `revokePendingInvitationsOfUser` trùng hàm mới | medium | Đúng (`event-members.flow.ts:160-170`); hai đường thu hồi lệch nhau chính là nguồn của lỗi R1. | Patch: export hàm mới, flow gọi nó, xóa bản riêng. |
| 4 | BH: `setScannerStatus` bắt truyền callback cả ở RESTORE; kiểu trả `Promise<unknown>` | low | Đúng. Không gây hại cho người gọi nào; đổi sang tham số tùy chọn là thêm nhánh. | Bác. |
| 5 | BH: `403` ở web chỉ xử lý cho "Khôi phục", chồng với `useEventAccessChanges`; `403` của guard khi "Thu hồi" vẫn hiện trong hộp | low | `dashboard-shell.tsx` chỉ toast khi chữ ký quyền đổi; ca tự rời quyền không đổi nên không có thông báo thứ hai. Ca guard khi "Thu hồi" là hành vi có trước. | Bác. |
| 6 | BH: e2e khẳng định "không có Dialog mất quyền" trước khi memberships tải lại xong | low | Đúng: `toHaveCount(0)` chạy ngay sau toast (`event-member-dashboard.spec.ts`, ca mới). | Patch: chờ memberships tải lại rồi mới khẳng định. |
| 7 | BH: `left: z.boolean()` bắt buộc, không mặc định | false | `EventMember.left` cùng kiểu (`event-members.ts:169` của contracts); api và web của repo deploy cùng một bản. | Bác. |
| 8 | BH, VG: thứ tự api "Sự kiện đã hủy/kết thúc thắng dòng tự rời" với người không phải Owner không có test | medium | VG nộp sẵn bằng chứng: `checkers.test.ts:559-582` dùng dòng do Owner thu hồi; ca tự rời chỉ chạy Sự kiện đang mở. | Patch: thêm ca test. |
| 9 | BH: nhánh `toLowerCase()` và lời mời quá hạn không có test | false | Email tài khoản đã chữ thường theo contract (`packages/contracts/src/identity.ts:23`); `pending` là hàm có sẵn, đã có test ở `event-invitations.test.ts`. | Bác. |
| 10 | BH: không có test chạy đua thu hồi CTV với nhận lời mời, khôi phục với rời | low | Thu hồi khóa Sự kiện `FOR UPDATE`, nhận lời mời khóa `FOR SHARE`, rời khóa `FOR UPDATE`: xếp hàng theo khóa có sẵn (cùng lý do Triage #25 của 10.5-b). | Bác. |
| 11 | BH: hộp xác nhận của Owner không nói người đó tự rời | low | Đúng, `checkerDialogView` không đổi. Hàng đã hiện "Đã rời"; intent không yêu cầu câu riêng. | Bác. |
| 12 | BH: ba cách viết cho một luật, toast không có "Đã tải lại." | low | Hai câu đúng theo bảng I/O đã duyệt. | Bác. |
| 13 | BH: mock `checkerAction` ghi "như server" nhưng không có luật Owner cho dòng `left` | low | Đúng (`checkin-invite.spec.ts:180`); mock không biết người xem. | Patch: sửa chú thích. |
| 14 | BH: spec lệch diff (file trong Code Map không đụng, Triage Log trống, Design Notes nói không dựa giả định một Owner) | false | Cách sửa là sửa spec của lượt build này; Triage Log điền ở bước này. | Bác. |
| 15 | EC: `403` khi khôi phục đóng hộp mà không `mutation.reset()`; hộp "Thu hồi" mở sau đó hiện banner lỗi cũ | medium | Đúng: `onError` gọi `onClose()` thẳng, `reset` chỉ ở `onOpenChange`; `failure` lọc theo `target.action` mới (`checker-list.tsx:160-167`). | Patch: lọc theo `mutation.variables.action`. |
| 16 | EC: dòng CTV bị thu hồi trước bản này còn lời mời đang chờ | false | Chưa môi trường nào ngoài máy dev chạy mã Epic 10 (các nhánh chưa push), nên không có dữ liệu như vậy cần migration. | Bác. |

## Design Notes

- Chặn người không phải Owner khôi phục dòng tự rời là suy từ câu đã duyệt của hộp thoại rời (`spec-10-5-b…:96`: "Bạn sẽ không vào lại được trừ khi Owner khôi phục.") và quyết định "Khôi phục giữ nguyên" cho Owner. Dùng `403 FORBIDDEN_ROLE` vì đây là giới hạn theo vai, và web đã có đường xử lý mã này.
- CTV chỉ có quyền Soát vé không cấp được kết nối Sheets (cần `event.edit`), nên route CTV không cần phần thu hồi Sheets của `flows.revokeEventMember`; chỉ thiếu phần lời mời. Vì vậy sửa trong `event-access`, không chuyển route sang `flows`.
- A2 chọn `skipped` thay vì chuyển hướng email sang Owner hiện tại: mẫu của `sheet-revoked-email-jobs.ts`, và không phụ thuộc giả định BTC chỉ có một Owner.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: sạch
- `pnpm lint:deps` -- expected: không vi phạm
- `pnpm --filter @tickee/contracts test` -- expected: xanh
- `pnpm --filter @tickee/api build && pnpm --filter @tickee/api test` -- expected: xanh
- `pnpm --filter @tickee/web test` -- expected: xanh
- `pnpm test:e2e` -- expected: xanh
- `pnpm test:e2e:fullstack` -- expected: xanh (cần `docker compose up -d postgres mailpit`)
- `pnpm dev:check` -- expected: OK
