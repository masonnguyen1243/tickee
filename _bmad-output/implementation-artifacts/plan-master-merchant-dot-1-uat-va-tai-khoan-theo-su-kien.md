# Master Merchant đợt 1: thử UAT và tài khoản nhận tiền theo sự kiện — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trả lời tám câu hỏi UAT của bản thiết kế bằng một công cụ thử chạy được, và cho mỗi sự kiện chọn tài khoản nhận tiền riêng trên mô hình key hiện tại.

**Architecture:** Công cụ thử là một CLI độc lập trong `apps/api/test/`, dùng lại `signing.ts`, không đụng code sản phẩm. Tài khoản theo sự kiện là một cột nullable trên `events`; nơi nhận tiền của đơn được quyết định lúc tạo link bằng quy tắc "tài khoản của sự kiện nếu còn liên kết, không thì mặc định của BTC". Lệnh đổi tài khoản là một flow vì nó ghi `event`, tiêu xác nhận lại của `identity` và enqueue email của `organizer` trong một transaction.

**Tech Stack:** NestJS 12, Drizzle + Postgres, pg-boss, Zod (`@tickee/contracts`), Next.js, Vitest, Playwright.

**Spec:** `_bmad-output/implementation-artifacts/spec-master-merchant-bank-link.md` (mục 5.5, 5.6, 6).

**Tiến độ (04/12/2026):** xong, đã gộp vào `main` qua PR #134. Các ô `- [ ]` bên dưới không được đánh dấu lúc làm. Task 1 bước 3 và 4 (thử UAT) đã làm ở đợt 2, kết quả ở `tham-chieu-api-tingee-master-merchant.md`. Việc hoãn: `deferred-work.md`.

**Phạm vi của đợt này:** mục (a) và mục 6 của spec. Các mục (b) merchant con và key Master, (c) Bank Link, (d) IPN chung, (e) dọn luồng key/Token cũ, cùng việc chuyển "tài khoản không được phép" xuống cấp tài khoản (5.9), sẽ có kế hoạch riêng sau khi Task 1 có kết quả, vì câu 1 và câu 2 của mục 6 có thể làm đổi thiết kế.

## Global Constraints

- Văn bản mới trên giao diện và email không chứa chữ "Tingee".
- Hướng phụ thuộc module theo `apps/api/module-graph.cjs`: `organizer` không được import `event`; `event` được import `organizer`; `flows` được import mọi module, và chỉ qua `index.ts`. `pnpm lint:deps` phải qua.
- Chỉ Owner (`Permission.PAYOUT_ACCOUNT_MANAGE`) đổi được tài khoản nhận tiền của sự kiện, và phải có xác nhận lại (`REAUTH_HEADER`).
- Đổi tài khoản của sự kiện chỉ áp dụng cho đơn mới. Đơn đã có link giữ nguyên `orders.payout_account_id`.
- Không tự chuyển tiền sang tài khoản khác ngoài quy tắc đã nêu: tài khoản của sự kiện còn liên kết thì dùng nó, không thì dùng mặc định của BTC.
- Một tài khoản đã hủy liên kết không bao giờ được kích hoạt lại; liên kết lại tạo dòng `payout_accounts` mới (hành vi hiện tại, phải giữ).
- Không gọi `DELETE /v1/merchant/delete` trong bất kỳ code nào, kể cả công cụ thử.
- Làm trên nhánh mới tách từ `main`. Commit theo kiểu repo đang dùng: `feat: …`, `test: …`, `chore: …` bằng tiếng Việt.
- Chạy test API: `sh scripts/dev-env.sh pnpm --filter @tickee/api exec vitest run <đường dẫn>`. Kiểm kiểu: `pnpm typecheck`.

## Review Focus

1. Sự kiện trỏ tới tài khoản đã bị hủy liên kết sau khi chọn: đơn mới phải nhận tiền vào mặc định của BTC, không lỗi, không hết hạn. (Test ở Task 3.)
2. Cổng thanh toán từ chối VA riêng của một sự kiện: BTC không bị ngắt dịch vụ toàn bộ, các sự kiện khác vẫn bán. (Test ở Task 3.)
3. Owner đổi tài khoản của sự kiện đúng lúc một đơn đang tạo link: `orders.payout_account_id` phải là tài khoản có VA đã thực sự gửi cho cổng thanh toán. (Test ở Task 3.)
4. Owner của BTC A gửi id tài khoản hoặc id sự kiện của BTC B: 404, không đổi gì, không tiêu xác nhận lại. (Test ở Task 4.)
5. BTC chỉ còn một tài khoản nhưng sự kiện vẫn đang chọn riêng một tài khoản: Owner vẫn phải thấy mục này để biết và đặt lại. (Test ở Task 5.)

---

### Task 0: Bỏ đăng nhập bằng Google

Yêu cầu thêm ngày 2026-12-02, ngoài spec. Chỉ còn đăng nhập bằng email OTP. Tích hợp Google Sheets (OAuth client riêng, `GOOGLE_SHEETS_*`, `modules/integration`, Google fake) giữ nguyên, không đụng.

**Files:**
- Modify: `apps/api/src/modules/identity/auth.ts` (bỏ `socialProviders.google`, `account.accountLinking`, nhánh `oauth` của `validateUserInfo`, và `databaseHooks.account` nếu chỉ phục vụ token của provider)
- Delete: `apps/api/src/modules/identity/google-callback.ts` và mọi chỗ nối nó (`auth-http-gate.ts`, `identity.controller.ts`, `identity.service.ts`, `identity.config.ts`)
- Modify: `apps/api/src/platform/config/config.schema.ts` (bỏ `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), `apps/api/src/platform/config/production-rules.ts`, `.env.example`, `apps/api/test/helpers.ts`, `apps/api/test/dev-check/`, `apps/api/test/e2e-stack/main.ts`
- Modify: `packages/contracts/src` (bỏ `GoogleSignInError` và các export chỉ đăng nhập Google dùng)
- Modify: trang đăng nhập `apps/web/app/(public)/dang-nhap/` và hàm gọi đăng nhập Google trong `apps/web/lib`
- Delete: `apps/api/test/identity/google-login.test.ts`, `apps/web/e2e/login-google.spec.ts`
- Test: `apps/api/test/identity/otp-login.test.ts`, `apps/web/e2e/login.spec.ts`

**Interfaces:**
- Produces: không gì cho các task khác.

Ràng buộc:

- Không migration, không xóa dữ liệu: các dòng `accounts` của provider Google và cột liên quan giữ nguyên. Người từng đăng nhập bằng Google vào lại bằng email OTP cùng địa chỉ email và vẫn là đúng user đó.
- Các chú thích, audit action, bộ lọc log còn nhắc Google vì dữ liệu cũ hoặc vì Google Sheets thì giữ. Chỉ gỡ thứ phục vụ riêng đăng nhập Google.
- Trang đăng nhập không còn nút, dải phân cách "hoặc", hay thông báo lỗi nào của Google.

- [ ] **Step 1: Viết test**

Trong `otp-login.test.ts`:

```ts
it('không còn đăng nhập Google: POST /v1/auth/sign-in/social {provider: "google"} và GET /v1/auth/callback/google đều không tạo session, trả 4xx', …);
it('user có sẵn dòng accounts provider google đăng nhập bằng email OTP cùng email: vẫn là user đó (cùng users.id), không tạo user mới', …);
```

Trong `login.spec.ts`:

```ts
test('trang đăng nhập chỉ có email OTP: không có nút hay chữ "Google"', …);
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `sh scripts/dev-env.sh pnpm --filter @tickee/api exec vitest run test/identity/otp-login.test.ts`
Expected: test thứ nhất FAIL (route social còn trả URL chuyển hướng). Test thứ hai có thể đã pass; giữ để khóa hành vi.

- [ ] **Step 3: Gỡ code API, config, contract, web theo danh sách Files**

- [ ] **Step 4: Chạy `pnpm typecheck`, `pnpm lint:deps`, `pnpm test`, `pnpm test:e2e`**

Expected: PASS toàn bộ; `grep -rni "GOOGLE_CLIENT_" apps packages .env.example` không còn kết quả.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: bỏ đăng nhập bằng Google, chỉ còn email OTP"
```

---

### Task 1: Công cụ thử Master Merchant trên UAT

Cần trước khi chạy: Client ID và Secret Token của Master trên UAT (có scope "Bank" và quyền cổng thanh toán), và một URL công khai trỏ về máy (repo đã có `pnpm tunnel:ipn`).

**Files:**
- Create: `apps/api/test/tingee-uat-probe/main.ts`
- Create: `apps/api/test/tingee-uat-probe/tsconfig.json` (theo mẫu `apps/api/test/tingee-fake/tsconfig.json`)
- Modify: `apps/api/package.json` (thêm script `tingee:probe`, theo mẫu `tingee:fake`)
- Modify: `_bmad-output/implementation-artifacts/spec-master-merchant-bank-link.md` (ghi kết quả vào mục 6)

**Interfaces:**
- Consumes: `signTingeeRequest`/hàm ký tương đương và hàm trả lời `url-validation` trong `apps/api/src/modules/tingee/signing.ts`.
- Produces: không gì cho các task khác. Kết quả là phần "Kết quả UAT" trong spec.

- [ ] **Step 1: Viết CLI**

Đọc env `TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`, `TINGEE_BASE_URL` (mặc định `https://uat-open-api.tingee.vn`; từ chối chạy nếu là `https://open-api.tingee.vn`). Mỗi lệnh in nguyên văn request body và response body, che Secret Token.

| Lệnh | Gọi | Tham số |
|---|---|---|
| `create-merchant` | `POST /v1/merchant/create` | `--name`, `--phone`, `--email?`, `--code?` |
| `merchants` | `POST /v1/merchant/get-paging` | `--filter?` |
| `shop` | `POST /v1/shop/create-or-update` | `--merchant`, `--name` |
| `link-session` | `POST /v1/create-bank-link-session` | `--merchant`, `--shop?`, `--redirect?` |
| `accounts` | `POST /v1/get-va-paging` | `--merchant` |
| `create-link` | `POST /v1/payment-gateway/create-link` | `--merchant`, `--va`, `--amount`, `--return` |
| `listen` | mở HTTP server ở `--port` (mặc định 4020) | in header và body mọi request; trả lời `url-validation`; báo chữ ký có khớp secret Master không; luôn trả `{"code":"00","message":"Success"}` |

Không có lệnh xóa merchant.

- [ ] **Step 2: Kiểm kiểu và chạy thử lệnh không cần mạng**

Run: `pnpm --filter @tickee/api tingee:probe -- --help`
Expected: in danh sách bảy lệnh, thoát mã 0.

- [ ] **Step 3: Chạy tám phép thử và ghi kết quả**

Thêm vào spec, ngay dưới mục 6, một bảng "Kết quả UAT (ngày chạy)" với cột: câu hỏi, lệnh đã chạy, kết quả quan sát, kết luận. Thứ tự chạy:

1. `listen` + tunnel; đăng ký URL đó làm webhook thanh toán và webhook bank-link trên portal UAT của Master.
2. `create-merchant` với một số điện thoại chưa từng dùng → ghi `merchantId`. Hỏi chủ số có nhận SMS/email nào không (câu 5).
3. `merchants --filter <số>` → ghi có `code`, `creationTime` không (câu 4).
4. `create-merchant` với số của một merchant đã tồn tại ngoài Master → ghi response, rồi `merchants` và `accounts` cho merchant đó (câu 4, câu 8).
5. `link-session --merchant <id>` không có `--shop` → nếu lỗi 1031 thì chạy `shop` rồi thử lại (câu 3). Mở URL trả về trong trình duyệt, liên kết một tài khoản cá nhân; nếu có tài khoản doanh nghiệp VPBank/Vietcombank thì thử thêm (câu 6). Ghi payload webhook bank-link mà `listen` nhận được.
6. `accounts --merchant <id>` → ghi VA.
7. `create-link --merchant <id> --va <VA>` khi cổng thanh toán chỉ cấu hình ở Master (câu 1). Thanh toán link đó; ghi IPN mà `listen` nhận: có về không, có `merchantId` và `orderId` không, chữ ký khớp secret Master không (câu 2).
8. Nếu gặp mã 1033 hay 402 ở bất kỳ bước nào, ghi nguyên văn (câu 7).

- [ ] **Step 4: Dừng nếu câu 1 hoặc câu 2 không đạt**

Nếu `create-link` bị từ chối, hoặc IPN không về webhook của Master: ghi kết quả, dừng, báo người phụ trách. Task 2 đến Task 6 vẫn làm được vì không phụ thuộc Master.

- [ ] **Step 5: Commit**

```bash
git add apps/api/test/tingee-uat-probe apps/api/package.json _bmad-output/implementation-artifacts/spec-master-merchant-bank-link.md
git commit -m "chore: công cụ thử Master Merchant trên UAT và kết quả"
```

---

### Task 2: Cột tài khoản nhận tiền trên sự kiện và contract

**Files:**
- Modify: `apps/api/src/modules/event/schema.ts` (bảng `events`)
- Create: `apps/api/drizzle/0047_event_payout_account.sql` (sinh bằng `pnpm --filter @tickee/api db:generate`, đổi tên cho đúng)
- Modify: `packages/contracts/src/event.ts` (`EventSummary` dòng 181, `EventDetail` dòng 212)
- Modify: `packages/contracts/src/jobs.ts` (`JobQueue`)
- Modify: `apps/api/src/modules/organizer/payout-targets.ts`, `apps/api/src/modules/organizer/index.ts`
- Modify: `apps/api/src/modules/event/event.service.ts` (`list`, `get`), `apps/api/src/modules/event/index.ts`
- Test: `apps/api/test/event/events.test.ts`, `packages/contracts/test/` (file test của event nếu có, không thì thêm vào `events.test.ts`)

**Interfaces:**
- Produces (contracts):
  - `EventSummary.payoutAccountId: z.uuid().nullable()` — giá trị lưu, kể cả khi tài khoản đã hủy liên kết.
  - `EventPayoutAccount = z.object({ id: z.uuid(), bankName: z.string(), accountLast4: z.string(), accountName: z.string() })`
  - `EventDetail.payoutAccount: EventPayoutAccount.nullable()` — `null` khi sự kiện dùng mặc định của BTC, hoặc khi tài khoản đã chọn không còn liên kết.
  - `SetEventPayoutAccountRequest = z.object({ payoutAccountId: z.uuid().nullable() })`
  - `JobQueue.ORGANIZER_NOTIFY_EVENT_PAYOUT_CHANGED = 'organizer.notify-event-payout-changed'` và `…_DEAD_LETTER = 'organizer.notify-event-payout-changed.dead-letter'`
- Produces (organizer, export qua `index.ts`):
  - `payoutAccountLabelOf(db: DbExecutor, input: { organizationId: string; payoutAccountId: string }): Promise<{ id: string; bankName: string; accountLast4: string; accountName: string } | null>` — chỉ trả tài khoản còn liên kết (`retired_at IS NULL`) của đúng BTC đó.
- Produces (event, export qua `index.ts`):
  - `eventPayoutAccountIdOf(db: DbExecutor, eventId: string): Promise<string | null>`

- [ ] **Step 1: Viết test đọc**

Trong `events.test.ts`, thêm:

```ts
it('Sự kiện mới: payoutAccountId null, payoutAccount null', async () => {
  const created = await h.http.post(`/v1/orgs/${orgId}/events`).set('cookie', owner.cookie).send(draft()).expect(201);
  expect(EventDetail.parse(created.body)).toMatchObject({ payoutAccountId: null, payoutAccount: null });
});

it('Sự kiện trỏ tới tài khoản còn liên kết: trả nhãn; tài khoản đã hủy: payoutAccount null, payoutAccountId giữ nguyên', async () => {
  // chèn một payout_accounts hiện hành cho orgId bằng SQL (bank_name 'BIDV', account_last4 '6232', account_name 'CUONG'),
  // gán events.payout_account_id = id đó, GET → payoutAccount = { id, bankName: 'BIDV', accountLast4: '6232', accountName: 'CUONG' }
  // rồi UPDATE payout_accounts SET retired_at = now(), is_default = false; GET → payoutAccount null, payoutAccountId === id
});
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `sh scripts/dev-env.sh pnpm --filter @tickee/api exec vitest run test/event/events.test.ts`
Expected: FAIL (`payoutAccountId` không có trong response).

- [ ] **Step 3: Thêm cột, migration, contract, hai hàm đọc**

`events.payoutAccountId: uuid('payout_account_id').references(() => payoutAccounts.id)`, nullable, không index. Migration chỉ có `ALTER TABLE events ADD COLUMN payout_account_id uuid REFERENCES payout_accounts(id)`.

- [ ] **Step 4: Chạy lại, xác nhận pass; chạy `pnpm typecheck` và `pnpm lint:deps`**

Expected: PASS, không lỗi kiểu, không vi phạm hướng module. Các mock `EventDetail`/`EventSummary` phía web (`apps/web/e2e/organizer-mock.ts` và fixtures) phải thêm hai trường mới để qua kiểm kiểu.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: cột tài khoản nhận tiền trên Sự kiện và contract đi kèm"
```

---

### Task 3: Tạo link thanh toán theo tài khoản của sự kiện

**Files:**
- Modify: `apps/api/src/modules/organizer/payout-targets.ts` (thay `defaultPayoutTargetOf`)
- Modify: `apps/api/src/modules/organizer/index.ts`
- Modify: `apps/api/src/modules/ordering/payment-link.ts:184`
- Test: `apps/api/test/ordering/payment-link.test.ts`

**Interfaces:**
- Consumes: `eventPayoutAccountIdOf` (Task 2).
- Produces: `payoutTargetOf(db: DbExecutor, secretBox: SecretBox, input: { organizationId: string; preferredAccountId: string | null }): Promise<PayoutTarget | null>`.
  - `preferredAccountId` khác `null`, thuộc đúng BTC, `retired_at IS NULL`, và credential của nó còn hiện hành → trả tài khoản đó.
  - Mọi trường hợp khác → tài khoản mặc định (đúng hành vi của `defaultPayoutTargetOf` hiện tại, kể cả trả `null` khi BTC không còn tài khoản).
  - Xóa `defaultPayoutTargetOf`; sửa mọi nơi gọi còn lại thành `payoutTargetOf(…, { organizationId, preferredAccountId: null })`.

- [ ] **Step 1: Viết bốn test**

Dùng fixtures sẵn có của `payment-link.test.ts` (BTC có hai tài khoản A mặc định, B không mặc định; Tingee giả ghi lại body `create-link`).

```ts
it('Sự kiện chọn tài khoản B: create-link nhận VA của B, Đơn chụp payout_account_id = B', …);
it('Sự kiện chọn B, B đã hủy liên kết: create-link nhận VA của A (mặc định), Đơn chụp A, Đơn không hết hạn', …);
it('Sự kiện trỏ tới tài khoản của BTC khác (dữ liệu lệch): dùng mặc định của BTC sở hữu Đơn', …);
it('Tingee từ chối VA của B bằng mã "tài khoản không được phép": Đơn hết hạn sales_paused, organizations.payment_service_status của BTC vẫn active', …);
```

Test thứ nhất khẳng định cả hai vế trên cùng một đơn: `vaAccountNumber` trong body Tingee giả nhận được và `orders.payout_account_id` cùng chỉ về B (Review Focus 3).

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `sh scripts/dev-env.sh pnpm --filter @tickee/api exec vitest run test/ordering/payment-link.test.ts`
Expected: ba test đầu FAIL (VA gửi đi luôn là của A). Test thứ tư có thể đã pass nhờ nhánh `stale_account` của `applySuspension`; giữ lại để khóa hành vi.

- [ ] **Step 3: Viết `payoutTargetOf` và dùng nó trong `PaymentLinkService.attempt`**

Trong `attempt`, đọc `eventPayoutAccountIdOf(this.db.orm, order.eventId)` trong cùng khối `try` đang bọc việc đọc nơi nhận tiền (lỗi DB → trả lượt, đơn vẫn chờ), rồi gọi `payoutTargetOf`. Phần còn lại của `attempt` không đổi.

- [ ] **Step 4: Chạy lại file test và cả thư mục `test/ordering`, `test/payment`**

Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: Đơn nhận tiền vào tài khoản của Sự kiện, không có thì dùng mặc định"
```

---

### Task 4: Lệnh đổi tài khoản nhận tiền của sự kiện

**Files:**
- Create: `apps/api/src/flows/event-payout.flow.ts`
- Create: `apps/api/src/flows/event-payout.controller.ts`
- Modify: `apps/api/src/flows/flows.module.ts`
- Create: `apps/api/src/modules/organizer/event-payout-jobs.ts`, `apps/api/src/modules/organizer/event-payout-email.ts` (theo mẫu `payout-default-jobs.ts`, `payout-default-email.ts`)
- Modify: `apps/api/src/modules/organizer/index.ts`, module đăng ký queue/worker của organizer (nơi `DefaultPayoutQueues` đang được đăng ký)
- Modify: `apps/api/src/modules/event/event.service.ts`, `apps/api/src/modules/event/index.ts`
- Test: `apps/api/test/event/event-payout-account.test.ts`, `apps/api/test/organizer/event-payout-job.test.ts`

**Interfaces:**
- Consumes: `payoutAccountLabelOf` (Task 2), `consumeReauth`, `reauthProof`, `ReauthProof` từ `modules/identity/index.js`, `SetEventPayoutAccountRequest` (Task 2).
- Produces:
  - Route `PUT /v1/orgs/:orgId/events/:eventId/payout-account`, `@RequirePermission(Permission.PAYOUT_ACCOUNT_MANAGE)`, header `REAUTH_HEADER`, body `SetEventPayoutAccountRequest`, trả `EventDetail`.
  - event: `setEventPayoutAccount(tx: Tx, ctx: AccessContext, eventId: string, payoutAccountId: string | null): Promise<{ previousAccountId: string | null; changed: boolean }>` — sự kiện lạ, sai dạng, của BTC khác → ném lỗi `EVENT_NOT_FOUND` sẵn có; sự kiện `cancelled` → vẫn cho đổi.
  - organizer: `EventPayoutQueues` (có `ready()`), `enqueueEventPayoutChanged(boss: PgBoss, tx: Tx, payload: { organizationId: string; eventId: string; eventName: string; previousAccountId: string | null; nextAccountId: string | null; actorUserId: string; changedAt: string }): Promise<void>`, và lỗi `accountNotFound()` hiện có trong `payout-account.service.ts` được export.
  - flow: `changeEventPayoutAccount(deps, ctx, eventId, input, reauth): Promise<void>`.

Thứ tự trong transaction của flow: `consumeReauth` → kiểm tài khoản bằng `payoutAccountLabelOf` (khi `payoutAccountId` khác `null`; không có → `accountNotFound()`) → `setEventPayoutAccount` → nếu `changed`: `audit.record` với action `'event.payout_account_changed'`, target `{ type: 'event', id }`, `changedFields: ['payout_account_id']`, rồi `enqueueEventPayoutChanged`. Lỗi 404 ném trong transaction nên xác nhận lại không bị tiêu (như `unlink`).

Email (job gốc tách theo người nhận như `payout-default-jobs.ts`; người nhận là Owner và Admin của BTC). Payload mang id, mốc giờ và tên sự kiện (flow đọc từ `event` rồi truyền vào, vì `organizer` không được import `event`); ngân hàng và 4 số cuối đọc lúc gửi:

- Tiêu đề: `Tài khoản nhận tiền của Sự kiện {tên sự kiện} đã đổi`
- Nội dung, ba dòng: `Trước: {ngân hàng} •••• {4 số cuối}` hoặc `Trước: tài khoản mặc định của BTC`; `Sau: …` cùng dạng; `Đơn mới của Sự kiện này nhận tiền vào tài khoản mới. Nếu bạn không thực hiện thay đổi này, hãy kiểm tra ngay trang Tài khoản nhận tiền.`

- [ ] **Step 1: Viết test API**

```ts
it('Owner + xác nhận lại: đặt tài khoản B → 200, EventDetail.payoutAccount.id = B, một job gốc với previousAccountId null, nextAccountId B', …);
it('đặt null → payoutAccount null, payoutAccountId null, job với previousAccountId B, nextAccountId null', …);
it('đặt lại đúng giá trị đang có → 200, không job, không audit, xác nhận lại vẫn bị tiêu', …);
it('Admin → 403 FORBIDDEN_ROLE', …);
it('thiếu xác nhận lại → 403 REAUTH_REQUIRED, không đổi gì', …);
it('tài khoản đã hủy liên kết, id lạ, hoặc của BTC khác → 404 cùng mã với hủy liên kết tài khoản lạ; xác nhận lại còn dùng được', …);
it('Sự kiện của BTC khác hoặc id sai dạng → 404 EVENT_NOT_FOUND; xác nhận lại còn dùng được', …);
it('Đơn đã có link trước khi đổi giữ nguyên payout_account_id', …);
```

Và `event-payout-job.test.ts`: job gốc tạo một job con cho mỗi Owner/Admin; mỗi job con gửi một email có tiêu đề và ba dòng nêu trên; email không chứa chữ "Tingee".

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `sh scripts/dev-env.sh pnpm --filter @tickee/api exec vitest run test/event/event-payout-account.test.ts test/organizer/event-payout-job.test.ts`
Expected: FAIL (route 404, module chưa có).

- [ ] **Step 3: Viết job email, hàm của event, flow, controller; đăng ký vào `flows.module.ts`**

- [ ] **Step 4: Chạy lại hai file test, `test/organizer/isolation.test.ts`, `pnpm typecheck`, `pnpm lint:deps`**

Expected: PASS. Route mới mang `@RequirePermission` nên bộ test cách ly tự phủ nó.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: Owner đổi tài khoản nhận tiền của Sự kiện, có xác nhận lại và email cảnh báo"
```

---

### Task 5: Mục "Tài khoản nhận tiền" trong cài đặt sự kiện

**Files:**
- Create: `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/event-payout-account.tsx`
- Modify: `apps/web/app/(dashboard)/btc/[orgId]/su-kien/[eventId]/event-settings.tsx` (`EventSettings`, dòng 512)
- Modify: file API sự kiện trong `apps/web/lib` (cạnh các hàm gọi `/orgs/:orgId/events/:eventId` hiện có)
- Modify: `apps/web/e2e/organizer-mock.ts`
- Test: `apps/web/e2e/event-settings.spec.ts`

**Interfaces:**
- Consumes: `EventDetail.payoutAccount`, `EventDetail.payoutAccountId`, `PayoutAccountOverview` (danh sách tài khoản, chỉ Owner đọc được), `withReauth`/`isReauthRequired` từ `@/lib/auth/reauth`.
- Produces: `setEventPayoutAccount(orgId: string, eventId: string, payoutAccountId: string | null, reauthToken: string): Promise<EventDetail>`; component `EventPayoutAccount({ orgId, event, role })`.

Quy tắc hiển thị:

| Người xem | Điều kiện | Hiển thị |
|---|---|---|
| Owner | BTC có từ hai tài khoản, hoặc `event.payoutAccountId` khác `null` | Nhóm lựa chọn: "Mặc định của BTC ({ngân hàng} •••• {4 số})" và từng tài khoản đang liên kết; nút "Lưu" |
| Owner | còn lại | Không hiện mục này |
| Vai trò khác | `event.payoutAccount` khác `null` | Một dòng chỉ đọc: "{ngân hàng} •••• {4 số}" |
| Vai trò khác | còn lại | Không hiện mục này |

Văn bản cố định:

- Tiêu đề mục: `Tài khoản nhận tiền`
- Mô tả: `Đơn mới của Sự kiện này nhận tiền vào tài khoản bạn chọn. Đơn đã tạo không đổi.`
- Khi `event.payoutAccountId` khác `null` mà `event.payoutAccount` là `null`: `Tài khoản đã chọn không còn liên kết. Sự kiện đang nhận tiền vào tài khoản mặc định.`
- Sau khi lưu thành công: `Đã đổi tài khoản nhận tiền của Sự kiện.`

- [ ] **Step 1: Viết e2e**

```ts
test('Owner, BTC hai tài khoản: chọn BIDV •••• 6232, xác nhận lại, lưu → thấy thông báo thành công và lựa chọn được giữ', …);
test('Owner, BTC một tài khoản, Sự kiện dùng mặc định: không có mục Tài khoản nhận tiền', …);
test('Owner, BTC một tài khoản, Sự kiện đang chọn tài khoản đã hủy: thấy cảnh báo "không còn liên kết" và chọn lại được "Mặc định của BTC"', …);
test('Admin, Sự kiện chọn BIDV •••• 6232: thấy dòng chỉ đọc, không có nút Lưu', …);
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `pnpm test:e2e -- event-settings.spec.ts`
Expected: FAIL (không tìm thấy mục).

- [ ] **Step 3: Viết hàm API, component, gắn vào `EventSettings` ngay sau `InfoForm`; cập nhật mock**

- [ ] **Step 4: Chạy lại e2e và `pnpm typecheck`**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: chọn tài khoản nhận tiền trong cài đặt Sự kiện"
```

---

### Task 6: Hộp xác nhận hủy liên kết nêu các sự kiện bị ảnh hưởng

**Files:**
- Modify: `apps/web/app/(dashboard)/btc/[orgId]/tai-khoan-nhan-tien/linked-view.tsx` (hộp xác nhận hủy liên kết, quanh dòng 100)
- Modify: `apps/web/e2e/organizer-mock.ts`
- Test: `apps/web/e2e/payout-account.spec.ts`

**Interfaces:**
- Consumes: danh sách sự kiện của BTC (`EventList`, mỗi phần tử có `payoutAccountId` từ Task 2) qua hàm API liệt kê sự kiện sẵn có.

Khi mở hộp xác nhận cho tài khoản X, lọc các sự kiện có `payoutAccountId === X.id` và `status !== 'cancelled'`. Có ít nhất một thì thêm đoạn:

`Tài khoản này đang nhận tiền cho: {tên sự kiện 1}, {tên sự kiện 2}. Sau khi hủy, các Sự kiện này nhận tiền vào tài khoản mặc định.`

Quá năm sự kiện thì nêu năm tên đầu và `và {n} Sự kiện khác`. Không tải được danh sách sự kiện thì hộp xác nhận vẫn mở như cũ, không có đoạn này. Backend không đổi: quy tắc ở Task 3 tự đưa các sự kiện đó về mặc định.

- [ ] **Step 1: Viết e2e**

```ts
test('Hủy liên kết tài khoản đang được hai Sự kiện chọn: hộp xác nhận nêu tên hai Sự kiện và câu về tài khoản mặc định', …);
test('Hủy liên kết tài khoản không Sự kiện nào chọn: hộp xác nhận không có đoạn đó', …);
```

- [ ] **Step 2: Chạy, xác nhận fail**

Run: `pnpm test:e2e -- payout-account.spec.ts`
Expected: test thứ nhất FAIL.

- [ ] **Step 3: Sửa `linked-view.tsx` và mock**

- [ ] **Step 4: Chạy lại e2e, rồi toàn bộ `pnpm test` và `pnpm test:e2e`**

Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
git commit -am "feat: hộp xác nhận hủy liên kết nêu các Sự kiện đang dùng tài khoản"
```
