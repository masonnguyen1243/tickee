# Tickee

Monorepo pnpm + Turborepo theo Structural Seed của Architecture Spine.

```text
apps/web            Next.js — chỉ render, gọi REST /v1 (không DB; secret duy nhất là REVALIDATE_SECRET, chỉ ở server)
apps/api            NestJS — một image, ba vai: APP_ROLE=api | worker | migrate
  src/modules/      12 mô-đun miền; gọi nhau chỉ qua modules/<name>/index.ts
  src/flows/        luồng ghi nhiều mô-đun (AD-25)
  src/platform/     config, db (+tx), logging, http, jobs
  drizzle/          migration
  module-graph.cjs  sơ đồ hướng phụ thuộc mô-đun (AD-10) — sửa mũi tên ở đây
packages/contracts  schema Zod, mã lỗi, danh sách cột PII, formatVnd
```

## Yêu cầu

- Node ≥ 26.12.1, pnpm 12.15.0 (`npm i -g pnpm@12.15.0`), Docker.

## Chạy local

```sh
cp .env.example .env
docker compose up -d --wait        # Postgres 18.6 (role tickee_migrator, tickee_app; DB tickee, tickee_test) + Mailpit
                                   # + MinIO (ảnh Sự kiện, http://localhost:9000; console http://localhost:9001)
pnpm install

# Chế độ dev: kiểm .env và DB (`pnpm dev:check`), migrate DB, rồi api (http://localhost:3001) + worker + web
# (http://localhost:3000) + contracts + Tingee fake (http://localhost:4010) + Google fake (http://127.0.0.1:4020, cổng
# điều khiển http://127.0.0.1:4021); tự build lại khi sửa code
pnpm dev
# Bộ giao diện "Mực & Chanh" (trang UI kit nội bộ): http://localhost:3000/ui-kit

# Terminal khác, sau khi `pnpm dev` đã migrate: BTC demo có tài khoản nhận tiền (xem mục dưới)
pnpm db:seed
```

`pnpm dev` chạy `pnpm dev:check` rồi `turbo dev dev:worker dev:tingee dev:google` với giao diện TUI: bên trái là danh sách task, bên phải là log của task đang chọn. Dùng phím mũi tên ↑/↓ để đổi task, chuột hoặc `u`/`d` để cuộn log, `q` để thoát. Không cần build hay migrate tay.
- Trước khi mở TUI, `pnpm dev:check` kiểm `.env` và DB `tickee` (xem "Kiểm môi trường"). Có lỗi thì `pnpm dev` dừng ngay,
  in tên biến hoặc tag migration và cách sửa; chỉ có cảnh báo thì in rồi chạy tiếp.
- Sau đó turbo build contracts và api rồi chạy migration (`db:migrate`: migration Drizzle + schema pgboss + cấp quyền
  cho `tickee_app`, như vai `APP_ROLE=migrate`). Migration lỗi (vd. Postgres chưa chạy) thì api và worker không khởi
  động: turbo dừng và in lỗi kết nối.
- api: `tsc --watch` cùng `node --watch` với `APP_ROLE=api`, đọc `.env` ở gốc repo. Log in qua `pino-pretty` (cấu hình ở `apps/api/.pino-prettyrc`), chỉ ở chế độ dev; production vẫn log JSON.
- worker: `node --watch` với `APP_ROLE=worker` trên cùng `dist/` (tự chạy lại khi api build lại), đọc `.env` ở gốc repo
  (cần `REVALIDATE_SECRET`, có sẵn trong `.env.example`). Gửi email từ job (email Vé, lời mời nhận quyền Owner…) và revalidate trang Sự kiện
  công khai.
- Tingee fake (`dev:tingee`): Tingee giả ở cổng 4010 (`.env.example` đã trỏ `TINGEE_BASE_URL` vào đây), có hai merchant
  demo (`apps/api/test/tingee-fake/demo-merchants.ts`) và trang thanh toán giả gửi IPN tới api (xem "Thanh toán Đơn có
  phí ở local"). Không bao giờ gọi Tingee thật.
- Google fake (`dev:google`): Google giả cho Google Sheets ở cổng 4020 (`.env.example` đã trỏ ba URL Google vào đây),
  nhận client `GOOGLE_SHEETS_CLIENT_ID`/`_SECRET` của `.env` (giá trị giữ chỗ là đủ), tự đồng ý ở màn đồng ý, giữ
  spreadsheet trong bộ nhớ (mất khi tắt `pnpm dev`). Cổng điều khiển JSON 4021 (xem "Điều khiển Google fake"). Không bao
  giờ gọi Google thật.
- web: `next dev`, đọc `apps/web/.env.development` (`NEXT_PUBLIC_API_BASE_URL`, `TICKEE_UI_KIT=1`).
- contracts: `tsc --watch`.

### Kiểm môi trường (`pnpm dev:check`)

`pnpm dev` chạy lệnh này trước tiên; chạy riêng được bất cứ lúc nào, kể cả khi `pnpm dev` đang chạy (chỉ đọc, không ghi
gì vào DB). Script đọc `.env` và `.env.example` ở gốc repo (biến đã có trong shell được ưu tiên, như `node --env-file`),
kiểm env bằng đúng `loadConfig` của vai api và worker, rồi đọc DB `tickee` bằng `MIGRATION_DATABASE_URL`. Thông báo chỉ
nêu tên biến, host, tag migration, tên BTC và số đếm, không in giá trị biến hay chuỗi kết nối. Không gọi Google hay
Tingee; từ chối chạy khi `NODE_ENV=production`. Code: `apps/api/test/dev-check/`.

| Kiểm | Mức | Sửa |
|---|---|---|
| Không có `.env` | lỗi | `cp .env.example .env` |
| `.env` thiếu tên biến có trong `.env.example` (dòng không comment) | lỗi | Chép dòng đó, kèm comment, từ `.env.example` |
| `.env` có tên biến mà `.env.example` không có | cảnh báo | Biến cũ hay gõ sai: chuyển dòng đó thành comment |
| `loadConfig` của vai api hoặc worker báo lỗi | lỗi | Sửa các biến được nêu, theo từng vai |
| `TINGEE_BASE_URL` không phải host local và bật `TINGEE_ALLOW_REAL_IN_DEVELOPMENT` | cảnh báo | Xong UAT thì bỏ cờ ("Hai bẫy của `.env` local") |
| Không kết nối được DB | lỗi | `docker compose up -d --wait` |
| Migration của nhánh chưa áp, mới hơn migration cuối DB đã chạy | cảnh báo | `pnpm dev` tự áp khi khởi động |
| Migration của nhánh chưa áp, cũ hơn migration cuối DB đã chạy | lỗi | Dựng lại DB `tickee` (dưới đây) |
| DB đã chạy migration không có trong nhánh này | cảnh báo | Thường do chuyển nhánh; schema lệch thì dựng lại DB |
| BTC còn key Tingee hiện hành không phải merchant demo | cảnh báo | Đổi sang key merchant demo (trang Tài khoản nhận tiền › Thay key) |

Có lỗi thì thoát 1 và `pnpm dev` dừng trước khi mở TUI; chỉ cảnh báo thì in rồi thoát 0; không có gì thì in một dòng
"Môi trường dev ổn".

Sau khi chuyển sang nhánh có migration mới: khởi động lại `pnpm dev` (tự migrate lúc khởi động), hoặc chạy
`pnpm --filter @tickee/api build && pnpm --filter @tickee/api db:migrate`. Repo không dùng git hook để tự migrate khi
chuyển nhánh: hook phải bật trên từng máy, và migrate lúc `pnpm dev` đang chạy thì đua với worker.

Drizzle bỏ qua migration âm thầm: migrator của Drizzle không so từng file mà chỉ áp migration có `when` (trong
`apps/api/drizzle/meta/_journal.json`) mới hơn `created_at` lớn nhất của `drizzle.__drizzle_migrations`. Hay gặp khi
chuyển giữa hai nhánh cùng thêm migration: DB đã chạy migration (mới hơn) của nhánh A, sang nhánh B thì migration (cũ
hơn) của B không bao giờ được áp, `pnpm dev` vẫn khởi động rồi lỗi ở câu SQL đầu tiên chạm bảng mới. `dev:check` báo lỗi
này kèm tag. Sửa bằng cách dựng lại DB `tickee` như `docker/postgres/init.sql` (mất dữ liệu local của DB này;
`tickee_test`, `tickee_e2e` và MinIO giữ nguyên). Tắt `pnpm dev` trước:

```sh
docker compose exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 \
  -c 'DROP DATABASE tickee WITH (FORCE)' -c 'CREATE DATABASE tickee OWNER tickee_migrator'
docker compose exec -T postgres psql -U postgres -d tickee -v ON_ERROR_STOP=1 \
  -c 'REVOKE CREATE ON SCHEMA public FROM PUBLIC' -c 'REVOKE ALL ON DATABASE tickee FROM PUBLIC' \
  -c 'GRANT CONNECT ON DATABASE tickee TO tickee_app'
pnpm dev        # migrate từ đầu
pnpm db:seed    # terminal khác
```

Dựng lại mọi thứ (cả `tickee_test` và MinIO): `docker compose down -v` rồi `docker compose up -d --wait`.

### Ảnh Sự kiện ở local (MinIO)

`docker compose up -d --wait` chạy MinIO (object storage tương thích S3, Story 4.8-a) và `minio-init`: tạo bucket
`tickee-event-images`, cho đọc ẩn danh từng object (không cho liệt kê bucket) rồi đứng yên với healthcheck "đã sẵn sàng".
MinIO bật CORS cho `http://localhost:3000` (cả `GET` lẫn `PUT`, vì trình duyệt PUT thẳng lên storage). `.env.example` đã
trỏ các biến `S3_*` vào đây; `.env` chép từ trước Story 4.8-a thì thêm nhóm `S3_*` của `.env.example`, nếu không api dừng
và nêu tên biến thiếu.

- Api không tải hay đọc byte ảnh nào: `POST /v1/orgs/{orgId}/event-images` (Owner hoặc Thành viên Sự kiện có quyền Sửa Sự kiện, body `{ contentType,
  contentLength }`, JPEG/PNG/WebP ≤ 5 MB) trả `{ key, uploadUrl, expiresAt }`. URL ký đúng `content-type` và
  `content-length` đã khai, hạn 5 phút: PUT file khác số byte thì MinIO trả 403.
- Giới hạn presign (Story 4.7-d, `EVENT_IMAGE_PRESIGN_LIMITS`): 50 lần mỗi BTC và 100 lần mỗi tài khoản (gộp mọi BTC)
  trong 24 giờ trượt; vượt thì `429 EVENT_IMAGE_RATE_LIMITED` kèm `retryAfterSeconds` (log `warn` marker
  `event_image_presign_limited`). Mỗi lần cấp log `info` marker `event_image_presign_issued` kèm `userId`,
  `organizationId`, `key`. Local chạm trần thì `DELETE FROM event_image_presigns`. Staging/production: chỉ gỡ chặn cho
  một BTC hay một tài khoản, bằng role có quyền `DELETE` trên bảng (`tickee_app` hoặc `tickee_migrator`):
  `DELETE FROM event_image_presigns WHERE organization_id = '<orgId>'` (hoặc `WHERE user_id = '<userId>'`).
- Lưu `key` vào Sự kiện bằng trường `imageKey` khi tạo hoặc sửa (`null` hoặc bỏ trường = gỡ ảnh). Detail, danh sách và
  trang công khai trả `imageUrl` = `<S3_PUBLIC_BASE_URL>/<key>`.
- Web (Story 4.8-b): ô "Ảnh bìa" ở wizard bước 1 và tab "Cài đặt" làm đúng hai bước trên ngay khi chọn file, rồi gửi
  `imageKey` (key đang có, key mới, hoặc `null` sau "Gỡ ảnh") cùng nút lưu. `event-card`, hero `/e/{slug}` và ảnh OG
  dùng `imageUrl`; ảnh OG do server Next tự tải ảnh (timeout 3 giây) nên `S3_PUBLIC_BASE_URL` phải mở được từ cả server
  web lẫn trình duyệt.
- Thử bằng tay (cookie session của BTC demo lấy từ trình duyệt):

  ```sh
  curl -s -X POST http://localhost:3001/v1/orgs/<orgId>/event-images -H 'content-type: application/json' \
    -H 'cookie: <cookie session>' -d "{\"contentType\":\"image/webp\",\"contentLength\":$(wc -c < anh.webp)}"
  curl -i -X PUT '<uploadUrl>' -H 'content-type: image/webp' --data-binary @anh.webp   # 200
  ```

  Rồi `PATCH` Sự kiện với `imageKey` là `key` vừa nhận; mở `imageUrl` trong trình duyệt. Object nằm dưới
  `orgs/{orgId}/events/` trong console MinIO (http://localhost:9001, `tickee-local` / `tickee-local-secret`).
- Không xóa object cũ hay mồ côi khi đổi/gỡ ảnh. `docker compose down -v` xóa cả dữ liệu MinIO.
- MinIO ngừng phát image cộng đồng (`minio/minio`, `minio/mc`) từ cuối 2025: compose dùng bản fork cộng đồng `pgsty/minio`
  và `pgsty/mc`, ghim tag.

### Hai bẫy của `.env` local

- **`TINGEE_BASE_URL` phải là `http://localhost:4010`** (Tingee fake, như `.env.example`). Hay gặp khi chép `.env` từ
  máy khác hoặc từ môi trường khác. Với `NODE_ENV=development`, `TINGEE_BASE_URL` có host không phải local (`localhost`,
  `*.localhost`, `127.0.0.0/8`, `::1`) bị coi là Tingee thật, kể cả UAT (AD-36: local dùng Tingee fake), và api, worker
  không khởi động: `TINGEE_BASE_URL (phải trỏ Tingee fake trên host local khi NODE_ENV=development; staging/production
  phải đặt NODE_ENV=production; cố ý gọi Tingee thật từ máy dev thì đặt TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true)`. Không
  có luật này thì `pnpm dev` vẫn chạy fake nhưng api gọi Tingee thật,
  vốn không biết key demo: Đơn có phí báo "Chưa tạo được link thanh toán".

  Cố ý gọi Tingee thật từ máy dev (vd. thử UAT và nhận IPN thật qua tunnel ngrok cho E3-3, xem "Nhận IPN Tingee UAT
  thật qua ngrok") thì đặt thêm `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true`. Khi đó dùng key của merchant UAT thật (key
  demo chỉ fake hiểu) và tắt `TINGEE_ORDER_STATUS_QUERY` (API tra đơn mới có hợp đồng tạm mà chỉ fake hiểu). Giữ
  `API_PUBLIC_URL=http://localhost:3001`: đổi sang URL của tunnel làm hỏng đăng nhập local (mục đó). Trong lúc
  cờ bật, `pnpm dev:check` in cảnh báo kèm host Tingee ở mỗi lần `pnpm dev`. Xong thì bỏ cờ (chuyển dòng thành comment)
  và trả `TINGEE_BASE_URL` về `http://localhost:4010`. Cờ chỉ có tác dụng ở `development`: `test` không áp luật này, `production` bỏ qua cờ (luật https vẫn áp).
- **Không bao giờ đổi giá trị của một phiên bản khóa đã dùng** trong `TINGEE_CREDENTIAL_KEYS` và `TICKET_QR_KEYS` (vd.
  `v1:<giá trị A>` thành `v1:<giá trị B>`), cũng không gỡ phiên bản còn dữ liệu dùng. Muốn đổi khóa thì thêm
  `v<k+1>:<khóa mới>` (`openssl rand -base64 32`) và giữ khóa cũ: dữ liệu mới dùng khóa mới, dữ liệu cũ vẫn đọc bằng khóa
  cũ. Đổi giá trị mà giữ số phiên bản thì:
  - `TINGEE_CREDENTIAL_KEYS`: api không giải mã được Secret Token Tingee đã lưu (`SecretBoxError`). Đơn có phí báo "Chưa
    tạo được link thanh toán", IPN của BTC đó trả 500, trang Tài khoản nhận tiền không đọc được danh sách tài khoản.
  - `TICKET_QR_KEYS`: Mã QR của Vé đã phát (trong email, ảnh chụp) không còn khớp chữ ký; link chia sẻ đang hiện trên
    Trang Đơn và link chia sẻ Vé trả 404.

  Sửa ở local (api và worker chỉ đọc khóa lúc khởi động: sửa `.env` xong thì khởi động lại `pnpm dev`):
  - Cách đầy đủ: khôi phục giá trị cũ của phiên bản đó.
  - Không còn giá trị cũ, với `TINGEE_CREDENTIAL_KEYS`: `pnpm db:seed` mã hóa lại key merchant demo hiện hành của BTC
    demo (xem mục dưới); BTC đã nhập key riêng thì liên kết lại key ở trang Tài khoản nhận tiền. Cả hai chỉ sửa key
    hiện hành, tức việc tạo link thanh toán mới. api kiểm chữ ký IPN bằng mọi credential của BTC, kể cả credential đã
    thay (vẫn giữ ciphertext cũ): còn dòng nào của BTC không giải mã được thì IPN của BTC đó vẫn trả 500. Khi đó dựng
    lại DB local: `docker compose down -v`, rồi `pnpm dev` và `pnpm db:seed`.
  - Với `TICKET_QR_KEYS` thì seed không sửa gì: mua Vé mới.

### Dữ liệu dev (`pnpm db:seed`)

```sh
pnpm db:seed                          # BTC demo cho btc.demo@tickee.local
pnpm db:seed --email ban@vidu.vn      # BTC demo cho tài khoản này (có sẵn hoặc tạo mới)
```

Chạy sau khi `pnpm dev` đã migrate DB: seed không tự migrate (DB chưa migrate thì báo lỗi `42P01` và không đổi gì).
Trong một transaction, seed tạo phần còn thiếu:
- Tài khoản Tickee (đã đồng ý NĐ 13; tài khoản có sẵn thì giữ nguyên);
- BTC "BTC Demo" do tài khoản đó làm Owner;
- key Tingee của merchant demo `demo-btc-co-tai-khoan` (Secret Token mã hóa bằng `TINGEE_CREDENTIAL_KEYS` như api) và tài
  khoản nhận tiền mặc định MB Bank ••••4567, khớp VA mà Tingee fake trả về;
- khóa định tuyến IPN cố định `SEED_IPN_KEY` (`demo-merchants.ts`), nếu chưa BTC nào giữ: Tingee fake biết sẵn URL IPN
  của BTC này. BTC demo seed trước đây (khóa ngẫu nhiên) cũng nhận khóa này khi chạy lại seed. Đã có BTC khác giữ (vd.
  BTC demo của `--email` trước) thì BTC demo mới nhận khóa ngẫu nhiên (seed báo: phải dán URL IPN của BTC này vào ô
  "Đường dẫn IPN" trên trang thanh toán giả) và BTC cũ giữ nguyên khóa.

Seed cũng kiểm key Tingee hiện hành của BTC demo còn giải mã được bằng `TINGEE_CREDENTIAL_KEYS` không (hỏng khi đổi giá
trị khóa mà giữ số phiên bản, hoặc gỡ phiên bản cũ; xem "Hai bẫy của `.env` local"):
- key merchant demo của seed (`demo-btc-co-tai-khoan`): seed mã hóa lại Secret Token demo bằng khóa hiện hành ngay trên
  dòng credential đó và báo một dòng "Mã hóa lại Secret Token…". Tài khoản nhận tiền và Đơn cũ vẫn trỏ cùng dòng, Secret
  Token không đổi, nên tạo link chạy lại; IPN của BTC chỉ chạy lại khi BTC không còn credential đã thay nào mã hóa bằng
  khóa cũ (xem "Hai bẫy của `.env` local");
- key khác (BTC đã nhập key riêng ở trang Tài khoản nhận tiền, kể cả merchant demo `demo-btc-chua-lien-ket`): seed không
  biết Secret Token gốc nên thoát mã 1, không đổi gì, và in cách sửa như "Hai bẫy của `.env` local".

Seed chỉ kiểm BTC demo của `--email` đang chạy (mặc định `btc.demo@tickee.local`). BTC khác: là BTC demo của tài khoản
khác thì chạy `pnpm db:seed --email <email Owner>`, còn lại sửa như "Hai bẫy của `.env` local". Seed không kiểm hay sửa
credential đã thay (`retired_at`). Thông báo của seed không in ciphertext, Secret Token hay chuỗi kết nối.

Xong thì in cách đăng nhập: số điện thoại (hoặc email) và mật khẩu demo (hằng `DEV_SEED_PASSWORD` trong `apps/api/test/dev-seed/seed.ts`) ở `http://localhost:3000/dang-nhap`. Tài khoản mới có số điện thoại suy ra từ email; tài khoản có sẵn chưa có số hay mật khẩu thì được bổ sung, mật khẩu có sẵn không bị ghi đè. Tạo Sự kiện có Hạng vé có
phí rồi bấm "Mở bán" được ngay. Chạy lại không tạo trùng (báo "Không đổi" khi mọi thứ đã đủ và key còn giải mã được);
tài khoản nhận tiền đã hủy liên kết thì seed thêm lại. Seed chạy bằng `tickee_migrator`
(`MIGRATION_DATABASE_URL` trong `.env`), không gọi Tingee, không ghi audit, và từ chối chạy khi `NODE_ENV=production`. Key
demo là key giả, chỉ có nghĩa với Tingee fake.

Mailpit: SMTP `localhost:1025`, giao diện `http://localhost:8025`.

### Thanh toán Đơn có phí ở local

Đơn có phí nhận link thanh toán trỏ về trang thanh toán giả của Tingee fake (`http://localhost:4010/checkout/{mã Đơn}`);
không có tiền nào được chuyển. Trang có ô "Đường dẫn IPN" (như ô cùng tên trên portal Tingee) và ba nút:

- "Đã thanh toán (giả lập)": fake ký IPN `success` (số tiền đúng bằng số tiền của link) bằng Secret Token của merchant
  tạo link, gửi tới Đường dẫn IPN, rồi đưa trình duyệt về Trang Đơn. Trang Đơn hiện Vé.
- "Hết hạn" / "Hủy": IPN `expired` / `canceled`. Đơn hết hạn, chỗ được nhả.

Trang giả chỉ chuyển trang khi api trả ACK (HTTP 2xx kèm JSON `"code":"00"`). api từ chối, URL trỏ nhầm dịch vụ khác
(trả 2xx nhưng không phải ACK), không tới được hoặc quá 10 giây không trả lời thì trang giả báo lỗi (kèm HTTP status và
body nhận được) và không chuyển trang. Quá 10 giây thì IPN đã được gửi và có thể api đã xử lý: xem Trang Đơn trước khi
bấm lại. Mỗi lần bấm gửi một IPN mới (`requestId` mới). Mọi IPN `success` của một link mang cùng mã giao dịch (một lần
trả của link, như Tingee gửi lại IPN), nên bấm lại chỉ là IPN lặp; IPN `expired` / `canceled` không có mã giao dịch.

Đối soát bù (Story 4.1) ở local: fake nhớ trạng thái thanh toán của từng link (nút "Đã thanh toán (giả lập)" đánh dấu
link đã trả trước khi gửi IPN; "Hết hạn" / "Hủy" chỉ đổi link chưa trả) và trả lời API tra đơn Gateway theo hợp đồng tạm.
Với `TINGEE_ORDER_STATUS_QUERY=true` (`.env.example`), worker tra mỗi Đơn có link sau 2, 5, 10 phút kể từ lúc tạo link,
lúc hết hạn, rồi 30 phút, 2 giờ, 24 giờ sau hết hạn. Muốn thử IPN mất: sửa ô "Đường dẫn IPN" thành URL sai (vd. đổi
cổng) rồi bấm "Đã thanh toán (giả lập)" (trang giả báo lỗi gửi IPN); khoảng 2 phút sau worker tra fake, Đơn thành
`paid` và Trang Đơn hiện Vé.

Với BTC demo của `pnpm db:seed` thì không cần cấu hình gì thêm: đăng nhập bằng tài khoản BTC demo, tạo Sự kiện có Hạng vé có
phí, bấm "Mở bán", mua Vé rồi bấm "Đã thanh toán (giả lập)". Seed gán cho BTC demo khóa cố định `SEED_IPN_KEY`, nên fake
điền sẵn `{API_PUBLIC_URL}/v1/payments/tingee/ipn/{SEED_IPN_KEY}` (`API_PUBLIC_URL` đọc từ `.env`, in ra khi fake khởi
động).

BTC khác (nhập key merchant demo ở trang Tài khoản nhận tiền, hoặc BTC demo thứ hai của `--email` dùng chung merchant
demo): chép "URL IPN" ở trang Tài khoản nhận tiền của BTC đó, dán vào ô "Đường dẫn IPN" trên trang giả rồi bấm nút. Như
Tingee, mỗi merchant có một Đường dẫn IPN: api trả ACK thì fake nhớ URL đó cho merchant (Đơn sau điền sẵn) tới khi fake
khởi động lại. IPN của Đơn thuộc BTC khác gửi vào URL này thì api chỉ lưu và vẫn trả 200: trang giả vẫn về Trang Đơn
nhưng Đơn còn chờ thanh toán. Khi đó dán URL IPN của đúng BTC rồi bấm lại.

### Nhận IPN Tingee UAT thật qua ngrok

Tingee UAT không gọi được `localhost`. Muốn Tingee UAT gửi IPN thật tới api local (kể cả request xác thực URL IPN khi
lưu "Đường dẫn IPN" trên portal) thì mở tunnel ngrok chỉ cho các đường webhook: `pnpm tunnel:ipn` (`ngrok http 3001` với
traffic policy `scripts/ngrok-tingee-ipn.yml`). Cần ngrok 3 đã có authtoken (`ngrok config add-authtoken …`). Việc này chỉ
mở các đường nhận webhook thật; lưu body IPN thật làm fixture vẫn thuộc E3-3. Có hai cách dùng, tùy BTC theo mô hình nào:

- **Key Master (mô hình Master Merchant, BTC đăng ký ở `/dang-ky`)**: một URL chung cho mọi BTC, xem "Dùng với key Master"
  ngay dưới đây.
- **Key riêng của BTC (mô hình cũ, còn tới khi gỡ)**: URL theo từng BTC `…/ipn/{ipnKey}`, các bước 1–5 phía sau.

#### Dùng với key Master

Tunnel cho qua đúng ba đường: `/v1/payments/tingee/ipn` (IPN chung), `/v1/payments/tingee/bank-link` (webhook liên kết ngân
hàng) và `/v1/payments/tingee/ipn/{ipnKey}` (mô hình cũ). Với key Master, trên portal của **Master** (không phải của
merchant con) cấu hình:

1. `.env`: `TINGEE_BASE_URL` trỏ UAT, `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true`, `TINGEE_MASTER_CLIENT_ID` và
   `TINGEE_MASTER_SECRET_TOKEN` là key Master UAT thật; tắt `TINGEE_ORDER_STATUS_QUERY` nếu muốn thấy IPN tự đến (bật thì
   Đối soát bù cũng tra bằng key Master). **Không đổi `API_PUBLIC_URL`** (lý do như bước 1 của mô hình cũ).
2. `pnpm dev`, rồi `pnpm tunnel:ipn`; lấy URL công khai `<URL ngrok>` (`https://….ngrok-free.app`).
3. Key Master phải bật quyền "Xác thực webhook" (portal › API Credentials): nhà cung cấp chỉ lưu URL khi xác thực được URL.
4. **Một URL cho mọi loại thông báo:** `<URL ngrok>/v1/payments/tingee/ipn`. Khai URL này cho "Đường dẫn IPN" (Cấu hình
   thanh toán / Payment Gateway) và, nếu portal có ô webhook riêng cho liên kết ngân hàng (bank-link), khai CÙNG URL đó:
   api nhận diện webhook bank-link (header `webhook-type: bank-link` hoặc body `type: "bank-link"`) và xử lý như đường
   riêng. Đường `/v1/payments/tingee/bank-link` vẫn còn nhưng không cần dùng; đừng khai nó làm "Đường dẫn IPN" (IPN thanh
   toán gửi tới đó chỉ được ACK rồi bỏ qua). Kiểu chứng thực **API Credentials** bằng key Master. Nhà cung cấp gửi request
   xác thực (`webhook-type: url-validation`); api trả `{plainToken, encryptedToken}` ký bằng secret Master và chỉ khi
   request mang đúng `clientId` Master.
5. IPN chung ký bằng secret Master (`x-request-timestamp`, `x-signature`), body có `merchantId` của merchant con; api tìm BTC
   theo `merchantId` (BTC phải `ready`). Hình dạng IPN thật của Master chưa quan sát được: khi api từ chối, `@tickee/api#dev`
   ghi một dòng warn `Từ chối IPN chung` với `reason` (`bad_signature`, `bad_timestamp`, `invalid_json`, `invalid_payload`,
   `missing_merchant_id`), `bodyFields` (tên các trường của body), `headerNames` (tên các header) và `fields` (tên trường sai
   schema); không bao giờ có giá trị, body, chữ ký hay secret. `merchantId` không thuộc BTC nào thì api vẫn trả `00` và
   ghi log error `payment_unmatched` kèm `merchantId`. Không thấy dòng log nào thì request không tới api: xem bảng điều khiển
   ngrok (`http://127.0.0.1:4040`).
6. Xong thì tắt tunnel và trả "Đường dẫn IPN" cùng URL bank-link trên portal về giá trị cũ (hoặc xóa), như bước 5 của mô hình
   cũ.

Kiểm tay xác thực URL (secret Master sẽ nằm trong lịch sử shell):

```sh
NGROK=https://….ngrok-free.app; TOKEN=$(openssl rand -hex 16)
curl -s -X POST "$NGROK/v1/payments/tingee/ipn" -H 'content-type: application/json' -H 'webhook-type: url-validation' \
  -d "{\"event\":\"url-validation\",\"plainToken\":\"$TOKEN\",\"clientId\":\"<Client ID Master>\",\"timestamp\":$(date +%s)000}"
printf %s "$TOKEN" | openssl dgst -sha256 -hmac '<Secret Token Master>'   # = encryptedToken
```

#### Dùng với key riêng của BTC (mô hình cũ)

1. `.env` trỏ Tingee UAT như "Hai bẫy của `.env` local": `TINGEE_BASE_URL=https://uat-open-api.tingee.vn`,
   `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true`, tắt `TINGEE_ORDER_STATUS_QUERY`. **Không đổi `API_PUBLIC_URL`** (giữ
   `http://localhost:3001`): better-auth (`baseURL`, cookie `Secure`), callback OAuth của Google Sheets dùng biến này, đổi
   sang URL ngrok là hỏng đăng nhập local.
2. `pnpm dev`, rồi ở terminal khác `pnpm tunnel:ipn`. ngrok in URL công khai (`https://….ngrok-free.app`; chưa có domain
   riêng thì URL đổi mỗi lần chạy, phải dán lại vào portal).
3. Ở trang Tài khoản nhận tiền, kết nối key của merchant UAT thật (key demo chỉ fake hiểu) và liên kết tài khoản. Trên
   portal UAT (`https://uat-baas-portal.tingee.vn`) › API Credentials, bật quyền "Xác thực webhook" cho chính key đó
   (bước 1 của thẻ "Cấu hình trên Tingee"): Tingee chỉ lưu URL IPN khi xác thực được URL bằng key có quyền này.
4. Ghép URL IPN cho Tingee: ô "URL IPN" ở trang Tài khoản nhận tiền dựng từ `API_PUBLIC_URL` nên vẫn là
   `http://localhost:3001/v1/payments/tingee/ipn/{ipnKey}`; chỉ lấy `{ipnKey}` (đoạn cuối). URL dán vào Tingee =
   `<URL ngrok>/v1/payments/tingee/ipn/{ipnKey}`. Dán vào ô "Đường dẫn IPN" ở "Cấu hình thanh toán (Payment Gateway)" rồi
   lưu. Tingee gửi request xác thực (`webhook-type: url-validation`); api trả `{plainToken, encryptedToken}` ký bằng
   Secret Token của key hiện hành của BTC, và Tingee lưu URL. Portal báo lỗi khi lưu thì xem log của `@tickee/api#dev`:
   `url_validation_client_mismatch` (key gửi xác thực không phải key hiện hành đã nhập vào Tickee),
   `url_validation_no_credential` (BTC chưa kết nối key), `url_validation_invalid_body`; `unknown_ipn_key` là `ipnKey`
   sai. Không thấy dòng log nào ở api thì request không tới api: xem bảng điều khiển ngrok (`http://127.0.0.1:4040`),
   404 là do policy (sai đường, thừa `/` cuối), 502 là api chưa chạy.
   Chỉ gắn URL cho Payment Gateway. Gắn cả cho kênh "QR code" (biến động số dư) thì mỗi giao dịch Tingee gửi thêm một
   webhook `webhook-type: balance-change` (cùng mã giao dịch với IPN `payment-link`): api ký đúng thì trả ACK và bỏ qua
   (log info "Bỏ qua webhook biến động số dư của Tingee…"), nhưng có thể vẫn tốn Token của merchant. Thấy dòng log đó
   thì gỡ URL khỏi kênh QR code trên portal.
5. Xong thì tắt tunnel (Ctrl+C: URL ngrok chết, Tingee không gọi tới máy dev được nữa) và trả `.env` về Tingee fake như
   "Hai bẫy của `.env` local". Trên portal UAT, xóa hoặc trả "Đường dẫn IPN" về giá trị cũ (và gỡ URL ngrok khỏi kênh
   QR code nếu đã gắn): không thì Tingee vẫn gửi (và gửi lại) webhook tới URL ngrok đã chết. Merchant UAT dùng chung chỉ có một "Đường dẫn IPN": người sau dán URL của mình
   là chiếm IPN của người trước.

Tunnel chỉ mở các đường webhook: policy cho qua đúng `/v1/payments/tingee/ipn`, `/v1/payments/tingee/bank-link` và
`/v1/payments/tingee/ipn/{ipnKey}`; mọi đường khác (`/healthz`, `/v1/auth/*`, `/v1/orgs/*`…) ngrok tự trả 404, request
không tới api. Kiểm tay đường theo `ipnKey` (Secret Token sẽ nằm trong lịch sử shell):

```sh
NGROK=https://….ngrok-free.app; KEY=<ipnKey>; TOKEN=$(openssl rand -hex 16)
# Đổi clientId sang Client ID sai thì nhận 400 (`url_validation_client_mismatch`).
curl -s -X POST "$NGROK/v1/payments/tingee/ipn/$KEY" -H 'content-type: application/json' \
  -H 'webhook-type: url-validation' \
  -d "{\"event\":\"url-validation\",\"plainToken\":\"$TOKEN\",\"clientId\":\"<Client ID của key hiện hành>\"}"
printf %s "$TOKEN" | openssl dgst -sha256 -hmac '<Secret Token của key hiện hành>'   # = encryptedToken
curl -s -o /dev/null -w '%{http_code}\n' "$NGROK/healthz"                              # 404, api không nhận
```

### Giới hạn hay chạm khi kiểm tay

Các giới hạn dưới đây đếm trong bảng của DB (không có biến env đè), nên kiểm tay lặp lại vài lần là chạm. Gỡ ở local bằng
cách xóa dòng trong bảng đếm của DB `tickee`:

```sh
docker compose exec postgres psql -U postgres -d tickee -c "DELETE FROM sign_in_attempts; DELETE FROM register_attempts"
```

| Giới hạn | Bảng đếm | Gỡ ở local (`-c "…"`) |
|---|---|---|
| Đăng nhập sai: 5 lần mỗi số điện thoại hoặc email và 30 lần mỗi IP trong 15 phút (`SIGN_IN_LOCKED`) | `sign_in_attempts` | `DELETE FROM sign_in_attempts` |
| Đăng ký: 5 lần mỗi IP trong 1 giờ (`REGISTER_RATE_LIMITED`) | `register_attempts` | `DELETE FROM register_attempts` |
| Mã đặt lại mật khẩu: 1 lần mỗi 60 giây và 5 lần mỗi giờ cho mỗi email, 20 lần mỗi giờ cho mỗi IP; nhập sai mã quá 15 lần trong 24 giờ thì khóa email (`OTP_LOCKED`) | `otp_send_events`, `otp_verify_failures` | `DELETE FROM otp_send_events; DELETE FROM otp_verify_failures` |
| Tạo Đơn: 10 lần mỗi tài khoản và 600 lần mỗi IP trong 10 phút (`ORDER_RATE_LIMITED`) | `order_create_attempts` | `DELETE FROM order_create_attempts` |
| Tra check-in: 60 lần mỗi tài khoản và 600 lần mỗi IP trong 10 phút | `checkin_lookup_attempts` | `DELETE FROM checkin_lookup_attempts` |
| Presign ảnh Sự kiện: 50 lần mỗi BTC và 100 lần mỗi tài khoản trong 24 giờ (`EVENT_IMAGE_RATE_LIMITED`) | `event_image_presigns` | `DELETE FROM event_image_presigns` |
| Lời mời chuyển quyền Owner: 5 lời mời mỗi BTC trong 24 giờ, kể cả lời mời đã hủy; "Gửi lại" email không tính (`OWNERSHIP_TRANSFER_LIMIT_REACHED`) | `ownership_transfers` | `UPDATE ownership_transfers SET created_at = created_at - interval '1 day'` |
| Mỗi Người mua chỉ có một Đơn chờ thanh toán cho mỗi Sự kiện (`PENDING_ORDER_EXISTS`) | `orders` | Không có bộ đếm: bấm "Hết hạn" hoặc "Hủy" trên trang thanh toán giả của Tingee fake, hoặc chờ Đơn hết hạn |

### Chạy từ bản build

Không phải bước dev (`pnpm dev` đã chạy đủ các vai). Dùng để thử từng vai như image production, trên bản build và DB đã
migrate:

```sh
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001 pnpm turbo build

# API (http://localhost:3001/healthz, /readyz; REST dưới /v1)
APP_ROLE=api node --env-file=.env apps/api/dist/main.js

# Worker (pg-boss, không mở HTTP)
APP_ROLE=worker node --env-file=.env apps/api/dist/main.js

# Web từ bản build (http://localhost:3000)
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001 pnpm --filter @tickee/web start
```

### Quan sát: trace và metrics ở local (OpenTelemetry)

api và worker xuất trace và metrics OpenTelemetry (OTLP/HTTP) khi có `OTEL_EXPORTER_OTLP_ENDPOINT`; để trống (mặc định của
`.env.example`) là tắt hẳn. Log không đi qua OTLP: vẫn là JSON ra stdout, và khi bật thì mỗi dòng log trong một span mang
`traceId`, `spanId` để nối sang trace. Thử ở local:

1. `docker compose --profile observability up -d otel-lgtm` (collector + Grafana, Tempo, Prometheus; không chạy mặc định).
2. Đặt `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` trong `.env` (muốn thấy metrics nhanh: `OTEL_METRIC_EXPORT_INTERVAL=5000`)
   rồi chạy lại `pnpm dev`. Dòng log `OpenTelemetry đã bật` của vai api và worker cho biết SDK đã khởi.
   Collector đòi xác thực thì đặt thêm `OTEL_EXPORTER_OTLP_HEADERS` (dạng `key=value`, cách nhau bằng dấu phẩy, giá trị
   percent-encode được). Biến này là secret: không log, không commit. `otel-lgtm` ở local không cần.
3. Mua một Vé có phí với Tingee fake, rồi mở Grafana ở `http://localhost:3030`: Explore › Tempo thấy trace
   `POST /v1/events/:slug/orders` → `tingee create_link`. Span `process <queue>` của worker chỉ vào trace khi job chạy:
   job Đối soát bù chạy khoảng 2 phút sau lần tạo link. Muốn thấy job của worker ngay trong cùng trace: BTC đang "Tạm
   ngừng bán" bấm "Kiểm tra lại" (`POST /v1/orgs/:orgId/payment-service/check`) → `tingee get_va_paging` →
   `process payment.service-resumed`.
4. Explore › Prometheus: tên metric là tên OpenTelemetry đã đổi sang quy ước Prometheus, vd.
   `tickee.tingee.request.duration` → `tickee_tingee_request_duration_seconds` (theo `tingee_operation`, `outcome`),
   `http.server.request.duration` → `http_server_request_duration_seconds` (theo `http_route`), `pgboss.queue.jobs` →
   `pgboss_queue_jobs` (theo queue và trạng thái).

Span không mang query, token link chia sẻ, `ipnKey`, đường dẫn `/v1/auth/*`, header, IP, User-Agent hay message lỗi.
Collector không chạy thì api, worker vẫn chạy bình thường, chỉ log `warn` mỗi lần không xuất được.

### Cảnh báo vận hành (email cho đội vận hành)

Kênh `platform/alerts` (Story 4.6-b) gửi email `[Tickee vận hành] <tiêu đề>` tới `OPS_ALERT_EMAILS` khi:

| Loại | Báo khi | Chống lặp |
| ---- | ------- | --------- |
| `payment_unmatched` | tiền về tài khoản BTC mà không khớp Đơn nào của BTC (IPN hay Đối soát bù) | một lần mỗi khoản tiền |
| `payment_reconciliation_stopped` | Đối soát bù dừng tra một Đơn | một lần mỗi mã Đơn |
| `ticket_qr_key_missing` | `TICKET_QR_KEYS` của instance thiếu khóa của Vé còn dùng: phát hiện lúc api hoặc worker khởi động (xem "Xoay khóa Mã QR vé"), hoặc khi link chia sẻ Vé trả 404 | mỗi cặp phiên bản khóa, `OPS_ALERT_COOLDOWN_MINUTES` |
| `queue_backlog` | queue pg-boss có job tới hạn quá `OPS_ALERT_QUEUE_WAIT_MINUTES` mà chưa chạy | mỗi queue, `OPS_ALERT_COOLDOWN_MINUTES` |
| `dead_letter` | có job mới trong một queue `*.dead-letter` (một email mỗi queue mỗi lượt quét) | một lần mỗi job |
| `pending_order_overdue` | lưới an toàn `ordering.safety-sweep` (mỗi phút) cho hết hạn Đơn `pending` quá hạn hơn 2 phút mà job hết hạn chưa xử lý | một lần mỗi mã Đơn |
| `inventory_drift` | đối chiếu tồn kho `ordering.inventory-check` (mỗi 10 phút) thấy `held`/`sold` của Hạng vé lệch với Đơn `pending`/Vé đã phát | một lần mỗi bộ số liệu lệch của Hạng vé |
| `ipn_failures` | một instance api nhận từ `OPS_ALERT_IPN_FAILURES` IPN lỗi trong 5 phút: 401 (chữ ký/timestamp sai, kể cả key cũ không ràng được Đơn), 400 chữ ký đúng mà body hỏng, 5xx; email nêu số lần theo lý do `signature` / `invalid_body` / `server_error`. Không đếm `ipnKey` lạ (404), body quá lớn (413), client ngắt kết nối, webhook `balance-change` ký đúng (ACK và bỏ qua) | cả hệ thống, `OPS_ALERT_COOLDOWN_MINUTES` |
| `payment_link_slow` | một instance api có p95 (nearest-rank) thời gian `create-link` trong 5 phút vượt `OPS_ALERT_LINK_P95_MS`, khi có từ `OPS_ALERT_LINK_MIN_SAMPLES` lần gọi (mọi kết quả, kể cả timeout) | cả hệ thống, `OPS_ALERT_COOLDOWN_MINUTES` |
| `ticket_issuance_drop` | Đơn có lượt tạo link trong khung (75 → 15 phút trước) có từ `OPS_ALERT_ISSUANCE_MIN_ORDERS` Đơn mà tỉ lệ đã được trả tiền dưới `OPS_ALERT_ISSUANCE_RATIO` lần tỉ lệ của cùng khung 7 ngày trước (khung nền không có Đơn thì bỏ qua) | cả hệ thống, `OPS_ALERT_COOLDOWN_MINUTES` |

Ba loại đầu đi cùng dòng log `error` có `alert` sẵn có; `queue_backlog`, `dead_letter` và `ticket_issuance_drop` do job
cron `platform.ops-alert-scan` của worker quét mỗi phút (`ticket_issuance_drop` là luật `ordering` đăng ký vào job
quét); `pending_order_overdue`, `inventory_drift` do lưới an toàn của `ordering` báo (Story 4.6-c). `ipn_failures` và
`payment_link_slow` (Story 4.6-e) đếm trong bộ nhớ của từng instance api và xét ngay khi có lần mới: không cộng giữa các
instance, nên lỗi rải đều qua load balancer có thể báo chậm hơn. Ba loại của Story 4.6-e có một đối tượng chung cho cả
hệ thống: tối đa một email mỗi loại mỗi `OPS_ALERT_COOLDOWN_MINUTES`. Mỗi lần có đối tượng mới còn có một dòng log
`error` kèm `alert: <loại>`. Email chỉ có loại, id, mã Đơn, tên queue, số đếm, lý do, và với ba loại của Story 4.6-e
thêm số đo và ngưỡng (`p95Ms`, `thresholdMs`, `thresholdRatio`, `windowMinutes`, `threshold`). `OPS_ALERT_EMAILS` bắt
buộc khi `NODE_ENV=production` (cả staging): thiếu thì worker không khởi động (`OPS_ALERT_EMAILS (thiếu)`). Ở
development/test, không đặt thì chỉ có log (worker log `warn`); cảnh báo phát hiện trong lúc đó vẫn được ghi dấu, nên
đặt người nhận sau sẽ không được gửi email lại. Email gửi lỗi thì retry 8 lần rồi vào `platform.ops-alert.dead-letter`; job quét
chỉ log `error` cho queue này, và cho chính `platform.ops-alert` khi nó ùn. Worker chết thì không có lượt quét nào.

Thử ở local: đặt `OPS_ALERT_EMAILS=van-hanh@tickee.local` trong `.env`, chạy `pnpm dev`, rồi chép tay một job vào
dead-letter (job thật chỉ vào đó sau 8 lần retry, mất vài giờ):

```sh
docker compose exec postgres psql -U tickee_app -d tickee \
  -c "INSERT INTO pgboss.job (name, data) VALUES ('ordering.send-buyer-email.dead-letter', '{}')"
```

Trong một phút Mailpit (`http://localhost:8025`) nhận đúng một email `[Tickee vận hành] Job vào dead-letter` nêu id job;
lượt quét sau không gửi lại.

Xem và chạy lại job dead-letter ở `/admin` › tab "Dead-letter" (Quản trị Tingee, Story 4.6-d): bảng 200 job mới vào
dead-letter nhất (queue gốc, id job nêu trong email, số lần đã thử, lý do lỗi đã che email và chuỗi số dài, payload).
"Requeue" chuyển đúng một job về queue gốc bằng `boss.redrive` (job mới, lượt thử từ 0; job gửi email sẽ gửi lại) và
ghi audit `dead_letter_job.requeued` trong cùng transaction. Không có xóa hay requeue hàng loạt: job không cần chạy lại
thì để đó, pg-boss tự xóa sau 14 ngày. Job chép tay như lệnh trên không có queue gốc nên không requeue được.

### Trang Sự kiện công khai cập nhật ngay khi BTC sửa

Trang `/e/{slug}` cache phần tĩnh 30 giây. BTC sửa Sự kiện đã mở bán (tên, giờ, địa điểm, Hạng vé…) hoặc bấm "Mở bán"
thì api enqueue job `event.revalidate-public-page`; worker gọi `POST <WEB_ORIGIN>/api/revalidate` kèm
`Authorization: Bearer <REVALIDATE_SECRET>` và web xóa cache theo tag `event:{slug}`. Thử ở local:

1. Đặt cùng một `REVALIDATE_SECRET` (≥ 32 ký tự) ở `.env` (worker đọc) và ở `apps/web/.env.local` (web đọc cả khi
   `pnpm dev` lẫn `pnpm --filter @tickee/web start`; file này không commit).
2. `pnpm dev` (đã chạy cả worker).
3. Mở `/e/{slug}`, sửa tên trong dashboard, tải lại trang sau ~3 giây: thấy tên mới.

Không có worker hoặc web thiếu biến (route trả 503) thì job retry 3 lần rồi bỏ; trang vẫn tự làm mới sau 30 giây.

### Đăng ký và đăng nhập ở local

Đăng nhập bằng số điện thoại (hoặc email) và mật khẩu; không còn mã đăng nhập qua email, người mua vé không có tài khoản.

1. Chạy docker compose và `pnpm dev` như trên. `.env` cần các biến đăng nhập/email của `.env.example`
   (`BETTER_AUTH_SECRET`, `API_PUBLIC_URL`, `WEB_ORIGIN`, `SMTP_URL`, `EMAIL_FROM`); thiếu thì api dừng và nêu tên biến.
2. Tài khoản mới: mở `http://localhost:3000/dang-ky` (tạo tài khoản, BTC và merchant con trong một bước). Hoặc `pnpm
   db:seed` rồi đăng nhập `btc.demo@tickee.local` ở `http://localhost:3000/dang-nhap` bằng mật khẩu seed (seed in cách đăng nhập kèm mật khẩu khi chạy; hằng `DEV_SEED_PASSWORD` trong `apps/api/test/dev-seed/seed.ts`).
3. Quên mật khẩu (`/quen-mat-khau`) gửi mã 6 số qua email, xem trong Mailpit `http://localhost:8025` (mọi email gửi ra ở
   local đều nằm ở đây). Tài khoản không có email, hoặc người dùng không tự lấy lại được mật khẩu: đặt mật khẩu tạm bằng CLI
   `pnpm --filter @tickee/api account:reset-password <số điện thoại> --by <email người chạy>` (in mật khẩu tạm, hủy mọi phiên).
4. Tài khoản mới phải qua màn đồng ý NĐ 13 (`/dong-y`) khi đăng nhập lần đầu mà chưa đồng ý; đăng ký qua form đã đồng ý sẵn.

CLI `account:reset-password` tìm theo số điện thoại, nên không dùng cho Tài khoản Thành viên (không có số điện thoại hay
email): Owner đặt lại mật khẩu cho họ trên web, xem mục dưới.

### Tài khoản Thành viên (CTV, người soát vé)

Không còn lời mời qua email hay link mời (Story 11.5): mọi người không phải Owner có quyền ở Sự kiện là một Tài khoản
Thành viên do Owner cấp.

1. Owner mở trang "Thành viên" của BTC (`/btc/{orgId}/thanh-vien`) → "Tạo tài khoản": phần tên, tên hiển thị, mật khẩu
   (hoặc "Tạo mật khẩu"); không tick xác nhận, không hỏi lại mật khẩu Owner (11/12/2026: Mason bỏ cả hai). Tên đăng nhập là
   `<tiền tố của BTC>.<phần tên>`; mật khẩu chỉ hiện một lần, Owner gửi riêng cho từng người.
2. Gán vào Sự kiện: tab "Thành viên" của Sự kiện (chọn bộ quyền), hoặc tab "Check-in" › "Gán soát vé" (bộ Soát vé).
3. Người đó đăng nhập ở `/dang-nhap` bằng tên đăng nhập và mật khẩu; chỉ được giao một Sự kiện với quyền Soát vé thì vào
   thẳng Màn quét, nhiều Sự kiện thì thấy "Sự kiện được giao".
4. Gỡ tạm khóa đăng nhập (nhập sai mật khẩu quá giới hạn, `SIGN_IN_LOCKED`): Owner chọn "Gỡ tạm khóa" ở menu của tài
   khoản trên trang "Thành viên". Ở local cũng có thể xóa `sign_in_attempts` (bảng "Giới hạn" ở trên).
5. Quên mật khẩu: Tài khoản Thành viên không có đường tự đặt lại (`/quen-mat-khau` chỉ cho tài khoản có email). Chỉ Owner
   đặt lại bằng "Đặt lại mật khẩu" ở menu của tài khoản; mọi phiên của tài khoản đó bị hủy.

Muốn thử lại ngay khi chạm giới hạn ở local: xóa dòng trong bảng đếm, xem bảng "Giới hạn" ở trên.

### Google Sheets

Owner hoặc Thành viên Sự kiện có quyền Sửa Sự kiện nối một Sự kiện với một Google Sheet ở tab Cài đặt › "Google Sheets" (Story 6.4): OAuth client riêng (đăng nhập
bằng mật khẩu), scope `drive.file` (Tickee chỉ đọc/ghi file do chính Tickee tạo; scope không nhạy cảm nên không cần Google thẩm
định app). Xong OAuth, worker tạo spreadsheet "Tickee · <tên Sự kiện>" trong Drive của người cấp, ghi hàng tiêu đề và
mọi Đơn `paid`/`review`/`cancelled`/`refunded`, rồi kết nối chuyển "Đã kết nối". Refresh token lưu mã hóa bằng
`GOOGLE_SHEETS_TOKEN_KEYS`. "Ngắt kết nối" xóa token, Sheet giữ nguyên trong Drive.

Ở local, Google fake là mặc định: `pnpm dev` chạy Google fake (`dev:google`, cổng 4020) và `.env.example` trỏ ba URL
Google vào đó, nên "Kết nối Google Sheets" chạy ngay với client giữ chỗ của `.env.example`. Fake tự đồng ý, worker tạo
spreadsheet trong bộ nhớ của fake, link "Mở Google Sheet" mở trang xem ô của fake. Thử mất quyền, lỗi của Google hay BTC
sửa Sheet: "Điều khiển Google fake" dưới đây. Không có lời gọi nào tới Google thật.

Sang Google thật (kiểm với OAuth client thật: đích E6-1): làm bốn bước dưới đây, rồi trong `.env` để trống giá trị ba biến
`GOOGLE_OAUTH_AUTHORIZE_URL`, `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_SHEETS_API_URL` (trống = endpoint thật của Google; giữ tên
biến để `pnpm dev:check` không báo thiếu) và khởi động lại `pnpm dev`. Muốn về fake thì đặt lại ba giá trị của
`.env.example`.

1. Google Cloud Console → APIs & Services: bật **Google Sheets API** cho project (Library). OAuth consent screen như mục
   trên; thêm scope `.../auth/drive.file`. Chế độ **Testing** chỉ để thử ở local: chỉ Test users đồng ý được và refresh
   token hết hạn sau 7 ngày (kết nối thành "Mất quyền"). Staging/production phải đặt Publishing status của consent screen
   là **In production**; `drive.file` không nhạy cảm nên không cần Google thẩm định app.
2. Credentials → OAuth client ID loại **Web application** (dùng lại client đăng nhập ở trên cũng được, chỉ thêm redirect
   URI). Authorized redirect URIs: `http://localhost:3001/v1/integrations/google-sheets/callback` (tức
   `<API_PUBLIC_URL>/v1/integrations/google-sheets/callback`; staging/production thêm URI theo `API_PUBLIC_URL` của môi
   trường đó).
3. Đặt `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET` vào `.env` (không commit). `GOOGLE_SHEETS_TOKEN_KEYS` của
   `.env.example` dùng được ở local; môi trường thật sinh khóa riêng: `openssl rand -base64 32`, viết dạng
   `v1:<kết quả>`, khác mọi khóa của `TINGEE_CREDENTIAL_KEYS` và `TICKET_QR_KEYS`. Khởi động lại api và worker (cả hai
   đọc cùng nhóm biến, cùng giá trị).
4. Mở một Sự kiện → Cài đặt → "Kết nối Google Sheets", đồng ý trên Google; quay về tab Cài đặt, vài giây sau thấy "Đã
   kết nối", link "Mở Google Sheet" và giờ đồng bộ.

Ba biến bắt buộc với vai api và worker; `.env.example` có giá trị giữ chỗ, dùng được với Google fake (Google thật cần
client thật). `GOOGLE_OAUTH_AUTHORIZE_URL`, `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_SHEETS_API_URL` thiếu hoặc trống là endpoint
thật của Google; `.env.example`, test và stack e2e (`pnpm --filter @tickee/api e2e:stack`) trỏ vào Google fake
(`apps/api/test/google-fake`, tự đồng ý). Google lỗi tạm thời (429, 5xx, timeout) hoặc lỗi cấu hình phía Tickee (`invalid_client`/`unauthorized_client`,
Sheets API chưa bật: `SERVICE_DISABLED`/`accessNotConfigured`) thì kết nối "Lỗi, đang thử lại" và worker thử lại có
backoff, hết lượt thì job vào dead-letter (cảnh báo vận hành tự báo; sửa cấu hình rồi requeue từ `/admin`); mất quyền
(`invalid_grant`, các 401/403 khác) thì "Mất quyền", không thử lại.

Mất quyền và kết nối lại (Story 6.6): kết nối chuyển "Mất quyền" khi Google trả `invalid_grant`/401/403, hoặc khi người đã
cấp OAuth mất quyền Sửa Sự kiện ở Sự kiện đó: bị Owner thu hồi hoặc bỏ quyền, tự rời Sự kiện, hoặc là Owner cũ sau khi
chuyển quyền Owner (mã `grantor_removed`, cùng transaction với thay đổi đó). Thay đổi trong lúc mất quyền được giữ (dòng
bẩn), Owner và mỗi Thành viên Sự kiện có quyền Sửa Sự kiện nhận một email cho mỗi lần mất quyền (worker gửi lại sau khi
sập giữa chừng thì hiếm khi một người nhận hai lần), dashboard hiện banner "Mất quyền ghi Google Sheets". Owner hoặc
Thành viên Sự kiện có quyền Sửa Sự kiện bấm "Kết nối lại"
(banner hoặc tab Cài đặt): token mới mở được Sheet cũ thì dùng lại và ghi bù các thay đổi, không thì tạo Sheet mới và đẩy
lại toàn bộ Đơn. Tickee không bao giờ gọi endpoint revoke của Google.

Ghi chú vận hành: Google giữ tối đa 100 refresh token còn hiệu lực cho mỗi tài khoản Google trên mỗi OAuth client; cấp
token thứ 101 (vd. một người kết nối hơn 100 Sự kiện, hay kết nối lại nhiều lần) thì token cũ nhất hết hiệu lực. Kết nối
dùng token đó nhận `invalid_grant` ở lần ghi kế và đi đúng đường "Mất quyền" → banner + email → "Kết nối lại" ở trên.

### Điều khiển Google fake

Google fake có cổng điều khiển JSON riêng ở `http://127.0.0.1:4021` (`apps/api/test/google-fake/control.ts`), chỉ nghe
127.0.0.1, ở cả `pnpm dev` (task `dev:google`) lẫn `pnpm --filter @tickee/api e2e:stack`. Cổng 4020 của fake chỉ có các
đường Google thật có. Mỗi lệnh điều khiển ghi một dòng `điều khiển: …` vào log của `dev:google` (TUI) hay
`google-fake.log` của stack e2e. Fake giữ mọi thứ trong bộ nhớ: tắt `pnpm dev` là mất spreadsheet và token, kết nối cũ
thành "Mất quyền" ở lần ghi kế tiếp (refresh token lạ → `invalid_grant`); "Kết nối lại" để tạo Sheet mới.

| Route | Body (JSON) | Tác dụng |
|---|---|---|
| `GET /state` | | `consent`, `account`, số phản hồi đang chờ (`pending.token`, `.refresh`, `.sheets`), các spreadsheet (id, tiêu đề, URL xem, tab, số dòng). Không trả token. |
| `POST /consent` | `{"value":"deny"}` hoặc `"allow"` | Màn đồng ý từ chối (`access_denied`) hay tự đồng ý (mặc định). |
| `POST /account` | `{"value":"btc@vidu.vn"}` hoặc `null` | Tài khoản Google của các lần đồng ý sau: grant cùng tài khoản thấy Sheet của nhau (Story 6.6). |
| `POST /replies/token`, `POST /replies/refresh` | `{"replies":[…]}` | Nối phản hồi cho các lần đổi `code` / refresh kế tiếp: `invalid_grant`, `invalid_client`, `unauthorized_client`, `server_error`, `rate_limited`, `no_refresh_token`, `hang`, hoặc `{"status":503,"body":{…}}`. |
| `POST /replies/sheets` | `{"replies":[…]}` | Nối phản hồi cho các lời gọi Sheets kế tiếp: `{"status":429}`, `{"status":403,"body":{…}}`, `hang`, `pass` (lời gọi đó chạy như thường). |
| `POST /revoke-all` | | Người cấp thu hồi quyền: mọi refresh token và access token đã cấp hết hiệu lực. |
| `POST /reset` | | Xóa hàng chờ phản hồi, đặt lại `consent` và `account`. Giữ token và spreadsheet. |
| `GET /spreadsheets/:id/values?tab=<tên>` | | Ô của tab (mặc định tab đầu), bỏ dòng trống ở cuối. |
| `POST /spreadsheets/:id/<thao tác>` | như hàm cùng tên của fake | BTC sửa Sheet, chỉ số đếm từ 0, trên tab đầu, `count` từ 1 tới 1000: `delete`, `insert-rows {row, count?}`, `delete-rows {row, count?}`, `set-cell {row, column, value}`, `insert-columns {column, count?}`, `delete-column {column}`, `move-column {from, to}`, `sort-rows {column, direction}` (`asc`/`desc`, dòng 2 trở đi), `rename-tab {sheetId, title}`, `add-tab {title}`, `delete-tab {sheetId}`. |

Lỗi trả JSON `{ "error": … }`: đường lạ → 404; body không phải JSON hay sai dạng → 400 kèm lý do; spreadsheet, tab hay
`sheetId` lạ → 404; chỉ số ngoài lưới → 400.

```sh
C=http://127.0.0.1:4021   # cùng cổng cho `pnpm dev` và `e2e:stack`
curl -s $C/state
# Mất quyền (Story 6.6): thu hồi, rồi một Đơn mới được trả tiền → kết nối "Mất quyền", banner ở dashboard, email
curl -s -X POST $C/revoke-all
# Google trả 429 cho lời gọi Sheets kế tiếp (worker thử lại có backoff)
curl -s -X POST $C/replies/sheets -H 'content-type: application/json' -d '{"replies":[{"status":429}]}'
# Người dùng bấm "Hủy" ở màn đồng ý
curl -s -X POST $C/consent -H 'content-type: application/json' -d '{"value":"deny"}'
# BTC chèn một cột trước cột B, rồi sắp các dòng theo cột A giảm dần (ID lấy từ /state)
ID=<spreadsheetId>
curl -s -X POST $C/spreadsheets/$ID/insert-columns -H 'content-type: application/json' -d '{"column":1}'
curl -s -X POST $C/spreadsheets/$ID/sort-rows -H 'content-type: application/json' -d '{"column":0,"direction":"desc"}'
curl -s $C/spreadsheets/$ID/values
```

### Quản trị Tingee (`/admin`)

Cờ `users.platform_admin` chỉ cấp/thu bằng CLI, không có UI hay API nào làm việc này. CLI chạy bằng role
`tickee_migrator` (`MIGRATION_DATABASE_URL`, như vai migrate) vì `tickee_app` không có quyền UPDATE cột này. Chạy sau
`pnpm turbo build`; tài khoản phải đã đăng nhập Tickee ít nhất một lần.

```sh
# --by: email Tài khoản Tickee của người chạy lệnh (audit ghi tài khoản này). Lần đầu thì tự cấp cho chính mình.
pnpm --filter @tickee/api admin:grant an.nguyen@vidu.vn --by an.nguyen@vidu.vn    # "Đã cấp…", chạy lại: "Không đổi…"
pnpm --filter @tickee/api admin:revoke binh.tran@vidu.vn --by an.nguyen@vidu.vn
```

Email không tồn tại hoặc thiếu `--by` thì thoát mã ≠ 0 và không đổi gì. Vào `http://localhost:3000/admin` chỉ cần
đăng nhập bằng tài khoản có cờ (và IP trong dải cho phép, xem dưới); thu cờ có hiệu lực ngay ở request kế tiếp.

Giới hạn IP (Story 4.7-a): api chỉ nhận request `/v1/admin` và `/v1/admin/*` (kể cả route không tồn tại và request
chưa đăng nhập) từ IP nằm trong `ADMIN_ALLOWED_CIDRS`. Mọi method đều bị chặn, trừ preflight CORS `OPTIONS`: lớp CORS
trả lời nó trước khi kiểm IP (không dữ liệu, không log chặn) để trình duyệt đọc được mã 403 của request thật. IP client
là `req.ip` của Express: `TRUST_PROXY_HOPS` phải bằng đúng số proxy trước api. Thấp hơn thì api so IP của LB (với `0`,
`X-Forwarded-For` do client gửi bị bỏ qua); cao hơn thì mục `X-Forwarded-For` do client tự gửi thành `req.ip` và ai cũng
tự nhận được một IP trong dải. Quản trị Tingee bị chặn sau deploy thì sửa `TRUST_PROXY_HOPS`, **không bao giờ** thêm dải nội bộ
của load balancer hay VPC vào `ADMIN_ALLOWED_CIDRS`: mọi request đi qua LB sẽ vào được. IPv4 dạng `::ffff:a.b.c.d`
được so như IPv4; dải IPv6 chồng lên `::ffff:0:0/96` (vd. `::/1`) bị từ chối vì sẽ khớp mọi client IPv4. IP ngoài dải
nhận `403 ADMIN_IP_NOT_ALLOWED` trước mọi guard (không chạm DB) và api log `warn` có marker `admin_ip_blocked` kèm
method, đường dẫn, không có IP; `/admin` hiện "Bạn đang truy cập từ mạng không được phép.". Ở `NODE_ENV=production` (cả
staging) thiếu hoặc sai biến này thì api không khởi động; có thì api log `info` một lần với số dải IPv4/IPv6 (không nêu
địa chỉ) để kiểm sau deploy; local để trống thì không giới hạn. Mọi route `@RequirePlatformAdmin()` phải nằm dưới
`/v1/admin/`, nếu không guard trả 500 (lỗi cấu hình) để route admin không lọt ra ngoài vùng bị chặn. Web `/admin` không
tự giới hạn IP.

## Cấu hình staging/production

`NODE_ENV` bắt buộc ở cả ba vai (`api`, `worker`, `migrate`) và không có mặc định: thiếu hoặc rỗng thì tiến trình dừng với
`NODE_ENV (thiếu)`, để không luật production nào tự tắt. Image đặt sẵn `NODE_ENV=production` (staging cũng chạy
production); `.env.example` đặt `development`; test và bước Migrate của CI đặt `test`. Chạy ngoài image (VM,
`node dist/main.js`, buildpack) thì phải tự đặt `production`. `pnpm db:seed`, `admin:grant` và `admin:revoke` đọc cấu
hình như vai `migrate` nên cũng cần `NODE_ENV`: `.env` local tạo từ `.env.example` đã có sẵn, trong image là
`production`, chạy CLI ở nơi khác thì phải tự đặt.

**Không chép `NODE_ENV=development` của `.env.example` lên môi trường thật** (env file, secret store): biến đặt lúc chạy
đè `production` của image, và mọi luật dưới đây tắt mà không có lỗi nào. Để dễ phát hiện (Story 4.7-f): khi `NODE_ENV`
khác `production` mà `API_PUBLIC_URL` hoặc `WEB_ORIGIN` là `https:` trên host không phải local (`localhost`,
`*.localhost`, `127.0.0.0/8`, `::1`), vai `api` và `worker` vẫn khởi động nhưng log `warn` có marker
`node_env_not_production` kèm `variables` (tên biến, không có giá trị). Thấy dòng này trên staging hay production thì sửa
`NODE_ENV` về `production`.

Khi `NODE_ENV=production`, api và worker kiểm thêm các luật dưới đây lúc khởi động; mỗi vai chỉ kiểm biến nó đọc. Vi
phạm thì tiến trình thoát mã 1 với một `ConfigError` nêu mọi biến vi phạm trong một lượt, mỗi biến một lý do, không bao
giờ nêu giá trị.

| Luật | Biến | Lý do trong log |
| ---- | ---- | --------------- |
| https | `API_PUBLIC_URL`, `WEB_ORIGIN`, `TINGEE_BASE_URL`, `S3_ENDPOINT`, `S3_PUBLIC_BASE_URL`, `GOOGLE_OAUTH_AUTHORIZE_URL`, `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_SHEETS_API_URL`. `OTEL_EXPORTER_OTLP_ENDPOINT` không kiểm (collector nội bộ có thể dùng http) | `phải là https khi NODE_ENV=production` |
| Không dùng giá trị mẫu của `.env.example` | `BETTER_AUTH_SECRET`, `REVALIDATE_SECRET`, `TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN`, `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`: đúng giá trị mẫu. `TINGEE_CREDENTIAL_KEYS`, `TICKET_QR_KEYS`, `GOOGLE_SHEETS_TOKEN_KEYS`: mọi khóa trùng byte với một trong các khóa mẫu, bất kể số phiên bản `v<k>` | `là giá trị mẫu của .env.example; môi trường thật phải sinh giá trị riêng` |
| Dải IP Quản trị Tingee (Story 4.7-a) | `ADMIN_ALLOWED_CIDRS` | `thiếu` |
| Cookie dùng chung web và api | `AUTH_COOKIE_DOMAIN`, khi host của `API_PUBLIC_URL` khác host của `WEB_ORIGIN`: SSR của web chuyển tiếp cookie của web sang api (`apps/web/lib/api/server.ts`) | `thiếu` |
| Người nhận cảnh báo vận hành (E4-3), chỉ worker | `OPS_ALERT_EMAILS` không đặt hoặc rỗng: cảnh báo phát hiện lúc không có người nhận chỉ ra log mà vẫn ghi dấu chống lặp, đặt biến sau cũng không gửi lại | `thiếu` |
| Đối soát bù tắt (E4-3), chỉ worker | `TINGEE_ORDER_STATUS_QUERY` bật: API tra đơn Gateway mới có hợp đồng tạm mà chỉ Tingee fake hiểu. Không có cờ thoát; story thay hợp đồng tạm bằng hợp đồng thật sẽ gỡ luật này | `phải tắt khi NODE_ENV=production cho tới khi API tra đơn của Tingee có hợp đồng thật` |

Ba luật áp ở mọi môi trường, cả local:

- `TICKET_QR_KEYS` không được có khóa trùng byte với một khóa của `TINGEE_CREDENTIAL_KEYS`, bất kể số phiên bản. Lỗi:
  `TICKET_QR_KEYS (dùng chung khóa với TINGEE_CREDENTIAL_KEYS)`.
- `GOOGLE_SHEETS_TOKEN_KEYS` (Story 6.4) không được có khóa trùng byte với một khóa của `TINGEE_CREDENTIAL_KEYS` hay
  `TICKET_QR_KEYS`. Lỗi: `GOOGLE_SHEETS_TOKEN_KEYS (dùng chung khóa với TINGEE_CREDENTIAL_KEYS)` (hoặc `… TICKET_QR_KEYS`).
- `AUTH_COOKIE_DOMAIN`, nếu đặt, phải là miền cha của host `API_PUBLIC_URL` và host `WEB_ORIGIN`: so không phân biệt hoa
  thường, bỏ dấu `.` đầu; host phải bằng miền này hoặc kết thúc bằng `.<miền>`. Vd. `tickee.vn` (hay `.Tickee.VN`) nhận
  `https://api.tickee.vn` và `https://tickee.vn`. Không kiểm danh sách hậu tố công khai. Lỗi:
  `AUTH_COOKIE_DOMAIN (phải là miền cha của host API_PUBLIC_URL và WEB_ORIGIN)`.

Một luật chỉ áp khi `NODE_ENV=development` (E4-3, AD-36: local dùng Tingee fake), ở api và worker: `TINGEE_BASE_URL`
phải có host local (`localhost`, `*.localhost`, `127.0.0.0/8`, `::1`), trừ khi đặt
`TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true`. Mọi host khác là Tingee thật, kể cả UAT. `test` không áp luật này (test dùng URL
UAT làm giá trị giả, e2e full-stack chạy `test` với fake); `production` bỏ qua cờ. Xem "Hai bẫy của `.env` local".

Một luật chỉ chạy khi các biến nó dùng (kể cả `NODE_ENV`) không có lỗi khác, nên một biến không bị báo hai lần. Vì vậy
`API_PUBLIC_URL` còn là `http://` thì luật cookie chỉ báo ở lần khởi động sau khi đã sửa. `DATABASE_URL`,
`MIGRATION_DATABASE_URL` và `SMTP_URL` không bị kiểm giá trị mẫu.

Image không có `.env.example`, nên giá trị mẫu nằm trong `apps/api/src/platform/config/production-rules.ts`. Sửa giá trị
mẫu trong `.env.example` thì sửa cả file này: `apps/api/test/config.test.ts` đọc `.env.example` và đỏ nếu hai nơi lệch.
Mỗi môi trường sinh secret và khóa riêng bằng `openssl rand -base64 32` (khóa viết dạng `v1:<kết quả>`; sinh
`TINGEE_CREDENTIAL_KEYS`, `TICKET_QR_KEYS` và `GOOGLE_SHEETS_TOKEN_KEYS` riêng).

### Ghi chú lịch sử: triển khai Epic 11 (migration `0063`)

Chỉ áp dụng cho môi trường còn ở trước migration `0063`. Môi trường đã chạy qua `0063` (staging từ 10/12/2026) bỏ qua mục này.

- **api lên trước web.** Web mới dựa vào `Me.kind` (`owner_account` | `buyer_record` | `member_account`) của api mới.
  Trong khoảng giữa hai lần deploy, web cũ trên api mới: danh sách thành viên và CTV không còn `invitedVia`, `left`, và
  các route lời mời trả 404, nên tab "Thành viên"/"Check-in" của web cũ có thể báo lỗi tới khi web mới lên.
- **Dừng mọi bản api và worker cũ trước khi chạy migration `0063`** (`0063_invitation_model_v2.sql`): migration xóa
  `event_invitations`, `checker_invites`, cột `event_members.invited_via`/`invited_by` và trigger tương thích
  `events_cancelled_at_fill`; bản api hay worker cũ còn ghi các bảng/cột này, hoặc chuyển Sự kiện sang `cancelled` mà không đặt
  `cancelled_at`, sẽ lỗi. Không triển khai cuốn chiếu qua `0063`.
- `0063` xóa mọi dòng `event_members` của người không phải Tài khoản Thành viên (người nhận lời mời cũ mất quyền ở Sự
  kiện) và sửa dòng người mua bị gắn sai `owner_account` khi triển khai cuốn chiếu `0060`. Staging không có dữ liệu cần
  giữ (M11, 10/12/2026).
- **`0063` không có rollback:** bảng, cột và dòng bị xóa không lấy lại được. Môi trường có dữ liệu cần giữ thì sao lưu
  DB trước khi chạy.
- `0063` thu hồi (`auth_revoked`, `grantor_removed`) mọi kết nối Google Sheets do người không phải Owner hiện tại của BTC
  cấp (AD-23), thay job một lần `integration.revoke-non-owner-sheet-grants` đã gỡ. SQL không xóa trắng được refresh token
  (CHECK đòi bản đã niêm phong `v<k>:…`): token cũ còn trong DB nhưng không dùng nữa; không gửi email mất quyền.
- Queue `event-access.send-invitation` và `integration.revoke-non-owner-sheet-grants` đã vào `retired-queues`: worker mới
  xóa queue cùng job còn tồn khi khởi động.

### Web chạy thật

`next build` và `next start` luôn đặt `NODE_ENV=production`, kể cả trong e2e, nên web không dựa vào biến này. Web nhận
biết "bản chạy thật" theo host (Story 4.7-f, luật ở `apps/web/lib/production-env.ts`): `NEXT_PUBLIC_API_BASE_URL` (giá
trị nhúng lúc build) hoặc `WEB_ORIGIN` có host không phải local. Host local là `localhost`, `*.localhost`, `127.0.0.0/8`,
`::1`; mọi host khác là host thật, kể cả `*.test`. Tính cả `WEB_ORIGIN` để bản build local bị đem đi chạy thật vẫn bị kiểm.

| Lúc | Luật | Lỗi |
| --- | ---- | --- |
| `next build` (`apps/web/lib/build-env.ts`) | `NEXT_PUBLIC_API_BASE_URL` có host thật thì phải là `https:` | `NEXT_PUBLIC_API_BASE_URL (phải là https khi host không phải local)`, build dừng |
| Server khởi động, web chạy thật (`register()` của `apps/web/instrumentation.ts`: `next start` và server standalone) | `WEB_ORIGIN` bắt buộc và phải là `https:`: thiếu thì `metadataBase` của `/e/{slug}` rơi về localhost, preview Zalo/Facebook mất ảnh | `WEB_ORIGIN (thiếu)`, `WEB_ORIGIN (phải là https)` |
| như trên | `REVALIDATE_SECRET` bắt buộc, ≥ 32 ký tự như worker, khác giá trị mẫu của `.env.example` (so sau khi bỏ khoảng trắng hai đầu) | `REVALIDATE_SECRET (thiếu)`, `(ngắn hơn 32 ký tự)`, `(là giá trị mẫu của .env.example; …)` |
| `POST /api/revalidate`, web chạy thật | `REVALIDATE_SECRET` vi phạm luật trên | `503`, như khi thiếu biến |

Vi phạm lúc khởi động thì server in một thông báo nêu mọi biến vi phạm, mỗi biến một lý do, không bao giờ nêu giá trị,
rồi thoát mã 1. Kiểm ở `instrumentation.ts` chứ không ở `next.config.ts`, vì server standalone dùng config đã serialize
lúc build. Server dev (`next dev`, `pnpm dev`: Next đặt `NODE_ENV=development`) không bao giờ bị kiểm, kể cả khi
`apps/web/.env.local` trỏ host thật; `pnpm test:e2e`, `pnpm test:e2e:fullstack` và CI chạy mọi origin ở localhost nên
cũng không. Khi đó hành vi như cũ, route nhận mọi secret khác rỗng. `apps/web/test/start.process.test.ts` chạy
`next start` thật trên bản build có sẵn để giữ các luật này. Giá trị mẫu nằm trong `apps/web/lib/production-env.ts` (web không import
code của api); `apps/web/test/production-env.test.ts` đọc `.env.example` và đỏ nếu hai nơi lệch. Font OG trong image web
kiểm ở Story 9.1, lúc dựng image.

### Vai `migrate` không chạy song song

Vai `migrate` giữ khóa advisory `tickee:migrate` của database suốt cả lượt chạy: migration Drizzle, schema `pgboss`,
rồi cấp quyền (Story 4.7-e). Khóa nằm trên một kết nối riêng có `application_name` `tickee-migrate-lock`.

- **Chạy chồng:** lượt migrate thứ hai trên cùng database (pipeline chạy lại, hai lượt deploy chồng nhau) log `info`
  marker `migrate_lock_wait` rồi chờ lượt đầu xong mới chạy. Hai lượt cùng phiên bản thì lượt sau không đổi gì. Khóa chỉ
  xếp hàng các lượt chạy, không sắp thứ tự deploy. Pipeline vẫn phải chặn deploy chồng nhau giữa hai phiên bản, nếu
  không bản cũ có thể chạy sau bản mới.
- **Thời gian chờ:** code không giới hạn, và `statement_timeout`/`lock_timeout` đặt theo role cũng không cắt lượt chờ.
  Job migrate trên nền tảng deploy cần có timeout.
- **Kết nối:** `MIGRATION_DATABASE_URL` phải là kết nối thẳng hoặc qua pooler chế độ session. Qua pooler chế độ
  transaction thì khóa cấp session không giữ được, và lượt migrate thoát mã 1.
- **Lượt giữ khóa chết:** Postgres nhả khóa khi kết nối đóng. Máy chạy migrate mất mạng mà không kịp đóng kết nối thì
  keepalive của kết nối giữ khóa phát hiện trong khoảng một phút.
- **Mất kết nối giữa chừng:** lượt đó log `error` marker `migrate_lock_lost` ngay khi mất, và thoát mã 1 khi chạy xong.
  Từ lúc mất, một lượt khác có thể đã chạy chồng. Chạy lại vai `migrate`.

Xem ai giữ khóa (`granted = true`) và ai đang chờ:

```sql
SELECT a.pid, l.granted, a.backend_start, a.state
FROM pg_stat_activity a JOIN pg_locks l ON l.pid = a.pid AND l.locktype = 'advisory'
WHERE a.application_name = 'tickee-migrate-lock' AND a.datname = current_database();
```

Lượt giữ khóa đã chết mà backend vẫn còn thì chạy `SELECT pg_terminate_backend(<pid>)` bằng `tickee_migrator`.

### Xoay khóa Mã QR vé

Vé lưu phiên bản khóa đã ký (`tickets.qr_key_version`), không lưu Mã QR; token link chia sẻ cũng suy ra từ khóa đó. Một
instance thiếu khóa của Vé còn dùng thì trên instance đó Trang Đơn và Chi tiết Vé trả 500, link chia sẻ trả 404, email Vé
vào dead-letter, check-in (`verifyTicketQr`, Epic 5) từ chối Mã QR của các Vé đó. Vé còn dùng là Vé `valid` của Sự kiện
chưa hủy và chưa quá `effective_end_at`.

1. Thêm khóa mới (`v<k+1>`) vào `TICKET_QR_KEYS` của **mọi** instance api và worker trước, giữ nguyên khóa cũ. Instance
   ký Vé mới bằng khóa có `k` lớn nhất, nên khi đang deploy dần, instance chưa có khóa mới không đọc được Vé vừa ký ở
   instance đã có. Instance cũ đang chạy đã kiểm lúc nó khởi động, trước khi có Vé ký bằng khóa mới, nên không báo:
   trong lúc deploy chỉ cảnh báo của link chia sẻ trả 404 phát hiện được. Lần kiểm lúc khởi động chỉ bắt instance khởi
   động sau khi đã có Vé ký bằng khóa mới (rollback, thêm instance, khởi động lại), với `qrKeyVersion` lớn hơn
   `currentVersion`.
2. Chỉ gỡ khóa cũ khi lần khởi động của mọi instance không còn báo, và câu SQL dưới đây không còn Vé nào dùng phiên bản
   cũ. Gỡ xong mà lần khởi động báo phiên bản cũ (`qrKeyVersion` nhỏ hơn `currentVersion`) thì thêm lại khóa đó.

Mỗi lần vai `api` hoặc `worker` khởi động (Story 4.7-g; vai `migrate` không kiểm), instance so phiên bản khóa của Vé còn
dùng với `TICKET_QR_KEYS` của nó. Thiếu phiên bản nào thì log `error` có marker `alert: 'ticket_qr_key_missing'`,
`qrKeyVersion` (phiên bản của Vé), `currentVersion` (phiên bản lớn nhất của instance) và `tickets` (số Vé bị ảnh
hưởng), rồi báo kênh cảnh báo vận hành. `qrKeyVersion` nhỏ hơn `currentVersion` là khóa cũ đã bị gỡ; lớn hơn là
instance chưa có khóa mới. Instance vẫn khởi động và chạy bình thường (Checkout, IPN, check-in, rollback vẫn lên được):
thêm lại khóa còn thiếu rồi khởi động lại. Mỗi câu truy vấn của lần kiểm tối đa 30 giây; truy vấn lỗi (DB lỗi, câu quá
30 giây) thì chỉ log `warn`. Lần kiểm chạy nền; tắt (SIGTERM) chờ nó tối đa 5 giây, quá thì log `warn` rồi tắt tiếp.

Tra phiên bản khóa còn dùng (cùng điều kiện với lần kiểm lúc khởi động):

```sql
SELECT t.qr_key_version, count(*) AS tickets
FROM tickets t JOIN events e ON e.id = t.event_id
WHERE t.status = 'valid' AND e.status <> 'cancelled' AND now() <= e.effective_end_at
GROUP BY 1 ORDER BY 1;
```

Không ký lại Vé sang khóa mới bằng `UPDATE tickets SET qr_key_version = …`: token link chia sẻ đổi theo nên mọi link đã
gửi trả 404. Phương án xoay khóa cho môi trường thật (giữ khóa cũ tới khi Vé hết hạn, công cụ ký lại kèm gửi lại email
Vé, hay tách khóa link chia sẻ) chốt ở runbook của Story 9.1.

## Kiểm tra

```sh
pnpm typecheck                     # build + typecheck mọi package
pnpm turbo lint:deps               # dependency-cruiser: ranh giới mô-đun (AD-10)
pnpm test                          # build trước rồi chạy Vitest của mọi package
pnpm turbo test --filter @tickee/api   # chỉ api: Vitest với Postgres thật (DB tickee_test, tự chạy migration; email qua transport giả)
docker build -f apps/api/Dockerfile -t tickee-api:dev .
pnpm --filter @tickee/contracts test   # Vitest: formatVnd

# Playwright (WebKit giả lập iPhone, Chromium giả lập Android, 375×667) — chạy trên bản build sẵn.
pnpm --filter @tickee/web exec playwright install chromium webkit   # lần đầu
pnpm test:e2e                      # build web rồi chạy Playwright
# Đã có bản build từ `pnpm typecheck` hoặc `pnpm test` thì chạy thẳng:
pnpm --filter @tickee/web test:e2e  # tự chạy next start ở cổng 3100 (TICKEE_UI_KIT=1) và 3101 (tắt)

# Playwright full-stack: api, worker, Tingee fake, Mailpit thật (xem "Playwright full-stack" dưới đây).
docker compose up -d postgres mailpit   # lần đầu; tắt `pnpm dev` trước khi chạy
pnpm test:e2e:fullstack            # build api + web rồi chạy
pnpm --filter @tickee/web test:e2e:fullstack   # đã có bản build: chạy thẳng
```

### Playwright full-stack

Bộ `apps/web/e2e-fullstack/` (config `apps/web/playwright.fullstack.config.ts`, Story 4.7-c) không giả lập gì: web chạy
`next start` ở `localhost:3000`, api ở `localhost:3001`, kèm worker, Tingee fake và Mailpit. Hai luồng, mỗi luồng chạy
trên `ios-webkit` và `android-chromium`: đăng ký và đăng nhập bằng mật khẩu (`/btc` → `/dang-nhap` → đăng ký qua `/dang-ky` → vào
BTC, tải lại, đăng xuất, đăng nhập lại), và Đơn có phí mua không đăng nhập (Mua → Gửi Đơn → trả trên trang của Tingee fake ở tab thứ hai → tab đầu tự sang
Thành công qua SSE trong ≤ 3 giây → email Vé). Sự kiện của test do BTC demo tạo và mở bán qua API thật lúc bắt đầu.

- Điều kiện: `docker compose up -d postgres mailpit` (thiếu dịch vụ nào thì dừng trước khi chạy test và nêu tên dịch
  vụ đó), và **tắt `pnpm dev`**: bộ này không dùng lại server đang chạy, cổng 3000, 3001, 4010, 4020 hay 4021 bận thì
  báo lỗi.
- Không cần `.env` hay bước tay nào: env lấy từ `.env.example`, chỉ đè `NODE_ENV=test` và URL DB.
- DB riêng `tickee_e2e`: mỗi lượt xóa và tạo lại bằng superuser Postgres (mặc định `postgres:postgres@localhost:5432`,
  như `docker-compose.yml` và CI), rồi migrate và `db:seed`. `E2E_POSTGRES_SUPERUSER_URL` chỉ để đổi user/mật khẩu của
  superuser và phải trỏ cùng server `localhost:5432`: migrate, api và worker luôn dùng host và cổng của `.env.example`.
  Không đụng DB `tickee` hay `tickee_test`. Mailpit giữ thư của các lượt trước; test chỉ đọc thư mới đến.
- Kết quả, trace và log của api, worker, Tingee fake, seed: `apps/web/test-results-fullstack/` (log ở `stack-logs/`). CI
  upload thư mục này khi test lỗi.
- Chỉ dựng stack (không web, không test) để thử bằng tay: `pnpm --filter @tickee/api e2e:stack` (cần `apps/api/dist`;
  log ở `apps/api/test-results/e2e-stack/`, Ctrl+C để tắt). Stack chạy thêm Google fake ở cổng 4020 (Story 6.4): "Kết
  nối Google Sheets" tự đồng ý, link "Mở Google Sheet" mở trang xem ô của fake. Cổng điều khiển 4021 của Google fake
  (E6-7) dùng như ở `pnpm dev` (xem "Điều khiển Google fake").

### Biến build của web

`NEXT_PUBLIC_API_BASE_URL` được nhúng vào bản build web. Các lệnh dev ở gốc repo (`pnpm typecheck`, `pnpm test`,
`pnpm test:e2e`, `pnpm test:e2e:fullstack`) chạy turbo qua `scripts/dev-env.sh`, script này đặt `http://localhost:3001`
khi shell chưa có biến. Bộ e2e giả lập API bằng `page.route` nên nhận mọi giá trị; bộ full-stack gọi api thật nên bản build
phải dùng đúng `http://localhost:3001`. Turbo băm giá trị biến (và các file `apps/web/.env.production.local`,
`.env.local`, `.env.production`, `.env` nếu có) vào hash của build web, nên cache không trả lại bản build thiếu biến.

Build để deploy (`pnpm build`, `pnpm turbo build`) không đi qua script trên: phải tự đặt biến, vd.
`NEXT_PUBLIC_API_BASE_URL=https://api.tickee.vn pnpm turbo build --filter @tickee/web`. Thiếu biến, hoặc biến trỏ host
không phải local mà không phải `https:` (Story 4.7-f), thì `next build` dừng ngay và nêu tên biến kèm lý do, không nêu
giá trị (`apps/web/lib/build-env.ts`), không ra bản build nào để turbo cache. `next typegen` không bị kiểm. Bản build trỏ
host thật là bản "chạy thật": `next start` còn đòi `WEB_ORIGIN` và `REVALIDATE_SECRET` hợp lệ (xem "Web chạy thật").

### Dọn `.turbo`

Cache local của turbo dùng chung giữa các git worktree, nằm ở `.turbo/cache` của checkout chính. `turbo.json` đặt trần:
đầu mỗi lần `turbo run`, entry cũ hơn 7 ngày bị xóa (`cacheMaxAge`), rồi entry cũ nhất bị xóa tới khi tổng ≤ 2 GB
(`cacheMaxSize`). Build web không đưa `.next/cache` và `.next/dev` (thư mục của `next dev`) vào cache. Muốn dọn ngay:
`rm -rf .turbo/cache` ở checkout chính; lần chạy sau chỉ build lại.

Biến môi trường được kiểm bằng Zod theo vai khi khởi động; thiếu/sai thì dừng với mã ≠ 0 và chỉ nêu tên biến.

| Biến                     | Vai         | Ghi chú                        |
| ------------------------ | ----------- | ------------------------------ |
| `APP_ROLE`               | tất cả      | `api` \| `worker` \| `migrate` |
| `NODE_ENV`               | tất cả      | bắt buộc, không có mặc định: `development` \| `test` \| `production`. Image đặt `production` (cả staging); `.env.example` đặt `development` (xem "Cấu hình staging/production") |
| `LOG_LEVEL`              | tất cả      | mặc định `info`                |
| `DATABASE_URL`           | api, worker | role `tickee_app` (DML)        |
| `MIGRATION_DATABASE_URL` | migrate     | role `tickee_migrator` (DDL); cả `pnpm db:seed`, `admin:grant`/`admin:revoke` |
| `PORT`                   | api         | mặc định `3001`                |
| `TRUST_PROXY_HOPS`       | api         | mặc định `0`; số proxy tin cậy trước api (vd. `1` sau load balancer) để `req.ip` là IP thật. Phải bằng **đúng** số proxy trước api: thấp hơn thì mọi người dùng chung giới hạn theo IP của LB (đăng nhập, đăng ký, mã đặt lại mật khẩu) và giới hạn IP của `/v1/admin/*` so IP của LB; **cao hơn** thì mục `X-Forwarded-For` do client tự gửi thành `req.ip`, ai cũng tự nhận được IP trong `ADMIN_ALLOWED_CIDRS` |
| `ADMIN_ALLOWED_CIDRS`    | api         | bắt buộc khi `NODE_ENV=production` (cả staging; thiếu hoặc sai thì api không khởi động); dải IP được gọi `/v1/admin/*`: CIDR IPv4/IPv6 cách nhau bằng dấu phẩy (`203.0.113.0/24,2001:db8::/32`; IP trần = `/32`/`/128`; không nhận `/0` hay dải IPv6 chồng lên `::ffff:0:0/96`). Có biến thì api log `info` số dải lúc khởi động; development/test để trống = không giới hạn, api log `warn`. Không bao giờ thêm dải nội bộ của LB/VPC (xem "Quản trị Tingee") |
| `BETTER_AUTH_SECRET`     | api         | ≥ 32 ký tự; ký session/cookie và khóa gốc HMAC các bộ đếm đăng nhập, đăng ký, mã đặt lại mật khẩu |
| `API_PUBLIC_URL`         | api         | origin công khai của api; Better Auth ở `/v1/auth`, URL IPN của BTC ở `/v1/payments/tingee/ipn/{ipnKey}`. Tingee fake (local) cũng đọc để biết URL IPN của BTC demo |
| `WEB_ORIGIN`             | api, worker, web | api: origin duy nhất được CORS kèm cookie; worker: gốc link trong email (lời mời nhận quyền Owner `<WEB_ORIGIN>/nhan-quyen-owner#…`) và nơi gọi `<WEB_ORIGIN>/api/revalidate`; web: server-only, `metadataBase` cho `og:image` của `/e/{slug}`, bắt buộc và phải `https` khi web chạy thật (xem "Web chạy thật") |
| `REVALIDATE_SECRET`      | worker, web | worker: bắt buộc, ≥ 32 ký tự; gửi `Authorization: Bearer …` tới `<WEB_ORIGIN>/api/revalidate`. web: server-only, cùng giá trị; thiếu thì route trả 503 (trang chỉ tự làm mới sau 30 giây). Web chạy thật thì bắt buộc, ≥ 32 ký tự, khác giá trị mẫu: sai thì server không khởi động và route trả 503. Sinh bằng `openssl rand -base64 32` |
| `AUTH_COOKIE_DOMAIN`     | api         | tùy chọn; tên miền cha cho cookie session (vd. `tickee.vn`). Đặt thì phải là miền cha của host `API_PUBLIC_URL` và `WEB_ORIGIN` (mọi môi trường); bắt buộc ở production khi hai host khác nhau |
| `SMTP_URL`, `EMAIL_FROM` | api, worker | api gửi email mã đặt lại mật khẩu; worker gửi email từ job (email Vé, lời mời nhận quyền Owner…); local là Mailpit `smtp://localhost:1025` |
| `GOOGLE_SHEETS_CLIENT_ID`, `GOOGLE_SHEETS_CLIENT_SECRET` | api, worker | bắt buộc (Story 6.4); OAuth client Google của Google Sheets (scope `drive.file`), redirect URI `<API_PUBLIC_URL>/v1/integrations/google-sheets/callback`. Secret: không log, không commit (xem "Google Sheets") |
| `GOOGLE_SHEETS_TOKEN_KEYS` | api, worker | bắt buộc (Story 6.4); khóa AES-256-GCM mã hóa refresh token Google (và `code_verifier` PKCE đang chờ), cùng dạng `TINGEE_CREDENTIAL_KEYS` nhưng là khóa khác (dùng chung với `TINGEE_CREDENTIAL_KEYS` hay `TICKET_QR_KEYS` thì api/worker dừng, ở mọi môi trường). **Không bao giờ đổi giá trị của phiên bản đã dùng**: muốn đổi thì thêm `v<k+1>`. Sinh khóa: `openssl rand -base64 32` |
| `GOOGLE_OAUTH_AUTHORIZE_URL`, `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_SHEETS_API_URL` | api, worker | mặc định endpoint thật của Google (`https://accounts.google.com/o/oauth2/v2/auth`, `https://oauth2.googleapis.com/token`, `https://sheets.googleapis.com`); chỉ đặt khi trỏ vào Google fake (test, stack e2e). `NODE_ENV=production` bắt `https` |
| `TINGEE_BASE_URL`        | api, worker | bắt buộc; origin Tingee Open API (UAT `https://uat-open-api.tingee.vn`). Key Master của nền tảng nằm ở `TINGEE_MASTER_CLIENT_ID` / `TINGEE_MASTER_SECRET_TOKEN` (dòng dưới); BTC liên kết tài khoản ngân hàng qua Bank Link, không nhập key. Key riêng của từng BTC là mô hình cũ, còn tới khi gỡ. `.env` local phải là `http://localhost:4010` (Tingee fake mà `pnpm dev` chạy sẵn): `NODE_ENV=development` mà host không phải local (Tingee thật, kể cả UAT) thì api và worker không khởi động, trừ khi đặt `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true` (xem "Hai bẫy của `.env` local"). Với Tingee fake: BTC demo của `pnpm db:seed` đã liên kết sẵn, hoặc (mô hình cũ) nhập key merchant demo (`demo-btc-co-tai-khoan` / `demo-secret-co-tai-khoan`: có tài khoản; `demo-btc-chua-lien-ket` / `demo-secret-chua-lien-ket`: chưa liên kết ngân hàng). Worker đọc cùng ba biến Tingee/Vé với api (cùng giá trị): Đối soát bù (Story 4.1) đi cùng đường xử lý IPN và phát Vé |
| `TINGEE_MASTER_CLIENT_ID`, `TINGEE_MASTER_SECRET_TOKEN` | api, worker | bắt buộc; key Master Merchant của nền tảng: mọi lời gọi Tingee của luồng mới ký bằng cặp này kèm `merchantId` của BTC; webhook Bank Link và IPN chung cũng ký bằng secret này. Secret: không log, không commit, không xuống trình duyệt. Local: `.env.example` có sẵn key giả mà chỉ Tingee fake hiểu; `NODE_ENV=production` (cả staging) từ chối đúng các giá trị mẫu đó. Môi trường thật: key Master do Tingee cấp, mỗi môi trường một cặp (xem "Nhận IPN Tingee UAT thật qua ngrok" › "Dùng với key Master") |
| `TINGEE_BANK_LINK_REQUIRES_SHOP` | api | mặc định tắt; `true` thì api tạo cửa hàng (shop) cho BTC trước khi tạo phiên Bank Link và truyền `shopId`. Chỉ bật nếu Tingee đòi `shopId` (chưa kiểm trên UAT). `.env.example` để comment |
| `TINGEE_CREDENTIAL_KEYS` | api, worker | bắt buộc; khóa AES-256-GCM mã hóa Secret Token Tingee của BTC: `v<k>:<base64 của 32 byte>`, nhiều khóa cách nhau bằng dấu phẩy, không trùng `k`. Mã hóa bằng khóa có `k` lớn nhất, giải mã theo tiền tố `v<k>:` của ciphertext; xoay khóa thì thêm khóa mới và giữ khóa cũ. **Không bao giờ đổi giá trị của phiên bản đã dùng**: muốn đổi thì thêm `v<k+1>`; đổi giá trị mà giữ `k` thì api không giải mã được Secret Token đã lưu (local: `pnpm db:seed` mã hóa lại key demo, xem "Hai bẫy của `.env` local"). Sinh khóa: `openssl rand -base64 32`. `pnpm db:seed` cũng đọc biến này để mã hóa key demo |
| `TINGEE_ALLOW_REAL_IN_DEVELOPMENT` | api, worker | mặc định tắt; cờ opt-in (E4-3): `true` cho `NODE_ENV=development` gọi Tingee thật (`TINGEE_BASE_URL` có host không phải local, kể cả UAT), vd. thử UAT qua đường hầm cho E3-3. Chỉ có tác dụng ở `development`; `test` và `production` bỏ qua cờ. `.env.example` để comment (xem "Hai bẫy của `.env` local") |
| `TINGEE_ORDER_STATUS_QUERY` | worker   | mặc định tắt; `true` bật Đối soát bù (Story 4.1): worker tra trạng thái đơn Gateway khi IPN trễ hoặc mất, kết quả đi cùng đường xử lý IPN. Tingee chưa công bố API tra đơn: adapter theo hợp đồng tạm mà chỉ Tingee fake hiểu, nên chỉ bật ở local (`.env.example`) và test. `NODE_ENV=production` (cả staging) bật thì worker không khởi động (E4-3), cho tới khi story thay hợp đồng tạm bằng hợp đồng thật gỡ luật này. Tắt: job tra xong ngay, không gọi Tingee |
| `S3_ENDPOINT`            | api         | bắt buộc; endpoint S3 mà trình duyệt PUT ảnh Sự kiện tới (URL presign trỏ vào đây). Local: MinIO `http://localhost:9000`. Api chỉ ký URL, không gọi mạng tới storage (Story 4.8-a) |
| `S3_REGION`              | api         | mặc định `us-east-1`; region ký SigV4 |
| `S3_BUCKET`              | api         | bắt buộc; bucket ảnh Sự kiện: đọc ẩn danh từng object (`s3:GetObject`, không liệt kê), CORS `GET`/`PUT` cho origin web. Local: `tickee-event-images` (`minio-init` tạo sẵn) |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | api | bắt buộc; credential ký presigned PUT, chỉ cần quyền `PutObject` trên bucket. Secret: không log, không commit. Local: root user của MinIO trong `docker-compose.yml` |
| `S3_FORCE_PATH_STYLE`    | api         | mặc định `false`; `true` khi storage cần URL `<endpoint>/<bucket>/<key>` (MinIO, `.env.example`) |
| `S3_PUBLIC_BASE_URL`     | api (server web phải tới được) | bắt buộc ở api; gốc URL công khai của ảnh: `imageUrl` = `<S3_PUBLIC_BASE_URL>/<key>`. Local: `http://localhost:9000/tickee-event-images`. Server web không đọc biến này nhưng tự tải `imageUrl` để dựng ảnh OG, nên URL phải mở được từ cả server web lẫn trình duyệt (vd. `localhost:9000` không tới được từ trong container web); không tới được thì ảnh OG dùng nền gradient và server web log `warn` `[og-image]` |
| `TICKET_QR_KEYS`         | api, worker | bắt buộc; khóa HMAC-SHA256 ký Mã QR vé (`t<k>.<ticketId>.<sig>`), cùng dạng `TINGEE_CREDENTIAL_KEYS` nhưng là khóa khác (dùng chung một khóa thì api/worker dừng, ở mọi môi trường). Ký Vé mới bằng khóa có `k` lớn nhất; Vé lưu `k` (không lưu chuỗi QR) nên xoay khóa thì thêm khóa mới và giữ khóa cũ tới khi không còn Vé nào dùng. **Không bao giờ đổi giá trị của phiên bản đã dùng**: muốn đổi thì thêm `v<k+1>`; đổi giá trị mà giữ `k` thì Mã QR đã gửi không còn khớp và link chia sẻ trả 404 (xem "Hai bẫy của `.env` local"). Sinh khóa: `openssl rand -base64 32` |
| `OPS_ALERT_EMAILS`       | worker      | người nhận email cảnh báo vận hành (Story 4.6-b), email cách nhau bằng dấu phẩy. Bắt buộc khi `NODE_ENV=production` (cả staging; thiếu thì worker không khởi động, E4-3). Development/test không đặt: cảnh báo chỉ ghi log, worker log `warn` lúc khởi động và mỗi lần có cảnh báo (xem "Cảnh báo vận hành") |
| `TINGEE_SUPPORT_CONTACT` | worker      | tùy chọn (Story 7.5); kênh hỗ trợ của Tingee (vd. email hoặc hotline) trong email hủy khi Quản trị Tingee hủy Sự kiện: còn khoản phải hoàn thì câu hướng dẫn kết thúc bằng `liên hệ Tingee: <giá trị>.`. Để trống hoặc không đặt: chỉ `liên hệ Tingee.`. Giá trị được bỏ khoảng trắng hai đầu. Production đặt giá trị trước Sự kiện thật đầu tiên |
| `OPS_ALERT_COOLDOWN_MINUTES` | api, worker | mặc định `30` (1–1440); loại cảnh báo có cooldown (thiếu khóa QR, hàng đợi ùn, IPN lỗi tăng, tạo link chậm, tỉ lệ phát Vé giảm) báo lại cùng đối tượng sau chừng này phút |
| `OPS_ALERT_QUEUE_WAIT_MINUTES` | worker  | mặc định `5` (1–1440); job pg-boss tới hạn quá chừng này phút mà chưa chạy thì báo hàng đợi ùn |
| `OPS_ALERT_IPN_FAILURES` | api         | mặc định `5` (số nguyên ≥ 1); số IPN lỗi (401, 400 body hỏng, 5xx) trong 5 phút ở một instance api để báo `ipn_failures` |
| `OPS_ALERT_LINK_P95_MS`  | api         | mặc định `2000` (số nguyên ≥ 1); p95 thời gian `create-link` trong 5 phút ở một instance api phải vượt chừng này ms để báo `payment_link_slow` |
| `OPS_ALERT_LINK_MIN_SAMPLES` | api     | mặc định `20` (số nguyên ≥ 1); `payment_link_slow` chỉ xét khi có từ chừng này lần gọi `create-link` trong 5 phút |
| `OPS_ALERT_ISSUANCE_MIN_ORDERS` | worker | mặc định `10` (số nguyên ≥ 1); `ticket_issuance_drop` chỉ xét khi khung 75 → 15 phút trước có từ chừng này Đơn có lượt tạo link |
| `OPS_ALERT_ISSUANCE_RATIO` | worker    | mặc định `0.5` (số trong (0, 1]); báo `ticket_issuance_drop` khi tỉ lệ Đơn đã được trả tiền dưới chừng này lần tỉ lệ của cùng khung 7 ngày trước |
| `NEXT_PUBLIC_API_BASE_URL` | web       | gốc REST của api; client thêm `/v1`; nhúng lúc build. `next build` dừng khi thiếu biến, hoặc khi biến trỏ host không phải local mà không phải `https`; lệnh dev ở gốc tự đặt `http://localhost:3001` (xem "Biến build của web", "Web chạy thật") |
| `TICKEE_UI_KIT`          | web         | `1` bật `/ui-kit`; production không đặt (404) |

Nếu volume Postgres đã tồn tại từ trước khi có `docker/postgres/init.sql`, chạy `docker compose down -v` để khởi tạo lại.

## Quy trình PR

- Mọi thay đổi vào `main` đi qua PR; không push thẳng `main`. Bảo vệ nhánh `main`:
  - bắt buộc qua PR (không bắt buộc số người duyệt) và bắt buộc check `ci` xanh;
  - `strict` tắt: `ci` xanh trên base cũ vẫn đủ điều kiện merge, nên nhánh đã tụt xa `main` thì tự merge `main` vào rồi
    chờ `ci` chạy lại;
  - `enforce_admins` tắt: chủ và quản trị viên của repo không bị chặn. `git push` thẳng lên `main` vẫn thành công, chỉ kèm thông báo
    "bypassed rule violations"; merge PR khi `ci` đỏ thì phải tick ô bypass.
- Mô tả PR theo `.github/pull_request_template.md`: Tóm tắt, Spec, Kiểm tra.
- `sprint-status.yaml` cập nhật ngay trong PR của story: Build (`bmad-build`, override ở
  `_bmad/custom/bmad-build.toml`) đặt story `done`, hoặc action item `done` kèm `note` trỏ spec, bằng một commit riêng
  trên nhánh của story. Không sửa tay sprint-status trên `main`.
- Trạng thái epic và retrospective trong sprint-status cũng chỉ đổi trong một PR (vd. PR của retro), không bao giờ sửa
  tay trên `main`.
- Không merge khi `ci` đỏ. Ngoại lệ (vd. test chập chờn đã ghi ở `deferred-work.md`) thì ghi lý do và link run CI đỏ vào
  PR trước khi merge.
