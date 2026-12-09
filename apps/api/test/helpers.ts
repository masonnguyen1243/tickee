import { randomInt } from 'node:crypto';
import { Writable } from 'node:stream';
import pg from 'pg';
import type { ApiConfig, WorkerConfig } from '../src/platform/config/index.js';

export const databaseUrl = (): string => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL chưa đặt cho test');
  return url;
};

export const migrationDatabaseUrl = (): string => {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('MIGRATION_DATABASE_URL chưa đặt cho test');
  return url;
};

/** Khóa mã hóa Secret Token Tingee chỉ dùng trong test (`v<k>:<base64 của 32 byte>`). */
export const testCredentialKey = (version: number, fill: number): string =>
  `v${version}:${Buffer.alloc(32, fill).toString('base64')}`;
export const TEST_CREDENTIAL_KEYS = testCredentialKey(1, 7);
/** Key Master Merchant chỉ dùng trong test (cặp giả; Tingee fake chế độ Master nhận đúng cặp này). */
export const TEST_MASTER = { clientId: 'test-master-client', secretToken: 'test-master-secret-0123456789' };

/** Khóa ký Mã QR vé chỉ dùng trong test (cùng dạng, khác giá trị với `TEST_CREDENTIAL_KEYS`). */
export const TEST_TICKET_QR_KEYS = testCredentialKey(1, 9);
/** Khóa QR phiên bản 2 cho test xoay khóa (AD-29): ghép `${TEST_TICKET_QR_KEYS},${TEST_TICKET_QR_KEY_V2}` = đang xoay. */
export const TEST_TICKET_QR_KEY_V2 = testCredentialKey(2, 11);

/** Khóa mã hóa refresh token Google Sheets chỉ dùng trong test (khác `TEST_CREDENTIAL_KEYS` và `TEST_TICKET_QR_KEYS`). */
export const TEST_GOOGLE_SHEETS_TOKEN_KEYS = testCredentialKey(1, 13);

/**
 * Google giả trong test (Story 6.4): cổng 1 để lỡ gọi thì lỗi ngay; test Google Sheets trỏ ba URL vào `test/google-fake`.
 */
export const TEST_GOOGLE_UNREACHABLE = 'http://127.0.0.1:1';

/** Origin web giả lập trong test: CORS và Better Auth chỉ tin origin này. */
export const TEST_WEB_ORIGIN = 'http://web.tickee.test';

/** Object storage giả lập trong test (Story 4.8-a): ký presign không gọi mạng, host `.test` không bao giờ phân giải. */
export const TEST_S3_ENDPOINT = 'http://storage.tickee.test';
export const TEST_S3_BUCKET = 'tickee-test-images';
export const TEST_S3_PUBLIC_BASE_URL = `${TEST_S3_ENDPOINT}/${TEST_S3_BUCKET}`;

export const apiConfig = (overrides: Partial<ApiConfig> = {}): ApiConfig => ({
  APP_ROLE: 'api',
  NODE_ENV: 'test',
  LOG_LEVEL: 'info',
  PORT: 0,
  TRUST_PROXY_HOPS: 0,
  DATABASE_URL: databaseUrl(),
  BETTER_AUTH_SECRET: 'test-only-secret-khong-dung-o-dau-khac-0123456789',
  API_PUBLIC_URL: 'http://api.tickee.test',
  WEB_ORIGIN: TEST_WEB_ORIGIN,
  // Không có SMTP trong test: test thay EMAIL_TRANSPORT bằng transport giả; cổng 1 để lỡ gọi thật thì lỗi ngay.
  SMTP_URL: 'smtp://127.0.0.1:1',
  EMAIL_FROM: 'Tickee <no-reply@tickee.test>',
  // Không bao giờ gọi Tingee thật: cổng 1 để lỡ gọi thì lỗi ngay; test tài khoản nhận tiền trỏ vào `test/tingee-fake`.
  TINGEE_BASE_URL: 'http://127.0.0.1:1',
  TINGEE_ALLOW_REAL_IN_DEVELOPMENT: false,
  TINGEE_CREDENTIAL_KEYS: TEST_CREDENTIAL_KEYS,
  TINGEE_MASTER_CLIENT_ID: TEST_MASTER.clientId,
  TINGEE_MASTER_SECRET_TOKEN: TEST_MASTER.secretToken,
  TINGEE_BANK_LINK_REQUIRES_SHOP: false,
  TICKET_QR_KEYS: TEST_TICKET_QR_KEYS,
  // Google Sheets (Story 6.4): OAuth client giả, Google không tới được trừ khi test trỏ vào Google fake.
  GOOGLE_SHEETS_CLIENT_ID: 'test-sheets-client-id.apps.googleusercontent.com',
  GOOGLE_SHEETS_CLIENT_SECRET: 'test-only-google-sheets-client-secret',
  GOOGLE_SHEETS_TOKEN_KEYS: TEST_GOOGLE_SHEETS_TOKEN_KEYS,
  GOOGLE_OAUTH_AUTHORIZE_URL: `${TEST_GOOGLE_UNREACHABLE}/o/oauth2/v2/auth`,
  GOOGLE_OAUTH_TOKEN_URL: `${TEST_GOOGLE_UNREACHABLE}/token`,
  GOOGLE_SHEETS_API_URL: TEST_GOOGLE_UNREACHABLE,
  // Ảnh Sự kiện (Story 4.8-a): path-style như MinIO local; credential giả chỉ dùng để ký.
  S3_ENDPOINT: TEST_S3_ENDPOINT,
  S3_REGION: 'us-east-1',
  S3_BUCKET: TEST_S3_BUCKET,
  S3_ACCESS_KEY_ID: 'test-only-access-key',
  S3_SECRET_ACCESS_KEY: 'test-only-secret-access-key',
  S3_FORCE_PATH_STYLE: true,
  S3_PUBLIC_BASE_URL: TEST_S3_PUBLIC_BASE_URL,
  // OpenTelemetry tắt (không có endpoint): như khi không đặt `OTEL_*`.
  OTEL_METRIC_EXPORT_INTERVAL: 60_000,
  // Cảnh báo vận hành (Story 4.6-b): mặc định của schema.
  OPS_ALERT_COOLDOWN_MINUTES: 30,
  // Luật cảnh báo nghiệp vụ của vai api (Story 4.6-e): mặc định của schema.
  OPS_ALERT_IPN_FAILURES: 5,
  OPS_ALERT_LINK_P95_MS: 2_000,
  OPS_ALERT_LINK_MIN_SAMPLES: 20,
  ...overrides,
});

/** Bí mật revalidate trang Sự kiện công khai chỉ dùng trong test (≥ 32 ký tự). */
export const TEST_REVALIDATE_SECRET = 'test-only-revalidate-secret-0123456789abcdef';

/**
 * Cấu hình vai `worker` cho test: cùng DB, cùng origin web, SMTP giả, Tingee (cổng 1: lỡ gọi thì lỗi ngay) và khóa
 * credential/QR với `apiConfig`. Đối soát bù bật (`TINGEE_ORDER_STATUS_QUERY`, Story 4.1): Tingee fake giả lập hợp đồng
 * tạm của API tra đơn Gateway.
 */
export const workerConfig = (overrides: Partial<WorkerConfig> = {}): WorkerConfig => {
  const api = apiConfig();
  return {
    APP_ROLE: 'worker',
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: api.DATABASE_URL,
    WEB_ORIGIN: api.WEB_ORIGIN,
    SMTP_URL: api.SMTP_URL,
    EMAIL_FROM: api.EMAIL_FROM,
    REVALIDATE_SECRET: TEST_REVALIDATE_SECRET,
    TINGEE_BASE_URL: api.TINGEE_BASE_URL,
    TINGEE_ALLOW_REAL_IN_DEVELOPMENT: api.TINGEE_ALLOW_REAL_IN_DEVELOPMENT,
    TINGEE_CREDENTIAL_KEYS: api.TINGEE_CREDENTIAL_KEYS,
    TINGEE_MASTER_CLIENT_ID: api.TINGEE_MASTER_CLIENT_ID,
    TINGEE_MASTER_SECRET_TOKEN: api.TINGEE_MASTER_SECRET_TOKEN,
    TINGEE_BANK_LINK_REQUIRES_SHOP: api.TINGEE_BANK_LINK_REQUIRES_SHOP,
    TICKET_QR_KEYS: api.TICKET_QR_KEYS,
    TINGEE_ORDER_STATUS_QUERY: true,
    // Google Sheets (Story 6.4): cùng giá trị với vai api.
    GOOGLE_SHEETS_CLIENT_ID: api.GOOGLE_SHEETS_CLIENT_ID,
    GOOGLE_SHEETS_CLIENT_SECRET: api.GOOGLE_SHEETS_CLIENT_SECRET,
    GOOGLE_SHEETS_TOKEN_KEYS: api.GOOGLE_SHEETS_TOKEN_KEYS,
    GOOGLE_OAUTH_AUTHORIZE_URL: api.GOOGLE_OAUTH_AUTHORIZE_URL,
    GOOGLE_OAUTH_TOKEN_URL: api.GOOGLE_OAUTH_TOKEN_URL,
    GOOGLE_SHEETS_API_URL: api.GOOGLE_SHEETS_API_URL,
    OTEL_METRIC_EXPORT_INTERVAL: api.OTEL_METRIC_EXPORT_INTERVAL,
    // Cảnh báo vận hành (Story 4.6-b): mặc định của schema, không có người nhận (chỉ log).
    OPS_ALERT_COOLDOWN_MINUTES: api.OPS_ALERT_COOLDOWN_MINUTES,
    OPS_ALERT_QUEUE_WAIT_MINUTES: 5,
    // Luật `ticket_issuance_drop` (Story 4.6-e): mặc định của schema.
    OPS_ALERT_ISSUANCE_MIN_ORDERS: 10,
    OPS_ALERT_ISSUANCE_RATIO: 0.5,
    ...overrides,
  };
};

/** Stream gom dòng log JSON để kiểm. */
export class LogCapture extends Writable {
  readonly lines: Record<string, unknown>[] = [];

  override _write(chunk: Buffer, _enc: BufferEncoding, cb: (err?: Error | null) => void): void {
    for (const line of chunk.toString('utf8').split('\n')) {
      if (line.trim()) this.lines.push(JSON.parse(line) as Record<string, unknown>);
    }
    cb();
  }

  get text(): string {
    return JSON.stringify(this.lines);
  }
}

const randomPhone = (): string => `09${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;

/**
 * Kho số điện thoại test của tiến trình này, đặt trên `globalThis` để file setup (`test/setup-phones.ts`) và mọi bản
 * nạp của module này dùng chung một kho.
 */
interface PhonePool {
  /** Số đã kiểm là chưa có trong DB test, chưa phát. */
  verified: string[];
  /** Mọi số đã phát trong tiến trình này. */
  used: Set<string>;
}
const phonePool = ((globalThis as { __tickeeTestPhones?: PhonePool }).__tickeeTestPhones ??= {
  verified: [],
  used: new Set<string>(),
});

/** Số ứng viên mỗi lượt nạp kho; một file test dùng ít hơn nhiều. */
const PHONE_POOL_SIZE = 4000;

/**
 * Nạp kho số điện thoại của tiến trình: sinh `size` số ngẫu nhiên rồi bỏ mọi số DB test đã có (`users.phone`,
 * `organizations.contact_phone`). DB test giữ dữ liệu qua các lượt chạy (hàng chục nghìn BTC), nên số chỉ ngẫu nhiên
 * trùng một BTC `ready` cũ đủ thường để làm đỏ một lượt chạy (`CONTACT_PHONE_IN_USE`). `test/setup-phones.ts` gọi một
 * lần trước mỗi file test; các file chạy lần lượt (`fileParallelism: false`) nên số đã kiểm không bị tiến trình khác lấy.
 */
export async function reserveTestPhones(connectionString: string, size = PHONE_POOL_SIZE): Promise<void> {
  const candidates = new Set<string>();
  while (candidates.size < size) {
    const phone = randomPhone();
    if (!phonePool.used.has(phone)) candidates.add(phone);
  }
  const client = new pg.Client({ connectionString, application_name: 'tickee-test-phones' });
  await client.connect();
  try {
    const { rows } = await client.query<{ phone: string }>(
      `SELECT c.phone FROM unnest($1::text[]) AS c(phone)
       WHERE c.phone IN (SELECT phone FROM users WHERE phone IS NOT NULL UNION ALL SELECT contact_phone FROM organizations)`,
      [[...candidates]],
    );
    for (const { phone } of rows) candidates.delete(phone);
  } finally {
    await client.end();
  }
  phonePool.verified.push(...candidates);
}

/**
 * SĐT hợp lệ `0xxxxxxxxx` (`09` + 8 chữ số), không lặp lại trong tiến trình và chưa có trong DB test lúc file test bắt
 * đầu (lấy từ kho `reserveTestPhones`). Kho chưa nạp (chương trình ngoài vitest) hoặc đã cạn thì trả số ngẫu nhiên chưa
 * kiểm với DB.
 */
export const uniquePhone = (): string => {
  for (;;) {
    const phone = phonePool.verified.pop() ?? randomPhone();
    if (!phonePool.used.has(phone)) {
      phonePool.used.add(phone);
      return phone;
    }
  }
};
