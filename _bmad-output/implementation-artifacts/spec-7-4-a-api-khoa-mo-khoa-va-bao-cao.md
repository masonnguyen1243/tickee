---
title: 'Story 7.4-a: API khóa/mở khóa và mục Báo cáo'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'ea001068b6f5ddc577fbe46c451f96c2c618557a'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 7.3 đã thu báo cáo của Người mua vào `event_reports`, nhưng Quản trị Tingee chưa đọc được báo cáo nào và chưa có cách dừng bán một Sự kiện hay cả BTC đáng ngờ (FR-35, R-1). `organizationLocked()` vẫn là stub luôn `false`, nên mọi nhánh "BTC bị khóa" đã dựng sẵn (bán, chốt link, `markPaid` bước 6, điều kiện mở bán, hàng Cần xử lý) chưa bao giờ chạy thật.

**Approach:** Phần API và contracts của Story 7.4 (7.4-b làm web). Route `/v1/admin/*` cho mục Báo cáo: danh sách nhóm theo Sự kiện, chi tiết (báo cáo, trạng thái khóa, nhật ký), đóng báo cáo. Bốn flow `lockEvent`/`unlockEvent`/`lockOrganization`/`unlockOrganization` ở `flows/` ghi khóa (trục riêng `locked_at`, `locked_by`, `lock_reason` trên `events` và `organizations`, không đổi `status`, AD-27), nhật ký, audit, tín hiệu `org_status_changed` và revalidate trang công khai trong cùng transaction. Sự kiện bị khóa hoặc thuộc BTC bị khóa thì "đóng băng" trước lệnh ghi của BTC. Notice và `EventDetail` mang trạng thái khóa cho web.

**Quyết định (Mason, 29/11/2026):**
1. **Vô hiệu Vé:** 7.4 không có tùy chọn "Vô hiệu Vé đã phát". Story 7.5 thêm tùy chọn vào `Dialog` khóa và thao tác "Vô hiệu Vé" cho Sự kiện đã khóa.
2. **Đóng băng:** Sự kiện bị khóa, hoặc thuộc BTC bị khóa, thì mọi lệnh ghi của BTC lên Sự kiện bị chặn: sửa thông tin, Hạng vé, form mua, giới hạn Đơn, mở bán, Ẩn, Hiện lại, Kết thúc, Hủy. Mã lỗi `409 EVENT_LOCKED` khi Sự kiện bị khóa, `409 ORGANIZATION_LOCKED` khi BTC bị khóa. Khóa BTC chặn cả Sự kiện nháp và tạo Sự kiện mới. Vẫn cho: check-in, tra tay, mời/thu hồi CTV, xem và xuất Đơn, danh sách hoàn tiền, hàng Cần xử lý (thao tác duyệt đã bị chặn bởi `EVENT_LOCKED` có sẵn).
3. **Trạng thái xử lý:** thao tác riêng "Đánh dấu đã xử lý" đóng mọi báo cáo `open` của một Sự kiện, lưu người đóng và thời điểm. Khóa/mở khóa không tự đóng báo cáo. Nhóm "Chờ xử lý" khi còn báo cáo `open` (kèm số), không thì "Đã xử lý"; báo cáo mới mở lại nhóm. Danh sách lọc `pending` (mặc định) hoặc `all`.
4. **Lý do mở khóa:** bắt buộc, cùng luật với lý do khóa; nhật ký có lý do cho cả hai chiều.
5. **E4-10 F3:** dời hạn (note trong `sprint-status.yaml`): thêm lệnh phát tín hiệu realtime không tính là mở rộng `organizer/payout-account.service.ts`. 7.4-a thêm tín hiệu vào file đó, không tách.
6. **Tách spec:** 7.4-a làm API và contracts; 7.4-b làm mục Báo cáo ở `/admin`, banner, nút tắt và e2e.

**Quyết định sau review (Mason, 30/11/2026):**
7. **Notice `EVENT_LOCKED` (Triage #5):** chỉ có cho Sự kiện bị khóa còn bán được nếu mở khóa: chưa `cancelled` và chưa qua `effective_end_at`. Sự kiện đã hủy hay đã kết thúc vẫn giữ khóa và vẫn bị đóng băng, nhưng không chiếm chỗ banner của BTC.

## Boundaries & Constraints

**Always:**
- Route Quản trị Tingee nằm dưới `/v1/admin/*`, mang `@RequirePlatformAdmin()` (guard đã đòi 2FA và step-up trong phiên), qua middleware giới hạn IP của `AdminModule`. Mọi lần đọc dữ liệu chéo BTC đi qua `platformAdminScope` (audit `platform_admin.read`). `GET` trả `cache-control: no-store`.
- Lệnh ghi (khóa, mở khóa, đóng báo cáo) bắt buộc header `Idempotency-Key` (uuid, không lưu, như 4.4/7.3). Gửi lại đúng thao tác khi đối tượng đã ở kết quả đó → `200` trạng thái hiện tại, không ghi thêm nhật ký hay audit, không đổi lý do cũ.
- Lý do khóa và mở khóa: `trim`, 5–500 ký tự.
- Khóa không bao giờ đổi `status`. Mở khóa chỉ đặt ba cột khóa về `NULL`; Sự kiện bán lại nếu `sellability` cho phép. Khóa BTC và khóa Sự kiện độc lập: mở khóa BTC không xóa khóa Sự kiện nào.
- Khóa Sự kiện chỉ nhận Sự kiện không còn nháp (nháp hay id sai → `404 EVENT_NOT_FOUND`); `cancelled` và đã kết thúc vẫn khóa được.
- Khóa chỉ chặn bán (AD-21, AD-28): `sellability` trả `locked`, TX1 trả `409 NOT_ON_SALE {reason: 'locked'}`. Đơn `pending` vẫn được trả tiền và phát Vé; Đơn `expired` có tiền về sau khi khóa → `orphan` `event_locked` (AD-7 bước 6). Vé đã phát vẫn hợp lệ.
- Thứ tự kiểm của lệnh ghi BTC lên Sự kiện: `EVENT_CANCELLED` > `EVENT_LOCKED` > `ORGANIZATION_LOCKED`, kiểm dưới khóa dòng Sự kiện mà lệnh đó đã lấy. `publishReadiness` vẫn có `ORGANIZATION_NOT_LOCKED` (AD-34); khóa Sự kiện không có ở readiness vì Sự kiện nháp không khóa được.
- Nhật ký khóa/mở khóa (ai, lúc nào, lý do) lưu ở bảng append-only mới, vì audit chỉ ghi id và tên trường (AD-18). Audit ghi `event.locked`, `event.unlocked`, `organization.locked`, `organization.unlocked`, `event_report.closed`, `changedFields` là tên cột.
- Khóa/mở khóa phát `org_status_changed` cho BTC và enqueue revalidate trang công khai (khóa BTC: mọi Sự kiện không còn nháp của BTC), bằng chính `tx`. Duyệt/thu hồi Closed Beta và liên kết, hủy liên kết, đặt mặc định, đổi key tài khoản nhận tiền cũng phát `org_status_changed` trong transaction của chúng.
- Notice `ORGANIZATION_LOCKED` (cấp BTC) và `EVENT_LOCKED` (cấp Sự kiện, mỗi Sự kiện bị khóa một notice) mang lý do, đứng đầu `STATUS_NOTICE_PRIORITY`, không đóng được, cho Owner và Admin. Trang công khai và Người mua không bao giờ thấy lý do.
- Quản trị Tingee không thấy email hay tên người báo cáo; mỗi báo cáo chỉ kèm nhãn nhóm IP ngắn suy ra từ `reporter_ip_hmac`. Không route `/v1/orgs/*` nào đọc `event_reports` hay bảng nhật ký.
- Route mới có mặt trong kho route Quản trị Tingee (`test/admin/closed-beta.test.ts`) và danh sách chặn IP (`test/admin/admin-ip.test.ts`).

**Never:**
- Không làm web (7.4-b): mục Báo cáo ở `/admin` (bảng nhóm, bộ lọc, trang chi tiết `/admin/bao-cao/:eventId`, `Dialog` khóa/mở khóa/đóng báo cáo), nội dung hai notice khóa, badge "Bị khóa", nút tắt kèm lý do ở trang Sự kiện và "Tạo Sự kiện", tải lại Sự kiện khi `409 EVENT_LOCKED`/`ORGANIZATION_LOCKED`, e2e. Phần web của mục hoãn "Ẩn / Hiện lại / Kết thúc / sửa Sự kiện chưa xét khóa…" (`deferred-work.md:348`: lý do tắt nút) cũng thuộc 7.4-b.
- Không làm `voidTickets` hay tùy chọn vô hiệu Vé (Quyết định 1, Story 7.5).
- Không đổi `linkBlockOf` (E3-2): tạo link mới khi Sự kiện bị khóa vẫn bị chặn; Đơn đã có link vẫn trả được.
- Không email hay thông báo cho BTC/Người mua khi khóa, mở khóa hay đóng báo cáo (PRD Câu hỏi mở #7). Không thêm kênh "Liên hệ Tingee".
- Không route danh sách BTC/Sự kiện đang khóa ngoài mục Báo cáo: ở 7.4 mọi lần khóa xuất phát từ một nhóm báo cáo. Không phân trang danh sách nhóm (Closed Beta nhỏ).
- Không đổi lệnh tạo báo cáo, giới hạn tốc độ hay thời hạn lưu `reporter_ip_hmac` của 7.3.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Khóa Sự kiện | Admin đã step-up; Sự kiện `published`; lý do hợp lệ | `200` trạng thái khóa; `events.locked_*` có giá trị, `status` giữ nguyên; một dòng nhật ký; audit `event.locked`; `org_status_changed`; revalidate; availability `eventReason: locked`; tạo Đơn → `409 NOT_ON_SALE` `locked` | N/A |
| Khóa lặp | Đối tượng đã khóa | `200` trạng thái hiện tại, lý do cũ giữ nguyên | Không thêm nhật ký/audit |
| Khóa BTC | BTC có Sự kiện `published`, `hidden`, nháp | Mọi Sự kiện không nháp bán `locked`; revalidate từng Sự kiện không nháp; notices có `ORGANIZATION_LOCKED` kèm lý do | N/A |
| Đóng băng | Sự kiện bị khóa / BTC bị khóa; BTC gọi sửa, Hạng vé, form, giới hạn Đơn, mở bán, Ẩn, Hiện lại, Kết thúc, Hủy | `409 EVENT_LOCKED` / `409 ORGANIZATION_LOCKED`, không ghi gì | Sự kiện đã hủy vẫn trả `409 EVENT_CANCELLED` trước |
| BTC khóa tạo Sự kiện | `POST /v1/orgs/:orgId/events` | `409 ORGANIZATION_LOCKED` | N/A |
| BTC khóa vẫn làm việc | Danh sách Đơn, quét check-in, tra tay, mời CTV, xuất CSV, danh sách hoàn tiền | Như khi chưa khóa | N/A |
| Tiền về khi khóa | IPN cho Đơn `pending` / Đơn `expired` (khóa Sự kiện hoặc BTC) | `pending` → `paid` + Vé; `expired` → `orphan` `event_locked`, không bán lại | N/A |
| Mở khóa | Đối tượng đang khóa; lý do hợp lệ | `200`; ba cột khóa `NULL`, `status` như trước; bán lại nếu còn bán được; nhật ký + audit `*.unlocked`; tín hiệu; revalidate | Đối tượng chưa khóa → `200` trạng thái hiện tại |
| Body hoặc khóa sai | Lý do rỗng hoặc ngoài 5–500 ký tự; thiếu/sai `Idempotency-Key` | `400 VALIDATION_FAILED` | N/A |
| Không đủ quyền | Không phải Quản trị Tingee / chưa step-up / IP ngoài dải | `403 FORBIDDEN_ROLE` / `TOTP_REQUIRED` / `403 ADMIN_IP_NOT_ALLOWED` | N/A |
| Không có đối tượng | Sự kiện nháp hoặc id sai; BTC không tồn tại | `404 EVENT_NOT_FOUND` / `404` như route Closed Beta | N/A |
| Danh sách | Chưa có báo cáo / có nhóm | `[]` / nhóm mới nhất trước, lọc `pending` mặc định | N/A |
| Đóng báo cáo | Nhóm có báo cáo `open` | Mọi báo cáo `open` của Sự kiện → `closed` (người đóng, thời điểm); audit; người cũ báo cáo lại được | Không còn báo cáo `open` → `200` hiện tại |
| Rollback | Lỗi sau khi ghi khóa trong cùng tx | Không còn cột khóa, nhật ký, audit, tín hiệu hay job revalidate | N/A |

</frozen-after-approval>

## Code Map

**API** (gốc `apps/api/src`):
- Cột khóa: `modules/event/schema.ts:57-60` (`events.locked_at/locked_by/lock_reason` có từ `drizzle/0010_events.sql:13-15`, không FK); `modules/organizer/schema.ts:7-80` chưa có cột khóa (mẫu trục `paymentServiceStatus/Reason/Since` + CHECK `:76-79`). `platform/db/grants.ts:29-106` (`UPDATE_PROTECTED_COLUMNS`; `event_reports` chỉ `status` ghi được `:96`). Migration mới nhất `drizzle/0041_event_reports.sql`; sinh bằng `pnpm db:generate`.
- Stub: `modules/event/sale-rules.ts:20` `organizationLocked(_db, _scope)` (xuất `event/index.ts:48`). Người gọi: `ordering/sellability.ts:147,179,201`, `ordering/mark-paid.ts:167` (`manualBlockOf`), `:416` (bước 6), `event/publish.service.ts:46`, `reporting/review-queue.service.ts:72,256`. Trùng tên: `organizer/organization-lock.ts:12` `lockOrganization` chỉ là `SELECT … FOR UPDATE` dòng BTC (dùng ở `payout-account.service.ts`); hàm khóa nghiệp vụ đặt tên khác.
- Luật bán đã xét khóa, không đổi: `ordering/sellability.ts:52-59` (`blockingReason`), `:122` `linkBlockOf`; TX1 `ordering/place-order.ts:117-127`; `markPaid` `ordering/mark-paid.ts:164-171,404-427`. Contracts: `sellability.ts:60` (`EventSaleReason.LOCKED`), `order.ts:447`, `payment.ts:52,148`, `publish.ts:19-20` (`ORGANIZATION_NOT_LOCKED`), `errors.ts:248` (`EVENT_LOCKED` 409, `platform/http/app-error.ts:69`; mã mới phải có ở `DEFAULT_STATUS`).
- Lệnh ghi BTC lên Sự kiện (hôm nay chỉ chặn hủy bằng `eventCancelled()` `event/event.service.ts:54`): `applyEventEdit` `:146-161` (gọi từ `flows/event-update.flow.ts`), `updateOrderLimit` `:269-280`, `create` `:199-225`, `lockEventForTicketTypes` `event/ticket-type.service.ts:42-52` (dùng ở `flows/ticket-types.flow.ts:70-76`, `event/form.service.ts:145,178,203,233`), `event/event-status.service.ts:25-41,83-96,125-155` (`Transition`, `notEnded`, `cancelEventRow`, `transition`), `event/publish.service.ts:90-123`. Giữ nguyên: `checkin/checker-invite.service.ts:40-51`, `event/checkin-gate.ts:110-121`, `reporting/event-orders.service.ts:207-226`.
- Mẫu flow: `flows/event-cancel.flow.ts:46-73` + `flows/event-cancel.controller.ts:30-36` (`ready()` queue trước tx); đăng ký `flows/flows.module.ts`, xuất `flows/index.ts`. Mô-đun không gọi `flows` (`.dependency-cruiser.cjs:64-68`).
- Revalidate: `event/public-page-jobs.ts:48` `enqueuePublicPageRevalidation(boss, tx, slug)`, cần `PublicPageQueues.ready()` trước tx. Realtime: `platform/realtime/notify.ts:37` `notifyOrganization`; `ORG_STATUS_CHANGED` `contracts/realtime.ts:35,44`; mẫu phát `organizer/payment-service-flag.ts:119,172`. Chưa phát: `organizer/closed-beta.ts:48` (`changeClosedBetaStatus`), `organizer/payout-account.service.ts:253` (`select`), `:324` (`unlink`), `:369` (`setDefault`), `:436` (`replaceKey`).
- Notices: `reporting/notices.service.ts:199-217` (Closed Beta `:49`, dịch vụ thanh toán `:111`, mẫu notice cấp Sự kiện Sheets `:163`). Contracts `reporting.ts:28-81` (`StatusNoticeCode`), `:86-104` (`STATUS_NOTICE_PRIORITY`, chú thích đã xếp "1 Bị khóa · 2 Đã hủy"), `:120-124` (scope), `:173` (`sortStatusNotices`). Web `apps/web/lib/reporting/status-notices.ts:131` là `Record<StatusNoticeCode,…>`: thêm mã làm web lỗi typecheck, nên 7.4-a thêm luôn nội dung theo UX (7.4-b kiểm bằng e2e).
- Audit: `platform/audit/audit.ts:6-233` (`AuditAction`), `:258` `record`.
- Admin: `modules/admin/admin.module.ts:26,48-75` (controller, middleware IP theo đường dẫn `admin`, `admin/{*path}`), `closed-beta.controller.ts:19-52` (mẫu: `@RequirePlatformAdmin()`, `@PlatformAdminAccess`, `platformAdminScope` ở `platform/access/platform-admin-scope.ts:19-32`, `no-store`), guard `identity/platform-admin.guard.ts:41-72`. `admin/schema.ts:9,26-55` (`event_reports`, `EVENT_REPORT_STATUSES` `open|closed`, chưa có index theo `event_id`), `admin/event-reports.service.ts:73`. `contracts/event-reports.ts:31` (`EVENT_REPORT_REASON_LABEL`), `contracts/admin.ts:10,76-156` (đường dẫn, mẫu schema). Email người khóa: `identity/user-directory.ts:29` `userContacts` (xuất `identity/index.ts:13`); `module-graph.cjs:17` `admin: ['organizer', 'event']` phải thêm `identity`.
- `EventDetail`: `event/event.service.ts:67` `detailOf`, `contracts/event.ts` ~`:211` (chưa có trường khóa).
- Test: `test/admin/platform-admin.ts:9,19` (`signUpPlatformAdmin`, đã step-up), `test/admin/closed-beta.test.ts:92-187` (kho route `ADMIN_ROUTE` `test/organizer/routes.ts:33`, cổng step-up, `auditRows`), `test/admin/admin-ip.test.ts:46-75` (`ADMIN_LISTS`), `test/organizer/isolation.test.ts:248-256`, `test/admin/event-reports.test.ts:523-531` (chỉ `modules/admin/*` và `grants.ts` chạm `event_reports`), `test/reporting/event-orders-export.test.ts:856-861` (D6: chỉ khóa `events.locked_at`).

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/moderation.ts` (mới, xuất ở `index.ts`), `admin.ts`, `errors.ts`, `reporting.ts`, `event.ts` -- `LockRequest {reason}`, `LockState`, mục nhật ký, nhóm báo cáo (danh sách, chi tiết, bộ lọc `pending|all`), đường dẫn `/v1/admin/events/:eventId/lock|unlock`, `/v1/admin/organizations/:orgId/lock|unlock`, `/v1/admin/event-reports[/:eventId[/close]]`; mã `ORGANIZATION_LOCKED`; notice `ORGANIZATION_LOCKED` (`data.reason`) và `EVENT_LOCKED` (`data.eventId/eventName/reason`) đứng đầu ưu tiên; `EventDetail.lock` và `EventDetail.organizationLocked` -- hợp đồng để 7.4-b chỉ chạm web.
- [x] `apps/api/src/modules/organizer/schema.ts`, `modules/admin/schema.ts`, migration `apps/api/drizzle/0042_*.sql`, `platform/db/grants.ts` -- `organizations.locked_at/locked_by/lock_reason` + CHECK cả ba cùng `NULL` hoặc cùng có (CHECK tương tự cho `events`); `event_reports.closed_at/closed_by` + CHECK khớp `status`, index `(event_id, created_at)`; bảng `moderation_log(id, organization_id, event_id NULL, target 'event'|'organization', action 'locked'|'unlocked', reason, actor_user_id, created_at)` chặn UPDATE mọi cột; `event_reports` cho UPDATE `status`, `closed_at`, `closed_by`.
- [x] `apps/api/src/modules/organizer/organization-moderation.ts` (mới), `organizer/index.ts`, `modules/event/event-moderation.ts` (mới), `event/sale-rules.ts`, `event/index.ts` -- đặt/xóa khóa bằng `FOR UPDATE` + compare-and-set, trả trạng thái hiện tại khi đã ở kết quả; read model khóa BTC; `organizationLocked` đọc cột thật; slug mọi Sự kiện không nháp của BTC.
- [x] `apps/api/src/modules/event/{event.service,event-status.service,ticket-type.service,form.service,publish.service}.ts` -- một helper kiểm theo thứ tự Always, gọi ở mọi lệnh ghi của Quyết định 2; `create` → `409 ORGANIZATION_LOCKED`; `detailOf` trả trạng thái khóa.
- [x] `apps/api/src/flows/moderation.flow.ts`, `moderation.controller.ts` (mới), `flows.module.ts`, `flows/index.ts`, `platform/audit/audit.ts`, `platform/http/app-error.ts` -- bốn flow theo Always, ghi nhật ký qua service công khai của `admin`.
- [x] `apps/api/src/modules/admin/event-reports-admin.{service,controller}.ts` (mới), `admin.module.ts`, `admin/index.ts`, `apps/api/module-graph.cjs` -- danh sách nhóm (tên và slug Sự kiện, BTC, số báo cáo, số `open`, lý do kèm số lượng, báo cáo mới nhất, khóa Sự kiện/BTC, trạng thái xử lý); chi tiết (báo cáo có lý do, mô tả, thời điểm, trạng thái, nhãn nhóm IP; khóa hiện tại của Sự kiện và BTC; nhật ký cả hai, mới trước, kèm email Quản trị Tingee); đóng báo cáo (Quyết định 3); service ghi nhật ký cho flow.
- [x] `apps/api/src/modules/reporting/notices.service.ts`, `apps/web/lib/reporting/status-notices.ts`, `apps/web/test/status-notices.test.ts` -- hai notice khóa; nội dung web theo UX: "BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn." / "Sự kiện bị khóa — ngừng nhận Đơn." kèm lý do và chữ "Liên hệ Tingee" (không link).
- [x] `apps/api/src/modules/organizer/closed-beta.ts`, `organizer/payout-account.service.ts` -- `notifyOrganization(tx, ORG_STATUS_CHANGED, orgId)` trong transaction của duyệt/thu hồi, `select`, `unlink`, `setDefault`, `replaceKey` (Quyết định 5).
- [x] `apps/api/test/admin/moderation.test.ts`, `test/admin/event-reports-admin.test.ts` (mới), `test/admin/closed-beta.test.ts`, `test/admin/admin-ip.test.ts`, `test/admin/event-reports.test.ts`, test sẵn có của sellability, `markPaid`, publish, sửa/trạng thái/Hạng vé/form Sự kiện, xuất CSV, notices, Closed Beta, tài khoản nhận tiền -- mọi dòng I/O Matrix; `markPaid` bước 6 với khóa BTC (B7); `ORGANIZATION_NOT_LOCKED` chưa đạt; xuất CSV khi khóa BTC qua cột thật (D6); tín hiệu ở Closed Beta và tài khoản nhận tiền; revalidate cho mọi Sự kiện không nháp; route mới trong kho Quản trị Tingee và `ADMIN_LISTS`; kiểm `event_reports` chỉ chạm từ `modules/admin/*` vẫn đúng.

**Acceptance Criteria:**
- Given Sự kiện `published` có báo cáo, when Quản trị Tingee khóa rồi mở khóa Sự kiện, then trong lúc khóa availability trả `locked` và tạo Đơn bị từ chối, sau khi mở khóa Sự kiện vẫn `published` và bán lại, và chi tiết nhóm có hai dòng nhật ký (email người làm, thời điểm, lý do).
- Given BTC bị khóa có Đơn `expired` nhận tiền muộn, when IPN tới, then Đơn không được bán lại và có mục `orphan` `event_locked`, còn Đơn `pending` khác của BTC vẫn thành `paid` và có Vé.
- Given Owner của BTC bị khóa, when gọi mọi route `/v1/orgs/:orgId/*`, then không phản hồi nào chứa người báo cáo, nội dung báo cáo hay nhật ký khóa; notices chỉ có lý do khóa.

## Spec Change Log

## Review Triage Log

Lượt 1 (30/11/2026). Nguồn: BH = Blind Hunter, EC = Edge Case Hunter, VG = Verification Gap.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | VG, BH | Khóa BTC thật chưa có test ở "Duyệt tay phát Vé"/"Ghép với Đơn" (`manualBlockOf`), lý do chặn ở chi tiết mục và ở ứng viên Ghép | medium | VG đã kiểm: ca "bị khóa" ở `review-actions.test.ts:498,1184` và `review-queue.test.ts:586-592` chỉ khóa `events`; bỏ vế `organizationLocked` thì mọi test vẫn xanh | patch |
| 2 | VG, BH | Khóa BTC thật chưa có test ở "Thử lại" link thanh toán và `GET …/event-sale-status` | medium | VG: `payment-link.test.ts:692`, `event-sale-status.test.ts:191` chỉ khóa `events`; quét AC 3 chỉ kiểm `< 500` | patch |
| 3 | VG | Thứ tự lý do cùng số lượng của nhóm không được assert | low | Test duy nhất (`event-reports-admin.test.ts:198`) có 2 và 1, không hòa | patch |
| 4 | VG | Backfill của migration 0042 không có test | low | Repo không có harness test backfill (0009, 0025, 0040 cũng không); production không có dòng nào cần điền; dựng harness là việc lớn | reject |
| 5 | EC, BH | Sự kiện bị khóa đã hủy hoặc đã kết thúc vẫn có `EVENT_LOCKED` (danger, không đóng được) mãi, chiếm 1 trong 2 chỗ banner | medium | `lockedEventsOfOrganization` (`event/event-moderation.ts:98`) chỉ loại nháp; khối frozen ghi "mỗi Sự kiện bị khóa một notice" | intent_gap → Mason chọn sửa tại chỗ (Quyết định 7) |
| 6 | EC | Backfill giữ khóa của Sự kiện nháp có `locked_at` từ SQL tay | false | Trước 7.4 không đường code nào ghi `locked_at` (chỉ SQL tay ở dev/test); production không có; 7.4 không khóa được nháp | reject |
| 7 | EC | Gửi lại lệnh khóa cùng `Idempotency-Key` sau một lần mở khóa xen giữa thì khóa lại với lý do cũ | low | Đúng về cơ chế, nhưng Always chốt khóa không lưu (như 4.4/7.3); cần client gửi lại đúng sau khi người khác mở khóa; sửa phải thêm bảng lưu khóa | reject |
| 8 | EC | Gửi lại "Đánh dấu đã xử lý" cùng khóa sau khi có báo cáo mới thì đóng cả báo cáo chưa xem | low | Như #7 | reject |
| 9 | EC | `status=all` không giới hạn; trên 65.535 Sự kiện có báo cáo thì vượt giới hạn tham số Postgres | low | Never: không phân trang (Closed Beta nhỏ); con số đó không đạt tới ở Closed Beta | reject |
| 10 | BH | "Hiện lại" không có trong test đóng băng | low | `writeAttempts` (`moderation.test.ts:985`) có Ẩn, Kết thúc, Hủy, mở bán, không có `unhide`; Quyết định 2 nêu tên thao tác này | patch |
| 11 | BH | Danh sách hoàn tiền khi bị khóa chỉ kiểm trên Sự kiện chưa hủy (`409 EVENT_NOT_CANCELLED`) | low | `moderation.test.ts:1003`; ca có nghĩa là Sự kiện đã hủy rồi bị khóa | patch |
| 12 | BH | Spec không chốt BTC bị khóa làm được gì ngoài Sự kiện (tài khoản nhận tiền, key, thành viên) | false | `epic-7-context.md`: "quyền còn lại của BTC bị khóa: mặc định như AC 7.4"; AC 7.4 chỉ chặn tạo và mở bán | reject |
| 13 | BH | Không thấy ai đóng nhóm báo cáo (`closed_by` không trả, không vào nhật ký) | low | Quyết định 3 chỉ đòi lưu; chi tiết theo spec không gồm người đóng; audit `event_report.closed` có người làm | reject |
| 14 | BH | Chi tiết gọi `platformAdminScope` không kèm `organizationId`; id sai dạng vào `target_id` | low | `target_id` là `text` nên không lỗi; tra audit theo id Sự kiện vẫn ra; đặt `organizationId` phải đọc Sự kiện trước cửa scope | reject |
| 15 | BH | `closeEventReports` đọc Sự kiện chéo BTC ngoài `platformAdminScope`; đóng 0 báo cáo không để dấu audit | low | Đúng: `saleEventById` chạy trên `tx` thường (`event-reports-admin.service.ts:209`); Always: mọi lần đọc chéo BTC qua `platformAdminScope` | patch |
| 16 | BH | Các cột id người dùng mới và phụ thuộc `reporter_ip_hmac` không `NULL` (`slice`, `length(6)`) chưa ghi cho 7.6 | low | Mục 7.6 đã có dự định cho `reporter_ip_hmac` thành `NULL`; khi đó chi tiết nhóm sẽ lỗi. Chưa là lỗi | reject (để 7.6 xét, ghi defer `story: 7.6`) |
| 17 | BH | Lý do khóa không khai trong `PII_COLUMNS` | false | Lý do khóa là văn bản của Quản trị Tingee về vi phạm, hiện cho BTC theo Always; grep `lockReason` chỉ thấy ở mô-đun khóa, notices, admin; không đường nào log nó | reject |
| 18 | BH | Trang Sự kiện của BTC đang mở giữ trạng thái khóa cũ (chỉ phát `org_status_changed`) | low | Web thuộc 7.4-b (Quyết định 6); dải banner đã tải lại theo tín hiệu này; `EventDetail` cần tải lại ở 7.4-b | reject (để 7.4-b xét, ghi defer `story: 7.4-b`) |
| 19 | BH | Chú thích `contracts/errors.ts` (`EVENT_LOCKED`) và đầu `event/write-guard.ts` ghi thứ tự chung, lệch với làm rõ 30/11 về mã của Sự kiện đã hủy | low | Đúng | patch |
| 20 | BH | File theo dõi chưa cập nhật (`deferred-work.md`, spine, kiểm thủ công) | false | Việc của bước kết thúc (On Complete), chưa tới | reject |
| 21 | BH | Quét rò của AC 3 không gồm lệnh ghi và trang Người mua | low | grep `lockReason` chỉ ở mô-đun khóa, notices, admin; `PublicEventRef` và `EventDetail` không có lý do | reject |

## Design Notes

- **Nhật ký riêng, không dùng audit:** AD-18 chỉ cho audit giữ id và tên trường, còn UX cần lý do. `moderation_log` thuộc `admin` (chủ của mục Báo cáo); flow ghi qua service công khai của `admin`; audit vẫn ghi đủ bốn action.
- **Controller khóa ở `flows/`:** flow chạm `event`, `organizer`, `admin` và `platform`, mà mô-đun không gọi được `flows`. Middleware IP của `AdminModule` khớp theo đường dẫn nên vẫn áp cho route `/v1/admin/*` nằm ở `FlowsModule`; `admin-ip.test.ts` phải chứng minh.
- **Đua khóa BTC và tiền về:** không khóa dòng `organizations` khi đọc ở TX1/`markPaid`. Đơn tạo hay tiền về ngay trước lúc khóa commit cho kết quả như xảy ra trước khi khóa. Khóa Sự kiện đã tuần tự nhờ khóa dòng Sự kiện.
- **`admin → identity`:** lệch sơ đồ spine (đã có `admin → event` từ 7.3), để hiện email người khóa. Lần đối chiếu spine sau retro gom lại.
- **Nhãn nhóm IP:** 6 ký tự đầu của `reporter_ip_hmac`, chỉ để nhận ra trùng máy; không lộ IP hay danh tính.
- **Ưu tiên notice:** khóa đứng đầu `STATUS_NOTICE_PRIORITY` theo UX (giả định chờ PM, `EXPERIENCE.md:572`). Banner "Đã hủy" của 7.1 không đi qua `notices`.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi (cả web, vì contracts đổi).
- `pnpm lint:deps` -- expected: không vi phạm (sau khi thêm `admin → identity`).
- `pnpm test` -- expected: api, web, contracts Vitest xanh (Postgres của `scripts/dev-env.sh`).
- `pnpm test:e2e` -- expected: Playwright xanh (không hồi quy web); ca chập chờn theo luật "Test đỏ rồi xanh".

**Manual checks (if no CLI):**
- Stack dev local (`pnpm dev` hoặc stack e2e local, BTC demo của seed, Mailpit; bật cờ Quản trị Tingee cho một tài khoản đã bật 2FA bằng `setPlatformAdmin`): gửi một báo cáo cho Sự kiện demo; gọi `GET /v1/admin/event-reports` thấy nhóm; khóa Sự kiện bằng `POST …/lock`, trang công khai hiện "Sự kiện tạm thời không nhận Đơn.", notices của Owner có `EVENT_LOCKED` kèm lý do; khóa BTC, `POST …/events` trả `409 ORGANIZATION_LOCKED`; mở khóa cả hai, Sự kiện bán lại; chi tiết nhóm có bốn dòng nhật ký.

## Implementation Notes

- **Làm rõ dòng "Đóng băng" của I/O Matrix (Mason, 30/11/2026):** "Sự kiện đã hủy vẫn trả … trước" nghĩa là kiểm "đã hủy" trước khóa và giữ mã cũ của 7.1/2.12: sửa thông tin, Hạng vé, form, giới hạn Đơn → `409 EVENT_CANCELLED`; Ẩn, Hiện lại, Kết thúc, Hủy → `409 EVENT_STATUS_CONFLICT`; Mở bán → `409 EVENT_NOT_DRAFT`. Test `moderation.test.ts` › "thứ tự kiểm: Sự kiện đã hủy và bị khóa…" ghim đúng các mã này.
- **Đóng băng:** `event/write-guard.ts` (`assertEventWritable`, `assertEventUnlocked`, `assertOrganizationUnlocked`) gọi ngay sau khóa dòng Sự kiện ở sửa, giới hạn Đơn, Hạng vé/form (`lockEventForTicketTypes`), Ẩn/Hiện lại/Kết thúc, Hủy (`cancelEventRow`), Mở bán; tạo Sự kiện kiểm khóa BTC trong transaction. `eventCancelled` chuyển sang `write-guard.ts` (vẫn xuất ở `event/index.ts`).
- **Khóa:** `event/event-moderation.ts`, `organizer/organization-moderation.ts` (`FOR UPDATE` + compare-and-set; đã ở kết quả → `changed: false`); flow và controller ở `flows/moderation.{flow,controller}.ts`; nhật ký `admin.appendModerationLog`. Đặt/xóa khóa làm `updated_at` của Sự kiện/BTC đổi (hook của Drizzle).
- **Mục Báo cáo:** `admin/event-reports-admin.{service,controller}.ts`; chi tiết của Sự kiện không nháp chưa có báo cáo trả rỗng, `resolved`. "Đánh dấu đã xử lý" ghi một dòng audit `event_report.closed` mỗi báo cáo đóng.
- **Contracts:** `moderation.ts` (mới); `EventDetail.lock` (`{lockedAt}` hoặc `null`, không lý do) và `EventDetail.organizationLocked` có mặc định `null`/`false` để web parse được phản hồi api cũ trong lúc deploy và các mock e2e hiện có.
- **Migration `0042_moderation.sql`:** trước khi thêm CHECK, điền dòng cũ do SQL tay ở dev/test để lại (báo cáo `closed` thiếu người đóng → uuid rỗng, lúc đóng = lúc gửi; Sự kiện có `locked_at` thiếu cột khóa → uuid rỗng, lý do "Khóa trước Story 7.4"); production chưa có dòng nào như vậy.
- **Test sửa theo Quyết định 2:** `publish.test.ts` "khóa Sự kiện không chặn mở bán" thành ca `ORGANIZATION_LOCKED`; `payment-service.test.ts` đếm thêm tín hiệu của duyệt Closed Beta; test cũ đặt `locked_at` bằng SQL nay đặt đủ ba cột.
- **Kiểm chứng (30/11/2026):** `pnpm typecheck` sạch; `pnpm lint:deps` sạch; `pnpm test --force`: api 2.164 (121 file), web 552, contracts 456 xanh. `pnpm test:e2e` (subagent): 1.595 xanh, 1 đỏ `payout-account.spec.ts:752` trên `ios-webkit` (hết hạn), chạy lại cả spec trên WebKit 36/36 xanh; đã ghi "Gặp lại" dưới mục E2-8 trong `deferred-work.md`.
- Quy trình (30/11/2026): intent_gap Triage #5 sửa tại chỗ thay cho revert, Mason chọn.
- **Sau review lượt 1 (patch #1–#3, #10, #11, #15, #19 và Quyết định 7):**
  - `lockedEventsOfOrganization` chỉ trả Sự kiện bị khóa chưa `draft`/`cancelled` và có `effective_end_at` > `now()` của DB; test notices: Sự kiện bị khóa đã hủy, đã kết thúc không có `EVENT_LOCKED`, còn bán thì có.
  - `closeEventReports` mở `platformAdminScope` (`event_report_group`) đầu transaction rồi đọc Sự kiện qua reader đó: mọi lần đóng, kể cả đóng 0 báo cáo, có một dòng `platform_admin.read`.
  - Chú thích `EVENT_LOCKED` (`contracts/errors.ts`) và đầu `event/write-guard.ts` theo làm rõ 30/11 về mã của Sự kiện đã hủy.
  - Test khóa BTC thật (ba cột của `organizations`): "Duyệt tay phát Vé" và "Ghép với Đơn" (`review-actions.test.ts`: `approveBlockedReason`/`blockedReason` `event_locked`, `409 EVENT_LOCKED`), "Thử lại" link thanh toán (`payment-link.test.ts`), `event-sale-status` `reason: 'locked'`; thứ tự lý do hòa theo `EVENT_REPORT_REASONS`; "Hiện lại" bị chặn khi Sự kiện hoặc BTC bị khóa; danh sách và xuất hoàn tiền của Sự kiện đã hủy rồi bị khóa trả `200`.
  - Defer: #16 → 7.6, #18 → 7.4-b.
- **Kiểm chứng sau patch (30/11/2026):** `pnpm typecheck`, `pnpm lint:deps` sạch; `pnpm test --force`: contracts 456, web 552 xanh; api 2.169/2.170, ca đỏ `event-cancel.test.ts:838` chạy lại riêng 3 lần 22/22 xanh (ghi mục E2-8). Subagent chạy riêng `review-actions.test.ts`: đỏ 1 rồi 3 ca, lần 3 xanh 42/42 không sửa gì (ghi mục E2-8). `pnpm test:e2e`: 1.594 xanh, 2 đỏ ở `android-chromium` (`event-image.spec.ts:346`, `public-event-revalidate.spec.ts:17`), chạy lại riêng `--repeat-each=3` 12/12 xanh; ghi "Gặp lại" dưới hai mục E2-8 có sẵn.
- Kiểm thủ công (30/11/2026): "Stack dev local (`pnpm dev` hoặc stack e2e local, BTC demo của seed, Mailpit; bật cờ Quản trị Tingee cho một tài khoản đã bật 2FA bằng `setPlatformAdmin`): gửi một báo cáo cho Sự kiện demo; gọi `GET /v1/admin/event-reports` thấy nhóm; khóa Sự kiện bằng `POST …/lock`, trang công khai hiện "Sự kiện tạm thời không nhận Đơn.", notices của Owner có `EVENT_LOCKED` kèm lý do; khóa BTC, `POST …/events` trả `409 ORGANIZATION_LOCKED`; mở khóa cả hai, Sự kiện bán lại; chi tiết nhóm có bốn dòng nhật ký." — đạt. Agent kiểm trên stack e2e local (`e2e-stack`: api, worker, Tingee fake, DB `tickee_e2e` dựng lại và seed; web `next start` bản build cuối), bằng script HTTP (OTP qua Mailpit; Quản trị Tingee bật 2FA qua xác nhận lại + TOTP rồi đặt cờ `platform_admin` bằng SQL của migrator) và trình duyệt trong app chưa đăng nhập. Kết quả:
  - Owner BTC demo tạo và mở bán Sự kiện có Hạng vé 0đ; Người mua mới gửi báo cáo `scam` → `201 created`; `GET /v1/admin/event-reports` có nhóm `pending`, 1 báo cáo, BTC "BTC Demo".
  - Khóa Sự kiện → `200` kèm lý do; availability `eventReason: locked`; trang `/e/{slug}` hiện "Sự kiện tạm thời không nhận Đơn.", Hạng vé "Không nhận Đơn", không nút mua nào bấm được, không có chữ nào của lý do khóa; notices của Owner có `EVENT_LOCKED` kèm tên Sự kiện và lý do; Owner "Ẩn" → `409 EVENT_LOCKED`.
  - Khóa BTC → `200`; Owner tạo Sự kiện → `409 ORGANIZATION_LOCKED`; notices `ORGANIZATION_LOCKED`, `EVENT_LOCKED`; Owner vẫn xem danh sách Đơn (`200`).
  - Mở khóa BTC rồi Sự kiện (lý do bắt buộc) → availability về `on_sale`, Sự kiện vẫn `published`, `EventDetail.lock` `null`, `organizationLocked` `false`; trang công khai hiện "Còn 50 vé" và "Đăng ký". Chi tiết nhóm có bốn dòng nhật ký mới trước (mở khóa Sự kiện, mở khóa BTC, khóa BTC, khóa Sự kiện), đủ lý do và email Quản trị Tingee; báo cáo vẫn `open`, nhãn nhóm IP 6 ký tự.

