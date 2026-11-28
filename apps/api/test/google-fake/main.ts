import { startGoogleFakeControl } from './control.js';
import { FAKE_AUTHORIZE_PATH, FAKE_TOKEN_PATH, startGoogleFake } from './server.js';

/*
 * Google fake cho dev local (E6-7; không gọi Google thật): `pnpm dev` chạy sẵn (task `dev:google`), hoặc chạy riêng bằng
 * `pnpm --filter @tickee/api google:fake`. Fake nghe `GOOGLE_FAKE_PORT` (mặc định 4020), cổng điều khiển JSON nghe
 * `GOOGLE_FAKE_CONTROL_PORT` (mặc định 4021, `control.ts`); cả hai chỉ nghe 127.0.0.1. Fake nhận đúng OAuth client của
 * `GOOGLE_SHEETS_CLIENT_ID`/`GOOGLE_SHEETS_CLIENT_SECRET` trong `.env` (giá trị giữ chỗ của `.env.example` là đủ), tự đồng
 * ý ở màn đồng ý, giữ spreadsheet trong bộ nhớ (mất khi tắt). Ba URL Google trong `.env` phải trỏ vào đây, như
 * `.env.example`. Xem README › "Điều khiển Google fake".
 */

const CLIENT_VARIABLES = ['GOOGLE_SHEETS_CLIENT_ID', 'GOOGLE_SHEETS_CLIENT_SECRET'] as const;

const missing = CLIENT_VARIABLES.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(
    `[google-fake] Thiếu ${missing.join(', ')} trong .env: chép các dòng đó từ .env.example rồi chạy lại (\`pnpm dev:check\`).`,
  );
  process.exit(1);
}

// `||`: biến đặt rỗng trong `.env` lấy cổng mặc định (không thành cổng 0 = cổng ngẫu nhiên).
const port = Number(process.env.GOOGLE_FAKE_PORT || 4020);
const controlPort = Number(process.env.GOOGLE_FAKE_CONTROL_PORT || 4021);
const log = (line: string) => console.log(`[google-fake] ${line}`);

/** Lỗi lúc khởi động: cổng bận → một dòng nêu cổng rồi thoát 1 (không stack trace); lỗi khác → in rồi thoát 1. */
function startupFailed(err: unknown): never {
  const { code, port: busy } = (err ?? {}) as { code?: unknown; port?: unknown };
  if (code === 'EADDRINUSE') {
    console.error(
      `[google-fake] Cổng ${String(busy)} đang bận: tắt \`e2e:stack\` hoặc Google fake cũ đang chạy (\`lsof -i :${String(busy)}\`) rồi chạy lại.`,
    );
  } else {
    console.error('[google-fake] Không khởi động được:', err);
  }
  process.exit(1);
}

// `startGoogleFake` không nghe lỗi `listen` của server (cổng bận thành `uncaughtException`), nên bắt ở cấp tiến trình
// trong lúc khởi động.
process.on('uncaughtException', startupFailed);
let fake: Awaited<ReturnType<typeof startGoogleFake>>;
let control: Awaited<ReturnType<typeof startGoogleFakeControl>>;
try {
  fake = await startGoogleFake({
    clientId: process.env.GOOGLE_SHEETS_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_SHEETS_CLIENT_SECRET!,
    port,
    host: '127.0.0.1',
    log,
  });
  control = await startGoogleFakeControl(fake, { port: controlPort, log });
} catch (err) {
  startupFailed(err);
}
process.off('uncaughtException', startupFailed);

const expected = {
  GOOGLE_OAUTH_AUTHORIZE_URL: `${fake.url}${FAKE_AUTHORIZE_PATH}`,
  GOOGLE_OAUTH_TOKEN_URL: `${fake.url}${FAKE_TOKEN_PATH}`,
  GOOGLE_SHEETS_API_URL: fake.url,
};
log(`đang nghe ${fake.url}. Đặt trong .env (như .env.example):`);
for (const [name, value] of Object.entries(expected)) log(`  ${name}=${value}`);
// Chỉ nêu tên biến: api đọc cùng `.env`, biến khác giá trị trên thì api đang gọi Google thật (hoặc fake khác).
const elsewhere = Object.entries(expected)
  .filter(([name, value]) => process.env[name] !== value)
  .map(([name]) => name);
if (elsewhere.length > 0) log(`  .env hiện không trỏ ${elsewhere.join(', ')} vào fake này: api không gọi tới đây.`);
log(`điều khiển: ${control.url} (GET /state, POST /revoke-all, /consent, /replies/…; README › "Điều khiển Google fake")`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void Promise.all([control.close(), fake.close()]).then(() => process.exit(0));
  });
}
