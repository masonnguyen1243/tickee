---
title: 'Vé của tôi: thẻ theo Sự kiện, ô lịch là ngày mua'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '2ffc8e271d07831bfb3ac1acc744698e48feb0d3'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-ve-cua-toi-ngay-mua-va-giao-dien.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sau spec `spec-ve-cua-toi-ngay-mua-va-giao-dien.md`, ô lịch to bên trái thẻ là ngày bắt đầu Sự kiện (25/11), nên Người mua vẫn đọc thành ngày mua (thật là 30/11). Mỗi Đơn một thẻ làm 4 Đơn của cùng Sự kiện "TESST" thành 4 thẻ lặp tên, khoảng giờ, chip "Đang diễn ra". Dòng giờ dài, có thứ, xuống dòng xấu.

**Approach:** Gom theo Sự kiện: mỗi Sự kiện một thẻ, phần đầu in một lần tên, chip, khoảng giờ gọn một dòng, địa điểm, "N Vé · M Đơn". Bên trong, mỗi Đơn một khối có ô lịch là ngày mua (ngày, tháng, năm), "Mua lúc HH:mm · Mã Đơn" và các dòng Vé. Theo mockup phương án B đã duyệt.

## Quyết định (Mason, 30/11/2026)

1. Phương án B (gom theo Sự kiện, các Đơn bên trong), thay cho thẻ theo Đơn của spec trước. Ô lịch của mỗi Đơn là ngày mua (`purchasedAt`), không phải ngày Sự kiện.
2. Dòng giờ Sự kiện gọn một dòng, không có thứ: `09:48 25/11 → 09:48 02/12/2026`.

## Boundaries & Constraints

**Always:**
- Giữ mọi luật của spec trước: không QR, không token trên danh sách; giờ Việt Nam qua helper `@tickee/contracts` (không `Intl`); chip theo `serverNow`; contract chỉ thêm trường; `order-card`, realtime, hai tab, `?tab=`, tab mặc định chốt lúc mount, `empty-state` giữ nguyên.
- Mỗi dòng Vé là link `myTicketPath(id)`, `data-slot="ticket-row"`, mô tả link là tên Sự kiện; badge `TICKET_STATUS_BADGE`; tab "Đã kết thúc" ghi "Đã tham dự" / "Chưa check-in", không badge.
- Chip "Đang diễn ra" chỉ khi trong thẻ còn ít nhất một Vé không `cancelled` và `serverNow` trong khoảng giờ.
- Trình đọc màn hình đọc đủ ngày giờ mua của mỗi Đơn (ô lịch chỉ để nhìn thì phải có chữ thay thế đầy đủ).

**Never:**
- Không thumbnail ảnh Sự kiện (mục hoãn giao Story 8.1).
- Không đổi Chi tiết Vé, Trang Đơn, `order-card`, email. Không migration.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Nhiều Đơn cùng Sự kiện | 5 Vé ở 4 Đơn của TESST, trả 12:23, 12:30, 12:43, 12:53 ngày 30/11/2026 | Một thẻ TESST: "5 Vé · 4 Đơn", một chip, một dòng giờ; 4 khối Đơn theo giờ mua tăng dần, mỗi khối ô lịch "30", "Th 11", "2026" và "Mua lúc 12:23 · TK2TFD2YYJ"; khối TKGWBSS6PX có 2 dòng Vé | N/A |
| Hai Sự kiện | Vé của 2 Sự kiện khác nhau | Hai thẻ, thứ tự như API (sắp: giờ Sự kiện tăng; lịch sử: giảm) | N/A |
| Một Đơn | Sự kiện chỉ có 1 Đơn 2 Vé | "2 Vé · 1 Đơn", một khối Đơn | N/A |
| Khoảng giờ khác ngày | 25/11 09:48 → 02/12/2026 09:48 (+07) | `09:48 25/11 → 09:48 02/12/2026` | N/A |
| Khoảng giờ cùng ngày | 15/11/2099 07:00 → 11:30 | `07:00 – 11:30 15/11/2099` | N/A |
| Khác năm | 31/12/2026 20:00 → 01/01/2027 02:00 | `20:00 31/12/2026 → 02:00 01/01/2027` | N/A |
| Đơn 0đ | `free: true` | "Đăng ký lúc HH:mm · Mã Đơn" | N/A |
| Mua qua nửa đêm giờ VN | `purchasedAt` 2026-11-29T17:30Z | Ô lịch "30", "Th 11", "2026"; "Mua lúc 00:30" | N/A |
| Sự kiện đã hủy | Mọi Vé của Sự kiện `cancelled`, `serverNow` trong khoảng giờ | Không chip; dòng Vé badge "Đã hủy" | N/A |
| Lịch sử | Vé Sự kiện đã kết thúc | Thẻ Sự kiện cùng cấu trúc, dòng giờ cũng là khoảng giờ gọn, không địa điểm, không chip | N/A |

</frozen-after-approval>

## Code Map

- `packages/contracts/src/my-tickets.ts` -- `MyTicketItem`, `MyTicketHistoryItem`. Gom theo Sự kiện cần khóa ổn định: thêm `eventId`; lịch sử thêm `eventEndsAt` để dùng chung dòng giờ.
- `packages/contracts/test/my-tickets.test.ts` -- fixture `item`, `history`.
- `apps/api/src/modules/ordering/my-tickets.service.ts` -- `list` map `active`/`history`; `OwnTicket.event.id`, `.endsAt` có sẵn (`TicketEventRef`). Sắp xếp `byEventTime` (giờ Sự kiện → `purchasedAt` → mã Đơn → `seq`) giữ nguyên: gom theo thứ tự xuất hiện là đúng thứ tự thẻ và khối.
- `apps/api/test/ordering/my-tickets.test.ts` -- các `toEqual` của `active`/`history` cần trường mới.
- `packages/contracts/src/event.ts:428-464` -- `formatVnTime` (`HH:mm`), `formatVnDate` (`dd/MM/yyyy`), `formatVnDateTime`, `isSameVnDay`: dựng dòng giờ gọn từ đây.
- `apps/web/lib/tickets/group.ts` -- `groupByOrder`, `dateTileOf`, `isEventLive`, tab helpers. Thay `groupByOrder` bằng gom hai cấp theo Sự kiện rồi Đơn; thêm helper dòng giờ gọn.
- `apps/web/components/tickee/ticket-order-card.tsx` -- thẻ theo Đơn hiện tại: dùng lại `TicketLine` (link, `aria-describedby`, badge/attendance), ô lịch, chip, `keepTogether`. Thay bằng thẻ Sự kiện mới rồi xóa.
- `apps/web/app/(buyer)/tickets/my-tickets.tsx` -- `MyTicketsTabs` render `groupByOrder(active)` / `groupByOrder(history)` qua `TicketOrderCard`: đổi sang thẻ Sự kiện. Phần tab, `Section`, `order-card`, skeleton giữ nguyên.
- `apps/web/test/my-tickets.test.ts` -- test `groupByOrder`, `dateTileOf`, `isEventLive`, tab.
- `apps/web/e2e/my-tickets.spec.ts` -- 29 chỗ dùng `ticket-order-*`; fixture `activeTicket`, `historyTicket`; test 320px, live chip, `?tab`, SSE, heading.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/my-tickets.ts` -- thêm `eventId: z.uuid()` vào `MyTicketItem` và `MyTicketHistoryItem`; thêm `eventEndsAt: EventDateTime` vào `MyTicketHistoryItem`; cập nhật doc -- khóa gom thẻ và dòng giờ của lịch sử.
- [x] `packages/contracts/test/my-tickets.test.ts` -- fixture có trường mới; thiếu `eventId`/`eventEndsAt` thì parse lỗi.
- [x] `apps/api/src/modules/ordering/my-tickets.service.ts` -- map `eventId: t.event.id` (cả hai nhóm), `eventEndsAt: toEventIso(t.event.endsAt)` (lịch sử).
- [x] `apps/api/test/ordering/my-tickets.test.ts` -- cập nhật `toEqual`; kiểm `eventId` khớp id Sự kiện, `eventEndsAt` của lịch sử.
- [x] `apps/web/lib/tickets/group.ts` -- `groupByEvent(tickets)` → `[{ eventId, orders: [{ orderCode, tickets }] }]` giữ thứ tự xuất hiện, Vé trong Đơn theo `seq`; `formatEventSpan(startsAt, endsAt)` theo ba dạng của ma trận; bỏ `groupByOrder`.
- [x] `apps/web/test/my-tickets.test.ts` -- test `groupByEvent` (hai cấp, thứ tự, không đổi đầu vào) và `formatEventSpan` (cùng ngày, khác ngày, khác năm, qua nửa đêm giờ VN).
- [x] `apps/web/components/tickee/ticket-event-card.tsx` (mới) -- thẻ Sự kiện (`data-slot="ticket-event-card"`, `data-event-id`): `h3` tên + chip (`ticket-event-live`); dòng giờ (`ticket-event-time`, icon lịch); địa điểm (`ticket-event-venue`, chỉ biến thể sắp diễn ra); "N Vé · M Đơn" (`ticket-event-count`). Mỗi Đơn một khối (`data-slot="ticket-order"`, `data-order-code`, nền khác nền thẻ, bo góc): ô lịch ngày mua (`ticket-order-date`), "Mua lúc / Đăng ký lúc HH:mm · Mã Đơn" (`ticket-order-purchased`, mã trong `ticket-order-code`), các dòng Vé (`TicketLine` dời sang). Màu theo token (`bg-card`, `bg-muted` hoặc `bg-background`, `shadow-card`), đúng ở dark mode.
- [x] `apps/web/components/tickee/ticket-order-card.tsx` -- xóa.
- [x] `apps/web/app/(buyer)/tickets/my-tickets.tsx` -- dùng `groupByEvent` + thẻ Sự kiện ở cả hai tab.
- [x] `apps/web/e2e/my-tickets.spec.ts` -- fixture có `eventId`, `eventEndsAt`; viết lại các assertion thẻ theo cấu trúc mới (một thẻ nhiều khối Đơn, ô lịch ngày mua, đếm, dòng giờ gọn, lịch sử, Sự kiện hủy không chip, 320px có Đơn 0đ không tràn); giữ các test tab, SSE, polling, `order-card`, Chi tiết Vé.

**Acceptance Criteria:**
- Given 4 Đơn cùng Sự kiện, when mở "Sắp diễn ra", then chỉ có một thẻ Sự kiện, tên và chip xuất hiện đúng một lần.
- Given màn 320px và tên Sự kiện dài, when xem thẻ, then không cuộn ngang và không phần tử nào tràn khỏi thẻ.
- Given dark mode, when xem thẻ, then khối Đơn vẫn phân biệt được với nền thẻ và chữ đủ tương phản.

## Design Notes

Bố cục (375px), theo mockup B:

```
┌ TESST                         [● Đang diễn ra] ┐
│ ▦ 09:48 25/11 → 09:48 02/12/2026               │
│ ⌖ Nhà văn hóa Thanh Niên                       │
│ 🎫 5 Vé · 4 Đơn                                 │
│ ┌──────────────────────────────────────────┐   │
│ │ [30 ] Mua lúc 12:23 · TK2TFD2YYJ          │   │
│ │ [Th11] Test · Vé 1/1          [Hợp lệ] ›  │   │
│ └──────────────────────────────────────────┘   │
│ ┌ … TKGWBSS6PX (2 dòng Vé), TKJTMAEK6Y, … ┐    │
└────────────────────────────────────────────────┘
```

Khối Đơn không có tiêu đề riêng; tên Sự kiện (`h3`) là nhãn của thẻ và mô tả của mọi link Vé. Ô lịch `aria-hidden` thì dòng "Mua lúc" phải kèm ngày đầy đủ cho trình đọc màn hình (vd. `sr-only`).

## Verification

**Commands:**
- `pnpm --filter @tickee/contracts test && pnpm --filter @tickee/contracts build` -- expected: xanh.
- `pnpm --filter @tickee/api test test/ordering/my-tickets.test.ts` -- expected: xanh (Postgres local).
- `pnpm --filter @tickee/web test` -- expected: xanh.
- `pnpm typecheck` -- expected: không lỗi.
- `sh scripts/dev-env.sh pnpm turbo build --filter=@tickee/web && pnpm --filter @tickee/web test:e2e e2e/my-tickets.spec.ts` -- expected: xanh mọi project.

**Manual checks (if no CLI):**
- Mở `/tickets` trên dev server với tài khoản có 5 Vé TESST ở 4 Đơn: một thẻ TESST, 4 khối Đơn ngày 30/11/2026 theo giờ mua; sáng và tối; 375px.

## Implementation Notes

- Cài đặt (30/11/2026) theo spec. Lựa chọn không có trong spec:
  - Khối Đơn nền `bg-background` (không `bg-muted`): `--neutral-subtle` trùng `--muted` (#F0EBEA / #2A2023) nên trên
    `bg-muted` badge "Đã check-in" mất viền pill, các tone khác cũng gần như chìm. Ô lịch ngày mua `bg-card` (nổi trên
    khối). Tối: khối #0B0809 trên thẻ #1C1416; chữ trên khối ≥ 4.5:1 (e2e đo).
  - Dòng mua: chữ thấy được "Mua lúc 12:23 · TK2TFD2YYJ"; thêm `sr-only` " 30/11/2026" sau giờ và "Mã Đơn " trước mã,
    nên trình đọc màn hình (và `textContent`) là "Mua lúc 12:23 30/11/2026 · Mã Đơn TK2TFD2YYJ". "·" đi liền mã (NBSP):
    màn hẹp chỉ xuống dòng trước "·"; nhãn và giờ không tách.
  - Dòng giờ: mỗi đầu ("09:48 25/11", "09:48 02/12/2026") dính bằng NBSP, chỉ xuống dòng ở " → " / " – " (320px vẫn
    một dòng, e2e kiểm). Icon `CalendarDays` (giờ), `MapPin` (địa điểm), `Ticket` (đếm).
  - "N Vé · M Đơn" đếm mọi Vé của thẻ, kể cả Vé đã hủy (khớp số dòng Vé trong thẻ).
  - `data-slot` giữ: `ticket-order-date`, `ticket-order-purchased`, `ticket-order-code`, `ticket-row*`. Bỏ
    `ticket-order-card`, `ticket-order-live/time/venue` (thay bằng `ticket-event-*`). Danh sách Đơn trong thẻ là `ul`
    `aria-label="Đơn của Sự kiện"`, mỗi khối Đơn là `li` (`data-slot="ticket-order"`), dòng Vé trong `ul` "Vé của Đơn".
  - `eventId` đặt ngay sau `id` trong contract; `eventEndsAt` sau `eventStartsAt`.
  - Test API: Sự kiện lịch sử của ca "thời điểm mua" đổi `ends_at` để kiểm `eventEndsAt` đi qua nguyên vẹn; ca hai Đơn
    cùng Sự kiện kiểm cùng `eventId` ở `active` và `history`.
  - E2E thêm ca theme tối (nền khối khác nền thẻ, tương phản chữ ≥ 4.5:1) và ca khác năm của dòng giờ; fixture theo đúng
    thứ tự API (giờ mua tăng dần trong Sự kiện, lịch sử giờ Sự kiện giảm dần).
- Sửa sau review (30/11/2026): `eventEndsAt` của lịch sử là mốc sớm hơn của `ends_at` và `effective_end_at` (BTC kết thúc
  sớm thì không in giờ dự kiến ở tương lai); dòng giờ gọn `aria-hidden`, kèm bản `sr-only` đầy đủ
  (`formatEventTimeRange`, `ticket-event-time-full`); dấu nối của dòng giờ dính nửa sau (NBSP sau dấu nối); Skeleton 2
  thẻ `h-56` (gần thẻ Sự kiện một khối Đơn); e2e thêm thẻ đang diễn ra có Đơn đầu chỉ Vé hủy mà vẫn có chip.
- Kiểm: contracts test + build, api `test/ordering/my-tickets.test.ts` (18), web Vitest (584), `pnpm typecheck`,
  `lint:deps`, build web + `e2e/my-tickets.spec.ts` (62, cả hai project) xanh. Chụp màn bằng Playwright với API giả dựng
  lại cảnh TESST (5 Vé, 4 Đơn) ở 375px, sáng và tối. Chưa kiểm thủ công trên dev server với dữ liệu thật.
- Kiểm thủ công (30/11/2026): Mở `/tickets` trên dev server với tài khoản có 5 Vé TESST ở 4 Đơn: một thẻ TESST, 4 khối Đơn ngày 30/11/2026 theo giờ mua; sáng và tối; 375px — đạt. Agent kiểm trên localhost:3000 bằng trình duyệt của app (phiên đăng nhập của lượt trước): một thẻ TESST "5 Vé · 4 Đơn", chip "Đang diễn ra", dòng giờ "09:48 25/11 → 09:48 02/12/2026" (bản đọc màn hình "Thứ tư, 25/11/2026 · 09:48 – Thứ tư, 02/12/2026 · 09:48"); khối TK2TFD2YYJ, TKGWBSS6PX (2 dòng Vé), TKJTMAEK6Y, TKNEZ82FBB, ô lịch "30 / Th 11 / 2026", "Mua lúc" 12:23, 12:30, 12:43, 12:53; giao diện sáng và tối ở 375px không cuộn ngang.

## Spec Change Log

## Review Triage Log

Lượt review 1 (30/11/2026). Nguồn: VG = Verification Gap, BH = Blind Hunter, EC = Edge Case Hunter.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|---|
| 1 | VG | Chip "Đang diễn ra" trên thẻ nhiều Đơn (Đơn đầu chỉ có Vé hủy, Đơn sau còn Vé hợp lệ) chưa test | low | Gap đã kiểm sẵn: test có Sự kiện đang diễn ra chỉ có thẻ một Đơn một Vé; đổi `.some` thành `.every` hay chỉ xét `orders[0]` vẫn xanh | patch |
| 2 | EC, BH | Web mới đọc API cũ thiếu `eventId`/`eventEndsAt` thì Zod lỗi | false | Đã có luật chung trong checklist deploy Story 9.1 (`deferred-work.md:1127`: "api trước web khi contract thêm trường bắt buộc"); spec trước cùng cách (Triage #16) | reject |
| 3 | EC | Sự kiện BTC bấm "Kết thúc" sớm: thẻ lịch sử in giờ kết thúc dự kiến (`ends_at`) còn ở tương lai | low | `eventEndsAt` lấy `ends_at`; Kết thúc sớm chỉ đặt `effective_end_at = now` (`event-status.service.ts:75`). Sửa một dòng: lấy mốc sớm hơn của hai cột | patch |
| 4 | EC, BH | Dòng giờ khác năm ở 320px có thể xuống hai dòng; test 320px chỉ có dạng cùng năm | low | Sự kiện vắt qua năm hiếm; nếu xuống dòng thì xuống ở " → ", không tràn (test tràn có sẵn) | reject |
| 5 | BH | `keepEnds` dùng ký tự NBSP thật, trông như `replaceAll(' ', ' ')` vô nghĩa; mũi tên có thể đứng một mình cuối dòng | low | Byte `302 240` ở `ticket-event-card.tsx:76`, người sau dễ xóa nhầm; khoảng trắng thường hai bên " → " | patch |
| 6 | BH | Hàm dòng giờ đặt ở module gom thẻ và tách chuỗi `formatVnDate` | false | Đổi định dạng `formatVnDate` thì test `formatEventSpan` đỏ ngay; chỗ đặt không gây hại cụ thể | reject |
| 7 | BH | Trình đọc màn hình đọc dòng giờ gọn kém (đầu không có năm, "→" đọc thành "rightwards arrow") | low | Dòng giờ chỉ có chữ hiển thị; ngày mua đã có bản `sr-only` đầy đủ, dòng giờ thì chưa. Sửa trực tiếp bằng bản `sr-only` `formatEventTimeRange` | patch |
| 8 | BH | Fixture e2e test đầu: hai tên Sự kiện lịch sử chung một `eventId` | low | `historyTicket(5, { eventName })` giữ `HISTORY_EVENT_ID` mặc định; tab đó không được kiểm nên chưa hỏng, nhưng gộp sai nếu có người thêm assertion | patch |
| 9 | BH | Hai nhánh render `upcoming`/`history` lặp nhau | false | Chỉ khác `status`/`attended`; không nêu được nơi nào sẽ lệch | reject |
| 10 | BH | Light mode: khối Đơn (#F7F3F2) gần nền thẻ trắng, viền badge "Đã check-in" mờ trên khối | low | Chữ đủ tương phản; badge luôn có chữ (DESIGN); khối vẫn tách nhờ bo góc và ô lịch trắng (ảnh chụp sáng) | reject |
| 11 | BH | Chú thích `byEventTime` còn nói "thẻ Đơn"; docstring `list()` ghép `eventId` vào câu truy vấn Đơn | low | `my-tickets.service.ts:56-58`, docstring `list`: thứ tự sắp giờ quyết định thứ tự thẻ và khối mà không ghi | patch |
| 12 | BH | Skeleton 2 thanh `h-28` thấp hơn hẳn thẻ Sự kiện, trang nhảy khi tải xong | low | `MyTicketsSkeleton` không đổi từ trước; thẻ mới cao gấp nhiều lần | patch |
| 13 | BH | Test `groupByEvent` dùng id `'TESST'` và chú thích "cùng giờ bắt đầu" mà dữ liệu không có giờ | low | Chú thích nói một kịch bản không có trong dữ liệu, gây hiểu nhầm độ phủ | patch |
| 14 | BH | Thẻ lịch sử của Sự kiện đã hủy không có dấu hiệu hủy, mọi dòng "Chưa check-in" | medium | Có từ trước: `MyTicketHistoryItem` chưa bao giờ có trạng thái Sự kiện; dòng lịch sử cũ cũng chỉ "ngày · Chưa check-in". Chi tiết Vé có ghi "Sự kiện đã hủy" | defer |
