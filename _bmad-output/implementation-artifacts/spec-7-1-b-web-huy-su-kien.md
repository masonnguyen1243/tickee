---
title: 'Story 7.1-b: web hủy Sự kiện'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'cdab8bf53d2adc4ee35e4ac059653a2acf91bad8'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-7-1-a-api-huy-su-kien.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** API hủy Sự kiện (7.1-a) chưa có nút nào gọi. Sau khi hủy, các màn còn sai: tab Hạng vé, Form mua cho sửa rồi nhận 409; tab Check-in bật "Khôi phục" và ghi "Hết hạn lúc <giờ tương lai>"; Màn quét của CTV báo "Chưa tải được"; Trang Đơn hứa hoàn tiền cả với Đơn chưa trả; `Dialog` "Đã hoàn tay" nói Đơn chuyển "Đã hoàn tay" trong khi API chỉ đóng mục (FR-33, UX-DR41).

**Approach:** Thêm khu "Hủy Sự kiện" ở tab Cài đặt: `Dialog` nêu hậu quả bằng số liệu `cancel-preview` và chỉ bật nút xác nhận khi gõ đúng tên Sự kiện. Sửa các màn trên theo dữ liệu 7.1-a đã trả: `status`, `moneyReceived`, `cancelReason`, `CHECKIN_EVENT_CANCELLED`. Mỗi màn có e2e.

**Quyết định của Mason (29/11/2026) cho 7.1-a, áp dụng tiếp:** Story 7.1 tách đôi, 7.1-b chỉ làm web. Sự kiện `published`/`hidden` đã quá `effective_end_at` vẫn hủy được. Doanh thu Tổng quan về 0 sau khi hủy; danh sách hoàn tiền là 7.2.

**Quyết định (Mason, 29/11/2026) cho 7.1-b:**
1. E4-10 F3: tách `su-kien/ticket-types-editor.tsx` trong spec này, trước khi thêm `readOnly`. Chuyển `OrderLimitField` sang `su-kien/order-limit-field.tsx`, `TicketTypeForm` và `DeleteDialog` sang `su-kien/ticket-type-dialogs.tsx`. Bước tách chỉ di chuyển code, không đổi hành vi; e2e `ticket-types.spec.ts` phải xanh trước khi thêm `readOnly`. `purchase-form-editor.tsx` không chạm (tab dùng `PurchaseFormReview`), nên F3 của file đó vẫn mở.
2. Thẻ Đơn: giữ `MyPendingOrder.event.ended`, thẻ dùng trường này khi `true`. Ca danh sách cũ (trang mở từ trước mốc kết thúc, chưa tải lại) được chấp nhận: bấm "Tiếp tục thanh toán" thì Trang Đơn hỏi API và hiện đúng câu đã kết thúc, còn đếm ngược chỉ kéo dài trong thời gian giữ chỗ.

## Boundaries & Constraints

**Always:**
- **Khu "Hủy Sự kiện"** ở tab Cài đặt, chỉ hiện khi Sự kiện `published`/`hidden`, kể cả đã quá giờ kết thúc. Nút `button-destructive` "Hủy Sự kiện". Bấm nút thì gọi `GET …/cancel-preview` (nút hiện spinner, chặn bấm lặp), rồi mở `Dialog`:
  - Hậu quả theo số liệu, mẫu UX: "Ngừng bán ngay. Mọi Vé ({validTickets}) sẽ bị vô hiệu, kể cả Vé đã check-in. Email gửi tới {emailBuyers} Người mua. Bạn tự hoàn tiền ngoài Tickee. Không hoàn tác được." Số 0 thì bỏ câu tương ứng hoặc đổi sang câu "chưa có".
  - Ô "Gõ tên Sự kiện để xác nhận". Nút "Hủy Sự kiện" chỉ bật khi ô khớp đúng tên (so sau `trim()` và `normalize('NFC')`, như `TransferOwnershipDialog`).
  - Esc hoặc "Quay lại" đóng `Dialog`, không gọi API.
- **Kết quả lệnh hủy:**
  - Thành công: dùng `useEventSaved().saved(EventDetail)`, toast "Đã hủy Sự kiện. Email đang được gửi tới Người mua.". Mọi tab đọc lại `status = cancelled`.
  - 409 `EVENT_STATUS_CONFLICT`: đóng `Dialog`, toast "Trạng thái Sự kiện vừa đổi. Đã tải lại.", tải lại Sự kiện.
  - Lỗi khác: banner trong `Dialog`.
  - Lỗi lấy preview: banner tại khu, không mở `Dialog`.
- **Tab chỉ đọc khi Sự kiện `cancelled`:**
  - Hạng vé: không có "Thêm Hạng vé", "Sửa", "Xóa"; ô giới hạn Vé mỗi Đơn và nút "Lưu" bị tắt; thêm banner "Sự kiện đã hủy, không sửa được Hạng vé.".
  - Form mua: thay trình sửa bằng `PurchaseFormReview` và cùng loại banner.
  - Mutation nào trong trang Sự kiện (Hạng vé, câu hỏi form, giới hạn Đơn, khôi phục CTV) gặp 409 `EVENT_CANCELLED` thì tải lại `eventQueryKey`, để tab đang mở chuyển sang chỉ đọc. Banner lỗi của từng trình sửa giữ câu của API.
- **Tab Check-in, Sự kiện `cancelled`:**
  - "Khôi phục" CTV tắt, lý do hiện dưới nút: "Sự kiện đã hủy".
  - 409 `EVENT_CANCELLED` khi khôi phục: toast rồi tải lại, như `EVENT_ALREADY_ENDED`.
  - Link mời: badge "Hết hiệu lực", dòng thời điểm thay bằng "Link hết hiệu lực vì Sự kiện đã hủy.".
- **Màn quét:** 403 `CHECKIN_EVENT_CANCELLED` là lỗi hết quyền (cùng nhóm `CHECKER_REVOKED`/`EVENT_ENDED`), ở cả lúc tải, quét, tra tay và check-in tay. Màn hết quyền ghi "Bạn không còn quyền soát vé…" (câu `NO_LONGER_CHECKER`) và "Sự kiện đã hủy.". Owner/Admin vẫn quét, Vé ra đỏ "Vé đã hủy" như hiện có.
- **Trang Đơn, `event_cancelled`:**
  - Khối trạng thái ghi "Sự kiện đã hủy.". Chỉ khi `moneyReceived` mới thêm "BTC sẽ liên hệ hoàn tiền.". Kèm kênh liên hệ BTC.
  - Badge đầu trang "Đã hủy" (neutral), như `cancelled_by_organizer`.
  - Câu cho trình đọc màn hình (`statusAnnouncement`) theo cùng luật.
- **Trang Đơn, lỗi tải lại** (đã có dữ liệu, lần tải lại lỗi không phải lỗi mạng; `isNetworkError` sai):
  - 401: một dòng "Phiên đăng nhập đã hết hạn." kèm link "Đăng nhập lại" (`withReturnTo` về Trang Đơn).
  - Lỗi khác: một dòng "Chưa cập nhật được trạng thái Đơn." kèm nút "Thử lại" (`refetch`).

  Dòng này hiện ở mọi nhánh (đang trả, Thành công, khối trạng thái) và tự ẩn khi lần tải sau thành công. Lỗi mạng giữ `OFFLINE_TEXT` như hiện có.
- **Thẻ Đơn ở "Vé của tôi":**
  - `event_cancelled` ghi "Sự kiện đã hủy." kèm liên hệ BTC, không có câu hoàn tiền (`MyPendingOrder` không có `moneyReceived`; Trang Đơn ghi đủ).
  - Đơn chờ có `event.ended = true`: bỏ đếm ngược và "Tiếp tục thanh toán", ghi "Sự kiện đã kết thúc. Đơn này không thanh toán được nữa." (câu `EVENT_ENDED_UNPAID`) kèm liên hệ BTC.
- **Chi tiết Vé:** Vé `cancelled` của Sự kiện đã hủy ghi "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.". Đơn 0đ (`receipt.totalAmount = 0`) chỉ ghi "Sự kiện đã hủy.".
- **Cần xử lý, `Dialog` "Đã hoàn tay":**
  - Câu "Đơn X chuyển 'Đã hoàn tay'" chỉ dùng khi Đơn `cancelled` với `cancelReason = rejected` và mục không thuộc loại chỉ hoàn.
  - Đơn `cancelled` (`event_cancelled`) hoặc `refunded`: "Mục rời hàng Cần xử lý; Đơn X giữ nguyên.".
  - Bảng thao tác vẫn đọc `detail.actions` của API.
- Câu chữ dùng chung đặt ở module câu chữ hiện có (`lib/order/status-copy.ts`, `lib/checkin/*`, `lib/reporting/review-queue.ts`), không viết lặp. Nút gọi mạng có spinner và chặn bấm lặp. Chạy được ở 320px. Đạt WCAG 2.2 AA: ô gõ tên có `Label`, lý do tắt nút nối bằng `aria-describedby`.

**Never:**
- Không đổi API, contracts hay migration. 7.1-a đã đủ dữ liệu.
- Không làm banner Tổng quan "{n} Đơn cần hoàn tiền", danh sách hoàn tiền, bộ lọc sẵn của tab Đơn, "Đã hoàn tay" phần 1 (Story 7.2). Câu cho Đơn đã hoàn (`moneyReceived` vẫn `true`) cũng để mục hoãn `story: 7.2` sẵn có.
- Không làm khóa/mở khóa (7.4) hay `voided` (7.5).
- Không chạm `checkin-event-screen.tsx`: mã mới chỉ thêm ở `lib/checkin/checker-view.ts` (E5-5 "tách trước story đầu tiên chạm lại" không áp vào spec này).
- Không chạm `purchase-form-editor.tsx` và `orders-tab.tsx`.
- Không hoàn tác lệnh hủy, không xóa Sự kiện nháp.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Hủy Sự kiện đang bán | `published`, preview `{48, 30}` | `Dialog` có số 48 và 30; gõ đúng tên → nút bật → 200 → toast, badge "Đã hủy", tab chỉ đọc | N/A |
| Gõ sai tên | thiếu dấu, thừa ký tự | nút xác nhận tắt | N/A |
| Thoát `Dialog` | Esc / "Quay lại" | không gọi `POST …/cancel` | N/A |
| Hủy khi trạng thái vừa đổi | API trả 409 `EVENT_STATUS_CONFLICT` | `Dialog` đóng, toast, Sự kiện tải lại | toast info |
| Preview lỗi | 5xx | không mở `Dialog` | banner tại khu |
| Sự kiện nháp / đã hủy | `draft` / `cancelled` | không có khu "Hủy Sự kiện" | N/A |
| Sửa trên trang cũ | tab Hạng vé mở trước khi hủy, bấm Lưu → 409 `EVENT_CANCELLED` | banner câu API, Sự kiện tải lại, tab thành chỉ đọc | banner |
| CTV mở Màn quét | 403 `CHECKIN_EVENT_CANCELLED` | màn hết quyền "Sự kiện đã hủy." | N/A |
| Trang Đơn đã trả | `event_cancelled`, `moneyReceived: true` | "Sự kiện đã hủy." + "BTC sẽ liên hệ hoàn tiền." | N/A |
| Trang Đơn chưa trả | `event_cancelled`, `moneyReceived: false` | chỉ "Sự kiện đã hủy." | N/A |
| Trang Đơn tải lại lỗi | có dữ liệu, refetch 500 / 401 | dòng "Chưa cập nhật được…" + "Thử lại" / "Phiên đăng nhập đã hết hạn." + "Đăng nhập lại" | N/A |
| `Dialog` "Đã hoàn tay" | mục `amount_mismatch`, Đơn `cancelled`(`event_cancelled`) | "Mục rời hàng Cần xử lý; Đơn X giữ nguyên." | N/A |

</frozen-after-approval>

## Code Map

Gốc web `apps/web`; `[ev]` = `app/(dashboard)/btc/[orgId]/su-kien/[eventId]`; `sk` = `app/(dashboard)/btc/[orgId]/su-kien`.

**Contracts (7.1-a, không đổi):** `packages/contracts/src/event.ts:251-269` (`EventCancelPreview`, `eventCancelPreviewApiPath`, `eventCancelApiPath` POST trả `EventDetail`); `errors.ts:271`; `my-tickets.ts:97-100`; `reporting.ts:352-359`.

**Tab Cài đặt:**
- `lib/event/api.ts:153-168`: mẫu `hideEvent`/`endEvent` (`apiRequest`, `schema: EventDetail`) và `eventQueryKey` (:28). Chưa có `cancelEvent` hay hàm lấy preview.
- `[ev]/event-settings.tsx` (488 dòng). `EventSettings` (:479-488) xếp `InfoForm` → `StatusActions` → `GoogleSheetsSection`.
  - `StatusActions` (:300-476) là mẫu cần theo: `useMutation` (:308-323), `useEventSaved` (:88-103, có `saved`, `reload`), `STALE_CODES` (:288), đếm trước khi mở `Dialog` (:326-332), `Dialog` "Kết thúc" (:450-473).
  - Đã có câu cho Sự kiện đã hủy (:361) và `InfoForm` chỉ đọc (:127). Khu mới viết ở file riêng.
- `components/tickee/confirm-dialog.tsx` (`children`, `confirmDisabled`, `asForm`, `pending`, `failure`). Mẫu gõ để xác nhận: `TransferOwnershipDialog`, `app/(dashboard)/btc/[orgId]/thanh-vien/members-manager.tsx:217-334`.

**Tab Hạng vé và Form mua:**
- `sk/ticket-types-editor.tsx`: `TicketTypesEditor` (:615), `TicketTypeForm` (:170), `DeleteDialog` (:363), `OrderLimitField` (:456-553); nút ghi :678-686, :592-597, :526-544.
- `sk/purchase-form-editor.tsx`: `PurchaseFormReview({orgId, eventId})` (:866-903), bản chỉ đọc của bước 4 wizard. Không sửa file.
- `[ev]/event-tabs.tsx:127-141`: mount các tab.
- `sk/event-gate.tsx`: tải Sự kiện. Nơi đăng ký theo dõi lỗi mutation `EVENT_CANCELLED`; mẫu `subscribe` ở `components/tickee/dashboard-shell.tsx:129`.
- `sk/event-status.ts:12`: `cancelled` đã có nhãn "Đã hủy" (danger). `isEventEnded` (:25-27) trả `false` cho `cancelled`; không đổi, vì `test/event-status.test.ts:39` ghim hành vi này.

**Tab Check-in và Màn quét:**
- `lib/checkin/checker-view.ts`: `RESTORE_DISABLED_ENDED` (:32); `checkerRowView(checker, eventEnded)` (:68-79) chỉ nhận boolean, cần mở rộng để biết `cancelled`; `isRestoreEnded` (:118-126); `NO_ACCESS_CODES` (:141-145), `noAccessView` (:156-161).
- `[ev]/checker-list.tsx`: `eventEnded` (:183), lỗi khôi phục (:133-149). `[ev]/action-with-reason.tsx` hiện lý do dưới nút.
- `lib/checkin/invite-view.ts`: đầu vào đã có `eventStatus` (:36-45); badge (:14, :98), `expiry` (:93, :99). `[ev]/checkin-tab.tsx:109-115` gọi hàm này.
- `app/(checkin)/events/[eventId]/checkin-event-screen.tsx` dùng `isNoAccessError`/`noAccessView` (:56, :65, :92-96). Không sửa file này. `lib/checkin/scan-view.ts:39`: `CANCELLED` → "Vé đã hủy" (không đổi).

**Người mua:**
- `lib/order/status-copy.ts:18`: `EVENT_CANCELLED` 'Sự kiện đã hủy — BTC sẽ liên hệ hoàn tiền.', dùng chung cho Trang Đơn và thẻ Đơn. Đổi thành hai câu.
- `app/(buyer)/orders/[code]/order-view.tsx`: `StatusBlock` (:126-132 nhánh hủy), `statusAnnouncement` (:148-165), badge (:305-307), xử lý lỗi (:251-275), `OrderSuccess` return sớm (:279). `order-payment.tsx:145-171` (`offline-line`). `lib/api/errors.ts:35-37` (`isNetworkError`), `lib/auth/return-to.ts` (`withReturnTo`).
- `components/tickee/order-card.tsx`: `AwaitingPayment` (:48-61), `Footer` (:77-99).
- `app/(buyer)/tickets/[ticketId]/ticket-detail.tsx:32` (`TICKET_EVENT_CANCELLED`), :218.

**Cần xử lý:**
- `app/(dashboard)/btc/[orgId]/can-xu-ly/review-actions.tsx`: `refundsOrder` (:224-226) bỏ qua `cancelReason`; `refundDescription` (:236-244).
- Câu chữ: `lib/reporting/review-queue.ts`.
- API để đối chiếu: `apps/api/src/modules/payment/review-actions.ts:63-96` (`isClosedOrder`, `closesOnly`).

**Test mẫu:** Vitest chỉ test lib thuần (`test/checker-view.test.ts`, `checker-invite-view.test.ts:118-124`, `review-queue.test.ts`). e2e mock bằng `page.route`: `event-settings.spec.ts:102-193` (`openApi`; ca đã hủy :561, :578, :791), `checkin-invite.spec.ts:585-603` (ca đã kết thúc để chép), `checkin-mock.ts:37-55`, `checker-invite-accept.spec.ts:399-415` (`FORBIDDEN`), `order-live.spec.ts:85, :366`, `my-tickets.spec.ts:308-341`, `review-queue.spec.ts:98-135` (`actionsOf` chép luật API, phải cập nhật theo 7.1-a).

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/lib/event/api.ts` -- thêm `cancelEvent(orgId, eventId)` (POST `eventCancelApiPath`, `EventDetail`) và `fetchEventCancelPreview` (`EventCancelPreview`).
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/cancel-event-section.tsx` (mới), `event-settings.tsx` -- khu "Hủy Sự kiện" và `Dialog` theo Always; `EventSettings` mount khu này cuối tab.
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/event-gate.tsx` -- theo dõi lỗi mutation: mã `EVENT_CANCELLED` thì invalidate `eventQueryKey(orgId, eventId)`.
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/ticket-types-editor.tsx`, `order-limit-field.tsx` (mới), `ticket-type-dialogs.tsx` (mới) -- bước 1, tách theo Quyết định 1 (chỉ di chuyển, chạy e2e `ticket-types.spec.ts`). Bước 2, prop `readOnly`: ẩn nút thêm/sửa/xóa, tắt ô và nút "Lưu" của giới hạn Đơn, thêm banner Sự kiện đã hủy.
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/event-tabs.tsx` -- Sự kiện `cancelled`: Hạng vé nhận `readOnly`; Form mua hiện banner và `PurchaseFormReview`.
- [x] `apps/web/lib/checkin/checker-view.ts`, `[eventId]/checker-list.tsx` -- lý do "Sự kiện đã hủy" cho "Khôi phục"; 409 `EVENT_CANCELLED` khi khôi phục đi đường toast + tải lại; `CHECKIN_EVENT_CANCELLED` vào `NO_ACCESS_CODES`, `noAccessView` ghi "Sự kiện đã hủy.".
- [x] `apps/web/lib/checkin/invite-view.ts` -- `cancelled`: badge "Hết hiệu lực", dòng "Link hết hiệu lực vì Sự kiện đã hủy.".
- [x] `apps/web/lib/order/status-copy.ts`, `app/(buyer)/orders/[code]/order-view.tsx` (+ `order-payment.tsx`/`order-success.tsx` nếu cần chỗ cho dòng lỗi) -- câu `event_cancelled` theo `moneyReceived`, badge "Đã hủy", `statusAnnouncement`, dòng lỗi tải lại.
- [x] `apps/web/components/tickee/order-card.tsx` -- `event_cancelled` dùng câu không có hoàn tiền; Đơn chờ có `event.ended` dùng câu `EVENT_ENDED_UNPAID`, không đếm ngược hay CTA.
- [x] `apps/web/app/(buyer)/tickets/[ticketId]/ticket-detail.tsx` -- Đơn 0đ chỉ ghi "Sự kiện đã hủy.".
- [x] `apps/web/app/(dashboard)/btc/[orgId]/can-xu-ly/review-actions.tsx` (+ `lib/reporting/review-queue.ts`) -- câu "Đã hoàn tay" theo `cancelReason`. Tách hàm thuần dựng câu ra `lib/` để Vitest test được.
- [x] `apps/web/test/**` -- Vitest:
  - `checkerRowView` với `cancelled`, `noAccessView(CHECKIN_EVENT_CANCELLED)`;
  - `checkerInviteView` `cancelled` (badge, `expiry`);
  - câu Trang Đơn theo `moneyReceived`, câu "Đã hoàn tay" theo `cancelReason`/`refunded`.
- [x] `apps/web/e2e/**` -- e2e:
  - `event-settings.spec.ts`: khu chỉ có ở `published`/`hidden` (kể cả đã quá giờ kết thúc); `Dialog` có số preview; gõ sai giữ nút tắt; Esc không gọi API; hủy thành công → badge "Đã hủy" và tab Hạng vé, Form mua chỉ đọc; 409 `EVENT_STATUS_CONFLICT`; preview lỗi;
  - `ticket-types.spec.ts` / `purchase-form.spec.ts`: Sự kiện `cancelled` chỉ đọc; Lưu trên trang cũ → 409 `EVENT_CANCELLED` → tab thành chỉ đọc;
  - `checkin-invite.spec.ts`: "Khôi phục" tắt kèm lý do, 409 khôi phục, badge link mời;
  - `checker-invite-accept.spec.ts` (`FORBIDDEN`) và `checkin-scan.spec.ts`: 403 `CHECKIN_EVENT_CANCELLED` lúc tải và lúc quét → màn hết quyền;
  - `order-live.spec.ts`: `event_cancelled` có và không có `moneyReceived`; refetch 500 và 401 → dòng lỗi, lần sau thành công thì dòng ẩn;
  - `my-tickets.spec.ts`: câu thẻ `event_cancelled`, thẻ `event.ended`, Chi tiết Vé 0đ;
  - `review-queue.spec.ts`: `actionsOf` theo luật 7.1-a; câu "Đã hoàn tay" cho Đơn `cancelled`(`event_cancelled`) và `refunded`.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- chỉ làm ở On Complete. Đóng phần web của các mục giao 7.1-b:
  - "Sự kiện `cancelled` chỉ bị chặn sửa thông tin…" (2.12; tab chỉ đọc);
  - "Trang Đơn đã có dữ liệu mà lần tải lại lỗi…" (3.7; dòng lỗi tải lại);
  - "Story 7.1. Khi có đường hủy Sự kiện, Đơn chưa có link…" (E3-2; câu theo `moneyReceived`);
  - "Thẻ Đơn ở 'Vé của tôi' (`order-card` › `AwaitingPayment`)…" (E3-2) và "Story 7.1-b. `MyPendingOrder.event.ended`…" (7.1-a): theo Quyết định 2;
  - "Sự kiện đã hủy thì tab Check-in hiện badge 'Đã hết hạn'…" (5.1);
  - "Route CTV (`PermissionGuard` nhánh Sự kiện…)" (5.2-a; màn hết quyền);
  - "Sự kiện `cancelled` đã quá `effective_end_at`… lệch luật" (5.6; "Khôi phục", câu Màn quét);
  - "Story 7.1-b, phần web của Hủy Sự kiện…" (7.1-a).
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- chỉ làm ở On Complete: `7-1-hủy-sự-kiện` → `done`; nối vào `note` của `epic-4-retro-e4-10-no-ky-thuat` rằng F3 phần `ticket-types-editor.tsx` đã tách ở spec này.

**Acceptance Criteria:**
- Given Owner ở tab Cài đặt của Sự kiện `published` có Vé, when bấm "Hủy Sự kiện", gõ đúng tên và xác nhận, then `POST …/cancel` được gọi đúng một lần. Sau đó, không cần tải lại trang: badge Sự kiện là "Đã hủy", khu "Hủy Sự kiện" biến mất, tab Hạng vé và Form mua không còn nút ghi nào.
- Given Sự kiện đã hủy, when CTV `active` mở Màn quét, then thấy màn hết quyền với "Sự kiện đã hủy.". When Owner mở Màn quét và quét một Vé, then thấy đỏ "Vé đã hủy".
- Given Sự kiện đã hủy và người mua có Đơn đã trả lẫn Đơn chờ bị hủy, when mở Trang Đơn và "Vé của tôi", then chỉ Đơn đã có tiền về có câu "BTC sẽ liên hệ hoàn tiền.", và không thẻ nào đếm ngược.

## Design Notes

- **Form mua dùng `PurchaseFormReview`, không thêm `readOnly`:** bản xem trước là cách đọc tự nhiên của Sự kiện đã hủy: BTC thấy đúng form người mua đã điền, không có nút tắt nào cần giải thích. Đây không phải để né điều kiện E4-10: ngay cả khi `purchase-form-editor.tsx` đã được tách, vẫn chọn cách này. Bản sửa với nút tắt sẽ phải thêm lý do tắt cho từng nút Lên/Xuống/Sửa/Xóa.
- **Tải lại khi gặp `EVENT_CANCELLED` ở một chỗ:** theo dõi lỗi mutation ở `EventGate`, không sửa `onError` của từng trình sửa. Như vậy phủ được Hạng vé, form, giới hạn Đơn và khôi phục CTV, mà không phải chạm `purchase-form-editor.tsx`. Mẫu `subscribe` đã có ở `dashboard-shell.tsx:129`.
- **Thẻ Đơn không có câu hoàn tiền:** thẻ không biết `moneyReceived`. Hứa hoàn tiền cho Đơn chưa trả là sai, còn thiếu câu trên thẻ thì vô hại, vì email hủy và Trang Đơn đã ghi đủ.
- **So tên bằng `normalize('NFC')`:** bộ gõ tiếng Việt có thể ra NFD. Phân biệt hoa thường.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` -- expected: Vitest web xanh.
- `pnpm test:e2e` -- expected: Playwright xanh. Ca chập chờn `e2e/event-image.spec.ts:346` theo luật "Test đỏ rồi xanh".

**Manual checks (if no CLI):**
- Stack dev local (`pnpm dev`, Tingee fake, BTC demo của seed, Mailpit):
  - tạo Sự kiện có Đơn đã trả và Đơn chờ, hủy bằng trình duyệt qua `Dialog`;
  - xem tab Hạng vé, Form mua, Check-in, Trang Đơn của cả hai Đơn, "Vé của tôi";
  - mở Màn quét bằng một CTV;
  - mở mục Cần xử lý "Sự kiện đã hủy" và đọc câu `Dialog` "Đã hoàn tay".

## Implementation Notes

- **Khu "Hủy Sự kiện":** `[eventId]/cancel-event-section.tsx`, mount cuối `EventSettings`.
  - `useEventSaved` chuyển sang `[eventId]/use-event-saved.ts`, để `event-settings.tsx` và `cancel-event-section.tsx` không import vòng (`lint:deps` cấm).
  - `ConfirmDialog` thêm prop tùy chọn `confirmDescribedBy` (lý do nút xác nhận tắt).
  - Sau khi hủy hoặc 409, khu bị gỡ; focus chuyển tới tiêu đề "Trạng thái bán" (`tabIndex={-1}`) qua `onCloseAutoFocus` (Triage #2).
  - Lỗi preview có tiêu đề riêng "Chưa tải được số liệu hủy" (Triage #7).
- **E4-10 F3 (Quyết định 1):** `TicketTypeForm`, `DeleteDialog`, `parseWholeNumber` sang `su-kien/ticket-type-dialogs.tsx`; `OrderLimitField` sang `su-kien/order-limit-field.tsx`. Chỉ di chuyển (chỉ thêm `export`); `ticket-types.spec.ts` 26/26 xanh trước khi thêm `readOnly`. `ticket-types-editor.tsx` còn 220 dòng.
- **Tải lại khi gặp `EVENT_CANCELLED`:** `EventGate` theo dõi mutation cache, invalidate Sự kiện, danh sách và trạng thái bán.
- **Check-in:** `checkerRowView(checker, { cancelled, ended })` thay tham số boolean ("đã hủy" thắng "đã kết thúc", như thứ tự kiểm của api); `restoreStaleMessage` thay `isRestoreEnded`. Link mời của Sự kiện đã hủy: lý do tắt "Sao chép link" là "Link đã hết hiệu lực." cho khớp badge "Hết hiệu lực".
- **Câu chữ:**
  - `eventCancelledText(moneyReceived)` ở `lib/order/status-copy.ts`, dùng cho Trang Đơn; Chi tiết Vé truyền `receipt.totalAmount > 0`.
  - `refundDescription` ở `lib/reporting/review-queue.ts`.
  - `EVENT_STATUS_STALE_MESSAGE` ở `su-kien/event-status.ts`, dùng chung cho Cài đặt, Hủy Sự kiện, Check-in (Triage #8).
- **Trang Đơn:** `RefreshError` giữ spinner riêng cho lần bấm "Thử lại" (Triage #4).
- **Ngoài chữ spec:** thêm e2e `checkin-lookup.spec.ts` cho tra tay và check-in tay nhận 403 `CHECKIN_EVENT_CANCELLED`.
- **Còn lại:** badge thẻ Đơn có `event.ended` vẫn "Chờ thanh toán" (Triage #6; chỉ ở ca danh sách cũ, Quyết định 2).
- **Kiểm chứng (29/11/2026, sau lượt patch):** `pnpm typecheck`, `pnpm lint:deps` sạch; Vitest web 47 file / 525 test xanh; `pnpm test:e2e` 1.526 xanh (ios-webkit, android-chromium), không ca chập chờn.
- Kiểm thủ công (29/11/2026): "Stack dev local (`pnpm dev`, Tingee fake, BTC demo của seed, Mailpit): tạo Sự kiện có Đơn đã trả và Đơn chờ, hủy bằng trình duyệt qua `Dialog`; xem tab Hạng vé, Form mua, Check-in, Trang Đơn của cả hai Đơn, "Vé của tôi"; mở Màn quét bằng một CTV; mở mục Cần xử lý "Sự kiện đã hủy" và đọc câu `Dialog` "Đã hoàn tay"." — đạt. Agent kiểm trên stack dev local (turbo dev: api, worker, web, Tingee fake; BTC demo của `pnpm db:seed`; dữ liệu dựng bằng script HTTP), đăng nhập OTP qua Mailpit trên trình duyệt trong app. Kết quả:
  - Tab Cài đặt: `Dialog` "Hủy Sự kiện?" ghi "Mọi Vé (2)…", "Email gửi tới 1 Người mua"; gõ tên thiếu dấu giữ nút tắt, gõ đúng thì bật và hiện "Tên Sự kiện đã khớp."; xác nhận → toast "Đã hủy Sự kiện. Email đang được gửi tới Người mua.", khu biến mất, focus ở tiêu đề "Trạng thái bán"; Tổng quan có badge "Đã hủy".
  - Tab Hạng vé: banner "Sự kiện đã hủy, không sửa được Hạng vé.", không có Thêm/Sửa/Xóa, ô giới hạn và "Lưu" tắt kèm "Sự kiện đã hủy". Tab Form mua: banner + bản xem trước (câu "Cỡ áo"), không nút ghi.
  - Tab Check-in: link mời "Hết hiệu lực" + "Link hết hiệu lực vì Sự kiện đã hủy."; CTV đã thu hồi có "Khôi phục" tắt kèm "Sự kiện đã hủy", CTV đang hoạt động vẫn có "Thu hồi".
  - Người mua B (Đơn chờ bị hủy): Trang Đơn badge "Đã hủy" + chỉ "Sự kiện đã hủy."; thẻ Đơn ở "Vé của tôi" chỉ "Sự kiện đã hủy.", không đếm ngược, không nút. B trả tiền sau khi hủy → Trang Đơn thành "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền.".
  - Người mua A (Đơn đã trả): Trang Đơn "Sự kiện đã hủy. BTC sẽ liên hệ hoàn tiền."; Chi tiết Vé badge "Đã hủy" + cùng câu, không Mã QR vé.
  - CTV 1 mở Màn quét: "Bạn không còn quyền soát vé cho Sự kiện này." + "Sự kiện đã hủy.".
  - Cần xử lý: mục "Sự kiện đã hủy" của Đơn B chỉ có "Đã hoàn tay"/"Bỏ qua"; `Dialog` ghi "Bạn đã chuyển trả 50.000đ cho khách ngoài Tickee. Mục rời hàng Cần xử lý; Đơn TKEZP585NJ giữ nguyên. Không hoàn tác được." (không xác nhận).

## Spec Change Log

## Review Triage Log

Lớp: BH = Blind Hunter, EC = Edge Case Hunter, VG = Verification Gap. Lượt 1 (29/11/2026).

| # | Lớp | Phát hiện | Verdict | Route | Bằng chứng |
|---|-----|-----------|---------|-------|------------|
| 1 | BH | Form mua: 409 `EVENT_CANCELLED` làm tab đổi sang `PurchaseFormReview`, trình sửa (kể cả `Dialog` đang mở và banner câu API) bị gỡ, focus rơi về `body` | low | reject | Đúng thiết kế đã duyệt (Design Notes: tab đổi sang bản xem trước); banner "Sự kiện đã hủy, không sửa được Form mua." nói cùng điều. Chỉ xảy ra khi Sự kiện bị hủy ở nơi khác đúng lúc đang sửa; giữ trình sửa để còn banner là thêm nhánh. Cùng gốc #23. |
| 2 | BH | Hủy thành công thì khu "Hủy Sự kiện" và `Dialog` bị gỡ, focus rơi về `body` (spec đòi WCAG 2.2 AA) | medium | patch | `EventSettings` chỉ render `CancelEventSection` khi `published`/`hidden`; `cache.saved` đổi `status` nên nút mở và `Dialog` cùng mất. Gặp ở mọi lần hủy, kể cả nhánh 409 tải lại ra `cancelled`. Gộp #21. |
| 3 | BH | Hạng vé chỉ đọc: `returnFocusId` trỏ nút "Thêm Hạng vé" đã ẩn; `Dialog` Sửa đang mở lúc tab đổi chỉ đọc mất nút mở, "Lưu" vẫn bấm được và nhận lại 409 | low | reject | Chỉ xảy ra khi Sự kiện bị hủy ở nơi khác đúng lúc đang sửa; bấm lại chỉ ra 409 với câu API. Sửa phải thêm quản lý focus. Cùng gốc #19, #20. |
| 4 | BH | `RefreshError` nhận `retrying={order.isFetching}`: nút "Thử lại" quay spinner suốt polling và retry nền | low | patch | `order-view.tsx` (`retrying={order.isFetching}`); Đơn chờ polling 2 giây, mỗi lượt lỗi 5xx retry 2 lần, nên nút bận gần hết chu kỳ; e2e phải bấm "giữa hai nhịp polling". Sửa thẳng: spinner theo lần bấm. Gộp #28. |
| 5 | BH | Dòng `role="status"` chèn cùng nội dung có thể không được đọc; ở nhánh thanh toán nằm trong vùng `aria-live` sẵn có | low | reject | Chỉ khi tải lại lỗi không phải lỗi mạng, với người dùng trình đọc màn hình; sửa phải dựng vùng live cố định cho từng nhánh. |
| 6 | BH | Thẻ Đơn `event.ended`: badge "Chờ thanh toán" cạnh câu "không thanh toán được nữa" | low | reject | Chỉ ở ca danh sách cũ mà Quyết định 2 đã chấp nhận (API lọc Đơn chờ của Sự kiện đã kết thúc); sửa phải chọn câu badge mới. Trùng #16. |
| 7 | BH | Lấy `cancel-preview` lỗi thì banner ghi "Chưa hủy được Sự kiện" dù chưa hủy gì | low | patch | `cancel-event-section.tsx` dùng `FAILURE_TITLE` cho cả lỗi preview; sửa thẳng một câu. |
| 8 | BH | Câu 'Trạng thái Sự kiện vừa đổi. Đã tải lại.' nay viết ở ba chỗ, trái luật "không viết lặp" | low | patch | `event-settings.tsx:261`, `checkin-tab.tsx:52`, `cancel-event-section.tsx:36`; đổi một chỗ thì hai chỗ kia lệch. Các câu banner chỉ đọc là câu khác nhau, `'Sự kiện đã hủy'` ở `order-limit-field.tsx` là nhãn lý do của field (lib `checkin` không import được từ `app`). |
| 9 | BH | `parseWholeNumber` nằm trong file UI `ticket-type-dialogs.tsx`, chưa có Vitest | low | defer | Có từ Story 2.8 (trước ở `ticket-types-editor.tsx`, chưa test); 7.1-b chỉ di chuyển theo Quyết định 1. Mục hoãn `story: E4-11`. |
| 10 | BH | Chi tiết Vé (`receipt.totalAmount > 0`) và Trang Đơn (`moneyReceived`) chọn câu hoàn tiền khác luật | false | reject | Vé chỉ có ở Đơn đã `paid`: tổng > 0 thì `paid_amount` > 0 nên `moneyReceived` cũng `true`; Đơn 0đ thì cả hai `false`. Hai luật cho cùng kết quả với mọi Đơn có Vé. |
| 11 | BH | `POST …/cancel` trả 401 chưa có e2e | low | patch | Trùng #27. |
| 12 | BH | Tên test "Owner/Admin quét Vé của Sự kiện đã hủy" nói nhiều hơn điều test kiểm | low | patch | Mock cùng phiên với ca CTV, chỉ kiểm ánh xạ `CANCELLED` → "Vé đã hủy"; sửa thẳng tên test. |
| 13 | BH | Hai dòng trống liền ở `review-actions.tsx`; comment vượt 120 cột ở `checker-list.tsx`, `e2e/checkin-mock.ts` | low | patch | Sửa thẳng. |
| 14 | BH | Hậu quả trong `Dialog` là một `<p>` trong khung `flex` không tác dụng | low | reject | Cùng mẫu `Dialog` "Kết thúc" (`end-event-consequences`); không có hại cụ thể. |
| 15 | EC | `RefreshError` hiện cả khi lỗi là `TOTP_REQUIRED`/`CONSENT_REQUIRED` mà `Providers` đã xử lý | low | reject | Phiên đã qua 2FA và đã đồng ý ở lúc đăng nhập; chỉ gặp khi phiên đổi giữa chừng. Không dùng được `handledElsewhere` (gồm 401 mà spec đòi hiện); sửa phải thêm guard. |
| 16 | EC | Badge thẻ Đơn khi `event.ended` | low | reject | Trùng #6. |
| 17 | EC | Thẻ Đơn `expired` của Sự kiện đã kết thúc chỉ có badge "Hết hạn", Trang Đơn ghi câu đã kết thúc | low | reject | Hành vi có từ 3.9 (nhánh `EXPIRED` không có câu); API lọc Đơn của Sự kiện đã kết thúc nên chỉ còn ca danh sách cũ; "Hết hạn" vẫn đúng. |
| 18 | EC | Link mời đã hết hạn tự nhiên trước khi hủy vẫn ghi "hết hiệu lực vì Sự kiện đã hủy" | low | reject | Đúng khối frozen (Always › Tab Check-in: Sự kiện `cancelled` → badge "Hết hiệu lực" và câu này); sửa là đổi spec. |
| 19 | EC | `Dialog` Thêm/Sửa/Xóa Hạng vé đang mở lúc tab đổi chỉ đọc: đóng thì focus rơi về `body` | low | reject | Cùng gốc #3. |
| 20 | EC | Nút "Lưu" giới hạn Đơn đang focus thì bị tắt khi tab đổi chỉ đọc, focus mất | low | reject | Cùng gốc #3. |
| 21 | EC | Hủy thành công hoặc 409 gỡ khu "Hủy Sự kiện", focus rơi về `body` | medium | patch | Gộp #2. |
| 22 | EC | `Dialog` đang gõ tên thì biến mất khi lần tải khác trả `cancelled` (người khác vừa hủy), không có câu báo | low | reject | Cần hai người hủy cùng lúc và một lần tải lại chen giữa; sửa phải thêm state giữ khu. |
| 23 | EC | Form mua đổi sang bản xem trước thì câu hỏi đang gõ và câu API mất, focus rơi về `body` | low | reject | Cùng gốc #1. |
| 24 | VG | Chưa test nào thật sự bấm "Thử lại": test :621 xanh nhờ polling 2 giây dù nút không làm gì | low | patch | `order-live.spec.ts:621-644`; nhánh khối trạng thái và Thành công không polling. Thêm bấm "Thử lại" ở test `event_cancelled`. |
| 25 | VG | Chưa test lỗi mạng (hết retry) không hiện dòng lỗi tải lại | low | patch | `order-live.spec.ts:602-613` đặt lại `fail` trước khi hết retry; bỏ guard `isNetworkError` thì không test nào đỏ. |
| 26 | VG | Chưa test dòng lỗi tải lại ở màn đã kết thúc của Đơn đã trả (`OrderEnded`) | low | patch | Test dòng lỗi trên Đơn `paid` dùng `OrderReady`; bỏ `notice` ở `OrderEnded` thì không test nào đỏ. |
| 27 | VG, BH | `POST …/cancel` trả 401 (`goToLogin`) chưa có e2e | low | patch | Mock POST cancel ở `event-settings.spec.ts` không xét `signedOut`; chỉ có ca 401 của preview. Gộp #11. |
| 28 | VG | Spinner "Thử lại" theo `isFetching` | low | patch | Gộp #4. |
