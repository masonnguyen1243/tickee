# Master Merchant đợt 2: merchant con, Bank Link, IPN chung, dọn luồng key cũ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** BTC liên kết tài khoản ngân hàng ngay trong Tickee, không nhập key, không cấu hình portal; mọi lời gọi Tingee ký bằng key Master kèm `merchantId`; một IPN chung; xóa hẳn luồng key và Token theo BTC.

**Architecture:** Thêm client Master song song với client cũ (Task 1), chuyển từng nơi gọi sang client mới (Task 3–8), rồi xóa client, bảng và luồng cũ ở Task 10. Trạng thái dịch vụ tách ba cấp: nền tảng (một dòng `platform_payment_state`), BTC (chỉ còn "merchant bị khóa"), tài khoản (`payout_accounts.blocked_at`). Cắt chuyển thẳng bằng một migration ở Task 10.

**Tech Stack:** NestJS 12, Drizzle/Postgres, pg-boss, Zod (`packages/contracts`), Next.js app router + React Query, Vitest trên Postgres thật, Playwright.

**Spec:** `_bmad-output/implementation-artifacts/spec-master-merchant-bank-link.md` (mục 5.1–5.4, 5.7–5.12). Đợt 1 đã làm 5.5, 5.6: `plan-master-merchant-dot-1-uat-va-tai-khoan-theo-su-kien.md`.

**Tiến độ (04/12/2026):** Task 1 đến 6 và Task 8 xong, đã gộp vào `main` qua PR #134, kèm sửa tạo trùng merchant và các phần giao diện làm thêm (mã VA, thẻ tài khoản, bộ lọc, chọn tài khoản ở trình tạo Sự kiện, một URL webhook). **Chưa làm: Task 7, 9, 10, 11 và rà cả nhánh.** Các ô `- [ ]` bên dưới không được đánh dấu lúc làm. Việc hoãn và việc gom về Task 7, 10, 11: `deferred-work.md`.

**Chưa thử UAT.** Mục 6 của spec chưa có kết quả; Mason quyết định làm đợt 2 trước rồi thử một thể. Các giả định dưới đây được viết thành một chỗ dễ đổi, và Task 11 viết hướng dẫn thử:

| Câu ở mục 6 | Giả định trong code | Chỗ đổi nếu sai |
|---|---|---|
| 1. `create-link` bằng key Master + `merchantId` | Chạy được, không cần thêm VA vào danh sách cho phép | `master.client.ts` `createPaymentLink` |
| 2. IPN về webhook của Master, ký bằng secret Master | Đúng | `ipn.controller.ts` |
| 3. `create-bank-link-session` có đòi `shopId` | Không. Bật `TINGEE_BANK_LINK_REQUIRES_SHOP=true` thì tạo shop trước | env |
| 4. `merchant/get-paging` trả `code`, `creationTime` | Có `code`. Thiếu `code` hoặc không thấy merchant thì coi là `conflict` | `merchant-provisioning.ts` |
| 7. Mã 1033 | Tính theo merchant con | `errors.ts` |

## Đính chính sau khi đọc tài liệu Tingee (02/12/2026)

Nguồn và chi tiết: `tham-chieu-api-tingee-master-merchant.md`. Các điểm dưới đây thay cho nội dung tương ứng trong từng task.

- **Task 3:** `merchant/get-paging` không trả `code`. Merchant được coi là vừa tạo khi `creationTime` không sớm hơn thời điểm gọi `merchant/create` quá 120 giây; `code` nếu có thì phải khớp. Không gửi `email`. Gửi địa chỉ ở `fullAddress` (cắt 250 ký tự). Gửi `password` ngẫu nhiên, không lưu.
- **Task 5:** `disallowedBanks` nhận mã ngân hàng, không phải BIN: thêm `TingeeMasterClient.listBanks(): Promise<{ code: string; bin: string }[]>` (`GET /v1/get-banks`, trả thẳng một mảng), tra mã theo `BLOCKED_BANK_BINS`, nhớ đệm trong tiến trình; tra không được thì bỏ `disallowedBanks` và vẫn chặn theo BIN lúc kích hoạt. Bỏ env `TINGEE_BANK_LINK_SCRIPT_URL`; thêm `bankLinkScriptUrl(baseUrl: string): string` trong module `tingee` (host `uat-open-api.tingee.vn` → `https://uat-bank-link.tingee.vn/js/tingee-bank-link.js`; `open-api.tingee.vn` → `https://bank-link.tingee.vn/js/tingee-bank-link.js`; host khác → `<origin của baseUrl>/js/tingee-bank-link.js`, tức Tingee giả). Webhook có thêm `type: 'bank-link'` và `shopId`; nhận diện webhook bằng `type` trong body hoặc header `webhook-type`.
- **Task 6:** SDK có các callback `onSuccess`, `onFailed`, `onCancelled`, `onError`, `onClose`. `openBankLink` trả `{ vaAccountNumber }`, `'closed'` (người dùng đóng), hoặc `{ failed: string }` (ngân hàng từ chối, kèm `errorMessage`). Ngân hàng từ chối hiện "Liên kết chưa xong." và "Thử lại"; không hiện nguyên văn `errorMessage` của SDK.
- **Task 11:** hướng dẫn UAT ghi rõ key Master phải có quyền Bank, cổng thanh toán và "Xác thực webhook"; hai webhook cấu hình kiểu chứng thực API Credentials bằng key Master; và câu hỏi về danh sách tài khoản cho phép của cổng thanh toán (mã `2023`).

## Đính chính sau phần đăng ký/đăng nhập bằng mật khẩu (04/12/2026)

Task 1–6 đã xong (tới `f2f0a4e`). Giữa chừng, phần đăng ký/đăng nhập bằng mật khẩu được làm trước (`cc6d86c..d48adbb`, kế hoạch `plan-dang-ky-dang-nhap-mat-khau.md`). Còn lại Task 7–11; các điểm dưới đây thay cho nội dung tương ứng trong từng task. Đã đối chiếu ngày 04/12: mọi file "Modify"/"Delete" nêu ở Task 7–10 còn tồn tại, và các hàm "Consumes" (`platformReason`, `getMerchantServiceStatus`, `organizationOfMerchant`, `merchantIdOf`, `verifyWebhook`, `urlValidationReply`, `getGatewayOrder`) đã có trong `src`.

- **Số migration:** migration mới nhất là `0055_sign_in_locks`. Task 9 dùng `0056_drop_token_alert.sql` (không phải `0049`), Task 10 dùng `0057_master_merchant_cutover.sql` (không phải `0050`); test migration của Task 10 dựng dữ liệu ở trạng thái `0056`.
- **Không còn trang và route Tạo BTC:** `/tao-btc` và `POST /v1/orgs` đã gỡ. BTC được tạo lúc đăng ký (`POST /v1/identity/register`, trang `/dang-ky`), và merchant con được mở ngay trong luồng đó (`OrganizerRegistrationPort.ensureMerchant`); nhà cung cấp không trả lời thì đăng ký vẫn thành công, merchant để chờ. Mọi chỗ kế hoạch ghi "form Tạo BTC" hay "Owner mới tạo BTC" đọc là "đăng ký qua `/dang-ky`". Ràng buộc "Không sửa các chỗ Tingee không thuộc ... form Tạo BTC" bỏ phần form Tạo BTC.
- **Số liên hệ BTC = số đăng nhập của Owner:** đổi số liên hệ (`PUT /v1/orgs/:orgId/contact-phone`) đòi xác nhận lại mật khẩu khi nó đổi số đăng nhập. Task 7–10 không đổi hành vi này. Review Focus 4 (hai BTC cùng số ở hai dạng) nay kiểm ở form đăng ký.
- **Đăng nhập trong test:** không còn OTP. Fixture API dùng `signUp`/`signIn` (`TEST_PASSWORD`) và `createOrg` ở `apps/api/test/organizer/org-fixtures.ts`; e2e web dùng `e2e/identity-mock.ts`; e2e-fullstack đăng nhập BTC demo bằng mật khẩu (`global-setup.ts` đã viết lại).
- **Task 8 phải gỡ cầu nối tạm của Tingee giả:** để `paid-order.spec.ts` chạy được trước khi có IPN chung, `d48adbb` thêm `registerSeedMasterMerchant` (`apps/api/test/tingee-fake/demo-merchants.ts`): merchant con cố định `SEED_MASTER_MERCHANT_ID` của BTC demo được nối với merchant demo cũ qua `FakeMerchant.masterMerchantIds`, nên IPN của link tạo bằng key Master vẫn ký bằng Secret Token của merchant cũ và gửi về `/ipn/:ipnKey`. Fixture test `linkPayoutAccount` (`apps/api/test/ordering/order-fixtures.ts`) dùng cùng cầu nối. Task 8 chuyển cả hai sang IPN ký bằng secret Master gửi về `/v1/payments/tingee/ipn`: e2e-stack và `tingee-fake/main.ts` đặt `master.ipnUrl`, bỏ phần nối trong `registerSeedMasterMerchant` và `linkPayoutAccount`; Task 10 xóa hẳn `masterMerchantIds` cùng chế độ từng merchant của fake.
- **Task 10, phần seed và e2e-stack đã làm một nửa:** seed đã đặt BTC demo `ready` với `SEED_MASTER_MERCHANT_ID` và `tingee_account_number_id` (khi chưa BTC nào giữ id đó); e2e-stack đã khởi động fake ở chế độ Master kèm `bankLinkWebhookUrl`. Task 10 chỉ còn: bỏ credential và `SEED_IPN_KEY` khỏi seed, bỏ `TINGEE_CREDENTIAL_KEYS` khỏi CLI seed, và `link-account.spec.ts` bắt đầu bằng đăng ký qua form.
- **Seed với `.env` trỏ UAT:** merchant `SEED_MASTER_MERCHANT_ID` chỉ có trong Tingee giả. Task 10 thêm vào seed: `TINGEE_BASE_URL` không phải host local thì không gán merchant con demo và in cảnh báo "BTC demo chỉ dùng được với Tingee giả".
- **Danh sách che log:** `password`, `identifier`, `reauthToken` đã có trong `ALWAYS_REDACTED`. Task 8 kiểm rằng `x-signature` và body IPN không vào log ở mức info.

**Hai câu hỏi UAT quyết định hình dạng Task 7 và Task 8, nên thử trước khi làm:** (a) IPN của đơn tạo bằng key Master về "Đường dẫn IPN" của Master (ký bằng secret Master, có `merchantId`) hay của merchant con; sai giả định thì Task 8 phải giữ định tuyến theo merchant. (b) VA vừa liên kết qua Bank Link của merchant con có tự được cổng thanh toán chấp nhận không (mã `2023`); không thì "tài khoản bị chặn" của Task 7 là trạng thái mặc định của mọi tài khoản mới và BTC không tự phục vụ được. Cách thử ở `tham-chieu-api-tingee-master-merchant.md`, mục cuối.

## Global Constraints

- Văn bản mới trên giao diện và email không chứa chữ "Tingee". Không sửa các chỗ "Tingee" không thuộc trang Tài khoản nhận tiền, banner dịch vụ thanh toán và form Tạo BTC (ví dụ "Quản trị Tingee").
- Không code nào gọi `DELETE /v1/merchant/delete`.
- Secret Master không bao giờ xuống trình duyệt, không ghi log, không nằm trong payload job.
- Một BTC không bao giờ thấy hay dùng tài khoản của merchant khác: mọi đọc `get-va-paging` dùng `tingee_merchant_id` của chính BTC đó, và BTC ở trạng thái `conflict` không liên kết được.
- Tài khoản đã hủy liên kết không bao giờ được kích hoạt lại; liên kết lại tạo dòng `payout_accounts` mới.
- Không tự chuyển tiền sang tài khoản khác ngoài quy tắc đợt 1: tài khoản của sự kiện còn liên kết thì dùng nó, không thì dùng mặc định.
- Hướng phụ thuộc module theo `apps/api/module-graph.cjs`; chỉ import qua `index.ts`; `pnpm lint:deps` phải qua.
- VietinBank (BIN 970415, `BLOCKED_BANK_BINS`) vẫn bị chặn.
- Mỗi task kết thúc với `pnpm typecheck`, `pnpm lint:deps` và các thư mục test nêu trong task đều qua. Commit tiếng Việt, kết thúc bằng `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Tài liệu viết vào `_bmad-output/implementation-artifacts/`.

## Review Focus

1. Webhook bank-link hoặc `sync` báo một VA không nằm trong danh sách `active` của đúng merchant đó (VA của merchant khác, VA bịa, VA đã `inactive`): không kích hoạt gì. (Task 5)
2. SDK `sync` và webhook cùng báo một VA gần như đồng thời, hoặc webhook gửi lặp: đúng một dòng `payout_accounts`, một email. (Task 5)
3. IPN ký đúng, `merchantId` của BTC A nhưng `orderId` của BTC B: đơn của B không đổi, A có mục chưa khớp. `merchantId` lạ: trả `00`, có cảnh báo vận hành, không đụng đơn nào. (Task 8)
4. Hai BTC nhập cùng số điện thoại ở hai dạng `0901234567` và `+84901234567`: BTC thứ hai bị từ chối tại form khi BTC thứ nhất đã `ready`; khi BTC thứ nhất đang `conflict` thì BTC thứ hai nhập được. (Task 2, 3)
5. Nền tảng đang tạm ngừng: vé miễn phí vẫn bán, vé có phí ngừng; admin gỡ cờ mà Master vẫn hết Token thì lần tạo link kế tiếp bật lại cờ và chỉ gửi một cảnh báo cho mỗi lần bật. (Task 7)

---

### Task 1: Key Master, client Master và Tingee giả chế độ Master

**Files:**
- Create: `apps/api/src/modules/tingee/master.client.ts`, `apps/api/test/tingee/master-client.test.ts`, `apps/api/test/tingee-fake/master.ts`, `apps/api/test/tingee-fake/master.test.ts`
- Modify: `apps/api/src/platform/config/config.schema.ts`, `apps/api/src/modules/tingee/{errors.ts,index.ts,tingee.module.ts}`, `apps/api/test/tingee-fake/server.ts`, `apps/api/test/helpers.ts`, `apps/api/src/{api,worker}.module.ts`, `.env.example`, `apps/api/test/config.test.ts`

**Interfaces — Produces:**
- Env (api và worker): `TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN` (bắt buộc; production từ chối giá trị mẫu trong `.env.example`), `TINGEE_BANK_LINK_SCRIPT_URL` (mặc định `https://bank-link.tingee.vn/js/tingee-bank-link.js`), `TINGEE_BANK_LINK_REQUIRES_SHOP` (mặc định `false`). `test/helpers.ts` xuất `TEST_MASTER = { clientId, secretToken }`.
- `TINGEE_MASTER` (DI token) và `interface TingeeMasterClient`:
  - `createMerchant(input: { name: string; phoneNumber: string; email?: string; address?: string; code: string }): Promise<number>`
  - `findMerchant(merchantId: number): Promise<{ merchantId: number; code: string | null; creationTime: Date | null } | null>` (qua `merchant/get-paging`, lọc theo id)
  - `ensureShop(merchantId: number, name: string): Promise<number>`
  - `createBankLinkSession(input: { merchantId: number; shopId?: number; disallowedBanks: string[]; metadata: string }): Promise<string>`
  - `listAccounts(merchantId: number): Promise<MasterAccount[]>`, `MasterAccount = TingeeAccount & { accountNumberId: number | null }`
  - `createPaymentLink(merchantId: number, input: PaymentLinkInput): Promise<string>` (lỗi vẫn là `CreateLinkError`)
  - `getGatewayOrder(merchantId: number, orderId: string): Promise<unknown | null>`
  - `getMerchantServiceStatus(merchantId: number): Promise<MerchantServiceStatus>`
  - `verifyWebhook(input: { timestamp: string | undefined; signature: string | undefined; rawBody: Buffer }): 'ok' | 'bad_timestamp' | 'bad_signature'` (lệch tối đa 10 phút, như `checkIpnSignature`)
  - `urlValidationReply(plainToken: string): string`
- `errors.ts`: `platformReasonOf(tingeeCode: string, message: string): 'master_token' | 'gateway_not_configured' | 'master_key' | null`. `master_token`: mã `402`, hoặc mã `400` kèm thông điệp chứa "Không đủ số dư". `gateway_not_configured`: `2008`. `master_key`: `92`, `97`, `1009`, `1133`. `CreateLinkError` loại `rejected` mang thêm `platformReason`. Mã `1094`, `1095`, `1096` map sang `MERCHANT_NOT_UNDER_MASTER` (thêm vào `packages/contracts/src/errors.ts`). `1033` map sang `MERCHANT_SUSPENDED` với lý do BTC `tingee_disabled`.
- Tingee giả: `startTingeeFake({ master: { clientId, secretToken }, ... })`. Yêu cầu có `x-client-id` của Master được xử lý theo `merchantId` trong body: `merchant/create` (số điện thoại đã có thì trả merchant cũ, giữ `code` và `creationTime` cũ), `merchant/get-paging`, `shop/create-or-update`, `create-bank-link-session`, `get-va-paging`, `payment-gateway/create-link`, `payment-gateway/get-order`. `merchantId` không thuộc Master trả `1094`. Trang `GET /bank-link/:sessionId` và script `GET /js/tingee-bank-link.js` định nghĩa `window.TingeeBankLink.Setup({ onSuccess, onClose, theme })` và `Url.Open(url)`: mở trang giả, bấm "Liên kết (giả lập)" thì thêm một VA `active` vào merchant, gọi `onSuccess({ bankName, merchantAccountNumberId, vaAccountNumber, shopId })` và gửi webhook bank-link ký bằng secret Master tới `bankLinkWebhookUrl`. IPN của đơn tạo qua Master ký bằng secret Master, có `merchantId`. Helper test: `fake.master.addMerchant()`, `fake.master.addAccount(merchantId, account)`, `fake.master.completeLink(sessionId, account)`, `fake.master.replies` (ép mã lỗi cho lần gọi kế tiếp). Chế độ từng merchant cũ giữ nguyên trong task này.

- [ ] **Step 1:** Viết `master-client.test.ts` chạy với Tingee giả: mỗi phương thức một ca thành công; chữ ký dùng secret Master và body có `merchantId`; `platformReasonOf` cho `402`, `400`+"Không đủ số dư", `400` thông điệp khác (null), `2008`, `1133`; `1094` thành `MERCHANT_NOT_UNDER_MASTER`; `verifyWebhook` ba kết quả. Viết `master.test.ts` cho Tingee giả: số điện thoại trùng trả cùng `merchantId`; `merchantId` lạ trả `1094`; `completeLink` gửi webhook có chữ ký hợp lệ.
- [ ] **Step 2:** Chạy, xác nhận fail vì chưa có module.
- [ ] **Step 3:** Cài đặt env, client, map lỗi, Tingee giả. `TingeeModule.forRoot` nhận thêm `master: { clientId, secretToken }`.
- [ ] **Step 4:** `sh scripts/dev-env.sh pnpm --filter @tickee/api exec vitest run test/tingee test/tingee-fake test/config.test.ts`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `feat: client Tingee ký bằng key Master và Tingee giả chế độ Master`.

### Task 2: Dữ liệu và số điện thoại bắt buộc khi tạo BTC

**Files:**
- Create: `apps/api/drizzle/0048_master_merchant.sql` (sinh bằng drizzle-kit), `apps/api/src/modules/organizer/contact-phone.ts`, `apps/api/test/organizer/contact-phone.test.ts`
- Modify: `apps/api/src/modules/organizer/{schema.ts,organizer.service.ts,organizations.controller.ts,index.ts}`, `packages/contracts/src/organizer/organization.ts`, `packages/contracts/src/errors.ts`, `apps/api/test/organizer/create-organization.test.ts`, `apps/web/app/(dashboard)/tao-btc/create-organization-form.tsx`, `apps/web/lib/organizer/api.ts`, `apps/web/e2e/create-organization.spec.ts`, mọi test và fixture tạo BTC không có số điện thoại (`signUp`/`POST /v1/orgs` trong `test/`, `apps/web/e2e/organizer-mock.ts`)

**Interfaces — Produces:**
- Migration 0048, chỉ thêm: `organizations.tingee_merchant_id bigint` (unique), `tingee_merchant_state text NOT NULL DEFAULT 'none'` (check `none|ready|conflict`), `tingee_merchant_conflict_since timestamptz`, `tingee_shop_id bigint`, `tingee_legacy_verified boolean NOT NULL DEFAULT false`, `contact_address text`; unique index `organizations_ready_contact_phone_key` trên `contact_phone` where `tingee_merchant_state = 'ready'`. `payout_accounts.tingee_account_number_id bigint`, `blocked_at timestamptz`, `blocked_code text`; `tingee_credential_id` thành nullable. Bảng `platform_payment_state` (`id boolean PRIMARY KEY DEFAULT true CHECK (id)`, `paused_since timestamptz`, `paused_reason text`, `updated_at`), chèn sẵn một dòng.
- Contract: `CreateOrganizationRequest.contactPhone` bắt buộc; thêm `contactAddress` tùy chọn (tối đa 500). `Organization` thêm `contactAddress`. `SetContactPhoneRequest { contactPhone }`. Lỗi mới `CONTACT_PHONE_IN_USE` (409).
- `PUT /v1/orgs/:orgId/contact-phone` (quyền `PAYOUT_ACCOUNT_MANAGE`), trả `Organization`.
- `contact-phone.ts`: `assertPhoneFree(tx, { phone, exceptOrganizationId? }): Promise<void>` ném `CONTACT_PHONE_IN_USE` khi một BTC khác ở trạng thái `ready` đang dùng số đó. Gọi trong tạo BTC và đổi số.

- [ ] **Step 1:** Test API: tạo BTC thiếu số → 400 `VALIDATION_FAILED` ở trường `contactPhone`; `+84901234567` được lưu `0901234567`; BTC khác đang `ready` với cùng số → 409 `CONTACT_PHONE_IN_USE`, không tạo; BTC kia đang `conflict` hoặc `none` → tạo được; `PUT contact-phone` bởi Admin → 403, bởi Owner → 200, trùng số BTC `ready` khác → 409. E2E web: form hiện "Số điện thoại" là bắt buộc với dòng "Dùng để mở tài khoản nhận tiền của BTC.", có ô "Địa chỉ (không bắt buộc)"; lỗi 409 hiện "Số điện thoại này đã được một BTC khác dùng."
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt schema, migration, contract, service, route, form. Sửa các fixture tạo BTC để luôn gửi số điện thoại duy nhất.
- [ ] **Step 4:** `vitest run test/organizer test/identity test/dev-seed`, `pnpm --filter @tickee/web test`, build web rồi `playwright test e2e/create-organization.spec.ts`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `feat: số điện thoại bắt buộc khi tạo BTC và cột dữ liệu cho merchant con`.

### Task 3: Tạo merchant con, trạng thái conflict và thao tác của admin

**Files:**
- Create: `apps/api/src/modules/organizer/merchant-provisioning.ts`, `apps/api/src/modules/organizer/merchant-admin.ts`, `apps/api/src/modules/admin/merchant.controller.ts`, `apps/api/test/organizer/merchant-provisioning.test.ts`, `apps/api/test/admin/merchant-conflict.test.ts`
- Modify: `apps/api/src/modules/organizer/{organizer.service.ts,contact-phone.ts,index.ts}`, `apps/api/src/platform/alerts/kinds.ts`, `apps/api/src/platform/audit/audit.ts`, `packages/contracts/src/admin.ts`

**Interfaces:**
- Consumes: `TingeeMasterClient.createMerchant`, `findMerchant` (Task 1); cột ở Task 2.
- Produces:
  - `merchantCodeOf(organizationId: string): string`: `'TK' + 18 ký tự đầu của id BTC bỏ dấu gạch, viết hoa` (20 ký tự).
  - `MerchantProvisioner.ensure(organizationId: string): Promise<'ready' | 'conflict' | 'pending' | 'phone_required'>`. Không có số điện thoại → `phone_required`. Đã `ready`/`conflict` → trả luôn, không gọi Tingee. Ngược lại gọi `createMerchant` ngoài transaction, rồi `findMerchant`: `code` khớp `merchantCodeOf` → `ready`; không khớp, thiếu, hoặc không thấy → `conflict`, trừ khi `tingee_legacy_verified` thì `ready`. `merchantId` đã thuộc BTC khác trong Tickee → `conflict`, không lưu `tingee_merchant_id`. Lỗi mạng hoặc quá thời gian → `pending`, không đổi DB. Ghi trong một transaction có `lockOrganization`; lần gọi lặp không tạo merchant thứ hai. Khi vào `conflict`: audit `organization.merchant_conflict` và cảnh báo vận hành loại mới `merchant_conflict`.
  - Tạo BTC gọi `ensure` sau khi commit, nuốt lỗi (BTC vẫn được tạo).
  - Đổi số điện thoại khi đang `conflict` hoặc `none`: xóa `tingee_merchant_id`, đặt `none`, gọi lại `ensure`. Khi đang `ready`: chỉ đổi số trong Tickee.
  - `merchantIdOf(db, organizationId): Promise<number | null>` (chỉ trả khi `ready`) và `organizationOfMerchant(db, merchantId: number): Promise<string | null>` (chỉ `ready`), xuất qua `index.ts`.
  - Admin (`@RequirePlatformAdmin()`): `GET /v1/admin/organizations/merchant-conflicts` → `{ items: [{ organizationId, name, contactPhone, since }] }`; `POST /v1/admin/organizations/:id/merchant/accept` → 204 (từ `conflict` sang `ready`; không ở `conflict` → 409 `MERCHANT_NOT_IN_CONFLICT`; số điện thoại trùng BTC `ready` khác → 409 `CONTACT_PHONE_IN_USE`). Ghi audit.

- [ ] **Step 1:** Test: merchant mới → `ready`, lưu `tingee_merchant_id`; Tingee giả trả merchant có sẵn (`code` khác) → `conflict`, có cảnh báo, có audit; cùng tình huống với `tingee_legacy_verified` → `ready`; `findMerchant` trả null → `conflict`; Tingee lỗi 500 → `pending`, BTC vẫn tạo được; gọi `ensure` hai lần song song → một lần `createMerchant` có hiệu lực, một `merchantId`; hai BTC nhận cùng `merchantId` → BTC sau `conflict` và không lưu id; đổi số khi `conflict` → gọi `createMerchant` lại với số mới và thay id; đổi số khi `ready` → không gọi Tingee; admin accept đủ ba nhánh; người không phải admin → 403. `merchantCodeOf` dài đúng 20, khác nhau với hai id khác nhau.
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** `vitest run test/organizer test/admin`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `feat: tạo merchant con cho BTC, chặn số điện thoại trùng merchant có sẵn`.

### Task 4: Tài khoản nhận tiền không còn phụ thuộc key: fixture và quy tắc chọn tài khoản

**Files:**
- Modify: `apps/api/src/modules/organizer/payout-targets.ts`, `apps/api/test/ordering/order-fixtures.ts`, `apps/api/src/modules/ordering/{payment-link.ts,order-view.ts}`, `apps/api/test/organizer/payout-targets*.test.ts`, `apps/api/test/ordering/payment-link.test.ts`

**Interfaces:**
- Consumes: `merchantIdOf` (Task 3), `TingeeMasterClient.createPaymentLink` (Task 1).
- Produces:
  - `PayoutTarget = { payoutAccountId: string; merchantId: number; vaAccountNumber: string; accountName: string | null; bankName: string | null; blocked: boolean }`.
  - `payoutTargetOf(db, { organizationId, preferredAccountId }): Promise<PayoutTarget | null>`: không còn nhận secret box; trả null khi BTC chưa `ready` hoặc không có tài khoản. Quy tắc chọn (`newOrderAccountRule`) bỏ điều kiện credential: cùng BTC, `retired_at IS NULL`, ưu tiên tài khoản của sự kiện, không thì mặc định. Tài khoản đang `blocked_at` vẫn được chọn và trả `blocked: true` (không tự chuyển sang tài khoản khác).
  - `payoutRecipientOf` dùng cùng quy tắc.
  - `PaymentLinks.attempt` gọi `master.createPaymentLink(target.merchantId, …)`. `target.blocked` → hết hạn đơn với `sales_paused`, không gọi Tingee.
  - Fixture: `linkPayoutAccount(org, payout?)` đặt `tingee_merchant_id`, `tingee_merchant_state = 'ready'`, chèn `payout_accounts` không có credential, và trả `{ merchantId, payoutAccountId }`; `paidReadyOrg(h, { name?, payout? })` đăng ký merchant và VA đó vào Tingee giả chế độ Master khi test có `fake`. `rejectingTingee` thành stub của `TingeeMasterClient`.

- [ ] **Step 1:** Sửa và thêm test trong `payment-link.test.ts`: body `create-link` có `merchantId` của BTC và ký bằng key Master; BTC chưa `ready` → đơn `sales_paused`; tài khoản của sự kiện đang `blocked` → `sales_paused`, Tingee giả không nhận lời gọi nào, sự kiện khác của cùng BTC dùng tài khoản mặc định vẫn tạo được link. Giữ nguyên các ca của đợt 1 (tài khoản sự kiện, tài khoản đã hủy thì về mặc định, người nhận hiện cho người mua).
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt. Trạng thái dịch vụ khi `create-link` bị từ chối giữ hành vi hiện có trong task này (Task 7 thay).
- [ ] **Step 4:** `vitest run test/ordering test/organizer test/event test/ticketing test/checkin test/reporting test/integration`, `pnpm typecheck`, `pnpm lint:deps`. Các test ngoài phạm vi vỡ vì fixture thì sửa cho khớp fixture mới, không đổi khẳng định về hành vi.
- [ ] **Step 5:** Commit `feat: tạo link thanh toán bằng key Master và merchantId của BTC`.

### Task 5: Liên kết tài khoản qua Bank Link (API và webhook)

**Files:**
- Create: `apps/api/src/modules/organizer/bank-link.ts`, `apps/api/src/modules/payment/bank-link-webhook.controller.ts`, `apps/api/test/organizer/bank-link.test.ts`, `apps/api/test/payment/bank-link-webhook.test.ts`
- Modify: `apps/api/src/modules/organizer/{payout-account.controller.ts,payout-account.service.ts,index.ts}`, `apps/api/src/modules/payment/payment.module.ts`, `apps/api/src/modules/identity/identity.module.ts` (bỏ qua JSON parser cho đường webhook), `packages/contracts/src/organizer/payout-account.ts`, `apps/api/test/organizer/isolation.test.ts`

**Interfaces:**
- Consumes: `MerchantProvisioner.ensure`, `merchantIdOf`, `organizationOfMerchant` (Task 3); `createBankLinkSession`, `listAccounts`, `ensureShop`, `verifyWebhook`, `urlValidationReply` (Task 1).
- Produces:
  - Contract: `PayoutAccountOverview = { merchant: 'phone_required' | 'pending' | 'ready' | 'conflict'; accounts: PayoutAccount[]; paymentService: PaymentServiceState; platformPaused: boolean }` (`platformPaused` luôn `false` cho tới Task 7). `PayoutAccount` thêm `blocked: boolean`. `BankLinkSession = { url: string; scriptUrl: string }`. `SyncPayoutAccountRequest = { vaAccountNumber: string }`. Hằng `TINGEE_BANK_LINK_WEBHOOK_PATH = '/v1/payments/tingee/bank-link'`. Các trường `credential`, `canReplaceKey`, `ipnUrl`, `tingeePortalUrl` còn trong contract dưới dạng tùy chọn cho tới Task 9 và 10.
  - `GET /v1/orgs/:orgId/payout-account`: gọi `ensure` trước khi trả.
  - `POST /v1/orgs/:orgId/payout-account/link-session` (Owner): `merchant` khác `ready` → 409 `MERCHANT_NOT_READY`. `metadata` = JSON `{ organizationId }`. `disallowedBanks` = `BLOCKED_BANK_BINS`. Khi `TINGEE_BANK_LINK_REQUIRES_SHOP` bật: `ensureShop` rồi lưu `tingee_shop_id`.
  - `POST /v1/orgs/:orgId/payout-account/sync` (Owner) → `PayoutAccountOverview`.
  - `activateLinkedAccount(deps, { organizationId, vaAccountNumber, actorUserId | null }): Promise<'activated' | 'already_linked' | 'not_found' | 'blocked_bank'>`: đọc `listAccounts(merchantId)`; VA phải có trong danh sách `active`, nếu không → `not_found`; BIN bị chặn → `blocked_bank`; đã có dòng chưa hủy cùng VA → `already_linked`. Chèn trong transaction có `lockOrganization`; tài khoản đầu tiên thành mặc định và gọi `notifyDefaultChanged` như hiện có. `actorUserId` null (webhook) thì `created_by` là Owner của BTC.
  - `POST /v1/payments/tingee/bank-link` (`@Public`, body thô tối đa 64 KB): trả lời `url-validation`; `verifyWebhook` sai → 401; `status` khác thành công → trả `00`, không làm gì; tìm BTC bằng `organizationOfMerchant(merchantId)`, không có → trả `00` kèm log; có thì `activateLinkedAccount`. Luôn trả `{ code: '00', message: 'Success' }` khi chữ ký đúng.

- [ ] **Step 1:** Test API: BTC `conflict` hoặc chưa có số gọi `link-session` → 409; `ready` → nhận `url` nguyên văn của Tingee giả và `scriptUrl` theo env; Admin → 403. `sync`: VA `active` của đúng merchant → một tài khoản, là mặc định, có job email; gọi lại → vẫn một dòng; VA của merchant khác → 404 `PAYOUT_ACCOUNT_UNAVAILABLE`, không có dòng nào; VA VietinBank → 400 `BANK_NOT_SUPPORTED`; tài khoản thứ hai không thành mặc định; VA từng hủy liên kết → dòng mới, dòng cũ vẫn `retired_at`. Webhook: chữ ký sai → 401; đúng → kích hoạt; gửi lặp → một dòng; `merchantId` lạ → `00`, không có dòng; `merchantId` của BTC `conflict` → `00`, không có dòng; chạy `sync` và webhook đồng thời (`Promise.all`) → một dòng, một job email; `url-validation` trả token tính bằng secret Master. Thêm route mới vào bộ test cách ly: Owner của A gọi `link-session`/`sync` với `orgId` của B → `NOT_A_MEMBER`.
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt. Các route key cũ (`/credential…`, `/options`, `POST /`) giữ nguyên tới Task 10.
- [ ] **Step 4:** `vitest run test/organizer test/payment`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `feat: liên kết tài khoản nhận tiền qua Bank Link và webhook chung`.

### Task 6: Trang "Tài khoản nhận tiền" mới

**Files:**
- Create: `apps/web/lib/organizer/bank-link-sdk.ts`, `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/{link-account-button.tsx,merchant-notice.tsx,phone-form.tsx}`, `apps/web/test/bank-link-sdk.test.ts`
- Modify: `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/{page.tsx,payout-account-manager.tsx,linked-view.tsx,shared.tsx}`, `apps/web/lib/organizer/api.ts`, `apps/web/e2e/{payout-account.spec.ts,dashboard-shell.spec.ts,organizer-mock.ts}`
- Delete: `tingee-key-form.tsx`, `replace-key-flow.tsx`, `account-chooser.tsx` và các hàm API key trong `apps/web/lib/organizer/api.ts`

**Interfaces:**
- Consumes: route và contract của Task 5; `PUT /v1/orgs/:orgId/contact-phone` (Task 2).
- Produces: `openBankLink({ scriptUrl, url, primaryColor }): Promise<{ vaAccountNumber: string } | 'closed'>` nạp script một lần (thẻ `<script>` theo `scriptUrl`), gọi `TingeeBankLink.Setup` rồi `Url.Open(url)`; script không tải được thì reject.

**Câu chữ cố định:**
- Mô tả trang: "Tài khoản ngân hàng nhận tiền bán Vé có phí. Chưa liên kết thì chưa bán được Vé có phí."
- Dòng dưới tiêu đề thẻ: "Đơn mới nhận tiền vào tài khoản mặc định (trừ Sự kiện đã chọn tài khoản riêng). Tickee không giữ tiền của BTC."
- Trạng thái trống: "BTC chưa liên kết tài khoản ngân hàng nào." và nút "Liên kết tài khoản ngân hàng". Khi đã có tài khoản: nút "Thêm tài khoản".
- `phone_required`: "Nhập số điện thoại của BTC để mở tài khoản nhận tiền." kèm form một ô và nút "Lưu".
- `conflict`: "Số điện thoại này cần được Tickee kiểm tra. Bạn có thể đổi số điện thoại khác của BTC, hoặc chờ Tickee xác nhận." kèm form đổi số.
- `pending`: "Chưa mở được tài khoản nhận tiền. Thử lại sau ít phút." và nút "Thử lại".
- Đóng cửa sổ hoặc ngân hàng từ chối: "Liên kết chưa xong." và nút "Thử lại". Script không tải được: "Chưa mở được cửa sổ liên kết. Kiểm tra kết nối rồi thử lại."
- Liên kết xong: toast "Đã liên kết {ngân hàng} •••• {4 số cuối}."
- Tài khoản bị chặn (`blocked`): nhãn "Không nhận được tiền" trên dòng tài khoản (nút "Kiểm tra lại" thêm ở Task 7).

- [ ] **Step 1:** Viết lại `payout-account.spec.ts` (mock API trong spec, script SDK giả phục vụ bằng `page.route`): trạng thái trống → bấm nút → SDK giả báo thành công → `POST sync` với đúng `vaAccountNumber` → hiện tài khoản và toast; đóng cửa sổ → "Liên kết chưa xong." và "Thử lại"; script 404 → thông báo lỗi tải; `phone_required` → lưu số gọi `PUT contact-phone` rồi hiện nút liên kết; `conflict` → không có nút liên kết; `pending` → "Thử lại" tải lại tổng quan; trang không còn chữ "Tingee", "Client ID", "URL IPN" (khẳng định trên toàn bộ `main`); giữ các ca hủy liên kết, đặt mặc định, hộp xác nhận nêu sự kiện của đợt 1. Sửa `dashboard-shell.spec.ts` dòng khẳng định tiêu đề form key. Unit test `openBankLink`: nạp script một lần cho hai lần gọi; `onSuccess` resolve đúng VA; `onClose` resolve `'closed'`.
- [ ] **Step 2:** Build web, chạy spec, xác nhận fail.
- [ ] **Step 3:** Cài đặt. `primaryColor` lấy từ token màu chính của Tickee đang dùng trong UI kit.
- [ ] **Step 4:** `pnpm --filter @tickee/web test`, build web, `playwright test e2e/payout-account.spec.ts e2e/dashboard-shell.spec.ts e2e/event-settings.spec.ts`, `pnpm typecheck`.
- [ ] **Step 5:** Commit `feat: trang Tài khoản nhận tiền liên kết ngân hàng trong một cửa sổ, bỏ form key`.

### Task 7: Trạng thái dịch vụ ba cấp

> **Sửa 26/12/2026 (Mason chốt):** key Master bị từ chối (92, 97, 1133) bật cờ nền tảng với lý do `master_key`, như `master_token` và `gateway_not_configured`. Mã 1009 chưa rõ là lỗi key hay của một merchant con, nên chỉ cảnh báo tới khi thử UAT. Spine AD-32, PRD FR-15.

**Files:**
- Create: `apps/api/src/modules/organizer/platform-payment.ts`, `apps/api/src/modules/admin/payment-platform.controller.ts`, `apps/api/test/organizer/platform-payment.test.ts`, `apps/api/test/organizer/payout-account-block.test.ts`
- Modify: `apps/api/src/modules/organizer/{payment-service-flag.ts,payment-service-probe.ts,payment-service-state.ts,payout-account.controller.ts,payout-account.service.ts,index.ts}`, `apps/api/src/modules/ordering/{payment-link.ts,sellability.ts}`, `apps/api/src/modules/reporting/notices.service.ts`, `apps/api/src/platform/alerts/kinds.ts`, `packages/contracts/src/{organizer/payment-service.ts,reporting.ts,admin.ts}`, `apps/web/lib/organizer/payment-service.ts`, `apps/web/lib/reporting/status-notices.ts`, `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/{payment-service-block.tsx,linked-view.tsx}`, các test `test/organizer/payment-service.test.ts`, `test/ordering/payment-link.test.ts`, `apps/web/e2e/status-banners.spec.ts`, `apps/web/test/{status-notices,payment-service}.test.ts`

**Interfaces:**
- Consumes: `CreateLinkError.platformReason` (Task 1); `blocked_at` và `platform_payment_state` (Task 2).
- Produces:
  - `platform-payment.ts`: `platformPaymentState(db): Promise<{ paused: boolean; reason: PlatformPauseReason | null; since: Date | null }>`; `pausePlatformPayment(tx, reason: 'master_token' | 'gateway_not_configured' | 'master_key'): Promise<boolean>` (true khi vừa chuyển từ chạy sang ngừng); `resumePlatformPayment(tx, actorUserId): Promise<boolean>`. Cảnh báo vận hành mới: `payment_platform_paused` (gửi khi `pausePlatformPayment` trả true) và `tingee_master_key` (chỉ mã 1009; không bật cờ, đơn nhận `provider_error`).
  - `PaymentLinks.attempt` khi bị từ chối: `platformReason` `master_token`/`gateway_not_configured`/`master_key` (trừ mã 1009) → đơn `sales_paused` và bật cờ nền tảng; `PAYMENT_ACCOUNT_NOT_ALLOWED` → đặt `blocked_at`, `blocked_code` cho đúng tài khoản đã dùng, đơn `sales_paused`, không đổi trạng thái BTC; `MERCHANT_SUSPENDED` → BTC `suspended` với lý do `tingee_disabled` như hiện có.
  - `PaymentServiceReason` chỉ còn `tingee_disabled`. Bỏ `token`, `credential_invalid`, `gateway_permission_missing`, `payout_account_not_allowed` khỏi contract, thông báo và câu chữ. `SuspensionInput` không còn `credentialId`, `payoutAccountId`.
  - Sellability: vé có phí của một sự kiện ngừng bán khi cờ nền tảng bật, hoặc BTC `suspended`, hoặc tài khoản áp dụng cho sự kiện đó đang `blocked`. Vé miễn phí không bị ảnh hưởng.
  - `POST /v1/orgs/:orgId/payout-account/:accountId/recheck` (Owner) → `PayoutAccountOverview`: xóa `blocked_at`, `blocked_code`. `payoutAccountBlockedFor(db, { organizationId, preferredAccountId }): Promise<boolean>` cho sellability.
  - Admin: `GET /v1/admin/payment-platform` → `{ paused, reason, since }`; `POST /v1/admin/payment-platform/resume` → 204 (không ngừng → 409 `PAYMENT_PLATFORM_NOT_PAUSED`).
  - `PayoutAccountOverview.platformPaused` phản ánh cờ. `StatusNoticeCode` mới `PAYMENT_PLATFORM_PAUSED` ("Thanh toán đang gián đoạn. Vé có phí tạm ngừng bán; Tickee đang xử lý.", không có nút hành động, hiện cho Owner và Admin) và `PAYOUT_ACCOUNT_BLOCKED` ("Một tài khoản nhận tiền không nhận được tiền. Sự kiện dùng tài khoản đó tạm ngừng bán Vé có phí.", hành động "Xem tài khoản"). Bỏ `PAYMENT_SERVICE_SUSPENDED_TOKEN`, `_CREDENTIAL_INVALID`, `_GATEWAY_PERMISSION_MISSING`, `_PAYOUT_ACCOUNT_NOT_ALLOWED`.
  - Prober chỉ còn nhánh `tingee_disabled`, gọi `master.getMerchantServiceStatus(merchantId)`.
  - Web: nút "Kiểm tra lại" trên dòng tài khoản bị chặn; `PaymentServiceBlock` chỉ còn lý do `tingee_disabled`, câu chữ "Dịch vụ thanh toán của BTC đang bị tạm ngừng. Liên hệ Tickee để được hỗ trợ."

- [ ] **Step 1:** Test API: `create-link` trả `402` → đơn `sales_paused`, cờ bật, đúng một cảnh báo; đơn có phí kế tiếp của BTC khác bị chặn ở sellability mà không gọi Tingee; vé miễn phí vẫn đặt được; admin `resume` → bán lại; Master vẫn `402` → cờ bật lại, thêm đúng một cảnh báo; `400`+"Không đủ số dư" như `402`; `400` thông điệp khác → `provider_error`, cờ không bật; `2008` → cờ bật với `gateway_not_configured`; `92`, `97`, `1133` → đơn `sales_paused`, cờ bật với `master_key`, BTC không `suspended`; `1009` → `provider_error`, cảnh báo `tingee_master_key`, cờ không bật. Tài khoản: `create-link` trả `2023` cho sự kiện dùng tài khoản B → B `blocked`, sự kiện đó ngừng bán vé có phí, sự kiện dùng tài khoản A của cùng BTC vẫn bán, BTC vẫn `active`; Owner `recheck` → bán lại; Owner đổi tài khoản của sự kiện sang A → bán lại ngay dù B còn `blocked`; Admin gọi `recheck` → 403. `1033`/`1007` → BTC `suspended` lý do `tingee_disabled`. Thông báo: hai mã mới xuất hiện đúng điều kiện. E2E web: banner "Thanh toán đang gián đoạn" không có nút; nút "Kiểm tra lại" gọi đúng route.
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** `vitest run test/organizer test/ordering test/reporting test/admin test/event`, `pnpm --filter @tickee/web test`, `pnpm --filter @tickee/contracts test`, build web, `playwright test e2e/status-banners.spec.ts e2e/payout-account.spec.ts e2e/admin-payment-service.spec.ts e2e/purchase.spec.ts`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `feat: trạng thái dịch vụ thanh toán theo ba cấp nền tảng, BTC và tài khoản`.

### Task 8: IPN chung và đối soát bằng key Master

**Files:**
- Modify: `apps/api/src/modules/payment/{ipn.controller.ts,ipn-url-validation.ts,ipn-processor.ts,reconciliation-worker.ts,payment.module.ts}`, `apps/api/test/payment/{ipn-fixtures.ts,ipn.test.ts,ipn-edge.test.ts,ipn-url-validation.test.ts,ipn-balance-change.test.ts,ipn-concurrency.test.ts,ipn-dev-checkout.test.ts,ipn-failure-alert.test.ts,reconciliation.test.ts}`, `apps/api/test/tingee-fake/checkout-ipn.test.ts`

**Interfaces:**
- Consumes: `verifyWebhook`, `urlValidationReply`, `getGatewayOrder` (Task 1); `organizationOfMerchant`, `merchantIdOf` (Task 3).
- Produces: `POST /v1/payments/tingee/ipn` (không có khóa trên đường dẫn). Thứ tự: giới hạn 64 KB (413) → `url-validation` trả token bằng secret Master → `verifyWebhook` (sai → 401 `IPN_SIGNATURE_INVALID`) → `balance-change` trả `00` → parse `TingeeIpn` (sai → 400) → `organizationOfMerchant(ipn.merchantId)`; không có → cảnh báo `payment_unmatched` kèm `merchantId` và `orderId`, trả `00`; có → `IpnProcessor.process(organizationId, ipn)` rồi trả `00`. Route `/ipn/:ipnKey` và nhánh "key đã thu hồi" bị xóa. Đối soát gọi `master.getGatewayOrder(merchantId, orderCode)`; BTC không còn merchant `ready` → dừng với cảnh báo `payment_reconciliation_stopped`. Fixture `postIpn(h, { merchantId, ...ipn })` ký bằng `TEST_MASTER`.

- [ ] **Step 1:** Sửa bộ test IPN sang route mới, giữ mọi khẳng định về máy trạng thái đơn. Thêm: thiếu `merchantId` → 400; `merchantId` lạ → `00`, cảnh báo, không có `payment_events`; `merchantId` của A với `orderId` của B → đơn của B không đổi, A có `review_items` loại `unmatched`; chữ ký bằng secret khác → 401; đường cũ `/ipn/abc` → 404; đối soát gọi `get-order` có `merchantId`.
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** `vitest run test/payment test/ordering test/tingee-fake`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `feat: IPN chung xác minh bằng secret Master, tìm BTC theo merchantId`.

### Task 9: Bỏ Token theo BTC

**Files:**
- Delete: `apps/api/src/modules/organizer/{token.controller.ts,token.service.ts,token-alert.ts,token-alert-jobs.ts}` cùng email và test của chúng (`test/organizer/token.test.ts`, `token-alert.test.ts`), `packages/contracts/src/organizer/token.ts`
- Create: `apps/api/drizzle/0049_drop_token_alert.sql`
- Modify: `apps/api/src/modules/organizer/{schema.ts,index.ts,invitation-jobs.ts}`, `apps/api/src/modules/reporting/notices.service.ts`, `packages/contracts/src/{organizer/roles.ts,reporting.ts,jobs.ts,index.ts}`, `apps/web/lib/reporting/status-notices.ts`, `apps/web/e2e/{status-banners.spec.ts,organizer-mock.ts}`, `apps/web/test/status-notices.test.ts`, `apps/api/test/organizer/isolation.test.ts`

**Interfaces — Produces:** không còn route `/v1/orgs/:orgId/token*`, quyền `TOKEN_VIEW`/`TOKEN_PURCHASE`/`TOKEN_ALERT_MANAGE`, queue `TOKEN_ALERT_SCAN`/`TOKEN_ALERT_EMAIL`, mã thông báo `TOKEN_BELOW_THRESHOLD`, cột `organizations.token_alert_threshold` và `token_below_threshold_since` (migration 0049 xóa hai cột, check và index liên quan). `TingeeClient.getTokenBalance` để Task 10 xóa cùng client cũ.

- [ ] **Step 1:** Thêm test: `GET /v1/orgs/:orgId/token` → 404; danh sách quyền của Admin và Owner không còn mục Token; `notices` không bao giờ trả `token_below_threshold`. Cập nhật số route trong bộ test cách ly.
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Xóa và sửa. Dùng `grep -ri token_alert\\|TOKEN_` trên `apps` và `packages` để chắc không còn tham chiếu (trừ Token QR của vé và token xác thực).
- [ ] **Step 4:** `pnpm test`, build web, `playwright test e2e/status-banners.spec.ts`, `pnpm typecheck`, `pnpm lint:deps`.
- [ ] **Step 5:** Commit `refactor: bỏ trang và cảnh báo Token theo BTC`.

### Task 10: Cắt chuyển và xóa luồng key cũ

**Files:**
- Create: `apps/api/drizzle/0050_master_merchant_cutover.sql`, `apps/api/test/migrations/master-merchant-cutover.test.ts`
- Delete: phần client cũ trong `apps/api/src/modules/tingee/tingee.client.ts` (`TingeeClient`, `HttpTingeeClient`, `TingeeCredential`), `apps/api/src/platform/crypto/secret-box.ts` nếu không còn nơi dùng ngoài Google Sheets (còn dùng thì giữ), chế độ từng merchant trong `apps/api/test/tingee-fake/server.ts` và `demo-merchants.ts`, test của luồng key (`test/organizer/payout-account.test.ts` các ca connect/replace/select/options)
- Modify: `apps/api/src/modules/organizer/{schema.ts,payout-account.controller.ts,payout-account.service.ts,payout-targets.ts,payout-default-email.ts,payout-default-jobs.ts,index.ts,invitation-jobs.ts}`, `apps/api/src/platform/config/config.schema.ts`, `apps/api/src/platform/config/production-rules.ts`, `apps/api/src/{api,worker}.module.ts`, `packages/contracts/src/organizer/payout-account.ts`, `packages/contracts/src/errors.ts`, `apps/api/test/{helpers.ts,dev-seed/seed.ts,dev-seed/seed.test.ts,dev-check/check.ts,e2e-stack/main.ts,tingee-fake/main.ts}`, `apps/web/e2e-fullstack/{env.ts,global-setup.ts,paid-order.spec.ts}`, `apps/web/components/tickee/tingee-link.tsx` (xóa nếu không còn nơi dùng), `.env.example`, `README.md`, `scripts/ngrok-tingee-ipn.yml`
- Create: `apps/web/e2e-fullstack/link-account.spec.ts`

**Interfaces — Produces:**
- Migration 0050, theo thứ tự: `UPDATE organizations SET tingee_legacy_verified = true WHERE id IN (SELECT organization_id FROM tingee_credentials)`; `UPDATE payout_accounts SET retired_at = now(), is_default = false WHERE retired_at IS NULL`; `UPDATE orders SET expires_at = now() WHERE` đơn đang chờ thanh toán, có tiền phải trả và `expires_at > now()` (job hết hạn sẵn có sẽ đóng đơn và trả chỗ, migration không tự đổi trạng thái đơn); `UPDATE organizations SET payment_service_status = 'active', payment_service_reason = NULL, payment_service_since = NULL WHERE payment_service_reason IS DISTINCT FROM 'tingee_disabled'`; xóa cột `payout_accounts.tingee_credential_id` và index của nó; xóa `organizations.tingee_ipn_key`; xóa bảng `tingee_credentials`; thu hẹp check của `payment_service_reason` về `tingee_disabled`.
- Xóa: route `POST /credential`, `/credential/replacement*`, `GET /options`, `POST /` (chọn tài khoản); contract `ConnectTingeeRequest`, `SelectPayoutAccountRequest`, `ReplaceTingeeKeyRequest`, `TingeeCredentialSummary`, `PayoutAccountOptions`, `TingeeKeyPreview`, `maskTingeeClientId`, `tingeeIpnUrl`, các trường tùy chọn cũ của `PayoutAccountOverview`; lỗi `TINGEE_CREDENTIAL_INVALID`; env `TINGEE_CREDENTIAL_KEYS` và các quy tắc chéo của nó; lý do email `tingee_key_replaced`; `ipnRecipientOf`, `payoutCredentialOf`, `payoutAccountCredentialOf`.
- Seed dev và e2e-stack: BTC demo có `tingee_merchant_id` `ready` và một tài khoản trong Tingee giả chế độ Master; `bankLinkWebhookUrl` và IPN trỏ về API của stack.
- README và `.env.example`: mô tả key Master, hai webhook phải đăng ký trên portal của Master (`/v1/payments/tingee/ipn`, `/v1/payments/tingee/bank-link`), cách chạy ngrok cho hai đường đó, công cụ `tingee:probe`. Bỏ hướng dẫn key theo BTC.

- [ ] **Step 1:** Test migration (chạy 0050 trên dữ liệu dựng ở trạng thái 0049): BTC từng có credential → `tingee_legacy_verified`; mọi tài khoản → `retired_at` khác null; đơn có phí đang chờ → `expires_at <= now()`; đơn miễn phí và đơn đã trả không đổi; không còn bảng `tingee_credentials`. Test API: các route key cũ → 404; `grep` trong test khẳng định `src` không còn chuỗi `tingee_credentials`, `TINGEE_CREDENTIAL_KEYS`, `ipnKey`. E2E fullstack `link-account.spec.ts`: Owner mới tạo BTC (có số điện thoại) → mở trang Tài khoản nhận tiền → "Liên kết tài khoản ngân hàng" → trang giả → "Liên kết (giả lập)" → tài khoản hiện trên trang là mặc định. `paid-order.spec.ts` vẫn qua với IPN chung.
- [ ] **Step 2:** Chạy, xác nhận fail.
- [ ] **Step 3:** Cài đặt.
- [ ] **Step 4:** `pnpm test`, `pnpm typecheck`, `pnpm lint:deps`, `pnpm test:e2e` (toàn bộ), `pnpm test:e2e:fullstack` (cần tắt `pnpm dev` và bật Mailpit; không chạy được thì ghi rõ lý do trong báo cáo).
- [ ] **Step 5:** Commit `feat!: cắt chuyển sang Master Merchant, xóa key Tingee theo BTC`.

### Task 11: Tài liệu và hướng dẫn thử UAT

**Files:**
- Create: `_bmad-output/implementation-artifacts/huong-dan-thu-uat-master-merchant.md`
- Modify: `_bmad-output/implementation-artifacts/sprint-change-proposal-2026-12-02-master-merchant-bank-link.md`, `_bmad-output/implementation-artifacts/spec-master-merchant-bank-link.md`, `_bmad-output/implementation-artifacts/deferred-work.md`

- [ ] **Step 1:** Viết hướng dẫn thử UAT gộp hai đợt: chuẩn bị (`TINGEE_MASTER_*`, `TINGEE_BASE_URL` UAT, `TINGEE_ALLOW_REAL_IN_DEVELOPMENT`, ngrok cho hai webhook, đăng ký trên portal Master); tám câu ở mục 6 của spec, mỗi câu một lệnh `tingee:probe` hoặc thao tác trên giao diện, kết quả mong đợi và chỗ sửa code nếu khác (bảng giả định ở đầu kế hoạch này); kịch bản đầu cuối: tạo BTC → liên kết hai tài khoản → gán tài khoản thứ hai cho một sự kiện → mua vé có phí → tiền về đúng tài khoản, vé phát qua IPN chung → hủy liên kết → sự kiện về mặc định; bảng ghi kết quả để trống.
- [ ] **Step 2:** Cập nhật sprint change proposal cho khớp bản đã làm: các điểm khác với proposal (thời điểm tạo merchant, trạng thái `conflict` thay cho từ chối, không có `TINGEE_MASTER_SECRET_TOKEN_PREVIOUS`, câu chữ mới không nhắc Tingee), trạng thái từng story 10.x, và phần thay đổi PRD/Architecture/UX ở mục 4 vẫn là việc cần làm sau khi UAT đạt. Đặt trạng thái spec thành "đã làm, chờ thử UAT" và ghi việc bỏ đăng nhập Google.
- [ ] **Step 3:** Ghi vào `deferred-work.md` các mục hoãn của hai đợt.
- [ ] **Step 4:** Commit `docs: hướng dẫn thử UAT Master Merchant và cập nhật đề xuất thay đổi`.
