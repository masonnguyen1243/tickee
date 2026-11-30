---
title: 'Story 7.4-b: Web khóa/mở khóa và mục Báo cáo'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'd23a29448890f494f84ea959c721bdb6bf4a8a06'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-7-4-a-api-khoa-mo-khoa-va-bao-cao.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 7.4-a đã có API khóa/mở khóa Sự kiện hoặc BTC, mục Báo cáo và notice khóa, nhưng Quản trị Tingee chưa có màn hình nào để dùng, còn dashboard BTC chưa biết Sự kiện hay BTC bị khóa: nút sửa, mở bán, Ẩn, Hủy, "Tạo Sự kiện" vẫn bật rồi nhận `409`.

**Approach:** Phần web của Story 7.4. Ở `/admin`: tab "Báo cáo" (bảng nhóm theo Sự kiện, lọc) và trang chi tiết `/admin/bao-cao/:eventId` (báo cáo, trạng thái khóa, nhật ký, `Dialog` khóa, mở khóa, "Đánh dấu đã xử lý"). Ở dashboard BTC: Sự kiện bị khóa hoặc thuộc BTC bị khóa thì mọi chỗ sửa chuyển chỉ đọc và nút tắt kèm lý do (đóng băng, Quyết định 2 của 7.4-a); BTC bị khóa thì "Tạo Sự kiện" tắt; trang Sự kiện tải lại khi nhận `org_status_changed` hoặc `409 EVENT_LOCKED`/`ORGANIZATION_LOCKED`.

**Mục hoãn giao 7.4-b (`deferred-work.md`), đều làm trong spec này:** (1) "`EventService.update` … và trang `su-kien/{id}/thiet-lap` không kiểm `status`/`locked_at`" — phần web: `thiet-lap` và tab Cài đặt chỉ đọc khi bị khóa; (2) "Ẩn / Hiện lại / Kết thúc / sửa Sự kiện chưa xét khóa…" — phần web: nút tắt kèm lý do; (3) "Story 7.4-b, phần web của khóa/mở khóa và mục Báo cáo"; (4) "Story 7.4-b. Khóa/mở khóa chỉ phát `org_status_changed`…" — trang Sự kiện tải lại `EventDetail` theo tín hiệu.

**Quyết định kế thừa (Mason, 29–30/11/2026, spec 7.4-a):** không có tùy chọn "Vô hiệu Vé" (7.5); đóng băng mọi lệnh ghi của BTC lên Sự kiện bị khóa (Quyết định 2); "Đánh dấu đã xử lý" là thao tác riêng, khóa không tự đóng báo cáo, lọc `pending`/`all` (Quyết định 3); lý do bắt buộc 5–500 ký tự cho cả khóa và mở khóa (Quyết định 4); Sự kiện đã hủy giữ giao diện và mã lỗi của 7.1 (Implementation Notes 7.4-a).

## Boundaries & Constraints

**Always:**
- `/admin` desktop, shadcn mặc định, theo mẫu tab Closed Beta: cùng trạng thái chặn (`ADMIN_IP_NOT_ALLOWED`, `FORBIDDEN_ROLE`, `TWO_FACTOR_NOT_ENABLED`, `401` → đăng nhập với `returnTo` là trang hiện tại) ở cả tab Báo cáo lẫn trang chi tiết; mutation qua `useMutation` để step-up toàn cục phát lại. Tab chọn được qua `?tab=bao-cao`, nên link "Quay lại" của trang chi tiết về đúng tab.
- Mỗi lần mở `Dialog` khóa, mở khóa hay đóng báo cáo sinh một `Idempotency-Key` mang trong biến của mutation: phát lại sau step-up và "Thử lại" sau lỗi mạng/5xx dùng cùng khóa; thành công hoặc lỗi đã chốt thì bỏ khóa.
- Lý do kiểm ở client theo `LOCK_REASON_MIN`/`LOCK_REASON_MAX` sau `trim`, có bộ đếm và `FieldError`, nút xác nhận tắt khi sai; `Dialog` giữ nội dung khi lỗi; không mở `Dialog` chồng `Dialog`; nút gọi mạng có spinner, chặn bấm lặp.
- Lỗi chốt của thao tác admin (`404`, `400`) → toast + tải lại chi tiết và danh sách; lỗi mạng/5xx → hiện trong `Dialog` kèm "Thử lại".
- Trang chi tiết hiện: Sự kiện (tên, link trang công khai, trạng thái), BTC, badge danger "Bị khóa" kèm lúc khóa và lý do cho từng đối tượng đang khóa; danh sách báo cáo (nhãn lý do của `EVENT_REPORT_REASON_LABEL`, mô tả, lúc gửi, trạng thái, nhãn nhóm IP); nhật ký mới trước (hành động, đối tượng, email người làm, lúc, lý do). Không có email hay tên người báo cáo.
- Dashboard BTC: một helper ở `lib/event` trả lý do đóng băng của một `EventDetail` (`lock` → Sự kiện bị khóa; `organizationLocked` → BTC bị khóa; Sự kiện `cancelled` → giữ giao diện hủy của 7.1). Khi có lý do: form thông tin chỉ đọc kèm banner, tab Hạng vé và Form mua chỉ đọc, giới hạn Đơn tắt, Ẩn/Hiện lại/Kết thúc/Hủy tắt, mỗi nút tắt có dòng lý do nối bằng `aria-describedby`; trang `thiet-lap` chỉ đọc (không "Lưu nháp", "Tiếp", "Mở bán").
- `EventGate` tải lại Sự kiện và trạng thái bán khi mutation nhận `409 EVENT_LOCKED` hoặc `ORGANIZATION_LOCKED` (như `EVENT_CANCELLED`); form và nút trạng thái nhận hai mã này thì toast câu của api + tải lại.
- Dải banner tải lại `EventDetail` và danh sách Sự kiện khi nhận tín hiệu SSE cấp BTC, và khi poll thấy notice khóa xuất hiện hay mất.
- "Tạo Sự kiện" (đầu trang và empty state ở trang chủ BTC) tắt kèm lý do khi `notices` có `ORGANIZATION_LOCKED`; dùng chung cache `statusNoticesQueryKey`.
- Chạy được ở 320px phía dashboard BTC, WCAG 2.2 AA (radio trong `fieldset`/`legend`, lỗi `role="alert"`).

**Never:**
- Không đổi api, contracts hay hành vi của 7.4-a.
- Không sửa `sk/purchase-form-editor.tsx` (E4-10 F3 còn mở): Form mua chỉ đọc dùng `PurchaseFormReview` như 7.1-b.
- Không thêm kênh "Liên hệ Tingee" (chỉ chữ), không phân trang, không trang chi tiết BTC hay danh sách đang khóa riêng.
- Không hiện lý do khóa ở trang công khai hay trang Người mua (đã đúng từ 7.4-a, không chạm).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Danh sách | Admin mở tab Báo cáo | Bảng nhóm: Sự kiện (badge "Bị khóa" nếu Sự kiện hoặc BTC khóa), BTC, số báo cáo mở/tổng, lý do kèm số, báo cáo mới nhất, trạng thái "Chờ xử lý"/"Đã xử lý", link chi tiết; lọc "Chờ xử lý" mặc định / "Tất cả" | Rỗng → "Chưa có báo cáo nào."; lỗi tải → banner + "Thử lại" |
| Khóa | Chi tiết → "Khóa" → chọn Sự kiện hoặc BTC, lý do hợp lệ | `POST` đúng route, body `{reason}`, header khóa; toast; badge "Bị khóa" + dòng nhật ký mới | Đối tượng đã khóa thì lựa chọn đó tắt kèm "Đang bị khóa" |
| Mở khóa | Đối tượng đang khóa → "Mở khóa Sự kiện"/"Mở khóa BTC" → lý do | `POST …/unlock`; badge mất; dòng nhật ký mới | Như khóa |
| Đánh dấu đã xử lý | Nhóm còn báo cáo mở | `Dialog` nêu số báo cáo sẽ đóng → `POST …/close`; trạng thái "Đã xử lý" | Không còn báo cáo mở thì nút không hiện |
| Lý do sai | Rỗng, < 5 hay > 500 ký tự sau `trim` | Nút xác nhận tắt, lỗi ở trường | Không gọi api |
| Step-up | `403 TOTP_REQUIRED` | Dialog step-up toàn cục; xong thì phát lại đúng request, cùng khóa | `Dialog` thao tác giữ mở |
| Lỗi mạng/5xx | Request không tới | `Dialog` giữ nội dung + lỗi + "Thử lại" cùng khóa | — |
| Chặn | IP ngoài dải / không phải admin / chưa bật 2FA / `401` | Trạng thái chặn như tab Closed Beta, ở cả trang chi tiết | `401` → đăng nhập, `returnTo` trang hiện tại |
| Không có Sự kiện | Chi tiết của id sai/nháp (`404`) | Empty state "Không tìm thấy Sự kiện này." + link về tab Báo cáo | — |
| Sự kiện bị khóa (BTC) | `EventDetail.lock` có giá trị | Mọi chỗ sửa chỉ đọc, nút tắt kèm lý do Sự kiện bị khóa; banner `EVENT_LOCKED` từ dải banner | — |
| BTC bị khóa | `organizationLocked` / notice `ORGANIZATION_LOCKED` | Như trên với lý do BTC bị khóa, kể cả Sự kiện nháp và `thiet-lap`; "Tạo Sự kiện" tắt kèm lý do | Vào thẳng `su-kien/tao` rồi lưu → banner câu của api |
| Khóa lúc trang đang mở | SSE `org_status_changed`, hoặc mutation nhận `409 EVENT_LOCKED`/`ORGANIZATION_LOCKED` | Sự kiện tải lại, giao diện chuyển chỉ đọc | Toast câu của api khi đến từ mutation |
| Đã hủy và bị khóa | `status: cancelled`, `lock` có giá trị | Giao diện hủy của 7.1 giữ nguyên | — |

</frozen-after-approval>

## Code Map

Gốc `apps/web`; `sk` = `app/(dashboard)/btc/[orgId]/su-kien`, `ev` = `sk/[eventId]`.

**Admin:**
- `app/(admin)/admin/page.tsx:5-9`, `layout.tsx:9-15`; chưa có route con. `closed-beta-review.tsx`: `TABS` `:52-71`, `PAYMENT_SERVICE_TAB`/`DEAD_LETTER_TAB` `:74-79`, tab là `useState` `:243` (chưa đọc URL), query bật theo tab `:249-265`, chặn `:267-273,354-387`, `isGateError` `:88`, `isStale` `:98-105`, `refresh` `:276`, `handleActionError` `:279-292`, mẫu mutation `:305-319`, lỗi danh sách `:411-421`, `Loading` `:111`, Tabs `:502-519`. Mẫu bảng + `Dialog`: `suspended-payment-services.tsx:16-73`, `dead-letter-jobs.tsx:16-112`. Tab theo URL: `ev/event-tabs.tsx:117-126` (`useSearchParams`, `replaceState`).
- `lib/admin/api.ts:17-68` (`ADMIN_QUERY_KEY`, mẫu fetch/post); `lib/api/client.ts:75-101,129` (`init.headers`, body chuỗi tự đặt `content-type`). Khóa idempotency theo `Dialog`: `ev/../../can-xu-ly/review-actions.tsx:88,117,159,170-183` (`attempt` ref, khóa trong biến mutation), `lib/event/funnel.ts:12` (`newFunnelId`); `lib/reporting/api.ts:133-150` (header). Step-up phát lại cùng `variables`: `app/providers.tsx:31-39,76-94`.
- `components/tickee/confirm-dialog.tsx:11-52` (`asForm`, `confirmDisabled`, `failure`, `pending`, `confirmVariant`), `status-badge.tsx:12` (tone `danger`/`warning`/`neutral`), `empty-state.tsx:17`, `page-heading.tsx:15`, `status-banner.tsx:28`, `field-error.tsx:7`; `components/ui/table.tsx`, `textarea.tsx`, `button.tsx` (`loading`). Không có RadioGroup: radio gốc trong `fieldset` như `app/(buyer)/e/[slug]/report/report-form.tsx:209-231`. Lý do + bộ đếm: `can-xu-ly/review-actions.tsx:311-345`. Giờ VN: `formatVnDateTime` `packages/contracts/src/event.ts:428`.
- Contracts: `moderation.ts` (`LockRequest` `:19-28`, `LockStatus` `:59`, `EventReportGroup` `:136`, `EventReportGroupDetail` `:177`, `EventReportsCloseResult` `:192`, `LOCK_REASON_MIN/MAX`), `admin.ts:163-187` (`adminEventReportPath` và các đường API), `event-reports.ts:27-37` (`EVENT_REPORT_REASONS`, `EVENT_REPORT_REASON_LABEL`), `order.ts:78` (`IDEMPOTENCY_KEY_HEADER`).

**Dashboard BTC:**
- Đường hủy của 7.1-b làm mẫu, không có helper chung: `ev/event-tabs.tsx:47,101-108,147-153` (`readOnly` Hạng vé, `CancelledPurchaseForm` + `PurchaseFormReview`), `sk/ticket-types-editor.tsx:95,102-219` (`readOnly`, hằng `CANCELLED_READ_ONLY`), `sk/order-limit-field.tsx:31,40-170` (`READ_ONLY_REASON`), `ev/event-settings.tsx:93-242` (`InfoForm`, 409 → toast + reload `:117-121`), `:260-261,291-295` (`STALE_CODES`), `:275-450` (`StatusActions`; "Kết thúc" có lý do + `aria-describedby` `:378-401`; Ẩn/Hiện lại `:346-376` chưa có), `:458-465` (`CancelEventSection`), `ev/cancel-event-section.tsx:107-115`, `ev/action-with-reason.tsx:11-31`, `ev/use-event-saved.ts:21-36` (`reload`). `sk/event-gate.tsx:36-62` (`useReloadWhenCancelled` theo dõi mọi mutation, mã `EVENT_CANCELLED`).
- `ev/thiet-lap/event-setup.tsx:13-16` → `sk/event-wizard.tsx:61-221` (không đọc `status`; bước 1 `:139-152`, bước 2 `:153-154`, bước 3 `PurchaseFormEditor` `:155-156`, "Lưu nháp"/"Tiếp" `:204-216`, lỗi `:130-133,170-189`); `sk/publish-panel.tsx:72-75` (dòng `ORGANIZATION_NOT_LOCKED`), `:141-154`, `:170-206,261-278`; `sk/tao/create-event.tsx:9-17`.
- "Tạo Sự kiện": `../organization-home.tsx:162,185-189,216-223`. Notices dùng chung: `statusNoticesQueryKey` `lib/reporting/api.ts:24` (shell luôn chạy, `publish-panel.tsx:150-154` đã đọc chung).
- Realtime: `components/tickee/status-banner-stack.tsx:43-48` (`PAID_SALES_CODES`), `:107-114` (`refreshOnSignal`, chưa tải lại Sự kiện), `:115-142`; `lib/realtime/use-live-resource.ts:35-40,97-155`; `eventQueryKey` `lib/event/api.ts:31`, `eventsQueryKey`, sale status `lib/event/sale-status.ts:23-31`. Badge: `sk/event-status.ts:43-73` (`SALE_REASON_BADGE.locked` đã có).
- Nội dung notice khóa đã có: `lib/reporting/status-notices.ts` (`ORGANIZATION_LOCKED_TITLE`, `EVENT_LOCKED_TITLE`).

**Test:** `e2e/admin-closed-beta.spec.ts:25,57-82,212-284,426-449`, `e2e/admin-dead-letter.spec.ts:21,59-73,239-270`, `e2e/admin-mock.ts:97-175` (CORS `:113-118` thiếu `idempotency-key`; `Call` không ghi header), `e2e/identity-mock.ts:38-46`, `e2e/fixtures.ts`; dashboard: `e2e/event-settings.spec.ts:96-226,592-627,866-890`, `e2e/ticket-types.spec.ts:478-518`, `e2e/purchase-form.spec.ts:645-672`, `e2e/publish.spec.ts:57-75`, `e2e/status-banners.spec.ts:315-341,408-447,480-519` (`fakeEventSource` `e2e/live-mock.ts:17`), `e2e/dashboard-shell.spec.ts:378-400`, `e2e/organizer-mock.ts:119-196`. Vitest node-only `test/**/*.test.ts`.
- Triage cũ liên quan phần tử bị ẩn khi chỉ đọc: `spec-7-1-b-web-huy-su-kien.md:235,251,252` (#3, #19, #20: `returnFocusId` trỏ "Thêm" đã ẩn, `Dialog` Sửa đang mở vẫn lưu → 409), `:233,255` (#1, #23: thay editor bằng `PurchaseFormReview`). Lý do bác (ca hiếm, `EventGate` tải lại) vẫn đứng cho khóa.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/lib/admin/moderation.ts` (mới), `apps/web/lib/admin/api.ts`, `apps/web/test/admin-moderation.test.ts` (mới) -- query key, fetch danh sách/chi tiết, mutation khóa/mở khóa/đóng (header khóa, body), `lockReasonError`, nhãn trạng thái nhóm, lý do kèm số, hành động nhật ký, câu hậu quả của `Dialog`.
- [x] `apps/web/app/(admin)/admin/closed-beta-review.tsx`, `apps/web/app/(admin)/admin/event-reports.tsx` (mới), `apps/web/app/(admin)/admin/admin-gate.tsx` (mới nếu dùng chung) -- tab "Báo cáo" (cuối dãy), tab theo `?tab=`, bảng nhóm + lọc + empty state; trạng thái chặn dùng chung cho trang chi tiết, hành vi tab cũ không đổi.
- [x] `apps/web/app/(admin)/admin/bao-cao/[eventId]/page.tsx`, `event-report-detail.tsx`, `moderation-dialogs.tsx` (mới) -- trang chi tiết và ba loại `Dialog` theo Always và I/O Matrix.
- [x] `apps/web/lib/event/lock.ts` (mới), `apps/web/test/event-lock.test.ts` (mới) -- lý do đóng băng của `EventDetail` (thứ tự: hủy → Sự kiện khóa → BTC khóa) và câu chữ.
- [x] `sk/[eventId]/event-settings.tsx`, `event-tabs.tsx`, `cancel-event-section.tsx`, `sk/ticket-types-editor.tsx`, `sk/order-limit-field.tsx`, `sk/event-gate.tsx`, `sk/[eventId]/thiet-lap/event-setup.tsx`, `sk/event-wizard.tsx`, `sk/publish-panel.tsx` -- chỉ đọc và nút tắt kèm lý do theo helper; tham số lý do chỉ đọc thay cho hằng của Sự kiện đã hủy; `EventGate` và form/nút xử lý `409 EVENT_LOCKED`/`ORGANIZATION_LOCKED`.
- [x] `apps/web/app/(dashboard)/btc/[orgId]/organization-home.tsx`, `apps/web/components/tickee/status-banner-stack.tsx` -- "Tạo Sự kiện" tắt kèm lý do; tín hiệu SSE và notice khóa đổi khi poll thì tải lại Sự kiện và danh sách Sự kiện.
- [x] `apps/web/e2e/admin-moderation.spec.ts` (mới), `e2e/admin-mock.ts` (CORS `idempotency-key`, ghi header), `e2e/event-settings.spec.ts`, `e2e/ticket-types.spec.ts`, `e2e/purchase-form.spec.ts`, `e2e/publish.spec.ts`, `e2e/status-banners.spec.ts`, `e2e/dashboard-shell.spec.ts` -- mọi dòng I/O Matrix (admin ở 1280×800; dashboard ở hai project di động, 320px không cuộn ngang).

**Acceptance Criteria:**
- Given Quản trị Tingee ở tab Báo cáo, when mở chi tiết một nhóm, khóa Sự kiện (bị step-up giữa chừng), rồi bấm "Quay lại", then request khóa gửi đúng một khóa idempotency cho cả lần đầu và lần phát lại, chi tiết có badge "Bị khóa" và dòng nhật ký mới, và trang về đúng tab Báo cáo.
- Given Owner đang mở tab Cài đặt của một Sự kiện, when Quản trị Tingee khóa BTC (SSE `org_status_changed`), then không tải lại trang mà Ẩn, Kết thúc, Hủy và form thông tin chuyển tắt/chỉ đọc kèm lý do BTC bị khóa, và banner "BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn." hiện.

## Spec Change Log

## Review Triage Log

Lượt 1 (30/11/2026). Nguồn: BH = Blind Hunter, EC = Edge Case Hunter, VG = Verification Gap.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | BH, VG, EC | Khóa/mở khóa đến khi wizard `thiet-lap` đang mở làm wizard remount về bước của `?buoc=` (thường bước 1); sau `409` của "Mở bán" focus rơi về `body` | medium | `thiet-lap/event-setup.tsx:26` đặt `key` theo lý do đóng băng; `step` là state trong `event-wizard.tsx:72`, "Tiếp"/"Bước sau" không ghi URL; `publish.spec.ts:498` mở thẳng `?buoc=4` nên không thấy | patch |
| 2 | VG | Không ca e2e nào cho wizard nhận đóng băng giữa chừng (đã sửa ô bước 1; tới bước 4 bằng "Tiếp" rồi `409`) | low | Cùng gốc #1; các ca wizard khác mở lúc đã khóa | patch (cùng #1) |
| 3 | BH | Khóa đến qua SSE/polling thì nội dung chưa lưu của form bị bỏ mà không báo | low | Đúng (`key` theo lý do đóng băng); cần đang gõ đúng lúc Quản trị Tingee khóa; báo phải dò form bẩn | reject |
| 4 | BH | "Tiếp tục thiết lập" của Sự kiện nháp (Tổng quan, Cài đặt) vẫn mời mở bán khi BTC bị khóa | low | `ev/event-tabs.tsx:90`, câu nháp ở `ev/event-settings.tsx`; dẫn vào wizard chỉ đọc | patch |
| 5 | BH, EC | Không có SSE thì không thấy khóa/mở khóa của Sự kiện đã kết thúc | low | Đúng: `EVENT_LOCKED` chỉ có cho Sự kiện còn bán được (Quyết định 7 của 7.4-a); cần mất SSE cộng Sự kiện đã kết thúc; lệnh ghi đầu tiên nhận `409` rồi tải lại | reject |
| 6 | BH, EC | Khóa/mở khóa không đổi gì (đối tượng đã ở kết quả) vẫn toast như vừa làm | low | Đúng; cần hai Quản trị Tingee thao tác chồng nhau; sửa phải so `LockStatus` trả về | reject |
| 7 | BH, EC | Bộ lọc tab Báo cáo không nằm trong URL; từ chi tiết quay lại thì về "Chờ xử lý" | low | Đúng; luồng chính dùng "Chờ xử lý" mặc định | reject |
| 8 | BH, EC | `Dialog` khóa: đối tượng đang chọn vừa bị khóa (refetch) thì "Khóa" tắt mà mô tả chỉ trỏ bộ đếm lý do | low | `moderation-dialogs.tsx:131` | patch |
| 9 | BH | Đổi radio không thông báo câu hậu quả mới | low | Câu hậu quả hiện ngay trong `Dialog`, nhãn radio nêu đối tượng | reject |
| 10 | BH | "Thử lại" bật khi nút xác nhận tắt, bấm không làm gì | low | `confirm-dialog.tsx:141` chặn submit khi `confirmDisabled`; lỗi tại ô vẫn hiện; không gửi request sai | reject |
| 11 | EC | Sau lỗi mạng đổi đối tượng/lý do rồi "Thử lại" thì gửi cùng khóa cho thao tác khác | false | api không lưu `Idempotency-Key` (Always của 7.4-a); hai thao tác khác nhau đều xử lý đúng | reject |
| 12 | EC | Khóa đến khi `Dialog` Hủy/Kết thúc đang mở: nút xác nhận vẫn bật | low | `409` → đóng `Dialog`, toast câu api, tải lại (`cancel-event-section.tsx`, `event-settings.tsx`) | reject |
| 13 | VG | `Dialog` "Kết thúc" nhận `409` khóa không có test | low | Ca `409` khóa duy nhất ở `StatusActions` bấm "Ẩn" (`event-settings.spec.ts:1264`) | patch |
| 14 | VG | Wizard chỉ đọc của Sự kiện đã hủy không có test | low | Mọi ca e2e mở `thiet-lap` dùng Sự kiện nháp hoặc bị khóa | patch |
| 15 | VG | Nhánh lỗi tải chi tiết báo cáo (5xx) và "Thử lại" không có test | low | Chỉ có ca 500 của danh sách (`admin-moderation.spec.ts:236`) và 404 của chi tiết | patch |
| 16 | BH | `moderationLogLabel` không ai dùng; câu "Chưa có báo cáo nào." định nghĩa hai lần | low | `lib/admin/moderation.ts`; chỉ test import | patch |
| 17 | BH | Câu lỗi khóa giả trong e2e lệch câu thật của api và lệch nhau | low | Câu thật ở `apps/api/src/modules/event/write-guard.ts` | patch |
| 18 | BH | E2e yếu: ca nhấn Enter trong `textarea` không assert; bấm cưỡng ép nút tắt rồi kiểm ngay; thiếu ca 5xx/step-up của đóng báo cáo, step-up mở khóa, `400` | low | Ca Enter vô nghĩa (`admin-moderation.spec.ts:466`); phần thiếu ca đi cùng đường xử lý đã có test ở `Dialog` khóa | patch (ca Enter), reject phần còn lại |
| 19 | BH | Nhãn `/admin` ("Duyệt Closed Beta", tablist "Danh sách BTC") không còn khớp các tab | low | Có từ trước: tab "Tạm ngừng bán", "Dead-letter" đã có trước 7.4-b | defer (E4-11) |
| 20 | BH | Chi tiết không hiện lúc đóng báo cáo; "Đánh dấu đã xử lý" không vào nhật ký | low | Always chỉ đòi lý do, mô tả, lúc gửi, trạng thái, nhóm IP; như 7.4-a #13 | reject |
| 21 | BH | Đổi bộ lọc hiện skeleton, trang nhảy | low | Truy vấn danh sách không giữ dữ liệu cũ | patch |
| 22 | BH | Badge "Bị khóa" ở cột Sự kiện cả khi chỉ BTC khóa | false | Đúng như dòng "Danh sách" của I/O Matrix | reject |
| 23 | EC | `admin-mock` sinh id nhật ký sai dạng uuid sau 50 dòng | false | Không test nào tạo quá vài dòng nhật ký | reject |

## Design Notes

- **Trang chi tiết thay cho `Sheet`:** mọi thao tác đều qua `Dialog`; mở `Dialog` trong `Sheet` là modal chồng modal. Trang riêng còn cho link trực tiếp tới một nhóm.
- **Lý do đóng băng từ `EventDetail`, không từ `notices`:** `EventDetail` có `lock`/`organizationLocked` cho đúng Sự kiện đang xem; `notices` chỉ dùng cho "Tạo Sự kiện" (chưa có Sự kiện) và cho banner. Lý do do Quản trị Tingee nhập chỉ có trong notice, nên dòng lý do ở nút dùng câu cố định.
- **Không chạm `purchase-form-editor.tsx` (E4-10 F3: "tách … trước story đầu tiên mở rộng file đó"):** chỉ đọc theo đúng đường 7.1-b đã chọn (thay editor bằng `PurchaseFormReview`, Design Notes của `spec-7-1-b-web-huy-su-kien.md`), nên story không mở rộng file đó và điều kiện không khớp.
- **Câu chữ (đề xuất):** Sự kiện bị khóa: "Sự kiện đang bị Tingee khóa nên không thay đổi được." BTC bị khóa: "BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện." Hậu quả khóa Sự kiện: "Sự kiện ngừng nhận Đơn ngay. Đơn đang chờ thanh toán vẫn được trả tiền và phát Vé; Vé đã phát vẫn hợp lệ. BTC không sửa được Sự kiện này."; khóa BTC: "Mọi Sự kiện của {BTC} ngừng nhận Đơn; BTC không tạo hay sửa Sự kiện nào. BTC vẫn xem Đơn, check-in và xuất danh sách."; mở khóa: "Sự kiện bán lại nếu còn bán được. Khóa khác (Sự kiện hoặc BTC) vẫn giữ."

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm test` -- expected: web, contracts Vitest xanh (api không đổi).
- `pnpm test:e2e` -- expected: Playwright xanh; ca chập chờn theo luật "Test đỏ rồi xanh".

**Manual checks (if no CLI):**
- Stack e2e local (`e2e-stack` + `web-e2e`, BTC demo của seed, Mailpit; tài khoản Quản trị Tingee bật 2FA và cờ `platform_admin`): ở `/admin` › Báo cáo thấy nhóm của một báo cáo vừa gửi, mở chi tiết, khóa Sự kiện qua `Dialog`; đăng nhập Owner thấy banner, tab Cài đặt có nút tắt kèm lý do; khóa BTC thấy "Tạo Sự kiện" tắt; mở khóa cả hai và "Đánh dấu đã xử lý"; nhật ký đủ dòng.

## Implementation Notes

- **Admin:** cổng quyền tách ra `admin/admin-gate.tsx` (`useAdminGate(error, returnTo)`, `isAdminGateError`, `AdminLoading`), dùng ở `ClosedBetaReview` và trang chi tiết; `401` quay về trang hiện tại (`/admin`, `/admin?tab=…`, `/admin/bao-cao/:id`). Tab đọc từ `?tab=` bằng `useSearchParams` (mẫu `event-tabs.tsx`, `replaceState`); `/admin` dựng tĩnh nên `page.tsx` bọc `Suspense`. Tab "Báo cáo" (`event-reports.tsx`) cuối dãy, lọc bằng radio trong `fieldset`, truy vấn nằm ở `ClosedBetaReview` để cổng quyền đọc theo tab đang mở.
- **Trang chi tiết:** `bao-cao/[eventId]/{page,event-report-detail,moderation-dialogs}.tsx`. Mỗi lần mở `Dialog` sinh khóa (`newFunnelId`) giữ trong ref và truyền trong biến mutation; `Dialog` mount mới theo `key` mỗi lần mở (ô lý do, lựa chọn đối tượng làm lại). Lỗi đã chốt = `isSettledModerationError` (HTTP `404`/`400`); lỗi chặn trang → đóng `Dialog` + tải lại; còn lại hiện trong `Dialog`. Xong thao tác thì focus về `h1`. `ConfirmDialog` thêm prop tùy chọn `failureAction` (nút "Thử lại" là `submit` của form `Dialog`).
- **Dashboard:** `lib/event/lock.ts` (`eventFreezeOf`, `freezeReason(freeze, surface)`, `readOnlyReasonOf`, `isLockError`, `isFrozenError`). `TicketTypesEditor`/`OrderLimitField` bỏ prop `readOnly`, tự tính câu chỉ đọc từ `event` (Sự kiện đã hủy giữ đúng câu 7.1). Form mua chỉ đọc dùng `read-only-purchase-form.tsx` (mới; thay `CancelledPurchaseForm`, dùng chung tab và wizard bước 3). Wizard chỉ đọc khi có lý do đóng băng (kể cả đã hủy): không "Lưu nháp"/"Tiếp", thay bằng "Quay lại"/"Bước sau" không lưu; `PublishPanel` nhận `frozenReason` (chỉ lý do, kèm link công khai nếu đã rời nháp). `EventSetup` đặt `key` theo lý do đóng băng để nạp lại giá trị server, và giữ bước đang mở cùng cờ focus của `PublishPanel` ở trên phần tử có `key` (khóa/mở khóa giữa chừng không về bước của `?buoc=`; "Mở bán" nhận lỗi khóa thì panel lý do mới nhận focus tiêu đề). Sự kiện nháp của BTC bị khóa: Tổng quan và tab Cài đặt nêu lý do khóa kèm "Xem thiết lập" thay cho lời mời mở bán. Tạo Sự kiện nhận `409 ORGANIZATION_LOCKED` → banner câu api, không "Thử lại".
- **Realtime:** `status-banner-stack.tsx` tải lại `eventDetailsQueryPrefix(orgId)` (mới ở `lib/event/api.ts`) và danh sách Sự kiện ở mọi tín hiệu; khi polling thấy tập notice `ORGANIZATION_LOCKED`/`EVENT_LOCKED` đổi thì tải lại Sự kiện, danh sách và trạng thái bán (gộp logic so khóa vào `useNoticeSetChange`). "Tạo Sự kiện" đọc `notices` qua `statusNoticesQueryKey`.

- **Kiểm chứng (30/11/2026):** `pnpm typecheck` sạch; `pnpm lint:deps` sạch; web Vitest 571 xanh (thêm 19 ca ở `admin-moderation.test.ts`, `event-lock.test.ts`); api, contracts không đổi. `pnpm test:e2e`: 1.686 xanh, 2 đỏ. (1) Ca mới `event-settings.spec.ts` "lưu thông tin trên trang cũ…" do test đua (đổi state trước khi Sự kiện tải xong); đã sửa bằng cách chờ form sửa được trước khi khóa, chạy lại `event-settings` + `publish` `--repeat-each=3` hai project: mọi ca của `event-settings` xanh. (2) `publish.spec.ts:232` ("mở bán làm mới trạng thái bán…", ios-webkit, `eventsTab.click()` hết giờ) chập chờn có từ trước: chạy riêng `publish.spec.ts` ios-webkit `--repeat-each=10`, bản này đỏ 2/10, baseline `d23a294` đỏ 1/10; chạy riêng ca đó 20 lần xanh 20/20. Đã ghi mục E2-8 mới trong `deferred-work.md` (agent chính).
- **Kiểm chứng lại (30/11/2026, agent chính):** `pnpm typecheck`, `pnpm lint:deps` sạch; `pnpm test`: web 571, contracts 456, api 2.170 xanh; `pnpm test:e2e`: 1.687 xanh, 1 đỏ `public-event-revalidate.spec.ts:15` (android-chromium, chập chờn có từ trước), chạy lại riêng `--repeat-each=3` 3/3 xanh; ghi "Gặp lại" dưới mục E2-8 có sẵn.
- **Lựa chọn diễn giải (để review):** wizard `thiet-lap` chỉ đọc cả khi Sự kiện đã hủy (trước đây vào thẳng URL vẫn sửa được rồi nhận 409); Sự kiện đã mở bán bị khóa thì bước 4 nêu lý do khóa thay cho "Đang mở bán", vẫn có link công khai.
- **Sau review lượt 1 (patch #1, #2, #4, #8, #13–#18 phần ca Enter, #21):** `EventSetup` giữ bước đang mở và cờ focus ở trên phần tử có `key`, nên khóa/mở khóa giữa chừng không đưa wizard về bước của `?buoc=`; panel bước 4 mount lại sau lỗi khóa của "Mở bán" thì focus tiêu đề. Sự kiện nháp của BTC bị khóa: "Xem thiết lập" + câu lý do thay cho "Tiếp tục thiết lập". `Dialog` khóa trỏ `aria-describedby` vào "Đang bị khóa" khi đối tượng đã khóa. Thêm e2e: "Kết thúc" nhận `409 EVENT_LOCKED`, wizard của Sự kiện đã hủy, lỗi 5xx của chi tiết báo cáo, tới bước 4 bằng "Tiếp" rồi `409`, sửa ô rồi khóa qua SSE. Bỏ `moderationLogLabel`; câu lỗi khóa trong e2e dùng chung `EVENT_LOCKED_MESSAGE`/`ORGANIZATION_LOCKED_MESSAGE` đúng câu api; danh sách nhóm giữ dữ liệu cũ khi đổi bộ lọc. Defer: #19 → E4-11.
- **Kiểm chứng sau patch (30/11/2026):** `pnpm typecheck`, `pnpm lint:deps` sạch; `pnpm test`: web 571, contracts 456 xanh; api lần đầu đỏ 10 ca `/v1/admin/*` (500) vì `tickee_test` tích lũy 65.900 BTC `pending` vượt giới hạn tham số Postgres (không do 7.4-b, api không đổi; ghi mục E2-8); dựng lại `tickee_test` (Mason duyệt) rồi chạy lại: 2.170/2.170 xanh. `pnpm test:e2e`: 1.697 xanh, 1 đỏ `event-orders.spec.ts:504` (ios-webkit, hết hạn), chạy lại riêng 3/3 xanh (ghi mục E2-8).
- Kiểm thủ công (30/11/2026): "Stack e2e local (`e2e-stack` + `web-e2e`, BTC demo của seed, Mailpit; tài khoản Quản trị Tingee bật 2FA và cờ `platform_admin`): ở `/admin` › Báo cáo thấy nhóm của một báo cáo vừa gửi, mở chi tiết, khóa Sự kiện qua `Dialog`; đăng nhập Owner thấy banner, tab Cài đặt có nút tắt kèm lý do; khóa BTC thấy "Tạo Sự kiện" tắt; mở khóa cả hai và "Đánh dấu đã xử lý"; nhật ký đủ dòng." — đạt. Agent kiểm trên stack e2e local (DB `tickee_e2e` dựng lại và seed; web `next start` bản build cuối) trong trình duyệt của app: dữ liệu dựng bằng script HTTP (Owner tạo và mở bán Sự kiện 0đ, Người mua gửi báo cáo, tài khoản Quản trị Tingee bật 2FA rồi đặt cờ bằng SQL của migrator); đăng nhập trong trình duyệt bằng OTP đọc ở Mailpit và mã TOTP tính từ khóa test. Kết quả:
  - Quản trị Tingee: `/dang-nhap?returnTo=/admin?tab=bao-cao` → OTP → dialog step-up toàn cục → tab "Báo cáo" có nhóm "Kiểm tay 7.4-b" (1/1, "Lừa đảo, thu tiền mà không tổ chức (1)", "Chờ xử lý", "Xem chi tiết"). Chi tiết: Sự kiện, link trang công khai, BTC "Không bị khóa", báo cáo kèm nhóm IP 6 ký tự, "Chưa có lần khóa hay mở khóa nào.".
  - `Dialog` khóa: mặc định chọn Sự kiện, câu hậu quả, "Khóa" tắt khi chưa có lý do; khóa xong có badge "Bị khóa" kèm lúc khóa, lý do, "Mở khóa Sự kiện" và dòng nhật ký. Mở lại `Dialog`: lựa chọn Sự kiện tắt kèm "Đang bị khóa", mặc định chọn BTC; khóa BTC xong "Khóa" tắt kèm "Sự kiện và BTC đều đang bị khóa.".
  - Owner BTC demo: trang chủ BTC có hai banner danger không đóng được ("BTC đang bị khóa — mọi Sự kiện ngừng nhận Đơn." và "Sự kiện bị khóa — ngừng nhận Đơn.", kèm lý do và "Liên hệ Tingee."), "Tạo Sự kiện" là nút tắt kèm "BTC đang bị Tingee khóa nên không tạo hay thay đổi được Sự kiện.", thẻ Sự kiện badge "Bị khóa". Tab Cài đặt: form chỉ đọc kèm banner "Sự kiện đang bị Tingee khóa nên không thay đổi được.", "Ẩn Sự kiện", "Kết thúc", "Hủy Sự kiện" tắt, mỗi nút có `aria-describedby` tới câu lý do đó.
  - Quản trị Tingee (đăng nhập lại, `returnTo` về đúng trang chi tiết): "Mở khóa BTC" rồi "Mở khóa Sự kiện" (lý do bắt buộc) → cả hai "Không bị khóa"; "Đánh dấu đã xử lý" (`Dialog` nêu "Đóng 1 báo cáo…") → "Đã xử lý", 0/1; nhật ký 4 dòng mới trước (mở khóa Sự kiện, mở khóa BTC, khóa BTC, khóa Sự kiện) đủ email và lý do. "Quay lại" về `/admin?tab=bao-cao`, bộ lọc "Chờ xử lý" trống ("Chưa có báo cáo nào.").

