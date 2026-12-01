---
title: 'Mua vé không đăng nhập, mã QR qua email, dashboard BTC, bỏ Closed Beta và 2FA'
type: 'feature'
created: '2026-12-01'
status: 'done'
route: 'direct'
review_loop_iteration: 0
baseline_commit: '4700018a9e0ad254e6a0138cef0b91d36ae758eb'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-3-1-chon-ve-va-dang-nhap-khi-bam-mua.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-3-8-email-ve-va-link-chia-se-ve.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-3-9-ve-cua-toi-va-chi-tiet-ve.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-ve-cua-toi-the-su-kien-ngay-mua.md'
---

> Spec này viết sau khi làm xong (01/12/2026): Mason giao việc trực tiếp trong phiên làm việc và yêu cầu "cứ làm luôn", không qua bước lập spec và không qua vòng review của bmad-build. Nội dung ghi lại đúng những gì đã ship ở commit `711f8e9` (PR masonnguyen1243/tickee#132).

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Người mua phải đăng nhập mới mua được Vé; BTC phải qua duyệt Closed Beta và bật xác thực hai lớp mới bán được Vé có phí; dashboard BTC chưa có số liệu tổng hợp và sidebar có mục Token mà BTC không cần.

**Approach:** Bỏ đăng nhập khỏi luồng mua: form thanh toán thu thông tin Người mua, mã QR Vé gửi qua email và chỉ hiện một lần trên web. Bỏ Closed Beta và 2FA. Thêm "Tổng quan" và "Đơn hàng" cấp BTC, gỡ mục Token khỏi sidebar.

## Quyết định (Mason, 01/12/2026)

1. Người mua không cần đăng nhập để mua Vé. Form thanh toán thu Họ tên, SĐT, Email, Giới tính, Tuổi. Mã QR gửi về email của Người mua.
2. Bỏ Closed Beta và xác thực hai lớp.
3. BTC có Dashboard thống kê: đẹp, đơn giản, chỉ các chỉ số chính. Sidebar bỏ "Quản lý Token", thay bằng quản lý Đơn mua Vé của khách.
4. Email Vé thiết kế lại; bỏ link chia sẻ `/xem-ve#…`, dòng "Xem Đơn của bạn" và dòng "Đăng nhập bằng email này để xem mọi Vé ở Vé của tôi". Khách chỉ xem mã QR qua email.
5. Mã QR trên web chỉ hiện một lần ngay sau khi thanh toán thành công; sau đó khách vào email để lấy mã QR. Bỏ "Vé của tôi".

## Boundaries & Constraints

**Always:**
- Đơn của khách không đăng nhập vẫn gắn với một tài khoản theo email (tạo mới nếu chưa có). Trang Đơn mở được bằng phiên đăng nhập của chủ Đơn hoặc bằng `access_token` của Đơn.
- `access_token` so sánh bằng `timingSafeEqual`; Đơn không khớp trả `404 ORDER_NOT_FOUND`, không phân biệt sai mã Đơn với sai token.
- Mã QR chỉ trả về đúng một lần cho mỗi Đơn `paid`, kể cả khi hai request đến cùng lúc (CAS trên `orders.tickets_shown_at`).
- Dashboard tính Đơn theo `paid_at`, chỉ Đơn đang `paid`, tiền là `paid_amount`, ngày theo giờ Việt Nam.
- Quyền xem "Tổng quan" và "Đơn hàng" cấp BTC: Owner, Admin (`orders.view`); response `no-store`.

**Never:**
- Không đưa link nào vào email Vé.
- Không gỡ trang `/xem-ve` và API link chia sẻ: link trong email đã gửi trước đây phải còn mở được.
- Không gỡ API Token và job cảnh báo Token: chỉ gỡ giao diện.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Khách chưa đăng nhập đặt Vé | Form đủ Họ tên, SĐT, Email, Giới tính, Tuổi | Tạo Đơn, trả `accessToken`; chuyển tới `/orders/:code?k=<token>` | Thiếu hoặc sai trường → `400 VALIDATION_FAILED` |
| Email đã có tài khoản | Email trùng một user | Đơn gắn vào user đó, không tạo user mới | N/A |
| Mở Trang Đơn không token, không phiên | `/orders/:code` | `404 ORDER_NOT_FOUND` | Web quên token đã nhớ của mã Đơn đó |
| Đọc Đơn `paid` lần đầu | `tickets_shown_at` null | Trả `tickets` kèm QR, `ticketsShown: false`; ghi `tickets_shown_at` | N/A |
| Đọc Đơn `paid` lần sau | `tickets_shown_at` có giá trị | `tickets: []`, `ticketsShown: true`; web ghi "Mã QR vé đã gửi tới email của bạn" | N/A |
| Tải lại trang khi đang xem QR | Trang còn mở | Vé đã nhận giữ trong state cho tới khi rời trang | N/A |
| Dashboard không có Đơn | BTC mới | `daily` đủ `days` phần tử số 0; thay đổi so kỳ trước là `null` | N/A |
| `days` ngoài 7, 30, 90 | `?days=10` | N/A | `400 VALIDATION_FAILED` |
| `/tickets`, `/v1/me/tickets` | Bất kỳ | `404` | N/A |

</frozen-after-approval>

## Code Map

**Mua vé không đăng nhập**
- `packages/contracts/src/order.ts` -- `BuyerEmail`, `BuyerGender`, `BuyerAge`, `ORDER_ACCESS_PARAM = 'k'`, `accessToken`, `ticketsShown`, đường dẫn Đơn kèm token.
- `apps/api/src/modules/ordering/orders.controller.ts` -- `@OptionalAuth()` ở tạo Đơn; route công khai `/v1/orders/:code[/live|/payment-link]?k=`.
- `apps/api/src/modules/ordering/orders.service.ts` -- `guestBuyer`, `accessOrder`, `byAccessToken`.
- `apps/api/src/modules/ordering/place-order.ts` -- `newOrderAccessToken` (22 ký tự base64url), lưu email, giới tính, tuổi.
- `apps/api/src/modules/ordering/payment-link.ts` -- `returnUrl` kèm token của Đơn.
- `apps/api/src/modules/identity/user-directory.ts` -- `findOrCreateUserByEmail` (`emailVerified: true`).
- `apps/api/module-graph.cjs` -- `ordering` được import `identity`.
- `apps/web/app/(buyer)/e/[slug]/checkout/{checkout-gate,checkout-order-form}.tsx`, `apps/web/lib/order/checkout-form.ts`, `apps/web/app/(public)/e/[slug]/ticket-tiers.tsx` -- bỏ cổng đăng nhập, thêm trường form.
- `apps/web/app/(buyer)/orders/[code]/{page,order-entry}.tsx`, `apps/web/lib/order/{access,api}.ts` -- nhớ token trong bộ nhớ và `localStorage` (`tickee:order-access`), quên khi `ORDER_NOT_FOUND`.

**Mã QR một lần, email Vé, gỡ "Vé của tôi"**
- `apps/api/src/modules/ordering/schema.ts`, `order-view.ts` -- `ticketsShownAt`, `claimTicketsShown`.
- `apps/web/app/(buyer)/orders/[code]/order-view.tsx`, `order-success.tsx` -- ba trạng thái `data-tickets="shown|email|pending"`; bỏ nút chia sẻ và "Xem Vé của tôi".
- `apps/api/src/platform/email/{email-transport,smtp-transport}.ts` -- `inlineImages` (ảnh cid).
- `apps/api/src/modules/ordering/{buyer-email,buyer-email-jobs}.ts` -- `buildTicketsEmail` mới, `ticketQrPng`.
- Đã xóa: `ordering/my-tickets.{controller,service}.ts`, `ticketing/my-tickets.ts`, `contracts/src/my-tickets.ts`, `apps/web/app/(buyer)/tickets/**`, `lib/tickets/{api,group,live}.ts`, `components/tickee/{order-card,ticket-event-card,ticket-share-actions}.tsx`, mục "Vé của tôi" trong menu tài khoản.

**Dashboard và Đơn hàng cấp BTC**
- `packages/contracts/src/organization-reporting.ts` -- `OrganizationDashboard`, `OrganizationOrderPage`, `dashboardChangePercent`, đường API.
- `apps/api/src/modules/ordering/organization-sales-read.ts`, `event-orders-read.ts` (`organizationOrdersPageOf`), `ticketing` (`organizationCheckinCountsOf`).
- `apps/api/src/modules/reporting/organization-sales.{service,controller}.ts` -- `GET /v1/orgs/:orgId/dashboard`, `GET /v1/orgs/:orgId/orders`.
- `apps/web/app/(dashboard)/btc/[orgId]/tong-quan/**`, `don-hang/**`, `lib/reporting/dashboard.ts`, `lib/organizer/nav.ts` (`OrganizationSection.DASHBOARD`, `ORDERS`; bỏ `TOKEN`).
- Đã xóa: `apps/web/app/(dashboard)/btc/[orgId]/token/**`, `lib/organizer/token.ts`.

**Bỏ Closed Beta và 2FA**
- Đã xóa: `organizer/closed-beta.ts`, `admin/closed-beta.controller.ts`, `identity/totp*.ts`, web `bao-mat/totp`, `tai-khoan/bao-mat`, `step-up-dialog.tsx`, `lib/auth/totp.ts`.
- `apps/api/src/modules/event/sale-rules.ts` -- `paidSalesAllowed` chỉ còn `{ payoutLinked }`.
- `apps/api/src/modules/identity/{auth,reauth.service,reauth.controller}.ts` -- bỏ plugin `twoFactor`, bỏ `stepUpAt`; xác nhận lại chỉ còn mã email.
- `apps/web/app/(admin)/admin/admin-console.tsx` -- thay `closed-beta-review.tsx`, tab mặc định là dịch vụ thanh toán.

**Migration:** `apps/api/drizzle/0043_drop_closed_beta.sql`, `0044_drop_totp.sql`, `0045_guest_checkout.sql`, `0046_tickets_shown_once.sql`.

## Tasks & Acceptance

**Execution:**
- [x] Contracts: trường Người mua, token Đơn, `ticketsShown`, `organization-reporting.ts`; xóa `my-tickets.ts`.
- [x] API: tạo Đơn không đăng nhập, route Đơn theo token, tạo hoặc tìm user theo email.
- [x] API: `tickets_shown_at` và CAS trả QR một lần.
- [x] API: email Vé mới với QR nhúng, không link.
- [x] API: dashboard và danh sách Đơn cấp BTC.
- [x] API: gỡ Closed Beta, TOTP, "Vé của tôi".
- [x] Web: form thanh toán, Trang Đơn theo token, ba trạng thái Thành công.
- [x] Web: "Tổng quan", "Đơn hàng", sidebar mới; gỡ Token, bảo mật, "Vé của tôi".
- [x] Test API, contracts, unit web, e2e giả lập cập nhật theo hành vi mới.

**Acceptance Criteria:**
- Given khách chưa đăng nhập, when điền đủ form và đặt Vé miễn phí, then Trang Đơn hiện mã QR và email Vé có QR nhúng, không link.
- Given Đơn `paid` đã hiện QR một lần, when tải lại Trang Đơn, then không còn QR, chỉ còn thông báo đã gửi tới email.
- Given BTC chưa từng qua duyệt, when đã liên kết tài khoản nhận tiền, then mở bán được Hạng vé có phí.
- Given Owner hoặc Admin, when mở "Tổng quan", then thấy doanh thu, số Đơn, số Vé, so kỳ trước, biểu đồ theo ngày, Sự kiện bán chạy, check-in, Đơn gần đây theo khoảng 7, 30, 90 ngày.
- Given Owner hoặc Admin, when mở "Đơn hàng", then thấy Đơn của mọi Sự kiện, lọc theo trạng thái, Sự kiện, tìm theo mã Đơn, email, SĐT.

## Design Notes

- Tài khoản tạo từ Đơn của khách có `emailVerified: true`. Lý do: user chưa xác minh làm đăng nhập OTP trả 500 và Google từ chối liên kết. Hệ quả: người nhập email của người khác vào form tạo ra một tài khoản đã xác minh cho email đó; tài khoản không có mật khẩu, chỉ vào được bằng OTP gửi tới chính email đó hoặc Google của email đó.
- Mất email là mất mã QR: web không còn chỗ xem lại và chưa có chức năng gửi lại email Vé (xem `deferred-work.md`).
- Truy vấn theo ngày của dashboard nhúng múi giờ bằng `sql.raw`: tham số hóa làm biểu thức ở `SELECT` và `GROUP BY` lệch nhau, Postgres trả lỗi.

## Verification

**Commands (đã chạy 01/12/2026):**
- `pnpm build` rồi `sh ../../scripts/dev-env.sh pnpm exec vitest run` trong `apps/api` -- 2148/2148 qua (120 file).
- `lint:deps` của API -- không vi phạm.
- `pnpm --filter @tickee/contracts test` -- 441/441 qua.
- Web trong bản sao tạm: typecheck, build, unit 602/602 qua.
- E2e giả lập (Chromium, WebKit) trong bản sao tạm -- 1598 qua, 2 lỗi trên WebKit trong lượt chạy chung (`purchase.spec.ts`, `ticket-types.spec.ts`); cả hai qua 3/3 lần khi chạy riêng. Chưa chạy lại cả bộ.

**Manual checks (đã làm trên dev, 01/12/2026):**
- "Tổng quan" và "Đơn hàng" hiện đúng số liệu của BTC thử.
- Đặt Vé miễn phí không đăng nhập: Trang Đơn hiện QR; Mailpit nhận email có QR nhúng; tải lại trang chỉ còn "Mã QR vé đã gửi tới email của bạn".
- `/tickets` và `/v1/me/tickets` trả 404.
- Một Đơn có phí qua Tingee UAT (`TKWKEVPB04`) xác nhận thành công, trước thay đổi mã QR một lần.

**Chưa kiểm:**
- E2e fullstack.
- Đơn có phí qua Tingee UAT sau thay đổi mã QR một lần.
- Vòng review của bmad-build (blind-hunter, edge-case-hunter) chưa chạy cho thay đổi này.
