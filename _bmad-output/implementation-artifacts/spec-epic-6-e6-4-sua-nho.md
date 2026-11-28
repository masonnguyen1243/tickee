---
title: 'E6-4: sửa nhỏ sau retro Epic 6 (dòng keep, ngân sách flush, phát lại scanId, saveBlob, nút Kết nối lại, SĐT)'
type: 'chore'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
baseline_commit: '680e639c51b4a2f07edd00ad6d30d832ac4d1f12'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Retro Epic 6 để lại sáu lỗi nhỏ, gom thành action item E6-4 (một PR chore, trước Story 7.1):
- S1: dòng `keep` mới chèn với `marked_at = now()`, nên khi Sheet thiếu cột một thay đổi mới có thể đứng sau hàng nghìn dòng `keep` (5.000 Đơn chờ khoảng 9 × 45 giây).
- S6: không assert nào giữ cửa sổ flush thật trong ngân sách 1 phút.
- S7: test nói kiểm phát lại cùng `scanId` nhưng không chạy nhánh đó.
- D3: `saveBlob` thu hồi URL ở `setTimeout(0)`, Safari hay Firefox có thể hủy tải CSV lớn; logic chép ở form TOTP.
- Nút "Kết nối lại" trên banner chỉ mở tab Cài đặt, phải bấm lần nữa mới bắt đầu OAuth.
- SĐT ở danh sách Đơn và `Sheet` chi tiết là "0912345671", còn CSV và Google Sheet là "0912 345 671".

**Approach:** Sửa từng chỗ nhỏ nhất có thể:
- `keep` chèn với `marked_at = 'epoch'`.
- Thêm một assert ngân sách.
- Sửa test phát lại.
- Gom `saveBlob` về một helper chung giữ URL 40 giây.
- Banner dẫn tới Cài đặt kèm cờ tự bắt đầu OAuth.
- Danh sách và chi tiết dùng cùng định dạng 4-3-3 với CSV/Sheet.

**Quyết định (Mason, 28/11/2026), điều kiện của `epic-6-retro-e6-5-no-ky-thuat`:**
- Tách `orders-tab.tsx`: dời hạn cứng sang trước Story 7.2, cùng hạn và cùng PR với đặc tả cột Đơn của E6-5. Spec này chỉ sửa ba dòng hiển thị SĐT của `orders-tab.tsx`.
- Trạng thái Google Sheets ở Cài đặt dùng `useLiveResource` (F9): dời hạn cứng sang trước kết nối Sheets thật đầu tiên, cùng mốc E6-1, E6-2. Spec này chỉ thêm phần đọc cờ ở `google-sheets-section.tsx`.

## Boundaries & Constraints

**Always:**
- Định dạng SĐT chung là 4-3-3 của `csvBuyerPhone` ("0912 345 671"), vì CSV và Sheet cần dạng này để Excel giữ số 0 đầu. `localBuyerPhone` giữ nguyên, vì nó tự điền ô SĐT ở checkout.
- Banner vẫn chỉ có một hành động dạng link (UX-DR8). Cờ tự bắt đầu OAuth chỉ chạy khi kết nối đang `auth_revoked`, chỉ một lần. Xóa cờ khỏi URL (`router.replace`) trước khi chuyển sang Google, để nút Back không mở OAuth lần nữa. Lỗi của lượt bắt đầu OAuth (401, 409 `SHEETS_ALREADY_CONNECTED`, 2FA) đi qua đúng đường xử lý của nút "Kết nối lại" ở Cài đặt.
- Dòng `keep` đã có giữ nguyên `version` và `marked_at` (vẫn `ON CONFLICT DO NOTHING`). Không cần migration.

**Never:**
- Không sửa `sheet-sync-jobs.ts`, `sheet-flush-jobs.ts` (lời gọi `markDirty(…, 'keep')` ở `sheet-flush-jobs.ts:238` giữ nguyên).
- Không đổi link trong email mất quyền (`sheet-revoked-email-jobs.ts:34`).
- Không đổi định dạng SĐT của CSV hay Sheet.
- Không tách `orders-tab.tsx`, không chuyển trạng thái Google Sheets ở Cài đặt sang `useLiveResource` (Quyết định ở trên).

</frozen-after-approval>

## Code Map

- `apps/api/src/modules/integration/sheet-connection-store.ts:175-193` `markDirty`: dòng 184 chèn `{ connectionId, orderId }` (mặc định `marked_at = now()`, `schema.ts:86`); `keep` (185-187) `onConflictDoNothing`; `bump` (189-192) `onConflictDoUpdate` tăng `version`, `marked_at = now()`. `:200-207` `dirtyRowsOf` sắp `marked_at DESC, order_id ASC`. Sửa comment ở 170-173, 195-199. Không chỗ nào khác đọc `marked_at`.
- `apps/api/test/integration/sheet-flush.test.ts:278` ("hơn 500 dòng bẩn điền cột (keep) cùng một thay đổi mới → …"): seed `keep` rồi mới `bump`. Helper: `syncedEvent()` (:125), `seedOrders`, `markDirty` (import :11), `mark(eventId, id)` (:79), `flush` (:75), `codesOf` (:91), `dirtyOf` (`sheet-fixtures.ts:166`). `SHEET_FLUSH_BATCH` = 500.
- `apps/api/src/modules/integration/sheet-flush-queue.ts:16` `SHEET_FLUSH_WINDOW_SECONDS = 45`. `apps/api/test/integration/sheet-flush-worker.test.ts:197` (test cấu hình queue) là chỗ đặt assert; `sheet-initial-sync.test.ts:20` đã import thẳng `sheet-flush-queue.js`.
- `apps/api/test/integration/sheet-row-changed.test.ts:173` ("check-in quét và tra tay: job khi check-in thành công, quét lại không thêm; …"): helper `scan(code, scanId = randomUUID())` (:177); lần quét :180 và :183 đều `scanId` ngẫu nhiên; comment :182. `ticketing/check-in.ts`: chỉ nhánh UPDATE enqueue (:100-104); phát lại (:127-134) trả `ok` như lần đầu.
- `apps/web/lib/reporting/orders.ts:257-270` `saveBlob` (thu hồi ở :269, comment :257-259); gọi từ `orders-tab.tsx:57, 200`. `apps/web/app/(public)/bao-mat/totp/enroll-form.tsx:150-162` (`RecoveryCodesStep`, :146) chép cùng logic, tên file `tickee-ma-khoi-phuc.txt`. Helper chung đặt ở `apps/web/lib/download.ts` (cạnh `clipboard.ts`, `share.ts`), không để form TOTP import `lib/reporting`.
- `apps/web/lib/reporting/status-notices.ts:118-127`: action `{ label: 'Kết nối lại', eventSettings: 'eventId' }`; kiểu action :27-31; `statusNoticeLink` :196-210 dựng `eventSettingsPath(orgId, eventId)` (`packages/contracts/src/google-sheets.ts:187`, `?tab=cai-dat`). `components/tickee/status-banner-stack.tsx:51-73` render mọi action thành link.
- `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/google-sheets-section.tsx:166-187`: `startSheetsConnect` → `POST …/google-sheets/connect` (`lib/integration/google-sheets.ts:41-45`) → `window.location.assign(authorizationUrl)`; xử lý 401, 409, 2FA (`handledElsewhere`); reset spinner khi bfcache (:166-172). Mẫu xóa query bằng `router.replace`: `components/tickee/notice-toast.tsx:27`. Banner hiện cả trên tab Cài đặt, nên phải phản ứng khi `searchParams` đổi, không chỉ khi mount.
- SĐT: `csvBuyerPhone` (`packages/contracts/src/event-orders.ts:360-363`) dùng ở `api/reporting/event-orders-csv.ts:69`, `api/integration/sheet-rows.ts:75`. `localBuyerPhone` (`contracts/src/order.ts:95-97`) dùng ở `orders-tab.tsx:9, 229, 330`, `order-sheet.tsx:8, 94`, và checkout (`lib/order/checkout-form.ts:36`, giữ nguyên).
- Test đang ghim hành vi cũ: `apps/web/test/status-notices.test.ts:254-264` (href banner), `apps/web/e2e/status-banners.spec.ts:635, 655-657`, `apps/web/e2e/event-orders.spec.ts:303, 341, 520` (SĐT `0912345678`).
- Mục hoãn `saveBlob` (`deferred-work.md`, "Deferred from: review Story 6.3", `story: E5-3`): spec này làm, nên đóng mục.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/src/modules/integration/sheet-connection-store.ts` -- `keep` chèn với `markedAt: sql\`'epoch'\``; sửa comment `markDirty`, `dirtyRowsOf` -- thay đổi mới luôn đứng trước dòng điền cột
- [x] `apps/api/test/integration/sheet-flush.test.ts` -- thêm test chiều ngược sau :297: `mark(fresh)` trước, rồi 501 dòng `keep` (kèm cả `fresh.id`) → `flush` cho `{ appended: 500, more: true }`, `fresh.code` có trên Sheet, còn 2 dòng bẩn không có `fresh.id` -- giữ S1
- [x] `apps/api/test/integration/sheet-flush-worker.test.ts` -- cạnh test cấu hình queue (:197), assert `SHEET_FLUSH_WINDOW_SECONDS + 10 <= 60` -- giữ ngân sách 1 phút (S6)
- [x] `apps/api/test/integration/sheet-row-changed.test.ts` -- lần quét đầu dùng `scanId` cố định; thêm lần quét lại cùng `scanId`: body bằng lần đầu (`outcome: 'ok'`), số job `sheet_row_changed` không đổi; sửa comment :182 -- chạy đúng nhánh phát lại (S7)
- [x] `apps/web/lib/download.ts` (mới) -- `saveBlob(blob, filename)`: tạo `<a download>`, click, gỡ, thu hồi URL sau 40 giây (như FileSaver.js) -- một helper chung (D3)
- [x] `apps/web/lib/reporting/orders.ts`, `apps/web/app/(public)/bao-mat/totp/enroll-form.tsx` -- bỏ bản riêng, dùng `@/lib/download` -- hết chép lặp
- [x] `apps/web/test/download.test.ts` (mới) -- giả `document`, `URL` và đồng hồ: URL chưa thu hồi trước 40 giây, thu hồi sau 40 giây; thẻ `a` có `download` đúng tên -- giữ D3
- [x] `packages/contracts/src/google-sheets.ts` -- thêm helper đường dẫn Cài đặt kèm cờ kết nối lại (vd. `eventSheetsReconnectPath(orgId, eventId)` = `eventSettingsPath(…)` + `&ket-noi-lai=1`), kèm test contracts -- một nguồn cho cờ
- [x] `apps/web/lib/reporting/status-notices.ts` -- action của `sheets_auth_revoked` dẫn tới đường dẫn có cờ; cập nhật `apps/web/test/status-notices.test.ts:254-264` -- banner bắt đầu OAuth
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/google-sheets-section.tsx` -- đọc cờ qua `useSearchParams()`: có cờ và kết nối `auth_revoked` thì `router.replace` bỏ cờ rồi gọi đúng mutation của nút "Kết nối lại", một lần; phản ứng cả khi `searchParams` đổi trên chính tab Cài đặt -- banner bắt đầu OAuth
- [x] `apps/web/e2e/status-banners.spec.ts` -- sửa kỳ vọng href (:635, :655-657); thêm ca: bấm "Kết nối lại" trên banner → gọi `POST …/google-sheets/connect` và chuyển tới `authorizationUrl`; Back về Cài đặt không gọi lại -- giữ hành vi banner
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/orders-tab.tsx`, `order-sheet.tsx` -- hiển thị SĐT bằng `csvBuyerPhone`; nếu tên gây hiểu nhầm thì thêm bí danh trung tính trong contracts (vd. `displayBuyerPhone`) và dùng nó -- SĐT cùng định dạng
- [x] `apps/web/e2e/event-orders.spec.ts` -- kỳ vọng SĐT "0912 345 678" ở :303, :341, :520 -- giữ định dạng
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- nối vào `note` của `epic-6-retro-e6-5-no-ky-thuat` (thêm `note` nếu chưa có) câu: "Dời hạn (28/11/2026, Mason chốt ở E6-4): tách orders-tab.tsx trước Story 7.2, cùng PR với đặc tả cột Đơn; trạng thái Google Sheets ở Cài đặt dùng useLiveResource trước kết nối Sheets thật đầu tiên (cùng E6-1, E6-2)"; không đổi `status` -- ghi hạn mới
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- dưới mục `saveBlob` ("Deferred from: review Story 6.3", `story: E5-3`) thêm dòng `- Đã xử lý (<ngày>, E6-4): mục ngay trên đã làm ở \`_bmad-output/implementation-artifacts/spec-epic-6-e6-4-sua-nho.md\`. Bằng chứng: \`apps/web/lib/download.ts:<dòng>\`.` -- đóng mục giao nhầm đích

**Acceptance Criteria:**
- Given Sự kiện có kết nối Sheet, một thay đổi `bump` có trước và hơn 500 dòng `keep` chèn sau, when flush chạy, then dòng của thay đổi đó lên Sheet ở lượt đầu.
- Given Owner hoặc Admin thấy banner "Mất quyền ghi Google Sheets", when bấm "Kết nối lại", then trình duyệt chuyển thẳng tới trang ủy quyền Google, không phải bấm lần hai; quay lại bằng Back thì không mở OAuth lần nữa.
- Given kết nối không `auth_revoked` (đã kết nối lại ở tab khác), when mở đường dẫn có cờ, then không bắt đầu OAuth, cờ bị xóa khỏi URL.
- Given một Đơn có SĐT `+84912345678`, when xem danh sách, `Sheet` chi tiết, CSV và Google Sheet, then cả bốn chỗ hiện "0912 345 678".

## Implementation Notes

- **Thực hiện (28/11/2026):** `keep` chèn `marked_at = 'epoch'`; test chiều ngược đỏ trên `markDirty` cũ, xanh sau khi sửa. `saveBlob` chung ở `apps/web/lib/download.ts` (`OBJECT_URL_TTL_MS = 40_000`). Banner: action đổi tên `eventSettings` → `sheetsReconnect` (không còn trỏ tab Cài đặt trơn); `eventSheetsReconnectPath`, `SHEETS_RECONNECT_PARAM` ở contracts. `google-sheets-section.tsx` quyết định khi trạng thái đã tải và không đang tải lại (`staleTime` 30 giây: trong cùng phiên, cache cũ `auth_revoked` có thể mở OAuth sau khi tab khác đã kết nối lại; api trả 409, đi đường lỗi sẵn có). SĐT: `displayBuyerPhone` là bí danh của `csvBuyerPhone`. Thêm hai ca e2e ngoài Tasks ở `event-google-sheets.spec.ts` (cờ khi không mất quyền; cờ gặp 409).
- **Kiểm chứng (28/11/2026):** `pnpm typecheck` sạch; `pnpm turbo lint:deps --force` 0 vi phạm; `pnpm test` xanh (contracts 414, web 518, api 1997); `pnpm test:e2e` 1443 xanh, 1 đỏ ở `e2e/event-image.spec.ts:346` (không dính E6-4; chạy riêng 10 lần đỏ 1). Đã ghi "Gặp lại" dưới mục hoãn E2-8 của test này. Chưa thử CSV vài MB trên Safari/Firefox thật; 40 giây theo FileSaver.js.
- **Sau review (28/11/2026):** 9 patch. Cờ: chỉ `=1` mới bắt đầu; bỏ cờ bằng `window.history.replaceState` (không vòng RSC); gặp cờ thì `refetch` và chỉ quyết định khi `dataUpdateCount` vượt giá trị lúc thấy cờ, kiểm lại `auth_revoked` ngay trước khi gọi; tải lỗi thì thôi. Thêm e2e cờ đến trên cache "Đã kết nối" cũ (`status-banners.spec.ts`). Comment `orders-tab.tsx`, `schema.ts`; chữ hai dòng trong `deferred-work.md`; note E6-5 ghi "thay cho điều kiện …". Kiểm chứng lại: `pnpm typecheck`, `pnpm turbo lint:deps --force` (web 300 module, api 368: 0 vi phạm), `pnpm test` (contracts 414, web 518, api 1997), `pnpm test:e2e` 1446/1446 xanh.

## Spec Change Log

## Review Triage Log

Lượt 1 (28/11/2026): Blind Hunter (BH) 13, Edge Case Hunter (EC) 3, Verification Gap (VG) 1 gap + 1 khác.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|---|
| 1 | VG (gap) | Điều kiện `!query.isFetching` của cờ không có test giữ: không test nào vào với cờ khi đang tải lại trên cache khác server | medium | Gap đã kiểm sẵn của lớp VG | patch (nhóm A) |
| 2 | VG khác, BH | Cờ xuất hiện khi đang ở tab Cài đặt, cache "Đã kết nối" cũ và không tải lại: bỏ cờ, không mở OAuth, trái AC2 | medium | `sheetsRefetchInterval` trả `false` cho `active` (`lib/integration/google-sheets.ts:60-64`); banner poll 10 giây; `loaded` đúng, `revoked` sai trên cache cũ (`google-sheets-section.tsx:205-210`) | patch (nhóm A) |
| 3 | EC | Cờ trong 30 giây `staleTime`: cache `auth_revoked` cũ coi như đã tải, gọi `POST …/connect` rồi toast 409 thay vì chỉ bỏ cờ | low | Cùng chỗ; api trả 409, đường lỗi có sẵn | patch (nhóm A) |
| 4 | EC | Giữa `router.replace` và lúc URL đổi, lần tải lại thấy `active` nhưng vẫn `startConnect` | low | `autoReconnect.current` đặt từ lượt có cờ, lượt sau không xét lại `revoked` (`:217-219`) | patch (nhóm A) |
| 5 | EC | `keep` chèn mọi Đơn trong một câu: trên 32.767 Đơn vượt 65.535 tham số bind | low | Có từ trước (bản cũ cũng chèn một câu, 2 tham số mỗi dòng); `sql\`'epoch'\`` không thêm tham số. Ngoài quy mô MVP (NFR-3: 5.000 Người mua); sửa cần chia lô | reject (low, hiếm, có từ trước) |
| 6 | BH | Bỏ cờ bằng `router.replace` gây một vòng RSC trước khi mở OAuth; thư mục dùng `window.history.replaceState` | low | `event-tabs.tsx:97-109` dùng `replaceState` vì lý do này | patch |
| 7 | BH | `searchParams.has` nhận cả `?ket-noi-lai=0` hay rỗng, trong khi hợp đồng là `=1` | low | Đọc `google-sheets-section.tsx:162` | patch (`get(…) === '1'`) |
| 8 | BH | Không có e2e cho 401, 2FA, lỗi GET trên đường cờ | false | Đường cờ gọi đúng mutation của nút; các nhánh lỗi của mutation đã có test (`event-google-sheets.spec.ts:146, 161, 174, 306`); `returnTo` sau 401 không mang cờ là an toàn hơn | reject |
| 9 | BH | Dòng "Đã xử lý" của mục `saveBlob` đóng hết mục dù chưa kiểm Safari/Firefox thật | low | Mục là review maybe-false; hướng sửa (giữ URL 40 giây) đã áp nên không còn phụ thuộc kết quả kiểm, nhưng dòng đóng không nói rõ | patch (ghi rõ chữ) |
| 10 | BH | Dòng "Gặp lại" của E6-4 thiếu project, dòng lỗi, lệnh chạy lại | low | So với dòng E4-10 ngay trên | patch |
| 11 | BH | Comment `orders-tab.tsx:223` còn "SĐT dạng quen nhập (`0912345678`)" | low | Đọc tại chỗ | patch |
| 12 | BH | Ý nghĩa `marked_at = 'epoch'` chỉ ghi ở `sheet-connection-store.ts`, `schema.ts` vẫn coi là giờ thật | low | `integration/schema.ts:70-86` | patch (comment) |
| 13 | BH | Test không assert giá trị epoch; không test Đơn trong lô `keep` rồi đổi | false | Test chiều ngược đỏ nếu bỏ epoch (VG xác nhận); ca `keep` rồi `bump` là test có sẵn `sheet-flush.test.ts:278` | reject |
| 14 | BH | Số `10` trơn trong assert ngân sách; suite cần Postgres | low | Mọi test api đã cần Postgres (`global-setup.ts`); hằng số chung thêm bề mặt export | reject (low, sửa không trực tiếp) |
| 15 | BH | Note dời hạn E6-5 không nói thay cho điều kiện cũ; `action` vẫn ghi "trước story đầu tiên chạm lại" | low | Tiền lệ note E4-10 ghi "thay cho điều kiện …" | patch (thêm cụm "thay cho …") |
| 16 | BH | E6-4 trong `sprint-status.yaml` vẫn `open` | false | On Complete đặt `done` | reject |
| 17 | BH | `displayBuyerPhone` là bí danh hàm CSV, đổi CSV sẽ đổi giao diện | false | Intent đòi cùng một định dạng ở bốn chỗ; gắn chung là có chủ đích | reject |
| 18 | BH | Spec mà dòng đóng mục trỏ tới chưa được track | false | Spec commit cùng thay đổi ở bước trình bày | reject |

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi
- `pnpm turbo lint:deps --force` -- expected: 0 vi phạm
- `pnpm test` -- expected: xanh; trọng tâm `apps/api/test/integration/sheet-flush.test.ts`, `sheet-flush-worker.test.ts`, `sheet-row-changed.test.ts`, `apps/web/test/download.test.ts`, `status-notices.test.ts`, test contracts của helper mới
- `pnpm test:e2e` -- expected: xanh; trọng tâm `e2e/status-banners.spec.ts`, `e2e/event-orders.spec.ts`, `e2e/totp.spec.ts`
