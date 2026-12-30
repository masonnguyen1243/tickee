---
title: 'Đăng ký: email là trường bắt buộc'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Form đăng ký `/dang-ky` đang để email là trường không bắt buộc. Mason muốn form có ô email và email là bắt
buộc.

**Approach:** Ô "Email" trên form đăng ký là bắt buộc (bỏ "(không bắt buộc)", để trống thì báo lỗi tại ô), và
`POST /v1/identity/register` từ chối yêu cầu thiếu email. Tài khoản đã có mà không email không đổi.

</frozen-after-approval>

## Implementation Notes
- Hợp đồng: `RegisterRequest.email` (`packages/contracts/src/identity.ts`) là `ContactEmail` bắt buộc; không gửi, `null`,
  chuỗi trống hay toàn khoảng trắng đều bị từ chối. Api dùng chung schema nên `POST /v1/identity/register` trả 400
  `VALIDATION_FAILED` tại `email`. Thay đổi phá hợp đồng cũ (`email: null`): web và api phải ra cùng lượt; trong repo không
  còn nơi nào khác gọi API đăng ký (script, seed).
- Form (`apps/web/app/(public)/dang-ky/register-form.tsx`): nhãn "Email" (bỏ "(không bắt buộc)"), `aria-required`; để
  trống báo "Nhập email.", sai dạng báo "Email chưa đúng định dạng (vd. ban@vidu.vn).". Ô email đã có sẵn trong code, đứng
  sau ô Số điện thoại.
- Không đổi: tài khoản cũ không email vẫn đăng nhập bằng số điện thoại, menu vẫn hiện số điện thoại, màn quên mật khẩu vẫn
  có câu hướng dẫn cho tài khoản không email. Email vẫn chưa được xác minh khi đăng ký (như trước): gõ nhầm thì không tự
  lấy lại mật khẩu được; đây là rủi ro sẵn có, nay áp cho mọi tài khoản mới, chưa xử lý trong lượt này.
- Thay cho `spec-dang-ky-dang-nhap-mat-khau.md` ở điểm "email tùy chọn" (spec cũ giữ nguyên làm lịch sử).
- Test: `packages/contracts/test/identity.test.ts` (email bắt buộc), `apps/api/test/identity/register.test.ts` (thiếu
  email → 400 tại `email`; bỏ ca "không email"), `apps/api/test/organizer/contact-phone-login.test.ts` (gửi kèm email),
  `apps/web/e2e/register.spec.ts` (nhãn, bắt buộc, "Nhập email."), `e2e-fullstack/sign-in.ts` và `login.spec.ts` (đăng ký
  kèm email; menu tài khoản hiện email).
- Tài liệu: PRD (thuật ngữ, FR-1), `epics.md` (FR-1), EXPERIENCE.md bản 2026-10-27.
- Kiểm chứng (29/12/2026): `turbo typecheck` (5/5); contracts `identity.test.ts` 38 đạt; web `pnpm test` 1245 đạt; api
  `pnpm test` 2642 đạt (156 file) trước lượt sửa sau review, chạy lại `register.test.ts` sau review; Playwright
  `register.spec.ts` 38 đạt, `login` + `ui-kit` đạt. `e2e-fullstack` chưa chạy ở local, để CI chạy.
- Sau đó (29/12/2026, Mason yêu cầu): bỏ dòng gợi ý dưới nhãn Email ("Dùng để đăng nhập và tự lấy lại mật khẩu. Mỗi
  email chỉ dùng cho một tài khoản."); ô chỉ còn nhãn, placeholder và lỗi tại ô. `e2e/register.spec.ts` đổi theo (38 đạt).

## Review Triage Log

Blind Hunter, 29/12/2026.

1. `low`, patch — PRD và `epics.md` còn ghi email không bắt buộc. Đã sửa.
2. `low`, patch — EXPERIENCE.md ghi lịch sử trong bảng trạng thái. Rút còn "email bắt buộc".
3. `false` — spec thiếu ghi chú, kiểm chứng. Reviewer đọc trước khi ghi; đã ghi cả điểm thay spec cũ.
4. `low`, bác — email bắt buộc nhưng chưa xác minh. Đúng, có từ trước (email tùy chọn cũng không xác minh); thêm xác minh
   email là tính năng mới. Ghi ở Implementation Notes và báo Mason.
5. `low`, bác — tài khoản cũ không email chưa có cách bổ sung. Có từ trước, ngoài phạm vi; câu ở màn quên mật khẩu vẫn đúng
   cho các tài khoản đó.
6. `low`, patch — test api không kiểm lỗi nằm ở `email`. Đã thêm.
7. `low`, patch — tên test thiếu ca toàn khoảng trắng. Đã sửa.
8. `false` — thiếu ca miền nội bộ cho `RegisterRequest`. Đã có: `identity.test.ts` › "email thuộc miền nội bộ bị từ chối".
9. `low`, patch — fullstack dùng `@vidu.vn`. Đổi sang `@tickee.local`.
10. `low`, bác — fullstack không còn kiểm nhãn số điện thoại, chưa đăng nhập bằng email. Nhãn số điện thoại đã có ở
    `e2e/no-organization.spec.ts` (menu tài khoản không email); đăng nhập bằng email đã có ở test api và e2e giả.
11. `low`, bác — email quá 254 ký tự hay miền nội bộ nhận câu "chưa đúng định dạng". Hiếm, câu vẫn dẫn người dùng sửa ô.
12. `low`, patch — hai chú thích dài quá 120 ký tự. Đã ngắt dòng.
13. `low`, patch — thiếu ghi chú triển khai. Đã ghi: web và api ra cùng lượt.

