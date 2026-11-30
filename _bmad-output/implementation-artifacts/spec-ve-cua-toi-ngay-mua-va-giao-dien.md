---
title: 'Vé của tôi: ngày mua đúng và giao diện theo Đơn, tab Sắp diễn ra / Đã kết thúc'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'a3524afed19872fe55e290204f5fd5a8360fe209'
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-10-27/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** "Vé của tôi" (`/tickets`) in mỗi Vé một thẻ với ngày-giờ bắt đầu Sự kiện không có nhãn, nên Người mua đọc nhầm là ngày mua. Vd. 5 Vé mua ngày 30/11/2026 đều hiện "Thứ tư, 25/11/2026 · 09:48", vì Sự kiện "TESST" chạy từ 25/11 tới 02/12. Ngày mua không có ở đâu trong danh sách. Vé cùng một Đơn lặp lại nguyên thẻ, ba nhóm xếp chồng khó quét.

**Approach:** API trả thêm thời điểm mua (Đơn 0đ hay có phí) cho mỗi Vé, và giờ kết thúc của Sự kiện. Web dựng lại trang theo kiểu TicketBox: tab "Sắp diễn ra" / "Đã kết thúc"; mỗi Đơn một thẻ gồm ô lịch (ngày bắt đầu), khoảng giờ Sự kiện có icon, địa điểm, "Mã Đơn · Mua lúc …" và các dòng Vé bên trong (mỗi dòng mở Chi tiết Vé).

## Boundaries & Constraints

**Always:**
- Danh sách không bao giờ có Mã QR vé hay token link chia sẻ.
- Mọi ngày-giờ theo giờ Việt Nam qua helper của `@tickee/contracts` (`formatEventTimeRange`, `formatVnDateTime`, `formatVnDate`), không dùng `Intl`.
- "Đang diễn ra" tính theo `MyTicketsView.serverNow` (đồng hồ máy chủ), không theo đồng hồ máy.
- Contract chỉ thêm trường, không đổi hay bỏ trường có sẵn. `order-card`, realtime (`useLiveResource`, `orderCodesOf`, polling) giữ nguyên hành vi.
- Mỗi dòng Vé là link tới `myTicketPath(id)`, giữ `data-slot="ticket-row"`; badge Hợp lệ / Đã check-in / Đã hủy dùng `TICKET_STATUS_BADGE`.
- Dòng Vé ở tab "Đã kết thúc" ghi "Đã tham dự" / "Chưa check-in", không badge trạng thái (FR-24).
- Thuật ngữ PRD giữ nguyên: Sự kiện, Đơn, Mã Đơn, Vé, Hạng vé.

**Never:**
- Không thêm thumbnail ảnh Sự kiện. Mục hoãn "Thumbnail ảnh Sự kiện ở Vé của tôi" (spec 4.8-a) đã giao Story 8.1.
- Không đổi Chi tiết Vé, Trang Đơn, `order-card`, email.
- Không migration, không đổi bảng.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Sự kiện nhiều ngày đang diễn ra | `startsAt` 25/11 09:48, `endsAt` 02/12 09:48 (+07), `serverNow` 30/11; Đơn trả lúc 12:30 30/11 | Tab "Sắp diễn ra"; ô lịch "25", "Th 11", "2026"; dòng giờ "Thứ tư, 25/11/2026 · 09:48 – Thứ tư, 02/12/2026 · 09:48"; chip "Đang diễn ra"; "Mua lúc 12:30 30/11/2026" | N/A |
| Sự kiện chưa bắt đầu | `serverNow` < `startsAt` | Không có chip "Đang diễn ra" | N/A |
| Đơn 0đ | `free: true` | "Đăng ký lúc HH:mm dd/MM/yyyy" thay cho "Mua lúc" | N/A |
| Dữ liệu cũ thiếu `paid_at` | `orders.paid_at` null | `purchasedAt` = `orders.created_at` | N/A |
| Một Đơn nhiều Vé | Đơn 2 Vé | Một thẻ, hai dòng "Hạng vé · Vé 1/2", "Vé 2/2", mỗi dòng badge riêng | N/A |
| Chỉ có lịch sử | `active`, `pending` rỗng, `history` có | Mặc định mở tab "Đã kết thúc" | N/A |
| URL chọn tab | `/tickets?tab=ended` | Mở tab "Đã kết thúc"; bấm tab đổi URL bằng `history.replaceState` (tab mặc định không ghi `?tab`) | `?tab` lạ → tab mặc định |
| Tab rỗng | Có Vé nhưng tab đang mở không có gì | `empty-state` theo tab: "Không có vé sắp diễn ra." / "Chưa có Sự kiện nào kết thúc." | N/A |
| Không có gì | Ba nhóm rỗng | `empty-state` cũ "Bạn chưa có vé nào." + "Vé bạn mua sẽ hiện ở đây.", không tab, không nút | N/A |
| Đơn chờ được trả (SSE) | Đơn chờ thành Vé | Thẻ Đơn chờ rời, thẻ Vé hiện ở tab "Sắp diễn ra", không tải lại trang | N/A |

## Quyết định (Mason, 30/11/2026)

1. Chỉ hai tab "Sắp diễn ra" / "Đã kết thúc", không thêm hàng lọc trạng thái (Tất cả · Thành công · Đang xử lý · Đã hủy) như TicketBox.
2. Gom theo Đơn: mỗi Đơn một thẻ, ngày mua và Mã Đơn in một lần, Vé là các dòng trong thẻ.

</frozen-after-approval>

## Code Map

- `packages/contracts/src/my-tickets.ts` -- `MyTicketEvent` (dùng chung cho `MyTicketItem`, `MyPendingOrder.event`, `MyTicketDetail`), `MyTicketItem`, `MyTicketHistoryItem`, `MyTicketsView`. Thêm trường ở đây.
- `packages/contracts/src/event.ts:407-452` -- `formatEventDateTime`, `formatEventTimeRange`, `formatVnDateTime`, `formatVnDate`: dùng lại. `vnParts` không export; ô lịch tách từ `formatVnDate` (`dd/MM/yyyy`).
- `packages/contracts/test/my-tickets.test.ts` -- fixture `EVENT`, `history` cần trường mới.
- `apps/api/src/modules/ordering/my-tickets.service.ts` -- `eventOf` (thêm `endsAt`), `list` (transaction REPEATABLE READ chỉ đọc, `owned` có `orderId`). Đọc `orders` (`id`, `paidAt`, `createdAt`, `totalAmount`) theo các `orderId` của Vé, trong cùng `tx`.
- `apps/api/src/modules/event/public-event.ts:166` -- `TicketEventRef` đã có `endsAt`, không đổi.
- `apps/api/src/modules/ticketing/my-tickets.ts` -- `ticketsOfUser`, `OwnTicket.orderId`: không đổi (ticketing không import ordering).
- `apps/api/test/ordering/my-tickets.test.ts:141-212` -- các `toEqual` của `active`, `history`, `pending[1]` và Chi tiết Vé (`:353`) cần trường mới. Helper `place(buyer, { price, quantity, startsAt, … })`, `endEvent`.
- `apps/web/app/(buyer)/tickets/my-tickets.tsx` -- trang hiện tại: `Group` + `TicketRow` + `OrderCard`, skeleton, banner lỗi, `empty-state`. Viết lại phần thân.
- `apps/web/app/(buyer)/tickets/page.tsx` -- `BuyerGate` bọc `MyTickets`. `/tickets` là trang tĩnh: dùng `useSearchParams` thì phải bọc `Suspense`.
- `apps/web/components/tickee/ticket-row.tsx` -- chỉ `my-tickets.tsx` dùng (`manual-lookup.tsx` có `TicketRow` cục bộ riêng). Thay bằng thẻ Đơn mới rồi xóa.
- `apps/web/components/tickee/order-card.tsx` -- thẻ Đơn chờ: giữ nguyên, dùng làm mẫu bố cục (`bg-card p-card-padding shadow-card rounded-lg`, `text-title`, `text-meta`).
- `apps/web/components/tickee/ticket-card.tsx:38` -- `TICKET_STATUS_BADGE`; `status-badge.tsx` -- `StatusBadge`; `empty-state.tsx`.
- `apps/web/components/ui/tabs.tsx` -- `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` (radix). Mẫu đồng bộ URL: `app/(dashboard)/btc/[orgId]/su-kien/[eventId]/event-tabs.tsx:127-137`.
- `apps/web/lib/tickets/live.ts` -- `orderCodesOf`, `myTicketsLivePath`, `myTicketsPollInterval`: không đổi.
- `apps/web/test/my-tickets.test.ts` -- Vitest của web; thêm test cho helper mới.
- `apps/web/e2e/my-tickets.spec.ts:24-66, 191-493` -- fixture `activeTicket`, `historyTicket`, `pendingOrder`, `EVENT`; các test danh sách dựa vào `groupHeadings` (h2) và nhóm `data-slot`. Phần Chi tiết Vé (`:495+`) chỉ cần `EVENT.endsAt` trong fixture.
- `apps/web/e2e-fullstack/login.spec.ts:18` -- chỉ kiểm h1 "Vé của tôi": giữ h1.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/my-tickets.ts` -- thêm `endsAt: EventDateTime` vào `MyTicketEvent`; thêm `purchasedAt: EventDateTime` và `free: z.boolean()` vào `MyTicketItem`; thêm `orderCode`, `purchasedAt`, `free` vào `MyTicketHistoryItem`; cập nhật doc (`purchasedAt` = `paid_at`, thiếu thì `created_at`; `free` = Đơn tổng 0đ) -- web cần dữ liệu để in đúng ngày mua và khoảng giờ.
- [x] `packages/contracts/test/my-tickets.test.ts` -- fixture có trường mới; parse thiếu `purchasedAt` thì lỗi.
- [x] `apps/api/src/modules/ordering/my-tickets.service.ts` -- `eventOf` thêm `endsAt: toEventIso(event.endsAt)`; `list` đọc Đơn của các Vé (một truy vấn `inArray(orders.id, …)` có lọc `orders.userId`, trong `tx`) rồi gắn `purchasedAt`, `free`, và `orderCode` cho history -- không thêm truy vấn theo từng Vé.
- [x] `apps/api/test/ordering/my-tickets.test.ts` -- cập nhật các `toEqual`; thêm ca: Đơn có phí → `purchasedAt` bằng `paid_at`, `free: false`; Đơn 0đ → `free: true`; `endsAt` đúng.
- [x] `apps/web/lib/tickets/group.ts` (mới) -- `groupByOrder` (gom Vé theo `orderCode`, giữ thứ tự xuất hiện đầu tiên của API, Vé trong thẻ theo `seq`), `isEventLive(startsAt, endsAt, serverNow)`, `dateTileOf(iso)` → `{ day, month, year }` theo giờ Việt Nam.
- [x] `apps/web/test/my-tickets.test.ts` -- test ba helper: gom và giữ thứ tự, ranh giới live (bằng `startsAt` là live, bằng `endsAt` là hết), ô lịch qua nửa đêm giờ Việt Nam (vd. `2026-11-30T17:30:00Z` → 01/12).
- [x] `apps/web/components/tickee/ticket-order-card.tsx` (mới) -- thẻ Đơn (`data-slot="ticket-order-card"`, `data-order-code`): ô lịch bên trái; tên Sự kiện `text-title` + chip "Đang diễn ra"; dòng giờ (icon Clock, `formatEventTimeRange`); địa điểm (icon MapPin, nếu có); "Mã Đơn {code} · Mua lúc / Đăng ký lúc {formatVnDateTime}" (`data-slot="ticket-order-purchased"`); đường kẻ; các dòng Vé (link, `ticket-row`, `ticket-row-tier`, badge hoặc "Đã tham dự"/"Chưa check-in"). Biến thể lịch sử không có địa điểm và chip.
- [x] `apps/web/components/tickee/ticket-row.tsx` -- xóa sau khi trang không còn dùng.
- [x] `apps/web/app/(buyer)/tickets/my-tickets.tsx` -- `Tabs` "Sắp diễn ra" (`upcoming`) / "Đã kết thúc" (`ended`), URL `?tab=ended` là nguồn sự thật (mẫu `event-tabs.tsx`), mặc định theo dữ liệu. Tab "Sắp diễn ra": khu "Đơn đang chờ" (h2, `my-tickets-pending`, `OrderCard`) rồi khu Vé (`my-tickets-active`, thẻ Đơn); tab "Đã kết thúc": `my-tickets-history`. Giữ skeleton, banner lỗi, `empty-state` toàn trang.
- [x] `apps/web/app/(buyer)/tickets/page.tsx` -- bọc `MyTickets` trong `Suspense` để `useSearchParams` không làm hỏng build tĩnh.
- [x] `apps/web/e2e/my-tickets.spec.ts` -- fixture có `endsAt`, `purchasedAt`, `free`, `orderCode`; viết lại các test danh sách theo tab và thẻ Đơn; giữ các test `order-card`, SSE, polling, lỗi 5xx, Chi tiết Vé.

**Acceptance Criteria:**
- Given 3 Vé ở 2 Đơn của cùng Sự kiện, when mở `/tickets`, then có 2 thẻ Đơn, thẻ Đơn 2 Vé có 2 dòng Vé, mỗi dòng mở đúng Chi tiết Vé và không có QR nào trên trang.
- Given có Đơn chờ thanh toán và Vé hợp lệ, when mở tab "Sắp diễn ra", then khu "Đơn đang chờ" đứng trên khu Vé và đếm ngược, "Tiếp tục thanh toán" chạy như cũ.
- Given đang ở tab "Đã kết thúc", when mở Chi tiết Vé rồi bấm Back, then trang quay về đúng tab "Đã kết thúc".
- Given màn 320px, when xem thẻ Đơn, then không cuộn ngang; tên Sự kiện dài và dòng giờ khác ngày xuống dòng.

## Design Notes

Lệch EXPERIENCE.md › IA và State Patterns › Vé của tôi (ba nhóm xếp chồng: Vé còn hiệu lực · Đơn đang chờ · Lịch sử) theo yêu cầu của người dùng ngày 30/11/2026. Nội dung ba nhóm giữ nguyên, chỉ đổi cách trình bày: hai tab, "Đơn đang chờ" lên đầu tab "Sắp diễn ra" vì có đếm ngược Giữ chỗ cần làm ngay. Lần đối chiếu spec sau retro gom lệch này về EXPERIENCE.md và DESIGN.md (`event-card` của lịch sử Vé của tôi thành thẻ Đơn).

Gắn `purchasedAt`/`free` vào từng Vé, không thêm mảng `orders` riêng: web không phải ghép hai mảng. Dữ liệu lặp vài byte mỗi Vé.

Bố cục thẻ (375px):

```
┌────┐ TESST                     [Đang diễn ra]
│ 25 │ ⏱ Thứ tư, 25/11/2026 · 09:48 – Thứ tư, 02/12/2026 · 09:48
│Th11│ ⌖ Nhà văn hóa Thanh Niên
│2026│ Mã Đơn TKGWBSS6PX · Mua lúc 12:30 30/11/2026
└────┘ ─────────────────────────────────────
       Test · Vé 1/2                 [Hợp lệ] ›
       Test · Vé 2/2                 [Hợp lệ] ›
```

## Verification

**Commands:**
- `pnpm --filter @tickee/contracts test` -- expected: xanh.
- `pnpm --filter @tickee/contracts build && pnpm --filter @tickee/api test test/ordering/my-tickets.test.ts` -- expected: xanh (cần Postgres local).
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm typecheck` -- expected: không lỗi.
- `sh scripts/dev-env.sh pnpm turbo build --filter=@tickee/web && pnpm --filter @tickee/web test:e2e e2e/my-tickets.spec.ts` -- expected: xanh mọi project.

**Manual checks (if no CLI):**
- Mở `/tickets` với dữ liệu local (Sự kiện "TESST", 5 Vé ở 4 Đơn): 4 thẻ Đơn, ngày mua 30/11/2026, chip "Đang diễn ra"; sáng và tối; 375px.

## Implementation Notes

- Cài đặt (30/11/2026) theo spec. Lựa chọn không có trong spec:
  - Lịch sử không có giờ kết thúc (Task contract chỉ thêm `orderCode`, `purchasedAt`, `free` vào `MyTicketHistoryItem`): dòng
    giờ của thẻ lịch sử là `formatEventDateTime(eventStartsAt)`, không phải khoảng giờ.
  - `MyPendingOrder.event` cũng có `endsAt` (kế thừa `MyTicketEvent`, `eventOf` dùng chung); `order-card` không đọc trường này.
  - `purchasedAt` là ISO UTC (`toISOString()`, như `paidAt`/`expiresAt`); Đơn của Vé thiếu trong truy vấn → lỗi 500 như
    Chi tiết Vé (Vé chỉ phát trong `markPaid` cùng `user_id`).
  - Tab mặc định theo dữ liệu nên tab không mặc định luôn ghi `?tab=` (chỉ có lịch sử → bấm "Sắp diễn ra" ghi
    `?tab=upcoming`). Helper `defaultTabOf`, `isMyTicketsTab`, `MY_TICKETS_TABS` để chung trong `lib/tickets/group.ts`.
  - Khu Vé của tab "Sắp diễn ra" có `h2` "Vé còn hiệu lực", hiện khi có khu "Đơn đang chờ" phía trên, còn lại `sr-only`;
    khu lịch sử có `h2` "Lịch sử" `sr-only` (thẻ là `h3`, giữ đúng cấp tiêu đề).
  - Chip "Đang diễn ra": pill `bg-muted` + chấm 8px `brand-text` (theo mẫu chấm "đang chờ thanh toán"), không dùng
    `status-badge` để khỏi lẫn với badge Vé. Ô lịch `bg-muted`, `aria-hidden` (dòng giờ đã đọc đủ ngày).
  - Dòng giờ dùng NBSP quanh " · " để "dd/MM/yyyy · HH:mm" không tách dòng; "Vé k/N" không tách dòng.
- Sửa sau review (30/11/2026): chip "Đang diễn ra" chỉ khi thẻ còn ít nhất một Vé chưa hủy; tab mặc định chốt lúc
  `MyTicketsTabs` mount (dữ liệu tải lại không tự đổi tab); link dòng Vé có `aria-describedby` trỏ tên Sự kiện (`h3`);
  dòng mua xuống dòng được trước "·" hoặc trước ngày-giờ (nhãn và ngày-giờ vẫn liền); API xếp Vé cùng giờ Sự kiện theo
  `purchasedAt` tăng dần trước mã Đơn (cả `active` và `history`).
- Kiểm thủ công: chưa mở được với dữ liệu local thật (cần đăng nhập Người mua); đã chụp màn bằng Playwright với API giả
  dựng lại cảnh "TESST" (5 Vé, 4 Đơn, Đơn chờ, lịch sử) ở 375px và 320px, sáng và tối.
- Kiểm thủ công (30/11/2026): Mở `/tickets` với dữ liệu local (Sự kiện "TESST", 5 Vé ở 4 Đơn): 4 thẻ Đơn, ngày mua 30/11/2026, chip "Đang diễn ra"; sáng và tối; 375px — đạt. Agent kiểm trên dev server local (localhost:3000) bằng trình duyệt của app, đăng nhập OTP qua Mailpit, Mason nhập mã xác thực hai lớp: 4 thẻ TK2TFD2YYJ, TKGWBSS6PX (2 dòng Vé), TKJTMAEK6Y, TKNEZ82FBB theo giờ mua 12:23, 12:30, 12:43, 12:53 30/11/2026 (khớp `orders.paid_at`), dòng giờ "Thứ tư, 25/11/2026 · 09:48 – Thứ tư, 02/12/2026 · 09:48", chip "Đang diễn ra" cả 4 thẻ; giao diện tối 456px và sáng 375px không cuộn ngang; tab "Đã kết thúc" ghi `?tab=ended`, hiện "Chưa có Sự kiện nào kết thúc.".

## Spec Change Log

## Review Triage Log

Lượt review 1 (30/11/2026). Nguồn: VG = Verification Gap, BH = Blind Hunter, EC = Edge Case Hunter.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|---|
| 1 | VG | Quy tắc `hideHeading` chỉ test ca ẩn: không kiểm "Vé còn hiệu lực" hiện khi có Đơn đang chờ, không kiểm "Lịch sử" `sr-only` | low | Gap đã kiểm sẵn (`e2e/my-tickets.spec.ts:257`, `:426-427`); `sr-only` vẫn khớp `getByRole`/`toHaveText` | patch |
| 2 | BH, EC | Chip "Đang diễn ra" không tự đổi khi trang mở qua giờ bắt đầu/kết thúc | low | Đúng: `serverNow` là ảnh chụp, không đồng hồ. Nhưng tab hiện lại thì tải lại (`use-live-resource.ts:115-125`); để trang mở xuyên mốc mà không rời tab là hiếm, sửa cần thêm prop và timer | reject |
| 3 | BH, EC | Sự kiện đã hủy vẫn hiện chip "Đang diễn ra" cạnh badge "Đã hủy" | medium | `cancelEventRow` chỉ đặt `status`, không đổi `effective_end_at` (`event-status.service.ts:100`), nên Vé `cancelled` ở `active` tới mốc kết thúc; ngày diễn ra, trong khoảng giờ Sự kiện, `isEventLive` trả true | patch |
| 4 | BH, EC | Sự kiện đã quá `endsAt` vẫn ở "Sắp diễn ra" tới `effective_end_at`, không dấu hiệu đã kết thúc | low | Đúng, vài giờ sau giờ kết thúc. Vé vẫn hợp lệ trong cửa sổ này (check-in muộn) nên nằm cùng nhóm cũ "Vé còn hiệu lực"; sửa cần trạng thái và copy mới | reject |
| 5 | BH, EC | Tab mặc định tự đổi khi dữ liệu tải lại đổi `defaultTabOf` | low | `MyTicketsTabs` tính lại `fallback` mỗi lần render; vd. chỉ có lịch sử rồi có Đơn mới ở tab khác → tab tự sang "Sắp diễn ra". Sửa một dòng (chốt lúc mount) | patch |
| 6 | BH, EC | Bấm tab xóa tham số query khác và hash | low | Mọi lối vào là `/tickets` trơn (`buyer-email-jobs.ts:151`, `event-change-email-jobs.ts:155`, `order-success.tsx:55`, `order-view.tsx:108`, `ticket-detail.tsx:239`); `event-tabs.tsx` cũng chỉ giữ `?tab=` | reject |
| 7 | BH | Link dòng Vé mất tên Sự kiện với trình đọc màn hình ("Vé VIP · Vé 1/2 Hợp lệ" lặp giữa các Đơn) | low | `TicketLine` không gắn tên Sự kiện; `TicketRow` cũ có tên trong link. Sửa trực tiếp bằng `aria-describedby` | patch |
| 8 | BH | `purchaseOf` throw làm cả danh sách 500 | false | Không với tới: `orders.user_id` NOT NULL, đặt lúc tạo, không lệnh nào đổi hay xóa Đơn (`grep update(orders)`, không có `delete(orders)`); Vé lấy `user_id` của Đơn trong `markPaid`. Chi tiết Vé dựa cùng giả định | reject |
| 9 | BH | Test 320px không có Đơn 0đ; "· Đăng ký lúc HH:mm dd/MM/yyyy" trong span `whitespace-nowrap` có thể tràn | low | Chuỗi dài nhất của dòng mua chưa được test ở 320px; thêm ca vào test quyết định có tràn không | patch |
| 10 | BH | Thẻ nhiều Đơn cùng Sự kiện xếp theo mã Đơn (gần như ngẫu nhiên) | low | `byEventTime` hòa giờ thì so `orderCode`; thẻ giờ in "Mua lúc" nên thứ tự lộn xộn thấy rõ (dữ liệu TESST: 4 Đơn cùng Sự kiện). Sửa: hòa giờ thì so `purchasedAt` tăng dần | patch |
| 11 | BH, EC | Lịch sử không có giờ kết thúc (thẻ chỉ ghi giờ bắt đầu); `endsAt` thêm vào Đơn chờ, Chi tiết Vé mà không dùng | low | Lịch sử ghi tên, ngày như FR-24 và như trước; Sự kiện nhiều ngày đã qua hiếm; sửa cần đổi contract, API, web. `endsAt` ở `MyTicketEvent` dùng chung, chỉ thêm trường | reject |
| 12 | BH | `dateTileOf` tách chuỗi hiển thị của `formatVnDate` | false | Đổi định dạng thì test `dateTileOf` (`apps/web/test/my-tickets.test.ts`) đỏ ngay, không hỏng âm thầm | reject |
| 13 | BH | Test API đặt `ends_at` mà không tính lại `effective_end_at` | false | Không code nào so hai cột; test chỉ kiểm `endsAt` đi qua nguyên vẹn; không có hại cụ thể | reject |
| 14 | BH | `TabsContent value` viết cứng, tách khỏi `MY_TICKETS_TABS` | false | E2E bấm cả hai tab và kiểm nội dung từng tab: lệch khóa thì đỏ | reject |
| 15 | BH | Không test nào bắt mất NBSP của `keepTogether` | low | Chỉ là xuống dòng giữa ngày và giờ, khó tái phát; thêm test chỉ để giữ chi tiết hình thức | reject |
| 16 | EC | Web mới đọc API cũ (thiếu trường) thì Zod lỗi | low | Monorepo deploy cùng lúc, chưa lên production; 7.1 (`event.ended`), 7.2 (`refundPending`) thêm trường bắt buộc cùng cách | reject |
| 17 | EC | Link "Vé của tôi" ở Chi tiết Vé (`ticket-detail.tsx:239`) về `/tickets` trơn, mất tab "Đã kết thúc" | low | Đúng, chỉ khi đang ở "Đã kết thúc" và còn Vé hiệu lực; Back trình duyệt vẫn đúng tab (AC). Sửa phải mang tab vào Chi tiết Vé, mà Chi tiết Vé nằm ngoài phạm vi (Never) | reject |
