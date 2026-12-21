---
title: 'Story 12.11: Wizard tạo và thiết lập Sự kiện theo Mực & Chanh'
type: 'feature'
created: '2026-12-19'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '1276d00a4710af30467c626271cf0d064b5a5e7e'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Wizard tạo và thiết lập Sự kiện (`/btc/{orgId}/su-kien/tao`, `…/{eventId}/thiet-lap`) đã có nút, lỗi tại ô, radio xem trước và điều kiện mở bán đúng spine từ 12.2–12.3. Còn ba chỗ lệch:
- Vòng bước hiện tại của `wizard-stepper` tô bằng `bg-btn-on-light`: ở sáng là mực số trắng (spine: số chanh), ở tối thành nền sáng (spine: chanh số mực).
- Tên bước là `text-label` (14px), spine ghi `caption-strong`.
- Thẻ của wizard bo `rounded-lg` (20), spine ghi thẻ `{rounded.xl}` (24). Chữ phụ còn alias `text-meta`.

**Approach:** Restyle theo DESIGN.md (`wizard-stepper`, thang `rounded`, `page-heading`, `radio-filter` › Xem trước) và AC 12.11 (UX-DR101, UX-DR102), chỉ bằng `className`:
- `wizard-stepper.tsx` chỉ có một chỗ gọi (`event-wizard.tsx`).
- Thẻ, chữ phụ của các bước đổi ở component, nên Cài đặt Sự kiện (`PublishPanel`, thẻ tài khoản nhận tiền), tab Hạng vé và Form mua của Sự kiện, `/ui-kit` (`EventImagePicker`) và khung chặn của `EventGate` cũng đổi theo.
- Phần đã đúng (nút, lỗi tại ô, ảnh gốc, radio xem trước, điều kiện mở bán) chỉ thêm test kiểm.

## Boundaries & Constraints

**Always:**
- Chỉ lớp giao diện (hàng rào Epic 12). Giữ:
  - mọi `data-slot` (`wizard-stepper`, `event-wizard`, `event-info-form`, `ticket-type-row`, `ticket-type-price`, `ticket-type-capacity`, `order-limit*`, `form-question-row`, `purchase-form-*`, `publish-panel*`, `event-image-input`, `event-image-preview-image`, `event-payout-account*`, `event-forbidden-back`);
  - `data-state` và `aria-current="step"` của stepper, `aria-invalid`, `aria-describedby`, `aria-busy`, `role="alert"`, câu chữ, thứ tự bước và thứ tự Tab, điều kiện hiện, `tabIndex={-1}` và `readOnly` của ô xem trước.
- Hành vi giữ như code: "Tiếp" lưu rồi sang bước; lỗi thì ở lại bước; "Quay lại" giữ dữ liệu; stepper không bấm được; "Mở bán" tắt khi chưa đủ điều kiện.
- Màu lấy từ token, `className` không có hex. Ánh xạ: ink = `stage`, ink-accent = `ink-accent`, brand-dark = `primary` (tối), on-brand = `primary-foreground`, success-bg = `success-subtle`, success = `success-text`, sunken = `muted`, muted = `muted-foreground`, surface = `card`. Biến thể tối dùng `dark:` (`[data-theme='dark']`).
- Alias chữ trong file chạm: `text-meta` → `text-body-sm`.
- E2e: test cũ không sửa. Thêm test mới.

**Never:**
- Không sửa `lib/**`, `apps/api`, `packages/contracts`, route, hook, state, query, `event-wizard.tsx` (chỉ kiểm).
- Không sửa `components/tickee/page-heading.tsx`, `split-title.tsx`, `field-error.tsx`, `components/ui/{button,input}.tsx`, lớp `radio-filter` trong `globals.css`: đã đúng từ 12.2–12.4, chỉ kiểm.
- Không đổi chữ ba trường mặc định của bản xem trước Form mua (N14). Không thêm badge "Chưa mở bán". Không thêm `duotone-image` vào ô ảnh bìa.
- Không sửa thẻ riêng của `[eventId]/event-settings.tsx`: Cài đặt Sự kiện sẽ có thẻ bo 24 (phần dùng chung) cạnh thẻ bo 20 tới story soát trang đó.
- Không đổi `rounded-md` của ô điều kiện trong `publish-panel.tsx` và khối tiêu đề tải trong `event-gate.tsx`: không phải thẻ.
- E7-6, E7-7 ("trước story đầu tiên chạm lại"): không áp, vì thay đổi thuần giao diện của Epic 12 không tính là chạm lại (Quyết định 3 của spec 12.2).
- E4-10 (`epic-4-retro-e4-10-no-ky-thuat`), F3 "tách … su-kien/purchase-form-editor.tsx trước story đầu tiên mở rộng file đó": để lại (Quyết định 1). Restyle không mở rộng file; hạn giữ cho story đầu tiên thêm tính năng vào file.

**Quyết định (Mason, 19/12/2026):**
1. E4-10 F3 (`purchase-form-editor.tsx`): để lại. 12.11 chỉ sửa `className` trong file, không tách file.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Stepper ≥ `md`, sáng | `/thiet-lap` bước 2, 1280 | Bốn bước "Thông tin", "Hạng vé", "Form mua", "Xem trước & mở bán". Vòng 28×28 tròn, số `label` tabular. Tên `caption-strong` 12/16 600; bước hiện tại chữ `text`, các bước khác `muted`. Hiện tại (`data-state="current"`, `aria-current="step"`): nền `ink`, số `ink-accent`. Xong: nền `success-bg`, tích 16px `success`, chữ ẩn " (đã xong)". Sắp tới: nền `sunken`, số `muted`. Nối bằng vạch 1px `border` rộng 24, 40 từ `lg` | Bước 1: không có bước xong |
| Stepper ≥ `md`, tối | Như trên, `data-theme="dark"` | Hiện tại nền `brand-dark`, số `on-brand`. Xong `success-bg-dark` / `success-dark`. Sắp tới `sunken-dark` / `muted-dark`. `data-state`, `aria-current` không đổi | N/A |
| Dưới `md` | 390 | Stepper là một dòng "Bước k/4 · Tên bước" `label` màu `text`, `aria-current="step"`, không vòng tròn. `h1` của `page-heading` cỡ `h2` | N/A |
| Hàng hành động | Mọi bước | "Quay lại" `button-ghost` bên trái, từ bước 2. Bên phải "Lưu nháp" `button-secondary`, "Tiếp" `button-primary` chanh. Nút pill | N/A |
| Lỗi tại ô | Bước "Thông tin", giờ kết thúc trước giờ bắt đầu, bấm "Tiếp" | Ở lại bước. Ô có viền `danger`; dòng `caption` `danger` có icon "Giờ kết thúc phải sau giờ bắt đầu." | N/A |
| Tiêu đề | Bước 1 `/tao`; từ bước 2 | Bước 1 `/tao`: `h1` "Tạo Sự kiện". Từ bước 2: `h1` là tên Sự kiện; phần sau " — " là `<span>` mảnh (A11) | Tên không có " — ": không có phần mảnh |
| Ô ảnh bìa | Đã chọn ảnh | Ảnh gốc, không lớp `duotone-image`, không `filter`. Khung bo `{rounded.lg}`. "Chọn ảnh"/"Đổi ảnh" `button-secondary` sm, "Gỡ ảnh" `button-ghost` sm | Chưa có ảnh: khung nền `sunken` |
| Bước "Hạng vé" | Có Hạng vé, có một Hạng vé chưa tới giờ bán | Hàng: tên `body` 600; "giá · số suất" `body` tabular; dòng "Bán … đến …" `body-sm` muted tabular. Không badge "Chưa mở bán". "Sửa", "Xóa" `button-secondary` sm. "Thêm Hạng vé" `button-primary` sm. Hộp Hạng vé: "Lưu"/"Thêm" `button-primary` | N/A |
| Bước "Form mua" | Có câu hỏi, có câu hỏi lựa chọn | Ô xem trước chỉ đọc trông như `input`, không vào thứ tự Tab. Radio xem trước 20px, viền `input-border`, nền `sunken`, không `opacity .4`. "Lên" ở câu đầu và "Xuống" ở câu cuối tắt, `opacity .4`. "Thêm câu hỏi" `button-primary` sm. Chữ ba trường mặc định như code (N14) | N/A |
| Bước "Xem trước & mở bán" | Sự kiện có phí, chưa liên kết tài khoản nhận tiền; rồi đủ điều kiện | Không có điều kiện Closed Beta. "Mở bán" `button-primary`, tắt `opacity .4`, có lý do `publish-reason`. Danh sách điều kiện, lối sửa nhanh như code. Đủ điều kiện: "Mở bán" bật | N/A |
| Thẻ | Mọi bước, sáng và tối | Thẻ nền `surface`, bo 24, hairline, đệm 20; tiêu đề `title` 18/24 700. Khối tải bo 24. Chữ phụ `body-sm` 14/22 muted | N/A |
| Nhánh phụ của `/thiet-lap` | Đang tải; lỗi tải Sự kiện; không có quyền; không tìm thấy | Đang tải: `aria-busy`, khối tải bo 24. Lỗi: banner danger "Chưa tải được Sự kiện" + "Thử lại". Không quyền: `empty-state` "Bạn chưa được cấp quyền cho mục này." bo 24 + nút `button-secondary`. Không tìm thấy: như code | N/A |
| Bề mặt dùng chung | Cài đặt Sự kiện, tab Hạng vé, tab Form mua | `PublishPanel`, thẻ tài khoản nhận tiền, thẻ Hạng vé, thẻ Form mua cũng bo 24, chữ phụ `body-sm` | N/A |

</frozen-after-approval>

## Code Map

Gốc `apps/web/`. `S` = `app/(dashboard)/btc/[orgId]/su-kien`.

- `components/tickee/wizard-stepper.tsx` (một chỗ gọi: `S/event-wizard.tsx:171`, `label="Các bước thiết lập Sự kiện"`):
  - Dòng dưới `md` :23 `<p className="text-label md:hidden" aria-current="step">` (đúng).
  - Vòng :39-44: `flex size-7 … rounded-full text-label tabular-nums`; hiện tại `bg-btn-on-light text-btn-on-light-foreground`; xong `bg-success-subtle text-success-text` (đúng); sắp tới `bg-muted text-muted-foreground` (đúng). Tích `size-4` (đúng).
  - Tên :48 `truncate text-label`, khác bước hiện tại thêm `text-muted-foreground`. Vạch nối :53 `h-px w-6 bg-border lg:w-10` (đúng).
  - Docblock :15-18 ghi "stage", "coral": lỗi thời.
- Token có sẵn (`app/globals.css`): `bg-stage` :282, `text-ink-accent` :288, `success-subtle`/`success-text` :69-70 (tối :167-168), `@custom-variant dark` :15, `text-caption-strong`, `text-body-sm`, `--radius-xl` 24 :488, `--radius-lg` 20 :487. Lớp `radio-filter` :827-857, bản xem trước `fieldset[data-slot='purchase-form-field'] .radio-filter:disabled:not(:checked)`.
- Thẻ `rounded-lg bg-card p-card-padding shadow-card` (đổi `rounded-xl`):
  - `S/event-info-form.tsx:184`; `S/ticket-types-editor.tsx:166`; `S/order-limit-field.tsx:114`; `S/purchase-form-editor.tsx:624,777,830,894`; `S/publish-panel.tsx:275,388,408`.
  - `S/[eventId]/event-payout-account.tsx:42` `sectionClass` (dùng ở bước 4 qua `WizardPayoutAccount` và ở Cài đặt).
  - Khối tải `h-24|h-16 animate-pulse rounded-lg bg-muted`: `S/ticket-types-editor.tsx:88`, `S/purchase-form-editor.tsx:612`, `S/publish-panel.tsx:266`, `S/event-gate.tsx:38`.
  - `S/event-gate.tsx:94` `EmptyState` không quyền `rounded-lg bg-card px-card-padding shadow-card`. `EventGate` dùng ở `thiet-lap/event-setup.tsx` và `[eventId]/event-tabs.tsx`.
- `text-meta` (đổi `text-body-sm`): `S/event-info-form.tsx` 3 chỗ (:197, :199, :231), `S/ticket-types-editor.tsx` 2 (:63, :65), `S/ticket-type-dialogs.tsx` 2 (:284, :304), `S/order-limit-field.tsx` 2 (:150, :156), `S/purchase-form-editor.tsx` 9, `S/publish-panel.tsx` 3 (:308, :341, :413), `S/[eventId]/event-payout-account.tsx` 4, `components/tickee/event-image-picker.tsx` 2 (:59, :76), `components/tickee/purchase-form-preview.tsx` 2 (:78, :129).
- `components/tickee/event-image-picker.tsx:65` khung xem ảnh `… overflow-hidden rounded-md bg-muted`; ảnh :72 `size-full object-cover`, không filter (đúng). Chỗ gọi khác: `S/[eventId]/event-settings.tsx:209`, `app/(public)/ui-kit/ui-kit.tsx:163,421,431`.
- Đã đúng, chỉ kiểm:
  - `S/event-wizard.tsx`: :244 "Quay lại" `ghost`; :259 "Lưu nháp" `secondary`; :268 "Tiếp" `primary` submit; :251 "Bước sau" `secondary` (chế độ chỉ xem).
  - `S/ticket-types-editor.tsx`: :57 tên `text-body font-semibold`, :58 giá `text-body tabular-nums`, :72/:75 "Sửa"/"Xóa" `secondary sm`, :173 "Thêm Hạng vé" `primary sm`. `S/ticket-type-dialogs.tsx:324` "Lưu"/"Thêm" `primary`.
  - `S/purchase-form-editor.tsx`: :571/:584 "Lên"/"Xuống" `secondary sm` có `disabled`; :783 "Thêm câu hỏi" `primary sm`. `components/ui/button.tsx:21` `disabled:opacity-40`.
  - `components/tickee/purchase-form-preview.tsx:83-93` ô `Input readOnly tabIndex={-1}`; :109 radio `disabled` lớp `radio-filter`.
  - `S/event-info-form.tsx:81` câu lỗi; `components/tickee/field-error.tsx:9` (`text-caption text-danger-text`, icon `OctagonAlert`); `Input` `aria-invalid:border-danger-text`.
  - `S/publish-panel.tsx:295` "Mở bán" `primary`, `disabled`, `aria-describedby`. Điều kiện :64-93, không có Closed Beta.
  - `components/tickee/page-heading.tsx:26` `h1` `text-h2 md:text-h1`, `SplitTitle`. `tao/create-event.tsx:13` "Tạo Sự kiện"; `thiet-lap/event-setup.tsx:27` `event.name`.
- Test:
  - Playwright chỉ có project di động (`playwright.config.ts:31,35`); test ≥ `md` tự `setViewportSize`.
  - Spec mở wizard: `e2e/event-draft.spec.ts` (14 chỗ), `e2e/publish.spec.ts` (30), `e2e/ticket-types.spec.ts`, `e2e/purchase-form.spec.ts`, `e2e/event-image.spec.ts`. Dùng lại mock và helper đang có trong các file đó.
  - Test cũ kiểm hình: `e2e/purchase-form.spec.ts:298-301` (radio xem trước 20px, `rgb(137,140,125)`, `rgb(234,234,226)`); `e2e/event-draft.spec.ts:323`, `e2e/event-settings.spec.ts:357` (`h1` theo tên truy cập).

## Tasks & Acceptance

**Execution:**
- [x] `components/tickee/wizard-stepper.tsx`:
  - Tên bước :48 `text-label` → `text-caption-strong`; giữ `truncate` và màu.
  - Vòng hiện tại: `bg-btn-on-light text-btn-on-light-foreground` → `bg-stage text-ink-accent dark:bg-primary dark:text-primary-foreground`.
  - Sửa docblock theo hình mới.
  -- AC stepper sáng, tối.
- [x] `S/event-info-form.tsx`, `S/ticket-types-editor.tsx`, `S/order-limit-field.tsx`, `S/purchase-form-editor.tsx`, `S/publish-panel.tsx`, `S/[eventId]/event-payout-account.tsx` -- thẻ và khối tải `rounded-lg` → `rounded-xl`; `text-meta` → `text-body-sm` -- AC thẻ, Hạng vé, Form mua, mở bán, bề mặt dùng chung.
- [x] `S/ticket-type-dialogs.tsx` -- `text-meta` → `text-body-sm` -- AC Hạng vé.
- [x] `S/event-gate.tsx` -- `EmptyState` không quyền :94 và khối tải :38 `rounded-lg` → `rounded-xl` -- AC nhánh phụ.
- [x] `components/tickee/event-image-picker.tsx` -- khung xem ảnh `rounded-md` → `rounded-lg` (thang `rounded`: ảnh trong khối); `text-meta` → `text-body-sm` -- AC ô ảnh bìa.
- [x] `components/tickee/purchase-form-preview.tsx` -- `text-meta` → `text-body-sm` -- AC Form mua.
- [x] `e2e/event-draft.spec.ts`, `e2e/ticket-types.spec.ts`, `e2e/purchase-form.spec.ts`, `e2e/publish.spec.ts` -- mỗi file thêm `describe('Story 12.11 (light|dark)')` phủ các hàng Matrix của bước đó:
  - đo bằng `getComputedStyle`/`boundingBox` ở 1280 và 390, sáng và tối;
  - stepper: cả ba `data-state`, cỡ vòng, màu nền và số, cỡ tên, vạch nối 24/40, dòng dưới `md`;
  - nút: biến thể qua màu nền, bo pill, tắt `opacity .4`;
  - lỗi tại ô, tiêu đề bước 1 và bước 2, ảnh bìa không `filter`;
  - nhánh đang tải, lỗi, không quyền của `/thiet-lap`;
  - bề mặt dùng chung: thẻ ở Cài đặt Sự kiện và tab Hạng vé bo 24.
  -- Matrix.

**Acceptance Criteria:**
- Given wizard, Cài đặt Sự kiện, tab Hạng vé và Form mua, when đọc DOM, then mọi `data-slot`, `data-state`, `aria-*`, câu chữ, thứ tự bước và thứ tự Tab trong Code Map vẫn có.
- Given `git diff 1276d00a <tree> --stat -- apps/api packages apps/web/lib`, then rỗng. `grep -nE '#[0-9a-fA-F]{3,8}\b'` trên các dòng `.tsx` thêm mới rỗng.

## Implementation Notes

- Mã nguồn đúng Code Map: chỉ đổi className (`rounded-lg` → `rounded-xl` cho thẻ và khối tải, `text-meta` → `text-body-sm`, khung ảnh bìa `rounded-md` → `rounded-lg`) và vòng, tên bước của `wizard-stepper`. Không đụng `event-wizard.tsx`, `page-heading`, `split-title`, `field-error`, `button`, `input`, `globals.css`, `event-settings.tsx`; `rounded-md` của ô điều kiện mở bán và khối tiêu đề của `event-gate` giữ.
- Test: `describe('Story 12.11 (light|dark)')` thêm cuối `event-draft`, `ticket-types`, `purchase-form`, `publish`; thêm một test `Story 12.11 (light|dark)` cuối `e2e/event-image.spec.ts` cho ô ảnh bìa đã có ảnh (helper ảnh, kho ảnh giả nằm ở file đó; `EventDetail` của `event-draft` cố định `imageKey: null`). Test cũ không sửa; chỉ thêm `Locator` (và `memberMe`, `eventMembership` ở `event-draft`) vào dòng import.
- Cao nút trong `Dialog` đọc từ `height` tính toán, không từ `boundingBox`: hộp vẽ đang chạy hiệu ứng mở nhỏ hơn cỡ thật.
- Problem ghi vòng bước hiện tại cũ ở sáng là "mực số trắng"; thật ra `--btn-on-light-*` của 12.1 đã cho mực số chanh (`globals.css:121-122`), nên chỉ chế độ tối đổi thật. Test chạy cả sáng lẫn tối; lượt tối bắt được nếu trả lại lớp cũ (review #2).
- Vá sau review (19/12/2026), chỉ file test: `publish.spec.ts` đo thẻ "Mở bán" ở nhánh đang tải, đã mở bán và bị khóa; `purchase-form.spec.ts` đo "Sửa"/"Xóa" của hàng câu hỏi và nút của hộp "Thêm câu hỏi"; `event-draft.spec.ts` đo pill và cao 48 ở 390, "Bước sau" ở wizard chỉ đọc (BTC bị khóa), tìm dòng lỗi theo từng id của `aria-describedby` và đo màu icon; `ticket-types.spec.ts` đổi `window` → `saleWindow`.
- Lần chạy đầu của subagent bị ngắt giữa chừng (máy ngủ, lỗi API) sau khi sửa xong mã nguồn; được gọi tiếp và làm nốt phần test.
- Test đỏ rồi xanh trong lượt này: `dashboard-shell.spec.ts:1236` (Story 12.8, ios-webkit), ghi vào `deferred-work.md` với `story: E2-8`.
- Kiểm cuối (19/12/2026, sau khi vá):
  - `pnpm typecheck`, `pnpm lint:deps` qua; unit 882/882; build qua.
  - `pnpm test:e2e` 2544 passed, 32 skipped, 0 failed, không test đỏ rồi xanh.
  - Scope guard (`1276d00a..16578b2a`, `apps/api packages apps/web/lib`) rỗng; grep hex trong `.tsx` thêm mới rỗng; các file đã chạm không còn `text-meta`.
- Kiểm thủ công chưa làm: xem `/tao` và `/thiet-lap` cả bốn bước ở sáng và tối, 390px và 1280px, đối chiếu `key-event-wizard.html` khung 1–5. Đang ở `main` nên bước 5 không ghi mục hoãn; Mason kiểm khi duyệt giao diện trước lúc commit.

## Spec Change Log

## Review Triage Log

Vòng 1 (19/12/2026). Diff `1276d00a..4b71ddbe`.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|-------|-----------|---------|------------|-------|
| 1 | Verification | Bo 24 của thẻ "Mở bán" ở nhánh bị khóa (`FrozenPanel` :388), đã mở bán (`PublishedLink` :408) và khối tải :266 không test nào đo | low | Gap đã kiểm: `expectPublishCard` chỉ gọi trên bản nháp chưa khóa; ba chỗ này là literal riêng | patch (gộp #11) |
| 2 | Verification | Problem ghi vòng cũ ở sáng "mực số trắng", thật ra đã mực số chanh; test sáng không phân biệt cũ và mới | low | `globals.css:121-122` `--btn-on-light-bg` #111209, `--btn-on-light-fg` #C6F135. Chỉ chế độ tối đổi; lượt tối của test bắt được revert | reject: sửa là sửa spec; ghi vào Implementation Notes |
| 3 | Edge | Cài đặt Sự kiện có thẻ bo 24 (dùng chung) cạnh thẻ bo 20 | low | `[eventId]/event-settings.tsx:475`, `google-sheets-section.tsx:70`, `cancel-event-section.tsx:156` còn `rounded-lg` | reject: Never chấp nhận tới story của trang; defer story 12.12 (gộp #4, #7) |
| 4 | Edge | Khối tải của `EventGate` bo 24 rồi thẻ nội dung các tab khác bo 20 | low | `members-tab.tsx:30`, `member-assign-form.tsx:50`, `checkin-tab.tsx:33`, `checker-list.tsx:257`, `refund-section.tsx:349`, `event-tabs.tsx:91` còn `rounded-lg`; chỉ thấy lúc đang tải. Approach ghi `EventGate` đổi theo | reject: theo Approach; defer story 12.12 (gộp #3) |
| 5 | Blind | Test chập chờn của 12.8 gửi E2-8 dù 12.8 còn ở review | false | Luật dự án (Retro Epic 6 G7) bắt mọi test đỏ rồi xanh thành mục `story: E2-8`; sửa test cũ cần Mason duyệt | reject |
| 6 | Blind | Mục hoãn test chập chờn ghi dòng tên test (:1224) thay dòng assertion; gợi ý `toBeCloseTo` không lắp được vào `toEqual([34, 34])`; khối còn khoảng 15 phép đo `boundingBox` bằng tuyệt đối; "1/180" không rõ đếm gì | low | `dashboard-shell.spec.ts:1236` `expect([a.width, a.height]).toEqual([34, 34])` | patch: sửa mục hoãn |
| 7 | Blind | Thẻ bo 20 và khoảng 30 `text-meta` còn ở các tab Sự kiện khác, chưa có chủ | low | `text-meta` có chủ: 12.14 xóa alias và đổi mọi chỗ còn lại (`epic-12-context.md`). Phần bo thẻ như #3 | reject phần alias; phần bo thẻ gộp #3 |
| 8 | Blind | Kiểm "không có điều kiện Closed Beta" chỉ chứng minh mock không có mã beta | false | `PAID_CONDITIONS` = `ALWAYS_CONDITIONS` (`organizer-mock.ts:169`) + 2 mã = đủ 6 mã của `PublishConditionCode` (`packages/contracts/src/publish.ts:12-24`), nên test hiện mọi chữ điều kiện có thể có | reject |
| 9 | Blind | Test không phát hiện được đổi alias `text-meta`; không có grep xác nhận đã hết `text-meta` | false | `text-meta` và `body-sm` cùng 14/22 400 (`globals.css:396-399`, :467-471): không có hình nào để giữ. Grep chạy ở lượt kiểm cuối | reject |
| 10 | Blind | Form mua: chưa kiểm "Thêm"/"Lưu" của hộp câu hỏi là `button-primary`, "Sửa"/"Xóa" của hàng câu hỏi `button-secondary` sm | low | AC 12.11 nêu cả hai; test mới không mở hộp câu hỏi, chỉ đo "Lên"/"Xuống" | patch |
| 11 | Blind | Chưa test: `FrozenPanel`, `PublishedLink`, khối tải "Mở bán"; `ReadOnlyLine` tài khoản nhận tiền; `ReadOnlyPurchaseForm` | low | Ba chỗ đầu như #1. `ReadOnlyLine` dùng chung `sectionClass` (:42, :70) đã đo; `PurchaseFormReview` đã đo | patch phần đầu (gộp #1); phần còn lại false |
| 12 | Blind | Hàng hành động chỉ test ở bước 2; thiếu "Bước sau" `secondary` của chế độ chỉ xem; ở 390 chưa đo pill và cao 48 như tên test | low | Code Map ghi "Bước sau" là "chỉ kiểm"; tên test hứa "(1280, 390)". Các bước dùng chung một JSX nên bước 4 không cần riêng | patch |
| 13 | Blind | Helper test (bảng màu, pill, hairline) chép ở 5 file, đã lệch nhau | low | Chỉ người sửa test gặp; sửa cần file helper mới (như 12.10 #10) | reject |
| 14 | Blind | `const window` che biến toàn cục DOM | low | `ticket-types.spec.ts:746`; sửa là đổi tên | patch |
| 15 | Blind | Stepper không có xử lý `forced-colors`: bước hiện tại trông như bước sắp tới | low | Có từ trước 12.11 (vòng cũ cũng chỉ phân biệt bằng nền) | defer story 12.14 |
| 16 | Blind | Test lỗi tại ô tìm phần tử lỗi bằng cả giá trị `aria-describedby` như một id; chỉ đo cỡ icon, không đo màu | low | `event-info-form.tsx:174` ghép hai id khi có `timeLockedHint`; sửa trực tiếp | patch |

## Design Notes

**Vòng hiện tại dùng `dark:` thay lớp riêng trong `globals.css`:** AC đưa selector `[data-slot="wizard-stepper"] [data-state="current"]` làm ví dụ, vì `btn-on-light` ở tối thành nền sáng. `bg-stage text-ink-accent dark:bg-primary dark:text-primary-foreground` cho cùng kết quả và cùng cách với chip lọc ở 12.10, không thêm CSS toàn cục. `data-state`, `aria-current` giữ.

**`EventGate` dùng chung với các tab Sự kiện:** đổi bo khung không quyền và khối tải là đổi cho mọi tab, cùng thang thẻ 24 mà 12.9–12.10 đã áp.

**Lệch mock, theo spine:** "Tiếp" là `button-primary` chanh (mock vẽ `button-ink`).

## Verification

**Commands:**
- `pnpm typecheck` -- expected: exit 0
- `pnpm lint:deps` -- expected: exit 0
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh
- `pnpm exec sh scripts/dev-env.sh turbo build --filter=@tickee/web` rồi `pnpm --filter @tickee/web exec playwright test e2e/event-draft.spec.ts e2e/ticket-types.spec.ts e2e/purchase-form.spec.ts e2e/publish.spec.ts e2e/event-settings.spec.ts e2e/event-image.spec.ts` -- expected: xanh cả hai project
- `pnpm test:e2e` -- expected: xanh, không test đỏ rồi xanh
- `git diff 1276d00a <tree> --stat -- apps/api packages apps/web/lib` -- expected: rỗng

**Manual checks (if no CLI):**
- Xem `/tao` và `/thiet-lap` cả bốn bước ở sáng và tối, 390px và 1280px; đối chiếu `key-event-wizard.html` khung 1–5.
