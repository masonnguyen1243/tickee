---
name: 'Tickee MVP v1'
type: architecture-spine
purpose: build-substrate
altitude: initiative
paradigm: 'Modular monolith (NestJS) — một codebase, ba vai chạy: api, worker, migrate'
scope: 'Toàn bộ Tickee MVP v1: trang mua Vé, dashboard BTC, check-in CTV, Quản trị Tingee, tích hợp Tingee Payment Gateway'
status: final
created: '2026-10-28'
updated: '2026-12-26'
binds: [FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12, FR-13, FR-14, FR-15, FR-16, FR-18, FR-19, FR-20, FR-21, FR-22, FR-23, FR-24, FR-26, FR-27, FR-28, FR-29, FR-30, FR-31, FR-32, FR-33, FR-34, FR-35, FR-38, NFR-1, NFR-2, NFR-3, NFR-4, NFR-5, NFR-6, NFR-7, NFR-8, NFR-9, NFR-10, NFR-11, NFR-12]
sources:
  - _bmad-output/planning-artifacts/prds/prd-tickee-2026-10-27/prd.md
  - _bmad-output/planning-artifacts/prds/prd-tickee-2026-10-27/addendum.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/EXPERIENCE.md
  - _bmad-output/implementation-artifacts/spec-master-merchant-bank-link.md
  - _bmad-output/implementation-artifacts/tham-chieu-api-tingee-master-merchant.md
  - _bmad-output/planning-artifacts/brd-data-model-notes.md
  - https://developers.tingee.vn/docs (Payment Gateway, Webhook, Tài khoản & Định danh (get-va-paging), Lưu ý quan trọng — đọc 28/10/2026)
companions:
  - .memlog.md
  - reviews/
---

# Architecture Spine — Tickee MVP v1

## Design Paradigm

**Modular monolith.** Monorepo có hai app: `apps/web` (Next.js, chỉ giao diện) và `apps/api` (NestJS). `apps/api` build thành một image, chạy một trong ba vai theo biến môi trường: **api** (HTTP: REST `/v1`, IPN, SSE), **worker** (job và lịch pg-boss), **migrate** (chạy migration Drizzle và khởi tạo pg-boss rồi thoát). Trong `apps/api`, mỗi mô-đun miền sở hữu bảng và trạng thái của mình (AD-10). Luồng ghi chạm nhiều mô-đun trong một transaction nằm ở tầng **flows** (AD-25).

*(26/12/2026: cập nhật theo PRD cùng ngày và mã nguồn hiện tại: người mua không có phiên đăng nhập (AD-39), Tickee là Master Merchant (AD-6, AD-7, AD-9, AD-38), bỏ Closed Beta, Social Ticket Card, dòng giới thiệu, SSO và 2FA. Luồng key Tingee theo từng BTC còn trong code, xem "Nợ chuyển đổi" ở AD-9.)*

| Mô-đun (`apps/api/src/modules/…`) | Sở hữu |
| --- | --- |
| `identity` | Tài khoản Tickee, Tài khoản Thành viên và dòng người mua `buyer_record` tra hoặc tạo theo email (AD-39) (`users.kind`, `username`, tiền tố `member_username_prefixes`, vô hiệu hóa/xóa), session, giới hạn đăng nhập, mã đặt lại mật khẩu, xác nhận lại bằng mật khẩu, đồng ý NĐ 13, xóa tài khoản *(09/12/2026)* |
| `organizer` | BTC, Owner của BTC (`members`, chỉ còn vai `owner`), lời mời chuyển quyền Owner (`ownership_transfers`), merchant con của BTC (`tingee_merchant_id`, `tingee_merchant_state`, AD-38), `payout_accounts` (các tài khoản nhận tiền đã liên kết: VA, ngân hàng, 4 số cuối, tên chủ tài khoản, `is_default`, `blocked_at`, `retired_at`; mỗi VA hiện hành một lần, đúng một mặc định khi còn tài khoản), trạng thái dịch vụ thanh toán ba cấp (AD-32), khóa BTC, kênh liên hệ BTC |
| `event` | Sự kiện, Hạng vé (giá, thời gian bán), giới hạn Vé/Đơn, form mua vé, trạng thái Sự kiện, `effective_end_at`, khóa Sự kiện, tài khoản nhận tiền Sự kiện chọn (`events.payout_account_id`) |
| `ordering` | Đơn, dòng Đơn, câu trả lời form (kèm nhãn), bản chụp người mua, mã Đơn, mã truy cập Đơn (AD-39), link Gateway, tồn kho `ticket_type_inventory`, sự kiện phễu mua |
| `payment` | Nhận mọi webhook của Tingee (IPN, Bank Link), `payment_events`, Đối soát bù, hàng Cần xử lý (`review_items`) |
| `ticketing` | Vé, bản chụp trên Vé, Mã QR vé, link chia sẻ Vé đã phát (AD-29), trạng thái Vé và check-in |
| `event-access` *(06/12/2026; 09/12/2026 bỏ lời mời)* | Thành viên Sự kiện (`event_members`: gán Tài khoản Thành viên vào Sự kiện), cổng `EventAccessResolver` (AD-26), read model "thành viên của Sự kiện có quyền X". Module `@Global()` (như `ticketing`, `tingee`) để `PermissionGuard` lấy được cổng |
| `checkin` | API đọc của Màn quét và tab Check-in (số check-in theo Hạng vé, GET và SSE), bộ giới hạn tốc độ tra tay. Điều phối quét, tra tay và check-in tay nằm ở `flows` (AD-25) vì chạm nhiều mô-đun. Không còn sở hữu lời mời hay danh sách CTV (chuyển sang `event-access`, 06/12/2026) |
| `reporting` | Dashboard, CSV, danh sách hoàn tiền, thông báo trạng thái (`notices`) — chỉ đọc |
| `integration` | Kết nối Google Sheets (`sheet_connections`, `sheet_oauth_states`), dòng bẩn (`sheet_dirty_rows`), adapter Google (`google-client.ts`, gọi bằng `fetch`), email mất quyền, danh mục thông báo. Queue `integration.sheet_row_changed` khai báo ở `ticketing` (producer thấp nhất, AD-12) |
| `admin` | Báo cáo vi phạm, `moderation_log`; endpoint của Quản trị Tingee. Ghi dữ liệu của mô-đun khác bằng service công khai của mô-đun đó (vd. mở lại dịch vụ thanh toán, xác nhận merchant con qua `organizer`); chỉ luồng ghi từ hai mô-đun trở lên mới qua `flows` (AD-25: `lockEvent`/`lockOrganization`, `cancelLockedEvent`) |
| `tingee` | Adapter Tingee — không sở hữu bảng |
| `platform` (shared kernel) | DB và transaction (`db`: đồng hồ DB, khóa migrate `tickee:migrate`), cổng `AccessResolver`, `EventAccessResolver` và guard quyền, `orgScope`, `eventScope` (`access`), `audit_events` (`audit`), hàng đợi job và dead-letter (`jobs`), realtime (SSE/NOTIFY), cổng gửi email `EmailTransport` (SMTP; Mailpit ở local) và `escapeHtml` (`email`), config (schema Zod và luật production), log, `SecretBox` (`crypto`), lỗi HTTP và health (`http`), cảnh báo vận hành (`alerts`: bảng `ops_alert_marks`, `OpsAlerts.raise`, queue `platform.ops-alert`, `platform.ops-alert-scan`), OpenTelemetry (`telemetry`: span qua `RedactingSpanExporter`), cổng object storage `ObjectStorage` (`storage`: S3) |

**Email theo mô-đun** *(E3-5, 13/11/2026)*. Mô-đun sở hữu nghiệp vụ kích hoạt email thì sở hữu mẫu email, queue và handler. Queue khai báo tên trong `packages/contracts` (AD-12). Handler gửi qua `EmailTransport` của `platform` và chỉ đọc dữ liệu của mô-đun khác qua read model (AD-33). Email mới theo cùng luật.

| Mô-đun | Email | Cách gửi |
| --- | --- | --- |
| `identity` | Mã đặt lại mật khẩu (chỉ Tài khoản Tickee có email) | Gửi đồng bộ trong request, không qua queue |
| `organizer` | Lời mời nhận quyền Owner; báo chuyển Owner; báo đổi tài khoản nhận tiền mặc định (kể cả lần liên kết đầu tiên) hoặc tài khoản nhận tiền của một Sự kiện; tóm tắt thao tác Tài khoản Thành viên. Chỉ gửi Owner (và người được mời nhận quyền) | Queue `organizer.send-ownership-transfer-invitation`, `organizer.notify-ownership-transfer-started`, `organizer.notify-ownership-transferred`, `organizer.notify-default-payout-changed`, `organizer.notify-event-payout-changed`, `organizer.notify-member-account-changed` |
| `ordering` | Email Vé (mỗi Vé một ảnh Mã QR vé nhúng trong thư, không có link nào); tiền về muộn khi Hạng vé đã hết (`orphan_sold_out`); từ chối Đơn; báo đổi giờ/địa điểm; báo hủy Sự kiện | Queue `ordering.send-buyer-email` (phân biệt bằng `kind`), `ordering.send-event-change-email` (job gốc theo phiên bản Sự kiện, job con theo Người mua), `ordering.event-cancelled` |
| `integration` | Báo mất quyền ghi Google Sheet của một Sự kiện, mỗi mốc `auth_revoked_at` một lần, chỉ tới Owner (Tài khoản Thành viên không có email, 09/12/2026) | Queue `integration.sheets-auth-revoked-email` (job gốc theo kết nối và mốc, job con theo người nhận) |

Hướng phụ thuộc giữa các mô-đun. Mũi tên = được phép gọi service công khai hoặc đọc read model. Không vẽ: mọi mô-đun được gọi `platform`; `flows` được gọi mọi mô-đun; controller gọi một mô-đun hoặc một flow; `apps/web` chỉ gọi HTTP `/v1`.

```mermaid
flowchart TD
  tingeeExt["Tingee"] -->|"IPN, webhook Bank Link"| payment
  admin --> organizer
  admin --> event
  admin --> identity
  eventAccess["event-access"] --> event
  eventAccess --> identity
  checkin --> eventAccess
  checkin --> ticketing
  checkin --> event
  reporting --> ordering
  reporting --> ticketing
  reporting --> payment
  reporting --> event
  reporting --> organizer
  reporting --> integration
  reporting --> eventAccess
  integration --> ordering
  integration --> ticketing
  integration --> event
  integration --> organizer
  integration --> identity
  integration --> eventAccess
  payment --> ordering
  payment --> organizer
  payment --> tingee
  ordering --> ticketing
  ordering --> event
  ordering --> organizer
  ordering --> identity
  ordering --> tingee
  ticketing --> event
  event --> organizer
  organizer --> identity
  organizer --> tingee
```

## Invariants & Rules

### AD-1 — Vé chỉ được phát trong lần chuyển trạng thái Đơn thắng

- **Binds:** FR-11, FR-14, FR-19, FR-20, FR-21, FR-22, FR-33; `ordering`, `ticketing`, `payment`
- **Prevents:** Phát Vé trùng khi IPN, IPN lặp, Đối soát bù và duyệt tay cùng đến; phát Vé khi chưa nhận tiền; phát Vé cho Sự kiện đã hủy.
- **Rule:** Vé chỉ được tạo bên trong `ordering.markPaid(tx, orderId, source, paidAmount)`. Hàm này đọc Sự kiện `FOR SHARE`, rồi làm compare-and-set trên Đơn theo AD-3 cùng phép tồn kho tương ứng ở bảng AD-2. Nguồn `ipn` (và `reconciliation` của Story 4.1) khóa thêm Đơn (`FOR NO KEY UPDATE`) rồi chạy bước 3–7 của thứ tự kiểm ở AD-7 trên trạng thái đã khóa (Story 3.6). Nguồn `manual` (Story 4.4: `review` → `paid` khi duyệt tay; `review` hoặc `expired` → `paid` khi ghép giao dịch chưa khớp; bán có điều kiện) cần đường riêng, không đi bước 3–7 (bước 4 trả `duplicate_payment` cho Đơn `review`). Kết quả trả về là một trong: `paid`, `orphan` (tiền về muộn mà không phát được Vé, kèm lý do: đã kết thúc `event_ended`, bị khóa `event_locked`, hết chỗ `sold_out`), `mismatch` (lệch số tiền), `event_cancelled`, `duplicate_payment` (Đơn đã `paid`/`cancelled`/`refunded`/`review`), `lost_race` (chỉ nguồn `free`: Đơn không còn `pending`). Chỉ `paid` mới phát N Vé (AD-35), enqueue email/Sheets và ghi audit, tất cả trong cùng transaction. Với `mismatch`, `orphan`, `event_cancelled`, chính `markPaid` chuyển Đơn `pending`/`expired` sang `review` (Đơn ở trạng thái khác giữ nguyên); mọi kết quả khác `paid` để bên gọi (`payment`) tạo `review_item` trong cùng `tx`. `source` chỉ có bốn giá trị: `ipn`, `reconciliation`, `manual` (Owner hoặc người có `review_queue.handle` duyệt tay), `free`. Không bao giờ phát Vé từ `returnUrl`, callback SDK Tingee hay bất kỳ request nào của trình duyệt người mua.

### AD-2 — Tồn kho nằm trong PostgreSQL, mỗi chuyển trạng thái có một phép tồn kho

- **Binds:** FR-8, FR-11, FR-12, FR-13, FR-14, FR-21, NFR-3; `ordering`
- **Prevents:** Bán quá số suất; trừ `held` hai lần; hai nguồn đếm lệch nhau.
- **Rule:** Tồn kho ở `ticket_type_inventory(capacity, sold, held)` với `CHECK (held >= 0 AND sold >= 0 AND sold + held <= capacity)`, chỉ `ordering` ghi. Phép "giữ có điều kiện" là `UPDATE … SET held = held + :n WHERE ticket_type_id = :id AND sold + held + :n <= capacity`; phép "bán có điều kiện" tương tự với `sold`. Đơn nhiều Hạng vé cập nhật theo `ticket_type_id` tăng dần; một dòng trả 0 → rollback cả Đơn, lỗi nêu rõ Hạng vé hết. Không dùng Redis hay cache làm bộ đếm. Đổi số suất là `UPDATE … SET capacity = :c WHERE ticket_type_id = :id AND sold + held <= :c`. Kiểm trần 200 suất miễn phí (tổng số suất các Hạng vé 0đ của Sự kiện, mọi trạng thái, kể cả Sự kiện có Hạng vé có phí): khóa mọi dòng tồn kho của Sự kiện `FOR UPDATE` theo thứ tự id rồi mới cộng tổng. Job đối chiếu định kỳ so `held` với số Vé của Đơn `pending` và `sold` với số Vé đã phát; lệch → cảnh báo, không tự sửa.

| Chuyển trạng thái Đơn | Phép tồn kho (cùng transaction) | Khi phép tồn kho thất bại |
| --- | --- | --- |
| tạo Đơn có phí → `pending` | giữ có điều kiện `+n` | không tạo Đơn, báo Hạng vé hết |
| tạo Đơn tổng 0đ → `pending` → `paid` (`free`) | bán có điều kiện `+n` | không tạo Đơn, báo Hạng vé hết |
| `pending` → `paid` | `held -= n`, `sold += n` | — |
| `pending` → `expired` | `held -= n` | — |
| `pending` → `review` (lệch số tiền, Sự kiện đã hủy, tiền về sau khi đã kết thúc) | `held -= n` | — |
| `expired` → `review` (lệch số tiền, Sự kiện đã hủy, đã kết thúc, bị khóa, hết chỗ) | — (không đổi: chỗ đã nhả lúc hết hạn) | — |
| `pending` → `cancelled` (hủy Sự kiện) | `held -= n` | — |
| `expired` → `cancelled`, `review` → `cancelled` | không đổi (chỗ đã nhả) | — |
| `expired` → `paid`, `review` → `paid` | bán có điều kiện `+n` (nhiều Hạng vé: trong một savepoint, thiếu một hạng → rollback savepoint, không bán dòng nào) | `expired` → `review` (Thanh toán mồ côi, lý do `sold_out`); `review` giữ nguyên, báo "hết chỗ" |
| `paid` → `cancelled`, `cancelled` → `refunded` | không đổi (chỗ không trả lại) | — |

### AD-3 — Đơn là máy trạng thái compare-and-set

- **Binds:** FR-14, FR-19, FR-20, FR-21, FR-33; `ordering`
- **Prevents:** Job hết hạn, IPN và thao tác tay ghi đè trạng thái của nhau.
- **Rule:** Chỉ `ordering` ghi `orders.status`, qua một hàm chuyển trạng thái chạy `UPDATE orders SET status=:to … WHERE id=:id AND status=:from`. Chỉ các chuyển trong sơ đồ hợp lệ. 0 dòng = thua cuộc đua → đọc lại trạng thái hiện tại và xử lý theo nó. Thao tác do thành viên BTC khởi xướng (duyệt tay, từ chối, ghép, đánh dấu hoàn tay) thêm `AND organization_id = :ctxOrg` vào câu compare-and-set, và `review_item` phải cùng `organization_id` với Đơn. TX2 gắn link chạy `WHERE status='pending' AND payment_link IS NULL`, nên đua với hết hạn (a) của AD-4 thì chỉ một bên thắng. `cancelled` mang `cancel_reason` (`rejected` | `event_cancelled`); `review` mang loại do `payment` ghi (AD-7). Tiền về cho Đơn `cancelled` (kể cả do hủy Sự kiện), `paid`, `refunded` hay `review` không đổi trạng thái Đơn, chỉ tạo `review_item` (Story 3.6).

```mermaid
stateDiagram-v2
  state "Chờ thanh toán" as pending
  state "Đã thanh toán" as paid
  state "Hết hạn" as expired
  state "Cần xử lý" as review
  state "Đã hủy" as cancelled
  state "Đã hoàn tay" as refunded
  [*] --> pending: tạo Đơn (TX1)
  pending --> paid: IPN, Đối soát bù hoặc Đơn 0đ, số tiền khớp
  pending --> review: lệch số tiền hoặc Sự kiện đã kết thúc
  pending --> expired: Tingee xác nhận chưa trả, chưa có link sau 60s, hoặc quá trần cứng
  pending --> cancelled: Sự kiện bị hủy
  expired --> paid: tiền về muộn, còn chỗ
  expired --> review: tiền về muộn mà hết chỗ, đã kết thúc hoặc bị khóa; lệch tiền
  expired --> cancelled: tiền về sau khi Sự kiện bị hủy
  review --> paid: duyệt tay (review_queue.handle), còn chỗ
  review --> cancelled: từ chối (review_queue.handle); Sự kiện bị hủy
  paid --> cancelled: Sự kiện bị hủy
  cancelled --> refunded: BTC đánh dấu đã hoàn tay
```

### AD-4 — Nhả chỗ: xác nhận từ Tingee hoặc trần cứng

- **Binds:** FR-14, FR-16, FR-20; `ordering`, `payment`
- **Prevents:** Nhả chỗ trước khi Tingee chốt (Thanh toán mồ côi do lệch đồng hồ); giữ chỗ mãi khi Tingee không trả lời.
- **Rule:** `orders.expires_at` = `now() + 60s` khi tạo; gắn link thành công → bằng hạn link do Tingee trả về (15 phút). `pending` → `expired` khi gặp điều kiện đầu tiên trong số: (a) chưa có link và đã quá `expires_at`; (b) IPN `canceled`/`expired` hoặc tra trạng thái theo `orderId` xác nhận chưa trả; (c) quá `expires_at + 5 phút` mà vẫn chưa có xác nhận (link Gateway hết hạn thì không nhận tiền nữa). Phân công: (a) và (c) là job hoãn của `ordering` (`startAfter` = `expires_at`, `expires_at + 5 phút`), không gọi Tingee; (b) đi qua `payment` (IPN hoặc job tra trạng thái của AD-8 tại `expires_at`), `payment` gọi `ordering.markExpired(tx, …)`. Quét định kỳ cấp phút chỉ là lưới an toàn. Màn người mua: khi đồng hồ về 0 mà Đơn vẫn `pending` thì hiện "Đang xác nhận thanh toán"; chỉ hiện "Hết hạn" khi API trả `expired`.

### AD-5 — Không gọi dịch vụ ngoài bên trong transaction DB

- **Binds:** FR-5, FR-12, FR-16, FR-34, NFR-1, NFR-3; mọi mô-đun
- **Prevents:** Giữ khóa tồn kho trong lúc chờ Tingee; cạn connection pool khi đông; người mua trả tiền cho Đơn sắp bị hủy.
- **Rule:** Không có HTTP, email hay Google API nào chạy trong `db.transaction`. Tạo Đơn có phí = TX1 (giữ chỗ + Đơn `pending` chưa link) → commit → `tingee.createPaymentLink()` (timeout 5 giây) → TX2 lưu link bằng compare-and-set. Checkout URL chỉ trả cho trình duyệt sau khi TX2 commit. Tingee trả lỗi rõ ràng → người mua được thử lại cùng Đơn (`POST /v1/orders/:code/payment-link?k=…`, AD-39) trong cửa sổ 60 giây; timeout hoặc kết quả mơ hồ → không thử lại với cùng `orderId`, chuyển `expired`, người mua tạo Đơn mới. Các lời gọi Tingee đồng bộ được phép: tạo link, tạo và tra merchant con, tạo phiên Bank Link, đọc danh sách tài khoản của merchant con, dò trạng thái dịch vụ — luôn ngoài transaction, có timeout, trả mã lỗi miền.

### AD-6 — Thanh toán qua Tingee Payment Gateway, mở bằng redirect

- **Binds:** FR-5, FR-15, FR-16, FR-18; `ordering`, `organizer`, `tingee`, `apps/web`
- **Prevents:** Tự khớp QR tĩnh theo nội dung chuyển khoản; hai luồng thanh toán song song; popup bị Safari iOS chặn; nơi Người mua thấy và nơi tiền về lệch nhau.
- **Rule:** Mỗi lần thử của một Đơn có phí tạo link `POST /v1/payment-gateway/create-link` ký bằng key Master, kèm `merchantId` của BTC *(02/12/2026, thay credential theo BTC)*, `vaAccountNumber` = VA của tài khoản nhận tiền áp dụng cho Đơn, `orderId` = mã Đơn (AD-20), `amount` = `orders.total_amount`, `expireInMinute` = 15, `returnUrl` = Trang Đơn kèm mã truy cập (AD-39). Web mở link bằng **redirect toàn trang**, không dùng popup `tingee.js`. Trang Đơn luôn lấy trạng thái qua REST và realtime (AD-17), không tin tham số trạng thái trên URL. Không gọi API QR động/tĩnh, không tự sinh deep link. Giá Hạng vé có phí ≥ 2.000đ, kiểm khi lưu Hạng vé. Không liên kết được tài khoản VietinBank (`970415`, `BANK_NOT_SUPPORTED`) cho tới khi Tingee trả lời câu hỏi về VietinBank ở mục Open Questions.
- **Tài khoản áp dụng cho Đơn** *(02/12/2026)*: `organizer.payoutTargetOf` là quy tắc duy nhất khi Đơn **chưa có link**, dùng cho cả link và tên người nhận hiện cho Người mua. Đơn đã có link thì tên người nhận luôn lấy từ tài khoản ở `orders.payout_account_id` (AD-35), kể cả khi tài khoản đó đã hủy liên kết. Lấy `events.payout_account_id` nếu tài khoản đó thuộc đúng BTC và còn liên kết (`retired_at IS NULL`), không thì tài khoản mặc định. Tài khoản đang bị chặn (`blocked_at`) vẫn là tài khoản áp dụng: Đơn hết hạn `sales_paused`, không tự chuyển sang tài khoản khác (AD-32). BTC chưa `ready` hoặc không còn tài khoản nào thì không có link.

### AD-7 — IPN: xác thực trên raw body, idempotent, xử lý mọi trường hợp biên

- **Binds:** FR-5, FR-19, FR-21, NFR-2, NFR-5, NFR-6, NFR-8, NFR-10; `payment`
- **Prevents:** IPN giả; IPN retry xử lý hai lần; tiền về cho một Đơn không còn chờ mà không ai biết; IPN của BTC này đổi Đơn của BTC khác.
- **Rule:** *(02/12/2026: một địa chỉ chung ký bằng key Master, thay `/ipn/:ipnKey` và secret của từng BTC.)* Endpoint IPN là `POST /v1/payments/tingee/ipn`, public đối với guard xác thực người dùng. Thứ tự: đọc raw body (tối đa 64 KB) → request `url-validation` thì chỉ trả lời bằng secret Master khi `clientId` đúng của Master, `timestamp` lệch không quá 10 phút và `plainToken` khớp mẫu giới hạn, không thì từ chối và không ký, rồi dừng → kiểm `x-signature` = `HMAC_SHA512(x-request-timestamp + ':' + rawBody, secret Master)` bằng `timingSafeEqual`, `x-request-timestamp` lệch quá 10 phút hoặc sai chữ ký → `401`, ghi lại → webhook `balance-change` thì trả thành công rồi dừng → webhook `bank-link` thì chuyển cho bộ xử lý Bank Link (dưới) rồi dừng → parse và đọc `merchantId`, thiếu hoặc sai dạng → `400` để Tingee gửi lại. BTC của IPN **chỉ** được xác định bằng `organizer.organizationOfMerchant(merchantId)` (BTC `ready` có đúng `tingee_merchant_id`, AD-38); không có BTC → cảnh báo vận hành `payment_unmatched`, trả `00`, không lưu, không đụng Đơn nào, không vào hàng Cần xử lý của BTC nào. `orderId` không bao giờ được dùng để suy ra BTC. IPN hợp lệ lưu vào `payment_events` (chỉ các field trong whitelist, bỏ dữ liệu ngân hàng của người trả) với khóa unique theo từng BTC: `(organization_id, providerTransactionCode)` cho sự kiện thanh toán, `(organization_id, orderId, status)` cho sự kiện trạng thái (`organization_id` là BTC của `merchantId`); trùng khóa → trả thành công, không làm gì. Ghi event và gọi `ordering` trong một transaction, trả `{"code":"00","message":"Success"}` trong dưới 5 giây. Xử lý theo bảng:

IPN `success` đi theo thứ tự kiểm cố định, dừng ở nhánh đầu khớp (Đối soát bù AD-8 dùng lại). Bước 1–2 ở `payment` (dữ liệu không đổi của Đơn); bước 3–7 trong `markPaid` (AD-1), dưới khóa Sự kiện `FOR SHARE` và khóa Đơn `FOR NO KEY UPDATE`. "→ `review`" chỉ áp cho Đơn đang `pending` (nhả `held`) hoặc `expired`; Đơn ở trạng thái khác giữ nguyên. Mọi nhánh trả `00`; lưu event, đổi Đơn, đổi tồn kho, tạo mục cùng một transaction.

| Bước | Trường hợp | Hành động |
| --- | --- | --- |
| 1 | `orderId` không tồn tại | không theo định dạng mã Đơn Tickee (AD-20) → lưu `payment_events`, không tạo `review_item` (khoản tiền không phải của Tickee); đúng định dạng → lưu `payment_events` với `order_id` null, `review_item` loại `unmatched` gắn BTC của `merchantId`, cảnh báo |
| 2 | Đơn của `orderId` không thuộc BTC của `merchantId` (Tài khoản lệch) | lưu với `order_id` null, `review_item` loại `unmatched` gắn BTC của `merchantId`, cảnh báo; không đụng Đơn của BTC kia |
| 3 | Sự kiện đã hủy | Đơn `expired` → `cancelled` (`event_cancelled`) (từ Story 7.1; trước đó → `review`), trạng thái khác giữ nguyên; `review_item` loại `event_cancelled` (mỗi khoản tiền một mục), vào danh sách hoàn tiền |
| 4 | Đơn đã `paid`/`cancelled`/`refunded`/`review` | `review_item` loại `duplicate_payment` gắn Đơn, Đơn giữ nguyên |
| 5 | `paidAmount` ≠ `total_amount` | Đơn → `review`; `review_item` loại `amount_mismatch`, không phát Vé |
| 6 | Tiền về muộn: Đơn `expired`, hoặc đồng hồ DB đã quá `effective_end_at` | đã kết thúc → `orphan` lý do `event_ended`; Đơn `expired` mà Sự kiện hoặc BTC bị khóa → `orphan` `event_locked` (Đơn `pending` của Sự kiện bị khóa đi bước 7); còn lại bán có điều kiện cả Đơn (AD-2): đủ chỗ → `expired` → `paid` + phát Vé, thiếu chỗ → `orphan` `sold_out`. `orphan` → Đơn `review` |
| 7 | Đơn `pending` | `markPaid` (AD-1): `pending` → `paid`, phát Vé |
| — | `canceled`/`expired` | AD-4 (b) |

IPN của Cổng thanh toán không có trường số tài khoản/VA, nên không kiểm được tiền vào VA nào; tài khoản nhận tiền của Đơn lấy từ `orders.payout_account_id`.

**Webhook Bank Link:** tới `POST /v1/payments/tingee/bank-link`, hoặc tới địa chỉ IPN chung (portal của Master khai một URL cho mọi loại webhook); hai đường kiểm chữ ký như IPN và chạy cùng một bộ xử lý. Tìm BTC theo `merchantId`, không tin `metadata`; kích hoạt tài khoản theo AD-38.

`review_items` do `payment` sở hữu (Story 3.6): `organization_id` (BTC của `merchantId`, luôn có; bằng BTC của Đơn khi có Đơn), `order_id` (null đúng khi loại `unmatched`), `payment_event_id` (khoản tiền của mục, unique: mỗi khoản tiền về không thành Vé là đúng một mục), loại, `reason` (chỉ và bắt buộc với `orphan`: `event_ended` | `event_locked` | `sold_out`), `status` `open` | `resolved` và `resolution` (`approved`, `rejected`, `refunded`, `dismissed`; có đúng khi `resolved`). Unique một phần `(order_id, type) WHERE status = 'open' AND type IN ('amount_mismatch', 'orphan')`: hai loại này đưa Đơn vào `review` nên khoản sau cho cùng Đơn đã là `duplicate_payment`; `event_cancelled` và `duplicate_payment` thì mỗi khoản tiền một mục (BTC hoàn đủ từng khoản). Ràng buộc bằng CHECK; `tickee_app` chỉ UPDATE được `status`, `resolution`, `dismiss_reason` (lý do "Bỏ qua", có đúng khi `dismissed`). Duyệt tay gọi `markPaid(source=manual)`; kết quả khác `paid` thì mục vẫn `open` kèm lý do. Mục `event_cancelled` và `duplicate_payment` chỉ kết thúc bằng `refunded` hoặc `dismissed`, không phát Vé. Mục `unmatched` có thêm `approved` qua "Ghép với Đơn" (FR-21): Đơn `expired` hoặc `review` của cùng BTC, `total_amount` bằng số tiền của mục, `markPaid(source=manual)`. Chỉ khi kết quả là `paid` mới gắn `payment_events.order_id` (đang null) và đóng mục; hết chỗ thì Đơn và mục giữ nguyên.

### AD-8 — Đối soát bù dùng chung đường xử lý với IPN

- **Binds:** FR-20, NFR-4; `payment`, `tingee`
- **Prevents:** Hai cách hiểu khác nhau về cùng một giao dịch; mất Vé khi IPN không tới (Tingee chỉ retry 5 lần × 1 phút).
- **Rule:**
  - Tra bằng key Master kèm `merchantId` của BTC *(02/12/2026)*. Khi gắn link, enqueue job hoãn tra trạng thái đơn Gateway theo `orderId`, theo lịch cố định (không backoff): 2, 5, 10 phút sau lần tạo link, rồi tại `expires_at`. Đơn `expired` từng có link được tra thêm sau 30 phút, 2 giờ, 24 giờ kể từ khi hết hạn. Lịch nằm ở `ordering/reconciliation-jobs.ts`.
  - Tra lỗi thì tra lại cùng mốc sau 1, 2, 4 phút. Lỗi lần thứ 4 liên tiếp (kể cả key Master bị từ chối), hoặc BTC không còn merchant con `ready`, thì dừng chuỗi và cảnh báo `payment_reconciliation_stopped` kèm mã Đơn.
  - Khi dịch vụ thanh toán mở lại (AD-32), enqueue tra cho mọi Đơn `pending` và Đơn `expired` hết hạn trong 24 giờ trước, trong phạm vi vừa mở lại (mọi BTC, một BTC, hoặc các Đơn của một tài khoản nhận tiền; hiện mới có phạm vi một BTC, hai phạm vi kia theo Task 7).
  - Kết quả đi qua đúng hàm xử lý IPN: cùng whitelist, cùng khóa `payment_events`, cùng bảng ở AD-7.
  - Tingee chưa công bố API tra đơn, nên adapter theo hợp đồng tạm. Cờ worker `TINGEE_ORDER_STATUS_QUERY` (mặc định tắt; luật production bắt buộc tắt) tắt thì job xong ngay, không gọi Tingee. Chỉ bật ở staging khi đã có hợp đồng thật và xong E4-1 *(cập nhật 21/11/2026, E4-7)*. Hệ quả tới khi có API: IPN mất hẳn thì Đơn hết hạn dù khách đã trả tiền (PRD FR-20, R-3); cách xử lý phải chốt trước Sự kiện thật đầu tiên (Deferred).

### AD-9 — Một adapter Tingee duy nhất

- **Binds:** FR-5, FR-15, FR-16, FR-20, FR-34, NFR-6; `tingee`
- **Prevents:** Ký request sai định dạng ở nhiều nơi; tên field Tingee lan khắp code.
- **Rule:**
  - Chỉ mô-đun `tingee` gọi HTTP sang Tingee và biết tên field của Tingee. Tickee là Master Merchant: một client duy nhất (`TINGEE_MASTER`) giữ key Master; mọi lời gọi nhận `merchantId` của merchant con, không mô-đun nào truyền hay đọc key *(02/12/2026, thay credential theo BTC)*. `DELETE /v1/merchant/delete` không bao giờ được gọi từ code.
  - Adapter làm các việc:
    - Ký request. Mọi API, kể cả Gateway (`create-link`), dùng timestamp `yyyyMMddHHmmssSSS` UTC+7. Trang tài liệu `create-link` ghi UNIX ms, nhưng Tingee production trả 90 cho UNIX ms (kiểm 10/11/2026, Story 3.4).
    - Đổi mã lỗi Tingee thành lỗi miền và cấp sự cố (AD-32): nền tảng (402; 400 kèm thông điệp "Không đủ số dư"; 2008; key Master bị từ chối 92, 97, 1133), 1009 (chỉ cảnh báo), `MERCHANT_SUSPENDED` (1007, 1033, 1034), `PAYMENT_ACCOUNT_NOT_ALLOWED` (2023, 1023, 1045, 1024, 1072), `MERCHANT_NOT_UNDER_MASTER` (1094, 1095, 1096; không bật cờ cấp nào). `BANK_NOT_SUPPORTED` do `organizer` trả, không phải mã của Tingee.
    - Đổi chuỗi thời gian UTC+7 thành `timestamptz`.
  - Server đồng bộ giờ bằng NTP. Env có `TINGEE_BASE_URL`, `TINGEE_MASTER_CLIENT_ID` và `TINGEE_MASTER_SECRET_TOKEN`. Key Master chỉ nằm trong cấu hình bí mật của máy chủ, không vào DB, không trả về web hay ghi log (NFR-6, R-11).
  - Repo có Tingee fake (`apps/api/test/tingee-fake`) mô phỏng Master: tạo merchant con, phiên Bank Link kèm trang liên kết giả, đọc danh sách tài khoản, tạo link, tra trạng thái; ký IPN và webhook Bank Link bằng secret Master. Mọi test tự động trừ test hợp đồng dùng fake.
  - **Nợ chuyển đổi** (kế hoạch Master Merchant đợt 2, Task 7, 9, 10, 11 chưa làm, 26/12/2026): giao diện đổi key và trang Token đã gỡ, nhưng code còn bảng `tingee_credentials`; cột `payout_accounts.tingee_credential_id`, `organizations.tingee_ipn_key`, `token_alert_threshold`, `token_below_threshold_since`; route `/ipn/:ipnKey`, `payout-account/credential*`, `payout-account/options`, `POST payout-account`, `token*`; queue `organizer.token-alert-scan`, `organizer.token-alert-email`; `TINGEE_CREDENTIAL_KEYS`, `TingeeClient` nhận credential, nhánh Đối soát bù theo credential; các câu nhắc key và Token ở banner và khối "Dịch vụ thanh toán". Đó là phần sẽ xóa: story mới không đọc, không ghi và không mở rộng chúng.

### AD-10 — Ranh giới mô-đun và quyền sở hữu dữ liệu

- **Binds:** tất cả; `apps/api`
- **Prevents:** Hai mô-đun cùng sửa một bảng; phụ thuộc vòng.
- **Rule:** Mỗi bảng có đúng một mô-đun sở hữu (bảng ở Design Paradigm) và chỉ mô-đun đó ghi. Mô-đun khác gọi service công khai xuất từ `modules/<name>/index.ts`, truyền `tx` để tham gia cùng transaction, hoặc đọc read model (AD-33). Ngoại lệ duy nhất cho import schema: `schema.ts` của mô-đun khác chỉ được import để khai báo khóa ngoại. Phụ thuộc theo đúng sơ đồ, không vòng; CI kiểm bằng dependency-cruiser với cấu hình sinh từ sơ đồ. Tên queue `<module>.<action>` với `module` là mô-đun xử lý. Job do shared kernel xử lý dùng tiền tố `platform` (hiện có `platform.ops-alert`, `platform.ops-alert-scan` của cảnh báo vận hành).

### AD-11 — Next.js không chạm vào DB

- **Binds:** tất cả FR có giao diện; `apps/web`
- **Prevents:** Logic nghiệp vụ và truy cập dữ liệu mọc ở hai nơi.
- **Rule:** `apps/web` chỉ gọi API `/v1` (server component chuyển tiếp cookie). Web không có driver DB, không có secret Tingee, không tự quyết trạng thái Đơn hay Vé. Web chỉ render, SSR trang công khai (AD-37), sinh ảnh OG.

### AD-12 — Hiệu ứng phụ là job, enqueue trong cùng transaction

- **Binds:** FR-7, FR-14, FR-19, FR-23, FR-32, FR-33, FR-34, NFR-5, NFR-10; mọi mô-đun
- **Prevents:** Có Vé mà mất email; gửi email cho Đơn đã rollback.
- **Rule:** Hiệu ứng phụ của một thay đổi nghiệp vụ (email, Google Sheets, cảnh báo, gọi Tingee không do người dùng chờ) là job pg-boss, enqueue bằng chính `tx` qua `fromDrizzle(tx)`. Payload job chỉ chứa id; handler chỉ ghi bảng của mô-đun xử lý (AD-10) và đọc dữ liệu khác qua read model (AD-33), nên enqueue không phải cửa sau để ghi chéo. Handler idempotent (khóa = loại job + id thực thể, thêm phiên bản thực thể khi cùng thực thể kích hoạt nhiều lần, vd. email báo đổi giờ) và tự retry; hết retry → dead-letter queue, cảnh báo NFR-10, requeue từ `/admin`. Việc theo từng Đơn dùng job hoãn; việc định kỳ dùng lịch pg-boss (độ chính xác đến phút). Mô-đun enqueue theo tên queue khai báo trong `packages/contracts`, không import mô-đun xử lý. Lệnh do người dùng chủ động cần kết quả ngay theo ngoại lệ ở AD-5.
- **Email đổi giờ/địa điểm (Story 3.10):** queue riêng `ordering.send-event-change-email` (+ dead-letter, retry 8 có backoff), không dùng chung `ordering.send-buyer-email`. Phiên bản thực thể là cột `events.time_venue_version`, tăng 1 trong chính `UPDATE` của lệnh sửa đổi `starts_at`, `ends_at` hoặc `venue` (`timeOrVenueChanged` của contracts), ở mọi trạng thái. Job gốc `{ eventId, version }`, id = `derivedJobId(eventId, 'ordering.send-event-change-email:v<version>')`, enqueue bằng `tx` của lệnh sửa (flow `updateEvent`, AD-25) khi Sự kiện không ở `draft`/`cancelled`, có đổi giờ/địa điểm, sau khi sửa chưa quá `effective_end_at` theo đồng hồ DB (`notifiesBuyers`) và có ít nhất một Người mua (`user_id` có Đơn `paid`, kể cả 0đ). Worker chốt danh sách Người mua khi chạy job gốc rồi `fanOut` mỗi người một job con `{ eventId, version, userId }` (id suy từ id gốc và `userId`); job con gửi một email với giờ/địa điểm hiện tại tới `buyer_email` của Đơn `paid` mới nhất, bỏ qua khi Sự kiện đã hủy, đã quá `effective_end_at` hoặc người đó không còn Đơn `paid`. Mỗi lần sửa một lượt, không hợp nhất.
- **Nơi khai báo queue** *(retro Epic 6 F8)*: tên queue nằm trong `packages/contracts` (`JobQueue`). `defineQueue` nằm ở mô-đun xử lý, trừ khi producer ở mô-đun khác: khi đó queue khai báo ở producer thấp nhất trong đồ thị mô-đun, để không producer nào import mô-đun xử lý (vd. `payment.reconcile-order` ở `ordering`, `integration.sheet_row_changed` ở `ticketing`). Tên queue là `<mô-đun>.<kebab-case>`. Ngoại lệ có chủ đích: `integration.sheet_row_changed` giữ snake_case theo chữ AD-23 (Mason chốt 28/11/2026).

### AD-13 — Cách ly dữ liệu giữa các BTC

- **Binds:** FR-4, FR-22, FR-26, FR-29, NFR-7, NFR-8; mọi mô-đun có dữ liệu BTC
- **Prevents:** BTC này đọc được dữ liệu BTC khác; Thành viên Sự kiện đọc hay ghi được dữ liệu của Sự kiện khác cùng BTC, hoặc dữ liệu cấp BTC.
- **Rule:** Mọi bảng thuộc BTC có `organization_id NOT NULL`. Truy vấn dữ liệu BTC trong request đi qua `orgScope(ctx)`, với `ctx` do guard dựng (AD-26). Người không phải Owner luôn lọc thêm `event_id` qua `eventScope(ctx, permission)`: ở route có `:eventId` là đúng Sự kiện đó; ở route danh sách cấp BTC là các Sự kiện mà `ctx.eventPermissions` có `permission`. Dòng thuộc BTC mà không gắn Sự kiện nào (vd. `review_item` chưa khớp Sự kiện) chỉ Owner đọc được. `eventScope` với Owner không lọc gì; không service nào tự rẽ nhánh theo `isOwner` để bỏ lọc *(06/12/2026)*. Tài khoản Thành viên là dữ liệu BTC dù nằm ở `users` *(09/12/2026)*: mọi lệnh đọc và ghi chúng trong request đi qua `memberAccountScope(ctx)` (`organization_id = ctx.organizationId AND kind = 'member_account'`); id của BTC khác, `owner_account` hay tài khoản đã xóa → `404 MEMBER_ACCOUNT_NOT_FOUND`. Truy cập chéo BTC chỉ qua bốn đường có tên: `buyerScope` (đúng một Đơn, theo mã Đơn kèm mã truy cập, AD-39), `shareScope` (một Vé theo share token, AD-29), `systemScope` (worker), `platformAdminScope` (mọi lần dùng ghi audit). Bộ test cách ly đi qua mọi route có decorator quyền và chạy trong CI; ngoài lượt BTC A gọi BTC B, có lượt Thành viên của Sự kiện A gọi mọi route đó với Sự kiện B cùng BTC (phải `403`, danh sách không chứa dòng của B) và gọi mọi route cấp BTC chỉ dành cho Owner (phải `403`); có lượt Owner BTC A gọi mọi route `member-accounts` và lệnh gán với id tài khoản của BTC B hoặc của một `owner_account` (phải `404`), và lượt Tài khoản Thành viên gọi mọi route ngoài danh sách cho phép (phải `403`).
- **Route `buyerScope`** *(26/12/2026: viết lại, các route `/v1/me/orders*` và `/v1/me/tickets*` đã gỡ)*: `GET /v1/orders/:code`, `GET /v1/orders/:code/live` (SSE), `POST /v1/orders/:code/payment-link`, đều kèm `?k=<mã truy cập>`. Không có route nào liệt kê Đơn hay Vé theo người mua, email hoặc SĐT ngoài các route của BTC. Các route này không có decorator quyền nên bộ cách ly BTC không đi qua; việc mã sai, mã của Đơn khác và phiên đăng nhập đều không mở được Đơn kiểm ở `apps/api/test/ordering/guest-orders.test.ts` và `buyer-no-session.test.ts`, chạy trong CI.

### AD-14 — Quyền theo thời gian tính tại thời điểm request

- **Binds:** FR-7, FR-22, FR-24, FR-26, FR-29; `event`, `checkin`, `ticketing`
- **Prevents:** Quyền Soát vé hay Vé còn hiệu lực chỉ vì job kết thúc Sự kiện chạy trễ; sửa giờ làm sống lại Sự kiện đã kết thúc sớm.
- **Rule:** `events.effective_end_at` = max(23:59:59 ngày kết thúc, giờ kết thúc + 6 giờ) theo `Asia/Ho_Chi_Minh`, tính lại khi sửa giờ — trừ khi `ended_manually_at` đã có. `events.cancelled_at` (09/12/2026) do `flows.cancelEvent` đặt cùng lúc chuyển `cancelled` (CHECK: có khi và chỉ khi `status = 'cancelled'`); mốc hết quyền của Thành viên là `accessEndsAt` (AD-26). Với `ended_manually_at`: bấm "Kết thúc" sớm đặt `ended_manually_at` và `effective_end_at` = thời điểm bấm, sau đó sửa giờ không đổi `effective_end_at`. Kiểm tra quyền của người không phải Owner (`checkin.*` hết ở `accessEndsAt`, quyền cấp Sự kiện khác hết ở `accessEndsAt` + ân hạn, AD-26), hiển thị Vé trên Trang Đơn, link chia sẻ Vé và check-in đều so `now()` với giá trị này ngay tại request. Job chỉ cập nhật hiển thị và gửi thông báo.

### AD-15 — Check-in đúng một lần, không có đỏ giả

- **Binds:** FR-27, FR-28, FR-29, NFR-2; `ticketing`, `checkin`
- **Prevents:** Hai CTV cùng thấy xanh cho một Vé; CTV thấy đỏ cho chính lượt mình vừa quét khi mất phản hồi.
- **Rule:** Mọi check-in (quét hay tay) đi qua `ticketing.checkIn(tx, ticketId, eventId, userId, scanId)`. Hàm gọi `event.assertCheckinOpen(tx, eventId)` (chưa quá `effective_end_at`, không bị hủy) rồi chạy `UPDATE tickets SET checked_in_at=now(), checked_in_by=:user, checkin_scan_id=:scanId, checkin_method=:method WHERE id=:id AND event_id=:event AND status='valid' AND checked_in_at IS NULL`. `checkin_method` là `scan` (quét Mã QR vé) hoặc `manual` (tra tay rồi check-in); `NULL` khi chưa check-in, hoặc Vé check-in trước Story 6.5 (CHECK). UPDATE ghi được thì enqueue `integration.sheet_row_changed` bằng cùng `tx` (AD-23). 0 dòng → đọc lại: cùng `scanId` → trả lại kết quả lần đầu; cùng người quét trong 60 giây → kết quả trung tính "Bạn vừa check-in Vé này"; còn lại → đỏ "đã check-in lúc X bởi Y" hoặc "vé không hợp lệ" theo lý do. Kết quả theo schema `ScanResult` trong `packages/contracts` (lý do Vé không hợp lệ: `BAD_SIGNATURE`, `CANCELLED`, `OTHER_EVENT`, `EVENT_ENDED`). Không có `EXPIRED` riêng, vì Vé hết hiệu lực đúng lúc Sự kiện kết thúc. CTV bị thu hồi không nhận kết quả quét mà nhận `403 EVENT_ACCESS_REVOKED` từ guard (AD-26). Response quét và tra tay không bao giờ chứa Mã QR vé. Client timeout 3 giây → hiện `offline-banner`, thử lại cùng `scanId`.
- **Giới hạn của phát lại (Story 5.6):** từ mốc Sự kiện kết thúc, guard chặn người không phải Owner bằng `403 EVENT_ENDED` trước khi tới flow. Vì vậy họ gửi lại cùng `scanId` ngay sau mốc đó nhận màn hết quyền, không nhận lại kết quả lần đầu; Owner vẫn được phát lại. Ca này chỉ xảy ra khi phản hồi mất đúng lúc BTC bấm "Kết thúc", hoặc ở mốc `effective_end_at`.

### AD-16 — Định dạng Mã QR vé

- **Binds:** FR-22, FR-23, FR-27, NFR-6; `ticketing`
- **Prevents:** Mã QR vé giả hoặc đoán được; mã lộ thông tin cá nhân.
- **Rule:** Nội dung `t<k>.<ticketId>.<sig>`, với `sig` = base64url(HMAC-SHA256(key_k, `t<k>.<ticketId>`)). Khóa đánh số phiên bản `k` (env), giữ khóa cũ để verify khi xoay vòng. Không chứa thông tin cá nhân. Khi quét: kiểm chữ ký trước, rồi tra DB (AD-15).
- **Quyết định (Mason, 11/11/2026, Story 3.8):** không thêm `qr_version` vào phần được ký. Mã QR vé của một Vé không đổi suốt đời Vé: ảnh mã đã gửi đi thì không thu hồi được. Đổi mã khi gửi nhầm chưa có ở MVP.
- **Ràng phiên bản khóa khi quét** *(từ Story 9.1, retro Epic 5 S2)*: phiên bản `k` trong mã phải bằng `tickets.qr_key_version`. Trước 9.1, mọi phiên bản có trong `TICKET_QR_KEYS` đều được nhận. Khóa đã lộ không được giữ lại trong env; giữ khóa cũ để verify chỉ áp cho xoay định kỳ (runbook ở Story 9.1).

### AD-17 — Realtime chỉ là tín hiệu, REST là sự thật

- **Binds:** FR-18, FR-30, NFR-2; `platform`, `apps/web`
- **Prevents:** Màn hình kẹt ở trạng thái cũ khi Safari cắt kết nối; tín hiệu của BTC này lọt sang BTC khác.
- **Rule:** `realtime.notify(tx, topic, ids)` phát Postgres `NOTIFY` trong cùng transaction với thay đổi; không `NOTIFY` trong TX1 giữ chỗ. Payload chỉ gồm `{type, id, organizationId, eventId}`. Mỗi instance api giữ một kết nối `LISTEN` riêng, đẩy SSE cho người đăng ký sau khi lọc theo phạm vi của họ; heartbeat mỗi 25 giây. Danh mục topic khai báo trong `packages/contracts`:

| Topic | Ai được đăng ký | REST cần tải lại |
| --- | --- | --- |
| `order_changed` | Người mở Trang Đơn bằng mã truy cập (`buyerScope`) | `GET /v1/orders/:code?k=…` |
| `event_orders_changed` | Owner; Thành viên Sự kiện có `orders.view` | Đơn gần đây, số liệu Sự kiện |
| `event_checkins_changed` | Owner; Thành viên Sự kiện có `orders.view` hoặc `checkin.scan` | Số liệu check-in |
| `org_review_items_changed` | Owner; Thành viên Sự kiện có `review_queue.handle` (chỉ nhận sự kiện của Sự kiện được giao) | Số mục Cần xử lý |
| `org_status_changed` | Owner; Thành viên Sự kiện chỉ nhận tín hiệu có `eventId` thuộc Sự kiện được giao còn quyền | `notices`, vai trò |

Mất quyền đóng stream *(09/12/2026)*: mỗi đăng ký của dashboard và soát vé ở hub (stream Trang Đơn không có phiên, chỉ gắn theo Đơn và chịu trần đời, AD-39) mang `userId`, `sessionId`, `organizationId` và `validUntil` (mốc hết sớm nhất của các quyền bộ lọc cần, theo `effectivePermissions`, AD-30); hub tự đóng stream ở `validUntil`. Topic nội bộ `access_changed {userId, organizationId, eventId?}` (không đẩy ra client) phát trong cùng `tx` ở mọi lệnh vô hiệu hóa, xóa, đặt lại mật khẩu Tài khoản Thành viên, gán, sửa quyền, thu hồi và `acceptOwnershipTransfer`; hub nhận thì đóng mọi stream của `userId` đó (khớp `eventId` nếu có). Mọi stream có trần đời 15 phút cộng ngẫu nhiên tối đa 60 giây; hết trần thì đóng để client mở lại qua guard. Bộ test cách ly có lượt mở stream rồi vô hiệu hóa, thu hồi, cho quá hạn: stream phải đóng.

Client dùng một hook duy nhất: gọi REST khi kết nối, khi nhận tín hiệu (gom trong 1 giây) và khi `visibilitychange` sang visible; không có SSE thì polling 2 giây ở màn chờ thanh toán, 10 giây ở dashboard.

Hiện thực (Story 3.7):
- `platform/realtime`: `realtime.notify(tx, topic, ids)` là hàm thuần (như `audit.record`) chạy `pg_notify` trên một kênh cố định `tickee_realtime` trong `tx` của bên gọi, dùng được ở cả vai api và worker; payload kiểm bằng `RealtimeSignal` của contracts. `RealtimeHub` chỉ ở vai api: một `pg.Client` riêng `LISTEN` (TCP keepalive 10 giây, timeout truy vấn 3 giây), mất kết nối thì nối lại có backoff (1 giây gấp đôi, tối đa 5 giây, để instance sẵn sàng lại sớm sau khi DB về); nối lại xong gửi mọi stream đang mở một tín hiệu `resync` (thay vì đóng stream) vì tín hiệu trong khoảng mất kết nối đã mất. `/readyz` 503 và SSE mới 503 khi DB không trả lời hoặc `LISTEN` chưa sẵn sàng. SIGTERM: từ chối SSE mới (503), đóng SSE đang mở, rồi đóng `LISTEN`.
- SSE theo tài nguyên, hub dùng chung: mỗi mô-đun mở endpoint của mình, kiểm phiên và quyền, rồi đăng ký với hub bằng bộ lọc trên payload. `order_changed`: `GET /v1/orders/:code/live?k=…` (cùng phép kiểm mã truy cập với `GET /v1/orders/:code`; mã Đơn không có hoặc mã truy cập sai → `404 ORDER_NOT_FOUND`, không mở stream), lọc `id` = id Đơn. Mỗi tin SSE chỉ `data: {"type": …}` (topic hoặc `resync`); stream mở với `retry:` ngẫu nhiên 1–5 giây (client của instance vừa tắt không nối lại cùng lúc); heartbeat là dòng comment mỗi 25 giây; header chống cache (`no-store, no-transform`) và chống buffer (`x-accel-buffering: no`).
- Phát `order_changed` ở mọi chỗ đổi trạng thái hoặc link của Đơn sau TX1: `markPaid` (trừ nguồn `free`, chạy trong TX1), `pending/expired → review`, hết hạn (job (a)/(c), IPN `expired`/`canceled`, tạo link thất bại), TX2 gắn link.

Hiện thực (Story 3.11):
- `event_orders_changed` (payload `{id Đơn, organizationId, eventId}`) phát trong cùng `tx` ở mọi chỗ phát `order_changed` (`ordering.notifyOrderChanged` phát cả hai). Đơn mới, có phí lẫn 0đ (Đơn 0đ đã `paid` ngay trong TX1, `markPaid` nguồn `free` không phát gì), phát thêm một lần **sau khi TX1 commit**, bằng một transaction riêng chỉ có `pg_notify` (`announceOrderCreated`): không giữ khóa tồn kho, nên không trái luật "không `NOTIFY` trong TX1". Lệnh này lỗi thì chỉ log id, request vẫn thành công. Tín hiệu chỉ mất khi tiến trình chết đúng giữa commit và lệnh này; dashboard tự đúng lại ở `visibilitychange`, `resync` hoặc tín hiệu kế tiếp. Đường trả Đơn cũ theo `Idempotency-Key` không phát.
- SSE Tổng quan Sự kiện: `GET /v1/orgs/:orgId/events/:eventId/overview/live` (`reporting`, quyền `orders.view` như `GET …/overview`; Sự kiện lạ, sai dạng hoặc của BTC khác → `404 EVENT_NOT_FOUND` trước khi mở stream), lọc `type = event_orders_changed`, `eventId` và `organizationId` khớp. CTV không có `orders.view` nên không đăng ký được. Web polling 10 giây khi không có SSE.
- Web: `useLiveResource` (`apps/web/lib/realtime/`) nhận query key, hàm tải, đường SSE (chuỗi, hoặc hàm của dữ liệu: đường đổi → mở lại stream) và chu kỳ polling theo dữ liệu; mở `EventSource` kèm cookie khi đã có dữ liệu; stream bị đóng hẳn thì mở lại sau 1, 2, 4… giây (tối đa 30); tải lại cả khi có mạng lại. Rủi ro còn lại: trình duyệt chặn cookie bên thứ ba sẽ không gửi cookie trên `EventSource` cross-origin khi web và api khác site; hook rơi về polling.

### AD-18 — Audit ghi trong cùng transaction, không chứa thông tin cá nhân

- **Binds:** FR-2, FR-5, FR-7, FR-21, FR-26, FR-35, FR-38, NFR-8, NFR-11; mọi mô-đun
- **Prevents:** Thay đổi đã xảy ra mà không có nhật ký; nhật ký chỉ-append giữ thông tin cá nhân không xóa được.
- **Rule:** `audit_events` chỉ cho INSERT (role DB `tickee_app` không có UPDATE/DELETE trên bảng này), ghi qua `audit.record(tx, …)` gồm actor, `organization_id` (nullable cho thao tác cấp nền tảng), hành động, đối tượng, và danh sách tên trường đã đổi — chỉ id và tên trường, không ghi giá trị cá nhân. Bắt buộc cho: thay đổi Sự kiện, phân quyền và CTV, xử lý hàng Cần xử lý, đánh dấu hoàn tay, tài khoản nhận tiền (liên kết, hủy liên kết, đổi mặc định, chọn cho Sự kiện), merchant con bị trùng SĐT và việc xác nhận nó, bật/tắt cờ dịch vụ thanh toán, khóa/mở khóa, hủy Sự kiện bị khóa, xử lý yêu cầu xóa dữ liệu, mọi truy cập của Quản trị Tingee. Tên hành động theo dạng `<loại đối tượng snake_case>.<động từ quá khứ>` (vd. `order.paid`, `member.invited`, `dead_letter_job.requeued`), khai báo trong union `AuditAction` (`platform/audit/audit.ts`). Có 9 tên dạng mệnh lệnh từ Story 4.4–4.5: `review_item.approve`, `review_item.approve_sold_out`, `review_item.reject`, `review_item.refund`, `review_item.dismiss`, `review_item.match`, `review_item.match_sold_out`, `payment_event.match`, `organization.token_alert_threshold_update`. Các tên này giữ nguyên, vì `audit_events` chỉ cho INSERT nên đổi tên sẽ làm lệch dòng cũ. Tên mới từ Epic 5 dùng thì quá khứ *(quyết định 21/11/2026, E4-7)*.

### AD-19 — Danh tính và session

- **Binds:** FR-1, FR-2, NFR-6; `identity`
- **Prevents:** Hai cơ chế đăng nhập; Tài khoản Thành viên hành xử như Tài khoản Tickee (làm Owner, sang BTC khác); ba loại định danh đếm sai lượt đăng nhập theo ba kiểu.
- **Rule:** *(09/12/2026: viết lại theo code PR #134 — không còn Google, `emailOTP`, 2FA — và thêm Tài khoản Thành viên.)*
  - Better Auth trong `identity`, gắn vào NestJS qua `@thallesp/nestjs-better-auth`, là nơi duy nhất cấp session, chỉ bật `emailAndPassword`. Mọi route `/v1/auth/*` bị chặn; đăng ký, đăng nhập, đăng xuất, đặt lại mật khẩu đi qua `/v1/identity/*`. Đăng ký (`flows.registerOrganizer`) tạo `owner_account`, BTC và dòng Owner trong một transaction; merchant con tạo sau commit (AD-38). ID sinh UUIDv7, cột snake_case. Session lưu DB; cookie `httpOnly`, `Secure`, `SameSite=Lax` trên domain cha; API ở `api.<domain>`, CORS chỉ cho origin web.
  - `users.kind`: `owner_account` | `member_account` | `buyer_record`. `member_account` có `organization_id` (không FK: `identity` không phụ thuộc mô-đun nào, toàn vẹn giữ bằng flow và test), `username`, `display_name`, `disabled_at`, `deleted_at`, `creation_idempotency_key`; không có `phone`, email là địa chỉ nội bộ (`realEmailOf()` trả rỗng). CHECK `(kind = 'member_account') = (organization_id IS NOT NULL)`. Chỉ `identity` ghi `kind`; `member_account` không bao giờ đổi `kind`. Lần đổi `kind` duy nhất được phép là `buyer_record` → `owner_account`, khi đăng ký BTC bằng email của một dòng chưa có `accounts`, SĐT hay session; response không khác đăng ký bằng email mới, và tài khoản mới không mở được Đơn cũ (AD-39). `display_name` và `username` nằm trong danh sách cột cá nhân của `identity` (AD-24). Đồng ý NĐ 13 của `member_account` do server ghi lúc tạo với `consent_basis = 'owner_attested'`, nghĩa là "tài khoản do Owner tạo" *(11/12/2026: Mason bỏ ô tích Owner xác nhận; giữ tên giá trị để khỏi migration dữ liệu; BTC tự báo người dùng tài khoản, PRD §8)* `[ASSUMPTION: chờ pháp chế, PRD Câu hỏi mở #12]`, nên `ConsentGuard` cho qua. Tài khoản không có email thật cũng dùng địa chỉ nội bộ `u-<uuid>@…`.
  - Tên đăng nhập `<tiền tố>.<tên>`, chỉ `[a-z0-9_-]`, tiền tố 3–16 ký tự, tên 2–32 ký tự (regex `USERNAME` trong contracts). Tiền tố bắt đầu bằng chữ cái, lưu ở bảng `member_username_prefixes(organization_id PK, prefix unique)` của `identity`, ghi trong transaction tạo Tài khoản Thành viên đầu tiên của BTC rồi không đổi; `identity` tự kiểm `username` bắt đầu bằng tiền tố của đúng `organization_id`. `users.username` unique tính cả dòng đã xóa, nên tên đã xóa không dùng lại.
  - `POST /v1/identity/sign-in { identifier, password }`: `parseSignInIdentifier` trim và chuyển chữ thường, rồi phân theo thứ tự — có `@` → email; khớp `ContactPhone` → SĐT; khớp `USERNAME` → username; còn lại → lỗi chung. Nhánh email từ chối miền email nội bộ trước khi tra user. `member_account` chỉ đăng nhập qua nhánh username; loại tài khoản khác qua nhánh username, hoặc `member_account` qua nhánh khác, đều nhận lỗi chung. Kiểm vô hiệu hóa và đã xóa trước khi so mật khẩu; mọi thất bại đếm như nhau và trả cùng một lỗi chung. Bộ đếm `sign_in_attempts`/`sign_in_locks` (`SIGN_IN_LIMITS`, cửa sổ 15 phút): 5 lượt liên tiếp mỗi identifier (khóa `email:`/`phone:`/`username:`), thêm 5 lượt mỗi user đã tra ra (khóa `user:<id>`); lượt sai theo IP là 30 cho nhánh email/SĐT, riêng nhánh username 100, để một đội CTV gõ sai ở cùng Wi-Fi không khóa nhau. Tạm khóa đăng nhập không đụng session đang mở; Owner gỡ được khóa theo tài khoản (AD-30), không gỡ được khóa theo IP.
  - Đặt lại mật khẩu: Tài khoản Tickee có email nhận mã qua email (`PASSWORD_RESET_TTL_SECONDS` = 300, tối đa `OTP_MAX_ATTEMPTS` = 5 lần sai, mã lưu hash). `member_account` không có đường tự đặt lại.
  - Mật khẩu mới theo schema `Password` của contracts (8–128 ký tự, có chữ in hoa và ký tự đặc biệt), kể cả mật khẩu Owner đặt cho Tài khoản Thành viên.
  - Route webhook Tingee không qua parser JSON toàn cục: `AuthModule.forRoot({ bodyParser: { json: { type } } })` dùng hàm `type` bỏ qua mọi đường dẫn có tiền tố `TINGEE_IPN_PATH` hoặc `TINGEE_BANK_LINK_WEBHOOK_PATH` (contracts), handler tự đọc byte thô (tối đa 64 KB) để kiểm chữ ký.
  - `buyer_record` không có phiên và không đăng nhập được (AD-39). Quyền, vòng đời Tài khoản Thành viên và xác nhận lại: AD-26, AD-30.

### AD-20 — Mã Đơn

- **Binds:** FR-12, FR-21, FR-31, FR-32, FR-33; `ordering`
- **Prevents:** Mỗi nơi hiển thị một mã khác nhau cho cùng một Đơn; mã không dùng được làm `orderId` của Gateway.
- **Rule:** Mã Đơn = `TK` + 8 ký tự Crockford base32 ngẫu nhiên (không có I, L, O, U), unique, chỉ `ordering` sinh; trùng khóa unique → sinh lại, tối đa 3 lần. Đây là `orderId` gửi Gateway và là mã duy nhất hiển thị cho người mua, BTC, CSV và Sheets. Không đưa id nội bộ ra ngoài thay cho mã Đơn.

### AD-21 — Trạng thái bán có một nguồn duy nhất

- **Binds:** FR-5, FR-7, FR-8, FR-10, FR-15, FR-35; `ordering`
- **Prevents:** Trang Sự kiện hiện "đang bán" nhưng tạo Đơn bị từ chối, hoặc ngược lại.
- **Rule:** `ordering.sellability(eventId)` là nguồn duy nhất trả trạng thái bán theo Hạng vé và một `eventReason` cấp Sự kiện (Đang bán / Chưa mở bán / Đã đóng bán / Hết vé / Tạm ngừng bán / Ẩn / Bị khóa / Đã hủy / Đã kết thúc). Hàm xét: trạng thái và khóa Sự kiện, khóa BTC, có tài khoản nhận tiền đang liên kết (chỉ với Hạng vé > 0đ), chính sách hoàn vé, cửa sổ bán, tồn kho, dịch vụ thanh toán ở cả ba cấp (nền tảng, BTC, tài khoản áp dụng cho Sự kiện; AD-32, chỉ với Hạng vé > 0đ; hiện mới có cấp BTC, xem Hiện trạng code ở AD-32). Giới hạn Vé/Đơn kiểm ở schema đầu vào và lúc tạo Đơn, không nằm trong hàm này. Trang công khai, tạo Đơn, bước chốt trước khi gọi `create-link` và nhãn trạng thái bán trên dashboard đều gọi hàm này; tạo Đơn kiểm lại trong TX1.

### AD-22 — Hạ tầng không phụ thuộc nhà cung cấp

- **Binds:** NFR-4, NFR-5, NFR-10; vận hành
- **Prevents:** Code bị trói vào một cloud trước khi có ý kiến pháp lý về nơi lưu dữ liệu.
- **Rule:** Deploy bằng image Docker (`web`, `api`; `api` chạy vai `api`, `worker` hoặc `migrate`). PostgreSQL 18 chuẩn, có PITR và failover tự động, cho kết nối session trực tiếp cho `LISTEN` và pg-boss (pooler chế độ transaction chỉ đứng trước truy vấn thường). Ảnh lưu trên object storage tương thích S3, upload bằng presigned URL, bucket ảnh bật CORS `GET` cho origin web. Gửi email qua interface `EmailTransport` (SMTP mặc định; Mailpit ở local). Code không dùng dịch vụ độc quyền của cloud nào.

### AD-23 — Google Sheets đồng bộ một chiều theo mã Đơn

- **Binds:** FR-32, NFR-6, NFR-8; `integration`, `flows` (`acceptOwnershipTransfer`, `deleteAccount`), mọi producer đổi Đơn hay Vé
- **Prevents:** Ghi đè sai dòng khi BTC chèn, xóa hay sắp xếp lại Sheet; mất thay đổi khi throttle; dùng token của người đã rời BTC; tiếp tục ghi dữ liệu Người mua vào Drive của người đã rời.
- **Rule:**
  - **Kết nối:** mỗi Sự kiện tối đa một kết nối (`sheet_connections`, unique `event_id`), chỉ Owner của BTC tạo, sửa và ngắt *(09/12/2026: Thành viên Sự kiện không kết nối, để Tickee không giữ quyền Google của Tài khoản Thành viên; route Sheets đổi từ `event.edit` sang quyền cấp BTC `sheets.manage`; email và banner mất quyền chỉ tới Owner)*, bằng OAuth riêng: scope `drive.file`, PKCE S256, `state` dùng một lần (DB chỉ giữ hash, `sheet_oauth_states`). Refresh token và `code_verifier` mã hóa bằng `SecretBox` với khóa riêng `GOOGLE_SHEETS_TOKEN_KEYS` (ciphertext `v<k>:`). Adapter `google-client.ts` gọi Google bằng `fetch` (`redirect: 'error'`, timeout 10 giây), không dùng SDK.
  - **Lần đẩy đầu:** job `integration.sheet-initial-sync` tạo một spreadsheet mới trong Drive của người cấp (không kết nối Sheet có sẵn), lưu `spreadsheet_id`/`spreadsheet_url` ngay sau khi tạo (retry không tạo Sheet thứ hai), ghi tiêu đề và mọi Đơn có trạng thái trong `GOOGLE_SHEET_ORDER_STATUSES` (`paid`, `review`, `cancelled`, `refunded`), rồi chuyển `active`.
  - **Dòng bẩn:** mọi lệnh đổi Đơn sang một trạng thái trong `GOOGLE_SHEET_ORDER_STATUSES`, mọi check-in và mọi lệnh đổi Vé enqueue `integration.sheet_row_changed {eventId, orderId}` bằng chính `tx` (AD-12). Hiện có: `markPaid` (`pay`, `moveToReview`), `OrderReview` (từ chối, hoàn tay), `ticketing.checkIn`; Epic 7 thêm hủy Sự kiện (BTC hoặc Quản trị Tingee), hoàn tiền, ẩn danh. Handler upsert `sheet_dirty_rows (connection_id, order_id)` và tăng `version`; Sự kiện chưa kết nối thì bỏ qua.
  - **Flush:** queue `integration.sheet-flush` theo kết nối, policy `singleton`, debounce 45 giây (`SHEET_FLUSH_WINDOW_SECONDS`) để P95 từ lúc Đơn đổi tới lúc lên Sheet ≤ 1 phút (Quyết định 4 của Story 6.5). Ghi `valueInputOption=RAW`; tìm dòng theo cột Mã Đơn, thiếu thì thêm; tìm tab theo `sheet_tab_id`, cột theo developer metadata `tickee.column`; chỉ ghi cột Tickee, thiếu cột thì thêm. Xóa dòng bẩn theo cặp `(order_id, version)` đã đọc, nên thay đổi đến giữa lượt không mất. Chỉ ghi lại dòng của Đơn bẩn: dòng BTC xóa trên Sheet được ghi lại khi Đơn đó đổi.
  - **Sheet mất** (spreadsheet 404, mất tab, mất cột Mã Đơn): đặt lại spreadsheet, chuyển `syncing` và chạy lại lần đẩy đầu vào Sheet mới.
  - **Trạng thái:** `active` | `syncing` | `retrying` | `auth_revoked`, kèm `last_synced_at`, `last_error_code`, `auth_revoked_at` (có khi và chỉ khi `auth_revoked`). Lỗi tạm thời và quota → `retrying`, retry có backoff, hết lượt → dead-letter (NFR-10), không báo BTC. Chuyển `auth_revoked` là một CAS cùng transaction với enqueue email (`integration.sheets-auth-revoked-email`, mỗi mốc một lần) và tín hiệu `org_status_changed`; dòng bẩn được giữ. Nguồn: Google trả `invalid_grant` hoặc người cấp thu hồi quyền; người cấp thôi là Owner (`flows.acceptOwnershipTransfer`, AD-26) hoặc xóa tài khoản (`flows.deleteAccount`, từ Story 7.6), mã `grantor_removed`, trong cùng transaction của lệnh đó. Kết nối do Thành viên Sự kiện cấp trước 09/12/2026 bị xóa ở migration của AD-30. Chỉ `auth_revoked` sinh thông báo cho BTC (banner qua `reporting.notices`, AD-34).
  - **Token sau khi mất quyền** *(từ Story 7.6; Mason chốt 28/11/2026, retro Epic 6 K5)*: lệnh chuyển `auth_revoked` xóa trắng `refresh_token` trong cùng UPDATE. Không gọi endpoint revoke của Google.
  - **Kết nối lại:** OAuth mới, token mới. Dùng lại Sheet cũ nếu dò được bằng token mới, không thì tạo Sheet mới. Sau `grantor_removed` luôn tạo Sheet mới, không dò *(Mason chốt 28/11/2026, retro Epic 6 K1; code ở E6-2)*. Rồi flush mọi dòng bẩn và chuyển `active`.
  - **Ngắt kết nối:** xóa dòng kết nối (dòng bẩn xóa theo nhờ `ON DELETE CASCADE`), audit và tín hiệu trong một transaction; Sheet giữ nguyên trong Drive.

### AD-24 — Dữ liệu cá nhân và xóa tài khoản

- **Binds:** FR-38, NFR-8; mọi mô-đun
- **Prevents:** Mỗi mô-đun xóa dữ liệu một kiểu; lộ thông tin cá nhân qua log.
- **Rule:** Không lưu thông tin ngân hàng của người mua. Log che SĐT và email. Danh sách cột chứa thông tin cá nhân của từng mô-đun khai báo trong `packages/contracts`. Xóa Tài khoản Tickee hoặc rút lại đồng ý = `flows.deleteAccount()` *(chưa có trong code, Story 7.6; 26/12/2026: người gọi là Quản trị Tingee, qua lệnh nội bộ ở `roles/admin-cli.ts` cùng kiểu `account:reset-password`, sau khi xác minh yêu cầu; không có route HTTP nào, cả ở `/v1/admin` lẫn cho người dùng; áp cho `buyer_record` và `owner_account`; lệnh thay email và SĐT của `users` bằng giá trị ẩn danh duy nhất và gỡ `accounts` ngay, không chờ job)*: `identity` vô hiệu đăng nhập và enqueue `<module>.anonymize-user` cho từng mô-đun có cột cá nhân; trong cùng transaction thu hồi mọi dòng `event_members` của người đó như `flows.revokeEventMember`, gồm chuyển `auth_revoked` (`grantor_removed`) mọi kết nối Google Sheets người đó cấp (AD-23); không xóa cứng Đơn, `payment_events` hay `audit_events`. Handler `ordering.anonymize-user` enqueue `integration.sheet_row_changed` cho mọi Đơn nó ghi đè, để Sheet nhận giá trị ẩn danh. Vé đã phát vẫn check-in được bằng mã nhưng không còn tra tay được. Từ chối xóa khi người dùng đang là Owner của một BTC (phải chuyển Owner trước) hoặc còn Đơn `pending`. **Giữ để hoàn tiền** *(26/12/2026, PRD FR-38)*: Đơn `review`, Đơn còn trong danh sách hoàn tiền (AD-28) và Đơn có mục Cần xử lý `open` giữ email và SĐT tới khi khoản đó đóng, rồi `ordering` mới ẩn danh. **Không đua với tạo Đơn:** TX1 khóa dòng `users` của người mua `FOR SHARE` và kiểm email còn khớp, không khớp thì tra lại; `deleteAccount` khóa cùng dòng `FOR UPDATE`. Lệnh mặc định chỉ xem trước (Vé hợp lệ của Sự kiện chưa diễn ra, Đơn được giữ liên hệ, lý do bị chặn); chỉ ghi khi có cờ xác nhận. Đồng ý NĐ 13: `owner_account` ghi `consented_at` lúc đăng ký; Người mua đồng ý bằng việc gửi Đơn (form nêu rõ BTC nhận dữ liệu), bằng chứng là Đơn và thời điểm tạo, không có cột đồng ý riêng `[ASSUMPTION: chờ pháp chế, PRD FR-3]`.
- **Người mua mà email nay là của một `owner_account`** *(26/12/2026)*: email không được xác minh, nên yêu cầu của Người mua chỉ ẩn danh các Đơn mang email đó, không đòi chuyển Owner và không đụng tài khoản.
- **Tài khoản Thành viên** *(09/12/2026)*: không đi qua `flows.deleteAccount` và không tự xóa, không rút đồng ý; Owner xóa bằng `flows.deleteMemberAccount` (AD-30). Chỉ lưu `display_name` và `username`; tên hiển thị giữ trong lịch sử check-in và audit. BTC bị xóa (khi có đường xóa BTC) kéo theo xóa mọi Tài khoản Thành viên của BTC.

### AD-25 — Tầng `flows` điều phối luồng ghi nhiều mô-đun

- **Binds:** FR-1, FR-5, FR-8, FR-33, FR-35, FR-38; `apps/api/src/flows`
- **Prevents:** Phụ thuộc vòng; mỗi người build tự lách ranh giới mô-đun theo một kiểu khi một luồng phải ghi nhiều mô-đun trong một transaction.
- **Rule:** Luồng ghi chạm từ hai mô-đun trở lên trong một transaction nằm ở `flows/`, mở `tx` và gọi service công khai của từng mô-đun. Mô-đun không bao giờ gọi `flows`. Danh sách flow MVP: `registerOrganizer` (AD-19), `changeEventPayoutAccount` (event + organizer: Owner chọn tài khoản nhận tiền cho một Sự kiện, tiêu xác nhận lại, `PUT …/events/:eventId/payout-account`), `createTicketType` (event + tồn kho ordering, kiểm trần 200 suất miễn phí; Sự kiện đã mở bán: tạo Hạng vé có phí hoặc đổi 0đ → có phí cần `paidSalesAllowed`, không thì `409 PAID_TICKET_TYPE_NOT_ALLOWED`; Sự kiện không còn nháp không xóa được Hạng vé cuối, `409 LAST_TICKET_TYPE`), `changeCapacity`, `updateEvent` (Story 3.10: `PATCH /v1/orgs/:orgId/events/:eventId` chuyển từ `event` sang `flows/event-edit.controller.ts`, cùng đường dẫn; `event.applyEventEdit(tx, …)` rồi enqueue email đổi giờ/địa điểm của `ordering` trong cùng `tx`, AD-12; cùng controller có `GET …/events/:eventId/buyer-count` → `{ buyers }`, quyền `event.edit`), `cancelEvent` (AD-28), `lockEvent`/`lockOrganization` và `cancelLockedEvent` (AD-28: Quản trị Tingee hủy Sự kiện đang bị khóa; 12/12/2026 thay `voidTickets`), `deleteAccount` (AD-24, Story 7.6 chưa làm), `revokeEventMember` (AD-30, thay `removeMember` từ 06/12/2026: thu hồi một Thành viên khỏi một Sự kiện), `acceptOwnershipTransfer` (AD-26), `createMemberAccount` và `deleteMemberAccount` (AD-30, 09/12/2026; bỏ `acceptEventInvitation`, `acceptCheckerInvite`), `scanTicket` (AD-15), `lookupTickets` và `manualCheckIn` (tra tay, check-in tay).
- **Luồng đọc ghép (từ Epic 5):** `flows/` còn chứa luồng chỉ đọc cần dữ liệu của từ hai mô-đun trở lên cho một màn, kèm controller của chúng (vd. `listEventMembers`, `listMemberAccounts`, `listTicketTypes`, `eventBuyerCount`). Luồng đọc ghép không mở transaction ghi. Màn BTC đọc nhiều mô-đun theo kiểu báo cáo (dashboard, CSV, Sheets) vẫn đi qua `reporting`/`integration` và read model (AD-33).

### AD-26 — Kiểm soát truy cập

- **Binds:** FR-1, FR-2, FR-4, FR-26, FR-29, NFR-6, NFR-7; `platform`, `organizer`, `checkin`, `identity`, `admin`
- **Prevents:** Mỗi mô-đun tự truy vấn vai trò theo một kiểu; Thành viên Sự kiện làm được việc ngoài tập quyền hoặc ngoài Sự kiện được giao; người không phải Owner làm được việc cấp BTC; Tài khoản Thành viên gọi được route ngoài phạm vi của nó; quyền còn mãi sau khi Sự kiện xong; session bị đánh cắp đổi được tài khoản nhận tiền hay chuyển quyền Owner mà không xác nhận lại.
- **Rule:**
  - *(06/12/2026: quyền theo từng Sự kiện; vai Admin toàn BTC và cổng `CheckerAccessResolver` không còn. 09/12/2026: Thành viên chỉ là Tài khoản Thành viên; quyền tự hết; bỏ 2FA.)*
  - Thứ tự guard toàn cục: `SessionGuard` → `MemberAccountGuard` (`identity`) → `ConsentGuard` → `PlatformAdminGuard` → `PermissionGuard`. `MemberAccountGuard` chỉ đọc `users` và mẫu route, không đọc mô-đun khác: session của `member_account` có `disabled_at` → `403 ACCOUNT_DISABLED` và xóa session đó; `member_account` chỉ gọi được mẫu route trong danh sách cho phép ở `packages/contracts` (mẫu có `:eventId`, mẫu danh sách cấp BTC khai báo quyền cấp Sự kiện, `GET /v1/identity/me` — `Me` có `kind` —, `GET /v1/me/memberships`, đăng xuất), và khi mẫu có `:orgId` thì `:orgId` phải bằng `users.organization_id`; còn lại → `403 FORBIDDEN_ROLE`. Sự kiện có thuộc BTC hay không chỉ `PermissionGuard` kiểm, một mã `NOT_A_MEMBER`. Khóa, thu hồi và hết hạn có hiệu lực lúc guard chạy; request đã qua guard chạy tới hết. BTC bị khóa (AD-27): Tài khoản Thành viên làm được đúng những gì Owner của BTC đó làm được, trong tập quyền của mình.
  - `platform` định nghĩa decorator `@RequirePermission(perm)` và hai cổng:
    - `AccessResolver`: user có là Owner của BTC không. Do `organizer` cài đặt.
    - `EventAccessResolver`, do `event-access` cài đặt, hai phép đọc: theo `eventId` → BTC sở hữu Sự kiện, trạng thái thành viên của user (`active` | `revoked` | không có dòng), tập quyền, Sự kiện đã hủy, đã kết thúc chưa, `accessEndsAt`; theo `(userId, organizationId)` → mọi Sự kiện của BTC mà user là thành viên `active`, kèm tập quyền.
    Hai cổng đọc lại ở mỗi request, không cache. Không mô-đun nào tự truy vấn quyền.
  - Quyền khai báo một lần trong `packages/contracts`, chia hai nhóm rời nhau; `ROLE_PERMISSIONS` bị bỏ:
    - Quyền cấp BTC, chỉ Owner có: `org.read`, `events.create`, `members.manage`, `sheets.manage`, `payout_account.manage`, `org_reports.view`. (Ba quyền `token.view`, `token.purchase`, `token_alert.manage` còn trong code, gỡ cùng API Token theo BTC, AD-9.)
    - Quyền cấp Sự kiện, Owner có sẵn, Thành viên Sự kiện có theo `event_members.permissions`: `event.edit`, `event.lifecycle`, `orders.view`, `review_queue.handle`, `checkers.manage`, `checkin.scan`, `checkin.lookup`. `events.manage` cũ tách thành `events.create`, `event.edit`, `event.lifecycle`. `checkin.scan` và `checkin.lookup` luôn được cấp cùng nhau.
    - Bộ quyền dựng sẵn (`EVENT_PERMISSION_PRESETS`): `scanner` = hai quyền `checkin.*`; `manager` = mọi quyền cấp Sự kiện. API nhận và trả danh sách quyền, không lưu tên bộ.
  - Guard chọn nhánh theo tham số đường dẫn, dựng ctx trước controller:
    - Có `:eventId` (`/v1/orgs/:orgId/events/:eventId/…` và `/v1/checkin/events/:eventId/…`): route phải khai báo một quyền cấp Sự kiện. Owner của BTC sở hữu Sự kiện qua. Không thì cần dòng `event_members` `active` của đúng Sự kiện có quyền đó. `EventAccessContext = { userId, organizationId, eventId, isOwner, permissions }`. Sự kiện không tồn tại, không thuộc `:orgId`, hoặc user không có dòng nào → `403 NOT_A_MEMBER` (một mã, không lộ Sự kiện có thật); dòng `revoked` → `403 EVENT_ACCESS_REVOKED`; `active` mà thiếu quyền → `403 FORBIDDEN_ROLE`.
    - Chỉ có `:orgId`, route khai báo quyền cấp BTC: chỉ Owner; người khác → `403 NOT_A_MEMBER` nếu không có dòng `active` nào trong BTC, còn lại `403 FORBIDDEN_ROLE`.
    - Chỉ có `:orgId`, route khai báo quyền cấp Sự kiện (danh sách gộp: danh sách Sự kiện, hàng Cần xử lý, thông báo trạng thái, SSE cấp BTC): Owner qua; Thành viên qua khi có quyền đó ở ít nhất một Sự kiện của BTC. `AccessContext = { userId, organizationId, isOwner, eventPermissions: { [eventId]: Permission[] } }` (chỉ gồm quyền còn hạn, theo `effectivePermissions`, AD-30). Service bắt buộc lọc bằng `eventScope(ctx, permission)` (AD-13).
    - Route cấp BTC trỏ tới một đối tượng thuộc Sự kiện mà đường dẫn không có `:eventId` (vd. `/v1/orgs/:orgId/review-items/:itemId`): service đọc đối tượng qua `eventScope`, nên đối tượng ngoài Sự kiện được giao trả đúng mã "không tìm thấy" của route đó.
  - Quyền theo thời gian (AD-14), với người không phải Owner: `accessEndsAt` = min(`effective_end_at`, `cancelled_at`). `checkin.*` hết từ `accessEndsAt` (`403 EVENT_ENDED` hoặc `403 CHECKIN_EVENT_CANCELLED`, như cũ). Quyền cấp Sự kiện khác hết từ `accessEndsAt` + `MEMBER_GRACE_DAYS` (contracts, 30 ngày) → `403 EVENT_ACCESS_EXPIRED`. Tập quyền có thể hết một phần: context chỉ chứa quyền còn hạn; route cần một quyền đã hết trả mã hết hạn của quyền đó. Tính tại request, nên sửa giờ kết thúc dời theo; chỉ Owner sửa giờ của Sự kiện đã quá `effective_end_at`, để Thành viên trong ân hạn không tự kéo dài quyền. Gán, khôi phục hay thêm một quyền đã hết hạn → `409 EVENT_ACCESS_WINDOW_CLOSED` kèm `details.permission`.
  - `members.manage` (Owner): tạo, khóa, mở khóa, xóa, đặt lại mật khẩu, gỡ tạm khóa đăng nhập Tài khoản Thành viên; gán với tập quyền bất kỳ, sửa quyền, thu hồi, khôi phục. `checkers.manage`: chỉ gán Tài khoản Thành viên có sẵn của BTC chưa có dòng ở Sự kiện đó, với đúng bộ `scanner`; thu hồi và khôi phục dòng có tập quyền đúng bằng `scanner`; gặp dòng có tập quyền khác → `409`; không đổi tập quyền của ai; danh sách chọn chỉ trả `display_name` và `username`. Không ai tự sửa quyền của chính mình; không có tự rời Sự kiện.
  - Mỗi BTC có đúng một Owner: unique index một phần `members(organization_id) WHERE role='owner'`; `members.role` chỉ còn `owner`.
  - Chuyển quyền Owner: Owner nhập email người nhận sau khi xác nhận lại; `organizer` lưu `ownership_transfers(organization_id, email, token_hash, expires_at, accepted_at, revoked_at)`, mỗi BTC tối đa một lời mời còn hiệu lực. Người nhận chấp nhận bằng `owner_account` có đúng email; `member_account` luôn bị từ chối (kiểm loại tài khoản, ngoài việc không có email thật). Người nhận đang là Owner BTC khác vẫn nhận được: một `owner_account` có thể là Owner nhiều BTC (Mason chốt 09/12/2026); đăng ký chỉ tạo một BTC. Kết nối Google Sheets do Owner cũ cấp chuyển `auth_revoked` (`grantor_removed`, AD-23) trong cùng transaction. `flows.acceptOwnershipTransfer` trong một transaction, dưới khóa BTC: xóa dòng Owner cũ, ghi dòng Owner mới, xóa mọi dòng `event_members` của Owner mới trong BTC này (đã có mọi quyền). Owner cũ không nhận dòng nào. Audit và email cho cả hai.
  - Người nhận thông báo và email về một Sự kiện: Owner và Thành viên của đúng Sự kiện đó mà `effectivePermissions` (AD-30) còn quyền danh mục thông báo khai báo cho loại thông báo (`NOTIFICATION_CATALOG.<kind>.permission` thay `recipients: Role[]`); đọc qua read model của `event-access`. Thông báo cấp BTC chỉ gửi Owner *(26/12/2026: code còn hiện vài banner cấp BTC cho Thành viên có quyền dashboard, sửa ở Task 7)*. Email chỉ gửi Owner; Tài khoản Thành viên chỉ nhận thông báo trên dashboard.
  - Không có 2FA *(gỡ 01/12/2026)*. Xác nhận lại cho thao tác nhạy cảm (đổi SĐT liên hệ của BTC khi SĐT đăng nhập đổi theo, đổi tài khoản nhận tiền mặc định, hủy liên kết tài khoản nhận tiền, chọn tài khoản nhận tiền cho một Sự kiện, chuyển quyền Owner; **liên kết** tài khoản chưa cần, PRD Câu hỏi mở #14): nhập lại mật khẩu → `identity` cấp `reauth_grants` dùng một lần, hiệu lực `REAUTH_TTL_SECONDS` (300); sai `REAUTH_MAX_FAILURES` (5) lần liên tiếp khóa `REAUTH_LOCK_SECONDS` (900). Thiếu → `REAUTH_REQUIRED`. Thao tác Tài khoản Thành viên (tạo, đặt lại mật khẩu, mở khóa, gán, sửa quyền, kể cả ngoài `scanner`) **không** cần xác nhận lại *(11/12/2026: Mason bỏ grant nhóm `member_accounts` của 09/12/2026; cột `reauth_grants.scope` gỡ ở migration 0064)*; tạo, đặt lại mật khẩu, mở khóa, và gán hay sửa quyền khi tập quyền sau lệnh có quyền ngoài `scanner` (audit thêm `member_account.event_assigned` / `member_account.event_permissions_changed`, 11/12/2026) gửi email tóm tắt cho Owner, gom theo cửa sổ 5 phút (queue `organizer.notify-member-account-changed`); gán hay sửa chỉ trong `scanner`, thu hồi, khôi phục không báo. `member_account` không tới được thao tác nhạy cảm nào trong số này.
  - SĐT liên hệ của BTC cũng là SĐT đăng nhập của Owner (FR-1). `organizer.setContactPhone` là đường duy nhất đổi số, đổi `organizations.contact_phone` và `users.phone` trong cùng transaction rồi hủy các session khác của Owner; thứ tự khóa: số điện thoại → email → dòng. Chuyển quyền Owner không đổi SĐT liên hệ hay tài khoản nhận tiền của BTC. Ngoại lệ: Owner đang giữ nhiều BTC thì chỉ đổi số liên hệ của BTC đó, `users.phone` và session giữ nguyên, không cần xác nhận lại *(26/12/2026: Mason chốt, đúng như code)*.
  - Mã lỗi quyền: `NOT_A_MEMBER`, `FORBIDDEN_ROLE`, `REAUTH_REQUIRED`, `EVENT_ACCESS_REVOKED` (thay `CHECKER_REVOKED`), `EVENT_ACCESS_EXPIRED`, `EVENT_ACCESS_WINDOW_CLOSED`, `ACCOUNT_DISABLED`, `MEMBER_ACCOUNT_NOT_FOUND`, `EVENT_ENDED`, `CHECKIN_EVENT_CANCELLED`. `FORBIDDEN_ROLE` giữ tên cũ, nghĩa là thiếu quyền. `GET /v1/me/memberships` trả `{ organizations: [BTC mà user là Owner], events: [Sự kiện user là thành viên active còn quyền, kèm BTC và tập quyền] }`; với `member_account` thì `organizations` rỗng, web dùng `events` để vào thẳng Sự kiện duy nhất, cho chọn khi nhiều, báo khi rỗng.
  - Quản trị Tingee: cờ `platform_admin` (chỉ trên `owner_account`, cấp bằng lệnh CLI, không có route cấp), đăng nhập bằng mật khẩu, không SSO, không 2FA *(26/12/2026: Mason bỏ yêu cầu; PRD FR-4, R-17)*. Lớp chặn là dải IP: mọi route `/v1/admin/*` giới hạn IP tại API (`ADMIN_ALLOWED_CIDRS`, cấu hình trusted proxy để lấy đúng IP); giới hạn ở `/admin` của web chỉ là lớp phụ.

### AD-27 — Máy trạng thái Sự kiện và Vé

- **Binds:** FR-7, FR-24, FR-33, FR-35; `event`, `ticketing`
- **Prevents:** "Bị khóa" lẫn vào trạng thái nên mở khóa không biết quay về đâu; hai cách hiểu "Đã kết thúc".
- **Rule:** `events.status` lưu `draft` → `published` ↔ `hidden`; `published`/`hidden` → `cancelled`; chuyển bằng compare-and-set như AD-3. "Đã kết thúc" không lưu, luôn tính từ `effective_end_at` (AD-14). Khóa là trục riêng: `locked_at`, `locked_by`, `lock_reason` trên `events` và trên `organizations`; mở khóa không đụng `status`. Sự kiện `draft` và slug sai trả cùng `404 EVENT_NOT_FOUND`. Vé: `valid` → `cancelled` với `cancel_reason` = `event_cancelled` (bỏ `voided` từ Story 7.5); check-in là `checked_in_at` trên Vé `valid`; Vé đã check-in vẫn chuyển `cancelled` khi Sự kiện bị hủy.

### AD-28 — Hủy và khóa Sự kiện

- **Binds:** FR-33, FR-35; `flows`, `event`, `ordering`, `ticketing`
- **Prevents:** Vé hợp lệ được phát hoặc còn quét xanh cho Sự kiện đã hủy; danh sách hoàn tiền thiếu khoản tiền đã về, dù về trước hay sau khi hủy.
- **Rule:** `flows.cancelEvent` trong một transaction: khóa dòng Sự kiện `FOR UPDATE` và chuyển `cancelled`, đặt `cancelled_at = now()`; Đơn `pending` → `cancelled` (nhả chỗ); Đơn `paid` và `review` → `cancelled` với `cancel_reason = event_cancelled`, mục `open` của Đơn giữ nguyên; mọi Vé `valid` → `cancelled`; enqueue email cho người mua. Tiền về sau đó đi theo AD-7 (bước 3): mỗi khoản một `review_item` loại `event_cancelled`; Đơn `expired` → `cancelled` (`event_cancelled`), Đơn `cancelled` và `refunded` giữ nguyên. Mục `open` gắn Đơn `cancelled` (`event_cancelled`) hoặc `refunded` chỉ có "Đã hoàn tay" và "Bỏ qua", cả hai chỉ đóng mục (Mason chốt 26/11/2026, E4-5 C2, C3). Danh sách hoàn tiền là truy vấn động gồm hai phần: (1) mọi Đơn có `paid_amount` > 0 thuộc Sự kiện, chưa `refunded`; (2) mọi `review_items` còn `open` gắn Đơn của Sự kiện, mọi loại (`event_cancelled`, `amount_mismatch`, `orphan`, `duplicate_payment`), mở trước hay sau khi hủy, mỗi mục một dòng, số tiền lấy từ `payment_events` của mục. Phần (2) phủ các khoản tiền đã về mà không thành `paid_amount`: Đơn `review`/`cancelled` không ghi `paid_amount`, và khoản trả thứ hai của Đơn `paid` nằm ở mục `duplicate_payment`. Mục `unmatched` không gắn Đơn nên không vào danh sách; nó ở hàng Cần xử lý của BTC. Một khoản không vào cả hai phần: duyệt tay phát Vé (Story 4.4) đóng mục và ghi `paid_amount` qua `markPaid` trong cùng transaction. Khóa Sự kiện hoặc BTC chỉ chặn bán (AD-21); Đơn `pending` vẫn được trả tiền và phát Vé, Đơn `expired` thì không được bán lại (AD-7 bước 6: `orphan` `event_locked`). Sự kiện lừa đảo: Quản trị Tingee hủy Sự kiện đang bị khóa bằng `flows.cancelLockedEvent`. Lệnh này dùng chung các bước của `flows.cancelEvent`, chỉ bỏ bước kiểm khóa (chỉ cho người gọi là Quản trị Tingee) và ghi `moderation_log`. Kiểm khóa vẫn giữ cho lệnh hủy của BTC. Không có trạng thái `voided` *(12/12/2026, thay `voidTickets`)*.

### AD-29 — Link chia sẻ Vé (chỉ còn để mở link đã phát)

- **Binds:** FR-22; `ticketing`
- **Prevents:** Mỗi người build tự mở một đường công khai `/tickets/:id` đoán được và không hết hạn; link đã gửi cho khách hỏng khi dọn code.
- **Phạm vi** *(01/12/2026)*: giao diện và email không còn đưa link chia sẻ; Người mua chia sẻ bằng ảnh Mã QR của từng Vé. Không thêm nơi nào phát link mới. Route đọc và trang `/xem-ve` giữ cho link đã gửi, tới khi Vé hết hiệu lực.
- **Rule:** Mỗi Vé có `share_token` 128 bit khó đoán, suy ra bằng khóa bí mật, DB chỉ lưu hash. `GET /v1/shared-tickets/:token` không cần đăng nhập (`shareScope`), trả Mã QR vé, tên Sự kiện, Hạng vé, số thứ tự Vé và trạng thái; không trả SĐT, email hay tên người mua. Token sai, Vé đã hủy, Sự kiện đã hủy hoặc quá `effective_end_at` → `404` chung.
- **Token (Mason, 11/11/2026, Story 3.8):** token = 16 byte đầu của HMAC-SHA256(khóa con, `share:<ticketId>:<share_version>`), base64url (22 ký tự). Khóa con = HMAC-SHA256(khóa `TICKET_QR_KEYS` phiên bản `tickets.qr_key_version` của Vé, nhãn riêng), tách miền với chữ ký Mã QR vé (AD-16); không thêm biến env. DB lưu `share_token_hash` (SHA-256, unique) và `share_version` (bắt đầu 1); máy chủ tính lại token khi cần. Đường "Tạo lại link" đã gỡ cùng "Vé của tôi"; `share_version` giữ nguyên giá trị. Lộ DB không lộ link. Hệ quả: token buộc vào khóa QR của Vé. Gỡ một phiên bản khóa khỏi `TICKET_QR_KEYS` làm hỏng mọi link chia sẻ của Vé ký bằng khóa đó (route công khai trả `404` chung); ký lại Vé sang khóa mới cũng đổi token, nên link cũ, kể cả trong email đã gửi, không còn khớp. Quy trình xoay khóa (Story 4.7) phải tính cả link chia sẻ.
- **Link web:** `{WEB_ORIGIN}/xem-ve#<token>` (dựng bằng `sharedTicketUrl` của contracts). Token nằm sau `#` nên không tới server web, không vào log web, `Referer` hay ảnh xem trước của ứng dụng chat; trang chạy ở trình duyệt, gọi API không kèm cookie, `noindex`, `referrer: no-referrer`. API vẫn nhận token trong đường dẫn: log request của api che đoạn token.

### AD-30 — Tài khoản Thành viên và Thành viên Sự kiện

- **Binds:** FR-2, FR-4, FR-26; `identity`, `event-access`, `organizer`, `flows`
- **Prevents:** Gán tài khoản của BTC này vào Sự kiện của BTC khác; hai bảng cùng nói về quyền của một người ở một Sự kiện; tài khoản đã xóa vẫn còn quyền ở đâu đó; khóa và xóa mỗi chỗ hiểu một kiểu.
- **Rule:** *(06/12/2026: thay bảng `checkers` và dòng `members` vai `admin`. 09/12/2026: Owner tạo Tài khoản Thành viên, bỏ lời mời qua email và link soát vé chung.)*
  - `event_members(organization_id, event_id, user_id, permissions text[], status active|revoked, assigned_by, revoked_by, revoked_at)`, unique `(event_id, user_id)`: nguồn duy nhất về quyền của một người không phải Owner ở một Sự kiện. `permissions` khác rỗng và chỉ chứa quyền cấp Sự kiện (CHECK). Dòng `revoked` giữ lại; gán lại một tài khoản có dòng `revoked` = khôi phục với tập quyền mới (theo giới hạn của `checkers.manage` ở AD-26). Lệnh gán nhận `username`, tra trong `memberAccountScope`.
  - `event-access` xuất **một** hàm `effectivePermissions(row, event, account, now)` gộp `status`, `accessEndsAt`, ân hạn, `disabled_at` và `deleted_at` (qua read model của `identity`). Guard, `GET /v1/me/memberships`, người nhận thông báo, bộ lọc SSE và danh sách thành viên đều dùng hàm này.
  - Đồng thời: mọi luồng ghi `event_members` và mọi lệnh vòng đời tài khoản nằm ở `flows` (hoặc service `identity` cho lệnh chỉ chạm `users`) và, trong `tx`:
    1. kiểm lại quyền của người thực hiện: Owner qua `organizer.assertOwner(tx, orgId, userId)` (dòng `members` `FOR SHARE`), Thành viên qua `event-access.assertPermission(tx, eventId, userId, perm)` (dòng `event_members` `FOR SHARE`); `acceptOwnershipTransfer` và thu hồi giữ `FOR UPDATE` trên đúng các dòng đó;
    2. khóa tài khoản đích bằng `identity.lockMemberAccount(tx, userId, organizationId, mode)` — `FOR SHARE` khi gán, khôi phục, sửa quyền; `FOR UPDATE` khi vô hiệu hóa, xóa, đặt lại mật khẩu — ném `MEMBER_ACCOUNT_NOT_FOUND` cho tài khoản lạ, khác BTC, không phải `member_account` hay đã xóa;
    3. rồi mới ghi. Thứ tự khóa toàn cục: dòng `organizations` → dòng `member_username_prefixes` → dòng `users` → dòng `event_members`. Có test đồng thời bằng barrier.
  - Vòng đời Tài khoản Thành viên, mọi thao tác cần `members.manage`; không thao tác nào cần xác nhận lại *(11/12/2026: Mason bỏ xác nhận lại theo nhóm ở AD-26)* (thuật ngữ trong code: "vô hiệu hóa" = `disabled_at`, UI gọi "Khóa"; "tạm khóa đăng nhập" = `sign_in_locks`; "khóa" Sự kiện/BTC = `locked_at`):
    - **Tạo** `flows.createMemberAccount`, body `{ name, prefix?, displayName, password }` *(11/12/2026: bỏ `ownerAttested`; trường lạ trong body bị bỏ qua)*, nhận `Idempotency-Key` lưu ở `users.creation_idempotency_key` (unique theo `organization_id`; gửi lại cùng khóa trả tài khoản đã tạo, không trả mật khẩu). Dưới khóa dòng BTC, đếm tối đa `MEMBER_ACCOUNTS_PER_ORG` (200) tài khoản chưa xóa → `409 MEMBER_ACCOUNT_LIMIT`. BTC chưa có tiền tố thì `prefix` bắt buộc; đã có mà gửi khác → `409 USERNAME_PREFIX_LOCKED`; tiền tố thuộc BTC khác (kể cả vỡ unique lúc commit) → `409 USERNAME_PREFIX_TAKEN`; tên đã có → `409 USERNAME_TAKEN`. Giới hạn tần suất tạo theo Owner bằng bộ giới hạn Postgres (AD-31), ngưỡng trong contracts.
    - **Vô hiệu hóa / Mở khóa** (`identity`): đặt / xóa `disabled_at`; dòng `event_members` giữ nguyên. Vô hiệu hóa: session bị `MemberAccountGuard` loại ở request kế tiếp (để web hiện "Tài khoản đã bị khóa. Liên hệ BTC.") và mọi stream bị đóng (AD-17). Mở khóa xóa mọi session còn sót trong cùng transaction, nên session cũ không sống lại.
    - **Đặt lại mật khẩu** (`identity`): ghi mật khẩu mới và xóa mọi session của tài khoản trong cùng transaction.
    - **Gỡ tạm khóa đăng nhập** (`identity`): xóa mọi khóa `sign_in_locks`/`sign_in_attempts` của tài khoản (`username:<tên>` và `user:<id>`); danh sách tài khoản hiện trạng thái tạm khóa.
    - **Xóa** `flows.deleteMemberAccount`: đặt `deleted_at`, xóa mọi session, thu hồi mọi dòng `event_members` qua `flows.revokeEventMember` trong cùng transaction; không hoàn tác. Dòng `users` giữ lại cho tên hiển thị trong lịch sử.
    - Mọi lệnh ở trên phát `access_changed` (AD-17) trong cùng `tx`.
  - Thu hồi đi qua `flows.revokeEventMember(tx, eventId, userId, actor)`: đặt `revoked`. Không có tự rời.
  - Audit: `member_account.created|disabled|enabled|deleted|password_reset|sign_in_unlocked`, `event_member.assigned|permissions_changed|revoked|restored`.
  - Migration hai phiên bản (tương thích ngược theo AD-36):
    - Phiên bản 1: thêm cột `users.kind` (`DEFAULT 'owner_account'`, backfill theo `members`), `username`, `display_name`, `disabled_at`, `deleted_at`, `creation_idempotency_key`, `consent_basis`, bảng `member_username_prefixes`, `events.cancelled_at` (backfill từ audit hủy, không có thì `updated_at`), `event_members.assigned_by`. Code mới bỏ qua dòng `event_members` của người không phải `member_account` trong `effectivePermissions`. Kết nối Sheets do người không phải Owner cấp chuyển `auth_revoked` (`grantor_removed`) bằng một job chạy một lần, không xóa thẳng.
    - Phiên bản 2, khi bản cũ đã thoát hết: xóa dòng `event_members` của người không phải `member_account`, bỏ `event_invitations`, `checker_invites`, `invited_via`, `invited_by`. Chạy được vì staging không có dữ liệu cần giữ `[ASSUMPTION: M11, chờ Mason xác nhận trước khi chạy migration]`.

### AD-31 — Chống trùng request

- **Binds:** FR-12, FR-13, FR-21, FR-27, FR-29, NFR-3; `ordering`, `payment`, `checkin`
- **Prevents:** Mạng chập chờn sinh hai Đơn giữ gấp đôi chỗ; bấm hai lần ra hai thao tác.
- **Rule:** Mọi `POST` tạo tài nguyên hoặc đổi trạng thái từ trình duyệt (tạo Đơn, thao tác Cần xử lý, đánh dấu hoàn tay, check-in tay) nhận header `Idempotency-Key` (UUID do client sinh). Tạo Đơn: `UNIQUE (user_id, idempotency_key)` trên `orders`, với `user_id` là dòng `users` của email người mua (AD-39); request trùng khóa trả Đơn đã có với trạng thái hiện tại và link nếu có. Mỗi người mua (email) tối đa một Đơn `pending` cho mỗi Sự kiện (unique index một phần). Quét dùng `scanId` theo AD-15. Giới hạn tốc độ đếm trong Postgres: tạo Đơn và thử lại link theo email và IP (`ORDER_RATE_LIMITS`), tra tay theo user và IP, gửi báo cáo Sự kiện theo IP *(26/12/2026; code còn đòi đăng nhập và đếm thêm theo tài khoản, E7-3)*. Email không được xác minh nên giới hạn theo email không chặn được bot đổi email; lớp chặn giữ chỗ hàng loạt còn để ngỏ (Deferred, PRD R-16). Thao tác Cần xử lý (Story 4.4) bắt buộc `Idempotency-Key` nhưng không lưu khóa. Chống trùng dựa vào trạng thái mục: gửi lại đúng thao tác cho mục đã ở kết quả đó thì trả trạng thái hiện tại; thao tác không còn hợp lệ thì trả `409`.
- **Ngoại lệ có chủ đích (Story 5.1, 5.6; 09/12/2026):** gán, sửa quyền và thu hồi/khôi phục Thành viên Sự kiện không nhận `Idempotency-Key`; tạo Tài khoản Thành viên thì có (AD-30). Gán lại một tài khoản đã `active` với cùng tập quyền trả trạng thái hiện tại. Thu hồi/khôi phục khi Thành viên đã ở trạng thái đích trả `204`, không ghi gì. Khác tiền lệ 4.4 (bắt buộc header nhưng không lưu): ở đây không đòi header.

### AD-32 — Trạng thái dịch vụ thanh toán ba cấp

- **Binds:** FR-15, FR-20, FR-34, NFR-10; `organizer`, `tingee`, `ordering`, `payment`, `admin`
- **Prevents:** Master hết Token mà mỗi BTC bị gắn cờ riêng, mở lại phải gỡ từng BTC; một tài khoản hỏng làm ngừng bán cả BTC; "Tạm ngừng bán" kẹt mãi vì không ai tắt; Đối soát bù sau khi mở lại dịch vụ không bao giờ chạy.
- **Rule:** *(26/12/2026: thay năm lý do cấp BTC của mô hình key riêng; thiết kế ở `spec-master-merchant-bank-link.md` §5.9.)*
  - `organizer` sở hữu cả ba cờ. Chỉ `tingee` biết mã của Tingee; nơi khác chỉ thấy cấp và lý do.

    | Cấp | Lưu ở | Bật khi `create-link` bị từ chối vì | Ảnh hưởng (chỉ Hạng vé > 0đ) | Tắt |
    | --- | --- | --- | --- | --- |
    | Nền tảng | `platform_payment_state` (một dòng) | Master hết Token (`master_token`), cổng thanh toán của Master không dùng được (`gateway_not_configured`), key Master bị từ chối (`master_key`: 92, 97, 1133) | Mọi BTC | Chỉ Quản trị Tingee. Không có API đọc số dư nên không kiểm trước được: còn lỗi thì lần tạo link kế bật lại |
    | BTC | `organizations.payment_service_*`, lý do duy nhất `tingee_disabled` | Merchant con bị khóa (`MERCHANT_SUSPENDED`) | BTC đó | Job dò `getMerchantServiceStatus(merchantId)` mỗi 5 phút, Owner "Kiểm tra lại", hoặc Quản trị Tingee. Job dò và Owner giành lượt bằng `payment_service_checked_at` (quá 30 giây) |
    | Tài khoản | `payout_accounts.blocked_at`, `blocked_code` | Tingee từ chối VA (`PAYMENT_ACCOUNT_NOT_ALLOWED`) | Sự kiện mà tài khoản áp dụng (AD-6) là tài khoản đó | Owner "Kiểm tra lại" trên dòng tài khoản. Đổi tài khoản của Sự kiện hoặc tài khoản mặc định thì Sự kiện bán lại ngay, cờ của tài khoản cũ giữ nguyên |

  - Chỉ kết quả của `create-link` bật cờ, bằng compare-and-set trong transaction bù của AD-5: Đơn → `expired`, trả chỗ, `payment_link_error = 'sales_paused'`. Cờ đã bật thì giữ mốc bắt đầu. Đối soát bù và job dò không bật cờ.
  - Key Master bị từ chối (92, 97, 1133) bật cờ nền tảng như hai lý do kia, vì khi đó không BTC nào tạo được link *(26/12/2026: Mason chốt, thay cách "chỉ cảnh báo" của kế hoạch đợt 2)*. Mã 1009 (không tìm thấy Merchant) chỉ gửi cảnh báo `tingee_master_key`, Đơn nhận `provider_error`, không bật cờ `[ASSUMPTION: 1009 có thể chỉ do một merchant con; thử UAT rồi mới xếp cấp]`.
  - `[ASSUMPTION: mã 402 tính theo Master, 1033 tính theo merchant con; phải thử UAT trước khi đóng Task 7]` Ánh xạ mã Tingee sang cấp nằm ở đúng một bảng trong `tingee`, nên đổi giả định chỉ sửa một chỗ.
  - Bật cờ nền tảng gửi cảnh báo vận hành đúng một lần cho mỗi lần chuyển từ chạy sang ngừng (NFR-10).
  - Mọi lần bật, tắt ghi audit kèm tên đường; tắt cờ enqueue Đối soát bù trong phạm vi vừa mở lại (AD-8).
  - Tickee chịu phí Token, không lưu và không hiện số dư Token ở đâu; BTC không thấy gì về Token (FR-34).
  - **Hiện trạng code (26/12/2026):** các luật trên là đích, Task 7 của kế hoạch đợt 2 mới làm và phải xong trước Sự kiện thật đầu tiên. Code đang có:
    - Chỉ có cờ cấp BTC, với năm lý do cũ (`token`, `tingee_disabled`, `credential_invalid`, `gateway_permission_missing`, `payout_account_not_allowed`). Bảng và cột của hai cấp kia đã có trong schema nhưng chưa nơi nào ghi.
    - Master hết Token hoặc cổng của Master không dùng được: Đơn vẫn `pending` với `provider_error`, không ngừng bán, không cảnh báo.
    - Lỗi key Master: Đơn `expired` với `sales_paused`, chỉ ghi log, không cảnh báo.
    - Tingee từ chối VA: ngừng cả BTC nếu là tài khoản mặc định; nếu là tài khoản riêng của Sự kiện thì không gắn cờ.
    - Job dò và "Kiểm tra lại" còn dò bằng key riêng của BTC, nên BTC chỉ dùng Bank Link mà bị gắn cờ thì không tự mở lại được; chỉ Quản trị Tingee mở được.

### AD-33 — Read model cho đọc chéo mô-đun

- **Binds:** FR-21, FR-30, FR-31, FR-32, FR-33; `reporting`, `integration`, `admin`, mô-đun sở hữu dữ liệu
- **Prevents:** Dashboard và CSV join thẳng bảng của mô-đun khác, hoặc gọi service gây N+1.
- **Rule:** Mô-đun sở hữu xuất read model chỉ đọc: view SQL `<module>_read_*` (migration của mô-đun đó) hoặc hàm query trong `index.ts`. `reporting`, `integration` và `admin` chỉ đọc dữ liệu mô-đun khác qua read model, không ghi. Đổi cột của bảng không được làm vỡ view mà không sửa view trong cùng migration.
- **Hiện thực (Story 3.11, read model đầu tiên của `reporting`):** chọn hàm query, theo mẫu `ordering.paidBuyerCount`: đổi cột chỉ sửa hàm, và lọc được theo cả `organization_id` (`orgScope`) lẫn `event_id`. `ordering` xuất `eventRevenueOf` (tổng `paid_amount` và số Đơn `paid`, tính cả Đơn 0đ; doanh thu là tiền đã nhận, khớp danh sách hoàn tiền AD-28. Story 3.11 dựng bằng `total_amount`, Story 6.2 đổi; Mason chốt 26/11/2026, E4-5 C1) và `recentOrdersOf` (N Đơn mới nhất mọi trạng thái theo `created_at`, `id` giảm dần, kèm tổng `quantity`; hai câu, không gom dòng của mọi Đơn); `payment` xuất `openReviewsOf(db, orderIds)` (mục `review_items` `open` cũ nhất mỗi Đơn kèm `payment_events.paid_amount`, một câu `DISTINCT ON`). `ordering` không được gọi `payment`, nên `reporting` ghép loại Cần xử lý vào Đơn. Response `EventOverview` không có id nội bộ, email hay SĐT.

### AD-34 — Thông báo trạng thái và điều kiện mở bán

- **Binds:** FR-5, FR-7, FR-15, FR-32, FR-33; `reporting`, `event`
- **Prevents:** Web tự ghép banner từ nhiều endpoint với logic riêng; nút "Mở bán" và backend xét điều kiện khác nhau.
- **Rule:** `reporting.notices(scope)` là nguồn duy nhất cho `status-banner`, trả `[{code, severity, blocking, dismissible, scope: org|event, permissions, data, version}]`; enum `code` và thứ tự ưu tiên khai báo trong `packages/contracts`, web chỉ ánh xạ `code` sang nội dung. `event.publishReadiness(eventId)` trả `[{code, satisfied}]` cho các điều kiện **chặn mở bán** (chính sách hoàn vé, có ít nhất một Hạng vé, Sự kiện chưa kết thúc, BTC không bị khóa; với Hạng vé > 0đ: có tài khoản nhận tiền đang liên kết, giá ≥ 2.000đ); lệnh mở bán gọi lại đúng hàm này. Trạng thái dịch vụ thanh toán (cả ba cấp, AD-32) và khóa Sự kiện chỉ làm "Tạm ngừng bán" sau khi đã mở bán (AD-21), không chặn mở bán. Mỗi cấp của AD-32 có mã thông báo riêng (Task 7, hiện mới có cấp BTC); thông báo cấp nền tảng hiện cho Owner, không có nút hành động và không nhắc Token.

### AD-35 — Bản chụp dữ liệu trên Đơn và Vé

- **Binds:** FR-8, FR-9, FR-12, FR-27, FR-29, FR-31, NFR-8; `ordering`, `ticketing`
- **Prevents:** Đổi giá làm IPN đúng bị xếp nhầm vào lệch tiền; người dùng sửa hồ sơ làm lệch dữ liệu BTC đã có; tra cứu SĐT trên toàn hệ thống.
- **Rule:** TX1 ghi bất biến: `order_items.unit_price`, `orders.total_amount`, tên, SĐT (E.164), email, giới tính, tuổi người mua, và câu trả lời form kèm nhãn câu hỏi lúc đặt. `orders.payout_account_id` chụp lúc tạo link (tài khoản áp dụng theo AD-6), nên đổi tài khoản của Sự kiện, đổi mặc định hay hủy liên kết không ảnh hưởng Đơn đang mở. Tài khoản nhận tiền không xóa: hủy liên kết là gỡ mềm (`retired_at`), liên kết lại tạo dòng mới, dòng cũ không bao giờ sống lại. `orders.paid_amount` và `paid_at` (thời điểm Tingee báo) ghi khi tiền về. `markPaid` ghi lên mỗi Vé: `seq` (1..N, `UNIQUE (order_id, seq)`), `order_ticket_count`, `holder_name`, `ticket_type_name`, `order_code`, `issued_at`. Màn BTC, CSV, Sheets, kết quả quét và tra tay chỉ đọc bản chụp này, trong `orgScope` và `event_id`. Tra tay khớp **đầy đủ** sau chuẩn hóa (E.164, email chữ thường), trả `{ticketId, holderName, ticketTypeName, seq, count, checkedIn}`, không log giá trị đã tra.

### AD-36 — Vận hành: CI/CD, topology, job, sao lưu, secret

- **Binds:** NFR-4, NFR-5, NFR-6, NFR-10; vận hành
- **Prevents:** Mỗi story tự dựng pipeline một kiểu; deploy làm mất IPN hay SSE; không khôi phục được khi cần.
- **Rule:**
  - CI: GitHub Actions trên mỗi PR chạy typecheck, dependency-cruiser (AD-10), Vitest với Postgres thật, bộ test cách ly (AD-13), Playwright với Tingee fake. Image gắn tag theo commit SHA. Staging tự deploy từ `main`; production deploy thủ công theo tag. Migration chạy bằng vai `migrate` của cùng image, trước khi đổi phiên bản `api`/`worker`, và luôn tương thích ngược. Vai `migrate` giữ khóa advisory cấp session `tickee:migrate` suốt migration Drizzle, schema `pgboss` và cấp quyền; lượt chạy song song chờ chứ không bỏ qua. `MIGRATION_DATABASE_URL` phải là kết nối thẳng hoặc qua pooler chế độ session. Khóa không sắp thứ tự deploy giữa hai phiên bản, nên pipeline phải chặn deploy chồng nhau.
  - Topology tối thiểu: ≥ 2 instance `api` sau load balancer, ≥ 1 instance `worker`. `/healthz` (liveness), `/readyz` (DB và `LISTEN`). Nhận `SIGTERM`: ngừng nhận SSE mới, đóng SSE đang mở, `boss.stop({ graceful })`.
  - Sao lưu: RPO ≤ 5 phút, RTO ≤ 1 giờ, giữ 14 ngày, diễn tập khôi phục trước Sự kiện thật đầu tiên.
  - Secret tiêm từ secret store của nền tảng; tên và danh sách biến cố định trong schema Zod của `config`. Hai role DB: `tickee_migrator` (DDL), `tickee_app` (DML). drizzle-kit bỏ qua schema `pgboss`.
  - Môi trường `local`, `staging`, `production` mỗi nơi một `TINGEE_BASE_URL` (fake/UAT/PROD) và một bộ key Master riêng (`TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`) trong secret store. Cấu hình một lần trên portal Tingee của Master từng môi trường, làm tay ngoài code: cổng thanh toán, URL webhook trỏ về địa chỉ IPN chung, quyền "Bank" và "Xác thực webhook" cho key. `local` không nhận IPN thật, dùng Tingee fake. Test hợp đồng với Tingee UAT chạy ở staging bằng key Master UAT.

### AD-37 — Trang Sự kiện công khai khi đông người

- **Binds:** FR-10, NFR-1, NFR-3; `apps/web`, `ordering`
- **Prevents:** Cache cả trang làm sai "Còn N vé"; 5.000 lượt xem cùng lúc đều đánh vào DB.
- **Rule:** Phần nội dung tĩnh SSR có cache (revalidate 30 giây, revalidate ngay khi BTC sửa Sự kiện). Số chỗ và trạng thái bán lấy từ `GET /v1/events/:slug/availability` (gọi `sellability`, cache tối đa 2 giây), gọi lúc tải trang và khi `visibilitychange`. Tạo Đơn luôn kiểm lại trong TX1.

### AD-38 — Merchant con và liên kết tài khoản nhận tiền

- **Binds:** FR-1, FR-4, FR-5, NFR-7, NFR-11; `organizer`, `payment`, `flows`, `admin`
- **Prevents:** BTC trỏ tới merchant có sẵn của người khác vì nhập SĐT của họ; một BTC nhận tiền vào VA của merchant khác; hai nguồn báo liên kết (trình duyệt, webhook) kích hoạt theo hai luật.
- **Rule:** *(02/12/2026, có trong code từ PR #134; ghi vào spine 26/12/2026.)*
  - Mỗi BTC tối đa một merchant con. `tingee_merchant_state`: `none` | `ready` | `conflict`; `tingee_merchant_id` có khi và chỉ khi `ready` và unique toàn hệ thống; SĐT liên hệ unique giữa các BTC `ready`. `ready` là trạng thái cuối: `tingee_merchant_id` không bao giờ đổi sau đó, vì IPN của Đơn đang mở mang mã cũ (AD-7); đổi SĐT khi đã `ready` chỉ đổi số trong Tickee. Merchant chờ duyệt lưu ở `tingee_conflict_merchant_id`, chỉ có khi `conflict`. Chỉ `organizer` ghi các cột này.
  - `MerchantProvisioner` của `organizer` là đường duy nhất tạo merchant con (đăng ký gọi qua cổng `ensureMerchant`): chạy sau khi commit đăng ký, khi Owner mở lại trang Tài khoản nhận tiền và khi đổi SĐT, luôn chỉ với BTC chưa `ready` (đổi SĐT thì bỏ merchant đang chờ, về `none` rồi mở lại theo số mới). Tingee lỗi hay chậm không làm hỏng đăng ký. Gọi Tingee ngoài transaction, ghi kết quả trong một transaction ngắn dưới khóa BTC.
  - Tingee trả merchant có sẵn khi SĐT đã tồn tại. Chỉ chuyển `ready` khi có bằng chứng merchant là của BTC (merchant BTC từng sở hữu, `code` khớp, hoặc vừa được tạo theo `creationTime` và đúng tên). Còn lại là `conflict`: cảnh báo `merchant_conflict`, BTC chưa liên kết được; thoát bằng cách Owner đổi SĐT hoặc Quản trị Tingee xác nhận *(26/12/2026: mới có API, chưa có màn ở `/admin`)*. Không bao giờ tự chuyển `ready`.
  - Liên kết: Owner mở phiên (`link-session`), SDK của Tingee chạy ở trình duyệt. Kết quả từ SDK (`sync`) và webhook Bank Link (AD-7) đều đi qua `organizer.activateLinkedAccount`, hàm này đọc lại danh sách tài khoản từ Tingee theo đúng `merchantId` của BTC; dữ liệu từ trình duyệt và `metadata` chỉ là gợi ý. VA không có trong danh sách `active` thì không kích hoạt gì. Chạy lặp hay đồng thời vẫn ra một dòng và một email. Chỉ thao tác của Owner mới liên kết lại một VA đã hủy: webhook mang thời điểm sự kiện, VA có `retired_at` từ thời điểm đó trở đi thì không kích hoạt; `sync` không kèm số VA chỉ nhận VA mà BTC chưa từng có. `[ASSUMPTION: Tingee giữ timestamp cũ khi gửi lại webhook, chưa thử UAT]`
  - Tài khoản đầu tiên thành mặc định. Hủy tài khoản mặc định thì tài khoản liên kết sớm nhất còn lại lên thay. Đổi tài khoản không bao giờ sửa Đơn đã có link (AD-35).
  - Không đọc, không lưu số dư tài khoản. Chỉ lưu 4 số cuối. VA có thể chứa chữ cái, không kiểm bằng mẫu toàn số.

### AD-39 — Người mua không có phiên đăng nhập

- **Binds:** FR-3, FR-11, FR-12, FR-16, FR-18, FR-22, NFR-8; `ordering`, `identity`, `apps/web`
- **Prevents:** Mỗi màn tự nhận diện người mua một kiểu (session, email, mã Đơn); mã Đơn đủ để mở Đơn của người khác; lộ email nào đã từng mua Vé.
- **Rule:** *(01/12/2026, có trong code từ PR #132; ghi vào spine 26/12/2026.)*
  - Mọi route mua Vé và Trang Đơn là `@Public()` và bỏ qua session kể cả khi có: Owner đang đăng nhập mua Vé cũng được xử lý như mọi người mua.
  - Người mua được nhận diện bằng email đã chuẩn hóa ở form. Trước TX1, `ordering` gọi `identity.findOrCreateUserByEmail` lấy `users.id` của email đó (dòng mới có `kind = 'buyer_record'`: không mật khẩu, không session). `orders.user_id` là khóa cho mọi giới hạn theo người mua: một Đơn `pending` mỗi Sự kiện, tổng Vé miễn phí, tốc độ tạo Đơn (AD-31). Response không bao giờ cho biết email đã có tài khoản hay chưa. Ngoại lệ đã chấp nhận *(Mason, 26/12/2026)*: `PENDING_ORDER_EXISTS` (kèm mã Đơn) và `FREE_TICKET_LIMIT_REACHED` cho biết email đó đang có Đơn hoặc đã đủ Vé ở đúng Sự kiện này; `details` không bao giờ chứa mã truy cập Đơn.
  - Email người mua không được xác minh. Không quyền nào được cấp chỉ vì "đúng email": không route công khai nào trả Đơn hay Vé theo email hoặc SĐT.
  - Mã truy cập Đơn: `orders.access_token` 128 bit ngẫu nhiên, base64url, sinh trong TX1. Trang Đơn `/orders/:code?k=<mã>` và mọi route của nó (AD-13) so mã bằng `timingSafeEqual`; thiếu, sai, hoặc Đơn không có mã → cùng một `404 ORDER_NOT_FOUND`. Mọi response `no-store`; `GET /v1/orders/:code` thêm `referrer-policy: no-referrer`; mã không vào log. Mọi link tới Trang Đơn dựng bằng `orderPath(code, accessToken)`: `returnUrl` và link trong email bắt buộc có mã *(26/12/2026: `returnUrl` đã theo; email báo từ chối Đơn `order_rejected` còn thiếu mã, chưa sửa)*.
  - Vé kèm Mã QR vé được trả trên Trang Đơn đúng một lần: lần đọc đầu tiên khi Đơn `paid` giành lượt bằng compare-and-set trên `orders.tickets_shown_at` (Đơn 0đ: chính response tạo Đơn); các lần sau chỉ trả trạng thái kèm `ticketsShown = true`, phân biệt "đã hiện rồi" với "chưa có Vé". Web giữ Vé đã nhận trong bộ nhớ của trang và không ghi đè bằng response không có Vé (hook AD-17 còn tải lại nhiều lần). Chỉ trình duyệt gọi route này; server web không đọc Đơn. Từ đó Mã QR vé chỉ còn trong email Vé (FR-23).

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Thuật ngữ trong code | Tài khoản Tickee = `user` (`owner_account`); người mua = `buyer_record`; Merchant con = `merchant`; tài khoản nhận tiền = `payout_account`; Trang Đơn = `/orders/:code`; BTC = `organization`; Owner = `member.role` `owner`; Thành viên Sự kiện = `event_member`; CTV = `event_member` chỉ có bộ quyền `scanner`; Sự kiện = `event`; Hạng vé = `ticket_type`; Đơn = `order`; dòng Đơn = `order_item`; Vé = `ticket`; Giữ chỗ = `hold`; Cần xử lý = `review_item`; Đối soát bù = `reconciliation`; Quản trị Tingee = `platform_admin` |
| Loại `review_item` | `amount_mismatch`, `orphan` (lý do `event_ended`, `event_locked`, `sold_out`), `event_cancelled`, `duplicate_payment`, `unmatched` |
| Đặt tên | Bảng và cột `snake_case`, tên bảng số nhiều; TypeScript `camelCase`; thư mục mô-đun `kebab-case`; mã lỗi miền `UPPER_SNAKE` khai báo trong `packages/contracts`; queue `<module xử lý>.<action>` (`platform.<action>` cho job của shared kernel, AD-10); action audit `<loại đối tượng>.<động từ quá khứ>` (AD-18); topic realtime theo AD-17 |
| ID | Khóa chính UUIDv7 (`uuidv7()` của PG 18, Better Auth cấu hình sinh UUIDv7); mã Đơn theo AD-20 |
| Tiền | `bigint` theo đồng, không dùng số thực; tổng tiền chỉ tính ở server, từ bản chụp (AD-35) |
| Thời gian | Lưu `timestamptz` (UTC); tính theo lịch với `Asia/Ho_Chi_Minh`; API trả ISO 8601 có offset; response có hạn chót kèm `serverNow` |
| API | REST JSON dưới `/v1`; request/response là schema Zod trong `packages/contracts`, dùng chung web và api; lỗi `{ "error": { "code", "message", "details" } }`; phân trang `cursor` + `limit`; header `x-request-id`, `Idempotency-Key` (AD-31) |
| Trạng thái cho người mua | Schema `BuyerOrderView` với `buyerStatus` tính ở máy chủ: `pending` trước `expires_at` → `awaiting_payment`, từ `expires_at` → `confirming`; `expired` → `expired`; Sự kiện đã hủy và Đơn `paid`/`review`/`cancelled`/`refunded` → `event_cancelled`; còn lại `paid` → `paid`, `review` → `under_review`, `cancelled`/`refunded` → `cancelled_by_organizer`. Vé chỉ có khi `paid`, là lần đọc đầu tiên (AD-39) và Sự kiện chưa kết thúc (`event.ended` theo đồng hồ DB, AD-14; Sự kiện đã kết thúc thì máy chủ không ký Mã QR vé, không trả Vé); kèm `organizer` (tên, SĐT, email liên hệ BTC). Web nhận cả giá trị lạ (hiện trạng thái an toàn + liên hệ BTC). Không lộ loại Cần xử lý hay số tiền lệch |
| Transaction | `db.transaction(async (tx) => …)`; service nhận `tx`; mức cô lập READ COMMITTED, an toàn đồng thời dựa vào UPDATE có điều kiện và khóa dòng có thứ tự (không dựa SERIALIZABLE) |
| Web | Route groups `(public)`, `(buyer)`, `(dashboard)`, `(checkin)`, `(admin)`; API client typed sinh từ `packages/contracts`; TanStack Query phía client; một hook `useLiveResource` cho SSE, `visibilitychange` và polling (AD-17); UI dùng shadcn/ui trên Tailwind theo DESIGN.md |
| Thông báo | Danh mục trong `packages/contracts`: loại, sự kiện kích hoạt, người nhận, kênh, khóa chống gửi lặp (vd. mất quyền ghi Google Sheet: Owner, email + banner, khóa `(kết nối, auth_revoked_at)`) |
| Cấu hình và secret | Biến môi trường kiểm bằng Zod khi khởi động; secret không nằm trong repo; khóa mã hóa và khóa ký có phiên bản |
| Log | pino JSON (`nestjs-pino`), kèm `requestId`, `organizationId`, mã Đơn; che SĐT/email; không log secret hay chữ ký |
| Giám sát | OpenTelemetry cho trace và metrics; cảnh báo khi IPN lỗi, tỉ lệ phát Vé giảm bất thường, hàng đợi pg-boss ùn hoặc có dead-letter, Đơn `pending` quá hạn chưa xác nhận, p95 tạo link > 2 giây |
| Đo lường sản phẩm | Cột thời gian bắt buộc: `orders.created_at`, `paid_at`, `tickets.issued_at`; bảng `checkout_funnel_events` không PII (`buy_clicked`, `order_created`, `paid`; `login_completed` chỉ còn cho dữ liệu trước 01/12/2026) để đo SM-2, SM-3, SM-C3 |
| Kiểm thử | Vitest với Postgres thật (container); Playwright E2E, gồm thanh toán khi tab ở nền và quét khi mất phản hồi; bộ test cách ly BTC; test hợp đồng với Tingee UAT ở staging |

## Stack

| Name | Version |
| --- | --- |
| Node.js | 26 (Active LTS; ≥ 26.12.1) |
| pnpm | 12.15.0 (cài riêng, Node 25+ không kèm Corepack) |
| Turborepo | 2.11.10 |
| TypeScript | 6.0.3 |
| Next.js | 16.4.6 |
| React | 19.3.1 |
| Tailwind CSS | 4.3.3 |
| TanStack Query | 5.105.0 |
| NestJS (`@nestjs/core`, `@nestjs/platform-express`) | 12.3.2 |
| Zod | 4.6.7 |
| PostgreSQL | 18.6 |
| Drizzle ORM | 0.45.4 |
| drizzle-kit | 0.31.11 |
| node-postgres (`pg`) | 8.23.1 |
| pg-boss | 12.38.0 |
| Better Auth | 1.7.14 |
| `@thallesp/nestjs-better-auth` | 2.8.0 |
| pino / `nestjs-pino` | 10.4.0 / 5.3.1 |
| OpenTelemetry (`@opentelemetry/api` / `sdk-node`) | 1.10.0 / 0.300.0 |
| Google Sheets API (REST, gọi bằng `fetch` qua `google-client.ts`; không dùng `@googleapis/sheets`, Story 6.4) | v4 |
| `@aws-sdk/client-s3` | 3.1158.0 |
| nodemailer | 10.2.1 |
| dependency-cruiser | 18.7.0 |
| Vitest | 5.0.5 |
| Playwright | 1.64.1 |
| Tingee Open API (Master Merchant, Bank Link, Payment Gateway, Tài khoản & Định danh (get-va-paging), Webhook) | v1 |
| Tingee Bank Link SDK (thẻ script, địa chỉ suy từ `TINGEE_BASE_URL`) | không đánh phiên bản |

## Structural Seed

```text
tickee/
  apps/
    web/                    # Next.js: (landing), (public) trang Sự kiện, (buyer) mua Vé + /orders/:code,
                            # (dashboard) BTC, (checkin) màn quét, (admin) Quản trị Tingee
    api/
      src/
        modules/            # identity, organizer, event, ordering, payment, ticketing,
                            # event-access, checkin, reporting, integration, admin, tingee
        flows/              # luồng ghi nhiều mô-đun (AD-25)
        platform/           # db + tx, access (AccessResolver, guard), audit, jobs, realtime, config, logging
        main.ts             # vai chạy theo env: api | worker | migrate
      drizzle/              # migration
      test/tingee-fake/     # Tingee giả lập cho test và local
  packages/
    contracts/              # schema Zod, mã lỗi, quyền, topic, queue, notices, thông báo, cột PII
  docker-compose.yml        # local: Postgres 18, Mailpit
```

Container và tích hợp ngoài:

```mermaid
flowchart LR
  browser["Trình duyệt: người mua / BTC / CTV"] --> web["web (Next.js)"]
  browser -->|"REST /v1 + SSE"| apiRole["api (NestJS)"]
  browser -->|"upload presigned"| s3["Object storage (S3)"]
  browser -->|"redirect thanh toán"| gateway["Tingee Payment Gateway"]
  browser -->|"SDK Bank Link"| bankLink["Tingee Bank Link"]
  web -->|"REST /v1"| apiRole
  web --> s3
  gateway -->|"IPN"| apiRole
  bankLink -->|"webhook bank-link"| apiRole
  apiRole --> pg[("PostgreSQL 18")]
  apiRole -->|"key Master: tạo merchant con, phiên Bank Link, đọc tài khoản, tạo link"| tingeeApi["Tingee Open API"]
  apiRole --> google["Google OAuth"]
  worker["worker (NestJS)"] --> pg
  worker -->|"tra trạng thái, dò dịch vụ"| tingeeApi
  worker -->|"SMTP"| email["Nhà cung cấp email"]
  worker --> sheets["Google Sheets API"]
  worker --> google
```

Môi trường:

| Môi trường | Tingee | Ghi chú |
| --- | --- | --- |
| `local` | Tingee fake (UAT khi cần thử tay) | docker compose: Postgres 18, Mailpit |
| `staging` | UAT (`https://uat-open-api.tingee.vn`) | Tự deploy từ `main`; test hợp đồng Tingee, kiểm thử tải NFR-3 |
| `production` | PROD (`https://open-api.tingee.vn`) | Deploy thủ công theo tag; migration chạy trước, tương thích ngược |

Thực thể chính:

```mermaid
erDiagram
  USER ||--o{ MEMBER : "là Owner"
  ORGANIZATION ||--o{ MEMBER : "có"
  ORGANIZATION ||--o{ USER : "tạo Tài khoản Thành viên"
  ORGANIZATION ||--o{ PAYOUT_ACCOUNT : "liên kết"
  PAYOUT_ACCOUNT |o--o{ EVENT : "nhận tiền cho"
  PAYOUT_ACCOUNT |o--o{ ORDER : "chụp lúc tạo link"
  ORGANIZATION ||--o{ EVENT : "tổ chức"
  EVENT ||--o{ TICKET_TYPE : "có"
  TICKET_TYPE ||--|| TICKET_TYPE_INVENTORY : "tồn kho"
  EVENT ||--o{ EVENT_MEMBER : "giao cho"
  USER ||--o{ EVENT_MEMBER : "là"
  USER ||--o{ ORDER : "đặt (theo email)"
  EVENT ||--o{ ORDER : "nhận"
  ORDER ||--|{ ORDER_ITEM : "gồm"
  ORDER_ITEM }o--|| TICKET_TYPE : "thuộc"
  ORDER ||--o{ TICKET : "phát"
  ORDER ||--o{ PAYMENT_EVENT : "nhận"
  ORDER |o--o{ REVIEW_ITEM : "cần xử lý"
  EVENT ||--o| SHEET_CONNECTION : "đồng bộ"
  USER ||--o{ AUDIT_EVENT : "thực hiện"
```

## Capability → Architecture Map

| Capability / Area | Lives in | Governed by |
| --- | --- | --- |
| Tài khoản, đăng nhập, xóa tài khoản (FR-1, FR-38) | `identity`, `ordering`, `flows` | AD-19, AD-24, AD-26 |
| Mua Vé không đăng nhập, Trang Đơn (FR-3) | `ordering`, `identity`, `apps/web` | AD-13, AD-31, AD-39 |
| BTC, Thành viên Sự kiện, phân quyền (FR-2, FR-4) | `organizer`, `event-access`, `platform`, `flows` | AD-13, AD-18, AD-26, AD-30 |
| Merchant con, liên kết ngân hàng, chọn tài khoản nhận tiền (FR-5); KYC trước khi mở công khai (FR-6, Deferred) | `organizer`, `tingee`, `flows` | AD-5, AD-6, AD-9, AD-34, AD-38 |
| Sự kiện, Hạng vé, form, trang công khai, miễn phí (FR-7–FR-11) | `event`, `ordering`, `flows`, `apps/web` | AD-2, AD-14, AD-25, AD-27, AD-34, AD-37 |
| Checkout, Giữ chỗ, hết hạn (FR-12–FR-14) | `ordering` | AD-2, AD-3, AD-4, AD-5, AD-20, AD-31, AD-35 |
| Tạm ngừng bán ba cấp, theo dõi Token của Tickee (FR-15, FR-34) | `organizer`, `tingee`, `admin` | AD-9, AD-21, AD-32 |
| Thanh toán qua Gateway, màn Thành công (FR-16–FR-18) | `ordering`, `apps/web` | AD-4, AD-6, AD-17 |
| IPN, Đối soát bù, Cần xử lý (FR-19–FR-21) | `payment` | AD-1, AD-3, AD-7, AD-8, AD-38 |
| Vé, Mã QR vé trên Trang Đơn, email Vé (FR-22–FR-24) | `ticketing`, `ordering` (email Vé), `apps/web` | AD-1, AD-12, AD-14, AD-16, AD-29, AD-35, AD-39 |
| Check-in, CTV, tra tay, thời gian thực (FR-26–FR-30) | `checkin`, `event-access`, `ticketing` | AD-14, AD-15, AD-17, AD-30, AD-35 |
| Dashboard, CSV, Sheets (FR-31, FR-32) | `reporting`, `integration` | AD-23, AD-33, AD-34 |
| Hủy Sự kiện, danh sách hoàn tiền (FR-33) | `flows`, `reporting` | AD-27, AD-28 |
| Báo cáo vi phạm, khóa, hủy Sự kiện bị khóa (FR-35) | `admin`, `flows` | AD-18, AD-26, AD-27, AD-28, AD-31 |

## Deferred

| Hạng mục | Lý do chưa chốt | Xem lại khi |
| --- | --- | --- |
| Nhà cung cấp hạ tầng, email, backend giám sát | Chờ ý kiến pháp chế về NĐ 53/2022 (lưu dữ liệu tại Việt Nam). Tiêu chí bắt buộc: AD-22 và AD-36 (PITR, failover, kết nối session, ≥ 2 instance api, RPO/RTO) | Trước Sự kiện thật đầu tiên (Epic 9 đã đóng không làm) |
| Phòng chờ (NFR-3) | Chờ Câu hỏi mở #5 của PRD; tạm có giới hạn tốc độ (AD-31) và cache trang (AD-37) | Kiểm thử tải ở staging không đạt, hoặc có Sự kiện dự kiến > 5.000 người cùng mua |
| Row Level Security của Postgres | AD-13 + AD-26 đủ cho MVP; RLS là lớp phòng thủ thêm | Bộ test cách ly phát hiện lỗi |
| Thời hạn lưu dữ liệu người mua | Chờ pháp chế (PRD Câu hỏi mở #8) | Trước Sự kiện thật đầu tiên |
| Xem Vé khi mất mạng (UX OQ #13) | Email Vé nhúng sẵn ảnh Mã QR nên xem được trong ứng dụng thư đã tải; chưa cần gì thêm cho MVP | Phản hồi từ các Sự kiện thật đầu tiên |
| Chống bot giữ chỗ hàng loạt (PRD R-16, E4-6) | Email không xác minh nên giới hạn theo email không đủ; giới hạn IP phải nới cho người mua chung Wi-Fi (AD-31, AD-39) | Trước Sự kiện thật đầu tiên |
| Đơn mất IPN khi chưa có API tra trạng thái (AD-8, PRD R-3) | Chờ Tingee; chưa chọn cách bù bằng tay hay bằng nguồn khác | Trước Sự kiện thật đầu tiên |
| Xoay key Master không gián đoạn (AD-7, AD-9, PRD R-11) | Hiện chỉ nhận một secret: đổi key thì IPN ký bằng secret cũ bị từ chối cho tới lần Tingee gửi lại | Trước Sự kiện thật đầu tiên, hoặc khi nghi lộ key |
| KYC cho BTC (FR-6) | Quy trình chưa đặc tả trong PRD; chờ nghĩa vụ theo hợp đồng Master Merchant | Trước khi mở công khai |
| Gửi lại email Vé, sửa email sai (PRD Câu hỏi mở #13) | Chưa chốt có làm hay không; MVP dựa vào check-in tay ở cổng (FR-29) | Mason chốt Câu hỏi mở #13 |
| Check-in offline, app native, Zalo ZNS, OTP qua SĐT | Ngoài phạm vi MVP | Bản sau MVP |

## Open Questions

Câu hỏi cho Tingee (PRD Câu hỏi mở #3 giữ danh sách phía sản phẩm; quy tắc hiện tại an toàn cả khi câu trả lời là "không", trừ câu về mã 402 và 1033):

- Gọi `create-link` lần nữa với cùng `orderId` thì sao (trả link cũ, báo trùng, hay tạo link mới)? Nếu trả link cũ, AD-5 có thể cho thử lại cùng Đơn cả khi timeout.
- Tên endpoint và field của API tra trạng thái đơn Gateway theo `orderId` (AD-8); `providerTransactionCode` có ổn định giữa các lần retry và trùng với kết quả tra trạng thái không (AD-7)?
- Có API hủy link Gateway không (dùng khi hủy Sự kiện, AD-28)?
- Có API đọc số dư Token của Master không? Mã 402 và 1033 dưới Master tính theo merchant con hay theo Master (AD-32)? Đoán sai thì một BTC làm ngừng bán cả nền tảng, hoặc mỗi BTC bị gắn cờ riêng; phải thử UAT trước khi đóng Task 7.
- Trang Gateway hiển thị tên người nhận nào (tên BTC hay tên chủ tài khoản)? Ảnh hưởng `recipient-trust-block` của UX.
- Với Gateway, còn cần chặn VietinBank không (Gateway tự khớp, nhưng VietinBank không trả nội dung chuyển khoản)?
- IPN Gateway có gửi JSON đã minify đúng như chuỗi được ký không? Kiểm bằng test hợp đồng ở staging.
- ~~VA vừa liên kết qua Bank Link có phải thêm tay vào "Tài khoản cho phép thanh toán" không?~~ Không cần (thử UAT 04/12/2026).
- Key Master có giới hạn quyền được không (không cho Chi hộ, không cho xóa merchant)? Lộ key Master là lộ mọi BTC (PRD R-11).
- Tạo merchant con có gửi SMS hay email tới SĐT của BTC không? Nghĩa vụ KYC của Tickee với merchant con là gì (FR-6)?

Câu hỏi sản phẩm (PM/UX):

- Doanh thu trên dashboard sau khi hủy Sự kiện tính thế nào; có cho bỏ đánh dấu "Đã hoàn tay" không (UX OQ #8)?
- BTC bị khóa còn được làm gì (UX OQ #9; mặc định hiện tại: xem Đơn, check-in, xuất CSV, không tạo hay mở bán Sự kiện)?
- Giới hạn Vé có phí cho mỗi người mua (email) trong một Sự kiện (PRD Câu hỏi mở #2); giới hạn Vé/Đơn mặc định 10 đã có ở `event`, tổng Vé miễn phí mỗi người mua đã chặn theo giới hạn này (FR-11).
- Liên kết tài khoản nhận tiền có cần xác nhận lại bằng mật khẩu không (PRD Câu hỏi mở #14, AD-26)?
- ~~Vé đã phát của Sự kiện bị khóa (PRD Câu hỏi mở #7)~~ — Đã chốt (12/12/2026): vẫn hợp lệ; Sự kiện lừa đảo thì Quản trị Tingee hủy (AD-28).
- ~~Owner giữ nhiều BTC đổi SĐT liên hệ có phải nhập lại mật khẩu không~~ — Đã chốt (26/12/2026): không cần (PRD FR-1, AD-26).
- ~~Gõ email của người khác ở Checkout cho biết email đó đang có Đơn~~ — Đã chốt (26/12/2026): chấp nhận (PRD FR-3, AD-39).
- ~~Yêu cầu xóa dữ liệu khi còn Đơn chờ hoàn tiền~~ — Đã chốt (26/12/2026): vẫn xóa, giữ email và SĐT trên Đơn đó tới khi hoàn xong (PRD FR-38, AD-24).
- ~~Key Master lỗi có ngừng bán không~~ — Đã chốt (26/12/2026): bật cờ nền tảng, lý do `master_key` (AD-32).
- Xóa tài khoản: xác nhận với pháp chế rằng ẩn danh hóa và giữ Vé hợp lệ theo mã là đủ (AD-24).

Cập nhật tài liệu nguồn — **đã làm xong ngày 09/11/2026** (`sprint-change-proposal-2026-11-09-doi-chieu-spec.md`, retro Epic 2 E2-4). Danh sách gốc giữ lại để truy vết:

- **PRD:** §3 (mã Đơn ≠ `billId`; Giữ chỗ và QR thanh toán chuyển sang link Gateway; Token khả dụng do Tingee lo), §6 (QR động/tĩnh, Deep Link → Payment Gateway), FR-5 (không cho chọn tài khoản VietinBank), FR-14 (nhả chỗ theo xác nhận Tingee hoặc trần cứng), FR-15 (phát hiện tạm ngừng khi tạo link thay vì tính Token trước), FR-16/FR-17 (Gateway), FR-21 (loại `review_item` mới), FR-22 (link chia sẻ có token), NFR-1 ("tạo link" thay cho "tạo QR"), SM-2 (bỏ tách QR động/tĩnh), giá Hạng vé có phí tối thiểu 2.000đ.
- **UX:** bỏ `payment-qr-card` và luồng chọn app ngân hàng; thêm màn xác nhận rồi redirect sang Gateway; trạng thái "Đang xác nhận thanh toán"; màn đăng ký và step-up TOTP; trường liên hệ BTC; ví dụ mã Đơn 10 ký tự (`TK8F3Q2AXM`). Danh sách chi tiết ở `reviews/reconcile-ux.md`.
- Merge nhánh `docs/ux-tickee-mvp` vào `main` trước khi chia Epic.
