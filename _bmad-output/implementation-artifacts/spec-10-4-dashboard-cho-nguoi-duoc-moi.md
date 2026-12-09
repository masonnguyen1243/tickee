---
title: 'Story 10.4: Dashboard cho người được mời'
type: 'feature'
created: '2026-12-07'
status: 'done'
baseline_commit: 'ca99241b9e50567f7e2180dbd2bd4a7c742a4648'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-10-3-soat-ve-tren-mo-hinh-moi.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Thành viên Sự kiện đã có quyền ở API (Story 10.1–10.3) nhưng web chưa dùng được: shell dashboard gọi `GET /orgs/:orgId` (chỉ Owner) nên họ chỉ thấy "Chưa tải được BTC", đăng nhập xong không có đường vào Sự kiện được giao, và mọi tab hiện bất kể quyền.

**Approach:** Shell dashboard chạy được ở chế độ thành viên, dựng từ `GET /v1/me/memberships`. Thêm trang đích theo quyền, nhóm "Sự kiện được giao" trong BTC switcher, tab và khối trong Sự kiện hiện theo quyền suy ra từ contracts, màn "chưa được cấp quyền" cho URL trực tiếp, và xử lý mất quyền giữa phiên. API bổ sung trạng thái Sự kiện vào memberships và lọc tín hiệu `org_review_items_changed` theo Sự kiện.

## Boundaries & Constraints

**Always:**
- Nguồn quyết định: AC Story 10.4 trong `epics.md`, AD-17, AD-26, UX-DR34, mẫu `event-members` trong `EXPERIENCE.md`.
- Hiện/ẩn mọi tab, khối, nút, mục điều hướng suy ra từ một bảng quyền trong `packages/contracts` và từ `GET /v1/me/memberships`; không viết tay danh sách theo vai ở component. API vẫn là nơi chặn thật.
- Owner thấy và làm được đúng như trước story này.
- Bảng quyền của tab: Tổng quan, Đơn (`orders.view`); Hạng vé, Form mua (`event.edit`); Check-in (`orders.view` hoặc `checkers.manage`); Cài đặt (`event.edit` hoặc `event.lifecycle`); Thành viên (chỉ Owner); Quét vé (`checkin.scan`).
- Sự kiện không được giao, không tồn tại hoặc của BTC khác: cùng một trang "Không tìm thấy Sự kiện", không lộ gì thêm.
- `orders.view` bao gồm xem trạng thái Cần xử lý của Đơn (số đếm ở Tổng quan, nhãn ở danh sách Đơn, lịch sử ở chi tiết Đơn); các nút xử lý và trang "Cần xử lý" cần `review_queue.handle` (Mason, 07/12/2026).
- Quyền đọc lại từ memberships khi nhận `403 FORBIDDEN_ROLE` hoặc `403 EVENT_ACCESS_REVOKED`; không cache quyền qua lần tải lại đó.

**Never:**
- Không đổi guard, tập quyền, hay quyền đòi hỏi của route nào ngoài hai điểm nêu ở Design Notes (memberships thêm trường; lọc tín hiệu SSE).
- Không cho thành viên thấy Tổng quan BTC, Đơn hàng cấp BTC, Thành viên BTC, Tài khoản nhận tiền, Cài đặt BTC, "Tạo Sự kiện".
- Không làm thông báo cấp BTC cho thành viên, không đổi người nhận email thông báo (Mason chuyển sang Story 10.5, 07/12/2026).
- Không làm tự rời Sự kiện, chuyển quyền Owner, bảng "ai ở Sự kiện nào" (Story 10.5).
- Không đổi Màn quét ngoài việc báo rõ khi thiếu quyền Soát vé.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Trang đích, nhiều Sự kiện | Không là Owner BTC nào, ≥ 2 Sự kiện được giao | Danh sách Sự kiện được giao, nhóm theo tên BTC, mỗi dòng có tên, trạng thái, bộ quyền | Tải lỗi → banner "Thử lại" |
| Trang đích, một Sự kiện | Đúng một Sự kiện, có quyền dashboard | Vào thẳng tab đầu tiên có quyền của Sự kiện đó | N/A |
| Trang đích, chỉ `scanner` | Đúng một Sự kiện, tập quyền nằm trong bộ `scanner` | Vào thẳng Màn quét | N/A |
| Trang đích, Owner | Là Owner ít nhất một BTC | Như hiện tại (BTC đầu tiên) | N/A |
| Trang đích, không có gì | Không BTC, không Sự kiện | `empty-state` hiện có | N/A |
| Đăng nhập không kèm `returnTo` | Không là Owner, có Sự kiện được giao | Tới trang đích ở trên thay vì trang chủ | N/A |
| BTC switcher | Owner BTC X, thành viên Sự kiện của BTC Y | BTC X như hiện nay; nhóm "Sự kiện được giao" có Sự kiện của Y; chọn thì vào Sự kiện, không vào dashboard BTC Y | N/A |
| Tab theo quyền | Thành viên ở một Sự kiện | Chỉ hiện tab có quyền theo bảng ở Always | N/A |
| Cài đặt, khối theo quyền | `event.edit` không `event.lifecycle` | Có thông tin Sự kiện và Google Sheets; không có Ẩn/Hiện lại/Kết thúc/Hủy; không có khối chọn tài khoản nhận tiền | N/A |
| Cài đặt, chỉ `event.lifecycle` | Không `event.edit` | Chỉ nhóm Ẩn/Hiện lại/Kết thúc/Hủy | N/A |
| "Mở bán" | `event.edit` không `event.lifecycle` | Không có nút; hiện "Nhờ Owner hoặc người có quyền mở bán." | N/A |
| Check-in, khối theo quyền | `orders.view` không `checkers.manage` | Chỉ khối tiến độ; không có link mời, danh sách CTV | N/A |
| Check-in, chỉ `checkers.manage` | Không `orders.view`, không `checkin.scan` | Link mời và danh sách CTV; không có khối tiến độ | N/A |
| Điều hướng cấp BTC | Thành viên | Chỉ "Sự kiện"; thêm "Cần xử lý" (kèm badge) khi có `review_queue.handle` ở ít nhất một Sự kiện của BTC; thêm "Quét vé" khi có `checkin.scan` | N/A |
| URL tab không có quyền | `?tab=` của tab thiếu quyền | `empty-state` "Bạn chưa được cấp quyền cho mục này. Liên hệ Owner của Sự kiện." + nút về tab đầu tiên có quyền; không gọi API của tab đó | N/A |
| URL mục cấp BTC | Thành viên mở `/btc/:orgId/thanh-vien` v.v. | "Chỉ Owner xem được mục này."; không gọi API của mục | N/A |
| URL Sự kiện không được giao | Sự kiện khác cùng BTC, hoặc BTC lạ | "Không tìm thấy Sự kiện", giống Sự kiện không tồn tại | N/A |
| Mất một quyền giữa phiên | Thao tác nhận `403 FORBIDDEN_ROLE` | Tải lại memberships; tab và khối cập nhật; toast "Quyền của bạn ở Sự kiện này vừa thay đổi." | N/A |
| Bị thu hồi giữa phiên | Request nhận `403 EVENT_ACCESS_REVOKED` | Tải lại memberships; `Dialog` "Bạn không còn quyền ở Sự kiện {tên}." (không đóng được ngoài nút); "Đồng ý" → trang đích | N/A |
| Màn quét, thiếu quyền Soát vé | Thành viên `active` không có `checkin.scan` mở `/events/:eventId` | Màn hết quyền nêu "Bạn chưa có quyền Soát vé ở Sự kiện này. Nhờ Owner cấp thêm quyền." | N/A |
| Memberships có trạng thái | `GET /v1/me/memberships` | Mỗi mục `events[]` thêm `status`, `ended`, `startsAt` | N/A |
| SSE Cần xử lý | Mục Cần xử lý của Sự kiện A đổi | `org_review_items_changed` chỉ tới Owner và thành viên có `review_queue.handle` ở A, trên luồng BTC và luồng Tổng quan Sự kiện A; mục không gắn Đơn chỉ tới Owner | N/A |

</frozen-after-approval>

## Code Map

Shell và điều hướng (web):
- `apps/web/components/tickee/dashboard-shell.tsx` -- :181 nạp `GET /orgs/:orgId` (`org.read`, chỉ Owner; thành viên nhận `403 FORBIDDEN_ROLE` → banner "Chưa tải được BTC" :282-302); :185-190 nạp memberships sau đó và chỉ dùng `organizations`; `useReviewBadgeCount` :148-160; `useRemovedMidSession` :118-140 (bắt `NOT_A_MEMBER` trong cache query/mutation → `RemovedFromOrganizationDialog`); `leave()` :218-237.
- `apps/web/components/tickee/current-organization.tsx` -- context `Organization` có `role`; mọi nơi đọc `organization.role`.
- `apps/web/lib/organizer/nav.ts` -- `NAV_SECTIONS` :45-90 (mỗi mục một `permission`), `visibleSections(role, placement)` :102 chỉ theo vai; `viewer.ts` (`Viewer = 'owner'|'member'`, nhánh `member` để sẵn); `api.ts:18-31` (`fetchMemberships`, `MEMBERSHIPS_QUERY_KEY`).
- `apps/web/components/tickee/{dashboard-sidebar,bottom-tab-bar,organization-switcher,owner-only,account-menu}.tsx` -- switcher :21-98 một nhóm "BTC của bạn"; `OwnerOnly` :30 "Chỉ Owner xem được mục này." (mới bọc `thanh-vien`, `tai-khoan-nhan-tien`).
- `apps/web/app/(dashboard)/btc/page.tsx`, `no-organization.tsx:20-58` -- `/btc`: chuyển tới BTC đầu tiên, không có thì `empty-state`. `apps/web/app/(public)/dang-nhap/login-form.tsx:48` (`returnTo` mặc định `/`), `app/(landing)/landing-cta.tsx:15-37`.
- Trang cấp BTC không bọc `OwnerOnly`: `tong-quan/organization-dashboard.tsx`, `don-hang/organization-orders.tsx`, `cai-dat/page.tsx`, `su-kien/tao/page.tsx`; `can-xu-ly/review-queue.tsx:58`; `quet-ve/scan-event-picker.tsx:42`; `organization-home.tsx` (`fetchEvents` :150, `CreateEventAction` :113).

Sự kiện (web, `apps/web/app/(dashboard)/btc/[orgId]/su-kien/`):
- `event-gate.tsx:58-101` (`GET …/events/:eventId`; `EVENT_NOT_FOUND` → "Không tìm thấy Sự kiện này."), `[eventId]/event-tab-list.ts` (`EVENT_TABS`), `[eventId]/event-tabs.tsx:128-177` (mọi tab hiện; Radix chỉ mount tab đang chọn).
- API mỗi tab gọi khi mount: Tổng quan `/overview` + `/overview/live`, `/refunds` (`orders.view`), `/event-sale-status`; Đơn `/orders`; Hạng vé `/ticket-types` (GET mọi quyền dashboard, ghi `event.edit`); Form mua `/form` (`event.edit`); Check-in: `CheckinProgress` gọi `/checkin/events/:id` + `/live` (**`checkin.scan`**), `CheckerInviteBlock`, `CheckerList` (`checkers.manage`), `ScanScreenCard`; Cài đặt `event-settings.tsx:514-539`: `InfoForm` (`event.edit`), `EventPayoutAccount` (`OwnerPicker` chỉ Owner), `StatusActions` :302 và `CancelEventSection` (`event.lifecycle`), `GoogleSheetsSection` (`event.edit`).
- `publish-panel.tsx:131,294` ("Mở bán"; `/publish-readiness` cần `event.edit` hoặc `event.lifecycle`), dựng ở `event-wizard.tsx:201-202`.
- `apps/web/lib/api/errors.ts:18-31` -- `NOT_A_MEMBER` trên đường `/orgs/:o/events/:e…` thành `EVENT_NOT_FOUND` (giữ). `apps/web/lib/checkin/checker-view.ts` (`NO_ACCESS_CODES`, `noAccessView`), `app/(checkin)/events/[eventId]/checkin-event-screen.tsx`.
- `apps/web/lib/realtime/use-live-resource.ts:74` (mọi message → tải lại), `components/tickee/status-banner-stack.tsx:144-157` (luồng BTC).

Contracts: `packages/contracts/src/organizer/roles.ts` (`Permission`, `EVENT_PERMISSION_PRESETS`, `DASHBOARD_EVENT_PERMISSIONS`, `roleHasPermission` chỉ theo vai), `organizer/organization.ts:84-109` (`Membership`, `EventMembership { eventId, eventName, organizationId, organizationName, permissions }`), `organizer/event-members.ts:260-276` (`eventPermissionBundleOf`), `realtime.ts:30-67` (`eventId` bị cấm ở hai topic cấp BTC, refine :64).

API:
- `apps/api/src/flows/memberships.flow.ts:17-46` -- đã nạp `ticketEventsByIds` (có `status`, `ended`, `startsAt`) nhưng chỉ trả `name`.
- `apps/api/src/modules/reporting/organization-live.controller.ts:13-33` (thêm `org_review_items_changed` khi `can(ctx, REVIEW_QUEUE_HANDLE)`; chưa lọc theo Sự kiện), `event-overview.controller.ts:36-55` (đẩy mọi `org_review_items_changed` của BTC cho người có `orders.view`), `apps/api/src/platform/realtime/realtime-hub.ts:127,236-249`, `platform/access/org-scope.ts:102-111` (`inEventScope`).
- Nơi phát `org_review_items_changed` không kèm `eventId`: `modules/payment/ipn-processor.ts:333`, `modules/payment/review-actions.ts:442`, `flows/event-cancel.flow.ts:70`.
- Đã đúng, không sửa: danh sách và số đếm Cần xử lý lọc bằng `eventScope` (`reporting/review-queue.service.ts`); `GET …/events` lọc theo Sự kiện được giao.

Test: `apps/web/e2e/organizer-mock.ts` (`memberships(organizations, events)` :271, `organization()` :276, `mockOrganizerApi`), `e2e/no-organization.spec.ts:55-79` (đang khẳng định thành viên thấy `empty-state` ở `/btc`: phải đổi); `apps/api/test/event-access/guard.test.ts:426-452`, `test/reporting/{organization-live,event-overview}.test.ts`, `test/platform/realtime.test.ts`, `packages/contracts/test/*`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/organizer/{organization,roles}.ts`, mới `organizer/event-access-view.ts`, `realtime.ts` + test -- `EventMembership` thêm `status`, `ended`, `startsAt`; một bảng thuần `EVENT_TAB_PERMISSIONS` (tab → danh sách quyền, `owner-only` cho Thành viên) và các khối con (lifecycle, sheets, payout, publish, checkin-progress, checker-manage, scan); hàm thuần `eventViewOf(viewer)` trả tab hiện được, tab đầu tiên, khối hiện được, với `viewer` là `'owner'` hoặc tập quyền; `landingOf(memberships)` trả đích (BTC, danh sách, Sự kiện, Màn quét, trống); `org_review_items_changed` nhận `eventId` tùy chọn -- một nguồn cho mọi chỗ hiện/ẩn.
- [x] `apps/api/src/flows/memberships.flow.ts`, `modules/reporting/{organization-live,event-overview}.controller.ts`, `modules/payment/{ipn-processor,review-actions}.ts`, `flows/event-cancel.flow.ts`, `platform/realtime/*` -- trả trạng thái Sự kiện trong memberships; nơi phát gắn `eventId` của Đơn (không có Đơn thì bỏ trống); hai luồng lọc theo `inEventScope(ctx, REVIEW_QUEUE_HANDLE, eventId)`, tín hiệu không `eventId` chỉ tới Owner; bỏ comment "Story 10.4".
- [x] `apps/api/test/event-access/guard.test.ts`, `test/reporting/{organization-live,event-overview}.test.ts`, `test/platform/realtime.test.ts`, test nơi phát -- memberships có trạng thái; tín hiệu của Sự kiện A không tới thành viên chỉ có quyền ở B, không tới người chỉ `orders.view`, tới Owner; tín hiệu không gắn Đơn chỉ tới Owner.
- [x] `apps/web/components/tickee/{dashboard-shell,current-organization,dashboard-sidebar,bottom-tab-bar,organization-switcher,owner-only,account-menu}.tsx`, `apps/web/lib/organizer/{nav,viewer,api}.ts` -- shell nạp memberships trước: Owner của `orgId` → như cũ (`GET /orgs/:orgId`); có Sự kiện được giao ở `orgId` → chế độ thành viên (tên BTC từ memberships, không gọi `GET /orgs/:orgId`); còn lại → màn không có quyền hiện có. Context cho biết `viewer` và quyền theo Sự kiện. Điều hướng và badge theo bảng I/O. Switcher thêm nhóm "Sự kiện được giao". Menu tài khoản có lối vào trang đích cho thành viên.
- [x] `apps/web/app/(dashboard)/btc/{page,no-organization}.tsx` (+ component danh sách mới), `app/(public)/dang-nhap/login-form.tsx`, `app/(landing)/landing-cta.tsx`, `app/(public)/loi-moi-su-kien/event-invitation-acceptance.tsx` -- trang đích `/btc` theo `landingOf`; đăng nhập không `returnTo` của người không phải Owner mà có Sự kiện → `/btc`; màn xác nhận lời mời có nút "Vào Sự kiện" (tab đầu tiên có quyền).
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/{event-gate,publish-panel,event-wizard}.tsx`, `[eventId]/{event-tab-list.ts,event-tabs,event-settings,event-payout-account,checkin-tab,checkin-progress,checker-list}.tsx` và các trang cấp BTC (`tong-quan`, `don-hang`, `cai-dat`, `su-kien/tao`, `can-xu-ly`, `quet-ve`, `organization-home`) -- tab và khối theo `eventViewOf`; tab thiếu quyền render `empty-state` thay nội dung (không mount component gọi API); khối tiến độ Check-in cho người có `orders.view` mà không có `checkin.scan` lấy số từ `GET …/overview`; "Mở bán" theo quyền; trang cấp BTC bọc `OwnerOnly`; "Cần xử lý" và "Quét vé" theo quyền; `organization-home` của thành viên chỉ liệt kê Sự kiện được giao, không có "Tạo Sự kiện".
- [x] `apps/web/components/tickee/` (mới: dialog mất quyền Sự kiện), `dashboard-shell.tsx`, `apps/web/lib/checkin/checker-view.ts`, `app/(checkin)/events/[eventId]/checkin-event-screen.tsx` -- bắt `FORBIDDEN_ROLE` và `EVENT_ACCESS_REVOKED` trong cache query/mutation (mẫu `useRemovedMidSession`): tải lại memberships, toast hoặc `Dialog` theo bảng I/O; Màn quét nhận `FORBIDDEN_ROLE` hiện màn thiếu quyền Soát vé.
- [x] `apps/web/test/*` (vitest cho `eventViewOf`, `landingOf`, nav), `apps/web/e2e/` (mới `event-member-dashboard.spec.ts`; cập nhật `no-organization.spec.ts`, `organizer-mock.ts`) -- e2e ba hồ sơ: chỉ `scanner`; `orders.view` + `review_queue.handle`; `manager`. Mỗi hồ sơ: trang đích, tab thấy và tab ẩn, URL trực tiếp của tab thiếu quyền, URL mục cấp BTC, Sự kiện không được giao; thêm ca mất quyền và bị thu hồi giữa phiên, switcher của người vừa là Owner vừa là thành viên; 320px không cuộn ngang.

**Acceptance Criteria:**
- Given ba hồ sơ ở trên, when đăng nhập và đi hết các tab hiện được, then không request nào nhận `403` (web không gọi API của mục bị ẩn).
- Given Owner, when chạy bộ e2e hiện có, then không ca nào phải đổi kỳ vọng ngoài `no-organization.spec.ts`.
- Given `grep -rn "organization.role\|roleHasPermission" apps/web/app apps/web/components`, when đọc kết quả sau story, then mọi quyết định hiện/ẩn của Sự kiện đi qua `eventViewOf` hoặc helper trong `lib/organizer`, không so vai tại component.
- Given bộ cách ly của Story 10.1, when chạy, then số route và phân loại không đổi.

## Implementation Notes

**Quyết định khi làm (không có trong spec, cần người duyệt):**
- Owner vẫn do `GET /orgs/:orgId` quyết: shell nạp memberships trước; có Sự kiện được giao ở `orgId` mà không là Owner → chế độ thành viên (không gọi `GET /orgs/:orgId`); mọi trường hợp còn lại vẫn gọi route đó như trước (kể cả khi memberships không liệt kê BTC). Lý do: gần hết e2e Owner hiện có để memberships rỗng và dựa vào route này; memberships cũ trong cache (30 giây) cũng không khóa nhầm Owner.
- Trang `/btc/:orgId` của thành viên dựng từ memberships (`AssignedEventList`), không gọi `GET …/events`: người chỉ Soát vé không có quyền gọi route đó, và mỗi dòng cần dẫn tới tab đầu tiên có quyền. Tab "Quét vé" của thành viên cũng đọc từ memberships (`scannableAssignedEvents`). Thành viên không có quyền dashboard nào ở BTC (chỉ Soát vé) không có dải `status-banner` và không mở stream cấp BTC (hai route đó trả `403` cho họ).
- Khối tiến độ ở tab Check-in đọc từ `GET …/overview` chỉ có thẻ tổng "k/N": route đó không trả số check-in theo Hạng vé và spec cấm đổi route. Nguồn chọn bằng `checkinProgressSourceOf` (contracts): có `checkin.scan` và Sự kiện chưa kết thúc/hủy → route check-in (đủ Hạng vé); không thì `orders.view` → Tổng quan. Thành viên có cả hai quyền ở Sự kiện đã kết thúc/hủy cũng đọc Tổng quan (route check-in trả `403 EVENT_ENDED` cho họ).
- Thành viên chỉ có `review_queue.handle` không có tab nào: lối vào Sự kiện của họ là trang "Cần xử lý" lọc theo Sự kiện (`eventEntryOf` trả `review-queue`).
- Tab mặc định (URL không có `?tab=`) là tab đầu tiên có quyền; với Owner vẫn là Tổng quan. Trang `thiet-lap` cần `event.edit` (khối `setup`); "Tiếp tục thiết lập" ở Tổng quan ẩn khi thiếu quyền đó.
- `orders.view` không có `review_queue.handle`: vẫn thấy số mục, nhãn và dòng Cần xử lý; ẩn link "Mở Cần xử lý" (chi tiết Đơn, danh sách hoàn tiền) và nút "Đã hoàn tay" (cả hai lệnh hoàn cần `review_queue.handle`).
- Dòng chỉ đọc "Tài khoản nhận tiền" ở Cài đặt vẫn hiện cho thành viên khi Sự kiện đã chọn tài khoản riêng (có từ trước); chỉ khối chọn là của Owner.
- Toast "Quyền của bạn ở Sự kiện này vừa thay đổi." chỉ hiện khi memberships tải lại thật sự khác trước; `403 FORBIDDEN_ROLE` mà quyền không đổi thì chỉ có lỗi tại chỗ. `Dialog` mất quyền cũng mở khi thành viên nhận `403 NOT_A_MEMBER` của route cấp BTC, hoặc memberships tải lại không còn BTC này. Tên Sự kiện trong `Dialog`: Sự kiện đang mở nếu nó vừa mất, không thì Sự kiện đầu tiên vừa mất; không xác định được thì "Sự kiện này".
- URL một Sự kiện của BTC mà tài khoản không có gì: shell hiện "Không tìm thấy Sự kiện này." thay cho "Bạn không có quyền xem BTC này." (áp cho mọi tài khoản, kể cả Owner của BTC khác); URL cấp BTC giữ màn cũ.
- Màn xác nhận lời mời: thêm "Vào Sự kiện"; giữ "Mở Màn quét" (có Soát vé) hoặc "Về trang chủ" làm nút phụ để e2e hiện có không đổi kỳ vọng.
- `OwnerOnly` nay chặn cả mục theo quyền cấp Sự kiện ("Cần xử lý", "Quét vé") với câu "Bạn chưa được cấp quyền cho mục này."; mục chỉ Owner giữ câu cũ.
- Stream SSE mở lại khi quyền đổi bằng `key` theo chữ ký tập quyền (`accessSignature`, `eventPermissionsSignature`) trên `StatusBannerStack` và `EventOverviewLive`.
- `EventStatus` chuyển sang `packages/contracts/src/event-status.ts` (vẫn export từ `event.ts`) để `EventMembership` dùng được mà không tạo vòng import với `organizer`.
- API: `realtime.notifyReviewItems(tx, organizationId, eventId | null)` thay ba chỗ gọi `notifyOrganization(…ORG_REVIEW_ITEMS_CHANGED…)`. "Ghép với Đơn" trên mục `unmatched` phát tín hiệu không `eventId` (mục không gắn Đơn lúc khóa; chỉ Owner thấy mục đó). Owner trên luồng Tổng quan vẫn nhận tín hiệu của mọi Sự kiện trong BTC như trước.
- Đăng nhập không `returnTo`: web đọc memberships một lần (không thử lại) rồi mới điều hướng; lỗi thì về trang chủ. Tài khoản chưa đồng ý NĐ 13 vẫn qua màn đồng ý rồi về trang chủ.

- `Dialog` mất quyền quyết theo memberships vừa tải lại, không theo mã lỗi (review, 07/12/2026): BTC không còn, hoặc Sự kiện đang mở không còn được giao → `Dialog`; Sự kiện đang mở vẫn được giao → không `Dialog` (toast nếu tập quyền đổi); tải lại lỗi sau mã thu hồi → `Dialog` câu chung. Lỗi tới trong lúc đang tải lại làm tải lại thêm một lần.
- Sự kiện nháp, người có `event.lifecycle` mà không có `event.edit`: panel "Mở bán" (điều kiện + nút, không có lối sửa theo bước) hiện ở tab Cài đặt, vì trình thiết lập cần `event.edit` (review, 07/12/2026).

**Test thêm ngoài danh sách task:** `apps/web/e2e-fullstack/event-invitation.spec.ts` chạy mục kiểm thủ công trên stack thật (vào Sự kiện, mất "Xem Đơn", bị thu hồi); `apps/web/test/organizer-viewer.test.ts`, `test/scannable-events.test.ts`, `test/checker-view.test.ts`; `apps/api/test/event-access/event-invitations.test.ts` (memberships có trạng thái).

**Chưa làm / còn lệch:**
- `deferred-work.md` chưa cập nhật (mục 10-4 về Màn quét `FORBIDDEN_ROLE`, trạng thái Sự kiện trong memberships, lọc tín hiệu `…/live` đã xong ở story này; mục notice cấp BTC cho thành viên chuyển 10.5).
- Owner có dòng `event_members` ở chính BTC của mình (dữ liệu lệch) sẽ thấy Sự kiện đó trong nhóm "Sự kiện được giao" của switcher; dashboard vẫn coi họ là Owner.
- Kiểm thủ công (07/12/2026): Trên stack local: mời một email bộ "Quản lý Sự kiện", nhận lời mời, đăng nhập lại và thấy vào thẳng Sự kiện với đủ tab trừ "Thành viên"; Owner bỏ quyền "Xem Đơn" thì tab Tổng quan và Đơn biến mất sau thao tác kế tiếp; Owner thu hồi thì hiện `Dialog` mất quyền — đạt. Agent kiểm bằng `pnpm test:e2e:fullstack` sau các bản sửa của review (api, worker, Mailpit thật; 7 qua, 1 bỏ qua có chủ ý): `e2e-fullstack/event-invitation.spec.ts` đi đủ ba bước. Khác mục gốc ở một điểm: người được mời đăng ký trên trang lời mời rồi bấm "Vào Sự kiện", không đăng xuất và đăng nhập lại; nhánh đăng nhập lại tới trang đích chỉ có e2e mock.

## Spec Change Log

## Review Triage Log

Lượt 1 (07/12/2026), ba lớp: blind-hunter (18), edge-case-hunter (8), verification-gap (7 gap + 1 phát hiện khác). Phát hiện trùng giữa các lớp ghi chung một dòng.

| # | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|-----------|---------|------------|-------|
| 1 | Dialog mất quyền mở theo mã lỗi của bất kỳ request nào, không xét memberships vừa tải lại: bị thu hồi ở Sự kiện A chặn luôn trang Sự kiện B; thu hồi rồi khôi phục vẫn bị chặn; tải lại lỗi thì nêu tên Sự kiện bất kỳ; lỗi tới giữa lúc đang tải lại bị bỏ (ba lớp) | medium | Đọc `useEventAccessChanges`: `if (wasRevoked \|\| after === null) setRevoked(...)`, `named = gone[0] ?? open`, `reloading.current` chặn lỗi tới sau. | Patch: quyết định theo memberships sau tải lại; lỗi tới giữa chừng xếp thêm một lần tải. E2e mới. |
| 2 | Thành viên có `event.lifecycle` không có `event.edit` không có chỗ bấm "Mở bán" | medium | Nút chỉ nằm trong trình thiết lập, bị chặn bằng khối `setup`. AC ghi nút có ở "wizard và trang Sự kiện". | Patch: khối mở bán ở tab Cài đặt của Sự kiện nháp cho người có `publish` mà không có `setup`. E2e mới. |
| 3 | Tín hiệu Cần xử lý dùng `eventId` đọc lúc khóa mục: "Ghép với Đơn" phát tín hiệu không có Sự kiện | medium | Subagent xác nhận hành động ghép gắn Đơn cho mục chưa có Đơn. | Patch: đọc Sự kiện sau hành động; test api. |
| 4 | `notifyOrganization` vẫn nhận `org_review_items_changed` | low | Kiểu cho phép; gọi nhầm thành chỉ-Owner. | Patch: thu hẹp kiểu. |
| 5 | Tiêu đề test nói kiểm id chữ hoa nhưng không gửi id chữ hoa | low | Đúng. | Patch: gửi id chữ hoa. |
| 6 | `OrdersTab`, `CheckinOverviewProgress` không có `key` theo chữ ký quyền (hai lớp) | low | `EventOverviewLive` có, hai nơi kia không. | Patch. |
| 7 | Bước tài khoản nhận tiền của wizard dùng `viewerHasOrgPermission` thay khối `payout` | low | Hai nguồn cho một quyết định. | Patch. |
| 8 | "Thử lại" ở màn lỗi không tải lại memberships khi memberships cũ nhưng không lỗi (hai lớp) | low | Đúng ở nút. | Patch + e2e memberships có trạng thái (đi nhánh tự tải lại; nhánh bấm nút chưa có test). |
| 9 | "Sự kiện được giao" lặp hai lần ở `organization-home` của thành viên | low | Đúng. | Patch. |
| 10 | Màn "chưa được cấp quyền" đưa người chỉ có `review_queue.handle` về danh sách Sự kiện | low | Lối vào dùng được của họ là "Cần xử lý". | Patch: dùng `eventEntryOf`. |
| 11 | `EventNotFound` ngoài BTC vẫn ghi "không thuộc BTC này" | low | Đúng. | Patch: câu riêng. |
| 12 | Thiếu test: người chỉ `orders.view` không có nút xử lý | medium | Gap của lớp verification-gap. | Patch: e2e. |
| 13 | Thiếu test: nhánh `scanClosed` của tab Check-in | medium | Gap. | Patch: e2e. |
| 14 | Thiếu test: trang "Quét vé" của thành viên | medium | Gap. | Patch: e2e. |
| 15 | Thiếu test: "Tiếp tục thiết lập" ẩn khi thiếu `event.edit` | low | Gap. | Patch: e2e. |
| 16 | Thiếu test: màn xác nhận lời mời của người chỉ Soát vé | low | Gap. | Patch: e2e. |
| 17 | Thiếu test: nhãn CTA "Vào Sự kiện được giao" ở trang chủ | low | Gap. | Patch: e2e. |
| 18 | Thiếu test: luồng SSE mở lại khi quyền đổi | medium | Gap; cần stack thật và đếm request `/live`. | Hoãn 10-5 (deferred-work). Giá: gỡ `key` không test nào đỏ. |
| 19 | Owner tải dashboard thành hai nhịp (memberships rồi mới `GET /orgs/:id`) | low | Đúng. Gọi song song thì thành viên bắn một `403` tới route chỉ Owner, trái AC "không request nào nhận 403"; memberships được cache giữa các lần chuyển trang. | Bác. |
| 20 | Quyền được cấp thêm và trạng thái Sự kiện không tự cập nhật | low | AC chỉ đòi tải lại khi nhận `403`; tải lại trang thì cập nhật. | Bác. |
| 21 | `ended`, `status` trong memberships là ảnh chụp; ba cách tính "còn quét được" | low | Sai lệch dẫn tới Màn quét hiện màn hết quyền đúng nghĩa. Ca thành viên có `checkin.scan` ở Sự kiện nháp chưa kiểm được. | Bác. |
| 22 | `handledElsewhere` chưa gồm `FORBIDDEN_ROLE`, `EVENT_ACCESS_REVOKED` | low | Sau tải lại quyền, khối gây lỗi bị gỡ khỏi trang; thêm vào danh sách chung sẽ đổi hành vi của Owner ở trang tài khoản nhận tiền. | Bác. |
| 23 | Luồng Tổng quan không còn đẩy tín hiệu Cần xử lý cho người chỉ `orders.view` | low | Lệch có chủ đích, ghi ở Design Notes; đúng AC. | Bác. |
| 24 | Đăng nhập cần đồng ý NĐ 13 không qua trang đích mới; mọi lần đăng nhập mặc định chờ thêm một request memberships | low | Tài khoản được mời đồng ý ngay ở form đăng ký; ca còn lại hiếm. | Bác. |
| 25 | Owner đồng thời là thành viên không có lối tới danh sách Sự kiện được giao ngoài switcher; switcher không đánh dấu mục hiện tại | low | Switcher có nhóm "Sự kiện được giao" đúng AC. | Bác. |
| 26 | Người chỉ Soát vé có một Sự kiện đã kết thúc/nháp luôn bị đưa vào Màn quét hết quyền | low | Đúng; màn đó nói rõ lý do và họ không có đích nào khác. | Bác. |
| 27 | memberships tải lại (không qua 403) làm mất BTC thì không có Dialog | low | Rơi về màn không có quyền hiện có. | Bác. |
| 28 | Sự kiện kết thúc sau khi trang đã render: khối tiến độ nhận 403, không tự chuyển nguồn | low | Tải lại trang thì đúng. | Bác. |
| 29 | Tên `OwnerOnly` gây hiểu nhầm; `Tabs` ở màn thiếu quyền không có `TabsContent`; nền skeleton sau Dialog | low | Không đổi hành vi. | Bác. |

## Design Notes

**Hai thay đổi API duy nhất:** (1) `EventMembership` thêm `status`, `ended`, `startsAt` để trang đích hiện trạng thái mà không gọi thêm route; (2) `org_review_items_changed` mang `eventId` tùy chọn, lọc theo người nhận ở luồng BTC và luồng Tổng quan Sự kiện. Quyền của luồng chụp lúc mở; đổi quyền giữa chừng có hiệu lực ở lần mở lại (web mở lại luồng khi memberships đổi).

**Chế độ thành viên của shell:** URL giữ nguyên (`/btc/:orgId/su-kien/:eventId?tab=`). Thành viên ở `/btc/:orgId` thấy danh sách Sự kiện được giao của BTC đó (API đã lọc). Không có trang riêng cho thành viên ngoài trang đích `/btc`.

**Khối tiến độ ở tab Check-in:** route `GET /checkin/events/:id` cần `checkin.scan` và không đổi (đổi sẽ nới luật hết quyền quét khi Sự kiện kết thúc của AD-14). Người có `orders.view` mà không có `checkin.scan` đọc số check-in từ `GET …/overview` (`checkin`, `ticketTypes`) và luồng `overview/live`.

**Lệch có chủ đích so với `epics.md`:**
- "Dialog của Story 10.2": Story 10.2 chưa làm dialog này (hoãn sang đây); làm mới ở story này.
- `org_review_items_changed` không còn tới người chỉ có `orders.view` trên luồng Tổng quan (đúng AC); nhãn "Cần xử lý" của họ cập nhật ở lần `event_orders_changed` hoặc tải lại kế tiếp.
- Thông báo cấp BTC cho thành viên: Story 10.5.

**Phần của mục hoãn 10-4 không làm ở đây:** mất quyền Owner thật trên đường `/orgs/:o/events/:e…` vẫn hiện "Không tìm thấy Sự kiện" (chỉ xảy ra khi chuyển quyền Owner, Story 10.5).

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: qua.
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/api build && pnpm --filter @tickee/api test` -- expected: xanh.
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm test:e2e` -- expected: xanh.

**Manual checks (if no CLI):**
- Trên stack local: mời một email bộ "Quản lý Sự kiện", nhận lời mời, đăng nhập lại và thấy vào thẳng Sự kiện với đủ tab trừ "Thành viên"; Owner bỏ quyền "Xem Đơn" thì tab Tổng quan và Đơn biến mất sau thao tác kế tiếp; Owner thu hồi thì hiện `Dialog` mất quyền.
