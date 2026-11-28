import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDevCheck } from './run.js';

/*
 * `pnpm dev:check` (E6-7), chạy tự động ở đầu `pnpm dev`: kiểm `.env` và DB `tickee` trước khi mở TUI. IO ở `run.ts`,
 * phân loại ở `check.ts`. Có lỗi → thoát 1 (`pnpm dev` dừng). Không in giá trị biến hay chuỗi kết nối; không gọi Google
 * hay Tingee; không ghi gì vào DB.
 */

/** `apps/api`: file này chạy từ `apps/api/node_modules/.cache/dev-check/test/dev-check/` (outDir của tsconfig). */
const API_DIR = fileURLToPath(new URL('../../../../../', import.meta.url));

process.exitCode = await runDevCheck({
  repoRoot: join(API_DIR, '../..'),
  drizzleDir: join(API_DIR, 'drizzle'),
  processEnv: process.env,
  out: (line) => console.log(line),
});
