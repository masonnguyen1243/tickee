---
title: Tickee
status: final
created: 2026-12-15
updated: 2026-12-26
sources:
  - ../../prds/prd-tickee-2026-10-27/prd.md
  - ../ux-tickee-2026-10-27/EXPERIENCE.md   # IA, luồng, hành vi: kế thừa (bộ cũ, final 14/12/2026), trừ phần gỡ 01/12 mà file này thay
  - ../../architecture/architecture-tickee-2026-10-28/ARCHITECTURE-SPINE.md
  - ../../../implementation-artifacts/spec-mua-ve-khong-dang-nhap-dashboard-btc-bo-closed-beta-2fa.md   # hành vi 01/12/2026 (PR #132; phân trang và bộ lọc Đơn: PR #133), đồng bộ vào file này 15/12
  - ../../../implementation-artifacts/spec-master-merchant-bank-link.md   # Tài khoản nhận tiền qua Bank Link (PR #134, 04/12/2026), đồng bộ vào file này 15/12
  - DESIGN.md                            # spine hình ảnh "Mực & Chanh", cặp của file này
  - mockups/direction-ink.html          # hướng đã chọn; mock 1, 2a–2c, 3a–3c, 4a–4c: tham chiếu phong cách (3a–3c và CTA Closed Beta của mock 1 chỉ tham chiếu hình)
  - mockups/key-checkout.html           # key screen: Checkout C1–C3, Trang Đơn chờ thanh toán P1
  - mockups/key-order-success.html      # key screen: Trang Đơn Thành công shown / email / pending
  - mockups/key-checkin.html            # key screen: Màn quét, OK / ALREADY / INVALID / RECENT, Tra tay
  - mockups/key-btc-overview.html       # key screen: Tổng quan BTC 7 / 30 / 90 ngày
  - mockups/key-btc-orders.html         # key screen: Đơn hàng BTC (lọc, phân trang, focus, mobile, rỗng, tối)
  - mockups/key-event-wizard.html       # key screen: Wizard tạo Sự kiện (Thông tin lỗi, Hạng vé, Form mua, mobile, stepper tối)
  - mockups/key-admin.html              # key screen: Quản trị Tingee (Báo cáo, Hủy Sự kiện 7.5, Khóa, chi tiết, rỗng, tối)
  - .working/reference-weeztix.md
name: Tickee
---

# Tickee — Experience Spine

Spine hành vi cho lượt **làm mới giao diện "Mực & Chanh"**. Lượt này chỉ thay phần nhìn: IA, luồng và hành vi giữ như [EXPERIENCE.md của bộ cũ](../ux-tickee-2026-10-27/EXPERIENCE.md), từ đây gọi là **EXP-cũ**, cộng các thay đổi đã chạy trong code từ 01/12/2026 (§ Ràng buộc kế thừa). File này = kế thừa EXP-cũ + hành vi 01/12 + delta giao diện. *(26/12/2026: đồng bộ theo PRD cùng ngày; những gì PRD đã chốt mà code chưa có gom ở [§ Hành vi đích theo PRD 26/12/2026](#hành-vi-đích-theo-prd-26122026).)* "Kế thừa" nghĩa là quy tắc của EXP-cũ áp dụng nguyên văn; ở đây chỉ ghi phần đổi hoặc phần bị giao diện mới chạm tới. Chỗ EXP-cũ còn tả hành vi đã gỡ ngày 01/12/2026 (đăng nhập Người mua, Vé của tôi, Chi tiết Vé, chia sẻ Vé, Closed Beta, 2FA, trang Token) thì **file này thay thế**; không dựng theo EXP-cũ.

- Hình ảnh và token: [DESIGN.md](DESIGN.md), dẫn token bằng ngoặc nhọn, ví dụ `{colors.brand}`.
- Mock màn chính (Finalize 15/12, vẽ đúng chuỗi, trường và cấu trúc của code): [key-checkout.html](mockups/key-checkout.html), [key-order-success.html](mockups/key-order-success.html), [key-checkin.html](mockups/key-checkin.html), [key-btc-overview.html](mockups/key-btc-overview.html), [key-btc-orders.html](mockups/key-btc-orders.html), [key-event-wizard.html](mockups/key-event-wizard.html), [key-admin.html](mockups/key-admin.html). Khung của từng mock ghi ở bảng IA và tại từng mục; chỗ lệch spine ở § Open items › Xung đột mock.
- Mock hướng: [direction-ink.html](mockups/direction-ink.html), gồm mock 1 (Landing), 2a–2c (Trang Sự kiện), 3a–3c (Vé), 4a–4c (Dashboard Sự kiện): **chỉ tham chiếu phong cách**. Chưa nâng lên `mockups/`.
  - **Chỉ tham chiếu hình**: mock 3a–3c vẽ trong khung "Vé của tôi", màn đã gỡ 01/12; chỉ lấy hình `ticket-card`, `qr-plate`, `ticket-stamp`. CTA "Đăng ký Closed Beta" của mock 1 chỉ lấy kiểu nút; chữ thật theo code ở § Voice and Tone.
- **Spine thắng khi mâu thuẫn với mọi mock.** Giữa spine và code: code thắng về câu chữ, cấu trúc, dữ liệu, route và điều hướng (không thêm sidebar, mục điều hướng, trường, fetch hay logic); spine thắng về restyle (màu, kiểu chữ, bo góc, viền, cỡ, biến thể nút, khoảng cách).
- **Người dùng chốt 15/12/2026**, ngoài § Ràng buộc triển khai: nút chính chanh ở Dashboard BTC và Quản trị Tingee (§ `button-primary`); Thành công `shown` giữ khối mực đầu màn của code, vé đầu đè lên khối (§ `ink-block`); bỏ breadcrumb topbar (§ `dashboard-topbar`).

## Foundation

Kế thừa [EXP-cũ › Foundation](../ux-tickee-2026-10-27/EXPERIENCE.md#foundation).

- **Đa bề mặt, một codebase web** (`apps/web`: Next.js, shadcn/ui, Tailwind 4, lucide, sonner). Không app native, không check-in offline. Người mua và Soát vé mobile-first trên trình duyệt điện thoại; Dashboard BTC responsive (điện thoại tại sự kiện và laptop); Landing BTC là trang marketing hướng tới BTC; Quản trị Tingee nội bộ, desktop.
- **UI system**: shadcn/ui giữ nguyên API và hành vi Radix, chỉ restyle. DESIGN.md "Mực & Chanh" thay hoàn toàn bộ "Rạp tối" về hình ảnh; EXP-cũ vẫn là nguồn hành vi.
- **Cường độ theo bề mặt** (DESIGN › Brand & Style): Người mua và Landing *rực*; Dashboard BTC và Quản trị Tingee *tiết chế*; Soát vé *đọc từ xa*, luôn nền mực. Đây là quyết định hình ảnh, không đổi hành vi.
- **Chế độ màu**: hành vi kế thừa (mặc định theo hệ thống; nút ở header đổi Sáng ↔ Tối, khách cũng thấy (từ 29/12/2026 luồng mua vé không có header nên không có nút này: theo hệ thống hoặc lựa chọn đã lưu); lưu trên trình duyệt; các tab trình duyệt khác đổi theo; không JS thì luôn sáng, ẩn nút). Delta duy nhất: **Màn quét luôn nền mực**, không theo theme. Sáng là chế độ chính.
- **Ngôn ngữ**: chỉ tiếng Việt; "300.000đ"; ngày giờ từ helper của `@tickee/contracts`, không đổi định dạng.
- **Mức độ**: Consumer, WCAG 2.2 AA. Hai rủi ro UX ưu tiên giữ nguyên: Minh bỏ ngang khi thanh toán (Flow 1), Lan quét chậm ở cổng (Flow 3).

## Ràng buộc triển khai

> **Người dùng chốt (15/12/2026).** Chỉ sửa **lớp giao diện trong `apps/web`**: token CSS, font, style component shadcn, bố cục JSX và `className`, component thuần hiển thị, màu logo.
>
> **Cấm đụng**: logic nghiệp vụ; hook, state, data fetching; API `apps/api`; `packages/contracts`; database; route; luồng thanh toán Tingee; phân quyền; hành vi đã chốt.
>
> Test e2e chỉ được sửa selector hoặc câu chữ cho khớp giao diện, **không đổi điều kiện kiểm**.

**Định nghĩa** (15/12/2026, sau review; DESIGN › Brand & Style chỉ tóm tắt và link về đây):

- **Route** = URL và đường dẫn, redirect, guard, middleware, cấu trúc thư mục route: giữ nguyên. Sửa JSX hay `className`, thêm thuộc tính hiển thị (`data-theme`, `data-surface`) trong `layout.tsx`/`page.tsx` (ví dụ layout `(checkin)`) là lớp giao diện, được phép.
- **Được sửa**: JSX và `className` trong `app/**` và `components/**`, kể cả đổi `variant` của `Button` (ánh xạ ở § Component Patterns › `button-primary`); `globals.css`; `app/icon.svg`; giá trị `THEME_CONFIG`.
- **Tệp trong `lib/`**: chỉ sửa hằng số thuần hiển thị (class hay màu chỉ dùng cho CSS) và **không đổi hành vi xuất ra**: giá trị trả về, kiểu, tone, chuỗi, thời gian. Hằng số mà một hàm trả về (ví dụ `FALLBACK_PRIMARY_COLOR` của `readPrimaryColor()`, N13) thì không sửa: đổi nó là đổi giá trị trả về. `lib/checkin/scan-view.ts` (`ScanTone`) và `lib/organizer/nav.ts` (`NAV_SECTIONS`) không sửa.
- **Unit test**: không sửa, trừ snapshot thuần hoặc assertion chỉ về `className`. Như e2e, không đổi điều kiện kiểm hành vi.
- **Chuyển động đang có trong code là hành vi** (marquee và hiện dần khi cuộn của Landing, `product-demo` tự chuyển tab, `ticket-rise`, rung): giữ, trừ khi một mục của spine ghi rõ khác **sau khi người dùng quyết**. Chuyển động mới chỉ được thêm làm phản hồi trạng thái (hover, nhấn, mở `sheet`, `toast`).
- **Không dựng** phần tử của mock cần lối vào điều hướng, fetch hay trường dữ liệu mới: "Quét vé" ở sidebar (Q2), số dư Token ở topbar (Q3), tag loại Sự kiện trên hero (Q4), nút Chia sẻ ở `site-header` (N6). DESIGN không còn tả bốn phần tử này.

Hệ quả cho builder:

1. **Giữ mọi móc kiểm**: `data-slot`, thuộc tính `data-*` mang trạng thái (`data-tickets`, `data-celebrate`, `data-tone`, `data-link`, `data-direction`…), role, `aria-*`, tên truy cập. Đổi cấu trúc DOM thì móc đi theo phần tử mang nghĩa đó.
2. **Câu chữ giữ như code**, trừ khi spine ghi đổi. Câu trong mock chỉ là minh họa.
3. **Trạng thái hình ảnh chỉ suy từ dữ liệu đã có.** Cần dữ liệu chưa có thì bỏ phần đó và ghi vào Open items; không thêm fetch, không thêm trường.
4. **Không thêm, bớt hay dời lối vào điều hướng.** `NAV_SECTIONS` giữ nguyên.
5. **Tên file giữ nguyên**; biến CSS đổi giá trị theo DESIGN › Colors. Ví dụ ở § Component Patterns › Đổi tên.
6. Giao diện mới *có vẻ* đòi đổi hành vi thì **không đổi**, ghi câu hỏi vào Open items.
7. **Review 15/12** ([validation-report.md](validation-report.md)): đã sửa 1 critical và 8 high. Còn 31 medium và 32 low, chưa phải điều kiện chặn: xem mục Medium và Low của báo cáo. Story nào đụng bề mặt có finding thì đọc finding đó trước khi dựng.
8. **Chỗ code phải restyle để khớp spine** (mock 15/12 đã vẽ theo spine):
   - Quản trị `TabsList` dạng pill → gạch chân;
   - `empty-state` icon trơn → ô sunken 84px;
   - chip và nút trang `gap-1` → 8px;
   - dòng loại Cần xử lý muted → warning;
   - vòng bước hiện tại `bg-btn-on-light` → lớp riêng (tối chanh).

## Ràng buộc kế thừa

Ghi chú cập nhật ở đầu EXP-cũ vẫn hiệu lực. Lượt này **không giải quyết** chúng, trừ phần 01/12 và phần Tài khoản nhận tiền 04/12 đã đồng bộ dưới đây.

- **Thanh toán qua Tingee Payment Gateway (09/11/2026, AD-6)**: redirect toàn trang rồi quay về Trang Đơn. **Tickee không bao giờ hiện QR thanh toán**; không QR tĩnh, không Deep Link, không nút "Tôi đã chuyển khoản". QR duy nhất trên Tickee là Mã QR vé.
- **Tài khoản Thành viên (09/12/2026)**: do Owner tạo (`tiền-tố.tên`); bỏ lời mời email, link soát vé chung, "Rời Sự kiện"; đăng nhập bằng mật khẩu, **không Google**, không OTP email để đăng nhập, không 2FA (PR #134). Tạo tài khoản, đặt lại mật khẩu, mở khóa, gán và sửa quyền: không hỏi mật khẩu Owner (11/12).
- **01/12 và 04/12/2026: đã đồng bộ vào file này (15/12/2026).** EXP-cũ để phần 01/12 "cho một lượt riêng"; lượt đó là file này. [Spec 01/12](../../../implementation-artifacts/spec-mua-ve-khong-dang-nhap-dashboard-btc-bo-closed-beta-2fa.md) (PR #132, #133): Người mua không đăng nhập, Mã QR vé chỉ hiện một lần, gỡ Vé của tôi, chia sẻ Vé, Closed Beta, 2FA và trang Token (API Token và banner Token còn trong code tới khi dọn; đích là không còn gì về Token với BTC, § Hành vi đích), thêm Tổng quan và Đơn hàng cấp BTC. [Spec Master Merchant + Bank Link](../../../implementation-artifacts/spec-master-merchant-bank-link.md) (PR #134): Tickee là Master Merchant, mỗi BTC là một merchant con mở từ số điện thoại lúc đăng ký; Owner liên kết ngân hàng trong cửa sổ liên kết ngân hàng, mở từ trang Tài khoản nhận tiền; một URL IPN chung do Tickee cấu hình. Chỗ EXP-cũ còn tả mô hình key riêng (Flow 2 bước 2, các hàng Tài khoản nhận tiền của State Patterns) là lỗi thời. Hành vi đang chạy nằm ở các mục dưới.
- **26/12/2026 (PRD)**: Closed Beta bỏ hẳn, không còn giai đoạn này; Tickee chịu phí Token, BTC không thấy số dư, ngưỡng hay nút mua Token (FR-34); báo cáo Sự kiện không cần đăng nhập (FR-35); Quản trị Tingee đăng nhập bằng mật khẩu và chỉ từ dải IP cho phép, không SSO, không 2FA (FR-4). Ảnh Story và dòng giới thiệu Tickee ở trang mua Vé, email Vé bỏ hẳn (FR-25, FR-36).
- **14/12/2026**: Cài đặt BTC ẩn khỏi điều hướng (route còn); lưới thẻ Sự kiện chia nhóm; `revenue-chart` chọn ngày theo vị trí ngang con trỏ, tooltip đi theo; landing theo Weeztix.

## Hành vi đích theo PRD 26/12/2026

PRD đã chốt, code **chưa có**. Lượt "Mực & Chanh" chỉ sửa lớp giao diện nên không dựng các mục này; mỗi mục làm ở việc ghi trong cột cuối. Từ lúc việc đó xong, hàng dưới đây thắng mọi chỗ "giữ như code" nói về cùng trạng thái. Câu chữ là đề xuất `[ASSUMPTION]`, chốt khi làm.

| Hành vi | Bề mặt | Cách thể hiện | Làm ở |
|---|---|---|---|
| Tạm ngừng bán cấp nền tảng (FR-15) | Dashboard BTC, mọi trang của Owner | `status-banner` danger, không đóng được, **không nút**: "Thanh toán đang gián đoạn. Vé có phí tạm ngừng bán; Tickee đang xử lý." Không nhắc Token. | Kế hoạch Master Merchant đợt 2, Task 7 |
| Tạm ngừng bán cấp BTC (FR-15) | Dashboard BTC; khối "Dịch vụ thanh toán" ở Tài khoản nhận tiền | `status-banner` danger: "Dịch vụ thanh toán của BTC đang bị tạm ngừng. Liên hệ Tickee để được hỗ trợ." Hành động "Xem chi tiết" → Tài khoản nhận tiền; ở khối đó có "Kiểm tra lại". | Task 7 |
| Tạm ngừng bán cấp tài khoản (FR-15) | Dashboard BTC; dòng tài khoản ở Tài khoản nhận tiền | `status-banner` danger: "Một tài khoản nhận tiền không nhận được tiền. Sự kiện dùng tài khoản đó tạm ngừng bán Vé có phí." Hành động "Xem tài khoản". Trên dòng tài khoản: `status-badge` danger "Không nhận được tiền" + "Kiểm tra lại" (`button-secondary` sm). Đổi tài khoản cho Sự kiện thì Sự kiện bán lại ngay. | Task 7 |
| Ba cấp trên, người không phải Owner | Dashboard, Sự kiện được giao | Không thấy banner nào của ba cấp (FR-4: cảnh báo cấp BTC chỉ Owner; code còn hiện cho Thành viên có quyền dashboard). Sự kiện có phí bị ảnh hưởng có nhãn "Tạm ngừng bán" kèm một câu nguyên nhân; chỉ nhắc nhờ BTC khi BTC làm được gì (cấp BTC, cấp tài khoản). | Task 7 |
| Ba cấp trên, Người mua | Trang Sự kiện, Checkout, Trang Đơn | Không phân biệt cấp: "Tạm ngừng bán" như hiện tại. Sự kiện dùng tài khoản khác vẫn bán bình thường. | Task 7 |
| Bỏ trạng thái của mô hình key riêng | Banner, khối "Dịch vụ thanh toán" | Gỡ các câu về key Tingee, quyền Cổng thanh toán, "Mua thêm Token", "Token dưới ngưỡng". | Task 7, 9, 10 |
| Báo cáo Sự kiện không cần đăng nhập (FR-35) | Báo cáo Sự kiện | Mở thẳng form chọn lý do và mô tả ngắn, không chuyển sang đăng nhập. Gửi quá nhiều: lỗi tại chỗ "Bạn đã gửi nhiều báo cáo. Thử lại sau.", giữ nội dung đã nhập. Trạng thái khác kế thừa EXP-cũ. | E7-3 |
| Mở lại cấp nền tảng (FR-15) | `/admin` › Tạm ngừng bán | Một dòng "Toàn nền tảng" đứng đầu danh sách, có nguyên nhân (hết Token, key Master bị từ chối, cổng thanh toán) và lúc bắt đầu, "Mở lại" qua `ConfirmDialog`: "Chưa xử lý xong với Tingee thì lần tạo link kế tiếp sẽ tạm ngừng lại." | Task 7 |
| Xóa dữ liệu, rút đồng ý (FR-38) | `/dong-y`, `/chinh-sach-du-lieu`, chân email Vé | Ghi rõ kênh nhận yêu cầu, không hứa tự làm được. Trang chính sách nêu đúng dữ liệu đang thu (họ tên, SĐT, email, giới tính, tuổi, câu trả lời form), không nói Người mua dùng email để đăng nhập. Chân email Vé chỉ là chữ, không link nào, kể cả `mailto:` (FR-23). Quản trị Tingee xử lý bằng lệnh nội bộ, không có màn trong `/admin` *(26/12/2026)*. | Story 7.6 |
| Xác nhận Merchant con trùng số điện thoại (FR-4, FR-5) | `/admin` | Danh sách BTC chờ xác nhận: tên, số điện thoại, chờ từ lúc nào; "Xác nhận" qua `ConfirmDialog` `[ASSUMPTION: cách thể hiện, chưa có mock]`. API đã có, chưa có màn; màn của Owner đã nói "chờ Tickee xác nhận". | Chưa có story |
| Thiếu hoặc sai mã truy cập (FR-3) | Trang Đơn | Cùng một `empty-state` "Không tìm thấy Đơn này."; không nhắc email xác nhận, không cho biết Đơn có tồn tại hay không. | Chưa có story (N11) |
| Email "BTC đã hủy Đơn" mở được Trang Đơn (FR-3) | Email | Link kèm mã truy cập của Đơn. | Chưa có story (N11) |
| Bản xem trước Form mua đủ năm trường (FR-9) | Wizard tạo Sự kiện, bước Form mua | Họ tên, SĐT, Email, Giới tính, Tuổi, đều bắt buộc. | Đã làm 29/12/2026 (N14) |
| Chuyển quyền Owner (FR-2, FR-38) | `/btc/{orgId}/cai-dat` | Hiện lại giao diện đang ẩn từ 14/12/2026; cần trước khi Owner yêu cầu xóa dữ liệu. | Trước hoặc cùng Story 7.6 |

## Information Architecture

Kế thừa [EXP-cũ › Information Architecture](../ux-tickee-2026-10-27/EXPERIENCE.md#information-architecture) cho BTC, Soát vé, Quản trị Tingee: cột quyền "Ai thấy" (FR-4), trang đích của Tài khoản Thành viên, BTC switcher, "Cần xử lý" hai cấp, mục thiếu quyền bị ẩn. Phần Người mua của EXP-cũ (§ Công khai, § Người mua đã đăng nhập) được thay bằng bảng dưới. Lượt này không thêm, bớt hay dời bề mặt nào so với code.

**Kiểm kê bề mặt** (đường dẫn theo `apps/web/app`; Mock = file `key-*` màn chính, hoặc mục trong [direction-ink.html](mockups/direction-ink.html); "tham chiếu" = chỉ lấy hình, khung màn của mock không dựng):

| Bề mặt | Đường dẫn | Đối tượng | Cường độ | Component DESIGN chính | Mock |
|---|---|---|---|---|---|
| Landing BTC | `/` | BTC tiềm năng | Rực | `landing-header`, `landing-hero`, `landing-stat`, `landing-cta` (`event-card` ví dụ: code không có, không dựng) | 1 |
| Trang Sự kiện | `/e/{slug}` | Người mua | Rực | `event-hero`, `duotone-image`, `ticket-tier-row`, `ticket-tier-row-unavailable`, `quantity-stepper`, `purchase-bar` | 2a–2c |
| Không tìm thấy Sự kiện | `/e/{slug}` sai hoặc Nháp | Người mua | Rực | `empty-state` | chưa có mock |
| Báo cáo Sự kiện | `/e/{slug}/report` | Bất kỳ ai có link, không đăng nhập (FR-35); code còn đòi đăng nhập (§ Hành vi đích) | Rực | `input`, `button-primary` | chưa có mock |
| Checkout | `/e/{slug}/checkout` | Người mua, không đăng nhập | Rực | `checkout-summary`, `input`, `status-banner`, `button-secondary`, `purchase-bar` | [key-checkout](mockups/key-checkout.html) C1–C3 |
| Trang Đơn · Không có mã truy cập, Không tìm thấy | `/orders/{code}` thiếu `?k=` mà máy chưa nhớ mã truy cập; mã truy cập sai | Người mua | Rực | `empty-state` | chưa có mock |
| Trang Đơn · Chờ thanh toán | `/orders/{code}?k=…` | Người mua | Rực | `payment-summary`, `countdown-chip`, `recipient-trust-block`, `reassurance-line`, `button-ink` | [key-checkout](mockups/key-checkout.html) P1 |
| Trang thanh toán Tingee | ngoài Tickee | Người mua | không restyle | — | — |
| Trang Đơn · Thành công `shown` (Mã QR vé một lần) | `/orders/{code}?k=…` | Người mua | Rực | `order-success-head`, `ticket-card`, `qr-plate` | [key-order-success](mockups/key-order-success.html) 1, 4; 3a, 3b (tham chiếu) |
| Trang Đơn · Thành công `email`, `pending` | `/orders/{code}?k=…` | Người mua | Rực | `order-success-head`, `status-banner` | [key-order-success](mockups/key-order-success.html) 2, 3 |
| Trang Đơn · Hết hạn, Đang kiểm tra, Đã hủy, Đã kết thúc | `/orders/{code}?k=…` | Người mua | Rực | `ink-block` (Đã kết thúc: `order-success-head`), `status-banner` | chưa có mock |
| Vé qua link cũ (chỉ link cũ) | `/xem-ve#…` | Người có link trong email Vé gửi trước 01/12 | Rực | `ticket-card`, `qr-plate`, `ticket-stamp` | 3c (tham chiếu) |
| Đăng nhập, Quên mật khẩu, Đăng ký, Đồng ý dữ liệu, Chính sách dữ liệu, Nhận quyền Owner | `/dang-nhap`, `/quen-mat-khau`, `/dang-ky`, `/dong-y`, `/chinh-sach-du-lieu`, `/nhan-quyen-owner` | Owner, Tài khoản Thành viên, BTC mới (Người mua không đăng nhập) | Tiết chế | `site-header`, `input`, `otp-input`, `button-primary` | chưa có mock |
| Trang đích dashboard | `/btc` | Owner, Tài khoản Thành viên | Tiết chế | `event-card`, `empty-state` | chưa có mock |
| Tổng quan BTC | `/btc/{orgId}/tong-quan` | Owner | Tiết chế | `dashboard-topbar`, `dashboard-sidebar`, `bottom-tab-bar`, `segmented-control`, `stat-card-revenue`, `stat-card`, `progress-bar`, `revenue-chart`, `status-badge`, `empty-state` | [key-btc-overview](mockups/key-btc-overview.html) 1–4; 4a, 4c (tham chiếu phong cách) |
| Sự kiện (lưới thẻ), trang đích của BTC | `/btc/{orgId}` | Owner; Tài khoản Thành viên (Sự kiện được giao) | Tiết chế | `event-card`, `status-badge` | chưa có mock |
| Đơn hàng BTC | `/btc/{orgId}/don-hang` | Owner | Tiết chế | `dashboard-topbar`, `dashboard-sidebar`, `bottom-tab-bar`, `data-table`, `filter-chip`, `input`, `button-secondary`, `button-ghost`, `pagination`, `page-size-select`, `status-badge`, `sheet`, `empty-state` | [key-btc-orders](mockups/key-btc-orders.html) 1–5 |
| Cần xử lý | `/btc/{orgId}/can-xu-ly` | Owner; Tài khoản Thành viên có quyền | Tiết chế | `needs-action-row`, `sheet` | chưa có mock |
| Thành viên | `/btc/{orgId}/thanh-vien` | Owner | Tiết chế | `data-table`, `popover-menu`, `dialog` | chưa có mock |
| Tài khoản nhận tiền | `/btc/{orgId}/tai-khoan-nhan-tien` | Owner | Tiết chế | `button-primary`, `button-secondary`, `status-badge`, `status-banner`, `dialog`, `toast`, `input` | chưa có mock |
| Cửa sổ liên kết ngân hàng | ngoài Tickee (mở từ Tài khoản nhận tiền) | Owner | không restyle (N13) | — | — |
| Cài đặt BTC (ẩn) | `/btc/{orgId}/cai-dat` | Owner | Tiết chế | `empty-state` | chưa có mock |
| Sự kiện · 7 tab | `/btc/{orgId}/su-kien/{eventId}` | theo quyền FR-4 | Tiết chế | `tabs`, `stat-card-revenue`, `stat-card`, `data-table`, `filter-chip`, `pagination`, `page-size-select`, `progress-bar`, `checkin-progress` | 4a, 4b; [key-btc-orders](mockups/key-btc-orders.html) (tab Đơn) |
| Tạo, Thiết lập Sự kiện | `/btc/{orgId}/su-kien/tao`, `…/{eventId}/thiet-lap` | Owner; Sửa Sự kiện | Tiết chế | `page-heading`, `wizard-stepper`, `input`, `radio-filter`, `button-primary`, `button-secondary`, `button-ghost`, `dialog`, `empty-state`, `status-banner` | [key-event-wizard](mockups/key-event-wizard.html) 1–5 |
| Quét vé (chọn Sự kiện) | `/btc/{orgId}/quet-ve` | quyền Soát vé | Tiết chế | `empty-state` | chưa có mock |
| Màn quét + Tra tay | `/events/{eventId}` | CTV (Thành viên Sự kiện chỉ có quyền Soát vé), Owner, Tài khoản Thành viên có quyền Soát vé | Luôn mực | `scanner-screen`, `scanner-viewport`, `scan-result-overlay`, `offline-banner`, `manual-lookup` | [key-checkin](mockups/key-checkin.html) 1–6 |
| Quản trị Tingee | `/admin` (Tạm ngừng bán · Dead-letter · Báo cáo), `/admin/bao-cao/{eventId}` | Quản trị Tingee (mật khẩu, chỉ từ dải IP cho phép; không SSO, không 2FA) | Tiết chế | `dashboard-topbar`, `page-heading`, `tabs`, `radio-filter`, `data-table`, `status-badge`, `status-banner`, `empty-state`, `key-value-card`, `dialog`, `input`, `button-primary`, `button-secondary`, `button-destructive`, `text-link` | [key-admin](mockups/key-admin.html) 1–5 |
| UI kit (nội bộ) | `/ui-kit` | đội phát triển | — | mọi component, cập nhật theo DESIGN | — |

**Đã gỡ khỏi sản phẩm 01/12/2026, không dựng**: Vé của tôi (`/tickets` trả 404), Chi tiết Vé của chủ Vé, "Chia sẻ Vé" và ảnh Story, Tài khoản Người mua và đăng nhập khi bấm "Mua", trang Token, Duyệt Closed Beta, 2FA. PRD 26/12/2026 xác nhận bỏ hẳn các mục này. DESIGN đã gỡ `order-card`, `social-ticket-card`, `google-signin-button` (15/12/2026).

**Điều hướng dashboard** (theo `NAV_SECTIONS`): sidebar ≥ `lg` gồm Tổng quan · Sự kiện · Đơn hàng · Cần xử lý · Thành viên · Tài khoản nhận tiền, không còn Token. Tổng quan và Đơn hàng chỉ hiện với Owner (`org_reports.view`). `bottom-tab-bar` < `md` gồm Sự kiện · Cần xử lý · Quét vé · Thêm; "Thêm" chứa Tổng quan, Đơn hàng, Thành viên, Tài khoản nhận tiền. Trang đích `/btc/{orgId}` là lưới Sự kiện, không phải Tổng quan. Bảy tab của một Sự kiện (`/btc/{orgId}/su-kien/{eventId}`): Tổng quan · Đơn · Hạng vé · Form mua · Check-in · Thành viên · Cài đặt. Không có trang khám phá Sự kiện; `event-card` trên Landing chỉ là ví dụ. **Quản trị Tingee không có sidebar hay `bottom-tab-bar`** (layout `(admin)` của code): một cột dưới topbar mực, chuyển mục bằng `tabs`; không thêm điều hướng.

## Voice and Tone

Kế thừa nguyên [EXP-cũ › Voice and Tone](../ux-tickee-2026-10-27/EXPERIENCE.md#voice-and-tone): Người mua thân thiện, xưng "bạn", không thuật ngữ kỹ thuật; BTC ngắn, nghiệp vụ; CTV đọc trong một cái liếc; Landing chỉ hứa điều sản phẩm làm thật. Giọng "đêm diễn, indie, underground" của DESIGN thể hiện bằng hình và chữ display, **không** bằng microcopy suồng sã hơn.

| Nên | Không nên |
|---|---|
| Phần chữ mảnh của tiêu đề tách từ câu đã có: "Đêm nhạc Mộc *— Sài Gòn 20.12*" (ở đây "20.12" là chữ BTC gõ trong tên Sự kiện) | Thêm chữ chỉ để có phần chữ mảnh |
| Eyebrow ngày giờ là chuỗi helper, viết hoa bằng CSS `text-transform` | Định dạng "20.12" của mock; gõ lại chuỗi viết hoa |
| Nhãn đang có: "Mua", "Đăng ký", "Gửi Đơn", "Thanh toán" | "Mua vé →" |
| CTA Landing theo tài khoản: "Bắt đầu bán vé", "Vào dashboard", "Vào Sự kiện được giao", "Vào trang làm việc"; nút phụ ở hero "Xem cách hoạt động" | "Đăng ký Closed Beta", "Đang mở Closed Beta…" |
| "Đã gửi Vé tới {email}" | "Đã gửi bản sao tới email." |
| "Mã QR vé đã gửi tới email của bạn"; "Mã QR vé chỉ hiện trên trang này một lần…" (câu của code) | Câu hứa xem lại Vé trên web: "Xem Vé của tôi", "Mở vé", "Chia sẻ vé" |
| Tag là danh từ ngắn ("Acoustic") | Tag mang nghĩa trạng thái; trạng thái dùng `status-badge` |

## Component Patterns

Mục này tả hành vi; hình ảnh ở DESIGN › Components. Mỗi component DESIGN có một dòng: delta hành vi, hoặc "Kế thừa" (= [EXP-cũ › Component Patterns](../ux-tickee-2026-10-27/EXPERIENCE.md#component-patterns), không delta). Component chỉ dùng ở Dashboard BTC hoặc Quản trị Tingee nằm ở nhóm của hai bề mặt đó.

**Đổi tên**: `stage-block` → `ink-block` (file `stage-block.tsx` giữ tên); `button-primary-on-light` → `button-ink`, **trừ Dashboard BTC và Quản trị Tingee** (ở đó đổi sang `button-primary`; § `button-primary` dưới). Biến `--btn-on-light-*` nhận giá trị `button-ink`, nên nút đang dùng biến thể này tự thành mực–chanh, vai trò không đổi. `scan-result-success` → `scan-result-valid`; `scan-result-danger` → `scan-result-invalid`; `scan-result-used` là tên cho `ALREADY`, **cùng hình với `scan-result-invalid`** (đỏ, tone `danger` của code), không phải tone mới.

### Dùng chung

| Component | Quy tắc hành vi |
|---|---|
| `focus-ring` | Chỉ khi `:focus-visible`. Màu lấy từ `--ring` của bề mặt (DESIGN › Colors › Biến có phạm vi), builder không chọn từng chỗ: `{colors.focus}` trên nền sáng; `{colors.focus-on-ink}` trong `data-surface="ink"` (`event-hero`, `dashboard-topbar`, `toast`, `bottom-tab-bar`, Soát vé) và trong `data-surface="ink-brand"` ở chế độ sáng (`purchase-bar`); `{colors.focus-on-brand}` trong `data-surface="brand"` (`landing-cta`) và trong `ink-brand` ở chế độ tối (`purchase-bar`). Nút chanh trên nền thường (Dashboard, Quản trị, Dialog) lấy vòng của nền (`{colors.focus}`; tối `{colors.focus-dark}`), không `focus-on-brand`. Chip và nút trang: § Accessibility Floor. Nội dung portal của Màn quét (`manual-lookup`, `scan-result-overlay`) tự mang `data-theme="dark"` / `data-surface="scan-stop"` để lấy đúng `--ring`. |
| `wordmark` | Kế thừa: link về `/`, tên truy cập "Tickee — Trang chủ". |
| `ink-block` | Khung không tương tác, như `stage-block` cũ. Không đặt hai khối mực liền nhau. **Ngoại lệ duy nhất** (giữ như code): Thành công `shown`, thẻ Vé đầu đè 30px lên `order-success-head` (tối có viền tách 3px: DESIGN `ticket-card`; § State Patterns › Thành công). |
| `duotone-image` | Thuần CSS trên `<img>` đang có; `alt`, `onError` → fallback giữ nguyên. Lớp halftone không nhận chuột, không vào cây truy cập. Ô chọn ảnh của wizard hiện ảnh gốc; wizard **không có** bước xem trước ảnh (code), chỉ trang công khai hiện duotone. |
| `button-primary` | Kế thừa: một nút chính mỗi vùng; thao tác mạng → spinner trong nút, giữ độ rộng, chặn bấm lặp; không disable thiếu lý do. Nhấn `scale(.98)` chỉ là phản hồi thị giác.<br>**Dashboard BTC và Quản trị Tingee**: variant mặc định của code (`primary-on-light`) và mọi chỗ ghi `primary-on-light` (kể cả `ConfirmDialog confirmVariant`) → `button-primary` chanh chữ mực, đổi `variant` trong JSX sang `primary`; hành vi giữ nguyên. Ví dụ: "Tiếp", "Thêm Hạng vé", "Thêm câu hỏi", "Lưu"/"Thêm" trong Dialog, "Mở lại", "Requeue", "Mở khóa" (xác nhận trong Dialog), "Liên kết tài khoản ngân hàng". **Cũng áp dụng** (người dùng chốt 15/12): các trang ở hàng IA Đăng nhập, Quên mật khẩu, Đăng ký, Đồng ý dữ liệu, Chính sách dữ liệu, Nhận quyền Owner; `/e/{slug}/report`; nút "Bật camera", "Thử lại" của Soát vé (`camera-step.tsx`); nút chính của bốn hộp dùng chung `change-password-dialog`, `reauth-dialog`, `event-access-revoked-dialog`, `removed-from-organization-dialog` ở mọi nơi chúng mở. `secondary`, `ghost`, `link`, `destructive` giữ ánh xạ của chúng. Mock vẽ các nút này bằng mực: § Xung đột mock. |
| `button-ink` | Hành vi như `button-primary`. Biến thể nhấn mạnh bậc hai (sau `button-primary`) trên nền sáng ("Thanh toán", "Mua lại" của Người mua); tối thì đảo nền sáng, vị trí và nhãn giữ nguyên. Không làm nút chính ở Dashboard BTC hay Quản trị Tingee. |
| `button-outline` | Hành động phụ trên mực hoặc nền sáng ("Chia sẻ" ở `event-hero`, "Tra tay", "Xem cách hoạt động"). Không làm hành động chính. "Tra tay": code đang `secondary`, đổi biến thể sang `button-outline` (chỉ variant/className) vì `secondary` lạc trên mực. |
| `button-secondary`, `button-destructive`, `text-link`, `otp-input`, `popover-menu`, `tooltip`, checkbox | Kế thừa. |
| `button-ghost` | Kế thừa variant `ghost` của code (menu tài khoản, nút đổi giao diện); chỉ restyle, trên mực hover `{colors.ink-border}`. |
| `input` | Kế thừa. Cỡ `{typography.body}` (16px) để iOS không tự zoom; không hạ. Lỗi = viền + dòng chữ có icon, không chỉ màu. Nút chọn (radio) của Checkout giữ native, vùng chạm ≥ 44px như code.<br>**Textarea "Lý do"** (Khóa, Mở khóa, Hủy Sự kiện ở Quản trị; [key-admin](mockups/key-admin.html) 2a, 2b), như code: dòng gợi ý "Bắt buộc, từ 5 đến 500 ký tự · n/500" cập nhật theo từng phím, đếm sau khi bỏ khoảng trắng đầu/cuối; lỗi tại ô chỉ hiện sau khi đã gõ hoặc rời ô; ô nối `aria-describedby` tới gợi ý và lỗi; lý do chưa hợp lệ thì nút xác nhận tắt và mang `aria-describedby` trỏ dòng gợi ý. |
| `tag` | Thuần hiển thị: không focus, không bấm, không mang nghĩa trạng thái. Chỉ hiện khi có dữ liệu thật (hiện nay chỉ có ở danh sách tĩnh của Landing). Tag loại Sự kiện trên hero: không dựng (§ Ràng buộc triển khai). |
| `status-badge` | Kế thừa: luôn có chữ. Gán tone giữ như code: Đơn theo `ORDER_STATUS_BADGE` (Đã thanh toán success, Chờ thanh toán warning, Cần xử lý danger, Hết hạn · Đã hủy · Đã hoàn tay neutral); Vé theo `TICKET_STATUS_BADGE` (Hợp lệ success, Đã check-in neutral, Đã hủy danger); Quản trị: "Chờ xử lý" warning, "Đã xử lý" neutral, "Bị khóa" danger. Tone `accent` chưa dùng (N5). |
| `status-banner` | Kế thừa nguyên quy tắc đóng, tối đa 2 + "+N thông báo", `aria-live="polite"`, Người mua chỉ thấy banner trạng thái Sự kiện. Thứ tự theo `STATUS_NOTICE_PRIORITY` của code: thứ tự EXP-cũ bỏ bậc 3 và 6 (Closed Beta, gỡ 01/12); banner Token (bậc 4, 9) còn trong code tới khi dọn. Đích: bậc 4 là "Tạm ngừng bán" theo ba cấp, xếp nền tảng → BTC → tài khoản; bỏ bậc 9 (§ Hành vi đích). Delta: mỗi tone một icon hình riêng. |
| `offline-banner` | Kế thừa (Màn quét): hiện ngay khi mất mạng, không đóng tay, tự ẩn; camera dừng. |
| `toast` | Kế thừa Sonner; lỗi chặn luồng thì hiện ngay tại chỗ. Vị trí, thời gian giữ như code; nút hành động bấm được bằng bàn phím. |
| `dialog` | Kế thừa: một tầng modal, Esc đóng, trả focus về nút mở; `AlertDialog` cho thao tác phá hủy: focus ban đầu ở nút an toàn. Giữa màn ở mọi cỡ màn như code (Q14). `ConfirmDialog`: [bên dưới](#dialog). |
| `sheet` | Kế thừa. Tay nắm chỉ trang trí, không kéo-để-đóng (N8); đóng bằng nút, Esc, chạm `{colors.scrim}`. |
| `countdown-chip` | Kế thừa: theo `serverNow`; về 0 → "Đang xác nhận thanh toán"; không nhấp nháy, **không đổi đỏ**; trình đọc màn hình chỉ nghe mốc 5 và 1 phút. |
| `empty-state` | Kế thừa: một câu + tối đa một hành động; câu và biến thể nút theo code, không theo mock (Tổng quan BTC, Đơn hàng BTC: `button-secondary` "Xem Sự kiện"). Câu của Trang Đơn, Tổng quan BTC, Đơn hàng BTC, Quản trị Tingee ở § State Patterns. Ô icon `{colors.sunken}` 84px của DESIGN là restyle; code đang vẽ icon trơn. |
| skeleton | Kế thừa: theo bố cục thật, cùng bo góc. Giữ nhịp mờ shadcn; giảm chuyển động → đứng yên `[ASSUMPTION]`. |

#### `dialog`

**`ConfirmDialog` của code là `Dialog`, không phải `AlertDialog`** (mọi hộp xác nhận của Quản trị Tingee và nhiều hộp của Dashboard, kể cả "Hủy Sự kiện?" ở Sự kiện › Cài đặt): giữ hành vi của code. Spine chỉ restyle (DESIGN › dialog / sheet) ([key-admin](mockups/key-admin.html) 2a, 2b).

1. Focus đầu theo Radix: phần tử nhận focus được đầu tiên, tức **trường đầu tiên** khi có (ô "Gõ tên Sự kiện để xác nhận" của "Hủy Sự kiện?" ở Sự kiện › Cài đặt; Textarea "Lý do" của "Hủy Sự kiện?" ở Quản trị; radio đối tượng của "Khóa Sự kiện hoặc BTC?"); hộp không có trường thì là nút đầu của footer.
2. Footer **xếp dọc, nút rộng hết, nút xác nhận ở trên**, nút hủy dưới.
3. Đang chạy thì không đóng được, nút xác nhận quay spinner; lỗi hiện `status-banner` danger trong hộp.
4. `asForm`: Enter trong ô cũng xác nhận.

### Người mua

| Component | Quy tắc hành vi |
|---|---|
| `site-header` | Kế thừa: wordmark, menu tài khoản, nút đổi giao diện. Khách thấy "Đăng nhập" (dành cho BTC và Thành viên); menu tài khoản không còn "Vé của tôi". Nút Chia sẻ ở header của mock: không dựng (§ Ràng buộc triển khai). **Từ 29/12/2026 luồng mua vé (trang Sự kiện, Checkout, Trang Đơn, `/xem-ve`; layout `(buyer)`) không có header: không wordmark, không "Đăng nhập", không nút đổi giao diện; `site-header` chỉ còn ở layout `(public)` (đăng nhập, đăng ký, đồng ý, chính sách, Báo cáo Sự kiện), `/btc`, Landing, Dashboard, Quản trị.** |
| `event-hero` | Kế thừa: địa điểm mở Google Maps; "Chia sẻ" dùng Web Share API, fallback sao chép + toast. Delta: ảnh thật hiện màu gốc `object-cover` (29/12/2026); chưa có ảnh thì nền `duotone-image`; "Chia sẻ" là `button-outline` trên mực. Không dựng dòng mock không có dữ liệu ("Khách mời"; tag loại: § Ràng buộc triển khai). |
| `ticket-tier-row` | Kế thừa: tình trạng cập nhật khi tải và khi quay lại tab; "Còn N vé" chính xác. Trạng thái hình ảnh: **Đang chọn** (số lượng > 0) viền 2px; **Sắp hết** (≤ 10) chữ `{colors.brand-text}` đậm. Chỉ stepper tương tác. |
| `ticket-tier-row-unavailable` | Kế thừa: không chọn được, nhãn chữ thay stepper. **Hết vé**: giá gạch, pill "Hết vé". **Chưa mở bán**: giá không gạch, nhãn kèm giờ mở. **Đã đóng bán**: như Chưa mở bán, không giờ. Viền đứt + chữ, không chỉ màu; thẻ không focus. |
| `quantity-stepper` | Kế thừa: bắt đầu 0; "+" chặn tại min(còn lại, giới hạn Vé/Đơn) kèm dòng giải thích; nhãn "Giảm/Tăng số vé {Hạng vé}". Delta: "+" còn tăng được nền mực glyph chanh; hết bấm được thì mất nền đậm; cách tắt nút giữ như code. |
| `purchase-bar` | Kế thừa: tổng cập nhật tức thì; chưa chọn → nút tắt + "Chọn vé để tiếp tục"; miễn phí → "Miễn phí"/"Đăng ký"; hết mọi hạng → chỉ chữ "Hết vé". "Mua"/"Đăng ký" luôn đi thẳng Checkout, không qua đăng nhập. Ở Checkout: "Tổng · N vé" + "Gửi Đơn" (0đ: "Đăng ký"). Delta: [bên dưới](#purchase-bar). |
| Form Checkout (`checkout-summary`, `input`, nút chọn, `status-banner`, `button-secondary`, `purchase-bar`) | Không đăng nhập; dòng "Không cần đăng nhập để mua vé." giữ như code. [key-checkout](mockups/key-checkout.html) C1–C3. Chi tiết: [bên dưới](#form-checkout). |

#### `purchase-bar`

Delta (phần kế thừa ở bảng trên):

1. Dưới `lg` **nổi dính đáy**, cách mép `{spacing.block-inset-mobile}`, cao `{spacing.purchase-bar}` + safe-area; nội dung chừa đáy bằng `--purchase-bar-clearance`.
2. Sáng: khối mực, tổng chanh, `button-primary`. **Tối: khối chanh**, chữ và tổng `{colors.on-brand}`, `button-ink`, vòng focus `{colors.focus-on-brand}` (`data-surface="ink-brand"`, đổi bằng CSS). Đổi giao diện tại chỗ không mất lựa chọn.
3. Từ `lg` nằm tĩnh trong panel "Chọn vé" dính khi cuộn.

#### Form Checkout

0. **Đầu trang như code**: tên Sự kiện là một dòng muted **trên** `h1` "Tóm tắt Đơn"; tóm tắt là thẻ sáng (`checkout-summary`). Không có khối mực tóm tắt Sự kiện, không `payment-summary`, `recipient-trust-block` hay `reassurance-line` (ba khối này chỉ ở Trang Đơn chờ thanh toán). Khối mực duy nhất của Checkout là `purchase-bar`.
1. **Thứ tự cố định**: "Tóm tắt Đơn" ("Vé đã chọn", "Sửa lựa chọn" về Trang Sự kiện giữ lựa chọn, "Tổng · N vé") → "Thông tin người mua" và dòng "Thông tin trong form sẽ được chia sẻ cho {BTC}." → Họ tên → Số điện thoại (gợi ý "vd. 0912 345 678") → Email (gợi ý "Vé và Mã QR vé sẽ gửi về email này.") → Giới tính (Nam · Nữ; bỏ "Khác" từ 29/12/2026) → Tuổi (chỉ nhận chữ số, 1–120, ô hẹp) → câu hỏi của BTC theo thứ tự → dòng Chính sách dữ liệu → `purchase-bar`.
2. Năm ô Người mua đều bắt buộc, dấu `*`; câu của BTC theo cấu hình. Câu chọn không bắt buộc có "Bỏ chọn". Đang có phiên thì tự điền theo tài khoản và Đơn gần nhất; khách thì mọi ô trống. Dữ liệu form chỉ ở state của trang.
3. **Lỗi tại trường** khi rời trường và khi gửi; gửi lỗi → cuộn trường lỗi đầu tiên vào giữa màn (không bị `purchase-bar` che) rồi focus. `400` của API gắn vào đúng trường.
4. **Lỗi không thuộc trường**: khối `role="alert"` ngay trên `purchase-bar`; lỗi mạng hoặc 5xx kèm "Thử lại" (`button-secondary`), gửi lại cùng `Idempotency-Key` nên không tạo Đơn trùng. Hạng vé vừa hết, Sự kiện không bán, vượt trần Vé miễn phí → `toast` rồi về Trang Sự kiện giữ phần lựa chọn còn lại. Email đang có Đơn chờ cho Sự kiện này: máy còn nhớ mã truy cập → `toast` + mở lại Trang Đơn đó; không → báo trong khối lỗi.
5. Form chưa tải → skeleton một khối; tải lỗi → `status-banner` danger "Chưa tải được form mua" + "Thử lại".

### Thanh toán & Vé

| Component | Quy tắc hành vi |
|---|---|
| `payment-summary` | Chỉ ở Trang Đơn chờ thanh toán (`order-payment`), không ở Checkout. Kế thừa nguyên (redirect toàn trang, spinner, không QR, trạng thái từ REST + realtime). Trong khối: số tiền, `countdown-chip`, Mã Đơn; "Thanh toán" (`button-ink`) nằm **ngoài** khối mực. Thứ tự màn: § State Patterns › Chờ thanh toán. |
| `recipient-trust-block` | Kế thừa. Chỉ ở Trang Đơn chờ thanh toán. |
| `reassurance-line` | Kế thừa (~2 phút `[ASSUMPTION]`, `aria-live="polite"`). Chỉ ở Trang Đơn chờ thanh toán, thay dòng chờ khi chờ lâu; câu của code: "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại." Là `ink-block` nhỏ; `recipient-trust-block` nằm giữa nó và `payment-summary`, nên hai khối mực không liền nhau. |
| `ticket-card` | Chỉ còn hai chỗ: Thành công `shown` và `/xem-ve` (link cũ). Mỗi Vé một thẻ, xếp dọc (`<ol aria-label="Vé của bạn">`): tên Sự kiện, Hạng vé, "Vé k/N", tên Người mua, giờ, Mã QR vé (`/xem-ve` thêm địa điểm và badge trạng thái khi code truyền). Không ảnh Sự kiện, không mã Vé: dữ liệu không có ([key-order-success](mockups/key-order-success.html) 1, 4). Thành công: trượt lên (`ticket-rise` giữ như code, 560ms, mỗi thẻ trễ hơn thẻ trước; rút ≤ 300ms là đề xuất A8, chờ duyệt) + rung nhẹ, **chỉ khi** `data-celebrate="true"`; giảm chuyển động → hiện ngay, không rung. `/xem-ve` giữ Screen Wake Lock. Delta: cuống mực có răng cưa và lỗ bấm; QR trắng mọi chế độ. Không vuốt, chấm phân trang, "Chia sẻ vé", "Tải ảnh Story", "Vé khác trong Đơn". |
| `qr-plate` | Kế thừa: không đảo màu, không đặt trên mực/chanh, tối thiểu `{spacing.qr-plate}` (224px); code vẽ 200 + đệm 2 × 14 = 228px, đạt. Nhãn "Mã QR vé · đưa cho CTV ở cổng" nằm trên tấm như code. |
| `ticket-stamp` | Trạng thái Đã check-in, chỉ ở `/xem-ve` (Thành công không có Vé đã check-in): cuống ngả xám, QR mờ, tem giữa tấm QR, badge "Đã check-in" (tone neutral như code) trên thẻ; giờ chỉ thêm khi dữ liệu có (N9). Tem `aria-hidden` vì badge đã đọc `[ASSUMPTION]`; không animation. |

### Soát vé

| Component | Quy tắc hành vi |
|---|---|
| `scanner-screen` | **Luôn nền mực**: layout `(checkin)` đặt `data-theme="dark"` cục bộ rồi phủ `{colors.ink}` `[ASSUMPTION]`. Nút đổi giao diện vẫn đổi theme của app, Màn quét không theo. Header giữ: tên Sự kiện, "Đã check-in k/N", menu tài khoản; không có `checkin-progress` theo Hạng vé (khối đó ở tab Check-in của Sự kiện). Các màn trước camera ("Bật camera", bị từ chối quyền camera, không mở được camera) cũng nền mực. **Portal tự mang phạm vi tối**: `manual-lookup` (`SheetContent`) và `scan-result-overlay` portal ra `body`, ngoài `data-theme="dark"` của layout, nên mỗi phần tử gốc mang `data-theme="dark"` (tone dừng lại thêm `data-surface="scan-stop"` như đã có); chỉ thuộc tính/CSS. [key-checkin](mockups/key-checkin.html) 1–6. |
| `scanner-viewport` | Kế thừa: camera liên tục; đọc được mã → khóa quét tới khi kết quả đóng; kết quả hiện dưới 1 giây; giữ màn hình sáng. "Tra tay" (`button-outline`) cố định ở vùng ngón cái. Ngoài khung ngắm phủ `{colors.scan-aim-dim}` (đen 28%, như code). |
| `scan-result-overlay`, `scan-result-valid`, `scan-result-used`, `scan-result-invalid` | Kế thừa nhịp: phủ toàn màn trên mọi lớp, `aria-live="assertive"`. Ánh xạ bốn kết quả API ở § Check-in tại cổng; tone giữ như `ScanTone` của code. Delta chỉ ở lớp trình bày theo `data-tone` (kênh liếc: § Accessibility Floor). Tiêu đề không gãy trong từ: `hyphens: none`, `overflow-wrap: normal`, cỡ `clamp(32px, 10vw, 40px)` để "Bạn vừa check-in" nằm một dòng ở màn rộng 390px (48px gãy "check-/in"); chuỗi không đổi. Lỗi mạng/5xx khi quét không hiện phủ màu. |
| `manual-lookup` | Kế thừa: `sheet` tối (`SheetContent` mang `data-theme="dark"`); ô tìm tự focus, nhãn "SĐT hoặc email Người mua"; hàng có "Check-in" là **`button-primary` chanh trên nền tối** (code `primary-on-light`; đổi biến thể, không đổi hành vi), hàng đã check-in không có nút; không hiện Mã QR vé. Là lối dự phòng khi Người mua mất email Vé. [key-checkin](mockups/key-checkin.html) 6. |

### Dashboard BTC & Quản trị Tingee

| Component | Quy tắc hành vi |
|---|---|
| `dashboard-topbar` | Thanh mực thay header `compact` của dashboard, chứa đúng những gì header đang có: wordmark; menu tài khoản là `button-ghost` icon người + email (không có thì số điện thoại), **không avatar chanh**; nút đổi giao diện sát mép phải. **Không breadcrumb** (giữ như code). **Số dư Token: không dựng** (§ Ràng buộc triển khai). "Bỏ qua đến nội dung" vẫn là focus đầu tiên. Quản trị Tingee: topbar như trên, nhãn "Quản trị Tingee" giữ ở eyebrow của page-heading như code, không thêm vào topbar ([key-admin](mockups/key-admin.html) 1, 5). [key-btc-overview](mockups/key-btc-overview.html) 1, 3. |
| `dashboard-sidebar` | Kế thừa, mục theo `NAV_SECTIONS`. Mục đang chọn: pill chanh + chữ 700 + `aria-current="page"` (chanh không là chỉ báo duy nhất). "Quét vé" dưới nav: không dựng (§ Ràng buộc triển khai); không Token, không chân "Closed Beta". Pill đếm ở chế độ tối có nền và viền riêng (DESIGN `dashboard-sidebar.count-dark`). nav-badge "Cần xử lý" real-time, tên truy cập "Cần xử lý, {n} mục". |
| `organization-switcher` | Kế thừa: chỉ Tài khoản Tickee; Tài khoản Thành viên thấy "Sự kiện được giao". Owner chỉ có một BTC và không có Sự kiện được giao thì không hiện (không có gì để đổi; 29/12/2026). |
| `bottom-tab-bar` | Kế thừa: mục theo quyền; chỉ có một mục thì ẩn thanh; "Thêm" mở `sheet`. Delta: thanh mực, mục chọn có pill chanh + `aria-current`; nội dung chừa đáy `{spacing.tab-bar-height}` + safe-area. |
| `tabs` | Kế thừa ARIA tabs; tab thiếu quyền ẩn. Quản trị Tingee: `TabsList` của code (Tạm ngừng bán · Dead-letter · Báo cáo) giữ Radix và cách chọn tab như code; chỉ restyle dải pill thành gạch chân (DESIGN `tabs`; [key-admin](mockups/key-admin.html) 1, 5). |
| `segmented-control` | Khoảng thời gian Tổng quan BTC: **7 ngày · 30 ngày · 90 ngày**, mặc định 30 (không phải "7 · 14 ngày · Tất cả" của mock). Chi tiết: [bên dưới](#segmented-control). |
| `stat-card` | Tổng quan Sự kiện: kế thừa (real-time, doanh thu chỉ Đơn Đã thanh toán). Thẻ "Cần xử lý" (`needs-action-card` cũ) dùng khung này, giữ link "Mở tab Đơn, lọc Cần xử lý". Đổi giá trị không nhấp nháy, không đếm chạy `[ASSUMPTION]`. Tổng quan BTC: [bên dưới](#stat-card). |
| `stat-card-revenue` | Ô "Doanh thu" ở Tổng quan BTC và Tổng quan Sự kiện: ô đầu, rộng nhất, một ô mỗi màn. Tổng quan BTC: tiền đã nhận của Đơn Đã thanh toán, tính theo lúc thanh toán, trong khoảng đang chọn; dòng so kỳ trước trên mực luôn màu `{colors.ink-foreground}`, chiều đọc bằng mũi tên và dấu. Hành vi như `stat-card`. |
| `revenue-chart` | Kế thừa nguyên hành vi 14/12 (chọn theo vị trí ngang con trỏ, tooltip đi theo và lật, chạm/kéo trên cảm ứng, câu nhắc, bảng dữ liệu ẩn cho trình đọc màn hình). Tổng quan BTC: card "Doanh thu theo ngày", không phụ đề khoảng ngày; câu nhắc "Rê chuột hoặc chạm vào cột để xem từng ngày." như code; đủ số ngày của khoảng (ngày không có Đơn là cột 0); ẩn khi trang trống. Delta chỉ là hình: DESIGN `revenue-chart`. |
| `progress-bar` | Thuần hiển thị, luôn kèm số dạng chữ ("87 / 170"). Tổng quan BTC: thanh "Sự kiện bán chạy" (tỉ lệ theo Sự kiện đứng đầu) và "Tỉ lệ check-in" ("12/40 Vé · mọi Sự kiện"). |
| `data-table` | Kế thừa: dưới `md` thành thẻ; số `tabular-nums`. Không thêm cột: "Vé theo Hạng vé" **không có cột doanh thu** dù mock 4a có (Story 6.2, Q7). Danh sách Đơn: [bên dưới](#data-table). |
| `filter-chip`, `pagination`, `page-size-select` | Hành vi ở [`data-table`](#data-table) mục 1 và 3, như code. Khoảng ≥ 8px giữa chip, giữa nút trang: § Accessibility Floor. Chip 44px dưới `md`, 40px từ `md`; nút trang và "Mỗi trang" 40px. |
| `radio-filter` | Radio native trong `fieldset`, như code; mũi tên chuyển lựa chọn, vùng chạm ≥ 44px. Tab Báo cáo: "Chờ xử lý" (mặc định) / "Tất cả", `legend` ẩn "Lọc nhóm báo cáo"; đổi lựa chọn là đổi danh sách nhóm báo cáo, không bấm thêm nút. "Khóa Sự kiện hoặc BTC?": đối tượng đang bị khóa thì radio tắt kèm "Đang bị khóa", mặc định chọn đối tượng còn khóa được. Xem trước Form mua: radio `disabled`, chỉ để nhìn. |
| `wizard-stepper` | Kế thừa (4 bước, không mất dữ liệu, bước 4 liệt kê điều kiện thiếu, "Lưu nháp" mọi bước). Không còn điều kiện Closed Beta: Hạng vé có phí chỉ cần tài khoản nhận tiền đã liên kết. Bước hiện tại `aria-current="step"`; bước xong có tích + chữ ẩn "(đã xong)". Thuần hiển thị, không bấm để nhảy bước. **Dưới `md`** code thay hàng bước bằng một dòng "Bước k/N · Tên bước" (`aria-current="step"`), như [key-event-wizard](mockups/key-event-wizard.html) 4. Tối: vòng bước hiện tại chanh số mực (lớp CSS riêng, DESIGN `wizard-stepper`), [key-event-wizard](mockups/key-event-wizard.html) 5. |
| Wizard (Thông tin, Hạng vé, Form mua, Xem trước & mở bán) | Kế thừa; như code (`event-wizard.tsx`). "Tiếp" lưu rồi sang bước sau; lỗi tại ô thì ở lại bước, lỗi ở ô như `input` ([key-event-wizard](mockups/key-event-wizard.html) 1: "Giờ kết thúc phải sau giờ bắt đầu."). "Quay lại" giữ dữ liệu, không lưu. Nút: "Tiếp", "Thêm Hạng vé", "Thêm câu hỏi" là `button-primary`; "Lưu nháp", "Sửa", "Xóa", "Lên", "Xuống" `button-secondary`; "Quay lại" `button-ghost`. Hạng vé chưa tới giờ mở bán: **không badge** "Chưa mở bán", chỉ dòng giờ bán "Bán từ … đến …" ([key-event-wizard](mockups/key-event-wizard.html) 2). Xem trước Form mua chỉ đọc: ô không vào thứ tự Tab, radio `disabled` ([key-event-wizard](mockups/key-event-wizard.html) 3); chữ ba trường mặc định lệch Checkout (N14, ngoài phạm vi UX). Ô ảnh bìa: § `duotone-image`. |
| `needs-action-row` | Kế thừa. Số tiền lệch `{colors.danger}` luôn đi cùng chữ "Lệch số tiền · …". |
| `event-card` (Dashboard) | Kế thừa quy tắc lưới 14/12. Ảnh chỉ hiện nếu thẻ đang có ảnh: ảnh gốc 16:9 `object-cover`, không qua `duotone-image` (N7 đã chốt 29/12/2026). |
| `page-heading`, `checkin-progress`, `member-accounts`, `member-account-form`, `event-members` | Kế thừa. `page-heading`: eyebrow + `h1` như code; ở Dashboard BTC chỗ eyebrow là breadcrumb bấm được (29/12/2026, xem DESIGN.md › page-heading); `h1` xuống dòng khi tên dài (dưới `md` cỡ `{typography.h2}`, DESIGN `page-heading`). Nút ở page-heading là hành động trang đang có ("Tạo Hạng vé" ở mock 4a chỉ minh họa). Tổng quan BTC và Đơn hàng BTC: eyebrow tên BTC, không nút. `checkin-progress` chỉ ở tab Check-in của Sự kiện; Màn quét chỉ có "Đã check-in k/N". |
| "Đơn gần đây" (Tổng quan BTC, Tổng quan Sự kiện) | Kế thừa. Link "Xem tất cả Đơn" (không mũi tên) như code; badge Đơn tone theo `ORDER_STATUS_BADGE` (Chờ thanh toán warning, Cần xử lý danger, Hết hạn neutral). |
| Quản trị Tingee (khung, `key-value-card`) | Kế thừa EXP-cũ, như code (`app/(admin)/**`). Khung: § IA › Điều hướng dashboard. `key-value-card` thuần hiển thị (`dl` / `dt` / `dd`); đường dẫn trang công khai mở tab mới, có chữ ẩn "(mở tab mới)" như code. "Xem chi tiết" (`text-link`) mở `/admin/bao-cao/{eventId}`; "Quay lại" (`text-link` có mũi tên) về tab Báo cáo. "Mở lại", "Requeue" (trong bảng, sm) và nút xác nhận "Mở lại", "Requeue", "Mở khóa", "Đánh dấu đã xử lý" trong hộp là `button-primary`; "Khóa", "Hủy Sự kiện" `button-destructive`; nút mở hộp "Đánh dấu đã xử lý", "Mở khóa Sự kiện", "Mở khóa BTC" trên trang là `button-secondary` như code. Mọi hộp xác nhận là `ConfirmDialog` ([`dialog`](#dialog)). [key-admin](mockups/key-admin.html) 1–5. |

#### `segmented-control`

1. Đặt cạnh page-heading và áp cho cả trang (KPI, biểu đồ, Sự kiện bán chạy, Đơn gần đây); không nằm trong card biểu đồ.
2. Nhóm nút bật/tắt: `role="group"` "Khoảng thời gian", mỗi nút `aria-pressed`. Mục chọn **nền mực chữ sáng** (tối: nền chanh chữ mực), nhận ra bằng độ sáng so với track, không chỉ bằng chữ đậm. Cỡ: DESIGN `segmented-control`. `product-demo` cùng quy tắc.
3. Trên URL `?ngay=7` hoặc `?ngay=90` (30 không ghi), đổi bằng `history.replaceState`; giá trị lạ → 30. Đổi khoảng thì giữ số cũ tới khi số mới về, không hiện skeleton.

#### `stat-card`

- Bố cục lưới như code (DESIGN › Layout & Spacing): Tổng quan BTC hàng 1 "Doanh thu" (2 cột) · "Đơn đã thanh toán" · "Vé đã bán", hàng 2 "Tỉ lệ check-in" · "Đơn chờ thanh toán" · "Cần xử lý" ([key-btc-overview](mockups/key-btc-overview.html) 1–4).
- **Tổng quan BTC**: "Đơn đã thanh toán", "Vé đã bán" (kèm dòng so kỳ trước); "Tỉ lệ check-in" kèm `progress-bar`, chưa có Vé → "—"; "Đơn chờ thanh toán" kèm link "Xem các Đơn này" (sang Đơn hàng, lọc Chờ thanh toán); "Cần xử lý" chỉ khi có quyền, > 0 → link "Xử lý ngay", 0 → "Không có gì cần xử lý". Số liệu tự tải lại mỗi 60 giây và khi quay lại tab (không stream).
- **Dòng so kỳ trước**: mũi tên + chữ + "so với kỳ trước"; chiều không chỉ bằng màu: tăng ↗ `{colors.success}`, giảm ↘ `{colors.danger}`, "0%" gạch ngang muted. Kỳ trước bằng 0 (API trả `null`): kỳ này > 0 → "Mới" (↗); kỳ này cũng 0 → "Chưa có số liệu kỳ trước", không mũi tên.

#### `data-table`

Danh sách Đơn (Đơn hàng BTC và tab Đơn của Sự kiện, PR #133):

1. **Hàng công cụ** cùng khung card với bảng. Chip trạng thái "Tất cả · Đã thanh toán · Chờ thanh toán · Cần xử lý · Hết hạn · Đã hủy · Đã hoàn tay", mỗi chip kèm số Đơn (theo ô tìm và Sự kiện, không theo chip đang chọn); chip là nút bật/tắt `aria-pressed`, chip bật có dấu tích nên không chỉ dựa vào màu; dưới `md` là một hàng cuộn ngang. Chip là DESIGN `filter-chip`.
2. **Ô tìm** "Mã Đơn, email hoặc SĐT": chỉ gửi khi Enter hoặc "Tìm"; chưa đủ → "Nhập mã Đơn, email hoặc SĐT đầy đủ", không gọi API; có chữ thì có nút "Xóa ô tìm". Đơn hàng BTC thêm ô chọn "Tất cả Sự kiện"; tab Đơn thêm "Xuất CSV". "Bỏ lọc" chỉ hiện khi đang lọc.
3. **Phân trang theo số trang**: "Hiển thị 21–40 trong 128 Đơn"; "Mỗi trang" 10 · 20 · 50, mặc định 20; trước · số trang (tối đa 7 ô, "…" thay chỗ lược) · sau; dưới `sm` thay dãy số bằng "Trang 2/7". Trang đang xem `aria-current="page"`; nút trước/sau ở đầu/cuối tắt nhưng giữ chỗ. Hình: DESIGN `pagination` và `page-size-select` (`<select>` native).
4. Bộ lọc và trang nằm trên URL (`?trangThai=&suKien=&tim=&trang=&moiTrang=`), tải lại vẫn giữ. Đổi bộ lọc hay cỡ trang → về trang 1; trang quá cuối → về trang cuối. Đang tải trang mới: trang cũ mờ (`aria-busy`), xong thì focus về đầu danh sách.
5. Đơn hàng BTC: bấm Mã Đơn (bảng) hoặc cả thẻ (dưới `md`) mở `sheet` chi tiết, đóng thì trả focus. **Hàng bảng không bấm được và không hover** (bôi đen email, SĐT để chép không mở `sheet`), như code. [key-btc-orders](mockups/key-btc-orders.html) 1–5. Tự tải lại mỗi 30 giây và khi quay lại tab. Xuất CSV và thao tác Cần xử lý vẫn ở trang của từng Sự kiện và trang Cần xử lý.

### Landing

| Component | Quy tắc hành vi |
|---|---|
| `landing-header` | Phẳng, bỏ nền mờ nổi; dính hay không giữ như code `[ASSUMPTION]`. Nội dung đúng như code: wordmark, "Đăng nhập" (khách; `button-secondary` sm) hoặc menu tài khoản, nút đổi giao diện. **Code không có CTA trong header**; nút `button-ink` sm "Đăng ký Closed Beta" của mock 1 chỉ tham chiếu hình, không dựng (Q10). |
| `landing-hero`, `landing-cta` | Kế thừa: CTA theo tài khoản: khách → "Bắt đầu bán vé" tới form đăng ký tạo Tài khoản Tickee và BTC; đã đăng nhập mà chưa có BTC → "Bắt đầu bán vé" tới `/btc`; Owner → "Vào dashboard"; Tài khoản Tickee không là Owner mà có Sự kiện được giao → "Vào Sự kiện được giao"; Tài khoản Thành viên → "Vào trang làm việc". Hero thêm "Xem cách hoạt động". Minh họa `aria-hidden`; thẻ nghiêng tĩnh. Tối đa một khối chanh lớn. |
| landing-marquee | **Giữ như code hiện tại, chờ Q9**: dải tag chạy vòng 36 giây, rê chuột thì dừng, bản lặp ẩn với trình đọc màn hình; giảm chuyển động → tĩnh, không bản lặp. Lượt này chỉ restyle tag. |
| `event-card` (Landing) | Ví dụ: không bấm, không hover, không focus. |
| product-demo | Kế thừa nguyên 14/12: ARIA tabs, tự chuyển 6 giây, dừng khi hover/focus/chọn, không tự chuyển khi giảm chuyển động (Q9). |
| `landing-stat`, landing-steps, footer | Thuần hiển thị; không đếm chạy. 4 thẻ số liệu rời của code gộp thành một `ink-block` 4 cột, khối CTA cuối (`StageBlock` mực) đổi thành `landing-cta` chanh: là restyle (bố cục JSX/className và màu), câu chữ và CTA theo tài khoản giữ như code (người dùng chốt 15/12). Section landing-steps và lưới `event-card` ví dụ code không có: không dựng. |
| Hiện dần khi cuộn | **Giữ như code hiện tại, chờ Q9** (`Reveal`: khối dưới màn hình hiện dần khi cuộn tới; không JS hoặc giảm chuyển động → hiện ngay). |

## State Patterns

Kế thừa [EXP-cũ › State Patterns](../ux-tickee-2026-10-27/EXPERIENCE.md#state-patterns), **trừ phần đã gỡ 01/12**: cả bảng "Vé của tôi & Chi tiết Vé"; các hàng Thành công, Hết hạn (dòng phụ), Mất mạng, Sự kiện miễn phí của "Thanh toán & Trang Đơn" (thay ở bảng dưới); mọi hàng Closed Beta, Token và "Báo cáo Sự kiện" (phần đòi đăng nhập). Ở hàng "Xác nhận lại" bỏ "Đổi key Tingee"; danh sách đúng là: đổi SĐT liên hệ (Owner giữ nhiều BTC thì không hỏi), đặt tài khoản mặc định, hủy liên kết, chọn tài khoản nhận tiền cho Sự kiện, chuyển quyền Owner (FR-1). Các hàng Tài khoản nhận tiền của EXP-cũ (Chưa kết nối Tingee, Đang kiểm tra key, Chọn tài khoản, Đã liên kết, Hủy liên kết, Key không còn dùng được) thay bằng các hàng "Tài khoản nhận tiền" ở bảng Dashboard dưới (PR #134). "Chi tiết Vé qua link chia sẻ" chỉ còn phần đọc của `/xem-ve`, không còn tạo lại link. Dưới đây là trạng thái mà giao diện mới đổi cách thể hiện, và trạng thái 01/12 chưa có trong EXP-cũ.

### Toàn cục

| Trạng thái | Cách thể hiện mới |
|---|---|
| Tải lần đầu | skeleton nền `{colors.sunken}`, cùng bo góc. Trang Sự kiện: hero `{rounded.2xl}` + 2 thẻ Hạng vé `{rounded.xl}`. Dashboard: lưới KPI và bảng; khung theo hành vi hiện có. |
| Trống | `empty-state`: ô `{colors.sunken}` + icon lucide; câu và hành động theo code. |
| Đổi chế độ màu | Đổi ngay, không hiệu ứng chuyển màu `[ASSUMPTION]`. Tối: khối mực thành surface tối có viền; `purchase-bar` đảo chanh; `button-ink` đảo sáng; QR vẫn trắng; Màn quét không đổi. |

### Trang Sự kiện, Checkout, Trang Đơn

| Trạng thái | Bề mặt | Cách thể hiện mới |
|---|---|---|
| Mọi Hạng vé hết | `purchase-bar` | Giữ vị trí và chiều cao, chỉ chữ "Hết vé". |
| Tạm ngừng bán, Ẩn, Bị khóa, Đã hủy, Đã kết thúc | Trang Sự kiện | `status-banner` ngay dưới `event-hero`, không lồng vào khối mực; câu theo EXP-cũ. |
| Không có ảnh hoặc ảnh lỗi | `event-hero` | Fallback của `duotone-image`; bố cục không đổi. |
| Sự kiện miễn phí | Trang Sự kiện → Checkout → Thành công | "Đăng ký" → cùng form Checkout, nút "Đăng ký" → Đơn Đã thanh toán ngay → Thành công `shown` có khoảnh khắc ăn mừng (trượt + rung); không qua thanh toán. |
| Không có mã truy cập | Trang Đơn | `empty-state` icon thư: "Mở đơn bằng link trong email xác nhận" + "Link trong email Tickee gửi cho bạn khi đặt vé có mã riêng để mở đơn này."; không chuyển sang đăng nhập. Đích: "Không tìm thấy Đơn này." (N11, § Hành vi đích). |
| Mã truy cập sai, Đơn không có | Trang Đơn | `empty-state` "Không tìm thấy Đơn này." + "Kiểm tra lại link trong email xác nhận."; máy quên mã truy cập đã nhớ của Đơn đó. |
| Chờ thanh toán | Trang Đơn | Từ trên xuống (như `order-payment`): tên Sự kiện → `payment-summary` (mực, số chanh) → `recipient-trust-block` → link "Chính sách hoàn vé" (`sheet`) → dòng chờ → "Thanh toán" (`button-ink`, ngoài khối mực) → "Tickee không giữ tiền của bạn". [key-checkout](mockups/key-checkout.html) P1. |
| Chờ lâu, Đang xác nhận, Chưa tạo được link, Mất mạng | Trang Đơn | Chờ lâu: `reassurance-line` "Nếu bạn đã chuyển, vé sẽ về trong vài phút — đừng chuyển lại." thay dòng chờ. Đang xác nhận: `countdown-chip` hiện "Đang xác nhận thanh toán", ẩn nút "Thanh toán". Chưa tạo được link: "Thử lại" (`button-secondary`) thay nút "Thanh toán". Mất mạng: dòng "Mất kết nối — vé vẫn được gửi qua email." |
| Hết hạn | Trang Đơn | `status-banner` warning "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" (`button-ink`) + "Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra email của bạn." |
| Thành công · đang có Vé (`data-tickets="shown"`) | Trang Đơn | `order-success-head` (khối mực như code: wordmark, icon tích, tên Sự kiện, `h1` "Vé của bạn đã sẵn sàng!", "Đã gửi Vé tới {email}") → mỗi Vé một `ticket-card` có `qr-plate`, thẻ đầu đè 30px lên đáy khối như code → "Mã QR vé chỉ hiện trên trang này một lần. Sau khi rời trang, hãy mở email gửi tới {email} để lấy mã." → Mã Đơn.<br>Máy chủ trả Vé kèm QR **đúng một lần** cho mỗi Đơn. **Vé đã nhận giữ trong state tới khi rời trang**: cập nhật realtime, quay lại tab, có mạng lại không làm mất thẻ.<br>`data-celebrate="true"` (trượt + rung) chỉ khi trang đang mở thấy Đơn chuyển Đã thanh toán, hoặc vừa sang từ "Gửi Đơn"/"Đăng ký" 0đ hay nút "Thanh toán". Khối đầu màn chỉ đổi token, không thanh chanh (§ Xung đột mock); [key-order-success](mockups/key-order-success.html) 1, 4 vẽ thẻ đúng dữ liệu. |
| Thành công · đã hiện trước (`data-tickets="email"`) | Trang Đơn | [key-order-success](mockups/key-order-success.html) 2. **Tải lại trang** hay mở lại link sau lần hiện đầu: không còn QR. `order-success-head` icon thư, `h1` "Mã QR vé đã gửi tới email của bạn" + "Mở email gửi tới {email} để lấy Mã QR vé khi vào cổng."; dưới khối: "Mã QR vé chỉ hiện trên trang này một lần, ngay sau khi thanh toán. Không thấy email? Kiểm tra hộp thư rác hoặc liên hệ {BTC}." Không trượt, không rung, không nút gửi lại (chưa có chức năng). |
| Thành công · chưa đọc được Vé (`data-tickets="pending"`) | Trang Đơn | [key-order-success](mockups/key-order-success.html) 3. `order-success-head` icon tích, `h1` "Vé của bạn đã sẵn sàng!" + "Đã gửi Vé tới {email}", rồi `status-banner` neutral "Vé của bạn đang được chuẩn bị. Tải lại trang sau ít phút." Lần tải sau mà Vé đã có và chưa hiện lần nào → `shown`. |
| Đã thanh toán, Sự kiện đã kết thúc | Trang Đơn | `order-success-head` không icon: tên Sự kiện + `h1` "Sự kiện đã kết thúc"; không Vé, không QR, không rung; cuối màn Mã Đơn. |
| Đã check-in | `/xem-ve` | `ticket-stamp` + badge (mock 3c tham chiếu, bỏ dòng cổng và người soát). |

Cả ba trạng thái Thành công và màn đã kết thúc: khối đầu màn có `aria-live="polite"`, `h1` nhận focus khi gắn vào trang (mount).

### Dashboard BTC

| Trạng thái | Cách thể hiện mới |
|---|---|
| Chưa có số liệu, lỗi tải, Đơn gần đây trống | `empty-state` với câu của code (mock 4b chỉ minh họa bố cục). |
| Số liệu real-time đổi | Đổi tại chỗ, không highlight `[ASSUMPTION]`. |
| Bị khóa, Đã hủy → Đã hoàn tay mọi Đơn | Banner danger (bát giác) → neutral (i tròn): đổi cả màu lẫn icon. |
| Tổng quan BTC · đang tải | skeleton: hàng KPI (ô Doanh thu rộng gấp đôi) + khối biểu đồ. Lỗi → `status-banner` danger "Chưa tải được số liệu" + "Thử lại". |
| Tổng quan BTC · BTC chưa có Đơn | Trống khi cả kỳ này lẫn kỳ trước không có Đơn Đã thanh toán và không có Đơn gần đây. Hàng KPI **vẫn hiện** với số 0 ("0đ", "0"), dòng so kỳ trước "Chưa có số liệu kỳ trước", "Tỉ lệ check-in" "—". Biểu đồ, Sự kiện bán chạy, Đơn gần đây thay bằng một `empty-state` "Chưa có số liệu bán vé." + "Khi có Đơn đầu tiên, doanh thu và biểu đồ sẽ hiện ở đây." + "Xem Sự kiện" (`button-secondary`). [key-btc-overview](mockups/key-btc-overview.html) 2. |
| Tổng quan BTC · khoảng đang chọn không bán | Biểu đồ toàn cột 0; "Sự kiện bán chạy": "Chưa có Sự kiện nào bán được Vé trong khoảng này."; "Đơn gần đây" trống: "Chưa có Đơn nào." |
| Đơn hàng BTC · trống / lọc không khớp | `empty-state` "Chưa có Đơn nào." + "Đơn mua vé của khách ở mọi Sự kiện sẽ hiện ở đây." + "Xem Sự kiện" / "Không có Đơn nào khớp bộ lọc." + "Bỏ lọc" (cả hai `button-secondary` như code). Lỗi → `status-banner` danger "Chưa tải được danh sách Đơn" + "Thử lại". [key-btc-orders](mockups/key-btc-orders.html) 4b, 4a. |
| Đơn hàng BTC · đang lọc, phân trang | Chip bật nền mực có tích; "Bỏ lọc" chỉ khi đang lọc; chân "Hiển thị 11–20 trong 128 Đơn", trang đang xem nền mực (tối: chanh); dưới `sm` "Trang k/N". Đang tải trang mới: trang cũ mờ (`aria-busy`). [key-btc-orders](mockups/key-btc-orders.html) 1, 3a, 3b, 5 (tối). |
| Tổng quan, Đơn hàng BTC · không phải Owner | `empty-state` của khung chỉ-Owner, câu theo code; không gọi API. Mục cũng ẩn khỏi điều hướng. |
| Tài khoản nhận tiền · chưa mở được tài khoản nhận tiền | Khối thông báo thay cho nút liên kết, theo trạng thái. Chưa có số điện thoại: "Nhập số điện thoại của BTC để mở tài khoản nhận tiền." + `input` "Số điện thoại" + "Lưu". Đang chờ mở: "Chưa mở được tài khoản nhận tiền. Thử lại sau ít phút." + "Thử lại" (`button-secondary`). Số cần Tickee kiểm tra: "Số điện thoại này cần được Tickee kiểm tra. Bạn có thể đổi số điện thoại khác của BTC, hoặc chờ Tickee xác nhận." + `input` "Đổi số điện thoại". Dưới ô số: "Số này cũng là số đăng nhập của bạn". |
| Tài khoản nhận tiền · chưa liên kết | Thẻ "Tài khoản nhận tiền": "BTC chưa liên kết tài khoản ngân hàng nào." + `button-primary` "Liên kết tài khoản ngân hàng". Không form key, không URL IPN, không khối "Cấu hình trên Tingee". |
| Tài khoản nhận tiền · đang liên kết | Cửa sổ liên kết ngân hàng mở; nút bận (bấm không tác dụng), trình đọc màn hình nghe "Đang liên kết tài khoản, hoàn tất trong cửa sổ ngân hàng."; cửa sổ đóng thì focus về nút. Xong → `toast` "Đã liên kết {ngân hàng} •••• {4 số cuối}." (không đọc được tài khoản vừa liên kết: "Đã liên kết tài khoản."). |
| Tài khoản nhận tiền · liên kết chưa xong | `status-banner` danger dưới nút + "Thử lại", câu theo nguyên nhân. Đóng cửa sổ, ngân hàng từ chối hoặc chưa xác nhận được tài khoản: "Liên kết chưa xong." Cửa sổ không tải được: "Chưa mở được cửa sổ liên kết. Kiểm tra kết nối rồi thử lại." Ngân hàng là VietinBank: "Chưa hỗ trợ VietinBank." Nhà cung cấp lỗi: "Chưa kết nối được dịch vụ thanh toán. Thử lại sau ít phút." Lỗi khác: "Chưa liên kết được tài khoản." |
| Tài khoản nhận tiền · đã liên kết | Mỗi tài khoản một thẻ, tài khoản mặc định xếp đầu: ô chữ tắt ngân hàng, tên ngân hàng, `status-badge` neutral "Mặc định" kèm "Đơn mới nhận tiền vào tài khoản này.", `status-badge` danger "Không nhận được tiền"; "•••• 1234 · CHỦ TÀI KHOẢN"; "Mã VA" + nút sao chép; "Đặt làm mặc định" (`button-secondary` sm), "Hủy liên kết". Cuối danh sách thẻ: `button-secondary` "Thêm tài khoản". Không có bộ lọc (ô tìm và chip lọc từ 3 tài khoản đã bỏ 29/12/2026): danh sách hiện đủ mọi tài khoản. Hủy liên kết: `dialog` "Hủy liên kết tài khoản này?" nêu hậu quả, các Sự kiện đang dùng tài khoản, "Tickee chỉ ngừng dùng tài khoản này, không xóa gì ở ngân hàng."; "Hủy liên kết" / "Giữ tài khoản"; không nhắc portal. |
| Cài đặt Sự kiện, Wizard bước 4 · tài khoản nhận tiền của Sự kiện | Mục "Tài khoản nhận tiền": radio "Mặc định của BTC ({ngân hàng} •••• {4 số cuối})" và từng tài khoản đang liên kết (ngân hàng, 4 số cuối, chủ tài khoản, Mã VA); "Đơn mới của Sự kiện này nhận tiền vào tài khoản bạn chọn. Đơn đã tạo không đổi."; "Lưu" hỏi lại mật khẩu → `toast` "Đã đổi tài khoản nhận tiền của Sự kiện." Chỉ Owner chọn được; danh sách chọn chỉ hiện khi BTC có từ hai tài khoản hoặc Sự kiện đã chọn riêng; ở Wizard chỉ khi có Hạng vé có phí. Từ 29/12/2026, khi merchant của BTC đã sẵn sàng mục luôn hiện với Owner và có nút liên kết ngân hàng ngay tại đây ("Liên kết tài khoản ngân hàng" khi chưa có tài khoản, "Thêm tài khoản" khi đã có); BTC chưa có hoặc mới có một tài khoản thì thay danh sách bằng một dòng: "BTC chưa liên kết tài khoản nhận tiền nào. Liên kết để bán Vé có phí." hoặc "Đơn của Sự kiện này nhận tiền vào {ngân hàng} •••• {4 số cuối}." Tài khoản đã chọn không còn liên kết → `status-banner` warning "Tài khoản đã chọn không còn liên kết. Sự kiện đang nhận tiền vào tài khoản mặc định." (FR-5). |
| Wizard · lỗi tại ô, các bước | Bấm "Tiếp" khi ô sai → ở lại bước, lỗi tại ô (viền + caption có icon); bước 1 chưa có bước xong; từ bước 2 `h1` là tên Sự kiện ([key-event-wizard](mockups/key-event-wizard.html) 1–5). |

### Quản trị Tingee

Kế thừa [EXP-cũ › State Patterns › Quản trị Tingee](../ux-tickee-2026-10-27/EXPERIENCE.md#state-patterns); khung ở § IA › Điều hướng dashboard, phần còn lại tiết chế. Mock: [key-admin](mockups/key-admin.html).

| Trạng thái | Cách thể hiện mới |
|---|---|
| Danh sách báo cáo | Card chứa `radio-filter` "Chờ xử lý / Tất cả" + `data-table`; trạng thái nhóm `status-badge` warning "Chờ xử lý" / neutral "Đã xử lý"; Sự kiện hay BTC bị khóa có badge danger "Bị khóa" dưới tên ([key-admin](mockups/key-admin.html) 1). |
| Danh sách báo cáo rỗng | `empty-state` trong card thay bảng: ô sunken 84px + icon cờ, "Chưa có báo cáo nào." + mô tả theo bộ lọc ("Chờ xử lý": "Báo cáo mới của Người mua sẽ hiện ở đây. Chọn “Tất cả” để xem cả nhóm đã xử lý."; "Tất cả": "Báo cáo của Người mua sẽ hiện ở đây."), **không nút** như code ([key-admin](mockups/key-admin.html) 4). |
| Xác nhận Khóa; xác nhận Hủy Sự kiện đang bị khóa (Story 7.5) | `ConfirmDialog` trên scrim: hậu quả, Textarea "Lý do" có bộ đếm, focus đầu ở trường đầu; nút xác nhận `button-destructive` tắt (`opacity .4`) tới khi lý do hợp lệ (riêng Hủy Sự kiện: thêm điều kiện số liệu xem trước đã tải), footer xếp dọc ([key-admin](mockups/key-admin.html) 2a, 2b). |
| Chi tiết báo cáo | Thẻ "Xử lý báo cáo" + hai `key-value-card` (Sự kiện, BTC) + bảng "Báo cáo", "Nhật ký khóa"; đối tượng đã khóa có "Mở khóa …" (`button-secondary`) ([key-admin](mockups/key-admin.html) 3). |
| Chế độ tối | Chỉ restyle theo DESIGN: topbar mực tối, vạch tab chanh, "Mở lại" là `button-primary` chanh tối, vòng focus theo § `focus-ring` ([key-admin](mockups/key-admin.html) 5; bản `button-ink` sáng của mock: § Xung đột mock). |

### Soát vé

| Trạng thái | Cách thể hiện mới |
|---|---|
| Xin quyền camera, bị từ chối, hết quyền | Nền mực, chữ `{colors.ink-foreground}`; câu chữ và nút kế thừa. |
| Đang quét | Khung ngắm viền chanh, ngoài khung phủ `{colors.scan-aim-dim}`; "Đã check-in k/N" ở đỉnh ([key-checkin](mockups/key-checkin.html) 1). |
| Mất mạng | `offline-banner`; khung ngắm "Camera tạm dừng · tự thử lại". |
| Kết quả | Bảng ở § Check-in tại cổng ([key-checkin](mockups/key-checkin.html) 2–5). |

## Interaction Primitives

Kế thừa [EXP-cũ › Interaction Primitives](../ux-tickee-2026-10-27/EXPERIENCE.md#interaction-primitives): chạm để hành động, không hover-only; một hành động chính trong vùng ngón cái; thanh mua dính đáy; không reload để biết kết quả; redirect toàn trang sang Tingee; Web Share API + fallback sao chép kèm toast (chỉ "Chia sẻ" Sự kiện, không còn chia sẻ Vé); rung chỉ ở khoảnh khắc Thành công `shown`; âm thanh chỉ trên Màn quét; danh sách Cấm.

Delta:
- **Phản hồi nhấn** (`scale(.98)`, hover sẫm khoảng 8%) thuần hình, không thay spinner hay khóa bấm lặp.
- **Sticker nghiêng** (tem, thẻ mini landing, chip) tĩnh, không tương tác; chỉ ở Người mua và Landing, không ở Trang Đơn và Checkout `[ASSUMPTION]`, không bao giờ trong Dashboard.
- **Khối mực không bấm được nguyên khối**; chỉ nút và link bên trong.
- **Đảo màu ở chế độ tối** không đổi vị trí, kích thước, nhãn.
- **Bổ sung danh sách Cấm** (cho phần dựng mới): vuốt giữa các Vé; kéo-để-đóng `sheet`; parallax; animation lặp mới; đếm số chạy. Chuyển động Landing đang có trong code **không** thuộc danh sách này (§ Ràng buộc triển khai, Q9).

**Chuyển động** (thời lượng theo DESIGN › Chuyển động, đều `[ASSUMPTION]`): hover/nhấn 120–150ms; `sheet`/`dialog` 200–250ms; `toast` 200ms; `tabs` ≤ 150ms; `scan-result-overlay` hiện ngay (giữ fade 150ms hiện có). Giữ như code: `ticket-rise` 560ms (A8), tooltip biểu đồ, chu kỳ `product-demo`, animation Landing (Q9). `prefers-reduced-motion: reduce` tắt mọi animation và transition: kết quả quét hiện tức thì, Vé không trượt, không rung, `product-demo` không tự chuyển.

## Accessibility Floor

Kế thừa [EXP-cũ › Accessibility Floor](../ux-tickee-2026-10-27/EXPERIENCE.md#accessibility-floor): WCAG 2.2 AA; vùng chạm ≥ 24×24px; các thông báo cho trình đọc màn hình; ngoại lệ thời gian của Giữ chỗ; ô mật khẩu; form; thu phóng 200% và 320px; `lang="vi"`. Tương phản ở DESIGN › Colors.

Delta:
- **Vòng focus** 3px lệch 3px, màu theo `data-surface` (§ `focus-ring`). Không bị thanh dính che (2.4.11): `scroll-padding-bottom` = `{spacing.purchase-bar}` + `{spacing.block-inset-mobile}` + safe-area (Người mua); `{spacing.tab-bar-height}` + safe-area (Dashboard).
- **Chanh không bao giờ là chỉ báo duy nhất trên nền sáng**: mục chọn có chữ đậm + `aria-current`; cột biểu đồ có mép mực; nút chanh nhận diện bằng nhãn.
- **Soát vé không chỉ dựa vào màu**: kênh liếc chính là **độ sáng + sọc + hình icon 128px**, cộng tiêu đề `{typography.scan-result}` và âm thanh (bíp nhẹ / cảnh báo); màu là kênh phụ. "Cho vào" sáng trơn, "dừng lại" đỏ tối có sọc 45°: cách nhau về độ sáng, kể cả khi mô phỏng mù màu (tỉ lệ ở DESIGN › Colors; bộ cũ chỉ 1.03–1.49). "Đã check-in" và "Vé không hợp lệ" cùng hình "dừng lại", tách nhau bằng tiêu đề và dòng dưới. Rung trên Màn quét chưa quyết (EXP-cũ OQ #15).
- **Tiêu đề trộn đậm–mảnh** là một heading, phần chữ mảnh là `<span>` bên trong; không `overflow: hidden` để dấu tiếng Việt không bị cắt.
- **`aria-hidden`**: halftone, lớp duotone, tem (khi badge đã nói), sticker, minh họa landing, lỗ bấm và răng cưa vé. **Ngoài thứ tự Tab**: `tag`, `event-card` ví dụ của Landing.
- **Vùng chạm**: `{spacing.stepper-button}`, `{spacing.control-height}`, `{spacing.control-height-sm}` (40, nút sm, nút trang, "Mỗi trang"), `{spacing.control-height-toolbar}` (44, hàng công cụ danh sách Đơn), `{spacing.icon-button}`, `{spacing.nav-item-height}`, đều ≥ 24px; `filter-chip` 44px dưới `md`.
- **Vòng focus không đè nhau**: chip với chip, nút trang với nút trang cách ≥ 8px, vì vòng ra ngoài 6px (lệch 3 + dày 3); code đang `gap-1` (4px) nên vòng của nút đang focus đè lên nút bên cạnh ([key-btc-orders](mockups/key-btc-orders.html) 2a, 2b). Chỉ đổi khoảng cách, không đổi thứ tự Tab.

## Niềm tin khi thanh toán

Kế thừa nguyên [EXP-cũ › Niềm tin khi thanh toán](../ux-tickee-2026-10-27/EXPERIENCE.md#niềm-tin-khi-thanh-toán): bảy tín hiệu và thứ tự trên màn. Các tín hiệu này nằm ở Trang Đơn chờ thanh toán, không ở Checkout ([key-checkout](mockups/key-checkout.html) P1). Delta:
- Số tiền chanh `{typography.figure-lg}` trên khối mực là phần nổi nhất, nhưng tín hiệu chính vẫn là `recipient-trust-block` ngay dưới. `recipient-trust-block`, "Tiền chuyển thẳng cho…" và "Tickee không giữ tiền của bạn" phải thấy được mà không cần cuộn trên màn 375×667.
- Đồng hồ bình tĩnh: "coral" của EXP-cũ nay là `countdown-chip` chanh trên mực; vẫn không đỏ, không nhấp nháy.

## Check-in tại cổng

Kế thừa [EXP-cũ › Check-in tại cổng](../ux-tickee-2026-10-27/EXPERIENCE.md#check-in-tại-cổng). Delta: ánh xạ bốn kết quả API (`ScanOutcome`) sang giao diện mới. Tone giữ như `ScanTone` của code; chỉ lớp trình bày theo `data-tone` đổi. Kênh liếc: § Accessibility Floor.

| Kết quả | Component | Nền | Tiêu đề / dòng dưới | Icon | Âm | Đóng |
|---|---|---|---|---|---|---|
| `OK` (`success`) | `scan-result-valid` | `{colors.scan-valid}` sáng trơn, chữ `{colors.scan-foreground}` | "Thành công" / "{tên} · Vé k/N · {Hạng vé}" | tích tròn | bíp nhẹ | tự đóng 1500ms |
| `RECENT` (`neutral`) | `scan-result-overlay` trung tính `[ASSUMPTION]` (N2) | `{colors.ink-foreground}`, chữ `{colors.ink}` | "Bạn vừa check-in Vé này" | i tròn | im lặng | tự đóng 1500ms |
| `ALREADY` (`danger`) | `scan-result-used` = hình `scan-result-invalid` | **đỏ** `{colors.scan-invalid}` + sọc `{colors.scan-stripe}`, chữ `{colors.on-scan-invalid}` | "Đã check-in" / "lúc HH:MM · bởi {người}" | X trong bát giác | cảnh báo | chạm |
| `INVALID` (`danger`) | `scan-result-invalid` | **đỏ** `{colors.scan-invalid}` + sọc `{colors.scan-stripe}`, chữ `{colors.on-scan-invalid}` | "Vé không hợp lệ" / lý do | X trong bát giác | cảnh báo | chạm |

- Nhịp giữ nguyên: `OK`, `RECENT` tự đóng; `ALREADY`, `INVALID` bắt chạm, nút "Chạm để quét tiếp" focus sẵn.
- **Đã chốt (15/12/2026)**: `ALREADY` báo **đỏ** như code (`ScanTone` `danger`, e2e "đỏ: 'Đã check-in…'") và PRD FR-27/28. Hổ phách và đồng hồ trong tam giác cho `ALREADY` là Q1: đề xuất đổi PRD, không dựng.
- Nút "Chạm để quét tiếp" trên lớp phủ đỏ: chữ và viền `{colors.on-scan-invalid}`, vòng focus `{colors.focus-on-ink}`.

## Key Flows

Kế thừa [EXP-cũ › Key Flows](../ux-tickee-2026-10-27/EXPERIENCE.md#key-flows): nhân vật, bước, cao trào, nhánh lỗi; dưới đây là tóm tắt và **Delta giao diện**. Riêng Flow 1 viết lại đầy đủ ở đây theo hành vi 01/12 và **thay** Flow 1 của EXP-cũ (bản đó còn bước đăng nhập, "Chia sẻ Vé", Vé của tôi).

### Flow 1 — Minh mua Vé giải Pickleball qua link (UJ-1)

Mock 2a–2c (Trang Sự kiện); 3a, 3b chỉ tham chiếu hình `ticket-card` (khung "Vé của tôi" của mock không dựng). Màn chính: [key-checkout](mockups/key-checkout.html) (bước 3–6: Checkout C1–C3, Trang Đơn chờ thanh toán P1), [key-order-success](mockups/key-order-success.html) (bước 7–8). Minh mở link CLB ABC trong nhóm Zalo trên điện thoại, mua cho mình và bạn đánh đôi.

1. Chạm link → Trang Sự kiện. Không bước nào đòi đăng nhập.
2. Chọn 1 "Đơn nam" (Còn 12 vé) + 1 "Đôi nam"; `purchase-bar` cập nhật tổng.
3. "Mua" → thẳng Checkout, giữ đúng lựa chọn; "Sửa lựa chọn" đưa về Trang Sự kiện với lựa chọn đó.
4. Checkout: Họ tên, SĐT, Email (nơi nhận Vé và Mã QR vé), Giới tính, Tuổi, rồi câu hỏi "Trình độ" của BTC; dòng "Thông tin trong form sẽ được chia sẻ cho CLB ABC." → "Gửi Đơn".
5. Trang Đơn (`/orders/{code}?k=…`, máy này nhớ mã truy cập): số tiền, "Giữ chỗ còn 14:59", Mã Đơn; ngay dưới "Tiền chuyển thẳng cho CLB ABC…".
6. "Thanh toán" → trang Tingee, trả tiền → Tingee đưa về Trang Đơn kèm mã truy cập; trang kiểm tra trạng thái ngay.
7. **Cao trào — Mã QR vé hiện một lần:** Trang Đơn tự chuyển "Thành công": "Vé của bạn đã sẵn sàng!", "Đã gửi Vé tới {email}", hai thẻ Vé có Mã QR vé trượt lên, máy rung nhẹ. Dưới thẻ: "Mã QR vé chỉ hiện trên trang này một lần. Sau khi rời trang, hãy mở email gửi tới {email} để lấy mã." Thẻ ở lại tới khi Minh rời trang.
8. **Lối dự phòng — email:** email "Vé của bạn · {Sự kiện}" đến cùng lúc, mỗi Vé một ảnh QR nhúng, không link. Tải lại hay mở lại Trang Đơn sau đó chỉ còn "Mã QR vé đã gửi tới email của bạn" + "Mở email gửi tới {email} để lấy Mã QR vé khi vào cổng." Cả hai Vé nằm trong email của Minh; Minh gửi ảnh Mã QR vé thứ hai cho bạn đánh đôi (FR-22, J3).

Nhánh lỗi (thay nhánh lỗi Flow 1 của EXP-cũ):
- Hết 15 phút chưa trả → đồng hồ về 0 "Đang xác nhận thanh toán"; máy chủ báo hết hạn → "Hết thời gian giữ chỗ. Chỗ đã được trả lại." + "Mua lại" + "Nếu bạn đã chuyển tiền, đừng chuyển lại — kiểm tra email của bạn." (FR-14).
- Trả rồi chưa thấy xác nhận → `reassurance-line`; mất mạng → "Mất kết nối — vé vẫn được gửi qua email."
- Tingee báo số tiền khác Đơn → không phát Vé; Trang Đơn "BTC đang kiểm tra thanh toán" + liên hệ BTC (FR-21).
- Chưa tạo được link thanh toán → "Thử lại" cho cùng Đơn (FR-16).
- Gửi Đơn khi "Đôi nam" vừa hết → `toast` "Hạng vé Đôi nam vừa hết. Bạn chọn lại nhé." rồi về Trang Sự kiện, giữ "Đơn nam" (FR-13).
- Gửi Đơn lỗi mạng → "Chưa gửi được Đơn. Kiểm tra kết nối rồi thử lại." + "Thử lại"; không tạo Đơn trùng.
- Email đang có Đơn chờ cho Sự kiện này → máy còn nhớ mã truy cập thì mở lại Trang Đơn đó; không thì báo "Email này đang có một Đơn chờ thanh toán…".
- Đã trả mà Vé chưa đọc được → `pending`: "Vé của bạn đang được chuẩn bị. Tải lại trang sau ít phút."
- Mở Trang Đơn trên máy khác không có mã → "Mở đơn bằng link trong email xác nhận"; đích là "Không tìm thấy Đơn này." (N11).
- Mất email là mất Mã QR vé: web không còn chỗ xem lại, chưa có gửi lại email Vé (spec 01/12 › Design Notes). Ở cổng, CTV tra tay theo SĐT hoặc email (`manual-lookup`, Flow 3).

**Delta giao diện**: hero mực, ảnh duotone, hàng BTC trong hero cho Minh thấy ngay ai bán (bước 1). Thẻ đang chọn viền 2px, hạng hết nét đứt; thanh mua nổi đáy, tối thì thành khối chanh (bước 2). Checkout một cột: tên Sự kiện dòng muted trên "Tóm tắt Đơn", thẻ sáng "Vé đã chọn", lỗi tại trường có icon; khối mực duy nhất là thanh mua giữ tổng và "Gửi Đơn" (bước 4). Trang Đơn: số tiền chanh to trên mực, người nhận ngay dưới, "Thanh toán" là nút mực ngoài khối (bước 5). Ở cao trào, khối mực đầu màn giữ như code (wordmark, tích chanh, "Vé của bạn đã sẵn sàng!"), vé đầu đè 30px lên khối; mỗi Vé có cuống mực, lỗ bấm, răng cưa như vé thật; QR luôn trắng; trượt như code (bước 7). Màn `email` là cùng khối mực với icon thư, yên tĩnh, không ăn mừng (bước 8).

### Flow 2 — Anh Tuấn mở bán giải Pickleball đầu tiên (UJ-2)

[Bản đầy đủ](../ux-tickee-2026-10-27/EXPERIENCE.md#flow-2--anh-tuấn-mở-bán-giải-pickleball-đầu-tiên-uj-2). Mock 1 (CTA "Đăng ký Closed Beta" chỉ tham chiếu hình), 4a–4c. Anh Tuấn, chủ nhiệm CLB ABC, trước đây thu tiền bằng Google Forms rồi dò sao kê; mở Tickee từ link giới thiệu của Tingee, trên laptop.

1. Landing → "Bắt đầu bán vé" → form đăng ký; Tài khoản Tickee và BTC tạo cùng lúc, anh là Owner.
2. Dashboard có banner danger "Chưa liên kết tài khoản nhận tiền" · "Liên kết tài khoản nhận tiền để bán Vé có phí." → "Liên kết ngay" → **Tài khoản nhận tiền**. Số điện thoại lúc đăng ký đã mở sẵn tài khoản nhận tiền cho BTC. Anh bấm "Liên kết tài khoản ngân hàng" và hoàn tất trong cửa sổ liên kết ngân hàng (của nhà cung cấp, ngoài Tickee); cửa sổ đóng → `toast` "Đã liên kết {ngân hàng} •••• {4 số cuối}.", thẻ tài khoản CLB hiện với "Mặc định" và "Đơn mới nhận tiền vào tài khoản này.", banner biến mất không cần tải lại. Không nhập key, không sao chép URL IPN, không vào portal Tingee, không chờ duyệt Closed Beta (PR #134).
3. "Tạo Sự kiện" → wizard: Thông tin → Hạng vé ("Đơn nam" 300.000đ, "Đôi nam") → Form mua ("Trình độ") → Xem trước & mở bán. Màn chính: [key-event-wizard](mockups/key-event-wizard.html) (1 Thông tin có lỗi tại ô, 2 Hạng vé, 3 Form mua, 4 điện thoại "Bước 2/4", 5 tối).
4. "Mở bán" → "Sao chép link" → dán vào Zalo, Facebook.
5. Mở Tổng quan Sự kiện trên điện thoại.
6. **Cao trào:** Đơn đầu tiên được thanh toán; ô Doanh thu nhảy lên 300.000đ, tên Người mua hiện đầu "Đơn gần đây", không reload. Anh không phải dò sao kê.
7. Những ngày sau: theo dõi doanh thu, Vé theo Hạng vé, CSV hoặc Google Sheets.

Nhánh lỗi: kế thừa EXP-cũ, trừ nhánh "BTC chưa được duyệt Closed Beta" và nhánh "Token dưới ngưỡng" (đã gỡ; BTC không thấy Token). Dịch vụ thanh toán bị ngắt khi đang bán → banner theo cấp (§ Hành vi đích), Sự kiện bị ảnh hưởng "Tạm ngừng bán". Liên kết thất bại ở bước 2 (đóng cửa sổ giữa chừng, ngân hàng từ chối, VietinBank, nhà cung cấp lỗi) → `status-banner` danger tại chỗ + "Thử lại" (câu ở State Patterns › Dashboard BTC); banner "Chưa liên kết tài khoản nhận tiền" còn; anh vẫn tạo được Sự kiện nháp, nhưng nút "Mở bán" ở bước 4 bị tắt với Sự kiện có phí. Tài khoản nhận tiền của BTC chưa mở được lúc đăng ký → khối "Chưa mở được tài khoản nhận tiền. Thử lại sau ít phút." + "Thử lại" thay cho nút liên kết.

**Delta giao diện**: Landing xen sáng–mực, khép bằng khối chanh; CTA theo tài khoản (bước 1). Tài khoản nhận tiền tiết chế: "Liên kết tài khoản ngân hàng" là `button-primary` chanh, "Thêm tài khoản" là `button-secondary`; cửa sổ liên kết ngân hàng không restyle, chỉ nhận màu nút từ `--primary`, nên sau re-token sẽ thành chanh (N13) (bước 2). Wizard ([key-event-wizard](mockups/key-event-wizard.html)): bước hiện tại vòng mực số chanh (tối: vòng chanh số mực), bước xong vòng nền `success-bg` có tích, dưới `md` chỉ một dòng "Bước 2/4 · Hạng vé"; "Tiếp", "Thêm Hạng vé", "Thêm câu hỏi" là `button-primary` chanh; ô ảnh bìa hiện ảnh gốc, không duotone; xem trước Form mua chỉ đọc (bước 3). Trên điện thoại: topbar mực, `bottom-tab-bar` mực; `stat-card-revenue` là khối mực duy nhất trong nội dung, chỗ mắt dừng đầu tiên; Đơn mới không highlight (bước 5–6).

Tổng quan BTC và Đơn hàng BTC **chưa gắn vào bước nào** của Flow 2 hay Flow 4: spec và code chỉ cho biết bề mặt có gì, không cho biết anh Tuấn mở khi nào và để làm gì. Xem J1, J2.

### Flow 3 — Lan soát vé ở cổng (UJ-3)

[Bản đầy đủ](../ux-tickee-2026-10-27/EXPERIENCE.md#flow-3--lan-soát-vé-ở-cổng-uj-3). Màn chính: [key-checkin](mockups/key-checkin.html) (bước 3–6). Lan, sinh viên được CLB ABC nhờ soát vé, đứng cổng ngoài trời, chỉ có điện thoại.

1. Tối hôm trước anh Tuấn tạo `clbabc.lan`, gán quyền Soát vé, nhắn riêng tên đăng nhập và mật khẩu (không còn bước Owner nhập mật khẩu và tích ô "Tôi đã báo người dùng tài khoản…" — 11/12).
2. Lan đăng nhập → thẳng Màn quét → "Bật camera" → cho phép.
3. Quét: phủ xanh "Thành công · Minh · Vé 2/2 · Đôi nam", 1,5 giây tự về quét.
4. Ảnh chụp Vé đã dùng → phủ đỏ "Đã check-in · lúc 07:42 · bởi Hùng" + âm thanh; Lan chạm để đóng.
5. Khách không mở được Vé → "Tra tay", gõ SĐT → "Check-in".
6. **Cao trào:** khách qua liên tục; mỗi lượt Lan chỉ liếc: xanh thì cho vào, đỏ thì dừng lại (PRD UJ-3), không chạm giữa hai khách hợp lệ. Anh Tuấn thấy số check-in tăng real-time.
7. Sự kiện kết thúc → "Bạn không còn quyền soát vé cho Sự kiện này."

**Delta giao diện**: cả ca trên nền mực bất kể điện thoại để sáng hay tối; khung ngắm viền chanh. Bước 3 và 6: "xanh" là nền sáng trơn + tích tròn 128px, "đỏ" là nền đỏ tối có sọc + X bát giác 128px, nên CTV mù màu đỏ-lục vẫn liếc được bằng độ sáng và hoa văn. Bước 4: "Đã check-in" cùng hình đỏ với "Vé không hợp lệ", tiêu đề và dòng giờ, người quét cho Lan biết "vé đã vào"; cả hai bắt chạm và có âm cảnh báo. Bước 5: Tra tay là `sheet` tối (tự mang `data-theme="dark"` vì portal), ô tìm tự focus, "Check-in" là nút chanh.

### Flow 4 — Anh Tuấn hủy giải Pickleball (FR-33, Should)

[Bản đầy đủ](../ux-tickee-2026-10-27/EXPERIENCE.md#flow-4--anh-tuấn-hủy-giải-pickleball-fr-33-should). Sân hỏng mái ba ngày trước giải; anh phải hủy giải đã bán 48 Vé, trên laptop.

1. Sự kiện › Cài đặt → "Hủy Sự kiện".
2. `dialog` nêu hậu quả (48 Vé vô hiệu, email 48 Người mua, tự hoàn tiền); gõ tên Sự kiện `[ASSUMPTION]`; xác nhận.
3. Ngừng bán, email Người mua; Trang Sự kiện có banner "Sự kiện đã hủy".
4. Tổng quan: "Sự kiện đã hủy · 48 Đơn cần hoàn tiền" + "Xuất danh sách hoàn tiền"; anh xuất CSV, hoàn tiền từ app ngân hàng.
5. Đánh dấu từng Đơn "Đã hoàn tay"; bộ đếm giảm dần.
6. **Cao trào:** Đơn cuối được đánh dấu, banner chuyển neutral "Đã hoàn tay mọi Đơn."

**Delta giao diện**: `dialog` (`ConfirmDialog`) trên `{colors.scrim}`, bo `{rounded.2xl}`, nút `button-destructive`; focus ban đầu ở ô gõ tên Sự kiện, trường đầu tiên của hộp ([`dialog`](#dialog)) (bước 2). Banner nằm dưới hero mực, không lồng vào khối (bước 3). Ở cao trào banner đổi cả màu lẫn icon, nhận ra không cần phân biệt màu.

## Inspiration & Anti-patterns

Kế thừa [EXP-cũ › Inspiration & Anti-patterns](../ux-tickee-2026-10-27/EXPERIENCE.md#inspiration--anti-patterns). Cập nhật:
- **Lấy thêm từ weeztix.com** ([reference-weeztix.md](.working/reference-weeztix.md)): khối màu rực, display đậm cỡ lớn, pill, phẳng không bóng. Chỉ là hình ảnh; không lấy hành vi mới.
- **Không lấy**: pastel làm nền thẻ ([Bento sạch](.working/direction-bento.html) đã loại); poster tràn viền, tiêu đề cắt mép làm mất dấu tiếng Việt ([Poster gig](.working/direction-poster.html) đã loại).
- **Đổi lý do** "không nhuộm nền theo ảnh cover": nay ảnh bị ép duotone để mọi BTC đồng bộ và chữ luôn đạt tương phản. **Đã đổi lại (Mason, 29/12/2026): ảnh Sự kiện hiện màu gốc ở Trang Sự kiện và thẻ Sự kiện Dashboard; không đặt chữ lên ảnh nên tương phản không bị ảnh hưởng.**
- **Giữ**: một màu thương hiệu (chanh); không trang khám phá, không carousel Sự kiện, không bong bóng chat; Trang Sự kiện dưới 2 giây trên 4G (duotone là CSS, không tải thêm ảnh).

## Responsive & Platform

Kế thừa [EXP-cũ › Responsive & Platform](../ux-tickee-2026-10-27/EXPERIENCE.md#responsive--platform). Cập nhật theo DESIGN › Layout & Spacing:

| Bề mặt | < `md` | `md`–`lg` | ≥ `lg` |
|---|---|---|---|
| Trang Sự kiện | Một cột, lề `{spacing.gutter-mobile}`; hero và thanh mua cách mép `{spacing.block-inset-mobile}`; tiêu đề `{typography.display-sm}` | Cột giữa `{spacing.content-max-buyer}`, thanh nổi đáy (kế thừa `[ASSUMPTION]`) | Lưới `1fr` + `{spacing.buy-panel-width}`; panel "Chọn vé" dính, thanh mua tĩnh trong panel; tiêu đề `{typography.display-sm}`, lên `{typography.display}` từ `xl` (1280; cột chữ ở 1024 quá hẹp cho 64px, spec 12.4 Quyết định 3) |
| Checkout, Trang Đơn, `/xem-ve` | Một cột | Cột giữa `{spacing.content-max-buyer}` | Như `md` |
| Dashboard, Quản trị | Topbar `{spacing.topbar-height}`; `bottom-tab-bar` (chỉ Dashboard BTC); bảng thành thẻ; chip lọc 44px cuộn ngang; phân trang "Trang 2/7" dưới `sm`; `h1` page-heading cỡ `{typography.h2}`; `wizard-stepper` một dòng; `dialog` giữa màn như code (Q14); KPI Tổng quan BTC hàng 1 hai cột (Doanh thu chiếm cả hàng), hàng 2 một cột dưới `sm`, ba cột từ `sm` | Sidebar thu icon (kế thừa `[ASSUMPTION]`) | Sidebar `{spacing.sidebar-width}`; KPI theo lưới của code (Tổng quan BTC: hàng 1 ≈ `2fr 1fr 1fr`, hàng 2 ba ô; Tổng quan Sự kiện ba cột) |
| Màn quét | Toàn màn, dọc, mực | Như điện thoại | Như điện thoại |
| Landing | 1–2 cột, CTA xếp chồng | 2 cột | 4 cột, `{spacing.grid-gap-wide}`, khung `{spacing.content-max-landing}` |

Nền tảng: kế thừa (`getUserMedia` trên HTTPS, Vibration API, redirect giống nhau mọi thiết bị, OG preview, safe-area). Mã truy cập Đơn nhớ trong `localStorage` (`tickee:order-access`, 20 Đơn gần nhất); trình duyệt chặn storage thì chỉ nhớ trong tab. Delta: `meta theme-color` theo `page`/`page-dark`, Màn quét theo `{colors.ink}` `[ASSUMPTION]` (chưa dựng: spec 12.6 giữ `theme-color` theo theme của app ở cả Màn quét, 12.14-c kiểm như code); font qua `next/font` (`vietnamese`, `display: swap`) không chặn hiển thị; favicon theo `prefers-color-scheme` của hệ thống, không theo nút trong app.

## Open items

**Đã đóng 15/12** (quyết định đã nằm trong thân bài; lịch sử ở [.memlog.md](.memlog.md) và [validation-report.md](validation-report.md)): A1, A3, A7, A13; N1, N3, N4, N6, N10, N12; Q2, Q3, Q4, Q5, Q6, Q8, Q11.

### [ASSUMPTION]

- **A2.** `RECENT` dùng lớp phủ `{colors.ink-foreground}` chữ `{colors.ink}`, icon i tròn 128px, đúng như [key-checkin](mockups/key-checkin.html) khung 5 vẽ; vẫn là giả định (N2 còn mở).
- **A4.** `(checkin)` đặt `data-theme="dark"` cục bộ; `theme-color` Màn quét là `{colors.ink}`.
- **A5.** `ticket-stamp` `aria-hidden` khi badge đã nói trạng thái.
- **A6.** Ô chọn ảnh hiện ảnh gốc; chỉ trang công khai hiện duotone (§ `duotone-image`).
- **A8.** Thời lượng chuyển động mới; skeleton đứng yên khi giảm chuyển động; đổi theme không hiệu ứng. Đề xuất rút `ticket-rise` từ 560ms xuống ≤ 300ms: **chờ người dùng duyệt**, tới đó giữ như code.
- **A9.** KPI đổi giá trị không nhấp nháy, không đếm chạy; Đơn mới không highlight.
- **A10.** Trang Đơn và Checkout không có sticker nghiêng hay tag, để trang không giống quảng cáo.
- **A11.** Phần chữ mảnh trong tên Sự kiện chỉ khi tên có " — ".
- **A12.** `landing-header` dính hay không giữ như code; marquee chạy vòng và hiện dần khi cuộn giữ như code tới khi chốt Q9.
- **A14.** Cỡ tiêu đề kết quả quét 40px, co giãn theo `clamp(32px, 10vw, 40px)`, `hyphens: none`, `overflow-wrap: normal` để "check-in" không gãy; `scan-aim-dim` đen 28% theo code.
- Kế thừa EXP-cũ: sidebar thu icon ở `md`–`lg`; cột giữa Người mua ở `md`; "Hủy Sự kiện" gõ tên; `reassurance-line` ~2 phút.

### [NOTE FOR UX] — DESIGN chưa khớp hành vi

- **N2.** Thiếu lớp phủ cho `RECENT` ("Bạn vừa check-in Vé này"); đề xuất thêm `scan-result-recent`.
- **N5.** Ví dụ tone `status-badge` trong DESIGN có thể khác code; code thắng. Tone `accent` ("Đang diễn ra") chưa có trạng thái nào dùng.
- **N7.** `event-card` Dashboard: ảnh duotone (có chanh) trên bề mặt tiết chế. **Đã chốt (Mason, 29/12/2026): không duotone, thẻ hiện ảnh gốc.**
- **N8.** Tay nắm `sheet` chỉ trang trí.
- **N9.** Giờ trên badge "Đã check-in" chỉ khi `/xem-ve` có dữ liệu; "Cổng chính · Lan soát" không có dữ liệu.
- **N11.** Câu `empty-state` của Trang Đơn không có mã ("Mở đơn bằng link trong email xác nhận") hứa một link không có: email Vé không có link nào, không có email xác nhận lúc đặt, và email "BTC đã hủy Đơn" dẫn tới Trang Đơn **không kèm** mã truy cập nên mở ra đúng màn này. Câu giữ như code; cần người dùng quyết câu hoặc luồng. *(26/12/2026: AD-39 chốt mọi link tới Trang Đơn trong email phải kèm mã truy cập, nên link không mã của email "BTC đã hủy Đơn" là lỗi code, chưa sửa. Câu hiện khi không có mã đã có đích ở PRD FR-3: thiếu hay sai mã đều báo "Không tìm thấy Đơn này."; code chưa theo, § Hành vi đích.)*
- **N13.** Cửa sổ liên kết ngân hàng nhận màu nút từ biến `--primary` qua `readPrimaryColor()` (`lib/organizer/bank-link-sdk.ts`). DESIGN map `--primary` sang `{colors.brand}` (tối `{colors.brand-dark}`), nên sau re-token cửa sổ liên kết ngân hàng có nút chanh; chưa biết nhà cung cấp đặt chữ màu gì trên nền đó (chữ trắng trên chanh không đạt AA). Màu dự phòng trong code vẫn là coral cũ `#FF4D6A` (`FALLBACK_PRIMARY_COLOR`); đổi nó là đổi giá trị trả về của `lib/`, ngoài Ràng buộc triển khai. Lượt này giữ như code; cần người dùng quyết (thử trên UAT, hoặc truyền màu khác).
- **N14. Đã xử lý 29/12/2026** (`spec-xem-truoc-form-mua-nam-truong-chi-de-xem.md`): bản xem trước và danh sách "Trường mặc định" hiện đủ Họ tên, SĐT, Email, Giới tính, Tuổi như Checkout; phần xem trước chỉ để xem (không nhận chuột). Ghi chú cũ, trước khi xử lý: bản xem trước Form mua của wizard (`PURCHASE_FORM_DEFAULT_FIELDS`, `components/tickee/purchase-form-preview.tsx`) vẫn ghi ba trường mặc định của mô hình có đăng nhập: "Tên", "Số điện thoại · Chỉ hỏi nếu tài khoản chưa có", "Email · Tự điền từ tài khoản, không sửa được"; trong khi Checkout từ 01/12 hỏi Họ tên, SĐT, Email, Giới tính, Tuổi, không đăng nhập. BTC xem trước thấy sai form mà Người mua sẽ điền ([key-event-wizard](mockups/key-event-wizard.html) khung 3). Sửa là đổi chuỗi và danh sách trường trong code, ngoài Ràng buộc triển khai; lượt này restyle như code, không sửa chữ. *(26/12/2026: PRD FR-9 chốt năm trường mặc định Họ tên, SĐT, Email, Giới tính, Tuổi; bản xem trước phải theo.)*
- **N15.** `app/manifest.ts` (`background_color`, `theme_color`) vẫn mang `#1C1416`, màu stage của bộ "Rạp tối"; spine chưa nhắc tới manifest (chỉ có `meta theme-color` theo `page`/`page-dark`). Story 12.1 giữ như code. Đề xuất `{colors.ink}` `#111209` cho cả hai, khớp `apple-icon` nền mực; cần người dùng quyết.
- **N16.** `needs-action-row` (DESIGN › Dashboard BTC) ghi "badge warning" cho loại mục Cần xử lý, nhưng code trả tone `danger` cho mọi loại mục (`reviewTypeBadge`, `lib/reporting/review-queue.ts`). Đổi tone là đổi giá trị trả về của `lib/`, ngoài Ràng buộc triển khai; Story 12.10 giữ `danger` như code. Cần người dùng quyết: giữ `danger`, hay đổi sang `warning` (sửa `lib/` và test).

### Hành trình cần người dùng kể

- **J1. Tổng quan BTC.** Cần người dùng kể: ai (anh Tuấn?) mở, khi nào, để quyết định gì. Code chỉ cho biết lối vào (sidebar; "Thêm" dưới `md`; không phải trang đích) và lối ra: "Xem các Đơn này" → Đơn hàng lọc Chờ thanh toán; "Xử lý ngay" → Cần xử lý; "Xem tất cả Đơn" → Đơn hàng; tên Sự kiện bán chạy → Sự kiện; trống → "Xem Sự kiện".
- **J2. Đơn hàng BTC.** Cần người dùng kể: anh Tuấn tìm Đơn nào, vì sao (Người mua gọi hỏi? đối chiếu?). Code: lọc theo trạng thái, Sự kiện, tìm theo mã Đơn/email/SĐT, mở `sheet` chi tiết; CSV và Cần xử lý vẫn ở nơi khác.
- **J3. Flow 1, bạn đánh đôi của Minh.** Không còn "Chia sẻ Vé": cả hai Mã QR vé hiện một lần trên máy Minh và nằm trong email của Minh. *(26/12/2026: đã chốt ở PRD FR-22, UJ-1: Minh gửi ảnh Mã QR của từng Vé cho người đi cùng; Tickee không có bước chuyển Vé.)*

### Câu hỏi mở — đổi hành vi đã hoãn

- **Q1. Đề xuất đổi PRD, không dựng (15/12):** hổ phách (#F5C451) và đồng hồ trong tam giác riêng cho `ALREADY`. Muốn làm phải đổi PRD FR-27/28, tách `ALREADY` khỏi `INVALID` trong `ScanTone` (`lib/checkin/scan-view.ts`), sửa unit test và điều kiện e2e: ngoài lớp giao diện. Lượt này `ALREADY` đỏ như code.
- **Q7.** Cột doanh thu theo Hạng vé (mock 4a): không thêm; lệch có chủ đích của Story 6.2.
- **Q9. Còn mở, hành vi giữ như code:** có gỡ marquee chạy vòng, hiện dần khi cuộn và các animation Landing khác (hành vi EXP-cũ chốt 14/12) không; có giữ `product-demo` tự chuyển tab 6 giây (accessibility đề nghị bỏ hoặc thêm nút tạm dừng, SC 2.2.2) không? Tới khi người dùng quyết: giữ nguyên như code.
- **Q10.** Thêm CTA vào `landing-header` (mock 1, DESIGN `landing-header`)? Code chỉ có CTA ở hero và khối cuối; thêm vào header là thêm lối vào.
- **Q12. Đã có đích (26/12/2026, PRD FR-15, FR-34):** gỡ các trạng thái của mô hình key riêng, thay bằng ba cấp ở § Hành vi đích. Hiện trạng ghi lại dưới đây. Code còn chữ và trạng thái của mô hình key riêng, chờ Task 7, 9, 10 của [kế hoạch Master Merchant đợt 2](../../../implementation-artifacts/plan-master-merchant-dot-2-merchant-con-bank-link-ipn-chung.md) dọn: banner và khối "Dịch vụ thanh toán" với "Key Tingee không còn dùng được" + "Nhập lại key", "Key Tingee chưa được cấp quyền Cổng thanh toán" (`lib/reporting/status-notices.ts`, `lib/organizer/payment-service.ts`). "Nhập lại key" dẫn tới Tài khoản nhận tiền, nơi không còn form key. BTC dùng Bank Link chỉ còn chạm tới hai lý do `tingee_disabled` và `payout_account_not_allowed` (rà code 26/12/2026); và khi bị gắn cờ, "Kiểm tra lại" báo "BTC chưa có tài khoản nhận tiền mặc định." vì còn dò bằng key riêng (sửa ở Task 7). Gỡ hay đổi chữ là việc ngoài lớp giao diện; lượt này restyle như code, không sửa chữ.
- **Q13. Còn mở, hành vi giữ như code (16/12, Story 12.3):** `otp-input` 6 ô vuông cạnh `{spacing.control-height}` (DESIGN › input)? Ô mã bước 2 của `quen-mat-khau/reset-form.tsx` là một `<input>` nhận tối đa 10 ký tự (cho phép dấu cách), có placeholder "123456" và dán nguyên mã; chữ số Bricolage không rộng đều theo px, nên 6 ô vẽ bằng CSS sẽ lệch chữ và con trỏ. Tách thành nhiều ô nhập là đổi hành vi (dán, xóa lùi, focus). Lượt này giữ một ô kiểu `input`, số `{typography.h3}` `tabular-nums`. Cần người dùng quyết: giữ một ô, hay đổi hành vi để có 6 ô.
- **Q14. Còn mở, hành vi giữ như code (Mason quyết 16/12, spec 12.3 Quyết định 2):** `dialog` ở Dashboard và Quản trị dưới `md` có thành `sheet` không? Spine từng ghi đây là hành vi kế thừa, nhưng code chưa từng có: `DialogContent` luôn ở giữa màn. Trên iOS, hộp dính đáy dễ bị bàn phím ảo che ô nhập (Textarea "Lý do", ô gõ tên Sự kiện). Tới khi người dùng quyết: Dialog giữ giữa màn ở mọi cỡ màn.
- **Q15. Còn mở, hành vi giữ như code (16/12, Story 12.4):** ngày giờ của Sự kiện lặp hai lần trong `event-hero`. Eyebrow là `formatEventDateTime(startsAt)` ("Chủ nhật, 15/11/2026 · 07:00"), dòng giờ ngay dưới tiêu đề là khoảng giờ đầy đủ ("Chủ nhật, 15/11/2026 · 07:00 – 17:00"). Mock 2a–2c chỉ có ngày ngắn ở eyebrow; bỏ một dòng hay đổi chuỗi là đổi chữ hiển thị và cần helper định dạng mới (ngoài Ràng buộc triển khai). Lượt này giữ cả hai dòng như code; cần người dùng quyết: giữ, bỏ dòng nào, hay rút gọn eyebrow. Eyebrow mang `aria-hidden="true"` vì dòng giờ ngay dưới đã đọc đúng ngày giờ đó, nên trình đọc màn hình không nghe lặp.
- **Q16. Còn mở, tạm như code (16/12, Story 12.4):** avatar tròn chanh ở hàng BTC cuối `event-hero` chứa gì? Mock vẽ chữ cái đầu hay logo BTC, nhưng `PublicEvent` chỉ có `organizationName`, không có logo; tách chữ cái đầu từ tên tiếng Việt (tiền tố "CLB", "Công ty"…) là logic mới. Lượt này avatar chứa icon `Building2` (trang trí, `aria-hidden`), tên BTC đọc từ dòng `event-organizer` bên cạnh. Cần người dùng quyết: giữ icon, chữ cái đầu (quy tắc nào), hay chờ trường logo.

### Xung đột mock → spine thắng

Builder **không** làm theo các điểm sau của [direction-ink.html](mockups/direction-ink.html):

- Mọi mock: ngày "20.12".
- Mock 1 (Landing): "Đăng ký Closed Beta" (header, hero, khối cuối), dòng "Đang mở Closed Beta…"; CTA trong header (Q10).
- Mock 2a–2c (Trang Sự kiện): "Mua vé →"; nút "Vé của tôi" ở header 2c; "Khách mời" và tag loại trên hero; vòng focus ô-liu trên mực ở 2c.
- Mock 3a–3c (Vé): khung "Vé của tôi" (tiêu đề, nút quay lại, menu ⋯), "Chia sẻ vé", "Tải ảnh Story", "Vé khác trong Đơn", chấm phân trang; "Đã gửi bản sao tới email."; "Cổng chính · Lan soát".
- Mock 4a–4c (Dashboard): "7 ngày · 14 ngày · Tất cả"; Token ở topbar và sidebar; "Quét vé" ở sidebar; chân "Tickee · Closed Beta"; cột doanh thu theo Hạng vé; câu `empty-state` ở 4b.

Từ bốn mock màn chính, builder **không** làm theo: thanh chanh "Vé của bạn đã sẵn sàng!" đầu màn ở [key-order-success](mockups/key-order-success.html) khung 1, 4 (giữ khối mực của code); breadcrumb "CLB ABC / Tổng quan" ở topbar [key-btc-overview](mockups/key-btc-overview.html) khung 1 (§ `dashboard-topbar`); lớp `{colors.scrim}` 60% ngoài khung ngắm ở [key-checkin](mockups/key-checkin.html) khung 1 (dùng `{colors.scan-aim-dim}` 28%); tiêu đề kết quả 48px ở khung 5 (gãy "check-/in"; dùng 40px, A14). [key-checkout](mockups/key-checkout.html) không lệch spine.

Từ ba mock 15/12, builder **không** làm theo: nút chính mực `button-ink` ở [key-event-wizard](mockups/key-event-wizard.html) ("Tiếp", "Thêm Hạng vé", "Thêm câu hỏi") và [key-admin](mockups/key-admin.html) ("Mở lại", kể cả bản đảo sáng ở khung 5): dựng `button-primary` chanh; nút sm cao 38px ở cả ba mock (kể cả menu tài khoản trên topbar): dựng 40px như code. [key-btc-orders](mockups/key-btc-orders.html) là nguồn của `filter-chip`, `page-size-select`, `pagination`; ngoài cỡ nút sm, không lệch spine. Chỗ code lệch spine mà mock đã vẽ theo spine: § Ràng buộc triển khai › Hệ quả cho builder, mục 8.

### Kế thừa từ EXP-cũ, vẫn mở

[EXP-cũ › Open Questions](../ux-tickee-2026-10-27/EXPERIENCE.md#open-questions): #1 Phòng chờ; #3 Tra tay theo tên hoặc số cuối SĐT; #4 Email cho mọi loại Cần xử lý; #5 "Cần xử lý" gộp cấp BTC; #7 Thứ tự `status-banner`; #8 Đơn đang chờ khi Hủy Sự kiện; #9 Quyền còn lại khi BTC bị khóa; ~~#10 Báo cáo Sự kiện có cần đăng nhập~~ (chốt 26/12/2026: không, FR-35; § Hành vi đích); #13 Vé khi mất mạng ở cổng; #14 Khoảng chờ trước `reassurance-line`; #15 Rung cho kết quả xanh (code đã có bíp nhẹ).
