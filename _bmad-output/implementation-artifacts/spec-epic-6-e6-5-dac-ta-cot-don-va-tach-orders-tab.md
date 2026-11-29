---
title: 'E6-5 (phần trước Story 7.2): đặc tả cột Đơn dùng chung và tách orders-tab.tsx'
type: 'refactor'
created: '2026-11-29'
status: 'done'
route: 'dispatch'
baseline_commit: '1aad36f8d8f68f25f2c9df8969bffdc482927901'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** CSV danh sách Đơn (6.3) và Google Sheet (6.5) có hai danh sách cột riêng (`EVENT_ORDERS_CSV_COLUMNS`, `GOOGLE_SHEET_ORDER_COLUMNS`). 12 cột trùng tiêu đề, và hai hàm dựng dòng lặp cùng một luật giá trị (SĐT, Vé, thời gian, chỉ có số check-in khi có Vé `valid`). Story 7.2 sắp thêm CSV danh sách hoàn tiền, có các cột Người mua, SĐT, email, mã Đơn và thời điểm thanh toán. Không có đặc tả chung thì 7.2 sẽ tạo ra bản thứ ba (retro Epic 6 F4). `orders-tab.tsx` dài 580 dòng và 7.2 sẽ chạm lại. Action item `epic-6-retro-e6-5-no-ky-thuat` hẹn làm cả hai việc trước Story 7.2, trong cùng một PR (Mason chốt 28/11/2026).

**Approach:** Thêm một đặc tả cột Đơn ở `packages/contracts`, cạnh chuẩn CSV và mã cột Sheet đã có ở đó. Mỗi cột có mã ổn định, tiêu đề và hàm lấy giá trị. CSV và Sheet chọn cột từ đặc tả, giữ nguyên thứ tự, tiêu đề, giá trị và mọi tên export hiện có, nên file CSV và ô ghi lên Sheet không đổi một byte. Tách `orders-tab.tsx` thành các file cùng thư mục theo trách nhiệm, chỉ refactor. Spec chỉ làm phần trước 7.2 của E6-5, đúng phạm vi Mason nêu khi gọi Build: action item không chuyển `done`, chỉ được nối thêm `note`.

## Boundaries & Constraints

**Always:**
- Chỉ refactor, không đổi hành vi:
  - byte của CSV giữ nguyên: BOM, thứ tự cột, tiêu đề, cách thoát ô, `csvDigitsAsText` chỉ áp cho ô câu trả lời;
  - giá trị ô Sheet giữ nguyên: ô trống là `''`, số là số, chữ nguyên văn;
  - tab Đơn giữ nguyên markup, `data-*`, ARIA, focus, query và SSE.

  Test hiện có không đổi assertion nào.
- Mã cột Sheet giữ đúng các giá trị `GoogleSheetColumn` (đã ghi làm developer metadata `tickee.column` trên Sheet thật) và `question:<questionId>`. Cột chỉ CSV có ("Cần xử lý") mang mã `open_review`, không trùng mã nào của Sheet.
- Đặc tả cột không import code của `apps/api`. Cột "Cần xử lý" nhận loại mục Cần xử lý qua nguồn dữ liệu của dòng, và Sheet không chọn cột này, vì `integration` không được gọi `payment` (spine).
- Giữ tên export và chữ ký của:
  - `event-orders-csv.ts`: `eventOrdersCsvHead`, `eventOrderCsvLine`, `EventOrderCsvExtras`;
  - `sheet-rows.ts`: `SheetColumn`, `GOOGLE_SHEET_ORDER_COLUMNS`, `sheetColumnsOf`, `sheetHeaderRow`, `SheetOrderExtras`, `sheetOrderValues`, `sheetCellOf`, `sheetOrderRow`.

  Nhờ vậy `event-orders.service.ts`, `sheet-sync-jobs.ts`, `sheet-flush-jobs.ts`, `sheet-layout.ts` và các test không phải đổi import. Riêng `EVENT_ORDERS_CSV_COLUMNS` (chỉ file của nó dùng) được đổi từ mảng tiêu đề sang mảng cột của đặc tả.
- Sau khi tách, không file nào (mới hay còn lại) dài quá 300 dòng. Không tạo vòng import: luật `no-circular` của dependency-cruiser tính cả import type, nên file web mới không import `./orders-tab`.

**Never:**
- Không đổi cột của CSV hay Sheet: không thêm "Check-in tay" vào CSV, không thêm "Cần xử lý" vào Sheet. Lệch có chủ đích của 6.5 giữ nguyên.
- Không khai báo cột hay kiểu dòng của danh sách hoàn tiền. Story 7.2 chọn cột từ đặc tả và quyết cột số tiền (tiền của từng khoản; phần 2 lấy tiền từ khoản của mục Cần xử lý).
- Không gom phần lắp lô (retro F4 phần sau): "trang Đơn → `answersOfOrders` + `checkinCountsOfOrders`" ở `event-orders.service.ts`, `sheet-sync-jobs.ts`, `sheet-flush-jobs.ts`, và vòng keyset `csvChunks`/`sheetOrdersOf`. Không tách helper chung của `sheet-sync-jobs.ts`/`sheet-flush-jobs.ts` (F6). Cả hai để lại cho action item E6-5 với hạn "trước story đầu tiên chạm lại"; spec này không chạm hai file job.
- Không làm phần `useLiveResource` cho trạng thái Google Sheets ở Cài đặt (E6-5, hạn "trước kết nối Sheets thật đầu tiên"). Không gom các chỗ lặp nhỏ F7 (E6-5, hạn "trước story đầu tiên chạm lại").
- Không gộp luồng SSE thứ hai mở ra khi mở `Sheet` chi tiết Đơn (retro F9 phần sau; `orders-tab.tsx:384-389`, `order-sheet.tsx:181-186`). Việc này đổi hành vi realtime, không thuộc phần tách file. Ghi vào `note` của E6-5 để story kế chạm hai file đó bắt được.
- Không sửa `order-sheet.tsx`, `event-tabs.tsx`, `lib/reporting/orders.ts`, `sheet-layout.ts`, `event-orders.service.ts`.

</frozen-after-approval>

## Code Map

**Hai danh sách cột hiện có (retro F4):**
- `apps/api/src/modules/reporting/event-orders-csv.ts` (81 dòng):
  - `EVENT_ORDERS_CSV_COLUMNS` L22–36: 13 tiêu đề, theo thứ tự CSV;
  - `eventOrdersCsvHead` L39;
  - `EventOrderCsvExtras` L43: `review: OpenReview | undefined` (của `payment`), `checkin`, `answers`;
  - `eventOrderCsvLine` L59–81: ô trống là `null` (`csvRow` ghi thành ô trống); câu trả lời đi qua `csvDigitsAsText`.

  Người gọi duy nhất: `event-orders.service.ts:235,252`.
- `apps/api/src/modules/integration/sheet-rows.ts` (102 dòng):
  - `GOOGLE_SHEET_ORDER_COLUMNS` L29–43: 13 cột `{key, header}`, theo thứ tự của Sheet mới;
  - `sheetColumnsOf`, `sheetHeaderRow`;
  - `sheetOrderValues` L69–88: Map theo mã cột, ô trống là `''`. Câu trả lời lấy mọi câu có trong Map `answers`, không chỉ câu có trong `columns`, và phải giữ như vậy;
  - `sheetCellOf`, `sheetOrderRow`.

  Người gọi: `sheet-sync-jobs.ts:276,375`, `sheet-flush-jobs.ts:208,260`, `sheet-layout.ts:74` và test.
- Khác nhau có chủ đích: CSV có "Cần xử lý" (sau "Trạng thái": tên loại của mục `open` cũ nhất, trống khi không có); Sheet có "Check-in tay" (sau "Đã check-in"). 12 cột còn lại cùng tiêu đề và cùng luật giá trị:
  - SĐT: `csvBuyerPhone`; Vé: `eventOrderItemsText`;
  - Số tiền: `totalAmount`; Đã nhận: `paidAmount`, trống khi `null`;
  - Trạng thái: `ORDER_STATUS_LABEL`;
  - thời gian: `formatVnTimestamp`; Thời gian thanh toán trống khi `paidAt` là `null`;
  - các cột số check-in chỉ có giá trị khi `checkin.validTicketCount > 0`, ngược lại để trống.

**Chỗ đặt đặc tả: `packages/contracts`:**
- `src/csv.ts` đã là "Chuẩn CSV dùng chung (Story 6.3, FR-31; Story 7.2 dùng lại cho danh sách hoàn tiền)": `CSV_BOM`, `csvRow`, `CsvValue = string | number | null | undefined`, `csvDigitsAsText(string | null)`.
- `src/google-sheets.ts:246-268`: `GoogleSheetColumn` (13 mã), `googleSheetQuestionColumn`.
- Hàm định dạng:
  - `csvBuyerPhone`, `eventOrderItemsText`, `EventOrderItem` (`src/event-orders.ts`);
  - `formatVnTimestamp(Date | string)` (`src/event.ts:422`);
  - `ORDER_STATUS_LABEL`, `OrderStatus` (`src/order.ts`);
  - `REVIEW_TYPE_LABEL`, `ReviewItemType` (`src/payment.ts`).
- `src/index.ts` `export *` từng file; không ai import đường dẫn sâu. Apps dùng `dist`, nên phải build contracts trước typecheck và test của api.
- Kiểu phía api khớp theo cấu trúc:
  - `EventOrderListRow` (`ordering/event-orders-read.ts:27`): `createdAt: string`, `paidAt: Date | null`, `items: EventOrderItemRow[]`;
  - `CheckinCounts` (`ticketing/check-in.ts:185`): `checkedInCount`, `validTicketCount`, `manualCheckedInCount`;
  - `OpenReview` (`payment`, có `type`);
  - `EventAnswerColumn` (`{questionId, label}`).
- Đồ thị mô-đun (spine): `reporting → integration`; `integration` không gọi `payment` hay `reporting`. Cả hai đều dùng được `packages/contracts`.

**Test giữ hành vi (không sửa assertion):**
- `apps/api/test/reporting/event-orders-export.test.ts`: byte CSV qua HTTP (tiêu đề, thoát ô, cột theo trạng thái Đơn, câu trả lời toàn chữ số, check-in, Cần xử lý).
- `apps/api/test/integration/sheet-rows.test.ts`: mã, tiêu đề, giá trị ô.
- `apps/api/test/integration/sheet-initial-sync.test.ts`, `sheet-flush-worker.test.ts`, `sheet-fixtures.ts`.

**`apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/orders-tab.tsx`** (580 dòng, `'use client'`):
- Chỉ `event-tabs.tsx:26` import `{ OrdersTab }`. e2e (`event-orders.spec.ts`, `event-overview.spec.ts`) chỉ dựa vào `data-slot`.
- Tiền lệ tách phẳng cùng thư mục: `can-xu-ly/review-queue*.tsx` (E4-10).
- Phân chia:
  - L67–68 `type OpenOrder`: bảng, danh sách thẻ và `OrdersResults` cùng dùng, nên khai báo và export ở `orders-table.tsx`;
  - L70–221 `FilterChips`, `SearchForm`, `ExportCsvButton` → `orders-toolbar.tsx`;
  - L223–359 `BuyerLines`, `OrderStatusLines`, `OrdersTable`, `OrdersList`, `OrdersSkeleton` → `orders-table.tsx`;
  - L361–542 `OrdersResults` (query live, phân trang cursor, focus, chuyển hướng 401, trạng thái trống, `OrderSheet`) → `orders-results.tsx`;
  - L544–580 `OrdersTab` và doc comment của nó: ở lại.
- Tên file mới tránh các tên đặc biệt của Next (`page`, `layout`, `loading`, `error`, `not-found`, `template`, `default`, `route`).

**Action item:** mục `epic-6-retro-e6-5-no-ky-thuat` trong `_bmad-output/implementation-artifacts/sprint-status.yaml` (L695–708): `status: open`; `note` đã có câu dời hạn ngày 28/11/2026.

## Tasks & Acceptance

**Execution:**
- [x] `packages/contracts/src/order-columns.ts` -- tạo đặc tả cột Đơn, gồm:
  - `OrderCellValue = string | number | null`;
  - `OrderColumn<S>` = `{ key, header, value }`, trong đó `value: (source: S) => OrderCellValue` là thuộc tính hàm (không phải method);
  - `ORDER_COLUMN`: bản ghi 14 cột cố định, gồm 13 mã `GoogleSheetColumn` và "Cần xử lý" mã `open_review`. Mỗi hàm lấy giá trị chỉ đòi trường nó đọc (vd. cột Mã Đơn chỉ cần `{ order: { code } }`);
  - `orderAnswerColumn({ questionId, label })`: mã `googleSheetQuestionColumn(questionId)`, tiêu đề là nhãn, giá trị là câu trả lời hoặc `null`;
  - luật "ba cột số check-in chỉ có khi có Vé `valid`", viết một lần.

  Comment đầu file nêu nguồn (6.3, 6.5, retro F4) và cách 7.2 dùng lại -- một nguồn cho tiêu đề và luật giá trị
- [x] `packages/contracts/src/index.ts` -- thêm `export * from './order-columns.js'` -- apps dùng được
- [x] `packages/contracts/test/order-columns.test.ts` -- test:
  - mã không trùng nhau; `open_review` không thuộc `GoogleSheetColumn`; đủ 13 mã Sheet, đúng giá trị;
  - tiêu đề của từng cột;
  - từng hàm lấy giá trị: SĐT 4-3-3; Vé; Đã nhận khi `null`; thời gian giờ Việt Nam; Thời gian thanh toán khi `paidAt` `null`; ba cột số khi Vé `valid` bằng 0, khi không có số check-in, và khi có Vé `valid`; Cần xử lý có và không có mục; câu hỏi có và không có câu trả lời

  -- khóa luật trước khi 7.2 dùng
- [x] `apps/api/src/modules/reporting/event-orders-csv.ts` -- `EVENT_ORDERS_CSV_COLUMNS` thành mảng `OrderColumn` lấy từ `ORDER_COLUMN`, theo thứ tự CSV hiện tại. `eventOrdersCsvHead` và `eventOrderCsvLine` dựng từ mảng đó, giữ chữ ký; ô câu trả lời vẫn qua `csvDigitsAsText` -- bỏ bản định dạng thứ nhất
- [x] `apps/api/src/modules/integration/sheet-rows.ts` -- `GOOGLE_SHEET_ORDER_COLUMNS` dựng từ `ORDER_COLUMN` theo thứ tự Sheet hiện tại (`{key, header}`). `sheetOrderValues` lấy giá trị từ cùng các cột, đổi `null` thành `''`, và vẫn lặp qua mọi câu trong Map `answers`. Giữ mọi export và chữ ký -- bỏ bản định dạng thứ hai; hai file job không đổi
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/{orders-toolbar.tsx,orders-table.tsx,orders-results.tsx}` -- tạo theo Code Map, có `'use client'` như các file cùng thư mục. Code chuyển nguyên văn, chỉ thêm `export` và import -- tách theo trách nhiệm
- [x] `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/orders-tab.tsx` -- giữ `'use client'`, doc comment và `OrdersTab`; import từ các file mới -- `event-tabs.tsx` không đổi
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- nối vào `note` của `epic-6-retro-e6-5-no-ky-thuat` câu: "Đặc tả cột Đơn và tách orders-tab.tsx xong (29/11/2026, _bmad-output/implementation-artifacts/spec-epic-6-e6-5-dac-ta-cot-don-va-tach-orders-tab.md): packages/contracts/src/order-columns.ts; Story 7.2 chọn cột của danh sách hoàn tiền từ đây. Còn mở: helper chung của sheet-sync-jobs.ts/sheet-flush-jobs.ts kèm phần lắp lô (retro F4 phần sau, F6); useLiveResource ở Cài đặt; chỗ lặp nhỏ (F7); luồng SSE thứ hai khi mở Sheet chi tiết Đơn (F9 phần sau, orders-results.tsx và order-sheet.tsx, trước story đầu tiên chạm lại)". Không đổi `status` (On Complete đặt `in-progress`) -- giữ phần còn lại trong tầm của luật điều kiện thứ tự

**Acceptance Criteria:**
- Given cùng dữ liệu Đơn, when xuất CSV và đồng bộ Sheet sau thay đổi, then byte CSV và giá trị ô Sheet giống hệt trước: test hiện có xanh, không sửa assertion nào.
- Given một cột có ở cả CSV và Sheet, when đọc code, then tiêu đề và luật giá trị của cột đó chỉ khai báo một lần, ở `order-columns.ts`.
- Given cây code sau khi tách, when chạy `wc -l` trên `orders-tab.tsx` và ba file mới, then không file nào quá 300 dòng.
- Given `git diff` trên các file nằm ngoài Tasks (trừ `deferred-work.md` nếu luật "Test đỏ rồi xanh" buộc ghi), when xem, then không có thay đổi; cụ thể `sheet-sync-jobs.ts`, `sheet-flush-jobs.ts`, `event-orders.service.ts` và mọi file test hiện có đều không đổi.
- Given `git diff -M` của phần web, when so code đã chuyển với bản gốc, then chỉ khác import, chữ `export` và comment đầu file mới.

## Implementation Notes

- **Kết quả (29/11/2026):**
  - `packages/contracts/src/order-columns.ts` có 170 dòng. Ngoài spec, `OrderColumn` có thêm tham số kiểu tùy chọn `V` (mặc định `OrderCellValue`), để `orderAnswerColumn` trả `string | null` và CSV áp được `csvDigitsAsText`.
  - Nguồn hẹp khai báo bằng `OrderFieldsSource<K>`, `OrderCheckinSource<K>`, `OrderReviewSource`, `OrderAnswersSource`. Luật số check-in nằm ở một chỗ duy nhất: `checkinCountOf`.
  - `sheet-rows.ts` giữ mảng cột riêng `SHEET_ORDER_COLUMNS`; `GOOGLE_SHEET_ORDER_COLUMNS` dựng từ đó, chỉ lấy `{key, header}`. Ô câu trả lời ở Sheet vẫn ghi thẳng từ Map `answers` qua `googleSheetQuestionColumn`, vì phải phủ cả câu chưa có cột; mã và giá trị không đổi.
  - Web: `orders-tab.tsx` từ 580 dòng còn 53. File mới: `orders-toolbar.tsx` 182 dòng, `orders-table.tsx` 155, `orders-results.tsx` 218.
- **Kiểm chứng (29/11/2026, subagent triển khai):**
  - Build và test contracts xanh (433 test); `pnpm typecheck` sạch; `pnpm turbo lint:deps --force` 0 vi phạm.
  - `pnpm test` xanh: contracts 433, web 525, api 2067.
  - `pnpm test:e2e` 1526 xanh, 0 đỏ (`ios-webkit`, `android-chromium`). Không có test nào đỏ rồi xanh.
  - So từng byte với bản ở baseline trên 2000 bộ đầu vào sinh ngẫu nhiên: phần đầu và dòng CSV, Map giá trị Sheet (kể cả thứ tự chèn), `sheetOrderRow`, `sheetColumnsOf`, `sheetHeaderRow`, `GOOGLE_SHEET_ORDER_COLUMNS` đều giống hệt.
- **Đối chiếu diff (29/11/2026, step-03):** so số lần xuất hiện của từng dòng code web (bỏ import và chữ `export`) giữa bản gốc và bốn file mới. Không dòng nào mất. Dòng thêm chỉ có `'use client'` ở ba file mới và comment đầu file. Không có thay đổi nào ngoài các file trong Tasks.
- **Sau review (29/11/2026):** 2 patch ở `sheet-rows.ts`: ô câu trả lời lấy mã và giá trị qua `orderAnswerColumn` (Triage #1, #15), đổi tên helper `sheetColumnOf` thành `toSheetColumn` (#5). Subagent đã so lại với bản baseline: Map giá trị (kể cả thứ tự chèn), `sheetOrderRow`, `sheetColumnsOf` đều giống hệt.
- **Kiểm chứng lại (29/11/2026):** mọi lệnh ở Verification đều xanh, không có mục hoãn mới:
  - build và test contracts (433);
  - `pnpm typecheck` sạch;
  - `pnpm turbo lint:deps --force` 0 vi phạm (web 308 module, api 376);
  - `pnpm test`: contracts 433, web 525, api 2067;
  - `pnpm test:e2e` 1526 xanh trong 8,8 phút, không test nào đỏ rồi xanh.

## Spec Change Log

## Review Triage Log

Lượt 1 (29/11/2026): Blind Hunter (BH) 11, Edge Case Hunter (EC) 4, Verification Gap (VG) 0.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Xử lý |
|---|---|---|---|---|---|
| 1 | BH | Ô câu trả lời ở Sheet ghi thẳng (`sheet-rows.ts:75`), không đi qua `orderAnswerColumn`, nên luật mã và giá trị của câu trả lời nằm ở hai chỗ | low | Đọc tại chỗ: tiêu đề cột câu hỏi lấy từ `orderAnswerColumn` (L51), còn ô lấy từ `googleSheetQuestionColumn` cộng câu trả lời thô (L75). Đổi luật ở contracts thì Sheet sẽ lệch CSV. Sửa trực tiếp được | patch |
| 2 | BH | Mã cột có kiểu `string`; `'open_review'` là chữ trần, không có hằng export | low | Đúng là `orderColumn(key: string)`. Nhưng 13 mã Sheet đã khóa bằng test giá trị (`order-columns.test.ts`, `sheet-rows.test.ts`), và ngoài contracts chưa nơi nào cần `open_review`. Sửa phải thêm kiểu generic và một export mới | reject (low, thêm bề mặt) |
| 3 | BH | Tính nghịch biến của `value` không có test kiểu; test contracts không được typecheck (`tsconfig` chỉ gồm `src`) | low | Typecheck api đã kiểm việc gán cột nguồn hẹp vào mảng nguồn rộng (`event-orders-csv.ts:21`, `sheet-rows.ts:26`). Test contracts không được typecheck là cấu hình có từ trước, áp cho mọi test của gói. Sửa cần tsconfig riêng hoặc chế độ typecheck của Vitest | reject (low, có từ trước, sửa không trực tiếp) |
| 4 | BH | Mỗi dòng lại tạo đối tượng cột câu hỏi mới (`eventOrderCsvLine`, `sheetColumnsOf`) | low | Đúng, nhưng mỗi ô chỉ thêm một closure, không đáng kể so với đọc DB và ghi stream. `sheetOrderRow` chỉ test dùng. Sửa phải dựng cột sẵn theo lô, tức đổi chữ ký hoặc thêm helper | reject (low, không đáng kể) |
| 5 | BH | `sheetColumnOf` và `sheetColumnsOf` chỉ khác một chữ; tham số gõ kiểu `SheetColumn` che mất việc hàm bỏ `value` | low | Đọc `sheet-rows.ts:43-51`. Đổi tên là sửa trực tiếp | patch |
| 6 | BH | `EVENT_ORDERS_CSV_COLUMNS` được export mà không ai dùng; không có test đơn vị khóa thứ tự cột CSV | low | Export có từ baseline (spec giữ tên). Thứ tự và tiêu đề CSV đã khóa bằng `HEADER` ở `event-orders-export.test.ts:61, 352` | reject |
| 7 | BH | Patch thiếu file spec mà note trỏ tới; số dòng trong Code Map và Never đã cũ sau khi tách | false | Spec cố ý không đưa vào diff review (chỉ lớp Edge Case đọc spec) và sẽ commit cùng PR. Số dòng trong spec là tham chiếu lúc lập kế hoạch; sửa chúng là sửa spec của chính lượt Build này | reject |
| 8 | BH | Việc về trang 1 khi đổi bộ lọc dựa vào `key` của nơi gọi, nay nằm ở file khác | low | Code chuyển nguyên văn. Nơi gọi duy nhất (`orders-tab.tsx`) đặt `key={ordersFilterKey(filter)}`, và doc comment của `OrdersResults` nêu luật này. Chỉ gây hại khi có nơi gọi mới | reject (low, có từ trước) |
| 9 | BH | Số 14 và 13 viết cứng trong test | false | Cố ý: test khóa số cột trước khi 7.2 dùng; thêm cột thì phải sửa test một cách có chủ đích | reject |
| 10 | BH | Nguồn chỉ nhận `undefined`, không nhận `null` (khác `EventOrderRow.review`); `OrderColumnOrder` là bản thứ ba của hình dòng Đơn | false | Mọi nơi dùng hiện tại (api) truyền `undefined`; web không dùng đặc tả. Nếu hình lệch, typecheck api bắt ngay lúc biên dịch, ở chỗ gán mảng cột | reject |
| 11 | BH | Trạng thái action item chỉ nằm trong `note` dạng chữ | false | Đây là quy ước của dự án (tiền lệ E4-10); On Complete đặt `status` | reject |
| 12 | EC | Đóng `Sheet` đúng lúc danh sách vừa tải lại thành rỗng: `regionRef` là null, focus rơi về body (`orders-results.tsx:79-86`) | low | Code chuyển nguyên văn từ 6.1. Chỉ xảy ra khi Đơn duy nhất rời bộ lọc trong lúc `Sheet` đang mở. Sửa cần thêm ref dự phòng | reject (low, có từ trước, hiếm) |
| 13 | EC | "Trang sau" ra trang rỗng thì focus rơi về body (`orders-results.tsx:101-106`) | low | Code chuyển nguyên văn; ca này đã triage và bác ở spec 6.1 (#10, #26) với cùng lý do hiếm | reject |
| 14 | EC | `createdAt`/`paidAt` không parse được thì ô hiện `NaN-…` | false | Giá trị đến từ cột timestamp của DB; `formatVnTimestamp` được gọi y như baseline, với kiểu `Date | string` mà hàm vốn nhận | reject |
| 15 | EC | Ô câu hỏi ở Sheet bỏ qua `orderAnswerColumn` (`sheet-rows.ts:75`) | low | Cùng gốc với #1 | patch (gộp với #1) |

## Design Notes

**Vì sao đặt ở `packages/contracts`:**
- `reporting` (CSV, sắp có danh sách hoàn tiền) và `integration` (Sheet) đều dùng được contracts, trong khi `integration` không được gọi `reporting` hay `payment`.
- Mã cột Sheet, chuẩn CSV và mọi hàm định dạng đã nằm ở contracts.
- `ordering` cũng nằm dưới cả hai mô-đun, nhưng không sở hữu số check-in hay loại mục Cần xử lý.

**Kiểu nguồn hẹp:** `value` là thuộc tính hàm, nên với `strictFunctionTypes` tham số của nó nghịch biến. Nhờ vậy, cột chỉ cần `{ order: { code } }` gán được vào mảng `OrderColumn<CsvSource>` của CSV, với `CsvSource = { order: EventOrderListRow } & EventOrderCsvExtras`. Sheet cũng làm tương tự với `SheetOrderExtras`. Phía 7.2 sẽ dùng như sau (chỉ minh họa, spec này không làm):

```ts
const REFUND_COLUMNS: readonly OrderColumn<RefundSource>[] = [
  ORDER_COLUMN.BUYER_NAME, ORDER_COLUMN.BUYER_PHONE, ORDER_COLUMN.BUYER_EMAIL,
  refundAmountColumn, ORDER_COLUMN.ORDER_CODE, ORDER_COLUMN.PAID_AT,
];
```

**Ô trống:** hàm lấy giá trị trả `null`. CSV để `csvRow` ghi thành ô trống; Sheet đổi thành `''` để lần ghi lại xóa giá trị cũ của ô. `csvDigitsAsText` là mẹo riêng cho Excel, nên chỉ CSV áp, và chỉ cho ô câu trả lời.

## Verification

**Commands:**
- `pnpm --filter @tickee/contracts build && pnpm --filter @tickee/contracts test` -- expected: xanh, có `order-columns.test.ts`
- `pnpm typecheck` -- expected: không lỗi ở mọi workspace
- `pnpm turbo lint:deps --force` -- expected: 0 vi phạm
- `pnpm test` -- expected: xanh (api, web, contracts); trọng tâm `apps/api/test/reporting/event-orders-export.test.ts`, `apps/api/test/integration/sheet-rows.test.ts`, `sheet-initial-sync.test.ts`, `sheet-flush-worker.test.ts`
- `pnpm test:e2e` -- expected: xanh trên `ios-webkit` và `android-chromium`; trọng tâm `e2e/event-orders.spec.ts`, `e2e/event-overview.spec.ts`
