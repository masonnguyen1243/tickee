import { and, eq, inArray, ne } from 'drizzle-orm';
import type { DbExecutor } from '../../platform/db/index.js';
import { ErrorCode } from '@tickee/contracts';
import { AppError } from '../../platform/http/index.js';
import { isInternalEmail, realEmailOf } from './internal-email.js';
import { users } from './schema.js';

/**
 * Email, số điện thoại và tên hiển thị của một tài khoản (đọc cho mô-đun khác, vd. danh sách thành viên BTC).
 * `email` là email THẬT: tài khoản đăng ký không email có `null` (không bao giờ là địa chỉ nội bộ), và nơi gửi thư bỏ qua
 * người nhận như vậy.
 */
export interface UserContact {
  email: string | null;
  phone: string | null;
  /** Có thể rỗng với tài khoản cũ đăng nhập bằng mã email. */
  name: string;
}

/**
 * Read model của `identity` cho mô-đun khác (AD-10): mô-đun ngoài không đọc bảng `users` trực tiếp. Truyền `tx` để đọc
 * trong transaction của người gọi.
 */
export async function findUserIdByEmail(db: DbExecutor, email: string): Promise<string | null> {
  // `users.email` luôn ở dạng chữ thường (Better Auth chuẩn hóa), người gọi truyền email đã chuẩn hóa.
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return row?.id ?? null;
}

/** Id tài khoản có số điện thoại đăng nhập `phone` (đã chuẩn hóa như `ContactPhone`), hoặc `null`. */
export async function findUserIdByPhone(db: DbExecutor, phone: string): Promise<string | null> {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
  return row?.id ?? null;
}

/**
 * Tài khoản Tickee của email `email` (đã chuẩn hóa chữ thường), tạo mới nếu chưa có (mua vé không đăng nhập: Đơn và Vé
 * gắn với tài khoản của email Người mua nhập, nên sau này đăng nhập bằng email đó là thấy Vé). Tài khoản tạo ở đây chưa
 * đồng ý NĐ 13 và không có session nào được cấp.
 *
 * `email_verified` đặt `true` dù chưa ai chứng minh sở hữu email: Tickee không có mật khẩu, mọi cách đăng nhập (mã OTP gửi
 * tới email) tự chứng minh quyền sở hữu email ở chính lần đăng nhập, nên cờ này
 * không mở quyền gì cho người nhập email của người khác. Để `false` thì Better Auth coi là tài khoản "chưa chứng minh":
 * đăng nhập OTP lỗi 500 (nó chèn id không phải uuid vào `verifications`, vì Tickee dùng id do DB sinh). Hai request cùng email đua nhau: unique của
 * `users.email` giữ một dòng, bên thua đọc lại dòng đó.
 */
export async function findOrCreateUserByEmail(db: DbExecutor, email: string): Promise<string> {
  // Địa chỉ nội bộ là của tài khoản không email; một Đơn mang nó sẽ gắn vào tài khoản đó. Chặn ở đây dù contracts đã chặn.
  if (isInternalEmail(email)) throw new AppError(ErrorCode.VALIDATION_FAILED, 'Email không hợp lệ.');
  const existing = await findUserIdByEmail(db, email);
  if (existing) return existing;
  const [created] = await db
    .insert(users)
    .values({ email, name: '', emailVerified: true })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (created) return created.id;
  const raced = await findUserIdByEmail(db, email);
  if (!raced) throw new Error('Không tạo được tài khoản cho email Người mua');
  return raced;
}

/** Email thật, số điện thoại và tên của các tài khoản theo id; id không tồn tại thì không có trong kết quả. */
export async function userContacts(db: DbExecutor, ids: readonly string[]): Promise<Map<string, UserContact>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, email: users.email, phone: users.phone, name: users.name })
    .from(users)
    .where(inArray(users.id, [...ids]));
  return new Map(rows.map((r) => [r.id, { email: realEmailOf(r.email), phone: r.phone, name: r.name }]));
}

/**
 * Bật/tắt cờ Quản trị Tingee của một tài khoản. Chỉ CLI `admin:grant`/`admin:revoke` gọi, bằng kết nối role
 * `tickee_migrator`: `tickee_app` không có UPDATE trên cột `platform_admin` nên gọi từ api/worker sẽ lỗi quyền.
 * @returns `true` khi cờ đổi, `false` khi đã ở trạng thái đích hoặc không có tài khoản `userId`.
 */
export async function setPlatformAdmin(db: DbExecutor, userId: string, value: boolean): Promise<boolean> {
  const changed = await db
    .update(users)
    .set({ platformAdmin: value })
    .where(and(eq(users.id, userId), ne(users.platformAdmin, value)))
    .returning({ id: users.id });
  return changed.length > 0;
}
