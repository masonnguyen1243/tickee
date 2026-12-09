import { reserveTestPhones } from './helpers.js';

/*
 * Chạy trước mỗi file test (`setupFiles`): nạp kho số điện thoại chưa có trong DB test cho `uniquePhone`/`newPhone`
 * (Story 10.5-c), để fixture tạo BTC và tài khoản không trùng số với dữ liệu các lượt chạy trước để lại. Không nối được
 * DB (Postgres chưa chạy) thì bỏ qua, không ném: test không cần DB vẫn chạy, `uniquePhone` quay về số ngẫu nhiên chưa
 * kiểm, còn test cần DB tự lỗi ở kết nối của chính nó như trước.
 */
const DEFAULT_URL = 'postgresql://tickee_migrator:tickee_migrator@localhost:5432/tickee_test';

await reserveTestPhones(process.env.MIGRATION_DATABASE_URL ?? DEFAULT_URL).catch(() => undefined);
