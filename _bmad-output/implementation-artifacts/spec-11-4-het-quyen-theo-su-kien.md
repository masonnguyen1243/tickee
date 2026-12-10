---
title: 'Story 11.4: Hết quyền theo Sự kiện'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'dd0d2c31453e53b365ecd1e4a916bb70c259824d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Quyền của Thành viên ở một Sự kiện không bao giờ tự hết. `effectivePermissions` (11.1) đã nhận cửa sổ Sự kiện nhưng bỏ qua (`void event; void now;`). Vì vậy Owner phải tự đi thu hồi từng người sau mỗi giải, và Thành viên có `event.edit` có thể dời giờ kết thúc để tự kéo dài quyền.

**Approach:** Với người không phải Owner, tính `accessEndsAt = min(effective_end_at, cancelled_at)` tại mỗi request (AD-14, AD-26, AD-30).
- `checkin.*` hết ngay từ `accessEndsAt`.
- Mọi quyền cấp Sự kiện khác hết từ `accessEndsAt + MEMBER_GRACE_DAYS` (30 ngày, `packages/contracts/src/member-accounts.ts:37`).
- Mọi nơi đọc quyền chỉ thấy quyền còn hạn: guard, memberships, người nhận thông báo, bộ lọc SSE và các danh sách.
- Web ẩn những gì cần quyền đã hết và hiện mốc còn quyền theo EXPERIENCE.md.

## Boundaries & Constraints

**Always:**
- **Nguồn:** AC Story 11.4 trong `epics.md`, AD-14, AD-17, AD-26, AD-30; EXPERIENCE.md dòng 223–224, 364–367, 372–373, 424–426. Owner không bao giờ hết quyền.
- **Một hàm tính quyền.** Mọi đọc quyền đi qua `effectivePermissions(row, event, account, now)` với cửa sổ thật `{ effectiveEndAt, cancelledAt }`. Không còn bên gọi nào truyền `null` hay `cancelledAt: null`. Hàm trả thêm mốc hết của từng quyền.
- **Hết từng phần.**
  - Context chỉ chứa quyền còn hạn.
  - Nếu route cần một quyền mà người gọi từng có nhưng đã hết, trả mã hết hạn của quyền đó:
    - `checkin.*`: giữ `403 EVENT_ENDED` / `403 CHECKIN_EVENT_CANCELLED` như cũ;
    - quyền khác: `403 EVENT_ACCESS_EXPIRED` kèm `details.permission`.
  - Người không bao giờ có quyền đó vẫn nhận `403 FORBIDDEN_ROLE` như cũ.
- **Mốc dời theo dữ liệu.** Sửa giờ kết thúc dời mốc; "Kết thúc" sớm lấy lúc bấm (`effective_end_at`); hủy lấy `cancelled_at`. Mọi mốc tính lại ở request kế tiếp, không cần job.
- **Khóa giờ sau mốc kết thúc.** Khi đã quá `effective_end_at`, người không phải Owner sửa `startsAt` hay `endsAt` thì nhận `403 FORBIDDEN_ROLE` kèm `details.reason = 'event_ended_time_locked'`. Các trường khác vẫn sửa được trong ân hạn.
- **Không mở lại quyền đã hết.** Gán, khôi phục, hay sửa quyền thêm một quyền đã hết hạn → `409 EVENT_ACCESS_WINDOW_CLOSED` kèm `details.permission` (quyền đầu tiên đã hết trong tập). Áp ở route Owner (gán, PATCH, khôi phục) và route CTV (gán, khôi phục). Thu hồi luôn được.
- **Chỉ thấy Sự kiện còn quyền.**
  - `GET /v1/me/memberships` bỏ Sự kiện không còn quyền nào và trả thêm `accessEndsAt`, `graceEndsAt` (null với Owner).
  - Người nhận thông báo lọc theo quyền còn hạn của `NOTIFICATION_CATALOG.<kind>.permission`.
  - Email chỉ gửi Owner; Tài khoản Thành viên chỉ nhận banner trên dashboard (FR-4).
- **Stream SSE đóng ở `validUntil`.** Mọi stream mở bởi người không phải Owner có `validUntil` = mốc hết sớm nhất của các quyền mà bộ lọc của stream dùng, gồm `overview/live`, `/orgs/:orgId/live` và stream check-in (stream check-in đã làm từ trước). Lần kết nối lại tính lại mốc.
- **Danh sách.** Danh sách thành viên Sự kiện, danh sách CTV, bảng thành viên theo Sự kiện và trang Tài khoản Thành viên dùng cùng cửa sổ. Mỗi dòng có `accessEndsAt` và `expired` (mọi quyền đã hết).
- **Test.** Mọi mốc thời gian trong test được giả lập bằng cách đặt cột Sự kiện so với `now()` của DB (mẫu có sẵn ở `guard.test.ts`, `checkin-live.test.ts`). Bộ mốc cần phủ: trước `accessEndsAt`, giữa ân hạn, sau ân hạn, bị hủy, bị dời giờ kết thúc.

**Never:**
- Không đổi quyền của Owner. Không thêm job hay cột lưu trạng thái "hết quyền": mọi thứ tính tại request.
- Không gỡ route hay trang của lời mời và link CTV, không chạy migration phiên bản 2 (Story 11.5).
- Không đổi thời hạn ân hạn: `MEMBER_GRACE_DAYS` = 30.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Trước mốc | Thành viên bộ manager, `now < accessEndsAt` | Mọi quyền còn; memberships có `accessEndsAt`, `graceEndsAt` | N/A |
| Giữa ân hạn | `accessEndsAt ≤ now < accessEndsAt + 30 ngày` | `orders.view`, `event.edit`… còn; `checkin.*` hết | Quét → `403 EVENT_ENDED` (hay `CHECKIN_EVENT_CANCELLED` nếu hủy) |
| Sau ân hạn | `now ≥ accessEndsAt + 30 ngày` | Sự kiện biến khỏi memberships, danh sách được giao, bộ lọc SSE, người nhận thông báo | Route cần quyền đã hết → `403 EVENT_ACCESS_EXPIRED` `details.permission` |
| Hết từng phần | Chỉ `checkin.*` đã hết | Context chỉ còn quyền khác; tab, mục cần `checkin.*` ẩn | Route quét → mã của `checkin.*` |
| Bị hủy | `cancelled_at` sớm hơn giờ kết thúc | Mốc = `cancelled_at` | Như trên |
| Dời giờ kết thúc | Owner đổi `endsAt` muộn hơn trong ân hạn | Mốc dời theo, quyền đã hết có lại ở request kế tiếp | N/A |
| Kết thúc sớm | Owner bấm "Kết thúc" | Mốc = lúc bấm | N/A |
| Thành viên sửa giờ | Có `event.edit`, đã quá `effective_end_at`, PATCH đổi `startsAt`/`endsAt` | Không ghi | `403 FORBIDDEN_ROLE` `details.reason = 'event_ended_time_locked'` |
| Thành viên sửa trường khác | Như trên, đổi tên hoặc mô tả | Ghi | N/A |
| Gán hoặc mở lại quyền đã hết | Gán, khôi phục, PATCH thêm quyền đã hết hạn (gồm bộ Soát vé sau mốc kết thúc) | Không ghi | `409 EVENT_ACCESS_WINDOW_CLOSED` `details.permission` |
| Stream hết hạn | Thành viên mở stream, mốc hết tới trong lúc mở | Stream đóng ở `validUntil` | N/A |
| Owner | Sự kiện đã kết thúc từ lâu | Mọi quyền còn, không `validUntil` | N/A |

</frozen-after-approval>

## Code Map

`A/` = `apps/api/src`, `W/` = `apps/web`, `C/` = `packages/contracts/src`.

- **`A/modules/event-access/effective-permissions.ts`**
  - `effectivePermissions` hiện bỏ qua `event`, `now` (`void event; void now;`); kiểu `EffectiveEventWindow = { effectiveEndAt, cancelledAt }`; chú thích dòng 19–24, 49–50 ghi "Story 11.4".
  - Bên gọi đang truyền cửa sổ giả, cần đổi:
    - `event-members.ts:131` `memberStatusOf`: `null`;
    - `event-members.ts:158` `activePermissionsInOrganization`: `null`. Hàm này là nhánh cấp BTC của guard, cấp `ctx.eventPermissions`, `eventScope`, banner, `/orgs/:orgId/live`;
    - `event-members.ts:178` `withEffectivePermissions`: `null`. Hàm này đứng sau `eventMemberNamesOf`, `activeMemberUserIdsWithPermission`, `activeMembershipsOfUser`;
    - `flows/member-accounts.flow.ts:105` `listMemberAccounts`: `cancelledAt: null`, vì `ticketEventsByIds` (`A/modules/event/public-event.ts:206`, `TicketEventRef` :168) không trả `cancelledAt`.
  - `event-access-resolver.impl.ts:30` truyền cửa sổ thật và tự tính `accessEndsAt` (:42).
  - Các bên đọc chỉ chọn từ bảng `event_members`, nên phải nối thêm `events` (`effective_end_at`, `cancelled_at`).
- **`A/platform/access/permission.guard.ts`**
  - Danh sách quyền route cần lấy ở :71–76 (`requiredPermissionsOf`).
  - `eventRoute` (130–181):
    - `held = required ∩ permissions` (:160);
    - nhánh `checkin.*` → `CHECKIN_EVENT_CANCELLED` / `EVENT_ENDED` (:163–168);
    - context lấy mọi quyền của dòng (chưa lọc).
  - `organizationRoute` (103–124) dùng `resolveOrganization`.
  - `A/platform/access/access-resolver.ts:45` `EventAccessState.accessEndsAt`; `org-scope.ts:36` `EventAccessContext.accessEndsAt`.
  - Lệch đồng hồ: `ended` của check-in dùng `now()` của DB (`A/modules/event/checkin-gate.ts:33`), còn resolver dùng `new Date()`. Mọi so sánh mới dùng một nguồn; xem Design Notes.
- **`A/flows/memberships.flow.ts:18`** `listMemberships` → `activeMembershipsOfUser` (`event-members.ts:242`) + `ticketEventsByIds`. Contract `EventMembership`: `C/organizer/organization.ts:96-109`.
- **SSE**
  - `A/platform/realtime/realtime-hub.ts:56,179-187`: `StreamSubscriber.validUntil`, hub đóng ở `min(lifetime, validUntil)`.
  - `A/platform/realtime/subscriber.ts:12`: `streamSubscriberOf(req, scope, validUntil)`.
  - Chỉ `checkin-event.controller.ts:49` truyền `validUntil`. `event-overview.controller.ts:57` và `organization-live.controller.ts:38` chưa truyền.
- **Thông báo**
  - `C/notifications.ts:51` `NOTIFICATION_CATALOG` (có `.permission`), `notificationEventPermission` :82.
  - Bên nhận: `A/modules/integration/sheet-revoked-email-jobs.ts:50` `recipientsOf` (Owner + `activeMemberUserIdsWithPermission`), `A/modules/organizer/token-alert-jobs.ts:57`. Banner: `A/modules/reporting/notices.service.ts:225` `visibleTo(scope, notice)`, đọc `scope.eventPermissions`.
  - Hai loại hiện có đều là quyền cấp BTC, nên phần thông báo chủ yếu là lọc theo hạn ở `activeMemberUserIdsWithPermission` và không để email nào tới Tài khoản Thành viên.
- **Sửa Sự kiện:** `A/flows/event-edit.controller.ts:37` (`@Access() AccessContext`, chưa có `isOwner`/`accessEndsAt`) → `A/flows/event-update.flow.ts:34` `updateEvent` → `A/modules/event/event.service.ts:182` `applyEventEdit` (`FOR UPDATE`, `changedFieldsOf` :153). "Kết thúc" ở `event-status.service.ts:75`, hủy ở :101.
- **Gán, khôi phục, PATCH (11.3)**
  - `event-members.ts:348` `assertScannerRestorable` (`409 EVENT_CANCELLED` / `EVENT_ALREADY_ENDED`) dùng ở:
    - `setScannerStatus` (:394, :403);
    - `assignMember` (:663, :683, :702);
    - `restoreEventMember` (:823, :831).
  - `setEventMemberPermissions` (:744) chỉ nhận `eventId`; `changeEventMemberPermissions` (`A/flows/event-members.flow.ts:413-428`) có `event`.
  - `LockedCheckinEventRef` (`checkin-gate.ts:48`) thiếu `cancelledAt`.
  - Flow: `event-members.flow.ts` (`assignEventMember` :212, `restoreEventMember` :392, `onMember` :180), `checkers.flow.ts` (`assignChecker` :141, `setCheckerStatus` :180). `joinByInvitation` (:494) cũng thêm quyền.
- **Danh sách**
  - `A/flows/event-members.flow.ts:112` `toEventMembers`; bên gọi: `listEventMembers` :131, `assignEventMember` :230, `organization-members.flow.ts:29`.
  - `A/flows/checkers.flow.ts:76` `toCheckers`, `listCheckers` :92.
  - Contract: `EventMember` (`C/organizer/event-members.ts:173`), `CheckerListItem` (`C/checkin.ts:102`), `EventMembersOfEvent` (`C/organizer/members.ts:40`), `MemberAccountEvent` (`C/member-accounts.ts:122`).
- **Web, quyền hiển thị:** `C/organizer/event-access-view.ts` `eventViewOf` (:91) chỉ dựa vào quyền. Khi memberships chỉ trả quyền còn hạn, tab và khối tự ẩn. `W/lib/organizer/viewer.ts` (`eventViewFor` :73, `assignedEventPhase` :145). `W/lib/organizer/nav.ts:99,116` (mục "Quét vé"). `W/app/(dashboard)/btc/[orgId]/quet-ve/scannable-events.ts:24`.
- **Web, banner ân hạn:**
  - Đặt dưới `PageHeading` ở `W/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/event-tabs.tsx:187`.
  - `W/components/tickee/status-banner.tsx:30` (đóng được khi có `onDismiss`).
  - Mẫu nhớ trạng thái đã đóng theo Sự kiện qua sessionStorage: `W/lib/reporting/refunds.ts:95-118`.
- **Web, Sửa Sự kiện:** `W/app/(dashboard)/btc/[orgId]/su-kien/event-info-form.tsx` (`EventInfoFields` :133, `readOnly` :121, fieldset "Thời gian" :182–197, mẫu hint `aria-describedby` :213–221). `[eventId]/event-settings.tsx` `InfoForm` (:107); `inputOf` vẫn gửi `startsAt`/`endsAt` (giữ giá trị gốc).
- **Web, giữa phiên:**
  - `W/components/tickee/dashboard-shell.tsx`:
    - `useEventAccessChanges` (:223–318);
    - `handle` (:291–301);
    - `reload` (:244–280);
    - `RevokedAccess` (:203);
    - Dialog (:642–646).
  - `W/components/tickee/event-access-revoked-dialog.tsx`: tiêu đề :33, mô tả :36 ("Owner của Sự kiện đã thu hồi…"), nút "Đồng ý".
- **Web, Màn quét:** `W/app/(checkin)/events/[eventId]/checkin-event-screen.tsx` (:257–271, :321–331), `W/lib/checkin/checker-view.ts` (`NO_LONGER_CHECKER` :268, `EVENT_CANCELLED_NOTE` :272, `NO_ACCESS_CODES` :284, `noAccessView` :302). Ca Sự kiện bị hủy giữa ca đã có, e2e `checkin-scan.spec.ts:722,740`.
- **Web, tab Thành viên và Check-in (11.3)**
  - `W/lib/organizer/event-members-view.ts`: `MemberEventState` :124, `memberRowView` :153–181, `assignFailure` :365.
  - `[eventId]/members-tab.tsx` (`eventState` :78; chọn form :86–122).
  - `member-row.tsx` (:60–64), `member-assign-form.tsx` (không có trạng thái Sự kiện).
  - `member-dialogs.tsx` (`EditPermissionsFlow` :162).
  - `member-permissions-field.tsx` (radio :46–63, checkbox :68–93).
  - `checker-list.tsx` (`CheckerAssign` :265, chưa nhận trạng thái Sự kiện), `checker-assign.tsx`, `W/lib/checkin/checker-view.ts` (`checkerRowView` :107–131).
  - `isEventEnded`: `W/app/(dashboard)/btc/[orgId]/su-kien/event-status.ts:40`.
  - Định dạng ngày: `C/event.ts` `formatVnDate` :459, `formatEventDateTime` :417.
- **Test**
  - api: `test/event-access/guard.test.ts` (khối AD-14 :362–423, memberships :438–500); `test/checkin/checkin-live.test.ts:355,418` (`validUntil`); `test/platform/realtime-lifetime.test.ts`; `test/organizer/isolation.test.ts` (SSE :436, :960); `test/event-access/event-member-assignment.test.ts`; `test/checkin/checkers.test.ts`; `test/flows/member-accounts.test.ts`.
  - Fixture: `test/support/{event-members,member-accounts}.ts`.
  - e2e: `W/e2e/organizer-mock.ts` (`eventMembership` :304, chưa có trường mốc), `event-member-dashboard.spec.ts`, `event-members.spec.ts`, `checkin-invite.spec.ts`, `event-settings.spec.ts`.
- **Contracts đỏ sẵn (mục hoãn sang 11.4):** 7 test có assert cũ, còn từ 11.1.
  - `packages/contracts/test/event-access-view.test.ts:57,81,114`: `sheets` nay là `OWNER_ONLY`.
  - `google-sheets.test.ts:225`: nay là `sheets.manage`.
  - `identity.test.ts:35,42`: `Me` nay là union theo `kind`.
  - `organizer.test.ts:68`: thêm `sheets.manage`, đếm 16.

## Tasks & Acceptance

**Execution:**
- [x] `C/member-accounts.ts` (hoặc `C/organizer/*`). Thêm hàm thuần `eventAccessWindow({ effectiveEndAt, cancelledAt }) → { accessEndsAt, graceEndsAt }` và `permissionEndsAt(permission, window)` dùng `MEMBER_GRACE_DAYS`. Api và web cùng dùng hai hàm này.
- [x] `C/organizer/organization.ts`, `C/organizer/event-members.ts`, `C/checkin.ts`, `C/organizer/members.ts`, `C/member-accounts.ts`. `EventMembership` thêm `accessEndsAt`, `graceEndsAt` (null với Owner). `EventMember`, `CheckerListItem`, mục của `EventMembersOfEvent` thêm `accessEndsAt`, `expired`. `MemberAccountEvent` thêm `expired`.
- [x] `A/modules/event-access/effective-permissions.ts`. Áp cửa sổ: trả quyền còn hạn và quyền đã hết kèm mốc. Hàm vẫn thuần, nhận `now`.
- [x] `A/modules/event-access/event-members.ts`, `event-access-resolver.impl.ts`, `A/modules/event/{public-event,checkin-gate}.ts`. Mọi bên gọi truyền cửa sổ thật: nối `events` ở `memberStatusOf`, `activePermissionsInOrganization`, `withEffectivePermissions`; thêm `cancelledAt` vào `TicketEventRef` và `LockedCheckinEventRef`.
- [x] `A/platform/access/permission.guard.ts`. Context chỉ chứa quyền còn hạn. Route cần quyền mà người gọi từng có nhưng đã hết thì trả mã hết hạn của quyền đó. Nhánh cấp BTC bỏ Sự kiện đã hết mọi quyền.
- [x] `A/flows/event-edit.controller.ts`, `event-update.flow.ts`, `A/modules/event/event.service.ts`. Người không phải Owner đổi giờ sau `effective_end_at` → `403 FORBIDDEN_ROLE` kèm `details.reason`. Kiểm trong `tx` sau `FOR UPDATE`.
- [x] `A/modules/event-access/event-members.ts`, `A/flows/{event-members,checkers}.flow.ts`. `409 EVENT_ACCESS_WINDOW_CLOSED` khi gán, khôi phục, PATCH thêm quyền đã hết, hoặc `joinByInvitation` gộp thêm quyền đã hết. Thay `EVENT_CANCELLED` / `EVENT_ALREADY_ENDED` ở các đường này (xem Design Notes).
- [x] `A/flows/memberships.flow.ts`, `A/flows/{event-members,checkers,organization-members,member-accounts}.flow.ts`. Memberships và danh sách trả mốc theo contract mới. Sửa `cancelledAt: null` ở `listMemberAccounts`.
- [x] `A/flows/event-overview.controller.ts`, `organization-live.controller.ts` (và stream check-in nếu cần). Người không phải Owner có `validUntil` = mốc hết sớm nhất của các quyền mà bộ lọc của stream dùng.
- [x] `A/modules/integration/sheet-revoked-email-jobs.ts`, `A/modules/organizer/token-alert-jobs.ts`. Người nhận lọc theo quyền còn hạn; không gửi email tới Tài khoản Thành viên. Thêm test.
- [x] `apps/api/test/event-access/event-access-expiry.test.ts` (mới), `guard.test.ts`, `isolation.test.ts`, các test 11.3 bị ảnh hưởng. Phủ mọi dòng I/O Matrix bằng cột Sự kiện so với `now()`. Lượt cách ly mới: mở stream, cho quá hạn, stream đóng.
- [x] `W/lib/organizer/{viewer,nav}.ts`, `W/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/event-tabs.tsx`, `W/app/(dashboard)/btc/assigned-events.tsx`, `W/components/tickee/status-banner.tsx`.
  - Banner ân hạn neutral, đóng được và nhớ theo Sự kiện trong sessionStorage. Chữ: "Sự kiện đã kết thúc. Bạn còn xem và xử lý được tới {ngày giờ}."
  - Danh sách Sự kiện được giao đặt các Sự kiện còn ân hạn ở cuối.
- [x] `W/app/(dashboard)/btc/[orgId]/su-kien/event-info-form.tsx`, `[eventId]/event-settings.tsx`. Thành viên sau mốc kết thúc thấy ô giờ chỉ đọc kèm "Sự kiện đã kết thúc. Chỉ BTC đổi được giờ." (`aria-describedby`); form vẫn gửi giá trị giờ gốc.
- [x] `W/components/tickee/{dashboard-shell,event-access-revoked-dialog}.tsx`. Xử lý `EVENT_ACCESS_EXPIRED`:
  - Hết mọi quyền: Dialog "Quyền của bạn ở Sự kiện {tên} đã hết hạn." với nút "Đồng ý", rồi đi tiếp như khi bị thu hồi.
  - Còn quyền khác: chỉ tải lại điều hướng.
  - `W/lib/checkin/checker-view.ts` thêm mã này vào `NO_ACCESS_CODES`.
- [x] `W/lib/organizer/event-members-view.ts`, `W/lib/checkin/checker-view.ts`, `[eventId]/{members-tab,member-row,member-assign-form,member-dialogs,member-permissions-field,checker-list,checker-assign}.tsx`.
  - Mỗi dòng có chữ phụ "Còn quyền tới {ngày}" (Sự kiện đã kết thúc) hoặc badge neutral "Hết quyền".
  - Sau mốc kết thúc:
    - tab Check-in ẩn ô chọn và nút "Gán soát vé", thay bằng "Sự kiện đã kết thúc — không gán thêm người soát vé.";
    - tab Thành viên tắt radio "Soát vé" và checkbox Soát vé, Quản lý CTV kèm lý do.
  - Sau ân hạn form gán ẩn, thay bằng "Đã quá thời hạn cấp quyền cho Sự kiện này."
  - `409 EVENT_ACCESS_WINDOW_CLOSED` → "Sự kiện đã quá thời hạn cấp quyền này."
  - Áp cho Sự kiện đã kết thúc hoặc đã hủy.
- [x] `W/e2e/*`, `W/test/*`, `W/e2e/organizer-mock.ts`. Mock memberships có `accessEndsAt`/`graceEndsAt`. e2e cho:
  - banner ân hạn (hiện, đóng, nhớ);
  - mục "Quét vé" và ô gán ẩn;
  - ô giờ chỉ đọc;
  - Dialog hết hạn giữa phiên, và ca chỉ tải lại điều hướng;
  - chữ phụ "Còn quyền tới", badge "Hết quyền";
  - form gán trong ân hạn và sau ân hạn;
  - lỗi `409` ở form gán.
- [x] `packages/contracts/test/{event-access-view,google-sheets,identity,organizer}.test.ts`. Sửa 7 assert cũ theo source hiện tại (mục hoãn của 11.3). Thêm test cho `eventAccessWindow`, `permissionEndsAt`.

**Acceptance Criteria:**
- Given Thành viên bộ manager ở Sự kiện đã kết thúc 1 ngày, when mở dashboard, then không thấy "Quét vé", thấy banner ân hạn có ngày giờ hết; gọi route quét nhận `403 EVENT_ENDED`, gọi `orders.view` vẫn qua.
- Given Sự kiện đã kết thúc 31 ngày, when Thành viên gọi route cần `orders.view`, then `403 EVENT_ACCESS_EXPIRED` `details.permission = 'orders.view'`, và Sự kiện không còn trong memberships.
- Given Owner dời giờ kết thúc ra sau, when Thành viên gửi request kế tiếp, then quyền theo mốc mới.
- Given Thành viên đang mở stream `overview/live`, when tới mốc hết ân hạn, then stream đóng.
- Given `pnpm typecheck`, dependency-cruiser, bộ cách ly, test contracts, when chạy, then xanh.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| # | Lớp | Phát hiện | Verdict | Bằng chứng | Route |
|---|-----|-----------|---------|------------|-------|
| 1 | VG | Khôi phục dòng tập trộn (quyền khác + `checkin.*`) sau mốc kết thúc → `409` mới, không test nào giữ | medium | Test cũ đổi dòng `[ORDERS_VIEW, ...SCANNER]` thành `[ORDERS_VIEW]`; gỡ kiểm cửa sổ không test nào đỏ | patch |
| 2 | VG | Nhận lời mời email có quyền đã hết (`joinByInvitation` → `409`) chưa có test | medium | Grep `EVENT_ACCESS_WINDOW_CLOSED` trong test không có lời mời | patch |
| 3 | VG | `eventMemberNamesOf` giờ bỏ tên Thành viên đã hết quyền: nhật ký hàng đợi review và người cấp Google Sheets hiện nhãn chung | medium | `withEffectivePermissions` áp cửa sổ cho cả read model hiển thị (`review-queue.service.ts:219`, `sheet-connection.service.ts:150`); tên người làm là lịch sử, không phải quyền | patch |
| 4 | BH | Thành viên có `event.edit` vẫn dời giờ kết thúc trước mốc để kéo dài quyền | false | Frozen Always: chỉ khóa "khi đã quá `effective_end_at`", đúng AC "để Thành viên trong ân hạn không tự kéo dài quyền" | reject |
| 5 | BH+ECH | Nhánh cấp BTC và nhánh Sự kiện xét `checkin.*` khác nhau ngay sau "Kết thúc" (lệch đồng hồ app/DB); `eventAccessWindowsOf` rơi về `new Date()` | low | Chỉ lệch trong khoảng chênh đồng hồ app/DB (mili giây đến giây); sửa cần thêm nhánh | reject |
| 6 | BH+ECH | Route cấp BTC cần `checkin.*` ở Sự kiện bị hủy trả `EVENT_ENDED` thay `CHECKIN_EVENT_CANCELLED` | low | `organizationRoute` gọi `expiredError(lapsed, null)`; Always giữ hai mã cũ. Sửa trực tiếp: truyền trạng thái hủy | patch |
| 7 | BH+ECH | Web khóa `checkers.manage` sau mốc kết thúc, api nhận tới hết ân hạn; nút "Khôi phục" bộ manager trong ân hạn tắt với câu "quá thời hạn" | low | Web khóa theo EXPERIENCE (`event-members`); sau mốc kết thúc không còn gán CTV nên quyền đó vô dụng; khôi phục bộ manager mở lại `checkin.*` đã hết, đúng luật "không mở lại quyền đã hết" | reject |
| 8 | BH | Code chết: `earliestEnd` export không ai dùng; `activeMemberUserIdsWithPermission` hết bên gọi | low | Grep `apps/api/src`: chỉ còn ở `index.ts`; xóa trực tiếp | patch |
| 9 | BH | Hai định nghĩa quyền soát vé (`SCANNER_PERMISSIONS`, `CHECKIN_EVENT_PERMISSIONS`); hai `dbNow` trùng tên | low | Hiện cùng giá trị; sửa là gộp, không có hại cụ thể | reject |
| 10 | BH | Test SSE hết hạn dễ chập chờn: `date_trunc('second', …)` cắt cửa sổ +1500 ms còn ~0,5 s; kịch bản `overview/live` lặp ở `isolation.test.ts` | medium | `setEnd` trong `event-access-expiry.test.ts` cắt giây; CI chậm sẽ đỏ giả | patch |
| 11 | BH | Thiếu test người nhận email Owner-only | false | Có ở `test/integration/sheet-reconnect.test.ts:374-394,914-941` (lớp verification-gap) | reject |
| 12 | BH | Trang Tài khoản Thành viên ẩn Sự kiện đã hết quyền | low | Đếm "Đang gán ở N Sự kiện" chỉ tính quyền còn hạn là đúng nghĩa "đang gán"; không sai dữ liệu | reject |
| 13 | BH | `memberships` gửi `accessEndsAt`/`graceEndsAt` dạng UTC `Z`, các trường mới khác dùng `toEventIso` (+07:00) | low | `memberships.flow.ts` dùng `toISOString()`; hai dạng cho cùng khái niệm. Sửa trực tiếp | patch |
| 14 | BH+ECH | Pha thời gian ở web tính bằng `Date.now()` lúc render, không tính lại khi qua mốc; lệch đồng hồ máy khách | low | Chỉ gặp khi để trang mở qua mốc; api vẫn chặn đúng | reject |
| 15 | BH | Chú thích trong `organization-live.controller.ts` nằm sau `return` của arrow, dòng quá dài | low | Sửa trực tiếp | patch |
| 16 | BH | Đọc `events` hai lần ở `listMemberAccounts`, `listOrganizationEventMembers` | low | Hiệu năng không đáng kể | reject |
| 17 | BH | Sổ sách spec: Implementation Notes trống, sprint-status `in-progress` | false | Sprint-status đổi ở step-05; sửa là sửa spec của chính build | reject |
| 18 | ECH | `expiredSeen` không theo Sự kiện: hết hạn ở A rồi bị thu hồi ở B hiện câu "hết hạn" | low | Hai sự kiện liên tiếp trước một lần tải lại; sửa cần thêm theo dõi | reject |
| 19 | ECH | Form gán giữ bộ manager đã chọn khi pha đổi từ `open` sang `ended` | low | Chỉ khi để form mở qua mốc; api trả `409` có câu báo | reject |
| 20 | ECH | `GraceBanner` đọc sessionStorage lúc render → lệch hydrate | false | Banner chỉ hiện sau khi memberships tải ở máy khách (React Query), không có ở HTML server | reject |
| 21 | ECH | Thành viên chỉ Soát vé mất Sự kiện ở `accessEndsAt`: Dialog hiện câu "Owner đã thu hồi" thay "đã hết hạn" | medium | `dashboard-shell.tsx` chỉ coi là hết hạn khi `graceEndsAt ≤ now`; bộ `scanner` hết ở `accessEndsAt`, trái Task "Hết mọi quyền: Dialog … đã hết hạn" | patch |

## Design Notes

- **`EVENT_ACCESS_WINDOW_CLOSED` thay `EVENT_CANCELLED`/`EVENT_ALREADY_ENDED`** ở các đường gán, khôi phục, sửa quyền. Bộ Soát vé sau mốc kết thúc là quyền đã hết, nên rơi vào luật mới; một mã cho mọi quyền. Web đổi xử lý theo.
- **Một nguồn thời gian.** `ended` của check-in dùng `now()` của DB, còn resolver dùng `new Date()`. Cửa sổ mới so với cùng một `now` cho cả request, để không có ca quét bị chặn trong khi `checkin.*` vẫn còn trong context (hay ngược lại). Ưu tiên giữ nhánh `checkin.*` hiện có, vì nó đã đúng theo DB, và để cửa sổ chỉ quyết định quyền khác.
- **Mã khi khóa giờ.** AC chỉ ghi `403`. Dùng `FORBIDDEN_ROLE` kèm `details.reason` để không thêm mã mới cho một ca mà web đã chặn trước bằng ô chỉ đọc.
- **Đồng hồ giả.** AC ghi "đồng hồ giả". Dự án không có `Clock` được inject, nên test giả lập mốc bằng cách đặt `effective_end_at`, `cancelled_at` so với `now()`, đúng mẫu đã dùng từ AD-14.
- **Câu thân Dialog hết hạn** không có trong EXPERIENCE.md. Giữ tiêu đề và nút "Đồng ý"; phần thân không nhắc Owner thu hồi.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm --filter @tickee/contracts test` -- expected: xanh (gồm 7 test sửa lại).
- `pnpm --filter @tickee/api test` -- expected: xanh, gồm `isolation.test.ts`, `dependency-rules.test.ts`, test mới.
- `pnpm --filter @tickee/api lint:deps` và `pnpm --filter @tickee/web lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test`, rồi build web (`NEXT_PUBLIC_API_BASE_URL=http://localhost:3001 pnpm exec next build` trong `apps/web`) và `pnpm --filter @tickee/web test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`.
