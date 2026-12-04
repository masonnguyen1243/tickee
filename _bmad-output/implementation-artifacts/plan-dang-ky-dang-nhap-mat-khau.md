# Đăng ký và đăng nhập bằng mật khẩu: kế hoạch thực thi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thay đăng nhập bằng mã email bằng đăng ký và đăng nhập mật khẩu; đăng ký tạo luôn tài khoản, BTC và merchant con; người mua vé không còn phiên đăng nhập.

**Architecture:** Giữ Better Auth, bật `emailAndPassword`. `users` thêm `phone`; tài khoản không email mang địa chỉ nội bộ `@no-email.tickee.invalid` và chỉ một hàm trong `identity` được dịch nó thành `null`. Web chỉ gọi `/v1/identity/*`; mọi đường `/v1/auth/*` vẫn đóng. Tạo BTC thành một hàm nhận `tx` mà đăng ký gọi, `MerchantProvisioner.ensureWithin` chạy sau commit.

**Tech Stack:** NestJS 12, Better Auth 1.7.14, Drizzle/Postgres, Vitest trên Postgres thật, Next.js app router, React Query, Playwright, Zod (`packages/contracts`).

**Spec:** `_bmad-output/implementation-artifacts/spec-dang-ky-dang-nhap-mat-khau.md`. Mỗi task đọc mục spec được nêu; spec là nguồn đúng khi kế hoạch im lặng.

**Tiến độ (04/12/2026):** xong cả 7 task, đợt sửa API và đợt sửa cuối; đã gộp vào `main` qua PR #134. Các ô `- [ ]` bên dưới không được đánh dấu lúc làm. Việc hoãn: `deferred-work.md`.

## Global Constraints

- Mật khẩu người dùng không gửi sang Tingee, không vào log, audit, payload job, thông báo lỗi.
- Địa chỉ `@no-email.tickee.invalid` không ra khỏi `identity`: không trong response, không trong thư, không khớp khi đăng nhập hay đặt lại mật khẩu.
- Quy tắc mật khẩu mới: 8 đến 128 ký tự, có ít nhất một chữ in hoa (`\p{Lu}`) và một ký tự không phải chữ, số hay khoảng trắng. Một schema `Password` trong `packages/contracts/src/identity.ts`.
- Số điện thoại chuẩn hóa bằng `ContactPhone` (10 số, bắt đầu `0`); email bằng `EmailAddress`.
- Lỗi đăng nhập luôn là `INVALID_CREDENTIALS`, thông báo "Số điện thoại, email hoặc mật khẩu chưa đúng.".
- Văn bản mới trên giao diện và thư không chứa chữ "Tingee". Giao diện, thông báo lỗi, commit, comment bằng tiếng Việt; BTC = ban tổ chức.
- Test API chỉ dùng Tingee giả (`apps/api/test/tingee-fake`). Không chạy `tingee:probe`, không gọi mạng ngoài, không sửa `.env`, không tắt `pnpm dev` của người dùng.
- Không code nào gọi `DELETE /v1/merchant/delete`.
- Migration đánh số tiếp từ `0051`; sinh bằng công cụ sẵn có của repo (`drizzle-kit`), không sửa migration đã có.
- Sau mỗi task: `pnpm typecheck`, `pnpm lint` và bộ test của gói đã đụng tới phải qua (API: `pnpm --filter @tickee/api test`; web: `pnpm --filter @tickee/web test`). Không stage `.superpowers/`.
- Commit kết thúc bằng `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. Đăng ký bằng email của một dòng người mua (tạo bởi `findOrCreateUserByEmail`): phải dùng lại dòng đó, và phiên mới không đọc được đơn hay vé nào của dòng đó (test ở Task 2 và Task 6).
2. Hai yêu cầu đăng ký đồng thời cùng số điện thoại: đúng một tài khoản, một BTC, một lời gọi tạo merchant; bên thua nhận `PHONE_IN_USE`, không 500 (Task 2).
3. Đăng nhập với `identifier` không tồn tại, tài khoản không mật khẩu, và sai mật khẩu: cùng mã lỗi, cùng thông báo, và đều bị đếm vào khóa (Task 1).
4. Tài khoản cũ không có dòng `accounts` đặt lại mật khẩu rồi đăng nhập được (Task 3).
5. Đổi số liên hệ của BTC sang số đã là số đăng nhập của tài khoản khác: từ chối, không gì đổi, không lời gọi Tingee (Task 4).

---

### Task 1: Tài khoản có số điện thoại và mật khẩu, đăng nhập

Spec: 6.1, 6.3, 6.7 (phần đăng nhập), 6.10 (cột và chép số), 6.12.

**Files:**
- Modify: `packages/contracts/src/identity.ts`, `packages/contracts/src/errors.ts`
- Modify: `apps/api/src/modules/identity/{schema.ts,auth.ts,identity.controller.ts,identity.service.ts,identity.module.ts,user-directory.ts,index.ts}`
- Create: `apps/api/src/modules/identity/{internal-email.ts,accounts.ts,sign-in-rate-limit.ts}`
- Create: migration `0051_*` (cột `users.phone`, chỉ mục duy nhất một phần, bảng đếm đăng nhập sai, chép số)
- Modify: mọi job gửi thư dùng `userContacts` (xem `grep -rl userContacts apps/api/src`)
- Modify: `apps/api/test/identity/harness.ts`; web: các chỗ đọc `Me.email` cho qua typecheck
- Test: `apps/api/test/identity/password-sign-in.test.ts`, `apps/api/test/identity/accounts.test.ts`, `packages/contracts` test cho `Password` và `SignInIdentifier`

**Interfaces (Produces):**
- Contracts: `Password` (schema), `PASSWORD_MIN = 8`, `PASSWORD_MAX = 128`; `SignInRequest = { identifier: string (1..254), password: string (1..128) }`; `SignInResponse = { consentRequired: boolean }`; `parseSignInIdentifier(raw): { kind: 'email'; value } | { kind: 'phone'; value } | null` (có `@` → email qua `EmailAddress`, không → `ContactPhone`); `Me = { id, email: string | null, phone: string | null, name: string, consentedAt }`; `SignInLockedDetails = { retryAfterSeconds }`; `ErrorCode.INVALID_CREDENTIALS` (401), `SIGN_IN_LOCKED` (429), `PHONE_IN_USE` (409), `EMAIL_IN_USE` (409).
- `internal-email.ts`: `INTERNAL_EMAIL_DOMAIN = 'no-email.tickee.invalid'`, `newInternalEmail(): string`, `realEmailOf(email: string): string | null`.
- `accounts.ts`: `createAccount(tx: Tx, auth: Auth, input: { name: string; phone: string | null; email: string | null; password: string; consented: boolean }): Promise<{ userId: string }>` (ném `AppError` `PHONE_IN_USE`/`EMAIL_IN_USE`; dùng lại dòng người mua khi email trùng dòng không mật khẩu, không phone, chưa từng có phiên và không là thành viên/CTV: quy tắc nhận diện "dòng người mua" đặt trong một hàm `isBuyerRow`), `setPassword(tx, auth, userId, password): Promise<void>` (tạo dòng `accounts` `credential` nếu chưa có), `verifyPassword(db, auth, userId, password): Promise<boolean>`, `findAccountByIdentifier(db, id): Promise<{ userId: string } | null>`.
- `IdentityService.signInWithPassword(identifier: string, password: string, ip: string, requestHeaders: Headers): Promise<SignInResult>`; `POST /v1/identity/sign-in` (`@AllowAnonymous`).
- `UserContact = { email: string | null; phone: string | null; name: string }`.
- Harness: `TEST_PASSWORD = 'Matkhau@123'`; `signUp(h, email = newEmail())` giữ kiểu trả về `{ cookie, userId, email }` nhưng tạo tài khoản có mật khẩu `TEST_PASSWORD` qua `createAccount` (lấy từ DI của `h.app`) rồi đăng nhập qua `POST /v1/identity/sign-in`; thêm `signUpPhoneOnly(h): { cookie, userId, phone }`. `signIn(h, email)` đăng nhập bằng `TEST_PASSWORD`. Đăng nhập OTP và `reauthToken` chưa đổi ở task này.

- [ ] Viết test thất bại cho `Password` (thiếu in hoa, thiếu ký tự đặc biệt, 7 ký tự, 129 ký tự, hợp lệ `Matkhau@123`) và `parseSignInIdentifier` (`+84 912 345 678` → phone `0912345678`; ` A@B.vn ` → email `a@b.vn`; `abc` → `null`).
- [ ] Viết test thất bại cho đăng nhập: bằng số (ba dạng viết), bằng email hoa thường; ba kiểu thất bại cùng mã và thông báo; địa chỉ nội bộ làm `identifier` không khớp; 5 lần sai → `SIGN_IN_LOCKED` kèm `retryAfterSeconds`, kể cả `identifier` không tồn tại; quá 15 phút (đẩy thời gian trong DB) thì mở; 30 lần sai từ một IP → chặn IP; đăng nhập đúng xóa bộ đếm của `identifier`.
- [ ] Viết test thất bại: `Me` và `userContacts` trả `email: null` cho tài khoản không email; mỗi job gửi thư bỏ qua người nhận không email và job kết thúc thành công.
- [ ] Hiện thực: migration, schema, `emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128, autoSignIn: false }` trong `auth.ts`, các file mới, endpoint. Thất bại đăng nhập vẫn chạy một lần băm (dùng hàm băm của Better Auth) trước khi trả lỗi. Bộ đếm lưu HMAC như `OtpRateLimiter`.
- [ ] Chép số trong migration: Owner của đúng một BTC có `contact_phone`, số đó không trùng Owner khác → `users.phone`; `users.name` rỗng thì chép tên BTC.
- [ ] Chạy toàn bộ test API, typecheck, lint; sửa web tối thiểu cho `Me.email` có thể `null`.
- [ ] Commit: `feat: tài khoản có số điện thoại và mật khẩu, đăng nhập bằng số điện thoại hoặc email`.

### Task 2: Đăng ký tạo tài khoản, BTC và merchant con

Spec: 6.2, 6.7 (phần đăng ký).

**Files:**
- Modify: `packages/contracts/src/identity.ts`
- Modify: `apps/api/src/modules/organizer/{organizer.service.ts,index.ts,contact-phone.ts}`
- Create: `apps/api/src/flows/registration.flow.ts`, `apps/api/src/flows/registration.controller.ts` (đăng ký trong module flows sẵn có; `identity` không import `organizer`)
- Create: `apps/api/src/modules/identity/register-rate-limit.ts`
- Test: `apps/api/test/identity/register.test.ts`

**Interfaces:**
- Consumes: `createAccount`, `Password`, `ErrorCode.PHONE_IN_USE/EMAIL_IN_USE`, `MerchantProvisioner.ensureWithin(orgId)`.
- Produces: contracts `RegisterRequest = { name: OrganizationName, phone: ContactPhone, email?: ContactEmail, address?: ContactAddress, password: Password, consent: z.literal(true) }`, `RegisterResponse = { organizationId: uuid }`, `ErrorCode.REGISTER_RATE_LIMITED` (429). `createOrganizationFor(tx: Tx, userId: string, input: CreateOrganizationInput): Promise<CreatedOrganization>` xuất từ `organizer/index.ts` (BTC, Owner, audit; không gọi Tingee). `POST /v1/identity/register` (`@AllowAnonymous`, 201, set cookie). `RegisterRateLimiter.consume(ip)` / `.release(id)`: 5 lần thành công mỗi giờ mỗi IP.
- `POST /v1/orgs` còn nguyên ở task này, gọi `createOrganizationFor` bên trong.

- [ ] Test thất bại: đăng ký hợp lệ → 201, đúng một `users`, một `organizations` (`contact_phone` = phone, `contact_email`, `contact_address`), một `members` Owner, `consented_at` khác null, `users.name` = tên BTC, cookie dùng được với `GET /v1/identity/me`; Tingee giả nhận đúng một `merchant/create` với `name`, `phoneNumber`, `fullAddress`, thân không chứa mật khẩu người dùng hay email; BTC `ready`.
- [ ] Test thất bại: Tingee giả lỗi → vẫn 201, có phiên, merchant chưa `ready`. Thiếu `consent`, mật khẩu yếu → 400. Trùng số của tài khoản khác, trùng số của BTC `ready`, trùng email tài khoản đăng nhập được → 409 và không dòng nào được tạo. Không email → `Me.email` là `null`, đăng nhập bằng số chạy.
- [ ] Test thất bại (Review Focus 1, 2): email trùng dòng người mua (tạo bằng `findOrCreateUserByEmail`, có một đơn) → dùng lại đúng `users.id`; hai `POST` đồng thời cùng số → một 201 và một 409, Tingee giả đếm một lời gọi tạo.
- [ ] Test thất bại: lần thứ 6 từ cùng IP trong một giờ → `REGISTER_RATE_LIMITED`; yêu cầu bị từ chối vì trùng không tính vào hạn mức.
- [ ] Hiện thực. Thứ tự: giới hạn IP → transaction (`createAccount` + `createOrganizationFor`) → commit → cấp phiên qua `auth.api.signInEmail` phía server → `ensureWithin` → trả.
- [ ] Chạy test, typecheck, lint. Commit: `feat: đăng ký tạo tài khoản, BTC và merchant con trong một bước`.

### Task 3: Đặt lại và đổi mật khẩu, xác nhận lại bằng mật khẩu, CLI

Spec: 6.5, 6.6.

**Files:**
- Modify: `packages/contracts/src/identity.ts`, `apps/api/src/modules/identity/{reauth.service.ts,reauth.controller.ts,identity.controller.ts,identity.module.ts,schema.ts,identity-janitor.ts}`
- Create: `apps/api/src/modules/identity/{password-reset.ts,password-reset-email.ts}`, migration (bảng mã đặt lại, cột khóa xác nhận lại)
- Modify: `apps/api/src/roles/admin-cli.ts`, `apps/api/package.json` (script `account:reset-password`)
- Modify: `apps/api/test/identity/harness.ts` (`reauthToken`), `apps/api/test/identity/reauth.test.ts`
- Test: `apps/api/test/identity/password-reset.test.ts`, test CLI cạnh test `admin-cli` sẵn có

**Interfaces:**
- Consumes: `setPassword`, `verifyPassword`, `findAccountByIdentifier`, `realEmailOf`, `OtpRateLimiter`.
- Produces: `POST /v1/identity/password-reset { email }` → luôn `200 { resendAfterSeconds }`; `POST /v1/identity/password-reset/confirm { email, code, newPassword: Password }` → 204; `POST /v1/identity/password { currentPassword, newPassword: Password }` → 204; `POST /v1/identity/reauth { password }` → `ReauthGrant`; gỡ `POST /v1/identity/reauth/email-code`. `ErrorCode.REAUTH_LOCKED` (429, `retryAfterSeconds`). Mã đặt lại: 6 số, 300 giây, 5 lần sai, chỉ lưu băm; lỗi dùng lại `OTP_INVALID`/`OTP_EXPIRED`/`OTP_ATTEMPTS_EXCEEDED`. CLI `account:reset-password <số điện thoại>` in mật khẩu tạm hợp lệ theo `Password`, hủy mọi phiên, ghi audit không chứa mật khẩu.
- Harness: `reauthToken(h, user)` gửi `{ password: TEST_PASSWORD }`.

- [ ] Test thất bại: đặt lại cho email có tài khoản → thư có mã, xác nhận đúng → đăng nhập bằng mật khẩu mới, mật khẩu cũ sai, mọi phiên cũ 401. Email không có tài khoản, email của dòng người mua, địa chỉ nội bộ → cùng phản hồi 200, không thư nào gửi.
- [ ] Test thất bại (Review Focus 4): tài khoản cũ (chèn `users` không có dòng `accounts`) đặt lại rồi đăng nhập được.
- [ ] Test thất bại: mã sai (còn n lần), hết hạn, quá 5 lần; mật khẩu mới yếu → 400 và mã chưa bị tiêu.
- [ ] Test thất bại: đổi mật khẩu sai `currentPassword` → `INVALID_CREDENTIALS`; đúng → phiên hiện tại còn, phiên khác 401.
- [ ] Test thất bại: xác nhận lại bằng mật khẩu đúng cấp token dùng được cho một thao tác sẵn có; sai 5 lần → `REAUTH_LOCKED` 15 phút; `email-code` trả 404.
- [ ] Test thất bại: CLI với số không tồn tại → mã thoát khác 0; hợp lệ → đăng nhập được bằng mật khẩu in ra.
- [ ] Hiện thực, chạy toàn bộ test API (mọi test dùng `reauthToken` phải qua), typecheck, lint.
- [ ] Commit: `feat: đặt lại và đổi mật khẩu, xác nhận lại bằng mật khẩu`.

### Task 4: Người được mời tạo tài khoản; số liên hệ là số đăng nhập

Spec: 6.4, đoạn "Số liên hệ của BTC và số đăng nhập của Owner là một" trong 6.2.

**Files:**
- Modify: `packages/contracts/src/identity.ts`, `apps/api/src/flows/registration.flow.ts`, `registration.controller.ts`
- Modify: `apps/api/src/modules/organizer/{members.service.ts,organizer.service.ts,index.ts}`, `apps/api/src/modules/checkin/{checker-invite.service.ts,index.ts}`, `apps/api/src/modules/identity/{accounts.ts,index.ts}`
- Test: `apps/api/test/identity/register-invited.test.ts`, bổ sung `apps/api/test/organizer/` test đổi số liên hệ

**Interfaces:**
- Consumes: `createAccount`, `RegisterRateLimiter`, `members.accept`, luồng nhận lời mời CTV sẵn có.
- Produces: `RegisterInvitedRequest` = union phân biệt bằng trường có mặt: `{ invitationToken, name, phone, password, consent: true }` hoặc `{ checkerInviteToken, name, phone, email?, password, consent: true }` (`name` 1..100 ký tự sau trim); `POST /v1/identity/register-invited` → 201, set cookie, đã nhận lời mời. `attachEmail(tx, userId, email): Promise<void>` trong `accounts.ts` (chỉ khi tài khoản đang mang địa chỉ nội bộ; email đã thuộc tài khoản khác → `EMAIL_IN_USE`). `setLoginPhone(tx, userId, phone): Promise<void>` (trùng → `PHONE_IN_USE`).

- [ ] Test thất bại: token Admin hợp lệ → tài khoản mang email của lời mời, là Admin của BTC, không BTC mới, Tingee giả không nhận lời gọi nào. Email lời mời đã có tài khoản đăng nhập được → 409 `EMAIL_IN_USE`; thuộc tài khoản cũ không mật khẩu → 409; thuộc dòng người mua → dùng lại dòng. Token sai, hết hạn, đã dùng → lỗi lời mời sẵn có, không tài khoản nào được tạo.
- [ ] Test thất bại: token CTV hợp lệ → tài khoản có quyền soát vé sự kiện đó; không token → 400.
- [ ] Test thất bại: tài khoản chỉ có số điện thoại nhận lời mời Admin qua endpoint nhận sẵn có → email lời mời gắn vào tài khoản, `Me.email` trả email đó; email đã thuộc tài khoản khác → từ chối; tài khoản có email khác vẫn `InvitationEmailMismatch`.
- [ ] Test thất bại (Review Focus 5): `PUT /v1/orgs/:orgId/contact-phone` → Owner đăng nhập được bằng số mới, không bằng số cũ; số mới là số đăng nhập của tài khoản khác → 409, `contact_phone` và `users.phone` không đổi, Tingee giả không nhận lời gọi; Owner giữ hai BTC → chỉ `contact_phone` đổi.
- [ ] Hiện thực, chạy test, typecheck, lint. Commit: `feat: người được mời tạo tài khoản trên trang lời mời, số liên hệ BTC là số đăng nhập`.

### Task 5: Gỡ đăng nhập mã email, đường của người mua đã đăng nhập, và `POST /v1/orgs`

Spec: 6.8, 6.9, 6.10 (xóa phiên), đoạn gỡ `POST /v1/orgs` trong 6.2.

**Files:**
- Modify: `apps/api/src/modules/identity/*` (gỡ `sendSignInCode`, `signInWithCode`, endpoint `otp`, `otp/verify`, `sign-in-otp-store.ts` nếu không còn ai dùng; cấu hình plugin `emailOTP` theo spec 6.9), `user-directory.ts` (viết lại ghi chú `email_verified`)
- Modify: `apps/api/src/modules/ordering/orders.controller.ts`, `orders.service.ts`; `apps/api/src/modules/ticketing/shared-tickets.controller.ts` và service
- Modify: `apps/api/src/modules/organizer/organizations.controller.ts`, `organizer.service.ts`
- Create: migration xóa mọi dòng `sessions`
- Create: `apps/api/test/organizer/org-fixtures.ts`; Modify: mọi test đang gọi `post('/v1/orgs')` (khoảng 72 chỗ) và test OTP
- Modify: `apps/api/test/dev-seed/seed.ts` (tài khoản seed có mật khẩu và số điện thoại; in thông tin đăng nhập seed ra console như hiện seed đang làm với email)

**Interfaces:**
- Produces: fixture `createOrg(h, user: { userId: string }, input?: Partial<CreateOrganizationInput>): Promise<CreatedOrganization>` gọi `createOrganizationFor` trong transaction rồi `ensureWithin`, để test giữ được hành vi cũ của `POST /v1/orgs`.
- Gỡ: `POST /v1/orgs`, `OrganizerService.createOrganization`, `GET /v1/me/orders/:code`, `GET /v1/me/orders/:code/live`, `POST /v1/me/orders/:code/payment-link`, `POST /v1/me/tickets/:ticketId/share-link`, `POST /v1/identity/otp`, `POST /v1/identity/otp/verify`. Contracts của các đường này giữ lại tới Task 7 (web còn import).

- [ ] Test thất bại: sáu đường đã gỡ trả 404; checkout và tạo đơn có cookie phiên vẫn lấy người mua từ email trong form (đơn gắn `users.id` của email đó, không phải của phiên).
- [ ] Test thất bại (Review Focus 1): tài khoản đăng ký bằng email của người đã mua vé không đọc được đơn đó qua bất kỳ đường nào không có mã `k`.
- [ ] Chuyển test sang `createOrg`, xóa `otp-login.test.ts`, `sign-in-otp-store.test.ts` (nếu store bị gỡ) và test của các đường đã gỡ; giữ phủ cho hành vi còn sống (đơn theo mã `k`).
- [ ] Hiện thực phần gỡ, migration xóa phiên, sửa seed. Chạy toàn bộ test API, typecheck (web vẫn phải biên dịch), lint.
- [ ] Commit: `refactor: gỡ đăng nhập mã email, đường của người mua đã đăng nhập và POST /v1/orgs`.

### Task 6: Web: đăng ký, đăng nhập, quên mật khẩu, đổi mật khẩu, xác nhận lại

Spec: 6.2 (form), 6.3, 6.5, 6.6.

**Files:**
- Create: `apps/web/app/(public)/dang-ky/{page.tsx,register-form.tsx}`, `apps/web/app/(public)/quen-mat-khau/{page.tsx,reset-form.tsx}`, `apps/web/components/tickee/password-field.tsx`, `apps/web/components/tickee/change-password-dialog.tsx`
- Modify: `apps/web/app/(public)/dang-nhap/{page.tsx,login-form.tsx}`, `apps/web/lib/auth/{api.ts,reauth.ts,return-to.ts}`, `apps/web/components/tickee/{reauth-dialog.tsx,account-menu.tsx}`, `packages/contracts/src/identity.ts` (`REGISTER_PATH = '/dang-ky'`, `FORGOT_PASSWORD_PATH = '/quen-mat-khau'`, thêm vào `FLOW_PATHS`)
- Modify: `apps/web/e2e/{identity-mock.ts,login.spec.ts}`; Create: `apps/web/e2e/{register.spec.ts,forgot-password.spec.ts}`; sửa mọi spec dùng hộp xác nhận lại
- Test: `apps/web/test/` unit cho ánh xạ lỗi form

**Interfaces:**
- Consumes: mọi endpoint và contract của Task 1 đến 3.
- Produces: `signIn`, `register`, `requestPasswordReset`, `confirmPasswordReset`, `changePassword` trong `lib/auth/api.ts`; `requestReauth(password)` trong `lib/auth/reauth.ts`.

- [ ] Viết Playwright thất bại: đăng ký hợp lệ chuyển tới `organizationDashboardPath(organizationId)`; form hiện quy tắc mật khẩu, lỗi tại ô khi thiếu in hoa hoặc ký tự đặc biệt, hai ô mật khẩu không khớp, chưa tích đồng ý; `PHONE_IN_USE`/`EMAIL_IN_USE` hiện tại đúng ô; ô email có dòng "Nên nhập email để tự lấy lại mật khẩu".
- [ ] Playwright thất bại: đăng nhập đúng về `returnTo`; `INVALID_CREDENTIALS` hiện một thông báo chung; `SIGN_IN_LOCKED` hiện thời gian chờ; có link "Quên mật khẩu" và "Đăng ký"; không còn ô mã 6 số.
- [ ] Playwright thất bại: quên mật khẩu hai bước, xong thì về trang đăng nhập với thông báo thành công; có dòng hướng dẫn liên hệ hỗ trợ cho tài khoản không có email. Đổi mật khẩu từ menu tài khoản. Hộp xác nhận lại là một ô mật khẩu, sai thì báo tại chỗ, `REAUTH_LOCKED` hiện thời gian chờ.
- [ ] Hiện thực theo hệ thiết kế sẵn có (`components/ui`, `StatusBanner`); ô mật khẩu có nút hiện/ẩn và `autocomplete` đúng (`new-password`, `current-password`, `username`).
- [ ] Chạy `pnpm --filter @tickee/web test`, `pnpm --filter @tickee/web e2e`, typecheck, lint. Commit: `feat: trang đăng ký, đăng nhập mật khẩu, quên mật khẩu và xác nhận lại bằng mật khẩu`.

### Task 7: Web: lời mời, gỡ "Tạo BTC" và phần người mua đăng nhập, hiển thị tài khoản không email

Spec: 6.4, 6.8, 6.11, dòng nhắc dưới form đổi số trong 6.2.

**Files:**
- Modify: `apps/web/app/(public)/loi-moi-btc/invitation-acceptance.tsx`, `apps/web/app/(public)/loi-moi-ctv/checker-invite-acceptance.tsx`; Create: `apps/web/components/tickee/invited-register-form.tsx`
- Delete: `apps/web/app/(dashboard)/tao-btc/`, `apps/web/e2e/create-organization.spec.ts`
- Modify: `apps/web/app/(landing)/landing-cta.tsx`, `apps/web/app/(dashboard)/layout.tsx`, `apps/web/components/tickee/{organization-switcher.tsx,site-header.tsx,account-menu.tsx,dashboard-shell.tsx}`, `apps/web/test/nav.test.ts`
- Modify: `apps/web/app/(buyer)/orders/[code]/*`, `apps/web/lib/order/api.ts`, `apps/web/test/order-access.test.ts`, nơi có nút tạo lại link chia sẻ vé
- Modify: `apps/web/app/(dashboard)/btc/[orgId]/thanh-vien/members-manager.tsx`, `…/su-kien/[eventId]/checker-list.tsx`, `…/tai-khoan-nhan-tien/phone-form.tsx`
- Modify: `packages/contracts` (gỡ contract OTP đăng nhập, `me/orders`, share-link, `CreateOrganizationRequest` nếu không còn ai dùng), `apps/web/e2e-fullstack/{login.spec.ts,sign-in.ts,paid-order.spec.ts}`, các spec e2e liên quan

**Interfaces:**
- Consumes: `POST /v1/identity/register-invited`, `Me`/`UserContact` có `email: string | null`, `phone`, `name`.

- [ ] Playwright thất bại: trang lời mời Admin khi chưa đăng nhập có "Đăng nhập" và "Tạo tài khoản"; form tạo tài khoản hiện email của lời mời ở dạng chỉ đọc, gửi xong vào dashboard của BTC. Trang lời mời CTV tương tự, email tùy chọn, xong thì vào màn soát vé.
- [ ] Playwright thất bại: trang chủ khi chưa đăng nhập có nút dẫn tới `/dang-ky`; `/tao-btc` trả 404; tài khoản không thuộc BTC nào thấy "Tài khoản này chưa thuộc ban tổ chức nào" và không có nút tạo BTC; bộ chuyển BTC không còn mục "Tạo BTC".
- [ ] Playwright thất bại: trang đơn không có `k` hiện trạng thái "Mở đơn bằng link trong email" thay vì chuyển sang đăng nhập; trang vé chia sẻ không còn nút tạo lại link. `order-access.test.ts` viết lại cho một đường duy nhất.
- [ ] Playwright thất bại: thành viên và CTV không có email hiện tên và số điện thoại; menu tài khoản hiện tên, số điện thoại, email nếu có; form đổi số có dòng "Số này cũng là số đăng nhập của bạn".
- [ ] Hiện thực; gỡ contract không còn dùng; viết lại bộ fullstack theo luồng mật khẩu (đăng ký qua form thay cho OTP qua Mailpit).
- [ ] `grep -ri "tingee" ` trên các chuỗi giao diện mới: không có. Chạy web test, e2e, typecheck và lint toàn repo, test API.
- [ ] Commit: `feat: tạo tài khoản trên trang lời mời, gỡ trang Tạo BTC và phần người mua đăng nhập`.
