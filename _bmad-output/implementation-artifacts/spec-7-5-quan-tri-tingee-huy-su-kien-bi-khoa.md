---
title: 'Story 7.5: Quản trị Tingee hủy Sự kiện đang bị khóa'
type: 'feature'
created: '2026-12-12'
status: 'done'
route: 'dispatch'
review_loop_iteration: 2
baseline_commit: 'a8a6f95de0b81a6077253f73736c097be9ec202d'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sự kiện lừa đảo bị khóa (Story 7.4) thì ngừng bán, nhưng Vé đã phát vẫn quét xanh ở cổng. Người mua cũng không được báo để đòi lại tiền. Chỉ BTC hủy được Sự kiện, mà lệnh hủy của BTC bị khóa chặn, và BTC lừa đảo cũng sẽ không tự hủy (FR-35, R-1). Ngoài ra, mã `VOIDED` của "vô hiệu Vé" cũ vẫn còn trong contracts và check-in dù không còn đường nào ghi.

**Approach:**
- Thêm `POST /v1/admin/events/:eventId/cancel` gọi `flows.cancelLockedEvent`. Flow này chạy đúng các bước của `flows.cancelEvent` (Story 7.1) trong một transaction, chỉ khác ba điểm:
  - bỏ bước kiểm khóa, nhưng đòi Sự kiện hoặc BTC đang bị khóa;
  - người làm là Quản trị Tingee;
  - ghi thêm một dòng `moderation_log` kèm lý do.
- Sự kiện ghi nhận là do Tingee hủy, để email hủy (kể cả email gửi muộn khi tiền về sau) nói đúng người hủy và hướng dẫn đòi tiền.
- Ở `/admin/bao-cao/:eventId`:
  - nút "Hủy Sự kiện" mở `Dialog` có số liệu xem trước và lý do bắt buộc;
  - BTC bị khóa thì có danh sách Sự kiện còn bán hoặc ẩn;
  - Sự kiện đã hủy thì có nút tải CSV hoàn tiền.
- Gỡ `VOIDED`.

**Quyết định (Mason, 12/12/2026, Sprint Change Proposal D1):** 7.5 dùng lại toàn bộ luồng hủy của 7.1. Bỏ `voidTickets` và `cancel_reason = voided`.

**Quyết định (Mason, 12/12/2026, gate spec):**
1. **Kênh Tingee trong email:** biến env tùy chọn `TINGEE_SUPPORT_CONTACT` (chuỗi đã `trim`, vd. email hoặc hotline hỗ trợ).
   - Có giá trị: câu hướng dẫn kết thúc bằng "liên hệ Tingee: {giá trị}.".
   - Không có: chỉ "liên hệ Tingee.".
   - Production đặt giá trị trước Sự kiện thật đầu tiên.
2. **BTC thấy Tingee đã hủy:**
   - `EventDetail.cancelledByPlatform` (mặc định `false`, để web parse được phản hồi api cũ).
   - Banner hoàn tiền ở trang Sự kiện của BTC, cả banner danger lẫn banner neutral khi `n = 0`, thêm câu "Tingee đã hủy Sự kiện này.".
3. **E7-6:** làm trong spec này hai test của E7-6 có cùng đường chạy với 7.5: tiền về cho Sự kiện vừa hủy vừa khóa, và `POST` "Đã hoàn tay" khi đang khóa. Phần còn lại của E7-6 để lại (Never).
4. **E7-7:** để lại (Never). 7.5 không thêm bản trùng mới.
5. **Cỡ spec:** giữ một spec (26.663 ký tự, trên ngưỡng 24.000).

**Quyết định (Mason, 12/12/2026, review lượt 1, Triage #1):**

6. **Trang Đơn của Người mua** (`/orders/:code`) khi Sự kiện do Tingee hủy, làm trong 7.5:
   - thêm `BuyerOrderView.cancelledByPlatform`, mặc định `false` để web parse được phản hồi của api cũ;
   - câu trạng thái mở bằng "Tingee đã hủy Sự kiện này." thay cho "Sự kiện đã hủy.";
   - còn khoản phải hoàn thì thay "BTC sẽ liên hệ hoàn tiền." bằng "Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới. BTC không phản hồi thì liên hệ Tingee.". Không kèm kênh Tingee, vì chỉ worker đọc `TINGEE_SUPPORT_CONTACT`;
   - các câu khác và khối liên hệ BTC giữ như cũ;
   - Sự kiện do BTC hủy: Trang Đơn giữ nguyên từng chữ.

**Quyết định (Mason, 12/12/2026, review lượt 2, Triage #25):**

7. **Bảng Sự kiện ở thẻ BTC bị khóa hiện cả Sự kiện đã hủy**, để Quản trị Tingee luôn mở lại được trang có "Tải CSV hoàn tiền":
   - bảng hiện Sự kiện `published`, `hidden` và `cancelled` của BTC, không có nháp, mới tạo trước;
   - Sự kiện đã hủy (do ai hủy cũng vậy) ghi trạng thái "Đã hủy", tên dẫn tới `/admin/bao-cao/:id`;
   - tiêu đề bảng là "Sự kiện của BTC"; khi rỗng ghi "BTC không có Sự kiện nào đang bán, ẩn hay đã hủy.".
   Mục "BTC bị khóa thì có danh sách Sự kiện còn bán hoặc ẩn" ở Approach hiểu theo quyết định này.

## Boundaries & Constraints

**Always:**
- Ba route mới nằm dưới `/v1/admin`, mang `@RequirePlatformAdmin()` và chịu giới hạn IP của `AdminModule` (middleware khớp theo đường dẫn), như `flows/moderation.controller.ts`:
  - `POST /v1/admin/events/:eventId/cancel`;
  - `GET …/events/:eventId/cancel-preview`;
  - `GET …/organizations/:orgId/events`.
- Route CSV `GET /v1/admin/events/:eventId/refunds/export` cũng theo luật trên.
- Mọi lần đọc chéo BTC ghi một dòng audit `platform_admin.read` qua `platformAdminScope`, trong transaction đọc hoặc trước byte CSV đầu tiên. `GET` trả `cache-control: no-store`.
- Lệnh hủy:
  - bắt buộc `Idempotency-Key` (uuid, không lưu), kiểm trước body;
  - body `{ reason }` theo luật lý do của khóa (`trim`, `LOCK_REASON_MIN`–`LOCK_REASON_MAX`); sai thì `400 VALIDATION_FAILED`.
- Thứ tự kiểm, dưới khóa dòng Sự kiện `FOR UPDATE`:
  1. id sai dạng, không có, hoặc Sự kiện nháp → `404 EVENT_NOT_FOUND`;
  2. đã `cancelled` → `409 EVENT_STATUS_CONFLICT`, kể cả khi đang khóa (gọi lặp sau khi đã hủy);
  3. cả Sự kiện lẫn BTC đều không bị khóa → `409 EVENT_NOT_LOCKED` (mã mới). Kiểm khóa BTC dùng chung helper với `event/write-guard.ts`, không viết bản thứ sáu.
- Sự kiện `published` hoặc `hidden`, kể cả đã quá `effective_end_at`, thì hủy được.
- Một transaction làm đúng các bước 1–9 của `cancelEvent`: Sự kiện → `cancelled` + `cancelled_at`, Đơn, Vé, job gốc `ordering.event-cancelled`, `order_changed`/`event_orders_changed`, `event_checkins_changed`, `org_review_items_changed`, revalidate `/e/{slug}`.
  - Thêm cờ "Tingee hủy" trên Sự kiện.
  - Audit `event.cancelled`: actor là Quản trị Tingee, `organizationId` là BTC của Sự kiện, `changedFields: ['status']`.
  - Một dòng `moderation_log` (`target: event`, `action: cancelled`, lý do, người làm).
  - Phát `org_status_changed` cho BTC để dashboard BTC tải lại Sự kiện.
  - Rollback thì không còn gì.
- Khóa Sự kiện và khóa BTC giữ nguyên sau khi hủy. Lệnh hủy của BTC (`POST /v1/orgs/…/cancel`) vẫn bị chặn khi Sự kiện hoặc BTC bị khóa.
- Email `event_cancelled` của Đơn thuộc Sự kiện do Tingee hủy, cả từ job gốc lẫn từ nhánh Sự kiện đã hủy của `markPaid`:
  - nói Tingee đã hủy Sự kiện và Vé không còn dùng được;
  - Đơn có tiền về và còn khoản phải hoàn thì hướng dẫn: liên hệ BTC qua kênh của BTC (giữ khối liên hệ BTC); BTC không phản hồi thì liên hệ Tingee;
  - vẫn idempotent theo Đơn: `buyerEmailJobId` không đổi.
  - Email của Sự kiện do BTC hủy giữ nguyên từng chữ.
- Số liệu xem trước của admin dùng cùng hàm đếm với `cancel-preview` của 7.1: `validTicketCountOfEvent`, `cancelEmailBuyerCountOf`.
- CSV của admin:
  - cùng cột, thứ tự và tên file với CSV hoàn tiền của BTC (`EventRefundsService`);
  - Sự kiện chưa hủy → `409 EVENT_NOT_CANCELLED`; lạ hoặc nháp → `404 EVENT_NOT_FOUND`;
  - không ghi `event_refunds.exported` (actor không phải thành viên BTC).
- Danh sách hoàn tiền, CSV và "Đã hoàn tay" của BTC vẫn chạy khi Sự kiện đã hủy mà đang khóa (Story 7.4-a Quyết định 2).
- Quét hoặc tra tay Vé của Sự kiện bị Tingee hủy ra đỏ `CANCELLED`, như Sự kiện BTC hủy.

**Never:**
- Không email hay thông báo riêng cho BTC khi Tingee hủy. Không tự đóng báo cáo, không tự mở khóa.
- Không cho hủy Sự kiện chưa khóa từ `/admin`. Không thêm lớp xác nhận lại (nhập mật khẩu…) riêng cho lệnh này: thao tác này dùng chung lớp bảo vệ với khóa/mở khóa, và action item E7-4 quyết cho cả khu Quản trị Tingee.
- Không thêm danh sách hoàn tiền dạng trang ở `/admin`, chỉ có CSV.
- Không làm 7.6. Không đồng bộ AD-27 hay AC 7.1–7.4 trong spine và `epics.md` (E7-8).
- Không đổi `ScanInvalidReason.CANCELLED` thành `EVENT_CANCELLED` dù AC 7.5 viết vậy (xem Design Notes).
- `epic-7-retro-e7-6-loi-nho-va-test`, phần ngoài hai test của Quyết định 3, để lại cho lượt E7-6 riêng. Lý do: khác hành vi của 7.5, và một phần chờ Mason quyết số bán theo ngày. Phần để lại gồm:
  - câu chữ web "đã kết thúc", comment 404, badge `refunded`;
  - email tiền về sau hủy không nêu số tiền;
  - Tổng quan đếm Vé đã bán, `lines[].at`, `isLockError`;
  - khóa BTC với Tài khoản Thành viên, `buyer_record`;
  - rollback Sheet, doanh thu.
- `epic-7-retro-e7-7-no-cau-truc` để lại. Lý do: gom năm chỗ kiểm khóa ở `ordering`/`reporting`, hai trục khóa và luật hoàn tiền là refactor chạm file mà 7.5 không cần. 7.5 dùng chung helper kiểm khóa của `write-guard.ts` và các bước hủy của `cancelEvent`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Hủy Sự kiện bị khóa | Sự kiện `published`, `events.locked_*` có; có Đơn `paid`, `pending`, `review`, Vé đã check-in | `200`. Sự kiện `cancelled`, `cancelled_at`, cờ Tingee hủy. Đơn và Vé như 7.1. Có job gốc, audit actor admin, một dòng `moderation_log` `cancelled` kèm lý do, đủ tín hiệu kể cả `org_status_changed`, có revalidate. Khóa giữ nguyên | N/A |
| Chỉ BTC bị khóa | Sự kiện `hidden` không khóa; BTC khóa | Như trên | N/A |
| Không khóa | Cả Sự kiện và BTC không khóa | `409 EVENT_NOT_LOCKED` | Không ghi gì |
| Gọi lặp | Sự kiện đã `cancelled` (do admin hoặc BTC), vẫn khóa | `409 EVENT_STATUS_CONFLICT` | Không thêm nhật ký, audit hay job |
| Nháp hoặc id sai | Sự kiện `draft`, id lạ, id sai dạng | `404 EVENT_NOT_FOUND` | N/A |
| Body hoặc khóa sai | Lý do rỗng hoặc ngoài 5–500 ký tự; thiếu hoặc sai `Idempotency-Key` | `400 VALIDATION_FAILED` | N/A |
| Không đủ quyền | Không có cờ `platform_admin`, hoặc IP ngoài dải | `403 FORBIDDEN_ROLE` / `403 ADMIN_IP_NOT_ALLOWED` | N/A |
| BTC hủy khi khóa | Owner gọi hủy Sự kiện đang khóa hoặc thuộc BTC bị khóa | `409 EVENT_LOCKED` / `409 ORGANIZATION_LOCKED` | Không ghi gì |
| Xem trước | `GET …/cancel-preview`, Sự kiện không nháp | `200 {validTickets, emailBuyers}` + `platform_admin.read` | Nháp hoặc lạ → `404 EVENT_NOT_FOUND` |
| Sự kiện của BTC | `GET …/organizations/:orgId/events` | `200`: Sự kiện `published`/`hidden`/`cancelled` của BTC (Quyết định 7), không nháp, mới tạo trước, mỗi Sự kiện có id, tên, slug, trạng thái, khóa, số Vé `valid` | BTC lạ hoặc sai dạng → `404 NOT_FOUND` |
| CSV admin | Sự kiện đã hủy (do ai cũng được) | File CSV như của BTC + `platform_admin.read` trước byte đầu | Chưa hủy → `409 EVENT_NOT_CANCELLED`; lạ → `404` |
| Email | Job email `event_cancelled` của Đơn có tiền về, Sự kiện do Tingee hủy | Tiêu đề và câu mở nói Tingee đã hủy; Vé hết hiệu lực; hướng dẫn liên hệ BTC rồi Tingee; khối liên hệ BTC | Sự kiện do BTC hủy → email cũ không đổi |
| Tiền về sau khi hủy | IPN cho Đơn `pending` hoặc `expired` của Sự kiện Tingee hủy (còn khóa) | Nhánh `event_cancelled` của `markPaid` (mục Cần xử lý, không phát Vé); email biến thể Tingee | N/A |
| Hoàn tay khi khóa | BTC `POST …/orders/:code/refund` trên Sự kiện đã hủy đang khóa | `200`, Đơn → `refunded` | N/A |
| BTC xem Sự kiện | Owner mở Sự kiện do Tingee hủy / do BTC hủy | `EventDetail.cancelledByPlatform` `true`; banner hoàn tiền có "Tingee đã hủy Sự kiện này." / `false`, banner như cũ | N/A |
| Kênh Tingee | `TINGEE_SUPPORT_CONTACT` có giá trị / trống hoặc không đặt | Email "…liên hệ Tingee: {giá trị}." / "…liên hệ Tingee." | N/A |
| Quét | Vé của Sự kiện Tingee hủy | `invalid CANCELLED` | N/A |
| Trang Đơn | Người mua mở Trang Đơn của Đơn có tiền về, Sự kiện do Tingee hủy, còn khoản phải hoàn | `BuyerOrderView.cancelledByPlatform` `true`; câu "Tingee đã hủy Sự kiện này. Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới. BTC không phản hồi thì liên hệ Tingee." kèm khối liên hệ BTC | Sự kiện do BTC hủy: cờ `false`, câu cũ không đổi |

</frozen-after-approval>

## Code Map

Gốc API là `apps/api/src`; web là `apps/web`; contracts là `packages/contracts/src`.

**Luồng hủy (mẫu, dùng lại):**
- `flows/event-cancel.flow.ts:46-73` `cancelEvent`: chín bước trong `tx` và `eventCancelPreview` `:80-87`. Tách các bước 3–9 thành helper dùng chung cho cả hai flow.
- `flows/event-cancel.controller.ts:38-42`: gọi `ready()` của `PublicPageQueues` và `EventCancelledQueues` trước `tx`.
- `modules/event/event-status.service.ts:90-106` `cancelEventRow`: scope theo BTC qua `orgScope(ctx)`, kiểm khóa ở `:96`. Hằng `CANCELLABLE` và `statusConflict` có sẵn trong file. Thêm `cancelLockedEventRow(tx, eventId)`: không có scope BTC, chạy theo thứ tự kiểm ở Always, đặt cờ trong cùng `UPDATE`.
- `modules/event/write-guard.ts:40-46` `assertEventUnlocked`: tách một hàm đọc khóa, dạng boolean hoặc `{eventLocked, organizationLocked}`, để cả hai đường dùng chung.
- `modules/event/sale-rules.ts` `organizationLocked`.
- Mã lỗi mới `EVENT_NOT_LOCKED`: thêm vào `contracts/errors.ts` (cạnh `EVENT_LOCKED`, khoảng dòng 248) và `DEFAULT_STATUS` ở `platform/http/app-error.ts:69`.

**Khóa và nhật ký:**
- `flows/moderation.controller.ts`: khuôn cho controller admin mới. `idempotencyKeyOf`, `parseRequest(LockRequest)`, `no-store`.
- `flows/moderation.flow.ts`: `appendModerationLog`, `notifyOrganization(ORG_STATUS_CHANGED)`.
- `modules/admin/schema.ts:85-107` `moderation_log`: `MODERATION_ACTIONS` và CHECK `moderation_log_action_check` ở `:101` cần thêm `cancelled`.
- `contracts/moderation.ts:47-53` `ModerationAction`. `ModerationLogEntry` sẽ hiện dòng hủy, vì `eventReportGroupDetail` (`modules/admin/event-reports-admin.service.ts:127-205`) đã lọc theo `target='event'`.
- `modules/event/event-moderation.ts:67` `moderatedEventsOf`.
- `platform/access/platform-admin-scope.ts:19-32`.
- `platform/audit/audit.ts:136-140`: sửa chú thích `event.cancelled` (có thể là Quản trị Tingee).
- `flows/flows.module.ts`, `flows/index.ts`.

**Cờ "Tingee hủy" và email:**
- `modules/event/schema.ts`: thêm `cancelledByPlatform boolean NOT NULL DEFAULT false`, cạnh `cancelled_at` (CHECK `events_cancelled_at_check`). CHECK mới: cờ chỉ `true` khi `status = 'cancelled'`.
- Migration mới nhất là `drizzle/0064_*`. Tạo `0065_*` bằng `pnpm db:generate`, trong đó sửa cả CHECK của `moderation_log`. Xem `platform/db/grants.ts` (`UPDATE_PROTECTED_COLUMNS`).
- `modules/event/public-event.ts:198` `ticketEventById` (`TicketEventRef`): thêm `cancelledByPlatform`.
- `modules/ordering/buyer-email-jobs.ts:186-206`: nhánh `EVENT_CANCELLED` truyền cờ đó.
- `modules/ordering/buyer-email.ts:273-318`: `buildEventCancelledEmail`, các hằng `EVENT_CANCELLED_*`, `refundNote`. Thêm biến thể Tingee. Email cũ phải giữ nguyên từng chữ.
- `modules/ordering/event-cancelled-jobs.ts`: fan-out không đổi.
- `modules/ordering/mark-paid.ts` (nhánh Sự kiện đã hủy): không đổi, chỉ thêm test.

**Đọc cho admin:**
- `modules/ticketing/event-cancel.ts:44` `validTicketCountOfEvent(db, {organizationId}, eventId)`. Thêm hàm đếm theo nhiều Sự kiện cho danh sách của BTC.
- `modules/ordering/event-cancel.ts:102` `cancelEmailBuyerCountOf`.
- `modules/event/public-event.ts:132` `saleEventsOfOrganization`, hoặc một read model mới lấy Sự kiện `published`/`hidden` của BTC, đọc qua `PlatformAdminReader`.
- CSV:
  - `modules/reporting/event-refunds.service.ts:91-175`: `cancelledEvent`, `exportCsv`, `csvChunks`; đổi để nhận scope BTC đã biết mà không cần `AccessContext` của thành viên.
  - `modules/reporting/event-refunds.controller.ts`, `csv-response.ts` (`sendCsv`).
  - `modules/event/ticket-type.service.ts:83` `eventStateOfOrganization`.
  - Controller admin mới nằm trong `reporting` và đăng ký ở `reporting.module.ts`.
- `module-graph.cjs`: không cần cạnh mới (`reporting` đã đọc `event`; `flows` gọi mọi mô-đun).

**Contracts:**
- `contracts/admin.ts:133-160`: thêm đường dẫn API mới (hủy, xem trước, Sự kiện của BTC, CSV).
- `contracts/moderation.ts`: request hủy (dùng lại `LockRequest`), `AdminOrganizationEvent` và danh sách.
- `contracts/event.ts`: `EventCancelPreview` dùng lại; thêm `EventDetail.cancelledByPlatform` (mặc định `false`) theo Quyết định 2. `modules/event/event.service.ts:67` `detailOf`.
- Config: `platform/config/config.schema.ts` (khuôn biến tùy chọn; `WEB_ORIGIN` `:312`), `.env.example` ở gốc repo. Banner BTC: `apps/web/lib/reporting/refunds.ts:70-90` (`refundsPendingTitle`, banner theo `summary`), `app/(dashboard)/btc/[orgId]/su-kien/[eventId]/refund-section.tsx:136`, `event-overview.tsx:370`.

**Gỡ `VOIDED`:**
- `contracts/checkin.ts:193,203` (`ScanInvalidReason.VOIDED` và chú thích), `contracts/event-orders.ts:259-262` (`EventOrderTicketCancelReason.VOIDED`).
- `modules/ticketing/schema.ts:14` `TICKET_CANCEL_REASON.VOIDED`, `modules/ticketing/check-in.ts:72,139`, chú thích `ticketing/event-cancel.ts:21`.
- Web: `lib/checkin/scan-view.ts:40`.
- Test đang dùng: `packages/contracts/test/checkin.test.ts:128`; `apps/web/test/scan-view.test.ts:67`; `apps/web/e2e/event-orders.spec.ts:187`; api `test/checkin/{scan,lookup,checkin-live}.test.ts`, `test/reporting/{event-overview,event-orders-export}.test.ts`, `test/event/event-cancel.test.ts`, `test/ticketing/shared-tickets.test.ts`. Thay bằng `event_cancelled` hoặc bỏ ca `VOIDED`. `contracts/test/review-queue.test.ts:153` vẫn đúng: `voided` không hợp lệ.

**Trang Đơn của Người mua (Quyết định 6):**
- `contracts/order.ts:469-503` `BuyerOrderView`: thêm `cancelledByPlatform: z.boolean().default(false)` cạnh `refundRecorded`, kèm chú thích (khuôn `EventDetail.cancelledByPlatform`).
- `modules/ordering/order-view.ts:25-85`: đọc Sự kiện qua `saleEventById` (`modules/event/public-event.ts:145-161`, `SaleEventRef = PublicEventRef & { ended }`). Thêm `cancelledByPlatform` vào `SaleEventRef` và `SELECT` của `saleEventById`; đừng thêm vào `PublicEventRef` hay `refColumns`, vì nhiều nơi khác dùng chung. Trả cờ chỉ khi Sự kiện `cancelled`, còn lại `false`.
- Web `lib/order/status-copy.ts:21-58`: `eventCancelledText` nhận thêm `cancelledByPlatform` (tùy chọn, mặc định `false`). Thêm hằng cho câu mở "Tingee đã hủy Sự kiện này." và câu hướng dẫn, dùng ở cả hai chỗ trong `app/(buyer)/orders/[code]/order-view.tsx:127,159` (truyền `order`). Khối `OrganizerContact` đã nằm ngay dưới banner (`:128`).
- Test: `apps/web/test/status-copy.test.ts` (biến thể Tingee; BTC hủy giữ nguyên); api: đọc Trang Đơn qua `viewOrder` như `test/event/event-cancel.test.ts:366` sau khi admin hủy, trong `test/admin/locked-event-cancel.test.ts`; Sự kiện do BTC hủy trả `false`. Fixture e2e của `BuyerOrderView` không cần sửa (mặc định `false`).

**Web admin:**
- `app/(admin)/admin/bao-cao/[eventId]/event-report-detail.tsx`:
  - `OpenDialog` `:57`; khóa idempotency, mutation và xử lý lỗi `:213-290`;
  - thẻ Sự kiện `:415-436`, thẻ BTC `:437-460`, `Card`, `Row`, `LogTable`.
- `moderation-dialogs.tsx`: `ReasonField`, `retryAction`, khuôn `LockDialog`.
- `lib/admin/moderation.ts`: query key `:51-55`, `postModeration` `:98`, `isSettledModerationError` `:122`, `lockReasonError`, `MODERATION_ACTION_LABEL` `:197` (thêm `cancelled`), `EVENT_STATUS_LABEL` `:176`. `lib/admin/api.ts`.
- Câu hậu quả của 7.1-b để làm mẫu: `app/(dashboard)/btc/[orgId]/su-kien/[eventId]/cancel-event-section.tsx:42-62`.
- Tải CSV có cookie: `lib/reporting/refunds.ts:134`.
- `components/tickee/confirm-dialog.tsx`, `status-badge.tsx`, `components/ui/table.tsx`.
- `components/tickee/status-banner-stack.tsx:117-152`: `org_status_changed` đã làm mới chi tiết và danh sách Sự kiện của BTC.

**Test:**
- `test/admin/platform-admin.ts` (`signUpPlatformAdmin`), `test/admin/moderation.test.ts` (dựng khóa, `auditRows`).
- `test/admin/admin-ip.test.ts:71-85`: `ADMIN_LISTS`, `LOCK_ROUTES`; thêm route mới.
- `test/event/event-cancel.test.ts` (khuôn assert các bước hủy và email), `test/reporting/` (CSV hoàn tiền).
- Web: `apps/web/test/admin-moderation.test.ts`, e2e `apps/web/e2e/admin-*.spec.ts` + `e2e/admin-mock.ts`.

**Bảng Sự kiện của BTC có Sự kiện đã hủy (Quyết định 7):**
- api: `modules/event/event-moderation.ts:85-93` `cancellableEventsOfOrganization` (lọc `inArray(events.status, ['published', 'hidden'])`, xuất ở `modules/event/index.ts`); `flows/locked-event-cancel.flow.ts:105-125` `platformAdminOrganizationEvents` (dòng 124-125 ánh xạ "không `hidden` thì `published`"); `validTicketCountsOfEvents` giữ nguyên (Sự kiện đã hủy có 0 Vé `valid`).
- contracts: `moderation.ts:234-260` (`ModeratedOrganizationEventStatus`, `ModeratedOrganizationEvent`, `ModeratedOrganizationEventList`); chú thích `admin.ts:176`.
- web: `lib/admin/moderation.ts:358-359` (`ORGANIZATION_EVENTS_TITLE`, `ORGANIZATION_EVENTS_EMPTY`); `EVENT_STATUS_LABEL` (`moderation.ts:263`) đã có `cancelled: 'Đã hủy'`; `organization-events.tsx:50,72,111`.
- e2e: `e2e/admin-mock.ts:185,229-…` (route `organizationEventsKey`), `e2e/admin-event-cancel.spec.ts:222-263` (ca "hủy hết → câu rỗng" phải đổi).
- Không đổi: nút "Hủy Sự kiện" và lệnh hủy (vẫn chỉ Sự kiện `published`/`hidden`); `listEventReportGroups`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/{errors,moderation,admin,checkin,event-orders}.ts` -- `EVENT_NOT_LOCKED`, `ModerationAction.CANCELLED`, request và kết quả hủy, `AdminOrganizationEvent[]`, đường dẫn mới; gỡ `VOIDED` -- hợp đồng dùng chung cho api và web.
- [x] `apps/api/src/modules/event/{schema,event-status.service,write-guard,public-event,index}.ts`, `modules/admin/schema.ts`, `drizzle/0065_*.sql`, `platform/db/grants.ts` -- cờ `cancelled_by_platform` kèm CHECK; `moderation_log` nhận `cancelled`; `cancelLockedEventRow`; helper đọc khóa dùng chung; `TicketEventRef.cancelledByPlatform`; read model Sự kiện `published`/`hidden` của một BTC.
- [x] `apps/api/src/flows/{event-cancel.flow,locked-event-cancel.flow,locked-event-cancel.controller,flows.module,index}.ts`, `platform/http/app-error.ts`, `platform/audit/audit.ts` -- tách bước dùng chung; `cancelLockedEvent`; xem trước của admin; danh sách Sự kiện của BTC kèm số Vé `valid` -- theo Always.
- [x] `apps/api/src/modules/ticketing/{schema,check-in,event-cancel,index}.ts` -- gỡ `VOIDED`; đếm Vé `valid` theo nhiều Sự kiện.
- [x] `apps/api/src/platform/config/config.schema.ts`, `.env.example`, `apps/api/src/modules/ordering/{buyer-email,buyer-email-jobs}.ts` (cùng nơi dựng `BuyerEmailSender` truyền `webOrigin`) -- `TINGEE_SUPPORT_CONTACT` tùy chọn; email biến thể Tingee (Quyết định 1).
- [x] `apps/api/src/modules/reporting/{event-refunds.service,admin-event-refunds.controller,reporting.module}.ts` -- CSV cho admin dùng chung luồng xuất, audit `platform_admin.read`.
- [x] `apps/web/lib/admin/moderation.ts`, `app/(admin)/admin/bao-cao/[eventId]/{event-report-detail,moderation-dialogs}.tsx` (thêm file con nếu `event-report-detail.tsx` vượt khoảng 600 dòng) -- nút "Hủy Sự kiện" (destructive) chỉ khi Sự kiện `published`/`hidden` và (Sự kiện hoặc BTC) bị khóa; `Dialog` gồm:
  - tải xem trước, có trạng thái đang tải và lỗi kèm "Thử lại";
  - các câu: "Mọi Vé ({n}) sẽ bị hủy, kể cả Vé đã check-in.", "Email gửi tới {m} Người mua, báo Tingee đã hủy và cách đòi lại tiền.", "Không hoàn tác được. Sự kiện vẫn giữ khóa.";
  - lý do bắt buộc; nút "Hủy Sự kiện"; idempotency như khóa.

  Thành công thì toast và làm mới chi tiết, danh sách nhóm, danh sách Sự kiện của BTC. Nhận `409 EVENT_STATUS_CONFLICT`/`EVENT_NOT_LOCKED` thì coi là đã dứt khoát: đóng `Dialog` và tải lại. Ngoài ra:
  - thẻ BTC khi BTC bị khóa (lượt 3 đổi theo Quyết định 7): bảng Sự kiện còn bán hoặc ẩn (tên dẫn tới `/admin/bao-cao/:id`, trạng thái, số Vé `valid`, khóa); rỗng thì "Không còn Sự kiện nào đang bán hay ẩn.";
  - Sự kiện `cancelled`: nút "Tải CSV hoàn tiền";
  - nhật ký có nhãn "Hủy Sự kiện";
  - gỡ `VOIDED` khỏi `lib/checkin/scan-view.ts`.
- [x] (Quyết định 2) `packages/contracts/src/event.ts`, `apps/api/src/modules/event/event.service.ts`, `apps/web/lib/reporting/refunds.ts`, `app/(dashboard)/btc/[orgId]/su-kien/[eventId]/refund-section.tsx` -- câu "Tingee đã hủy Sự kiện này.".
- [x] `apps/api/test/admin/locked-event-cancel.test.ts` (mới), `test/admin/admin-ip.test.ts`, `test/event/event-cancel.test.ts`, test email (`buyer-email`), test CSV hoàn tiền, test sửa vì gỡ `VOIDED`, `packages/contracts/test`, `apps/web/test` (nhãn, câu hậu quả, điều kiện hiện nút), e2e `apps/web/e2e/admin-event-cancel.spec.ts` (mới) -- phủ mọi dòng I/O Matrix:
  - rollback (lỗi enqueue thì không còn cột, Đơn, Vé, nhật ký, audit);
  - email gửi muộn từ `markPaid` mang biến thể Tingee;
  - route mới có trong `LOCK_ROUTES`;
  - hai test E7-6 (Quyết định 3): tiền về cho Sự kiện vừa hủy vừa khóa (Đơn `pending` và `expired`), `POST` "Đã hoàn tay" khi đang khóa;
  - `TINGEE_SUPPORT_CONTACT` có và không có giá trị; `EventDetail.cancelledByPlatform` và câu ở banner (web test và e2e).

**Lượt 2 (sau review lượt 1):** mọi task `[x]` ở trên đã có trong cây làm việc (chưa commit), không làm lại. Chỉ làm các task `[ ]` dưới đây, trên code hiện có.

- [x] (Quyết định 6) `packages/contracts/src/order.ts`, `apps/api/src/modules/event/public-event.ts` (`SaleEventRef`, `saleEventById`), `apps/api/src/modules/ordering/order-view.ts`, `apps/web/lib/order/status-copy.ts`, `apps/web/app/(buyer)/orders/[code]/order-view.tsx` -- `BuyerOrderView.cancelledByPlatform` và câu Trang Đơn biến thể Tingee (xem Code Map "Trang Đơn của Người mua"). Test: `apps/web/test/status-copy.test.ts`; trong `apps/api/test/admin/locked-event-cancel.test.ts`, Trang Đơn sau khi admin hủy có cờ `true`, và Sự kiện do BTC hủy có cờ `false`.
- [x] Bản sửa review lượt 1 (Review Triage Log #2–#7):
  - #2 `apps/api/src/flows/locked-event-cancel.flow.ts`: gọi `appendModerationLog` và `realtime.notifyOrganization(ORG_STATUS_CHANGED)` trước `cancelEventEffects`, để lỗi tiêm ở revalidate (bước cuối) của test rollback thật sự rollback cả nhật ký và tín hiệu BTC. Sửa chú thích flow và chú thích `failingBoss` trong test cho đúng thứ tự.
  - #3 `apps/api/test/admin/locked-event-cancel.test.ts` (ca CSV của admin): kiểm `cache-control: no-store` trên phản hồi 409 và trong vòng 404.
  - #4 `apps/api/src/flows/locked-event-cancel.controller.ts`: đặt `res.setHeader('cache-control', 'no-store')` ở đầu handler `cancel`, trước `idempotencyKeyOf`, để lỗi 400 cũng có header.
  - #5 `apps/web/e2e/admin-mock.ts`: mock lệnh hủy kiểm như api: lý do (400) trước Sự kiện (404); sửa hai chú thích "404 → 400 …" thành "400 → 404 → 409 → 409".
  - #6 `apps/web/lib/admin/moderation.ts`: đưa `adminEventCancelPreviewQueryKey` ra khỏi gốc `ADMIN_QUERY_KEY`, để `refresh()` sau khi hủy không gọi lại `cancel-preview` (thêm một dòng `platform_admin.read`). Sửa chú thích. `Dialog` vẫn tải mới mỗi lần mở (`staleTime: 0`, `gcTime: 0`, `key` đổi mỗi lần mở).
  - #7 `apps/api/test/admin/locked-event-cancel.test.ts:752`: audit `organization_events` đúng 2 dòng (`toHaveLength(2)`), không phải `≥ 2`.

**Lượt 3 (sau review lượt 2):** mọi task `[x]` ở trên đã có trong cây làm việc (chưa commit), không làm lại. Chỉ làm các task `[ ]` dưới đây, trên code hiện có.

- [x] (Quyết định 7) Bảng Sự kiện của BTC có cả Sự kiện đã hủy:
  - `packages/contracts/src/moderation.ts`: `ModeratedOrganizationEventStatus` thêm `CANCELLED`; sửa chú thích của `ModeratedOrganizationEvent`/`ModeratedOrganizationEventList` (`published`/`hidden`/`cancelled`, không nháp).
  - `apps/api/src/modules/event/event-moderation.ts`: `cancellableEventsOfOrganization` lọc thêm `cancelled` và đổi tên cho đúng nghĩa (vd. `moderatedEventsOfOrganization`), sửa `index.ts`.
  - `apps/api/src/flows/locked-event-cancel.flow.ts` `platformAdminOrganizationEvents`: ánh xạ trạng thái đủ ba giá trị, không mặc định về `published` (trạng thái khác thì ném lỗi); sửa chú thích flow, controller và `contracts/admin.ts` (`adminOrganizationEventsApiPath`).
  - Web `lib/admin/moderation.ts`: `ORGANIZATION_EVENTS_TITLE` = "Sự kiện của BTC", `ORGANIZATION_EVENTS_EMPTY` = "BTC không có Sự kiện nào đang bán, ẩn hay đã hủy."; `organization-events.tsx` dùng `EVENT_STATUS_LABEL` (đã có "Đã hủy"), sửa chú thích.
  - Test: `apps/api/test/admin/locked-event-cancel.test.ts` (ca "Sự kiện của BTC": Sự kiện BTC đã hủy có trong danh sách với `cancelled`, `validTickets` 0, nháp không có; sau khi admin hủy, Sự kiện vẫn trong danh sách với `cancelled`); `packages/contracts/test/moderation.test.ts`; `apps/web/test/admin-moderation.test.ts`; e2e `admin-event-cancel.spec.ts` và `e2e/admin-mock.ts` (mock trả cả `cancelled`; ca "hủy hết" giờ thấy hàng "Đã hủy" thay vì câu rỗng; thêm ca rỗng thật).
- [x] Bản sửa review lượt 2 (Review Triage Log #26–#28, #34, #39, #40):
  - #26 `locked-event-cancel.test.ts`, ca "gọi lặp": thêm Sự kiện BTC tự hủy, cả Sự kiện lẫn BTC không bị khóa → `409 EVENT_STATUS_CONFLICT` (`details.status` `cancelled`), không có dòng nhật ký `cancelled`.
  - #27 `locked-event-cancel.test.ts`: kiểm `cache-control: no-store` trên ít nhất một lỗi 400 (thiếu `Idempotency-Key`) và một lỗi 409 của `POST …/cancel`.
  - #28 e2e `admin-event-cancel.spec.ts`: `gate` trả 500 cho `GET /admin/events/:id/refunds/export` → bấm "Tải CSV hoàn tiền" hiện toast "Chưa tải được CSV hoàn tiền. Vui lòng thử lại."; `gate` trả 500 cho `GET /admin/organizations/:id/events` → banner "Chưa tải được Sự kiện của BTC", "Thử lại" (khi hết lỗi) hiện bảng. Theo khuôn ca "xem trước lỗi".
  - #34 `README.md` (bảng biến môi trường, cạnh `OPS_ALERT_EMAILS`, khoảng dòng 876): thêm `TINGEE_SUPPORT_CONTACT`, chỉ worker, tùy chọn, ý nghĩa như `.env.example`; đặt trước Sự kiện thật đầu tiên.
  - #39 `apps/api/src/flows/index.ts`: bỏ `cancelEventEffects` khỏi barrel (chỉ `locked-event-cancel.flow.ts` dùng, import thẳng).
  - #40 `locked-event-cancel.test.ts`, ca "Đã hoàn tay" khi khóa cả Sự kiện lẫn BTC: kiểm kết quả lệnh hủy trả `lock` của Sự kiện (khác `null`).

**Acceptance Criteria:**
- Given Sự kiện `published` của BTC bị khóa, có Đơn `paid` 2 Vé (1 đã check-in) và Người mua đã trả tiền, when Quản trị Tingee hủy qua `/admin`, then quét cả hai Vé ra `invalid CANCELLED`, Đơn có trong danh sách và CSV hoàn tiền của cả BTC lẫn admin, và email của Người mua nói Tingee đã hủy, kèm hướng dẫn liên hệ BTC rồi Tingee.
- Given Sự kiện do BTC tự hủy trước khi bị khóa, when job email chạy, then email giữ nguyên câu chữ của Story 7.1-a.
- Given Quản trị Tingee mở chi tiết một Sự kiện không bị khóa của BTC không bị khóa, then không có nút "Hủy Sự kiện"; gọi thẳng API thì nhận `409 EVENT_NOT_LOCKED`.
- Given Đơn có tiền về của Sự kiện do Quản trị Tingee hủy, còn khoản phải hoàn, when Người mua mở Trang Đơn, then câu trạng thái là "Tingee đã hủy Sự kiện này. Để được hoàn tiền, liên hệ BTC theo thông tin bên dưới. BTC không phản hồi thì liên hệ Tingee.", có khối liên hệ BTC bên dưới. Sự kiện do BTC hủy thì câu như cũ.

## Design Notes

- **Cờ trên `events` thay vì đọc nhật ký:** payload job chỉ có id. Email còn gửi muộn từ `markPaid` khi tiền về sau khi hủy. `ordering` không được đọc `moderation_log` của `admin` (`module-graph.cjs`). Cột của `event`, đọc qua `ticketEventById` mà `ordering` đã gọi, là đường ngắn nhất và không thêm cạnh phụ thuộc.
- **Tên mã khi quét:** 7.1 trả `CANCELLED` cho Vé của Sự kiện đã hủy. AC 7.5 ghi "đỏ `EVENT_CANCELLED` như Story 7.1", nên "như 7.1" là ý chính. Giữ `CANCELLED`; đổi tên sẽ làm vỡ web và test mà không ai thấy khác.
- **Read route ở `flows`:** xem trước của 7.1 đã đặt cạnh lệnh hủy ở `flows`. Admin làm theo, và đặt danh sách Sự kiện của BTC cùng controller, vì nó đọc cả `event` lẫn `ticketing`. CSV ở `reporting`, vì chỉ `reporting` có `EventRefundsService`.
- **Không có trang chi tiết BTC riêng:** "chi tiết BTC" là thẻ BTC trên trang `/admin/bao-cao/:eventId`. Trang này mở được cho Sự kiện không có báo cáo (7.4-a), nên link từ bảng tới từng Sự kiện là đủ để hủy từng cái.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi (cả web, vì contracts đổi).
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm test` -- expected: api, web, contracts Vitest xanh (Postgres của `scripts/dev-env.sh`).
- `pnpm test:e2e` -- expected: Playwright xanh; ca chập chờn theo luật "Test đỏ rồi xanh".

**Manual checks (if no CLI):**
- Trên stack e2e local (`e2e-stack`: api, worker, Tingee fake, Mailpit):
  1. Owner demo tạo Sự kiện có Vé 0đ và một Đơn có Vé.
  2. Quản trị Tingee khóa Sự kiện rồi hủy qua `/admin/bao-cao/:id`: `Dialog` hiện đúng số liệu; sau khi hủy, nhật ký có dòng "Hủy Sự kiện".
  3. Mailpit có email "Tingee đã hủy".
  4. Quét Vé ra đỏ.
  5. Owner thấy Sự kiện "Đã hủy". Lệnh hủy của Owner trên Sự kiện khác đang khóa nhận `409`.
  6. Tải được CSV từ `/admin`.

## Implementation Notes

Lệch tên so với Code Map (không đổi hành vi):
- Controller CSV là `modules/reporting/platform-admin-event-refunds.controller.ts` (`PlatformAdminEventRefundsController`), không phải `admin-event-refunds.controller.ts`. Lý do: ngoài `modules/admin`, guard `test/no-org-admin-role.test.ts` chỉ nhận chữ "admin" khi đi kèm `platform` hoặc là đường dẫn `/admin`.
- Kiểu danh sách Sự kiện của BTC là `ModeratedOrganizationEvent`/`ModeratedOrganizationEventList`, theo họ `ModeratedEvent`/`ModeratedOrganization` của 7.4, không phải `AdminOrganizationEvent`.
- Một vài chú thích đổi "moderation_log" thành "nhật ký khóa", vì test của event-reports đòi chỉ `modules/admin` nhắc tên bảng.
- `platform/db/grants.ts` không đổi: `events` không có trong `UPDATE_PROTECTED_COLUMNS`, nên `tickee_app` ghi được cột mới.

Cách làm:
- `cancelEventEffects` (bước 3–9) tách từ `cancelEvent`, dùng chung cho hai flow. Test hủy của BTC (`test/event/event-cancel.test.ts`) vẫn xanh.
- `eventLockStateOf` trong `write-guard.ts` là chỗ đọc khóa duy nhất cho `assertEventUnlocked` và `cancelLockedEventRow`.
- `csvChunks` của `EventRefundsService` nhận scope `{ organizationId }` thay cho `AccessContext`. CSV của BTC và admin chung một luồng đọc theo lô.
- Web: `organization-events.tsx` mới (bảng Sự kiện của BTC và nút CSV), để `event-report-detail.tsx` còn 557 dòng.
- Migration `0065` dựng lại CHECK `moderation_log_action_check` và thêm hai CHECK mới. Nó phải deploy cùng code: code cũ không ghi `cancelled`, còn code mới cần cột `cancelled_by_platform`.

Kiểm (12/12/2026):
- Subagent triển khai đã chạy:
  - `pnpm typecheck` và `pnpm lint:deps`: sạch;
  - contracts 510/510, web 760/760;
  - api 2.635/2.636, ca đỏ là `review-actions.test.ts`, đã ghi "Gặp lại" ở mục E2-8 của `deferred-work.md`;
  - `pnpm test:e2e` 1.868/1.868.
- Bước kiểm của build đã chạy lại, đều xanh:
  - 11 file test api mới hoặc đã sửa, 284/284;
  - test contracts và web đã sửa, 37/37 và 43/43;
  - Playwright `admin-event-cancel`, `event-refunds`, `event-orders`, `admin-moderation`, 130/130, trên bản build mới hơn mọi file nguồn.
- Chưa làm các bước kiểm tay trên `e2e-stack` (Mailpit, quét Vé thật, tải CSV từ stack đang chạy).

Lượt 2 (12/12/2026, Quyết định 6 và Triage #2–#7):
- Trang Đơn:
  - `SaleEventRef`/`saleEventById` thêm `cancelledByPlatform`. `buyerOrderView` trả cờ chỉ khi Sự kiện `cancelled`.
  - Web có `EVENT_CANCELLED_BY_TINGEE` và `REFUND_CONTACT_TINGEE` trong `lib/order/status-copy.ts`. `eventCancelledText` nhận cờ tùy chọn. `order-view.tsx` đã truyền `order` ở cả hai chỗ, nên chỉ sửa chú thích.
- Thêm ngoài danh sách test của Tasks:
  - test contracts cho `BuyerOrderView.cancelledByPlatform`: vắng → `false`, sai kiểu → từ chối;
  - một ca e2e Trang Đơn biến thể Tingee trong `order-live.spec.ts`;
  - hai assert e2e trong `admin-event-cancel.spec.ts`: không gọi lại `cancel-preview` sau khi hủy và sau `409` đã chốt (giữ #6).
- #5: mock cũng đòi `Idempotency-Key` (uuid) trước lý do, như api.
- Kiểm:
  - `pnpm typecheck`, `pnpm lint:deps`: sạch;
  - api Vitest 2.636/2.636 (cả `locked-event-cancel.test.ts` 18/18), contracts 510/510, web 763/763;
  - Playwright `admin-event-cancel`, `admin-moderation`, `order-live`, `purchase`, `event-refunds`: 272/272, và 12/12 ca `event_cancelled` của `order-live` sau khi thêm ca mới, trên bản build mới hơn mọi file nguồn web;
  - chưa chạy lại toàn bộ `pnpm test:e2e`. Các bước kiểm tay trên `e2e-stack` vẫn chưa làm.
- Bước kiểm của build chạy lại sau lượt 2, đều xanh: typecheck; contracts 510/510; web 763/763; api 405/405 (23 file: `locked-event-cancel`, `event-cancel`, `admin-ip`, `test/ordering`); Playwright `admin-event-cancel`, `order-live`, `admin-moderation` 118/118.

Lượt 3 (12/12/2026, Quyết định 7 và Triage #26–#28, #34, #39, #40):
- Bảng Sự kiện của BTC:
  - `cancellableEventsOfOrganization` đổi tên thành `moderatedEventsOfOrganization`, lọc `published`/`hidden`/`cancelled`.
  - `platformAdminOrganizationEvents` ánh xạ trạng thái qua `organizationEventStatusOf` (`switch` đủ ba giá trị, trạng thái khác thì ném lỗi).
  - Web chỉ đổi hai hằng câu chữ và chú thích; `organization-events.tsx` đã dùng `EVENT_STATUS_LABEL`.
  - Mock e2e trả mọi Sự kiện không nháp của BTC.
- Ca "rỗng thật" ở e2e dùng `handlers` trả `[]`. Từ trang chi tiết, api không thể trả rỗng nữa, vì Sự kiện đang mở luôn không nháp nên luôn có trong bảng.
- #26: ca mới nằm trong ca "gọi lặp" của `locked-event-cancel.test.ts`. #27: `no-store` được kiểm trên 400 thiếu `Idempotency-Key` và 409 gọi lặp.
- #39: chú thích `cancelEventEffects` ghi lý do không xuất ở barrel.
- Sau review của lượt 3:
  - thêm ca e2e mở lại `Dialog` trên cùng Sự kiện: số liệu mới, `cancel-preview` gọi đúng hai lần;
  - bỏ `staleTime: 0`/`gcTime: 0` thì ca này đỏ (đã thử rồi trả lại);
  - sửa chú thích `adminOrganizationEventsQueryKey` và ba chú thích nhật ký trong `event-reports-admin.service.ts` (có dòng hủy).
- Kiểm:
  - `pnpm typecheck`, `pnpm lint:deps`: sạch;
  - `pnpm test`: contracts 510/510, web 763/763, api 2.636/2.636;
  - Playwright `admin-event-cancel`, `admin-moderation`: 60/60, trên bản build web mới hơn mọi file nguồn web;
  - chưa chạy lại toàn bộ `pnpm test:e2e`. Các bước kiểm tay trên `e2e-stack` vẫn chưa làm.

- Bước kiểm của build chạy lại sau lượt 3, đều xanh: typecheck, lint:deps; contracts 510/510; web 763/763; api `test/admin` + `event-cancel` 142/142; Playwright `admin-event-cancel`, `admin-moderation`, `order-live` 124/124 trên bản build mới hơn mọi file nguồn.

- Sau bản sửa review lượt 3 (#45, #46), chạy đủ mục Verification, đều xanh: `pnpm typecheck`, `pnpm lint:deps`; `pnpm test` contracts 510/510, web 763/763, api 2.636/2.636; `pnpm test:e2e` 1.878/1.878.

- Kiểm thủ công hoãn (12/12/2026): sáu bước "Manual checks" trên `e2e-stack` (Mailpit, quét Vé thật, CSV từ `/admin`) → 7.6.

## Spec Change Log

## Review Triage Log

Lượt 1 (12/12/2026). Nguồn: BH = Blind Hunter, EC = Edge Case Hunter, VG = Verification Gap.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | VG, BH | Trang Đơn của Người mua (Sự kiện do Tingee hủy, còn khoản phải hoàn) vẫn ghi "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.", trái với email biến thể Tingee | medium | VG đã kiểm: `web/lib/order/status-copy.ts:29,46-57` (ghi "Cùng câu với email hủy"), `orders/[code]/order-view.tsx:127,159`; `BuyerOrderView` (`contracts/order.ts:469-503`) không có cờ. Sửa cần thêm trường vào hợp đồng và chốt câu chữ; spec chỉ nói email và banner BTC | intent_gap |
| 2 | BH | Test rollback không chạm tới nhật ký khóa và `org_status_changed`: lỗi tiêm ở revalidate, mà flow ghi nhật ký sau bước đó | low | `locked-event-cancel.flow.ts`: `cancelEventEffects` (revalidate cuối) rồi mới `appendModerationLog`, `notifyOrganization`; `expect(cancelLogOf…).toEqual([])` luôn đúng. I/O Matrix đòi rollback cả nhật ký | patch |
| 3 | VG | Không test nào giữ `no-store` trên lỗi JSON 404/409 của CSV admin | low | VG đã kiểm: `platform-admin-event-refunds.controller.ts:32` là chỗ duy nhất đặt header cho lỗi; test `:760-775` chỉ kiểm mã và `content-type` | patch |
| 4 | EC | Lỗi 400 của `POST …/cancel` không có `no-store`, trái chú thích "Mọi phản hồi `no-store`" của controller | low | `locked-event-cancel.controller.ts:50-52`: `setHeader` sau `idempotencyKeyOf` và `parseRequest`. POST không bị cache nên hại nhỏ; sửa bằng một dòng | patch |
| 5 | VG | Mock e2e ghi "như api: 404 → 400 → 409 → 409" nhưng api kiểm 400 trước 404; mock không đòi `Idempotency-Key` | low | `e2e/admin-mock.ts:237,300` so với `locked-event-cancel.controller.ts:50-51` | patch |
| 6 | EC | Sau khi hủy (hoặc 409 đã chốt), `refresh()` chạy khi `Dialog` còn `enabled` nên gọi thêm một `GET cancel-preview`, ghi thêm một dòng `platform_admin.read` | low | `event-report-detail.tsx` `settle()` rồi `refresh()` invalidate `ADMIN_QUERY_KEY`; khóa xem trước nằm dưới gốc đó (`lib/admin/moderation.ts`), observer còn `enabled: open` tới lần render sau. Xảy ra ở mọi lần hủy | patch |
| 7 | BH | Test Sự kiện của BTC kiểm audit `organization_events` bằng `≥ 2` thay vì đúng 2 | low | `locked-event-cancel.test.ts:752`; test gọi đúng hai lần với id hợp lệ, hai id còn lại là 404 với id khác | patch |
| 8 | BH, EC | Biến thể Tingee chỉ nhắc Tingee khi còn khoản phải hoàn: BTC lừa đảo ghi "Đã hoàn tay"/"Bỏ qua" trước khi job email chạy thì email chỉ dẫn về BTC | low | Đúng (`buyer-email.ts` `refundNote` đọc trạng thái lúc gửi). Cần BTC thao tác trong vài giây giữa lúc hủy và lúc job gửi; sửa thêm nhánh và đổi câu chữ đã chốt ở Always | reject |
| 9 | BH | Thử lại sau khi mất phản hồi của lệnh hủy đã thành công nhận `409 EVENT_STATUS_CONFLICT` và toast lỗi | low | Đúng (khóa idempotency không lưu); trang tải lại và hiện "Đã hủy". Cần mất phản hồi sau commit; sửa thêm nhánh xử lý | reject |
| 10 | BH | `TINGEE_SUPPORT_CONTACT` không bắt buộc khi `NODE_ENV=production` | low | Quyết định 1 chọn biến tùy chọn; "đặt trước Sự kiện thật đầu tiên" là bước vận hành. Sửa trái quyết định đã chốt | reject |
| 11 | BH | `lockStateOf` có ba bản; `cancelLockedEvent` dựng `EventLock` bằng tay | low | `flows/moderation.flow.ts:30`, `admin/event-reports-admin.service.ts:40`, `locked-event-cancel.flow.ts:65`: một dòng ánh xạ, lệch khi `LockState` thêm trường. Sửa thêm export mới | reject |
| 12 | BH, EC | `tickets.cancel_reason` không có CHECK; dòng `voided` cũ sẽ làm web không parse được chi tiết Đơn | false | `git grep` ở `a8a6f95`: `voided` chỉ có ở hằng và nhánh đọc của check-in, không code nào từng ghi. Không có dòng cũ | reject |
| 13 | BH, EC | Danh sách Sự kiện của BTC không có giới hạn; `inArray` mọi id | low | Đúng; cần BTC có hàng nghìn Sự kiện đang bán hoặc ẩn (giới hạn 65.535 tham số). Sửa thêm phân trang | reject |
| 14 | BH | Audit `platform_admin.read` mới có `organization_id = null` | low | Giống các đường đọc một Sự kiện của 7.4 (`event-reports-admin.service.ts:215`). Đặt org trước khi kiểm BTC có tồn tại sẽ vướng khóa ngoại; sửa phải đổi thứ tự đọc | reject |
| 15 | BH | `platformAdminOrganizationEvents` đổi trạng thái lạ thành `published`; `cancelLockedEventRow` chỉ chặn `cancelled` trước bước kiểm khóa | false | Truy vấn lọc `published`/`hidden`; trạng thái Sự kiện chỉ có `draft`/`published`/`hidden`/`cancelled`, `draft` đã lọc ở `SELECT`. Không có trạng thái lạ | reject |
| 16 | BH | Xem trước dùng retry mặc định nên lỗi hiện chậm | false | `lib/api/retry.ts`: 4xx không thử lại, mạng/5xx thử lại 2 lần, là chính sách chung của web | reject |
| 17 | BH | Trang admin không cho biết ai đã hủy; "Tải CSV hoàn tiền" hiện cả khi không có khoản nào | low | Nhật ký có dòng "Hủy Sự kiện" khi Tingee hủy; nút CSV theo Tasks (Sự kiện `cancelled`). Sửa thêm trường hợp đồng | reject |
| 18 | BH | Không có test "Bỏ qua" trên Sự kiện Tingee hủy còn khóa | false | `payment/review-actions.ts`: khóa chỉ chặn qua `markPaid` ở "Duyệt tay"/"Ghép"; nhánh chỉ đóng mục không kiểm khóa. Quyết định 3 chỉ đòi hai test | reject |
| 19 | BH | Test rollback không kiểm số job revalidate không đổi | false | Lỗi tiêm chính là lần enqueue revalidate nên không thể có job | reject |
| 20 | EC | BTC được mở khóa đúng lúc Quản trị Tingee hủy: đọc khóa BTC không khóa dòng | false | Lệnh hủy đọc khóa trước khi lệnh mở khóa commit thì thứ tự "hủy rồi mở khóa" là thứ tự tuần tự hợp lệ; mở khóa không đọc gì lệnh hủy ghi. `write-guard.ts` ghi rõ đọc khóa BTC không khóa dòng | reject |
| 21 | EC | BTC không có SĐT và email thì câu "liên hệ BTC theo thông tin bên dưới" không có gì bên dưới | low | Đăng ký BTC bắt buộc SĐT (`contracts/organizer/organization.ts:54`); chỉ BTC cũ có thể thiếu, câu vẫn dẫn tới Tingee. Sửa thêm nhánh | reject |
| 22 | EC | `TINGEE_SUPPORT_CONTACT` kết thúc bằng dấu chấm thì câu có hai dấu chấm | low | Giá trị do vận hành đặt một lần, ví dụ trong `.env.example` là email. Sửa thêm bước chuẩn hóa | reject |
| 23 | EC | Xem trước, danh sách Sự kiện của BTC hay CSV lỗi vì mất cờ, IP ngoài dải: hiện banner/toast thay vì chuyển trang sang trạng thái chặn | low | Đúng; cần mất quyền giữa lúc đang mở trang; banner vẫn hiện câu của api, lần tải lại kế tiếp chuyển trạng thái. Sửa thêm nhánh ở ba chỗ | reject |
| 24 | EC | Flow phát thêm `org_status_changed` dù Intent nói "chỉ khác ba điểm" | false | Always đòi "Phát `org_status_changed` cho BTC"; chú thích flow liệt kê tín hiệu này | reject |

Lượt 2 (12/12/2026, sau Quyết định 6 và bản sửa #2–#7).

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 25 | BH | Sự kiện chưa có báo cáo, hủy từ bảng Sự kiện của BTC, rời bảng (chỉ `published`/`hidden`) và không có trong danh sách nhóm báo cáo: muốn tải lại CSV hoàn tiền thì chỉ còn gõ URL | medium | `cancellableEventsOfOrganization` lọc `published`/`hidden`; `listEventReportGroups` (`admin/event-reports-admin.service.ts:70-90`) đi từ `event_reports`. Theo dõi hoàn tiền của BTC lừa đảo nhiều Sự kiện cần CSV về sau. Sửa phải đổi dòng "Sự kiện của BTC" của I/O Matrix | intent_gap |
| 26 | VG | Không test nào phân biệt thứ tự "đã hủy" trước "không khóa": hai ca `EVENT_STATUS_CONFLICT` đều có khóa | low | VG đã kiểm: `locked-event-cancel.test.ts:634-653`; đảo hai bước kiểm thì mọi test vẫn xanh. Thiếu ca Sự kiện BTC đã hủy, không khóa → `409 EVENT_STATUS_CONFLICT` | patch |
| 27 | VG | `no-store` trên lỗi 400/409 của `POST …/cancel` (bản sửa #4) không có assert | low | VG đã kiểm: lỗi của lệnh hủy chỉ qua `expectError` (mã và trạng thái) | patch |
| 28 | VG, BH | Nhánh lỗi của "Tải CSV hoàn tiền" (toast) và bảng Sự kiện của BTC (banner + "Thử lại") chưa có test | low | VG đã kiểm: `admin-event-cancel.spec.ts` chỉ chạy đường thành công của hai khối; không test nào nhắc `DOWNLOAD_REFUNDS_CSV_ERROR`, `ORGANIZATION_EVENTS_LOAD_ERROR` | patch |
| 29 | BH, EC | Thử lại sau khi mất phản hồi của lệnh hủy đã thành công nhận `409` và toast lỗi | low | carried #9: mã ở `event-report-detail.tsx` vẫn như dòng #9 mô tả | reject |
| 30 | EC | Lệnh hủy nói "idempotency như khóa" mà gọi lặp trả `409` (khóa gọi lặp trả `200`) | false | I/O Matrix (đóng băng): "Gọi lặp → `409 EVENT_STATUS_CONFLICT`"; Always: khóa "uuid, không lưu". "Như khóa" ở Tasks là cách web giữ khóa khi "Thử lại" | reject |
| 31 | BH | Câu `Dialog` "Sự kiện vẫn giữ khóa." sai khi chỉ BTC bị khóa; "cách đòi lại tiền" gồm cả Người mua Đơn 0đ | low | Câu do Tasks chốt từng chữ; khi chỉ BTC bị khóa, Sự kiện vẫn bị chặn ghi qua khóa BTC. Sửa phải đổi câu chữ của spec | reject |
| 32 | BH, EC | BTC không có SĐT và email: email và Trang Đơn vẫn bảo "liên hệ BTC theo thông tin bên dưới" | low | carried #21 cho email; Trang Đơn (`status-copy.ts` `REFUND_CONTACT_TINGEE`, khối `OrganizerContact`) cùng lý do: đăng ký BTC bắt buộc SĐT, câu vẫn dẫn tới Tingee | reject |
| 33 | BH | `TINGEE_SUPPORT_CONTACT` không bắt buộc khi production | low | carried #10 | reject |
| 34 | BH | README không có `TINGEE_SUPPORT_CONTACT` trong bảng biến môi trường | low | `README.md:861-876` liệt kê `SMTP_URL`, `EMAIL_FROM`, `OPS_ALERT_EMAILS`… của worker; biến mới chỉ có ở `.env.example` | patch |
| 35 | BH | Câu "Tingee đã hủy…" và câu hướng dẫn chép ở nhiều nơi (api, web) không có test đồng bộ | low | Khuôn có sẵn: `status-copy.ts` `REFUND_RECORDED` ghi "Cùng câu với email hủy", không chia sẻ mã. Sửa thêm mô-đun dùng chung | reject |
| 36 | BH | Danh sách Sự kiện của BTC không có giới hạn | low | carried #13 | reject |
| 37 | BH | CSV admin stream dữ liệu Người mua bằng `db.orm` với scope tự dựng, ngoài kiểu `PlatformAdminReader` | low | Đúng; audit `platform_admin.read` ghi trước byte đầu như Always đòi, stream sau transaction đọc như CSV của BTC. Sửa thêm kiểu riêng cho `csvChunks` | reject |
| 38 | BH | Trạng thái lạ bị gán `published` | false | carried #15 | reject |
| 39 | BH | `cancelEventEffects` xuất ở `flows/index.ts` mà không ai dùng qua barrel | low | `grep`: chỉ `locked-event-cancel.flow.ts` dùng, import thẳng `./event-cancel.flow.js`. Barrel lộ một bước bỏ qua khóa dòng và kiểm trạng thái | patch |
| 40 | BH | Không test trả về `lock` khi cả Sự kiện lẫn BTC bị khóa; không test gửi lại cùng `Idempotency-Key` | low | Ca "Đã hoàn tay" khóa cả hai mà bỏ kết quả: thêm một assert. Phần gửi lại cùng khóa: false, khóa không lưu và ca "gọi lặp" đã giữ `409` | patch |
| 41 | BH | Mock e2e không sắp Sự kiện của BTC mới tạo trước | false | Thứ tự do api quyết, test api giữ (`locked-event-cancel.test.ts`, ca "Sự kiện của BTC"); web hiện theo thứ tự nhận | reject |
| 42 | BH | Banner neutral `n = 0` đóng được nên BTC mất dấu "Tingee đã hủy" | low | Quyết định 2 đặt câu ở banner, cả neutral; đóng chỉ theo `sessionStorage`, phiên sau hiện lại. Sửa phải đổi Quyết định 2 | reject |
| 43 | BH | Trang công khai `/e/{slug}` không nói Tingee hủy | low | Trang ghi "Sự kiện đã hủy", đúng và không hứa hoàn tiền; Người mua nhận hướng dẫn qua email và Trang Đơn. Sửa thêm trường hợp đồng công khai | reject |
| 44 | EC | Lỗi mất cờ/IP ở xem trước, bảng Sự kiện của BTC, CSV hiện banner/toast thay vì trạng thái chặn | low | carried #23 | reject |

Lượt 3 (12/12/2026, sau Quyết định 7 và bản sửa #26–#28, #34, #39, #40).

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 45 | VG | Không test nào mở lại `Dialog` hủy trên cùng Sự kiện để thấy xem trước tải mới | low | VG đã kiểm: mọi ca e2e mở `Dialog` tối đa một lần mỗi Sự kiện; bỏ `staleTime: 0`/`gcTime: 0` thì mọi test vẫn xanh (mặc định 30 giây ở `providers.tsx:41`). Sau bản sửa #6, tải mới chỉ còn dựa vào hai cấu hình đó và `key` | patch |
| 46 | BH, VG | Chú thích cũ: `adminOrganizationEventsQueryKey` (`lib/admin/moderation.ts:79`) còn ghi `published`/`hidden`; `event-reports-admin.service.ts:124,236,239` ghi "nhật ký khóa/mở khóa" dù nhật ký giờ có dòng hủy | low | Đọc tận nơi: đúng như mô tả | patch |
| 47 | BH, EC | Thử lại sau khi mất phản hồi của lệnh hủy đã thành công → `409` và toast lỗi | low | carried #9 | reject |
| 48 | BH, EC | BTC bấm "Đã hoàn tay"/"Bỏ qua" thì mất câu dẫn tới Tingee | low | carried #8 | reject |
| 49 | BH, EC | BTC không có SĐT và email: câu "theo thông tin bên dưới" không có gì bên dưới | low | carried #21, #32 | reject |
| 50 | BH | Trang Đơn không có kênh hỗ trợ của Tingee | false | Quyết định 6 (đóng băng) chốt "Không kèm kênh Tingee" | reject |
| 51 | BH, EC | `TINGEE_SUPPORT_CONTACT` không bắt buộc khi production; nhận CR/LF; dấu chấm cuối thành hai dấu chấm | low | carried #10, #22, #33; CR/LF: giá trị do vận hành đặt trong env, chưa có cách nào đưa xuống dòng vào | reject |
| 52 | BH | Bỏ `voided` mà không migrate dữ liệu hay thêm CHECK | false | carried #12; `grep "'voided'" apps/api/src`: không còn chỗ nào ghi | reject |
| 53 | BH, EC | BTC được mở khóa đúng lúc admin hủy; không test đồng thời | false | carried #20 | reject |
| 54 | BH | CSV admin đọc ngoài kiểu `PlatformAdminReader` | low | carried #37 | reject |
| 55 | BH, EC | Danh sách Sự kiện của BTC không giới hạn, nay thêm Sự kiện đã hủy | low | carried #13, #36; Quyết định 7 thêm Sự kiện đã hủy, cùng một nhận định | reject |
| 56 | BH | `0065_snapshot.json` không có trong diff, không kiểm được | false | File bị loại khỏi diff review có chủ ý; snapshot có `events_cancelled_by_platform_check` (dòng 1089) và `moderation_log_cancelled_target_check` (dòng 354) | reject |
| 57 | BH | Xem trước không kiểm còn hủy được không (trạng thái, khóa) | low | I/O Matrix (đóng băng) dòng "Xem trước": chỉ `{validTickets, emailBuyers}`; trang cũ thì lúc gửi nhận `409` đã chốt, toast và làm mới (ca e2e "409 đã chốt"). Sửa thêm trường vào hợp đồng | reject |
| 58 | BH | Ca AC 1 dài khoảng 170 dòng trong một `it` | low | Khuôn có sẵn của `test/event/event-cancel.test.ts` (một ca AC theo dõi hết các bước hủy); chỉ là cách viết test | reject |
| 59 | EC | Flow phát thêm `org_status_changed`; nháp trả `404` trong khi BTC hủy nháp trả `409` | false | carried #24; nháp → `404 EVENT_NOT_FOUND` do I/O Matrix (đóng băng) chốt | reject |
