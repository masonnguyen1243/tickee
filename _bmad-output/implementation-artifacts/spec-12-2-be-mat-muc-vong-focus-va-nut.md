---
title: 'Story 12.2: Bề mặt mực, vòng focus và nút'
type: 'feature'
created: '2026-12-16'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: 'f4cf835a3f907cf167b971813929cd02f2c2f0b7'
baseline_tree: '8c8da26d5b3ddaa4c89d3aec7a25585b516a7949' # cây làm việc sau 12.1 (chưa commit); diff riêng 12.2: git diff 8c8da26d
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-12-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-tickee-2026-12-15/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 12.1 đã đổi token sang Mực & Chanh, nhưng còn ba chỗ lệch:
- Trong khối mực, chữ phụ, chữ thương hiệu và vòng focus vẫn lấy màu của nền sáng, tương phản khoảng 2.85:1.
- Vòng focus còn 2px.
- Nút còn hình cũ: bo 16px, chữ 16/700, nhấn bằng `brightness`. Nút chính ở Dashboard và Quản trị vẫn là nút mực. Chưa có `outline` và `lg`.

**Approach:**
- Thêm ba khối biến có phạm vi theo `data-surface` vào `globals.css`, rồi gắn `data-surface="ink"` lên các phần tử nền mực mà AC kê.
- Đổi rule `:focus-visible` sang 3px, cách 3px.
- Restyle `button.tsx` theo DESIGN.md › Components › Nút.
- Đổi `variant` trong JSX theo ánh xạ chốt ngày 15/12.

Story chỉ sửa lớp giao diện.

## Boundaries & Constraints

**Always:**
- Chỉ sửa lớp giao diện `apps/web` (EXPERIENCE › Ràng buộc triển khai): CSS, `className`, `variant`/`size` của `Button`, thuộc tính `data-surface`, comment.
- Giá trị lấy đúng AC 12.2 (`epics.md:3184-3282`) và DESIGN.md.
- `globals.css` có đúng ba khối biến phạm vi (mực, chanh, `scan-stop`). Giá trị tối của `--bar` giữ. JS không đọc `data-surface`.
- API `Button` giữ: variant `primary`, `primary-on-light` (mặc định), `secondary`, `destructive`, `ghost`, `link`; size `default`, `sm`, `icon`; `loading`, `asChild`, `data-slot="button"`. Chỉ thêm variant `outline` và size `lg`.
- Cơ chế `loading` giữ như code:
  - giữ độ rộng nút;
  - có spinner;
  - `aria-busy`;
  - `preventDefault` chặn bấm lặp.
- Khi `prefers-reduced-motion: reduce`, nút không scale và không transition.
- Phần tử sáng nằm trong khối mực (thẻ mini ở hero Landing, thẻ trong `product-demo-frame`) giữ nguyên màu như trước 12.2.
- `className` mới không chứa hex.
- Không commit, không tạo branch, không mở PR (Mason commit cả lượt khi giao diện xong).

**Never:**
- Không sửa logic, hook, state, data fetching, `apps/api`, `packages/contracts`, route, guard, phân quyền.
- Không sửa `lib/organizer/event-members-view.ts`, `lib/checkin/checker-view.ts`, `lib/organizer/nav.ts`, `lib/checkin/scan-view.ts`. Test unit của chúng giữ nguyên.
- Không gắn `data-surface` ở phần tử của story khác:
  - `purchase-bar` (12.4);
  - cuống `ticket-card` (12.5);
  - `landing-cta` (12.7);
  - `toast` (12.3);
  - `dashboard-topbar`, `stat-card-revenue` (story Dashboard);
  - portal Màn quét và `data-theme` của `(checkin)` (12.6).
- Không làm nút `purchase-bar` 52px (12.4).
- Không restyle Landing ngoài phần AC (12.7).
- Không dùng `outline` cho hành động chính.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Focus trên nền sáng | Tab vào nút, ô nhập, link | `outline` 3px solid, offset 3px, màu `#4A6600` (tối `#D2FF3F`) | N/A |
| Focus trong khối mực | Tab vào "Chia sẻ" ở `event-hero`, tab của `bottom-tab-bar` | vòng `#C6F135` ở sáng, `#D2FF3F` ở tối | N/A |
| Nút chanh trên nền thường | Tab vào "Tiếp" ở wizard | vòng của nền (`#4A6600` / `#D2FF3F`), không phải `focus-on-brand` | N/A |
| Bấm chuột | click vào nút | không có vòng focus | N/A |
| Nhấn nút | `:active` | `scale(.98)`; khi reduced motion thì không scale, không transition | N/A |
| Nút đang xử lý | `loading`, bấm lặp | giữ kích thước, có spinner, không gửi lại | `preventDefault` như code |
| Tab bar Dashboard | dưới `md`, Tab tới phần tử sát đáy | phần tử không bị tab bar che (`scroll-padding-bottom` = 64px + safe-area) | N/A |
| Thẻ sáng trong khối mực | Landing hero và `product-demo`, cả sáng lẫn tối | chữ mực trên nền sáng như trước, không bị đảo thành chữ sáng | N/A |

## Quyết định (Mason, 16/12/2026)

1. **`cn()`:** sửa danh sách cỡ chữ của tailwind-merge ở `lib/utils.ts`: thêm đủ token chữ mới của 12.1, bỏ `input` (nay `text-input` là màu viền ô nhập). Thêm ca vào `test/utils.test.ts`. Đóng mục hoãn 12.1 giao cho 12.2.
2. **`event-not-found.tsx`:** nút đổi sang `primary` (chanh), vì trang chỉ render trong Dashboard. Sửa dòng AC 12.2 trong `epics.md` (bỏ `event-not-found.tsx` khỏi danh sách giữ `button-ink`).
3. **E7-6 (`epic-7-retro-e7-6-loi-nho-va-test`):** không làm ở 12.2. Ghi vào note của action item rằng thay đổi thuần giao diện của Epic 12 không tính là "chạm lại".
4. **e2e:**
   - Đổi giá trị mong đợi ở `theme.spec.ts:88-89` (3px), `review-queue.spec.ts:1190-1191` và `checkin-invite.spec.ts:629,639` (`bg-primary`).
   - Thêm test e2e mới cho AC 12.2.

## Quyết định sau review (Mason, 16/12/2026)

5. **Vòng focus bị cắt ở dải tab và menu:** đệm 6px ngay. `TabsList` đổi `h-10 p-1` thành `h-11 p-1.5`, nên tab vẫn cao 32px. `DropdownMenuContent` đổi `p-1` thành `p-1.5`. Nhờ vậy vòng 3px cách 3px hiện đủ trong khung có cuộn. 12.3 dựng lại hai component này thì thay.
6. **Phản hồi khi nhấn lúc giảm chuyển động:** khi `prefers-reduced-motion: reduce`, nút filled (`primary`, `primary-on-light`, `destructive`) sẫm 8% lúc nhấn (`motion-reduce:active:brightness-92`): tức thì, không scale, không transition.
7. **Khoảng chừa đáy của tab bar Dashboard:** `scroll-padding-bottom` = `tab-bar-height` + safe-area + 6px (độ dày cộng độ lệch của vòng focus). Sửa dòng AC 12.2 trong `epics.md` cho khớp.

</frozen-after-approval>

## Code Map

- `apps/web/app/globals.css`:
  - `:focus-visible` ở `:629-633` (2px). Chỗ đặt ba khối `data-surface`: sau khối `[data-theme='dark']`, trước `@theme inline`.
  - `--purchase-bar-clearance` ở `:588-604`: 80 + 20 + safe-area, đã đạt mức sàn. Giữ.
  - Reduced motion ở `:877-885` tắt transition nhưng không tắt `transform`.
  - Biến dùng lại: `--ring`, `--accent`, `--hover`, `--btn-on-light-*`, `--focus-on-ink`, `--focus-on-brand`, `--stage-*`, `--ink-accent`, `--primary-foreground`, `--spacing-control-height{,-sm,-lg}`, `--spacing-icon-button`, `--spacing-tab-bar-height`.
- `apps/web/components/ui/button.tsx`: cva. Base `rounded-md text-button transition-[filter,…]`, `disabled:opacity-45`. Các variant filled dùng `active:brightness-92`. `secondary` có `shadow-card`. `sm` là `h-10 px-3 text-label font-bold`. `loading` và `asChild` giữ nguyên. `buttonVariants` chỉ được `ui/alert-dialog.tsx` dùng.
- `apps/web/lib/utils.ts:5-29`, `apps/web/test/utils.test.ts`: danh sách cỡ chữ của tailwind-merge (Quyết định 1).
- Khối mực:
  - `components/tickee/stage-block.tsx:13`: `{...props}` nằm sau, nên `data-surface` phải đặt sau spread. Người dùng: `event-hero`, `order-payment`, `order-success` (2 chỗ), `(landing)/page.tsx:117,213`, `stat-card`, `ui-kit`.
  - `reassurance-line.tsx:15`.
  - `bottom-tab-bar.tsx:73`, thẻ `nav`. Sheet "Thêm" là portal, nên không bị phạm vi.
  - `ui/tooltip.tsx:35`, `Content`.
  - `(landing)/product-demo.tsx:15-17`, `Frame`.
  - `(landing)/page.tsx:198`, `landing-stat`.
- Thẻ sáng trong khối mực, đang dùng biến bị phạm vi ghi đè:
  - `product-demo.tsx:30-35,58,62`: `FIELD`, `MINI_CARD`, `TierRow`.
  - `page.tsx:53-104`: `HeroVisual`, gồm màn điện thoại và ba thẻ nổi.
- `components/tickee/confirm-dialog.tsx:29,77,103-113`: `confirmVariant: 'destructive' | 'primary-on-light'`, đi thẳng vào `Button`. Chỉ dùng trong `(dashboard)` và `(admin)`.
- Nút Dashboard và Quản trị đổi sang `variant="primary"` (đường dẫn dưới `app/(dashboard)/btc/[orgId]/` và `app/(admin)/admin/`):
  - Không ghi variant (19 chỗ, 18 file): `tai-khoan-nhan-tien/payment-service-block.tsx:97`, `phone-form.tsx:96`; `thanh-vien/credential-result.tsx:78`, `member-account-form.tsx:308`, `member-accounts.tsx:373,423`, `reset-password-dialog.tsx:161`; `su-kien/event-wizard.tsx:268`, `publish-panel.tsx:295`, `purchase-form-editor.tsx:429`, `ticket-type-dialogs.tsx:324`; `su-kien/[eventId]/checker-assign.tsx:185`, `event-payout-account.tsx:187`, `event-settings.tsx:245`, `google-sheets-section.tsx:126`, `member-assign-form.tsx:220`, `member-dialogs.tsx:253`; `admin/dead-letter-jobs.tsx:90`, `suspended-payment-services.tsx:55`.
  - Ghi thẳng `primary-on-light`: `organization-home.tsx:243,253`, `quet-ve/scan-event-picker.tsx:96`, `su-kien/ticket-types-editor.tsx:173`, `purchase-form-editor.tsx:783`, `admin/bao-cao/[eventId]/event-report-detail.tsx:340`.
  - Biểu thức có điều kiện: `link-account-button.tsx:122`, `member-accounts.tsx:472`, `event-tabs.tsx:119`.
  - Hằng cục bộ: `can-xu-ly/review-actions.tsx:236`. `isPrimaryReviewAction` ở `lib` chỉ trả boolean, giữ.
- Nút ngoài Dashboard đổi sang `primary`:
  - `(public)/dang-nhap/login-form.tsx:160`;
  - `quen-mat-khau/reset-form.tsx:180,267`;
  - `dang-ky/register-form.tsx:245`;
  - `dong-y/consent-form.tsx:94`;
  - `nhan-quyen-owner/ownership-transfer-acceptance.tsx:236,262,289`;
  - `(buyer)/e/[slug]/report/report-form.tsx:271`;
  - `(checkin)/events/[eventId]/camera-step.tsx:49,81,128` (có hai nút "Thử lại", đổi cả hai);
  - `components/tickee/manual-lookup.tsx:108`;
  - bốn hộp: `change-password-dialog.tsx:109`, `reauth-dialog.tsx:65`, `event-access-revoked-dialog.tsx:50`, `removed-from-organization-dialog.tsx:40`.
- Nút đổi sang `outline`:
  - `(public)/e/[slug]/event-hero.tsx:100` "Chia sẻ" (đang `primary` sm);
  - `components/tickee/scanner-viewport.tsx:20`, `ManualLookupButton` "Tra tay". Dùng chung ở 4 chỗ, đặt trên nền trang, không nằm trong khung camera mực;
  - `(landing)/page.tsx:138-144` "Xem cách hoạt động": bỏ phần viền và hover tự đặt.
- Giữ `primary-on-light` (`button-ink`): `(buyer)/orders/[code]/order-payment.tsx:61,176`, `order-view.tsx:91,100`, `ui-kit.tsx`.
- Vòng focus tự đặt 2px, ghi đè rule chung: `components/tickee/pagination.tsx:85`, `don-hang/organization-orders.tsx:74` (`outline-none focus-visible:ring-2`), `organization-home.tsx:72` (`focus-visible:outline-2 outline-offset-2`).
- Test:
  - Bị ảnh hưởng: `e2e/theme.spec.ts:88-89`, `e2e/review-queue.spec.ts:1190-1191`, `e2e/checkin-invite.spec.ts:629,639`.
  - Phải xanh mà không sửa: `theme.spec.ts:21-22,42-43` (nút mực ở ui-kit), `theme.spec.ts:214,232` (`.shadow-card` đầu tiên của ui-kit nay là thẻ ở `:179`, cùng giá trị), các assertion `bg-card` (`event-google-sheets.spec.ts:134,262`, `checkin-invite.spec.ts:543`), `bg-destructive`, `components.spec.ts` (loading), `purchase.spec.ts:1515,1810-1846`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/app/globals.css`:
  - thêm ba khối biến phạm vi đúng AC;
  - đổi `:focus-visible` thành 3px / 3px;
  - thêm `@media (width < 48rem) { html:has([data-slot='bottom-tab-bar']) { scroll-padding-bottom: calc(var(--spacing-tab-bar-height) + env(safe-area-inset-bottom)) } }`;
  - giữ `--purchase-bar-clearance`.
- [x] `apps/web/components/ui/button.tsx`: restyle theo Design Notes, thêm `outline` và `lg`, cập nhật comment (coral → chanh).
- [x] `apps/web/lib/utils.ts`, `apps/web/test/utils.test.ts`: đăng ký đủ token chữ mới lấy từ `--text-*` trong `globals.css`, bỏ `input`; thêm ca `cn('text-button-sm', 'text-primary-foreground')` giữ cả hai, và `cn('text-h2', 'text-foreground')` giữ cả hai (Quyết định 1).
- [x] Gắn `data-surface="ink"` ở `stage-block.tsx` (sau spread), `reassurance-line.tsx`, `bottom-tab-bar.tsx`, `ui/tooltip.tsx`, `Frame` trong `product-demo.tsx`, `landing-stat` trong `page.tsx`.
- [x] `product-demo.tsx`, `page.tsx` (HeroVisual): thẻ sáng chuyển sang token không bị phạm vi, cùng giá trị (Design Notes).
- [x] `confirm-dialog.tsx`: ánh xạ `primary-on-light` sang `primary` khi truyền vào `Button`. Kiểu prop và nơi gọi giữ nguyên.
- [x] Đổi `variant` trong JSX cho mọi file ở Code Map (Dashboard, Quản trị, auth, Soát vé, bốn hộp, outline). Chỗ ghi `size={null}` hay `className` riêng (`manual-lookup.tsx:108`) giữ.
- [x] `components/tickee/event-not-found.tsx`: `variant="primary"`. `_bmad-output/planning-artifacts/epics.md`: bỏ nút này khỏi dòng AC giữ `button-ink` (Quyết định 2).
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml`: thêm vào note của `epic-7-retro-e7-6-loi-nho-va-test` rằng 12.2 chạm `event-payout-account.tsx` chỉ để đổi `variant`, nên không tính là "chạm lại" (Quyết định 3).
- [x] `pagination.tsx`, `organization-orders.tsx`, `organization-home.tsx`: bỏ lớp focus tự đặt để rule chung 3px áp dụng. `ui/input.tsx`: sửa comment "2px".
- [x] e2e: đổi ba chỗ như Quyết định 4. Thêm test mới (đặt cạnh test 12.1 trong `theme.spec.ts`, hoặc spec của bề mặt tương ứng):
  - biến phạm vi và vòng focus `#C6F135` trong khối mực;
  - cỡ, bo góc và chữ nút ở ui-kit;
  - nút chính Dashboard màu chanh;
  - `outline` trên hero Trang Sự kiện;
  - `scroll-padding-bottom` của tab bar ở 390px;
  - thẻ sáng Landing giữ chữ mực.

**Acceptance Criteria:**
- Given `grep` trong `app/(dashboard)` và `app/(admin)`, khi story xong, thì không còn `primary-on-light` trong JSX và không `<Button` nào thiếu `variant`, trừ `ConfirmDialog`, vốn tự ánh xạ.
- Given `apps/web/lib` sau story, thì `git diff 8c8da26d -- apps/web/lib` chỉ có `utils.ts`.
- Given nút `default`, `sm`, `lg`, `icon`, thì cao lần lượt 48, 40, 56, 40, bo pill. Chữ `default` là 15/600; `sm` là 14/600 và giữ màu chữ của variant.
- Given `secondary`, thì có viền 1px `--border`, không còn `shadow-card`, hover nền `--hover`. Given `disabled`, thì `opacity` là .4.
- Given `outline` trong khối mực, thì viền 1.5px và chữ `#F3F5EA`. Trên nền sáng, viền và chữ `#111209`.

## Implementation Notes

- **Code (16/12/2026, subagent):** 61 file trong `apps/web` và 3 tài liệu BMad (`epics.md`, `sprint-status.yaml`, `deferred-work.md`). Diff riêng của 12.2: `git diff 8c8da26d`.
- **Lệch nhỏ so với Design Notes:**
  - Thêm `scale` vào danh sách `transition-property`. `scale-[0.98]` của Tailwind 4 dùng thuộc tính CSS `scale`, không phải `transform`, nên thiếu nó thì nhấn không có chuyển động.
  - Thêm mẫu `kit-button-outline-lg` vào `app/(public)/ui-kit/ui-kit.tsx`, ngoài Code Map, làm đích cho test cỡ `lg` và `outline` trên nền sáng.
  - "Xem cách hoạt động" dùng cỡ mặc định (48). Cỡ `lg` chưa gắn vào nút nào ngoài ui-kit; nút Landing đổi cỡ ở 12.7.
- **Danh sách `cn()`:** đủ 30 tên `--text-*` hiện có trong `globals.css`, gồm 27 token thang mới và 3 alias tạm `meta`, `headline`, `amount` sẽ xóa ở 12.14. `text-display-light` là `@utility`, không phải token, nên không có trong danh sách.
- **Chromium (hồ sơ Pixel 5)** tính viền 1.5px thành 1px; WebKit giữ 1.5px. Vì vậy test kiểm lớp `border-[1.5px]` và độ rộng trong khoảng 1–1.5px.
- **Ngoài phạm vi, chưa sửa:** `epics.md` còn nhắc `event-not-found` ở `:296` (UX-DR57), `:3402` (AC 12.3) và `:3564` (AC 12.4). Câu ở 12.4 cho rằng `not-found.tsx` công khai dùng `event-not-found.tsx`, nhưng thực tế không dùng.

- **Quy trình (16/12/2026):** intent_gap Triage #2, #4, #14 (cùng #18, #21) được sửa tại chỗ, không revert code. Mason chọn "Đệm 6px ngay", "Sẫm 8% khi nhấn" và "Cộng thêm 6px" (Quyết định 5–7). `review_loop_iteration` tăng lên 1; ba quyết định làm trong vòng patch cùng #1, #5, #11, #24–#28.
- **Hoãn sau review:** #3 và #16 cho 12.8, #10 cho 12.3 (`deferred-work.md`).

- **Vòng patch (16/12/2026, cùng subagent):**
  - **`button.tsx`:** `sm` viết `h-10`, vì tailwind-merge chỉ gộp được tên spacing dạng số với `h-auto` của `link` (#24). `outline` thêm `hover:text-accent-foreground` (#1). Ba variant filled thêm `motion-reduce:active:brightness-92` (Quyết định 6).
  - **`tabs.tsx`, `dropdown-menu.tsx`:** `TabsList` thành `h-11 p-1.5`, `DropdownMenuContent` thành `p-1.5` (Quyết định 5). Khung `p-1` có cuộn còn lại là `CommandList` (`command.tsx:41`), nhưng mục cmdk không nhận focus thật, nên không đổi.
  - **`globals.css`:** tab bar chừa đáy thêm 6px; `epics.md:3220` sửa theo (Quyết định 7).
  - **`wordmark.tsx`:** chỉ sửa comment (#28).
  - **Test mới:**
    - `theme.spec.ts`: link `sm` cao theo dòng chữ; ba khối biến `brand`, `ink-brand`, `scan-stop` ở sáng và tối; nhấn lúc giảm chuyển động ra `brightness(0.92)`.
    - `dashboard-shell.spec.ts`: 70px, và cả vòng focus nằm trên thanh.
    - `event-members.spec.ts`: vòng ở tab không bị cắt.
    - `organization-orders.spec.ts`: vòng 3px ở ô chọn Sự kiện.
    - `test/button-variants.test.ts`: quét mã nguồn ghim việc đổi `variant` (#25, #26).
- **Test e2e chập chờn có sẵn, lộ ra do 12.2:** `checkin-invite.spec.ts:303` (ios-webkit) hỏng 2/10 khi chạy riêng. Ở 375px, nút "Gán soát vé" nằm trong vùng `scroll-padding` của tab bar, nên click cuộn trang. Trong WebKit headless, popover cũ chưa đóng hẳn khi test bấm Enter trên ô chọn. Thêm một dòng chờ `combobox-content` về 0 trước `checkerPicker(page).focus()` thì qua 20/20 (kiểm trên bản sao tạm, đã xóa). Chưa sửa test có sẵn, chờ Mason quyết vì luật Epic 12 chỉ cho đổi selector hoặc câu chữ.
  - **Quyết định (Mason, 16/12/2026): "Thêm dòng chờ".** Đã thêm `await expect(page.locator('[data-slot="combobox-content"]')).toHaveCount(0);` cùng comment lý do, trước `checkerPicker(page).focus()` (`e2e/checkin-invite.spec.ts:329`). Điều kiện assertion của test không đổi. Chạy lại: test đó 20/20 trên ios-webkit; cả file 78/78 trên hai project.

- **Kiểm sau vòng patch (16/12/2026):**
  - `pnpm typecheck`: 5/5. `pnpm lint:deps`: không vi phạm.
  - Unit test web: 882/882, 66 file.
  - `pnpm test:e2e`, build lại: 1922 passed, 32 skipped, 0 failed (10.6 phút). Lần chạy này `checkin-invite.spec.ts:303` qua.
  - `git diff 8c8da26d -- apps/api packages apps/web/lib`: chỉ có `lib/utils.ts`. Không có mã màu hex mới trong `className`.
  - Kiểm thủ công trên bản build chưa làm. Đang ở `main` nên bước 5 bỏ mục kiểm thủ công.

## Spec Change Log

## Review Triage Log

Review lần 1 (16/12/2026): Blind Hunter (BH), Edge Case Hunter (EC), Verification Gap (VG) trên `git diff 8c8da26d`, không gồm spec.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Hướng |
|---|---|---|---|---|---|
| 1 | BH1 | `outline` hover trên khối chanh: chữ `on-brand` trên `--accent` không phạm vi (tối ~1.4:1) | low | `button.tsx:43` thiếu `hover:text-accent-foreground`; khối chanh không đặt `--accent`. Chưa nơi nào đặt `outline` trên chanh, nhưng sửa chỉ là thêm một lớp | patch |
| 2 | BH2 | `scroll-padding-bottom` của tab bar không tính vòng focus 6px | medium | Vòng 3px cách 3px tràn 6px dưới phần tử; giá trị theo AC nên 6px vòng nằm dưới `z-40` | intent_gap → Quyết định 7 |
| 3 | BH3 | Header dính (`dashboard-header-bar`, header Landing) không có `scroll-padding-top` | medium | Có từ trước 12.2; AC 12.2 chỉ xét thanh đáy | defer (12.8) |
| 4 | BH4 | Máy cảm ứng bật giảm chuyển động: nhấn nút không còn phản hồi | low | `hover:` bọc `@media (hover: hover)`, scale là `motion-safe:`; code cũ có `active:brightness-92` | intent_gap → Quyết định 6 |
| 5 | BH5 | Khối `brand`, `ink-brand` tối, `scan-stop` không có test | low | Chỉ khối mực được `varAt` kiểm; khối `ink-brand` tối dựa vào độ ưu tiên selector | patch |
| 6 | BH6 | Màu `link`/`ghost` trong khối mực chưa kiểm; ui-kit chưa có mọi kiểu nút trên mực | low | Biến khối đã kiểm; trưng mọi kiểu nút theo bề mặt là UX-DR117 của 12.15; sửa là thêm mẫu và test | reject |
| 7 | BH7 | `orders-toolbar.tsx:205,234` còn lớp bù `border border-border shadow-none` cho `secondary` | low | Lặp với viền mới, `shadow-none` không còn tác dụng; hiển thị không đổi. Thanh Đơn restyle ở 12.10 | reject |
| 8 | BH8 | Thẻ nổi hero vẽ hai hairline; `shadow-[…chart-grid]` lặp 5 lần | false | Trước 12.2 cũng là `shadow-card` cùng `ring-1`: lớp chồng như cũ, giá trị không đổi. Lặp là phong cách, không hại cụ thể | reject |
| 9 | BH9 | Kiểu `confirmVariant` ghi `primary-on-light` nhưng vẽ `primary` | low | `ConfirmDialog` chỉ dùng trong Dashboard và Quản trị; sửa union là thêm API, comment đã ghi ánh xạ | reject |
| 10 | BH10 | `epics.md:296,3402,3564` còn coi `event-not-found` là `button-ink`; `:3564` sai về `not-found.tsx` | medium | Đã xem ba dòng; thuộc AC 12.3, 12.4 và UX-DR57 | defer (12.3) |
| 11 | BH11 | Dòng "Đã xử lý" mới ở `deferred-work.md:1903` lùi vào trong mục | low | Mọi dòng "Đã xử lý" khác là mục cấp đầu `- ` (`:4`, `:8`, `:12`) | patch |
| 12 | BH12 | `focusByKeyboard` lặp ở 3 spec; `landing.spec` viết lại `paintedShadows` | low | Không hại hành vi; gom vào `fixtures.ts` là refactor file dùng chung | reject |
| 13 | BH13 | sprint-status `in-progress` trong khi spec `in-review` | false | Bước 5 đồng bộ sprint-status khi trình kết quả | reject |
| 14 | EC1 | Vòng focus bị cắt còn ~1px ở `TabsList` (`p-1`, `overflow-x-auto`) và `DropdownMenuContent` (`p-1`, `overflow-y-auto`) | medium | Vòng cần 6px, khung đệm 4px; vòng 2px cũ vừa khít | intent_gap → Quyết định 5 |
| 15 | EC2 | `link` + `sm` cao 40px | medium | Trùng #24 | patch (#24) |
| 16 | EC3 | `dashboard-sidebar` nền mực không có `data-surface`: vòng ô-liu 2.86:1 | medium | Có từ trước (màu vòng trên sidebar như cũ). 12.8 đổi sidebar sang `surface` | defer (12.8) |
| 17 | EC4 | `outline` hover trên chanh | low | Trùng #1 | patch (#1) |
| 18 | EC5 | Tab bar không chừa vòng 6px | medium | Trùng #2 | intent_gap → Quyết định 7 |
| 19 | EC6 | Header dính che phần tử khi Shift+Tab | medium | Trùng #3 | defer (12.8) |
| 20 | EC7 | `cn('text-display-light','text-primary')` mất `text-display-light` | low | Không file `.tsx` nào dùng `text-display-light`; sửa cần nhóm class riêng | reject |
| 21 | EC8 | Bỏ `active:brightness`: không phản hồi nhấn khi giảm chuyển động | low | Trùng #4 | intent_gap → Quyết định 6 |
| 22 | EC9 | Chromium ra viền `outline` 1px thay 1.5px | false | Code khai 1.5px đúng AC; Chromium ở DPR 1 làm tròn độ rộng viền xuống pixel thiết bị, máy DPR ≥ 2 vẽ 1.5px. Test đã ghi lý do | reject |
| 23 | VG1 | `link`/`sm` mất chiều cao tự động, không test nào đo | medium | Chạy `cn` thật ra `h-control-height-sm … h-auto`: tailwind-merge không biết tên spacing tùy biến; `.h-control-height-sm` đứng sau `.h-auto` trong CSS build. `h-10` cũ được gộp | patch (#24) |
| 24 | VG-khác | Link `sm` 40px (gộp #15, #23) | medium | Nhóm chung: cỡ `sm` dùng `h-10` (cùng 40px, tailwind-merge gộp được) và thêm assertion link `sm` cao theo dòng chữ, `px` 0 | patch |
| 25 | VG2 | Đổi `primary` ở Dashboard/Quản trị chỉ được ghim ở 4 trên ~30 chỗ | medium | Chưa test nào giữ điều kiện "không `primary-on-light`, không `Button` thiếu `variant`" | patch |
| 26 | VG3 | Đổi `primary`/`outline` ở auth, Soát vé, bốn hộp, "Tra tay" không có assertion | medium | Spec login, checkin, change-password không có assertion lớp hay màu | patch (gộp #25) |
| 27 | VG4 | Bỏ vòng 2px tự đặt ở select và lối tắt ảnh bìa chưa kiểm | low | `pagination-size` không có trong spec nào; `organization-orders.spec` chỉ kiểm chức năng | patch |
| 28 | VG-khác | Comment `wordmark.tsx:26` nói `cn` không biết `text-wordmark` | low | 12.2 đã đăng ký `wordmark` | patch |

## Design Notes

**Cấu trúc nút (cva):**
- **Base:**
  - `rounded-full text-button`;
  - `transition-[background-color,border-color,color,filter,opacity,transform] duration-150 ease-out`;
  - `motion-safe:active:scale-[0.98]`, vì rule reduced-motion toàn cục không tắt `transform`;
  - `disabled:pointer-events-none disabled:opacity-40`;
  - phần `[&_svg]` giữ.
- **Variant filled** (`primary`, `primary-on-light`, `destructive`): giữ màu nền và chữ, bỏ `active:brightness-*`, thêm `hover:brightness-92` (sẫm khoảng 8%, `[ASSUMPTION]` của AC). Filter đổi theo theme mà không cần thêm token.
- **`secondary`:** `border border-border bg-card text-card-foreground hover:bg-hover`.
- **`ghost`:** giữ nguyên. Nó đã đi qua `--accent`, nên trong khối mực tự thành `ink-border`.
- **`outline`:** `border-[1.5px] border-foreground text-foreground hover:bg-accent`.
- **`link`:** `text-brand-text text-label underline underline-offset-3`. Gạch dưới luôn hiện, theo mock (`.tlink`, `.link`: 14/20/600, lệch 3px). Compound `h-auto px-0` giữ.
- **Size:** `default` `h-control-height px-6`; `sm` `h-control-height-sm px-4 text-button-sm`; `lg` `h-control-height-lg px-7.5`; `icon` `size-icon-button`.

**Thẻ sáng trong khối mực:** khối mực ghi đè `--foreground`, `--muted-foreground` và `--border`. Không được thêm khối "reset" thứ tư, vì AC đòi đúng ba khối. Nên các thẻ sáng đổi sang token không bị phạm vi, cùng giá trị ở cả hai chế độ:
- `text-foreground` → `text-card-foreground`;
- `text-muted-foreground` → `text-neutral-text`;
- hairline `border-border` / `shadow-card` → `--chart-grid`, viết `border-chart-grid` / `shadow-[0_0_0_1px_var(--chart-grid)]`, kèm comment.

Landing restyle tiếp ở 12.7.

**`confirm-dialog.tsx`:** `variant={confirmVariant === 'primary-on-light' ? 'primary' : confirmVariant}`, kèm comment dẫn AC. Nơi gọi và `lib` giữ nguyên.

## Verification

**Commands:**
- `pnpm typecheck` -- expected: pass.
- `pnpm lint:deps` -- expected: không vi phạm.
- `pnpm --filter @tickee/web test` -- expected: toàn bộ xanh, gồm ca mới của `utils.test.ts`.
- `pnpm test:e2e` -- expected: 0 failed.
- `git diff 8c8da26d --stat -- apps/api packages apps/web/lib` -- expected: chỉ `apps/web/lib/utils.ts`.
- `git diff 8c8da26d -U0 -- apps/web | grep '^+' | grep -E "className=.*#[0-9A-Fa-f]{3,6}"` -- expected: rỗng.

**Manual checks:**
- Trên bản build (`next start`) ở 390px và 1280px, sáng và tối, Tab qua:
  - Trang Sự kiện: "Chia sẻ" trên hero;
  - Dashboard: wizard và tab bar dưới `md`;
  - Landing.

  Vòng focus phải đúng màu, không bị che; thẻ sáng ở Landing đọc rõ.
