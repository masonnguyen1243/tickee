---
title: 'Chữ và placeholder form đăng nhập, đăng ký: chỉ SĐT và email, theo quy định Tingee'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Form đăng nhập đang ghi "SĐT, email hoặc tên đăng nhập" (placeholder có cả `btc.ten`), form đăng ký ghi
số điện thoại dạng có khoảng trắng và `+84`. Chữ chưa khớp quy định của Tingee khi tạo merchant
(https://developers.tingee.vn/docs/master-merchant/merchant/create: `phoneNumber` gồm 10 ký tự, bắt đầu bằng 0; `email`
đúng định dạng và chưa được merchant khác dùng), và nhắc tên đăng nhập trong khi người đăng ký chỉ có SĐT và email.

**Approach:** Chỉ sửa chữ và placeholder (không đổi phần kiểm tra hay xử lý): form đăng nhập chỉ nhắc số điện thoại và
email; form đăng ký ghi số điện thoại 10 số bắt đầu bằng 0, email dùng để đăng nhập và mỗi email một tài khoản, thêm
placeholder địa chỉ. Câu báo lỗi đăng nhập chung (web và api) bỏ "tên đăng nhập".

</frozen-after-approval>

## Implementation Notes

- Đăng nhập (`apps/web/app/(public)/dang-nhap/page.tsx`, `login-form.tsx`): dòng mô tả "Nhập số điện thoại hoặc email và
  mật khẩu."; nhãn "Số điện thoại hoặc email"; placeholder `0901234567 hoặc ban@vidu.vn`; lỗi tại ô "Nhập số điện thoại
  hoặc email." / "Số điện thoại hoặc email chưa đúng định dạng.". Câu chung `INVALID_CREDENTIALS`: "Số điện thoại, email
  hoặc mật khẩu chưa đúng." ở `apps/web/lib/auth/form-errors.ts` và `apps/api/src/modules/identity/identity.service.ts`.
- Ô đăng nhập vẫn nhận tên đăng nhập của Tài khoản Thành viên (Story 11.1): `parseSignInIdentifier` không đổi, chỉ chữ
  trên màn không nhắc. Thành viên được BTC đưa tên đăng nhập kèm URL đăng nhập ("Sao chép cả") vẫn đăng nhập được.
- Đăng ký (`dang-ky/page.tsx`, `register-form.tsx`): mô tả "…Sau đó đăng nhập bằng số điện thoại hoặc email."; SĐT
  placeholder `0901234567`, gợi ý "Gồm 10 số, bắt đầu bằng số 0. …", lỗi "Số điện thoại gồm 10 số, bắt đầu bằng số 0 (vd.
  0901234567)."; email gợi ý "Dùng để đăng nhập và tự lấy lại mật khẩu. Mỗi email chỉ dùng cho một tài khoản."; địa chỉ
  thêm placeholder "Số nhà, đường, phường/xã, tỉnh/thành phố".
- Không đổi: `ContactPhone` vẫn nhận `+84…`, dấu cách, chấm, gạch và chuẩn hóa về `0xxxxxxxxx` (đúng dạng Tingee nhận);
  quy tắc mật khẩu của Tickee (8–128, chữ hoa, ký tự đặc biệt) giữ nguyên vì mật khẩu gửi `merchant/create` là chuỗi ngẫu
  nhiên do api sinh (`master.client.ts`), không phải mật khẩu người dùng; giới hạn tên BTC 100 và địa chỉ 500 ký tự của
  Tickee giữ nguyên (tên trong hạn 500 của Tingee; `fullAddress` api đã cắt ở 250).
- Test: `e2e/login.spec.ts`, `e2e/register.spec.ts`, `e2e/theme.spec.ts`, `e2e/identity-mock.ts`,
  `e2e-fullstack/sign-in.ts`, `e2e-fullstack/login.spec.ts`, `apps/api/test/identity/password-sign-in.test.ts` đổi theo
  chữ mới; thêm kiểm placeholder, gợi ý, và màn đăng nhập không còn chữ "tên đăng nhập".
- Kiểm chứng (29/12/2026): `turbo typecheck` (5/5), web `pnpm test` (1245 đạt sau review), api `password-sign-in.test.ts` (23 đạt),
  Playwright `login`, `register`, `theme` (226 đạt, 4 bỏ qua sẵn có). `e2e-fullstack` để CI chạy.
- Test chập chờn sẵn có trên `main` (không do thay đổi này): `e2e/login.spec.ts` › "ACCOUNT_DISABLED giữa phiên" lỗi
  8/10 lần với thay đổi, 4/10 lần trên `main` sạch; ghi `deferred-work.md`.
- Sau review (29/12/2026): khi ô có dạng tên đăng nhập (`isUsernameShaped`) mà sai thông tin, web hiện "Tên đăng nhập hoặc
  mật khẩu chưa đúng." (`MEMBER_INVALID_CREDENTIALS_MESSAGE`) thay cho câu SĐT/email; màn mặc định vẫn không nhắc tên đăng
  nhập. Câu của api (`identity.service.ts`) là một câu cho mọi nhánh, web tự chọn câu theo mã lỗi.
- Đính chính lý do: gợi ý "Mỗi email chỉ dùng cho một tài khoản" là luật của Tickee (`EMAIL_IN_USE`); api không gửi email
  của BTC sang `merchant/create` (`merchant-provisioning.ts`). Quy định Tingee thực sự chạm form là số điện thoại.
- Tài liệu: EXPERIENCE.md (bản 2026-10-27, hai dòng màn Đăng nhập), `epics.md` (AC Story 11.1), `epic-11-context.md`.

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `low`, patch — ngày ghi 30/12/2026, đồng hồ máy là 29/12/2026. Đã sửa mọi chỗ.
2. `low`, patch — `deferred-work.md` trỏ `login.spec.ts:504`, test giờ ở dòng 508. Đã sửa.
3. `medium`, patch — Thành viên gõ tên đăng nhập sai mật khẩu thấy "Số điện thoại, email hoặc mật khẩu chưa đúng.". Đúng;
   thêm câu riêng khi ô có dạng tên đăng nhập, kèm test.
4. `low`, bác — câu của api đổi cho mọi client. Web là client duy nhất và tự chọn câu theo mã lỗi (xem #3).
5. `low`, bác — màn đăng nhập không còn gợi ý nào cho Thành viên. Đúng, là hệ quả của yêu cầu "chỉ có sđt và email"; báo
   Mason ở phần trình bày.
6. `low`, patch — tài liệu kế hoạch còn chữ cũ. Đã sửa ba file.
7. `low`, patch — lý do Tingee cho gợi ý email không khớp code. Đính chính ở Implementation Notes.
8. `low`, bác — chữ nói "10 số, bắt đầu bằng 0" nhưng ô vẫn nhận `+84…`. Cố ý: chữ theo quy định, phần kiểm tra không đổi
   theo Intent; nhận rộng hơn không làm ai bị từ chối.
9. `low`, bác — gợi ý SĐT không nói "mỗi số một tài khoản". Lỗi `PHONE_IN_USE` đã báo tại ô khi trùng.
10. `low`, bác — lỗi định dạng ở đăng nhập không có ví dụ; placeholder SĐT của form mua khác kiểu (SĐT Người mua, quy tắc
    khác); placeholder địa chỉ là gợi ý của Tickee. Về test chập chờn: mẫu 10 lượt nhỏ, nhưng thay đổi chỉ là chuỗi chữ,
    không chạm luồng `ACCOUNT_DISABLED`; đã ghi `deferred-work.md`.

