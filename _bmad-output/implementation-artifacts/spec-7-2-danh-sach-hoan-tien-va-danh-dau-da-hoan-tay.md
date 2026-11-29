---
title: 'Story 7.2: Danh sách hoàn tiền và đánh dấu "Đã hoàn tay"'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '19b6e8a30e7103d436767069c5a6f7b5340b53eb'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-7-1-a-api-huy-su-kien.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau khi hủy Sự kiện (7.1), BTC không có chỗ nào thấy ai đã trả bao nhiêu, không xuất được danh sách để tự chuyển trả, và không đánh dấu được Đơn đã hoàn: Đơn `cancelled`(`event_cancelled`) có `paid_amount` không có đường sang `refunded`. Tổng quan về 0 doanh thu mà không nhắc gì (FR-33, AD-28, UX-DR40).

**Approach:** `reporting` đọc danh sách hoàn tiền động theo AD-28 (phần 1 Đơn có `paid_amount` > 0 chưa `refunded`; phần 2 mục Cần xử lý `open` gắn Đơn của Sự kiện), có CSV theo chuẩn 6.3. `ordering` thêm lệnh "Đã hoàn tay" cho phần 1, dùng lại `OrderReviewDecisions.refund`. Phần 2 dùng thao tác `refund` của hàng Cần xử lý. Tổng quan Sự kiện đã hủy có banner "{n} Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền", rồi chuyển "Đã hoàn tay mọi Đơn." khi hết dòng.

**Quyết định (Mason, 29/11/2026):**
1. Danh sách hoàn tiền là khu ngay dưới banner trên Tổng quan Sự kiện đã hủy. Mỗi Đơn một thẻ (Người mua, SĐT, email, mã Đơn), mỗi khoản một dòng con có nút "Đã hoàn tay": dòng phần 1 gọi route mới; dòng phần 2 gọi `refund` của Cần xử lý (`Dialog` dùng `refundDescription`), kèm link "Mở Cần xử lý". Tab Đơn không thêm bộ lọc sẵn (lệch UX Flow 4; chip "Đã hoàn tay" sẵn có vẫn xem được Đơn đã hoàn). Không chạm `orders-results.tsx`/`order-sheet.tsx`, nên điều kiện F9 của E6-5 không khớp.
2. Không đánh dấu hàng loạt, không bỏ đánh dấu.
3. Người mua sau khi hoàn: `refundPending` (Đơn còn dòng trong danh sách hoàn tiền) trên `BuyerOrderView` và `MyTicketDetail`. Có tiền về mà hết dòng thì Trang Đơn, Chi tiết Vé và email hủy (dựng lúc gửi) ghi "Sự kiện đã hủy. BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.". Đóng mục của Đơn thuộc Sự kiện đã hủy phát thêm `order_changed`, để Trang Đơn đang mở đổi ngay.

**Quyết định sau review (Mason, 29/11/2026):** (Triage #1) câu "BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC." chỉ dùng khi Đơn hết dòng và có hoàn thật: Đơn `refunded`, hoặc ít nhất một mục Cần xử lý của Đơn đóng với kết quả `refunded`. Có tiền về, hết dòng mà chỉ vì "Bỏ qua" thì Trang Đơn, Chi tiết Vé và email hủy ghi "Sự kiện đã hủy. Có thắc mắc về khoản đã trả, liên hệ BTC.".

## Boundaries & Constraints

**Always:**
- **Danh sách** (`GET /v1/orgs/:orgId/events/:eventId/refunds`, quyền `ORDERS_VIEW`, `no-store`): chỉ cho Sự kiện `cancelled`, khác thì 409 `EVENT_NOT_CANCELLED`.
  - Phần 1: Đơn của Sự kiện có `paid_amount > 0`, `status <> 'refunded'`. Một dòng, số tiền `paid_amount`, thời điểm `paid_at`.
  - Phần 2: mục `open` gắn Đơn của Sự kiện, mọi loại, một dòng mỗi mục. Số tiền `payment_events.paid_amount` của mục (có thể `null`), thời điểm là lúc nhận khoản tiền của `payment_events`. Mục `unmatched` không vào.
  - Nhóm theo Đơn: mỗi Đơn có Người mua, SĐT, email, mã Đơn và các dòng của nó. `summary.orders` (= `n`) là số Đơn còn ít nhất một dòng; `summary.amount` là tổng số tiền đã biết; `summary.refundedOrders` là số Đơn `refunded` của Sự kiện.
  - Phân trang 50 Đơn theo `created_at` giảm dần, `code`, cursor như tab Đơn (`EventOrderCursor`).
  - Response không có id nội bộ của Đơn; dòng phần 2 có id mục (để gọi thao tác Cần xử lý).
- **CSV** (`GET …/refunds/export`, quyền `ORDERS_VIEW`): mỗi khoản một dòng, cột Người mua, SĐT, Email, Mã Đơn, Thời điểm thanh toán lấy từ `ORDER_COLUMN` (`packages/contracts/src/order-columns.ts`), cột "Số tiền" và "Khoản" ("Tiền Đơn" hoặc nhãn loại mục) do spec này khai báo. UTF-8 có BOM, `csvCell` chống CSV injection, stream theo lô như `exportCsv` của 6.3. Audit `event_refunds.exported` (target event) trong transaction riêng trước byte đầu. Sự kiện chưa hủy → 409 `EVENT_NOT_CANCELLED`.
- **"Đã hoàn tay" phần 1** (`POST /v1/orgs/:orgId/events/:eventId/orders/:code/refund`, quyền `REVIEW_QUEUE_HANDLE`, bắt buộc header `Idempotency-Key` UUID, thiếu hay sai → 400 trước mọi kiểm khác):
  - CAS `cancelled` → `refunded` khi Sự kiện `cancelled`, Đơn thuộc Sự kiện và BTC, `paid_amount > 0`. Giữ `cancel_reason`.
  - Đi qua `OrderReviewDecisions.refund` (mở rộng điều kiện CAS, không viết đường chuyển thứ hai): trong cùng `tx` enqueue `integration.sheet_row_changed`, audit `order.refunded` (người làm; thời điểm là `created_at` của audit), `notifyOrderChanged` (`order_changed` + `event_orders_changed`).
  - Chống trùng theo AD-31: Đơn đã `refunded` → 200 trạng thái hiện tại, không ghi gì; Đơn không đủ điều kiện → 409 `ORDER_REFUND_NOT_ALLOWED`; Sự kiện chưa hủy → 409 `EVENT_NOT_CANCELLED`; Đơn không thuộc Sự kiện/BTC → 404 `ORDER_NOT_FOUND`.
  - Đơn có mục `open` thì mục vẫn mở: dòng phần 2 còn, `n` chỉ giảm khi Đơn hết dòng.
- **Phần 2:** dùng nguyên `POST …/review-items/:itemId/refund` (luật 7.1: chỉ đóng mục, Đơn giữ nguyên). Không có route mới.
- Route mới nằm trong bộ test cách ly BTC. Audit, realtime, payload job chỉ chứa id. Log che SĐT, email.
- **Web, Tổng quan Sự kiện `cancelled`:**
  - `n > 0`: `StatusBanner` danger không đóng được, "Sự kiện đã hủy · {n} Đơn cần hoàn tiền", nút "Xuất danh sách hoàn tiền" (spinner, chặn bấm lặp, lỗi theo `ExportCsvButton`).
  - `n = 0`: banner neutral đóng được (ẩn tới hết phiên trình duyệt, khóa theo BTC + Sự kiện). Tiêu đề "Đã hoàn tay mọi Đơn." khi `refundedOrders > 0`, còn lại "Không còn khoản tiền nào cần hoàn.".
  - Banner và danh sách đổi theo tín hiệu của stream Tổng quan đang mở, không mở luồng SSE thứ hai.
  - `Dialog` "Đã hoàn tay" nêu số tiền, mã Đơn, Người mua và "Không hoàn tác được."; khóa `Idempotency-Key` sinh mỗi lần mở, giữ khi thử lại. 409 → toast info + tải lại danh sách.
  - Chạy được ở 320px, WCAG 2.2 AA; nút gọi mạng có spinner.

**Never:**
- Không làm khóa/mở khóa (7.4), `voided` (7.5). Danh sách chỉ mở cho Sự kiện `cancelled`; 7.5 mở rộng cho Đơn có Vé `voided`.
- Không thêm cột `refunded_at`/`refunded_by`, không migration: người và lúc hoàn nằm ở audit `order.refunded`, như 4.4.
- Không tạo hàm chung `transitionOrder` (mục hoãn C6): 7.2 dùng lại `OrderReviewDecisions.refund`, đã phát tín hiệu. Phần 7.5 của mục giữ mở.
- Không gom helper `Idempotency-Key` (E5-5): dùng `IDEMPOTENCY_KEY_HEADER`/`IdempotencyKey` của contracts theo mẫu `review-actions.controller.ts:20-24`.
- Không đưa banner vào `reporting.notices`/`StatusBannerStack` (cấp BTC, hiện ở mọi trang).
- Không hoàn tiền tự động, không gọi Tingee, không đổi doanh thu Tổng quan.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Danh sách đủ loại | Sự kiện `cancelled`: Đơn A `cancelled` 300.000đ có thêm mục `duplicate_payment` 300.000đ; Đơn B `cancelled` `paid_amount` null có mục `event_cancelled` 200.000đ; Đơn C `refunded`; Đơn D 0đ; mục `unmatched` | A hai dòng, B một dòng; C, D, `unmatched` không có; `n = 2` | N/A |
| Kịch bản AC 7.1 | Đơn `review` lệch tiền → Ghép đủ → `paid` → hủy | Đơn hai dòng: "Tiền Đơn" (phần 1) và mục lệch tiền (vẫn `open` sau Ghép, AC 7.1); mục `unmatched` đã Ghép không thành dòng. "Đã hoàn tay" mục lệch tiền → còn dòng phần 1 (Mason sửa dòng này sau duyệt, 29/11/2026) | N/A |
| Hoàn phần 1 | Đơn A ở trên | A → `refunded`, còn dòng `duplicate_payment`; `n` vẫn 2 | N/A |
| Hoàn lặp | gửi lại cùng hay khác khóa khi A đã `refunded` | 200 trạng thái hiện tại, không audit, không tín hiệu | N/A |
| Không đủ điều kiện | Đơn B (`paid_amount` null) hoặc Đơn `paid` của Sự kiện chưa hủy | không đổi gì | 409 `ORDER_REFUND_NOT_ALLOWED` / `EVENT_NOT_CANCELLED` |
| Thiếu khóa | không có `Idempotency-Key` | không đổi gì | 400 |
| BTC khác | Owner BTC A gọi Sự kiện/Đơn thật của BTC B qua `/v1/orgs/A/…` | không đổi gì | 404 |
| Hết dòng | mọi dòng đã hoàn/đóng | `n = 0`, banner neutral | N/A |
| Hai lệnh cùng lúc | hai tab bấm "Đã hoàn tay" cùng Đơn | một CAS thắng, lệnh kia 200 trạng thái hiện tại | N/A |
| Lỗi giữa transaction | lỗi DB sau CAS | rollback: không job Sheet, không audit, không tín hiệu | 500 |

</frozen-after-approval>

## Code Map

**API** (gốc `apps/api/src`):
- `modules/ordering/order-review.ts:29,79-99` -- `OrderReviewDecisions.refund(tx, {orderId, organizationId, actorUserId})`: CAS chỉ nhận `cancel_reason = 'rejected'` (:84-89), lọc `organization_id`; trong `tx` enqueue Sheet (:93), audit `order.refunded` (:94-99), `notifyOrderChanged`. `ready()` (:40) trước tx. Người gọi duy nhất `payment/review-actions.ts:317`. Xuất qua `OrderPaymentsModule` (`mark-paid.ts:569-573`), `ordering/index.ts:68`.
- `modules/ordering/schema.ts:102-179` -- `orders`: `buyer_name`/`buyer_phone`/`buyer_email` (:116-118), `paid_*` (:130-132), `cancel_reason` (:133), CHECK `cancel_reason` giữ qua `cancelled → refunded` (:170-173). `ordering/event-cancel.ts:18-49` -- lệnh hủy giữ `paid_*`.
- `modules/ordering/order-view.ts:61` (`moneyReceived`), `buyer-status.ts:28-30`, `my-tickets.service.ts:152` (`receipt`), `buyer-email-jobs.ts:176-177` (nhánh `EVENT_CANCELLED` chỉ xét `cancel_reason`), `buyer-email.ts` (`buildEventCancelledEmail`). `review-items-port.ts:12-20` -- cổng `ORDER_REVIEW_ITEMS` (chỉ có `ordersWithReviewItems`), cài ở `payment/order-review-items.ts`.
- `modules/payment/review-actions.controller.ts:20-24,35-116` -- `assertIdempotencyKey`, route thao tác, `@HttpCode(200)`, `no-store`. `review-actions.ts:70-110,309-321,391-431` -- `isClosedOrder`, `closesOnly`, `reviewActionsFor`, nhánh refund, `closeItem`, `recordItem` (`org_review_items_changed`), `notifyOrderUnchanged` (`event_orders_changed`).
- `modules/payment/review-read.ts:54-77` -- `OpenReviewItemRow`/`openReviewItemsOf` (chưa có thời điểm nhận tiền; thêm từ `payment_events`). `modules/reporting/event-open-reviews.ts:12` -- `eventOpenReviewItemsOf`: phần 2 dựng từ đây.
- `modules/reporting/event-orders.controller.ts:19,64-74,94` (`writeChunk`, export, `send`), `event-orders.service.ts:153-156` (giờ hoàn từ audit), `:202-229` (`exportCsv`, audit tx riêng, `csvChunks` lô 500), `event-orders-csv.ts` -- mẫu CSV. `reporting.module.ts` không import mô-đun nào.
- `modules/reporting/event-overview.controller.ts:36-55` -- stream Tổng quan chuyển `event_orders_changed`, `event_checkins_changed`, `org_review_items_changed`.
- `modules/ordering/order-changed.ts:22,33` -- `notifyOrderChanged` (chưa xuất qua index), `notifyEventOrdersChanged`.
- `platform/audit/audit.ts:136-168` -- `AuditAction`. Ràng buộc mô-đun `module-graph.cjs:15`: `reporting` dùng `ordering`, `payment` qua `index.ts`; `ordering` không import `payment`.

**Contracts** (`packages/contracts/src`): `csv.ts` (`CSV_BOM`, `csvCell`, `csvRow`), `order-columns.ts:8-14,108` (`ORDER_COLUMN`), `event-orders.ts:119,322-354` (`EventOrderCursor`, `eventOrderApiPath`, `eventOrdersExportApiPath`, `eventOrdersCsvFilename`), `order.ts:78-79,406-424` (`IDEMPOTENCY_KEY_HEADER`, `IdempotencyKey`, `BuyerOrderView`), `my-tickets.ts:155-184`, `payment.ts` (`REVIEW_TYPE_LABEL`), `organizer/roles.ts:19-33`, `errors.ts`.

**Web** (gốc `apps/web`; `D` = `app/(dashboard)/btc/[orgId]/su-kien/[eventId]`):
- `D/event-overview.tsx:367-450` -- `EventOverviewLive` (`useLiveResource` :370-375, tùy chọn `onSignal`); `D/event-tabs.tsx:43-50`. Khu mới viết ở file riêng.
- `components/tickee/status-banner.tsx:17-58` (`tone`, `title`, `description`, một `action`, `onDismiss`); `lib/reporting/status-notices.ts:225-247` -- mẫu khóa đóng `sessionStorage`.
- `D/orders-toolbar.tsx:157-182` (`ExportCsvButton`), `lib/reporting/orders.ts:224-252` (`downloadEventOrdersCsv`, `csvFilenameOf`, `EXPORT_CSV_ERROR`), `lib/api/client.ts:114` (`apiDownload`), `lib/download.ts:11` (`saveBlob`).
- `lib/reporting/api.ts:133-148` (`postReviewAction`), `lib/reporting/review-queue.ts:252-285` (`RefundDescriptionInput`, `refundDescription`), `can-xu-ly/review-actions.tsx:116-174,294-309` (mutation, khóa theo lần mở, `ConfirmDialog`), `lib/event/funnel.ts:12` (`newFunnelId`), `components/tickee/confirm-dialog.tsx`.
- Mẫu danh sách 320px: `D/orders-table.tsx` (`hidden md:block` + thẻ `md:hidden`).
- Người mua: `lib/order/status-copy.ts:18-32`, `app/(buyer)/orders/[code]/order-view.tsx:129-135,162-165`, `app/(buyer)/tickets/[ticketId]/ticket-detail.tsx:217-220`.

**Test mẫu:** `apps/api/test/payment/review-actions.test.ts:1417` (đặt `refunded` bằng tay, "phần 1 … là Story 7.2"), `test/event/event-cancel.test.ts`, `test/organizer/isolation.test.ts:84-200,330-364,429-439` (danh sách route, quyền, 400 header trước), `test/integration/sheet-row-changed.test.ts` (cùng tx, rollback), test export 6.3 trong `apps/api/test/reporting/`. Web: `e2e/organizer-mock.ts:43-47,73,214`, `e2e/live-mock.ts:17`, `e2e/event-overview.spec.ts:300,322,412`, `e2e/event-orders.spec.ts:692-833` (`mockExport`, `waitForEvent('download')`), `e2e/review-queue.spec.ts:97-117`, `test/event-orders.test.ts:169-196`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/refunds.ts` (mới, xuất ở index), `errors.ts`, `order.ts`, `my-tickets.ts` -- `EventRefundList` (`summary`, `orders[]` có `lines[]` phân biệt `order`/`review_item`, `nextCursor`), query, path list/export/refund, tên file CSV `hoan-tien-<slug>-<mốc>.csv`, cột CSV từ `ORDER_COLUMN` + "Số tiền", "Khoản"; mã `EVENT_NOT_CANCELLED`, `ORDER_REFUND_NOT_ALLOWED`; `refundPending` (Quyết định 3).
- [x] `apps/api/src/modules/ordering/*` -- đọc phần 1 theo trang (Đơn đủ điều kiện phần 1 hoặc có id trong tập Đơn của phần 2, keyset `created_at`, `code`) và đếm `n`, `refundedOrders`; mở rộng `OrderReviewDecisions.refund` cho Đơn `cancelled`, `paid_amount > 0` của Sự kiện `cancelled` (giữ nhánh `rejected` của 4.4); controller `POST …/orders/:code/refund`; `refundPending` cho Trang Đơn, Chi tiết Vé, email hủy (cổng `ORDER_REVIEW_ITEMS` thêm hàm Đơn có mục `open`) -- AC 7.2 phần 1, mục hoãn C6 (phần 7.2) và mục hoãn `story: 7.2`.
- [x] `apps/api/src/modules/payment/review-read.ts`, `review-actions.ts` -- `OpenReviewItemRow` thêm thời điểm nhận tiền; đóng mục của Đơn thuộc Sự kiện đã hủy phát thêm `order_changed` (Quyết định 3).
- [x] `apps/api/src/modules/reporting/event-refunds.{service,controller}.ts`, `event-refunds-csv.ts`, `reporting.module.ts` -- list + export theo Always.
- [x] `apps/api/src/platform/audit/audit.ts` -- `event_refunds.exported`.
- [x] `apps/api/test/**` -- mọi dòng I/O Matrix; cách ly cho ba route và `isolation.test.ts`; CSV (BOM, chống injection với tên "=1+1", cột, audit, Sự kiện chưa hủy); hoàn phần 1 cùng `tx` có job Sheet, audit, tín hiệu, rollback thì không; nhánh `rejected` của 4.4 không đổi; `refundPending` và email hủy dựng sau khi hoàn.
- [x] `apps/web/lib/reporting/refunds.ts` (mới) -- fetch, query key, tải CSV, gọi hoàn phần 1, câu chữ banner/dòng; `apps/web/test/refunds.test.ts`.
- [x] `D/refund-section.tsx` (mới), `D/event-overview.tsx` -- banner + khu danh sách theo Always và Quyết định 1; `EventOverviewLive` dùng `onSignal` làm mới danh sách.
- [x] `apps/web/lib/order/status-copy.ts`, `app/(buyer)/orders/[code]/order-view.tsx`, `app/(buyer)/tickets/[ticketId]/ticket-detail.tsx` -- câu sau khi hoàn (Quyết định 3).
- [x] `apps/web/e2e/**` -- `event-overview.spec.ts` (hoặc spec mới `event-refunds.spec.ts`): banner `n > 0`/`n = 0` (đóng được), xuất CSV (tên file, lỗi), hoàn phần 1 (một lần gọi, có khóa, `n` giảm sau tín hiệu), phần 2 gọi `refund` của Cần xử lý, 409, 320px; `order-live.spec.ts`, `my-tickets.spec.ts` câu sau khi hoàn; dữ liệu giả có trường mới.
- [ ] `_bmad-output/implementation-artifacts/deferred-work.md` -- chỉ ở On Complete: đóng phần 7.2 của mục C6 và mục `story: 7.2` ("Khi Đơn `cancelled`(`event_cancelled`) chuyển `refunded`…").

**Acceptance Criteria:**
- Given Sự kiện vừa hủy có 3 Đơn đã trả và 1 mục `event_cancelled` của Đơn chờ bị hủy, when Owner mở Tổng quan, then banner ghi "4 Đơn cần hoàn tiền" và khu danh sách có đủ 4 Đơn; when bấm "Đã hoàn tay" ở một Đơn và xác nhận, then không tải lại trang banner ghi "3 Đơn cần hoàn tiền" và Đơn đó rời danh sách.
- Given danh sách có Đơn tên "=HYPERLINK(...)", when bấm "Xuất danh sách hoàn tiền", then file CSV bắt đầu bằng BOM, mỗi khoản một dòng, ô tên được vô hiệu công thức, và có một bản ghi audit `event_refunds.exported`.
- Given mọi dòng đã hoàn hoặc đóng, when mở Tổng quan, then banner neutral "Đã hoàn tay mọi Đơn." có nút đóng; mỗi Đơn hoàn ở phần 1 có đúng một job `integration.sheet_row_changed` enqueue cùng `tx`, nên Google Sheet đã kết nối ghi trạng thái "Đã hoàn tay".

## Design Notes

- **Banner ở Tổng quan, không qua `notices`:** UX đặt banner trên Tổng quan Sự kiện; `StatusBannerStack` là cấp BTC, hiện ở mọi trang, và khóa đóng theo phiên sẽ làm banner "Đã hoàn tay mọi Đơn." hiện lại mãi trên mọi trang. Dữ liệu banner lấy từ `summary` của danh sách.
- **Quyền:** xem và xuất dùng `ORDERS_VIEW` (như CSV 6.3); đánh dấu phần 1 dùng `REVIEW_QUEUE_HANDLE`, cùng quyền thao tác phần 2, để hai loại dòng hành xử như nhau. Owner và Admin có cả hai.
- **Phân trang theo Đơn, tập phần 2 đọc trước:** mục `open` của một BTC chỉ vài chục (`event-open-reviews.ts`), nên `reporting` lấy id Đơn của phần 2 trước, rồi `ordering` đọc một trang Đơn thỏa "phần 1 hoặc id thuộc tập đó". Một câu keyset, không join bảng mô-đun khác.
- **Cột "Khoản" thêm vào CSV** (ngoài danh sách cột của AC): Đơn có hai khoản sẽ có hai dòng cùng mã Đơn; thiếu cột này BTC dễ tưởng là dòng lặp.
- **Không luồng SSE thứ hai:** `EventOverviewLive` đã nghe đủ ba tín hiệu đổi danh sách; mở thêm stream lặp lại lỗi E6-5 F9.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: không vi phạm đồ thị mô-đun.
- `pnpm test` -- expected: api, web, contracts Vitest xanh (Postgres của `scripts/dev-env.sh`).
- `pnpm test:e2e` -- expected: Playwright xanh; ca chập chờn theo luật "Test đỏ rồi xanh".

**Manual checks (if no CLI):**
- Stack dev local (`pnpm dev`, Tingee fake, BTC demo của seed, Mailpit): tạo Sự kiện có Đơn đã trả, Đơn chờ; hủy; Đơn chờ trả tiền sau khi hủy; mở Tổng quan xem banner và danh sách; xuất CSV mở bằng Excel/Numbers; "Đã hoàn tay" từng dòng tới khi banner neutral; xem Trang Đơn của người mua và Google Sheet nếu đã kết nối.

## Implementation Notes

- **Luật dòng phần 1 một chỗ:** `ordering/refund-rule.ts` (`refundablePaidAmount`, `refundOutstanding`) dùng chung cho danh sách, CSV, `refundPending` của Trang Đơn/Chi tiết Vé và câu hoàn tiền của email hủy. Tách khỏi `event-refunds.ts` để `buyer-email-jobs.ts` không import `OrderReviewDecisions` (vòng import `order-review` → `buyer-email-jobs`).
- **CAS phần 1:** `OrderReviewDecisions.refund` nhận `OrderRefundDecision` (`eventId` tùy chọn). Không `eventId` → nhánh 4.4 (`cancel_reason = 'rejected'`) y như cũ; có `eventId` → `event_id = :eventId AND paid_amount > 0` (mọi lý do hủy), cùng một câu UPDATE và cùng hiệu ứng phụ. Kiểm Sự kiện `cancelled` nằm ở `EventOrderRefunds` trước `tx` (`event.eventStateOfOrganization`, hàm mới): `cancelled` là trạng thái cuối nên đọc không khóa là đủ, `ordering` không đọc bảng `events` trong CAS.
- **Chống trùng:** `EventOrderRefunds` khóa Đơn `FOR NO KEY UPDATE` (như `markPaid`, tránh deadlock với `KEY SHARE` của INSERT `payment_events`); Đơn đã `refunded` → `200` không ghi gì; hai lệnh cùng lúc: bên sau chờ khóa rồi thấy `refunded`.
- **Thời điểm dòng phần 2:** `OpenReviewItemRow.receivedAt` = `COALESCE(payment_events.paid_at, received_at)` (lúc Tingee báo, không có thì lúc Tickee nhận), như "Duyệt tay" ghi `paid_at`.
- **Tín hiệu:** `payment.notifyOrderUnchanged` gọi `ordering.notifyReviewItemClosed`: Sự kiện của Đơn đã hủy → `order_changed` + `event_orders_changed`, còn lại chỉ `event_orders_changed` như trước. Thêm (ngoài chữ Quyết định 3, cùng lý do): nhánh Sự kiện đã hủy của `markPaid` phát `order_changed` cả cho Đơn `refunded`/`cancelled`(`rejected`) có tiền về, vì mục mới làm `refundPending` đổi.
- **Danh sách:** đọc trong một snapshot REPEATABLE READ chỉ đọc (mục `open`, trang Đơn, tóm tắt), nên `summary.orders` khớp các trang. CSV đọc mục `open` một lần lúc bắt đầu, rồi lô 500 Đơn theo keyset (không bọc transaction, như CSV 6.3). Gửi file dùng chung `reporting/csv-response.ts` (`sendCsv`, tách từ `event-orders.controller.ts`, hành vi không đổi).
- **Cột CSV:** Tên người mua, SĐT, Email, Số tiền, Khoản, Mã Đơn, Thời gian thanh toán (`EVENT_REFUNDS_CSV_COLUMNS` ở contracts; "Khoản" đặt cạnh "Số tiền"). "Thời gian thanh toán" của dòng phần 2 là lúc tiền về của mục.
- **Web:** `RefundSection` nằm trong `EventOverviewLive` (`cancelled`), phân trang "Trang trước"/"Trang sau" như tab Đơn; polling 10 giây khi stream Tổng quan chưa nối. Thành công cũng invalidate danh sách, Tổng quan và hàng Cần xử lý ngay (không chờ tín hiệu). 409 (`ORDER_REFUND_NOT_ALLOWED`, `REVIEW_ACTION_NOT_ALLOWED`, `EVENT_NOT_CANCELLED`) → toast info + tải lại. `csvFilenameOf` nhận tên dự phòng (`hoan-tien.csv`).
- **Sổ sách:** chưa sửa `deferred-work.md` (chỉ ở On Complete).
- **Sau review lượt 1:**
  - `refundRecorded` (Triage #1): `BuyerOrderView`/`MyTicketDetail` thêm `refundRecorded` (Sự kiện đã hủy và Đơn `refunded` hoặc có mục đóng `refunded`; cổng `ORDER_REVIEW_ITEMS` thêm `ordersWithRefundedReviewItems`). `refund-rule.ts` › `refundStateOf` trả cả `refundPending` và `refundRecorded` cho Trang Đơn, Chi tiết Vé, email hủy. Hết dòng chỉ vì "Bỏ qua" → "Có thắc mắc về khoản đã trả, liên hệ BTC." (`EVENT_CANCELLED_REFUND_QUESTION`, web `REFUND_QUESTION`).
  - Chi tiết Vé coi `refundPending`/`refundRecorded` là đã có tiền về (Triage #8).
  - Lịch sử Đơn: Đơn `refunded` có `cancel_reason = 'event_cancelled'` có mục "Đã hủy" lúc audit `event.cancelled` của Sự kiện; không có audit thì bỏ như trước (Triage #3).
  - Web: `RefundSection` render ngoài các nhánh chờ/lỗi của Tổng quan (`EventOverviewLive` trả fragment) (#4); `keepPreviousData`, trang sau lỗi → "Trang đầu", đổi trang đưa focus về tiêu đề khu (#5); khu danh sách mất khi focus đang theo nó → focus vùng banner `tabIndex={-1}` (#6); `Dialog` phần 2 nêu Người mua, mã Đơn, loại mục (#7); nhãn phân trang ở `lib/reporting/refunds.ts`, bỏ `REFUNDS_LOAD_MORE` (#18).
- **Kiểm chứng (29/11/2026):** `tsc` api/web/contracts sạch; `lint:deps` sạch; Vitest: api 2.090 (118 file, gồm `test/reporting/event-refunds.test.ts` 22 ca), web 538, contracts 441 xanh; Playwright: 1.547/1.548 xanh, 1 đỏ ở `apps/web/e2e/event-image.spec.ts:346` (android-chromium, ca chập chờn có từ trước, mục hoãn `story: E2-8`; chạy lại 3 lần: 5/6 xanh). Chưa kiểm thủ công trên stack dev.
- Quy trình (29/11/2026): intent_gap Triage #1 sửa tại chỗ thay cho revert, Mason chọn.
- Kiểm thủ công (29/11/2026): "Stack dev local (`pnpm dev`, Tingee fake, BTC demo của seed, Mailpit): tạo Sự kiện có Đơn đã trả, Đơn chờ; hủy; Đơn chờ trả tiền sau khi hủy; mở Tổng quan xem banner và danh sách; xuất CSV mở bằng Excel/Numbers; 'Đã hoàn tay' từng dòng tới khi banner neutral; xem Trang Đơn của người mua và Google Sheet nếu đã kết nối." — đạt. Agent kiểm trên stack e2e local (`e2e-stack`: api, worker, Tingee fake, Google fake, DB `tickee_e2e`; web `next start`; BTC demo của `db:seed`), dữ liệu dựng bằng script HTTP (OTP qua Mailpit, trả qua trang thanh toán giả), giao diện bằng trình duyệt trong app. Kết quả:
  - Sự kiện có phí: A 2 Vé và C 1 Vé (tên "=HYPERLINK(…)") đã trả; B để chờ; hủy; B trả sau khi hủy. `GET …/refunds`: `n = 3`, tổng 400.000đ; A, C dòng "Tiền Đơn", B dòng "Sự kiện đã hủy".
  - Tổng quan: banner danger "Sự kiện đã hủy · 3 Đơn cần hoàn tiền" + "Tổng 400.000đ…" + "Xuất danh sách hoàn tiền"; ba thẻ Đơn, dòng của B có "Mở Cần xử lý".
  - CSV (đọc bằng `fetch` trong trang, không lưu file): BOM UTF-8, tên `hoan-tien-<slug>-<mốc>.csv`, cột Tên người mua, SĐT, Email, Số tiền, Khoản, Mã Đơn, Thời gian thanh toán; ô tên của C thành `'=HYPERLINK(…)`; một audit `event_refunds.exported`. Chưa mở bằng Excel/Numbers (agent không chạy được ứng dụng đó).
  - "Đã hoàn tay": A (phần 1, `Dialog` nêu 200.000đ, tên, mã Đơn) → banner 3 → 2 không tải lại; B (phần 2, `Dialog` "Khoản tiền của Trần Văn Bình (Đơn …, mục Sự kiện đã hủy)…") → 1, thẻ Cần xử lý về "Không có gì cần xử lý."; C → banner neutral "Đã hoàn tay mọi Đơn." có nút đóng, focus ở vùng banner, toast "Đã ghi nhận hoàn tay 100.000đ.".
  - Người mua: A, B, C đều `refundPending: false`, `refundRecorded: true`; Trang Đơn của A (trình duyệt) ghi "Sự kiện đã hủy. BTC đã ghi nhận hoàn tiền cho Đơn này. Chưa nhận được tiền thì liên hệ BTC.". Email hủy gửi lúc hủy ghi "BTC sẽ liên hệ hoàn tiền." (đúng lúc gửi).
  - Google Sheet: Sự kiện chưa kết nối nên không xem; job `sheet_row_changed` của "Đã hoàn tay" có ở test api.

## Spec Change Log

## Review Triage Log

Vòng review 1 (29/11/2026). BH = Blind Hunter, ECH = Edge Case Hunter, VG = Verification Gap.

| # | Phát hiện | Lớp | Verdict | Bằng chứng | Hướng |
|---|-----------|-----|---------|------------|-------|
| 1 | "Bỏ qua" đóng dòng cuối thì Trang Đơn, Chi tiết Vé, email hủy ghi "BTC đã ghi nhận hoàn tiền…" dù BTC không hoàn | BH, ECH | medium | `ordering/refund-rule.ts` › `refundOutstanding` coi mọi mục đóng (cả `dismissed`) là hết dòng; test `event-refunds.test.ts:796-801` khóa hành vi này. Quyết định 3 viết "hết dòng" mà không tách "Bỏ qua" | intent_gap |
| 2 | Tiêu đề banner `n = 0` dựa `refundedOrders`: đếm cả Đơn hoàn qua 4.4 trước khi hủy, bỏ sót hoàn phần 2 | BH, ECH | low | Đúng ở `event-refunds.ts:134` và `refunds.ts:84`; hai tiêu đề đều đúng sự thật ("Không còn khoản tiền nào cần hoàn"); ca chỉ có phần 2 hoặc có Đơn hoàn trước khi hủy hiếm; sửa cần thêm đếm mục `refunded` và đổi luật frozen | reject |
| 3 | Lịch sử Đơn ở tab Đơn mất mục "Đã hủy" khi Đơn hoàn theo 7.2 | BH | low | `reporting/event-orders.service.ts:153-156` chỉ thêm "Đã hủy" cho Đơn `refunded` có audit `order.rejected`; Đơn `cancelled`(`event_cancelled`) → `refunded` chỉ còn "Đã thanh toán" → "Đã hoàn tay" | patch |
| 4 | Banner và danh sách hoàn tiền ẩn khi Tổng quan đang tải hoặc lỗi | BH, ECH | low | `event-overview.tsx:419-439`: `RefundSection` nằm sau hai nhánh `return` sớm khi `!data`, dù `/refunds` là endpoint riêng | patch |
| 5 | Đổi trang làm cả khu (kể cả banner danger) thành khung chờ; trang lỗi không có lối về trang đầu | BH, ECH | low | `refund-section.tsx:237`: `useQuery` không `placeholderData`, `!data` → `RefundsSkeleton`; nút vừa bấm bị gỡ, focus về `<body>` | patch |
| 6 | Hoàn dòng cuối thì focus rơi về `<body>` | BH, ECH | low | `refund-section.tsx:230-235` focus `<h2>` của khu; lần tải sau `orders = []` gỡ cả `<section>` (WCAG 2.4.3) | patch |
| 7 | `Dialog` phần 2 không nêu Người mua | BH | low | Always (frozen) bắt `Dialog` nêu Người mua; `reviewLineRefundDescription` dùng `refundDescription` ("cho khách") | patch |
| 8 | Chi tiết Vé tính "có tiền về" bằng `totalAmount > 0`, lệch Trang Đơn | BH | low | `ticket-detail.tsx:222`; Đơn 0đ có khoản tiền lạc (mục `open`, `refundPending = true`) chỉ ghi "Sự kiện đã hủy." | patch |
| 9 | 404 trong `Dialog` lặp "thử lại" mãi | BH | false | Dòng lấy từ danh sách của chính Sự kiện/BTC; Đơn và mục Cần xử lý không bị xóa, Sự kiện `cancelled` là trạng thái cuối: route không trả 404 cho dòng đang hiện | reject |
| 10 | Trang Đơn thêm một lượt đọc `review_items` | BH | low | `order-view.ts:67` chỉ chạy với Đơn của Sự kiện đã hủy, một câu theo index; sửa cần đổi cổng | reject |
| 11 | Chưa test `receivedAt` = `COALESCE(paid_at, received_at)` của dòng phần 2 và ô thời gian CSV | VG, BH | low | `event-refunds.test.ts:274` bỏ `at`; CSV chỉ `expect.any(String)`; fixture `paidAt` ≈ lúc nhận | patch |
| 12 | Chưa test API cho khoản không rõ số tiền (tổng, ô CSV trống) | BH | low | Chỉ test contracts có; `summary.amount` cộng `?? 0` chưa có ca | patch |
| 13 | Chưa test `order_changed` mới của `markPaid` cho Đơn `cancelled`(`rejected`) | BH | low | `mark-paid.ts:209`; test chỉ có ca `refunded` | patch |
| 14 | Chưa test polling 10 giây khi stream Tổng quan chưa nối | VG, BH | low | `refund-section.tsx:150`; không e2e nào chờ đủ một chu kỳ | patch |
| 15 | Chưa e2e banner lỗi "Chưa tải được danh sách hoàn tiền" | BH | low | Không ca nào trả lỗi cho `GET …/refunds` | patch |
| 16 | Chưa e2e xuất CSV trả 401 | BH | low | `mockExport` hỗ trợ 401 nhưng không ca nào dùng | patch |
| 17 | Chưa e2e 409 `REVIEW_ACTION_NOT_ALLOWED` của dòng phần 2 | BH | low | Ca 409 hiện có chỉ ở dòng phần 1 | patch |
| 18 | Hằng `REFUNDS_LOAD_MORE` không dùng; nhãn phân trang viết thẳng trong component | BH, VG | low | `refunds.ts:153` không ai import; `refund-section.tsx:350-356` | patch |
| 19 | Chưa kiểm thủ công trên stack dev | BH | false | Không phải lỗi code: bước trình bày (step-05) xử lý mục "Kiểm thủ công chưa làm" | reject |
| 20 | Dòng trống thừa cuối `refund-rule.ts` | BH | low | Có ở cuối file | patch |
| 21 | Phần 1 nhận Đơn `paid_amount > 0` không ở `cancelled` → 409 mãi | ECH | false | Sự kiện `cancelled`: lệnh hủy chuyển mọi Đơn `paid` sang `cancelled`; sau đó không đường nào ghi `paid_*` (duyệt tay bị chặn, Ghép giữ mục `open` khi Sự kiện đã hủy, `review`/`expired` không có `paid_amount`) | reject |
| 22 | Tổng tiền banner thiếu khoản không rõ số tiền | ECH | low | `payment_events.paid_amount` chỉ `null` khi IPN thiếu số tiền, hiếm; sửa cần thêm trường vào `summary` | reject |
| 23 | Thời điểm dòng thiếu năm ("dd/MM · HH:mm") | ECH | low | `orderTimeLabel` là helper chung của Tổng quan; danh sách hoàn tiền dùng trong vài tuần sau khi hủy; sửa thêm nhánh định dạng | reject |
| 24 | Chưa e2e phân trang của `RefundSection` | VG | low | Mọi fixture `nextCursor: null`; xóa effect về trang đầu không test nào đỏ | patch |
| 25 | Test hai lệnh cùng lúc không ép hai request chồng nhau | VG | low | `event-refunds.test.ts:495-505` chỉ `Promise.all`; bỏ `.for('no key update')` vẫn có thể xanh | patch |
