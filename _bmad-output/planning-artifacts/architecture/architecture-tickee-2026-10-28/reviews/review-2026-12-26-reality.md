# Review 26/12/2026: đối chiếu thực tế (spine, EXPERIENCE, epics với mã nguồn)

**Kết luận:** phần lớn câu mới về mã nguồn đúng, không có lỗi critical; cần sửa 1 lỗi high (AD-32 "Hiện trạng code" thiếu bốn điểm code chưa theo) và 5 lỗi medium trước khi dùng spine làm căn cứ cho Task 7, 9, 10. Có thêm 17 lỗi low.

**Cách làm:** chỉ đọc `git diff` chưa commit và mã nguồn trên `main` (854b47c). Không chạy test hay app, không gọi Tingee. Số dòng tài liệu là số dòng của bản đang sửa ngày 26/12/2026.

**Tiêu chí:** spine được mô tả luật đích khác code nếu ghi rõ là chưa làm. Tính là lỗi khi tài liệu khẳng định code có thứ không có, hoặc không ghi rằng code chưa theo.

**Tên tắt:**
- Spine: `ARCHITECTURE-SPINE.md` cùng thư mục cha
- EXPERIENCE: `ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md`
- Kế hoạch đợt 2: `implementation-artifacts/plan-master-merchant-dot-2-merchant-con-bank-link-ipn-chung.md`

Đường dẫn code tính từ gốc repo; `api/` là `apps/api/src/`.

| Mức | Số lượng | Mã |
| --- | --- | --- |
| critical | 0 | |
| high | 1 | M1 |
| medium | 5 | M2 đến M6 |
| low | 17 | L1 đến L17 |

## High

### M1. AD-32: "Hiện trạng code" thiếu bốn điểm code chưa theo

- **Vị trí:** spine dòng 464; liên quan dòng 456 và 460.
- **Câu sai hoặc thiếu:**
  - Dòng 464: "mới có cấp BTC với năm lý do cũ […]; bảng và cột của hai cấp kia đã có trong schema nhưng chưa nơi nào ghi, nên Master hết Token chưa ngừng bán ở mọi BTC." Câu này đúng nhưng chưa đủ.
  - Dòng 456: "Job dò `getMerchantServiceStatus(merchantId)` mỗi 5 phút, Owner "Kiểm tra lại"".
  - Dòng 460: "Lỗi key Master (chữ ký, quyền) là sự cố cấu hình: cảnh báo vận hành, Đơn nhận `provider_error`".
- **Bằng chứng:**
  1. **Job dò và "Kiểm tra lại" vẫn dùng key của từng BTC.**
     - `api/modules/organizer/payment-service-probe.ts:121` gọi `legacyPayoutTargetOf`, không có kết quả thì trả `no_target` (`:129`); `:132` gọi `getMerchantServiceStatus(target.credential)`.
     - `legacyPayoutTargetOf` INNER JOIN `tingee_credentials` (`api/modules/organizer/payout-targets.ts:110,127`).
     - Hệ quả: BTC chỉ liên kết bằng Bank Link mà bị gắn cờ thì không bao giờ tự mở lại. "Kiểm tra lại" báo "BTC chưa có tài khoản nhận tiền mặc định." (`apps/web/lib/organizer/payment-service.ts:64`) dù BTC có tài khoản. Chỉ Quản trị Tingee mở được.
     - Bản theo `merchantId` đã có ở `api/modules/tingee/master.client.ts` nhưng ngoài mô-đun `tingee` chưa nơi nào gọi.
  2. **Tài khoản bị từ chối VA vẫn ngừng cả BTC.**
     - Qua key Master, `create-link` chỉ sinh được hai lý do cấp BTC: `tingee_disabled` (`api/modules/tingee/errors.ts`, `masterServiceReasonOf`) và `payout_account_not_allowed` (`api/modules/tingee/tingee.client.ts:169-173`).
     - Lý do thứ hai gắn cờ cả BTC khi tài khoản là mặc định. Khi tài khoản do Sự kiện chọn và không phải mặc định thì kết quả là `stale_account`, không cờ nào bật (`api/modules/organizer/payment-service-flag.ts:89`; `api/modules/ordering/payment-link.ts`, cuối hàm `expire`).
  3. **Lỗi key Master làm Đơn hết hạn, không có cảnh báo.**
     - 92, 97, 1009, 1133 đổi thành `TINGEE_CREDENTIAL_INVALID` (`errors.ts`, `TABLE`), mã này nằm trong `SALES_PAUSED_CODES` (`payment-link.ts:80-84`).
     - Đơn thành `expired` với `sales_paused`, không phải `provider_error`; chỉ có log mức warn. `deferred-work.md` (mục về Task 7) cũng ghi điểm này.
  4. **Master hết Token chỉ làm Đơn chờ thử lại.**
     - 402, 400 "Không đủ số dư" và 2008 đi nhánh `release`: Đơn vẫn `pending` với `provider_error`, không cờ, không cảnh báo.
     - `platformReason` được tính (`errors.ts:88`, `tingee.client.ts:154,169`) nhưng ngoài mô-đun `tingee` chưa nơi nào đọc.
- **Vì sao high:** người đọc dòng 456 và 460 sẽ tưởng việc tự mở lại và cảnh báo key Master đã chạy. Điểm 1 là lỗi vận hành thật với mọi BTC đăng ký sau khi có Bank Link.
- **Câu sửa đề xuất** (thay dòng 464):

  > **Hiện trạng code (26/12/2026):** bảng và dòng trên là đích, Task 7 của kế hoạch đợt 2 mới làm. Code đang có:
  > - Chỉ có cờ cấp BTC, enum còn năm lý do cũ (`token`, `tingee_disabled`, `credential_invalid`, `gateway_permission_missing`, `payout_account_not_allowed`). Bảng và cột của hai cấp kia đã có trong schema nhưng chưa nơi nào ghi.
  > - Master hết Token hoặc cổng của Master không dùng được: Đơn vẫn `pending` với `provider_error`, không ngừng bán, không cảnh báo.
  > - Lỗi key Master: Đơn `expired` với `sales_paused`, chỉ ghi log, không cảnh báo.
  > - Tingee từ chối VA: ngừng cả BTC nếu là tài khoản mặc định; nếu là tài khoản riêng của Sự kiện thì không gắn cờ.
  > - Job dò và "Kiểm tra lại" còn dò bằng key riêng của BTC, nên BTC chỉ dùng Bank Link không tự mở lại được; chỉ Quản trị Tingee mở được.
  >
  > Phải xong trước Sự kiện thật đầu tiên.

## Medium

### M2. AD-7: mục `unmatched` có thể kết thúc bằng `approved` và phát Vé

- **Vị trí:** spine dòng 195.
- **Câu sai:**
  - "Mục `event_cancelled`, `duplicate_payment` và `unmatched` chỉ kết thúc bằng `refunded` hoặc `dismissed`, không phát Vé."
  - "`tickee_app` chỉ UPDATE được `status`, `resolution`."
- **Bằng chứng:**
  - "Ghép với Đơn" (Story 4.4-b) gắn khoản tiền `unmatched` vào Đơn rồi chốt `approved` và phát Vé: `api/modules/payment/review-actions.ts:98,122,348`, audit `review_item.match`; CHECK ở `api/modules/payment/schema.ts:91-93,145-148`; PRD FR-21 cũng có ghép tay.
  - `api/platform/db/grants.ts:68-70`: cột ghi được gồm cả `dismiss_reason`. `grants.ts:71-75` và trigger `payment_events_link_order_once` (`apps/api/drizzle/0026_match_review_item.sql:18`) cho gắn `payment_events.order_id` đúng một lần.
- **Câu sửa đề xuất:** "Mục `event_cancelled` và `duplicate_payment` chỉ kết thúc bằng `refunded` hoặc `dismissed`, không phát Vé. Mục `unmatched` kết thúc bằng `refunded`, `dismissed`, hoặc `approved` khi người có quyền ghép khoản tiền với một Đơn (Story 4.4-b, audit `review_item.match`). `tickee_app` chỉ UPDATE được `status`, `resolution`, `dismiss_reason`; `payment_events.order_id` chỉ gắn được một lần, do trigger chặn đổi."

### M3. AD-39: email "BTC đã hủy Đơn" dẫn tới Trang Đơn không kèm mã

- **Vị trí:** spine dòng 522 (dưới dòng 518 "có trong code từ PR #132"); epics dòng 166 và bảng "Việc còn mở" (khoảng dòng 488 đến 499).
- **Câu sai:** "Mọi link tới Trang Đơn dựng bằng `orderPath(code, accessToken)`: `returnUrl` và link trong email bắt buộc có mã." Không ghi rằng code chưa theo.
- **Bằng chứng:**
  - `api/modules/ordering/buyer-email-jobs.ts:185` dùng `orderPath(order.code)`, không có mã. Comment ở `api/modules/ordering/buyer-email.ts:230` còn ghi "cần đăng nhập".
  - Người nhận mở link sẽ gặp màn không tìm thấy Đơn. `returnUrl` thì đúng (`payment-link.ts`, `create-link`).
  - EXPERIENCE dòng 554 (N11) đã ghi đúng lỗi này; epics chưa có dòng theo dõi.
- **Câu sửa đề xuất:**
  - Spine 522, thêm cuối câu: "(26/12/2026: `returnUrl` đã theo; email `order_rejected` còn thiếu mã, chưa sửa.)"
  - Epics, thêm một dòng vào "Việc còn mở": "Email 'BTC đã hủy Đơn' kèm mã truy cập Đơn | FR-3, FR-21 | EXPERIENCE N11; `buyer-email-jobs.ts:185` | Trước Sự kiện thật đầu tiên". Mã FR là gợi ý, cần người giữ epics xác nhận.

### M4. AD-9 và AD-26: nói code còn màn đổi key và trang Token, thật ra chỉ còn API

- **Vị trí:** spine dòng 220 và 377.
- **Câu sai:**
  - Dòng 220: "code còn […] route và màn đổi key, trang và cảnh báo Token theo BTC".
  - Dòng 377: "gỡ cùng trang Token theo BTC".
- **Bằng chứng:**
  - Web không còn màn đổi key và trang Token từ PR #132 và #134: không có route nào trong `apps/web/app/(dashboard)/btc/[orgId]/`; `apps/web/lib/organizer/api.ts:31-70` chỉ gọi tổng quan, phiên liên kết, đồng bộ, hủy liên kết, đặt mặc định. EXPERIENCE dòng 86, 143 và `deferred-work.md` đều ghi đã gỡ giao diện.
  - Phần còn lại mà dòng 220 chưa liệt kê:
    - Route API: `credential`, `credential/replacement/begin`, `credential/replacement/preview`, `credential/replacement`, `options`, `POST payout-account` (`api/modules/organizer/payout-account.controller.ts:58-111`); `GET token`, `PUT token/alert-threshold` (`token.controller.ts:23,34`).
    - Queue `organizer.token-alert-scan` và `organizer.token-alert-email` (`packages/contracts/src/jobs.ts:145,152`).
    - Cột `organizations.token_alert_threshold`, `token_below_threshold_since`, `payout_accounts.tingee_credential_id` (`api/modules/organizer/schema.ts:69,75,250`).
    - Đối soát bù lùi về key của BTC khi BTC không có merchant con `ready` (`api/modules/payment/reconciliation-worker.ts:203-215,246`).
    - Chữ trên web: "Nhập lại key", "Mua thêm Token" (`apps/web/lib/reporting/status-notices.ts:59,63,81,85,96,190-192`; `apps/web/lib/organizer/payment-service.ts:28-33`). Nút "Nhập lại key" dẫn tới trang không còn chỗ nhập key.
  - Kế hoạch đợt 2 ghi chưa làm Task 7, 9, 10 **và 11**; dòng 220 thiếu Task 11.
- **Câu sửa đề xuất:**
  - Dòng 220: "**Nợ chuyển đổi** (kế hoạch Master Merchant đợt 2, Task 7, 9, 10, 11 chưa làm, 26/12/2026): giao diện đổi key và trang Token đã gỡ, nhưng code còn bảng `tingee_credentials`, cột `payout_accounts.tingee_credential_id`, `organizations.tingee_ipn_key`, `token_alert_threshold`, `token_below_threshold_since`; route `/ipn/:ipnKey`, `payout-account/credential*`, `payout-account/options`, `POST payout-account`, `token*`; queue `organizer.token-alert-scan`, `organizer.token-alert-email`; `TINGEE_CREDENTIAL_KEYS`, `TingeeClient` nhận credential, nhánh Đối soát bù theo credential; các câu nhắc key và Token ở banner và khối 'Dịch vụ thanh toán'. Đó là phần sẽ xóa: story mới không đọc, không ghi và không mở rộng chúng."
  - Dòng 377: "(Ba quyền `token.view`, `token.purchase`, `token_alert.manage` còn trong code, gỡ cùng API Token theo BTC, AD-9.)"

### M5. Xác nhận merchant con trùng SĐT chỉ có API, chưa có màn, và không nơi nào ghi

- **Vị trí:** EXPERIENCE bảng "Hành vi đích" (dòng 94 đến 104) và dòng 140; epics bảng "Việc còn mở" (khoảng dòng 488 đến 499). Spine dòng 509 không sai nhưng nên thêm ghi chú.
- **Thiếu gì:** FR-5, spine 509 ("Quản trị Tingee xác nhận") và epics dòng 252 (UX-DR44, "thêm xác nhận Merchant con trùng SĐT") đều cần màn này. Hai bảng "chưa có trong code" không nhắc tới.
- **Bằng chứng:**
  - Có API: `api/modules/admin/merchant.controller.ts:23` (`GET merchant-conflicts`) và `:36` (`POST :id/merchant/accept`).
  - Không có web: grep `merchant-conflicts` và `merchant/accept` chỉ thấy ở `packages/contracts/src/admin.ts`; `/admin` có ba tab Tạm ngừng bán, Dead-letter, Báo cáo (`apps/web/app/(admin)/admin/admin-console.tsx:250-252`).
  - Màn Owner đã hứa "hoặc chờ Tickee xác nhận" (`apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/merchant-notice.tsx:14`).
- **Câu sửa đề xuất:**
  - EXPERIENCE, thêm dòng: "Xác nhận merchant con trùng SĐT (FR-5) | `/admin` | Danh sách BTC đang `conflict` và nút xác nhận. Đã có API, chưa có màn. | Chưa có story". Cách thể hiện cụ thể cần người giữ UX quyết.
  - Epics, thêm dòng vào "Việc còn mở": "Màn Quản trị Tingee xác nhận merchant con trùng SĐT (API đã có) | FR-5 | EXPERIENCE § Hành vi đích | Trước Sự kiện thật đầu tiên". Mốc là gợi ý.
  - Spine 509, thêm "(26/12/2026: mới có API, chưa có màn)".

### M6. AD-24 và AD-25: `deleteAccount` được mô tả như đã có

- **Vị trí:** spine dòng 355 và 362.
- **Câu sai:**
  - Dòng 355: "Xóa Tài khoản Tickee hoặc rút lại đồng ý = `flows.deleteAccount()`" và "enqueue `<module>.anonymize_user`".
  - Dòng 362: "Danh sách flow MVP: […] `deleteAccount` (AD-24)". Các flow khác trong danh sách đều đã có.
- **Bằng chứng:** grep `deleteAccount` và `anonymize` trong `apps/api/src` và `packages/contracts/src` không có kết quả; `api/flows/` không có file nào cho flow này; `sprint-status.yaml:114` để Story 7.6 ở `backlog`. EXPERIENCE dòng 104 và epics đều ghi chưa làm, chỉ AD-24 và AD-25 không ghi.
- **Mức:** medium theo tiêu chí của lượt review này. Có thể hạ xuống low, vì hai câu có thể đọc là luật đích.
- **Câu sửa đề xuất:** dòng 355 thêm "(chưa có trong code, Story 7.6)" ngay sau `flows.deleteAccount()`; dòng 362 đổi thành "`deleteAccount` (AD-24, Story 7.6 chưa làm)".

## Low

| Mã | Vị trí | Câu sai hoặc thiếu | Bằng chứng | Sửa đề xuất |
| --- | --- | --- | --- | --- |
| L1 | Spine 328 (AD-21), 477 (AD-34) | Nói `sellability` xét dịch vụ thanh toán "ở cả ba cấp" và "Mỗi cấp của AD-32 có mã thông báo riêng", không ghi chưa làm. "giới hạn Vé/Đơn" cũng không nằm trong `sellability`. | `api/modules/ordering/sellability.ts` (`paidOkOf`) chỉ xét tài khoản liên kết và cờ BTC; `packages/contracts/src/reporting.ts:28-95` chưa có mã cho hai cấp kia; giới hạn Vé/Đơn kiểm ở `contracts/src/order.ts:226` và lúc tạo Đơn. | Thêm "(đích; hiện mới có cấp BTC, xem Hiện trạng code ở AD-32)" ở cả hai dòng; bỏ "giới hạn Vé/Đơn" khỏi danh sách của `sellability`. |
| L2 | Spine 477 | Trường `audience`. | Trường thật là `permissions` (`contracts/src/reporting.ts:155-168`). Dòng 389 "Thông báo cấp BTC chỉ gửi Owner" cũng chưa đúng với code: ba nhóm mã còn hiện cho Thành viên có quyền dashboard (`reporting.ts:133`). | Đổi `audience` thành `permissions`. |
| L3 | Spine 55 | Danh sách queue email của `organizer` thiếu `organizer.notify-ownership-transfer-started`. | `contracts/src/jobs.ts:57`; `api/modules/organizer/ownership-transfer-jobs.ts:209-224,285`. | Thêm queue này; ghi `organizer.token-alert-email` là nợ, gỡ ở Task 9. |
| L4 | Spine 362 | `GET …/buyer-count` cần `events.manage`. | `api/flows/event-edit.controller.ts:50-51` đòi quyền `event.edit`; không còn quyền `events.manage`. | Đổi thành `event.edit`. |
| L5 | Spine 216 | Bảng mã lỗi thiếu `MERCHANT_NOT_UNDER_MASTER`; `BANK_NOT_SUPPORTED` không do `tingee` đổi từ mã Tingee. | `api/modules/tingee/errors.ts` (1094, 1095, 1096); `api/modules/organizer/bank-link.ts:288`, `payout-account.service.ts:169`. | Thêm `MERCHANT_NOT_UNDER_MASTER` (1094, 1095, 1096); ghi `BANK_NOT_SUPPORTED` do `organizer` trả. |
| L6 | Spine 170 | "`organizer.payoutTargetOf` là quy tắc duy nhất, dùng cho cả link và tên người nhận". | Quy tắc chung là hàm nội bộ `newOrderAccountRule` (`:43`); link dùng `payoutTargetOf`, tên người nhận dùng `payoutRecipientOf` (`api/modules/organizer/payout-targets.ts`). | "Quy tắc duy nhất nằm ở `organizer` (`newOrderAccountRule`); `payoutTargetOf` (link) và `payoutRecipientOf` (tên người nhận) cùng dùng." |
| L7 | Spine 522 | "Response `no-store`, `referrer-policy: no-referrer`" cho mọi route của Trang Đơn. | `api/modules/ordering/orders.controller.ts:61-63` chỉ đặt `referrer-policy` ở `GET /v1/orders/:code`; các route POST (`:29,43,85`) chỉ có `no-store`. | "Mọi response `no-store`; `GET /v1/orders/:code` thêm `referrer-policy: no-referrer`." |
| L8 | Spine 204 | Đối soát bù chạy "trong phạm vi vừa mở lại (mọi BTC, một BTC, hoặc các Đơn của một tài khoản nhận tiền)". | Payload chỉ có `organizationId` (`api/modules/payment/payment-service-resumed-worker.ts:39-58`). | Thêm "(hiện mới có phạm vi một BTC; hai phạm vi kia theo Task 7)". |
| L9 (không chắc) | Spine 517, 520 | Prevents "lộ email nào đã từng mua Vé". | Tạo Đơn bằng email của người khác có thể nhận `PENDING_ORDER_EXISTS` kèm mã Đơn (`api/modules/ordering/orders.service.ts:65-70`) hoặc `FREE_TICKET_LIMIT_REACHED` (`place-order.ts`, `assertFreeTicketLimit`), tức là biết email đó có Đơn ở Sự kiện này. Không chắc đây là đánh đổi đã chấp nhận hay chưa. | Nếu đã chấp nhận: ghi ngoại lệ này vào AD-39. Nếu chưa: đưa vào danh sách câu hỏi mở. |
| L10 | Spine 390 | "đổi SĐT liên hệ của BTC" luôn cần xác nhận lại. | `api/modules/organizer/organizer.service.ts` (`setContactPhone`, khoảng dòng 205 đến 240): chỉ đòi khi SĐT đăng nhập đổi theo; Owner có nhiều BTC đổi SĐT liên hệ không cần. | Ghi đúng điều kiện, hoặc ghi là code chưa theo. |
| L11 | Spine 508, 509 | "`organizer.ensureMerchant` là đường duy nhất", chạy ở ba lúc; điều kiện `ready` còn thiếu. | `ensureMerchant` chỉ là cổng cho đăng ký (`registration-port.ts:17,31`); nơi khác gọi `MerchantProvisioner.ensureWithin` (`payout-account.service.ts:194`, `organizer.service.ts:283` chỉ khi BTC chưa `ready`, `bank-link.ts:241`). Bằng chứng theo `creationTime` còn đòi không BTC nào khác dùng cùng SĐT; UAT cho thấy Tingee không trả `code`. | "`MerchantProvisioner` là đường duy nhất (đăng ký gọi qua `ensureMerchant`)"; thêm lúc tạo phiên liên kết; thêm điều kiện SĐT không trùng BTC khác. |
| L12 | Spine 408 đến 412, 523 | "Từ đó Mã QR vé chỉ còn trong email Vé". | Lần đọc đầu của `GET /v1/orders/:code` vẫn trả `shareToken` (`api/modules/ticketing/tickets.service.ts:108-109,140`; `contracts/src/order.ts:372`), và `/xem-ve` còn chạy. Web không dùng. | Thêm "(API còn trả `shareToken` ở lần đọc đầu; giao diện không dùng)". |
| L13 | Spine 523 | "lần đọc đầu tiên khi Đơn `paid`". | Đơn 0đ `paid` ngay khi tạo, nên response tạo Đơn đã là lần duy nhất trả Vé (`order-view.ts`, `claimTicketsShown`). | Thêm "(với Đơn 0đ là chính response tạo Đơn)". |
| L14 | Spine 195 | "mỗi khoản tiền về không thành Vé là đúng một mục". | Nhánh `invalid_order_code` và `already_settled` không tạo mục (`api/modules/payment/ipn-processor.ts:102-111,168-169`). | Thêm "trừ nhánh `invalid_order_code` và `already_settled`". |
| L15 | EXPERIENCE 572 | "chờ Task 10" cho các câu của mô hình key riêng. | Dòng 101 cùng tài liệu ghi Task 7, 9, 10; kế hoạch đợt 2 gỡ các câu này ở Task 7. Câu "Chưa rõ BTC dùng Bank Link còn chạm tới" trả lời được: chỉ còn `tingee_disabled` và `payout_account_not_allowed` (xem M1). | Đổi thành "chờ Task 7, 9, 10"; thay câu "Chưa rõ" bằng câu trả lời trên. |
| L16 | Epics 520, 729, 1115 | "key Tingee […] đã gỡ 01–04/12/2026", "không còn đổi key Tingee". | Chỉ giao diện đã gỡ; route, bảng và queue còn (xem M4; epics bảng "Việc còn mở" cũng ghi vậy). | Thêm "(giao diện; API và bảng gỡ ở Task 9, 10)". |
| L17 | Epics 447, 515, 658, 699 | "03/12/2026, PR #134". | PR #134 merge ngày 04/12/2026 (85722b2); các commit đăng nhập bằng mật khẩu ghi ngày 03/12. | Dùng 04/12/2026 khi nhắc PR #134. |

## Đã kiểm, khớp code

- **Cấu trúc:** bảng mô-đun, đồ thị phụ thuộc (gồm `ordering --> identity`) và `apps/api/module-graph.cjs`.
- **Thanh toán:** AD-5, AD-6, thứ tự kiểm của AD-7, webhook Bank Link, lịch và số lần thử của AD-8, kết quả UAT về VA (dòng 702).
- **Merchant con (AD-38):** các trạng thái, cảnh báo `merchant_conflict`, đọc lại danh sách trước khi kích hoạt tài khoản.
- **Người mua (AD-39):** mã truy cập Đơn, `timingSafeEqual`, trả Vé một lần bằng compare-and-set, che mã trong log; `buyer_record` không đăng nhập và không đặt lại mật khẩu được.
- **Khác:** danh sách quyền AD-26, `ADMIN_ALLOWED_CIDRS`, tên audit AD-18, `publishReadiness`, ghi chú báo cáo Sự kiện còn cần đăng nhập (E7-3), `login_completed` không còn được ghi.
- **EXPERIENCE:** mọi dòng "chưa có" ở bảng Hành vi đích đúng là chưa có; dòng 99 đúng là code còn hiện banner cho Thành viên.
- **Epics:** 34 FR còn hiệu lực, Story 7.6 còn `backlog`, giao diện chuyển quyền Owner ẩn từ 14/12/2026.

## Giới hạn

- Chỉ đọc mã, không chạy; các hệ quả ở M1 và M3 suy ra từ mã, chưa tái hiện.
- L9 là suy đoán về ý định thiết kế, cần người giữ spine xác nhận.
