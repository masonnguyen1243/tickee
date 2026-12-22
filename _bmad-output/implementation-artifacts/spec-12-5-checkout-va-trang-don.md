---
title: 'Story 12.5: Checkout và Trang Đơn'
type: 'feature'
created: '2026-12-16'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: 'fd65b4044ce34b567c5bc93c6ed18549d61720eb' # cây làm việc sau 12.4 (chưa commit); diff riêng 12.5: git diff fd65b404
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Checkout, Trang Đơn và Vé vẫn mang hình cũ:
- thẻ tóm tắt và form bo 20px, alias chữ cũ (`text-meta`, `text-headline`, `text-amount`);
- số tiền cần trả màu trắng thay vì chanh;
- `recipient-trust-block` và `reassurance-line` bo 20px, icon dùng `text-primary`;
- `ticket-card` là thẻ sáng một khối với lưới "Thời gian / Người mua" hai cột, lỗ bấm 20px, không có cuống mực;
- Vé đã check-in ở `/xem-ve` chỉ mờ QR, không có tem.

**Approach:** Restyle theo AC 12.5 (`epics.md:3575-3721`) và DESIGN.md › Components › Người mua, Thanh toán & Vé, chỉ bằng CSS, `className` và JSX trình bày. Dùng lại `StageBlock`, `data-surface="ink"`, lớp `duotone-image`, `QrPlate`, `StatusBanner`, `EmptyState` đã có. Hành vi, câu chữ, `data-slot`, `role`, `aria-*` và thứ tự màn giữ như code.

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web`: CSS, `className`, JSX trình bày, `variant`/`size` của `Button`, comment. Component trình bày mới được phép.
- Token spine ánh xạ sang biến code: surface = `card`, sunken = `muted`, ink = `stage`, ink-dark = `stage` ở tối, ink-border = `stage-line`, ink-muted = `stage-muted`, ink-foreground = `stage-foreground`, ink-accent = `ink-accent`, page-dark = `background` ở tối.
- Giữ mọi móc kiểm (`data-slot`, `data-*` trạng thái, `role`, `aria-*`, tên truy cập) và `textContent` của mọi phần tử đang có chữ.
- `className` mới không chứa hex.
- File nào story chạm thì đổi alias chữ sang tên mới cùng giá trị: `text-meta` → `text-body-sm`, `text-headline` → `text-h2`, `text-amount` → `text-figure-lg`. Chỗ AC nêu cỡ khác thì theo AC.
- Khung có cuộn chứa phần tử focus được đệm đủ 6px (Quyết định 5 spec 12.2).
- `prefers-reduced-motion: reduce` không có hiệu ứng mới. `ticket-rise` và rung giữ như code.
- Màn 375×667 vẫn thấy đủ 7 mục của màn chờ thanh toán không cần cuộn (test `purchase.spec.ts:1284`).
- E2e chỉ sửa selector hay câu chữ, trừ chỗ có quyết định ghi bên dưới. Được thêm test mới.
- Không commit, không tạo branch, không mở PR.

**Never:**
- Không sửa logic, hook, state, data fetching, `apps/api`, `packages/contracts`, route, `lib/` (gồm `lib/order/status-copy.ts`, `lib/event/selection.ts`, `use-server-countdown`). Không viết helper định dạng mới.
- Không đổi thứ tự trường, câu chữ, dấu bắt buộc, tự điền hay cách cuộn tới lỗi của form Checkout. Radio giữ native, không dùng `radio-filter`.
- Không dựng: khối mực tóm tắt Sự kiện, ảnh, sticker hay tag ở Checkout và Trang Đơn (A10); QR thanh toán; thanh chanh "Vé của bạn đã sẵn sàng!" (mock khung 1, 4); lưới meta 2 cột, dòng mã Vé, ảnh Sự kiện trong cuống; vuốt, chấm phân trang, "Chia sẻ vé", "Tải ảnh Story", "Vé khác trong Đơn"; dòng "Cổng chính · Lan soát"; giờ check-in (dữ liệu chưa có, N9).
- Không thêm `ink-block` cho "Đang kiểm tra" và "Đã hủy": code chỉ có `status-banner`, AC nói "theo code".
- Không đổi đệm của `payment-summary` (`p-gutter-mobile` 16px): đổi sang 20px của mock làm màn 375×667 sát giới hạn.
- Action item E7-6, E7-7 không bị kích hoạt: thay đổi thuần giao diện của Epic 12 không tính là "chạm lại" (Mason quyết 16/12).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Checkout đầu trang | 390px, 1280px | tên Sự kiện `body-sm` muted trên `<h1>` "Tóm tắt Đơn" `h2`; một cột 480px; không khối mực ngoài `purchase-bar` | N/A |
| `checkout-summary` | 2 Hạng vé | thẻ `card` hairline bo 24px đệm 20px; dòng ngăn hairline; "Tổng · N vé" caption muted + tổng `total` | N/A |
| Lỗi tại trường | gửi khi trống | viền `danger` + dòng caption có icon (12.3); cuộn tới lỗi đầu không bị thanh che | N/A |
| Lỗi không thuộc trường | 5xx khi gửi | khối `role="alert"` (`checkout-submit-error`) có icon, ngay trên thanh, "Thử lại" `secondary` | "Thử lại" gửi lại như code |
| Form chưa tải / tải lỗi | đang tải / lỗi | skeleton một khối bo 24px / `status-banner` danger "Chưa tải được form mua" + "Thử lại" | N/A |
| Checkout từ `lg` | 1280px | thanh tĩnh, ngay dưới `checkout-data-note`, cách 10px | N/A |
| Chờ thanh toán | 375×667 | thứ tự 7 mục như code, thấy hết không cuộn; số tiền `figure-lg` chanh; "Mã Đơn" + mã `code` mono; "Thanh toán" `button-ink` ngoài khối | N/A |
| Chờ lâu | ~2 phút | `reassurance-line` mực bo 24px đệm 14px, khiên chanh, `body-sm`, trong vùng `aria-live` | N/A |
| Thành công `shown` | 1–3 Vé, sáng / tối | khối đầu mực, Vé đầu đè 24–36px; mỗi Vé: cuống mực, răng cưa, 2 lỗ 28px, vùng QR sáng; tối có viền tách 3px | reduced motion: không trượt, không rung |
| Tên có " — " | "Giải chạy — Hồ Gươm" | tiêu đề cuống tách dòng, phần sau `display-light`; `textContent` giữ | tên không có " — " thì một khối |
| `email` / `pending` / đã kết thúc | `data-tickets` | khối đầu như code (icon thư / tích / không icon); câu và banner như code | N/A |
| `/xem-ve` đã check-in | `status: checked_in` | cuống `saturate(.2)`, tấm QR mờ .18, tem "Đã check-in" xoay −8° giữa tấm (`aria-hidden`), badge neutral ngay trên thẻ | N/A |
| `/xem-ve` Vé đã hủy | `qr: null` | chỉ cuống, bo đủ 4 góc, không răng cưa | N/A |
| `/xem-ve` đang tải | chưa có dữ liệu | skeleton theo hình thẻ (cuống + vùng QR) | N/A |
| 320px tối | Trang Đơn, `/xem-ve` | không cuộn ngang; QR đen trên tấm trắng | N/A |

## Quyết định (Mason, 16/12/2026)

1. **Độ mờ QR của Vé đã check-in:** sửa assertion của `e2e/shared-ticket.spec.ts:153` và tên test ở `:147` từ .25 sang .18, theo AC. Đây là ngoại lệ có duyệt cho luật "e2e chỉ sửa selector hay câu chữ" (như Quyết định 1 của 12.4).
2. **Badge trạng thái Vé ở `/xem-ve`:** đặt ngay trên thẻ, ngoài vỏ, như mock `direction-ink.html` 3c.
   - `TicketCard` render badge trước `<article>`, khi có `status`.
   - Test `shared-ticket.spec.ts:102-103,151-152` chỉ đổi selector, sang `[data-slot="shared-ticket"] [data-slot="status-badge"]`.
3. **Hàng Matrix "`/xem-ve` Vé đã hủy" không tới được** (quyết sau Matrix Test Audit):
   - `SharedTicketView` (`packages/contracts`, ngoài phạm vi) chỉ nhận `valid`/`checked_in`, bắt buộc `qr`; api trả 404 cho Vé hủy. Trang vì vậy luôn hiện `empty-state` "Không tìm thấy Vé".
   - Test e2e của hàng này kiểm: có `empty-state`, không thẻ, không `ticket-card-tear`.
   - Nhánh "không QR, không nút: chỉ cuống, bo đủ 4 góc" vẫn giữ trong `ticket-card` để dùng sau.

</frozen-after-approval>

## Code Map

Đường dẫn tính từ `apps/web/`.

- `app/(buyer)/layout.tsx`, `app/(public)/layout.tsx`: cột `max-w-content-max-buyer` (480px) cho mọi bề mặt của story đã có. Không đổi.
- `app/(buyer)/e/[slug]/checkout/page.tsx`:
  - Đầu trang `:86-89`: `text-meta` / `text-headline`.
  - `order-summary` `:90-116`: `rounded-lg bg-card p-card-padding shadow-card` (`shadow-card` là hairline `0 0 0 1px var(--border)`). "Sửa lựa chọn" là `Button variant="link" size="sm"`.
  - Dòng `:49-56` `text-meta`. Chân `:108-115`: `order-summary-count` `text-meta`.
- `app/(buyer)/e/[slug]/checkout/checkout-order-form.tsx` (chỉ `className` và JSX trình bày):
  - Lỗi tải `:262-275` (`StatusBanner` danger + link "Thử lại"). Skeleton `:277-284` `h-64 rounded-lg`.
  - Section form `:414` `rounded-lg`. Ghi chú trường `:306` và các dòng `:419-424` `text-meta`. Radio `:336-351`, `:389-404` native `size-5`, `min-h-11`.
  - `checkout-data-note` `:477`. `checkout-submit-error` `:484-498`: `rounded-md bg-danger-subtle p-card-padding text-danger-text`, chưa có icon.
  - `PurchaseBar` `:499-507`: chưa có `className`; từ `lg` thanh `static` dính sát dòng trên. Nút `className="w-35 shrink"` giữ (thanh đã đè bằng selector con ở 12.4).
  - Ô nhập và `FieldError` (`components/tickee/field-error.tsx`, icon `OctagonAlert`) đã đạt AC từ 12.3.
- `app/(buyer)/orders/[code]/order-payment.tsx`:
  - `payment-summary` là `StageBlock` (`:127-139`). Số tiền `text-amount`, chưa màu chanh. "Mã Đơn" `text-meta`; mã đã `font-mono text-code`. `CountdownChip` mặc định `surface="stage"`.
  - `payment-link-error`, `offline-line`, `payment-footer`, `retry.isError` dùng `text-meta`. Nút "Thanh toán" `primary-on-light` (`button-ink`) đã ngoài khối.
- `app/(buyer)/orders/[code]/order-view.tsx`:
  - `OrderSummary` `:199-231`: cùng kiểu thẻ với Checkout, `rounded-lg`, `text-meta`.
  - Đầu trang trạng thái khác `:346-358`: `text-meta`, `text-headline`.
  - `RefreshError` `:188` `text-meta`. Đoạn "Nếu bạn đã chuyển tiền…" `:103` `text-meta`.
  - Các nhánh khác (`StatusBanner`, `EmptyState`, nút) đã đạt AC.
- `app/(buyer)/orders/[code]/order-success.tsx`:
  - Khối đầu là `StageBlock` (`data-slot="stage-block"`, test `purchase.spec.ts:1125` dò theo đó): `pt-5`, `pb-[46px]` hoặc `pb-5`. Đệm ngang còn `p-gutter-mobile` 16px.
  - Tròn icon `size-12 bg-stage-line text-primary`. Tên, `<h1>` và dòng email đang `text-meta` / `text-headline`.
  - `<ol aria-label="Vé của bạn" … -mt-[30px]>`. `OrderFooter` `:41` `text-meta`.
- `components/tickee/ticket-card.tsx` (`TicketCard` chỉ dùng ở `order-success.tsx:153` và `xem-ve/shared-ticket.tsx:66`; prop `actions` hiện không nơi nào truyền, vẫn giữ):
  - Vỏ `article` `rounded-lg bg-card shadow-card`.
  - `Row` + `dl` hai cột ("Người mua", "Thời gian", "Địa điểm"). Đường xé `mx-card-padding border-t-2 border-dashed`, lỗ `size-5 bg-background` ở `-left-[25px]`.
  - QR mờ `opacity-25` đặt trên `QrPlate`. Badge `StatusBadge` nằm trong phần thông tin.
- `components/tickee/qr-plate.tsx`: tấm `rounded-lg bg-qr-plate p-qr-plate-padding`, ảnh 200px (tấm 228px), đen trên trắng mọi chế độ. Đã đạt AC, không đổi.
- `components/tickee/recipient-trust-block.tsx`: thẻ `rounded-lg`; ô icon `size-icon-button` (40px) `rounded-md bg-stage text-primary`; `dt` `text-meta`.
- `components/tickee/reassurance-line.tsx`: `data-surface="ink"`, `rounded-lg bg-stage p-[14px] text-label font-medium`; icon `text-primary`; tối chưa có viền `stage-line` như `StageBlock`.
- `app/(public)/xem-ve/shared-ticket.tsx`: `Loading` là hai khối `h-40`, `h-64`. `<h1 className="sr-only">` giữ.
- `app/(public)/e/[slug]/event-hero.tsx:74-83`: `HeroTitle` tách tên tại " — " (12.4). Cuống Vé cần cùng cách tách.
- `app/globals.css`:
  - Có sẵn: `text-figure-lg`, `text-code`, `text-display-xs`, `text-display-light`, `text-eyebrow`, `text-stamp`, `--spacing-ticket-notch` (28px), `--spacing-qr-plate*`, `animate-ticket-rise`, `.duotone-image` (fallback khi không có `<img>`), khối `[data-surface='ink']` (đặt `--foreground`, `--muted-foreground`, `--border`, `--brand-text` = chanh).
  - Trong khối `data-surface="ink"`, `border-border` thành `ink-border`. Vỏ Vé không nằm trong khối nên vẫn là hairline của trang.
- Test đang khóa:
  - `purchase.spec.ts`:
    - `:1040`: `ticketCards` = `[data-slot="ticket-card"]`.
    - `:1079-1097` (`expectQrPlates`): tấm trắng, ảnh ≥ 200, giải mã đúng.
    - `:1131-1160`: `ticket-card-position` "· Vé 1/2", `ticket-card-qr-label`, `ticket-card-holder`, thẻ chứa chuỗi giờ, đè 24–36px, `animation-name`.
    - `:1186`: nền vỏ ở tối `rgb(21, 23, 15)`, tức `card` tối, giữ.
    - `:1284-1345`: 7 mục trong 375×667, chip chanh viền `border-[1.5px]`.
    - `:1515-1523`: nút "Thanh toán" ở tối.
    - `:1820-1928`: thanh mua.
  - `order-live.spec.ts`:
    - `:165`: `animation-name`.
    - `:396-409`: màn `email` ở 320px.
    - `:706-721`: `reassurance-line` nằm trong `payment-status`.
  - `shared-ticket.spec.ts`:
    - `:61`: `card` = `[data-slot="ticket-card"]`.
    - `:98-112`: tier, position, venue, badge trong thẻ, không có "Người mua", `opacity` 1.
    - `:147-157`: check-in .25, sửa theo Quyết định 1.
    - `:200-211`: 320px tối.
- Mock: `mockups/key-checkout.html` C1–C3, P1; `mockups/key-order-success.html` khung 1–4, CSS `.tk`, `.stub`, `.perf`, `.qrz`; `mockups/direction-ink.html` 3c (`.used .stamp`). Spine thắng mock.

## Tasks & Acceptance

**Execution:**
- [x] `components/tickee/split-title.tsx` -- thêm `SplitTitle({ text })`: tách tại " — " đầu tiên thành `{trước}{' '}<span className="block text-display-light">— {sau}</span>`, không có " — " thì trả chuỗi. `event-hero.tsx` bỏ `HeroTitle` và dùng `SplitTitle` -- một cách tách cho hero và cuống Vé.
- [x] `app/(buyer)/e/[slug]/checkout/page.tsx` -- đầu trang `text-body-sm` / `text-h2`. `order-summary` `rounded-xl`. Dòng giá `text-body-sm`. `order-summary-count` `text-caption` -- AC checkout-summary.
- [x] `app/(buyer)/e/[slug]/checkout/checkout-order-form.tsx`:
  - section form và skeleton `rounded-xl`;
  - `text-meta` → `text-body-sm`;
  - `checkout-submit-error` theo hình `status-banner` danger (bo `rounded-lg`, icon `OctagonAlert` `aria-hidden`, chữ giữ);
  - `PurchaseBar className="lg:mt-stack"`.
  -- AC form Checkout và thanh từ `lg`.
- [x] `app/(buyer)/orders/[code]/order-payment.tsx` -- số tiền `text-figure-lg text-ink-accent`. `text-meta` → `text-body-sm`. Thứ tự và đệm giữ -- AC payment-summary.
- [x] `app/(buyer)/orders/[code]/order-view.tsx` -- `OrderSummary` cùng kiểu với `checkout-summary` (`rounded-xl`, chân `text-caption`). `text-meta` → `text-body-sm`. `text-headline` → `text-h2` -- các trạng thái khác.
- [x] `app/(buyer)/orders/[code]/order-success.tsx` -- khối đầu đệm ngang 20px (`px-5`). Icon `text-ink-accent`. Tên và dòng email `text-body-sm`, `<h1>` `text-h2`. `OrderFooter` `text-body-sm` -- AC order-success-head.
- [x] `components/tickee/recipient-trust-block.tsx` -- thẻ `rounded-xl`. Ô icon 40px `rounded-sm bg-stage`, khiên `text-ink-accent`. `dt` `text-body-sm` -- AC recipient-trust-block.
- [x] `components/tickee/reassurance-line.tsx` -- `rounded-xl`, `text-body-sm font-medium`, icon `text-ink-accent`, tối thêm `dark:border dark:border-stage-line` -- AC reassurance-line.
- [x] `components/tickee/ticket-card.tsx` -- dựng lại hình theo Design Notes:
  - vỏ `rounded-2xl`;
  - cuống mực có eyebrow, `SplitTitle` `display-xs`, dòng Hạng vé và `dl` một cột;
  - răng cưa thụt 22px, 2 lỗ 28px;
  - vùng QR;
  - đã check-in: `saturate-20`, tấm `opacity-18`, `ticket-stamp`;
  - tối: viền vỏ và viền tách 3px;
  - badge ngay trên thẻ, ngoài vỏ (Quyết định 2).
  
  Giữ props, `aria-label`, `data-slot`, `data-status`, nhãn QR. Bỏ `Row`.
- [x] `app/(public)/xem-ve/shared-ticket.tsx` -- `Loading` thành skeleton theo hình thẻ: vỏ `rounded-2xl` hairline, khối cuống, khối tấm QR 228px. `role="status"` và chữ `sr-only` giữ -- AC `/xem-ve`.
- [x] `e2e/shared-ticket.spec.ts` -- áp Quyết định 1 và 2. Thêm test:
  - cuống nền mực, có tem `aria-hidden` "Đã check-in" khi đã check-in;
  - cuống `saturate`;
  - Vé đã hủy không có `ticket-card-tear`;
  - skeleton có trước khi có dữ liệu.
- [x] `e2e/purchase.spec.ts` -- thêm describe `Story 12.5 (light|dark)` cho các hàng Matrix:
  - Checkout: đầu trang, summary bo 24px, count caption, submit error có icon, thanh từ `lg` dưới data note;
  - Trang Đơn: số tiền màu `ink-accent`, trust block bo 24px, ô icon mực;
  - Thành công: cuống mực, lỗ 28px, răng cưa thụt 22px, tên " — " tách dòng, viền tách 3px ở tối, khối đầu đệm 20px.
  
  Selector theo `data-slot` có sẵn, giá trị màu theo `PALETTE` như 12.4.

**Acceptance Criteria:**
- Given mọi màn của story, when đổi giữa sáng và tối, then không có cặp màu nằm ngoài bảng tương phản đã kiểm của DESIGN.md, và QR luôn đen trên trắng.
- Given Trang Đơn Thành công `shown` ở sáng, when xem Vé đầu, then mép vỏ (hairline) tách cuống mực khỏi khối đầu mực. Ở tối, viền tách 3px màu nền trang làm việc đó.
- Given `git diff fd65b404 --stat -- apps/api packages apps/web/lib`, when chạy, then rỗng.

## Implementation Notes

- Làm đúng Code Map, chỉ lớp UI `apps/web` (className, JSX trình bày, comment) + `components/tickee/split-title.tsx` mới. `git diff fd65b404 --stat -- apps/api packages apps/web/lib` rỗng; grep hex trong `className` mới rỗng.
- `ticket-card`: theo đúng công thức Design Notes. Hai chỗ tự quyết:
  - viền đáy tối `dark:border-b dark:border-stage-line` của cuống chỉ có khi cuống có phần dưới (QR hoặc nút); cuống đứng một mình bo đủ 4 góc, không viền đáy;
  - `dl` chỉ dựng khi có Người mua hoặc Địa điểm; có nút mà không QR thì nút nằm trong khối `p-5` riêng (`data-slot="ticket-card-actions"`). Hiện không màn nào truyền `actions`.
- `/xem-ve` Vé đã hủy (hàng Matrix): không tới được. `SharedTicketView` (packages/contracts, ngoài phạm vi) chỉ nhận `valid`/`checked_in` và bắt buộc `qr`; api trả 404 cho Vé hủy → trang hiện `empty-state`. Test e2e của hàng này vì vậy kiểm "không thẻ, không `ticket-card-tear`, có empty-state"; nhánh "chỉ cuống, bo 4 góc" của component có code nhưng chưa màn nào dựng được.
- Tối: ô icon của `recipient-trust-block` (`bg-stage` = `ink-dark`, trùng nền thẻ `surface-dark`) thêm viền 1px `ink-border` như mọi khối mực (DESIGN.md), vẫn 40×40.
- `ticket-card`: khung `relative` quanh `QrPlate` luôn có, mọi trạng thái; chỉ bật/tắt `opacity-18` và tem, để đổi trạng thái (vd. refetch sau khi soát vé) không gắn lại `QrPlate`.
- `checkout-submit-error`: phần trong xếp cột (`flex-col items-start`): câu luôn là dòng đầu ngang icon, "Thử lại" dưới câu.
- Skeleton `/xem-ve` giữ chỗ cả pill badge trên thẻ và dòng nhãn QR trên tấm, để thẻ và tấm không nhảy khi có dữ liệu.
- E2E: `shared-ticket.spec.ts` áp Quyết định 1 (.18) và 2 (selector badge `[data-slot="shared-ticket"] [data-slot="status-badge"]`), thêm describe `Story 12.5 (light|dark)` (5 test × 2). `purchase.spec.ts` thêm describe `Story 12.5 (light|dark)` (8 test × 2, gồm skeleton form Checkout bo 24px).
- `OrderEnded`: khối đầu dùng `px-5 py-5`, không `p-5` (`.p-gutter-mobile` của `StageBlock` đứng sau `.p-5` trong CSS build nên thắng, đệm còn 16px). `order-live.spec.ts` ("paid mà Sự kiện đã kết thúc") kiểm đệm 20px cả bốn phía.
- Kiểm 16/12: `pnpm typecheck` ✓, `pnpm lint:deps` ✓, `pnpm --filter @tickee/web test` 882/882 ✓ (cần bản build `.next` cho `start.process.test.ts`), `playwright test` toàn bộ 2090 passed / 32 skipped / 0 failed (10.6 phút, 2 project). Xem tay bằng ảnh chụp Playwright: Thành công 390/320 sáng–tối, `/xem-ve` đã check-in sáng–tối, Checkout 1280, chờ thanh toán 375.
- Matrix Test Audit (16/12): thêm test skeleton form Checkout và đệm màn đã kết thúc; hàng "`/xem-ve` Vé đã hủy" theo Quyết định 3 (Mason). Review: 3 layer, 24 phát hiện → 22 mục (Review Triage Log): 7 patch, 1 defer (`cn()` chưa biết token spacing → 12.14), 14 bác.
- Kiểm sau patch review (16/12, 23:22): `pnpm typecheck` ✓, `pnpm lint:deps` ✓, `pnpm --filter @tickee/web test` 882/882 ✓, `pnpm test:e2e` (build + toàn bộ, 2 project) 2094 passed / 32 skipped / 0 failed (10.9 phút), không test nào đỏ rồi xanh. Lệnh chặn phạm vi `apps/api packages apps/web/lib` rỗng; grep hex trong `className` mới rỗng. Kiểm thủ công trên `next start` (Verification › Manual checks) chưa làm: đang ở `main`, bước đóng của build bỏ qua.

## Spec Change Log

## Review Triage Log

Ba layer chạy trên diff `git diff fd65b404 0d8467b9` (77,6 kB): Blind Hunter 16, Edge Case Hunter 5, Verification Gap 3. Tổng 24 phát hiện, gom thành 22 mục; #3, #6, #7 và #16 gộp các phát hiện cùng gốc. Trước review, Matrix Test Audit đã vá đệm `OrderEnded` (`p-5` thua `p-gutter-mobile`) và thêm test skeleton form Checkout.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|---|---|---|---|---|
| 1 | Gap #1 | Không test nào kiểm màu tiêu đề cuống, phần mảnh và `ticket-card-tier` | medium | Ba phần này lấy màu kế thừa từ `text-foreground` của cuống. Bỏ class đó thì chúng thành `card-foreground` #111209 trên `stage` #111209 ở sáng, mà mọi assertion vẫn xanh | patch |
| 2 | Gap #2 | Test lớp `duotone-image` không kiểm lớp phủ kín cuống | low | Bỏ `absolute inset-0` thì `.duotone-image { position: relative }` thắng, lớp cao 0px, mà bốn assertion (aria-hidden, opacity, pointer-events, gradient) vẫn xanh | patch |
| 3 | Gap #3, Blind #12 (phần `OrderSummary`) | `OrderSummary` ở `/orders` (bo 24, "Tổng · N vé" caption) chưa có test | low | Test 12.5 chỉ kiểm `order-summary` ở Checkout; các test `/orders` chỉ kiểm có mặt, vị trí, chữ | patch |
| 4 | Blind #1 | sprint-status còn `in-progress` dù spec `in-review` | false | step-05 mới đổi story sang `review`; lúc review, `in-progress` là đúng | bác |
| 5 | Blind #2 | `checkout-submit-error` chép lại markup của `StatusBanner` | low | `StatusBanner` không nhận `ref` và đặt cứng `data-slot="status-banner"`, mà form cần focus qua ref và `data-slot="checkout-submit-error"`. Dùng lại được thì phải mở rộng API của `StatusBanner`; hiện hai bên chưa lệch nhau | bác (sửa thêm API) |
| 6 | Blind #3, Edge #2 | Khi câu lỗi và "Thử lại" cùng hàng, icon lệch khoảng 9px so với chữ | low | Đo ở Chromium, cột 480: câu `SUBMIT_NETWORK_ERROR` 322,3px + gap 8 + nút 78,5 = 408,8px, chỗ trống 408px. Chỉ xuống dòng nhờ dư 0,8px, nên font khác (WebKit) có thể dồn một hàng: hàng `items-center` cao 40px, icon `mt-px` | patch |
| 7 | Blind #4, Edge #1 | `TicketCard` trả Fragment: `className`/`style` không áp lên badge, khoảng cách badge–thẻ dựa vào `gap` của cha | low | Chỉ `/xem-ve` truyền `status`; trang này không truyền `className`/`style`, và cha có `gap-stack`. Thành công truyền animation nhưng không có `status`. Sửa phải thêm vỏ bọc | bác (không nơi gọi nào gặp) |
| 8 | Blind #5 | Trạng thái Vé nằm ngoài `<article>` | low | Quyết định 2 của Mason đặt badge ngoài vỏ. Thứ tự đọc vẫn là `h1` sr-only, badge, rồi thẻ; nhãn QR có ", đã check-in". Muốn sửa phải thêm `aria-describedby` và id | bác |
| 9 | Blind #6 | `QrPlate` gắn lại khi Vé chuyển sang `checked_in` | low | Đã check-in thì `QrPlate` nằm trong `div relative`, còn lại thì không, nên cây đổi hình và React gắn lại. `useEffect` chạy lại `toDataURL` và hiện ô giữ chỗ `animate-pulse` (`qr-plate.tsx:29-48`). `/xem-ve` refetch khi quay lại tab, nên gặp được ngay sau khi quét ở cổng | patch |
| 10 | Blind #7 | Ở tối, đường răng cưa đọc như một nét liền | false | Spine viết "cuống `ink-dark` viền `ink-border`" (DESIGN.md:676). Mock `key-order-success.html:194,206` cũng có viền đáy cuống ở tối, nét đứt đặt `top:-1px` đè lên viền đó | bác |
| 11 | Blind #8 | Ô icon của `recipient-trust-block` biến mất ở tối | low | `bg-stage` tối = #15170F, trùng `card` tối. DESIGN.md:52 và :298: mực ở tối là `ink-dark` cộng viền `ink-border`; ô icon đang thiếu viền đó | patch |
| 12 | Blind #9 | Skeleton `/xem-ve` không chừa chỗ cho badge và nhãn QR | low | Ở `/xem-ve` `status` luôn có, nên badge luôn hiện. Mỗi lần tải, thẻ bị đẩy xuống một hàng badge + `gap-stack`, rồi tấm QR bị đẩy thêm một dòng nhãn | patch |
| 13 | Blind #10 | Vị trí lỗ bấm viết tay; token `qr-plate` 224 lệch tấm 228 | low / false | Lỗ bấm: chỉ hại khi đổi token, và sửa cần `calc()`. Token: 224 là cạnh tối thiểu của spine (DESIGN.md:679); 228 đạt | bác |
| 14 | Blind #11 | `SplitTitle` chưa có unit test, chỉ tách " — " | false | E2E phủ cả hai nhánh: `public-event.spec.ts:618-634`, test Thành công và `/xem-ve` của 12.5. " — " là dấu tách của spine | bác |
| 15 | Blind #12 (phần còn lại) | Đầu màn `email`/`pending`, các `text-h2`, lỗi tải form chưa có assertion 12.5 | false | `email`/`pending` dùng chung `StageBlock` và tròn icon với `shown`, đã kiểm. Đổi alias không đổi giá trị (globals.css). Lỗi tải form không đổi và có test `purchase-form.spec.ts:536` | bác |
| 16 | Blind #13, Edge #5 | Nhánh "không QR" và "nút không QR" của `TicketCard` không tới được, không test | low | Quyết định 3 giữ nhánh này; nhánh `actions` có từ trước | bác (Quyết định 3) |
| 17 | Blind #14 | `PALETTE` chép ở ba file e2e | low | Chỉ hại khi đổi token, và sửa là refactor file chung | bác |
| 18 | Blind #15 | `cn()` không biết token spacing riêng (`gutter-mobile`, `card-padding`…), nên `p-*` truyền vào `StageBlock` thua theo thứ tự CSS | medium | Có từ trước. `lib/utils.ts` chỉ đăng ký `font-size`; 12.4 và 12.5 đều vấp (`p-block-inset-mobile`, `p-5`). `lib/` ngoài phạm vi 12.5 | defer |
| 19 | Blind #16 | Test mới gọi `mockOrders(page)` lặp với `mockAccount` | false | Hai route cùng handler, nên hành vi không đổi. File đã có 6 chỗ gọi như vậy từ trước | bác |
| 20 | Blind #17 | Hai class cho chanh trên mực (`text-brand-text`, `text-ink-accent`) | low | Design Notes chỉ định eyebrow `text-brand-text`; trong `data-surface="ink"` hai class cùng giá trị. Không nêu được chỗ nào lệch | bác |
| 21 | Edge #3 | Lỗ bấm tràn 14px khi khung có lề dưới 14px | false | Mọi nơi gọi nằm trong cột người mua lề 16px; test 320px kiểm lỗ nằm trong màn | bác |
| 22 | Edge #4 | Phóng chữ (text-only zoom) làm tem `whitespace-nowrap` tràn ngang ở 320px | low | Chỉ khi phóng chữ khoảng 200%; tem `aria-hidden`, chỉ trang trí. Muốn sửa phải chặn bề rộng mà không cho xuống dòng ở cỡ thường | bác |

## Design Notes

- **Hình `ticket-card`** (mock `key-order-success.html` `.tk`):
  - Vỏ `<article>` `relative rounded-2xl bg-card shadow-card`, không `overflow-hidden`, để lỗ bấm che được hairline ở mép.
  - Cuống `div data-surface="ink"` `relative rounded-t-2xl bg-stage px-5 pt-4.5 pb-5 text-foreground`. Không QR và không `actions` thì bo đủ 4 góc. Tối thêm `dark:border-b dark:border-stage-line`.
  - Lớp nền cuống: `div aria-hidden` `duotone-image pointer-events-none absolute inset-0 rounded-[inherit] opacity-15` (không `<img>`, nên ra gradient + halftone). Nội dung cuống `relative`.
  - Nội dung trên xuống:
    1. eyebrow `text-eyebrow uppercase tabular-nums text-brand-text` = `formatEventDateTime(startsAt)`. Không `aria-hidden`, vì đây là chỗ duy nhất có giờ trên thẻ.
    2. `<p className="mt-2 text-display-xs wrap-break-word">` chứa `SplitTitle`.
    3. dòng `mt-3` `text-label`: `ticket-card-tier` + `ticket-card-position` (`text-muted-foreground tabular-nums`, chữ "· Vé k/N" giữ).
    4. `dl` một cột `mt-3`: `dt` `text-caption uppercase text-muted-foreground`, `dd` `text-label text-foreground`, giữ `data-slot` `ticket-card-holder` / `ticket-card-venue`.
- **Răng cưa và lỗ:**
  - `ticket-card-tear` `relative mx-5.5 border-t-2 border-dashed border-border`.
  - Lỗ `size-ticket-notch rounded-full bg-background`, tâm đặt đúng trên mép vỏ: `-top-[15px]`, `-left-[36px]` và `-right-[36px]` (22px thụt + 14px nửa lỗ).
  - Lỗ nhô ra 14px, nằm trong gutter 16px, nên không cuộn ngang ở 320px.
- **Vùng QR:** `px-5 pt-5.5 pb-5`, nhãn trên tấm như code.
  - Đã check-in: bọc `QrPlate` trong `relative`. Tem là anh em của tấm (không nằm trong tấm, để không mờ theo): `span aria-hidden` `absolute top-1/2 left-1/2 -translate-1/2 -rotate-8 rounded-full bg-stage px-4.5 py-2.5 text-stamp whitespace-nowrap text-ink-accent`, chữ "Đã check-in".
  - Tấm mang `opacity-18`. Cuống mang `saturate-20`.
- **Tối:**
  - Vỏ `dark:shadow-[0_0_0_1px_var(--border),0_0_0_4px_var(--background)]`: hairline 1px rồi viền tách 3px màu nền trang.
  - Áp cho mọi Vé: ngoài chỗ đè khối đầu thì viền tách trùng màu nền nên không thấy.
- **`checkout-submit-error`:** giữ `div role="alert"`, `<p className="text-label">` và nút. Thêm icon `OctagonAlert` `size-5 shrink-0` `aria-hidden` trước chữ, bo `rounded-lg`, nền `bg-danger-subtle`. Chữ của khối không đổi.
- **Phần đã đạt AC, không đổi:** `qr-plate.tsx`, `countdown-chip.tsx`, cột 480px, `EmptyState` của `order-entry.tsx` và `order-view.tsx`, `StatusBanner` của các trạng thái.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: pass.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh.
- `pnpm test:e2e` -- expected: 0 failed.
- `git diff fd65b404 --stat -- apps/api packages apps/web/lib` -- expected: rỗng.
- `git diff fd65b404 -U0 -- apps/web | grep '^+' | grep -E "className=.*#[0-9A-Fa-f]{3,6}"` -- expected: rỗng.

**Manual checks:**
- Bản build (`next start`) ở 320px, 390px và 1280px, sáng và tối:
  - Checkout có lỗi trường và lỗi gửi;
  - Trang Đơn chờ thanh toán ở 375×667 và khi chờ lâu;
  - Thành công `shown` 2 Vé, `email`, `pending`, đã kết thúc;
  - `/xem-ve` hợp lệ, đã check-in, đã hủy.
