---
title: 'Story 7.1-a: API hủy Sự kiện'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '5063a8fe2699f384ba8bded5f33b7586418c50fe'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Chưa có đường nào đặt `events.status = 'cancelled'`, nên BTC không thể tổ chức thì không ngừng bán, không vô hiệu Vé, không báo được Người mua. Nhiều chỗ đã chờ sẵn trạng thái này nhưng còn lệch: tiền về sau khi hủy đưa Đơn vào `review` mãi; mục Cần xử lý của Đơn đã hủy không đóng được; Hạng vé, form, giới hạn Đơn vẫn sửa được; CTV vẫn vào Màn quét; trang đang mở không đổi theo (FR-33, AD-27, AD-28).

**Approach:** `POST …/events/:eventId/cancel` chạy `flows.cancelEvent`. Flow chạy một transaction: khóa Sự kiện, CAS sang `cancelled`, hủy Đơn và Vé, enqueue một job gốc fan-out email và Sheet, ghi audit, phát realtime, revalidate trang công khai. Spec sửa thêm nhánh `event_cancelled` của `markPaid` và luật thao tác Cần xử lý, chặn các lệnh sửa còn lại và route CTV, và bổ sung vào contracts những dữ liệu web cần. Phần web (nút, `Dialog`, các màn) là Story 7.1-b.

**Quyết định (Mason, 29/11/2026):**
1. Tách Story 7.1. Spec này (7.1-a) làm API và contracts. Phần web là 7.1-b (mục `story: 7.1-b` trong `deferred-work.md`): `Dialog` hủy, tab chỉ đọc, tab Check-in, Màn quét, Trang Đơn, thẻ Đơn, câu xác nhận ở Cần xử lý, e2e.
2. Đơn `pending` bị hủy giữ trên Google Sheet thành dòng "Đã hủy". Không đổi lần đẩy đầu, flush hay handler Sheet.
3. Route CTV: Sự kiện đã hủy chặn CTV `active` như Sự kiện đã kết thúc, trả 403 mã mới `CHECKIN_EVENT_CANCELLED`. Owner/Admin vẫn vào.
4. Email hủy gửi cho:
   - Đơn có Vé: Đơn `paid`, kể cả Đơn 0đ;
   - Đơn có tiền về: Đơn `review` bị hủy, và Đơn có tiền về sau khi hủy.

   Phần còn lại của mục hoãn "Người mua đã trả tiền mà không có Vé vì lý do khác `sold_out`…": `chấp nhận: BTC tự liên hệ, Trang Đơn đã hiện "BTC đang kiểm tra" + kênh liên hệ`.
5. Doanh thu Tổng quan giữ công thức `eventRevenueOf`, nên về 0 sau khi hủy. Tiền phải hoàn xem ở danh sách hoàn tiền (7.2).
6. E4-5: làm C2, C3 trong spec này; B2 giữ mở trong E4-5. E6-5 không khớp, vì spec không chạm `sheet-sync-jobs.ts`/`sheet-flush-jobs.ts`.
7. Sự kiện `published`/`hidden` đã quá `effective_end_at` vẫn hủy được.

## Boundaries & Constraints

**Always:**
- **Endpoint hủy:** `POST /v1/orgs/:orgId/events/:eventId/cancel`, quyền `EVENTS_MANAGE` (Owner, Admin), không body, 200 trả cùng dạng như hide/unhide/end. Controller ở `flows/`, có trong bộ test cách ly BTC. Gọi `ready()` của mọi queue trước transaction.
- **Endpoint xem trước:** `GET /v1/orgs/:orgId/events/:eventId/cancel-preview`, cùng quyền, trả `EventCancelPreview { validTickets, emailBuyers }`:
  - `validTickets`: số Vé `valid` của Sự kiện;
  - `emailBuyers`: số `user_id` khác nhau của các Đơn sẽ nhận email (Quyết định 4) nếu hủy lúc này.

  Chỉ đọc, không khóa.
- **`flows.cancelEvent`, một transaction**, giữ thứ tự khóa của `markPaid` (Sự kiện trước Đơn, `mark-paid.ts:278-283`):
  1. Khóa dòng Sự kiện `FOR UPDATE` theo `orgScope`. Status khác `published`/`hidden` → 409 `EVENT_STATUS_CONFLICT` kèm `details.status`, như `transition`. Không kiểm `effective_end_at` (Quyết định 7).
  2. CAS `status IN ('published','hidden')` → `cancelled`.
  3. Đổi Đơn, mọi CAS có `organization_id` và `event_id`:
     - `pending` → `cancelled` với `cancel_reason = 'event_cancelled'` (CHECK `orders_cancel_reason_check` bắt buộc có lý do), nhả `held`;
     - `paid` và `review` → `cancelled` (`event_cancelled`), giữ nguyên `paid_*`;
     - `expired`, `cancelled`, `refunded` giữ nguyên.
  4. Mọi Vé `valid` của Sự kiện, kể cả Vé đã check-in → `cancelled`, `cancel_reason = 'event_cancelled'`, qua một hàm công khai mới của `ticketing`.
  5. `review_item` không đổi: mục `open` vẫn mở.
  6. Enqueue job gốc `ordering.event-cancelled` `{eventId}`, id suy từ `eventId` (đã có thì không làm gì). Lúc xử lý, job gốc tạo cho mỗi Đơn `cancel_reason = 'event_cancelled'` của Sự kiện một job `integration.sheet_row_changed` (Quyết định 2) và, nếu Đơn thuộc diện nhận, một email hủy.
  7. `audit.record` action mới `event.cancelled` (target `event`, chỉ id và tên trường).
  8. Realtime trong `tx`:
     - `order_changed` cho mọi Đơn của Sự kiện (mọi trạng thái, vì `buyerStatus` của chúng đều thành `event_cancelled`);
     - một `event_orders_changed` và một `event_checkins_changed`;
     - `notifyOrganization(org_review_items_changed)`, vì thao tác của các mục `open` đổi.
  9. `enqueuePublicPageRevalidation(boss, tx, slug)`.
- **`markPaid`, nhánh Sự kiện đã hủy** (`mark-paid.ts:333-336`):
  - Đơn `pending`/`expired` → CAS sang `cancelled` (`event_cancelled`) thay cho `moveToReview`; `pending` thì nhả `held`. Trong cùng `tx`: `notifyOrderChanged`, enqueue Sheet, enqueue email hủy (id cố định theo Đơn).
  - Đơn ở trạng thái khác giữ nguyên trạng thái. Riêng Đơn `cancelled`(`event_cancelled`) vẫn được enqueue email hủy (cùng id, nên không gửi lặp).
  - Kết quả vẫn là `event_cancelled`, bên gọi tạo mục `event_cancelled` như cũ, không phát Vé. Nhánh `manual` (`manualBlockOf`) không đổi.
- **Thao tác Cần xử lý:** mục `open`, mọi loại, gắn Đơn `cancelled`(`event_cancelled`) hoặc Đơn `refunded` (mọi lý do) chỉ có `refund` và `dismiss`. Cả hai chỉ đóng mục, Đơn giữ nguyên (`closesOnly` đúng với Đơn này). Luật này xét trước các nhánh Đơn `review`/`rejected`/`paid` trong `reviewActionsFor`. `apply` theo bảng đó (thao tác ngoài bảng → 409 như hiện có).
- **Email hủy:** kind mới `BuyerEmailKind.EVENT_CANCELLED` qua queue `ordering.send-buyer-email`, id `buyerEmailJobId(kind, orderId)`, tức khóa `(event, order)`. Người nhận theo Quyết định 4: Đơn `cancelled`(`event_cancelled`) từng có Vé, hoặc có tiền về (`paid_amount > 0`, hoặc có `review_item`).
  - Nội dung chung: tên Sự kiện, mã Đơn, "Sự kiện đã hủy", kênh liên hệ BTC.
  - Đơn có `paid_amount > 0`: thêm số tiền đã trả và "BTC sẽ liên hệ hoàn tiền".
  - Đơn có tiền về nhưng không có `paid_amount`: chỉ thêm "BTC sẽ liên hệ hoàn tiền".
  - Đơn 0đ: chỉ báo Vé không còn hiệu lực.

  Không có link Vé hay QR. Handler bỏ qua (`skipped`) khi Đơn không còn `cancel_reason = 'event_cancelled'` hoặc không thuộc diện nhận.
- **Chặn sửa sau khi hủy:** 409 `EVENT_CANCELLED`, kiểm ngay sau khi khóa dòng Sự kiện, trước mọi kiểm khác. Áp cho mọi lệnh Hạng vé (`ticket-types.flow.ts`), câu hỏi form (thêm, sửa, xóa, sắp xếp), `PATCH …/order-limit`, và khôi phục CTV (`setCheckerStatus` restore). Link mời CTV đã bị chặn sẵn. Thu hồi CTV vẫn được.
- **Route CTV** (Quyết định 3): `PermissionGuard.eventRoute` trả 403 `CHECKIN_EVENT_CANCELLED` cho CTV `active` khi Sự kiện `cancelled`, xét trước `EVENT_ENDED`. CTV `revoked` vẫn ra `CHECKER_REVOKED`. Owner/Admin vẫn vào, quét ra `invalid CANCELLED` như hiện có.
- **Dữ liệu cho web (7.1-b):**
  - `buyerStatusOf`: Đơn `expired` của Sự kiện đã hủy → `event_cancelled`.
  - `BuyerOrderView.moneyReceived: boolean` (= `paid_amount > 0` hoặc Đơn có `review_item`).
  - `MyPendingOrder` thêm `event.ended` (cùng nghĩa `BuyerOrderView.event.ended`).
  - Đơn trong `ReviewItemDetail` thêm `cancelReason`.
- Audit, realtime và payload job chỉ chứa id. Log che SĐT, email.

**Never:**
- **Không làm phần web (7.1-b).** Các mục hoãn sau còn phần web, để lại cho 7.1-b:
  - "Sự kiện `cancelled` chỉ bị chặn sửa thông tin…" (tab Hạng vé, Form mua chỉ đọc);
  - "Trang Đơn đã có dữ liệu mà lần tải lại lỗi…";
  - "Story 7.1. Khi có đường hủy Sự kiện, Đơn chưa có link…" (câu `StatusBlock`);
  - "Thẻ Đơn ở 'Vé của tôi' (`order-card` › `AwaitingPayment`)…";
  - "Sự kiện đã hủy thì tab Check-in hiện badge 'Đã hết hạn'…";
  - "Route CTV (`PermissionGuard` nhánh Sự kiện…)" (màn hết quyền);
  - "Sự kiện `cancelled` đã quá `effective_end_at`… lệch luật" (nút "Khôi phục", câu Màn quét).

  Tới khi 7.1-b xong, web hiện câu `event_cancelled` hiện có, và mã 403 mới hiện câu của api.
- Không làm banner Tổng quan "{n} Đơn cần hoàn tiền", danh sách hoàn tiền, "Đã hoàn tay" phần 1 (Story 7.2).
- Không làm khóa/mở khóa (7.4) hay `voided` (7.5). Mục hoãn "Story 3.9/7.5. `BuyerTicket` chưa có `status`…": phần Vé `voided` trên Đơn `paid` để 7.5; phần của 7.1 tự đúng, vì Đơn đã hủy không trả Vé (`order-view.ts:49`).
- Không tạo hàm chung `transitionOrder` (mục hoãn "Story 4.4, 7.1, 7.2, 7.5 (C6)"): 7.1-a phát tín hiệu trực tiếp, gợi ý hàm chung để lại cho 7.2.
- Không gọi API Tingee hủy link Gateway (chưa có), không hoàn tiền tự động, không hoàn tác lệnh hủy.
- Không đổi `checkinEnded`, `CheckinEvent`, handler Sheet, lần đẩy đầu, flush. Không thêm cột `cancelled_at`/`cancelled_by` (audit đã giữ người và lúc hủy), không thêm migration.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Hủy Sự kiện đang bán | `published`, có Đơn `pending`/`paid`/`review`/`expired`/`refunded`, Vé `valid` (có Vé đã check-in) | 200; Sự kiện `cancelled`; `pending` → `cancelled` + nhả `held`; `paid`/`review` → `cancelled`(`event_cancelled`); Vé → `cancelled`; Đơn khác giữ nguyên; một job gốc; audit; tín hiệu | N/A |
| Hủy Sự kiện ẩn hoặc đã quá giờ kết thúc | `hidden`; hoặc `published` quá `effective_end_at` | như trên | N/A |
| Trạng thái không hợp lệ | `draft` hoặc `cancelled` | không đổi gì | 409 `EVENT_STATUS_CONFLICT` |
| Hai lệnh hủy cùng lúc | hai request | một 200, một 409 | 409 `EVENT_STATUS_CONFLICT` |
| IPN chen lúc đang hủy | IPN cho Đơn `pending` | `markPaid` chờ khóa `FOR SHARE`, chạy sau: Đơn đã `cancelled` giữ nguyên, tạo mục `event_cancelled`, enqueue email | N/A |
| Tiền về sau khi hủy | Đơn `expired` | → `cancelled`(`event_cancelled`), mục `event_cancelled`, không Vé, Sheet + email | N/A |
| Tiền về sau khi hủy | Đơn `refunded` | giữ nguyên, mục `event_cancelled` | N/A |
| Thao tác mục `open` | mục `amount_mismatch` của Đơn `cancelled`(`event_cancelled`) hoặc `refunded` | chỉ `refund`/`dismiss`, chỉ đóng mục | thao tác khác → 409 |
| Sửa sau khi hủy | Hạng vé, form, order-limit, khôi phục CTV | không đổi gì | 409 `EVENT_CANCELLED` |
| CTV mở route Sự kiện | CTV `active`, Sự kiện `cancelled` | không vào được | 403 `CHECKIN_EVENT_CANCELLED` |
| Owner quét Vé | Sự kiện `cancelled` | đỏ `CANCELLED` | N/A |
| Job gốc chạy lại | retry sau lỗi | email không gửi lặp (id cố định); job Sheet lặp vô hại | N/A |
| Lỗi giữa transaction | lỗi DB | rollback hết: không job, không tín hiệu, không audit | 500 |

</frozen-after-approval>

## Code Map

**API** (gốc `apps/api/src`):
- `flows/member-removal.flow.ts:31`, `flows/event-edit.controller.ts` (`@RequirePermission`, `@Access`, `ready()` trước tx; `buyer-count` :50 và `pending-payment-count` :57 là mẫu endpoint đếm), `flows/flows.module.ts` -- mẫu flow/controller và nơi đăng ký.
- `modules/event/event-status.service.ts:100-130` -- mẫu khóa `FOR UPDATE`, `statusConflict`, CAS, audit, revalidate (không phát realtime). `events.controller.ts:77-97` -- dạng response của hide/unhide/end.
- `modules/event/public-page-jobs.ts:48` -- `enqueuePublicPageRevalidation` (doc-comment đã nêu Epic 7).
- `modules/event/event.service.ts:54,171,278` -- guard `EVENT_CANCELLED` mẫu; `updateOrderLimit` chưa chặn. `modules/event/form.service.ts:30` -- chưa chặn, khóa qua `lockEventForTicketTypes` (`ticket-type.service.ts:40`, trả `status`). `flows/ticket-types.flow.ts:69` -- `lockEvent` chưa chặn (câu `LAST_TICKET_TYPE` không còn chạy tới khi đã hủy).
- `modules/checkin/checkers.ts:161-172` -- restore CTV. `platform/access/permission.guard.ts:108-138` (`eventRoute`), `modules/checkin/checker-access-resolver.impl.ts:16`, `modules/event/checkin-gate.ts:33` (`checkinEnded`, không đổi). `modules/checkin/checker-invite.service.ts:40-50` -- đã chặn tạo link (không đổi).
- `modules/ordering/inventory.service.ts:41,161,175` -- `lockInventoryForEvent`, `releaseHeld`, `releaseOrderHeld`.
- `modules/ordering/mark-paid.ts:164-184,278-283,333-336` -- `isReviewable`, `moveToReview` (mẫu CAS + nhả + tín hiệu + Sheet), thứ tự khóa, nhánh hủy.
- `modules/ordering/order-changed.ts:9,21,30` -- `orderSignalColumns`, `notifyOrderChanged`, `notifyEventOrdersChanged`.
- `modules/ordering/buyer-status.ts:17-31`; `order-view.ts:49`; `my-tickets.service.ts:36,170` (`pendingOrders`); `event-overview-read.ts:33-43` (không đổi, Quyết định 5).
- `modules/ordering/buyer-email-jobs.ts:57,64,114-145`, `buyer-email.ts:152` -- email theo Đơn (mẫu `ORDER_REJECTED`). `event-change-email-jobs.ts:51,102` -- mẫu job gốc + `fanOut` + `derivedJobId`. `ordering-jobs.module.ts` -- đăng ký handler worker.
- `modules/ticketing/sheet-row-changed-queue.ts:32,41` -- `enqueueSheetRowChanged`, `SheetRowChangedQueues` (không đổi). `modules/ticketing/schema.ts:7,14,88` -- Vé, `TICKET_CANCEL_REASON.EVENT_CANCELLED`. `modules/ticketing/check-in.ts:105,136-139` -- `event_checkins_changed`; quét Sự kiện hủy đã ra `CANCELLED` (không đổi).
- `modules/payment/reconciliation-worker.ts:159-174` -- cổng trạng thái của Đối soát bù (`not_open` khi Đơn khác `pending`/`expired`) và nhánh `expired`. `modules/ordering/reconciliation-jobs.ts:78-81,128,152-165,175` -- `reconcileCheckpoints` (trả `[]` khi Đơn khác `pending`/`expired`), `orderForReconciliation`, `reconcilableOrderIdsOf`, `scheduleNextReconciliation`. `modules/ordering/mark-paid.ts:330` -- lối tắt `already_settled` của nguồn `reconciliation`, chạy trước bước 3. `modules/payment/ipn-processor.ts:195-236` -- `payment_events` `ON CONFLICT DO NOTHING` → `duplicate`: khoản tiền IPN đã ghi thì Đối soát bù không ghi lần hai.
- `modules/payment/review-actions.ts:63-91,297-308` -- `closesOnly`, `reviewActionsFor`, `apply`. `modules/payment/ipn-processor.ts:168-169,329` -- tạo mục `event_cancelled` (không đổi). Nơi dựng `ReviewItemDetail` ở `reporting` (thêm `cancelReason`).
- `platform/audit/audit.ts:97-108` -- nhóm `event.*`. `platform/realtime/notify.ts:22`.

**Contracts** (`packages/contracts/src`): `jobs.ts:52,182-192` (queue mới, `BuyerEmailKind`), `order.ts:410` (`BuyerOrderView`), `my-tickets.ts:96` (`MyPendingOrder`), `errors.ts` (mã mới), contract `ReviewItemDetail`, contract `EventCancelPreview` mới.

**Test mẫu:** `apps/api/test/event/event-change-email.test.ts:490-520` (worker thật: `moduleRef.init()`, cấu hình queue retry/dead-letter, job gốc → job con); `apps/api/test/event/event-status.test.ts:292` (cách ly: Sự kiện thật của BTC khác qua đường BTC mình → 404); `apps/api/test/payment/reconciliation.test.ts`; `apps/api/test/payment/review-actions.test.ts:315-337,692-702`; `apps/api/test/integration/sheet-row-changed.test.ts:129-246` (cùng tx, rollback); `apps/api/test/organizer/isolation.test.ts`. Dữ liệu giả của web dùng các contract trên: `apps/web/e2e/**`, `apps/web/test/**`.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/*` -- những gì cần thêm:
  - queue `ORDERING_EVENT_CANCELLED` (+ dead-letter), payload `{eventId}`;
  - `BuyerEmailKind.EVENT_CANCELLED`;
  - mã 403 `CHECKIN_EVENT_CANCELLED`;
  - `BuyerOrderView.moneyReceived`, `MyPendingOrder.event.ended`, `cancelReason` cho Đơn trong `ReviewItemDetail`;
  - `EventCancelPreview`.

  Đây là hợp đồng chung api/web.
- [x] `apps/api/src/modules/ticketing/*` -- hàm công khai hủy mọi Vé `valid` của Sự kiện (`event_cancelled`) trong `tx`, trả số Vé -- flow không ghi bảng mô-đun khác trực tiếp.
- [x] `apps/api/src/modules/ordering/*` -- các việc:
  - hàm công khai hủy Đơn của Sự kiện trong `tx` (pending + nhả `held`; paid, review), trả id Đơn đổi;
  - phát `order_changed` cho mọi Đơn của Sự kiện và một `event_orders_changed`; sửa doc của `notifyEventOrdersChanged` cho đúng: tín hiệu cấp Sự kiện của lệnh hủy mang `id` = id Sự kiện;
  - job gốc `ordering.event-cancelled` (enqueue + handler fan-out email và Sheet). Hàm fan-out nhận cỡ lô (mặc định 500) để test chạy được nhiều lô; doc mô tả đúng cách đọc Đơn (một câu đọc id, hay keyset theo lô);
  - kind email `EVENT_CANCELLED` + mẫu trong `buyer-email.ts`;
  - sửa nhánh hủy của `markPaid`. Đơn đã `cancelled`(`event_cancelled`) có tiền về: ngoài email, phát `notifyOrderChanged`, vì `moneyReceived` của Đơn đổi;
  - `buyerStatusOf` cho `expired`; `moneyReceived`; `event.ended` cho `pendingOrders`;
  - đọc cho `cancel-preview`.

  Ứng với AC 7.1 và các mục hoãn:
  - "Story 7.1/7.2. Đơn `review` chỉ có mục `event_cancelled`…";
  - "Story 7.1. Khi có đường hủy Sự kiện, Đơn chưa có link…" (phần api);
  - "Story 7.1. Khi hủy Sự kiện, phát `order_changed`…";
  - "Story 7.1. Chốt cách tính doanh thu…" (tín hiệu `event_orders_changed`);
  - "Người mua đã trả tiền mà không có Vé…" (Quyết định 4);
  - "Thẻ Đơn ở 'Vé của tôi'…" (phần api).
- [x] `apps/api/src/modules/ordering/reconciliation-jobs.ts`, `modules/payment/reconciliation-worker.ts`, `modules/ordering/mark-paid.ts` -- Đối soát bù cho Đơn mà lệnh hủy chuyển từ `pending` sang `cancelled`. Đơn đủ điều kiện tra: `cancelled`, `cancel_reason = 'event_cancelled'`, `paid_at IS NULL`, có `payment_link`. Với Đơn này:
  - `reconcileCheckpoints`, `orderForReconciliation`, `scheduleNextReconciliation` và `reconcilableOrderIdsOf` giữ chuỗi mốc như Đơn `pending` (mốc sau link rồi mốc sau hết hạn);
  - worker không trả `not_open`;
  - `markPaid` nguồn `reconciliation` không trả `already_settled` mà đi tiếp bước 3 (Sự kiện đã hủy), nên bên gọi tạo mục `event_cancelled`, có email hủy và tín hiệu.

  Khoản tiền IPN đã ghi thì Đối soát bù ra `duplicate` (khóa `payment_events`), không thêm mục. Ứng với AC 7.1: "tiền về … sau thời điểm hủy, khi IPN hoặc Đối soát bù xử lý → tạo `review_item` loại `event_cancelled`".
- [x] `apps/api/src/flows/event-cancel.flow.ts`, `event-cancel.controller.ts`, `flows.module.ts` -- `cancelEvent` (các bước 1–9 ở Always), route `cancel` và `cancel-preview`.
- [x] `apps/api/src/platform/audit/audit.ts` -- action `event.cancelled`.
- [x] `apps/api/src/flows/ticket-types.flow.ts`, `modules/event/form.service.ts`, `modules/event/event.service.ts` (`updateOrderLimit`), `modules/checkin/checkers.ts` -- 409 `EVENT_CANCELLED`. Ứng với mục hoãn "Sự kiện `cancelled` chỉ bị chặn sửa thông tin…" (phần api), mục trùng "Sự kiện đã hủy vẫn thêm, sửa, xóa được Hạng vé…", và phần api của "Sự kiện `cancelled` đã quá `effective_end_at`… lệch luật".
- [x] `apps/api/src/platform/access/permission.guard.ts` (+ resolver nếu cần) -- 403 `CHECKIN_EVENT_CANCELLED` -- phần api của mục hoãn "Route CTV…".
- [x] `apps/api/src/modules/payment/review-actions.ts` (+ `reporting` cho `cancelReason`) -- luật Đơn `cancelled`(`event_cancelled`)/`refunded`. Sửa ca test "Sự kiện đã hủy: Đã hoàn tay đóng mục, Đơn giữ review" (`review-actions.test.ts:692-702`) và bảng thuần (:315-337) theo luật mới.
- [x] `apps/api/test/**` -- test cần có:
  - flow: mọi dòng của I/O Matrix; hủy khi có Đơn `pending` thì `held` về đúng; rollback thì không có job, tín hiệu, audit;
  - cách ly: Owner BTC A gọi `cancel` và `cancel-preview` cho Sự kiện thật của BTC B qua `/v1/orgs/A/…` → 404 `EVENT_NOT_FOUND`, Sự kiện, Đơn, Vé của B không đổi (mẫu `event-status.test.ts:292`);
  - AC thứ nhất: "Vé của tôi" của người mua có Đơn `paid` sau khi hủy (`GET /v1/me/tickets`: Vé hiện trạng thái hủy, không có QR), không chỉ Đơn chờ;
  - kịch bản AC: Đơn `review` lệch tiền → Ghép đủ → `paid` → hủy → "Đã hoàn tay" đóng mục lệch tiền, kể cả sau khi Đơn `refunded`;
  - job gốc, theo mẫu `sheet-row-changed.test.ts`: email đúng người nhận (Quyết định 4), id cố định, mỗi Đơn `event_cancelled` một job Sheet, chạy lại không gửi lặp; chạy với cỡ lô nhỏ (vd. 2) qua nhiều lô mà không sót, không trùng;
  - worker thật (mẫu `event-change-email.test.ts:490-520`): cấu hình queue `ordering.event-cancelled` (retry có backoff, dead-letter); hủy qua HTTP → job gốc `completed` → email tới đúng người nhận, có job Sheet;
  - `markPaid`: `expired` → `cancelled` (kèm `order_changed` + `event_orders_changed` của Đơn đó); `cancelled`(`event_cancelled`) giữ nguyên, email không lặp, có `order_changed`;
  - Đối soát bù: Đơn `pending` có link bị lệnh hủy chuyển `cancelled`, IPN mất, Tingee trả thành công → mục `event_cancelled`, email hủy, Đơn giữ `cancelled`, mốc kế vẫn được hẹn; IPN đã ghi khoản đó → `duplicate`, không thêm mục;
  - chặn sửa; route CTV;
  - `cancel-preview`;
  - route mới trong `isolation.test.ts`.
- [x] `apps/web/e2e/**`, `apps/web/test/**` -- thêm trường mới vào dữ liệu giả để web parse được (không đổi giao diện).
- [ ] `_bmad-output/implementation-artifacts/deferred-work.md` -- chỉ làm ở On Complete, không làm trong lượt code. Đóng:
  - mục "`StatusNotice` chưa có id đối tượng…": đã xử lý từ 6.6, `apps/web/lib/reporting/status-notices.ts:225` thêm `eventId` vào khóa đóng và key React; notice Sự kiện đã hủy là việc của 7.2;
  - phần api của các mục ở trên.
- [ ] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- chỉ làm ở On Complete: nối vào `note` của `epic-4-retro-e4-5-quyet-dinh-can-xu-ly` rằng C2, C3 đã làm ở spec này.

**Acceptance Criteria:**
- Given Sự kiện `published` có 3 Đơn `paid` (một Vé đã check-in), 1 Đơn `pending`, 1 Đơn `review`, when Owner gọi `POST …/cancel`, then sau commit:
  - `GET /v1/me/orders/:code` của cả 5 Đơn trả `buyerStatus = event_cancelled`;
  - stream Trang Đơn, "Vé của tôi" và Check-in nhận tín hiệu;
  - `held` của Hạng vé về như trước khi đặt Đơn `pending`;
  - có job revalidate trang công khai;
  - quét một Vé ra `invalid CANCELLED`.
- Given Sự kiện vừa hủy, when job gốc chạy xong, then mỗi Đơn thuộc diện nhận có đúng một email hủy với nội dung theo Always, mỗi Đơn `event_cancelled` có một job `sheet_row_changed`, và chạy lại job gốc không thêm email.

## Design Notes

- **Job gốc thay cho enqueue từng Đơn trong `tx`:** Sự kiện có thể có 5.000 Đơn. Enqueue khoảng 10.000 job (email + Sheet) ngay trong transaction đang giữ khóa `FOR UPDATE` của Sự kiện sẽ kéo dài khóa. Một job gốc id cố định enqueue trong `tx` vẫn thỏa "cùng `tx`" (AC 7.1). Job gốc liệt kê Đơn bằng `cancel_reason = 'event_cancelled'`, đúng tập flow vừa đổi: Đơn `pending` bị hủy cũng mang lý do này vì CHECK bắt buộc. Tiền lệ là `fanOutEventChangeEmail` (3.10). Email theo Đơn dùng `buyerEmailJobId`, nên luồng `markPaid` gửi sau cũng không trùng.
- **"Từng có Vé":** Đơn `cancelled`(`event_cancelled`) có `paid_at` (gồm Đơn 0đ) hoặc có dòng `tickets` của Đơn. Không dựa vào `status` Vé, vì Vé đã thành `cancelled`.
- **Realtime:** `pg_notify` gộp payload trùng trong cùng `tx`. Có thể phát `order_changed` cho mọi Đơn bằng một câu `SELECT pg_notify(…) FROM orders WHERE event_id = $1`, payload đúng `RealtimeSignal`.
- **Đối soát bù sau khi hủy:** trước 7.1, Đơn `pending` của Sự kiện đã hủy vẫn `pending`, nên Đối soát bù tra được và `markPaid` tạo mục. Từ 7.1, lệnh hủy chuyển Đơn này sang `cancelled`, mà cả ba chỗ (`reconcileCheckpoints`, cổng `not_open` của worker, lối tắt `already_settled`) đều chỉ nhận `pending`/`expired`. Điều kiện `paid_at IS NULL` loại Đơn `paid` bị hủy: khoản tiền của Đơn đó đã ghi. Đơn `review` bị hủy đã dừng chuỗi tra từ lúc vào `review`. Khóa `payment_events` chống ghi trùng khi IPN đã tới trước.
- **`moneyReceived`:** UX chỉ thêm câu hoàn tiền cho "Đơn đã trả tiền". Đơn `review` không ghi `paid_amount` (AD-28) nên phải xét thêm `review_item`. Đơn 0đ có `paid_amount = 0`, nên không có câu hoàn tiền.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm test` -- expected: api và web Vitest xanh (Postgres của `scripts/dev-env.sh`).
- `pnpm lint:deps` -- expected: không vi phạm đồ thị mô-đun (`flows` gọi service công khai; mô-đun không gọi `flows`).
- `pnpm test:e2e` -- expected: Playwright web xanh với dữ liệu giả có trường mới.

**Manual checks (if no CLI):**
- `pnpm dev` (Tingee fake): tạo Sự kiện có Đơn `paid` và `pending`, gọi `POST …/cancel` bằng phiên Owner, rồi xem email trong hộp thư dev, `GET /v1/me/orders/:code`, và Cần xử lý.

## Implementation Notes

Vòng 1 (đã hoàn code do `bad_spec`, xem Spec Change Log; các ghi chú dưới đây vẫn đúng cho thiết kế cần giữ):

- **"Có `review_item`" đọc qua cổng:** `ordering` không được đọc `review_items` của `payment` (AD-10: `payment → ordering`). `ordering/review-items-port.ts` khai báo cổng `ORDER_REVIEW_ITEMS`; `payment/order-review-items.ts` cài đặt và xuất toàn cục (`@Global()`, nạp qua `PaymentProcessingModule` nên có ở cả vai api lẫn worker), như `CHECKER_ACCESS_RESOLVER`. Dùng cho `moneyReceived`, người nhận và nội dung email hủy, job gốc.
- **Người nhận email:** `ordering/event-cancel.ts` › `cancelEmailEligibilityOf` dùng chung cho job gốc và handler email: từng có Vé (`paid_at` hoặc có dòng `tickets`, qua `ticketing.ordersWithTickets`) hoặc có tiền về (`paid_amount > 0` hoặc có `review_item`). `cancel-preview` đếm `user_id` của Đơn `paid`/`review` (Đơn chỉ vào `review` cùng `tx` với một `review_item`).
- **Job gốc:** job Sheet do job gốc tạo có id suy từ id job gốc và id Đơn, nên chạy lại cũng không tạo thêm job Sheet (mạnh hơn "lặp vô hại"). Job gốc chèn theo lô 500 Đơn bằng `boss.insert` vào hai queue đích; worker `ensure` cả hai queue trước khi đăng ký.
- **Tín hiệu `event_orders_changed`/`event_checkins_changed` của lệnh hủy:** `id` = id Sự kiện (như `checkIn`).
- **Chặn sửa:** kiểm `cancelled` nằm trong `event.lockEventForTicketTypes` (chỉ các lệnh ghi Hạng vé và câu hỏi form gọi hàm này), trong `updateOrderLimit` và trong `setCheckerStatus` (restore).

Vòng 2 (dựng lại từ bản vòng 1 trong stash, thêm phần của Spec Change Log):

- **Đối soát bù:** luật `isUnpaidEventCancelled` (`ordering/reconciliation-jobs.ts`) dùng chung cho lịch mốc (`reconcileCheckpoints` qua trường `unpaidEventCancelled` của `ReconcileSchedule`), cổng `not_open` của worker và lối tắt `already_settled` của `markPaid`. `reconcilableOrderIdsOf` (mở lại dịch vụ, 4.2) lấy Đơn này trong cùng cửa sổ `expires_at` + 24 giờ như Đơn `expired`; spec không nêu cửa sổ, nên chọn như vậy để không tra lại mọi Đơn hủy cũ.
- **Queue job gốc:** thêm `burstWhenBatchFull: true` (lô 2), để backlog sau lúc worker ngừng chạy được dọn nhanh; test worker thật cần điều này.
- **Job gốc:** `fanOutEventCancelled` nhận `chunkSize` (mặc định 500), đọc keyset `id > id cuối lô trước`.
- **Kiểm chứng (29/11/2026):** `pnpm typecheck`, `pnpm lint:deps` sạch; `pnpm test`: api 2.067, web 518, contracts 416 xanh; `pnpm test:e2e`: 1.445 xanh, 1 đỏ ở `apps/web/e2e/event-image.spec.ts:346` (android-chromium, ca chập chờn có từ trước, mục hoãn `story: E2-8`, đã thêm dòng "Gặp lại").
- **Rủi ro còn lại (từ báo cáo dựng code):** nếu API tra của Tingee trả mã giao dịch khác mã trong IPN cho cùng một khoản, Đối soát bù trên Đơn `cancelled`(`event_cancelled`) đã có khoản qua IPN sẽ tạo mục `event_cancelled` thứ hai. Phụ thuộc câu hỏi còn mở với Tingee (action item "Chốt với Tingee").

- Kiểm thủ công (29/11/2026): "`pnpm dev` (Tingee fake): tạo Sự kiện có Đơn `paid` và `pending`, gọi `POST …/cancel` bằng phiên Owner, rồi xem email trong hộp thư dev, `GET /v1/me/orders/:code`, và Cần xử lý." — đạt. Agent kiểm trên stack dev local (turbo dev: api, worker, web, Tingee fake; BTC demo của `pnpm db:seed`), bằng script HTTP và trình duyệt. Kết quả:
  - Sự kiện có phí: Đơn A 2 Vé trả qua Tingee fake (`paid`, email Vé); Đơn B để chờ (`awaiting_payment`, có link).
  - `cancel-preview`: `{validTickets: 2, emailBuyers: 1}`; `POST …/cancel` 200 `cancelled`; hủy lần hai 409 `EVENT_STATUS_CONFLICT`; sửa và thêm Hạng vé, giới hạn Đơn sau khi hủy: 409 `EVENT_CANCELLED`.
  - Mailpit: A nhận "Sự kiện đã hủy · <tên>" có mã Đơn, "Số tiền đã trả: 100.000đ", "Vé của Đơn này không còn hiệu lực.", "BTC sẽ liên hệ hoàn tiền."; B không nhận email nào.
  - `GET /v1/me/orders/:code`: A và B đều `event_cancelled`, không còn Vé; `moneyReceived` A `true`, B `false`. "Vé của tôi" của A: cả hai Vé `cancelled`, Chi tiết Vé `qr: null`, `eventCancelled: true`. Availability: `eventReason: cancelled`, còn 98 suất (chỗ giữ của B đã nhả).
  - B trả tiền sau khi hủy: Đơn giữ `cancelled`, `moneyReceived` thành `true`, có email hủy chỉ kèm câu hoàn tiền. Trang Cần xử lý (trình duyệt) có mục "Sự kiện đã hủy" của Đơn B, Đơn ở trạng thái "Đã hủy", chỉ hai nút "Đã hoàn tay" và "Bỏ qua".

## Spec Change Log

- **Vòng review 1 (29/11/2026), `bad_spec`.**
  - **Phát hiện kích hoạt:** Triage #1 (Blind Hunter, Edge Case Hunter). Lệnh hủy chuyển Đơn `pending` sang `cancelled`, nhưng Đối soát bù chỉ tra Đơn `pending`/`expired`:
    - `reconciliation-worker.ts:159` trả `not_open`;
    - `reconcileCheckpoints` trả `[]`;
    - `markPaid` trả `already_settled` trước bước 3.

    Người mua trả tiền ngay trước khi hủy mà IPN mất thì khoản tiền không thành mục Cần xử lý, không có email, không vào danh sách hoàn tiền 7.2. Trước 7.1 thì Đối soát bù vẫn bắt được. Spec bỏ sót đường Đối soát bù dù AC 7.1 nêu "IPN hoặc Đối soát bù".
  - **Đã sửa (ngoài khối frozen):**
    - Code Map: thêm Đối soát bù và test mẫu.
    - Tasks: thêm task Đối soát bù và tín hiệu cho Đơn đã `cancelled`(`event_cancelled`) có tiền về (Triage #2). Thêm test: cách ly (#4), worker thật và cấu hình queue (#3), tín hiệu `markPaid` (#5), nhiều lô (#6), "Vé của tôi" của người mua đã trả tiền (#8), Đối soát bù. Thêm cỡ lô làm tham số (#6, #7) và sửa doc `notifyEventOrdersChanged` (#9).
    - Ghi rõ sổ sách `deferred-work.md`/`sprint-status.yaml` chỉ làm ở On Complete (vòng 1 đã ghi sớm, đã hoàn).
    - Design Notes: thêm "Đối soát bù sau khi hủy".
  - **Trạng thái xấu cần tránh:** khoản tiền về sau khi hủy không có dấu vết khi IPN mất; test xanh mà worker job gốc chưa từng chạy.
  - **KEEP** (vòng 1 làm đúng, phải giữ khi dựng lại; bản vòng 1 nằm ở git stash "7.1-a vòng 1 (trước bad_spec, 29/11/2026)", dùng để tham khảo):
    - flow `flows/event-cancel.flow.ts` + controller; bước Sự kiện là `cancelEventRow` trong `event-status.service.ts` (khóa `FOR UPDATE` theo `orgScope`, `statusConflict`, CAS);
    - `ordering/event-cancel.ts`: `cancelOrdersOfEvent` hai câu CAS (pending rồi paid/review) + `releaseOrdersHeld` gộp theo Hạng vé; luật nhận email `cancelEmailEligibilityOf` dùng chung cho job gốc và handler email;
    - `ticketing/event-cancel.ts`: `cancelTicketsOfEvent`, `validTicketCountOfEvent`, `ordersWithTickets`;
    - job gốc `event-cancelled-jobs.ts`: `boss.insert` theo lô, id job con cố định (`childJobId` cho Sheet, `buyerEmailJobId` cho email), worker `ensure` hai queue đích trước khi đăng ký;
    - cổng `ORDER_REVIEW_ITEMS` (`ordering/review-items-port.ts`, cài ở `payment/order-review-items.ts`, `@Global()` qua `PaymentProcessingModule`);
    - `notifyEventOrdersCancelled` một câu `SELECT pg_notify(…) FROM orders`;
    - `settleEventCancelled` trong `markPaid`;
    - `isClosedOrder` xét trước trong `reviewActionsFor`, `closesOnly` gồm Đơn đã đóng;
    - guard `EVENT_CANCELLED` trong `lockEventForTicketTypes`, `updateOrderLimit`, `setCheckerStatus` (restore);
    - `cancelled` trong `CheckerEventAccess` và `PermissionGuard.eventRoute` xét trước `ended`;
    - mẫu email `buildEventCancelledEmail`;
    - test `apps/api/test/event/event-cancel.test.ts` (17 ca) và các test cũ đã sửa theo luật mới.

## Review Triage Log

Lớp: BH = Blind Hunter, EC = Edge Case Hunter, VG = Verification Gap. Lượt 1 (29/11/2026).

| # | Lớp | Phát hiện | Verdict | Route | Bằng chứng |
|---|-----|-----------|---------|-------|------------|
| 1 | BH, EC | Đối soát bù bỏ sót tiền về cho Đơn `pending` mà lệnh hủy chuyển sang `cancelled`(`event_cancelled`) | high | bad_spec | `reconciliation-worker.ts:159` trả `not_open` khi Đơn khác `pending`/`expired`; `reconcileCheckpoints` (`reconciliation-jobs.ts:78-81`) trả `[]`; `markPaid` nguồn `reconciliation` trả `already_settled` trước bước 3. Trước 7.1 Đơn này vẫn `pending` nên Đối soát bù tạo được mục. AC 7.1 đòi "IPN hoặc Đối soát bù". |
| 2 | VG, EC | Tiền về cho Đơn đã `cancelled`(`event_cancelled`) không phát `order_changed`, trong khi `moneyReceived` đổi | medium | patch | `settleEventCancelled` chỉ enqueue email ở nhánh này; `ipn-processor.ts` chỉ phát `org_review_items_changed`; stream Trang Đơn và "Vé của tôi" chỉ nhận `order_changed` theo id Đơn. Đưa vào Tasks vì vòng này dựng lại code. |
| 3 | VG, BH | Worker job gốc không chạy trong test nào, cấu hình queue không được kiểm | medium | patch | `event-cancel.test.ts:851` chỉ `compile()`, không chạy `onApplicationBootstrap`; không test nào gửi job `ordering.event-cancelled` qua worker. Đưa vào Tasks. |
| 4 | VG | Không có test hủy Sự kiện thật của BTC khác qua đường BTC mình | medium | patch | Test chỉ dùng id ngẫu nhiên; route anh em có ca này (`event-status.test.ts:292`). Đưa vào Tasks. |
| 5 | VG | Tín hiệu ở nhánh Sự kiện đã hủy của `markPaid` không được kiểm | low | patch | `event-cancel.test.ts:700` không kiểm tín hiệu dù file có bộ thu `LISTEN`. Đưa vào Tasks. |
| 6 | VG, BH | Vòng lô của job gốc chỉ chạy một lô trong test | low | patch | Mọi test dùng 5 Đơn, `EVENT_CANCELLED_CHUNK = 500` không được test nào dùng. Đưa vào Tasks (cỡ lô làm tham số). |
| 7 | BH | `fanOutEventCancelled` đọc mọi Đơn bằng một câu, doc lại nói đọc theo lô | low | patch | Code là một `select` không `LIMIT` rồi `slice` trong bộ nhớ. Đưa vào Tasks: doc phải khớp code. |
| 8 | BH | Comment trong test AC nói "Vé của tôi" có Vé đã hủy, nhưng test chỉ kiểm Đơn chờ | low | patch | `event-cancel.test.ts:489-493` chỉ gọi `GET /v1/me/tickets` bằng cookie của người mua có Đơn `pending`. Đưa vào Tasks. |
| 9 | BH | Payload realtime dựng bằng SQL trong `ordering`; doc của `notifyEventOrdersChanged` nói `id` là id Đơn, nhưng lệnh hủy dùng id Sự kiện | low | patch | Payload khớp `RealtimeSignal` hiện tại, chuyển helper vào `platform` không có hại cụ thể nào; chỉ sửa doc. |
| 10 | BH | `moneyReceived` vẫn `true` sau khi Đơn đã hoàn hoặc mục bị bỏ qua | low | reject | Nghĩa của trường nằm trong khối frozen (`paid_amount > 0` hoặc có `review_item`), đổi là sửa spec. Ghi mục hoãn cho 7.2: web không có trạng thái `refunded` nên không tắt được câu "BTC sẽ liên hệ hoàn tiền". |
| 11 | BH | Thêm một câu đọc `review_items` cho mọi lần xem Đơn `pending` | low | reject | Người dùng không gặp; sửa phải thêm nhánh. |
| 12 | BH | Chống email lặp chỉ còn hiệu lực khi pg-boss còn giữ dòng job (mặc định 7 ngày) | low | reject | Cơ chế đã có từ 3.8 và `jobs.ts` đã ghi giới hạn này. Email thứ hai sau vài tuần là báo cho một khoản tiền mới. |
| 13 | BH | Handler email `event_cancelled` không xét Đơn `refunded` | low | reject | Hiện chưa có đường `cancelled`(`event_cancelled`) → `refunded` (7.2). Ghi mục hoãn cho 7.2 cùng #10. |
| 14 | BH | Link chia sẻ Vé không báo "Sự kiện đã hủy" | false | reject | AD (`epic-7-context.md:105`) và UX (`:157`): link chia sẻ của Vé hay Sự kiện đã hủy trả 404 chung, hiện `empty-state` chung. |
| 15 | BH | Flow bỏ số Đơn/Vé đếm được, không ghi log | low | reject | Audit `event.cancelled` đã ghi người và lúc hủy; số Đơn, Vé tra lại được từ DB theo `cancel_reason`. |
| 16 | BH | Trường bắt buộc mới buộc web và api deploy theo thứ tự | low | reject | Chưa có production (Epic 9). Zod object bỏ khóa lạ, nên web cũ đọc được api mới; chỉ cần deploy api trước. |
| 17 | BH | `cancel-preview` vẫn trả số cho Sự kiện nháp/đã hủy, và đếm bằng luật khác luật gửi email | false | reject | Lúc hủy, tập Đơn `paid`/`review` trùng tập nhận email (Đơn `pending` không có Vé hay mục). Spec không đòi 409 cho preview; test đã kiểm số về 0 sau khi hủy. |
| 18 | EC | Hơn 65.535 Đơn `pending` sẽ vượt giới hạn tham số của `releaseOrdersHeld` | low | reject | Đơn `pending` chỉ là Đơn đang giữ chỗ và hết hạn sau vài phút; không thể có số lượng đó. |
| 19 | EC | Đơn `refunded` hay `cancelled`(`rejected`) có tiền về sau khi hủy không nhận email | false | reject | Đúng khối frozen: chỉ Đơn `cancelled`(`event_cancelled`) được enqueue email. |
| 20 | EC | `MyPendingOrder.event.ended` luôn `false` | low | reject | `my-tickets.service.ts:197-200` lọc bỏ Sự kiện đã kết thúc trước khi trả. Trường đúng chữ khối frozen, bỏ trường là sửa spec. Ghi mục hoãn cho 7.1-b: mục hoãn thẻ Đơn chỉ còn ca danh sách cũ trên web. |

Lượt 2 (29/11/2026, sau vòng lặp `bad_spec`).

| # | Lớp | Phát hiện | Verdict | Route | Bằng chứng |
|---|-----|-----------|---------|-------|------------|
| 21 | VG | Khôi phục CTV khi Sự kiện vừa đã hủy vừa quá giờ kết thúc: chưa có test chốt `EVENT_CANCELLED` xét trước `EVENT_ALREADY_ENDED` | low | patch | `checkers.ts:172-173`; Sự kiện trong `event-cancel.test.ts:1004` kết thúc năm 2099, còn `checkers.test.ts:392-417` không có Sự kiện đã hủy. Đổi thứ tự hai kiểm thì không test nào fail. |
| 22 | BH | Header `ordering/event-cancel.ts` nói số Người mua của `cancel-preview` dùng chung luật nhận email, nhưng preview đếm theo trạng thái `paid`/`review` | low | patch | `event-cancel.ts:12` và `cancelEmailBuyerCountOf` (`inArray(status, SETTLED_STATUSES)`). Phần "đếm bằng luật khác": carried #17. Sửa doc cho đúng: preview đếm theo trạng thái, hai tập trùng nhau lúc hủy. |
| 23 | BH | Comment nhánh `pending` của `settleEventCancelled` nêu hai ca không xảy ra được ("IPN chờ lệnh hủy xong", "Đơn tạo trước khi hủy mà lệnh hủy chưa chạm") | low | patch | TX1 `placeOrder` khóa Sự kiện `FOR SHARE`; lệnh hủy khóa `FOR UPDATE` rồi hủy mọi Đơn `pending`; IPN chờ khóa thì thấy Đơn đã `cancelled` (test IPN chen giữa). Nhánh `pending` chỉ là phòng hờ: sửa comment. |
| 24 | BH | `moneyReceived` vẫn `true` với Đơn đã hoàn hoặc mục đã đóng; handler email không xét `refunded` | low | reject | carried #10, #13: code ở `order-view.ts`, `event-cancel.ts`, `buyer-email-jobs.ts` vẫn như dòng đó mô tả; mục hoãn `story: 7.2` đã ghi. |
| 25 | BH | Mỗi Đơn một `pg_notify` trong transaction hủy | low | reject | Khối frozen bước 8 đòi `order_changed` cho mọi Đơn của Sự kiện; đổi sang tín hiệu cấp Sự kiện là sửa spec. Chuyện payload dựng bằng SQL: carried #9. |
| 26 | BH | Câu keyset của job gốc không có index `(event_id, id)` | low | reject | Job chạy một lần mỗi Sự kiện; 5.000 Đơn với lô 500 là khoảng 50.000 dòng đọc qua `orders_event_id_created_at_idx`, không đáng kể. |
| 27 | BH | Mỗi Đơn một job `sheet_row_changed` kể cả khi Sự kiện chưa kết nối Sheet | low | reject | Khối frozen bước 6 chọn mỗi Đơn một job; handler của `integration` bỏ qua Sự kiện chưa kết nối. Đổi là sửa spec. |
| 28 | BH, EC | Đối soát bù vẫn tra Đơn hủy theo Sự kiện chưa ghi nhận tiền tới hết mốc dù khoản tiền đã ghi (kể cả Đơn gốc `review` hay `expired` khi mở lại dịch vụ) | low | reject | Mỗi lần tra thêm chỉ ra `duplicate` (khóa `payment_events`); Tasks chủ ý giữ mốc kế. Dừng sớm phải thêm guard đọc `payment_events`. |
| 29 | BH | Chưa có test CTV của Sự kiện gọi `cancel`/`cancel-preview` | false | reject | CTV không phải thành viên BTC (`checkers` tách khỏi `members`); guard route BTC chỉ xét thành viên nên CTV nhận 403 như người ngoài. Ca người ngoài: `event-cancel.test.ts:582`; Owner BTC khác cho mọi route BTC: `isolation.test.ts:252`. |
| 30 | BH | `cancelEventRow` chép logic khóa/CAS của `EventStatusService.transition` | low | reject | Không có hại cụ thể nào trong story này; gom lại là refactor, nhiều hơn một sửa trực tiếp. |
| 31 | BH | Chống email lặp chỉ còn hiệu lực khi pg-boss còn giữ dòng job | low | reject | carried #12 (BH, EC lượt 2 cùng nêu). |
| 32 | BH | Câu đọc `review_items` trên đường đọc Trang Đơn | low | reject | carried #11. |
| 33 | BH | Không có audit cấp Đơn cho lệnh hủy hàng loạt và nhánh `markPaid` | low | reject | Nhất quán với các chuyển trạng thái do hệ thống làm, vốn không audit theo Đơn (vd. `moveToReview`); audit `event.cancelled` đã phủ lệnh hủy. |
| 34 | VG | `MyPendingOrder.event.ended` không bao giờ `true` | low | reject | carried #20 (mục hoãn `story: 7.1-b` đã ghi). |
| 35 | EC | Hơn 65.535 Đơn `pending` vượt giới hạn tham số | low | reject | carried #18. |
| 36 | EC | Đơn `cancelled`(`rejected`)/`refunded` có tiền về sau khi hủy không nhận email | false | reject | carried #19. |
