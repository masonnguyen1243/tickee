---
title: 'Đăng nhập xong vào màn BTC; ảnh thẻ Sự kiện hiện ảnh gốc'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Đăng nhập không kèm `returnTo` đang đưa Owner về trang chủ `/`, phải bấm thêm mới vào Dashboard BTC. Ảnh bìa
trên thẻ Sự kiện ở lưới Sự kiện của BTC đang qua `duotone-image` (xanh chanh, chấm halftone) nên nhìn nhòe, xấu.

**Approach:** Đăng nhập xong mà không có `returnTo` (hoặc `returnTo` là `/`, kể cả sau bước đồng ý NĐ 13) thì luôn tới
trang đích theo quyền `/btc` (Owner → BTC đầu tiên; người được giao → Sự kiện; không có gì → trạng thái rỗng sẵn có);
`returnTo` khác `/` giữ nguyên. Thẻ Sự kiện ở lưới BTC hiện ảnh gốc 16:9 `object-cover`, bỏ khung `duotone-image`;
`duotone-image` ở các nơi khác (trang Sự kiện công khai, cuống vé) không đổi.

Mason chốt 29/12/2026: làm chung hai việc trong một spec, trên nhánh `fix/dang-nhap-vao-btc-va-anh-the-su-kien`.

</frozen-after-approval>

## Implementation Notes

- Đăng nhập: `apps/web/app/(public)/dang-nhap/login-form.tsx` đổi đích mặc định (`returnTo` là `/`) thành
  `ORGANIZATIONS_PATH` (`/btc`), dùng chung cho cả nhánh đồng ý NĐ 13 (`/dong-y?returnTo=/btc`). Xóa
  `apps/web/lib/organizer/landing.ts` (`landingAfterSignIn` không còn nơi gọi): trang `/btc` đã tự chọn đích theo quyền
  (`landingOf`), nên không cần đọc `me`/memberships trước khi điều hướng. `returnTo` không an toàn (bị `safeReturnTo` đưa
  về `/`) cũng tới `/btc`.
- Ảnh thẻ: `EventCover` trong `apps/web/app/(dashboard)/btc/[orgId]/organization-home.tsx` bỏ khung `duotone-image`,
  `<img>` thêm `block` (thay vai trò khung bọc, không hở dưới ảnh). Dải lót vòng focus của nút tắt (12.14-b) giữ nguyên:
  ảnh gốc vẫn có thể có vùng rất tối hoặc rất sáng. CSS `.duotone-image` trong `globals.css` không đổi (trang Sự kiện
  công khai và cuống vé còn dùng).
- Lệch có chủ đích so với DESIGN.md (Story 12.12: ảnh `event-card` ở Dashboard qua `duotone-image`; các dòng 418, 432,
  543 nhắc "ảnh duotone" trên `event-card`): thẻ ở lưới BTC giờ hiện ảnh gốc, Mason yêu cầu 29/12/2026. DESIGN.md chưa
  sửa trong lượt này.
- Test: `e2e/login.spec.ts` (hai test đổi đích sang `/btc`, thêm test đồng ý NĐ 13 không kèm `returnTo`),
  `e2e/event-member-dashboard.spec.ts` (Owner không kèm `returnTo` → `/btc/{orgId}`), `e2e/event-image.spec.ts` (khối
  Story 12.12 viết lại cho ảnh gốc), `e2e/event-list.spec.ts` (chỉ câu chú thích).
- Kiểm chứng (29/12/2026): `pnpm typecheck`, `pnpm test` (1244 đạt), `pnpm lint:deps`, Playwright 7 spec liên quan
  (450 đạt, 4 bỏ qua theo `test.skip` sẵn có). `e2e-fullstack` chưa chạy ở local (cần api + DB thật); đã đọc
  `e2e-fullstack/login.spec.ts`, `member-account.spec.ts`, `ownership-transfer.spec.ts`: không test nào chờ trang chủ sau
  khi đăng nhập không kèm `returnTo`, nút "Tài khoản: …" mà chúng chờ cũng có ở header Dashboard.
- Sau review (29/12/2026): đích mặc định gom về `afterSignInPath` (`apps/web/lib/auth/return-to.ts`), dùng ở
  `login-form.tsx` và `apps/web/app/(public)/dong-y/consent-form.tsx`. `/dong-y` nhận `returnTo` gốc: "Đồng ý" tới
  `/btc`, "Không đồng ý" vẫn về trang chủ kèm thông báo (Triage #1). `<img>` ảnh bìa đổi nền chờ tải từ `bg-stage`
  sang `bg-muted` cho khớp ô thay thế (Triage #12). Chạy lại: `pnpm typecheck`, `pnpm test` (1244 đạt),
  `pnpm lint:deps`, Playwright `login`, `event-image`, `event-list`, `event-member-dashboard`, `ui-kit`, `theme`,
  `no-organization` (528 đạt, 6 bỏ qua theo `test.skip` sẵn có).
- Tài liệu (29/12/2026, Mason chọn sửa ngay; đóng Triage #2): cập nhật DESIGN.md, EXPERIENCE.md (N7 chốt), `epics.md`
  (UX-DR73, N7, AC ảnh của Story 12.12, AC `returnTo` mặc định), `epic-12-context.md`, `epic-1-context.md`. Dòng "DESIGN.md
  chưa sửa trong lượt này" ở trên không còn đúng.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `medium`, patch — "Không đồng ý" sau đăng nhập không kèm `returnTo` về `/btc?notice=…` rồi bị `BuyerGate` đẩy lại màn
   đăng nhập. Đúng: `consent-form.tsx` dùng `withNotice(returnTo, …)` sau khi đăng xuất. Sửa: `/dong-y` giữ `returnTo`
   gốc, chỉ nhánh "Đồng ý" qua `afterSignInPath`; thêm hai test ở `e2e/login.spec.ts`.
2. `low`, defer — DESIGN.md (418, 432, 543), EXPERIENCE.md (N7), `epics.md`, `epic-12-context.md` còn ghi ảnh `event-card`
   Dashboard là duotone. Đúng; sửa tài liệu kế hoạch nên ghi vào `deferred-work.md`.
3. `false` — tương phản nút tắt và badge trên ảnh màu. Vòng focus so với dải lót `card` 3px (không so với ảnh), badge nền
   `-bg` đặc, nút nền `bg-card/90`: không phụ thuộc màu ảnh; test 12.14-b vẫn đạt.
4. `low`, patch — phép kiểm thứ tự vẽ `not.toBe('event-card-image')` qua được cả khi `elementFromPoint` trả `null`. Sửa:
   kiểm dương tính theo `data-slot`, dò ở giữa nút tắt đầu tiên.
5. `low`, bác — phép kiểm `::before`/`::after` trên khung cha yếu. Đúng là hẹp, nhưng test đã kiểm không còn
   `.duotone-image` trong thẻ và `filter`/`mix-blend-mode` của `<img>`; kiểm mọi tổ tiên thêm nhiều mã cho lợi ích nhỏ.
6. `low`, bác — Owner qua hai lần `router.replace` (`/btc` → `/btc/{id}`), thoáng thấy skeleton. Đúng; cả hai là
   `replace` nên không thêm lịch sử, và đây là đường Tài khoản Thành viên đã đi từ Story 11.1. Tính đích ngay trong
   `onSuccess` phải giữ lại phần đọc `me`/memberships vừa xóa.
7. `false` — tài khoản không BTC, không Sự kiện tới trạng thái rỗng chưa có test. Đã có: `e2e/login.spec.ts` (tên đăng
   nhập, trạng thái rỗng), `e2e/no-organization.spec.ts`, và test đồng ý mới kiểm nút "Đăng xuất".
8. `low`, bác — memberships lỗi thì màn đầu là banner "Chưa tải được danh sách BTC". Đúng, hiếm; banner đó là trạng thái
   lỗi sẵn có của `/btc`, không thêm đường lùi về trang chủ.
9. `false` — `returnTo=/` không phân biệt được với không có `returnTo`. Đúng như Intent ("hoặc `returnTo` là `/`").
10. `low`, patch — chú thích và tên test cũ (`viewer.ts`, `event-member-dashboard.spec.ts`, `event-list.spec.ts`). Đã sửa.
11. `false` — spec thiếu Implementation Notes. Reviewer đọc trước khi ghi; route oneshot không có AC.
12. `low`, patch — ảnh trong suốt hoặc đang tải lộ nền mực `bg-stage`. Đúng; đổi sang `bg-muted`.
13. `false` — UI kit dùng `EventCard`. `e2e/ui-kit.spec.ts` và `e2e/theme.spec.ts` chạy lại đều đạt.
