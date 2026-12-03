import { createHmac, hkdfSync } from 'node:crypto';
import { and, count, desc, gt, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { dbNow, type Tx } from '../db/index.js';

/*
 * Lõi chung của các bộ giới hạn tốc độ cửa sổ trượt đếm trong Postgres (AD-31, E5-5): mỗi lần được tính là một dòng có
 * `created_at` trong bảng của bộ đếm. Mỗi bộ đếm vẫn tự giữ bảng, thứ tự khóa, cách dọn, mã lỗi và câu chữ của mình; ở
 * đây chỉ có khóa advisory, phép "tìm lần thứ N trong cửa sổ" và khóa HMAC.
 */

/**
 * Khóa advisory theo transaction (`pg_advisory_xact_lock`) trên một khóa chữ, nhả khi `tx` kết thúc. Request song song
 * cùng khóa xếp hàng nên không cùng lọt quá trần. Nhiều khóa trong một `tx` phải luôn lấy theo cùng một thứ tự.
 */
export async function advisoryLock(tx: Tx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * Khóa HMAC 32 byte tách miền bằng HKDF-SHA256 từ khóa gốc (vd. `BETTER_AUTH_SECRET`), salt `tickee`, nhãn `label`
 * riêng cho từng bộ đếm: cùng gốc nhưng không bộ nào suy ra được khóa của bộ khác (hay khóa ký session).
 */
export function hmacKeyOf(secret: string, label: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'tickee', label, 32));
}

/** HMAC-SHA256 hex của `value` bằng khóa của `hmacKeyOf`. Bộ đếm chỉ lưu giá trị này, không lưu IP/email thô. */
export function hmacHex(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('hex');
}

/** Một giới hạn: tối đa `limit` dòng khớp `match` trong cửa sổ trượt `windowSeconds` giây tính tới `now()`. */
export interface RateLimitRule {
  match: SQL;
  limit: number;
  windowSeconds: number;
}

/**
 * Số giây phải chờ theo giới hạn chặn lâu nhất (tối thiểu 1), hoặc `null` nếu chưa chạm giới hạn nào. Mỗi giới hạn chỉ
 * đọc đúng một dòng của bảng chứa cột `createdAt`: dòng thứ `limit` tính từ mới nhất trong cửa sổ (`OFFSET limit - 1
 * LIMIT 1`). Có dòng đó → đã chạm giới hạn, và mốc được thử lại là `created_at` của nó cộng `windowSeconds`. Cửa sổ và
 * "bây giờ" đều là `now()` của `tx` (giờ bắt đầu transaction, cùng mốc với `created_at` mặc định của dòng sắp ghi).
 * Không ghi gì: bộ đếm tự ghi dòng của lần được tính sau khi hàm trả `null`, trong cùng `tx`.
 */
export async function retryAfterSeconds(
  tx: Tx,
  input: { createdAt: PgColumn; rules: readonly RateLimitRule[] },
): Promise<number | null> {
  const { createdAt, rules } = input;
  // Thời điểm (ms) sớm nhất được thử lại theo từng giới hạn đang chạm.
  const allowedAt: number[] = [];
  for (const { match, limit, windowSeconds } of rules) {
    const [row] = await tx
      .select({ createdAt })
      .from(createdAt.table)
      .where(and(match, gt(createdAt, sql`now() - make_interval(secs => ${windowSeconds})`)))
      .orderBy(desc(createdAt))
      .offset(limit - 1)
      .limit(1);
    if (row) allowedAt.push((row.createdAt as Date).getTime() + windowSeconds * 1000);
  }
  if (allowedAt.length === 0) return null;
  const now = (await dbNow(tx)).getTime();
  return Math.max(1, Math.ceil((Math.max(...allowedAt) - now) / 1000));
}

/**
 * Khóa kiểu "chạm ngưỡng thì khóa `windowSeconds` giây tính từ lượt chạm ngưỡng" (đăng nhập, xác nhận lại mật khẩu), trên
 * nền cửa sổ trượt của `retryAfterSeconds`. Cửa sổ trượt thuần chỉ khóa tới khi lượt CŨ NHẤT ra khỏi cửa sổ: năm lượt
 * sai rải trong 14 phút chỉ khóa ~1 phút, và lượt cũ rời cửa sổ giữa chừng làm khóa tự mở sớm. Hàm này gọi NGAY SAU khi
 * ghi lượt mới (cùng `tx`, dưới khóa advisory của bộ đếm): nếu số dòng khớp `match` trong cửa sổ đã đạt `limit`, kéo mọi
 * dòng đó về `now()` (giờ bắt đầu `tx`, cùng mốc với dòng vừa ghi). Cả loạt rời cửa sổ cùng lúc, nên `retryAfterSeconds`
 * trả đúng `windowSeconds` tính từ lượt chạm ngưỡng và khóa không mở sớm. Bộ đếm chỉ lưu HMAC nên việc ghi lại mốc thời
 * gian không làm mất thông tin nào đáng giữ. `createdAtKey`: tên thuộc tính của cột trong định nghĩa bảng drizzle.
 * @returns `true` nếu lượt vừa ghi làm chạm ngưỡng.
 */
export async function lockWindowAtLatest(
  tx: Tx,
  input: { table: PgTable; createdAt: PgColumn; createdAtKey: string; match: SQL; limit: number; windowSeconds: number },
): Promise<boolean> {
  const { table, createdAt, createdAtKey, match, limit, windowSeconds } = input;
  const inWindow = and(match, gt(createdAt, sql`now() - make_interval(secs => ${windowSeconds})`));
  const [row] = await tx.select({ n: count() }).from(table).where(inWindow);
  if ((row?.n ?? 0) < limit) return false;
  await tx.update(table).set({ [createdAtKey]: sql`now()` }).where(inWindow);
  return true;
}
