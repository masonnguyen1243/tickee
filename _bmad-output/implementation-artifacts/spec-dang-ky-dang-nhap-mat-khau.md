# Đăng ký và đăng nhập bằng mật khẩu, đăng ký tạo luôn BTC và merchant con

Ngày: 2026-12-03. Nhánh: `feat/master-merchant-bank-link` (làm trước Task 7 đến 11 của kế hoạch đợt 2).

## 1. Ý định

Hiện ai cũng đăng nhập bằng mã OTP gửi về email, rồi vào trang "Tạo BTC" riêng; merchant con được mở sau khi tạo BTC. Chủ sản phẩm muốn:

- Đăng ký là một form duy nhất thu đúng thông tin dùng để tạo merchant con, và đăng ký xong thì tài khoản, BTC và merchant con cùng được tạo.
- Đăng nhập bằng số điện thoại hoặc email, cộng mật khẩu.
- Bước tạo BTC riêng không còn, nên cũng không còn tạo merchant con ở đó.
- Người mua vé không có tài khoản và không bao giờ đăng nhập: họ điền thông tin ở bước thanh toán, nhận vé và mã QR qua email.

## 2. Quyết định của chủ sản phẩm

1. Một tài khoản đăng ký là một BTC. Trang "Tạo BTC" bị bỏ.
2. Form đăng ký: tên và số điện thoại bắt buộc, email không bắt buộc.
3. Đăng nhập bằng số điện thoại hoặc email, cộng mật khẩu.
4. Giữ thư viện Better Auth, bật đăng nhập mật khẩu của nó (Cách 1, xem mục 5).
5. Người mua vé không đăng nhập, không có tài khoản nhìn thấy được.

Các mục còn lại trong tài liệu này là lựa chọn của người viết spec, đánh dấu **[tự quyết]** ở chỗ đáng chú ý.

## 3. Mục tiêu, ngoài phạm vi, điều phải tránh

**Mục tiêu**

- Đăng ký một bước: tạo tài khoản, BTC (người đăng ký là Owner), rồi mở merchant con.
- Đăng nhập bằng số điện thoại hoặc email và mật khẩu.
- Đặt lại mật khẩu qua email cho tài khoản có email; qua CLI quản trị cho tài khoản không có email.
- Xác nhận lại trước thao tác nhạy cảm bằng mật khẩu thay cho mã email.
- Người được mời (Admin của BTC, cộng tác viên soát vé) tạo tài khoản bằng form rút gọn, không tạo BTC.
- Gỡ đăng nhập bằng mã email và mọi đường API chỉ dành cho người mua đã đăng nhập.

**Ngoài phạm vi**

- Xác minh số điện thoại (chưa có kênh SMS). Email không bị bắt xác minh lúc đăng ký; xác minh là bước tự nguyện sau đó (mục 6.5).
- Tài khoản đã có (người được mời) mở BTC riêng của mình. **[tự quyết]** Chưa hỗ trợ trong đợt này.
- Đổi các trường của form thanh toán. Form hiện đã thu tên, số điện thoại, email, tuổi, giới tính và các câu hỏi do BTC tự đặt.
- Trang gửi báo cáo sự kiện của người mua (`/e/[slug]/report`) hiện đòi đăng nhập. Đợt này giữ nguyên, nên trên thực tế chỉ người có tài khoản mới gửi được. Cần một quyết định riêng sau.
- Đổi số điện thoại hoặc email đăng nhập sau khi đăng ký.

**Điều phải tránh**

- Mật khẩu Tickee của người dùng bị gửi sang Tingee, ghi vào log, vào audit hay vào payload job.
- Địa chỉ email nội bộ (mục 6.1) hiện ra giao diện, bị gửi thư, hoặc dùng để đăng nhập được.
- Đăng ký bằng email của người khác mà xem được đơn hay vé của họ.
- Trang đăng nhập hoặc đăng ký cho biết một số điện thoại hay email đã có tài khoản hay chưa, ngoài chỗ không tránh được (form đăng ký báo trùng).
- Một lần bấm đăng ký sinh hai merchant con.

## 4. Hiện trạng liên quan

- `apps/api/src/modules/identity/`: Better Auth với plugin `emailOTP`; web chỉ gọi `/v1/identity/*` (`otp`, `otp/verify`, `me`, `consent`, `sign-out`), mọi đường `/v1/auth/*` bị chặn (`auth-http-gate.ts`). Bảng `users` có `email` bắt buộc và duy nhất, `name` mặc định rỗng, không có số điện thoại; `accounts.password` luôn `null`.
- `identity/reauth.*`: xác nhận lại bằng mã email (`POST /v1/identity/reauth/email-code`, `POST /v1/identity/reauth`), cấp token dùng một lần. Nơi tiêu token: chuyển quyền Owner (`members.service.ts`), tài khoản nhận tiền (`payout-account.service.ts`), tài khoản nhận tiền theo sự kiện (`flows/event-payout.flow.ts`).
- `organizer.service.ts` `createOrganization`: tạo BTC, thêm Owner, ghi audit, rồi `merchants.ensureWithin(orgId)`. `assertPhoneFree` (`contact-phone.ts`) chỉ chặn số đang thuộc một BTC có merchant `ready`; chỉ mục duy nhất phía BTC cũng chỉ phủ trạng thái `ready`. Tài khoản đăng nhập bằng mã email không có dòng `accounts` nào. `MerchantProvisioner` đã chống tạo trùng (claim trong DB cộng single-flight).
- Người mua: `findOrCreateUserByEmail` tạo một dòng `users` theo email nhập ở thanh toán, không có phiên. `orders.user_id`, `tickets.user_id` trỏ vào dòng đó. Đường dành cho người mua đã đăng nhập: `GET /v1/me/orders/:code`, `…/live`, `POST …/payment-link`, `POST /v1/me/tickets/:ticketId/share-link`; checkout là `@OptionalAuth()` và lấy người mua từ phiên nếu có.
- Lời mời Admin gắn với email (`loi-moi-btc`, lỗi `InvitationEmailMismatch`). Lời mời cộng tác viên là link theo sự kiện (`loi-moi-ctv`), nhận khi đã đăng nhập.
- Web: `(public)/dang-nhap`, `(public)/dong-y`, `(dashboard)/tao-btc`, `components/tickee/reauth-dialog.tsx`, `(buyer)/buyer-gate.tsx`.

## 5. Các cách đã cân nhắc

**Cách 1 (đã chọn): giữ Better Auth, bật `emailAndPassword`.** Số điện thoại lưu thêm trên `users`. Tài khoản không nhập email mang một địa chỉ nội bộ để thỏa ràng buộc của thư viện. Đăng nhập và đăng ký đi qua API của Tickee, bên trong gọi `auth.api.*`. Giữ nguyên phiên, cookie, băm mật khẩu, các guard. Điểm yếu: phải bảo đảm địa chỉ nội bộ không lọt ra ngoài.

**Cách 2: bỏ Better Auth, tự viết.** Email thật sự để trống được, nhưng phải viết lại phiên, cookie, băm mật khẩu và sửa mọi chỗ kiểm phiên. Bị loại vì viết lại lớp bảo mật đang chạy ổn để đổi lấy cùng một kết quả.

**Cách 3: plugin `username` hoặc `phoneNumber` của Better Auth.** Vẫn đòi email trên `users`, và plugin số điện thoại dựa vào OTP qua SMS. Không bớt được gì so với Cách 1.

## 6. Thiết kế

### 6.1 Tài khoản

- `users` thêm cột `phone` (text, có thể `null`, duy nhất khi khác `null`, dạng chuẩn hóa như `ContactPhone`: 10 số bắt đầu bằng `0`).
- Tài khoản không nhập email mang địa chỉ nội bộ `u-<uuid ngẫu nhiên>@no-email.tickee.invalid`. Một hàm duy nhất trong `identity` trả lời "email thật của tài khoản này là gì" (trả `null` với địa chỉ nội bộ); `Me`, `userContacts` và mọi nơi gửi thư phải đi qua nó. `Me.email` thành `string | null`, thêm `Me.phone` và `Me.name`.
- Ba loại dòng `users`:
  - **Tài khoản đăng nhập được:** có mật khẩu (`accounts` với `provider_id = 'credential'`).
  - **Dòng người mua:** tạo bởi `findOrCreateUserByEmail`, không mật khẩu, không số điện thoại, không bao giờ có phiên. Chỉ là khóa nội bộ cho đơn và vé.
  - **Tài khoản cũ** từng đăng nhập bằng mã email: không mật khẩu cho tới khi đặt lại (mục 6.5).
- Mật khẩu: 8 đến 128 ký tự, không quy tắc thành phần **[tự quyết]**. Băm bằng mặc định của Better Auth.

### 6.2 Đăng ký BTC

`POST /v1/identity/register`, không cần phiên.

Thân: `name` (tên ban tổ chức, quy tắc như `OrganizationName`), `phone` (như `ContactPhone`), `email` (tùy chọn, như `ContactEmail`), `address` (tùy chọn, như `ContactAddress`), `password`, `consent: true` (bắt buộc là `true`).

Các bước:

1. Giới hạn tần suất theo IP (mục 6.7).
2. Từ chối `PHONE_IN_USE` nếu số điện thoại đã thuộc một tài khoản (`users.phone`, có chỉ mục duy nhất làm chốt chặn khi hai yêu cầu đua nhau) hoặc không qua `assertPhoneFree` (số của một BTC đã có merchant `ready`). Số chỉ trùng với số liên hệ của một BTC cũ chưa `ready` thì vẫn cho đăng ký; merchant khi đó đi theo luật `conflict` sẵn có. Từ chối `EMAIL_IN_USE` nếu email đã thuộc một tài khoản đăng nhập được hoặc một tài khoản cũ.
3. Nếu email trùng một **dòng người mua**: dùng lại chính dòng đó (gắn tên, số điện thoại, mật khẩu) và đặt `email_verified = false`. An toàn vì sau đợt này phiên đăng nhập không còn mở được đơn hay vé nào (mục 6.8). Ngược lại tạo dòng mới, cũng với `email_verified = false`.
4. Trong cùng một transaction với bước tạo hoặc nâng cấp tài khoản: tạo BTC (`name`, `contactPhone = phone`, `contactEmail = email`, `contactAddress = address`), thêm Owner, ghi audit `organization.created`, đặt `consented_at`. Tên tài khoản (`users.name`) bằng tên ban tổ chức **[tự quyết]**.
5. Sau khi commit: cấp phiên (cookie), rồi `merchants.ensureWithin(orgId)`. Merchant lỗi, chậm hoặc `conflict` không làm hỏng đăng ký; trang Tài khoản nhận tiền hiện trạng thái như hiện nay.
6. Trả `201` với `{ organizationId }`; web chuyển tới trang tổng quan của BTC.

Dữ liệu gửi Tingee khi tạo merchant không đổi: `name`, `phoneNumber`, `code`, `fullAddress`, mật khẩu ngẫu nhiên không lưu; không gửi email, không gửi mật khẩu của người dùng.

Hai yêu cầu đăng ký cùng số điện thoại hoặc cùng email chạy đồng thời: ràng buộc duy nhất trong DB giữ một bên thắng, bên thua nhận `PHONE_IN_USE` hoặc `EMAIL_IN_USE`, không lỗi 500.

`POST /v1/orgs` và `OrganizerService.createOrganization` bị gỡ; phần tạo BTC chuyển thành một hàm nhận `tx` để đăng ký gọi. Ba điểm thử lại merchant còn lại giữ nguyên (tổng quan tài khoản nhận tiền, tạo phiên liên kết, đổi số liên hệ). Số liên hệ của BTC và số đăng nhập của Owner là hai giá trị riêng sau lúc đăng ký: đổi số liên hệ không đổi số đăng nhập.

Web: `(public)/dang-ky` với form

```
Tên ban tổ chức      bắt buộc
Số điện thoại        bắt buộc
Email                không bắt buộc, kèm dòng "Nên nhập email để tự lấy lại mật khẩu"
Địa chỉ              không bắt buộc
Mật khẩu
Nhập lại mật khẩu
[ ] Đồng ý chính sách xử lý dữ liệu cá nhân (link tới /chinh-sach-du-lieu)
```

### 6.3 Đăng nhập

`POST /v1/identity/sign-in` với `{ identifier, password }`. `identifier` có `@` thì coi là email (chuẩn hóa như `ContactEmail`), không thì coi là số điện thoại (chuẩn hóa như `ContactPhone`). Địa chỉ thuộc miền nội bộ không bao giờ khớp.

Mọi thất bại (không có tài khoản, tài khoản không có mật khẩu, sai mật khẩu) trả cùng một lỗi `INVALID_CREDENTIALS` với cùng thông báo "Số điện thoại, email hoặc mật khẩu chưa đúng.", và vẫn chạy một lần băm mật khẩu để thời gian phản hồi không lộ việc tài khoản có tồn tại hay không.

Thành công: set cookie phiên, trả `{ consentRequired }` như hiện nay (tài khoản cũ chưa đồng ý vẫn qua trang `dong-y`).

Web: `(public)/dang-nhap` có ô "Số điện thoại hoặc email", ô mật khẩu, link "Quên mật khẩu" và link "Đăng ký". `returnTo` giữ như hiện nay.

### 6.4 Người được mời

- **Admin của BTC:** trang `loi-moi-btc` khi chưa đăng nhập hiện hai lựa chọn: đăng nhập, hoặc tạo tài khoản. Tạo tài khoản là `POST /v1/identity/register-invited` với `{ invitationToken, name, phone, password, consent: true }`; email lấy từ lời mời, không cho nhập. Token lời mời chỉ nằm trong thư gửi tới email đó nên chứng minh được quyền sở hữu email. Email của lời mời đã có tài khoản đăng nhập được thì từ chối và bảo đăng nhập; thuộc một tài khoản cũ chưa có mật khẩu thì từ chối và bảo dùng "Quên mật khẩu"; thuộc một dòng người mua thì dùng lại dòng đó. Tạo xong thì cấp phiên, đặt `email_verified = true` và nhận lời mời luôn.
- **Tài khoản đã đăng nhập nhưng không có email** (đăng ký chỉ bằng số điện thoại) mở link mời Admin: vì token chứng minh quyền sở hữu email, việc nhận lời mời gắn email của lời mời vào tài khoản (`email_verified = true`) nếu email đó chưa thuộc tài khoản nào khác, rồi nhận như thường **[tự quyết]**. Tài khoản đã có email khác với email lời mời vẫn bị `InvitationEmailMismatch` như hiện nay.
- **Cộng tác viên soát vé:** trang `loi-moi-ctv` khi chưa đăng nhập cũng có lựa chọn tạo tài khoản: `POST /v1/identity/register-invited` với `{ checkerInviteToken, name, phone, email?, password, consent: true }`. Email trùng tài khoản đã có thì xử lý như bước 2 và 3 mục 6.2. Tạo xong thì cấp phiên và nhận lời mời soát vé luôn. Endpoint chỉ chạy khi token hợp lệ và còn hạn; không có đăng ký tự do cho tài khoản không phải BTC.
- Cả hai: tên và số điện thoại bắt buộc, không tạo BTC, không gọi Tingee.

### 6.5 Quên mật khẩu và đổi mật khẩu

- **Chỉ email đã xác minh mới đặt lại được mật khẩu** **[tự quyết]**. Lý do: email không bị kiểm lúc đăng ký, nên nếu ai gõ nhầm email, chủ thật của địa chỉ đó sẽ chiếm được tài khoản cùng BTC và tài khoản nhận tiền qua "Quên mật khẩu". Email được coi là đã xác minh khi: tài khoản cũ từng đăng nhập bằng mã email, tài khoản tạo qua lời mời Admin, hoặc người dùng đã làm bước xác minh dưới đây.
- Xác minh email (đã đăng nhập): `POST /v1/identity/email-verification` gửi mã 6 số tới email của tài khoản, `POST /v1/identity/email-verification/confirm` với `{ code }` đặt `email_verified = true`. Cùng thời hạn, số lần sai và giới hạn gửi như mã đặt lại. Web: sau khi đăng ký có email, và trong menu tài khoản khi email chưa xác minh, hiện dòng nhắc "Xác minh email để tự lấy lại mật khẩu" kèm nút gửi mã. Không chặn việc gì khi chưa xác minh.
- `POST /v1/identity/password-reset` với `{ email }`: nếu email thuộc một tài khoản có `email_verified = true` (đăng nhập được hoặc tài khoản cũ, không tính dòng người mua) thì gửi mã 6 số, hết hạn 300 giây, tối đa 5 lần nhập sai. Luôn trả cùng một phản hồi dù email có tài khoản hay không. Dùng lại giới hạn gửi mã hiện có (`OtpRateLimiter`).
- `POST /v1/identity/password-reset/confirm` với `{ email, code, newPassword }`: đúng thì đặt mật khẩu, hủy mọi phiên của tài khoản, không tự đăng nhập. Đây cũng là cách tài khoản cũ đặt mật khẩu lần đầu; tài khoản cũ không có dòng `accounts` nào nên bước này phải tạo dòng credential chứ không chỉ cập nhật.
- Tài khoản không có email hoặc email chưa xác minh: CLI `account:reset-password <số điện thoại>` (chạy bằng quyền như `admin:grant`) in ra một mật khẩu tạm và hủy mọi phiên **[tự quyết]**. Không làm trang quản trị cho việc này trong đợt này.
- `POST /v1/identity/password` (đã đăng nhập) với `{ currentPassword, newPassword }`: đổi mật khẩu, hủy các phiên khác. Web đặt trong menu tài khoản.
- Web: `(public)/quen-mat-khau` hai bước (nhập email, rồi nhập mã và mật khẩu mới), có dòng hướng dẫn liên hệ hỗ trợ cho người không đăng ký email.

Cách hiện thực mã đặt lại (plugin `emailOTP` loại `forget-password`, hay bảng riêng theo mẫu `reauth_codes`) để người xây quyết, miễn giữ đúng các con số trên và chỉ lưu mã ở dạng băm.

### 6.6 Xác nhận lại bằng mật khẩu

`POST /v1/identity/reauth` nhận `{ password }` thay cho mã; đúng thì cấp token như hiện nay (thời hạn, dùng một lần, gắn phiên: không đổi). Sai quá 5 lần liên tiếp thì khóa xác nhận lại của tài khoản 15 phút **[tự quyết]**. Gỡ `POST /v1/identity/reauth/email-code`, bảng `reauth_codes` ngừng dùng. Hộp thoại `reauth-dialog.tsx` thành một ô mật khẩu. Các nơi tiêu token không đổi.

### 6.7 Giới hạn tần suất

Đếm trong Postgres theo mẫu `OtpRateLimiter`, chỉ lưu HMAC **[tự quyết về con số]**:

- Đăng nhập: 5 lần sai liên tiếp cho một `identifier` thì khóa `identifier` đó 15 phút; 30 lần sai trong 15 phút từ một IP thì chặn IP đó 15 phút. Khi bị khóa trả `429` kèm thời gian chờ, kể cả với `identifier` không tồn tại.
- Đăng ký (cả hai endpoint): 5 lần thành công trong 1 giờ mỗi IP.

### 6.8 Gỡ phần của người mua đã đăng nhập

- Gỡ `GET /v1/me/orders/:code`, `GET /v1/me/orders/:code/live`, `POST /v1/me/orders/:code/payment-link`, `POST /v1/me/tickets/:ticketId/share-link`.
- Checkout (`GET /v1/events/:slug/checkout`, `POST /v1/events/:slug/orders`) bỏ qua phiên: người mua luôn là email nhập trong form.
- Web: trang đơn chỉ còn đường theo mã `?k=`; gỡ `BuyerGate` khỏi trang đơn, gỡ nút tạo lại link chia sẻ. Trang báo cáo sự kiện giữ `BuyerGate` (mục 3).
- `findOrCreateUserByEmail` giữ nguyên.

### 6.9 Gỡ đăng nhập bằng mã email

Gỡ `POST /v1/identity/otp`, `POST /v1/identity/otp/verify`, `IdentityService.sendSignInCode`, `signInWithCode`, và phần web tương ứng. Plugin `emailOTP` chỉ còn nếu người xây dùng nó cho mục 6.5; khi đó phải tắt khả năng đăng nhập và tự tạo tài khoản của plugin.

Ghi chú trong `user-directory.ts` về `email_verified = true` phải viết lại cho đúng mô hình mới.

### 6.10 Dữ liệu sẵn có

Migration:

- Thêm `users.phone` và chỉ mục duy nhất.
- Với mỗi tài khoản đang là Owner của đúng một BTC có số liên hệ, và số đó không trùng Owner nào khác: chép số liên hệ vào `users.phone`, và nếu `users.name` rỗng thì chép tên BTC.
- Không tạo mật khẩu cho ai. Tài khoản cũ đặt mật khẩu qua "Quên mật khẩu".
- Xóa mọi dòng `sessions`: phiên mở bằng mã email không có mật khẩu để xác nhận lại, nên mọi người đăng nhập lại sau khi triển khai.
- Dòng người mua (không phiên, không là thành viên BTC nào, không là cộng tác viên) giữ nguyên `email_verified`; giá trị đó không còn ý nghĩa với chúng.

Tài khoản đang là Owner của nhiều BTC vẫn chạy như cũ; quy tắc một tài khoản một BTC chỉ áp cho đăng ký mới. Chuyển quyền Owner giữ nguyên cách chạy.

### 6.11 Những chỗ khác trên web

- Gỡ `(dashboard)/tao-btc`. Các chỗ đang trỏ tới nó (`landing-cta`, `site-header`, `organization-switcher`, layout dashboard; test: `e2e/create-organization.spec.ts`, `test/nav.test.ts`, `e2e-fullstack/login.spec.ts`) trỏ sang `/dang-ky` khi chưa đăng nhập, hoặc bỏ mục đó khi đã đăng nhập.
- Tài khoản đăng nhập mà không thuộc BTC nào (cộng tác viên, Admin đã bị gỡ): layout dashboard hiện trạng thái rỗng "Tài khoản này chưa thuộc ban tổ chức nào" thay vì chuyển sang tạo BTC; cộng tác viên vẫn vào được màn soát vé của sự kiện họ được mời.
- Mọi chỗ hiện email người dùng (menu tài khoản, danh sách thành viên, danh sách cộng tác viên) hiện tên và số điện thoại khi không có email.
- Văn bản mới không chứa chữ "Tingee".

### 6.12 Thư gửi tới tài khoản

Các job gửi thư cho Owner hoặc Admin (đổi tài khoản nhận tiền mặc định, chuyển quyền Owner, cảnh báo, thu hồi Google Sheet, v.v.) bỏ qua người nhận không có email thật và coi là đã xong, không retry.

## 7. Kiểm thử

API (Vitest trên Postgres thật, Tingee giả):

- Đăng ký tạo đúng một tài khoản, một BTC, một Owner, và Tingee giả nhận đúng một lời gọi tạo merchant với đúng `name`, `phoneNumber`, `fullAddress`; thân lời gọi không chứa mật khẩu của người dùng hay email.
- Đăng ký khi Tingee giả lỗi: tài khoản và BTC vẫn có, phiên vẫn được cấp, merchant ở trạng thái chờ.
- Trùng số điện thoại, trùng email, hai đăng ký đồng thời cùng số.
- Đăng ký bằng email của một dòng người mua: dùng lại dòng đó, và phiên mới không đọc được đơn của dòng đó qua bất kỳ đường nào.
- Đăng nhập bằng số điện thoại (kể cả dạng `+84`, có khoảng trắng), bằng email (hoa thường), sai mật khẩu, tài khoản không mật khẩu, địa chỉ nội bộ: ba trường hợp thất bại cho cùng mã lỗi và thông báo.
- Khóa sau 5 lần sai; mở lại sau 15 phút.
- Đặt lại mật khẩu: phản hồi giống nhau cho email có tài khoản, không có tài khoản và chưa xác minh; email chưa xác minh không nhận mã; tài khoản cũ không có dòng `accounts` đặt được mật khẩu rồi đăng nhập được; mã sai, hết hạn, quá số lần; phiên cũ bị hủy.
- Xác nhận lại bằng mật khẩu đúng và sai; các thao tác nhạy cảm hiện có vẫn qua.
- Xác minh email: mã đúng đặt cờ, sau đó đặt lại mật khẩu chạy được.
- Tài khoản không email nhận lời mời Admin: email của lời mời được gắn vào tài khoản; email đó đã thuộc tài khoản khác thì từ chối.
- Người được mời: tạo tài khoản bằng token Admin (email lấy từ lời mời) và token cộng tác viên; token sai hoặc hết hạn bị từ chối; không có BTC hay lời gọi Tingee nào sinh ra.
- Các đường `/v1/me/orders/*`, `/v1/me/tickets/*`, `/v1/identity/otp*`, `/v1/orgs` (POST) trả 404.
- Job gửi thư bỏ qua tài khoản không email.
- `Me` và `userContacts` không bao giờ trả địa chỉ nội bộ.

Web: unit test cho phân loại `identifier` và form; Playwright (API giả) cho đăng ký, đăng nhập, quên mật khẩu, hộp xác nhận lại, hai trang lời mời, trang đơn theo mã. Bộ `e2e-fullstack/login.spec.ts` viết lại theo luồng mật khẩu.

## 8. Để người xây quyết

- Tên file, cách chia service trong `identity`, tên bảng đếm giới hạn.
- Cách hiện thực mã đặt lại mật khẩu (mục 6.5) và cách kiểm mật khẩu cho xác nhận lại.
- Đăng ký gọi `signUpEmail` của Better Auth hay tự chèn `users` và `accounts` bằng hàm băm của thư viện, miễn mọi thứ ở bước 4 mục 6.2 nằm trong một transaction.
- Bố cục chi tiết của các form, theo hệ thiết kế sẵn có.
