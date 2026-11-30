---
title: 'Xác thực URL IPN của Tingee (url-validation) và tunnel ngrok để nhận IPN UAT thật ở local'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
baseline_commit: '387c6c31b2d129edfe9927b948c3a38cc48d78fa'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Khi tạo mới hoặc đổi URL IPN trên portal Tingee, Tingee gửi request xác thực tới URL (header
`webhook-type: url-validation`, body `{"event":"url-validation","plainToken":"…","timestamp":<UNIX ms>,"clientId":"…"}`)
và chỉ lưu URL khi nhận HTTP 200 kèm `{"plainToken","encryptedToken"}`, với
`encryptedToken = hex(HMAC_SHA256(secret, plainToken))` (developers.tingee.vn/docs/webhook, mục "Xác thực URL webhook").
Handler IPN hiện coi request này là IPN thường (thiếu `x-signature` → 401), nên BTC không lưu được URL IPN của Tickee
trên portal Tingee thật và Tickee không nhận được IPN thật. Ở local, Tingee UAT không gọi được `localhost`.

**Approach:** Cùng endpoint `POST /v1/payments/tingee/ipn/:ipnKey`, nhận diện request xác thực trước bước kiểm chữ ký IPN
và trả `{plainToken, encryptedToken}`, ký bằng Secret Token của credential Tingee hiện hành mà BTC đã nhập vào Tickee.
Trang Tài khoản nhận tiền hướng dẫn BTC bật quyền "Xác thực webhook" cho chính credential đó. Thêm tunnel ngrok chỉ mở
đường IPN (`pnpm tunnel:ipn`) và hướng dẫn README để nhận IPN Tingee UAT thật ở local.

**Quyết định (Mason, 30/11/2026):** secret ký `encryptedToken` là Secret Token của credential Tingee hiện hành
(`retired_at IS NULL`) của BTC sở hữu `ipnKey`, chọn theo `clientId` trong body (phương án A). BTC bật quyền "Xác thực
webhook" cho chính credential đã nhập vào Tickee (portal cho một credential mang nhiều quyền, như "Cổng thanh toán" và
"Tài khoản & Định danh" ở hướng dẫn hiện có). Không thêm cột, không migration.

## Boundaries & Constraints

**Always:**
- Tra BTC theo `ipnKey` trước khi đọc body (lạ → 404 như hiện tại); body đọc bằng `readRawBody` giới hạn 64 KB (413).
- Request là xác thực khi header `webhook-type` (không phân biệt hoa thường) là `url-validation`, hoặc body là JSON có
  `event: "url-validation"`. Nhận diện ngay sau khi đọc body, trước `checkIpnSignature`.
- Phản hồi xác thực: HTTP 200, JSON đúng hai khóa `plainToken` (y nguyên giá trị nhận) và `encryptedToken` (hex thường,
  64 ký tự). Không redirect.
- Request xác thực không ghi `payment_events`, `review_items`, không đổi Đơn, không ghi nhận vào `IpnFailureMonitor`
  (kể cả khi từ chối): đây là lỗi cấu hình lúc BTC thiết lập, không phải IPN lỗi.
- Không log `plainToken`, `encryptedToken`, secret hay body; log từ chối chỉ `{organizationId, reason}` (và tên trường lỗi).
- `plainToken` phải khớp `^[A-Za-z0-9_-]{1,256}$` (Tingee gửi chuỗi hex ngẫu nhiên), để endpoint không ký chuỗi tùy ý.
- IPN thường giữ nguyên hành vi; mọi test IPN hiện có xanh.
- Tunnel ngrok chỉ chuyển tiếp đường bắt đầu bằng `/v1/payments/tingee/ipn/`; đường khác ngrok trả 404, không tới api.

**Never:**
- Không hướng dẫn đổi `API_PUBLIC_URL` sang URL ngrok: better-auth (`baseURL`, cookie Secure), callback Google và Google
  Sheets dùng biến này, đổi sẽ hỏng đăng nhập local. URL dán vào Tingee = URL ngrok + `/v1/payments/tingee/ipn/{ipnKey}`
  (`ipnKey` lấy từ ô "URL IPN" ở trang Tài khoản nhận tiền).
- Không bắt buộc `x-signature` ở request xác thực: tài liệu Tingee không nêu công thức ký cho request này.
- Không làm xác thực bằng domain (DNS TXT `_tingee-verification`).
- Không mô phỏng `url-validation` ở Tingee fake (fake không xác thực URL khi nhập Đường dẫn IPN).
- Không đóng action item E3-3: việc này chỉ mở đường nhận IPN thật; lưu body IPN thật làm fixture vẫn thuộc E3-3.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Xác thực đúng | header `webhook-type: url-validation`, body hợp lệ, `clientId` = Client ID của credential hiện hành của BTC | 200 `{"plainToken":"<y nguyên>","encryptedToken":"<hex HMAC-SHA256 bằng Secret Token của credential đó>"}` | — |
| Không có `clientId` | như trên, body không có `clientId` (hoặc rỗng) | 200, ký bằng credential hiện hành của BTC | — |
| `clientId` không khớp | `clientId` khác credential hiện hành (key đã thay, key BTC khác, key lạ) | 400 `VALIDATION_FAILED`, không có `encryptedToken` | log warn `{organizationId, reason: 'url_validation_client_mismatch'}` |
| BTC chưa có credential hiện hành | `ipnKey` của BTC chưa kết nối hoặc mọi credential đã thay | 400 `VALIDATION_FAILED` | log warn `{organizationId, reason: 'url_validation_no_credential'}` |
| `ipnKey` lạ | request xác thực tới `ipnKey` không thuộc BTC nào | 404 `NOT_FOUND`, không đọc body | log warn `unknown_ipn_key` như hiện tại |
| Body hỏng | header `url-validation`; body không phải JSON, thiếu `plainToken`, hoặc `plainToken` sai dạng | 400 `VALIDATION_FAILED`, không có `encryptedToken` | log warn `{organizationId, reason: 'url_validation_invalid_body', fields}` |
| Body quá lớn | header `url-validation`, body > 64 KB | 413 | như IPN |
| Nhận diện theo body | không có header `webhook-type`, body `event: "url-validation"` hợp lệ | xử lý như request xác thực | — |
| IPN thường | không header `webhook-type`, body IPN đã ký | như hiện tại (200 ACK / 401 / 400) | như hiện tại |

</frozen-after-approval>

## Code Map

- `apps/api/src/modules/payment/ipn.controller.ts` -- `TingeeIpnController.handle`: `ipnRecipientOf` → `readRawBody` →
  `checkIpnSignature` → `parseIpnBody` → `processor.process`. Chèn nhánh xác thực ngay sau `readRawBody`. `receive` trả
  `typeof IPN_ACK`: đổi thành union với phản hồi xác thực. Dùng lại `headerOf`, `AppError`, `IPN_MAX_BODY_BYTES`.
  `receive` ghi `server_error` khi lỗi 5xx: giữ nguyên.
- `apps/api/src/modules/organizer/payout-targets.ts:75-120` -- `IpnCredential {id, secretToken, current}` và
  `ipnRecipientOf` (select `id`, `secretTokenCiphertext`, `retiredAt`). Cột `tingee_credentials.client_id`
  (`organizer/schema.ts:193`).
- `apps/api/src/modules/tingee/signing.ts` -- chỉ phụ thuộc `node:crypto` (fake dùng chung); `sign`/`verifySignature`
  (HMAC-SHA512). Export qua `tingee/index.ts`.
- `apps/api/src/modules/identity/identity.module.ts:44-49` -- parser JSON toàn cục bỏ qua tiền tố `TINGEE_IPN_PATH`:
  không đổi (handler tự đọc byte thô).
- `apps/api/test/payment/ipn.test.ts:1-150` -- mẫu dựng test HTTP: `startTingeeFake`, `createHarness`, `paidReadyOrg`,
  `ipnKeyOf`, credential `MAIN`; `ipn-fixtures.ts` có `ipnPath`.
- `apps/api/test/tingee/signing.test.ts` -- test đơn vị của `signing.ts`.
- `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/linked-view.tsx:295-340` -- thẻ "Cấu hình trên Tingee"
  (ô URL IPN + checklist hai bước, câu dẫn "Làm hai bước này…"); prop `credential: TingeeCredentialSummary | null` có
  `clientIdMasked`. `apps/web/e2e/payout-account.spec.ts:639-647, 691` kiểm số bước và bước theo vị trí (`nth`).
- `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/shared.tsx:57-70` -- hướng dẫn "Chưa có tài khoản Tingee?",
  bước 3 liệt kê quyền cấp cho API key ("Cổng thanh toán", "Tài khoản & Định danh").
- `README.md:215` -- mục "Thanh toán Đơn có phí ở local"; mục mới đặt ngay sau.
- `package.json` (gốc), `scripts/` -- nơi đặt script tunnel. api nghe `PORT=3001` (`.env`). ngrok 3.34 đã cài, đã có
  authtoken, chưa cấu hình domain riêng.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/src/modules/organizer/payout-targets.ts` -- thêm `clientId` vào `IpnCredential` và select của
  `ipnRecipientOf` -- để chọn credential theo `clientId` của request xác thực.
- [x] `apps/api/src/modules/tingee/signing.ts` (+ `index.ts`) -- thêm hàm `urlValidationToken(secret, plainToken)` trả hex
  thường của HMAC-SHA256 -- dùng chung cho controller và test.
- [x] `apps/api/src/modules/payment/ipn-url-validation.ts` (mới) -- hàm thuần: nhận diện request xác thực (header/body),
  parse body bằng zod, kiểm dạng `plainToken`, chọn secret, trả phản hồi hoặc lý do từ chối kèm tên trường -- test được
  không cần HTTP.
- [x] `apps/api/src/modules/payment/ipn.controller.ts` -- nhánh xác thực sau `readRawBody`, trước `checkIpnSignature`;
  từ chối bằng `AppError` 400, log warn theo Matrix, không gọi `IpnFailureMonitor`.
- [x] `apps/api/test/payment/ipn-url-validation.test.ts` (mới) + `apps/api/test/tingee/signing.test.ts` -- mọi dòng
  Matrix qua HTTP; vector HMAC-SHA256 cố định tính độc lập (`openssl dgst -sha256 -hmac`); kiểm không có
  `payment_events` mới và không ghi `ipn_failures`.
- [x] `linked-view.tsx` + `shared.tsx` + `e2e/payout-account.spec.ts` -- thêm bước đầu vào checklist "Cấu hình trên
  Tingee": ở API Credentials bật quyền "Xác thực webhook" cho key Tingee đang kết nối với Tickee (kèm Client ID che khi
  có), trước khi dán URL IPN; câu dẫn thành "ba bước"; hướng dẫn "Chưa có tài khoản Tingee?" thêm quyền "Xác thực
  webhook"; cập nhật e2e (số bước, chỉ số `nth`, nội dung bước mới) -- Tingee chỉ lưu URL IPN khi credential có quyền này.
- [x] `scripts/ngrok-tingee-ipn.yml` (mới) + `package.json` gốc -- traffic policy ngrok trả 404 cho đường ngoài
  `/v1/payments/tingee/ipn/`; script `tunnel:ipn` = `ngrok http 3001 --traffic-policy-file scripts/ngrok-tingee-ipn.yml`.
- [x] `README.md` -- mục "Nhận IPN Tingee UAT thật qua ngrok": `.env` trỏ UAT, `pnpm dev` + `pnpm tunnel:ipn`, ghép URL
  ngrok với `ipnKey`, dán vào portal Tingee, cảnh báo không đổi `API_PUBLIC_URL`, tắt tunnel khi xong.

**Acceptance Criteria:**
- Given api đang chạy và `pnpm tunnel:ipn`, when POST request xác thực tới `<URL ngrok>/v1/payments/tingee/ipn/<ipnKey>`,
  then nhận 200 với `encryptedToken` đúng (kiểm bằng curl và `openssl`).
- Given tunnel đang mở, when gọi `<URL ngrok>/healthz` hay `<URL ngrok>/v1/auth/get-session`, then ngrok trả 404 và api
  không nhận request.
- Given mọi test IPN hiện có, when chạy bộ test api, then xanh.

## Implementation Notes

- Cài đặt (30/11/2026) theo spec; lựa chọn không có trong spec: policy ngrok chỉ cho qua đúng một đoạn `ipnKey`
  (`^/v1/payments/tingee/ipn/[A-Za-z0-9_-]{1,128}$`, chặn cả `..`, `%2F`, đường lồng); README mục "Hai bẫy của `.env`
  local" bỏ câu cho phép đặt `API_PUBLIC_URL` bằng URL tunnel (trái Never của spec); kiểm body trước credential (BTC
  không credential mà body hỏng → `url_validation_invalid_body`); không kiểm `event` khi đã có header, không kiểm
  `timestamp`.
- Kiểm ở step-03: lần chạy thứ hai của `ipn-url-validation.test.ts` đỏ ở `beforeAll` (unique `tingee_ipn_key`): test tự
  đặt `ipnKey` bằng `orgId.slice(0, 8)`, mà 8 ký tự đầu của UUIDv7 chỉ đổi khoảng 65 giây một lần, DB test giữ dữ liệu
  giữa các lần chạy. Sửa thành nguyên `orgId`; chạy hai lần liền: 15/15 xanh cả hai.
- `pnpm tunnel:ipn` trước api thật chưa chạy được ở lượt cài đặt (classifier quyền chặn subagent mở tunnel tới api dev);
  policy đã kiểm bằng `ngrok http 3999` trước một echo server.
- Kiểm thủ công (30/11/2026): `pnpm tunnel:ipn`, curl request xác thực qua URL ngrok và một đường ngoài IPN, so
  `encryptedToken` với openssl — đạt. Agent chạy `pnpm tunnel:ipn` trước api `pnpm dev` (cổng 3001), curl qua
  `https://rhoda-raptorial-trey.ngrok-free.dev`.
- Kiểm thủ công (30/11/2026): AC request xác thực tới `<URL ngrok>/v1/payments/tingee/ipn/<ipnKey>` → 200 với
  `encryptedToken` đúng — đạt. BTC demo (`demo-btc-ipn-key-seedQ`, `clientId` đúng): 200, `encryptedToken` khớp
  `openssl dgst -sha256 -hmac`; `clientId` sai: 400 `VALIDATION_FAILED`; BTC "test" (key UAT thật, không `clientId`): 200.
- Kiểm thủ công (30/11/2026): AC `<URL ngrok>/healthz`, `/v1/auth/get-session` → ngrok trả 404, api không nhận — đạt.
  `/healthz`, `/v1/auth/get-session`, `/v1/orgs`, `/`, `/v1/payments/tingee/ipn/`, `/v1/payments/tingee/ipn/<key>/x`: 404
  `text/plain` "Not Found" của policy ngrok (lỗi của api là JSON; `/healthz` gọi thẳng api trả 200).

## Spec Change Log

## Review Triage Log

Lượt 1 (30/11/2026). BH = Blind Hunter, ECH = Edge Case Hunter, VG = Verification Gap.

| # | Nguồn | Điểm | Verdict | Bằng chứng | Hướng |
|---|---|---|---|---|---|
| 1 | BH | README không nói bẫy WAF chặn `returnUrl` localhost ở create-link | false | Thử create-link UAT không credential (30/11): `returnUrl` `http://localhost:3000/…` và `https://example.com/…` cùng tới logic ứng dụng (HTTP 200, code 90); WAF chỉ thấy ở production | bác |
| 2 | BH | Bảng điều khiển ngrok giữ body (email người mua, token) | false | Inspector chỉ nghe 127.0.0.1 trên máy dev, giữ trong bộ nhớ; cùng máy đã có các dữ liệu này trong Postgres local; không lộ ra ngoài | bác |
| 3 | BH | Dọn dẹp không nhắc trả "Đường dẫn IPN" trên portal; merchant UAT dùng chung | low | Tunnel tắt thì Tingee gửi lại tới URL chết; mỗi merchant một Đường dẫn IPN | patch |
| 4 | BH | Chẩn đoán chỉ nói log api, bỏ lỗi không tới api (404 policy, 502, `unknown_ipn_key`) | low | README bước 4 chỉ nêu `url_validation_*` | patch |
| 5 | BH, ECH | `clientId` `.max(256)` hẹp hơn Client ID được lưu (512) | low | `TINGEE_KEY_MAX_LENGTH = 512` (`packages/contracts/src/organizer/payout-account.ts:41`); key 257–512 ký tự bị coi là body hỏng | patch |
| 6 | BH | JSDoc `isUrlValidationRequest` nói `webhook-type` khác là IPN thường, code thì body `event` vẫn thắng | low | Test hàm thuần khẳng định `('payment', '{"event":"url-validation"}')` → `true`; code đúng Matrix, chỉ tài liệu sai | patch |
| 7 | BH | Endpoint ký HMAC không giới hạn tần suất, không cảnh báo | low | Không có chỗ nào của Tingee dùng HMAC-SHA256(secret, chuỗi người gọi chọn) để xác thực ngoài bước này (Design Notes); giới hạn tần suất thêm bảng/helper mới (E5-5) | bác |
| 8 | BH | `PLAIN_TOKEN_PATTERN` rộng hơn hex; không có fixture request thật | maybe-false | Phần "rộng hơn" không gây hại cụ thể; phần định dạng thật chưa kiểm gộp với #18–#20 | defer (E3-3) |
| 9 | BH | Thông báo 400 lộ trạng thái credential cho người cầm `ipnKey` | false | Mã 200/400 đã lộ việc BTC có key (gửi không `clientId` là thấy); Client ID không phải secret | bác |
| 10 | BH | Log không nêu credential nào ký hay được chờ | low | BTC chỉ có một credential hiện hành; reason đủ chẩn đoán; sửa cần trả thêm trường từ hàm thuần | bác |
| 11 | BH | Body parse JSON nhiều lần, trước khi xác thực | low | `JSON.parse` ≤ 64 KB không đáng kể; Matrix yêu cầu nhận diện theo body | bác |
| 12 | BH | Curl kiểm tay không có `clientId` | low | Body curl ở README chỉ có `event`, `plainToken` | patch |
| 13 | BH | Test log thành công khớp mọi dòng info của BTC | low | `logsWith({organizationId}).some(level === 30)` không so message | patch |
| 14 | BH | Ca `' url-validation '` qua HTTP không chạm `.trim()` | low | Parser HTTP của Node bỏ khoảng trắng hai đầu giá trị header | patch |
| 15 | BH | Timer 5 giây của ca body treo không được xóa | low | `setTimeout(… reject …, 5_000)` không giữ handle | patch |
| 16 | BH | E2E không phủ bước 1 khi `credential` null | low | Nhánh hiếm (đã liên kết mà không có credential hiện hành); cần dựng fixture e2e mới | bác |
| 17 | BH, ECH | Policy không chặn method khác POST; cổng 3001 cố định; không nêu phiên bản ngrok tối thiểu | false (method), low (cổng, phiên bản) | GET tới đường IPN: api không có route GET → 404. Script pnpm không nạp `.env` nên `${PORT:-3001}` không đọc được `PORT` của `.env`; README ghi api ở 3001; ngrok báo lỗi rõ nếu không hiểu cờ | bác |
| 18 | ECH | `clientId` có khoảng trắng hai đầu bị coi là không khớp | maybe-false | Client ID lưu đã trim (`payout-account.ts:48`); chưa biết Tingee có gửi kèm khoảng trắng không | defer (E3-3) |
| 19 | ECH | Không header mà `event` khác hoa thường thì rơi vào IPN (401) | maybe-false | Tài liệu nói Tingee gửi header `webhook-type`; chưa thấy request thật | defer (E3-3) |
| 20 | ECH | `plainToken` thật có thể ngoài `[A-Za-z0-9_-]` | maybe-false | Tài liệu ghi "random hex string"; chưa thấy request thật | defer (E3-3) |
| 21 | VG | Policy ngrok không có kiểm tra tự động | medium (gap) | Grep `ngrok-tingee-ipn` chỉ thấy `package.json`; sửa policy sai vẫn qua mọi test | defer |
| 22 | ECH | Credential đã thay không giải mã được → xác thực URL trả 500, đếm `server_error` | low | Có từ trước (`ipnRecipientOf` giải mã mọi credential, IPN cũng vậy); chỉ xảy ra khi đổi giá trị phiên bản khóa, README cấm | bác |

## Design Notes

- Nhận diện trước `checkIpnSignature` vì Tingee không ký request xác thực theo công thức IPN; sau tra `ipnKey` để URL lạ
  vẫn 404 và không đọc body.
- Chỉ credential hiện hành: credential đã thay có thể đã lộ (lý do thường gặp để đổi key). Body không có `clientId` vẫn
  ký bằng credential hiện hành (tài liệu chỉ bỏ `clientId` khi URL thuộc domain đã xác thực; ký thêm không lộ gì hơn ca
  có `clientId`, vì Client ID không phải secret).
- 400 thay vì 401: 401 làm `IpnFailureMonitor` đếm `signature` và có thể bắn cảnh báo vận hành vì một BTC cấu hình sai.
- Giới hạn dạng `plainToken` vì endpoint công khai trả HMAC của secret BTC trên chuỗi người gọi chọn; HMAC-SHA256 không
  dùng được để giả chữ ký HMAC-SHA512 của API hay IPN, nhưng không có lý do ký chuỗi tùy ý (JSON, có dấu `:`).

## Verification

**Commands:**
- `pnpm --filter @tickee/api exec vitest run test/payment test/tingee` -- expected: xanh.
- `pnpm typecheck` -- expected: không lỗi.
- `pnpm --filter @tickee/web exec playwright test e2e/payout-account.spec.ts` (sau khi build web) -- expected: xanh.

**Manual checks (if no CLI):**
- `pnpm tunnel:ipn`, curl request xác thực qua URL ngrok và một đường ngoài IPN, so `encryptedToken` với
  `printf %s <plainToken> | openssl dgst -sha256 -hmac <secret>`.
