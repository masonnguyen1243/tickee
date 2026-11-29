---
title: 'Story 7.3: Người mua báo cáo Sự kiện'
type: 'feature'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '88a9c050e3f9fd886d4c513a4d3ba31ed50796ee'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-7-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Closed Beta chưa có KYC, nên báo cáo vi phạm là lớp chống Sự kiện lừa đảo chính (FR-35, R-1), nhưng Người mua chưa có cách nào báo cho Tingee một Sự kiện đáng ngờ. Story 7.4 (Quản trị Tingee xem báo cáo, khóa) cần dữ liệu báo cáo để làm việc.

**Approach:** Trang Sự kiện công khai có link "Báo cáo Sự kiện" ở cuối trang, mở trang báo cáo của Người mua (bắt đăng nhập qua `BuyerGate`, giữ `returnTo`): chọn lý do từ danh mục ở `packages/contracts` + mô tả. Mô-đun `admin` sở hữu bảng `event_reports` và lệnh tạo báo cáo: mỗi người tối đa một báo cáo mở cho mỗi Sự kiện, giới hạn tốc độ theo user và IP đếm trong Postgres (AD-31). BTC không bao giờ thấy danh tính người báo cáo (FR-35, UX-DR25).

**Quyết định (Mason, 29/11/2026):**
1. **E5-5 (`epic-5-retro-e5-5-no-ky-thuat`), phần helper làm trong spec này:** helper `platform/rate-limit` (khóa advisory, tìm lần thứ N trong cửa sổ, tính `retryAfterSeconds`, khóa HMAC từ HKDF); chuyển cả 4 bộ cũ (tạo Đơn, tra tay, presign ảnh, phần đếm gửi của OTP) sang helper, giữ nguyên bảng, thứ tự khóa, cách dọn, mã lỗi và câu chữ; bộ báo cáo dùng helper; `clientIp` và kiểm `Idempotency-Key` dùng chung ở `platform/http` thay mọi bản chép. Test hiện có của 4 bộ là test hồi quy, không sửa assertion.
2. **Lý do và mô tả:** 5 lý do, mã ổn định ở `packages/contracts`: `scam` "Lừa đảo, thu tiền mà không tổ chức"; `misleading` "Thông tin Sự kiện sai hoặc gây hiểu nhầm"; `impersonation` "Mạo danh người, tổ chức hoặc thương hiệu khác"; `prohibited` "Nội dung vi phạm pháp luật hoặc không phù hợp"; `other` "Lý do khác". Mô tả tùy chọn, tối đa 1.000 ký tự sau `trim`; bắt buộc ít nhất 10 ký tự khi chọn `other`.
3. **Gửi lại khi đã có báo cáo mở:** `200 {result: 'already_open'}`, không thêm dòng, không đổi nội dung cũ; web thay form bằng "Bạn đã báo cáo Sự kiện này. Tingee đang xem xét."

**Quyết định sau review (Mason, 29/11/2026):**
4. **Thời hạn lưu `reporter_ip_hmac` (Triage #1):** giữ như hiện tại, không dọn, cột vẫn `NOT NULL` và chặn UPDATE. Story 7.4 dùng HMAC IP để thấy nhiều báo cáo cùng một máy. Thời hạn lưu chốt cùng PRD Câu hỏi mở #8 (pháp chế); Story 7.6 gỡ liên kết người báo cáo khi xóa tài khoản.

## Boundaries & Constraints

**Always:**
- Route `POST /v1/events/:slug/reports` thuộc `admin` nhưng không nằm dưới `/v1/admin` (guard Quản trị Tingee chặn route Người mua ở đó). Cần phiên đăng nhập (guard toàn cục: phiên, TOTP, đồng ý NĐ 13), không `@Public()`, không `@RequirePermission`. Owner/Admin/CTV của chính BTC đó cũng báo cáo được như mọi người.
- Thứ tự kiểm: header `Idempotency-Key` (uuid, bắt buộc, không lưu, như tiền lệ 4.4) → body → Sự kiện theo slug → báo cáo `open` đã có của user cho Sự kiện → giới hạn tốc độ → INSERT, cùng một transaction. Lần bị chặn trước bước giới hạn không được đếm.
- Báo cáo được mọi Sự kiện trang công khai hiện: `published`, `hidden`, `cancelled`, bị khóa, đã kết thúc. Nháp hoặc slug sai → `404 EVENT_NOT_FOUND`.
- Mỗi người tối đa một báo cáo `open` cho mỗi Sự kiện, giữ bằng unique một phần `(event_id, reporter_user_id) WHERE status = 'open'`. Hai request song song chỉ tạo một dòng; request thua đi nhánh "đã có báo cáo mở".
- Giới hạn tốc độ theo user và theo HMAC IP, cửa sổ trượt, đếm trong Postgres; vượt → `429 EVENT_REPORT_RATE_LIMITED` kèm `retryAfterSeconds`. Không lưu IP thô; HMAC dùng khóa HKDF nhãn riêng từ `BETTER_AUTH_SECRET`, như các bộ đếm hiện có.
- BTC không thấy danh tính người báo cáo: không route `/v1/orgs/*` nào đọc `event_reports`; phản hồi cho người báo cáo chỉ có kết quả của chính họ. Log không chứa `description`, IP hay email; marker log chỉ có id.
- Web: link "Báo cáo Sự kiện" hiện ở cuối trang Sự kiện ở mọi trạng thái, trên link vẫn bấm được khi `PurchaseBar` cố định. Trang báo cáo giữ nội dung đã nhập khi lỗi; lỗi mạng/5xx có "Thử lại" gửi lại cùng khóa `Idempotency-Key`; `429` nêu thời gian chờ, không có "Thử lại". Chạy được ở 320px, WCAG 2.2 AA (radio trong `fieldset`/`legend`, lỗi `role="alert"`, focus về thông báo kết quả).
- Route mới có mặt trong kho route của `test/organizer/isolation.test.ts` với đúng thuộc tính: không `@Public`, không quyền BTC.

**Never:**
- Không làm màn Quản trị Tingee, danh sách báo cáo, đóng báo cáo hay khóa (Story 7.4). Không email hay thông báo cho BTC/Tingee khi có báo cáo (PRD Câu hỏi mở #7 chưa chốt).
- Không ẩn danh báo cáo khi xóa tài khoản: Story 7.6 nhận (`description` được khai báo trong `PII_COLUMNS`, nên test danh mục của 7.6 sẽ đòi handler).
- Không ghi audit cho lệnh tạo báo cáo (không thuộc danh sách audit bắt buộc của epic).
- Không đặt header `Retry-After` (giữ dạng `details.retryAfterSeconds` như các bộ đếm cũ).
- Không làm các phần khác của E5-5 không dính 7.3: hash token vào `platform/crypto`, tách `checkin-event-screen.tsx`, cột `checkin_method`. Các phần đó vẫn thuộc action item `epic-5-retro-e5-5-no-ky-thuat`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Gửi lần đầu | Đã đăng nhập, Sự kiện `published`, body hợp lệ | `201 {result: 'created'}`; một dòng `event_reports` `open` có `reporter_ip_hmac`; web hiện "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này." | N/A |
| Đã có báo cáo mở | Cùng user, cùng Sự kiện | `200 {result: 'already_open'}`; web hiện "Bạn đã báo cáo Sự kiện này. Tingee đang xem xét." | Không thêm dòng, không đổi dòng cũ, không đếm giới hạn |
| Gửi song song | Hai request, chưa có báo cáo mở | Đúng một dòng; request kia như "đã có báo cáo mở" | Bắt lỗi unique |
| Sự kiện không bán | `hidden` / `cancelled` / bị khóa / đã kết thúc | `201` như gửi lần đầu | N/A |
| Không có Sự kiện | Nháp hoặc slug sai | `404 EVENT_NOT_FOUND` | Web về `/e/{slug}` (trang 404) như Checkout |
| Chưa đăng nhập | Không phiên | `401 UNAUTHENTICATED` | Web: `BuyerGate` → `/dang-nhap?returnTo=/e/{slug}/report` |
| Body sai | Lý do ngoài danh mục; mô tả > 1.000 ký tự; `other` mà mô tả < 10 ký tự | `400 VALIDATION_FAILED` | Web chặn trước ở trường, giữ nội dung |
| Thiếu khóa | Không có / sai `Idempotency-Key` | `400 VALIDATION_FAILED`, issue `headers.idempotency-key` | N/A |
| Vượt giới hạn | Quá số lần theo user hoặc theo IP trong cửa sổ | `429 EVENT_REPORT_RATE_LIMITED`, `retryAfterSeconds` | Web nêu thời gian chờ, giữ nội dung, không "Thử lại" |
| Mạng lỗi / 5xx | Request không tới hoặc lỗi máy chủ | Không có dòng mới, hoặc có dòng mà mất phản hồi | Web giữ nội dung + "Thử lại" cùng khóa; lần gửi lại đi nhánh "đã có báo cáo mở" nếu dòng đã tạo |

</frozen-after-approval>

## Code Map

**API** (gốc `apps/api/src`):
- `modules/admin/index.ts` (chỉ xuất `AdminModule`), `admin.module.ts` (`forRoot`, ba controller Quản trị Tingee, middleware IP chỉ cho `admin`, `admin/{*path}`). Chưa có `schema.ts`. Route Người mua không được nằm dưới `/v1/admin`: `identity/platform-admin.guard.ts:51`, `test/admin/closed-beta.test.ts:113-116`.
- `modules/event/public-event.ts:87` -- `publicEventBySlug(db, slug)` (xuất qua `event/index.ts`): `id`, `organizationId`, `status`, `lockedAt`, `effectiveEndAt`; `404 EVENT_NOT_FOUND` cho slug sai/nháp; vẫn trả `hidden`, `cancelled`, bị khóa. `module-graph.cjs:17` -- `admin: ['organizer']`, phải thêm `event`.
- `modules/ordering/orders.controller.ts:12,21` -- mẫu route Người mua (`BuyerRequest`, `req.user.id`, `clientIp`, `events/:slug/orders`). Guard toàn cục `identity/session.guard.ts:24`.
- Giới hạn tốc độ (lõi chung: `pg_advisory_xact_lock(hashtextextended(…))`, `nth()` = `OFFSET limit-1 LIMIT 1` trong cửa sổ, `allowedAt`, `dbNow`, HMAC IP bằng HKDF): `modules/ordering/order-rate-limit.ts:36-91` (khóa theo user, `transaction` riêng, dọn ở `safety-net-jobs.ts:114-120`); `modules/checkin/lookup-rate-limit.ts:28-85` (chép gần nguyên, dọn cron `lookup-attempts-jobs.ts:19-27`); `modules/event/event-image-rate-limit.ts:28-106` (khóa user rồi org, dọn inline 500 dòng, chỉ đếm lần cấp thành công trong cùng tx, log marker `warn`); `modules/identity/otp-rate-limit.ts:66-114` (khóa email rồi IP, cooldown 60 giây, `lockedForMs`, `release()`, `consumeGoogleStart` `:123` đếm `count(*)`). Hằng giới hạn ở contracts (`order.ts:485`, `checkin.ts:385`, `event.ts:136`). Test: `test/event/event-image-rate-limit.test.ts:59` (lùi `created_at`), `test/checkin/lookup.test.ts:447-466` (chèn hàng loạt theo `ip_hmac`), `test/identity/otp-login.test.ts:213` (`createHarness({TRUST_PROXY_HOPS: 1})` + `X-Forwarded-For`).
- `clientIp` chép 3 chỗ: `modules/identity/identity.controller.ts:21` (`reauth.controller.ts:7` dùng lại), `modules/ordering/orders.controller.ts:21`, `flows/checkin-lookup.controller.ts:23`. Kiểm `Idempotency-Key` chép 4 chỗ, cùng lỗi `400 VALIDATION_FAILED` issue `headers.idempotency-key`: `modules/payment/review-actions.controller.ts:20`, `modules/ordering/event-refunds.controller.ts:18`, `modules/ordering/orders.service.ts:69` (hạ chữ thường để lưu), `flows/checkin-lookup.controller.ts:32`. Trust proxy ở `roles/api.ts:22`.
- `platform/db/columns.ts` (`id()` uuidv7, `timestamptz()`, `createdAt()`); mẫu enum `text(…, {enum})` + `check()` và unique một phần: `modules/payment/schema.ts:122-124`, `modules/ordering/schema.ts:143`. Cột `user_id` khác mô-đun không có FK (`modules/checkin/schema.ts:81`). `platform/db/grants.ts:27` -- `UPDATE_PROTECTED_COLUMNS`. Migration mới nhất `apps/api/drizzle/0040_sheet_auth_revoked_at.sql`; sinh bằng `pnpm db:generate`.
- `platform/http/app-error.ts:3-79` -- `DEFAULT_STATUS` (phải có mọi mã). `platform/logging/pino-options.ts:37-70` -- che log theo `PII_KEYS`.

**Contracts** (`packages/contracts/src`): `errors.ts` (`ErrorCode`; mỗi mã 429 có `XxxRateLimitedDetails`), `order.ts:78-79` (`IDEMPOTENCY_KEY_HEADER`, `IdempotencyKey`), `pii.ts` (`PII_COLUMNS`, chưa có `admin`), `identity.ts:85-97` (`safeReturnTo`), `eventPagePath`, `checkoutPath` (mẫu hàm đường dẫn).

**Web** (gốc `apps/web`):
- `app/(public)/e/[slug]/page.tsx:80-114` -- Server Component ISR 30 giây; cuối trang là khối Giới thiệu/Chính sách hoàn vé (`:107-114`); không có `<footer>`. `components/tickee/purchase-bar.tsx:20` cố định dưới `lg`, `app/globals.css:258-272` đã đệm đáy.
- `app/(buyer)/layout.tsx` (một cột, slug tiếng Anh), `app/(buyer)/buyer-gate.tsx:31-40` (`BuyerGate`: 401 → đăng nhập với `returnTo` là URL hiện tại, chưa đồng ý → `/dong-y`), `app/(buyer)/e/[slug]/checkout/page.tsx` (mẫu: `loadEvent` → nháp/slug sai `redirect(eventPagePath(slug))`, `robots` noindex, bọc gate client).
- `app/(buyer)/e/[slug]/checkout/checkout-order-form.tsx:99,192,299-355,415-428` -- khóa `Idempotency-Key` một lần mở form (`useState(newFunnelId)`), radio trong `fieldset`, lỗi `{message, retry}` `role="alert"` + "Thử lại", câu 429 không "Thử lại". `lib/order/checkout-form.ts:151-158` (`rateLimitedMessage`, `isRetryableSubmitError`). `app/(dashboard)/btc/[orgId]/can-xu-ly/review-actions.tsx:326-345` (textarea có bộ đếm + `FieldError`). `components/tickee/status-banner.tsx`, `components/ui/textarea.tsx`, `components/tickee/field-error.tsx`, `Button` có `loading`.
- `lib/api/client.ts:127` (`apiRequest(path, {schema, init})`), `lib/api/errors.ts` (`ApiError`), `lib/api/message-of.ts`.
- Test: `e2e/public-event-api.ts:30-39,105` (API giả cho SSR, `PUBLIC_EVENTS`), `e2e/public-event.spec.ts:42,295-303` (`mockAvailability`, 320px), `e2e/identity-mock.ts`, `e2e/purchase.spec.ts:214-238,306,320,451-480` (mock POST kèm OPTIONS, `returnToOf`, `signInWithOtp`, đăng nhập rồi quay lại), `e2e/fixtures.ts` (luôn import `test` từ đây), `test/refunds.test.ts:171-204` (assert header idempotency).

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/event-reports.ts` (mới, xuất ở `index.ts`), `errors.ts`, `pii.ts` -- danh mục lý do + nhãn, `EventReportRequest`, `EventReportResult`, `EVENT_REPORT_RATE_LIMITS` (cửa sổ 3.600 giây, 5 báo cáo/user, 20/IP), `eventReportPath(slug)` (`/e/{slug}/report`), `eventReportApiPath(slug)`; mã `EVENT_REPORT_RATE_LIMITED` + `EventReportRateLimitedDetails`; `PII_COLUMNS.admin = ['description']` -- hợp đồng dùng chung web/api.
- [x] `apps/api/src/platform/rate-limit/*`, `platform/http/client-ip.ts`, `platform/http/idempotency-key.ts` (mới) và các bộ đếm, controller ở Code Map -- Quyết định 1.
- [x] `apps/api/src/modules/admin/schema.ts` (mới), migration `apps/api/drizzle/0041_*.sql`, `platform/db/grants.ts` -- `event_reports(id, event_id, organization_id, reporter_user_id, reporter_ip_hmac, reason, description, status 'open'|'closed', created_at)`, CHECK lý do và trạng thái, unique một phần `(event_id, reporter_user_id) WHERE status = 'open'`, index `(reporter_user_id, created_at)` và `(reporter_ip_hmac, created_at)` cho bộ đếm; chặn UPDATE mọi cột trừ `status`.
- [x] `apps/api/src/modules/admin/event-reports.{service,controller}.ts` (mới), `admin.module.ts`, `api.module.ts`, `module-graph.cjs`, `platform/http/app-error.ts` -- lệnh tạo theo Always và I/O Matrix; cấu hình khóa HMAC vào `AdminModule.forRoot`.
- [x] `apps/api/test/admin/event-reports.test.ts` (mới), `test/organizer/isolation.test.ts` -- mọi dòng I/O Matrix (song song bằng `Promise.all`, IP bằng `X-Forwarded-For` + `TRUST_PROXY_HOPS`), log không có `description`, route trong kho cách ly.
- [x] `apps/web/lib/event/report.ts` (mới), `apps/web/test/event-report.test.ts` (mới) -- gửi báo cáo (header khóa), kiểm form theo Quyết định 2, câu chữ thành công / đã báo cáo / 429 / lỗi.
- [x] `apps/web/app/(buyer)/e/[slug]/report/page.tsx`, `report-form.tsx` (mới), `apps/web/app/(public)/e/[slug]/page.tsx` -- trang báo cáo và link cuối trang Sự kiện theo Always.
- [x] `apps/web/e2e/event-report.spec.ts` (mới), `e2e/public-event-api.ts` -- link ở trạng thái thường và đã hủy; chưa đăng nhập → đăng nhập → quay lại form; gửi thành công; đã báo cáo; lỗi mạng giữ nội dung + "Thử lại" gửi lại cùng khóa; 429; 320px không cuộn ngang.

**Acceptance Criteria:**
- Given chưa đăng nhập trên trang Sự kiện, when bấm "Báo cáo Sự kiện" rồi đăng nhập bằng OTP, then quay về `/e/{slug}/report` và thấy form chọn lý do + mô tả.
- Given form đã điền mà lần gửi lỗi mạng, when bấm "Thử lại", then request mang cùng `Idempotency-Key`, nội dung không mất, và thành công thì thấy "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này.".
- Given Owner của BTC tổ chức Sự kiện đã nhận báo cáo, when gọi mọi route `/v1/orgs/:orgId/*`, then không phản hồi nào chứa người báo cáo hay nội dung báo cáo; log của lệnh tạo không chứa `description`.

## Spec Change Log

## Review Triage Log

Lượt 1 (29/11/2026). Nguồn: BH = Blind Hunter, EC = Edge Case Hunter, VG = Verification Gap.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | BH | `reporter_ip_hmac` lưu mãi, `NOT NULL` + chặn UPDATE nên không xóa được sau cửa sổ đếm; các bảng đếm khác đều có dọn | medium | Đúng: `admin/schema.ts` cột `NOT NULL`, `grants.ts` chặn UPDATE; không job nào dọn `event_reports`. Thời hạn lưu là quyết định sản phẩm/pháp chế (PRD Câu hỏi mở #8), spec không nói | intent_gap → Mason chọn giữ (Quyết định 4), không đổi code |
| 2 | VG, BH | Nhánh bắt lỗi unique (`23505` → `already_open`) không test nào chạy tới | low | Khóa advisory theo user làm request thứ hai luôn đi nhánh SELECT; grep test không có `ONE_OPEN_KEY`/tên ràng buộc | patch |
| 3 | VG, BH | Nhánh lỗi gửi của form (401, 404 `EVENT_NOT_FOUND`, 400 có `issues`) không có test | low | `e2e/event-report.spec.ts` chỉ giả 201/200/429/mất mạng; 401 của test đăng nhập dừng ở `BuyerGate` | patch |
| 4 | VG | Route báo cáo trong `AdminModule` chưa test với `ADMIN_ALLOWED_CIDRS` bật | low | `admin-ip.test.ts:218` chỉ thử `/v1/me/memberships`, `/v1/identity/me`, `/healthz`; production bắt buộc CIDR | patch |
| 5 | VG | Cột `id` trong `UPDATE_PROTECTED_COLUMNS` của `event_reports` không được assert | low | Vòng lặp ở test quyền DB thiếu `id` | patch |
| 6 | EC | Sửa lý do/mô tả trong lúc đang gửi: bản sửa bị bỏ, kết quả thay form | low | `report-form.tsx` không khóa trường khi `busy`; body đã chụp lúc bấm gửi | patch |
| 7 | BH | 429 ghi "Bạn đã gửi quá nhiều báo cáo" cả khi giới hạn theo IP chặn một tài khoản chưa gửi gì; log không nêu giới hạn nào | low | Đúng ở service và `reportRateLimitedMessage`. Sửa câu là sửa trực tiếp; phần log cần đổi API helper, không làm | patch (câu chữ) |
| 8 | BH | `uniqueViolation` thành bản chép thứ tư | low | Giống hệt `ordering/place-order.ts:62`; `event/event.service.ts:58`, `organizer/payout-account.service.ts:173` cùng lõi. Sẽ lệch khi cách Drizzle bọc lỗi đổi | patch |
| 9 | BH | `idempotencyKeyOf` không còn hạ chữ thường; không test nào ghim việc `orders.service.ts` tự hạ | low | Không ca nào trong `orders.test.ts` gửi khóa viết hoa | patch |
| 10 | BH | Comment `AdminModule` "Mọi controller dưới `admin/…`" mơ hồ vì `EventReportsController` cũng ở `modules/admin` | low | Đúng; nên nói route dưới `/v1/admin` | patch |
| 11 | EC | IPv6: một máy đổi địa chỉ trong cùng /64 để lách giới hạn theo IP | medium | Đúng; cùng lỗ ở cả bốn bộ đếm cũ (HMAC nguyên địa chỉ), có từ trước story | defer |
| 12 | BH | Ràng buộc của `event_reports` sẽ chặn ẩn danh khi xóa tài khoản ở 7.6 | low | Đúng nhưng chưa là lỗi: 7.6 nhận (Never của spec) và phải mở UPDATE/cho NULL; để 7.6 xét | reject (để 7.6 xét, ghi defer `story: 7.6`) |
| 13 | BH | Lệch spine `admin → event` không ghi vào `deferred-work.md` | false | Luật dự án: lệch có chủ đích ghi ở Design Notes, lần đối chiếu sau retro gom về spine; Design Notes đã ghi | reject |
| 14 | BH | Giới hạn 20/IP chặn nạn nhân thật cùng Wi-Fi/CGNAT ở địa điểm | low | Cần trên 20 tài khoản khác nhau cùng một IP trong một giờ; tạo tài khoản đã bị chặn 20 OTP/IP/giờ. Không gặp trong dùng thường, đổi luật là quyết định chính sách | reject |
| 15 | BH | TOTP (`totp-attempts.ts`, `totp.service.ts`, `reauth.service.ts`) còn khóa advisory/HKDF chép tay; `hmacKeyOf` nên ở `platform/crypto` | low | Quyết định 1 chỉ nêu bốn bộ đếm cửa sổ trượt; `totp-attempts` là thiết kế dòng đếm, khác loại | reject |
| 16 | BH | `retryAfterSeconds` chỉ trả số: bộ ảnh gọi theo từng luật, thêm vài câu SQL | low | Chỉ thêm truy vấn khi đã bị chặn; không ai gặp | reject |
| 17 | BH, EC | `limit < 1` thành OFFSET âm | false | Mọi `limit` là hằng ≥ 1 trong contracts; không đường nào đưa giá trị khác vào, lỗi to là hành vi đúng | reject |
| 18 | BH | `createdAt: PgColumn` rồi ép `as Date` | low | Mọi bảng đếm dùng `createdAt()` kiểu Date; chỉ sai khi ai đó truyền cột khác | reject |
| 19 | BH | Helper chung không có test trực tiếp | false | VG lần theo: test tích hợp của bốn bộ ghim `retryAfterSeconds`, cooldown OTP, giới hạn IP, giới hạn chặn lâu nhất; `clientIp` có test `X-Forwarded-For` | reject |
| 20 | BH, EC | 401/thiếu đồng ý lúc gửi: chuyển trang làm mất nội dung đã gõ | low | `BuyerGate` đã chặn thiếu đồng ý trước khi hiện form; 2FA giữ nội dung (dialog toàn cục, gửi lại). Chỉ còn phiên hết hạn khi form mở lâu; lưu tạm cần thêm storage | reject |
| 21 | BH | `issuePaths` lặp mẫu có ở năm form khác | low | Mẫu có từ trước ở `checkout-form.ts:103` và bốn form dashboard; gom là refactor nhiều file | reject |
| 22 | BH | CHECK lý do viết cứng, không test lệch với `EVENT_REPORT_REASONS` | low | Quy ước repo viết cứng danh sách `IN (…)` (`payment/schema.ts:129`); thêm lý do vốn phải có migration | reject |
| 23 | BH | Đếm ký tự theo UTF-16, không chuẩn hóa NFC | low | Bàn phím tiếng Việt phổ biến sinh NFC; không form nào khác chuẩn hóa | reject |
| 24 | BH | Trang báo cáo chưa có lối quay lại trước khi gửi | low | Có `SiteHeader` và nút quay lại của trình duyệt; sau khi gửi có "Về trang Sự kiện" | reject |
| 25 | BH | Link báo cáo thiếu `rel="nofollow"` | false | Trang đích `noindex`; bot đi theo link không làm trang nào được lập chỉ mục | reject |
| 26 | EC | Mô tả chứa U+0000 → Postgres `22021` → 500 | low | Chỉ đạt được bằng request tự dựng; không input văn bản nào trong repo chặn NUL; không ghi gì | reject |

## Design Notes

- **Trang riêng thay cho `Dialog`:** `BuyerGate` đã lo đăng nhập, đồng ý NĐ 13 và `returnTo` cho trang Người mua. Trang Sự kiện là ISR tĩnh: mở `Dialog` sau khi đăng nhập về sẽ cần thêm cờ query để mở lại, và dễ thành modal chồng modal với dialog 2FA toàn cục (`providers.tsx:76`). Link là `<Link>` thường trong Server Component, không thêm JS cho trang công khai.
- **Đếm giới hạn trên chính `event_reports`:** mỗi request qua được tới INSERT tạo đúng một dòng, nên bảng báo cáo là nhật ký lần thử: không cần bảng phụ và job dọn. Lần bị chặn sớm (body sai, đã có báo cáo mở) không đếm. `reporter_ip_hmac` còn giúp 7.4 thấy nhiều báo cáo cùng một IP.
- **`admin → event`:** lệch sơ đồ spine (chỉ có `admin --> organizer`). Cần để tra Sự kiện theo slug; 7.4 cũng cần. Lần đối chiếu spine sau retro gom lại.
- **`status` chỉ `open` | `closed`:** đủ cho unique một phần. 7.4 chốt "trạng thái xử lý" và thêm cột nếu cần.
- **`description` trong `PII_COLUMNS.admin`:** văn bản tự do có thể chứa thông tin cá nhân. Log sẽ che mọi khóa `description`, kể cả mô tả Sự kiện; chấp nhận.
- **Hình helper (Quyết định 1):** lõi là `retryAfterSeconds(tx, {createdAt, rules: [{match, limit, windowSeconds}]})` → `number | null`, cùng `advisoryLock(tx, key)` và `hmacKeyOf(secret, label)`. Mỗi bộ đếm vẫn tự giữ bảng, thứ tự khóa, cách dọn, mã lỗi và câu chữ của mình; cooldown OTP là luật `limit 1, windowSeconds 60`.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm lint:deps` -- expected: không vi phạm đồ thị mô-đun (sau khi thêm `admin → event`).
- `pnpm test` -- expected: api, web, contracts Vitest xanh (Postgres của `scripts/dev-env.sh`); test cũ của các bộ đếm xanh mà không sửa assertion.
- `pnpm test:e2e` -- expected: Playwright xanh; ca chập chờn theo luật "Test đỏ rồi xanh".

**Manual checks (if no CLI):**
- Stack dev local (`pnpm dev`, BTC demo của seed, Mailpit): mở trang Sự kiện ở cửa sổ ẩn danh, bấm "Báo cáo Sự kiện", đăng nhập OTP, quay lại form, gửi; gửi lại lần hai; xem dòng `event_reports` trong DB (có `reporter_ip_hmac`, không IP thô); đăng nhập Owner BTC đó, xem Tổng quan/Đơn không có dấu vết báo cáo.

## Implementation Notes

- **Helper (Quyết định 1):** `apps/api/src/platform/rate-limit/rate-limit.ts` có `advisoryLock`, `hmacKeyOf`, `hmacHex`, `retryAfterSeconds`. Bốn bộ đếm cũ dùng lõi chung, giữ bảng, thứ tự khóa, cách dọn, mã lỗi, câu chữ; cooldown OTP là luật `limit 1, windowSeconds 60`. Bộ presign ảnh gọi `retryAfterSeconds` cho từng luật để log vẫn có `limits` (kết quả không đổi). `platform/http/client-ip.ts` và `idempotency-key.ts` thay 3 bản `clientIp` và 4 bản kiểm khóa; `orders.service.ts` tự `.toLowerCase()` khi lưu như trước.
- **Lệnh tạo:** `EventReportsService.create` khóa advisory theo tài khoản trước khi tra báo cáo mở, nên request song song của cùng người xếp hàng; unique một phần vẫn là lưới chặn cuối (lỗi `23505` của `event_reports_one_open_per_reporter_event_key` → `already_open`). Giới hạn theo IP không khóa (như bộ đếm tạo Đơn): request song song từ nhiều tài khoản cùng IP có thể vượt vài lần. Marker log `event_report_created` (info) và `event_report_limited` (warn) chỉ có id.
- **DB:** migration `apps/api/drizzle/0041_event_reports.sql`; `tickee_app` chỉ UPDATE được `status`. Story 7.6 nếu ẩn danh `description` sẽ phải mở thêm cột đó.
- **Contracts:** `EventReportRateLimitedDetails` đặt ở `event-reports.ts` (như các `XxxRateLimitedDetails` khác nằm cạnh tính năng), mã lỗi ở `errors.ts`.
- **Web:** form kiểm khi bấm gửi (focus trường lỗi đầu tiên) và kiểm lại trường đang báo lỗi khi sửa; không kiểm khi rời trường vì lỗi hiện lúc nhấn chuột xuống nút gửi đẩy nút đi, lần bấm trượt (e2e bắt được). Trang Sự kiện luôn render khối cột trái để chứa link báo cáo. `e2e/public-event-api.ts` thêm `SLUG_CANCELLED`.
- **Audit ma trận (bước 3):** thêm e2e "trang báo cáo của Sự kiện nháp/slug sai → về `/e/{slug}` (trang 404), không có form" cho cột xử lý lỗi web của dòng "Không có Sự kiện".
- **Kiểm chứng (29/11/2026):** `pnpm typecheck` sạch; `pnpm lint:deps` sạch; Vitest contracts 450, web 549 xanh; api: cả bộ 2.124/2.125 (subagent), chạy lại 13 file liên quan (báo cáo, cách ly, Quản trị Tingee, tạo Đơn, link thanh toán, lưới an toàn, tra tay, presign ảnh, OTP, reauth, Google, Cần xử lý, hoàn tiền) 358/358 xanh; Playwright `event-report.spec.ts` + `public-event.spec.ts` 64/64 trên `android-chromium` và `ios-webkit`, cả bộ 1.584 xanh (subagent, trước khi thêm ca 404). Ca đỏ duy nhất `test/organizer/payout-default-job.test.ts:317` chập chờn có từ trước, đã ghi "Gặp lại" dưới mục E2-8 trong `deferred-work.md`. Chưa kiểm thủ công trên stack dev.
- Quy trình (29/11/2026): intent_gap Triage #1 giải bằng Quyết định 4 (giữ, không đổi code) thay cho revert, Mason chọn.
- **Sau review lượt 1 (patch #2–#10):**
  - Test api: nhánh bắt `23505` chạy thật (client khác giữ một báo cáo mở chưa commit, request chờ ở unique index → `200 already_open`); test quyền DB có cột `id`; `admin-ip.test.ts` gửi báo cáo từ IP ngoài dải khi bật `ADMIN_ALLOWED_CIDRS` → `404 EVENT_NOT_FOUND`, không `403`; `orders.test.ts` gửi lại khóa viết hoa → cùng Đơn (cột `idempotency_key` kiểu `uuid` nên Postgres vốn so không phân biệt hoa thường; `.toLowerCase()` còn cần cho phép so ở nhánh đua).
  - `uniqueViolation` gom về `apps/api/src/platform/db/unique-violation.ts`; `place-order.ts`, `event.service.ts`, `payout-account.service.ts`, `event-reports.service.ts` dùng bản chung, hành vi không đổi.
  - Câu 429 trung tính cho cả hai giới hạn: api "Có quá nhiều báo cáo được gửi gần đây. Vui lòng thử lại sau.", web "… Thử lại sau N phút.".
  - Form khóa radio lý do (`fieldset disabled`) và mô tả (`readOnly`) khi đang gửi; focus trường lỗi chờ hết `busy`. E2e thêm ca 401 → đăng nhập giữ `returnTo`, 404 → trang Sự kiện, 400 có `issues` → lỗi ở trường Mô tả, và ca đang gửi.
  - Comment `AdminModule`: route dưới `/v1/admin` mang `@RequirePlatformAdmin()`, `EventReportsController` là route Người mua ngoài khu đó.
  - Defer: #11 (IPv6 /64 lách giới hạn theo IP, mọi bộ đếm) chờ đích; #12 → 7.6.
- **Kiểm chứng sau patch (29/11/2026):** `pnpm typecheck`, `pnpm lint:deps` sạch; `pnpm test`: api 2.127 (119 file), web 549, contracts 450 xanh; `pnpm test:e2e`: 1.594 xanh, 2 đỏ ở `android-chromium` (`event-image.spec.ts:346`, `public-event-revalidate.spec.ts:17`), chạy lại riêng `--repeat-each=3` hai project 12/12 xanh; cả hai là ca chập chờn có từ trước, đã ghi "Gặp lại" dưới mục E2-8 trong `deferred-work.md`.
- Kiểm thủ công (29/11/2026): "Stack dev local (`pnpm dev`, BTC demo của seed, Mailpit): mở trang Sự kiện ở cửa sổ ẩn danh, bấm "Báo cáo Sự kiện", đăng nhập OTP, quay lại form, gửi; gửi lại lần hai; xem dòng `event_reports` trong DB (có `reporter_ip_hmac`, không IP thô); đăng nhập Owner BTC đó, xem Tổng quan/Đơn không có dấu vết báo cáo." — đạt. Agent kiểm trên stack e2e local (`e2e-stack`: api, worker, Tingee fake, Google fake, DB `tickee_e2e` dựng lại và seed; web `next start` bản build sau patch), Sự kiện có Hạng vé miễn phí tạo và mở bán bằng script HTTP với Owner BTC demo (OTP qua Mailpit), giao diện bằng trình duyệt trong app chưa đăng nhập. Kết quả:
  - Trang Sự kiện: link "Báo cáo Sự kiện" ở cuối trang, dưới "Chính sách hoàn vé". Bấm → `/dang-nhap?returnTo=/e/{slug}/report`; tài khoản mới đăng nhập OTP → màn đồng ý NĐ 13 giữ `returnTo` → "Đồng ý" → về đúng `/e/{slug}/report`, form có 5 lý do và ô Mô tả "Không bắt buộc, tối đa 1.000 ký tự · 0/1.000".
  - Gửi "Lừa đảo, thu tiền mà không tổ chức" + mô tả → "Cảm ơn bạn. Tingee sẽ xem xét báo cáo này." + "Về trang Sự kiện". Mở lại form, gửi "Lý do khác" với mô tả khác → "Bạn đã báo cáo Sự kiện này. Tingee đang xem xét.".
  - DB: đúng một dòng `event_reports` (`scam`, mô tả của lần đầu, `open`); `reporter_ip_hmac` là hex 64 ký tự; bảng không có cột IP nào khác.
  - Owner BTC demo: Tổng quan và tab Đơn của Sự kiện không chứa email người báo cáo, mô tả hay nhãn lý do.

