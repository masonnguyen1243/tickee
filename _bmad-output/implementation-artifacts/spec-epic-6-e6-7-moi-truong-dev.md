---
title: 'E6-7 + E5-7: môi trường dev (kiểm env trước pnpm dev, Google fake trong pnpm dev và điều khiển từ ngoài, dọn .env và DB local)'
type: 'chore'
created: '2026-11-28'
baseline_commit: 'e858402e81aafb539dd471e3d64eada6342e919e'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Ở retro Epic 6, môi trường dev bị ghi lần thứ tư (G3; trước đó G4/G5 của Epic 5). Hiện trạng:
- `.env` local trỏ Tingee production kèm `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true`.
- `.env` thiếu ba biến `GOOGLE_SHEETS_*`, nên từ Story 6.4 `pnpm dev` không khởi động được.
- DB `tickee` dừng ở migration 0037.
- BTC "test" ở DB local còn key merchant Tingee thật.
- `pnpm dev` không chạy Google fake.
- `e2e:stack` chạy Google fake trong tiến trình nên không ai điều khiển được từ ngoài. Retro phải dựng runner tạm ở cổng 4021.
- `.claude/launch.json` chưa được track.

**Approach:** Thêm `pnpm dev:check`, chạy tự động ở đầu `pnpm dev`. Script kiểm ba thứ: env hợp lệ cho api/worker, host Tingee là local, tên biến khớp `.env.example`. Script cũng kiểm migration đã áp và DB còn key Tingee thật hay không.

Phần còn lại:
- Đưa Google fake vào `pnpm dev` (`dev:google`, cổng 4020) và trỏ `.env.example` vào đó.
- Mở cổng điều khiển JSON (4021) cho Google fake, ở cả `pnpm dev` và `e2e:stack`.
- README ghi các giới hạn tốc độ hay chạm khi kiểm tay.
- Build chạy `pnpm dev:check` trước khi đề xuất kiểm trên stack local.
- Dọn `.env` và DB `tickee` ở máy này: việc local, không commit.

## Boundaries & Constraints

**Always:**
- Không in giá trị của biến env, Secret Token, refresh token hay chuỗi kết nối. Chỉ in tên biến, host và số đếm. Áp cho log của script, thông báo lỗi, output lệnh trong session và Implementation Notes.
- Sửa `.env` không xóa dòng nào. Dòng bị thay hoặc không còn dùng thì chuyển thành comment kèm ghi chú `(28/11, E5-7)`. `.env` không bao giờ được commit.
- Cổng điều khiển Google fake chỉ nghe `127.0.0.1`.
- Test hiện có dùng `startGoogleFake` chạy y như cũ. Điều khiển nằm ở module riêng, bọc object `GoogleFake` đã có.
- Gỡ key Tingee thật ở DB local đi theo đúng nửa đầu của `replaceKey`: credential đặt `retired_at = now()`; payout account của BTC đó đặt `retired_at = now()` và `is_default = false`. Làm trong một transaction. Không xóa dòng nào.

**Never:**
- Không sửa `apps/api/src`. `dev:check` chỉ import `loadConfig` và `isLocalHost` có sẵn.
- Không gọi Google hay Tingee thật, kể cả lúc kiểm.
- Không thêm git hook để tự migrate khi chuyển nhánh. `pnpm dev` đã migrate khi khởi động, còn `dev:check` báo migration chưa áp (lý do ở Design Notes).
- Không đụng DB `tickee_test`, `tickee_e2e` và `tickee_retro_e6` (DB retro để lại, Mason tự `DROP` nếu muốn).
- Không sửa `.claude/skills/bmad-build/*`. Chỉ sửa `_bmad/custom/bmad-build.toml`.
- Kiểm Google Sheets với Google thật (OAuth client thật, `drive.file`, thùng rác): đích `E6-1`. Spec này chỉ để `.env` sẵn client: đổi sang Google thật là bỏ ba URL fake và thêm redirect URI ở Google Console.
- README hướng dẫn đưa web dev qua HTTPS tới điện thoại: đích `E5-3`.
- Không thêm cấu hình mới vào `.claude/launch.json`, chỉ track file như hiện có.

## I/O & Edge-Case Matrix

`pnpm dev:check` (mức: lỗi → thoát 1 và `pnpm dev` dừng; cảnh báo → in rồi thoát 0):

| Scenario | Input / State | Expected Output / Behavior | Mức |
|---|---|---|---|
| Không có `.env` | file thiếu | Báo `cp .env.example .env` | lỗi |
| Thiếu tên biến | tên có (không comment) trong `.env.example`, không có trong `.env` | Liệt kê tên, gợi ý chép dòng từ `.env.example` | lỗi |
| Thừa tên biến | tên có trong `.env`, không có trong `.env.example` | Liệt kê tên | cảnh báo |
| Env không hợp lệ | `loadConfig` của vai api hoặc worker ném `ConfigError` | In các issue theo vai, không in giá trị | lỗi |
| Tingee thật có cờ | host `TINGEE_BASE_URL` không local, `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true` | In host, nhắc bỏ cờ sau khi xong UAT (README "Hai bẫy") | cảnh báo |
| DB không tới được | kết nối `MIGRATION_DATABASE_URL` lỗi | Gợi ý `docker compose up -d --wait` | lỗi |
| Migration mới chưa áp | entry journal chưa có hash trong `drizzle.__drizzle_migrations`, `when` > max `created_at` | Liệt kê tag, báo `pnpm dev` sẽ tự áp | cảnh báo |
| Migration bị Drizzle bỏ qua | như trên nhưng `when` ≤ max `created_at` | Liệt kê tag, giải thích Drizzle sẽ bỏ qua âm thầm, cách sửa: dựng lại DB local | lỗi |
| DB chạy migration lạ | hash trong DB không khớp file nào của journal | Liệt kê số dòng, báo DB đã chạy migration của nhánh khác | cảnh báo |
| Key Tingee thật trong DB | `tingee_credentials` có dòng `retired_at IS NULL`, `client_id` không thuộc `DEMO_MERCHANTS` | Nêu tên BTC, không nêu `client_id` | cảnh báo |
| Mọi thứ ổn | — | Một dòng "Môi trường dev ổn" | thoát 0 |

Cổng điều khiển Google fake: route lạ → 404; body sai → 400 kèm lý do; `spreadsheetId` lạ → 404. Đều trả JSON `{ "error": … }`.

**Quyết định (Mason, 28/11/2026):**
- `.env` local dùng Tingee fake (trả lời câu hỏi mở 6 của retro Epic 6): `TINGEE_BASE_URL=http://localhost:4010`.
- `TINGEE_ALLOW_REAL_IN_DEVELOPMENT`, `TINGEE_CLIENT_ID` và `TINGEE_SECRET_TOKEN` chuyển thành comment kèm ghi chú `(28/11, E5-7)`. Không xóa dòng nào.
- Muốn thử Tingee thật thì làm theo README "Hai bẫy của `.env` local", mục UAT.

</frozen-after-approval>

## Code Map

- `apps/api/test/google-fake/server.ts` -- `startGoogleFake(options)` (`:239`). Options `{clientId, clientSecret, port?, host?, log?}` (`:149`). Knob trên `GoogleFake` (`:157-218`): `consent`, `account`, `tokenReplies`, `refreshReplies`, `sheetsReplies`, `revokeAll`, `values`, `tab`, các hàm sửa dòng/cột/tab, `deleteSpreadsheet`, `reset`, `spreadsheets` (Map). Kiểu `FakeTokenReply` (`:49`), `FakeSheetsReply` (`:62`). Không có route điều khiển (`:877-883`). Fake bắt `client_id` khớp options (`:449`). Không sửa file này, trừ khi cần export thêm một kiểu.
- `apps/api/test/tingee-fake/main.ts` + `tingee-fake/tsconfig.json` -- mẫu cho runner riêng: đọc cổng từ env, nghe `127.0.0.1`, in URL, đóng khi `SIGINT`/`SIGTERM`, outDir `node_modules/.cache/<tên>`.
- `apps/api/test/e2e-stack/main.ts` -- `GOOGLE_FAKE_PORT = 4020` (`:51`); `stackEnv()` đè ba URL Google (`:60-78`); kiểm cổng bận (`:144-155`); khởi Google fake (`:280-286`), handle không lộ ra ngoài.
- `apps/api/test/dev-seed/{seed.ts,main.ts,tsconfig.json}` -- mẫu cho script TS: `loadConfig({...env, APP_ROLE:'migrate'})`, từ chối `NODE_ENV=production` (`seed.ts:330`), kết nối bằng `MIGRATION_DATABASE_URL` (`:347`), dùng `pg`.
- `apps/api/src/platform/config/` -- `loadConfig` và `ConfigError`. Luật Tingee ở development nằm ở `config.schema.ts:379-389`; khối `googleSheets` bắt buộc cho api và worker (`:244-263`, `:313`, `:513`). `isLocalHost`/`isLocalUrl` ở `production-rules.ts:81-90`. Chỉ import, không sửa.
- `apps/api/drizzle/meta/_journal.json` -- 41 entry `{idx, when, tag}`. Bảng `drizzle.__drizzle_migrations(id, hash, created_at)`: `hash` = sha256 của nội dung `drizzle/<tag>.sql`, `created_at` = `when`. Drizzle chỉ áp entry có `when` > max `created_at` (`drizzle-orm/pg-core/dialect.js:57-67`).
- `apps/api/test/tingee-fake/demo-merchants.ts` -- `DEMO_MERCHANTS` (client id `demo-btc-co-tai-khoan`, `demo-btc-chua-lien-ket`).
- `apps/api/src/modules/organizer/schema.ts:171-212` -- `tingee_credentials` (`organization_id`, `client_id`, `retired_at`) và `payout_accounts.tingee_credential_id`. `payout-account.service.ts:447-520` (`replaceKey`) là mẫu retire.
- `turbo.json` -- `@tickee/api#dev:tingee` (dependsOn `^build`, persistent, cache false) là mẫu cho `dev:google`. Root `package.json:9` là script `dev`. `apps/api/package.json` có `dev:tingee` / `tingee:fake`.
- `.env.example` -- client giữ chỗ Google Sheets (`:72-73`), `GOOGLE_SHEETS_TOKEN_KEYS` (`:79`), ba URL Google đang comment, trỏ Google thật (`:80-84`).
- `README.md` -- "Chạy local" (`:20-50`), "Hai bẫy của `.env` local" (`:88-120`), "Google Sheets" (`:320-361`), "Playwright full-stack" (`:557-577`).
- `_bmad/custom/bmad-build.toml:144-173` -- On Complete "Kiểm thủ công chưa làm", bước 3 "Kiểm ngay … trên stack local" (`:157`). Luật "không khuyến nghị Hoãn khi chỉ thiếu bước cài đặt local" ở `:112-113`.
- Giới hạn tốc độ, đều đếm trong bảng DB, không có env đè:
  - OTP gửi: 60 giây mỗi email, 5 mỗi email mỗi giờ, 20 mỗi IP mỗi giờ (`identity/otp-rate-limit.ts:19-26`), bảng `otp_send_events`.
  - OTP nhập sai: quá 15 lần trong 24 giờ thì khóa (`:32`), bảng `otp_verify_failures`.
  - Bắt đầu đăng nhập Google: 60 mỗi IP mỗi giờ, bảng `google_start_events`.
  - TOTP: 5 lần sai thì khóa 15 phút, bảng `totp_verify_failures`.
  - Tạo Đơn: 10 mỗi user và 600 mỗi IP trong 10 phút, bảng `order_create_attempts`.
  - Tra check-in: 60 mỗi user và 600 mỗi IP trong 10 phút, bảng `checkin_lookup_attempts`.
  - Presign ảnh: 50 mỗi BTC và 100 mỗi user trong 24 giờ, bảng `event_image_presigns`.
  - Lời mời: 20 mỗi BTC trong 24 giờ.
  - `PENDING_ORDER_EXISTS`: mỗi Người mua chỉ có một Đơn chờ.
- Hiện trạng máy này (đo 28/11): DB `tickee` có 38/41 migration (tới `0037_checkers_revoked_check`). BTC "test" có một credential hiện hành không phải demo, kèm 3 payout account. Thiếu trong `.env` so với `.env.example`: `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET`, `GOOGLE_SHEETS_TOKEN_KEYS`, `ADMIN_ALLOWED_CIDRS`, `OPS_ALERT_EMAILS`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `TINGEE_ORDER_STATUS_QUERY`. Thừa: `TINGEE_ALLOW_REAL_IN_DEVELOPMENT`, `TINGEE_CLIENT_ID`, `TINGEE_SECRET_TOKEN`.

## Tasks & Acceptance

**Execution:**
- [x] `apps/api/test/google-fake/control.ts` (mới) -- `startGoogleFakeControl(fake, {port, host?})`: server HTTP JSON nghe `127.0.0.1`, trả `{url, close()}`. Route:
  - `GET /state` trả `consent`, `account`, số phản hồi đang chờ của từng hàng, và danh sách spreadsheet (id, tiêu đề, tab, số dòng). Không trả token.
  - `POST /consent` `{value}`, `POST /account` `{value}`.
  - `POST /replies/{token|refresh|sheets}` `{replies:[…]}`: nối thêm vào hàng chờ.
  - `POST /revoke-all`, `POST /reset`.
  - `GET /spreadsheets/:id/values?tab=`.
  - `POST /spreadsheets/:id/{delete|insert-rows|delete-rows|set-cell|insert-columns|delete-column|move-column|sort-rows|rename-tab|add-tab|delete-tab}` với tham số như hàm cùng tên. `sort-rows` nhận `{column, direction}`.
  - Validate body bằng zod; lỗi theo Matrix. -- Lý do: thay runner tạm của retro, dùng chung cho `dev:google` và `e2e:stack`.
- [x] `apps/api/test/google-fake/main.ts` + `apps/api/test/google-fake/tsconfig.json` (mới) -- runner theo mẫu `tingee-fake/main.ts`:
  - Fake nghe `GOOGLE_FAKE_PORT ?? 4020`, cổng điều khiển `GOOGLE_FAKE_CONTROL_PORT ?? 4021`.
  - `clientId`/`clientSecret` lấy từ `GOOGLE_SHEETS_CLIENT_ID`/`_SECRET`; thiếu thì thoát 1 và nêu tên biến.
  - In ba URL cần đặt và URL điều khiển; đóng cả hai server khi nhận tín hiệu.
  - outDir `node_modules/.cache/google-fake`. -- Lý do: mục hoãn "`pnpm dev` không chạy Google fake, và `.env.example` để ba URL Google trỏ vào Google thật" (`deferred-work.md`, `story: E5-7`).
- [x] `apps/api/test/e2e-stack/main.ts` -- khởi cổng điều khiển 4021 ngay sau Google fake, thêm 4021 vào danh sách kiểm cổng bận, in URL điều khiển, đóng khi tắt stack. -- Lý do: điều khiển Google fake từ ngoài (E6-7).
- [x] `apps/api/test/google-fake/control.test.ts` (mới) -- khởi fake và cổng điều khiển trên cổng ngẫu nhiên, kiểm:
  - `revoke-all` làm lời refresh kế tiếp trả `invalid_grant`.
  - `replies/sheets` với `{status:429}` được trả cho lời gọi Sheets kế tiếp.
  - `consent: deny` và `account` có tác dụng.
  - `insert-columns` và `sort-rows` đổi `values`.
  - `/state` không chứa token đã cấp.
  - 404 và 400 theo Matrix.
- [x] `apps/api/test/dev-check/check.ts` (mới) -- hàm thuần, không đọc file hay DB:
  - So tên biến (bỏ dòng comment).
  - Phân loại migration theo Matrix: đầu vào là entry journal kèm hash và các dòng đã áp.
  - Phân loại host Tingee theo cờ (dùng `isLocalHost`).
  - Gom kết quả thành danh sách `{level, message}`. -- Lý do: test được theo bảng.
- [x] `apps/api/test/dev-check/main.ts` + `apps/api/test/dev-check/tsconfig.json` (mới) -- phần IO:
  - Đọc `.env` và `.env.example` ở gốc repo bằng `node:util` `parseEnv`; env áp như `node --env-file`: biến đã có trong shell được ưu tiên.
  - Gọi `loadConfig` với `APP_ROLE` lần lượt `api` và `worker`. Từ chối chạy khi `NODE_ENV=production`.
  - Đọc journal và hash file SQL; truy vấn `drizzle.__drizzle_migrations` và `tingee_credentials` (join tên BTC) bằng `MIGRATION_DATABASE_URL`.
  - In theo mức; thoát 1 nếu có lỗi.
  - outDir `node_modules/.cache/dev-check`.
- [x] `apps/api/test/dev-check/check.test.ts` (mới) -- mỗi dòng của Matrix `dev:check` là một ca, trừ ca "không có `.env`" và "DB không tới được" (thuộc phần IO). Thêm một ca kiểm rằng message không chứa giá trị biến.
- [x] `apps/api/package.json` -- thêm script:
  - `google:fake`: tsc + node `--env-file-if-exists=../../.env`.
  - `dev:google`: `pnpm run google:fake`.
  - `dev:check`: tsc + node, không dùng `--env-file`; script tự đọc `.env`. -- Lý do: theo mẫu `tingee:fake` / `db:seed`.
- [x] `turbo.json` -- thêm `@tickee/api#dev:google` (dependsOn `^build`, persistent, cache false). -- Lý do: như `dev:tingee`.
- [x] `package.json` (gốc) -- thêm `"dev:check": "pnpm --filter @tickee/api dev:check"`; `dev` thành `pnpm dev:check && turbo dev dev:worker dev:tingee dev:google --ui=tui`. -- Lý do: chặn `.env` hỏng trước khi mở TUI.
- [x] `.env.example` -- bỏ comment ba URL Google và trỏ vào Google fake (`http://127.0.0.1:4020/o/oauth2/v2/auth`, `http://127.0.0.1:4020/token`, `http://127.0.0.1:4020`, đúng như `stackEnv()`). Ghi chú cách đổi sang Google thật: bỏ ba dòng, đặt client thật (E6-1). -- Lý do: mục hoãn E5-7.
- [x] `README.md` -- sửa các mục:
  - "Chạy local": `pnpm dev` chạy `dev:check` rồi thêm Google fake ở 4020, cổng điều khiển 4021.
  - Mục mới "Kiểm môi trường (`pnpm dev:check`)": bảng các mức. Sau khi chuyển nhánh có migration mới thì khởi động lại `pnpm dev` (tự migrate) hoặc chạy `pnpm --filter @tickee/api db:migrate`. Thêm ca Drizzle bỏ qua migration.
  - "Google Sheets": fake là mặc định ở local; các bước sang Google thật.
  - Mục mới "Điều khiển Google fake": các route kèm ví dụ `curl` cho `pnpm dev` và `e2e:stack`.
  - Mục mới "Giới hạn hay chạm khi kiểm tay": bảng từ Code Map, kèm lệnh xóa dòng trong bảng đếm ở DB `tickee` qua `docker compose exec postgres psql -U postgres -d tickee -c "…"`.
  - "Playwright full-stack": thêm cổng 4021.
- [x] `_bmad/custom/bmad-build.toml` -- bước 3 của "Kiểm thủ công chưa làm": chạy `pnpm dev:check` trước khi đề xuất `pnpm dev` hay kiểm trên stack local. Có lỗi thì sửa ngay như một bước cài đặt local (luật `:112-113`), không đề xuất Hoãn vì lý do đó. -- Lý do: retro Epic 6 G3.
- [x] `.claude/launch.json` -- `git add` nguyên trạng. -- Lý do: E6-7.
- [x] **Local, không commit** -- `.env`:
  - Tingee theo Quyết định: `TINGEE_BASE_URL=http://localhost:4010`; cờ và hai biến thừa chuyển thành comment.
  - Thêm `GOOGLE_SHEETS_CLIENT_ID`/`_SECRET` bằng giá trị của `GOOGLE_CLIENT_ID`/`_SECRET` (dùng lại client đăng nhập, README cho phép).
  - Thêm `GOOGLE_SHEETS_TOKEN_KEYS=v1:<openssl rand -base64 32 mới>`.
  - Thêm ba URL Google fake.
  - Thêm `ADMIN_ALLOWED_CIDRS`, `OPS_ALERT_EMAILS`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `TINGEE_ORDER_STATUS_QUERY` với giá trị của `.env.example`.
  - Sửa bằng script, không hiện giá trị lên màn hình.
- [x] **Local, không commit** -- DB `tickee`:
  - `pnpm --filter @tickee/api build && pnpm --filter @tickee/api db:migrate` (tới 0040).
  - Retire key Tingee thật của BTC "test" theo Always, bằng `docker compose exec postgres psql -U postgres -d tickee` trong một transaction. Chỉ in số dòng đổi.
- [x] **Local** -- chạy `pnpm dev:check` (thoát 0, không cảnh báo nào ngoài các mục đã biết), rồi kiểm như Verification.

**Acceptance Criteria:**
- Given `.env` và DB `tickee` đã dọn, when chạy `pnpm dev`, then `dev:check` qua, api, worker, web, Tingee fake và Google fake cùng chạy, và `GET http://localhost:3001/readyz` trả 200.
- Given `pnpm dev` đang chạy và BTC demo đã seed, when Owner bấm "Kết nối Google Sheets" ở tab Cài đặt của một Sự kiện, then OAuth đi qua Google fake (không tới Google thật) và kết nối thành "Đã kết nối".
- Given kết nối Sheets đang `active` trên `pnpm dev` hoặc `e2e:stack`, when gọi `curl -X POST http://127.0.0.1:4021/revoke-all` rồi có một Đơn mới được trả tiền, then kết nối thành "Mất quyền" và banner hiện ở dashboard.
- Given `pnpm dev` đang chạy, when chạy `pnpm --filter @tickee/api e2e:stack`, then stack dừng trước khi khởi động và báo cổng 4010, 4020 và 4021 đang bận.
- Given đã xong, then DB `tickee` có 41/41 migration; không BTC nào còn credential hiện hành ngoài `DEMO_MERCHANTS`; `git ls-files .claude/launch.json` có kết quả; `git status` không có `.env`.

## Design Notes

Không dùng git hook để migrate khi chuyển nhánh:
- Repo chưa có công cụ hook nào. Hook phải bật bằng `core.hooksPath` trên từng máy, tức đổi cấu hình git qua script `prepare`.
- Hook chạy migrate khi `pnpm dev` đang giữ kết nối thì đua với worker.
- `pnpm dev` đã migrate mỗi lần khởi động. Việc còn thiếu là biết khi nào phải khởi động lại, và `dev:check` lo việc đó, kể cả ca Drizzle bỏ qua âm thầm một migration có `when` cũ hơn (hay gặp khi chuyển giữa các nhánh có migration song song).

Cổng điều khiển tách khỏi cổng của fake (4021 so với 4020), để mặt "Google" của fake giữ đúng các đường Google có thật. Test hiện có không thấy gì thay đổi.

## Verification

**Commands:**
- `pnpm --filter @tickee/api typecheck` -- expected: exit 0.
- `pnpm --filter @tickee/api exec vitest run test/dev-check test/google-fake` -- expected: mọi test pass.
- `pnpm --filter @tickee/api test` -- expected: exit 0. Test đỏ rồi xanh thì ghi mục hoãn E2-8 theo luật.
- `pnpm dev:check` -- expected: thoát 0 sau phần local.
- `git status --short` -- expected: không có `.env`; có `.claude/launch.json` đã add.

**Manual checks:**
- Chạy `pnpm dev` ở nền, kiểm `/readyz`, `GET http://127.0.0.1:4021/state`, rồi đi luồng "Kết nối Google Sheets" bằng browser pane với BTC demo. Tắt `pnpm dev` khi xong.
- Chạy `e2e:stack` (sau khi tắt `pnpm dev`), gọi `revoke-all` qua `curl`, thấy kết nối thành "Mất quyền".

## Implementation Notes

- `DEMO_CLIENT_IDS` (`dev-check/check.ts`) chép client ID của `DEMO_MERCHANTS` thay vì import `tingee-fake/demo-merchants.ts`: file đó import `@tickee/contracts`, mà `dev:check` chạy trước khi turbo build contracts (clone mới hay worktree mới chưa có `packages/contracts/dist` thì `tsc` của `dev:check` hỏng và chặn `pnpm dev`). `check.test.ts` có ca giữ hai danh sách khớp nhau.
- Đổi sang Google thật: `.env.example` và README ghi "để trống giá trị ba URL" thay cho "bỏ ba dòng". Bỏ dòng thì `dev:check` báo thiếu tên biến (lỗi, theo Matrix); giá trị trống thì `loadConfig` lấy endpoint thật của Google.
- `.env.example` trỏ ba URL Google vào fake (http), nên hai test "env của image (NODE_ENV=production) với giá trị y `.env.example`" (`config.test.ts`, `roles.process.test.ts`) thêm `GOOGLE_OAUTH_AUTHORIZE_URL`, `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_SHEETS_API_URL` vào danh sách biến vi phạm của api và worker (luật https ở production).
- So tên biến bỏ dòng comment ở cả hai file: biến tùy chọn chỉ có dạng comment trong `.env.example` (vd. `OPS_ALERT_COOLDOWN_MINUTES`) mà đặt trong `.env` thì thành cảnh báo "thừa".
- Tingee thật không cờ: `dev:check` không thêm thông báo riêng, vì `loadConfig` của api/worker đã báo lỗi `TINGEE_BASE_URL` ở `development`.
- Cổng điều khiển: thêm kiểm chỉ số ngoài lưới (400) và không cho xóa tab cuối (400, như Google), vì các hàm của fake không tự kiểm; `/state` trả thêm URL xem của spreadsheet; option `log` để ghi lệnh điều khiển vào log của `dev:google` và `google-fake.log` của stack e2e.
- Local (28/11): `.env` sửa bằng script, không in giá trị: 4 dòng chuyển thành comment kèm ghi chú (`TINGEE_BASE_URL` cũ, `TINGEE_ALLOW_REAL_IN_DEVELOPMENT`, `TINGEE_CLIENT_ID`, `TINGEE_SECRET_TOKEN`), thêm `TINGEE_BASE_URL=http://localhost:4010` và 13 biến theo Tasks; không dòng gốc nào mất (đã đối chiếu từng dòng).
- Local (28/11): DB `tickee` migrate 38 → 41/41. BTC "test" có 3 payout account nhưng chỉ 1 còn hiện hành (2 đã gỡ trước đó), nên retire theo nửa đầu của `replaceKey` đổi 1 credential và 1 payout account (chỉ dòng `retired_at IS NULL`, giữ `retired_at` cũ của 2 dòng đã gỡ), trong một transaction có kiểm số dòng trước khi commit.
- Kiểm chứng (28/11): `pnpm --filter @tickee/api typecheck` exit 0; `vitest run test/dev-check test/google-fake` 26/26 pass; `pnpm --filter @tickee/api test` 115 file, 2023 test pass ngay lần đầu (không test đỏ rồi xanh); `pnpm dev:check` → "Môi trường dev ổn." (thoát 0). IO của `dev:check` thử riêng: không có `.env`, DB không tới được (chỉ in host:cổng), `NODE_ENV=production` → đều thoát 1. Lệnh SQL trong README (dựng lại DB, gỡ bảng đếm) chạy thử trên DB tạm và trong transaction `ROLLBACK`.
- Kiểm thủ công (28/11): `pnpm dev` ở nền — `dev:check` qua, api/worker/web/Tingee fake/Google fake cùng chạy, `/readyz` 200, `GET :4021/state` trả JSON. Luồng "Kết nối Google Sheets" bằng browser pane với BTC demo: OAuth qua Google fake (log dev không có host Google nào), kết nối "Đã kết nối". `curl -X POST :4021/revoke-all` rồi mua và trả một Đơn qua trang thanh toán giả → kết nối `auth_revoked`, banner "Mất quyền ghi Google Sheets" ở dashboard. Lúc `pnpm dev` chạy, `e2e:stack` dừng trước khi dựng và báo cổng 3001, 4010, 4020, 4021 bận (lượt đó còn báo nhầm "Mailpit chưa chạy" dù Mailpit trả 200: lần dựng stack sau không lặp lại). Tắt `pnpm dev`, chạy `e2e:stack`: dòng "Sẵn sàng" có URL điều khiển; script API (OTP → tạo Sự kiện → kết nối qua fake → `revoke-all` → Đơn được trả) cho `active` → `auth_revoked`. Dữ liệu thử còn lại ở DB `tickee`: Sự kiện "E4 S10 Ảnh…" của BTC Demo có kết nối Sheets `auth_revoked` và một Đơn `paid`.
- Bước 3 (audit Matrix, 28/11): hai dòng IO của Matrix `dev:check` ("Không có `.env`", "DB không tới được") chưa có test tự động. Tách phần IO của `dev-check/main.ts` sang `dev-check/run.ts` (`runDevCheck`, `readDb` nhận đường dẫn và env), `main.ts` chỉ còn là điểm vào; thêm `dev-check/run.test.ts` cho hai dòng đó (DB: cổng 1 trên loopback, message chỉ có host:cổng).
- Kiểm chứng sau lượt patch review (29/11): `pnpm --filter @tickee/api typecheck` exit 0; `pnpm --filter @tickee/api test` 116 file, 2034 test pass ngay lần đầu (không test đỏ rồi xanh; `MaxListenersExceededWarning` như các epic trước); `pnpm dev:check` → "Môi trường dev ổn.".

## Review Triage Log

Lượt 1 (29/11/2026). Nguồn: VG = verification-gap, BH = blind-hunter, EC = edge-case-hunter.

| # | Nguồn | Phát hiện | Verdict | Bằng chứng | Route |
|---|---|---|---|---|---|
| 1 | VG, BH | `readDb` chưa từng chạy trên DB đã migrate: hash journal và câu SQL thật chưa có test | medium | `check.test.ts` dùng hash giả, `run.test.ts` dừng ở lỗi kết nối. Hash lệch thì `pnpm dev` thoát 1 với mọi người | patch |
| 2 | VG, BH | `runDevCheck` ngoài nhánh thiếu `.env` chưa có test (gộp `extra`, shell thắng `.env`, chặn production, `MIGRATION_DATABASE_URL` trống) | medium | Bỏ `...extra` thì DB chết vẫn "ổn", mà không test nào đỏ | patch |
| 3 | VG | Ba URL Google của `.env.example` không được so với đường fake thật phục vụ | low | `e2e-stack` đè bằng hằng riêng; gõ sai đường thì CI vẫn xanh mà "Kết nối Google Sheets" ở `pnpm dev` hỏng | patch |
| 4 | VG | Luật so ô của `sort-rows` (ô trống cuối, số trước chữ, đảo khi `desc`) không có test | low | Test chỉ sắp cột toàn số hoặc toàn chữ | patch |
| 5 | VG | Hai `main.ts` chỉ kiểm tay | low | Lỗi hiện ngay ở lần `pnpm dev` đầu; test tiến trình thêm phức tạp; `tingee-fake/main.ts` và `dev-seed/main.ts` cũng không có | reject |
| 6 | VG, BH | `run.ts` và `run.test.ts` chưa track | false | Chưa commit gì. Bước commit add mọi file của thay đổi | reject |
| 7 | VG, BH | Comment còn ghi IO ở `main.ts` (`check.ts` đầu file, doc `DbSnapshot`, `check.test.ts`); doc `DbSnapshot` nói `null` nhưng `null` thuộc `DevCheckInput.db` | low | Sai sau khi tách `run.ts`. Sửa trực tiếp | patch |
| 8 | BH | Migration bị sửa sau khi áp bị báo "chưa áp, Drizzle bỏ qua", kèm cảnh báo "dòng lạ" trùng | low | Hash mới không có trong DB và `when` = `created_at` của chính nó, nên rơi vào nhánh bỏ qua. Lời khuyên dựng lại DB vẫn đúng nhưng message sai bản chất. Hay gặp khi đang sửa migration của story | patch |
| 9 | BH | Spec ghi số test trước khi tách `run.ts` | low | Sửa spec. Kiểm chứng đầy đủ chạy lại sau lượt patch | reject |
| 10 | BH, EC | Lỗi đọc journal hay file SQL bị báo là "Không đọc được DB" | low | `readJournal` nằm trong khối `try` truy vấn DB. Journal xung đột merge khi các nhánh song song cùng thêm migration là ca có thật | patch |
| 11 | BH | `MIGRATION_DATABASE_URL` sai dạng làm script crash kèm stack | low | `new pg.Client` nằm ngoài `try`. Sửa trực tiếp | patch |
| 12 | BH | `dev:check` không chạy `loadConfig` cho vai `migrate` | low | Vai `migrate` chỉ cần `MIGRATION_DATABASE_URL`; sau patch #11, lỗi của biến này đã thành finding DB | reject |
| 13 | BH | Nhánh `ETIMEDOUT` hầu như không chạy (timeout của pg không có `code`) | low | Ở local hay gặp ECONNREFUSED; lời khuyên vẫn có `docker compose up` | reject |
| 14 | BH, EC | Truy vấn DB không có timeout | low | `pnpm dev` chạy `dev:check` trước turbo nên không đua với migrate của chính nó; chưa thấy treo | reject |
| 15 | BH, EC | Cổng chặn không có đường vòng; lỗi type trong config chặn `pnpm dev` | low | Intent (Matrix: lỗi thì `pnpm dev` dừng). Lỗi type ở `src/platform/config` cũng làm turbo build api hỏng, nên không thêm hại | reject |
| 16 | BH, EC | Thiếu tên biến tùy chọn (hay biến chỉ có trong shell) là lỗi | low | Intent: dòng "Thiếu tên biến" của Matrix | reject |
| 17 | BH, EC | `dev:google` chết với stack `EADDRINUSE` khi 4020/4021 bận | low | Còn `e2e:stack` hay fake cũ thì turbo dừng cả phiên mà không nêu cổng. Thêm thông báo thẳng | patch |
| 18 | BH | `dev:check` không kiểm cổng dev trống | low | Tính năng mới ngoài intent; #17 lo thông báo | reject |
| 19 | BH, EC | `GOOGLE_FAKE_PORT=` (trống) thành cổng ngẫu nhiên | low | `Number('' ?? 4020)` = 0. Sửa trực tiếp `??` → `\|\|` | patch |
| 20 | BH | Không cảnh báo URL Google thật đi với client giữ chỗ; `GOOGLE_FAKE_PORT` không có trong `.env.example`; không kiểm `NaN` | low | Hành vi mới, ít gặp | reject |
| 21 | BH | Trang web trong trình duyệt gửi được simple request tới cổng điều khiển | low | Chỉ đổi trạng thái fake dev; `/state` không có token; phải nhắm đúng `127.0.0.1:4021` | reject |
| 22 | BH | Schema phản hồi chép tay từ `server.ts` | low | Lệch thì trả 400 ngay, dễ thấy | reject |
| 23 | BH, EC | `add-tab`/`rename-tab` nhận tên trùng; lệnh lỗi không ghi log | low | Chỉ khi người kiểm tự làm | reject |
| 24 | BH, EC | `count` không có trần: `insert-rows`/`insert-columns` có thể làm hết heap | low | `z.int()` nhận tới 2^53. Thêm trần là sửa trực tiếp | patch |
| 25 | BH | Không có script `db:reset` | low | Tính năng mới; lệnh trong README đã chạy thử | reject |
| 26 | EC | `add-tab` trên spreadsheet không có tab nào | low | Worker luôn tạo Sheet có một tab; `delete-tab` chặn xóa tab cuối | reject |
| 27 | EC | Percent-encoding hỏng ở id trả 500 thay vì 404 | low | Hiếm; vẫn trả JSON lỗi | reject |
| 28 | EC | `.env` có mà `.env.example` thiếu thì crash | low | `.env.example` được track | reject |
| 29 | EC | Hash đã áp nhưng `when` mới hơn max (cùng SQL, timestamp mới) thì Drizzle chạy lại | low | Chỉ khi tạo lại migration giữ nguyên nội dung mà đổi timestamp | reject |
| 30 | EC | `created_at` NULL làm Drizzle áp lại hết | false | Migrator của Drizzle luôn ghi `created_at` = `folderMillis`; NULL chỉ có khi chèn tay | reject |
| 31 | EC | `NODE_ENV` khác `development` cùng host Tingee thật mà không cờ thì qua | low | `.env` đặt `development`; `production` bị từ chối | reject |
| 32 | EC | Spec ghi "bỏ ba URL fake" còn code cần giữ tên với giá trị trống | false | `load-config.ts:51` bỏ biến rỗng nên dùng mặc định thật (đã chạy: `https://accounts.google.com/o/oauth2/v2/auth`). README và `.env.example` ghi đúng cách này; sửa câu chữ là sửa spec | reject |
