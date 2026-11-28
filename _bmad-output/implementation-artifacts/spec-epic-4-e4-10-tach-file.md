---
title: 'E4-10 (phần tách file): tách payment-service.ts, review-queue.tsx, contracts/organizer.ts'
type: 'refactor'
created: '2026-11-28'
status: 'done'
route: 'dispatch'
baseline_commit: 'b24f9c2d52ee0326eb6156334a163770a35af60e'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Ba file trên 600 dòng của action item E4-10 (`organizer/payment-service.ts` 716, `can-xu-ly/review-queue.tsx` 604, `contracts/organizer.ts` 628) mang điều kiện "tách trước story đầu tiên chạm lại". Retro Epic 6 (G2) thấy điều kiện này khiến story né file thay vì tách (6.1 bỏ thao tác Cần xử lý, 6.4 dùng lại quyền để khỏi sửa `contracts/organizer.ts`). Mason đặt hạn cứng: tách trước Story 7.1 (28/11/2026, E6-6).

**Approach:** Tách mỗi file thành các file nhỏ theo trách nhiệm, cùng thư mục (contracts: thư mục con `organizer/`). File gốc giữ nguyên đường dẫn và mọi tên export (giữ phần lõi, re-export phần đã chuyển), nên không chỗ nào ngoài ba file phải đổi import. Kèm sửa các comment cũ về đọc Token mà `deferred-work.md` giao cho lần tách `contracts/organizer.ts`. Spec này chỉ làm phần tách file của E4-10: action item `epic-4-retro-e4-10-no-ky-thuat` không thành `done`, chỉ nối `note`.

**Quyết định (Mason, 28/11/2026):** mục hoãn "Các mục Hoãn của retro Epic 4 nằm ngoài action item chưa có trong file này: F2 …, F3 …, F5 …" (`story: E4-10`) để lại ở E4-10. Spec này thêm `note` cho E4-10 nêu ba file F3 (`organizer/payout-account.service.ts` 716 dòng, `su-kien/ticket-types-editor.tsx` 717, `su-kien/purchase-form-editor.tsx` 903) với điều kiện "tách trước story đầu tiên mở rộng file đó", để luật "Action item có điều kiện thứ tự" và "không né file" bắt được. F2, F5 vẫn mở ở E4-10.

## Boundaries & Constraints

**Always:**
- Refactor thuần: không đổi hành vi, hợp đồng HTTP, schema Zod, mã lỗi, markup, thuộc tính `data-*`, ARIA hay thứ tự focus. Code chuyển nguyên văn; doc comment chuyển theo code, chỉ sửa câu nói sai chỗ đặt.
- Giữ mọi tên export của ba file gốc, kể cả export chưa ai dùng (`suspendedOrganizationIds`, `PAYMENT_SERVICE_PROBE_QUEUE`, `PaymentServiceProbeOutcome`, `PaymentServiceProbePath`, `PaymentServiceSettings`, `ResumeInput`). Không đổi import ở file nào khác, trừ comment trỏ chỗ đặt.
- Không tạo vòng import: luật `no-circular` của dependency-cruiser tính cả import type. File mới không bao giờ import file gốc của nó (`./payment-service.js`, `./review-queue`, `../organizer.js`). Re-export kiểu dùng `export type { … }` (`isolatedModules`).
- Không file nào sau khi tách (mới hay còn lại) dài quá 300 dòng.

**Never:**
- Không thêm hay bớt provider Nest; không sửa danh sách provider ở `organizer.module.ts` và `invitation-jobs.ts`.
- Không gom `Field`/`SheetSection` của `review-item-detail.tsx` với bản ở `su-kien/[eventId]/order-sheet.tsx`; không tách hook focus (`openItem`, `leaveItem`, `focusRow`, `returnFocus`) hay hai effect chuyển hướng 401 của `review-queue.tsx`.
- Không dùng `contracts/src/organizer/index.ts` thay cho `organizer.ts`: NodeNext không phân giải `./organizer.js` thành thư mục, nên 4 file src và 5 test đang import `./organizer.js` sẽ gãy.
- Phần test của E4-10 để lại cho action item E4-10, hạn cũ "cùng E4-3": test giả `Date` cho chốt link và `checkoutUrl`, `dbClock` của `markPaid`, `ended_manually_at` sang `dbNow(tx)` (các mục `deferred-work.md` có "Story nhận (21/11/2026, E4-8): action item E4-10" ở mục test giả `Date`, `dbClock`, `ended_manually_at`, và mục "E4-10 phần test").
- `defineCronQueue` chung kèm dead-letter (gồm `event.revalidate-public-page` và cảnh báo `identity.purge-expired`) để lại cho action item E4-10, hạn cũ.
- Không tách ba file F3, không làm F2, F5 (Quyết định ở trên): để lại cho action item E4-10.

</frozen-after-approval>

## Code Map

**`apps/api/src/modules/organizer/payment-service.ts`** (716 dòng). Người ngoài mô-đun đi qua `organizer/index.ts` (10 tên); nhập thẳng đường dẫn: `organizer.module.ts`, `invitation-jobs.ts`, `payout-account.service.ts`, `payment-service.controller.ts`, `test/organizer/payment-service.test.ts`. Không test nào `vi.mock` đường dẫn này; `vi.spyOn(PaymentServiceQueues.prototype, 'ready')` vẫn chạy qua re-export.
- L1–68 import và comment đầu file (AD-32): ở lại.
- L70–73: `UUID`, `organizationNotFound` (chỉ phần admin dùng) → `payment-service-admin.ts`; `notAMember` (chỉ `PaymentServiceService`) ở lại.
- L75–114 read model trạng thái (`PaymentServiceRow`, `paymentServiceStateDto`, `paymentServiceStateOf`, `stateColumns` riêng tư, dùng ở L110, 505, 630) → `payment-service-state.ts`, export `stateColumns` để dùng trong mô-đun.
- L116–142 `PAYMENT_SERVICE_RESUMED_QUEUE`, `PaymentServiceQueues` → `payment-service-queues.ts`.
- L144–306 cờ tạm ngừng (`PaymentServiceSuspension`, `SuspensionInput`, `suspendPaymentService`, `ResumeInput`, `resumePaymentService`, `SuspensionResult`, `applySuspension`) cộng L673–716 hook cho tài khoản nhận tiền (`resumeAfterNewKey`, `resumeAfterDefaultChanged`) → `payment-service-flag.ts`, export `applySuspension` (prober gọi ở L441).
- L308–483 dò (`PAYMENT_SERVICE_SETTINGS`, `PaymentServiceSettings`, `paymentServiceSettings`, `PaymentServiceProbeOutcome`, `PaymentServiceProbePath`, `PaymentServiceProber`, `OWNER_CONFIRMED_REASONS`, `isOwnerConfirmed`, `probeableReason`) → `payment-service-probe.ts`, export `probeableReason` (dùng ở L552).
- L485–542 `PaymentServiceService`: ở lại.
- L544–616 job dò theo lịch (`suspendedOrganizationIds`, `PAYMENT_SERVICE_PROBE_CRON`, `PAYMENT_SERVICE_PROBE_QUEUE`, `PaymentServiceProbeWorker`) → `payment-service-probe-jobs.ts`.
- L618–671 admin (`listSuspendedPaymentServices`, `resumePaymentServiceByPlatformAdmin`) → `payment-service-admin.ts`.
- `organizer/schema.ts:34`: comment trỏ `payment-service.ts`, đổi sang `payment-service-flag.ts`.

**`apps/web/app/(dashboard)/btc/[orgId]/can-xu-ly/review-queue.tsx`** (604 dòng, `'use client'`). Chỉ `page.tsx` (server component) import `{ ReviewQueueView }`. Không test nào import theo đường dẫn. Thư mục đã có `review-actions.tsx`, `match-dialog.tsx`. Tiền lệ tách phẳng: `tai-khoan-nhan-tien/` (7 file và `shared.tsx`).
- L62 `PAGE_TITLE`, L65 `type OpenItem`: ItemSheet và view cùng dùng → `review-queue-shared.ts`.
- L68–189 `AmountLine`, `TypeBadge`, `ReviewTable`, `ReviewList`, `QueueSkeleton` → `review-queue-list.tsx`.
- L192–294 `Field`, `SheetSection`, `ItemDetail` → `review-item-detail.tsx`.
- L300–394 `ItemSheet` (query, chuyển hướng 401, render `ReviewActions`) → `review-item-sheet.tsx`.
- L397–410 `EventFilterChip` → `event-filter-chip.tsx`.
- L413–427 `useBrowserOnline` → `use-browser-online.ts`.
- L438–604 `ReviewQueueView`: ở lại.
- Tên file tránh tên đặc biệt của Next (`page`, `layout`, `loading`, `error`, `not-found`, `template`, `default`, `route`, `icon`, `opengraph-image`). Không tạo thư mục con.

**`packages/contracts/src/organizer.ts`** (628 dòng). `index.ts` có `export * from './organizer.js'`; `package.json` chỉ export `"."`. Không ai import đường dẫn sâu. Trong gói, `reporting.ts`, `notifications.ts`, `admin.ts`, `event.ts` và 5 test import `./organizer.js`. Không tên export nào trùng file contracts khác.
- L5–65 vai trò và quyền → `organizer/roles.ts`.
- L67–165 BTC, thành viên của mình, đường dẫn dashboard → `organizer/organization.ts`.
- L167–243 lời mời và thành viên (`InviteAdminRequest` dùng `EmailAddress` của `../identity.js`) → `organizer/members.ts`.
- L245–381 credential Tingee và tài khoản nhận tiền, cộng L503–523 `PayoutAccountOverview` (đang nằm dưới tiêu đề dịch vụ thanh toán, dùng `PaymentServiceState`) → `organizer/payout-account.ts`.
- L383–501 dịch vụ thanh toán → `organizer/payment-service.ts`. Phụ thuộc một chiều: `payout-account.ts` → `payment-service.ts`.
- L525–628 Token (đọc và cảnh báo) → `organizer/token.ts`.
- `organizer.ts` còn lại là barrel `export * from './organizer/<x>.js'`. File con import nhau trực tiếp, không re-export nhau (tránh trùng tên TS2308).

**Comment cũ về đọc Token** (mục `deferred-work.md` "Câu "mỗi lần xem một lần đọc"…", Story nhận E4-10 "Sửa comment cùng lúc tách `contracts/organizer.ts`"). Từ E4-3 phần B, các lần xem cùng BTC, cùng credential dùng chung lời gọi đang chạy và kết quả của nó thêm 5 giây sau khi xong (chỉ trong bộ nhớ tiến trình); `readAt` là giờ của lần đọc thật từ Tingee. Chép cách diễn đạt từ JSDoc phía api (`organizer/token.service.ts`), vốn đã đúng.
- `contracts/src/organizer.ts:526` ("…mỗi lần xem, không lưu") và `:544-545` (`readAt` "lúc api đọc", "mỗi lần xem là một lần đọc mới"), sau khi chuyển sang `organizer/token.ts`.
- `apps/web/app/(dashboard)/btc/[orgId]/token/page.tsx:12`, `token-view.tsx:73-74`.
- `_bmad-output/planning-artifacts/epics.md:1473` (AC 4.5 "đọc trực tiếp từ Tingee mỗi lần xem").

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/src/modules/organizer/payment-service-{state,queues,flag,probe,probe-jobs,admin}.ts` -- tạo theo Code Map; mỗi file một comment đầu ngắn nêu phần nào của AD-32 -- tách theo trách nhiệm
- [x] `apps/api/src/modules/organizer/payment-service.ts` -- giữ comment đầu, `notAMember`, `PaymentServiceService`; re-export mọi tên đã chuyển (`export { … } from`, `export type { … } from`) -- import cũ không đổi
- [x] `apps/api/src/modules/organizer/schema.ts` -- sửa comment L34 trỏ file mới -- comment đúng chỗ đặt
- [x] `apps/web/app/(dashboard)/btc/[orgId]/can-xu-ly/{review-queue-shared.ts,review-queue-list.tsx,review-item-detail.tsx,review-item-sheet.tsx,event-filter-chip.tsx,use-browser-online.ts}` -- tạo theo Code Map; file `.tsx` có `'use client'` như file cùng thư mục -- tách theo trách nhiệm
- [x] `apps/web/app/(dashboard)/btc/[orgId]/can-xu-ly/review-queue.tsx` -- giữ `'use client'` và `ReviewQueueView`, import từ file mới -- `page.tsx` không đổi
- [x] `packages/contracts/src/organizer/{roles,organization,members,payout-account,payment-service,token}.ts` -- tạo theo Code Map -- tách theo miền
- [x] `packages/contracts/src/organizer.ts` -- thành barrel `export *` -- `index.ts` và người import không đổi
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- nối vào `note` của `epic-4-retro-e4-10-no-ky-thuat` câu: "Tách file (28/11/2026, spec-epic-4-e4-10-tach-file.md): xong payment-service.ts, review-queue.tsx, contracts/organizer.ts. F3 (Mason chốt 28/11/2026): tách organizer/payout-account.service.ts, su-kien/ticket-types-editor.tsx, su-kien/purchase-form-editor.tsx trước story đầu tiên mở rộng file đó. Còn mở: phần test, defineCronQueue, F2, F5"; không đổi `status` (On Complete đặt `in-progress`) -- luật điều kiện thứ tự bắt được F3
- [x] `packages/contracts/src/organizer/token.ts`, `apps/web/app/(dashboard)/btc/[orgId]/token/page.tsx`, `apps/web/app/(dashboard)/btc/[orgId]/token/token-view.tsx`, `_bmad-output/planning-artifacts/epics.md` -- sửa comment và AC 4.5 về đọc Token theo Code Map -- đóng mục hoãn giao E4-10

**Acceptance Criteria:**
- Given cây code sau khi tách, when chạy `wc -l` trên ba file gốc và mọi file mới, then không file nào quá 300 dòng.
- Given mọi file ngoài ba file gốc, file mới, `schema.ts`, bốn chỗ sửa comment và `sprint-status.yaml`, when xem `git diff`, then không có thay đổi.
- Given bộ kiểm chứng ở Verification, when chạy, then tất cả xanh, `lint:deps` 0 vi phạm (không vòng import mới).
- Given `git diff -M` của ba file gốc, when so phần code đã chuyển với bản gốc, then chỉ khác import, từ khóa `export` thêm cho `stateColumns`, `applySuspension`, `probeableReason`, comment đầu file mới và các comment ở Code Map.

## Implementation Notes

- **Kết quả tách (28/11/2026):** `payment-service.ts` 716 → 129 dòng, `review-queue.tsx` 604 → 216, `contracts/organizer.ts` 628 → 7 (barrel). File dài nhất sau khi tách: `payment-service-flag.ts` 220 dòng. Thêm chữ `export` cho `stateColumns`, `applySuspension`, `probeableReason` và cho các component, hook mà `review-queue.tsx` giờ import từ file mới. `use-browser-online.ts` có `'use client'` như các hook khác. JSDoc `TokenBalanceReading` chép cách nói của `token.service.ts` ("không lưu ở DB, Redis, audit hay log").
- **Kiểm chứng (28/11/2026):** `pnpm typecheck` sạch; `pnpm turbo lint:deps --force` 0 vi phạm (api, web); contracts build và test xanh (412); `pnpm test` xanh (api 1995, web 516, contracts 412); `pnpm test:e2e` 1437 xanh, 1 đỏ ở `e2e/event-image.spec.ts:346` (android-chromium, không dính E4-10), chạy lại riêng `--repeat-each=3`: 108/108 xanh. Đã ghi "Gặp lại" dưới mục hoãn E2-8 của test này. Container Postgres, Mailpit, MinIO được bật bằng `docker compose up -d --wait` để chạy test api.
- **Sau review (28/11/2026):** 5 patch (comment `token-view.tsx`, `lib/organizer/api.ts`, ghi chú dùng chung 5 giây chuyển sang JSDoc `TokenOverview`, bản đồ file ở comment đầu `payment-service.ts`, tiền tố đường dẫn trong note `sprint-status.yaml`). Kiểm chứng lại: `pnpm typecheck`, `pnpm turbo lint:deps --force` (api 368 module, web 299: 0 vi phạm), contracts build và test (412), `pnpm test` (api 1995, web 516, contracts 412) đều xanh; `pnpm test:e2e` 1437 xanh, 1 đỏ lại ở `e2e/event-image.spec.ts:346` dòng 376 (android-chromium), chạy riêng `--repeat-each=3`: 108/108 xanh.
- **Đối chiếu diff:** lọc dòng thêm không có trong dòng xóa: chỉ còn import, comment đầu file mới, dòng re-export, chữ `export`, comment Token, `schema.ts:34`, note `sprint-status.yaml`.

## Spec Change Log

## Review Triage Log

Lượt 1 (28/11/2026): Blind Hunter (BH) 15, Edge Case Hunter (EC) 3, Verification Gap (VG) 0.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|---|
| 1 | BH | `token-view.tsx:310-311` còn "mỗi lần đọc là một lời gọi Tingee", trái với comment đầu file vừa sửa | low | Đọc tại chỗ: comment `useQuery` chưa sửa | patch |
| 2 | BH | `lib/organizer/api.ts:43` còn "mỗi lần tải là một lời gọi Tingee" | low | Đọc tại chỗ | patch |
| 3 | BH | `TOKEN_INTRO` (`lib/organizer/token.ts:21`) "đọc trực tiếp mỗi lần mở trang" | low | Chữ trên giao diện; mỗi lần mở trang vẫn gọi api. Intent cấm đổi chữ hay markup | reject (ngoài intent) |
| 4 | BH | `epic-4-context.md:38` "mỗi lần xem" | low | Tài liệu của epic đã đóng, tiền lệ không sửa (E4-7, E5-4, E6-3) | reject |
| 5 | BH | Tên test `e2e/token.spec.ts:165` "đọc lại, giờ đọc mới" | false | Test dùng api giả; web vẫn gọi api mỗi lần mở trang, nên tên test đúng với hành vi của web | reject |
| 6 | BH | Ghi chú dùng chung 5 giây đặt ở `TokenBalanceReading` (chỉ biến thể `ok`) nhưng nói cả `unavailable`; JSDoc `TokenOverview` vẫn "một lần đọc … không lưu" | low | Đọc `organizer/token.ts:20-26, 89-95` | patch |
| 7 | BH | Mục hoãn comment Token (`deferred-work.md:1151-1153`) chưa có dòng "Đã xử lý" | false | On Complete, mục "Mục hoãn trong `deferred-work.md`" bước 4 ghi dòng này | reject |
| 8 | BH | Mục F2/F3/F5 chưa ghi quyết định của Mason; note F3 bỏ `review-actions.ts` không nói lý do | false | On Complete bước 5 ghi "Story nhận" theo quyết định đã có trong khối frozen, kèm lý do `review-actions.ts` còn 453 dòng | reject |
| 9 | BH | Điều kiện F3 dạng có điều kiện, "mở rộng" khác "chạm", đường dẫn rút gọn | false | Là quyết định của Mason trong khối frozen; luật thứ tự liệt kê "các cụm như", không đóng; tên file vẫn duy nhất trong repo | reject |
| 10 | BH | Note `sprint-status.yaml` dẫn spec thiếu tiền tố `_bmad-output/implementation-artifacts/`; `action` mâu thuẫn note | low | Note anh em dùng đường dẫn đầy đủ. Phần `action` sai: note luôn được đọc cùng `action` (luật điều kiện thứ tự) | patch (tiền tố) |
| 11 | BH | Comment đầu `payment-service.ts` tả cờ, dò, lý do Owner xác nhận nhưng code đã ở file khác, không có bản đồ file | low | Đọc `payment-service.ts:18-42` | patch |
| 12 | BH | `applySuspension`, `probeableReason`, `stateColumns` export không đánh dấu nội bộ | false | `organizer/index.ts` không xuất ba tên này; luật `module-public-api-only` chặn mô-đun khác import | reject |
| 13 | BH | `use-browser-online.ts` nên ở `lib/`; trùng theo dõi `navigator.onLine` với `use-live-resource.ts` | low | Chỗ đặt do Code Map của spec chọn; trùng lặp có từ trước | reject (sửa là đổi spec) |
| 14 | BH | Không có kiểm tra CI về độ dài file | false | Không phải lỗi của thay đổi này; retro G2 đòi hạn cứng, đã có | reject |
| 15 | BH | `test/organizer/payment-service.test.ts` 1.423 dòng không tách, không ai theo dõi | false | Không nằm trong E4-10 hay retro; không nêu được hại cụ thể | reject |
| 16 | BH | `'use client'` ở file con là thừa; plugin TS của Next cảnh báo props hàm | low | Spec (Task web) yêu cầu `'use client'` như file cùng thư mục (`review-actions.tsx`, `match-dialog.tsx`); chỉ là cảnh báo IDE | reject (sửa là đổi spec) |
| 17 | BH | Comment đầu `payment-service-probe-jobs.ts` nói `PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES`, JSDoc worker nói "5 phút" | false | `PAYMENT_SERVICE_PROBE_INTERVAL_MINUTES = 5` (`contracts/src/organizer/payment-service.ts:61`) | reject |
| 18 | BH | AC 4.5 mới không nói người dùng thấy gì khi "Tải lại" trong 5 giây | false | AC đã nói dùng chung kết quả 5 giây, tức cùng số và cùng "Đọc lúc"; `token-view.tsx` ghi rõ | reject |
| 19 | EC | Lý do đổi trong lúc dò gọi Tingee thì nhánh `suspended` của dò ghi đè lý do mới (`payment-service-probe.ts:145-160`, `applySuspension` không CAS theo lý do) | low | Code chuyển nguyên văn, có từ trước. Hiếm: BTC `suspended` Tạm ngừng bán Hạng vé có phí nên gần như không có `create-link` trong cửa sổ một lời gọi Tingee; lần `create-link` sau đặt lại lý do. Sửa cần thêm tham số CAS | reject (low, hiếm, sửa không trực tiếp) |
| 20 | EC | Diff sửa `deferred-work.md`, ngoài danh sách file của AC | false | Dòng "Gặp lại" do luật "Test đỏ rồi xanh" (E6-6) bắt buộc; sửa là đổi AC của spec | reject |
| 21 | EC | AC chỉ kể ba tên api được thêm `export`, diff còn thêm cho các component web | false | Implementation Notes đã ghi; sửa là đổi AC của spec | reject |

## Verification

**Commands:**
- `pnpm typecheck` -- expected: không lỗi ở mọi workspace
- `pnpm turbo lint:deps --force` -- expected: 0 vi phạm
- `pnpm --filter @tickee/contracts build && pnpm --filter @tickee/contracts test` -- expected: xanh
- `pnpm test` -- expected: xanh (api, web, contracts); trọng tâm `apps/api/test/organizer/payment-service.test.ts`, `organizer/payout-account.test.ts`, `admin/closed-beta.test.ts`, `ordering/payment-link.test.ts`, `reporting/organization-live.test.ts`
- `pnpm test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`; trọng tâm `e2e/review-queue.spec.ts`, `e2e/dashboard-shell.spec.ts`, `e2e/event-orders.spec.ts`, `e2e/payout-account.spec.ts`, `e2e/token.spec.ts`
