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

## Chạy dự án ở máy local

Làm lần lượt các bước dưới đây. Lần đầu sẽ lâu hơn vì phải tải image Docker và chạy `pnpm install`.

### Bước 0: Cài sẵn công cụ

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Node.js | ≥ 26.12.1 | Repo có `.nvmrc`: dùng nvm thì gõ `nvm install && nvm use` |
| pnpm | 12.15.0 | `npm i -g pnpm@12.15.0` |
| Docker Desktop | bản mới | Phải đang mở (chạy Postgres, Mailpit, MinIO) |
| ngrok | 3.x | **Không bắt buộc.** Chỉ cần khi thử Tingee UAT thật (Bước 6) |

### Bước 1: Clone code và cài thư viện

```sh
git clone https://github.com/masonnguyen1243/tickee.git
cd tickee
pnpm install
```

### Bước 2: Tạo file `.env`

```sh
cp .env.example .env
```

Giá trị mẫu trong `.env.example` đã chạy được ở local, không cần sửa gì. File `.env` không được commit.

### Bước 3: Bật Docker

```sh
docker compose up -d --wait
```

Lệnh này bật ba dịch vụ nền và chờ tới khi chúng sẵn sàng:

| Dịch vụ | Để làm gì | Địa chỉ |
|---|---|---|
| Postgres 18.6 | Cơ sở dữ liệu (DB `tickee`, `tickee_test`) | `localhost:5432` |
| Mailpit | Hộp thư giả: mọi email gửi ra ở local đều nằm ở đây | http://localhost:8025 |
| MinIO | Lưu ảnh Sự kiện (giống S3) | http://localhost:9000, console http://localhost:9001 |

Tắt: `docker compose down` (giữ dữ liệu). Xóa sạch dữ liệu để làm lại từ đầu: `docker compose down -v`.

### Bước 4: Chạy `pnpm dev`

```sh
pnpm dev
```

Một lệnh chạy hết mọi thứ: kiểm `.env` và DB, tự tạo bảng (migrate), rồi bật web, api, worker và hai dịch vụ giả. Không
cần build hay migrate tay. Sửa code thì tự build lại.

| Mở | Là gì |
|---|---|
| http://localhost:3000 | Web (Next.js) |
| http://localhost:3001 | API (NestJS), kiểm sống ở `/healthz` |
| http://localhost:4010 | Tingee fake: cổng thanh toán giả, không có tiền thật |
| http://127.0.0.1:4020 | Google fake: Google Sheets giả |
| http://localhost:3000/ui-kit | Bộ giao diện "Mực & Chanh" |

Màn hình `pnpm dev` chia hai cột: bên trái là danh sách task, bên phải là log của task đang chọn. Phím ↑/↓ đổi task,
`u`/`d` (hoặc chuột) cuộn log, `q` thoát.

`pnpm dev` dừng ngay và báo lỗi? Đọc dòng lỗi: nó nêu tên biến thiếu hoặc cách sửa. Hai lỗi hay gặp nhất là chưa có
`.env` (làm lại Bước 2) và Docker chưa chạy (làm lại Bước 3).

### Bước 5: Tạo dữ liệu demo (seed)

Giữ `pnpm dev` đang chạy, mở **terminal thứ hai**:

```sh
pnpm db:seed
```

Seed tạo một tài khoản demo `btc.demo@tickee.local`, một BTC tên "BTC Demo" và tài khoản nhận tiền giả đã liên kết sẵn
với Tingee fake. Chạy xong, seed in ra số điện thoại và mật khẩu để đăng nhập. Seed không tạo Sự kiện: bạn tự tạo để thử.

Thử một vòng đầy đủ:

1. Đăng nhập ở http://localhost:3000/dang-nhap bằng thông tin seed vừa in.
2. Tạo một Sự kiện có Hạng vé có phí, bấm "Mở bán".
3. Mở trang công khai của Sự kiện, mua Vé.
4. Ở trang thanh toán giả, bấm "Đã thanh toán (giả lập)". Trang Đơn hiện Vé.
5. Mở Mailpit (http://localhost:8025) để xem email Vé.

Ghi chú:

- Chạy `pnpm db:seed` nhiều lần không sao, không tạo trùng.
- Muốn dùng email của bạn: `pnpm db:seed --email ban@vidu.vn`.
- Phải chạy sau khi `pnpm dev` đã lên (seed không tự tạo bảng).
- Không muốn dùng seed thì tự đăng ký ở http://localhost:3000/dang-ky.

### Bước 6 (không bắt buộc): ngrok

Dev bình thường **không cần ngrok**: Tingee fake chạy ngay trên máy và gọi thẳng `localhost`.

Chỉ dùng ngrok khi muốn Tingee UAT thật gửi IPN (thông báo thanh toán) về api trên máy bạn, vì Tingee không gọi được
`localhost`.

```sh
ngrok config add-authtoken <token của bạn>   # chỉ làm một lần, lấy token ở dashboard.ngrok.com
pnpm tunnel:ipn                               # terminal riêng, khi `pnpm dev` đang chạy
```

ngrok in ra một URL công khai dạng `https://….ngrok-free.app`, trỏ về api ở cổng 3001. Tunnel chỉ mở ba đường webhook
thanh toán, mọi đường khác trả 404. Để Tingee UAT gửi IPN về đây:

1. Trong `.env`: đặt `TINGEE_BASE_URL=https://uat-open-api.tingee.vn`, thêm `TINGEE_ALLOW_REAL_IN_DEVELOPMENT=true`, điền
   key Master UAT thật vào `TINGEE_MASTER_CLIENT_ID` và `TINGEE_MASTER_SECRET_TOKEN`. **Không đổi `API_PUBLIC_URL`** (đổi
   là hỏng đăng nhập local). Khởi động lại `pnpm dev`.
2. Trên portal Tingee UAT, khai "Đường dẫn IPN" là `<URL ngrok>/v1/payments/tingee/ipn`.
3. Request không tới api? Xem bảng điều khiển ngrok ở http://127.0.0.1:4040.

Dùng xong: tắt tunnel (Ctrl+C), trả `.env` về như `.env.example` (Tingee fake) và gỡ URL ngrok khỏi portal.

### Mỗi ngày sau đó

```sh
docker compose up -d --wait   # nếu Docker chưa bật
pnpm dev
```

Vừa `git pull` về? Chạy thêm `pnpm install` trước `pnpm dev`. Dữ liệu seed vẫn còn, không cần seed lại (trừ khi đã
`docker compose down -v`).

## Làm việc với BMad (`/bmad-help`)

Repo cài sẵn bộ skill BMad cho Claude Code (thư mục `.claude/skills/bmad-*`, cấu hình ở `_bmad/`). Có hơn 50 skill, nên
không cần nhớ tên: không biết bước tiếp theo là gì, hay nên gọi skill nào, thì hỏi `/bmad-help`.

### Cách dùng

Mở Claude Code ở thư mục gốc của repo rồi gõ một trong hai kiểu:

```text
/bmad-help
/bmad-help tôi vừa viết xong PRD, bước tiếp theo là gì?
```

- **Không kèm câu hỏi:** bmad-help xem các tài liệu đã có trong `_bmad-output/` để đoán bạn đang ở bước nào, rồi gợi ý
  bước kế tiếp.
- **Kèm câu hỏi:** viết bằng lời thường, tiếng Việt cũng được. Ví dụ:
  - `/bmad-help tôi muốn thêm một tính năng mới thì bắt đầu từ đâu?`
  - `/bmad-help story 7.5 xong rồi, giờ review bằng skill nào?`
  - `/bmad-help khác nhau giữa bmad-spec và bmad-prd là gì?`

### Đọc câu trả lời

Mỗi gợi ý có dạng: `[mã]` **Tên hiển thị**, tên skill, và mô tả ngắn. Ví dụ `[BD]` **Build** là skill `bmad-build`.

- Mục **tùy chọn** được liệt kê trước, mục **bắt buộc** kế tiếp ở sau. Mục bắt buộc là mục phải xong mới đi tiếp được.
- Muốn chạy một skill thì gõ `/` kèm tên skill, ví dụ `/bmad-build`. Nếu chỉ có một bước rõ ràng, bmad-help sẽ hỏi có
  chạy luôn không.
- Nên chạy mỗi skill trong một phiên Claude Code mới, để skill không bị lẫn với nội dung của cuộc trò chuyện trước.
- bmad-help chỉ hướng dẫn, không tự sửa code hay tài liệu.

### Luồng thường dùng trong repo này

| Việc | Skill | Kết quả nằm ở |
|---|---|---|
| Viết hoặc sửa PRD | `/bmad-prd` | `_bmad-output/planning-artifacts/` |
| Thiết kế UX | `/bmad-ux` | `_bmad-output/planning-artifacts/` |
| Chốt kiến trúc | `/bmad-architecture` | `_bmad-output/planning-artifacts/` |
| Chia epic và story | `/bmad-create-epics-and-stories` | `_bmad-output/planning-artifacts/` |
| Lập sprint, xem tiến độ | `/bmad-sprint-planning` | `_bmad-output/implementation-artifacts/` |
| Code một story (viết spec, code, tự review) | `/bmad-build` | spec ở `_bmad-output/implementation-artifacts/`, code, và `sprint-status.yaml` |
| Review code | `/bmad-code-review` | danh sách vấn đề cần sửa |
| Tổng kết một epic | `/bmad-retrospective` | `_bmad-output/implementation-artifacts/` |
| Đổi hướng giữa sprint | `/bmad-correct-course` | đề xuất thay đổi, ở `_bmad-output/planning-artifacts/` |

Danh mục đầy đủ (mọi skill, mã, thứ tự trước sau) nằm ở `_bmad/_config/bmad-help.csv`; bmad-help đọc chính file này.
